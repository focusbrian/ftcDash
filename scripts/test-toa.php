<?php
declare(strict_types=1);
require __DIR__ . '/../public/toa/lib.php';

$dir = sys_get_temp_dir() . '/ftcdash-toa-test-' . bin2hex(random_bytes(8));
$calls = 0;
try {
    $events = [['event_key' => '2425-USMIABC', 'first_event_code' => 'USMIABC']];
    $participations = [['event_key' => '2425-USMIABC'], ['event_key' => '2425-USMIABC']];
    if (toa_team_events($events, $participations) !== $events) {
        throw new RuntimeException('Team events were not matched and deduplicated.');
    }
    try {
        toa_team_events($events, [['event_key' => 'missing']]);
        throw new RuntimeException('Unmatched team event was accepted.');
    } catch (RuntimeException $error) {
        if (!str_contains($error->getMessage(), 'without matching metadata')) throw $error;
    }
    $load = static function () use (&$calls): array {
        ++$calls;
        return ['value' => 42];
    };
    $first = toa_cache($dir, 'sample', 120, $load);
    $second = toa_cache($dir, 'sample', 120, $load);
    if ($calls !== 1 || $first['data']['value'] !== 42 || $second['stale']) {
        throw new RuntimeException('Fresh cache was not reused.');
    }
    $cached = json_decode((string) file_get_contents($dir . '/sample.json'), true);
    $cached['updated'] = time() - 300;
    file_put_contents($dir . '/sample.json', json_encode($cached));
    $stale = toa_cache($dir, 'sample', 120, static function (): array {
        throw new RuntimeException('Simulated outage');
    });
    if (!$stale['stale'] || $stale['data']['value'] !== 42 || $stale['updated'] !== $cached['updated']) {
        throw new RuntimeException('Stale cache was not returned after an outage.');
    }
    $fresh = toa_cache($dir, 'sample', 120, $load);
    if ($calls !== 2 || $fresh['stale'] || $fresh['updated'] <= $cached['updated']) {
        throw new RuntimeException('Stale cache was not refreshed.');
    }

    // Credentials and caches follow FTCDASH_PRIVATE_DIR, so a host that keeps them outside the
    // site directory (or somewhere other than the folder above it) still works.
    $private = $dir . '-private';
    mkdir($private, 0700, true);
    file_put_contents($private . '/toa-token', "  test-key  \n");
    putenv('FTCDASH_PRIVATE_DIR=' . $private);
    if (ftcdash_credential('FTCDASH_TEST_MISSING_KEY', ['ftcdash-toa-key', 'toa-token'], $dir) !== 'test-key') {
        throw new RuntimeException('The private directory credential was not found or trimmed.');
    }
    $cache = ftcdash_cache_dir($dir, 'ftcdash-toa-cache');
    if ($cache !== $private . '/ftcdash-toa-cache' || !is_dir($cache) || !is_writable($cache)) {
        throw new RuntimeException('The cache did not follow the private directory.');
    }
    if (toa_cooling_down($cache)) {
        throw new RuntimeException('A fresh cache directory reported a cooldown.');
    }
    toa_start_cooldown($cache);
    if (!toa_cooling_down($cache)) {
        throw new RuntimeException('The cooldown marker was not honoured.');
    }
    $team = toa_team_summary(['team_number' => 7252, 'team_name_short' => 'Vicious Volts',
        'team_name_long' => 'Shelby Junior High School', 'school_name' => null, 'city' => 'Utica']);
    if ($team !== ['teamNumber' => 7252, 'nameShort' => 'Vicious Volts',
        'nameFull' => 'Shelby Junior High School', 'schoolName' => null]) {
        throw new RuntimeException('An Orange Alliance team was not trimmed to the search fields.');
    }
    $found = toa_team_search([
        ['type' => 'event', 'event_key' => '2627-FIM-RHQ', 'team_number' => 1],
        ['type' => 'team', 'team_number' => 7252, 'team_name_short' => 'Vicious Volts'],
        ['type' => 'team', 'team_number' => null],
        ['type' => 'team', 'team_number' => 7045, 'team_name_short' => 'BLOWNFUSES'],
    ], 8);
    if (array_column($found, 'teamNumber') !== [7252, 7045]) {
        throw new RuntimeException('An Orange Alliance search was not filtered to its teams.');
    }
    putenv('FTCDASH_PRIVATE_DIR');
    foreach (['toa-token', 'ftcdash-toa-cache/cooldown'] as $name) {
        if (is_file($private . '/' . $name)) unlink($private . '/' . $name);
    }
    if (is_dir($private . '/ftcdash-toa-cache')) rmdir($private . '/ftcdash-toa-cache');
    if (is_dir($private)) rmdir($private);

    echo "Orange Alliance cache tests passed.\n";
} finally {
    foreach (['sample.json', 'sample.json.lock'] as $name) {
        if (is_file($dir . '/' . $name)) unlink($dir . '/' . $name);
    }
    if (is_dir($dir)) rmdir($dir);
}
