// "Avisos do navegador" (Notification API): DESLIGADO por padrão. A permissão só é pedida quando a
// pessoa liga a opção (nunca ao abrir o app). A escolha é por navegador, por isso fica no
// localStorage e não na conta.

const KEY = 'stackstudy.browserNotices';

export type BrowserNoticeResult = 'granted' | 'denied' | 'unsupported';

export function browserNoticesSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function isBrowserNoticeOn(): boolean {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}

export function disableBrowserNotices(): void {
  try {
    localStorage.setItem(KEY, 'false');
  } catch {
    // sem localStorage: segue desligado
  }
}

/** Liga a opção; é aqui (e só aqui) que o navegador pede a permissão. */
export async function enableBrowserNotices(): Promise<BrowserNoticeResult> {
  if (!browserNoticesSupported()) return 'unsupported';
  const permission =
    Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
  if (permission !== 'granted') {
    disableBrowserNotices();
    return 'denied';
  }
  try {
    localStorage.setItem(KEY, 'true');
  } catch {
    return 'unsupported';
  }
  return 'granted';
}

/** Mostra um aviso do navegador só se ligado, permitido e com a aba fora de vista. */
export function showBrowserNotice(title: string, body: string): void {
  if (!browserNoticesSupported() || !isBrowserNoticeOn()) return;
  if (Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
  try {
    new Notification(title, { body });
  } catch {
    // alguns navegadores móveis só aceitam pelo service worker; ignora
  }
}
