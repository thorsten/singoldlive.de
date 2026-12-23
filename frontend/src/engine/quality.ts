/**
 * Qualitätsstufen nach der Entscheidung zu Phase 1 (docs/DECISIONS.md): Gebremst hat überall die Pixelmenge. Die
 * Stufe regelt deshalb vor allem die Pixeldichte, dazu Schatten, Fenster und Bäume. Sie passt sich der gemessenen
 * Bildrate an und lässt sich von Hand festlegen.
 */
export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  pixelRatio: number;
  /**
   * Höchstens so viele Pixel je Bild, damit große Fenster nicht einbrechen (Mac mini mit 12,5 MP: 27 Bilder/s, mit
   * 3,3 MP volle 60). Je Stufe verschieden: Mit einer Grenze für alle sähen in einem großen Fenster alle Stufen gleich aus.
   */
  maxPixels: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Bis zu diesem Abstand werden Fenster gezeichnet, Bäume als feine Kronen */
  detailDistance: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { pixelRatio: 1, maxPixels: 1_500_000, shadows: false, shadowMapSize: 1024, detailDistance: 500 },
  medium: { pixelRatio: 1.5, maxPixels: 3_000_000, shadows: true, shadowMapSize: 2048, detailDistance: 800 },
  high: { pixelRatio: 2, maxPixels: 6_000_000, shadows: true, shadowMapSize: 4096, detailDistance: 1100 },
};

/** Tatsächliche Pixeldichte: Stufe, Gerät und Obergrenze der Stufe */
export function pixelRatio(level: QualityLevel, devicePixelRatio: number, width: number, height: number): number {
  const wanted = Math.min(QUALITY[level].pixelRatio, devicePixelRatio);
  const cap = Math.sqrt(QUALITY[level].maxPixels / Math.max(1, width * height));
  return Math.max(0.5, Math.min(wanted, cap));
}

const ORDER: QualityLevel[] = ['low', 'medium', 'high'];

/**
 * Passt die Stufe an die Bildrate an: Liegen die letzten Sekunden alle unter 30 Bildern, eine Stufe herunter; laufen
 * sie lange mit voller Wiederholrate, eine hinauf. Nach jedem Wechsel wird neu gemessen. Von Hand gesetzt bleibt sie.
 */
export class QualityGovernor {
  private seconds: number[] = [];
  private fixed = false;

  constructor(
    public level: QualityLevel = 'medium',
    private readonly downAfter = 4,
    private readonly upAfter = 20,
  ) {}

  /** Von Hand gesetzt; null gibt die Stufe wieder frei */
  set(level: QualityLevel | null): void {
    this.fixed = level !== null;
    if (level !== null) {
      this.level = level;
    }
    this.seconds = [];
  }

  /** Bilder der letzten Sekunde und die Wiederholrate des Bildschirms; liefert die neue Stufe, wenn sie wechselt */
  second(frames: number, refresh = 60): QualityLevel | null {
    if (this.fixed) {
      return null;
    }
    this.seconds.push(frames);
    const index = ORDER.indexOf(this.level);
    const recent = this.seconds.slice(-this.downAfter);
    if (recent.length === this.downAfter && recent.every((fps) => fps < 30) && index > 0) {
      return this.change(ORDER[index - 1] as QualityLevel);
    }
    const long = this.seconds.slice(-this.upAfter);
    if (long.length === this.upAfter && long.every((fps) => fps >= refresh * 0.95) && index < ORDER.length - 1) {
      return this.change(ORDER[index + 1] as QualityLevel);
    }
    return null;
  }

  private change(level: QualityLevel): QualityLevel {
    this.level = level;
    this.seconds = [];
    return level;
  }
}

/**
 * Stufe zum Start nach dem Namen des Renderers: Ohne Grafikkarte rechnet die CPU jedes Pixel (SwiftShader in Chromium,
 * llvmpipe unter Linux, Microsofts Basic Render Driver). Dann gleich niedrig, sonst mittel (docs/DECISIONS.md).
 */
export function startLevel(renderer: string): QualityLevel {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer) ? 'low' : 'medium';
}

export const QUALITY_KEY = 'singoldlive-quality';

/** Fest gewählte Bildqualität aus dem localStorage; ohne Eintrag oder mit kaputtem Eintrag: automatisch */
export function loadQuality(): QualityLevel | 'auto' {
  try {
    const raw = window.localStorage.getItem(QUALITY_KEY);
    return raw === 'low' || raw === 'medium' || raw === 'high' ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

/** Merkt die fest gewählte Bildqualität nur im Browser; „automatisch“ löscht den Eintrag */
export function saveQuality(quality: QualityLevel | 'auto'): void {
  try {
    if (quality === 'auto') {
      window.localStorage.removeItem(QUALITY_KEY);
    } else {
      window.localStorage.setItem(QUALITY_KEY, quality);
    }
  } catch {
    // Privater Modus ohne Speicher: dann eben nicht gemerkt
  }
}
