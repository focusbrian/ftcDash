<?php
declare(strict_types=1);

/**
 * The event livestream lookup for the match page: `GET /stream/?url=<event livestream URL>` answers
 * which broadcasts that URL is made of and when each went on air.
 *
 * FTC Scout publishes one stream URL per event and nothing per match, so where a match falls in the
 * stream has to be worked out: the match carries the clock time it started, and YouTube's broadcast
 * page carries the clock time the broadcast started. A browser can read neither page — neither sends
 * CORS headers — so the reading happens here. The endpoint is CORS-open like `/scoring/`, because
 * the app is also served from GitHub Pages.
 */

require __DIR__ . '/lib.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Cache-Control: no-store, max-age=0');
header('X-Accel-Expires: 0');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    if ($method !== 'GET') {
        http_response_code(405);
        echo json_encode(['error' => 'Only GET requests are supported.']);
        exit;
    }
    $url = $_GET['url'] ?? null;
    if (!is_string($url) || $url === '' || strlen($url) > 500) {
        throw new InvalidArgumentException('Pass the event livestream URL as ?url=.');
    }
    $documentRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
    if ($documentRoot === false || !is_dir($documentRoot)) {
        throw new RuntimeException('Cannot determine the server document root.');
    }
    // Broadcast start times do not change once a stream is over, so the answer sits for a while:
    // every lookup costs two page reads off YouTube.
    $cacheDir = ftcdash_cache_dir($documentRoot, 'ftcdash-stream-cache');
    $cached = toa_cache($cacheDir, 'stream-' . md5($url), 900, static function () use ($url): array {
        return ['streams' => stream_resolve($url)];
    }, 'Livestream lookup');
    echo json_encode($cached['data'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $error) {
    http_response_code(400);
    echo json_encode(['error' => $error->getMessage()]);
} catch (Throwable $error) {
    error_log('FTC Dash livestream: ' . $error->getMessage());
    http_response_code(502);
    echo json_encode(['error' => 'The livestream page could not be read.']);
}
