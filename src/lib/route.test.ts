import { describe, expect, it } from 'vitest';
import { buildHash, parseRoute } from './route';

describe('parseRoute', () => {
  it('reads the unlinked scouting dashboard', () => {
    const route = parseRoute('#/scouting');
    expect(route.view).toBe('scouting');
    expect(route.code).toBeNull();
  });

  it('reads the scouting dashboard for a season', () => {
    const route = parseRoute('#/2025/scouting');
    expect(route.view).toBe('scouting');
    expect(route.season).toBe(2025);
    expect(route.code).toBeNull();
  });

  it('reads the scouting dashboard for an event', () => {
    const route = parseRoute('#/2026/USMISOQ/scouting');
    expect(route.view).toBe('scouting');
    expect(route.season).toBe(2026);
    expect(route.code).toBe('USMISOQ');
  });

  it('still reads an event route', () => {
    const route = parseRoute('#/2026/USMISOQ/m/12/t/10136');
    expect(route.view).toBe('dashboard');
    expect(route.season).toBe(2026);
    expect(route.code).toBe('USMISOQ');
    expect(route.matchId).toBe(12);
    expect(route.teamNumber).toBe(10136);
  });

  it('reads the live scorer room, the board and each side', () => {
    expect(parseRoute('#/score')).toMatchObject({ view: 'score', room: null, side: null });
    expect(parseRoute('#/score/ab12cd')).toMatchObject({ view: 'score', room: 'AB12CD', side: null });
    expect(parseRoute('#/score/AB12CD/red')).toMatchObject({ view: 'score', room: 'AB12CD', side: 'red' });
    expect(parseRoute('#/score/AB12CD/blue')).toMatchObject({ view: 'score', room: 'AB12CD', side: 'blue' });
  });

  it('reads the room’s stats page apart from the board', () => {
    expect(parseRoute('#/score/AB12CD/stats')).toMatchObject({
      view: 'score',
      room: 'AB12CD',
      side: null,
      stats: true,
    });
    expect(parseRoute('#/score/AB12CD')).toMatchObject({ stats: false });
    // `stats` is only the word in the third place: a room called STATS still opens the board.
    expect(parseRoute('#/score/stats')).toMatchObject({ room: 'STATS', stats: false });
  });
});

describe('buildHash', () => {
  it('preserves the link-builder route alongside scouting', () => {
    const route = parseRoute('#/link-builder');
    expect(route.view).toBe('link-builder');
    expect(buildHash(route)).toBe('#/link-builder');
  });

  it('round-trips the scouting dashboard for an event', () => {
    const route = parseRoute('#/2026/USMISOQ/scouting');
    expect(buildHash(route)).toBe('#/2026/USMISOQ/scouting');
  });

  it('keeps the season when the scouting dashboard has no event', () => {
    const route = parseRoute('#/2025/scouting');
    expect(buildHash(route)).toBe('#/2025/scouting');
  });

  it('round-trips a scorer link so each phone keeps its own', () => {
    expect(buildHash(parseRoute('#/score'))).toBe('#/score');
    expect(buildHash(parseRoute('#/score/AB12CD'))).toBe('#/score/AB12CD');
    expect(buildHash(parseRoute('#/score/AB12CD/blue'))).toBe('#/score/AB12CD/blue');
    expect(buildHash(parseRoute('#/score/AB12CD/stats'))).toBe('#/score/AB12CD/stats');
  });
});
