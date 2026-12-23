const LINK = 'underline underline-offset-2 hover:text-text';

/** Fußzeile: Quellen immer hier (CLAUDE.md), wer das macht, rechtliche Seiten */
export function Footer() {
  return (
    <footer className="mt-8 pb-[env(safe-area-inset-bottom)] text-sm text-muted">
      <div className="container-page">
        <div className="grid gap-8 border-t-2 border-hero py-10 md:grid-cols-2">
          <p>
            <strong className="text-text">Woher die Daten kommen.</strong> Züge: Quelle: DB InfraGO AG, OpenBoards.
            Solarstrom und Anlagen: Marktstammdatenregister. Ladesäulen: Ladesäulenregister. Wetter:{' '}
            <a className={LINK} href="https://open-meteo.com">
              Open-Meteo
            </a>{' '}
            (CC BY 4.0). Radardaten:{' '}
            <a className={LINK} href="https://www.dwd.de">
              Deutscher Wetterdienst
            </a>
            , bearbeitet (
            <a className={LINK} href="https://creativecommons.org/licenses/by/4.0/deed.de">
              CC BY 4.0
            </a>
            ), über Bright Sky. Karte:{' '}
            <a className={LINK} href="https://www.openstreetmap.org/copyright">
              © OpenStreetMap-Mitwirkende
            </a>
            . Gebäude: Bayerische Vermessungsverwaltung –{' '}
            <a className={LINK} href="https://www.geodaten.bayern.de">
              www.geodaten.bayern.de
            </a>{' '}
            (CC BY 4.0, bearbeitet).{' '}
            <a className={LINK} href="/methodik">
              Was ist echt?
            </a>
          </p>
          <p>
            <strong className="text-text">Wer das macht.</strong> Ein privates Projekt aus Schwabmünchen. Kein Angebot der
            Bahn, der BRB oder der Stadt.
          </p>
        </div>
        <nav aria-label="Weitere Seiten" className="pb-10">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            <li>
              <a className={LINK} href="/methodik">
                Methodik
              </a>
            </li>
            <li>
              <a className={LINK} href="/status">
                Status
              </a>
            </li>
            <li>
              <a className={LINK} href="/impressum">
                Impressum
              </a>
            </li>
            <li>
              <a className={LINK} href="/datenschutz">
                Datenschutz
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
