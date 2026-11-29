<?php
/**
 * Storage and validation for the scouting tool. Reports are one JSON file next to this code, written
 * under an exclusive lock: a competition means several phones posting at once, and losing a report to
 * a race is worse than the occasional retry.
 *
 * Nothing here talks to FTC Scout. The pickers in view.php ask the API directly from the browser, so
 * the shape of the game data lives in one place (that page's script) instead of here as well.
 */

/** A match is short: no counter can plausibly pass this, and it keeps a stuck button out of the data. */
const FSC_MAX_COUNT = 99;

/** Guard against the file growing until it cannot be read; 20000 reports is a season of events. */
const FSC_MAX_REPORTS = 20000;

/**
 * The four legal starting positions, named the way the field is taped: audience/backstage, then the
 * east or west end. The keys are what gets stored; the labels are what a scout sees.
 */
const FSC_STARTS = [
    'ae' => 'Audience · E',
    'aw' => 'Audience · W',
    'be' => 'Backstage · E',
    'bw' => 'Backstage · W',
];

function fsc_data_dir(): string
{
    return __DIR__ . '/data';
}

function fsc_reports_path(): string
{
    return fsc_data_dir() . '/reports.json';
}

/**
 * The form's field list, sent to the page as JSON so the markup and the validation can never drift:
 * add a counter here and it appears on the phone and is accepted by the server.
 *
 * @return array{starts: list<array{key: string, label: string}>, auton: array, teleop: array}
 */
function fsc_schema(): array
{
    $starts = [];
    foreach (FSC_STARTS as $key => $label) {
        $starts[] = ['key' => $key, 'label' => $label];
    }

    return [
        'starts' => $starts,
        'auton' => [
            'label' => 'Auton',
            'toggles' => [
                ['key' => 'leave', 'label' => 'Leave'],
                ['key' => 'park', 'label' => 'Park'],
            ],
            'pairs' => [
                ['key' => 'pollen', 'label' => 'Pollen'],
                ['key' => 'nectar', 'label' => 'Nectar'],
            ],
            'start' => true,
        ],
        'teleop' => [
            'label' => 'Teleop',
            'toggles' => [
                ['key' => 'park', 'label' => 'Park'],
            ],
            'pairs' => [
                ['key' => 'pollen', 'label' => 'Pollen'],
                ['key' => 'nectar', 'label' => 'Nectar'],
            ],
            'rating' => ['key' => 'defense', 'label' => 'Defense', 'max' => 5],
            'count' => ['key' => 'fouls', 'label' => 'Penalties'],
            'start' => false,
        ],
    ];
}

/** @return list<array<string, mixed>> every stored report, oldest first */
function fsc_reports(): array
{
    $path = fsc_reports_path();
    if (!is_file($path)) {
        return [];
    }
    $raw = @file_get_contents($path);
    if (!is_string($raw) || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return [];
    }
    return array_values(array_filter($decoded, 'is_array'));
}

/** @param list<array<string, mixed>> $reports */
function fsc_encode_reports(array $reports): string
{
    $json = json_encode($reports, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        throw new RuntimeException('Could not encode the reports.');
    }
    return $json . "\n";
}

/**
 * Appends one report and returns it with the id and timestamp the server assigned. The read-modify-
 * write runs under LOCK_EX on the file itself, so two phones tapping Save together both land.
 *
 * @param array<string, mixed> $report
 * @return array<string, mixed>
 */
function fsc_append_report(array $report): array
{
    $dir = fsc_data_dir();
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('The scouting data folder could not be created.');
    }
    $handle = @fopen(fsc_reports_path(), 'c+b');
    if ($handle === false) {
        throw new RuntimeException('The reports file is not writable — check scouting/data permissions.');
    }

    try {
        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('The reports file is busy.');
        }
        $raw = (string) stream_get_contents($handle);
        $stored = $raw === '' ? [] : json_decode($raw, true);
        if (!is_array($stored)) {
            $stored = [];
        }
        $stored = array_values(array_filter($stored, 'is_array'));
        if (count($stored) >= FSC_MAX_REPORTS) {
            throw new RuntimeException('The reports file is full.');
        }
        $report['id'] = bin2hex(random_bytes(6));
        $report['at'] = gmdate('c');
        $stored[] = $report;
        $json = fsc_encode_reports($stored);
        if (!ftruncate($handle, 0) || rewind($handle) === false) {
            throw new RuntimeException('The reports file could not be rewritten.');
        }
        if (fwrite($handle, $json) === false) {
            throw new RuntimeException('The report could not be saved.');
        }
        fflush($handle);
        return $report;
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

function fsc_text(mixed $value, int $max): string
{
    if (!is_string($value)) {
        return '';
    }
    $clean = trim((string) preg_replace('/\s+/u', ' ', $value));
    // mbstring is not on every host, so cut bytes and step back out of any partial UTF-8 sequence.
    $cut = substr($clean, 0, $max);
    while ($cut !== '' && preg_match('//u', $cut) !== 1) {
        $cut = substr($cut, 0, -1);
    }
    return $cut;
}

function fsc_int(mixed $value, int $min, int $max): int
{
    if (!is_numeric($value)) {
        return $min;
    }
    return max($min, min($max, (int) round((float) $value)));
}

function fsc_flag(mixed $value): bool
{
    return $value === true || $value === 1 || $value === '1' || $value === 'true';
}

/**
 * Checks one posted report against the field list above. Anything unrecognised is dropped rather
 * than stored, so the reader never has to defend itself against a hand-written POST.
 *
 * @param array<string, mixed> $input
 * @return array<string, mixed>
 */
function fsc_validate_report(array $input): array
{
    $event = strtoupper((string) preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($input['event'] ?? '')));
    if ($event === '' || strlen($event) > 16) {
        throw new RuntimeException('Pick an event first.');
    }
    $team = fsc_int($input['team'] ?? 0, 0, 999999);
    if ($team < 1) {
        throw new RuntimeException('Pick a robot first.');
    }
    $match = fsc_int($input['match'] ?? 0, 0, 9999);
    if ($match < 1) {
        throw new RuntimeException('Pick a match first.');
    }
    $schema = fsc_schema();
    $alliance = fsc_text($input['alliance'] ?? '', 8);
    $alliance = in_array($alliance, ['Red', 'Blue', 'Solo'], true) ? $alliance : '';

    $autonIn = is_array($input['auton'] ?? null) ? $input['auton'] : [];
    $auton = [
        'leave' => fsc_flag($autonIn['leave'] ?? false),
        'park' => fsc_flag($autonIn['park'] ?? false),
        'start' => array_key_exists((string) ($autonIn['start'] ?? ''), FSC_STARTS)
            ? (string) $autonIn['start']
            : null,
    ];
    foreach ($schema['auton']['pairs'] as $pair) {
        $key = $pair['key'];
        $auton[$key . 'Made'] = fsc_int($autonIn[$key . 'Made'] ?? 0, 0, FSC_MAX_COUNT);
        $auton[$key . 'Missed'] = fsc_int($autonIn[$key . 'Missed'] ?? 0, 0, FSC_MAX_COUNT);
    }

    $teleopIn = is_array($input['teleop'] ?? null) ? $input['teleop'] : [];
    $teleop = [
        'park' => fsc_flag($teleopIn['park'] ?? false),
        'defense' => fsc_int($teleopIn['defense'] ?? 0, 0, 5),
        'fouls' => fsc_int($teleopIn['fouls'] ?? 0, 0, FSC_MAX_COUNT),
    ];
    foreach ($schema['teleop']['pairs'] as $pair) {
        $key = $pair['key'];
        $teleop[$key . 'Made'] = fsc_int($teleopIn[$key . 'Made'] ?? 0, 0, FSC_MAX_COUNT);
        $teleop[$key . 'Missed'] = fsc_int($teleopIn[$key . 'Missed'] ?? 0, 0, FSC_MAX_COUNT);
    }

    $phases = is_array($input['phases'] ?? null) ? $input['phases'] : [];
    $level = fsc_text($input['level'] ?? 'Quals', 16);
    $level = in_array($level, ['Quals', 'Semis', 'Finals', 'DoubleElim'], true) ? $level : 'Quals';

    return [
        'event' => $event,
        'season' => fsc_int($input['season'] ?? 0, 0, 2100),
        'match' => $match,
        'level' => $level,
        'team' => $team,
        'alliance' => $alliance,
        'phases' => [
            'auton' => fsc_flag($phases['auton'] ?? false),
            'teleop' => fsc_flag($phases['teleop'] ?? false),
        ],
        'auton' => $auton,
        'teleop' => $teleop,
        'notes' => fsc_text($input['notes'] ?? '', 600),
        'scout' => fsc_text($input['scout'] ?? '', 40),
    ];
}
