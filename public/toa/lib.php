<?php
declare(strict_types=1);

function toa_fetch(string $path, string $key, string $stateDir): array
{
    if (toa_cooling_down($stateDir)) {
        throw new RuntimeException('Orange Alliance is rate limiting requests; try again shortly.');
    }
    for ($attempt = 0; $attempt < 3; ++$attempt) {
        toa_throttle();
        $context = stream_context_create(['http' => [
            'method' => 'GET',
            'header' => "X-TOA-Key: " . trim($key) . "\r\nX-Application-Origin: FTC Dash\r\nAccept: application/json\r\n",
            'timeout' => 10,
            'ignore_errors' => true,
            'follow_location' => 0,
        ]]);
        $body = @file_get_contents('https://theorangealliance.org/api' . $path, false, $context);
        $status = $http_response_header[0] ?? '';
        if (preg_match('/^HTTP\/\S+ 429\b/', $status)) {
            // Orange Alliance meters requests; back off rather than burning the whole page load.
            if ($attempt < 2) {
                sleep(2 * ($attempt + 1));
                continue;
            }
            toa_start_cooldown($stateDir);
            throw new RuntimeException('Orange Alliance rate limit was not lifted.');
        }
        if ($body === false || !preg_match('/^HTTP\/\S+ 200\b/', $status)) {
            throw new RuntimeException('Orange Alliance request failed: ' . $status);
        }
        $data = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($data) || !array_is_list($data)) {
            throw new RuntimeException('Orange Alliance returned an invalid response.');
        }
        return $data;
    }
    throw new RuntimeException('Orange Alliance rate limit was not lifted.');
}

/** Cooldown marker in the cache directory: once the limit is hit, fail fast instead of hammering it. */
function toa_cooldown_path(string $stateDir): string
{
    return rtrim($stateDir, '/\\') . '/cooldown';
}

function toa_cooling_down(string $stateDir): bool
{
    $path = toa_cooldown_path($stateDir);
    return is_file($path) && filemtime($path) + 60 > time();
}

function toa_start_cooldown(string $stateDir): void
{
    @touch(toa_cooldown_path($stateDir));
}

/**
 * Directories that may hold the private credentials and caches, most specific first:
 * FTCDASH_PRIVATE_DIR, the folder above the document root, then ~/.ftcdash-private.
 * @return string[]
 */
function ftcdash_private_dirs(string $documentRoot): array
{
    $dirs = [];
    $configured = getenv('FTCDASH_PRIVATE_DIR');
    if (is_string($configured) && trim($configured) !== '') {
        $dirs[] = rtrim(trim($configured), '/\\');
    }
    $dirs[] = dirname($documentRoot);
    $home = getenv('HOME') ?: getenv('USERPROFILE');
    if (is_string($home) && trim($home) !== '') {
        $dirs[] = rtrim(trim($home), '/\\') . '/.ftcdash-private';
    }
    return array_values(array_unique($dirs));
}

/** An environment variable, or the first of the named files found in a private directory. */
function ftcdash_credential(string $variable, string|array $files, string $documentRoot): string
{
    $value = getenv($variable);
    if (is_string($value) && trim($value) !== '') {
        return trim($value);
    }
    foreach (ftcdash_private_dirs($documentRoot) as $dir) {
        foreach ((array) $files as $file) {
            $path = $dir . '/' . $file;
            if (!is_file($path)) continue;
            $contents = file_get_contents($path);
            if (is_string($contents) && trim($contents) !== '') {
                return trim($contents);
            }
        }
    }
    return '';
}

/** A writable private directory for caches, so a host that keeps its keys elsewhere still caches. */
function ftcdash_cache_dir(string $documentRoot, string $name): string
{
    foreach (ftcdash_private_dirs($documentRoot) as $dir) {
        if (!is_dir($dir) || !is_writable($dir)) continue;
        $path = rtrim($dir, '/\\') . '/' . $name;
        if (is_dir($path) ? is_writable($path) : @mkdir($path, 0700, true)) return $path;
    }
    // Nothing writable: hand back the conventional path so the cache reports the real problem.
    return dirname($documentRoot) . '/' . $name;
}

/** Keeps consecutive upstream calls at least this far apart, so a page load never bursts. */
function toa_throttle(): void
{
    static $last = 0.0;
    $now = microtime(true);
    $wait = 0.2 - ($now - $last);
    if ($last > 0.0 && $wait > 0.0) {
        usleep((int) ($wait * 1000000));
    }
    $last = microtime(true);
}

/** @return array{data: array, updated: int, stale: bool} */
function toa_cache(string $dir, string $name, int $ttl, callable $load, string $provider = 'Orange Alliance'): array
{
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        throw new RuntimeException('Cannot create ' . $provider . ' cache.');
    }
    $path = $dir . '/' . $name . '.json';
    $lock = fopen($path . '.lock', 'c');
    if ($lock === false || !flock($lock, LOCK_EX)) {
        throw new RuntimeException('Cannot lock ' . $provider . ' cache.');
    }
    try {
        $cached = null;
        if (is_file($path)) {
            $cached = json_decode((string) file_get_contents($path), true);
            if (!is_array($cached) || !is_int($cached['updated'] ?? null) || !is_array($cached['data'] ?? null)) {
                throw new RuntimeException($provider . ' cache is corrupt.');
            }
        }
        if ($cached && time() - $cached['updated'] < $ttl) {
            return $cached + ['stale' => false];
        }
        try {
            $data = $load();
            $fresh = ['data' => $data, 'updated' => time()];
            $tmp = tempnam($dir, 'toa-');
            if ($tmp === false || file_put_contents($tmp, json_encode($fresh, JSON_THROW_ON_ERROR), LOCK_EX) === false ||
                !rename($tmp, $path)) {
                if ($tmp !== false && is_file($tmp)) unlink($tmp);
                throw new RuntimeException('Cannot write ' . $provider . ' cache.');
            }
            return $fresh + ['stale' => false];
        } catch (Throwable $error) {
            error_log('FTC Dash ' . $provider . ' refresh failed: ' . $error->getMessage());
            if (!$cached) throw $error;
            return $cached + ['stale' => true];
        }
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function toa_cached(string $dir, string $name, int $ttl, callable $fetch, string $path): array
{
    return toa_cache($dir, $name, $ttl, static function () use ($fetch, $path): array {
        return $fetch($path);
    });
}

function toa_cached_event(string $dir, string $eventKey, int $ttl, callable $fetch): array
{
    return toa_cache($dir, 'event-' . $eventKey, $ttl, static function () use ($fetch, $eventKey): array {
        $path = '/event/' . rawurlencode($eventKey);
        return [
            'matches' => $fetch($path . '/matches'),
            'teams' => $fetch($path . '/teams'),
            'rankings' => $fetch($path . '/rankings'),
            // Game-specific bonus ranking points live only on the details endpoint.
            'details' => $fetch($path . '/matches/details'),
        ];
    });
}

function toa_team_events(array $events, array $participations): array
{
    $byKey = [];
    foreach ($events as $event) {
        if (is_array($event) && is_string($event['event_key'] ?? null)) {
            $byKey[$event['event_key']] = $event;
        }
    }
    $matched = [];
    foreach ($participations as $participation) {
        $eventKey = $participation['event_key'] ?? null;
        if (!is_string($eventKey) || !isset($byKey[$eventKey])) {
            throw new RuntimeException('Orange Alliance returned a team event without matching metadata.');
        }
        $matched[$eventKey] = $byKey[$eventKey];
    }
    return array_values($matched);
}

/** One Orange Alliance team, trimmed to the fields a team search shows. */
function toa_team_summary(array $team): array
{
    if (!is_array($team) || !is_int($team['team_number'] ?? null)) {
        throw new RuntimeException('Orange Alliance returned an invalid team.');
    }
    return [
        'teamNumber' => $team['team_number'],
        'nameShort' => is_string($team['team_name_short'] ?? null) ? $team['team_name_short'] : null,
        'nameFull' => is_string($team['team_name_long'] ?? null) ? $team['team_name_long'] : null,
        'schoolName' => is_string($team['school_name'] ?? null) ? $team['school_name'] : null,
    ];
}

/** The team rows in a search response, in the order Orange Alliance ranked them. */
function toa_team_search(array $rows, int $limit): array
{
    $teams = [];
    foreach ($rows as $row) {
        if (!is_array($row) || ($row['type'] ?? '') !== 'team' || !is_int($row['team_number'] ?? null)) {
            continue;
        }
        $teams[] = toa_team_summary($row);
        if (count($teams) >= $limit) {
            break;
        }
    }
    return $teams;
}
