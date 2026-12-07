import { Suspense, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from '@/components/ui';
import { useUiStore } from '@/stores/uiStore';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { StatusBar } from './StatusBar';
import { CommandPalette } from './CommandPalette';
import { DeepWorkEngine } from '@/features/deepwork/DeepWorkEngine';
import { RoomEngine } from '@/features/rooms/RoomEngine';
import { TourGate } from '@/features/tour/TourGate';
import { NotificationsHost } from '@/features/notifications/NotificationsHost';
import { RouteFallback } from './RouteFallback';
import { useMediaQuery } from '@/lib/useMediaQuery';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Mesma faixa do Tailwind: md (768px) até antes do lg (1024px).
const TABLET_QUERY = '(min-width: 768px) and (max-width: 1023.98px)';

export function AppShell() {
  const { t } = useTranslation();
  const mobileNavOpen = useUiStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen);
  const { pathname } = useLocation();
  const isTablet = useMediaQuery(TABLET_QUERY);
  const drawerRef = useRef<HTMLElement>(null);

  // Fecha o menu mobile ao navegar.
  useEffect(() => setMobileNavOpen(false), [pathname, setMobileNavOpen]);

  // Gaveta aberta: o foco entra nela, Tab fica dentro, Esc fecha e o foco volta para quem abriu
  // (o botão de menu do topo).
  useEffect(() => {
    if (!mobileNavOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const drawer = drawerRef.current;
    drawer?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        return;
      }
      if (e.key !== 'Tab' || !drawer) return;
      const items = Array.from(drawer.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      // Só devolve se o foco ficou sem dono (a gaveta saiu da tela) ou ainda estava nela.
      const active = document.activeElement;
      if (!active || active === document.body || drawer?.contains(active)) opener?.focus?.();
    };
  }, [mobileNavOpen, setMobileNavOpen]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      {/* Primeiro item do Tab: pula a barra lateral e vai direto ao conteúdo. */}
      <a
        href="#main"
        className="sr-only z-50 rounded-pill bg-action px-4 py-2 font-semibold text-action-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        {t('shell.skipToContent')}
      </a>
      <div className="flex min-h-0 flex-1">
        <aside className="print-hidden hidden w-sidebar shrink-0 border-r border-border lg:block">
          <Sidebar />
        </aside>
        {/* Tablet: menu recolhido (só ícones e pontos); o botão de menu do topo abre o completo.
            Só montado nessa faixa, para não duplicar a navegação na árvore de acessibilidade. */}
        {isTablet && (
          <aside
            aria-label={t('shell.compactMenu')}
            className="print-hidden w-[4.5rem] shrink-0 border-r border-border"
          >
            <Sidebar compact />
          </aside>
        )}

        {mobileNavOpen && (
          <div className="fixed inset-0 z-30 lg:hidden">
            <button
              type="button"
              aria-label={t('shell.closeMenu')}
              className="absolute inset-0 h-full w-full bg-black/60"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside
              ref={drawerRef}
              aria-modal="true"
              role="dialog"
              aria-label={t('nav.label')}
              className="relative h-full w-[min(var(--sidebar-width),85vw)] border-r border-border bg-bg"
            >
              <Button
                variant="ghost"
                iconOnly
                aria-label={t('shell.closeMenu')}
                className="absolute right-3 top-3"
                onClick={() => setMobileNavOpen(false)}
              >
                <Icon name="close" />
              </Button>
              <Sidebar onNavigate={() => setMobileNavOpen(false)} />
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main
            id="main"
            tabIndex={-1}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-8 lg:px-10 lg:py-10"
          >
            {/* Telas carregam sob demanda (code splitting): esqueleto até o arquivo chegar. */}
            <Suspense fallback={<RouteFallback />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>
      <StatusBar />
      <CommandPalette />
      <DeepWorkEngine />
      <RoomEngine />
      <TourGate />
      <NotificationsHost />
    </div>
  );
}
