<?php

declare(strict_types=1);

namespace App\Command;

use App\Live\Source\BrightSkyClient;
use App\Live\Source\DwdWarningsQuery;
use App\Live\Source\JsonFetcher;
use App\Live\Source\OpenMeteoClient;
use App\Live\Source\SourceException;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Filesystem\Filesystem;

/**
 * Saves real, shortened answers of every source as raw material for test fixtures (tests/Fixtures/sources/README.md).
 * Lists are cut to a few entries; nothing else is changed. The radar keeps all its images: measurement and forecast
 * stand in one list, and tests need both. The weather warnings come twice and uncut: those of the town (often none)
 * and up to 40 from Bavaria, so that tests have real warnings even on a calm day.
 */
#[AsCommand(name: 'app:live:fetch-samples', description: 'Save real, shortened answers of all sources for fixtures')]
final readonly class FetchSamplesCommand
{
    /** How many entries of a list are kept */
    private const int KEEP = 4;

    /** How many warnings from Bavaria are asked for */
    private const int WARNINGS = 40;

    public function __construct(
        private JsonFetcher $fetcher,
        private BrightSkyClient $brightSky,
        private ClockInterface $clock,
        #[Autowire('%app.source.singoldtakt%')]
        private string $singoldtakt,
        #[Autowire('%app.source.singoldstrom%')]
        private string $singoldstrom,
        #[Autowire('%app.source.open_meteo%')]
        private string $openMeteo,
        #[Autowire('%app.source.bright_sky%')]
        private string $brightSkyUri,
        #[Autowire('%app.source.dwd%')]
        private string $dwd,
        #[Autowire('%app.warnings.cell%')]
        private int $warnCell,
        #[Autowire('%app.location.latitude%')]
        private float $latitude,
        #[Autowire('%app.location.longitude%')]
        private float $longitude,
        #[Autowire('%kernel.project_dir%/var/samples')]
        private string $defaultDirectory,
    ) {}

    public function __invoke(SymfonyStyle $io, #[Option(description: 'Target directory')] ?string $dir = null): int
    {
        $directory = $dir ?? $this->defaultDirectory;
        $files = [
            'real-singoldtakt-board.json' => [$this->singoldtakt . '/api/board', [], 'departures'],
            'real-singoldtakt-meta.json' => [$this->singoldtakt . '/api/meta', [], null],
            'real-singoldstrom-now.json' => [$this->singoldstrom . '/api/now', [], null],
            'real-singoldstrom-charging-stations.json' => [
                $this->singoldstrom . '/api/charging-stations',
                [],
                'features',
            ],
            'real-singoldstrom-plants.json' => [$this->singoldstrom . '/api/plants', [], 'features'],
            'real-open-meteo-current.json' => [
                $this->openMeteo . '/v1/forecast',
                [
                    'latitude' => (string) $this->latitude,
                    'longitude' => (string) $this->longitude,
                    'current' => OpenMeteoClient::FIELDS,
                    'timezone' => 'UTC',
                ],
                null,
            ],
            'real-brightsky-radar.json' => [
                $this->brightSkyUri . '/radar',
                $this->brightSky->query($this->clock->now()),
                null,
            ],
            'real-dwd-warnings-town.json' => [
                $this->dwd . DwdWarningsQuery::PATH,
                DwdWarningsQuery::build(DwdWarningsQuery::cell($this->warnCell)),
                null,
            ],
            'real-dwd-warnings-bavaria.json' => [
                $this->dwd . DwdWarningsQuery::PATH,
                DwdWarningsQuery::build(DwdWarningsQuery::BAVARIA, self::WARNINGS),
                null,
            ],
            // Which fields the layer has at all, without any data: is there one that names the predecessor of an update?
            'real-dwd-warnings-schema.json' => [
                $this->dwd . DwdWarningsQuery::PATH,
                DwdWarningsQuery::schema(),
                null,
            ],
        ];
        $filesystem = new Filesystem();
        $failed = 0;
        foreach ($files as $file => [$url, $query, $list]) {
            try {
                $data = $this->fetcher->get($url, $query);
            } catch (SourceException $exception) {
                $io->error($exception->getMessage());
                ++$failed;
                continue;
            }
            if (null !== $list && is_array($data[$list] ?? null)) {
                $data[$list] = array_slice($data[$list], 0, self::KEEP);
            }
            $filesystem->dumpFile(
                $directory . '/' . $file,
                json_encode(
                    $data,
                    JSON_THROW_ON_ERROR
                    | JSON_PRETTY_PRINT
                    | JSON_UNESCAPED_UNICODE
                    | JSON_UNESCAPED_SLASHES
                    | JSON_PRESERVE_ZERO_FRACTION,
                )
                    . "\n",
            );
            $io->writeln($directory . '/' . $file);
        }

        return 0 === $failed ? Command::SUCCESS : Command::FAILURE;
    }
}
