import { ExternalLink } from '../ExternalLink';

const LINK = 'text-lime underline-offset-2 hover:underline';

/**
 * Text der Quellenzeile: Karte, Gebäude und Adressen. Steht unter den Werten und am Telefon im Blatt einer offenen
 * Karte; dort nennt osmAddress zusätzlich OpenStreetMap als Quelle der Adresse des gewählten Hauses.
 */
export function SourceText({ osmAddress = false }: { osmAddress?: boolean }) {
  return (
    <>
      {osmAddress ? 'Karte und Adresse' : 'Karte'} ©{' '}
      <ExternalLink className={LINK} href="https://www.openstreetmap.org/copyright">
        OpenStreetMap-Mitwirkende
      </ExternalLink>
      . Gebäude und Adressen: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de,{' '}
      <ExternalLink className={LINK} href="https://creativecommons.org/licenses/by/4.0/deed.de">
        CC BY 4.0
      </ExternalLink>
      , bearbeitet
    </>
  );
}

/**
 * Schmale Quellenzeile unter den Werten wie in der Vorlage: Karte, Gebäude und Adressen stehen immer da, ohne Klick
 * (CLAUDE.md). Alle Quellen stehen auf /ueber#quellen, im Menü verlinkt; jede Karte nennt ihre eigene. Am Telefon steht
 * sie bei offener Karte im Blatt (carded). osmAddress: Die Adresse des gewählten Hauses stammt aus OpenStreetMap.
 */
export function SourceLine({ carded = false, osmAddress = false }: { carded?: boolean; osmAddress?: boolean }) {
  return (
    <p
      data-block=""
      className={`absolute bottom-1 left-1/2 z-10 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-xl bg-panel/90 px-3 pb-0.5 pt-px text-center text-xs text-panel-soft group-data-[pure=true]:hidden sm:text-[13px] ${carded ? 'max-sm:hidden' : ''}`}
    >
      <SourceText osmAddress={osmAddress} />
    </p>
  );
}
