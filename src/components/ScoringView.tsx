import { useState } from 'react';
import { ScoreBoard } from './ScoreBoard';
import { ScoreConsole } from './ScoreConsole';
import { ScoreStats } from './ScoreStats';
import { cleanRoom, newRoomCode, type Side } from '../lib/scoring';
import type { AssetStore } from '../lib/assets';

interface Props {
  room: string | null;
  side: Side | null;
  /** True for the room's stats page rather than the board. */
  stats: boolean;
  /** Team logos from the shared library, shown beside the numbers that have one. */
  assets: AssetStore;
  /** Opens a room, or a scorer inside it, by putting it in the URL; null goes back to the room list. */
  onOpen: (room: string | null, side: Side | null) => void;
  /** Swaps between the board and the room's stats page, keeping the room in the URL. */
  onStats: (stats: boolean) => void;
  onBack: () => void;
}

/** Where a match is started: one code, and the three links that hang off it. */
function ScoreStart({ onOpen, onBack }: { onOpen: Props['onOpen']; onBack: () => void }) {
  const [code, setCode] = useState('');

  return (
    <main className="score score--start">
      <header className="score__top">
        <div>
          <button type="button" className="button button--ghost button--small" onClick={onBack}>
            ← Back
          </button>
          <h1 className="score__title">Live scorer</h1>
          <p className="score__hint">
            A room keeps one match: a red scorer, a blue scorer and a board, each opened on any device.
            Start a room and send each scorekeeper its link.
          </p>
        </div>
      </header>

      <div className="score__start">
        <button
          type="button"
          className="button"
          onClick={() => onOpen(newRoomCode(), null)}
        >
          Start a match
        </button>
        <form
          className="score__join"
          onSubmit={(event) => {
            event.preventDefault();
            const room = cleanRoom(code);
            if (room) onOpen(room, null);
          }}
        >
          <label htmlFor="room-code">Or open a room</label>
          <input
            id="room-code"
            value={code}
            placeholder="Room code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={12}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
          <button type="submit" className="button button--ghost" disabled={cleanRoom(code) === ''}>
            Open
          </button>
        </form>
      </div>
    </main>
  );
}

/** The `#/score` routes: the board, a scorer, the room's stats page, or the page that starts one. */
export function ScoringView({ room, side, stats, assets, onOpen, onStats, onBack }: Props) {
  if (!room) return <ScoreStart onOpen={onOpen} onBack={onBack} />;
  if (stats && !side) {
    return (
      <ScoreStats
        room={room}
        assets={assets}
        onBoard={() => onStats(false)}
        onBack={() => onOpen(null, null)}
      />
    );
  }
  if (side) {
    return (
      <ScoreConsole
        room={room}
        side={side}
        assets={assets}
        onBoard={() => onOpen(room, null)}
        onSwitch={(next) => onOpen(room, next)}
      />
    );
  }
  return (
    <ScoreBoard
      room={room}
      assets={assets}
      onOpen={(next) => onOpen(room, next)}
      onBack={() => onOpen(null, null)}
      onStats={() => onStats(true)}
    />
  );
}
