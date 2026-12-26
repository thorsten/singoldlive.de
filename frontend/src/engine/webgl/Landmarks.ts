/**
 * Ortsschilder und „Mein Haus“ als Knöpfe über der Stadt, wie in der Vorlage: dunkle Etiketten mit Spitze, „Mein Haus“
 * hellgrün. Ein Klick fliegt hin. Welche Schilder stehen, rechnet engine/landmarks.ts. Wie Engine.ts von der Abdeckung
 * ausgenommen und mit Playwright geprüft (docs/DECISIONS.md).
 */
import type { Scene, Vector3 } from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { houseView, type View } from '../camera';
import { HOME_HEIGHT, LANDMARKS, landmarkVisible, signPosition, type Landmark } from '../landmarks';
import { FLAT, type HeightAt } from '../groundModel';
import { RANK } from '../signLayout';
import type { BoardSign } from './SignBoard';

/** Etikett mit Spitze nach unten; die Spitze zeigt auf den Punkt (margin hebt das Etikett über ihn) */
const SIGN =
  'pointer-events-auto relative -mt-[22px] whitespace-nowrap rounded-lg px-2.5 py-1 text-sm font-bold shadow after:absolute after:left-1/2 after:top-full after:-ml-[5px] after:border-[5px] after:border-transparent after:content-[""]';
/** Lange Namen: am Schild höchstens 200 px (Telefon 150 px), dann „…“; der volle Name steht im Namen des Knopfs und als title */
export const SIGN_TEXT = 'block max-w-[200px] truncate max-sm:max-w-[150px]';
const DARK = `${SIGN} bg-panel text-panel-ink after:border-t-panel`;
const LIME = `${SIGN} bg-lime text-panel after:border-t-lime`;

interface Sign {
  landmark: Landmark;
  object: CSS2DObject;
}

export class Landmarks {
  private signs: Sign[];
  private places: Sign[] = [];
  private home: Sign | null = null;
  private height: HeightAt = FLAT;
  /** Ortsschilder, die gerade ein Schild des Filters „Orte“ ersetzt (ein Ort, ein Schild); ohne Filter leer */
  private replaced: ReadonlySet<number> = new Set();

  constructor(
    private readonly scene: Scene,
    private readonly fly: (view: View) => void,
    /** Klick auf „Mein Haus“: Die Seite öffnet die Hauskarte und fliegt selbst hin */
    private readonly onHome: (() => void) | null = null,
  ) {
    this.signs = LANDMARKS.map((landmark) => this.sign(landmark, landmark.name, DARK));
  }

  private sign(landmark: Landmark, text: string, className: string): Sign {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    const label = document.createElement('span');
    label.className = SIGN_TEXT;
    label.textContent = text;
    element.append(label);
    element.title = text;
    element.dataset['landmark'] = text;
    element.addEventListener('click', () => (text === 'Mein Haus' && this.onHome !== null ? this.onHome() : this.fly(landmark.view)));
    const object = new CSS2DObject(element);
    const at = signPosition(landmark, this.height);
    object.position.set(at.x, at.y, at.z);
    this.scene.add(object);
    return { landmark, object };
  }

  /** Boden (groundModel.ts): Schilder stehen ihre Höhe über ihm; stehende Schilder rücken mit */
  setGround(height: HeightAt): void {
    this.height = height;
    for (const sign of this.all()) {
      const at = signPosition(sign.landmark, height);
      sign.object.position.set(at.x, at.y, at.z);
    }
  }

  /** Orte aus places-osm.json (engine/landmarks.ts); ersetzt die bisherigen */
  setPlaces(places: readonly Landmark[]): void {
    for (const sign of this.places) {
      sign.object.element.remove();
      this.scene.remove(sign.object);
    }
    this.places = places.map((landmark) => this.sign(landmark, landmark.name, DARK));
  }

  /** Nummern aus places-osm.json, deren Schild weicht; eine leere Menge stellt alle wieder auf */
  replacePlaces(places: ReadonlySet<number>): void {
    this.replaced = places;
  }

  private all(): Sign[] {
    return [...this.signs, ...this.places, ...(this.home === null ? [] : [this.home])];
  }

  /** Gemerktes Haus aus dem localStorage; null nimmt das Schild weg */
  setHome(home: { x: number; z: number } | null): void {
    if (this.home !== null) {
      this.home.object.element.remove();
      this.scene.remove(this.home.object);
      this.home = null;
    }
    if (home !== null) {
      const landmark = { name: 'Mein Haus', x: home.x, y: HOME_HEIGHT, z: home.z, view: houseView(home.x, home.z), reach: 9000, rank: RANK.own };
      this.home = this.sign(landmark, 'Mein Haus', LIME);
    }
  }

  /** Schilder nach Abstand ein- und ausblenden; true, wenn sich etwas geändert hat */
  show(camera: Vector3): boolean {
    let changed = false;
    for (const sign of this.all()) {
      const place = sign.landmark.place;
      const visible = landmarkVisible({ ...sign.landmark, ...sign.object.position }, camera) && (place === undefined || !this.replaced.has(place));
      if (sign.object.visible !== visible) {
        sign.object.visible = visible;
        changed = true;
      }
    }
    return changed;
  }

  /** Alle Schilder für die gemeinsame Rechnung (SignBoard) */
  boardSigns(): BoardSign[] {
    return this.all().map((sign) => ({
      key: sign === this.home ? 'home' : `landmark:${sign.landmark.place ?? sign.landmark.name}`,
      rank: sign.landmark.rank,
      full: sign.object,
    }));
  }

  dispose(): void {
    for (const sign of this.all()) {
      sign.object.element.remove();
      this.scene.remove(sign.object);
    }
  }
}
