import type {
  CardDraft,
  Difficulty,
  MaterialConfig,
  QuestionDraft,
  SourceKind,
} from '@/lib/api/material';
import type { QuestionInput } from '@/lib/api/quiz';

// Regras puras da tela "Estudo com IA" (Fase 19). Testadas em studyAiLogic.test.ts.

export type FileProblem = 'type' | 'size' | 'empty';

/** Extensão do nome (minúsculas, sem ponto). */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0
    ? ''
    : name
        .slice(dot + 1)
        .trim()
        .toLowerCase();
}

/**
 * Confere antes de enviar (o servidor confere de novo, inclusive o tipo pelo conteúdo): extensão
 * aceita e tamanho dentro do limite do plano.
 */
export function validateFile(
  file: { name: string; size: number },
  config: Pick<MaterialConfig, 'types' | 'maxBytes'>,
): FileProblem | null {
  const ext = extensionOf(file.name);
  const accepted = ext === 'ppsx' ? config.types.includes('pptx') : config.types.includes(ext);
  if (!accepted) return 'type';
  if (file.size <= 0) return 'empty';
  if (file.size > config.maxBytes) return 'size';
  return null;
}

/** Tamanho legível: "1,8 MB", "512 KB". */
export function formatBytes(bytes: number, language: string): string {
  const mb = bytes / (1024 * 1024);
  const fmt = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  if (mb >= 1) return `${fmt.format(mb)} MB`;
  return `${fmt.format(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

/** `accept` do campo de arquivo a partir dos tipos aceitos. */
export function acceptAttribute(types: string[]): string {
  return types.map((t) => `.${t}`).join(',');
}

export interface Selectable<T> {
  item: T;
  selected: boolean;
}

export function selectAll<T>(items: T[]): Selectable<T>[] {
  return items.map((item) => ({ item, selected: true }));
}

export function selectedItems<T>(list: Selectable<T>[]): T[] {
  return list.filter((s) => s.selected).map((s) => s.item);
}

/** O verso da carta leva a fonte numa linha própria (texto simples). */
export function backWithSource(back: string, sourceLine: string): string {
  return `${back.trim()}\n\n${sourceLine}`;
}

export function cardsToSave(cards: CardDraft[], sourceLine: (c: CardDraft) => string) {
  return cards.map((c) => ({
    front: c.front.trim(),
    back: backWithSource(c.back, sourceLine(c)),
    topic: c.topic,
  }));
}

export function questionsToSave(drafts: QuestionDraft[], sourceKind: SourceKind): QuestionInput[] {
  return drafts.map((q) => ({
    statement: q.statement.trim(),
    options: q.options.map((o) => o.trim()),
    correctIndex: q.correctIndex,
    explanation: q.explanation.trim(),
    topic: q.topic,
    sourceKind,
    sourceNumber: q.source,
    difficulty: q.difficulty,
  }));
}

/** Questão editada continua válida? (4 alternativas distintas e preenchidas, enunciado, explicação) */
export function questionIsValid(q: QuestionDraft): boolean {
  const options = q.options.map((o) => o.trim().toLowerCase());
  return (
    q.statement.trim().length > 0 &&
    q.explanation.trim().length > 0 &&
    options.length === 4 &&
    options.every((o) => o.length > 0) &&
    new Set(options).size === 4 &&
    q.correctIndex >= 0 &&
    q.correctIndex < 4
  );
}

export function cardIsValid(c: CardDraft): boolean {
  return c.front.trim().length > 0 && c.back.trim().length > 0;
}

export interface GenerateChoice {
  flashcards: boolean;
  flashcardCount: number;
  questions: boolean;
  questionCount: number;
  difficulty: Difficulty;
}

/** Pode gerar? Pelo menos um tipo com quantidade válida e pelo menos um tópico. */
export function canGenerate(
  choice: GenerateChoice,
  topics: string[],
  limits: Pick<MaterialConfig, 'maxFlashcards' | 'maxQuestions'>,
): boolean {
  const cardsOk =
    !choice.flashcards ||
    (choice.flashcardCount >= 1 && choice.flashcardCount <= limits.maxFlashcards);
  const questionsOk =
    !choice.questions || (choice.questionCount >= 1 && choice.questionCount <= limits.maxQuestions);
  return (choice.flashcards || choice.questions) && cardsOk && questionsOk && topics.length > 0;
}

/** Limita um número digitado à faixa permitida (vazio ou inválido = mínimo). */
export function clampCount(value: string, max: number): number {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, max);
}
