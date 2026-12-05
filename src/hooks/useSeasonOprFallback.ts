import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPriorEventOpr } from '../api/seasonOpr';
import type { SeasonOprFallback } from '../lib/teams';
import type { ApiSource } from '../lib/settings';
import type { TeamStrength } from '../types';

interface State {
  key: string;
  values: SeasonOprFallback;
  failed: number;
}

const NONE: SeasonOprFallback = new Map();

/**
 * The most recent OPR of every team that has none at this event yet, so projections have something
 * to work with before the first match is scored. A prior event carries every team that played it,
 * so resolving an entire event costs a handful of requests rather than one per team — which is what
 * the data providers rate-limit.
 */
export function useSeasonOprFallback(
  teams: readonly TeamStrength[],
  season: number | null,
  eventStart: string | null,
  source: ApiSource,
): { values: SeasonOprFallback; failed: number } {
  const pending = useMemo(
    () => teams.filter((team) => !team.hasOpr).map((team) => team.teamNumber),
    [teams],
  );
  const before = eventStart?.slice(0, 10) ?? '';
  const key = season === null ? '' : `${source}:${season}:${before}:${pending.join(',')}`;

  // The list is only read by the effect, which is keyed by the cheaper string above.
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const [state, setState] = useState<State>({ key: '', values: NONE, failed: 0 });

  useEffect(() => {
    if (season === null || !/^\d{4}-\d{2}-\d{2}$/.test(before)) {
      setState({ key, values: NONE, failed: 0 });
      return;
    }

    const teamNumbers = pendingRef.current;
    if (teamNumbers.length === 0) {
      setState({ key, values: NONE, failed: 0 });
      return;
    }

    const controller = new AbortController();
    loadPriorEventOpr(season, teamNumbers, before, controller.signal, source, (values) => {
      // Show each team as it resolves: walking a big event's history takes a while.
      if (!controller.signal.aborted) setState({ key, values, failed: 0 });
    })
      .then(({ values, failed }) => {
        if (!controller.signal.aborted) setState({ key, values, failed });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('Prior-event OPR could not be loaded:', error);
        setState({ key, values: NONE, failed: teamNumbers.length });
      });

    return () => controller.abort();
  }, [key, season, before, source]);

  return state.key === key ? state : { values: NONE, failed: 0 };
}
