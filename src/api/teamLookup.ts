import { gql } from './client';
import { firstTeamSeason } from './first';
import { toaTeamSeason } from './orangeAlliance';
import { PROVIDERS } from './eventSource';
import { TEAM_EVENTS_QUERY } from './queries';
import { API_SOURCE_LABELS, type ApiSource } from '../lib/settings';
import { defaultSeason } from '../lib/route';
import type { RawTeamSeason } from './raw';

const TEAM_QUERY = `
query TeamName($number: Int!) {
  teamByNumber(number: $number) {
    number
    name
    schoolName
  }
}`;

interface TeamNameResult {
  teamByNumber: { number: number; name: string; schoolName: string } | null;
}

export interface TeamName {
  name: string;
  schoolName: string | null;
}

export interface TeamEvents {
  name: string | null;
  codes: string[];
}

type Provider = Exclude<ApiSource, 'auto'>;

function wasAborted(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (error instanceof DOMException && error.name === 'AbortError');
}

/**
 * Tries each provider the event data uses, in the same order, and stops at the first that knows the
 * team. A source picked in settings is used alone, so a failure is reported rather than quietly
 * answered by another provider.
 */
async function fromProviders<T>(
  source: ApiSource,
  signal: AbortSignal,
  load: (provider: Provider) => Promise<T | null>,
): Promise<T | null> {
  const errors: string[] = [];
  for (const provider of source === 'auto' ? PROVIDERS : [source]) {
    try {
      const found = await load(provider);
      if (found) return found;
    } catch (error) {
      if (wasAborted(error, signal)) throw error;
      errors.push(`${API_SOURCE_LABELS[provider]}: ${error instanceof Error ? error.message : 'Request failed.'}`);
    }
  }
  if (errors.length > 0) throw new Error(errors.join(' '));
  return null;
}

/** A team's name, for naming assets of teams outside the loaded event. */
export async function lookUpTeam(
  teamNumber: number,
  signal: AbortSignal,
  source: ApiSource = 'auto',
): Promise<TeamName | null> {
  return fromProviders(source, signal, async (provider) => {
    if (provider === 'orangeAlliance') {
      const { data } = await toaTeamSeason(defaultSeason(), teamNumber, signal);
      return data.team?.name ? { name: data.team.name, schoolName: data.team.schoolName } : null;
    }
    if (provider === 'first') {
      const { data } = await firstTeamSeason(defaultSeason(), teamNumber, signal);
      return data.team ? { name: data.team.name, schoolName: data.team.schoolName } : null;
    }
    const { teamByNumber } = await gql<TeamNameResult>(TEAM_QUERY, { number: teamNumber }, signal);
    return teamByNumber ? { name: teamByNumber.name, schoolName: teamByNumber.schoolName } : null;
  });
}

/** The team and the events it played that season - what a team number typed into a search answers. */
export async function lookUpTeamEvents(
  season: number,
  teamNumber: number,
  signal: AbortSignal,
  source: ApiSource = 'auto',
): Promise<TeamEvents> {
  const found = await fromProviders(source, signal, async (provider) => {
    if (provider === 'orangeAlliance') {
      const { data } = await toaTeamSeason(season, teamNumber, signal);
      return data.team || data.events.length > 0
        ? { name: data.team?.name ?? null, codes: data.events.map((event) => event.code) }
        : null;
    }
    if (provider === 'first') {
      const { data } = await firstTeamSeason(season, teamNumber, signal);
      return data.team ? { name: data.team.name, codes: data.events.map((event) => event.code) } : null;
    }
    const { teamByNumber } = await gql<{ teamByNumber: RawTeamSeason | null }>(
      TEAM_EVENTS_QUERY,
      { season, number: teamNumber },
      signal,
    );
    return teamByNumber
      ? { name: teamByNumber.name, codes: teamByNumber.events.map((entry) => entry.event.code) }
      : null;
  });
  return found ?? { name: null, codes: [] };
}
