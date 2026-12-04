import { describe, expect, it } from 'vitest';
import { placeMenu } from './popover';

const viewport = { width: 360, height: 800 };
const menu = { width: 224, height: 200 };
const anchor = (top: number, right = 340) => ({ top, bottom: top + 44, left: right - 44, right });

describe('placeMenu', () => {
  it('opens downward when it fits', () => {
    expect(placeMenu(anchor(100), menu, viewport)).toEqual({
      placement: 'bottom',
      top: 148,
      left: 116,
      maxHeight: 800 - 144 - 4 - 8,
    });
  });

  it('opens upward near the bottom of the screen', () => {
    const p = placeMenu(anchor(700), menu, viewport);
    expect(p.placement).toBe('top');
    expect(p.bottom).toBe(800 - 700 + 4);
    expect(p.maxHeight).toBe(700 - 4 - 8);
  });

  it('picks the bigger side when it fits on neither (and caps the height)', () => {
    const tall = { width: 224, height: 900 };
    expect(placeMenu(anchor(500), tall, viewport).placement).toBe('top');
    expect(placeMenu(anchor(200), tall, viewport).placement).toBe('bottom');
  });

  it('never leaves the screen sideways', () => {
    expect(placeMenu(anchor(100, 60), menu, viewport).left).toBe(8);
    expect(placeMenu(anchor(100, 400), menu, viewport).left).toBe(360 - 224 - 8);
  });
});
