/**
 * Ladesäulen zeichnen (docs/PLAN.md 5.4). Farbe, Wort, Form und Auto rechnet engine/charging.ts; hier stehen Säule,
 * Kopf, Auto und Schild. Das Schild mit dem Wort erscheint nur in der Nähe, damit die Übersicht nicht zugeschildert ist;
 * aus der Ferne steht stattdessen ein kleines Zeichen in der Farbe des Kopfes (chargingSign), auf dem Bildschirm immer
 * gleich groß. Schild, Zeichen und Säule lassen sich anklicken: onPick meldet den Standort.
 * Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft (docs/DECISIONS.md).
 */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, type Scene, type Vector3 } from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { chargingMarkers, chargingSign, DOT_LIFT, LABEL_LIFT, type ChargingInput, type ChargingMarker, type ChargingShape } from '../charging';
import { FLAT, type HeightAt } from '../groundModel';
import { RANK } from '../signLayout';
import type { BoardSign } from './SignBoard';

const LABEL =
  'pointer-events-auto relative -mt-[18px] whitespace-nowrap rounded-lg bg-panel px-2 py-0.5 text-xs font-bold text-panel-ink shadow after:absolute after:left-1/2 after:top-full after:-ml-[4px] after:border-4 after:border-transparent after:border-t-panel after:content-[""]';
/** Knopf 28 px (Ziel für Finger und Maus), darin das Zeichen mit 14 px */
const DOT = 'pointer-events-auto grid size-7 place-items-center rounded-full';
const SHAPE: Record<ChargingShape, string> = {
  circle: 'size-3.5 rounded-full border-2 border-white shadow',
  square: 'size-3.5 rounded-[3px] border-2 border-white shadow',
  ring: 'size-3.5 rounded-full border-[3px] bg-panel shadow',
};

interface Site {
  group: Group;
  /** Säule und Kopf, für den Klick im Bild */
  solid: Mesh[];
  dot: CSS2DObject;
  label: CSS2DObject;
  marker: ChargingMarker;
}

export class Charging {
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly pillar = new MeshStandardMaterial({ color: '#F4F6FB', roughness: 0.5 });
  private readonly carBody = new MeshStandardMaterial({ color: '#9AA5BD', roughness: 0.35 });
  private readonly carGlass = new MeshStandardMaterial({ color: '#33456B', roughness: 0.2 });
  private readonly heads = new Map<string, MeshStandardMaterial>();
  private sites: Site[] = [];
  private input: { sites: readonly ChargingInput[]; stale: boolean } = { sites: [], stale: true };
  private height: HeightAt = FLAT;
  /** Der Überblick „Ladesäulen“ ist offen: Dann stehen dessen Schilder, die eigenen weichen */
  private overview = false;

  /** onPick: Standort angeklickt; far heißt über das Zeichen der Übersicht (dann fliegt die Stadt hin) */
  constructor(
    private readonly scene: Scene,
    private readonly onPick: (marker: ChargingMarker, far: boolean) => void,
  ) {}

  private head(color: string): MeshStandardMaterial {
    let material = this.heads.get(color);
    if (material === undefined) {
      material = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.4 });
      this.heads.set(color, material);
    }
    return material;
  }

  private mesh(material: MeshStandardMaterial, size: [number, number, number], at: [number, number, number]): Mesh {
    const mesh = new Mesh(this.box, material);
    mesh.scale.set(...size);
    mesh.position.set(...at);
    mesh.castShadow = true;
    return mesh;
  }

  /** Boden (groundModel.ts): Säulen stehen darauf; stehende Säulen rücken mit */
  setGround(height: HeightAt): void {
    this.height = height;
    this.set(this.input.sites, this.input.stale);
  }

  /** Standorte aus /api/live; bei veralteten Daten alle grau */
  set(input: readonly ChargingInput[], stale: boolean): void {
    this.clear();
    this.input = { sites: input, stale };
    this.sites = chargingMarkers(input, stale, this.height).map((marker) => {
      const group = new Group();
      group.position.set(marker.x, marker.y, marker.z);
      const solid = [this.mesh(this.pillar, [1, 4, 1], [0, 2, 0]), this.mesh(this.head(marker.color), [1.3, 1, 1.3], [0, 4.6, 0])];
      group.add(...solid);
      // Ein Auto davor heißt: belegt (wie im Entwurf), Lack neutral
      const car = new Group();
      car.add(this.mesh(this.carBody, [4.6, 1.1, 2], [0, 1, 0]), this.mesh(this.carGlass, [2.4, 0.95, 1.8], [-0.2, 1.95, 0]));
      car.position.set(0, 0, 3.2);
      car.visible = marker.car;
      group.add(car);
      // Nähe: Schild mit dem Wort
      const element = document.createElement('button');
      element.type = 'button';
      element.className = LABEL;
      element.dataset['charging'] = marker.state;
      element.textContent = `Ladesäule: ${marker.word}`;
      element.addEventListener('click', () => this.onPick(marker, false));
      const label = new CSS2DObject(element);
      label.position.set(0, LABEL_LIFT, 0);
      group.add(label);
      // Übersicht: kleines Zeichen, Form je Status
      const button = document.createElement('button');
      button.type = 'button';
      button.className = DOT;
      button.dataset['chargingDot'] = marker.state;
      button.setAttribute('aria-label', marker.title);
      button.title = marker.title;
      const shape = document.createElement('span');
      shape.className = SHAPE[marker.shape];
      shape.style[marker.shape === 'ring' ? 'borderColor' : 'backgroundColor'] = marker.color;
      button.append(shape);
      button.addEventListener('click', () => this.onPick(marker, true));
      const dot = new CSS2DObject(button);
      dot.position.set(0, DOT_LIFT, 0);
      group.add(dot);
      this.scene.add(group);
      return { group, solid, dot, label, marker };
    });
  }

  /** Schilder des Überblicks ersetzen die eigenen (true) oder nicht mehr (false) */
  setOverview(overview: boolean): void {
    this.overview = overview;
  }

  /** Schilder für die gemeinsame Rechnung (SignBoard): Wort, ersatzweise das Zeichen */
  boardSigns(): BoardSign[] {
    return this.sites.map((site) => ({ key: `charging:${site.marker.id}`, rank: RANK.stop, full: site.label, small: site.dot }));
  }

  /** Wörter nur in der Nähe der Kamera zur Wahl, das Zeichen immer; true, wenn sich etwas ändert */
  showLabels(camera: Vector3): boolean {
    let changed = false;
    for (const site of this.sites) {
      const near = !this.overview && chargingSign(Math.hypot(camera.x - site.marker.x, camera.y - site.marker.y, camera.z - site.marker.z)) === 'label' || (!this.overview && site.label.element.contains(document.activeElement));
      // Das Wort mit Fokus bleibt auch aus der Ferne. Das Zeichen bleibt zur Wahl: Hat das Wort keinen Platz, steht es an seiner Stelle (SignBoard)
      if (site.label.visible !== near || site.dot.visible === this.overview) {
        site.label.visible = near;
        site.dot.visible = !this.overview;
        changed = true;
      }
    }
    return changed;
  }

  /** Säulen und Köpfe für den Klick im Bild (Engine.pickAt) */
  solids(): Mesh[] {
    return this.sites.flatMap((site) => site.solid);
  }

  /** Standort, zu dem eine getroffene Säule gehört */
  markerOf(object: Object3D): ChargingMarker | null {
    return this.sites.find((site) => site.solid.includes(object as Mesh))?.marker ?? null;
  }

  private clear(): void {
    for (const site of this.sites) {
      site.label.element.remove();
      site.dot.element.remove();
      this.scene.remove(site.group);
    }
    this.sites = [];
  }

  dispose(): void {
    this.clear();
    this.box.dispose();
    [this.pillar, this.carBody, this.carGlass, ...this.heads.values()].forEach((material) => material.dispose());
  }
}
