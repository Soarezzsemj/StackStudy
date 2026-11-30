import { api } from './client';
import type { UsageAfter } from './material';

// Plano de estudo (Fase 20). Só gerar usa a IA (e a cota); as datas são calculadas no servidor.
// Tarefas na The Stack só com confirmação ("Criar tarefas"), com limite por vez.

export type PlanVersion = 'SIMPLE' | 'FULL';
export type PlanItemKind = 'STUDY' | 'REVIEW' | 'FINAL_REVIEW';

export interface StudyPlanConfig {
  simpleAllowed: boolean;
  fullAllowed: boolean;
  simpleCost: number;
  fullCost: number;
  maxDays: number;
  maxTopics: number;
  maxTasksPerRequest: number;
  maxItems: number;
}

export interface SubjectTopic {
  topic: string;
  answers: number;
  accuracyPercent?: number;
  weak: boolean;
}

export interface CreatePlanInput {
  subjectId: string;
  /** AAAA-MM-DD */
  examDate: string;
  hoursPerDay: number;
  /** 1 = segunda … 7 = domingo */
  weekdays: number[];
  topics: string[];
  version: PlanVersion;
  useSchedule: boolean;
  useSemester: boolean;
  /** HH:mm (só a completa usa) */
  dayStart?: string;
}

export interface PlanItem {
  id: string;
  kind: PlanItemKind;
  topic: string;
  minutes: number;
  /** HH:mm:ss (completa) */
  startTime?: string;
  weak: boolean;
  taskId?: string;
}

export interface PlanDay {
  date: string;
  minutes: number;
  items: PlanItem[];
}

export interface StudyPlan {
  id: string;
  subjectId?: string;
  title: string;
  version: PlanVersion;
  startDate: string;
  examDate: string;
  minutesPerDay: number;
  weekdays: number[];
  dayStart?: string;
  usedSchedule: boolean;
  usedSemester: boolean;
  createdAt: string;
  updatedAt: string;
  days: PlanDay[];
  usage?: UsageAfter;
}

export interface StudyPlanSummary {
  id: string;
  subjectId?: string;
  title: string;
  version: PlanVersion;
  examDate: string;
  itemCount: number;
  tasksCreated: number;
  createdAt: string;
}

export interface PlanItemInput {
  id?: string;
  day: string;
  kind: PlanItemKind;
  topic: string;
  minutes: number;
  startTime?: string;
}

export interface CreateTasksResult {
  created: number;
  skipped: number;
  plan: StudyPlan;
}

const tzq = (tz: string) => `?tz=${encodeURIComponent(tz)}`;

export const studyPlanApi = {
  config: () => api.get<StudyPlanConfig>('/ai/study-plans/config'),
  topics: (subjectId: string) =>
    api.get<SubjectTopic[]>(`/ai/study-plans/topics?subjectId=${encodeURIComponent(subjectId)}`),
  list: () => api.get<StudyPlanSummary[]>('/ai/study-plans'),
  get: (id: string) => api.get<StudyPlan>(`/ai/study-plans/${id}`),
  create: (input: CreatePlanInput, tz: string) =>
    api.post<StudyPlan>(`/ai/study-plans${tzq(tz)}`, input),
  updateItems: (id: string, items: PlanItemInput[]) =>
    api.put<StudyPlan>(`/ai/study-plans/${id}/items`, { items }),
  remove: (id: string) => api.delete<void>(`/ai/study-plans/${id}`),
  createTasks: (id: string, items: { itemId: string; title: string }[], tz: string) =>
    api.post<CreateTasksResult>(`/ai/study-plans/${id}/tasks${tzq(tz)}`, { items }),
};
