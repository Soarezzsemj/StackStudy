import { api } from './client';
import type { Difficulty, SourceKind } from './material';
import type { Page } from './stack';

// Banco de questões e questionário (Fase 19). Nenhuma rota daqui usa a cota de IA.

export interface QuestionInput {
  statement: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  sourceKind: SourceKind;
  sourceNumber: number;
  difficulty: Difficulty;
}

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizSource {
  kind: SourceKind;
  number: number;
  materialName?: string;
}

export interface SavedQuestion {
  id: string;
  subjectId?: string;
  statement: string;
  options: QuizOption[];
  correctOptionId: string;
  explanation: string;
  topic: string;
  difficulty: Difficulty;
  /** Ausente na questão escrita à mão. */
  source?: QuizSource;
  createdAt: string;
  quizId: string;
}

/** Item da tentativa: gabarito, explicação e fonte só depois da resposta. */
export interface QuizItem {
  id: string;
  position: number;
  questionId: string;
  statement: string;
  topic: string;
  difficulty: Difficulty;
  /** Na ordem sorteada pelo servidor. */
  options: QuizOption[];
  answered: boolean;
  chosenOptionId?: string;
  correct?: boolean;
  correctOptionId?: string;
  explanation?: string;
  source?: QuizSource;
  reported: boolean;
  /** "Marcar para revisar". */
  flagged: boolean;
}

export interface TopicScore {
  topic: string;
  answered: number;
  correct: number;
}

export interface QuizAttempt {
  id: string;
  retryOf?: string;
  createdAt: string;
  finishedAt?: string;
  total: number;
  answered: number;
  correct: number;
  scorePercent?: number;
  items: QuizItem[];
  byTopic: TopicScore[];
  quizId?: string;
  quizTitle?: string;
  /** Tempo gasto respondendo (soma entre retomadas). */
  elapsedSeconds: number;
  /** Nota (%) da tentativa completa anterior do mesmo questionário. */
  previousScorePercent?: number;
}

export type QuizAttemptSummary = Omit<
  QuizAttempt,
  'items' | 'byTopic' | 'quizId' | 'quizTitle' | 'elapsedSeconds' | 'previousScorePercent'
>;

export interface TopicStat {
  topic: string;
  answers: number;
  correct: number;
  accuracyPercent: number;
}

export const quizApi = {
  saveQuestions: (questions: QuestionInput[], materialName?: string, subjectId?: string) =>
    api.post<SavedQuestion[]>('/ai/quiz/questions', { questions, materialName, subjectId }),
  report: (questionId: string) => api.post<void>(`/ai/quiz/questions/${questionId}/report`),
  start: (questionIds: string[]) => api.post<QuizAttempt>('/ai/quiz/attempts', { questionIds }),
  attempts: (page = 0) => api.get<Page<QuizAttemptSummary>>(`/ai/quiz/attempts?page=${page}`),
  attempt: (id: string) => api.get<QuizAttempt>(`/ai/quiz/attempts/${id}`),
  answer: (id: string, itemId: string, optionId: string) =>
    api.post<QuizAttempt>(`/ai/quiz/attempts/${id}/answers`, { itemId, optionId }),
  retry: (id: string) => api.post<QuizAttempt>(`/ai/quiz/attempts/${id}/retry`),
  flashcardsFromErrors: (id: string, deckId: string) =>
    api.post<{ deckId: string; created: number }>(`/ai/quiz/attempts/${id}/flashcards`, {
      deckId,
    }),
  topics: () => api.get<TopicStat[]>('/ai/quiz/topics'),
  /** Tópicos fracos (Fase 20): menor acerto, com amostra mínima. */
  weakTopics: () => api.get<WeakTopicsResult>('/ai/quiz/weak-topics'),
  /** Refazer as questões de um tópico (sem IA e sem cota). */
  retryTopic: (topic: string, subjectId?: string) =>
    api.post<QuizAttempt>('/ai/quiz/topics/retry', { topic, subjectId }),
};

export interface WeakTopic {
  subjectId?: string;
  subjectName?: string;
  subjectColor?: string;
  topic: string;
  answers: number;
  correct: number;
  accuracyPercent: number;
  /** Questões salvas do tópico (para refazer). */
  questionCount: number;
  /** Tag das cartas do tópico e quantas existem; `deckId` = o deck com mais delas. */
  tag: string;
  cardCount: number;
  deckId?: string;
}

export interface WeakTopicsResult {
  minAnswers: number;
  /** Já respondeu alguma questão (muda a mensagem do estado vazio). */
  hasAnswers: boolean;
  items: WeakTopic[];
}
