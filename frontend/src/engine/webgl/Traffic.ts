/**
 * Autos zeichnen. Wo sie fahren, wie schnell und wie viele, rechnet engine/traffic.ts; hier stehen nur Karosserie und
 * Kabine, alle Fahrzeuge (Pkw, SUV, Transporter: traffic.ts VEHICLES) zusammen in zwei Zeichenaufrufen (InstancedMesh),
 * bei Dunkelheit ein dritter für die Lichter.
 * Lack in üblichen Autofarben, ohne Marken.
 * Sie rücken mit eigener, gedrosselter Bildrate vor (wie Regen und Schnee, sky.ts) und nur, wenn die Kamera nah genug
 * ist; mit prefers-reduced-motion stehen sie. Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft
 * (docs/DECISIONS.md).
 */
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Points, PointsMaterial, Quaternion, Vector3, type Scene } from 'three';
import { FLAT, type HeightAt } from '../groundModel';
import type { QualityLevel } from '../quality';
import { carBody, carCount, carPlace, PAINTS, TRAFFIC, VEHICLES, trafficClock, TrafficModel, viewRadius, VISIBLE_DISTANCE, type CarBody, type RoadGraph, type Walker } from '../traffic';

/** Weiß, Silber, Grau, Schwarz, Dunkelblau, Dunkelrot, Graugrün: wie auf deutschen Straßen, keine Farben der Seite */
const PAINT = ['#F1F2F4', '#B8BDC6', '#7B818C', '#26292F', '#2E466F', '#7E2C2C', '#5D6A5B'];
/** Wie oft die Zahl der Autos an die Uhr und den Blickpunkt angepasst wird (ms) */
const REFILL = 5000;
/** Rückt der Blickpunkt um mehr als diesen Teil des Umkreises weiter, wird sofort neu verteilt */
const JUMP = 0.5;
/** Ändert sich der Umkreis um mehr als diesen Teil, wird neu verteilt */
const ZOOM = 0.3;
/** Ab diesem Nachtlicht (wie die Fenster, sun.ts windowGlow) leuchten Scheinwerfer und Rücklichter */
const LIGHTS_FROM = 0.2;

const HEADLIGHT = new Color('#FFF1C4');
const TAILLIGHT = new Color('#E8382E');
/** Je Fahrzeugart: Karosserie und Kabine als Verschiebung und Streckung des Einheitswürfels (Fahrzeug längs x) */
const SHAPES = VEHICLES.map((vehicle) => ({
  body: new Matrix4().compose(
    new Vector3(0, (vehicle.body[0] + vehicle.body[1]) / 2, 0),
    new Quaternion(),
    new Vector3(vehicle.length, vehicle.body[1] - vehicle.body[0], vehicle.width),
  ),
  cabin: new Matrix4().compose(
    new Vector3(vehicle.cabin.dx, (vehicle.cabin.y[0] + vehicle.cabin.y[1]) / 2, 0),
    new Quaternion(),
    new Vector3(vehicle.cabin.length, vehicle.cabin.y[1] - vehicle.cabin.y[0], vehicle.cabin.width),
  ),
  // Lichter: Scheinwerfer vorn, Rücklicht hinten, je ein Lichtpunkt (von weitem verschmelzen die Paare)
  front: vehicle.length / 2 + 0.05,
  rear: -vehicle.length / 2 - 0.05,
  lamps: vehicle.lamps,
}));

/**
 * Weicher, runder Lichtschein (wie die Laternen im Entwurf), aufaddiert über dem Bild. Feste Größe in Pixeln: Von weitem
 * bleiben die Lichter als Punkte sichtbar, wo das Auto selbst schon im Dunkeln verschwindet.
 */
function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context !== null) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.3)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
}

export class Traffic {
  private model: TrafficModel | null = null;
  private height: HeightAt = FLAT;
  private readonly bodyGeometry = new BoxGeometry(1, 1, 1);
  private readonly cabinGeometry = new BoxGeometry(1, 1, 1);
  private readonly bodyMaterial = new MeshStandardMaterial({ roughness: 0.35 });
  private readonly cabinMaterial = new MeshStandardMaterial({ color: '#33456B', roughness: 0.2 });
  private readonly limit = Math.max(...Object.values(TRAFFIC).map((t) => t.cars));
  private readonly bodies = new InstancedMesh(this.bodyGeometry, this.bodyMaterial, this.limit);
  private readonly cabins = new InstancedMesh(this.cabinGeometry, this.cabinMaterial, this.limit);
  private readonly lightPositions = new Float32Array(this.limit * 2 * 3);
  private readonly lightGeometry = new BufferGeometry();
  private readonly lightTexture = glowTexture();
  private readonly lightMaterial = new PointsMaterial({ size: 14, sizeAttenuation: false, map: this.lightTexture, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending });
  private readonly lights = new Points(this.lightGeometry, this.lightMaterial);
  private lit = false;
  private readonly dummy = new Object3D();
  private readonly paint = new Color();
  private lastStep = -Infinity;
  private lastFill = -Infinity;
  private filledAt: { x: number; z: number; radius: number } | null = null;
  private shown = false;

  constructor(
    private readonly scene: Scene,
    private readonly reducedMotion: boolean,
  ) {
    for (const mesh of [this.bodies, this.cabins]) {
      mesh.count = 0;
      // Die Autos sind über die Stadt verteilt; die Hülle der Geometrie am Nullpunkt taugt nicht zum Aussortieren
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
    }
    const colors = new Float32Array(this.limit * 2 * 3);
    for (let k = 0; k < this.limit; k++) {
      HEADLIGHT.toArray(colors, k * 6);
      TAILLIGHT.toArray(colors, k * 6 + 3);
    }
    this.lightGeometry.setAttribute('position', new BufferAttribute(this.lightPositions, 3));
    this.lightGeometry.setAttribute('color', new BufferAttribute(colors, 3));
    this.lightGeometry.setDrawRange(0, 0);
    this.lights.frustumCulled = false;
    this.lights.visible = false;
    scene.add(this.lights);
    const color = new Color();
    for (let k = 0; k < this.limit; k++) {
      this.bodies.setColorAt(k, color.set(PAINT[k % PAINTS] ?? '#B8BDC6'));
    }
  }

  /** Straßennetz aus osm/roads.bin */
  setRoads(graph: RoadGraph): void {
    this.model = new TrafficModel(graph);
    this.lastFill = -Infinity;
    this.filledAt = null;
  }

  /** Boden (groundModel.ts): Autos fahren darauf */
  setGround(height: HeightAt): void {
    this.height = height;
    this.lastStep = -Infinity;
  }

  /** Nachtlicht wie bei Fenstern und Zügen: ab LIGHTS_FROM fahren die Autos mit Licht */
  setGlow(glow: number): void {
    this.lit = glow >= LIGHTS_FROM;
    this.lights.visible = this.shown && this.lit;
  }

  /** Zahl der Autos im Bild, für Tests (data-cars am Canvas) */
  get count(): number {
    return this.shown ? this.bodies.count : 0;
  }

  /** Die Autos im Bild, wie die Menschen sie sehen (webgl/People.ts): Niemand läuft in eines hinein */
  carBodies(): CarBody[] {
    const model = this.model;
    return model === null || !this.shown ? [] : model.cars.map((car) => carBody(model.graph, car));
  }

  /**
   * Autos weiterrücken; true: es gibt ein neues Bild zu zeichnen. Weiter weg als VISIBLE_DISTANCE sind sie unsichtbar
   * und stehen. Vor den Menschen im Bild (walkers, webgl/People.ts) bremsen sie.
   */
  update(time: number, now: Date, target: Vector3, distance: number, level: QualityLevel, walkers: readonly Walker[] = []): boolean {
    const model = this.model;
    if (model === null) {
      return false;
    }
    const near = distance <= VISIBLE_DISTANCE;
    if (!near) {
      if (this.shown) {
        this.show(false);
        return true;
      }
      return false;
    }
    let changed = !this.shown;
    const fps = TRAFFIC[level].fps;
    const stepping = !this.reducedMotion && time - this.lastStep >= 1000 / fps;
    const radius = viewRadius(distance);
    // Neu verteilen, wenn der Blickpunkt springt oder der Umkreis beim Zoomen deutlich wächst oder schrumpft
    const last = this.filledAt;
    const jumped = last === null || Math.hypot(target.x - last.x, target.z - last.z) > JUMP * radius || Math.abs(radius - last.radius) > ZOOM * last.radius;
    const refill = jumped || time - this.lastFill >= REFILL;
    if (!refill && !stepping) {
      return false;
    }
    // Die Uhr von Schwabmünchen nur, wenn sie gebraucht wird (Intl kostet je Bild)
    const clock = trafficClock(now);
    if (refill) {
      const before = model.cars.length;
      const count = carCount(clock, level, model.weightedKm(target.x, target.z, radius));
      // Beim ersten Mal und nach einem Sprung überall im Umkreis, sonst am Rand, damit niemand vor der Kamera auftaucht
      model.fill(count, target.x, target.z, clock, !jumped, radius);
      this.lastFill = time;
      this.filledAt = { x: target.x, z: target.z, radius };
      changed = changed || jumped || model.cars.length !== before;
    }
    if (stepping) {
      // Nach einer Pause (Tab im Hintergrund, Kamera weit weg) nicht in einem Satz über die Kreuzung springen
      const dt = Math.min(0.25, Math.max(0, (time - this.lastStep) / 1000));
      if (Number.isFinite(dt) && dt > 0 && this.lastStep > -Infinity) {
        model.step(dt, clock, walkers);
      }
      this.lastStep = time;
      changed = changed || model.cars.length > 0;
    }
    if (changed) {
      this.place(model);
      this.show(true);
    }
    return changed;
  }

  private place(model: TrafficModel): void {
    const matrix = new Matrix4();
    model.cars.forEach((car, k) => {
      const place = carPlace(model.graph, car, this.height);
      const shape = SHAPES[car.kind] ?? SHAPES[0];
      if (shape === undefined) {
        return;
      }
      this.dummy.position.set(place.x, place.y, place.z);
      this.dummy.rotation.set(0, place.yaw, 0);
      this.dummy.updateMatrix();
      this.bodies.setMatrixAt(k, matrix.multiplyMatrices(this.dummy.matrix, shape.body));
      this.cabins.setMatrixAt(k, matrix.multiplyMatrices(this.dummy.matrix, shape.cabin));
      this.bodies.setColorAt(k, this.paint.set(PAINT[car.paint] ?? '#B8BDC6'));
      // Vorn und hinten entlang der Fahrtrichtung: yaw = −atan2(uz, ux), also ux = cos(yaw), uz = −sin(yaw)
      const ux = Math.cos(place.yaw);
      const uz = -Math.sin(place.yaw);
      const y = place.y + shape.lamps;
      this.lightPositions.set([place.x + ux * shape.front, y, place.z + uz * shape.front, place.x + ux * shape.rear, y, place.z + uz * shape.rear], k * 6);
    });
    for (const mesh of [this.bodies, this.cabins]) {
      mesh.count = model.cars.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.lightGeometry.setDrawRange(0, model.cars.length * 2);
    const position = this.lightGeometry.getAttribute('position');
    position.needsUpdate = true;
    if (this.bodies.instanceColor !== null) {
      this.bodies.instanceColor.needsUpdate = true;
    }
  }

  private show(visible: boolean): void {
    this.shown = visible;
    this.bodies.visible = visible;
    this.cabins.visible = visible;
    this.lights.visible = visible && this.lit;
  }

  dispose(): void {
    this.scene.remove(this.bodies, this.cabins, this.lights);
    this.bodies.dispose();
    this.cabins.dispose();
    this.lightGeometry.dispose();
    this.lightMaterial.dispose();
    this.lightTexture.dispose();
    this.bodyGeometry.dispose();
    this.cabinGeometry.dispose();
    this.bodyMaterial.dispose();
    this.cabinMaterial.dispose();
  }
}
