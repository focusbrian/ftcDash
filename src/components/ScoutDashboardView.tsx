import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import kitbot from '../assets/kitbot.webp';
import { Sparkline } from './Sparkline';
import { ChampionshipBadge } from './ChampionshipBadge';
import { OprHighlights } from './OprHighlights';
import { EventPicker } from './EventPicker';
import { accuracy, favouriteStart, type ScoutReport, type ScoutSummary } from '../api/scouting';
import { useEventData } from '../hooks/useEventData';
import { useEventList } from '../hooks/useEventList';
import { useScoutReports } from '../hooks/useScoutReports';
import { useSeasonOprFallback } from '../hooks/useSeasonOprFallback';
import { useTeamOprHistory } from '../hooks/useTeamOprHistory';
import { isImageSource, robotForSeason, type AssetStore, type TeamAsset } from '../lib/assets';
import { pickDefaultEvent } from '../lib/events';
import { fmtPoints } from '../lib/format';
import { buildMatchView, type MatchView } from '../lib/model';
import { rollingOprForTeam } from '../lib/opr';
import { OPR_COLORS, eventSparkSeries, seasonSparkSeries } from '../lib/oprSeries';
import { applySeasonOpr } from '../lib/teams';
import { defaultSeason, EARLIEST_SEASON } from '../lib/route';
import { loadDrafted, saveDrafted } from '../lib/selection';
import type { ApiSource } from '../lib/settings';
import type { EventData, TeamStrength } from '../types';

interface Props {
  /** The season the board is showing; the app owns it so the URL can carry it. */
  season: number;
  /** The event code in the URL, or null when none has been chosen yet. */
  code: string | null;
  apiSource: ApiSource;
  /** Logos and robot photos, the shared library with this browser's overrides already merged. */
  assets: AssetStore;
  /** A different season: the app keeps it and clears the event. */
  onSeasonChange: (season: number) => void;
  /** A different event: the app keeps it, so the URL is refreshable and shareable. */
  onSelectEvent: (code: string) => void;
  /** Opens the team's page in the dashboard, where the season charts and awards live. */
  onOpenTeam: (teamNumber: number, code: string, season: number) => void;
  onBack: () => void;
  backLabel?: string;
}

/** Auton and teleop can be read one at a time, or side by side for a pick list. */
type Mode = 'auton' | 'teleop' | 'both';

type SortKey =
  | 'team'
  | 'rank'
  | 'oprAuto'
  | 'oprTeleop'
  | 'oprTotal'
  | 'leave'
  | 'park'
  | 'start'
  | 'pollen'
  | 'nectar'
  | 'defense'
  | 'fouls'
  | 'reports';

type Direction = 'asc' | 'desc';

/** The four start positions, spelled out — the same labels the scouting tool writes. */
const START_LABELS: Record<string, string> = {
  ae: 'Audience E',
  aw: 'Audience W',
  be: 'Backstage E',
  bw: 'Backstage W',
};

const MODE_LABELS: Record<Mode, string> = { auton: 'Auton', teleop: 'Teleop', both: 'Both' };

function one(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function percent(part: number, whole: number): string {
  return whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`;
}

function average(sum: number, count: number): string {
  return count === 0 ? '—' : one(sum / count);
}

function oprTotal(team: TeamStrength): number {
  return team.hasOpr ? team.oprAuto + team.oprTeleop : Number.NEGATIVE_INFINITY;
}

export function ScoutDashboardView({
  season,
  code,
  apiSource,
  assets,
  onSeasonChange,
  onSelectEvent,
  onOpenTeam,
  onBack,
  backLabel = 'Back to dashboard',
}: Props) {
  const [mode, setMode] = useState<Mode>('auton');
  const [sort, setSort] = useState<{ key: SortKey; dir: Direction }>({ key: 'oprTotal', dir: 'desc' });
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState(false);
  const [drafted, setDrafted] = useState<number[]>([]);

  const { events, loading: eventsLoading, error: eventsError, source: eventsSource } = useEventList(season, apiSource);
  const seasons = useMemo(() => {
    const latest = Math.max(defaultSeason(), season);
    const list: number[] = [];
    for (let value = latest; value >= EARLIEST_SEASON; value -= 1) list.push(value);
    return list;
  }, [season]);

  // The event list arrives after the first render, so the default is chosen again once it is here.
  useEffect(() => {
    if (code || events.length === 0) return;
    const picked = pickDefaultEvent(events);
    if (picked) onSelectEvent(picked.code);
  }, [code, events, onSelectEvent]);

  const { data: event, loading: eventLoading, error: eventError, source: eventSource } = useEventData(season, code, apiSource);
  const { reports, summaries, loading: reportLoading, error: reportError, reload } = useScoutReports(code);
  const eventTeams = useMemo(() => event ? [...event.teams.values()] : [], [event]);
  const seasonOpr = useSeasonOprFallback(eventTeams, event?.season ?? null, event?.start ?? null, apiSource);
  const strengths = useMemo(() => event ? applySeasonOpr(event.teams, seasonOpr.values) : new Map<number, TeamStrength>(), [event, seasonOpr.values]);

  // The board is per event and kept in the same place the dashboard's alliance selection uses, so
  // crossing a robot off here crosses it off there too.
  const draftSeason = event?.season ?? null;
  const draftCode = event?.code ?? null;
  useEffect(() => {
    if (draftSeason === null || draftCode === null) {
      setDrafted([]);
      return;
    }
    setDrafted(loadDrafted(draftSeason, draftCode));
    setDraft(false);
  }, [draftSeason, draftCode]);

  const toggleDrafted = (teamNumber: number) => {
    if (draftSeason === null || draftCode === null) return;
    setDrafted((current) => {
      const next = current.includes(teamNumber)
        ? current.filter((value) => value !== teamNumber)
        : [...current, teamNumber];
      saveDrafted(draftSeason, draftCode, next);
      return next;
    });
  };

  const clearDraft = () => {
    if (draftSeason === null || draftCode === null) return;
    setDrafted([]);
    saveDrafted(draftSeason, draftCode, []);
  };

  const reportsFor = (team: number) => reports.filter((report) => report.team === team);

  const sorted = useMemo(() => {
    const teams = [...strengths.values()];
    const factor = sort.dir === 'asc' ? 1 : -1;
    return teams.sort((left, right) => {
      const a = sortValue(left, summaries.get(left.teamNumber), sort.key);
      const b = sortValue(right, summaries.get(right.teamNumber), sort.key);
      if (typeof a === 'string' || typeof b === 'string') {
        const order = String(a).localeCompare(String(b));
        return order !== 0 ? order * factor : left.teamNumber - right.teamNumber;
      }
      if (a === b) return left.teamNumber - right.teamNumber;
      return (a - b) * factor;
    });
  }, [strengths, summaries, sort]);

  const columns = useMemo(() => columnsFor(mode), [mode]);
  const loading = eventLoading || reportLoading;

  const sortBy = (key: SortKey) =>
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
        : // Numbers read best biggest-first; names, ranks and start labels read best from the top.
          { key, dir: key === 'team' || key === 'start' || key === 'rank' ? 'asc' : 'desc' },
    );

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
              only count the reports that filled that phase in. Click a column to sort, or a row for
              that robot&rsquo;s photo and charts.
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
            season={season}
            seasons={seasons}
            onSeasonChange={(next) => {
              onSeasonChange(next);
              setSelected(null);
            }}
            events={events}
            loading={eventsLoading}
            error={eventsError}
            selectedCode={code}
            apiSource={apiSource}
            onSelect={(next) => {
              onSelectEvent(next);
              setSelected(null);
            }}
          />
          <div className="scout__modes" role="group" aria-label="Which phase to show">
            {(['auton', 'teleop', 'both'] as Mode[]).map((value) => (
              <button
                key={value}
                type="button"
                className={value === mode ? 'scout__mode scout__mode--on' : 'scout__mode'}
                aria-pressed={value === mode}
                onClick={() => setMode(value)}
              >
                {MODE_LABELS[value]}
              </button>
            ))}
          </div>
          <div className="scout__draft" role="group" aria-label="Alliance selection">
            <button
              type="button"
              className={draft ? 'scout__mode scout__mode--on' : 'scout__mode'}
              aria-pressed={draft}
              title="Alliance selection: the box on each row crosses a team off as it is taken"
              onClick={() => setDraft((on) => !on)}
            >
              Draft{drafted.length > 0 ? ` · ${drafted.length}` : ''}
            </button>
            {drafted.length > 0 ? (
              <button type="button" className="scout__mode" onClick={clearDraft} title="Put every team back">
                Clear
              </button>
            ) : null}
          </div>
          <p className="config__hint scout__count">
            {loading
              ? 'Loading…'
              : `${sorted.length} teams · ${reports.length} report${reports.length === 1 ? '' : 's'} · ${summaries.size} team${summaries.size === 1 ? '' : 's'} scouted${draft ? ' · tick the box to cross a team off' : ''}`}
          </p>
        </section>

        {eventError ? <p className="config__warn">The event could not be loaded: {eventError}</p> : null}
        {eventSource ? <p className="config__hint" role="status">{eventSource}</p> : null}
        {seasonOpr.failed > 0 ? <p className="config__warn" role="alert">Prior-event OPR could not be loaded for {seasonOpr.failed} team(s).</p> : null}
        {eventsSource ? <p className="config__hint" role="status">Event list: {eventsSource}</p> : null}
        {eventSource?.startsWith('FIRST') || eventsSource?.startsWith('FIRST') ? (
          <a href="https://frc-events.firstinspires.org/services/API" target="_blank" rel="noreferrer noopener">
            Data from FIRST
          </a>
        ) : null}
        {reportError ? (
          <p className="config__warn">
            The scouting reports could not be loaded ({reportError}). The endpoint lives on the PHP
            host — <code>/scouting/reports.php</code> — so this view is empty on a static copy of the
            site.
          </p>
        ) : null}

        {loading && !event ? (
          <p className="config__hint">Loading the event…</p>
        ) : sorted.length === 0 ? (
          <p className="config__hint">This event has no teams yet.</p>
        ) : (
          <section className="config__panel scout__table-wrap">
            <table className="scout__table">
              <thead>
                <tr>
                  <SortHeader label="Team" column="team" sort={sort} onSort={sortBy} />
                  <SortHeader label="Rank" column="rank" sort={sort} onSort={sortBy} />
                  <SortHeader label="OPR A" column="oprAuto" sort={sort} onSort={sortBy} />
                  <SortHeader label="OPR T" column="oprTeleop" sort={sort} onSort={sortBy} />
                  <SortHeader label="OPR Σ" column="oprTotal" sort={sort} onSort={sortBy} />
                  {columns.map((column) => (
                    <SortHeader
                      key={column.key}
                      label={column.label}
                      column={column.key}
                      sort={sort}
                      onSort={sortBy}
                      title={column.title}
                    />
                  ))}
                  <SortHeader label="Reports" column="reports" sort={sort} onSort={sortBy} />
                </tr>
              </thead>
              <tbody>
                {sorted.map((team) => {
                  const summary = summaries.get(team.teamNumber);
                  const teamReports = reportsFor(team.teamNumber);
                  const hasNotes = teamReports.some((report) => report.notes.trim() !== '');
                  const logo = assets[String(team.teamNumber)]?.logo;
                  const open = selected === team.teamNumber;
                  const picked = drafted.includes(team.teamNumber);
                  // The row opens the robot either way; the box beside it is the draft toggle.
                  const activate = () => setSelected(open ? null : team.teamNumber);
                  return (
                    <Fragment key={team.teamNumber}>
                      <tr
                        className={[
                          'scout__row',
                          open ? 'scout__row--open' : '',
                          picked && draft ? 'scout__row--drafted' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={activate}
                      >
                        <th scope="row" className={draft ? 'scout__team scout__team--draft' : 'scout__team'}>
                          {draft ? (
                            <button
                              type="button"
                              className={picked ? 'scout__pick scout__pick--on' : 'scout__pick'}
                              aria-pressed={picked}
                              aria-label={
                                picked
                                  ? `Put ${team.teamNumber} back in the pool`
                                  : `Cross ${team.teamNumber} off as taken`
                              }
                              title={picked ? 'Put back in the pool' : 'Cross off as taken'}
                              onClick={(clickEvent) => {
                                clickEvent.stopPropagation();
                                toggleDrafted(team.teamNumber);
                              }}
                            >
                              {picked ? '\u2715' : null}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="scout__open"
                            aria-expanded={open}
                            aria-label={`Open ${team.teamNumber}`}
                            onClick={(clickEvent) => {
                              clickEvent.stopPropagation();
                              activate();
                            }}
                          >
                            <span className="scout__logo">
                              {isImageSource(logo) ? (
                                <img src={logo} alt="" />
                              ) : (
                                <span className="scout__logo--none">{team.teamNumber}</span>
                              )}
                            </span>
                            <span className="scout__id">
                              <span className="scout__number">
                                {team.teamNumber}
                                <ChampionshipBadge teamNumber={team.teamNumber} compact />
                              </span>
                              <span className="scout__name">{team.name || team.schoolName}</span>
                            </span>
                          </button>
                        </th>
                        <td className="scout__num">{team.rank ?? '—'}</td>
                        <td className="scout__num">{team.hasOpr ? one(team.oprAuto) : '—'}</td>
                        <td className="scout__num">{team.hasOpr ? one(team.oprTeleop) : '—'}</td>
                        <td className="scout__num scout__num--total" title={team.oprFromSeason ? `Prior-event estimate${team.oprSourceEvent ? ` from ${team.oprSourceEvent}` : ''}` : undefined}>
                          {team.hasOpr ? (team.oprFromSeason ? `(${one(team.oprAuto + team.oprTeleop)})` : one(team.oprAuto + team.oprTeleop)) : '—'}
                        </td>
                        {columns.map((column) => (
                          <td
                            key={column.key}
                            className="scout__num"
                            title={column.hint?.(summary) ?? undefined}
                          >
                            {column.cell(summary)}
                          </td>
                        ))}
                        <td className="scout__num">
                          {summary ? summary.reports : '—'}
                          {hasNotes ? <span className="scout__note-dot" title="has notes" /> : null}
                        </td>
                      </tr>
                      {open && event ? (
                        <tr className="scout__detail">
                          <td colSpan={6 + columns.length}>
                            <TeamDetail
                              team={team}
                              event={event}
                              asset={assets[String(team.teamNumber)]}
                              summary={summary}
                              reports={teamReports}
                              apiSource={apiSource}
                              onClose={() => setSelected(null)}
                              onOpenTeam={() => onOpenTeam(team.teamNumber, event.code, event.season)}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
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

interface Column {
  key: SortKey;
  label: string;
  title?: string;
  cell: (summary: ScoutSummary | undefined) => ReactNode;
  hint?: (summary: ScoutSummary | undefined) => string;
}

function counterColumn(phase: 'auton' | 'teleop', what: 'pollen' | 'nectar', mode: Mode): Column {
  const suffix = mode === 'both' ? ` (${phase === 'auton' ? 'A' : 'T'})` : '';
  return {
    key: what,
    label: `${what === 'pollen' ? 'Pollen' : 'Nectar'} M / X${suffix}`,
    title: `${what === 'pollen' ? 'Pollen' : 'Nectar'} made and missed per ${phase} report`,
    cell: (summary) => {
      const block = summary?.[phase];
      if (!block || block.reports === 0) return '—';
      return `${average(block[`${what}Made`], block.reports)} / ${average(block[`${what}Missed`], block.reports)}`;
    },
    hint: (summary) => {
      const block = summary?.[phase];
      if (!block || block.reports === 0) return 'nothing scouted';
      const rate = accuracy(block[`${what}Made`], block[`${what}Missed`]);
      return rate === null ? 'nothing attempted' : `${Math.round(rate)}% made`;
    },
  };
}

/**
 * The phase columns for the current mode. Both phases carry the same counters, so "Both" is the auton
 * columns followed by the teleop ones, each labelled with the phase it came from.
 */
function columnsFor(mode: Mode): Column[] {
  const auton: Column[] = [
    {
      key: 'leave',
      label: mode === 'both' ? 'Leave (A)' : 'Leave',
      title: 'Share of auton reports where the robot left the start tile',
      cell: (summary) =>
        summary && summary.auton.reports > 0
          ? percent(summary.auton.leave, summary.auton.reports)
          : '—',
    },
    {
      key: 'park',
      label: mode === 'both' ? 'Park (A)' : 'Park',
      title: 'Share of auton reports where the robot parked',
      cell: (summary) =>
        summary && summary.auton.reports > 0 ? percent(summary.auton.park, summary.auton.reports) : '—',
    },
    {
      key: 'start',
      label: mode === 'both' ? 'Start (A)' : 'Start',
      title: 'The start position the scouts recorded most',
      cell: (summary) =>
        summary && summary.auton.reports > 0 ? (favouriteStart(summary, START_LABELS) ?? '—') : '—',
    },
    counterColumn('auton', 'pollen', mode),
    counterColumn('auton', 'nectar', mode),
  ];
  const teleop: Column[] = [
    counterColumn('teleop', 'pollen', mode),
    counterColumn('teleop', 'nectar', mode),
    {
      key: 'park',
      label: 'Park (T)',
      title: 'Share of teleop reports where the robot parked',
      cell: (summary) =>
        summary && summary.teleop.reports > 0
          ? percent(summary.teleop.park, summary.teleop.reports)
          : '—',
    },
    {
      key: 'defense',
      label: 'Defense',
      title: 'Mean defense rating the scouts gave, 1–5',
      cell: (summary) =>
        summary && summary.teleop.reports > 0
          ? average(summary.teleop.defense, summary.teleop.reports)
          : '—',
    },
    {
      key: 'fouls',
      label: 'Penalties',
      title: 'Mean penalties per teleop report',
      cell: (summary) =>
        summary && summary.teleop.reports > 0
          ? average(summary.teleop.fouls, summary.teleop.reports)
          : '—',
    },
  ];
  if (mode === 'auton') return auton;
  if (mode === 'teleop') return teleop;
  return [...auton, ...teleop];
}

/** Whatever a column sorts by: a number where that means something, a label where it does not. */
function sortValue(team: TeamStrength, summary: ScoutSummary | undefined, key: SortKey): number | string {
  const autonReports = summary?.auton.reports ?? 0;
  const teleopReports = summary?.teleop.reports ?? 0;
  const nothing = Number.NEGATIVE_INFINITY;
  switch (key) {
    case 'team':
      return team.teamNumber;
    case 'rank':
      return team.rank ?? Number.POSITIVE_INFINITY;
    case 'oprAuto':
      return team.hasOpr ? team.oprAuto : nothing;
    case 'oprTeleop':
      return team.hasOpr ? team.oprTeleop : nothing;
    case 'oprTotal':
      return oprTotal(team);
    case 'leave':
      return autonReports === 0 || !summary ? nothing : summary.auton.leave / autonReports;
    case 'park':
      if (teleopReports > 0 && summary) return summary.teleop.park / teleopReports;
      if (autonReports > 0 && summary) return summary.auton.park / autonReports;
      return nothing;
    case 'start':
      return (summary && favouriteStart(summary, START_LABELS)) ?? '';
    case 'pollen':
      return !summary
        ? nothing
        : (summary.auton.pollenMade + summary.teleop.pollenMade) /
            Math.max(1, autonReports + teleopReports);
    case 'nectar':
      return !summary
        ? nothing
        : (summary.auton.nectarMade + summary.teleop.nectarMade) /
            Math.max(1, autonReports + teleopReports);
    case 'defense':
      return teleopReports === 0 || !summary ? nothing : summary.teleop.defense / teleopReports;
    case 'fouls':
      return teleopReports === 0 || !summary ? nothing : summary.teleop.fouls / teleopReports;
    case 'reports':
      return summary?.reports ?? nothing;
  }
}

interface SortHeaderProps {
  label: string;
  column: SortKey;
  sort: { key: SortKey; dir: Direction };
  onSort: (key: SortKey) => void;
  title?: string;
}

function SortHeader({ label, column, sort, onSort, title }: SortHeaderProps) {
  const active = sort.key === column;
  return (
    <th scope="col" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className={active ? 'scout__sort scout__sort--on' : 'scout__sort'}
        title={title ?? `Sort by ${label}`}
        onClick={() => onSort(column)}
      >
        {label}
        <span className="scout__sort-icon" aria-hidden="true">
          {active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  );
}

interface TeamDetailProps {
  team: TeamStrength;
  event: EventData;
  asset: TeamAsset | undefined;
  summary: ScoutSummary | undefined;
  /** Every report for this robot, notes included. */
  reports: ScoutReport[];
  apiSource: ApiSource;
  onClose: () => void;
  onOpenTeam: () => void;
}

/** One robot in detail, opened under its own row: the same photo-and-charts shape as the team page. */
function TeamDetail({ team, event, asset, summary, reports, apiSource, onClose, onOpenTeam }: TeamDetailProps) {
  const seasonOpr = useTeamOprHistory(team.teamNumber, event.season, apiSource);
  const logo = isImageSource(asset?.logo) ? asset.logo : null;
  const robot = robotForSeason(asset, event.season);
  const views = useMemo<MatchView[]>(
    () => event.matches.map((match) => buildMatchView(match, event.teams)),
    [event],
  );
  const oprPoints = useMemo(() => rollingOprForTeam(views, team.teamNumber), [views, team.teamNumber]);
  const notes = useMemo(
    () => reports.filter((report) => report.notes.trim() !== '').sort((a, b) => b.at.localeCompare(a.at)),
    [reports],
  );

  return (
    <div className="scout__detail-inner">
      <header className="scout__drawer-head">
        <span className="scout__logo scout__logo--big">
          {logo ? <img src={logo} alt="" /> : <span className="scout__logo--none">{team.teamNumber}</span>}
        </span>
        <div className="scout__drawer-id">
          <span className="scout__number">
            {team.teamNumber}
            <ChampionshipBadge teamNumber={team.teamNumber} compact />
          </span>
          <span className="scout__name">{team.name || 'Unknown team'}</span>
          {team.schoolName ? <span className="scout__name">{team.schoolName}</span> : null}
        </div>
        <div className="scout__drawer-actions">
          <button type="button" className="button button--ghost button--small" onClick={onOpenTeam}>
            Full team page →
          </button>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={onClose}
            aria-label="Close the team detail"
          >
            ✕
          </button>
        </div>
      </header>

      <div className="scout__drawer-top">
        <figure className="scout__robot">
          <img src={robot ?? kitbot} alt={robot ? `Team ${team.teamNumber} robot` : 'No robot photo yet'} />
          <figcaption>{robot ? `Robot · ${event.season} season` : 'No robot photo yet'}</figcaption>
        </figure>

        <dl className="team-page__stats scout__drawer-stats">
          <div>
            <dt>Rank</dt>
            <dd>{team.rank === null ? '—' : `#${team.rank}`}</dd>
          </div>
          <div>
            <dt>Rank pts</dt>
            <dd>{team.rp === null ? '—' : fmtPoints(team.rp)}</dd>
          </div>
          <div>
            <dt>OPR auto</dt>
            <dd style={{ color: OPR_COLORS.auto }}>{team.hasOpr ? fmtPoints(team.oprAuto) : '—'}</dd>
          </div>
          <div>
            <dt>OPR teleop</dt>
            <dd style={{ color: OPR_COLORS.teleop }}>
              {team.hasOpr ? fmtPoints(team.oprTeleop) : '—'}
            </dd>
          </div>
          <div>
            <dt>OPR total</dt>
            <dd style={{ color: OPR_COLORS.total }}>
              {team.hasOpr ? fmtPoints(team.oprAuto + team.oprTeleop) : '—'}
            </dd>
          </div>
          <div>
            <dt>Reports</dt>
            <dd>{summary ? summary.reports : '—'}</dd>
          </div>
        </dl>
      </div>

      {team.oprFromSeason ? <p className="team-page__note">Prior-event estimate{team.oprSourceEvent ? ` from ${team.oprSourceEvent}` : ''}.</p> : null}
      <OprHighlights history={seasonOpr} />
      <div className="team-page__charts scout__drawer-charts">
        <Sparkline
          title="OPR by event"
          caption={seasonOpr.status === 'loading' ? 'loading…' : seasonOpr.status === 'error' ? 'unavailable' : `${seasonOpr.points.filter((point) => point.kind !== 'prior').length} events`}
          empty={seasonOpr.status === 'error' ? 'Season OPR unavailable' : 'No OPR available yet'}
          series={seasonSparkSeries(seasonOpr.points)}
          actionFor={() => null}
        />
        <Sparkline
          title="OPR this event"
          caption={`${oprPoints.length} match${oprPoints.length === 1 ? '' : 'es'}`}
          empty="No qualification matches yet"
          series={eventSparkSeries(oprPoints)}
          actionFor={() => null}
        />
        <Sparkline
          title="Scouted per match"
          caption={
            summary ? `${summary.reports} report${summary.reports === 1 ? '' : 's'}` : 'nothing scouted'
          }
          empty="Nothing scouted for this robot yet"
          series={scoutSeries(reports)}
        />
      </div>

      <section className="scout__drawer-block">
        <h3>
          Averages from the reports{' '}
          {summary && summary.reports > 0 ? (
            <span className="scout__avg-meta">
              {summary.reports} report{summary.reports === 1 ? '' : 's'}
            </span>
          ) : null}
        </h3>
        {summary && summary.reports > 0 ? (
          <div className="scout__avg">
            <article className="scout__avg-phase">
              <header className="scout__avg-head">
                <h4>Auton</h4>
                <span>{reportCount(summary.auton.reports)}</span>
              </header>
              <dl className="scout__avg-tiles">
                <div>
                  <dt>Leave</dt>
                  <dd>{percent(summary.auton.leave, summary.auton.reports)}</dd>
                </div>
                <div>
                  <dt>Park</dt>
                  <dd>{percent(summary.auton.park, summary.auton.reports)}</dd>
                </div>
                <div className="scout__avg-tile--wide">
                  <dt>Start</dt>
                  <dd>{favouriteStart(summary, START_LABELS) ?? '—'}</dd>
                </div>
              </dl>
              <ul className="scout__shot-list">
                <ShotBar
                  label="Pollen"
                  made={summary.auton.pollenMade}
                  missed={summary.auton.pollenMissed}
                  reports={summary.auton.reports}
                />
                <ShotBar
                  label="Nectar"
                  made={summary.auton.nectarMade}
                  missed={summary.auton.nectarMissed}
                  reports={summary.auton.reports}
                />
              </ul>
            </article>

            <article className="scout__avg-phase">
              <header className="scout__avg-head">
                <h4>Teleop</h4>
                <span>{reportCount(summary.teleop.reports)}</span>
              </header>
              <dl className="scout__avg-tiles">
                <div>
                  <dt>Park</dt>
                  <dd>{percent(summary.teleop.park, summary.teleop.reports)}</dd>
                </div>
                <div>
                  <dt>Defense</dt>
                  <dd>{average(summary.teleop.defense, summary.teleop.reports)}</dd>
                </div>
                <div>
                  <dt>Penalties</dt>
                  <dd>{average(summary.teleop.fouls, summary.teleop.reports)}</dd>
                </div>
              </dl>
              <ul className="scout__shot-list">
                <ShotBar
                  label="Pollen"
                  made={summary.teleop.pollenMade}
                  missed={summary.teleop.pollenMissed}
                  reports={summary.teleop.reports}
                />
                <ShotBar
                  label="Nectar"
                  made={summary.teleop.nectarMade}
                  missed={summary.teleop.nectarMissed}
                  reports={summary.teleop.reports}
                />
              </ul>
            </article>
          </div>
        ) : (
          <p className="config__hint">Nothing scouted for this robot yet.</p>
        )}
      </section>

      <section className="scout__drawer-block">
        <h3>Notes</h3>
        {notes.length === 0 ? (
          <p className="config__hint">No notes written about {team.teamNumber}.</p>
        ) : (
          <ul className="scout__notes">
            {notes.map((report) => (
              <li key={report.id}>
                <span className="scout__notes-meta">
                  Q{report.match}
                  {report.scout ? ` · ${report.scout}` : ''}
                </span>
                {report.notes}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** "2 reports" — the count that an average is built on, said once per phase. */
function reportCount(count: number): string {
  return `${count} report${count === 1 ? '' : 's'}`;
}

/**
 * One artifact per phase: made and missed per report, with a bar of made against missed so the
 * split lands before the numbers do.
 */
function ShotBar({
  label,
  made,
  missed,
  reports,
}: {
  label: string;
  made: number;
  missed: number;
  reports: number;
}) {
  const share = accuracy(made, missed);
  return (
    <li className="scout__shot">
      <span className="scout__shot-label">{label}</span>
      <span
        className="scout__shot-track"
        role="img"
        aria-label={`${label}: ${share === null ? 'nothing attempted' : `${Math.round(share)}% made`}`}
      >
        <span className="scout__shot-made" style={{ width: `${share ?? 0}%` }} />
      </span>
      <span className="scout__shot-acc">{share === null ? '—' : `${Math.round(share)}%`}</span>
      <span className="scout__shot-nums">
        <span>
          <b>{average(made, reports)}</b> made
        </span>
        <span>
          <b>{average(missed, reports)}</b> missed
        </span>
      </span>
    </li>
  );
}

/** The two counters per report, in match order — the shape the team page's charts use. */
function scoutSeries(reports: ScoutReport[]) {
  const ordered = [...reports].sort((a, b) => a.match - b.match);
  const build = (label: string, color: string, value: (report: ScoutReport) => number) => ({
    label,
    color,
    points: ordered.map((report) => ({
      value: value(report),
      label: `Q${report.match}`,
      detail: report.scout ? `scouted by ${report.scout}` : undefined,
    })),
  });
  return [
    build('Pollen', OPR_COLORS.auto, (report) => report.auton.pollenMade + report.teleop.pollenMade),
    build('Nectar', OPR_COLORS.teleop, (report) => report.auton.nectarMade + report.teleop.nectarMade),
  ];
}
