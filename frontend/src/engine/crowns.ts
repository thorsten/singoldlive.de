import { IcosahedronGeometry, Quaternion, Vector3, type BufferGeometry } from 'three';
import { CROWN_DETAIL } from './trees';

/**
 * Die zwei Kugeln der Baumkronen, beide mit Radius 1 und einer Ecke genau oben (y = 1), damit ein Baum nah und fern
 * gleich hoch ist (placeTree in trees.ts setzt die Spitze auf die gemessene Höhe):
 *
 * - fein: Ikosaeder, einmal unterteilt (80 Dreiecke), in der Nähe (detailDistance der Qualitätsstufe)
 * - grob: Ikosaeder ohne Unterteilung (20 Dreiecke), so gedreht, dass eine Ecke oben liegt, für ferne Kacheln
 *
 * Keine Form ist breiter als 1, also die Krone nie breiter als der Kronenradius.
 */
export function fineCrown(): BufferGeometry {
  return new IcosahedronGeometry(1, CROWN_DETAIL);
}

export function coarseCrown(): BufferGeometry {
  const geometry = new IcosahedronGeometry(1, 0);
  const position = geometry.getAttribute('position');
  const corner = new Vector3().fromBufferAttribute(position, 0).normalize();
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(corner, new Vector3(0, 1, 0)));
  geometry.computeVertexNormals();
  return geometry;
}
