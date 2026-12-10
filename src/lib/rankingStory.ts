import { matchShortLabel } from './format';
import { matchRankingPoints, rankingPointsNote } from './rp';
import type { MatchView, SideView } from './model';
import type { TeamStrength } from '../types';

export interface StoryMatch {
  id: number;
  /** `Q12`, the label the rest of the dashboard uses for a qualification match. */
  label: string;
}

export interface StoryPoint {
  /** Position of the match in the story, so the chart can place the point without searching. */
  index: number;
  matchId: number;
  /** Rank after this match, 1-based. */
  rank: number;
  /** Rank before it, or null when this is the first column of the story. */
  previousRank: number | null;
  /** Ranking points this team earned in the match. */
  gained: number;
  /** False on a match the team sat out: the line carries on through it, but nothing is staked. */
  played: boolean;
  /** What the point says on hover: `Q12 · 4 RP · 2 for the win + 2 bonus (swarm) · #4 → #2`. */
  note: string;
}

export interface StoryTeam {
  teamNumber: number;
  name: string;
  points: StoryPoint[];
  /** Rank after the last counted match, or null before any match has been played. */
  finalRank: number | null;
}

export interface RankingStory {
  matches: StoryMatch[];
  teams: StoryTeam[];
  /** True when the source published bonus ranking points for at least one match. */
  bonusKnown: boolean;
}

interface Ledger {
  rp: number;
  played: number;
  /** Non-penalty points, the official tiebreak after ranking points. */
  points: number;
}

/**
 * FTC ranks by ranking points per match played, then by average non-penalty points; the last tiebreak
 * is a random draw, which a computed story stands in for with the team number. A team that has not
 * played yet sits below everyone who has.
 */
function orderOf(ledger: Map<number, Ledger>): number[] {
  return [...ledger.entries()]
    .sort((a, b) => {
      const avgA = a[1].played === 0 ? 0 : a[1].rp / a[1].played;
      const avgB = b[1].played === 0 ? 0 : b[1].rp / b[1].played;
      if (avgA !== avgB) return avgB - avgA;
      const scoreA = a[1].played === 0 ? -1 : a[1].points / a[1].played;
      const scoreB = b[1].played === 0 ? -1 : b[1].points / b[1].played;
      if (scoreA !== scoreB) return scoreB - scoreA;
      return a[0] - b[0];
    })
    .map(([teamNumber]) => teamNumber);
}

const credited = (side: SideView): [number, number][] =>
  side.entries
    .filter((entry) => entry.onField && !entry.surrogate)
    .map((entry) => [entry.teamNumber, Math.max(0, side.total - side.penalties)]);

/**
 * How the ranking table moved, qualification match by qualification match: the ranking points each
 * team banked, and where that left it against the rest of the field. Playoffs do not count, surrogate
 * outings do not count, and an unscored match is skipped — which is what the official table does.
 */
export function rankingStory(
  views: readonly MatchView[],
  teams: Iterable<TeamStrength>,
): RankingStory {
  const field = [...teams];
  const named = new Map(field.map((team) => [team.teamNumber, team.name]));

  const quals = views
    .filter((view) => view.match.level === 'Quals' && !view.projected && view.sides.length === 2)
    .sort((a, b) => a.match.matchNum - b.match.matchNum || a.match.id - b.match.id);

  const ledger = new Map<number, Ledger>();
  // Every team is on the table from the start, the way the standings list them; a side that has not
  // played yet sits below the ones that have.
  for (const team of field) ledger.set(team.teamNumber, { rp: 0, played: 0, points: 0 });

  const series = new Map<number, StoryPoint[]>();
  const matches: StoryMatch[] = [];
  let bonusKnown = false;

  for (const view of quals) {
    const [left, right] = view.sides as [SideView, SideView];
    const leftPoints = matchRankingPoints(left, right, 'Quals');
    const rightPoints = matchRankingPoints(right, left, 'Quals');
    if (!leftPoints || !rightPoints) continue;

    const before = new Map(orderOf(ledger).map((teamNumber, at) => [teamNumber, at + 1]));

    const gained = new Map<number, { rp: number; note: string }>();
    for (const [side, points] of [
      [left, leftPoints],
      [right, rightPoints],
    ] as const) {
      if (points.bonus !== null) bonusKnown = true;
      for (const [teamNumber, score] of credited(side)) {
        const previous = ledger.get(teamNumber) ?? { rp: 0, played: 0, points: 0 };
        ledger.set(teamNumber, {
          rp: previous.rp + points.total,
          played: previous.played + 1,
          points: previous.points + score,
        });
        gained.set(teamNumber, { rp: points.total, note: rankingPointsNote(points) });
      }
    }

    const index = matches.length;
    matches.push({ id: view.match.id, label: matchShortLabel(view.match) });

    const rankOf = new Map(orderOf(ledger).map((teamNumber, at) => [teamNumber, at + 1]));
    // Every team is placed in every column, played or not: a line that stops when its last match is
    // scored reads like the team left the event, and a line that starts at its first match leaves the
    // rest of the field missing until it turns up.
    for (const teamNumber of ledger.keys()) {
      const banked = gained.get(teamNumber);
      const points = series.get(teamNumber) ?? [];
      const rank = rankOf.get(teamNumber) ?? ledger.size;
      const previousRank = points.length > 0 ? (before.get(teamNumber) ?? null) : null;
      points.push({
        index,
        matchId: view.match.id,
        rank,
        previousRank,
        gained: banked?.rp ?? 0,
        played: banked !== undefined,
        note: banked
          ? `${matches[index]?.label ?? 'Match'} · ${banked.rp} RP · ${banked.note} · ${
              previousRank === null ? `#${rank}` : `#${previousRank} → #${rank}`
            }`
          : `${matches[index]?.label ?? 'Match'} · did not play · #${rank}`,
      });
      series.set(teamNumber, points);
    }
  }

  const teamsOut: StoryTeam[] = [...series.entries()]
    .map(([teamNumber, points]) => ({
      teamNumber,
      name: named.get(teamNumber) ?? '',
      points,
      finalRank: points.at(-1)?.rank ?? null,
    }))
    .sort((a, b) => (a.finalRank ?? Number.POSITIVE_INFINITY) - (b.finalRank ?? Number.POSITIVE_INFINITY));

  return { matches, teams: teamsOut, bonusKnown };
}
