import { api, apiDownload } from './client';
import type { Page } from './stack';

// Cadernos (Fase 17): notas em Markdown guardadas no banco.

export interface NoteSummary {
  id: string;
  subjectId?: string;
  title: string;
  tags: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  /** Só com busca: trecho do texto e as partes a destacar. */
  snippet?: string;
  highlights: { start: number; length: number }[];
}

export interface NoteLink {
  title: string;
  /** Título normalizado (sem acentos, minúsculas). */
  key: string;
  /** Ausente = a nota ainda não existe. */
  noteId?: string;
}

export interface Note {
  id: string;
  subjectId?: string;
  title: string;
  bodyMd: string;
  tags: string[];
  links: NoteLink[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface NoteRef {
  id: string;
  title: string;
  subjectId?: string;
}

export interface NoteInput {
  title: string;
  bodyMd: string;
  subjectId: string | null;
  /** Obrigatória ao salvar: versão carregada (velha = 409). */
  version?: number;
}

export interface NotesConfig {
  maxTitle: number;
  maxBody: number;
  maxNotesPerUser: number;
  maxTags: number;
  attachmentsEnabled: boolean;
  aiEnabled: boolean;
}

export interface NoteListQuery {
  q?: string;
  tag?: string;
  page?: number;
  size?: number;
}

function query(params: NoteListQuery): string {
  const p = new URLSearchParams();
  if (params.q?.trim()) p.set('q', params.q.trim().slice(0, 100));
  if (params.tag) p.set('tag', params.tag);
  p.set('page', String(params.page ?? 0));
  p.set('size', String(params.size ?? 200));
  return p.toString();
}

export const notesApi = {
  config: () => api.get<NotesConfig>('/notes/config'),
  list: (params: NoteListQuery, signal?: AbortSignal) =>
    api.get<Page<NoteSummary>>(`/notes?${query(params)}`, signal),
  titles: (q: string, signal?: AbortSignal) =>
    api.get<NoteRef[]>(`/notes/titles?q=${encodeURIComponent(q.slice(0, 200))}`, signal),
  get: (id: string) => api.get<Note>(`/notes/${id}`),
  create: (input: NoteInput) => api.post<Note>('/notes', input),
  update: (id: string, input: NoteInput) => api.put<Note>(`/notes/${id}`, input),
  remove: (id: string) => api.delete<void>(`/notes/${id}`),
  backlinks: (id: string) => api.get<NoteRef[]>(`/notes/${id}/backlinks`),
  exportOne: (id: string) => apiDownload(`/notes/${id}/export`),
  exportAll: () => apiDownload('/notes/export'),
};
