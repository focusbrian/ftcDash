import type { SideView } from './model';
import type { TournamentLevel } from '../types';

/** FTC ranking points: a win is worth two and a tie one, before the season's bonus thresholds. */
const WIN_RP = 2;
const TIE_RP = 1;

export interface BonusPoints {
  count: number;
  /** The bonuses that were earned, named for a tooltip: `swarm`, `pollinator 1`, `pattern`. */
  names: string[];
}

const RP_FLAG = /rp$/i;

/** `swarmRp` becomes `swarm`; `pollinator1RP` becomes `pollinator 1`. */
function flagLabel(flag: string): string {
  return flag
    .replace(RP_FLAG, '')
    .replace(/([a-z])(\d)/i, '$1 $2')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase() || 'bonus';
}

/**
 * Counts the season's bonus-RP boolean flags, or null when the payload carries none: that is how a
 * source which does not publish them is told apart from one that published all of them false.
 */
export function bonusPointsFromFlags(flags: Record<string, unknown>): BonusPoints | null {
  const entries = Object.entries(flags).filter(
    ([key, value]) => RP_FLAG.test(key) && typeof value === 'boolean',
  );
  if (entries.length === 0) return null;
  const earned = entries.filter(([, value]) => value === true);
  return { count: earned.length, names: earned.map(([key]) => flagLabel(key)) };
}

export interface MatchRankingPoints {
  /** Points from the result alone. */
  base: number;
  /** Bonus points from the season's thresholds, or null when the data source does not publish them. */
  bonus: number | null;
  /** Which bonuses were earned, when the source says. */
  bonusNames: string[];
  /** What the alliance actually earns, counting bonus points only when they are known. */
  total: number;
}

/**
 * Ranking points one alliance earned in a qualification match, or null when there is nothing to
 * report: playoffs do not award them and an unscored match has no result yet.
 */
export function matchRankingPoints(
  own: SideView,
  other: SideView | null,
  level: TournamentLevel,
): MatchRankingPoints | null {
  if (level !== 'Quals' || !other || own.projected || other.projected) return null;
  const base = own.total === other.total ? TIE_RP : own.total > other.total ? WIN_RP : 0;
  const bonus = own.bonusRp ?? null;
  return { base, bonus, bonusNames: own.bonusRpNames ?? [], total: base + (bonus ?? 0) };
}

/** `2 for the win + 2 bonus (swarm, pollinator 1)`, or the same sentence with the gap named. */
export function rankingPointsNote(points: MatchRankingPoints): string {
  const result = points.base === 2 ? 'win' : points.base === 1 ? 'tie' : 'loss';
  if (points.bonus === null) {
    return `${points.base} for the ${result} · bonus points are not published by this data source`;
  }
  if (points.bonus === 0) return `${points.base} for the ${result} · no bonus points`;
  const named = points.bonusNames.length > 0 ? ` (${points.bonusNames.join(', ')})` : '';
  return `${points.base} for the ${result} + ${points.bonus} bonus${named}`;
}
