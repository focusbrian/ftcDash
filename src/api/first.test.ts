import { describe, expect, it } from 'vitest';
import { firstEvent, firstSummary } from './first';

const event = {
  code: 'USMIRHQ', name: 'Rochester Qualifier', dateStart: '2026-11-13T00:00:00',
  dateEnd: '2026-11-14T00:00:00', typeName: 'Qualifier', timezone: 'America/New_York',
  venue: 'Rochester High School', address: '1361 Walton Blvd', city: 'Rochester Hills',
  stateprov: 'MI', country: 'USA', website: null, liveStreamUrl: null, fieldCount: 2, regionCode: 'USMI',
};
const team = (teamNumber: number) => ({
  teamNumber, nameShort: `Team ${teamNumber}`, nameFull: null, schoolName: null,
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
