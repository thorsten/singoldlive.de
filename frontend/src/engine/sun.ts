/**
 * Sonnenstand nach den Formeln der NOAA, wie src/Live/Rule/SunCalculator.php im Backend. Rein, ohne WebGL: Die Engine
 * stellt damit Licht und Schatten nach Datum und Uhrzeit (docs/PLAN.md Phase 3).
 */

const RAD = Math.PI / 180;

function orbit(time: Date): { declination: number; equationOfTime: number } {
  const julianDay = time.getTime() / 86_400_000 + 2_440_587.5;
  const century = (julianDay - 2_451_545) / 36_525;
  const meanLongitude = (280.46646 + century * (36_000.76983 + century * 0.0003032)) % 360;
  const meanAnomaly = 357.52911 + century * (35_999.05029 - 0.0001537 * century);
  const eccentricity = 0.016708634 - century * (0.000042037 + 0.0000001267 * century);
  const anomaly = meanAnomaly * RAD;
  const centre =
    Math.sin(anomaly) * (1.914602 - century * (0.004817 + 0.000014 * century)) +
    Math.sin(2 * anomaly) * (0.019993 - 0.000101 * century) +
    Math.sin(3 * anomaly) * 0.000289;
  const omega = (125.04 - 1934.136 * century) * RAD;
  const apparentLongitude = (meanLongitude + centre - 0.00569 - 0.00478 * Math.sin(omega)) * RAD;
  const obliquity =
    (23 + (26 + (21.448 - century * (46.815 + century * (0.00059 - century * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(omega)) *
    RAD;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(apparentLongitude)) / RAD;
  const y = Math.tan(obliquity / 2) ** 2;
  const longitude = meanLongitude * RAD;
  const equationOfTime =
    (4 / RAD) *
    (y * Math.sin(2 * longitude) -
      2 * eccentricity * Math.sin(anomaly) +
      4 * eccentricity * y * Math.sin(anomaly) * Math.cos(2 * longitude) -
      0.5 * y * y * Math.sin(4 * longitude) -
      1.25 * eccentricity * eccentricity * Math.sin(2 * anomaly));
  return { declination, equationOfTime };
}

/** Höhe über dem Horizont und Azimut (von Norden im Uhrzeigersinn), in Grad */
export function sunPosition(time: Date, latitude: number, longitude: number): { elevation: number; azimuth: number } {
  const { declination, equationOfTime } = orbit(time);
  const minutes = time.getUTCHours() * 60 + time.getUTCMinutes() + time.getUTCSeconds() / 60;
  const trueSolarTime = (((minutes + equationOfTime + 4 * longitude) % 1440) + 1440) % 1440;
  const hourAngle = (trueSolarTime / 4 - 180) * RAD;
  const lat = latitude * RAD;
  const dec = declination * RAD;
  const cosZenith = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hourAngle);
  const zenith = Math.acos(Math.max(-1, Math.min(1, cosZenith)));
  const azimuth =
    Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / RAD + 180;
  return { elevation: 90 - zenith / RAD, azimuth: ((azimuth % 360) + 360) % 360 };
}

/**
 * Richtung zur Sonne in den Achsen der Stadt (x Osten, y oben, z Süden), Länge 1. Für das gerichtete Licht der Szene.
 */
export function sunDirection(time: Date, latitude: number, longitude: number): { x: number; y: number; z: number } {
  const { elevation, azimuth } = sunPosition(time, latitude, longitude);
  const e = elevation * RAD;
  const a = azimuth * RAD;
  return { x: Math.cos(e) * Math.sin(a), y: Math.sin(e), z: -Math.cos(e) * Math.cos(a) };
}

/**
 * Wie hell die Fenster leuchten, nach dem Sonnenstand in Grad: tagsüber 0, ab Sonnenuntergang heller, ab der
 * bürgerlichen Dämmerung (−6°) voll.
 */
export function windowGlow(sunElevation: number): number {
  if (sunElevation >= 2) {
    return 0;
  }
  if (sunElevation <= -6) {
    return 1;
  }
  return (2 - sunElevation) / 8;
}

/** Licht der Sonne für das Bild: Richtung zur Sonne (Länge 1) und ihre Höhe in Grad */
export interface SunLight {
  x: number;
  y: number;
  z: number;
  elevation: number;
}

export function sunLight(time: Date, latitude: number, longitude: number): SunLight {
  return { ...sunDirection(time, latitude, longitude), elevation: sunPosition(time, latitude, longitude).elevation };
}

/**
 * Licht zwischen zwei Sonnenständen (t von 0 bis 1) für den kurzen Übergang, wenn die Vorschau die Uhrzeit wechselt:
 * die Richtung auf dem kürzesten Weg gemischt, die Höhe folgt daraus.
 */
export function mixLight(from: SunLight, to: SunLight, t: number): SunLight {
  const s = Math.min(1, Math.max(0, t));
  const x = from.x + (to.x - from.x) * s;
  const y = from.y + (to.y - from.y) * s;
  const z = from.z + (to.z - from.z) * s;
  const length = Math.hypot(x, y, z);
  if (length < 1e-6) {
    return to;
  }
  return { x: x / length, y: y / length, z: z / length, elevation: Math.asin(y / length) / RAD };
}
