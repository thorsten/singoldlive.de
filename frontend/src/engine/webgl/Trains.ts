/**
 * Züge zeichnen (docs/PLAN.md 5.2). Was wann wo fährt, rechnet engine/trains.ts; hier stehen nur Wagen und Schilder.
 * Lackierung neutral, ohne Logos; Schilder (CSS2DObject, gezeichnet vom CSS2DRenderer der Engine) nennen Zugart, Ziel
 * und Verspätung. Wie Engine.ts von der Abdeckung
 * ausgenommen und mit Playwright geprüft (docs/DECISIONS.md).
 */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Scene } from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RANK } from '../signLayout';
import type { BoardSign } from './SignBoard';
import { CAR, CARS, carPlacement, LABEL_LIFT, SIGN_LIFT, STATION, trainLabel, trainPosition, trainStates, type Route, type Track, type TrainDeparture, type TrainState } from '../trains';
import { FLAT, type HeightAt } from '../groundModel';

interface TrackParts {
  route: Route;
  halt: number;
  train: Group;
  cars: Group[];
  label: CSS2DObject;
  sign: CSS2DObject;
}

function labelElement(className: string): HTMLDivElement {
  const element = document.createElement('div');
  element.className = className;
  element.dataset['train'] = '';
  return element;
}

export class Trains {
  private readonly tracks: Record<Track, TrackParts>;
  private readonly geometry = new BoxGeometry(1, 1, 1);
  private readonly materials = {
    body: new MeshStandardMaterial({ color: '#EEF0F4', roughness: 0.4 }),
    stripe: new MeshStandardMaterial({ color: '#7A8294', roughness: 0.4 }),
    roof: new MeshStandardMaterial({ color: '#C4CBDA', roughness: 0.5 }),
    windows: new MeshStandardMaterial({ color: '#26335A', roughness: 0.3, emissive: '#FFC55A', emissiveIntensity: 0 }),
  };
  private departures: TrainDeparture[] = [];
  private stale = true;
  /** Was zuletzt zu sehen war; ändert es sich, braucht es ein neues Bild */
  private shown = '';

  constructor(
    private readonly scene: Scene,
    routes: Record<Track, Route>,
    private readonly reducedMotion: boolean,
    /** Gleishöhe (groundModel.ts trackHeight); flach: 0 */
    private readonly height: HeightAt = FLAT,
  ) {
    this.tracks = { east: this.track(routes.east), west: this.track(routes.west) };
  }

  private car(): Group {
    const car = new Group();
    const box = (material: MeshStandardMaterial, length: number, height: number, width: number, y: number, x = 0) => {
      const mesh = new Mesh(this.geometry, material);
      mesh.scale.set(length, height, width);
      mesh.position.set(x, y, 0);
      mesh.castShadow = material !== this.materials.windows;
      car.add(mesh);
    };
    box(this.materials.stripe, 18.4, 1.1, 3.1, 1.75);
    box(this.materials.body, 18.4, 2.5, 3.1, 3.5);
    box(this.materials.windows, 16.2, 1.05, 3.2, 3.85);
    box(this.materials.roof, 17.6, 0.4, 2.6, 4.9);
    return car;
  }

  private track(route: Route): TrackParts {
    const train = new Group();
    const cars = Array.from({ length: CARS }, () => this.car());
    train.add(...cars);
    train.visible = false;
    this.scene.add(train);
    const label = new CSS2DObject(
      labelElement(
        'relative -mt-[22px] whitespace-nowrap rounded-lg bg-train px-2.5 py-1 text-sm font-bold text-panel shadow after:absolute after:left-1/2 after:top-full after:-ml-[5px] after:border-[5px] after:border-transparent after:border-t-train after:content-[""]',
      ),
    );
    const sign = new CSS2DObject(
      labelElement(
        'relative -mt-[22px] whitespace-nowrap rounded-lg bg-problem px-2.5 py-1 text-sm font-bold text-white shadow after:absolute after:left-1/2 after:top-full after:-ml-[5px] after:border-[5px] after:border-transparent after:border-t-problem after:content-[""]',
      ),
    );
    label.visible = false;
    sign.visible = false;
    // Nur Anzeige: Ziehen und Klicken gehen an die Stadt darunter
    label.element.style.pointerEvents = 'none';
    sign.element.style.pointerEvents = 'none';
    this.scene.add(label, sign);
    // Die Spitze hält so, dass die Zugmitte am Bahnhof steht (sonst ragt der Zug nach Süden über den Bahnsteig hinaus)
    const middle = route.nearest(STATION.x, STATION.z);
    const halt = middle + (CARS * CAR) / 2;
    const stop = route.pointAt(middle);
    sign.position.set(stop.x, this.height(stop.x, stop.z) + SIGN_LIFT, stop.z);
    return { route, halt, train, cars, label, sign };
  }

  /** Abfahrten aus /api/live; bei veralteten Daten fährt nichts */
  set(departures: TrainDeparture[], stale: boolean): void {
    this.departures = departures;
    this.stale = stale;
  }

  /** Nachtlicht in den Fenstern wie bei den Häusern */
  setGlow(glow: number): void {
    this.materials.windows.emissiveIntensity = glow;
  }

  /**
   * Stellt alle Züge auf den Zeitpunkt. moving: einer fährt, also jedes Bild zeichnen; changed: ein Zug oder Schild ist
   * erschienen, verschwunden oder anders beschriftet.
   */
  update(now: Date): { moving: boolean; changed: boolean } {
    const states = trainStates(this.departures, now, this.stale);
    let moving = false;
    for (const track of ['east', 'west'] as const) {
      const state = states.find((s) => s.track === track);
      moving = this.place(this.tracks[track], state) || moving;
    }
    const shown = Object.values(this.tracks)
      .map((parts) => `${parts.train.visible}|${parts.sign.visible}|${parts.label.element.textContent}|${parts.sign.element.textContent}`)
      .join(';');
    const changed = shown !== this.shown;
    this.shown = shown;
    return { moving, changed };
  }

  private place(parts: TrackParts, state: TrainState | undefined): boolean {
    parts.sign.visible = state?.canceled === true;
    if (state?.canceled === true) {
      const { title } = trainLabel(state.departure);
      parts.sign.element.textContent = `${title} fällt aus`;
    }
    const front = state === undefined ? null : trainPosition(state, parts.halt, parts.route.length, this.reducedMotion);
    parts.train.visible = front !== null;
    parts.label.visible = front !== null;
    if (front === null || state === undefined) {
      return false;
    }
    parts.cars.forEach((car, index) => {
      const middle = front - CAR / 2 - index * CAR;
      const place = carPlacement(parts.route, middle, this.height);
      car.position.set(place.x, place.y, place.z);
      // Erst um die Hochachse, dann geneigt entlang der Fahrt (Wagen liegen längs der x-Achse)
      car.rotation.set(0, place.yaw, place.pitch, 'YXZ');
      car.visible = middle > 0 && middle < parts.route.length;
    });
    const second = parts.cars[1] ?? parts.cars[0];
    if (second !== undefined) {
      parts.label.position.set(second.position.x, second.position.y - 0.2 + LABEL_LIFT, second.position.z);
    }
    const { title, delay } = trainLabel(state.departure);
    const text = `${title} · ${delay}`;
    if (parts.label.element.textContent !== text) {
      parts.label.element.textContent = text;
    }
    return state.phase !== 'standing' && !this.reducedMotion;
  }

  /** Schilder für die gemeinsame Rechnung (SignBoard); die Aufschrift ändert sich, also wird neu gemessen */
  boardSigns(): BoardSign[] {
    return (['east', 'west'] as const).flatMap((track) => {
      const parts = this.tracks[track];
      return [
        { key: `train:${track}`, rank: RANK.train, full: parts.label, version: parts.label.element.textContent ?? '' },
        { key: `cancel:${track}`, rank: RANK.train, full: parts.sign, version: parts.sign.element.textContent ?? '' },
      ];
    });
  }

  dispose(): void {
    for (const parts of Object.values(this.tracks)) {
      this.scene.remove(parts.train, parts.label, parts.sign);
    }
    this.geometry.dispose();
    Object.values(this.materials).forEach((material) => material.dispose());
  }
}
