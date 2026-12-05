import type { RawTeamAward, RawTeamAwardType } from '../api/raw';

export interface TeamAward {
  /** FTC Scout's typed award; absent when the provider publishes a plain name instead. */
  type?: RawTeamAwardType;
  /** The name as the source published it, used when there is no type. */
  label?: string;
  /** Ordinal within the award, 0 when the source does not say. */
  placement: number;
  divisionName: string | null;
  personName: string | null;
  eventCode: string;
  eventName: string;
  eventStart: string;
}

const LABELS: Record<RawTeamAwardType, string> = {
  DeansListFinalist: "Dean's List Finalist",
  DeansListSemiFinalist: "Dean's List Semi-Finalist",
  DeansListWinner: "Dean's List Winner",
  JudgesChoice: "Judges' Choice Award",
  DivisionFinalist: 'Division Finalist',
  DivisionWinner: 'Division Winner',
  ConferenceFinalist: 'Conference Finalist',
  Compass: 'Compass Award',
  Promote: 'Promote Award',
  Control: 'Control Award',
  Motivate: 'Motivate Award',
  Reach: 'Reach Award',
  Sustain: 'Sustain Award',
  Design: 'Design Award',
  Innovate: 'Innovate Award',
  Connect: 'Connect Award',
  Think: 'Think Award',
  TopRanked: 'Top Ranked',
  Inspire: 'Inspire Award',
  Winner: 'Winning Alliance',
  Finalist: 'Finalist Alliance',
};

/** Awards that exist only as a single honour, so an ordinal after them would read as noise. */
const UNPLACED = new Set<RawTeamAwardType>([
  'Winner',
  'Finalist',
  'DivisionWinner',
  'DivisionFinalist',
  'ConferenceFinalist',
]);

export function awardLabel(award: TeamAward): string {
  if (award.type) return LABELS[award.type] ?? award.type;
  return award.label?.trim() || 'Award';
}

/** "1st", "2nd", "3rd", … for judged awards; empty for the unique alliance honours. */
export function placementLabel(award: TeamAward): string {
  if (!award.type || UNPLACED.has(award.type)) return '';
  const { placement } = award;
  if (!Number.isInteger(placement) || placement < 1) return '';
  const suffix =
    placement % 100 >= 11 && placement % 100 <= 13
      ? 'th'
      : placement % 10 === 1
        ? 'st'
        : placement % 10 === 2
          ? 'nd'
          : placement % 10 === 3
            ? 'rd'
            : 'th';
  return `${placement}${suffix}`;
}

/** Most recent event first, then the higher honour. */
export function sortAwards(awards: readonly TeamAward[]): TeamAward[] {
  return [...awards].sort(
    (a, b) =>
      b.eventStart.localeCompare(a.eventStart) ||
      a.placement - b.placement ||
      a.eventCode.localeCompare(b.eventCode) ||
      awardLabel(a).localeCompare(awardLabel(b)),
  );
}

export function normalizeAward(raw: RawTeamAward): TeamAward {
  return {
    type: raw.type,
    placement: raw.placement,
    divisionName: raw.divisionName,
    personName: raw.personName,
    eventCode: raw.event.code,
    eventName: raw.event.name,
    eventStart: raw.event.start,
  };
}

/**
 * A FIRST or Orange Alliance assignment, which arrives as a name rather than a typed award. The
 * name is kept verbatim: "Inspire Award Finalist" already says the placing, so no ordinal is inferred.
 */
export function namedAward(raw: {
  name: string | null;
  person: string | null;
  eventCode: string;
  eventName: string;
  eventStart: string;
}): TeamAward {
  return {
    label: raw.name ?? undefined,
    placement: 0,
    divisionName: null,
    personName: raw.person,
    eventCode: raw.eventCode,
    eventName: raw.eventName,
    eventStart: raw.eventStart,
  };
}
