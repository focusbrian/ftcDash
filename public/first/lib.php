<?php
declare(strict_types=1);

require_once __DIR__ . '/../toa/lib.php';

class FirstRequestException extends RuntimeException
{
    /** @param string[] $missing Which credential values could not be found, when that is the reason. */
    public function __construct(
        public readonly string $reason,
        string $message,
        public readonly array $missing = [],
    ) {
        parent::__construct($message);
    }
}

function first_http_failure(string $status): FirstRequestException
{
    $reason = preg_match('/^HTTP\/\S+ (401|403)\b/', $status) ? 'authentication' : 'upstream';
    return new FirstRequestException($reason, 'FIRST request failed: ' . $status);
}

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
        throw first_http_failure($status);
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

/** One team's FIRST record and the events it played that season. */
function first_team_data(callable $fetch, int $season, string $team): array
{
    return [
        'teams' => first_list($fetch($season . '/teams?teamNumber=' . $team), 'teams'),
        'events' => first_list($fetch($season . '/events?teamNumber=' . $team), 'events'),
    ];
}

/** Every team FIRST lists for a season, trimmed to the fields a search shows. */
function first_season_teams(callable $fetch, int $season): array
{
    $teams = [];
    $page = 1;
    do {
        $response = $fetch($season . '/teams?page=' . $page);
        $pageTotal = $response['pageTotal'] ?? null;
        if (!is_int($pageTotal) || $pageTotal < 0 || $pageTotal > 1000 ||
            ($response['pageCurrent'] ?? null) !== $page) {
            throw new RuntimeException('FIRST returned invalid team pagination.');
        }
        foreach (first_list($response, 'teams') as $team) {
            if (!is_array($team) || !is_int($team['teamNumber'] ?? null)) {
                throw new RuntimeException('FIRST returned an invalid team.');
            }
            $teams[] = [
                'teamNumber' => $team['teamNumber'],
                'nameShort' => is_string($team['nameShort'] ?? null) ? $team['nameShort'] : null,
                'nameFull' => is_string($team['nameFull'] ?? null) ? $team['nameFull'] : null,
                'schoolName' => is_string($team['schoolName'] ?? null) ? $team['schoolName'] : null,
            ];
        }
        ++$page;
    } while ($page <= $pageTotal);
    return $teams;
}

/**
 * The teams matching a typed query: number prefix first (nearest length first), then a name that
 * starts with it, then a name or school that merely contains it.
 */
function first_team_matches(array $teams, string $query, int $limit): array
{
    $needle = strtolower(trim($query));
    if ($needle === '') {
        return [];
    }
    $digits = preg_match('/^[0-9]+$/', $needle) === 1;
    $scored = [];
    foreach ($teams as $team) {
        $number = (string) ($team['teamNumber'] ?? '');
        $name = strtolower((string) ($team['nameShort'] ?? ''));
        $details = strtolower((string) ($team['nameFull'] ?? '') . ' ' . (string) ($team['schoolName'] ?? ''));
        if ($digits) {
            if (!str_starts_with($number, $needle)) continue;
            $scored[] = [strlen($number) - strlen($needle), (int) $number, $team];
        } elseif (str_starts_with($name, $needle)) {
            $scored[] = [0, (int) $number, $team];
        } elseif (str_contains($name, $needle) || str_contains($details, $needle)) {
            $scored[] = [1, (int) $number, $team];
        }
    }
    usort($scored, static fn (array $a, array $b): int => [$a[0], $a[1]] <=> [$b[0], $b[1]]);
    return array_map(static fn (array $row): array => $row[2], array_slice($scored, 0, $limit));
}

/** One team's award assignments for the season, named and joined to the event they were given at. */
function first_team_awards(callable $fetch, int $season, int $team, array $events): array
{
    $names = [];
    foreach (first_list($fetch($season . '/awards/list'), 'awards') as $award) {
        if (is_array($award) && is_int($award['awardId'] ?? null) && is_string($award['name'] ?? null)) {
            $names[$award['awardId']] = $award['name'];
        }
    }
    $byCode = [];
    foreach ($events as $event) {
        if (is_array($event) && is_string($event['code'] ?? null)) {
            $byCode[strtoupper($event['code'])] = $event;
        }
    }
    $result = [];
    foreach (first_list($fetch($season . '/awards/' . $team), 'awards') as $assignment) {
        if (!is_array($assignment)) throw new RuntimeException('FIRST returned an invalid award assignment.');
        $id = $assignment['awardId'] ?? null;
        $code = is_string($assignment['eventCode'] ?? null) ? strtoupper($assignment['eventCode']) : '';
        $event = $byCode[$code] ?? null;
        // The assignment carries a name too; the award list is the authority when it has one.
        $name = (is_int($id) ? ($names[$id] ?? null) : null)
            ?? (is_string($assignment['name'] ?? null) ? $assignment['name'] : null);
        $result[] = [
            'awardId' => is_int($id) ? $id : 0,
            'name' => $name,
            'eventCode' => $code,
            'eventName' => is_string($event['name'] ?? null) ? $event['name'] : '',
            'eventStart' => is_string($event['dateStart'] ?? null) ? substr($event['dateStart'], 0, 10) : '',
            'person' => is_string($assignment['person'] ?? null) ? $assignment['person'] : null,
        ];
    }
    return $result;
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

/**
 * The championship team lists a season's qualifier advances into: every Championship event FIRST
 * publishes in the same region. A region can run more than one (Michigan splits NW and SE), so the
 * numbers are unioned. A championship event itself, and any event FIRST gives no region, has no
 * list to point at.
 */
function first_championship_teams(callable $fetch, int $season, string $code, array $events): array
{
    $self = null;
    foreach ($events as $event) {
        if (is_array($event) && is_string($event['code'] ?? null) && strcasecmp($event['code'], $code) === 0) {
            $self = $event;
            break;
        }
    }
    $region = is_string($self['regionCode'] ?? null) ? $self['regionCode'] : '';
    $selfCode = is_string($self['code'] ?? null) ? $self['code'] : '';
    if ($region === '' || strcasecmp((string) ($self['typeName'] ?? ''), 'Championship') === 0) {
        return ['championships' => [], 'championshipTeams' => []];
    }
    $candidates = [];
    foreach ($events as $event) {
        if (!is_array($event) || !is_string($event['code'] ?? null) ||
            strcasecmp($event['code'], $selfCode) === 0 ||
            !is_string($event['name'] ?? null) || !is_string($event['regionCode'] ?? null)) {
            continue;
        }
        if (strcasecmp((string) ($event['typeName'] ?? ''), 'Championship') !== 0 ||
            strcasecmp($event['regionCode'], $region) !== 0) {
            continue;
        }
        $candidates[] = $event;
    }
    // A split championship also publishes each division as its own Championship entry, named after
    // the championship ("… - Marie Curie Division"); those teams are already in the parent's list.
    $championships = array_values(array_filter($candidates,
        static function (array $event) use ($candidates): bool {
            $name = strtolower($event['name']);
            foreach ($candidates as $other) {
                if ($other['code'] !== $event['code'] && str_contains($name, strtolower($other['name']))) {
                    return false;
                }
            }
            return true;
        }));
    usort($championships, static fn (array $a, array $b): int =>
        [(string) ($a['dateStart'] ?? ''), $a['code']] <=> [(string) ($b['dateStart'] ?? ''), $b['code']]);
    $named = [];
    $teams = [];
    foreach ($championships as $championship) {
        $named[] = [
            'code' => strtoupper($championship['code']),
            'name' => $championship['name'],
            'start' => is_string($championship['dateStart'] ?? null) ? substr($championship['dateStart'], 0, 10) : '',
        ];
        foreach (first_teams($fetch, $season, $championship['code']) as $team) {
            if (!is_array($team) || !is_int($team['teamNumber'] ?? null)) {
                throw new RuntimeException('FIRST returned an invalid team.');
            }
            $teams[$team['teamNumber']] = true;
        }
    }
    $numbers = array_keys($teams);
    sort($numbers);
    return ['championships' => $named, 'championshipTeams' => $numbers];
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
