package com.stackstudy.material;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.material.ExtractedMaterial.Page;
import com.stackstudy.material.MaterialProperties.Limits;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.util.unit.DataSize;

/**
 * Leitura do material sem Spring: limites por plano antes de ler tudo, tipo pelo conteúdo, arquivo
 * protegido, zip bomb, macro, página/slide de cada trecho e o corte pelo tamanho do texto.
 */
class MaterialExtractorTest {

  static final Limits FREE = new Limits(DataSize.ofMegabytes(5), 20, 60_000);

  static MaterialProperties props(DataSize maxUncompressed) {
    return new MaterialProperties(
        FREE,
        new Limits(DataSize.ofMegabytes(20), 100, 200_000),
        new Limits(DataSize.ofMegabytes(50), 300, 400_000),
        Duration.ofSeconds(20),
        200,
        maxUncompressed,
        2,
        100,
        Duration.ofMinutes(30));
  }

  final MaterialExtractor extractor = new MaterialExtractor(props(DataSize.ofMegabytes(10)));

  @TempDir Path dir;

  @AfterEach
  void tearDown() {
    extractor.shutdown();
  }

  private Path write(String name, byte[] bytes) throws IOException {
    Path file = dir.resolve(name);
    Files.write(file, bytes);
    return file;
  }

  private ExtractedMaterial read(String name, byte[] bytes, Limits limits) throws IOException {
    Path file = write(name, bytes);
    MaterialKind kind = extractor.detect(file, name);
    return extractor.extract(file, kind, limits);
  }

  private static ErrorCode codeOf(Throwable ex) {
    return ((ApiException) ex).getCode();
  }

  // ---------------------------------------------------------------------------
  // Upload: limite do plano antes de ler
  // ---------------------------------------------------------------------------

  @Test
  void declaredSizeAboveTheLimitIsRefusedWithoutReadingTheBody() {
    InputStream untouchable =
        new InputStream() {
          @Override
          public int read() {
            throw new AssertionError("the body must not be read");
          }

          @Override
          public int read(byte[] b, int off, int len) {
            throw new AssertionError("the body must not be read");
          }
        };
    assertThatThrownBy(() -> MaterialUpload.receive(untouchable, 6_000_000, 5_000_000))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_TOO_LARGE));
  }

  @Test
  void undeclaredSizeStopsReadingRightAfterTheLimit() {
    AtomicLong read = new AtomicLong();
    // Corpo "infinito" sem Content-Length: o contador corta logo depois do limite.
    InputStream endless =
        new InputStream() {
          @Override
          public int read() {
            read.incrementAndGet();
            return 0;
          }

          @Override
          public int read(byte[] b, int off, int len) {
            read.addAndGet(len);
            return len;
          }
        };
    long limit = 1_000_000;
    assertThatThrownBy(() -> MaterialUpload.receive(endless, -1, limit))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_TOO_LARGE));
    assertThat(read.get()).isLessThanOrEqualTo(limit + MaterialUpload.BUFFER);
  }

  @Test
  void uploadKeepsAHashAndDeletesTheTemporaryFileOnClose() {
    byte[] bytes = "abc".getBytes(StandardCharsets.UTF_8);
    Path file;
    try (MaterialUpload upload = MaterialUpload.receive(new ByteArrayInputStream(bytes), 3, 10)) {
      file = upload.file();
      assertThat(file).exists();
      assertThat(upload.sha256())
          .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
    assertThat(file).doesNotExist();
  }

  @Test
  void emptyUploadIsInvalid() {
    assertThatThrownBy(() -> MaterialUpload.receive(new ByteArrayInputStream(new byte[0]), 0, 10))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.VALIDATION_ERROR));
  }

  // ---------------------------------------------------------------------------
  // Tipo pelo conteúdo
  // ---------------------------------------------------------------------------

  @Test
  void typeComesFromTheContentNotTheExtension() throws IOException {
    Path textAsPdf = write("aula.pdf", "isto nao e um pdf".getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> extractor.detect(textAsPdf, "aula.pdf"))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_UNSUPPORTED_TYPE));

    // PDF de verdade com extensão de outro tipo: também recusado.
    Path pdfAsDocx = write("aula.docx", MaterialFixtures.pdf(List.of("Page one")));
    assertThatThrownBy(() -> extractor.detect(pdfAsDocx, "aula.docx"))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_UNSUPPORTED_TYPE));

    assertThat(extractor.detect(write("a.pdf", MaterialFixtures.pdf(List.of("x"))), "a.pdf"))
        .isEqualTo(MaterialKind.PDF);
    assertThat(extractor.detect(write("b.pptx", MaterialFixtures.pptx(List.of("x"))), "b.pptx"))
        .isEqualTo(MaterialKind.PPTX);
    assertThat(extractor.detect(write("c.docx", MaterialFixtures.docx(List.of("x"))), "c.docx"))
        .isEqualTo(MaterialKind.DOCX);
    // Sem extensão: vale o conteúdo.
    assertThat(extractor.detect(write("semnome", MaterialFixtures.pdf(List.of("x"))), "semnome"))
        .isEqualTo(MaterialKind.PDF);
  }

  @Test
  void encryptedFilesAreRefused() throws IOException {
    assertThatThrownBy(() -> read("s.pdf", MaterialFixtures.encryptedPdf(), FREE))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_ENCRYPTED));
    Path docx = write("s.docx", MaterialFixtures.encryptedDocx());
    assertThatThrownBy(() -> extractor.detect(docx, "s.docx"))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_ENCRYPTED));
  }

  @Test
  void macrosAreRefused() throws IOException {
    Path file = write("m.pptx", MaterialFixtures.pptxWithMacro());
    assertThatThrownBy(() -> extractor.detect(file, "m.pptx"))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_UNSUPPORTED_TYPE));
  }

  @Test
  void zipBombIsRefusedByTheRealUncompressedSize() throws IOException {
    // ~30 MB de zeros cabem em poucos KB; o limite aqui é 10 MB descompactados.
    byte[] bomb = MaterialFixtures.zipBomb(30L * 1024 * 1024);
    assertThat(bomb.length).isLessThan(1024 * 1024);
    assertThatThrownBy(() -> read("bomba.pptx", bomb, FREE))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_UNREADABLE));
  }

  @Test
  void tooManyZipEntriesIsRefused() throws IOException {
    byte[] many = MaterialFixtures.fakePptxWithSlides(250);
    Limits roomy = new Limits(DataSize.ofMegabytes(5), 1000, 60_000);
    assertThatThrownBy(() -> read("muitas.pptx", many, roomy))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_UNREADABLE));
  }

  // ---------------------------------------------------------------------------
  // Páginas e slides
  // ---------------------------------------------------------------------------

  @Test
  void pdfKeepsThePageOfEachExcerpt() throws IOException {
    ExtractedMaterial m =
        read("aula.pdf", MaterialFixtures.pdf(List.of("First page", "", "Third page")), FREE);
    assertThat(m.kind()).isEqualTo(MaterialKind.PDF);
    assertThat(m.pageCount()).isEqualTo(3);
    // A página sem texto fica de fora, mas a numeração continua a do arquivo.
    assertThat(m.pages()).extracting(Page::number).containsExactly(1, 3);
    assertThat(m.pages().get(1).text()).isEqualTo("Third page");
    assertThat(m.prompt()).contains("[PAGE 1]\nFirst page").contains("[PAGE 3]\nThird page");
    assertThat(m.truncatedAfter()).isNull();
  }

  @Test
  void pptxKeepsTheSlideOfEachExcerpt() throws IOException {
    ExtractedMaterial m =
        read("slides.pptx", MaterialFixtures.pptx(List.of("Intro", "Main idea", "Summary")), FREE);
    assertThat(m.kind()).isEqualTo(MaterialKind.PPTX);
    assertThat(m.pageCount()).isEqualTo(3);
    assertThat(m.pages()).extracting(Page::number).containsExactly(1, 2, 3);
    assertThat(m.pages().get(1).text()).isEqualTo("Main idea");
    assertThat(m.prompt()).contains("[SLIDE 2]\nMain idea");
  }

  @Test
  void docxCountsPagesByPageBreaks() throws IOException {
    ExtractedMaterial m =
        read("texto.docx", MaterialFixtures.docx(List.of("Page one", "Page two")), FREE);
    assertThat(m.kind()).isEqualTo(MaterialKind.DOCX);
    assertThat(m.pageCount()).isEqualTo(2);
    assertThat(m.pages()).extracting(Page::number).containsExactly(1, 2);
    assertThat(m.pages().get(1).text()).isEqualTo("Page two");
  }

  @Test
  void pageLimitOfThePlanIsCheckedBeforeExtracting() throws IOException {
    List<String> pages = IntStream.rangeClosed(1, 21).mapToObj(i -> "Page " + i).toList();
    assertThatThrownBy(() -> read("longo.pdf", MaterialFixtures.pdf(pages), FREE))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_TOO_MANY_PAGES));
    assertThatThrownBy(() -> read("longo.pptx", MaterialFixtures.pptx(pages), FREE))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_TOO_MANY_PAGES));
    assertThatThrownBy(() -> read("longo.docx", MaterialFixtures.docx(pages), FREE))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_TOO_MANY_PAGES));
    // O limite do plano Estudante aceita o mesmo arquivo.
    Limits student = new Limits(DataSize.ofMegabytes(20), 100, 200_000);
    assertThat(read("ok.pdf", MaterialFixtures.pdf(pages), student).pageCount()).isEqualTo(21);
  }

  @Test
  void slidesAreCountedFromTheZipIndexBeforeOpeningThePresentation() throws IOException {
    // Zip com 21 entradas de slide e conteúdo inválido: a recusa vem antes de o POI abrir.
    byte[] fake = MaterialFixtures.fakePptxWithSlides(21);
    assertThatThrownBy(() -> read("indice.pptx", fake, FREE))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_TOO_MANY_PAGES));
  }

  @Test
  void textAboveThePlanLimitIsCutAtAPageBoundary() {
    List<Page> pages = new ArrayList<>();
    for (int i = 1; i <= 5; i++) {
      pages.add(new Page(i, "x".repeat(100)));
    }
    ExtractedMaterial m = ExtractedMaterial.fit(MaterialKind.PDF, 5, pages, 350);
    assertThat(m.pages()).extracting(Page::number).containsExactly(1, 2, 3);
    assertThat(m.truncatedAfter()).isEqualTo(3);
    assertThat(m.prompt().length()).isLessThanOrEqualTo(350);

    // Uma página sozinha maior que o limite: cortada.
    ExtractedMaterial one =
        ExtractedMaterial.fit(MaterialKind.PDF, 1, List.of(new Page(1, "y".repeat(500))), 100);
    assertThat(one.pages()).hasSize(1);
    assertThat(one.prompt().length()).isLessThanOrEqualTo(100);
  }

  @Test
  void pdfWithoutTextIsReportedAsSuch() throws IOException {
    assertThatThrownBy(() -> read("scan.pdf", MaterialFixtures.pdf(List.of("", "")), FREE))
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_NO_TEXT));
  }

  @Test
  void corruptedFileIsUnreadable() throws IOException {
    byte[] broken = "%PDF-1.7\nlixo sem estrutura".getBytes(StandardCharsets.US_ASCII);
    assertThatThrownBy(() -> read("quebrado.pdf", broken, FREE))
        .satisfies(
            ex ->
                assertThat(codeOf(ex))
                    .isIn(ErrorCode.MATERIAL_UNREADABLE, ErrorCode.MATERIAL_NO_TEXT));
  }

  @Test
  void deadlineStopsTheExtraction() {
    MaterialExtractor.Deadline past = new MaterialExtractor.Deadline(System.nanoTime() - 1);
    assertThatThrownBy(past::check)
        .satisfies(ex -> assertThat(codeOf(ex)).isEqualTo(ErrorCode.MATERIAL_TIMEOUT));
  }
}
