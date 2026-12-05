import { afterEach, describe, expect, it, vi } from 'vitest';
import { toaEvent, toaSummary, toaTeamEvents } from './orangeAlliance';

afterEach(() => vi.unstubAllGlobals());

const event = {
  event_key: '2627-FIM-RHQ', first_event_code: 'USMIRHQ', event_name: 'Rochester Qualifier',
  start_date: '2026-11-13T00:00:00.000Z', end_date: '2026-11-14T00:00:00.000Z',
  event_type_key: 'QUAL', region_key: 'FIM', city: 'Rochester Hills', state_prov: 'MI', country: 'USA',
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
  it('requests a team-filtered event list through the private endpoint', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: { events: [event] }, updatedAt: '2026-01-01T00:00:00Z', stale: false,
    })));
    vi.stubGlobal('fetch', fetcher);
    expect((await toaTeamEvents(2026, 10136)).data[0]?.code).toBe('USMIRHQ');
    const url = fetcher.mock.calls[0]![0] as URL;
    expect(url.searchParams.get('team')).toBe('10136');
    expect(url.searchParams.get('season')).toBe('2026');
    expect(url.searchParams.has('code')).toBe(false);
  });

  it('uses the FIRST event code and date-only values', () => {
    expect(toaSummary(event)).toMatchObject({
      code: 'USMIRHQ', start: '2026-11-13', end: '2026-11-14', type: 'Qualifier', hasMatches: null,
    });
  });

  it('maps event teams and computes OPR splits from played alliance scores', () => {
    const data = toaEvent({
      event, teams: [{ team_number: 10136, team }], matches: [match],
      rankings: [{ team_key: '10136', rank: 2, ranking_points: 4.8, played: 5 }],
    }, 2026);
    expect(data.teams.get(10136)).toMatchObject({ rank: 2, rp: 4.8, hasOpr: true });
    expect(data.teams.get(10136)!.oprAuto).toBeCloseTo(36);
    expect(data.teams.get(10136)!.oprTeleop).toBeCloseTo(63);
    expect(data.matches[0]).toMatchObject({
      played: true, matchNum: 1, level: 'Quals',
      sides: [
        { alliance: 'Red', entries: [{ teamNumber: 10136, name: 'RoboFalcons' }], scores: { auto: 36, teleop: 63, total: 99, penalties: 0 } },
        { alliance: 'Blue', entries: [{ teamNumber: 7045 }], scores: { auto: 5, teleop: 33, total: 43, penalties: 5 } },
      ],
    });
  });

  it('names every match participant from the event team list', () => {
    const data = toaEvent({
      event,
      teams: [{ team_number: 7045, team: { team_number: 7045, team_name_short: 'BLOWNFUSES', team_name_long: '' } }],
      rankings: [], matches: [match],
    }, 2026);
    expect(data.matches[0]?.sides.flatMap((side) => side.entries).map((entry) => entry.name))
      .toEqual(['', 'BLOWNFUSES']);
  });

  it('does not present an unscored match as final or invent unknown participant statuses', () => {
    const data = { event, teams: [{ team_number: 10136, team }], rankings: [], matches: [
      { ...match, post_result_time: null, red_score: -1, blue_score: -1 },
    ] };
    const eventData = toaEvent(data, 2026);
    expect(eventData.matches[0]?.sides.map((side) => side.scores)).toEqual([null, null]);
    expect(eventData.teams.get(10136)?.hasOpr).toBe(false);
    data.matches[0]!.participants = [{ ...match.participants[0]!, station_status: 99 }];
    expect(() => toaEvent(data, 2026)).toThrow('unsupported match participant');
  });

  it('does not compute OPR from a disqualified alliance with inconsistent scores', () => {
    const data = toaEvent({
      event, teams: [{ team_number: 10136, team }], rankings: [],
      matches: [{ ...match, red_score: 0 }],
    }, 2026);
    expect(data.teams.get(10136)?.hasOpr).toBe(false);
  });

  it('derives the split when an older event publishes -1 for teleop', () => {
    const legacy = { ...match, red_tele_score: -1, blue_tele_score: -1 };
    const data = toaEvent({ event, teams: [{ team_number: 10136, team }], rankings: [], matches: [legacy] }, 2026);
    expect(data.matches[0]?.sides.map((side) => side.scores)).toEqual([
      { total: 99, auto: 36, teleop: 63, penalties: 0, bonusRp: null, bonusRpNames: [] },
      { total: 43, auto: 5, teleop: 33, penalties: 5, bonusRp: null, bonusRpNames: [] },
    ]);
    expect(data.teams.get(10136)?.hasOpr).toBe(true);
    expect(data.teams.get(10136)!.oprAuto).toBeCloseTo(36);
    expect(data.teams.get(10136)!.oprTeleop).toBeCloseTo(63);
  });

  it('keeps a played match without a posted breakdown instead of failing the event', () => {
    const partial = { ...match, red_score: null, red_auto_score: null };
    const data = toaEvent({ event, teams: [{ team_number: 10136, team }], rankings: [], matches: [partial] }, 2026);
    expect(data.matches[0]?.played).toBe(true);
    expect(data.matches[0]?.sides.map((side) => side.scores)).toEqual([null, { total: 43, auto: 5, teleop: 33, penalties: 5, bonusRp: null, bonusRpNames: [] }]);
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

  it('reads the season bonus ranking points from the match details payload', () => {
    const data = toaEvent({
      event, teams: [{ team_number: 10136, team }], rankings: [], matches: [match],
      details: [{
        match_key: match.match_key,
        red: { swarmRP: true, pollinator1RP: false, pollinator2RP: false },
        blue: { swarmRP: true, pollinator1RP: true, pollinator2RP: false },
      }],
    }, 2026);
    expect(data.matches[0]?.sides.map((side) => side.scores?.bonusRp)).toEqual([1, 2]);
    expect(data.matches[0]?.sides[1]?.scores?.bonusRpNames).toEqual(['swarm', 'pollinator 1']);
  });

  it('leaves the bonus unknown when the details payload has none', () => {
    const data = toaEvent({
      event, teams: [{ team_number: 10136, team }], rankings: [], matches: [match],
    }, 2026);
    expect(data.matches[0]?.sides[0]?.scores).toMatchObject({ bonusRp: null, bonusRpNames: [] });
  });
});
