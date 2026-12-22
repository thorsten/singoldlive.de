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
        yield 'home' => ['/', 'Singoldlive – Schwabmünchen live in 3D'];
        yield 'imprint' => ['/impressum', 'Impressum – Singoldlive'];
        yield 'privacy' => ['/datenschutz', 'Datenschutz – Singoldlive'];
        yield 'methodology' => ['/methodik', 'Methodik – Singoldlive'];
        yield 'status' => ['/status', 'Status – Singoldlive'];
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
        static::assertStringContainsString('public', (string) $client->getResponse()->headers->get('Cache-Control'));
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
        static::assertSame('Singoldlive', $data['name']);
    }
}
