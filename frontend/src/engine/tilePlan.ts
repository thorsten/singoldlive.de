/** Eine Kachel aus manifest.json */
export interface ManifestTile {
  i: number;
  j: number;
  bounds: [number, number, number, number];
  lod2?: string;
  osm?: string;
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
