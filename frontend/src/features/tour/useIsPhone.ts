import { useMediaQuery } from '@/lib/useMediaQuery';

/** Abaixo do `md` do Tailwind (768px): o balão vira painel no pé da tela. */
export function useIsPhone(): boolean {
  return useMediaQuery('(max-width: 767.98px)');
}
