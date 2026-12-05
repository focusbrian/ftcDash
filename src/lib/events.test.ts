import { describe, expect, it } from 'vitest';
import {
  filterEvents,
  groupEvents,
  pickDefaultEvent,
  scheduleTiming,
  sortEventsForPicker,
  teamNumberQuery,
} from './events';
import { buildHash, parseRoute } from './route';
import type { EventSummary, Match } from '../types';

function event(code: string, start: string, end = start, hasMatches = true): EventSummary {
  return { code, name: `${code} Event`, start, end, type: 'Qualifier', hasMatches };
}

const TODAY = '2026-01-15';

describe('scheduleTiming', () => {
  function match(id: number, scheduledStartTime: string | null, actualStartTime: string | null): Match {
    return {
      id, matchNum: id, level: 'Quals', series: 0, description: '', played: true,
      scheduledStartTime, actualStartTime, sides: [],
    };
  }

  it('uses the latest actual start rather than match order or the latest scheduled time', () => {
    const result = scheduleTiming([
      match(2, '2026-11-14T11:10:00-05:00', '2026-11-14T16:08:00Z'),
      match(1, '2026-11-14T11:00:00-05:00', '2026-11-14T16:05:00Z'),
      match(3, '2026-11-14T11:20:00-05:00', null),
    ]);
    expect(result).toMatchObject({ match: { id: 2 }, minutes: 2, direction: 'ahead' });
  });

  it('reports behind and rounds to on time within 30 seconds', () => {
    expect(scheduleTiming([match(1, '2026-11-14T11:00:00Z', '2026-11-14T11:04:31Z')]))
      .toMatchObject({ minutes: 5, direction: 'behind' });
    expect(scheduleTiming([match(1, '2026-11-14T11:00:00Z', '2026-11-14T10:59:31Z')]))
      .toMatchObject({ minutes: 0, direction: 'on time' });
  });

  it('ignores missing and invalid times without inventing a schedule status', () => {
    expect(scheduleTiming([
      match(1, null, '2026-11-14T11:05:00Z'),
      match(2, 'invalid', '2026-11-14T11:10:00Z'),
      match(3, '2026-11-14T11:00:00Z', 'invalid'),
    ])).toBeNull();
  });
});

describe('pickDefaultEvent', () => {
  it('prefers an event happening today', () => {
    const events = [
      event('PAST', '2026-01-08'),
      event('NOW', '2026-01-14', '2026-01-16'),
      event('SOON', '2026-01-24'),
    ];

    expect(pickDefaultEvent(events, TODAY)?.code).toBe('NOW');
  });

  it('falls back to the most recent event that already has results', () => {
    const events = [
      event('OLD', '2025-12-01'),
      event('RECENT', '2026-01-10'),
      event('EMPTY', '2026-01-12', '2026-01-12', false),
      event('SOON', '2026-02-01'),
    ];

    expect(pickDefaultEvent(events, TODAY)?.code).toBe('RECENT');
  });

  it('returns null when there is nothing to pick', () => {
    expect(pickDefaultEvent([], TODAY)).toBeNull();
  });
});

describe('sortEventsForPicker', () => {
  it('orders today, then upcoming soonest-first, then past most-recent-first', () => {
    const events = [
      event('PAST_OLD', '2025-11-01'),
      event('UPCOMING_LATE', '2026-03-01'),
      event('NOW', '2026-01-14', '2026-01-16'),
      event('PAST_RECENT', '2026-01-10'),
      event('UPCOMING_SOON', '2026-01-18'),
    ];

    expect(sortEventsForPicker(events, TODAY).map((item) => item.code)).toEqual([
      'NOW',
      'UPCOMING_SOON',
      'UPCOMING_LATE',
      'PAST_RECENT',
      'PAST_OLD',
    ]);
  });
});

describe('groupEvents', () => {
  it('splits a season into live, upcoming and finished, each in reading order', () => {
    const events = [
      event('PAST_OLD', '2025-11-01', '2025-11-02'),
      event('NOW_LATE', '2026-01-15', '2026-01-17'),
      event('UPCOMING_SOON', '2026-01-18'),
      event('NOW_EARLY', '2026-01-14', '2026-01-16'),
      event('PAST_RECENT', '2026-01-10'),
      event('UPCOMING_LATE', '2026-03-01'),
    ];

    const groups = groupEvents(events, TODAY);

    expect(groups.live.map((item) => item.code)).toEqual(['NOW_EARLY', 'NOW_LATE']);
    expect(groups.upcoming.map((item) => item.code)).toEqual(['UPCOMING_SOON', 'UPCOMING_LATE']);
    expect(groups.recent.map((item) => item.code)).toEqual(['PAST_RECENT', 'PAST_OLD']);
  });

  it('places an event that ends today in the live list, not the finished one', () => {
    const groups = groupEvents([event('TODAY', '2026-01-13', TODAY)], TODAY);

    expect(groups.live).toHaveLength(1);
    expect(groups.recent).toHaveLength(0);
  });

  it('returns three empty lists when there are no events', () => {
    expect(groupEvents([], TODAY)).toEqual({ live: [], upcoming: [], recent: [] });
  });
});

describe('filterEvents', () => {
  const events = [event('USCMP', '2026-04-01'), event('CANCMP', '2026-04-02')];

  it('matches on code or name, case-insensitively', () => {
    expect(filterEvents(events, 'usc').map((item) => item.code)).toEqual(['USCMP']);
    expect(filterEvents(events, 'can event').map((item) => item.code)).toEqual(['CANCMP']);
  });

  it('returns everything for an empty query', () => {
    expect(filterEvents(events, '   ')).toHaveLength(2);
  });
});

describe('route', () => {
  it('round-trips season, event and match', () => {
    const hash = buildHash({
      view: 'dashboard',
      season: 2026,
      code: 'USCMP',
      matchId: 12,
      teamNumber: null,
    });
    expect(hash).toBe('#/2026/USCMP/m/12');
    expect(parseRoute(hash)).toEqual({
      view: 'dashboard',
      season: 2026,
      code: 'USCMP',
      matchId: 12,
      teamNumber: null,
    });
  });

  it('round-trips a team page', () => {
    const hash = buildHash({
      view: 'dashboard',
      season: 2026,
      code: 'AUBRQ2',
      matchId: null,
      teamNumber: 14380,
    });
    expect(hash).toBe('#/2026/AUBRQ2/t/14380');
    expect(parseRoute(hash).teamNumber).toBe(14380);
  });

  it('handles a partial route and an empty hash', () => {
    expect(parseRoute('#/2025/AECMP')).toEqual({
      view: 'dashboard',
      season: 2025,
      code: 'AECMP',
      matchId: null,
      teamNumber: null,
    });
    expect(parseRoute('').code).toBeNull();
    expect(parseRoute('').season).toBeGreaterThan(2000);
  });

  it('routes an empty hash to the landing page', () => {
    expect(parseRoute('').view).toBe('home');
    expect(parseRoute('#/').view).toBe('home');
    expect(buildHash({ view: 'home', season: 2026, code: null, matchId: null, teamNumber: null })).toBe('#/');
  });

  it('keeps a season-only hash on the dashboard so season switching still auto-picks', () => {
    expect(parseRoute('#/2025').view).toBe('dashboard');
    expect(parseRoute('#/2025').code).toBeNull();
  });

  it('routes to the config page', () => {
    expect(
      buildHash({ view: 'config', season: 2026, code: 'USCMP', matchId: 3, teamNumber: null }),
    ).toBe('#/config');
    expect(parseRoute('#/config').view).toBe('config');
  });

  it('routes to the event link builder', () => {
    const hash = buildHash({
      view: 'link-builder', season: 2026, code: null, matchId: null, teamNumber: null,
    });
    expect(hash).toBe('#/link-builder');
    expect(parseRoute(hash).view).toBe('link-builder');
  });

  it('routes to the unlinked admin page', () => {
    expect(
      buildHash({ view: 'admin', season: 2026, code: null, matchId: null, teamNumber: null }),
    ).toBe('#/admin');
    expect(parseRoute('#/admin').view).toBe('admin');
  });

  it('routes to the planner, and keeps the event it was opened from', () => {
    expect(
      buildHash({ view: 'auto', season: 2026, code: null, matchId: null, teamNumber: null }),
    ).toBe('#/auto');
    expect(parseRoute('#/auto')).toEqual({
      view: 'auto',
      season: expect.any(Number),
      code: null,
      matchId: null,
      teamNumber: null,
    });

    const hash = buildHash({
      view: 'auto',
      season: 2026,
      code: 'USMISCO',
      matchId: 4,
      teamNumber: 10136,
    });
    expect(hash).toBe('#/2026/USMISCO/auto');
    expect(parseRoute(hash)).toEqual({
      view: 'auto',
      season: 2026,
      code: 'USMISCO',
      matchId: null,
      teamNumber: null,
    });
  });

  it('reads a season-only planner hash', () => {
    const route = parseRoute('#/2025/auto');
    expect(route.view).toBe('auto');
    expect(route.season).toBe(2025);
    expect(route.code).toBeNull();
  });
});

describe('teamNumberQuery', () => {
  it('reads a bare team number, with an optional hash', () => {
    expect(teamNumberQuery('10136')).toBe(10136);
    expect(teamNumberQuery('  #21036 ')).toBe(21036);
  });

  it('ignores anything that is not just a team number', () => {
    expect(teamNumberQuery('')).toBeNull();
    expect(teamNumberQuery('7')).toBeNull();
    expect(teamNumberQuery('10136 qualifier')).toBeNull();
    expect(teamNumberQuery('USCMP')).toBeNull();
    expect(teamNumberQuery('123456')).toBeNull();
  });
});
