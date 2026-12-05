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
    $awards = $_GET['awards'] ?? null;
    $championship = $_GET['championship'] ?? null;
    if (!$season || $season < 2019 || $season > (int) gmdate('Y') + 1 ||
        ($code !== null && (!is_string($code) || !preg_match('/^[A-Za-z0-9]{1,32}$/', $code))) ||
        ($team !== null && (!is_string($team) || !preg_match('/^[1-9][0-9]{0,5}$/', $team))) ||
        ($awards !== null && (!is_string($awards) || !preg_match('/^[1-9][0-9]{0,5}$/', $awards))) ||
        ($championship !== null && (!is_string($championship) || !preg_match('/^[A-Za-z0-9]{1,32}$/', $championship))) ||
        ($search !== null && (!is_string($search) || !preg_match('/^[^\x00-\x1F\x7F]{1,40}$/u', trim($search)))) ||
        ($code !== null) + ($team !== null) + ($search !== null) + ($awards !== null) + ($championship !== null) > 1) {
        throw new InvalidArgumentException('Invalid season, event code, team number, awards, championship, or search text.');
    }
    $documentRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
    if ($documentRoot === false || !is_dir($documentRoot)) {
        throw new RuntimeException('Cannot determine the server document root.');
    }
    $username = ftcdash_credential('FIRST_API_USERNAME', ['ftcdash-first-username'], $documentRoot);
    $token = ftcdash_credential('FIRST_API_TOKEN', ['ftcdash-first-token'], $documentRoot);
    if ($username === '' || $token === '') {
        // Name only which value is absent, and put the folders searched in the log — never the values.
        $missing = [];
        if ($username === '') $missing[] = 'username';
        if ($token === '') $missing[] = 'token';
        error_log('FTC Dash FIRST: missing ' . implode(' and ', $missing) . '; searched '
            . implode(', ', ftcdash_private_dirs($documentRoot)));
        throw new FirstRequestException('configuration', 'FIRST fallback is not configured on this server.', $missing);
    }
    if (str_contains($username, ':') || preg_match('/[\r\n]/', $username . $token)) {
        throw new FirstRequestException('configuration', 'FIRST credentials contain invalid characters.');
    }
    $fetch = static function (string $path) use ($username, $token): array {
        return first_fetch($path, $username, $token);
    };
    $cacheDir = ftcdash_cache_dir($documentRoot, 'ftcdash-first-cache');
    $ttl = $season < (int) gmdate('Y') - 1 ? 86400 : 120;
    if (is_string($championship)) {
        // Which of this event's teams appear on the region's championship team lists. The lists only
        // change as teams advance, so they sit with the team lists rather than with live scores.
        $eventCode = strtoupper($championship);
        $seasonEvents = first_cached($cacheDir, 'season-' . $season, $ttl, static function () use ($fetch, $season): array {
            return ['events' => first_list($fetch($season . '/events'), 'events')];
        });
        $championshipTtl = $season < (int) gmdate('Y') - 1 ? 86400 : 3600;
        $cached = first_cached($cacheDir, 'championship-' . $season . '-' . $eventCode, $championshipTtl,
            static function () use ($fetch, $season, $eventCode, $seasonEvents): array {
                return first_championship_teams($fetch, $season, $eventCode, $seasonEvents['data']['events']);
            });
        $result = $cached['data'];
        $cached = ['updated' => min($seasonEvents['updated'], $cached['updated']),
            'stale' => $seasonEvents['stale'] || $cached['stale']];
    } elseif (is_string($awards)) {
        // Award assignments change once the event is over, so they sit with the team lists rather
        // than with live scores. The season's events are already cached for event names and dates.
        $awardTeam = (int) $awards;
        $seasonEvents = first_cached($cacheDir, 'season-' . $season, $ttl, static function () use ($fetch, $season): array {
            return ['events' => first_list($fetch($season . '/events'), 'events')];
        });
        $awardsTtl = $season < (int) gmdate('Y') - 1 ? 86400 : 3600;
        $cached = first_cached($cacheDir, 'awards-' . $season . '-' . $awardTeam, $awardsTtl,
            static function () use ($fetch, $season, $awardTeam, $seasonEvents): array {
                return ['awards' => first_team_awards($fetch, $season, $awardTeam, $seasonEvents['data']['events'])];
            });
        $result = $cached['data'];
        $cached = ['updated' => min($seasonEvents['updated'], $cached['updated']),
            'stale' => $seasonEvents['stale'] || $cached['stale']];
    } elseif ($team !== null) {
        // A team's record and event list only change when it enters another event, so they can sit
        // longer than live scores — and every extra read counts against the provider's rate limit.
        $cached = first_cached($cacheDir, 'team-v2-' . $season . '-' . $team, 3600,
            static function () use ($fetch, $season, $team): array {
                return first_team_data($fetch, $season, $team);
            });
        $result = $cached['data'];
    } elseif ($search !== null) {
        // Naming a team walks the season's whole team list (about 30 pages of 500), so that list is
        // cached far longer than live scores and shared by every search of the same season.
        $teamsTtl = $season < (int) gmdate('Y') ? 86400 : 3600;
        $cached = first_cached($cacheDir, 'teams-' . $season, $teamsTtl,
            static function () use ($fetch, $season): array {
                return ['teams' => first_season_teams($fetch, $season)];
            });
        $result = ['teams' => first_team_matches($cached['data']['teams'], $search, 12)];
    } elseif ($code === null) {
        $cached = first_cached($cacheDir, 'season-' . $season, $ttl, static function () use ($fetch, $season): array {
            return ['events' => first_list($fetch($season . '/events'), 'events')];
        });
        $result = $cached['data'];
    } else {
        $code = strtoupper($code);
        $metadata = first_cached($cacheDir, 'metadata-' . $season . '-' . $code, $ttl,
            static function () use ($fetch, $season, $code): array {
                $events = first_list($fetch($season . '/events?eventCode=' . rawurlencode($code)), 'events');
                if (count($events) !== 1 || strcasecmp((string) ($events[0]['code'] ?? ''), $code) !== 0) {
                    throw new RuntimeException('FIRST could not uniquely match this event code.');
                }
                return ['event' => $events[0]];
            });
        $end = substr((string) ($metadata['data']['event']['dateEnd'] ?? ''), 0, 10);
        $eventTtl = $end !== '' && $end < gmdate('Y-m-d', time() - 86400) ? 86400 : 120;
        $cached = first_cached($cacheDir, 'event-' . $season . '-' . $code, $eventTtl,
            static function () use ($fetch, $season, $code, $metadata): array {
                return first_event_data($fetch, $season, $code, $metadata['data']['event']['timezone'] ?? null);
            });
        $result = $metadata['data'] + $cached['data'];
        $cached['updated'] = min($metadata['updated'], $cached['updated']);
        $cached['stale'] = $metadata['stale'] || $cached['stale'];
    }
    echo json_encode(['data' => $result, 'updatedAt' => gmdate('c', $cached['updated']), 'stale' => $cached['stale']], JSON_THROW_ON_ERROR);
} catch (InvalidArgumentException $error) {
    http_response_code(400);
    echo json_encode(['error' => $error->getMessage()]);
} catch (FirstRequestException $error) {
    error_log('FTC Dash FIRST: ' . $error->getMessage());
    http_response_code(503);
    $body = ['error' => 'FIRST fallback is unavailable.', 'reason' => $error->reason];
    if ($error->missing !== []) $body['missing'] = $error->missing;
    echo json_encode($body);
} catch (Throwable $error) {
    error_log('FTC Dash FIRST: ' . $error->getMessage());
    http_response_code(503);
    echo json_encode(['error' => 'FIRST fallback is unavailable.', 'reason' => 'server']);
}
