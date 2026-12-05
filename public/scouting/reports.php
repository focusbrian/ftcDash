<?php
/**
 * Read-only JSON of the reports, for the dashboard route in the app (`#/scouting`). The app is served
 * from GitHub Pages as well as from this host, so the response is CORS-open — it only ever reads, and
 * nothing here can be written without a POST to index.php.
 */

require __DIR__ . '/lib.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET');
// A cached report list is worse than a slow one: the dashboard would show the event as unscouted.
header('Cache-Control: no-store, max-age=0');
header('X-Accel-Expires: 0');

$event = strtoupper((string) preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($_GET['event'] ?? '')));
$reports = fsc_reports();
if ($event !== '') {
    $reports = array_values(
        array_filter($reports, static fn (array $report): bool => ($report['event'] ?? '') === $event),
    );
}

// Newest last is how they were written; the reader only averages, so the order does not matter.
echo json_encode(
    ['event' => $event, 'count' => count($reports), 'reports' => $reports],
    JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE,
);
