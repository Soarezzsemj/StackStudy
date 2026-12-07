import type { Page, Route } from '@playwright/test';
import { getE2eCredentials } from './env';

export type AiMockMode = 'success' | 'AI_BUSY' | 'AI_UNAVAILABLE';

export interface MockApiOptions {
  authenticated?: boolean;
  user?: Record<string, unknown>;
  aiMode?: AiMockMode;
  legalUpdateRequired?: boolean;
}

function json(route: Route, status: number, body?: unknown) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: body === undefined ? '' : JSON.stringify(body),
  });
}

function emptyPage(size = 50) {
  return {
    items: [],
    page: 0,
    size,
    totalElements: 0,
    totalPages: 0,
    hasNext: false,
  };
}

/**
 * Simula toda a API `/api/*` via `page.route` (Fase A).
 * Intercepta somente URLs cujo pathname começa com `/api/`, evitando casar com `/src/lib/api/*.ts`.
 */
export async function setupMockApi(page: Page, options: MockApiOptions = {}) {
  const creds = getE2eCredentials();
  let isAuthenticated = options.authenticated ?? true;
  let aiMode: AiMockMode = options.aiMode ?? 'success';
  let legalRequired = options.legalUpdateRequired ?? false;

  // Questionários (Fase 27): questões com a correta conhecida, tentativas com estado.
  interface QuizQuestionMock {
    id: string;
    statement: string;
    options: { id: string; text: string }[];
    correctId: string;
    explanation: string;
    topic: string;
  }
  interface QuizMock {
    id: string;
    title: string;
    subjectId?: string;
    origin: 'AI' | 'MANUAL';
    questions: QuizQuestionMock[];
    createdAt: string;
  }
  interface AttemptItemMock {
    id: string;
    question: QuizQuestionMock;
    chosen?: string;
    flagged: boolean;
  }
  interface AttemptMock {
    id: string;
    quizId: string;
    retryOf?: string;
    items: AttemptItemMock[];
    createdAt: string;
    finishedAt?: string;
    elapsedSeconds: number;
  }
  const quizStore = {
    quizzes: [] as QuizMock[],
    attempts: [] as AttemptMock[],
  };

  // Sino de avisos (Fase 29): avisos com estado, para o teste adicionar e conferir.
  interface NoticeMock {
    id: string;
    type: 'CARDS_READY' | 'QUIZ_READY' | 'DUE_SOON' | 'GOAL_REACHED';
    params: Record<string, string | number>;
    link: string;
    createdAt: string;
    readAt?: string;
    deleted?: boolean;
  }
  const noticeStore = {
    items: [] as NoticeMock[],
    prefs: { cardsReady: true, quizReady: true, dueSoon: true, goalReached: true },
    /** Toda chamada a /api/notifications (método + caminho), para conferir a frequência. */
    requests: [] as string[],
  };
  const noticeKeys: Record<NoticeMock['type'], [string, string]> = {
    CARDS_READY: ['notifications.cardsReady.title', 'notifications.cardsReady.body'],
    QUIZ_READY: ['notifications.quizReady.title', 'notifications.quizReady.body'],
    DUE_SOON: ['notifications.dueSoon.title', 'notifications.dueSoon.body'],
    GOAL_REACHED: ['notifications.goalReached.title', 'notifications.goalReached.body'],
  };

  const state = {
    user: {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'Estudante E2E',
      email: creds.email,
      locale: 'pt-BR',
      createdAt: '2026-11-19T12:00:00Z',
      course: 'Ciência da Computação',
      institution: 'Universidade Local',
      currentPeriod: '4º período',
      nickname: 'estudante-e2e',
      studyArea: 'TECH_EXACT',
      focusRhythm: 'POMODORO_25_5',
      aiEnabled: true,
      hasPassword: true,
      legalUpdateRequired: legalRequired,
      onboardingTourStatus: 'SKIPPED',
      ...options.user,
    },
    semesters: [
      {
        id: 'sem-1',
        name: '2026.2',
        startDate: '2026-08-01',
        endDate: '2026-12-20',
        current: true,
        archived: false,
      },
    ],
    subjects: [
      {
        id: 'sub-1',
        semesterId: 'sem-1',
        name: 'Algoritmos e Estruturas de Dados',
        code: 'AED-101',
        color: '#6aa7ff',
        credits: 4,
        pendingTasks: 1,
      },
    ],
    tasks: [
      {
        id: 'task-1',
        title: 'Revisar árvores balanceadas',
        description: 'Ler capítulo 4 e resolver 3 exercícios',
        type: 'READING',
        priority: 'MEDIUM',
        status: 'TODO',
        subjectId: 'sub-1',
        dueAt: '2026-12-10T23:59:00Z',
        dueAllDay: true,
        position: 1024,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ] as Array<Record<string, unknown>>,
    slots: [
      {
        id: 'slot-1',
        subjectId: 'sub-1',
        subjectName: 'Algoritmos e Estruturas de Dados',
        subjectColor: '#6aa7ff',
        weekday: 1,
        startTime: '08:00',
        endTime: '10:00',
        room: 'Sala B-204',
      },
    ] as Array<Record<string, unknown>>,
    activeSession: null as Record<string, unknown> | null,
    sessions: [] as Array<Record<string, unknown>>,
    decks: [
      {
        id: 'deck-1',
        name: 'Estruturas de Dados',
        subjectId: 'sub-1',
        totalCards: 1,
        newCards: 1,
        dueCards: 0,
        newToday: 1,
        dueToday: 0,
      },
    ] as Array<Record<string, unknown>>,
    cards: [
      {
        id: 'card-1',
        deckId: 'deck-1',
        front: 'Qual a complexidade de busca em uma árvore AVL?',
        back: '$O(\\log n)$ no pior caso.',
        tags: ['arvores'],
        stage: 'NEW',
        intervalDays: 0,
        easeFactor: 2.5,
        repetitions: 0,
        lapses: 0,
        createdAt: '2026-12-01T10:00:00Z',
      },
    ] as Array<Record<string, unknown>>,
    notes: [
      {
        id: 'note-1',
        title: 'Resumo de Grafos',
        subjectId: 'sub-1',
        bodyMd: '# Grafos\n\nBFS e DFS #grafos',
        tags: ['grafos'],
        version: 1,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ] as Array<Record<string, unknown>>,
    rooms: [
      {
        id: 'room-1',
        name: 'Foco Noturno',
        visibility: 'PUBLIC',
        role: 'MEMBER',
        memberCount: 2,
        maxMembers: 10,
        studyingNow: 1,
        defaultMode: 'POMODORO',
        weeklyGoalHours: 10,
      },
    ] as Array<Record<string, unknown>>,
    roadmaps: [
      {
        id: 'rm-1',
        slug: 'ciencia-da-computacao',
        title: 'Ciência da Computação',
        description: 'Base sólida de algoritmos, sistemas e engenharia de software.',
        area: 'TECH_EXACT',
        language: 'pt-BR',
        access: 'FREE',
        version: 1,
        sample: true,
        stageCount: 1,
        topicCount: 2,
        totalHours: 12,
        following: false,
        primary: false,
        percent: 0,
      },
    ],
    aiConsentAccepted: true,
  };

  /** Status de consentimento de IA no formato de AiConsentStatus. */
  const consentStatus = () => ({
    version: '0.1',
    accepted: state.aiConsentAccepted,
    acceptedVersion: state.aiConsentAccepted ? '0.1' : undefined,
    acceptedAt: state.aiConsentAccepted ? '2026-12-01T10:00:00Z' : undefined,
  });

  /** Detalhe de sala no formato de RoomDetail (lib/api/rooms.ts). */
  const roomDetail = (r: Record<string, unknown>) => {
    const now = new Date().toISOString();
    return {
      id: r.id,
      name: r.name,
      visibility: r.visibility,
      owner: r.role === 'OWNER',
      inviteCode: r.role === 'OWNER' ? 'E2E123456789' : undefined,
      memberCount: r.memberCount,
      maxMembers: r.maxMembers,
      weeklyGoalHours: r.weeklyGoalHours,
      weekSeconds: 3600,
      defaultMode: r.defaultMode,
      pomodoro: {
        focusMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        longBreakEvery: 4,
        cycleStartedAt: now,
      },
      phase: { phase: 'FOCUS', cycle: 1, of: 4, startedAt: now, endsAt: now },
      me: {
        nickname: 'e2e',
        role: r.role,
        showSubject: false,
        hideFromRanking: false,
        muted: false,
      },
      myStats: { todaySeconds: 0, weekSeconds: 0, longestSeconds: 0 },
      timing: {
        heartbeatSeconds: 30,
        absentAfterSeconds: 120,
        saveEveryMinutes: 30,
        confirmEveryMinutes: 60,
        confirmGraceMinutes: 5,
      },
      serverTime: now,
    };
  };

  let idSeq = 100;
  const nextId = (prefix: string) => `${prefix}-${++idSeq}`;

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const req = route.request();
      const method = req.method();
      const url = new URL(req.url());
      const path = url.pathname;
      const bodyText = req.postData();
      let body: Record<string, unknown> = {};
      if (bodyText) {
        try {
          body = JSON.parse(bodyText) as Record<string, unknown>;
        } catch {
          body = {};
        }
      }

      // Auth públicas
      if (method === 'GET' && path === '/api/auth/config') {
        return json(route, 200, {
          googleEnabled: false,
          emailVerificationEnabled: false,
          profilePhotoEnabled: false,
          minAge: 18,
          termsVersion: '2026-11-30',
          privacyVersion: '2026-11-30',
        });
      }

      if (method === 'POST' && path === '/api/auth/login') {
        if (body.email === creds.email && body.password === creds.password) {
          isAuthenticated = true;
          return json(route, 200, {
            accessToken: 'e2e-mock-access-token',
            tokenType: 'Bearer',
            expiresIn: 900,
            user: state.user,
          });
        }
        return json(route, 401, {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
        });
      }

      if (method === 'POST' && path === '/api/auth/refresh') {
        if (!isAuthenticated) {
          return json(route, 401, { code: 'UNAUTHORIZED', message: 'No active session' });
        }
        return json(route, 200, {
          accessToken: 'e2e-mock-access-token',
          tokenType: 'Bearer',
          expiresIn: 900,
          user: state.user,
        });
      }

      if (method === 'POST' && path === '/api/auth/logout') {
        isAuthenticated = false;
        return json(route, 204);
      }

      // Demais rotas exigem autenticação (exceto planos públicos)
      if (method === 'GET' && path === '/api/billing/plans') {
        return json(route, 200, {
          billingAvailable: false,
          provisional: true,
          currency: 'BRL',
          gracePeriodDays: 7,
          plans: [
            {
              plan: 'FREE',
              monthlyCents: 0,
              yearlyCents: 0,
              aiGenerations: 10,
              maxFileBytes: 5242880,
              maxPages: 50,
              storageBytes: 52428800,
              historyDays: 30,
              studyPlan: 'NONE',
              aiModel: 'Padrão',
              earlyAccess: false,
            },
            {
              plan: 'STUDENT',
              monthlyCents: 1990,
              yearlyCents: 19900,
              aiGenerations: 50,
              maxFileBytes: 5242880,
              maxPages: 50,
              storageBytes: 52428800,
              historyDays: 0,
              studyPlan: 'SIMPLE',
              aiModel: 'Padrão',
              earlyAccess: false,
            },
            {
              plan: 'PRO',
              monthlyCents: 3990,
              yearlyCents: 39900,
              aiGenerations: 150,
              maxFileBytes: 5242880,
              maxPages: 50,
              storageBytes: 52428800,
              historyDays: 0,
              studyPlan: 'FULL',
              aiModel: 'Avançado',
              earlyAccess: true,
            },
          ],
          withdrawalText: 'Texto de arrependimento simulado para QA.',
          refundText: 'Texto de reembolso simulado para QA.',
        });
      }

      if (!isAuthenticated) {
        return json(route, 401, { code: 'UNAUTHORIZED', message: 'Authentication required' });
      }

      // Perfil / Conta / Legal / Tour
      if (method === 'GET' && path === '/api/me') {
        return json(route, 200, state.user);
      }
      if (method === 'PUT' && path === '/api/me/profile') {
        Object.assign(state.user, body);
        return json(route, 200, state.user);
      }
      if (method === 'GET' && path === '/api/me/preferences') {
        return json(route, 200, {
          locale: state.user.locale,
          timeZone: state.user.timeZone ?? 'America/Sao_Paulo',
          weeklyGoalHours: 14,
          focusRhythm: state.user.focusRhythm,
          deadlineReminders: true,
        });
      }
      if (method === 'PATCH' && path === '/api/me/preferences') {
        if (typeof body.locale === 'string') state.user.locale = body.locale;
        return json(route, 200, {
          locale: state.user.locale,
          timeZone: state.user.timeZone ?? 'America/Sao_Paulo',
          weeklyGoalHours: 14,
          focusRhythm: state.user.focusRhythm,
          deadlineReminders: true,
          ...body,
        });
      }
      if (method === 'PUT' && path === '/api/me/onboarding-tour') {
        state.user.onboardingTourStatus = String(body.status ?? 'SKIPPED');
        return json(route, 200, { status: state.user.onboardingTourStatus });
      }
      if (method === 'GET' && path === '/api/me/legal') {
        return json(route, 200, {
          required: legalRequired,
          termsVersion: '2026-11-30',
          privacyVersion: '2026-11-30',
        });
      }
      if (method === 'POST' && path === '/api/me/legal/accept') {
        legalRequired = false;
        state.user.legalUpdateRequired = false;
        return json(route, 200, state.user);
      }
      if (method === 'GET' && path === '/api/me/sessions') {
        return json(route, 200, [
          {
            id: 'sess-current',
            current: true,
            userAgent: 'Chromium E2E',
            createdAt: '2026-12-05T10:00:00Z',
            lastUsedAt: '2026-12-05T10:00:00Z',
          },
        ]);
      }
      if (method === 'GET' && path === '/api/me/identities') {
        return json(route, 200, { hasPassword: true, googleAvailable: false, identities: [] });
      }

      // Cockpit
      if (method === 'GET' && path === '/api/cockpit') {
        return json(route, 200, {
          timeZone: 'America/Sao_Paulo',
          today: '2026-12-05',
          focus: {
            todaySeconds: state.sessions.reduce(
              (acc, s) => acc + Number(s.durationSeconds ?? 0),
              0,
            ),
            weekSeconds: state.sessions.reduce((acc, s) => acc + Number(s.durationSeconds ?? 0), 0),
            dailyGoalSeconds: 7200,
            weeklyGoalSeconds: 50400,
            currentStreak: 1,
            longestStreak: 1,
          },
          heatmap: { from: '2026-09-01', to: '2026-12-05', days: [] },
          tasks: {
            overdueCount: 0,
            upcomingCount: state.tasks.filter((t) => t.status !== 'DONE').length,
            overdue: [],
            upcoming: state.tasks.filter((t) => t.status !== 'DONE').slice(0, 5),
          },
          flashcards: {
            dueToday: 1,
            newToday: 1,
            reviewsToday: 0,
            totalCards: state.cards.length,
            decks: state.decks.length,
          },
          atRisk: [],
          onboarding: {
            hasSemester: state.semesters.length > 0,
            hasSubject: state.subjects.length > 0,
            hasTask: state.tasks.length > 0,
            hasFocusSession: state.sessions.length > 0,
            hasDeck: state.decks.length > 0,
          },
        });
      }

      // Semesters & Subjects & Tasks (The Stack)
      if (method === 'GET' && path === '/api/semesters') {
        return json(route, 200, state.semesters);
      }
      if (method === 'GET' && path === '/api/subjects') {
        return json(route, 200, state.subjects);
      }
      if (method === 'POST' && path === '/api/subjects') {
        const sub = {
          id: nextId('sub'),
          semesterId: String(body.semesterId ?? 'sem-1'),
          name: String(body.name ?? 'Nova Matéria'),
          code: body.code ? String(body.code) : undefined,
          color: String(body.color ?? '#f2b861'),
          credits: Number(body.credits ?? 4),
          pendingTasks: 0,
        };
        state.subjects.push(sub);
        return json(route, 201, sub);
      }
      if (method === 'GET' && path === '/api/tasks') {
        const statusParam = url.searchParams.get('status');
        const subjectId = url.searchParams.get('subjectId');
        let items = [...state.tasks];
        if (statusParam) {
          const statuses = new Set(statusParam.split(','));
          items = items.filter((t) => statuses.has(String(t.status)));
        }
        if (subjectId) {
          items = items.filter((t) => t.subjectId === subjectId);
        }
        return json(route, 200, {
          items,
          page: 0,
          size: 200,
          totalElements: items.length,
          totalPages: 1,
          hasNext: false,
        });
      }
      if (method === 'POST' && path === '/api/tasks') {
        const task = {
          id: nextId('task'),
          title: String(body.title ?? 'Nova tarefa'),
          description: body.description ? String(body.description) : undefined,
          type: String(body.type ?? 'EXERCISE'),
          priority: String(body.priority ?? 'MEDIUM'),
          status: String(body.status ?? 'TODO'),
          subjectId: body.subjectId ? String(body.subjectId) : undefined,
          dueAt: body.dueAt ? String(body.dueAt) : undefined,
          dueAllDay: Boolean(body.dueAllDay ?? true),
          position: (state.tasks.length + 1) * 1024,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        state.tasks.push(task);
        return json(route, 201, task);
      }
      const taskIdMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
      if (taskIdMatch) {
        const id = taskIdMatch[1];
        const idx = state.tasks.findIndex((t) => t.id === id);
        if (idx === -1) return json(route, 404, { code: 'NOT_FOUND', message: 'Task not found' });
        if (method === 'PUT') {
          state.tasks[idx] = { ...state.tasks[idx], ...body, updatedAt: new Date().toISOString() };
          return json(route, 200, state.tasks[idx]);
        }
        if (method === 'DELETE') {
          state.tasks.splice(idx, 1);
          return json(route, 204);
        }
      }
      const taskStatusMatch = path.match(/^\/api\/tasks\/([^/]+)\/(status|move)$/);
      if (taskStatusMatch && method === 'PATCH') {
        const id = taskStatusMatch[1];
        const task = state.tasks.find((t) => t.id === id);
        if (!task) return json(route, 404, { code: 'NOT_FOUND', message: 'Task not found' });
        if (body.status) task.status = body.status;
        if (body.status === 'DONE') task.completedAt = new Date().toISOString();
        task.updatedAt = new Date().toISOString();
        return json(route, 200, task);
      }

      // Horários
      if (method === 'GET' && path === '/api/schedule') {
        const days = ([1, 2, 3, 4, 5, 6, 7] as const).map((weekday) => ({
          weekday,
          slots: state.slots.filter((s) => s.weekday === weekday),
        }));
        return json(route, 200, {
          semester: state.semesters[0],
          days,
          conflicts: [],
          unscheduled: [],
        });
      }
      if (method === 'GET' && path === '/api/schedule/today') {
        return json(route, 200, {
          timeZone: 'America/Sao_Paulo',
          date: '2026-12-05',
          weekday: 6,
          now: '10:00',
          slotsInSemester: state.slots.length,
          today: [],
          remaining: [],
        });
      }
      const slotsMatch = path.match(/^\/api\/subjects\/([^/]+)\/slots$/);
      if (slotsMatch) {
        const subjectId = slotsMatch[1];
        if (method === 'GET') {
          return json(
            route,
            200,
            state.slots.filter((s) => s.subjectId === subjectId),
          );
        }
        if (method === 'POST') {
          const subject = state.subjects.find((s) => s.id === subjectId);
          const weekdays = Array.isArray(body.weekdays) ? body.weekdays : [1];
          const created = weekdays.map((wd) => {
            const slot = {
              id: nextId('slot'),
              subjectId,
              subjectName: subject?.name ?? 'Matéria',
              subjectColor: subject?.color ?? '#6aa7ff',
              weekday: Number(wd),
              startTime: String(body.startTime ?? '14:00'),
              endTime: String(body.endTime ?? '16:00'),
              room: body.room ? String(body.room) : undefined,
            };
            state.slots.push(slot);
            return slot;
          });
          return json(route, 201, { slots: created, conflicts: [] });
        }
      }

      // Deep Work (formato = StudySession de lib/api/deepwork.ts)
      if (method === 'GET' && path === '/api/deepwork/sessions/active') {
        if (!state.activeSession) return json(route, 204);
        return json(route, 200, { ...state.activeSession, serverTime: new Date().toISOString() });
      }
      if (method === 'POST' && path === '/api/deepwork/sessions') {
        state.activeSession = {
          id: nextId('dw'),
          mode: String(body.mode ?? 'POMODORO'),
          source: 'TIMER',
          active: true,
          subjectId: body.subjectId ? String(body.subjectId) : state.subjects[0]?.id,
          plannedMinutes: body.plannedMinutes ? Number(body.plannedMinutes) : 25,
          startedAt: new Date().toISOString(),
          pausedSeconds: 0,
          effectiveSeconds: 0,
        };
        return json(route, 201, { ...state.activeSession, serverTime: new Date().toISOString() });
      }
      const dwActionMatch = path.match(
        /^\/api\/deepwork\/sessions\/([^/]+)\/(pause|resume|complete|cancel)$/,
      );
      if (dwActionMatch && method === 'POST') {
        const action = dwActionMatch[2];
        if (!state.activeSession)
          return json(route, 404, { code: 'NOT_FOUND', message: 'No active session' });
        const serverTime = new Date().toISOString();
        if (action === 'pause') {
          state.activeSession.pausedAt = serverTime;
          return json(route, 200, { ...state.activeSession, serverTime });
        }
        if (action === 'resume') {
          delete state.activeSession.pausedAt;
          return json(route, 200, { ...state.activeSession, serverTime });
        }
        if (action === 'complete') {
          const completed = {
            ...state.activeSession,
            active: false,
            endedAt: serverTime,
            effectiveSeconds: 1500,
            note: body.note ? String(body.note) : undefined,
            focusRating: body.focusRating ?? 4,
            serverTime,
          };
          state.sessions.unshift(completed);
          state.activeSession = null;
          return json(route, 200, completed);
        }
        state.activeSession = null;
        return json(route, 204);
      }
      if (method === 'GET' && path === '/api/deepwork/sessions') {
        return json(route, 200, {
          items: state.sessions,
          page: 0,
          size: 20,
          totalElements: state.sessions.length,
          totalPages: 1,
          hasNext: false,
        });
      }
      if (method === 'GET' && path === '/api/deepwork/settings') {
        return json(route, 200, {
          focusMinutes: 25,
          shortBreakMinutes: 5,
          longBreakMinutes: 15,
          longBreakEvery: 4,
          weeklyGoalMinutes: 600,
          soundEnabled: false,
          notificationsEnabled: false,
        });
      }
      if (method === 'GET' && path === '/api/deepwork/heatmap') {
        return json(route, 200, {
          from: '2026-09-01',
          to: '2026-12-05',
          timeZone: 'America/Sao_Paulo',
          days: [],
        });
      }
      if (method === 'GET' && path === '/api/deepwork/stats') {
        const total = state.sessions.reduce((acc, s) => acc + Number(s.durationSeconds ?? 0), 0);
        return json(route, 200, {
          timeZone: 'America/Sao_Paulo',
          today: '2026-12-05',
          todaySeconds: total,
          weekSeconds: total,
          monthSeconds: total,
          last30DaysSeconds: total,
          dailyAverageSeconds: Math.floor(total / 30),
          currentStreak: state.sessions.length > 0 ? 1 : 0,
          longestStreak: state.sessions.length > 0 ? 1 : 0,
          weeklyGoalSeconds: 36000,
          weekBySubject: [],
          monthBySubject: [],
        });
      }

      // Flashcards
      if (method === 'GET' && path === '/api/flashcards/decks') {
        return json(route, 200, state.decks);
      }
      if (method === 'POST' && path === '/api/flashcards/decks') {
        const deck = {
          id: nextId('deck'),
          name: String(body.name ?? 'Novo Deck'),
          subjectId: body.subjectId ? String(body.subjectId) : undefined,
          totalCards: 0,
          newCards: 0,
          dueCards: 0,
          newToday: 0,
          dueToday: 0,
        };
        state.decks.push(deck);
        return json(route, 201, deck);
      }
      if (method === 'GET' && path === '/api/flashcards/cards') {
        const deckId = url.searchParams.get('deckId');
        const items = deckId ? state.cards.filter((c) => c.deckId === deckId) : state.cards;
        return json(route, 200, {
          items,
          page: 0,
          size: 50,
          totalElements: items.length,
          totalPages: 1,
          hasNext: false,
        });
      }
      if (method === 'POST' && path === '/api/flashcards/cards') {
        const card = {
          id: nextId('card'),
          deckId: String(body.deckId ?? 'deck-1'),
          front: String(body.front ?? 'Frente'),
          back: String(body.back ?? 'Verso'),
          tags: Array.isArray(body.tags) ? body.tags : [],
          stage: 'NEW',
          intervalDays: 0,
          easeFactor: 2.5,
          repetitions: 0,
          lapses: 0,
          createdAt: new Date().toISOString(),
        };
        state.cards.push(card);
        const deck = state.decks.find((d) => d.id === card.deckId);
        if (deck) {
          deck.totalCards = Number(deck.totalCards ?? 0) + 1;
          deck.newCards = Number(deck.newCards ?? 0) + 1;
          deck.newToday = Number(deck.newToday ?? 0) + 1;
        }
        return json(route, 201, card);
      }
      if (method === 'GET' && path === '/api/flashcards/queue') {
        const deckId = url.searchParams.get('deckId');
        const cards = deckId ? state.cards.filter((c) => c.deckId === deckId) : state.cards;
        return json(route, 200, {
          today: '2026-12-05',
          timeZone: 'America/Sao_Paulo',
          newRemaining: cards.length,
          reviewRemaining: 0,
          dueCount: 0,
          newCount: cards.length,
          cards,
        });
      }
      const reviewCardMatch = path.match(/^\/api\/flashcards\/cards\/([^/]+)\/review$/);
      if (reviewCardMatch && method === 'POST') {
        const card = state.cards.find((c) => c.id === reviewCardMatch[1]) ?? state.cards[0];
        return json(route, 200, {
          reviewId: nextId('rev'),
          card: { ...card, stage: 'LEARNING', repetitions: 1, intervalDays: 1 },
        });
      }
      if (method === 'GET' && path === '/api/flashcards/stats') {
        return json(route, 200, {
          today: '2026-12-05',
          timeZone: 'America/Sao_Paulo',
          newCards: state.cards.length,
          learningCards: 0,
          matureCards: 0,
          reviews30d: 0,
          correct30d: 0,
          reviewsByDay: [],
          forecast: [],
        });
      }
      if (method === 'GET' && path === '/api/flashcards/settings') {
        return json(route, 200, { newPerDay: 20, reviewsPerDay: 100 });
      }

      // IA (Flashcards / Material / Uso / Consentimento)
      if (method === 'GET' && path === '/api/ai/usage') {
        return json(route, 200, {
          enabled: true,
          available: aiMode !== 'AI_UNAVAILABLE',
          unavailableReason: aiMode === 'AI_UNAVAILABLE' ? 'UNAVAILABLE' : undefined,
          plan: 'FREE',
          used: 1,
          limit: 10,
          remaining: 9,
          periodStart: '2026-12-01',
          renewsAt: '2027-01-01T00:00:00Z',
          timeZone: 'America/Sao_Paulo',
          costs: { FLASHCARDS: 1, QUIZ: 1, NOTE_SUMMARY: 1, STUDY_PLAN: 3 },
          consent: consentStatus(),
        });
      }
      if (method === 'GET' && path === '/api/ai/material/config') {
        return json(route, 200, {
          maxBytes: 5 * 1024 * 1024,
          maxPages: 20,
          types: ['pdf', 'pptx', 'docx'],
          retention: 'none',
          cost: 1,
          maxFlashcards: 20,
          maxQuestions: 10,
        });
      }
      if (method === 'POST' && path === '/api/ai/material/analyze') {
        if (aiMode === 'AI_BUSY') {
          return json(route, 503, { code: 'AI_BUSY', message: 'AI is busy' });
        }
        if (aiMode === 'AI_UNAVAILABLE') {
          return json(route, 503, { code: 'AI_UNAVAILABLE', message: 'AI unavailable' });
        }
        return json(route, 200, {
          ticket: 'ticket-e2e-1',
          fileName: 'material.pdf',
          kind: 'PDF',
          sourceKind: 'PAGE',
          pageCount: 3,
          topics: ['Árvores AVL', 'Grafos'],
          expiresInSeconds: 1800,
          usage: { used: 2, limit: 10, remaining: 8, renewsAt: '2027-01-01T00:00:00Z' },
        });
      }
      if (method === 'POST' && path === '/api/ai/material/generate') {
        if (aiMode === 'AI_BUSY') {
          return json(route, 503, { code: 'AI_BUSY', message: 'AI is busy' });
        }
        if (aiMode === 'AI_UNAVAILABLE') {
          return json(route, 503, { code: 'AI_UNAVAILABLE', message: 'AI unavailable' });
        }
        return json(route, 200, {
          kind: 'PDF',
          sourceKind: 'PAGE',
          fileName: 'material.pdf',
          flashcards: [
            {
              front: 'O que garante o balanceamento de uma árvore AVL?',
              back: 'O fator de balanceamento de cada nó fica entre -1 e +1.',
              topic: 'Árvores AVL',
              source: 1,
            },
          ],
          questions: [],
          discardedFlashcards: 0,
          discardedQuestions: 0,
          usage: { used: 2, limit: 10, remaining: 8, renewsAt: '2027-01-01T00:00:00Z' },
        });
      }
      if (method === 'POST' && path === '/api/ai/material/cards') {
        return json(route, 201, { created: 1 });
      }
      if (method === 'GET' && path === '/api/ai/consent') {
        return json(route, 200, {
          version: '0.1',
          text: 'Termo de consentimento de IA simulado para QA.',
          draft: false,
          status: consentStatus(),
        });
      }
      if (method === 'POST' && path === '/api/ai/consent') {
        state.aiConsentAccepted = true;
        return json(route, 200, consentStatus());
      }
      if (method === 'POST' && path === '/api/ai/flashcards') {
        if (aiMode === 'AI_BUSY') {
          return json(route, 503, { code: 'AI_BUSY', message: 'AI is busy' });
        }
        if (aiMode === 'AI_UNAVAILABLE') {
          return json(route, 503, { code: 'AI_UNAVAILABLE', message: 'AI unavailable' });
        }
        return json(route, 200, {
          cards: [
            {
              front: 'O que é uma fila de prioridade?',
              back: 'Estrutura abstrata onde cada elemento tem uma prioridade associada.',
              tags: ['estruturas'],
            },
          ],
        });
      }
      if (method === 'GET' && path === '/api/ai/quiz/attempts') {
        return json(route, 200, emptyPage(20));
      }
      if (method === 'GET' && path === '/api/ai/quiz/weak-topics') {
        return json(route, 200, { minAnswers: 8, hasAnswers: false, items: [] });
      }

      // Cadernos (Notes)
      if (method === 'GET' && path === '/api/notes') {
        return json(route, 200, {
          items: state.notes,
          page: 0,
          size: 50,
          totalElements: state.notes.length,
          totalPages: 1,
          hasNext: false,
        });
      }
      if (method === 'POST' && path === '/api/notes') {
        const note = {
          id: nextId('note'),
          title: String(body.title ?? 'Nova nota'),
          subjectId: body.subjectId ? String(body.subjectId) : undefined,
          bodyMd: String(body.bodyMd ?? ''),
          tags: [],
          version: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        state.notes.unshift(note);
        return json(route, 201, note);
      }
      if (method === 'GET' && path === '/api/notes/config') {
        return json(route, 200, {
          maxTitle: 200,
          maxBody: 200000,
          maxNotesPerUser: 2000,
          maxTags: 30,
          attachmentsEnabled: false,
          aiEnabled: true,
        });
      }
      if (method === 'GET' && path === '/api/notes/titles') {
        return json(
          route,
          200,
          state.notes.map((n) => ({ id: n.id, title: n.title })),
        );
      }
      if (method === 'GET' && path === '/api/notes/tags') {
        return json(route, 200, ['grafos']);
      }
      const noteBacklinksMatch = path.match(/^\/api\/notes\/([^/]+)\/backlinks$/);
      if (noteBacklinksMatch && method === 'GET') {
        return json(route, 200, []);
      }
      const noteIdMatch = path.match(/^\/api\/notes\/([^/]+)$/);
      if (noteIdMatch) {
        const note = state.notes.find((n) => n.id === noteIdMatch[1]);
        if (!note) return json(route, 404, { code: 'NOT_FOUND', message: 'Note not found' });
        if (method === 'GET') return json(route, 200, note);
        if (method === 'PUT') {
          Object.assign(note, body, {
            version: Number(note.version ?? 1) + 1,
            updatedAt: new Date().toISOString(),
          });
          return json(route, 200, note);
        }
        if (method === 'DELETE') {
          state.notes = state.notes.filter((n) => n.id !== noteIdMatch[1]);
          return json(route, 204);
        }
      }

      // Grade Predictor
      if (method === 'GET' && path === '/api/grades/overview') {
        const defaultSettings = {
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
        };
        return json(route, 200, {
          settings: defaultSettings,
          semesterId: 'sem-1',
          subjects: state.subjects.map((sub) => ({
            subjectId: sub.id,
            semesterId: sub.semesterId,
            name: sub.name,
            code: sub.code,
            color: sub.color,
            credits: sub.credits ?? 4,
            status: 'ACTIVE',
            rule: {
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
            },
            overrides: {},
            assessments: [],
            result: {
              standing: 'NO_ASSESSMENTS',
              totalCount: 0,
              gradedCount: 0,
              totalWeight: 0,
              gradedWeightPct: 0,
              complete: false,
            },
            attendance: {
              used: 0,
              status: 'UNKNOWN',
            },
          })),
          gpa: {
            scale: 'TEN',
            weightBasis: 'CREDITS',
            cumulativeSubjects: state.subjects.length,
            cumulativeProvisional: 0,
            semesters: [],
          },
        });
      }

      // Roadmaps
      if (method === 'GET' && path === '/api/roadmaps') {
        return json(route, 200, {
          items: state.roadmaps,
          areas: ['TECH_EXACT'],
          premiumEnabled: false,
        });
      }
      const roadmapSlugMatch = path.match(/^\/api\/roadmaps\/([^/]+)$/);
      if (roadmapSlugMatch && method === 'GET') {
        return json(route, 200, {
          ...state.roadmaps[0],
          summary: {
            totalTopics: 2,
            doneTopics: 0,
            percent: 0,
            totalHours: 12,
            hoursDone: 0,
            hoursRemaining: 12,
            completed: false,
          },
          stages: [
            {
              id: 'st-1',
              position: 1,
              title: 'Fundamentos',
              description: 'Base de algoritmos',
              access: 'FREE',
              locked: false,
              nodes: [
                {
                  id: 'nd-1',
                  kind: 'MAIN',
                  position: 1,
                  title: 'Complexidade Assintótica',
                  description: 'Notação Big-O',
                  optional: false,
                  estimatedHours: 6,
                  resources: [],
                  status: 'TODO',
                  hoursSpent: 0,
                  manualHours: 0,
                  focusHours: 0,
                  current: true,
                },
              ],
            },
          ],
        });
      }
      const roadmapFollowMatch = path.match(/^\/api\/roadmaps\/([^/]+)\/follow$/);
      if (roadmapFollowMatch && method === 'POST') {
        state.roadmaps[0].following = true;
        return json(route, 200, state.roadmaps[0]);
      }

      // Salas de estudo
      if (method === 'GET' && path === '/api/rooms/mine') {
        return json(route, 200, state.rooms);
      }
      if (method === 'GET' && path === '/api/rooms/public') {
        return json(
          route,
          200,
          state.rooms.map((r) => ({ ...r, member: true, full: false })),
        );
      }
      const roomSubMatch = path.match(/^\/api\/rooms\/([^/]+)(?:\/(presence|ranking))?$/);
      if (
        roomSubMatch &&
        method === 'GET' &&
        roomSubMatch[1] !== 'mine' &&
        roomSubMatch[1] !== 'public'
      ) {
        const found = state.rooms.find((r) => r.id === roomSubMatch[1]);
        if (!found) return json(route, 404, { code: 'NOT_FOUND', message: 'Room not found' });
        const now = new Date().toISOString();
        if (roomSubMatch[2] === 'presence') {
          return json(route, 200, {
            studyingNow: 0,
            phase: { phase: 'FOCUS', cycle: 1, of: 4, startedAt: now, endsAt: now },
            members: [],
            reactions: [],
            serverTime: now,
          });
        }
        if (roomSubMatch[2] === 'ranking') {
          return json(route, 200, { period: 'today', mode: 'POMODORO', entries: [] });
        }
        return json(route, 200, roomDetail(found));
      }
      if (method === 'POST' && path === '/api/rooms') {
        const room = {
          id: nextId('room'),
          name: String(body.name ?? 'Sala E2E'),
          visibility: String(body.visibility ?? 'PRIVATE'),
          role: 'OWNER',
          memberCount: 1,
          maxMembers: 10,
          studyingNow: 0,
          defaultMode: String(body.defaultMode ?? 'POMODORO'),
          weeklyGoalHours: 10,
        };
        state.rooms.unshift(room);
        return json(route, 201, roomDetail(room));
      }
      if (method === 'GET' && path === '/api/users/blocks') {
        return json(route, 200, []);
      }

      // Billing subscription
      if (method === 'GET' && path === '/api/billing/subscription') {
        return json(route, 200, {
          billingEnabled: false,
          billingAvailable: false,
          plan: 'FREE',
          state: 'FREE',
          priceCents: 0,
          currency: 'BRL',
          cancelAtPeriodEnd: false,
          usage: {
            aiUsed: 1,
            aiLimit: 10,
            aiRenewsAt: '2027-01-01T00:00:00Z',
            storageUsed: 1024,
            storageLimit: 52428800,
          },
          readOnly: { notes: false, studyPlans: 0 },
          onFree: { notes: false, studyPlans: 0 },
        });
      }

      // Sino de avisos (Fase 29)
      if (path.startsWith('/api/notifications')) {
        noticeStore.requests.push(`${method} ${path}`);
        const visible = noticeStore.items
          .filter((n) => !n.deleted)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const unread = visible.filter((n) => !n.readAt);
        const view = (n: NoticeMock) => ({
          id: n.id,
          type: n.type,
          titleKey: noticeKeys[n.type][0],
          bodyKey: noticeKeys[n.type][1],
          params: n.params,
          link: n.link,
          createdAt: n.createdAt,
          readAt: n.readAt,
        });
        if (method === 'GET' && path === '/api/notifications/unread-count') {
          return json(route, 200, { count: unread.length });
        }
        if (method === 'GET' && path === '/api/notifications/preferences') {
          return json(route, 200, noticeStore.prefs);
        }
        if (method === 'PUT' && path === '/api/notifications/preferences') {
          noticeStore.prefs = route.request().postDataJSON();
          return json(route, 200, noticeStore.prefs);
        }
        if (method === 'GET' && path === '/api/notifications') {
          const only = new URL(route.request().url()).searchParams.get('unread') === 'true';
          return json(route, 200, {
            items: (only ? unread : visible).map(view),
            page: 0,
            size: 20,
            hasNext: false,
            unreadCount: unread.length,
          });
        }
        if (method === 'POST' && path === '/api/notifications/read-all') {
          const now = new Date().toISOString();
          unread.forEach((n) => (n.readAt = now));
          return json(route, 200, { changed: unread.length });
        }
        if (method === 'POST' && path === '/api/notifications/clear') {
          visible.forEach((n) => (n.deleted = true));
          return json(route, 200, { changed: visible.length });
        }
        if (method === 'POST' && path === '/api/notifications/undo-clear') {
          const gone = noticeStore.items.filter((n) => n.deleted);
          gone.forEach((n) => (n.deleted = false));
          return json(route, 200, { changed: gone.length });
        }
        if (method === 'POST' && path === '/api/notifications/sync') {
          return json(route, 200, { changed: 0 });
        }
        const readOne = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
        if (method === 'POST' && readOne) {
          const n = noticeStore.items.find((x) => x.id === readOne[1]);
          if (!n) return json(route, 404, { code: 'NOT_FOUND', message: 'Notification not found' });
          n.readAt ??= new Date().toISOString();
          return route.fulfill({ status: 204 });
        }
        return json(route, 404, { code: 'NOT_FOUND', message: `Unmocked ${method} ${path}` });
      }

      // Questionários (Fase 27)
      if (path.startsWith('/api/quizzes')) {
        const quizCard = (q: QuizMock) => {
          const finished = quizStore.attempts
            .filter((a) => a.quizId === q.id && a.finishedAt)
            .sort((a, b) => String(b.finishedAt).localeCompare(String(a.finishedAt)))[0];
          const open = quizStore.attempts.find((a) => a.quizId === q.id && !a.finishedAt);
          const subject = state.subjects.find((x) => x.id === q.subjectId);
          return {
            id: q.id,
            title: q.title,
            subjectId: q.subjectId,
            subjectName: subject?.name,
            subjectColor: subject?.color,
            origin: q.origin,
            questionCount: q.questions.length,
            createdAt: q.createdAt,
            lastAttempt: finished
              ? {
                  id: finished.id,
                  finishedAt: finished.finishedAt,
                  total: finished.items.length,
                  correct: correctOf(finished),
                  scorePercent: scoreOf(finished),
                }
              : undefined,
            inProgressAttemptId: open?.id,
          };
        };
        const correctOf = (a: AttemptMock) =>
          a.items.filter((i) => i.chosen && i.chosen === i.question.correctId).length;
        const scoreOf = (a: AttemptMock) => Math.round((100 * correctOf(a)) / a.items.length);
        const attemptView = (a: AttemptMock) => {
          const finished = !!a.finishedAt;
          const quiz = quizStore.quizzes.find((q) => q.id === a.quizId);
          return {
            id: a.id,
            retryOf: a.retryOf,
            quizId: a.quizId,
            quizTitle: quiz?.title,
            createdAt: a.createdAt,
            finishedAt: a.finishedAt,
            total: a.items.length,
            answered: a.items.filter((i) => i.chosen).length,
            correct: correctOf(a),
            scorePercent: finished ? scoreOf(a) : undefined,
            elapsedSeconds: a.elapsedSeconds,
            byTopic: [],
            items: a.items.map((i, n) => {
              const shown = !!i.chosen || finished;
              return {
                id: i.id,
                position: n + 1,
                questionId: i.question.id,
                statement: i.question.statement,
                topic: i.question.topic,
                difficulty: 'MEDIUM',
                options: i.question.options,
                answered: !!i.chosen,
                chosenOptionId: i.chosen,
                correct: i.chosen ? i.chosen === i.question.correctId : undefined,
                correctOptionId: shown ? i.question.correctId : undefined,
                explanation: shown ? i.question.explanation : undefined,
                reported: false,
                flagged: i.flagged,
              };
            }),
          };
        };
        const newAttempt = (quizId: string, questions: QuizQuestionMock[], retryOf?: string) => {
          const a: AttemptMock = {
            id: nextId('att'),
            quizId,
            retryOf,
            createdAt: new Date().toISOString(),
            elapsedSeconds: 0,
            items: questions.map((question) => ({
              id: nextId('item'),
              question,
              flagged: false,
            })),
          };
          quizStore.attempts.push(a);
          return a;
        };
        const attemptMatch = path.match(/^\/api\/quizzes\/attempts\/([^/]+)(?:\/([a-z-]+))?$/);
        if (attemptMatch) {
          const a = quizStore.attempts.find((x) => x.id === attemptMatch[1]);
          if (!a) return json(route, 404, { code: 'NOT_FOUND', message: 'Attempt not found' });
          const action = attemptMatch[2];
          if (method === 'GET' && !action) return json(route, 200, attemptView(a));
          if (method === 'POST' && action === 'answers') {
            const item = a.items.find((i) => i.id === body.itemId);
            if (!item) return json(route, 404, { code: 'NOT_FOUND', message: 'Item not found' });
            item.chosen = String(body.optionId);
            a.elapsedSeconds = Math.max(a.elapsedSeconds, Number(body.elapsedSeconds ?? 0));
            if (a.items.every((i) => i.chosen)) a.finishedAt = new Date().toISOString();
            return json(route, 200, attemptView(a));
          }
          if (method === 'POST' && action === 'finish') {
            a.finishedAt = a.finishedAt ?? new Date().toISOString();
            a.elapsedSeconds = Math.max(a.elapsedSeconds, Number(body.elapsedSeconds ?? 0));
            return json(route, 200, attemptView(a));
          }
          if (method === 'PUT' && action === 'flag') {
            const item = a.items.find((i) => i.id === body.itemId);
            if (item) item.flagged = Boolean(body.flagged);
            return json(route, 200, attemptView(a));
          }
          if (method === 'POST' && action === 'retry') {
            const wrong = a.items.filter((i) => i.chosen && i.chosen !== i.question.correctId);
            if (wrong.length === 0) {
              return json(route, 409, { code: 'QUIZ_NOTHING_TO_RETRY', message: 'Nothing' });
            }
            const next = newAttempt(
              a.quizId,
              wrong.map((i) => i.question),
              a.id,
            );
            return json(route, 201, attemptView(next));
          }
          if (method === 'POST' && action === 'flashcards') {
            return json(route, 201, {
              deckId: String(body.deckId),
              created: a.items.filter((i) => i.chosen && i.chosen !== i.question.correctId).length,
            });
          }
        }
        if (method === 'GET' && path === '/api/quizzes') {
          return json(route, 200, quizStore.quizzes.map(quizCard));
        }
        if (method === 'GET' && path === '/api/quizzes/stats') {
          const answered = quizStore.attempts.flatMap((a) => a.items).filter((i) => i.chosen);
          const right = answered.filter((i) => i.chosen === i.question.correctId).length;
          return json(route, 200, {
            answeredThisMonth: answered.length,
            accuracyPercent: answered.length
              ? Math.round((100 * right) / answered.length)
              : undefined,
            toReview: answered.length - right,
          });
        }
        if (method === 'POST' && path === '/api/quizzes') {
          const raw = (body.questions ?? []) as {
            statement: string;
            options: string[];
            correctIndex: number;
            explanation?: string;
            topic?: string;
          }[];
          const quiz: QuizMock = {
            id: nextId('quiz'),
            title: String(body.title ?? ''),
            subjectId: body.subjectId ? String(body.subjectId) : undefined,
            origin: 'MANUAL',
            createdAt: new Date().toISOString(),
            questions: raw.map((q) => {
              const options = q.options.map((text) => ({ id: nextId('opt'), text }));
              return {
                id: nextId('q'),
                statement: q.statement,
                options,
                correctId: options[q.correctIndex]!.id,
                explanation: q.explanation ?? '',
                topic: q.topic ?? '',
              };
            }),
          };
          quizStore.quizzes.push(quiz);
          return json(route, 201, quizCard(quiz));
        }
        if (method === 'POST' && path === '/api/quizzes/review-errors') {
          const wrong = quizStore.attempts
            .flatMap((a) => a.items)
            .filter((i) => i.chosen && i.chosen !== i.question.correctId);
          if (wrong.length === 0) {
            return json(route, 409, { code: 'QUIZ_NOTHING_TO_RETRY', message: 'Nothing' });
          }
          const first = quizStore.attempts.find((a) => a.items.includes(wrong[0]!))!;
          return json(
            route,
            201,
            attemptView(
              newAttempt(
                first.quizId,
                wrong.map((i) => i.question),
              ),
            ),
          );
        }
        const quizMatch = path.match(/^\/api\/quizzes\/([^/]+)(?:\/(attempts))?$/);
        if (quizMatch && quizMatch[1] !== 'attempts') {
          const quiz = quizStore.quizzes.find((q) => q.id === quizMatch[1]);
          if (!quiz) return json(route, 404, { code: 'NOT_FOUND', message: 'Quiz not found' });
          if (method === 'GET' && !quizMatch[2]) return json(route, 200, quizCard(quiz));
          if (method === 'GET' && quizMatch[2]) {
            return json(
              route,
              200,
              quizStore.attempts
                .filter((a) => a.quizId === quiz.id)
                .map((a) => ({
                  id: a.id,
                  retryOf: a.retryOf,
                  createdAt: a.createdAt,
                  finishedAt: a.finishedAt,
                  total: a.items.length,
                  answered: a.items.filter((i) => i.chosen).length,
                  correct: correctOf(a),
                  scorePercent: a.finishedAt ? scoreOf(a) : undefined,
                })),
            );
          }
          if (method === 'POST' && quizMatch[2]) {
            return json(route, 201, attemptView(newAttempt(quiz.id, quiz.questions)));
          }
        }
      }

      // Fallback para endpoints GET não mapeados evitando 404 falso
      if (method === 'GET') {
        return json(route, 200, {});
      }

      return json(route, 404, { code: 'NOT_FOUND', message: `Unmocked ${method} ${path}` });
    },
  );

  return {
    state,
    /** Avisos do sino (Fase 29). */
    notices: {
      add(notice: Omit<NoticeMock, 'id' | 'createdAt'> & { createdAt?: string }) {
        const id = `n${noticeStore.items.length + 1}`;
        noticeStore.items.push({ id, createdAt: new Date().toISOString(), ...notice });
        return id;
      },
      requests: noticeStore.requests,
      get items() {
        return noticeStore.items;
      },
      get prefs() {
        return noticeStore.prefs;
      },
    },
    setAiMode(mode: AiMockMode) {
      aiMode = mode;
    },
    setLegalRequired(required: boolean) {
      legalRequired = required;
      state.user.legalUpdateRequired = required;
    },
  };
}
