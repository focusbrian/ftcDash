import { matchShortLabel } from './format';
import type { MatchView } from './model';
import type { Match } from '../types';

export interface OprPoint {
  auto: number;
  teleop: number;
  total: number;
  /** Match this snapshot was computed after, so a chart point can name it. */
  matchId?: number;
  /** Short label for that match, e.g. `Q14`. */
  label?: string;
  /** Anything else worth showing for the point, e.g. partners and opposition. */
  detail?: string;
}

/**
 * OPR is a plain least-squares fit; the ridge only keeps early, under-determined snapshots solvable,
 * so it stays small enough to leave the fit alone (it matches FTC Scout's published values).
 */
const RIDGE = 1e-6;

interface AllianceRow {
  teams: number[];
  auto: number;
  teleop: number;
  /** Points excluding penalties, matching the API's `totalPointsNp` OPR. */
  total: number;
  quals: boolean;
  matchId: number;
  matchLabel: string;
}

function rowsOf(views: readonly MatchView[]): AllianceRow[] {
  const rows: AllianceRow[] = [];

  for (const view of views) {
    if (view.projected) continue;
    for (const side of view.sides) {
      // Surrogate teams play outside the ranking, so they do not contribute to the fit.
      const teams = side.entries
        .filter((entry) => entry.onField && !entry.noShow && !entry.surrogate)
        .map((entry) => entry.teamNumber);
      if (teams.length === 0) continue;
      rows.push({
        teams,
        auto: side.auto,
        teleop: side.teleop,
        total: side.total - side.penalties,
        quals: view.match.level === 'Quals',
        matchId: view.match.id,
        matchLabel: matchShortLabel(view.match),
      });
    }
  }

  // FTC Scout's event OPR comes from qualification matches; fall back when an event has none.
  const quals = rows.filter((row) => row.quals);
  return quals.length > 0 ? quals : rows;
}

/** Solves the normal equations (AᵀA + λI)x = Aᵀb for a 0/1 design matrix, without building AᵀA twice per target. */
function solve(design: number[][], targets: number[], size: number): Float64Array {
  const matrix = Array.from({ length: size }, () => new Float64Array(size));
  const rhs = new Float64Array(size);

  for (let row = 0; row < design.length; row += 1) {
    const columns = design[row]!;
    const target = targets[row]!;
    for (const i of columns) {
      rhs[i]! += target;
      for (const j of columns) matrix[i]![j]! += 1;
    }
  }
  for (let i = 0; i < size; i += 1) matrix[i]![i]! += RIDGE;

  // Gauss-Jordan with partial pivoting; the system is small (one row per team at the event).
  for (let col = 0; col < size; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < size; row += 1) {
      if (Math.abs(matrix[row]![col]!) > Math.abs(matrix[pivot]![col]!)) pivot = row;
    }
    if (pivot !== col) {
      const row = matrix[col]!;
      matrix[col] = matrix[pivot]!;
      matrix[pivot] = row;
      const value = rhs[col]!;
      rhs[col] = rhs[pivot]!;
      rhs[pivot] = value;
    }

    const lead = matrix[col]![col]!;
    if (Math.abs(lead) < 1e-9) continue;

    for (let row = 0; row < size; row += 1) {
      if (row === col) continue;
      const factor = matrix[row]![col]! / lead;
      if (factor === 0) continue;
      for (let c = col; c < size; c += 1) matrix[row]![c]! -= factor * matrix[col]![c]!;
      rhs[row]! -= factor * rhs[col]!;
    }
  }

  return rhs.map((value, i) => (Math.abs(matrix[i]![i]!) < 1e-9 ? 0 : value / matrix[i]![i]!));
}

/** Final event estimates from recorded, non-disqualified alliance scores. */
export function eventOpr(matches: readonly Match[]): Map<number, { auto: number; teleop: number }> {
  const played = matches.filter((match) => match.played);
  const qualifiers = played.filter((match) => match.level === 'Quals');
  const rows = (qualifiers.length ? qualifiers : played).flatMap((match) =>
    match.sides.flatMap((side) => {
      if (!side.scores || side.entries.some((entry) => entry.dq) ||
          Math.abs(side.scores.total - side.scores.auto - side.scores.teleop - side.scores.penalties) > 0.01) return [];
      const teams = side.entries.filter((entry) => entry.onField && !entry.noShow).map((entry) => entry.teamNumber);
      return teams.length ? [{ teams, scores: side.scores }] : [];
    }),
  );
  const index = new Map<number, number>();
  for (const row of rows) {
    for (const team of row.teams) if (!index.has(team)) index.set(team, index.size);
  }
  if (!index.size) return new Map();
  const design = rows.map((row) => row.teams.map((team) => index.get(team)!).filter((value, i, all) => all.indexOf(value) === i));
  const auto = solve(design, rows.map((row) => row.scores.auto), index.size);
  const teleop = solve(design, rows.map((row) => row.scores.teleop), index.size);
  return new Map([...index].map(([team, i]) => [team, {
    auto: Math.max(0, auto[i]!),
    teleop: Math.max(0, teleop[i]!),
  }]));
}

export interface OprSample {
  /** The team numbers on one half, in the order they were typed on the scorer. */
  teams: readonly number[];
  /** The score that alliance posted, the other side's fouls included. */
  score: number;
}

export interface RoomOpr {
  /** OPR per team that appears in the samples. */
  values: Map<number, number>;
  /** How many alliance scores went into the fit. */
  samples: number;
}

/**
 * OPR for a live-scorer room, from the finished matches it kept: each alliance's posted score is one
 * row, so a team's rating is what it added to the scores it was part of. The same ridge as the event
 * fit keeps a young room solvable — one match of 100 between two robots splits evenly instead of
 * failing — and washes out once there is a real schedule behind it. A half with no team numbers on it
 * is left out, so a room that has named nobody gives an empty map rather than zeros.
 */
export function roomOpr(samples: readonly OprSample[]): RoomOpr {
  const used = samples
    .map((sample) => ({
      teams: [...new Set(sample.teams.filter((team) => Number.isFinite(team) && team > 0))],
      score: sample.score,
    }))
    .filter((sample) => sample.teams.length > 0);

  const index = new Map<number, number>();
  for (const sample of used) {
    for (const team of sample.teams) if (!index.has(team)) index.set(team, index.size);
  }
  if (index.size === 0) return { values: new Map(), samples: 0 };

  const design = used.map((sample) => sample.teams.map((team) => index.get(team)!));
  const solution = solve(
    design,
    used.map((sample) => sample.score),
    index.size,
  );
  const values = new Map<number, number>();
  for (const [team, column] of index) values.set(team, Math.max(0, solution[column] ?? 0));
  return { values, samples: used.length };
}

function downsample<T>(items: T[], limit: number): T[] {  if (items.length <= limit) return items;
  const step = (items.length - 1) / (limit - 1);
  const picked: T[] = [];
  for (let i = 0; i < limit; i += 1) picked.push(items[Math.round(i * step)]!);
  return picked;
}

/**
 * The team's OPR as it stood after each match it played at this event — a running estimate computed
 * from the recorded alliance scores, so the hover card can show how a team is trending during the
 * event rather than only its final value.
 */
export function rollingOprForTeam(views: readonly MatchView[], teamNumber: number): OprPoint[] {
  const rows = rowsOf(views);
  const index = new Map<number, number>();
  for (const row of rows) {
    for (const team of row.teams) if (!index.has(team)) index.set(team, index.size);
  }
  if (!index.has(teamNumber)) return [];

  const size = index.size;
  const column = index.get(teamNumber) ?? 0;
  const design: number[][] = [];
  const points: OprPoint[] = [];

  for (const row of rows) {
    design.push(
      row.teams
        .map((team) => index.get(team) ?? 0)
        .filter((value, at, all) => all.indexOf(value) === at),
    );
    if (!row.teams.includes(teamNumber)) continue;

    const auto = solve(design, design.map((_, i) => rows[i]!.auto), size)[column] ?? 0;
    const teleop = solve(design, design.map((_, i) => rows[i]!.teleop), size)[column] ?? 0;
    const total = solve(design, design.map((_, i) => rows[i]!.total), size)[column] ?? 0;

    points.push({
      auto: Math.max(0, Math.round(auto * 10) / 10),
      teleop: Math.max(0, Math.round(teleop * 10) / 10),
      total: Math.max(0, Math.round(total * 10) / 10),
      matchId: row.matchId,
      label: row.matchLabel,
    });
  }

  return downsample(points, 14);
}
