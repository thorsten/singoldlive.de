/**
 * Annahmen der Routenplanung. Tempo und Zuschläge sind angenommen, nicht gemessen (steht so auf /methodik).
 */
export const ROUTE_CONFIG = {
  /** km/h */
  walkKmh: 4.8,
  bikeKmh: 15,
  /** Treppen: so viel langsamer als auf ebenem Weg (Faktor auf die Zeit) */
  stepsFactor: 2,
  /** Sekunden Zuschlag am Bahnübergang (Schranke möglich, keine Prognose) */
  levelCrossingSeconds: 30,
  /** Leichte Vorliebe: Aufschlag auf die Zeit, wenn ein Weg nicht als beleuchtet bzw. befestigt eingetragen ist */
  unknownLight: 0.04,
  unlit: 0.12,
  unknownSurface: 0.03,
  unpaved: { foot: 0.08, bike: 0.2 },
  /** Der bevorzugte Weg darf höchstens so viel länger sein als der kürzeste, sonst gilt der kürzeste */
  maxDetour: 0.15,
  /** Weiter als so viele Meter vom nächsten Weg: Der Punkt liegt außerhalb des Netzes (der Auszug endet am Stadtrand) */
  maxSnap: 150,
  /** Puffer am Bahnsteig in Sekunden */
  stationBuffer: 180,
} as const;

export type Mode = 'foot' | 'bike';
