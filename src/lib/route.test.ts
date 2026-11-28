import { describe, expect, it } from 'vitest';
import { buildHash, parseRoute } from './route';

describe('parseRoute', () => {
  it('reads the unlinked scouting dashboard', () => {
    const route = parseRoute('#/scouting');
    expect(route.view).toBe('scouting');
    expect(route.code).toBeNull();
  });

  it('still reads an event route', () => {
    const route = parseRoute('#/2026/USMISOQ/m/12/t/10136');
    expect(route.view).toBe('dashboard');
    expect(route.season).toBe(2026);
    expect(route.code).toBe('USMISOQ');
    expect(route.matchId).toBe(12);
    expect(route.teamNumber).toBe(10136);
  });
});

describe('buildHash', () => {
  it('round-trips the scouting dashboard', () => {
    const route = parseRoute('#/scouting');
    expect(buildHash(route)).toBe('#/scouting');
  });
});
