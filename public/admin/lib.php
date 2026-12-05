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
