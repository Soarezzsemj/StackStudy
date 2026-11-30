package com.stackstudy.billing;

import com.stackstudy.billing.dto.BillingDtos.Catalog;
import com.stackstudy.billing.dto.BillingDtos.ChangeResult;
import com.stackstudy.billing.dto.BillingDtos.PlanChoice;
import com.stackstudy.billing.dto.BillingDtos.Redirect;
import com.stackstudy.billing.dto.BillingDtos.SubscriptionView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Planos e assinatura (Fase 22). Públicas: o catálogo ({@code GET /plans}) e o webhook (assinatura
 * do Stripe verificada). O resto pede login e vale só para o usuário logado.
 */
@RestController
@RequestMapping("/api/billing")
@Tag(name = "Billing")
public class BillingController {

  private final BillingService billing;

  public BillingController(BillingService billing) {
    this.billing = billing;
  }

  @GetMapping("/plans")
  @Operation(summary = "Plans, prices and limits (public; values are provisional)")
  public Catalog plans() {
    return billing.catalog();
  }

  @GetMapping("/subscription")
  @Operation(summary = "My plan, subscription state, usage and what would become read-only")
  public SubscriptionView subscription() {
    return billing.subscription();
  }

  @PostMapping("/checkout")
  @Operation(summary = "Stripe-hosted checkout URL (price chosen by the server)")
  public Redirect checkout(@Valid @RequestBody PlanChoice choice) {
    return billing.checkout(choice);
  }

  @PostMapping("/change")
  @Operation(summary = "Change plan: upgrade now (prorated) or downgrade/interval at renewal")
  public ChangeResult change(@Valid @RequestBody PlanChoice choice) {
    return billing.changePlan(choice);
  }

  @PostMapping("/cancel")
  @ResponseStatus(HttpStatus.ACCEPTED)
  @Operation(summary = "Cancel at the end of the period (confirmed by the webhook)")
  public void cancel() {
    billing.cancel();
  }

  @PostMapping("/resume")
  @ResponseStatus(HttpStatus.ACCEPTED)
  @Operation(summary = "Undo a scheduled cancellation (confirmed by the webhook)")
  public void resume() {
    billing.resume();
  }

  @PostMapping("/portal")
  @Operation(summary = "Stripe Customer Portal URL (payment method and receipts)")
  public Redirect portal() {
    return billing.portal();
  }

  @PostMapping("/webhook")
  @Operation(summary = "Stripe webhook (signature verified; idempotent by event id)")
  public void webhook(
      @RequestBody String payload,
      @RequestHeader(value = "Stripe-Signature", required = false) String signature) {
    billing.webhook(payload, signature);
  }
}
