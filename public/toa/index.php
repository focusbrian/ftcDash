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
    $key = getenv('TOA_API_KEY');
    $keyPath = $privateDir . '/ftcdash-toa-key';
    if ((!is_string($key) || trim($key) === '') && is_file($keyPath)) {
        $key = file_get_contents($keyPath);
    }
    if (!is_string($key) || trim($key) === '') {
        throw new RuntimeException('Orange Alliance fallback is not configured on this server.');
    }
    if (preg_match('/[\r\n]/', trim($key))) {
        throw new RuntimeException('Orange Alliance key contains invalid characters.');
    }
    $seasonKey = sprintf('%02d%02d', $season % 100, ($season + 1) % 100);
    $cacheDir = $privateDir . '/ftcdash-toa-cache';
    $fetch = static function (string $path) use ($key): array {
        return toa_fetch($path, $key);
    };

    $list = toa_cached($cacheDir, 'season-' . $season, $season < (int) gmdate('Y') - 1 ? 86400 : 120, $fetch,
        '/event?season_key=' . $seasonKey);
    if ($code === null) {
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
    echo json_encode(['data' => $result, 'updatedAt' => gmdate('c', $updated), 'stale' => $stale], JSON_THROW_ON_ERROR);
} catch (InvalidArgumentException $error) {
    http_response_code(400);
    echo json_encode(['error' => $error->getMessage()]);
} catch (Throwable $error) {
    error_log('FTC Dash Orange Alliance: ' . $error->getMessage());
    http_response_code(503);
    echo json_encode(['error' => 'Orange Alliance fallback is unavailable.']);
}
