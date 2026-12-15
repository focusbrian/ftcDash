import { eventDay } from './format';

const KEY_PREFIX = 'ftcdash.stream.v1.';

/**
 * A livestream pinned to an event by hand: for the events FTC Scout publishes no stream for, and
 * for a stream whose own start does not line up with when the matches actually ran.
 *
 * A pin is the stream for one day of the event — a two-day event is usually two broadcasts, and the
 * event's own stream URL only ever names one of them. The pairing is `offsetSeconds`: the point in
 * that day's video at which the anchoring match began, so one offset covers the day and every other
 * match on it is placed by its own clock against the anchor's.
 */
export interface ManualStream {
  /** The link as it was given: a YouTube video, or wherever the event is being watched. */
  url: string;
  /** Seconds into the video at which the anchoring match began. */
  offsetSeconds: number;
  /** The match the offset was taken from. */
  matchId: number;
  /** That match's own start time, ISO — the clock the offset is carried across by. */
  matchStart: string;
  /** The event's local date the anchoring match fell on, `2026-11-27`: the day this pin covers. */
  day: string;
}

function keyFor(season: number, code: string): string {
  return `${KEY_PREFIX}${season}.${code}`;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One stored record, checked rather than trusted — storage is user-editable and outlives versions. */
function parsePin(raw: unknown, timeZone: string): ManualStream | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.url !== 'string' || !/^https?:\/\//i.test(item.url)) return null;
  if (
    typeof item.offsetSeconds !== 'number' ||
    !Number.isFinite(item.offsetSeconds) ||
    item.offsetSeconds < 0
  ) {
    return null;
  }
  if (typeof item.matchStart !== 'string' || Number.isNaN(Date.parse(item.matchStart))) return null;
  // A pin stored before pins were per-day has no day: the match it was taken from still says which.
  const day =
    typeof item.day === 'string' && DAY.test(item.day)
      ? item.day
      : (eventDay(item.matchStart, timeZone) ?? '');
  return {
    url: item.url,
    offsetSeconds: Math.round(item.offsetSeconds),
    matchId: typeof item.matchId === 'number' && Number.isFinite(item.matchId) ? item.matchId : 0,
    matchStart: item.matchStart,
    day,
  };
}

/** Every stream pinned to this event in this browser, earliest day first. */
export function loadManualStreams(season: number, code: string, timeZone: string): ManualStream[] {
  try {
    const stored = window.localStorage.getItem(keyFor(season, code));
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    // A single pin used to be stored on its own, before days were kept; it still reads as one.
    const items = Array.isArray(parsed) ? parsed : [parsed];
    const pins: ManualStream[] = [];
    for (const item of items) {
      const pin = parsePin(item, timeZone);
      if (!pin) continue;
      const at = pins.findIndex((known) => known.day === pin.day);
      if (at >= 0) pins[at] = pin;
      else pins.push(pin);
    }
    return pins.sort((a, b) => a.day.localeCompare(b.day));
  } catch {
    return [];
  }
}

export function saveManualStreams(
  season: number,
  code: string,
  streams: readonly ManualStream[],
): void {
  try {
    if (streams.length === 0) window.localStorage.removeItem(keyFor(season, code));
    else window.localStorage.setItem(keyFor(season, code), JSON.stringify(streams));
  } catch {
    // Pinning a stream is a convenience; ignore storage failures (private mode, quota).
  }
}

const EVENT_KEY = /^(\d{4})\/([A-Za-z0-9]{1,32})$/;

/**
 * The site's own pins — `livestreams.json`, written by the admin page — read into the same shape,
 * keyed `2026/USMISOQ`. Every entry is narrowed like the stored ones: this file is data off the
 * internet and must never become anything else.
 */
export function parseSharedStreams(payload: unknown): Map<string, ManualStream[]> {
  const events = (payload as { events?: unknown } | null)?.events;
  const pins = new Map<string, ManualStream[]>();
  if (!events || typeof events !== 'object') return pins;
  for (const [key, list] of Object.entries(events as Record<string, unknown>)) {
    const named = EVENT_KEY.exec(key);
    if (!named || !Array.isArray(list)) continue;
    const clean: ManualStream[] = [];
    for (const item of list) {
      // The admin writes the day it means; a pin without one is not something to guess at, since the
      // guess would be in UTC and matches run late into the UTC night.
      const stored = item as { day?: unknown } | null;
      if (!stored || typeof stored !== 'object' || typeof stored.day !== 'string' || !DAY.test(stored.day)) {
        continue;
      }
      const pin = parsePin(item, 'UTC');
      if (!pin) continue;
      const at = clean.findIndex((known) => known.day === pin.day);
      if (at >= 0) clean[at] = pin;
      else clean.push(pin);
    }
    if (clean.length > 0) {
      pins.set(`${Number(named[1])}/${named[2]!.toUpperCase()}`, clean.sort((a, b) => a.day.localeCompare(b.day)));
    }
  }
  return pins;
}

/** The pin that covers a day — the broadcast that day was played in. */
export function pinForDay(pins: readonly ManualStream[], day: string | null): ManualStream | null {
  if (day === null) return null;
  return pins.find((pin) => pin.day === day) ?? null;
}

/** The list with this pin in place of whatever was pinned for its day. */
export function withPin(pins: readonly ManualStream[], pin: ManualStream): ManualStream[] {
  return [...pins.filter((known) => known.day !== pin.day), pin].sort((a, b) =>
    a.day.localeCompare(b.day),
  );
}

/** The list with its pin for a day taken out. */
export function withoutPin(pins: readonly ManualStream[], day: string): ManualStream[] {
  return pins.filter((pin) => pin.day !== day);
}

/**
 * Where a match falls in the pinned video: the anchor's offset, moved by however long after the
 * anchoring match this one started. A match before the anchor would be before the video begins, so
 * it has no answer.
 */
export function manualStreamOffset(manual: ManualStream, matchStart: string | null): number | null {
  if (matchStart === null) return null;
  const anchor = Date.parse(manual.matchStart);
  const match = Date.parse(matchStart);
  if (Number.isNaN(anchor) || Number.isNaN(match)) return null;
  const seconds = manual.offsetSeconds + Math.round((match - anchor) / 1000);
  return seconds < 0 ? null : seconds;
}
