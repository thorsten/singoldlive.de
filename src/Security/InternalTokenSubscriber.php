<?php

declare(strict_types=1);

namespace App\Security;

use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Firewall for /api/internal/*.
 *
 * Cron endpoints accept the cron token as query parameter (all-inkl cronjobs can only call URLs),
 * everything else needs the import token as bearer token. Tokens are compared with hash_equals.
 */
final readonly class InternalTokenSubscriber
{
    public const string PREFIX = '/api/internal/';

    public function __construct(
        #[Autowire(env: 'CRON_TOKEN')]
        #[SensitiveParameter]
        private string $cronToken,
        #[Autowire(env: 'IMPORT_TOKEN')]
        #[SensitiveParameter]
        private string $importToken,
    ) {}

    #[AsEventListener(event: KernelEvents::REQUEST, priority: 256)]
    public function onRequest(RequestEvent $event): void
    {
        if (!$event->isMainRequest()) {
            return;
        }

        $request = $event->getRequest();
        $path = self::decodedPath($request);
        if (!str_starts_with($path, self::PREFIX)) {
            return;
        }

        $isCron = str_starts_with($path, self::PREFIX . 'cron/');
        $expected = $isCron ? $this->cronToken : $this->importToken;
        $given = $this->bearerToken($request) ?? ($isCron ? $this->queryToken($request) : null);

        if ('' === $expected || null === $given || !hash_equals($expected, $given)) {
            $event->setResponse(new JsonResponse(['error' => 'unauthorized'], 401, [
                'X-Robots-Tag' => 'noindex, nofollow',
                'Cache-Control' => 'no-store',
            ]));
        }
    }

    #[AsEventListener(event: KernelEvents::RESPONSE)]
    public function onResponse(ResponseEvent $event): void
    {
        if (self::isInternal($event->getRequest())) {
            $event->getResponse()->headers->set('X-Robots-Tag', 'noindex, nofollow');
            $event->getResponse()->headers->set('Cache-Control', 'no-store');
        }
    }

    /**
     * The router matches the percent-decoded path, so /api/%69nternal/… reaches the same controller as
     * /api/internal/…. Every check of the prefix has to look at the decoded path as well.
     */
    public static function decodedPath(Request $request): string
    {
        return rawurldecode($request->getPathInfo());
    }

    public static function isInternal(Request $request): bool
    {
        return str_starts_with(self::decodedPath($request), self::PREFIX);
    }

    private function bearerToken(Request $request): ?string
    {
        $header = (string) $request->headers->get('Authorization', '');

        return str_starts_with($header, 'Bearer ') ? substr($header, 7) : null;
    }

    private function queryToken(Request $request): ?string
    {
        $token = $request->query->getString('token');

        return '' === $token ? null : $token;
    }
}
