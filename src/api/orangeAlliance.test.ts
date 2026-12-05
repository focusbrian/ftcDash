import { describe, expect, it } from 'vitest';
import { toaEvent, toaSummary } from './orangeAlliance';

const event = {
  event_key: '2627-FIM-RHQ', first_event_code: 'USMIRHQ', event_name: 'Rochester Qualifier',
  start_date: '2026-11-13T00:00:00.000Z', end_date: '2026-11-14T00:00:00.000Z',
  event_type_key: 'QUAL', city: 'Rochester Hills', state_prov: 'MI', country: 'USA',
  venue: 'Rochester High School', website: null, time_zone: 'America/New_York', match_count: 0,
};
const team = { team_number: 10136, team_name_short: 'RoboFalcons', team_name_long: 'School' };
const match = {
  match_key: '2627-FIM-RHQ-Q001-1', match_name: 'Quals 1', tournament_level: 1, play_number: 1,
  scheduled_time: '2026-11-14T16:00:00Z', match_start_time: '2026-11-14T16:00:31Z',
  post_result_time: '2026-11-14T16:05:01Z', red_score: 99, blue_score: 43,
  red_auto_score: 36, blue_auto_score: 5, red_tele_score: 63, blue_tele_score: 33,
  red_end_score: -1, blue_end_score: -1, red_penalty: 0, blue_penalty: 5,
  participants: [
    { team_key: '10136', station: 11, station_status: 1, ref_status: 0 },
    { team_key: '7045', station: 21, station_status: 1, ref_status: 0 },
  ],
};

describe('Orange Alliance conversion', () => {
  it('uses the FIRST event code and date-only values', () => {
    expect(toaSummary(event)).toMatchObject({
      code: 'USMIRHQ', start: '2026-11-13', end: '2026-11-14', type: 'Qualifier', hasMatches: null,
    });
  });

  it('maps event teams, rankings and scores without fabricating OPR splits', () => {
    const data = toaEvent({
      event, teams: [{ team_number: 10136, team }], matches: [match],
      rankings: [{ team_key: '10136', rank: 2, ranking_points: 4.8, played: 5 }],
    }, 2026);
    expect(data.teams.get(10136)).toMatchObject({ rank: 2, rp: 4.8, hasOpr: false });
    expect(data.matches[0]).toMatchObject({
      played: true, matchNum: 1, level: 'Quals',
      sides: [
        { alliance: 'Red', entries: [{ teamNumber: 10136 }], scores: { auto: 36, teleop: 63, total: 99, penalties: 0 } },
        { alliance: 'Blue', entries: [{ teamNumber: 7045 }], scores: { auto: 5, teleop: 33, total: 43, penalties: 5 } },
      ],
    });
  });

  it('does not present an unscored match as final or invent unknown participant statuses', () => {
    const data = { event, teams: [{ team_number: 10136, team }], rankings: [], matches: [
      { ...match, post_result_time: null, red_score: -1, blue_score: -1 },
    ] };
    expect(toaEvent(data, 2026).matches[0]?.sides.map((side) => side.scores)).toEqual([null, null]);
    data.matches[0]!.participants = [{ ...match.participants[0]!, station_status: 99 }];
    expect(() => toaEvent(data, 2026)).toThrow('unsupported match participant');
  });

  it('preserves surrogate, sit-out and referee statuses', () => {
    const data = toaEvent({
      event, teams: [], rankings: [], matches: [{
        ...match, participants: [
          { team_key: '1', station: 11, station_status: 0, ref_status: 0 },
          { team_key: '2', station: 12, station_status: 2, ref_status: 0 },
          { team_key: '3', station: 21, station_status: 1, ref_status: 1 },
          { team_key: '4', station: 22, station_status: 1, ref_status: 3 },
        ],
      }],
    }, 2026);
    expect(data.matches[0]?.sides[0]?.entries).toMatchObject([
      { surrogate: true }, { onField: false },
    ]);
    expect(data.matches[0]?.sides[1]?.entries).toMatchObject([{ noShow: true }, { dq: true }]);
  });
});
