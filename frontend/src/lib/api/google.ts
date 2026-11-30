import { apiRequest } from './client';
import { API_URL } from './config';
import type { AuthResponse, User } from './types';
import { useAuthStore } from '@/stores/authStore';

// Login e cadastro com Google (Fase 21). O fluxo OAuth é todo no servidor: o navegador vai para
// /api/auth/google/start e volta para o app. Pedidos pendentes (vincular conta existente, concluir
// cadastro) ficam num cookie HttpOnly; o app só lê o resumo e confirma.

export type GooglePurpose = 'LINK' | 'SIGNUP';

export interface GooglePending {
  purpose: GooglePurpose;
  email: string;
  name?: string;
  minAge?: number;
  termsVersion: string;
  privacyVersion: string;
}

export interface GoogleSignupInput {
  name: string;
  acceptTerms: boolean;
  confirmAge: boolean;
  locale: string;
}

export interface LinkedIdentity {
  id: string;
  provider: 'GOOGLE';
  /** E-mail do Google no momento do vínculo. */
  email: string;
  createdAt: string;
}

export interface SignInMethods {
  hasPassword: boolean;
  /** Login com Google ligado (dá para vincular). */
  googleAvailable: boolean;
  identities: LinkedIdentity[];
}

/** Endereço que começa o fluxo (com o convite, vincula à conta logada). */
export function googleStartUrl(linkTicket?: string): string {
  const base = `${API_URL}/auth/google/start`;
  return linkTicket ? `${base}?link=${encodeURIComponent(linkTicket)}` : base;
}

function keep(data: AuthResponse): User {
  useAuthStore.getState().setSession(data.accessToken, data.user);
  return data.user;
}

export const googleApi = {
  pending: () => apiRequest<GooglePending>('/auth/google/pending', { auth: false }),
  confirmLink: async (password: string) =>
    keep(
      await apiRequest<AuthResponse>('/auth/google/pending/confirm-link', {
        method: 'POST',
        body: { password },
        auth: false,
      }),
    ),
  completeSignup: async (input: GoogleSignupInput) =>
    keep(
      await apiRequest<AuthResponse>('/auth/google/pending/complete-signup', {
        method: 'POST',
        body: input,
        auth: false,
      }),
    ),
  cancel: () => apiRequest<void>('/auth/google/pending/cancel', { method: 'POST', auth: false }),
  methods: () => apiRequest<SignInMethods>('/me/identities'),
  linkTicket: () =>
    apiRequest<{ ticket: string }>('/me/identities/google/link', { method: 'POST' }),
  unlink: (id: string) => apiRequest<void>(`/me/identities/${id}`, { method: 'DELETE' }),
  setInitialPassword: async (newPassword: string) => {
    const user = await apiRequest<User>('/me/password/initial', {
      method: 'POST',
      body: { newPassword },
    });
    const token = useAuthStore.getState().accessToken;
    if (token) useAuthStore.getState().setSession(token, user);
    return user;
  },
};
