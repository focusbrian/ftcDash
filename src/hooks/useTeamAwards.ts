import { useEffect, useState } from 'react';
import { gql } from '../api/client';
import { firstTeamAwards } from '../api/first';
import { TEAM_AWARDS_QUERY } from '../api/queries';
import { mergeAwards, namedAward, normalizeAward, type TeamAward } from '../lib/awards';
import type { RawTeamAwards } from '../api/raw';

export interface TeamAwards {
  status: 'idle' | 'loading' | 'ready' | 'error';
  awards: TeamAward[];
}

const cache = new Map<string, TeamAward[]>();
const EMPTY: TeamAwards = { status: 'idle', awards: [] };

interface State {
  key: string | null;
  awards: TeamAwards;
}

/**
 * A team's season of awards, from both sources at once: FIRST lists every award it assigned that
 * season, FTC Scout knows where each one placed. Whichever answers alone is used alone.
 */
async function loadAwards(season: number, teamNumber: number, signal: AbortSignal): Promise<TeamAward[]> {
  // Asked together: FIRST knows every award but never the placing, FTC Scout knows the placing.
  const scoutAwards = gql<{ teamByNumber: RawTeamAwards | null }>(
    TEAM_AWARDS_QUERY,
    { season, number: teamNumber },
    signal,
  ).then(({ teamByNumber }) => (teamByNumber?.awards ?? []).map(normalizeAward));
  const firstAwards = firstTeamAwards(season, teamNumber, signal).then((payload) =>
    payload.data.map(namedAward),
  );

  const [scout, first] = await Promise.allSettled([scoutAwards, firstAwards]);
  if (signal.aborted) throw new DOMException('The awards request was cancelled.', 'AbortError');
  if (scout.status === 'rejected' && first.status === 'rejected') {
    throw scout.reason instanceof Error ? scout.reason : new Error('Awards could not be loaded.');
  }
  return mergeAwards(
    scout.status === 'fulfilled' ? scout.value : [],
    first.status === 'fulfilled' ? first.value : [],
  );
}

/** Awards a team won this season, most recent event first. Fetched once per team and cached for the session. */
export function useTeamAwards(teamNumber: number | null, season: number | null): TeamAwards {
  const key = teamNumber !== null && season !== null ? `${season}:${teamNumber}` : null;
  const [state, setState] = useState<State>(() => {
    const cached = key ? cache.get(key) : undefined;
    if (cached) return { key, awards: { status: 'ready', awards: cached } };
    return { key, awards: key ? { status: 'loading', awards: [] } : EMPTY };
  });

  useEffect(() => {
    if (key === null || teamNumber === null || season === null) {
      setState({ key, awards: EMPTY });
      return;
    }

    const cached = cache.get(key);
    if (cached) {
      setState({ key, awards: { status: 'ready', awards: cached } });
      return;
    }

    const controller = new AbortController();
    setState({ key, awards: { status: 'loading', awards: [] } });

    loadAwards(season, teamNumber, controller.signal)
      .then((awards) => {
        if (controller.signal.aborted) return;
        cache.set(key, awards);
        setState({ key, awards: { status: 'ready', awards } });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setState({ key, awards: { status: 'error', awards: [] } });
      });

    return () => controller.abort();
  }, [key, teamNumber, season]);

  if (state.key !== key) return key === null ? EMPTY : { status: 'loading', awards: [] };
  return state.awards;
}
