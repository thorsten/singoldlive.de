/**
 * Bahnbrücken über Unterführungen (scripts/city/underpass.py, groundModel.ts): Lage und Maße von Platte, Widerlagern
 * und Schienen, rein und ohne WebGL. Gezeichnet wird in webgl/Bridges.ts.
 *
 * Die Platte liegt so hoch wie das Gleisbett daneben (oben bündig, BRIDGE.bed über der Gleishöhe), ist BRIDGE.deck
 * dick, reicht entlang des Gleises so weit wie der Einschnitt (span) und quer über beide Gleise. An ihren Enden stehen
 * Widerlager bis zum Boden des Einschnitts.
 */
import { BRIDGE, type UnderpassGround } from './groundModel';
import type { Route, Track } from './trains';
import type { Point2 } from './geometry/polygon';

export interface BridgeLayout {
  /** Mitte der Platte */
  x: number;
  z: number;
  /** Drehung um die Hochachse; die Länge der Platte liegt längs x (wie bei den Wagen) */
  yaw: number;
  length: number;
  width: number;
  /** Oberkante (bündig mit dem Gleisbett) und Unterkante der Platte */
  top: number;
  bottom: number;
  /** Boden des Einschnitts: bis dorthin reichen die Widerlager */
  floor: number;
  /** Schienen auf der Platte: je Gleis zwei, Anfang und Ende in der Ebene */
  rails: [Point2, Point2][];
}

/** Spurweite in Metern, wie die Schienen der Kacheln (geometry/ground.ts, rails) */
const GAUGE = 1.5;
/** Die Platte ragt so weit über die äußeren Gleise hinaus (Meter, je Seite) */
const EDGE = 3.5;

export function bridgeLayouts(underpasses: readonly UnderpassGround[], routes: Record<Track, Route> | null): BridgeLayout[] {
  if (routes === null) {
    return [];
  }
  return underpasses.map((underpass) => {
    const tracks = [routes.east, routes.west].map((route) => {
      const s = route.nearest(underpass.x, underpass.z);
      return { middle: route.pointAt(s), from: route.pointAt(s - underpass.span - 1), to: route.pointAt(s + underpass.span + 1) };
    });
    const [east, west] = tracks as [(typeof tracks)[number], (typeof tracks)[number]];
    const angle = east.middle.angle;
    const apart = Math.hypot(east.middle.x - west.middle.x, east.middle.z - west.middle.z);
    const rails: [Point2, Point2][] = [];
    for (const { from, to } of tracks) {
      const length = Math.hypot(to.x - from.x, to.z - from.z) || 1;
      const nx = -(to.z - from.z) / length;
      const nz = (to.x - from.x) / length;
      for (const side of [-GAUGE / 2, GAUGE / 2]) {
        rails.push([
          [from.x + nx * side, from.z + nz * side],
          [to.x + nx * side, to.z + nz * side],
        ]);
      }
    }
    const top = underpass.track + BRIDGE.bed;
    return {
      x: (east.middle.x + west.middle.x) / 2,
      z: (east.middle.z + west.middle.z) / 2,
      yaw: -angle,
      length: 2 * underpass.span + 2,
      width: apart + 2 * EDGE,
      top,
      bottom: top - BRIDGE.deck,
      floor: underpass.floor,
      rails,
    };
  });
}
