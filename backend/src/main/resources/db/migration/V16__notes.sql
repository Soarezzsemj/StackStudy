-- Fase 17 (Cadernos): notas em Markdown, guardadas NO BANCO (o disco do Render free é apagado a
-- cada deploy). "Pastas" são as matérias do usuário (mais "sem matéria"); sem pastas aninhadas.

CREATE TABLE notes (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Apagar a matéria deixa a nota solta (como os decks), em vez de perder o texto.
    subject_id UUID         REFERENCES subjects (id) ON DELETE SET NULL,
    title      VARCHAR(200) NOT NULL,
    -- Título normalizado (minúsculas, sem acentos, espaços simples): links [[...]] e busca.
    title_key  TEXT         NOT NULL,
    body_md    TEXT         NOT NULL DEFAULT '',
    -- Busca em português. Preenchido pela aplicação com o texto já sem acentos (o unaccent do
    -- Postgres não é IMMUTABLE e exigiria extensão); título com peso A, corpo com peso B.
    search     TSVECTOR,
    -- Bloqueio otimista: salvar com versão velha = 409.
    version    BIGINT       NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_notes_title CHECK (char_length(title) BETWEEN 1 AND 200)
);

CREATE INDEX idx_notes_user_subject ON notes (user_id, subject_id);
CREATE INDEX idx_notes_user_title_key ON notes (user_id, title_key);
CREATE INDEX idx_notes_search ON notes USING GIN (search);

-- #tags extraídas do texto ao salvar (minúsculas).
CREATE TABLE note_tags (
    note_id UUID        NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
    tag     VARCHAR(50) NOT NULL,
    PRIMARY KEY (note_id, tag)
);
CREATE INDEX idx_note_tags_tag ON note_tags (tag);

-- Links [[Título]] extraídos do texto. to_title é o título normalizado; to_note_id é a nota do
-- mesmo usuário com esse título (null enquanto ela não existir).
CREATE TABLE note_links (
    from_note_id UUID NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
    to_title     TEXT NOT NULL,
    to_note_id   UUID REFERENCES notes (id) ON DELETE SET NULL,
    PRIMARY KEY (from_note_id, to_title)
);
CREATE INDEX idx_note_links_to_note ON note_links (to_note_id);
CREATE INDEX idx_note_links_to_title ON note_links (to_title);
