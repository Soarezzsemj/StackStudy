package com.stackstudy.note;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** Limites configuráveis dos cadernos, baixados só neste contexto para dar para testar. */
@TestPropertySource(
    properties = {
      "stackstudy.notes.max-notes-per-user=3",
      "stackstudy.notes.max-body=1000",
      "stackstudy.notes.max-tags=3",
      "stackstudy.notes.max-title=20",
      "stackstudy.notes.writes.limit=8",
    })
class NoteLimitsIntegrationTest extends IntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  Api alice;

  @BeforeEach
  void setUp() throws Exception {
    alice =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), "alice-password"));
  }

  @Test
  void bodyTitleAndTagLimits() throws Exception {
    alice
        .post("/api/notes", Map.of("title", "t", "bodyMd", "x".repeat(1001)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("bodyMd"));
    alice
        .post("/api/notes", Map.of("title", "x".repeat(21)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("title"));
    alice
        .post("/api/notes", Map.of("title", "t", "bodyMd", "#a #b #c #d"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("bodyMd"));
    // Repetir a mesma tag não conta duas vezes.
    alice
        .post("/api/notes", Map.of("title", "t", "bodyMd", "#a #b #c #a #A"))
        .andExpect(status().isCreated());
  }

  @Test
  void notesPerUserLimit() throws Exception {
    for (int i = 0; i < 3; i++) {
      alice.create("/api/notes", Map.of("title", "n" + i));
    }
    alice
        .post("/api/notes", Map.of("title", "n3"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("NOTE_LIMIT_REACHED"));
  }

  @Test
  void writesAreRateLimitedPerUser() throws Exception {
    int created = 0;
    int limited = 0;
    for (int i = 0; i < 10; i++) {
      int s =
          alice
              .post("/api/notes", Map.of("title", "r" + i, "bodyMd", "x".repeat(2000)))
              .andReturn()
              .getResponse()
              .getStatus();
      if (s == 429) {
        limited++;
      } else {
        created++;
      }
    }
    // 8 escritas por minuto: as 2 últimas esbarram no limite (as outras dão 400 pelo tamanho).
    assertThat(created).isEqualTo(8);
    assertThat(limited).isEqualTo(2);
    alice
        .post("/api/notes", Map.of("title", "mais"))
        .andExpect(status().isTooManyRequests())
        .andExpect(header().exists("Retry-After"));
  }
}
