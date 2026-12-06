package com.stackstudy.ai.provider;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiProperties;
import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Os provedores conhecidos. Um provedor novo = um bean {@link AiProvider} aqui. */
@Configuration
public class AiProviderConfig {

  public static final String GEMINI = "gemini";
  public static final String GEMINI_PAID = "gemini-paid";

  /** Um cliente HTTP só (pool de conexões), criado sem abrir conexão nenhuma no boot. */
  @Bean
  HttpClient aiHttpClient() {
    return HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(10))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();
  }

  /** Projeto do Gemini SEM faturamento (nível gratuito): só para o plano FREE. */
  @Bean
  AiProvider geminiFreeProvider(
      AiProperties properties, HttpClient aiHttpClient, ObjectMapper json) {
    return new GeminiProvider(
        GEMINI,
        properties.gemini().apiKey(),
        properties.gemini().baseUrl(),
        false,
        aiHttpClient,
        json,
        properties.gemini().retry());
  }

  /** Projeto do Gemini COM faturamento (nível pago): obrigatório para STUDENT e PRO. */
  @Bean
  AiProvider geminiPaidProvider(
      AiProperties properties, HttpClient aiHttpClient, ObjectMapper json) {
    return new GeminiProvider(
        GEMINI_PAID,
        properties.gemini().paidApiKey(),
        properties.gemini().baseUrl(),
        true,
        aiHttpClient,
        json,
        properties.gemini().retry());
  }

  @Bean
  AiProvider claudeProvider() {
    return new ClaudeProvider();
  }

  @Bean
  FakeProvider fakeProvider() {
    return new FakeProvider();
  }
}
