/**
 * Ladesäulen zeichnen (docs/PLAN.md 5.4). Farbe, Wort und Auto rechnet engine/charging.ts; hier stehen Säule, Kopf,
 * Auto und Schild. Das Schild mit dem Wort erscheint nur in der Nähe, damit die Übersicht nicht zugeschildert ist;
 * aus der Ferne steht stattdessen eine Stecknadel in der Farbe des Kopfes über der Säule (pinScale).
 * Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft (docs/DECISIONS.md).
 */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Scene, type Vector3 } from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { chargingMarkers, pinScale, type ChargingInput, type ChargingMarker } from '../charging';

/** Bis zu diesem Abstand der Kamera stehen Wörter an den Säulen */
const LABEL_DISTANCE = 450;

interface Site {
  group: Group;
  head: Mesh;
  pin: Group;
  car: Group;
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

  constructor(private readonly scene: Scene) {}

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

  /** Standorte aus /api/live; bei veralteten Daten alle grau */
  set(input: readonly ChargingInput[], stale: boolean): void {
    this.clear();
    this.sites = chargingMarkers(input, stale).map((marker) => {
      const group = new Group();
      group.position.set(marker.x, 0, marker.z);
      const head = this.mesh(this.head(marker.color), [1.3, 1, 1.3], [0, 4.6, 0]);
      group.add(this.mesh(this.pillar, [1, 4, 1], [0, 2, 0]), head);
      // Stecknadel für die Übersicht: Stab und Kopf, wachsen mit dem Abstand der Kamera (showLabels)
      const pin = new Group();
      pin.add(this.mesh(this.pillar, [0.5, 10, 0.5], [0, 5, 0]), this.mesh(this.head(marker.color), [3.5, 3.5, 3.5], [0, 11.75, 0]));
      pin.visible = false;
      group.add(pin);
      // Ein Auto davor heißt: belegt (wie im Entwurf), Lack neutral
      const car = new Group();
      car.add(this.mesh(this.carBody, [4.6, 1.1, 2], [0, 1, 0]), this.mesh(this.carGlass, [2.4, 0.95, 1.8], [-0.2, 1.95, 0]));
      car.position.set(0, 0, 3.2);
      car.visible = marker.car;
      group.add(car);
      const element = document.createElement('div');
      element.className =
        'relative -mt-[18px] whitespace-nowrap rounded-lg bg-panel px-2 py-0.5 text-xs font-bold text-panel-ink shadow after:absolute after:left-1/2 after:top-full after:-ml-[4px] after:border-4 after:border-transparent after:border-t-panel after:content-[""]';
      element.dataset['charging'] = marker.state;
      element.textContent = `Ladesäule: ${marker.word}`;
      const label = new CSS2DObject(element);
      // Nur Anzeige: Ziehen und Klicken gehen an die Stadt darunter
      element.style.pointerEvents = 'none';
      label.position.set(0, 7.5, 0);
      group.add(label);
      this.scene.add(group);
      return { group, head, pin, car, label, marker };
    });
  }

  /** Wörter nur in der Nähe der Kamera, Stecknadeln nur aus der Ferne; true, wenn sich am Bild etwas ändert */
  showLabels(camera: Vector3): boolean {
    let changed = false;
    for (const site of this.sites) {
      const distance = Math.hypot(camera.x - site.marker.x, camera.y, camera.z - site.marker.z);
      const near = distance < LABEL_DISTANCE;
      if (site.label.visible !== near) {
        site.label.visible = near;
        changed = true;
      }
      const scale = pinScale(distance);
      if (Math.abs(site.pin.scale.x - scale) > 0.02 || site.pin.visible !== scale > 0) {
        site.pin.scale.setScalar(Math.max(scale, 0.001));
        site.pin.visible = scale > 0;
        changed = true;
      }
    }
    return changed;
  }

  private clear(): void {
    for (const site of this.sites) {
      site.label.element.remove();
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
