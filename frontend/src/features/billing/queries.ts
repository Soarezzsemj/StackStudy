import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { billingApi, type PlanChoice } from '@/lib/api/billing';
import { goTo } from '@/lib/navigation';
import { useAuthStore } from '@/stores/authStore';

export const billingKeys = {
  catalog: ['billing', 'plans'] as const,
  subscription: ['billing', 'subscription'] as const,
};

/** Catálogo público (preços e limites). */
export function useCatalog() {
  return useQuery({
    queryKey: billingKeys.catalog,
    queryFn: billingApi.plans,
    staleTime: 10 * 60_000,
  });
}

/**
 * Minha assinatura (só logado). {@code pollMs}: repete enquanto a tela espera o webhook
 * ("processando").
 */
export function useSubscription(pollMs?: number | false) {
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  return useQuery({
    queryKey: billingKeys.subscription,
    queryFn: billingApi.subscription,
    enabled: authenticated,
    staleTime: 60_000,
    refetchInterval: pollMs ?? false,
  });
}

/** Vai para o Checkout do Stripe (o cartão é digitado lá). */
export function useCheckout() {
  return useMutation({
    mutationFn: (choice: PlanChoice) => billingApi.checkout(choice),
    onSuccess: ({ url }) => goTo(url),
  });
}

export function usePortal() {
  return useMutation({ mutationFn: billingApi.portal, onSuccess: ({ url }) => goTo(url) });
}

function useAction<T, V>(fn: (v: V) => Promise<T>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => qc.invalidateQueries({ queryKey: billingKeys.subscription }),
  });
}

export const useChangePlan = () => useAction((c: PlanChoice) => billingApi.change(c));
export const useCancelSubscription = () => useAction(() => billingApi.cancel());
export const useResumeSubscription = () => useAction(() => billingApi.resume());
