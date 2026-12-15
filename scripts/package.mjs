import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Builds the static site and zips the *contents* of dist/ — the shape a cPanel host wants.
 *
 *   node scripts/package.mjs                      → domain root, ftcdash-site.zip
 *   node scripts/package.mjs --base=/ftcdash/     → served from a folder
 *   node scripts/package.mjs --out=../upload.zip  → different archive name/location
 */

/**
 * Bundle names that a host cache may still be serving an index.html for. InMotion puts an nginx
 * proxy in front of Apache and keeps answering `/` from its cache, so a visitor can load a page built
 * before the last deploy — and that page only ever asks for the bundle name it was built with.
 * Shipping the current bundle under those names means those visitors still run the current code.
 *
 * This list has to grow: every deploy that changes the hash strands whoever cached the previous
 * index.html, so the name it asked for must join the list. `index-FsUMZYnF.js` predates the scouting
 * tool, which is why a stale page showed no `#/scouting` at all. Drop an entry once the host cache has
 * been purged and no browser is plausibly still holding that page.
 */
const LEGACY_BUNDLES = [
  'index-FsUMZYnF.js',
  'index-B8b5_PfR.js',
  'index-6IMxy0BL.js',
  'index-La4ORkgL.js',
  'index-WEGDlOnr.js',
  'index-B8nyX3NE.js',
  'index-Dv8EGi-S.js',
  'index-DCCUtOtG.js',
  'index-Cdtl0yWR.js',
  'index-YIBJI0oN.js',
  'index-gkfnEnM0.js',
  'index-D8-OtSL3.js',
  'index-DfQiB_tN.js',
  'index-CnycU6Qb.js',
  'index-D-2-berR.js',
  'index-BkBO3ZUq.js',
  'index-CUTizgFL.js',
  'index-B4XMFx3n.js',
  'index-D6unHC2o.js',
  'index-k2zLuy53.js',
  'index-DuQQdUBA.js',
  'index-PLDyVrg1.js',
  'index-s-bsUjGv.js',
  'index-Dpdomg5u.js',
  'index-CanecCch.js',
  'index-BXYajeyW.js',
  'index-DfTdUekK.js',
  'index-DQcb07Zz.js',
  'index-B-knb--B.js',
  'index-Cg6PhViJ.js',
  'index-ClB6bhdC.js',
  'index-JwPTAG-b.js',
];

/** The same trap for the stylesheet: an old page asks for the old CSS name, which still exists. */
const LEGACY_STYLES = [
  'index-DFPNDh6-.css',
  'index-BkuaOjVe.css',
  'index-CdmDJrsK.css',
  'index-BdP4e5Gh.css',
  'index-BvdindNF.css',
  'index-TTW_1riz.css',
  'index-BwiReHQ-.css',
  'index-CftyRxSN.css',
  'index-CXgd5Jv1.css',
  'index-Cbnxks_V.css',
  'index-BJaABMAE.css',
  'index-DMBDA8HH.css',
  'index-lZT2gbVp.css',
  'index-CHQOezQS.css',
  'index-CJlZHOS9.css',
  'index-ioi45Vzg.css',
  'index-Dktx-Jsn.css',
  'index-Dv9WV2jN.css',
  'index-CTeVxshg.css',
  'index-Dqcl2bZj.css',
  'index-xFZ2Jk26.css',
];

function arg(name) {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
}

const base = arg('base') ?? '/';
const outArg = arg('out');
const withAssets = process.argv.includes('--with-assets');

if (!base.startsWith('/') || !base.endsWith('/')) {
  console.error(`--base must start and end with "/" (got "${base}"). Use "/" for a domain root.`);
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = outArg ? resolve(process.cwd(), outArg) : join(root, 'ftcdash-site.zip');

function run(command, options = {}) {
  const result = spawnSync(command, { cwd: root, stdio: 'inherit', shell: true, ...options });
  if (result.status !== 0) {
    console.error(`\nCommand failed: ${command}`);
    process.exit(result.status ?? 1);
  }
}

console.log(`Building for base path ${base} …`);
run('npm run build', { env: { ...process.env, BASE_PATH: base } });

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html is missing — the build did not produce a site.');
  process.exit(1);
}

// The one thing that silently breaks a sub-folder deploy is a base path that does not match.
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const referenced = /src="([^"]*\/assets\/)/.exec(html)?.[1] ?? null;
if (referenced && !referenced.startsWith(base)) {
  console.error(`index.html points at ${referenced}, which is not under ${base}.`);
  process.exit(1);
}

// On a PHP host the admin page owns shared-assets.json, so shipping the committed copy would wipe
// the library on every deploy. Keep it only when asked for.
const manifest = join(dist, 'shared-assets.json');
if (existsSync(manifest)) {
  if (withAssets) {
    console.log('Including shared-assets.json from the repo (--with-assets).');
  } else {
    rmSync(manifest);
    console.log('Leaving shared-assets.json out — the PHP admin page keeps its own copy on the server.');
  }
}

// The same for the livestreams the admin has pinned: the server's file is the one /admin/ writes,
// and the repo only holds an empty seed to get a fresh install started.
const livestreams = join(dist, 'livestreams.json');
if (existsSync(livestreams)) {
  rmSync(livestreams);
  console.log('Leaving livestreams.json out — the PHP admin page writes its own copy on the server.');
}

const entryScript = readdirSync(join(dist, 'assets')).find((name) => /^index-.+\.js$/.test(name));
if (entryScript && LEGACY_BUNDLES.length > 0) {
  for (const legacy of LEGACY_BUNDLES) {
    if (legacy === entryScript) continue;
    copyFileSync(join(dist, 'assets', entryScript), join(dist, 'assets', legacy));
    console.log(`Also shipped ${entryScript} as ${legacy}, for pages a host cache still serves.`);
  }
}

const entryStyle = readdirSync(join(dist, 'assets')).find((name) => /^index-.+\.css$/.test(name));
if (entryStyle && LEGACY_STYLES.length > 0) {
  for (const legacy of LEGACY_STYLES) {
    if (legacy === entryStyle) continue;
    copyFileSync(join(dist, 'assets', entryStyle), join(dist, 'assets', legacy));
    console.log(`Also shipped ${entryStyle} as ${legacy}, for the same stale pages.`);
  }
}

/**
 * An alias is rewritten under the same name on every deploy, so it can never be cached: a browser
 * (or proxy) holding the copy from an earlier deploy runs that deploy's code for a year, which is
 * how a page ends up without the shared logo and robot library even though the files are there.
 * `.htaccess` caches everything in assets/ as immutable; this block overrides that for the aliases.
 */
const aliasNames = [...LEGACY_BUNDLES, ...LEGACY_STYLES];
const htaccess = join(dist, '.htaccess');
if (aliasNames.length > 0 && existsSync(htaccess)) {
  const pattern = aliasNames.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  appendFileSync(
    htaccess,
    [
      '',
      '# Written by scripts/package.mjs: the bundles above are also shipped under older names, and',
      '# those names are reused by every deploy, so they must never be served from a cache.',
      '<IfModule mod_headers.c>',
      `  <FilesMatch "^(${pattern})$">`,
      '    Header set Cache-Control "no-cache"',
      '    Header set X-Accel-Expires "0"',
      '  </FilesMatch>',
      '</IfModule>',
      '',
    ].join('\n'),
  );
  console.log(`Marked ${aliasNames.length} legacy asset names as no-cache in .htaccess.`);
}

rmSync(out, { force: true });
const win = process.platform === 'win32';
if (win) {
  run(
    `powershell -NoProfile -Command "Compress-Archive -Path '${join(dist, '*')}' -DestinationPath '${out}' -Force"`,
  );
} else {
  run(`zip -r -q "${out}" .`, { cwd: dist });
}

const entries = win ? listZip(out) : listFiles(dist);
const bytes = statSync(out).size;

// Belt and braces: a manifest in the archive replaces the live library on the host, so refuse to
// hand over a zip that carries one unless it was explicitly asked for.
if (!withAssets && entries.some((entry) => entry.replace(/\\/g, '/').endsWith('shared-assets.json'))) {
  rmSync(out, { force: true });
  console.error('\nshared-assets.json ended up in the archive. Uploading it would replace the live library.');
  process.exit(1);
}

if (entries.some((entry) => entry.replace(/\\/g, '/').endsWith('livestreams.json'))) {
  rmSync(out, { force: true });
  console.error('\nlivestreams.json ended up in the archive. Uploading it would replace the pinned streams.');
  process.exit(1);
}

console.log(`\nPackaged ${entries.length} files into ${out}`);
console.log(`  ${(bytes / 1024).toFixed(1)} KB`);
for (const entry of entries) console.log(`  ${entry}`);
if (!entries.some((entry) => entry.includes('.htaccess'))) {
  console.log('\nNote: .htaccess is missing from the archive — check your zip tool keeps dotfiles.');
}
console.log(
  `\nUpload it to ${base === '/' ? 'public_html' : `the "${base}" folder`}, extract it there, then delete the archive.`,
);
console.log('Then open /admin/ on the site to add logos and robot photos (PHP hosts only).');

function listZip(archive) {
  const command =
    'Add-Type -AssemblyName System.IO.Compression.FileSystem; ' +
    `[System.IO.Compression.ZipFile]::OpenRead('${archive}').Entries | ForEach-Object { $_.FullName }`;
  const result = spawnSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
  return (result.stdout ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function listFiles(dir) {
  const walk = (current) =>
    readdirSync(current).flatMap((name) => {
      const full = join(current, name);
      return statSync(full).isDirectory() ? walk(full) : [full.slice(dir.length + 1).replace(/\\/g, '/')];
    });
  return walk(dir);
}
