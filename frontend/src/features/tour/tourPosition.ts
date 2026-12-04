/* Posição do balão do tour em relação ao elemento destacado, e a busca do elemento. */

export interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface BalloonPlacement {
  side: 'right' | 'bottom' | 'top' | 'overlay';
  top: number;
  left: number;
  /** Distância da seta até o topo do balão (só ao lado). */
  arrowTop?: number;
}

const GAP = 18;
const MARGIN = 12;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/** Ao lado; se não couber, abaixo; depois acima; sem espaço, por cima, no pé da janela. */
export function placeBalloon(target: Rect, balloon: Size, viewport: Size): BalloonPlacement {
  const maxTop = viewport.height - balloon.height - MARGIN;
  const maxLeft = viewport.width - balloon.width - MARGIN;
  const right = target.left + target.width + GAP;
  // "Ao lado" só para itens estreitos (menu): um bloco largo deixaria o balão longe do começo.
  if (right <= maxLeft && target.width <= viewport.width / 3) {
    const top = clamp(target.top - 24, MARGIN, maxTop);
    const arrowTop = clamp(target.top + target.height / 2 - top - 7, 16, balloon.height - 30);
    return { side: 'right', top, left: right, arrowTop };
  }
  const left = clamp(target.left, MARGIN, maxLeft);
  const below = target.top + target.height + GAP;
  if (below <= maxTop) return { side: 'bottom', top: below, left };
  const above = target.top - GAP - balloon.height;
  if (above >= MARGIN) return { side: 'top', top: above, left };
  return { side: 'overlay', top: Math.max(MARGIN, maxTop), left: Math.max(MARGIN, maxLeft) };
}

/** Elemento visível na largura atual (a barra lateral escondida pelo CSS não conta). */
function isShown(element: HTMLElement): boolean {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

export function findTourTarget(target: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`);
  return Array.from(all).find(isShown) ?? null;
}
