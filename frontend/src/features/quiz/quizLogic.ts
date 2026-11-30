import type { QuizAttempt, QuizItem, TopicScore } from '@/lib/api/quiz';

// Regras puras do questionário (Fase 19). Testadas em features/studyai/studyAiLogic.test.ts.

/** Próxima questão sem resposta (uma por vez, na ordem da tentativa). */
export function currentItem(attempt: QuizAttempt): QuizItem | undefined {
  return attempt.items.find((i) => !i.answered);
}

export function isFinished(attempt: QuizAttempt): boolean {
  return attempt.answered >= attempt.total;
}

export function wrongItems(attempt: QuizAttempt): QuizItem[] {
  return attempt.items.filter((i) => i.answered && i.correct === false);
}

/** Percentual inteiro (meio para cima), como o servidor. */
export function percent(part: number, total: number): number {
  return total <= 0 ? 0 : Math.round((part * 100) / total);
}

/** Tópicos do pior para o melhor (o que mais precisa de estudo primeiro). */
export function topicsByAccuracy(topics: TopicScore[]): (TopicScore & { percent: number })[] {
  return topics
    .map((t) => ({ ...t, percent: percent(t.correct, t.answered) }))
    .sort(
      (a, b) => a.percent - b.percent || b.answered - a.answered || a.topic.localeCompare(b.topic),
    );
}

/** Texto da alternativa pelo id (a correção usa o id, nunca a posição). */
export function optionText(item: QuizItem, optionId: string | undefined): string {
  return item.options.find((o) => o.id === optionId)?.text ?? '';
}
