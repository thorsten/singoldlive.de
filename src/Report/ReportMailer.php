<?php

declare(strict_types=1);

namespace App\Report;

use DateTimeZone;
use SensitiveParameter;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;

/**
 * Sends a report as plain text mail to the operator (names as in Singoldtakt's AdminNotifier: MAILER_DSN, MAILER_FROM,
 * ADMIN_EMAIL). From is always our own address; the reporter's address only goes into Reply-To. There is no mail to the
 * reporter, otherwise the form could send spam to any address.
 */
final readonly class ReportMailer
{
    private const int SUBJECT_CHARS = 60;

    public function __construct(
        private MailerInterface $mailer,
        private ClockInterface $clock,
        #[Autowire(env: 'MAILER_DSN')]
        #[SensitiveParameter]
        private string $dsn,
        #[Autowire(env: 'ADMIN_EMAIL')]
        private string $adminEmail,
        #[Autowire(env: 'MAILER_FROM')]
        private string $from,
        #[Autowire('%app.timezone%')]
        private string $timezone,
    ) {}

    /** Is sending configured? Without it the form only offers „E-Mail schreiben“ (mailto) */
    public function available(): bool
    {
        return '' !== trim($this->adminEmail) && '' !== trim($this->from) && !str_starts_with($this->dsn, 'null://');
    }

    /**
     * @throws TransportExceptionInterface when the mail server cannot be reached
     */
    public function send(ReportInput $input, ?string $jpeg): void
    {
        $email = new Email()
            ->from($this->from)
            ->to($this->adminEmail)
            ->subject(self::subject($input->message))
            ->text($this->body($input, null !== $jpeg));
        if ('' !== $input->email) {
            $email->replyTo(new Address($input->email, $input->name));
        }
        if (null !== $jpeg) {
            $email->attach($jpeg, ReportImage::FILENAME, 'image/jpeg');
        }
        $this->mailer->send($email);
    }

    public static function subject(string $message): string
    {
        $line = trim((string) preg_replace('/\s+/u', ' ', $message));

        return '[SingoldLive] Fehler: ' . mb_substr($line, 0, self::SUBJECT_CHARS);
    }

    private function body(ReportInput $input, bool $image): string
    {
        $lines = ['Was stimmt nicht?', $input->message, ''];
        if ('' !== $input->about) {
            $lines[] = 'Betrifft: ' . $input->about;
        }
        if ('' !== $input->address) {
            $lines[] = 'Adresse (vom Melder freigegeben): ' . $input->address;
        }
        $lines[] = 'Name: ' . ('' === $input->name ? '(keine Angabe)' : $input->name);
        $lines[] = 'E-Mail: ' . ('' === $input->email ? '(keine Angabe)' : $input->email);
        $lines[] = 'Bild: ' . ($image ? ReportImage::FILENAME . ' im Anhang' : 'keins');
        $lines[] = '';
        if ([] === $input->context) {
            $lines[] = 'Mitgeschickt: nichts (abgewählt)';
        } else {
            $lines[] = 'Mitgeschickt:';
            foreach ($input->context as $label => $value) {
                $lines[] = '- ' . $label . ': ' . $value;
            }
        }
        $lines[] = '';
        $lines[] =
            'Eingegangen: '
            . $this->clock->now()->setTimezone(new DateTimeZone($this->timezone))->format('d.m.Y H:i')
            . ' Uhr';

        return implode("\n", $lines) . "\n";
    }
}
