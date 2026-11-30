package com.stackstudy.auth.legal;

import com.stackstudy.auth.legal.LegalAcceptanceRepository.Acceptance;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/** DTOs do aceite dos documentos legais (Fase 23). */
public final class LegalDtos {

  private LegalDtos() {}

  /**
   * Versões vigentes, as aceitas pela pessoa e o histórico. {@code required}: precisa aceitar a
   * versão vigente para continuar.
   */
  public record LegalStatus(
      String termsVersion,
      String privacyVersion,
      String acceptedTermsVersion,
      String acceptedPrivacyVersion,
      boolean required,
      Integer minAge,
      List<Acceptance> history) {}

  /**
   * Novo aceite: as versões que a tela mostrou (precisam ser as vigentes) e a confirmação de idade
   * mínima, como no cadastro.
   */
  public record AcceptRequest(
      @NotBlank @Size(max = 20) String termsVersion,
      @NotBlank @Size(max = 20) String privacyVersion,
      @NotNull @AssertTrue(message = "must be accepted") Boolean acceptTerms,
      @NotNull @AssertTrue(message = "must be confirmed") Boolean confirmAge) {}
}
