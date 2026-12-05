import { useEffect, useState } from 'react';
import { loadEventList } from '../api/eventSource';
import type { ApiSource } from '../lib/settings';
import type { EventSummary } from '../types';

const cache = new Map<number, EventSummary[]>();

export interface EventListState {
  events: EventSummary[];
  loading: boolean;
  error: string | null;
  source: string | null;
}

export function useEventList(season: number, apiSource: ApiSource = 'auto'): EventListState {
  const key = `${season}:${apiSource}`;
  const [state, setState] = useState<EventListState & { key: string }>(() => {
    const cached = apiSource === 'auto' ? cache.get(season) : undefined;
    return { key, events: cached ?? [], loading: !cached, error: null, source: null };
  });

  useEffect(() => {
    const cached = apiSource === 'auto' ? cache.get(season) : undefined;
    if (cached) {
      setState({ key, events: cached, loading: false, error: null, source: null });
      return;
    }

    const controller = new AbortController();
    setState({ key, events: [], loading: true, error: null, source: null });
    loadEventList(season, apiSource, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (apiSource === 'auto' && result.source === null) cache.set(season, result.data);
        setState({ key, events: result.data, loading: false, error: null, source: result.source });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          key, events: [], loading: false,
          error: error instanceof Error ? error.message : 'Failed to load events.', source: null,
        });
      });

    return () => controller.abort();
  }, [season, apiSource, key]);

  return state.key === key ? state : { events: [], loading: true, error: null, source: null };
}
