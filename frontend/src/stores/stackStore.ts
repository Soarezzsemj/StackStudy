import { create } from 'zustand';
import { DEFAULT_FILTERS, type StatusFilter, type TaskFilters } from '@/features/stack/filters';
import type { Task, TaskStatus } from '@/lib/api/stack';

/** Qual diálogo do The Stack está aberto. Ids apontam para dados do TanStack Query. */
export type StackDialog =
  // title: sugestão ao criar (ex.: tópico atual de um roadmap). status: coluna do quadro.
  // task: cópia da tarefa clicada, para o diálogo não sumir enquanto o filtro recarrega a lista.
  | { kind: 'task'; taskId?: string; title?: string; status?: TaskStatus; task?: Task }
  | { kind: 'subject'; subjectId?: string }
  | { kind: 'semesters' }
  | { kind: 'semesterForm'; semesterId?: string };

interface StackState {
  filters: TaskFilters;
  /** Status no quadro: quais colunas aparecem (padrão: todas). A lista usa `filters.status`. */
  boardStatus: StatusFilter;
  selectedTaskId: string | null;
  dialog: StackDialog | null;
  setFilters: (patch: Partial<TaskFilters>) => void;
  resetFilters: () => void;
  setBoardStatus: (status: StatusFilter) => void;
  select: (id: string | null) => void;
  openDialog: (dialog: StackDialog) => void;
  closeDialog: () => void;
}

/** Estado de UI do The Stack (filtros, seleção, diálogos). Dados do servidor ficam no Query. */
export const useStackStore = create<StackState>((set) => ({
  filters: DEFAULT_FILTERS,
  boardStatus: 'all',
  selectedTaskId: null,
  dialog: null,
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  resetFilters: () => set({ filters: DEFAULT_FILTERS, boardStatus: 'all' }),
  setBoardStatus: (boardStatus) => set({ boardStatus }),
  select: (selectedTaskId) => set({ selectedTaskId }),
  openDialog: (dialog) => set({ dialog }),
  closeDialog: () => set({ dialog: null }),
}));
