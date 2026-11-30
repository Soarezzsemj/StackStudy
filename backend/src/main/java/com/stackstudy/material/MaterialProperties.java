package com.stackstudy.material;

import com.stackstudy.plan.Plan;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;
import org.springframework.validation.annotation.Validated;

/**
 * Material enviado à IA ({@code stackstudy.ai.material.*}, Fase 19).
 *
 * @param free limites do plano grátis
 * @param student limites do plano Estudante
 * @param pro limites do plano Pro
 * @param extractionTimeout tempo máximo para extrair o texto
 * @param maxZipEntries entradas no PPTX/DOCX (anti zip bomb)
 * @param maxUncompressed bytes descompactados de verdade no PPTX/DOCX (anti zip bomb)
 * @param maxConcurrentExtractions extrações ao mesmo tempo nesta instância (memória)
 * @param analysesPerHour leituras de material por usuário por hora
 * @param ticketTtl prazo para a etapa B (gerar) depois da etapa A (tópicos)
 */
@Validated
@ConfigurationProperties(prefix = "stackstudy.ai.material")
public record MaterialProperties(
    @Valid @NotNull Limits free,
    @Valid @NotNull Limits student,
    @Valid @NotNull Limits pro,
    @NotNull Duration extractionTimeout,
    @Min(10) int maxZipEntries,
    @NotNull DataSize maxUncompressed,
    @Min(1) int maxConcurrentExtractions,
    @Min(1) int analysesPerHour,
    @NotNull Duration ticketTtl) {

  /**
   * Nada do material fica guardado: o arquivo vai para um temporário apagado no fim da requisição e
   * o texto extraído só existe na memória durante a geração. Só o resultado aprovado pelo estudante
   * é salvo (cartas no deck, questões no banco de questões). Ver DEPLOY.md.
   */
  public static final String AI_MATERIAL_RETENTION = "none";

  /** Limites de um plano: tamanho do arquivo, páginas (ou slides) e caracteres enviados à IA. */
  public record Limits(@NotNull DataSize maxSize, @Min(1) int maxPages, @Min(1000) int maxChars) {}

  public Limits of(Plan plan) {
    return switch (plan) {
      case FREE -> free;
      case STUDENT -> student;
      case PRO -> pro;
    };
  }
}
