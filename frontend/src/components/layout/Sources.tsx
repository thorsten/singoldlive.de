import { ExternalLink } from '../ExternalLink';

const CC_BY = 'https://creativecommons.org/licenses/by/4.0/deed.de';
const ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/';

/**
 * Alle Quellen samt Lizenz und dem, was „bearbeitet“ heißt: die eine vollständige Liste der Seite (CLAUDE.md). Sie
 * steht auf /ueber#quellen; das Menü und /methodik verlinken dorthin. Kommt eine Quelle dazu oder ändert eine den
 * Wortlaut oder die Lizenz, dann hier (docs/CITY-DATA.md).
 */
export function Sources() {
  return (
    <ul className="list-disc space-y-1 pl-6">
      <li>Züge: Quelle: DB InfraGO AG, OpenBoards, gesammelt von Singoldtakt.</li>
      <li>Solarstrom und Anlagen: Marktstammdatenregister, geschätzt von Singoldstrom mit Wetterdaten von Open-Meteo.</li>
      <li>Ladesäulen: Ladesäulenregister, Status über Singoldstrom.</li>
      <li>
        Buslinien: Augsburger Verkehrs- und Tarifverbund GmbH (AVV), <ExternalLink href={CC_BY}>CC BY 4.0</ExternalLink>, bearbeitet. Bearbeitet heißt:
        Linien je Haltestelle zusammengefasst und Abkürzungen in Zielen ausgeschrieben. Lage der Haltestellen: OpenStreetMap.
      </li>
      <li>
        Wetter: <ExternalLink href="https://open-meteo.com">Open-Meteo</ExternalLink>, CC BY 4.0. Modellwerte für die Stadtmitte, keine Messstation.
      </li>
      <li>
        Radardaten: <ExternalLink href="https://www.dwd.de">Deutscher Wetterdienst</ExternalLink>, bearbeitet, <ExternalLink href={CC_BY}>CC BY 4.0</ExternalLink>, über{' '}
        <ExternalLink href="https://brightsky.dev">Bright Sky</ExternalLink>. Bearbeitet heißt: auf den Ausschnitt um Schwabmünchen gekürzt und in
        sieben Stufen eingeteilt.
      </li>
      <li>
        Wetterwarnungen: <ExternalLink href="https://www.dwd.de/warnungen">Deutscher Wetterdienst</ExternalLink>, <ExternalLink href={CC_BY}>CC BY 4.0</ExternalLink>. Texte
        im Wortlaut; wir zeigen nur die Warnungen für Schwabmünchen und sortieren sie nach Stufe.
      </li>
      <li>
        Karte: <ExternalLink href="https://www.openstreetmap.org/copyright">© OpenStreetMap-Mitwirkende</ExternalLink>,{' '}
        <ExternalLink href={ODBL}>Open Database License (ODbL 1.0)</ExternalLink>. Die daraus erzeugten Kartendateien stehen ebenfalls unter der ODbL.
      </li>
      <li>
        Gebäude, Adressen und Bodenhöhen: Bayerische Vermessungsverwaltung –{' '}
        <ExternalLink href="https://www.geodaten.bayern.de">www.geodaten.bayern.de</ExternalLink>, <ExternalLink href={CC_BY}>CC BY 4.0</ExternalLink>, bearbeitet (das Gelände
        zwischen den Häusern ist daraus berechnet). Adressen, die nur OpenStreetMap kennt, nennt die Hauskarte mit dieser Quelle.
      </li>
      <li>
        Bäume: Bayerische Vermessungsverwaltung – <ExternalLink href="https://www.geodaten.bayern.de">www.geodaten.bayern.de</ExternalLink>,{' '}
        <ExternalLink href={CC_BY}>CC BY 4.0</ExternalLink>, bearbeitet. Bearbeitet heißt: Standort und Höhe übernommen, Bäume mitten in einem
        Gebäude weggelassen, die Krone aus der Höhe geschätzt.
      </li>
    </ul>
  );
}
