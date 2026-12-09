import { apiRequest, refreshSession } from './client';
import { wakeServer } from './wake';
import type { AuthResponse, User } from './types';
import { useAuthStore } from '@/stores/authStore';
import { isGoogleHandoff, isLogoutPending, setLogoutPending } from './logoutPending';

/** Tempo máximo para o servidor confirmar o encerramento da sessão. */
export const LOGOUT_TIMEOUT_MS = 10_000;

export interface LoginInput {
  email: string;
  password: string;
}

export type StudyArea =
  | 'TECH_EXACT'
  | 'HEALTH'
  | 'LAW'
  | 'HUMANITIES'
  | 'BUSINESS'
  | 'ARTS_DESIGN'
  | 'OTHER';

export type FocusRhythm = 'POMODORO_25_5' | 'POMODORO_50_10' | 'FREE';

/** Cadastro em 3 passos, enviado de uma vez no fim. */
export interface SignupInput extends LoginInput {
  name: string;
  nickname: string;
  area: StudyArea;
  course?: string;
  period?: string;
  institution?: string;
  weeklyGoalHours: number;
  focusRhythm: FocusRhythm;
  deadlineReminders: boolean;
  followRoadmap?: string;
  roomsVisible: boolean;
  acceptTerms: boolean;
  confirmAge: boolean;
  locale: string;
}

/** Sessão aberta ou "verifique seu e-mail" (com a verificação ligada). */
export type SignupResult = { kind: 'session'; user: User } | { kind: 'verify' };

export interface SignupConfig {
  googleEnabled: boolean;
  emailVerificationEnabled: boolean;
  profilePhotoEnabled: boolean;
  minAge?: number;
  termsVersion: string;
  privacyVersion: string;
}

export interface RoadmapSuggestion {
  slug: string;
  title: string;
  area: string;
}

export type SettleResult = 'none' | 'revoked' | 'failed';
let settleInFlight: Promise<SettleResult> | null = null;

/** Só para testes. */
export function __resetAuthForTests() {
  settleInFlight = null;
}

export const authApi = {
  /**
   * Antes de abrir OUTRA sessão (login, cadastro, e-mail verificado, Google) e no bootstrap: se o último
   * logout não foi confirmado, tenta encerrá-lo (o cookie de refresh ainda é o antigo). Uma promise só
   * enquanto pendente: quem chega depois espera a mesma e nunca dispara outro `POST /logout` (um
   * Set-Cookie de remoção tardio apagaria o cookie da sessão nova).
   *  - 'revoked': deu certo; marca e aviso somem na hora.
   *  - 'failed': marca e aviso ficam até a autenticação nova ter sucesso (`setSession` apaga a marca
   *    sem chamar o servidor) e o bootstrap segue sem restaurar a sessão.
   */
  settlePendingLogout(): Promise<SettleResult> {
    if (settleInFlight) return settleInFlight;
    if (!isLogoutPending()) return Promise.resolve('none');
    const promise: Promise<SettleResult> = (async (): Promise<SettleResult> => {
      try {
        await authApi.revokeSession();
        setLogoutPending(false);
        useAuthStore.getState().setLogoutUnconfirmed(false);
        return 'revoked';
      } catch {
        // Uma sessão nova aberta no meio tempo já apagou a marca: sem aviso à toa.
        if (isLogoutPending()) useAuthStore.getState().setLogoutUnconfirmed(true);
        return 'failed';
      }
    })().finally(() => {
      if (settleInFlight === promise) settleInFlight = null;
    });
    settleInFlight = promise;
    return promise;
  },

  async login(input: LoginInput): Promise<User> {
    await authApi.settlePendingLogout();
    const data = await apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: input,
      auth: false,
    });
    useAuthStore.getState().setSession(data.accessToken, data.user);
    return data.user;
  },

  async register(input: SignupInput): Promise<SignupResult> {
    await authApi.settlePendingLogout();
    const data = await apiRequest<AuthResponse | { status: 'VERIFICATION_SENT' }>(
      '/auth/register',
      { method: 'POST', body: input, auth: false },
    );
    if ('status' in data) return { kind: 'verify' };
    useAuthStore.getState().setSession(data.accessToken, data.user);
    return { kind: 'session', user: data.user };
  },

  async verifyEmail(token: string): Promise<User> {
    await authApi.settlePendingLogout();
    const data = await apiRequest<AuthResponse>('/auth/verify-email', {
      method: 'POST',
      body: { token },
      auth: false,
    });
    useAuthStore.getState().setSession(data.accessToken, data.user);
    return data.user;
  },

  /** Flags e versões do cadastro (público). */
  config: () => apiRequest<SignupConfig>('/auth/config', { auth: false }),

  /** Roadmap sugerido para a área e o curso (público); sem sugestão, null. */
  async suggestRoadmap(area: string, course: string): Promise<RoadmapSuggestion | null> {
    const q = new URLSearchParams({ area, course }).toString();
    const data = await apiRequest<RoadmapSuggestion | undefined>('/roadmaps/suggest?' + q, {
      auth: false,
    });
    return data ?? null;
  },

  /**
   * Pede ao servidor para encerrar a sessão (só o cookie de refresh, sem token) e apagar o cookie.
   * Rejeita em rede, 5xx e tempo esgotado. Quem limpa o store é o `performLogout`.
   */
  async revokeSession(): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOGOUT_TIMEOUT_MS);
    try {
      await apiRequest<void>('/auth/logout', {
        method: 'POST',
        auth: false,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  },

  me: () => apiRequest<User>('/me'),

  /**
   * Restaura a sessão ao carregar a página, usando o cookie de refresh.
   * Antes, espera o wake-up ping (se configurado): assim o refresh não cai num backend dormindo
   * nem estoura o tempo do rewrite, o que deslogaria o usuário à toa.
   */
  async bootstrap() {
    await wakeServer();
    // Um logout anterior não confirmou no servidor: não restaura a sessão sem a pessoa saber.
    if (isLogoutPending()) {
      // Volta do Google já autenticada: a marca era de antes do desvio; a sessão nova vale e a
      // marca sai sem chamar o servidor (revogar agora derrubaria a sessão nova).
      const backFromGoogle =
        isGoogleHandoff() && new URLSearchParams(window.location.search).get('login') === 'google';
      if (backFromGoogle) {
        setLogoutPending(false);
        useAuthStore.getState().setLogoutUnconfirmed(false);
      } else {
        await authApi.settlePendingLogout();
        // Um login que andou junto pode ter aberto a sessão nova: não a derruba.
        if (useAuthStore.getState().status === 'unknown') useAuthStore.getState().clear();
        return null;
      }
    }
    return refreshSession();
  },
};
