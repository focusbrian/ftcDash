import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminView } from './components/AdminView';
import { AutoPlanView } from './components/AutoPlanView';
import { ConfigView } from './components/ConfigView';
import { DataSourceInfo } from './components/DataSourceInfo';
import { EventChartsProvider } from './components/EventChartsContext';
import { ChampionshipProvider } from './components/ChampionshipContext';
import { EventInfo } from './components/EventInfo';
import { EventPicker } from './components/EventPicker';
import { HomePage } from './components/HomePage';
import { LinkBuilder } from './components/LinkBuilder';
import { MatchDetail } from './components/MatchDetail';
import { MatchList } from './components/MatchList';
import { PredictRanking } from './components/PredictRanking';
import { ScoutDashboardView } from './components/ScoutDashboardView';
import { ScoringView } from './components/ScoringView';
import { SettingsMenu } from './components/SettingsMenu';
import { CompareIcon, ChartIcon, FilterIcon, PredictIcon, RankingIcon, ScheduleIcon } from './components/TabIcons';
import { TeamMovementChart, TeamRankChart } from './components/TeamCharts';
import { TeamCompare } from './components/TeamCompare';
import { TeamList } from './components/TeamList';
import { TeamModal } from './components/TeamModal';
import { TeamPage } from './components/TeamPage';
import { TeamSearch } from './components/TeamSearch';
import { useEventData } from './hooks/useEventData';
import { useEventList } from './hooks/useEventList';
import { useSeasonOprFallback } from './hooks/useSeasonOprFallback';
import { useAutoScroll } from './hooks/useAutoScroll';
import { useSettings } from './hooks/useSettings';
import { useSharedAssets } from './hooks/useSharedAssets';
import { useTeamAssets } from './hooks/useTeamAssets';
import { countAssets, overlayAssets } from './lib/assets';
import { pickDefaultEvent, scheduleTiming } from './lib/events';
import { backLinkFrom } from './lib/backLink';
import { latestPlayedMatchId } from './api/normalize';
import { fmtDateRange, fmtTime, matchShortLabel } from './lib/format';
import { buildMatchView } from './lib/model';
import type { MatchView } from './lib/model';
import { applySeasonOpr, rankTeams } from './lib/teams';
import { nextAutoScrollView, dwellMsFor } from './lib/settings';
import { loadDrafted, saveDrafted } from './lib/selection';
import { eventRecords } from './lib/records';
import { buildHash, defaultSeason, EARLIEST_SEASON, parseRoute, type RouteView } from './lib/route';
import type { Side } from './lib/scoring';
import type { TeamStrength } from './types';

/** Which of the two stacked panes a narrow screen shows; ignored on wide layouts. */
type Pane = 'schedule' | 'match';

/** What the left column lists: the match schedule, the team ranking, or the predicted finish. */
type LeftView = 'matches' | 'ranking' | 'charts' | 'predict';

export default function App() {
  const initialRoute = useMemo(() => parseRoute(window.location.hash), []);
  // Read once: the hash carries the route, so the query (and its back link) has to survive it.
  const backLink = useMemo(
    () => backLinkFrom(window.location.search, window.location.href),
    [],
  );
  const [view, setView] = useState<RouteView>(initialRoute.view);
  const [season, setSeason] = useState(initialRoute.season);
  const [code, setCode] = useState<string | null>(initialRoute.code);
  const [matchId, setMatchId] = useState<number | null>(initialRoute.matchId);
  const [teamNumber, setTeamNumber] = useState<number | null>(initialRoute.teamNumber);
  // The live scorer keeps its room and alliance in the URL, so a phone can be handed a link.
  const [room, setRoom] = useState<string | null>(initialRoute.room ?? null);
  const [scoreSide, setScoreSide] = useState<Side | null>(initialRoute.side ?? null);
  const [scoreStats, setScoreStats] = useState(initialRoute.stats ?? false);
  const [pane, setPane] = useState<Pane>(initialRoute.matchId !== null ? 'match' : 'schedule');
  const [leftView, setLeftView] = useState<LeftView>('matches');
  /** The predict list's movement chart takes the right pane instead of the match detail. */
  const [chartsOpen, setChartsOpen] = useState(false);
  /** The right pane shows every highlighted team side by side while this is on. */
  const [compareOpen, setCompareOpen] = useState(false);
  /** The charts and the compare view share the right pane, so opening either closes the other. */
  const toggleCharts = useCallback(() => {
    setChartsOpen((on) => !on);
    setCompareOpen(false);
  }, []);
  const toggleCompare = useCallback(() => {
    setCompareOpen((open) => !open);
    setChartsOpen(false);
  }, []);
  const [highlightTeams, setHighlightTeams] = useState<number[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [draftedTeams, setDraftedTeams] = useState<number[]>([]);
  const {
    settings,
    setApiSource,
    setRefreshSeconds,
    setFollowLatest,
    setHideUnhighlighted,
    toggleAutoScrollView,
    setScrollSpeed,
  } = useSettings();
  const { events, loading: eventsLoading, error: eventsError, source: eventsSource } = useEventList(season, settings.apiSource);
  // The scouting board loads its own event, and the dashboard is not on screen with it, so the app
  // does not fetch that event a second time.
  const {
    data: event,
    loading: eventLoading,
    error: eventError,
    source: eventSource,
    reload,
    refresh,
  } = useEventData(season, view === 'scouting' || view === 'score' ? null : code, settings.apiSource);
  const {
    assets,
    error: assetError,
    setAsset,
    removeAsset,
    replaceAll: replaceAssets,
  } = useTeamAssets();
  const sharedAssets = useSharedAssets();
  // The site's own library is the baseline; anything saved in this browser overrides it.
  const effectiveAssets = useMemo(
    () => overlayAssets(sharedAssets.assets, assets),
    [sharedAssets.assets, assets],
  );
  // Said in the data panel so a library that never arrived is not mistaken for teams without logos.
  const imageLibrarySummary = useMemo(() => {
    if (sharedAssets.status === 'loading') return 'Loading…';
    if (sharedAssets.status === 'failed') {
      return 'Could not be loaded — logos and robot photos fall back to the FIRST logo and kitbot';
    }
    const { teams, images } = countAssets(sharedAssets.assets);
    if (teams === 0) return 'Empty — no logos or robot photos published for this site';
    return `${teams} team${teams === 1 ? '' : 's'} · ${images} image${images === 1 ? '' : 's'}`;
  }, [sharedAssets]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const scheduleListRef = useRef<HTMLDivElement | null>(null);

  const seasons = useMemo(() => {
    const latest = Math.max(defaultSeason(), season);
    const list: number[] = [];
    for (let value = latest; value >= EARLIEST_SEASON; value -= 1) list.push(value);
    return list;
  }, [season]);

  const eventTeams = useMemo(
    () => (event ? Array.from(event.teams.values()) : []),
    [event],
  );

  // Before the event publishes OPR, projections stand on each team's most recent OPR.
  const seasonOpr = useSeasonOprFallback(eventTeams, event?.season ?? null, event?.start ?? null, settings.apiSource);
  const strengths = useMemo(
    () => (event ? applySeasonOpr(event.teams, seasonOpr.values) : new Map<number, TeamStrength>()),
    [event, seasonOpr.values],
  );

  // First visit to an event URL: land on today's event, or the most recent one with results.
  // The landing page (#/) deliberately leaves the viewer there to choose.
  useEffect(() => {
    if (view !== 'dashboard' || code || events.length === 0) return;
    const picked = pickDefaultEvent(events);
    if (picked) setCode(picked.code);
  }, [view, code, events]);

  useEffect(() => {
    // The URL shows whichever panel is open, so a team page does not carry the last match in it.
    const hash = buildHash({
      view,
      season,
      code,
      matchId: teamNumber === null ? matchId : null,
      teamNumber,
      room,
      side: scoreSide,
      stats: scoreStats,
    });
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }
  }, [view, season, code, matchId, teamNumber, room, scoreSide, scoreStats]);

  // Auto-refresh the event (and therefore the match list) on the configured interval.
  // Uses the silent refresh so scores update in place without clearing the page.
  useEffect(() => {
    if (settings.refreshSeconds <= 0 || view !== 'dashboard' || !code) return;

    const id = window.setInterval(() => {
      // Skip while the tab is in the background so we don't burn requests.
      if (document.visibilityState === 'visible') refresh();
    }, settings.refreshSeconds * 1000);

    return () => window.clearInterval(id);
  }, [settings.refreshSeconds, view, code, refresh]);

  useEffect(() => {
    if (event) setLastUpdated(new Date());
  }, [event]);

  // Follow manual URL edits and back/forward navigation.
  useEffect(() => {
    const onHashChange = () => {
      const route = parseRoute(window.location.hash);
      setView(route.view);
      // These pages keep the season already being browsed.
      setSeason((current) =>
        route.view === 'home' || route.view === 'link-builder' ? current : route.season,
      );
      setCode(route.code);
      setMatchId(route.matchId);
      setTeamNumber(route.teamNumber);
      setRoom(route.room ?? null);
      setScoreSide(route.side ?? null);
      setScoreStats(route.stats ?? false);
      if (route.matchId !== null || route.teamNumber !== null) setPane('match');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const views = useMemo(
    () => (event ? event.matches.map((match) => buildMatchView(match, strengths)) : []),
    [event, strengths],
  );

  const highlightSet = useMemo(() => new Set(highlightTeams), [highlightTeams]);

  const hasHighlightedTeam = useCallback(
    (candidate: MatchView) =>
      candidate.sides.some((side) =>
        side.entries.some((entry) => highlightSet.has(entry.teamNumber)),
      ),
    [highlightSet],
  );

  const teamMatchCount = useMemo(() => {
    if (highlightSet.size === 0) return 0;
    return views.filter(hasHighlightedTeam).length;
  }, [views, highlightSet, hasHighlightedTeam]);

  const rankedTeams = useMemo(() => rankTeams(strengths.values()), [strengths]);

  /**
   * The highlighted teams, in the order they were highlighted, limited to those the event knows.
   * `missing` counts the rest so the compare view can say why they are not in it.
   */
  const compareTeams = useMemo(() => {
    const found: TeamStrength[] = [];
    let missing = 0;
    for (const teamNumber of highlightTeams) {
      const team = strengths.get(teamNumber);
      if (team) found.push(team);
      else missing += 1;
    }
    return { teams: found, missing };
  }, [highlightTeams, strengths]);

  // Event-wide records, so a filtered list still stars the true high scores.
  const records = useMemo(() => eventRecords(views), [views]);

  const cycleView = useCallback(() => {
    // The charts are not one of the scrolling lists, so the cycle simply starts at its first.
    const next = nextAutoScrollView(
      settings.autoScrollViews,
      leftView === 'charts' ? null : leftView,
    );
    if (next) setLeftView(next);
  }, [settings.autoScrollViews, leftView]);

  useAutoScroll({
    target: scheduleListRef,
    // Nothing to cycle through (or no event loaded) means nothing to scroll.
    enabled: settings.autoScrollViews.length > 0 && event !== null,
    speed: settings.scrollSpeed,
    // A list with nowhere to scroll is held for the speed's reading time instead.
    dwellMs: dwellMsFor(settings.scrollSpeed),
    view: leftView,
    onCycle: cycleView,
  });

  /** The highlight filter only bites once there is something to keep. */
  const hidingOthers = settings.hideUnhighlighted && highlightSet.size > 0;

  /**
   * Filtering already leaves nothing but highlighted teams in the lists, so the orange accent there
   * would only add noise. The match view still highlights: it is where you read one line-up at a time.
   */
  const accentTeams = hidingOthers ? [] : highlightTeams;

  const visibleViews = useMemo(() => {
    if (!hidingOthers) return views;
    return views.filter(hasHighlightedTeam);
  }, [views, hidingOthers, hasHighlightedTeam]);

  // Ranking and prediction rows follow the same filter, so all three lists agree.
  const visibleTeams = useMemo(
    () => (hidingOthers ? rankedTeams.filter((team) => highlightSet.has(team.teamNumber)) : rankedTeams),
    [hidingOthers, rankedTeams, highlightSet],
  );

  const selectedView = useMemo(
    () => views.find((candidate) => candidate.match.id === matchId) ?? null,
    [views, matchId],
  );

  const detailPanelRef = useRef<HTMLElement | null>(null);
  const selectedMatchId = selectedView?.match.id ?? null;
  const provider = eventSource?.startsWith('Orange Alliance') ? 'Orange Alliance'
    : eventSource?.startsWith('FIRST') ? 'FIRST' : 'FTC Scout';
  const previousProvider = useRef(provider);

  useEffect(() => {
    if (!event) return;
    if (previousProvider.current !== provider) {
      previousProvider.current = provider;
      setMatchId(null);
    }
  }, [event, provider]);

  // Both panels should start at the top when they change, not inherit the previous panel's scroll.
  const openTeam = useCallback(
    (number: number) => {
      // The page opens over the dashboard, so the panes behind it stay where the viewer left them.
      setTeamNumber(number);
      if (settings.followLatest) setFollowLatest(false);
    },
    [settings.followLatest, setFollowLatest],
  );

  const closeTeam = useCallback(() => setTeamNumber(null), []);

  const openTeamPage = useMemo(
    () => (teamNumber === null ? null : strengths.get(teamNumber) ?? null),
    [strengths, teamNumber],
  );

  useEffect(() => {
    const panel = detailPanelRef.current;
    if (panel) panel.scrollTop = 0;
  }, [selectedMatchId, teamNumber]);

  const latestPlayedId = useMemo(() => latestPlayedMatchId(event?.matches ?? []), [event]);

  const selectMatch = useCallback(
    (id: number) => {
      setMatchId(id);
      // A team page is a detour, not a mode: picking a match is always how you get back to it.
      setTeamNumber(null);
      // On a phone the two panes are stacked, so opening a match has to bring it into view.
      setPane('match');
      // Picking a match by hand means the viewer no longer wants to follow the newest result.
      if (settings.followLatest) setFollowLatest(false);
    },
    [settings.followLatest, setFollowLatest],
  );

  // "Follow the latest result": keep the newest played match open, including across refreshes.
  useEffect(() => {
    if (!settings.followLatest || latestPlayedId === null) return;
    setMatchId(latestPlayedId);
  }, [settings.followLatest, latestPlayedId]);

  // Once an event loads, open the first match that has not been played yet.
  useEffect(() => {
    if (!event || event.code !== code) return;
    if (matchId !== null || views.length === 0) return;
    const next = views.find((candidate) => !candidate.match.played) ?? views[views.length - 1];
    if (next) setMatchId(next.match.id);
  }, [code, event, matchId, views]);

  const handleSeasonChange = useCallback((value: number) => {
    setSeason(value);
    setCode(null);
    setMatchId(null);
  }, []);

  const handleSelectEvent = useCallback((value: string) => {
    setCode(value);
    setMatchId(null);
  }, []);

  /** The team page can point at another event of the season; opening it leaves the team page. */
  const openEventFromTeamPage = useCallback(
    (value: string) => {
      setTeamNumber(null);
      handleSelectEvent(value);
    },
    [handleSelectEvent],
  );

  // Crossing out every highlighted team leaves nothing to compare, so the view steps aside.
  useEffect(() => {
    if (compareOpen && highlightTeams.length === 0) setCompareOpen(false);
  }, [compareOpen, highlightTeams.length]);

  const handleAddTeam = useCallback((teamNumber: number) => {
    setHighlightTeams((current) =>
      current.includes(teamNumber) ? current : [...current, teamNumber],
    );
  }, []);

  const handleRemoveTeam = useCallback((teamNumber: number) => {
    setHighlightTeams((current) => current.filter((value) => value !== teamNumber));
  }, []);

  const handleToggleTeam = useCallback((teamNumber: number) => {
    setHighlightTeams((current) =>
      current.includes(teamNumber)
        ? current.filter((value) => value !== teamNumber)
        : [...current, teamNumber],
    );
  }, []);

  const handleClearTeams = useCallback(() => {
    setHighlightTeams([]);
  }, []);

  // Alliance selection: the board is per event, so switching events starts from a clean slate.
  const eventSeason = event?.season ?? null;
  const eventCode = event?.code ?? null;
  useEffect(() => {
    if (eventSeason === null || eventCode === null) return;
    setDraftedTeams(loadDrafted(eventSeason, eventCode));
    setSelectionMode(false);
  }, [eventSeason, eventCode]);

  const toggleDrafted = useCallback(
    (teamNumber: number) => {
      setDraftedTeams((current) => {
        const next = current.includes(teamNumber)
          ? current.filter((value) => value !== teamNumber)
          : [...current, teamNumber];
        if (eventSeason !== null && eventCode !== null) {
          saveDrafted(eventSeason, eventCode, next);
        }
        return next;
      });
    },
    [eventSeason, eventCode],
  );

  const clearDrafted = useCallback(() => {
    setDraftedTeams([]);
    if (eventSeason !== null && eventCode !== null) saveDrafted(eventSeason, eventCode, []);
  }, [eventSeason, eventCode]);

  const jumpToNext = useCallback(() => {
    const next = views.find((candidate) => !candidate.match.played) ?? views[0];
    if (next) selectMatch(next.match.id);
  }, [views, selectMatch]);

  const playedCount = event?.matches.filter((match) => match.played).length ?? 0;
  const timing = useMemo(() => event ? scheduleTiming(event.matches) : null, [event]);

  const charts = useMemo(() => ({ season, views, apiSource: settings.apiSource }), [season, views, settings.apiSource]);

  return (
    <ChampionshipProvider season={season} code={code}>
    <EventChartsProvider value={charts}>
      <div className="app">
      <header className="topbar">
        <div className="brand">
          <a className="brand__home" href="#/" aria-label="FTCDash home">
            <span className="brand__lockup">
              <span className="brand__badge" aria-hidden="true">
                F
              </span>
              <span className="brand__mark">FTC Dash</span>
            </span>
          </a>
          <span className="brand__sub">Schedule · results · OPR projections</span>
          <span className="brand__meta">
            <span className="brand__credit">
              Created by Team 10136{' '}
              <a
                className="brand__credit-link"
                href="https://frostrobofalcons.org/"
                target="_blank"
                rel="noreferrer noopener"
              >
                RoboFalcons
              </a>
            </span>
            <a
              className="brand__source"
              href="https://ftcscout.org"
              target="_blank"
              rel="noreferrer noopener"
            >
              Data from FTC Scout
            </a>
            {eventSource?.startsWith('FIRST') || eventsSource?.startsWith('FIRST') ? (
              <a className="brand__source" href="https://frc-events.firstinspires.org/services/API" target="_blank" rel="noreferrer noopener">
                Data from FIRST
              </a>
            ) : null}
          </span>
        </div>

        {view === 'dashboard' ? (
          <EventPicker
            season={season}
            seasons={seasons}
            onSeasonChange={handleSeasonChange}
            events={events}
            loading={eventsLoading}
            error={eventsError}
            selectedCode={code}
            onSelect={handleSelectEvent}
            apiSource={settings.apiSource}
            trailing={<EventInfo event={event} />}
          />
        ) : null}

        {view === 'dashboard' && event ? (
          <div
            className={`schedule-timing${timing ? ` schedule-timing--${timing.direction.replace(' ', '-')}` : ''}`}
            role="status"
            title={timing
              ? `${matchShortLabel(timing.match)}: scheduled ${fmtTime(timing.match.scheduledStartTime, event.timezone)}, started ${fmtTime(timing.match.actualStartTime, event.timezone)}`
              : 'No match has both a scheduled and actual start time.'}
          >
            <span>Schedule: </span>
            <strong>{timing ? timing.direction === 'on time' ? 'on time' : `${timing.minutes} min ${timing.direction}` : 'timing unavailable'}</strong>
            {timing ? <span> · as of {matchShortLabel(timing.match)}</span> : null}
          </div>
        ) : null}

        <div className="topbar__actions">
          {view === 'dashboard' || view === 'home' ? (
            <SettingsMenu
              settings={settings}
              lastUpdated={lastUpdated}
              disabled={!code || eventLoading}
              onSelectApiSource={setApiSource}
              onSelectRefresh={setRefreshSeconds}
              onRefresh={reload}
              onFollowLatestChange={setFollowLatest}
              onAutoScrollViewChange={toggleAutoScrollView}
              onScrollSpeedChange={setScrollSpeed}
              onOpenAssets={() => setView('config')}
            />
          ) : null}
          {view === 'dashboard' ? (
            <a
              className="topbar__link"
              href={buildHash({ view: 'auto', season, code, matchId: null, teamNumber: null })}
              title="Plan a 30-second autonomous for four robots"
            >
              Auto planner
            </a>
          ) : null}
          {backLink ? (
            <a className="backlink" href={backLink.href} title={backLink.href}>
              <span className="backlink__arrow" aria-hidden="true">
                ←
              </span>
              <span className="backlink__label">{backLink.label}</span>
            </a>
          ) : null}
        </div>
      </header>

      {view === 'config' ? (
        <ConfigView
          teams={eventTeams}
          assets={assets}
          sharedAssets={sharedAssets.assets}
          storageError={assetError}
          onSetAsset={setAsset}
          onRemoveAsset={removeAsset}
          onReplaceAssets={replaceAssets}
          onBack={() => setView(code ? 'dashboard' : 'home')}
          backLabel={code ? 'Back to dashboard' : 'Back to events'}
        />
      ) : view === 'admin' ? (
        <AdminView published={sharedAssets} onBack={() => setView(code ? 'dashboard' : 'home')} />
      ) : view === 'auto' ? (
        <AutoPlanView
          assets={effectiveAssets}
          onBack={() => setView(code ? 'dashboard' : 'home')}
          backLabel={code ? 'Back to dashboard' : 'Back to events'}
        />
      ) : view === 'link-builder' ? (
        <LinkBuilder
          season={season}
          seasons={seasons}
          onSeasonChange={handleSeasonChange}
          events={events}
          loading={eventsLoading}
          error={eventsError}
          source={eventsSource}
        />
      ) : view === 'score' ? (
        <ScoringView
          room={room}
          side={scoreSide}
          stats={scoreStats}
          assets={effectiveAssets}
          onOpen={(nextRoom, nextSide) => {
            setRoom(nextRoom);
            setScoreSide(nextSide);
            setScoreStats(false);
            setView('score');
          }}
          onStats={setScoreStats}
          onBack={() => {
            setRoom(null);
            setScoreSide(null);
            setScoreStats(false);
            setView('home');
          }}
        />
      ) : view === 'scouting' ? (
        <ScoutDashboardView
          season={season}
          code={code}
          apiSource={settings.apiSource}
          assets={effectiveAssets}
          onSeasonChange={handleSeasonChange}
          onSelectEvent={handleSelectEvent}
          onOpenTeam={(teamNumber, teamCode, teamSeason) => {
            setSeason(teamSeason);
            setCode(teamCode);
            setTeamNumber(teamNumber);
            setView('dashboard');
          }}
          onBack={() => setView('home')}
        />
      ) : view === 'home' ? (
        <HomePage
          season={season}
          seasons={seasons}
          onSeasonChange={handleSeasonChange}
          events={events}
          loading={eventsLoading}
          error={eventsError}
          source={eventsSource}
          apiSource={settings.apiSource}
        />
      ) : (
        <main className={`workspace workspace--${pane}`}>
          <div className="panes" role="group" aria-label="Schedule or match view">
            <button
              type="button"
              className={pane === 'schedule' ? 'panes__tab panes__tab--active' : 'panes__tab'}
              aria-pressed={pane === 'schedule'}
              onClick={() => setPane('schedule')}
            >
              Schedule
              {visibleViews.length > 0 ? (
                <span className="panes__count">{visibleViews.length}</span>
              ) : null}
            </button>
            <button
              type="button"
              className={pane === 'match' ? 'panes__tab panes__tab--active' : 'panes__tab'}
              aria-pressed={pane === 'match'}
              onClick={() => setPane('match')}
            >
              {teamNumber !== null
                ? `Team ${teamNumber}`
                : selectedView
                  ? `Match ${matchShortLabel(selectedView.match)}`
                  : 'Match'}
            </button>
          </div>

          <section className="schedule">
            <header className="schedule__head">
              <div className="schedule__title">
                <h1>{event?.name ?? (eventError ? 'Could not load event' : code ? 'Loading event…' : 'No event selected')}</h1>
                <DataSourceInfo
                  eventSource={eventSource}
                  eventListSource={eventsSource}
                  oprFailures={seasonOpr.failed}
                  imageLibrary={imageLibrarySummary}
                  imageLibraryFailed={sharedAssets.status === 'failed'}
                  mode={settings.apiSource}
                  eventDetail={
                    event
                      ? `${event.code} · ${fmtDateRange(event.start, event.end)} · ${event.location.city || event.location.country}`
                      : null
                  }
                />
              </div>
              {eventError ? <p className="schedule__meta" role="alert">{eventError}</p> : null}
              {event && event.matches.length > 0 ? (
                <p className="schedule__stats">
                  <strong>{playedCount}</strong> of {event.matches.length} matches played
                  {event.teams.size > 0 ? (
                    <>
                      {' '}
                      · <strong>{event.teams.size}</strong> teams
                    </>
                  ) : null}
                </p>
              ) : null}

              {event && eventTeams.length > 0 ? (
                <TeamSearch
                  teams={eventTeams}
                  selected={highlightTeams}
                  onAdd={handleAddTeam}
                  onRemove={handleRemoveTeam}
                  onClear={handleClearTeams}
                  statusExtra={
                    <>
                      <button
                        type="button"
                        className={
                          compareOpen
                            ? 'teamsearch__compare teamsearch__compare--on'
                            : 'teamsearch__compare'
                        }
                        aria-pressed={compareOpen}
                        title="Compare the highlighted teams side by side"
                        onClick={toggleCompare}
                      >
                        <CompareIcon />
                        Compare
                      </button>
                      <button
                        type="button"
                        className={
                          settings.hideUnhighlighted
                            ? 'teamsearch__filter teamsearch__filter--on'
                            : 'teamsearch__filter'
                        }
                        aria-pressed={settings.hideUnhighlighted}
                        aria-label="Show only highlighted teams"
                        title={
                          settings.hideUnhighlighted
                            ? 'Showing only the highlighted teams — click to show every team'
                            : 'Show only the highlighted teams'
                        }
                        onClick={() => setHideUnhighlighted(!settings.hideUnhighlighted)}
                      >
                        <FilterIcon />
                      </button>
                      <span>· {teamMatchCount} matches</span>
                    </>
                  }
                />
              ) : null}
            </header>

            <div className="schedule__tabs" role="group" aria-label="Matches, ranking, charts or prediction">
              <button
                type="button"
                className={
                  leftView === 'matches'
                    ? 'schedule__tab schedule__tab--active'
                    : 'schedule__tab'
                }
                aria-pressed={leftView === 'matches'}
                onClick={() => setLeftView('matches')}
              >
                <ScheduleIcon />
                Matches
                {visibleViews.length > 0 ? (
                  <span className="schedule__tab-count">{visibleViews.length}</span>
                ) : null}
              </button>
              <button
                type="button"
                className={
                  leftView === 'ranking' ? 'schedule__tab schedule__tab--active' : 'schedule__tab'
                }
                aria-pressed={leftView === 'ranking'}
                onClick={() => setLeftView('ranking')}
              >
                <RankingIcon />
                Ranking
                {visibleTeams.length > 0 ? (
                  <span className="schedule__tab-count">{visibleTeams.length}</span>
                ) : null}
              </button>
              <button
                type="button"
                className={
                  leftView === 'predict' ? 'schedule__tab schedule__tab--active' : 'schedule__tab'
                }
                aria-pressed={leftView === 'predict'}
                onClick={() => setLeftView('predict')}
              >
                <PredictIcon />
                Predict
              </button>
              <button
                type="button"
                className={[
                  'schedule__tab',
                  'schedule__tab--icon',
                  leftView === 'charts' ? 'schedule__tab--active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-pressed={leftView === 'charts'}
                aria-label="Charts"
                title="Charts"
                onClick={() => {
                  setLeftView('charts');
                  // The charts and the compare view share the pane, so opening charts closes it.
                  setCompareOpen(false);
                  // On a phone the two panes stack, so the charts have to be brought into view.
                  setPane('match');
                }}
              >
                <ChartIcon size={15} />
              </button>
            </div>

            <div className="schedule__list" ref={scheduleListRef}>
              {eventLoading && !event ? <p className="empty">Loading schedule…</p> : null}
              {!code && !eventLoading ? (
                <p className="empty">Choose an event above to load its match schedule.</p>
              ) : null}

              {(leftView === 'ranking' || leftView === 'charts') && event ? (
                hidingOthers && visibleTeams.length === 0 && rankedTeams.length > 0 ? (
                  <p className="empty">
                    No highlighted team is in this event’s ranking. Clear the filter beside the
                    highlighted teams to see everyone.
                  </p>
                ) : (
                  <TeamList
                    teams={visibleTeams}
                    allTeams={rankedTeams}
                    highlightTeams={accentTeams}
                    assets={effectiveAssets}
                    onOpenTeam={openTeam}
                    selectionMode={selectionMode}
                    onToggleSelectionMode={() => setSelectionMode((on) => !on)}
                    draftedTeams={draftedTeams}
                    onToggleDrafted={toggleDrafted}
                    onClearDrafted={clearDrafted}
                  />
                )
              ) : null}

              {leftView === 'predict' && event ? (
                hidingOthers && visibleTeams.length === 0 && rankedTeams.length > 0 ? (
                  <p className="empty">
                    No highlighted team is in the prediction. Clear the filter beside the highlighted
                    teams to see everyone.
                  </p>
                ) : (
                  <PredictRanking
                    teams={rankedTeams}
                    views={views}
                    filterTo={hidingOthers ? highlightSet : null}
                    highlightTeams={accentTeams}
                    assets={effectiveAssets}
                    onOpenTeam={openTeam}
                    chartsOpen={chartsOpen}
                    onToggleCharts={toggleCharts}
                  />
                )
              ) : null}

              {leftView === 'matches' && event && !(hidingOthers && visibleViews.length === 0) ? (
                <MatchList
                  views={visibleViews}
                  selectedId={matchId}
                  highlightTeams={accentTeams}
                  timezone={event.timezone}
                  assets={effectiveAssets}
                  records={records}
                  onSelect={selectMatch}
                />
              ) : null}
              {leftView === 'matches' && hidingOthers && event && visibleViews.length === 0 ? (
                <p className="empty">
                  No matches for the highlighted teams at this event. Clear the filter beside the
                  highlighted teams to see the full schedule.
                </p>
              ) : null}
            </div>
          </section>

          <section className="detail-panel" ref={detailPanelRef}>
            {compareOpen && event ? (
              <TeamCompare
                teams={compareTeams.teams}
                event={event}
                views={views}
                assets={effectiveAssets}
                missing={compareTeams.missing}
                draftedTeams={draftedTeams}
                drafting={selectionMode}
                onOpenTeam={openTeam}
                onClose={() => setCompareOpen(false)}
              />
            ) : chartsOpen && event && leftView === 'predict' ? (
              <TeamMovementChart
                teams={rankedTeams}
                views={views}
                assets={effectiveAssets}
                highlightTeams={accentTeams}
                filterTo={hidingOthers ? highlightSet : null}
                draftedTeams={draftedTeams}
                drafting={selectionMode}
                onOpenTeam={openTeam}
                onClose={() => setChartsOpen(false)}
              />
            ) : event && leftView === 'charts' ? (
              <TeamRankChart
                teams={visibleTeams}
                allTeams={rankedTeams}
                views={views}
                assets={effectiveAssets}
                highlightTeams={accentTeams}
                draftedTeams={draftedTeams}
                drafting={selectionMode}
                onOpenTeam={openTeam}
                onClose={() => setLeftView('ranking')}
              />
            ) : (
              <MatchDetail
                view={selectedView}
                event={event}
                loading={eventLoading}
                error={eventError}
                assets={effectiveAssets}
                highlightTeams={highlightTeams}
                onOpenTeam={openTeam}
                onJumpToNext={jumpToNext}
              />
            )}
          </section>
        </main>
      )}
      {teamNumber !== null ? (
        <TeamModal label={`Team ${teamNumber}`} onClose={closeTeam}>
          {openTeamPage && event ? (
            <TeamPage
              team={openTeamPage}
              event={event}
              views={views}
              asset={effectiveAssets[String(openTeamPage.teamNumber)]}
              highlighted={highlightSet.has(openTeamPage.teamNumber)}
              onToggleHighlight={() => handleToggleTeam(openTeamPage.teamNumber)}
              onSetAsset={setAsset}
              onRemoveAsset={removeAsset}
              assetError={assetError}
              onBack={closeTeam}
              onSelectMatch={selectMatch}
              onOpenEvent={openEventFromTeamPage}
            />
          ) : (
            <div className="team-page">
              <header className="team-page__head">
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={closeTeam}
                >
                  ← Back
                </button>
                <p className="detail__kicker">Team {teamNumber}</p>
                <p className="empty">
                  {eventLoading || !event
                    ? 'Loading team…'
                    : 'This team is not in the selected event.'}
                </p>
              </header>
            </div>
          )}
        </TeamModal>
      ) : null}
      </div>
    </EventChartsProvider>
    </ChampionshipProvider>
  );
}
