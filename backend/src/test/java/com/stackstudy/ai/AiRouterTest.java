package com.stackstudy.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiProperties.PlanRoute;
import com.stackstudy.ai.AiRouter.Route;
import com.stackstudy.ai.provider.AiProvider;
import com.stackstudy.ai.provider.ClaudeProvider;
import com.stackstudy.ai.provider.FakeProvider;
import com.stackstudy.ai.provider.GeminiProvider;
import com.stackstudy.plan.Plan;
import java.net.http.HttpClient;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Roteamento por plano e as recusas de boot (privacidade de quem paga). */
class AiRouterTest {

  static final List<AiProvider> PROVIDERS =
      List.of(
          new GeminiProvider(
              "gemini",
              "",
              "https://x.invalid",
              false,
              HttpClient.newHttpClient(),
              new ObjectMapper()),
          new GeminiProvider(
              "gemini-paid",
              "",
              "https://x.invalid",
              true,
              HttpClient.newHttpClient(),
              new ObjectMapper()),
          new ClaudeProvider(),
          new FakeProvider());

  @Test
  void eachPlanGetsItsOwnProviderModelAndQuota() {
    Map<Plan, Route> routes = AiRouter.build(AiTestConfigs.defaultPlans(), PROVIDERS);
    assertThat(routes.get(Plan.FREE).provider().id()).isEqualTo("gemini");
    assertThat(routes.get(Plan.FREE).model()).isEqualTo("gemini-3.5-flash-lite");
    assertThat(routes.get(Plan.FREE).paidTier()).isFalse();
    assertThat(routes.get(Plan.FREE).units()).isEqualTo(10);
    assertThat(routes.get(Plan.STUDENT).provider().id()).isEqualTo("gemini-paid");
    assertThat(routes.get(Plan.STUDENT).model()).isEqualTo("gemini-3.6-flash");
    assertThat(routes.get(Plan.STUDENT).units()).isEqualTo(60);
    assertThat(routes.get(Plan.PRO).model()).isEqualTo("gemini-3.6-flash");
    assertThat(routes.get(Plan.PRO).units()).isEqualTo(200);
  }

  @Test
  void payingPlanOnAFreeTierModelRefusesToStart() {
    for (Plan paying : List.of(Plan.STUDENT, Plan.PRO)) {
      AiProperties.Plans base = AiTestConfigs.defaultPlans();
      PlanRoute freeTier = new PlanRoute("fake", "some-model", false, 60);
      AiProperties.Plans plans =
          paying == Plan.STUDENT
              ? new AiProperties.Plans(base.free(), freeTier, base.pro())
              : new AiProperties.Plans(base.free(), base.student(), freeTier);
      assertThatThrownBy(() -> AiRouter.build(plans, PROVIDERS))
          .isInstanceOf(IllegalStateException.class)
          .hasMessageContaining("plan " + paying + " must use a model with paidTier=true");
    }
  }

  @Test
  void payingPlanOnTheFreeTierGeminiKeyRefusesToStartEvenIfDeclaredPaid() {
    AiProperties.Plans base = AiTestConfigs.defaultPlans();
    // Declarar paidTier=true não muda o projeto da chave: "gemini" é o do nível gratuito.
    AiProperties.Plans plans =
        new AiProperties.Plans(
            base.free(), new PlanRoute("gemini", "gemini-3.6-flash", true, 60), base.pro());
    assertThatThrownBy(() -> AiRouter.build(plans, PROVIDERS))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("free-tier credential");
  }

  @Test
  void freePlanCanNotClaimTheFreeKeyIsPaidNorThePaidKeyIsFree() {
    AiProperties.Plans base = AiTestConfigs.defaultPlans();
    assertThatThrownBy(
            () ->
                AiRouter.build(
                    new AiProperties.Plans(
                        new PlanRoute("gemini-paid", "gemini-3.6-flash", false, 10),
                        base.student(),
                        base.pro()),
                    PROVIDERS))
        .hasMessageContaining("paid-tier credential");
    // Migrar o FREE para o projeto pago (gatilhos do DEPLOY.md) é permitido.
    Map<Plan, Route> migrated =
        AiRouter.build(
            new AiProperties.Plans(
                new PlanRoute("gemini-paid", "gemini-3.5-flash-lite", true, 10),
                base.student(),
                base.pro()),
            PROVIDERS);
    assertThat(migrated.get(Plan.FREE).provider().id()).isEqualTo("gemini-paid");
  }

  @Test
  void unknownProviderOrUnsafeModelNameRefusesToStart() {
    AiProperties.Plans base = AiTestConfigs.defaultPlans();
    assertThatThrownBy(
            () ->
                AiRouter.build(
                    new AiProperties.Plans(
                        new PlanRoute("openai", "x", false, 10), base.student(), base.pro()),
                    PROVIDERS))
        .hasMessageContaining("unknown AI provider 'openai'");
    assertThatThrownBy(
            () ->
                AiRouter.build(
                    new AiProperties.Plans(
                        new PlanRoute("gemini", "../models/x?key=1", false, 10),
                        base.student(),
                        base.pro()),
                    PROVIDERS))
        .hasMessageContaining("invalid model name");
  }

  @Test
  void claudeSkeletonIsPaidAndUnavailable() {
    AiProperties.Plans base = AiTestConfigs.defaultPlans();
    Map<Plan, Route> routes =
        AiRouter.build(
            new AiProperties.Plans(
                base.free(), base.student(), new PlanRoute("claude", "claude-opus-5-5", true, 200)),
            PROVIDERS);
    assertThat(routes.get(Plan.PRO).provider().available()).isFalse();
  }
}
