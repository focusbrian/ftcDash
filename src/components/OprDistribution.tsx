import { useMemo } from 'react';
import { fmtPoints } from '../lib/format';
import type { EventData, TeamStrength } from '../types';

/** How many columns the histogram is cut into; a competition's field is 20-40 teams, so a dozen. */
const BINS = 12;

const oprOf = (team: TeamStrength): number =>
  Math.max(0, team.oprAuto) + Math.max(0, team.oprTeleop);

/**
 * The spread of OPR totals across the event, with this team marked on it: a histogram shows whether
 * the event is a long tail or a tight pack, and where in that shape this robot sits.
 */
export function OprDistribution({
  event,
  team,
  compact = false,
}: {
  event: EventData;
  team: TeamStrength;
  /** Drops the title (a surrounding row names it) but keeps the field size in the caption. */
  compact?: boolean;
}) {
  const totals = useMemo(
    () => [...event.teams.values()].filter((entry) => entry.hasOpr).map(oprOf),
    [event.teams],
  );
  const value = oprOf(team);

  if (!team.hasOpr || totals.length < 2) {
    return (
      <div className="spark">
        {compact ? null : (
          <div className="spark__head">
            <span className="spark__title">OPR at this event</span>
          </div>
        )}
        <p className="spark__empty">No OPR published for this event yet</p>
      </div>
    );
  }

  const min = Math.min(...totals);
  const max = Math.max(...totals);
  const span = Math.max(1e-6, max - min);
  const step = span / BINS;
  const counts = new Array<number>(BINS).fill(0);
  for (const total of totals) {
    const at = Math.min(BINS - 1, Math.max(0, Math.floor((total - min) / step)));
    counts[at] = (counts[at] ?? 0) + 1;
  }
  const peak = Math.max(1, ...counts);
  const mine = Math.min(BINS - 1, Math.max(0, Math.floor((value - min) / step)));
  const ahead = totals.filter((total) => total > value + 1e-9).length;
  const place = ahead + 1;
  const behind = totals.length - ahead - 1;
  const marker = ((value - min) / span) * 100;

  return (
    <div className="spark oprdist">
      <div className={compact ? 'spark__head spark__head--compact' : 'spark__head'}>
        {compact ? null : <span className="spark__title">OPR at this event</span>}
        <span className="spark__caption">
          {totals.length} team{totals.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="oprdist__plot">
        <span
          className="oprdist__flag"
          style={{
            left: `${marker}%`,
            // Keep the pill inside the card at both ends instead of half-overhanging it.
            transform: `translateX(${marker < 10 ? '2px' : marker > 90 ? 'calc(-100% - 2px)' : '-50%'})`,
          }}
        >
          {fmtPoints(value)}
        </span>
        <div
          className="oprdist__bars"
          role="img"
          aria-label={`${totals.length} teams from ${fmtPoints(min)} to ${fmtPoints(
            max,
          )} OPR; team ${team.teamNumber} is ${fmtPoints(value)}, ${place} of ${totals.length}`}
        >
          {counts.map((count, at) => (
            <span
              key={at}
              className={
                at === mine
                  ? 'oprdist__bar oprdist__bar--on'
                  : count === 0
                    ? 'oprdist__bar oprdist__bar--empty'
                    : 'oprdist__bar'
              }
              style={{ height: count === 0 ? undefined : `${(count / peak) * 100}%` }}
              title={`${fmtPoints(min + at * step)}–${fmtPoints(min + (at + 1) * step)} OPR · ${count} team${
                count === 1 ? '' : 's'
              }`}
            />
          ))}
        </div>
        <span className="oprdist__marker" style={{ left: `${marker}%` }} aria-hidden="true" />
      </div>

      <div className="spark__legend">
        <span className="spark__key">
          <span className="spark__swatch oprdist__swatch oprdist__swatch--team" />
          This team
          <strong>{fmtPoints(value)}</strong>
        </span>
        <span className="spark__key">
          <span className="spark__swatch oprdist__swatch oprdist__swatch--field" />
          Field
          <strong>{`${fmtPoints(min)}–${fmtPoints(max)}`}</strong>
        </span>
      </div>

      <p className="spark__note">
        {place === 1
          ? `Highest OPR at this event, ahead of ${behind} other team${behind === 1 ? '' : 's'}.`
          : `${ordinal(place)} of ${totals.length} by OPR total — ahead of ${behind} team${
              behind === 1 ? '' : 's'
            }.`}
      </p>
    </div>
  );
}

function ordinal(value: number): string {
  const suffix =
    value % 100 >= 11 && value % 100 <= 13
      ? 'th'
      : value % 10 === 1
        ? 'st'
        : value % 10 === 2
          ? 'nd'
          : value % 10 === 3
            ? 'rd'
            : 'th';
  return `${value}${suffix}`;
}
