package com.stackstudy.auth.identity;

import com.stackstudy.auth.google.dto.GoogleDtos.IdentitiesView;
import com.stackstudy.auth.google.dto.GoogleDtos.LinkStart;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Formas de entrar do usuário logado (Fase 21). */
@RestController
@RequestMapping("/api/me/identities")
@Tag(name = "Account")
public class IdentityController {

  private final IdentityService service;

  public IdentityController(IdentityService service) {
    this.service = service;
  }

  @GetMapping
  @Operation(summary = "Linked sign-in methods (Google) and whether the account has a password")
  public IdentitiesView list() {
    return service.list();
  }

  @PostMapping("/google/link")
  @Operation(summary = "Short ticket to start linking Google (404 when Google login is off)")
  public LinkStart link() {
    return service.startGoogleLink();
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(summary = "Unlink (409 when it is the only way to sign in)")
  public void unlink(@PathVariable UUID id) {
    service.unlink(id);
  }
}
