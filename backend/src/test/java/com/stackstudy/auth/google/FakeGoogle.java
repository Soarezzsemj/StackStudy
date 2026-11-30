package com.stackstudy.auth.google;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import io.jsonwebtoken.Jwts;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Google falso para os testes (Fase 21): servidor HTTP local com o endpoint de token (confere o
 * PKCE: SHA-256 do {@code code_verifier} = o {@code code_challenge} da ida) e o JWKS com uma chave
 * RSA gerada no teste. Nenhuma chamada sai da máquina.
 */
public final class FakeGoogle {

  public static final String KID = "fake-key-1";
  public static final String CLIENT_ID = "test-client.apps.googleusercontent.com";

  /** O que o próximo {@code id_token} desse código terá. */
  public record Grant(
      String challenge,
      String sub,
      String email,
      Object emailVerified,
      String nonce,
      String aud,
      String iss,
      Instant exp) {}

  private static final KeyPair KEYS = Jwts.SIG.RS256.keyPair().build();
  private static final Map<String, Grant> GRANTS = new ConcurrentHashMap<>();
  private static HttpServer server;

  private FakeGoogle() {}

  /** Sobe uma vez por JVM (os testes compartilham). */
  public static synchronized String baseUrl() {
    if (server == null) {
      try {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      } catch (IOException e) {
        throw new IllegalStateException(e);
      }
      server.createContext("/token", FakeGoogle::token);
      server.createContext("/certs", FakeGoogle::certs);
      server.start();
    }
    return "http://127.0.0.1:" + server.getAddress().getPort();
  }

  public static void grant(String code, Grant grant) {
    GRANTS.put(code, grant);
  }

  private static void token(HttpExchange ex) throws IOException {
    Map<String, String> form = new HashMap<>();
    String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
    for (String pair : body.split("&")) {
      String[] kv = pair.split("=", 2);
      if (kv.length == 2) {
        form.put(kv[0], URLDecoder.decode(kv[1], StandardCharsets.UTF_8));
      }
    }
    Grant g = GRANTS.remove(form.getOrDefault("code", ""));
    boolean pkceOk =
        g != null
            && g.challenge()
                .equals(GoogleAuthService.challenge(form.getOrDefault("code_verifier", "")));
    if (!pkceOk || !CLIENT_ID.equals(form.get("client_id")) || form.get("client_secret") == null) {
      send(ex, 400, "{\"error\":\"invalid_grant\"}");
      return;
    }
    String idToken =
        Jwts.builder()
            .header()
            .keyId(KID)
            .and()
            .issuer(g.iss())
            .audience()
            .add(g.aud())
            .and()
            .subject(g.sub())
            .claim("email", g.email())
            .claim("email_verified", g.emailVerified())
            .claim("name", "Pessoa Teste")
            .claim("nonce", g.nonce())
            .issuedAt(Date.from(g.exp().minusSeconds(3600)))
            .expiration(Date.from(g.exp()))
            .signWith(KEYS.getPrivate())
            .compact();
    send(ex, 200, "{\"access_token\":\"ignored\",\"id_token\":\"" + idToken + "\"}");
  }

  private static void certs(HttpExchange ex) throws IOException {
    RSAPublicKey key = (RSAPublicKey) KEYS.getPublic();
    Base64.Encoder b64 = Base64.getUrlEncoder().withoutPadding();
    String n = b64.encodeToString(unsigned(key.getModulus().toByteArray()));
    String e = b64.encodeToString(unsigned(key.getPublicExponent().toByteArray()));
    send(
        ex,
        200,
        "{\"keys\":[{\"kty\":\"RSA\",\"kid\":\""
            + KID
            + "\",\"use\":\"sig\",\"alg\":\"RS256\",\"n\":\""
            + n
            + "\",\"e\":\""
            + e
            + "\"}]}");
  }

  /** BigInteger.toByteArray pode ter um zero na frente (sinal); o JWK não usa. */
  private static byte[] unsigned(byte[] bytes) {
    if (bytes.length > 1 && bytes[0] == 0) {
      byte[] out = new byte[bytes.length - 1];
      System.arraycopy(bytes, 1, out, 0, out.length);
      return out;
    }
    return bytes;
  }

  private static void send(HttpExchange ex, int status, String json) throws IOException {
    byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
    ex.getResponseHeaders().add("Content-Type", "application/json");
    ex.sendResponseHeaders(status, bytes.length);
    try (OutputStream out = ex.getResponseBody()) {
      out.write(bytes);
    }
  }
}
