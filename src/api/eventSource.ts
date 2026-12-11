import { gql } from './client';
import { normalizeEvent } from './normalize';
import { EVENT_QUERY, EVENTS_QUERY } from './queries';
import { firstEventData, firstEvents } from './first';
import { toaEventData, toaEvents } from './orangeAlliance';
import { API_SOURCE_LABELS, type ApiSource } from '../lib/settings';
import type { RawEvent, RawEventSummary } from './raw';
import type { EventData, EventSummary } from '../types';
import type { FallbackData } from './orangeAlliance';

type Provider = Exclude<ApiSource, 'auto'>;
type SourceResult<T> = { data: T; source: string | null };
export const PROVIDERS: Provider[] = ['first', 'orangeAlliance', 'ftcScout'];

/** The automatic order as prose, so the settings copy cannot drift from the fallback it describes. */
export const PROVIDER_ORDER_TEXT = PROVIDERS.map((provider) => API_SOURCE_LABELS[provider]).join(', then ');

async function loadFromProviders<T>(
  selection: ApiSource,
  signal: AbortSignal,
  load: (provider: Provider) => Promise<SourceResult<T>>,
): Promise<SourceResult<T>> {
  const errors: string[] = [];
  for (const provider of selection === 'auto' ? PROVIDERS : [selection]) {
    try {
      return await load(provider);
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error;
      errors.push(`${API_SOURCE_LABELS[provider]}: ${error instanceof Error ? error.message : 'Request failed.'}`);
    }
  }
  throw new Error(errors.join(' '));
}

function fallbackSource<T>(provider: 'Orange Alliance' | 'FIRST', result: FallbackData<T>, event: boolean): SourceResult<T> {
  const note = event ? '. Event OPR is calculated from completed match scores when available.' : '';
  return {
    data: result.data,
    source: `${provider}${result.stale ? ' (stale cache)' : ''} · updated ${new Date(result.updatedAt).toLocaleString()}${note}`,
  };
}

export async function loadEventList(season: number, selection: ApiSource, signal: AbortSignal): Promise<SourceResult<EventSummary[]>> {
  return loadFromProviders(selection, signal, async (provider) => {
    if (provider === 'orangeAlliance') return fallbackSource('Orange Alliance', await toaEvents(season, signal), false);
    if (provider === 'first') return fallbackSource('FIRST', await firstEvents(season, signal), false);
    const { eventsSearch } = await gql<{ eventsSearch: RawEventSummary[] }>(
      EVENTS_QUERY, { season, limit: 2000 }, signal,
    );
    return {
      data: eventsSearch.map((event) => ({
        code: event.code, name: event.name, start: event.start, end: event.end,
        type: event.type, hasMatches: event.hasMatches, region: event.regionCode ?? null,
      })),
      source: selection === 'auto' ? null : 'FTC Scout',
    };
  });
}

export async function loadEvent(season: number, code: string, selection: ApiSource, signal: AbortSignal): Promise<SourceResult<EventData>> {
  return loadFromProviders(selection, signal, async (provider) => {
    if (provider === 'orangeAlliance') return fallbackSource('Orange Alliance', await toaEventData(season, code, signal), true);
    if (provider === 'first') return fallbackSource('FIRST', await firstEventData(season, code, signal), true);
    const { eventByCode } = await gql<{ eventByCode: RawEvent | null }>(EVENT_QUERY, { season, code }, signal);
    if (!eventByCode) throw new Error(`No event "${code}" found in the ${season} season.`);
    return { data: normalizeEvent(eventByCode, season), source: selection === 'auto' ? null : 'FTC Scout' };
  });
}
