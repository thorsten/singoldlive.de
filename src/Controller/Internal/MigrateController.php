<?php

declare(strict_types=1);

namespace App\Controller\Internal;

use App\Deploy\MigrationRunner;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Called by the deploy workflow after the FTP upload: runs migrations and removes cache
 * directories of previous builds (see Kernel::getCacheDir()).
 */
final readonly class MigrateController
{
    public function __construct(
        private MigrationRunner $runner,
        #[Autowire('%kernel.cache_dir%')]
        private string $cacheDir,
        #[Autowire('%kernel.environment%')]
        private string $environment,
    ) {}

    #[Route('/api/internal/migrate', name: 'internal_migrate', methods: ['POST'])]
    public function __invoke(): JsonResponse
    {
        $result = $this->runner->migrate();
        $ok = 0 === $result['exitCode'];

        return new JsonResponse(
            [
                'status' => $ok ? 'ok' : 'error',
                'output' => $result['output'],
                'removedCaches' => $ok ? $this->removeStaleCaches() : [],
            ],
            $ok ? 200 : 500,
        );
    }

    /**
     * @return list<string>
     */
    private function removeStaleCaches(): array
    {
        $current = realpath($this->cacheDir);
        $removed = [];
        $filesystem = new Filesystem();

        $directories = glob(dirname($this->cacheDir) . '/' . $this->environment . '-*', GLOB_ONLYDIR);
        foreach (false === $directories ? [] : $directories as $directory) {
            if (realpath($directory) === $current) {
                continue;
            }

            $filesystem->remove($directory);
            $removed[] = basename($directory);
        }

        return $removed;
    }
}
