<?php

declare(strict_types=1);

namespace App\Deploy;

use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\HttpKernel\KernelInterface;

/**
 * Runs doctrine:migrations:migrate in-process (used by the deploy workflow, there is no SSH).
 */
class MigrationRunner
{
    public function __construct(
        private readonly KernelInterface $kernel,
    ) {}

    /**
     * @return array{exitCode: int, output: string}
     */
    public function migrate(): array
    {
        $application = new Application($this->kernel);
        $application->setAutoExit(false);

        $output = new BufferedOutput();
        $exitCode = $application->run(new ArrayInput([
            'command' => 'doctrine:migrations:migrate',
            '--no-interaction' => true,
            '--allow-no-migration' => true,
        ]), $output);

        return ['exitCode' => $exitCode, 'output' => $output->fetch()];
    }
}
