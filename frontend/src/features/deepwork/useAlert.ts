import { useCallback } from 'react';
import { showBrowserNotice } from '@/features/notifications/browserNotices';
import { notify, playChime } from './alerts';
import { DEFAULT_SETTINGS } from './pomodoro';
import { useDeepWorkSettings } from './queries';

/** Som e notificação conforme as preferências. */
export function useAlert() {
  const { data: settings = DEFAULT_SETTINGS } = useDeepWorkSettings();
  return useCallback(
    (title: string, body: string) => {
      if (settings.soundEnabled) playChime();
      // Um aviso só: o das configurações do Deep Work ou o de Perfil › Avisos (só com a aba oculta).
      if (settings.notificationsEnabled) notify(title, body);
      else showBrowserNotice(title, body);
    },
    [settings.soundEnabled, settings.notificationsEnabled],
  );
}
