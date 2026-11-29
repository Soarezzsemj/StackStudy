import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { notesApi, type NoteInput, type NoteSummary } from '@/lib/api/notes';
import type { Page } from '@/lib/api/stack';
import { useAuthStore } from '@/stores/authStore';

export const notesKeys = {
  all: ['notes'] as const,
  config: ['notes', 'config'] as const,
  lists: ['notes', 'list'] as const,
  list: (q: string) => ['notes', 'list', q] as const,
  note: (id: string) => ['notes', 'note', id] as const,
  backlinks: (id: string) => ['notes', 'backlinks', id] as const,
  titles: (q: string) => ['notes', 'titles', q] as const,
};

function useIsAuthenticated() {
  return useAuthStore((s) => s.status === 'authenticated');
}

export function useNotesConfig() {
  return useQuery({
    queryKey: notesKeys.config,
    queryFn: () => notesApi.config(),
    enabled: useIsAuthenticated(),
    staleTime: Infinity,
  });
}

/** Lista de notas (sem o texto), de 200 em 200; com busca, trechos destacados. */
export function useNotesList(q: string) {
  return useInfiniteQuery({
    queryKey: notesKeys.list(q),
    queryFn: ({ pageParam, signal }) => notesApi.list({ q, page: pageParam, size: 200 }, signal),
    initialPageParam: 0,
    getNextPageParam: (last: Page<NoteSummary>) => (last.hasNext ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: useIsAuthenticated(),
  });
}

export function useNote(id: string | undefined) {
  return useQuery({
    queryKey: notesKeys.note(id ?? ''),
    queryFn: () => notesApi.get(id ?? ''),
    enabled: useIsAuthenticated() && !!id,
    // O editor é a fonte da verdade enquanto a nota está aberta: nada de recarregar sozinho
    // (o conflito entre abas é resolvido pela versão ao salvar).
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useBacklinks(id: string | undefined) {
  return useQuery({
    queryKey: notesKeys.backlinks(id ?? ''),
    queryFn: () => notesApi.backlinks(id ?? ''),
    enabled: useIsAuthenticated() && !!id,
  });
}

/** Títulos para o autocompletar de `[[` (null = fechado). */
export function useTitleSuggestions(q: string | null) {
  return useQuery({
    queryKey: notesKeys.titles(q ?? ''),
    queryFn: ({ signal }) => notesApi.titles(q ?? '', signal),
    enabled: useIsAuthenticated() && q !== null,
    placeholderData: keepPreviousData,
  });
}

export function useCreateNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NoteInput) => notesApi.create(input),
    onSuccess: (note) => {
      qc.setQueryData(notesKeys.note(note.id), note);
      // Lista, ligações e links de outras notas que apontavam para este título.
      return qc.invalidateQueries({
        queryKey: notesKeys.all,
        predicate: (q) => !(q.queryKey[1] === 'note' && q.queryKey[2] === note.id),
      });
    },
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notesApi.remove(id),
    onSuccess: (_void, id) => {
      qc.removeQueries({ queryKey: notesKeys.note(id) });
      return qc.invalidateQueries({ queryKey: notesKeys.all });
    },
  });
}
