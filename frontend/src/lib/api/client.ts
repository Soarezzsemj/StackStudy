import { useAuthStore } from '@/stores/authStore';
import { API_URL, RETRY_DELAYS_MS, RETRYABLE_STATUS } from './config';
import { sleep, trackSlow } from './slow';
import type { ApiErrorBody, AuthResponse, FieldProblem } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: FieldProblem[];

  constructor(status: number, body: Partial<ApiErrorBody>) {
    super(body.message ?? `Request failed with status ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.code ?? (status === 0 ? 'NETWORK_ERROR' : 'UNKNOWN');
    this.details = body.details ?? [];
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /**
   * Corpo cru (arquivo), em vez de JSON: vai como `application/octet-stream`, com cabeçalhos extras
   * (ex.: `X-File-Name`). Usado no envio de material da Fase 19.
   */
  raw?: { body: Blob; headers?: Record<string, string> };
  /** Envia o access token e renova sozinho no 401. Padrão: true. */
  auth?: boolean;
  signal?: AbortSignal;
}

/** Caminho relativo à API: `/me` vira `/api/me`. */
export function apiUrl(path: string) {
  return `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

async function rawRequest(path: string, options: RequestOptions, token: string | null) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.raw) {
    headers['Content-Type'] = 'application/octet-stream';
    Object.assign(headers, options.raw.headers);
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(apiUrl(path), {
      method: options.method ?? 'GET',
      headers,
      body: options.raw
        ? options.raw.body
        : options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
      credentials: 'include',
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, { code: 'NETWORK_ERROR', message: 'Network error' });
  }
}

/**
 * Faz a requisição e, só para GET, tenta de novo com backoff em falha de rede ou 502/503/504
 * (servidor dormindo ou em deploy). POST/PUT/DELETE nunca repetem: podem ter efeito colateral.
 */
async function sendWithRetry(path: string, options: RequestOptions, token: string | null) {
  const retryable = (options.method ?? 'GET') === 'GET';
  for (let attempt = 0; ; attempt++) {
    const canRetry = retryable && attempt < RETRY_DELAYS_MS.length;
    try {
      const res = await rawRequest(path, options, token);
      if (!canRetry || !RETRYABLE_STATUS.has(res.status)) return res;
    } catch (err) {
      if (!canRetry || !(err instanceof ApiError && err.status === 0)) throw err;
    }
    await sleep(RETRY_DELAYS_MS[attempt]!, options.signal);
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    // Corpo que não é JSON (ex.: página de erro do proxy).
    data = undefined;
  }
  if (!res.ok) throw new ApiError(res.status, (data ?? {}) as Partial<ApiErrorBody>);
  return data as T;
}

let refreshInFlight: Promise<string | null> | null = null;
/** Sobe a cada logout: refresh iniciado numa geração antiga nunca grava sessão. */
let sessionGeneration = 0;

/**
 * Chamado pelo logout: invalida refresh em andamento (o resultado será descartado) e impede que uma
 * requisição com 401 em voo abra um refresh novo e reautentique.
 */
export function invalidateSession() {
  sessionGeneration++;
  refreshInFlight = null;
}

/**
 * Troca o cookie de refresh por um novo access token.
 * Chamadas ao mesmo tempo usam uma só requisição, porque o backend troca o token a cada refresh
 * e trata reuso como roubo. Por isso o refresh nunca é repetido automaticamente.
 */
export function refreshSession(): Promise<string | null> {
  if (!refreshInFlight) {
    const generation = sessionGeneration;
    const promise: Promise<string | null> = trackSlow(
      (async () => {
        try {
          const res = await rawRequest('/auth/refresh', { method: 'POST' }, null);
          // Logout no meio do caminho: o resultado não vale (nem para entrar, nem para derrubar).
          if (generation !== sessionGeneration) return null;
          // Muitas tentativas (429): não desloga; a sessão continua e o próximo pedido tenta de novo.
          if (res.status === 429) return null;
          if (!res.ok) {
            useAuthStore.getState().clear('expired');
            return null;
          }
          const data = (await res.json()) as AuthResponse;
          if (generation !== sessionGeneration) return null;
          useAuthStore.getState().setSession(data.accessToken, data.user);
          return data.accessToken;
        } catch {
          if (generation !== sessionGeneration) return null;
          // Sem rede: quem já estava logado continua (o aviso de offline aparece); só no primeiro
          // carregamento, sem sessão conhecida, vai para o login.
          if (useAuthStore.getState().status !== 'authenticated') useAuthStore.getState().clear();
          return null;
        }
      })(),
    ).finally(() => {
      // Só solta o seu próprio registro (um logout pode ter aberto outro refresh depois).
      if (refreshInFlight === promise) refreshInFlight = null;
    });
    refreshInFlight = promise;
  }
  return refreshInFlight;
}

/** Envia com o token e, no 401, renova a sessão uma vez e repete. */
async function authorized(path: string, options: RequestOptions): Promise<Response> {
  const useAuth = options.auth ?? true;
  const token = useAuth ? useAuthStore.getState().accessToken : null;
  const generation = sessionGeneration;
  let res = await sendWithRetry(path, options, token);

  if (res.status === 401 && useAuth) {
    // Saiu da conta com a requisição em voo: não renova (reautenticaria a pessoa).
    if (generation !== sessionGeneration) return res;
    const fresh = await refreshSession();
    if (!fresh || generation !== sessionGeneration) return res;
    res = await sendWithRetry(path, options, fresh);
    if (res.status === 401 && generation === sessionGeneration) {
      useAuthStore.getState().clear('expired');
    }
  }
  return res;
}

async function request<T>(path: string, options: RequestOptions): Promise<T> {
  return parse<T>(await authorized(path, options));
}

/** Nome do arquivo do `Content-Disposition` (`filename*` em UTF-8 tem preferência). */
export function fileNameFromDisposition(header: string | null): string | undefined {
  if (!header) return undefined;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      // Codificação inválida: tenta o nome simples.
    }
  }
  return /filename="([^"]+)"/i.exec(header)?.[1];
}

/**
 * GET de um arquivo (exportações .md e .zip): devolve o conteúdo e o nome sugerido pelo servidor.
 * Erros seguem o formato JSON de sempre.
 */
export function apiDownload(path: string): Promise<{ blob: Blob; fileName?: string }> {
  return trackSlow(
    (async () => {
      const res = await authorized(path, {});
      if (!res.ok) return parse<never>(res);
      return {
        blob: await res.blob(),
        fileName: fileNameFromDisposition(res.headers.get('Content-Disposition')),
      };
    })(),
  );
}

/** Entrega um arquivo baixado ao usuário (link temporário). */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Requisição JSON para a API (`path` relativo, ex.: `/me`). No 401, renova a sessão uma vez e
 * tenta de novo. Se demorar, mostra o aviso de servidor acordando.
 */
export function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return trackSlow(request<T>(path, options));
}

/**
 * Envia um arquivo como corpo cru (POST, nunca repetido). O nome vai em `X-File-Name`, codificado
 * como URL (cabeçalho só aceita ASCII).
 */
export function apiUpload<T>(path: string, file: Blob, fileName: string): Promise<T> {
  return apiRequest<T>(path, {
    method: 'POST',
    raw: { body: file, headers: { 'X-File-Name': encodeURIComponent(fileName) } },
  });
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => apiRequest<T>(path, { signal }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};

/** Só para testes: limpa o estado do módulo. */
export function __resetClientForTests() {
  refreshInFlight = null;
  sessionGeneration = 0;
}
