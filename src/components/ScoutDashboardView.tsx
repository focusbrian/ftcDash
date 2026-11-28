import { useEffect, useMemo, useState } from 'react';
import { accuracy, favouriteStart, type ScoutSummary } from '../api/scouting';
import { EventPicker } from './EventPicker';
import { useEventData } from '../hooks/useEventData';
import { useEventList } from '../hooks/useEventList';
import { useScoutReports } from '../hooks/useScoutReports';
import { pickDefaultEvent } from '../lib/events';
import { defaultSeason, EARLIEST_SEASON } from '../lib/route';
import type { TeamStrength } from '../types';

interface Props {
  /** The season the app is showing; the view keeps its own copy so it can be changed here. */
  season: number;
  onBack: () => void;
  backLabel?: string;
}

type Mode = 'auton' | 'teleop';

/** The four start positions, spelled out — the same labels the scouting tool writes. */
const START_LABELS: Record<string, string> = {
  ae: 'Audience E',
  aw: 'Audience W',
  be: 'Backstage E',
  bw: 'Backstage W',
};

function one(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function percent(part: number, whole: number): string {
  return whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`;
}

function average(sum: number, count: number): string {
  return count === 0 ? '—' : one(sum / count);
}

function madeMissed(made: number, missed: number, count: number): { text: string; hint: string } {
  if (count === 0) return { text: '—', hint: '' };
  const rate = accuracy(made, missed);
  return {
    text: `${average(made, count)} / ${average(missed, count)}`,
    hint: rate === null ? 'nothing attempted' : `${Math.round(rate)}% made`,
  };
}

/** Teams worth showing first: the ones with an OPR, highest first, then everyone by number. */
function orderTeams(teams: Map<number, TeamStrength>): TeamStrength[] {
  return [...teams.values()].sort((a, b) => {
    const left = a.hasOpr ? a.oprAuto + a.oprTeleop : -1;
    const right = b.hasOpr ? b.oprAuto + b.oprTeleop : -1;
    if (left !== right) return right - left;
    return a.teamNumber - b.teamNumber;
  });
}

export function ScoutDashboardView({ season, onBack, backLabel = 'Back to dashboard' }: Props) {
  const [seasonState, setSeasonState] = useState(season);
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<Mode>('auton');
  const [openTeam, setOpenTeam] = useState<number | null>(null);

  const { events, loading: eventsLoading, error: eventsError } = useEventList(seasonState);
  const seasons = useMemo(() => {
    const latest = Math.max(defaultSeason(), seasonState);
    const list: number[] = [];
    for (let value = latest; value >= EARLIEST_SEASON; value -= 1) list.push(value);
    return list;
  }, [seasonState]);

  // The event list arrives after the first render, so the default is chosen again once it is here.
  useEffect(() => {
    if (code || events.length === 0) return;
    const picked = pickDefaultEvent(events);
    if (picked) setCode(picked.code);
  }, [code, events]);

  const { data: event, loading: eventLoading, error: eventError } = useEventData(seasonState, code || null);
  const { reports, summaries, loading: reportLoading, error: reportError, reload } = useScoutReports(
    code || null,
  );

  const teams = useMemo(() => (event ? orderTeams(event.teams) : []), [event]);
  const scouted = useMemo(() => [...summaries.values()], [summaries]);
  const notes = useMemo(
    () =>
      reports
        .filter((report) => report.notes.trim() !== '')
        .sort((a, b) => b.at.localeCompare(a.at)),
    [reports],
  );

  const notesFor = (team: number) => notes.filter((report) => report.team === team);
  const loading = eventLoading || reportLoading;

  return (
    <div className="config scout">
      <div className="config__inner">
        <header className="config__head">
          <div>
            <p className="detail__kicker">Not linked anywhere</p>
            <h1>Scouting</h1>
            <p className="config__intro">
              What the scouts recorded for each robot, next to the event&rsquo;s OPR. Reports are
              written by the <code>/scouting/</code> tool on the PHP host and read back here; averages
              only count the reports that filled that phase in.
            </p>
          </div>
          <div className="scout__head-actions">
            <button type="button" className="button button--ghost" onClick={reload} disabled={reportLoading}>
              {reportLoading ? 'Refreshing…' : 'Refresh'}
            </button>
            <button type="button" className="button" onClick={onBack}>
              ← {backLabel}
            </button>
          </div>
        </header>

        <section className="config__panel scout__controls">
          <EventPicker
            season={seasonState}
            seasons={seasons}
            onSeasonChange={(next) => {
              setSeasonState(next);
              setCode('');
              setOpenTeam(null);
            }}
            events={events}
            loading={eventsLoading}
            error={eventsError}
            selectedCode={code || null}
            onSelect={(next) => {
              setCode(next);
              setOpenTeam(null);
            }}
          />
          <div className="scout__modes" role="group" aria-label="Which phase to show">
            {(['auton', 'teleop'] as Mode[]).map((value) => (
              <button
                key={value}
                type="button"
                className={value === mode ? 'scout__mode scout__mode--on' : 'scout__mode'}
                aria-pressed={value === mode}
                onClick={() => setMode(value)}
              >
                {value === 'auton' ? 'Auton' : 'Teleop'}
              </button>
            ))}
          </div>
          <p className="config__hint scout__count">
            {eventLoading || reportLoading
              ? 'Loading…'
              : `${teams.length} teams · ${reports.length} report${reports.length === 1 ? '' : 's'} · ${scouted.length} team${scouted.length === 1 ? '' : 's'} scouted`}
          </p>
        </section>

        {eventError ? <p className="config__warn">The event could not be loaded: {eventError}</p> : null}
        {reportError ? (
          <p className="config__warn">
            The scouting reports could not be loaded ({reportError}). The endpoint lives on the PHP
            host — <code>/scouting/reports.php</code> — so this view is empty on a static copy of the
            site.
          </p>
        ) : null}

        {loading && !event ? (
          <p className="config__hint">Loading the event…</p>
        ) : teams.length === 0 ? (
          <p className="config__hint">This event has no teams yet.</p>
        ) : (
          <section className="config__panel scout__table-wrap">
            <table className="scout__table">
              <thead>
                <tr>
                  <th scope="col">Team</th>
                  <th scope="col">Rank</th>
                  <th scope="col">OPR A</th>
                  <th scope="col">OPR T</th>
                  <th scope="col">OPR Σ</th>
                  {mode === 'auton' ? (
                    <>
                      <th scope="col">Leave</th>
                      <th scope="col">Park</th>
                      <th scope="col">Start</th>
                      <th scope="col">Pollen M / X</th>
                      <th scope="col">Nectar M / X</th>
                    </>
                  ) : (
                    <>
                      <th scope="col">Pollen M / X</th>
                      <th scope="col">Nectar M / X</th>
                      <th scope="col">Park</th>
                      <th scope="col">Defense</th>
                      <th scope="col">Fouls</th>
                    </>
                  )}
                  <th scope="col">Reports</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((team) => {
                  const summary = summaries.get(team.teamNumber);
                  const open = openTeam === team.teamNumber;
                  const teamNotes = notesFor(team.teamNumber);
                  return (
                    <TeamRows
                      key={team.teamNumber}
                      team={team}
                      summary={summary}
                      mode={mode}
                      open={open}
                      notes={teamNotes}
                      onToggle={() => setOpenTeam(open ? null : team.teamNumber)}
                    />
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        {reports.length === 0 && !reportLoading && !reportError && code ? (
          <p className="config__hint">
            No reports for this event yet. Open <code>/scouting/</code> on a phone, pick the event and a
            match, and tap through the robots.
          </p>
        ) : null}
      </div>
    </div>
  );
}

interface TeamRowsProps {
  team: TeamStrength;
  summary: ScoutSummary | undefined;
  mode: Mode;
  open: boolean;
  notes: { id: string; scout: string; notes: string; at: string; match: number }[];
  onToggle: () => void;
}

function TeamRows({ team, summary, mode, open, notes, onToggle }: TeamRowsProps) {
  const total = team.hasOpr ? team.oprAuto + team.oprTeleop : null;
  const autonNote = summary && summary.auton.reports > 0;
  const teleopNote = summary && summary.teleop.reports > 0;
  const pollen =
    mode === 'auton'
      ? madeMissed(summary?.auton.pollenMade ?? 0, summary?.auton.pollenMissed ?? 0, autonNote ? summary.auton.reports : 0)
      : madeMissed(summary?.teleop.pollenMade ?? 0, summary?.teleop.pollenMissed ?? 0, teleopNote ? summary.teleop.reports : 0);
  const nectar =
    mode === 'auton'
      ? madeMissed(summary?.auton.nectarMade ?? 0, summary?.auton.nectarMissed ?? 0, autonNote ? summary.auton.reports : 0)
      : madeMissed(summary?.teleop.nectarMade ?? 0, summary?.teleop.nectarMissed ?? 0, teleopNote ? summary.teleop.reports : 0);

  return (
    <>
      <tr className={open ? 'scout__row scout__row--open' : 'scout__row'} onClick={onToggle}>
        <th scope="row" className="scout__team">
          <span className="scout__number">{team.teamNumber}</span>
          <span className="scout__name">{team.name || team.schoolName}</span>
        </th>
        <td>{team.rank ?? '—'}</td>
        <td className="scout__num">{team.hasOpr ? one(team.oprAuto) : '—'}</td>
        <td className="scout__num">{team.hasOpr ? one(team.oprTeleop) : '—'}</td>
        <td className="scout__num scout__num--total">{total === null ? '—' : one(total)}</td>
        {mode === 'auton' ? (
          <>
            <td className="scout__num">{autonNote ? percent(summary.auton.leave, summary.auton.reports) : '—'}</td>
            <td className="scout__num">{autonNote ? percent(summary.auton.park, summary.auton.reports) : '—'}</td>
            <td>{autonNote ? (favouriteStart(summary, START_LABELS) ?? '—') : '—'}</td>
            <td className="scout__num" title={pollen.hint}>
              {pollen.text}
            </td>
            <td className="scout__num" title={nectar.hint}>
              {nectar.text}
            </td>
          </>
        ) : (
          <>
            <td className="scout__num" title={pollen.hint}>
              {pollen.text}
            </td>
            <td className="scout__num" title={nectar.hint}>
              {nectar.text}
            </td>
            <td className="scout__num">
              {teleopNote ? percent(summary.teleop.park, summary.teleop.reports) : '—'}
            </td>
            <td className="scout__num">
              {teleopNote ? average(summary.teleop.defense, summary.teleop.reports) : '—'}
            </td>
            <td className="scout__num">
              {teleopNote ? average(summary.teleop.fouls, summary.teleop.reports) : '—'}
            </td>
          </>
        )}
        <td className="scout__num">
          <button
            type="button"
            className="scout__expand"
            aria-expanded={open}
            aria-label={`${open ? 'Hide' : 'Show'} notes for ${team.teamNumber}`}
            onClick={(clickEvent) => {
              clickEvent.stopPropagation();
              onToggle();
            }}
          >
            {summary ? summary.reports : '—'}
            {notes.length > 0 ? <span className="scout__note-dot" title={`${notes.length} notes`} /> : null}
          </button>
        </td>
      </tr>
      {open ? (
        <tr className="scout__detail">
          <td colSpan={11}>
            {notes.length === 0 ? (
              <p className="config__hint">
                Nothing written about {team.teamNumber} yet — {summary ? `${summary.reports} report${summary.reports === 1 ? '' : 's'}` : 'no reports'}.
              </p>
            ) : (
              <ul className="scout__notes">
                {notes.map((report) => (
                  <li key={report.id}>
                    <span className="scout__notes-meta">
                      M{report.match}
                      {report.scout ? ` · ${report.scout}` : ''}
                    </span>
                    {report.notes}
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      ) : null}
    </>
  );
}
