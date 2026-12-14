const KEY_PREFIX = 'ftcdash.stream.v1.';

/**
 * A livestream pinned to an event by hand: for the events FTC Scout publishes no stream for, and
 * for a stream whose own start does not line up with when the matches actually ran. The pairing is
 * `offsetSeconds` — the point in the video at which the anchoring match began — so one offset is
 * enough for the whole event: every other match is placed by its own clock against the anchor's.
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
}

function keyFor(season: number, code: string): string {
  return `${KEY_PREFIX}${season}.${code}`;
}

/** The stream pinned to this event in this browser, if there is one. */
export function loadManualStream(season: number, code: string): ManualStream | null {
  try {
    const raw = window.localStorage.getItem(keyFor(season, code));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const item = parsed as Record<string, unknown>;
    if (typeof item.url !== 'string' || !/^https?:\/\//i.test(item.url)) return null;
    if (
      typeof item.offsetSeconds !== 'number' ||
      !Number.isFinite(item.offsetSeconds) ||
      item.offsetSeconds < 0
    ) {
      return null;
    }
    if (typeof item.matchStart !== 'string' || Number.isNaN(Date.parse(item.matchStart))) return null;
    return {
      url: item.url,
      offsetSeconds: Math.round(item.offsetSeconds),
      matchId: typeof item.matchId === 'number' && Number.isFinite(item.matchId) ? item.matchId : 0,
      matchStart: item.matchStart,
    };
  } catch {
    return null;
  }
}

export function saveManualStream(season: number, code: string, stream: ManualStream | null): void {
  try {
    if (stream === null) window.localStorage.removeItem(keyFor(season, code));
    else window.localStorage.setItem(keyFor(season, code), JSON.stringify(stream));
  } catch {
    // Pinning a stream is a convenience; ignore storage failures (private mode, quota).
  }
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
