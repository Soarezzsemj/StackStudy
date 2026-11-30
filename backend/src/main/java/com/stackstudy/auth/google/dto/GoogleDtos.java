package com.stackstudy.auth.google.dto;

import com.stackstudy.auth.dto.RegisterRequest;
import com.stackstudy.auth.google.GoogleAuthService.Purpose;
import com.stackstudy.auth.identity.AuthIdentity.Provider;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** DTOs do login com Google (Fase 21). Nenhum carrega token do Google nem o {@code sub}. */
public final class GoogleDtos {

  private GoogleDtos() {}

  /**
   * Pedido pendente (tela intermediária): vincular uma conta existente (pede a senha) ou concluir o
   * cadastro (pede 18+ e o aceite).
   */
  public record PendingView(
      Purpose purpose,
      String email,
      String name,
      Integer minAge,
      String termsVersion,
      String privacyVersion) {}

  public record ConfirmLinkRequest(@NotBlank @Size(max = 72) String password) {
    @Override
    public String toString() {
      return "ConfirmLinkRequest[***]";
    }
  }

  /** Mesmos aceites do cadastro em 3 passos (Fase 11); o perfil completa depois. */
  public record CompleteSignupRequest(
      @NotBlank
          @Pattern(
              regexp = RegisterRequest.PLAIN_120,
              message = "must be plain text up to 120 characters")
          String name,
      @Pattern(
              regexp = RegisterRequest.NICKNAME,
              message = "must have 2 to 24 letters, digits or . _ -")
          String nickname,
      @NotNull @AssertTrue(message = "must be accepted") Boolean acceptTerms,
      @NotNull @AssertTrue(message = "must be confirmed") Boolean confirmAge,
      @Pattern(regexp = "pt-BR|en", message = "must be pt-BR or en") String locale) {}

  /** Uma forma de entrar vinculada (o e-mail é o do momento do vínculo). */
  public record IdentityView(UUID id, Provider provider, String email, Instant createdAt) {}

  /**
   * "Formas de entrar" no Perfil. {@code googleAvailable}: o login com Google está ligado (dá para
   * vincular).
   */
  public record IdentitiesView(
      boolean hasPassword, boolean googleAvailable, List<IdentityView> identities) {}

  /**
   * Convite curto (2 min) para o fluxo de vínculo: a tela abre {@code /api/auth/google/start?link=}
   * com ele.
   */
  public record LinkStart(String ticket) {}
}
