import { KEY_HELP } from '../engine/camera';
import { ProsePage } from './ProsePage';
import { Brand } from '../components/stage/Brand';

const TABLE = 'w-full text-left [&_td]:border-t [&_td]:border-line [&_td]:py-2 [&_td]:pr-3 [&_th]:py-1 [&_th]:pr-3 [&_th]:font-normal [&_th]:text-muted';

/**
 * „Was ist echt?“ und die Regeln der Seite (docs/PLAN.md 5.1 bis 5.7). Schwellen wie in config/packages/singoldlive.yaml;
 * wer sie dort ändert, zieht sie hier nach.
 */
export function MethodologyPage() {
  return (
    <ProsePage title="Methodik">
      <p>
        <Brand /> zeigt Schwabmünchen, wie es gerade ist: Züge, Solarstrom, Ladesäulen und Wetter. Hier steht, was davon
        gemessen, was geschätzt und was nur gezeichnet ist, wie die Überschrift entsteht und woher die Daten kommen.
      </p>

      <h2>Was ist echt?</h2>
      <table className={TABLE}>
        <thead>
          <tr>
            <th>Einstufung</th>
            <th>Was</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="font-bold">Gemessen</td>
            <td>Gebäudehöhen und Dachformen (amtlich), Zugzeiten, Status der Ladesäulen</td>
          </tr>
          <tr>
            <td className="font-bold">Geschätzt</td>
            <td>
              Solarleistung (aus den Anlagen im Marktstammdatenregister und dem Wetter), Wetter (Modellwerte, keine Messstation),
              Höhe und Dach der Häuser ohne amtliches Modell (aus OpenStreetMap)
            </td>
          </tr>
          <tr>
            <td className="font-bold">Gezeichnet</td>
            <td>
              Farben, Fenster, Lage und Zahl der Solarmodule (etwa ein Modul je 400 W einer Anlage, so viele auf die Dächer passen), die
              meisten Bäume, Fahrt der Züge außerhalb des Halts, Menschen, Autos, selbst gesetzte Module und ein selbst gedrehtes
              Dach auf „Mein Haus“, Zahl und Lage der Wolken, Regentropfen und Schneeflocken
            </td>
          </tr>
        </tbody>
      </table>
      <p>Autos und Menschen im Bild sind Dekoration. Ihre Menge ändert sich nie so, dass sie wie eine Messung wirkt.</p>
      <p>
        Die Schilder über Supermärkten, Schulen, Bädern und Sporthallen tragen die Namen aus OpenStreetMap, unverändert und
        als reiner Text. Ein Schild steht an der Stelle, an der der Ort dort eingetragen ist. Fehlt ein Ort, fehlt er in
        OpenStreetMap oder hat dort keinen Namen. Spielplätze stehen alle im Bild, soweit sie dort eingetragen und nicht
        als privat gekennzeichnet sind; hat einer keinen Namen, steht auf seinem Schild „Spielplatz“.
      </p>

      <h2>Wann Daten als veraltet gelten</h2>
      <table className={TABLE}>
        <thead>
          <tr>
            <th>Quelle</th>
            <th>Abruf</th>
            <th>Veraltet nach</th>
            <th>Dann</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Züge</td>
            <td>5 Minuten</td>
            <td>15 Minuten</td>
            <td>keine Zugbewegung, Wert „keine aktuellen Daten“</td>
          </tr>
          <tr>
            <td>Solar</td>
            <td>5 Minuten</td>
            <td>45 Minuten</td>
            <td>Module neutral, Wert mit Uhrzeit</td>
          </tr>
          <tr>
            <td>Ladesäulen</td>
            <td>10 Minuten</td>
            <td>45 Minuten</td>
            <td>alle Säulen grau</td>
          </tr>
          <tr>
            <td>Wetter</td>
            <td>15 Minuten</td>
            <td>90 Minuten</td>
            <td>klarer Himmel nach Sonnenstand, Wert „keine aktuellen Daten“</td>
          </tr>
        </tbody>
      </table>
      <p>
        Die Züge gelten zusätzlich als veraltet, wenn der Sammler von Singoldtakt selbst veraltet ist. Wie alt jede Quelle
        gerade ist, zeigt die Seite <a href="/status">Status</a>.
      </p>
      <p>
        Ohne Netz zeigt die Seite die Stadt aus dem Cache Ihres Browsers und den zuletzt geladenen Stand. Ist er älter als
        fünf Minuten, steht statt der Überschrift „Keine neuen Daten“ mit dem Zeitpunkt; die vier Werte bleiben stehen und
        sind als alt gekennzeichnet, in der Stadt fährt kein Zug, und der Himmel ist klar.
      </p>

      <h2>Himmel</h2>
      <p>
        Sonnenstand und Tageslicht sind aus Datum und Uhrzeit berechnet. Alles andere am Himmel folgt den Modellwerten von
        Open-Meteo für die Stadtmitte und ist damit geschätzt:
      </p>
      <ul>
        <li>
          Wolken: Bei voller Bedeckung stehen 96 Wolken über der Stadt, bei halber 48. Unter Wolken ist das Sonnenlicht
          schwächer. Wo die Wolken stehen, ist gezeichnet.
        </li>
        <li>Regen und Schneefall: nach Wetterlage und Niederschlag des Modells; mehr Niederschlag, mehr Tropfen oder Flocken.</li>
        <li>
          Wind: Wolken ziehen in die Richtung, in die der Wind weht, mit seiner Geschwindigkeit. Regen und Schnee fallen
          entsprechend schräg, im Bild schneller als in Wirklichkeit.
        </li>
        <li>
          Nebel: unter zehn Kilometern Sichtweite, umso dichter, je kürzer die Sicht. Die Stadt bleibt dabei immer erkennbar;
          bei sehr dichtem Nebel ist das Bild klarer als die Wirklichkeit.
        </li>
        <li>
          Schneedecke: Ab einem Zentimeter Schneehöhe sind Dächer und Wiesen weiß. Meldet das Modell keine Schneehöhe, zählt
          der Schneefall.
        </li>
      </ul>
      <p>
        Wer im Betriebssystem weniger Bewegung eingestellt hat, sieht keinen fallenden Regen oder Schnee, und die Wolken
        stehen still.
      </p>

      <h2>Züge</h2>
      <p>
        Ein Zug erscheint 90 Sekunden vor seiner erwarteten Abfahrt, steht am Bahnsteig bis zur Abfahrtszeit und fährt dann
        aus dem Bild. Die Zeit am Bahnsteig stammt aus den Daten, die Fahrt davor und danach ist gezeichnet. Richtung Augsburg
        fahren die Züge auf dem östlichen Gleis 3, Richtung Süden auf dem westlichen Gleis 1; maßgeblich ist das Gleis aus den
        Daten. Ausgefallene Züge fahren nicht. Enthalten sind nur Züge, die in Schwabmünchen halten, keine Durchfahrten und
        keine Güterzüge.
      </p>

      <h2>Solar</h2>
      <p>
        Alle gezeigten Module leuchten gleich stark: geschätzte Leistung der Stadt geteilt durch die installierte Leistung.
        Werte je Dach gibt es nicht. Einzeln gezeigt werden nur Anlagen, die das Marktstammdatenregister einzeln
        veröffentlicht; private Anlagen stecken nur im Gesamtwert. Das Register nennt je Anlage nur einen Punkt. Passen
        die Module einer großen Anlage nicht auf das Gebäude an diesem Punkt (Rest ab 20 kW), liegt der Rest auf den
        nächsten großen Dächern im Umkreis von 45 Metern, die keine andere Adresse tragen. Auf welchen Dächern die Module
        wirklich liegen, ist nicht bekannt: Lage und Zahl sind gezeichnet. Ein Klick auf ein solches Dach nennt Name,
        Leistung und Inbetriebnahme der Anlage, wie das Marktstammdatenregister sie führt.
      </p>

      <h2>Mein Haus</h2>
      <p>
        Wer eine Adresse als „Mein Haus“ merkt, kann auf dessen Dach selbst Module setzen: auf die sonnigste Dachseite, die
        zweitbeste oder beide, je Seite höchstens 28 Module. Sie sind nur gezeichnet, haben keine Leistung und zählen in
        keinem Wert mit. Auf Dächern, auf denen schon eine einzeln ausgewiesene Anlage liegt, geht das nicht. Bei Häusern
        ohne amtliches Modell ist das Dach geschätzt; dort lässt sich der First um 90 Grad drehen. Beides steht nur im
        lokalen Speicher des eigenen Browsers, niemand sonst sieht es.
      </p>

      <h2>Ladesäulen</h2>
      <p>
        Grün: mindestens ein Ladepunkt frei. Rot: alle Ladepunkte belegt, die ihren Status melden. Grau: kein Status oder
        außer Betrieb. Gezählt werden nur Ladepunkte mit bekanntem Status; wie viele keinen melden, steht dabei.
      </p>

      <h2>Die Überschrift</h2>
      <p>Die Regeln gelten in dieser Reihenfolge, die erste zutreffende gewinnt:</p>
      <ol className="list-decimal space-y-1 pl-6">
        <li>Der nächste Zug in höchstens 20 Minuten fällt aus.</li>
        <li>Ein Zug fährt gerade ein und ist mindestens 5 Minuten zu spät.</li>
        <li>Es schneit, oder es regnet stark (ab 2,5 mm in der Viertelstunde).</li>
        <li>Der geschätzte Solarstrom deckt rechnerisch den Verbrauch der Stadt.</li>
        <li>Alle Ladepunkte, die ihren Status melden, sind belegt.</li>
        <li>Sonst der nächste Zug, vormittags der nächste nach Augsburg.</li>
      </ol>
      <p>
        Eine Überschrift bleibt mindestens zwei Minuten stehen, außer ihre Grundlage stimmt nicht mehr. Sie nennt nie eine
        Ursache und nie eine Betreiberfirma.
      </p>

      <h2>Gerade passiert</h2>
      <p>
        Die Liste entsteht automatisch, jeder Fall einmal: Zug ab 5 Minuten Verspätung oder Ausfall, erster Solarstrom des
        Tages, Höchstwert des Tages am Abend, alle Ladepunkte belegt, Beginn und Ende von Schneefall, Sonnenauf- und
        -untergang. Sonnenauf- und -untergang sind berechnet.
      </p>

      <h2>Bedienung</h2>
      <p>
        Die Stadt lässt sich mit Maus, Finger und Tastatur bewegen. Mit der Tastatur, sobald die Stadt den Fokus hat:{' '}
        {KEY_HELP} Die Ortsschilder, die vier Werte und die Suche sind Knöpfe und Felder und mit der Tabulatortaste
        erreichbar. Alle Werte, die nächsten Züge und die Ladesäulen stehen zusätzlich als Text auf der Startseite.
      </p>

      <h2>Quellen und Lizenzen</h2>
      <ul className="list-disc space-y-1 pl-6">
        <li>Züge: Quelle: DB InfraGO AG, OpenBoards, gesammelt von Singoldtakt.</li>
        <li>Solarstrom und Anlagen: Marktstammdatenregister, geschätzt von Singoldstrom mit Wetterdaten von Open-Meteo.</li>
        <li>Ladesäulen: Ladesäulenregister, Status über Singoldstrom.</li>
        <li>
          Wetter: <a href="https://open-meteo.com">Open-Meteo</a>, CC BY 4.0. Modellwerte für die Stadtmitte, keine Messstation.
        </li>
        <li>
          Karte und Adressen: <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap-Mitwirkende</a>, ODbL. Die daraus
          erzeugten Kartendateien stehen ebenfalls unter der ODbL.
        </li>
        <li>
          Gebäude: Bayerische Vermessungsverwaltung – <a href="https://www.geodaten.bayern.de">www.geodaten.bayern.de</a>, CC BY
          4.0, bearbeitet.
        </li>
      </ul>
      <p>
        Der Pegel der Singold wird nicht gezeigt: Die zuständigen Stellen erlauben keinen automatischen Abruf. Der Fluss ist
        nur gezeichnet.
      </p>
    </ProsePage>
  );
}
