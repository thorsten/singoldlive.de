<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

final class HomePageTest extends LiveTestCase
{
    public function testStartPageCarriesHeadlineAndValuesInTheFirstHtml(): void
    {
        $this->boot();
        $this->cron('live');

        $crawler = $this->browser->request('GET', '/');

        static::assertResponseIsSuccessful();
        static::assertStringContainsString(
            'max-age=30',
            (string) $this->browser->getResponse()->headers->get('Cache-Control'),
        );
        // One h1 with both texts: the long one from sm up, the short one on a phone (docs/DESIGN.md, house card)
        static::assertCount(1, $crawler->filter('#app h1'));
        static::assertSame(
            ['Der nächste Zug nach Kempten kommt in neun Minuten.', 'Nächster Zug nach Kempten in neun Minuten'],
            $crawler->filter('#app h1 span')->each(static fn($node): string => $node->text()),
        );
        static::assertSame(
            ['Bahnhof', 'Dächer', 'Ladesäulen', 'Himmel'],
            $crawler->filter('#app dt')->each(static fn($node): string => $node->text()),
        );
        static::assertSame('18:26', $crawler->filter('#app dd')->first()->text());

        $data = json_decode($crawler->filter('#live-data')->text(), true);
        static::assertIsArray($data);
        static::assertSame('Der nächste Zug nach Kempten kommt in neun Minuten.', $data['headline']['text']);
        static::assertSame(-0.6, $data['weather']['temperature']);
        static::assertSame('2026-12-22T17:17:00+00:00', $data['generatedAt']);
    }

    public function testOtherPagesHaveNoLiveData(): void
    {
        $this->boot();
        foreach (['/methodik' => 'Methodik – SingoldLive', '/status' => 'Status – SingoldLive'] as $path => $title) {
            $crawler = $this->browser->request('GET', $path);
            static::assertResponseIsSuccessful();
            static::assertSame($title, $crawler->filter('title')->text());
            static::assertCount(0, $crawler->filter('#live-data'));
            static::assertSame('', $crawler->filter('#app')->html());
        }
    }
}
