const LINK = 'text-lime underline-offset-2 hover:underline';

/** Text der Quellenzeile: Karte und Gebäude. Steht unter den Werten und am Telefon im Blatt einer offenen Karte */
export function SourceText() {
  return (
    <>
      Karte ©{' '}
      <a className={LINK} href="https://www.openstreetmap.org/copyright">
        OpenStreetMap-Mitwirkende
      </a>{' '}
      · Gebäude und Adressen: Bayerische Vermessungsverwaltung,{' '}
      <a className={LINK} href="https://creativecommons.org/licenses/by/4.0/deed.de">
        CC BY 4.0
      </a>
      , bearbeitet
    </>
  );
}

/**
 * Schmale Quellenzeile unter den Werten wie in der Vorlage; alle Quellen stehen zusätzlich im Menü. Am Telefon steht
 * sie bei offener Karte im Blatt (carded).
 */
export function SourceLine({ carded = false }: { carded?: boolean }) {
  return (
    <p
      className={`absolute bottom-1 left-1/2 z-10 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-xl bg-panel/90 px-3 pb-0.5 pt-px text-center text-xs text-panel-soft group-data-[pure=true]:hidden sm:text-[13px] ${carded ? 'max-sm:hidden' : ''}`}
    >
      <SourceText />
    </p>
  );
}
