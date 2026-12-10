/**
 * The live score for one room, kept by `/scoring/state.php` on the PHP host. Each scorer page writes
 * only its own alliance's counts, so the red and blue phones never overwrite each other, and the board
 * polls the room while it is on screen.
 */

import { cleanRoom, sanitizeLiveScore, type LiveScoreState, type Side, type SideTally } from '../lib/scoring';
import { phpOrigin } from './phpOrigin';

export function scoreStateUrl(room: string): string {
  return `${phpOrigin()}/scoring/state.php?room=${encodeURIComponent(cleanRoom(room))}`;
}

async function toState(response: Response): Promise<LiveScoreState> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (payload as { error?: unknown } | null)?.error;
    throw new Error(typeof message === 'string' ? message : `The scoring server answered ${response.status}.`);
  }
  const state = sanitizeLiveScore(payload);
  if (!state) throw new Error('The scoring server returned an unreadable score.');
  return state;
}

/** The room as it stands. A room nobody has scored yet comes back empty rather than as an error. */
export async function fetchLiveScore(room: string, signal?: AbortSignal): Promise<LiveScoreState> {
  const response = await fetch(scoreStateUrl(room), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal,
  });
  return toState(response);
}

async function post(body: Record<string, unknown>): Promise<LiveScoreState> {
  const response = await fetch(`${phpOrigin()}/scoring/state.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
  return toState(response);
}

export interface SideWrite {
  state: LiveScoreState;
  /** True when the board had already started a new match, so the write was refused. */
  conflict: boolean;
}

/**
 * Replaces one alliance's counts, leaving the other side alone. `since` is the room's `resetAt` when
 * this page last read it: if the board has started the next match in the meantime the server answers
 * 409 with the room, which the scorer adopts rather than writing the finished match back.
 */
export async function pushSide(
  room: string,
  side: Side,
  tally: SideTally,
  since: string | null,
): Promise<SideWrite> {
  const response = await fetch(`${phpOrigin()}/scoring/state.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ room: cleanRoom(room), side, tally, since }),
  });
  if (response.status === 409) {
    const payload: unknown = await response.json().catch(() => null);
    const state = sanitizeLiveScore((payload as { state?: unknown } | null)?.state);
    if (state) return { state, conflict: true };
  }
  return { state: await toState(response), conflict: false };
}

export async function pushLabel(room: string, label: string): Promise<LiveScoreState> {
  return post({ room: cleanRoom(room), action: 'label', label });
}

/** Removes one finished match from the room's list, by the id the board shows for it. */
export async function deleteMatch(room: string, matchId: string): Promise<LiveScoreState> {
  return post({ room: cleanRoom(room), action: 'delete', matchId });
}

/** Starts the room again: both alliances back to zero, with the label the new match carries. */
export async function resetRoom(room: string, label: string): Promise<LiveScoreState> {
  return post({ room: cleanRoom(room), action: 'reset', label });
}
