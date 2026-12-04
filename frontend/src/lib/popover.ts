// Posição de um menu solto (portal com position: fixed) junto do botão que o abre (Fase 26).

export interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface MenuPlacement {
  placement: 'top' | 'bottom';
  /** Distância do topo da janela (abre para baixo). */
  top?: number;
  /** Distância da base da janela (abre para cima). */
  bottom?: number;
  left: number;
  /** Altura que cabe do lado escolhido (o menu rola por dentro se for maior). */
  maxHeight: number;
}

/**
 * Abre para baixo se couber; senão para cima, quando lá couber ou houver mais espaço. Alinha a
 * borda direita com a do botão, sem sair da janela (margem de 8px).
 */
export function placeMenu(
  anchor: Box,
  menu: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 4,
  margin = 8,
): MenuPlacement {
  const below = viewport.height - anchor.bottom - gap - margin;
  const above = anchor.top - gap - margin;
  const maxLeft = Math.max(margin, viewport.width - menu.width - margin);
  const left = Math.min(Math.max(anchor.right - menu.width, margin), maxLeft);
  if (menu.height <= below || below >= above) {
    return { placement: 'bottom', top: anchor.bottom + gap, left, maxHeight: Math.max(below, 0) };
  }
  return {
    placement: 'top',
    bottom: viewport.height - anchor.top + gap,
    left,
    maxHeight: Math.max(above, 0),
  };
}
