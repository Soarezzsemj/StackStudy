package com.stackstudy.noteai;

import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiProperties;
import com.stackstudy.ai.AiService;
import com.stackstudy.ai.AiService.Generated;
import com.stackstudy.ai.AiService.Ready;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.material.Difficulty;
import com.stackstudy.material.MaterialGenerationTask;
import com.stackstudy.material.MaterialGenerationTask.Generation;
import com.stackstudy.material.MaterialKind.SourceKind;
import com.stackstudy.note.Note;
import com.stackstudy.note.NoteProperties;
import com.stackstudy.note.NoteRepository;
import com.stackstudy.noteai.NoteSections.Section;
import com.stackstudy.noteai.NoteSummaryTask.Summary;
import com.stackstudy.noteai.dto.NoteAiDtos.NoteAiConfig;
import com.stackstudy.noteai.dto.NoteAiDtos.NoteAiRequest;
import com.stackstudy.noteai.dto.NoteAiDtos.NoteItemsResponse;
import com.stackstudy.noteai.dto.NoteAiDtos.SectionRef;
import com.stackstudy.noteai.dto.NoteAiDtos.SummaryPoint;
import com.stackstudy.noteai.dto.NoteAiDtos.SummaryResponse;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * IA nos cadernos (Fase 20): resumo em tópicos, flashcards e questionário da nota aberta (ou de um
 * trecho dela). Cada ação é uma geração pela {@link AiService} (cota, consentimento, convite, pausa
 * e limite por minuto da Fase 18), cobrada pelo seu tipo.
 *
 * <ul>
 *   <li>O texto vem do banco (nota do dono; de outro usuário = 404), nunca do pedido.
 *   <li>O resumo é só uma proposta: este serviço nunca grava na nota (só lê).
 *   <li>Flashcards e questões saem no formato da Fase 19 e são salvos pelas rotas dela.
 * </ul>
 *
 * Nada do texto vai para log; a chamada à IA fica fora de transação.
 */
@Service
public class NoteAiService {

  static final int DEFAULT_FLASHCARDS = 10;
  static final int DEFAULT_QUESTIONS = 5;

  /** Margem para os marcadores {@code [SECTION n]} e títulos no texto enviado. */
  private static final int MARKER_ROOM = 64;

  private final AiService ai;
  private final AiProperties aiProperties;
  private final NoteAiProperties properties;
  private final NoteProperties noteProperties;
  private final NoteRepository notes;

  public NoteAiService(
      AiService ai,
      AiProperties aiProperties,
      NoteAiProperties properties,
      NoteProperties noteProperties,
      NoteRepository notes) {
    this.ai = ai;
    this.aiProperties = aiProperties;
    this.properties = properties;
    this.noteProperties = noteProperties;
    this.notes = notes;
  }

  public NoteAiConfig config() {
    Ready ready = ready();
    return new NoteAiConfig(
        properties.maxChars(ready.plan()),
        aiProperties.costOf(AiKind.NOTE_SUMMARY),
        aiProperties.costOf(AiKind.FLASHCARDS),
        aiProperties.costOf(AiKind.QUIZ),
        MaterialGenerationTask.MAX_FLASHCARDS,
        MaterialGenerationTask.MAX_QUESTIONS);
  }

  /** "Resumir em tópicos": devolve a proposta; a nota não muda. */
  public SummaryResponse summarize(UUID noteId, NoteAiRequest request, String tz) {
    Input in = input(noteId, request);
    Generated<Summary> result =
        ai.generate(
            new NoteSummaryTask(in.sections().size()),
            NoteSections.prompt(in.sections()),
            in.maxChars(),
            tz);
    List<SummaryPoint> points =
        result.value().points().stream().map(p -> new SummaryPoint(p.text(), p.sources())).toList();
    return new SummaryResponse(
        in.note().getId(),
        in.note().getVersion(),
        in.fromSelection(),
        points,
        refs(in.sections()),
        result.value().discarded(),
        result.usage());
  }

  /** "Gerar flashcards desta nota" (tipo FLASHCARDS). */
  public NoteItemsResponse flashcards(UUID noteId, NoteAiRequest request, String tz) {
    int count = request.count() == null ? DEFAULT_FLASHCARDS : request.count();
    if (count > MaterialGenerationTask.MAX_FLASHCARDS) {
      throw ApiException.invalidField(
          "count", "must be at most " + MaterialGenerationTask.MAX_FLASHCARDS);
    }
    return items(noteId, request, count, 0, AiKind.FLASHCARDS, tz);
  }

  /** "Gerar questionário desta nota" (tipo QUIZ). */
  public NoteItemsResponse quiz(UUID noteId, NoteAiRequest request, String tz) {
    int count = request.count() == null ? DEFAULT_QUESTIONS : request.count();
    if (count > MaterialGenerationTask.MAX_QUESTIONS) {
      throw ApiException.invalidField(
          "count", "must be at most " + MaterialGenerationTask.MAX_QUESTIONS);
    }
    return items(noteId, request, 0, count, AiKind.QUIZ, tz);
  }

  private NoteItemsResponse items(
      UUID noteId, NoteAiRequest request, int cards, int questions, AiKind kind, String tz) {
    Input in = input(noteId, request);
    List<String> topics = NoteSections.topics(in.note().getTitle(), in.sections());
    if (topics.isEmpty()) {
      throw ApiException.invalidField("text", "must not be blank");
    }
    Difficulty difficulty = request.difficulty() == null ? Difficulty.MEDIUM : request.difficulty();
    MaterialGenerationTask task =
        new MaterialGenerationTask(
            SourceKind.SECTION, in.sections().size(), topics, cards, questions, difficulty, kind);
    Generated<Generation> result =
        ai.generate(task, NoteSections.prompt(in.sections()), in.maxChars(), tz);
    Generation g = result.value();
    return new NoteItemsResponse(
        in.note().getId(),
        in.note().getSubjectId(),
        SourceKind.SECTION,
        in.note().getTitle(),
        topics,
        g.cards(),
        g.questions(),
        g.discardedCards(),
        g.discardedQuestions(),
        refs(in.sections()),
        result.usage());
  }

  // ---------------------------------------------------------------------------
  // Apoio
  // ---------------------------------------------------------------------------

  /** Texto escolhido, já conferido, e o teto de caracteres da chamada. */
  private record Input(Note note, List<Section> sections, boolean fromSelection, int maxChars) {}

  /**
   * IA dos cadernos ligada (senão 404) e visível para o usuário (senão 404, pela {@link
   * AiService}).
   */
  private Ready ready() {
    if (!noteProperties.aiEnabled()) {
      throw ApiException.notFound("Resource");
    }
    return ai.currentReady();
  }

  private Input input(UUID noteId, NoteAiRequest request) {
    Ready ready = ready();
    Note note =
        notes
            .findByIdAndUserId(noteId, ready.userId())
            .orElseThrow(() -> ApiException.notFound("Note"));
    if (note.getVersion() != request.version()) {
      throw new ApiException(
          ErrorCode.NOTE_VERSION_CONFLICT, "The note was changed elsewhere; reload it");
    }
    String body = note.getBodyMd();
    boolean fromSelection = request.selectionStart() != null || request.selectionEnd() != null;
    String text = body;
    if (fromSelection) {
      int start = request.selectionStart() == null ? 0 : request.selectionStart();
      int end = request.selectionEnd() == null ? body.length() : request.selectionEnd();
      if (start >= end || end > body.length()) {
        throw ApiException.invalidField("selectionEnd", "invalid selection");
      }
      text = body.substring(start, end);
    }
    if (text.isBlank()) {
      throw ApiException.invalidField("text", "must not be blank");
    }
    int max = properties.maxChars(ready.plan());
    if (text.length() > max) {
      throw new ApiException(
          ErrorCode.AI_NOTE_TOO_LONG, "Text is longer than " + max + " characters; select less");
    }
    // Trecho selecionado: as seções são as do trecho, e a primeira leva o título da nota.
    List<Section> sections = NoteSections.split(note.getTitle(), text);
    if (sections.isEmpty()) {
      throw ApiException.invalidField("text", "must not be blank");
    }
    int room = max + MARKER_ROOM * (sections.size() + 1);
    return new Input(note, sections, fromSelection, room);
  }

  private static List<SectionRef> refs(List<Section> sections) {
    return sections.stream()
        .map(s -> new SectionRef(s.number(), s.heading(), s.excerpt()))
        .toList();
  }
}
