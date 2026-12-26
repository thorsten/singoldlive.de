/**
 * Bushaltestellen zeichnen: je Haltestelle ein dünner Mast mit quadratischem Schild in der Farbe der Züge
 * (--sg-train), alle Masten zusammen in zwei Zeichenaufrufen (InstancedMesh für Mast und Schild). Darüber steht in der
 * Nähe der Name mit einem neutralen Bus-Zeichen, aus der Ferne nur das Zeichen (stopSign); beide sind Knöpfe mit
 * mindestens 44 px Trefferfläche am Telefon. Kein Logo von AVV, AktiVVo oder Busunternehmen. Von Ladesäulen
 * unterscheidet sich das auch ohne Farbe: dünner Mast mit flachem Schild statt weißer Säule, Bus-Zeichen statt Kreis,
 * Quadrat oder Ring. Rechnen steckt in engine/busStops.ts. Wie Engine.ts von der Abdeckung ausgenommen und mit
 * Playwright geprüft (docs/DECISIONS.md).
 */
import { BoxGeometry, CylinderGeometry, InstancedMesh, MeshStandardMaterial, Object3D, type Scene, type Vector3 } from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { MAST, nameShownElsewhere, stopSign, type BusStop } from '../busStops';
import { LANDMARKS } from '../landmarks';
import type { HeightAt } from '../route/draw';
import { RANK } from '../signLayout';
import type { BoardSign } from './SignBoard';
import { SIGN_TEXT } from './Landmarks';

const TRAIN = '#FFC94D';
/** Neutrales Bus-Zeichen (Vorderansicht), Körper in der Schriftfarbe, Scheibe und Lampen in der Farbe des Chips */
const BUS_ICON =
  '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="17" rx="3" fill="currentColor"/><rect x="6.5" y="4.5" width="11" height="7" rx="1.2" fill="var(--sg-train)"/><circle cx="8" cy="15.5" r="1.4" fill="var(--sg-train)"/><circle cx="16" cy="15.5" r="1.4" fill="var(--sg-train)"/><rect x="5.5" y="19" width="3.5" height="3" rx="1" fill="currentColor"/><rect x="15" y="19" width="3.5" height="3" rx="1" fill="currentColor"/></svg>';
/** Gelber Chip mit dem Bus, wie das Schild am Mast */
const CHIP = 'grid size-5 shrink-0 place-items-center rounded-[5px] bg-train text-panel';
/** Knopf mit 44 px Höhe am Telefon (Trefferfläche), darin das sichtbare Etikett mit Spitze */
const LABEL_BUTTON = 'pointer-events-auto -mt-[16px] flex items-end justify-center max-sm:min-h-11';
const LABEL =
  'relative flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-panel py-0.5 pl-1 pr-2 text-xs font-bold text-panel-ink shadow after:absolute after:left-1/2 after:top-full after:-ml-[4px] after:border-4 after:border-transparent after:border-t-panel after:content-[""]';
/** Knopf 44 px am Telefon, 32 px sonst, darin der Chip */
const ICON_BUTTON = 'pointer-events-auto grid size-8 place-items-center rounded-full max-sm:size-11';

interface Sign {
  stop: BusStop;
  label: CSS2DObject;
  icon: CSS2DObject;
}

export class BusStops {
  private readonly pole = new CylinderGeometry(MAST.radius, MAST.radius, 1, 6);
  private readonly plate = new BoxGeometry(1, 1, 0.08);
  private readonly steel = new MeshStandardMaterial({ color: '#8C93A3', roughness: 0.5, metalness: 0.4 });
  private readonly sign = new MeshStandardMaterial({ color: TRAIN, emissive: TRAIN, emissiveIntensity: 0.35, roughness: 0.5 });
  private poles: InstancedMesh | null = null;
  private plates: InstancedMesh | null = null;
  private signs: Sign[] = [];

  /** onPick: Haltestelle angeklickt; far heißt über das Zeichen der Übersicht (dann fliegt die Stadt hin) */
  constructor(
    private readonly scene: Scene,
    private readonly onPick: (stop: BusStop, far: boolean) => void,
  ) {}

  /** Haltestellen mit Schild; height liefert den Boden (Gelände oder 0) */
  set(stops: readonly BusStop[], height: HeightAt): void {
    this.clear();
    if (stops.length === 0) {
      return;
    }
    this.poles = new InstancedMesh(this.pole, this.steel, stops.length);
    this.plates = new InstancedMesh(this.plate, this.sign, stops.length);
    const place = new Object3D();
    stops.forEach((stop, index) => {
      const ground = height(stop.x, stop.z);
      place.position.set(stop.x, ground + MAST.height / 2, stop.z);
      place.scale.set(1, MAST.height, 1);
      place.updateMatrix();
      this.poles?.setMatrixAt(index, place.matrix);
      place.position.set(stop.x, ground + MAST.height + MAST.plate / 2, stop.z);
      place.scale.set(MAST.plate, MAST.plate, 1);
      place.updateMatrix();
      this.plates?.setMatrixAt(index, place.matrix);
      this.signs.push(this.html(stop, ground));
    });
    for (const mesh of [this.poles, this.plates]) {
      mesh.castShadow = true;
      mesh.computeBoundingSphere();
      mesh.userData['busStops'] = true;
      this.scene.add(mesh);
    }
  }

  private html(stop: BusStop, ground: number): Sign {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = LABEL_BUTTON;
    button.dataset['busStop'] = stop.id;
    button.setAttribute('aria-label', `Bushaltestelle ${stop.name}`);
    const visible = document.createElement('span');
    visible.className = LABEL;
    const chip = document.createElement('span');
    chip.className = CHIP;
    chip.innerHTML = BUS_ICON;
    // Am Bahnhof steht der Name schon auf dem festen Schild: nur das Zeichen
    if (nameShownElsewhere(stop, LANDMARKS)) {
      visible.className = `${LABEL} !px-1`;
      // Seitlich versetzt (der Rand zählt in der Rechnung der Schilder mit): Sonst läge es unter dem festen Schild
      button.className = `${LABEL_BUTTON} -ml-16`;
      visible.append(chip);
    } else {
      const text = document.createElement('span');
      text.className = SIGN_TEXT;
      text.textContent = stop.name;
      button.title = `Bushaltestelle ${stop.name}`;
      visible.append(chip, text);
    }
    button.append(visible);
    button.addEventListener('click', () => this.onPick(stop, false));
    const label = new CSS2DObject(button);
    label.position.set(stop.x, ground + MAST.height + MAST.plate + 1.2, stop.z);
    this.scene.add(label);

    const iconButton = document.createElement('button');
    iconButton.type = 'button';
    iconButton.className = ICON_BUTTON;
    iconButton.dataset['busStopIcon'] = stop.id;
    iconButton.setAttribute('aria-label', `Bushaltestelle ${stop.name}`);
    iconButton.title = `Bushaltestelle ${stop.name}`;
    const iconChip = document.createElement('span');
    iconChip.className = `${CHIP} shadow ring-2 ring-panel`;
    iconChip.innerHTML = BUS_ICON;
    iconButton.append(iconChip);
    iconButton.addEventListener('click', () => this.onPick(stop, true));
    const icon = new CSS2DObject(iconButton);
    icon.position.set(stop.x, ground + MAST.height + MAST.plate, stop.z);
    this.scene.add(icon);
    return { stop, label, icon };
  }

  /** Namen nur in der Nähe zur Wahl, das Zeichen immer; true, wenn sich etwas ändert */
  show(camera: Vector3): boolean {
    let changed = false;
    for (const sign of this.signs) {
      const near = stopSign(Math.hypot(camera.x - sign.stop.x, camera.y, camera.z - sign.stop.z), sign.label.visible ? 'label' : 'icon') === 'label' || sign.label.element.contains(document.activeElement);
      // Ein Name mit Fokus bleibt auch aus der Ferne: Sonst verlöre die Tastatur ihn beim Hinauszoomen
      // Das Zeichen bleibt zur Wahl: Hat der Name keinen Platz, steht es an seiner Stelle (SignBoard)
      if (sign.label.visible !== near) {
        sign.label.visible = near;
        changed = true;
      }
    }
    return changed;
  }

  /** Schilder für die gemeinsame Rechnung (SignBoard): Name, ersatzweise das Zeichen */
  boardSigns(): BoardSign[] {
    return this.signs.map((sign) => ({ key: `stop:${sign.stop.id}`, rank: RANK.stop, full: sign.label, small: sign.icon }));
  }

  /** Masten und Schilder für den Klick im Bild (Engine.pickAt) */
  solids(): InstancedMesh[] {
    return [this.poles, this.plates].filter((mesh): mesh is InstancedMesh => mesh !== null);
  }

  /** Haltestelle zu einem Treffer auf Mast oder Schild */
  stopOf(object: Object3D, instanceId: number | undefined): BusStop | null {
    if (instanceId === undefined || (object !== this.poles && object !== this.plates)) {
      return null;
    }
    return this.signs[instanceId]?.stop ?? null;
  }

  /** Zahl der Zeichenaufrufe aller Masten (für die Prüfung: höchstens zwei) */
  drawCalls(): number {
    return this.solids().length;
  }

  private clear(): void {
    for (const sign of this.signs) {
      sign.label.element.remove();
      sign.icon.element.remove();
      this.scene.remove(sign.label, sign.icon);
    }
    this.signs = [];
    for (const mesh of this.solids()) {
      this.scene.remove(mesh);
      mesh.dispose();
    }
    this.poles = null;
    this.plates = null;
  }

  dispose(): void {
    this.clear();
    this.pole.dispose();
    this.plate.dispose();
    this.steel.dispose();
    this.sign.dispose();
  }
}
