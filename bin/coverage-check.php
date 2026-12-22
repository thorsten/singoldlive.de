<?php

declare(strict_types=1);

/**
 * Fails when the line coverage in a Clover report is below the threshold.
 *
 * Usage: php bin/coverage-check.php var/coverage/clover.xml 80
 */

$file = $argv[1] ?? 'var/coverage/clover.xml';
$threshold = (float) ($argv[2] ?? 80);

if (!is_file($file)) {
    fwrite(STDERR, "Coverage report not found: {$file}\n");
    exit(1);
}

$xml = simplexml_load_file($file);
if (false === $xml) {
    fwrite(STDERR, "Coverage report is not valid XML: {$file}\n");
    exit(1);
}

$metrics = $xml->project->metrics;
$total = (int) $metrics['statements'];
$covered = (int) $metrics['coveredstatements'];
$percent = 0 === $total ? 100.0 : ($covered / $total) * 100;

printf("Line coverage: %.2f %% (%d/%d), threshold %.0f %%\n", $percent, $covered, $total, $threshold);

exit($percent >= $threshold ? 0 : 1);
