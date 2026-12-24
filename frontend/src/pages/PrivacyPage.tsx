import { ProsePage } from './ProsePage';
import { Brand } from '../components/stage/Brand';

export function PrivacyPage() {
  return (
    <ProsePage title="Datenschutz">
      <p>
        <Brand /> kommt ohne Cookies, ohne Tracking, ohne Analyse-Werkzeuge und ohne Skripte oder Schriften von Drittanbietern
        aus. Deshalb gibt es auch keinen Cookie-Banner.
      </p>
      <h2>Verantwortlicher</h2>
      <p>
        Verantwortlich im Sinne der DSGVO ist der im <a href="/impressum">Impressum</a> genannte Betreiber.
      </p>
      <h2>Server-Logfiles</h2>
      <p>
        Beim Aufruf der Seite verarbeitet unser Hoster (ALL-INKL.COM – Neue Medien Münnich, Friedersdorf) technisch notwendige
        Daten wie IP-Adresse, Zeitpunkt, aufgerufene Adresse und Browserkennung in Server-Logfiles. Rechtsgrundlage ist Art. 6
        Abs. 1 lit. f DSGVO (sicherer und stabiler Betrieb). Die Logfiles werden nach kurzer Zeit gelöscht. Mit dem Hoster
        besteht ein Vertrag zur Auftragsverarbeitung.
      </p>
      <h2>Lokaler Speicher im Browser</h2>
      <p>
        Wenn Sie ein Haus mit dem Stern als „Mein Haus“ merken, speichert Ihr Browser diese Adresse im lokalen Speicher
        (localStorage) unter dem Schlüssel <code>singoldlive-home</code>. Sie verlässt Ihr Gerät nicht, wird nicht an uns
        übertragen und dient nur der Anzeige. Im selben Eintrag stehen, falls Sie sie setzen, Ihre Einstellungen zu diesem
        Haus: eigene Solarmodule und ein gedrehtes Dach. Ein zweiter Klick auf den Stern oder die Browsereinstellungen löschen sie; acht Sekunden lang lässt sich das rückgängig machen, solange die Seite offen ist (der alte Eintrag liegt so lange nur im Arbeitsspeicher der Seite). Start und Ziel eines Wegs werden nicht gespeichert.
        Wählen Sie eine feste Bildqualität, merkt sich Ihr Browser sie unter dem Schlüssel <code>singoldlive-quality</code>;
        „automatisch“ löscht den Eintrag wieder. Suchanfragen werden nicht gespeichert: Die Adressliste lädt Ihr Browser einmal und durchsucht sie selbst.
      </p>
      <h2>Wege durch die Stadt</h2>
      <p>
        Wege zu Fuß und mit dem Rad berechnet Ihr Browser selbst. Dafür lädt er einmal das Wegenetz der Stadt
        (<code>/city/osm/paths.bin</code>), dieselbe Datei für alle. Start, Ziel und Route werden weder an uns noch an Dritte
        übertragen, nicht gespeichert und stehen nicht in der Adresszeile. Es gibt keinen Standort über GPS.
      </p>
      <h2>Cache für die Nutzung ohne Netz</h2>
      <p>
        Damit sich die Seite als App installieren lässt und die Stadt auch ohne Netz erscheint, legt ein Service Worker die
        Seiten, die Programmdateien, die Stadtdaten und die zuletzt abgerufenen Live-Werte im Cache Ihres Browsers ab. Darin
        stehen keine Angaben über Sie, und nichts davon wird an uns oder Dritte übertragen. Sie können den Cache über die
        Browsereinstellungen löschen.
      </p>
      <h2>Daten anderer Quellen</h2>
      <p>
        Zugzeiten, Solarstrom, Ladesäulen und Wetter ruft unser Server selbst ab und liefert sie aus. Ihr Browser baut dafür
        keine Verbindung zu anderen Anbietern auf.
      </p>
      <h2>Ihre Rechte</h2>
      <p>
        Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Widerspruch sowie das Recht auf
        Beschwerde bei einer Aufsichtsbehörde, in Bayern beim Bayerischen Landesamt für Datenschutzaufsicht (BayLDA).
      </p>
    </ProsePage>
  );
}
