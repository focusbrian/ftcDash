# FTCDash

An FTC event dashboard built on the [FTC Scout API](https://ftcscout.org/api). Pick a season and
event, browse the match schedule on the left and click any match to see either the **recorded
result** or, when the match has not been played (or scored) yet, an **OPR-based projection** with
anticipated auto and teleop scores.

The header shows how many minutes the event is ahead of or behind schedule, based on the most
recently started match with both scheduled and actual start times. Hover over the indicator to see
those times. Values are rounded to the nearest minute; a difference under 30 seconds is on time.

You can also highlight every match a team plays (search by number or name), and upload team logos
and robot photos from the configuration page so they appear in the match view.

## Quick start

Double-click **`start.cmd`**: it finds Node.js, installs the dependencies the first time, starts the
dev server and opens the app at http://localhost:5173. Extra arguments are passed to Vite, so
`start.cmd --host` serves the app to other devices on your network (handy for checking it on a
phone).

Or by hand:

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + production build into dist/
npm run package  # build for a host and zip dist/ as ftcdash-site.zip
npm test         # unit tests (Vitest)
```

FTC Scout serves GraphQL with CORS enabled, so a static site can use it without credentials. If
FTC Scout does not respond within 20 seconds, the dashboard reports a timeout.

Automatic mode tries FIRST first, then The Orange Alliance, then FTC Scout. On PHP hosts the key
comes from `TOA_API_KEY`, or from a file named `ftcdash-toa-key` (or `toa-token`). The file is looked
for, in order, in `FTCDASH_PRIVATE_DIR`, the directory **above the web document root** (for cPanel,
beside `public_html`), and `~/.ftcdash-private`. The same folders are searched for the FIRST
credentials. Set `FTCDASH_PRIVATE_DIR` in the PHP environment when the keys live somewhere else
entirely — one folder can hold every provider's file. Restrict permissions to the server user; never
place a key in the site directory, source control, or the browser. The PHP host needs PHP 8.1+, the
`openssl` extension with a CA bundle, and write access to one of those directories.

The endpoint caches responses in `ftcdash-toa-cache`, created in the first writable private folder
from that list: active events and current-season lists for two minutes, a team's event list for an
hour, finished events and old seasons for one day. An event is one cache entry covering its matches,
teams, rankings and match details — the last of those is where the season's bonus ranking-point flags
live. Requests refresh expired entries; if a refresh
fails, the last cached response is shown with its timestamp and a stale warning. The event picker and
dashboard identify the source. Orange Alliance's total OPR is not a compatible auto/teleop split, so
event OPR is instead calculated from completed match scores when available.

FIRST is tried before Orange Alliance. Configure `FIRST_API_USERNAME` and `FIRST_API_TOKEN` in the
PHP server environment, or put each value in its own private file, `ftcdash-first-username` and
`ftcdash-first-token`, beside the document root — or in a `.ftcdash-private` folder in the server
user's home directory (`FTCDASH_PRIVATE_DIR` points at another location). Do not put credentials in
the site directory, source control, browser, or response samples. FIRST's API is for
**non-commercial use only**; see
its [API information and terms](https://ftc-events.firstinspires.org/api).

FIRST responses are cached in `ftcdash-first-cache`, in the same private folder the key was found
in, with the same two-minute active and one-day finished-event policy and stale warnings. FIRST does
not publish
OPR: both fallbacks estimate event OPR from scored qualification alliances (or playoffs if no
qualifications were played), excluding disqualified or inconsistent alliance scores. Older Orange
Alliance events publish `-1` for the driver-controlled split, so a side's teleop points are derived
from its final score (auto + teleop + penalties) whenever that reconciles; a played match with no
posted breakdown is treated as unscored instead of failing the event. Match payloads carry only team
numbers, so the event's team list names every participant in the schedule. These estimates may
differ from FTC Scout, and an event with no scored matches has no event OPR of its own.

Season OPR history uses the same provider order and calculated match-score splits; FTC Scout remains
necessary for world/regional rankings, and answers a team's awards when FIRST has none. Historical event data is shared in one browser
cache and cached on the server. History failures are reported; stale history is logged in the
browser console. Match IDs differ between providers, so selected matches reset when switching
sources. Static hosts without PHP cannot use either fallback.

Before an event scores its first match, each team's projection stands on its own most recent OPR
from an event that finished before this one started — this season first, then the previous one. That
means one team's event list per team, so it is walked one request at a time and the board fills in
as teams resolve. Team event lists are cached for an hour on the server, finished event payloads for
a day. When Orange Alliance answers `429 Too Many Requests`, the proxy backs off, then stops calling
the provider for a minute and reports the failure rather than hammering it.

If FIRST returns HTTP 503, check the PHP server error log for entries beginning `FTC Dash FIRST`.
The app also reports whether the failure concerns server credentials, FIRST rejecting access, an
upstream request, or another server error. When the credentials themselves are absent the response
also names which one (`"missing": ["username"]` or `["token"]`) without revealing either value, and
the log lists the folders that were searched. Never share credentials when requesting support. Both
fallbacks call their provider over PHP's HTTPS stream wrapper, so the PHP build needs the `openssl`
extension and a CA bundle (`openssl.cafile` or `openssl.capath`); without them every request fails
before it leaves the server, and Orange Alliance reports it as HTTP 503.

If Node.js is not installed, `start.cmd` falls back to a portable copy in `.node\` (git-ignored);
delete that folder once `node --version` works in a terminal.

## How it works

### Data

When FTC Scout is used, event data comes from GraphQL (`src/api/queries.ts`) against
`https://api.ftcscout.org/graphql`:

- `eventByCode(season, code)` → event metadata, every match with its line-up (alliance, station,
  surrogate/no-show/DQ flags) and published scores, plus each participating team's event stats.
- `eventsSearch(season, limit)` → the event picker list (cached in memory per season).

The team page adds two ranking lookups, both cached for the session (`src/api/rankings.ts`):
`teamByNumber(number).quickStats(season)` gives the worldwide OPR rank and the size of the field, and
`teamsSearch(region)` lists a whole FTC Scout region (~1,000 teams in one request) so the same rank can
be counted among the event's region.

Team lookups start at FIRST: `/first/?season=&team=` returns the team's record (short name, school)
and the events it played that season, so one request names the team and narrows a search to its
events. FTC Scout's `teamByNumber` answers instead when FIRST has no record of that team, and on hosts
where the FIRST proxy is not configured (`src/api/teamLookup.ts`).

A name search uses `/first/?season=&search=` the same way: it walks the season's team list (about
thirty pages, so the list is cached on the server for an hour, or a day for past seasons) and matches
team numbers by prefix, then names and schools.

A team's season awards come from `/first/?season=&awards=` — one request for
`/{season}/awards/{teamNumber}`, with each assignment named from `/{season}/awards/list` and joined to
the event it was given at (name and date) using the season's event list. Assignments sit with the team
lists rather than live scores, so they are cached for an hour, or a day for past seasons. FIRST is
authoritative for the events it runs, so its names are shown verbatim — an award such as "Inspire
Award Finalist" already carries its placing, and no ordinal is invented. Where FIRST has no record of
the team (or the proxy is not configured) the awards block falls back to FTC Scout's typed awards in
`src/hooks/useTeamAwards.ts`.

Advancing teams come from `/first/?season=&championship=` — the event code being viewed. The proxy
looks that event up in the season's FIRST list, takes its `regionCode`, and reads the team list of
every `Championship` event FIRST publishes in the same region, returning the union as
`championshipTeams` plus the championship events' names. A region can run more than one (Michigan
splits NW and SE), so the lists are unioned; a split championship also publishes each division as its
own `Championship` entry, and those are dropped because their names contain the parent's. A
championship event itself has no list to point at, and an event FIRST gives no region gets none
either — neither shows a badge. The lists are cached for an hour, or a day for past seasons. The
browser reads them once per event in `src/hooks/useChampionshipTeams.ts` and marks each matching team
number with a gold trophy (`src/components/ChampionshipBadge.tsx`), whose tooltip — and accessible
name — names the championship. It uses FIRST even when the event itself came from another source, and
shows nothing when the FIRST proxy is unavailable.

The `/admin/` page names teams from Orange Alliance instead — `/toa/?season=&search=` returns its own
ranked team search in one request, cached for an hour — and falls back to FIRST's `search`, then to
FTC Scout's `teamsSearch`, where Orange Alliance is not configured.

An event's livestream is published for the event and never per match: `liveStreamURL` on the event,
either a YouTube link or a page that indexes the event's days (FIRST in Michigan sends a `fimav.us`
page listing a practice stream and each day). A browser can read neither that page nor YouTube's, so
`/stream/?url=…` does the reading on the server — the PHP endpoint on ftcdash.com (CORS-open, cached
for 15 minutes), or a Vite plugin under `npm run dev` — and answers the broadcasts the URL is made of
with when each went on air. `src/lib/stream.ts` needs nothing more to place a match: the match's own
start time against the broadcast's. Because a two-day event has two broadcasts and the API carries
only the one URL, `/admin/` can pin a link and an offset per day for everyone —
`livestreams.json`, which the match page reads before it falls back to the published stream.

FTC Scout models scores and stats with **one type per season** (`MatchScores2025`,
`TeamEventStats2026`, …). All of them expose the same fields used here — `autoPoints`, `dcPoints`,
`totalPoints`, `totalPointsNp` — so the query is assembled from a single field list instead of
duplicated hand-written fragments. The 2020/2021 remote seasons are the exception: they store a
single alliance per match and put the score on the root type, which `normalizeScores` handles.

### Real results vs projections

A match shows recorded scores when FTC Scout has published a score for every alliance
(`match.sides.every(side => side.scores !== null)`). Otherwise — upcoming matches, or played matches
whose score has not been posted yet — the dashboard projects:

- **Auto** = Σ `opr.autoPoints` of the teams on that alliance.
- **Teleop** = Σ `opr.dcPoints` (driver-controlled) of those teams.
- **Total** = auto + teleop, which matches `opr.totalPointsNp`; penalty points are excluded.
- A team with no OPR from this event yet stands on its most recent available OPR from an event that
  ended strictly before this event starts, including the previous season when necessary. It is
  shown in parentheses and labeled with its source event so it never reads as earned here.
- Teams with nothing published anywhere count as zero and are called out in the card.
- Negative OPR components (the regression can produce them) are floored at zero.

`OPR` is a least-squares estimate of a team's contribution from an event's matches, so
projections sharpen as the event progresses and can be noisy after only a couple of matches.

### Win probability

Each alliance total is treated as a normal distribution centred on its projection. The spread is
the combined per-team deviation (`dev.totalPointsNp`, falling back to 15% of the projection plus a
floor when a team has no deviation), so closeness and past volatility both move the number. The
probability is clamped to 0.5–99.5% so a lopsided matchup never reads as a certainty.

## Reading the UI

- **Landing page (`#/`):** the bare site URL opens a picker rather than auto-selecting an event. It
  introduces the site as a pit dashboard in one line — the schedule, real results and projected
  scores — above a season switch, a search box that takes an event code, part of an event name or a
  bare team number, and three lists — **Happening now**, **Upcoming** and **Recently finished**, six
  rows each with a "Show all" switch for the whole season. The button under the intro jumps straight
  to the live event, or to the latest one with results. Every row is a real link (`#/2026/USCITEQ`),
  so it can be opened in a new tab. The wordmark in the header returns here from anywhere.
- **Schedule (left):** one card per match, grouped into Qualification / Playoff / Semifinal / Final.
  Each card shows the alliance line-up — team logos with their numbers — and the total, with a
  `FINAL` or `PROJ` chip.
- **Record stars:** the match holding the event's highest single-alliance score carries a gold ★ just
  left of its `FINAL` chip; the highest autonomous and highest teleop runs get smaller blue and green
  ★s beside it. Ties are all starred, projected matches never are, and seasons that recorded a single
  alliance total without an auto/teleop split don't earn the split stars. Hover a star for the value.
- **Team ranking (left):** the Matches / Ranking / Predict switch above the list swaps the
  schedule for every team at the event, with a **Rank / OPR** control at the top of the list choosing the
  order: the official table, or strongest OPR first (the left column becomes the OPR position and the
  official rank moves into the detail line). Those OPR positions are numbered across the whole event,
  so filtering teams out never renumbers the ones left. Rows carry rank, number and name, OPR total,
  then the auton/teleop split with ranking points and matches played. Until the event publishes OPR,
  the OPR column carries the team's season OPR at that point in parentheses instead of a dash, and the
  row's detail line labels it `Prior-event OPR`. Teams that are not ranked yet fall in below the ranked
  ones, best OPR first. Clicking a team opens its page in a modal over the whole schedule; hovering a
  row shows the same team summary card. On touch screens, where there is no hover, each row carries an
  ⓘ button that opens the summary as a centred sheet with a backdrop — tap it, the ×, or anywhere
  outside to dismiss (Escape works too).
- **Predict (left):** predicts the final qualification ranking. Each team keeps the ranking points it
  has banked and gains the points its remaining matches are expected to produce — two for a win, plus
  its own observed bonus-point rate, weighted by each match's projected win probability — so the list
  shows the projected total, the team's place now, and how far it moves (▲/▼). The switch at the top
  swaps it for **schedule difficulty**, which ranks teams by the OPR of the alliances on their
  schedule, hardest first. A second switch beside it chooses which matches that difficulty is read
  from: **Remaining** (the default) looks only at matches still to play, **Played** looks only at
  matches already scored, and **All** combines both. Each difficulty row shows the OPR of the partner
  it draws, the margin between its own OPR and the opposition's (`+` green, `−` red), and how many
  matches that scope counted (`6 to play`, `6 played`, or `6 played · 2 to play`); the list re-ranks
  when the scope changes, and teams with no matches in that scope drop to the bottom with dashes.
  Playoff matches and the 2020/2021 single-alliance seasons are left out, since neither decided a
  qualification rank on head-to-head results.
- **Alliance selection (Ranking tab):** the **Draft** button beside Rank / OPR turns the ranking into
  a selection board. Each row gains a box on its left: press it to cross the team off — struck through
  and darkened in place, without moving in the order, so the ranking still reads as a ranking. A line
  above the list counts what is left (`18 of 23 left`), **Reset** clears the board and the box puts a
  crossed-off team back. The row itself still opens that team's page, so the board never costs you the
  way to look at a robot. Crossings are remembered per event in this browser, so a reload mid-selection
  keeps them, and the board itself only shows while Draft is on.
- **Charts (right, from the chart icon to the right of Predict):** the Charts tab keeps the
  ranking list on the left and puts a chart of the whole event in the detail panel; leaving the tab,
  or **Close**, brings the match detail back. Picking a team from the list, from a chart or from a
  card still opens its page, and Back returns to the charts.
  - The panel draws one bar per team with its logo, number and name, in the
    official order: **RP** makes each bar the ranking points the team has banked (the biggest haul
    runs the full width), and **OPR** makes it the team's OPR total against the strongest team there.
    Every row is still a button into that team's page.
  - **Consistency** makes each bar how little the team's score moved between its matches: 100% means
    its alliances posted the same non-penalty points every time it played, and a low number means the
    results swung. The figure is `100 − 100 × spread ÷ mean` over the points a robot shared in, from
    the played qualification matches (playoffs when the event has none), so it needs two matches before
    a team is scored and shows a dash until then. **Tier List** bands the same field into five coloured
    blocks by its share of the best OPR at the event — S at 85% or more, A at 70%, B at 55%, C at 40%
    and D below that — with the teams strongest first inside each band. Each band is a row of team
    cards: the logo, the team number and its OPR total, under that band's letter. Hovering or focusing
    a card opens the same team summary the ranking list shows — rank, matches, OPR auto/teleop/total,
    ranking points, the season's current and highest OPR, and both sparklines — and clicking it opens
    the team's page. **Scatter** puts OPR across
    and consistency up over a tall plot (about half the window's height) so chips of similar teams
    stay apart: the top right is a team that scores a lot and scores it every match, the
    bottom right one that scores a lot but swings. Each chip wears the team's logo and number, opens
    the same summary on hover or focus, and is a button into the team's page; a chip that would land
    on another steps clear by a few per cent so both stay readable.
  - The same panel's **Story** mode plots the ranking through the event: one line per team, the
    qualification matches left to right, and the rank that match left it in top to bottom — so a
    climb is a line going up. Every team is on the chart from the first match to the last, whether it
    played or not, so nothing appears or vanishes part-way across; a dot marks the matches a team
    actually took the field in (surrogates and playoffs stake nothing) and a `▲`/`▼` marks the matches
    where the position moved, coloured for the highlighted teams only. Beside the chart, holding still
    while it scrolls, is a rail of every team in the order it finished — logo, number and name on the
    same row its line ends on, joined to the line by a short tick — and a row there opens that team.
    The chart opens scrolled to its end, where every line runs out into its own row; scrolling back
    into the event cuts the lines at the edge, so the ticks step aside rather than point at a team
    mid-story. The columns widen to fill the panel, so on a full screen the lines spread out to meet
    the names instead of stopping short of them. **All teams** draws the whole field faint behind the
    ones being followed,
    **Highlighted** shows just those, and hovering a line picks out the nearest team (the rail row
    lights up with it); hovering the rail lights the line the same way. Hovering a dot says what
    happened in that match
    (`Q14 · 5 RP · 2 for the win + 3 bonus (swarm, pollinator 1, pollinator 2) · #4 → #1`). The rank is
    computed from the published scores — ranking points per match, then average non-penalty points,
    then team number — so where a source leaves out bonus points a team can sit a place off the
    official table; that caveat travels with the chart.
  - The **Predict** list keeps its own chart button: today's ranking down the left with a logo, number
    and name on each rung, the predicted finish down the right, and a curved arrow joining the two for
    every team — arrows cross where teams swap places, and the right column labels the move (`▲3`,
    `▼1`, `holds`). It runs on the same `predictRankings` numbers as the list beside it.
- **Team page (over the dashboard):** clicking any team in the ranking, the prediction, a match card
  or a chart opens its page as a large dialog over the dashboard — most of the window, closed with
  **Back**, Escape, or a click beside it, leaving whatever was behind it untouched. The page is
  a synopsis of that team: logo, number and name, school, then its event rank, win–loss record,
  ranking points and OPR split, beside the robot photo (or the kitbot placeholder), then its season
  standing — worldwide, as FTC Scout ranks it, and within the event's region (Michigan, Ontario, …) —
  each counted out of the teams with a published OPR total that season. Below that are the
  current and highest published season OPR with their event names, and the same two sparklines as
  the hover card — the whole season against its previous-season anchor, and the
  running estimate through this event — and both are readable: hover across either chart (or tab to it
  and use the arrow keys) to see the event name and date, or the match with its partners and
  opposition, plus that point's auto, teleop and total; click or tap to pin the bubble, which carries
  an **Open event** / **Open match** button for the thing you are pointing at. A third card puts the
  team in the field: **OPR at this event** bins every team's OPR total there into twelve bands (the
  tallest is five teams, in the example of a 29-team qualifier), fills the team's own band in orange,
  and drops a dashed marker with the team's value at its exact spot — so a long tail and a tight pack
  look different at a glance. The legend carries the team's total and the field's range, and the line
  underneath reads the standing out loud (**10th of 29 by OPR total — ahead of 19 teams**, or
  **Highest OPR at this event** at the top). Hovering a band names its range and how many teams land in
  it. A fourth card draws the team as a radar over seven axes — OPR total, its auton and teleop halves,
  average ranking points, consistency, how many of its matches were clean and the share of its
  matches it won — each scaled to the best team in the field so the outline reads against a full rim.
  The fouls axis is **Clean Matches**: the share of the team's matches whose alliances were
  charged no penalties at all, scaled across the field's own spread so the cleanest team reaches the
  rim and the one that always gave a penalty away sits at the centre (a field where every team is
  equally clean is level at the rim), with a line under the chart saying what it counts.
  The numbers are listed under the chart, so the shape is never the only way to read it. Then every
  award the team won this season with its placement
  and event, and finally each of its matches here with a W/L mark, partner and opposition, the ranking
  points it earned and the score, and a click through to the match itself. Ranking points are two for a
  win and one for a tie; the season's bonus points are added per alliance when the source publishes
  them — FTC Scout from 2025 on, and Orange Alliance in its match-details payload — with the earned
  bonuses named in the tooltip. Where a source publishes none, the tooltip says so rather than
  assuming zero. The same chips sit on each team row of a completed match in the detail panel.
  **Back** (or the browser's back button, since the team is in the
  URL, or Escape) closes the dialog and leaves the dashboard exactly as it was — and picking any
  match on the page closes it too, opening that match in the detail panel. **+ Highlight**
  beside it adds the team to the
  highlight list the search box builds (it reads **✓ Highlighted** once it is in, and clicking again
  removes it). **✎ Edit** opens the same logo and robot uploader the configuration page offers, right
  on the team: upload or replace either image, or remove one, and the page, the schedule cards and the
  alliance line-ups all pick it up — the robot photo is saved against the event's season. Images stay
  in this browser only.
- **Finding an event:** the filter above the event list matches an event code or name. Typing a bare
  team number — `10136` or `#10136` — searches the same providers the event data uses, in the same
  order: FIRST first, then Orange Alliance, then FTC Scout (or only the source pinned in settings).
  It narrows the list to the events that team attended that season and shows the team's name and
  event count underneath; a number with no events falls back to the full list, and a provider that
  fails is reported rather than passed off as "no events". The landing page's search box answers the
  same way.
- **Event info:** the ⓘ button beside the event picker opens a card with the event type, dates, venue,
  street address, city and time zone, plus shortcuts for directions (Google Maps), the event's FTC
  Scout page, and its own website or livestream when FIRST publishes one. It closes on Escape, an
  outside tap, or when you switch events.
- **Team highlight:** the search box under the event header matches a team by number *or* name
  (exact number, then number prefix, then name/school). Picking a team adds it as a chip, and you can
  keep adding teams — each chip has its own × and the ✕ at the end of the box clears them all. Every
  match containing any highlighted team is highlighted, and those teams' numbers turn orange on the
  cards and in the alliance list. The small **filter button beside the chips** narrows the schedule,
  the ranking and the prediction to just those teams — the tab counts follow the filter, those lists
  drop the orange accent since everything left is highlighted (the match view keeps it), and with
  nothing highlighted it leaves every list complete.
- **Compare the highlighted teams:** the **Compare** button beside the chips swaps the detail panel for
  one column per highlighted team — logo, number, name and rank across the top, then a row each for
  event rank, ranking points, record, OPR total/auton/teleop, predicted rank (when matches are still
  to be played), matches played, average and high score, and the average auton and teleop split. The
  best number in each row turns orange, ties included, so two alliance candidates can be read against
  each other without arithmetic — and the record row is judged by win percentage rather than by wins,
  with a tie worth half a win, so 6–0 outranks 7–2. The pictures come first, in the same table and directly under each
  column's header: a **Robot** row (the season's photo, or the kitbot placeholder), then **OPR by
  event**, **OPR this event**, **OPR at this event** and a **Team profile** radar — the team page's
  four charts, each dropping its own title because the row names it, with the caption, legend and
  hover tooltips intact. The radar keeps only its shape and axis names, since its numbers are in the
  rows below and the row label's tooltip explains the clean-matches axis, and the
  numbers follow below a firmer rule. Columns are a fixed 208px, so two teams fit a narrow panel and more scroll sideways with
  the label column pinned. Averages and the record come from matches that have actually been played
  here; a projected match contributes nothing. Column headers open that team's page, and coming back
  from it returns to the comparison. Teams crossed off on the alliance board are struck through here
  too.
- **Click a team to open it:** in the alliance cards on the right, clicking a team row opens that
  team's page over the dashboard (the same page the ranking and prediction open), where **+ Highlight**
  adds it to the list and **✓ Highlighted** takes it back out — so a team is inspected first and
  filtered from there, never filtered as a side effect of looking at it.
- **Team summary on hover:** hovering — or keyboard-focusing — a team in either the schedule or an
  alliance card pops up a small summary beside the row with its event rank, matches played, OPR
  auto/teleop/total, and average ranking points. Two sparklines show how the team's OPR moved: one
  across every event of the season, and one running estimate after each qualification match of the
  current event. Every plotted event or match has a marker. The season line starts at the OPR the
  team finished last season with (a hollow anchor); an event without OPR keeps its
  place, holding the last published value in parentheses (“(24.3)”) with a hollow marker. If there
  is no earlier value, a neutral marker on the axis and dashes in the tooltip indicate unavailable
  OPR, not zero. Lines leading to completed events are solid; carried values at unfinished events
  have dashed incoming lines. Current and highest season OPR show their source events and exclude
  carried estimates; when only a previous-season anchor exists, current OPR identifies that season.
- **Detail (right):** scheduled time and status, the scoreline (real or projected), a Red/Blue win
  probability bar for projections, then per-alliance cards with the auto/teleop/total split and each
  team's OPR contribution, event rank, and surrogate/DQ/no-show flags. Picking another match fades
  the panel into the new one — a background refresh of the same match does not, and visitors who
  prefer reduced motion skip the fade.
- **The event livestream under the scores:** when the event publishes a stream (FTC Scout's
  `liveStreamURL`), a card under the verdict offers it, closed until it is asked for so opening a
  match is not a page of YouTube. **▶ Watch the stream from Q12 · 1:55:15** opens the embedded
  player at the second that match began — the match's own start time against the broadcast's — and
  the button then seeks back to it after you have wandered off (**Jump to Q12 · 1:55:15**). **Open on
  YouTube** takes the same timestamp out to the watch page. Which broadcast a match belongs in is
  worked out from the same two times: an event's stream URL is often an index of its days (FIRST in
  Michigan links a `fimav.us` page with a practice stream and a Day 1), so the latest broadcast that
  had gone on air by the time the match started is the one used. The reading of those pages happens
  on a server — `/stream/?url=…`, the PHP endpoint on ftcdash.com (CORS-open, like `/scoring/`) or a
  Vite plugin when running `npm run dev` — because a browser cannot read YouTube itself; a stream
  that is not YouTube (a Twitch channel, an index page with nothing on it) falls back to a plain
  link, and a match without a start time is just the player. The API publishes no per-match
  timestamp, so the second is computed; `src/lib/stream.ts` has the arithmetic and the parsers.
  - **A stream of your own, one per day:** the link and offset can also be set by hand — **＋ Add a
    stream link** on the card (the events that publish no stream show only that line), or **✎ Edit
    stream** to correct one that has. Paste the link and say where the match on screen starts in the
    video (`1:55:15`, `55:15` or a plain second count); that one offset covers the day, because the
    rest of its matches are placed by their own clock against the anchoring match's. A pin belongs to
    the day the anchoring match was played on where the event is — a two-day event is usually two
    broadcasts (a Day 1 video and a Day 2 video), and FTC Scout only ever publishes one URL — so
    each day takes its own link: **Add a stream link** on a day-two match pins day two, and the
    card wears a `MANUAL` chip with that date (`Nov 27`) beside it. A pin wins over the published
    stream for its day, is remembered per event in this browser (like the selection board), and
    **Remove** gives the card back to the published stream — or back to no stream at all. Pins the
    site set for everyone from `/admin/` wear a `SHARED` chip instead (`Event livestreams` there),
    and one of your own still wins over them. A
    published stream that cannot place a match and did not even start on its day is treated as
    another day's broadcast rather than this match's stream, so the card offers to take a link for
    the day instead of opening the wrong afternoon. Pinning needs a played match to measure from, so
    the offset is only asked for where there is a start time.
- **Robots:** team logos appear beside team numbers in both the schedule and the alliance cards
  (teams without a logo show the FIRST logo as a placeholder), and uploaded robot photos stand in a
  line-up above their alliance card — tucked behind the card like fighters entering the arena, with
  two robots overlapping slightly and a tight drop shadow keeping them visually separate. A team with
  no photo yet stands in as the same kitbot at 30% opacity, so the line-up is always there to be
  filled and a placeholder is never mistaken for the real robot.
- **Settings:** the gear in the header opens the settings menu, which is remembered in this browser.
  - **Event data source** defaults to Automatic (FIRST, then Orange Alliance, then FTC Scout). Choose
    a specific source to test it directly: event lists, event data and OPR history use only that source and show
    errors rather than falling back. This setting also applies to the scouting board. Other data,
    including world rankings (and awards, which otherwise use FIRST then FTC Scout), may still use
    FTC Scout. Server-side fallback
    caches still apply, and a stale response is labeled. Return to Automatic for normal fallback.
  - **Match list refresh** sets how often the match list re-fetches — Off, 10s, 15s, 30s, 1m or 2m
    (default 2m). Refreshes run in the background: scores update in place without unmounting the
    page, resetting your scroll position or dropping the selected match, and they are skipped while
    the tab is hidden. “Refresh now” forces an immediate update.
  - **Follow latest result** keeps the most recently played match open in the detail panel, including
    as new scores arrive on a refresh. Picking a match by hand turns it back off.
  - **Auto-scroll** picks which of the left column's lists take part — Matches, Ranking and Predict,
    any combination. A chosen list scrolls itself at **Speed** (Slow 20 px/s, Medium 40, Fast 80),
    then hands over to the next one in the order above and starts again from the top, so an
    unattended screen works through the whole event. A list with nothing to scroll — which is what
    the highlight filter usually leaves — is simply held on screen instead, for 9s at Slow, 6s at
    Medium and 3.5s at Fast. Resting the pointer on the list, turning a wheel or grabbing it hands
    control back — the list waits while you read and picks up again a couple of seconds after you
    leave. Nothing selected leaves the lists still. Cards passing under the tabs fade out rather than
    meeting a hard edge.
  - **Team assets** at the bottom of the menu opens the configuration page.
- **Celebration:** when a played match has a winner, that alliance's card gets a light confetti
  animation — clipped to the card, behind its text, and clear of the robot line-up. It is skipped
  entirely when the visitor prefers reduced motion.
- **URLs** are shareable: `#/` is the landing page, `#/2026/USMIWMM4/m/9` is season, event code and
  match id, `#/2026/USMIWMM4/t/10136` opens a team page, and `#/config` opens the asset configuration.
  The season and event pickers stay in sync with the URL.
- **Back link:** a host page can pass `?back=<url>` (before the `#`) and a back button appears at the
  right of the header, beside the settings gear, pointing there — so the dashboard reads as part of the
  larger site. See [Adding a link back to your own site](#adding-a-link-back-to-your-own-site-back) for
  the exact URL to build.

### On a desktop

The match view is sized to land whole on a 1080p screen: with the browser chrome taking its share,
the header, verdict, robot line-up and both alliance cards fit without scrolling (about 520px of
content under a 96px header, which leaves headroom even at 125% display scaling ~730px of viewport).
Above 720px wide the chrome runs a notch tighter than the phone layout — shorter header, verdict and
alliance cards, a 150px robot line-up — so the schedule list shows four matches instead of three.

Both detail views fill whatever width the panel has rather than sitting in a 1080px column: the
verdict and the two alliance cards spread across it, and the team page — now a dialog over the
dashboard, up to 1280px wide and 94% of the window tall — puts its four chart cards (the
season, this event, the field's OPR distribution and the seven-axis team profile) in a row, with
awards on the left and its
matches on the right once the viewport passes 1100px (the six stat numbers become one row above
1440px).

### On a phone

Below 720px wide the two columns become one pane at a time, with a **Schedule / Match** switch under
the header: tapping a match in the schedule opens it and switches to the Match pane, and the switch
takes you back. The schedule pane scrolls as a single column, so the event header and team search
scroll away instead of being pinned above a short list.

The event picker collapses into a button in the header showing the current event code and name;
tapping it opens a menu with the season, event filter, and event list, which closes on a selection,
an outside tap, or `Esc`. The gear sits on that same row, so the header stays two lines tall and the
configuration page is reachable from a phone too. Fields grow to 40px tall and 16px text so the
browser does not zoom when one takes focus, and the layout honours the notch and home-bar safe areas.

## Adding a link back to your own site (`?back=`)

When another site links here — a team homepage, the robot lab, an event page — add a `back` parameter
and the header grows a button at the right that returns to that page, so the dashboard reads as part of
the larger site. Nothing changes when the parameter is absent.

Use the **Build an event link** link on the landing page (or open `#/link-builder`) to choose an event,
enter a return address and optional button title, and copy the generated URL.

The whole URL has two halves: **the query** (`?…`, read by the app) and **the hash** (`#/…`, the route
inside the dashboard). The `back` parameter must live in the query, before the `#`:

```html
<a href="https://focusbrian.github.io/ftcDash/?back=https%3A%2F%2Fexample.com%2Frobot-lab.html&amp;backLabel=Robot%20Lab#/2026/USMISOQ/m/4">
  Open in FTC Dash
</a>
```

| Part | Meaning |
| --- | --- |
| `back=` | Absolute URL of the page to return to, URL-encoded (see below). Required. |
| `backLabel=` | Optional caption on the button (“Robot Lab” above). Defaults to `Back`, capped at 40 characters; longer text is cut, and the button ellipsises if the header runs out of room. |
| `#/2026/USMISOQ/m/4` | Optional destination: `#/` landing page, `#/2026/USMISOQ` an event, `#/2026/USMISOQ/m/4` a match, `#/2026/USMISOQ/t/10136` a team page, `#/config` team assets, `#/admin` the shared asset editor, `#/auto` the autonomous planner (or `#/2026/USMISOQ/auto` for the planner opened from that event, whose Back button then returns there). |

### Encoding it correctly

Encode the `back` value as a single component — `encodeURIComponent` in JavaScript, or any URL encoder.
Anything left unencoded that has meaning in a URL will break the link:

- `&` inside the target starts a new parameter (`?back=https://x.com/?a=1&b=2` loses `b=2`).
- `#` inside the target ends the query, so the dashboard route disappears. This matters if the page you
  return to has its own fragment: use `%23`.

```js
// Build the link in the host page rather than hand-encoding it.
const back = new URL('https://example.com/robot-lab.html#specs').href; // keeps its own # as %23
const params = new URLSearchParams({ back, backLabel: 'Robot Lab' });
const link = `https://focusbrian.github.io/ftcDash/?${params}#/2026/USMISOQ/m/4`;
// → https://focusbrian.github.io/ftcDash/?back=https%3A%2F%2Fexample.com%2Frobot-lab.html%23specs&backLabel=Robot+Lab#/2026/USMISOQ/m/4
```

`URLSearchParams` encodes the value for you (`+` and `%20` both decode as a space), which is why the
label above reads `Robot+Lab` instead of `Robot%20Lab` — both are fine.

**`&amp;` is only for HTML.** Inside an `href="…"` attribute the separator must be written `&amp;` (as
above) or the markup is invalid; everywhere else — pasting into the address bar, a Markdown link, a
`fetch()`, a chat message — use a plain `&`. Writing `&amp;` in the address bar sends a parameter
literally named `amp;backLabel`, which is why the button can fall back to “Back”. The app tolerates both
now, but the plain `&` is the correct form:

```
https://ftcdash.com/?back=https://example.com/lab&backLabel=Robot%20Lab#/2026/USMIWAQ
```

### Rules worth knowing

- **Only `http`/`https` targets are accepted.** A `javascript:`, `data:` or `mailto:` value is ignored
  and no button is drawn — a query string must never be able to smuggle a script into the page.
- **Relative targets are resolved against the dashboard's own URL**, so `?back=../index.html` works when
  both pages sit on the same host. Absolute URLs are clearer, and are the only option when the two sites
  are on different domains (GitHub Pages here, InMotion there, for example).
- **The button survives navigation inside the dashboard.** It is read once at load from the query, and
  changing match, event or team only rewrites the hash, so `?back=…` stays in the address bar. Sharing
  that URL afterwards keeps the return path with it.
- **Serving from a sub-folder changes only the path**, not this scheme:
  `https://example.com/ftcdash/?back=https%3A%2F%2Fexample.com%2F&backLabel=Home#/2026/USMISOQ`.
- **A visitor's own setting can override the landing match.** If they turned on “Follow latest result”,
  the dashboard opens the newest played match instead of the one in the link — respect their choice, or
  link to the event (`#/2026/USMISOQ`) and let them pick.
- **Quick check:** open your link, confirm the button appears top-right next to the gear, and hover it —
  the tooltip shows the decoded URL it will go to.

## Configuration page (`#/config`, “Team assets” in the settings menu)

- Enter a team number (or search the loaded event by name), then upload a logo and a photo of the
  robot. Any image file your browser can open is accepted — PNG, JPEG, WebP, GIF, BMP, SVG, AVIF…
  Teams outside the loaded event are looked up by number against FTC Scout.
- **Robot photos are per season.** The robot tile has a season picker (defaulting to the current
  season); the image is saved under that season and the match view only shows the image for the
  match's season, so 2025 and 2026 robots can coexist. Chips next to the picker show which seasons
  already have an image. Images uploaded before season support are kept as a fallback for any season
  and are replaced the first time you upload for a specific one.
- Images are decoded, scaled to fit a 48 × 48 box for logos and 200 × 200 for robot photos (aspect
  ratio kept, never upscaled), and re-encoded for storage: transparency-capable sources
  (PNG/WebP/GIF/SVG) stay PNG, opaque formats become JPEG at 85% quality to keep the footprint small.
  If the result is still too large the box is stepped down further, and images saved before these
  limits existed are shrunk in place the next time the app loads.
- Everything is stored locally in this browser under `ftcdash.teamAssets.v1` — nothing is uploaded
  anywhere. “Saved teams” lists what you have added and lets you re-open or remove entries; teams the
  site ships with are listed too, tagged `shared` (and cannot be removed here — upload your own image
  to override one, or edit the library itself).
- **Backup:** “Download backup” writes every logo and robot photo to `ftcdash-assets-<date>.json`.
  “Merge backup…” adds only what is missing and keeps anything already saved here (it reports how
  many images were added or left untouched); “Replace from backup…” swaps the whole store for the
  file's contents. Files that aren't a valid backup are rejected with a message rather than clearing
  anything.

## Shared asset library (`public/shared-assets.json`)

Logos and robot photos can ship with the site, so every visitor sees them with nothing to upload.
They live in `public/shared-assets.json`, in the same envelope as a backup:

```json
{ "app": "ftcdash", "version": 1, "exportedAt": "…", "teams": { "10136": { "logo": "data:image/png;base64,…" } } }
```

The app fetches that file once per page load and layers it under whatever is saved in the browser,
asset by asset: a team's logo can come from the file while its robot photo comes from the visitor.
Uploading or removing in the configuration page only ever writes the browser's own copy, so the
shipped set is never lost.

### The admin page (`#/admin`)

The editor for that file is deliberately unlinked: open `/#/admin` and enter the admin key
(`frost10136`, defined as `ADMIN_KEY` in `src/components/AdminView.tsx`). It is a curtain, not a lock —
the key ships in the bundle, and the page can only produce a file for you to commit, so it never
changes the live site by itself.

- Type a team number, upload a logo and/or a robot photo (per season, exactly like the configuration
  page), and the page shows how many teams and images the file would contain.
- Every upload passes a crop step first: drag a window over the photo (the corners resize it, dragging
  inside moves it) and only what is inside it is stored. **Cut out** removes the background in the
  browser — u2netp through onnxruntime-web, the same 4.6 MB model the PHP admin uses, downloaded once
  and run on the window rather than the whole photo — and keeps the transparency in the PNG, so a
  robot photo follows the robot instead of its backdrop. **Keep** returns to the original; **Cancel**
  (or Escape) drops the picture and leaves the slot alone.
- Edits are held in this browser as a draft (`ftcdash.sharedDraft.v1`) so a long session survives a
  reload; **Discard draft** goes back to the published file.
- **Download shared-assets.json** saves the draft. Replace `public/shared-assets.json` with it, commit
  and deploy — the next visitor load picks it up (the fetch bypasses the HTTP cache).
- **Load file…** seeds the draft from an existing library, which is also how you can merge two people's
  work: load one file, then re-upload the images the other has.

Images are scaled the same way as a browser upload (48 × 48 logos, 200 × 200 robots), so a photo costs
roughly 5–20 KB of the JSON; a few hundred teams stay comfortably under a megabyte.

### The autonomous planner (`#/auto`)

Reach it from **Auto planner** in the dashboard toolbar, or the button on the home page (the route is
`#/auto`, or `#/<season>/<event>/auto` when it was opened from an event, so **Back** returns to that
event; either form can be bookmarked or linked). It lays out a 30-second auto on the current season's
field — BIOBUZZ (2026–27) — and is a planning aid, not a simulator: it moves each robot along straight
segments at a constant speed and reports only what that model can prove. The page sizes the field off
the window height, so on a 1080-high screen the whole map, playback bar and scoreboard clear the fold
with the nav on top; the waypoint timetable and the Plan card sit below and scroll.

- **Four robots**, two per alliance: the red cards sit to the left of the map and the blue cards to
  the right, so the page reads like the field. Each slot has its own team number, speed, shot cycle
  and program; the alliance comes from the slot, so a hand-edited file cannot put a blue robot in a
  red column. Speed runs 6–36 in/s and starts at 18, the cycle 0.1–3 s/ball and starts at 2 — the
  drivetrain and launcher speeds this year's robots actually run. Click the field to drop a waypoint
  on the selected robot, drag a handle to move one, right-click (or double-click) to delete it, and
  use **Undo** to step back a whole gesture. **Start pose** snaps the first waypoint to one of the two
  legal starting positions for that alliance, and the dashed squares on the map show all four.
- **Team number.** Type it on the robot card and the page looks the name up on FIRST and puts the
  team's logo — from the shipped library or your own uploads — in a disc inside the robot's footprint
  on the map. The disc keeps a square or wide logo from spilling over the robot outline, and a team
  with no logo gets the first letter of its name instead, so no two robots look alike.
- **The waypoint list** under the map is the program, one row per stop: when it **arrives**, how long
  it **waits** before the first artifact, how many **balls** it launches from there, how long it
  **holds after** the last one, and when it therefore **leaves**. Shoot cycles are per robot
  (`Cycle`), so a slow launcher takes proportionally longer per artifact. A waypoint can hold at most
  four artifacts — one CELL's worth — so **max** on the balls cell loads all four, and the − / + pairs
  move the waits in 0.25 s and the balls by one.
- **Facing is per waypoint.** Each stop has its own heading in degrees (0 faces across the field
  towards blue, 90 faces the rear wall); the robot turns to it while driving the leg in, so a plan can
  pull in sideways and still aim the launcher. A new waypoint keeps the facing of the stop before it,
  so a run of stops holds its aim; the first waypoint of a robot has nothing to inherit, so it squares
  up to the nearest wall and points away from it — drop a start against the glass and the robot looks
  into the field. Facing is set on the map rather than in the table.
- **Tap a waypoint to stand the robot on it.** A press that does not travel is a tap, not a drag: it
  selects that robot and puts the clock at the moment the robot arrives there, paused, so the pose,
  the raised CELL and the timetable row all show that instant. A press only becomes a move once the
  pointer travels a few pixels, so a tap never nudges the waypoint and never adds an undo step.
- **Drag the robot itself.** Wherever the clock has the robot standing on a waypoint, its footprint is
  a grab handle: drag it to move that waypoint, which is quicker than hunting for the small dot
  underneath. Mid-leg the robot is not a handle, so a stray drag cannot rewrite the path.
- **Turn the pose with the grip.** The selected robot carries a grip out along its heading, past the
  footprint. Drag it around the robot to set that waypoint's facing (snapped to the **Snap poses**
  step in the Plan card — 1°, 5°, 15°, 45° or off). One undo step covers the whole turn, and the grip
  is where the angle is set: the table shows the timings, the map shows the pose.
- **Timing.** Arrival times are worked out from the distance and the robot's speed. Editing one adds
  the difference to the wait *before* that row, so the timetable always stays consistent and a
  waypoint can never be timed sooner than driving there allows; the first row always starts at 0.00 s.
  A stop's clock is arrival → wait → one shot cycle per ball → wait after shooting → drive on, so the
  hold after the shots is real time the robot cannot spend driving.
  Clicking a row's number jumps playback to that moment, as does tapping the waypoint on the map, and
  the row the robot is at or driving towards is highlighted.
- **The HIVE tips.** Every artifact goes into whichever CELL of the alliance's HIVE is raised. Four
  artifacts tip the first CELL, eight tip each fresh one after that, so a TIP swaps which side is up
  and later artifacts have to be aimed at the other CELL. The map marks the raised CELL with its load
  (`2/8`) and dims the other one, flashes on a tip, and the Plan card lists each alliance's tip times.
  A burst that keeps firing through a tip is flagged: those artifacts would reach a CELL that is still
  swinging.
- **Playback** runs the timetable with a scrub bar, ¼× to 2× speed, and Space to play or pause. Balls
  in flight, the part of the path already driven, and robot headings all follow the clock.
- **Warnings** cover the arithmetic the model can settle: no waypoints, a lone waypoint that does
  nothing, a program that runs past the end of AUTO, and the first moment any two robots' 18 in.
  footprints overlap (it names the pair).
- **The score.** A scoreboard under the playback bar totals AUTO points for each alliance: LEAVE (3)
  per robot that finishes at least a robot's width from its first waypoint, PARK (5) per robot that
  finishes with any part of its 18 in. footprint inside its own LOADING ZONE — the taped strip against
  its side wall, marked `loading zone (park)` in the legend, and "any part" is checked on a grid of
  points across the chassis so an angled robot that catches the zone with a corner still counts — and
  TIP (20) each. Each robot card carries its own leave/park tick and total. The big number is the
  running score: points bank as the clock reaches them (a TIP when the CELL tips, LEAVE when a robot
  gets clear of its first waypoint, PARK when it comes to rest in the zone), so scrubbing or playing
  the auto counts the board up, and the small `final` figure beside it is where the plan ends.
  LEAVE is a planning proxy; PARK follows the LOADING ZONE rule the field setup uses (manual 10.5.4,
  as modelled by the BIOBUZZ simulator). Neither is a rules engine — treat them as a planning check,
  not an official score.
- **3D playback.** **3D view** in the playback bar opens the plan on the field in three.js — the same
  timetable, the same clock — with the four robots standing in for real: a boxy 18 in. mecanum robot
  tinted red or blue for its alliance, carrying a circular badge overhead with its team's logo, or the
  team's initial when it has none. The field is the team's BIOBUZZ CAD (`public/models/auton-field.glb`,
  a 7 MB meshopt GLB exported from Robot Lab), so the HIVE, its CELLs, the FLOWERS and the walls are the
  real geometry; the plan's LOADING ZONEs, GARDENs and starting squares are drawn over it, and anything
  the export carries outside the walls is clipped away. A hand-built stand-in field shows immediately
  and stays if the model cannot load. Drag to orbit, scroll to zoom, **Field**/**Top** reset the camera,
  and the overlay's own Play, scrub and rate drive the same clock as the map, so closing it leaves the
  plan where you stopped. A running scoreboard floats over the field — the same live score as the map,
  counting red and blue up as the clock reaches each point, with the plan's final figure beside it.
  Artifacts are animated: each launch lobs a pollen sphere out of the robot's shooter in a high arc
  into the mouth of the raised CELL of its alliance's HIVE, and a HIVE swings its CELLs 60° about the
  pivot bar whenever `simulateCells` says one tips, so the playback shows the TIP as well as the score.
  The CAD rigs only the blue HIVE, so the red one is rebuilt as a half-turn copy of it (recoloured,
  with the baked red CELL meshes hidden) — which is exactly how the two hives sit on the real field.
  The scene module is imported lazily, so three.js is only downloaded when the button is first pressed.
- **Snap** rounds new waypoints to 1, 6 or 12 in., and **Snap poses** rounds the facing the turn grip
  sets to 1°, 5°, 15° or 45° (or leaves it alone). Both settings travel with the plan. The plan saves
  in this browser as you edit (`ftcdash.autoPlan.v3`), and **Export JSON** moves the whole four-robot
  plan between machines — it opens a picker first, so any saved autons can ride along in the same
  file. **Import…** reads such a file and puts its bundled autons back on the shelf, keeping whichever
  copy of a name was saved later.
- **A shelf of single-robot autons.** Each robot card has **Save**, which asks for a name and keeps
  that one program in this browser (`ftcdash.autons.v1`), and **Load**, which lists what is saved —
  name, the column it came from, stops, balls and when it was saved — so any of them can be dropped
  onto any robot. The load list searches as you type — by auton name or by the team number the
  program was written for (`10136` or `#10136`) — and narrows to **All / Red / Blue**, the alliance
  the auton was saved from, with a running "2 of 4 autons" count. Naming one that is already on the
  shelf turns the save button into **Replace…** and the dialog lists the shelf, so an entry can be
  picked instead of typed; either way a confirmation names what is about to go and asks before it
  does, and nothing is overwritten until **Overwrite**. The × beside an entry deletes it. A saved
  auton remembers the slot it was written for, but loading it into another column keeps the program
  and takes that column's alliance. No files are downloaded or picked for a single robot; the shelf
  holds the last 24.
- **Swap alliance** turns the whole plan 180° about the centre of the field: every waypoint moves to
  its mirrored position with its facing turned half a turn, and each robot hands its program to the
  matching robot on the other side (Red 1 ↔ Blue 1, Red 2 ↔ Blue 2). The robots themselves — team
  number, speed, shoot cycle — stay on their own alliance, so a red auton becomes the blue one that
  mirrors it without shuffling the teams. It is a normal undo step.

Field geometry (141.2 in. inside the perimeter, the shared HIVE frame with one tilting CELL per
alliance, four FLOWERS, the LOADING ZONEs and GARDENs, and the starting poses) lives in
`src/lib/autoplan.ts`, next to the tip thresholds and the `POINTS` / `LEAVE_DISTANCE` / `PARK_RADIUS`
values the scoreboard uses; the key is versioned so a plan laid out for last season's field never
loads onto this one.

### On a PHP host (`/admin/`)

A cPanel/InMotion deployment has a better option: **`https://your-site/admin/`** stores the images as
real files in `media/` and records them in the same `shared-assets.json`, so nothing has to be
downloaded, edited and re-uploaded. PHP runs on the server, not on your machine — building and
deploying are unchanged.

1. Upload the site (see [cPanel / InMotion shared hosting](#cpanel--inmotion-shared-hosting)).
2. Open `/admin/` and choose a password — the page has none until then, and **the first visitor to set
   one owns the library**, so do this right after deploying. If you would rather not race that, put
   cPanel → Directory Privacy on `public_html/admin` until you have.
3. Find the team: type `10136` **or start typing its name** (`Frost Robo…`) and press Enter — or the
   arrow beside the box, which is easier on a phone. Suggestions come from Orange Alliance, which
   names the team and ranks the search; FIRST and FTC Scout answer where Orange Alliance is not
   configured. Picking one opens that team in the editor below (the choice lives in the URL,
   `?team=10136`, so an upload, a delete or a reload comes back to the same team).
4. The editor shows what is stored for that team — the logo, and the robot photo for the season in the
   picker — with **Replace** / **Upload** and **Remove** under each. Choosing a file sends it straight
   away; dropping an image on a card does the same. The page posts the form in the background and
   swaps in only the parts the answer changes — the assets, the library list, the counts and the
   notice — so an upload, a replace or a **Remove** never reloads the page (and never throws away the
   cut-out model, see below). The season picker is labelled with the game (`2026–27`,
   `2025–26 · Decode`, …) and reloads the page for that season, since each season has its own robot
   photo.
5. **On a phone** each card also shows a **Camera** button, which opens the camera instead of the file
   picker (`capture="environment"`; desktop browsers hide it, since they have nothing to launch).
   Either way the picture is cropped before it uploads: **drag a window over the photo** — the corners
   resize it, dragging inside moves it, dragging anywhere else starts a new one — then **Use photo**
   sends exactly what is inside it. The window keeps whatever shape you draw; there is no locked ratio,
   because a robot is rarely 3:2 and the dashboard draws these with `object-fit`. Nothing is drawn when
   the dialog opens, so the first drag is always yours, and **Use photo** with no window sends the whole
   photo. Only the longest edge is capped on the way in (1024 px for a robot, 128 px for a logo, never
   scaled up), so the shape survives. **Cancel** (or Escape) drops the picture and leaves the team as it
   was.
6. **Cut out** (next to **Keep** under the photo) removes the background before the upload, for the
   cut-out robot photos the dashboard likes. It runs U²-Net **in the browser** through
   onnxruntime-web: the photo never leaves the device, and the runtime (`vendor/ort/`, ~11 MB of wasm)
   downloads once and is then cached for a year. It only ever looks at **what is inside the window** —
   handing a 2500 px photo to a 1024 px model is what loses cables and thin parts, while a 900 px
   window keeps them. Press **Cut out** to see the transparent result against a checkerboard, **Keep**
   to go back to the original, and **Use photo** to upload whichever is showing; a cut-out is always
   sent as a PNG, and lib.php keeps the alpha when it re-encodes. Moving, resizing or redrawing the
   window afterwards throws the mask away and says so, since it no longer describes what is inside.
   **Model** picks which weights do the work — robot photos start on **Detailed**, logos on **Fast**:

   | Model | Weights | Licence | Time here |
   |---|---|---|---|
   | **Fast** (default for logos) | `u2netp` — 4.6 MB, `public/models/u2netp.onnx` | Apache-2.0 | ~1 s |
   | **Detailed** (default for robots) | `isnet-general-use` fp16 — 90 MB | Apache-2.0 | ~8 s |

   The detailed one is looked for at `models/isnet-general-use-fp16.onnx` first and, if it is not
   there, fetched once from Hugging Face (`chillenow/isnet-general-use-onnx`) and kept in the browser's
   Cache Storage (`ftcdash-models`) — it is the model IMG.LY's `@imgly/background-removal` wraps, used
   here directly so the page stays out of that package's AGPL licence. Copy the file into
   `public_html/models/` (or `public/models/` in the repo) to serve it yourself; the zip leaves it out
   because 90 MB is a lot to upload. On a real pit photo the gap is stark — `u2netp` erases the metal
   rail, the motors and the wheels of a busy robot, while `isnet` keeps them — which is why the robot
   card preselects **Detailed**. That is a one-off 90 MB download: the weights are cached in the
   browser, not in the tab, so they survive a reload — and since an upload no longer reloads the page,
   the model is also still resident in memory for the next photo, so only the first cut-out of a visit
   pays for it at all. Picking **Fast** sticks for the rest of the visit.
   No model gets every edge right, so the result is paintable: **Touch up → Erase** clears background
   it kept (the floor, a stand, the rail under the wheels) and **Restore** paints the original photo
   back where it ate something that should have stayed. Both draw straight into the cut-out, so the
   strokes travel to the uploaded PNG; **Size** sets the brush in the cut-out's own pixels and a ring
   under the pointer shows the footprint first. Pressing the brush that is on puts it down again — that
   is also how the window becomes draggable. Changing the window afterwards still throws the cut-out
   away, paint and all, and **Use photo** sends whichever of the two is showing.
7. **Download** sits next to **Replace** on every card that has a picture and saves it as
   `<team>-logo.png` or `<team>-robot-2026.png` instead of the hashed name on disk. **Download all …
   (.zip)** in the Library panel bundles the lot as `<team>/logo.png` and `<team>/robot-<season>.png`,
   with a folder plan a human can read; anything in `media/` the manifest has forgotten travels too,
   under `unlisted/`.
8. **In the library** at the bottom lists every team as a card — logo, number and what it has (`logo`,
   `robot 2026`, …); clicking one opens it in the editor.
9. **Event livestreams** pins each day's broadcast to an event, for everybody: type the event code
   (and season) and press **Load matches** — FTC Scout is asked for the event's matches and its time
   zone — then pick the match the offset was measured from, paste the broadcast's link and say where
   that match begins in the video (`1:55:15`). One offset covers the day: the rest of its matches are
   placed by their own clock against the anchor's, and a two-day event takes a link and an offset for
   each day. The pins are written to `livestreams.json` beside `shared-assets.json` and listed in the
   panel with a **Remove** each. On the dashboard those streams wear a `SHARED` chip and win over the
   stream the event publishes; a pin made in one visitor's own browser still wins over them.

How it behaves:

- Uploads are decoded and re-encoded through GD (which strips anything hidden in the file), scaled to
  fit 128 px for logos and 1024 px for robots, then written as `media/<team>-<kind>[-<season>]-<random>.png`
  or `.jpg`. PNG/JPEG/WebP/GIF are accepted; SVG is refused (it can carry script).
- The JSON keeps only the path (`media/10136-logo-c13f864b.png`), so the manifest stays tiny and the
  browser caches each image forever — replacing an image writes a new file and deletes the old one.
- The dashboard needs no special configuration: it already fetches `shared-assets.json` and layers it
  under the browser's own uploads. A visitor's own logo still wins over the server's.
- **Uploads appear on the next page load.** The dashboard asks for the manifest as
  `shared-assets.json?v=<timestamp>` because a host proxy in front of Apache (InMotion serves sites
  through nginx) keeps handing back the copy it cached, ignoring the file's `no-cache` header — a
  fresh URL is the only reliable way to see the current library.
- **If a change does not appear after a deploy,** the host is serving a cached page. `ftcdash.com`
  answers with `X-Proxy-Cache: HIT` on nginx, and that cache ignores `Cache-Control` — it honours
  `X-Accel-Expires: 0`, which `.htaccess` now sends for `index.html`, `shared-assets.json`,
  `livestreams.json` and the `scouting/*.php` pages. To check what the host is really serving, add a query string
  (`https://your-site/?v=2`, `https://your-site/scouting/?v=2`) — a URL the cache has never seen — then
  purge the cache in cPanel or ask InMotion support to purge the nginx cache for the domain. A browser
  can also hold the old `index.html`; a hard reload fixes that.
- **A cached `index.html` runs the old bundle, not yours.** It only ever asks for the bundle name it
  was built with, so `scripts/package.mjs` ships the current code under the names in `LEGACY_BUNDLES`
  (and `LEGACY_STYLES` for the stylesheet). **That list has to grow with each deploy that changes the
  hash** — `index-FsUMZYnF.js` was the entry name from before the scouting tool, and until it joined
  the list a stale page kept loading a build where `#/scouting` did not exist at all. The archive also
  appends a `.htaccess` block that marks those alias names `no-cache`: they are rewritten under the
  same name on every deploy, so a browser that cached one as `immutable` would otherwise keep running
  that deploy's code for a year — which looks exactly like "the logos and robot photos stopped loading"
  when the cached build predates the shared library.
- **The data panel reports the image library.** The ⓘ beside the event name lists where the event and
  the team images came from: `78 teams · 105 images` when the shared library arrived, `Empty` when the
  site publishes none, or `Could not be loaded` when the request failed. The manifest is fetched up to
  three times (on fresh stamped URLs, 0.4s then 0.8s apart) before it is given up on, and a failed
  fetch is retried on the next page load rather than cached for the session.
- **Redeploys are safe.** `package-site.cmd` leaves `shared-assets.json` out of the zip (the PHP page
  owns it on the server), and extracting a new build never deletes `media/`, `admin/data/` or
  `scouting/data/`. Pass `--with-assets` if you do want the committed copy shipped.
- **The event livestream pins travel the same way.** `livestreams.json` is left out of the zip too —
  `/admin/` writes it and keeps a copy in `admin/data/streams.json`, which it merges back if the live
  file disappears — so a redeploy never blanks the pins. The dashboard reads it once per page load
  (`livestreams.json?v=…`, so the host's cache cannot serve a stale copy) and falls back to the
  published stream when it is empty or missing. A static deploy that has no PHP can simply commit the
  file, which is what the repo's copy is: an empty seed.
- **The library survives a deploy that replaces the manifest.** The page also keeps its own copy in
  `admin/data/library.json` — a file no build ships — and republishes `shared-assets.json` from it
  whenever the manifest has lost images, saying how many it put back. That covers the usual accident:
  copying `dist/` to the host by hand, where `shared-assets.json` is the repo's empty seed (the zip
  never carries it, and `package.mjs` refuses to hand over an archive that does). Static hosts still
  need that file in `dist/`, so the guard lives on the server side.
- **Orphaned images can be re-adopted.** Anything in `media/` the manifest no longer lists appears
  under *Unlisted images* with a **Restore** button; it re-adds those files (newest wins per slot) and
  leaves filled slots alone. That also rebuilds a library lost before this bookkeeping existed.
- **Security:** the password is stored as a `password_hash` in `admin/data/config.php`, which
  `admin/data/.htaccess` denies to the web; sessions are `HttpOnly`/`SameSite=Strict`, every form carries
  a CSRF token, five bad passwords lock sign-in for 30 seconds, and `media/.htaccess` turns off script
  execution so an upload can never run. Delete `admin/data/config.php` to re-run the password setup.
  The `?download=all` bundle is behind the same gate — signed out it just returns the sign-in page —
  and it reads `media/` without touching it.
- **If uploads fail,** the page names the folders it cannot write. In cPanel → File Manager →
  Permissions, set `public_html/media` (and `public_html/admin/data`) to 755, or 775 on locked-down
  plans. Uploads are also capped at 8 MB by the page and by `upload_max_filesize`.

GitHub Pages cannot run PHP, so the workflow deletes `dist/admin`, `dist/media` and `dist/scouting`
before publishing — use the `#/admin` JSON workflow above there, and `#/scouting` for the read-only
half of the scouting tools.

## Scouting (`/scouting/` and `#/scouting`)

A two-part tool for scouting robots at an event: a phone-sized form to record what a robot did, and a
dashboard that puts those records next to the event's OPR. Neither is linked from the app; type the
URL.

**The form, `/scouting/`** (a PHP page, so `https://your-site/scouting/`):

> Its pages send `no-store` and `X-Accel-Expires: 0` because a cached copy of the form is worse than
> no form: it looks right and is out of date. If a phone still shows an older version, load
> `/scouting/?v=2` once — that URL has never been cached.

1. **Event** — a search field over the season's events (code or name, matched as you type). It opens on
   the events nearest today, each shown with its date, so the one being scouted is usually first.
   `?event=USMISOQ` and `?season=2025` also work, so one phone can be bookmarked to the event for the day.
2. **Match** — the event's schedule, each entry showing both alliances' robot numbers, with **−** and
   **+** beside it to walk one match at a time. Changing match keeps the scout on the **same station**
   (Red Two stays Red Two), because that is the same job on the next field.
3. **Robot** — the four robots of that match, with alliance, station, name and the robot photo from the
   shared asset library. Robots that already have a report are ticked.
4. **The form** — as soon as a robot is chosen, the event, match and robot pickers fold into one bar
   (`USMISOQ · Q1 · Red One` over `7085 F.L.A.G. Fight Like a Girl`, coloured by alliance) that keeps the
   match **−**/**+**. **Change** on that bar brings the pickers and the robot grid back; choosing a robot
   folds them away again, and stepping a match from the bar keeps the station and the fold. The form is
   four steps, one duty each, with **Back** / **Next** under the card and a dot on every step that
   already holds something:
   - **Setup** — the auton **start position** on a mini map of the field: backstage across the top,
     audience along the bottom, so a tap lands on BW/BE/AW/AE. It is always open; the corner chosen is
     shown beside the label.
   - **Auton** — big Make/Miss targets per artifact (one tap each, with **Undo** for the last mis-tap),
     then the Leave and Park toggles.
   - **Teleop** — the same Make/Miss targets, the Park toggle and the Defense rating.
   - **Review** — the card as it will be sent: every count with its own **−**/**+**, every toggle and the
     start position as a chip you can change in place, plus **Penalties**, the notes and the optional scout
     name the phone remembers. Each block has a button that jumps back to its step for the big buttons.
     **Submit report** writes it; the page then moves to the next robot in the match that has no report.

| Phase | Fields |
|---|---|
| Setup | Start position (tap the mini map: BW/BE/AW/AE) |
| Auton | Pollen made/missed, Nectar made/missed, Leave, Park |
| Teleop | Pollen made/missed, Nectar made/missed, Park, Defense (1–5) |
| Review | Start, both phases (editable), Penalties, notes, scout name |

The field list lives in `public/scouting/lib.php` (`fsc_schema()`) and is handed to the page as JSON, so
adding a counter or a toggle there changes the form *and* what the server accepts — nothing else needs
editing. Reports are one JSON file, `public/scouting/data/reports.json`, written under an exclusive lock
so several phones can save at once; `data/.htaccess` keeps the file itself off the web. Numbers are
clamped server-side (0–99 for counters, 1–5 for defense) and unknown keys are dropped.

**The dashboard, `#/scouting`** (in the app): pick the season and search for the event (the same picker
the dashboard header uses, so a team number finds its events too), and every team in it is listed with
its logo, number and name, the same OPR the event page shows (auto / teleop / total) and the scouted
averages — leave and park rates, the most common start position, Pollen and Nectar made/missed per
report, park rate, defense and penalties. Averages are per phase: a report that only filled teleop cannot
dilute the auton numbers.

The chosen season and event live in the URL — `#/2026/scouting` before an event is picked, then
`#/2026/USMISOQ/scouting` — so a refresh reopens the same board and the link can be sent to another
scout. Typing either form works; `#/scouting` on its own still opens the board on the current season.

- **Auton / Teleop / Both** picks which phase's columns to show; *Both* puts the ten of them side by
  side for a pick list, labelled `(A)` and `(T)`.
- **Any column sorts** — click a header to sort, click again to reverse. OPR, averages and report
  counts start biggest-first; team number, rank and start position start from the top. Unscouted robots
  always sink to the bottom rather than counting as zero.
- **A row expands in place** — no card, no popup: the detail opens as the next row down, spanning the
  table. Logo, robot photo, the rank and OPR tiles, an *OPR this event* sparkline and a *Scouted per
  match* sparkline (Pollen and Nectar per report, in match order), the averages in words, and the notes
  newest-first. On a phone the expanded row stays pinned to the left while the table scrolls.
  **Full team page →** jumps to the dashboard's real team page for the season OPR chart, world/regional
  rank and awards.
- **Draft** turns the rows into an alliance-selection board: each row gains a box that crosses the
  robot off (struck through, darkened, staying where it is in the sort), and pressing it again puts the
  robot back. **Clear** resets the board. The row itself still opens the robot, so a crossing never costs
  you the detail. The crossings are stored per event in the same place as the dashboard's own selection
  board (`ftcdash.selection.v1.<season>.<code>`), so the two stay in step. The button carries the count
  while anything is crossed off.

The page uses the full window width rather than the config column, because it is one wide table.

The app reads the reports from `scouting/reports.php`, which is CORS-open and read-only:

```
GET /scouting/reports.php?event=USMISOQ  →  { "event": "USMISOQ", "count": 12, "reports": [ … ] }
```

The app looks for it on the same origin when it is served from `ftcdash.com` and falls back to
`https://ftcdash.com` everywhere else (GitHub Pages, dev); set `VITE_SCOUTING_ORIGIN` to point it
somewhere else. On a static copy of the site the request fails and the view says so, which is the only
visible sign that this half needs the PHP host.

Anyone with the URL can add a report — the tool is unlinked, not authenticated. If that matters at your
event, put `/scouting/` behind cPanel's directory privacy (or an `.htaccess`) and leave `reports.php`
readable.

The scorer's origin knob is the same one, and `VITE_PHP_ORIGIN` is the name to use now;
`VITE_SCOUTING_ORIGIN` is still read so an older build keeps working.

## Live scorer (`#/score`)

A quick field scoreboard for the 2026 game, built for two phones and a projector. Type `#/score` (it is
unlinked, like the scouting board) and **Start a match** to get a room code; the board then carries the
two links to hand out, **red** and **blue**:

| Route | What it is |
| --- | --- |
| `#/score` | Start a room, or open one by its code. |
| `#/score/<room>` | The board: both totals with their breakdowns, the match label, the two scorer links, **New match**, and **Past matches** (tap one for its breakdown). |
| `#/score/<room>/stats` | The room's sharable numbers: every match, the highest scores, the most tips, and each team's line. |
| `#/score/<room>/red`, `…/blue` | One alliance's scorer: a tap per scoring action, with **−**, **Undo** and **Clear**. |

Both pages scroll, so a scorer's whole button list is reachable on a phone held sideways or a short
projector window.

The buttons are the game's own scoring, at the values FIRST publishes: **LEAVE 3**, **PARK 5**, a
**HIVE TIP 20**, pollen/nectar **2 in the HIVE**, **1 in a GARDEN**, **2 in an owned FLOWER**, FLOWER
**ownership 5**, and fouls — **major 20**, **minor 5** — which are credited to the *other* alliance. The
board's total is therefore each alliance's own scoring plus the fouls the other side committed, and a
dense breakdown under each total says what the counts were, one line per period with the short names
(`Driver  Tip 9 · Hive 2 · Garden 4 · Flower 3 · Own 1`), so a disputed score is settled without asking
the scorer. The values live in
`src/lib/scoring.ts`, which the scorers and the board both score with.

Each scorer page also takes that alliance's **two team numbers**: type them and press **Set teams** (or
Enter), so a half-typed number never reaches the board. They travel with the half, the logo from the
shared asset library shows beside each one on the scorer and under the total on the board
(`7045 · 10136`), and nothing else has to be typed on the board. **New match** asks first, then files the
match on the board into **Past matches** — label, both pairs of teams with their logos in their
alliance's colour, both totals with a caret on the one that won, and the time it ended — and starts an
empty one; a room remembers the last
40, newest first. A match nobody scored is not filed. Matches are named after their number, counting up
**Match 1**, **Match 2**, … (the board's label box renames one if the event uses Q-numbers), and the count
survives a refresh because it lives in the room. Each past match has a **×** that asks before removing
just that row; the live score is never touched by either dialog. A past match is also a button: tapping it
opens a dialog with that match's breakdown for both alliances, side by side — the same count rows as the
live totals, plus each side's total and teams.

**Show QR codes** in the board's footer puts a QR code for each scorer beside its link, so a phone is
pointed at the board rather than typed into; **Hide QR codes** folds them away again for the projector.
The board's **← Back** returns to the room list (`#/score`), where another code is started or opened, and
`#/score` is reached from **Live scorer** on the splash page.

**Room stats →**, under the past matches, opens `#/score/<room>/stats`: one page to send to anyone
following the room. It lists every match with both alliances, their scores and hive tips — the winning
score carries a caret and the losing one fades back, and tapping a match opens the same breakdown dialog
the board shows, where a finished match rains confetti over the winning alliance; the highest
single-alliance scores; the most tips
in a match; and a line per team — matches, win % with its record, OPR, average points, best, tips and
tips per match, sortable by any column (the match still on the board is listed too, marked **live**, but
it cannot decide a win or move an OPR until it is filed). OPR is a least-squares fit of the room's
finished alliance scores, the same answer FTC Scout publishes, so a young room splits a score evenly
between its robots until the schedule separates them. **Copy link** puts the address on the clipboard.

A scorer owns its own half: each change replaces that alliance's counts and never touches the other
side's, so the two phones cannot overwrite each other. Taps are pushed to the room ~350 ms after they
stop, retried every 2.5 s while the network is down, and kept in this browser's `localStorage` as well,
so a refresh or a dead connection does not lose the match; the last unsent tap is sent with `keepalive`
when the page closes. The board polls the room about once a second while the tab is in front and stops
while it is hidden. Each write says which match it belongs to (`since`, the room's `resetAt` when the
page read it): if the board has started the next match in the meantime the server answers **409** with
the room, and the scorer adopts the fresh half with "the board started a new match" rather than writing
the finished match back onto it.

The room lives on the PHP host, `scoring/state.php`, which is CORS-open (a preflight is answered) because
the scorer pages are often served from GitHub Pages while the scores are kept on ftcdash.com:

```
GET  /scoring/state.php?room=AB12CD
POST /scoring/state.php  { "room": "AB12CD", "side": "red", "since": null,
                           "tally": { "teams": [7045, 10136], "auto": { … }, … } }
POST /scoring/state.php  { "room": "AB12CD", "action": "reset", "label": "Q13" }
POST /scoring/state.php  { "room": "AB12CD", "action": "label", "label": "Q13" }
```

One JSON file per room (`scoring/data/<room>.json`, denied to the web by its own `.htaccess`), written
by rename so a reader never sees half a file. Counts are 0–99, team numbers 1–999999, and a tally is
rebuilt from the field list on every write, so a hand-written POST cannot put anything else in a room.
Anyone with a room code can score it — the same trade as the scouting tool — so share a room only with
the people scoring that match, and use **New match** between matches (it zeroes both halves, files the
one just played, and takes the new label).

## Theme

The UI follows the FROST 10136 workspace: a near-black background with a green cast (`#101212`),
`#191e1b` cards, 1px `#303934` rules, and one pure orange (`#ff6200`) for highlights, chips, and
primary actions. Cards carry a soft radial wash falling from their top edge.

Headings use the display face — the wordmark, match titles, alliance headers and page titles — while
navigation, field labels, chips and body copy stay in Inter, because the display face is too wide to
read at small sizes. Cards sit on 12px corners; chips and buttons stay sharp at 4–5px. Alliance
colors stay red/blue because they carry meaning, muted to fit the palette.

The display face is [Trinos Solid](https://arterfakproject.com/) by Arterfak Project, bundled from
`src/assets/fonts/trinos-solid.ttf` (single weight, so display text never asks for a faux bold). It
is a commercial typeface — hosting it here assumes the team's license covers this site. Delete the
file and the `--display` stack falls back to Barlow Condensed from Google Fonts.

## Project layout

```
src/
  api/         client.ts (fetch wrapper), queries.ts (GraphQL documents), raw.ts (response types),
               normalize.ts (raw -> domain model), teamLookup.ts (FIRST team lookups, FTC Scout fallback),
               streams.ts (the livestream pins the site publishes)
  assets/      first-logo.webp (placeholder logo), kitbot.webp (placeholder robot), robofalcons-icon.jpg
               (favicon source), fonts/trinos-solid.ttf (display face)
  hooks/       useEventList.ts, useEventData.ts, useTeamAssets.ts, useSharedAssets.ts, useTeamLookup.ts,
               useSettings.ts, useAutoScroll.ts, useSeasonOprFallback.ts, useTeamOprHistory.ts,
               useTeamAwards.ts
  lib/         projection.ts (OPR math), seasonOpr.ts (season OPR series), oprSeries.ts (sparkline
               series and OPR colours), rankingStory.ts (rank after each qualification match),
               stream.ts (livestream pages and match timestamps), streamOverride.ts (a stream pinned
               to an event by hand, one per day, and the site-wide pins in livestreams.json),
               predict.ts (predicted ranking and schedule difficulty),
               selection.ts (alliance-selection board), awards.ts (team award labels and ordering),
               teamMetrics.ts (consistency, OPR tiers, radar axes),
               model.ts (match views), format.ts, events.ts, route.ts, teamSearch.ts (team matching),
               assets.ts (local asset store), image.ts (image handling), settings.ts, backup.ts
  components/  EventPicker, TeamSearch, MatchList, MatchDetail, MatchStream, AllianceCard, TeamList,
               PredictRanking, TeamPage, TeamModal, TeamCharts, TeamRadar, TeamCompare,
               OprDistribution, HomePage, ConfigView, AdminView, SettingsMenu, Confetti
  types.ts     shared domain types
public/        favicon.png, apple-touch-icon.png (served from the site root), shared-assets.json (the
               committed logo and robot library, used by static hosts), livestreams.json (the event
               livestream pins /admin/ writes, an empty seed here), .htaccess (Apache caching and
               compression, copied into dist/ for cPanel hosts)
  admin/       index.php + lib.php + view.php — the PHP asset library and the event livestream pins
               (uploads, key gate); data/ holds the password hash, the library's own copy of the
               manifest and a safety copy of the stream pins at runtime, denied to the web
  scouting/    index.php + lib.php + view.php - the phone-sized scouting form, and reports.php, the
               read-only JSON the #/scouting dashboard reads; data/ holds reports.json (git-ignored)
               and its own deny-all .htaccess
  scoring/     state.php + lib.php - the live scorer's room store (GET/POST JSON, CORS-open); data/
               holds one file per room (git-ignored) and its own deny-all .htaccess
  stream/      index.php + lib.php - the livestream lookup the match page asks (GET ?url=, CORS-open):
               which broadcasts an event's stream URL is made of and when each went on air, cached for
               15 minutes
  models/      u2netp.onnx — the 4.6 MB U²-Net "portable" weights the admin page's Cut out runs in the
               browser (Apache-2.0; `rembg` ships the same file), plus auton-field.glb for the planner.
               The optional 90 MB isnet-general-use model is not shipped; drop it here (or in
               public_html/models/) and the admin page uses that copy instead of the Hugging Face one.
               Either way the page keeps the weights it used in Cache Storage (`ftcdash-models`), so
               the download happens once per browser rather than once per photo
  vendor/ort/  onnxruntime-web's wasm build (ort.wasm.min.js + the simd-threaded wasm), copied from
               node_modules by hand — refresh it from `node_modules/onnxruntime-web/dist` after a
               version bump; nothing in src/ imports it
  media/       uploaded logos and robot photos, written by admin/ at runtime (git-ignored)
start.cmd      Windows launcher: finds Node, installs dependencies, opens the app
package-site.cmd  Windows packager: builds for a base path and writes ftcdash-site.zip for cPanel
scripts/       package.mjs (the packager; run it with `npm run package`)
.github/
  workflows/   deploy.yml (typecheck + test + build + publish to GitHub Pages)
```

Tests cover the projection math, raw-data normalization (including remote seasons and matches with no
OPR), the season OPR series (last season's anchor and carried-forward values), the predicted ranking
and schedule difficulty, team award labels and ordering, team search ranking, the livestream page
parsing and match-to-stream offsets, the shared livestream pin manifest, image format handling, the
local asset store, and picker/route helpers: `npm test`.

## Deploying

`npm run build` emits a fully static site in `dist/` — no server, no environment variables, no API
key. FTC Scout's API allows browser calls from any origin, so the build runs anywhere that serves
files. Routing is hash-based (`#/2026/USMISOQ/m/31001`), so deep links work without SPA rewrite
rules: the host only ever serves `index.html`.

| Host | Settings |
| --- | --- |
| Netlify | build `npm run build`, publish directory `dist` |
| Vercel | framework preset “Vite”, output `dist` |
| Cloudflare Pages | build `npm run build`, output `dist` |
| GitHub Pages | see below |
| cPanel / Apache shared hosting (InMotion, HostGator, …) | run `package-site.cmd`, upload the zip, then use `/admin/` — see below |
| nginx / S3 + CloudFront | upload `dist`; `index.html` no-cache, `assets/*` immutable |

Hosts that serve the app from a sub-path need `BASE_PATH`, e.g. `BASE_PATH=/FTCDash/ npm run build`
(PowerShell: `$env:BASE_PATH='/FTCDash/'; npm run build`). Root-domain hosts keep the default `/`.

### cPanel / InMotion shared hosting

InMotion (and any cPanel host) serves `public_html` with Apache, which is all this build needs. Do the
build on your own machine — the server never runs Node.

**One step.** Double-click **`package-site.cmd`** (or run `npm run package`). It typechecks, builds
and writes `ftcdash-site.zip` containing the *contents* of `dist/` — `index.html`, `assets/`, the
icons, `.htaccess`, and the `admin/` + `media/` folders the [server asset library](#on-a-php-host-admin)
uses — and prints the file list so you can confirm nothing is missing.

```
package-site.cmd                 # https://example.com/
package-site.cmd /ftcdash/       # https://example.com/ftcdash/  (trailing slash required)
npm run package -- --base=/ftcdash/ --out=../upload.zip   # same thing from a terminal
```

The script builds for the address you name and fails loudly if `dist/index.html` ends up pointing
somewhere other than that path, which is the usual cause of a page that loads without styles.

`shared-assets.json` is deliberately **left out** of the zip: the `/admin/` page owns that file on the
server, and shipping the committed copy would wipe your library on every deploy. Add `--with-assets`
to include it anyway (e.g. for a static host with no PHP).

**Then upload it:**

1. cPanel → **File Manager**, open `public_html` (or create `public_html/ftcdash` for a sub-folder
   build).
2. **Upload** `ftcdash-site.zip`, then **Extract** it in that folder, then delete the zip.
3. Visit the URL. A redeploy is the same three steps — the new files replace the old ones, and because
   Vite fingerprints `assets/*`, the old ones are simply ignored (delete them occasionally if the
   folder grows).

FTP/SFTP works the same way — drag the contents of `dist/` into the target folder, but delete
`dist/shared-assets.json` first: that empty seed would replace the live library on a PHP host (the zip
already leaves it out). On plans with SSH you can deploy a rebuild in one step. Exclude the two folders
the server writes to, or `--delete` will remove the uploaded images and the admin password:

```bash
npm run build
rsync -avz --delete \
  --exclude media --exclude admin/data --exclude shared-assets.json \
  dist/ user@server.example.com:~/public_html/ftcdash/
```

After the first upload, open `/admin/` once and set the library password (see
[On a PHP host](#on-a-php-host-admin)).

`public/.htaccess` ships inside the archive and tells Apache to compress text, cache the fingerprinted
`assets/*` for a year and never cache `index.html` or `shared-assets.json` — so a redeploy (or a new
shared asset library) shows up immediately while repeat visitors still avoid re-downloading the
bundle. Routing is hash-based, so no rewrite rules are needed and no `.htaccess` changes are required
for deep links.

Because everything is static, the same steps work on an InMotion VPS: point the Apache (or nginx) site
root at the uploaded folder. For nginx use `try_files $uri /index.html;` only if you ever add real
paths; today it is unnecessary.


### GitHub Pages

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) typechecks, tests and builds on every
push to `main`, then publishes `dist` through the Pages actions. It works out the base path itself —
`/<repo>/` for a project site, `/` for a `<user>.github.io` repository.

1. Push this folder to a GitHub repository whose default branch is `main`.
2. Repository → Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Push, or run the workflow from the Actions tab. The site appears at
   `https://<user>.github.io/<repo>/`.

Uploaded team logos and robot photos stay in each visitor's own browser (`localStorage`), so they are
per-device rather than shared — ship images with the site if everyone should see them.

## Notes and limitations

- Only seasons 2019+ exist in FTC Scout, and the season list stops at the current game year.
- Playoff-level labels reflect FTC Scout's `tournamentLevel` + `series` fields; older events can
  reuse match numbers, so single-alliance (remote-season) matches are labelled with the team number.
- The dashboard reads public data only; nothing is stored or sent anywhere else. Uploaded logos and
  robot photos never leave this browser.
