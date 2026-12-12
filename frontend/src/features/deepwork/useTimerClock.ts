import { useEffect, useState } from 'react';
import { usePageVisible } from '@/lib/usePageVisible';

/**
 * "Agora" para o chip do timer. Aba visível: redesenha a cada 1 s. Aba oculta: nada de intervalo; um
 * único `setTimeout` até o fim da fase (para o fim ser tratado na hora) e recalcula ao voltar.
 * O tempo mostrado nunca é contado por ticks, só por timestamps.
 */
export function useTimerClock(enabled: boolean, endsAt: number | null): number {
  const visible = usePageVisible();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    if (visible) {
      const id = window.setInterval(() => setNow(Date.now()), 1000);
      return () => window.clearInterval(id);
    }
    if (endsAt === null) return;
    const id = window.setTimeout(() => setNow(Date.now()), Math.max(0, endsAt - Date.now()) + 50);
    return () => window.clearTimeout(id);
  }, [enabled, visible, endsAt]);

  return now;
}
