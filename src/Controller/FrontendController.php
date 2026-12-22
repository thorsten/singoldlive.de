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

/**
 * Renders the Twig shell for the React app. Routing inside the page is done by React (frontend/src/App.tsx).
 */
final class FrontendController extends AbstractController
{
    public const array PAGES = [
        'home' => [
            'title' => 'Singoldlive – Schwabmünchen live in 3D',
            'description' => 'Schwabmünchen als lebendige 3D-Miniatur: Züge, Solarstrom, Ladesäulen und Wetter, wie sie gerade sind.',
        ],
        'imprint' => [
            'title' => 'Impressum – Singoldlive',
            'description' => 'Impressum von Singoldlive.',
        ],
        'privacy' => [
            'title' => 'Datenschutz – Singoldlive',
            'description' => 'Datenschutzerklärung von Singoldlive: keine Cookies, kein Tracking.',
        ],
        'methodology' => [
            'title' => 'Methodik – Singoldlive',
            'description' => 'Was an Singoldlive gemessen, geschätzt und nur gezeichnet ist, wie die Überschrift entsteht und woher die Daten kommen.',
        ],
        'status' => [
            'title' => 'Status – Singoldlive',
            'description' => 'Wie aktuell die Daten von Singoldlive sind: Alter und letzter Fehler je Quelle.',
        ],
    ];

    public function __construct(
        private readonly FontPreloads $fonts,
        private readonly LiveView $live,
        private readonly ClockInterface $clock,
    ) {}

    #[Route('/', name: 'home', methods: ['GET'])]
    #[Route('/impressum', name: 'imprint', methods: ['GET'])]
    #[Route('/datenschutz', name: 'privacy', methods: ['GET'])]
    #[Route('/methodik', name: 'methodology', methods: ['GET'])]
    #[Route('/status', name: 'status', methods: ['GET'])]
    public function page(Request $request): Response
    {
        $name = (string) $request->attributes->get('_route');
        $page = self::PAGES[$name] ?? self::PAGES['home'];

        $response = $this->render('app.html.twig', [
            'title' => $page['title'],
            'description' => $page['description'],
            'canonical' => $request->getSchemeAndHttpHost() . $request->getPathInfo(),
            'fonts' => $this->fonts->hrefs(),
            // The start page carries headline and the four values in the first HTML (docs/PLAN.md phase 6, LCP)
            'live' => 'home' === $name ? $this->live->build($this->clock->now()) : null,
        ]);
        $response->setPublic();
        // The start page shows live values: as short as the API (/api/live), the other pages five minutes
        $response->setMaxAge('home' === $name ? 30 : 300);

        return $response;
    }
}
