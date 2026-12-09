import { create } from 'zustand';
import type { User } from '@/lib/api/types';
import { setLogoutPending } from '@/lib/api/logoutPending';

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous';

interface AuthState {
  status: AuthStatus;
  /** Access token só em memória; o refresh token fica num cookie HttpOnly. */
  accessToken: string | null;
  user: User | null;
  setSession: (accessToken: string, user: User) => void;
  /** Atualiza o perfil sem mexer no token (Perfil e preferências). */
  setUser: (user: User) => void;
  /**
   * Sai da sessão. 'expired' = caiu sozinha (refresh falhou com a pessoa usando o app): o login
   * mostra "Sua sessão expirou".
   */
  clear: (reason?: 'expired') => void;
  /** A última sessão terminou por expirar (não por logout). */
  sessionExpired: boolean;
  /** O logout não conseguiu encerrar a sessão no servidor (o login avisa e oferece tentar de novo). */
  logoutUnconfirmed: boolean;
  setLogoutUnconfirmed: (value: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'unknown',
  accessToken: null,
  user: null,
  sessionExpired: false,
  logoutUnconfirmed: false,
  setLogoutUnconfirmed: (value) => set({ logoutUnconfirmed: value }),
  setSession: (accessToken, user) => {
    // Nova sessão aberta: a marca de "logout pendente" da anterior não vale mais.
    setLogoutPending(false);
    set({
      status: 'authenticated',
      accessToken,
      user,
      sessionExpired: false,
      logoutUnconfirmed: false,
    });
  },
  setUser: (user) => set({ user }),
  clear: (reason) =>
    set((s) => ({
      status: 'anonymous',
      accessToken: null,
      user: null,
      // Só conta como "expirou" se havia alguém logado (não no primeiro carregamento).
      sessionExpired: reason === 'expired' && s.status === 'authenticated',
    })),
}));
