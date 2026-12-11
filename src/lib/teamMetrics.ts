import { matchRankingPoints } from './rp';
import type { MatchView, SideView } from './model';
import type { TeamStrength } from '../types';

export interface TeamEventMetrics {
  /** Scored matches the team took the field in, using the qualification matches when there are any. */
  matches: number;
  /** Mean non-penalty points the team's alliance scored, shared evenly between its robots. */
  mean: number;
  /** Standard deviation of those match points. */
  sigma: number;
  /**
   * How steady that score was, 0-100: `100 - 100 × sigma / mean`, so 100 is the same number every
   * match. Null until there are two matches to compare, since one match is not a pattern.
   */
  consistency: number | null;
  /** Mean ranking points per qualification match, bonus points included when the source has them. */
  rpAverage: number | null;
  /** Mean penalties the team's alliances were charged per match. */
  penalties: number;
  /**
   * Share of the team's matches whose alliances were charged no penalties at all: 0-1, or null
   * before it has played. The radar reads this axis as "clean matches".
   */
  cleanRate: number | null;
  /** Wins plus half the ties, over the matches that were decided: 0-1, or null when none were. */
  winRate: number | null;
}

interface Tally {
  points: number[];
  penalties: number[];
  rp: number[];
  results: number[];
}

const EMPTY: TeamEventMetrics = {
  matches: 0,
  mean: 0,
  sigma: 0,
  consistency: null,
  rpAverage: null,
  penalties: 0,
  cleanRate: null,
  winRate: null,
};

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A side's score without penalties, shared between the robots that actually played it. */
function creditedPoints(side: SideView): number | null {
  if (side.entries.some((entry) => entry.dq)) return null;
  const credited = side.entries.filter((entry) => entry.onField && !entry.noShow);
  if (credited.length === 0) return null;
  return Math.max(0, side.total - side.penalties) / credited.length;
}

/**
 * Per-team numbers from the recorded matches at one event: the points a robot shared in, how steady
 * they were, the ranking points and fouls its alliances carried, and the share of its matches it won.
 * Qualification matches are used whenever the event has them, matching how OPR is read, so playoffs
 * and surrogate outings do not skew the picture; a side with a disqualified robot is left out.
 */
export function teamEventMetrics(
  views: readonly MatchView[],
  teamNumbers: Iterable<number>,
): Map<number, TeamEventMetrics> {
  const wanted = new Set(teamNumbers);
  const tallies = new Map<number, Tally>();
  const played = views.filter((view) => !view.projected);
  const quals = played.filter((view) => view.match.level === 'Quals');
  const pool = quals.length > 0 ? quals : played;

  for (const view of pool) {
    for (const side of view.sides) {
      const points = creditedPoints(side);
      if (points === null) continue;
      const other = view.sides.find((candidate) => candidate !== side) ?? null;
      const ranking = matchRankingPoints(side, other, view.match.level);
      const outcome = other ? (side.total === other.total ? 0.5 : side.total > other.total ? 1 : 0) : null;

      for (const entry of side.entries) {
        if (!entry.onField || entry.noShow || !wanted.has(entry.teamNumber)) continue;
        const tally = tallies.get(entry.teamNumber) ?? { points: [], penalties: [], rp: [], results: [] };
        tally.points.push(points);
        tally.penalties.push(Math.max(0, side.penalties));
        if (ranking) tally.rp.push(ranking.total);
        if (outcome !== null) tally.results.push(outcome);
        tallies.set(entry.teamNumber, tally);
      }
    }
  }

  const result = new Map<number, TeamEventMetrics>();
  for (const teamNumber of wanted) {
    const tally = tallies.get(teamNumber);
    if (!tally || tally.points.length === 0) {
      result.set(teamNumber, EMPTY);
      continue;
    }

    const mean = average(tally.points);
    const sigma = Math.sqrt(average(tally.points.map((value) => (value - mean) ** 2)));
    result.set(teamNumber, {
      matches: tally.points.length,
      mean,
      sigma,
      consistency:
        tally.points.length < 2 || mean <= 0 ? null : clamp(100 - (100 * sigma) / mean, 0, 100),
      rpAverage: tally.rp.length > 0 ? average(tally.rp) : null,
      penalties: average(tally.penalties),
      cleanRate:
        tally.penalties.filter((value) => value === 0).length / tally.penalties.length,
      winRate: tally.results.length > 0 ? average(tally.results) : null,
    });
  }
  return result;
}

/** The five bands the tier list paints, best first. */
export type OprTier = 'S' | 'A' | 'B' | 'C' | 'D';

/** A tier is the share of the field leader's OPR a team has to reach: S is 85% of the best total. */
export const OPR_TIER_CUTS: readonly { tier: OprTier; min: number }[] = [
  { tier: 'S', min: 0.85 },
  { tier: 'A', min: 0.7 },
  { tier: 'B', min: 0.55 },
  { tier: 'C', min: 0.4 },
  { tier: 'D', min: 0 },
];

export function oprTier(opr: number, best: number): OprTier {
  const share = best > 0 ? opr / best : 0;
  return OPR_TIER_CUTS.find((cut) => share >= cut.min)?.tier ?? 'D';
}

export type RadarKind = 'opr' | 'rp' | 'consistency' | 'clean' | 'wins';

export interface RadarAxis {
  label: string;
  kind: RadarKind;
  /** The team's own number, or null when the event has nothing to report for this axis. */
  value: number | null;
  /** 0-100 against the best in the field, or null when there is nothing to plot. */
  share: number | null;
}

const oprTotal = (team: TeamStrength): number =>
  team.hasOpr ? Math.max(0, team.oprAuto) + Math.max(0, team.oprTeleop) : 0;

function shareOf(value: number | null, best: number): number | null {
  if (value === null) return null;
  return best > 0 ? clamp((value / best) * 100, 0, 100) : 0;
}

/**
 * The seven radar axes, each scaled to the field's best so a shape can be compared across events:
 * OPR total, its auton and teleop halves, average ranking points, consistency, clean matches (the
 * share of matches with no penalties, the most reaching the rim) and win percentage.
 */
export function teamRadar(
  team: TeamStrength,
  metrics: ReadonlyMap<number, TeamEventMetrics>,
  field: readonly TeamStrength[],
): RadarAxis[] {
  let maxTotal = 0;
  let maxAuto = 0;
  let maxTeleop = 0;
  let maxRp = 0;
  let maxConsistency = 0;
  let leastClean = Number.POSITIVE_INFINITY;
  let mostClean = 0;
  let maxWins = 0;

  for (const entry of field) {
    const own = metrics.get(entry.teamNumber) ?? EMPTY;
    maxTotal = Math.max(maxTotal, oprTotal(entry));
    maxAuto = Math.max(maxAuto, Math.max(0, entry.hasOpr ? entry.oprAuto : 0));
    maxTeleop = Math.max(maxTeleop, Math.max(0, entry.hasOpr ? entry.oprTeleop : 0));
    maxRp = Math.max(maxRp, own.rpAverage ?? 0);
    maxConsistency = Math.max(maxConsistency, own.consistency ?? 0);
    if (own.cleanRate !== null) {
      leastClean = Math.min(leastClean, own.cleanRate);
      mostClean = Math.max(mostClean, own.cleanRate);
    }
    maxWins = Math.max(maxWins, own.winRate ?? 0);
  }

  const mine = metrics.get(team.teamNumber) ?? EMPTY;
  const auto = team.hasOpr ? Math.max(0, team.oprAuto) : 0;
  const teleop = team.hasOpr ? Math.max(0, team.oprTeleop) : 0;
  const total = auto + teleop;
  const cleanSpread = mostClean - leastClean;

  return [
    {
      label: 'OPR',
      kind: 'opr',
      value: team.hasOpr ? total : null,
      share: team.hasOpr ? shareOf(total, maxTotal) : null,
    },
    {
      label: 'Auton OPR',
      kind: 'opr',
      value: team.hasOpr ? auto : null,
      share: team.hasOpr ? shareOf(auto, maxAuto) : null,
    },
    {
      label: 'Teleop OPR',
      kind: 'opr',
      value: team.hasOpr ? teleop : null,
      share: team.hasOpr ? shareOf(teleop, maxTeleop) : null,
    },
    { label: 'RP average', kind: 'rp', value: mine.rpAverage, share: shareOf(mine.rpAverage, maxRp) },
    {
      label: 'Consistency',
      kind: 'consistency',
      value: mine.consistency,
      // Consistency is already scored out of 100, so it needs no rescaling against the field.
      share: mine.consistency,
    },
    {
      label: 'Clean Matches',
      kind: 'clean',
      value: mine.cleanRate === null ? null : mine.cleanRate * 100,
      // Scaled across the field's own spread, so the team whose alliances were never charged reaches
      // the rim and the one that always was sits at the centre. A field where every team is equally
      // clean (or equally dirty) is level at the rim.
      share:
        mine.cleanRate === null
          ? null
          : cleanSpread <= 0
            ? 100
            : clamp((100 * (mine.cleanRate - leastClean)) / cleanSpread, 0, 100),
    },
    {
      label: 'Win %',
      kind: 'wins',
      value: mine.winRate === null ? null : mine.winRate * 100,
      share: shareOf(mine.winRate === null ? null : mine.winRate * 100, maxWins * 100),
    },
  ];
}
