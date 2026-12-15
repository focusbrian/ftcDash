<?php
declare(strict_types=1);

/**
 * Server-side asset library for the InMotion/cPanel deployment.
 *
 * It writes the same shared-assets.json the static admin (#/admin) produces, but stores the images
 * as files under media/ and references them by path, so the manifest stays small and the browser can
 * cache each image. Nothing here runs on GitHub Pages — there the committed JSON file is used.
 */

const FTC_MANIFEST = 'shared-assets.json';
const FTC_TEAM_PATTERN = '/^\d{1,6}$/';
const FTC_KINDS = ['logo', 'robot'];
const FTC_MAX_UPLOAD = 8 * 1024 * 1024;
/** Logos draw at 26 CSS px and robots at ~190, so these boxes cover 4× density without waste. */
const FTC_MAX_BOX = ['logo' => 128, 'robot' => 1024];

function ftc_root(): string
{
    return dirname(__DIR__);
}

function ftc_data_dir(): string
{
    return __DIR__ . '/data';
}

function ftc_media_dir(): string
{
    return ftc_root() . '/media';
}

function ftc_manifest_path(): string
{
    return ftc_root() . '/' . FTC_MANIFEST;
}

function ftc_config_path(): string
{
    return ftc_data_dir() . '/config.php';
}

/** Writes next to the target and renames, so a half-written file is never served. */
function ftc_put(string $path, string $contents): void
{
    $dir = dirname($path);
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) {
        throw new RuntimeException('Could not create ' . basename($dir) . '/.');
    }
    $tmp = $path . '.tmp';
    if (@file_put_contents($tmp, $contents, LOCK_EX) === false) {
        throw new RuntimeException('Could not write ' . basename($path) . ' — check folder permissions.');
    }
    if (!@rename($tmp, $path)) {
        @unlink($tmp);
        throw new RuntimeException('Could not replace ' . basename($path) . '.');
    }
}

/** @return array{hash: string, created: string}|null */
function ftc_config(): ?array
{
    if (!is_file(ftc_config_path())) {
        return null;
    }
    /** @noinspection PhpIncludeInspection */
    $config = include ftc_config_path();
    return is_array($config) && isset($config['hash']) ? $config : null;
}

function ftc_set_password(string $password): void
{
    $config = ['hash' => password_hash($password, PASSWORD_DEFAULT), 'created' => gmdate('c')];
    $php = "<?php\n// Written by admin/index.php - keep this folder out of the web and out of git.\n"
        . 'return ' . var_export($config, true) . ";\n";
    ftc_put(ftc_config_path(), $php);
}

/** Reads the manifest as a teams map, accepting either the envelope or a bare map. */
function ftc_teams(): array
{
    $path = ftc_manifest_path();
    if (!is_file($path)) {
        return [];
    }
    $decoded = json_decode((string) @file_get_contents($path), true);
    if (!is_array($decoded)) {
        return [];
    }
    $teams = $decoded['teams'] ?? $decoded;
    return is_array($teams) ? $teams : [];
}

function ftc_save_teams(array $teams): void
{
    ftc_put(ftc_manifest_path(), ftc_encode_library($teams));
}

/** The manifest as the dashboard reads it, so the published file and the private copy never drift. */
function ftc_encode_library(array $teams): string
{
    ksort($teams, SORT_NUMERIC);
    $payload = [
        'app' => 'ftcdash',
        'version' => 1,
        'exportedAt' => gmdate('c'),
        'teams' => (object) $teams,
    ];
    $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        throw new RuntimeException('Could not encode the manifest.');
    }
    return $json . "\n";
}

/**
 * The library as this page last saved it. It lives in admin/data/, which deploys never ship, so a
 * build that replaces shared-assets.json with the repo's empty seed cannot take the library with it.
 */
function ftc_library_path(): string
{
    return ftc_data_dir() . '/library.json';
}

function ftc_remember_library(array $teams): void
{
    ftc_put(ftc_library_path(), ftc_encode_library($teams));
}

/** The remembered library, or [] before this page has ever saved anything. */
function ftc_saved_library(): array
{
    $path = ftc_library_path();
    if (!is_file($path)) {
        return [];
    }
    $decoded = json_decode((string) @file_get_contents($path), true);
    if (!is_array($decoded)) {
        return [];
    }
    $teams = $decoded['teams'] ?? $decoded;
    return is_array($teams) ? $teams : [];
}

/**
 * Fills gaps in $base from $extra: an image the manifest lost comes back, while whatever it already
 * lists is left alone. Used to republish the remembered library over a replaced manifest.
 */
function ftc_merge_libraries(array $base, array $extra): array
{
    foreach ($extra as $team => $entry) {
        if (!is_array($entry)) {
            continue;
        }
        $key = (string) $team;
        $current = is_array($base[$key] ?? null) ? $base[$key] : [];
        $merged = $current;

        if (!is_string($current['logo'] ?? null) && is_string($entry['logo'] ?? null)) {
            $merged['logo'] = $entry['logo'];
        }
        if (!is_string($current['robot'] ?? null) && is_string($entry['robot'] ?? null)) {
            $merged['robot'] = $entry['robot'];
        }
        foreach (is_array($entry['robots'] ?? null) ? $entry['robots'] : [] as $season => $path) {
            if (is_string($path) && !is_string($current['robots'][$season] ?? null)) {
                $merged['robots'] = is_array($merged['robots'] ?? null) ? $merged['robots'] : [];
                $merged['robots'][$season] = $path;
            }
        }

        if ($merged !== []) {
            $base[$key] = $merged;
        }
    }
    ksort($base, SORT_NUMERIC);
    return $base;
}

/**
 * Images in media/ that no library entry points at — what a deploy that replaced the manifest
 * leaves behind. The newest file wins when a slot has more than one.
 *
 * @return array<string, array{team: string, kind: string, season: ?int, path: string, at: int}>
 */
function ftc_unlisted_images(array $teams): array
{
    $listed = [];
    foreach ($teams as $entry) {
        if (!is_array($entry)) {
            continue;
        }
        foreach (ftc_team_images($entry) as $image) {
            $listed[$image['path']] = true;
        }
    }

    $found = [];
    foreach (glob(ftc_media_dir() . '/*') ?: [] as $file) {
        // Names written by ftc_store_image(): <team>-<kind>[-<season>]-<random>.<png|jpg>
        if (!preg_match('/^(\d{1,6})-(logo|robot)(?:-(\d{4}))?-[0-9a-f]{8}\.(?:png|jpg)$/i', basename($file), $parts)) {
            continue;
        }
        $path = 'media/' . basename($file);
        if (isset($listed[$path])) {
            continue;
        }

        $season = ($parts[3] ?? '') === '' ? null : (int) $parts[3];
        $key = $parts[1] . '|' . $parts[2] . '|' . ($season ?? '');
        $at = (int) @filemtime($file);
        if (!isset($found[$key]) || $found[$key]['at'] < $at) {
            $found[$key] = ['team' => $parts[1], 'kind' => strtolower($parts[2]), 'season' => $season, 'path' => $path, 'at' => $at];
        }
    }

    return $found;
}

/**
 * The unlisted images that would actually fill an empty slot, so offering a restore always changes
 * something. A second file for a filled slot is a leftover, not something to adopt.
 */
function ftc_restorable_images(array $teams, array $images): array
{
    return array_filter($images, static function (array $image) use ($teams): bool {
        $entry = $teams[$image['team']] ?? null;
        if (!is_array($entry)) {
            return true;
        }
        if ($image['kind'] === 'logo') {
            return !is_string($entry['logo'] ?? null);
        }
        if ($image['season'] === null) {
            return !is_string($entry['robot'] ?? null);
        }
        return !is_string($entry['robots'][(string) $image['season']] ?? null);
    });
}

/** Adds unlisted media images back into the library, leaving every slot that is already filled. */
function ftc_adopt_images(array $teams, array $images): array
{
    foreach ($images as $image) {
        $team = $image['team'];
        $entry = is_array($teams[$team] ?? null) ? $teams[$team] : [];

        if ($image['kind'] === 'logo') {
            if (!is_string($entry['logo'] ?? null)) {
                $entry['logo'] = $image['path'];
            }
        } elseif ($image['season'] === null) {
            if (!is_string($entry['robot'] ?? null)) {
                $entry['robot'] = $image['path'];
            }
        } else {
            $season = (string) $image['season'];
            $robots = is_array($entry['robots'] ?? null) ? $entry['robots'] : [];
            if (!is_string($robots[$season] ?? null)) {
                $robots[$season] = $image['path'];
            }
            $entry['robots'] = $robots;
        }

        $teams[$team] = $entry;
    }
    ksort($teams, SORT_NUMERIC);
    return $teams;
}

/**
 * Whether a manifest value is safe to render in an <img src>. Mirrors the browser's rule: an image
 * data URL, an http(s) URL, or a relative path - never another scheme (javascript:, blob:, ...).
 */
function ftc_is_image_source(string $value): bool
{
    $value = trim($value);
    if ($value === '') {
        return false;
    }
    if (stripos($value, 'data:') === 0) {
        return stripos($value, 'data:image/') === 0;
    }
    return preg_match('~^[a-z][a-z0-9+.-]*:~i', $value) !== 1;
}

function ftc_format_bytes(int $bytes): string
{
    if ($bytes >= 1024 * 1024) {
        return number_format($bytes / (1024 * 1024), 1) . ' MB';
    }
    if ($bytes >= 1024) {
        return number_format($bytes / 1024, 0) . ' KB';
    }
    return $bytes . ' B';
}

function ftc_season_now(): int
{
    // FTC seasons are named for the calendar year the game launches (Sept-Apr).
    return (int) date('n') >= 8 ? (int) date('Y') : (int) date('Y') - 1;
}

/**
 * Game names by launch year, so the season picker reads "2025–26 · Decode" instead of a bare year.
 * FTC Scout has no season-name field, and a season it does not list yet still gets its year range.
 */
const FTC_GAMES = [
    2019 => 'Skystone',
    2020 => 'Ultimate Goal',
    2021 => 'Freight Frenzy',
    2022 => 'Power Play',
    2023 => 'CenterStage',
    2024 => 'Into the Deep',
    2025 => 'Decode',
];

function ftc_season_label(int $season): string
{
    $range = $season . '–' . str_pad((string) (($season + 1) % 100), 2, '0', STR_PAD_LEFT);
    $game = FTC_GAMES[$season] ?? null;
    return $game === null ? $range : $range . ' · ' . $game;
}

/**
 * Re-encodes an upload through GD (which also strips anything hidden in the file) and stores it
 * under media/. Returns the path to record in the manifest, relative to the site root.
 *
 * @param array{name?: string, tmp_name?: string, error?: int, size?: int} $file
 */
function ftc_store_image(array $file, string $team, string $kind, ?int $season): string
{
    $error = $file['error'] ?? UPLOAD_ERR_NO_FILE;
    if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE) {
        throw new RuntimeException('That image is larger than the server accepts (8 MB).');
    }
    if ($error !== UPLOAD_ERR_OK) {
        throw new RuntimeException('No image arrived - pick a file and try again.');
    }
    if (($file['size'] ?? 0) > FTC_MAX_UPLOAD) {
        throw new RuntimeException('That image is larger than 8 MB.');
    }
    $tmp = (string) ($file['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp)) {
        throw new RuntimeException('That upload could not be verified.');
    }
    if (!function_exists('imagecreatefromstring')) {
        throw new RuntimeException('This server has no GD extension, so images cannot be processed.');
    }

    $info = @getimagesize($tmp);
    $mime = is_array($info) ? ($info['mime'] ?? '') : '';
    $extensions = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp', 'image/gif' => 'gif'];
    if (!isset($extensions[$mime])) {
        throw new RuntimeException('Use a PNG, JPEG, WebP or GIF image.');
    }

    $source = @imagecreatefromstring((string) file_get_contents($tmp));
    if ($source === false) {
        throw new RuntimeException('That image could not be read.');
    }

    $width = imagesx($source);
    $height = imagesy($source);
    $box = FTC_MAX_BOX[$kind] ?? FTC_MAX_BOX['robot'];
    $scale = min(1.0, $box / max($width, $height, 1));
    $targetWidth = max(1, (int) round($width * $scale));
    $targetHeight = max(1, (int) round($height * $scale));

    if ($targetWidth !== $width || $targetHeight !== $height) {
        $scaled = imagescale($source, $targetWidth, $targetHeight, IMG_BILINEAR_FIXED);
        if ($scaled !== false) {
            imagedestroy($source);
            $source = $scaled;
        }
    }

    // Transparency survives for the formats that carry it; JPEG stays JPEG to keep photos small.
    $keepAlpha = $mime !== 'image/jpeg';
    if ($keepAlpha) {
        imagealphablending($source, false);
        imagesavealpha($source, true);
    }

    ob_start();
    if ($keepAlpha) {
        imagepng($source, null, 6);
        $extension = 'png';
    } else {
        imagejpeg($source, null, 85);
        $extension = 'jpg';
    }
    $binary = (string) ob_get_clean();
    imagedestroy($source);

    if ($binary === '') {
        throw new RuntimeException('That image could not be encoded.');
    }

    $name = $team . '-' . $kind . ($season !== null ? '-' . $season : '') . '-' . bin2hex(random_bytes(4)) . '.' . $extension;
    $target = ftc_media_dir() . '/' . $name;
    if (@file_put_contents($target, $binary) === false) {
        throw new RuntimeException('Could not save the image - check that media/ is writable.');
    }

    return 'media/' . $name;
}

/** Deletes a stored image, but only one this library owns (a path inside media/). */
function ftc_delete_image(string $relative): void
{
    if (!str_starts_with($relative, 'media/')) {
        return;
    }
    $media = realpath(ftc_media_dir());
    $file = realpath(ftc_root() . '/' . $relative);
    if ($media === false || $file === false || !str_starts_with($file, $media . DIRECTORY_SEPARATOR)) {
        return;
    }
    @unlink($file);
}

/**
 * Images the manifest records for one team.
 *
 * @return list<array{label: string, path: string, kind: string, season: string}>
 */
function ftc_team_images(array $entry): array
{
    $images = [];
    if (isset($entry['logo']) && is_string($entry['logo'])) {
        $images[] = ['label' => 'logo', 'path' => $entry['logo'], 'kind' => 'logo', 'season' => ''];
    }
    if (isset($entry['robot']) && is_string($entry['robot'])) {
        $images[] = ['label' => 'robot · every season', 'path' => $entry['robot'], 'kind' => 'robot', 'season' => ''];
    }
    foreach (($entry['robots'] ?? []) as $season => $path) {
        if (is_string($path)) {
            $images[] = ['label' => 'robot · ' . $season, 'path' => $path, 'kind' => 'robot', 'season' => (string) $season];
        }
    }
    return $images;
}

/** @return array{0: int, 1: int} image count and bytes on disk */
function ftc_count_images(array $teams): array
{
    $count = 0;
    $bytes = 0;
    foreach ($teams as $entry) {
        if (!is_array($entry)) {
            continue;
        }
        foreach (ftc_team_images($entry) as $image) {
            $count++;
            if (str_starts_with($image['path'], 'media/')) {
                $size = @filesize(ftc_root() . '/' . $image['path']);
                if ($size !== false) {
                    $bytes += $size;
                }
            }
        }
    }
    return [$count, $bytes];
}

/**
 * Streams the stored images as a zip, named the way a human expects: `<team>/logo.png`,
 * `<team>/robot-<season>.png`, and anything in media/ that the library does not reference under
 * `unlisted/`. Ends the request, so nothing else is sent.
 */
function ftc_send_library_zip(array $teams): void
{
    if (!class_exists('ZipArchive')) {
        throw new RuntimeException('This host has no zip extension, so the images cannot be bundled.');
    }

    $zipPath = (string) tempnam(sys_get_temp_dir(), 'ftcdash');
    $zip = new ZipArchive();
    if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
        @unlink($zipPath);
        throw new RuntimeException('Could not build the zip file.');
    }

    $added = 0;
    $used = [];
    foreach ($teams as $team => $entry) {
        if (!is_array($entry)) {
            continue;
        }
        foreach (ftc_team_images($entry) as $image) {
            $path = (string) $image['path'];
            if (!str_starts_with($path, 'media/')) {
                continue;
            }
            $file = ftc_root() . '/' . $path;
            if (!is_file($file)) {
                continue;
            }
            $used[$path] = true;
            $extension = strtolower((string) pathinfo($file, PATHINFO_EXTENSION));
            $name = $image['kind'] === 'logo'
                ? 'logo.' . $extension
                : ($image['season'] === ''
                    ? 'robot.' . $extension
                    : 'robot-' . $image['season'] . '.' . $extension);
            $zip->addFile($file, $team . '/' . $name);
            $added++;
        }
    }

    // Anything in media/ the manifest has forgotten still belongs to somebody, so it travels too.
    foreach ((array) glob(ftc_media_dir() . '/*') as $file) {
        $name = basename((string) $file);
        if (!is_file((string) $file) || isset($used['media/' . $name])) {
            continue;
        }
        if (!preg_match('/\.(png|jpe?g|webp|gif)$/i', $name)) {
            continue;
        }
        $zip->addFile((string) $file, 'unlisted/' . $name);
        $added++;
    }

    $zip->close();

    if ($added === 0) {
        @unlink($zipPath);
        throw new RuntimeException('There are no images to download yet.');
    }

    $filename = 'ftcdash-images-' . gmdate('Y-m-d') . '.zip';
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    header('Content-Length: ' . (string) filesize($zipPath));
    header('Cache-Control: no-store');
    readfile($zipPath);
    @unlink($zipPath);
    exit;
}

/**
 * Event livestreams pinned by the admin: which broadcast each day of an event was played in, and the
 * point in the video at which one of its matches began. The dashboard reads `livestreams.json` from
 * the site root and places every other match of that day by its own clock against the anchor's, so a
 * two-day event (two broadcasts, one link each) is covered by one pin per day.
 */
const FTC_STREAMS = 'livestreams.json';

function ftc_streams_path(): string
{
    return ftc_root() . '/' . FTC_STREAMS;
}

/** The pins as this page last saved them — deploys never ship admin/data/. */
function ftc_streams_memory_path(): string
{
    return ftc_data_dir() . '/streams.json';
}

/** @return array<string, list<array{day: string, url: string, offsetSeconds: int, matchId: int, matchStart: string}>> */
function ftc_streams(): array
{
    $path = ftc_streams_path();
    if (!is_file($path)) {
        return [];
    }
    $decoded = json_decode((string) @file_get_contents($path), true);
    if (!is_array($decoded)) {
        return [];
    }
    $events = $decoded['events'] ?? $decoded;
    if (!is_array($events)) {
        return [];
    }
    $kept = [];
    foreach ($events as $key => $pins) {
        if (!is_array($pins)) {
            continue;
        }
        $clean = array_values(array_filter($pins, static function ($pin): bool {
            return is_array($pin)
                && is_string($pin['day'] ?? null)
                && preg_match('/^\d{4}-\d{2}-\d{2}$/', $pin['day']) === 1
                && is_string($pin['url'] ?? null)
                && preg_match('~^https?://~i', $pin['url']) === 1
                && is_int($pin['offsetSeconds'] ?? null)
                && is_string($pin['matchStart'] ?? null);
        }));
        if ($clean !== []) {
            $kept[(string) $key] = $clean;
        }
    }
    return $kept;
}

/** The file as the dashboard reads it, so the published copy and the private one never drift. */
function ftc_encode_streams(array $events): string
{
    foreach ($events as $key => $pins) {
        $pins = array_values(array_filter($pins, 'is_array'));
        usort($pins, static fn (array $a, array $b): int => strcmp((string) ($a['day'] ?? ''), (string) ($b['day'] ?? '')));
        $events[$key] = $pins;
    }
    ksort($events);
    $payload = [
        'app' => 'ftcdash',
        'version' => 1,
        'exportedAt' => gmdate('c'),
        'events' => (object) $events,
    ];
    $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        throw new RuntimeException('Could not encode the livestreams file.');
    }
    return $json . "\n";
}

function ftc_save_streams(array $events): void
{
    ftc_put(ftc_streams_path(), ftc_encode_streams($events));
}

function ftc_remember_streams(array $events): void
{
    ftc_put(ftc_streams_memory_path(), ftc_encode_streams($events));
}

function ftc_saved_streams(): array
{
    $path = ftc_streams_memory_path();
    if (!is_file($path)) {
        return [];
    }
    $decoded = json_decode((string) @file_get_contents($path), true);
    if (!is_array($decoded)) {
        return [];
    }
    $events = $decoded['events'] ?? $decoded;
    return is_array($events) ? $events : [];
}

/** Adds the remembered pins a deploy took out of the published file, leaving the rest alone. */
function ftc_merge_streams(array $base, array $extra): array
{
    foreach ($extra as $key => $pins) {
        if (!is_array($pins)) {
            continue;
        }
        $current = is_array($base[$key] ?? null) ? $base[$key] : [];
        $days = [];
        foreach ($current as $pin) {
            if (is_array($pin) && is_string($pin['day'] ?? null)) {
                $days[$pin['day']] = true;
            }
        }
        foreach ($pins as $pin) {
            if (!is_array($pin) || !is_string($pin['day'] ?? null) || isset($days[$pin['day']])) {
                continue;
            }
            $current[] = $pin;
            $days[$pin['day']] = true;
        }
        if ($current !== []) {
            $base[$key] = $current;
        }
    }
    return $base;
}

/** Seconds of a clock as it is typed: `1:55:15`, `55:15` or `3375`, or null when it is not one. */
function ftc_parse_clock(string $text): ?int
{
    $text = trim($text);
    if ($text === '' || preg_match('/^\d{1,4}(:\d{1,4}){0,2}$/', $text) !== 1) {
        return null;
    }
    $seconds = 0;
    foreach (explode(':', $text) as $part) {
        $seconds = $seconds * 60 + (int) $part;
    }
    return $seconds;
}

/** The other direction, for the list of pins: `1:55:15`, or `5:07` under an hour. */
function ftc_clock_text(int $seconds): string
{
    $total = max(0, $seconds);
    $hours = intdiv($total, 3600);
    $minutes = intdiv($total % 3600, 60);
    $rest = $total % 60;
    $minuteText = $hours > 0 ? str_pad((string) $minutes, 2, '0', STR_PAD_LEFT) : (string) $minutes;
    return ($hours > 0 ? $hours . ':' : '') . $minuteText . ':' . str_pad((string) $rest, 2, '0', STR_PAD_LEFT);
}

/** A match as the dashboard names it: `Q12`, `P3·1`, `SF2`, `F1`. */
function ftc_match_label(array $match): string
{
    $level = (string) ($match['tournamentLevel'] ?? '');
    $number = (int) ($match['matchNum'] ?? 0);
    $series = (int) ($match['series'] ?? 0);
    if ($level === 'DoubleElim') {
        return $series > 0 ? 'P' . $series . '·' . $number : 'P' . $number;
    }
    if ($level === 'Semis') {
        return $series > 0 ? 'SF' . $series . '·' . $number : 'SF' . $number;
    }
    if ($level === 'Finals') {
        return $series > 0 ? 'F' . $series . '·' . $number : 'F' . $number;
    }
    return 'Q' . $number;
}

/**
 * One event's matches and time zone from FTC Scout, so a pin can be anchored to a real match: its
 * start time is what the offset is measured from, and the match's date where the event is is the day
 * the pin covers. The same GraphQL the dashboard itself reads; FTC Scout allows any origin.
 *
 * @return array{season: int, code: string, name: string, timezone: string, matches: list<array{id: int, label: string, start: string, day: string, when: string}>}
 */
function ftc_scout_event(int $season, string $code): array
{
    $query = 'query AdminEvent($season: Int!, $code: String!) { eventByCode(season: $season, code: $code) {'
        . ' name timezone matches { id tournamentLevel series matchNum actualStartTime scheduledStartTime } } }';
    $context = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => "Content-Type: application/json\r\nAccept: application/json\r\nUser-Agent: FTCDash admin\r\n",
        'content' => json_encode(['query' => $query, 'variables' => ['season' => $season, 'code' => $code]]),
        'timeout' => 15,
        'ignore_errors' => true,
    ]]);
    $body = @file_get_contents('https://api.ftcscout.org/graphql', false, $context);
    $status = $http_response_header[0] ?? '';
    if ($body === false || preg_match('/^HTTP\/\S+ 200\b/', $status) !== 1) {
        throw new RuntimeException('FTC Scout could not be reached (' . ($status !== '' ? $status : 'no response') . ').');
    }
    $decoded = json_decode($body, true);
    $event = $decoded['data']['eventByCode'] ?? null;
    if (!is_array($event)) {
        throw new RuntimeException('FTC Scout has no event ' . $code . ' in the ' . $season . ' season.');
    }

    $zoneName = is_string($event['timezone'] ?? null) && $event['timezone'] !== '' ? $event['timezone'] : 'UTC';
    try {
        $zone = new DateTimeZone($zoneName);
    } catch (Throwable $error) {
        $zone = new DateTimeZone('UTC');
    }

    $matches = [];
    foreach ((array) ($event['matches'] ?? []) as $match) {
        if (!is_array($match) || !is_int($match['id'] ?? null)) {
            continue;
        }
        $start = $match['actualStartTime'] ?? $match['scheduledStartTime'] ?? null;
        if (!is_string($start) || $start === '') {
            continue;
        }
        try {
            $at = (new DateTimeImmutable($start))->setTimezone($zone);
        } catch (Throwable $error) {
            continue;
        }
        $matches[] = [
            'id' => $match['id'],
            'label' => ftc_match_label($match),
            'start' => $start,
            'day' => $at->format('Y-m-d'),
            'when' => $at->format('D j M, g:i a'),
            'sort' => $at->getTimestamp(),
        ];
    }
    if ($matches === []) {
        throw new RuntimeException('FTC Scout lists no timed matches for ' . $code . ' yet.');
    }
    usort($matches, static fn (array $a, array $b): int => $a['sort'] <=> $b['sort']);
    foreach ($matches as $index => $match) {
        unset($matches[$index]['sort']);
    }

    return [
        'season' => $season,
        'code' => strtoupper($code),
        'name' => is_string($event['name'] ?? null) ? $event['name'] : strtoupper($code),
        'timezone' => $zone->getName(),
        'matches' => array_values($matches),
    ];
}
