<?php

declare(strict_types=1);

namespace App\Tests\Functional\Migrations;

use Doctrine\DBAL\Connection\StaticServerVersionProvider;
use Doctrine\DBAL\Driver\PDO\MySQL\Driver;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Tools\SchemaTool;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * The test database is built from the mapping (tests/bootstrap.php), so a lost or outdated migration would go
 * unnoticed there. This test renders the mapping as MariaDB DDL and requires every statement verbatim in exactly one
 * migration. It needs no MariaDB server, so it also runs in sandboxes where the CI step "migrations against MariaDB"
 * cannot (docs/DECISIONS.md).
 */
final class MigrationsTest extends KernelTestCase
{
    public function testEveryTableOfTheMappingIsCreatedByExactlyOneMigration(): void
    {
        static::bootKernel();
        $entityManager = static::getContainer()->get('doctrine.orm.entity_manager');
        static::assertInstanceOf(EntityManagerInterface::class, $entityManager);
        $schema = new SchemaTool($entityManager)->getSchemaFromMetadata(
            $entityManager->getMetadataFactory()->getAllMetadata(),
        );
        // Same server version as DATABASE_URL in .env and the CI
        $platform = new Driver()->getDatabasePlatform(new StaticServerVersionProvider('11.8.2-MariaDB'));
        $statements = $schema->toSql($platform);
        static::assertNotEmpty($statements);

        $files = glob(__DIR__ . '/../../../src/Migrations/Version*.php');
        static::assertIsArray($files);
        $migrations = array_map(static fn(string $file): string => (string) file_get_contents($file), $files);

        foreach ($statements as $statement) {
            $matches = array_filter($migrations, static fn(string $code): bool => str_contains(
                $code,
                "'" . $statement . "'",
            ));
            static::assertCount(1, $matches, $statement);
        }
    }
}
