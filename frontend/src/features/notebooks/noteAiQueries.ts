import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { aiKeys, useAiEnabled } from '@/features/ai/queries';
import { noteAiApi, type NoteAiRequest } from '@/lib/api/noteAi';

export const noteAiKeys = {
  config: ['ai', 'notes', 'config'] as const,
};

/** Limite do plano e custos (só com a IA ligada para o usuário e nos cadernos). */
export function useNoteAiConfig(enabled: boolean) {
  const aiEnabled = useAiEnabled();
  return useQuery({
    queryKey: noteAiKeys.config,
    queryFn: noteAiApi.config,
    enabled: aiEnabled && enabled,
    staleTime: 10 * 60_000,
  });
}

type Vars = { noteId: string; body: NoteAiRequest; tz: string };

/** Cada ação usa a cota: o medidor se atualiza ao terminar (deu certo ou não). */
export function useNoteSummary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ noteId, body, tz }: Vars) => noteAiApi.summary(noteId, body, tz),
    onSettled: () => qc.invalidateQueries({ queryKey: aiKeys.all }),
  });
}

export function useNoteItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, noteId, body, tz }: Vars & { kind: 'flashcards' | 'quiz' }) =>
      kind === 'flashcards'
        ? noteAiApi.flashcards(noteId, body, tz)
        : noteAiApi.quiz(noteId, body, tz),
    onSettled: () => qc.invalidateQueries({ queryKey: aiKeys.all }),
  });
}
