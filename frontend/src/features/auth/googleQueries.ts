import { useQuery } from '@tanstack/react-query';
import { authApi } from '@/lib/api/auth';
import { googleApi } from '@/lib/api/google';

/** Flags públicas do cadastro (inclui `googleEnabled`); a mesma chave da tela de cadastro. */
export function useSignupConfig() {
  return useQuery({
    queryKey: ['auth', 'config'],
    queryFn: authApi.config,
    staleTime: 10 * 60_000,
  });
}

/** Pedido pendente do Google (cookie HttpOnly): vincular conta ou concluir cadastro. */
export function useGooglePending(enabled: boolean) {
  return useQuery({
    queryKey: ['auth', 'google', 'pending'],
    queryFn: googleApi.pending,
    enabled,
    retry: false,
    staleTime: Infinity,
  });
}
