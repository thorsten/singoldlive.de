<?php

declare(strict_types=1);

namespace App\Tests\Support;

use LogicException;

/**
 * No test reaches the net: in the test environment every HTTP call that is not answered by SourceResponses ends here
 * and fails the test (config/packages/framework.yaml, when@test).
 */
final class NoNetwork
{
    public function __invoke(string $method, string $url): never
    {
        throw new LogicException(sprintf('A test tried to reach the net: %s %s', $method, $url));
    }
}
