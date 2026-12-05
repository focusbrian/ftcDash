import { eventOpr } from '../lib/opr';
import type { EventData, EventSummary, Match, MatchTeamEntry, RealScores, TeamStrength } from '../types';
import type { FallbackData } from './orangeAlliance';

interface FirstEvent {
  code: string;
  name: string;
  dateStart: string;
  dateEnd: string;
  typeName: string | null;
  timezone: string | null;
  venue: string | null;
  address: string | null;
  city: string | null;
  stateprov: string | null;
  country: string | null;
  website: string | null;
  liveStreamUrl: string | null;
  fieldCount: number | null;
  regionCode: string | null;
}

interface FirstTeam {
  teamNumber: number;
  nameShort: string | null;
  nameFull: string | null;
  schoolName: string | null;
}

interface FirstRanking {
  teamNumber: number;
  rank: number;
  sortOrder1: number;
  matchesPlayed: number;
}

interface FirstMatch {
  description: string | null;
  tournamentLevel: string;
  series: number;
  matchNumber: number;
  startTime: string | null;
  actualStartTime: string | null;
  postResultTime: string | null;
  scoreRedFinal: number | null;
  scoreBlueFinal: number | null;
  scoreRedAuto: number | null;
  scoreBlueAuto: number | null;
  scoreRedFoul: number | null;
  scoreBlueFoul: number | null;
  teams: {
    teamNumber: number | null;
    station: string | null;
    teamName: string | null;
    surrogate: boolean;
    noShow: boolean;
    dq: boolean | null;
    onField: boolean | null;
  }[] | null;
}

interface FirstScore {
  matchSeries: number;
  matchNumber: number;
  alliances: { alliance: string; autoPoints?: number; teleopPoints?: number }[] | null;
}

interface FirstData {
  events?: FirstEvent[];
  event?: FirstEvent;
  teams?: FirstTeam[];
  rankings?: FirstRanking[];
  qualification?: FirstMatch[];
  playoff?: FirstMatch[];
  qualificationScores?: FirstScore[];
  playoffScores?: FirstScore[];
  /** Award assignments, for the season-awards request. */
  awards?: FirstAward[];
  /** The region's championship events, for the championship team-list request. */
  championships?: FirstChampionship[];
  championshipTeams?: number[];
}

interface FirstAward {
  awardId: number;
  name: string | null;
  eventCode: string;
  eventName: string;
  eventStart: string;
  person: string | null;
}

/** A FIRST championship event, as the team-list request names it. */
export interface FirstChampionship {
  code: string;
  name: string;
  start: string;
}

export function firstSummary(event: FirstEvent): EventSummary {
  if (!event.code || !event.name || !event.dateStart || !event.dateEnd) {
    throw new Error('FIRST returned an event without a code, name, or date.');
  }
  const types: Record<string, string> = {
    'League Meet': 'LeagueMeet', Qualifier: 'Qualifier',
    Championship: 'Championship', 'FIRST Championship': 'Championship',
    'Super Qualifier': 'Qualifier', 'League Tournament': 'LeagueTournament',
  };
  return {
    code: event.code.toUpperCase(), name: event.name,
    start: event.dateStart.slice(0, 10), end: event.dateEnd.slice(0, 10),
    type: types[event.typeName ?? ''] ?? 'Other', hasMatches: null,
    region: event.regionCode,
  };
}

function stableId(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return (hash >>> 0) || 1;
}

function matchKey(match: { series: number; matchNumber: number }): string {
  return `${match.series}-${match.matchNumber}`;
}

function scoreKey(score: FirstScore): string {
  return `${score.matchSeries}-${score.matchNumber}`;
}

function firstMatch(match: FirstMatch, season: number, code: string, level: 'Quals' | 'DoubleElim', detail?: FirstScore): Match {
  if (!Number.isInteger(match.series) || !Number.isInteger(match.matchNumber) || !Array.isArray(match.teams) ||
      match.tournamentLevel !== (level === 'Quals' ? 'QUALIFICATION' : 'PLAYOFF')) {
    throw new Error('FIRST returned an unsupported match.');
  }
  const entries = match.teams.map((team): MatchTeamEntry => {
    if (!Number.isInteger(team.teamNumber) || !team.teamNumber || !/^(Red|Blue)[12]$/.test(team.station ?? '') ||
        typeof team.surrogate !== 'boolean' || typeof team.noShow !== 'boolean') {
      throw new Error('FIRST returned an unsupported match participant.');
    }
    return {
      teamNumber: team.teamNumber, name: team.teamName ?? '',
      alliance: team.station!.startsWith('Red') ? 'Red' : 'Blue',
      station: team.station!.endsWith('1') ? 'One' : 'Two',
      surrogate: team.surrogate, noShow: team.noShow, dq: team.dq === true, onField: team.onField !== false,
    };
  });
  const played = Boolean(match.postResultTime);
  const scores = (side: 'Red' | 'Blue'): RealScores | null => {
    if (!played) return null;
    const total = match[`score${side}Final`];
    const auto = match[`score${side}Auto`];
    const penalties = match[side === 'Red' ? 'scoreBlueFoul' : 'scoreRedFoul'];
    if (total === null || auto === null || penalties === null ||
        ![total, auto, penalties].every((value) => Number.isFinite(value) && value >= 0)) {
      throw new Error('FIRST returned an incomplete match score.');
    }
    let teleop = total - auto - penalties;
    if (teleop < 0) {
      const alliance = detail?.alliances?.find((item) => item.alliance === side);
      if (alliance?.autoPoints !== auto || typeof alliance.teleopPoints !== 'number' ||
          !Number.isFinite(alliance.teleopPoints) || alliance.teleopPoints < 0) {
        throw new Error('FIRST returned an unsupported disqualified alliance score.');
      }
      teleop = alliance.teleopPoints;
    }
    return { total, auto, teleop, penalties };
  };
  return {
    id: stableId(`${season}-${code}-${level}-${matchKey(match)}`),
    matchNum: level === 'Quals' ? match.matchNumber : Number(/Match\s+(\d+)\s*$/i.exec(match.description ?? '')?.[1] ?? match.series),
    level, series: level === 'Quals' ? match.series : 0,
    description: match.description ?? '', played,
    scheduledStartTime: match.startTime, actualStartTime: match.actualStartTime,
    sides: (['Red', 'Blue'] as const).map((alliance) => ({
      alliance, entries: entries.filter((entry) => entry.alliance === alliance), scores: scores(alliance),
    })),
  };
}

export function firstEvent(data: FirstData, season: number): EventData {
  if (!data.event || !Array.isArray(data.teams) || !Array.isArray(data.rankings) ||
      !Array.isArray(data.qualification) || !Array.isArray(data.playoff) ||
      !Array.isArray(data.qualificationScores) || !Array.isArray(data.playoffScores)) {
    throw new Error('FIRST returned incomplete event data.');
  }
  const event = data.event;
  const summary = firstSummary(event);
  const ranks = new Map(data.rankings.map((item) => [item.teamNumber, item]));
  const teams = new Map<number, TeamStrength>();
  for (const team of data.teams) {
    if (!Number.isInteger(team.teamNumber) || team.teamNumber <= 0 || teams.has(team.teamNumber)) {
      throw new Error('FIRST returned an invalid or duplicate team.');
    }
    const rank = ranks.get(team.teamNumber);
    teams.set(team.teamNumber, {
      teamNumber: team.teamNumber, name: team.nameShort ?? team.nameFull ?? `Team ${team.teamNumber}`,
      schoolName: team.schoolName ?? '', rank: rank && rank.rank > 0 ? rank.rank : null,
      rp: rank?.sortOrder1 ?? null, matchesPlayed: rank?.matchesPlayed ?? 0,
      oprAuto: 0, oprTeleop: 0, sigma: 0, hasOpr: false,
    });
  }
  const makeMatches = (schedule: FirstMatch[], scores: FirstScore[], level: 'Quals' | 'DoubleElim') => {
    const details = new Map(scores.map((score) => [scoreKey(score), score]));
    if (details.size !== scores.length) throw new Error('FIRST returned duplicate score details.');
    return schedule.map((match) => firstMatch(match, season, summary.code, level, details.get(matchKey(match))));
  };
  const matches = [
    ...makeMatches(data.qualification, data.qualificationScores, 'Quals'),
    ...makeMatches(data.playoff, data.playoffScores, 'DoubleElim'),
  ];
  if (new Set(matches.map((match) => match.id)).size !== matches.length) {
    throw new Error('FIRST returned conflicting match identifiers.');
  }
  matches.sort((a, b) => a.level === b.level ? a.matchNum - b.matchNum : a.level === 'Quals' ? -1 : 1);
  for (const [number, opr] of eventOpr(matches)) {
    const team = teams.get(number);
    if (team) Object.assign(team, { oprAuto: opr.auto, oprTeleop: opr.teleop, hasOpr: true });
  }
  return {
    season, code: summary.code, name: summary.name, start: summary.start, end: summary.end,
    timezone: event.timezone ?? '', address: event.address, website: event.website,
    liveStreamUrl: event.liveStreamUrl, type: summary.type, fieldCount: event.fieldCount,
    regionCode: event.regionCode,
    location: { venue: event.venue, city: event.city ?? '', state: event.stateprov ?? '', country: event.country ?? '' },
    teams, matches,
  };
}

interface FirstQuery {
  code?: string;
  team?: number;
  awards?: number;
  championship?: string;
}

async function fetchFirst(season: number, query: FirstQuery, signal?: AbortSignal): Promise<FallbackData<FirstData>> {
  const url = new URL(`${import.meta.env.BASE_URL}first/`, window.location.origin);
  url.searchParams.set('season', String(season));
  if (query.code) url.searchParams.set('code', query.code);
  if (query.team !== undefined) url.searchParams.set('team', String(query.team));
  if (query.awards !== undefined) url.searchParams.set('awards', String(query.awards));
  if (query.championship) url.searchParams.set('championship', query.championship);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 90_000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) {
      let reason: unknown;
      try {
        const body: unknown = await response.json();
        if (body && typeof body === 'object' && 'reason' in body) reason = body.reason;
      } catch (error) {
        if (controller.signal.aborted) throw error;
      }
      const guidance = reason === 'configuration'
        ? ' Check the FIRST username and token configuration on the server.'
        : reason === 'authentication'
          ? ' FIRST rejected access; check the username, token and API permissions.'
          : reason === 'upstream'
            ? ' The FIRST API could not be reached or returned an error.'
            : reason === 'server' ? ' Check the PHP server error log for details.' : '';
      throw new Error(`FIRST fallback returned HTTP ${response.status}.${guidance}`);
    }
    const payload = await response.json() as FallbackData<FirstData>;
    if (!payload.data || typeof payload.updatedAt !== 'string' ||
        Number.isNaN(Date.parse(payload.updatedAt)) || typeof payload.stale !== 'boolean') {
      throw new Error('FIRST fallback returned an invalid response.');
    }
    return payload;
  } catch (error) {
    if (timedOut && !signal?.aborted) throw new Error('FIRST fallback timed out.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function firstEvents(season: number, signal?: AbortSignal): Promise<FallbackData<EventSummary[]>> {
  const response = await fetchFirst(season, {}, signal);
  if (!Array.isArray(response.data.events)) throw new Error('FIRST returned an invalid event list.');
  return { ...response, data: response.data.events.map(firstSummary) };
}

export async function firstTeamEvents(season: number, team: number, signal?: AbortSignal): Promise<FallbackData<EventSummary[]>> {
  const response = await firstTeamSeason(season, team, signal);
  return { ...response, data: response.data.events };
}

/**
 * Awards a team won across the whole season, from FIRST's `/{season}/awards/{teamNumber}` — one
 * request, with each assignment joined to its event's name and date.
 */
export async function firstTeamAwards(season: number, team: number, signal?: AbortSignal): Promise<FallbackData<FirstAward[]>> {
  const response = await fetchFirst(season, { awards: team }, signal);
  if (!Array.isArray(response.data.awards)) throw new Error('FIRST returned an invalid award list.');
  return { ...response, data: response.data.awards };
}

/**
 * The teams on this event region's championship lists, from FIRST's own event and team records. The
 * season's events are compared by region, so a split championship (Michigan runs NW and SE) unions
 * its lists instead of picking one.
 */
export async function firstChampionshipTeams(
  season: number,
  code: string,
  signal?: AbortSignal,
): Promise<FallbackData<{ championships: FirstChampionship[]; teams: number[] }>> {
  const response = await fetchFirst(season, { championship: code }, signal);
  const { championships, championshipTeams } = response.data;
  if (!Array.isArray(championships) || !Array.isArray(championshipTeams) ||
      championships.some((event) => typeof event?.code !== 'string' || typeof event?.name !== 'string') ||
      championshipTeams.some((team) => !Number.isInteger(team))) {
    throw new Error('FIRST returned an invalid championship team list.');
  }
  return { ...response, data: { championships, teams: championshipTeams } };
}

export interface FirstTeamSeason {
  /** FIRST's own record of the team, or null when it did not register that season. */
  team: { number: number; name: string; schoolName: string | null } | null;
  events: EventSummary[];
}

/**
 * A team's record and the events it played, which is everything a team number typed into a search
 * answers with. FIRST keeps both, so one request covers the name and the event list.
 */
export async function firstTeamSeason(season: number, team: number, signal?: AbortSignal): Promise<FallbackData<FirstTeamSeason>> {
  const response = await fetchFirst(season, { team }, signal);
  if (!Array.isArray(response.data.teams) || !Array.isArray(response.data.events)) {
    throw new Error('FIRST returned an invalid team response.');
  }
  const entry = response.data.teams.find((item) => item.teamNumber === team);
  return {
    ...response,
    data: {
      team: entry
        ? {
            number: entry.teamNumber,
            name: entry.nameShort || entry.nameFull || `Team ${team}`,
            schoolName: entry.schoolName,
          }
        : null,
      events: response.data.events.map(firstSummary),
    },
  };
}

export async function firstEventData(season: number, code: string, signal?: AbortSignal): Promise<FallbackData<EventData>> {
  const response = await fetchFirst(season, { code }, signal);
  return { ...response, data: firstEvent(response.data, season) };
}
