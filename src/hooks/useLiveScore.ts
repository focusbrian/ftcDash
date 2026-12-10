import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchLiveScore } from '../api/scoring';
import { emptyLiveScore, type LiveScoreState } from '../lib/scoring';

export interface LiveScoreView {
  state: LiveScoreState;
  status: 'loading' | 'live' | 'retrying';
  error: string | null;
  /** Replaces the shown state after this page changed it, so the board does not wait for a poll. */
  merge: (state: LiveScoreState) => void;
}

const POLL_MS = 1000;

/**
 * The board's view of a room: one request a second while the tab is in front, and none while it is
 * hidden. A failed poll keeps the score that is on screen and says so rather than blanking it.
 */
export function useLiveScore(room: string | null): LiveScoreView {
  const [state, setState] = useState<LiveScoreState>(() => emptyLiveScore(room ?? ''));
  const [status, setStatus] = useState<LiveScoreView['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const roomRef = useRef(room);

  const merge = useCallback((next: LiveScoreState) => setState(next), []);

  useEffect(() => {
    roomRef.current = room;
    if (!room) {
      setState(emptyLiveScore(''));
      setStatus('loading');
      return;
    }

    let cancelled = false;
    let timer: number | null = null;
    const controller = new AbortController();

    const poll = () => {
      fetchLiveScore(room, controller.signal)
        .then((next) => {
          if (cancelled || roomRef.current !== room) return;
          setState(next);
          setStatus('live');
          setError(null);
        })
        .catch((reason: unknown) => {
          if (cancelled || controller.signal.aborted) return;
          setStatus((current) => (current === 'loading' ? 'retrying' : current));
          setError(reason instanceof Error ? reason.message : 'The score could not be read.');
        })
        .finally(() => {
          if (!cancelled) timer = window.setTimeout(tick, POLL_MS);
        });
    };

    const tick = () => {
      if (document.visibilityState === 'hidden') {
        timer = window.setTimeout(tick, POLL_MS);
        return;
      }
      poll();
    };

    setStatus('loading');
    setState(emptyLiveScore(room));
    tick();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (timer !== null) window.clearTimeout(timer);
        poll();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [room]);

  return { state, status, error, merge };
}
