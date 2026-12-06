import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAiEnabled } from '@/features/ai/queries';
import { useStoreAttempt } from '@/features/quizzes/queries';
import { quizApi } from '@/lib/api/quiz';

// Banco de questões da IA (Fases 19–20). As telas de questionário vivem em features/quizzes.

export const quizKeys = {
  all: ['ai', 'quiz'] as const,
  weakTopics: ['ai', 'quiz', 'weak-topics'] as const,
};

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
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ topic, subjectId }: { topic: string; subjectId?: string }) =>
      quizApi.retryTopic(topic, subjectId),
    onSuccess: (attempt) => {
      store(attempt);
      void qc.invalidateQueries({ queryKey: quizKeys.weakTopics });
    },
  });
}
