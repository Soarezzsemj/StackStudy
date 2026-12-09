import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { authApi } from '@/lib/api/auth';
import { googleStartUrl } from '@/lib/api/google';
import { isLogoutPending, markGoogleHandoff } from '@/lib/api/logoutPending';
import { goTo } from '@/lib/navigation';

/**
 * "Continuar com o Google" (Fase 21), nas diretrizes de marca do Google: tema escuro (fundo,
 * borda e texto do Google), logotipo "G" nas quatro cores, sem alterar o logotipo, formato pílula.
 * O fluxo é todo no servidor: o clique leva para /api/auth/google/start.
 */
export function GoogleButton({
  linkTicket,
  label,
  className,
}: {
  linkTicket?: string;
  label?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const [leaving, setLeaving] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setLeaving(true);
        const url = googleStartUrl(linkTicket);
        // O Google volta com a sessão nova num cookie: encerra a antiga antes de sair (promise
        // compartilhada com o login e o bootstrap). Se falhar, a marca fica e vira "desvio pelo Google":
        // só uma volta autenticada a apaga, sem revogar.
        if (isLogoutPending()) {
          void authApi.settlePendingLogout().then((result) => {
            if (result === 'failed') markGoogleHandoff();
            goTo(url);
          });
        } else goTo(url);
      }}
      disabled={leaving}
      aria-busy={leaving}
      className={[
        'inline-flex min-h-11 w-full items-center justify-center gap-3 rounded-pill border px-5',
        'border-[var(--google-border)] bg-[var(--google-bg)] text-[var(--google-text)]',
        'text-sm font-semibold transition-opacity disabled:opacity-70',
        className ?? '',
      ].join(' ')}
    >
      <GoogleLogo />
      <span>{leaving ? t('google.redirecting') : (label ?? t('google.continue'))}</span>
    </button>
  );
}

/** Logotipo "G" oficial (sem alterar cores nem proporções). */
function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        fill="var(--google-red)"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="var(--google-blue)"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="var(--google-yellow)"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="var(--google-green)"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
