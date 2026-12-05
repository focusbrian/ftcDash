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
    if (!$season || $season < 2019 || $season > (int) gmdate('Y') + 1 ||
        ($code !== null && (!is_string($code) || !preg_match('/^[A-Za-z0-9]{1,32}$/', $code)))) {
        throw new InvalidArgumentException('Invalid season or event code.');
    }
    $documentRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
    if ($documentRoot === false || !is_dir($documentRoot)) {
        throw new RuntimeException('Cannot determine the server document root.');
    }
    $privateDir = dirname($documentRoot);
    $username = getenv('FIRST_API_USERNAME');
    $token = getenv('FIRST_API_TOKEN');
    foreach (['username' => 'ftcdash-first-username', 'token' => 'ftcdash-first-token'] as $variable => $file) {
        $value = $$variable;
        if ((!is_string($value) || trim($value) === '') && is_file($privateDir . '/' . $file)) {
            $$variable = file_get_contents($privateDir . '/' . $file);
        }
    }
    if (!is_string($username) || trim($username) === '' || !is_string($token) || trim($token) === '') {
        throw new RuntimeException('FIRST fallback is not configured on this server.');
    }
    $username = trim($username);
    $token = trim($token);
    if (str_contains($username, ':') || preg_match('/[\r\n]/', $username . $token)) {
        throw new RuntimeException('FIRST credentials contain invalid characters.');
    }
    $fetch = static function (string $path) use ($username, $token): array {
        return first_fetch($path, $username, $token);
    };
    $cacheDir = $privateDir . '/ftcdash-first-cache';
    $ttl = $season < (int) gmdate('Y') - 1 ? 86400 : 120;
    if ($code === null) {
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
} catch (Throwable $error) {
    error_log('FTC Dash FIRST: ' . $error->getMessage());
    http_response_code(503);
    echo json_encode(['error' => 'FIRST fallback is unavailable.']);
}
