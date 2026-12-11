import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import firstLogo from '../assets/first-logo.webp';
import { TeamSummary } from './TeamSummary';
import { useTeamHover } from '../hooks/useTeamHover';
import { fmtPoints } from '../lib/format';
import { predictRankings } from '../lib/predict';
import { rankingStory } from '../lib/rankingStory';
import {
  OPR_TIER_CUTS,
  oprTier,
  teamEventMetrics,
  type TeamEventMetrics,
} from '../lib/teamMetrics';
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

type Metric = 'rank' | 'opr' | 'consistency' | 'tiers' | 'scatter' | 'story';

/** The chart switch, in the order the panel offers them. */
const CHART_OPTIONS: readonly { metric: Metric; label: string }[] = [
  { metric: 'rank', label: 'RP' },
  { metric: 'opr', label: 'OPR' },
  { metric: 'consistency', label: 'Consistency' },
  { metric: 'tiers', label: 'Tier List' },
  { metric: 'scatter', label: 'Scatter' },
  { metric: 'story', label: 'Story' },
];

/** A tier's band, read off the cuts: `85%+ of the best` for S, `40–55%` for C. */
const TIER_RANGES = OPR_TIER_CUTS.map(({ min }, at) => {
  const upper = OPR_TIER_CUTS[at - 1]?.min;
  const lower = Math.round(min * 100);
  return upper === undefined ? `${lower}%+ of the best` : `${lower}–${Math.round(upper * 100)}%`;
});

/** Where the story's rows and columns sit, in pixels, so the arrows land on the dots. */
const STORY = { row: 15, col: 15, top: 10, left: 26, right: 10, axis: 14 } as const;

/** Distance from a point to a line segment, the hover test for picking the nearest team's line. */
function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + along * dx), py - (ay + along * dy));
}

/**
 * One line per team, plotted against the qualification matches: y is the rank that match left them in.
 * Every team is on the chart from the first match to the last, whether or not it played: a dot marks
 * the matches it actually took the field in, a small arrow marks the ones where the position moved,
 * and the rest of the line simply carries the place forward. Hovering anywhere near a line picks out
 * the nearest team, which is how a faint line in a field of 29 can be read.
 */
function TeamRankStory({
  views,
  teams,
  assets,
  highlightTeams,
  draftedTeams,
  drafting,
  onOpenTeam,
}: {
  views: readonly MatchView[];
  teams: readonly TeamStrength[];
  assets: AssetStore;
  highlightTeams: readonly number[];
  draftedTeams: readonly number[];
  drafting: boolean;
  onOpenTeam?: (teamNumber: number) => void;
}) {
  const [scope, setScope] = useState<'all' | 'highlighted'>('all');
  const [hovered, setHovered] = useState<number | null>(null);
  const highlighted = useMemo(() => new Set(highlightTeams), [highlightTeams]);
  const drafted = useMemo(() => (drafting ? new Set(draftedTeams) : null), [draftedTeams, drafting]);
  // The ranking is always computed over the whole field; the scope only decides what is drawn.
  const story = useMemo(() => rankingStory(views, teams), [views, teams]);

  const scroller = useRef<HTMLDivElement | null>(null);
  // The rail is the finish order, so a row only meets its line where the chart ends: scrolling back
  // into the story cuts the lines at the edge and a row would then point at the wrong team.
  const [atEnd, setAtEnd] = useState(true);
  // How much room the chart has. Columns widen to use it, so on a full screen the lines reach the
  // names instead of stopping at the 15px they need on a narrow panel.
  const [room, setRoom] = useState(0);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const measure = () => setRoom(node.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    node.scrollLeft = node.scrollWidth;
    setAtEnd(node.scrollLeft >= node.scrollWidth - node.clientWidth - 2);
  }, [story, scope, room]);

  const drawn = useMemo(() => {
    const placed = story.teams.filter((team) => team.points.length > 0);
    if (scope === 'highlighted') return placed.filter((team) => highlighted.has(team.teamNumber));
    return placed;
  }, [story.teams, scope, highlighted]);

  const drawnHere = useMemo(() => new Set(drawn.map((team) => team.teamNumber)), [drawn]);

  const columns = Math.max(1, story.matches.length - 1);
  // Below 64px a column starts to look stretched; past that the chart is narrower than its panel and
  // sits against the rail instead of drifting away from it.
  const col =
    room > 0
      ? Math.max(STORY.col, Math.min(64, (room - STORY.left - STORY.right - 1) / columns))
      : STORY.col;
  const width = STORY.left + columns * col + STORY.right;
  // The field decides the height, not what is drawn, so the rank axis does not rescale with the scope.
  const rows = Math.max(
    1,
    story.teams.reduce((deepest, team) => Math.max(deepest, team.finalRank ?? 0), 1),
  );
  const height = STORY.top * 2 + rows * STORY.row + STORY.axis;
  const xOf = (index: number) => STORY.left + index * col;
  const yOf = (rank: number) => STORY.top + (rank - 1) * STORY.row;

  const gridRank = (rank: number) => rank <= 5 || rank % 5 === 0;

  const follow = (event: React.MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    let nearest: number | null = null;
    let shortest = 11;
    for (const team of drawn) {
      const points = team.points;
      let distance = Number.POSITIVE_INFINITY;
      for (let at = 1; at < points.length; at += 1) {
        const previous = points[at - 1]!;
        const point = points[at]!;
        distance = Math.min(
          distance,
          distanceToSegment(
            x,
            y,
            xOf(previous.index),
            yOf(previous.rank),
            xOf(point.index),
            yOf(point.rank),
          ),
        );
        if (distance === 0) break;
      }
      if (distance < shortest) {
        shortest = distance;
        nearest = team.teamNumber;
      }
    }
    if (nearest !== hovered) setHovered(nearest);
  };

  return (
    <>
      <div className="story__bar">
        <div className="segmented charts__switch" role="group" aria-label="Which teams to draw">
          <button
            type="button"
            className={scope === 'all' ? 'segmented__option segmented__option--active' : 'segmented__option'}
            aria-pressed={scope === 'all'}
            onClick={() => setScope('all')}
          >
            All teams
          </button>
          <button
            type="button"
            className={
              scope === 'highlighted' ? 'segmented__option segmented__option--active' : 'segmented__option'
            }
            aria-pressed={scope === 'highlighted'}
            onClick={() => setScope('highlighted')}
          >
            Highlighted
          </button>
        </div>
        <span className="story__legend">
          <span className="charts__legend-up">▲ up</span>
          <span className="charts__legend-down">▼ down</span>
          arrows mark rank changes
        </span>
      </div>

      {story.matches.length === 0 ? (
        <p className="empty">No qualification matches have been played yet.</p>
      ) : scope === 'highlighted' && drawn.length === 0 ? (
        <p className="empty">
          No teams are highlighted — search for a team, or pick one from the list, and its line shows
          here.
        </p>
      ) : (
        <div className={atEnd ? 'story__wrap story__wrap--ended' : 'story__wrap'}>
          <div
            className="story__scroll"
            ref={scroller}
            onScroll={(event) => {
              const node = event.currentTarget;
              const ended = node.scrollLeft >= node.scrollWidth - node.clientWidth - 2;
              if (ended !== atEnd) setAtEnd(ended);
            }}
          >
            <svg
              className={hovered === null ? 'story__chart' : 'story__chart story__chart--following'}
              width={width}
              height={height}
              role="img"
              aria-label={`Ranking after each of ${story.matches.length} qualification matches`}
              onMouseMove={follow}
              onMouseLeave={() => setHovered(null)}
            >
              {Array.from({ length: rows }, (_, at) => at + 1).map((rank) => (
                <g key={rank}>
                  {gridRank(rank) ? (
                    <>
                      <line
                        className="story__grid"
                        x1={STORY.left - 6}
                        y1={yOf(rank)}
                        x2={width - STORY.right + 6}
                        y2={yOf(rank)}
                      />
                      <text className="story__rank" x={STORY.left - 10} y={yOf(rank) + 3} textAnchor="end">
                        {rank}
                      </text>
                    </>
                  ) : null}
                </g>
              ))}

              {drawn.map((team) => {
                const on = highlighted.has(team.teamNumber);
                const off = drafted?.has(team.teamNumber) ?? false;
                const following = hovered === team.teamNumber;
                const className = [
                  'story__line',
                  on ? 'story__line--on' : '',
                  off ? 'story__line--drafted' : '',
                  following ? 'story__line--following' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <g
                    key={team.teamNumber}
                    className={className}
                    onClick={() => onOpenTeam?.(team.teamNumber)}
                    style={{ cursor: onOpenTeam ? 'pointer' : undefined }}
                  >
                    {/* The run to the right edge is what meets the row in the rail, so a finished
                        line does not stop short of the name it belongs to. */}
                    <polyline
                      className="story__path"
                      points={`${team.points
                        .map((point) => `${xOf(point.index)},${yOf(point.rank)}`)
                        .join(' ')} ${width - 0.5},${yOf(team.points[team.points.length - 1]!.rank)}`}
                    />
                    {team.points.map((point) => {
                      if (!point.played) return null;
                      const moved = point.previousRank !== null && point.previousRank !== point.rank;
                      const up = moved && (point.previousRank ?? 0) > point.rank;
                      // Arrows are the point of the chart, so they belong to the teams being followed:
                      // colouring every faint line's moves would drown the highlighted one.
                      const withArrow = moved && (on || following);
                      return (
                        <g key={point.index}>
                          <circle
                            className="story__dot"
                            cx={xOf(point.index)}
                            cy={yOf(point.rank)}
                            r={on || following ? 2.4 : 1.3}
                          >
                            <title>{point.note}</title>
                          </circle>
                          {withArrow ? (
                            <polygon
                              className={
                                up ? 'story__arrow story__arrow--up' : 'story__arrow story__arrow--down'
                              }
                              points={
                                up
                                  ? `${xOf(point.index)},${yOf(point.rank) - 6} ${xOf(point.index) - 3},${yOf(point.rank) - 2.6} ${xOf(point.index) + 3},${yOf(point.rank) - 2.6}`
                                  : `${xOf(point.index)},${yOf(point.rank) + 6} ${xOf(point.index) - 3},${yOf(point.rank) + 2.6} ${xOf(point.index) + 3},${yOf(point.rank) + 2.6}`
                              }
                            />
                          ) : null}
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {/* Match numbers along the bottom, thinned out so 40 of them do not turn into a smear. */}
              {story.matches.map((match, index) =>
                index === 0 || (index + 1) % 5 === 0 || index === story.matches.length - 1 ? (
                  <text
                    key={`axis-${match.id}`}
                    className="story__axis"
                    x={xOf(index)}
                    y={STORY.top * 2 + rows * STORY.row + 10}
                    textAnchor="middle"
                  >
                    {match.label}
                  </text>
                ) : null,
              )}
            </svg>
          </div>

          {/* Every team once, in the order it finished, on the row its line ends on: a nameable,
              clickable key for a chart of 29 lines that no set of end labels could fit into. */}
          <ul className="story__rail" aria-label="Where each team finished">
            {story.teams.map((team) => {
              const on = highlighted.has(team.teamNumber);
              const off = drafted?.has(team.teamNumber) ?? false;
              const className = [
                'story__rail-row',
                on ? 'story__rail-row--on' : '',
                off ? 'story__rail-row--drafted' : '',
                hovered === team.teamNumber ? 'story__rail-row--following' : '',
                drawnHere.has(team.teamNumber) ? '' : 'story__rail-row--quiet',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <li
                  key={team.teamNumber}
                  className={className}
                  onMouseEnter={() => setHovered(team.teamNumber)}
                  onMouseLeave={() => setHovered(null)}
                >
                  <button
                    type="button"
                    className="story__rail-open"
                    onClick={() => onOpenTeam?.(team.teamNumber)}
                    title={`Open team ${team.teamNumber}`}
                  >
                    <TeamLogo teamNumber={team.teamNumber} assets={assets} />
                    <span className="story__rail-number">{team.teamNumber}</span>
                    <span className="story__rail-name">{team.name}</span>
                  </button>
                </li>
              );
            })}
            <li className="story__rail-foot" aria-hidden="true" />
          </ul>
        </div>
      )}
    </>
  );
}

/** One team's row, shared by the bar lists so each reads the same way. */
function TeamRow({
  team,
  rank,
  share,
  value,
  assets,
  highlighted,
  drafted,
  onOpenTeam,
}: {
  team: TeamStrength;
  rank: string;
  /** Bar length, 0-100. */
  share: number;
  value: string;
  assets: AssetStore;
  highlighted: boolean;
  drafted: boolean;
  onOpenTeam?: (teamNumber: number) => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={[
          'charts__row',
          highlighted ? 'charts__row--on' : '',
          drafted ? 'charts__row--drafted' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        title={`Open team ${team.teamNumber}`}
        onClick={() => onOpenTeam?.(team.teamNumber)}
      >
        <span className="charts__pos">{rank}</span>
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
}

/** The tooltip card is the same summary the ranking list uses; it is fixed to the window by itself. */
function TierCard({
  team,
  assets,
  highlighted,
  drafted,
  onOpenTeam,
  onShow,
  onHide,
}: {
  team: TeamStrength;
  assets: AssetStore;
  highlighted: boolean;
  drafted: boolean;
  onOpenTeam?: (teamNumber: number) => void;
  onShow: (team: TeamStrength, element: HTMLElement) => void;
  onHide: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={[
          'tiers__card',
          highlighted ? 'tiers__card--on' : '',
          drafted ? 'tiers__card--drafted' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-label={`Team ${team.teamNumber}, ${team.name || 'unknown name'}${
          team.hasOpr ? `, ${fmtPoints(oprOf(team))} OPR` : ''
        }`}
        onMouseEnter={(event) => onShow(team, event.currentTarget)}
        onMouseLeave={onHide}
        onFocus={(event) => onShow(team, event.currentTarget)}
        onBlur={onHide}
        onClick={() => onOpenTeam?.(team.teamNumber)}
      >
        <TeamLogo teamNumber={team.teamNumber} assets={assets} />
        <span className="tiers__num">{team.teamNumber}</span>
        <span className="tiers__opr">{team.hasOpr ? fmtPoints(oprOf(team)) : '—'}</span>
      </button>
    </li>
  );
}

/**
 * The field banded by OPR, one block of team cards per tier: the leaders, the strong, and so on down
 * to the teams still finding their feet. Every block keeps its own OPR order.
 */
function TierList({
  teams,
  assets,
  highlighted,
  drafted,
  onOpenTeam,
}: {
  teams: readonly TeamStrength[];
  assets: AssetStore;
  highlighted: ReadonlySet<number>;
  drafted: ReadonlySet<number> | null;
  onOpenTeam?: (teamNumber: number) => void;
}) {
  const { hovered, pinned, show, hide, unpin } = useTeamHover();
  const best = teams.reduce((most, team) => Math.max(most, oprOf(team)), 0);
  const groups = OPR_TIER_CUTS.map(({ tier }, at) => ({
    tier,
    range: TIER_RANGES[at] ?? '',
    members: teams
      .filter((team) => oprTier(oprOf(team), best) === tier)
      .sort((a, b) => oprOf(b) - oprOf(a) || a.teamNumber - b.teamNumber),
  })).filter((group) => group.members.length > 0);

  return (
    <div className="tiers">
      {groups.map(({ tier, range, members }) => (
        <section key={tier} className={`tiers__group tiers__group--${tier}`}>
          <span className="tiers__badge" aria-hidden="true">
            {tier}
          </span>
          <div className="tiers__body">
            <header className="tiers__head">
              <span className="tiers__label">Tier {tier}</span>
              <span className="tiers__range">{range}</span>
              <span className="tiers__count">
                {members.length} team{members.length === 1 ? '' : 's'}
              </span>
            </header>
            <ul className="tiers__cards">
              {members.map((team) => (
                <TierCard
                  key={team.teamNumber}
                  team={team}
                  assets={assets}
                  highlighted={highlighted.has(team.teamNumber)}
                  drafted={Boolean(drafted?.has(team.teamNumber))}
                  onOpenTeam={onOpenTeam}
                  onShow={show}
                  onHide={hide}
                />
              ))}
            </ul>
          </div>
        </section>
      ))}
      <TeamSummary
        state={hovered}
        pinned={pinned}
        onClose={unpin}
        hint="Click to open the team page"
      />
    </div>
  );
}

/**
 * OPR across, consistency up: the top right is a team that scores a lot and scores it every match,
 * the bottom right one that scores a lot but swings. Only teams with two scored matches can be placed.
 */
function ConsistencyScatter({
  teams,
  stats,
  assets,
  highlighted,
  drafted,
  onOpenTeam,
}: {
  teams: readonly TeamStrength[];
  stats: ReadonlyMap<number, TeamEventMetrics>;
  assets: AssetStore;
  highlighted: ReadonlySet<number>;
  drafted: ReadonlySet<number> | null;
  onOpenTeam?: (teamNumber: number) => void;
}) {
  const { hovered, pinned, show, hide, unpin } = useTeamHover();
  const points = teams
    .map((team) => ({
      team,
      opr: oprOf(team),
      consistency: stats.get(team.teamNumber)?.consistency ?? null,
    }))
    .filter((point): point is { team: TeamStrength; opr: number; consistency: number } =>
      point.team.hasOpr && point.consistency !== null,
    );

  if (points.length === 0) {
    return (
      <p className="empty">
        No team has two scored matches yet, so there is no consistency to compare against OPR.
      </p>
    );
  }

  const mostOpr = Math.max(1, ...points.map((point) => point.opr));
  // Narrower than the plot on purpose: the chips are wide, and one at either end has to stay inside.
  const place = (fraction: number) => 6 + Math.min(1, Math.max(0, fraction)) * 84;

  // Two teams close together would hide each other, so a chip that lands on one already placed steps
  // away by a few percent: still beside its own numbers, but readable.
  const spots: { x: number; y: number }[] = [];
  const laid: { x: number; y: number }[] = [];
  for (const point of points) {
    const x = place(point.opr / mostOpr);
    let y = place(point.consistency / 100);
    for (let step = 0; step < 14; step += 1) {
      const clash = spots.some((spot) => Math.abs(spot.x - x) < 9.5 && Math.abs(spot.y - y) < 9.5);
      if (!clash) break;
      y = Math.min(94, Math.max(6, y + (y > 60 ? -7.5 : 7.5)));
    }
    spots.push({ x, y });
    laid.push({ x, y });
  }

  return (
    <figure className="scatter">
      <div
        className="scatter__plot"
        role="group"
        aria-label={`OPR against consistency for ${points.length} teams`}
      >
        <span className="scatter__grid scatter__grid--half" aria-hidden="true" />
        <span className="scatter__grid scatter__grid--half-y" aria-hidden="true" />
        {points.map(({ team, opr, consistency }, at) => (
          <button
            key={team.teamNumber}
            type="button"
            className={[
              'scatter__point',
              highlighted.has(team.teamNumber) ? 'scatter__point--on' : '',
              drafted?.has(team.teamNumber) ? 'scatter__point--drafted' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={{ left: `${laid[at]?.x ?? 0}%`, bottom: `${laid[at]?.y ?? 0}%` }}
            aria-label={`Team ${team.teamNumber}, ${fmtPoints(opr)} OPR, ${Math.round(
              consistency,
            )} percent consistency`}
            onClick={() => onOpenTeam?.(team.teamNumber)}
            onMouseEnter={(event) => show(team, event.currentTarget)}
            onMouseLeave={hide}
            onFocus={(event) => show(team, event.currentTarget)}
            onBlur={hide}
          >
            <TeamLogo teamNumber={team.teamNumber} assets={assets} />
            <span className="scatter__num">{team.teamNumber}</span>
          </button>
        ))}
        <span className="scatter__tick scatter__tick--top" aria-hidden="true">
          100%
        </span>
        <span className="scatter__tick scatter__tick--mid" aria-hidden="true">
          50%
        </span>
        <span className="scatter__tick" aria-hidden="true">
          0%
        </span>
      </div>
      <div className="scatter__axes" aria-hidden="true">
        <span>OPR 0</span>
        <span>{fmtPoints(mostOpr)} OPR</span>
      </div>
      <figcaption className="charts__hint">
        Each chip is a team, with its logo and number. Further right is more OPR, higher is steadier;
        the pick of the field sits top right. Hover a chip for the team&apos;s numbers, or click it to
        open the team page.
      </figcaption>
      <TeamSummary
        state={hovered}
        pinned={pinned}
        onClose={unpin}
        hint="Click to open the team page"
      />
    </figure>
  );
}

/**
 * One bar per team: the ranking read as a race to the top, or OPR read as size. Logos and numbers
 * stay on every row so a bar can be traced back to a robot without reading the list beside it.
 */
export function TeamRankChart({
  teams,
  allTeams,
  views,
  assets,
  highlightTeams,
  draftedTeams = [],
  drafting = false,
  onOpenTeam,
  onClose,
}: CommonProps & {
  teams: readonly TeamStrength[];
  /** The whole field, so the story can rank every team even when the list is filtered. */
  allTeams?: readonly TeamStrength[];
  views?: readonly MatchView[];
}) {
  const [metric, setMetric] = useState<Metric>('rank');
  const highlighted = useMemo(() => new Set(highlightTeams), [highlightTeams]);
  const drafted = useMemo(() => (drafting ? new Set(draftedTeams) : null), [draftedTeams, drafting]);

  // Consistency and the radar numbers are read from the recorded matches, not from the OPR table.
  const stats = useMemo(
    () => teamEventMetrics(views ?? [], teams.map((team) => team.teamNumber)),
    [views, teams],
  );

  const rows = useMemo(() => {
    const list = [...teams];
    if (metric === 'rank') {
      list.sort(
        (a, b) =>
          (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY) ||
          a.teamNumber - b.teamNumber,
      );
    } else if (metric === 'consistency') {
      list.sort(
        (a, b) =>
          (stats.get(b.teamNumber)?.consistency ?? -1) - (stats.get(a.teamNumber)?.consistency ?? -1) ||
          a.teamNumber - b.teamNumber,
      );
    } else {
      list.sort((a, b) => oprOf(b) - oprOf(a) || a.teamNumber - b.teamNumber);
    }
    return list;
  }, [teams, metric, stats]);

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

  const title =
    metric === 'rank'
      ? 'Ranking points, in ranking order'
      : metric === 'opr'
        ? 'OPR, largest first'
        : metric === 'consistency'
          ? 'Consistency, steadiest first'
          : metric === 'tiers'
            ? 'OPR tier list'
            : metric === 'scatter'
              ? 'OPR against consistency'
              : 'Rank, match by match';

  const hint =
    metric === 'rank'
      ? 'Bars are the ranking points each team has banked, drawn in the official order — the biggest haul reaches the end. Tap a team for its page.'
      : metric === 'opr'
        ? 'Bars are OPR total (auto + teleop) against the strongest team here. Tap a team for its page.'
        : metric === 'consistency'
          ? 'Bars are how little a team’s score moved from match to match: 100% means its alliances posted the same non-penalty points every time it played, a low number means the results swung. Only played matches count, and a team needs two before it can be scored.'
          : metric === 'tiers'
            ? 'Each band holds the teams whose OPR is that share of the event’s best, strongest first. Hover a card for that team’s numbers; click it to open its page.'
            : metric === 'scatter'
              ? 'Consistency against OPR: further right is a bigger score, higher is a steadier one. The teams worth drafting sit top right.'
              : 'Each line is a team’s rank after each qualification match, computed from the published scores — ranking points, then non-penalty points, then team number. Bonus points the source leaves out can put a team a place off the official table; playoffs and surrogate outings do not count.';

  return (
    <div className="detail detail--enter charts">
      <ChartsHead title={title} hint={hint} onClose={onClose} />

      <div className="segmented charts__switch" role="group" aria-label="Which chart">
        {CHART_OPTIONS.map((option) => (
          <button
            key={option.metric}
            type="button"
            className={
              metric === option.metric
                ? 'segmented__option segmented__option--active'
                : 'segmented__option'
            }
            aria-pressed={metric === option.metric}
            onClick={() => setMetric(option.metric)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {metric === 'story' ? (
        <TeamRankStory
          views={views ?? []}
          teams={allTeams && allTeams.length > 0 ? allTeams : teams}
          assets={assets}
          highlightTeams={highlightTeams}
          draftedTeams={draftedTeams}
          drafting={drafting}
          onOpenTeam={onOpenTeam}
        />
      ) : metric === 'tiers' ? (
        <TierList
          teams={rows}
          assets={assets}
          highlighted={highlighted}
          drafted={drafted}
          onOpenTeam={onOpenTeam}
        />
      ) : metric === 'scatter' ? (
        <ConsistencyScatter
          teams={rows}
          stats={stats}
          assets={assets}
          highlighted={highlighted}
          drafted={drafted}
          onOpenTeam={onOpenTeam}
        />
      ) : (
        <ul className="charts__rows">
          {rows.map((team) => {
            const opr = oprOf(team);
            const consistency = stats.get(team.teamNumber)?.consistency ?? null;
            const share =
              metric === 'rank'
                ? team.rp === null
                  ? 0
                  : (team.rp / maxRp) * 100
                : metric === 'consistency'
                  ? (consistency ?? 0)
                  : (opr / maxOpr) * 100;
            const value =
              metric === 'rank'
                ? team.rp === null
                  ? '—'
                  : fmtPoints(team.rp)
                : metric === 'consistency'
                  ? consistency === null
                    ? '—'
                    : `${Math.round(consistency)}%`
                  : team.hasOpr
                    ? fmtPoints(opr)
                    : '—';
            return (
              <TeamRow
                key={team.teamNumber}
                team={team}
                rank={metric === 'rank' && team.rank !== null ? `#${team.rank}` : ''}
                share={share}
                value={value}
                assets={assets}
                highlighted={highlighted.has(team.teamNumber)}
                drafted={Boolean(drafted?.has(team.teamNumber))}
                onOpenTeam={onOpenTeam}
              />
            );
          })}
        </ul>
      )}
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
