<?php
declare(strict_types=1);
require __DIR__ . '/../public/scoring/lib.php';

$dir = __DIR__ . '/../public/scoring/data';
$room = 'TEST' . strtoupper(bin2hex(random_bytes(3)));
$path = fsl_room_path($room);
try {
    $fresh = fsl_room_state($room);
    if ($fresh['label'] !== 'Match 1' || $fresh['matchNumber'] !== 1 ||
        $fresh['red']['auto']['tips'] !== 0 || $fresh['history'] !== []) {
        throw new RuntimeException('A room that does not exist yet was not an empty first match.');
    }
    $state = fsl_apply([
        'room' => strtolower($room),
        'side' => 'red',
        'label' => '  Q12   final ',
        'tally' => ['teams' => [7045, 10136], 'auto' => ['leave' => 2, 'park' => 1, 'tips' => 1],
            'teleop' => ['tips' => 2, 'hive' => 3, 'garden' => 4, 'flower' => 5, 'ownership' => 1, 'park' => 2],
            'fouls' => ['minor' => 1, 'major' => 1]],
    ]);
    if ($state['room'] !== $room || $state['label'] !== 'Q12 final' ||
        $state['red']['teleop']['hive'] !== 3 || $state['redAt'] === null) {
        throw new RuntimeException('A red tally was not stored and labelled: ' . json_encode($state));
    }
    if ($state['red']['teams'] !== [7045, 10136]) {
        throw new RuntimeException('The red team numbers were not stored: ' . json_encode($state['red']['teams']));
    }
    if ($state['blue']['teleop']['hive'] !== 0) {
        throw new RuntimeException('Writing red invented blue counts.');
    }
    // Blue writes only its own half, and leaves red's counts and label untouched.
    $blue = fsl_apply([
        'room' => $room,
        'side' => 'blue',
        'tally' => ['teleop' => ['flower' => 2], 'fouls' => ['major' => 3]],
    ]);
    if ($blue['red']['teleop']['hive'] !== 3 || $blue['label'] !== 'Q12 final' ||
        $blue['blue']['fouls']['major'] !== 3 || $blue['blue']['teleop']['flower'] !== 2) {
        throw new RuntimeException('A blue write disturbed the red half or the label: ' . json_encode($blue));
    }
    // Out-of-range and unknown values are dropped, not stored.
    $clamped = fsl_apply([
        'room' => $room,
        'side' => 'red',
        'tally' => ['teams' => [999999999, 'x'], 'auto' => ['leave' => 500, 'park' => -3, 'nonsense' => 9], 'cheat' => 1],
    ]);
    if ($clamped['red']['auto']['leave'] !== 99 || $clamped['red']['auto']['park'] !== 0 ||
        $clamped['red']['teams'] !== [null, null] ||
        array_key_exists('cheat', $clamped['red']) || array_key_exists('nonsense', $clamped['red']['auto'])) {
        throw new RuntimeException('Out-of-range counts or team numbers were not clamped or dropped.');
    }
    $read = fsl_room_state($room);
    if ($read['blue']['fouls']['major'] !== 3 || $read['red']['auto']['leave'] !== 99) {
        throw new RuntimeException('A stored room was not read back.');
    }
    // Reset starts the room again and files the finished match in the history, newest first.
    fsl_apply(['room' => $room, 'side' => 'blue',
        'tally' => ['teams' => [7252, 7253], 'teleop' => ['tips' => 1]]]);
    $reset = fsl_apply(['room' => $room, 'action' => 'reset', 'label' => 'Q13']);
    if ($reset['label'] !== 'Q13' || $reset['red']['auto']['leave'] !== 0 ||
        $reset['blue']['fouls']['major'] !== 0 || $reset['redAt'] !== null || $reset['resetAt'] === null) {
        throw new RuntimeException('Reset did not start the room again.');
    }
    if ($reset['matchNumber'] !== 2) {
        throw new RuntimeException('The match number did not count up: ' . json_encode($reset['matchNumber']));
    }
    if (count($reset['history']) !== 1) {
        throw new RuntimeException('Reset did not file the finished match: ' . json_encode($reset['history']));
    }
    $finished = $reset['history'][0];
    if ($finished['label'] !== 'Q12 final' || $finished['blue']['teams'] !== [7252, 7253] ||
        $finished['red']['auto']['leave'] !== 99 || $finished['finishedAt'] === '') {
        throw new RuntimeException('The history entry lost the match: ' . json_encode($finished));
    }
    // A new match's writes keep the history, and the entry stays in the file.
    $next = fsl_apply(['room' => $room, 'side' => 'red', 'since' => $reset['resetAt'],
        'tally' => ['teams' => [10136, null], 'auto' => ['tips' => 1]]]);
    if (count($next['history']) !== 1 || $next['history'][0]['label'] !== 'Q12 final' ||
        count(fsl_room_state($room)['history']) !== 1) {
        throw new RuntimeException('A write in the new match lost the history.');
    }
    // A reset files the match that just ended, but not a match nobody scored. With no label given the
    // new match is named after its number, counting up from the first.
    $empty = fsl_apply(['room' => $room, 'action' => 'reset', 'label' => '']);
    if (count($empty['history']) !== 2) {
        throw new RuntimeException('The second reset changed the history: ' . json_encode($empty['history']));
    }
    if ($empty['matchNumber'] !== 3 || $empty['label'] !== 'Match 3') {
        throw new RuntimeException('A reset without a label was not named after its number: ' . json_encode($empty));
    }
    $again = fsl_apply(['room' => $room, 'action' => 'reset', 'label' => '']);
    if (count($again['history']) !== 2) {
        throw new RuntimeException('A reset with nothing scored filed an empty match.');
    }
    if ($again['matchNumber'] !== 4 || $again['label'] !== 'Match 4') {
        throw new RuntimeException('The match number did not count up again: ' . json_encode($again));
    }
    // A past match can be thrown away, and only the one that was asked for.
    $newest = $again['history'][0];
    $deleted = fsl_apply(['room' => $room, 'action' => 'delete', 'matchId' => $newest['id']]);
    if (count($deleted['history']) !== 1 || $deleted['history'][0]['id'] === $newest['id']) {
        throw new RuntimeException('The wrong past match was deleted: ' . json_encode($deleted['history']));
    }
    if ($deleted['history'][0]['label'] !== $again['history'][1]['label']) {
        throw new RuntimeException('The older past match did not survive the deletion.');
    }
    if (count(fsl_room_state($room)['history']) !== 1) {
        throw new RuntimeException('The deletion was not stored.');
    }
    try {
        fsl_apply(['room' => $room, 'action' => 'delete', 'matchId' => 'never-filed']);
        throw new RuntimeException('Deleting a match that is not there was accepted.');
    } catch (RuntimeException $error) {
        if (str_contains($error->getMessage(), 'was accepted')) throw $error;
    }
    // A page that still thinks it is scoring the previous match is handed the room instead.
    try {
        fsl_apply(['room' => $room, 'side' => 'red', 'since' => null,
            'tally' => ['auto' => ['tips' => 1]]]);
        throw new RuntimeException('A write from before the reset was accepted.');
    } catch (FslConflict $conflict) {
        if ($conflict->state['room'] !== $room || $conflict->state['resetAt'] !== $again['resetAt']) {
            throw new RuntimeException('The conflict did not carry the room.');
        }
    }
    foreach ([['room' => ''], ['room' => $room, 'side' => 'green'], ['room' => $room, 'action' => 'steal']] as $bad) {
        try {
            fsl_apply($bad);
            throw new RuntimeException('An invalid write was accepted: ' . json_encode($bad));
        } catch (RuntimeException $error) {
            if (str_contains($error->getMessage(), 'was accepted')) throw $error;
        }
    }
    echo "Scoring storage tests passed.\n";
} finally {
    foreach (glob($dir . '/' . $room . '*.json') ?: [] as $file) {
        @unlink($file);
    }
    foreach (glob($dir . '/' . $room . '*.tmp') ?: [] as $file) {
        @unlink($file);
    }
}
