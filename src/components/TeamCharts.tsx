import { useMemo, useState, type ReactNode } from 'react';
import firstLogo from '../assets/first-logo.webp';
import { fmtPoints } from '../lib/format';
import { predictRankings } from '../lib/predict';
import type { MatchView } from '../lib/model';
import type { AssetStore } from '../lib/assets';
import type { TeamStrength } from '../types';

interface CommonProps {
  assets: AssetStore;
  highlightTeams: readonly number[];
  onOpenTeam?: (teamNumber: number) => void;
  /** Teams crossed off on the alliance board; drawn quiet and struck through. */
  draftedTeams?: readonly number[];
  /** Crossings only count while the board is on, as in the list. */
  drafting?: boolean;
  /** Back to the match detail. */
  onClose: () => void;
}

/** OPR total, with a team that has not played yet counting as nothing rather than -Infinity. */
function oprOf(team: TeamStrength): number {
  return team.hasOpr ? Math.max(0, team.oprAuto) + Math.max(0, team.oprTeleop) : 0;
}

function TeamLogo({ teamNumber, assets }: { teamNumber: number; assets: AssetStore }) {
  const logo = assets[String(teamNumber)]?.logo;
  return (
    <img
      className={logo ? 'charts__logo' : 'charts__logo charts__logo--placeholder'}
      src={logo ?? firstLogo}
      alt=""
      title={logo ? `Team ${teamNumber} logo` : 'No team logo yet — showing the FIRST logo'}
    />
  );
}

function ChartsHead({
  title,
  hint,
  onClose,
  children,
}: {
  title: string;
  hint: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <header className="charts__head">
      <div>
        <p className="detail__kicker">Charts</p>
        <h2>{title}</h2>
        <p className="charts__hint">{hint}</p>
      </div>
      <div className="charts__actions">
        {children}
        <button type="button" className="button button--ghost button--small" onClick={onClose}>
          Close
        </button>
      </div>
    </header>
  );
}

type Metric = 'rank' | 'opr';

/**
 * One bar per team: the ranking read as a race to the top, or OPR read as size. Logos and numbers
 * stay on every row so a bar can be traced back to a robot without reading the list beside it.
 */
export function TeamRankChart({
  teams,
  assets,
  highlightTeams,
  draftedTeams = [],
  drafting = false,
  onOpenTeam,
  onClose,
}: CommonProps & { teams: readonly TeamStrength[] }) {
  const [metric, setMetric] = useState<Metric>('rank');
  const highlighted = new Set(highlightTeams);
  const drafted = drafting ? new Set(draftedTeams) : null;

  const rows = useMemo(() => {
    const list = [...teams];
    if (metric === 'rank') {
      list.sort(
        (a, b) =>
          (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY) ||
          a.teamNumber - b.teamNumber,
      );
    } else {
      list.sort((a, b) => oprOf(b) - oprOf(a) || a.teamNumber - b.teamNumber);
    }
    return list;
  }, [teams, metric]);

  const maxRp = rows.reduce((best, team) => Math.max(best, team.rp ?? 0), 1);
  const maxOpr = rows.reduce((best, team) => Math.max(best, oprOf(team)), 1);

  if (teams.length === 0) {
    return (
      <div className="detail detail--enter charts">
        <ChartsHead
          title="Team charts"
          hint="No teams have been published for this event yet."
          onClose={onClose}
        />
      </div>
    );
  }

  return (
    <div className="detail detail--enter charts">
      <ChartsHead
        title={metric === 'rank' ? 'Ranking points, in ranking order' : 'OPR, largest first'}
        hint={
          metric === 'rank'
            ? 'Bars are the ranking points each team has banked, drawn in the official order — the biggest haul reaches the end. Tap a team for its page.'
            : 'Bars are OPR total (auto + teleop) against the strongest team here. Tap a team for its page.'
        }
        onClose={onClose}
      >
        <div className="segmented charts__switch" role="group" aria-label="Which chart">
          <button
            type="button"
            className={metric === 'rank' ? 'segmented__option segmented__option--active' : 'segmented__option'}
            aria-pressed={metric === 'rank'}
            onClick={() => setMetric('rank')}
          >
            RP
          </button>
          <button
            type="button"
            className={metric === 'opr' ? 'segmented__option segmented__option--active' : 'segmented__option'}
            aria-pressed={metric === 'opr'}
            onClick={() => setMetric('opr')}
          >
            OPR
          </button>
        </div>
      </ChartsHead>

      <ul className="charts__rows">
        {rows.map((team) => {
          const opr = oprOf(team);
          const share =
            metric === 'rank'
              ? team.rp === null
                ? 0
                : (team.rp / maxRp) * 100
              : (opr / maxOpr) * 100;
          const value =
            metric === 'rank'
              ? team.rp === null
                ? '—'
                : fmtPoints(team.rp)
              : team.hasOpr
                ? fmtPoints(opr)
                : '—';
          return (
            <li key={team.teamNumber}>
              <button
                type="button"
                className={[
                  'charts__row',
                  highlighted.has(team.teamNumber) ? 'charts__row--on' : '',
                  drafted?.has(team.teamNumber) ? 'charts__row--drafted' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={`Open team ${team.teamNumber}`}
                onClick={() => onOpenTeam?.(team.teamNumber)}
              >
                <span className="charts__pos">
                  {metric === 'rank' ? (team.rank === null ? '—' : `#${team.rank}`) : ''}
                </span>
                <TeamLogo teamNumber={team.teamNumber} assets={assets} />
                <span className="charts__id">
                  <span className="charts__num">{team.teamNumber}</span>
                  <span className="charts__name">{team.name || 'Unknown team'}</span>
                </span>
                <span className="charts__bar">
                  <span className="charts__fill" style={{ width: `${Math.max(1.5, share)}%` }} />
                </span>
                <span className="charts__value">{value}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One row of the movement chart; the row height is fixed so the arrows can be drawn in pixels. */
const ROW = 34;
const COLUMN = 96;

/**
 * Where each team stands now against where the remaining matches are expected to leave it: current
 * position down the left, predicted position down the right, an arrow joining the two.
 */
export function TeamMovementChart({
  teams,
  views,
  assets,
  highlightTeams,
  filterTo = null,
  draftedTeams = [],
  drafting = false,
  onOpenTeam,
  onClose,
}: CommonProps & {
  teams: readonly TeamStrength[];
  views: readonly MatchView[];
  /** When set, only these teams are drawn; the rank numbers stay relative to the whole event. */
  filterTo?: ReadonlySet<number> | null;
}) {
  const highlighted = new Set(highlightTeams);
  const drafted = drafting ? new Set(draftedTeams) : null;
  const predictions = useMemo(
    () => predictRankings(views, new Map(teams.map((team) => [team.teamNumber, team]))),
    [teams, views],
  );
  const drawn = useMemo(
    () => (filterTo ? predictions.filter((entry) => filterTo.has(entry.teamNumber)) : predictions),
    [predictions, filterTo],
  );

  // Left column: today's ranking. Right column: where those rows are predicted to end up.
  const left = useMemo(
    () =>
      [...drawn].sort(
        (a, b) =>
          (a.currentRank ?? Number.POSITIVE_INFINITY) - (b.currentRank ?? Number.POSITIVE_INFINITY) ||
          a.teamNumber - b.teamNumber,
      ),
    [drawn],
  );
  const right = useMemo(
    () => [...drawn].sort((a, b) => a.predictedRank - b.predictedRank || a.teamNumber - b.teamNumber),
    [drawn],
  );
  const rowOf = useMemo(() => new Map(right.map((entry, at) => [entry.teamNumber, at])), [right]);

  if (teams.length === 0) {
    return (
      <div className="detail detail--enter charts">
        <ChartsHead
          title="Predicted movement"
          hint="No teams have been published for this event yet."
          onClose={onClose}
        />
      </div>
    );
  }

  return (
    <div className="detail detail--enter charts">
      <ChartsHead
        title="Positions, now → predicted"
        hint="Left is the ranking as it stands; right is the predicted finish once the unscored qualification matches are counted at each team's win odds. Each badge is joined to where it lands: green climbs, red falls, grey holds."
        onClose={onClose}
      >
        <span className="charts__legend">
          <span className="charts__legend-up">▲ up</span>
          <span className="charts__legend-down">▼ down</span>
        </span>
      </ChartsHead>

      <div className="move" style={{ height: left.length * ROW }}>
        <ul className="move__col move__col--left" aria-label="Current ranking">
          {left.map((entry) => (
            <li key={entry.teamNumber} className="move__row">
              <button
                type="button"
                className={[
                  'move__team',
                  highlighted.has(entry.teamNumber) ? 'move__team--on' : '',
                  drafted?.has(entry.teamNumber) ? 'move__team--drafted' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={`Open team ${entry.teamNumber}`}
                onClick={() => onOpenTeam?.(entry.teamNumber)}
              >
                <span className="charts__pos">
                  {entry.currentRank === null ? '—' : `#${entry.currentRank}`}
                </span>
                <TeamLogo teamNumber={entry.teamNumber} assets={assets} />
                <span className="charts__num">{entry.teamNumber}</span>
                <span className="charts__name">{entry.name || 'Unknown team'}</span>
              </button>
            </li>
          ))}
        </ul>

        <svg className="move__arrows" width={COLUMN} height={left.length * ROW} aria-hidden="true" focusable="false">
          {left.map((entry, at) => {
            const to = rowOf.get(entry.teamNumber) ?? at;
            const y1 = at * ROW + ROW / 2;
            const y2 = to * ROW + ROW / 2;
            // Up is a climb up the order, so it is drawn green; a drop is red; a hold stays grey.
            const stroke = drafted?.has(entry.teamNumber)
              ? 'rgba(255,255,255,0.07)'
              : to < at
                ? 'var(--chart-up)'
                : to > at
                  ? 'var(--chart-down)'
                  : 'rgba(255,255,255,0.22)';
            return (
              <g key={entry.teamNumber} style={{ stroke }} strokeWidth="1.6" fill="none">
                <path d={`M0 ${y1} C ${COLUMN * 0.45} ${y1}, ${COLUMN * 0.55} ${y2}, ${COLUMN - 7} ${y2}`} />
                <path
                  d={`M${COLUMN - 8} ${y2 - 3.6} L${COLUMN} ${y2} L${COLUMN - 8} ${y2 + 3.6}`}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </svg>

        <ul className="move__col move__col--right" aria-label="Predicted finish">
          {right.map((entry, at) => {
            const from = left.findIndex((candidate) => candidate.teamNumber === entry.teamNumber);
            const move = entry.currentRank === null || from < 0 ? 0 : from - at;
            return (
              <li key={entry.teamNumber} className="move__row">
                <button
                  type="button"
                  className={[
                    'move__team',
                    highlighted.has(entry.teamNumber) ? 'move__team--on' : '',
                    drafted?.has(entry.teamNumber) ? 'move__team--drafted' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  title={`Open team ${entry.teamNumber}`}
                  onClick={() => onOpenTeam?.(entry.teamNumber)}
                >
                  <span className="charts__pos">#{entry.predictedRank}</span>
                  <TeamLogo teamNumber={entry.teamNumber} assets={assets} />
                  <span className="charts__num">{entry.teamNumber}</span>
                  <span
                    className={
                      move > 0
                        ? 'move__delta move__delta--up'
                        : move < 0
                          ? 'move__delta move__delta--down'
                          : 'move__delta'
                    }
                  >
                    {move > 0 ? `▲${move}` : move < 0 ? `▼${-move}` : 'holds'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
