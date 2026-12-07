import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, ErrorState, LoadingState } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import type { NotificationPreferences as Prefs } from '@/lib/api/notifications';
import {
  browserNoticesSupported,
  disableBrowserNotices,
  enableBrowserNotices,
  isBrowserNoticeOn,
} from './browserNotices';
import { useNoticePreferences, useSaveNoticePreferences } from './queries';

const TYPES = ['cardsReady', 'quizReady', 'dueSoon', 'goalReached'] as const;

/** Perfil › Avisos: liga e desliga por tipo (no servidor) e os avisos do navegador (neste aparelho). */
export function NotificationPreferences() {
  const { t } = useTranslation();
  const prefs = useNoticePreferences();
  const save = useSaveNoticePreferences();
  const [browserOn, setBrowserOn] = useState(isBrowserNoticeOn);
  const [browserProblem, setBrowserProblem] = useState<'denied' | 'unsupported' | null>(null);

  async function toggleBrowser(next: boolean) {
    setBrowserProblem(null);
    if (!next) {
      disableBrowserNotices();
      setBrowserOn(false);
      return;
    }
    const result = await enableBrowserNotices();
    if (result === 'granted') setBrowserOn(true);
    else {
      setBrowserOn(false);
      setBrowserProblem(result);
    }
  }

  return (
    <Card id="avisos" title={t('profile.notices.title')} aria-label={t('profile.notices.title')}>
      <p className="mb-4 text-sm text-text-secondary">{t('profile.notices.hint')}</p>
      {prefs.isPending ? (
        <LoadingState />
      ) : prefs.isError ? (
        <ErrorState message={errorMessage(t, prefs.error)} onRetry={() => void prefs.refetch()} />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {TYPES.map((key) => (
            <li key={key}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-[var(--action)]"
                  checked={prefs.data[key]}
                  disabled={save.isPending}
                  onChange={(e) => save.mutate({ ...prefs.data, [key]: e.target.checked } as Prefs)}
                />
                <span className="text-sm">{t(`profile.notices.types.${key}`)}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {save.error ? <ErrorState message={errorMessage(t, save.error)} /> : null}

      <div className="mt-5 border-t border-border pt-4">
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-[var(--action)]"
            checked={browserOn}
            disabled={!browserNoticesSupported()}
            onChange={(e) => void toggleBrowser(e.target.checked)}
          />
          <span className="text-sm">{t('profile.notices.browser.label')}</span>
        </label>
        <p className="mt-1 text-sm text-text-secondary">{t('profile.notices.browser.hint')}</p>
        {(browserProblem || !browserNoticesSupported()) && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {t(
              browserProblem === 'denied'
                ? 'profile.notices.browser.denied'
                : 'profile.notices.browser.unsupported',
            )}
          </p>
        )}
      </div>
    </Card>
  );
}
