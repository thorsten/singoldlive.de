<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Report\FormStamp;
use App\Report\ReportImage;
use App\Report\ReportImageException;
use App\Report\ReportInput;
use App\Report\ReportMailer;
use App\Report\SenderKey;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * POST /api/report: „Fehler gefunden?“ as mail to the operator, nothing is stored on the server. Defence against abuse
 * without cookie and without a foreign CAPTCHA: hidden field, at least three seconds between opening and sending (signed
 * time stamp from /api/meta), Origin and Sec-Fetch-Site, and rate limits per sender (HMAC of the IP address with a daily
 * salt) and in total. The content of a report never goes into a log, only the result.
 */
final readonly class ReportController
{
    /** Hidden field: people leave it empty, simple bots fill it */
    public const string TRAP = 'website';

    public function __construct(
        private ReportMailer $mailer,
        private FormStamp $stamp,
        private SenderKey $senderKey,
        private ValidatorInterface $validator,
        private LoggerInterface $logger,
        #[Autowire(service: 'limiter.report_sender_hour')]
        private RateLimiterFactoryInterface $hourLimiter,
        #[Autowire(service: 'limiter.report_sender_day')]
        private RateLimiterFactoryInterface $dayLimiter,
        #[Autowire(service: 'limiter.report_total')]
        private RateLimiterFactoryInterface $totalLimiter,
    ) {}

    #[Route('/api/report', name: 'api_report', methods: ['POST'])]
    public function __invoke(Request $request): JsonResponse
    {
        if (!$this->sameOrigin($request)) {
            return $this->answer(
                'foreign origin',
                ['error' => 'Meldungen gehen nur über das Formular der Seite.'],
                403,
            );
        }
        if (!$this->mailer->available()) {
            return $this->answer(
                'not configured',
                [
                    'error' => 'Der Versand ist gerade nicht eingerichtet. Bitte per E-Mail schreiben.',
                ],
                503,
            );
        }
        if ($this->tooLarge($request)) {
            return $this->answer('too large', ['errors' => ['image' => 'Das Bild ist zu groß, höchstens 5 MB.']], 413);
        }
        $check = $this->stamp->check((string) $request->request->get('token', ''));
        // Same answer as a success: a bot shall not learn what gave it away
        if ('' !== (string) $request->request->get(self::TRAP, '') || 'fast' === $check) {
            return $this->answer('trap', ['ok' => true]);
        }
        if ('ok' !== $check) {
            return $this->answer(
                'expired form',
                [
                    'error' => 'Das Formular war zu lange offen. Bitte noch einmal senden.',
                    'token' => $this->stamp->issue(),
                ],
                400,
            );
        }

        $input = ReportInput::fromRequest($request);
        $errors = $this->errors($input);
        $file = $request->files->get('image');
        $jpeg = null;
        if ($file instanceof UploadedFile) {
            try {
                $jpeg = ReportImage::reencode($file);
            } catch (ReportImageException $exception) {
                $errors['image'] ??= $exception->getMessage();
            }
        }
        if ([] !== $errors) {
            return $this->answer('invalid', ['errors' => $errors], 422);
        }
        if (!$this->withinLimits($request)) {
            return $this->answer(
                'rate limited',
                [
                    'error' => 'Gerade kamen zu viele Meldungen. Bitte später noch einmal oder per E-Mail.',
                ],
                429,
            );
        }

        try {
            $this->mailer->send($input, $jpeg);
        } catch (TransportExceptionInterface) {
            return $this->answer(
                'mail failed',
                [
                    'error' => 'Die Meldung ließ sich gerade nicht verschicken. Bitte noch einmal oder per E-Mail.',
                ],
                502,
            );
        }

        return $this->answer('sent', ['ok' => true]);
    }

    /** Only the form of the page itself: Origin of this host, and no cross-site request if the browser says so */
    private function sameOrigin(Request $request): bool
    {
        $origin = $request->headers->get('Origin');
        $site = $request->headers->get('Sec-Fetch-Site');

        return (
            null !== $origin
            && $origin === $request->getSchemeAndHttpHost()
            && (null === $site || 'same-origin' === $site)
        );
    }

    /** PHP throws the whole body away when it exceeds post_max_size: then nothing but the length is left */
    private function tooLarge(Request $request): bool
    {
        return (
            0 === $request->request->count()
            && 0 === $request->files->count()
            && (int) $request->server->get('CONTENT_LENGTH', 0) > 0
        );
    }

    /**
     * German message per field (message, name, email, about, address, context).
     *
     * @return array<string, string>
     */
    private function errors(ReportInput $input): array
    {
        $errors = [];
        foreach ($this->validator->validate($input) as $violation) {
            $field = explode('[', $violation->getPropertyPath(), 2)[0];
            $errors[$field] ??= (string) $violation->getMessage();
        }

        return $errors;
    }

    /** 3 per hour and 10 per day per sender, 100 per day in total */
    private function withinLimits(Request $request): bool
    {
        $sender = $this->senderKey->of((string) $request->getClientIp());
        foreach ([
            $this->totalLimiter->create('all'),
            $this->hourLimiter->create($sender),
            $this->dayLimiter->create($sender),
        ] as $limiter) {
            if (!$limiter->consume()->isAccepted()) {
                return false;
            }
        }

        return true;
    }

    /**
     * Only time (from the logger) and result go into the log, never the content. Neither browser nor service worker
     * keep the answer.
     *
     * @param array<string, mixed> $data
     */
    private function answer(string $result, array $data, int $status = 200): JsonResponse
    {
        $this->logger->info('Report: ' . $result);
        $response = new JsonResponse($data, $status);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
