<?php

declare(strict_types=1);

namespace App\Live\Source;

use JsonException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * GET with timeout and our User-Agent, answer decoded as JSON object or array. Everything that goes wrong becomes a
 * SourceException.
 */
class JsonFetcher
{
    public function __construct(
        private readonly HttpClientInterface $httpClient,
        #[Autowire('%app.http.user_agent%')]
        private readonly string $userAgent,
        #[Autowire('%app.http.timeout%')]
        private readonly float $timeout,
    ) {}

    /**
     * @param array<string, string> $query
     * @param float|null $timeout seconds, for a source that must answer faster than the others
     *
     * @return array<array-key, mixed>
     */
    public function get(string $url, array $query = [], ?float $timeout = null): array
    {
        $timeout ??= $this->timeout;
        try {
            $response = $this->httpClient->request('GET', $url, [
                'query' => $query,
                'timeout' => $timeout,
                'max_duration' => $timeout * 2,
                'headers' => ['User-Agent' => $this->userAgent, 'Accept' => 'application/json'],
            ]);
            $status = $response->getStatusCode();
            $body = $response->getContent(false);
        } catch (ExceptionInterface $exception) {
            throw new SourceException(sprintf('%s: %s', $url, $exception->getMessage()), 0, $exception);
        }
        if (200 !== $status) {
            throw new SourceException(sprintf('%s: HTTP %d', $url, $status));
        }
        try {
            $data = json_decode($body, true, 64, JSON_THROW_ON_ERROR);
        } catch (JsonException $exception) {
            throw new SourceException(sprintf('%s: invalid JSON', $url), 0, $exception);
        }
        if (!is_array($data)) {
            throw new SourceException(sprintf('%s: JSON is not an object', $url));
        }

        return $data;
    }
}
