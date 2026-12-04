import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

// Fase 26: altura máxima, corpo rolável e rodapé fixo (Salvar/Cancelar sempre visíveis).

function Harness({ onSave = vi.fn() }: { onSave?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Nova tarefa</Button>
      {open && (
        <Dialog
          title="Nova tarefa"
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={onSave}>Salvar</Button>
            </>
          }
        >
          {Array.from({ length: 30 }, (_, i) => (
            <label key={i} className="block">
              Campo {i + 1}
              <input />
            </label>
          ))}
        </Dialog>
      )}
    </>
  );
}

afterEach(cleanup);

describe('Dialog', () => {
  it('caps its height, scrolls only the body and keeps the footer outside the scroll', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Nova tarefa' }));
    const dialog = screen.getByRole('dialog', { name: 'Nova tarefa' });
    expect(dialog).toHaveClass('dialog-panel', 'flex', 'flex-col');

    const body = dialog.querySelector('[data-dialog-body]')!;
    expect(body).toHaveClass('overflow-y-auto', 'min-h-0', 'flex-1');
    expect(body).toContainElement(screen.getByLabelText('Campo 30'));

    const save = screen.getByRole('button', { name: 'Salvar' });
    const footer = save.closest('footer')!;
    expect(footer).toHaveClass('shrink-0');
    expect(body).not.toContainElement(save);
    expect(footer.parentElement).toBe(dialog);
    expect(footer).toContainElement(screen.getByRole('button', { name: 'Cancelar' }));
    // A sobreposição não rola: quem rola é o corpo.
    expect(dialog.parentElement).not.toHaveClass('overflow-y-auto');
  });

  it('moves focus in, Esc closes and focus goes back to the opener', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Nova tarefa' });
    await userEvent.click(opener);
    expect(screen.getByLabelText('Campo 1')).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('Tab stays inside, from the last field to the footer and back to the top', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Nova tarefa' }));
    screen.getByRole('button', { name: 'Salvar' }).focus();
    await userEvent.tab();
    const dialog = screen.getByRole('dialog', { name: 'Nova tarefa' });
    expect(within(dialog).getByRole('button', { name: 'Fechar' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Salvar' })).toHaveFocus();
  });
});
