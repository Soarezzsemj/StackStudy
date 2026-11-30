import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAiEnabled } from '@/features/ai/queries';
import {
  studyPlanApi,
  type CreatePlanInput,
  type PlanItemInput,
  type StudyPlan,
  type StudyPlanSummary,
} from '@/lib/api/studyPlan';

export const studyPlanKeys = {
  all: ['ai', 'study-plans'] as const,
  config: ['ai', 'study-plans', 'config'] as const,
  list: ['ai', 'study-plans', 'list'] as const,
  plan: (id: string) => ['ai', 'study-plans', 'plan', id] as const,
  topics: (subjectId: string) => ['ai', 'study-plans', 'topics', subjectId] as const,
};

export function useStudyPlanConfig() {
  const enabled = useAiEnabled();
  return useQuery({
    queryKey: studyPlanKeys.config,
    queryFn: studyPlanApi.config,
    enabled,
    staleTime: 10 * 60_000,
  });
}

export function useStudyPlans() {
  const enabled = useAiEnabled();
  return useQuery({ queryKey: studyPlanKeys.list, queryFn: studyPlanApi.list, enabled });
}

export function useStudyPlan(id: string | undefined) {
  const enabled = useAiEnabled();
  return useQuery({
    queryKey: studyPlanKeys.plan(id ?? ''),
    queryFn: () => studyPlanApi.get(id!),
    enabled: enabled && !!id,
  });
}

/** Tópicos já vistos nas questões da matéria (sugestões; os fracos vêm marcados). */
export function useSubjectTopics(subjectId: string) {
  const enabled = useAiEnabled();
  return useQuery({
    queryKey: studyPlanKeys.topics(subjectId),
    queryFn: () => studyPlanApi.topics(subjectId),
    enabled: enabled && !!subjectId,
    staleTime: 5 * 60_000,
  });
}

function useStorePlan() {
  const qc = useQueryClient();
  return (plan: StudyPlan) => {
    qc.setQueryData(studyPlanKeys.plan(plan.id), plan);
    void qc.invalidateQueries({ queryKey: studyPlanKeys.list });
  };
}

/** Gerar: usa a cota (o medidor se atualiza ao terminar). */
export function useCreatePlan() {
  const qc = useQueryClient();
  const store = useStorePlan();
  return useMutation({
    mutationFn: ({ input, tz }: { input: CreatePlanInput; tz: string }) =>
      studyPlanApi.create(input, tz),
    onSuccess: store,
    onSettled: () => qc.invalidateQueries({ queryKey: ['ai', 'usage'] }),
  });
}

export function useUpdatePlanItems() {
  const store = useStorePlan();
  return useMutation({
    mutationFn: ({ id, items }: { id: string; items: PlanItemInput[] }) =>
      studyPlanApi.updateItems(id, items),
    onSuccess: store,
  });
}

export function useDeletePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => studyPlanApi.remove(id),
    onSuccess: (_, id) => {
      qc.setQueryData<StudyPlanSummary[]>(studyPlanKeys.list, (old) =>
        old?.filter((p) => p.id !== id),
      );
      qc.removeQueries({ queryKey: studyPlanKeys.plan(id) });
      void qc.invalidateQueries({ queryKey: studyPlanKeys.list });
    },
  });
}

/** "Criar tarefas": só depois da confirmação; a The Stack recarrega as tarefas. */
export function useCreatePlanTasks() {
  const qc = useQueryClient();
  const store = useStorePlan();
  return useMutation({
    mutationFn: ({
      id,
      items,
      tz,
    }: {
      id: string;
      items: { itemId: string; title: string }[];
      tz: string;
    }) => studyPlanApi.createTasks(id, items, tz),
    onSuccess: (result) => {
      store(result.plan);
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['cockpit'] });
    },
  });
}
