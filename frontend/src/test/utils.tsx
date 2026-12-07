import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import { vi } from 'vitest';
import type { GradesOverview } from '@/lib/api/grades';
import type { ScheduleToday, ScheduleWeek } from '@/lib/api/schedule';
import type { User } from '@/lib/api/types';

export const testUser: User = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  locale: 'pt-BR',
  createdAt: '2026-11-19T12:00:00Z',
};

export function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function authBody(token: string, user: User = testUser) {
  return { accessToken: token, tokenType: 'Bearer', expiresIn: 900, user };
}

/** Troca o fetch global por um mock e devolve o mock. */
export function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => impl(String(input), init));
  vi.stubGlobal('fetch', fn);
  return fn;
}

type Handler = (init?: RequestInit, url?: string) => Response | Promise<Response>;

export const emptyPage = {
  items: [],
  page: 0,
  size: 100,
  totalElements: 0,
  totalPages: 0,
  hasNext: false,
};

export const emptyOverview: GradesOverview = {
  settings: {
    method: 'WEIGHTED',
    scaleMax: 10,
    passingGrade: 6,
    maxAbsencePct: 25,
    finalExamEnabled: false,
    finalExamMinAverage: 4,
    finalExamAverageWeight: 50,
    finalExamPassingGrade: 5,
    roundBeforeCompare: false,
    roundingScale: 1,
    gpaScale: 'TEN',
    gpaWeight: 'CREDITS',
  },
  subjects: [],
  gpa: {
    scale: 'TEN',
    weightBasis: 'CREDITS',
    cumulativeSubjects: 0,
    cumulativeProvisional: 0,
    semesters: [],
  },
};

export const emptySchedule: ScheduleWeek = {
  days: ([1, 2, 3, 4, 5, 6, 7] as const).map((weekday) => ({ weekday, slots: [] })),
  conflicts: [],
  unscheduled: [],
};

export const emptyToday: ScheduleToday = {
  timeZone: 'UTC',
  date: '2026-11-25',
  weekday: 3,
  now: '10:00',
  slotsInSemester: 0,
  today: [],
  remaining: [],
};

/**
 * Mock de fetch roteado por `"MÉTODO /caminho"` (sem a query). Listas do The Stack sem handler
 * respondem vazio; o resto responde 404.
 */
export function mockApi(handlers: Record<string, Handler> = {}) {
  return mockFetch(async (url, init) => {
    const method = init?.method ?? 'GET';
    const path = url.split('?')[0] ?? url;
    const handler = handlers[`${method} ${path}`];
    if (handler) return handler(init, url);
    if (method === 'GET' && (path === '/api/semesters' || path === '/api/subjects')) {
      return jsonResponse(200, []);
    }
    if (method === 'GET' && path === '/api/tasks') return jsonResponse(200, emptyPage);
    // Deep Work: sem sessão ativa (204) e histórico vazio.
    if (method === 'GET' && path === '/api/deepwork/sessions/active')
      return new Response(null, { status: 204 });
    if (method === 'GET' && path === '/api/deepwork/sessions') return jsonResponse(200, emptyPage);
    // Cadernos (Fase 17): nenhuma nota, flags desligadas.
    if (method === 'GET' && path === '/api/notes') return jsonResponse(200, emptyPage);
    if (method === 'GET' && path === '/api/notes/config')
      return jsonResponse(200, {
        maxTitle: 200,
        maxBody: 200000,
        maxNotesPerUser: 2000,
        maxTags: 30,
        attachmentsEnabled: false,
        aiEnabled: false,
      });
    if (method === 'GET' && path === '/api/notes/titles') return jsonResponse(200, []);
    if (method === 'GET' && /^\/api\/notes\/[^/]+\/backlinks$/.test(path))
      return jsonResponse(200, []);
    // Horários (Fase 16): grade vazia e nenhuma aula hoje.
    if (method === 'GET' && path === '/api/schedule') return jsonResponse(200, emptySchedule);
    if (method === 'GET' && path === '/api/schedule/today') return jsonResponse(200, emptyToday);
    if (method === 'GET' && /^\/api\/subjects\/[^/]+\/slots$/.test(path))
      return jsonResponse(200, []);
    // Formas de entrar (Fase 21): só senha, Google desligado.
    if (method === 'GET' && path === '/api/me/identities')
      return jsonResponse(200, { hasPassword: true, googleAvailable: false, identities: [] });
    // Sino de avisos (Fase 29): nada novo.
    if (method === 'GET' && path === '/api/notifications/unread-count')
      return jsonResponse(200, { count: 0 });
    if (method === 'GET' && path === '/api/notifications')
      return jsonResponse(200, { items: [], page: 0, size: 20, hasNext: false, unreadCount: 0 });
    if (method === 'POST' && path === '/api/notifications/sync')
      return jsonResponse(200, { changed: 0 });
    if (method === 'GET' && path === '/api/notifications/preferences')
      return jsonResponse(200, {
        cardsReady: true,
        quizReady: true,
        dueSoon: true,
        goalReached: true,
      });
    // Grade Predictor: sem semestre, sem matérias.
    if (method === 'GET' && path === '/api/grades/overview')
      return jsonResponse(200, emptyOverview);
    return jsonResponse(404, { code: 'NOT_FOUND', message: 'Not found' });
  });
}

export function renderWithProviders(
  routes: RouteObject[],
  { initialEntries = ['/'] }: { initialEntries?: string[] } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...utils, router, queryClient };
}

export function renderUi(ui: ReactElement) {
  return render(ui);
}
