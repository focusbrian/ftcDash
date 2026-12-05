<?php
declare(strict_types=1);

require_once __DIR__ . '/../toa/lib.php';

function first_fetch(string $path, string $username, string $token): array
{
    $context = stream_context_create(['http' => [
        'method' => 'GET',
        'header' => "Authorization: Basic " . base64_encode($username . ':' . $token) . "\r\nAccept: application/json\r\n",
        'timeout' => 10,
        'ignore_errors' => true,
        'follow_location' => 0,
    ]]);
    $body = @file_get_contents('https://ftc-api.firstinspires.org/v2.0/' . $path, false, $context);
    $status = $http_response_header[0] ?? '';
    if ($body === false || !preg_match('/^HTTP\/\S+ 200\b/', $status)) {
        throw new RuntimeException('FIRST request failed: ' . $status);
    }
    $data = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($data) || array_is_list($data)) {
        throw new RuntimeException('FIRST returned an invalid response.');
    }
    return $data;
}

function first_list(array $response, string $key): array
{
    if (!array_key_exists($key, $response) || ($response[$key] !== null &&
        (!is_array($response[$key]) || !array_is_list($response[$key])))) {
        throw new RuntimeException('FIRST returned an invalid ' . $key . ' list.');
    }
    return $response[$key] ?? [];
}

function first_cached(string $dir, string $name, int $ttl, callable $load): array
{
    return toa_cache($dir, $name, $ttl, $load, 'FIRST');
}

function first_teams(callable $fetch, int $season, string $code): array
{
    $teams = [];
    $page = 1;
    do {
        $response = $fetch($season . '/teams?eventCode=' . rawurlencode($code) . '&page=' . $page);
        $pageTotal = $response['pageTotal'] ?? null;
        if (!is_int($pageTotal) || $pageTotal < 0 || $pageTotal > 500 ||
            ($response['pageCurrent'] ?? null) !== $page) {
            throw new RuntimeException('FIRST returned invalid team pagination.');
        }
        $teams = array_merge($teams, first_list($response, 'teams'));
        ++$page;
    } while ($page <= $pageTotal);
    return $teams;
}

function first_schedule_times(array $schedule, ?string $timezone): array
{
    $zone = $timezone !== null && $timezone !== '' ? new DateTimeZone($timezone) : null;
    foreach ($schedule as &$match) {
        if (!is_array($match)) {
            throw new RuntimeException('FIRST returned an invalid scheduled match.');
        }
        foreach (['startTime', 'actualStartTime', 'postResultTime'] as $field) {
            $time = $match[$field] ?? null;
            if ($time === null) continue;
            if (!is_string($time)) throw new RuntimeException('FIRST returned an invalid match time.');
            if (!preg_match('/(?:Z|[+-]\d{2}:\d{2})$/i', $time) && $zone === null) {
                throw new RuntimeException('FIRST returned local match times without an event time zone.');
            }
            $date = new DateTimeImmutable($time, $zone);
            $match[$field] = $date->format('Y-m-d\TH:i:sP');
        }
    }
    unset($match);
    return $schedule;
}

function first_event_data(callable $fetch, int $season, string $code, ?string $timezone): array
{
    $path = $season . '/';
    $eventPath = rawurlencode($code);
    return [
        'teams' => first_teams($fetch, $season, $code),
        'rankings' => first_list($fetch($path . 'rankings/' . $eventPath), 'rankings'),
        'qualification' => first_schedule_times(first_list($fetch($path . 'schedule/' . $eventPath . '/qual/hybrid'), 'schedule'), $timezone),
        'playoff' => first_schedule_times(first_list($fetch($path . 'schedule/' . $eventPath . '/playoff/hybrid'), 'schedule'), $timezone),
        'qualificationScores' => first_list($fetch($path . 'scores/' . $eventPath . '/qual'), 'matchScores'),
        'playoffScores' => first_list($fetch($path . 'scores/' . $eventPath . '/playoff'), 'matchScores'),
    ];
}
