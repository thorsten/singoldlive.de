<?php

declare(strict_types=1);

namespace App\Migrations;

use Doctrine\DBAL\Platforms\AbstractMySQLPlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Live tables: live_snapshot, live_metric, event, fetch_log (docs/PLAN.md section 4, phase 4).
 */
final class Version20261222100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Create the live tables live_snapshot, live_metric, event and fetch_log';
    }

    public function up(Schema $schema): void
    {
        $this->abortIf(
            !$this->connection->getDatabasePlatform() instanceof AbstractMySQLPlatform,
            'Migrations are written for MariaDB.',
        );
        $this->addSql('CREATE TABLE event (id BIGINT UNSIGNED AUTO_INCREMENT NOT NULL, type VARCHAR(32) NOT NULL, occurred_at DATETIME NOT NULL, dedupe_key VARCHAR(120) NOT NULL, data JSON NOT NULL, INDEX idx_event_time (occurred_at), UNIQUE INDEX uniq_event_dedupe (dedupe_key), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`');
        $this->addSql('CREATE TABLE fetch_log (id BIGINT UNSIGNED AUTO_INCREMENT NOT NULL, source VARCHAR(32) NOT NULL, started_at DATETIME NOT NULL, status VARCHAR(16) NOT NULL, duration_ms INT NOT NULL, error VARCHAR(500) DEFAULT NULL, INDEX idx_fetch_log_source_time (source, started_at), INDEX idx_fetch_log_time (started_at), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`');
        $this->addSql('CREATE TABLE live_metric (id BIGINT UNSIGNED AUTO_INCREMENT NOT NULL, metric VARCHAR(48) NOT NULL, measured_at DATETIME NOT NULL, value DOUBLE PRECISION NOT NULL, INDEX idx_live_metric_time (measured_at), UNIQUE INDEX uniq_live_metric_time (metric, measured_at), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`');
        $this->addSql('CREATE TABLE live_snapshot (id INT UNSIGNED AUTO_INCREMENT NOT NULL, source VARCHAR(32) NOT NULL, fetched_at DATETIME NOT NULL, source_time DATETIME DEFAULT NULL, payload JSON NOT NULL, UNIQUE INDEX uniq_live_snapshot_source (source), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci`');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE event');
        $this->addSql('DROP TABLE fetch_log');
        $this->addSql('DROP TABLE live_metric');
        $this->addSql('DROP TABLE live_snapshot');
    }
}
