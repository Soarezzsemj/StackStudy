import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { aiKeys, useAiEnabled } from '@/features/ai/queries';
import { flashcardKeys } from '@/features/flashcards/queries';
import { materialApi, type GenerateParams } from '@/lib/api/material';
import { quizApi, type QuestionInput } from '@/lib/api/quiz';
import { quizKeys } from '@/features/quiz/queries';
import { notifyReadyIfAway } from '@/features/notifications/queries';

export const materialKeys = {
  config: ['ai', 'material', 'config'] as const,
};

/** Limites do plano (tamanho, páginas, custo). Só com a IA ligada para o usuário. */
export function useMaterialConfig() {
  const enabled = useAiEnabled();
  return useQuery({
    queryKey: materialKeys.config,
    queryFn: materialApi.config,
    enabled,
    staleTime: 10 * 60_000,
  });
}

/** Etapa A: lê o arquivo e devolve os tópicos (conta 1 geração; o medidor se atualiza). */
export function useAnalyzeMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, tz }: { file: File; tz: string }) => materialApi.analyze(file, tz),
    onSettled: () => qc.invalidateQueries({ queryKey: aiKeys.all }),
  });
}

/** Etapa B: gera os itens (sem nova cobrança; se falhar, a unidade volta). */
export function useGenerateMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, params }: { file: File; params: GenerateParams }) =>
      materialApi.generate(file, params),
    onSettled: () => qc.invalidateQueries({ queryKey: aiKeys.all }),
  });
}

export function useAddCardsToDeck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      deckId,
      cards,
    }: {
      deckId: string;
      cards: { front: string; back: string; topic: string }[];
    }) => materialApi.addCards(deckId, cards),
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: flashcardKeys.all });
      // Terminou com a pessoa em outra tela: avisa pelo sino (Fase 29).
      notifyReadyIfAway(qc, 'CARDS_READY', result.deckId, Math.max(1, result.created));
    },
  });
}

export function useSaveQuestions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      questions,
      materialName,
      subjectId,
    }: {
      questions: QuestionInput[];
      materialName?: string;
      subjectId?: string;
    }) => quizApi.saveQuestions(questions, materialName, subjectId),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: quizKeys.all });
      void qc.invalidateQueries({ queryKey: ['quizzes'] });
      const quizId = saved[0]?.quizId;
      if (quizId) notifyReadyIfAway(qc, 'QUIZ_READY', quizId, saved.length);
    },
  });
}
