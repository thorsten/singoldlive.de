/**
 * Die 3D-Stadt (docs/PLAN.md Phase 3). Dünner WebGL-Teil: Alles Rechnen steckt in reinen, getesteten Modulen
 * (decode, geometry, camera, quality, sun, tilePlan); hier wird nur gezeichnet. Von der Abdeckung ausgenommen und mit
 * Playwright geprüft (docs/DECISIONS.md).
 */
import { CAPTURE_DONE, CAPTURE_REQUEST } from '../../report/images';
import { fitSize, IMAGE_MAX_EDGE } from '../../report/report';
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  CylinderGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MOUSE,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Sphere,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { BOUNDS, LIMITS, applyKey, cameraLift, easeInOutCubic, cameraPosition, clampView, coveredShare, fitDistance, flight, focusAlongView, framedView, houseView, keyCommand, onGround, startView, targetCorrection, tileCentre, tileRadius, viewAt, type Flight, type Insets, type View } from '../camera';
import { tourFrom, tourView } from '../tour';
import type { MeshData } from '../geometry/meshBuilder';
import type { TileGeometry } from '../geometry/tileGeometry';
import { TREE_STRIDE } from '../trees';
import { coarseCrown, fineCrown } from '../crowns';
import { decodeTile } from '../decode';
import { pickBuilding } from '../pick';
import { loadRoads } from '../traffic';
import { trackRoutes, type TrainDeparture } from '../trains';
import { Trains } from './Trains';
import { People } from './People';
import { Traffic } from './Traffic';
import { Bridges } from './Bridges';
import { bridgeLayouts } from '../bridges';
import { Charging } from './Charging';
import { BusStops } from './BusStops';
import { loadBusStops } from '../busStops';
import { Landmarks } from './Landmarks';
import { RouteLayer, type EngineRoute } from './RouteLayer';
import { routeView } from '../route/draw';
import { loadPaths } from '../route/graph';
import { PEOPLE_DISTANCE } from '../people';
import { FLAT, groundAt, groundFromFiles, plateMesh, trackHeight, type Ground, type HeightAt } from '../groundModel';
import { placeLandmarks, type PlacesFile } from '../landmarks';
import { canZoomCloser, clusterView, replacedPlaces, type GroupLabel, type PoiSignInput } from '../poiSigns';
import { SignBoard } from './SignBoard';
import { largestFreeRect, type Panel, type Rect } from '../signLayout';
import { fitView, OVERVIEW_LOOK, OVERVIEW_MAX_DISTANCE } from '../overview';
import type { PoiSigns } from './PoiSigns';
import type { ChargingInput } from '../charging';
import { MeshBuilder, NO_TAG, OSM_TAG } from '../geometry/meshBuilder';
import { assignPlants, buildingId, facesByBuilding, homeRoofState, ownModules, mayOverflow, roofPlants, solarLayout, type BuildingAddresses, type OwnSides, type PlantsCollection, type RoofPlant } from '../solar';
import { pixelRatio, QUALITY, QualityGovernor, startLevel, type QualityLevel } from '../quality';
import { CLEAR, daylight, skyLabel, type SkyState } from '../sky';
import { Sky } from './Sky';
import type { RadarField } from '../radar';
import { mixLight, sunLight, windowGlow, type SunLight } from '../sun';
import type { Spot } from '../shade/day';
import { spotFromHit } from '../shade/spot';
import { SunSpot } from './SunSpot';
import { startCity, type CityManifest, type CityStart, type GroundFiles } from '../cityStart';
import type { TileLoader } from '../tileLoader';
import { insertBudget, PARALLEL, refill, StepQueue } from '../tilePacing';
import { orderTiles, planTiles, visibleTiles, withinReach, type ManifestTile, type Screen } from '../tilePlan';

export interface EngineOptions {
  /** Basis der Stadtdaten, Standard /city */
  base?: string;
  reducedMotion?: boolean;
  /** Startzeit für Sonnenstand (Tests); sonst jetzt */
  now?: () => Date;
  /** Gelände (docs/PLAN.md 5.7), Standard an. Interner Schalter: false zeichnet die Stadt flach */
  terrain?: boolean;
  /** So viele Kacheln sind gleichzeitig unterwegs (tilePacing.ts); nur zum Messen anders als der Standard */
  parallel?: number;
  /** Zahl der Worker; nur zum Messen anders als workerCount() */
  workers?: number;
  /**
   * Schon laufender Start der Stadt (cityStart.ts): Worker, Manifest, Gelände und die ersten Kacheln, geladen, während
   * dieses Paket noch unterwegs war. Ohne ihn startet die Engine das alles selbst.
   */
  city?: CityStart;
}

/** „Mein Haus“ aus dem localStorage: Lage fürs Schild, Gebäude und eigene Einstellungen (docs/PLAN.md 5.3) */
export interface EngineHome {
  x: number;
  z: number;
  buildings: readonly { set: 'lod2' | 'osm'; i: number; j: number; index: number }[];
  solar: OwnSides;
  roofTurned: boolean;
}

/** So lange gleitet das Licht, wenn die Vorschau von „Wann habe ich Sonne?“ die Uhrzeit wechselt (Millisekunden) */
const LIGHT_FADE_MS = 300;
const LAT = 48.1785;
const LON = 10.7625;
/** Grüntöne der Kronen, reihum je Baum (gezeichnet, keine Baumart) */
const GREENS = ['#5E9A46', '#6FA84F', '#4F8B45', '#7DB05A', '#8AA84A'].map((hex) => new Color(hex));
const GREEN_RGB = GREENS.map((color) => [color.r, color.g, color.b]);

/** Name des Renderers, ungefiltert, wenn der Browser ihn nennt (Chromium tut es ohne Erweiterung nicht) */
function rendererName(renderer: WebGLRenderer): string {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info === null ? gl.RENDERER : info.UNMASKED_RENDERER_WEBGL) ?? '');
}

interface LoadedTile {
  group: Group;
  bounds: ManifestTile['bounds'];
  /** Fenster, nur in der Nähe sichtbar */
  windows: Mesh[];
  /** Baumstämme, nur ganz in der Nähe sichtbar (wie im Entwurf) */
  trunks: InstancedMesh[];
  /** Feine Baumkronen, in der Nähe sichtbar; daneben die groben für die Ferne (dieselben Bäume, gleich hoch) */
  crowns: InstancedMesh[];
  coarseCrowns: InstancedMesh[];
  /** Bäume je Datei der Kachel, für die feinen Kronen, sobald die Kachel nah ist */
  treeSets: { trees: Float32Array; instances: TileGeometry['treeInstances'] }[];
  /** Feine Kronen und Stämme sind gebaut */
  nearTrees: boolean;
  /** Grobe Kronen sind gebaut */
  farTrees: boolean;
  /** Wände und Dächer mit der Marke des Gebäudes je Dreieck, für die Auswahl per Klick */
  pickable: { mesh: Mesh; tags: Int32Array; heights: TileGeometry['heights'] }[];
  /** Der Boden unter der Kachel (mit Gelände); Ziel des Zooms und der Klicks neben die Häuser */
  grounds: Mesh[];
  /** Dachflächen je Gebäude (LoD2 und OSM zusammen, Marken eindeutig) für die Solarmodule */
  roofs: ReturnType<typeof facesByBuilding>;
  meshes: { mesh: Mesh | InstancedMesh; summer?: BufferAttribute; winter?: BufferAttribute }[];
  /** OSM-Gebäude, die mit gedrehtem Dach gebaut wurden (Indizes, mit Komma verbunden) */
  turned: string;
}

export class Engine {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 8, 9000);
  private readonly controls: OrbitControls;
  private readonly sun = new DirectionalLight('#ffffff', 3);
  private readonly sky = new HemisphereLight('#DDEBFF', '#8E8B70', 1.5);
  private readonly materials = {
    walls: new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    roofs: new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }),
    ground: new MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    water: new MeshStandardMaterial({ vertexColors: true, roughness: 0.25 }),
    steel: new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 }),
    crowns: new MeshStandardMaterial({ roughness: 1, flatShading: true }),
    trunks: new MeshStandardMaterial({ color: '#6B4F3A' }),
    // Wie im Entwurf: blau, leuchtet nach dem Solarstrom
    solar: new MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.35, emissive: '#3F7BFF', emissiveIntensity: 0 }),
    windows: new MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }),
    litWindows: new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, emissive: '#FFC55A', emissiveIntensity: 0 }),
  };
  private readonly crown = fineCrown();
  private readonly coarseCrown = coarseCrown();
  private readonly trunk = new CylinderGeometry(0.35, 0.45, 1, 5, 1, true);
  private readonly city: CityStart;
  private readonly loader: TileLoader;
  private readonly tiles = new Map<string, LoadedTile>();
  private readonly loading = new Set<string>();
  /** Kacheln beim Worker (Abruf und Bau); fertige warten in inserts, bis sie in der Szene sind */
  private flying = 0;
  /** Kacheln, die der Worker geliefert hat, auch wenn sie noch nicht in der Szene sind (für data-visible-loaded) */
  private readonly arrived = new Set<string>();
  private visibleLoaded = false;
  /** Fertige Kacheln, Netz für Netz; die Schleife fügt je Bild nur ein, was das Zeitbudget erlaubt */
  private readonly inserts = new StepQueue();
  private readonly parallel: number;
  private readonly governor: QualityGovernor;
  private manifest: ManifestTile[] = [];
  private flightState: { flight: Flight; started: number } | null = null;
  /** Rundflug des Kioskmodus: Blick beim Start und Zeitpunkt; null: keiner */
  private tour: { from: View; started: number } | null = null;
  private frame = 0;
  private dirty = true;
  /** „Fehler gefunden?“ wartet auf ein Bild der Stadt (report/images.ts, captureCity) */
  private captureWanted = false;
  private skyState: SkyState = CLEAR;
  private readonly weather: Sky;
  private lastPlan = 0;
  private lastSun = 0;
  private lastTrains = 0;
  private trainsMoving = false;
  private trains: Trains | null = null;
  /** Autos (engine/traffic.ts); fahren, sobald osm/roads.bin nach dem ersten vollständigen Bild geladen ist */
  private readonly traffic: Traffic;
  private roadsPath: string | undefined;
  /**
   * Menschen (engine/people.ts); gehen, sobald osm/paths.bin geladen ist. Das Wegenetz kommt erst mit dem ersten nahen
   * Blick nach dem ersten vollständigen Bild, nicht beim Start der Seite.
   */
  private readonly people: People;
  private pathsRequested = false;
  /** Bahnbrücken über Unterführungen (engine/bridges.ts); null ohne Gelände oder Zugwege */
  private bridges: Bridges | null = null;
  private readonly charging = new Charging(this.scene, (marker, far) => {
    if (far) {
      this.flyTo(houseView(marker.x, marker.z));
    }
    this.canvas.dispatchEvent(new CustomEvent('chargingpick', { detail: marker.id }));
  });
  private readonly busStops = new BusStops(this.scene, (stop, far) => {
    if (far) {
      this.flyTo(houseView(stop.x, stop.z));
    }
    this.canvas.dispatchEvent(new CustomEvent('stoppick', { detail: stop.id }));
  });
  private readonly landmarks = new Landmarks(
    this.scene,
    (view) => this.flyTo(view),
    () => this.canvas.dispatchEvent(new CustomEvent('homepick')),
  );
  /** Schilder des Filters „Orte“: erst mit dem ersten Filter geladen (eigenes Paket); ohne Filter null */
  private poiSigns: PoiSigns | null = null;
  /** Platz eines Schilds im Überblick in Pixeln (overview.ts, OVERVIEW_SIGN) */
  private overviewSign = 128;
  private poiInput: readonly PoiSignInput[] | null = null;
  private poiLoading = false;
  private poiGroup: GroupLabel | undefined;
  /** Alle Schilder gemeinsam: Was sich überdeckt oder unter einer Tafel läge, steht nicht (SignBoard) */
  private readonly board: SignBoard;
  private lastSigns = 0;
  private signCamera = '';
  /** Rechtecke der Tafeln und Knöpfe in Pixeln der Bühne (setBlocked) */
  private blocked: readonly Rect[] = [];
  /** Alle Tafeln samt der vorübergehenden, wie zuletzt gemeldet */
  private panels: readonly Panel[] = [];
  /** Überblick über Ladesäulen oder Dächer: seine Orte; null ohne Überblick */
  private overview: readonly { x: number; z: number }[] | null = null;
  /** Seit dem Flug zum Überblick hat jemand die Kamera selbst bewegt: Dann rückt er nicht mehr nach */
  private overviewMoved = false;
  private readonly projected = new Vector3();
  private readonly routeLayer: RouteLayer;
  private routeMoving = false;
  /** Gelände (groundModel.ts), dasselbe wie im Worker; null: flach */
  private ground: Ground | null = null;
  /** Boden unter (x, z); flach 0 */
  private height: HeightAt = FLAT;
  private plants: RoofPlant[] = [];
  private solar: Mesh | null = null;
  private solarDirty = false;
  /** Gebäude mit Modulen aus /api/plants (buildingId) und ihre Anlagen, für die Auswahl per Klick */
  private registered = new Map<string, RoofPlant[]>();
  private addresses: BuildingAddresses | null = null;
  private home: EngineHome | null = null;
  private homeSolar: Mesh | null = null;
  /** Zuletzt gemeldeter Zustand des Dachs von „Mein Haus“ (Ereignis homeroof) */
  private homeRoof = 'null';
  private lastSolar = 0;
  /** Schilder an Zügen und Ladesäulen: HTML über dem Canvas, scharf und für Screenreader lesbar */
  private readonly labels = new CSS2DRenderer();
  private departures: { list: TrainDeparture[]; stale: boolean } = { list: [], stale: true };
  /** Fence nach dem letzten Bild, siehe gpuBusy() */
  private pendingFrame: WebGLSync | null = null;
  private frames = 0;
  private secondStart = 0;
  private disposed = false;
  private readonly base: string;
  private readonly now: () => Date;
  private readonly reducedMotion: boolean;
  private readonly useTerrain: boolean;
  /** Für Tests und die Statusanzeige */
  loadedTiles = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    options: EngineOptions = {},
  ) {
    this.base = options.base ?? '/city';
    this.now = options.now ?? (() => new Date());
    this.reducedMotion = options.reducedMotion ?? false;
    this.useTerrain = options.terrain ?? true;
    this.parallel = options.parallel ?? PARALLEL;
    this.routeLayer = new RouteLayer(this.scene, this.reducedMotion);
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.governor = new QualityGovernor(startLevel(rendererName(this.renderer)));

    // zIndex 0: eigene Ebene. Der CSS2DRenderer zählt die Schilder nach Abstand durch (z-index 1, 2, 3 …); ohne eigene
    // Ebene lägen sie ab dem zehnten über den Tafeln (z-10) und fingen dort Klicks ab.
    Object.assign(this.labels.domElement.style, { position: 'absolute', inset: '0', zIndex: '0', pointerEvents: 'none', overflow: 'hidden' });
    this.labels.domElement.dataset['labels'] = '';
    // „Nur Stadt“ blendet auch die Schilder aus (Vorlage); die Seite setzt data-pure an der Bühne
    this.labels.domElement.className = 'group-data-[pure=true]:hidden';
    canvas.parentElement?.appendChild(this.labels.domElement);
    this.board = new SignBoard(this.labels.domElement, this.camera);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableDamping: !this.reducedMotion,
      dampingFactor: 0.07,
      minDistance: LIMITS.minDistance,
      maxDistance: LIMITS.maxDistance,
      minPolarAngle: ((90 - LIMITS.maxElevation) * Math.PI) / 180,
      maxPolarAngle: ((90 - LIMITS.minElevation) * Math.PI) / 180,
      // Zoomen dorthin, wo Maus oder Finger sind; Verschieben gleitet über den Boden statt in die Bildebene
      zoomToCursor: true,
      screenSpacePanning: false,
      // Wie eine Karte: Ziehen verschiebt, was unter Maus oder Finger liegt. Drehen und neigen mit der rechten Taste,
      // mit Umschalt und Ziehen (wie Umschalt und Pfeiltasten) oder mit zwei Fingern.
      mouseButtons: { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE },
      touches: { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE },
    });
    canvas.addEventListener('keydown', this.onKeyDown);
    // Vor den OrbitControls (Capture): beim Hineinzoomen den Blickpunkt an die Fläche unter dem Zeiger holen
    canvas.addEventListener('wheel', this.onWheel, { capture: true, passive: true });
    this.controls.addEventListener('change', () => {
      this.keepTargetInTown();
      this.invalidate();
    });
    this.controls.addEventListener('start', () => {
      this.flightState = null;
      this.overviewMoved = true;
      this.noteMove();
    });

    this.sun.castShadow = true;
    this.scene.add(this.sun, this.sun.target, this.sky, new AmbientLight('#ffffff', 0.15));
    this.weather = new Sky(this.scene, this.reducedMotion);
    this.traffic = new Traffic(this.scene, this.reducedMotion);
    this.people = new People(this.scene, this.reducedMotion);
    canvas.dataset['sky'] = skyLabel(this.skyState);
    this.addGroundPlate();

    // Worker, Manifest, Gelände und die Kacheln des Startblicks: schon unterwegs (CityView) oder ab jetzt
    this.city =
      options.city ??
      startCity({
        base: this.base,
        screen: { width: canvas.clientWidth || 1, height: canvas.clientHeight || 1 },
        terrain: this.useTerrain,
        parallel: this.parallel,
        ...(options.workers === undefined ? {} : { workers: options.workers }),
      });
    this.loader = this.city.loader;
    canvas.dataset['workers'] = String(this.city.workers);
    this.applyQuality();
    this.resize();
    this.setView(fitDistance(startView(this.aspect()), this.aspect()));
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener(CAPTURE_REQUEST, this.onCapture);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Wartet auf Manifest und Gelände (cityStart.ts) und startet die Schleife */
  async start(): Promise<void> {
    const manifest = await this.city.manifest;
    const files = await this.city.files;
    if (this.disposed) {
      return;
    }
    this.manifest = manifest.tiles;
    this.loadGround(manifest, files);
    this.loadTrains(files.trains);
    this.roadsPath = manifest.roads;
    void this.loadPlaces(manifest.places);
    void this.loadBusStops(manifest.stops);
    this.updateSun();
    // Ab hier plant die Engine selbst; was schon geholt ist, liegt im Loader bereit
    this.city.handOver();
    this.loop(performance.now());
  }

  /** Benannte Orte aus OpenStreetMap als Schilder; fehlt die Datei, bleiben die festen Schilder */
  private async loadPlaces(path: string | undefined): Promise<void> {
    if (typeof path !== 'string') {
      return;
    }
    try {
      const response = await fetch(`${this.base}/${path}`);
      if (response.ok) {
        this.landmarks.setPlaces(placeLandmarks((await response.json()) as PlacesFile));
        this.landmarks.show(this.camera.position);
        this.board.touch();
        this.invalidate();
      }
    } catch {
      // Ohne Netz oder mit kaputter Datei: keine zusätzlichen Schilder
    }
  }

  /** Bushaltestellen (engine/busStops.ts) auf dem Boden (Gelände schon geladen); fehlen sie im Manifest, gibt es keine */
  private async loadBusStops(stops: { osm?: string } | undefined): Promise<void> {
    if (typeof stops?.osm !== 'string') {
      return;
    }
    const { stops: list } = await loadBusStops(this.base);
    if (this.disposed) {
      return;
    }
    this.busStops.set(list, this.height);
    this.busStops.show(this.camera.position);
    this.canvas.dataset['busStops'] = String(list.length);
    this.canvas.dataset['busStopCalls'] = String(this.busStops.drawCalls());
    this.board.touch();
    this.invalidate();
  }

  /**
   * Gelände aus den geladenen Dateien: Höhenraster, geformt nach Zugwegen und Wasserläufen (groundModel.ts). Die Worker
   * haben dieselben Dateien und formen denselben Boden. Lädt das Raster nicht oder ist das Gelände abgeschaltet, bleibt
   * die Stadt flach und voll bedienbar. Für Tests: data-terrain am Canvas (on, flat, failed).
   */
  private loadGround(manifest: CityManifest, files: GroundFiles): void {
    let ground: Ground | null = null;
    if (this.useTerrain && typeof manifest.terrain?.path === 'string') {
      try {
        ground = files.raster === null ? null : groundFromFiles(files.raster, files.trains, files.water);
      } catch {
        ground = null;
      }
      this.canvas.dataset['terrain'] = ground === null ? 'failed' : 'on';
    } else {
      this.canvas.dataset['terrain'] = 'flat';
    }
    this.ground = ground;
    this.height = groundAt(ground);
    this.landmarks.setGround(this.height);
    this.charging.setGround(this.height);
    this.traffic.setGround(this.height);
    this.people.setGround(this.height);
    this.addGroundPlate();
    this.board.touch();
    // Der Startblick lag auf 0; jetzt auf dem Boden am Ziel
    const view = this.currentView();
    this.setView({ ...view, y: view.y + this.height(view.x, view.z) });
  }

  /** Straßennetz für die Autos (osm/roads.bin), erst nach dem ersten vollständigen Bild; fehlt es, fahren keine */
  private async loadRoads(): Promise<void> {
    if (typeof this.roadsPath !== 'string') {
      return;
    }
    try {
      const graph = await loadRoads(this.roadsPath, this.base);
      if (!this.disposed) {
        this.traffic.setRoads(graph);
        this.invalidate();
      }
    } catch {
      // Ohne Netz oder mit kaputter Datei: eine Stadt ohne Autos
    }
  }

  /** Wegenetz für die Menschen (osm/paths.bin), einmal beim ersten nahen Blick; fehlt es, geht niemand */
  private async loadPaths(): Promise<void> {
    this.pathsRequested = true;
    try {
      const graph = await loadPaths(this.base);
      if (!this.disposed) {
        this.people.setPaths(graph);
        this.invalidate();
      }
    } catch {
      // Ohne Netz oder mit kaputter Datei: eine Stadt ohne Menschen
    }
  }

  /** Zugwege aus osm/trains.bin; fehlen sie, bleibt die Stadt ohne Züge */
  private loadTrains(buffer: ArrayBuffer | null): void {
    try {
      const routes = buffer === null ? null : trackRoutes(decodeTile(buffer).trains);
      if (routes === null || this.disposed) {
        return;
      }
      this.trains = new Trains(this.scene, routes, this.reducedMotion, trackHeight(this.ground));
      this.trains.set(this.departures.list, this.departures.stale);
      if (this.ground !== null && this.ground.underpasses.length > 0) {
        this.bridges = new Bridges(this.scene, bridgeLayouts(this.ground.underpasses, routes));
        this.canvas.dataset['bridges'] = String(this.ground.underpasses.length);
      }
    } catch {
      // Ohne Zugwege keine Züge; der Rest der Stadt läuft weiter
    }
  }

  /**
   * „Mein Haus“ (nur localStorage): Schild am Haus, eigene Module und gedrehtes Dach; null nimmt alles weg. Was sich am
   * Dach einstellen lässt, meldet das Ereignis homeroof am Canvas, sobald die Kachel geladen ist.
   */
  setHome(home: EngineHome | null): void {
    this.home = home;
    this.landmarks.setHome(home);
    this.landmarks.show(this.camera.position);
    this.board.touch();
    this.solarDirty = true;
    this.lastSolar = 0;
    this.lastPlan = 0;
    this.invalidate();
  }

  /** OSM-Gebäude einer Kachel, deren Dach „Mein Haus“ gedreht hat */
  private turnedIn(key: string): number[] {
    if (this.home === null || !this.home.roofTurned) {
      return [];
    }
    return this.home.buildings
      .filter((ref) => ref.set === 'osm' && `${ref.i},${ref.j}` === key)
      .map((ref) => ref.index)
      .sort((a, b) => a - b);
  }

  /** Eigene Module auf „Mein Haus“ legen und melden, was sich am Dach einstellen lässt */
  private updateHome(registered: ReadonlySet<string>): void {
    if (this.homeSolar !== null) {
      this.scene.remove(this.homeSolar);
      this.homeSolar.geometry.dispose();
      this.homeSolar = null;
    }
    const buildings = (this.home?.buildings ?? []).map((ref) => {
      const key = `${ref.i},${ref.j}`;
      const tag = ref.set === 'osm' ? OSM_TAG + ref.index : ref.index;
      // Kachel geladen, aber Gebäude ohne Dachflächen (Garage): leere Liste, nicht „noch nicht geladen“
      const faces = this.tiles.has(key) ? (this.tiles.get(key)?.roofs.get(tag) ?? []) : undefined;
      return { set: ref.set, faces, registered: registered.has(`${key}|${tag}`) };
    });
    const state = homeRoofState(buildings);
    let modules = 0;
    if (this.home !== null && state !== null && !state.registered && this.home.solar !== 0) {
      const builder = new MeshBuilder();
      for (const building of buildings) {
        modules += ownModules(builder, building.faces ?? [], this.home.solar);
      }
      const data = builder.build();
      if (data !== null) {
        const buffer = new BufferGeometry();
        buffer.setAttribute('position', new BufferAttribute(data.position, 3));
        buffer.setAttribute('color', new BufferAttribute(data.color, 3));
        buffer.computeVertexNormals();
        buffer.computeBoundingSphere();
        this.homeSolar = new Mesh(buffer, this.materials.solar);
        this.homeSolar.receiveShadow = true;
        this.scene.add(this.homeSolar);
      }
    }
    this.canvas.dataset['homeModules'] = String(modules);
    const serialized = JSON.stringify(state);
    if (serialized !== this.homeRoof) {
      this.homeRoof = serialized;
      this.canvas.dispatchEvent(new CustomEvent('homeroof', { detail: state }));
    }
  }

  /** Anlagen aus /api/plants (docs/PLAN.md 5.3); nur Dachanlagen kommen auf die Dächer */
  setPlants(collection: PlantsCollection | null): void {
    this.plants = roofPlants(collection);
    this.solarDirty = true;
  }

  /**
   * Adressen je Gebäude als „Straße Nummer“ ([Datensatz, i, j, Index, Adresse]). Erst damit gehen Module großer
   * Anlagen auch auf Nachbardächer (solarLayout); null: wieder ohne.
   */
  setAddresses(entries: readonly (readonly ['lod2' | 'osm', number, number, number, string])[] | null): void {
    if (entries === null) {
      this.addresses = null;
    } else {
      const map = new Map<string, string[]>();
      for (const [set, i, j, index, address] of entries) {
        const id = buildingId(`${i},${j}`, set === 'osm' ? OSM_TAG + index : index);
        map.set(id, [...(map.get(id) ?? []), address]);
      }
      this.addresses = map;
    }
    this.solarDirty = true;
  }

  /** Braucht eine der Anlagen die Adressen (setAddresses)? */
  needsAddresses(): boolean {
    return this.addresses === null && mayOverflow(this.plants);
  }

  /** Leuchten der Module: pvKw / installedKwp aus /api/live, null (veraltet oder unbekannt) heißt neutral */
  setSolarGlow(glow: number | null): void {
    this.materials.solar.emissiveIntensity = 1.1 * Math.max(0, Math.min(1, glow ?? 0));
    // Für Tests: null heißt veraltet oder unbekannt, die Module bleiben neutral (docs/PLAN.md 5.1)
    this.canvas.dataset['glow'] = glow === null ? 'neutral' : String(Math.max(0, Math.min(1, glow)));
    this.invalidate();
  }

  /** Module neu legen, wenn Anlagen oder Kacheln sich geändert haben; höchstens zweimal je Sekunde */
  private updateSolar(time: number): void {
    if (!this.solarDirty || time - this.lastSolar < 500) {
      return;
    }
    this.solarDirty = false;
    this.lastSolar = time;
    if (this.solar !== null) {
      this.scene.remove(this.solar);
      this.solar.geometry.dispose();
      this.solar = null;
    }
    const tiles = [...this.tiles].map(([key, tile]) => ({ key, buildings: tile.roofs }));
    const layout = solarLayout(assignPlants(this.plants, tiles), tiles, this.addresses);
    this.registered = layout.buildings;
    this.updateHome(new Set(layout.buildings.keys()));
    const data = layout.mesh;
    if (data !== null) {
      const buffer = new BufferGeometry();
      buffer.setAttribute('position', new BufferAttribute(data.position, 3));
      buffer.setAttribute('color', new BufferAttribute(data.color, 3));
      buffer.computeVertexNormals();
      buffer.computeBoundingSphere();
      this.solar = new Mesh(buffer, this.materials.solar);
      this.solar.receiveShadow = true;
      this.scene.add(this.solar);
    }
    this.canvas.dataset['modules'] = String((data?.position.length ?? 0) / 18);
    if (this.pendingPlant !== null && (this.dispatchPlant(this.pendingPlant.id) || time > this.pendingPlant.until)) {
      this.pendingPlant = null;
    }
    this.invalidate();
  }

  /** Ladesäulen aus /api/live (docs/PLAN.md 5.4); veraltet heißt: alle grau */
  setCharging(sites: readonly ChargingInput[], stale: boolean): void {
    this.charging.set(sites, stale);
    this.charging.showLabels(this.camera.position);
    this.board.touch();
    this.invalidate();
  }

  /**
   * Radarbilder aus /api/radar (radar.ts): Regen und Schnee fallen dann nur dort, wo das Radar etwas zeigt, und die Uhr
   * wählt das Bild. null: wieder gleichmäßig nach dem Zustand aus /api/live.
   */
  setRadar(field: RadarField | null): void {
    this.weather.setRadar(field);
    this.invalidate();
  }

  /** Abfahrten aus /api/live (docs/PLAN.md 5.2); veraltet heißt: kein Zug fährt */
  setTrains(departures: TrainDeparture[], stale: boolean): void {
    this.departures = { list: departures, stale };
    this.trains?.set(departures, stale);
    this.board.touch();
    this.invalidate();
  }

  /**
   * Himmel aus dem Wetter von /api/live (sky.ts): Wolken, Regen, Schneefall, Nebel und Wind; eine Schneedecke färbt
   * Dächer und Wiesen weiß. Veraltet oder ohne Daten kommt hier CLEAR an: klarer Himmel nach Sonnenstand.
   */
  setLive(sky: SkyState): void {
    const repaint = sky.snowCover !== this.skyState.snowCover;
    this.skyState = sky;
    if (repaint) {
      for (const tile of this.tiles.values()) {
        this.paint(tile);
      }
      // Die Grundplatte ist die Wiese, wo keine Fläche aus OSM liegt
      (this.plate.material as MeshStandardMaterial).color.set(sky.snowCover ? '#E3E9F2' : '#A9C77C');
    }
    this.weather.set(sky, this.governor.level);
    this.canvas.dataset['sky'] = skyLabel(sky);
    this.updateSun();
    this.invalidate();
  }

  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Letzte Fahrt in die Mitte des freien Teils, damit setInsets sie kurz danach nachrechnen kann */
  private framed: { view: View & { framed: 'fixed' }; at: number } | null = null;

  /** Was Kopf, Karte und Werte verdecken (Pixel); Haus und Route rücken in die Mitte des freien Teils */
  setInsets(insets: Insets): void {
    const changed = insets.top !== this.insets.top || insets.right !== this.insets.right || insets.bottom !== this.insets.bottom || insets.left !== this.insets.left;
    this.insets = insets;
    // Die Karte erscheint erst nach dem Start der Fahrt: Ziel mit den neuen Rändern nachrechnen
    if (changed && this.framed !== null && performance.now() - this.framed.at < 2500) {
      this.flyTo(this.framed.view);
    }
    this.canvas.dataset['insets'] = `${insets.top},${insets.right},${insets.bottom},${insets.left}`;
  }

  /**
   * Rundflug des Kioskmodus (engine/tour.ts): Die Kamera folgt ihm in jedem Bild, die Steuerung ist aus. Mit
   * prefers-reduced-motion steht sie auf der ganzen Stadt. Für Tests: data-tour am Canvas („on“, „still“).
   */
  setTour(on: boolean): void {
    this.controls.enabled = !on;
    this.tour = null;
    this.canvas.dataset['tour'] = !on ? '' : this.reducedMotion ? 'still' : 'on';
    if (!on) {
      return;
    }
    this.noteMove();
    this.flightState = null;
    if (this.reducedMotion) {
      const view = onGround(tourView(0, this.aspect()), this.height);
      this.setView(clampView(view, this.height(view.x, view.z)));
      return;
    }
    this.tour = { from: this.currentView(), started: performance.now() };
    this.invalidate();
  }

  /**
   * Fliegt zu einem Blick; mit prefers-reduced-motion springt die Kamera. framed: Ziel in die Mitte des freien Teils;
   * 'keep' behält Abstand und Richtung, 'fixed' (nur intern beim Nachrechnen) nimmt sie wörtlich.
   */
  flyTo(view: View & { framed?: 'house' | 'keep' | 'fixed' }): void {
    this.noteMove();
    // y relativ zum Boden am Ziel (Gelände)
    let fitted = fitDistance(onGround(view, this.height), this.aspect());
    if (view.framed !== undefined) {
      const { distance, azimuth, elevation } = view.framed === 'keep' ? this.currentView() : view.framed === 'fixed' ? view : fitted;
      // Beim Nachrechnen gilt der Blick vom Start der ersten Fahrt, nicht der mitten im Flug
      const again = { ...view, distance, azimuth, elevation, framed: 'fixed' as const };
      this.framed = { view: again, at: this.framed !== null && this.framed.view === view ? this.framed.at : performance.now() };
      const { height } = this.canvas.getBoundingClientRect();
      fitted = framedView({ ...fitted, distance, azimuth, elevation }, height, this.insets);
    } else {
      this.framed = null;
    }
    const target = clampView(fitted, this.height(view.x, view.z));
    if (this.reducedMotion) {
      this.setView(target);
      return;
    }
    this.flightState = { flight: flight(this.currentView(), target), started: performance.now() };
    this.invalidate();
  }

  /**
   * Schilder des Filters „Orte“ (engine/poiSigns.ts); null: kein Filter, kein Schild. Beim ersten Filter lädt
   * webgl/PoiSigns.ts nach; ohne Filter kostet das weder Code beim Start noch Arbeit je Bild.
   */
  setPois(signs: readonly PoiSignInput[] | null, group?: GroupLabel): void {
    this.poiInput = signs;
    this.poiGroup = group;
    if (this.poiSigns === null) {
      if (signs !== null && !this.poiLoading) {
        this.poiLoading = true;
        import('./PoiSigns')
          .then(({ PoiSigns: Layer }) => {
            if (this.disposed) {
              return;
            }
            this.poiSigns = new Layer(this.scene, {
              object: (element) => new CSS2DObject(element),
              project: (x, y, z) => this.project(x, y, z),
              onPick: (sign) => this.canvas.dispatchEvent(new CustomEvent('poipick', { detail: sign.id })),
              onCluster: (members) => this.zoomToCluster(members),
            });
            this.applyPois();
          })
          .catch(() => {
            this.poiLoading = false;
          });
      }
      return;
    }
    this.applyPois();
  }

  private applyPois(): void {
    const signs = this.poiInput ?? [];
    // Im Überblick zählt der Platz eines Schilds; am Telefon sind die Knöpfe höher (44 px)
    const box = this.overview === null ? undefined : { x: this.overviewSign, y: this.canvas.clientWidth < 640 ? 56 : 36 };
    this.poiSigns?.set(signs, this.height, this.poiGroup, box);
    this.landmarks.replacePlaces(replacedPlaces(signs));
    this.landmarks.show(this.camera.position);
    this.updatePois();
    this.board.touch();
    this.invalidate();
  }

  /** Lage der Kamera als Schlüssel: Ändert er sich nicht, rechnen Schilder und Gruppen nicht neu */
  private cameraKey(): string {
    const p = this.camera.position;
    return `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)} ${this.controls.target.x.toFixed(1)} ${this.controls.target.z.toFixed(1)} ${this.canvas.clientWidth}x${this.canvas.clientHeight}`;
  }

  /** Gruppen nach dem Blick neu bilden; ohne Filter nichts */
  private updatePois(): void {
    if (this.poiSigns === null) {
      return;
    }
    this.camera.updateMatrixWorld();
    if (this.poiSigns.update(this.cameraKey())) {
      this.board.touch();
      this.invalidate();
    }
    this.canvas.dataset['poiSigns'] = String(this.poiSigns.count());
  }

  /**
   * Schilder: höchstens zehnmal je Sekunde (Aufruf aus der Schleife) und nur, wenn sich Kamera, Schilder oder Tafeln
   * geändert haben. Erst stellen die Arten nach Abstand zur Wahl, was sie zeigen wollen, dann setzt die Tafel sie
   * gemeinsam (SignBoard). Das ruhende Bild bleibt ruhig: Ohne Änderung wird weder gerechnet noch gezeichnet.
   */
  private updateSigns(): void {
    const key = this.cameraKey();
    if (key !== this.signCamera) {
      this.signCamera = key;
      const stops = this.busStops.show(this.camera.position);
      const charging = this.charging.showLabels(this.camera.position);
      if (this.landmarks.show(this.camera.position) || stops || charging) {
        this.board.touch();
        this.invalidate();
      }
      this.updatePois();
    }
    if (this.trainsMoving || this.routeMoving) {
      this.board.touch();
    }
    const ran = this.board.update(key, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1, [
      ...this.landmarks.boardSigns(),
      ...this.busStops.boardSigns(),
      ...this.charging.boardSigns(),
      ...(this.poiSigns?.boardSigns() ?? []),
      ...(this.trains?.boardSigns() ?? []),
      ...this.routeLayer.boardSigns(),
    ]);
    if (ran) {
      // Für Tests: wie viele Schilder stehen und wie oft gerechnet wurde
      this.canvas.dataset['signs'] = String(this.board.shown);
      this.canvas.dataset['signRuns'] = String(this.board.runs);
    }
  }

  /**
   * Rechtecke der Tafeln und Knöpfe über der Stadt (Pixel der Bühne): Darunter steht kein Schild. Eine vorübergehende
   * Tafel (passing, das Menü) verbirgt nur die Schilder unter sich; der Überblick bleibt, wo er ist.
   */
  setBlocked(rects: readonly Panel[]): void {
    const same = rects.length === this.panels.length && rects.every((rect, index) => {
      const old = this.panels[index];
      return old !== undefined && old.left === rect.left && old.top === rect.top && old.right === rect.right && old.bottom === rect.bottom && old.passing === rect.passing;
    });
    if (same) {
      return;
    }
    const lasting = rects.filter((rect) => rect.passing !== true);
    const moved = JSON.stringify(lasting) !== JSON.stringify(this.blocked);
    this.panels = rects;
    this.blocked = lasting;
    this.board.setBlocked(rects);
    // Die Karte erscheint erst nach dem Klick: Der Überblick rückt in den neuen freien Teil, solange niemand selbst bewegt
    if (moved && this.overview !== null && !this.overviewMoved) {
      this.frameOverview();
    }
  }

  /** Schlüssel des Schilds, dessen Karte offen ist (charging:…, stop:…, poi:…): Es weicht keinem anderen */
  setSelected(key: string | null): void {
    this.board.setSelected(key);
  }

  /**
   * Überblick über Ladesäulen oder Dächer: Die Kamera zeigt alle Orte in der Mitte des freien Teils zwischen den Tafeln
   * (overview.ts, fitView). Leer: Startansicht. null beendet ihn; die eigenen Zeichen der Ladesäulen weichen nur, solange
   * hide gesetzt ist (dann stehen die Schilder des Überblicks an ihrer Stelle).
   */
  setOverview(points: readonly { x: number; z: number }[] | null, hide: 'charging' | null = null, sign = 128): void {
    this.overview = points;
    this.overviewSign = sign;
    if (this.poiSigns !== null) {
      this.applyPois();
    }
    this.overviewMoved = false;
    this.charging.setOverview(points !== null && hide === 'charging');
    this.charging.showLabels(this.camera.position);
    this.controls.maxDistance = points === null ? LIMITS.maxDistance : OVERVIEW_MAX_DISTANCE;
    this.board.touch();
    this.invalidate();
    if (points !== null) {
      this.frameOverview();
    }
  }

  private frameOverview(): void {
    const points = this.overview;
    if (points === null) {
      return;
    }
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    const free = largestFreeRect({ width, height }, this.blocked);
    // Platz für die Schilder selbst: Sie hängen über ihrem Punkt und sind breiter als er
    const side = this.overviewSign / 2 + 8;
    const inner = { left: free.left + side, top: free.top + 60, right: free.right - side, bottom: free.bottom - 20 };
    const steep = Math.min(free.right - free.left, free.bottom - free.top) < 420;
    const view =
      inner.right - inner.left < 40 || inner.bottom - inner.top < 40
        ? null
        : fitView(
            points.map((point) => ({ x: point.x, y: this.height(point.x, point.z) + 9, z: point.z })),
            { width, height, fov: this.camera.fov },
            inner,
            { azimuth: OVERVIEW_LOOK.azimuth, elevation: steep ? OVERVIEW_LOOK.steep : OVERVIEW_LOOK.elevation },
          );
    this.canvas.dataset['overview'] = String(points.length);
    if (view === null) {
      this.flyTo(startView(this.aspect()));
      this.overviewMoved = false;
      return;
    }
    // Wörtlich nehmen: fitDistance und die Grenze beim freien Zoomen gelten hier nicht
    this.noteMove();
    this.framed = null;
    const target = { ...clampView(view, this.height(view.x, view.z)), distance: view.distance };
    if (this.reducedMotion) {
      this.setView(target);
      return;
    }
    this.flightState = { flight: flight(this.currentView(), target), started: performance.now() };
    this.invalidate();
  }

  /**
   * Dach einer Anlage aus dem Überblick wählen: Ereignis roofpick am Canvas mit dem Gebäude, auf dem ihre Module liegen
   * (wie buildingpick). Ist seine Kachel noch nicht da, fliegt die Kamera hin und meldet es, sobald die Module liegen.
   */
  pickPlant(id: string): void {
    if (!this.dispatchPlant(id)) {
      const plant = this.plants.find((entry) => entry.id === id);
      if (plant !== undefined) {
        this.pendingPlant = { id, until: performance.now() + 8000 };
        this.flyTo({ ...houseView(plant.x, plant.z), framed: 'house' });
      }
    }
  }

  private pendingPlant: { id: string; until: number } | null = null;

  private dispatchPlant(id: string): boolean {
    for (const [building, plants] of this.registered) {
      if (!plants.some((plant) => plant.id === id)) {
        continue;
      }
      const [key = '', tag = ''] = building.split('|');
      const [i, j] = key.split(',').map(Number);
      const heights = this.tiles.get(key)?.pickable[0]?.heights;
      const detail = heights === undefined || i === undefined || j === undefined ? null : pickBuilding(Number(tag), { i, j }, heights);
      const plant = plants.find((entry) => entry.id === id);
      if (detail === null || plant === undefined) {
        return false;
      }
      detail.x = plant.x;
      detail.z = plant.z;
      detail.plants = plants.map(({ id: plantId, kw, name, commissioned }) => ({ id: plantId, kw, name: name ?? null, commissioned: commissioned ?? null }));
      this.pendingPlant = null;
      this.canvas.dispatchEvent(new CustomEvent('roofpick', { detail }));
      return true;
    }
    return false;
  }

  /** Bildpunkt eines Punkts der Szene; null hinter der Kamera oder deutlich außerhalb des Bilds */
  private project(x: number, y: number, z: number): { sx: number; sy: number } | null {
    const point = this.projected.set(x, y, z).project(this.camera);
    if (point.z < -1 || point.z > 1) {
      return null;
    }
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const sx = ((point.x + 1) / 2) * width;
    const sy = ((1 - point.y) / 2) * height;
    return sx < -60 || sx > width + 60 || sy < -60 || sy > height + 60 ? null : { sx, sy };
  }

  /** Tipp auf eine Gruppe: hineinzoomen; stehen die Orte zu dicht dafür, zeigt die Seite ihre Liste */
  private zoomToCluster(members: readonly PoiSignInput[]): void {
    const current = this.currentView();
    if (canZoomCloser(current)) {
      this.flyTo(clusterView(members, current));
    } else {
      this.canvas.dispatchEvent(new CustomEvent('poicluster', { detail: members.map((member) => member.id) }));
    }
  }

  /**
   * Route zeigen (null: wegnehmen). Die Kamera rückt so, dass die ganze Route im Bild ist; die Figur läuft einmal, dann
   * ruht das Bild wieder.
   */
  setRoute(route: EngineRoute | null): void {
    this.routeLayer.set(route, this.height, performance.now());
    this.routeMoving = route !== null;
    this.canvas.dataset['route'] = route === null ? '' : String(route.points.length);
    this.board.touch();
    if (route !== null) {
      // Kopf und Karte verdecken einen Teil: Die Route liegt in der Mitte des freien Teils
      const { width, height } = this.canvas.getBoundingClientRect();
      const view = routeView(route.points, this.aspect());
      const spread = { ...view, distance: (view.distance * 1.1) / (1 - coveredShare(width, height, this.insets)) };
      this.flyTo({ ...framedView(fitDistance(spread, this.aspect()), height, this.insets), distance: spread.distance });
    }
    this.invalidate();
  }

  /** Stufe von Hand; null überlässt sie wieder der Bildrate */
  setQuality(level: QualityLevel | null): void {
    this.governor.set(level);
    this.applyQuality();
  }

  get quality(): QualityLevel {
    return this.governor.level;
  }

  resize(): void {
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(pixelRatio(this.governor.level, window.devicePixelRatio, width, height));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.labels.setSize(width, height);
    // Am Telefon sind Schilder schmaler und Knöpfe höher: neu messen
    this.board.resetSizes();
    this.invalidate();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('keydown', this.onKeyDown);
    this.canvas.removeEventListener('wheel', this.onWheel, { capture: true });
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener(CAPTURE_REQUEST, this.onCapture);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.loader.dispose();
    this.inserts.clear();
    for (const key of [...this.tiles.keys()]) {
      this.unload(key);
    }
    this.controls.dispose();
    Object.values(this.materials).forEach((material) => material.dispose());
    this.crown.dispose();
    this.coarseCrown.dispose();
    this.trunk.dispose();
    this.trains?.dispose();
    this.trains = null;
    this.traffic.dispose();
    this.people.dispose();
    this.bridges?.dispose();
    this.bridges = null;
    this.charging.dispose();
    this.busStops.dispose();
    this.poiSigns?.dispose();
    this.board.dispose();
    this.landmarks.dispose();
    this.routeLayer.dispose();
    this.spot.dispose();
    this.weather.dispose();
    this.solar?.geometry.dispose();
    this.homeSolar?.geometry.dispose();
    this.labels.domElement.remove();
    this.renderer.dispose();
  }

  private readonly onContextLost = (event: Event) => {
    event.preventDefault();
    this.dispose();
    this.canvas.dispatchEvent(new CustomEvent('cityfailed'));
  };

  /**
   * Hineinzoomen bis an jedes Gebäude: zoomToCursor zoomt auf die Ebene durch den Blickpunkt und schiebt ihn dabei in
   * dieser Ebene, bei schrägem Blick also in die Luft. Vor jedem Schritt hinein liegt er deshalb auf der Blickachse in
   * der Tiefe der Fläche unter dem Zeiger (focusAlongView); die Ansicht springt dabei nicht.
   */
  private readonly onWheel = (event: WheelEvent) => {
    this.noteMove();
    this.overviewMoved = true;
    if (event.deltaY >= 0) {
      return;
    }
    const surface = this.surfaceAt(event.clientX, event.clientY);
    const focus = focusAlongView(this.camera.position, this.controls.target, surface);
    if (focus !== null) {
      this.controls.target.set(focus.x, focus.y, focus.z);
    }
  };

  /** Erste Fläche (Wand, Dach, Boden) unter einem Punkt des Bildschirms */
  private surfaceAt(clientX: number, clientY: number): Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    const pointer = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new Raycaster();
    raycaster.setFromCamera(pointer, this.camera);
    const tiles = [...this.tiles.values()];
    const meshes = tiles.flatMap((tile) => tile.pickable.map((p) => p.mesh));
    // Mit Gelände ist der Boden der Kacheln die Fläche unter dem Zeiger; die Grundplatte, wo noch keine Kachel liegt
    const ground = [...tiles.flatMap((tile) => tile.grounds), this.plate];
    const [hit] = raycaster.intersectObjects([...meshes, ...ground], false);
    return hit?.point ?? null;
  }

  private pressed: { x: number; y: number } | null = null;

  private readonly onPointerDown = (event: PointerEvent) => {
    this.pressed = event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
  };

  /** Klick ohne Ziehen wählt ein Haus; Ergebnis als Ereignis buildingpick am Canvas (null: kein Haus getroffen) */
  private readonly onPointerUp = (event: PointerEvent) => {
    const pressed = this.pressed;
    this.pressed = null;
    if (pressed === null || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) {
      return;
    }
    if (this.spotMode) {
      this.spotAt(event.clientX, event.clientY);
    } else {
      this.pickAt(event.clientX, event.clientY);
    }
  };

  /** Haus unter einem Punkt des Bildschirms als Ereignis buildingpick am Canvas (null: kein Haus getroffen) */
  private pickAt(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const pointer = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new Raycaster();
    raycaster.setFromCamera(pointer, this.camera);
    const candidates = [...this.tiles.values()].flatMap((tile) => tile.pickable);
    const [hit] = raycaster.intersectObjects([...candidates.map((c) => c.mesh), ...this.charging.solids(), ...this.busStops.solids()], false);
    // Ein Mast der Bushaltestelle: Sie ist gemeint (Ereignis stoppick mit der Haltestellennummer)
    const stop = hit === undefined ? null : this.busStops.stopOf(hit.object, hit.instanceId);
    if (stop !== null) {
      this.canvas.dispatchEvent(new CustomEvent('stoppick', { detail: stop.id }));
      return;
    }
    // Eine Ladesäule vor dem Haus: Sie ist gemeint (Ereignis chargingpick mit der id des Standorts)
    const site = hit === undefined ? null : this.charging.markerOf(hit.object);
    if (site !== null) {
      this.canvas.dispatchEvent(new CustomEvent('chargingpick', { detail: site.id }));
      return;
    }
    const picked = candidates.find((c) => c.mesh === hit?.object);
    const detail =
      hit === undefined || picked === undefined || hit.faceIndex == null
        ? null
        : pickBuilding(picked.tags[hit.faceIndex], picked.mesh.userData['tile'] as { i: number; j: number }, picked.heights);
    if (detail !== null && hit !== undefined) {
      // Lage des Klicks: Start oder Ziel einer Route, wenn das Haus keine Adresse hat
      detail.x = Math.round(hit.point.x * 10) / 10;
      detail.z = Math.round(hit.point.z * 10) / 10;
    }
    if (detail !== null) {
      const plants = this.registered.get(buildingId(`${detail.i},${detail.j}`, detail.set === 'osm' ? OSM_TAG + detail.index : detail.index));
      if (plants !== undefined) {
        detail.plants = plants.map(({ id, kw, name, commissioned }) => ({ id, kw, name: name ?? null, commissioned: commissioned ?? null }));
      }
    }
    this.canvas.dispatchEvent(new CustomEvent('buildingpick', { detail }));
  }

  /**
   * Bedienung mit der Tastatur (docs/PLAN.md Phase 7), Belegung in keyCommand(): verschieben, drehen, neigen, zoomen,
   * ganze Stadt und Haus in der Bildmitte wählen. Tasten mit Strg, Alt oder Cmd bleiben beim Browser.
   */
  private readonly onKeyDown = (event: KeyboardEvent) => {
    const command = event.ctrlKey || event.altKey || event.metaKey ? null : keyCommand(event.key, event.shiftKey);
    if (command === null) {
      return;
    }
    this.noteMove();
    this.overviewMoved = true;
    event.preventDefault();
    if (command.type === 'pick') {
      // Gehaltene Taste wählt nur einmal
      if (event.repeat) {
        return;
      }
      const centre = this.freeCentre();
      if (this.spotMode) {
        this.spotAt(centre.x, centre.y);
      } else {
        this.pickAt(centre.x, centre.y);
      }
    } else if (command.type === 'home') {
      this.flyTo(startView(this.aspect()));
    } else {
      this.flightState = null;
      this.setView(applyKey(this.currentView(), command));
    }
  };

  private readonly onVisibility = () => {
    if (!document.hidden && !this.disposed) {
      this.invalidate();
    }
  };

  private moved = false;

  /**
   * Einmal, sobald der Blick den Startblick verlässt (Flug, Ziehen, Zoom, Taste): Ereignis viewmoved am Canvas. Das
   * Standbild über der Stadt passt dann nicht mehr und geht sofort (CityView).
   */
  private noteMove(): void {
    if (!this.moved) {
      this.moved = true;
      this.canvas.dispatchEvent(new CustomEvent('viewmoved'));
    }
  }

  private aspect(): number {
    return (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1);
  }

  private onCapture = (): void => {
    this.captureWanted = true;
    this.dirty = true;
  };

  /**
   * Kopiert das eben gezeichnete Bild in ein 2D-Canvas, solange der Puffer noch gefüllt ist (ohne
   * preserveDrawingBuffer leert der Browser ihn nach dem Anzeigen), verkleinert auf 2 000 px längste Kante.
   */
  private capture(): void {
    const size = fitSize(this.canvas.width, this.canvas.height, IMAGE_MAX_EDGE);
    const picture = document.createElement('canvas');
    picture.width = size.width;
    picture.height = size.height;
    picture.getContext('2d')?.drawImage(this.canvas, 0, 0, size.width, size.height);
    this.canvas.dispatchEvent(new CustomEvent(CAPTURE_DONE, { detail: picture }));
  }

  private invalidate(): void {
    this.dirty = true;
  }

  private currentView(): View {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = offset.length();
    return {
      x: this.controls.target.x,
      y: this.controls.target.y,
      z: this.controls.target.z,
      distance,
      azimuth: (Math.atan2(offset.x, offset.z) * 180) / Math.PI,
      elevation: (Math.asin(offset.y / (distance || 1)) * 180) / Math.PI,
    };
  }

  private setView(view: View): void {
    const position = cameraPosition(view);
    this.camera.position.set(position.x, position.y, position.z);
    this.controls.target.set(view.x, view.y, view.z);
    this.keepTargetInTown();
    this.controls.update();
    this.invalidate();
  }

  /**
   * Blickpunkt zurück in die Stadt und über den Boden; die Kamera rückt mit, damit sich der Blick nicht dreht. Dann die
   * Kamera selbst über den Boden unter ihr: Sie taucht nie unter das Gelände.
   */
  private keepTargetInTown(): void {
    const { x, y, z } = this.controls.target;
    const { dx, dy, dz } = targetCorrection(x, y, z, this.height(x, z));
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      this.controls.target.add(new Vector3(dx, dy, dz));
      this.camera.position.add(new Vector3(dx, dy, dz));
    }
    const camera = this.camera.position;
    camera.y += cameraLift(camera.y, this.height(camera.x, camera.z));
  }

    private applyQuality(): void {
    const settings = QUALITY[this.governor.level];
    this.canvas.dataset['quality'] = this.governor.level;
    this.canvas.dispatchEvent(new CustomEvent('qualitychange', { detail: this.governor.level }));
    this.applyShadows();
    this.sun.shadow.mapSize.setScalar(settings.shadowMapSize);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.weather.set(this.skyState, this.governor.level);
    this.resize();
  }

  private updateSun(): void {
    if (this.lightTween === null) {
      this.applyLight(sunLight(this.preview ?? this.now(), LAT, LON));
    }
  }

  private applyLight(light: SunLight): void {
    this.light = light;
    const up = Math.max(0, light.y);
    // Unter Wolken weniger direktes Licht; das Himmelslicht bleibt, damit die Stadt nicht absäuft. Die Vorschau von
    // „Wann habe ich Sonne?“ zeigt den freien Himmel, für den die Karte rechnet
    this.sun.intensity = (0.4 + 2.6 * Math.min(1, up * 3)) * daylight(this.preview === null ? this.skyState.clouds : 0);
    this.sun.color.set(up < 0.15 ? '#FFB27A' : '#FFF6E2');
    this.sky.intensity = 0.5 + 1.0 * Math.min(1, up * 4);
    this.weather.setLight(up);
    this.sunDirection.set(light.x, Math.max(0.05, light.y), light.z).normalize();
    const glow = windowGlow(light.elevation);
    this.materials.litWindows.emissiveIntensity = 1.2 * glow;
    this.trains?.setGlow(glow);
    this.traffic.setGlow(glow);
  }

  /** Schatten nach der Qualitätsstufe; in der Vorschau immer, denn um sie geht es dort. Wolken werfen dann keine */
  private applyShadows(): void {
    const shadows = QUALITY[this.governor.level].shadows || this.preview !== null;
    this.renderer.shadowMap.enabled = shadows;
    this.sun.castShadow = shadows;
    this.weather.castShadows(this.preview === null);
  }

  /**
   * „Wann habe ich Sonne?“: Licht und Schatten eines anderen Zeitpunkts (null: wieder jetzt). Nur das Licht ändert
   * sich; Züge, Autos, Wetter und Werte bleiben live. Mit „weniger Bewegung“ springt das Licht, sonst gleitet es kurz.
   */
  setLightPreview(time: Date | null): void {
    const had = this.preview !== null;
    this.preview = time;
    if (had !== (time !== null)) {
      this.applyShadows();
    }
    const target = sunLight(time ?? this.now(), LAT, LON);
    if (this.reducedMotion || this.light === null) {
      this.lightTween = null;
      this.applyLight(target);
    } else {
      this.lightTween = { from: this.light, to: target, started: performance.now() };
    }
    this.canvas.dataset['light'] = time === null ? 'now' : time.toISOString();
    this.invalidate();
  }

  /** „Wann habe ich Sonne?“: Solange an, wählt ein Tipp (oder die Eingabetaste in der Bildmitte) eine Stelle statt eines Hauses */
  setSpotMode(on: boolean): void {
    this.spotMode = on;
  }

  /** Zeichen an der gewählten Stelle; null nimmt es weg */
  setSpot(spot: Spot | null): void {
    this.spot.set(spot);
    this.canvas.dataset['spot'] = spot === null ? '' : `${spot.x} ${spot.y} ${spot.z}`;
    this.invalidate();
  }

  /** Stelle in der Mitte des freien Teils wählen, wie die Eingabetaste (für den Knopf in der Karte) */
  pickSpotAtCentre(): void {
    const centre = this.freeCentre();
    this.spotAt(centre.x, centre.y);
  }

  /** Mitte des freien Teils in Fensterkoordinaten: Dort liegt das gewählte Haus, dort steht die Marke (CityView) */
  private freeCentre(): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const { top, right, bottom, left } = this.insets;
    return { x: rect.left + (left + rect.width - right) / 2, y: rect.top + (top + rect.height - bottom) / 2 };
  }

  /** Stelle unter einem Punkt des Bildschirms als Ereignis spotpick am Canvas (null: nichts getroffen) */
  private spotAt(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const pointer = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new Raycaster();
    raycaster.setFromCamera(pointer, this.camera);
    const tiles = [...this.tiles.values()];
    const buildings = tiles.flatMap((tile) => tile.pickable);
    const [hit] = raycaster.intersectObjects([...buildings.map((b) => b.mesh), ...tiles.flatMap((tile) => tile.grounds), this.plate], false);
    let detail: Spot | null = null;
    if (hit !== undefined) {
      const building = buildings.find((b) => b.mesh === hit.object);
      // Bahnsteige liegen bei den Dächern, tragen aber keine Marke eines Gebäudes: Sie zählen als Boden
      const tagged = building !== undefined && hit.faceIndex != null && building.tags[hit.faceIndex] !== NO_TAG;
      const normal = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld) ?? new Vector3(0, 1, 0);
      detail = spotFromHit(hit.point, normal, raycaster.ray.direction, tagged);
    }
    this.canvas.dispatchEvent(new CustomEvent('spotpick', { detail }));
  }

  /** Fenster nur in der Nähe, Baumstämme nur ganz in der Nähe; Reichweite nach Qualitätsstufe */
  private showWindows(): void {
    const detail = QUALITY[this.governor.level].detailDistance;
    const { x, y, z } = this.camera.position;
    for (const tile of this.tiles.values()) {
      const near = withinReach(tile.bounds, x, y, z, detail);
      if (near && !tile.nearTrees && tile.treeSets.length > 0) {
        this.nearTrees(tile, tile.treeSets);
      }
      if (!near && !tile.farTrees && tile.treeSets.length > 0) {
        this.farTrees(tile, tile.treeSets);
      }
      for (const [meshes, visible] of [
        [tile.windows, withinReach(tile.bounds, x, y, z, detail * 2)],
        [tile.trunks, near],
        [tile.crowns, near],
        [tile.coarseCrowns, !near],
      ] as const) {
        for (const mesh of meshes) {
          if (mesh.visible !== visible) {
            mesh.visible = visible;
            this.invalidate();
          }
        }
      }
    }
  }

  private readonly sunDirection = new Vector3(0.3, 0.8, 0.5);
  /** „Wann habe ich Sonne?“: Licht einer anderen Zeit als jetzt (Vorschau); null: jetzt */
  private preview: Date | null = null;
  /** Das Licht, wie es gerade gezeichnet ist, und der Übergang zum nächsten */
  private light: SunLight | null = null;
  private lightTween: { from: SunLight; to: SunLight; started: number } | null = null;
  /** „Wann habe ich Sonne?“: Der nächste Tipp wählt eine Stelle statt eines Hauses */
  private spotMode = false;
  private readonly spot = new SunSpot(this.scene);

  /** Schatten folgen dem Blickpunkt (Erkenntnis aus dem Entwurf) */
  private placeShadow(distance: number): void {
    const half = Math.min(2600, Math.max(130, distance * 0.8));
    const target = this.controls.target;
    const camera = this.sun.shadow.camera;
    const width = half * 2 + 400;
    // Auf den Boden am Blickpunkt, nicht auf 0: sonst wandert der Schattenausschnitt bei Gelände aus dem Bild
    const ground = this.height(target.x, target.z);
    this.sun.target.position.set(target.x, ground, target.z);
    this.sun.position.set(target.x + this.sunDirection.x * width, ground + this.sunDirection.y * width, target.z + this.sunDirection.z * width);
    Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: 10, far: width * 2 });
    camera.updateProjectionMatrix();
    this.sun.shadow.normalBias = half / 900;
  }

  /** Grundplatte unter der ganzen Stadt; auch Ziel des Zooms, wo keine Kachel liegt */
  private readonly plate = new Mesh<BufferGeometry, MeshStandardMaterial>(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: '#A9C77C', roughness: 1 }));

  /**
   * Grundplatte unter der ganzen Stadt: flach eine Ebene in Höhe 0, mit Gelände ein grobes Netz knapp unter dem Boden
   * (plateMesh). So zeigt sich keine Kante, wo eine ferne Kachel noch nicht geladen ist.
   */
  private addGroundPlate(): void {
    const plate = this.plate;
    plate.receiveShadow = true;
    if (this.ground === null) {
      const width = BOUNDS.x1 - BOUNDS.x0;
      const depth = BOUNDS.z1 - BOUNDS.z0;
      plate.rotation.x = -Math.PI / 2;
      plate.scale.set(width, depth, 1);
      plate.position.set(BOUNDS.x0 + width / 2, 0, BOUNDS.z0 + depth / 2);
    } else {
      const mesh = plateMesh(this.ground, BOUNDS);
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(mesh.position, 3));
      geometry.setIndex(new BufferAttribute(mesh.index, 1));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      plate.geometry.dispose();
      plate.geometry = geometry;
      plate.rotation.set(0, 0, 0);
      plate.scale.set(1, 1, 1);
      plate.position.set(0, 0, 0);
    }
    if (plate.parent === null) {
      this.scene.add(plate);
    }
    this.invalidate();
  }

  private loop = (time: number): void => {
    if (this.disposed) {
      return;
    }
    this.frame = requestAnimationFrame(this.loop);
    if (document.hidden) {
      return;
    }
    if (this.tour !== null) {
      const view = tourFrom(this.tour.from, (time - this.tour.started) / 1000, this.aspect(), this.height);
      this.setView(clampView(view, this.height(view.x, view.z)));
    }
    if (this.flightState !== null) {
      const t = (time - this.flightState.started) / 1000;
      this.setView(viewAt(this.flightState.flight, t));
      if (t >= this.flightState.flight.seconds) {
        this.flightState = null;
      }
    }
    const turning = this.controls.update();
    if (turning) {
      this.dirty = true;
    }
    if (this.inserts.length > 0) {
      // Bewegt sich das Bild, höchstens 4 ms je Bild fürs Einfügen; unter dem Standbild beim Start mehr (tilePacing.ts)
      this.inserts.run(insertBudget(this.flightState !== null || turning || this.trainsMoving || this.routeMoving, !this.visibleReady && !this.moved));
      // Für Tests und Messungen: längster Lauf und längster einzelner Schritt in Millisekunden
      this.canvas.dataset['insertLongest'] = `${this.inserts.longest.toFixed(1)} ${this.inserts.longestStep.toFixed(1)}`;
    }
    if (time - this.lastPlan > 400) {
      this.lastPlan = time;
      this.planTiles();
      this.showWindows();
      this.updateSolar(time);
    }
    // Für Tests: "1", wenn die Kamera steht und keine Kachel lädt oder aufs Einfügen wartet; "turning", wenn nur noch
    // die Steuerung Bewegung meldet (Nachlauf nach dem Ziehen); sonst "0" (Flug, Kacheln unterwegs). Ersetzt in e2e/
    // feste Wartezeiten (support.ts, atRest). Züge, Autos, Wetter und die Figur der Route bewegen sich weiter.
    const busy = this.flightState !== null || this.loading.size > 0 || this.inserts.length > 0;
    const rest = busy ? '0' : turning ? 'turning' : '1';
    if (this.canvas.dataset['rest'] !== rest) {
      this.canvas.dataset['rest'] = rest;
    }
    if (time - this.lastSigns >= 100) {
      this.lastSigns = time;
      // Nah- und Fernebene gehören zum Blick, nach dem die Schilder rechnen: Bis zum nächsten gezeichneten Bild gälten
      // sonst die des letzten. Endet ein Flug in einem großen Schritt (langsames Gerät, die Grafik noch am vorigen
      // Bild), lagen ferne Orte hinter der alten Fernebene und bekamen kein Schild, bis sich die Kamera wieder bewegte
      // (27.12.2026, e2e/signs.spec.ts bei 1920 × 1080: 12 von 28 Ladesäulen fehlten in einem von acht Läufen).
      this.fitDepth(this.camera.position.distanceTo(this.controls.target));
      this.updateSigns();
    }
    // Sonne und Fenster folgen der Uhr, einmal je Minute
    // Züge stellen; solange einer fährt, wird jedes Bild gezeichnet. Ein- und Aussteigen der Züge (Erscheinen,
    // Verschwinden) prüft die Schleife einmal je Sekunde, auch wenn sich sonst nichts bewegt.
    if (this.trains !== null && (this.trainsMoving || time - this.lastTrains > 1000)) {
      this.lastTrains = time;
      const { moving, changed } = this.trains.update(this.now());
      if (moving || changed || this.trainsMoving) {
        this.dirty = true;
        this.board.touch();
      }
      this.trainsMoving = moving;
    }
    // Die Figur der Route läuft: jedes Bild zeichnen, bis sie angekommen ist
    if (this.routeMoving) {
      this.routeMoving = this.routeLayer.update(time);
      this.dirty = true;
    }
    if (this.lightTween !== null) {
      // Die Vorschau wechselt die Uhrzeit: Das Licht gleitet in LIGHT_FADE_MS zum neuen Stand
      const t = Math.min(1, Math.max(0, (performance.now() - this.lightTween.started) / LIGHT_FADE_MS));
      const { from, to } = this.lightTween;
      if (t >= 1) {
        this.lightTween = null;
      }
      this.applyLight(mixLight(from, to, easeInOutCubic(t)));
      this.invalidate();
    }
    if (time - this.lastSun > 60_000) {
      this.lastSun = time;
      this.updateSun();
      this.invalidate();
    }
    const distance = this.camera.position.distanceTo(this.controls.target);
    // Wolken ziehen, Regen und Schnee fallen: mit eigener, gedrosselter Bildrate (sky.ts). Solche Bilder zählen nicht
    // für die Qualitätsstufe, sonst hielte die Drosselung sie für ein langsames Gerät.
    const target = this.controls.target;
    const weatherMoved = this.weather.update(time, target, distance, this.now().getTime(), this.height(target.x, target.z));
    // Autos fahren ebenso mit eigener Bildrate (webgl/Traffic.ts); auch diese Bilder zählen nicht für die Qualitätsstufe.
    // Autos und Menschen kennen einander: Autos bremsen vor Menschen im Fahrweg, Menschen laufen in kein Auto.
    const trafficMoved = this.traffic.update(time, this.now(), target, distance, this.governor.level, this.people.walkers);
    // Menschen gehen nur aus der Nähe (webgl/People.ts); ihr Wegenetz lädt beim ersten nahen Blick
    if (!this.pathsRequested && this.visibleReady && distance <= PEOPLE_DISTANCE) {
      void this.loadPaths();
    }
    const peopleMoved = this.people.update(time, this.now(), target, distance, this.governor.level, () => this.traffic.carBodies());
    const weatherOnly = (weatherMoved || trafficMoved || peopleMoved) && !this.dirty;
    this.canvas.dataset['radar'] = this.weather.radarLabel();
    const cars = String(this.traffic.count);
    if (this.canvas.dataset['cars'] !== cars) {
      this.canvas.dataset['cars'] = cars;
    }
    const people = String(this.people.count);
    if (this.canvas.dataset['people'] !== people) {
      this.canvas.dataset['people'] = people;
    }
    if (weatherOnly) {
      this.dirty = true;
    }
    if (!this.dirty) {
      this.frames = 0;
      this.secondStart = time;
      return;
    }
    if (this.gpuBusy()) {
      return;
    }
    this.dirty = false;
    // Für Tests und Fehlersuche: Abstand der Kamera zum Blickpunkt und Höhe der Kamera
    this.canvas.dataset['distance'] = distance.toFixed(1);
    this.canvas.dataset['height'] = this.camera.position.y.toFixed(1);
    this.canvas.dataset['azimuth'] = this.currentView().azimuth.toFixed(1);
    this.canvas.dataset['target'] = `${this.controls.target.x.toFixed(1)} ${this.controls.target.z.toFixed(1)}`;
    this.fitDepth(distance);
    this.placeShadow(distance);
    this.spot.fit(this.camera, this.canvas.clientHeight);
    this.renderer.render(this.scene, this.camera);
    if (this.captureWanted) {
      this.captureWanted = false;
      this.capture();
    }
    // Für Tests und Fehlersuche: Zeichenaufrufe und Dreiecke des letzten Bilds (mit Schattenlauf)
    this.canvas.dataset['calls'] = String(this.renderer.info.render.calls);
    this.canvas.dataset['triangles'] = String(this.renderer.info.render.triangles);
    this.fenceFrame();
    this.labels.render(this.scene, this.camera);
    this.reportVisible();
    if (weatherOnly) {
      this.frames = 0;
      this.secondStart = time;
    } else {
      this.countFrame(time);
    }
  };

  /** Nah- und Fernebene nach dem Abstand der Kamera zum Blickpunkt */
  private fitDepth(distance: number): void {
    const near = Math.min(160, Math.max(2, distance * 0.04));
    const far = Math.max(3500, distance * 2 + 4500);
    if (near !== this.camera.near || far !== this.camera.far) {
      this.camera.near = near;
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Erst zeichnen, wenn die Grafik das vorige Bild fertig hat. Ohne Grafikkarte (SwiftShader) stapeln sich sonst bei
   * jeder Kamerafahrt Bilder in der Warteschlange; Bedienung und Neuladen hängen dann Sekunden hinterher. Mit
   * Grafikkarte ist das vorige Bild fast immer fertig. Das Abfragen des Fence blockiert nicht.
   */
  private gpuBusy(): boolean {
    const gl = this.renderer.getContext();
    if (this.pendingFrame === null || !(gl instanceof WebGL2RenderingContext)) {
      return false;
    }
    if (gl.getSyncParameter(this.pendingFrame, gl.SYNC_STATUS) !== gl.SIGNALED) {
      return true;
    }
    gl.deleteSync(this.pendingFrame);
    this.pendingFrame = null;
    return false;
  }

  private fenceFrame(): void {
    const gl = this.renderer.getContext();
    if (gl instanceof WebGL2RenderingContext) {
      this.pendingFrame = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }
  }

  /** Bildrate nur messen, solange durchgehend gezeichnet wird (Bewegung, Flug) */
  private countFrame(time: number): void {
    this.frames += 1;
    if (time - this.secondStart < 1000) {
      return;
    }
    const fps = (this.frames * 1000) / (time - this.secondStart);
    this.frames = 0;
    this.secondStart = time;
    if (this.governor.second(fps) !== null) {
      this.applyQuality();
    }
  }

  /** Das Bild in CSS-Pixeln und was Kopf, Karte und Werte davon verdecken (tilePlan.ts) */
  private screen(): Screen {
    return { width: this.canvas.clientWidth || 1, height: this.canvas.clientHeight || 1, insets: this.insets, fov: this.camera.fov };
  }

  /** Einmal nach dem Start: Zeitpunkt, zu dem alle Kacheln im Bild gezeichnet sind */
  private visibleReady = false;

  /**
   * Für Tests und Messungen, nach jedem Bild bis zum ersten Mal „alles da“: data-visible nennt, wie viele der Kacheln
   * im Bild gezeichnet sind („12/17“), data-visible-ready die Millisekunden seit dem Aufruf der Seite, nach denen keine
   * mehr fehlte. Gezählt werden nur Kacheln, die planTiles() lädt. Dazu die Ereignisse visiblechange und visibleready am
   * Canvas (CityView nimmt danach das Standbild weg).
   */
  private reportVisible(): void {
    if (this.visibleReady || this.manifest.length === 0) {
      return;
    }
    const view = this.currentView();
    const centre = tileCentre(view);
    const radius = tileRadius(view);
    const screen = this.screen();
    const missing = visibleTiles(planTiles(this.manifest, centre.x, centre.z, radius, new Set(this.tiles.keys())).load, view, screen, this.height).length;
    const wanted = visibleTiles(planTiles(this.manifest, centre.x, centre.z, radius, new Set()).load, view, screen, this.height).length;
    const visible = `${wanted - missing}/${wanted}`;
    if (this.canvas.dataset['visible'] !== visible) {
      this.canvas.dataset['visible'] = visible;
      this.canvas.dispatchEvent(new CustomEvent('visiblechange', { detail: { have: wanted - missing, total: wanted } }));
    }
    if (missing === 0 && wanted > 0) {
      this.visibleReady = true;
      this.canvas.dataset['visibleReady'] = String(Math.round(performance.now()));
      this.canvas.dispatchEvent(new CustomEvent('visibleready'));
      void this.loadRoads();
    }
  }

  private planTiles(): void {
    if (this.manifest.length === 0) {
      return;
    }
    const view = this.currentView();
    const loaded = new Set([...this.tiles.keys(), ...this.loading]);
    const centre = tileCentre(view);
    const radius = tileRadius(view);
    const { load, unload } = planTiles(this.manifest, centre.x, centre.z, radius, loaded);
    unload.forEach((key) => this.unload(key));
    if (load.length === 0 && this.loader.waiting > 0) {
      // Alles Geplante ist angefragt: Was der frühe Start darüber hinaus geholt hat, braucht niemand mehr
      this.loader.dropPrefetched();
    }
    // Erst was im Bild liegt, der Vordergrund zuerst (orderTiles); geladen wird dasselbe wie bisher
    // Immer gleich viele unterwegs; load() ruft wieder hierher, sobald eine vom Worker zurück ist
    for (const tile of refill(orderTiles(load, view, this.screen(), this.height), this.flying, this.parallel)) {
      this.loading.add(`${tile.i},${tile.j}`);
      void this.load(tile);
    }
    // „Mein Haus“ hat sein Dach gedreht oder zurückgedreht: Kachel neu bauen; die alte bleibt stehen, bis die neue da ist
    for (const [key, tile] of this.tiles) {
      const entry = this.loading.has(key) || tile.turned === this.turnedIn(key).join(',') ? undefined : this.manifest.find((m) => `${m.i},${m.j}` === key);
      if (entry !== undefined) {
        this.loading.add(key);
        void this.load(entry);
      }
    }
  }

  /**
   * Holt eine Kachel vom Worker. Ist sie zurück, rückt sofort die nächste nach; die fertige kommt Netz für Netz über
   * inserts in die Szene. Bis dahin steht sie in loading, damit der Plan sie nicht noch einmal anfragt.
   */
  private async load(entry: ManifestTile): Promise<void> {
    const key = `${entry.i},${entry.j}`;
    const turned = this.turnedIn(key);
    const requests = [
      ...(entry.lod2 === undefined ? [] : [this.loader.load(`${this.base}/${entry.lod2}`)]),
      ...(entry.osm === undefined ? [] : [this.loader.load(`${this.base}/${entry.osm}`, turned)]),
      ...(entry.trees === undefined ? [] : [this.loader.load(`${this.base}/${entry.trees}`)]),
    ];
    this.flying += 1;
    const results = await Promise.allSettled(requests);
    this.flying -= 1;
    if (this.disposed) {
      return;
    }
    const existing = this.tiles.get(key);
    if (existing !== undefined && results.every((result) => result.status === 'rejected')) {
      // Neubau (gedrehtes Dach) gescheitert: Die stehende Kachel bleibt, und es wird nicht endlos neu versucht
      existing.turned = turned.join(',');
      this.loading.delete(key);
      this.planTiles();
      return;
    }
    this.reportLoaded(key);
    const group = new Group();
    const loaded: LoadedTile = { group, bounds: entry.bounds, windows: [], trunks: [], crowns: [], coarseCrowns: [], treeSets: [], nearTrees: false, farTrees: false, pickable: [], grounds: [], roofs: new Map(), meshes: [], turned: turned.join(',') };
    for (const result of results) {
      if (result.status === 'fulfilled') {
        this.inserts.push(...this.tileSteps(loaded, result.value, entry));
      }
    }
    this.inserts.push(() => this.attach(key, loaded));
    this.planTiles();
  }

  /**
   * Für Messungen, einmal nach dem Start: data-visible-loaded nennt die Millisekunden seit dem Aufruf, nach denen der
   * Worker alle Kacheln im Bild geliefert hat. Anders als data-visible-ready hängt das nicht an der Bildrate; ohne
   * Grafikkarte (SwiftShader) entstehen beim Laden nur wenige Bilder je Sekunde.
   */
  private reportLoaded(key: string): void {
    if (this.visibleLoaded) {
      return;
    }
    this.arrived.add(key);
    const view = this.currentView();
    const centre = tileCentre(view);
    const waiting = planTiles(this.manifest, centre.x, centre.z, tileRadius(view), new Set([...this.tiles.keys(), ...this.arrived])).load;
    if (visibleTiles(waiting, view, this.screen(), this.height).length === 0) {
      this.visibleLoaded = true;
      this.arrived.clear();
      this.canvas.dataset['visibleLoaded'] = String(Math.round(performance.now()));
    }
  }

  /** Letzter Schritt einer Kachel: Alle Netze hängen an der Gruppe, jetzt kommt sie in die Szene */
  private attach(key: string, loaded: LoadedTile): void {
    this.loading.delete(key);
    if (this.disposed) {
      return;
    }
    this.unload(key);
    this.solarDirty = true;
    // Hat das Wetter gewechselt, während die Netze warteten: Farben nachziehen
    this.paint(loaded);
    this.scene.add(loaded.group);
    this.tiles.set(key, loaded);
    // Für Tests: Kacheln, in denen ein Dach gedreht gebaut ist
    this.canvas.dataset['turned'] = [...this.tiles].filter(([, tile]) => tile.turned !== '').map(([k]) => k).join(' ');
    this.showWindows();
    this.loadedTiles = this.tiles.size;
    this.canvas.dataset['tiles'] = String(this.loadedTiles);
    this.invalidate();
  }

  /** Die Netze einer Kachel als einzelne Schritte, damit das Einfügen ins Zeitbudget eines Bilds passt */
  private tileSteps(target: LoadedTile, geometry: TileGeometry, entry: ManifestTile): (() => void)[] {
    const steps: (() => void)[] = [
      () => {
        for (const [tag, faces] of facesByBuilding(geometry.roofFaces)) {
          target.roofs.set(tag, faces);
        }
      },
    ];
    const parts: [MeshData | null, MeshStandardMaterial, boolean][] = [
      [geometry.terrain ?? null, this.materials.ground, false],
      [geometry.ground, this.materials.ground, false],
      [geometry.water, this.materials.water, false],
      [geometry.steel, this.materials.steel, false],
      [geometry.walls, this.materials.walls, true],
      [geometry.roofs, this.materials.roofs, true],
    ];
    for (const [data, material, casts] of parts) {
      if (data === null) {
        continue;
      }
      steps.push(() => {
        const buffer = new BufferGeometry();
        buffer.setAttribute('position', new BufferAttribute(data.position, 3));
        const summer = new BufferAttribute(data.color, 3);
        const winter = new BufferAttribute(data.snow, 3);
        buffer.setAttribute('color', this.skyState.snowCover ? winter : summer);
        this.finish(buffer, data);
        const mesh = new Mesh(buffer, material);
        mesh.castShadow = casts;
        mesh.receiveShadow = true;
        target.group.add(mesh);
        target.meshes.push({ mesh, summer, winter });
        if (data === geometry.terrain) {
          target.grounds.push(mesh);
        }
        if (casts) {
          mesh.userData['tile'] = { i: entry.i, j: entry.j };
          target.pickable.push({ mesh, tags: data.tags, heights: geometry.heights });
        }
      });
    }
    for (const [data, material] of [
      [geometry.windows, this.materials.windows],
      [geometry.litWindows, this.materials.litWindows],
    ] as const) {
      if (data === null) {
        continue;
      }
      steps.push(() => {
        const buffer = new BufferGeometry();
        buffer.setAttribute('position', new BufferAttribute(data.position, 3));
        buffer.setAttribute('color', new BufferAttribute(data.color, 3));
        this.finish(buffer, data);
        const mesh = new Mesh(buffer, material);
        target.group.add(mesh);
        target.windows.push(mesh);
        target.meshes.push({ mesh });
      });
    }
    if (geometry.trees.length > 0) {
      steps.push(() => this.addTrees(target, geometry));
    }
    return steps;
  }

  /** Normalen und Hüllkugel: vom Worker vorgerechnet (shade in meshBuilder.ts), sonst rechnet three.js */
  private finish(buffer: BufferGeometry, data: MeshData): void {
    if (data.normal === undefined || data.sphere === undefined) {
      buffer.computeVertexNormals();
      buffer.computeBoundingSphere();
      return;
    }
    buffer.setAttribute('normal', new BufferAttribute(data.normal, 3));
    buffer.boundingSphere = new Sphere(new Vector3(data.sphere[0], data.sphere[1], data.sphere[2]), data.sphere[3]);
  }

  /**
   * Bäume einer Datei der Kachel: sofort nur, was der Abstand gerade verlangt, nah feine Kronen und Stämme, fern grobe
   * Kronen. Die andere Art baut showWindows erst, wenn die Kachel die Grenze (detailDistance) überschreitet.
   */
  private addTrees(target: LoadedTile, geometry: TileGeometry): void {
    const set = { trees: geometry.trees, instances: geometry.treeInstances };
    target.treeSets.push(set);
    const { x, y, z } = this.camera.position;
    const near = withinReach(target.bounds, x, y, z, QUALITY[this.governor.level].detailDistance);
    if (near || target.nearTrees) {
      this.nearTrees(target, [set]);
    }
    if (!near || target.farTrees) {
      this.farTrees(target, [set]);
    }
  }

  /** Grobe Kronen für die Ferne */
  private farTrees(target: LoadedTile, sets: LoadedTile['treeSets']): void {
    target.farTrees = true;
    for (const set of sets) {
      const coarse = this.treeMesh(set, this.coarseCrown, this.materials.crowns, 'crown');
      coarse.visible = false;
      target.group.add(coarse);
      target.coarseCrowns.push(coarse);
      target.meshes.push({ mesh: coarse });
    }
  }

  /** Feine Kronen und Stämme (Stämme bleiben verdeckt, bis showWindows sie zeigt) */
  private nearTrees(target: LoadedTile, sets: LoadedTile['treeSets']): void {
    target.nearTrees = true;
    for (const set of sets) {
      const crowns = this.treeMesh(set, this.crown, this.materials.crowns, 'crown');
      const trunks = this.treeMesh(set, this.trunk, this.materials.trunks, 'trunk');
      crowns.visible = false;
      trunks.visible = false;
      target.group.add(crowns, trunks);
      target.crowns.push(crowns);
      target.trunks.push(trunks);
      target.meshes.push({ mesh: crowns }, { mesh: trunks });
    }
  }

  /** Ein InstancedMesh für alle Bäume einer Datei: Krone oder Stamm; die Matrizen hat der Worker gerechnet (engine/trees.ts) */
  private treeMesh(set: LoadedTile['treeSets'][number], geometry: BufferGeometry, material: MeshStandardMaterial, part: 'crown' | 'trunk'): InstancedMesh {
    const count = set.trees.length / TREE_STRIDE;
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.array.set(part === 'crown' ? set.instances.crowns : set.instances.trunks);
    mesh.instanceMatrix.needsUpdate = true;
    if (part === 'crown') {
      const colors = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) {
        colors.set(GREEN_RGB[k % GREEN_RGB.length] as number[], k * 3);
      }
      mesh.instanceColor = new InstancedBufferAttribute(colors, 3);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    return mesh;
  }



  private paint(tile: LoadedTile): void {
    for (const part of tile.meshes) {
      if (part.summer !== undefined && part.winter !== undefined) {
        part.mesh.geometry.setAttribute('color', this.skyState.snowCover ? part.winter : part.summer);
      }
    }
  }

  private unload(key: string): void {
    const tile = this.tiles.get(key);
    if (tile === undefined) {
      return;
    }
    this.scene.remove(tile.group);
    this.solarDirty = true;
    for (const part of tile.meshes) {
      if (!(part.mesh instanceof InstancedMesh)) {
        part.mesh.geometry.dispose();
      } else {
        part.mesh.dispose();
      }
    }
    this.tiles.delete(key);
    this.loadedTiles = this.tiles.size;
    this.canvas.dataset['tiles'] = String(this.loadedTiles);
    this.invalidate();
  }
}
