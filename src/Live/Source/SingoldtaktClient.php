<?php

declare(strict_types=1);

namespace App\Live\Source;

use App\Live\Model\TrainBoard;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Trains from Singoldtakt: the departure board and the state of its collector (docs/PLAN.md 3.1). Only trains that
 * stop in Schwabmünchen are in it.
 */
class SingoldtaktClient
{
    public function __construct(
        private readonly JsonFetcher $fetcher,
        #[Autowire('%app.source.singoldtakt%')]
        private readonly string $baseUri,
    ) {}

    public function board(): TrainBoard
    {
        $board = $this->fetcher->get($this->baseUri . '/api/board');
        $meta = $this->fetcher->get($this->baseUri . '/api/meta');
        if (!is_array($meta['collector'] ?? null)) {
            throw new SourceException('Singoldtakt /api/meta: field "collector" is missing.');
        }

        return TrainBoard::fromPayload([
            'departures' => Json::requireList($board, 'departures'),
            'collector' => $meta['collector'],
        ]);
    }
}
