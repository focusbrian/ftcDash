import type { EventData, EventSummary, Match, MatchTeamEntry, RealScores, TeamStrength } from '../types';

interface ToaEvent {
  event_key: string;
  first_event_code: string;
  event_name: string;
  start_date: string;
  end_date: string;
  event_type_key: string;
  city: string;
  state_prov: string;
  country: string;
  venue: string | null;
  website: string | null;
  time_zone: string | null;
  match_count: number;
}

interface ToaTeam {
  team_number: number;
  team_name_short: string;
  team_name_long: string;
}

interface ToaParticipation {
  team_number: number;
  team: ToaTeam;
}

interface ToaRanking {
  team_key: string;
  rank: number;
  ranking_points: number;
  played: number;
}

interface ToaMatch {
  match_key: string;
  match_name: string;
  tournament_level: number;
  play_number: number;
  scheduled_time: string | null;
  match_start_time: string | null;
  post_result_time: string | null;
  red_score: number;
  blue_score: number;
  red_auto_score: number;
  blue_auto_score: number;
  red_tele_score: number;
  blue_tele_score: number;
  red_end_score: number;
  blue_end_score: number;
  red_penalty: number;
  blue_penalty: number;
  participants: { team_key: string; station: number; station_status: number; ref_status: number }[];
}

interface ToaData {
  events?: ToaEvent[];
  event?: ToaEvent;
  matches?: ToaMatch[];
  teams?: ToaParticipation[];
  rankings?: ToaRanking[];
}

export interface FallbackData<T> {
  data: T;
  updatedAt: string;
  stale: boolean;
}

export function toaSummary(event: ToaEvent): EventSummary {
  if (!event.first_event_code || !event.event_name || !event.start_date || !event.end_date) {
    throw new Error('Orange Alliance returned an event without a FIRST code or date.');
  }
  const types: Record<string, string> = {
    QUAL: 'Qualifier', LGMEET: 'LeagueMeet', RCMP: 'Championship',
    WRLDCMP: 'Championship', SPRQUAL: 'Qualifier',
  };
  return {
    code: event.first_event_code.toUpperCase(),
    name: event.event_name,
    start: event.start_date.slice(0, 10),
    end: event.end_date.slice(0, 10),
    type: types[event.event_type_key] ?? 'Other',
    hasMatches: event.match_count > 0 ? true : null,
  };
}

function stableMatchId(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return (hash >>> 0) || 1;
}

function toMatch(match: ToaMatch): Match {
  const parsed = /-([QE])(\d+)-(\d+)$/.exec(match.match_key);
  if (!parsed || !Array.isArray(match.participants)) throw new Error('Orange Alliance returned an unsupported match.');
  const entries = match.participants.map((participant): MatchTeamEntry => {
    const number = Number(participant.team_key);
    if (!Number.isInteger(number) || number <= 0 ||
        ![11, 12, 21, 22].includes(participant.station) ||
        ![0, 1, 2].includes(participant.station_status) || ![0, 1, 2, 3].includes(participant.ref_status)) {
      throw new Error('Orange Alliance returned an unsupported match participant status.');
    }
    return {
      teamNumber: number, name: '', alliance: participant.station < 20 ? 'Red' : 'Blue',
      station: participant.station % 10 === 1 ? 'One' : 'Two',
      surrogate: participant.station_status === 0,
      noShow: participant.ref_status === 1,
      dq: participant.ref_status === 3,
      onField: participant.station_status !== 2,
    };
  });
  const played = Boolean(match.post_result_time);
  const scores = (side: 'red' | 'blue'): RealScores | null => {
    if (!played) return null;
    const total = match[`${side}_score`];
    const auto = match[`${side}_auto_score`];
    const teleop = match[`${side}_tele_score`];
    const end = match[`${side}_end_score`];
    const penalties = match[`${side}_penalty`];
    if (![total, auto, teleop, penalties].every((value) => Number.isFinite(value) && value >= 0)) {
      throw new Error('Orange Alliance returned an incomplete score breakdown.');
    }
    return { total, auto, teleop: teleop + (end >= 0 ? end : 0), penalties };
  };
  const level = parsed[1] === 'Q' ? 'Quals' : 'DoubleElim';
  return {
    id: stableMatchId(match.match_key),
    matchNum: parsed[1] === 'Q' ? Number(parsed[2]) : Number(/Match\s+(\d+)\s*$/i.exec(match.match_name)?.[1] ?? parsed[2]),
    level,
    series: parsed[1] === 'Q' ? match.play_number : 0,
    description: match.match_name,
    played,
    scheduledStartTime: match.scheduled_time,
    actualStartTime: match.match_start_time,
    sides: (['Red', 'Blue'] as const).map((alliance) => ({
      alliance,
      entries: entries.filter((entry) => entry.alliance === alliance),
      scores: scores(alliance === 'Red' ? 'red' : 'blue'),
    })),
  };
}

export function toaEvent(data: ToaData, season: number): EventData {
  if (!data.event || !Array.isArray(data.matches) || !Array.isArray(data.teams) || !Array.isArray(data.rankings)) {
    throw new Error('Orange Alliance returned incomplete event data.');
  }
  const event = data.event;
  const summary = toaSummary(event);
  const teams = new Map<number, TeamStrength>();
  const ranks = new Map(data.rankings.map((item) => [Number(item.team_key), item]));
  for (const participation of data.teams) {
    const number = participation.team_number;
    const team = participation.team;
    if (!Number.isInteger(number) || !team) throw new Error('Orange Alliance returned an invalid team.');
    const rank = ranks.get(number);
    teams.set(number, {
      teamNumber: number, name: team.team_name_short, schoolName: '',
      rank: rank && rank.rank > 0 ? rank.rank : null,
      rp: rank?.ranking_points ?? null, matchesPlayed: rank?.played ?? 0,
      oprAuto: 0, oprTeleop: 0, sigma: 0, hasOpr: false,
    });
  }
  const matches = data.matches.map(toMatch);
  if (new Set(matches.map((match) => match.id)).size !== matches.length) {
    throw new Error('Orange Alliance returned conflicting match identifiers.');
  }
  matches.sort((a, b) => a.level === b.level ? a.matchNum - b.matchNum : a.level === 'Quals' ? -1 : 1);
  return {
    season, code: summary.code, name: summary.name, start: summary.start, end: summary.end,
    timezone: event.time_zone ?? '', address: null, website: event.website, liveStreamUrl: null,
    type: summary.type, fieldCount: null, regionCode: null,
    location: { venue: event.venue, city: event.city, state: event.state_prov, country: event.country },
    teams, matches,
  };
}

async function fetchToa(season: number, code: string | null, signal?: AbortSignal): Promise<FallbackData<ToaData>> {
  const url = new URL(`${import.meta.env.BASE_URL}toa/`, window.location.origin);
  url.searchParams.set('season', String(season));
  if (code) url.searchParams.set('code', code);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 45_000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`Orange Alliance fallback returned HTTP ${response.status}.`);
    const payload = await response.json() as FallbackData<ToaData>;
    if (!payload.data || typeof payload.updatedAt !== 'string' ||
        Number.isNaN(Date.parse(payload.updatedAt)) || typeof payload.stale !== 'boolean') {
      throw new Error('Orange Alliance fallback returned an invalid response.');
    }
    return payload;
  } catch (error) {
    if (timedOut && !signal?.aborted) throw new Error('Orange Alliance fallback timed out.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function toaEvents(season: number, signal?: AbortSignal): Promise<FallbackData<EventSummary[]>> {
  const response = await fetchToa(season, null, signal);
  if (!Array.isArray(response.data.events)) throw new Error('Orange Alliance returned an invalid event list.');
  return { ...response, data: response.data.events.map(toaSummary) };
}

export async function toaEventData(season: number, code: string, signal?: AbortSignal): Promise<FallbackData<EventData>> {
  const response = await fetchToa(season, code, signal);
  return { ...response, data: toaEvent(response.data, season) };
}
