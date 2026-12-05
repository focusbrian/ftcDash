import { useCallback, useEffect, useRef, useState } from 'react';
import { gql } from '../api/client';
import { normalizeEvent } from '../api/normalize';
import { EVENT_QUERY } from '../api/queries';
import { toaEventData } from '../api/orangeAlliance';
import { firstEventData } from '../api/first';
import type { RawEvent } from '../api/raw';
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

export function useEventData(season: number, code: string | null): EventDataState {
  const [data, setData] = useState<EventData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [request, setRequest] = useState({ token: 0, silent: false });
  const dataRef = useRef<EventData | null>(null);

  const reload = useCallback(() => {
    setRequest((current) => ({ token: current.token + 1, silent: false }));
  }, []);

  const refresh = useCallback(() => {
    setRequest((current) => ({ token: current.token + 1, silent: true }));
  }, []);

  useEffect(() => {
    if (!code) {
      dataRef.current = null;
      setData(null);
      setLoading(false);
      setError(null);
      setSource(null);
      return;
    }

    const controller = new AbortController();
    const current = dataRef.current;
    const sameEvent = current?.code === code && current.season === season;
    // A background refresh of the event already on screen: no spinner, no cleared content.
    const silent = request.silent && sameEvent;

    if (!silent) {
      setLoading(true);
      setError(null);
      if (!sameEvent) {
        dataRef.current = null;
        setData(null);
        setSource(null);
      }
    }

    gql<{ eventByCode: RawEvent | null }>(EVENT_QUERY, { season, code }, controller.signal)
      .then(({ eventByCode }) => {
        if (controller.signal.aborted) return;
        if (!eventByCode) {
          throw new Error(`No event "${code}" found in FTC Scout for the ${season} season.`);
        }
        const next = normalizeEvent(eventByCode, season);
        dataRef.current = next;
        setData(next);
        setError(null);
        setSource(null);
      })
      .catch(async (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof DOMException && failure.name === 'AbortError') return;
        try {
          const fallback = await toaEventData(season, code, controller.signal);
          if (controller.signal.aborted) return;
          dataRef.current = fallback.data;
          setData(fallback.data);
          setError(null);
          setSource(`Orange Alliance${fallback.stale ? ' (stale cache)' : ''} · updated ${new Date(fallback.updatedAt).toLocaleString()}. OPR breakdowns are unavailable.`);
        } catch (fallbackError) {
          if (controller.signal.aborted) return;
          const primary = failure instanceof Error ? failure.message : 'Failed to load event data.';
          const secondary = fallbackError instanceof Error ? fallbackError.message : 'Fallback failed.';
          try {
            const fallback = await firstEventData(season, code, controller.signal);
            if (controller.signal.aborted) return;
            dataRef.current = fallback.data;
            setData(fallback.data);
            setError(null);
            setSource(`FIRST${fallback.stale ? ' (stale cache)' : ''} · updated ${new Date(fallback.updatedAt).toLocaleString()}. Event OPR is calculated from match scores.`);
          } catch (firstError) {
            if (controller.signal.aborted) return;
            const tertiary = firstError instanceof Error ? firstError.message : 'FIRST fallback failed.';
            if (silent) {
              setSource((previous) => `${previous ?? 'FTC Scout'} · Refresh failed; showing previous data. ${primary} ${secondary} ${tertiary}`);
              return;
            }
            dataRef.current = null;
            setData(null);
            setSource(null);
            setError(`${primary} ${secondary} ${tertiary}`);
          }
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && !silent) setLoading(false);
      });

    return () => controller.abort();
  }, [season, code, request]);

  return { data, loading, error, source, reload, refresh };
}
