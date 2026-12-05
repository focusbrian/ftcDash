<?php
declare(strict_types=1);
require __DIR__ . '/../public/first/lib.php';

$dir = sys_get_temp_dir() . '/ftcdash-first-test-' . bin2hex(random_bytes(8));
try {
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
    echo "FIRST cache and pagination tests passed.\n";
} finally {
    foreach (['sample.json', 'sample.json.lock'] as $name) {
        if (is_file($dir . '/' . $name)) unlink($dir . '/' . $name);
    }
    if (is_dir($dir)) rmdir($dir);
}
