/**
 * Form der Bäume, rein und ohne WebGL: Aus Höhe und Kronenradius wird, was die Engine zeichnet (Krone als gestauchte
 * Kugel, Stamm als Zylinder). Die Höhe des gezeichneten Baums (Stamm plus Krone) ist genau die Höhe in den Daten.
 *
 * - Amtliche Einzelbäume (trees/x{i}z{j}.bin, Bayerische Vermessungsverwaltung): Standort und Höhe gemessen, der
 *   Kronenradius aus der Höhe geschätzt und neben Häusern schmaler (crown_radius in scripts/city/trees.py).
 * - Bäume aus OpenStreetMap und gezeichnete im Wald tragen nur eine Größe; sizeToTree macht daraus Höhe und Krone in
 *   den Maßen, in denen sie bisher gezeichnet waren.
 *
 * Drei Kronenformen gegen das Einerlei: rund, schlank, breit. Welche, entscheidet die Lage (crownForm), nicht eine
 * Baumart; die kennt keine der Quellen. Keine Form ist breiter als der Kronenradius, damit die Krone kein Haus
 * berührt, das die Aufbereitung freigehalten hat.
 */

/** Werte je Baum in TileGeometry.trees: x, z, Höhe, Kronenradius (Meter) */
export const TREE_STRIDE = 4;

/** Unterster Rand der Krone mindestens bei diesem Anteil der Höhe (wie CROWN_BOTTOM_SHARE in scripts/city/trees.py) */
export const CROWN_BOTTOM_SHARE = 0.3;
/** Feinheit der Kugel der Krone (IcosahedronGeometry): Bei 1 liegt eine Ecke genau oben, bei y = 1 */
export const CROWN_DETAIL = 1;

/** 0 rund, 1 schlank, 2 breit */
export type CrownForm = 0 | 1 | 2;

/** Halbachsen der Krone je Form, als Vielfaches des Kronenradius: waagerecht, senkrecht */
const FORMS: Record<CrownForm, readonly [number, number]> = {
  0: [1, 1],
  1: [0.75, 1.3],
  2: [1, 0.75],
};

export interface TreeShape {
  /** Mitte der Krone über dem Fuß des Baums, Meter */
  crownCentre: number;
  /** Waagerechte Halbachse der Krone, Meter */
  crownWidth: number;
  /** Senkrechte Halbachse der Krone, Meter; crownCentre + crownHeight ist die Höhe des Baums */
  crownHeight: number;
  /** Länge des Stamms vom Boden bis in die Mitte der Krone, Meter */
  trunkLength: number;
  /** Maßstab des Stamms quer (Zylinder mit Radius 0,35 bis 0,45 in der Engine) */
  trunkScale: number;
}

/** Form nach der Lage in Dezimetern: fest, damit derselbe Baum bei jedem Laden gleich aussieht */
export function crownForm(xDm: number, zDm: number): CrownForm {
  const hash = Math.imul(xDm, 73_856_093) ^ Math.imul(zDm, 19_349_663);
  return (((hash % 3) + 3) % 3) as CrownForm;
}

/** Krone und Stamm eines Baums mit dieser Höhe und diesem Kronenradius (Meter) */
export function treeShape(height: number, crown: number, form: CrownForm): TreeShape {
  const [wide, tall] = FORMS[form];
  const crownHeight = Math.min(crown * tall, ((1 - CROWN_BOTTOM_SHARE) / 2) * height);
  const crownCentre = height - crownHeight;
  return {
    crownCentre,
    crownWidth: crown * wide,
    crownHeight,
    trunkLength: crownCentre,
    trunkScale: Math.min(1.6, 0.4 * crown),
  };
}

export interface Placement {
  position: readonly [number, number, number];
  scale: readonly [number, number, number];
}

/**
 * Lage und Maßstab von Krone (Kugel mit Radius 1) und Stamm (Zylinder der Höhe 1 um seine Mitte) eines Baums mit Fuß
 * bei (x, foot, z), Metern. Die Engine setzt daraus die Matrizen der InstancedMesh zusammen.
 */
export function placeTree(x: number, z: number, foot: number, height: number, crown: number, form: CrownForm): { crown: Placement; trunk: Placement } {
  const shape = treeShape(height, crown, form);
  return {
    crown: { position: [x, foot + shape.crownCentre, z], scale: [shape.crownWidth, shape.crownHeight, shape.crownWidth] },
    trunk: { position: [x, foot + shape.trunkLength / 2, z], scale: [shape.trunkScale, shape.trunkLength, shape.trunkScale] },
  };
}

/**
 * Baum aus OpenStreetMap oder gezeichnet (nur eine Größe r in Metern): so hoch und breit wie bisher, Krone mit Radius
 * r, Spitze bei 2,95 r (Mitte 1,75 r plus senkrechte Halbachse 1,2 r).
 */
export function sizeToTree(size: number): { height: number; crown: number } {
  return { height: size * 2.95, crown: size };
}
