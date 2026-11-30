package com.stackstudy.material;

import com.stackstudy.common.error.ApiError;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.material.ExtractedMaterial.Page;
import com.stackstudy.material.MaterialProperties.Limits;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.openxml4j.opc.OPCPackage;
import org.apache.poi.openxml4j.opc.PackageAccess;
import org.apache.poi.openxml4j.opc.PackagePart;
import org.apache.poi.openxml4j.opc.PackagingURIHelper;
import org.apache.poi.openxml4j.util.ZipSecureFile;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;
import org.apache.poi.sl.usermodel.Placeholder;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFGroupShape;
import org.apache.poi.xslf.usermodel.XSLFNotes;
import org.apache.poi.xslf.usermodel.XSLFShape;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTable;
import org.apache.poi.xslf.usermodel.XSLFTableCell;
import org.apache.poi.xslf.usermodel.XSLFTableRow;
import org.apache.poi.xslf.usermodel.XSLFTextShape;
import org.springframework.stereotype.Component;

/**
 * Lê o texto do material no servidor (PDFBox para PDF; Apache POI para PPTX e DOCX), sem serviço
 * externo, guardando de qual página ou slide cada trecho veio.
 *
 * <p>Proteções, nesta ordem: tipo pelo CONTEÚDO (a extensão só precisa concordar); arquivo
 * protegido por senha recusado; PPTX/DOCX com macro recusado; número de entradas do zip e tamanho
 * descompactado REAL limitados (anti zip bomb); páginas/slides contados antes de extrair o texto;
 * tempo limite (prazo conferido a cada página e corte da espera); no máximo {@code
 * maxConcurrentExtractions} ao mesmo tempo. Nenhum link externo é seguido (PDFBox e POI só leem o
 * próprio arquivo; relações externas do OOXML são ignoradas).
 */
@Component
public class MaterialExtractor {

  private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);
  private static final byte[] ZIP_MAGIC = {0x50, 0x4B, 0x03, 0x04};
  private static final byte[] OLE2_MAGIC = {
    (byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1
  };
  private static final Pattern SLIDE_ENTRY = Pattern.compile("ppt/slides/slide\\d+\\.xml");
  private static final Pattern APP_PAGES = Pattern.compile("<(?:\\w+:)?Pages>(\\d+)<");
  private static final String W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  private static final int MAX_SMALL_PART = 512 * 1024;

  private final MaterialProperties properties;
  private final ThreadPoolExecutor executor;

  public MaterialExtractor(MaterialProperties properties) {
    this.properties = properties;
    AtomicInteger seq = new AtomicInteger();
    int threads = properties.maxConcurrentExtractions();
    // Fila zero: com todas as vagas ocupadas, recusa na hora (AI_BUSY) em vez de enfileirar.
    this.executor =
        new ThreadPoolExecutor(
            threads,
            threads,
            30,
            TimeUnit.SECONDS,
            new SynchronousQueue<>(),
            r -> {
              Thread t = new Thread(r, "material-extract-" + seq.incrementAndGet());
              t.setDaemon(true);
              return t;
            });
    executor.allowCoreThreadTimeOut(true);
    // O POI confere a razão de compressão e o tamanho de cada entrada ao ler (complementa a
    // varredura própria abaixo).
    ZipSecureFile.setMinInflateRatio(0.01);
    ZipSecureFile.setMaxEntrySize(properties.maxUncompressed().toBytes());
  }

  @PreDestroy
  void shutdown() {
    executor.shutdownNow();
  }

  // ---------------------------------------------------------------------------
  // Tipo pelo conteúdo
  // ---------------------------------------------------------------------------

  /**
   * Tipo pelo conteúdo (assinatura e estrutura), nunca só pela extensão. Extensão presente e
   * diferente do conteúdo = recusado (ex.: texto renomeado para .pdf).
   */
  public MaterialKind detect(Path file, String fileName) {
    byte[] head = readHead(file, 8);
    MaterialKind kind;
    if (startsWith(head, PDF_MAGIC)) {
      kind = MaterialKind.PDF;
    } else if (startsWith(head, ZIP_MAGIC)) {
      kind = detectOoxml(file);
    } else if (startsWith(head, OLE2_MAGIC)) {
      // OOXML protegido por senha vira um contêiner OLE2 com "EncryptionInfo"; o resto é .doc/.ppt
      // antigo (não aceito).
      if (isEncryptedOle2(file)) {
        throw new ApiException(ErrorCode.MATERIAL_ENCRYPTED, "File is password protected");
      }
      throw unsupported("legacy format");
    } else {
      throw unsupported("unknown content");
    }
    String ext = MaterialKind.extensionOf(fileName);
    boolean matches =
        ext.isEmpty()
            || ext.equals(kind.extension())
            || (kind == MaterialKind.PPTX && ext.equals("ppsx"));
    if (!matches) {
      throw unsupported("extension does not match the content");
    }
    return kind;
  }

  private MaterialKind detectOoxml(Path file) {
    try (ZipFile zip = new ZipFile(file.toFile())) {
      String types = readSmallEntry(zip, "[Content_Types].xml");
      if (types == null) {
        throw unsupported("not an office document");
      }
      if (types.toLowerCase(java.util.Locale.ROOT).contains("macroenabled")
          || zip.getEntry("ppt/vbaProject.bin") != null
          || zip.getEntry("word/vbaProject.bin") != null) {
        throw unsupported("macros are not allowed");
      }
      if (zip.getEntry("ppt/presentation.xml") != null) {
        return MaterialKind.PPTX;
      }
      if (zip.getEntry("word/document.xml") != null) {
        return MaterialKind.DOCX;
      }
      throw unsupported("not a presentation or document");
    } catch (IOException ex) {
      throw unreadable();
    }
  }

  private static boolean isEncryptedOle2(Path file) {
    try (POIFSFileSystem fs = new POIFSFileSystem(file.toFile(), true)) {
      return fs.getRoot().hasEntry("EncryptionInfo");
    } catch (IOException | RuntimeException ex) {
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Extração
  // ---------------------------------------------------------------------------

  /** Extrai em outra thread, com tempo limite; acima do limite do plano é recusado antes. */
  public ExtractedMaterial extract(Path file, MaterialKind kind, Limits limits) {
    Duration timeout = properties.extractionTimeout();
    Deadline deadline = new Deadline(System.nanoTime() + timeout.toNanos());
    Callable<ExtractedMaterial> job =
        () ->
            switch (kind) {
              case PDF -> pdf(file, limits, deadline);
              case PPTX -> pptx(file, limits, deadline);
              case DOCX -> docx(file, limits, deadline);
            };
    Future<ExtractedMaterial> future;
    try {
      future = executor.submit(job);
    } catch (RejectedExecutionException ex) {
      throw new ApiException(ErrorCode.AI_BUSY, "Too many files being read, try again");
    }
    try {
      ExtractedMaterial result = future.get(timeout.toMillis() + 1000, TimeUnit.MILLISECONDS);
      if (result.pages().isEmpty()) {
        // PDF escaneado (só imagem) ou documento sem texto.
        throw new ApiException(ErrorCode.MATERIAL_NO_TEXT, "No text found in the file");
      }
      return result;
    } catch (TimeoutException ex) {
      future.cancel(true);
      throw timeout();
    } catch (InterruptedException ex) {
      future.cancel(true);
      Thread.currentThread().interrupt();
      throw timeout();
    } catch (ExecutionException ex) {
      if (ex.getCause() instanceof ApiException api) {
        throw api;
      }
      // Nunca a mensagem da biblioteca (pode citar trecho do arquivo).
      throw unreadable();
    }
  }

  ExtractedMaterial pdf(Path file, Limits limits, Deadline deadline) throws IOException {
    PDDocument doc;
    try {
      // Cache em arquivo temporário (não em memória): cabe no Render Free.
      doc = Loader.loadPDF(file.toFile(), IOUtils.createTempFileOnlyStreamCache());
    } catch (InvalidPasswordException ex) {
      throw new ApiException(ErrorCode.MATERIAL_ENCRYPTED, "File is password protected");
    }
    try (doc) {
      if (doc.isEncrypted()) {
        throw new ApiException(ErrorCode.MATERIAL_ENCRYPTED, "File is password protected");
      }
      int pageCount = doc.getNumberOfPages();
      checkPages(pageCount, limits);
      PDFTextStripper stripper = new PDFTextStripper();
      List<Page> pages = new ArrayList<>();
      long chars = 0;
      for (int i = 1; i <= pageCount && chars <= limits.maxChars(); i++) {
        deadline.check();
        stripper.setStartPage(i);
        stripper.setEndPage(i);
        String text = MaterialText.tidy(stripper.getText(doc));
        pages.add(new Page(i, text));
        chars += text.length();
      }
      return ExtractedMaterial.fit(MaterialKind.PDF, pageCount, pages, limits.maxChars());
    }
  }

  ExtractedMaterial pptx(Path file, Limits limits, Deadline deadline) throws IOException {
    try (ZipFile zip = new ZipFile(file.toFile())) {
      int slides = scanZip(zip, deadline);
      // Slides contados pelo índice do zip, ANTES de abrir a apresentação.
      checkPages(Math.max(1, slides), limits);
      inflateAll(zip, deadline);
    }
    try (OPCPackage pkg = OPCPackage.open(file.toFile(), PackageAccess.READ);
        XMLSlideShow show = new XMLSlideShow(pkg)) {
      List<XSLFSlide> all = show.getSlides();
      checkPages(Math.max(1, all.size()), limits);
      List<Page> pages = new ArrayList<>();
      long chars = 0;
      for (int i = 0; i < all.size() && chars <= limits.maxChars(); i++) {
        deadline.check();
        XSLFSlide slide = all.get(i);
        StringBuilder sb = new StringBuilder();
        for (XSLFShape shape : slide.getShapes()) {
          appendShape(shape, sb, false);
        }
        XSLFNotes notes = slide.getNotes();
        if (notes != null) {
          for (XSLFShape shape : notes.getShapes()) {
            appendShape(shape, sb, true);
          }
        }
        String text = MaterialText.tidy(sb.toString());
        pages.add(new Page(i + 1, text));
        chars += text.length();
      }
      return ExtractedMaterial.fit(
          MaterialKind.PPTX, Math.max(1, all.size()), pages, limits.maxChars());
    } catch (org.apache.poi.openxml4j.exceptions.InvalidFormatException ex) {
      throw unreadable();
    }
  }

  /** Texto de uma forma (caixas, grupos e tabelas); nas anotações, só o corpo. */
  private static void appendShape(XSLFShape shape, StringBuilder sb, boolean notes) {
    if (shape instanceof XSLFGroupShape group) {
      for (XSLFShape child : group.getShapes()) {
        appendShape(child, sb, notes);
      }
    } else if (shape instanceof XSLFTable table) {
      for (XSLFTableRow row : table) {
        for (XSLFTableCell cell : row) {
          sb.append(cell.getText()).append('\t');
        }
        sb.append('\n');
      }
    } else if (shape instanceof XSLFTextShape text) {
      if (notes && text.getTextType() != Placeholder.BODY) {
        return;
      }
      sb.append(text.getText()).append('\n');
    }
  }

  ExtractedMaterial docx(Path file, Limits limits, Deadline deadline) throws IOException {
    try (ZipFile zip = new ZipFile(file.toFile())) {
      scanZip(zip, deadline);
      // Páginas declaradas pelo editor (docProps/app.xml), quando houver: recusa antes de ler.
      String app = readSmallEntry(zip, "docProps/app.xml");
      if (app != null) {
        Matcher m = APP_PAGES.matcher(app);
        if (m.find()) {
          checkPages(Integer.parseInt(m.group(1).length() > 6 ? "999999" : m.group(1)), limits);
        }
      }
      inflateAll(zip, deadline);
    }
    try (OPCPackage pkg = OPCPackage.open(file.toFile(), PackageAccess.READ)) {
      PackagePart main = pkg.getPart(PackagingURIHelper.createPartName("/word/document.xml"));
      if (main == null) {
        throw unreadable();
      }
      try (InputStream in = main.getInputStream()) {
        return docxText(in, limits, deadline);
      }
    } catch (org.apache.poi.openxml4j.exceptions.InvalidFormatException | XMLStreamException ex) {
      throw unreadable();
    }
  }

  /**
   * Lê o {@code document.xml} em fluxo (StAX, sem DTD nem entidade externa). Página nova em quebra
   * de página explícita, em "pageBreakBefore" e nas marcas de página que o Word grava ao salvar
   * ({@code lastRenderedPageBreak}): o número é aproximado para arquivos que não vieram do Word.
   */
  static ExtractedMaterial docxText(InputStream in, Limits limits, Deadline deadline)
      throws XMLStreamException {
    XMLInputFactory factory = XMLInputFactory.newFactory();
    factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
    factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
    XMLStreamReader xml = factory.createXMLStreamReader(in);
    List<Page> pages = new ArrayList<>();
    StringBuilder current = new StringBuilder();
    int page = 1;
    long chars = 0;
    boolean inText = false;
    int events = 0;
    try {
      while (xml.hasNext()) {
        int event = xml.next();
        if (++events % 2000 == 0) {
          deadline.check();
        }
        boolean w = event != XMLStreamConstants.CHARACTERS && W_NS.equals(nsOf(xml, event));
        if (event == XMLStreamConstants.START_ELEMENT && w) {
          String name = xml.getLocalName();
          boolean breakHere =
              switch (name) {
                case "t" -> {
                  inText = true;
                  yield false;
                }
                case "tab" -> {
                  current.append('\t');
                  yield false;
                }
                case "cr" -> {
                  current.append('\n');
                  yield false;
                }
                case "br" -> {
                  if ("page".equals(xml.getAttributeValue(W_NS, "type"))) {
                    yield true;
                  }
                  current.append('\n');
                  yield false;
                }
                case "lastRenderedPageBreak" -> true;
                case "pageBreakBefore" -> {
                  String val = xml.getAttributeValue(W_NS, "val");
                  yield val == null || !(val.equals("false") || val.equals("0"));
                }
                default -> false;
              };
          if (breakHere && !current.toString().isBlank()) {
            String text = MaterialText.tidy(current.toString());
            pages.add(new Page(page, text));
            chars += text.length();
            current.setLength(0);
            page++;
            checkPages(page, limits);
            if (chars > limits.maxChars()) {
              break;
            }
          }
        } else if (event == XMLStreamConstants.END_ELEMENT && w) {
          switch (xml.getLocalName()) {
            case "t" -> inText = false;
            case "p" -> current.append('\n');
            case "tc" -> current.append('\t');
            default -> {
              // nada
            }
          }
        } else if (event == XMLStreamConstants.CHARACTERS && inText) {
          current.append(xml.getText());
        }
      }
    } finally {
      xml.close();
    }
    if (!current.toString().isBlank() && chars <= limits.maxChars()) {
      pages.add(new Page(page, MaterialText.tidy(current.toString())));
    }
    return ExtractedMaterial.fit(MaterialKind.DOCX, page, pages, limits.maxChars());
  }

  private static String nsOf(XMLStreamReader xml, int event) {
    return event == XMLStreamConstants.START_ELEMENT || event == XMLStreamConstants.END_ELEMENT
        ? xml.getNamespaceURI()
        : null;
  }

  // ---------------------------------------------------------------------------
  // Zip (anti zip bomb)
  // ---------------------------------------------------------------------------

  /** Confere o índice do zip (entradas, macros, caminhos) e conta os slides. */
  int scanZip(ZipFile zip, Deadline deadline) {
    int entries = 0;
    int slides = 0;
    Enumeration<? extends ZipEntry> all = zip.entries();
    while (all.hasMoreElements()) {
      ZipEntry entry = all.nextElement();
      if (++entries > properties.maxZipEntries()) {
        throw unreadable();
      }
      String name = entry.getName();
      if (name.endsWith("vbaProject.bin")) {
        throw unsupported("macros are not allowed");
      }
      if (SLIDE_ENTRY.matcher(name).matches()) {
        slides++;
      }
      if (entries % 200 == 0) {
        deadline.check();
      }
    }
    return slides;
  }

  /**
   * Descompacta tudo contando os bytes de verdade (o tamanho declarado no zip pode mentir) e recusa
   * ao passar do limite, antes de entregar o arquivo ao POI.
   */
  void inflateAll(ZipFile zip, Deadline deadline) throws IOException {
    long max = properties.maxUncompressed().toBytes();
    long total = 0;
    byte[] buffer = new byte[64 * 1024];
    Enumeration<? extends ZipEntry> all = zip.entries();
    while (all.hasMoreElements()) {
      ZipEntry entry = all.nextElement();
      if (entry.isDirectory()) {
        continue;
      }
      try (InputStream in = zip.getInputStream(entry)) {
        int n;
        while ((n = in.read(buffer)) != -1) {
          total += n;
          if (total > max) {
            throw unreadable();
          }
        }
      }
      deadline.check();
    }
  }

  private static String readSmallEntry(ZipFile zip, String name) throws IOException {
    ZipEntry entry = zip.getEntry(name);
    if (entry == null) {
      return null;
    }
    try (InputStream in = zip.getInputStream(entry)) {
      byte[] bytes = in.readNBytes(MAX_SMALL_PART);
      return new String(bytes, StandardCharsets.UTF_8);
    }
  }

  // ---------------------------------------------------------------------------
  // Apoio
  // ---------------------------------------------------------------------------

  /** Prazo da extração, conferido a cada página (o PDFBox não para com interrupção). */
  record Deadline(long nanos) {
    void check() {
      if (System.nanoTime() > nanos || Thread.currentThread().isInterrupted()) {
        throw timeout();
      }
    }
  }

  static void checkPages(int pages, Limits limits) {
    if (pages > limits.maxPages()) {
      throw new ApiException(
          ErrorCode.MATERIAL_TOO_MANY_PAGES,
          "File has more pages than the plan limit",
          List.of(new ApiError.FieldProblem("file", "max " + limits.maxPages() + " pages")));
    }
  }

  private static byte[] readHead(Path file, int n) {
    try (InputStream in = Files.newInputStream(file)) {
      return in.readNBytes(n);
    } catch (IOException ex) {
      throw unreadable();
    }
  }

  private static boolean startsWith(byte[] data, byte[] prefix) {
    if (data.length < prefix.length) {
      return false;
    }
    for (int i = 0; i < prefix.length; i++) {
      if (data[i] != prefix[i]) {
        return false;
      }
    }
    return true;
  }

  static ApiException unsupported(String why) {
    return new ApiException(
        ErrorCode.MATERIAL_UNSUPPORTED_TYPE,
        "Only PDF, PPTX and DOCX files are accepted",
        List.of(new ApiError.FieldProblem("file", why)));
  }

  static ApiException unreadable() {
    return new ApiException(ErrorCode.MATERIAL_UNREADABLE, "Could not read the file");
  }

  static ApiException timeout() {
    return new ApiException(ErrorCode.MATERIAL_TIMEOUT, "Reading the file took too long");
  }
}
