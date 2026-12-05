import { useCallback, useEffect, useRef, useState } from 'react';
import { loadEvent } from '../api/eventSource';
import type { ApiSource } from '../lib/settings';
import type { EventData } from '../types';

export interface EventDataState {
  data: EventData | null;
  /** True only for a load the user is waiting on (first load, event switch, manual refresh). */
  loading: boolean;
  error: string | null;
  source: string | null;
  reload: () => void;
  /** Re-fetch in the background: keeps the current event on screen and never shows a spinner. */
  refresh: () => void;
}

export function useEventData(season: number, code: string | null, apiSource: ApiSource = 'auto'): EventDataState {
  const [data, setData] = useState<EventData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [request, setRequest] = useState({ token: 0, silent: false });
  const dataRef = useRef<EventData | null>(null);
  const dataSourceRef = useRef<ApiSource | null>(null);

  const reload = useCallback(() => {
    setRequest((current) => ({ token: current.token + 1, silent: false }));
  }, []);

  const refresh = useCallback(() => {
    setRequest((current) => ({ token: current.token + 1, silent: true }));
  }, []);

  useEffect(() => {
    if (!code) {
      dataRef.current = null;
      dataSourceRef.current = null;
      setData(null);
      setLoading(false);
      setError(null);
      setSource(null);
      return;
    }

    const controller = new AbortController();
    const current = dataRef.current;
    const sameEvent = current?.code === code && current.season === season && dataSourceRef.current === apiSource;
    const silent = request.silent && sameEvent;

    if (!silent) {
      setLoading(true);
      setError(null);
      if (!sameEvent) {
        dataRef.current = null;
        dataSourceRef.current = null;
        setData(null);
        setSource(null);
      }
    }

    loadEvent(season, code, apiSource, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        dataRef.current = result.data;
        dataSourceRef.current = apiSource;
        setData(result.data);
        setError(null);
        setSource(result.source);
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        const message = failure instanceof Error ? failure.message : 'Failed to load event data.';
        if (silent) {
          setSource((previous) => `${previous ?? 'FTC Scout'} · Refresh failed; showing previous data. ${message}`);
          return;
        }
        dataRef.current = null;
        dataSourceRef.current = null;
        setData(null);
        setSource(null);
        setError(message);
      })
      .finally(() => {
        if (!controller.signal.aborted && !silent) setLoading(false);
      });

    return () => controller.abort();
  }, [season, code, apiSource, request]);

  return { data, loading, error, source, reload, refresh };
}
