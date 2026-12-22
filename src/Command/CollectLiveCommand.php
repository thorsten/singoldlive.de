<?php

declare(strict_types=1);

namespace App\Command;

use App\Live\Collector\LiveCollector;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:live:collect', description: 'Fetch trains, solar, charging and weather like the cron does')]
final readonly class CollectLiveCommand
{
    public function __construct(
        private LiveCollector $collector,
    ) {}

    public function __invoke(
        SymfonyStyle $io,
        #[Option(description: 'Fetch every source, even if its interval is not over')]
        bool $force = false,
    ): int {
        $result = $force ? $this->collector->collectAll() : $this->collector->collect();
        if ($result['locked']) {
            $io->warning('Another run is still going.');

            return Command::SUCCESS;
        }
        foreach ($result['sources'] as $source => $status) {
            $io->writeln(sprintf('%-9s %s', $source, $status));
        }
        $io->writeln(sprintf('events    %d new', $result['events']));

        return Command::SUCCESS;
    }
}
