import { test } from '@playwright/test';

test.describe('Fases futuras (pendentes de implementação)', () => {
  test.fixme(
    true,
    'Fase 27: fluxo completo de Questionários standalone e revisão de tentativas será habilitado quando a Fase 27 existir.',
  );

  test('Questionários (Fase 27)', async () => {
    // Aguardando Fase 27
  });

  test.fixme(
    true,
    'Fase 29: sino de notificações na barra superior será testado quando a Fase 29 existir.',
  );

  test('Sino de notificações (Fase 29)', async () => {
    // Aguardando Fase 29
  });

  test.fixme(
    true,
    'Fase 30: timer persistente global na barra de status será testado quando a Fase 30 existir.',
  );

  test('Timer global (Fase 30)', async () => {
    // Aguardando Fase 30
  });
});
