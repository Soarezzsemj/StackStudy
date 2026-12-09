import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, TextField } from '@/components/ui';
import { authApi } from '@/lib/api/auth';
import { safeRedirect } from '@/lib/errors';
import { useAuthStore } from '@/stores/authStore';
import { AuthCorner, AuthLayout } from './AuthLayout';
import { errorMessage } from './errorMessage';
import { GoogleButton } from './GoogleButton';
import { GoogleConfirmLink } from './GoogleConfirmLink';
import { retryRevokeSession } from './performLogout';
import { useSignupConfig } from './googleQueries';

/** Volta do Google com aviso (o resto da tela continua igual). */
const GOOGLE_NOTICES = ['unverified', 'error', 'cancelled', 'exists'] as const;
type GoogleNotice = (typeof GOOGLE_NOTICES)[number];

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const from = safeRedirect((location.state as { from?: string } | null)?.from);
  const expired = useAuthStore((s) => s.sessionExpired);
  const logoutUnconfirmed = useAuthStore((s) => s.logoutUnconfirmed);
  const [retry, setRetry] = useState<'idle' | 'busy' | 'failed'>('idle');

  async function retryLogout() {
    setRetry('busy');
    setRetry((await retryRevokeSession()) ? 'idle' : 'failed');
  }
  // Volta do login com Google (Fase 21): aviso ou confirmação da senha para vincular.
  const google = new URLSearchParams(location.search).get('google');
  const notice = GOOGLE_NOTICES.find((n) => n === google) as GoogleNotice | undefined;
  const config = useSignupConfig();

  const login = useMutation({
    mutationFn: authApi.login,
    onSuccess: () => navigate(from, { replace: true }),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    login.mutate({ email, password });
  }

  return (
    <AuthLayout
      eyebrow={t('auth.login.eyebrow')}
      title={t('auth.login.title')}
      subtitle={t('auth.login.subtitle')}
      corner={
        <AuthCorner
          prompt={t('auth.login.noAccount')}
          to="/signup"
          label={t('auth.login.toRegister')}
        />
      }
      notice={
        <>
          {logoutUnconfirmed && (
            <div
              role="alert"
              className="mb-6 flex flex-col gap-3 rounded-inner border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-text"
            >
              <p>{t('auth.login.logoutUnconfirmed')}</p>
              {retry === 'failed' && (
                <p className="text-text-secondary">{t('auth.login.logoutRetryFailed')}</p>
              )}
              <Button
                type="button"
                variant="ghost"
                className="self-start"
                disabled={retry === 'busy'}
                onClick={() => void retryLogout()}
              >
                {retry === 'busy' ? t('auth.login.logoutRetrying') : t('auth.login.logoutRetry')}
              </Button>
            </div>
          )}
          {notice ? (
            <p
              role="status"
              className="mb-6 rounded-inner border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-text"
            >
              {t(`google.notice.${notice}`)}
            </p>
          ) : (
            expired && (
              <p
                role="status"
                className="mb-6 rounded-inner border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-text"
              >
                {t('auth.login.expired')}
              </p>
            )
          )}
        </>
      }
      footer={t('auth.login.wakeHint')}
    >
      {google === 'confirm' ? (
        <GoogleConfirmLink onDone={() => navigate('/login', { replace: true })} />
      ) : (
        <>
          {config.data?.googleEnabled && (
            <div className="mb-6 flex flex-col gap-3">
              <GoogleButton />
              <p className="text-center text-xs text-text-muted">{t('signup.account.or')}</p>
            </div>
          )}
          <form className="flex flex-col gap-5" onSubmit={onSubmit} noValidate>
            <TextField
              label={t('auth.email')}
              type="email"
              name="email"
              className="input-lg"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              label={t('auth.password')}
              type="password"
              name="password"
              className="input-lg"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {login.isError && (
              <p role="alert" className="text-sm text-danger">
                {errorMessage(t, login.error)}
              </p>
            )}
            <Button type="submit" className="btn-lg mt-2 w-full" disabled={login.isPending}>
              {login.isPending ? t('common.loading') : t('auth.login.submit')}
            </Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
