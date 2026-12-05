/**
 * The scouting reports written by the `/scouting/` tool on the PHP host. The app reads them back
 * through a CORS-open JSON endpoint, because the dashboard is also served from GitHub Pages, where
 * there is no PHP at all.
 */

/** One robot, one match, one scout. Both phases travel together; `phases` says which were filled. */
export interface ScoutReport {
  id: string;
  event: string;
  season: number;
  match: number;
  level: string;
  team: number;
  alliance: string;
  phases: { auton: boolean; teleop: boolean };
  auton: {
    leave: boolean;
    park: boolean;
    start: string | null;
    pollenMade: number;
    pollenMissed: number;
    nectarMade: number;
    nectarMissed: number;
  };
  teleop: {
    park: boolean;
    defense: number;
    fouls: number;
    pollenMade: number;
    pollenMissed: number;
    nectarMade: number;
    nectarMissed: number;
  };
  notes: string;
  scout: string;
  /** ISO timestamp from the server. */
  at: string;
}

/** What the dashboard draws for one team: sums plus the counts they should be read against. */
export interface ScoutSummary {
  team: number;
  reports: number;
  lastAt: string | null;
  auton: {
    reports: number;
    leave: number;
    park: number;
    starts: Record<string, number>;
    pollenMade: number;
    pollenMissed: number;
    nectarMade: number;
    nectarMissed: number;
  };
  teleop: {
    reports: number;
    park: number;
    defense: number;
    fouls: number;
    pollenMade: number;
    pollenMissed: number;
    nectarMade: number;
    nectarMissed: number;
  };
}

/**
 * Where the reports live. On the PHP host the app is a neighbour of `/scouting/`; on Pages (and in
 * dev) the canonical site is the one place that has PHP.
 */
const FALLBACK_ORIGIN = 'https://ftcdash.com';

function baseOrigin(): string {
  const configured = import.meta.env?.VITE_SCOUTING_ORIGIN as string | undefined;
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window === 'undefined') return FALLBACK_ORIGIN;
  return /(^|\.)ftcdash\.com$/i.test(window.location.hostname) ? '' : FALLBACK_ORIGIN;
}

export function reportsUrl(event: string): string {
  return `${baseOrigin()}/scouting/reports.php?event=${encodeURIComponent(event)}`;
}

/** Reports for one event, oldest first. Throws on a network or format problem so the view can say so. */
export async function fetchScoutReports(event: string): Promise<ScoutReport[]> {
  if (!event) return [];
  const response = await fetch(reportsUrl(event), { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`The scouting server answered ${response.status}.`);
  const payload: unknown = await response.json();
  const reports = (payload as { reports?: unknown }).reports;
  if (!Array.isArray(reports)) return [];
  return reports.filter(isReport);
}

function isReport(value: unknown): value is ScoutReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<ScoutReport>;
  return (
    typeof report.id === 'string' &&
    typeof report.team === 'number' &&
    typeof report.match === 'number' &&
    typeof report.event === 'string' &&
    Boolean(report.auton) &&
    Boolean(report.teleop)
  );
}

/**
 * Adds the reports up per team. Averages belong to whoever reads them, so the sums and the number of
 * reports behind each phase are both kept: a team with one auton report and three teleop reports
 * must not have its auton average diluted by the other two.
 */
export function summariseReports(reports: ScoutReport[]): Map<number, ScoutSummary> {
  const summaries = new Map<number, ScoutSummary>();

  for (const report of reports) {
    let summary = summaries.get(report.team);
    if (!summary) {
      summary = {
        team: report.team,
        reports: 0,
        lastAt: null,
        auton: {
          reports: 0,
          leave: 0,
          park: 0,
          starts: {},
          pollenMade: 0,
          pollenMissed: 0,
          nectarMade: 0,
          nectarMissed: 0,
        },
        teleop: {
          reports: 0,
          park: 0,
          defense: 0,
          fouls: 0,
          pollenMade: 0,
          pollenMissed: 0,
          nectarMade: 0,
          nectarMissed: 0,
        },
      };
      summaries.set(report.team, summary);
    }

    summary.reports += 1;
    if (report.at && (!summary.lastAt || report.at > summary.lastAt)) summary.lastAt = report.at;

    if (report.phases?.auton !== false) {
      summary.auton.reports += 1;
      if (report.auton.leave) summary.auton.leave += 1;
      if (report.auton.park) summary.auton.park += 1;
      if (report.auton.start) {
        summary.auton.starts[report.auton.start] = (summary.auton.starts[report.auton.start] ?? 0) + 1;
      }
      summary.auton.pollenMade += clampCount(report.auton.pollenMade);
      summary.auton.pollenMissed += clampCount(report.auton.pollenMissed);
      summary.auton.nectarMade += clampCount(report.auton.nectarMade);
      summary.auton.nectarMissed += clampCount(report.auton.nectarMissed);
    }

    if (report.phases?.teleop !== false) {
      summary.teleop.reports += 1;
      if (report.teleop.park) summary.teleop.park += 1;
      summary.teleop.defense += clampCount(report.teleop.defense, 5);
      summary.teleop.fouls += clampCount(report.teleop.fouls);
      summary.teleop.pollenMade += clampCount(report.teleop.pollenMade);
      summary.teleop.pollenMissed += clampCount(report.teleop.pollenMissed);
      summary.teleop.nectarMade += clampCount(report.teleop.nectarMade);
      summary.teleop.nectarMissed += clampCount(report.teleop.nectarMissed);
    }
  }

  return summaries;
}

/** Stored numbers are meant to be small, but a bad report must not wreck a column. */
function clampCount(value: unknown, max = 99): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.min(max, Math.max(0, number));
}

/** The start position a team used most, for a table cell that has room for one label. */
export function favouriteStart(summary: ScoutSummary, labels: Record<string, string>): string | null {
  let best: string | null = null;
  let bestCount = 0;
  for (const [key, count] of Object.entries(summary.auton.starts)) {
    if (count > bestCount) {
      best = key;
      bestCount = count;
    }
  }
  return best === null ? null : (labels[best] ?? best);
}

/** Made out of everything attempted, as a percentage; null when nothing was attempted. */
export function accuracy(made: number, missed: number): number | null {
  const total = made + missed;
  return total === 0 ? null : (made / total) * 100;
}
