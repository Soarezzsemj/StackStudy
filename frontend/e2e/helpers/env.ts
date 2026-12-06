import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BLOCKED_PRODUCTION_HOSTS = new Set(['stack-study.vercel.app', 'stackstudy.onrender.com']);

/**
 * Carrega variáveis de `frontend/.env.e2e` se o arquivo existir, sem sobrescrever
 * variáveis já definidas no ambiente e sem imprimir valores sensíveis.
 */
export function loadE2eEnv(cwd = process.cwd()): void {
  const envPath = resolve(cwd, '.env.e2e');
  if (!existsSync(envPath)) return;

  const content = readFileSync(envPath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined && value !== '') {
      process.env[key] = value;
    }
  }
}

/**
 * Trava de segurança: aborta imediatamente se a baseURL não for localhost/127.0.0.1.
 * Hosts de produção são sempre bloqueados. Staging só é permitido com
 * E2E_ALLOW_STAGING=true e hostname contendo "staging".
 */
export function assertSafeBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`[E2E SECURITY] baseURL inválida: "${rawUrl}"`);
  }

  const host = parsed.hostname.toLowerCase();

  if (BLOCKED_PRODUCTION_HOSTS.has(host)) {
    throw new Error(`[E2E SECURITY] Execução bloqueada: host de produção "${host}" é proibido.`);
  }

  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (isLocal) {
    return rawUrl;
  }

  const allowStaging = process.env.E2E_ALLOW_STAGING === 'true';
  if (allowStaging && host.includes('staging')) {
    return rawUrl;
  }

  throw new Error(
    `[E2E SECURITY] Execução bloqueada: baseURL "${rawUrl}" não é localhost/127.0.0.1` +
      (allowStaging ? ' nem contém "staging".' : ' (e E2E_ALLOW_STAGING!=true).'),
  );
}

/** Senha descartável gerada na hora: com a API simulada qualquer valor serve, e nada fica em arquivo. */
const MOCK_PASSWORD = `mock-${randomUUID()}`;

/** Retorna credenciais de teste para Fase A/B sem expor valores reais no código. */
export function getE2eCredentials(): { email: string; password: string } {
  return {
    email: process.env.E2E_USER || 'e2e-mock@localhost.local',
    password: process.env.E2E_PASSWORD || MOCK_PASSWORD,
  };
}
