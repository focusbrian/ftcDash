import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstEvent, firstEvents, firstSummary, firstChampionshipTeams, firstTeamAwards, firstTeamEvents, firstTeamSeason } from './first';

afterEach(() => vi.unstubAllGlobals());

const event = {
  code: 'USMIRHQ', name: 'Rochester Qualifier', dateStart: '2026-11-13T00:00:00',
  dateEnd: '2026-11-14T00:00:00', typeName: 'Qualifier', timezone: 'America/New_York',
  venue: 'Rochester High School', address: '1361 Walton Blvd', city: 'Rochester Hills',
  stateprov: 'MI', country: 'USA', website: null, liveStreamUrl: null, fieldCount: 2, regionCode: 'USMI',
};
const team = (teamNumber: number) => ({
  teamNumber, nameShort: `Team ${teamNumber}`, nameFull: null, schoolName: null,
});

describe('FIRST error reporting', () => {
  it('requests a team-filtered event list through the private endpoint', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: { teams: [{ teamNumber: 10136, nameShort: 'Frost RoboFalcons', nameFull: null, schoolName: null }], events: [event] },
      updatedAt: '2026-01-01T00:00:00Z', stale: false,
    })));
    vi.stubGlobal('fetch', fetcher);
    expect((await firstTeamEvents(2026, 10136)).data[0]?.code).toBe('USMIRHQ');
    const url = fetcher.mock.calls[0]![0] as URL;
    expect(url.searchParams.get('team')).toBe('10136');
    expect(url.searchParams.get('season')).toBe('2026');
    expect(url.searchParams.has('code')).toBe(false);
  });

  it('explains a known configuration or authentication failure without showing server details', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ reason: 'configuration', error: 'private detail' }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ reason: 'authentication' }), { status: 503 })));
    await expect(firstEvents(2026)).rejects.toThrow('Check the FIRST username and token configuration');
    await expect(firstEvents(2026)).rejects.toThrow('FIRST rejected access');
  });

  it('still reports an HTTP failure when the server does not return JSON', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('unavailable', { status: 503 })));
    await expect(firstEvents(2026)).rejects.toThrow('FIRST fallback returned HTTP 503.');
  });
});

describe('FIRST team lookup', () => {
  const entry = {
    teamNumber: 10136, nameShort: 'Frost RoboFalcons',
    nameFull: 'Frost Middle School & RoboFalcons', schoolName: 'Frost Middle School',
  };
  const respond = (data: unknown) => {
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data, updatedAt: '2026-01-01T00:00:00Z', stale: false,
    })));
    vi.stubGlobal('fetch', fetcher);
    return fetcher;
  };

  it('answers with the team record and its events from one request', async () => {
    const fetcher = respond({ teams: [entry], events: [event] });
    const result = await firstTeamSeason(2026, 10136);
    expect(result.data.team).toEqual({
      number: 10136, name: 'Frost RoboFalcons', schoolName: 'Frost Middle School',
    });
    expect(result.data.events.map((item) => item.code)).toEqual(['USMIRHQ']);
    const url = fetcher.mock.calls[0]![0] as URL;
    expect(url.searchParams.get('team')).toBe('10136');
    expect(url.searchParams.get('season')).toBe('2026');
    expect(url.searchParams.has('code')).toBe(false);
  });

  it('falls back to the long name when FIRST has no short one', async () => {
    respond({ teams: [{ ...entry, nameShort: null }], events: [] });
    const result = await firstTeamSeason(2026, 10136);
    expect(result.data.team?.name).toBe('Frost Middle School & RoboFalcons');
  });

  it('reports a team FIRST does not list that season', async () => {
    respond({ teams: [], events: [] });
    expect((await firstTeamSeason(2026, 10136)).data.team).toBeNull();
  });

  it('rejects a response that is missing the team or event list', async () => {
    respond({ events: [] });
    await expect(firstTeamSeason(2026, 10136)).rejects.toThrow('invalid team response');
  });

  it('reads a team season of awards through the awards parameter', async () => {
    const awards = [{
      awardId: 11, name: 'Inspire Award', eventCode: 'USMIRHQ',
      eventName: 'Rochester Qualifier', eventStart: '2026-11-13', person: null,
    }];
    const fetcher = respond({ awards });
    expect((await firstTeamAwards(2026, 10136)).data).toEqual(awards);
    const url = fetcher.mock.calls[0]![0] as URL;
    expect(url.searchParams.get('awards')).toBe('10136');
    expect(url.searchParams.has('team')).toBe(false);
    expect(url.searchParams.has('code')).toBe(false);
  });

  it('rejects an awards response without an award list', async () => {
    respond({ teams: [] });
    await expect(firstTeamAwards(2026, 10136)).rejects.toThrow('invalid award list');
  });

  it('reads the region championship team list for an event', async () => {
    const championships = [{ code: 'USMINWCMP', name: 'Michigan - FiM Championship NW', start: '2026-12-10' }];
    const fetcher = respond({ championships, championshipTeams: [7045, 10136] });
    const result = await firstChampionshipTeams(2026, 'USMIRHQ');
    expect(result.data).toEqual({ championships, teams: [7045, 10136] });
    const url = fetcher.mock.calls[0]![0] as URL;
    expect(url.searchParams.get('championship')).toBe('USMIRHQ');
    expect(url.searchParams.has('code')).toBe(false);
  });

  it('rejects a championship response without a number list', async () => {
    respond({ championships: [] });
    await expect(firstChampionshipTeams(2026, 'USMIRHQ')).rejects.toThrow('invalid championship team list');
  });
});
const participant = (teamNumber: number, station: string) => ({
  teamNumber, station, teamName: null, surrogate: false, noShow: false, dq: false, onField: true,
});
const match = {
  description: 'Qualification 1', tournamentLevel: 'QUALIFICATION', series: 0, matchNumber: 1,
  startTime: '2026-11-14T11:00:00', actualStartTime: '2026-11-14T11:01:00',
  postResultTime: '2026-11-14T11:05:00', scoreRedFinal: 99, scoreBlueFinal: 43,
  scoreRedAuto: 36, scoreBlueAuto: 5, scoreRedFoul: 5, scoreBlueFoul: 0,
  teams: [participant(1, 'Red1'), participant(2, 'Red2'), participant(3, 'Blue1'), participant(4, 'Blue2')],
};
const data = {
  event, teams: [1, 2, 3, 4].map(team), rankings: [{ teamNumber: 1, rank: 1, sortOrder1: 4.8, matchesPlayed: 1 }],
  qualification: [match], playoff: [], qualificationScores: [], playoffScores: [],
};

describe('FIRST conversion', () => {
  it('maps event metadata, ranking, awarded penalties and estimated OPR', () => {
    expect(firstSummary(event)).toMatchObject({ code: 'USMIRHQ', start: '2026-11-13', hasMatches: null });
    const result = firstEvent(data, 2026);
    expect(result.teams.get(1)).toMatchObject({ rank: 1, rp: 4.8, hasOpr: true });
    expect(result.teams.get(1)!.oprAuto).toBeCloseTo(18);
    expect(result.teams.get(1)!.oprTeleop).toBeCloseTo(31.5);
    expect(result.matches[0]?.sides.map((side) => side.scores)).toEqual([
      { total: 99, auto: 36, teleop: 63, penalties: 0 },
      { total: 43, auto: 5, teleop: 33, penalties: 5 },
    ]);
  });

  it('keeps scheduled matches unscored and does not invent an OPR', () => {
    const result = firstEvent({ ...data, qualification: [{ ...match, postResultTime: null }] }, 2026);
    expect(result.matches[0]?.sides.map((side) => side.scores)).toEqual([null, null]);
    expect(result.teams.get(1)?.hasOpr).toBe(false);
  });

  it('uses details for a disqualified alliance whose final score was zero and excludes it from OPR', () => {
    const dqMatch = {
      ...match, scoreBlueFinal: 0, scoreBlueAuto: 36, scoreRedFoul: 0,
      teams: match.teams.map((entry) => entry.teamNumber === 3 ? { ...entry, dq: true } : entry),
    };
    const result = firstEvent({ ...data, qualification: [dqMatch], qualificationScores: [
      { matchSeries: 0, matchNumber: 1, alliances: [{ alliance: 'Blue', autoPoints: 36, teleopPoints: 58 }] },
    ] }, 2026);
    expect(result.matches[0]?.sides[1]?.scores).toEqual({ total: 0, auto: 36, teleop: 58, penalties: 0 });
    expect(result.teams.get(3)?.hasOpr).toBe(false);
  });

  it('rejects unsupported scores or duplicate match identities', () => {
    expect(() => firstEvent({ ...data, qualification: [{ ...match, scoreBlueFinal: 0 }] }, 2026))
      .toThrow('unsupported disqualified');
    expect(() => firstEvent({ ...data, qualification: [match, match] }, 2026))
      .toThrow('conflicting match identifiers');
  });
});
