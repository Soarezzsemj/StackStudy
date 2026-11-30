package com.stackstudy.auth.legal;

import com.stackstudy.auth.AuthService;
import com.stackstudy.auth.SignupProperties;
import com.stackstudy.auth.User;
import com.stackstudy.auth.UserRepository;
import com.stackstudy.auth.dto.UserResponse;
import com.stackstudy.auth.legal.LegalAcceptanceRepository.Source;
import com.stackstudy.auth.legal.LegalDtos.AcceptRequest;
import com.stackstudy.auth.legal.LegalDtos.LegalStatus;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.security.CurrentUser;
import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Novo aceite dos Termos de Uso e da Política de Privacidade (Fase 23). A versão vigente vem de
 * {@code TERMS_VERSION}/{@code PRIVACY_VERSION}; quem aceitou outra (ou nenhuma, contas antigas)
 * recebe {@code legalUpdateRequired} no perfil e a tela pede o aceite. Cada aceite fica no
 * histórico ({@code legal_acceptances}), que entra no "Exportar meus dados".
 */
@Service
public class LegalService {

  private static final Logger log = LoggerFactory.getLogger(LegalService.class);

  private final SignupProperties signup;
  private final UserRepository users;
  private final LegalAcceptanceRepository acceptances;
  private final AuthService auth;
  private final CurrentUser currentUser;
  private final Clock clock;

  public LegalService(
      SignupProperties signup,
      UserRepository users,
      LegalAcceptanceRepository acceptances,
      AuthService auth,
      CurrentUser currentUser,
      Clock clock) {
    this.signup = signup;
    this.users = users;
    this.acceptances = acceptances;
    this.auth = auth;
    this.currentUser = currentUser;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public LegalStatus status() {
    User user = user();
    return new LegalStatus(
        signup.termsVersion(),
        signup.privacyVersion(),
        user.getTermsVersion(),
        user.getPrivacyVersion(),
        auth.legalUpdateRequired(user),
        signup.minAge(),
        acceptances.history(user.getId()));
  }

  /**
   * Aceita as versões vigentes. Versão diferente da vigente (a tela estava velha) = 409 {@code
   * LEGAL_VERSION_OUTDATED}: recarregar e ler de novo.
   */
  @Transactional
  public UserResponse accept(AcceptRequest request) {
    if (!signup.termsVersion().equals(request.termsVersion())
        || !signup.privacyVersion().equals(request.privacyVersion())) {
      throw new ApiException(
          ErrorCode.LEGAL_VERSION_OUTDATED, "The documents changed; reload and read them again");
    }
    User user = user();
    Instant now = clock.instant();
    user.recordConsent(signup.termsVersion(), signup.privacyVersion(), now, signup.minAge());
    users.saveAndFlush(user);
    acceptances.record(
        user.getId(),
        signup.termsVersion(),
        signup.privacyVersion(),
        signup.minAge(),
        Source.REACCEPT,
        now);
    log.info(
        "legal_accept user={} terms={} privacy={}",
        user.getId(),
        signup.termsVersion(),
        signup.privacyVersion());
    return auth.toResponse(user);
  }

  private User user() {
    return users
        .findById(currentUser.id())
        .orElseThrow(() -> ApiException.unauthorized("User no longer exists"));
  }
}
