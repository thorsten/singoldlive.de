<?php

declare(strict_types=1);

namespace App\Live\Source;

use App\Live\Model\WarningSet;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Official weather warnings of the Deutscher Wetterdienst for the warning cell of the town, from the WFS of the DWD
 * (CC BY 4.0). Asked without the geometry and with a short time limit: the cron fetches every five minutes, a hanging
 * answer must not hold up the other sources.
 */
class DwdWarningsClient
{
    public function __construct(
        private readonly JsonFetcher $fetcher,
        #[Autowire('%app.source.dwd%')]
        private readonly string $baseUri,
        #[Autowire('%app.warnings.cell%')]
        private readonly int $warnCell,
        #[Autowire('%app.warnings.timeout%')]
        private readonly float $timeout,
    ) {}

    public function warnings(): WarningSet
    {
        return WarningSet::fromAnswer($this->fetcher->get(
            $this->baseUri . DwdWarningsQuery::PATH,
            DwdWarningsQuery::build(DwdWarningsQuery::cell($this->warnCell)),
            $this->timeout,
        ));
    }
}
