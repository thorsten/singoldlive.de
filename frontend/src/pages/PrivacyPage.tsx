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
        übertragen und dient nur der Anzeige; an uns geht sie nur, wenn Sie sie selbst mit einer Meldung mitschicken (<a href="#fehler-melden">Fehler melden</a>). Im selben Eintrag stehen, falls Sie sie setzen, Ihre Einstellungen zu diesem
        Haus: eigene Solarmodule und ein gedrehtes Dach. Ein zweiter Klick auf den Stern oder die Browsereinstellungen löschen sie; acht Sekunden lang lässt sich das rückgängig machen, solange die Seite offen ist (der alte Eintrag liegt so lange nur im Arbeitsspeicher der Seite). Start und Ziel eines Wegs werden nicht gespeichert.
        Wählen Sie eine feste Bildqualität, merkt sich Ihr Browser sie unter dem Schlüssel <code>singoldlive-quality</code>;
        „automatisch“ löscht den Eintrag wieder. Suchanfragen werden nicht gespeichert: Die Adressliste lädt Ihr Browser einmal und durchsucht sie selbst.
      </p>
      <h2>Wege durch die Stadt</h2>
      <p>
        Wege zu Fuß und mit dem Rad berechnet Ihr Browser selbst. Dafür lädt er einmal das Wegenetz der Stadt
        (<code>/city/osm/paths.bin</code>), dieselbe Datei für alle. Start, Ziel und Route werden weder an uns noch an Dritte
        übertragen, nicht gespeichert und stehen nicht in der Adresszeile. Es gibt keinen Standort über GPS. Dieselbe Datei lädt
        der Browser auch, wenn Sie nah an die Stadt herangehen: Auf ihren Wegen gehen die gezeichneten Menschen.
      </p>
      <h2>Wann habe ich Sonne?</h2>
      <p>
        Die Stelle, die Sie für „Wann habe ich Sonne?“ antippen, bleibt in Ihrem Browser. Er rechnet selbst und lädt dafür
        nur ganze Stücke der Stadt von 400 Metern Kantenlänge, die meist schon für das Bild geladen sind. Die Stelle wird
        nicht übertragen und nicht gespeichert; mit dem Schließen der Karte ist sie vergessen.
      </p>

      <h2 id="fehler-melden">Fehler melden</h2>
      <p>
        Über „Fehler gefunden?“ im Menü und „Stimmt etwas nicht?“ in den Karten können Sie uns einen Fehler melden. Gesendet
        wird, was Sie eintragen und auswählen: Ihre Beschreibung, auf Wunsch ein Bild der Stadt oder ein eigenes Bild, und
        die Angaben unter „Das wird mitgeschickt“ (Version, Blickpunkt der Kamera, Bildschirmgröße, Browser, Qualitätsstufe,
        Zeitpunkt), die Sie dort abwählen können. Name und E-Mail-Adresse sind freiwillig und dienen nur Rückfragen. Eine
        Adresse geht nur mit, wenn Sie den eigenen Schalter dafür einschalten; sonst ist der Blickpunkt auf 100 Meter
        gerundet. Ein eigenes Bild schreibt unser Server neu, dabei entfallen Ort, Gerät und alle anderen Metadaten.
      </p>
      <p>
        Zweck ist, Fehler in der Darstellung zu finden und zu beheben. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO
        (berechtigtes Interesse an einer richtigen Seite). Die Meldung geht als E-Mail über den Mailserver unseres Hosters
        an den Betreiber; auf dem Server wird sie nicht gespeichert, und es gibt keine Bestätigungsmail. Gegen Missbrauch
        zählt der Server Meldungen je Absender mit einem Schlüssel, der aus Ihrer IP-Adresse und einem täglich neuen
        Zufallswert berechnet wird; die IP-Adresse selbst wird dafür nicht gespeichert, Schlüssel und Zufallswert sind nach
        spätestens 24 Stunden gelöscht. Im Protokoll des Servers stehen nur Zeitpunkt und Ergebnis, kein Inhalt. Die E-Mail
        löschen wir, sobald die Meldung erledigt ist, spätestens nach sechs Monaten.
      </p>
      <h2>Kioskmodus</h2>
      <p>
        Unter <code>/kiosk</code> läuft die Seite für Bildschirme ohne Bedienung. Dort bittet die Seite den Browser, den
        Bildschirm nicht abzuschalten (Screen Wake Lock), solange sie zu sehen ist, und lädt einmal in der Nacht neu.
        Gespeichert oder übertragen wird dabei nichts.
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
