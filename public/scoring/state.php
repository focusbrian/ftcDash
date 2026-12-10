<?php
/**
 * Live score for one room, for the scorer routes in the app (`#/score/<room>`, `#/score/<room>/red`,
 * `#/score/<room>/blue`). The app is also served from GitHub Pages, so the endpoint is CORS-open and
 * answers a preflight: the red phone, the blue phone and the board are three browsers, often on three
 * networks. Anyone with a room code can write to that room, exactly as the scouting tool is unlinked
 * rather than authenticated — keep the link to the room you are scoring.
 */

require __DIR__ . '/lib.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
// A cached board is worse than none: it would sit on a score the field has already moved past.
header('Cache-Control: no-store, max-age=0');
header('X-Accel-Expires: 0');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    if ($method === 'GET') {
        $room = fsl_room($_GET['room'] ?? '');
        echo json_encode(fsl_room_state($room), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['ok' => false, 'error' => 'Only GET and POST are supported.']);
        exit;
    }
    $input = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($input)) {
        throw new RuntimeException('That score could not be read.');
    }
    echo json_encode(fsl_apply($input), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
} catch (FslConflict $conflict) {
    // The scorekeeper's page is behind a reset: hand it the room instead of taking the write.
    http_response_code(409);
    echo json_encode(['ok' => false, 'error' => $conflict->getMessage(), 'state' => $conflict->state],
        JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
} catch (Throwable $error) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $error->getMessage()]);
}
