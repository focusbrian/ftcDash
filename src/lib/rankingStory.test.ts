import { describe, expect, it } from 'vitest';
import { rankingStory } from './rankingStory';
import { buildMatchView } from './model';
import type { Match, TeamStrength, TournamentLevel } from '../types';

function team(teamNumber: number): TeamStrength {
  return {
    teamNumber,
    name: `Team ${teamNumber}`,
    schoolName: '',
    rank: null,
    rp: null,
    matchesPlayed: 0,
    oprAuto: 0,
    oprTeleop: 0,
    sigma: 0,
    hasOpr: false,
  };
}

interface Side {
  teamNumber: number;
  total: number;
  bonus?: number;
  surrogate?: boolean;
}

function qual(
  matchNum: number,
  red: Side,
  blue: Side,
  options: { level?: TournamentLevel; bonusKnown?: boolean; played?: boolean } = {},
): Match {
  const level = options.level ?? 'Quals';
  const played = options.played ?? true;
  const side = (alliance: 'Red' | 'Blue', entry: Side) => ({
    alliance,
    entries: [
      {
        teamNumber: entry.teamNumber,
        name: `Team ${entry.teamNumber}`,
        alliance,
        station: 'One' as const,
        surrogate: entry.surrogate ?? false,
        noShow: false,
        dq: false,
        onField: true,
      },
    ],
    scores: played
      ? {
          auto: 0,
          teleop: entry.total,
          penalties: 0,
          total: entry.total,
          // A source that publishes no bonus data leaves bonusRp null; this one publishes zeroes.
          ...(options.bonusKnown === false
            ? {}
            : { bonusRp: entry.bonus ?? 0, bonusRpNames: [] }),
        }
      : null,
  });

  return {
    id: matchNum * 10,
    matchNum,
    level,
    series: level === 'Quals' ? 0 : 1,
    description: `Q${matchNum}`,
    played,
    scheduledStartTime: null,
    actualStartTime: null,
    sides: [side('Red', red), side('Blue', blue)],
  };
}

const STRENGTHS = new Map([1, 2, 3, 4].map((teamNumber) => [teamNumber, team(teamNumber)]));
const viewsOf = (...matches: Match[]) => matches.map((match) => buildMatchView(match, STRENGTHS));

describe('rankingStory', () => {
  it('ranks on ranking points per match and credits both alliances', () => {
    const story = rankingStory(
      viewsOf(
        qual(1, { teamNumber: 1, total: 100 }, { teamNumber: 2, total: 40 }),
        qual(2, { teamNumber: 3, total: 90 }, { teamNumber: 2, total: 95 }),
      ),
      STRENGTHS.values(),
    );

    expect(story.matches.map((match) => match.label)).toEqual(['Q1', 'Q2']);
    const byNumber = new Map(story.teams.map((entry) => [entry.teamNumber, entry]));
    // Only teams that have played are ranked, so team 2 is second after Q1 and stays there when it
    // wins Q2: team 1's 2 points came in one match, team 2's in two.
    expect(byNumber.get(2)?.points.map((point) => point.rank)).toEqual([2, 2]);
    expect(byNumber.get(2)?.points[1]?.gained).toBe(2);
    expect(byNumber.get(2)?.points[1]?.previousRank).toBe(2);
    expect(byNumber.get(3)?.finalRank).toBe(3);
    expect(byNumber.get(1)?.finalRank).toBe(1);
  });

  it('counts the bonus points a source publishes, and says which match carried them', () => {
    const story = rankingStory(
      viewsOf(qual(1, { teamNumber: 1, total: 50, bonus: 2 }, { teamNumber: 2, total: 40 })),
      STRENGTHS.values(),
    );

    const leader = story.teams.find((entry) => entry.teamNumber === 1);
    expect(leader?.points[0]?.gained).toBe(4);
    expect(leader?.points[0]?.note).toContain('2 for the win + 2 bonus');
    expect(story.bonusKnown).toBe(true);
  });

  it('leaves out surrogates and playoff matches, which earn no ranking points', () => {
    const story = rankingStory(
      viewsOf(
        qual(1, { teamNumber: 1, total: 100 }, { teamNumber: 2, total: 40 }),
        qual(2, { teamNumber: 1, total: 100, surrogate: true }, { teamNumber: 3, total: 40 }),
        qual(3, { teamNumber: 2, total: 100 }, { teamNumber: 3, total: 10 }, { level: 'DoubleElim' }),
      ),
      STRENGTHS.values(),
    );

    const byNumber = new Map(story.teams.map((entry) => [entry.teamNumber, entry]));
    // The quals are drawn — including the one team 1 sat out as a surrogate — but the playoff is not.
    expect(story.matches.map((match) => match.label)).toEqual(['Q1', 'Q2']);
    // A surrogate outing banks nothing: the line carries through Q2, but no dot and no points.
    expect(byNumber.get(1)?.points.map((point) => point.played)).toEqual([true, false]);
    expect(byNumber.get(1)?.points[0]?.gained).toBe(2);
    expect(byNumber.get(1)?.points[1]?.gained).toBe(0);
    expect(byNumber.get(1)?.points[1]?.note).toContain('did not play');
    expect(byNumber.get(2)?.points.map((point) => point.played)).toEqual([true, false]);
  });

  it('places every team in every column, so no line starts late or stops early', () => {
    const story = rankingStory(
      viewsOf(
        qual(1, { teamNumber: 1, total: 100 }, { teamNumber: 2, total: 40 }),
        qual(2, { teamNumber: 1, total: 90 }, { teamNumber: 3, total: 60 }),
        qual(3, { teamNumber: 2, total: 70 }, { teamNumber: 3, total: 50 }),
      ),
      STRENGTHS.values(),
    );

    expect(story.teams).toHaveLength(4);
    for (const entry of story.teams) {
      expect(entry.points.map((point) => point.index)).toEqual([0, 1, 2]);
    }
    const byNumber = new Map(story.teams.map((entry) => [entry.teamNumber, entry]));
    // Team 4 never took the field: it sits below every team that has, all the way across.
    expect(byNumber.get(4)?.points.map((point) => point.rank)).toEqual([4, 4, 4]);
    expect(byNumber.get(4)?.points.every((point) => !point.played)).toBe(true);
    expect(byNumber.get(4)?.points[0]?.previousRank).toBeNull();
  });

  it('skips matches that have not been played, and reports an empty story before any have', () => {
    const unplayed = rankingStory(
      viewsOf(qual(1, { teamNumber: 1, total: 10 }, { teamNumber: 2, total: 4 }, { played: false })),
      STRENGTHS.values(),
    );
    expect(unplayed.matches).toHaveLength(0);
    expect(unplayed.teams).toHaveLength(0);

    const mixed = rankingStory(
      viewsOf(
        qual(2, { teamNumber: 1, total: 10 }, { teamNumber: 2, total: 4 }, { played: false }),
        qual(1, { teamNumber: 1, total: 100 }, { teamNumber: 2, total: 40 }),
      ),
      STRENGTHS.values(),
    );
    // Schedule order, not the order the views arrived in.
    expect(mixed.matches.map((match) => match.label)).toEqual(['Q1']);
  });

  it('breaks a ranking-points tie on non-penalty points', () => {
    const story = rankingStory(
      viewsOf(
        // Both end on 3 points from two matches; team 3's scoring average is the better one.
        qual(1, { teamNumber: 1, total: 60 }, { teamNumber: 2, total: 50 }),
        qual(2, { teamNumber: 3, total: 120 }, { teamNumber: 4, total: 20 }),
        qual(3, { teamNumber: 1, total: 80 }, { teamNumber: 3, total: 80 }),
      ),
      STRENGTHS.values(),
    );

    const byNumber = new Map(story.teams.map((entry) => [entry.teamNumber, entry]));
    const lastOf = (teamNumber: number) => byNumber.get(teamNumber)?.points.at(-1);
    expect(lastOf(3)?.index).toBe(2);
    expect(lastOf(3)?.rank).toBe(1);
    expect(lastOf(1)?.rank).toBe(2);
  });
});
