package com.stackstudy.ai;

import com.stackstudy.ai.AiProperties.PlanRoute;
import java.time.Duration;
import java.util.List;

/** Configurações de IA montadas à mão para os testes unitários. */
final class AiTestConfigs {

  private AiTestConfigs() {}

  static final String COSTS = "FLASHCARDS=1,QUIZ=1,NOTE_SUMMARY=1,STUDY_PLAN=3";

  /** Os padrões do application.yml. */
  static AiProperties.Plans defaultPlans() {
    return new AiProperties.Plans(
        new PlanRoute("gemini", "gemini-3.5-flash-lite", false, 10),
        new PlanRoute("gemini-paid", "gemini-3.6-flash", true, 60),
        new PlanRoute("gemini-paid", "gemini-3.6-flash", true, 200));
  }

  static AiProperties properties(boolean enabled, boolean openToAll, AiProperties.Plans plans) {
    return new AiProperties(
        enabled,
        false,
        List.of(" Convidada@Example.com ", ""),
        openToAll,
        Duration.ofSeconds(30),
        20_000,
        8192,
        5,
        1000,
        COSTS,
        Duration.ofMinutes(10),
        plans,
        new AiProperties.Consent("0.1", "classpath:ai/consent.pt-BR.md"),
        new AiProperties.Gemini(
            "",
            "",
            "https://example.invalid/v1beta",
            new AiProperties.Retry(
                3,
                Duration.ofSeconds(1),
                Duration.ofSeconds(8),
                Duration.ofMillis(250),
                Duration.ofSeconds(40))));
  }
}
