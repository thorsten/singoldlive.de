import { describe, expect, it } from 'vitest';
import { CLEAR, CLOUD_AREA, CLOUDS, cloudField, daylight, driftedCloud, fall, fogRange, scatter, skyLabel, skyState, visibleClouds, type SkyInput } from './sky';

/** Selbst gebautes Beispiel in der Form des Wetterblocks von /api/live */
const calm: SkyInput = {
  stale: false,
  weatherCode: 0,
  cloudCover: 0,
  precipitation: 0,
  snowing: false,
  snowDepth: 0,
  windSpeed: 0,
  windDirection: 0,
  visibility: 24_000,
};

describe('skyState', () => {
  it('zeigt ohne Daten und bei veralteten Daten klaren Himmel (Plan 5.1)', () => {
    expect(skyState(null)).toBe(CLEAR);
    expect(skyState({ ...calm, stale: true, cloudCover: 100, snowing: true, snowDepth: 0.2, visibility: 300 })).toBe(CLEAR);
    expect(skyLabel(CLEAR)).toBe('clear');
  });

  it('bleibt bei ruhigem, klarem Wetter leer', () => {
    expect(skyState(calm)).toEqual(CLEAR);
  });

  it('zeichnet Wolken nach der Bedeckung', () => {
    expect(skyState({ ...calm, cloudCover: 50 }).clouds).toBe(0.5);
    expect(skyState({ ...calm, cloudCover: 140 }).clouds).toBe(1);
    expect(skyState({ ...calm, cloudCover: null }).clouds).toBe(0);
    expect(visibleClouds(0.5)).toBe(CLOUDS / 2);
    expect(visibleClouds(2)).toBe(CLOUDS);
  });

  it('unterscheidet Regen und Schneefall', () => {
    expect(skyState({ ...calm, weatherCode: 61, precipitation: 0.5 })).toMatchObject({ precipitation: 'rain', intensity: 0.5 });
    expect(skyState({ ...calm, weatherCode: 3, precipitation: 0.2 }).precipitation).toBe('rain');
    expect(skyState({ ...calm, weatherCode: 63, precipitation: null })).toMatchObject({ precipitation: 'rain', intensity: 0.25 });
    expect(skyState({ ...calm, weatherCode: 65, precipitation: 9 }).intensity).toBe(1);
    expect(skyState({ ...calm, weatherCode: 73, precipitation: 0.3, snowing: true })).toMatchObject({ precipitation: 'snow', intensity: 0.4 });
    expect(skyState({ ...calm, weatherCode: null, snowing: null })).toMatchObject({ precipitation: 'none', intensity: 0 });
  });

  it('lässt das Radar entscheiden, ob und wie stark es fällt, solange es frisch ist', () => {
    // Selbst gebaut in der Form des Blocks rain von /api/live
    const dry = { stale: false, state: 'dry', kind: null, mmH: 0 } as const;
    const snowModel = { ...calm, snowing: true, weatherCode: 73, precipitation: 0.3 };
    // Das Modell meldet Schneefall, das Radar ist trocken: Es fällt nichts
    expect(skyState({ ...snowModel, rain: dry }).precipitation).toBe('none');
    // Das Radar kündigt nur an: noch nichts über der Stadtmitte, aber die Art steht für den Stadtrand fest
    expect(skyState({ ...calm, rain: { stale: false, state: 'coming', kind: 'snow', mmH: 0 } })).toMatchObject({ precipitation: 'none', kind: 'snow' });
    // Es fällt: Art vom Backend, Stärke aus mm je Stunde
    expect(skyState({ ...calm, rain: { stale: false, state: 'falling', kind: 'rain', mmH: 2 } })).toMatchObject({ precipitation: 'rain', intensity: 0.5 });
    expect(skyState({ ...calm, rain: { stale: false, state: 'falling', kind: 'snow', mmH: 40 } })).toMatchObject({ precipitation: 'snow', intensity: 1 });
    expect(skyState({ ...calm, rain: { stale: false, state: 'falling', kind: 'unknown', mmH: null } })).toMatchObject({ precipitation: 'rain', intensity: 0.25 });
  });

  it('fällt ohne frisches Radar auf das Wetter zurück und zeichnet mit Radar auch ohne Wetter', () => {
    const snowModel = { ...calm, snowing: true, weatherCode: 73, precipitation: 0.3 };
    expect(skyState({ ...snowModel, rain: null }).precipitation).toBe('snow');
    expect(skyState({ ...snowModel, rain: { stale: true, state: 'dry', kind: null, mmH: 0 } }).precipitation).toBe('snow');
    expect(skyState({ ...snowModel, rain: { stale: false, state: null, kind: null, mmH: null } }).precipitation).toBe('snow');
    // Wetter veraltet, Radar frisch: Es regnet, aber ohne Wolken, Wind und Nebel aus dem Modell
    const onlyRadar = skyState({ ...calm, stale: true, cloudCover: 100, windSpeed: 30, rain: { stale: false, state: 'falling', kind: 'unknown', mmH: 6 } });
    expect(onlyRadar).toMatchObject({ precipitation: 'rain', clouds: 0, fog: null, snowCover: false, wind: CLEAR.wind });
    expect(skyState({ ...calm, stale: true, rain: { stale: true, state: 'falling', kind: 'rain', mmH: 6 } })).toBe(CLEAR);
  });

  it('legt die Schneedecke nach der Schneehöhe, nicht nach dem Schneefall', () => {
    expect(skyState({ ...calm, snowDepth: 0.04 }).snowCover).toBe(true);
    expect(skyState({ ...calm, snowDepth: 0.01 }).snowCover).toBe(true);
    expect(skyState({ ...calm, snowDepth: 0.004, snowing: true }).snowCover).toBe(false);
    // Ohne Schneehöhe bleibt der Schneefall der einzige Hinweis
    expect(skyState({ ...calm, snowDepth: null, snowing: true }).snowCover).toBe(true);
    expect(skyState({ ...calm, snowDepth: null }).snowCover).toBe(false);
  });

  it('zeichnet Nebel nach der Sichtweite, sonst nach dem Wettercode', () => {
    expect(skyState({ ...calm, visibility: 4200 }).fog).toBe(4200);
    expect(skyState({ ...calm, visibility: 40 }).fog).toBe(200);
    expect(skyState({ ...calm, visibility: 10_000 }).fog).toBeNull();
    expect(skyState({ ...calm, visibility: null, weatherCode: 45 }).fog).toBe(1000);
    expect(skyState({ ...calm, visibility: null, weatherCode: 3 }).fog).toBeNull();
    expect(skyState({ ...calm, visibility: null, weatherCode: null }).fog).toBeNull();
  });

  it('lässt den Wind dorthin wehen, wo er nicht herkommt', () => {
    const west = skyState({ ...calm, windSpeed: 36, windDirection: 270 }).wind;
    expect(west.x).toBeCloseTo(1);
    expect(west.z).toBeCloseTo(0);
    expect(west.speed).toBeCloseTo(10);
    const north = skyState({ ...calm, windSpeed: 18, windDirection: 0 }).wind;
    expect(north.x).toBeCloseTo(0);
    expect(north.z).toBeCloseTo(1);
    expect(skyState({ ...calm, windSpeed: 20, windDirection: null }).wind).toEqual(CLEAR.wind);
    expect(skyState({ ...calm, windSpeed: null, windDirection: 90 }).wind).toEqual(CLEAR.wind);
  });

  it('fasst den Zustand für das Canvas zusammen', () => {
    const state = skyState({ ...calm, cloudCover: 100, weatherCode: 73, snowing: true, snowDepth: 0.04, visibility: 4200 });
    expect(skyLabel(state)).toBe(`clouds:${CLOUDS} snow fog:4200 cover`);
    expect(skyLabel(skyState({ ...calm, weatherCode: 61 }))).toBe('rain');
  });
});

describe('Wolken', () => {
  it('stehen bei jedem Besuch an denselben Plätzen über der Stadt', () => {
    const field = cloudField();
    expect(field).toHaveLength(CLOUDS);
    expect(field).toEqual(cloudField());
    for (const cloud of field) {
      expect(cloud.x).toBeGreaterThanOrEqual(CLOUD_AREA.x0);
      expect(cloud.x).toBeLessThan(CLOUD_AREA.x0 + CLOUD_AREA.width);
      expect(cloud.z).toBeGreaterThanOrEqual(CLOUD_AREA.z0);
      expect(cloud.z).toBeLessThan(CLOUD_AREA.z0 + CLOUD_AREA.depth);
      expect(cloud.y).toBeGreaterThanOrEqual(190);
      expect(cloud.scale).toBeGreaterThanOrEqual(1.2);
    }
  });

  it('ziehen mit dem Wind und kommen am Rand gegenüber wieder herein', () => {
    const cloud = { x: 0, y: 200, z: 0, scale: 1 };
    expect(driftedCloud(cloud, CLEAR.wind, 600)).toEqual({ x: 0, z: 0 });
    const east = { x: 1, z: 0, speed: 10 };
    expect(driftedCloud(cloud, east, 30)).toEqual({ x: 300, z: 0 });
    const far = driftedCloud(cloud, east, CLOUD_AREA.width / 10 + 5);
    expect(far.x).toBeCloseTo(50);
    const back = driftedCloud(cloud, { x: 0, z: -1, speed: 10 }, CLOUD_AREA.depth / 10 + 5);
    expect(back.z).toBeCloseTo(-50);
  });

  it('lassen im Nebel die Stadt am Blickpunkt erkennbar', () => {
    // Weite Sicht, naher Blick: der Nebel steht in echter Entfernung
    expect(fogRange(4200, 1000)).toEqual({ near: 1260, far: 4200 });
    // Dichter Nebel aus der Ferne: begrenzt, damit das Bild nicht leer wird
    const dense = fogRange(300, 1000);
    expect(dense.far).toBe(1800);
    expect((1000 - dense.near) / (dense.far - dense.near)).toBeLessThan(0.4);
  });

  it('dämpfen das Tageslicht', () => {
    expect(daylight(0)).toBe(1);
    expect(daylight(1)).toBeCloseTo(0.45);
    expect(daylight(3)).toBeCloseTo(0.45);
  });
});

describe('Regen und Schneefall', () => {
  const snow = skyState({ ...calm, weatherCode: 73, precipitation: 0.3, snowing: true, windSpeed: 11.2, windDirection: 250 });
  const rain = skyState({ ...calm, weatherCode: 65, precipitation: 4, windSpeed: 18, windDirection: 270 });

  it('fällt nicht ohne Niederschlag und nicht mit prefers-reduced-motion', () => {
    expect(fall(CLEAR, 'high', false)).toBeNull();
    expect(fall(snow, 'high', true)).toBeNull();
  });

  it('richtet Menge und Bildrate nach der Qualitätsstufe', () => {
    expect(fall(rain, 'high', false)).toMatchObject({ count: 5000, fps: 30, speed: 110 });
    expect(fall(rain, 'low', false)).toMatchObject({ count: 1200, fps: 10 });
    expect(fall(snow, 'medium', false)).toMatchObject({ count: 1000, fps: 30, speed: 18 });
  });

  it('fällt schräg in Windrichtung, Schnee stärker als Regen', () => {
    const rainSlant = fall(rain, 'high', false)?.slant ?? { x: 0, z: 0 };
    expect(rainSlant.x).toBeCloseTo(5 / 9);
    expect(rainSlant.z).toBeCloseTo(0);
    const snowSlant = fall(snow, 'high', false)?.slant ?? { x: 0, z: 0 };
    expect(Math.hypot(snowSlant.x, snowSlant.z)).toBeCloseTo(1.2);
    expect(snowSlant.x).toBeGreaterThan(0);
  });

  it('verteilt Flocken als Punkte und Tropfen als Striche, immer gleich', () => {
    const flakes = scatter(50);
    expect(flakes).toHaveLength(150);
    expect(flakes).toEqual(scatter(50));
    expect(Math.min(...flakes)).toBeGreaterThanOrEqual(-0.5);
    expect(Math.max(...flakes)).toBeLessThanOrEqual(1);
    const drops = scatter(50, 0.03);
    expect(drops).toHaveLength(300);
    expect(drops[3]).toBe(drops[0]);
    expect(drops[4]).toBeCloseTo((drops[1] ?? 0) + 0.03);
    expect(drops[5]).toBe(drops[2]);
  });
});
