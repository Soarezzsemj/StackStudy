import { test } from '@playwright/test';

// A Fase 29 (sino de avisos) tem testes reais em notificacoes.spec.ts.
test.describe('Fases futuras (pendentes de implementação)', () => {
  test.fixme(
    true,
    'Fase 30: timer persistente global na barra de status será testado quando a Fase 30 existir.',
  );

  test('Timer global (Fase 30)', async () => {
    // Aguardando Fase 30
  });
});
