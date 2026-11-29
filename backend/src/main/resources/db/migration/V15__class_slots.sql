-- Fase 16 (Horários): grade de aulas da semana. Cada linha é uma aula que se repete toda semana
-- (dia + hora de parede, sem fuso) enquanto durar o semestre da matéria. O dono fica na própria
-- linha (como em tasks), para a grade e o "hoje" lerem tudo pelo índice do usuário.

CREATE TABLE class_slots (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id UUID        NOT NULL REFERENCES subjects (id) ON DELETE CASCADE,
    -- 1 = segunda ... 7 = domingo (ISO-8601, igual ao DayOfWeek do Java).
    weekday    SMALLINT    NOT NULL,
    start_time TIME        NOT NULL,
    end_time   TIME        NOT NULL,
    room       VARCHAR(40),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_class_slots_weekday CHECK (weekday BETWEEN 1 AND 7),
    CONSTRAINT ck_class_slots_order CHECK (end_time > start_time),
    CONSTRAINT ck_class_slots_window CHECK (start_time >= TIME '06:00' AND end_time <= TIME '23:59'),
    -- Sala é texto puro: sem marcação HTML.
    CONSTRAINT ck_class_slots_room CHECK (room IS NULL OR (room !~ '[<>]' AND char_length(room) <= 40))
);

CREATE INDEX idx_class_slots_user_day ON class_slots (user_id, weekday, start_time);
CREATE INDEX idx_class_slots_subject ON class_slots (subject_id);
