<?php
/**
 * The scouting tool: one phone-sized page that walks event → match → robot, then records what that
 * robot did in auton and teleop. It is deliberately unlinked from the dashboard — reach it by typing
 * /scouting/ — and the reports it writes are read back by the `#/scouting` route in the app.
 *
 * POST with a JSON body saves a report; GET renders the page.
 */

require __DIR__ . '/lib.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    try {
        $raw = (string) file_get_contents('php://input');
        $input = json_decode($raw, true);
        if (!is_array($input)) {
            throw new RuntimeException('That report could not be read.');
        }
        $report = fsc_append_report(fsc_validate_report($input));
        echo json_encode(['ok' => true, 'report' => $report]);
    } catch (Throwable $error) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => $error->getMessage()]);
    }
    exit;
}

// The page needs no server-side state: the pickers read FTC Scout from the browser, and the robots'
// photos come from the shared asset library, which is a static file next to this folder.
// A host proxy in front of Apache (InMotion runs nginx) will happily hand back yesterday's form, so
// both cache headers go out with every render — a scout must never fill in a stale page.
header('Cache-Control: no-store, max-age=0');
header('X-Accel-Expires: 0');
$schema = fsc_schema();
$savedCount = count(fsc_reports());

require __DIR__ . '/view.php';
