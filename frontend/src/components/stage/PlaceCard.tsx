import type { ReactNode } from 'react';
import type { Block, LiveValue } from '../../api/types';
import { clock } from '../../lib/format';

/**
 * Was die Ansicht eines Werts zeigt und was daran gezeichnet ist (docs/PLAN.md Abschnitte 5.2 bis 5.4 und 5.7). Die
 * Texte nennen nur, was die Stadt wirklich zeichnet; ändert sich die Engine, ändern sie sich mit.
 */
export const PLACE_TEXTS: Record<LiveValue['key'], string> = {
  station:
    'Ein Zug erscheint, wenn er laut den Daten in weniger als 90 Sekunden da ist, und steht bis zur Abfahrtszeit am Bahnsteig. Die Fahrt davor und danach ist gezeichnet. Fällt ein Zug aus, steht am Bahnsteig ein Schild.',
  roofs:
    'Alle Module leuchten gleich stark: die geschätzte Solarleistung der Stadt geteilt durch die installierte Leistung. Auf den Dächern liegen nur Anlagen, die Singoldstrom einzeln ausweist, nie private; die stecken nur im Gesamtwert. Wo die Module auf dem Dach liegen, ist gezeichnet.',
  charging:
    'Grün: mindestens ein Ladepunkt frei. Rot: alle belegt. Grau: kein Status oder außer Betrieb. In der Nähe trägt jede Säule das Wort dazu, aus der Ferne ein Zeichen: Kreis frei, Quadrat belegt, Ring kein Status. Ein Klick auf Säule oder Zeichen nennt die Ladepunkte.',
  sky: 'Sonnenstand und Tageslicht sind aus Datum und Uhrzeit berechnet. Temperatur und Wetterlage kommen aus einem Wettermodell und sind geschätzt, nicht gemessen. Danach richten sich Wolken, Nebel und die Richtung, in die alles zieht. Ob und wo es regnet oder schneit, sagt das Regenradar, solange es aktuelle Bilder liefert, sonst das Wettermodell; ab einem Zentimeter Schneehöhe sind Dächer und Wiesen weiß. Wie viele Wolken, Tropfen und Flocken im Bild sind, ist gezeichnet.',
};

/**
 * Ansicht eines der vier Werte in der Tafel oben links: Wert, Erklärung, Quelle und Stand (docs/PLAN.md Phase 6).
 * block ist der Block des Werts aus /api/live; seine Quelle nennt das Backend. children: was die Ansicht zusätzlich
 * zeigt (Himmel: die Radarkarte).
 */
export function PlaceCard({ value, block, onClose, children = null }: { value: LiveValue; block: Block; onClose: () => void; children?: ReactNode }) {
  return (
    <section aria-label={`Ansicht ${value.label}`} className="relative mt-3 max-h-[calc(100svh-17rem)] sm:max-h-[calc(100svh-14rem)] overflow-y-auto border-t border-panel-line pr-12 pt-3">
      <p className="font-bold">
        {value.label}: {value.value}
      </p>
      <p className="mt-1 text-sm">{PLACE_TEXTS[value.key]}</p>
      {children}
      <p className="mt-1.5 text-xs text-panel-soft">
        Quelle: {block.source}.{' '}
        {block.updatedAt === null ? 'Keine aktuellen Daten.' : block.stale ? `Veraltet, letzter Stand ${clock(block.updatedAt)} Uhr.` : `Stand ${clock(block.updatedAt)} Uhr.`}{' '}
        <a className="text-lime underline-offset-2 hover:underline" href="/methodik">
          Was ist echt?
        </a>
      </p>
      <button
        type="button"
        aria-label="Ansicht schließen, ganze Stadt zeigen"
        className="absolute right-0 top-2 h-11 w-11 rounded-full text-xl hover:bg-panel-raise"
        onClick={onClose}
      >
        ×
      </button>
    </section>
  );
}
