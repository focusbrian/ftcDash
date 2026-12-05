import { useEffect, useState } from 'react';
import { gql } from '../api/client';
import { firstTeamAwards } from '../api/first';
import { TEAM_AWARDS_QUERY } from '../api/queries';
import { namedAward, normalizeAward, sortAwards, type TeamAward } from '../lib/awards';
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

function wasAborted(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (error instanceof DOMException && error.name === 'AbortError');
}

/**
 * FIRST publishes a team's whole season of awards in one request, and it is the authority for the
 * events it runs; FTC Scout still answers when FIRST is unavailable or does not carry the season.
 */
async function loadAwards(season: number, teamNumber: number, signal: AbortSignal): Promise<TeamAward[]> {
  try {
    const { data } = await firstTeamAwards(season, teamNumber, signal);
    return sortAwards(data.map(namedAward));
  } catch (error) {
    if (wasAborted(error, signal)) throw error;
  }

  const { teamByNumber } = await gql<{ teamByNumber: RawTeamAwards | null }>(
    TEAM_AWARDS_QUERY,
    { season, number: teamNumber },
    signal,
  );
  return sortAwards((teamByNumber?.awards ?? []).map(normalizeAward));
}

/** Awards a team won this season, most recent event first. One request per team, cached for the session. */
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
