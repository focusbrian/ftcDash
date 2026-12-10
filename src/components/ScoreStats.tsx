import { useMemo, useState } from 'react';
import { useLiveScore } from '../hooks/useLiveScore';
import { MatchBreakdown } from './MatchBreakdown';
import { Modal } from './Modal';
import { TeamChips } from './TeamChips';
import { roomStats, winRate, type MatchLine, type Side, type TeamStat } from '../lib/scoring';
import { roomOpr } from '../lib/opr';
import { fmtPoints, fmtTime } from '../lib/format';
import type { AssetStore } from '../lib/assets';

interface Props {
  room: string;
  assets: AssetStore;
  /** Back to the board for this room. */
  onBoard: () => void;
  /** Back to the room list. */
  onBack: () => void;
}

type SortKey = 'team' | 'matches' | 'win' | 'opr' | 'avg' | 'best' | 'tips' | 'tipsPerMatch';

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: 'team', label: 'Team', numeric: false },
  { key: 'matches', label: 'Matches', numeric: true },
  { key: 'win', label: 'Win %', numeric: true },
  { key: 'opr', label: 'OPR', numeric: true },
  { key: 'avg', label: 'Avg', numeric: true },
  { key: 'best', label: 'Best', numeric: true },
  { key: 'tips', label: 'Tips', numeric: true },
  { key: 'tipsPerMatch', label: 'Tips / match', numeric: true },
];

/** A team's line, with the OPR the room's finished matches give it (null when it has none). */
interface TeamRow extends TeamStat {
  opr: number | null;
}

function sideName(side: Side): string {
  return side === 'red' ? 'red alliance' : 'blue alliance';
}

/** The value a team row is sorted by; a team with nothing decided sorts below every one that has. */
function sortValue(stat: TeamRow, key: SortKey): number {
  switch (key) {
    case 'team':
      return stat.team;
    case 'matches':
      return stat.matches;
    case 'win':
      return winRate(stat) ?? -1;
    case 'opr':
      return stat.opr ?? -1;
    case 'avg':
      return stat.points / stat.matches;
    case 'best':
      return stat.best;
    case 'tips':
      return stat.tips;
    case 'tipsPerMatch':
      return stat.tips / stat.matches;
  }
}

/**
 * The room as one page to send round: every match with both alliances, the best single-alliance
 * scores, the most hive tips in a match, and what each team has done. It reads the same room as the
 * board, so it follows a match that is still being scored.
 */
export function ScoreStats({ room, assets, onBoard, onBack }: Props) {
  const { state, status, error } = useLiveScore(room);
  const stats = useMemo(() => roomStats(state), [state]);
  const [copied, setCopied] = useState(false);
  const [openMatch, setOpenMatch] = useState<MatchLine | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'avg', desc: true });

  // The OPR fit uses the finished matches only: a half still being scored would move every rating.
  const opr = useMemo(
    () =>
      roomOpr(
        stats.matches
          .filter((line) => !line.live)
          .flatMap((line) => [
            { teams: line.teams.red, score: line.points.red },
            { teams: line.teams.blue, score: line.points.blue },
          ]),
      ),
    [stats.matches],
  );

  const teams = useMemo(() => {
    const rows = stats.teams.map((stat) => ({ ...stat, opr: opr.values.get(stat.team) ?? null }));
    rows.sort((a, b) => (sortValue(a, sort.key) - sortValue(b, sort.key)) * (sort.desc ? -1 : 1));
    return rows;
  }, [stats.teams, opr, sort]);

  const sortBy = (key: SortKey) => {
    setSort((current) =>
      current.key === key ? { key, desc: !current.desc } : { key, desc: key !== 'team' },
    );
  };

  const copy = async () => {
    const link = `${window.location.origin}${window.location.pathname}#/score/${room}/stats`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className="score stats">
      <header className="score__top">
        <div>
          <button type="button" className="button button--ghost button--small" onClick={onBoard}>
            ← Back to board
          </button>
          <h1 className="score__title">Room stats</h1>
          <p className="score__room">
            Room <strong>{room}</strong>
            <span className={`score__live score__live--${status}`}>
              {status === 'live' ? 'live' : status === 'loading' ? 'connecting…' : 'retrying…'}
            </span>
          </p>
        </div>
        <div className="stats__share">
          <div className="stats__share-buttons">
            <button type="button" className="button button--ghost button--small" onClick={() => void copy()}>
              {copied ? 'Link copied' : 'Copy link'}
            </button>
            <button type="button" className="button button--ghost button--small" onClick={onBack}>
              All rooms
            </button>
          </div>
          <p className="score__hint">
            Send this page&apos;s link: it lists the room&apos;s matches, best scores and team numbers.
          </p>
        </div>
      </header>

      {error ? <p className="score__error">{error}</p> : null}

      {stats.matches.length === 0 ? (
        <p className="empty">
          Nothing scored in this room yet. A match shows up here as soon as either scorer taps something.
        </p>
      ) : (
        <>
          <section className="stats__card">
            <h2 className="score__history-head">
              Matches<span>{stats.matches.length}</span>
            </h2>
            <div className="stats__scroll">
              <table className="stats__table">
                <thead>
                  <tr>
                    <th scope="col">Match</th>
                    <th scope="col">Red</th>
                    <th scope="col" className="stats__col-score">
                      Score
                    </th>
                    <th scope="col" className="stats__col-score">
                      Score
                    </th>
                    <th scope="col">Blue</th>
                    <th scope="col">Tips</th>
                    <th scope="col">Ended</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.matches.map((line, index) => (
                    <tr
                      key={`${line.label}-${line.finishedAt ?? 'live'}-${index}`}
                      className="stats__row"
                      onClick={() => setOpenMatch(line)}
                    >
                      <th scope="row">
                        <button
                          type="button"
                          className="stats__open"
                          title="Show every count in this match"
                          onClick={() => setOpenMatch(line)}
                        >
                          {line.label}
                          {line.live ? <span className="stats__live">live</span> : null}
                        </button>
                      </th>
                      <td className="stats__teams stats__teams--red">
                        <TeamChips teams={line.teams.red} assets={assets} placeholder="—" />
                      </td>
                      <td className="stats__score stats__score--red">
                        {line.winner === 'red' ? (
                          <span className="stats__win" aria-hidden="true">
                            ▲
                          </span>
                        ) : null}
                        <span className={line.winner === 'blue' ? 'stats__score-lost' : undefined}>
                          {fmtPoints(line.points.red)}
                        </span>
                      </td>
                      <td className="stats__score stats__score--blue">
                        {line.winner === 'blue' ? (
                          <span className="stats__win" aria-hidden="true">
                            ▲
                          </span>
                        ) : null}
                        <span className={line.winner === 'red' ? 'stats__score-lost' : undefined}>
                          {fmtPoints(line.points.blue)}
                        </span>
                      </td>
                      <td className="stats__teams stats__teams--blue">
                        <TeamChips teams={line.teams.blue} assets={assets} placeholder="—" />
                      </td>
                      <td className="stats__tips">
                        <span className="stats__tip stats__tip--red">{line.tips.red}</span>
                        <span className="stats__tip-sep">/</span>
                        <span className="stats__tip stats__tip--blue">{line.tips.blue}</span>
                      </td>
                      <td className="stats__at">{line.live ? 'in play' : fmtTime(line.finishedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="stats__note">Tap a match for every count both alliances recorded.</p>
          </section>

          <div className="stats__pair">
            <section className="stats__card">
              <h2 className="score__history-head">Highest scores</h2>
              <ol className="stats__leaders">
                {stats.topScores.map((leader, index) => (
                  <li key={`${leader.label}-${leader.side}-${index}`} className="stats__leader">
                    <span className={`stats__leader-value stats__leader-value--${leader.side}`}>
                      {fmtPoints(leader.points)}
                    </span>
                    <span className={`stats__teams stats__teams--${leader.side}`}>
                      <TeamChips teams={leader.teams} assets={assets} placeholder="no teams" />
                    </span>
                    <span className="stats__leader-where">
                      {leader.label} · {sideName(leader.side)}
                      {leader.live ? ' · in play' : ''}
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="stats__card">
              <h2 className="score__history-head">Most tips</h2>
              {stats.topTips.length === 0 ? (
                <p className="empty">No hive tips counted yet.</p>
              ) : (
                <ol className="stats__leaders">
                  {stats.topTips.map((leader, index) => (
                    <li key={`${leader.label}-${leader.side}-${index}`} className="stats__leader">
                      <span className={`stats__leader-value stats__leader-value--${leader.side}`}>
                        {leader.tips}
                      </span>
                      <span className={`stats__teams stats__teams--${leader.side}`}>
                        <TeamChips teams={leader.teams} assets={assets} placeholder="no teams" />
                      </span>
                      <span className="stats__leader-where">
                        {leader.label} · {sideName(leader.side)}
                        {leader.live ? ' · in play' : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <section className="stats__card">
            <h2 className="score__history-head">
              Team statistics<span>{teams.length}</span>
            </h2>
            {teams.length === 0 ? (
              <p className="empty">No team numbers were put on the scorers, so there is nothing per team yet.</p>
            ) : (
              <div className="stats__scroll">
                <table className="stats__table stats__table--teams">
                  <thead>
                    <tr>
                      {COLUMNS.map((column) => {
                        const active = sort.key === column.key;
                        return (
                          <th
                            key={column.key}
                            scope="col"
                            className={column.numeric ? 'stats__col-sort stats__col-num' : 'stats__col-sort'}
                            aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}
                          >
                            <button
                              type="button"
                              className={active ? 'stats__sort stats__sort--active' : 'stats__sort'}
                              onClick={() => sortBy(column.key)}
                            >
                              {column.label}
                              <span className="stats__sort-mark" aria-hidden="true">
                                {active ? (sort.desc ? '▾' : '▴') : ''}
                              </span>
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {teams.map((stat) => {
                      const rate = winRate(stat);
                      return (
                        <tr key={stat.team}>
                          <th scope="row">
                            <span className="stats__label">
                              <TeamChips teams={[stat.team]} assets={assets} />
                            </span>
                          </th>
                          <td className="stats__num">{stat.matches}</td>
                          <td className="stats__num">
                            {rate === null ? '—' : `${Math.round(rate * 100)}%`}
                            <span className="stats__record">
                              {stat.wins}-{stat.losses}
                              {stat.ties > 0 ? `-${stat.ties}` : ''}
                            </span>
                          </td>
                          <td className="stats__num stats__num--opr">
                            {stat.opr === null ? '—' : fmtPoints(stat.opr)}
                          </td>
                          <td className="stats__num">{fmtPoints(stat.points / stat.matches)}</td>
                          <td className="stats__num stats__num--best">{fmtPoints(stat.best)}</td>
                          <td className="stats__num">{stat.tips}</td>
                          <td className="stats__num">{fmtPoints(stat.tips / stat.matches)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="stats__note">
              Points are the alliance&apos;s, not the robot&apos;s: the scorer counts for a half, so a
              team&apos;s average is what its alliances posted while it was on them. Win % counts the
              finished matches only, with the record beside it, and OPR is the least-squares fit of those
              same scores — what each team added to the alliances it played on.
            </p>
          </section>
        </>
      )}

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
            finishedAt={openMatch.finishedAt}
            red={openMatch.red}
            blue={openMatch.blue}
            assets={assets}
          />
        </Modal>
      ) : null}
    </main>
  );
}
