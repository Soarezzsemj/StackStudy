package com.stackstudy.material;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.provider.FakeProvider;
import com.stackstudy.plan.Plan;
import com.stackstudy.plan.PlanService;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.AuthTestClient.Session;
import com.stackstudy.support.IntegrationTest;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Base dos testes das Fases 19 e 20 (material, questionário, cadernos e plano de estudo): mesmas
 * propriedades = um contexto Spring só. IA ligada para todos, todos os planos no {@link
 * FakeProvider} (nenhuma chamada real) e limites pequenos para os testes de plano.
 */
@TestPropertySource(
    properties = {
      "stackstudy.ai.enabled=true",
      "stackstudy.ai.open-to-all=true",
      "stackstudy.ai.plans.free.provider=fake",
      "stackstudy.ai.plans.free.model=fake-free",
      "stackstudy.ai.plans.free.monthly-units=5",
      "stackstudy.ai.plans.student.provider=fake",
      "stackstudy.ai.plans.student.model=fake-student",
      "stackstudy.ai.plans.student.monthly-units=20",
      "stackstudy.ai.plans.pro.provider=fake",
      "stackstudy.ai.plans.pro.model=fake-pro",
      "stackstudy.ai.requests-per-minute=1000",
      "stackstudy.ai.global-monthly-units=1000000",
      "stackstudy.ai.material.free.max-size=100KB",
      "stackstudy.ai.material.free.max-pages=5",
      "stackstudy.ai.material.free.max-chars=5000",
      "stackstudy.ai.material.student.max-size=2MB",
      "stackstudy.ai.material.student.max-pages=50",
      "stackstudy.ai.material.analyses-per-hour=1000",
      "stackstudy.ai.material.max-uncompressed=10MB",
      "stackstudy.ai.notes.free-max-chars=2000",
      "stackstudy.ai.study-plan.max-tasks-per-request=3",
      "stackstudy.security.jwt.access-token-ttl=P30D",
      "spring.test.mockmvc.print=none",
    })
public abstract class MaterialTestBase extends IntegrationTest {

  @Autowired protected MockMvc mvc;
  @Autowired protected ObjectMapper json;
  @Autowired protected JdbcTemplate jdbc;
  @Autowired protected FakeProvider fake;
  @MockitoBean protected PlanService plans;

  protected AuthTestClient auth;

  /** Um usuário com o consentimento de IA aceito. */
  protected record User(Api api, Session session, UUID id) {}

  @BeforeEach
  void baseSetUp() {
    fake.reset();
    when(plans.planOf(any())).thenReturn(Plan.FREE);
    auth = new AuthTestClient(mvc, json);
  }

  protected User newUser() throws Exception {
    Session s = auth.register(AuthTestClient.uniqueEmail(), "material-password");
    Api api = new Api(mvc, json, s);
    String version = api.fetch("/api/ai/consent").path("version").asText();
    api.post("/api/ai/consent", Map.of("version", version));
    return new User(api, s, UUID.fromString(s.body().path("user").path("id").asText()));
  }

  /** Envia um arquivo como corpo cru (como o frontend faz). */
  protected ResultActions upload(User user, String path, String fileName, byte[] bytes)
      throws Exception {
    MockHttpServletRequestBuilder request =
        post(path)
            .header(HttpHeaders.AUTHORIZATION, user.session().bearer())
            .contentType(MediaType.APPLICATION_OCTET_STREAM)
            .content(bytes);
    if (fileName != null) {
      request.header("X-File-Name", fileName);
    }
    return mvc.perform(request);
  }

  protected JsonNode body(ResultActions actions) throws Exception {
    return json.readTree(actions.andReturn().getResponse().getContentAsString());
  }

  /** Unidades usadas no mês (todas as linhas do usuário). */
  protected int unitsUsed(UUID userId) {
    Integer used =
        jdbc.queryForObject(
            "SELECT coalesce(sum(units_used), 0) FROM ai_usage_monthly WHERE user_id = ?",
            Integer.class,
            userId);
    return used == null ? 0 : used;
  }
}
