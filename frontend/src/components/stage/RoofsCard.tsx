import type { Ref } from 'react';
import type { LiveResponse, LiveValue } from '../../api/types';
import { kwText } from '../../engine/overview';
import { clock } from '../../lib/format';
import { StageCard } from '../house/StageCard';
import { SourceText } from './SourceLine';

const PERCENT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

/**
 * Was die Dächer gerade leisten, als Satz: jetzige Leistung (geschätzt) und ihr Anteil an der installierten Leistung.
 * Nachts steht statt einer nackten Null, dass die Sonne untergegangen ist. Fehlt eine Zahl, steht das da.
 */
export function roofsNow(solar: Pick<LiveResponse['solar'], 'pvKw' | 'installedKwp' | 'stale'>, sunElevation: number | null): { title: string; text: string } {
  const { pvKw, installedKwp } = solar;
  const installed = installedKwp === null || !(installedKwp > 0) ? null : installedKwp;
  const all = installed === null ? '' : ` Installiert sind ${kwText(installed)}.`;
  if (solar.stale || pvKw === null) {
    return { title: 'keine aktuellen Daten', text: `Zur jetzigen Leistung gibt es keine aktuellen Daten.${all}` };
  }
  if (sunElevation !== null && sunElevation <= 0 && Math.round(pvKw) === 0) {
    return { title: 'Die Sonne ist untergegangen', text: `Die Sonne ist untergegangen, die Dächer liefern gerade nichts.${all}` };
  }
  const share = installed === null ? '' : `, das sind ${PERCENT.format((pvKw / installed) * 100)} % der installierten Leistung von ${kwText(installed)}`;
  return { title: kwText(pvKw), text: `Jetzt etwa ${kwText(pvKw)} (geschätzt)${share}.` };
}

/**
 * Ansicht „Dächer“ (data/raw/schilder/AUFTRAG.md): jetzige Leistung (geschätzt), Anteil an der installierten Leistung
 * und wie viele Dächer im Überblick zu sehen sind. Die Schilder in der Stadt nennen die installierte Leistung je Dach,
 * nie einen Namen. Private Anlagen zeigt die Seite nicht einzeln.
 */
export function RoofsCard({
  value,
  solar,
  sunElevation,
  roofs,
  onClose,
  cardRef,
}: {
  value: LiveValue;
  solar: LiveResponse['solar'];
  /** Sonnenhöhe in Grad aus /api/live (berechnet); null, wenn sie fehlt */
  sunElevation: number | null;
  /** Dächer im Überblick; null, solange /api/plants lädt; 'none': keine Antwort */
  roofs: number | 'none' | null;
  onClose: () => void;
  cardRef?: Ref<HTMLElement> | undefined;
}) {
  const now = roofsNow(solar, sunElevation);
  return (
    <StageCard cardRef={cardRef} label={`Ansicht ${value.label}`} closeLabel="Ansicht schließen, ganze Stadt zeigen" onClose={onClose} title={`${value.label}: ${now.title}`} footer={<SourceText />}>
      <p className="mt-1 text-sm" data-testid="dach-jetzt">
        {now.text}
      </p>
      <p className="mt-1.5 text-sm" data-testid="dach-zahl">
        {roofs === null
          ? 'Die Dächer werden geladen …'
          : roofs === 'none'
            ? 'Gerade sind keine Daten zu einzelnen Dachanlagen da.'
            : roofs === 0
              ? 'In der Stadt weist Singoldstrom gerade keine Dachanlage einzeln aus.'
              : `${roofs === 1 ? 'Ein Dach ist' : `${roofs} Dächer sind`} in der Stadt zu sehen. Am Schild steht die installierte Leistung, nicht die jetzige; ein Tipp öffnet das Haus.`}
      </p>
      <p className="mt-1.5 text-sm">Private Dächer zeigen wir nicht einzeln. Sie stecken nur im Gesamtwert.</p>
      <p className="mt-1.5 text-xs text-panel-soft">
        Alle Module leuchten gleich stark; wo sie auf dem Dach liegen, ist gezeichnet. Quelle: {solar.source}.{' '}
        {solar.updatedAt === null ? 'Keine aktuellen Daten.' : solar.stale ? `Veraltet, letzter Stand ${clock(solar.updatedAt)} Uhr.` : `Stand ${clock(solar.updatedAt)} Uhr.`}{' '}
        <a className="text-lime underline underline-offset-2" href="/methodik">
          Was ist echt?
        </a>
      </p>
    </StageCard>
  );
}
