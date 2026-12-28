<?php

declare(strict_types=1);

namespace App\Live\Source;

/**
 * Query for the weather warnings of the Deutscher Wetterdienst by municipality (WFS, layer dwd:Warnungen_Gemeinden).
 * Only the listed fields are asked for, never the geometry: the outlines carry their own notice (GeoBasis-DE / BKG)
 * and are not needed.
 */
final readonly class DwdWarningsQuery
{
    public const string PATH = '/geoserver/dwd/ows';
    public const string LAYER = 'dwd:Warnungen_Gemeinden';
    public const string FIELDS = 'WARNCELLID,IDENTIFIER,SENT,STATUS,MSGTYPE,EVENT,SEVERITY,URGENCY,CERTAINTY,RESPONSETYPE,EC_II,EC_GROUP,EFFECTIVE,ONSET,EXPIRES,SENDERNAME,HEADLINE,DESCRIPTION,INSTRUCTION,WEB,PARAMETERNAME,PARAMETERVALUE';

    /** Warning cells of the municipalities in Bavaria: 8 for municipalities, 09 for the federal state */
    public const string BAVARIA = 'WARNCELLID BETWEEN 809000000 AND 809999999';

    public static function cell(int $warnCellId): string
    {
        return sprintf('WARNCELLID=%d', $warnCellId);
    }

    /**
     * @param string $filter CQL filter, see cell() and BAVARIA
     * @param int|null $count at most that many warnings, null for all
     *
     * @return array<string, string>
     */
    public static function build(string $filter, ?int $count = null): array
    {
        $query = [
            'service' => 'WFS',
            'version' => '2.0.0',
            'request' => 'GetFeature',
            'typeName' => self::LAYER,
            'outputFormat' => 'application/json',
            'propertyName' => self::FIELDS,
            'CQL_FILTER' => $filter,
        ];
        if (null !== $count) {
            $query['count'] = (string) $count;
        }

        return $query;
    }

    /**
     * The description of the layer: field names and types, no data.
     *
     * @return array<string, string>
     */
    public static function schema(): array
    {
        return [
            'service' => 'WFS',
            'version' => '2.0.0',
            'request' => 'DescribeFeatureType',
            'typeName' => self::LAYER,
            'outputFormat' => 'application/json',
        ];
    }
}
