import { useMemo } from 'react';
import { fmtPoints } from '../lib/format';
import { teamEventMetrics, teamRadar, type RadarAxis } from '../lib/teamMetrics';
import type { MatchView } from '../lib/model';
import type { TeamStrength } from '../types';

const WIDTH = 300;
const HEIGHT = 250;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;
const RADIUS = 74;
/** Labels sit outside the rim, and this gap is what keeps them inside the viewBox. */
const LABEL_GAP = 18;
const RINGS = [0.25, 0.5, 0.75, 1] as const;
const AXES = 7;

/** Where an axis or one of its points sits, starting at the top and running clockwise. */
function place(index: number, radius: number): { x: number; y: number } {
  const angle = (Math.PI * 2 * index) / AXES - Math.PI / 2;
  return { x: CENTER_X + Math.cos(angle) * radius, y: CENTER_Y + Math.sin(angle) * radius };
}

const polygon = (radiusOf: (index: number) => number): string =>
  Array.from({ length: AXES }, (_, index) => {
    const point = place(index, radiusOf(index));
    return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(' ');

function axisValue(axis: RadarAxis): string {
  if (axis.value === null) return '—';
  if (axis.kind === 'consistency' || axis.kind === 'wins' || axis.kind === 'clean') {
    return `${Math.round(axis.value)}%`;
  }
  return fmtPoints(axis.value);
}

/**
 * The team as one shape: OPR and its two halves, average ranking points, consistency, the fouls its
 * alliances gave away and the share of its matches it won. Every axis is scaled to the best team in
 * the event, so the outline can be read against a full rim of 100.
 */
export function TeamRadar({
  team,
  views,
  field,
  compact = false,
}: {
  team: TeamStrength;
  views: readonly MatchView[];
  field: readonly TeamStrength[];
  /** Drops the title, the note and the numbers — the surrounding row or card names the chart. */
  compact?: boolean;
}) {
  const axes = useMemo(
    () =>
      teamRadar(
        team,
        teamEventMetrics(views, [...field.map((entry) => entry.teamNumber), team.teamNumber]),
        field,
      ),
    [team, views, field],
  );

  const outline = polygon((index) => (RADIUS * (axes[index]?.share ?? 0)) / 100);

  return (
    <div className={compact ? 'spark radar radar--compact' : 'spark radar'}>
      {compact ? null : (
        <div className="spark__head">
          <span className="spark__title">Team profile</span>
          <span className="spark__caption">share of the field’s best</span>
        </div>
      )}

      <svg
        className="radar__chart"
        // "Clean Matches" is the longest axis name, and it sits at the far left: the box is widened a
        // little so it never runs off the edge. A compact chart draws its names larger, so it needs
        // more room again.
        viewBox={
          compact ? `-36 -6 ${WIDTH + 72} ${HEIGHT + 12}` : `-12 -4 ${WIDTH + 24} ${HEIGHT + 8}`
        }
        role="img"
        aria-label={`Team ${team.teamNumber} on seven axes: ${axes
          .map((axis) => `${axis.label} ${axisValue(axis)}`)
          .join(', ')}`}
      >
        {RINGS.map((scale) => (
          <polygon key={scale} className="radar__ring" points={polygon(() => RADIUS * scale)} />
        ))}
        {axes.map((axis, index) => {
          const end = place(index, RADIUS);
          return (
            <line
              key={axis.label}
              className="radar__spoke"
              x1={CENTER_X}
              y1={CENTER_Y}
              x2={end.x}
              y2={end.y}
            />
          );
        })}
        <polygon className="radar__shape" points={outline} />
        {axes.map((axis, index) => {
          const dot = place(index, (RADIUS * (axis.share ?? 0)) / 100);
          return <circle key={axis.label} className="radar__dot" cx={dot.x} cy={dot.y} r={2.6} />;
        })}
        {axes.map((axis, index) => {
          const at = place(index, RADIUS + LABEL_GAP);
          const dx = at.x - CENTER_X;
          return (
            <text
              key={axis.label}
              className="radar__label"
              x={at.x}
              y={at.y}
              textAnchor={dx > 12 ? 'start' : dx < -12 ? 'end' : 'middle'}
              dominantBaseline="middle"
            >
              {axis.label}
            </text>
          );
        })}
      </svg>

      {compact ? null : (
        <>
          <p className="spark__note">Clean Matches is the share of matches with no penalties.</p>

          <ul className="radar__values">
            {axes.map((axis) => (
              <li key={axis.label}>
                <span>{axis.label}</span>
                <strong>{axisValue(axis)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
