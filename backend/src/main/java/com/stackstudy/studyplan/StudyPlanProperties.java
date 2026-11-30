package com.stackstudy.studyplan;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Plano de estudo ({@code stackstudy.ai.study-plan.*}, Fase 20). A versão completa custa o tipo
 * {@code STUDY_PLAN} de {@code AI_COST_UNITS} (padrão 3); a simples, {@code simpleUnits}.
 *
 * @param simpleUnits {@code AI_STUDY_PLAN_SIMPLE_UNITS}: custo da versão simples (padrão 2)
 * @param maxDays dias entre hoje e a prova
 * @param maxTasksPerRequest {@code AI_STUDY_PLAN_MAX_TASKS}: tarefas criadas por "Criar tarefas"
 * @param maxPlansPerUser planos guardados por usuário
 * @param maxItems blocos por plano (também na edição)
 */
@Validated
@ConfigurationProperties(prefix = "stackstudy.ai.study-plan")
public record StudyPlanProperties(
    @Min(1) @Max(100) int simpleUnits,
    @Min(1) @Max(366) int maxDays,
    @Min(1) @Max(200) int maxTasksPerRequest,
    @Min(1) int maxPlansPerUser,
    @Min(10) @Max(600) int maxItems) {}
