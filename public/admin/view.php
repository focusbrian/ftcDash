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
    background:rgba(4,7,5,.74); }
  .crop[hidden] { display:none; }
  .crop__panel { width:min(430px,100%); display:grid; gap:12px; padding:14px; border-radius:14px;
    border:1px solid var(--line-strong); background:var(--bg-raised); box-shadow:0 24px 60px #0007; }
  .crop__head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
  .crop__title { margin:2px 0 0; font-family:var(--display); font-size:18px; font-weight:600;
    letter-spacing:.02em; text-transform:uppercase; }
  .crop__stage { position:relative; width:100%; aspect-ratio:1; overflow:hidden; border-radius:10px;
    border:1px solid var(--line-strong); background:#050706; touch-action:none; cursor:grab; }
  /* A robot photo is stored 3:2, the shape the dashboard shows it in, so the whole robot fits. */
  .crop__stage[data-kind="robot"] { aspect-ratio:3 / 2; }
  .crop__stage:active { cursor:grabbing; }
  .crop__image { position:absolute; left:0; top:0; transform-origin:0 0; max-width:none;
    user-select:none; -webkit-user-drag:none; }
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
  .crop__zoom { display:flex; align-items:center; gap:10px; font-size:10px; font-weight:700;
    letter-spacing:.1em; text-transform:uppercase; color:var(--text-faint); }
  .crop__zoom input { flex:1; accent-color:var(--accent); }
  /* Cut out: a checkerboard behind the preview, so transparent really looks transparent. */
  .crop__stage--cut { background:repeating-conic-gradient(#20261f 0% 25%, #151a14 0% 50%) 0 0/16px 16px; }
  .crop__stage--cut .crop__grid { opacity:.5; }
  .crop__cut { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .crop__cut > span:first-child { font-size:10px; font-weight:700; letter-spacing:.1em;
    text-transform:uppercase; color:var(--text-faint); }
  .crop__seg { display:inline-flex; gap:6px; }
  .crop__seg button[aria-pressed="true"] { border-color:var(--accent-line);
    background:var(--accent-soft); color:var(--text); }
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
    <?php if ($notice !== null): ?>
      <p class="<?= $notice['tone'] === 'error' ? 'config__error' : 'config__note' ?>">
        <?= h($notice['message']) ?>
      </p>
    <?php endif; ?>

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

      <section class="config__panel">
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
          <form method="post">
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

      <section class="config__panel">
        <h2>Team</h2>
        <p class="config__hint">
          Search a team by number or name, then upload, replace or remove its images. Everything is
          re-encoded and scaled on the server — logos to fit 128 px, robot photos to fit 1024 px.
        </p>

        <div class="search">
          <label class="field__label" for="team-input">Team — number or name</label>
          <input class="field__control" type="text" id="team-input" autocomplete="off"
                 spellcheck="false" placeholder="10136, or start typing Frost Robo…"
                 value="<?= h((string) $editTeam) ?>">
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
                  <form class="asset__form" method="post">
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
                  <form class="asset__form" method="post">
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

      <section class="config__panel">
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
<!-- Framing a photo before it is sent: a phone shot is mostly background, and the stored file is a
     square, so the picker is followed by a crop step with drag-to-move and a zoom slider. -->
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
      <img class="crop__image" data-crop-image alt="">
      <canvas class="crop__image" data-crop-cut hidden></canvas>
      <span class="crop__grid"></span>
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
    <label class="crop__zoom">
      Zoom
      <input type="range" min="1" max="4" step="0.01" value="1" data-crop-zoom aria-label="Zoom">
    </label>
    <p class="crop__hint">Drag the photo to move it, and pinch or use the slider to zoom. The frame is
      what gets uploaded. <strong>Cut out</strong> removes the background in the browser and keeps the
      transparency in the PNG — robot photos default to the detailed 90 MB model because it holds on to
      motors and wheels, and each model downloads once.</p>
    <p class="crop__status" data-crop-status role="status"></p>
    <div class="crop__actions">
      <button type="button" class="button button--small button--ghost" data-crop-cancel>Cancel</button>
      <button type="button" class="button button--small" data-crop-use>Use photo</button>
    </div>
  </div>
</div>
<script>
// Team lookup against FTC Scout. Numbers are what the editor works with, so a pick navigates to it.
(() => {
  const ENDPOINT = 'https://api.ftcscout.org/graphql';
  const input = document.getElementById('team-input');
  const list = document.getElementById('suggest');
  const resolved = document.getElementById('resolved');
  if (!input || !list || !resolved) return;

  const SEARCH = 'query S($text: String!) { teamsSearch(searchText: $text) { number name schoolName } }';
  const LOOKUP = 'query L($number: Int!) { teamByNumber(number: $number) { number name schoolName } }';

  const ask = async (query, variables) => {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const payload = await response.json();
    if (payload.errors) throw new Error(payload.errors[0].message);
    return payload.data;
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

    timer = setTimeout(async () => {
      try {
        if (/^\d+$/.test(text)) {
          const data = await ask(LOOKUP, { number: Number(text) });
          if (mine !== seq) return;
          const team = data.teamByNumber;
          resolved.textContent = team ? describe(team) : 'No team with that number.';
          const label = document.querySelector('[data-team-name]');
          const school = document.querySelector('[data-team-school]');
          if (team && label) label.textContent = team.name;
          if (team && school) school.textContent = team.schoolName ? '· ' + team.schoolName : '';
          return;
        }
        const data = await ask(SEARCH, { text });
        if (mine !== seq) return;
        resolved.textContent = '';
        show(data.teamsSearch.slice(0, 8));
      } catch {
        if (mine !== seq) return;
        resolved.textContent = 'Could not reach FTC Scout — type the team number directly.';
        close();
      }
    }, 250);
  };

  input.addEventListener('input', schedule);
  input.addEventListener('focus', () => {
    if (!/^\d+$/.test(input.value.trim())) schedule();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!list.hidden) list.querySelector('button')?.click();
      else if (/^\d+$/.test(input.value.trim())) open(input.value.trim());
    }
  });
  document.addEventListener('click', (event) => {
    if (!list.contains(event.target) && event.target !== input) close();
  });

  // A page opened for a team already shows its name, so ask for it without touching the boxes.
  if (input.value.trim() !== '') schedule();
})();

// One image per form: a picked or photographed file is framed first, then sent straight away, like
// the browser-side editor does.
(() => {
  const forms = [...document.querySelectorAll('form[data-upload]')];
  if (forms.length === 0) return;

  /** Puts a file into a form's input and sends it. */
  const send = (form, file) => {
    const input = form.querySelector('input[type=file]');
    const label = form.querySelector('label.button');
    if (!input) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    if (label) label.textContent = 'Uploading…';
    form.submit();
  };

  // ---------- the crop step ----------
  const overlay = document.querySelector('[data-crop]');
  const stage = overlay?.querySelector('[data-crop-stage]');
  const picture = overlay?.querySelector('[data-crop-image]');
  const cutCanvas = overlay?.querySelector('[data-crop-cut]');
  const zoomInput = overlay?.querySelector('[data-crop-zoom]');
  const useButton = overlay?.querySelector('[data-crop-use]');
  const keepButton = overlay?.querySelector('[data-crop-keep]');
  const cutButton = overlay?.querySelector('[data-crop-cutout]');
  const status = overlay?.querySelector('[data-crop-status]');
  const cancels = [...(overlay?.querySelectorAll('[data-crop-cancel]') ?? [])];
  // The sizes lib.php keeps anyway, so nothing is resized twice on the way in. The robot's shape is
  // the 3:2 the dashboard draws it in, so the whole machine fits with no letterboxing.
  const TARGET = { logo: { w: 128, h: 128 }, robot: { w: 1024, h: 683 } };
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
      size: 320,
      mean: [0.485, 0.456, 0.406],
      spread: [0.229, 0.224, 0.225],
    },
    detailed: {
      file: new URL('../models/isnet-general-use-fp16.onnx', document.baseURI).href,
      fallback:
        'https://huggingface.co/chillenow/isnet-general-use-onnx/resolve/main/isnet-general-use-fp16.onnx',
      size: 1024,
      mean: [0.5, 0.5, 0.5],
      spread: [1, 1, 1],
    },
  };

  let job = null;
  /** One session per model, kept for the life of the page. */
  const sessions = new Map();

  const setStatus = (text) => {
    if (status) status.textContent = text;
  };

  const chosenModel = () => {
    const key = overlay?.querySelector('[data-crop-model]')?.value ?? 'fast';
    return { key, config: MODELS[key] ?? MODELS.fast };
  };

  /** What 'Use photo' crops from, and what the stage shows: the photo, or its cut-out copy. */
  const active = () => {
    if (!job) return null;
    if (job.cut && job.showCut && cutCanvas) {
      return {
        el: cutCanvas,
        width: job.cut.canvas.width,
        height: job.cut.canvas.height,
        ratio: job.cut.scale,
      };
    }
    return { el: picture, width: job.width, height: job.height, ratio: 1 };
  };

  const layout = () => {
    if (!job || !stage) return;
    const source = active();
    if (!source || !source.el) return;
    const frameW = stage.clientWidth || 1;
    const frameH = stage.clientHeight || 1;
    const unit = job.base * job.zoom;
    // The composite holds the same photo area at a smaller scale, so it lines up exactly.
    const width = (source.width / source.ratio) * unit;
    const height = (source.height / source.ratio) * unit;
    job.tx = Math.min(0, Math.max(frameW - width, job.tx));
    job.ty = Math.min(0, Math.max(frameH - height, job.ty));
    if (picture) picture.hidden = source.el !== picture;
    if (cutCanvas) cutCanvas.hidden = source.el !== cutCanvas;
    source.el.style.width = `${width}px`;
    source.el.style.height = `${height}px`;
    source.el.style.transform = `translate(${job.tx}px, ${job.ty}px)`;
  };

  /** The part of the photo inside the frame, in source pixels. */
  const frameRect = () => {
    if (!job || !stage) return null;
    const unit = job.base * job.zoom;
    return {
      x: -job.tx / unit,
      y: -job.ty / unit,
      w: (stage.clientWidth || 1) / unit,
      h: (stage.clientHeight || 1) / unit,
      unit,
    };
  };

  const close = () => {
    if (!job) return;
    URL.revokeObjectURL(job.url);
    job = null;
    if (overlay) overlay.hidden = true;
    stage?.classList.remove('crop__stage--cut');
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
        setStatus(
          url === config.fallback
            ? 'Downloading the detailed model — 90 MB, once per browser…'
            : 'Loading the model…',
        );
        return ort.InferenceSession.create(url, {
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
   * Runs the model over **the part of the photo inside the frame**, letterboxed into the model's
   * square input, and returns the photo with everything outside the subject knocked out inside that
   * frame. Feeding the model the frame rather than the whole photo is what keeps cables and thin
   * parts: a 2500 px photo squeezed into 1024 px loses them, a 1200 px frame does not.
   */
  const cutOut = async (current, key, config) => {
    const started = performance.now();
    const rect = frameRect();
    if (!rect) throw new Error('The frame is not ready yet.');
    const session = await loadSession(key, config);
    const ort = window.ort;
    const scale = Math.min(1, CUT_MAX / Math.max(current.width, current.height));
    const size = config.size;

    // Letterbox the frame into the model's square input, so nothing is stretched.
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

    const base = document.createElement('canvas');
    base.width = Math.max(1, Math.round(current.width * scale));
    base.height = Math.max(1, Math.round(current.height * scale));
    base.getContext('2d').drawImage(picture, 0, 0, base.width, base.height);

    // The mask, back onto the photo: only the frame's rectangle carries it, the rest stays clear.
    const composite = document.createElement('canvas');
    composite.width = base.width;
    composite.height = base.height;
    const canvasContext = composite.getContext('2d');
    canvasContext.drawImage(base, 0, 0);
    canvasContext.globalCompositeOperation = 'destination-in';
    canvasContext.drawImage(
      mask,
      dx,
      dy,
      drawnW,
      drawnH,
      rect.x * scale,
      rect.y * scale,
      rect.w * scale,
      rect.h * scale,
    );
    return {
      canvas: composite,
      scale,
      frame: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) },
      took: performance.now() - started,
      ran,
      model: key,
    };
  };

  const sameFrame = (cut) => {
    const rect = frameRect();
    if (!cut || !rect) return false;
    const frame = cut.frame;
    return (
      Math.abs(frame.x - rect.x) < 1 &&
      Math.abs(frame.y - rect.y) < 1 &&
      Math.abs(frame.w - rect.w) < 1 &&
      Math.abs(frame.h - rect.h) < 1
    );
  };

  const hasCrop = Boolean(overlay && stage && picture && zoomInput && useButton);

  // Robot photos need the 90 MB model to keep motors and wheels; logos are fine with the small one.
  // Remember an explicit pick per kind so it does not snap back on the next photo.
  const modelPicks = { logo: 'fast', robot: 'detailed' };

  const open = (form, file) => {
    if (!hasCrop || overlay === null || stage === null || picture === null || zoomInput === null) {
      send(form, file);
      return;
    }
    if (!file.type.startsWith('image/')) {
      send(form, file);
      return;
    }

    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      if (!probe.naturalWidth || !probe.naturalHeight) {
        URL.revokeObjectURL(url);
        send(form, file);
        return;
      }
      close();
      job = {
        form,
        file,
        url,
        width: probe.naturalWidth,
        height: probe.naturalHeight,
        base: 1,
        zoom: 1,
        tx: 0,
        ty: 0,
        cut: null,
        showCut: false,
        busy: false,
      };
      picture.src = url;
      picture.hidden = false;
      if (cutCanvas) cutCanvas.hidden = true;
      zoomInput.value = '1';
      const kind = form.querySelector('input[name=kind]')?.value === 'logo' ? 'logo' : 'robot';
      if (stage) stage.dataset.kind = kind;
      const modelSelect = overlay?.querySelector('[data-crop-model]');
      if (modelSelect) modelSelect.value = modelPicks[kind];
      keepButton?.setAttribute('aria-pressed', 'true');
      cutButton?.setAttribute('aria-pressed', 'false');
      if (cutButton) cutButton.disabled = false;
      setStatus('');
      overlay.hidden = false;
      // The stage has to be on screen before the cover scale can be measured.
      requestAnimationFrame(() => {
        if (!job || !stage) return;
        const frameW = stage.clientWidth || 1;
        const frameH = stage.clientHeight || 1;
        job.base = Math.max(frameW / job.width, frameH / job.height);
        job.tx = (frameW - job.width * job.base) / 2;
        job.ty = (frameH - job.height * job.base) / 2;
        layout();
      });
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      send(form, file);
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
    setStatus(job.cut ? 'Showing the original photo — the cut-out is one press away.' : '');
    layout();
  });

  /** Runs the model for the frame as it stands now and shows it in the stage. */
  const showCut = async (current) => {
    const { key, config } = chosenModel();
    const fresh = !sessions.has(key);
    setStatus(
      fresh
        ? config.fallback
          ? 'Preparing the detailed model — 90 MB, once per browser…'
          : 'Preparing the cut-out model — 4.6 MB, once per browser…'
        : 'Cutting out the frame…',
    );
    current.cut = await cutOut(current, key, config);
    if (job !== current) return;
    if (cutCanvas) {
      // The stage draws from this element, so it needs the composite's dimensions and pixels.
      const composite = current.cut.canvas;
      if (cutCanvas.width !== composite.width) cutCanvas.width = composite.width;
      if (cutCanvas.height !== composite.height) cutCanvas.height = composite.height;
      const context = cutCanvas.getContext('2d');
      context.clearRect(0, 0, cutCanvas.width, cutCanvas.height);
      context.drawImage(composite, 0, 0);
    }
    current.showCut = true;
    stage?.classList.add('crop__stage--cut');
    cutButton?.setAttribute('aria-pressed', 'true');
    keepButton?.setAttribute('aria-pressed', 'false');
    layout();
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
    layout();
  });

  // Dragging moves the photo under the frame; the pointer capture keeps the drag with the stage.
  let drag = null;
  stage?.addEventListener('pointerdown', (event) => {
    if (!job) return;
    drag = { x: event.clientX, y: event.clientY, tx: job.tx, ty: job.ty };
    stage.setPointerCapture(event.pointerId);
  });
  stage?.addEventListener('pointermove', (event) => {
    if (!drag || !job) return;
    job.tx = drag.tx + (event.clientX - drag.x);
    job.ty = drag.ty + (event.clientY - drag.y);
    layout();
  });
  ['pointerup', 'pointercancel'].forEach((type) =>
    stage?.addEventListener(type, () => {
      drag = null;
      if (job && job.cut && !sameFrame(job.cut)) dropCut();
    }),
  );

  zoomInput?.addEventListener('input', () => {
    if (!job || !stage) return;
    const frameW = stage.clientWidth || 1;
    const frameH = stage.clientHeight || 1;
    const centreX = frameW / 2;
    const centreY = frameH / 2;
    // Keep whatever sits in the middle of the frame in the middle while the zoom changes.
    const before = job.base * job.zoom;
    const sourceX = (centreX - job.tx) / before;
    const sourceY = (centreY - job.ty) / before;
    job.zoom = Number(zoomInput.value) || 1;
    const after = job.base * job.zoom;
    job.tx = centreX - sourceX * after;
    job.ty = centreY - sourceY * after;
    if (job.cut && !sameFrame(job.cut)) dropCut();
    layout();
  });

  /** The frame moved, so the mask no longer describes what is inside it. */
  const dropCut = () => {
    if (!job) return;
    job.cut = null;
    job.showCut = false;
    stage?.classList.remove('crop__stage--cut');
    keepButton?.setAttribute('aria-pressed', 'true');
    cutButton?.setAttribute('aria-pressed', 'false');
    setStatus('The frame moved — press Cut out again to cut the new one.');
    layout();
  };

  useButton?.addEventListener('click', async () => {
    if (!job || !stage) return;
    if (job.showCut && job.cut && !sameFrame(job.cut)) dropCut();
    const source = active();
    if (!source || !source.el) return;
    const form = job.form;
    const file = job.file;
    const frameW = stage.clientWidth || 1;
    const frameH = stage.clientHeight || 1;
    const unit = job.base * job.zoom;
    const ratio = source.ratio;
    const regionW = (frameW / unit) * ratio;
    const regionH = (frameH / unit) * ratio;
    const kind = form.querySelector('input[name=kind]')?.value ?? 'robot';
    const target = TARGET[kind] ?? TARGET.robot;
    // A cut-out is only worth having if it stays transparent, so it is always a PNG.
    const type = source.ratio === 1 && !ALPHA.test(file.type) ? 'image/jpeg' : 'image/png';

    const canvas = document.createElement('canvas');
    canvas.width = target.w;
    canvas.height = target.h;
    const context = canvas.getContext('2d');
    if (!context) {
      close();
      send(form, file);
      return;
    }
    if (type === 'image/jpeg') {
      // JPEG has no alpha channel, so a cropped photo gets the app's backing colour.
      context.fillStyle = '#1e2023';
      context.fillRect(0, 0, target.w, target.h);
    }
    context.drawImage(
      source.el,
      (-job.tx / unit) * ratio,
      (-job.ty / unit) * ratio,
      regionW,
      regionH,
      0,
      0,
      target.w,
      target.h,
    );

    canvas.toBlob(
      (blob) => {
        close();
        if (!blob) {
          send(form, file);
          return;
        }
        send(form, new File([blob], type === 'image/png' ? 'crop.png' : 'crop.jpg', { type }));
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
  const boundCards = new WeakSet();
  forms.forEach((form) => {
    const input = form.querySelector('input[type=file]');
    if (!input) return;

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      open(form, file);
    });

    // Dropping onto the card fills the card's first form, then goes through the same crop step.
    const card = form.closest('[data-drop]');
    if (!card || boundCards.has(card)) return;
    boundCards.add(card);
    ['dragenter', 'dragover'].forEach((type) =>
      card.addEventListener(type, (event) => {
        event.preventDefault();
        card.classList.add('drop-target');
      }),
    );
    ['dragleave', 'drop'].forEach((type) =>
      card.addEventListener(type, () => card.classList.remove('drop-target')),
    );
    card.addEventListener('drop', (event) => {
      event.preventDefault();
      const file = event.dataTransfer?.files?.[0];
      if (!file || !file.type.startsWith('image/')) return;
      open(card.querySelector('form[data-upload]') ?? form, file);
    });
  });
})();

// The robot season is a view choice, not an upload: changing it reloads this team for that season.
(() => {
  const select = document.querySelector('[data-season]');
  if (!select) return;
  select.addEventListener('change', () => {
    const team = document.querySelector('.chip--team')?.textContent.trim();
    if (!team) return;
    window.location.search = `?team=${encodeURIComponent(team)}&season=${encodeURIComponent(select.value)}`;
  });
})();
</script>
<?php endif; ?>
</body>
</html>
