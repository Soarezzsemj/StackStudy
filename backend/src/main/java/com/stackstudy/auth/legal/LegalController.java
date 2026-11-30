package com.stackstudy.auth.legal;

import com.stackstudy.auth.dto.UserResponse;
import com.stackstudy.auth.legal.LegalDtos.AcceptRequest;
import com.stackstudy.auth.legal.LegalDtos.LegalStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Aceite dos documentos legais do usuário logado (Fase 23). */
@RestController
@RequestMapping("/api/me/legal")
@Tag(name = "Account")
public class LegalController {

  private final LegalService legal;

  public LegalController(LegalService legal) {
    this.legal = legal;
  }

  @GetMapping
  @Operation(summary = "Current Terms/Privacy versions, the accepted ones and the history")
  public LegalStatus status() {
    return legal.status();
  }

  @PostMapping("/accept")
  @Operation(summary = "Accept the current Terms and Privacy Policy (409 if the versions changed)")
  public UserResponse accept(@Valid @RequestBody AcceptRequest request) {
    return legal.accept(request);
  }
}
