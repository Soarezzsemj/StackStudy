package com.stackstudy.material;

import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiProperties;
import com.stackstudy.ai.AiQuotaService;
import com.stackstudy.ai.AiService;
import com.stackstudy.ai.AiService.Generated;
import com.stackstudy.ai.AiService.Ready;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.error.RateLimitedException;
import com.stackstudy.common.security.RateLimiter;
import com.stackstudy.flashcard.FlashcardService;
import com.stackstudy.flashcard.dto.FlashcardRequests;
import com.stackstudy.material.MaterialGenerationTask.Generation;
import com.stackstudy.material.MaterialProperties.Limits;
import com.stackstudy.material.MaterialTicketRepository.Claimed;
import com.stackstudy.material.dto.MaterialDtos.AddCardsRequest;
import com.stackstudy.material.dto.MaterialDtos.AddCardsResponse;
import com.stackstudy.material.dto.MaterialDtos.AnalyzeResponse;
import com.stackstudy.material.dto.MaterialDtos.CardInput;
import com.stackstudy.material.dto.MaterialDtos.GenerateResponse;
import com.stackstudy.material.dto.MaterialDtos.MaterialConfig;
import java.io.InputStream;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * IA no material (Fase 19). Fluxo de uma geração (1 unidade da cota):
 *
 * <ol>
 *   <li><b>Etapa A</b> ({@link #analyze}): checagens baratas (IA visível, pausa, consentimento,
 *       cota com espaço), recebe o arquivo em fluxo (limite do plano), detecta o tipo pelo
 *       conteúdo, extrai o texto com páginas/slides e pede os tópicos à IA. A geração é cobrada
 *       aqui e sai um ticket de uso único ligado ao hash do arquivo.
 *   <li><b>Etapa B</b> ({@link #generate}): o mesmo arquivo de novo + o ticket + o que gerar. Não
 *       cobra de novo; qualquer falha devolve a unidade da etapa A.
 * </ol>
 *
 * Nada do material fica guardado ({@link MaterialProperties#AI_MATERIAL_RETENTION}): o temporário é
 * apagado no fim de cada requisição e o texto só vive na memória. Nunca vai para log.
 */
@Service
public class MaterialService {

  private final AiService ai;
  private final AiQuotaService quota;
  private final AiProperties aiProperties;
  private final MaterialProperties properties;
  private final MaterialExtractor extractor;
  private final MaterialTicketRepository tickets;
  private final FlashcardService flashcards;
  private final RateLimiter limiter;
  private final Clock clock;

  public MaterialService(
      AiService ai,
      AiQuotaService quota,
      AiProperties aiProperties,
      MaterialProperties properties,
      MaterialExtractor extractor,
      MaterialTicketRepository tickets,
      FlashcardService flashcards,
      RateLimiter limiter,
      Clock clock) {
    this.ai = ai;
    this.quota = quota;
    this.aiProperties = aiProperties;
    this.properties = properties;
    this.extractor = extractor;
    this.tickets = tickets;
    this.flashcards = flashcards;
    this.limiter = limiter;
    this.clock = clock;
  }

  /** Limites do plano do usuário (a tela confere antes de enviar; o servidor confere de novo). */
  public MaterialConfig config() {
    Limits limits = properties.of(ai.currentPlan());
    return new MaterialConfig(
        limits.maxSize().toBytes(),
        limits.maxPages(),
        Arrays.stream(MaterialKind.values()).map(MaterialKind::extension).toList(),
        MaterialProperties.AI_MATERIAL_RETENTION,
        aiProperties.costOf(AiKind.QUIZ),
        MaterialGenerationTask.MAX_FLASHCARDS,
        MaterialGenerationTask.MAX_QUESTIONS);
  }

  /** Etapa A: lê o material e devolve os tópicos (cobra a geração). */
  public AnalyzeResponse analyze(
      InputStream body, long contentLength, String fileNameHeader, String tz) {
    Ready ready = ai.precheck(AiKind.QUIZ, tz);
    RateLimiter.Decision decision =
        limiter.acquire(
            "ai-material:" + ready.userId(), properties.analysesPerHour(), Duration.ofHours(1));
    if (!decision.allowed()) {
      throw new RateLimitedException(decision.retryAfterSeconds());
    }
    Limits limits = properties.of(ready.plan());
    String fileName = MaterialText.fileName(fileNameHeader);
    try (MaterialUpload upload =
        MaterialUpload.receive(body, contentLength, limits.maxSize().toBytes())) {
      MaterialKind kind = extractor.detect(upload.file(), fileName);
      ExtractedMaterial material = extractor.extract(upload.file(), kind, limits);
      Generated<List<String>> topics =
          ai.generate(new MaterialTopicsTask(kind), material.prompt(), limits.maxChars(), tz);
      Instant now = clock.instant();
      UUID ticket;
      try {
        tickets.cleanup(ready.userId(), now.minus(Duration.ofDays(1)));
        ticket =
            tickets.create(
                ready.userId(),
                topics.usageId(),
                upload.sha256(),
                material.pageCount(),
                now.plus(properties.ticketTtl()));
      } catch (RuntimeException ex) {
        // Sem ticket não há etapa B: não cobra.
        quota.refundConfirmed(topics.usageId(), ready.userId(), "TICKET", 0, 0, 0);
        throw ex;
      }
      return new AnalyzeResponse(
          ticket,
          fileName,
          kind,
          kind.sourceKind(),
          material.pageCount(),
          material.truncatedAfter(),
          topics.value(),
          properties.ticketTtl().toSeconds(),
          topics.usage());
    }
  }

  /** O que gerar na etapa B (já conferido no controller). */
  public record GenerateParams(
      UUID ticket, List<String> topics, int flashcards, int questions, Difficulty difficulty) {}

  /** Etapa B: gera os itens dos tópicos escolhidos, sem cobrar de novo. */
  public GenerateResponse generate(
      InputStream body,
      long contentLength,
      String fileNameHeader,
      GenerateParams params,
      String tz) {
    UUID userId = ai.requireVisible();
    List<String> topics = MaterialText.normalizeTopics(params.topics());
    if (topics.isEmpty()) {
      throw ApiException.invalidField("topics", "choose at least one topic");
    }
    if (params.flashcards() + params.questions() == 0) {
      throw ApiException.invalidField("flashcards", "ask for flashcards or questions");
    }
    Limits limits = properties.of(ai.currentPlan());
    String fileName = MaterialText.fileName(fileNameHeader);
    try (MaterialUpload upload =
        MaterialUpload.receive(body, contentLength, limits.maxSize().toBytes())) {
      MaterialKind kind = extractor.detect(upload.file(), fileName);
      Claimed claimed =
          tickets
              .claim(params.ticket(), userId, upload.sha256(), clock.instant())
              .orElseThrow(
                  () ->
                      new ApiException(
                          ErrorCode.MATERIAL_TICKET_INVALID,
                          "Ticket expired, already used or for another file"));
      ExtractedMaterial material;
      try {
        material = extractor.extract(upload.file(), kind, limits);
      } catch (RuntimeException ex) {
        quota.refundConfirmed(claimed.usageId(), userId, "EXTRACTION", 0, 0, 0);
        throw ex;
      }
      MaterialGenerationTask task =
          new MaterialGenerationTask(
              kind,
              material.pageCount(),
              topics,
              params.flashcards(),
              params.questions(),
              params.difficulty());
      Generated<Generation> result =
          ai.generateFollowUp(claimed.usageId(), task, material.prompt(), limits.maxChars(), tz);
      Generation g = result.value();
      return new GenerateResponse(
          kind,
          kind.sourceKind(),
          fileName,
          g.cards(),
          g.questions(),
          g.discardedCards(),
          g.discardedQuestions(),
          result.usage());
    }
  }

  /**
   * "Adicionar cartas ao deck": cada carta passa pelo serviço de flashcards da Fase 4 (mesmas
   * regras e validações; deck de outro usuário = 404). Tudo ou nada.
   */
  @Transactional
  public AddCardsResponse addCards(AddCardsRequest request) {
    ai.requireVisible();
    for (CardInput card : request.cards()) {
      flashcards.createCard(
          new FlashcardRequests.CardInput(
              request.deckId(), card.front(), card.back(), tagsOf(card.topic())));
    }
    return new AddCardsResponse(request.deckId(), request.cards().size());
  }

  /** O tópico vira a tag da carta (sem espaços). */
  public static List<String> tagsOf(String topic) {
    String tag = topic == null ? "" : MaterialText.tagOf(topic);
    return tag.isEmpty() ? List.of() : List.of(tag);
  }
}
