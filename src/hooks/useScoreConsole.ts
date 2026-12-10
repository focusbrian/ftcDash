import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchLiveScore, pushSide } from '../api/scoring';
import { phpOrigin } from '../api/phpOrigin';
import { bump, emptyTally, sanitizeTally, withTeams, type Side, type SideTally } from '../lib/scoring';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export interface ScoreConsole {
  /** `loading` until the room's current score is known, so a tap cannot clobber it. */
  status: 'loading' | 'ready' | 'offline';
  tally: SideTally;
  save: SaveState;
  error: string | null;
  /** Something the scorekeeper needs to know, such as the board having started a new match. */
  notice: string | null;
  add: (path: string, delta?: number) => void;
  setTeams: (teams: (number | null)[]) => void;
  undo: () => void;
  canUndo: boolean;
  clear: () => void;
}

const PUSH_DELAY_MS = 350;
const RETRY_DELAY_MS = 2500;
const HISTORY = 30;

function localKey(room: string, side: Side): string {
  return `ftcdash.liveScore.${room}.${side}`;
}

function readLocal(room: string, side: Side): SideTally | null {
  try {
    const raw = window.localStorage.getItem(localKey(room, side));
    return raw ? sanitizeTally(JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeLocal(room: string, side: Side, tally: SideTally): void {
  try {
    window.localStorage.setItem(localKey(room, side), JSON.stringify(tally));
  } catch {
    // Full or blocked storage is not worth interrupting a scorekeeper over.
  }
}

/**
 * One alliance's scorer. The local tally is what the scorekeeper sees, and every change is pushed to
 * the room shortly after the tap: a flaky gym network costs a retry, never a re-tap. The whole half is
 * sent each time, so a refresh restores the score even if the page died mid-match, and the other
 * alliance's half is never touched.
 */
export function useScoreConsole(room: string, side: Side): ScoreConsole {
  const [status, setStatus] = useState<ScoreConsole['status']>('loading');
  const [tally, setTally] = useState<SideTally>(emptyTally);
  const [save, setSave] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const current = useRef<SideTally>(emptyTally());
  const history = useRef<SideTally[]>([]);
  const pending = useRef<SideTally | null>(null);
  const timer = useRef<number | null>(null);
  /** The room's `resetAt` this page is scoring against; the server refuses a write from another match. */
  const since = useRef<string | null>(null);

  const flush = useCallback(
    (value: SideTally) => {
      pending.current = null;
      setSave('saving');
      pushSide(room, side, value, since.current)
        .then(({ state, conflict }) => {
          since.current = state.resetAt;
          setSave('saved');
          setError(null);
          if (conflict) {
            // The board started the next match: take the room's half rather than resurrect the old one.
            current.current = state[side];
            setTally(state[side]);
            history.current = [];
            setCanUndo(false);
            setNotice('The board started a new match — this page is scoring it now.');
            writeLocal(room, side, state[side]);
            return;
          }
          writeLocal(room, side, value);
        })
        .catch((reason: unknown) => {
          setSave('error');
          setError(reason instanceof Error ? reason.message : 'The score could not be sent.');
          pending.current = value;
          if (timer.current !== null) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            if (pending.current) flush(pending.current);
          }, RETRY_DELAY_MS);
        });
    },
    [room, side],
  );

  const schedule = useCallback(
    (value: SideTally) => {
      pending.current = value;
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (pending.current) flush(pending.current);
      }, PUSH_DELAY_MS);
    },
    [flush],
  );

  // The room is read once: after that this page is the authority on its own alliance.
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setSave('idle');
    setError(null);
    setNotice(null);
    history.current = [];
    setCanUndo(false);

    fetchLiveScore(room, controller.signal)
      .then((state) => {
        if (controller.signal.aborted) return;
        since.current = state.resetAt;
        current.current = state[side];
        setTally(state[side]);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        // Offline: pick up this device's last tally so a dropped connection does not lose the match.
        const stored = readLocal(room, side) ?? emptyTally();
        current.current = stored;
        setTally(stored);
        setStatus('offline');
      });

    return () => controller.abort();
  }, [room, side]);

  const commit = useCallback(
    (next: SideTally, record = true) => {
      if (record) {
        history.current = [...history.current.slice(-(HISTORY - 1)), current.current];
        setCanUndo(true);
      }
      setNotice(null);
      current.current = next;
      setTally(next);
      writeLocal(room, side, next);
      schedule(next);
    },
    [room, side, schedule],
  );

  const add = useCallback(
    (path: string, delta = 1) => {
      const next = bump(current.current, path, delta);
      if (next !== current.current) commit(next);
    },
    [commit],
  );

  const setTeams = useCallback(
    (teams: (number | null)[]) => {
      const next = withTeams(current.current, teams);
      if (next !== current.current) commit(next);
    },
    [commit],
  );

  const undo = useCallback(() => {
    const previous = history.current.pop();
    setCanUndo(history.current.length > 0);
    if (previous) commit(previous, false);
  }, [commit]);

  const clear = useCallback(() => commit(emptyTally()), [commit]);

  // A scorekeeper who closes the tab must not lose the last few taps sitting in the debounce.
  useEffect(() => {
    const send = () => {
      const value = pending.current;
      if (!value) return;
      pending.current = null;
      void fetch(`${phpOrigin()}/scoring/state.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room, side, tally: value }),
        keepalive: true,
      }).catch(() => undefined);
    };
    window.addEventListener('pagehide', send);
    return () => {
      window.removeEventListener('pagehide', send);
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [room, side]);

  return { status, tally, save, error, notice, add, setTeams, undo, canUndo, clear };
}
