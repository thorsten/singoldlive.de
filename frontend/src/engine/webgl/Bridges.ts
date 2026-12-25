/**
 * Bahnbrücken über Unterführungen zeichnen. Lage und Maße rechnet engine/bridges.ts; hier stehen nur Platte, Gleisbett,
 * Widerlager und Schienen als einfache Quader. Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft
 * (docs/DECISIONS.md).
 */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3, type Scene } from 'three';
import type { BridgeLayout } from '../bridges';

const UP = new Vector3(0, 1, 0);
/** Dicke der Widerlager längs des Gleises (Meter) */
const ABUTMENT = 1.6;

export class Bridges {
  private readonly group = new Group();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly materials = {
    concrete: new MeshStandardMaterial({ color: '#B9B6AE', roughness: 0.85 }),
    // Wie das Gleisbett der Kacheln (geometry/ground.ts, WAYS[7]) und ihre Schienen
    bed: new MeshStandardMaterial({ color: '#9C9184', roughness: 0.9 }),
    steel: new MeshStandardMaterial({ color: '#596073', roughness: 0.5 }),
  };

  constructor(
    private readonly scene: Scene,
    layouts: readonly BridgeLayout[],
  ) {
    for (const layout of layouts) {
      this.group.add(this.bridge(layout));
    }
    scene.add(this.group);
  }

  private part(material: MeshStandardMaterial, size: [number, number, number], at: [number, number, number]): Mesh {
    const mesh = new Mesh(this.box, material);
    mesh.scale.set(...size);
    mesh.position.set(...at);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private bridge(layout: BridgeLayout): Group {
    const bridge = new Group();
    bridge.position.set(layout.x, 0, layout.z);
    bridge.rotation.y = layout.yaw;
    const deck = layout.top - layout.bottom;
    // Platte, darauf ein dünnes Gleisbett (bündig mit dem Bett der Kacheln daneben)
    bridge.add(this.part(this.materials.concrete, [layout.length, deck - 0.05, layout.width], [0, layout.bottom + (deck - 0.05) / 2, 0]));
    bridge.add(this.part(this.materials.bed, [layout.length, 0.05, layout.width - 1.5], [0, layout.top - 0.025, 0]));
    // Widerlager an beiden Enden, bis in den Boden des Einschnitts
    const height = layout.bottom - layout.floor + 0.5;
    for (const end of [-1, 1]) {
      bridge.add(this.part(this.materials.concrete, [ABUTMENT, height, layout.width], [end * (layout.length / 2 - ABUTMENT / 2), layout.bottom - height / 2, 0]));
    }
    // Schienen in Weltlage (sie folgen dem Gleis, nicht der Platte)
    for (const [[x0, z0], [x1, z1]] of layout.rails) {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const rail = this.part(this.materials.steel, [length, 0.15, 0.3], [0, 0, 0]);
      rail.castShadow = false;
      rail.position.set((x0 + x1) / 2 - layout.x, layout.top + 0.2, (z0 + z1) / 2 - layout.z);
      // Erst in Plattenlage zurückdrehen, dann längs der Schiene
      rail.position.applyAxisAngle(UP, -layout.yaw);
      rail.rotation.y = -Math.atan2(z1 - z0, x1 - x0) - layout.yaw;
      bridge.add(rail);
    }
    return bridge;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.box.dispose();
    Object.values(this.materials).forEach((material) => material.dispose());
  }
}
