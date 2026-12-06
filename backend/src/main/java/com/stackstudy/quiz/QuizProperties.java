package com.stackstudy.quiz;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Desempenho por tópico ({@code stackstudy.ai.quiz.*}, Fase 20).
 *
 * @param weakMinAnswers {@code AI_WEAK_TOPICS_MIN_ANSWERS}: respostas mínimas para um tópico entrar
 *     em "Tópicos fracos" (amostra pequena engana)
 * @param weakLimit quantos tópicos o cartão mostra
 * @param weakBelowPercent abaixo deste acerto o tópico conta como fraco no plano de estudo
 * @param topicRetryMax questões por "Refazer questões deste tópico"
 * @param writesPerMinute escritas por minuto e por usuário nas rotas novas de {@code /api/quizzes}
 *     (Fase 27)
 */
@Validated
@ConfigurationProperties(prefix = "stackstudy.ai.quiz")
public record QuizProperties(
    @Min(1) int weakMinAnswers,
    @Min(1) @Max(20) int weakLimit,
    @Min(1) @Max(100) int weakBelowPercent,
    @Min(1) @Max(QuizService.MAX_ITEMS) int topicRetryMax,
    @Min(1) int writesPerMinute) {}
