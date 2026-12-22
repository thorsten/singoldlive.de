<?php

declare(strict_types=1);

namespace App\Command;

use App\Live\Collector\DailyRun;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:daily', description: 'Fetch the plants and delete data past its retention, like the daily cron')]
final readonly class DailyCommand
{
    public function __construct(
        private DailyRun $daily,
    ) {}

    public function __invoke(SymfonyStyle $io): int
    {
        $result = $this->daily->run();
        $io->writeln('plants    ' . $result['plants']);
        foreach ($result['deleted'] as $table => $count) {
            $io->writeln(sprintf('deleted   %s: %d', $table, $count));
        }

        return Command::SUCCESS;
    }
}
