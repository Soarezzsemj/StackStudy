package com.stackstudy.billing;

import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Assinatura do webhook do Stripe ({@code Stripe-Signature: t=...,v1=...}): HMAC-SHA256 de {@code t
 * + "." + corpo} com o segredo do endpoint, comparação em tempo constante e janela de tolerância
 * contra reenvio. Puro.
 */
public final class StripeSignature {

  private StripeSignature() {}

  public static boolean valid(
      String payload, String header, String secret, Instant now, Duration tolerance) {
    if (payload == null || header == null || secret == null || secret.isBlank()) {
      return false;
    }
    Long timestamp = null;
    List<String> signatures = new ArrayList<>();
    for (String part : header.split(",")) {
      String[] kv = part.trim().split("=", 2);
      if (kv.length != 2) {
        continue;
      }
      if ("t".equals(kv[0])) {
        try {
          timestamp = Long.parseLong(kv[1]);
        } catch (NumberFormatException e) {
          return false;
        }
      } else if ("v1".equals(kv[0])) {
        signatures.add(kv[1]);
      }
    }
    if (timestamp == null || signatures.isEmpty()) {
      return false;
    }
    long age = Math.abs(now.getEpochSecond() - timestamp);
    if (age > tolerance.toSeconds()) {
      return false;
    }
    byte[] expected = hmac(secret, timestamp + "." + payload);
    for (String candidate : signatures) {
      byte[] given;
      try {
        given = HexFormat.of().parseHex(candidate);
      } catch (IllegalArgumentException e) {
        continue;
      }
      if (MessageDigest.isEqual(expected, given)) {
        return true;
      }
    }
    return false;
  }

  /** Cabeçalho para os testes (o Stripe falso assina igual ao de verdade). */
  public static String header(String payload, String secret, Instant at) {
    long t = at.getEpochSecond();
    return "t=" + t + ",v1=" + HexFormat.of().formatHex(hmac(secret, t + "." + payload));
  }

  private static byte[] hmac(String secret, String data) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException | InvalidKeyException e) {
      throw new IllegalStateException(e);
    }
  }
}
