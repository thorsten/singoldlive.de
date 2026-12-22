<?php

declare(strict_types=1);

namespace App\Live\Source;

use RuntimeException;

/**
 * A source did not answer, answered with an error or with data that does not have the expected shape. The collector
 * logs it and keeps the last valid state.
 */
final class SourceException extends RuntimeException {}
