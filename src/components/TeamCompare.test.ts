import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { TeamCompare } from './TeamCompare';
import { buildMatchView } from '../lib/model';
import type { EventData, Match, TeamStrength } from '../types';

function team(teamNumber: number, auto: number, teleop: number, rank: number, rp: number): TeamStrength {
  return {
    teamNumber,
    name: `Team ${teamNumber}`,
    schoolName: '',
    rank,
    rp,
    matchesPlayed: 1,
    oprAuto: auto,
    oprTeleop: teleop,
    sigma: 0,
    hasOpr: true,
  };
}

function match(id: number, scores: { red: number | null; blue: number | null }): Match {
  const side = (alliance: 'Red' | 'Blue', teamNumber: number, total: number | null) => ({
    alliance,
    entries: [
      {
        teamNumber,
        name: `Team ${teamNumber}`,
        alliance,
        station: 'One' as const,
        surrogate: false,
        noShow: false,
        dq: false,
        onField: true,
      },
    ],
    scores:
      total === null
        ? null
        : { auto: 20, teleop: total - 20, penalties: 0, total },
  });

  return {
    id,
    matchNum: id,
    level: 'Quals',
    series: 1,
    description: `Q${id}`,
    played: scores.red !== null,
    scheduledStartTime: null,
    actualStartTime: null,
    sides: [side('Red', 101, scores.red), side('Blue', 202, scores.blue)],
  };
}

const TEAMS = [team(101, 20, 60, 1, 5), team(202, 15, 45, 2, 4)];
const STRENGTHS = new Map(TEAMS.map((entry) => [entry.teamNumber, entry]));
// One match with a score, one still to be played, so the prediction row has something to predict.
const VIEWS = [match(1, { red: 100, blue: 80 }), match(2, { red: null, blue: null })].map((fixture) =>
  buildMatchView(fixture, STRENGTHS),
);

const EVENT: EventData = {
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
  teams: STRENGTHS,
  matches: [],
};

const render = (extra: Partial<Parameters<typeof TeamCompare>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(TeamCompare, {
      teams: TEAMS,
      event: EVENT,
      views: VIEWS,
      assets: {},
      missing: 0,
      onOpenTeam: () => undefined,
      onClose: () => undefined,
      ...extra,
    }),
  );

describe('TeamCompare', () => {
  it('reads form off the played match only and adds the predicted finish when matches remain', () => {
    const markup = render();

    expect(markup).toContain('Predicted rank');
    // 100 - 80 in the one played match; the unscored match must not drag the average.
    expect(markup).toContain('<td class="compare__cell compare__cell--best">100</td>');
    expect(markup).toContain('<td class="compare__cell">80</td>');
    expect(markup).toContain('1–0');
    expect(markup).toContain('0–1');
  });

  it('picks out the best value in a row, and ties count as best', () => {
    const markup = render({ teams: [TEAMS[0]!, team(303, 15, 45, 3, 5)] });
    // Both teams banked 5 ranking points, so both cells are marked.
    expect(markup.match(/compare__cell--best/g)?.length).toBeGreaterThan(1);
  });

  it('gives every team its robot, OPR trend and spread, in the same table as the numbers', () => {
    const markup = render();

    // One row per picture, with a cell for each team — no separate card strip.
    expect(markup).not.toContain('compare-card');
    expect(markup.match(/compare__row--visual/g)).toHaveLength(5);
    expect(markup.match(/compare__robot-img--placeholder/g)).toHaveLength(2);
    expect(markup.match(/class="spark__title">OPR by event</g) ?? []).toHaveLength(0);
    expect(markup.match(/OPR by event<\/th>/g)).toHaveLength(1);
    expect(markup.match(/class="spark oprdist"/g)).toHaveLength(2);
    expect(markup.match(/class="spark__head spark__head--compact"/g)).toHaveLength(4);
    // The radar sits in the same table, without its title, numbers or note: two shapes, no lists.
    expect(markup.match(/spark radar radar--compact/g)).toHaveLength(2);
    expect(markup.match(/radar__values/g) ?? []).toHaveLength(0);
  });

  it('puts the pictures above the numbers', () => {
    const markup = render();

    const firstRow = markup.indexOf('compare__row--visual');
    const firstStat = markup.indexOf('>Event rank</th>');
    expect(firstRow).toBeGreaterThan(-1);
    expect(firstStat).toBeGreaterThan(firstRow);
    // The robot row is the first thing under the team headers.
    expect(markup.indexOf('>Robot</th>')).toBeLessThan(firstStat);
  });

  it('names each chart row instead of letting the charts repeat their titles', () => {
    const markup = render();

    for (const label of ['Robot', 'OPR by event', 'OPR this event', 'OPR at this event', 'Team profile']) {
      expect(markup).toContain(`>${label}</th>`);
    }
    // The captions stay, so a column still says how much it is plotting.
    expect(markup).toContain('<span class="spark__caption">1 match</span>');
    expect(markup).toContain('<span class="spark__caption">2 teams</span>');
  });

  it('shows the uploaded robot photo when the library has one', () => {
    const markup = render({
      assets: { 101: { robots: { 2026: 'media/101-robot.png' } } },
    });

    expect(markup).toContain('src="media/101-robot.png"');
    expect(markup).toContain('Robot · 2026 season');
    expect(markup.match(/compare__robot-img--placeholder/g)).toHaveLength(1);
  });

  it('marks the best record by win percentage, not by raw wins', () => {
    const markup = render();
    const recordRow = markup.slice(markup.indexOf('>Record</th>'), markup.indexOf('>OPR total</th>'));

    expect(markup).toContain('Win percentage, with a tie counting as half a win');
    // 101 went 1–0 and 202 went 0–1, so the highlight sits on the first cell only.
    expect(recordRow).toContain('compare__cell compare__cell--best">1–0<');
    expect(recordRow).toContain('compare__cell">0–1<');
  });

  it('gives no record highlight when nobody has played', () => {
    const markup = render({ views: [] });
    const recordRow = markup.slice(markup.indexOf('>Record</th>'), markup.indexOf('>OPR total</th>'));

    expect(recordRow).toContain('—');
    expect(recordRow).not.toContain('compare__cell--best');
  });

  it('strikes a team off when the alliance board has drafted it', () => {
    const plain = render({ drafting: false, draftedTeams: [202] });
    expect(plain).not.toContain('compare__team--drafted');

    const drafted = render({ drafting: true, draftedTeams: [202] });
    expect(drafted).toContain('compare__team--drafted');
  });

  it('says why it is empty rather than drawing an empty table', () => {
    const markup = render({ teams: [], missing: 2 });

    expect(markup).toContain('Nothing to compare');
    expect(markup).toContain('None of the highlighted teams is at this event.');
    expect(markup).toContain('2 other highlighted teams are not in this event.');
    expect(markup).not.toContain('compare__table');
  });
});
