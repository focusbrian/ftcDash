import { useEffect, useState } from 'react';
import { gql } from '../api/client';
import { EVENTS_QUERY } from '../api/queries';
import { toaEvents } from '../api/orangeAlliance';
import { firstEvents } from '../api/first';
import type { RawEventSummary } from '../api/raw';
import type { EventSummary } from '../types';

const EVENT_LIMIT = 2000;
const cache = new Map<number, EventSummary[]>();

export interface EventListState {
  events: EventSummary[];
  loading: boolean;
  error: string | null;
  source: string | null;
}

export function useEventList(season: number): EventListState {
  const [state, setState] = useState<EventListState>(() => {
    const cached = cache.get(season);
    return { events: cached ?? [], loading: !cached, error: null, source: null };
  });

  useEffect(() => {
    const cached = cache.get(season);
    if (cached) {
      setState({ events: cached, loading: false, error: null, source: null });
      return;
    }

    const controller = new AbortController();
    setState({ events: [], loading: true, error: null, source: null });

    gql<{ eventsSearch: RawEventSummary[] }>(
      EVENTS_QUERY,
      { season, limit: EVENT_LIMIT },
      controller.signal,
    )
      .then(({ eventsSearch }) => {
        if (controller.signal.aborted) return;
        const events = eventsSearch.map((event) => ({
          code: event.code,
          name: event.name,
          start: event.start,
          end: event.end,
          type: event.type,
          hasMatches: event.hasMatches,
        }));
        cache.set(season, events);
        setState({ events, loading: false, error: null, source: null });
      })
      .catch(async (error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        try {
          const fallback = await toaEvents(season, controller.signal);
          if (controller.signal.aborted) return;
          setState({
            events: fallback.data, loading: false, error: null,
            source: `Orange Alliance${fallback.stale ? ' (stale cache)' : ''} · updated ${new Date(fallback.updatedAt).toLocaleString()}`,
          });
        } catch (fallbackError) {
          if (controller.signal.aborted) return;
          const primary = error instanceof Error ? error.message : 'Failed to load events.';
          const secondary = fallbackError instanceof Error ? fallbackError.message : 'Fallback failed.';
          try {
            const fallback = await firstEvents(season, controller.signal);
            if (controller.signal.aborted) return;
            setState({
              events: fallback.data, loading: false, error: null,
              source: `FIRST${fallback.stale ? ' (stale cache)' : ''} · updated ${new Date(fallback.updatedAt).toLocaleString()}`,
            });
          } catch (firstError) {
            if (controller.signal.aborted) return;
            const tertiary = firstError instanceof Error ? firstError.message : 'FIRST fallback failed.';
            setState({ events: [], loading: false, error: `${primary} ${secondary} ${tertiary}`, source: null });
          }
        }
      });

    return () => controller.abort();
  }, [season]);

  return state;
}
