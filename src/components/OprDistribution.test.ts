import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { OprDistribution } from './OprDistribution';
import type { EventData, TeamStrength } from '../types';

function strength(teamNumber: number, auto: number, teleop: number, hasOpr = true): TeamStrength {
  return {
    teamNumber,
    name: `Team ${teamNumber}`,
    schoolName: '',
    rank: null,
    rp: null,
    matchesPlayed: 0,
    oprAuto: auto,
    oprTeleop: teleop,
    sigma: 0,
    hasOpr,
  };
}

function event(...teams: TeamStrength[]): EventData {
  return {
    season: 2026,
    code: 'TEST',
    name: 'Test Event',
    start: '2026-11-01',
    end: '2026-11-02',
    timezone: 'America/Detroit',
    address: null,
    website: null,
    liveStreamUrl: null,
    type: 'Qualifier',
    fieldCount: 1,
    regionCode: null,
    location: { venue: null, city: '', state: '', country: '' },
    teams: new Map(teams.map((team) => [team.teamNumber, team])),
    matches: [],
  };
}

const bandCounts = (markup: string): number[] =>
  [...markup.matchAll(/<span class="oprdist__bar[^"]*"[^>]*title="[^"]*?· (\d+) teams?"/g)].map(
    (match) => Number(match[1]),
  );

describe('OprDistribution', () => {
  it('bins every team at the event and highlights the band the selected team falls in', () => {
    const teams = [10, 20, 30, 40, 50, 60].map((total, at) => strength(100 + at, total / 2, total / 2));
    const markup = renderToStaticMarkup(createElement(OprDistribution, { event: event(...teams), team: teams[3]! }));

    // One bar per band, and every team counted exactly once.
    const counts = bandCounts(markup);
    expect(counts).toHaveLength(12);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(6);
    expect(markup.match(/oprdist__bar--on/g)).toHaveLength(1);
    expect(markup).toContain('>6 teams<');
  });

  it('reads out the standing of a team in the middle of the field', () => {
    const teams = [10, 20, 30, 40].map((total, at) => strength(200 + at, total, 0));
    const markup = renderToStaticMarkup(createElement(OprDistribution, { event: event(...teams), team: teams[1]! }));

    expect(markup).toContain('3rd of 4 by OPR total — ahead of 1 team.');
    expect(markup).toContain('left:33.33333333333333%');
    expect(markup).not.toContain('Highest OPR');
  });

  it('celebrates the highest OPR and clamps the pill to the end of the plot', () => {
    const teams = [10, 20, 30].map((total, at) => strength(300 + at, total, 0));
    const markup = renderToStaticMarkup(createElement(OprDistribution, { event: event(...teams), team: teams[2]! }));

    expect(markup).toContain('Highest OPR at this event, ahead of 2 other teams.');
    expect(markup).toContain('left:100%');
    expect(markup).toContain('translateX(calc(-100% - 2px))');
  });

  it('says so instead of drawing an empty histogram when the event publishes no OPR', () => {
    const teams = [strength(400, 0, 0, false), strength(401, 0, 0, false)];
    const markup = renderToStaticMarkup(createElement(OprDistribution, { event: event(...teams), team: teams[0]! }));

    expect(markup).toContain('No OPR published for this event yet');
    expect(markup).not.toContain('oprdist__bars');
  });
});
