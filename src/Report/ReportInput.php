<?php

declare(strict_types=1);

namespace App\Report;

use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * The text fields of a report as the form sends them (multipart/form-data). Name and e-mail are voluntary; they must not
 * contain line breaks or other control characters, so nobody can smuggle a header into the mail. The fields under
 * „Das wird mitgeschickt“ are short single lines; the address only comes when its own switch was on.
 */
final class ReportInput
{
    /** No control characters at all: no line break, no tab, no NUL */
    public const string SINGLE_LINE = '/^[^\p{Cc}]*$/u';

    public const array CONTEXT = [
        'version' => 'Version',
        'view' => 'Blickpunkt',
        'screen' => 'Bildschirm',
        'browser' => 'Browser',
        'quality' => 'Qualitätsstufe',
        'time' => 'Zeitpunkt',
    ];

    #[Assert\NotBlank(message: 'Bitte beschreiben, was nicht stimmt.')]
    #[Assert\Length(
        min: 10,
        max: 2000,
        minMessage: 'Bitte mindestens 10 Zeichen.',
        maxMessage: 'Bitte höchstens 2 000 Zeichen.',
    )]
    public string $message = '';

    #[Assert\Length(max: 100, maxMessage: 'Bitte höchstens 100 Zeichen.')]
    #[Assert\Regex(self::SINGLE_LINE, message: 'Der Name darf keine Zeilenumbrüche oder Steuerzeichen enthalten.')]
    public string $name = '';

    #[Assert\Length(max: 254, maxMessage: 'Die E-Mail-Adresse ist zu lang.')]
    #[Assert\Regex(
        self::SINGLE_LINE,
        message: 'Die E-Mail-Adresse darf keine Zeilenumbrüche oder Steuerzeichen enthalten.',
    )]
    #[Assert\Email(message: 'Bitte eine gültige E-Mail-Adresse oder das Feld leer lassen.', mode: 'strict')]
    public string $email = '';

    /** What the report is about, from the card it came from: „Haltestelle Bahnhof“, „Ort: Stadtbücherei“, „Haus“ */
    #[Assert\Length(max: 200, maxMessage: 'Bitte höchstens 200 Zeichen.')]
    #[Assert\Regex(self::SINGLE_LINE, message: 'Bitte ohne Zeilenumbrüche.')]
    public string $about = '';

    #[Assert\Length(max: 200, maxMessage: 'Bitte höchstens 200 Zeichen.')]
    #[Assert\Regex(self::SINGLE_LINE, message: 'Bitte ohne Zeilenumbrüche.')]
    public string $address = '';

    /** @var array<string, string> label => value, only the fields of CONTEXT */
    #[Assert\All([
        new Assert\Length(max: 200, maxMessage: 'Bitte höchstens 200 Zeichen.'),
        new Assert\Regex(self::SINGLE_LINE, message: 'Bitte ohne Zeilenumbrüche.'),
    ])]
    public array $context = [];

    public static function fromRequest(Request $request): self
    {
        $input = new self();
        $input->message = self::text($request->request->get('message'));
        $input->name = trim(self::raw($request->request->get('name')));
        $input->email = trim(self::raw($request->request->get('email')));
        $input->about = trim(self::raw($request->request->get('about')));
        $input->address = trim(self::raw($request->request->get('address')));
        foreach (self::CONTEXT as $key => $label) {
            $value = trim(self::raw($request->request->get('context_' . $key)));
            if ('' !== $value) {
                $input->context[$label] = $value;
            }
        }

        return $input;
    }

    private static function raw(mixed $value): string
    {
        return is_string($value) ? $value : '';
    }

    /** Free text: line breaks unified, other control characters (except tab) dropped, trimmed */
    private static function text(mixed $value): string
    {
        $text = str_replace(["\r\n", "\r"], "\n", self::raw($value));

        return trim((string) preg_replace('/[^\P{Cc}\n\t]/u', '', $text));
    }
}
