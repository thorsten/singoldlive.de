<?php

declare(strict_types=1);

namespace App\Controller;

use App\Frontend\FontPreloads;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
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
    ];

    public function __construct(
        private readonly FontPreloads $fonts,
    ) {}

    #[Route('/', name: 'home', methods: ['GET'])]
    #[Route('/impressum', name: 'imprint', methods: ['GET'])]
    #[Route('/datenschutz', name: 'privacy', methods: ['GET'])]
    public function page(Request $request): Response
    {
        $name = (string) $request->attributes->get('_route');
        $page = self::PAGES[$name] ?? self::PAGES['home'];

        $response = $this->render('app.html.twig', [
            'title' => $page['title'],
            'description' => $page['description'],
            'canonical' => $request->getSchemeAndHttpHost() . $request->getPathInfo(),
            'fonts' => $this->fonts->hrefs(),
        ]);
        $response->setPublic();
        $response->setMaxAge(300);

        return $response;
    }
}
