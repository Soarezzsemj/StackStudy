package com.stackstudy.auth.google;

import com.stackstudy.auth.AuthService;
import com.stackstudy.auth.AuthService.AuthResult;
import com.stackstudy.auth.SignupProperties;
import com.stackstudy.auth.User;
import com.stackstudy.auth.UserRepository;
import com.stackstudy.auth.google.GoogleIdTokenVerifier.GoogleIdentity;
import com.stackstudy.auth.google.dto.GoogleDtos.CompleteSignupRequest;
import com.stackstudy.auth.google.dto.GoogleDtos.PendingView;
import com.stackstudy.auth.identity.AuthIdentity;
import com.stackstudy.auth.identity.AuthIdentity.Provider;
import com.stackstudy.auth.identity.AuthIdentityRepository;
import com.stackstudy.auth.legal.LegalAcceptanceRepository;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.security.SecurityProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Jwk;
import io.jsonwebtoken.security.JwkSet;
import io.jsonwebtoken.security.Jwks;
import io.jsonwebtoken.security.Keys;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import javax.crypto.SecretKey;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

/**
 * Login e cadastro com Google (Fase 21): OIDC, fluxo de código com PKCE, {@code state} e {@code
 * nonce}, tudo no servidor. A identidade é o {@code sub} ({@code auth_identities}), nunca só o
 * e-mail. Regras do callback (com o {@code id_token} já validado e e-mail verificado):
 *
 * <ol>
 *   <li>{@code sub} já vinculado: entra.
 *   <li>E-mail de uma conta existente COM senha: não vincula sozinho; fica um pedido pendente e a
 *       pessoa confirma a senha da conta ({@link #confirmLink}). Evita tomada de conta por quem
 *       controla um Google com o mesmo e-mail.
 *   <li>E-mail de conta SEM senha (só Google, com outro {@code sub}): recusado.
 *   <li>E-mail novo: pedido pendente de cadastro; a conta só nasce com 18+ e aceite dos Termos e da
 *       Política ({@link #completeSignup}).
 * </ol>
 *
 * Pedidos pendentes, o fluxo e o convite de vínculo vão em JWTs curtos assinados com o segredo do
 * app (cookies HttpOnly); nada fica no banco até a conta/vínculo existir. Não guarda nenhum token
 * do Google. Log: só ação, resultado e id do usuário (nunca token, código, sub ou e-mail).
 */
@Service
public class GoogleAuthService {

  private static final Logger log = LoggerFactory.getLogger(GoogleAuthService.class);

  static final Duration FLOW_TTL = Duration.ofMinutes(10);
  static final Duration PENDING_TTL = Duration.ofMinutes(10);
  static final Duration LINK_TICKET_TTL = Duration.ofMinutes(2);
  static final Duration JWKS_TTL = Duration.ofHours(1);

  /** Tipos dos JWTs internos (um nunca vale no lugar do outro). */
  static final String TYP_FLOW = "google-flow";

  static final String TYP_PENDING = "google-pending";
  static final String TYP_LINK = "google-link";

  /** Para onde o navegador vai depois do callback. */
  public enum Result {
    SIGNED_IN,
    CONFIRM_LINK,
    SIGNUP_REQUIRED,
    ACCOUNT_EXISTS,
    UNVERIFIED_EMAIL,
    CANCELLED,
    ERROR,
    LINKED,
    LINK_CONFLICT,
    LINK_ERROR
  }

  /** O que o pedido pendente vai fazer. */
  public enum Purpose {
    LINK,
    SIGNUP
  }

  public record Start(String redirectUrl, String flowCookie) {}

  /** Resultado do callback: sessão aberta e/ou pedido pendente (cookie). */
  public record Callback(Result result, AuthResult session, String pendingToken) {}

  private final SignupProperties signup;
  private final UserRepository users;
  private final AuthIdentityRepository identities;
  private final LegalAcceptanceRepository acceptances;
  private final AuthService auth;
  private final SecretKey key;
  private final Clock clock;
  private final RestClient http = RestClient.create();
  private final SecureRandom random = new SecureRandom();
  private final AtomicReference<CachedKeys> jwks = new AtomicReference<>();

  private record CachedKeys(JwkSet set, Instant fetchedAt) {}

  public GoogleAuthService(
      SignupProperties signup,
      UserRepository users,
      AuthIdentityRepository identities,
      LegalAcceptanceRepository acceptances,
      AuthService auth,
      SecurityProperties security,
      Clock clock) {
    this.signup = signup;
    this.users = users;
    this.identities = identities;
    this.acceptances = acceptances;
    this.auth = auth;
    this.clock = clock;
    this.key = Keys.hmacShaKeyFor(security.jwt().secret().getBytes(StandardCharsets.UTF_8));
    SignupProperties.Google g = signup.google();
    if (g.enabled() && !g.configured()) {
      // Só os nomes: nunca os valores.
      List<String> missing = new ArrayList<>();
      if (blank(g.clientId())) missing.add("GOOGLE_CLIENT_ID");
      if (blank(g.clientSecret())) missing.add("GOOGLE_CLIENT_SECRET");
      if (blank(g.redirectUri())) missing.add("GOOGLE_REDIRECT_URI");
      log.warn(
          "Google login: AUTH_GOOGLE_ENABLED=true but {} not set; the Google button stays hidden",
          String.join(", ", missing));
    } else if (g.enabled()) {
      log.info("Google login: enabled");
    }
  }

  /** Ligado E configurado: só assim as rotas existem e o botão aparece. */
  public boolean enabled() {
    return signup.google().enabled() && signup.google().configured();
  }

  // ---------------------------------------------------------------------------
  // Ida ao Google e volta
  // ---------------------------------------------------------------------------

  /**
   * Gera {@code state}, {@code nonce} e o verificador PKCE (no cookie do fluxo, 10 min) e monta a
   * URL do Google. {@code linkTicket}: convite de vínculo vindo do Perfil (pessoa logada).
   */
  public Start start(String linkTicket) {
    Map<String, Object> claims = new HashMap<>();
    claims.put("typ", TYP_FLOW);
    claims.put("state", randomToken());
    claims.put("nonce", randomToken());
    claims.put("verifier", randomToken() + randomToken());
    if (linkTicket != null && !linkTicket.isBlank()) {
      Claims ticket = parse(linkTicket, TYP_LINK);
      if (ticket == null) {
        throw new ApiException(ErrorCode.GOOGLE_PENDING_EXPIRED, "Link request expired");
      }
      claims.put("link", ticket.getSubject());
    }
    String cookie = sign(claims, FLOW_TTL);
    SignupProperties.Google g = signup.google();
    String url =
        g.authUrl()
            + "?response_type=code&scope=openid%20email%20profile&prompt=select_account"
            + "&client_id="
            + enc(g.clientId())
            + "&redirect_uri="
            + enc(g.redirectUri())
            + "&state="
            + enc((String) claims.get("state"))
            + "&nonce="
            + enc((String) claims.get("nonce"))
            + "&code_challenge="
            + enc(challenge((String) claims.get("verifier")))
            + "&code_challenge_method=S256";
    return new Start(url, cookie);
  }

  /**
   * Volta do Google. Confere o cookie do fluxo e o {@code state}, troca o código (com o verificador
   * PKCE) pelo {@code id_token}, valida o token ({@link GoogleIdTokenVerifier}) e aplica as regras.
   */
  @Transactional
  public Callback callback(
      String code, String state, String error, String flowCookie, String userAgent) {
    Claims flow = parse(flowCookie, TYP_FLOW);
    String linkUser = flow == null ? null : flow.get("link", String.class);
    boolean linking = linkUser != null;
    if (error != null) {
      audit("callback", null, "CANCELLED");
      return new Callback(linking ? Result.LINK_ERROR : Result.CANCELLED, null, null);
    }
    if (flow == null || code == null || state == null || !state.equals(flow.get("state"))) {
      audit("callback", null, "BAD_STATE");
      return new Callback(linking ? Result.LINK_ERROR : Result.ERROR, null, null);
    }
    GoogleIdentity identity;
    try {
      String idToken = exchange(code, flow.get("verifier", String.class));
      identity =
          new GoogleIdTokenVerifier(signup.google().clientId(), this::jwk, clock)
              .verify(idToken, flow.get("nonce", String.class));
    } catch (RuntimeException e) {
      // Só o tipo: a mensagem pode ter dado do provedor.
      audit("callback", null, "INVALID_TOKEN:" + e.getClass().getSimpleName());
      return new Callback(linking ? Result.LINK_ERROR : Result.ERROR, null, null);
    }
    if (!identity.emailVerified()) {
      audit("callback", null, "UNVERIFIED_EMAIL");
      return new Callback(linking ? Result.LINK_ERROR : Result.UNVERIFIED_EMAIL, null, null);
    }
    return linking ? linkToUser(UUID.fromString(linkUser), identity) : resolve(identity, userAgent);
  }

  /** As regras do login/cadastro (identidade já validada e com e-mail verificado). */
  Callback resolve(GoogleIdentity identity, String userAgent) {
    Optional<AuthIdentity> linked =
        identities.findByProviderAndSubject(Provider.GOOGLE, identity.sub());
    if (linked.isPresent()) {
      User user = users.findById(linked.get().getUserId()).orElse(null);
      if (user == null) {
        return new Callback(Result.ERROR, null, null);
      }
      audit("sign_in", user.getId(), "SIGNED_IN");
      return new Callback(Result.SIGNED_IN, auth.startSession(user, userAgent), null);
    }
    String email = AuthService.normalizeEmail(identity.email());
    Optional<User> byEmail = users.findByEmail(email);
    if (byEmail.isPresent()) {
      User user = byEmail.get();
      if (!user.hasPassword()) {
        // Conta só com outro Google: não troca o vínculo nem cria outra.
        audit("sign_in", user.getId(), "ACCOUNT_EXISTS");
        return new Callback(Result.ACCOUNT_EXISTS, null, null);
      }
      audit("sign_in", user.getId(), "CONFIRM_LINK");
      return new Callback(Result.CONFIRM_LINK, null, pendingToken(Purpose.LINK, identity, email));
    }
    audit("sign_in", null, "SIGNUP_REQUIRED");
    return new Callback(
        Result.SIGNUP_REQUIRED, null, pendingToken(Purpose.SIGNUP, identity, email));
  }

  // ---------------------------------------------------------------------------
  // Pedido pendente: vincular conta existente ou concluir cadastro
  // ---------------------------------------------------------------------------

  /** O que a tela intermediária mostra (e-mail e nome do Google, o propósito). */
  public PendingView pending(String token) {
    Pending p = requirePending(token, null);
    return new PendingView(
        p.purpose(),
        p.email(),
        p.name(),
        signup.minAge(),
        signup.termsVersion(),
        signup.privacyVersion());
  }

  /**
   * Conta existente com o mesmo e-mail: vincula só com a senha certa da conta (mesmo bloqueio por
   * e-mail do login). O e-mail fica marcado como verificado (o Google verificou).
   */
  @Transactional
  public AuthResult confirmLink(String token, String password, String userAgent) {
    Pending p = requirePending(token, Purpose.LINK);
    User user = auth.checkPassword(p.email(), password);
    link(user, p.sub(), p.email());
    user.markEmailVerified(clock.instant());
    audit("confirm_link", user.getId(), "LINKED");
    return auth.startSession(user, userAgent);
  }

  /**
   * Cadastro pelo Google: só com 18+ e aceite (os mesmos da Fase 11). Conta sem senha (pode definir
   * depois), e-mail já verificado, aparece fora do ranking das salas (como no cadastro normal).
   */
  @Transactional
  public AuthResult completeSignup(String token, CompleteSignupRequest request, String userAgent) {
    Pending p = requirePending(token, Purpose.SIGNUP);
    if (users.existsByEmail(p.email())
        || identities.findByProviderAndSubject(Provider.GOOGLE, p.sub()).isPresent()) {
      // Corrida (outra aba/cadastro entrou antes): o pedido não vale mais.
      throw new ApiException(ErrorCode.GOOGLE_PENDING_EXPIRED, "Sign-up request no longer valid");
    }
    String locale = request.locale() == null ? "pt-BR" : request.locale();
    User user = new User(request.name().trim(), p.email(), null, locale);
    String nickname = blank(request.nickname()) ? null : request.nickname().trim();
    user.applySignup(nickname, null, null, null, null, null, true, false);
    Instant now = clock.instant();
    user.recordConsent(signup.termsVersion(), signup.privacyVersion(), now, signup.minAge());
    user.markEmailVerified(now);
    try {
      user = users.saveAndFlush(user);
    } catch (DataIntegrityViolationException ex) {
      throw new ApiException(ErrorCode.GOOGLE_PENDING_EXPIRED, "Sign-up request no longer valid");
    }
    link(user, p.sub(), p.email());
    acceptances.record(
        user.getId(),
        signup.termsVersion(),
        signup.privacyVersion(),
        signup.minAge(),
        LegalAcceptanceRepository.Source.GOOGLE_SIGNUP,
        now);
    audit("complete_signup", user.getId(), "CREATED");
    return auth.startSession(user, userAgent);
  }

  // ---------------------------------------------------------------------------
  // Vincular pelo Perfil (pessoa logada)
  // ---------------------------------------------------------------------------

  /** Convite curto (2 min) para começar o fluxo como "vincular a esta conta". */
  public String linkTicket(UUID userId) {
    if (!enabled()) {
      throw ApiException.notFound("Endpoint");
    }
    if (identities.existsByUserIdAndProvider(userId, Provider.GOOGLE)) {
      throw new ApiException(ErrorCode.GOOGLE_ALREADY_LINKED, "Google already linked");
    }
    return Jwts.builder()
        .claims(Map.of("typ", TYP_LINK))
        .subject(userId.toString())
        .expiration(Date.from(clock.instant().plus(LINK_TICKET_TTL)))
        .signWith(key)
        .compact();
  }

  Callback linkToUser(UUID userId, GoogleIdentity identity) {
    User user = users.findById(userId).orElse(null);
    if (user == null) {
      return new Callback(Result.LINK_ERROR, null, null);
    }
    Optional<AuthIdentity> existing =
        identities.findByProviderAndSubject(Provider.GOOGLE, identity.sub());
    if (existing.isPresent()) {
      boolean mine = existing.get().getUserId().equals(userId);
      audit("link", userId, mine ? "ALREADY_LINKED" : "CONFLICT");
      return new Callback(mine ? Result.LINKED : Result.LINK_CONFLICT, null, null);
    }
    if (identities.existsByUserIdAndProvider(userId, Provider.GOOGLE)) {
      audit("link", userId, "CONFLICT");
      return new Callback(Result.LINK_CONFLICT, null, null);
    }
    identities.saveAndFlush(
        new AuthIdentity(
            userId,
            Provider.GOOGLE,
            identity.sub(),
            AuthService.normalizeEmail(identity.email()),
            clock.instant()));
    audit("link", userId, "LINKED");
    return new Callback(Result.LINKED, null, null);
  }

  // ---------------------------------------------------------------------------
  // Apoio
  // ---------------------------------------------------------------------------

  private record Pending(Purpose purpose, String sub, String email, String name) {
    @Override
    public String toString() {
      return "Pending[" + purpose + "]";
    }
  }

  private String pendingToken(Purpose purpose, GoogleIdentity identity, String email) {
    Map<String, Object> claims = new HashMap<>();
    claims.put("typ", TYP_PENDING);
    claims.put("purpose", purpose.name());
    claims.put("email", email);
    if (identity.name() != null) {
      claims.put("name", identity.name());
    }
    return Jwts.builder()
        .claims(claims)
        .subject(identity.sub())
        .expiration(Date.from(clock.instant().plus(PENDING_TTL)))
        .signWith(key)
        .compact();
  }

  private Pending requirePending(String token, Purpose expected) {
    if (!enabled()) {
      throw ApiException.notFound("Endpoint");
    }
    Claims c = parse(token, TYP_PENDING);
    Purpose purpose = null;
    if (c != null) {
      try {
        purpose = Purpose.valueOf(c.get("purpose", String.class));
      } catch (RuntimeException ignored) {
        purpose = null;
      }
    }
    if (purpose == null || (expected != null && purpose != expected)) {
      throw new ApiException(ErrorCode.GOOGLE_PENDING_EXPIRED, "Google request expired");
    }
    return new Pending(
        purpose, c.getSubject(), c.get("email", String.class), c.get("name", String.class));
  }

  /** Cria o vínculo; {@code sub} de outra conta ou conta que já tem Google = 409. */
  private void link(User user, String sub, String email) {
    if (identities.findByProviderAndSubject(Provider.GOOGLE, sub).isPresent()
        || identities.existsByUserIdAndProvider(user.getId(), Provider.GOOGLE)) {
      throw new ApiException(ErrorCode.GOOGLE_ALREADY_LINKED, "Google already linked");
    }
    try {
      identities.saveAndFlush(
          new AuthIdentity(user.getId(), Provider.GOOGLE, sub, email, clock.instant()));
    } catch (DataIntegrityViolationException ex) {
      throw new ApiException(ErrorCode.GOOGLE_ALREADY_LINKED, "Google already linked");
    }
  }

  private String sign(Map<String, Object> claims, Duration ttl) {
    return Jwts.builder()
        .claims(claims)
        .expiration(Date.from(clock.instant().plus(ttl)))
        .signWith(key)
        .compact();
  }

  /** Claims de um JWT interno do tipo {@code typ}; inválido, vencido ou de outro tipo = null. */
  private Claims parse(String token, String typ) {
    if (token == null || token.isBlank()) {
      return null;
    }
    try {
      Claims c =
          Jwts.parser()
              .verifyWith(key)
              .clock(() -> Date.from(clock.instant()))
              .build()
              .parseSignedClaims(token)
              .getPayload();
      return typ.equals(c.get("typ", String.class)) ? c : null;
    } catch (JwtException | IllegalArgumentException e) {
      return null;
    }
  }

  private String exchange(String code, String verifier) {
    SignupProperties.Google g = signup.google();
    MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
    form.add("grant_type", "authorization_code");
    form.add("code", code);
    form.add("client_id", g.clientId());
    form.add("client_secret", g.clientSecret());
    form.add("redirect_uri", g.redirectUri());
    form.add("code_verifier", verifier);
    @SuppressWarnings("unchecked")
    Map<String, Object> body =
        http.post()
            .uri(g.tokenUrl())
            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
            .body(form)
            .retrieve()
            .body(Map.class);
    Object idToken = body == null ? null : body.get("id_token");
    if (!(idToken instanceof String s)) {
      throw new IllegalStateException("No id_token in Google response");
    }
    return s;
  }

  /** Chaves públicas do Google (JWKS), em cache por 1 h; chave nova desconhecida busca de novo. */
  private Key jwk(String kid) {
    CachedKeys cached = jwks.get();
    Key found = cached == null || expired(cached) ? null : find(cached, kid);
    if (found != null) {
      return found;
    }
    String json = http.get().uri(signup.google().jwksUrl()).retrieve().body(String.class);
    cached = new CachedKeys(Jwks.setParser().build().parse(json), clock.instant());
    jwks.set(cached);
    return find(cached, kid);
  }

  private boolean expired(CachedKeys cached) {
    return cached.fetchedAt().plus(JWKS_TTL).isBefore(clock.instant());
  }

  private static Key find(CachedKeys cached, String kid) {
    for (Jwk<?> jwk : cached.set().getKeys()) {
      if (kid.equals(jwk.getId())) {
        return jwk.toKey();
      }
    }
    return null;
  }

  private static void audit(String action, UUID userId, String result) {
    log.info("google_auth action={} user={} result={}", action, userId, result);
  }

  private String randomToken() {
    byte[] bytes = new byte[24];
    random.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  static String challenge(String verifier) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII));
      return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static boolean blank(String s) {
    return s == null || s.isBlank();
  }

  private static String enc(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8);
  }
}
