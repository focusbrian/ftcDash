import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  loadManualStreams,
  manualStreamOffset,
  parseSharedStreams,
  pinForDay,
  saveManualStreams,
  withPin,
  withoutPin,
  type ManualStream,
} from './streamOverride';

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

const KEY = 'ftcdash.stream.v1.2026.USMISOQ';

const dayOne: ManualStream = {
  url: 'https://www.youtube.com/watch?v=s47802Jj5uk',
  offsetSeconds: 6915,
  matchId: 1,
  matchStart: '2026-11-07T16:01:58.914Z',
  day: '2026-11-07',
};

const dayTwo: ManualStream = {
  url: 'https://www.youtube.com/watch?v=dmPYTiYy6S0',
  offsetSeconds: 1800,
  matchId: 2,
  matchStart: '2026-11-08T14:05:00.000Z',
  day: '2026-11-08',
};

describe('manual livestream pins', () => {
  let map: Map<string, string>;

  beforeEach(() => {
    map = stubStorage();
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('keeps one link per day of the event, and forgets the event when the last one goes', () => {
    saveManualStreams(2026, 'USMISOQ', [dayOne]);
    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([dayOne]);

    saveManualStreams(2026, 'USMISOQ', [dayOne, dayTwo]);
    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([dayOne, dayTwo]);

    // Another event, or another season, has none of it.
    expect(loadManualStreams(2026, 'USMIAAQ', 'America/New_York')).toEqual([]);
    expect(loadManualStreams(2025, 'USMISOQ', 'America/New_York')).toEqual([]);

    saveManualStreams(2026, 'USMISOQ', []);
    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([]);
    expect(map.size).toBe(0);
  });

  it('reads the single pin an earlier version stored, and works out which day it was', () => {
    // Before pins were per-day the record had no `day`; its match still says which day it was on.
    const { day: dropped, ...withoutDay } = dayOne;
    expect(dropped).toBe('2026-11-07');
    map.set(KEY, JSON.stringify(withoutDay));

    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([dayOne]);
  });

  it('ignores a stored value it cannot read', () => {
    map.set(KEY, 'not json');
    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([]);

    map.set(KEY, JSON.stringify([{ ...dayOne, url: 'javascript:alert(1)' }]));
    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([]);

    map.set(KEY, JSON.stringify([{ ...dayOne, offsetSeconds: -5 }]));
    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([]);

    map.set(KEY, JSON.stringify([{ ...dayOne, matchStart: 'sometime' }]));
    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([]);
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

    expect(() => saveManualStreams(2026, 'USMISOQ', [dayOne])).not.toThrow();
    expect(() => saveManualStreams(2026, 'USMISOQ', [])).not.toThrow();
    expect(loadManualStreams(2026, 'USMISOQ', 'America/New_York')).toEqual([]);
  });

  it('picks the pin for the day a match was played on, never another day’s', () => {
    const pins = [dayOne, dayTwo];

    expect(pinForDay(pins, '2026-11-07')?.url).toBe(dayOne.url);
    expect(pinForDay(pins, '2026-11-08')?.url).toBe(dayTwo.url);
    expect(pinForDay(pins, '2026-11-09')).toBeNull();
    expect(pinForDay(pins, null)).toBeNull();
  });

  it('replaces the pin for a day, and takes one out without touching the others', () => {
    const replaced = withPin([dayOne], { ...dayTwo, day: '2026-11-07' });
    expect(replaced).toHaveLength(1);
    expect(replaced[0]?.url).toBe(dayTwo.url);

    expect(withPin([dayOne], dayTwo)).toEqual([dayOne, dayTwo]);
    expect(withoutPin([dayOne, dayTwo], '2026-11-07')).toEqual([dayTwo]);
  });

  it('carries the one offset across a day by the match clock', () => {
    // Q1 is 6915 s into the video; a match twenty minutes later is 6915 + 1200.
    expect(manualStreamOffset(dayOne, '2026-11-07T16:21:58.914Z')).toBe(8115);
    // The anchor match itself lands on the offset that was typed.
    expect(manualStreamOffset(dayOne, dayOne.matchStart)).toBe(6915);
    // Before the anchor would be before the video starts, so there is nothing to jump to.
    expect(manualStreamOffset(dayOne, '2026-11-07T14:00:00Z')).toBeNull();
    expect(manualStreamOffset(dayOne, null)).toBeNull();
  });
});

describe('the site’s pinned streams', () => {
  it('reads the admin file into pins keyed by event, one list per event', () => {
    const pins = parseSharedStreams({
      app: 'ftcdash',
      version: 1,
      events: {
        '2026/USMISOQ': [
          {
            day: '2026-11-07',
            url: 'https://www.youtube.com/watch?v=s47802Jj5uk',
            offsetSeconds: 6915,
            matchId: 1,
            matchStart: '2026-11-07T16:01:58.914Z',
          },
        ],
        '2026/BRBHQ': [
          {
            day: '2026-11-28',
            url: 'https://www.youtube.com/watch?v=dmPYTiYy6S0',
            offsetSeconds: 1800,
            matchId: 8,
            matchStart: '2026-11-28T12:17:16.587Z',
          },
          {
            day: '2026-11-27',
            url: 'https://www.youtube.com/watch?v=s47802Jj5uk',
            offsetSeconds: 3600,
            matchId: 1,
            matchStart: '2026-11-27T18:02:45.212Z',
          },
        ],
      },
    });

    expect([...pins.keys()]).toEqual(['2026/USMISOQ', '2026/BRBHQ']);
    // Earliest day first, so a lookup by day does not depend on how the file was ordered.
    expect(pins.get('2026/BRBHQ')?.map((pin) => pin.day)).toEqual(['2026-11-27', '2026-11-28']);
    expect(pins.get('2026/USMISOQ')?.[0]?.offsetSeconds).toBe(6915);
  });

  it('drops events and pins it cannot trust, and reads nothing from a file that is not a list', () => {
    const pins = parseSharedStreams({
      events: {
        'not an event': [{ ...dayOne }],
        '2026/BADQ': [
          { ...dayOne, url: 'javascript:alert(1)' },
          { ...dayOne, day: 'whenever' },
          { ...dayOne, offsetSeconds: -3 },
        ],
        '2026/GOODQ': [{ ...dayOne }],
      },
    });

    expect([...pins.keys()]).toEqual(['2026/GOODQ']);
    expect(parseSharedStreams(null).size).toBe(0);
    expect(parseSharedStreams({ events: 'nope' }).size).toBe(0);
    expect(parseSharedStreams({}).size).toBe(0);
  });
});
