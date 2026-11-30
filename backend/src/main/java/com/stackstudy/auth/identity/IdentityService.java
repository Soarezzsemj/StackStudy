package com.stackstudy.auth.identity;

import com.stackstudy.auth.User;
import com.stackstudy.auth.UserRepository;
import com.stackstudy.auth.google.GoogleAuthService;
import com.stackstudy.auth.google.dto.GoogleDtos.IdentitiesView;
import com.stackstudy.auth.google.dto.GoogleDtos.IdentityView;
import com.stackstudy.auth.google.dto.GoogleDtos.LinkStart;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.security.CurrentUser;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "Formas de entrar" no Perfil (Fase 21): ver, vincular e desvincular o Google. Tudo do usuário
 * logado; identidade de outro usuário = 404. Desvincular só se sobrar outra forma de entrar (senha
 * ou outra identidade).
 */
@Service
public class IdentityService {

  private static final Logger log = LoggerFactory.getLogger(IdentityService.class);

  private final AuthIdentityRepository identities;
  private final UserRepository users;
  private final GoogleAuthService google;
  private final CurrentUser currentUser;

  public IdentityService(
      AuthIdentityRepository identities,
      UserRepository users,
      GoogleAuthService google,
      CurrentUser currentUser) {
    this.identities = identities;
    this.users = users;
    this.google = google;
    this.currentUser = currentUser;
  }

  @Transactional(readOnly = true)
  public IdentitiesView list() {
    User user = user();
    return new IdentitiesView(
        user.hasPassword(),
        google.enabled(),
        identities.findAllByUserIdOrderByCreatedAt(user.getId()).stream()
            .map(i -> new IdentityView(i.getId(), i.getProvider(), i.getEmail(), i.getCreatedAt()))
            .toList());
  }

  /** Convite para o fluxo de vínculo (a tela abre {@code /api/auth/google/start?link=...}). */
  public LinkStart startGoogleLink() {
    return new LinkStart(google.linkTicket(currentUser.id()));
  }

  @Transactional
  public void unlink(UUID identityId) {
    User user = user();
    AuthIdentity identity =
        identities
            .findByIdAndUserId(identityId, user.getId())
            .orElseThrow(() -> ApiException.notFound("Identity"));
    if (!user.hasPassword() && identities.countByUserId(user.getId()) <= 1) {
      throw new ApiException(
          ErrorCode.LAST_SIGN_IN_METHOD, "Set a password before unlinking your only sign-in");
    }
    identities.delete(identity);
    log.info("google_auth action=unlink user={} result=UNLINKED", user.getId());
  }

  private User user() {
    return users
        .findById(currentUser.id())
        .orElseThrow(() -> ApiException.unauthorized("User no longer exists"));
  }
}
