import { describe, expect, it } from 'vitest';
import {
  accuracy,
  favouriteStart,
  reportsUrl,
  summariseReports,
  type ScoutReport,
  type ScoutSummary,
} from './scouting';

function report(overrides: Partial<ScoutReport> = {}): ScoutReport {
  return {
    id: 'r1',
    event: 'USMISOQ',
    season: 2026,
    match: 12,
    level: 'Quals',
    team: 10136,
    alliance: 'Red',
    phases: { auton: true, teleop: true },
    auton: {
      leave: true,
      park: false,
      start: 'ae',
      pollenMade: 4,
      pollenMissed: 1,
      nectarMade: 2,
      nectarMissed: 0,
    },
    teleop: {
      park: true,
      defense: 3,
      fouls: 1,
      pollenMade: 10,
      pollenMissed: 2,
      nectarMade: 6,
      nectarMissed: 1,
    },
    notes: '',
    scout: 'Brian',
    at: '2026-11-28T18:00:00+00:00',
    ...overrides,
  };
}

/** The summary for one team, or a failure — a missing team would otherwise read as a pass. */
function summarise(reports: ScoutReport[], team = 10136): ScoutSummary {
  const summary = summariseReports(reports).get(team);
  if (!summary) throw new Error(`no summary for team ${team}`);
  return summary;
}

describe('summariseReports', () => {
  it('adds a team up across reports', () => {
    const summary = summarise([
      report(),
      report({
        id: 'r2',
        at: '2026-11-28T19:00:00+00:00',
        auton: {
          leave: false,
          park: true,
          start: 'bw',
          pollenMade: 2,
          pollenMissed: 0,
          nectarMade: 1,
          nectarMissed: 1,
        },
        teleop: {
          park: false,
          defense: 5,
          fouls: 0,
          pollenMade: 8,
          pollenMissed: 0,
          nectarMade: 4,
          nectarMissed: 0,
        },
      }),
    ]);

    expect(summary.reports).toBe(2);
    expect(summary.lastAt).toBe('2026-11-28T19:00:00+00:00');
    expect(summary.auton.leave).toBe(1);
    expect(summary.auton.park).toBe(1);
    expect(summary.auton.starts).toEqual({ ae: 1, bw: 1 });
    expect(summary.auton.pollenMade).toBe(6);
    expect(summary.auton.pollenMissed).toBe(1);
    expect(summary.teleop.pollenMade).toBe(18);
    expect(summary.teleop.defense).toBe(8);
    expect(summary.teleop.park).toBe(1);
  });

  it('counts each phase on its own, so a half-filled report cannot dilute an average', () => {
    const summary = summarise([
      report(),
      report({ id: 'r2', phases: { auton: true, teleop: false } }),
      report({ id: 'r3', phases: { auton: false, teleop: true } }),
    ]);

    expect(summary.reports).toBe(3);
    expect(summary.auton.reports).toBe(2);
    expect(summary.teleop.reports).toBe(2);
    // Two auton reports at four pollen each average four, not 2.67.
    expect(summary.auton.pollenMade / summary.auton.reports).toBe(4);
  });

  it('keeps teams apart and ignores numbers a hand-written report made up', () => {
    const summaries = summariseReports([
      report({ teleop: { ...report().teleop, defense: 99, pollenMade: -4 } }),
      report({ id: 'r2', team: 3543 }),
    ]);

    expect(summaries.get(10136)?.teleop.defense).toBe(5);
    expect(summaries.get(10136)?.teleop.pollenMade).toBe(0);
    expect(summaries.get(3543)?.reports).toBe(1);
    expect(summaries.size).toBe(2);
  });
});

describe('favouriteStart', () => {
  it('picks the position used most', () => {
    const summary = summarise([
      report(),
      report({ id: 'r2' }),
      report({ id: 'r3', auton: { ...report().auton, start: 'bw' } }),
    ]);
    expect(favouriteStart(summary, { ae: 'Audience E', bw: 'Backstage W' })).toBe('Audience E');
  });

  it('falls back to the raw key, and to nothing when no report recorded one', () => {
    expect(favouriteStart(summarise([report()]), {})).toBe('ae');
    expect(favouriteStart(summarise([report({ auton: { ...report().auton, start: null } })]), {})).toBeNull();
  });
});

describe('accuracy', () => {
  it('is the made share of everything attempted, and unknown when nothing was', () => {
    expect(accuracy(3, 1)).toBe(75);
    expect(accuracy(0, 4)).toBe(0);
    expect(accuracy(0, 0)).toBeNull();
  });
});

describe('reportsUrl', () => {
  it('points at the PHP host from anywhere that is not it', () => {
    // vitest runs in node, so there is no location to read.
    expect(reportsUrl('USMISOQ')).toBe('https://ftcdash.com/scouting/reports.php?event=USMISOQ');
    expect(reportsUrl('A B')).toBe('https://ftcdash.com/scouting/reports.php?event=A%20B');
  });
});
