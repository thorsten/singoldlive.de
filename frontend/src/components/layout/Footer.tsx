const LINK = 'underline underline-offset-2 hover:text-text';

/** Fußzeile: wer das macht und die rechtlichen Seiten. Quellen kommen dazu, sobald Daten gezeigt werden (CLAUDE.md). */
export function Footer() {
  return (
    <footer className="mt-8 pb-[env(safe-area-inset-bottom)] text-sm text-muted">
      <div className="container-page">
        <div className="border-t-2 border-hero py-10">
          <p>
            <strong className="text-text">Wer das macht.</strong> Ein privates Projekt aus Schwabmünchen. Kein Angebot der
            Bahn, der BRB oder der Stadt.
          </p>
        </div>
        <nav aria-label="Weitere Seiten" className="pb-10">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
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
