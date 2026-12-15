/**
 * The streams the site admin has pinned to events: `livestreams.json` at the site root, written by
 * `/admin/` on a PHP host and shipped empty on static ones. Read once per page load, the way the
 * shared asset library is.
 */

import { parseSharedStreams, type ManualStream } from '../lib/streamOverride';

const STREAMS_FILE = 'livestreams.json';

export function livestreamsUrl(baseUrl: string, stamp: number | string = Date.now()): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}${STREAMS_FILE}?v=${encodeURIComponent(String(stamp))}`;
}

/** One fetch per page load, shared by every caller. Cleared on failure so a later caller retries. */
let pending: Promise<Map<string, ManualStream[]>> | null = null;

async function load(): Promise<Map<string, ManualStream[]>> {
  const response = await fetch(livestreamsUrl(import.meta.env.BASE_URL), { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${STREAMS_FILE} returned ${response.status}`);
  return parseSharedStreams(await response.json());
}

/** The pins for one event's day, or none when the host has no file or the fetch fails. */
export async function sharedPinsFor(season: number, code: string): Promise<ManualStream[]> {
  try {
    pending ??= load();
    pending.catch(() => {
      pending = null;
    });
    const pins = await pending;
    return pins.get(`${season}/${code.toUpperCase()}`) ?? [];
  } catch {
    return [];
  }
}
