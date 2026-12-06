import { api } from './client';
import type { QuizAttempt, QuizAttemptSummary } from './quiz';

// Questionários como área própria (Fase 27). Só pedem login: o questionário escrito à mão não usa IA.

export type QuizOrigin = 'AI' | 'MANUAL';

export interface LastAttempt {
  id: string;
  finishedAt: string;
  total: number;
  correct: number;
  scorePercent: number;
}

export interface QuizCard {
  id: string;
  /** Ausente = sem título (a tela mostra o texto traduzido). */
  title?: string;
  subjectId?: string;
  subjectName?: string;
  subjectColor?: string;
  origin: QuizOrigin;
  questionCount: number;
  createdAt: string;
  lastAttempt?: LastAttempt;
  /** Tentativa em andamento (para retomar). */
  inProgressAttemptId?: string;
}

/** Números do topo da lista; sem respostas no mês, não há acerto médio. */
export interface QuizStats {
  answeredThisMonth: number;
  accuracyPercent?: number;
  toReview: number;
}

export interface ManualQuestion {
  statement: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  topic?: string;
}

export interface CreateQuizBody {
  title: string;
  subjectId?: string;
  questions: ManualQuestion[];
}

export const quizzesApi = {
  list: (subjectId?: string) =>
    api.get<QuizCard[]>(`/quizzes${subjectId ? `?subjectId=${subjectId}` : ''}`),
  stats: (tz: string) => api.get<QuizStats>(`/quizzes/stats?tz=${encodeURIComponent(tz)}`),
  create: (body: CreateQuizBody) => api.post<QuizCard>('/quizzes', body),
  get: (id: string) => api.get<QuizCard>(`/quizzes/${id}`),
  attempts: (id: string) => api.get<QuizAttemptSummary[]>(`/quizzes/${id}/attempts`),
  start: (id: string) => api.post<QuizAttempt>(`/quizzes/${id}/attempts`),
  reviewErrors: () => api.post<QuizAttempt>('/quizzes/review-errors'),
  attempt: (id: string) => api.get<QuizAttempt>(`/quizzes/attempts/${id}`),
  answer: (id: string, itemId: string, optionId: string, elapsedSeconds?: number) =>
    api.post<QuizAttempt>(`/quizzes/attempts/${id}/answers`, { itemId, optionId, elapsedSeconds }),
  finish: (id: string, elapsedSeconds?: number) =>
    api.post<QuizAttempt>(`/quizzes/attempts/${id}/finish`, { elapsedSeconds }),
  flag: (id: string, itemId: string, flagged: boolean) =>
    api.put<QuizAttempt>(`/quizzes/attempts/${id}/flag`, { itemId, flagged }),
  retry: (id: string) => api.post<QuizAttempt>(`/quizzes/attempts/${id}/retry`),
  flashcardsFromErrors: (id: string, deckId: string) =>
    api.post<{ deckId: string; created: number }>(`/quizzes/attempts/${id}/flashcards`, {
      deckId,
    }),
};
