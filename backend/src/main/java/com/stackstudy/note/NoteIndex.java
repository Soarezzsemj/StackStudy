package com.stackstudy.note;

import com.stackstudy.note.dto.NoteDtos.NoteRef;
import com.stackstudy.note.dto.NoteDtos.TagCount;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * SQL dos cadernos que o JPA não cobre bem: tags, links, vetor de busca, lista com filtros e
 * ranqueamento, e a leitura em fluxo do .zip. Toda consulta filtra por {@code user_id}; quem chama
 * já conferiu o dono da nota quando passa um id.
 */
@Component
class NoteIndex {

  private final NamedParameterJdbcTemplate jdbc;

  NoteIndex(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  // ---------------------------------------------------------------------------
  // Dados derivados do texto (gravados a cada escrita)
  // ---------------------------------------------------------------------------

  void updateSearch(UUID noteId, String title, String body) {
    jdbc.update(
        """
        UPDATE notes SET search =
            setweight(to_tsvector('portuguese', :title), 'A')
            || setweight(to_tsvector('portuguese', :body), 'B')
        WHERE id = :id
        """,
        new MapSqlParameterSource()
            .addValue("id", noteId)
            .addValue("title", NoteText.key(title))
            .addValue("body", NoteText.foldAligned(body)));
  }

  void replaceTags(UUID noteId, Collection<String> tags) {
    jdbc.update("DELETE FROM note_tags WHERE note_id = :id", Map.of("id", noteId));
    if (tags.isEmpty()) {
      return;
    }
    jdbc.batchUpdate(
        "INSERT INTO note_tags (note_id, tag) VALUES (:id, :tag)",
        tags.stream()
            .map(t -> new MapSqlParameterSource().addValue("id", noteId).addValue("tag", t))
            .toArray(MapSqlParameterSource[]::new));
  }

  /** Troca os links da nota; cada um já aponta para a nota (do mesmo usuário) com aquele título. */
  void replaceLinks(UUID userId, UUID noteId, Collection<String> keys) {
    jdbc.update("DELETE FROM note_links WHERE from_note_id = :id", Map.of("id", noteId));
    if (keys.isEmpty()) {
      return;
    }
    jdbc.batchUpdate(
        """
        INSERT INTO note_links (from_note_id, to_title, to_note_id)
        VALUES (:id, :key, (SELECT n.id FROM notes n WHERE n.user_id = :userId
                            AND n.title_key = :key ORDER BY n.created_at, n.id LIMIT 1))
        """,
        keys.stream()
            .map(
                k ->
                    new MapSqlParameterSource()
                        .addValue("id", noteId)
                        .addValue("key", k)
                        .addValue("userId", userId))
            .toArray(MapSqlParameterSource[]::new));
  }

  /**
   * Refaz o destino dos links do usuário que apontam para este título (nota criada, renomeada ou
   * apagada). Com títulos repetidos, vale a nota mais antiga.
   */
  void resolve(UUID userId, String key) {
    jdbc.update(
        """
        UPDATE note_links l SET to_note_id =
            (SELECT n.id FROM notes n WHERE n.user_id = :userId AND n.title_key = :key
             ORDER BY n.created_at, n.id LIMIT 1)
        FROM notes src
        WHERE src.id = l.from_note_id AND src.user_id = :userId AND l.to_title = :key
        """,
        new MapSqlParameterSource().addValue("userId", userId).addValue("key", key));
  }

  // ---------------------------------------------------------------------------
  // Leitura
  // ---------------------------------------------------------------------------

  /** Linha da lista; {@code body} só vem com busca (para o trecho), nunca vai para a resposta. */
  record Row(
      UUID id,
      UUID subjectId,
      String title,
      long version,
      Instant createdAt,
      Instant updatedAt,
      String body) {}

  record Filter(UUID userId, UUID subjectId, boolean withoutSubject, String tag, String query) {

    boolean searching() {
      return query != null && !query.isBlank();
    }
  }

  List<Row> page(Filter f, int page, int size) {
    MapSqlParameterSource p = params(f).addValue("limit", size).addValue("offset", page * size);
    String select =
        "SELECT n.id, n.subject_id, n.title, n.version, n.created_at, n.updated_at"
            + (f.searching() ? ", n.body_md" : "")
            + from(f)
            + (f.searching()
                ? " ORDER BY (n.title_key LIKE :like ESCAPE '\\') DESC,"
                    + " ts_rank(n.search, q) DESC, n.updated_at DESC, n.id"
                : " ORDER BY n.title_key, n.id")
            + " LIMIT :limit OFFSET :offset";
    return jdbc.query(
        select,
        p,
        (rs, i) ->
            new Row(
                rs.getObject("id", UUID.class),
                rs.getObject("subject_id", UUID.class),
                rs.getString("title"),
                rs.getLong("version"),
                instant(rs, "created_at"),
                instant(rs, "updated_at"),
                f.searching() ? rs.getString("body_md") : null));
  }

  long count(Filter f) {
    Long n = jdbc.queryForObject("SELECT count(*)" + from(f), params(f), Long.class);
    return n == null ? 0 : n;
  }

  private static String from(Filter f) {
    StringBuilder sql = new StringBuilder(" FROM notes n");
    if (f.searching()) {
      sql.append(", plainto_tsquery('portuguese', :query) q");
    }
    sql.append(" WHERE n.user_id = :userId");
    if (f.subjectId() != null) {
      sql.append(" AND n.subject_id = :subjectId");
    } else if (f.withoutSubject()) {
      sql.append(" AND n.subject_id IS NULL");
    }
    if (f.tag() != null && !f.tag().isBlank()) {
      sql.append(" AND EXISTS (SELECT 1 FROM note_tags t WHERE t.note_id = n.id AND t.tag = :tag)");
    }
    if (f.searching()) {
      sql.append(" AND (n.search @@ q OR n.title_key LIKE :like ESCAPE '\\')");
    }
    return sql.toString();
  }

  private static MapSqlParameterSource params(Filter f) {
    MapSqlParameterSource p = new MapSqlParameterSource().addValue("userId", f.userId());
    if (f.subjectId() != null) {
      p.addValue("subjectId", f.subjectId());
    }
    if (f.tag() != null && !f.tag().isBlank()) {
      p.addValue("tag", f.tag().strip().toLowerCase(java.util.Locale.ROOT));
    }
    if (f.searching()) {
      String q = NoteText.key(f.query());
      p.addValue("query", q).addValue("like", "%" + escapeLike(q) + "%");
    }
    return p;
  }

  Map<UUID, List<String>> tagsOf(Collection<UUID> noteIds) {
    Map<UUID, List<String>> out = new HashMap<>();
    if (noteIds.isEmpty()) {
      return out;
    }
    jdbc.query(
        "SELECT note_id, tag FROM note_tags WHERE note_id IN (:ids) ORDER BY tag",
        Map.of("ids", noteIds),
        (RowCallbackHandler)
            rs ->
                out.computeIfAbsent(rs.getObject("note_id", UUID.class), k -> new ArrayList<>())
                    .add(rs.getString("tag")));
    return out;
  }

  /** Links gravados da nota: título normalizado → nota de destino (ou null). */
  Map<String, UUID> linksOf(UUID noteId) {
    Map<String, UUID> out = new LinkedHashMap<>();
    jdbc.query(
        "SELECT to_title, to_note_id FROM note_links WHERE from_note_id = :id",
        Map.of("id", noteId),
        (RowCallbackHandler)
            rs -> out.put(rs.getString("to_title"), rs.getObject("to_note_id", UUID.class)));
    return out;
  }

  /** Notas do usuário que apontam para esta. */
  List<NoteRef> backlinks(UUID userId, UUID noteId) {
    return jdbc.query(
        """
        SELECT src.id, src.title, src.subject_id FROM note_links l
        JOIN notes src ON src.id = l.from_note_id
        WHERE l.to_note_id = :id AND src.user_id = :userId AND src.id <> :id
        ORDER BY src.title_key, src.id
        """,
        new MapSqlParameterSource().addValue("id", noteId).addValue("userId", userId),
        (rs, i) -> ref(rs));
  }

  /** Títulos para o autocompletar de {@code [[}: começo do título primeiro. */
  List<NoteRef> titles(UUID userId, String query, int limit) {
    String q = NoteText.key(query == null ? "" : query);
    return jdbc.query(
        """
        SELECT n.id, n.title, n.subject_id FROM notes n
        WHERE n.user_id = :userId AND n.title_key LIKE :like ESCAPE '\\'
        ORDER BY (n.title_key LIKE :prefix ESCAPE '\\') DESC, n.title_key, n.id
        LIMIT :limit
        """,
        new MapSqlParameterSource()
            .addValue("userId", userId)
            .addValue("like", "%" + escapeLike(q) + "%")
            .addValue("prefix", escapeLike(q) + "%")
            .addValue("limit", limit),
        (rs, i) -> ref(rs));
  }

  List<TagCount> tagCounts(UUID userId) {
    return jdbc.query(
        """
        SELECT t.tag, count(*) AS total FROM note_tags t JOIN notes n ON n.id = t.note_id
        WHERE n.user_id = :userId GROUP BY t.tag ORDER BY total DESC, t.tag LIMIT 200
        """,
        Map.of("userId", userId),
        (rs, i) -> new TagCount(rs.getString("tag"), rs.getLong("total")));
  }

  /** Uma nota para exportar. */
  record ExportRow(
      UUID id,
      String title,
      String body,
      String subject,
      String tags,
      Instant createdAt,
      Instant updatedAt) {}

  /** Todas as notas do usuário, uma por vez (sem carregar tudo na memória). */
  void streamAll(UUID userId, Consumer<ExportRow> each) {
    // Modelo próprio com fetch size (o compartilhado não muda); mesma conexão da transação, o que
    // faz o driver do Postgres trazer de 20 em 20 linhas.
    JdbcTemplate streaming = new JdbcTemplate(jdbc.getJdbcTemplate().getDataSource());
    streaming.setFetchSize(20);
    new NamedParameterJdbcTemplate(streaming)
        .query(
            """
        SELECT n.id, n.title, n.body_md, n.created_at, n.updated_at, s.name AS subject,
               (SELECT string_agg(t.tag, ',' ORDER BY t.tag) FROM note_tags t
                WHERE t.note_id = n.id) AS tags
        FROM notes n LEFT JOIN subjects s ON s.id = n.subject_id
        WHERE n.user_id = :userId
        ORDER BY s.name NULLS LAST, n.title_key, n.created_at, n.id
        """,
            Map.of("userId", userId),
            (RowCallbackHandler)
                rs ->
                    each.accept(
                        new ExportRow(
                            rs.getObject("id", UUID.class),
                            rs.getString("title"),
                            rs.getString("body_md"),
                            rs.getString("subject"),
                            rs.getString("tags"),
                            instant(rs, "created_at"),
                            instant(rs, "updated_at"))));
  }

  private static NoteRef ref(ResultSet rs) throws SQLException {
    return new NoteRef(
        rs.getObject("id", UUID.class),
        rs.getString("title"),
        rs.getObject("subject_id", UUID.class));
  }

  private static Instant instant(ResultSet rs, String column) throws SQLException {
    OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
    return value == null ? null : value.toInstant();
  }

  /** Escapa os curingas do LIKE para buscar o texto literal. */
  static String escapeLike(String text) {
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
  }
}
