package com.stackstudy.auth.google;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.AuthTestClient.Session;
import com.stackstudy.support.IntegrationTest;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/**
 * Login e cadastro com Google (Fase 21) contra um Google FALSO ({@link FakeGoogle}): fluxo inteiro
 * pelas rotas (ida, volta com PKCE, state e nonce, id_token assinado), regras de vínculo, cadastro
 * com 18+ e aceite, vínculo pelo Perfil, desvincular, IDOR, exportação e exclusão.
 */
@ExtendWith(OutputCaptureExtension.class)
@TestPropertySource(
    properties = {
      "stackstudy.signup.google.enabled=true",
      "stackstudy.signup.google.client-id=" + FakeGoogle.CLIENT_ID,
      "stackstudy.signup.google.client-secret=test-secret",
      "stackstudy.signup.google.redirect-uri=http://localhost:8080/api/auth/google/callback",
      "stackstudy.signup.app-url=http://app.test",
      "stackstudy.security.jwt.access-token-ttl=P1D",
      "spring.test.mockmvc.print=none",
    })
class GoogleAuthIntegrationTest extends IntegrationTest {

  private static final String PASSWORD = "senha-forte-da-conta-1";

  @DynamicPropertySource
  static void fakeGoogle(DynamicPropertyRegistry registry) {
    String base = FakeGoogle.baseUrl();
    registry.add("stackstudy.signup.google.auth-url", () -> base + "/auth");
    registry.add("stackstudy.signup.google.token-url", () -> base + "/token");
    registry.add("stackstudy.signup.google.jwks-url", () -> base + "/certs");
  }

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;

  /** A ida: parâmetros que o Google receberia e o cookie do fluxo. */
  record Flow(String state, String nonce, String challenge, Cookie cookie) {}

  /** A volta: destino e cookies que o servidor pôs. */
  record Back(String location, Cookie pending, Cookie refresh) {
    String path() {
      URI uri = URI.create(location);
      return uri.getRawPath() + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery());
    }
  }

  private Flow begin(String linkTicket) throws Exception {
    var request = get("/api/auth/google/start");
    if (linkTicket != null) {
      request.param("link", linkTicket);
    }
    MvcResult r = mvc.perform(request).andExpect(status().isFound()).andReturn();
    URI uri = URI.create(r.getResponse().getHeader(HttpHeaders.LOCATION));
    Map<String, String> q = query(uri.getRawQuery());
    assertThat(q.get("code_challenge_method")).isEqualTo("S256");
    assertThat(q.get("scope")).isEqualTo("openid email profile");
    assertThat(q.get("client_id")).isEqualTo(FakeGoogle.CLIENT_ID);
    return new Flow(
        q.get("state"), q.get("nonce"), q.get("code_challenge"), cookie(r, "ss_google_flow"));
  }

  private Back back(Flow flow, String code, String state) throws Exception {
    var request = get("/api/auth/google/callback").param("code", code).param("state", state);
    if (flow.cookie() != null) {
      request.cookie(flow.cookie());
    }
    MvcResult r = mvc.perform(request).andExpect(status().isFound()).andReturn();
    return new Back(
        r.getResponse().getHeader(HttpHeaders.LOCATION),
        cookie(r, "ss_google_pending"),
        cookie(r, "ss_refresh"));
  }

  private FakeGoogle.Grant grant(Flow flow, String sub, String email) {
    return new FakeGoogle.Grant(
        flow.challenge(),
        sub,
        email,
        true,
        flow.nonce(),
        FakeGoogle.CLIENT_ID,
        "https://accounts.google.com",
        Instant.now().plusSeconds(3600));
  }

  /** Fluxo inteiro com um id_token válido para esse sub e e-mail. */
  private Back login(String sub, String email) throws Exception {
    Flow flow = begin(null);
    String code = "code-" + UUID.randomUUID();
    FakeGoogle.grant(code, grant(flow, sub, email));
    return back(flow, code, flow.state());
  }

  private MvcResult completeSignup(Cookie pending, Map<String, Object> body) throws Exception {
    var request =
        post("/api/auth/google/pending/complete-signup")
            .contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(body));
    if (pending != null) {
      request.cookie(pending);
    }
    return mvc.perform(request).andReturn();
  }

  private static Map<String, Object> signup(Boolean terms, Boolean age) {
    Map<String, Object> body = new HashMap<>();
    body.put("name", "Pessoa Teste");
    body.put("acceptTerms", terms);
    body.put("confirmAge", age);
    return body;
  }

  /** Cria uma conta só com Google e devolve a API logada. */
  private Api googleOnlyUser(String sub, String email) throws Exception {
    Back b = login(sub, email);
    MvcResult r = completeSignup(b.pending(), signup(true, true));
    assertThat(r.getResponse().getStatus()).isEqualTo(201);
    return api(r);
  }

  private Api api(MvcResult r) throws Exception {
    JsonNode body = json.readTree(r.getResponse().getContentAsString());
    return new Api(mvc, json, new Session(body.path("accessToken").asText(), null, body));
  }

  private int identitiesOf(String email) {
    Integer n =
        jdbc.queryForObject(
            "SELECT count(*) FROM auth_identities i JOIN users u ON u.id = i.user_id"
                + " WHERE u.email = ?",
            Integer.class,
            email);
    return n == null ? 0 : n;
  }

  // -------------------------------------------------------------------------

  @Test
  void newSubCreatesAccountOnlyWithAgeAndTermsAndThenSignsIn(CapturedOutput output)
      throws Exception {
    String sub = "sub-" + UUID.randomUUID();
    String email = AuthTestClient.uniqueEmail();
    Back b = login(sub, email);
    assertThat(b.path()).isEqualTo("/signup/google");
    assertThat(b.refresh()).isNull();
    assertThat(b.pending()).isNotNull();
    assertThat(b.pending().isHttpOnly()).isTrue();

    JsonNode pending =
        json.readTree(
            mvc.perform(get("/api/auth/google/pending").cookie(b.pending()))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(pending.path("purpose").asText()).isEqualTo("SIGNUP");
    assertThat(pending.path("email").asText()).isEqualTo(email);
    assertThat(pending.path("minAge").asInt()).isEqualTo(18);
    assertThat(pending.has("sub")).isFalse();

    // Sem aceite ou sem confirmar 18+: nada é criado.
    assertThat(completeSignup(b.pending(), signup(false, true)).getResponse().getStatus())
        .isEqualTo(400);
    assertThat(completeSignup(b.pending(), signup(true, null)).getResponse().getStatus())
        .isEqualTo(400);
    // Sem o cookie do pedido: vencido.
    assertThat(completeSignup(null, signup(true, true)).getResponse().getStatus()).isEqualTo(410);
    assertThat(jdbc.queryForList("SELECT 1 FROM users WHERE email = ?", email)).isEmpty();

    MvcResult created = completeSignup(b.pending(), signup(true, true));
    assertThat(created.getResponse().getStatus()).isEqualTo(201);
    assertThat(cookie(created, "ss_refresh")).isNotNull();
    Map<String, Object> user =
        jdbc.queryForMap(
            "SELECT password_hash, age_confirmed, age_confirmed_min, terms_version, consent_at,"
                + " email_verified_at FROM users WHERE email = ?",
            email);
    assertThat(user.get("password_hash")).isNull();
    assertThat(user.get("age_confirmed")).isEqualTo(true);
    assertThat(((Number) user.get("age_confirmed_min")).intValue()).isEqualTo(18);
    assertThat(user.get("terms_version")).isNotNull();
    assertThat(user.get("email_verified_at")).isNotNull();
    assertThat(identitiesOf(email)).isEqualTo(1);
    assertThat(api(created).fetch("/api/me").path("hasPassword").asBoolean()).isFalse();

    // O mesmo sub de novo: entra direto (cookie de refresh, sem pedido pendente).
    Back again = login(sub, email);
    assertThat(again.path()).isEqualTo("/?login=google");
    assertThat(again.refresh()).isNotNull();
    assertThat(again.pending()).isNull();
    // Sem senha, o login por senha não entra.
    mvc.perform(
            post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"qualquer-coisa-1\"}"))
        .andExpect(status().isUnauthorized());

    // Nenhum token, código ou e-mail no log.
    assertThat(output.getAll()).doesNotContain(email).doesNotContain(sub).doesNotContain("eyJ");
  }

  @Test
  void emailOfAnAccountWithPasswordNeedsThePasswordBeforeLinking() throws Exception {
    String email = AuthTestClient.uniqueEmail();
    new AuthTestClient(mvc, json).register(email, PASSWORD);
    String sub = "sub-" + UUID.randomUUID();

    Back b = login(sub, email.toUpperCase());
    assertThat(b.path()).isEqualTo("/login?google=confirm");
    assertThat(b.refresh()).isNull();
    assertThat(identitiesOf(email)).isZero();
    JsonNode pending =
        json.readTree(
            mvc.perform(get("/api/auth/google/pending").cookie(b.pending()))
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(pending.path("purpose").asText()).isEqualTo("LINK");
    // O pedido de vínculo não serve para criar outra conta.
    assertThat(completeSignup(b.pending(), signup(true, true)).getResponse().getStatus())
        .isEqualTo(410);

    mvc.perform(
            post("/api/auth/google/pending/confirm-link")
                .cookie(b.pending())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"senha-errada-123\"}"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    assertThat(identitiesOf(email)).isZero();

    MvcResult ok =
        mvc.perform(
                post("/api/auth/google/pending/confirm-link")
                    .cookie(b.pending())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"password\":\"" + PASSWORD + "\"}"))
            .andExpect(status().isOk())
            .andReturn();
    assertThat(cookie(ok, "ss_refresh")).isNotNull();
    assertThat(identitiesOf(email)).isEqualTo(1);
    assertThat(login(sub, email).path()).isEqualTo("/?login=google");
    // Outro Google com o mesmo e-mail não toma a conta: pede a senha de novo e não troca o vínculo.
    Back other = login("sub-" + UUID.randomUUID(), email);
    assertThat(other.path()).isEqualTo("/login?google=confirm");
    mvc.perform(
            post("/api/auth/google/pending/confirm-link")
                .cookie(other.pending())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"" + PASSWORD + "\"}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("GOOGLE_ALREADY_LINKED"));
  }

  @Test
  void unverifiedEmailIsRefused() throws Exception {
    String email = AuthTestClient.uniqueEmail();
    Flow flow = begin(null);
    FakeGoogle.Grant g = grant(flow, "sub-" + UUID.randomUUID(), email);
    FakeGoogle.grant(
        "c1",
        new FakeGoogle.Grant(
            g.challenge(), g.sub(), email, false, g.nonce(), g.aud(), g.iss(), g.exp()));
    Back b = back(flow, "c1", flow.state());
    assertThat(b.path()).isEqualTo("/login?google=unverified");
    assertThat(b.pending()).isNull();
    assertThat(b.refresh()).isNull();
    assertThat(jdbc.queryForList("SELECT 1 FROM users WHERE email = ?", email)).isEmpty();
  }

  @Test
  void badStateNonceAudienceExpiryAndCancelAreRefused() throws Exception {
    String email = AuthTestClient.uniqueEmail();
    // state diferente do cookie.
    Flow flow = begin(null);
    FakeGoogle.grant("s1", grant(flow, "sub-a", email));
    assertThat(back(flow, "s1", "outro-state").path()).isEqualTo("/login?google=error");
    // Sem o cookie do fluxo.
    Flow noCookie = begin(null);
    FakeGoogle.grant("s2", grant(noCookie, "sub-a", email));
    assertThat(back(new Flow(noCookie.state(), null, null, null), "s2", noCookie.state()).path())
        .isEqualTo("/login?google=error");
    // nonce trocado, aud de outro cliente, token vencido, emissor estranho.
    for (int i = 0; i < 4; i++) {
      Flow f = begin(null);
      FakeGoogle.Grant ok = grant(f, "sub-b", email);
      FakeGoogle.Grant bad =
          switch (i) {
            case 0 ->
                new FakeGoogle.Grant(
                    ok.challenge(),
                    ok.sub(),
                    email,
                    true,
                    "outro-nonce",
                    ok.aud(),
                    ok.iss(),
                    ok.exp());
            case 1 ->
                new FakeGoogle.Grant(
                    ok.challenge(),
                    ok.sub(),
                    email,
                    true,
                    ok.nonce(),
                    "outro-client",
                    ok.iss(),
                    ok.exp());
            case 2 ->
                new FakeGoogle.Grant(
                    ok.challenge(),
                    ok.sub(),
                    email,
                    true,
                    ok.nonce(),
                    ok.aud(),
                    ok.iss(),
                    Instant.now().minusSeconds(600));
            default ->
                new FakeGoogle.Grant(
                    ok.challenge(),
                    ok.sub(),
                    email,
                    true,
                    ok.nonce(),
                    ok.aud(),
                    "https://evil.example.com",
                    ok.exp());
          };
      FakeGoogle.grant("bad" + i, bad);
      assertThat(back(f, "bad" + i, f.state()).path()).isEqualTo("/login?google=error");
    }
    // Pessoa cancelou no Google.
    Flow cancel = begin(null);
    MvcResult r =
        mvc.perform(
                get("/api/auth/google/callback")
                    .param("error", "access_denied")
                    .param("state", cancel.state())
                    .cookie(cancel.cookie()))
            .andExpect(status().isFound())
            .andReturn();
    assertThat(r.getResponse().getHeader(HttpHeaders.LOCATION))
        .isEqualTo("http://app.test/login?google=cancelled");
    assertThat(jdbc.queryForList("SELECT 1 FROM users WHERE email = ?", email)).isEmpty();
  }

  @Test
  void unlinkingTheOnlySignInIsBlockedUntilAPasswordExists() throws Exception {
    String email = AuthTestClient.uniqueEmail();
    Api alice = googleOnlyUser("sub-" + UUID.randomUUID(), email);
    JsonNode list = alice.fetch("/api/me/identities");
    assertThat(list.path("hasPassword").asBoolean()).isFalse();
    assertThat(list.path("googleAvailable").asBoolean()).isTrue();
    assertThat(list.path("identities").get(0).path("email").asText()).isEqualTo(email);
    assertThat(list.path("identities").get(0).has("subject")).isFalse();
    String id = list.path("identities").get(0).path("id").asText();

    alice
        .delete("/api/me/identities/" + id)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("LAST_SIGN_IN_METHOD"));
    // Ações que pedem a senha atual: defina uma antes.
    alice
        .delete("/api/me", Map.of("email", email, "currentPassword", "x"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PASSWORD_NOT_SET"));

    // Outro usuário não vê nem desvincula (IDOR = 404).
    Api bob =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), PASSWORD));
    bob.delete("/api/me/identities/" + id).andExpect(status().isNotFound());
    assertThat(bob.fetch("/api/me/identities").path("identities")).isEmpty();

    alice
        .post("/api/me/password/initial", Map.of("newPassword", PASSWORD))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.hasPassword").value(true));
    alice
        .post("/api/me/password/initial", Map.of("newPassword", PASSWORD + "x"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PASSWORD_ALREADY_SET"));
    alice.delete("/api/me/identities/" + id).andExpect(status().isNoContent());
    assertThat(identitiesOf(email)).isZero();
    mvc.perform(
            post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}"))
        .andExpect(status().isOk());
  }

  @Test
  void linkingFromTheProfileAndConflicts() throws Exception {
    String email = AuthTestClient.uniqueEmail();
    Api alice = new Api(mvc, json, new AuthTestClient(mvc, json).register(email, PASSWORD));
    String sub = "sub-" + UUID.randomUUID();

    String ticket =
        alice.read(alice.post("/api/me/identities/google/link")).path("ticket").asText();
    Flow flow = begin(ticket);
    // O Google pode ter outro e-mail: quem está logada decide.
    FakeGoogle.grant("l1", grant(flow, sub, "outro-" + email));
    assertThat(back(flow, "l1", flow.state()).path()).isEqualTo("/profile?google=linked");
    assertThat(identitiesOf(email)).isEqualTo(1);
    alice
        .post("/api/me/identities/google/link")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("GOOGLE_ALREADY_LINKED"));

    // Bob tenta vincular o mesmo Google: conflito, nada muda.
    Api bob =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), PASSWORD));
    String bobTicket = bob.read(bob.post("/api/me/identities/google/link")).path("ticket").asText();
    Flow bobFlow = begin(bobTicket);
    FakeGoogle.grant("l2", grant(bobFlow, sub, "x@example.com"));
    assertThat(back(bobFlow, "l2", bobFlow.state()).path()).isEqualTo("/profile?google=conflict");
    assertThat(bob.fetch("/api/me/identities").path("identities")).isEmpty();

    // Convite falso ou vencido não começa o fluxo.
    mvc.perform(get("/api/auth/google/start").param("link", "nao-e-um-convite"))
        .andExpect(status().isGone());

    // Exportação e exclusão (LGPD).
    JsonNode export = alice.fetch("/api/me/export");
    assertThat(export.path("authIdentities").size()).isEqualTo(1);
    assertThat(export.path("authIdentities").get(0).path("provider").asText()).isEqualTo("GOOGLE");
    assertThat(export.path("profile").toString())
        .doesNotContain("googleLinked")
        .contains("hasPassword");
    alice
        .delete("/api/me", Map.of("email", email, "currentPassword", PASSWORD))
        .andExpect(status().isNoContent());
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM auth_identities WHERE subject = ?", Integer.class, sub))
        .isZero();
  }

  // -------------------------------------------------------------------------

  private static Map<String, String> query(String raw) {
    Map<String, String> out = new LinkedHashMap<>();
    for (String pair : raw.split("&")) {
      String[] kv = pair.split("=", 2);
      out.put(kv[0], kv.length < 2 ? "" : URLDecoder.decode(kv[1], StandardCharsets.UTF_8));
    }
    return out;
  }

  /** Cookie posto pela resposta (lê os Set-Cookie); vazio (apagando) = null. */
  private static Cookie cookie(MvcResult r, String name) {
    for (String header : r.getResponse().getHeaders(HttpHeaders.SET_COOKIE)) {
      String first = header.split(";", 2)[0];
      int eq = first.indexOf('=');
      if (eq > 0 && first.substring(0, eq).equals(name)) {
        String value = first.substring(eq + 1);
        if (value.isEmpty()) {
          continue;
        }
        Cookie c = new Cookie(name, value);
        c.setHttpOnly(header.contains("HttpOnly"));
        return c;
      }
    }
    return null;
  }
}
