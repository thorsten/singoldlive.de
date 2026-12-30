<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\City\BusTimetable;
use App\Report\FormStamp;
use App\Report\ReportMailer;
use JsonException;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Version, state of the city data, sources and licences (docs/PLAN.md section 4). The deploy workflow uses it as smoke
 * test. Also the validity of the bus timetable and the on-demand bus AktiVVo (config/packages/singoldlive.yaml) for
 * the card of a bus stop. And whether „Fehler gefunden?“ can send mail, with the signed time stamp the form sends back.
 */
final readonly class MetaController
{
    /** Sources and licences as /ueber#quellen names them (CLAUDE.md, frontend Sources.tsx); wording settled on 30.12.2026 (docs/DECISIONS.md) */
    public const array SOURCES = [
        ['name' => 'Züge', 'attribution' => 'Quelle: DB InfraGO AG, OpenBoards', 'via' => 'singoldtakt.de'],
        ['name' => 'Solarstrom und Anlagen', 'attribution' => 'Marktstammdatenregister', 'via' => 'singoldstrom.de'],
        ['name' => 'Ladesäulen', 'attribution' => 'Ladesäulenregister', 'via' => 'singoldstrom.de'],
        [
            'name' => 'Wetter',
            'attribution' => 'Open-Meteo',
            'license' => 'CC BY 4.0',
            'url' => 'https://open-meteo.com',
        ],
        [
            'name' => 'Regenradar',
            'attribution' => 'Radardaten: Deutscher Wetterdienst, bearbeitet',
            'license' => 'CC BY 4.0',
            'url' => 'https://www.dwd.de',
            'via' => 'brightsky.dev',
        ],
        [
            'name' => 'Amtliche Wetterwarnungen',
            'attribution' => 'Wetterwarnungen: Deutscher Wetterdienst',
            'license' => 'CC BY 4.0',
            'url' => 'https://www.dwd.de/warnungen',
        ],
        [
            'name' => 'Buslinien',
            'attribution' => 'Augsburger Verkehrs- und Tarifverbund GmbH (AVV), CC BY 4.0, bearbeitet',
            'license' => 'CC BY 4.0',
            'url' => 'https://www.avv-augsburg.de',
        ],
        [
            'name' => 'Karte, Adressen und Lage der Haltestellen',
            'attribution' => '© OpenStreetMap-Mitwirkende',
            'license' => 'ODbL 1.0',
            'url' => 'https://www.openstreetmap.org/copyright',
        ],
        [
            'name' => 'Gebäude',
            'attribution' => 'Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet',
            'license' => 'CC BY 4.0',
            'url' => 'https://www.geodaten.bayern.de',
        ],
    ];

    public function __construct(
        #[Autowire(env: 'default::APP_BUILD_ID')]
        private ?string $buildId,
        #[Autowire('%kernel.project_dir%/public/city/manifest.json')]
        private string $cityManifest,
        private BusTimetable $timetable,
        private ClockInterface $clock,
        /** @var array<string, mixed> */
        #[Autowire('%app.rufbus%')]
        private array $rufbus,
        private ReportMailer $reportMailer,
        private FormStamp $formStamp,
    ) {}

    #[Route('/api/meta', name: 'api_meta', methods: ['GET'])]
    public function __invoke(): JsonResponse
    {
        $response = new JsonResponse([
            'name' => 'SingoldLive',
            'build' => null === $this->buildId || '' === $this->buildId ? null : $this->buildId,
            'city' => $this->city(),
            'sources' => self::SOURCES,
            'timetable' => $this->timetable->state($this->clock->now()),
            'rufbus' => $this->rufbus,
            'report' => ['available' => $this->reportMailer->available(), 'token' => $this->formStamp->issue()],
        ]);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }

    /**
     * Format, version and date of the city data from public/city/manifest.json (scripts/city/FORMAT.md), null without a
     * build.
     *
     * @return array{format: mixed, version: mixed, date: mixed}|null
     */
    private function city(): ?array
    {
        $content = is_file($this->cityManifest) ? file_get_contents($this->cityManifest) : false;
        if (false === $content) {
            return null;
        }
        try {
            $manifest = json_decode($content, true, 16, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }

        return (
            is_array($manifest)
                ? [
                    'format' => $manifest['format'] ?? null,
                    'version' => $manifest['dataVersion'] ?? null,
                    'date' => $manifest['dataDate'] ?? null,
                ]
                : null
        );
    }
}
