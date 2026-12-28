import { fitDistance, PLACES, startView, type View } from './camera';

/**
 * Rundflug des Kioskmodus (/kiosk, docs/PLAN.md Phase 9) ohne WebGL: Die Kamera dreht sich in einer Schleife einmal um
 * die Stadt, gleichmäßig und ohne anzuhalten. Dabei kommt sie zweimal näher: in der ersten Hälfte zum Bahnhof, in der
 * zweiten zur Stadtmitte. Nur gezeichnet, kein Messwert (/methodik).
 *
 * Sekunden je Abschnitt: town ganze Stadt, blend hin oder zurück, near aus der Nähe; lead: so lange holt die Kamera
 * beim Start vom Blick ein, den sie gerade hat (tourFrom).
 */
export const TOUR = { town: 70, blend: 20, near: 30, lead: 8 } as const;

const HALF = TOUR.town + 2 * TOUR.blend + TOUR.near;
/** Dauer einer Schleife: zwei Hälften, je eine Stelle aus der Nähe */
export const TOUR_SECONDS = 2 * HALF;

/** Seitenverhältnis, ab dem startView() die ganze Stadt zeigt; hochkant zeigt die Startseite sonst den Bahnhof */
const WIDE = 1;

/** Die Stellen aus der Nähe; die Stadtmitte liegt bei St. Michael (landmarks.ts) */
const NEAR: readonly View[] = [PLACES.station, { x: -326, y: 10, z: -13, distance: 320, azimuth: 0, elevation: 28 }];

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Abstand im Verhältnis statt in Metern: Das Näherkommen wirkt gleichmäßig */
const zoom = (a: number, b: number, t: number) => (t <= 0 ? a : t >= 1 ? b : a * (b / a) ** t);

/** Wie nah die Kamera der Stelle ist: 0 ganze Stadt, 1 ganz dort */
function nearness(seconds: number): number {
  if (seconds < TOUR.town) {
    return 0;
  }
  if (seconds < TOUR.town + TOUR.blend) {
    return smooth((seconds - TOUR.town) / TOUR.blend);
  }
  if (seconds < TOUR.town + TOUR.blend + TOUR.near) {
    return 1;
  }
  return 1 - smooth((seconds - TOUR.town - TOUR.blend - TOUR.near) / TOUR.blend);
}

/** Blick des Rundflugs zum Zeitpunkt seconds; y über dem Boden am Ziel wie bei den festen Blicken (camera.ts) */
export function tourView(seconds: number, aspect: number): View {
  const t = ((seconds % TOUR_SECONDS) + TOUR_SECONDS) % TOUR_SECONDS;
  const town = fitDistance(startView(WIDE), aspect);
  const place = fitDistance(NEAR[t < HALF ? 0 : 1] ?? town, aspect);
  const w = nearness(t % HALF);
  return {
    x: lerp(town.x, place.x, w),
    y: lerp(town.y, place.y, w),
    z: lerp(town.z, place.z, w),
    distance: zoom(town.distance, place.distance, w),
    azimuth: town.azimuth + (360 * t) / TOUR_SECONDS,
    elevation: lerp(town.elevation, place.elevation, w),
  };
}

/**
 * Rundflug in der Szene, seconds nach seinem Start: In den ersten TOUR.lead Sekunden gleitet die Kamera vom Blick from
 * (Höhe der Szene) in den Rundflug, auf dem kürzeren Weg um die Stadt; danach folgt sie ihm. height: Boden am Ziel
 * (groundModel.ts).
 */
export function tourFrom(from: View, seconds: number, aspect: number, height: (x: number, z: number) => number = () => 0): View {
  const relative = tourView(seconds, aspect);
  const goal = { ...relative, y: relative.y + height(relative.x, relative.z) };
  if (seconds >= TOUR.lead) {
    return goal;
  }
  const e = smooth(Math.max(0, seconds / TOUR.lead));
  const turn = ((((goal.azimuth - from.azimuth + 180) % 360) + 360) % 360) - 180;
  return {
    x: lerp(from.x, goal.x, e),
    y: lerp(from.y, goal.y, e),
    z: lerp(from.z, goal.z, e),
    distance: zoom(from.distance, goal.distance, e),
    azimuth: from.azimuth + turn * e,
    elevation: lerp(from.elevation, goal.elevation, e),
  };
}
