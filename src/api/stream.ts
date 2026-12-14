/**
 * The stream lookup. A browser cannot read YouTube's pages itself (nor the event pages that index
 * the day's streams), so the reading is done on a server: the Vite dev server answers `/stream/`
 * while developing, and the PHP host (`/stream/` there too) answers for everyone else. Both answer
 * the same JSON — the broadcasts an event's livestream URL points at, with when each went on air.
 */

import { phpOrigin } from './phpOrigin';
import { parseStreamPayload, type StreamVideo } from '../lib/stream';

/** In dev the Vite plugin answers on this origin; a static host asks the PHP host, as it does for
 * the live scorer. */
function streamOrigin(): string {
  if (import.meta.env?.DEV) return '';
  return phpOrigin();
}

export function streamInfoUrl(liveStreamUrl: string): string {
  return `${streamOrigin()}/stream/?url=${encodeURIComponent(liveStreamUrl)}`;
}

/** One lookup per stream URL per session: the answer is the same every time a match is opened. */
const lookups = new Map<string, Promise<StreamVideo[]>>();

export function eventStreams(liveStreamUrl: string): Promise<StreamVideo[]> {
  const known = lookups.get(liveStreamUrl);
  if (known) return known;
  const pending = loadStreams(liveStreamUrl);
  lookups.set(liveStreamUrl, pending);
  // A failed lookup is not an answer — let the next match try again.
  pending.catch(() => lookups.delete(liveStreamUrl));
  return pending;
}

async function loadStreams(liveStreamUrl: string): Promise<StreamVideo[]> {
  const response = await fetch(streamInfoUrl(liveStreamUrl), {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`The stream lookup answered ${response.status}.`);
  return parseStreamPayload(await response.json(), liveStreamUrl);
}
