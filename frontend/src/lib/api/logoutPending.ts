const KEY = 'stackstudy.logoutPending';

/**
 * Marca (só um booleano, nenhum segredo) de que o último logout não conseguiu encerrar a sessão no
 * servidor. Enquanto existir, o bootstrap não restaura a sessão pelo cookie de refresh.
 */
export function isLogoutPending(): boolean {
  try {
    const value = localStorage.getItem(KEY);
    return value === '1' || value === 'google';
  } catch {
    return false;
  }
}

/** O Google foi aberto com a revogação antiga ainda pendente (a volta autenticada não deve revogar). */
export function isGoogleHandoff(): boolean {
  try {
    return localStorage.getItem(KEY) === 'google';
  } catch {
    return false;
  }
}

export function markGoogleHandoff() {
  try {
    localStorage.setItem(KEY, 'google');
  } catch {
    // Sem armazenamento, sem marca.
  }
}

export function setLogoutPending(pending: boolean) {
  try {
    if (pending) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // Armazenamento bloqueado: sem a marca, o comportamento volta ao de antes (só o aviso do login).
  }
}
