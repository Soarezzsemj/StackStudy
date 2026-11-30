import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { notesApi, type Note } from '@/lib/api/notes';
import { notesKeys } from './queries';

/** Pausa na digitação antes de salvar. */
export const AUTOSAVE_MS = 1500;

export interface NoteDraft {
  title: string;
  bodyMd: string;
  subjectId: string | null;
}

/**
 * saved: igual ao servidor · dirty: mudou, vai salvar · saving: enviando · untitled: sem título
 * (não salva) · error: falhou (tenta de novo na próxima mudança) · conflict: outra aba salvou antes
 * (409), nada é enviado até a pessoa escolher.
 */
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'untitled' | 'error' | 'conflict';

function draftOf(note: Note): NoteDraft {
  return { title: note.title, bodyMd: note.bodyMd, subjectId: note.subjectId ?? null };
}

function same(a: NoteDraft, b: NoteDraft) {
  return a.title === b.title && a.bodyMd === b.bodyMd && a.subjectId === b.subjectId;
}

/**
 * Autosave da nota aberta: espera {@link AUTOSAVE_MS} sem digitar e salva com a `version` que
 * tem. Um envio por vez; o que mudar durante o envio sai no seguinte. Se o servidor responder 409
 * (a mesma nota foi salva em outra aba), para e deixa a pessoa escolher: recarregar a versão do
 * servidor ou manter a sua (o texto vai também para a área de transferência). Avisa ao fechar a
 * aba com alteração não salva.
 */
export function useNoteAutosave(note: Note, delayMs = AUTOSAVE_MS) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<NoteDraft>(() => draftOf(note));
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const latest = useRef(draft);
  const saved = useRef(draft);
  const version = useRef(note.version);
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const conflicted = useRef(false);

  const save = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current);
    if (conflicted.current) return;
    if (inFlight.current) {
      // Espera o envio atual; o que mudou nesse meio-tempo sai logo depois.
      await inFlight.current;
      return save();
    }
    const snapshot = latest.current;
    if (same(snapshot, saved.current)) {
      setStatus('saved');
      return;
    }
    if (!snapshot.title.trim()) {
      setStatus('untitled');
      return;
    }
    setStatus('saving');
    const run = (async () => {
      try {
        const result = await notesApi.update(note.id, { ...snapshot, version: version.current });
        const before = saved.current;
        version.current = result.version;
        saved.current = snapshot;
        qc.setQueryData(notesKeys.note(note.id), result);
        setSavedAt(Date.now());
        setError(null);
        // Título, pasta ou tags mudaram: a lista e os links de outras notas também.
        const tagsChanged =
          result.tags.join(',') !==
          (qc.getQueryData<Note>(notesKeys.note(note.id))?.tags ?? []).join(',');
        if (
          before.title !== snapshot.title ||
          before.subjectId !== snapshot.subjectId ||
          tagsChanged
        ) {
          void qc.invalidateQueries({ queryKey: notesKeys.lists });
        }
        void qc.invalidateQueries({ queryKey: notesKeys.backlinks(note.id) });
        setStatus(same(latest.current, snapshot) ? 'saved' : 'dirty');
      } catch (err) {
        if (err instanceof ApiError && err.code === 'NOTE_VERSION_CONFLICT') {
          conflicted.current = true;
          setStatus('conflict');
        } else {
          setError(err);
          setStatus('error');
        }
      }
    })();
    inFlight.current = run;
    await run;
    inFlight.current = null;
    if (!conflicted.current && !same(latest.current, saved.current)) {
      timer.current = window.setTimeout(() => void save(), delayMs);
    }
  }, [note.id, qc, delayMs]);

  const change = useCallback(
    (patch: Partial<NoteDraft>) => {
      latest.current = { ...latest.current, ...patch };
      setDraft(latest.current);
      if (conflicted.current) return;
      setStatus('dirty');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), delayMs);
    },
    [save, delayMs],
  );

  /** Conflito: descarta o que está na tela e carrega a versão do servidor. */
  const reload = useCallback(async () => {
    const fresh = await notesApi.get(note.id);
    version.current = fresh.version;
    latest.current = saved.current = draftOf(fresh);
    conflicted.current = false;
    qc.setQueryData(notesKeys.note(note.id), fresh);
    setDraft(latest.current);
    setStatus('saved');
  }, [note.id, qc]);

  /** Conflito: guarda o texto na área de transferência e grava a versão da tela por cima. */
  const keepMine = useCallback(async () => {
    try {
      await navigator.clipboard?.writeText(latest.current.bodyMd);
    } catch {
      // Sem permissão para a área de transferência: segue, o texto continua na tela.
    }
    const fresh = await notesApi.get(note.id);
    version.current = fresh.version;
    saved.current = draftOf(fresh);
    conflicted.current = false;
    await save();
  }, [note.id, save]);

  const unsaved = status !== 'saved';
  useEffect(() => {
    if (!unsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [unsaved]);

  // Trocar de nota ou de tela: salva na hora o que estava pendente.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (
        !conflicted.current &&
        !same(latest.current, saved.current) &&
        latest.current.title.trim()
      ) {
        void notesApi
          .update(note.id, { ...latest.current, version: version.current })
          .then(() => qc.invalidateQueries({ queryKey: notesKeys.all }))
          .catch(() => undefined);
      }
    },
    [note.id, qc],
  );

  // IA na nota (Fase 20): o servidor lê o texto salvo, então a tela salva e manda esta versão.
  const savedVersion = useCallback(
    () => (conflicted.current || !same(latest.current, saved.current) ? null : version.current),
    [],
  );

  return { draft, change, status, savedAt, error, flush: save, reload, keepMine, savedVersion };
}
