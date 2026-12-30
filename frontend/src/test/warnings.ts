import type { WarningItem, WarningsBlock } from '../api/types';

/**
 * Selbst gebaute Wetterwarnungen in der Form, die /api/live liefert (kein echter Abruf): dieselben Beispiele wie im
 * Backend (tests/Support/BuiltWarnings.php), mit Zeiten passend zur Uhr der Fixtures (Dienstag, 22.12.2026, 18:17 Uhr).
 */
export function warningItem(changes: Partial<WarningItem> = {}): WarningItem {
  return {
    id: '2.49.0.0.276.0.DWD.PVW.1798562400000.built-wind-1',
    level: 1,
    severity: 'Minor',
    levelText: 'Stufe 1 von 4',
    event: 'WINDBÖEN',
    headline: 'Amtliche WARNUNG vor WINDBÖEN',
    description: 'Es treten Windböen mit Geschwindigkeiten um 55 km/h (15 m/s, 30 kn, Bft 7) aus westlicher Richtung auf.',
    instruction: null,
    sender: 'DWD / Nationales Warnzentrum Offenbach',
    sent: '2026-12-22T16:40:00+00:00',
    start: '2026-12-22T17:00:00+00:00',
    expires: '2026-12-23T03:00:00+00:00',
    upcoming: false,
    period: 'bis Mittwoch 04:00 Uhr',
    validity: 'Gültig von Dienstag, 22.12.2026, 18:00 Uhr bis Mittwoch, 23.12.2026, 04:00 Uhr.',
    url: 'https://www.wettergefahren.de',
    ...changes,
  };
}

/** Stufe 3 von 4, mit Zeilenumbrüchen in Beschreibung und Hinweis */
export function severeItem(changes: Partial<WarningItem> = {}): WarningItem {
  return warningItem({
    id: '2.49.0.0.276.0.DWD.PVW.1798562400000.built-storm-1',
    level: 3,
    severity: 'Severe',
    levelText: 'Stufe 3 von 4',
    event: 'ORKANARTIGE BÖEN',
    headline: 'Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN',
    description: 'Es treten orkanartige Böen mit Geschwindigkeiten bis 110 km/h auf.\n\nIn Schauernähe sind Orkanböen möglich.',
    instruction: 'ACHTUNG! Hinweis auf mögliche Gefahren: Es können zum Beispiel Bäume entwurzelt werden.\nSchließen Sie alle Fenster und Türen!',
    ...changes,
  });
}

export function frostItem(changes: Partial<WarningItem> = {}): WarningItem {
  return warningItem({ id: 'built-frost-1', event: 'FROST', headline: 'Amtliche WARNUNG vor FROST', description: 'Es tritt leichter Frost um -2 °C auf.', ...changes });
}

/** Der Block „warnings“; ohne items ein frischer Abruf ohne Warnung */
export function warningsBlock(items: WarningItem[] = [], changes: Partial<WarningsBlock> = {}): WarningsBlock {
  const what = items.length === 0 ? 'Keine amtliche Wetterwarnung' : items.length === 1 ? 'Eine amtliche Wetterwarnung' : `${items.length} amtliche Wetterwarnungen`;
  return {
    updatedAt: '2026-12-22T17:15:00+00:00',
    stale: false,
    source: 'Deutscher Wetterdienst (Wetterwarnungen)',
    attribution: 'Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0',
    state: items.length === 0 ? 'none' : 'active',
    text: `${what} für Schwabmünchen. Stand 18:15 Uhr.`,
    staleNote: null,
    url: 'https://www.dwd.de/warnungen',
    prominentLevel: 3,
    items,
    ...changes,
  };
}

/** Der Abruf ist zu alt: was das Backend dann liefert */
export function staleBlock(items: WarningItem[] = []): WarningsBlock {
  return warningsBlock(items, {
    stale: true,
    state: 'unknown',
    text: 'Wetterwarnungen gerade nicht abrufbar.',
    staleNote: items.length === 0 ? null : 'Gerade nicht abrufbar, letzter Stand 18:15 Uhr.',
  });
}
