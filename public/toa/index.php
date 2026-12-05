<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Accel-Expires: 0');

require __DIR__ . '/lib.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        throw new InvalidArgumentException('Only GET requests are supported.');
    }
    $season = filter_input(INPUT_GET, 'season', FILTER_VALIDATE_INT);
    $code = $_GET['code'] ?? null;
    $team = $_GET['team'] ?? null;
    $search = $_GET['search'] ?? null;
    if (!$season || $season < 2019 || $season > (int) gmdate('Y') + 1 ||
        ($code !== null && (!is_string($code) || !preg_match('/^[A-Za-z0-9]{1,32}$/', $code))) ||
        ($team !== null && (!is_string($team) || !preg_match('/^[1-9][0-9]{0,5}$/', $team))) ||
        ($search !== null && (!is_string($search) || !preg_match('/^[^\x00-\x1F\x7F]{1,40}$/u', trim($search)))) ||
        ($code !== null) + ($team !== null) + ($search !== null) > 1) {
        throw new InvalidArgumentException('Invalid season, event code, team number, or search text.');
    }
    $documentRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
    if ($documentRoot === false || !is_dir($documentRoot)) {
        throw new RuntimeException('Cannot determine the server document root.');
    }
    $key = ftcdash_credential('TOA_API_KEY', ['ftcdash-toa-key', 'toa-token'], $documentRoot);
    if ($key === '') {
        throw new RuntimeException('Orange Alliance fallback is not configured on this server.');
    }
    if (preg_match('/[\r\n]/', $key)) {
        throw new RuntimeException('Orange Alliance key contains invalid characters.');
    }
    $seasonKey = sprintf('%02d%02d', $season % 100, ($season + 1) % 100);
    $cacheDir = ftcdash_cache_dir($documentRoot, 'ftcdash-toa-cache');
    $fetch = static function (string $path) use ($key, $cacheDir): array {
        return toa_fetch($path, $key, $cacheDir);
    };

    if ($search !== null) {
        // Orange Alliance ranks its own search, so naming a team stays a single request; an hour of
        // caching keeps a typing session to one upstream call.
        $found = toa_cached($cacheDir, 'search-' . md5($search), 3600, $fetch,
            '/search?q=' . rawurlencode($search));
        $result = ['teams' => toa_team_search($found['data'], 12)];
        $updated = $found['updated'];
        $stale = $found['stale'];
    } else {
        $list = toa_cached($cacheDir, 'season-' . $season, $season < (int) gmdate('Y') - 1 ? 86400 : 120, $fetch,
            '/event?season_key=' . $seasonKey);
        if ($team !== null) {
            // A team's event list only changes when it registers for another event, so it can sit
            // longer than live scores — and every extra read counts against the provider's limit.
            $participations = toa_cached($cacheDir, 'team-' . $season . '-' . $team,
                $season < (int) gmdate('Y') - 1 ? 86400 : 3600, $fetch,
                '/team/' . $team . '/events/' . $seasonKey);
            $result = ['events' => toa_team_events($list['data'], $participations['data'])];
            // The participation rows carry the team's own record, so a number typed into a search
            // can show its name without a second request.
            $first = $participations['data'][0] ?? null;
            if (is_array($first) && is_array($first['team'] ?? null)) {
                $result['team'] = toa_team_summary($first['team']);
            }
            $updated = min($list['updated'], $participations['updated']);
            $stale = $list['stale'] || $participations['stale'];
        } elseif ($code === null) {
            $result = ['events' => $list['data']];
            $updated = $list['updated'];
            $stale = $list['stale'];
        } else {
            $matches = array_values(array_filter($list['data'], static function ($event) use ($code): bool {
                return is_array($event) && is_string($event['first_event_code'] ?? null) &&
                    strcasecmp($event['first_event_code'], $code) === 0;
            }));
            if (count($matches) !== 1) {
                throw new RuntimeException('Orange Alliance could not uniquely match this event code.');
            }
            $event = $matches[0];
            $eventKey = $event['event_key'] ?? null;
            if (!is_string($eventKey) || !preg_match('/^[A-Za-z0-9-]{1,80}$/', $eventKey)) {
                throw new RuntimeException('Orange Alliance returned an invalid event key.');
            }
            $end = substr((string) ($event['end_date'] ?? ''), 0, 10);
            $ttl = $end !== '' && $end < gmdate('Y-m-d', time() - 86400) ? 86400 : 120;
            $data = toa_cached_event($cacheDir, $eventKey, $ttl, $fetch);
            $result = ['event' => $event] + $data['data'];
            $updated = min($list['updated'], $data['updated']);
            $stale = $list['stale'] || $data['stale'];
        }
    }
    echo json_encode(['data' => $result, 'updatedAt' => gmdate('c', $updated), 'stale' => $stale], JSON_THROW_ON_ERROR);
} catch (InvalidArgumentException $error) {
    http_response_code(400);
    echo json_encode(['error' => $error->getMessage()]);
} catch (Throwable $error) {
    error_log('FTC Dash Orange Alliance: ' . $error->getMessage());
    http_response_code(503);
    echo json_encode(['error' => 'Orange Alliance fallback is unavailable.']);
}
