import type { Block, ChargingSite } from '../../api/types';
import { CHARGING_LOOK } from '../../engine/charging';
import { clock } from '../../lib/format';
import { SourceText } from './SourceLine';
import { StageCard } from '../house/StageCard';

const POWER = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

/**
 * Leistung und Stecker des Standorts, wörtlich wie das Ladesäulenregister sie nennt. Die Leistung ist die des
 * Registereintrags, nicht die eines einzelnen Ladepunkts. null: Das Register nennt nichts.
 */
export function registerText(site: ChargingSite): string | null {
  const parts = [...(site.powerKw == null ? [] : [`${POWER.format(site.powerKw)} kW`]), ...(site.connectors ?? [])];
  return parts.length === 0 ? null : `Laut Ladesäulenregister: ${parts.join(', ')}.`;
}

const plural = (count: number): string => (count === 1 ? 'Ladepunkt' : 'Ladepunkte');

/**
 * Was die Ladepunkte eines Standorts melden, als Satz. Nur Punkte mit bekanntem Status zählen (docs/PLAN.md 5.4); wie
 * viele keinen melden, steht dabei. null: Die Antwort nennt keine Zahlen (veraltet oder aus einem alten Cache).
 */
export function pointsText(site: ChargingSite): string | null {
  const { available, occupied, withoutStatus } = site;
  if (available == null || occupied == null || withoutStatus == null) {
    return null;
  }
  const known = available + occupied;
  const silent = withoutStatus === 0 ? '' : ` ${withoutStatus} ${plural(withoutStatus)} ${withoutStatus === 1 ? 'meldet' : 'melden'} keinen Status oder ${withoutStatus === 1 ? 'ist' : 'sind'} außer Betrieb.`;
  if (known === 0) {
    return silent === '' ? null : silent.trim();
  }
  return `${available} von ${known} ${known === 1 ? 'Ladepunkt' : 'Ladepunkten'} frei.${silent}`;
}

/**
 * Angeklickte Ladesäule als Karte (am Telefon im Blatt von unten): Name des Standorts, Status als Wort, Ladepunkte, Leistung und Stecker
 * aus dem Register, Quelle und Stand.
 * Der Status gilt je Standort, wie ihn Singoldstrom liefert; fehlt eine Zahl, fehlt sie auch hier.
 */
export function ChargingCard({
  site,
  block,
  onClose,
  onBack = null,
  rough = false,
}: {
  site: ChargingSite;
  block: Block;
  onClose: () => void;
  /** Zurück zum Überblick aller Ladesäulen; null, wenn die Karte nicht von dort kam */
  onBack?: (() => void) | null;
  /** Die Lage ist nur auf rund 100 m genau (drei Nachkommastellen in der Quelle) */
  rough?: boolean;
}) {
  const points = pointsText(site);
  const register = registerText(site);
  return (
    <StageCard
      label="Gewählte Ladesäule"
      closeLabel="Auswahl schließen"
      onClose={onClose}
      onEscape={onBack ?? onClose}
      onBack={onBack}
      backLabel="Zurück zu allen Ladesäulen"
      title={site.name ?? 'Ladesäule'}
      subtitle={`Ladesäule: ${CHARGING_LOOK[site.state].word}${points === null ? '' : `. ${points}`}`}
      footer={<SourceText />}
    >
      {onBack === null ? null : (
        <button type="button" className="min-h-11 text-sm font-bold text-lime max-sm:hidden" onClick={onBack}>
          Zurück zu allen Ladesäulen
        </button>
      )}
      {register === null ? null : <p className="text-sm">{register}</p>}
      {rough ? <p className="mt-1 text-sm">Lage ungefähr: Die Quelle nennt sie nur auf rund 100 Meter genau.</p> : null}
      <p className="mt-1.5 text-xs text-panel-soft">
        Quelle: {block.source}.{' '}
        {block.updatedAt === null ? 'Keine aktuellen Daten.' : block.stale ? `Veraltet, letzter Stand ${clock(block.updatedAt)} Uhr.` : `Stand ${clock(block.updatedAt)} Uhr.`}{' '}
        <a className="text-lime underline-offset-2 hover:underline" href="/methodik">
          Was ist echt?
        </a>
      </p>
    </StageCard>
  );
}
