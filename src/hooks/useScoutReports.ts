import { useCallback, useEffect, useState } from 'react';
import { fetchScoutReports, summariseReports, type ScoutReport, type ScoutSummary } from '../api/scouting';

export interface ScoutReportsState {
  reports: ScoutReport[];
  /** One entry per scouted team, keyed by team number. */
  summaries: Map<number, ScoutSummary>;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * The reports for one event. Nothing is cached: a scout's phone is the writer, so the dashboard is
 * expected to be refreshed, and a stale cache would quietly hide a report added a minute ago.
 */
export function useScoutReports(event: string | null): ScoutReportsState {
  const [reports, setReports] = useState<ScoutReport[]>([]);
  const [summaries, setSummaries] = useState<Map<number, ScoutSummary>>(() => new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState(0);

  const reload = useCallback(() => setToken((current) => current + 1), []);

  useEffect(() => {
    if (!event) {
      setReports([]);
      setSummaries(new Map());
      setLoading(false);
      setError(null);
      return;
    }
    let live = true;
    setLoading(true);
    setError(null);
    fetchScoutReports(event)
      .then((next) => {
        if (!live) return;
        setReports(next);
        setSummaries(summariseReports(next));
      })
      .catch((failure: unknown) => {
        if (!live) return;
        setReports([]);
        setSummaries(new Map());
        setError(failure instanceof Error ? failure.message : 'The reports could not be loaded.');
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [event, token]);

  return { reports, summaries, loading, error, reload };
}
