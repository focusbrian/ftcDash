import { describe, expect, it } from 'vitest';
import { bonusPointsFromFlags, matchRankingPoints } from './rp';
import type { SideView } from './model';

function side(total: number, bonusRp?: number | null, projected = false): SideView {
  return {
    alliance: 'Red',
    entries: [],
    auto: 0,
    teleop: 0,
    penalties: 0,
    total,
    sigma: 0,
    missingTeams: [],
    projected,
    bonusRp,
  };
}

describe('matchRankingPoints', () => {
  it('awards two for a win and one for a tie', () => {
    expect(matchRankingPoints(side(50), side(40), 'Quals')).toMatchObject({ base: 2, total: 2, bonus: null });
    expect(matchRankingPoints(side(40), side(40), 'Quals')).toMatchObject({ base: 1, total: 1, bonus: null });
    expect(matchRankingPoints(side(30), side(40), 'Quals')).toMatchObject({ base: 0, total: 0, bonus: null });
  });

  it('adds the season’s bonus points when the source publishes them', () => {
    expect(matchRankingPoints(side(50, 3), side(40, 1), 'Quals')).toEqual({ base: 2, bonus: 3, bonusNames: [], total: 5 });
    // Bonus points are per alliance, so a loss can still score one — as on a 2025 pattern RP.
    expect(matchRankingPoints(side(30, 1), side(40, 0), 'Quals')).toEqual({ base: 0, bonus: 1, bonusNames: [], total: 1 });
  });

  it('leaves the bonus unknown rather than assuming zero', () => {
    expect(matchRankingPoints(side(50, null), side(40), 'Quals')).toEqual({ base: 2, bonus: null, bonusNames: [], total: 2 });
  });

  it('has nothing to report for playoffs, open matches or a missing opponent', () => {
    expect(matchRankingPoints(side(50), side(40), 'DoubleElim')).toBeNull();
    expect(matchRankingPoints(side(50, 2, true), side(40), 'Quals')).toBeNull();
    expect(matchRankingPoints(side(50), null, 'Quals')).toBeNull();
  });
});

describe('bonusPointsFromFlags', () => {
  it('counts and names the flags each source publishes', () => {
    // FTC Scout spells them `…Rp`, Orange Alliance spells them `…RP`.
    expect(bonusPointsFromFlags({ swarmRp: true, pollinator1Rp: true, pollinator2Rp: false }))
      .toEqual({ count: 2, names: ['swarm', 'pollinator 1'] });
    expect(bonusPointsFromFlags({ swarmRP: true, pollinator1RP: false, pollinator2RP: false }))
      .toEqual({ count: 1, names: ['swarm'] });
    expect(bonusPointsFromFlags({ movementRp: true, goalRp: true, patternRp: true }))
      .toEqual({ count: 3, names: ['movement', 'goal', 'pattern'] });
  });

  it('is null when the payload carries no bonus flags at all', () => {
    expect(bonusPointsFromFlags({ autoPoints: 10, dcPoints: 20 })).toBeNull();
    expect(bonusPointsFromFlags({ swarmRp: false, pollinator1Rp: false }))
      .toEqual({ count: 0, names: [] });
  });
});
