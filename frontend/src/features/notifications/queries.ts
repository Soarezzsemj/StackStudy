import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationsApi, type NotificationPreferences } from '@/lib/api/notifications';
import { usePageVisible } from '@/lib/usePageVisible';
import { useTimeZone } from '@/lib/useTimeZone';
import { useAuthStore } from '@/stores/authStore';

export const noticeKeys = {
  all: ['notifications'] as const,
  count: ['notifications', 'count'] as const,
  list: (unread: boolean) => ['notifications', 'list', unread] as const,
  prefs: ['notifications', 'preferences'] as const,
};

/** Consulta lenta (5 min), só com a aba visível. Com a aba oculta nada é consultado. */
const SLOW_POLL_MS = 5 * 60_000;
/** O sync de prazos roda no máximo uma vez a cada 10 min por aba. */
const SYNC_EVERY_MS = 10 * 60_000;

/**
 * Contagem de não lidas: busca ao carregar o app, ao voltar o foco para a janela, após ações que
 * geram avisos e, devagar, a cada 5 min com a aba visível. Sem websocket e nunca em segundo plano.
 */
export function useUnreadCount() {
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  const visible = usePageVisible();
  const query = useQuery({
    queryKey: noticeKeys.count,
    queryFn: notificationsApi.unreadCount,
    enabled: authenticated && visible,
    refetchInterval: visible ? SLOW_POLL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    // Pedido barato: ao voltar o foco sempre confere (nunca com a aba oculta).
    staleTime: 0,
  });
  return { ...query, count: query.data?.count ?? 0 };
}

/** Lista do painel (só consulta com o painel aberto e a aba visível). */
export function useNoticeList(unread: boolean, open: boolean) {
  const visible = usePageVisible();
  return useQuery({
    queryKey: noticeKeys.list(unread),
    queryFn: () => notificationsApi.list(unread),
    enabled: open && visible,
  });
}

function useInvalidateNotices() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: noticeKeys.all });
}

export function useMarkRead() {
  const invalidate = useInvalidateNotices();
  return useMutation({
    mutationFn: (id: string) => notificationsApi.read(id),
    onSettled: invalidate,
  });
}

export function useMarkAllRead() {
  const invalidate = useInvalidateNotices();
  return useMutation({ mutationFn: notificationsApi.readAll, onSettled: invalidate });
}

export function useClearAll() {
  const invalidate = useInvalidateNotices();
  return useMutation({ mutationFn: notificationsApi.clear, onSettled: invalidate });
}

export function useUndoClear() {
  const invalidate = useInvalidateNotices();
  return useMutation({ mutationFn: notificationsApi.undoClear, onSettled: invalidate });
}

export function useNoticePreferences() {
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  return useQuery({
    queryKey: noticeKeys.prefs,
    queryFn: notificationsApi.preferences,
    enabled: authenticated,
  });
}

export function useSaveNoticePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: NotificationPreferences) => notificationsApi.savePreferences(p),
    onSuccess: (data) => qc.setQueryData(noticeKeys.prefs, data),
  });
}

/**
 * Prazos em breve (sem job): ao abrir o app e ao voltar à aba (no máximo a cada 10 min), pede ao
 * servidor para criar os avisos de tarefas com prazo em menos de 24 h e atualiza a contagem.
 */
export function useDueSoonSync() {
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  const visible = usePageVisible();
  const tz = useTimeZone();
  const qc = useQueryClient();
  const last = useRef(0);
  useEffect(() => {
    if (!authenticated || !visible) return;
    const now = Date.now();
    if (now - last.current < SYNC_EVERY_MS) return;
    last.current = now;
    notificationsApi
      .sync(tz)
      .then((r) => {
        if (r.changed > 0) void qc.invalidateQueries({ queryKey: noticeKeys.all });
      })
      .catch(() => undefined);
  }, [authenticated, visible, tz, qc]);
}

/**
 * Uma geração por IA terminou e o item foi salvo. Se a pessoa está em outra tela (ou com a aba
 * oculta), avisa pelo sino; se está esperando na própria tela, não (ela já viu).
 */
export function notifyReadyIfAway(
  qc: ReturnType<typeof useQueryClient>,
  type: 'CARDS_READY' | 'QUIZ_READY',
  targetId: string,
  count: number,
  screenPath = '/flashcards/ia',
): void {
  const here = window.location.pathname === screenPath && document.visibilityState === 'visible';
  if (here) return;
  notificationsApi
    .ready(type, targetId, count)
    .then(() => qc.invalidateQueries({ queryKey: noticeKeys.all }))
    .catch(() => undefined);
}
