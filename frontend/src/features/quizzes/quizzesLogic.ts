import type { Difficulty } from '@/lib/api/material';
import type { QuizAttempt, QuizItem } from '@/lib/api/quiz';

/** Escolha feita em "Novo questionário › com IA"; a tela de Estudo com IA a lê (`state`). */
export interface QuizPreset {
  subjectId?: string;
  count: number;
  difficulty: Difficulty;
}

// Regras puras da área de Questionários (Fase 27). Testadas em quizzesLogic.test.ts.

export type ItemState = 'correct' | 'wrong' | 'pending';

/** Estado de uma questão no painel: acertou, errou ou ainda sem resposta. */
export function itemState(item: QuizItem): ItemState {
  if (!item.answered) return 'pending';
  return item.correct ? 'correct' : 'wrong';
}

export type ReviewVerdict = 'RIGHT' | 'WRONG' | 'BLANK';

/** Na revisão: ACERTOU, ERROU ou EM BRANCO. */
export function reviewVerdict(item: QuizItem): ReviewVerdict {
  if (!item.answered) return 'BLANK';
  return item.correct ? 'RIGHT' : 'WRONG';
}

/** Índice da primeira questão sem resposta (0 se todas foram respondidas). */
export function firstOpenIndex(attempt: QuizAttempt): number {
  const i = attempt.items.findIndex((item) => !item.answered);
  return i < 0 ? 0 : i;
}

/** Quantas questões ficaram sem resposta. */
export function blankCount(attempt: QuizAttempt): number {
  return attempt.items.filter((i) => !i.answered).length;
}

export function wrongCount(attempt: QuizAttempt): number {
  return attempt.items.filter((i) => i.answered && i.correct === false).length;
}

/**
 * Para onde vai "Próxima": a seguinte; depois da última, a primeira ainda sem resposta; sem
 * nenhuma, `null` (hora do resultado).
 */
export function nextIndex(attempt: QuizAttempt, current: number): number | null {
  if (current + 1 < attempt.items.length) return current + 1;
  const open = attempt.items.findIndex((i) => !i.answered);
  return open < 0 ? null : open;
}

/** Para onde vai "Pular": a próxima sem resposta depois desta (volta ao começo se preciso). */
export function skipIndex(attempt: QuizAttempt, current: number): number {
  const n = attempt.items.length;
  for (let step = 1; step < n; step++) {
    const i = (current + step) % n;
    if (!attempt.items[i]?.answered) return i;
  }
  return current;
}

/** Tecla → índice da alternativa: A–D ou 1–4; qualquer outra, -1. */
export function optionIndexFromKey(key: string): number {
  const k = key.toLowerCase();
  if (k.length !== 1) return -1;
  const letter = 'abcd'.indexOf(k);
  if (letter >= 0) return letter;
  const digit = '1234'.indexOf(k);
  return digit;
}

/** "m:ss" (ou "h:mm:ss" a partir de uma hora). */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

/** Diferença (pontos percentuais) para a tentativa anterior; `null` sem comparação. */
export function deltaFromPrevious(attempt: QuizAttempt): number | null {
  if (attempt.scorePercent === undefined || attempt.previousScorePercent === undefined) return null;
  return attempt.scorePercent - attempt.previousScorePercent;
}

/** Questão manual válida: enunciado, 4 alternativas distintas e uma marcada como correta. */
export interface DraftQuestion {
  key: string;
  statement: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
}

export function emptyDraft(key: string): DraftQuestion {
  return {
    key,
    statement: '',
    options: ['', '', '', ''],
    correctIndex: -1,
    explanation: '',
    topic: '',
  };
}

export type DraftProblem = 'statement' | 'options' | 'correct';

/** Problemas de uma questão (lista vazia = pode salvar). */
export function draftProblems(q: DraftQuestion): DraftProblem[] {
  const problems: DraftProblem[] = [];
  if (q.statement.trim() === '') problems.push('statement');
  const opts = q.options.map((o) => o.trim().toLowerCase());
  if (opts.some((o) => o === '') || new Set(opts).size !== opts.length) problems.push('options');
  if (q.correctIndex < 0 || q.correctIndex > 3) problems.push('correct');
  return problems;
}

/** Move um item da lista uma posição (para cima ou para baixo), sem sair dos limites. */
export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item as T);
  return next;
}
