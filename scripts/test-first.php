<?php
declare(strict_types=1);
require __DIR__ . '/../public/first/lib.php';

$dir = sys_get_temp_dir() . '/ftcdash-first-test-' . bin2hex(random_bytes(8));
try {
    if (first_http_failure('HTTP/1.1 401 Unauthorized')->reason !== 'authentication' ||
        first_http_failure('HTTP/1.1 403 Forbidden')->reason !== 'authentication' ||
        first_http_failure('HTTP/1.1 500 Internal Server Error')->reason !== 'upstream' ||
        first_http_failure('')->reason !== 'upstream') {
        throw new RuntimeException('FIRST upstream errors were not classified correctly.');
    }
    $calls = 0;
    $load = static function () use (&$calls): array {
        ++$calls;
        return ['value' => 42];
    };
    $first = first_cached($dir, 'sample', 120, $load);
    $fresh = first_cached($dir, 'sample', 120, $load);
    if ($calls !== 1 || $first['data']['value'] !== 42 || $fresh['stale']) {
        throw new RuntimeException('FIRST fresh cache was not reused.');
    }
    $stored = json_decode((string) file_get_contents($dir . '/sample.json'), true);
    $stored['updated'] = time() - 300;
    file_put_contents($dir . '/sample.json', json_encode($stored));
    $stale = first_cached($dir, 'sample', 120, static function (): array {
        throw new RuntimeException('Simulated outage');
    });
    if (!$stale['stale'] || $stale['updated'] !== $stored['updated']) {
        throw new RuntimeException('FIRST stale cache was not returned after an outage.');
    }
    $paths = [];
    $fetch = static function (string $path) use (&$paths): array {
        $paths[] = $path;
        $page = count($paths);
        return ['teams' => [['teamNumber' => $page]], 'pageCurrent' => $page, 'pageTotal' => 2];
    };
    if (count(first_teams($fetch, 2026, 'USMIRHQ')) !== 2 ||
        $paths !== ['2026/teams?eventCode=USMIRHQ&page=1', '2026/teams?eventCode=USMIRHQ&page=2']) {
        throw new RuntimeException('FIRST team pages were not combined.');
    }
    $schedule = first_schedule_times([[
        'startTime' => '2026-11-14T11:00:00', 'actualStartTime' => null,
        'postResultTime' => '2026-11-14T16:05:00Z',
    ]], 'America/New_York');
    if ($schedule[0]['startTime'] !== '2026-11-14T11:00:00-05:00' ||
        $schedule[0]['postResultTime'] !== '2026-11-14T16:05:00+00:00') {
        throw new RuntimeException('FIRST match time zones were not preserved.');
    }
    $paths = [];
    $fetch = static function (string $path) use (&$paths): array {
        $paths[] = $path;
        if (str_contains($path, '/teams?')) {
            return ['teams' => [['teamNumber' => 1]], 'pageCurrent' => 1, 'pageTotal' => 1];
        }
        if (str_contains($path, '/rankings/')) return ['rankings' => []];
        if (str_contains($path, '/schedule/')) return ['schedule' => [['startTime' => '2026-11-14T11:00:00']]];
        if (str_contains($path, '/scores/')) return ['matchScores' => []];
        throw new RuntimeException('Unexpected FIRST endpoint.');
    };
    $event = first_event_data($fetch, 2026, 'USMIRHQ', 'America/New_York');
    if (count($paths) !== 6 || $event['qualification'][0]['startTime'] !== '2026-11-14T11:00:00-05:00' ||
        count($event['teams']) !== 1 || $event['playoffScores'] !== []) {
        throw new RuntimeException('FIRST event responses were not assembled correctly.');
    }
    $paths = [];
    $fetch = static function (string $path) use (&$paths): array {
        $paths[] = $path;
        return str_contains($path, '/teams?')
            ? ['teams' => [['teamNumber' => 10136, 'nameShort' => 'Frost RoboFalcons']]]
            : ['events' => [['code' => 'USMIRHQ']]];
    };
    $team = first_team_data($fetch, 2026, '10136');
    if ($paths !== ['2026/teams?teamNumber=10136', '2026/events?teamNumber=10136'] ||
        $team['teams'][0]['nameShort'] !== 'Frost RoboFalcons' || $team['events'][0]['code'] !== 'USMIRHQ') {
        throw new RuntimeException('FIRST team record and events were not combined.');
    }
    $paths = [];
    $fetch = static function (string $path) use (&$paths): array {
        $paths[] = $path;
        $page = count($paths);
        return [
            'teams' => $page === 1
                ? [['teamNumber' => 7045, 'nameShort' => 'BLOWNFUSES', 'nameFull' => 'Parcells Middle School', 'schoolName' => null, 'city' => 'Grosse Pointe']]
                : [['teamNumber' => 7252, 'nameShort' => 'Vicious Volts', 'nameFull' => null, 'schoolName' => 'Shelby Junior High']],
            'pageCurrent' => $page,
            'pageTotal' => 2,
        ];
    };
    $list = first_season_teams($fetch, 2026);
    if ($paths !== ['2026/teams?page=1', '2026/teams?page=2'] || count($list) !== 2 ||
        $list[0] !== ['teamNumber' => 7045, 'nameShort' => 'BLOWNFUSES', 'nameFull' => 'Parcells Middle School', 'schoolName' => null]) {
        throw new RuntimeException('FIRST season teams were not combined or trimmed.');
    }
    if (count(first_team_matches($list, 'vicious', 8)) !== 1 ||
        count(first_team_matches($list, 'SHELBY', 8)) !== 1 || count(first_team_matches($list, 'nope', 8)) !== 0 ||
        (first_team_matches($list, 'vicious', 8)[0]['teamNumber'] ?? null) !== 7252) {
        throw new RuntimeException('FIRST team search did not match a name or school.');
    }
    $ordered = array_column(first_team_matches([
        ['teamNumber' => 7045, 'nameShort' => 'A', 'nameFull' => null, 'schoolName' => null],
        ['teamNumber' => 704, 'nameShort' => 'B', 'nameFull' => null, 'schoolName' => null],
        ['teamNumber' => 70451, 'nameShort' => 'C', 'nameFull' => null, 'schoolName' => null],
    ], '704', 8), 'teamNumber');
    if ($ordered !== [704, 7045, 70451]) {
        throw new RuntimeException('FIRST number search did not order by nearest length.');
    }
    $paths = [];
    $fetch = static function (string $path) use (&$paths): array {
        $paths[] = $path;
        if ($path === '2026/awards/list') {
            return ['awards' => [
                ['awardId' => 1, 'name' => 'Inspire Award Winner', 'description' => '', 'forPerson' => false],
                ['awardId' => 2, 'name' => 'Dean\'s List Finalist', 'description' => '', 'forPerson' => true],
            ]];
        }
        if ($path === '2026/awards/10136') {
            return ['awards' => [
                // No name on the assignment: the award list supplies it.
                ['awardId' => 1, 'eventCode' => 'usmirhq', 'teamNumber' => 10136, 'person' => null],
                ['awardId' => 2, 'eventCode' => 'USMISOQ', 'teamNumber' => 10136, 'person' => 'Ada Lovelace'],
                // An event the season list did not return keeps its code but no name or date.
                ['awardId' => 99, 'eventCode' => 'USMIOLD', 'teamNumber' => 10136, 'person' => null, 'name' => 'Judges Award'],
            ]];
        }
        throw new RuntimeException('Unexpected FIRST award endpoint.');
    };
    $awards = first_team_awards($fetch, 2026, 10136, [
        ['code' => 'USMIRHQ', 'name' => 'Rochester Qualifier', 'dateStart' => '2026-11-13T00:00:00'],
        ['code' => 'USMISOQ', 'name' => 'Southgate Qualifier', 'dateStart' => '2026-11-06T00:00:00'],
    ]);
    if ($paths !== ['2026/awards/list', '2026/awards/10136']) {
        throw new RuntimeException('FIRST awards were not read from the award list and the team assignment.');
    }
    if ($awards[0] !== [
        'awardId' => 1, 'name' => 'Inspire Award Winner', 'eventCode' => 'USMIRHQ',
        'eventName' => 'Rochester Qualifier', 'eventStart' => '2026-11-13', 'person' => null,
    ]) {
        throw new RuntimeException('FIRST award was not joined to its event: ' . json_encode($awards[0]));
    }
    if (($awards[1]['person'] ?? null) !== 'Ada Lovelace' || ($awards[1]['eventName'] ?? null) !== 'Southgate Qualifier') {
        throw new RuntimeException('FIRST award did not keep the person or the matching event.');
    }
    if (($awards[2]['name'] ?? null) !== 'Judges Award' || ($awards[2]['eventName'] ?? null) !== '') {
        throw new RuntimeException('FIRST award did not fall back to the assignment name or a blank event.');
    }

    $paths = [];
    $fetch = static function (string $path) use (&$paths): array {
        $paths[] = $path;
        if (str_contains($path, 'eventCode=USMINWCMP')) {
            return ['teams' => [['teamNumber' => 10136], ['teamNumber' => 7045]], 'pageCurrent' => 1, 'pageTotal' => 1];
        }
        if (str_contains($path, 'eventCode=USMISECMP')) {
            return ['teams' => [['teamNumber' => 7045], ['teamNumber' => 7252]], 'pageCurrent' => 1, 'pageTotal' => 1];
        }
        throw new RuntimeException('Unexpected FIRST team list: ' . $path);
    };
    $seasonEvents = [
        ['code' => 'USMIRHQ', 'name' => 'Rochester Qualifier', 'typeName' => 'Qualifier',
            'regionCode' => 'USMI', 'dateStart' => '2026-11-13T00:00:00'],
        ['code' => 'USMINWCMP', 'name' => 'Michigan - FiM Championship NW', 'typeName' => 'Championship',
            'regionCode' => 'USMI', 'dateStart' => '2026-12-10T00:00:00'],
        ['code' => 'USMISECMP', 'name' => 'Michigan - FiM Championship SE', 'typeName' => 'Championship',
            'regionCode' => 'USMI', 'dateStart' => '2026-12-11T00:00:00'],
        // A split championship also publishes each division as a Championship entry.
        ['code' => 'USMISECMPMC', 'name' => 'Michigan - FiM Championship SE - Marie Curie Division',
            'typeName' => 'Championship', 'regionCode' => 'USMI', 'dateStart' => '2026-12-11T00:00:00'],
        ['code' => 'USOHCMP', 'name' => 'Ohio Championship', 'typeName' => 'Championship',
            'regionCode' => 'USOH', 'dateStart' => '2026-12-18T00:00:00'],
    ];
    $championship = first_championship_teams($fetch, 2026, 'USMIRHQ', $seasonEvents);
    if (array_column($championship['championships'], 'code') !== ['USMINWCMP', 'USMISECMP'] ||
        $championship['championshipTeams'] !== [7045, 7252, 10136]) {
        throw new RuntimeException('Region championship lists were not unioned: ' . json_encode($championship));
    }
    if ($paths !== ['2026/teams?eventCode=USMINWCMP&page=1', '2026/teams?eventCode=USMISECMP&page=1']) {
        throw new RuntimeException('A division or another region was read as a championship list.');
    }
    $paths = [];
    $none = first_championship_teams($fetch, 2026, 'USMISECMP', $seasonEvents);
    if ($none !== ['championships' => [], 'championshipTeams' => []] || $paths !== []) {
        throw new RuntimeException('A championship event was not treated as the list itself.');
    }
    if (first_championship_teams($fetch, 2026, 'USMIXQ', $seasonEvents)['championshipTeams'] !== []) {
        throw new RuntimeException('An event FIRST does not list was given a championship.');
    }

    $privateDir = $dir . '/private';    if (!mkdir($privateDir, 0700) || file_put_contents($privateDir . '/ftcdash-sample', " value \n") === false) {
        throw new RuntimeException('Cannot prepare the private credential directory.');
    }
    putenv('FTCDASH_PRIVATE_DIR=' . $privateDir);
    if (ftcdash_credential('FTCDASH_TEST_ABSENT', ['ftcdash-sample'], $dir) !== 'value') {
        putenv('FTCDASH_PRIVATE_DIR');
        throw new RuntimeException('FIRST credentials were not read from the private directory.');
    }
    putenv('FTCDASH_PRIVATE_DIR');
    echo "FIRST cache and pagination tests passed.\n";
} finally {
    foreach (['sample.json', 'sample.json.lock', 'private/ftcdash-sample'] as $name) {
        if (is_file($dir . '/' . $name)) unlink($dir . '/' . $name);
    }
    if (is_dir($dir . '/private')) rmdir($dir . '/private');
    if (is_dir($dir)) rmdir($dir);
}
