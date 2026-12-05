/** Shapes returned by https://api.ftcscout.org/graphql. Only the fields we request are declared. */

export interface RawStatGroup {
  autoPoints: number;
  dcPoints: number;
  totalPoints: number;
  totalPointsNp: number;
}

export interface RawScoreValues {
  autoPoints: number;
  dcPoints: number;
  totalPoints: number;
  totalPointsNp: number;
  /** The season's bonus-RP flags (`patternRp`, `pollinator1Rp`, …); only 2025 onward publishes them. */
  [flag: string]: unknown;
}

export interface RawScores extends Partial<RawScoreValues> {
  __typename: string;
  red?: RawScoreValues | null;
  blue?: RawScoreValues | null;
}

export interface RawMatchTeam {
  alliance: string;
  station: string;
  teamNumber: number;
  surrogate: boolean;
  noShow: boolean;
  dq: boolean;
  onField: boolean;
}

export interface RawMatch {
  id: number;
  matchNum: number;
  tournamentLevel: string;
  series: number;
  description: string;
  hasBeenPlayed: boolean;
  scheduledStartTime: string | null;
  actualStartTime: string | null;
  teams: RawMatchTeam[];
  scores: RawScores | null;
}

export interface RawTeamStats {
  rank: number;
  rp: number;
  qualMatchesPlayed: number;
  opr: RawStatGroup | null;
  dev: RawStatGroup | null;
  tot: RawStatGroup | null;
}

export interface RawEventParticipation {
  teamNumber: number;
  team: { number: number; name: string; schoolName: string };
  stats: RawTeamStats | null;
}

export interface RawEvent {
  code: string;
  name: string;
  start: string;
  end: string;
  timezone: string;
  hasMatches: boolean;
  address: string | null;
  website: string | null;
  liveStreamURL: string | null;
  type: string;
  fieldCount: number | null;
  /** FTC Scout's region code for the event, e.g. `USMI` — also the key `teamsSearch` takes. */
  regionCode: string | null;
  location: { venue: string | null; city: string; state: string; country: string };
  matches: RawMatch[];
  teams: RawEventParticipation[];
}

export interface RawEventSummary {
  code: string;
  name: string;
  start: string;
  end: string;
  type: string;
  hasMatches: boolean;
  regionCode?: string | null;
}

export interface RawTeamSeason {
  number: number;
  name: string;
  events: { event: RawEventSummary }[];
}

export interface RawTeamOprEvent {
  event: { code: string; name: string; start: string; end: string };
  stats: RawTeamStats | null;
}

export interface RawTeamOprHistory {
  number: number;
  events: RawTeamOprEvent[];
}

/** Every award FTC Scout has for one team in a season. */
export type RawTeamAwardType =
  | 'DeansListFinalist'
  | 'DeansListSemiFinalist'
  | 'DeansListWinner'
  | 'JudgesChoice'
  | 'DivisionFinalist'
  | 'DivisionWinner'
  | 'ConferenceFinalist'
  | 'Compass'
  | 'Promote'
  | 'Control'
  | 'Motivate'
  | 'Reach'
  | 'Sustain'
  | 'Design'
  | 'Innovate'
  | 'Connect'
  | 'Think'
  | 'TopRanked'
  | 'Inspire'
  | 'Winner'
  | 'Finalist';

export interface RawTeamAward {
  type: RawTeamAwardType;
  placement: number;
  divisionName: string | null;
  personName: string | null;
  event: { code: string; name: string; start: string };
}

export interface RawTeamAwards {
  number: number;
  awards: RawTeamAward[];
}
