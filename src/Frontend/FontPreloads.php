<?php

declare(strict_types=1);

namespace App\Frontend;

use JsonException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * The text fonts as preload links, so they are there before React paints. Otherwise long texts first show in the
 * fallback font and wrap differently once the web font arrives, which moves the page (CLS). Paths come from the Vite
 * manifest, because the file names carry a hash.
 */
final readonly class FontPreloads
{
    /** Body text and headings; the mono font for figures is left to load on demand */
    public const array FONTS = [
        'nunito-sans-latin-400-normal',
        'nunito-sans-latin-700-normal',
        'prompt-latin-700-normal',
    ];

    public function __construct(
        #[Autowire('%kernel.project_dir%/public/build/.vite/manifest.json')]
        private string $manifest,
    ) {}

    /**
     * @return list<string> URLs below /build/, empty without a build
     */
    public function hrefs(): array
    {
        $content = is_file($this->manifest) ? file_get_contents($this->manifest) : false;
        if (false === $content) {
            return [];
        }
        try {
            $entries = json_decode($content, true, 8, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return [];
        }
        if (!is_array($entries)) {
            return [];
        }

        $hrefs = [];
        foreach (self::FONTS as $font) {
            foreach ($entries as $source => $entry) {
                $file = is_array($entry) ? $entry['file'] ?? null : null;
                if (str_ends_with((string) $source, '/' . $font . '.woff2') && is_string($file)) {
                    $hrefs[] = '/build/' . $file;
                }
            }
        }

        return $hrefs;
    }
}
