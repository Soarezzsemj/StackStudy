import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Button, EmptyState, ErrorState, Icon, LoadingState } from '@/components/ui';
import type { IconName } from '@/components/ui/Icon';
import { errorMessage } from '@/features/auth/errorMessage';
import { cn } from '@/lib/cn';
import type { AppNotification } from '@/lib/api/notifications';
import { useLocalNoticeStore } from './localNotices';
import { noticeText } from './NotificationText';
import {
  badgeLabel,
  buildFeed,
  relativeTime,
  safeLink,
  TYPE_ACTION,
  TYPE_ICON,
  type FeedItem,
} from './noticeLogic';
import {
  useClearAll,
  useMarkAllRead,
  useMarkRead,
  useNoticeList,
  useUndoClear,
  useUnreadCount,
} from './queries';

/** Quanto tempo o "Desfazer" fica à mostra (igual à janela do servidor). */
const UNDO_MS = 30_000;

/**
 * Sino de avisos na barra superior (Fase 29): contador de não lidas e painel com a lista. O painel
 * é um diálogo não modal: Esc fecha e devolve o foco ao sino, setas percorrem a lista.
 */
export function NotificationBell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { count } = useUnreadCount();
  const local = useLocalNoticeStore((s) => s.notices);
  const localUnread = local.some((n) => !n.read) ? 1 : 0;
  const total = count + localUnread;
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        className="relative flex min-h-11 min-w-11 items-center justify-center rounded-pill border border-border-control/60 bg-bg/60 text-text-secondary transition-colors hover:border-action hover:text-text"
        aria-label={t('notifications.bellLabel', { count: total })}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="bell" size={18} />
        {total > 0 && (
          <span
            aria-hidden="true"
            className="tabular absolute -right-1 -top-1 min-w-5 rounded-pill bg-action px-1.5 text-center text-[11px] font-bold leading-5 text-action-ink"
          >
            {badgeLabel(total)}
          </span>
        )}
      </button>
      {open && <Panel id={panelId} unreadServer={count} onClose={close} />}
    </div>
  );
}

function Panel({
  id,
  unreadServer,
  onClose,
}: {
  id: string;
  unreadServer: number;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [undoUntil, setUndoUntil] = useState(0);
  const list = useNoticeList(unreadOnly, true);
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const clear = useClearAll();
  const undo = useUndoClear();
  const local = useLocalNoticeStore((s) => s.notices);
  const markLocalRead = useLocalNoticeStore((s) => s.markAllRead);
  const clearLocal = useLocalNoticeStore((s) => s.clear);
  const now = Date.now();

  const feed = buildFeed(list.data?.items ?? [], local, unreadOnly);
  const localUnread = local.some((n) => !n.read) ? 1 : 0;
  const unreadTotal = unreadServer + localUnread;
  const showUndo = undoUntil > now;

  // Foco entra no painel; Esc fecha; clicar fora fecha.
  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>('button, a')?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      // Setas percorrem os avisos (só com o foco dentro da lista).
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>('[data-notice-item]') ?? [],
      );
      const at = items.indexOf(document.activeElement as HTMLElement);
      if (at === -1 && e.key === 'ArrowUp') return;
      const next = e.key === 'ArrowDown' ? at + 1 : at - 1;
      const target = items[Math.min(items.length - 1, Math.max(0, next))];
      if (target) {
        e.preventDefault();
        target.focus();
      }
    }
    function onPointer(e: MouseEvent) {
      const panel = panelRef.current;
      const target = e.target as Node;
      if (panel && !panel.contains(target) && !panel.parentElement?.contains(target)) onClose();
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [onClose]);

  // O "Desfazer" some sozinho depois da janela.
  useEffect(() => {
    if (!showUndo) return;
    const timer = window.setTimeout(() => setUndoUntil(0), Math.max(0, undoUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [showUndo, undoUntil]);

  function open(item: FeedItem) {
    if (item.kind === 'server') {
      if (item.unread) markRead.mutate(item.notice.id);
      onClose();
      navigate(safeLink(item.notice.link));
    } else {
      markLocalRead();
      onClose();
      navigate('/deep-work');
    }
  }

  function clearAll() {
    clear.mutate(undefined, { onSuccess: () => setUndoUntil(Date.now() + UNDO_MS) });
    clearLocal();
  }

  return (
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-label={t('notifications.title')}
      className={cn(
        'z-50 flex flex-col overflow-hidden rounded-card border border-border bg-surface shadow-dialog',
        // Celular: largura da tela; telas maiores: painel ancorado ao sino.
        'fixed inset-x-2 top-[calc(var(--topbar-height,3.25rem)+0.5rem)] max-h-[calc(100dvh-5rem)]',
        'sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[min(34rem,calc(100dvh-6rem))] sm:w-[26rem]',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="m-0 text-base font-semibold">{t('notifications.title')}</h2>
        <Button
          variant="ghost"
          onClick={() => {
            markAll.mutate();
            markLocalRead();
          }}
          disabled={unreadTotal === 0 || markAll.isPending}
        >
          {t('notifications.markAll')}
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
        <div role="group" aria-label={t('notifications.filter')} className="flex gap-2">
          <button
            type="button"
            className="segmented-item"
            aria-pressed={!unreadOnly}
            onClick={() => setUnreadOnly(false)}
          >
            {t('notifications.filterAll')}
          </button>
          <button
            type="button"
            className="segmented-item"
            aria-pressed={unreadOnly}
            onClick={() => setUnreadOnly(true)}
          >
            {t('notifications.filterUnread', { count: unreadTotal })}
          </button>
        </div>
        {showUndo ? (
          <Button variant="secondary" onClick={() => undo.mutate()} disabled={undo.isPending}>
            {t('notifications.undo')}
          </Button>
        ) : (
          <Button
            variant="ghost"
            onClick={clearAll}
            disabled={(list.data?.items.length ?? 0) + local.length === 0 || clear.isPending}
          >
            {t('notifications.clearAll')}
          </Button>
        )}
      </div>
      {showUndo && (
        <p role="status" className="m-0 px-4 pt-2 text-sm text-text-secondary">
          {t('notifications.cleared')}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.isPending && feed.length === 0 ? (
          <LoadingState />
        ) : list.isError && feed.length === 0 ? (
          <ErrorState message={errorMessage(t, list.error)} onRetry={() => void list.refetch()} />
        ) : feed.length === 0 ? (
          <EmptyState
            title={t(unreadOnly ? 'notifications.emptyUnread' : 'notifications.empty')}
            body={t('notifications.emptyBody')}
          />
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
            {feed.map((item) => (
              <li key={item.id}>
                <NoticeRow item={item} now={now} locale={i18n.language} onOpen={() => open(item)} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm text-text-secondary">
        <span>{t('notifications.retention')}</span>
        <Link
          to="/profile#avisos"
          onClick={onClose}
          className="link-target font-semibold text-text hover:text-action"
        >
          {t('notifications.preferences')}
        </Link>
      </div>
    </div>
  );
}

function NoticeRow({
  item,
  now,
  locale,
  onOpen,
}: {
  item: FeedItem;
  now: number;
  locale: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const view = rowView(t, item, now, locale);
  return (
    <button
      type="button"
      data-notice-item
      onClick={onOpen}
      className="flex min-h-11 w-full min-w-0 items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-raised"
    >
      <span className="mt-0.5 shrink-0 text-text-secondary">
        <Icon name={view.icon} size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-words text-sm font-semibold">{view.title}</span>
        <span className="break-words text-sm text-text-secondary">{view.body}</span>
        <span className="flex flex-wrap items-center gap-x-3 text-xs text-text-muted">
          <span>{relativeTime(item.at, now, locale)}</span>
          {view.action && <span className="font-semibold text-action">{view.action} →</span>}
        </span>
      </span>
      {item.unread && (
        <span
          role="img"
          aria-label={t('notifications.unread')}
          className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-action"
        />
      )}
    </button>
  );
}

function rowView(
  t: ReturnType<typeof useTranslation>['t'],
  item: FeedItem,
  now: number,
  locale: string,
): { icon: IconName; title: string; body: string; action?: string } {
  if (item.kind === 'phase') {
    return {
      icon: 'clock',
      title: t('notifications.phase.title'),
      body:
        item.count > 1
          ? t('notifications.phase.grouped', { count: item.count })
          : t(`notifications.phase.${item.phase}`),
    };
  }
  const n: AppNotification = item.notice;
  const text = noticeText(t, n, locale, now);
  return {
    icon: TYPE_ICON[n.type],
    title: text.title,
    body: text.body,
    action: t(TYPE_ACTION[n.type]),
  };
}
