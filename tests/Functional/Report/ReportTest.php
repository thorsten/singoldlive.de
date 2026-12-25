<?php

declare(strict_types=1);

namespace App\Tests\Functional\Report;

use App\Tests\Support\ReportImages;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mime\Part\DataPart;

/**
 * Good reports with and without picture, every limit of fields and pictures, picture type by content, GPS data.
 */
final class ReportTest extends ReportTestCase
{
    public function testGoodReportWithoutPicture(): void
    {
        $data = $this->report([
            'message' => "Die Bushaltestelle am Bahnhof steht\r\nauf der falschen Straßenseite.",
            'name' => 'Erika Mustermann',
            'email' => 'erika@example.org',
            'about' => 'Haltestelle Bahnhof',
            'context_version' => 'abc123',
            'context_view' => 'x 100 m, z −200 m (auf 100 m gerundet)',
            'context_screen' => '1440 × 900',
        ]);

        static::assertSame(['ok' => true], $data);
        static::assertResponseHeaderSame('Cache-Control', 'no-store, private');
        $mail = $this->onlyMail();
        static::assertSame('noreply@singoldlive.test', $mail->getFrom()[0]->getAddress());
        static::assertSame('admin@singoldlive.test', $mail->getTo()[0]->getAddress());
        static::assertSame('erika@example.org', $mail->getReplyTo()[0]->getAddress());
        static::assertSame('Erika Mustermann', $mail->getReplyTo()[0]->getName());
        static::assertSame(
            '[SingoldLive] Fehler: Die Bushaltestelle am Bahnhof steht auf der falschen Straßen',
            $mail->getSubject(),
        );
        static::assertNull($mail->getHtmlBody());
        static::assertSame([], $mail->getAttachments());
        $text = (string) $mail->getTextBody();
        static::assertStringContainsString(
            "Die Bushaltestelle am Bahnhof steht\nauf der falschen Straßenseite.",
            $text,
        );
        static::assertStringContainsString('Betrifft: Haltestelle Bahnhof', $text);
        static::assertStringContainsString('- Version: abc123', $text);
        static::assertStringContainsString('- Bildschirm: 1440 × 900', $text);
        static::assertStringContainsString('Bild: keins', $text);
        static::assertStringContainsString('Eingegangen: 25.12.2026 11:00 Uhr', $text);
        static::assertStringNotContainsString('Adresse', $text);
    }

    public function testWithoutNameEmailAndContext(): void
    {
        $this->report(['message' => 'Der Zug fährt hier nicht mehr.']);

        $mail = $this->onlyMail();
        static::assertSame([], $mail->getReplyTo());
        $text = (string) $mail->getTextBody();
        static::assertStringContainsString('Name: (keine Angabe)', $text);
        static::assertStringContainsString('E-Mail: (keine Angabe)', $text);
        static::assertStringContainsString('Mitgeschickt: nichts (abgewählt)', $text);
    }

    public function testAddressOnlyWhenSent(): void
    {
        $this->report(['message' => 'Mein Dach hat keine Module.', 'address' => 'Musterstraße 1']);

        static::assertStringContainsString(
            'Adresse (vom Melder freigegeben): Musterstraße 1',
            (string) $this->onlyMail()->getTextBody(),
        );
    }

    public function testGoodReportWithPicture(): void
    {
        $this->report(['message' => 'Das Dach ist falsch herum.'], ReportImages::jpeg(3000, 1500));

        $attachment = $this->onlyAttachment();
        static::assertSame('bild.jpg', $attachment->getFilename());
        static::assertSame('image/jpeg', $attachment->getContentType());
        $size = getimagesizefromstring($attachment->getBody());
        static::assertIsArray($size);
        // At most 2 000 px along the longer edge
        static::assertSame([2000, 1000, IMAGETYPE_JPEG], [$size[0], $size[1], $size[2]]);
        static::assertStringContainsString('Bild: bild.jpg im Anhang', (string) $this->onlyMail()->getTextBody());
    }

    public function testPngAndWebpBecomeJpeg(): void
    {
        $this->report(['message' => 'Ein Bild als PNG dabei.'], ReportImages::png(), 'karte.png');
        $this->report(['message' => 'Ein Bild als WebP dabei.'], ReportImages::webp(), 'karte.webp');

        static::assertCount(2, $this->mailer->sent);
        foreach ($this->mailer->sent as $mail) {
            $attachment = $mail->getAttachments()[0] ?? null;
            static::assertInstanceOf(DataPart::class, $attachment);
            static::assertSame('bild.jpg', $attachment->getFilename());
            static::assertSame(IMAGETYPE_JPEG, getimagesizefromstring($attachment->getBody())[2] ?? null);
        }
    }

    public function testPictureWithGpsArrivesWithout(): void
    {
        $source = ReportImages::jpegWithGps();
        $before = exif_read_data($source);
        static::assertIsArray($before);
        static::assertArrayHasKey('GPSLatitude', $before);

        $this->report(['message' => 'Foto vom falschen Weg.'], $source, 'IMG_0001.jpg');

        $body = $this->onlyAttachment()->getBody();
        static::assertStringNotContainsString('Exif', $body);
        static::assertStringNotContainsString('Musterstraße', $body);
        $file = sys_get_temp_dir() . '/singoldlive-report-out-' . bin2hex(random_bytes(4)) . '.jpg';
        file_put_contents($file, $body);
        try {
            $after = exif_read_data($file);
            static::assertIsArray($after);
            static::assertArrayNotHasKey('GPSLatitude', $after);
            static::assertArrayNotHasKey('GPSLongitude', $after);
        } finally {
            unlink($file);
        }
        // The temporary upload is gone
        static::assertFileDoesNotExist($source);
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function wrongPictures(): iterable
    {
        yield 'GIF named .jpg' => ['gif', 'foto.jpg'];
        yield 'GIF' => ['gif', 'foto.gif'];
        yield 'SVG named .png' => ['svg', 'karte.png'];
        yield 'SVG' => ['svg', 'karte.svg'];
        yield 'no picture at all' => ['bytes', 'foto.jpg'];
    }

    #[DataProvider('wrongPictures')]
    public function testWrongPictureTypeIsRefused(string $kind, string $name): void
    {
        $file = match ($kind) {
            'gif' => ReportImages::gif(pathinfo($name, PATHINFO_EXTENSION)),
            'svg' => ReportImages::svg(pathinfo($name, PATHINFO_EXTENSION)),
            default => ReportImages::bytes(2000),
        };

        $data = $this->report(['message' => 'Hier stimmt etwas nicht.'], $file, $name, 422);

        static::assertSame(['errors' => ['image' => 'Bitte ein Bild als JPEG, PNG oder WebP.']], $data);
        static::assertSame([], $this->mailer->sent);
        static::assertFileDoesNotExist($file);
    }

    public function testPictureLimits(): void
    {
        $tooBig = $this->report(
            ['message' => 'Hier stimmt etwas nicht.'],
            ReportImages::bytes((5 * 1024 * 1024) + 1),
            'gross.jpg',
            422,
        );
        static::assertSame(['errors' => ['image' => 'Das Bild ist zu groß, höchstens 5 MB.']], $tooBig);

        // 5 000 × 4 001 px: just over 20 megapixels, refused before decoding (the file has no picture data at all)
        $tooMany = $this->report(
            ['message' => 'Hier stimmt etwas nicht.'],
            ReportImages::pngHeader(5000, 4001),
            'riesig.png',
            422,
        );
        static::assertSame(['errors' => ['image' => 'Das Bild hat zu viele Pixel, höchstens 20 Megapixel.']], $tooMany);

        // Exactly 20 megapixels pass the check; the broken file then fails at reading
        $exact = $this->report(
            ['message' => 'Hier stimmt etwas nicht.'],
            ReportImages::pngHeader(5000, 4000),
            'genau.png',
            422,
        );
        static::assertSame(['errors' => ['image' => 'Das Bild lässt sich nicht lesen.']], $exact);
        static::assertSame([], $this->mailer->sent);
    }

    /**
     * @return iterable<string, array{array<string, string>, string, string|null}>
     */
    public static function fieldLimits(): iterable
    {
        yield 'message empty' => [['message' => '   '], 'message', 'Bitte beschreiben, was nicht stimmt.'];
        yield 'message 9 characters' => [['message' => 'Zu kürzer'], 'message', 'Bitte mindestens 10 Zeichen.'];
        yield 'message 10 characters' => [['message' => 'Genau zehn'], 'message', null];
        yield 'message 2000 characters' => [['message' => str_repeat('ä', 2000)], 'message', null];
        yield 'message 2001 characters' => [
            ['message' => str_repeat('ä', 2001)],
            'message',
            'Bitte höchstens 2 000 Zeichen.',
        ];
        yield 'name 100 characters' => [['name' => str_repeat('n', 100)], 'name', null];
        yield 'name 101 characters' => [['name' => str_repeat('n', 101)], 'name', 'Bitte höchstens 100 Zeichen.'];
        yield 'line break in name' => [
            ['name' => "Erika\nBcc: alle@example.org"],
            'name',
            'Der Name darf keine Zeilenumbrüche oder Steuerzeichen enthalten.',
        ];
        yield 'line break in e-mail' => [
            ['email' => "erika@example.org\r\nBcc: alle@example.org"],
            'email',
            'Die E-Mail-Adresse darf keine Zeilenumbrüche oder Steuerzeichen enthalten.',
        ];
        yield 'tab in e-mail' => [
            ['email' => "erika@example.org\tx"],
            'email',
            'Die E-Mail-Adresse darf keine Zeilenumbrüche oder Steuerzeichen enthalten.',
        ];
        yield 'no e-mail address' => [
            ['email' => 'erika at example'],
            'email',
            'Bitte eine gültige E-Mail-Adresse oder das Feld leer lassen.',
        ];
        yield 'e-mail too long' => [
            ['email' => str_repeat('a', 250) . '@example.org'],
            'email',
            'Die E-Mail-Adresse ist zu lang.',
        ];
        yield 'line break in context' => [
            ['context_browser' => "Firefox\nBcc: x"],
            'context',
            'Bitte ohne Zeilenumbrüche.',
        ];
        yield 'context too long' => [
            ['context_view' => str_repeat('x', 201)],
            'context',
            'Bitte höchstens 200 Zeichen.',
        ];
        yield 'address too long' => [['address' => str_repeat('x', 201)], 'address', 'Bitte höchstens 200 Zeichen.'];
        yield 'line break in about' => [['about' => "Haus\nBcc: x"], 'about', 'Bitte ohne Zeilenumbrüche.'];
    }

    /**
     * @param array<string, string> $fields
     */
    #[DataProvider('fieldLimits')]
    public function testFieldLimits(array $fields, string $field, ?string $error): void
    {
        $data = $this->report(
            [...['message' => 'Hier stimmt etwas nicht.'], ...$fields],
            status: null === $error ? 200 : 422,
        );

        if (null === $error) {
            static::assertSame(['ok' => true], $data);
            static::assertCount(1, $this->mailer->sent);

            return;
        }
        static::assertIsArray($data['errors'] ?? null);
        static::assertSame($error, $data['errors'][$field] ?? null);
        static::assertSame([], $this->mailer->sent);
    }
}
