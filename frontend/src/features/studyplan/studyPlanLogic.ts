import type {
  CreatePlanInput,
  PlanDay,
  PlanItem,
  PlanItemInput,
  PlanItemKind,
  PlanVersion,
  StudyPlanConfig,
} from '@/lib/api/studyPlan';

// Plano de estudo (Fase 20): lógica pura do formulário e da prévia. As datas do plano vêm do
// servidor; aqui só se valida o pedido e se edita a cópia local antes de salvar.

export const MAX_TOPIC = 80;

export interface PlanForm {
  subjectId: string;
  examDate: string;
  hoursPerDay: string;
  weekdays: number[];
  topics: string[];
  version: PlanVersion;
  useSchedule: boolean;
  useSemester: boolean;
  dayStart: string;
}

export const EMPTY_FORM: PlanForm = {
  subjectId: '',
  examDate: '',
  hoursPerDay: '2',
  weekdays: [1, 2, 3, 4, 5],
  topics: [],
  version: 'SIMPLE',
  useSchedule: false,
  useSemester: false,
  dayStart: '19:00',
};

/** Data local de hoje (AAAA-MM-DD). */
export function localToday(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Dias entre duas datas AAAA-MM-DD (b − a). */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export type FormErrors = Partial<Record<keyof PlanForm, string>>;

/** Erros por campo (valor = chave de tradução em `studyPlan.errors`). */
export function validatePlanForm(
  form: PlanForm,
  today: string,
  config: StudyPlanConfig,
): FormErrors {
  const errors: FormErrors = {};
  if (!form.subjectId) errors.subjectId = 'subject';
  if (!form.examDate) errors.examDate = 'examDate';
  else if (daysBetween(today, form.examDate) < 1) errors.examDate = 'examPast';
  else if (daysBetween(today, form.examDate) > config.maxDays) errors.examDate = 'examFar';
  const hours = Number(form.hoursPerDay.replace(',', '.'));
  if (!Number.isFinite(hours) || hours < 0.25 || hours > 12) errors.hoursPerDay = 'hours';
  if (form.weekdays.length === 0) errors.weekdays = 'weekdays';
  if (form.topics.length === 0) errors.topics = 'topics';
  else if (form.topics.length > config.maxTopics) errors.topics = 'tooManyTopics';
  const allowed = form.version === 'SIMPLE' ? config.simpleAllowed : config.fullAllowed;
  if (!allowed) errors.version = 'version';
  return errors;
}

export function toCreateInput(form: PlanForm): CreatePlanInput {
  const full = form.version === 'FULL';
  return {
    subjectId: form.subjectId,
    examDate: form.examDate,
    hoursPerDay: Number(form.hoursPerDay.replace(',', '.')),
    weekdays: [...form.weekdays].sort((a, b) => a - b),
    topics: form.topics,
    version: form.version,
    useSchedule: full && form.useSchedule,
    useSemester: form.useSemester,
    ...(full && form.dayStart ? { dayStart: form.dayStart } : {}),
  };
}

const keyOf = (s: string) => s.trim().toLowerCase();

/** Acrescenta um tópico digitado (sem vazio, sem repetir, até o máximo). */
export function addTopic(topics: string[], text: string, max: number): string[] {
  const topic = text.replace(/\s+/g, ' ').trim().slice(0, MAX_TOPIC);
  if (!topic || topics.length >= max || topics.some((t) => keyOf(t) === keyOf(topic))) {
    return topics;
  }
  return [...topics, topic];
}

export function toggleTopic(topics: string[], topic: string, max: number): string[] {
  return topics.some((t) => keyOf(t) === keyOf(topic))
    ? topics.filter((t) => keyOf(t) !== keyOf(topic))
    : addTopic(topics, topic, max);
}

// ---------------------------------------------------------------------------
// prévia editável
// ---------------------------------------------------------------------------

export function totalMinutes(days: PlanDay[]): number {
  return days.reduce((sum, d) => sum + d.items.reduce((s, i) => s + i.minutes, 0), 0);
}

/** Troca campos de um bloco na cópia local (minutos sempre entre 5 e 720). */
export function updateItem(
  days: PlanDay[],
  itemId: string,
  patch: Partial<Pick<PlanItem, 'topic' | 'minutes'>>,
): PlanDay[] {
  return days.map((d) => {
    const items = d.items.map((i) => {
      if (i.id !== itemId) return i;
      const next = { ...i, ...patch };
      if (patch.minutes !== undefined) {
        next.minutes = Math.min(720, Math.max(5, Math.round(patch.minutes)));
      }
      return next;
    });
    return { ...d, items, minutes: items.reduce((s, i) => s + i.minutes, 0) };
  });
}

/** Tira um bloco (o dia sem blocos sai da prévia). */
export function removeItem(days: PlanDay[], itemId: string): PlanDay[] {
  return days
    .map((d) => {
      const items = d.items.filter((i) => i.id !== itemId);
      return { ...d, items, minutes: items.reduce((s, i) => s + i.minutes, 0) };
    })
    .filter((d) => d.items.length > 0);
}

/** Lista para o PUT (dia, tipo, tópico, minutos, horário; id mantém a tarefa ligada). */
export function itemsToInput(days: PlanDay[]): PlanItemInput[] {
  return days.flatMap((d) =>
    d.items.map((i) => ({
      id: i.id,
      day: d.date,
      kind: i.kind,
      topic: i.topic.trim(),
      minutes: i.minutes,
      ...(i.startTime ? { startTime: i.startTime.slice(0, 5) } : {}),
    })),
  );
}

/** Algum tópico vazio impede salvar. */
export function editsAreValid(days: PlanDay[]): boolean {
  return days.every((d) => d.items.every((i) => i.topic.trim().length > 0));
}

/** Blocos que ainda podem virar tarefa (sem tarefa criada). */
export function itemsWithoutTask(days: PlanDay[]): PlanItem[] {
  return days.flatMap((d) => d.items.filter((i) => !i.taskId));
}

/** Título da tarefa: "<tipo>: <tópico>", com o rótulo do tipo já traduzido. */
export function taskTitle(labels: Record<PlanItemKind, string>, item: PlanItem): string {
  return `${labels[item.kind]}: ${item.topic}`.slice(0, 200);
}

/** "1 h 30 min", "45 min". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
