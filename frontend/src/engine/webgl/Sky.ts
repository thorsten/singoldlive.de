/**
 * Zeichnet den Himmel (docs/PLAN.md Phase 5): Wolken, Regen, Schneefall und Nebel. Was zu zeichnen ist, rechnet
 * ../sky.ts; hier stehen nur die Objekte der Szene. Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Fog,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import type { QualityLevel } from '../quality';
import { CLEAR, CLOUD_STEP, cloudField, driftedCloud, fall, fogRange, scatter, visibleClouds, type Fall, type SkyState } from '../sky';

/** Eine Wolke aus vier Ballen wie im Entwurf: Versatz (x, y, z) und Radius in Metern vor der Skalierung */
const PUFFS = [
  [-22, 0, -1, 13],
  [-6, 5, 1, 18],
  [14, 2, 0, 15],
  [28, -2, 0, 9],
] as const;
/** Quader, in dem es regnet oder schneit, bei nahem Blick: Kantenlänge und Höhe in Metern */
const BOX = { width: 1200, height: 260 } as const;
/** Länge eines Regentropfens als Anteil der Höhe */
const STREAK = 0.03;
const NIGHT = { fog: new Color('#232B3D'), cloud: new Color('#6F7AA6'), rain: new Color('#5E6E8C'), snow: new Color('#AEB9D6') };
const DAY = { fog: new Color('#CBD3DB'), cloud: new Color('#FFFFFF'), rain: new Color('#C4D6EC'), snow: new Color('#FFFFFF') };

export class Sky {
  private state: SkyState = CLEAR;
  private level: QualityLevel = 'medium';
  private readonly field = cloudField();
  private readonly cloudMaterial = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.25 });
  private readonly clouds = new InstancedMesh(new IcosahedronGeometry(1, 2), this.cloudMaterial, this.field.length * PUFFS.length);
  private readonly fog = new Fog('#CBD3DB', 1, 2);
  private readonly rainMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false });
  private readonly snowMaterial = new PointsMaterial({ size: 3, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false });
  /** Zwei Lagen übereinander: Fällt die untere durch den Boden, ist die obere an ihrer Stelle */
  private layers: (Points | LineSegments)[] = [];
  private falling: Fall | null = null;
  private readonly started = performance.now();
  private lastClouds = -Infinity;
  private lastFall = -Infinity;
  /** Nach set(): beim nächsten update() alles neu stellen */
  private fresh = true;

  constructor(
    private readonly scene: Scene,
    private readonly reducedMotion: boolean,
  ) {
    this.clouds.count = 0;
    this.clouds.frustumCulled = false;
    // Schatten auf der Stadt, sonst hängen die Wolken ohne Bezug im Bild
    this.clouds.castShadow = true;
    scene.add(this.clouds);
  }

  set(state: SkyState, level: QualityLevel): void {
    this.state = state;
    this.level = level;
    this.clouds.count = visibleClouds(state.clouds) * PUFFS.length;
    this.scene.fog = state.fog === null ? null : this.fog;
    this.clearFall();
    this.falling = fall(state, level, this.reducedMotion);
    if (this.falling !== null && this.falling.count > 0) {
      const rain = state.precipitation === 'rain';
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(scatter(this.falling.count, rain ? STREAK : 0), 3));
      this.layers = [0, 1].map(() => {
        const layer = rain ? new LineSegments(geometry, this.rainMaterial) : new Points(geometry, this.snowMaterial);
        layer.frustumCulled = false;
        layer.matrixAutoUpdate = false;
        this.scene.add(layer);
        return layer;
      });
    }
    this.fresh = true;
  }

  /** Farben nach dem Tageslicht: up ist die Höhe der Sonne als Sinus, 0 bei Nacht */
  setLight(up: number): void {
    const day = Math.min(1, up * 4);
    this.fog.color.lerpColors(NIGHT.fog, DAY.fog, day);
    this.cloudMaterial.color.lerpColors(NIGHT.cloud, DAY.cloud, day);
    this.cloudMaterial.emissive.copy(this.cloudMaterial.color);
    this.cloudMaterial.emissiveIntensity = 0.05 + 0.2 * day;
    this.rainMaterial.color.lerpColors(NIGHT.rain, DAY.rain, day);
    this.snowMaterial.color.lerpColors(NIGHT.snow, DAY.snow, day);
  }

  /**
   * Stellt Wolken und Niederschlag für diesen Zeitpunkt; target und distance sind Blickpunkt und Abstand der Kamera.
   * Liefert true, wenn sich etwas bewegt hat und neu gezeichnet werden muss.
   */
  update(time: number, target: Vector3, distance: number): boolean {
    let moved = this.fresh;
    if (this.state.fog !== null) {
      // Folgt dem Abstand der Kamera; gezeichnet wird ohnehin nur, wenn sich die Kamera bewegt hat
      Object.assign(this.fog, fogRange(this.state.fog, distance));
    }
    const drifting = !this.reducedMotion && this.clouds.count > 0 && this.state.wind.speed > 0;
    if (this.fresh || (drifting && time - this.lastClouds >= CLOUD_STEP[this.level])) {
      this.lastClouds = time;
      this.placeClouds(this.reducedMotion ? 0 : (time - this.started) / 1000);
      moved = true;
    }
    if (this.falling !== null && this.layers.length > 0 && (this.fresh || time - this.lastFall >= 1000 / this.falling.fps)) {
      this.lastFall = time;
      this.placeFall(this.falling, (time - this.started) / 1000, target, distance);
      moved = true;
    }
    this.fresh = false;
    return moved;
  }

  private placeClouds(seconds: number): void {
    const matrix = new Matrix4();
    const position = new Vector3();
    const scale = new Vector3();
    const rotation = new Quaternion();
    const shown = this.clouds.count / PUFFS.length;
    for (let k = 0; k < shown; k++) {
      const cloud = this.field[k];
      if (cloud === undefined) {
        break;
      }
      const { x, z } = driftedCloud(cloud, this.state.wind, seconds);
      PUFFS.forEach(([dx, dy, dz, radius], puff) => {
        const r = radius * cloud.scale;
        position.set(x + dx * cloud.scale, cloud.y + dy * cloud.scale, z + dz * cloud.scale);
        this.clouds.setMatrixAt(k * PUFFS.length + puff, matrix.compose(position, rotation, scale.set(r, r * 0.7, r)));
      });
    }
    this.clouds.instanceMatrix.needsUpdate = true;
  }

  /** Der Quader folgt dem Blickpunkt und wächst mit dem Abstand; im Wind fällt alles schräg */
  private placeFall(falling: Fall, seconds: number, target: Vector3, distance: number): void {
    const size = Math.max(1, Math.min(6, distance / 700));
    const width = BOX.width * size;
    const height = BOX.height * size;
    const phase = ((seconds * falling.speed) / BOX.height) % 1;
    const { x: sx, z: sz } = falling.slant;
    this.layers.forEach((layer, k) => {
      const lift = (k - phase) * height;
      // Erst skalieren und um die Fallhöhe versetzen, dann scheren (x und z wandern mit sinkender Höhe in Windrichtung),
      // zuletzt an den Blickpunkt; die Schräge ist um die halbe Höhe zurückgenommen, damit der Quader mittig bleibt
      layer.matrix.set(
        width, -sx * height, 0, target.x - sx * lift + (sx * height) / 2,
        0, height, 0, lift,
        0, -sz * height, width, target.z - sz * lift + (sz * height) / 2,
        0, 0, 0, 1,
      );
      layer.matrixWorldNeedsUpdate = true;
    });
  }

  private clearFall(): void {
    for (const layer of this.layers) {
      this.scene.remove(layer);
    }
    this.layers[0]?.geometry.dispose();
    this.layers = [];
  }

  dispose(): void {
    this.clearFall();
    this.scene.remove(this.clouds);
    this.scene.fog = null;
    this.clouds.geometry.dispose();
    this.clouds.dispose();
    this.cloudMaterial.dispose();
    this.rainMaterial.dispose();
    this.snowMaterial.dispose();
  }
}
