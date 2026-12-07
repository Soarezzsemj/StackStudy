import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button, Icon } from '@/components/ui';
import { notificationsApi, type AppNotification } from '@/lib/api/notifications';
import { showBrowserNotice } from './browserNotices';
import { noticeText } from './NotificationText';
import { safeLink } from './noticeLogic';
import { useDueSoonSync, useMarkRead, useUnreadCount } from './queries';

const TOAST_MS = 6000;

/**
 * Montado no AppShell: pede os prazos em breve ao abrir o app e mostra um toast discreto quando
 * chega um aviso novo com a pessoa no app. O toast fica numa região `aria-live="polite"` que
 * existe desde o começo (leitores de tela só anunciam texto que entra numa região já presente).
 */
export function NotificationsHost() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const markRead = useMarkRead();
  const { count, isSuccess } = useUnreadCount();
  const [toast, setToast] = useState<AppNotification | null>(null);
  const previous = useRef<number | null>(null);
  // `t` e o idioma entram por ref: mudar de idioma não pode cancelar a busca em andamento.
  const textRef = useRef({ t, language: i18n.language });
  textRef.current = { t, language: i18n.language };
  useDueSoonSync();

  // Contagem subiu depois da primeira leitura: busca o aviso mais novo para mostrar.
  useEffect(() => {
    if (!isSuccess) return;
    const before = previous.current;
    previous.current = count;
    if (before === null || count <= before) return;
    let cancelled = false;
    notificationsApi
      .list(true, 0, 1)
      .then((page) => {
        const latest = page.items[0];
        if (cancelled || !latest) return;
        setToast(latest);
        const { t: tr, language } = textRef.current;
        const text = noticeText(tr, latest, language, Date.now());
        showBrowserNotice(text.title, text.body);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [count, isSuccess]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const text = toast ? noticeText(t, toast, i18n.language, Date.now()) : null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-12 z-50 flex justify-end sm:inset-x-auto sm:right-4"
    >
      {toast && text && (
        <div className="pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-card border border-border bg-surface-raised p-3 shadow-dialog">
          <button
            type="button"
            className="flex min-h-11 min-w-0 flex-1 flex-col gap-0.5 text-left"
            onClick={() => {
              markRead.mutate(toast.id);
              setToast(null);
              navigate(safeLink(toast.link));
            }}
          >
            <span className="break-words text-sm font-semibold">{text.title}</span>
            <span className="break-words text-sm text-text-secondary">{text.body}</span>
          </button>
          <Button
            variant="ghost"
            iconOnly
            aria-label={t('notifications.closeToast')}
            onClick={() => setToast(null)}
          >
            <Icon name="close" size={16} />
          </Button>
        </div>
      )}
    </div>
  );
}
