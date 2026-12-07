import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// Perfil › Avisos: um interruptor por tipo (tudo ligado de início) e avisos do navegador desligados.

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Perfil › Avisos', () => {
  it('lista os 4 tipos ligados e salva ao desligar um', async () => {
    useAuthStore.getState().setSession('token', testUser);
    const save = vi.fn((init?: RequestInit) => jsonResponse(200, JSON.parse(String(init?.body))));
    mockApi({ 'PUT /api/notifications/preferences': save });
    renderWithProviders(routes, { initialEntries: ['/profile'] });

    const dueSoon = await screen.findByRole('checkbox', { name: /Prazos em breve/ });
    expect(dueSoon).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Flashcards prontos' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Questionário pronto' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Meta da semana batida' })).toBeChecked();
    // Avisos do navegador: desligado por padrão.
    expect(screen.getByRole('checkbox', { name: 'Avisos do navegador' })).not.toBeChecked();

    await userEvent.setup().click(dueSoon);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String((save.mock.calls[0] as unknown as [RequestInit])[0].body));
    expect(body).toEqual({ cardsReady: true, quizReady: true, dueSoon: false, goalReached: true });
  });
});
