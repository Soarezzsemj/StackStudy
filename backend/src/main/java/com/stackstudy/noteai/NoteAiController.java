package com.stackstudy.noteai;

import com.stackstudy.noteai.dto.NoteAiDtos.NoteAiConfig;
import com.stackstudy.noteai.dto.NoteAiDtos.NoteAiRequest;
import com.stackstudy.noteai.dto.NoteAiDtos.NoteItemsResponse;
import com.stackstudy.noteai.dto.NoteAiDtos.SummaryResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * IA nos cadernos (Fase 20). Cada ação usa uma geração da cota; nenhuma altera a nota. Como o resto
 * de {@code /api/ai/**}: 404 com a IA desligada para o usuário (ou com {@code NOTES_AI_ENABLED}
 * false) e 404 para nota de outro usuário.
 */
@RestController
@RequestMapping("/api/ai/notes")
@Tag(name = "AI notes")
public class NoteAiController {

  private final NoteAiService service;

  public NoteAiController(NoteAiService service) {
    this.service = service;
  }

  @GetMapping("/config")
  @Operation(summary = "Text limit of the user's plan and the cost of each action")
  public NoteAiConfig config() {
    return service.config();
  }

  @PostMapping("/{noteId}/summary")
  @Operation(
      summary = "Summarize the note (or a selection) into key points; proposal only",
      description = "Never changes the note: the student inserts the proposal if they want.")
  public SummaryResponse summary(
      @PathVariable UUID noteId,
      @Valid @RequestBody NoteAiRequest request,
      @RequestParam(required = false) String tz) {
    return service.summarize(noteId, request, tz);
  }

  @PostMapping("/{noteId}/flashcards")
  @Operation(summary = "Propose flashcards from the note (saved later by the flashcards routes)")
  public NoteItemsResponse flashcards(
      @PathVariable UUID noteId,
      @Valid @RequestBody NoteAiRequest request,
      @RequestParam(required = false) String tz) {
    return service.flashcards(noteId, request, tz);
  }

  @PostMapping("/{noteId}/quiz")
  @Operation(summary = "Propose quiz questions from the note (saved by the quiz routes)")
  public NoteItemsResponse quiz(
      @PathVariable UUID noteId,
      @Valid @RequestBody NoteAiRequest request,
      @RequestParam(required = false) String tz) {
    return service.quiz(noteId, request, tz);
  }
}
