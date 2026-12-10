import { useEffect, useState } from 'react';
import { useScoreConsole } from '../hooks/useScoreConsole';
import { countAt, foulPointsGiven, SCORE_ACTIONS, tallyPoints, type ScoreAction, type ScorePhase, type Side } from '../lib/scoring';
import type { AssetStore } from '../lib/assets';
import { fmtPoints } from '../lib/format';

interface Props {
  room: string;
  side: Side;
  assets: AssetStore;
  onBoard: () => void;
  onSwitch: (side: Side) => void;
}

const GROUPS: { phase: ScorePhase; title: string; hint: string }[] = [
  { phase: 'auto', title: 'Autonomous', hint: 'First 30 seconds' },
  { phase: 'teleop', title: 'Driver controlled', hint: 'Hive, flowers, garden, park' },
  { phase: 'foul', title: 'Fouls committed', hint: 'These points go to the other alliance' },
];

/** One action as a big tap target, with the count it has reached and a way back. */
function ActionButton({ action, count, onAdd }: { action: ScoreAction; count: number; onAdd: (delta: number) => void }) {
  return (
    <div className={count > 0 ? 'action action--on' : 'action'}>
      <button type="button" className="action__tap" onClick={() => onAdd(1)} aria-label={`Add ${action.label}`}>
        <span className="action__label">{action.label}</span>
        <span className="action__points">+{action.points}</span>
        {action.note ? <span className="action__note">{action.note}</span> : null}
      </button>
      <span className="action__count" aria-label={`${count} counted`}>
        {count}
      </span>
      <button
        type="button"
        className="action__minus"
        onClick={() => onAdd(-1)}
        disabled={count === 0}
        aria-label={`Remove ${action.label}`}
      >
        −
      </button>
    </div>
  );
}

/**
 * One alliance's two team numbers. They are typed into a form and sent together with **Set teams**, so
 * a half-typed number never reaches the board; the logo beside each comes from the shared library.
 */
function TeamInputs({
  teams,
  assets,
  onSubmit,
}: {
  teams: (number | null)[];
  assets: AssetStore;
  onSubmit: (teams: (number | null)[]) => void;
}) {
  const [draft, setDraft] = useState<string[]>(() => teams.map((team) => (team ? String(team) : '')));
  const first = teams[0];
  const second = teams[1];

  // The room's team numbers win when they change underneath us (a reload, or the board adopting a half).
  useEffect(() => {
    setDraft([first ? String(first) : '', second ? String(second) : '']);
  }, [first, second]);

  const next = draft.map((value) => (value === '' ? null : Number(value)));
  const dirty = (next[0] ?? null) !== (first ?? null) || (next[1] ?? null) !== (second ?? null);

  return (
    <form
      className="console__teams"
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty) onSubmit(next);
      }}
    >
      {[0, 1].map((index) => {
        const team = next[index];
        const logo = team === null ? undefined : assets[String(team)]?.logo;
        return (
          <label key={index} className="console__team">
            <span>Team {index + 1}</span>
            <span className="console__team-field">
              {logo ? <img className="console__team-logo" src={logo} alt="" /> : null}
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={6}
                placeholder={index === 0 ? '10136' : '7045'}
                value={draft[index] ?? ''}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
                  setDraft((current) => current.map((value, at) => (at === index ? digits : value)));
                }}
              />
            </span>
          </label>
        );
      })}
      <button type="submit" className="button button--small" disabled={!dirty}>
        Set teams
      </button>
    </form>
  );
}

/** The scorekeeper's page: one alliance, every scoring action, each tap saved to the room. */
export function ScoreConsole({ room, side, assets, onBoard, onSwitch }: Props) {
  const console = useScoreConsole(room, side);
  const total = tallyPoints(console.tally);
  const committed = foulPointsGiven(console.tally);
  const other: Side = side === 'red' ? 'blue' : 'red';

  const saved =
    console.status === 'offline'
      ? 'Offline — your counts are kept on this device'
      : console.save === 'error'
        ? `Not saved yet — retrying${console.error ? ` (${console.error})` : ''}`
        : console.save === 'saving'
          ? 'Saving…'
          : console.save === 'saved'
            ? 'Saved'
            : '';

  return (
    <main className={`score score--console score--${side}`}>
      <header className="score__top">
        <div>
          <button type="button" className="button button--ghost button--small" onClick={onBoard}>
            ← Board
          </button>
          <h1 className="score__title">
            Scoring <span className={`score__alliance score__alliance--${side}`}>{side}</span>
          </h1>
          <p className="score__room">
            Room <strong>{room}</strong>
            {saved ? <span className="score__saved">{saved}</span> : null}
            {console.notice ? (
              <span className="score__saved score__saved--warn">{console.notice}</span>
            ) : null}
          </p>
        </div>
        <p className="score__running">
          {fmtPoints(total)}
          <span>your score</span>
        </p>
      </header>

      <TeamInputs teams={console.tally.teams} assets={assets} onSubmit={console.setTeams} />

      {console.status === 'loading' ? <p className="empty">Reading the room…</p> : null}

      {GROUPS.map((group) => (
        <section className="console__group" key={group.phase}>
          <h2 className="console__heading">
            {group.title}
            <span>{group.hint}</span>
          </h2>
          <div className="console__actions">
            {SCORE_ACTIONS.filter((action) => action.phase === group.phase).map((action) => (
              <ActionButton
                key={action.path}
                action={action}
                count={countAt(console.tally, action.path)}
                onAdd={(delta) => console.add(action.path, delta)}
              />
            ))}
          </div>
        </section>
      ))}

      <div className="console__footer">
        <button
          type="button"
          className="button button--ghost"
          onClick={console.undo}
          disabled={!console.canUndo}
        >
          Undo
        </button>
        <button
          type="button"
          className="button button--ghost"
          onClick={() => {
            if (window.confirm(`Clear the ${side} score you have counted?`)) console.clear();
          }}
        >
          Clear {side}
        </button>
        <button type="button" className="button button--ghost" onClick={() => onSwitch(other)}>
          Score {other} instead →
        </button>
        {committed > 0 ? (
          <p className="console__note">{fmtPoints(committed)} of fouls are going to {other}.</p>
        ) : null}
      </div>
    </main>
  );
}
