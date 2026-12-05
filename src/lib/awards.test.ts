import { describe, expect, it } from 'vitest';
import { awardLabel, namedAward, normalizeAward, placementLabel, sortAwards, type TeamAward } from './awards';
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
