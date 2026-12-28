/**
 * Das Zeichen an der gewählten Stelle von „Wann habe ich Sonne?“: ein gelber Punkt mit dunklem Rand, immer etwa gleich
 * groß im Bild und nie verdeckt. Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft
 * (docs/DECISIONS.md).
 */
import { BackSide, Group, Mesh, MeshBasicMaterial, SphereGeometry, type PerspectiveCamera, type Scene } from 'three';
import type { Spot } from '../shade/day';

/** Radius des Punkts im Bild, CSS-Pixel */
const RADIUS = 8;

export class SunSpot {
  private readonly group = new Group();
  private readonly geometry = new SphereGeometry(1, 20, 14);
  private readonly dot = new MeshBasicMaterial({ color: '#FFD23F', depthTest: false, depthWrite: false, transparent: true });
  private readonly rim = new MeshBasicMaterial({ color: '#1B2440', depthTest: false, depthWrite: false, transparent: true, side: BackSide });

  constructor(private readonly scene: Scene) {
    this.group.name = 'sunspot';
    const rim = new Mesh(this.geometry, this.rim);
    rim.scale.setScalar(1.35);
    rim.renderOrder = 998;
    const dot = new Mesh(this.geometry, this.dot);
    dot.renderOrder = 999;
    this.group.add(rim, dot);
    this.group.visible = false;
    this.scene.add(this.group);
  }

  get shown(): boolean {
    return this.group.visible;
  }

  set(spot: Spot | null): void {
    this.group.visible = spot !== null;
    if (spot !== null) {
      this.group.position.set(spot.x, spot.y, spot.z);
    }
  }

  /** Größe nach dem Abstand zur Kamera: im Bild immer RADIUS Pixel */
  fit(camera: PerspectiveCamera, viewportHeight: number): void {
    if (!this.group.visible) {
      return;
    }
    const distance = camera.position.distanceTo(this.group.position);
    const perPixel = (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewportHeight);
    this.group.scale.setScalar(perPixel * RADIUS);
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.geometry.dispose();
    this.dot.dispose();
    this.rim.dispose();
  }
}
