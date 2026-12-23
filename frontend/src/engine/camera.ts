/**
 * Kamerarechnung ohne WebGL (docs/PLAN.md Phase 3): Blickziele, Grenzen und Kamerafahrten. Ein Blick ist Ziel (x, y, z),
 * Abstand und Richtung wie im Entwurf: Azimut in Grad (0 = von Süden, 90 = von Osten), Höhe über dem Horizont in Grad.
 * Mit Gelände (groundModel.ts) ist y der festen Blicke (Startansicht, PLACES, houseView, Schilder) relativ zum Boden
 * am Ziel; onGround() macht daraus die Höhe in der Szene. Grenzen und Korrekturen nehmen den Boden als Argument.
 */
export interface View {
  x: number;
  y: number;
  z: number;
  distance: number;
  azimuth: number;
  elevation: number;
}

/** Ausschnitt der Stadt in Metern (docs/PLAN.md Abschnitt 6) */
export const BOUNDS = { x0: -2560, x1: 1000, z0: -2378, z1: 2043 } as const;
/** minDistance im Entwurf 45 m; 20 m reichen für ein einzelnes Haus, ohne dass die Kamera in Wände fährt */
export const LIMITS = { minDistance: 20, maxDistance: 7500, minElevation: 6, maxElevation: 84 } as const;

/** Startblick des Entwurfs: Telefon hochkant auf den Bahnhof, sonst die ganze Stadt */
export function startView(aspect: number): View {
  return aspect < 0.8
    ? { x: 448, y: 0, z: -55, distance: 290, azimuth: 28, elevation: 32 }
    : { x: 10, y: 0, z: 5, distance: 1010, azimuth: 14, elevation: 34 };
}

/** Feste Ziele der vier Werte (docs/PLAN.md Abschnitt 1), Blicke aus dem Entwurf */
export const PLACES: Record<'station' | 'roofs' | 'charging' | 'sky', View> = {
  station: { x: 440, y: 4, z: -48, distance: 215, azimuth: 40, elevation: 31 },
  roofs: { x: -385, y: 6, z: 1080, distance: 330, azimuth: 20, elevation: 40 },
  charging: { x: -172, y: 6, z: -110, distance: 125, azimuth: 20, elevation: 32 },
  sky: { x: -250, y: 45, z: -10, distance: 560, azimuth: 62, elevation: 9 },
};

/** Blick auf ein Haus (Suche, „Mein Haus“) */
export function houseView(x: number, z: number): View {
  return { x, y: 3, z, distance: 125, azimuth: 24, elevation: 34 };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** So hoch darf der Blickpunkt über dem Boden liegen (Meter) */
export const TARGET_ABOVE = 80;
/** So nah kommt die Kamera dem Boden unter ihr höchstens (Meter) */
export const CAMERA_CLEARANCE = 3;

/** Blick mit y relativ zum Boden am Ziel in die Höhe der Szene (height: Boden, groundModel.ts) */
export function onGround(view: View, height: (x: number, z: number) => number): View {
  return { ...view, y: view.y + height(view.x, view.z) };
}

/**
 * Blickpunkt beim freien Bewegen: in der Stadt und nahe am Boden (ground: Höhe des Bodens dort). Sonst wandert er beim
 * Verschieben aus der Stadt, in die Luft oder unter den Boden, und die Kamera kommt nicht mehr nah heran. Liefert die
 * Verschiebung, die ihn zurückholt (0, wenn er passt).
 */
export function targetCorrection(x: number, y: number, z: number, ground = 0): { dx: number; dy: number; dz: number } {
  return { dx: clamp(x, BOUNDS.x0, BOUNDS.x1) - x, dy: clamp(y, ground, ground + TARGET_ABOVE) - y, dz: clamp(z, BOUNDS.z0, BOUNDS.z1) - z };
}

/** Wie weit die Kamera steigen muss, damit sie nie unter den Boden taucht (0, wenn sie hoch genug ist) */
export function cameraLift(cameraY: number, ground: number, clearance: number = CAMERA_CLEARANCE): number {
  return Math.max(0, ground + clearance - cameraY);
}

/** Hält das Ziel im Ausschnitt, nicht unter dem Boden (ground am Ziel) und Abstand und Höhe in den Grenzen */
export function clampView(view: View, ground = 0): View {
  return {
    x: clamp(view.x, BOUNDS.x0, BOUNDS.x1),
    y: clamp(view.y, ground, ground + TARGET_ABOVE),
    z: clamp(view.z, BOUNDS.z0, BOUNDS.z1),
    distance: clamp(view.distance, LIMITS.minDistance, LIMITS.maxDistance),
    azimuth: view.azimuth,
    elevation: clamp(view.elevation, LIMITS.minElevation, LIMITS.maxElevation),
  };
}

/** Schmale Fenster brauchen mehr Abstand, damit dasselbe zu sehen ist (wie lage() im Entwurf) */
export function fitDistance(view: View, aspect: number): View {
  return { ...view, distance: view.distance * Math.max(1, Math.min(1.9, 1.25 / aspect)) };
}

/** Kameraposition zu einem Blick (x Osten, y oben, z Süden) */
export function cameraPosition(view: View): { x: number; y: number; z: number } {
  const elevation = (view.elevation * Math.PI) / 180;
  const azimuth = (view.azimuth * Math.PI) / 180;
  const ground = Math.cos(elevation) * view.distance;
  return {
    x: view.x + Math.sin(azimuth) * ground,
    y: view.y + Math.sin(elevation) * view.distance,
    z: view.z + Math.cos(azimuth) * ground,
  };
}

/** Was eine Taste in der Stadt auslöst (docs/PLAN.md Phase 7): alles, was Maus und Finger können, geht auch so */
export type KeyCommand =
  | { type: 'pan'; right: number; forward: number }
  | { type: 'rotate'; azimuth: number; elevation: number }
  | { type: 'zoom'; factor: number }
  | { type: 'home' }
  | { type: 'pick' };

/** Die Belegung als Satz: steht an der Stadt, sobald sie per Tastatur den Fokus hat, und auf /methodik */
export const KEY_HELP =
  'Pfeiltasten verschieben, Umschalt und Pfeiltasten drehen und neigen, Plus und Minus zoomen, Pos1 zeigt die ganze Stadt, die Eingabetaste wählt das Haus in der Bildmitte.';

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

/**
 * Tastenbelegung: Pfeile verschieben, Umschalt + Pfeile drehen und neigen, + und − zoomen, Pos1 oder 0 zeigt die ganze
 * Stadt, Eingabe oder Leertaste wählt das Haus in der Bildmitte. null: Taste gehört der Seite (Tab, Kürzel des Browsers).
 */
export function keyCommand(key: string, shift = false): KeyCommand | null {
  const arrow = ARROWS[key];
  if (arrow !== undefined) {
    return shift ? { type: 'rotate', azimuth: 0 - arrow[0] * 15, elevation: arrow[1] * 5 } : { type: 'pan', right: arrow[0], forward: arrow[1] };
  }
  switch (key) {
    case '+':
    case '=':
      return { type: 'zoom', factor: 0.8 };
    case '-':
    case '_':
      return { type: 'zoom', factor: 1.25 };
    case 'Home':
    case '0':
      return { type: 'home' };
    case 'Enter':
    case ' ':
      return { type: 'pick' };
    default:
      return null;
  }
}

/** Blick nach einem Tastendruck; Verschieben in Schritten von einem Achtel des Abstands, immer in den Grenzen */
export function applyKey(view: View, command: Exclude<KeyCommand, { type: 'home' } | { type: 'pick' }>): View {
  if (command.type === 'zoom') {
    return clampView({ ...view, distance: view.distance * command.factor });
  }
  if (command.type === 'rotate') {
    return clampView({ ...view, azimuth: view.azimuth + command.azimuth, elevation: view.elevation + command.elevation });
  }
  const azimuth = (view.azimuth * Math.PI) / 180;
  const step = view.distance / 8;
  // Die Kamera steht bei (sin, cos) vom Ziel aus; vorwärts ist von ihr weg, rechts quer dazu
  return clampView({
    ...view,
    x: view.x + (Math.cos(azimuth) * command.right - Math.sin(azimuth) * command.forward) * step,
    z: view.z + (-Math.sin(azimuth) * command.right - Math.cos(azimuth) * command.forward) * step,
  });
}

/** Glatt anfahren und abbremsen */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

export interface Flight {
  from: View;
  to: View;
  seconds: number;
  /** Zusätzlicher Abstand in der Mitte langer Flüge: erst hoch, dann hin, dann runter */
  arc: number;
}

/** Flug zu einem Blick; der kürzere Weg um die Stadt herum */
export function flight(from: View, to: View, seconds = 1.9): Flight {
  const turn = ((((to.azimuth - from.azimuth + 180) % 360) + 360) % 360) - 180;
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  return { from, to: { ...to, azimuth: from.azimuth + turn }, seconds, arc: Math.min(1200, far * 0.35) };
}

/** Blick zum Zeitpunkt t (Sekunden) eines Flugs; ab dem Ende der Zielblick */
export function viewAt(f: Flight, t: number): View {
  if (t >= f.seconds) {
    return { ...f.to };
  }
  const e = easeInOutCubic(Math.min(1, Math.max(0, t / f.seconds)));
  const lerp = (a: number, b: number) => a + (b - a) * e;
  return {
    x: lerp(f.from.x, f.to.x),
    y: lerp(f.from.y, f.to.y),
    z: lerp(f.from.z, f.to.z),
    distance: lerp(f.from.distance, f.to.distance) + Math.sin(Math.PI * e) * f.arc,
    azimuth: lerp(f.from.azimuth, f.to.azimuth),
    elevation: lerp(f.from.elevation, f.to.elevation),
  };
}

/**
 * Wie weit die Kacheln geladen werden: vom Ziel aus, mit dem Abstand der Kamera wachsend. Mehr als die ganze Stadt
 * ist es nie.
 */
export function tileRadius(view: View): number {
  return Math.min(5000, 600 + view.distance * 1.6);
}

/**
 * Mitte des Ladekreises: vom Blickpunkt in Blickrichtung verschoben. Bei flachem Blick liegt das meiste Sichtbare vor dem
 * Blickpunkt, hinter der Kamera nichts; von oben bleibt die Mitte beim Blickpunkt.
 */
export function tileCentre(view: View): { x: number; z: number } {
  const elevation = (view.elevation * Math.PI) / 180;
  const azimuth = (view.azimuth * Math.PI) / 180;
  const shift = tileRadius(view) * 0.5 * Math.cos(elevation);
  return { x: view.x - Math.sin(azimuth) * shift, z: view.z - Math.cos(azimuth) * shift };
}

/**
 * Blickpunkt für das Hineinzoomen: auf der Blickachse in der Tiefe der Fläche unter dem Zeiger (Abstand entlang der
 * Achse), näher oder weiter als bisher. Kamera und Blickrichtung bleiben. zoomToCursor zoomt auf die Ebene durch den
 * Blickpunkt; liegt sie in der Tiefe des Hauses unter dem Zeiger, endet der Zoom vor diesem Haus und nicht in der Luft.
 * null: kein Treffer oder Fläche näher als minDistance (dann würde die Kamera zurückspringen).
 */
export function focusAlongView(
  camera: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  hit: { x: number; y: number; z: number } | null,
  minDistance: number = LIMITS.minDistance,
): { x: number; y: number; z: number } | null {
  const dx = target.x - camera.x;
  const dy = target.y - camera.y;
  const dz = target.z - camera.z;
  const distance = Math.hypot(dx, dy, dz) || 1;
  if (hit === null) {
    return null;
  }
  const depth = ((hit.x - camera.x) * dx + (hit.y - camera.y) * dy + (hit.z - camera.z) * dz) / distance;
  if (!(depth >= minDistance)) {
    return null;
  }
  const f = depth / distance;
  return { x: camera.x + dx * f, y: camera.y + dy * f, z: camera.z + dz * f };
}

/** Was Kopf, Karte und Werte vom Bild verdecken, in Pixeln vom Rand der Bühne */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Ziel einer Kamerafahrt; framed: das Ziel liegt in der Mitte des freien Teils ('keep': Abstand und Richtung bleiben) */
export type Target = View & { framed?: 'house' | 'keep' };

/**
 * Freie Fläche aus den Rechtecken über der Stadt: Breite Leisten (mehr als 60 % der Bühne) verdecken oben oder unten,
 * schmale Tafeln links oder rechts (Karte am Desktop).
 */
export function freeInsets(stage: { left: number; top: number; width: number; height: number }, rects: readonly { left: number; top: number; right: number; bottom: number }[]): Insets {
  const insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const rect of rects) {
    const left = rect.left - stage.left;
    const right = rect.right - stage.left;
    const top = rect.top - stage.top;
    const bottom = rect.bottom - stage.top;
    if (right <= left || bottom <= top) {
      continue;
    }
    if (right - left > stage.width * 0.6) {
      if ((top + bottom) / 2 < stage.height / 2) {
        insets.top = Math.max(insets.top, bottom);
      } else {
        insets.bottom = Math.max(insets.bottom, stage.height - top);
      }
    } else if ((left + right) / 2 < stage.width / 2) {
      insets.left = Math.max(insets.left, right);
    } else {
      insets.right = Math.max(insets.right, stage.width - left);
    }
  }
  return { top: Math.round(insets.top), right: Math.round(insets.right), bottom: Math.round(insets.bottom), left: Math.round(insets.left) };
}

/**
 * Rückt den Blickpunkt so, dass das Ziel in der Mitte des freien Teils liegt statt in der Bildmitte (Haus, Route).
 * Gerechnet am Boden: waagerecht entlang der Bildbreite, senkrecht entlang der Blickrichtung, verkürzt durch die Höhe.
 */
export function framedView(view: View, height: number, insets: Insets, fov = 30): View {
  const perPixel = (2 * view.distance * Math.tan(((fov / 2) * Math.PI) / 180)) / Math.max(1, height);
  const azimuth = (view.azimuth * Math.PI) / 180;
  const elevation = (Math.max(LIMITS.minElevation, view.elevation) * Math.PI) / 180;
  const side = (-(insets.left - insets.right) / 2) * perPixel;
  const ahead = (((insets.top - insets.bottom) / 2) * perPixel) / Math.sin(elevation);
  return {
    ...view,
    x: view.x + Math.cos(azimuth) * side - Math.sin(azimuth) * ahead,
    z: view.z - Math.sin(azimuth) * side - Math.cos(azimuth) * ahead,
  };
}

/** Anteil der Bühne, den die Tafeln verdecken (größerer von Breite und Höhe); die Route rückt dafür weiter weg */
export function coveredShare(width: number, height: number, insets: Insets): number {
  return Math.min(0.7, Math.max((insets.left + insets.right) / Math.max(1, width), (insets.top + insets.bottom) / Math.max(1, height)));
}
