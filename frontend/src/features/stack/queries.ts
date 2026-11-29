import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import {
  stackApi,
  type Page,
  type SemesterInput,
  type SubjectInput,
  type Task,
  type TaskInput,
  type TaskMoveInput,
  type TaskStatus,
} from '@/lib/api/stack';
import { gradeKeys } from '@/features/grades/queries';
import { invalidateSchedule } from '@/features/schedule/queries';
import { useAuthStore } from '@/stores/authStore';
import { boardPageSize, insertIntoPages, movedTask, removeFromPages } from './board';
import { buildTaskQuery, type TaskFilters } from './filters';

/** Filtros do quadro: os da lista menos o status (cada coluna é um status). */
export type BoardFilters = Omit<TaskFilters, 'status'>;

export const stackKeys = {
  semesters: ['semesters'] as const,
  allSubjects: ['subjects'] as const,
  tasks: (filters: TaskFilters) => ['tasks', filters] as const,
  allTasks: ['tasks'] as const,
  // Dentro de "tasks": o que invalida a lista invalida o quadro também.
  board: ['tasks', 'board'] as const,
  boardColumn: (status: TaskStatus, filters: BoardFilters) =>
    ['tasks', 'board', status, filters] as const,
};

function useIsAuthenticated() {
  return useAuthStore((s) => s.status === 'authenticated');
}

export function useSemesters() {
  return useQuery({
    queryKey: stackKeys.semesters,
    queryFn: () => stackApi.semesters(),
    enabled: useIsAuthenticated(),
  });
}

/** Semestre atual (ou undefined se ainda não houver). */
export function useCurrentSemester() {
  const query = useSemesters();
  return { ...query, current: query.data?.find((s) => s.current) };
}

/**
 * Todas as matérias do usuário numa só consulta (com pendentes). A tela filtra pelo semestre no
 * cliente; assim tarefas de semestres antigos ainda mostram o nome e a cor da matéria.
 */
export function useSubjects() {
  return useQuery({
    queryKey: stackKeys.allSubjects,
    queryFn: () => stackApi.subjects(),
    enabled: useIsAuthenticated(),
  });
}

/** Matérias do semestre atual. */
export function useCurrentSubjects() {
  const semesters = useCurrentSemester();
  const subjects = useSubjects();
  const currentId = semesters.current?.id;
  return {
    semesters,
    subjects,
    current: semesters.current,
    list: currentId ? (subjects.data ?? []).filter((s) => s.semesterId === currentId) : [],
  };
}

/** Lista paginada; a tela carrega mais páginas sob demanda. */
export function useTasks(filters: TaskFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: stackKeys.tasks(filters),
    queryFn: ({ pageParam, signal }) => stackApi.tasks(buildTaskQuery(filters, pageParam), signal),
    initialPageParam: 0,
    getNextPageParam: (last: Page<Task>) => (last.hasNext ? last.page + 1 : undefined),
    enabled: useIsAuthenticated() && enabled,
  });
}

/** Tarefa já em algum cache de tarefas (lista ou quadro), para abrir o diálogo pelo id. */
export function findCachedTask(qc: QueryClient, id: string): Task | undefined {
  for (const [, data] of qc.getQueriesData<InfiniteData<Page<Task>>>({
    queryKey: stackKeys.allTasks,
  })) {
    for (const page of data?.pages ?? []) {
      const found = page.items.find((t) => t.id === id);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Uma coluna do quadro, na ordem do quadro (posição manual, depois prazo). "Feita" vem de 20 em
 * 20 ("ver mais"); as abertas de 200 em 200. Trocar de filtro mantém os cartões anteriores até
 * chegar a resposta (sem piscar o carregando).
 */
export function useBoardColumn(status: TaskStatus, filters: BoardFilters, enabled: boolean) {
  const size = boardPageSize(status);
  return useInfiniteQuery({
    queryKey: stackKeys.boardColumn(status, filters),
    queryFn: ({ pageParam, signal }) =>
      stackApi.tasks(buildTaskQuery({ ...filters, status }, pageParam, size, 'BOARD'), signal),
    initialPageParam: 0,
    getNextPageParam: (last: Page<Task>) => (last.hasNext ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: useIsAuthenticated() && enabled,
  });
}

type BoardSnapshot = [readonly unknown[], InfiniteData<Page<Task>> | undefined][];

/**
 * Move no quadro na hora (otimista) e confirma com o servidor. Com erro, o cache volta ao que
 * era e a tela avisa. Com sucesso, só a cópia da tarefa é trocada pela do servidor: o quadro não
 * recarrega a cada arrasto; a lista e as contagens das matérias, sim.
 */
export function useMoveTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ task, target }: { task: Task; target: TaskMoveInput }) =>
      stackApi.moveTask(task.id, target),
    onMutate: async ({ task, target }) => {
      await qc.cancelQueries({ queryKey: stackKeys.board });
      const snapshot: BoardSnapshot = qc.getQueriesData<InfiniteData<Page<Task>>>({
        queryKey: stackKeys.board,
      });
      const moved = movedTask(task, target.status, new Date());
      for (const [key, data] of snapshot) {
        if (!data) continue;
        const without = removeFromPages(data, task.id);
        const next =
          key[2] === target.status ? insertIntoPages(without, moved, target.beforeTaskId) : without;
        if (next !== data) qc.setQueryData<InfiniteData<Page<Task>>>(key, next);
      }
      return { snapshot };
    },
    onError: (_err, _vars, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData<InfiniteData<Page<Task>>>(key, data));
      void qc.invalidateQueries({ queryKey: stackKeys.board });
    },
    onSuccess: (saved) => {
      qc.setQueriesData<InfiniteData<Page<Task>>>({ queryKey: stackKeys.board }, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((p) => ({
                ...p,
                items: p.items.map((t) => (t.id === saved.id ? saved : t)),
              })),
            }
          : data,
      );
      return Promise.all([
        qc.invalidateQueries({
          queryKey: stackKeys.allTasks,
          predicate: (q) => q.queryKey[1] !== 'board',
        }),
        qc.invalidateQueries({ queryKey: stackKeys.allSubjects }),
      ]);
    },
  });
}

/** Matérias ou semestres mudaram: as notas (nome, créditos, semestre atual) também. */
function invalidateGrades(qc: QueryClient) {
  return qc.invalidateQueries({ queryKey: gradeKeys.all });
}

/** Tarefas mudaram: atualiza listas e as contagens de pendentes das matérias. */
function invalidateTasks(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: stackKeys.allTasks }),
    qc.invalidateQueries({ queryKey: stackKeys.allSubjects }),
  ]);
}

export function useSaveTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: TaskInput }) =>
      id ? stackApi.updateTask(id, input) : stackApi.createTask(input),
    onSuccess: () => invalidateTasks(qc),
  });
}

/** Troca o status na hora (otimista) e confirma com o servidor. */
export function useSetTaskStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      stackApi.setTaskStatus(id, status),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: stackKeys.allTasks });
      const snapshot = qc.getQueriesData<InfiniteData<Page<Task>>>({
        queryKey: stackKeys.allTasks,
      });
      qc.setQueriesData<InfiniteData<Page<Task>>>({ queryKey: stackKeys.allTasks }, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((p) => ({
                ...p,
                items: p.items.map((t) => (t.id === id ? { ...t, status } : t)),
              })),
            }
          : data,
      );
      return { snapshot };
    },
    onError: (_err, _vars, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData<InfiniteData<Page<Task>>>(key, data));
    },
    onSettled: () => invalidateTasks(qc),
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => stackApi.deleteTask(id),
    onSuccess: () => invalidateTasks(qc),
  });
}

export function useSaveSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SubjectInput }) =>
      id ? stackApi.updateSubject(id, input) : stackApi.createSubject(input),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: stackKeys.allSubjects }),
        invalidateGrades(qc),
        // Nome, cor e horários aparecem na grade de aulas.
        invalidateSchedule(qc),
      ]),
  });
}

export function useDeleteSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => stackApi.deleteSubject(id),
    // As tarefas, notas e faltas da matéria somem junto (cascade no banco).
    onSuccess: () =>
      Promise.all([invalidateTasks(qc), invalidateGrades(qc), invalidateSchedule(qc)]),
  });
}

export function useSaveSemester() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SemesterInput }) =>
      id ? stackApi.updateSemester(id, input) : stackApi.createSemester(input),
    onSuccess: () =>
      Promise.all([qc.invalidateQueries({ queryKey: stackKeys.semesters }), invalidateGrades(qc)]),
  });
}

export type SemesterAction = 'archive' | 'unarchive' | 'current';

export function useSemesterAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: SemesterAction }) =>
      action === 'archive'
        ? stackApi.archiveSemester(id)
        : action === 'unarchive'
          ? stackApi.unarchiveSemester(id)
          : stackApi.makeCurrentSemester(id),
    onSuccess: () =>
      Promise.all([qc.invalidateQueries({ queryKey: stackKeys.semesters }), invalidateGrades(qc)]),
  });
}
