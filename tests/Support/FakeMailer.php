<?php

declare(strict_types=1);

namespace App\Tests\Support;

use Override;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;

/**
 * Mailer double for the tests of „Fehler gefunden?“: keeps what would have been sent, sends nothing. With $down it acts
 * like an unreachable mail server.
 */
final class FakeMailer implements MailerInterface
{
    /** @var list<Email> */
    public array $sent = [];

    public function __construct(
        public bool $down = false,
    ) {}

    #[Override]
    public function send(RawMessage $message, ?Envelope $envelope = null): void
    {
        if ($this->down) {
            throw new TransportException('Connection could not be established with host "mail.test:587"');
        }
        if ($message instanceof Email) {
            $this->sent[] = $message;
        }
    }
}
