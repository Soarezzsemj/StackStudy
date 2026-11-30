import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { googleApi } from '@/lib/api/google';

export const signInKeys = { methods: ['me', 'identities'] as const };

/** Formas de entrar da conta (senha e Google vinculado). */
export function useSignInMethods() {
  return useQuery({ queryKey: signInKeys.methods, queryFn: googleApi.methods });
}

export function useUnlinkIdentity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: googleApi.unlink,
    onSuccess: () => qc.invalidateQueries({ queryKey: signInKeys.methods }),
  });
}

/** Convite curto para o fluxo de vínculo (a tela então vai para o Google). */
export function useGoogleLinkTicket() {
  return useMutation({ mutationFn: googleApi.linkTicket });
}

export function useSetInitialPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: googleApi.setInitialPassword,
    onSuccess: () => qc.invalidateQueries({ queryKey: signInKeys.methods }),
  });
}
