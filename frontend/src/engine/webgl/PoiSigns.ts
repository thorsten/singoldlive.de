/**
 * Schilder des Filters „Orte“: kleine Etiketten mit Zeichen und Name als HTML über dem Canvas (CSS2DObject), also kein
 * einziger Zeichenaufruf. Offene hell, geschlossene gedämpft und mit „zu“, unbekannte mit „?“. Nahe Schilder fallen
 * zu einem zusammen („5 offen“), höchstens 40 stehen gleichzeitig; ein Tipp darauf zoomt hin. Was wohin gehört,
 * rechnet engine/poiSigns.ts. Dieses Modul lädt die Engine erst mit dem ersten Filter nach (eigenes Paket, nur Typen
 * aus three.js: CSS2DObject und Projektion reicht die Engine herein). Wie Engine.ts von der Abdeckung ausgenommen und
 * mit Playwright geprüft (e2e/places.spec.ts, docs/DECISIONS.md).
 */
import type { Scene } from 'three';
import type { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { clusterKey, clusterSigns, isBright, placesGroup, type Cluster, type GroupLabel, type PoiSignInput, type ScreenPoint } from '../poiSigns';
import { RANK } from '../signLayout';
import type { BoardSign } from './SignBoard';
import type { HeightAt } from '../route/draw';
import { CLUSTER_PX, MAX_SIGNS } from '../../places/config';

/** Höhe des Schilds über dem Boden (Meter): über Erdgeschoss und Bäumen, unter den Ortsschildern (16 m) */
const SIGN_HEIGHT = 9;

/** Knopf mit 44 px Höhe am Telefon (Trefferfläche), darin das sichtbare Etikett mit Spitze */
const BUTTON = 'pointer-events-auto -mt-[16px] flex items-end justify-center max-sm:min-h-11';
const BASE =
  'relative flex items-center gap-1 whitespace-nowrap rounded-lg py-0.5 pl-1 pr-2 text-xs font-bold shadow after:absolute after:left-1/2 after:top-full after:-ml-[4px] after:border-4 after:border-transparent after:content-[""]';
/** Offen: hell (Schrift der Tafel als Fläche) */
const BRIGHT = `${BASE} bg-panel-ink text-panel after:border-t-panel-ink`;
/** Zu oder unbekannt: dunkel und gedämpft, dazu das Wort */
const MUTED = `${BASE} bg-panel text-panel-soft after:border-t-panel`;
/** Ohne Öffnungszeiten (Briefkasten …): dunkel, Schrift hell */
const PLAIN = `${BASE} bg-panel text-panel-ink after:border-t-panel`;
const CHIP_BRIGHT = 'grid size-5 shrink-0 place-items-center rounded-[5px] bg-panel text-panel-ink';
const CHIP_DARK = 'grid size-5 shrink-0 place-items-center rounded-[5px] bg-panel-raise text-panel-ink';
const SUFFIX = 'rounded bg-panel-raise px-1 text-[11px] font-bold text-panel-ink';
const COUNT = 'grid h-5 min-w-5 shrink-0 place-items-center rounded-[5px] bg-panel px-1 text-panel-ink tabular-nums';

export interface PoiSignsHost {
  /** CSS2DObject um ein Element (die Engine hat three.js geladen) */
  object: (element: HTMLElement) => CSS2DObject;
  /** Bildpunkt eines Punkts der Szene; null hinter der Kamera oder weit außerhalb */
  project: (x: number, y: number, z: number) => { sx: number; sy: number } | null;
  /** Tipp auf ein einzelnes Schild */
  onPick: (sign: PoiSignInput) => void;
  /** Tipp auf eine Gruppe */
  onCluster: (members: readonly PoiSignInput[]) => void;
}

/** Lange Namen: am Schild höchstens 200 px (Telefon 150 px), dann „…“ (wie webgl/Landmarks.ts) */
const TEXT = 'block max-w-[200px] truncate max-sm:max-w-[150px]';

interface Shown {
  key: string;
  /** Schlüssel für die gemeinsame Rechnung (SignBoard): ein einzelner Ort trägt seine Nummer */
  board: string;
  object: CSS2DObject;
}

export class PoiSigns {
  private input: readonly PoiSignInput[] = [];
  private height: HeightAt = () => 0;
  private shown = new Map<string, Shown>();
  private lastCamera = '';
  private group: GroupLabel = placesGroup;
  /** Überblick: Platz eines Schilds statt des Kreises (clusterSigns) */
  private box: { x: number; y: number } | undefined;

  constructor(
    private readonly scene: Scene,
    private readonly host: PoiSignsHost,
  ) {}

  /** Neue Schilder (leer: keine); stellt sie beim nächsten update() */
  set(signs: readonly PoiSignInput[], height: HeightAt, group: GroupLabel = placesGroup, box?: { x: number; y: number }): void {
    this.input = signs;
    this.box = box;
    this.group = group;
    this.height = height;
    this.lastCamera = '';
  }

  /**
   * Gruppen nach dem aktuellen Blick neu bilden, wenn sich Kamera oder Eingabe geändert haben. camera: Schlüssel der
   * Kameralage (Engine). true, wenn sich am Bild etwas ändert.
   */
  update(camera: string): boolean {
    if (camera === this.lastCamera) {
      return false;
    }
    this.lastCamera = camera;
    const points: ScreenPoint[] = [];
    for (const sign of this.input) {
      const at = this.host.project(sign.x, this.height(sign.x, sign.z) + SIGN_HEIGHT, sign.z);
      if (at !== null) {
        points.push({ sign, ...at });
      }
    }
    const clusters = clusterSigns(points, CLUSTER_PX, MAX_SIGNS, this.box);
    const next = new Map<string, Shown>();
    let changed = false;
    for (const cluster of clusters) {
      const key = clusterKey(cluster, this.group);
      const existing = this.shown.get(key);
      if (existing !== undefined) {
        next.set(key, existing);
        this.shown.delete(key);
        continue;
      }
      next.set(key, { key, board: cluster.members.length === 1 ? `poi:${cluster.anchor.id}` : `poi:${key}`, object: this.create(cluster) });
      changed = true;
    }
    for (const old of this.shown.values()) {
      this.remove(old);
      changed = true;
    }
    this.shown = next;
    return changed;
  }

  private create(cluster: Cluster): CSS2DObject {
    const { anchor, members } = cluster;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = BUTTON;
    const visible = document.createElement('span');
    const chip = document.createElement('span');
    const text = document.createElement('span');
    if (members.length === 1) {
      button.dataset['poi'] = anchor.id;
      button.dataset['tone'] = anchor.tone;
      // Beginnt mit dem sichtbaren Text (axe: label-content-name-mismatch)
      button.setAttribute('aria-label', `${anchor.name}${anchor.suffix === null ? '' : ` ${anchor.suffix}`}, ${anchor.kind}, ${anchor.state}`);
      visible.className = isBright(anchor.tone) ? BRIGHT : anchor.tone === 'none' ? PLAIN : MUTED;
      chip.className = isBright(anchor.tone) ? CHIP_BRIGHT : CHIP_DARK;
      // Fester SVG-Text aus places/glyphs.ts, nie Daten aus OpenStreetMap
      chip.innerHTML = anchor.glyph;
      text.className = TEXT;
      text.textContent = anchor.name;
      button.title = anchor.name;
      visible.append(chip, ' ', text);
      if (anchor.suffix !== null) {
        const suffix = document.createElement('span');
        suffix.className = SUFFIX;
        suffix.textContent = anchor.suffix;
        // Leerzeichen dazwischen: Der sichtbare Text liest sich „Name zu“, wie der Name des Knopfs beginnt
        visible.append(' ', suffix);
      }
      button.addEventListener('click', () => this.host.onPick(anchor));
    } else {
      const label = this.group(members);
      button.dataset['poiCluster'] = String(members.length);
      // Für Tests: welche Orte in der Gruppe stecken
      button.dataset['members'] = members.map((member) => member.id).join(' ');
      button.setAttribute('aria-label', label.label);
      const bright = members.some((member) => isBright(member.tone));
      visible.className = bright ? BRIGHT : MUTED;
      if (label.count === null) {
        chip.className = bright ? CHIP_BRIGHT : CHIP_DARK;
        // Fester SVG-Text aus engine/overview.ts
        chip.innerHTML = label.glyph ?? '';
      } else {
        chip.className = COUNT;
        chip.textContent = label.count;
      }
      text.textContent = label.text;
      visible.append(chip, ' ', text);
      button.addEventListener('click', () => this.host.onCluster(members));
    }
    button.append(visible);
    const object = this.host.object(button);
    object.position.set(anchor.x, this.height(anchor.x, anchor.z) + SIGN_HEIGHT, anchor.z);
    this.scene.add(object);
    return object;
  }

  private remove(shown: Shown): void {
    shown.object.element.remove();
    this.scene.remove(shown.object);
  }

  /** Schilder für die gemeinsame Rechnung (SignBoard): Rang der offenen Ansicht */
  boardSigns(): BoardSign[] {
    return [...this.shown.values()].map((shown) => ({ key: shown.board, rank: RANK.view, full: shown.object }));
  }

  /** Zahl der Schilder, für Tests (data-poi-signs) */
  count(): number {
    return this.shown.size;
  }

  dispose(): void {
    for (const shown of this.shown.values()) {
      this.remove(shown);
    }
    this.shown.clear();
    this.input = [];
  }
}
