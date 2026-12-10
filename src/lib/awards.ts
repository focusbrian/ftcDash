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

/**
 * Where an honour sits: the win, a placing that is not the win, or an honour that has no placing at
 * all (a Dean's List nod, a judges' award). A pick list needs the first two told apart.
 */
export type AwardStanding = 'first' | 'runnerUp' | 'unplaced';

/** Alliance honours that are a win of their own, whatever the ordinal says. */
const OUTRIGHT_WIN = new Set<RawTeamAwardType>(['Winner', 'DivisionWinner', 'DeansListWinner']);

/** Alliance honours that are by definition the losing side of a final. */
const RUNNER_UP = new Set<RawTeamAwardType>(['Finalist', 'DivisionFinalist', 'ConferenceFinalist']);

export function awardStanding(award: TeamAward): AwardStanding {
  if (!award.type) return 'unplaced';
  if (OUTRIGHT_WIN.has(award.type)) return 'first';
  if (RUNNER_UP.has(award.type)) return 'runnerUp';
  if (!Number.isInteger(award.placement) || award.placement < 1) return 'unplaced';
  return award.placement === 1 ? 'first' : 'runnerUp';
}

/** The badge an award row carries: "1st place", "2nd place", "Runner-up", or nothing to say. */
export function standingLabel(award: TeamAward): string {
  const place = placementLabel(award);
  if (place) return `${place} place`;
  const standing = awardStanding(award);
  if (standing === 'first') return '1st place';
  if (standing === 'runnerUp') return 'Runner-up';
  return '';
}

/** The colour of the place, the way a medal is coloured: gold, silver, bronze. */
export type AwardMedal = 'gold' | 'silver' | 'bronze';

export function awardMedal(award: TeamAward): AwardMedal | null {
  const standing = awardStanding(award);
  if (standing === 'first') return 'gold';
  if (standing === 'unplaced') return null;
  // A runner-up with no ordinal (a finalist alliance) is the silver; 4th and below keep the plain
  // badge rather than borrowing a medal they did not win.
  const { placement } = award;
  if (Number.isInteger(placement) && placement >= 4) return null;
  if (placement === 3) return 'bronze';
  return 'silver';
}

/**
 * The words that name an award, reduced so the two sources compare equal: FIRST publishes
 * "Winning Alliance" / "Innovate Award sponsored by RTX", FTC Scout types the same awards `Winner` /
 * `Innovate`, and the list must not show each award twice.
 */
function awardKindText(label: string): string {
  const text = label
    .toLowerCase()
    .split(/sponsored by/i)[0]
    ?.replace(/[^a-z0-9]+/g, '');
  return (
    (text ?? '')
      .replace(/award$/, '')
      .replace(/alliance$/, '')
      .replace(/^winning$/, 'winner') || 'award'
  );
}

const awardKey = (award: TeamAward): string => `${award.eventCode}:${awardKindText(awardLabel(award))}`;

/**
 * FIRST lists every award a team won but never says the placing; FTC Scout carries the placing. Keep
 * FTC Scout's copy — so a 2nd-place Inspire is not shown as a plain "Inspire Award" — and add any
 * award only FIRST knows about, unplaced rather than wrong.
 */
export function mergeAwards(preferred: readonly TeamAward[], extra: readonly TeamAward[]): TeamAward[] {
  const byKey = new Map<string, TeamAward>();
  for (const award of preferred) byKey.set(awardKey(award), award);
  for (const award of extra) {
    const key = awardKey(award);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, award);
    } else if (!existing.personName && award.personName) {
      // FIRST knows whose name a Dean's List nod carries even when the rest comes from elsewhere.
      byKey.set(key, { ...existing, personName: award.personName });
    }
  }
  return sortAwards([...byKey.values()]);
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
