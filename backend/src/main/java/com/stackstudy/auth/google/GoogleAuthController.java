package com.stackstudy.auth.google;

import com.stackstudy.auth.AuthService.AuthResult;
import com.stackstudy.auth.RefreshCookieFactory;
import com.stackstudy.auth.SignupProperties;
import com.stackstudy.auth.dto.AuthResponse;
import com.stackstudy.auth.google.dto.GoogleDtos.CompleteSignupRequest;
import com.stackstudy.auth.google.dto.GoogleDtos.ConfirmLinkRequest;
import com.stackstudy.auth.google.dto.GoogleDtos.PendingView;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.security.SecurityProperties;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.Arrays;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Login e cadastro com Google (Fase 21), rotas públicas. Desligado ou sem as variáveis: tudo 404 e
 * o botão não aparece ({@code GET /api/auth/config}). O fluxo e o pedido pendente andam em cookies
 * HttpOnly restritos a {@code /api/auth/google}; a sessão é a de sempre (JWT + cookie de refresh).
 */
@RestController
@RequestMapping("/api/auth/google")
@Tag(name = "Auth")
@SecurityRequirements
public class GoogleAuthController {

  static final String FLOW_COOKIE = "ss_google_flow";
  static final String PENDING_COOKIE = "ss_google_pending";
  static final String COOKIE_PATH = "/api/auth/google";

  private final GoogleAuthService google;
  private final RefreshCookieFactory cookies;
  private final SignupProperties signup;
  private final SecurityProperties security;

  public GoogleAuthController(
      GoogleAuthService google,
      RefreshCookieFactory cookies,
      SignupProperties signup,
      SecurityProperties security) {
    this.google = google;
    this.cookies = cookies;
    this.signup = signup;
    this.security = security;
  }

  @GetMapping("/start")
  @Operation(summary = "Redirect to Google (OIDC + PKCE, state, nonce); 404 when disabled")
  public ResponseEntity<Void> start(@RequestParam(required = false) String link) {
    requireEnabled();
    GoogleAuthService.Start start = google.start(link);
    return ResponseEntity.status(HttpStatus.FOUND)
        .location(URI.create(start.redirectUrl()))
        .header(HttpHeaders.SET_COOKIE, cookie(FLOW_COOKIE, start.flowCookie(), 600).toString())
        .build();
  }

  @GetMapping("/callback")
  @Operation(
      summary = "Google redirect target: signs in, asks to confirm a link or to finish sign-up")
  public ResponseEntity<Void> callback(
      @RequestParam(required = false) String code,
      @RequestParam(required = false) String state,
      @RequestParam(required = false) String error,
      HttpServletRequest request) {
    requireEnabled();
    GoogleAuthService.Callback result =
        google.callback(
            code,
            state,
            error,
            cookieValue(request, FLOW_COOKIE),
            request.getHeader(HttpHeaders.USER_AGENT));
    String target =
        switch (result.result()) {
          case SIGNED_IN -> "/?login=google";
          case CONFIRM_LINK -> "/login?google=confirm";
          case SIGNUP_REQUIRED -> "/signup/google";
          case ACCOUNT_EXISTS -> "/login?google=exists";
          case UNVERIFIED_EMAIL -> "/login?google=unverified";
          case CANCELLED -> "/login?google=cancelled";
          case ERROR -> "/login?google=error";
          case LINKED -> "/profile?google=linked#conta";
          case LINK_CONFLICT -> "/profile?google=conflict#conta";
          case LINK_ERROR -> "/profile?google=error#conta";
        };
    ResponseEntity.BodyBuilder response =
        ResponseEntity.status(HttpStatus.FOUND)
            .location(URI.create(signup.appUrl() + target))
            .header(HttpHeaders.SET_COOKIE, cookie(FLOW_COOKIE, "", 0).toString());
    if (result.pendingToken() != null) {
      response.header(
          HttpHeaders.SET_COOKIE, cookie(PENDING_COOKIE, result.pendingToken(), 600).toString());
    }
    if (result.session() != null) {
      // O app restaura a sessão pelo cookie de refresh (useSessionBootstrap).
      response.header(
          HttpHeaders.SET_COOKIE, cookies.create(result.session().refreshToken()).toString());
    }
    return response.build();
  }

  @GetMapping("/pending")
  @Operation(summary = "The pending Google request (link an existing account or finish sign-up)")
  public PendingView pending(HttpServletRequest request) {
    requireEnabled();
    return google.pending(cookieValue(request, PENDING_COOKIE));
  }

  @PostMapping("/pending/confirm-link")
  @Operation(summary = "Link Google to the existing account after confirming its password")
  public ResponseEntity<AuthResponse> confirmLink(
      @Valid @RequestBody ConfirmLinkRequest body, HttpServletRequest request) {
    requireEnabled();
    AuthResult result =
        google.confirmLink(
            cookieValue(request, PENDING_COOKIE),
            body.password(),
            request.getHeader(HttpHeaders.USER_AGENT));
    return session(HttpStatus.OK, result);
  }

  @PostMapping("/pending/complete-signup")
  @Operation(summary = "Create the account from Google (age and terms required)")
  public ResponseEntity<AuthResponse> completeSignup(
      @Valid @RequestBody CompleteSignupRequest body, HttpServletRequest request) {
    requireEnabled();
    AuthResult result =
        google.completeSignup(
            cookieValue(request, PENDING_COOKIE), body, request.getHeader(HttpHeaders.USER_AGENT));
    return session(HttpStatus.CREATED, result);
  }

  @PostMapping("/pending/cancel")
  @Operation(summary = "Cancel the pending Google request")
  public ResponseEntity<Void> cancel() {
    requireEnabled();
    return ResponseEntity.noContent()
        .header(HttpHeaders.SET_COOKIE, cookie(PENDING_COOKIE, "", 0).toString())
        .build();
  }

  private ResponseEntity<AuthResponse> session(HttpStatus status, AuthResult result) {
    return ResponseEntity.status(status)
        .header(HttpHeaders.SET_COOKIE, cookies.create(result.refreshToken()).toString())
        .header(HttpHeaders.SET_COOKIE, cookie(PENDING_COOKIE, "", 0).toString())
        .body(result.body());
  }

  private void requireEnabled() {
    if (!google.enabled()) {
      throw ApiException.notFound("Endpoint");
    }
  }

  private static String cookieValue(HttpServletRequest request, String name) {
    return request.getCookies() == null
        ? null
        : Arrays.stream(request.getCookies())
            .filter(c -> name.equals(c.getName()))
            .map(Cookie::getValue)
            .findFirst()
            .orElse(null);
  }

  /** Lax (e não Strict): o cookie do fluxo precisa voltar no redirecionamento vindo do Google. */
  private ResponseCookie cookie(String name, String value, long maxAgeSeconds) {
    return ResponseCookie.from(name, value)
        .httpOnly(true)
        .secure(security.refreshCookie().secure())
        .sameSite("Lax")
        .path(COOKIE_PATH)
        .maxAge(maxAgeSeconds)
        .build();
  }
}
