import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { ConfirmDialog } from './ConfirmDialog';
import { MatchBreakdown } from './MatchBreakdown';
import { Modal } from './Modal';
import { ScoreBreakdown } from './ScoreBreakdown';
import { TeamChips } from './TeamChips';
import { deleteMatch, pushLabel, resetRoom } from '../api/scoring';
import { useLiveScore } from '../hooks/useLiveScore';
import {
  emptyLiveScore,
  foulPointsGiven,
  matchScores,
  winnerOf,
  type LiveScoreState,
  type MatchRecord,
  type Side,
} from '../lib/scoring';
import type { AssetStore } from '../lib/assets';
import { fmtPoints, fmtTime } from '../lib/format';

interface BoardProps {
  room: string;
  assets: AssetStore;
  onOpen: (side: Side) => void;
  /** Back to the room list, where another code can be started or opened. */
  onBack: () => void;
  /** Opens the room's sharable stats page. */
  onStats: () => void;
}

/** A scorer link as a QR code, so a phone can be pointed at the board instead of typing a URL. */
function ScorerQr({ url, label }: { url: string; label: string }) {
  const src = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    return code.createDataURL(5, 16);
  }, [url]);
  return (
    <figure className="score__qr">
      <img src={src} alt={`QR code that opens the ${label}`} width={132} height={132} />
      <figcaption>{label}</figcaption>
    </figure>
  );
}

/**
 * One past match: its label, who played (logos and alliance colour), both totals, and a tap for the
 * detail. The alliance that finished ahead keeps its colour and gets a caret; the other fades back.
 */
function PastMatch({
  record,
  assets,
  onOpen,
  onDelete,
}: {
  record: MatchRecord;
  assets: AssetStore;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const scores = matchScores({
    ...emptyLiveScore(''),
    label: record.label,
    red: record.red,
    blue: record.blue,
  });
  const winner = winnerOf(scores.red, scores.blue);
  return (
    <li className="score__past">
      <button type="button" className="score__past-open" onClick={onOpen} title="Show the score breakdown">
        <span className="score__past-label">{record.label || 'Unlabelled match'}</span>
        <span className="score__past-teams score__past-teams--red">
          <TeamChips teams={record.red.teams} assets={assets} placeholder="—" />
        </span>
        <span className={`score__past-score score__past-score--red${winner === 'blue' ? ' score__past-score--lost' : ''}`}>
          {winner === 'red' ? (
            <span className="score__past-win" aria-hidden="true">
              ▲
            </span>
          ) : null}
          {fmtPoints(scores.red)}
        </span>
        <span className="score__past-vs" aria-hidden="true">
          vs
        </span>
        <span className={`score__past-score score__past-score--blue${winner === 'red' ? ' score__past-score--lost' : ''}`}>
          {winner === 'blue' ? (
            <span className="score__past-win" aria-hidden="true">
              ▲
            </span>
          ) : null}
          {fmtPoints(scores.blue)}
        </span>
        <span className="score__past-teams score__past-teams--blue">
          <TeamChips teams={record.blue.teams} assets={assets} placeholder="—" />
        </span>
        <span className="score__past-at">{fmtTime(record.finishedAt)}</span>
      </button>
      <button
        type="button"
        className="score__past-delete"
        aria-label={`Delete ${record.label || 'this match'}`}
        title="Delete this match"
        onClick={onDelete}
      >
        ×
      </button>
    </li>
  );
}

function scorerLink(room: string, side: Side): string {
  return `${window.location.origin}${window.location.pathname}#/score/${room}/${side}`;
}

function ago(iso: string | null): string {
  if (!iso) return 'never';
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (!Number.isFinite(seconds)) return 'never';
  if (seconds < 2) return 'just now';
  if (seconds < 90) return `${seconds}s ago`;
  return `${Math.round(seconds / 60)}m ago`;
}

/** One alliance's half of the board: the total the field would post, and what it is made of. */
function SidePanel({ state, side, assets }: { state: LiveScoreState; side: Side; assets: AssetStore }) {
  const scores = matchScores(state);
  const tally = state[side];
  const own = side === 'red' ? scores.redOwn : scores.blueOwn;
  const fouls = side === 'red' ? scores.blueFouls : scores.redFouls;
  const total = side === 'red' ? scores.red : scores.blue;
  const committed = foulPointsGiven(tally);

  return (
    <section className={`score__side score__side--${side}`} aria-label={`${side} alliance score`}>
      <p className="score__kicker">{side === 'red' ? 'Red alliance' : 'Blue alliance'}</p>
      <p className="score__total">{fmtPoints(total)}</p>
      <TeamChips teams={tally.teams} assets={assets} />
      <ScoreBreakdown tally={tally} compact />
      <p className="score__meta">
        {fmtPoints(own)} scored
        {fouls > 0 ? ` · ${fmtPoints(fouls)} from the other alliance` : ''}
        {committed > 0 ? ` · ${fmtPoints(committed)} committed` : ''}
        {' · '}
        {ago(state[`${side}At`])}
      </p>
    </section>
  );
}

/** The projector page: both totals, the room code to share, and a link to each scorer. */
export function ScoreBoard({ room, assets, onOpen, onBack, onStats }: BoardProps) {
  const { state, status, error, merge } = useLiveScore(room);
  const [label, setLabel] = useState(state.label);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<Side | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<MatchRecord | null>(null);
  const [openMatch, setOpenMatch] = useState<MatchRecord | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => setLabel(state.label), [state.label]);

  const copy = async (side: Side) => {
    try {
      await navigator.clipboard.writeText(scorerLink(room, side));
      setCopied(side);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  };

  const saveLabel = async () => {
    if (label === state.label) return;
    try {
      merge(await pushLabel(room, label));
    } catch {
      // The poll will put the stored label back; nothing to shout about on a projector.
    }
  };

  const startMatch = async () => {
    setBusy(true);
    setActionError(null);
    try {
      merge(await resetRoom(room, ''));
      setConfirmNew(false);
    } catch (reason: unknown) {
      setActionError(reason instanceof Error ? reason.message : 'The match could not be started.');
    } finally {
      setBusy(false);
    }
  };

  const removeMatch = async () => {
    const record = pendingDelete;
    if (!record) return;
    setBusy(true);
    setActionError(null);
    try {
      merge(await deleteMatch(room, record.id));
      setPendingDelete(null);
    } catch (reason: unknown) {
      setActionError(reason instanceof Error ? reason.message : 'The match could not be deleted.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="score">
      <header className="score__top">
        <div>
          <button type="button" className="button button--ghost button--small" onClick={onBack}>
            ← Back
          </button>
          <h1 className="score__title">Live score</h1>
          <p className="score__room">
            Room <strong>{room}</strong>
            <span className={`score__live score__live--${status}`}>
              {status === 'live' ? 'live' : status === 'loading' ? 'connecting…' : 'retrying…'}
            </span>
          </p>
        </div>
        <div className="score__label">
          <label htmlFor="score-label">Match</label>
          <input
            id="score-label"
            value={label}
            placeholder="Q12"
            maxLength={40}
            onChange={(event) => setLabel(event.target.value)}
            onBlur={() => void saveLabel()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </div>
      </header>

      <div className="score__sides">
        <SidePanel state={state} side="red" assets={assets} />
        <div className="score__vs" aria-hidden="true">
          vs
        </div>
        <SidePanel state={state} side="blue" assets={assets} />
      </div>

      {error ? <p className="score__error">{error}</p> : null}

      <div className="score__links">
        <div className="score__link-group">
          {showQr ? <ScorerQr url={scorerLink(room, 'red')} label="Red scorer" /> : null}
          <button type="button" className="button" onClick={() => onOpen('red')}>
            Open red scorer →
          </button>
          <button type="button" className="button button--ghost" onClick={() => void copy('red')}>
            {copied === 'red' ? 'Copied' : 'Copy red link'}
          </button>
        </div>
        <div className="score__link-group">
          {showQr ? <ScorerQr url={scorerLink(room, 'blue')} label="Blue scorer" /> : null}
          <button type="button" className="button" onClick={() => onOpen('blue')}>
            Open blue scorer →
          </button>
          <button type="button" className="button button--ghost" onClick={() => void copy('blue')}>
            {copied === 'blue' ? 'Copied' : 'Copy blue link'}
          </button>
        </div>
      </div>

      <div className="score__footer">
        <button
          type="button"
          className="button button--ghost button--small"
          disabled={busy}
          onClick={() => {
            setActionError(null);
            setConfirmNew(true);
          }}
        >
          New match
        </button>
        <button
          type="button"
          className="button button--ghost button--small"
          aria-pressed={showQr}
          onClick={() => setShowQr((on) => !on)}
        >
          {showQr ? 'Hide QR codes' : 'Show QR codes'}
        </button>
        <p className="score__hint">
          Both scorer pages can be opened on any device — a phone each is the usual way. The board follows
          the room about once a second. <strong>New match</strong> files the one on the board below.
        </p>
      </div>

      <section className="score__history" aria-label="Past matches">
        <h2 className="score__history-head">
          Past matches
          {state.history.length > 0 ? <span>{state.history.length}</span> : null}
        </h2>
        {state.history.length === 0 ? (
          <p className="empty">Nothing yet — a match moves here when you start the next one.</p>
        ) : (
          <ol className="score__past-list">
            {state.history.map((record, index) => (
              <PastMatch
                key={record.id || `${record.finishedAt}-${index}`}
                record={record}
                assets={assets}
                onOpen={() => setOpenMatch(record)}
                onDelete={() => {
                  setActionError(null);
                  setPendingDelete(record);
                }}
              />
            ))}
          </ol>
        )}
        <div className="score__history-foot">
          <button type="button" className="button button--ghost button--small" onClick={onStats}>
            Room stats →
          </button>
          <p className="score__hint">
            One page with every match, the highest scores, the most tips and each team&apos;s numbers —
            send it to anyone following the room.
          </p>
        </div>
      </section>

      {openMatch ? (
        <Modal
          title={openMatch.label || 'Match breakdown'}
          wide
          onClose={() => setOpenMatch(null)}
          actions={
            <button type="button" className="button" onClick={() => setOpenMatch(null)}>
              Close
            </button>
          }
        >
          <MatchBreakdown
            label={openMatch.label}
            finishedAt={openMatch.finishedAt || null}
            red={openMatch.red}
            blue={openMatch.blue}
            assets={assets}
          />
        </Modal>
      ) : null}

      {pendingDelete ? (
        <ConfirmDialog
          title="Delete this match?"
          confirmLabel="Delete match"
          danger
          busy={busy}
          onConfirm={() => void removeMatch()}
          onCancel={() => {
            if (!busy) setPendingDelete(null);
          }}
        >
          <p>
            <strong>{pendingDelete.label || 'This match'}</strong> leaves the past-match list for good. The
            live score on the board is not touched.
          </p>
          {actionError ? <p className="modal__error">{actionError}</p> : null}
        </ConfirmDialog>
      ) : null}

      {confirmNew ? (
        <ConfirmDialog
          title="Start a new match?"
          confirmLabel={`Start match ${state.matchNumber + 1}`}
          busy={busy}
          onConfirm={() => void startMatch()}
          onCancel={() => {
            if (!busy) setConfirmNew(false);
          }}
        >
          <p>
            <strong>{state.label || 'The match on the board'}</strong> moves into Past matches, both
            alliances go back to zero, and the next one opens as{' '}
            <strong>Match {state.matchNumber + 1}</strong>.
          </p>
          {actionError ? <p className="modal__error">{actionError}</p> : null}
        </ConfirmDialog>
      ) : null}
    </main>
  );
}
