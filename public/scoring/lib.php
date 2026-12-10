<?php
/**
 * Storage for the live scorer. One small JSON file per room, written by replacing the file atomically:
 * the red phone, the blue phone and the board all touch the same room, and each side only ever writes
 * its own half, so the two scorers cannot overwrite each other.
 *
 * Nothing here talks to a data provider. The point values live in `src/lib/scoring.ts`, which the
 * scorer pages and the board both score with; the server's job is to keep the counts.
 */

/** Same ceiling as the client: no counter can plausibly pass this in one match. */
const FSL_MAX_COUNT = 99;

/** A side write that arrived after the board had already started the next match. */
class FslConflict extends RuntimeException
{
    /** @param array<string, mixed> $state the room as it stands, so the page can adopt it */
    public function __construct(public readonly array $state)
    {
        parent::__construct('The board has started a new match.');
    }
}

/** A room code is typed from a link, so it is short and made of plain characters. */
const FSL_ROOM = '/^[A-Z0-9]{1,12}$/';

/** The counts one alliance keeps. Keys match SCORE_ACTIONS in src/lib/scoring.ts. */
const FSL_FIELDS = [
    'auto' => ['leave', 'park', 'tips'],
    'teleop' => ['tips', 'hive', 'garden', 'flower', 'ownership', 'park'],
    'fouls' => ['minor', 'major'],
];

/** How many finished matches a room remembers; a whole event is an afternoon, not a season. */
const FSL_HISTORY = 40;

/** An alliance is two robots, so two numbers are stored per side. */
const FSL_TEAMS = 2;

function fsl_data_dir(): string
{
    return __DIR__ . '/data';
}

function fsl_room_path(string $room): string
{
    return fsl_data_dir() . '/' . $room . '.json';
}

function fsl_empty_tally(): array
{
    $tally = ['teams' => [null, null]];
    foreach (FSL_FIELDS as $group => $keys) {
        $tally[$group] = array_fill_keys($keys, 0);
    }
    return $tally;
}

/** @return array{room: string, matchNumber: int, label: string, red: array, blue: array, redAt: ?string, blueAt: ?string, updatedAt: ?string, resetAt: ?string, history: list<array<string, mixed>>} */
function fsl_empty(string $room, int $matchNumber = 1): array
{
    return [
        'room' => $room,
        'matchNumber' => $matchNumber,
        'label' => 'Match ' . $matchNumber,
        'red' => fsl_empty_tally(),
        'blue' => fsl_empty_tally(),
        'redAt' => null,
        'blueAt' => null,
        'updatedAt' => null,
        'resetAt' => null,
        'history' => [],
    ];
}

function fsl_room(mixed $value): string
{
    $room = strtoupper((string) preg_replace('/[^A-Za-z0-9]/', '', (string) $value));
    if ($room === '' || preg_match(FSL_ROOM, $room) !== 1) {
        throw new RuntimeException('That room code is not valid.');
    }
    return $room;
}

function fsl_label(mixed $value): string
{
    if (!is_string($value)) {
        return '';
    }
    $clean = trim((string) preg_replace('/\s+/u', ' ', $value));
    // mbstring is not on every host, so cut bytes and step back out of any partial UTF-8 sequence.
    $cut = substr($clean, 0, 40);
    while ($cut !== '' && preg_match('//u', $cut) !== 1) {
        $cut = substr($cut, 0, -1);
    }
    return $cut;
}

function fsl_count(mixed $value): int
{
    if (!is_numeric($value)) {
        return 0;
    }
    return max(0, min(FSL_MAX_COUNT, (int) round((float) $value)));
}

/**
 * A tally is rebuilt from the field list above, so an unknown key or a silly number is dropped rather
 * than stored: the board only ever reads numbers it knows how to score.
 */function fsl_tally(mixed $input): array
{
    $tally = fsl_empty_tally();
    if (!is_array($input)) {
        return $tally;
    }
    foreach (FSL_FIELDS as $group => $keys) {
        $section = is_array($input[$group] ?? null) ? $input[$group] : [];
        foreach ($keys as $key) {
            $tally[$group][$key] = fsl_count($section[$key] ?? 0);
        }
    }
    $teams = is_array($input['teams'] ?? null) ? array_values($input['teams']) : [];
    for ($index = 0; $index < FSL_TEAMS; $index += 1) {
        $team = $teams[$index] ?? null;
        $tally['teams'][$index] = is_numeric($team) && (int) $team > 0 && (int) $team <= 999999
            ? (int) $team
            : null;
    }
    return $tally;
}

/** Whether a half actually holds a match: a score, a team number, or anything counted. */
function fsl_played(array $tally): bool
{
    foreach ($tally['teams'] as $team) {
        if (is_int($team)) {
            return true;
        }
    }
    foreach (FSL_FIELDS as $group => $keys) {
        foreach ($keys as $key) {
            if (($tally[$group][$key] ?? 0) !== 0) {
                return true;
            }
        }
    }
    return false;
}

/** @return list<array<string, mixed>> the stored history, newest first, with every tally validated */
function fsl_history(mixed $input): array
{
    if (!is_array($input)) {
        return [];
    }
    $history = [];
    foreach ($input as $record) {
        if (!is_array($record)) {
            continue;
        }
        $finishedAt = is_string($record['finishedAt'] ?? null) ? $record['finishedAt'] : '';
        $id = is_string($record['id'] ?? null) && $record['id'] !== '' ? $record['id'] : $finishedAt;
        $history[] = [
            'id' => $id,
            'label' => fsl_label($record['label'] ?? ''),
            'red' => fsl_tally($record['red'] ?? null),
            'blue' => fsl_tally($record['blue'] ?? null),
            'finishedAt' => $finishedAt,
        ];
    }
    return array_slice($history, 0, FSL_HISTORY);
}

/**
 * The room as the app reads it. A missing file is an empty room rather than an error: opening a fresh
 * code is the normal way a match starts.
 *
 * @return array{room: string, label: string, red: array, blue: array, redAt: ?string, blueAt: ?string, updatedAt: ?string}
 */
function fsl_room_state(string $room): array
{
    $state = fsl_empty($room);
    $path = fsl_room_path($room);
    if (!is_file($path)) {
        return $state;
    }
    $raw = @file_get_contents($path);
    if (!is_string($raw) || trim($raw) === '') {
        return $state;
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return $state;
    }
    $number = is_numeric($decoded['matchNumber'] ?? null) ? max(1, (int) $decoded['matchNumber']) : 1;
    $state['matchNumber'] = $number;
    $state['label'] = fsl_label($decoded['label'] ?? '') ?: ('Match ' . $number);
    $state['red'] = fsl_tally($decoded['red'] ?? null);
    $state['blue'] = fsl_tally($decoded['blue'] ?? null);
    $state['history'] = fsl_history($decoded['history'] ?? null);
    foreach (['redAt', 'blueAt', 'updatedAt', 'resetAt'] as $key) {
        $state[$key] = is_string($decoded[$key] ?? null) && $decoded[$key] !== '' ? $decoded[$key] : null;
    }
    return $state;
}

function fsl_write(string $room, array $state): void
{
    $dir = fsl_data_dir();
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('The scoring data folder could not be created.');
    }
    $json = json_encode($state, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        throw new RuntimeException('The score could not be encoded.');
    }
    // Written beside the room and renamed over it, so a reader never sees half a file. The rename is
    // atomic on the same filesystem, which is the only case that matters here; a Windows machine
    // holding the file open for a moment (a virus scanner, usually) gets a few retries.
    $path = fsl_room_path($room);
    $temp = $path . '.' . bin2hex(random_bytes(4)) . '.tmp';
    $written = @file_put_contents($temp, $json . "\n") !== false;
    $moved = false;
    for ($attempt = 0; $written && $attempt < 4 && !$moved; $attempt += 1) {
        if ($attempt > 0) {
            usleep(20000);
        }
        $moved = @rename($temp, $path);
    }
    if (!$moved) {
        @unlink($temp);
        throw new RuntimeException('The score could not be saved — check scoring/data permissions.');
    }
}

/**
 * Applies one posted change and returns the room. `side` replaces that alliance's counts and leaves
 * the other alone; `reset` starts the room again with a new label.
 *
 * A side write also says which match it belongs to (`since`, the room's `resetAt` when the page last
 * read it). If the board has started a new match since, the write is refused with the current room, so
 * a scorekeeper who had not noticed the reset cannot write the finished match back onto the new one.
 *
 * @param array<string, mixed> $input
 * @return array{room: string, label: string, red: array, blue: array, redAt: ?string, blueAt: ?string, updatedAt: ?string, resetAt: ?string, history: list<array<string, mixed>>}
 */
function fsl_apply(array $input): array
{
    $room = fsl_room($input['room'] ?? '');
    $action = is_string($input['action'] ?? null) ? $input['action'] : 'side';
    $state = fsl_room_state($room);
    $now = gmdate('c');

    if ($action === 'reset') {
        // The match that just ended joins the history, unless nobody scored it.
        $history = $state['history'];
        if (fsl_played($state['red']) || fsl_played($state['blue'])) {
            array_unshift($history, [
                // The board deletes by this id, and two matches can end inside the same second.
                'id' => bin2hex(random_bytes(6)),
                'label' => $state['label'],
                'red' => $state['red'],
                'blue' => $state['blue'],
                'finishedAt' => $now,
            ]);
            $history = array_slice($history, 0, FSL_HISTORY);
        }
        // Match names count up from 1, so a room scored all afternoon still reads in order.
        $number = (int) ($state['matchNumber'] ?? 1) + 1;
        $state = fsl_empty($room, $number);
        $state['label'] = fsl_label($input['label'] ?? '') ?: ('Match ' . $number);
        $state['history'] = $history;
        $state['updatedAt'] = $now;
        $state['resetAt'] = $now;
        fsl_write($room, $state);
        return $state;
    }

    if ($action === 'label') {
        $state['label'] = fsl_label($input['label'] ?? '');
        $state['updatedAt'] = $now;
        fsl_write($room, $state);
        return $state;
    }

    if ($action === 'delete') {
        // One finished match leaves the list, by the id it was filed with (older rooms fall back to the
        // time they carry).
        $id = is_string($input['matchId'] ?? null) ? $input['matchId'] : '';
        $kept = [];
        $removed = false;
        foreach ($state['history'] as $record) {
            $key = $record['id'] ?? $record['finishedAt'] ?? '';
            if (!$removed && ($key === $id || ($record['finishedAt'] ?? '') === $id)) {
                $removed = true;
                continue;
            }
            $kept[] = $record;
        }
        if (!$removed) {
            throw new RuntimeException('That match is not in the room any more.');
        }
        $state['history'] = $kept;
        $state['updatedAt'] = $now;
        fsl_write($room, $state);
        return $state;
    }

    if ($action !== 'side') {
        throw new RuntimeException('Unknown scoring action.');
    }
    $side = is_string($input['side'] ?? null) ? strtolower($input['side']) : '';
    if ($side !== 'red' && $side !== 'blue') {
        throw new RuntimeException('Pick red or blue.');
    }
    // A page that has not seen the latest reset would be scoring the previous match.
    $since = is_string($input['since'] ?? null) ? $input['since'] : null;
    if ($since !== $state['resetAt']) {
        throw new FslConflict($state);
    }
    $state[$side] = fsl_tally($input['tally'] ?? null);
    $state[$side . 'At'] = $now;
    if (array_key_exists('label', $input)) {
        $state['label'] = fsl_label($input['label']);
    }
    $state['updatedAt'] = $now;
    fsl_write($room, $state);
    return $state;
}
