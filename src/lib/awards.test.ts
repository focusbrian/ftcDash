import { describe, expect, it } from 'vitest';
import { awardLabel, awardMedal, awardStanding, mergeAwards, namedAward, normalizeAward, placementLabel, sortAwards, standingLabel, type TeamAward } from './awards';
import type { RawTeamAward } from '../api/raw';

function award(overrides: Partial<TeamAward> = {}): TeamAward {
  return {
    type: 'Inspire',
    placement: 1,
    divisionName: null,
    personName: null,
    eventCode: 'AUBRQ2',
    eventName: 'Austin Qualifier 2',
    eventStart: '2026-01-10T00:00:00.000Z',
    ...overrides,
  };
}

describe('awardLabel', () => {
  it('spells out the judged awards and the alliance honours', () => {
    expect(awardLabel(award({ type: 'Inspire' }))).toBe('Inspire Award');
    expect(awardLabel(award({ type: 'Think' }))).toBe('Think Award');
    expect(awardLabel(award({ type: 'Winner' }))).toBe('Winning Alliance');
    expect(awardLabel(award({ type: 'DeansListFinalist' }))).toBe("Dean's List Finalist");
  });

  it('keeps a name a provider publishes verbatim', () => {
    expect(awardLabel(namedAward({
      name: 'Inspire Award Finalist', person: null,
      eventCode: 'USMIRHQ', eventName: 'Rochester Qualifier', eventStart: '2026-11-14',
    }))).toBe('Inspire Award Finalist');
    expect(awardLabel(award({ type: undefined, label: '   ' }))).toBe('Award');
  });
});

describe('placementLabel', () => {
  it('ordinalises judged awards', () => {
    expect(placementLabel(award({ type: 'Inspire', placement: 1 }))).toBe('1st');
    expect(placementLabel(award({ type: 'Think', placement: 2 }))).toBe('2nd');
    expect(placementLabel(award({ type: 'Connect', placement: 3 }))).toBe('3rd');
    expect(placementLabel(award({ type: 'Motivate', placement: 11 }))).toBe('11th');
    expect(placementLabel(award({ type: 'Motivate', placement: 22 }))).toBe('22nd');
  });

  it('leaves the unique honours unnumbered', () => {
    expect(placementLabel(award({ type: 'Winner', placement: 1 }))).toBe('');
    expect(placementLabel(award({ type: 'DivisionFinalist', placement: 2 }))).toBe('');
  });

  it('ignores a missing placement, and a name that already says the placing', () => {
    expect(placementLabel(award({ type: 'Inspire', placement: 0 }))).toBe('');
    expect(placementLabel(award({ type: 'Inspire', placement: Number.NaN }))).toBe('');
    // A named award carries no type, so no ordinal is invented for it.
    expect(placementLabel(namedAward({
      name: 'Inspire Award Finalist', person: null,
      eventCode: 'USMIRHQ', eventName: 'Rochester Qualifier', eventStart: '2026-11-14',
    }))).toBe('');
  });
});

describe('awardStanding', () => {
  it('counts an ordinal of one, and the alliance wins, as the win', () => {
    expect(awardStanding(award({ type: 'Inspire', placement: 1 }))).toBe('first');
    expect(awardStanding(award({ type: 'Winner', placement: 1 }))).toBe('first');
    expect(awardStanding(award({ type: 'DivisionWinner', placement: 0 }))).toBe('first');
    expect(awardStanding(award({ type: 'DeansListWinner', placement: 0 }))).toBe('first');
  });

  it('calls a lower placing, and a finalist, a runner-up', () => {
    expect(awardStanding(award({ type: 'Inspire', placement: 2 }))).toBe('runnerUp');
    expect(awardStanding(award({ type: 'Think', placement: 3 }))).toBe('runnerUp');
    expect(awardStanding(award({ type: 'Finalist', placement: 0 }))).toBe('runnerUp');
    expect(awardStanding(award({ type: 'DivisionFinalist', placement: 0 }))).toBe('runnerUp');
    expect(awardStanding(award({ type: 'ConferenceFinalist', placement: 0 }))).toBe('runnerUp');
  });

  it('leaves the honours that carry no placing alone', () => {
    expect(awardStanding(award({ type: 'JudgesChoice', placement: 0 }))).toBe('unplaced');
    expect(awardStanding(award({ type: 'DeansListFinalist', placement: 0 }))).toBe('unplaced');
    expect(awardStanding(award({ type: 'Inspire', placement: Number.NaN }))).toBe('unplaced');
    expect(
      awardStanding(
        namedAward({
          name: 'Inspire Award Finalist',
          person: null,
          eventCode: 'USMIRHQ',
          eventName: 'Rochester Qualifier',
          eventStart: '2026-11-14',
        }),
      ),
    ).toBe('unplaced');
  });
});

describe('standingLabel', () => {
  it('says the placing as a badge', () => {
    expect(standingLabel(award({ type: 'Inspire', placement: 1 }))).toBe('1st place');
    expect(standingLabel(award({ type: 'Inspire', placement: 2 }))).toBe('2nd place');
    expect(standingLabel(award({ type: 'Think', placement: 3 }))).toBe('3rd place');
    // The unique honours have no ordinal but are still wins.
    expect(standingLabel(award({ type: 'Winner', placement: 1 }))).toBe('1st place');
    expect(standingLabel(award({ type: 'Finalist', placement: 0 }))).toBe('Runner-up');
  });

  it('says nothing about an honour that has no placing', () => {
    expect(standingLabel(award({ type: 'JudgesChoice', placement: 0 }))).toBe('');
  });
});

describe('mergeAwards', () => {
  const named = (name: string, eventCode = 'USMISOQ', eventStart = '2026-11-06') =>
    namedAward({ name, person: null, eventCode, eventName: eventCode, eventStart });

  it('keeps the placed copy of an award FIRST only names', () => {
    // FIRST says "Inspire Award"; FTC Scout says it was the 2nd. The list must keep the placing.
    const merged = mergeAwards(
      [award({ type: 'Inspire', placement: 2, eventCode: 'USMIRHQ' })],
      [named('Inspire Award', 'USMIRHQ')],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]!.placement).toBe(2);
    expect(awardStanding(merged[0]!)).toBe('runnerUp');
  });

  it("treats the two sources' names as the same award", () => {
    const merged = mergeAwards(
      [
        award({ type: 'Winner', placement: 1, eventCode: 'USMISOQ' }),
        award({ type: 'Finalist', placement: 0, eventCode: 'USMISOQ' }),
        award({ type: 'Innovate', placement: 0, eventCode: 'USMICMP' }),
        award({ type: 'DeansListWinner', placement: 0, eventCode: 'USMICMP' }),
      ],
      [
        named('Winning Alliance', 'USMISOQ'),
        named('Finalist Alliance', 'USMISOQ'),
        named('Innovate Award sponsored by RTX', 'USMICMP'),
        named("Dean's List Winner", 'USMICMP'),
      ],
    );
    expect(merged).toHaveLength(4);
  });

  it('adds an award only FIRST knows about, without inventing a placing', () => {
    const merged = mergeAwards(
      [award({ type: 'Inspire', placement: 1, eventCode: 'USMIRHQ' })],
      [named('Inspire Award', 'USMIRHQ'), named('Judges Award', 'USMISAS', '2026-10-02')],
    );
    expect(merged).toHaveLength(2);
    const judges = merged.find((entry) => entry.label === 'Judges Award');
    expect(judges).toBeDefined();
    expect(awardStanding(judges!)).toBe('unplaced');
    expect(standingLabel(judges!)).toBe('');
  });

  it("borrows the person a Dean's List nod carries when only FIRST has it", () => {
    const merged = mergeAwards(
      [award({ type: 'DeansListFinalist', placement: 0, eventCode: 'USMIRHQ' })],
      [
        namedAward({
          name: "Dean's List Finalist",
          person: 'Ada L.',
          eventCode: 'USMIRHQ',
          eventName: 'Rochester Qualifier',
          eventStart: '2026-11-13',
        }),
      ],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]!.personName).toBe('Ada L.');
  });
});

describe('awardMedal', () => {
  it('colours the place like a medal', () => {
    expect(awardMedal(award({ type: 'Inspire', placement: 1 }))).toBe('gold');
    expect(awardMedal(award({ type: 'Inspire', placement: 2 }))).toBe('silver');
    expect(awardMedal(award({ type: 'Inspire', placement: 3 }))).toBe('bronze');
    // An alliance honour has no ordinal but is still the win, or still the runner-up's silver.
    expect(awardMedal(award({ type: 'Winner', placement: 1 }))).toBe('gold');
    expect(awardMedal(award({ type: 'Finalist', placement: 0 }))).toBe('silver');
  });

  it('hands out no medal below third, or where there is no placing', () => {
    expect(awardMedal(award({ type: 'Inspire', placement: 4 }))).toBeNull();
    expect(awardMedal(award({ type: 'JudgesChoice', placement: 0 }))).toBeNull();
    expect(
      awardMedal(
        namedAward({
          name: 'Judges Award',
          person: null,
          eventCode: 'USMISAS',
          eventName: 'Saline Preview Event',
          eventStart: '2026-10-02',
        }),
      ),
    ).toBeNull();
  });
});

describe('sortAwards', () => {
  it('puts the most recent event first, then the higher honour', () => {
    const sorted = sortAwards([
      award({ eventCode: 'OLD', eventStart: '2025-12-01T00:00:00.000Z', type: 'Think' }),
      award({ eventCode: 'NEW', eventStart: '2026-02-01T00:00:00.000Z', type: 'Think', placement: 2 }),
      award({ eventCode: 'NEW', eventStart: '2026-02-01T00:00:00.000Z', type: 'Inspire', placement: 1 }),
    ]);
    expect(sorted.map((entry) => `${entry.eventCode}:${entry.type}`)).toEqual([
      'NEW:Inspire',
      'NEW:Think',
      'OLD:Think',
    ]);
  });

  it('sorts named awards by their label when the event dates tie', () => {
    const sorted = sortAwards([
      namedAward({ name: 'Think Award Winner', person: null, eventCode: 'A', eventName: 'A', eventStart: '2026-01-10' }),
      namedAward({ name: 'Inspire Award Winner', person: null, eventCode: 'A', eventName: 'A', eventStart: '2026-01-10' }),
    ]);
    expect(sorted.map(awardLabel)).toEqual(['Inspire Award Winner', 'Think Award Winner']);
  });
});

describe('normalizeAward', () => {
  it('flattens the event off the GraphQL shape', () => {
    const raw: RawTeamAward = {
      type: 'Inspire',
      placement: 1,
      divisionName: null,
      personName: null,
      event: { code: 'AUBRQ2', name: 'Austin Qualifier 2', start: '2026-01-10T00:00:00.000Z' },
    };
    expect(normalizeAward(raw)).toEqual({
      type: 'Inspire',
      placement: 1,
      divisionName: null,
      personName: null,
      eventCode: 'AUBRQ2',
      eventName: 'Austin Qualifier 2',
      eventStart: '2026-01-10T00:00:00.000Z',
    });
  });
});
