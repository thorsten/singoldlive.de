/**
 * Zeichnet den Himmel (docs/PLAN.md Phase 5): Wolken, Regen, Schneefall und Nebel. Was zu zeichnen ist, rechnen
 * ../sky.ts und ../radar.ts; hier stehen nur die Objekte der Szene. Mit Radarbildern fällt Regen oder Schnee nur dort,
 * wo das Radar etwas zeigt: Tropfen und Flocken lesen ihre Dichte aus einer kleinen Textur über Stadt und Umland
 * (keine zusätzlichen Zeichenaufrufe), Wolken über nassen Zellen sind dunkler, und am Stadtrand stehen Regenschleier. Wie Engine.ts von der Abdeckung ausgenommen und mit Playwright geprüft.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Fog,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  RedFormat,
  UnsignedByteType,
  Vector3,
  Vector4,
  type Material,
  type Scene,
} from 'three';
import { blendAt, RAIN_AREA, radarLabel, townRain, veilPosts, WET_SIZE, wetGrid, wetnessAt, type Blend, type RadarField, type TownRain } from '../radar';
import type { QualityLevel } from '../quality';
import { CLEAR, CLOUD_STEP, cloudField, driftedCloud, fall, fogRange, scatter, visibleClouds, type Fall, type SkyState } from '../sky';

/** Eine Wolke aus vier Ballen wie im Entwurf: Versatz (x, y, z) und Radius in Metern vor der Skalierung */
const PUFFS = [
  [-22, 0, -1, 13],
  [-6, 5, 1, 18],
  [14, 2, 0, 15],
  [28, -2, 0, 9],
] as const;
/** Quader, in dem es regnet oder schneit, bei nahem Blick: Kantenlänge und Höhe in Metern */
const BOX = { width: 1200, height: 260 } as const;
/** Länge eines Regentropfens als Anteil der Höhe */
const STREAK = 0.03;
/** So oft folgt das Bild der Uhr durch die Radarbilder (Millisekunden); dazwischen ändert sich nichts Sichtbares */
const RADAR_STEP = 5000;
/** Wolken über nassen Zellen: um diesen Anteil dunkler (gezeichnet) */
const WET_CLOUD = 0.55;
/** Ein Regenschleier am Stadtrand: Breite, Höhe der Wolkenbasis und Halbmesser der dunklen Wolke darüber, in Metern */
const VEIL = { width: 1100, base: 250, cloud: 700 } as const;
const VEIL_COLUMNS = [-0.5, 0, 0.5] as const;
const VEIL_ROWS = [0, 0.45, 1] as const;
const VEIL_RIM = 8;
const NIGHT = { fog: new Color('#232B3D'), cloud: new Color('#6F7AA6'), rain: new Color('#5E6E8C'), snow: new Color('#AEB9D6') };
const DAY = { fog: new Color('#CBD3DB'), cloud: new Color('#FFFFFF'), rain: new Color('#C4D6EC'), snow: new Color('#FFFFFF') };

export class Sky {
  private state: SkyState = CLEAR;
  private level: QualityLevel = 'medium';
  private readonly field = cloudField();
  private readonly cloudMaterial = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.25 });
  private readonly clouds = new InstancedMesh(new IcosahedronGeometry(1, 2), this.cloudMaterial, this.field.length * PUFFS.length);
  private readonly fog = new Fog('#CBD3DB', 1, 2);
  private readonly rainMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false });
  private readonly snowMaterial = new PointsMaterial({ size: 3, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false });
  /** Zwei Lagen übereinander: Fällt die untere durch den Boden, ist die obere an ihrer Stelle */
  private layers: (Points | LineSegments)[] = [];
  private falling: Fall | null = null;
  private readonly started = performance.now();
  private lastClouds = -Infinity;
  private lastFall = -Infinity;
  /** Nach set(): beim nächsten update() alles neu stellen */
  private fresh = true;
  /** Radarbilder aus /api/radar; null: Niederschlag gleichmäßig nach dem Zustand aus /api/live */
  private radar: RadarField | null = null;
  private blend: Blend | null = null;
  private rain: TownRain | null = null;
  private lastRadar = -Infinity;
  /** Dichte der Tropfen in Zehnteln, mit der die Lagen zuletzt gebaut wurden */
  private builtFor = '';
  private readonly wetData = new Uint8Array(WET_SIZE * WET_SIZE).fill(255);
  private readonly wetTexture = new DataTexture(this.wetData, WET_SIZE, WET_SIZE, RedFormat, UnsignedByteType);
  /** 1: Tropfen lesen ihre Dichte aus der Textur, 0: überall gleich */
  private readonly wetOn = { value: 0 };
  private readonly posts = veilPosts();
  private readonly veilMaterial = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide });
  private readonly veils = new Mesh(new BufferGeometry(), this.veilMaterial);
  private readonly veilColor = new Color();
  private readonly veilCloud = new Color();
  private readonly shade = new Color();

  constructor(
    private readonly scene: Scene,
    private readonly reducedMotion: boolean,
  ) {
    this.clouds.count = 0;
    this.clouds.frustumCulled = false;
    // Schatten auf der Stadt, sonst hängen die Wolken ohne Bezug im Bild
    this.clouds.castShadow = true;
    // Farbe je Ballen: über nassen Zellen dunkler. Von Anfang an da, damit das Programm nicht neu gebaut wird
    for (let k = 0; k < this.clouds.instanceMatrix.count; k++) {
      this.clouds.setColorAt(k, this.shade.setScalar(1));
    }
    // Das Eigenleuchten der Wolken folgt der Farbe des Ballens, sonst blieben dunkle Wolken hell
    this.cloudMaterial.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n\ttotalEmissiveRadiance *= vColor.rgb;\n#endif',
      );
    };
    scene.add(this.clouds);
    this.wetTexture.magFilter = LinearFilter;
    this.wetTexture.minFilter = LinearFilter;
    this.wetTexture.needsUpdate = true;
    this.readWetness(this.rainMaterial);
    this.readWetness(this.snowMaterial);
    this.buildVeils();
  }

  /**
   * Tropfen und Flocken sind nur so dicht, wie die Textur an ihrem Ort sagt; am Rand der Fläche laufen sie weich aus,
   * weiter außen ist keine Karte. Ohne Radarbilder (uWetOn 0) bleibt alles wie zuvor.
   */
  private readWetness(material: Material): void {
    material.onBeforeCompile = (shader) => {
      shader.uniforms['uWet'] = { value: this.wetTexture };
      shader.uniforms['uWetOn'] = this.wetOn;
      shader.uniforms['uWetArea'] = { value: new Vector4(RAIN_AREA.x0, RAIN_AREA.z0, 1 / RAIN_AREA.width, 1 / RAIN_AREA.depth) };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uWetArea;\nvarying vec2 vWetUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvWetUv = ((modelMatrix * vec4(transformed, 1.0)).xz - uWetArea.xy) * uWetArea.zw;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uWet;\nuniform float uWetOn;\nvarying vec2 vWetUv;')
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n\tvec2 wetEdge = smoothstep(vec2(0.0), vec2(0.08), vWetUv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - vWetUv);\n\tdiffuseColor.a *= mix(1.0, texture2D(uWet, vWetUv).r * wetEdge.x * wetEdge.y, uWetOn);',
        );
    };
  }

  /** Je Platz am Stadtrand ein senkrechter Schleier und darüber eine flache dunkle Wolke, beide zu den Rändern hin durchsichtig */
  private buildVeils(): void {
    const positions: number[] = [];
    const index: number[] = [];
    for (const post of this.posts) {
      const first = positions.length / 3;
      for (const row of VEIL_ROWS) {
        for (const column of VEIL_COLUMNS) {
          positions.push(post.x + post.along.x * column * VEIL.width, row * VEIL.base, post.z + post.along.z * column * VEIL.width);
        }
      }
      for (const [a, b] of [[0, 1], [1, 2], [3, 4], [4, 5]] as const) {
        index.push(first + a, first + b, first + a + 3, first + b, first + b + 3, first + a + 3);
      }
      const centre = positions.length / 3;
      positions.push(post.x, VEIL.base + 12, post.z);
      for (let k = 0; k < VEIL_RIM; k++) {
        const angle = (k / VEIL_RIM) * Math.PI * 2;
        positions.push(post.x + Math.cos(angle) * VEIL.cloud, VEIL.base, post.z + Math.sin(angle) * VEIL.cloud);
        index.push(centre, centre + 1 + k, centre + 1 + ((k + 1) % VEIL_RIM));
      }
    }
    const geometry = this.veils.geometry;
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array((positions.length / 3) * 4), 4));
    geometry.setIndex(index);
    this.veils.frustumCulled = false;
    this.veils.visible = false;
    this.veils.renderOrder = 2;
    this.scene.add(this.veils);
  }

  /**
   * Radarbilder aus /api/radar (../radar.ts); null nimmt sie weg, dann fällt wieder überall gleich viel. Welches Bild
   * gilt, entscheidet bei jedem update() die Uhr.
   */
  setRadar(field: RadarField | null): void {
    this.radar = field;
    this.lastRadar = -Infinity;
    this.fresh = true;
  }

  /** Kurzfassung für Tests und Fehlersuche (data-radar am Canvas): „none“ ohne Radarbild für jetzt */
  radarLabel(): string {
    return radarLabel(this.rain);
  }

  /** Wolken werfen Schatten auf die Stadt; die Vorschau von „Wann habe ich Sonne?“ schaltet sie ab (freier Himmel) */
  castShadows(on: boolean): void {
    this.clouds.castShadow = on;
  }

  set(state: SkyState, level: QualityLevel): void {
    this.state = state;
    this.level = level;
    this.clouds.count = visibleClouds(state.clouds) * PUFFS.length;
    this.scene.fog = state.fog === null ? null : this.fog;
    this.builtFor = '';
    this.buildFall();
    this.fresh = true;
  }

  /**
   * Was gerade fällt: mit einem Radarbild für jetzt die Art aus dem Zustand und die Dichte der nassesten Stelle über
   * Stadt und Umland (wo genau, sagt die Textur), sonst der Zustand aus /api/live.
   */
  private falls(): SkyState {
    if (this.rain === null) {
      return this.state;
    }
    const dense = Math.ceil(this.rain.max * 10) / 10;
    return { ...this.state, precipitation: dense > 0 ? this.state.kind : 'none', intensity: dense };
  }

  /** Baut die Lagen aus Tropfen oder Flocken neu, wenn sich Art, Dichte oder Qualitätsstufe geändert haben */
  private buildFall(): void {
    const state = this.falls();
    const key = `${state.precipitation}:${state.intensity.toFixed(2)}:${this.level}`;
    if (key === this.builtFor) {
      return;
    }
    this.builtFor = key;
    this.clearFall();
    this.falling = fall(state, this.level, this.reducedMotion);
    if (this.falling !== null && this.falling.count > 0) {
      const rain = state.precipitation === 'rain';
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(scatter(this.falling.count, rain ? STREAK : 0), 3));
      this.layers = [0, 1].map(() => {
        const layer = rain ? new LineSegments(geometry, this.rainMaterial) : new Points(geometry, this.snowMaterial);
        layer.frustumCulled = false;
        layer.matrixAutoUpdate = false;
        this.scene.add(layer);
        return layer;
      });
    }
  }

  /** Stellt Textur, Schleier und Zahl der Tropfen nach dem Radarbild für diesen Zeitpunkt (clock in Millisekunden seit 1970) */
  private followRadar(clock: number): void {
    this.blend = blendAt(this.radar, clock);
    const field = this.blend === null ? null : this.radar;
    this.rain = field === null || this.blend === null ? null : townRain(field, this.blend);
    this.wetOn.value = this.rain === null ? 0 : 1;
    if (field !== null && this.blend !== null) {
      wetGrid(field, this.blend, this.wetData);
      this.wetTexture.needsUpdate = true;
    }
    this.paintVeils();
    this.buildFall();
  }

  private paintVeils(): void {
    const color = this.veils.geometry.getAttribute('color') as BufferAttribute;
    const perPost = VEIL_ROWS.length * VEIL_COLUMNS.length + 1 + VEIL_RIM;
    let any = false;
    this.posts.forEach((post, k) => {
      const wet = this.radar === null || this.blend === null ? 0 : wetnessAt(this.radar, this.blend, post.x, post.z);
      any = any || wet > 0;
      let vertex = k * perPost;
      VEIL_ROWS.forEach((row) => {
        VEIL_COLUMNS.forEach((column) => {
          // Nur die Mitte ist zu sehen, oben dichter als am Boden; die Kanten sind durchsichtig
          color.setXYZW(vertex++, this.veilColor.r, this.veilColor.g, this.veilColor.b, column === 0 ? wet * (0.08 + 0.42 * row) : 0);
        });
      });
      color.setXYZW(vertex++, this.veilCloud.r, this.veilCloud.g, this.veilCloud.b, wet * 0.75);
      for (let rim = 0; rim < VEIL_RIM; rim++) {
        color.setXYZW(vertex++, this.veilCloud.r, this.veilCloud.g, this.veilCloud.b, 0);
      }
    });
    color.needsUpdate = true;
    this.veils.visible = any;
  }

  /** Farben nach dem Tageslicht: up ist die Höhe der Sonne als Sinus, 0 bei Nacht */
  setLight(up: number): void {
    const day = Math.min(1, up * 4);
    this.fog.color.lerpColors(NIGHT.fog, DAY.fog, day);
    this.cloudMaterial.color.lerpColors(NIGHT.cloud, DAY.cloud, day);
    this.cloudMaterial.emissive.copy(this.cloudMaterial.color);
    this.cloudMaterial.emissiveIntensity = 0.05 + 0.2 * day;
    this.rainMaterial.color.lerpColors(NIGHT.rain, DAY.rain, day);
    this.snowMaterial.color.lerpColors(NIGHT.snow, DAY.snow, day);
    this.veilColor.copy(this.rainMaterial.color);
    this.veilCloud.copy(this.cloudMaterial.color).multiplyScalar(1 - WET_CLOUD);
    this.paintVeils();
  }

  /**
   * Stellt Wolken und Niederschlag für diesen Zeitpunkt; target und distance sind Blickpunkt und Abstand der Kamera,
   * clock die Uhr (Millisekunden seit 1970), nach der das Radarbild gewählt wird, ground der Boden am Blickpunkt. Liefert true, wenn sich etwas bewegt
   * hat und neu gezeichnet werden muss.
   */
  update(time: number, target: Vector3, distance: number, clock: number, ground = 0): boolean {
    let moved = this.fresh;
    // Schleier über Regengebieten stehen wie der Niederschlag auf dem Boden am Blickpunkt
    if (this.veils.position.y !== ground) {
      this.veils.position.y = ground;
      moved = true;
    }
    if ((this.radar !== null || this.rain !== null) && (this.fresh || time - this.lastRadar >= RADAR_STEP)) {
      this.lastRadar = time;
      this.followRadar(clock);
      this.fresh = true;
      moved = true;
    }
    if (this.state.fog !== null) {
      // Folgt dem Abstand der Kamera; gezeichnet wird ohnehin nur, wenn sich die Kamera bewegt hat
      Object.assign(this.fog, fogRange(this.state.fog, distance));
    }
    const drifting = !this.reducedMotion && this.clouds.count > 0 && this.state.wind.speed > 0;
    if (this.fresh || (drifting && time - this.lastClouds >= CLOUD_STEP[this.level])) {
      this.lastClouds = time;
      this.placeClouds(this.reducedMotion ? 0 : (time - this.started) / 1000);
      moved = true;
    }
    if (this.falling !== null && this.layers.length > 0 && (this.fresh || time - this.lastFall >= 1000 / this.falling.fps)) {
      this.lastFall = time;
      this.placeFall(this.falling, (time - this.started) / 1000, target, distance, ground);
      moved = true;
    }
    this.fresh = false;
    return moved;
  }

  private placeClouds(seconds: number): void {
    const matrix = new Matrix4();
    const position = new Vector3();
    const scale = new Vector3();
    const rotation = new Quaternion();
    const shown = this.clouds.count / PUFFS.length;
    for (let k = 0; k < shown; k++) {
      const cloud = this.field[k];
      if (cloud === undefined) {
        break;
      }
      const { x, z } = driftedCloud(cloud, this.state.wind, seconds);
      const wet = this.radar === null || this.blend === null ? 0 : wetnessAt(this.radar, this.blend, x, z);
      PUFFS.forEach(([dx, dy, dz, radius], puff) => {
        const r = radius * cloud.scale;
        position.set(x + dx * cloud.scale, cloud.y + dy * cloud.scale, z + dz * cloud.scale);
        this.clouds.setMatrixAt(k * PUFFS.length + puff, matrix.compose(position, rotation, scale.set(r, r * 0.7, r)));
        this.clouds.setColorAt(k * PUFFS.length + puff, this.shade.setScalar(1 - WET_CLOUD * wet));
      });
    }
    this.clouds.instanceMatrix.needsUpdate = true;
    if (this.clouds.instanceColor !== null) {
      this.clouds.instanceColor.needsUpdate = true;
    }
  }

  /** Der Quader folgt dem Blickpunkt und wächst mit dem Abstand; im Wind fällt alles schräg. Er steht auf dem Boden am Blickpunkt (ground) */
  private placeFall(falling: Fall, seconds: number, target: Vector3, distance: number, ground: number): void {
    const size = Math.max(1, Math.min(6, distance / 700));
    const width = BOX.width * size;
    const height = BOX.height * size;
    const phase = ((seconds * falling.speed) / BOX.height) % 1;
    const { x: sx, z: sz } = falling.slant;
    this.layers.forEach((layer, k) => {
      const lift = (k - phase) * height;
      // Erst skalieren und um die Fallhöhe versetzen, dann scheren (x und z wandern mit sinkender Höhe in Windrichtung),
      // zuletzt an den Blickpunkt; die Schräge ist um die halbe Höhe zurückgenommen, damit der Quader mittig bleibt
      layer.matrix.set(
        width, -sx * height, 0, target.x - sx * lift + (sx * height) / 2,
        0, height, 0, ground + lift,
        0, -sz * height, width, target.z - sz * lift + (sz * height) / 2,
        0, 0, 0, 1,
      );
      layer.matrixWorldNeedsUpdate = true;
    });
  }

  private clearFall(): void {
    for (const layer of this.layers) {
      this.scene.remove(layer);
    }
    this.layers[0]?.geometry.dispose();
    this.layers = [];
  }

  dispose(): void {
    this.clearFall();
    this.scene.remove(this.clouds);
    this.scene.fog = null;
    this.clouds.geometry.dispose();
    this.clouds.dispose();
    this.cloudMaterial.dispose();
    this.rainMaterial.dispose();
    this.snowMaterial.dispose();
    this.scene.remove(this.veils);
    this.veils.geometry.dispose();
    this.veilMaterial.dispose();
    this.wetTexture.dispose();
  }
}
