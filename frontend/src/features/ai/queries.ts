import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { aiApi } from '@/lib/api/ai';
import { useTimeZone } from '@/lib/useTimeZone';
import { useAuthStore } from '@/stores/authStore';

export const aiKeys = {
  all: ['ai'] as const,
  usage: (tz: string) => ['ai', 'usage', tz] as const,
  consent: ['ai', 'consent'] as const,
};

/** A IA aparece para este usuário? (vem do perfil: AI_ENABLED + lista de convidados) */
export function useAiEnabled(): boolean {
  return useAuthStore((s) => s.status === 'authenticated' && s.user?.aiEnabled === true);
}

/**
 * Uso do mês. Só consulta com a IA ligada para o usuário (senão a rota é 404). Cache de 5 min e
 * sem refazer ao focar a aba: a barra lateral não deve acordar o servidor à toa. Gerar, aceitar ou
 * revogar invalida na hora.
 */
export function useAiUsage() {
  const enabled = useAiEnabled();
  const tz = useTimeZone();
  return useQuery({
    queryKey: aiKeys.usage(tz),
    queryFn: () => aiApi.usage(tz),
    enabled,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useAiConsent(enabled = true) {
  const aiEnabled = useAiEnabled();
  return useQuery({
    queryKey: aiKeys.consent,
    queryFn: aiApi.consent,
    enabled: aiEnabled && enabled,
    staleTime: 10 * 60_000,
  });
}

export function useAcceptAiConsent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (version: string) => aiApi.accept(version),
    onSettled: () => qc.invalidateQueries({ queryKey: aiKeys.all }),
  });
}

export function useRevokeAiConsent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: aiApi.revoke,
    onSettled: () => qc.invalidateQueries({ queryKey: aiKeys.all }),
  });
}
