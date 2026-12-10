import { SCORE_ACTIONS, countAt, type ScorePhase, type SideTally } from '../lib/scoring';

const PHASES: { phase: ScorePhase; title: string; kicker: string }[] = [
  { phase: 'auto', title: 'Autonomous', kicker: 'Auto' },
  { phase: 'teleop', title: 'Driver', kicker: 'Driver' },
  { phase: 'foul', title: 'Fouls committed', kicker: 'Fouls' },
];

/**
 * What was counted for one alliance, grouped by period. `compact` puts each period on a single line
 * with the short names (`Driver  Tip 9 · Hive 2 · Garden 4`), which is what the board uses; the
 * roomier form lists one count per row for a match's dialog.
 */
export function ScoreBreakdown({ tally, compact = false }: { tally: SideTally; compact?: boolean }) {
  const groups = PHASES.map(({ phase, title, kicker }) => ({
    phase,
    title,
    kicker,
    rows: SCORE_ACTIONS.filter((action) => action.phase === phase && countAt(tally, action.path) > 0),
  })).filter((group) => group.rows.length > 0);

  if (groups.length === 0) {
    return <p className="score__detail-empty">Nothing counted yet.</p>;
  }

  if (compact) {
    return (
      <div className="score__detail score__detail--inline">
        {groups.map((group) => (
          <p className="score__detail-line" key={group.phase}>
            <span className="score__detail-kicker">{group.kicker}</span>
            <span className="score__detail-counts">
              {group.rows.map((action) => (
                <span className="score__detail-item" key={action.path}>
                  {action.short}
                  <span className="score__detail-count">{countAt(tally, action.path)}</span>
                </span>
              ))}
            </span>
          </p>
        ))}
      </div>
    );
  }

  return (
    <div className="score__detail">
      {groups.map((group) => (
        <section className="score__detail-group" key={group.phase}>
          <p className="score__detail-title">{group.title}</p>
          {group.rows.map((action) => (
            <p className="score__detail-row" key={action.path}>
              <span className="score__detail-label">{action.label}</span>
              <span className="score__detail-count">{countAt(tally, action.path)}</span>
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}
