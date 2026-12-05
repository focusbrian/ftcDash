import type { SeasonOprHistory } from '../hooks/useTeamOprHistory';
import { fmtPoints } from '../lib/format';
import { seasonOprHighlights } from '../lib/seasonOpr';

export function OprHighlights({ history }: { history: SeasonOprHistory }) {
  const { current, highest } = seasonOprHighlights(history.points);
  const unavailable = history.status === 'loading'
    ? 'Loading…'
    : history.status === 'error'
      ? 'Unavailable'
      : 'No published OPR';

  return (
    <dl className="opr-highlights" aria-label="Season OPR highlights">
      {([
        ['Current OPR', current],
        ['Highest season OPR', highest],
      ] as const).map(([label, point]) => (
        <div className="opr-highlights__item" key={label}>
          <dt>{label}</dt>
          <dd>
            {point && point.kind !== 'unavailable' ? (
              <>
                <strong>{fmtPoints(point.total)}</strong>
                <span>{point.name}{point.kind === 'prior' ? ` (${point.season} season)` : ''}</span>
              </>
            ) : unavailable}
          </dd>
        </div>
      ))}
    </dl>
  );
}
