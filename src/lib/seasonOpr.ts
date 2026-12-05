import type { RawTeamOprEvent } from '../api/raw';

/** Where a plotted OPR value came from. */
export type SeasonOprKind =
  /** The previous season's final OPR, plotted before the first event as an anchor. */
  | 'prior'
  /** Published or calculated from scores at that event. */
  | 'recorded'
  /** The last OPR, standing in for an event without OPR yet. */
  | 'estimate'
  /** No OPR is available for this event or an earlier one. */
  | 'unavailable';

interface SeasonOprEvent {
  /** Season the value is from — the previous one for a `prior` anchor. */
  season: number;
  code: string;
  name: string;
  start: string;
  end: string;
}

interface OprValues {
  auto: number;
  teleop: number;
  total: number;
}

export type SeasonOprPoint = SeasonOprEvent & (
  | ({ kind: Exclude<SeasonOprKind, 'unavailable'> } & OprValues)
  | { kind: 'unavailable'; auto: null; teleop: null; total: null }
);

function publishedOpr(entry: RawTeamOprEvent): OprValues | null {
  const opr = entry.stats?.opr;
  if (!opr || ![opr.autoPoints, opr.dcPoints, opr.totalPointsNp].every(Number.isFinite)) return null;
  return {
    auto: Math.max(0, opr.autoPoints),
    teleop: Math.max(0, opr.dcPoints),
    total: Math.max(0, opr.totalPointsNp),
  };
}

/** The last available OPR in the supplied season. */
export function seasonOprBaseline(
  season: number,
  events: readonly RawTeamOprEvent[],
): SeasonOprPoint | null {
  let latest: RawTeamOprEvent | null = null;
  let values: OprValues | null = null;

  for (const entry of events) {
    const opr = publishedOpr(entry);
    if (!opr) continue;
    if (latest === null || entry.event.start >= latest.event.start) {
      latest = entry;
      values = opr;
    }
  }
  if (latest === null || values === null) return null;

  return {
    kind: 'prior',
    season,
    code: latest.event.code,
    name: latest.event.name,
    start: latest.event.start,
    end: latest.event.end,
    ...values,
  };
}

/**
 * One slot per event the team entered, oldest first. Missing OPR is carried from the previous
 * value when available, or marked unavailable. The prior season anchors a nonempty series.
 */
export function seasonOprSeries(
  season: number,
  events: readonly RawTeamOprEvent[],
  prior: SeasonOprPoint | null,
): SeasonOprPoint[] {
  const ordered = [...events].sort((a, b) => a.event.start.localeCompare(b.event.start));
  const points: SeasonOprPoint[] = [];
  let carry: OprValues | null = prior && prior.kind !== 'unavailable'
    ? { auto: prior.auto, teleop: prior.teleop, total: prior.total }
    : null;
  if (prior && ordered.length > 0) points.push(prior);

  for (const entry of ordered) {
    const opr = publishedOpr(entry);
    if (opr) carry = opr;
    const event = {
      season,
      code: entry.event.code,
      name: entry.event.name,
      start: entry.event.start,
      end: entry.event.end,
    };
    points.push(carry
      ? { ...event, kind: opr ? 'recorded' : 'estimate', ...carry }
      : { ...event, kind: 'unavailable', auto: null, teleop: null, total: null });
  }

  return points;
}

/** Current and highest recorded or calculated OPR for this season, ignoring carried estimates. */
export function seasonOprHighlights(points: readonly SeasonOprPoint[]): {
  current: SeasonOprPoint | null;
  highest: SeasonOprPoint | null;
} {
  const recorded = points.filter(
    (point): point is SeasonOprPoint & { kind: 'recorded' } => point.kind === 'recorded',
  );
  const current = recorded.at(-1) ?? points.find((point) => point.kind === 'prior') ?? null;
  const highest = recorded.reduce<(SeasonOprPoint & { kind: 'recorded' }) | null>(
    (best, point) => best === null || point.total >= best.total ? point : best,
    null,
  );
  return { current, highest };
}
