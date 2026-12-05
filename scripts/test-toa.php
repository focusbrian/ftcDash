<?php
declare(strict_types=1);
require __DIR__ . '/../public/toa/lib.php';

$dir = sys_get_temp_dir() . '/ftcdash-toa-test-' . bin2hex(random_bytes(8));
$calls = 0;
try {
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
    echo "Orange Alliance cache tests passed.\n";
} finally {
    foreach (['sample.json', 'sample.json.lock'] as $name) {
        if (is_file($dir . '/' . $name)) unlink($dir . '/' . $name);
    }
    if (is_dir($dir)) rmdir($dir);
}
