import { api } from './client';
import type { CardDraft, Difficulty, QuestionDraft, SourceKind, UsageAfter } from './material';

// IA nos cadernos (Fase 20). O pedido nunca leva o texto: o servidor lê a nota salva (por isso a
// tela salva antes) e recorta o trecho pelas posições. Nada aqui altera a nota.

export interface NoteAiConfig {
  /** Caracteres da nota (ou do trecho) que o plano permite enviar. */
  maxChars: number;
  summaryCost: number;
  flashcardsCost: number;
  quizCost: number;
  maxFlashcards: number;
  maxQuestions: number;
}

export interface NoteAiRequest {
  version: number;
  selectionStart?: number;
  selectionEnd?: number;
  count?: number;
  difficulty?: Difficulty;
}

export interface SectionRef {
  number: number;
  heading: string;
  excerpt: string;
}

export interface SummaryPoint {
  text: string;
  /** Números das seções de origem. */
  sources: number[];
}

/** Resumo PROPOSTO: nada foi gravado na nota. */
export interface NoteSummary {
  noteId: string;
  noteVersion: number;
  fromSelection: boolean;
  points: SummaryPoint[];
  sections: SectionRef[];
  discarded: number;
  usage: UsageAfter;
}

/** Flashcards ou questões da nota, no formato da Fase 19 (mesma revisão e salvamento). */
export interface NoteItems {
  noteId: string;
  subjectId?: string;
  sourceKind: SourceKind;
  fileName: string;
  topics: string[];
  flashcards: CardDraft[];
  questions: QuestionDraft[];
  discardedFlashcards: number;
  discardedQuestions: number;
  sections: SectionRef[];
  usage: UsageAfter;
}

const q = (tz: string) => `?tz=${encodeURIComponent(tz)}`;

export const noteAiApi = {
  config: () => api.get<NoteAiConfig>('/ai/notes/config'),
  summary: (noteId: string, body: NoteAiRequest, tz: string) =>
    api.post<NoteSummary>(`/ai/notes/${noteId}/summary${q(tz)}`, body),
  flashcards: (noteId: string, body: NoteAiRequest, tz: string) =>
    api.post<NoteItems>(`/ai/notes/${noteId}/flashcards${q(tz)}`, body),
  quiz: (noteId: string, body: NoteAiRequest, tz: string) =>
    api.post<NoteItems>(`/ai/notes/${noteId}/quiz${q(tz)}`, body),
};
