package com.stackstudy.material;

import com.stackstudy.material.MaterialService.GenerateParams;
import com.stackstudy.material.dto.MaterialDtos.AddCardsRequest;
import com.stackstudy.material.dto.MaterialDtos.AddCardsResponse;
import com.stackstudy.material.dto.MaterialDtos.AnalyzeResponse;
import com.stackstudy.material.dto.MaterialDtos.GenerateResponse;
import com.stackstudy.material.dto.MaterialDtos.MaterialConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * IA no material (Fase 19). O arquivo vai como corpo cru ({@code application/octet-stream}), com o
 * nome em {@code X-File-Name} (codificado como URL): assim o servidor confere o tamanho pelo {@code
 * Content-Length} antes de ler e recebe em fluxo, sem multipart na memória. Toda rota responde 404
 * com a IA desligada para o usuário.
 */
@RestController
@RequestMapping("/api/ai/material")
@Tag(name = "AI material")
public class MaterialController {

  static final String FILE_NAME_HEADER = "X-File-Name";

  private final MaterialService material;

  public MaterialController(MaterialService material) {
    this.material = material;
  }

  @GetMapping("/config")
  @Operation(summary = "Upload limits of the user's plan and the generation cost")
  public MaterialConfig config() {
    return material.config();
  }

  @PostMapping(value = "/analyze", consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
  @Operation(
      summary = "Step A: read a PDF/PPTX/DOCX and detect its topics (charges 1 generation)",
      description =
          "Body = file bytes. Nothing is stored: the file and the extracted text are discarded.")
  public AnalyzeResponse analyze(
      HttpServletRequest request,
      @RequestHeader(value = FILE_NAME_HEADER, required = false) String fileName,
      @RequestParam(required = false) String tz)
      throws IOException {
    return material.analyze(request.getInputStream(), request.getContentLengthLong(), fileName, tz);
  }

  @PostMapping(value = "/generate", consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
  @Operation(
      summary = "Step B: generate flashcards and/or questions (same file + ticket; no new charge)")
  public GenerateResponse generate(
      HttpServletRequest request,
      @RequestHeader(value = FILE_NAME_HEADER, required = false) String fileName,
      @RequestParam @NotNull UUID ticket,
      @RequestParam @NotEmpty @Size(max = MaterialText.MAX_TOPICS)
          List<@Size(max = 120) String> topics,
      @RequestParam(defaultValue = "0") @Min(0) @Max(MaterialGenerationTask.MAX_FLASHCARDS)
          int flashcards,
      @RequestParam(defaultValue = "0") @Min(0) @Max(MaterialGenerationTask.MAX_QUESTIONS)
          int questions,
      @RequestParam(defaultValue = "MEDIUM") Difficulty difficulty,
      @RequestParam(required = false) String tz)
      throws IOException {
    return material.generate(
        request.getInputStream(),
        request.getContentLengthLong(),
        fileName,
        new GenerateParams(ticket, topics, flashcards, questions, difficulty),
        tz);
  }

  @PostMapping("/cards")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Add reviewed flashcards to a deck (uses the flashcards service)")
  public AddCardsResponse addCards(@Valid @RequestBody AddCardsRequest request) {
    return material.addCards(request);
  }
}
