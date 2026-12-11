import { gql } from './client';
import { TEAM_OPR_HISTORY_QUERY } from './queries';
import { firstEventData, firstTeamEvents } from './first';
import { toaEventData, toaTeamEvents } from './orangeAlliance';
import { PROVIDERS } from './eventSource';
import { seasonOprBaseline, seasonOprSeries } from '../lib/seasonOpr';
import { EARLIEST_SEASON } from '../lib/route';
import { API_SOURCE_LABELS, type ApiSource } from '../lib/settings';
import type { SeasonOprPoint } from '../lib/seasonOpr';
import type { RawTeamOprEvent, RawTeamOprHistory } from './raw';
import type { EventData, EventSummary, TeamStrength } from '../types';
type Provider = Exclude<ApiSource, 'auto'>;
const TTL = 120_000;
const SERIES = new Map<string, { points: SeasonOprPoint[]; expires: number }>();
const EVENTS = new Map<string, { data: EventData; expires: number }>();
const IN_FLIGHT = new Map<string, {
  promise: Promise<EventData>;
  controller: AbortController;
  users: number;
}>();

function endsBefore(end: string, before: string): boolean {
  const date = end?.slice(0, 10);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    throw new Error('OPR history contains an event without a valid end date.');
  }
  return date < before;
}

function cacheKey(season: number, teamNumber: number, source: ApiSource, before?: string): string {
  return `${source}:${season}:${teamNumber}:${before ?? ''}`;
}

export function cachedSeasonOpr(
  season: number, teamNumber: number, source: ApiSource = 'auto', before?: string,
): SeasonOprPoint[] | undefined {
  const cached = SERIES.get(cacheKey(season, teamNumber, source, before));
  return cached && cached.expires > Date.now() ? cached.points : undefined;
}

async function sharedEvent(provider: 'orangeAlliance' | 'first', season: number, code: string, signal?: AbortSignal): Promise<EventData> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const key = `${provider}:${season}:${code}`;
  const cached = EVENTS.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  let request = IN_FLIGHT.get(key);
  if (!request) {
    const controller = new AbortController();
    const promise = (provider === 'orangeAlliance' ? toaEventData : firstEventData)(season, code, controller.signal)
      .then((result) => {
        if (result.stale) console.warn(`${API_SOURCE_LABELS[provider]} OPR history for ${code} uses stale data.`);
        EVENTS.set(key, { data: result.data, expires: Date.now() + TTL });
        return result.data;
      })
      .finally(() => { if (IN_FLIGHT.get(key)?.promise === promise) IN_FLIGHT.delete(key); });
    request = { promise, controller, users: 0 };
    IN_FLIGHT.set(key, request);
  }
  const active = request;
  active.users += 1;
  return new Promise<EventData>((resolve, reject) => {
    let done = false;
    const finish = () => {
      if (done) return false;
      done = true;
      signal?.removeEventListener('abort', abort);
      active.users -= 1;
      if (active.users === 0 && IN_FLIGHT.get(key) === active) {
        IN_FLIGHT.delete(key);
        active.controller.abort();
      }
      return true;
    };
    const abort = () => { if (finish()) reject(new DOMException('Aborted', 'AbortError')); };
    signal?.addEventListener('abort', abort, { once: true });
    active.promise.then(
      (data) => { if (finish()) resolve(data); },
      (error: unknown) => { if (finish()) reject(error); },
    );
    if (signal?.aborted) abort();
  });
}

async function eventsOf(
  provider: Provider, season: number, teamNumber: number, signal?: AbortSignal, before?: string,
): Promise<RawTeamOprEvent[]> {  if (provider === 'ftcScout') {
    const { teamByNumber } = await gql<{ teamByNumber: RawTeamOprHistory | null }>(
      TEAM_OPR_HISTORY_QUERY, { season, number: teamNumber }, signal,
    );
    const events = (teamByNumber?.events ?? []).filter(
      (entry) => !before || endsBefore(entry.event.end, before),
    );
    // FTC Scout lists a team's season in no particular order, so a walk that wants the latest event
    // has to sort for itself.
    if (before) events.sort((a, b) => b.event.start.localeCompare(a.event.start));
    return events;
  }

  const response = await (provider === 'orangeAlliance' ? toaTeamEvents : firstTeamEvents)(season, teamNumber, signal);
  if (response.stale) console.warn(`${API_SOURCE_LABELS[provider]} team ${teamNumber} event list uses stale data.`);
  const today = new Date().toISOString().slice(0, 10);
  const events = response.data.filter((event) => !before || endsBefore(event.end, before));
  if (before) events.sort((a, b) => b.start.localeCompare(a.start));
  const result: RawTeamOprEvent[] = [];
  for (const event of events) {
    let team = null;
    if (event.start.slice(0, 10) <= today) {
      const data = await sharedEvent(provider, season, event.code, signal);
      // A provider's team list can name an event whose payload does not list the team; that just
      // means nothing is published there, not that the whole history is broken.
      team = data.teams.get(teamNumber) ?? null;
    }
    result.push(historyEntry(event, team));
    if (before && team?.hasOpr) break;
  }
  return result;
}

function historyEntry(event: EventSummary, team: TeamStrength | null): RawTeamOprEvent {
  const total = team ? team.oprAuto + team.oprTeleop : 0;
  return {
    event: { code: event.code, name: event.name, start: event.start, end: event.end },
    stats: team?.hasOpr ? {
      rank: team.rank ?? 0, rp: team.rp ?? 0, qualMatchesPlayed: team.matchesPlayed,
      opr: { autoPoints: team.oprAuto, dcPoints: team.oprTeleop, totalPoints: total, totalPointsNp: total },
      dev: null, tot: null,
    } : null,
  };
}

/** One point per entered event, optionally restricted to events ending before the selected event. */
export async function loadSeasonOpr(
  season: number, teamNumber: number, signal?: AbortSignal, source: ApiSource = 'auto', before?: string,
): Promise<SeasonOprPoint[]> {
  const cached = cachedSeasonOpr(season, teamNumber, source, before);
  if (cached) return cached;
  const errors: string[] = [];
  let withoutOpr: SeasonOprPoint[] | null = null;
  for (const provider of source === 'auto' ? PROVIDERS : [source]) {
    try {
      const previous = season - 1;
      let events: RawTeamOprEvent[];
      let priorEvents: RawTeamOprEvent[];
      if (before) {
        events = await eventsOf(provider, season, teamNumber, signal, before);
        priorEvents = previous >= EARLIEST_SEASON && !seasonOprBaseline(season, events)
          ? await eventsOf(provider, previous, teamNumber, signal, before) : [];
      } else {
        [events, priorEvents] = await Promise.all([
          eventsOf(provider, season, teamNumber, signal),
          previous >= EARLIEST_SEASON ? eventsOf(provider, previous, teamNumber, signal) : Promise.resolve([]),
        ]);
      }
      const prior = seasonOprBaseline(previous, priorEvents);
      const points = events.length === 0 && before && prior ? [prior] : seasonOprSeries(season, events, prior);
      if (points.some((point) => point.kind === 'recorded' || point.kind === 'prior') || source !== 'auto') {
        SERIES.set(cacheKey(season, teamNumber, source, before), { points, expires: Date.now() + TTL });
        return points;
      }
      if (withoutOpr === null) withoutOpr = points;
    } catch (error) {
      if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error;
      errors.push(providerError(provider, error));
    }
  }
  if (errors.length > 0) {
    throw new Error(errors.join(' '));
  }
  const points = withoutOpr ?? [];
  SERIES.set(cacheKey(season, teamNumber, source, before), { points, expires: Date.now() + TTL });
  return points;
}

/** The latest OPR a team earned before an event started, and the event it came from. */
export interface PriorOprValues {
  auto: number;
  teleop: number;
  total: number;
  eventName: string;
  eventSeason: number;
}

/** Cached answers so an event page does not walk the same history twice. */
const PRIOR = new Map<string, { values: Map<number, PriorOprValues>; failed: number; expires: number }>();

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function providerError(provider: Provider, error: unknown): string {
  const message = error instanceof Error ? error.message : 'Request failed.';
  const label = API_SOURCE_LABELS[provider];
  return message.startsWith(`${label}:`) ? message : `${label}: ${message}`;
}

/** The most recently started entry carrying an OPR, whatever order the provider listed them in. */
function latestWithOpr(entries: readonly RawTeamOprEvent[]): RawTeamOprEvent | null {
  let latest: RawTeamOprEvent | null = null;
  for (const entry of entries) {
    if (!entry.stats?.opr) continue;
    if (
      latest === null ||
      entry.event.start > latest.event.start ||
      (entry.event.start === latest.event.start && entry.event.end > latest.event.end)
    ) {
      latest = entry;
    }
  }
  return latest;
}

/**
 * Each team's latest OPR earned at an event that finished before `before`. A team's own event list
 * is the only reliable way to know which event that was, so this walks the requested teams one at a
 * time (providers rate-limit hard) and reports each team as soon as it resolves.
 */
export async function loadPriorEventOpr(
  season: number,
  teamNumbers: readonly number[],
  before: string,
  signal: AbortSignal,
  source: ApiSource = 'auto',
  onTeam?: (values: Map<number, PriorOprValues>) => void,
): Promise<{ values: Map<number, PriorOprValues>; failed: number }> {
  const wanted = [...new Set(teamNumbers)];
  const key = `${source}:${season}:${before}:${wanted.join(',')}`;
  const cached = PRIOR.get(key);
  if (cached && cached.expires > Date.now()) return cached;

  const values = new Map<number, PriorOprValues>();
  if (wanted.length === 0) return { values, failed: 0 };

  const errors: string[] = [];
  for (const provider of source === 'auto' ? PROVIDERS : [source]) {
    const pending = wanted.filter((teamNumber) => !values.has(teamNumber));
    if (pending.length === 0) break;
    for (let year = season; year >= season - 1 && year >= EARLIEST_SEASON; year -= 1) {
      for (const teamNumber of pending) {
        if (values.has(teamNumber)) continue;
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        try {
          const entries = await eventsOf(provider, year, teamNumber, signal, before);
          const latest = latestWithOpr(entries);
          const opr = latest?.stats?.opr;
          if (!latest || !opr) continue;
          values.set(teamNumber, {
            auto: Math.max(0, opr.autoPoints),
            teleop: Math.max(0, opr.dcPoints),
            total: Math.max(0, opr.totalPointsNp),
            eventName: latest.event.name,
            eventSeason: year,
          });
          onTeam?.(new Map(values));
        } catch (error) {
          if (signal.aborted || isAbort(error)) throw error;
          errors.push(providerError(provider, error));
        }
      }
    }
    // A directly selected provider still reports a failure, but a partial answer beats none.
    if (source !== 'auto' && values.size === 0 && errors.length > 0) throw new Error(errors.join(' '));
  }

  const failed = values.size === wanted.length
    ? 0
    : errors.length > 0 ? wanted.length - values.size : 0;
  if (failed > 0) console.warn(`Prior-event OPR unavailable for ${failed} team(s): ${errors.join(' ')}`);
  const result = { values, failed };
  PRIOR.set(key, { ...result, expires: Date.now() + TTL });
  return result;
}
