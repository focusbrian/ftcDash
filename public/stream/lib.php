<?php
declare(strict_types=1);

require_once __DIR__ . '/../toa/lib.php';

/**
 * Reading an event's livestream into the broadcasts it is made of. The page an event links to is
 * either a YouTube video or an index of the event's days (FIRST in Michigan publishes one), and a
 * YouTube watch page says when the broadcast went on air — which, against a match's own start time,
 * is what turns a match into a timestamp in the stream. The app's parsers live in
 * `src/lib/stream.ts`; this is the same reading, for the host that has PHP.
 */

const STREAM_PAGE_HOSTS = [
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'youtu.be',
    'www.youtu.be',
    'youtube-nocookie.com',
    'www.youtube-nocookie.com',
    'fimav.us',
    'www.fimav.us',
];

/** Pages that index an event's streams rather than being one. */
const STREAM_INDEX_HOSTS = ['fimav.us', 'www.fimav.us'];

/** True for a stream URL this module can read: a YouTube link or an event's index page. */
function stream_is_page(string $url): bool
{
    $parts = parse_url($url);
    if (!is_array($parts) || !isset($parts['scheme'], $parts['host'])) {
        return false;
    }
    $scheme = strtolower((string) $parts['scheme']);
    if ($scheme !== 'https' && $scheme !== 'http') {
        return false;
    }
    return in_array(strtolower((string) $parts['host']), STREAM_PAGE_HOSTS, true);
}

/** The id of the YouTube video a link points at, or null when it is not one. */
function stream_youtube_id(string $url): ?string
{
    $parts = parse_url($url);
    if (!is_array($parts) || !isset($parts['scheme'], $parts['host'])) {
        return null;
    }
    $scheme = strtolower((string) $parts['scheme']);
    if ($scheme !== 'https' && $scheme !== 'http') {
        return null;
    }
    $host = strtolower((string) $parts['host']);
    if (!in_array($host, STREAM_PAGE_HOSTS, true) || in_array($host, STREAM_INDEX_HOSTS, true)) {
        return null;
    }
    $segments = array_values(array_filter(explode('/', (string) ($parts['path'] ?? '')), static function (string $part): bool {
        return $part !== '';
    }));
    $first = $segments[0] ?? '';
    $id = null;
    if ($host === 'youtu.be' || $host === 'www.youtu.be') {
        $id = $segments[0] ?? null;
    } elseif ($first === 'watch') {
        $query = [];
        parse_str((string) ($parts['query'] ?? ''), $query);
        $id = isset($query['v']) && is_string($query['v']) ? $query['v'] : null;
    } elseif (in_array($first, ['live', 'embed', 'shorts', 'v'], true)) {
        $id = $segments[1] ?? null;
    }
    return is_string($id) && preg_match('/^[A-Za-z0-9_-]{6,20}$/', $id) === 1 ? $id : null;
}

/** One page, read as text. Anything but a 200 is a failure worth naming in the log. */
function stream_fetch(string $url): string
{
    $context = stream_context_create(['http' => [
        'method' => 'GET',
        'header' => "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            . "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36\r\n"
            . "Accept-Language: en-US,en;q=0.9\r\nAccept: text/html\r\n",
        'timeout' => 12,
        'ignore_errors' => true,
        'follow_location' => 1,
        'max_redirects' => 3,
    ]]);
    $body = @file_get_contents($url, false, $context);
    $status = $http_response_header[0] ?? '';
    if ($body === false || preg_match('/^HTTP\/\S+ 200\b/', $status) !== 1) {
        throw new RuntimeException('could not read ' . $url . ' (' . $status . ')');
    }
    return $body;
}

/** A string as it was written inside the page's JSON, back to the text it stands for. */
function stream_javascript_string(string $raw): string
{
    $decoded = json_decode('"' . $raw . '"');
    return is_string($decoded) ? $decoded : $raw;
}

/**
 * What a YouTube watch page says about a broadcast: its title, when it went on air and how long it
 * ran. Read out of the player data the page embeds; a studio upload has no broadcast, so its upload
 * date stands in for the start.
 *
 * @return array{title: ?string, startAt: ?string, lengthSeconds: ?int, liveNow: bool}
 */
function stream_youtube_page(string $html): array
{
    $title = null;
    if (preg_match('/"videoDetails":\{[^{}]*?"title":"((?:[^"\\\\]|\\\\.)*)"/', $html, $match) === 1) {
        $title = stream_javascript_string($match[1]);
    }
    $startAt = null;
    if (preg_match('/"startTimestamp":"([^"]+)"/', $html, $match) === 1) {
        $startAt = $match[1];
    } elseif (preg_match('/"publishDate":"([^"]+)"/', $html, $match) === 1) {
        $startAt = $match[1];
    }
    $length = null;
    if (preg_match('/"lengthSeconds":"(\d+)"/', $html, $match) === 1) {
        $seconds = (int) $match[1];
        $length = $seconds > 0 ? $seconds : null;
    }
    return [
        'title' => $title,
        'startAt' => $startAt,
        'lengthSeconds' => $length,
        'liveNow' => str_contains($html, '"isLiveNow":true'),
    ];
}

/**
 * Every YouTube video a page links to, with the words beside the link: an event's stream index names
 * each day there, which is the only thing that tells one stream from the next on the page.
 *
 * @return array<int, array{id: string, label: string}>
 */
function stream_youtube_links(string $html): array
{
    $pattern = '/<a\b[^>]*\bhref\s*=\s*["\']([^"\']+)["\'][^>]*>([\s\S]*?)<\/a>/i';
    if (preg_match_all($pattern, $html, $matches, PREG_SET_ORDER) === false) {
        return [];
    }
    $links = [];
    $seen = [];
    foreach ($matches as $match) {
        $id = stream_youtube_id(html_entity_decode($match[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        if ($id === null || isset($seen[$id])) {
            continue;
        }
        $seen[$id] = true;
        $text = strip_tags($match[2]);
        $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = preg_replace('/\s+/u', ' ', $text);
        $links[] = ['id' => $id, 'label' => trim(is_string($text) ? $text : '')];
    }
    return $links;
}

function stream_sort_key(array $video): int
{
    $start = is_string($video['startAt'] ?? null) ? strtotime($video['startAt']) : false;
    return $start === false ? PHP_INT_MAX : $start;
}

/**
 * One broadcast, with whatever its watch page says. A page that will not load leaves the video
 * usable and only its start unknown.
 */
function stream_read_video(string $id, string $label): array
{
    $page = null;
    try {
        $page = stream_youtube_page(stream_fetch('https://www.youtube.com/watch?v=' . $id));
    } catch (Throwable $error) {
        error_log('FTC Dash livestream: ' . $error->getMessage());
    }
    $title = is_array($page) && is_string($page['title'] ?? null) ? $page['title'] : '';
    return [
        'id' => $id,
        'url' => 'https://www.youtube.com/watch?v=' . $id,
        // The page's own title reads better than the anchor text on an index page (`Day 1` is the
        // same video, with `(Youtube)` glued to it); the anchor is still the fallback.
        'label' => $title !== '' ? $title : $label,
        'startAt' => $page['startAt'] ?? null,
        'lengthSeconds' => $page['lengthSeconds'] ?? null,
        'liveNow' => (bool) ($page['liveNow'] ?? false),
    ];
}

/**
 * The broadcasts an event's livestream URL points at. An index page is followed one level deep: the
 * page itself, then each video on it, earliest first.
 *
 * @return array<int, array{id: string, url: string, label: string, startAt: ?string, lengthSeconds: ?int, liveNow: bool}>
 */
function stream_resolve(string $url): array
{
    if (!stream_is_page($url)) {
        return [];
    }
    $direct = stream_youtube_id($url);
    if ($direct !== null) {
        return [stream_read_video($direct, '')];
    }
    $links = array_slice(stream_youtube_links(stream_fetch($url)), 0, 8);
    $videos = [];
    foreach ($links as $link) {
        $videos[] = stream_read_video($link['id'], $link['label']);
    }
    usort($videos, static function (array $a, array $b): int {
        return stream_sort_key($a) <=> stream_sort_key($b);
    });
    return $videos;
}
