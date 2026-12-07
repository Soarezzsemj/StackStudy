import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { AiConsent } from '@/lib/api/ai';
import type { Semester, Subject } from '@/lib/api/stack';
import type { StudyPlan, StudyPlanConfig } from '@/lib/api/studyPlan';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { localToday } from './studyPlanLogic';

// Plano de estudo (Fase 20): formulário, prévia por dia, edição e "Criar tarefas" com confirmação.

const semester: Semester = {
  id: 'sem1',
  name: '2026.2',
  startDate: '2026-08-01',
  endDate: '2027-01-30',
  archived: false,
  current: true,
};
const history: Subject = {
  id: 'sub1',
  semesterId: 'sem1',
  name: 'História',
  credits: 4,
  color: '#6aa7ff',
  status: 'IN_PROGRESS',
  pendingTasks: 0,
};

const config: StudyPlanConfig = {
  simpleAllowed: true,
  fullAllowed: false,
  simpleCost: 2,
  fullCost: 3,
  maxDays: 120,
  maxTopics: 12,
  maxTasksPerRequest: 2,
  maxItems: 400,
};

const consent: AiConsent = {
  version: '0.1',
  text: '# Uso',
  draft: false,
  status: { version: '0.1', accepted: true },
};

const plan: StudyPlan = {
  id: 'p1',
  subjectId: 'sub1',
  title: 'História',
  version: 'SIMPLE',
  startDate: '2026-12-01',
  examDate: '2026-12-04',
  minutesPerDay: 60,
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  usedSchedule: false,
  usedSemester: false,
  createdAt: '2026-11-30T10:00:00Z',
  updatedAt: '2026-11-30T10:00:00Z',
  days: [
    {
      date: '2026-12-01',
      minutes: 60,
      items: [{ id: 'i1', kind: 'STUDY', topic: 'Brasil Colônia', minutes: 60, weak: false }],
    },
    {
      date: '2026-12-02',
      minutes: 60,
      items: [{ id: 'i2', kind: 'STUDY', topic: 'Império', minutes: 60, weak: false }],
    },
    {
      date: '2026-12-03',
      minutes: 60,
      items: [
        { id: 'i3', kind: 'FINAL_REVIEW', topic: 'Brasil Colônia', minutes: 30, weak: false },
        {
          id: 'i4',
          kind: 'FINAL_REVIEW',
          topic: 'Império',
          minutes: 30,
          weak: false,
          taskId: 't9',
        },
      ],
    },
  ],
  usage: { used: 2, limit: 10, remaining: 8, renewsAt: '2026-12-01T03:00:00Z' },
};

function setup(path: string, handlers: Parameters<typeof mockApi>[0] = {}) {
  useAuthStore.getState().setSession('token', { ...testUser, aiEnabled: true });
  const fetchMock = mockApi({
    'GET /api/semesters': () => jsonResponse(200, [semester]),
    'GET /api/subjects': () => jsonResponse(200, [history]),
    'GET /api/ai/consent': () => jsonResponse(200, consent),
    'GET /api/ai/study-plans/config': () => jsonResponse(200, config),
    'GET /api/ai/study-plans/topics': () =>
      jsonResponse(200, [{ topic: 'Era Vargas', answers: 9, accuracyPercent: 30, weak: true }]),
    ...handlers,
  });
  const utils = renderWithProviders(routes, { initialEntries: [path] });
  return { ...utils, fetchMock };
}

function bodyOf(fetchMock: ReturnType<typeof mockApi>, method: string, part: string) {
  const call = fetchMock.mock.calls.find(
    ([url, init]) => (init?.method ?? 'GET') === method && String(url).includes(part),
  );
  return JSON.parse(String(call![1]!.body));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Plano de estudo', () => {
  it('valida o formulário, gera com tópicos sugeridos e digitados e mostra a prévia', async () => {
    const user = userEvent.setup();
    const { fetchMock } = setup('/flashcards/plan', {
      'GET /api/ai/study-plans': () => jsonResponse(200, []),
      'POST /api/ai/study-plans': () => jsonResponse(201, plan),
      'GET /api/ai/study-plans/p1': () => jsonResponse(200, plan),
    });
    expect(await screen.findByText('Nenhum plano ainda')).toBeInTheDocument();
    // Completa bloqueada no plano atual.
    expect(screen.getByRole('radio', { name: /Completo/ })).toBeDisabled();
    expect(screen.getByText('Disponível no plano Pro.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Gerar plano/ }));
    expect(await screen.findByText('Escolha a matéria.')).toBeInTheDocument();
    expect(screen.getByText('Escolha ou digite pelo menos um tópico.')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => init?.method === 'POST' && !String(url).includes('/notifications/'),
      ),
    ).toBe(false);

    await user.selectOptions(screen.getByLabelText('Matéria'), 'sub1');
    const exam = new Date(Date.now() + 10 * 86_400_000);
    const examDate = localToday(exam);
    fireEvent.change(screen.getByLabelText('Data da prova'), { target: { value: examDate } });
    await user.click(await screen.findByRole('button', { name: /Era Vargas/ }));
    await user.type(screen.getByLabelText('Novo tópico'), 'Império{Enter}');
    expect(screen.getByRole('button', { name: 'Tirar Império' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gerar plano (usa 2)' }));

    await waitFor(() =>
      expect(bodyOf(fetchMock, 'POST', '/api/ai/study-plans')).toEqual({
        subjectId: 'sub1',
        examDate,
        hoursPerDay: 2,
        weekdays: [1, 2, 3, 4, 5],
        topics: ['Era Vargas', 'Império'],
        version: 'SIMPLE',
        useSchedule: false,
        useSemester: false,
      }),
    );
    expect(await screen.findByText('Plano · História')).toBeInTheDocument();
    expect(screen.getAllByTestId('plan-item')).toHaveLength(4);
    expect(screen.getAllByText('Revisão final')).not.toHaveLength(0);
  });

  it('tarefas só depois de confirmar, com limite por vez; bloco com tarefa não repete', async () => {
    const user = userEvent.setup();
    const { fetchMock } = setup('/flashcards/plan/p1', {
      'GET /api/ai/study-plans': () =>
        jsonResponse(200, [
          {
            id: 'p1',
            title: 'História',
            version: 'SIMPLE',
            examDate: '2026-12-04',
            itemCount: 4,
            tasksCreated: 1,
            createdAt: '2026-11-30T10:00:00Z',
          },
        ]),
      'GET /api/ai/study-plans/p1': () => jsonResponse(200, plan),
      'POST /api/ai/study-plans/p1/tasks': () =>
        jsonResponse(201, { created: 2, skipped: 0, plan }),
    });
    expect(await screen.findByText('Plano · História')).toBeInTheDocument();
    // O bloco que já virou tarefa não tem caixa de seleção.
    expect(screen.getByText('Tarefa criada')).toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', { name: /Escolher Império para criar tarefa/ }),
    ).toBeInTheDocument();
    const boxes = screen.getAllByRole('checkbox', { name: /para criar tarefa/ });
    expect(boxes).toHaveLength(3);

    await user.click(boxes[0]!);
    await user.click(boxes[1]!);
    await user.click(boxes[2]!);
    // 3 passa do limite (2): botão desligado e aviso.
    expect(screen.getByRole('button', { name: 'Criar tarefas (3)' })).toBeDisabled();
    expect(screen.getByText('Escolha no máximo 2 blocos por vez.')).toBeInTheDocument();
    await user.click(boxes[2]!);

    await user.click(screen.getByRole('button', { name: 'Criar tarefas (2)' }));
    // Primeiro clique só pede confirmação: nada enviado.
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes('/study-plans/p1/tasks')),
    ).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmar: criar 2 tarefas' }));
    await waitFor(() =>
      expect(bodyOf(fetchMock, 'POST', '/study-plans/p1/tasks')).toEqual({
        items: [
          { itemId: 'i1', title: 'Estudar: Brasil Colônia' },
          { itemId: 'i2', title: 'Estudar: Império' },
        ],
      }),
    );
    expect(await screen.findByText('2 tarefas criadas na The Stack.')).toBeInTheDocument();
  });

  it('editar e salvar manda a lista inteira; com alteração pendente não cria tarefas', async () => {
    const user = userEvent.setup();
    const { fetchMock } = setup('/flashcards/plan/p1', {
      'GET /api/ai/study-plans': () => jsonResponse(200, []),
      'GET /api/ai/study-plans/p1': () => jsonResponse(200, plan),
      'PUT /api/ai/study-plans/p1/items': () => jsonResponse(200, plan),
    });
    const list = await screen.findByRole('list', { name: 'Dias do plano' });
    await user.click(within(list).getAllByRole('button', { name: 'Tirar o bloco Império' })[0]!);
    await user.click(screen.getAllByRole('checkbox', { name: /para criar tarefa/ })[0]!);
    expect(screen.getByRole('button', { name: 'Criar tarefa (1)' })).toBeDisabled();
    expect(screen.getByText('Salve as alterações antes de criar tarefas.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() =>
      expect(bodyOf(fetchMock, 'PUT', '/study-plans/p1/items').items).toHaveLength(3),
    );
  });
});
