/**
 * The BIOBUZZ (2026 season) scoreboard the live scorer keeps. The point values are the game's, and
 * every one of them was checked against FIRST's own score payloads: LEAVE 3, PARK 5, a HIVE TIP 20,
 * POLLEN/NECTAR 2 in the HIVE, 1 in the GARDEN and 2 in an owned FLOWER, FLOWER ownership 5, and a
 * major foul 20 against the offender where a minor one is 5.
 */

export type Side = 'red' | 'blue';

export const SIDES: readonly Side[] = ['red', 'blue'];

/** What one alliance's scorekeeper counts. Fouls are what this alliance committed, not earned. */
export interface SideTally {
  /** The alliance's two team numbers, in the order they were typed; null until the scorer fills them. */
  teams: (number | null)[];
  auto: { leave: number; park: number; tips: number };
  teleop: {
    tips: number;
    hive: number;
    garden: number;
    flower: number;
    ownership: number;
    park: number;
  };
  fouls: { minor: number; major: number };
}

export type ScorePhase = 'auto' | 'teleop' | 'foul';

/** One tap on a scorer: the count it raises, what it is worth, and which period it belongs to. */
export interface ScoreAction {
  /** Where the count lives in a tally: `auto.leave`, `teleop.hive`, `fouls.major`. */
  path: string;
  label: string;
  /** The name to use where the room is tight, such as the board's one-line breakdown. */
  short: string;
  /** Shown under the label when the action needs a word of explanation. */
  note?: string;
  points: number;
  phase: ScorePhase;
}

export const SCORE_ACTIONS: readonly ScoreAction[] = [
  { path: 'auto.leave', label: 'Leave', short: 'Leave', note: 'per robot', points: 3, phase: 'auto' },
  { path: 'auto.park', label: 'Park', short: 'Park', note: 'per robot', points: 5, phase: 'auto' },
  { path: 'auto.tips', label: 'Hive tip', short: 'Tip', points: 20, phase: 'auto' },
  { path: 'teleop.tips', label: 'Hive tip', short: 'Tip', points: 20, phase: 'teleop' },
  { path: 'teleop.hive', label: 'Hive pollen / nectar', short: 'Hive', note: 'per piece', points: 2, phase: 'teleop' },
  { path: 'teleop.garden', label: 'Garden pollen / nectar', short: 'Garden', note: 'per piece', points: 1, phase: 'teleop' },
  { path: 'teleop.flower', label: 'Flower pollen / nectar', short: 'Flower', note: 'per piece', points: 2, phase: 'teleop' },
  { path: 'teleop.ownership', label: 'Flower ownership', short: 'Own', points: 5, phase: 'teleop' },
  { path: 'teleop.park', label: 'Park', short: 'Park', note: 'per robot', points: 5, phase: 'teleop' },
  { path: 'fouls.minor', label: 'Minor foul', short: 'Minor', note: 'to the other alliance', points: 5, phase: 'foul' },
  { path: 'fouls.major', label: 'Major foul', short: 'Major', note: 'to the other alliance', points: 20, phase: 'foul' },
];

/** A count cannot plausibly pass this in one match, and it keeps a stuck button out of the file. */
export const MAX_COUNT = 99;

/**
 * One finished match, kept when the board starts the next one. The tallies are stored as they were at
 * the final whistle, so the board can score them the same way it scores the live one.
 */
export interface MatchRecord {
  /** Assigned when the match is filed; two matches can end inside the same second, so this is the key. */
  id: string;
  label: string;
  red: SideTally;
  blue: SideTally;
  /** When the next match was started, in ISO 8601. */
  finishedAt: string;
}

/** What the two scorer pages and the board all read; the server stores exactly this. */
export interface LiveScoreState {
  room: string;
  /** 1 for a fresh room, then one more each time the board starts a new match. */
  matchNumber: number;
  /** Free text for the projector: "Match 3", "Q12", … */
  label: string;
  red: SideTally;
  blue: SideTally;
  redAt: string | null;
  blueAt: string | null;
  updatedAt: string | null;
  /** When the board last started a new match; a scorer page clears its own half when this moves. */
  resetAt: string | null;
  /** Newest first. */
  history: MatchRecord[];
}

export function emptyTally(): SideTally {
  return {
    teams: [null, null],
    auto: { leave: 0, park: 0, tips: 0 },
    teleop: { tips: 0, hive: 0, garden: 0, flower: 0, ownership: 0, park: 0 },
    fouls: { minor: 0, major: 0 },
  };
}

/** What a match is called until somebody renames it. */
export function matchName(matchNumber: number): string {
  return `Match ${matchNumber}`;
}

export function emptyLiveScore(room: string): LiveScoreState {
  return {
    room,
    matchNumber: 1,
    label: matchName(1),
    red: emptyTally(),
    blue: emptyTally(),
    redAt: null,
    blueAt: null,
    updatedAt: null,
    resetAt: null,
    history: [],
  };
}

/** The team numbers as the board shows them: "7045 · 10136", or nothing yet. */
export function teamLabel(tally: SideTally): string {
  const teams = tally.teams.filter((team): team is number => typeof team === 'number' && team > 0);
  return teams.length === 0 ? '' : teams.join(' · ');
}

/** The count at `path` of a tally, or 0 when the path does not belong to this game. */
export function countAt(tally: SideTally, path: string): number {
  const [group, key] = path.split('.');
  if (!group || !key) return 0;
  const section = (tally as unknown as Record<string, Record<string, number> | undefined>)[group];
  const value = section?.[key];
  return typeof value === 'number' ? value : 0;
}

/** A copy of the tally with `path` raised by `delta`, held between 0 and `MAX_COUNT`. */
export function bump(tally: SideTally, path: string, delta: number): SideTally {
  if (!SCORE_ACTIONS.some((action) => action.path === path)) return tally;
  const next = emptyTally() as unknown as Record<string, Record<string, number>>;
  for (const action of SCORE_ACTIONS) {
    const [group, key] = action.path.split('.');
    if (!group || !key) continue;
    next[group]![key] = countAt(tally, action.path);
  }
  const [group, key] = path.split('.');
  if (!group || !key) return tally;
  next[group]![key] = Math.max(0, Math.min(MAX_COUNT, countAt(tally, path) + Math.trunc(delta)));
  (next as unknown as SideTally).teams = [...tally.teams];
  return next as unknown as SideTally;
}

/** A copy of the tally with one alliance team number set (or cleared with null). */
export function withTeam(tally: SideTally, index: number, team: number | null): SideTally {
  if (index < 0 || index > 1) return tally;
  const teams = [...tally.teams];
  teams[index] = team !== null && Number.isFinite(team) && team > 0 ? Math.trunc(team) : null;
  return { ...tally, teams };
}

/** A copy of the tally with both team numbers replaced, unchanged when they already match. */
export function withTeams(tally: SideTally, teams: readonly (number | null)[]): SideTally {
  const next = withTeam(withTeam(tally, 0, teams[0] ?? null), 1, teams[1] ?? null);
  return next.teams[0] === tally.teams[0] && next.teams[1] === tally.teams[1] ? tally : next;
}

/** Whether two tallies count the same thing, used to tell "someone else changed this" from a no-op. */
export function sameTally(a: SideTally, b: SideTally): boolean {
  if (a.teams.length !== b.teams.length || a.teams.some((team, index) => team !== b.teams[index])) return false;
  return SCORE_ACTIONS.every((action) => countAt(a, action.path) === countAt(b, action.path));
}

/**
 * Points an alliance scored itself, in one phase or across the match. Fouls are not scoring, so they
 * are left out here; `foulPointsGiven` is what the opponent banks from them.
 */
export function tallyPoints(tally: SideTally, phase?: 'auto' | 'teleop'): number {
  return SCORE_ACTIONS.reduce((sum, action) => {
    if (action.phase === 'foul') return sum;
    if (phase && action.phase !== phase) return sum;
    return sum + countAt(tally, action.path) * action.points;
  }, 0);
}

/** What the opposing alliance earns from the fouls this one committed. */
export function foulPointsGiven(tally: SideTally): number {
  return SCORE_ACTIONS.reduce(
    (sum, action) => (action.phase === 'foul' ? sum + countAt(tally, action.path) * action.points : sum),
    0,
  );
}

export interface MatchScores {
  red: number;
  blue: number;
  redOwn: number;
  blueOwn: number;
  /** Fouls each alliance took, worth this many points to the other side. */
  redFouls: number;
  blueFouls: number;
}

/** Both totals as the field would post them: own scoring plus the other alliance's fouls. */
export function matchScores(state: LiveScoreState): MatchScores {
  const redOwn = tallyPoints(state.red);
  const blueOwn = tallyPoints(state.blue);
  const redFouls = foulPointsGiven(state.red);
  const blueFouls = foulPointsGiven(state.blue);
  return { red: redOwn + blueFouls, blue: blueOwn + redFouls, redOwn, blueOwn, redFouls, blueFouls };
}

/** Whether two totals are level, and if not which side is ahead. Null when they are tied. */
export function winnerOf(red: number, blue: number): Side | null {
  if (red === blue) return null;
  return red > blue ? 'red' : 'blue';
}

/** The hive tips an alliance counted, autonomous and driver controlled together. */
export function tipCount(tally: SideTally): number {
  return countAt(tally, 'auto.tips') + countAt(tally, 'teleop.tips');
}

/** The team numbers actually filled in on one half, in the order they were typed. */
function teamNumbers(tally: SideTally): number[] {
  return tally.teams.filter((team): team is number => typeof team === 'number' && team > 0);
}

/** Whether this half has anything on it yet: a team number, or a single tap. */
function hasScoring(tally: SideTally): boolean {
  return teamNumbers(tally).length > 0 || SCORE_ACTIONS.some((action) => countAt(tally, action.path) > 0);
}

/** One match as the room's stats page lists it, whether it is finished or still on the board. */
export interface MatchLine {
  label: string;
  /** Null for the match still being scored. */
  finishedAt: string | null;
  live: boolean;
  /** The alliance that finished ahead, or null for a tie and for a match still being scored. */
  winner: Side | null;
  red: SideTally;
  blue: SideTally;
  teams: Record<Side, number[]>;
  points: Record<Side, number>;
  tips: Record<Side, number>;
}

/** One alliance's score in one match, for the "highest scores" list. */
export interface ScoreLeader {
  label: string;
  live: boolean;
  side: Side;
  teams: number[];
  points: number;
}

/** One alliance's hive tips in one match, for the "most tips" list. */
export interface TipsLeader {
  label: string;
  live: boolean;
  side: Side;
  teams: number[];
  tips: number;
}

/** What one team's alliances did across the room, which is as fine-grained as alliance scoring gets. */
export interface TeamStat {
  team: number;
  matches: number;
  /** Points its alliances posted, summed over those matches. */
  points: number;
  best: number;
  tips: number;
  /** Decided matches only, so a match still on the board cannot count as a win yet. */
  wins: number;
  losses: number;
  ties: number;
}

/** The share of a team's decided matches it won, or null when none has finished. */
export function winRate(stat: TeamStat): number | null {
  const decided = stat.wins + stat.losses + stat.ties;
  return decided === 0 ? null : stat.wins / decided;
}

export interface RoomStats {
  /** The match on the board first when it has been scored, then the past matches, newest first. */
  matches: MatchLine[];
  topScores: ScoreLeader[];
  topTips: TipsLeader[];
  /** Averaged by match, best first. */
  teams: TeamStat[];
}

function lineOf(label: string, finishedAt: string | null, red: SideTally, blue: SideTally): MatchLine {
  const scores = matchScores({ ...emptyLiveScore(''), label, red, blue });
  return {
    label,
    finishedAt,
    live: finishedAt === null,
    winner: finishedAt === null ? null : winnerOf(scores.red, scores.blue),
    red,
    blue,
    teams: { red: teamNumbers(red), blue: teamNumbers(blue) },
    points: { red: scores.red, blue: scores.blue },
    tips: { red: tipCount(red), blue: tipCount(blue) },
  };
}

/**
 * Everything a shared stats page says about a room: every match, the best single-alliance scores, the
 * most hive tips in a match, and each team's matches, average, best, tips and record. The half still on
 * the board counts too, marked live, so the page updates as a match is scored — but it cannot decide a
 * win or a loss until it is filed.
 */
export function roomStats(state: LiveScoreState, limit = 5): RoomStats {
  const matches: MatchLine[] = [];
  if (hasScoring(state.red) || hasScoring(state.blue)) {
    matches.push(lineOf(state.label || matchName(state.matchNumber), null, state.red, state.blue));
  }
  for (const record of state.history) {
    matches.push(lineOf(record.label || 'Unlabelled match', record.finishedAt || null, record.red, record.blue));
  }

  const topScores: ScoreLeader[] = [];
  const topTips: TipsLeader[] = [];
  const byTeam = new Map<number, TeamStat>();
  for (const line of matches) {
    for (const side of SIDES) {
      const points = line.points[side];
      const tips = line.tips[side];
      const teams = line.teams[side];
      const other = side === 'red' ? 'blue' : 'red';
      topScores.push({ label: line.label, live: line.live, side, teams, points });
      if (tips > 0) topTips.push({ label: line.label, live: line.live, side, teams, tips });
      for (const team of teams) {
        const stat = byTeam.get(team) ?? { team, matches: 0, points: 0, best: 0, tips: 0, wins: 0, losses: 0, ties: 0 };
        stat.matches += 1;
        stat.points += points;
        stat.best = Math.max(stat.best, points);
        stat.tips += tips;
        if (!line.live) {
          const margin = points - line.points[other];
          if (margin > 0) stat.wins += 1;
          else if (margin < 0) stat.losses += 1;
          else stat.ties += 1;
        }
        byTeam.set(team, stat);
      }
    }
  }

  topScores.sort((a, b) => b.points - a.points);
  topTips.sort((a, b) => b.tips - a.tips);
  const teams = [...byTeam.values()].sort(
    (a, b) => b.points / b.matches - a.points / a.matches || a.team - b.team,
  );
  return {
    matches,
    topScores: topScores.slice(0, limit),
    topTips: topTips.slice(0, limit),
    teams,
  };
}

/** Room codes are typed and read aloud, so they avoid the letters and digits that get confused. */
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newRoomCode(random: () => number = Math.random, length = 5): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ROOM_ALPHABET[Math.floor(random() * ROOM_ALPHABET.length)] ?? ROOM_ALPHABET[0];
  }
  return code;
}

/** A room code is what a URL may carry: letters and digits only, uppercased, at most 12 long. */
export function cleanRoom(value: unknown): string {
  return typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
}

function count(value: unknown): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(0, Math.min(MAX_COUNT, number));
}

function teamNumber(value: unknown): number | null {
  const number = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
  return number > 0 && number <= 999999 ? number : null;
}

/** Whatever arrived — a GET response, a stored session, a hand-written POST — becomes a real tally. */
export function sanitizeTally(raw: unknown): SideTally {
  const tally = emptyTally();
  if (!raw || typeof raw !== 'object') return tally;
  const source = raw as Record<string, unknown>;
  const teams = Array.isArray(source.teams) ? source.teams : [];
  tally.teams = [teamNumber(teams[0]), teamNumber(teams[1])];
  for (const action of SCORE_ACTIONS) {
    const [group, key] = action.path.split('.');
    if (!group || !key) continue;
    const section = source[group];
    if (!section || typeof section !== 'object') continue;
    (tally as unknown as Record<string, Record<string, number>>)[group]![key] = count(
      (section as Record<string, unknown>)[key],
    );
  }
  return tally;
}

const HISTORY_LIMIT = 40;

function sanitizeRecord(raw: unknown): MatchRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const finishedAt = typeof record.finishedAt === 'string' ? record.finishedAt : '';
  return {
    id: typeof record.id === 'string' && record.id !== '' ? record.id : finishedAt,
    label: typeof record.label === 'string' ? record.label.slice(0, 40) : '',
    red: sanitizeTally(record.red),
    blue: sanitizeTally(record.blue),
    finishedAt,
  };
}

export function sanitizeLiveScore(raw: unknown): LiveScoreState | null {
  if (!raw || typeof raw !== 'object') return null;
  const state = raw as Record<string, unknown>;
  const room = cleanRoom(state.room);
  if (room === '') return null;
  const at = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
  const history = Array.isArray(state.history) ? state.history : [];
  const number = typeof state.matchNumber === 'number' && Number.isFinite(state.matchNumber)
    ? Math.max(1, Math.trunc(state.matchNumber))
    : 1;
  return {
    room,
    matchNumber: number,
    label: typeof state.label === 'string' ? state.label.slice(0, 40) : '',
    red: sanitizeTally(state.red),
    blue: sanitizeTally(state.blue),
    redAt: at(state.redAt),
    blueAt: at(state.blueAt),
    updatedAt: at(state.updatedAt),
    resetAt: at(state.resetAt),
    history: history
      .map(sanitizeRecord)
      .filter((record): record is MatchRecord => record !== null)
      .slice(0, HISTORY_LIMIT),
  };
}
