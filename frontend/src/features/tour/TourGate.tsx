import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useTourStore } from '@/stores/tourStore';

// Fora do pacote inicial: o código do tour só é baixado quando ele vai aparecer.
const OnboardingTour = lazy(() =>
  import('./OnboardingTour').then((m) => ({ default: m.OnboardingTour })),
);

/**
 * Decide quando o tour guiado abre (Fase 28): no primeiro acesso (PENDING) ou a pedido, sempre no
 * Cockpit. Fica dentro do AppShell, que o RequireAuth só mostra depois do aceite dos Termos.
 */
export function TourGate() {
  const userId = useAuthStore((s) => s.user?.id);
  const pending = useAuthStore((s) => s.user?.onboardingTourStatus === 'PENDING');
  const { pathname } = useLocation();
  const active = useTourStore((s) => s.active);
  const requested = useTourStore((s) => s.requested);
  const notice = useTourStore((s) => s.notice);
  const handledFor = useTourStore((s) => s.handledFor);

  useEffect(() => {
    const tour = useTourStore.getState();
    if (pathname !== '/') {
      // Saiu do Cockpit (ex.: "voltar" do navegador): fecha sem gravar nada.
      if (tour.active) tour.close();
      return;
    }
    if (!tour.active && (requested || (pending && handledFor !== userId))) tour.open();
  }, [pathname, pending, requested, handledFor, userId, active]);

  // Sair da conta desmonta o AppShell.
  useEffect(() => () => useTourStore.getState().reset(), []);

  if (!active && !notice) return null;
  return (
    <Suspense fallback={null}>
      <OnboardingTour />
    </Suspense>
  );
}
