<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class FrontendControllerTest extends WebTestCase
{
    /**
     * @return iterable<string, array{string, string}>
     */
    public static function pages(): iterable
    {
        yield 'home' => ['/', 'SingoldLive – Schwabmünchen live in 3D'];
        yield 'about' => ['/ueber', 'Über das Projekt – SingoldLive'];
        yield 'imprint' => ['/impressum', 'Impressum – SingoldLive'];
        yield 'privacy' => ['/datenschutz', 'Datenschutz – SingoldLive'];
        yield 'methodology' => ['/methodik', 'Methodik – SingoldLive'];
        yield 'status' => ['/status', 'Status – SingoldLive'];
        yield 'kiosk' => ['/kiosk', 'Kiosk – SingoldLive'];
    }

    #[DataProvider('pages')]
    public function testRendersShell(string $path, string $title): void
    {
        $client = static::createClient();
        $crawler = $client->request('GET', $path);

        self::assertResponseIsSuccessful();
        static::assertSame($title, $crawler->filter('title')->text());
        static::assertSame($title, $crawler->filter('meta[property="og:title"]')->attr('content'));
        static::assertSame('http://localhost' . $path, $crawler->filter('link[rel="canonical"]')->attr('href'));
        static::assertSame('de', $crawler->filter('html')->attr('lang'));
        static::assertCount(1, $crawler->filter('#app'));
        static::assertCount(1, $crawler->filter('link[rel="icon"][href="/favicon.svg"]'));
        // Installable: manifest, icons and service worker in public/
        static::assertCount(1, $crawler->filter('link[rel="manifest"][href="/manifest.webmanifest"]'));
        static::assertCount(1, $crawler->filter('link[rel="apple-touch-icon"][href="/apple-touch-icon.png"]'));
        $manifest = json_decode((string) file_get_contents(__DIR__ . '/../../public/manifest.webmanifest'), true);
        static::assertIsArray($manifest);
        static::assertSame('SingoldLive', $manifest['short_name']);
        static::assertIsArray($manifest['icons']);
        static::assertCount(4, $manifest['icons']);
        foreach ($manifest['icons'] as $icon) {
            static::assertIsArray($icon);
            static::assertIsString($icon['src']);
            static::assertFileExists(__DIR__ . '/../../public' . $icon['src']);
        }
        static::assertFileExists(__DIR__ . '/../../public/apple-touch-icon.png');
        static::assertFileExists(__DIR__ . '/../../public/sw.js');
        static::assertStringContainsString('public', (string) $client->getResponse()->headers->get('Cache-Control'));
        static::assertSame(
            'http://localhost/og-image.png',
            $crawler->filter('meta[property="og:image"]')->attr('content'),
        );
        static::assertSame('summary_large_image', $crawler->filter('meta[name="twitter:card"]')->attr('content'));
        static::assertFileExists(__DIR__ . '/../../public/og-image.png');
        // No third-party requests: every script and stylesheet comes from our own host
        foreach ($crawler->filter('script[src], link[rel="stylesheet"]') as $node) {
            static::assertStringStartsWith(
                '/',
                (string) (
                    $node->attributes?->getNamedItem('src') ?? $node->attributes?->getNamedItem('href')
                )?->nodeValue,
            );
        }
    }

    public function testKioskIsNotIndexedButTheOtherPagesAre(): void
    {
        $client = static::createClient();
        $crawler = $client->request('GET', '/kiosk');

        self::assertResponseIsSuccessful();
        static::assertSame('noindex', $crawler->filter('meta[name="robots"]')->attr('content'));
        // No headline from the server: the kiosk page draws its own
        static::assertCount(0, $crawler->filter('#live-data'));

        $crawler = $client->request('GET', '/ueber');
        static::assertCount(0, $crawler->filter('meta[name="robots"]'));
    }

    public function testUnknownPathIsNotFound(): void
    {
        $client = static::createClient();
        $client->request('GET', '/gibt-es-nicht');

        self::assertResponseStatusCodeSame(404);
    }

    public function testMetaNamesTheSite(): void
    {
        $client = static::createClient();
        $client->request('GET', '/api/meta');

        self::assertResponseIsSuccessful();
        static::assertStringContainsString('no-store', (string) $client->getResponse()->headers->get('Cache-Control'));
        $data = json_decode((string) $client->getResponse()->getContent(), true);
        static::assertSame('SingoldLive', $data['name']);
    }

    public function testSitemapListsEveryPageThatMayBeIndexed(): void
    {
        $client = static::createClient();
        $client->request('GET', '/sitemap.xml');

        self::assertResponseIsSuccessful();
        static::assertStringStartsWith(
            'application/xml',
            (string) $client->getResponse()->headers->get('Content-Type'),
        );
        $xml = simplexml_load_string((string) $client->getResponse()->getContent());
        static::assertNotFalse($xml);
        $nodes = $xml->xpath('//*[local-name()="loc"]');
        static::assertIsArray($nodes);
        $locations = array_map('strval', $nodes);
        static::assertSame(
            [
                'http://localhost/',
                'http://localhost/ueber',
                'http://localhost/impressum',
                'http://localhost/datenschutz',
                'http://localhost/methodik',
                'http://localhost/status',
            ],
            $locations,
        );
        static::assertStringContainsString(
            'Sitemap: https://singoldlive.de/sitemap.xml',
            (string) file_get_contents(__DIR__ . '/../../public/robots.txt'),
        );
    }
}
