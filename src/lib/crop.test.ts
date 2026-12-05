import { describe, expect, it } from 'vitest';
import { drawRect, isWindow, moveRect, resizeRect } from './crop';

const bounds = { width: 400, height: 300 };

describe('crop windows', () => {
  it('draws a window in either direction and keeps it inside the photo', () => {
    expect(drawRect({ x: 100, y: 80 }, { x: 20, y: 10 }, bounds)).toEqual({
      x: 20, y: 10, w: 80, h: 70,
    });
    expect(drawRect({ x: -40, y: -10 }, { x: 900, y: 900 }, bounds)).toEqual({
      x: 0, y: 0, w: 400, h: 300,
    });
  });

  it('moves a window without letting it leave the photo', () => {
    expect(moveRect({ x: 100, y: 100, w: 80, h: 60 }, 20, -30, bounds)).toEqual({
      x: 120, y: 70, w: 80, h: 60,
    });
    expect(moveRect({ x: 100, y: 100, w: 80, h: 60 }, 400, 400, bounds)).toEqual({
      x: 320, y: 240, w: 80, h: 60,
    });
  });

  it('resizes by a corner and never crosses the opposite edge', () => {
    const rect = { x: 100, y: 100, w: 100, h: 100 };
    expect(resizeRect(rect, 'se', 40, 20, bounds)).toEqual({ x: 100, y: 100, w: 140, h: 120 });
    expect(resizeRect(rect, 'nw', -50, -50, bounds)).toEqual({ x: 50, y: 50, w: 150, h: 150 });
    expect(resizeRect(rect, 'se', -500, -500, bounds)).toEqual({ x: 100, y: 100, w: 6, h: 6 });
    expect(resizeRect(rect, 'nw', 500, 500, bounds)).toEqual({ x: 194, y: 194, w: 6, h: 6 });
    expect(resizeRect(rect, 'ne', 400, -20, bounds)).toEqual({ x: 100, y: 80, w: 300, h: 120 });
  });

  it('treats a stray drag as no window at all', () => {
    expect(isWindow(null)).toBe(false);
    expect(isWindow({ x: 10, y: 10, w: 2, h: 200 })).toBe(false);
    expect(isWindow({ x: 10, y: 10, w: 60, h: 40 })).toBe(true);
  });
});
