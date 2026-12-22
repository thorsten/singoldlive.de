<?php

declare(strict_types=1);

namespace App;

use Override;
use Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
use Symfony\Component\HttpKernel\Kernel as BaseKernel;

class Kernel extends BaseKernel
{
    use MicroKernelTrait;

    /**
     * All timestamps are stored and computed in UTC; local days (Europe/Berlin) only in the API layer.
     * JSON gets the shortest float that round-trips: all-inkl sets serialize_precision to 17, which turns 10.754
     * into 10.7539999999999995… in every API answer.
     */
    #[Override]
    public function boot(): void
    {
        date_default_timezone_set('UTC');
        // @mago-expect lint:no-ini-set — no framework setting exists, and .user.ini depends on the host
        ini_set('serialize_precision', '-1');
        parent::boot();
    }

    /**
     * The deploy workflow writes APP_BUILD_ID, so every FTP deploy gets a fresh container cache.
     * Without SSH there is no other way to clear var/cache/prod.
     */
    #[Override]
    public function getCacheDir(): string
    {
        $buildId = preg_replace('/[^a-zA-Z0-9]/', '', $_SERVER['APP_BUILD_ID'] ?? '');
        if (null === $buildId || '' === $buildId || 'prod' !== $this->environment) {
            return parent::getCacheDir();
        }

        return $this->getProjectDir() . '/var/cache/' . $this->environment . '-' . $buildId;
    }

    /**
     * @return list<string> An array of allowed values for APP_ENV
     */
    private function getAllowedEnvs(): array
    {
        return ['prod', 'dev', 'test'];
    }
}
