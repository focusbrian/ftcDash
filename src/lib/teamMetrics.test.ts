import { describe, expect, it } from 'vitest';
import { oprTier, teamEventMetrics, teamRadar } from './teamMetrics';
import type { MatchView, SideEntryView, SideView } from './model';
import type { Match, MatchTeamEntry, TeamStrength } from '../types';

function entry(teamNumber: number, overrides: Partial<MatchTeamEntry> = {}): SideEntryView {
  return {
    teamNumber,
    name: `Team ${teamNumber}`,
    alliance: 'Red',
    station: 'One',
    surrogate: false,
    noShow: false,
    dq: false,
    onField: true,
    strength: null,
    contribution: null,
    ...overrides,
  };
}

function side(
  alliance: 'Red' | 'Blue',
  teams: readonly number[],
  total: number,
  penalties = 0,
  overrides: Partial<SideView> = {},
): SideView {
  return {
    alliance,
    entries: teams.map((teamNumber) => entry(teamNumber, { alliance })),
    auto: 0,
    teleop: total,
    penalties,
    total,
    sigma: 0,
    missingTeams: [],
    projected: false,
    ...overrides,
  };
}

function view(id: number, red: SideView, blue: SideView, level: Match['level'] = 'Quals'): MatchView {
  return {
    match: { id, level, played: true } as Match,
    sides: [red, blue],
    projected: false,
    leader: null,
  };
}

const team = (teamNumber: number, auto = 10, teleop = 20): TeamStrength => ({
  teamNumber,
  name: `Team ${teamNumber}`,
  schoolName: '',
  rank: null,
  rp: null,
  matchesPlayed: 3,
  oprAuto: auto,
  oprTeleop: teleop,
  sigma: 0,
  hasOpr: true,
});

describe('teamEventMetrics', () => {
  it('scores a steady team 100 and a streaky one lower', () => {
    const metrics = teamEventMetrics(
      [
        view(1, side('Red', [1, 2], 80), side('Blue', [3, 4], 40)),
        view(2, side('Red', [1, 3], 80), side('Blue', [2, 4], 40)),
        view(3, side('Red', [1, 4], 100), side('Blue', [2, 3], 40)),
      ],
      [1, 2, 3, 4],
    );

    // Team 1 shared 40, 40 then 50 points: a small spread against the mean.
    expect(metrics.get(1)).toMatchObject({ matches: 3, mean: 43.333333333333336, sigma: 4.714045207910317 });
    expect(metrics.get(1)!.consistency).toBeCloseTo(89.12, 2);
    // Team 2's alliances scored 40, 40, 20 — twice as wide, so a lower score.
    expect(metrics.get(2)!.consistency).toBeLessThan(metrics.get(1)!.consistency!);
  });

  it('leaves consistency unknown until there are two matches to compare', () => {
    const metrics = teamEventMetrics([view(1, side('Red', [1, 2], 60), side('Blue', [3, 4], 30))], [1]);
    expect(metrics.get(1)).toMatchObject({ matches: 1, consistency: null, winRate: 1 });
  });

  it('counts a win as one, a tie as a half, and averages the ranking points', () => {
    const metrics = teamEventMetrics(
      [
        view(1, side('Red', [1, 2], 80), side('Blue', [3, 4], 40)),
        view(2, side('Red', [1, 2], 60), side('Blue', [3, 4], 60)),
        view(3, side('Red', [1, 2], 50), side('Blue', [3, 4], 70)),
      ],
      [1],
    );

    expect(metrics.get(1)).toMatchObject({ winRate: 0.5, rpAverage: 1 });
  });

  it('adds the published bonus ranking points to the average', () => {
    const metrics = teamEventMetrics(
      [view(1, side('Red', [1, 2], 80, 0, { bonusRp: 2 }), side('Blue', [3, 4], 40, 0, { bonusRp: 0 }))],
      [1],
    );

    expect(metrics.get(1)!.rpAverage).toBe(4);
  });

  it('charges the alliance’s penalties to every robot on it and ignores disqualified sides', () => {
    const metrics = teamEventMetrics(
      [
        view(1, side('Red', [1, 2], 80, 10), side('Blue', [3, 4], 40)),
        view(2, side('Red', [1, 3], 90, 30), side('Blue', [2, 4], 40), 'DoubleElim'),
        view(
          3,
          side('Red', [1, 4], 70, 0, { entries: [entry(1, { dq: true }), entry(4)] }),
          side('Blue', [2, 3], 40),
        ),
      ],
      [1],
    );

    expect(metrics.get(1)).toMatchObject({ matches: 1, mean: 35, penalties: 10, cleanRate: 0 });
  });

  it('reads a team that never took the field as having nothing to report', () => {
    const metrics = teamEventMetrics([view(1, side('Red', [1, 2], 80), side('Blue', [3, 4], 40))], [9]);
    expect(metrics.get(9)).toMatchObject({
      matches: 0,
      mean: 0,
      consistency: null,
      rpAverage: null,
      penalties: 0,
      cleanRate: null,
      winRate: null,
    });
  });
});

describe('oprTier', () => {
  it('cuts the field by its share of the best OPR', () => {
    expect(oprTier(100, 100)).toBe('S');
    expect(oprTier(85, 100)).toBe('S');
    expect(oprTier(84.9, 100)).toBe('A');
    expect(oprTier(70, 100)).toBe('A');
    expect(oprTier(55, 100)).toBe('B');
    expect(oprTier(40, 100)).toBe('C');
    expect(oprTier(39, 100)).toBe('D');
    expect(oprTier(0, 0)).toBe('D');
  });
});

describe('teamRadar', () => {
  it('scales each axis to the field and puts the cleanest team at the rim', () => {
    const views = [
      view(1, side('Red', [1, 2], 100, 0), side('Blue', [3, 4], 50, 20)),
      view(2, side('Red', [1, 3], 100, 0), side('Blue', [2, 4], 50, 10)),
    ];
    const field = [team(1, 20, 30), team(2, 10, 10), team(3, 10, 10), team(4, 10, 10)];
    const metrics = teamEventMetrics(views, field.map((entry) => entry.teamNumber));
    const axes = teamRadar(field[0]!, metrics, field);
    const byLabel = new Map(axes.map((axis) => [axis.label, axis]));

    expect(byLabel.get('OPR')).toMatchObject({ value: 50, share: 100 });
    expect(byLabel.get('Teleop OPR')).toMatchObject({ value: 30, share: 100 });
    expect(byLabel.get('Clean Matches')).toMatchObject({ value: 100, share: 100 });
    expect(byLabel.get('Win %')).toMatchObject({ value: 100, share: 100 });
    expect(byLabel.get('RP average')).toMatchObject({ value: 2 });
    expect(axes).toHaveLength(7);
    // Team 4's alliances were charged in both matches, so it sits at the centre on that axis.
    expect(teamRadar(field[3]!, metrics, field).find((axis) => axis.label === 'Clean Matches')?.share).toBe(0);
  });

  it('scores clean matches as the share of matches without penalties, best reaching the rim', () => {
    const views = [
      view(1, side('Red', [1, 2], 100, 0), side('Blue', [3, 4], 50, 10)),
      view(2, side('Red', [1, 2], 100, 30), side('Blue', [3, 4], 50, 0)),
    ];
    const field = [team(1), team(2), team(3), team(4)];
    const metrics = teamEventMetrics(views, field.map((entry) => entry.teamNumber));
    const axis = (at: number) =>
      teamRadar(field[at]!, metrics, field).find((entry) => entry.label === 'Clean Matches');

    // Teams 1 and 2 were charged once and clean once: half their matches. Teams 3 and 4 the same.
    expect(metrics.get(1)!.cleanRate).toBe(0.5);
    // A field where every team is equally clean is level at the rim rather than a ring of zeros.
    expect(axis(0)).toMatchObject({ value: 50, share: 100 });
    expect(axis(3)).toMatchObject({ value: 50, share: 100 });
  });

  it('spreads clean matches across the field, so the cleanest reaches the rim', () => {
    const views = [
      view(1, side('Red', [1, 2], 100, 0), side('Blue', [3, 4], 50, 10)),
      view(2, side('Red', [1, 2], 100, 0), side('Blue', [3, 4], 50, 0)),
    ];
    const field = [team(1), team(2), team(3), team(4)];
    const metrics = teamEventMetrics(views, field.map((entry) => entry.teamNumber));
    const share = (at: number) =>
      teamRadar(field[at]!, metrics, field).find((axis) => axis.label === 'Clean Matches')?.share;

    // Teams 1 and 2 were never charged; teams 3 and 4 were charged in one of their two matches.
    expect(share(0)).toBe(100);
    expect(share(1)).toBe(100);
    expect(share(2)).toBe(0);
    expect(share(3)).toBe(0);
  });

  it('leaves axes empty when the event has no scored matches', () => {
    const field = [{ ...team(1), hasOpr: false, oprAuto: 0, oprTeleop: 0 }];
    const axes = teamRadar(field[0]!, teamEventMetrics([], [1]), field);
    expect(axes.map((axis) => axis.value)).toEqual([null, null, null, null, null, null, null]);
    expect(axes.map((axis) => axis.share)).toEqual([null, null, null, null, null, null, null]);
  });
});
