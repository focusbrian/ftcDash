<?php
// Presentation for scouting/index.php, which does the work and sets $schema, $savedCount and $season.
if (!function_exists('fsc_schema')) {
    http_response_code(404);
    exit;
}
$seasonFromQuery = isset($_GET['season']) && preg_match('/^20\d{2}$/', (string) $_GET['season']) === 1
    ? (int) $_GET['season']
    : null;
$seasonNow = $seasonFromQuery ?? ((int) date('n') >= 8 ? (int) date('Y') : (int) date('Y') - 1);
$eventFromQuery = isset($_GET['event'])
    ? strtoupper((string) preg_replace('/[^A-Za-z0-9_-]/', '', (string) $_GET['event']))
    : '';
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#101212">
<title>FTCDash — scouting</title>
<link rel="icon" type="image/png" sizes="64x64" href="../favicon.png">
<style>
  :root { color-scheme: dark;
    --bg:#101212; --bg-panel:#191e1b; --bg-raised:#1d2420; --bg-raised-2:#26302a;
    --line:#303934; --line-strong:#48544c; --text:#edf2ed; --text-dim:#9ba89e; --text-faint:#718078;
    --accent:#ff6200; --accent-strong:#ff8d47; --accent-soft:rgba(255,98,0,.14);
    --accent-line:rgba(255,98,0,.45); --make:#2f7d4f; --make-line:#49b97a; --miss:#8a3438;
    --miss-line:#df5f6b; --red:#df5f6b; --blue:#6aa9e0; --warn:#ffc861;
    --radius:12px; --radius-sm:8px;
    --font:'Inter','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;
    --mono:'Cascadia Mono','SF Mono',Consolas,monospace; }
  * { box-sizing:border-box; -webkit-tap-highlight-color:transparent; }
  html, body { margin:0; }
  body { background:var(--bg); color:var(--text); font-family:var(--font); font-size:15px;
    line-height:1.45; -webkit-font-smoothing:antialiased; padding-bottom:env(safe-area-inset-bottom); }
  button, input, select, textarea { font:inherit; color:inherit; }
  a { color:inherit; }

  /* ---------- bar ---------- */
  .bar { position:sticky; top:0; z-index:5; display:flex; align-items:center; gap:10px;
    padding:10px 12px; padding-top:calc(10px + env(safe-area-inset-top));
    border-bottom:1px solid var(--line); background:rgba(16,18,18,.92); backdrop-filter:blur(10px); }
  .bar__back { display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px;
    border-radius:9px; border:1px solid var(--line-strong); background:var(--bg-raised);
    color:var(--text-dim); text-decoration:none; font-size:16px; flex:none; }
  .bar h1 { margin:0; font-size:15px; font-weight:700; letter-spacing:.02em; flex:1; }
  .bar__count { font-family:var(--mono); font-size:11px; color:var(--text-faint); }

  main { padding:12px 12px 40px; display:grid; gap:14px; max-width:640px; margin:0 auto; }

  .banner { padding:10px 12px; border-radius:var(--radius-sm); font-size:12px; line-height:1.45;
    border:1px solid var(--accent-line); background:var(--accent-soft); color:var(--text); }
  .banner--error { border-color:rgba(223,95,107,.55); background:rgba(223,95,107,.14); }
  .banner--ok { border-color:var(--make-line); background:rgba(47,125,79,.22); }
  .banner[hidden] { display:none; }
  /* ---------- pickers ---------- */
  .pickers { display:grid; gap:10px; }
  .pickers[hidden], .robots[hidden] { display:none; }

  /* Once a robot is picked the pickers and the robot grid fold into this one line. */
  .crumb { display:flex; gap:6px; }
  .crumb[hidden] { display:none; }
  .crumb__open { flex:1 1 auto; min-width:0; display:flex; align-items:center; gap:8px;
    height:56px; padding:0 12px; text-align:left; cursor:pointer; border-radius:10px;
    border:1px solid var(--line-strong); background:var(--bg-panel); color:var(--text); }
  .crumb--red .crumb__open { box-shadow:inset 3px 0 0 var(--red); }
  .crumb--blue .crumb__open { box-shadow:inset 3px 0 0 var(--blue); }
  .crumb__text { display:grid; gap:1px; min-width:0; flex:1 1 auto; }
  .crumb__meta { font-family:var(--mono); font-size:10px; letter-spacing:.08em; text-transform:uppercase;
    color:var(--text-faint); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .crumb__team { font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis;
    white-space:nowrap; }
  .crumb__change { flex:none; font-size:10px; font-weight:700; letter-spacing:.1em;
    text-transform:uppercase; color:var(--accent-strong); }
  .field { display:grid; gap:5px; }
  .field > span { font-size:10px; font-weight:700; letter-spacing:.14em; text-transform:uppercase;
    color:var(--text-faint); }
  .field select { height:44px; padding:0 10px; border-radius:var(--radius-sm);
    border:1px solid var(--line-strong); background:var(--bg-panel); color:var(--text);
    font-size:15px; outline:none; width:100%; }
  .field select:focus-visible { border-color:var(--accent); box-shadow:0 0 0 3px var(--accent-soft); }
  .field input { height:44px; padding:0 10px; border-radius:var(--radius-sm);
    border:1px solid var(--line-strong); background:var(--bg-panel); color:var(--text);
    font-size:15px; outline:none; width:100%; }
  .field input:focus-visible { border-color:var(--accent); box-shadow:0 0 0 3px var(--accent-soft); }

  /* ---------- event search ---------- */
  /* The list floats over the match picker, so opening it never shifts the robots around. */
  .field--search { position:relative; }  .suggest { position:absolute; z-index:8; left:0; right:0; top:calc(100% + 4px); margin:0; padding:4px;
    list-style:none; display:grid; gap:2px; max-height:min(54vh,360px); overflow-y:auto;
    border:1px solid var(--line-strong); border-radius:10px; background:var(--bg-raised);
    box-shadow:0 18px 40px rgba(0,0,0,.5); }
  .suggest[hidden] { display:none; }
  .suggest button { display:grid; gap:1px; width:100%; padding:9px 10px; min-height:44px;
    text-align:left; cursor:pointer; border:0; border-radius:8px; background:transparent;
    color:var(--text); }
  .suggest button:hover, .suggest button:focus-visible { background:var(--bg-raised-2); }
  .suggest__code { font-family:var(--mono); font-size:12px; font-weight:700; }
  .suggest__name { font-size:12px; color:var(--text-dim); }
  .suggest__meta { font-size:10px; color:var(--text-faint); }
  .suggest__empty { padding:10px; font-size:12px; color:var(--text-faint); }

  /* ---------- match stepper ---------- */
  .stepperrow { display:flex; align-items:center; gap:6px; }
  .stepperrow select { flex:1 1 auto; min-width:0; }

  /* ---------- start position map ---------- */
  .startmap { display:grid; gap:6px; }
  .startmap__head { display:flex; align-items:center; gap:8px; }
  .startmap__value { margin-left:auto; font-family:var(--mono); font-size:11px; color:var(--text-dim); }
  .startmap__body { display:grid; gap:5px; }
  .startmap__wall { font-size:9px; font-weight:700; letter-spacing:.18em; text-transform:uppercase;
    color:var(--text-faint); text-align:center; }
  .startmap__field { position:relative; display:grid; grid-template-columns:1fr 1fr;
    grid-template-rows:1fr 1fr; gap:5px; padding:7px; width:100%; justify-self:center;
    aspect-ratio:12/11; max-height:320px;
    border-radius:10px; border:1px solid var(--line-strong);
    background:linear-gradient(180deg, rgba(255,255,255,.03), rgba(0,0,0,.16)); }
  .startmap__zone { display:grid; place-items:center; gap:1px; padding:4px; border-radius:8px;
    border:1px dashed var(--line-strong); background:rgba(255,255,255,.02); color:var(--text-dim);
    font-size:9px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; cursor:pointer; }
  .startmap__zone b { font-family:var(--mono); font-size:13px; letter-spacing:0; }
  .startmap__zone[aria-pressed="true"] { border:1px solid var(--accent); background:var(--accent-soft);
    color:var(--text); }

  /* ---------- robot grid ---------- */
  .robots { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
  .robots__empty { grid-column:1/-1; padding:18px 12px; text-align:center; font-size:12px;
    color:var(--text-faint); border:1px dashed var(--line-strong); border-radius:var(--radius); }
  .robot { position:relative; display:grid; gap:6px; padding:8px; text-align:left; cursor:pointer;
    border:1px solid var(--line); border-radius:var(--radius); background:var(--bg-panel);
    min-height:132px; }
  .robot:active { border-color:var(--accent); }
  .robot--on { border-color:var(--accent); box-shadow:0 0 0 1px var(--accent) inset; }
  .robot--red { border-left:3px solid var(--red); }
  .robot--blue { border-left:3px solid var(--blue); }
  .robot__photo { height:76px; border-radius:8px; background:rgba(255,255,255,.04);
    display:grid; place-items:center; overflow:hidden; }
  .robot__photo img { max-width:100%; max-height:100%; object-fit:contain; }
  .robot__photo--none { font-family:var(--mono); font-size:19px; color:var(--text-faint); }
  .robot__num { font-family:var(--mono); font-weight:700; font-size:15px; }
  .robot__name { font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis;
    white-space:nowrap; }
  .robot__done { position:absolute; top:6px; right:8px; font-size:11px; color:var(--make-line); }
  .robot__alliance { font-size:9px; font-weight:700; letter-spacing:.1em; text-transform:uppercase;
    color:var(--text-faint); }

  /* ---------- the form ---------- */
  .sheet { display:grid; gap:12px; padding:12px; border:1px solid var(--line); border-radius:var(--radius);
    background:var(--bg-raised); }
  .sheet[hidden] { display:none; }
  .head { display:flex; align-items:center; gap:10px; }
  .head__photo { width:78px; height:78px; border-radius:10px; background:rgba(255,255,255,.05);
    display:grid; place-items:center; overflow:hidden; flex:none; }
  .head__photo img { max-width:100%; max-height:100%; object-fit:contain; }
  .head__num { font-family:var(--mono); font-size:20px; font-weight:700; line-height:1.1; }
  .head__name { font-size:12px; color:var(--text-dim); }
  .head__match { font-size:10px; font-weight:700; letter-spacing:.12em; text-transform:uppercase;
    color:var(--text-faint); margin-top:2px; }

  /* Setup → Auton → Teleop → Review. A dot marks a step that already has something in it. */
  .steps { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:4px; padding:4px;
    border:1px solid var(--line-strong); border-radius:10px; background:var(--bg-panel); }
  .steps button { position:relative; height:40px; border:0; border-radius:7px; background:transparent;
    color:var(--text-dim); font-size:11px; font-weight:700; letter-spacing:.04em;
    text-transform:uppercase; cursor:pointer; }
  .steps button[aria-selected="true"] { background:var(--accent); color:#12140f; }
  .steps button[data-filled="true"]::after { content:''; position:absolute; top:5px; right:6px;
    width:5px; height:5px; border-radius:50%; background:var(--accent-strong); }
  .steps button[aria-selected="true"][data-filled="true"]::after { background:#12140f; }

  /* Moving between the steps, and submitting from the last one. */
  .nav { display:grid; grid-template-columns:auto minmax(0,1fr); gap:8px; }
  .nav__back { height:50px; padding:0 16px; border-radius:12px; border:1px solid var(--line-strong);
    background:var(--bg-panel); color:var(--text-dim); font-size:12px; font-weight:700;
    letter-spacing:.08em; text-transform:uppercase; cursor:pointer; }
  .nav__back:disabled { opacity:.35; }
  .nav__next { height:50px; border-radius:12px; border:1px solid var(--line-strong);
    background:var(--bg-raised-2); color:var(--text); font-size:13px; font-weight:800;
    letter-spacing:.06em; text-transform:uppercase; cursor:pointer; }
  .nav .save { height:50px; }
  .nav [hidden] { display:none; }

  /* Review: everything recorded, still editable, then submitted. */
  .review { display:grid; gap:10px; }
  .review__block { display:grid; gap:8px; padding:10px; border:1px solid var(--line);
    border-radius:10px; background:var(--bg-panel); }
  .review__head { display:flex; align-items:center; gap:8px; }
  .review__head > span { font-size:10px; font-weight:700; letter-spacing:.14em; text-transform:uppercase;
    color:var(--text-faint); }
  .review__head button { margin-left:auto; height:26px; padding:0 9px; border-radius:7px;
    border:1px solid var(--line-strong); background:var(--bg-raised); color:var(--text-dim);
    font-size:10px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; cursor:pointer; }
  .review__line { display:flex; align-items:center; justify-content:space-between; gap:8px; }
  .review__line > span { font-size:12px; color:var(--text-dim); }
  .review__chips { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; }
  .review__chips--two { grid-template-columns:1fr 1fr; }
  .review__chips--five { grid-template-columns:repeat(5,minmax(0,1fr)); }
  .chip { height:38px; border-radius:9px; border:1px solid var(--line-strong);
    background:var(--bg-raised-2); color:var(--text-dim); font-size:12px; font-weight:700;
    letter-spacing:.04em; text-transform:uppercase; cursor:pointer; }
  .chip[aria-pressed="true"] { border-color:var(--accent); background:var(--accent-soft);
    color:var(--text); }
  .mini { display:flex; align-items:center; gap:8px; }
  .mini button { width:36px; height:36px; border-radius:9px; border:1px solid var(--line-strong);
    background:var(--bg-raised-2); color:var(--text); font-size:17px; line-height:1; cursor:pointer; }
  .mini b { font-family:var(--mono); font-size:16px; min-width:24px; text-align:center; }

  .panel { display:grid; gap:12px; }
  .panel[hidden] { display:none; }
  .panel__head { display:flex; align-items:center; justify-content:space-between; gap:10px; }
  .panel__head > span { font-size:10px; font-weight:700; letter-spacing:.14em;
    text-transform:uppercase; color:var(--text-faint); }
  .undo { height:28px; padding:0 10px; border-radius:7px; border:1px solid var(--line-strong);
    background:var(--bg-panel); color:var(--text-dim); font-size:11px; font-weight:700;
    letter-spacing:.08em; text-transform:uppercase; cursor:pointer; }
  .undo:disabled { opacity:.4; }

  .toggles { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
  .toggle { height:56px; border-radius:10px; border:1px solid var(--line-strong);
    background:var(--bg-panel); color:var(--text-dim); font-size:13px; font-weight:700;
    letter-spacing:.06em; text-transform:uppercase; cursor:pointer; }
  .toggle[aria-pressed="true"] { border-color:var(--make-line); background:rgba(47,125,79,.28);
    color:var(--text); }

  .group-label { font-size:10px; font-weight:700; letter-spacing:.14em; text-transform:uppercase;
    color:var(--text-faint); }

  /* Big make/miss targets: two taps per cycle, no reading required. */
  .counter { display:grid; gap:6px; }
  .counter__label { font-size:12px; font-weight:700; letter-spacing:.08em; text-transform:uppercase;
    color:var(--text-dim); }
  .hits { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
  .hit { display:grid; gap:2px; place-items:center; padding:14px 6px; min-height:104px;
    border-radius:12px; cursor:pointer; font-size:12px; font-weight:800; letter-spacing:.1em;
    text-transform:uppercase; }
  .hit b { font-family:var(--mono); font-size:32px; font-weight:700; letter-spacing:0; }
  .hit--make { border:1px solid var(--make-line); background:rgba(47,125,79,.3); color:#d7f5e3; }
  .hit--make:active { background:rgba(47,125,79,.6); }
  .hit--miss { border:1px solid var(--miss-line); background:rgba(138,52,56,.28); color:#ffd9dc; }
  .hit--miss:active { background:rgba(138,52,56,.55); }

  .rating { display:grid; gap:6px; }
  .rating__buttons { display:grid; grid-template-columns:repeat(5,1fr); gap:6px; }
  .rating__buttons button { height:44px; border-radius:9px; border:1px solid var(--line-strong);
    background:var(--bg-panel); color:var(--text-dim); font-family:var(--mono); font-size:15px;
    font-weight:700; cursor:pointer; }
  .rating__buttons button[aria-pressed="true"] { border-color:var(--accent); background:var(--accent-soft);
    color:var(--text); }

  .stepper { width:44px; height:44px; border-radius:9px; border:1px solid var(--line-strong);
    background:var(--bg-panel); color:var(--text); font-size:20px; line-height:1; cursor:pointer; }

  .notes { display:grid; gap:5px; }
  .notes textarea { min-height:76px; padding:10px; border-radius:10px; resize:vertical;
    border:1px solid var(--line-strong); background:var(--bg-panel); color:var(--text);
    font-size:14px; outline:none; }
  .notes input { height:40px; padding:0 10px; border-radius:10px; border:1px solid var(--line-strong);
    background:var(--bg-panel); color:var(--text); font-size:14px; outline:none; }
  .notes textarea:focus-visible, .notes input:focus-visible { border-color:var(--accent);
    box-shadow:0 0 0 3px var(--accent-soft); }

  .save { height:54px; border-radius:12px; border:1px solid #b25b28; background:var(--accent);
    color:#14100c; font-size:15px; font-weight:800; letter-spacing:.06em; text-transform:uppercase;
    cursor:pointer; }
  .save:disabled { opacity:.6; }
  .save:active { background:var(--accent-strong); }

  .status { min-height:1.2em; font-size:12px; color:var(--text-faint); }
  .status--ok { color:var(--make-line); }
  .status--bad { color:var(--miss-line); }
  .hint { margin:0; font-size:11px; line-height:1.5; color:var(--text-faint); }
</style>
</head>
<body>
<header class="bar">
  <a class="bar__back" href="../" aria-label="Back to the dashboard">&#8592;</a>
  <h1>Scouting</h1>
  <span class="bar__count" id="saved-count"><?= $savedCount ?> saved</span>
</header>

<main>
  <p class="banner" id="banner" hidden></p>

  <section class="crumb" id="crumb" hidden aria-label="Match and robot">
    <button type="button" class="crumb__open" id="crumb-open" aria-label="Change the event, match or robot">
      <span class="crumb__text">
        <span class="crumb__meta" id="crumb-meta">—</span>
        <span class="crumb__team" id="crumb-team">—</span>
      </span>
      <span class="crumb__change">Change</span>
    </button>
    <button type="button" class="stepper" id="crumb-prev" aria-label="Previous match" disabled>&minus;</button>
    <button type="button" class="stepper" id="crumb-next" aria-label="Next match" disabled>+</button>
  </section>

  <section class="pickers" id="pickers">
    <div class="field field--search">
      <span>Event</span>
      <input id="event-search" type="search" autocomplete="off" spellcheck="false" role="combobox"
             aria-expanded="false" aria-controls="event-results" aria-autocomplete="list"
             aria-label="Event — search by name or code" placeholder="Loading events…">
      <ul class="suggest" id="event-results" role="listbox" aria-label="Matching events" hidden></ul>
    </div>
    <label class="field">
      <span>Match</span>
      <div class="stepperrow">
        <button type="button" class="stepper" id="match-prev" aria-label="Previous match" disabled>&minus;</button>
        <select id="match-select" disabled><option>Pick an event first</option></select>
        <button type="button" class="stepper" id="match-next" aria-label="Next match" disabled>+</button>
      </div>
    </label>
  </section>

  <section class="robots" id="robots" aria-label="Robots in this match">
    <p class="robots__empty">Pick an event and a match.</p>
  </section>

  <section class="sheet" id="sheet" hidden aria-label="Scouting form"></section>
</main>

<script>
// The field list is the server's, so a counter added in lib.php appears here without touching this page.
const SCHEMA = <?= json_encode($schema, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
const SEASON = <?= (int) $seasonNow ?>;
const EVENT_FROM_QUERY = <?= json_encode($eventFromQuery) ?>;
const ENDPOINT = 'https://api.ftcscout.org/graphql';
const REPORTS_URL = 'reports.php';
const STORE_KEY = 'ftcdash.scout.v1';

(() => {
  const banner = document.getElementById('banner');
  const savedCount = document.getElementById('saved-count');
  const eventSearch = document.getElementById('event-search');
  const eventResults = document.getElementById('event-results');
  const searchField = eventSearch.closest('.field--search');
  const matchSelect = document.getElementById('match-select');
  const matchPrev = document.getElementById('match-prev');
  const matchNext = document.getElementById('match-next');
  const robotsBox = document.getElementById('robots');
  const sheet = document.getElementById('sheet');
  const pickers = document.getElementById('pickers');
  const crumb = document.getElementById('crumb');
  const crumbOpen = document.getElementById('crumb-open');
  const crumbMeta = document.getElementById('crumb-meta');
  const crumbTeam = document.getElementById('crumb-team');
  const crumbPrev = document.getElementById('crumb-prev');
  const crumbNext = document.getElementById('crumb-next');

  /** What the page remembers between visits: the event, the match, and the scout's name. */
  const store = (() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  })();
  const remember = () => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {
      /* private mode: the page still works, it just forgets */
    }
  };
  if (EVENT_FROM_QUERY) store.event = EVENT_FROM_QUERY;

  const blank = (phase) => {
    const value = {};
    for (const toggle of SCHEMA[phase].toggles) value[toggle.key] = false;
    for (const pair of SCHEMA[phase].pairs) {
      value[`${pair.key}Made`] = 0;
      value[`${pair.key}Missed`] = 0;
    }
    if (SCHEMA[phase].start) value.start = null;
    if (SCHEMA[phase].rating) value[SCHEMA[phase].rating.key] = 0;
    if (SCHEMA[phase].count) value[SCHEMA[phase].count.key] = 0;
    return value;
  };

  const state = {
    teams: new Map(),
    matches: [],
    events: [],
    assets: {},
    scouted: new Set(),
    event: '',
    eventName: '',
    match: null,
    level: 'Quals',
    team: null,
    alliance: '',
    station: '',
    stationName: '',
    picking: false,
    step: 'setup',
    auton: blank('auton'),
    teleop: blank('teleop'),
    touched: { auton: false, teleop: false },
    history: { auton: [], teleop: [] },
    busy: false,
  };

  const say = (text, tone = '') => {
    if (!text) {
      banner.hidden = true;
      return;
    }
    banner.textContent = text;
    banner.className = `banner${tone ? ` banner--${tone}` : ''}`;
    banner.hidden = false;
  };

  async function gql(query, variables) {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    if (!response.ok) throw new Error(`FTC Scout answered ${response.status}.`);
    const payload = await response.json();
    if (payload.errors?.length) throw new Error(payload.errors[0].message || 'The query failed.');
    return payload.data;
  }

  const teamName = (number) => state.teams.get(String(number))?.name ?? '';
  const photoFor = (number) => {
    const entry = state.assets[String(number)];
    if (!entry) return '';
    const robot = entry.robots?.[String(SEASON)] || entry.robot || '';
    return robot ? `../${robot.replace(/^\/+/, '')}` : '';
  };

  // ---------- events ----------
  /** An event worth opening first: one running today, else the most recent with matches published. */
  function defaultEvent(events) {
    const today = new Date().toISOString().slice(0, 10);
    const ongoing = events.filter((event) => event.start <= today && today <= event.end);
    if (ongoing.length > 0) return ongoing[0].code;
    const played = events.filter((event) => event.hasMatches && event.end < today);
    if (played.length > 0) return played[0].code;
    return events.find((event) => event.hasMatches)?.code ?? events[0]?.code ?? '';
  }

  async function loadEvents() {
    try {
      const data = await gql(
        `query SeasonEvents($season: Int!, $limit: Int!) {
           eventsSearch(season: $season, limit: $limit) { code name start end hasMatches }
         }`,
        { season: SEASON, limit: 2000 },
      );
      state.events = (data.eventsSearch ?? []).filter((event) => event.code);
      if (state.events.length === 0) {
        eventSearch.placeholder = 'No events for this season';
        return;
      }
      eventSearch.placeholder = 'Search events — name or code';
      // A linked event may fall outside the season list (older, or past the API's limit), so it is
      // still loaded by code rather than silently replaced by the default.
      const asked = EVENT_FROM_QUERY || store.event || '';
      const known = state.events.some((event) => event.code === asked);
      const wanted = asked && !known ? asked : known ? asked : defaultEvent(state.events);
      if (wanted) await loadEvent(wanted);
    } catch (error) {
      eventSearch.placeholder = 'Events could not be loaded';
      say(`The event list could not be loaded: ${error.message}`, 'error');
    }
  }

  // ---------- the event search ----------
  /** Shown in the field: the code, then the name once it is known. */
  const eventLabel = (code, name) => (name ? `${code} · ${name}` : code);

  const dayLabel = (value) => {
    const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  /** Nearest to today first, so an empty search offers the events worth scouting. */
  const byProximity = (a, b) => {
    const today = Date.now();
    const gap = (event) => Math.abs(new Date(`${String(event.start).slice(0, 10)}T12:00:00`).getTime() - today);
    return gap(a) - gap(b);
  };

  function renderEventResults(query) {
    const text = query.trim().toLowerCase();
    const matches =
      text === ''
        ? state.events.slice().sort(byProximity)
        : state.events.filter(
            (event) =>
              event.code.toLowerCase().includes(text) || String(event.name).toLowerCase().includes(text),
          );
    const visible = matches.slice(0, 30);
    eventResults.innerHTML = '';
    if (visible.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'suggest__empty';
      empty.textContent = 'No event matches that.';
      eventResults.append(empty);
    }
    for (const event of visible) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'option');
      button.innerHTML = `<span class="suggest__code">${escapeHtml(event.code)}</span>
        <span class="suggest__name">${escapeHtml(String(event.name ?? ''))}</span>
        <span class="suggest__meta">${dayLabel(event.start)}${event.hasMatches ? '' : ' · no results yet'}</span>`;
      button.addEventListener('click', () => {
        hideEventResults();
        loadEvent(event.code).catch(() => {});
      });
      item.append(button);
      eventResults.append(item);
    }
    eventResults.hidden = false;
    eventSearch.setAttribute('aria-expanded', 'true');
  }

  function hideEventResults() {
    eventResults.hidden = true;
    eventSearch.setAttribute('aria-expanded', 'false');
  }

  eventSearch.addEventListener('focus', () => {
    // Select the current event so typing replaces it instead of appending to it.
    eventSearch.select();
    renderEventResults('');
  });
  eventSearch.addEventListener('input', () => renderEventResults(eventSearch.value));
  eventSearch.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideEventResults();
      eventSearch.blur();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      eventResults.querySelector('button')?.focus();
    }
  });
  eventResults.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideEventResults();
      eventSearch.focus();
    }
  });
  eventSearch.addEventListener('blur', () => {
    // A tap on a result blurs the field first, so the list closes a moment later.
    window.setTimeout(() => {
      if (!searchField.contains(document.activeElement)) {
        hideEventResults();
        eventSearch.value = eventLabel(state.event, state.eventName);
      }
    }, 140);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!searchField.contains(event.target)) hideEventResults();
  });

  async function loadEvent(code) {
    state.event = code;
    state.eventName = state.events.find((event) => event.code === code)?.name || '';
    store.event = code;
    remember();
    state.match = null;
    state.team = null;
    sheet.hidden = true;
    syncPicks();
    eventSearch.value = eventLabel(code, state.eventName);
    robotsBox.innerHTML = '<p class="robots__empty">Loading the teams…</p>';
    matchSelect.innerHTML = '<option>Loading matches…</option>';
    matchSelect.disabled = true;
    syncMatchStepper();
    try {
      const data = await gql(
        `query EventRoster($season: Int!, $code: String!) {
           eventByCode(season: $season, code: $code) {
             name
             teams { teamNumber team { number name schoolName } }
             matches { matchNum tournamentLevel teams { teamNumber alliance station } }
           }
         }`,
        { season: SEASON, code },
      );
      const event = data.eventByCode;
      if (!event) throw new Error('That event has no data yet.');
      // An event reached by link may not be in the season list, so its name comes from here.
      state.eventName = event.name || state.eventName;
      eventSearch.value = eventLabel(code, state.eventName);
      state.teams = new Map();
      for (const entry of event.teams ?? []) {
        state.teams.set(String(entry.teamNumber), {
          number: entry.teamNumber,
          name: entry.team?.name || entry.team?.schoolName || '',
        });
      }
      const levelOrder = { Quals: 0, DoubleElim: 1, Semis: 2, Finals: 3 };
      state.matches = (event.matches ?? []).slice().sort((a, b) => {
        const level = (levelOrder[a.tournamentLevel] ?? 9) - (levelOrder[b.tournamentLevel] ?? 9);
        return level !== 0 ? level : a.matchNum - b.matchNum;
      });
      fillMatches();
      await loadReports();
    } catch (error) {
      robotsBox.innerHTML = '<p class="robots__empty">This event could not be loaded.</p>';
      matchSelect.innerHTML = '<option value="">No matches</option>';
      say(`The event could not be loaded: ${error.message}`, 'error');
    }
  }

  /** Which robots already have a report, so the grid can tick them and skip ahead. */
  async function loadReports() {
    state.scouted = new Set();
    if (!state.event) return;
    try {
      const response = await fetch(`${REPORTS_URL}?event=${encodeURIComponent(state.event)}`);
      if (!response.ok) return;
      const payload = await response.json();
      for (const report of payload.reports ?? []) {
        state.scouted.add(`${report.match}:${report.team}`);
      }
      const counts = (payload.reports ?? []).length;
      savedCount.textContent = `${counts} saved`;
    } catch {
      /* the picker works without the ticks */
    }
  }

  function fillMatches() {
    matchSelect.innerHTML = '';
    if (state.matches.length === 0) {
      matchSelect.innerHTML = '<option value="">No matches published yet</option>';
      robotsBox.innerHTML = '<p class="robots__empty">This event has no match schedule yet.</p>';
      return;
    }
    const prefix = { Quals: 'Q', Semis: 'SF', Finals: 'F', DoubleElim: 'M' };
    for (const match of state.matches) {
      const option = document.createElement('option');
      option.value = String(match.matchNum);
      const sides = ['Red', 'Blue']
        .map((alliance) => {
          const teams = (match.teams ?? [])
            .filter((entry) => entry.alliance === alliance)
            .sort((a, b) => (a.station ?? 0) - (b.station ?? 0))
            .map((entry) => entry.teamNumber);
          return teams.length ? teams.join(' ') : '—';
        })
        .join('  vs  ');
      option.textContent = `${prefix[match.tournamentLevel] ?? ''}${match.matchNum} · ${sides}`;
      option.dataset.level = match.tournamentLevel ?? 'Quals';
      matchSelect.append(option);
    }
    matchSelect.disabled = false;
    const wanted = store.match && state.matches.some((match) => String(match.matchNum) === String(store.match))
      ? String(store.match)
      : matchSelect.options[0].value;
    matchSelect.value = wanted;
    selectMatch(Number(wanted));
  }

  /** The stepper's ends decide whether its arrows do anything — in the pickers and in the crumb. */
  function syncMatchStepper() {
    const index = matchSelect.selectedIndex;
    const last = matchSelect.options.length - 1;
    const back = matchSelect.disabled || index <= 0;
    const forward = matchSelect.disabled || index < 0 || index >= last;
    matchPrev.disabled = back;
    matchNext.disabled = forward;
    crumbPrev.disabled = back;
    crumbNext.disabled = forward;
  }

  /** Walks the schedule one match at a time, which is how a scout moves down a field. */
  function stepMatch(delta) {
    const index = matchSelect.selectedIndex;
    const next = matchSelect.options[index + delta];
    if (!next || !next.value) return;
    matchSelect.value = next.value;
    selectMatch(Number(next.value));
  }

  /**
   * The pickers and the robot grid take a lot of a phone's screen, and once a robot is chosen they are
   * only needed again to change something. So they fold into one line that keeps the match stepper.
   */
  function syncPicks() {
    const folded = Boolean(state.team) && !state.picking;
    crumb.hidden = !folded;
    pickers.hidden = folded;
    robotsBox.hidden = folded;
    if (!folded) return;
    crumbMeta.textContent = `${state.event || '—'} · ${matchLabel()} · ${state.alliance || '—'} ${
      state.stationName || ''
    }`.trim();
    crumbTeam.textContent = `${state.team} ${teamName(state.team)}`.trim();
    crumb.classList.toggle('crumb--red', state.alliance === 'Red');
    crumb.classList.toggle('crumb--blue', state.alliance === 'Blue');
  }

  function selectMatch(matchNum) {
    const match = state.matches.find((entry) => entry.matchNum === matchNum);
    state.match = match ? match.matchNum : null;
    state.level = match?.tournamentLevel ?? 'Quals';
    if (match) {
      store.match = match.matchNum;
      remember();
    }
    // Choosing a match from the folded bar leaves the form as it is, robot and all.
    const keepPicking = state.picking;
    state.team = null;
    sheet.hidden = true;
    drawRobots();
    syncMatchStepper();
    // The same corner of the field is the same job in the next match, so the scout keeps it.
    const same = state.station
      ? match?.teams?.find((entry) => stationKey(entry) === state.station && entry.teamNumber)
      : null;
    if (same) {
      selectRobot(same, { scroll: false });
      state.picking = keepPicking;
    }
    syncPicks();
  }

  /** `Red:2` — the station a robot occupies, which survives a change of match. */
  const stationKey = (entry) => `${entry.alliance ?? ''}:${entry.station ?? ''}`;

  function drawRobots() {
    robotsBox.innerHTML = '';
    const match = state.matches.find((entry) => entry.matchNum === state.match);
    if (!match || !match.teams?.length) {
      robotsBox.innerHTML = '<p class="robots__empty">Pick a match with robots in it.</p>';
      return;
    }
    const entries = match.teams
      .filter((entry) => entry.teamNumber)
      .slice()
      .sort((a, b) => {
        const order = { Red: 0, Blue: 1 };
        const alliance = (order[a.alliance] ?? 2) - (order[b.alliance] ?? 2);
        return alliance !== 0 ? alliance : (a.station ?? 0) - (b.station ?? 0);
      });
    for (const entry of entries) {
      const number = entry.teamNumber;
      const photo = photoFor(number);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `robot robot--${String(entry.alliance || '').toLowerCase()}`;
      const done = state.scouted.has(`${state.match}:${number}`);
      button.innerHTML = `
        <span class="robot__alliance">${entry.alliance ?? ''} ${entry.station ?? ''}</span>
        <span class="robot__photo${photo ? '' : ' robot__photo--none'}">${
          photo ? `<img src="${photo}" alt="">` : number
        }</span>
        <span class="robot__num">${number}</span>
        <span class="robot__name">${escapeHtml(teamName(number))}</span>
        ${done ? '<span class="robot__done" title="Already scouted">&#10003;</span>' : ''}`;
      button.addEventListener('click', () => selectRobot(entry));
      robotsBox.append(button);
    }
  }

  const escapeHtml = (text) =>
    String(text).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);

  // A scout works left to right: line the robot up, count auton, count teleop, check the card over.
  const STEPS = [
    { key: 'setup', label: 'Setup' },
    { key: 'auton', label: 'Auton' },
    { key: 'teleop', label: 'Teleop' },
    { key: 'review', label: 'Review' },
  ];

  // ---------- the form ----------
  /** The API gives the station as "One"…"Four" or as 1…4, depending on the query, so accept both. */
  const stationName = (station) => {
    const numeric = Number(station);
    return Number.isFinite(numeric) && numeric > 0
      ? ['One', 'Two', 'Three', 'Four'][numeric - 1] ?? ''
      : String(station ?? '');
  };

  function selectRobot(entry, options = {}) {
    state.team = entry.teamNumber;
    state.alliance = entry.alliance ?? '';
    state.stationName = stationName(entry.station);
    // Remembered past this match: the next one puts the scout back on the same station.
    state.station = stationKey(entry);
    state.picking = false;
    state.auton = blank('auton');
    state.teleop = blank('teleop');
    state.touched = { auton: false, teleop: false };
    state.history = { auton: [], teleop: [] };
    state.step = 'setup';
    drawSheet();
    sheet.hidden = false;
    syncPicks();
    if (options.scroll !== false) sheet.scrollIntoView({ behavior: 'smooth', block: 'start' });
    for (const button of robotsBox.children) button.classList.remove('robot--on');
    const index = [...robotsBox.children].findIndex((child) => child.querySelector('.robot__num')?.textContent === String(state.team));
    if (index >= 0) robotsBox.children[index].classList.add('robot--on');
  }

  function drawSheet() {
    const photo = photoFor(state.team);
    const name = teamName(state.team);
    sheet.innerHTML = `
      <div class="head">
        <span class="head__photo">${photo ? `<img src="${photo}" alt="">` : '—'}</span>
        <span>
          <span class="head__num">${state.team}</span>
          <span class="head__name">${escapeHtml(name)}</span>
          <span class="head__match">${matchLabel()} · ${state.alliance}</span>
        </span>
      </div>
      <div class="steps" role="tablist" aria-label="Phase">
        ${STEPS.map(
          (step) => `<button type="button" role="tab" data-step="${step.key}"
            aria-selected="${step.key === state.step}" data-filled="false">${step.label}</button>`,
        ).join('')}
      </div>
      ${startPanelHtml()}
      ${phasePanelHtml('auton')}
      ${phasePanelHtml('teleop')}
      ${reviewHtml()}
      <div class="nav">
        <button type="button" class="nav__back" data-nav="back">Back</button>
        <button type="button" class="nav__next" data-nav="next">Next</button>
        <button type="button" class="save" data-save hidden>Submit report</button>
      </div>
      <p class="status" data-status></p>`;
    bindSheet();
    syncAll();
  }

  const matchLabel = () => {
    const prefix = { Quals: 'Q', Semis: 'SF', Finals: 'F', DoubleElim: 'M' };
    return `${prefix[state.level] ?? ''}${state.match ?? '?'}`;
  };

  /**
   * The four zones in map order — backstage across the top, audience along the bottom, west on the
   * left — rather than the order the schema lists them in.
   */
  const mapStarts = () => {
    const order = ['bw', 'be', 'aw', 'ae'];
    const known = new Map(SCHEMA.starts.map((start) => [start.key, start]));
    const ordered = order.map((key) => known.get(key)).filter(Boolean);
    const extra = SCHEMA.starts.filter((start) => !order.includes(start.key));
    return [...ordered, ...extra];
  };

  /** The minimap is the only thing in Setup: where the robot is put down before the buzzer. */
  function startPanelHtml() {
    return `<div class="panel" data-panel="setup" ${state.step === 'setup' ? '' : 'hidden'}>
        <div class="panel__head"><span>Setup</span></div>
        <div class="startmap">
          <div class="startmap__head">
            <span class="group-label">Start position</span>
            <span class="startmap__value" data-start-value="auton">—</span>
          </div>
          <div class="startmap__body">
            <span class="startmap__wall">Backstage</span>
            <div class="startmap__field">
              ${mapStarts()
                .map(
                  (start) => `<button type="button" class="startmap__zone" data-start="auton:${start.key}"
                    aria-pressed="false"><b>${start.key.toUpperCase()}</b>${start.label}</button>`,
                )
                .join('')}
            </div>
            <span class="startmap__wall">Audience</span>
          </div>
      </div>
      <p class="hint">Tap the corner the robot starts in. Tap it again to clear.</p>
    </div>`;
  }

  function phasePanelHtml(phase) {
    const spec = SCHEMA[phase];
    const counters = spec.pairs
      .map(
        (pair) => `<div class="counter" data-pair="${phase}:${pair.key}">
            <span class="counter__label">${pair.label}</span>
            <div class="hits">
              <button type="button" class="hit hit--make" data-hit="${phase}:${pair.key}:made">
                <b data-count="${phase}:${pair.key}Made">0</b>Make
              </button>
              <button type="button" class="hit hit--miss" data-hit="${phase}:${pair.key}:missed">
                <b data-count="${phase}:${pair.key}Missed">0</b>Miss
              </button>
            </div>
          </div>`,
      )
      .join('');
    const toggles = spec.toggles
      .map(
        (toggle) => `<button type="button" class="toggle" data-toggle="${phase}:${toggle.key}"
          aria-pressed="false">${toggle.label}</button>`,
      )
      .join('');
    const rating = spec.rating
      ? `<div class="rating">
           <span class="group-label">${spec.rating.label} (1–${spec.rating.max})</span>
           <div class="rating__buttons">
             ${Array.from({ length: spec.rating.max }, (_, index) => index + 1)
               .map(
                 (value) => `<button type="button" data-rating="${phase}:${spec.rating.key}:${value}"
                   aria-pressed="false">${value}</button>`,
               )
               .join('')}
           </div>
         </div>`
      : '';
    return `<div class="panel" data-panel="${phase}" ${phase === state.step ? '' : 'hidden'}>
        <div class="panel__head">
          <span>${spec.label}</span>
          <button type="button" class="undo" data-undo="${phase}" disabled>Undo</button>
        </div>
        ${counters}
        ${toggles ? `<div class="toggles">${toggles}</div>` : ''}
        ${rating}
      </div>`;
  }

  /**
   * The card as it will be sent: every number with its own stepper, every toggle as a chip, so a
   * miscounted tap is fixed here instead of by walking back through the match.
   */
  function reviewHtml() {
    const countRow = (phase, pair, suffix, label) => `
      <div class="review__line">
        <span>${label}</span>
        <span class="mini">
          <button type="button" data-count-step="${phase}:${pair.key}${suffix}:-1"
            aria-label="One fewer ${label.toLowerCase()}">&minus;</button>
          <b data-count="${phase}:${pair.key}${suffix}">0</b>
          <button type="button" data-count-step="${phase}:${pair.key}${suffix}:1"
            aria-label="One more ${label.toLowerCase()}">+</button>
        </span>
      </div>`;
    const countRows = (phase) =>
      SCHEMA[phase].pairs
        .map(
          (pair) =>
            countRow(phase, pair, 'Made', `${pair.label} made`) +
            countRow(phase, pair, 'Missed', `${pair.label} missed`),
        )
        .join('');
    const flagChips = (phase) =>
      SCHEMA[phase].toggles
        .map(
          (toggle) => `<button type="button" class="chip" data-toggle="${phase}:${toggle.key}"
            aria-pressed="false">${toggle.label}</button>`,
        )
        .join('');
    const startChips = mapStarts()
      .map(
        (start) => `<button type="button" class="chip" data-start="auton:${start.key}"
          aria-pressed="false">${start.key.toUpperCase()}</button>`,
      )
      .join('');
    const rating = SCHEMA.teleop.rating
      ? `<span class="group-label">${SCHEMA.teleop.rating.label}</span>
         <div class="review__chips review__chips--five">
           ${Array.from({ length: SCHEMA.teleop.rating.max }, (_, index) => index + 1)
             .map(
               (value) => `<button type="button" class="chip"
                 data-rating="teleop:${SCHEMA.teleop.rating.key}:${value}" aria-pressed="false">${value}</button>`,
             )
             .join('')}
         </div>`
      : '';
    const penalties = SCHEMA.teleop.count
      ? `<div class="review__block">
           <span class="group-label">${SCHEMA.teleop.count.label}</span>
           <div class="mini">
             <button type="button" data-count-step="teleop:${SCHEMA.teleop.count.key}:-1"
               aria-label="One fewer penalty">&minus;</button>
             <b data-count-value="teleop:${SCHEMA.teleop.count.key}">0</b>
             <button type="button" data-count-step="teleop:${SCHEMA.teleop.count.key}:1"
               aria-label="One more penalty">+</button>
           </div>
         </div>`
      : '';
    return `<div class="panel" data-panel="review" ${state.step === 'review' ? '' : 'hidden'}>
        <div class="panel__head"><span>Review</span></div>
        <div class="review">
          <div class="review__block">
            <div class="review__head"><span>Start</span>
              <button type="button" data-goto="setup">Map</button></div>
            <div class="review__chips">${startChips}</div>
          </div>
          <div class="review__block">
            <div class="review__head"><span>${SCHEMA.auton.label}</span>
              <button type="button" data-goto="auton">Open</button></div>
            <div class="review__chips">${flagChips('auton')}</div>
            ${countRows('auton')}
          </div>
          <div class="review__block">
            <div class="review__head"><span>${SCHEMA.teleop.label}</span>
              <button type="button" data-goto="teleop">Open</button></div>
            <div class="review__chips">${flagChips('teleop')}</div>
            ${countRows('teleop')}
            ${rating}
          </div>
          ${penalties}
          <div class="review__block notes">
            <span class="group-label">Notes</span>
            <input type="text" data-scout placeholder="Your name (optional)"
              value="${escapeHtml(store.scout ?? '')}">
            <textarea data-notes placeholder="Anything worth remembering: a broken intake, a fast cycle, a climb only…"></textarea>
          </div>
        </div>
      </div>`;
  }

  function bindSheet() {
    for (const button of sheet.querySelectorAll('[data-step]')) {
      button.addEventListener('click', () => setStep(button.dataset.step));
    }
    for (const button of sheet.querySelectorAll('[data-goto]')) {
      button.addEventListener('click', () => {
        setStep(button.dataset.goto);
        sheet.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    for (const button of sheet.querySelectorAll('[data-toggle]')) {
      button.addEventListener('click', () => {
        const [phase, key] = button.dataset.toggle.split(':');
        state[phase][key] = !state[phase][key];
        state.touched[phase] = true;
        state.history[phase].push({ kind: 'toggle', key });
        syncPanel(phase);
      });
    }
    for (const button of sheet.querySelectorAll('[data-start]')) {
      button.addEventListener('click', () => {
        const [phase, key] = button.dataset.start.split(':');
        state[phase].start = state[phase].start === key ? null : key;
        state.touched[phase] = true;
        state.history[phase].push({ kind: 'start' });
        syncPanel(phase);
      });
    }
    for (const button of sheet.querySelectorAll('[data-hit]')) {
      button.addEventListener('click', () => {
        const [phase, pair, result] = button.dataset.hit.split(':');
        const key = `${pair}${result === 'made' ? 'Made' : 'Missed'}`;
        state[phase][key] = Math.min(99, state[phase][key] + 1);
        state.touched[phase] = true;
        state.history[phase].push({ kind: 'count', key });
        syncPanel(phase);
      });
    }
    for (const button of sheet.querySelectorAll('[data-rating]')) {
      button.addEventListener('click', () => {
        const [phase, key, value] = button.dataset.rating.split(':');
        state[phase][key] = state[phase][key] === Number(value) ? 0 : Number(value);
        state.touched[phase] = true;
        state.history[phase].push({ kind: 'rating', key });
        syncPanel(phase);
      });
    }
    for (const button of sheet.querySelectorAll('[data-count-step]')) {
      button.addEventListener('click', () => {
        const [phase, key, step] = button.dataset.countStep.split(':');
        state[phase][key] = Math.max(0, Math.min(99, state[phase][key] + Number(step)));
        state.touched[phase] = true;
        state.history[phase].push({ kind: 'count', key });
        syncPanel(phase);
      });
    }
    for (const button of sheet.querySelectorAll('[data-undo]')) {
      button.addEventListener('click', () => {
        const phase = button.dataset.undo;
        const last = state.history[phase].pop();
        if (last?.kind === 'count') {
          state[phase][last.key] = Math.max(0, state[phase][last.key] - 1);
        } else if (last?.kind === 'rating') {
          state[phase][last.key] = 0;
        } else if (last?.kind === 'toggle') {
          state[phase][last.key] = !state[phase][last.key];
        } else if (last?.kind === 'start') {
          state[phase].start = null;
        }
        syncPanel(phase);
      });
    }
    sheet.querySelector('[data-nav="back"]').addEventListener('click', () => stepShift(-1));
    sheet.querySelector('[data-nav="next"]').addEventListener('click', () => stepShift(1));
    sheet.querySelector('[data-save]').addEventListener('click', save);
  }

  function setStep(key) {
    if (!STEPS.some((step) => step.key === key)) return;
    state.step = key;
    for (const button of sheet.querySelectorAll('[data-step]')) {
      button.setAttribute('aria-selected', String(button.dataset.step === key));
    }
    for (const panel of sheet.querySelectorAll('[data-panel]')) {
      panel.hidden = panel.dataset.panel !== key;
    }
    syncAll();
  }

  function stepShift(delta) {
    const index = STEPS.findIndex((step) => step.key === state.step);
    const next = STEPS[index + delta];
    if (!next) return;
    setStep(next.key);
    sheet.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** Everything that is not one phase's own controls: the dots on the steps and the nav buttons. */
  function syncAll() {
    const index = STEPS.findIndex((step) => step.key === state.step);
    const back = sheet.querySelector('[data-nav="back"]');
    const next = sheet.querySelector('[data-nav="next"]');
    const submit = sheet.querySelector('[data-save]');
    const last = index === STEPS.length - 1;
    back.disabled = index <= 0;
    next.hidden = last;
    submit.hidden = !last;
    if (!last) next.textContent = `${STEPS[index + 1].label} \u2192`;
    syncPanel('auton');
    syncPanel('teleop');
    syncDots();
  }

  /** Which steps have something worth looking at, for the dot on each step button. */
  function recorded() {
    const scored = (phase) =>
      SCHEMA[phase].pairs.some((pair) => state[phase][`${pair.key}Made`] || state[phase][`${pair.key}Missed`]) ||
      SCHEMA[phase].toggles.some((toggle) => state[phase][toggle.key]) ||
      Boolean(SCHEMA[phase].rating && state[phase][SCHEMA[phase].rating.key]);
    const auton = scored('auton');
    const teleop = scored('teleop');
    return { setup: Boolean(state.auton.start), auton, teleop, review: auton || teleop };
  }

  /** A dot on a step that has something in it, so a scout can see what is still empty. */
  function syncDots() {
    const filled = recorded();
    for (const button of sheet.querySelectorAll('[data-step]')) {
      button.dataset.filled = String(Boolean(filled[button.dataset.step]));
    }
  }

  /** Pushes the state back into one phase: counts, pressed states, the undo button. */
  function syncPanel(phase) {
    const spec = SCHEMA[phase];
    for (const toggle of spec.toggles) {
      // The big toggle and its chip on the review card both follow the one value.
      for (const button of sheet.querySelectorAll(`[data-toggle="${phase}:${toggle.key}"]`)) {
        button.setAttribute('aria-pressed', String(Boolean(state[phase][toggle.key])));
      }
    }
    for (const pair of spec.pairs) {
      for (const suffix of ['Made', 'Missed']) {
        for (const cell of sheet.querySelectorAll(`[data-count="${phase}:${pair.key}${suffix}"]`)) {
          cell.textContent = String(state[phase][`${pair.key}${suffix}`] ?? 0);
        }
      }
    }
    if (spec.start) {
      for (const start of SCHEMA.starts) {
        for (const button of sheet.querySelectorAll(`[data-start="${phase}:${start.key}"]`)) {
          button.setAttribute('aria-pressed', String(state[phase].start === start.key));
        }
      }
      // The head keeps the choice visible while the map is collapsed.
      const chosen = SCHEMA.starts.find((start) => start.key === state[phase].start);
      const value = sheet.querySelector(`[data-start-value="${phase}"]`);
      if (value) value.textContent = chosen ? chosen.label : '—';
    }
    if (spec.rating) {
      for (const button of sheet.querySelectorAll(`[data-rating^="${phase}:${spec.rating.key}:"]`)) {
        const value = Number(button.dataset.rating.split(':')[2]);
        button.setAttribute('aria-pressed', String(state[phase][spec.rating.key] === value));
      }
    }
    if (spec.count) {
      for (const cell of sheet.querySelectorAll(`[data-count-value="${phase}:${spec.count.key}"]`)) {
        cell.textContent = String(state[phase][spec.count.key] ?? 0);
      }
    }
    const undo = sheet.querySelector(`[data-undo="${phase}"]`);
    if (undo) undo.disabled = state.history[phase].length === 0;
    syncDots();
  }

  // ---------- saving ----------
  async function save() {
    if (state.busy || !state.team || !state.match || !state.event) return;
    const status = sheet.querySelector('[data-status]');
    const saveButton = sheet.querySelector('[data-save]');
    const scout = sheet.querySelector('[data-scout]').value.trim();
    const notes = sheet.querySelector('[data-notes]').value.trim();
    store.scout = scout;
    remember();

    if (!state.touched.auton && !state.touched.teleop && !state.teleop.fouls && notes === '') {
      status.className = 'status status--bad';
      status.textContent = 'Nothing recorded yet — open Auton or Teleop and tap Make or Miss at least once.';
      return;
    }

    const payload = {
      event: state.event,
      season: SEASON,
      match: state.match,
      level: state.level,
      team: state.team,
      alliance: state.alliance,
      phases: { auton: state.touched.auton, teleop: state.touched.teleop },
      auton: state.auton,
      teleop: state.teleop,
      notes,
      scout,
    };

    state.busy = true;
    saveButton.disabled = true;
    status.className = 'status';
    status.textContent = 'Saving…';
    try {
      const response = await fetch('index.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || `The save failed (${response.status}).`);
      const saved = result.report;
      state.scouted.add(`${saved.match}:${saved.team}`);
      const counts = Number(savedCount.textContent.split(' ')[0] || 0) + 1;
      savedCount.textContent = `${counts} saved`;
      drawRobots();
      // The form is about to be redrawn for the next robot, so the confirmation goes in the banner.
      say(`Saved ${matchLabel()} · ${saved.team}.`, 'ok');
      advance();
    } catch (error) {
      status.className = 'status status--bad';
      status.textContent = error.message;
    } finally {
      state.busy = false;
      saveButton.disabled = false;
    }
  }

  /** Moves on to the next robot in the match that has no report yet. */
  function advance() {
    const match = state.matches.find((entry) => entry.matchNum === state.match);
    const next = (match?.teams ?? []).find(
      (entry) => entry.teamNumber && !state.scouted.has(`${state.match}:${entry.teamNumber}`),
    );
    if (next) {
      selectRobot(next);
    } else {
      sheet.hidden = true;
      state.team = null;
      syncPicks();
      say(`${matchLabel()} is fully scouted. Pick the next match.`);
    }
  }

  // ---------- wiring ----------
  matchSelect.addEventListener('change', () => {
    if (matchSelect.value) selectMatch(Number(matchSelect.value));
  });
  matchPrev.addEventListener('click', () => stepMatch(-1));
  matchNext.addEventListener('click', () => stepMatch(1));
  crumbPrev.addEventListener('click', () => stepMatch(-1));
  crumbNext.addEventListener('click', () => stepMatch(1));
  crumbOpen.addEventListener('click', () => {
    state.picking = true;
    syncPicks();
    pickers.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  (async () => {
    try {
      const response = await fetch(`../shared-assets.json?v=${Date.now()}`);
      if (response.ok) {
        const payload = await response.json();
        state.assets = payload.teams || {};
      }
    } catch {
      /* no library, no photos — the numbers still work */
    }
    await loadEvents();
  })();
})();
</script>
</body>
</html>
