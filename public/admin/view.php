<?php
// Presentation for admin/index.php, which does the work and sets every variable used here. Guarded
// so a direct hit on this file cannot render a half-empty page.
if (!function_exists('ftc_teams')) {
    http_response_code(404);
    exit;
}

$logoPath = is_string($editEntry['logo'] ?? null) ? $editEntry['logo'] : null;
$seasonRobot = is_string($editEntry['robots'][(string) $editSeason] ?? null)
    ? $editEntry['robots'][(string) $editSeason]
    : null;
$allSeasonRobot = is_string($editEntry['robot'] ?? null) ? $editEntry['robot'] : null;
$robotPath = $seasonRobot ?? $allSeasonRobot;
$imageUrl = static fn (string $path): string => str_starts_with($path, 'media/') ? '../' . $path : $path;
// Downloads land as `<team>-logo.png` / `<team>-robot-2026.png` rather than the hashed file on disk.
$downloadName = static function (string $path, string $team, string $kind, ?int $season): string {
    $extension = strtolower((string) pathinfo($path, PATHINFO_EXTENSION)) ?: 'png';
    $suffix = $kind === 'logo' || $season === null ? $kind : $kind . '-' . $season;
    return $team . '-' . $suffix . '.' . $extension;
};
$editorUrl = static fn (string $team, ?int $season = null): string =>
    '?team=' . rawurlencode($team) . ($season === null ? '' : '&season=' . $season);
$seasonChoicesForEditor = $seasonChoices;
if (!in_array($editSeason, $seasonChoicesForEditor, true)) {
    $seasonChoicesForEditor[] = $editSeason;
    rsort($seasonChoicesForEditor);
}
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>FTCDash — shared asset library</title>
<link rel="icon" type="image/png" sizes="64x64" href="../favicon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet"
      href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap">
<style>
  /* Same palette, spacing and components as the app's own admin page, copied rather than shared:
     this file has to stand alone on a host that serves no JavaScript bundle. */
  :root { color-scheme: dark;
    --bg:#101212; --bg-panel:#191e1b; --bg-raised:#1d2420; --bg-raised-2:#26302a;
    --line:#303934; --line-strong:#48544c; --text:#edf2ed; --text-dim:#9ba89e; --text-faint:#718078;
    --accent:#ff6200; --accent-strong:#ff8d47; --accent-soft:rgba(255,98,0,.14);
    --accent-line:rgba(255,98,0,.45); --red-soft:rgba(223,95,107,.14); --warn:#ffc861;
    --radius:12px; --radius-sm:5px;
    --font:'Inter','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;
    --display:'Barlow Condensed','Inter','Segoe UI',sans-serif;
    --mono:'Cascadia Mono','SF Mono',Consolas,monospace;
    --wash:radial-gradient(130% 120% at 8% -20%, rgba(51,65,56,.9), rgba(28,36,31,0) 72%);
    --tracking:.16em; }
  * { box-sizing:border-box; }
  html, body { margin:0; height:100%; }
  body { background:var(--bg); color:var(--text); font-family:var(--font); font-size:14px;
    line-height:1.5; -webkit-font-smoothing:antialiased; }
  button, input, select { font:inherit; color:inherit; }
  a { color:inherit; }

  /* ---------- header ---------- */
  .topbar { display:flex; align-items:center; gap:18px; padding:12px 22px;
    border-bottom:1px solid var(--line); background:rgba(16,18,18,.86);
    backdrop-filter:blur(10px); position:sticky; top:0; z-index:5; }
  .brand { display:inline-flex; align-items:center; gap:10px; text-decoration:none; }
  .brand__badge { display:inline-flex; align-items:center; justify-content:center; width:24px;
    height:27px; border-radius:2px; background:var(--accent); color:var(--bg);
    font-family:var(--display); font-size:20px; font-weight:600; line-height:1;
    transform:skew(-8deg); }
  .brand__mark { font-family:var(--display); font-size:21px; font-weight:600;
    letter-spacing:.06em; text-transform:uppercase; }
  .topbar__where { margin:0; font-size:10px; font-weight:700; letter-spacing:var(--tracking);
    text-transform:uppercase; color:var(--text-faint); }
  .topbar__actions { margin-left:auto; display:flex; gap:8px; align-items:center; }

  /* ---------- page ---------- */
  .config { padding:22px 22px 56px; }
  .config__inner { max-width:1040px; margin:0 auto; }
  .config__head { display:flex; align-items:flex-start; justify-content:space-between; gap:20px;
    flex-wrap:wrap; margin-bottom:18px; }
  .detail__kicker { margin:0; font-size:10px; font-weight:600; letter-spacing:var(--tracking);
    text-transform:uppercase; color:var(--text-faint); }
  .config__head h1, .admin__title { margin:0 0 6px; font-family:var(--display); font-size:26px;
    font-weight:600; letter-spacing:.02em; text-transform:uppercase; }
  .config__intro { margin:6px 0 0; max-width:68ch; font-size:12px; line-height:1.6;
    color:var(--text-dim); }
  .config__panel { border:1px solid var(--line); border-radius:var(--radius);
    background:var(--wash), var(--bg-panel); padding:16px 18px 18px; margin-bottom:18px; }
  .config__panel h2 { margin:0 0 4px; font-size:12px; font-weight:700; letter-spacing:.1em;
    text-transform:uppercase; color:var(--text-dim); }
  .config__hint { margin:0 0 14px; font-size:12px; color:var(--text-faint); }
  .config__hint:last-child { margin-bottom:0; }
  .config__hint strong { color:var(--text); font-variant-numeric:tabular-nums; }
  .config__note { margin:12px 0 0; font-size:12px; color:var(--accent-strong); }
  .config__error { margin:12px 0 0; font-size:12px; color:#ff9aa3; }
  .config__warn { margin:0 0 12px; font-size:12px; color:var(--warn); }
  .config__assets { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr));
    gap:14px; margin-top:16px; }
  .config__library { display:grid; grid-template-columns:repeat(auto-fill,minmax(190px,1fr));
    gap:12px; }
  .empty { margin:4px 2px; font-size:12px; line-height:1.6; color:var(--text-faint); }
  code { padding:1px 5px; border-radius:4px; background:var(--bg-raised-2); font-family:var(--mono);
    font-size:11px; color:var(--text-dim); }

  /* ---------- controls ---------- */
  .button { display:inline-flex; align-items:center; justify-content:center; height:34px;
    padding:0 14px; border-radius:var(--radius-sm); border:1px solid #b25b28;
    background:var(--accent); color:var(--bg); font-weight:700; font-size:13px; cursor:pointer;
    text-decoration:none; transition:background 120ms ease, border-color 120ms ease, color 120ms ease; }
  .button:hover { background:var(--accent-strong); border-color:var(--accent); }
  .button--ghost { border-color:var(--line-strong); background:var(--bg-raised);
    color:var(--text-dim); }
  .button--ghost:hover { background:var(--bg-raised-2); color:var(--text); }
  .button--danger { border-color:rgba(223,95,107,.5); background:var(--red-soft); color:#ffb6bd; }
  .button--danger:hover { background:rgba(223,95,107,.26); }
  .button--small { height:28px; padding:0 10px; font-size:12px; }
  .field__label { display:block; margin-bottom:4px; font-size:9px; font-weight:700;
    letter-spacing:var(--tracking); text-transform:uppercase; color:var(--text-faint); }
  .field__control { width:100%; height:34px; padding:0 10px; border-radius:var(--radius-sm);
    border:1px solid var(--line-strong); background:var(--bg-raised); color:var(--text);
    outline:none; transition:border-color 120ms ease, box-shadow 120ms ease; }
  .field__control:focus-visible { border-color:var(--accent); box-shadow:0 0 0 3px var(--accent-soft); }
  .chip { padding:1px 6px; border-radius:4px; font-size:9px; font-weight:800; letter-spacing:.12em; }
  .chip--team { background:var(--accent); color:var(--bg); border:1px solid var(--accent); }
  .teamsearch__status { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:10px 0 0;
    font-size:12px; color:var(--text-dim); }
  .teamsearch__status strong { color:var(--accent); }

  /* ---------- team search ---------- */
  .search { position:relative; max-width:420px; }
  .search__row { display:flex; gap:8px; }
  .search__row .field__control { flex:1 1 auto; min-width:0; }
  .search__go { flex:0 0 auto; display:inline-flex; align-items:center; justify-content:center;
    width:38px; height:34px; padding:0; border-radius:var(--radius-sm); border:1px solid var(--line-strong);
    background:var(--bg-raised); color:var(--text-dim); cursor:pointer;
    transition:background 120ms ease, border-color 120ms ease, color 120ms ease; }
  .search__go:hover { background:var(--bg-raised-2); border-color:var(--accent); color:var(--text); }
  .search__go:focus-visible { border-color:var(--accent); box-shadow:0 0 0 3px var(--accent-soft); }
  /* A thumb needs a bigger target than a mouse does. */
  @media (pointer:coarse) {
    .search__row .field__control { height:42px; }
    .search__go { width:46px; height:42px; }
  }
  .suggest { position:absolute; z-index:8; top:calc(100% + 4px); left:0; right:0; margin:0;
    padding:4px; list-style:none; border-radius:8px; border:1px solid var(--line-strong);
    background:var(--bg-panel); box-shadow:0 16px 34px rgba(0,0,0,.6); max-height:250px;
    overflow-y:auto; }
  .suggest li { margin:0; }
  .suggest button { display:flex; gap:8px; align-items:baseline; width:100%; height:auto;
    padding:6px 8px; border:none; border-radius:4px; background:none; color:var(--text);
    font-weight:400; text-align:left; cursor:pointer; }
  .suggest button:hover, .suggest button[aria-selected=true] { background:var(--bg-raised); }
  .suggest .num { font-family:var(--mono); font-weight:700; font-size:12px; color:var(--accent-strong); }
  .suggest .who { display:flex; flex-direction:column; min-width:0; }
  .suggest .who small { color:var(--text-faint); font-size:10px; }
  .resolved { margin:6px 0 0; min-height:16px; font-size:12px; color:var(--text-dim); }

  /* ---------- one image kind ---------- */
  .asset { display:flex; flex-direction:column; gap:10px; padding:12px; border:1px solid var(--line);
    border-radius:12px; background:var(--wash), var(--bg-raised); }
  .asset__label { font-size:10px; font-weight:700; letter-spacing:.12em; text-transform:uppercase;
    color:var(--text-faint); }
  .asset__season { display:flex; align-items:center; gap:8px; }
  .asset__season label { font-size:10px; font-weight:700; letter-spacing:.12em;
    text-transform:uppercase; color:var(--text-faint); }
  .asset__season select { flex:1; height:30px; padding:0 8px; border-radius:var(--radius-sm);
    border:1px solid var(--line-strong); background:var(--bg-panel); color:var(--text); outline:none; }
  .asset__season select:focus-visible { border-color:var(--accent);
    box-shadow:0 0 0 3px var(--accent-soft); }
  .asset__preview { display:flex; align-items:center; justify-content:center; height:132px;
    border-radius:9px; border:1px dashed var(--line-strong); background:rgba(0,0,0,.18);
    overflow:hidden; transition:border-color 120ms ease, background 120ms ease; }
  .asset.drop-target .asset__preview { border-color:var(--accent); background:rgba(255,98,0,.09); }
  .asset__image { max-width:100%; max-height:100%; object-fit:contain; }
  .asset__empty { padding:0 12px; font-size:12px; color:var(--text-faint); text-align:center; }
  .asset__actions { display:flex; gap:8px; flex-wrap:wrap; }
  .asset__form { margin:0; }
  .asset__input { display:none; }
  .asset__note { margin:0; font-size:11px; color:var(--warn); }
  /* The camera button only means something where there is a camera to open. */
  .asset__camera { display:none; }
  @media (pointer:coarse) { .asset__camera { display:block; } }

  /* ---------- cropping a photo ---------- */
  .crop { position:fixed; inset:0; z-index:130; display:grid; place-items:center; padding:16px;
    overflow:auto; background:rgba(4,7,5,.74); }
  .crop[hidden] { display:none; }
  .crop__panel { width:min(430px,100%); display:grid; gap:12px; padding:14px; border-radius:14px;
    border:1px solid var(--line-strong); background:var(--bg-raised); box-shadow:0 24px 60px #0007; }
  .crop__head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
  .crop__title { margin:2px 0 0; font-family:var(--display); font-size:18px; font-weight:600;
    letter-spacing:.02em; text-transform:uppercase; }
  /* Drag a window over the photo to choose what uploads. Free shape: a robot is rarely 3:2, and the
     dashboard draws these with object-fit, so any rectangle is fine. */
  .crop__stage { position:relative; display:flex; justify-content:center; overflow:hidden;
    border-radius:10px; border:1px solid var(--line-strong); background:#050706;
    touch-action:none; cursor:crosshair; }
  .crop__frame { position:relative; flex:0 0 auto; line-height:0; }
  .crop__image { position:absolute; inset:0; display:block; width:100%; height:100%;
    user-select:none; -webkit-user-drag:none; }
  .crop__image[hidden] { display:none; }
  .crop__window { position:absolute; border:1px solid var(--accent); cursor:move;
    touch-action:none; }
  .crop__window[hidden] { display:none; }
  /* Everything outside the window is dimmed by a shadow the stage clips. */
  .crop__window::before { content:''; position:absolute; inset:0;
    box-shadow:0 0 0 9999px rgba(4,7,5,.6); }
  .crop__grip { position:absolute; width:14px; height:14px; margin:-7px 0 0 -7px; border-radius:3px;
    border:1px solid #0b0d0c; background:var(--accent); touch-action:none; }
  .crop__grip--nw { left:0; top:0; cursor:nwse-resize; }
  .crop__grip--ne { left:100%; top:0; cursor:nesw-resize; }
  .crop__grip--sw { left:0; top:100%; cursor:nesw-resize; }
  .crop__grip--se { left:100%; top:100%; cursor:nwse-resize; }
  .crop__grid { position:absolute; inset:0; pointer-events:none; opacity:.85;
    background-image:
      linear-gradient(to right, transparent 33.3%, rgba(255,255,255,.16) 33.3%,
        rgba(255,255,255,.16) calc(33.3% + 1px), transparent calc(33.3% + 1px),
        transparent 66.6%, rgba(255,255,255,.16) 66.6%, rgba(255,255,255,.16) calc(66.6% + 1px),
        transparent calc(66.6% + 1px)),
      linear-gradient(to bottom, transparent 33.3%, rgba(255,255,255,.16) 33.3%,
        rgba(255,255,255,.16) calc(33.3% + 1px), transparent calc(33.3% + 1px),
        transparent 66.6%, rgba(255,255,255,.16) 66.6%, rgba(255,255,255,.16) calc(66.6% + 1px),
        transparent calc(66.6% + 1px)); }
  /* Cut out: a checkerboard behind the preview, so transparent really looks transparent. */
  .crop__stage--cut { background:repeating-conic-gradient(#20261f 0% 25%, #151a14 0% 50%) 0 0/16px 16px; }
  .crop__cut { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .crop__cut > span:first-child { font-size:10px; font-weight:700; letter-spacing:.1em;
    text-transform:uppercase; color:var(--text-faint); }
  .crop__seg { display:inline-flex; gap:6px; }
  .crop__seg button[aria-pressed="true"] { border-color:var(--accent-line);
    background:var(--accent-soft); color:var(--text); }
  .crop__seg button:disabled { opacity:.45; cursor:default; }
  /* Touch-up brushes: the cut-out is a canvas, so a stroke erases it or paints the photo back. */
  .crop__brush { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .crop__brush > span:first-child { font-size:10px; font-weight:700; letter-spacing:.1em;
    text-transform:uppercase; color:var(--text-faint); }
  .crop__size { display:flex; align-items:center; gap:8px; margin-left:auto;
    font-size:10px; font-weight:700; letter-spacing:.1em; text-transform:uppercase;
    color:var(--text-faint); }
  .crop__size input { width:96px; accent-color:var(--accent); }
  .crop__size input:disabled { opacity:.45; }
  /* The brush's footprint, so its size is visible before the first stroke. */
  .crop__brush-ring { position:absolute; border-radius:50%; pointer-events:none;
    transform:translate(-50%,-50%); border:1px solid #fff;
    box-shadow:0 0 0 1px rgba(0,0,0,.5), inset 0 0 0 1px rgba(0,0,0,.5); }
  .crop__brush-ring[hidden] { display:none; }
  .crop__model { display:flex; align-items:center; gap:6px; margin-left:auto;
    font-size:10px; font-weight:700; letter-spacing:.1em; text-transform:uppercase;
    color:var(--text-faint); }
  .crop__model select { height:28px; padding:0 6px; border-radius:var(--radius-sm);
    border:1px solid var(--line-strong); background:var(--bg-panel); color:var(--text);
    font-size:11px; letter-spacing:normal; text-transform:none; outline:none; }
  .crop__model select:focus-visible { border-color:var(--accent);
    box-shadow:0 0 0 3px var(--accent-soft); }
  .crop__status { margin:0; min-height:1.2em; font-size:11px; line-height:1.4;
    color:var(--text-faint); }
  .crop__status:empty { display:none; }
  .crop__hint { margin:0; font-size:11px; line-height:1.5; color:var(--text-faint); }
  .crop__actions { display:flex; justify-content:flex-end; gap:8px; }

  /* ---------- library ---------- */
  .library-card { display:flex; gap:10px; align-items:center; padding:10px;
    border:1px solid var(--line); border-radius:12px; background:var(--wash), var(--bg-raised);
    text-decoration:none; }
  .library-card:hover { border-color:var(--accent-line); }
  .library-card--on { border-color:var(--accent); }
  .library-card__logo { width:44px; height:44px; border-radius:8px; object-fit:contain;
    background:rgba(255,255,255,.06); flex:none; }
  .library-card__logo--none { display:flex; align-items:center; justify-content:center;
    font-family:var(--mono); font-size:12px; color:var(--text-faint); }
  .library-card__body { min-width:0; flex:1; }
  .library-card__number { display:block; font-family:var(--mono); font-weight:700;
    font-variant-numeric:tabular-nums; }
  .library-card__tags { display:flex; gap:6px; margin-top:4px; font-size:10px; color:var(--text-faint); }

  /* Pinned livestreams: one row per event day, with the link and the offset it was measured at. */
  .streams { margin:14px 0 0; padding:0; list-style:none; display:grid; gap:8px; }
  .streams__row { display:flex; align-items:center; gap:10px; flex-wrap:wrap;
    padding:8px 10px; border:1px solid var(--line); border-radius:var(--radius-sm);
    background:var(--bg-raised); }
  .streams__event { font-family:var(--mono); font-size:12px; font-weight:700; }
  .streams__day { font-family:var(--mono); font-size:11px; color:var(--text-dim); }
  .streams__link { flex:1 1 200px; min-width:0; overflow:hidden; text-overflow:ellipsis;
    white-space:nowrap; font-size:12px; color:var(--text-dim); }
  .streams__offset { font-family:var(--mono); font-size:11px; color:var(--accent-strong); }
  .streams__row form { margin:0; }

  @media (max-width:720px) {
    .config { padding:16px 14px 40px; }
    .topbar { padding:10px 14px; gap:12px; }
    .topbar__where { display:none; }
    .config__head h1 { font-size:22px; }
    .search { max-width:none; }
  }
</style>
</head>
<body>
<header class="topbar">
  <a class="brand" href="../">
    <span class="brand__badge">F</span>
    <span class="brand__mark">FTCDash</span>
  </a>
  <p class="topbar__where">Shared asset library</p>
  <div class="topbar__actions">
    <a class="button button--small button--ghost" href="../">← Dashboard</a>
    <?php if ($loggedIn): ?>
      <form method="post" style="margin:0">
        <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
        <input type="hidden" name="action" value="logout">
        <button class="button button--small button--ghost" type="submit">Sign out</button>
      </form>
    <?php endif; ?>
  </div>
</header>

<main class="config">
  <div class="config__inner">
    <div data-notice="flash">
      <?php if ($notice !== null): ?>
        <p class="<?= $notice['tone'] === 'error' ? 'config__error' : 'config__note' ?>">
          <?= h($notice['message']) ?>
        </p>
      <?php endif; ?>
    </div>

    <?php if ($config === null): ?>
      <section class="config__panel" style="max-width:460px;margin:32px auto 0">
        <h1 class="admin__title">Choose a password</h1>
        <p class="config__hint">
          This page stores logos and robot photos on the server, and has no account system beyond
          this password. Pick something long and unique — you can change it later by deleting
          <code>admin/data/config.php</code>, which reopens this screen.
        </p>
        <form method="post" class="config__assets">
          <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
          <input type="hidden" name="action" value="setup">
          <div>
            <label class="field__label" for="setup-password">Password</label>
            <input class="field__control" id="setup-password" type="password" name="password"
                   required minlength="10" autocomplete="new-password" autofocus>
          </div>
          <div>
            <label class="field__label" for="setup-confirm">Repeat password</label>
            <input class="field__control" id="setup-confirm" type="password" name="confirm"
                   required minlength="10" autocomplete="new-password">
          </div>
          <div class="asset__actions" style="grid-column:1/-1">
            <button class="button" type="submit">Save password</button>
          </div>
        </form>
      </section>
    <?php elseif (!$loggedIn): ?>
      <section class="config__panel" style="max-width:460px;margin:32px auto 0">
        <h1 class="admin__title">Sign in</h1>
        <p class="config__hint">The password you chose on first run. Five wrong tries pause sign-in for 30 seconds.</p>
        <form method="post">
          <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
          <input type="hidden" name="action" value="login">
          <label class="field__label" for="login-password">Password</label>
          <input class="field__control" id="login-password" type="password" name="password"
                 required autocomplete="current-password" autofocus>
          <div class="asset__actions" style="margin-top:14px">
            <button class="button" type="submit">Sign in</button>
          </div>
        </form>
      </section>
    <?php else: ?>
      <header class="config__head">
        <div>
          <p class="detail__kicker">Admin</p>
          <h1>Shared asset library</h1>
          <p class="config__intro">
            These logos and robot photos ship with the site, so every visitor sees them without
            uploading anything; anything a visitor adds in their own browser takes precedence.
            Here the images are real files in <code>media/</code> and
            <code>shared-assets.json</code> is updated in place, so there is nothing to download or
            redeploy.
          </p>
        </div>
      </header>

      <div data-notice="deploy">
        <?php if ($restored > 0): ?>
          <p class="config__note">
            Restored <?= $restored === 1 ? '1 image' : $restored . ' images' ?> that a deploy had
            replaced — <code><?= h(FTC_MANIFEST) ?></code> lists them again.
          </p>
        <?php endif; ?>
        <?php if ($restoreProblem !== null): ?>
          <p class="config__error">
            Could not republish <?= h(FTC_MANIFEST) ?>: <?= h($restoreProblem) ?>
          </p>
        <?php endif; ?>
        <?php if ($streamRestored > 0): ?>
          <p class="config__note">
            Restored <?= $streamRestored === 1 ? '1 pinned stream' : $streamRestored . ' pinned streams' ?>
            that a deploy had replaced — <code><?= h(FTC_STREAMS) ?></code> lists them again.
          </p>
        <?php endif; ?>
        <?php if ($streamRestoreProblem !== null): ?>
          <p class="config__error">
            Could not republish <?= h(FTC_STREAMS) ?>: <?= h($streamRestoreProblem) ?>
          </p>
        <?php endif; ?>
      </div>

      <section class="config__panel" data-panel="library">
        <h2>Library</h2>
        <p class="config__hint">
          <strong><?= count($teams) ?></strong> teams · <strong><?= $imageCount ?></strong> images ·
          <strong><?= h(ftc_format_bytes($imageBytes)) ?></strong> on disk · manifest
          <a href="<?= h($manifestUrl) ?>"><code><?= h(FTC_MANIFEST) ?></code></a>
        </p>
        <?php if ($problems !== []): ?>
          <p class="config__warn">
            Not writable: <?= h(implode(', ', $problems)) ?>. Set those folders to 755 (or 775) in
            cPanel → File Manager → Permissions, then reload.
          </p>
        <?php endif; ?>
        <?php if (!$hasGd): ?>
          <p class="config__warn">
            The GD extension is off, so uploads cannot be processed. Enable it in cPanel → Select PHP
            Version → Extensions.
          </p>
        <?php endif; ?>
        <?php if ($unlisted !== [] && $restorable !== []): ?>
          <p class="config__hint">
            <code>media/</code> holds <?= count($restorable) ?>
            image<?= count($restorable) === 1 ? '' : 's' ?> the manifest does not list — usually what a
            deploy that replaced <code><?= h(FTC_MANIFEST) ?></code> leaves behind. Restoring re-adds
            them and leaves every slot that is already filled alone.
          </p>
          <form method="post" data-inplace>
            <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
            <input type="hidden" name="action" value="rebuild">
            <button class="button button--small" type="submit">
              Restore <?= count($restorable) === 1 ? 'image' : count($restorable) . ' images' ?>
            </button>
          </form>
        <?php endif; ?>
        <?php if ($duplicates > 0): ?>
          <p class="config__hint<?= $restorable === [] ? '' : ' config__warn' ?>">
            Already filled: <?= $duplicates ?> file<?= $duplicates === 1 ? '' : 's' ?> in
            <code>media/</code> that a restore will not touch — delete
            <?= $duplicates === 1 ? 'it' : 'them' ?> in cPanel if
            <?= $duplicates === 1 ? 'it is' : 'they are' ?> dead.
          </p>
        <?php endif; ?>
        <?php if ($imageCount > 0): ?>
          <p class="config__hint">
            <a class="button button--small button--ghost" href="?download=all">
              Download all <?= $imageCount ?> image<?= $imageCount === 1 ? '' : 's' ?> (.zip)
            </a>
          </p>
        <?php endif; ?>
      </section>

      <section class="config__panel" data-panel="streams">
        <h2>Event livestreams</h2>
        <p class="config__hint">
          Pin each day's broadcast to an event, and every visitor's match card jumps straight to the
          match in it. One offset covers a day — a two-day event is two broadcasts, so it takes a
          link and an offset for each day. The offset is where the match you name begins in the
          video; the rest of that day is placed from it.
        </p>

        <form method="post" class="config__assets">
          <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
          <input type="hidden" name="action" value="stream-event">
          <div>
            <label class="field__label" for="stream-season">Season</label>
            <select class="field__control" id="stream-season" name="season">
              <?php foreach ($seasonChoices as $choice): ?>
                <option value="<?= h((string) $choice) ?>"
                  <?= $streamLookup !== null && (int) $streamLookup['season'] === (int) $choice ? 'selected' : '' ?>>
                  <?= h(ftc_season_label((int) $choice)) ?>
                </option>
              <?php endforeach; ?>
            </select>
          </div>
          <div>
            <label class="field__label" for="stream-code">Event code</label>
            <input class="field__control" id="stream-code" type="text" name="code" autocomplete="off"
                   spellcheck="false" placeholder="USMISOQ"
                   value="<?= h($streamLookup['code'] ?? '') ?>">
          </div>
          <div class="asset__actions" style="grid-column:1/-1">
            <button class="button button--small" type="submit">Load matches</button>
          </div>
        </form>

        <?php if ($streamLookup !== null): ?>
          <form method="post" class="config__assets" style="margin-top:14px">
            <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
            <input type="hidden" name="action" value="stream-save">
            <div style="grid-column:1/-1">
              <label class="field__label" for="stream-match">
                Match the offset is measured from — <?= h($streamLookup['name']) ?>
              </label>
              <select class="field__control" id="stream-match" name="match">
                <?php foreach ($streamLookup['matches'] as $match): ?>
                  <option value="<?= h((string) $match['id']) ?>">
                    <?= h($match['label'] . ' · ' . $match['when'] . ' · ' . $match['day']) ?>
                  </option>
                <?php endforeach; ?>
              </select>
            </div>
            <div>
              <label class="field__label" for="stream-url">Stream link</label>
              <input class="field__control" id="stream-url" type="url" name="url" autocomplete="off"
                     spellcheck="false" placeholder="https://www.youtube.com/watch?v=…" required>
            </div>
            <div>
              <label class="field__label" for="stream-offset">That match starts at</label>
              <input class="field__control" id="stream-offset" type="text" name="offset"
                     autocomplete="off" placeholder="1:55:15" required>
            </div>
            <div class="asset__actions" style="grid-column:1/-1">
              <button class="button button--small" type="submit">Pin stream</button>
            </div>
          </form>
        <?php endif; ?>

        <?php if ($streams === []): ?>
          <p class="empty" style="margin-top:14px">
            No livestreams pinned yet. Load an event above, pick the match the offset was measured
            from, and paste the broadcast's link.
          </p>
        <?php else: ?>
          <ul class="streams">
            <?php foreach ($streams as $key => $pins): ?>
              <?php foreach ($pins as $pin): ?>
                <li class="streams__row">
                  <span class="streams__event"><?= h((string) $key) ?></span>
                  <span class="streams__day"><?= h((string) $pin['day']) ?></span>
                  <a class="streams__link" href="<?= h((string) $pin['url']) ?>" target="_blank"
                     rel="noreferrer noopener"><?= h((string) $pin['url']) ?></a>
                  <span class="streams__offset">
                    <?= h(ftc_clock_text((int) $pin['offsetSeconds'])) ?>
                  </span>
                  <form method="post">
                    <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
                    <input type="hidden" name="action" value="stream-delete">
                    <input type="hidden" name="event" value="<?= h((string) $key) ?>">
                    <input type="hidden" name="day" value="<?= h((string) $pin['day']) ?>">
                    <button class="button button--small button--danger" type="submit">Remove</button>
                  </form>
                </li>
              <?php endforeach; ?>
            <?php endforeach; ?>
          </ul>
          <p class="config__hint" style="margin-top:12px">
            Published as <a href="../<?= h(FTC_STREAMS) ?>"><code><?= h(FTC_STREAMS) ?></code></a> —
            the file the dashboard reads.
          </p>
        <?php endif; ?>
      </section>

      <section class="config__panel">
        <h2>Team</h2>
        <p class="config__hint">
          Search a team by number or name, then upload, replace or remove its images. Everything is
          re-encoded and scaled on the server — logos to fit 128 px, robot photos to fit 1024 px.
        </p>

        <div class="search" data-search-season="<?= $editSeason ?>">
          <label class="field__label" for="team-input">Team — number or name</label>
          <div class="search__row">
            <input class="field__control" type="text" id="team-input" autocomplete="off"
                   spellcheck="false" placeholder="10136, or start typing Frost Robo…"
                   value="<?= h((string) $editTeam) ?>">
            <button type="button" class="search__go" id="team-go" title="Look up this team"
                    aria-label="Look up this team">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                <path fill="currentColor"
                      d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5Zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14Z"/>
              </svg>
            </button>
          </div>
          <ul class="suggest" id="suggest" hidden></ul>
          <p class="resolved" id="resolved" aria-live="polite"></p>
        </div>

        <?php if ($editTeam === null): ?>
          <p class="empty" style="margin-top:14px">
            Pick a team to see and edit its images. Nothing in the library yet? Search any team and
            upload a logo or robot photo.
          </p>
        <?php else: ?>
        <div data-editor data-team="<?= h($editTeam) ?>">
          <p class="teamsearch__status">
            <span class="chip chip--team"><?= h($editTeam) ?></span>
            <strong data-team-name>Team <?= h($editTeam) ?></strong>
            <span data-team-school></span>
          </p>

          <div class="config__assets">
            <div class="asset" data-drop="logo">
              <span class="asset__label">Team logo</span>
              <div class="asset__preview">
                <?php if ($logoPath !== null): ?>
                  <img class="asset__image" src="<?= h($imageUrl($logoPath)) ?>" alt="Team <?= h($editTeam) ?> logo">
                <?php else: ?>
                  <span class="asset__empty">No logo yet — a square, transparent PNG works best.</span>
                <?php endif; ?>
              </div>
              <div class="asset__actions">
                <form class="asset__form" method="post" enctype="multipart/form-data" data-upload>
                  <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
                  <input type="hidden" name="action" value="upload">
                  <input type="hidden" name="team" value="<?= h($editTeam) ?>">
                  <input type="hidden" name="kind" value="logo">
                  <input class="asset__input" id="logo-file" type="file" name="logo"
                         accept="image/png,image/jpeg,image/webp,image/gif">
                  <label class="button button--small" for="logo-file">
                    <?= $logoPath !== null ? 'Replace' : 'Upload' ?>
                  </label>
                </form>
                <!-- Phones get a second button that opens the camera; desktop browsers ignore capture. -->
                <form class="asset__form asset__camera" method="post" enctype="multipart/form-data" data-upload>
                  <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
                  <input type="hidden" name="action" value="upload">
                  <input type="hidden" name="team" value="<?= h($editTeam) ?>">
                  <input type="hidden" name="kind" value="logo">
                  <input class="asset__input" id="logo-camera" type="file" name="logo"
                         accept="image/*" capture="environment">
                  <label class="button button--small button--ghost" for="logo-camera">Camera</label>
                </form>
                <?php if ($logoPath !== null): ?>
                  <a class="button button--small button--ghost" href="<?= h($imageUrl($logoPath)) ?>"
                     download="<?= h($downloadName($logoPath, (string) $editTeam, 'logo', null)) ?>">Download</a>
                  <form class="asset__form" method="post" data-inplace>
                    <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
                    <input type="hidden" name="action" value="delete">
                    <input type="hidden" name="team" value="<?= h($editTeam) ?>">
                    <input type="hidden" name="kind" value="logo">
                    <input type="hidden" name="season" value="">
                    <button class="button button--small button--danger" type="submit">Remove</button>
                  </form>
                <?php endif; ?>
              </div>
            </div>

            <div class="asset" data-drop="robot">
              <span class="asset__label">Robot photo</span>
              <div class="asset__season">
                <label for="season-select">Season</label>
                <select id="season-select" data-season>
                  <?php foreach ($seasonChoicesForEditor as $season): ?>
                    <option value="<?= h((string) $season) ?>"<?= $season === $editSeason ? ' selected' : '' ?>>
                      <?= h(ftc_season_label($season)) ?>
                    </option>
                  <?php endforeach; ?>
                </select>
              </div>
              <div class="asset__preview">
                <?php if ($robotPath !== null): ?>
                  <img class="asset__image" src="<?= h($imageUrl($robotPath)) ?>"
                       alt="Team <?= h($editTeam) ?> robot">
                <?php else: ?>
                  <span class="asset__empty">
                    No robot photo for <?= h((string) $editSeason) ?> yet — cut-out PNGs work best.
                  </span>
                <?php endif; ?>
              </div>
              <div class="asset__actions">
                <form class="asset__form" method="post" enctype="multipart/form-data" data-upload>
                  <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
                  <input type="hidden" name="action" value="upload">
                  <input type="hidden" name="team" value="<?= h($editTeam) ?>">
                  <input type="hidden" name="kind" value="robot">
                  <input type="hidden" name="season" value="<?= h((string) $editSeason) ?>">
                  <input class="asset__input" id="robot-file" type="file" name="robot"
                         accept="image/png,image/jpeg,image/webp,image/gif">
                  <label class="button button--small" for="robot-file">
                    <?= $robotPath !== null ? 'Replace' : 'Upload' ?>
                  </label>
                </form>
                <form class="asset__form asset__camera" method="post" enctype="multipart/form-data" data-upload>
                  <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
                  <input type="hidden" name="action" value="upload">
                  <input type="hidden" name="team" value="<?= h($editTeam) ?>">
                  <input type="hidden" name="kind" value="robot">
                  <input type="hidden" name="season" value="<?= h((string) $editSeason) ?>">
                  <input class="asset__input" id="robot-camera" type="file" name="robot"
                         accept="image/*" capture="environment">
                  <label class="button button--small button--ghost" for="robot-camera">Camera</label>
                </form>
                <?php if ($robotPath !== null): ?>
                  <a class="button button--small button--ghost" href="<?= h($imageUrl($robotPath)) ?>"
                     download="<?= h($downloadName(
                         $robotPath,
                         (string) $editTeam,
                         'robot',
                         $seasonRobot !== null ? $editSeason : null,
                     )) ?>">Download</a>
                  <form class="asset__form" method="post" data-inplace>
                    <input type="hidden" name="csrf" value="<?= h(csrf_token()) ?>">
                    <input type="hidden" name="action" value="delete">
                    <input type="hidden" name="team" value="<?= h($editTeam) ?>">
                    <input type="hidden" name="kind" value="robot">
                    <input type="hidden" name="season"
                           value="<?= $seasonRobot !== null ? h((string) $editSeason) : '' ?>">
                    <button class="button button--small button--danger" type="submit">Remove</button>
                  </form>
                <?php endif; ?>
              </div>
              <?php if ($seasonRobot === null && $allSeasonRobot !== null): ?>
                <p class="asset__note">
                  Nothing for <?= h((string) $editSeason) ?> — showing the photo saved for every
                  season.
                </p>
              <?php endif; ?>
            </div>
          </div>
        </div>
        <p class="empty" style="margin-top:14px" data-editor-idle hidden></p>
        <?php endif; ?>
      </section>

      <section class="config__panel" data-panel="library-list">
        <h2>In the library</h2>
        <?php if ($teams === []): ?>
          <p class="empty">Nothing yet — search a team above and upload a logo or robot photo.</p>
        <?php else: ?>
          <div class="config__library">
            <?php foreach ($teams as $number => $entry): ?>
              <?php if (!is_array($entry)) { continue; } ?>
              <?php $logo = is_string($entry['logo'] ?? null) ? $entry['logo'] : null; ?>
              <a class="library-card<?= (string) $number === $editTeam ? ' library-card--on' : '' ?>"
                 href="<?= h($editorUrl((string) $number)) ?>">
                <?php if ($logo !== null): ?>
                  <img class="library-card__logo" src="<?= h($imageUrl($logo)) ?>"
                       alt="Team <?= h((string) $number) ?> logo">
                <?php else: ?>
                  <span class="library-card__logo library-card__logo--none">—</span>
                <?php endif; ?>
                <span class="library-card__body">
                  <span class="library-card__number"><?= h((string) $number) ?></span>
                  <span class="library-card__tags">
                    <?php if ($logo !== null): ?><span>logo</span><?php endif; ?>
                    <?php if (is_string($entry['robot'] ?? null)): ?><span>robot</span><?php endif; ?>
                    <?php foreach (array_keys(is_array($entry['robots'] ?? null) ? $entry['robots'] : []) as $season): ?>
                      <span>robot <?= h((string) $season) ?></span>
                    <?php endforeach; ?>
                  </span>
                </span>
              </a>
            <?php endforeach; ?>
          </div>
        <?php endif; ?>
      </section>

      <p class="config__hint">
        This page only exists on a PHP host. The library is also mirrored in
        <code>admin/data/library.json</code>, which deploys never ship, so opening this page
        republishes a manifest that a deploy replaced.
      </p>
    <?php endif; ?>
  </div>
</main>

<?php if ($loggedIn): ?>
<!-- Framing a photo before it is sent: a phone shot is mostly background, so the picker is followed
     by a crop step. Drag a window over the photo (free shape — a robot is rarely any set ratio),
     move or resize it, then cut the background out of exactly that window. -->
<div class="crop" data-crop hidden>
  <div class="crop__panel" role="dialog" aria-modal="true" aria-label="Crop the image">
    <div class="crop__head">
      <div>
        <p class="detail__kicker">Before it uploads</p>
        <h2 class="crop__title">Crop the image</h2>
      </div>
      <button type="button" class="button button--small button--ghost" data-crop-cancel>Cancel</button>
    </div>
    <div class="crop__stage" data-crop-stage>
      <div class="crop__frame" data-crop-frame>
        <img class="crop__image" data-crop-image alt="">
        <canvas class="crop__image" data-crop-cut hidden></canvas>
        <div class="crop__window" data-crop-window>
          <span class="crop__grid"></span>
          <span class="crop__grip crop__grip--nw" data-crop-grip="nw"></span>
          <span class="crop__grip crop__grip--ne" data-crop-grip="ne"></span>
          <span class="crop__grip crop__grip--sw" data-crop-grip="sw"></span>
          <span class="crop__grip crop__grip--se" data-crop-grip="se"></span>
        </div>
        <span class="crop__brush-ring" data-crop-ring hidden></span>
      </div>
    </div>
    <div class="crop__cut">
      <span>Background</span>
      <span class="crop__seg" role="group" aria-label="Background">
        <button type="button" class="button button--small button--ghost" data-crop-keep
                aria-pressed="true">Keep</button>
        <button type="button" class="button button--small button--ghost" data-crop-cutout
                aria-pressed="false">Cut out</button>
      </span>
      <label class="crop__model">
        Model
        <select data-crop-model>
          <option value="fast">Fast · 4.6 MB</option>
          <option value="detailed">Detailed · 90 MB</option>
        </select>
      </label>
    </div>
    <!-- Leaving a patch of background behind is normal, so the result is paintable: the left-over
         rail or floor goes with the erase brush, and a wheel the model ate comes back with restore. -->
    <div class="crop__brush">
      <span>Touch up</span>
      <span class="crop__seg" role="group" aria-label="Touch-up brush">
        <button type="button" class="button button--small button--ghost" data-crop-brush="erase"
                aria-pressed="false" disabled>Erase</button>
        <button type="button" class="button button--small button--ghost" data-crop-brush="restore"
                aria-pressed="false" disabled>Restore</button>
      </span>
      <label class="crop__size">
        Size
        <input type="range" min="12" max="160" step="4" value="48" data-crop-brush-size
               aria-label="Brush size" disabled>
      </label>
    </div>
    <p class="crop__hint">Drag a window around the robot — the corners resize it, dragging inside
      moves it, and dragging anywhere else starts a new one. It keeps whatever shape you draw, and only
      what is inside it gets uploaded. <strong>Cut out</strong> removes the background in the browser
      and keeps the transparency in the PNG — robot photos default to the detailed 90 MB model because
      it holds on to motors and wheels, and the browser keeps each model on disk after the first
      download, so later photos open it without fetching it again.</p>
    <p class="crop__status" data-crop-status role="status"></p>
    <div class="crop__actions">
      <button type="button" class="button button--small button--ghost" data-crop-cancel>Cancel</button>
      <button type="button" class="button button--small" data-crop-use>Use photo</button>
    </div>
  </div>
</div>
<script>
// Team lookup: Orange Alliance names the team and ranks a search by name; FIRST answers on a host
// that has it configured but not Orange Alliance, and FTC Scout covers static hosts with no PHP.
(() => {
  const ENDPOINT = 'https://api.ftcscout.org/graphql';
  const TOA = new URL('../toa/', window.location.href);
  const FIRST = new URL('../first/', window.location.href);
  const input = document.getElementById('team-input');
  const go = document.getElementById('team-go');
  const list = document.getElementById('suggest');
  const resolved = document.getElementById('resolved');
  if (!input || !list || !resolved) return;

  const season = Number(document.querySelector('[data-search-season]')?.dataset.searchSeason ?? 0);

  const SEARCH = 'query S($text: String!) { teamsSearch(searchText: $text) { number name schoolName } }';
  const LOOKUP = 'query L($number: Int!) { teamByNumber(number: $number) { number name schoolName } }';

  const ask = async (query, variables) => {
    // The proxies answer first, so FTC Scout is the last resort: cap it, or an unreachable host
    // would hang the search box after every fruitless name.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: controller.signal,
      });
      const payload = await response.json();
      if (payload.errors) throw new Error(payload.errors[0].message);
      return payload.data;
    } finally {
      clearTimeout(timer);
    }
  };

  /** A PHP proxy's team list: one team by number, or the teams matching a name. */
  const fromProxy = async (base, params) => {
    const url = new URL(base);
    url.searchParams.set('season', String(season));
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(base.pathname + ' returned HTTP ' + response.status);
    const payload = await response.json();
    return Array.isArray(payload?.data?.teams) ? payload.data.teams : [];
  };

  // The proxies answer with teamNumber/nameShort/nameFull, FTC Scout with number/name. The editor
  // shows the short name, and the long one underneath as the school line.
  const named = (team) => {
    const number = team.teamNumber ?? team.number;
    const name = team.nameShort || team.name || team.nameFull || `Team ${number}`;
    const long = team.nameFull && team.nameFull !== name ? team.nameFull : '';
    return { number, name, schoolName: team.schoolName || long || '' };
  };

  const lookUp = async (number) => {
    const sources = [
      async () => (await fromProxy(TOA, { search: String(number) })).map(named)
        .find((team) => team.number === number),
      async () => (await fromProxy(FIRST, { team: number })).map(named)[0],
      async () => {
        const data = await ask(LOOKUP, { number });
        return data.teamByNumber ? named(data.teamByNumber) : null;
      },
    ];
    let answered = false;
    for (const source of sources) {
      try {
        const team = await source();
        answered = true;
        if (team) return team;
      } catch { /* ask the next source */ }
    }
    if (!answered) throw new Error('No team source answered.');
    return null;
  };

  const search = async (text) => {
    const sources = [
      async () => (await fromProxy(TOA, { search: text })).map(named),
      async () => (await fromProxy(FIRST, { search: text })).map(named),
      async () => (await ask(SEARCH, { text })).teamsSearch.map(named),
    ];
    let answered = false;
    for (const source of sources) {
      try {
        const teams = await source();
        answered = true;
        if (teams.length > 0) return teams;
      } catch { /* ask the next source */ }
    }
    if (!answered) throw new Error('No team source answered.');
    return [];
  };

  const describe = (team) => {
    const parts = [`${team.number} · ${team.name}`];
    if (team.schoolName) parts.push(team.schoolName);
    return parts.join(' — ');
  };

  // The cards belong to the team in the URL. As soon as the box holds a different team they are
  // cleared, so a logo picked for one team can never be sent to another.
  const editor = document.querySelector('[data-editor]');
  const idle = document.querySelector('[data-editor-idle]');
  const openTeam = editor?.dataset.team ?? '';

  const syncEditor = () => {
    if (!editor || openTeam === '') return;
    const typed = input.value.trim();
    const same = typed === openTeam;
    editor.hidden = !same;
    if (!same) {
      document.querySelectorAll('.asset__input').forEach((field) => {
        field.value = '';
      });
    }
    if (!idle) return;
    idle.hidden = same || typed === '';
    if (idle.hidden) return;
    idle.textContent = /^\d+$/.test(typed)
      ? `Press Enter, or pick the team below, to open team ${typed}.`
      : `Pick team ${typed} from the suggestions to open it.`;
  };

  input.addEventListener('input', syncEditor);

  const open = (number) => {
    const season = document.querySelector('[data-season]');
    const suffix = season ? `&season=${encodeURIComponent(season.value)}` : '';
    window.location.search = `?team=${encodeURIComponent(number)}${suffix}`;
  };

  const close = () => {
    list.hidden = true;
    list.innerHTML = '';
  };

  const show = (teams) => {
    if (teams.length === 0) {
      resolved.textContent = 'No team matches that. Type the number instead.';
      close();
      return;
    }
    list.innerHTML = '';
    for (const team of teams) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.innerHTML = '<span class="num"></span><span class="who"></span>';
      button.querySelector('.num').textContent = String(team.number);
      const who = button.querySelector('.who');
      const name = document.createElement('span');
      name.textContent = team.name;
      who.append(name);
      if (team.schoolName) {
        const school = document.createElement('small');
        school.textContent = team.schoolName;
        who.append(school);
      }
      button.addEventListener('click', () => open(team.number));
      item.append(button);
      list.append(item);
    }
    list.hidden = false;
  };

  let timer = 0;
  let seq = 0;

  const fail = (mine) => {
    if (mine !== seq) return;
    resolved.textContent = 'Could not reach Orange Alliance, FIRST or FTC Scout — type the team number directly.';
    close();
  };

  /** Runs one lookup and fills the box; `submit` also opens the team the lookup settled on. */
  const fill = async (text, mine, submit) => {
    if (/^\d+$/.test(text)) {
      const team = await lookUp(Number(text));
      if (mine !== seq) return;
      resolved.textContent = team ? describe(team) : 'No team with that number.';
      const label = document.querySelector('[data-team-name]');
      const school = document.querySelector('[data-team-school]');
      if (team && label) label.textContent = team.name;
      if (team && school) school.textContent = team.schoolName ? '· ' + team.schoolName : '';
      if (submit && team) open(team.number);
      return;
    }
    const teams = await search(text);
    if (mine !== seq) return;
    resolved.textContent = '';
    show(teams.slice(0, 8));
    // Tapping the arrow is the whole submission on a phone, so one match opens without a second tap.
    if (submit && teams.length === 1) open(teams[0].number);
  };

  const schedule = () => {
    clearTimeout(timer);
    const text = input.value.trim();
    const mine = ++seq;

    if (text === '') {
      resolved.textContent = '';
      close();
      return;
    }
    if (/^\d+$/.test(text)) {
      resolved.textContent = 'Looking up team ' + text + '…';
      close();
    }

    timer = setTimeout(() => {
      fill(text, mine, false).catch(() => fail(mine));
    }, 250);
  };

  // Enter and the arrow do the same thing; the arrow is what a phone can actually press.
  const submit = () => {
    clearTimeout(timer);
    const text = input.value.trim();
    if (text === '') return;
    const mine = ++seq;
    resolved.textContent = /^\d+$/.test(text)
      ? 'Looking up team ' + text + '…'
      : `Searching for “${text}”…`;
    fill(text, mine, true).catch(() => fail(mine));
  };

  input.addEventListener('input', schedule);
  input.addEventListener('focus', () => {
    if (!/^\d+$/.test(input.value.trim())) schedule();
  });
  go?.addEventListener('click', submit);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!list.hidden) list.querySelector('button')?.click();
      else submit();
    }
  });
  document.addEventListener('click', (event) => {
    const inside = list.contains(event.target) || event.target === input || (go && go.contains(event.target));
    if (!inside) close();
  });

  // A page opened for a team already shows its name, so ask for it without touching the boxes.
  if (input.value.trim() !== '') schedule();
})();

// One image per form: a picked or photographed file is framed first, then sent straight away, like
// the browser-side editor does.
(() => {
  const wired = new WeakMap();
  /** Adds a listener once per node, so re-wiring the same markup after a swap cannot double it. */
  const on = (node, type, handler) => {
    if (!node) return;
    let types = wired.get(node);
    if (!types) {
      types = new Set();
      wired.set(node, types);
    }
    if (types.has(type)) return;
    types.add(type);
    node.addEventListener(type, handler);
  };

  /** Reports a failure in the notice slot, which the crop status cannot reach once it is closed. */
  const complain = (text) => {
    const slot = document.querySelector('[data-notice="flash"]');
    if (!slot) return;
    slot.innerHTML = '';
    const line = document.createElement('p');
    line.className = 'config__error';
    line.textContent = text;
    slot.append(line);
  };

  /**
   * Puts the server's answer into the page instead of letting it replace the page. Only the regions
   * the answer changes are swapped, so the cut-out runtime and the model it has loaded stay alive.
   */
  const apply = (html) => {
    const fresh = new DOMParser().parseFromString(html, 'text/html');
    const editor = document.querySelector('[data-editor]');
    const nextEditor = fresh.querySelector('[data-editor]');
    // Signed out, or an answer that opened or closed the editor: a real load is the honest answer.
    if (!fresh.querySelector('[data-panel="library"]') || Boolean(editor) !== Boolean(nextEditor)) {
      window.location.reload();
      return;
    }
    // The container itself is kept — the team search holds on to it to hide the cards when the box
    // no longer holds the team in the URL — so only its contents are replaced.
    if (editor && nextEditor) editor.innerHTML = nextEditor.innerHTML;
    for (const selector of [
      '[data-notice="flash"]',
      '[data-notice="deploy"]',
      '[data-panel="library"]',
      '[data-panel="library-list"]',
    ]) {
      const target = document.querySelector(selector);
      const replacement = fresh.querySelector(selector);
      if (target && replacement) target.replaceWith(document.importNode(replacement, true));
    }
    wire();
  };

  /**
   * Sends a form without navigating, so an upload no longer throws the cut-out model away. `file`
   * is the framed image; the delete forms send their own fields and no file.
   */
  const post = async (form, file) => {
    const input = form.querySelector('input[type=file]');
    if (file) {
      if (!input) return;
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
    }
    const label = form.querySelector('label.button');
    const button = form.querySelector('button');
    const labelText = label ? label.textContent : null;
    const buttonText = button ? button.textContent : null;
    if (label) label.textContent = 'Uploading…';
    if (button) {
      button.disabled = true;
      button.textContent = 'Working…';
    }
    try {
      const response = await fetch(window.location.href, {
        method: 'POST',
        body: new FormData(form),
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error(`That did not go through (HTTP ${response.status}).`);
      apply(await response.text());
    } catch (error) {
      if (label && label.isConnected) label.textContent = labelText ?? '';
      if (button && button.isConnected) {
        button.disabled = false;
        button.textContent = buttonText ?? '';
      }
      complain(error instanceof Error ? error.message : 'That did not go through.');
    }
  };

  // ---------- the crop step ----------
  const overlay = document.querySelector('[data-crop]');
  const stage = overlay?.querySelector('[data-crop-stage]');
  const frame = overlay?.querySelector('[data-crop-frame]');
  const picture = overlay?.querySelector('[data-crop-image]');
  const cutCanvas = overlay?.querySelector('[data-crop-cut]');
  const windowBox = overlay?.querySelector('[data-crop-window]');
  const ring = overlay?.querySelector('[data-crop-ring]');
  const brushButtons = [...(overlay?.querySelectorAll('[data-crop-brush]') ?? [])];
  const sizeInput = overlay?.querySelector('[data-crop-brush-size]');
  const useButton = overlay?.querySelector('[data-crop-use]');
  const keepButton = overlay?.querySelector('[data-crop-keep]');
  const cutButton = overlay?.querySelector('[data-crop-cutout]');
  const status = overlay?.querySelector('[data-crop-status]');
  const cancels = [...(overlay?.querySelectorAll('[data-crop-cancel]') ?? [])];
  // The longest edge lib.php keeps anyway, so nothing is resized twice on the way in. Short edges
  // follow from the window's own shape.
  const MAX_EDGE = { logo: 128, robot: 1024 };
  // A window smaller than this is a slip of the finger, not a crop.
  const MIN_WINDOW = 24;
  const ALPHA = /^image\/(png|webp|gif|svg\+xml)$/;
  // Highest resolution the cut-out copy keeps; the robot target is 1024 wide, so this is plenty.
  const CUT_MAX = 1400;
  // Absolute, because onnxruntime resolves wasmPaths against its own script URL.
  const ORT_BASE = new URL('../vendor/ort/', document.baseURI).href;
  /**
   * Two models, because they trade size against edge quality: `u2netp` is tiny and quick, while
   * `isnet-general-use` (the model IMG.LY's package wraps) is 90 MB and noticeably tidier around
   * thin parts. Both are Apache-2.0. The detailed one is looked for on this host first, so it can be
   * dropped into public/models/ instead of being fetched from the internet.
   */
  const MODELS = {
    fast: {
      file: new URL('../models/u2netp.onnx', document.baseURI).href,
      title: 'cut-out model',
      note: '4.6 MB',
      size: 320,
      mean: [0.485, 0.456, 0.406],
      spread: [0.229, 0.224, 0.225],
    },
    detailed: {
      file: new URL('../models/isnet-general-use-fp16.onnx', document.baseURI).href,
      fallback:
        'https://huggingface.co/chillenow/isnet-general-use-onnx/resolve/main/isnet-general-use-fp16.onnx',
      title: 'detailed model',
      note: '90 MB',
      size: 1024,
      mean: [0.5, 0.5, 0.5],
      spread: [1, 1, 1],
    },
  };

  let job = null;
  /** One session per model, kept for the life of the page. */
  const sessions = new Map();
  /**
   * The weights outlive the page. Every upload submits its form, so the tab navigates and the
   * sessions above are gone by the next photo; the bytes are kept in Cache Storage instead, so only
   * the first visit pays for the download.
   */
  const MODEL_CACHE = 'ftcdash-models';

  const setStatus = (text) => {
    if (status) status.textContent = text;
  };

  const chosenModel = () => {
    const key = overlay?.querySelector('[data-crop-model]')?.value ?? 'fast';
    return { key, config: MODELS[key] ?? MODELS.fast };
  };

  /**
   * The pixels 'Use photo' sends: the photo inside the window, or the cut-out of exactly that. With
   * no window drawn yet there is nothing to crop, so the whole photo goes.
   */
  const source = () => {
    if (!job) return null;
    const cut = job.showCut && job.cut ? job.cut : null;
    if (cut) {
      return { el: cut.canvas, x: 0, y: 0, w: cut.canvas.width, h: cut.canvas.height, cut: true };
    }
    const sel = job.sel;
    if (!sel) return { el: picture, x: 0, y: 0, w: job.width, h: job.height, cut: false };
    return { el: picture, x: sel.x, y: sel.y, w: sel.w, h: sel.h, cut: false };
  };

  /** The stage's canvas is a copy of the cut-out, so a brush can paint the cut itself. */
  const blitCut = () => {
    const composite = job?.cut?.canvas;
    if (!composite || !cutCanvas) return;
    if (cutCanvas.width !== composite.width) cutCanvas.width = composite.width;
    if (cutCanvas.height !== composite.height) cutCanvas.height = composite.height;
    const context = cutCanvas.getContext('2d');
    context.clearRect(0, 0, cutCanvas.width, cutCanvas.height);
    context.drawImage(composite, 0, 0);
  };

  /** Fits whatever is showing into the panel, then puts the window back over it. */
  const render = () => {
    if (!job || !frame || !stage) return;
    const cut = job.showCut && job.cut ? job.cut : null;
    const shown = cut ? cut.canvas : picture;
    const sourceW = cut ? cut.canvas.width : job.width;
    const sourceH = cut ? cut.canvas.height : job.height;
    if (!shown || !sourceW || !sourceH) return;
    const maxW = Math.max(60, stage.clientWidth || 320);
    const maxH = Math.max(60, Math.min(window.innerHeight * 0.42, 420));
    const scale = Math.min(maxW / sourceW, maxH / sourceH);
    // The window is only placed over the photo, so that is the scale it is kept in.
    if (!cut) job.fit = scale;
    frame.style.width = `${Math.max(1, Math.round(sourceW * scale))}px`;
    frame.style.height = `${Math.max(1, Math.round(sourceH * scale))}px`;
    if (picture) picture.hidden = Boolean(cut);
    if (cutCanvas) cutCanvas.hidden = !cut;
    if (cut) blitCut();
    placeWindow();
  };

  /** The window's rectangle, from photo pixels into stage pixels. Hidden until one is drawn. */
  const placeWindow = () => {
    if (!job || !windowBox) return;
    const sel = job.sel;
    windowBox.hidden = !sel || Boolean(job.showCut && job.cut);
    if (!sel) return;
    const unit = job.fit || 1;
    windowBox.style.left = `${sel.x * unit}px`;
    windowBox.style.top = `${sel.y * unit}px`;
    windowBox.style.width = `${Math.max(2, sel.w * unit)}px`;
    windowBox.style.height = `${Math.max(2, sel.h * unit)}px`;
  };

  /** A pointer position in photo pixels, so the window survives a stage resize. */
  const toPhoto = (event) => {
    const box = frame?.getBoundingClientRect();
    const unit = job?.fit || 1;
    if (!box) return { x: 0, y: 0 };
    return {
      x: (event.clientX - box.left) / unit,
      y: (event.clientY - box.top) / unit,
    };
  };

  const close = () => {
    if (!job) return;
    URL.revokeObjectURL(job.url);
    job = null;
    stroke = null;
    if (overlay) overlay.hidden = true;
    stage?.classList.remove('crop__stage--cut');
    syncBrush();
    setStatus('');
  };

  // ---------- background removal (u2netp, Apache-2.0, run by onnxruntime-web) ----------
  const loadRuntime = () =>
    new Promise((resolve, reject) => {
      if (window.ort) {
        resolve(window.ort);
        return;
      }
      const script = document.createElement('script');
      script.src = `${ORT_BASE}ort.wasm.min.js`;
      script.async = true;
      script.onload = () =>
        window.ort ? resolve(window.ort) : reject(new Error('The cut-out runtime did not start.'));
      script.onerror = () =>
        reject(new Error('The cut-out runtime could not be downloaded — check the connection.'));
      document.head.appendChild(script);
    });

  /** Reads a body while reporting how far along it is, so 90 MB is not a silent wait. */
  const readBytes = async (response, label) => {
    const total = Number(response.headers.get('content-length')) || 0;
    if (!response.body || !total) return new Uint8Array(await response.arrayBuffer());
    const reader = response.body.getReader();
    const chunks = [];
    let read = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      read += value.length;
      setStatus(`${label} — ${Math.min(100, Math.round((read / total) * 100))}%`);
    }
    const bytes = new Uint8Array(read);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    return bytes;
  };

  /**
   * The weights, from Cache Storage when an earlier visit already fetched them. The session is built
   * from the bytes rather than the URL, so a cached model costs a disk read and no download.
   */
  const modelBytes = async (url, config) => {
    const store = window.caches ? await window.caches.open(MODEL_CACHE).catch(() => null) : null;
    const hit = await store?.match(url).catch(() => null);
    if (hit) {
      setStatus(`Opening the cached ${config.title}…`);
      return new Uint8Array(await hit.arrayBuffer());
    }
    setStatus(`Downloading the ${config.title} — ${config.note}, once per browser…`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`The model could not be downloaded (${response.status}).`);
    const bytes = await readBytes(response, `Downloading the ${config.title}`);
    // A plain Response, so a redirect from the model host still caches.
    await store?.put(url, new Response(bytes)).catch(() => {});
    return bytes;
  };

  const loadSession = async (key, config) => {
    const ort = await loadRuntime();
    if (!sessions.has(key)) {
      ort.env.wasm.wasmPaths = ORT_BASE;
      // The host sends no COOP/COEP headers, so the threaded build would refuse to start.
      ort.env.wasm.numThreads = 1;
      ort.env.logLevel = 'error';
      const promise = (async () => {
        // Self-hosted first, so a copied-in model never needs the internet.
        let url = config.file;
        if (config.fallback) {
          try {
            const head = await fetch(url, { method: 'HEAD' });
            if (!head.ok) url = config.fallback;
          } catch {
            url = config.fallback;
          }
        }
        return ort.InferenceSession.create(await modelBytes(url, config), {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all',
        });
      })().catch((error) => {
        sessions.delete(key);
        throw error;
      });
      sessions.set(key, promise);
    }
    return sessions.get(key);
  };

  /**
   * Runs the model over **the window**, letterboxed into the model's square input, and returns just
   * that window with everything behind the subject knocked out. Feeding the model the window rather
   * than the whole photo is what keeps cables and thin parts: a 2500 px photo squeezed into 1024 px
   * loses them, a 900 px window does not.
   */
  const cutOut = async (current, key, config) => {
    const started = performance.now();
    const rect = current.sel;
    if (!rect || rect.w < 4 || rect.h < 4) throw new Error('Drag a window over the photo first.');
    const session = await loadSession(key, config);
    const ort = window.ort;
    const scale = Math.min(1, CUT_MAX / Math.max(rect.w, rect.h));
    const size = config.size;

    // Letterbox the window into the model's square input, so nothing is stretched.
    const fit = Math.min(size / rect.w, size / rect.h);
    const drawnW = Math.max(1, Math.round(rect.w * fit));
    const drawnH = Math.max(1, Math.round(rect.h * fit));
    const dx = Math.round((size - drawnW) / 2);
    const dy = Math.round((size - drawnH) / 2);

    const input = document.createElement('canvas');
    input.width = size;
    input.height = size;
    const inputContext = input.getContext('2d', { willReadFrequently: true });
    inputContext.fillStyle = '#808080';
    inputContext.fillRect(0, 0, size, size);
    inputContext.drawImage(picture, rect.x, rect.y, rect.w, rect.h, dx, dy, drawnW, drawnH);
    const { data } = inputContext.getImageData(0, 0, size, size);
    const count = size * size;
    const flats = new Float32Array(count * 3);
    for (let pixel = 0; pixel < count; pixel += 1) {
      const at = pixel * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        flats[channel * count + pixel] =
          (data[at + channel] / 255 - config.mean[channel]) / config.spread[channel];
      }
    }

    const startedRun = performance.now();
    const results = await session.run({
      [session.inputNames[0]]: new ort.Tensor('float32', flats, [1, 3, size, size]),
    });
    const ran = performance.now() - startedRun;
    const scores = results[session.outputNames[0]].data;

    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < scores.length; i += 1) {
      if (scores[i] < low) low = scores[i];
      if (scores[i] > high) high = scores[i];
    }
    const span = high - low || 1;

    // The mask at the model's resolution, softened so the edge is not a hard staircase.
    const mask = document.createElement('canvas');
    mask.width = size;
    mask.height = size;
    const maskContext = mask.getContext('2d');
    const maskImage = maskContext.createImageData(size, size);
    for (let i = 0; i < size * size; i += 1) {
      const value = (scores[i] - low) / span;
      const alpha = Math.min(1, Math.max(0, (value - 0.35) / 0.35));
      maskImage.data[i * 4] = 255;
      maskImage.data[i * 4 + 1] = 255;
      maskImage.data[i * 4 + 2] = 255;
      maskImage.data[i * 4 + 3] = Math.round(alpha * 255);
    }
    maskContext.putImageData(maskImage, 0, 0);

    const outW = Math.max(1, Math.round(rect.w * scale));
    const outH = Math.max(1, Math.round(rect.h * scale));
    const composite = document.createElement('canvas');
    composite.width = outW;
    composite.height = outH;
    const canvasContext = composite.getContext('2d');
    canvasContext.drawImage(picture, rect.x, rect.y, rect.w, rect.h, 0, 0, outW, outH);
    canvasContext.globalCompositeOperation = 'destination-in';
    canvasContext.drawImage(mask, dx, dy, drawnW, drawnH, 0, 0, outW, outH);
    return {
      canvas: composite,
      scale,
      rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h },
      took: performance.now() - started,
      ran,
      model: key,
    };
  };

  const sameRect = (cut) => {
    if (!cut || !job || !job.sel) return false;
    const rect = job.sel;
    return (
      Math.abs(cut.rect.x - rect.x) < 1 &&
      Math.abs(cut.rect.y - rect.y) < 1 &&
      Math.abs(cut.rect.w - rect.w) < 1 &&
      Math.abs(cut.rect.h - rect.h) < 1
    );
  };

  const hasCrop = Boolean(overlay && stage && frame && picture && windowBox && useButton);

  // Robot photos need the 90 MB model to keep motors and wheels; logos are fine with the small one.
  // Remember an explicit pick per kind so it does not snap back on the next photo.
  const modelPicks = { logo: 'fast', robot: 'detailed' };

  const open = (form, file) => {
    if (!hasCrop || overlay === null || stage === null || picture === null || frame === null) {
      void post(form, file);
      return;
    }
    if (!file.type.startsWith('image/')) {
      void post(form, file);
      return;
    }

    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      if (!probe.naturalWidth || !probe.naturalHeight) {
        URL.revokeObjectURL(url);
        void post(form, file);
        return;
      }
      close();
      const kind = form.querySelector('input[name=kind]')?.value === 'logo' ? 'logo' : 'robot';
      job = {
        form,
        file,
        url,
        kind,
        width: probe.naturalWidth,
        height: probe.naturalHeight,
        // Nothing selected yet: the first drag draws the window, so there is no shape to argue with.
        sel: null,
        fit: 1,
        cut: null,
        showCut: false,
        busy: false,
      };
      picture.src = url;
      picture.hidden = false;
      if (cutCanvas) cutCanvas.hidden = true;
      stage.dataset.kind = kind;
      const modelSelect = overlay?.querySelector('[data-crop-model]');
      if (modelSelect) modelSelect.value = modelPicks[kind];
      keepButton?.setAttribute('aria-pressed', 'true');
      cutButton?.setAttribute('aria-pressed', 'false');
      if (cutButton) cutButton.disabled = false;
      setStatus('');
      overlay.hidden = false;
      // Measured straight away (reading clientWidth flushes layout) and again next frame, in case
      // the panel is still settling — a background tab may never paint that frame.
      syncBrush();
      render();
      requestAnimationFrame(render);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      void post(form, file);
    };
    probe.src = url;
  };

  /** Shows the original photo again, keeping the cut-out around in case it is wanted back. */
  keepButton?.addEventListener('click', () => {
    if (!job) return;
    job.showCut = false;
    keepButton.setAttribute('aria-pressed', 'true');
    cutButton?.setAttribute('aria-pressed', 'false');
    stage?.classList.remove('crop__stage--cut');
    syncBrush();
    setStatus(job.cut ? 'Showing the original photo — the cut-out is one press away.' : '');
    render();
  });

  /** Runs the model for the window as it stands now and shows the result. */
  const showCut = async (current) => {
    const { key, config } = chosenModel();
    setStatus('Cutting out the window…');
    current.cut = await cutOut(current, key, config);
    if (job !== current) return;
    current.showCut = true;
    stage?.classList.add('crop__stage--cut');
    cutButton?.setAttribute('aria-pressed', 'true');
    keepButton?.setAttribute('aria-pressed', 'false');
    render();
    syncBrush();
    const seconds = (current.cut.ran / 1000).toFixed(1);
    setStatus(
      `Showing the cut-out (${config.size} px model, ${seconds} s) — press Keep for the original, or Use photo to keep it.`,
    );
  };

  cutButton?.addEventListener('click', async () => {
    if (!job || job.busy) return;
    const current = job;
    job.busy = true;
    cutButton.disabled = true;
    try {
      await showCut(current);
    } catch (error) {
      if (job === current) {
        setStatus(error instanceof Error ? error.message : 'The cut-out could not be made.');
      }
    } finally {
      if (job === current) {
        current.busy = false;
        cutButton.disabled = false;
      }
    }
  });

  // Picking another model throws the old mask away, so the next Cut out runs the new one.
  overlay?.querySelector('[data-crop-model]')?.addEventListener('change', () => {
    const kind = stage?.dataset.kind;
    const select = overlay?.querySelector('[data-crop-model]');
    if (select && (kind === 'logo' || kind === 'robot')) modelPicks[kind] = select.value;
    if (!job) return;
    job.cut = null;
    job.showCut = false;
    stage?.classList.remove('crop__stage--cut');
    keepButton?.setAttribute('aria-pressed', 'true');
    cutButton?.setAttribute('aria-pressed', 'false');
    setStatus('Model changed — press Cut out to try it.');
    render();
  });

  // Dragging draws the window, moves it, or resizes it by a corner. Everything is kept in photo
  // pixels, so a stage resize (or a phone turning over) leaves the same part of the photo selected.
  let drag = null;

  const setSel = (next) => {
    if (!job) return;
    const clampX = (value) => Math.min(job.width, Math.max(0, value));
    const clampY = (value) => Math.min(job.height, Math.max(0, value));
    const w = Math.min(job.width, Math.max(0, next.w));
    const h = Math.min(job.height, Math.max(0, next.h));
    job.sel = {
      x: Math.min(job.width - w, clampX(next.x)),
      y: Math.min(job.height - h, clampY(next.y)),
      w,
      h,
    };
    placeWindow();
  };

  stage?.addEventListener('pointerdown', (event) => {
    if (!job || job.busy) return;
    // With a brush in hand the stage paints; the window is hidden while a cut-out is showing anyway.
    if (job.showCut && beginStroke(event)) return;
    if (job.showCut || !frame) return;
    event.preventDefault();
    const start = toPhoto(event);
    const previous = job.sel ? { ...job.sel } : null;
    const grip = event.target.closest?.('[data-crop-grip]');
    if (grip) {
      drag = { mode: 'size', corner: grip.dataset.cropGrip, previous, sel: previous };
    } else if (windowBox && !windowBox.hidden && windowBox.contains(event.target)) {
      drag = { mode: 'move', start, previous, sel: previous };
    } else {
      drag = { mode: 'new', start, previous, sel: previous };
    }
    // A synthetic pointer (a test harness, a stale id) has nothing to capture, so failing is fine.
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      /* the drag still works while the pointer stays over the stage */
    }
  });

  stage?.addEventListener('pointermove', (event) => {
    if (stroke) {
      continueStroke(event);
      return;
    }
    placeRing(event);
    if (!drag || !job) return;
    const point = toPhoto(event);
    if (drag.mode === 'new') {
      setSel({
        x: Math.min(drag.start.x, point.x),
        y: Math.min(drag.start.y, point.y),
        w: Math.abs(point.x - drag.start.x),
        h: Math.abs(point.y - drag.start.y),
      });
      return;
    }
    if (drag.mode === 'move') {
      setSel({
        x: drag.sel.x + (point.x - drag.start.x),
        y: drag.sel.y + (point.y - drag.start.y),
        w: drag.sel.w,
        h: drag.sel.h,
      });
      return;
    }
    const corner = drag.corner ?? '';
    let left = drag.sel.x;
    let top = drag.sel.y;
    let right = drag.sel.x + drag.sel.w;
    let bottom = drag.sel.y + drag.sel.h;
    if (corner.includes('w')) left = point.x;
    if (corner.includes('e')) right = point.x;
    if (corner.includes('n')) top = point.y;
    if (corner.includes('s')) bottom = point.y;
    setSel({
      x: Math.min(left, right),
      y: Math.min(top, bottom),
      w: Math.abs(right - left),
      h: Math.abs(bottom - top),
    });
  });

  const endDrag = () => {
    if (!drag || !job) {
      drag = null;
      return;
    }
    const unit = job.fit || 1;
    // A tap, or a window too small to see, leaves the selection as it was rather than eating it.
    const sel = job.sel;
    if (!sel || sel.w * unit < MIN_WINDOW || sel.h * unit < MIN_WINDOW) {
      job.sel = drag.previous;
      placeWindow();
    }
    drag = null;
    if (job.cut && !sameRect(job.cut)) dropCut();
  };
  stage?.addEventListener('pointerup', endDrag);
  stage?.addEventListener('pointercancel', endDrag);

  // The stage is measured, so a resize re-fits the photo and re-places the window over it.
  window.addEventListener('resize', () => {
    if (job) render();
  });

  // ---------- touch-up brushes ----------
  // A model can leave the floor under the robot or eat a wheel, so the cut-out is paintable: one
  // brush clears what is left, the other paints the original photo back.
  let brush = 'none';
  let stroke = null;

  const brushSize = () => Number(sizeInput?.value) || 48;

  /** A pointer position on the cut-out, in its own pixels, plus how many of them a stage pixel is. */
  const toCut = (event) => {
    const box = frame?.getBoundingClientRect();
    const composite = job?.cut?.canvas;
    const unit = box && composite?.width ? box.width / composite.width : 1;
    return {
      x: (event.clientX - (box?.left ?? 0)) / unit,
      y: (event.clientY - (box?.top ?? 0)) / unit,
      unit,
    };
  };

  /** The brushes only mean something while a cut-out is on screen. */
  const syncBrush = () => {
    const ready = Boolean(job?.cut && job.showCut);
    if (!ready) brush = 'none';
    brushButtons.forEach((button) => {
      button.disabled = !ready;
      button.setAttribute('aria-pressed', String(button.dataset.cropBrush === brush));
    });
    if (sizeInput) sizeInput.disabled = !ready || brush === 'none';
    if (ring) ring.hidden = true;
  };

  const brushStatus = () =>
    brush === 'erase'
      ? 'Erase brush — drag over the cut-out to clear what the model left behind.'
      : 'Restore brush — drag to paint the original photo back in.';

  /** One stroke segment, as a round-capped line so a fast drag leaves no gaps. */
  const paintStroke = (from, to) => {
    const cut = job?.cut;
    if (!cut) return;
    const target = cut.canvas;
    const context = target.getContext('2d');
    const radius = Math.max(1, brushSize() / 2);
    if (!cut.mask) {
      cut.mask = document.createElement('canvas');
      cut.scratch = document.createElement('canvas');
    }
    // The stroke goes into its own mask first: erase subtracts it, restore clips the photo to it.
    const mask = cut.mask;
    if (mask.width !== target.width || mask.height !== target.height) {
      mask.width = target.width;
      mask.height = target.height;
    }
    const maskContext = mask.getContext('2d');
    maskContext.clearRect(0, 0, mask.width, mask.height);
    maskContext.fillStyle = '#fff';
    maskContext.strokeStyle = '#fff';
    maskContext.lineWidth = radius * 2;
    maskContext.lineCap = 'round';
    maskContext.lineJoin = 'round';
    maskContext.beginPath();
    maskContext.moveTo(from.x, from.y);
    maskContext.lineTo(to.x, to.y);
    maskContext.stroke();
    maskContext.beginPath();
    maskContext.arc(to.x, to.y, radius, 0, Math.PI * 2);
    maskContext.fill();

    context.globalCompositeOperation = 'source-over';
    if (brush === 'erase') {
      context.globalCompositeOperation = 'destination-out';
      context.drawImage(mask, 0, 0);
    } else if (cut.scratch && picture) {
      // The window's slice of the original photo, kept only where the brush touched.
      const scratch = cut.scratch;
      if (scratch.width !== target.width || scratch.height !== target.height) {
        scratch.width = target.width;
        scratch.height = target.height;
      }
      const scratchContext = scratch.getContext('2d');
      const rect = cut.rect;
      scratchContext.globalCompositeOperation = 'source-over';
      scratchContext.clearRect(0, 0, scratch.width, scratch.height);
      scratchContext.drawImage(
        picture,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        0,
        0,
        scratch.width,
        scratch.height,
      );
      scratchContext.globalCompositeOperation = 'destination-in';
      scratchContext.drawImage(mask, 0, 0);
      scratchContext.globalCompositeOperation = 'source-over';
      context.drawImage(scratch, 0, 0);
    }
    context.globalCompositeOperation = 'source-over';
    blitCut();
  };

  /** A circle under the pointer, so the brush's footprint is visible before the first stroke. */
  const placeRing = (event) => {
    if (!ring || !job) return;
    const box = frame?.getBoundingClientRect();
    if (brush === 'none' || !job.showCut || !box) {
      ring.hidden = true;
      return;
    }
    const point = toCut(event);
    const size = Math.max(6, brushSize() * point.unit);
    ring.hidden = false;
    ring.style.left = `${event.clientX - box.left}px`;
    ring.style.top = `${event.clientY - box.top}px`;
    ring.style.width = `${size}px`;
    ring.style.height = `${size}px`;
  };

  const beginStroke = (event) => {
    if (!job?.cut || brush === 'none' || !frame) return false;
    event.preventDefault();
    const point = toCut(event);
    stroke = { x: point.x, y: point.y };
    paintStroke(stroke, stroke);
    try {
      stage?.setPointerCapture(event.pointerId);
    } catch {
      /* the stroke still works while the pointer stays over the stage */
    }
    return true;
  };

  const continueStroke = (event) => {
    if (!stroke) return;
    const point = toCut(event);
    paintStroke(stroke, point);
    stroke = { x: point.x, y: point.y };
    placeRing(event);
  };

  brushButtons.forEach((button) =>
    button.addEventListener('click', () => {
      const next = button.dataset.cropBrush ?? 'none';
      // Pressing the brush that is already on puts it down, so the window can be dragged again.
      brush = brush === next ? 'none' : next;
      syncBrush();
      setStatus(brush === 'none' ? '' : brushStatus());
    }),
  );
  ['pointerup', 'pointercancel'].forEach((type) =>
    stage?.addEventListener(type, () => {
      stroke = null;
    }),
  );
  stage?.addEventListener('pointerleave', () => {
    if (ring) ring.hidden = true;
  });

  /** The window moved, so the mask no longer describes what is inside it. */
  const dropCut = () => {
    if (!job) return;
    job.cut = null;
    job.showCut = false;
    stage?.classList.remove('crop__stage--cut');
    keepButton?.setAttribute('aria-pressed', 'true');
    cutButton?.setAttribute('aria-pressed', 'false');
    syncBrush();
    setStatus('The window changed — press Cut out again to cut the new one.');
    render();
  };

  useButton?.addEventListener('click', async () => {
    if (!job || !stage) return;
    if (job.showCut && job.cut && !sameRect(job.cut)) dropCut();
    const region = source();
    if (!region || !region.el || region.w < 1 || region.h < 1) return;
    const form = job.form;
    const file = job.file;
    const kind = form.querySelector('input[name=kind]')?.value ?? 'robot';
    // Only ever scaled down: the window decides the shape, lib.php keeps the box anyway.
    const cap = MAX_EDGE[kind] ?? MAX_EDGE.robot;
    const scale = Math.min(1, cap / Math.max(region.w, region.h));
    const outW = Math.max(1, Math.round(region.w * scale));
    const outH = Math.max(1, Math.round(region.h * scale));
    // A cut-out is only worth having if it stays transparent, so it is always a PNG.
    const type = region.cut || ALPHA.test(file.type) ? 'image/png' : 'image/jpeg';

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const context = canvas.getContext('2d');
    if (!context) {
      close();
      void post(form, file);
      return;
    }
    if (type === 'image/jpeg') {
      // JPEG has no alpha channel, so a cropped photo gets the app's backing colour.
      context.fillStyle = '#1e2023';
      context.fillRect(0, 0, outW, outH);
    }
    context.drawImage(region.el, region.x, region.y, region.w, region.h, 0, 0, outW, outH);

    canvas.toBlob(
      (blob) => {
        close();
        if (!blob) {
          void post(form, file);
          return;
        }
        void post(form, new File([blob], type === 'image/png' ? 'crop.png' : 'crop.jpg', { type }));
      },
      type,
      0.9,
    );
  });

  cancels.forEach((button) => button.addEventListener('click', close));
  overlay?.addEventListener('pointerdown', (event) => {
    if (event.target === overlay) close();
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && job) close();
  });

  // ---------- picking, photographing and dropping ----------
  /** Binds the cards and the in-place forms; called again after every swap. */
  const wire = () => {
    document.querySelectorAll('form[data-upload]').forEach((form) => {
      const input = form.querySelector('input[type=file]');
      if (!input) return;

      on(input, 'change', () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        open(form, file);
      });

      // Dropping onto the card fills the card's first form, then goes through the same crop step.
      const card = form.closest('[data-drop]');
      if (!card) return;
      ['dragenter', 'dragover'].forEach((type) =>
        on(card, type, (event) => {
          event.preventDefault();
          card.classList.add('drop-target');
        }),
      );
      ['dragleave', 'drop'].forEach((type) =>
        on(card, type, () => card.classList.remove('drop-target')),
      );
      on(card, 'drop', (event) => {
        event.preventDefault();
        const file = event.dataTransfer?.files?.[0];
        if (!file || !file.type.startsWith('image/')) return;
        open(card.querySelector('form[data-upload]') ?? form, file);
      });
    });

    // Remove and restore change the library without needing a new page either.
    document.querySelectorAll('form[data-inplace]').forEach((form) => {
      on(form, 'submit', (event) => {
        event.preventDefault();
        void post(form, null);
      });
    });
  };

  wire();
})();

// The robot season is a view choice, not an upload: changing it reloads this team for that season.
// Delegated, because the picker is replaced in place when an upload swaps the editor's contents.
document.addEventListener('change', (event) => {
  const select = event.target?.closest?.('[data-season]');
  if (!select) return;
  const team = document.querySelector('.chip--team')?.textContent.trim();
  if (!team) return;
  window.location.search = `?team=${encodeURIComponent(team)}&season=${encodeURIComponent(select.value)}`;
});
</script>
<?php endif; ?>
</body>
</html>
