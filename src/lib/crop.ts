export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The photo's own pixel size: a window never leaves it. */
export interface Bounds {
  width: number;
  height: number;
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/** A window smaller than this is a slip of the finger, not a crop. */
export const MIN_WINDOW = 6;

function clamp(value: number, low: number, high: number): number {
  if (high <= low) return low;
  return Math.min(high, Math.max(low, value));
}

/** The window drawn between two photo points, kept inside the photo. */
export function drawRect(start: Point, end: Point, bounds: Bounds): Rect {
  const left = clamp(Math.min(start.x, end.x), 0, bounds.width);
  const top = clamp(Math.min(start.y, end.y), 0, bounds.height);
  return {
    x: left,
    y: top,
    w: clamp(Math.max(start.x, end.x), 0, bounds.width) - left,
    h: clamp(Math.max(start.y, end.y), 0, bounds.height) - top,
  };
}

/** Slides a window by a photo-space delta, stopping at the edges. */
export function moveRect(rect: Rect, dx: number, dy: number, bounds: Bounds): Rect {
  return {
    x: clamp(rect.x + dx, 0, bounds.width - rect.w),
    y: clamp(rect.y + dy, 0, bounds.height - rect.h),
    w: rect.w,
    h: rect.h,
  };
}

/** Drags one corner, which never crosses the opposite edge or leaves the photo. */
export function resizeRect(
  rect: Rect,
  corner: Corner,
  dx: number,
  dy: number,
  bounds: Bounds,
): Rect {
  const left = rect.x;
  const top = rect.y;
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;
  const west = corner === 'nw' || corner === 'sw';
  const north = corner === 'nw' || corner === 'ne';

  const nextLeft = west ? clamp(left + dx, 0, right - MIN_WINDOW) : left;
  const nextRight = west ? right : clamp(right + dx, left + MIN_WINDOW, bounds.width);
  const nextTop = north ? clamp(top + dy, 0, bottom - MIN_WINDOW) : top;
  const nextBottom = north ? bottom : clamp(bottom + dy, top + MIN_WINDOW, bounds.height);

  return {
    x: nextLeft,
    y: nextTop,
    w: nextRight - nextLeft,
    h: nextBottom - nextTop,
  };
}

/** True once the window is worth having: bigger than a stray tap. */
export function isWindow(rect: Rect | null): rect is Rect {
  return rect !== null && rect.w >= MIN_WINDOW && rect.h >= MIN_WINDOW;
}
