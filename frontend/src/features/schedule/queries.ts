import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { scheduleApi, type SlotGroupInput, type SlotUpdateInput } from '@/lib/api/schedule';
import { useAuthStore } from '@/stores/authStore';

export const scheduleKeys = {
  all: ['schedule'] as const,
  week: (semesterId?: string) => ['schedule', 'week', semesterId ?? 'current'] as const,
  today: (tz: string) => ['schedule', 'today', tz] as const,
  subject: (subjectId: string) => ['schedule', 'subject', subjectId] as const,
};

function useIsAuthenticated() {
  return useAuthStore((s) => s.status === 'authenticated');
}

/** Semana do semestre atual (grade, conflitos e matérias sem horário). */
export function useScheduleWeek() {
  return useQuery({
    queryKey: scheduleKeys.week(),
    queryFn: () => scheduleApi.week(),
    enabled: useIsAuthenticated(),
  });
}

/**
 * "Hoje" no fuso do usuário. Atualiza a cada minuto só com a aba visível (o TanStack Query não
 * repete o intervalo com a aba escondida), para a aula em andamento virar a próxima sozinha.
 */
export function useScheduleToday(tz: string, enabled = true) {
  return useQuery({
    queryKey: scheduleKeys.today(tz),
    queryFn: () => scheduleApi.today(tz),
    enabled: useIsAuthenticated() && enabled,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  });
}

/** Horários de uma matéria (formulário da matéria na The Stack). */
export function useSubjectSlots(subjectId: string | undefined) {
  return useQuery({
    queryKey: scheduleKeys.subject(subjectId ?? ''),
    queryFn: () => scheduleApi.subjectSlots(subjectId ?? ''),
    enabled: useIsAuthenticated() && !!subjectId,
  });
}

/** Horários mudaram: a grade, o "hoje" e o cartão do Cockpit também. */
export function invalidateSchedule(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: scheduleKeys.all }),
    qc.invalidateQueries({ queryKey: ['cockpit'] }),
  ]);
}

export function useAddSlots() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ subjectId, input }: { subjectId: string; input: SlotGroupInput }) =>
      scheduleApi.add(subjectId, input),
    onSuccess: () => invalidateSchedule(qc),
  });
}

export function useUpdateSlot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      subjectId,
      slotId,
      input,
    }: {
      subjectId: string;
      slotId: string;
      input: SlotUpdateInput;
    }) => scheduleApi.update(subjectId, slotId, input),
    onSuccess: () => invalidateSchedule(qc),
  });
}

export function useDeleteSlot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ subjectId, slotId }: { subjectId: string; slotId: string }) =>
      scheduleApi.remove(subjectId, slotId),
    onSuccess: () => invalidateSchedule(qc),
  });
}
