// Sinais entre abas do mesmo navegador (Fase 30), sem dependências do resto do Deep Work.

export const STORE_KEY = 'stackstudy.deepwork';
export const SYNC_KEY = 'stackstudy.deepwork.sync';
const ANNOUNCED_KEY = 'stackstudy.deepwork.announced';

function shortHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Avisa as outras abas que a sessão ativa mudou (o evento `storage` só chega nas OUTRAS abas). */
export function broadcastSessionChange(): void {
  try {
    localStorage.setItem(SYNC_KEY, String(Date.now()));
  } catch {
    // sem localStorage: cada aba atualiza ao focar a janela, como antes
  }
}

/**
 * Fim de fase: só uma aba anuncia. A primeira que chama com a chave grava e ganha; as outras veem a
 * chave igual e não anunciam. Cada fase tem a sua chave (sessão ou início da pausa).
 */
export function claimPhaseEnd(key: string): boolean {
  // Hash curto: o id da sessão não fica em texto no localStorage.
  const stamp = shortHash(key);
  try {
    // Leitura e gravação seguidas não são atômicas: no pior caso (duas abas no mesmo instante)
    // sai um aviso a mais, nunca nenhum.
    if (localStorage.getItem(ANNOUNCED_KEY) === stamp) return false;
    localStorage.setItem(ANNOUNCED_KEY, stamp);
  } catch {
    // sem localStorage: anuncia (melhor um aviso a mais que nenhum)
  }
  return true;
}
