/**
 * Menschen zeichnen. Wo sie gehen, wie schnell und wie viele, rechnet engine/people.ts; hier stehen nur Rumpf und Kopf,
 * alle Figuren zusammen in zwei Zeichenaufrufen (InstancedMesh). Kleidung in gedeckten Farben, keine Farben der Seite.
 * Sie rücken mit eigener, gedrosselter Bildrate vor (wie die Autos, Traffic.ts) und nur, wenn die Kamera nah genug
 * ist; mit prefers-reduced-motion stehen sie. Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft
 * (docs/DECISIONS.md).
 */
import { Color, CylinderGeometry, InstancedMesh, MeshStandardMaterial, Object3D, SphereGeometry, type Scene, type Vector3 } from 'three';
import { FLAT, type HeightAt } from '../groundModel';
import { CLOTHES, PEOPLE, PEOPLE_DISTANCE, peopleCount, PeopleModel, peopleRadius, personPlace, SKINS } from '../people';
import type { QualityLevel } from '../quality';
import type { PathGraph } from '../route/graph';
import { trafficClock, type CarBody, type Walker } from '../traffic';

/** Dunkelblau, Grau, Beige, Schwarz, Braun, Jeansblau, Hellgrau, Oliv: gedeckt, kein Rot oder Grün der Seite */
const CLOTH = ['#2F3E5C', '#6F7480', '#B9AA8C', '#2A2C31', '#6B5443', '#4F6C8F', '#C9CCD2', '#5E6347'];
const SKIN = ['#F2C9A0', '#E0AC7E', '#B98058', '#7A4F35'];
/** Wie oft die Zahl der Menschen an die Uhr und den Blickpunkt angepasst wird (ms) */
const REFILL = 5000;
/** Rückt der Blickpunkt um mehr als diesen Teil des Umkreises weiter, wird sofort neu verteilt */
const JUMP = 0.5;
/** Ändert sich der Umkreis um mehr als diesen Teil, wird neu verteilt */
const ZOOM = 0.3;
/**
 * Maße der Figur in Metern: Rumpf bis zur Schulter, darauf der Kopf; zusammen 1,75 m wie ein Mensch, aber breiter
 * (Schultern 40 cm, unten 60 cm), sonst bleibt aus 200 m nur ein Strich von einem Pixel
 */
const TORSO = 1.4;
const HEAD = 0.19;

export class People {
  private model: PeopleModel | null = null;
  private height: HeightAt = FLAT;
  private readonly torsoGeometry = new CylinderGeometry(0.2, 0.3, TORSO, 6).translate(0, TORSO / 2, 0);
  private readonly headGeometry = new SphereGeometry(HEAD, 8, 6).translate(0, TORSO + HEAD - 0.03, 0);
  private readonly torsoMaterial = new MeshStandardMaterial({ roughness: 0.8 });
  private readonly headMaterial = new MeshStandardMaterial({ roughness: 0.7 });
  private readonly limit = Math.max(...Object.values(PEOPLE).map((p) => p.people));
  private readonly torsos = new InstancedMesh(this.torsoGeometry, this.torsoMaterial, this.limit);
  private readonly heads = new InstancedMesh(this.headGeometry, this.headMaterial, this.limit);
  private readonly dummy = new Object3D();
  private readonly color = new Color();
  private lastStep = -Infinity;
  private lastFill = -Infinity;
  private filledAt: { x: number; z: number; radius: number } | null = null;
  private shown = false;
  /** Wo die Figuren zuletzt gezeichnet wurden */
  private spots: Walker[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly reducedMotion: boolean,
  ) {
    for (const mesh of [this.torsos, this.heads]) {
      mesh.count = 0;
      // Die Figuren sind über die Stadt verteilt; die Hülle der Geometrie am Nullpunkt taugt nicht zum Aussortieren
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
    }
    this.torsos.castShadow = true;
    for (let k = 0; k < this.limit; k++) {
      this.torsos.setColorAt(k, this.color.set(CLOTH[k % CLOTHES] ?? '#6F7480'));
      this.heads.setColorAt(k, this.color.set(SKIN[k % SKINS] ?? '#E0AC7E'));
    }
  }

  /** Wegenetz aus osm/paths.bin */
  setPaths(graph: PathGraph): void {
    this.model = new PeopleModel(graph);
    this.lastFill = -Infinity;
    this.filledAt = null;
  }

  /** Boden (groundModel.ts): Die Figuren gehen darauf */
  setGround(height: HeightAt): void {
    this.height = height;
    this.lastStep = -Infinity;
  }

  /** Zahl der Menschen im Bild, für Tests (data-people am Canvas) */
  get count(): number {
    return this.shown ? this.torsos.count : 0;
  }

  /** Die Menschen im Bild als Punkte am Boden, für die Autos (webgl/Traffic.ts): Sie bremsen vor ihnen */
  get walkers(): readonly Walker[] {
    return this.shown ? this.spots : [];
  }

  /**
   * Menschen weiterrücken; true: es gibt ein neues Bild zu zeichnen. Weiter weg als PEOPLE_DISTANCE sind sie
   * unsichtbar und stehen. cars liefert die Autos im Bild; gefragt wird nur, wenn die Menschen weiterrücken.
   */
  update(time: number, now: Date, target: Vector3, distance: number, level: QualityLevel, cars: () => readonly CarBody[] = () => []): boolean {
    const model = this.model;
    if (model === null) {
      return false;
    }
    if (distance > PEOPLE_DISTANCE) {
      if (this.shown) {
        this.show(false);
        return true;
      }
      return false;
    }
    let changed = !this.shown;
    const stepping = !this.reducedMotion && time - this.lastStep >= 1000 / PEOPLE[level].fps;
    const radius = peopleRadius(distance);
    // Neu verteilen, wenn der Blickpunkt springt oder der Umkreis beim Zoomen deutlich wächst oder schrumpft
    const last = this.filledAt;
    const jumped = last === null || Math.hypot(target.x - last.x, target.z - last.z) > JUMP * radius || Math.abs(radius - last.radius) > ZOOM * last.radius;
    const refill = jumped || time - this.lastFill >= REFILL;
    if (!refill && !stepping) {
      return false;
    }
    if (refill) {
      const before = model.people.length;
      // Die Uhr von Schwabmünchen nur, wenn sie gebraucht wird (Intl kostet je Bild)
      const count = peopleCount(trafficClock(now), level, model.weightedKm(target.x, target.z, radius));
      // Beim ersten Mal und nach einem Sprung überall im Umkreis, sonst am Rand, damit niemand vor der Kamera auftaucht
      model.fill(count, target.x, target.z, !jumped, radius);
      this.lastFill = time;
      this.filledAt = { x: target.x, z: target.z, radius };
      changed = changed || jumped || model.people.length !== before;
    }
    if (stepping) {
      // Nach einer Pause (Tab im Hintergrund, Kamera weit weg) nicht in einem Satz über die Kreuzung springen
      const dt = Math.min(0.25, Math.max(0, (time - this.lastStep) / 1000));
      if (Number.isFinite(dt) && dt > 0 && this.lastStep > -Infinity) {
        model.step(dt, cars());
      }
      this.lastStep = time;
      changed = changed || model.people.length > 0;
    }
    if (changed) {
      this.place(model);
      this.show(true);
    }
    return changed;
  }

  private place(model: PeopleModel): void {
    this.spots = [];
    model.people.forEach((person, k) => {
      const place = personPlace(model.net, person, this.height);
      this.spots.push({ x: place.x, z: place.z });
      this.dummy.position.set(place.x, place.y, place.z);
      this.dummy.rotation.set(0, place.yaw, 0);
      this.dummy.scale.setScalar(person.size);
      this.dummy.updateMatrix();
      this.torsos.setMatrixAt(k, this.dummy.matrix);
      this.heads.setMatrixAt(k, this.dummy.matrix);
      this.torsos.setColorAt(k, this.color.set(CLOTH[person.clothes] ?? '#6F7480'));
      this.heads.setColorAt(k, this.color.set(SKIN[person.skin] ?? '#E0AC7E'));
    });
    for (const mesh of [this.torsos, this.heads]) {
      mesh.count = model.people.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor !== null) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private show(visible: boolean): void {
    this.shown = visible;
    this.torsos.visible = visible;
    this.heads.visible = visible;
  }

  dispose(): void {
    this.scene.remove(this.torsos, this.heads);
    this.torsos.dispose();
    this.heads.dispose();
    this.torsoGeometry.dispose();
    this.headGeometry.dispose();
    this.torsoMaterial.dispose();
    this.headMaterial.dispose();
  }
}
