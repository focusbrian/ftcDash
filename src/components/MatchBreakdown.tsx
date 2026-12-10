import { Confetti } from './Confetti';
import { ScoreBreakdown } from './ScoreBreakdown';
import { TeamChips } from './TeamChips';
import { emptyLiveScore, matchScores, winnerOf, type Side, type SideTally } from '../lib/scoring';
import type { AssetStore } from '../lib/assets';
import { fmtPoints, fmtTime } from '../lib/format';

/** One alliance's column in a match's breakdown: who played, the total, and every count. */
function BreakdownSide({
  red,
  blue,
  side,
  assets,
  winner,
}: {
  red: SideTally;
  blue: SideTally;
  side: Side;
  assets: AssetStore;
  winner: Side | null;
}) {
  const scores = matchScores({ ...emptyLiveScore(''), red, blue });
  const tally = side === 'red' ? red : blue;
  const total = side === 'red' ? scores.red : scores.blue;
  return (
    <section className={`breakdown__side breakdown__side--${side}`}>
      {winner === side ? <Confetti tone={side} /> : null}
      <p className="breakdown__title">{side === 'red' ? 'Red alliance' : 'Blue alliance'}</p>
      <TeamChips teams={tally.teams} assets={assets} placeholder="No teams" />
      <p className="breakdown__total">{fmtPoints(total)}</p>
      <ScoreBreakdown tally={tally} />
    </section>
  );
}

/**
 * A match's detail, both alliances side by side: what the board's past-match dialog shows, and what
 * tapping a match on the room's stats page opens. A match still being scored says so instead of
 * claiming an end time, and only a finished match celebrates its winner.
 */
export function MatchBreakdown({
  label,
  finishedAt,
  red,
  blue,
  assets,
}: {
  label: string;
  /** Null for the match still on the board. */
  finishedAt: string | null;
  red: SideTally;
  blue: SideTally;
  assets: AssetStore;
}) {
  const ended = finishedAt ? `Ended ${fmtTime(finishedAt)} · ` : `${label || 'This match'} is still being scored · `;
  const scores = matchScores({ ...emptyLiveScore(''), red, blue });
  const winner = finishedAt === null ? null : winnerOf(scores.red, scores.blue);
  return (
    <>
      <p className="breakdown__head">{ended}every count this room recorded, both alliances.</p>
      <div className="breakdown">
        <BreakdownSide red={red} blue={blue} side="red" assets={assets} winner={winner} />
        <BreakdownSide red={red} blue={blue} side="blue" assets={assets} winner={winner} />
      </div>
    </>
  );
}
