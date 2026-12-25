<?php

declare(strict_types=1);

namespace App\Report;

use RuntimeException;

/** A picture the form cannot take; the message is German and goes to the field „Eigenes Bild“ */
final class ReportImageException extends RuntimeException {}
