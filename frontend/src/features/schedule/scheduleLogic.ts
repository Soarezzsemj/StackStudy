import type { SlotGroupInput, SlotView, Weekday } from '@/lib/api/schedule';

// Lógica pura dos horários (Fase 16): posição na grade, colunas lado a lado, conflitos, resumo,
// relógio no fuso do usuário. Tudo testado em scheduleLogic.test.ts.

/** Faixa padrão da grade: 07h às 22h (cresce se houver aula fora dela). */
export const GRID_START = 7 * 60;
export const GRID_END = 22 * 60;
/** Janela aceita pelo servidor. */
export const EARLIEST = 6 * 60;
export const LATEST = 23 * 60 + 59;
export const MAX_PER_SUBJECT = 6;
export const ROOM_MAX = 40;

export function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function fromMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Faixa da grade em minutos, de hora cheia em hora cheia, cobrindo todas as aulas. */
export function gridRange(slots: Pick<SlotView, 'startTime' | 'endTime'>[]): [number, number] {
  let start = GRID_START;
  let end = GRID_END;
  for (const s of slots) {
    start = Math.min(start, Math.floor(toMinutes(s.startTime) / 60) * 60);
    end = Math.max(end, Math.ceil(toMinutes(s.endTime) / 60) * 60);
  }
  return [start, Math.min(end, 24 * 60)];
}

/** Topo e altura do bloco em % da coluna do dia. */
export function blockBox(
  slot: Pick<SlotView, 'startTime' | 'endTime'>,
  [start, end]: [number, number],
): { top: number; height: number } {
  const total = end - start;
  const from = Math.max(start, toMinutes(slot.startTime));
  const to = Math.min(end, toMinutes(slot.endTime));
  return { top: ((from - start) / total) * 100, height: ((to - from) / total) * 100 };
}

/** Segunda a sábado; domingo só se tiver aula. */
export function visibleDays(slots: Pick<SlotView, 'weekday'>[]): Weekday[] {
  const days: Weekday[] = [1, 2, 3, 4, 5, 6];
  return slots.some((s) => s.weekday === 7) ? [...days, 7] : days;
}

function overlaps(
  a: Pick<SlotView, 'startTime' | 'endTime'>,
  b: Pick<SlotView, 'startTime' | 'endTime'>,
): boolean {
  return (
    toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime)
  );
}

/**
 * Aulas do mesmo dia que se sobrepõem ficam lado a lado: cada uma ganha uma faixa (`lane`) e o
 * número de faixas do grupo (`lanes`). Sem sobreposição, uma faixa só.
 */
export function layoutDay<T extends Pick<SlotView, 'id' | 'startTime' | 'endTime'>>(
  slots: T[],
): { slot: T; lane: number; lanes: number }[] {
  const sorted = [...slots].sort(
    (a, b) =>
      toMinutes(a.startTime) - toMinutes(b.startTime) ||
      toMinutes(a.endTime) - toMinutes(b.endTime),
  );
  const out: { slot: T; lane: number; lanes: number }[] = [];
  let cluster: { slot: T; lane: number; lanes: number }[] = [];
  let clusterEnd = -1;
  const close = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    cluster.forEach((c) => (c.lanes = lanes));
    out.push(...cluster);
    cluster = [];
  };
  for (const slot of sorted) {
    if (cluster.length > 0 && toMinutes(slot.startTime) >= clusterEnd) close();
    // Primeira faixa livre (a aula anterior nela já terminou).
    let lane = 0;
    while (
      cluster.some((c) => c.lane === lane && toMinutes(c.slot.endTime) > toMinutes(slot.startTime))
    ) {
      lane++;
    }
    cluster.push({ slot, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, toMinutes(slot.endTime));
  }
  if (cluster.length > 0) close();
  return out;
}

export interface SlotDraft {
  weekdays: Weekday[];
  startTime: string;
  endTime: string;
}

/**
 * Aulas já salvas que batem com o rascunho (aviso antes de salvar; não impede). `ignore` tira da
 * conta as aulas que o rascunho vai substituir (a própria aula em edição, ou as da matéria no
 * formulário da matéria).
 */
export function draftConflicts(
  draft: SlotDraft,
  slots: SlotView[],
  ignore: (slot: SlotView) => boolean = () => false,
): SlotView[] {
  if (!isValidTimeRange(draft.startTime, draft.endTime)) return [];
  return slots.filter(
    (s) => !ignore(s) && draft.weekdays.includes(s.weekday) && overlaps(s, draft),
  );
}

export type TimeError = 'required' | 'order' | 'window';

/** Mesma regra do servidor: fim depois do início, entre 06:00 e 23:59. */
export function timeError(start: string, end: string): TimeError | null {
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return 'required';
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s < EARLIEST || e > LATEST) return 'window';
  if (e <= s) return 'order';
  return null;
}

export function isValidTimeRange(start: string, end: string): boolean {
  return timeError(start, end) === null;
}

/** "N aulas por semana · X h": quantidade e minutos por semana. */
export function weeklySummary(draft: SlotDraft): { count: number; minutes: number } {
  if (!isValidTimeRange(draft.startTime, draft.endTime)) {
    return { count: draft.weekdays.length, minutes: 0 };
  }
  const each = toMinutes(draft.endTime) - toMinutes(draft.startTime);
  return { count: draft.weekdays.length, minutes: each * draft.weekdays.length };
}

/** Duração curta: "4h", "1h25", "40 min". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/** Junta as aulas de uma matéria em grupos com o mesmo horário e sala (para o formulário). */
export function groupSlots(slots: SlotView[]): SlotGroupInput[] {
  const groups = new Map<string, SlotGroupInput>();
  for (const s of [...slots].sort((a, b) => a.weekday - b.weekday)) {
    const key = `${s.startTime}|${s.endTime}|${s.room ?? ''}`;
    const group = groups.get(key);
    if (group) group.weekdays.push(s.weekday);
    else
      groups.set(key, {
        weekdays: [s.weekday],
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room ?? '',
      });
  }
  return [...groups.values()];
}

/** Dia da semana (1 = segunda), data "YYYY-MM-DD" e minutos do dia no fuso do usuário. */
export function zonedNow(timeZone: string, at: Date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const weekdays: Record<string, Weekday> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return {
    weekday: weekdays[get('weekday')] ?? 1,
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** Data (YYYY-MM-DD) de cada dia desta semana, a partir de hoje no fuso do usuário. */
export function weekDates(today: { weekday: Weekday; date: string }): Record<Weekday, string> {
  const [y, m, d] = today.date.split('-').map(Number);
  const out = {} as Record<Weekday, string>;
  for (const day of [1, 2, 3, 4, 5, 6, 7] as Weekday[]) {
    const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + (day - today.weekday)));
    out[day] = date.toISOString().slice(0, 10);
  }
  return out;
}

/** Minutos até um instante (para "termina às 12:00 (em 1h25)"). */
export function minutesUntil(iso: string, now: number = Date.now()): number {
  return Math.max(0, Math.round((new Date(iso).getTime() - now) / 60_000));
}
