/**
 * Die Route in der Stadt: helles Band knapp über den Wegen (in Unterführungen gestrichelt), Schilder an Start und Ziel
 * und eine kleine Figur, die die Strecke einmal abläuft (nicht bei prefers-reduced-motion). Was wo liegt, rechnet
 * engine/route/draw.ts; hier wird nur gezeichnet. Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright
 * geprüft (docs/DECISIONS.md).
 */
import { BufferAttribute, BufferGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, type Scene } from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RANK } from '../signLayout';
import type { BoardSign } from './SignBoard';
import { routeBand, walkerAt, type HeightAt } from '../route/draw';
import type { RoutePoint } from '../route/router';

/** Was die Engine von einer Route braucht */
export interface EngineRoute {
  points: RoutePoint[];
  start: string;
  end: string;
}

const SIGN =
  'pointer-events-none relative -mt-[22px] whitespace-nowrap rounded-lg px-2.5 py-1 text-sm font-bold shadow bg-lime text-panel after:absolute after:left-1/2 after:top-full after:-ml-[5px] after:border-[5px] after:border-transparent after:border-t-lime after:content-[""]';

export class RouteLayer {
  private readonly group = new Group();
  private readonly solidMaterial = new MeshBasicMaterial({ color: '#F6FF8F', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  private readonly dashedMaterial = new MeshBasicMaterial({ color: '#F6FF8F', transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  private readonly walker = new Group();
  private readonly walkerParts: { geometry: BufferGeometry; material: MeshStandardMaterial }[] = [];
  private signs: CSS2DObject[] = [];
  private route: EngineRoute | null = null;
  private started = 0;
  private height: HeightAt = () => 0;

  constructor(
    private readonly scene: Scene,
    private readonly reducedMotion: boolean,
  ) {
    this.group.name = 'route';
    const body = new MeshStandardMaterial({ color: '#203057', roughness: 0.6 });
    const head = new MeshStandardMaterial({ color: '#F2C9A0', roughness: 0.6 });
    const torso = new CylinderGeometry(0.9, 1.1, 3.2, 10);
    const skull = new SphereGeometry(0.85, 12, 8);
    const torsoMesh = new Mesh(torso, body);
    torsoMesh.position.y = 1.6;
    const headMesh = new Mesh(skull, head);
    headMesh.position.y = 4;
    this.walker.add(torsoMesh, headMesh);
    this.walker.visible = false;
    this.walkerParts.push({ geometry: torso, material: body }, { geometry: skull, material: head });
    this.group.add(this.walker);
    this.scene.add(this.group);
  }

  /** Neue Route oder null; height ist der Boden (Gelände), ohne Gelände 0 */
  set(route: EngineRoute | null, height: HeightAt, now: number): void {
    this.clear();
    this.route = route;
    this.height = height;
    if (route === null) {
      return;
    }
    const band = routeBand(route.points, height);
    for (const [positions, material] of [
      [band.solid, this.solidMaterial],
      [band.dashed, this.dashedMaterial],
    ] as const) {
      if (positions.length === 0) {
        continue;
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(positions, 3));
      const mesh = new Mesh(geometry, material);
      mesh.renderOrder = 2;
      this.group.add(mesh);
    }
    const first = route.points[0];
    const last = route.points.at(-1);
    for (const [point, text, kind] of [
      [first, route.start, 'start'],
      [last, route.end, 'end'],
    ] as const) {
      if (point === undefined) {
        continue;
      }
      const element = document.createElement('div');
      element.className = SIGN;
      const label = document.createElement('span');
      label.className = 'block max-w-[200px] truncate max-sm:max-w-[150px]';
      label.textContent = text;
      element.append(label);
      element.title = text;
      element.dataset['route'] = kind;
      const sign = new CSS2DObject(element);
      sign.position.set(point.x, height(point.x, point.z) + 6, point.z);
      this.scene.add(sign);
      this.signs.push(sign);
    }
    this.started = now;
    this.walker.visible = !this.reducedMotion;
  }

  /** Figur weiterschieben; true, solange sie läuft (dann zeichnet die Engine jedes Bild) */
  update(now: number): boolean {
    if (this.route === null || !this.walker.visible) {
      return false;
    }
    const at = walkerAt(this.route.points, (now - this.started) / 1000, this.height);
    if (at === null) {
      this.walker.visible = false;
      return true;
    }
    this.walker.position.set(at.x, at.y + 0.4, at.z);
    this.walker.rotation.y = -at.angle;
    return true;
  }

  /** Start und Ziel für die gemeinsame Rechnung (SignBoard) */
  boardSigns(): BoardSign[] {
    return this.signs.map((sign) => ({ key: `route:${sign.element.dataset['route'] ?? ''}`, rank: RANK.own, full: sign, version: sign.element.textContent ?? '' }));
  }

  private clear(): void {
    for (const child of [...this.group.children]) {
      if (child instanceof Mesh && child.parent === this.group) {
        child.geometry.dispose();
        this.group.remove(child);
      }
    }
    for (const sign of this.signs) {
      sign.element.remove();
      this.scene.remove(sign);
    }
    this.signs = [];
    this.walker.visible = false;
  }

  dispose(): void {
    this.clear();
    this.solidMaterial.dispose();
    this.dashedMaterial.dispose();
    for (const part of this.walkerParts) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.scene.remove(this.group);
  }
}
