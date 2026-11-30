import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAiEnabled } from '@/features/ai/queries';
import { flashcardKeys } from '@/features/flashcards/queries';
import { quizApi, type QuizAttempt } from '@/lib/api/quiz';

export const quizKeys = {
  all: ['ai', 'quiz'] as const,
  attempts: ['ai', 'quiz', 'attempts'] as const,
  attempt: (id: string) => ['ai', 'quiz', 'attempt', id] as const,
  weakTopics: ['ai', 'quiz', 'weak-topics'] as const,
};

export function useQuizAttempts() {
  const enabled = useAiEnabled();
  return useQuery({ queryKey: quizKeys.attempts, queryFn: () => quizApi.attempts(0), enabled });
}

export function useQuizAttempt(id: string | undefined) {
  const enabled = useAiEnabled();
  return useQuery({
    queryKey: quizKeys.attempt(id ?? ''),
    queryFn: () => quizApi.attempt(id!),
    enabled: enabled && !!id,
    // A tentativa só muda pelas respostas desta tela (o cache é atualizado na hora).
    staleTime: Infinity,
  });
}

/** Põe a tentativa devolvida pelo servidor no cache (resposta, refazer, início). */
function useStoreAttempt() {
  const qc = useQueryClient();
  return (attempt: QuizAttempt) => {
    qc.setQueryData(quizKeys.attempt(attempt.id), attempt);
    void qc.invalidateQueries({ queryKey: quizKeys.attempts });
  };
}

export function useStartQuiz() {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: (questionIds: string[]) => quizApi.start(questionIds),
    onSuccess: store,
  });
}

export function useAnswerQuestion(attemptId: string) {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: ({ itemId, optionId }: { itemId: string; optionId: string }) =>
      quizApi.answer(attemptId, itemId, optionId),
    onSuccess: store,
  });
}

export function useRetryWrong() {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: (attemptId: string) => quizApi.retry(attemptId),
    onSuccess: store,
  });
}

export function useFlashcardsFromErrors() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ attemptId, deckId }: { attemptId: string; deckId: string }) =>
      quizApi.flashcardsFromErrors(attemptId, deckId),
    onSuccess: () => qc.invalidateQueries({ queryKey: flashcardKeys.all }),
  });
}

/** "Questão com erro": marca no cache sem recarregar a tentativa. */
export function useReportQuestion(attemptId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (questionId: string) => quizApi.report(questionId),
    onSuccess: (_, questionId) =>
      qc.setQueryData<QuizAttempt>(quizKeys.attempt(attemptId), (old) =>
        old
          ? {
              ...old,
              items: old.items.map((i) =>
                i.questionId === questionId ? { ...i, reported: true } : i,
              ),
            }
          : old,
      ),
  });
}

/** Tópicos fracos (Fase 20): só com a IA ligada; 5 min de cache, sem refazer ao focar a aba. */
export function useWeakTopics() {
  const enabled = useAiEnabled();
  return useQuery({
    queryKey: quizKeys.weakTopics,
    queryFn: quizApi.weakTopics,
    enabled,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/** "Refazer questões deste tópico": nova tentativa com questões salvas (sem IA e sem cota). */
export function useRetryTopic() {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: ({ topic, subjectId }: { topic: string; subjectId?: string }) =>
      quizApi.retryTopic(topic, subjectId),
    onSuccess: store,
  });
}
