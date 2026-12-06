import { expect, type Page } from '@playwright/test';

export interface AllowedErrorResponse {
  method?: string;
  pathname: string;
  status: number;
}

export interface CollectConsoleOptions {
  /** Permite 401 esperado em POST /api/auth/refresh quando não há sessão. Padrão: true. */
  allowAnonymousRefresh401?: boolean;
  /** Lista extra de respostas >= 400 esperadas pelo teste (ex.: senha errada, AI_BUSY). */
  allowedResponses?: AllowedErrorResponse[];
}

export interface ConsoleCollector {
  errors: string[];
  httpErrors: string[];
  assertNoErrors: () => void;
}

function isAllowedResponse(
  method: string,
  pathname: string,
  status: number,
  options: CollectConsoleOptions,
): boolean {
  if (
    options.allowAnonymousRefresh401 !== false &&
    method === 'POST' &&
    pathname === '/api/auth/refresh' &&
    status === 401
  ) {
    return true;
  }

  return (options.allowedResponses ?? []).some(
    (rule) =>
      rule.status === status &&
      rule.pathname === pathname &&
      (!rule.method || rule.method.toUpperCase() === method.toUpperCase()),
  );
}

/**
 * Registra erros de console, exceções não tratadas, falhas de rede e respostas HTTP >= 400.
 * Nunca registra cookies, tokens ou corpo das respostas.
 */
export function collectConsole(
  page: Page,
  options: CollectConsoleOptions = {},
): ConsoleCollector {
  const errors: string[] = [];
  const httpErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // O navegador emite console.error genérico para respostas 401/5xx de fetch;
      // o filtro real de status HTTP fica no listener de response abaixo.
      if (
        text.includes('Failed to load resource: the server responded with a status of') &&
        (options.allowAnonymousRefresh401 !== false || (options.allowedResponses?.length ?? 0) > 0)
      ) {
        return;
      }
      errors.push(`[console.error] ${text}`);
    }
  });

  page.on('pageerror', (err) => {
    errors.push(`[pageerror] ${err.message}`);
  });

  page.on('requestfailed', (req) => {
    const failureText = req.failure()?.errorText ?? 'unknown';
    if (failureText === 'net::ERR_ABORTED') return;
    errors.push(`[requestfailed] ${req.method()} ${new URL(req.url()).pathname} (${failureText})`);
  });

  page.on('response', (res) => {
    const status = res.status();
    if (status < 400) return;

    const req = res.request();
    const method = req.method();
    const pathname = new URL(res.url()).pathname;

    if (isAllowedResponse(method, pathname, status, options)) {
      return;
    }

    httpErrors.push(`HTTP ${status} ${method} ${pathname}`);
  });

  return {
    errors,
    httpErrors,
    assertNoErrors() {
      expect(
        [...errors, ...httpErrors],
        'Não deve haver erros de console, rede ou HTTP >= 400 inesperados',
      ).toEqual([]);
    },
  };
}
