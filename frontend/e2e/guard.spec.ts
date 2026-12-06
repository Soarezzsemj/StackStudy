import { test, expect } from '@playwright/test';
import { assertSafeBaseUrl } from './helpers/env';

// Trava de segurança: roda uma vez só (não depende de navegador nem de viewport).
test.describe('Trava de baseURL (nunca testar em produção)', () => {
  // eslint-disable-next-line no-empty-pattern -- o Playwright exige desestruturação no 1º argumento
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1366', 'roda só no projeto desktop');
  });

  test('aceita localhost e 127.0.0.1', () => {
    expect(assertSafeBaseUrl('http://localhost:5173')).toBe('http://localhost:5173');
    expect(assertSafeBaseUrl('http://127.0.0.1:5173')).toBe('http://127.0.0.1:5173');
  });

  test('bloqueia hosts de produção, mesmo com E2E_ALLOW_STAGING', () => {
    const prev = process.env.E2E_ALLOW_STAGING;
    process.env.E2E_ALLOW_STAGING = 'true';
    try {
      expect(() => assertSafeBaseUrl('https://stack-study.vercel.app')).toThrow(/produção/);
      expect(() => assertSafeBaseUrl('https://stackstudy.onrender.com')).toThrow(/produção/);
    } finally {
      if (prev === undefined) delete process.env.E2E_ALLOW_STAGING;
      else process.env.E2E_ALLOW_STAGING = prev;
    }
  });

  test('bloqueia qualquer host remoto sem a variável de staging', () => {
    const prev = process.env.E2E_ALLOW_STAGING;
    delete process.env.E2E_ALLOW_STAGING;
    try {
      expect(() => assertSafeBaseUrl('https://exemplo.com')).toThrow(/bloqueada/);
      expect(() => assertSafeBaseUrl('https://meu-staging.exemplo.com')).toThrow(/bloqueada/);
    } finally {
      if (prev !== undefined) process.env.E2E_ALLOW_STAGING = prev;
    }
  });

  test('staging só com variável explícita e host contendo "staging"', () => {
    const prev = process.env.E2E_ALLOW_STAGING;
    process.env.E2E_ALLOW_STAGING = 'true';
    try {
      expect(assertSafeBaseUrl('https://app-staging.exemplo.com')).toContain('staging');
      expect(() => assertSafeBaseUrl('https://exemplo.com')).toThrow(/bloqueada/);
    } finally {
      if (prev === undefined) delete process.env.E2E_ALLOW_STAGING;
      else process.env.E2E_ALLOW_STAGING = prev;
    }
  });
});
