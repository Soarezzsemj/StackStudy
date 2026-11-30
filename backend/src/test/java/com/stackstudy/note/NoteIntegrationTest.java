package com.stackstudy.note;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/** Cadernos (Fase 17) pela API: CRUD, versão, tags, links, busca, exportação e isolamento. */
class NoteIntegrationTest extends IntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;

  Api alice;
  Api bob;
  String semester;
  String anatomy;

  @BeforeEach
  void setUp() throws Exception {
    AuthTestClient auth = new AuthTestClient(mvc, json);
    alice = new Api(mvc, json, auth.register(AuthTestClient.uniqueEmail(), "alice-password"));
    bob = new Api(mvc, json, auth.register(AuthTestClient.uniqueEmail(), "bob-password"));
    semester = alice.semester("2026.2");
    anatomy = alice.subject(semester, "Anatomia");
  }

  private JsonNode create(Api api, String title, String body, String subjectId) throws Exception {
    Map<String, Object> req = new HashMap<>();
    req.put("title", title);
    req.put("bodyMd", body);
    req.put("subjectId", subjectId);
    return api.create("/api/notes", req);
  }

  private JsonNode save(Api api, JsonNode note, String title, String body) throws Exception {
    Map<String, Object> req = new HashMap<>();
    req.put("title", title);
    req.put("bodyMd", body);
    req.put(
        "subjectId",
        note.path("subjectId").isMissingNode() ? null : note.path("subjectId").asText());
    req.put("version", note.path("version").asLong());
    return api.read(
        api.put("/api/notes/" + note.path("id").asText(), req).andExpect(status().isOk()));
  }

  private List<String> titles(JsonNode page) {
    List<String> out = new ArrayList<>();
    page.path("items").forEach(n -> out.add(n.path("title").asText()));
    return out;
  }

  @Test
  void crudWithVersionAndNoBodyInTheList() throws Exception {
    JsonNode note = create(alice, "  Sistema nervoso ", "Neurônios e #sinapse", anatomy);
    String id = note.path("id").asText();
    assertThat(note.path("title").asText()).isEqualTo("Sistema nervoso");
    assertThat(note.path("version").asLong()).isZero();
    assertThat(note.path("tags")).extracting(JsonNode::asText).containsExactly("sinapse");

    JsonNode saved = save(alice, note, "Sistema nervoso", "Neurônios, glia e #sinapse #neuro");
    assertThat(saved.path("version").asLong()).isEqualTo(1);
    assertThat(saved.path("tags")).extracting(JsonNode::asText).containsExactly("sinapse", "neuro");

    JsonNode list = alice.fetch("/api/notes?subjectId=" + anatomy);
    assertThat(titles(list)).containsExactly("Sistema nervoso");
    assertThat(list.path("items").get(0).has("bodyMd")).isFalse();
    assertThat(list.path("items").get(0).path("tags")).hasSize(2);
    assertThat(titles(alice.fetch("/api/notes?tag=neuro"))).containsExactly("Sistema nervoso");
    assertThat(alice.fetch("/api/notes?withoutSubject=true").path("totalElements").asLong())
        .isZero();
    assertThat(alice.fetch("/api/notes/tags").get(0).path("tag").asText()).isIn("neuro", "sinapse");

    alice.delete("/api/notes/" + id).andExpect(status().isNoContent());
    alice.get("/api/notes/" + id).andExpect(status().isNotFound());
  }

  @Test
  void staleVersionAnswers409AndKeepsTheNewerText() throws Exception {
    JsonNode loaded = create(alice, "Resumo", "v0", null);
    // Aba 1 salva primeiro.
    save(alice, loaded, "Resumo", "texto da aba 1");
    // Aba 2 ainda está com a versão 0.
    Map<String, Object> stale = new HashMap<>();
    stale.put("title", "Resumo");
    stale.put("bodyMd", "texto da aba 2");
    stale.put("version", 0);
    alice
        .put("/api/notes/" + loaded.path("id").asText(), stale)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("NOTE_VERSION_CONFLICT"));
    Map<String, Object> noVersion = new HashMap<>(stale);
    noVersion.remove("version");
    alice
        .put("/api/notes/" + loaded.path("id").asText(), noVersion)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("version"));
    assertThat(alice.fetch("/api/notes/" + loaded.path("id").asText()).path("bodyMd").asText())
        .isEqualTo("texto da aba 1");
  }

  @Test
  void linksResolveWhenTheTargetIsCreatedRenamedOrDeleted() throws Exception {
    JsonNode fubini = create(alice, "Fubini", "Veja [[Coordenadas Polares]] e [[Lista 4]].", null);
    String fubiniId = fubini.path("id").asText();
    // Destinos ainda não existem: links sem nota.
    fubini.path("links").forEach(l -> assertThat(l.has("noteId")).isFalse());

    // Criar resolve (sem diferenciar maiúsculas e acentos).
    JsonNode polar = create(alice, "coordenadas  polares", "", null);
    String polarId = polar.path("id").asText();
    JsonNode reloaded = alice.fetch("/api/notes/" + fubiniId);
    assertThat(linkTarget(reloaded, "coordenadas polares")).isEqualTo(polarId);
    assertThat(alice.fetch("/api/notes/" + polarId + "/backlinks").get(0).path("title").asText())
        .isEqualTo("Fubini");

    // Renomear: o link antigo fica sem destino; o novo título passa a ser achado.
    JsonNode renamed = save(alice, polar, "Lista 4", "");
    reloaded = alice.fetch("/api/notes/" + fubiniId);
    assertThat(linkTarget(reloaded, "coordenadas polares")).isNull();
    assertThat(linkTarget(reloaded, "lista 4")).isEqualTo(polarId);
    assertThat(renamed.path("title").asText()).isEqualTo("Lista 4");

    // Apagar: o link volta a ficar sem destino.
    alice.delete("/api/notes/" + polarId).andExpect(status().isNoContent());
    assertThat(linkTarget(alice.fetch("/api/notes/" + fubiniId), "lista 4")).isNull();

    // Link de outro usuário com o mesmo título nunca resolve para a nota de Alice.
    JsonNode bobs = create(bob, "Bob", "[[Fubini]]", null);
    assertThat(linkTarget(bobs, "fubini")).isNull();
    assertThat(alice.fetch("/api/notes/" + fubiniId + "/backlinks")).isEmpty();
  }

  private static String linkTarget(JsonNode note, String key) {
    for (JsonNode l : note.path("links")) {
      if (l.path("key").asText().equals(key)) {
        return l.has("noteId") ? l.path("noteId").asText() : null;
      }
    }
    throw new AssertionError("link " + key + " not found");
  }

  @Test
  void portugueseSearchIgnoresAccentsAndPrefersTitles() throws Exception {
    create(alice, "Revisão geral", "Ver a integração por partes no fim.", null);
    create(alice, "Integração por partes", "Regra: ∫u dv = uv − ∫v du.", anatomy);
    create(alice, "Outra", "Nada a ver.", null);

    JsonNode found = alice.fetch("/api/notes?q=integracao");
    // Título casa primeiro; o corpo vem depois.
    assertThat(titles(found)).containsExactly("Integração por partes", "Revisão geral");
    JsonNode body = found.path("items").get(1);
    String snippet = body.path("snippet").asText();
    JsonNode h = body.path("highlights").get(0);
    assertThat(
            snippet.substring(
                h.path("start").asInt(), h.path("start").asInt() + h.path("length").asInt()))
        .isEqualTo("integração");
    // Stemming do português: "partes" acha "parte".
    assertThat(titles(alice.fetch("/api/notes?q=parte"))).contains("Revisão geral");
    // Parte do título também acha (LIKE), e curingas são texto.
    assertThat(titles(alice.fetch("/api/notes?q=integ"))).containsExactly("Integração por partes");
    assertThat(alice.fetch("/api/notes?q={q}", "%").path("totalElements").asLong()).isZero();
    // Autocompletar de [[: começo do título primeiro.
    assertThat(alice.fetch("/api/notes/titles?q=revi").get(0).path("title").asText())
        .isEqualTo("Revisão geral");
  }

  @Test
  void validation() throws Exception {
    alice
        .post("/api/notes", Map.of("title", " "))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[?(@.field == 'title')]").exists());
    alice.post("/api/notes", Map.of("title", "x".repeat(201))).andExpect(status().isBadRequest());
    alice
        .post(
            "/api/notes", Map.of("title", "t", "subjectId", "00000000-0000-0000-0000-000000000000"))
        .andExpect(status().isNotFound());
    alice.get("/api/notes?size=500").andExpect(status().isBadRequest());
  }

  @Test
  void exportsOneNoteAsMarkdownWithASafeName() throws Exception {
    String id = create(alice, "../../Aula: 1/2", "Corpo #tag", anatomy).path("id").asText();
    MvcResult r = alice.get("/api/notes/" + id + "/export").andExpect(status().isOk()).andReturn();
    String disposition = r.getResponse().getHeader(HttpHeaders.CONTENT_DISPOSITION);
    assertThat(disposition).startsWith("attachment;").doesNotContain("/").doesNotContain("..");
    assertThat(r.getResponse().getContentType()).startsWith("text/markdown");
    String md = r.getResponse().getContentAsString(StandardCharsets.UTF_8);
    assertThat(md)
        .contains("title: \"../../Aula: 1/2\"")
        .contains("subject: \"Anatomia\"")
        .contains("tags: [\"tag\"]")
        .endsWith("Corpo #tag\n");
  }

  @Test
  void exportsAllNotesAsAZipByFolderWithSafeNames() throws Exception {
    create(alice, "Resumo", "a", anatomy);
    create(alice, "resumo", "b", anatomy);
    create(alice, "../segredo", "c", null);
    create(alice, "CON", "d", null);
    create(bob, "Do Bob", "não deve aparecer", null);

    MvcResult r = alice.get("/api/notes/export").andExpect(status().isOk()).andReturn();
    assertThat(r.getResponse().getContentType()).isEqualTo("application/zip");
    Map<String, String> entries = new LinkedHashMap<>();
    try (ZipInputStream zip =
        new ZipInputStream(new ByteArrayInputStream(r.getResponse().getContentAsByteArray()))) {
      ZipEntry e;
      while ((e = zip.getNextEntry()) != null) {
        entries.put(e.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
      }
    }
    assertThat(entries.keySet())
        .containsExactlyInAnyOrder(
            "Anatomia/Resumo.md",
            "Anatomia/resumo (2).md",
            "Sem matéria/segredo.md",
            "Sem matéria/_CON.md");
    entries.keySet().forEach(name -> assertThat(name).doesNotContain("..").doesNotStartWith("/"));
    assertThat(String.join("", entries.values())).doesNotContain("não deve aparecer");
  }

  @Test
  void otherUserCannotReachAnyNoteRoute() throws Exception {
    String id = create(alice, "Segredo da Alice", "texto [[Outra]]", anatomy).path("id").asText();
    String path = "/api/notes/" + id;
    Map<String, Object> body = new HashMap<>();
    body.put("title", "hack");
    body.put("version", 0);

    bob.get(path).andExpect(status().isNotFound());
    bob.put(path, body).andExpect(status().isNotFound());
    bob.delete(path).andExpect(status().isNotFound());
    bob.get(path + "/backlinks").andExpect(status().isNotFound());
    bob.get(path + "/export").andExpect(status().isNotFound());
    // Nem a matéria de Alice serve como pasta.
    bob.post("/api/notes", Map.of("title", "x", "subjectId", anatomy))
        .andExpect(status().isNotFound());

    assertThat(bob.fetch("/api/notes").path("totalElements").asLong()).isZero();
    assertThat(bob.fetch("/api/notes?q=segredo").path("totalElements").asLong()).isZero();
    assertThat(bob.fetch("/api/notes?subjectId=" + anatomy).path("totalElements").asLong())
        .isZero();
    assertThat(bob.fetch("/api/notes/titles?q=segredo")).isEmpty();
    assertThat(bob.fetch("/api/notes/tags")).isEmpty();
    assertThat(alice.fetch(path).path("title").asText()).isEqualTo("Segredo da Alice");
  }

  @Test
  void configShowsLimitsAndFlags() throws Exception {
    JsonNode config = alice.fetch("/api/notes/config");
    assertThat(config.path("maxBody").asInt()).isEqualTo(200_000);
    assertThat(config.path("maxNotesPerUser").asInt()).isEqualTo(2000);
    assertThat(config.path("attachmentsEnabled").asBoolean()).isFalse();
    // IA na nota (Fase 20) segue o AI_ENABLED: o flag dos cadernos vem ligado por padrão.
    assertThat(config.path("aiEnabled").asBoolean()).isTrue();
  }

  @Test
  void deletingTheSubjectKeepsTheNoteWithoutFolder() throws Exception {
    String id = create(alice, "Ossos", "texto", anatomy).path("id").asText();
    alice.delete("/api/subjects/" + anatomy).andExpect(status().isNoContent());
    JsonNode note = alice.fetch("/api/notes/" + id);
    assertThat(note.has("subjectId")).isFalse();
    Integer search =
        jdbc.queryForObject(
            "SELECT count(*) FROM notes WHERE id = ?::uuid AND search IS NOT NULL",
            Integer.class,
            id);
    assertThat(search).isEqualTo(1);
  }
}
