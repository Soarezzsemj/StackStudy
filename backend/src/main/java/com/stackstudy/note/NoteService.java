package com.stackstudy.note;

import com.stackstudy.billing.Entitlements;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.error.RateLimitedException;
import com.stackstudy.common.security.CurrentUser;
import com.stackstudy.common.security.RateLimiter;
import com.stackstudy.common.web.PageResponse;
import com.stackstudy.note.NoteIndex.Filter;
import com.stackstudy.note.NoteIndex.Row;
import com.stackstudy.note.dto.NoteDtos.Highlight;
import com.stackstudy.note.dto.NoteDtos.LinkRef;
import com.stackstudy.note.dto.NoteDtos.NoteRef;
import com.stackstudy.note.dto.NoteDtos.NoteRequest;
import com.stackstudy.note.dto.NoteDtos.NoteResponse;
import com.stackstudy.note.dto.NoteDtos.NoteSummary;
import com.stackstudy.note.dto.NoteDtos.NotesConfig;
import com.stackstudy.note.dto.NoteDtos.TagCount;
import com.stackstudy.subject.SubjectRepository;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Cadernos (Fase 17): notas em Markdown no banco, com #tags, links {@code [[Título]]} e busca em
 * português. Toda escrita confere o limite de escritas por usuário, a versão (bloqueio otimista) e
 * atualiza tags, links e o vetor de busca na mesma transação. Títulos nunca vão para o log.
 */
@Service
public class NoteService {

  /** Tamanho do trecho mostrado na busca. */
  static final int SNIPPET_SIZE = 160;

  private final NoteRepository notes;
  private final NoteIndex index;
  private final SubjectRepository subjects;
  private final NoteProperties properties;
  private final RateLimiter limiter;
  private final CurrentUser currentUser;
  private final Entitlements entitlements;

  public NoteService(
      NoteRepository notes,
      NoteIndex index,
      SubjectRepository subjects,
      NoteProperties properties,
      RateLimiter limiter,
      CurrentUser currentUser,
      Entitlements entitlements) {
    this.notes = notes;
    this.index = index;
    this.subjects = subjects;
    this.properties = properties;
    this.limiter = limiter;
    this.currentUser = currentUser;
    this.entitlements = entitlements;
  }

  public NotesConfig config() {
    return new NotesConfig(
        properties.maxTitle(),
        properties.maxBody(),
        properties.maxNotesPerUser(),
        properties.maxTags(),
        properties.attachmentsEnabled(),
        properties.aiEnabled());
  }

  // ---------------------------------------------------------------------------
  // Leitura
  // ---------------------------------------------------------------------------

  @Transactional(readOnly = true)
  public PageResponse<NoteSummary> list(
      UUID subjectId, Boolean withoutSubject, String tag, String q, int page, int size) {
    Filter filter =
        new Filter(currentUser.id(), subjectId, Boolean.TRUE.equals(withoutSubject), tag, q);
    List<Row> rows = index.page(filter, page, size);
    long total = index.count(filter);
    Map<UUID, List<String>> tags = index.tagsOf(rows.stream().map(Row::id).toList());
    List<NoteSummary> items =
        rows.stream()
            .map(
                r -> {
                  String snippet = null;
                  List<Highlight> highlights = List.of();
                  if (filter.searching()) {
                    NoteText.Snippet s = NoteText.snippet(r.body(), q, SNIPPET_SIZE);
                    snippet = s.text();
                    highlights =
                        s.highlights().stream().map(h -> new Highlight(h[0], h[1])).toList();
                  }
                  return new NoteSummary(
                      r.id(),
                      r.subjectId(),
                      r.title(),
                      tags.getOrDefault(r.id(), List.of()),
                      r.version(),
                      r.createdAt(),
                      r.updatedAt(),
                      snippet,
                      highlights);
                })
            .toList();
    int totalPages = (int) ((total + size - 1) / size);
    return new PageResponse<>(items, page, size, total, totalPages, page + 1 < totalPages);
  }

  @Transactional(readOnly = true)
  public NoteResponse get(UUID id) {
    return response(findOwned(id));
  }

  @Transactional(readOnly = true)
  public List<NoteRef> backlinks(UUID id) {
    findOwned(id);
    return index.backlinks(currentUser.id(), id);
  }

  @Transactional(readOnly = true)
  public List<NoteRef> titles(String q) {
    return index.titles(currentUser.id(), q, 10);
  }

  @Transactional(readOnly = true)
  public List<TagCount> tags() {
    return index.tagCounts(currentUser.id());
  }

  /** Nota do usuário (para a exportação .md). */
  @Transactional(readOnly = true)
  public Note find(UUID id) {
    return findOwned(id);
  }

  // ---------------------------------------------------------------------------
  // Escrita
  // ---------------------------------------------------------------------------

  @Transactional
  public NoteResponse create(NoteRequest request) {
    UUID userId = currentUser.id();
    throttle(userId);
    if (notes.countByUserId(userId) >= properties.maxNotesPerUser()) {
      throw new ApiException(
          ErrorCode.NOTE_LIMIT_REACHED,
          "A user can have at most " + properties.maxNotesPerUser() + " notes");
    }
    // Fase 22: acima do espaço do plano, os cadernos ficam só leitura.
    entitlements.requireNotesWritable(userId, bytes(request.title().strip(), request.bodyMd()));
    Note note = new Note(userId);
    Derived derived = apply(note, request);
    notes.saveAndFlush(note);
    refresh(note, derived);
    // Links que já apontavam para este título passam a achar a nota.
    index.resolve(userId, note.getTitleKey());
    return response(note);
  }

  @Transactional
  public NoteResponse update(UUID id, NoteRequest request) {
    UUID userId = currentUser.id();
    throttle(userId);
    Note note = findOwned(id);
    if (request.version() == null) {
      throw ApiException.invalidField("version", "must not be null");
    }
    if (request.version() != note.getVersion()) {
      throw versionConflict();
    }
    entitlements.requireNotesWritable(
        userId,
        bytes(request.title().strip(), request.bodyMd())
            - bytes(note.getTitle(), note.getBodyMd()));
    String oldKey = note.getTitleKey();
    Derived derived = apply(note, request);
    try {
      notes.saveAndFlush(note);
    } catch (ObjectOptimisticLockingFailureException e) {
      // Outra aba salvou entre a leitura e a gravação.
      throw versionConflict();
    }
    refresh(note, derived);
    if (!oldKey.equals(note.getTitleKey())) {
      // Renomeou: o título antigo pode cair em outra nota (ou em nenhuma) e o novo, nesta.
      index.resolve(userId, oldKey);
      index.resolve(userId, note.getTitleKey());
    }
    return response(note);
  }

  @Transactional
  public void delete(UUID id) {
    UUID userId = currentUser.id();
    throttle(userId);
    Note note = findOwned(id);
    String key = note.getTitleKey();
    notes.delete(note);
    notes.flush();
    // Links para esta nota ficam sem destino ou vão para outra com o mesmo título.
    index.resolve(userId, key);
  }

  // ---------------------------------------------------------------------------

  /** Tamanho do texto (como o espaço do plano conta). */
  private static long bytes(String title, String body) {
    return (title == null ? 0 : title.getBytes(StandardCharsets.UTF_8).length)
        + (body == null ? 0 : body.getBytes(StandardCharsets.UTF_8).length);
  }

  private record Derived(List<String> tags, Map<String, String> links) {}

  /** Valida e aplica título, texto e pasta; devolve as tags e os links extraídos do texto. */
  private Derived apply(Note note, NoteRequest request) {
    String title = request.title().strip();
    if (title.isEmpty()) {
      throw ApiException.invalidField("title", "must not be blank");
    }
    if (title.length() > properties.maxTitle()) {
      throw ApiException.invalidField("title", "size must be at most " + properties.maxTitle());
    }
    String body = request.bodyMd() == null ? "" : request.bodyMd();
    if (body.length() > properties.maxBody()) {
      throw ApiException.invalidField("bodyMd", "size must be at most " + properties.maxBody());
    }
    UUID subjectId = request.subjectId();
    if (subjectId != null && !subjects.existsOwned(subjectId, currentUser.id())) {
      // Matéria de outro usuário parece não existir.
      throw ApiException.notFound("Subject");
    }
    List<String> tags = NoteText.tags(body);
    if (tags.size() > properties.maxTags()) {
      throw ApiException.invalidField(
          "bodyMd", "at most " + properties.maxTags() + " different #tags per note");
    }
    note.update(subjectId, title, body);
    return new Derived(tags, NoteText.links(body));
  }

  private void refresh(Note note, Derived derived) {
    index.replaceTags(note.getId(), derived.tags());
    index.replaceLinks(note.getUserId(), note.getId(), derived.links().keySet());
    index.updateSearch(note.getId(), note.getTitle(), note.getBodyMd());
  }

  private NoteResponse response(Note note) {
    Map<String, UUID> stored = index.linksOf(note.getId());
    List<LinkRef> links = new ArrayList<>();
    NoteText.links(note.getBodyMd())
        .forEach((key, title) -> links.add(new LinkRef(title, key, stored.get(key))));
    return new NoteResponse(
        note.getId(),
        note.getSubjectId(),
        note.getTitle(),
        note.getBodyMd(),
        NoteText.tags(note.getBodyMd()),
        links,
        note.getVersion(),
        note.getCreatedAt(),
        note.getUpdatedAt());
  }

  private void throttle(UUID userId) {
    NoteProperties.Limit rule = properties.writes();
    RateLimiter.Decision d = limiter.acquire("note-write:" + userId, rule.limit(), rule.window());
    if (!d.allowed()) {
      throw new RateLimitedException(d.retryAfterSeconds());
    }
  }

  private static ApiException versionConflict() {
    return new ApiException(
        ErrorCode.NOTE_VERSION_CONFLICT, "The note was changed elsewhere; reload it");
  }

  private Note findOwned(UUID id) {
    return notes
        .findByIdAndUserId(id, currentUser.id())
        .orElseThrow(() -> ApiException.notFound("Note"));
  }
}
