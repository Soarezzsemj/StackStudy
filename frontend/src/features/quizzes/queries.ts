import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { flashcardKeys } from '@/features/flashcards/queries';
import { quizApi, type QuizAttempt } from '@/lib/api/quiz';
import { quizzesApi, type CreateQuizBody } from '@/lib/api/quizzes';
import { useAuthStore } from '@/stores/authStore';

function useIsAuthenticated() {
  return useAuthStore((s) => s.status === 'authenticated');
}

export const quizzesKeys = {
  all: ['quizzes'] as const,
  list: ['quizzes', 'list'] as const,
  stats: (tz: string) => ['quizzes', 'stats', tz] as const,
  card: (id: string) => ['quizzes', 'card', id] as const,
  attempts: (id: string) => ['quizzes', 'attempts', id] as const,
  attempt: (id: string) => ['quizzes', 'attempt', id] as const,
};

export function useQuizzes() {
  return useQuery({
    queryKey: quizzesKeys.list,
    queryFn: () => quizzesApi.list(),
    enabled: useIsAuthenticated(),
  });
}

export function useQuizStats(tz: string) {
  return useQuery({
    queryKey: quizzesKeys.stats(tz),
    queryFn: () => quizzesApi.stats(tz),
    enabled: useIsAuthenticated(),
  });
}

export function useQuizCard(id: string | undefined) {
  return useQuery({
    queryKey: quizzesKeys.card(id ?? ''),
    queryFn: () => quizzesApi.get(id!),
    enabled: useIsAuthenticated() && !!id,
  });
}

export function useQuizAttemptsOf(id: string | undefined) {
  return useQuery({
    queryKey: quizzesKeys.attempts(id ?? ''),
    queryFn: () => quizzesApi.attempts(id!),
    enabled: useIsAuthenticated() && !!id,
  });
}

export function useQuizzesAttempt(id: string | undefined) {
  return useQuery({
    queryKey: quizzesKeys.attempt(id ?? ''),
    queryFn: () => quizzesApi.attempt(id!),
    enabled: useIsAuthenticated() && !!id,
    // A tentativa só muda pelas ações desta tela (o cache é atualizado na hora).
    staleTime: Infinity,
  });
}

/** Põe a tentativa devolvida pelo servidor no cache e refaz a lista e os números. */
export function useStoreAttempt() {
  const qc = useQueryClient();
  return (attempt: QuizAttempt) => {
    qc.setQueryData(quizzesKeys.attempt(attempt.id), attempt);
    void qc.invalidateQueries({ queryKey: quizzesKeys.list });
    void qc.invalidateQueries({ queryKey: ['quizzes', 'stats'] });
    if (attempt.quizId) {
      void qc.invalidateQueries({ queryKey: quizzesKeys.card(attempt.quizId) });
      void qc.invalidateQueries({ queryKey: quizzesKeys.attempts(attempt.quizId) });
    }
  };
}

export function useCreateQuiz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateQuizBody) => quizzesApi.create(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: quizzesKeys.all }),
  });
}

export function useStartAttempt() {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: (quizId: string) => quizzesApi.start(quizId),
    onSuccess: store,
  });
}

export function useReviewErrors() {
  const store = useStoreAttempt();
  return useMutation({ mutationFn: () => quizzesApi.reviewErrors(), onSuccess: store });
}

export function useAnswer(attemptId: string) {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: (v: { itemId: string; optionId: string; elapsedSeconds: number }) =>
      quizzesApi.answer(attemptId, v.itemId, v.optionId, v.elapsedSeconds),
    onSuccess: store,
  });
}

export function useFinishAttempt(attemptId: string) {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: (elapsedSeconds: number) => quizzesApi.finish(attemptId, elapsedSeconds),
    onSuccess: store,
  });
}

export function useFlagItem(attemptId: string) {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: (v: { itemId: string; flagged: boolean }) =>
      quizzesApi.flag(attemptId, v.itemId, v.flagged),
    onSuccess: store,
  });
}

export function useRetryWrong() {
  const store = useStoreAttempt();
  return useMutation({
    mutationFn: (attemptId: string) => quizzesApi.retry(attemptId),
    onSuccess: store,
  });
}

export function useFlashcardsFromErrors() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { attemptId: string; deckId: string }) =>
      quizzesApi.flashcardsFromErrors(v.attemptId, v.deckId),
    onSuccess: () => qc.invalidateQueries({ queryKey: flashcardKeys.all }),
  });
}

/** "Questão com erro": marca no cache sem recarregar a tentativa. */
export function useReportQuestion(attemptId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (questionId: string) => quizApi.report(questionId),
    onSuccess: (_, questionId) =>
      qc.setQueryData<QuizAttempt>(quizzesKeys.attempt(attemptId), (old) =>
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
