/**
 * Standbild beim Start (Auftrag „Die Stadt ist sofort da“, docs/DECISIONS.md): Bis die Kacheln im Bild gezeichnet sind,
 * liegt über der Stadt das Standbild des Startblicks, dann blendet es weich aus. Hier nur das Rechnen: welches Bild in
 * welcher Größe genau über dem Startblick der Engine liegt, wie es bei Nacht und Schnee getönt wird und wann es geht.
 */
import { fitDistance, startView } from './camera';
import { daylight, type SkyState } from './sky';

/**
 * Die Standbilder aus scripts/still.mjs: Startblick am Desktop (ganze Stadt) und am Telefon hochkant (Bahnhof), jeweils
 * mit dem Abstand der Kamera, bei dem sie gezeichnet sind (Faktor aus fitDistance).
 */
export const STILLS = {
  wide: { src: '/city/still.webp', width: 1600, height: 680 },
  tall: { src: '/city/still-phone.webp', width: 720, height: 1096 },
} as const;

export interface StillFit {
  src: string;
  /** Größe des Bilds in CSS-Pixeln; es liegt mit seiner Mitte auf der Mitte der Bühne */
  width: number;
  height: number;
  /** false: Das Bild deckt die Bühne nur vergrößert, der Ausschnitt weicht leicht vom Startblick ab */
  exact: boolean;
}

/**
 * Welches Standbild wie groß über der Bühne liegt, damit es den Startblick der Engine trifft. Die Kamera hat einen
 * festen Öffnungswinkel in der Höhe: Ein Bild, das mit demselben Abstand gezeichnet ist, passt, wenn es so hoch ist wie
 * die Bühne; breiter oder schmaler schneidet nur die Seiten ab. In schmalen Fenstern rückt die Kamera weiter weg
 * (fitDistance), das Bild wird entsprechend kleiner. Deckt es die Bühne dann nicht mehr, wird es bis zum Rand
 * vergrößert (exact: false): lieber ein leicht anderer Ausschnitt als ein leerer Streifen.
 */
export function stillFit(width: number, height: number): StillFit {
  const stage = { width: Math.max(1, width), height: Math.max(1, height) };
  const aspect = stage.width / stage.height;
  const still = aspect < 0.8 ? STILLS.tall : STILLS.wide;
  const stillAspect = still.width / still.height;
  const distance = (a: number) => fitDistance(startView(a), a).distance;
  // Abstand, mit dem das Bild gezeichnet ist, gegen den Abstand der Engine in dieser Bühne
  const scale = distance(stillAspect) / distance(aspect);
  const fitted = { width: stage.height * scale * stillAspect, height: stage.height * scale };
  const cover = Math.max(1, stage.width / fitted.width, stage.height / fitted.height);
  return { src: still.src, width: fitted.width * cover, height: fitted.height * cover, exact: cover < 1.01 };
}

/** Licht des Standbilds: Sommervormittag ohne Wolken, Sonne 3,0 und Himmel 1,5 wie in der Engine (updateSun) */
const STILL_LIGHT = 4.5;

/**
 * Tönung des Standbilds als CSS-Filter. Es zeigt einen Sommervormittag; bei Nacht, tiefer Sonne unter Wolken oder
 * Schnee wäre der Wechsel zur Stadt sonst grell. Die Helligkeit folgt dem Licht, mit dem die Engine die Stadt zeichnet
 * (Sonne nach Höhe und Wolken, dazu das Himmelslicht); dunkel heißt auch blasser, mit Schneedecke fast ohne Farbe.
 * Tagsüber ohne Schnee: kein Filter.
 */
export function stillTone(sunElevation: number, sky: Pick<SkyState, 'clouds' | 'snowCover'>): string {
  const up = Math.max(0, Math.sin((sunElevation * Math.PI) / 180));
  const light = ((0.4 + 2.6 * Math.min(1, up * 3)) * daylight(sky.clouds) + 0.5 + Math.min(1, up * 4)) / STILL_LIGHT;
  // Das Auge und die Tonwertkurve der Engine stauchen: Ein Fünftel des Lichts sieht nach zwei Fünfteln der Helligkeit aus
  const dim = Math.min(1, light ** 0.57);
  // Schnee wirft das Licht zurück: Die verschneite Stadt ist heller als die grüne, auch in der Dämmerung
  const brightness = Math.min(1.08, (sky.snowCover ? 1.3 : 1) * dim);
  const saturation = (sky.snowCover ? 0.2 : 1) * Math.min(1, 0.17 + 0.83 * dim);
  return brightness > 0.97 && saturation > 0.97 ? 'none' : `brightness(${brightness.toFixed(2)}) saturate(${saturation.toFixed(2)})`;
}

/** Länger bleibt das Standbild nicht stehen, gerechnet ab dem Aufruf der Seite (Millisekunden) */
export const COVER_MAX_MS = 4000;
/** Dauer des Überblendens; mit prefers-reduced-motion verschwindet das Bild ohne Übergang */
export const COVER_FADE_MS = 600;

/**
 * Darf das Standbild gehen? Ja, sobald alle Kacheln im Bild gezeichnet sind oder der Blick sich bewegt (das Bild
 * passte dann nicht mehr). Nach vier Sekunden auch vorher, aber nie über leerer Fläche: Dann muss mindestens die
 * Hälfte der Kacheln im Bild da sein; geladen wird der Vordergrund zuerst, das sind die größten.
 */
export function coverDone(elapsedMs: number, state: { ready: boolean; moved: boolean; have: number; total: number }): boolean {
  if (state.ready || state.moved) {
    return true;
  }
  return elapsedMs >= COVER_MAX_MS && state.total > 0 && state.have * 2 >= state.total;
}
