const LINK = 'text-lime underline-offset-2 hover:underline';

/** Schmale Quellenzeile unter den Werten wie in der Vorlage; alle Quellen stehen zusätzlich im Footer */
export function SourceLine() {
  return (
    <p className="absolute bottom-1 left-1/2 z-10 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-xl bg-panel/90 px-3 pb-0.5 pt-px text-center text-xs text-panel-soft group-data-[pure=true]:hidden sm:text-[13px]">
      Karte ©{' '}
      <a className={LINK} href="https://www.openstreetmap.org/copyright">
        OpenStreetMap-Mitwirkende
      </a>{' '}
      · Gebäude: Bayerische Vermessungsverwaltung,{' '}
      <a className={LINK} href="https://creativecommons.org/licenses/by/4.0/deed.de">
        CC BY 4.0
      </a>
      , bearbeitet
    </p>
  );
}
