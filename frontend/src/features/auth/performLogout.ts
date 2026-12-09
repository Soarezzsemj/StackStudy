import { useCallback } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { authApi } from '@/lib/api/auth';
import { invalidateSession } from '@/lib/api/client';
import { setLogoutPending } from '@/lib/api/logoutPending';
import { useAuthStore } from '@/stores/authStore';

let inFlight: Promise<boolean> | null = null;

/**
 * Única saída da conta (barra lateral, Ctrl K e tela de novo aceite).
 * Ordem: invalida refresh em andamento → cancela consultas → limpa a sessão local (nada novo sai
 * com o token) → pede o encerramento ao servidor → limpa o cache. Devolve se o servidor confirmou.
 * Sem confirmação (rede, 5xx, tempo), a sessão local sai do mesmo jeito, a marca de pendência impede
 * o bootstrap de restaurar a sessão e o login mostra o aviso.
 */
export function performLogout(queryClient: QueryClient): Promise<boolean> {
  if (!inFlight) {
    inFlight = (async () => {
      invalidateSession();
      await queryClient.cancelQueries();
      useAuthStore.getState().clear();
      let confirmed = true;
      try {
        await authApi.revokeSession();
        setLogoutPending(false);
      } catch {
        confirmed = false;
        setLogoutPending(true);
      }
      queryClient.clear();
      useAuthStore.getState().setLogoutUnconfirmed(!confirmed);
      return confirmed;
    })().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

/** Hook: sai da conta e vai para o login. */
export function useLogout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useCallback(async () => {
    await performLogout(queryClient);
    navigate('/login', { replace: true });
  }, [queryClient, navigate]);
}

/** Tenta de novo o encerramento no servidor (botão do aviso no login). */
export async function retryRevokeSession(): Promise<boolean> {
  return (await authApi.settlePendingLogout()) !== 'failed';
}
