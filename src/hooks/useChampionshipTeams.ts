import { useEffect, useState } from 'react';
import { firstChampionshipTeams, type FirstChampionship } from '../api/first';

export interface ChampionshipTeams {
  status: 'idle' | 'loading' | 'ready' | 'unavailable';
  /** The championship events whose team lists the numbers came from, for the badge's tooltip. */
  championships: FirstChampionship[];
  teams: ReadonlySet<number>;
  updatedAt: string | null;
}

const cache = new Map<string, { championships: FirstChampionship[]; teams: number[]; updatedAt: string }>();
const NO_TEAMS: ReadonlySet<number> = new Set();
const IDLE: ChampionshipTeams = { status: 'idle', championships: [], teams: NO_TEAMS, updatedAt: null };
const LOADING: ChampionshipTeams = { status: 'loading', championships: [], teams: NO_TEAMS, updatedAt: null };
const UNAVAILABLE: ChampionshipTeams = { status: 'unavailable', championships: [], teams: NO_TEAMS, updatedAt: null };

interface State {
  key: string | null;
  value: ChampionshipTeams;
}

/**
 * The teams FIRST lists for the season's championship events in this event's region, so a team
 * number can be marked as advancing. One request per event, cached for the session; an event that
 * is itself a championship (or one FIRST gives no region) has no list to compare against.
 */
export function useChampionshipTeams(season: number | null, code: string | null): ChampionshipTeams {
  const key = season !== null && code ? `${season}:${code.toUpperCase()}` : null;
  const [state, setState] = useState<State>(() => {
    const cached = key ? cache.get(key) : undefined;
    return {
      key,
      value: cached
        ? { status: 'ready', championships: cached.championships, teams: new Set(cached.teams), updatedAt: cached.updatedAt }
        : key ? LOADING : IDLE,
    };
  });

  useEffect(() => {
    if (key === null || season === null || !code) {
      setState({ key, value: IDLE });
      return;
    }

    const cached = cache.get(key);
    if (cached) {
      setState({
        key,
        value: { status: 'ready', championships: cached.championships, teams: new Set(cached.teams), updatedAt: cached.updatedAt },
      });
      return;
    }

    const controller = new AbortController();
    setState({ key, value: LOADING });
    firstChampionshipTeams(season, code, controller.signal)
      .then(({ data, updatedAt }) => {
        if (controller.signal.aborted) return;
        cache.set(key, { championships: data.championships, teams: data.teams, updatedAt });
        setState({
          key,
          value: { status: 'ready', championships: data.championships, teams: new Set(data.teams), updatedAt },
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setState({ key, value: UNAVAILABLE });
      });

    return () => controller.abort();
  }, [key, season, code]);

  if (state.key !== key) return key === null ? IDLE : LOADING;
  return state.value;
}
