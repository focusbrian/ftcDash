import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadManualStream, manualStreamOffset, saveManualStream, type ManualStream } from './streamOverride';

/** Minimal stand-in for the browser's localStorage, since the suite runs in Node. */
function stubStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
  (globalThis as { window?: unknown }).window = { localStorage: storage };
  return map;
}

const pinned: ManualStream = {
  url: 'https://www.youtube.com/watch?v=s47802Jj5uk',
  offsetSeconds: 6915,
  matchId: 1,
  matchStart: '2026-11-07T16:01:58.914Z',
};

describe('manual livestream', () => {
  let map: Map<string, string>;

  beforeEach(() => {
    map = stubStorage();
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('keeps the link and offset per event, and forgets them when removed', () => {
    saveManualStream(2026, 'USMISOQ', pinned);

    expect(loadManualStream(2026, 'USMISOQ')).toEqual(pinned);
    // Another event, or another season, has none of it.
    expect(loadManualStream(2026, 'USMIAAQ')).toBeNull();
    expect(loadManualStream(2025, 'USMISOQ')).toBeNull();

    saveManualStream(2026, 'USMISOQ', null);
    expect(loadManualStream(2026, 'USMISOQ')).toBeNull();
    expect(map.size).toBe(0);
  });

  it('ignores a stored value it cannot read', () => {
    map.set('ftcdash.stream.v1.2026.USMISOQ', 'not json');
    expect(loadManualStream(2026, 'USMISOQ')).toBeNull();

    map.set('ftcdash.stream.v1.2026.USMISOQ', JSON.stringify({ ...pinned, url: 'javascript:alert(1)' }));
    expect(loadManualStream(2026, 'USMISOQ')).toBeNull();

    map.set('ftcdash.stream.v1.2026.USMISOQ', JSON.stringify({ ...pinned, offsetSeconds: -5 }));
    expect(loadManualStream(2026, 'USMISOQ')).toBeNull();

    map.set('ftcdash.stream.v1.2026.USMISOQ', JSON.stringify({ ...pinned, matchStart: 'sometime' }));
    expect(loadManualStream(2026, 'USMISOQ')).toBeNull();
  });

  it('survives a browser that refuses to store anything', () => {
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
        removeItem: () => {
          throw new Error('denied');
        },
      },
    };

    expect(() => saveManualStream(2026, 'USMISOQ', pinned)).not.toThrow();
    expect(() => saveManualStream(2026, 'USMISOQ', null)).not.toThrow();
    expect(loadManualStream(2026, 'USMISOQ')).toBeNull();
  });

  it('carries the one offset across the event by the match clock', () => {
    // Q1 is 6915 s into the video; a match twenty minutes later is 6915 + 1200.
    expect(manualStreamOffset(pinned, '2026-11-07T16:21:58.914Z')).toBe(8115);
    // The anchor match itself lands on the offset that was typed.
    expect(manualStreamOffset(pinned, pinned.matchStart)).toBe(6915);
    // Before the anchor would be before the video starts, so there is nothing to jump to.
    expect(manualStreamOffset(pinned, '2026-11-07T14:00:00Z')).toBeNull();
    expect(manualStreamOffset(pinned, null)).toBeNull();
  });
});
