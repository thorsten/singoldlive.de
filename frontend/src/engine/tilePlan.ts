import { cameraPosition, type Insets, type View } from './camera';

/** Eine Kachel aus manifest.json */
export interface ManifestTile {
  i: number;
  j: number;
  bounds: [number, number, number, number];
  lod2?: string;
  osm?: string;
  /** Amtliche Einzelbäume (CC BY 4.0), eigene Datei neben LoD2 und OSM */
  trees?: string;
}

/**
 * Welche Kacheln um einen Punkt geladen sein sollen und welche frei werden (docs/PLAN.md Phase 3). Maß ist der Abstand
 * vom Punkt zum Rechteck der Kachel. Freigegeben wird erst ab dem 1,5-fachen Radius, damit eine Kachel am Rand beim
 * Hin- und Herdrehen nicht ständig neu lädt. Den Radius bestimmt die Qualitätsstufe.
 */
export function planTiles(
  tiles: ManifestTile[],
  x: number,
  z: number,
  radius: number,
  loaded: ReadonlySet<string>,
): { load: ManifestTile[]; unload: string[] } {
  const distance = (tile: ManifestTile) => {
    const [x0, z0, x1, z1] = tile.bounds;
    return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  };
  const key = (tile: ManifestTile) => `${tile.i},${tile.j}`;
  const load = tiles
    .filter((tile) => distance(tile) <= radius && !loaded.has(key(tile)))
    .sort((a, b) => distance(a) - distance(b) || a.i - b.i || a.j - b.j);
  const keep = new Set(tiles.filter((tile) => distance(tile) <= radius * 1.5).map(key));
  const unload = [...loaded].filter((name) => !keep.has(name)).sort();
  return { load, unload };
}

/**
 * Ob die feinen Teile einer Kachel (Fenster) zu sehen sein sollen: Abstand der Kamera zum Rechteck der Kachel am Boden
 * höchstens reach. Wie im Entwurf: Fenster nur in der Nähe.
 */
export function withinReach(bounds: ManifestTile['bounds'], x: number, y: number, z: number, reach: number): boolean {
  const [x0, z0, x1, z1] = bounds;
  return Math.hypot(Math.max(x0 - x, 0, x - x1), y, Math.max(z0 - z, 0, z - z1)) <= reach;
}

/** Das Bild der Stadt in CSS-Pixeln und was Kopf, Karte, Blatt und Werte davon verdecken */
export interface Screen {
  width: number;
  height: number;
  insets?: Insets;
  /** Öffnungswinkel der Kamera in der Höhe (Grad), wie in der Engine */
  fov?: number;
}

type Point = readonly [number, number, number];

/** Schneidet ein Vieleck an der Halbebene g(p) >= 0 ab (g ist linear, Sutherland-Hodgman) */
function clip(polygon: readonly Point[], g: (p: Point) => number): Point[] {
  const result: Point[] = [];
  for (let k = 0; k < polygon.length; k++) {
    const a = polygon[k] as Point;
    const b = polygon[(k + 1) % polygon.length] as Point;
    const ga = g(a);
    const gb = g(b);
    if (ga >= 0) {
      result.push(a);
    }
    if (ga >= 0 !== gb >= 0) {
      const t = ga / (ga - gb);
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return result;
}

/** So hoch über dem Boden zählt eine Kachel noch mit: Häuser ragen ins Bild, wenn ihr Boden schon darunter liegt */
const TILE_HEIGHT = 25;
/** Kleinerer Anteil am Bild (rund 20 Pixel bei 1280 × 800) zählt nicht als sichtbar */
const VISIBLE_SHARE = 0.00002;

/**
 * Wie viel vom Bild eine Kachel einnimmt (Anteil 0 bis 1): im ganzen Bild (Sichtpyramide der Kamera) und im freien Teil
 * neben Karte, Blatt und Werten. Gerechnet wird mit dem Rechteck der Kachel am Boden (Höhe y) und in Dachhöhe; das
 * größere zählt. Ohne WebGL: dieselbe Kamera wie in der Engine (Blickpunkt, Abstand, Richtung, Öffnungswinkel).
 */
export function tileOnScreen(bounds: ManifestTile['bounds'], y: number, view: View, screen: Screen): { picture: number; free: number } {
  const eye = cameraPosition(view);
  const length = Math.hypot(view.x - eye.x, view.y - eye.y, view.z - eye.z) || 1;
  const forward: Point = [(view.x - eye.x) / length, (view.y - eye.y) / length, (view.z - eye.z) / length];
  // rechts = vorwärts × oben; senkrecht von oben gibt es kein „rechts“, die Engine erlaubt höchstens 84 Grad
  const flat = Math.hypot(forward[0], forward[2]) || 1;
  const right: Point = [-forward[2] / flat, 0, forward[0] / flat];
  const up: Point = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
  const ty = Math.tan((((screen.fov ?? 30) / 2) * Math.PI) / 180);
  const tx = (ty * Math.max(1, screen.width)) / Math.max(1, screen.height);
  const toCamera = (x: number, height: number, z: number): Point => {
    const d: Point = [x - eye.x, height - eye.y, z - eye.z];
    return [d[0] * right[0] + d[1] * right[1] + d[2] * right[2], d[0] * up[0] + d[1] * up[1] + d[2] * up[2], d[0] * forward[0] + d[1] * forward[1] + d[2] * forward[2]];
  };
  /** Anteil des Vielecks am Bild innerhalb des Rechtecks [x0, x1] × [y0, y1] (Bildkoordinaten von -1 bis 1) */
  const share = (polygon: readonly Point[], x0: number, x1: number, y0: number, y1: number): number => {
    let clipped = clip(polygon, (p) => p[2] - 1);
    clipped = clip(clipped, (p) => p[0] - x0 * tx * p[2]);
    clipped = clip(clipped, (p) => x1 * tx * p[2] - p[0]);
    clipped = clip(clipped, (p) => p[1] - y0 * ty * p[2]);
    clipped = clip(clipped, (p) => y1 * ty * p[2] - p[1]);
    let area = 0;
    for (let k = 0; k < clipped.length; k++) {
      const a = clipped[k] as Point;
      const b = clipped[(k + 1) % clipped.length] as Point;
      area += (a[0] / (tx * a[2])) * (b[1] / (ty * b[2])) - (b[0] / (tx * b[2])) * (a[1] / (ty * a[2]));
    }
    return Math.abs(area) / 8;
  };
  const insets = screen.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const freeX0 = -1 + (2 * insets.left) / Math.max(1, screen.width);
  const freeX1 = 1 - (2 * insets.right) / Math.max(1, screen.width);
  const freeY0 = -1 + (2 * insets.bottom) / Math.max(1, screen.height);
  const freeY1 = 1 - (2 * insets.top) / Math.max(1, screen.height);
  const [x0, z0, x1, z1] = bounds;
  let picture = 0;
  let free = 0;
  for (const height of [y, y + TILE_HEIGHT]) {
    const quad = [toCamera(x0, height, z0), toCamera(x1, height, z0), toCamera(x1, height, z1), toCamera(x0, height, z1)];
    picture = Math.max(picture, share(quad, -1, 1, -1, 1));
    free = freeX1 > freeX0 && freeY1 > freeY0 ? Math.max(free, share(quad, freeX0, freeX1, freeY0, freeY1)) : free;
  }
  return { picture, free };
}

/** Boden unter (x, z), wie groundModel.ts ihn liefert; ohne Gelände 0 */
type Height = (x: number, z: number) => number;

const centreHeight = (tile: ManifestTile, ground: Height) => ground((tile.bounds[0] + tile.bounds[2]) / 2, (tile.bounds[1] + tile.bounds[3]) / 2);

/** Kacheln, die im Bild liegen (auch hinter Karte oder Blatt) */
export function visibleTiles(tiles: readonly ManifestTile[], view: View, screen: Screen, ground: Height = () => 0): ManifestTile[] {
  return tiles.filter((tile) => tileOnScreen(tile.bounds, centreHeight(tile, ground), view, screen).picture > VISIBLE_SHARE);
}
/**
 * Reihenfolge des Ladens: zuerst Kacheln im freien Teil des Bilds, die größte Fläche auf dem Schirm zuerst (das ist der
 * Vordergrund); dann Kacheln, die nur hinter Karte, Blatt oder Werten liegen; zuletzt der Rest nach Abstand zum
 * Blickpunkt. Welche Kacheln geladen werden, entscheidet weiter planTiles(); hier wird nur sortiert.
 */
export function orderTiles(tiles: readonly ManifestTile[], view: View, screen: Screen, ground: Height = () => 0): ManifestTile[] {
  const ranked = tiles.map((tile) => {
    const { picture, free } = tileOnScreen(tile.bounds, centreHeight(tile, ground), view, screen);
    const [x0, z0, x1, z1] = tile.bounds;
    const away = Math.hypot(Math.max(x0 - view.x, 0, view.x - x1), Math.max(z0 - view.z, 0, view.z - z1));
    return { tile, group: free > VISIBLE_SHARE ? 0 : picture > VISIBLE_SHARE ? 1 : 2, free, picture, away };
  });
  return ranked
    .sort((a, b) => a.group - b.group || (a.group === 0 ? b.free - a.free : a.group === 1 ? b.picture - a.picture : a.away - b.away) || a.tile.i - b.tile.i || a.tile.j - b.tile.j)
    .map((entry) => entry.tile);
}
