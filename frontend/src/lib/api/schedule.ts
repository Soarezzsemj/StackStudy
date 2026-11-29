import { api } from './client';

// Horários (Fase 16): grade de aulas da semana. Horas sempre "HH:mm" (hora de parede, sem fuso).

/** 1 = segunda ... 7 = domingo (ISO-8601). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export interface SlotView {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  weekday: Weekday;
  startTime: string;
  endTime: string;
  room?: string;
}

export interface SlotConflict {
  /** A aula olhada (na resposta de escrita, a que acabou de ser gravada). */
  slotId: string;
  /** A aula que já ocupa o horário. */
  other: SlotView;
}

export interface SlotsResult {
  slots: SlotView[];
  conflicts: SlotConflict[];
}

export interface ScheduleWeek {
  semester?: { id: string; name: string; startDate: string; endDate: string };
  days: { weekday: Weekday; slots: SlotView[] }[];
  conflicts: SlotConflict[];
  unscheduled: { id: string; name: string; color: string }[];
}

export interface ScheduleToday {
  timeZone: string;
  date: string;
  weekday: Weekday;
  now: string;
  slotsInSemester: number;
  today: SlotView[];
  current?: SlotView;
  currentEndsAt?: string;
  remaining: SlotView[];
  next?: SlotView;
  nextDate?: string;
  nextStartsAt?: string;
}

/** Os mesmos horários em vários dias (um registro por dia no servidor). */
export interface SlotGroupInput {
  weekdays: Weekday[];
  startTime: string;
  endTime: string;
  room?: string | null;
}

export interface SlotUpdateInput {
  weekday: Weekday;
  startTime: string;
  endTime: string;
  room?: string | null;
}

export const scheduleApi = {
  week: (semesterId?: string) =>
    api.get<ScheduleWeek>(semesterId ? `/schedule?semesterId=${semesterId}` : '/schedule'),
  today: (tz: string) => api.get<ScheduleToday>(`/schedule/today?tz=${encodeURIComponent(tz)}`),
  subjectSlots: (subjectId: string) => api.get<SlotView[]>(`/subjects/${subjectId}/slots`),
  add: (subjectId: string, input: SlotGroupInput) =>
    api.post<SlotsResult>(`/subjects/${subjectId}/slots`, input),
  replace: (subjectId: string, groups: SlotGroupInput[]) =>
    api.put<SlotsResult>(`/subjects/${subjectId}/slots`, { groups }),
  update: (subjectId: string, slotId: string, input: SlotUpdateInput) =>
    api.put<SlotsResult>(`/subjects/${subjectId}/slots/${slotId}`, input),
  remove: (subjectId: string, slotId: string) =>
    api.delete<void>(`/subjects/${subjectId}/slots/${slotId}`),
};
