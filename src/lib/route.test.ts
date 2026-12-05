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
});
