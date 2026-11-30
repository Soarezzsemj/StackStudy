package com.stackstudy.material;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.openxml4j.opc.OPCPackage;
import org.apache.poi.poifs.crypt.EncryptionInfo;
import org.apache.poi.poifs.crypt.EncryptionMode;
import org.apache.poi.poifs.crypt.Encryptor;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTextBox;
import org.apache.poi.xwpf.usermodel.BreakType;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFRun;

/** Arquivos de teste montados na hora (nada de binário no repositório). */
public final class MaterialFixtures {

  private MaterialFixtures() {}

  /** PDF com uma página por texto (ASCII, fonte padrão). */
  public static byte[] pdf(List<String> pages) {
    return pdf(pages, false);
  }

  public static byte[] encryptedPdf() {
    return pdf(List.of("Secret page"), true);
  }

  private static byte[] pdf(List<String> pages, boolean encrypt) {
    try (PDDocument doc = new PDDocument()) {
      for (String text : pages) {
        PDPage page = new PDPage();
        doc.addPage(page);
        try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
          cs.beginText();
          cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
          cs.newLineAtOffset(50, 700);
          cs.showText(text);
          cs.endText();
        }
      }
      if (encrypt) {
        StandardProtectionPolicy policy =
            new StandardProtectionPolicy("owner-pass", "user-pass", new AccessPermission());
        policy.setEncryptionKeyLength(128);
        doc.protect(policy);
      }
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      doc.save(out);
      return out.toByteArray();
    } catch (IOException ex) {
      throw new IllegalStateException(ex);
    }
  }

  /** PPTX com uma caixa de texto por slide. */
  public static byte[] pptx(List<String> slides) {
    try (XMLSlideShow show = new XMLSlideShow()) {
      for (String text : slides) {
        XSLFSlide slide = show.createSlide();
        XSLFTextBox box = slide.createTextBox();
        box.setText(text);
      }
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      show.write(out);
      return out.toByteArray();
    } catch (IOException ex) {
      throw new IllegalStateException(ex);
    }
  }

  /** DOCX com quebra de página explícita entre os textos. */
  public static byte[] docx(List<String> pages) {
    try (XWPFDocument doc = new XWPFDocument()) {
      for (int i = 0; i < pages.size(); i++) {
        XWPFRun run = doc.createParagraph().createRun();
        run.setText(pages.get(i));
        if (i < pages.size() - 1) {
          run.addBreak(BreakType.PAGE);
        }
      }
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      doc.write(out);
      return out.toByteArray();
    } catch (IOException ex) {
      throw new IllegalStateException(ex);
    }
  }

  /** DOCX protegido por senha (vira um contêiner OLE2 com EncryptionInfo). */
  public static byte[] encryptedDocx() {
    byte[] plain = docx(List.of("Secret"));
    try (POIFSFileSystem fs = new POIFSFileSystem()) {
      EncryptionInfo info = new EncryptionInfo(EncryptionMode.standard);
      Encryptor encryptor = info.getEncryptor();
      encryptor.confirmPassword("secret");
      try (OPCPackage opc = OPCPackage.open(new ByteArrayInputStream(plain));
          OutputStream os = encryptor.getDataStream(fs)) {
        opc.save(os);
      }
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      fs.writeFilesystem(out);
      return out.toByteArray();
    } catch (Exception ex) {
      throw new IllegalStateException(ex);
    }
  }

  /**
   * "PPTX" com uma entrada que descompacta para {@code inflatedBytes} zeros (poucos KB no zip) e,
   * opcionalmente, macro.
   */
  public static byte[] zipBomb(long inflatedBytes) {
    return ooxml(inflatedBytes, false, 1);
  }

  public static byte[] pptxWithMacro() {
    return ooxml(0, true, 1);
  }

  /** Zip com cara de PPTX e {@code slides} entradas de slide (só o índice importa). */
  public static byte[] fakePptxWithSlides(int slides) {
    return ooxml(0, false, slides);
  }

  private static byte[] ooxml(long inflatedBytes, boolean macro, int slides) {
    try {
      ByteArrayOutputStream bytes = new ByteArrayOutputStream();
      try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
        put(
            zip,
            "[Content_Types].xml",
            "<?xml version=\"1.0\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/"
                + "content-types\"><Override PartName=\"/ppt/presentation.xml\" ContentType=\""
                + "application/vnd.openxmlformats-officedocument.presentationml.presentation."
                + "main+xml\"/></Types>");
        put(zip, "ppt/presentation.xml", "<p:presentation/>");
        for (int i = 1; i <= slides; i++) {
          put(zip, "ppt/slides/slide" + i + ".xml", "<p:sld/>");
        }
        if (macro) {
          put(zip, "ppt/vbaProject.bin", "macro");
        }
        if (inflatedBytes > 0) {
          zip.putNextEntry(new ZipEntry("ppt/media/bomb.bin"));
          byte[] zeros = new byte[1024 * 1024];
          for (long written = 0; written < inflatedBytes; written += zeros.length) {
            zip.write(zeros);
          }
          zip.closeEntry();
        }
      }
      return bytes.toByteArray();
    } catch (IOException ex) {
      throw new IllegalStateException(ex);
    }
  }

  private static void put(ZipOutputStream zip, String name, String content) throws IOException {
    zip.putNextEntry(new ZipEntry(name));
    zip.write(content.getBytes(StandardCharsets.UTF_8));
    zip.closeEntry();
  }
}
