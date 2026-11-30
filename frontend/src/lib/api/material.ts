import { api, apiUpload } from './client';

// IA no material (Fase 19). O arquivo vai como corpo cru; nada do material fica guardado no
// servidor. Duas etapas = 1 geração: `analyze` (tópicos, cobra) e `generate` (mesmo arquivo +
// ticket, sem cobrar de novo; se falhar, a unidade volta).

export type MaterialKind = 'PDF' | 'PPTX' | 'DOCX';
// SECTION = seção de uma nota do caderno (Fase 20).
export type SourceKind = 'PAGE' | 'SLIDE' | 'SECTION';
export type Difficulty = 'BASIC' | 'MEDIUM' | 'HARD';
export const DIFFICULTIES: Difficulty[] = ['BASIC', 'MEDIUM', 'HARD'];

export interface MaterialConfig {
  maxBytes: number;
  maxPages: number;
  /** Extensões aceitas (sem ponto). */
  types: string[];
  /** Sempre "none": nem o arquivo nem o texto ficam guardados. */
  retention: string;
  /** Unidades que uma geração (as duas etapas) usa. */
  cost: number;
  maxFlashcards: number;
  maxQuestions: number;
}

export interface UsageAfter {
  used: number;
  limit: number;
  remaining: number;
  renewsAt: string;
}

export interface AnalyzeResult {
  ticket: string;
  fileName: string;
  kind: MaterialKind;
  sourceKind: SourceKind;
  pageCount: number;
  /** O texto passou do limite do plano e só foi lido até aqui. */
  truncatedAfter?: number;
  topics: string[];
  expiresInSeconds: number;
  usage: UsageAfter;
}

export interface CardDraft {
  front: string;
  back: string;
  topic: string;
  /** Página ou slide de origem. */
  source: number;
}

export interface QuestionDraft {
  statement: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  source: number;
  difficulty: Difficulty;
}

export interface GenerateResult {
  /** Ausente quando os itens vêm de uma nota (Fase 20). */
  kind?: MaterialKind;
  sourceKind: SourceKind;
  fileName: string;
  flashcards: CardDraft[];
  questions: QuestionDraft[];
  discardedFlashcards: number;
  discardedQuestions: number;
  usage: UsageAfter;
}

export interface GenerateParams {
  ticket: string;
  topics: string[];
  flashcards: number;
  questions: number;
  difficulty: Difficulty;
  tz: string;
}

export function generateQuery(p: GenerateParams): string {
  const q = new URLSearchParams({
    ticket: p.ticket,
    flashcards: String(p.flashcards),
    questions: String(p.questions),
    difficulty: p.difficulty,
    tz: p.tz,
  });
  for (const topic of p.topics) q.append('topics', topic);
  return q.toString();
}

export const materialApi = {
  config: () => api.get<MaterialConfig>('/ai/material/config'),
  analyze: (file: File, tz: string) =>
    apiUpload<AnalyzeResult>(`/ai/material/analyze?tz=${encodeURIComponent(tz)}`, file, file.name),
  generate: (file: File, params: GenerateParams) =>
    apiUpload<GenerateResult>(`/ai/material/generate?${generateQuery(params)}`, file, file.name),
  addCards: (deckId: string, cards: { front: string; back: string; topic: string }[]) =>
    api.post<{ deckId: string; created: number }>('/ai/material/cards', { deckId, cards }),
};
