<?php

declare(strict_types=1);

namespace App\Controller;

use App\Frontend\FontPreloads;
use App\Live\View\LiveView;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\RouterInterface;

/**
 * Renders the Twig shell for the React app. Routing inside the page is done by React (frontend/src/App.tsx).
 */
final class FrontendController extends AbstractController
{
    public const array PAGES = [
        'home' => [
            'title' => 'SingoldLive – Schwabmünchen live in 3D',
            'description' => 'Schwabmünchen als lebendige 3D-Miniatur: Züge, Solarstrom, Ladesäulen und Wetter, wie sie gerade sind.',
        ],
        'about' => [
            'title' => 'Über das Projekt – SingoldLive',
            'description' => 'Warum es SingoldLive gibt, wer es betreibt und woher die Daten kommen: alle Quellen mit Lizenz.',
        ],
        'imprint' => [
            'title' => 'Impressum – SingoldLive',
            'description' => 'Impressum von SingoldLive.',
        ],
        'privacy' => [
            'title' => 'Datenschutz – SingoldLive',
            'description' => 'Datenschutzerklärung von SingoldLive: keine Cookies, kein Tracking.',
        ],
        'methodology' => [
            'title' => 'Methodik – SingoldLive',
            'description' => 'Was an SingoldLive gemessen, geschätzt und nur gezeichnet ist, wie die Überschrift entsteht und woher die Daten kommen.',
        ],
        'status' => [
            'title' => 'Status – SingoldLive',
            'description' => 'Wie aktuell die Daten von SingoldLive sind: Alter und letzter Fehler je Quelle.',
        ],
        'kiosk' => [
            'title' => 'Kiosk – SingoldLive',
            'description' => 'Schwabmünchen im langsamen Rundflug für Bildschirme, ohne Bedienung.',
        ],
    ];

    /**
     * Pages for screens nobody operates: not in the sitemap, not in any menu, marked noindex.
     */
    private const array HIDDEN = ['kiosk'];

    public function __construct(
        private readonly FontPreloads $fonts,
        private readonly LiveView $live,
        private readonly ClockInterface $clock,
    ) {}

    #[Route('/', name: 'home', methods: ['GET'])]
    #[Route('/ueber', name: 'about', methods: ['GET'])]
    #[Route('/impressum', name: 'imprint', methods: ['GET'])]
    #[Route('/datenschutz', name: 'privacy', methods: ['GET'])]
    #[Route('/methodik', name: 'methodology', methods: ['GET'])]
    #[Route('/status', name: 'status', methods: ['GET'])]
    #[Route('/kiosk', name: 'kiosk', methods: ['GET'])]
    public function page(Request $request): Response
    {
        $name = (string) $request->attributes->get('_route');
        $page = self::PAGES[$name] ?? self::PAGES['home'];

        $response = $this->render('app.html.twig', [
            'title' => $page['title'],
            'description' => $page['description'],
            'canonical' => $request->getSchemeAndHttpHost() . $request->getPathInfo(),
            'fonts' => $this->fonts->hrefs(),
            'noindex' => in_array($name, self::HIDDEN, true),
            // The start page carries headline and the four values in the first HTML (docs/PLAN.md phase 6, LCP)
            'live' => 'home' === $name ? $this->live->build($this->clock->now()) : null,
        ]);
        $response->setPublic();
        // The start page shows live values: as short as the API (/api/live), the other pages five minutes
        $response->setMaxAge('home' === $name ? 30 : 300);

        return $response;
    }

    /**
     * Every page of the shell that may be indexed.
     */
    #[Route('/sitemap.xml', name: 'sitemap', methods: ['GET'])]
    public function sitemap(Request $request, RouterInterface $router): Response
    {
        $paths = [];
        foreach ($router->getRouteCollection() as $name => $route) {
            if ($route->getDefault('_controller') !== self::class . '::page' || in_array($name, self::HIDDEN, true)) {
                continue;
            }
            $paths[] = $route->getPath();
        }

        $response = $this->render('sitemap.xml.twig', [
            'base' => $request->getSchemeAndHttpHost(),
            'paths' => $paths,
        ]);
        $response->headers->set('Content-Type', 'application/xml; charset=UTF-8');
        $response->setPublic();
        $response->setMaxAge(86_400);

        return $response;
    }
}
