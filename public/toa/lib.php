<?php
declare(strict_types=1);

function toa_fetch(string $path, string $key): array
{
    $context = stream_context_create(['http' => [
        'method' => 'GET',
        'header' => "X-TOA-Key: " . trim($key) . "\r\nX-Application-Origin: FTC Dash\r\nAccept: application/json\r\n",
        'timeout' => 10,
        'ignore_errors' => true,
        'follow_location' => 0,
    ]]);
    $body = @file_get_contents('https://theorangealliance.org/api' . $path, false, $context);
    $status = $http_response_header[0] ?? '';
    if ($body === false || !preg_match('/^HTTP\/\S+ 200\b/', $status)) {
        throw new RuntimeException('Orange Alliance request failed: ' . $status);
    }
    $data = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($data) || !array_is_list($data)) {
        throw new RuntimeException('Orange Alliance returned an invalid response.');
    }
    return $data;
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
        ];
    });
}
