export type Alliance = 'Red' | 'Blue' | 'Solo';

export type Station = 'One' | 'Two' | 'NotOnField' | 'Solo';

export type TournamentLevel = 'Quals' | 'Semis' | 'Finals' | 'DoubleElim';

/** Per-team, per-event strength derived from published or calculated OPR. */
export interface TeamStrength {
  teamNumber: number;
  name: string;
  schoolName: string;
  rank: number | null;
  rp: number | null;
  matchesPlayed: number;
  oprAuto: number;
  oprTeleop: number;
  /** Standard deviation of match totals, used for forecast confidence. */
  sigma: number;
  hasOpr: boolean;
  /**
   * True when this OPR is from an earlier event because the selected event has none yet.
   */
  oprFromSeason?: boolean;
  oprSourceEvent?: string;
}

export interface MatchTeamEntry {
  teamNumber: number;
  name: string;
  alliance: Alliance;
  station: Station;
  surrogate: boolean;
  noShow: boolean;
  dq: boolean;
  onField: boolean;
}

/** Recorded score for one alliance. `teleop` is driver-controlled (DC) play. */
export interface RealScores {
  auto: number;
  teleop: number;
  penalties: number;
  total: number;
  /**
   * Bonus ranking points this alliance earned from the season's thresholds. Null when the data
   * source does not publish them, which is every source except FTC Scout from 2025 on.
   */
  bonusRp?: number | null;
  /** Names of the bonuses that were earned, when the source publishes them (`swarm`, `pattern`, …). */
  bonusRpNames?: string[];
}

export interface MatchSide {
  alliance: Alliance;
  entries: MatchTeamEntry[];
  scores: RealScores | null;
}

export interface Match {
  id: number;
  matchNum: number;
  level: TournamentLevel;
  series: number;
  description: string;
  played: boolean;
  scheduledStartTime: string | null;
  actualStartTime: string | null;
  sides: MatchSide[];
}

export interface EventLocation {
  venue: string | null;
  city: string;
  state: string;
  country: string;
}

export interface EventData {
  season: number;
  code: string;
  name: string;
  start: string;
  end: string;
  timezone: string;
  /** Street address as published by FIRST, when there is one. */
  address: string | null;
  website: string | null;
  liveStreamUrl: string | null;
  /** Qualifier, LeagueMeet, Championship, … */
  type: string;
  fieldCount: number | null;
  /** FTC Scout's region code for the event (`USMI`, `CAON`, `GB`, …), used for regional ranking. */
  regionCode: string | null;
  location: EventLocation;
  teams: Map<number, TeamStrength>;
  matches: Match[];
}

export interface EventSummary {
  code: string;
  name: string;
  start: string;
  end: string;
  type: string;
  hasMatches: boolean | null;
  /** FIRST region key when the provider publishes one, used to find a team's earlier events. */
  region?: string | null;
}
