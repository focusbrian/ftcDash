import { describe, expect, it } from 'vitest';
import {
  bump,
  cleanRoom,
  countAt,
  emptyLiveScore,
  emptyTally,
  foulPointsGiven,
  matchName,
  matchScores,
  newRoomCode,
  roomStats,
  sameTally,
  sanitizeLiveScore,
  sanitizeTally,
  tallyPoints,
  teamLabel,
  winRate,
  winnerOf,
  withTeam,
  withTeams,
} from './scoring';

const tally = (patch: (value: ReturnType<typeof emptyTally>) => void) => {
  const value = emptyTally();
  patch(value);
  return value;
};

describe('BIOBUZZ scoring', () => {
  it('counts auton and driver points at the game values', () => {
    const red = tally((value) => {
      value.auto.leave = 2;
      value.auto.park = 1;
      value.auto.tips = 1;
      value.teleop.tips = 2;
      value.teleop.hive = 5;
      value.teleop.garden = 4;
      value.teleop.flower = 3;
      value.teleop.ownership = 1;
      value.teleop.park = 2;
    });
    expect(tallyPoints(red, 'auto')).toBe(2 * 3 + 5 + 20);
    expect(tallyPoints(red, 'teleop')).toBe(2 * 20 + 5 * 2 + 4 * 1 + 3 * 2 + 5 + 2 * 5);
    expect(tallyPoints(red)).toBe(31 + 75);  });

  it('gives foul points to the other alliance, not to the offender', () => {
    const red = tally((value) => {
      value.teleop.tips = 1;
      value.fouls.minor = 2;
      value.fouls.major = 1;
    });
    const blue = tally((value) => {
      value.auto.leave = 1;
    });
    expect(foulPointsGiven(red)).toBe(2 * 5 + 20);
    const scores = matchScores({ ...emptyLiveScore('ROOM1'), red, blue });
    expect(scores).toEqual({ red: 20, blue: 3 + 30, redOwn: 20, blueOwn: 3, redFouls: 30, blueFouls: 0 });
  });

  it('bumps a count without touching the rest, and holds it between 0 and the cap', () => {
    const start = emptyTally();
    const one = bump(start, 'teleop.hive', 1);
    expect(countAt(one, 'teleop.hive')).toBe(1);
    expect(countAt(start, 'teleop.hive')).toBe(0);
    expect(countAt(bump(one, 'teleop.hive', -5), 'teleop.hive')).toBe(0);
    expect(countAt(bump(start, 'auto.leave', 1000), 'auto.leave')).toBe(99);
    expect(bump(start, 'not.a.field', 1)).toBe(start);
  });
});

describe('alliance teams and finished matches', () => {
  it('keeps the two team numbers and reads them back as one line', () => {
    const tally = withTeam(withTeam(emptyTally(), 0, 7045), 1, 10136);
    expect(tally.teams).toEqual([7045, 10136]);
    expect(teamLabel(tally)).toBe('7045 · 10136');
    expect(teamLabel(emptyTally())).toBe('');
    expect(bump(tally, 'auto.leave', 1).teams).toEqual([7045, 10136]);
    expect(withTeam(tally, 0, 0).teams).toEqual([null, 10136]);
  });

  it('tells two tallies apart, team numbers included', () => {
    const tally = emptyTally();
    expect(sameTally(tally, emptyTally())).toBe(true);
    expect(sameTally(tally, bump(tally, 'auto.leave', 1))).toBe(false);
    expect(sameTally(tally, withTeam(tally, 0, 7045))).toBe(false);
  });

  it('sets both team numbers at once, and not at all when they already match', () => {
    const tally = emptyTally();
    const next = withTeams(tally, [7045, 10136]);
    expect(next.teams).toEqual([7045, 10136]);
    expect(withTeams(next, [7045, 10136])).toBe(next);
    expect(withTeams(next, [7045, null]).teams).toEqual([7045, null]);
  });

  it('names matches from one and keeps the server’s count', () => {
    expect(matchName(1)).toBe('Match 1');
    expect(emptyLiveScore('AB12CD')).toMatchObject({ matchNumber: 1, label: 'Match 1' });
    const state = sanitizeLiveScore({ room: 'AB12', matchNumber: 4, label: 'Match 4' })!;
    expect(state.matchNumber).toBe(4);
    expect(sanitizeLiveScore({ room: 'AB12', matchNumber: 'x' })!.matchNumber).toBe(1);
  });

  it('sanitises team numbers, the reset marker and the past matches', () => {
    const state = sanitizeLiveScore({
      room: 'ab12cd',
      red: { teams: [7045, 'x'], auto: { tips: 2 } },
      resetAt: '2026-12-09T18:05:00Z',
      history: [
        { label: 'Q11', red: { teams: [1, 2], teleop: { tips: 1 } }, blue: {}, finishedAt: '2026-12-09T18:00:00Z' },
        'nonsense',
      ],
    })!;
    expect(state.red.teams).toEqual([7045, null]);
    expect(state.resetAt).toBe('2026-12-09T18:05:00Z');
    expect(state.history).toHaveLength(1);
    expect(state.history[0]).toMatchObject({ label: 'Q11', finishedAt: '2026-12-09T18:00:00Z' });
    // A past match scores exactly like the live one does.
    expect(matchScores({ ...state, red: state.history[0]!.red, blue: state.history[0]!.blue }).red).toBe(20);
  });
});

describe('room stats', () => {
  const record = (label: string, finishedAt: string, red: ReturnType<typeof emptyTally>, blue: ReturnType<typeof emptyTally>) => ({
    id: `${label}-${finishedAt}`,
    label,
    red,
    blue,
    finishedAt,
  });

  it('lists the half on the board first, then the past matches, with tips and both totals', () => {
    const live = {
      ...emptyLiveScore('AB12CD'),
      label: 'Q12',
      red: tally((value) => {
        value.teams = [10136, 7045];
        value.teleop.tips = 3;
      }),
    };
    const past = record(
      'Q11',
      '2026-12-09T18:00:00Z',
      tally((value) => {
        value.teams = [14815, 10136];
        value.auto.tips = 1;
        value.teleop.tips = 2;
        value.teleop.hive = 5;
      }),
      tally((value) => {
        value.teams = [7252, null];
        value.fouls.major = 1;
      }),
    );
    const stats = roomStats({ ...live, history: [past] });
    expect(stats.matches.map((line) => line.label)).toEqual(['Q12', 'Q11']);
    expect(stats.matches[0]).toMatchObject({ live: true, tips: { red: 3, blue: 0 }, points: { red: 60, blue: 0 } });
    // Red counted three tips (60) and five hive pieces (10) and cashed blue's major foul (20).
    expect(stats.matches[1]).toMatchObject({ live: false, points: { red: 90, blue: 0 } });
    expect(stats.matches[1]!.tips.red).toBe(3);
    expect(stats.matches[1]!.teams.red).toEqual([14815, 10136]);
  });

  it('leaves an untouched half out, so an empty room has no matches', () => {
    expect(roomStats(emptyLiveScore('AB12CD')).matches).toEqual([]);
  });

  it('ranks the best alliance scores and the most tips, and averages each team by match', () => {
    const stats = roomStats({
      ...emptyLiveScore('AB12CD'),
      history: [
        record(
          'Q12',
          '2026-12-09T18:10:00Z',
          tally((value) => {
            value.teams = [10136, 7045];
            value.teleop.tips = 4;
          }),
          tally((value) => {
            value.teams = [7252, 14815];
            value.teleop.hive = 10;
          }),
        ),
        record(
          'Q11',
          '2026-12-09T18:00:00Z',
          tally((value) => {
            value.teams = [10136, 14815];
            value.teleop.tips = 1;
            value.teleop.garden = 30;
          }),
          tally((value) => {
            value.teams = [7045, 7252];
          }),
        ),
      ],
    });

    expect(stats.topScores.map((leader) => leader.points)).toEqual([80, 50, 20, 0]);
    expect(stats.topScores[0]).toMatchObject({ label: 'Q12', side: 'red', points: 80 });
    expect(stats.topTips.map((leader) => leader.tips)).toEqual([4, 1]);
    expect(stats.topTips[0]).toMatchObject({ label: 'Q12', side: 'red', teams: [10136, 7045] });

    const byTeam = new Map(stats.teams.map((stat) => [stat.team, stat]));
    // Red in Q12 (80) and Q11 (50) won both: 130 points, best 80, five tips, 2-0.
    expect(byTeam.get(10136)).toEqual({
      team: 10136,
      matches: 2,
      points: 130,
      best: 80,
      tips: 5,
      wins: 2,
      losses: 0,
      ties: 0,
    });
    expect(byTeam.get(14815)).toMatchObject({ matches: 2, points: 70, best: 50, wins: 1, losses: 1 });
    // Highest average first: 65, then 40, 35 and 10.
    expect(stats.teams.map((stat) => stat.team)).toEqual([10136, 7045, 14815, 7252]);
  });

  it('counts a win for each alliance that outscored the other, and ties as ties', () => {
    const stats = roomStats({
      ...emptyLiveScore('AB12CD'),
      history: [
        record(
          'Q12',
          '2026-12-09T18:10:00Z',
          tally((value) => {
            value.teams = [1, 2];
            value.teleop.tips = 2;
          }),
          tally((value) => {
            value.teams = [3, 4];
          }),
        ),
        record(
          'Q11',
          '2026-12-09T18:00:00Z',
          tally((value) => {
            value.teams = [1, 3];
            value.teleop.hive = 4;
          }),
          tally((value) => {
            value.teams = [2, 4];
            value.teleop.hive = 4;
          }),
        ),
      ],
    });

    const byTeam = new Map(stats.teams.map((stat) => [stat.team, stat]));
    expect(byTeam.get(1)).toMatchObject({ wins: 1, losses: 0, ties: 1 });
    expect(byTeam.get(3)).toMatchObject({ wins: 0, losses: 1, ties: 1 });
    expect(byTeam.get(2)).toMatchObject({ wins: 1, losses: 0, ties: 1 });
    expect(winRate(byTeam.get(1)!)).toBeCloseTo(0.5);
  });

  it('does not decide a win on the half still being scored', () => {
    const stats = roomStats({
      ...emptyLiveScore('AB12CD'),
      red: tally((value) => {
        value.teams = [1, 2];
        value.teleop.tips = 3;
      }),
      blue: tally((value) => {
        value.teams = [3, 4];
      }),
    });
    const byTeam = new Map(stats.teams.map((stat) => [stat.team, stat]));
    expect(byTeam.get(1)).toMatchObject({ matches: 1, wins: 0, losses: 0, ties: 0 });
    expect(winRate(byTeam.get(1)!)).toBeNull();
  });

  it('marks the alliance that finished ahead, and nothing while a match is live or level', () => {
    const stats = roomStats({
      ...emptyLiveScore('AB12CD'),
      red: tally((value) => {
        value.teleop.tips = 1;
      }),
      history: [
        record(
          'Q12',
          '2026-12-09T18:10:00Z',
          tally((value) => {
            value.teleop.hive = 5;
          }),
          tally((value) => {
            value.teleop.hive = 5;
          }),
        ),
        record(
          'Q11',
          '2026-12-09T18:00:00Z',
          tally((value) => {
            value.teleop.tips = 1;
          }),
          emptyTally(),
        ),
      ],
    });
    // The half on the board, a tie, then a red win.
    expect(stats.matches.map((line) => line.winner)).toEqual([null, null, 'red']);
    expect(winnerOf(10, 4)).toBe('red');
    expect(winnerOf(4, 10)).toBe('blue');
    expect(winnerOf(4, 4)).toBeNull();
  });

  it('takes the list length as the cut-off for the leaders', () => {
    const history = Array.from({ length: 8 }, (_, index) =>
      record(
        `M${index + 1}`,
        `2026-12-09T18:0${index}:00Z`,
        tally((value) => {
          value.teleop.garden = index + 1;
        }),
        emptyTally(),
      ),
    );
    const stats = roomStats({ ...emptyLiveScore('AB12CD'), history }, 3);
    expect(stats.topScores.map((leader) => leader.points)).toEqual([8, 7, 6]);
  });
});

describe('room codes and stored scores', () => {  it('generates readable codes and cleans whatever a link carries', () => {
    const code = newRoomCode(() => 0.5, 5);
    expect(code).toHaveLength(5);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]+$/);
    expect(cleanRoom(' ab-12 cd ')).toBe('AB12CD');
    expect(cleanRoom(42)).toBe('');
  });

  it('rebuilds an unreadable score as empty counts instead of trusting it', () => {
    const safe = sanitizeTally({ auto: { leave: 4, tips: -2 }, teleop: { hive: 1e9 }, rogue: { x: 1 } });
    expect(countAt(safe, 'auto.leave')).toBe(4);
    expect(countAt(safe, 'auto.tips')).toBe(0);
    expect(countAt(safe, 'teleop.hive')).toBe(99);
    expect(Object.keys(safe)).toEqual(['teams', 'auto', 'teleop', 'fouls']);
  });

  it('rejects a response with no room and keeps the label and timestamps when there is one', () => {
    expect(sanitizeLiveScore({ room: '' })).toBeNull();
    expect(sanitizeLiveScore(null)).toBeNull();
    const state = sanitizeLiveScore({
      room: 'ab12cd', label: 'Q12', redAt: '2026-12-09T18:00:00Z', blue: { auto: { park: 2 } },
    });
    expect(state).toMatchObject({ room: 'AB12CD', label: 'Q12', redAt: '2026-12-09T18:00:00Z' });
    expect(countAt(state!.blue, 'auto.park')).toBe(2);
    expect(countAt(state!.red, 'auto.park')).toBe(0);
  });
});
