import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { mockFetch, testUser } from '@/test/utils';
import { NotebooksExport } from './NotebooksExport';

describe('Exportar cadernos (.zip)', () => {
  it('baixa o arquivo com o nome que o servidor mandou', async () => {
    useAuthStore.getState().setSession('token', testUser);
    const fetchMock = mockFetch(
      async () =>
        new Response(new Blob(['PK']), {
          status: 200,
          headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="stackstudy-cadernos-2026-11-29.zip"',
          },
        }),
    );
    const createObjectURL = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <QueryClientProvider client={new QueryClient()}>
        <NotebooksExport />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Exportar cadernos (.zip)' }));

    expect(await screen.findByText('Arquivo baixado.')).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0]![0])).toBe('/api/notes/export');
    await waitFor(() => expect(click).toHaveBeenCalled());
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe('stackstudy-cadernos-2026-11-29.zip');
  });
});
