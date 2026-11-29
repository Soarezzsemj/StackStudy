package com.stackstudy.note;

import com.stackstudy.common.error.RateLimitedException;
import com.stackstudy.common.security.CurrentUser;
import com.stackstudy.common.security.RateLimiter;
import com.stackstudy.subject.SubjectRepository;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Exportação dos cadernos: uma nota em .md, ou todas num .zip montado em fluxo (uma nota por vez do
 * banco direto para a resposta, nada inteiro na memória), uma pasta por matéria.
 */
@Service
public class NoteExportService {

  /** Pasta das notas sem matéria dentro do .zip. */
  static final String NO_SUBJECT_FOLDER = "Sem matéria";

  /** .zip por usuário: é a operação mais pesada dos cadernos. */
  static final int ZIP_LIMIT = 5;

  static final Duration ZIP_WINDOW = Duration.ofMinutes(10);

  private final NoteService notes;
  private final NoteIndex index;
  private final SubjectRepository subjects;
  private final RateLimiter limiter;
  private final CurrentUser currentUser;

  public NoteExportService(
      NoteService notes,
      NoteIndex index,
      SubjectRepository subjects,
      RateLimiter limiter,
      CurrentUser currentUser) {
    this.notes = notes;
    this.index = index;
    this.subjects = subjects;
    this.limiter = limiter;
    this.currentUser = currentUser;
  }

  /** Uma nota pronta para baixar. */
  public record MarkdownFile(String fileName, String content) {}

  @Transactional(readOnly = true)
  public MarkdownFile markdown(java.util.UUID id) {
    Note note = notes.find(id);
    String subject =
        note.getSubjectId() == null
            ? null
            : subjects
                .findOwned(note.getSubjectId(), currentUser.id())
                .map(s -> s.getName())
                .orElse(null);
    String content =
        document(
            note.getTitle(),
            subject,
            NoteText.tags(note.getBodyMd()),
            note.getCreatedAt(),
            note.getUpdatedAt(),
            note.getBodyMd());
    return new MarkdownFile(NoteText.safeFileName(note.getTitle(), "nota") + ".md", content);
  }

  /** Confere o limite antes de abrir a resposta (depois disso já não dá para mandar 429). */
  public void checkZipLimit() {
    RateLimiter.Decision d =
        limiter.acquire("note-export:" + currentUser.id(), ZIP_LIMIT, ZIP_WINDOW);
    if (!d.allowed()) {
      throw new RateLimitedException(d.retryAfterSeconds());
    }
  }

  /** Escreve o .zip em {@code out}, nota por nota. */
  @Transactional(readOnly = true)
  public void zip(OutputStream out) throws IOException {
    ZipOutputStream zip = new ZipOutputStream(out, StandardCharsets.UTF_8);
    // Nomes já usados por pasta (sem diferenciar maiúsculas, como no Windows e no macOS).
    Map<String, Set<String>> used = new HashMap<>();
    try {
      index.streamAll(
          currentUser.id(),
          row -> {
            String folder =
                NoteText.safeFileName(
                    row.subject() == null ? NO_SUBJECT_FOLDER : row.subject(), NO_SUBJECT_FOLDER);
            String name =
                unique(
                    used.computeIfAbsent(folder.toLowerCase(Locale.ROOT), k -> new HashSet<>()),
                    NoteText.safeFileName(row.title(), "nota"));
            List<String> tags =
                row.tags() == null ? List.of() : Arrays.asList(row.tags().split(","));
            String content =
                document(
                    row.title(), row.subject(), tags, row.createdAt(), row.updatedAt(), row.body());
            try {
              zip.putNextEntry(new ZipEntry(folder + "/" + name + ".md"));
              zip.write(content.getBytes(StandardCharsets.UTF_8));
              zip.closeEntry();
            } catch (IOException e) {
              throw new UncheckedIOException(e);
            }
          });
    } catch (UncheckedIOException e) {
      throw e.getCause();
    }
    zip.finish();
  }

  /** "Nome", "Nome (2)", "Nome (3)"... dentro da mesma pasta. */
  static String unique(Set<String> used, String name) {
    String candidate = name;
    for (int i = 2; !used.add(candidate.toLowerCase(Locale.ROOT)); i++) {
      candidate = name + " (" + i + ")";
    }
    return candidate;
  }

  /** Markdown com front matter (título, matéria, tags e datas), lido pelo Obsidian e afins. */
  static String document(
      String title,
      String subject,
      List<String> tags,
      Instant created,
      Instant updated,
      String body) {
    StringBuilder md = new StringBuilder("---\n");
    md.append("title: ").append(NoteText.yamlString(title)).append('\n');
    if (subject != null) {
      md.append("subject: ").append(NoteText.yamlString(subject)).append('\n');
    }
    md.append("tags: [")
        .append(tags.stream().map(NoteText::yamlString).collect(Collectors.joining(", ")))
        .append("]\n");
    if (created != null) {
      md.append("created: ").append(created).append('\n');
    }
    if (updated != null) {
      md.append("updated: ").append(updated).append('\n');
    }
    md.append("---\n\n").append(body == null ? "" : body);
    if (!md.toString().endsWith("\n")) {
      md.append('\n');
    }
    return md.toString();
  }
}
