import { useMemo } from 'react';
import firstLogo from '../assets/first-logo.webp';
import kitbot from '../assets/kitbot.webp';
import { useEventCharts } from './EventChartsContext';
import { OprDistribution } from './OprDistribution';
import { Sparkline } from './Sparkline';
import { TeamRadar } from './TeamRadar';
import { useTeamOprHistory } from '../hooks/useTeamOprHistory';
import { fmtPoints } from '../lib/format';
import { predictRankings } from '../lib/predict';
import { eventSparkSeries, seasonSparkSeries } from '../lib/oprSeries';
import { rollingOprForTeam } from '../lib/opr';
import { robotForSeason, type AssetStore } from '../lib/assets';
import type { MatchView } from '../lib/model';
import type { EventData, TeamStrength } from '../types';

interface Props {
  teams: readonly TeamStrength[];
  event: EventData;
  /** The event's matches, already merged with the OPR model, so form can be read off real results. */
  views: readonly MatchView[];
  assets: AssetStore;
  /** Highlighted teams that the event has no ranking entry for, counted but not shown. */
  missing: number;
  /** Teams crossed off on the alliance board; drawn quiet and struck through. */
  draftedTeams?: readonly number[];
  /** Crossings only count while the board is on, as in the lists. */
  drafting?: boolean;
  onOpenTeam: (teamNumber: number) => void;
  onClose: () => void;
}

interface Form {
  played: number;
  wins: number;
  losses: number;
  ties: number;
  average: number | null;
  best: number | null;
  averageAuto: number | null;
  averageTeleop: number | null;
}

const EMPTY_FORM: Form = {
  played: 0,
  wins: 0,
  losses: 0,
  ties: 0,
  average: null,
  best: null,
  averageAuto: null,
  averageTeleop: null,
};

/** What the team actually did here: played matches only, never a projection. */
function formOf(views: readonly MatchView[], teamNumber: number): Form {
  let played = 0;
  let wins = 0;
  let losses = 0;
  let ties = 0;
  let total = 0;
  let auto = 0;
  let teleop = 0;
  let best = 0;

  for (const view of views) {
    if (view.projected) continue;
    const own = view.sides.find((side) => side.entries.some((entry) => entry.teamNumber === teamNumber));
    if (!own) continue;
    const other = view.sides.find((side) => side !== own);

    played += 1;
    total += own.total;
    auto += own.auto;
    teleop += own.teleop;
    best = Math.max(best, own.total);
    if (other) {
      if (own.total === other.total) ties += 1;
      else if (own.total > other.total) wins += 1;
      else losses += 1;
    }
  }

  if (played === 0) return EMPTY_FORM;
  return {
    played,
    wins,
    losses,
    ties,
    average: total / played,
    best,
    averageAuto: auto / played,
    averageTeleop: teleop / played,
  };
}

/**
 * Wins over games played, with a tie worth half a win: 6–0 is 100%, 6–1–1 is 81%, and a team with no
 * matches yet has no percentage at all rather than zero.
 */
function winPercent(form: Form): number | null {
  if (form.played === 0) return null;
  return (form.wins + form.ties / 2) / form.played;
}

interface Row {
  label: string;
  /** Which end of the row is the good one; omitted rows are not ranked against each other. */
  better?: 'high' | 'low';
  text: string[];
  /** The comparable number behind each cell, for picking out the best of the row. */
  values: (number | null)[];
  title?: string;
}

const dash = '—';

/**
 * One team's robot, as a cell: the photo when the library has this season's, the kitbot at low
 * opacity when it does not, so a placeholder is never mistaken for the real robot.
 */
function RobotCell({ team, event, assets }: { team: TeamStrength; event: EventData; assets: AssetStore }) {
  const robot = robotForSeason(assets[String(team.teamNumber)], event.season);
  return (
    <figure className="compare__robot">
      <img
        className={robot ? 'compare__robot-img' : 'compare__robot-img compare__robot-img--placeholder'}
        src={robot ?? kitbot}
        alt={robot ? `Team ${team.teamNumber} robot` : 'No robot photo yet'}
        title={robot ? `Team ${team.teamNumber} robot` : 'No robot photo yet — showing the kitbot'}
      />
      <figcaption>{robot ? `Robot · ${event.season} season` : 'No robot photo yet'}</figcaption>
    </figure>
  );
}

/** The team's season OPR line, filed under the table's "OPR by event" row. */
function SeasonSparkCell({ team, event }: { team: TeamStrength; event: EventData }) {
  const charts = useEventCharts();
  const seasonOpr = useTeamOprHistory(team.teamNumber, event.season, charts?.apiSource);
  const eventsPlayed = seasonOpr.points.filter((point) => point.kind !== 'prior').length;
  const note = [
    seasonOpr.points.some((point) => point.kind === 'prior') ? `${event.season - 1} OPR as the start` : null,
    seasonOpr.points.some((point) => point.kind === 'unavailable') ? 'Gray markers: OPR unavailable' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Sparkline
      compact
      title="OPR by event"
      caption={
        seasonOpr.status === 'loading'
          ? 'loading…'
          : seasonOpr.status === 'error'
            ? 'unavailable'
            : `${eventsPlayed} ${eventsPlayed === 1 ? 'event' : 'events'}`
      }
      empty={seasonOpr.status === 'loading' ? 'Loading season OPR…' : 'No season OPR published'}
      series={seasonSparkSeries(seasonOpr.points)}
      note={note || undefined}
    />
  );
}

/** The running estimate through this event, filed under its own row. */
function EventSparkCell({ team, views }: { team: TeamStrength; views: readonly MatchView[] }) {
  const eventOpr = useMemo(() => rollingOprForTeam(views, team.teamNumber), [views, team.teamNumber]);
  return (
    <Sparkline
      compact
      title="OPR this event"
      caption={`${eventOpr.length} match${eventOpr.length === 1 ? '' : 'es'}`}
      empty="No qualification matches yet"
      series={eventSparkSeries(eventOpr)}
    />
  );
}

/**
 * Highlighted teams side by side, one column each: what they did here, what the OPR model expects of
 * them, and where the rest of the schedule leaves them. Built for alliance selection, so the best
 * number in a row is picked out rather than left to be compared by eye.
 */
export function TeamCompare({
  teams,
  event,
  views,
  assets,
  missing,
  draftedTeams = [],
  drafting = false,
  onOpenTeam,
  onClose,
}: Props) {
  const drafted = drafting ? new Set(draftedTeams) : null;

  const forms = useMemo(
    () => new Map(teams.map((team) => [team.teamNumber, formOf(views, team.teamNumber)])),
    [teams, views],
  );

  const predicted = useMemo(() => {
    const byTeam = new Map(teams.map((team) => [team.teamNumber, team]));
    return new Map(predictRankings(views, byTeam).map((entry) => [entry.teamNumber, entry]));
  }, [teams, views]);

  const showsPrediction = useMemo(() => views.some((view) => view.projected), [views]);

  // The radar is read against the whole field, not just the teams being compared.
  const field = useMemo(() => [...event.teams.values()], [event.teams]);

  const rows = useMemo<Row[]>(() => {
    const opr = (team: TeamStrength) =>
      team.hasOpr ? Math.max(0, team.oprAuto) + Math.max(0, team.oprTeleop) : null;

    const build = (
      label: string,
      better: Row['better'],
      pick: (team: TeamStrength) => number | null,
      show: (value: number) => string,
      title?: string,
    ): Row => {
      const values = teams.map(pick);
      return {
        label,
        better,
        values,
        text: values.map((value) => (value === null ? dash : show(value))),
        title,
      };
    };

    const list: Row[] = [
      build('Event rank', 'low', (team) => team.rank, (value) => `#${value}`),
      build('Ranking points', 'high', (team) => team.rp, (value) => fmtPoints(value)),
      {
        label: 'Record',
        // Ranked by win percentage rather than by wins, so 6–0 beats 7–2 even with fewer matches.
        better: 'high',
        title: 'Win percentage, with a tie counting as half a win',
        values: teams.map((team) => winPercent(forms.get(team.teamNumber) ?? EMPTY_FORM)),
        text: teams.map((team) => {
          const form = forms.get(team.teamNumber) ?? EMPTY_FORM;
          if (form.played === 0) return dash;
          return `${form.wins}–${form.losses}${form.ties > 0 ? `–${form.ties}` : ''}`;
        }),
      },
      build(
        'OPR total',
        'high',
        (team) => opr(team),
        (value) => fmtPoints(value),
        'Auton + teleop, as FTC Scout publishes it for this event',
      ),
      build('OPR auton', 'high', (team) => (team.hasOpr ? Math.max(0, team.oprAuto) : null), (value) =>
        fmtPoints(value),
      ),
      build('OPR teleop', 'high', (team) => (team.hasOpr ? Math.max(0, team.oprTeleop) : null), (value) =>
        fmtPoints(value),
      ),
    ];

    if (showsPrediction) {
      list.push(
        build(
          'Predicted rank',
          'low',
          (team) => predicted.get(team.teamNumber)?.predictedRank ?? null,
          (value) => `#${value}`,
          'Where the remaining matches are expected to leave them',
        ),
      );
    }

    list.push(
      build('Matches played', 'high', (team) => forms.get(team.teamNumber)?.played ?? 0, String),
      build('Average score', 'high', (team) => forms.get(team.teamNumber)?.average ?? null, (value) =>
        fmtPoints(value),
      ),
      build('High score', 'high', (team) => forms.get(team.teamNumber)?.best ?? null, (value) =>
        fmtPoints(value, 0),
      ),
      build(
        'Average auton',
        'high',
        (team) => forms.get(team.teamNumber)?.averageAuto ?? null,
        (value) => fmtPoints(value),
      ),
      build(
        'Average teleop',
        'high',
        (team) => forms.get(team.teamNumber)?.averageTeleop ?? null,
        (value) => fmtPoints(value),
      ),
    );

    return list;
  }, [forms, predicted, showsPrediction, teams]);

  return (
    <div className="detail detail--enter compare">
      <header className="charts__head">
        <div>
          <p className="detail__kicker">Compare</p>
          <h2>
            {teams.length === 0
              ? 'Nothing to compare'
              : `${teams.length} highlighted team${teams.length === 1 ? '' : 's'}`}
          </h2>
          <p className="charts__hint">
            Pick a column header to open that team. Averages and the record come from matches that have
            been played here; OPR is FTC Scout&rsquo;s for this event.
            {missing > 0
              ? ` ${missing} other highlighted team${missing === 1 ? ' is' : 's are'} not in this event.`
              : ''}
          </p>
        </div>
        <div className="charts__actions">
          <button type="button" className="button button--ghost button--small" onClick={onClose}>
            Close
          </button>
        </div>
      </header>

      {teams.length === 0 ? (
        <p className="empty">
          None of the highlighted teams is at this event. Highlight teams here, or pick an event they
          play in.
        </p>
      ) : (
        <>
          <div className="compare__scroll">
            <table className="compare__table">
              <colgroup>
                <col className="compare__col-label" />
                {teams.map((team) => (
                  <col key={team.teamNumber} className="compare__col-team" />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="compare__corner">
                    <span className="compare__corner-label">Compare</span>
                  </th>
                  {teams.map((team) => {
                    const logo = assets[String(team.teamNumber)]?.logo;
                    return (
                      <th key={team.teamNumber} scope="col" className="compare__head">
                        <button
                          type="button"
                          className={
                            drafted?.has(team.teamNumber)
                              ? 'compare__team compare__team--drafted'
                              : 'compare__team'
                          }
                          title={`Open team ${team.teamNumber}`}
                          onClick={() => onOpenTeam(team.teamNumber)}
                        >
                          <img
                            className={logo ? 'compare__logo' : 'compare__logo compare__logo--placeholder'}
                            src={logo ?? firstLogo}
                            alt=""
                          />
                          <span className="compare__num">{team.teamNumber}</span>
                          <span className="compare__name">{team.name || 'Unknown team'}</span>
                          <span className="compare__rank">
                            {team.rank === null ? 'Unranked' : `#${team.rank}`}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {/* The pictures come first, so a robot reads above its own column of numbers. */}
                <tr className="compare__row--visual compare__row--first">
                  <th scope="row" className="compare__label">
                    Robot
                  </th>
                  {teams.map((team) => (
                    <td key={team.teamNumber} className="compare__cell compare__cell--chart">
                      <RobotCell team={team} event={event} assets={assets} />
                    </td>
                  ))}
                </tr>
                <tr className="compare__row--visual">
                  <th scope="row" className="compare__label">
                    OPR by event
                  </th>
                  {teams.map((team) => (
                    <td key={team.teamNumber} className="compare__cell compare__cell--chart">
                      <SeasonSparkCell team={team} event={event} />
                    </td>
                  ))}
                </tr>
                <tr className="compare__row--visual">
                  <th scope="row" className="compare__label">
                    OPR this event
                  </th>
                  {teams.map((team) => (
                    <td key={team.teamNumber} className="compare__cell compare__cell--chart">
                      <EventSparkCell team={team} views={views} />
                    </td>
                  ))}
                </tr>
                <tr className="compare__row--visual">
                  <th scope="row" className="compare__label">
                    OPR at this event
                  </th>
                  {teams.map((team) => (
                    <td key={team.teamNumber} className="compare__cell compare__cell--chart">
                      <OprDistribution compact event={event} team={team} />
                    </td>
                  ))}
                </tr>
                <tr className="compare__row--visual compare__row--last">
                  <th
                    scope="row"
                    className="compare__label"
                    title="Each axis is the team’s share of the best at this event; clean matches is the share of its matches with no penalties"
                  >
                    Team profile
                  </th>
                  {teams.map((team) => (
                    <td key={team.teamNumber} className="compare__cell compare__cell--chart">
                      <TeamRadar compact team={team} views={views} field={field} />
                    </td>
                  ))}
                </tr>

                {rows.map((row) => {
                  const ranked = row.better
                    ? row.better === 'high'
                      ? Math.max(...row.values.filter((value): value is number => value !== null))
                      : Math.min(...row.values.filter((value): value is number => value !== null))
                    : null;
                  // A value ties for best when it matches, and only counts as best if it is not the only one.
                  const comparable = row.values.filter((value): value is number => value !== null);
                  const repeatable = comparable.length > 1;

                  return (
                    <tr key={row.label} className="compare__row--stats">
                      <th scope="row" className="compare__label" title={row.title}>
                        {row.label}
                      </th>
                      {row.text.map((text, at) => {
                        const value = row.values[at] ?? null;
                        const best = repeatable && ranked !== null && value !== null && value === ranked;
                        return (
                          <td
                            key={teams[at]?.teamNumber ?? at}
                            className={best ? 'compare__cell compare__cell--best' : 'compare__cell'}
                          >
                            {text}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="compare__note">The best number in each row is picked out in orange.</p>
        </>
      )}
    </div>
  );
}
