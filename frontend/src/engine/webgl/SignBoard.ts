/**
 * Alle Schilder über der Stadt an einer Stelle (data/raw/schilder/AUFTRAG.md): Ortsschilder, „Mein Haus“, Züge,
 * Haltestellen, Ladesäulen, Filter „Orte“ und die Route melden hier ihre Schilder; welche stehen, rechnet
 * engine/signLayout.ts. Ein Schild steht nur mit data-sign="shown" (styles/app.css blendet alles andere in der Schicht
 * aus und nimmt es aus der Tab-Reihenfolge). Breite und Höhe misst die Tafel je Schild einmal und merkt sie sich; neu
 * nach geänderter Aufschrift, nach dem Laden der Schrift und nach einer anderen Fenstergröße. Je Bild wird kein Layout
 * ausgelesen. Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft (e2e/signs.spec.ts).
 */
import { Vector3, type Camera, type Object3D } from 'three';
import type { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { crowdLimit, hiddenUnder, layoutSigns, RANK, type Panel, type Placement, type Rect, type SignBox, type SignRequest } from '../signLayout';

export interface BoardSign {
  key: string;
  rank: number;
  /** Schild mit Aufschrift; steht nur zur Wahl, solange es sichtbar gestellt ist (Reichweite) */
  full: CSS2DObject | null;
  /** Kleines Zeichen als Ersatz, wenn das Schild keinen Platz hat */
  small?: CSS2DObject | null;
  /** Ändert sich mit der Aufschrift (Züge): Dann wird neu gemessen */
  version?: string;
}

const inScene = (object: Object3D): boolean => {
  for (let node: Object3D | null = object; node !== null; node = node.parent) {
    if (!node.visible) {
      return false;
    }
  }
  return true;
};

export class SignBoard {
  private sizes = new WeakMap<HTMLElement, { version: string; box: SignBox }>();
  private previous = new Map<string, Placement>();
  private shownElements = new Set<HTMLElement>();
  private blocked: readonly Rect[] = [];
  /** Vorübergehend offene Tafeln (Menü): Schilder darunter stehen nicht, zählen aber weiter mit */
  private passing: readonly Rect[] = [];
  private selected: string | null = null;
  private version = 0;
  private stamp = '';
  private readonly point = new Vector3();
  private readonly eye = new Vector3();
  /** Für Tests: wie viele Schilder stehen und wie oft gerechnet wurde */
  shown = 0;
  runs = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly camera: Camera,
  ) {
    root.addEventListener('focusin', this.touch);
    root.addEventListener('focusout', this.touch);
    // Mit der geladenen Schrift ändern sich die Breiten
    void document.fonts?.ready.then(this.resetSizes);
    document.fonts?.addEventListener?.('loadingdone', this.resetSizes);
  }

  /** Etwas an den Schildern hat sich geändert: beim nächsten Takt neu rechnen */
  readonly touch = (): void => {
    this.version += 1;
  };

  /** Größen neu messen (Schrift geladen, Fenster anders) */
  readonly resetSizes = (): void => {
    this.sizes = new WeakMap();
    this.touch();
  };

  /** Rechtecke der Tafeln und Knöpfe in Pixeln der Bühne */
  setBlocked(rects: readonly Panel[]): void {
    this.blocked = rects.filter((rect) => rect.passing !== true);
    this.passing = rects.filter((rect) => rect.passing === true);
    this.touch();
  }

  /** Schlüssel des gerade gewählten Schilds (offene Karte): höchster Rang */
  setSelected(key: string | null): void {
    if (key !== this.selected) {
      this.selected = key;
      this.touch();
    }
  }

  private measure(pending: { element: HTMLElement; version: string }[]): void {
    // Erst alle zeigen, dann alle lesen, dann zurückstellen: ein einziges Layout für alle neuen Schilder
    const displays = pending.map(({ element }) => {
      if (!element.isConnected) {
        this.root.append(element);
      }
      const display = element.style.display;
      element.style.display = '';
      return display;
    });
    pending.forEach(({ element, version }) => {
      const w = element.offsetWidth;
      const h = element.offsetHeight;
      if (w > 0 && h > 0) {
        const style = getComputedStyle(element);
        const left = Number.parseFloat(style.marginLeft) || 0;
        const top = Number.parseFloat(style.marginTop) || 0;
        // Der CSS2DRenderer setzt die Mitte des Elements auf den Bildpunkt; Ränder verschieben es davor
        this.sizes.set(element, { version, box: { w, h, ox: left - w / 2, oy: top - h / 2 } });
      }
    });
    pending.forEach(({ element }, index) => {
      element.style.display = displays[index] ?? '';
    });
  }

  /**
   * Rechnet neu, wenn sich Kamera (cameraKey), Schilder oder Tafeln geändert haben; sonst nichts. true, wenn gerechnet
   * wurde. Die Engine ruft höchstens zehnmal je Sekunde.
   */
  private cameraKey = '';

  update(cameraKey: string, width: number, height: number, signs: readonly BoardSign[]): boolean {
    const stamp = `${cameraKey}|${this.version}`;
    if (stamp === this.stamp) {
      return false;
    }
    this.stamp = stamp;
    const moving = cameraKey !== this.cameraKey;
    this.cameraKey = cameraKey;
    this.runs += 1;
    const wanted = signs.flatMap((sign) => {
      const full = sign.full !== null && inScene(sign.full) ? sign.full : null;
      const small = sign.small != null && inScene(sign.small) ? sign.small : null;
      return full === null && small === null ? [] : [{ sign, full, small }];
    });
    const pending: { element: HTMLElement; version: string }[] = [];
    for (const { sign, full, small } of wanted) {
      for (const object of [full, small]) {
        if (object !== null && this.sizes.get(object.element)?.version !== (sign.version ?? '')) {
          pending.push({ element: object.element, version: sign.version ?? '' });
        }
      }
    }
    if (pending.length > 0) {
      this.measure(pending);
    }
    this.camera.updateMatrixWorld();
    this.camera.getWorldPosition(this.eye);
    const active = document.activeElement;
    const requests: SignRequest[] = [];
    const points = new Map<string, { sx: number; sy: number }>();
    const objects = new Map<string, { full: CSS2DObject | null; small: CSS2DObject | null }>();
    for (const { sign, full, small } of wanted) {
      const anchor = full ?? small;
      if (anchor === null) {
        continue;
      }
      anchor.updateWorldMatrix(true, false);
      anchor.getWorldPosition(this.point);
      const depth = this.point.distanceTo(this.eye);
      this.point.project(this.camera);
      if (this.point.z < -1 || this.point.z > 1) {
        continue;
      }
      // Fokus hält genau die Form, in der er sitzt: Ein Wechsel von Zeichen zu Name nähme ihn der Tastatur weg
      const inFull = active !== null && (full?.element.contains(active) ?? false);
      const inSmall = active !== null && (small?.element.contains(active) ?? false);
      const fullBox = full === null || inSmall ? null : (this.sizes.get(full.element)?.box ?? null);
      const smallBox = small === null || inFull ? null : (this.sizes.get(small.element)?.box ?? null);
      if (fullBox === null && smallBox === null) {
        continue;
      }
      objects.set(sign.key, { full, small });
      requests.push({
        key: sign.key,
        rank: sign.key === this.selected ? RANK.own : sign.rank,
        sx: ((this.point.x + 1) / 2) * width,
        sy: ((1 - this.point.y) / 2) * height,
        depth,
        full: fullBox,
        small: smallBox,
        pinned: inFull || inSmall,
      });
      points.set(sign.key, { sx: ((this.point.x + 1) / 2) * width, sy: ((1 - this.point.y) / 2) * height });
    }
    this.previous = layoutSigns(requests, this.blocked, this.previous, { stage: { width, height }, crowd: { from: RANK.stop, max: crowdLimit(width, height), moving } });
    const covered = hiddenUnder(requests, this.previous, this.passing);
    const shown = new Set<HTMLElement>();
    for (const [key, placement] of this.previous) {
      const object = placement === null || covered.has(key) ? null : objects.get(key)?.[placement];
      if (object != null) {
        shown.add(object.element);
        // Ein neues Schild hat seinen Platz erst mit dem nächsten gezeichneten Bild (CSS2DRenderer). Lässt das auf
        // sich warten (Grafik beschäftigt), stünde es so lange oben links: deshalb hier schon an seinen Bildpunkt.
        const at = points.get(key);
        if (object.element.style.transform === '' && at !== undefined) {
          object.element.style.transform = `translate(-50%,-50%) translate(${at.sx}px,${at.sy}px)`;
        }
      }
    }
    for (const element of this.shownElements) {
      if (!shown.has(element)) {
        delete element.dataset['sign'];
      }
    }
    for (const element of shown) {
      if (element.dataset['sign'] !== 'shown') {
        element.dataset['sign'] = 'shown';
      }
    }
    this.shownElements = shown;
    this.shown = shown.size;
    return true;
  }

  dispose(): void {
    this.root.removeEventListener('focusin', this.touch);
    this.root.removeEventListener('focusout', this.touch);
    document.fonts?.removeEventListener?.('loadingdone', this.resetSizes);
  }
}
