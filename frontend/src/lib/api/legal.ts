import { apiRequest } from './client';
import type { User } from './types';
import { useAuthStore } from '@/stores/authStore';

// Novo aceite dos Termos de Uso e da Política de Privacidade (Fase 23). As versões enviadas são as
// dos arquivos publicados (documents.ts); o servidor confere que são as vigentes.

export interface LegalAcceptInput {
  termsVersion: string;
  privacyVersion: string;
  acceptTerms: boolean;
  confirmAge: boolean;
}

export const legalApi = {
  accept: async (input: LegalAcceptInput): Promise<User> => {
    const user = await apiRequest<User>('/me/legal/accept', { method: 'POST', body: input });
    const token = useAuthStore.getState().accessToken;
    if (token) useAuthStore.getState().setSession(token, user);
    return user;
  },
};
