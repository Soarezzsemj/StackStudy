package com.stackstudy.ai;

import com.stackstudy.ai.AiService.Generated;
import com.stackstudy.ai.dto.AiDtos.CardDraft;
import com.stackstudy.ai.dto.AiDtos.ConsentRequest;
import com.stackstudy.ai.dto.AiDtos.ConsentResponse;
import com.stackstudy.ai.dto.AiDtos.ConsentStatus;
import com.stackstudy.ai.dto.AiDtos.FlashcardsRequest;
import com.stackstudy.ai.dto.AiDtos.FlashcardsResponse;
import com.stackstudy.ai.dto.AiDtos.UsageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * IA (Fase 18). Toda rota responde 404 com a IA desligada ou para quem não está na lista de
 * convidados (a checagem fica no {@link AiService}).
 */
@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI")
public class AiController {

  private final AiService ai;

  public AiController(AiService ai) {
    this.ai = ai;
  }

  @GetMapping("/usage")
  @Operation(summary = "AI availability, plan, units used this month and renewal date")
  public UsageResponse usage(@RequestParam(required = false) String tz) {
    return ai.usage(tz);
  }

  @GetMapping("/consent")
  @Operation(summary = "Third-party AI consent text (Markdown) and current status")
  public ConsentResponse consent() {
    return ai.consentText();
  }

  @PostMapping("/consent")
  @Operation(summary = "Accept the current consent version")
  public ConsentStatus accept(@Valid @RequestBody ConsentRequest request) {
    return ai.acceptConsent(request.version());
  }

  @DeleteMapping("/consent")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(summary = "Revoke consent (history is kept; new generations are blocked)")
  public void revoke() {
    ai.revokeConsent();
  }

  @PostMapping("/flashcards")
  @Operation(summary = "Generate draft flashcards from a text (nothing is saved)")
  public FlashcardsResponse flashcards(
      @Valid @RequestBody FlashcardsRequest request, @RequestParam(required = false) String tz) {
    int count = request.count() == null ? 10 : request.count();
    Generated<List<CardDraft>> result =
        ai.generate(new FlashcardDraftTask(count), request.text(), tz);
    return new FlashcardsResponse(result.value(), result.usage());
  }
}
