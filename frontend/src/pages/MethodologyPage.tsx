import { KEY_HELP } from '../engine/camera';
import { TOUR_SECONDS } from '../engine/tour';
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
            <td>Gebäudehöhen, Dachformen und die Bodenhöhe an jedem Gebäude (amtlich), Standort und Höhe der Bäume ab etwa 5,5 m (amtlich), Zugzeiten, Status der Ladesäulen, Niederschlag im Regenradar bis zum jüngsten Bild</td>
          </tr>
          <tr>
            <td className="font-bold">Geschätzt</td>
            <td>
              Solarleistung (aus den Anlagen im Marktstammdatenregister und dem Wetter), Wetter (Modellwerte, keine Messstation),
              Höhe und Dach der Häuser ohne amtliches Modell (aus OpenStreetMap), die Vorhersage des Regenradars (gerechnet), das
              Gelände zwischen den Gebäuden (berechnet, siehe unten), die Breite der Baumkronen (aus der Höhe)
            </td>
          </tr>
          <tr>
            <td className="font-bold">Gezeichnet</td>
            <td>
              Farben, Fenster, Lage und Zahl der Solarmodule (etwa ein Modul je 400 W einer Anlage, so viele auf die Dächer passen), Form
              und Farbe der Bäume, wenige Bäume im Wald ohne amtliche Messung, Fahrt der Züge außerhalb des Halts, Menschen, Autos, selbst gesetzte Module und ein selbst gedrehtes
              Dach auf „Mein Haus“, Zahl und Lage der Wolken, Regentropfen und Schneeflocken, Regenschleier am Stadtrand, Mast und
              Schild der Bushaltestellen
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        Autos und Menschen im Bild sind Dekoration. Ihre Menge ändert sich nie so, dass sie wie eine Messung wirkt: Wie viele
        Autos fahren und wie viele Menschen gehen, folgt je einer festen Kurve über den Tag (Abschnitte „Autos“ und
        „Menschen“), nicht einer Zählung.
      </p>
      <p>
        Die Schilder über Supermärkten, Schulen, Bädern und Sporthallen tragen die Namen aus OpenStreetMap, unverändert und
        als reiner Text. Ein Schild steht an der Stelle, an der der Ort dort eingetragen ist. Fehlt ein Ort, fehlt er in
        OpenStreetMap oder hat dort keinen Namen. Spielplätze stehen alle im Bild, soweit sie dort eingetragen und nicht
        als privat gekennzeichnet sind; hat einer keinen Namen, steht auf seinem Schild „Spielplatz“.
      </p>
      <p>
        Kein Schild verdeckt ein anderes, und keins liegt unter einer Tafel. Wofür gerade kein Platz ist, das blendet die
        Seite aus; beim Hineinzoomen kommt es wieder. Zuerst stehen „Mein Haus“, Weg und Züge, dann Bahnhof und Kirche,
        dann die übrigen Orte, zuletzt Haltestellen, Ladesäulen und Spielplätze. Haltestellen und Ladesäulen zeigen vorher
        noch ihr kleines Zeichen. Lange Namen sind am Schild gekürzt; der volle Name steht im Namen des Knopfs. Alle Orte
        bleiben über die Suche erreichbar.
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
            <td>45 Minuten; der Status schon nach 30 Minuten, gemessen am letzten Abruf von Singoldstrom</td>
            <td>alle Säulen grau; ohne aktuellen Status bleibt die Zahl der Ladepunkte stehen</td>
          </tr>
          <tr>
            <td>Wetter</td>
            <td>15 Minuten</td>
            <td>90 Minuten</td>
            <td>klarer Himmel nach Sonnenstand, Wert „keine aktuellen Daten“</td>
          </tr>
          <tr>
            <td>Regenradar</td>
            <td>5 Minuten</td>
            <td>20 Minuten</td>
            <td>Regen und Schneefall wieder nach dem Wettermodell, Radarkarte „Keine aktuellen Radardaten.“</td>
          </tr>
          <tr>
            <td>Wetterwarnungen</td>
            <td>5 Minuten</td>
            <td>15 Minuten</td>
            <td>„Wetterwarnungen gerade nicht abrufbar.“ mit Link zum Deutschen Wetterdienst, nie „keine Warnung“</td>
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
        Sonnenstand und Tageslicht sind aus Datum und Uhrzeit berechnet. Ob und wo es regnet oder schneit, sagt das
        Regenradar (nächster Abschnitt). Alles andere am Himmel folgt den Modellwerten von Open-Meteo für die Stadtmitte und
        ist damit geschätzt:
      </p>
      <ul>
        <li>
          Wolken: Bei voller Bedeckung stehen 96 Wolken über der Stadt, bei halber 48. Unter Wolken ist das Sonnenlicht
          schwächer. Wo die Wolken stehen, ist gezeichnet.
        </li>
        <li>
          Regen und Schneefall, wenn das Regenradar keine aktuellen Bilder liefert: nach Wetterlage und Niederschlag des
          Modells, über der ganzen Stadt gleich; mehr Niederschlag, mehr Tropfen oder Flocken.
        </li>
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

      <h2>Regenradar</h2>
      <p>
        Der Deutsche Wetterdienst misst mit seinen Radaren alle fünf Minuten, wo Niederschlag fällt, und rechnet daraus
        eine Vorhersage für die nächsten zwei Stunden. Die Seite holt davon den Ausschnitt um Schwabmünchen: 81 mal 81
        Zellen von knapp einem Kilometer Kantenlänge, also rund 76 Kilometer in jeder Richtung, von einer halben Stunde
        zurück bis zwei Stunden voraus. Die Bilder bis zum jüngsten Lauf sind gemessen, die danach gerechnet; die
        Radarkarte in der Ansicht „Himmel“ nennt sie „Vorhersage“.
      </p>
      <ul>
        <li>
          Solange das Radar aktuelle Bilder liefert, entscheidet es allein, ob und wie stark es in der Stadt fällt: für
          das Bild, den Wert „Himmel“, die Überschrift und die Liste „Gerade passiert“. Sonst gilt das Wettermodell.
        </li>
        <li>
          Für die Stadt zählt das Mittel der neun Zellen um die Stadtmitte. Niederschlag beginnt oder endet erst, wenn
          zwei Bilder nacheinander über oder unter 0,25 mm je Stunde liegen. Einen Beginn nennt die Seite nur, wenn er
          höchstens 60 Minuten entfernt ist, die Überschrift nur bei höchstens 30 Minuten. Zeiten sind auf fünf Minuten
          gerundet und heißen immer „etwa“.
        </li>
        <li>
          Das Radar unterscheidet Regen und Schnee nicht. Die Art kommt aus dem Wettermodell: Schnee, wenn es Schneefall
          meldet oder die Temperatur bei höchstens 0 °C liegt, sonst Regen. Ohne aktuelles Wetter heißt es „Niederschlag“,
          und im Bild fällt Regen.
        </li>
        <li>
          Im Bild fallen Tropfen und Flocken nur dort, wo die Zelle darüber etwas zeigt; über der Stadt liegen etwa vier
          mal fünf Zellen. Zwischen den Bildern und zwischen Nachbarzellen wird weich überblendet. Bis zwei Kilometer
          außerhalb der Stadt stehen Regenschleier, wo das Radar dort Niederschlag zeigt, weiter außen nichts. Wolken über
          nassen Zellen sind dunkler. Welches Bild gilt, entscheidet die Uhr, auch zwischen zwei Abrufen. Schleier, Tropfen
          und die Farbe der Wolken sind gezeichnet.
        </li>
        <li>
          Die Karte zeigt sieben Stufen ab 0,25, 1, 2,5, 5, 10, 25 und 50 mm je Stunde, von dunklem zu hellem Blau. Der
          Wert „Himmel“ nennt unter 2,5 mm je Stunde „leichten“, ab 10 mm je Stunde „starken“ Regen oder Schneefall.
          Norden ist oben; das Raster des Wetterdienstes ist dabei um weniger als ein Grad gedreht. Abgefragt
          wird ein Umkreis von 40 Kilometern um die Stadtmitte; das Raster dazu reicht bis zum nächsten Rand etwa 37
          Kilometer weit, in die Ecken weiter. Der Satz „Kein Niederschlag im Umkreis von 40 km.“ meint diesen Ausschnitt.
        </li>
      </ul>
      <p>
        Das Radar misst in der Höhe; nicht jeder Tropfen kommt unten an, und sehr schwacher Niederschlag unter 0,25 mm je
        Stunde bleibt unsichtbar. Die Vorhersage schreibt die Bewegung des Niederschlags fort; Schauer, die neu entstehen,
        kann sie verpassen.
      </p>

      <h2 id="warnungen">Amtliche Wetterwarnungen</h2>
      <p>
        Die Seite zeigt die amtlichen Wetterwarnungen des Deutschen Wetterdienstes für die Stadt Schwabmünchen (Warnzelle
        809772200). Unser Server fragt sie alle fünf Minuten beim Deutschen Wetterdienst ab; Ihr Browser spricht dafür nur
        mit uns.
      </p>
      <ul className="list-disc space-y-1 pl-6">
        <li>
          <strong>Was wir zeigen:</strong> Überschrift, Beschreibung und Hinweise im Wortlaut des Deutschen Wetterdienstes,
          auch seine Großbuchstaben. Dazu Herausgeber, von wann bis wann die Warnung gilt und den Stand unseres Abrufs.
          Wir kürzen und sortieren nur: Gilt mehr als eine Warnung, steht die mit der höchsten Stufe im Band, die übrigen
          in der Karte dahinter.
        </li>
        <li>
          <strong>Stufe:</strong> Die Warnungen tragen eine von vier Stufen (in den Daten Minor, Moderate, Severe,
          Extreme). Sie steht als Wort („Stufe 3 von 4“) und als Ziffer im Zeichen, nie nur als Farbe. Die Farben sind
          unsere eigenen, nicht die des Deutschen Wetterdienstes. Ab Stufe 3 von 4 steht die Warnung auch in der
          Überschrift und bleibt bei „Nur Stadt“ sichtbar.
        </li>
        <li>
          <strong>Was wir nicht zeigen:</strong> Testmeldungen und Übungen, zurückgezogene und abgelaufene Warnungen,
          Warnungen für andere Orte, Karten der Warngebiete, Hochwasser und Warnungen des Bevölkerungsschutzes (etwa über
          NINA). Ersetzt der Deutsche Wetterdienst eine Warnung durch eine neuere zum selben Ereignis, zeigen wir nur die
          neuere.
        </li>
        <li>
          <strong>Gültigkeit:</strong> Eine Warnung gilt ab ihrem genannten Beginn bis zu ihrem genannten Ende. Nach dem
          Ende verschwindet sie, auch wenn wir gerade keine neuen Daten bekommen. Beginnt sie erst, steht im Band „ab“ mit
          der Uhrzeit.
        </li>
        <li>
          <strong>Veraltet:</strong> Gelingt 15 Minuten lang kein Abruf, steht in der Ansicht „Himmel“ „Wetterwarnungen
          gerade nicht abrufbar.“ mit einem Link zu den Warnungen beim Deutschen Wetterdienst. „Keine amtliche
          Wetterwarnung“ steht dort nur nach einem frischen Abruf ohne Warnung. Eine Warnung aus dem letzten Abruf, die nach
          ihrer eigenen Zeit noch gilt, bleibt mit dem Hinweis „Gerade nicht abrufbar“ und dem letzten Stand stehen.
        </li>
        <li>
          <strong>In der Stadt ändert sich nichts:</strong> Das Band bewegt sich nicht, es blinkt nichts, und es gibt keinen
          Ton. Regen, Schnee und Wolken im Bild folgen weiter dem Regenradar und dem Wettermodell, nicht den Warnungen.
        </li>
      </ul>
      <p>
        SingoldLive ist kein Warndienst und meldet sich nicht von selbst. Für Warnungen aufs Telefon gibt es die Warn-App
        NINA und die App WarnWetter. Im Notfall gilt der Notruf 112.
      </p>

      <h2>Züge</h2>
      <p>
        Ein Zug erscheint 90 Sekunden vor seiner erwarteten Abfahrt, steht am Bahnsteig bis zur Abfahrtszeit und fährt dann
        aus dem Bild. Die Zeit am Bahnsteig stammt aus den Daten, die Fahrt davor und danach ist gezeichnet. Richtung Augsburg
        fahren die Züge auf dem östlichen Gleis 3, Richtung Süden auf dem westlichen Gleis 1; maßgeblich ist das Gleis aus den
        Daten. Ausgefallene Züge fahren nicht. Enthalten sind nur Züge, die in Schwabmünchen halten, keine Durchfahrten und
        keine Güterzüge.
      </p>

      <h2>Autos</h2>
      <p>
        Die Autos sind gezeichnet. Es gibt keine Verkehrszählung dahinter, und die Menge hängt an keinem Wert dieser Seite.
        Werktags fahren morgens gegen Viertel nach sieben und abends gegen Viertel nach fünf die meisten, nachts nur
        wenige. Am Wochenende gibt es keinen Berufsverkehr. Wie viele es zur Spitze sind, ist gesetzt: 14 je Kilometer
        Ortsstraße um den Blick, auf Hauptstraßen mehr, und je nach Bildqualität höchstens 50, 110 oder 160.
      </p>
      <p>
        Wo sie fahren und wie schnell, steht in OpenStreetMap. Sie fahren nur auf öffentlichen Straßen, nicht auf
        Zufahrten, Parkplätzen oder Feldwegen. Einbahnstraßen befahren sie nur in ihrer Richtung, und sie halten sich
        rechts. Ist eine Höchstgeschwindigkeit eingetragen, gilt sie, sonst 50 km/h. In Tempo-30-Zonen fahren sie also 30,
        und ein zeitweises Tempo 30 (etwa werktags von 7 bis 17 Uhr) gilt nur in dieser Zeit. In verkehrsberuhigten
        Bereichen („Spielstraßen“) fahren sie Schritttempo, hier 7 km/h, und nur selten hinein. Vor einer langsameren
        Straße bremsen sie ab und halten Abstand zum Vordermann. Vor einem Menschen in ihrem Fahrweg bremsen sie und halten,
        bis er vorbei ist. Ampeln, Vorfahrt und Parken sind nicht nachgebildet; steckt
        ein Auto fest, taucht es an anderer Stelle neu auf. Etwa jedes fünfte ist ein SUV, jedes zehnte ein Transporter,
        ebenfalls gesetzt.
      </p>

      <h2>Menschen</h2>
      <p>
        Die Menschen sind gezeichnet. Niemand wird gezählt oder geortet, und die Menge hängt an keinem Wert dieser Seite,
        auch nicht am Wetter oder an den Zügen. Werktags gehen am späten Nachmittag gegen halb fünf die meisten, nachts
        fast niemand; am Wochenende sind es am frühen Nachmittag die meisten. Wie viele es zur Spitze sind, ist gesetzt:
        10 je Kilometer Ortsstraße um den Blick, in der Fußgängerzone und auf Fußwegen mehr, auf Zufahrten und Feldwegen
        weniger, und je nach Bildqualität höchstens 40, 90 oder 140. Zu sehen sind sie nur aus der Nähe.
      </p>
      <p>
        Wo sie gehen, steht in OpenStreetMap: auf Wegen, die zu Fuß erlaubt sind, nie auf privaten. An Straßen gehen sie
        am Rand, mit 4,8 km/h und jeder etwas anders, auf Treppen halb so schnell. Durch Unterführungen gehen sie nicht.
        Sie weichen niemandem aus und warten weder an Ampeln noch am Bahnübergang. Nur vor einem Auto, in das sie sonst
        liefen, bleiben sie kurz stehen; auf Züge achten sie nicht. Auch das Stehen am Bahnsteig oder an
        einer Haltestelle ist nicht nachgebildet. Die Figuren sind so groß wie ein Mensch, aber etwas breiter, damit man
        sie erkennt. Farben von Kleidung und Kopf sind gesetzt.
      </p>
      <p>
        Bei Dunkelheit fahren sie mit Licht. Wer im Betriebssystem weniger Bewegung eingestellt hat, sieht sie stehen.
        Von weit oben sind sie nicht zu sehen.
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

      <h2>Gelände</h2>
      <p>
        Die Stadt steht auf ihrem Gelände, im Maßstab 1:1 und ohne Überhöhung. Von der Singold nach Osten steigt der Boden um
        rund zehn Meter. Die Höhen stammen aus dem Digitalen Geländemodell (DGM1) der Bayerischen Vermessungsverwaltung
        (CC BY 4.0, bearbeitet): gemessen im Meterraster, hier als Mittel über fünf mal fünf Meter auf ein Raster von zehn
        Metern gebracht und leicht geglättet. Am Rand der Stadt, wo keine Kachel des Modells vorliegt, ist der Boden aus den
        amtlichen Bodenhöhen der Gebäude berechnet und ungenau. Jedes amtliche Gebäude steht auf seiner eigenen Bodenhöhe
        aus den 3D-Gebäudemodellen.
      </p>
      <p>
        Zwei Dinge sind zusätzlich gerechnet, nicht gemessen: Die Gleise liegen auf einer geglätteten Höhe, die höchstens 1 %
        steigt, und das Gelände daneben schließt daran an. Wo eine Straße unter einer Bahnbrücke durchführt, ist der Boden
        so weit abgesenkt, dass die eingetragene Durchfahrtshöhe frei bleibt (sonst 4,5 Meter), mit Rampen von höchstens
        7 %; die Brücke darüber ist gezeichnet. Bäche und die Singold fließen nie bergauf und liegen quer
        waagerecht. Wo der Boden auf zehn Zentimeter eben ist, ist er zu größeren Flächen zusammengefasst; dort weicht er
        höchstens 20 Zentimeter vom Raster ab. Züge, Bahnsteige, Ladesäulen, Schilder, „Mein Haus“ und Wege stehen auf
        diesem Boden.
      </p>

      <h2 id="baeume">Bäume</h2>
      <p>
        Standort und Höhe der Bäume stammen aus den Einzelbäumen der Bayerischen Vermessungsverwaltung (CC BY 4.0,
        bearbeitet), auch im Wald. Jeder Baum ist so hoch gezeichnet, wie er gemessen ist: Stamm und Krone ergeben zusammen
        die gemessene Höhe, der Fuß steht auf dem Gelände. Die Breite der Krone ist geschätzt, als Radius 0,2 mal die Höhe
        plus 0,8 Meter, höchstens 6 Meter. Steht ein Haus näher, ist die Krone schmaler, damit sie das Haus nicht
        durchdringt. Liegt der Punkt eines Baums mitten in einem Gebäude, fehlt der Baum. Form (rund, schlank oder breit)
        und Farbe sind gezeichnet und sagen nichts über die Baumart; Laub- und Nadelbäume unterscheiden die Daten nicht.
      </p>
      <p>
        Das Amt erkennt Bäume erst ab etwa 5,5 Metern Höhe, kleinere fehlen. Neu gepflanzte und gefällte Bäume können
        abweichen, bis das Amt seine Daten erneuert. Einen einzelnen Baum aus OpenStreetMap zeigt die Seite nur, wo das Amt
        im Umkreis von fünf Metern keinen kennt; er hat eine feste Größe. In den wenigen Wald- und Gebüschflächen ohne
        einen einzigen amtlichen Baum sind Bäume gezeichnet. In Gärten und an Straßen ist nichts dazuerfunden.
      </p>

      <h2 id="sonne">Wann habe ich Sonne?</h2>
      <p>
        Für eine Stelle, die Sie in der Stadt antippen (Boden, Wand oder Dach), rechnet Ihr Browser, wann dort an einem Tag
        die Sonne hinkommt. Der Tag zerfällt in Abschnitte von fünf Minuten. Aus der Mitte jedes Abschnitts geht ein Strahl
        von der Stelle zur Sonne: am Boden einen Meter darüber, an Wand und Dach 0,3 Meter davor. Der Sonnenstand ist
        derselbe, nach dem die Stadt beleuchtet ist, Uhrzeiten gelten in Sommer- und Winterzeit. Im Weg stehen können die
        Gebäude mit ihren Dachformen, das Gelände und die Bäume mit gemessener Höhe, bis 800 Meter weit; das Gelände zählt
        bis an den Rand der Stadt.
      </p>
      <p>
        Das Ergebnis kennt drei Zustände: Sonne, hinter Bäumen, Schatten. „Hinter Bäumen“ steht für sich, weil die Breite
        der Kronen geschätzt ist und die Daten nicht sagen, ob ein Baum im Winter Laub trägt. Alles gilt bei freiem Himmel;
        Wolken zählen nicht. Die Zeiten sind auf einige Minuten genau, soweit die Daten stimmen: Balkone, Dachüberstände,
        Zäune, Hecken, Markisen und Bäume unter etwa 5,5 Metern kennt die Seite nicht, ebenso wenig Neubauten und gefällte
        Bäume, bis die Ämter ihre Daten erneuern. Bei Häusern ohne amtliches Modell ist das Dach geschätzt. Am Rand der
        gebauten Stadt sagt die Karte, dass sie nicht weiß, was dahinter steht. Ein Gutachten ist das nicht, und über den
        Ertrag einer Solaranlage sagt es nichts.
      </p>
      <p>
        Der Regler in der Karte stellt Licht und Schatten der Stadt auf die gewählte Uhrzeit, deutlich als Vorschau
        gekennzeichnet und ebenfalls bei freiem Himmel. Züge, Werte und Wetter bleiben dabei live. Nach dem Schließen der
        Karte gilt wieder jetzt. Die Stelle bleibt in Ihrem Browser: Sie wird nicht übertragen und nicht gespeichert.
      </p>

      <h2>Wege zu Fuß und mit dem Rad</h2>
      <p>
        Wege rechnet Ihr Browser selbst auf dem Wegenetz aus OpenStreetMap; Adressen und Routen verlassen das Gerät nicht.
        Das Tempo ist angenommen, nicht gemessen: 4,8 km/h zu Fuß, 15 km/h mit dem Rad, auf Treppen halb so schnell, am
        Bahnübergang 30 Sekunden mehr (die Schranke kann zu sein, eine Prognose gibt es nicht). Beleuchtete und befestigte
        Wege nimmt die Rechnung etwas lieber, aber nie mit mehr als 15 % Umweg. Private Zufahrten gehören nur an den
        Anfang oder das Ende eines Wegs, Treppen nie zu einem Weg mit dem Rad, Einbahnstraßen fürs Rad nur in ihrer
        Richtung. Wege mit dem Auto gibt es nicht: Verkehr, Baustellen und Abbiegeverbote sind nicht verlässlich bekannt.
        Die Karte kann veraltet sein und endet am Stadtrand; Wege nach draußen kennt sie nicht.
      </p>
      <p>
        „Zum Bahnhof“ führt auf den Bahnsteig: Gleis 3 Richtung Augsburg, Gleis 1 Richtung Süden. Die Zeit zum Losgehen
        rechnet mit der planmäßigen Abfahrt und 3 Minuten Puffer; eine gemeldete Verspätung steht nur daneben, weil sie
        schrumpfen kann. Ausgefallene Züge zählen nicht. Sind die Zugdaten veraltet, stehen nur Weg und Dauer da.
      </p>

      <h2>Ladesäulen</h2>
      <p>
        Die Summen zählt Singoldstrom, die Seite liest sie nur: „12 von 47 frei“ heißt, von allen 47 Ladepunkten melden
        12 gerade frei. Je Standort zählt dabei die größere Zahl aus Ladesäulenregister und Live-Quelle. Die übrigen
        Ladepunkte sind belegt, außer Betrieb oder ohne Status; die Ansicht „Ladesäulen“ trennt dabei „Status veraltet“
        (es gibt einen Eintrag der Live-Quelle, aber keinen aktuellen oder keinen gemeldeten Status) von „kein Status
        verfügbar“ (keine Quelle meldet für diesen Ladepunkt einen Status). Sagt kein Ladepunkt frei oder belegt, steht
        nur die Zahl der Ladepunkte da. Singoldstrom nennt, wann es den Status zuletzt geholt hat. Ist das länger als 30
        Minuten her oder fehlt die Angabe, zeigt die Seite keine dieser Zahlen, sondern nur die Zahl der Ladepunkte mit
        dem Hinweis „Status gerade nicht abrufbar“, und alle Säulen sind grau.
      </p>
      <p>
        Grün: mindestens ein Ladepunkt frei. Rot: alle Ladepunkte belegt, die ihren Status melden. Grau: kein Status oder
        außer Betrieb. Je Standort zählen nur Ladepunkte mit Status. In der
        Stadt trägt jede Säule aus der Nähe das Wort dazu, aus der Ferne ein Zeichen: Kreis frei, Quadrat belegt, Ring
        kein Status. Ein Klick auf Säule oder Zeichen nennt den Standort, seine Ladepunkte und dazu Leistung und Stecker, wie das
        Ladesäulenregister sie führt.
      </p>
      <p>
        Ein Klick auf den Wert „Ladesäulen“ zeigt alle Standorte in der Stadt auf einmal, dazu eine Liste: zuerst freie,
        dann belegte, dann die ohne Status. Stehen mehrere Einträge am selben Ort, tragen sie ein gemeinsames Schild;
        nahe Orte fallen zu einer Gruppe zusammen, die ihre freien Ladepunkte nennt. Standorte, die außerhalb der
        gebauten Stadt liegen, stehen nur in der Liste unter „Außerhalb der Karte“. Nennt die Quelle eine Lage nur auf
        drei Nachkommastellen, also auf rund 100 Meter, steht dabei „Lage ungefähr“.
      </p>

      <h2 id="daecher">Dächer</h2>
      <p>
        Ein Klick auf den Wert „Dächer“ zeigt alle Dachanlagen, die Singoldstrom einzeln ausweist. Nur in dieser Ansicht
        trägt jedes Dach ein Schild mit der installierten Leistung in Kilowatt, also nicht mit der aktuellen; mehrere
        Anlagen auf einem Gebäude sind zusammengezählt, nahe Dächer fallen zu einer Gruppe zusammen. Namen von Anlagen
        stehen nicht auf den Schildern. Private Dächer zeigen wir nicht einzeln. Sie stecken nur im Gesamtwert.
      </p>

      <h2 id="haltestellen">Bushaltestellen</h2>
      <p>
        Lage und Name jeder Haltestelle stammen aus OpenStreetMap, die Linien aus dem Fahrplan des Augsburger Verkehrs- und
        Tarifverbunds (AVV). Kennt OpenStreetMap eine Haltestelle nicht, an der laut Fahrplan eine Linie fährt, steht ihr
        Schild an der Lage laut Fahrplan, und die Karte nennt das. Die beiden Quellen bleiben in getrennten Dateien und werden erst im Browser über die
        Haltestellennummer verbunden. Die Linien aus OpenStreetMap sind veraltet und werden nicht gezeigt. Ein Schild steht je
        Haltestelle, nicht je Straßenseite, am Mittel der Steige. Wartehäuschen, Bank und Barrierefreiheit stehen auf der Karte
        nur, wenn sie in OpenStreetMap eingetragen sind; die Barrierefreiheit nur, wenn alle Steige dasselbe sagen.
      </p>
      <p>
        Je Linie nennt die Karte bis zu zwei Ziele, das häufigste zuerst, und ob sie nur an Schultagen fährt. Fahrten, bei
        denen man an der Haltestelle nur aussteigen darf, zählen nicht. Alles gilt laut Fahrplan, ohne Verspätungen und
        Ausfälle; Abfahrtszeiten und fahrende Busse zeigt die Seite nicht. Die Gültigkeit des Fahrplans steht auf der Karte.
        Ist er abgelaufen, steht dort „Fahrplan abgelaufen“ statt der Linien. Fehlt der Fahrplan, stehen die Haltestellen ohne
        Linien da. Haltestellen, an denen laut Fahrplan keine Linie fährt, bekommen kein Schild.
      </p>
      <p>
        Der Rufbus AktiVVo hält an jeder Haltestelle mit Schild, aber nur nach Buchung und nur, wenn zur gewünschten Zeit kein
        passender Linienbus fährt. Bedienzeit, Telefonnummer und Buchung stehen auf der Karte, wie sie der AVV nennt; das
        Prüfdatum steht dabei. Feiertage kennt die Seite nicht: An Werktagen steht die Zeit für Feiertage deshalb mit da.
        Lücke: Die eigenen Haltepunkte des AktiVVo (seit Dezember 2026 zum Beispiel „Lechfelder Straße West“) stehen weder in
        OpenStreetMap noch im Fahrplan und fehlen deshalb in der Stadt.
      </p>

      <h2 id="orte">Orte und Öffnungszeiten</h2>
      <p>
        Läden, Lokale, Praxen und Orte des Alltags im Filter „Orte“ stammen aus OpenStreetMap, Stand des Kartenauszugs vom
        22.12.2026. Name, Lage, Adresse, Öffnungszeiten, Telefon und Website stehen so da, wie Freiwillige sie dort
        eingetragen haben; das Prüfdatum steht auf der Karte des Orts, wenn es eingetragen ist. Ohne Filter steht keines
        dieser Schilder in der Stadt, und die Seite lädt die Daten erst, wenn jemand den Filter oder die Suche öffnet.
        Büros, Kanzleien, Handwerk, Autohäuser und Bestattung kommen nicht auf die Karte. Ein Supermarkt, der schon ein
        Ortsschild hat, trägt mit Filter nur das Schild des Filters.
      </p>
      <p>
        Ob ein Ort offen hat, rechnet der Browser aus den Öffnungszeiten, immer in der Zeit von Schwabmünchen und jede
        Minute neu: offen (mit „bis 18:00“), schließt bald (in den letzten 30 Minuten), zu (mit der nächsten Öffnung) oder
        unbekannt. An gesetzlichen Feiertagen in Bayern (berechnet, mit Mariä Himmelfahrt) gilt eine Öffnungszeit nur, wenn
        sie eine eigene Regel für Feiertage hat; sonst steht da „Heute ist Feiertag, bitte nachfragen“. Am 24. und 31.
        Dezember steht ab 12 Uhr „kann heute früher schließen“. Ein offenes Ende („ab 18 Uhr“) bekommt kein erfundenes Ende.
        Was der Browser nicht versteht, etwa „nach Vereinbarung“, gilt als unbekannt, und der eingetragene Text steht auf
        der Karte. Lieber unbekannt als falsch offen. „Nur offene“ zeigt nur Orte, die laut diesen Regeln gerade offen
        sind, dazu Briefkästen, Glascontainer und ähnliche Orte, für die keine Öffnungszeiten eingetragen sind.
      </p>
      <p>
        Alles ohne Gewähr. Stimmt eine Zeit nicht, führt der Link auf der Karte des Orts zu OpenStreetMap, wo jeder einen
        Hinweis an der Stelle hinterlassen kann; die Seite schickt selbst nichts dorthin. Welche Apotheke Notdienst hat,
        weiß die Seite nicht. Defibrillatoren erscheinen erst, wenn sie vor Ort bestätigt sind; bis dahin steht keiner auf
        der Karte, in der Liste oder in der Suche. Im Notfall zuerst 112 anrufen.
      </p>

      <h2>Die Überschrift</h2>
      <p>Die Regeln gelten in dieser Reihenfolge, die erste zutreffende gewinnt:</p>
      <ol className="list-decimal space-y-1 pl-6">
        <li>
          Für Schwabmünchen gilt eine amtliche Wetterwarnung ab Stufe 3 von 4, oder sie ist angekündigt. Dann steht ihre
          Überschrift im Wortlaut des Deutschen Wetterdienstes da, mit dem Ende oder dem Beginn.
        </li>
        <li>Der nächste Zug in höchstens 20 Minuten fällt aus.</li>
        <li>Ein Zug fährt gerade ein und ist mindestens 5 Minuten zu spät.</li>
        <li>Es schneit, oder es regnet stark (ab 10 mm je Stunde laut Regenradar, ohne Radar ab 2,5 mm in der Viertelstunde).</li>
        <li>Laut Regenradar beginnt in höchstens 30 Minuten Regen oder Schnee.</li>
        <li>Der geschätzte Solarstrom deckt rechnerisch den Verbrauch der Stadt.</li>
        <li>Alle Ladepunkte, die einen aktuellen Status melden, sind belegt.</li>
        <li>Sonst der nächste Zug, vormittags der nächste nach Augsburg.</li>
      </ol>
      <p>
        Eine Überschrift bleibt mindestens zwei Minuten stehen, außer ihre Grundlage stimmt nicht mehr. Sie nennt nie eine
        Ursache und nie eine Betreiberfirma.
      </p>

      <h2>Gerade passiert</h2>
      <p>
        Ein Tipp auf die Überschrift der Startseite öffnet die Liste. Sie entsteht automatisch, jeder Fall einmal: Zug ab 5 Minuten Verspätung oder Ausfall, erster Solarstrom des
        Tages, Höchstwert des Tages am Abend, alle Ladepunkte belegt, Beginn und Ende von Schneefall, Beginn und Ende
        einer amtlichen Wetterwarnung, Sonnenauf- und -untergang. Sonnenauf- und -untergang sind berechnet.
      </p>

      <h2>Bedienung</h2>
      <p>
        Die Stadt lässt sich mit Maus, Finger und Tastatur bewegen. Ziehen verschiebt sie wie eine Karte. Drehen und neigen:
        mit der rechten Maustaste ziehen, mit Umschalt und Ziehen oder mit zwei Fingern. Mausrad oder zwei Finger zoomen.
        Mit der Tastatur, sobald die Stadt den Fokus hat:{' '}
        {KEY_HELP} Die Ortsschilder, die vier Werte und die Suche sind Knöpfe und Felder und mit der Tabulatortaste
        erreichbar. Alle Werte, die nächsten Züge und die Ladesäulen stehen zusätzlich als Text auf der Startseite.
      </p>

      <h2 id="kiosk">Kioskmodus</h2>
      <p>
        Unter <code>/kiosk</code> läuft die Seite für Bildschirme, die niemand bedient: ohne Knöpfe, Suche und Menü. Der
        Rundflug ist gezeichnet und folgt keinem Messwert: Die Kamera dreht sich in {Math.floor(TOUR_SECONDS / 60)} Minuten
        und {TOUR_SECONDS % 60} Sekunden einmal um die Stadt und kommt dabei zweimal näher, erst zum Bahnhof, dann zur
        Stadtmitte. Überschrift, Uhrzeit und die vier Werte sind dieselben wie auf der Startseite und gelten nach denselben
        Regeln als veraltet. Einmal in der Nacht lädt die Seite neu.
      </p>

      <h2>Quellen und Lizenzen</h2>
      <p>
        Alle Quellen mit Lizenz und dem, was „bearbeitet“ jeweils heißt, stehen auf einer Seite:{' '}
        <a href="/ueber#quellen">Quellen unter „Über das Projekt“</a>.
      </p>
      <p>
        Der Pegel der Singold wird nicht gezeigt: Die zuständigen Stellen erlauben keinen automatischen Abruf. Der Fluss ist
        nur gezeichnet.
      </p>
    </ProsePage>
  );
}
