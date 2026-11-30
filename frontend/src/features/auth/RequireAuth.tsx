import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/stores/authStore';
import { LegalUpdatePage } from './LegalUpdatePage';

export function FullScreenLoader() {
  const { t } = useTranslation();
  return (
    <div className="flex h-dvh items-center justify-center" role="status">
      <span className="label text-text-muted">{t('common.loading')}</span>
    </div>
  );
}

/** Protege as rotas privadas. Espera a sessão carregar antes de decidir. */
export function RequireAuth() {
  const status = useAuthStore((s) => s.status);
  const legalUpdate = useAuthStore((s) => s.user?.legalUpdateRequired === true);
  const location = useLocation();
  if (status === 'unknown') return <FullScreenLoader />;
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  // Fase 23: Termos ou Política mudaram desde o último aceite: novo aceite antes de continuar.
  if (legalUpdate) return <LegalUpdatePage />;
  return <Outlet />;
}

/** Para login e cadastro: quem já está logado vai direto para o app. */
export function RedirectIfAuthenticated() {
  const status = useAuthStore((s) => s.status);
  if (status === 'unknown') return <FullScreenLoader />;
  if (status === 'authenticated') return <Navigate to="/" replace />;
  return <Outlet />;
}
