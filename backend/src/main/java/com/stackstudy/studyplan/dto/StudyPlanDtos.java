package com.stackstudy.studyplan.dto;

import com.stackstudy.ai.dto.AiDtos.UsageAfter;
import com.stackstudy.studyplan.PlanVersion;
import com.stackstudy.studyplan.StudyPlanScheduler.ItemKind;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** DTOs do plano de estudo (Fase 20). Datas são dias locais (AAAA-MM-DD), sem fuso. */
public final class StudyPlanDtos {

  private StudyPlanDtos() {}

  /** Versões liberadas para o usuário, custos e limites (a tela mostra antes de gerar). */
  public record StudyPlanConfig(
      boolean simpleAllowed,
      boolean fullAllowed,
      int simpleCost,
      int fullCost,
      int maxDays,
      int maxTopics,
      int maxTasksPerRequest,
      int maxItems) {}

  /**
   * Pedido de um plano. {@code useSchedule}/{@code useSemester}: só com a marcação os horários de
   * aula (início dos blocos) e as outras provas do semestre (dias pulados) entram na conta.
   */
  public record CreatePlanRequest(
      @NotNull UUID subjectId,
      @NotNull LocalDate examDate,
      @NotNull @DecimalMin("0.25") @DecimalMax("12") BigDecimal hoursPerDay,
      @NotEmpty Set<@NotNull @Min(1) @Max(7) Integer> weekdays,
      @NotEmpty @Size(max = 30) List<@NotBlank @Size(max = 120) String> topics,
      @NotNull PlanVersion version,
      boolean useSchedule,
      boolean useSemester,
      LocalTime dayStart) {}

  /** Bloco do plano (editável). {@code taskId}: tarefa criada na The Stack. */
  public record ItemView(
      UUID id,
      ItemKind kind,
      String topic,
      int minutes,
      LocalTime startTime,
      boolean weak,
      UUID taskId) {}

  public record DayView(LocalDate date, int minutes, List<ItemView> items) {}

  /** Plano completo; {@code usage} só vem na criação (a cota depois dela). */
  public record PlanView(
      UUID id,
      UUID subjectId,
      String title,
      PlanVersion version,
      LocalDate startDate,
      LocalDate examDate,
      int minutesPerDay,
      List<Integer> weekdays,
      LocalTime dayStart,
      boolean usedSchedule,
      boolean usedSemester,
      Instant createdAt,
      Instant updatedAt,
      List<DayView> days,
      UsageAfter usage) {}

  public record PlanSummary(
      UUID id,
      UUID subjectId,
      String title,
      PlanVersion version,
      LocalDate examDate,
      int itemCount,
      int tasksCreated,
      Instant createdAt) {}

  /** Edição: a lista inteira de blocos (com {@code id} mantém a tarefa ligada; sem, é novo). */
  public record UpdateItemsRequest(
      @NotNull @Size(max = 600) List<@Valid @NotNull ItemInput> items) {}

  public record ItemInput(
      UUID id,
      @NotNull LocalDate day,
      @NotNull ItemKind kind,
      @NotBlank @Size(max = 80) String topic,
      @NotNull @Min(5) @Max(720) Integer minutes,
      LocalTime startTime) {}

  /**
   * "Criar tarefas": só os blocos escolhidos e confirmados, cada um com o título já traduzido pela
   * tela. Limite por vez em {@code maxTasksPerRequest}.
   */
  public record CreateTasksRequest(@NotEmpty List<@Valid @NotNull TaskInput> items) {}

  public record TaskInput(@NotNull UUID itemId, @NotBlank @Size(max = 200) String title) {}

  /** {@code skipped}: blocos que já tinham tarefa (nenhuma duplicada). */
  public record CreateTasksResponse(int created, int skipped, PlanView plan) {}
}
