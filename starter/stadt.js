import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const ruhig = matchMedia('(prefers-reduced-motion:reduce)');
const klein = Math.min(innerWidth, innerHeight) < 700;

/* ---------- Karte laden (OpenStreetMap, ODbL) ---------- */
const antwort = await fetch('daten.json');
if (!antwort.ok) throw new Error('daten.json fehlt');
const leser = antwort.body.getReader(), stuecke = []; let geladen = 0;
for (;;) { const { done, value } = await leser.read(); if (done) break; stuecke.push(value); geladen += value.length; $('lade').textContent = `Schwabmünchen wird geladen … ${Math.round(geladen / 1000)} kB`; }
const D = JSON.parse(await new Blob(stuecke).text());
$('lade').textContent = `${(D.modelle.length + D.haeuser.length).toLocaleString('de')} Gebäude werden gebaut …`;
await new Promise(r => setTimeout(r, 30));
const [FX0, FX1, FZ0, FZ1] = D.feld;
/* Koordinaten stehen als Dezimeter-Schritte in den Daten */
const weg = a => { const p = []; let x = 0, z = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; z += a[i + 1]; p.push([x / 10, z / 10]); } return p; };

/* ---------- Stimmungen und Beispielwerte ---------- */
const STIMMUNG = {
  morgen: { name: 'Morgen', uhr: '07:06', himmel: ['#7FB2E8', '#FFE6BD'], sonne: '#FFD9A0', kraft: 3.1, pos: [.85, .42, .2], himmelslicht: 1.5, fenster: 0, zug: '+6 min', belegt: 3,
    titel: 'Der 07:00 nach Augsburg rollt ein. Sechs Minuten zu spät.', text: 'Dafür scheint die Sonne.', werte: ['+6 min', '1.480 kW', '3 belegt', '6 °C, klar'] },
  mittag: { name: 'Mittag', uhr: '12:40', himmel: ['#5AA3EA', '#D3EBFB'], sonne: '#FFF6E2', kraft: 2.9, pos: [.13, .77, .62], himmelslicht: 1.25, fenster: 0, zug: 'pünktlich', belegt: 6,
    titel: 'Auf den Dächern ist gerade mehr los als auf den Straßen.', text: 'Bester Moment des Tages für die Waschmaschine.', werte: ['pünktlich', '14.900 kW', '6 belegt', '17 °C, sonnig'] },
  abend: { name: 'Abend', uhr: '20:12', himmel: ['#2B3A78', '#F0906A'], sonne: '#FF9A62', kraft: 2.4, pos: [-.85, .31, .39], himmelslicht: 1.35, fenster: 1, zug: '+2 min', belegt: 7,
    titel: 'Feierabend. Die Dächer auch.', text: 'Die letzten Kilowatt gehen gerade ins Bett.', werte: ['+2 min', '90 kW', '7 belegt', '13 °C, klar'] },
  winter: { name: 'Winter', uhr: '17:19', himmel: ['#141F4E', '#5A6CA8'], sonne: '#C9D4FF', kraft: 1.5, pos: [.36, .72, .58], himmelslicht: 1.5, fenster: 1.3, schnee: 1, zug: 'pünktlich', belegt: 5,
    titel: 'Es schneit. Und der Zug ist trotzdem pünktlich.', text: 'Kein Witz.', werte: ['pünktlich', '0 kW', '5 belegt', '−1 °C, Schnee'] }
};
/* Kamera: Ziel x, y, z, Abstand, Richtung in Grad (0 = von Süden, 90 = von Osten), Höhe in Grad */
const ORTE = [
  { id: 'bahnhof', name: 'Bahnhof', kam: [440, 4, -48, 215, 40, 31], text: 'Züge erscheinen, wenn sie wirklich fahren. Bei Verspätung füllt sich der Bahnsteig.', quelle: 'Quelle: Deutsche Bahn, gesammelt von Singoldtakt' },
  { id: 'daecher', name: 'Dächer', kam: [-385, 6, 1080, 330, 20, 40], text: 'Die Module leuchten so stark, wie die Stadt gerade Sonnenstrom erzeugt. Zu sehen sind nur Anlagen von Firmen, Stadt und Vereinen ab 30 kWp. Private Anlagen zählen im Wert mit, erscheinen aber nicht auf der Karte.', quelle: 'Quelle: Schätzung von Singoldstrom' },
  { id: 'laden', name: 'Ladesäulen', kam: [-172, 6, -110, 125, 20, 32], text: 'Ein Auto an der Säule heißt: Ladepunkt belegt. Säulen ohne Live-Status bleiben grau.', quelle: 'Quelle: MobiData BW, über Singoldstrom' },
  { id: 'himmel', name: 'Himmel', kam: [-250, 45, -10, 560, 62, 9], text: 'Sonnenstand, Wolken und Schnee folgen dem echten Wetter. Der Turm von St. Michael ist laut Vermessung knapp 69 Meter hoch.', quelle: 'Quelle: Open-Meteo' }
];
const START = innerWidth < innerHeight * .8 ? [448, 0, -55, 290, 28, 32] : [10, 0, 5, 1010, 14, 34];

/* ---------- Grundgerüst ---------- */
const canvas = $('stadt');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, klein ? 1.75 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -FX0 + .3), new THREE.Plane(new THREE.Vector3(-1, 0, 0), FX1 + .3), new THREE.Plane(new THREE.Vector3(0, 0, 1), -FZ0 + .3), new THREE.Plane(new THREE.Vector3(0, 0, -1), FZ1 + .3)];
const szene = new THREE.Scene();
const kamera = new THREE.PerspectiveCamera(30, 1, 8, 9000);
const steuer = new OrbitControls(kamera, canvas);
Object.assign(steuer, { enableDamping: true, dampingFactor: .07, minDistance: 45, maxDistance: 7500, minPolarAngle: .1, maxPolarAngle: 1.46 });
const sonne = new THREE.DirectionalLight('#fff', 3);
sonne.castShadow = true; sonne.shadow.mapSize.setScalar(klein ? 2048 : 4096);
const licht = new THREE.HemisphereLight('#DDEBFF', '#8E8B70', 1.5);
szene.add(sonne, sonne.target, licht);

/* ---------- Hilfen ---------- */
let saat = 7; const zufall = () => (saat = (saat * 16807) % 2147483647) / 2147483647;
const waehle = a => a[Math.floor(zufall() * a.length)];
const SCHNEE = new THREE.Color('#F1F5FD'), farben = new Map();
const rgb = f => farben.get(f) ?? farben.set(f, new THREE.Color(f)).get(f);
let aus = 'hoch'; // Mitte des Körpers oder 'hoch': dahin zeigt die Rückseite, damit Licht und Schatten stimmen
class Netz {
  constructor(bunt = true) { this.p = []; this.c = []; this.w = []; this.bunt = bunt; }
  tri(a, b, c, farbe, schnee = 0) {
    if (aus) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if ((aus === 'hoch' ? ny : nx * (a[0] + b[0] + c[0] - 3 * aus[0]) + ny * (a[1] + b[1] + c[1] - 3 * aus[1]) + nz * (a[2] + b[2] + c[2] - 3 * aus[2])) < 0) [b, c] = [c, b]; }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); if (!this.bunt) return;
    const f = rgb(farbe), g = SCHNEE; for (let i = 0; i < 3; i++) { this.c.push(f.r, f.g, f.b); this.w.push(f.r + (g.r - f.r) * schnee, f.g + (g.g - f.g) * schnee, f.b + (g.b - f.b) * schnee); }
  }
  quad(a, b, c, d, farbe, schnee) { this.tri(a, b, c, farbe, schnee); this.tri(a, c, d, farbe, schnee); }
  mesh(mat, wirft = true) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    if (this.bunt) { g.userData = { sommer: new THREE.Float32BufferAttribute(this.c, 3), winter: new THREE.Float32BufferAttribute(this.w, 3) }; g.setAttribute('color', g.userData.sommer); netze.push(g); }
    g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = wirft; m.receiveShadow = true; szene.add(m); this.p = this.c = this.w = null; return m;
  }
}
const netze = [];
const matt = o => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide, ...o });
const wandMat = matt(), dachMat = matt(), bodenMat = matt({ roughness: 1 }), wasserMat = matt({ roughness: .25 });
const fensterMat = new THREE.MeshStandardMaterial({ color: '#6C8CB0', roughness: .35, side: THREE.DoubleSide, emissive: '#FFC55A', emissiveIntensity: 0 });
const pvMat = matt({ roughness: .22, metalness: .35, emissive: '#3F7BFF', emissiveIntensity: 0 });

/* Die Stadt ist in Kacheln geteilt: was nicht im Bild ist, wird nicht gezeichnet; Fenster nur in der Nähe */
const KACHEL = 400, kacheln = new Map();
const kachel = (x, z) => { const i = Math.floor(x / KACHEL), j = Math.floor(z / KACHEL), k = i + ',' + j; return kacheln.get(k) ?? kacheln.set(k, { mx: (i + .5) * KACHEL, mz: (j + .5) * KACHEL, bau: new Netz(), dach: new Netz(), fenster: new Netz(false), pv: new Netz(), boden: new Netz(), wasser: new Netz(), baeume: [] }).get(k); };

/* ---------- Boden ---------- */
function flaeche(netz, ringe, y, farbe, schnee) {
  const v = ringe.map(r => r.map(p => new THREE.Vector2(p[0], p[1]))), a = v.flat(), alt = aus; aus = 'hoch';
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v[0], v.slice(1))) netz.tri([a[i].x, y, a[i].y], [a[j].x, y, a[j].y], [a[k].x, y, a[k].y], farbe, schnee);
  aus = alt;
}
function band(netz, pts, breite, y, farbe, schnee) {
  const r = breite / 2, n = breite > 5 ? 10 : 6; aus = 'hoch';
  pts.forEach(([x, z], i) => {
    if (breite > 1) for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2; netz.tri([x, y, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], farbe, schnee); }
    if (!i) return; const [u, w] = pts[i - 1], l = Math.hypot(x - u, z - w) || 1, nx = -(z - w) / l * r, nz = (x - u) / l * r;
    netz.quad([u + nx, y, w + nz], [x + nx, y, z + nz], [x - nx, y, z - nz], [u - nx, y, w - nz], farbe, schnee);
  });
}
const FARBE = { acker: ['#D6C88C', '#C7C07C', '#B4BD74', '#CBB680', '#BFC985'], wiese: ['#93BE66', '#9CC46E'], grau: ['#C6C9BE'], gruen: ['#8FBC63'], park: ['#B4B7BF'], wald: ['#5F8C42'], busch: ['#7FA955'], sand: ['#E3D3A4'], platz: ['#7FA7A0'], rasen: ['#6FB04A'], tennis: ['#C97B52'], wasser: ['#4FA3D1'], pool: ['#3FC1E8'] };
{ const grund = new Netz(); grund.quad([FX0, 0, FZ0], [FX0, 0, FZ1], [FX1, 0, FZ1], [FX1, 0, FZ0], '#A9C77C', .95);
  aus = [(FX0 + FX1) / 2, -40, (FZ0 + FZ1) / 2]; const e = [[FX0, FZ0], [FX1, FZ0], [FX1, FZ1], [FX0, FZ1], [FX0, FZ0]];
  for (const [o, u, f] of [[0, -9, '#7FA055'], [-9, -48, '#8B6A4A'], [-48, -90, '#6E5239']]) for (let i = 0; i < 4; i++) grund.quad([e[i][0], o, e[i][1]], [e[i + 1][0], o, e[i + 1][1]], [e[i + 1][0], u, e[i + 1][1]], [e[i][0], u, e[i][1]], f, o ? 0 : .9);
  grund.mesh(bodenMat, false); }
const RANG = Object.keys(FARBE);
D.flaechen.forEach(([k, r]) => { const ringe = r.map(weg), [x, z] = ringe[0][0], q = kachel(x, z), nass = k === 'wasser' || k === 'pool';
  flaeche(nass ? q.wasser : q.boden, ringe, .12 + RANG.indexOf(k) * .06, waehle(FARBE[k]), nass ? .1 : k === 'park' ? .7 : .93);
  if (k === 'rasen') { const o = [...ringe[0], ringe[0][0]]; band(q.boden, o, .7, .95, '#F4F7EE', 0); } });
const WEG = { S: [10, 1.4, '#9FA3AF', .3], T: [9, 1.35, '#A6A9B4', .35], R: [6, 1.25, '#CFCDC8', .5], V: [3.6, 1.15, '#D2D0CA', .7], A: [2.8, 1.1, '#C9B58E', .8], F: [1.7, 1.05, '#E3DCCB', .8] };
const hauptstrassen = [], ortsstrassen = [], gleise = [];
D.wege.forEach(w => { const p = weg(w.at(-1)), q = kachel(...p[p.length >> 1]);
  if (w[0] === 'W') band(q.wasser, p, w[1] / 10, .98, '#4FA3D1', .05);
  else if (w[0] === 'G') { gleise.push(p); band(q.boden, p, 5.4, 1.3, '#9C9184', .5); }
  else { band(q.boden, p, ...WEG[w[0]]); if ('ST'.includes(w[0])) hauptstrassen.push(p); else if (w[0] === 'R') ortsstrassen.push(p); } });
{ const stahl = new Netz(); gleise.forEach(g => { for (const s of [-.75, .75]) band(stahl, g.map(([x, z], i) => { const [a, b] = g[Math.max(0, i - 1)], [c, d] = g[Math.min(g.length - 1, i + 1)], l = Math.hypot(c - a, d - b) || 1; return [x - (d - b) / l * s, z + (c - a) / l * s]; }), .3, 1.55, '#596073', .1); }); stahl.mesh(matt({ metalness: .5, roughness: .4 }), false); }

/* ---------- Häuser ---------- */
const WAND = ['#FBF3E2', '#F6E7C8', '#F4EFE8', '#EFD9B4', '#E9E4DA', '#F2D2B4', '#DDE3E0'], ZIEGEL = ['#B4533A', '#A4482F', '#C0623F', '#9A4A3A', '#8E5546', '#77656A'];
function fensterReihe(q, a, b, y0, h) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.min(60, Math.floor((l - 1.5) / 3.4)); if (n < 1) return;
  const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, alt = aus; aus = null;
  for (let y = y0 + 1.3; y + 1.6 < y0 + h; y += 2.9) for (let i = 0; i < n; i++) { if (zufall() < .12) continue; const m = (i + .5) * l / n, px = a[0] + ux * m + uz * .1, pz = a[1] + uz * m - ux * .1; // nach außen versetzt
    q.fenster.quad([px + ux * .65, y, pz + uz * .65], [px - ux * .65, y, pz - uz * .65], [px - ux * .65, y + 1.5, pz - uz * .65], [px + ux * .65, y + 1.5, pz + uz * .65]); }
  aus = alt;
}
const flaecheninhalt = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
function prisma(q, pts, y, h, wand, deckel, mitFenster) {
  if (flaecheninhalt(pts) < 0) pts = [...pts].reverse(); const alt = aus; aus = null; // danach liegt innen links, außen rechts
  pts.forEach((p, i) => { const o = pts[(i + 1) % pts.length]; q.bau.quad([o[0], y, o[1]], [p[0], y, p[1]], [p[0], y + h, p[1]], [o[0], y + h, o[1]], wand); if (mitFenster) fensterReihe(q, p, o, y, h); });
  aus = alt; flaeche(q.dach, [pts], y + h, deckel, .95);
}
function haus(q, [cx, cz, w, t, grad], h, first, wand, ziegel, chancePV = 0, mitFenster = true, seiten = null) {
  const r = grad * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), P = (u, v, y) => [cx + u * c - v * s, y, cz + u * s + v * c], W = w / 2, T = t / 2;
  aus = [cx, h * .5, cz];
  const e = [[-W, -T], [W, -T], [W, T], [-W, T]].map(([u, v]) => { const p = P(u, v, 0); return [p[0], p[2]]; });
  e.forEach((p, i) => { const o = e[(i + 1) % 4]; q.bau.quad([p[0], 0, p[1]], [o[0], 0, o[1]], [o[0], h, o[1]], [p[0], h, p[1]], wand); if (mitFenster) fensterReihe(q, p, o, 0, h); });
  for (const u of [-W, W]) q.bau.tri(P(u, -T, h), P(u, T, h), P(u, 0, h + first), wand);
  const o = mitFenster ? .6 : .25, y0 = h - first * o / T;
  for (const v of [-1, 1]) {
    q.dach.quad(P(-W - o, v * (T + o), y0), P(W + o, v * (T + o), y0), P(W + o, 0, h + first), P(-W - o, 0, h + first), ziegel, .93);
    const sonnig = v * c > .45 || (Math.abs(c) <= .45 && v * -s > 0); // Südseite, sonst eine der beiden Seiten
    if (seiten !== null ? seiten & (sonnig ? 1 : 2) : chancePV && sonnig && zufall() < chancePV) { aus = 'hoch'; const L = (f, u) => P(u, v * T * (1 - f), h + first * f + .32), U = W * (seiten ? .86 : .55 + zufall() * .35), n = Math.max(2, Math.round(U * 2 / 1.9));
      for (let i = 0; i < n; i++) for (const [f0, f1] of [[.12, .47], [.51, .86]]) { const u0 = -U + i * 2 * U / n, u1 = u0 + 2 * U / n - .18; q.pv.quad(L(f0, u0), L(f0, u1), L(f1, u1), L(f1, u0), '#2B55BE', .75); } aus = [cx, h * .5, cz]; }
  }
}
const pyramide = (q, x, z, r, y, h, farbe, schnee = .6, dreh = 0) => { aus = [x, y, z]; const e = [0, 1, 2, 3].map(i => { const a = dreh + Math.PI / 4 + i * Math.PI / 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; }); e.forEach((p, i) => q.dach.tri(p, e[(i + 1) % 4], [x, y + h, z], farbe, schnee)); };
const klotz = (q, x, z, b, y, h, farbe, dreh = 0) => prisma(q, [0, 1, 2, 3].map(i => { const a = dreh + Math.PI / 4 + i * Math.PI / 2; return [x + Math.cos(a) * b / Math.SQRT2, z + Math.sin(a) * b / Math.SQRT2]; }), y, h, farbe, farbe);
const first = (art, t) => art === 'g' ? Math.min(1.5, t * .22) : art === 'i' ? Math.min(3, t * .16) : art === 'w' ? Math.min(5, t * .34) : Math.min(6.5, t * .42);
const gebaeude = [], adressen = new Map(), raster = new Map();
for (const [art, hh, st, nr, x, z, rechtecke, ring, id] of D.haeuser) {
  const X = x / 10, Z = z / 10, h = hh / 10, q = kachel(X, Z), R = rechtecke ? rechtecke.map(r => r.map(v => v / 10)) : null, P = R ? null : weg(ring), g = { x: X, z: Z, h, R, P, adresse: st >= 0 ? `${D.strassen[st]} ${nr}` : null };
  gebaeude.push(g); if (g.adresse && !adressen.has(g.adresse)) adressen.set(g.adresse, g);
  const rk = Math.floor(X / 60) + ',' + Math.floor(Z / 60); (raster.get(rk) ?? raster.set(rk, []).get(rk)).push(g);
  const wand = art === 'b' ? '#F0C878' : art === 'k' ? '#F5E6C8' : art === 'i' ? waehle(['#E9E2D3', '#DDE1E6', '#EAD9BE', '#E3E6EA']) : waehle(WAND), ziegel = art === 'b' ? '#A4482F' : waehle(ZIEGEL), auf = art !== 'g';
  const TEILE = ['bau', 'dach', 'fenster', 'pv'], von = TEILE.map(n => q[n].p.length);
  if (R) R.forEach((r, i) => haus(q, r, h, first(art, r[3]), wand, ziegel, 0, auf));
  if (R) { Object.assign(g, { art, wand, ziegel, q, dreh: 0, bereich: TEILE.map((n, i) => [n, von[i], q[n].p.length]) }); g.solar = g.bereich[3][1] < g.bereich[3][2] ? 1 : 0; continue; }
  if (art === 'o') { prisma(q, P, h, .45, '#7C89AC', '#8E9ABB'); const s = Math.max(1, Math.round(P.length / 6)); aus = null; P.forEach(([a, b], i) => { if (i % s) return; const u = a + (X - a) * .12, v = b + (Z - b) * .12; prisma(q, [[u - .2, v - .2], [u + .2, v - .2], [u + .2, v + .2], [u - .2, v + .2]], 0, h, '#6B7796', '#6B7796'); }); }
  else prisma(q, P, 0, h, wand, art === 'i' ? '#B9BCC4' : waehle(['#B9BCC4', '#A9A6A2', '#9C8F88']), auf);
}

/* ---------- Amtliche Gebäudemodelle (LoD2): echte Wände und Dachflächen ---------- */
const newell = f => { let x = 0, y = 0, z = 0; f.forEach((a, i) => { const b = f[(i + 1) % f.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }); const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l, l / 2]; };
function vieleck(netz, f, n, farbe, schnee) { // ebenes Vieleck im Raum, Blickrichtung aus der Normalen
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]), [i, j] = ay >= ax && ay >= az ? [0, 2] : ax >= az ? [1, 2] : [0, 1], alt = aus; aus = null;
  for (const [a, b, c] of f.length === 3 ? [[0, 1, 2]] : THREE.ShapeUtils.triangulateShape(f.map(p => new THREE.Vector2(p[i], p[j])), [])) { const A = f[a], B = f[b], C = f[c], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], d = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]; d < 0 ? netz.tri(A, C, B, farbe, schnee) : netz.tri(A, B, C, farbe, schnee); }
  aus = alt;
}
const im2d = (p, x, y) => { let k = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) k = !k; return k; };
function solarAuf(netz, { f, n }, hoechstens) { // Module im Raster auf einer Dachfläche, mit Abstand zum Rand
  const w = Math.hypot(n[0], n[2]); let u; if (w > .1) u = [n[2] / w, 0, -n[0] / w]; else { let l = 0; f.forEach((a, i) => { const b = f[(i + 1) % f.length], d = Math.hypot(b[0] - a[0], b[2] - a[2]); if (d > l) { l = d; u = [(b[0] - a[0]) / d, 0, (b[2] - a[2]) / d]; } }); }
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], o = f[0], q = f.map(p => [(p[0] - o[0]) * u[0] + (p[2] - o[2]) * u[2], (p[0] - o[0]) * v[0] + (p[1] - o[1]) * v[1] + (p[2] - o[2]) * v[2]]), xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), B = 1.13, H = 1.76, R = .4, nx = Math.floor((x1 - x0) / B), ny = Math.floor((y1 - y0) / H), feld = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (x0 + x1) / 2 + (i - nx / 2) * B, y = (y0 + y1) / 2 + (j - ny / 2) * H; if ([[x - R, y - R], [x + B + R, y - R], [x + B + R, y + H + R], [x - R, y + H + R], [x + B / 2, y - R]].every(p => im2d(q, ...p))) feld.push([x, y, Math.abs(j + .5 - ny / 2) * 3 + Math.abs(i + .5 - nx / 2)]); }
  feld.sort((a, b) => a[2] - b[2]); const P = (x, y) => [o[0] + u[0] * x + v[0] * y + n[0] * .14, o[1] + v[1] * y + n[1] * .14, o[2] + u[2] * x + v[2] * y + n[2] * .14];
  for (const [x, y] of feld.slice(0, hoechstens)) vieleck(netz, [P(x + .04, y + .04), P(x + B - .04, y + .04), P(x + B - .04, y + H - .04), P(x + .04, y + H - .04)], n, '#2B55BE', .75);
}
for (const [art, hh, st, nr, x, z, V, F] of D.modelle) {
  const X = x / 10, Z = z / 10, q = kachel(X, Z), P = []; for (let i = 0; i < V.length; i += 3) P.push([X + V[i] / 10, V[i + 2] / 10, Z + V[i + 1] / 10]);
  const g = { x: X, z: Z, h: hh / 10, modell: true, q, dachP: [], solar: 0, sonnig: [], gross: art === 'i', adresse: st >= 0 ? `${D.strassen[st]} ${nr}` : null };
  gebaeude.push(g); if (g.adresse && (!adressen.has(g.adresse) || adressen.get(g.adresse).h < g.h && art !== 'g')) adressen.set(g.adresse, g);
  const rk = Math.floor(X / 60) + ',' + Math.floor(Z / 60); (raster.get(rk) ?? raster.set(rk, []).get(rk)).push(g);
  const wand = art === 'b' ? '#F0C878' : art === 'k' ? '#F8EBD0' : art === 't' ? '#F7F7F4' : art === 'i' ? waehle(['#E9E2D3', '#DDE1E6', '#EAD9BE', '#E3E6EA']) : waehle(WAND), ziegel = 'bk'.includes(art) ? '#A4482F' : waehle(ZIEGEL), grau = waehle(['#B9BCC4', '#A9ABB2', '#C3C4C8']);
  for (const [dachflaeche, ...ix] of F) { const f = ix.map(i => P[i]); let n = newell(f); if (dachflaeche) {
      if (n[1] < 0) n = [-n[0], -n[1], -n[2], n[3]]; const spitze = Math.max(...f.map(p => p[1])); if (n[1] > .05) g.dachP.push(f.map(p => [p[0], p[2]]));
      vieleck(q.dach, f, n, art === 'o' ? '#8E9ABB' : art === 't' ? '#5FA08E' : art === 'k' && spitze > 42 ? '#4A5568' : n[1] > .985 ? grau : ziegel, .94);
      if (art === 'o') { aus = null; const m = [f.reduce((a, p) => a + p[0], 0) / f.length, f.reduce((a, p) => a + p[2], 0) / f.length]; f.slice(0, 6).forEach(p => { const a = p[0] + (m[0] - p[0]) * .06, b = p[2] + (m[1] - p[2]) * .06, d = .11; for (const [k, l, o, r] of [[-d, -d, d, -d], [d, -d, d, d], [d, d, -d, d], [-d, d, -d, -d]]) q.bau.quad([a + k, 0, b + l], [a + o, 0, b + r], [a + o, p[1], b + r], [a + k, p[1], b + l], '#6B7796'); }); }
      else if ('hibw'.includes(art) && (n[1] < .98 && n[1] > .5 && n[3] > 14 && n[2] > -.3 * Math.hypot(n[0], n[2]) || n[1] >= .985 && n[3] > 250)) g.sonnig.push({ f, n, wert: n[1] >= .985 ? .2 : n[2] / Math.hypot(n[0], n[2]) + Math.min(.3, n[3] / 300) });
      continue; }
    if (art === 'o') continue; vieleck(q.bau, f, n, wand, 0);
    if (!'hibw'.includes(art) || n[3] < 8) continue;
    const y0 = Math.min(...f.map(p => p[1])), y1 = Math.max(...f.map(p => p[1])), traufe = Math.min(...f.filter(p => p[1] > y0 + 1).map(p => p[1])), ux = -n[2], uz = n[0], laengs = f.filter(p => p[1] < y0 + .3).map(p => [p[0] * ux + p[2] * uz, p]).sort((a, b) => a[0] - b[0]); if (laengs.length < 2 || !Number.isFinite(traufe)) continue;
    let a = [laengs[0][1][0], laengs[0][1][2]], b = [laengs.at(-1)[1][0], laengs.at(-1)[1][2]]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 2.6) continue; if (dz * n[0] - dx * n[2] < 0) [a, b] = [b, a];
    if (traufe - y0 > 2.3) fensterReihe(q, a, b, y0, traufe - y0 + .4); if (y1 - traufe > 2.9 && l > 6) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], e = [(b[0] - a[0]) / l * 2.6, (b[1] - a[1]) / l * 2.6]; fensterReihe(q, [m[0] - e[0], m[1] - e[1]], [m[0] + e[0], m[1] + e[1]], traufe - .9, 3.1); }
  }
  g.sonnig.sort((a, b) => b.wert - a.wert); const von = q.pv.p.length; g.pvBereich = [von, q.pv.p.length];
}

/* Solaranlagen: nur die, die Singoldstrom einzeln veröffentlicht (Betreiber ist keine natürliche Person, Stand 22.12.2026).
   Private Anlagen erscheinen nie auf einem Haus. x, z, kWp; mehrere Einheiten am selben Ort sind zusammengezählt. */
const ANLAGEN = [[-401,1055,744],[-1928,-81,343],[222,-149,331],[120,-2014,269],[260,-2101,471],[-376,1071,241],[-376,1107,149],[-121,-2139,152],[-621,365,338],[216,-1882,134],[336,-785,300],[-304,1108,108],[-447,-1675,100],[-1160,-994,99],[731,-2196,99],[402,-649,94],[-126,-215,83],[347,482,80],[-15,626,79],[-1108,291,73],[-1129,-334,70],[-404,79,68],[-615,1018,67],[-382,-1,63],[-385,1313,50],[-397,1328,50],[5,552,47],[-30,573,45],[-369,922,80],[32,-2102,44],[-568,887,41],[-350,274,40],[-353,-270,40],[-313,-264,37],[-995,-907,35],[248,584,65]];
for (const [x, z, kw] of ANLAGEN) {
  let b = 45, g = null; for (const e of gebaeude) if (e.sonnig?.length && !e.fest) { const d = (e.dachP.some(p => im2d(p, x, z)) ? 0 : Math.hypot(e.x - x, e.z - z)) - Math.min(8, e.sonnig[0].n[3] / 100); if (d < b) { b = d; g = e; } }
  if (!g) continue; g.fest = kw; let rest = Math.round(kw / .42); for (const f of g.sonnig) { if (rest < 4) break; const v = g.q.pv.p.length; solarAuf(g.q.pv, f, rest); rest -= (g.q.pv.p.length - v) / 18; }
}
/* Schlote und Silos aus OpenStreetMap, Höhe geschätzt */
{  const metall = new THREE.MeshStandardMaterial({ color: '#D7DCE4', metalness: .35, roughness: .45 }), ziegel = new THREE.MeshStandardMaterial({ color: '#A65A43', roughness: .9 });
  const rohr = (x, z, r, h, m, r2 = r) => { const k = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 20), m); k.position.set(x, h / 2, z); k.castShadow = k.receiveShadow = true; szene.add(k); };
  D.silos.forEach(([x, z, r]) => rohr(x / 10, z / 10, r / 10, 19, metall)); D.kamine.forEach(([x, z]) => rohr(x / 10, z / 10, 1.6, 34, ziegel, 1)); }
D.bahnsteige.forEach(p => { const r = weg(p); prisma(kachel(...r[0]), r, 0, 2.1, '#CFCBC2', '#E8E5DD'); });

/* ---------- Bäume ---------- */
for (const z of [D.baeume]) for (let i = 0; i < z.length; i += 3) kachel(z[i] / 10, z[i + 1] / 10).baeume.push([z[i] / 10, z[i + 1] / 10, z[i + 2] / 10]);
const nahKrone = new THREE.IcosahedronGeometry(1, 1), fernKrone = new THREE.IcosahedronGeometry(1.08, 0), stammGeo = new THREE.CylinderGeometry(.35, .45, 1, 5, 1, true), kroneMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), stammMat = new THREE.MeshStandardMaterial({ color: '#6B4F3A' });
const GRUEN = ['#5E9A46', '#6FA84F', '#4F8B45', '#7DB05A', '#8AA84A'].map(f => new THREE.Color(f)), WEISS = ['#E6ECF7', '#D5DEEF', '#C5D0E4'].map(f => new THREE.Color(f));
for (const k of kacheln.values()) {
  for (const [n, m, w] of [['bau', wandMat, true], ['dach', dachMat, true], ['fenster', fensterMat, false], ['pv', pvMat, false], ['boden', bodenMat, false], ['wasser', wasserMat, false]]) k[n] = k[n].mesh(m, w);
  if (k.fenster) k.fenster.receiveShadow = false;
  const n = k.baeume.length; if (!n) continue;
  k.nah = new THREE.InstancedMesh(nahKrone, kroneMat, n); k.fern = new THREE.InstancedMesh(fernKrone, kroneMat, n); k.stamm = new THREE.InstancedMesh(stammGeo, stammMat, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), hoch = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
  k.baeume.forEach(([x, z, r], i) => { q.setFromAxisAngle(hoch, i); k.nah.setMatrixAt(i, m.compose(p.set(x, r * 1.75, z), q, s.set(r, r * 1.2, r))); k.stamm.setMatrixAt(i, m.compose(p.set(x, r * .5, z), q, s.set(r * .4, r, r * .4))); k.nah.setColorAt(i, GRUEN[i % 5]); });
  k.fern.instanceMatrix = k.nah.instanceMatrix; k.fern.instanceColor = k.nah.instanceColor; k.nah.castShadow = k.nah.receiveShadow = k.fern.castShadow = true; szene.add(k.nah, k.fern, k.stamm);
}

/* ---------- Ladesäulen, Leute ---------- */
const autoFarben = ['#E5484D', '#F4F6FB', '#C3D66B', '#3F6FD8', '#2B3350', '#F0B340', '#9AA5BD'], autoTeile = { k: new THREE.BoxGeometry(4.6, 1.1, 2), d: new THREE.BoxGeometry(2.4, .95, 1.8), l: new THREE.BoxGeometry(.15, .35, 1.7), glas: new THREE.MeshStandardMaterial({ color: '#33456B', roughness: .2 }), schein: new THREE.MeshBasicMaterial({ color: '#FFF3C8' }), lack: autoFarben.map(f => new THREE.MeshStandardMaterial({ color: f, roughness: .35 })) };
function auto(i) { const g = new THREE.Group(), T = autoTeile, k = new THREE.Mesh(T.k, T.lack[i % 7]), d = new THREE.Mesh(T.d, T.glas), l = new THREE.Mesh(T.l, T.schein); k.position.y = 1; d.position.set(-.2, 1.95, 0); l.position.set(2.32, 1.1, 0); k.castShadow = true; g.add(k, d, l); g.scale.setScalar(1.3); return g; }
const ladeAutos = [], platz = new Netz();
D.laden.map(([x, z]) => [x / 10, z / 10]).sort((a, b) => Math.hypot(a[0] + 172, a[1] + 99) - Math.hypot(b[0] + 172, b[1] + 99)).forEach(([x, z], i) => { flaeche(platz, [[[x - 4, z - 4.6], [x + 4, z - 4.6], [x + 4, z + 2.6], [x - 4, z + 2.6]]], 1.45, '#7E8494', .3); const s = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4, 1.1), autoTeile.lack[1]), b = new THREE.Mesh(new THREE.BoxGeometry(1.2, .9, 1.2), new THREE.MeshStandardMaterial({ color: '#2F6BE0', emissive: '#2F6BE0', emissiveIntensity: .8 })); s.position.set(x, 3.2, z - 4); b.position.set(x, 5.2, z - 4); s.castShadow = true; const a = auto(i * 3); a.position.set(x, 1.4, z - .6); szene.add(s, b, a); ladeAutos.push(a); });
platz.mesh(matt(), false);
{ const n = 26, leute = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.5, 1.2, 3, 8), new THREE.MeshStandardMaterial({ roughness: .8 }), n), m = new THREE.Matrix4(), f = ['#E5484D', '#273C82', '#F0B340', '#1F6B4F', '#7A4FA3', '#fff', '#D96A2B'];
  for (let i = 0; i < n; i++) { const t = .04 + zufall() * .8, mitte = i < 21; leute.setMatrixAt(i, mitte ? m.makeTranslation(436.5 + 73 * t + zufall() * 1.4, 3.2, -14 - 136 * t) : m.makeTranslation(416 - 60 * t + zufall() * 1.6, 3.2, -10 + 124 * t)); leute.setColorAt(i, new THREE.Color(f[i % 7])); } leute.castShadow = true; szene.add(leute); }

/* ---------- Züge ---------- */
class Weg { constructor(p) { this.p = p; this.l = [0]; for (let i = 1; i < p.length; i++) this.l.push(this.l[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); this.laenge = this.l.at(-1); }
  bei(s) { let i = 1; while (i < this.p.length - 1 && s > this.l[i]) i++; const [a, b] = this.p[i - 1], [c, d] = this.p[i], t = (s - this.l[i - 1]) / (this.l[i] - this.l[i - 1] || 1); return [a + (c - a) * t, b + (d - b) * t]; }
  naechster(x, z) { let b = 1e9, r = 0; for (let s = 0; s < this.laenge; s += 2) { const [a, c] = this.bei(s), e = Math.hypot(a - x, c - z); if (e < b) { b = e; r = s; } } return r; } }
const zugFenster = [];
function zug(wagen, farbe, streifen) { return Array.from({ length: wagen }, (_, i) => { const w = new THREE.Group(), T = (b, h, t, y, f, o = {}) => { const m = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), new THREE.MeshStandardMaterial({ color: f, roughness: .4, ...o })); m.position.y = y; m.castShadow = true; w.add(m); return m; };
  T(18.4, 1.1, 3.1, 1.75, streifen); T(18.4, 2.5, 3.1, 3.5, farbe); const f = T(16.2, 1.05, 3.2, 3.85, '#26335A', { emissive: '#FFC55A', emissiveIntensity: 0 }); f.castShadow = false; zugFenster.push(f.material); T(17.6, .4, 2.6, 4.9, '#C4CBDA'); if (!i || i === wagen - 1) T(.5, 1.5, 2.5, 3.6, '#10182F').position.x = i ? -9.1 : 9.1; szene.add(w); return w; }); }
/* Rechtsverkehr: nach Augsburg (Norden) auf dem östlichen Gleis, nach Süden auf dem westlichen */
const nord = new Weg(weg(D.zuege[1]).reverse()), sued = new Weg(weg(D.zuege[0]).reverse()), zugN = zug(4, '#F4F6FB', '#3F7BD8'), zugS = zug(5, '#E9ECF3', '#C94B3C'), halt = nord.naechster(494, -112);
function stelle(z, w, s) { z.forEach((v, i) => { const m = s - 9.6 - i * 19.2, [a, b] = w.bei(m + 7), [c, d] = w.bei(m - 7); v.position.set((a + c) / 2, 1.2, (b + d) / 2); v.rotation.y = -Math.atan2(b - d, a - c); v.visible = m > 0 && m < w.laenge; }); }
const TAKT = 110;
function fahrplan(t) { const p = t % TAKT, an = 48, ab = 66;
  stelle(zugN, nord, p < an ? halt * (1 - (1 - p / an) ** 2) : p < ab ? halt : halt + (nord.laenge - halt + 120) * Math.min(1, (p - ab) / 38) ** 2);
  stelle(zugS, sued, ((t + 62) % TAKT) / 90 * (sued.laenge + 120)); }

/* ---------- Autos ---------- */
const knoten = new Map(), nk = p => p[0].toFixed(1) + ',' + p[1].toFixed(1), kante = (a, b) => { const k = nk(a); (knoten.get(k) ?? knoten.set(k, []).get(k)).push(b); };
hauptstrassen.forEach(g => g.forEach((p, i) => { if (i) { kante(g[i - 1], p); kante(p, g[i - 1]); } }));
const alleKnoten = [...knoten.keys()].map(k => k.split(',').map(Number)), verkehr = [];
const neu = f => { f.a = waehle(alleKnoten); f.b = waehle(knoten.get(nk(f.a))); f.s = 0; };
for (let i = 0; i < 80; i++) { const f = { m: auto(i), v: 10 + zufall() * 5, r: 0 }; neu(f); f.s = zufall() * Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]); szene.add(f.m); verkehr.push(f); }
function fahre(dt) { for (const f of verkehr) { let l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) || .01; f.s += f.v * dt; let n = 0; while (f.s >= l && n++ < 9) { f.s -= l; const w = knoten.get(nk(f.b)).filter(p => nk(p) !== nk(f.a)); if (w.length) { const z = waehle(w); f.a = f.b; f.b = z; } else neu(f); l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) || .01; }
  const ux = (f.b[0] - f.a[0]) / l, uz = (f.b[1] - f.a[1]) / l; let d = ((-Math.atan2(uz, ux) - f.r + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; f.r += d * Math.min(1, dt * 6); f.m.position.set(f.a[0] + ux * f.s - uz * 2.2, 1.4, f.a[1] + uz * f.s + ux * 2.2); f.m.rotation.y = f.r; } }

/* ---------- Wolken, Schnee, Laternen ---------- */
const wolkenMat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, emissive: '#fff', emissiveIntensity: .25 });
const wolken = [[-420, 190, -420, 1.3], [60, 215, -520, 1.6], [520, 200, -430, 1.1], [-1000, 230, 250, 1.6], [-1700, 240, -900, 2], [300, 240, 1200, 1.8], [-1500, 230, 1300, 1.7], [-600, 240, -1700, 1.8]].map(([x, y, z, s]) => { const g = new THREE.Group(); for (const [a, b, r] of [[-22, 0, 13], [-6, 5, 18], [14, 2, 15], [28, -2, 9]]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), wolkenMat); m.position.set(a, b, a % 7); m.scale.y = .7; g.add(m); } g.position.set(x, y, z); g.scale.setScalar(s); g.userData.x = x; szene.add(g); return g; });
const schneeGeo = new THREE.BufferGeometry(); { const p = []; for (let i = 0; i < 5000; i++) p.push((zufall() - .5) * 1200, zufall() * 260, (zufall() - .5) * 1200); schneeGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); }
const schnee = new THREE.Points(schneeGeo, new THREE.PointsMaterial({ color: '#fff', size: 2.1, transparent: true, opacity: .9, depthWrite: false })); schnee.frustumCulled = false; szene.add(schnee);
const laternen = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), v = x.createRadialGradient(32, 32, 0, 32, 32, 32); v.addColorStop(0, 'rgba(255,226,160,1)'); v.addColorStop(.25, 'rgba(255,200,110,.55)'); v.addColorStop(1, 'rgba(255,190,90,0)'); x.fillStyle = v; x.fillRect(0, 0, 64, 64);
  const p = []; for (const [liste, ab] of [[hauptstrassen, 42], [ortsstrassen, 38]]) for (const g of liste) { let rest = 12; for (let i = 1; i < g.length; i++) { const [a, b] = g[i - 1], [e, d] = g[i], l = Math.hypot(e - a, d - b); let s = rest; for (; s < l; s += ab) { const X = a + (e - a) * s / l - (d - b) / l * 4.5, Z = b + (d - b) * s / l + (e - a) / l * 4.5; if (raster.has(Math.floor(X / 60) + ',' + Math.floor(Z / 60))) p.push(X, 6, Z); } rest = s - l; } } for (let t = 0; t < 1; t += .1) p.push(417 - 60 * t, 7, -8 + 122 * t);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 15, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); })(); szene.add(laternen);

/* ---------- Oberfläche ---------- */
let stimmung = 'morgen', ort = null, haus1 = null, mein = null;
$('zeit').innerHTML = Object.entries(STIMMUNG).map(([k, s]) => `<button type="button" data-k="${k}">${s.name}</button>`).join('');
$('unten').innerHTML = ORTE.map((o, i) => `<button type="button" data-i="${i}"><span>${o.name}</span><span class="wert"></span></button>`).join('');
function schild(text, x, y, z, klick, art = '', weit = 1900) { const b = document.createElement('button'); b.type = 'button'; b.className = 'schild ' + art; b.textContent = text; b.style.visibility = 'hidden'; b.onclick = klick; document.body.insertBefore(b, $('kopf')); const s = { b, v: new THREE.Vector3(x, y, z), art, weit }; schilder.push(s); return s; }
const schilder = [];
const meinSchild = schild('Mein Haus', 0, 0, 0, () => zuHaus(mein), 'mein', 9000), hausSchild = schild('', 0, 0, 0, () => {}, 'wahl', 9000), zugSchild = schild('', 0, 8, 0, () => waehleOrt(0), 'zug', 2600);
schild('St. Michael', -326.5, 72, -13, () => waehleOrt(3), '', 9000); schild('Bahnhof', 401, 17, 4, () => waehleOrt(0), '', 9000);
for (const [t, x, y, z, k] of [['Wasserturm', -154, 47, -175, [-154, 14, -175, 190, 40, 24]], ['Rathaus', -337, 18, -637, [-337, 5, -637, 190, 20, 30]], ['Freibad', -820, 8, 680, [-815, 0, 690, 260, 10, 38]], ['TSV-Sportgelände', -1227, 10, -328, [-1235, 0, -380, 430, 15, 36]]]) schild(t, x, y, z, () => { ort = haus1 = null; zeige(); flug(k); }, '', 3200);
schild('Singold', -540, 4, -8, () => { ort = haus1 = null; zeige(); flug([-575, 0, 10, 290, -38, 32]); }); schild('Ladesäule', ...ladeAutos[0].position.toArray().map((v, i) => i === 1 ? 8 : v), () => waehleOrt(2));
function zeige() {
  const s = STIMMUNG[stimmung], o = ort === null ? null : ORTE[ort], h = haus1;
  $('uhr').textContent = s.uhr; $('titel').textContent = h ? h.adresse ?? 'Gebäude ohne Hausnummer' : o ? `${o.name}: ${s.werte[ort]}` : s.titel;
  $('text').textContent = h ? (h === mein ? 'Das ist als dein Haus gemerkt, nur in diesem Browser.' : (h.modell ? 'Höhe und Dachform stammen aus der amtlichen Vermessung.' + (h.fest ? ` Die Solaranlage mit ${h.fest} kWp steht im Marktstammdatenregister.` : h.sonnig.length ? ' Solarmodule kannst du selbst setzen, nur in diesem Browser.' : '') : 'Hier fehlt das amtliche Modell, das Dach ist geschätzt. Du kannst es drehen, nur in diesem Browser.')) : o ? o.text : s.text;
  $('quelle').hidden = !o || !!h; $('zurueck').hidden = !o && !h; $('quelle').textContent = o ? o.quelle : ''; $('merken').hidden = !h; $('merken').textContent = h === mein ? 'Nicht mehr merken' : 'Als mein Haus merken';
  $('drehen').hidden = !h?.art; $('solar').hidden = !!h?.fest || !(h?.art || h?.sonnig?.length); if (!$('solar').hidden) $('solar').textContent = 'Solar: ' + ['keins', 'Sonnenseite', 'andere Seite', 'beide Seiten'][h.solar];
  document.querySelectorAll('#unten button').forEach((b, i) => { b.setAttribute('aria-pressed', !h && i === ort); b.querySelector('.wert').textContent = s.werte[i]; });
  document.querySelectorAll('#zeit button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === stimmung));
  zugSchild.b.textContent = `Augsburg ${s.zug}`; hausSchild.b.textContent = h?.adresse ?? 'Hier'; if (h) hausSchild.v.set(h.x, h.h + 7, h.z); if (mein) meinSchild.v.set(mein.x, mein.h + 7, mein.z);
  hausSchild.aus = !h || h === mein; meinSchild.aus = !mein;
}
function setzeStimmung(k) {
  stimmung = k; const s = STIMMUNG[k], w = !!s.schnee; document.body.style.background = `linear-gradient(${s.himmel[0]}, ${s.himmel[1]})`;
  sonne.color.set(s.sonne); sonne.intensity = s.kraft; licht.intensity = s.himmelslicht; licht.color.set(w ? '#C3CFF6' : k === 'abend' ? '#B7B4E6' : '#DDEBFF');
  netze.forEach(g => g.setAttribute('color', g.userData[w ? 'winter' : 'sommer']));
  for (const q of kacheln.values()) if (q.nah) { for (let i = 0; i < q.nah.count; i++) q.nah.setColorAt(i, w ? WEISS[i % 3] : GRUEN[i % 5]); q.nah.instanceColor.needsUpdate = true; }
  fensterMat.emissiveIntensity = s.fenster; zugFenster.forEach(m => m.emissiveIntensity = s.fenster); laternen.visible = s.fenster > 0; schnee.visible = w; pvMat.emissiveIntensity = { morgen: .25, mittag: 1.1, abend: 0, winter: 0 }[k];
  ladeAutos.forEach((a, i) => a.visible = i < s.belegt); wolkenMat.color.set(s.fenster ? '#8E9AC8' : '#fff'); wolkenMat.emissiveIntensity = s.fenster ? .05 : .25; zeige();
}
/* Kamerafahrt */
let fahrt = null; const kugel = new THREE.Spherical();
function lage([x, y, z, r, az, el]) { const f = Math.max(1, Math.min(1.9, 1.25 / kamera.aspect)); return { ziel: new THREE.Vector3(x, y, z), r: r * f, phi: (90 - el) * Math.PI / 180, theta: az * Math.PI / 180 }; }
function setze(l) { kamera.position.setFromSphericalCoords(l.r, l.phi, l.theta).add(l.ziel); steuer.target.copy(l.ziel); }
function flug(k, dauer = 1.9) { const n = lage(k); if (ruhig.matches) { fahrt = null; setze(n); return; } kugel.setFromVector3(kamera.position.clone().sub(steuer.target)); const v = { ziel: steuer.target.clone(), r: kugel.radius, phi: kugel.phi, theta: kugel.theta }, d = ((n.theta - v.theta + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; const weit = v.ziel.distanceTo(n.ziel); fahrt = { v, n: { ...n, theta: v.theta + d }, t: 0, dauer: dauer + Math.min(1.6, weit / 1400), bogen: Math.min(700, weit * .35) }; }
function waehleOrt(i) { haus1 = null; ort = ort === i ? null : i; zeige(); flug(ort === null ? START : ORTE[ort].kam); }
function zuHaus(h) { if (!h) return; ort = null; haus1 = h; zeige(); flug([h.x, 3, h.z, 125, 24, 34]); }
$('unten').onclick = e => { const b = e.target.closest('button'); if (b) waehleOrt(+b.dataset.i); };
$('zeit').onclick = e => { const b = e.target.closest('button'); if (b) setzeStimmung(b.dataset.k); };
$('zurueck').onclick = () => { ort = haus1 = null; zeige(); flug(START); };
$('pur').onclick = () => { const an = document.body.classList.toggle('pur'); $('pur').setAttribute('aria-pressed', an); $('pur').textContent = an ? 'Anzeigen' : 'Nur Stadt'; };
if (document.fullscreenEnabled) { $('voll').hidden = false; $('voll').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { $('voll').hidden = true; }); addEventListener('fullscreenchange', () => $('voll').textContent = document.fullscreenElement ? 'Vollbild beenden' : 'Vollbild'); }
/* Mein Haus: bleibt nur in diesem Browser */
const MERK = 'singoldlive-mein-haus';
$('merken').onclick = () => { mein = haus1 === mein ? null : haus1; try { mein ? localStorage.setItem(MERK, JSON.stringify([Math.round(mein.x), Math.round(mein.z)])) : localStorage.removeItem(MERK); } catch {} zeige(); };
try { const m = JSON.parse(localStorage.getItem(MERK)); if (m) mein = gebaeude.reduce((b, g) => { const e = Math.hypot(g.x - m[0], g.z - m[1]) + (g.h < 4 ? 2 : 0); return e < b[0] ? [e, g] : b; }, [8, null])[1]; } catch {}
/* Dach von Hand korrigieren: First um 90 Grad drehen, Solarmodule setzen. Bleibt nur in diesem Browser */
const DACH = 'singoldlive-daecher';let daecher = {}; try { daecher = JSON.parse(localStorage.getItem(DACH)) ?? {}; } catch {}
const naechstes = (x, z, weit) => { let b = weit, r = null; for (const g of gebaeude) { const e = Math.hypot(g.x - x, g.z - z) + (g.h < 4 ? 2 : 0); if (e < b) { b = e; r = g; } } return r; };
const hausKey = g => Math.round(g.x) + ',' + Math.round(g.z);
function baueNeu(g) {
  if (g.modell) { // nur die Module ändern, das Dach ist amtlich
    if (g.eigen) g.eigen.forEach(m => { szene.remove(m); const i = netze.indexOf(m.geometry); if (i >= 0) netze.splice(i, 1); m.geometry.dispose(); }); else if (g.pvBereich[1] > g.pvBereich[0]) { const p = g.q.pv.geometry.attributes.position; p.array.fill(0, ...g.pvBereich); p.needsUpdate = true; }
    const t = new Netz(); g.sonnig.forEach((f, i) => { if (i < 2 && g.solar & (i + 1)) solarAuf(t, f, g.gross ? 220 : 28); }); g.eigen = [t.mesh(pvMat, false)].filter(Boolean); if (STIMMUNG[stimmung].schnee) g.eigen.forEach(m => m.geometry.setAttribute('color', m.geometry.userData.winter)); return; }
  if (g.eigen) g.eigen.forEach(m => { szene.remove(m); const i = netze.indexOf(m.geometry); if (i >= 0) netze.splice(i, 1); m.geometry.dispose(); });
  else for (const [n, a, b] of g.bereich) if (b > a) { const p = g.q[n].geometry.attributes.position; p.array.fill(0, a, b); p.needsUpdate = true; } // altes Haus aus der Kachel nehmen
  const alt = saat; saat = Math.abs(Math.round(g.x * 31 + g.z * 17)) + 1; const t = { bau: new Netz(), dach: new Netz(), fenster: new Netz(false), pv: new Netz() }, auf = g.art !== 'g';
  g.R.forEach((r, i) => { const [x, z, w, b, d] = r, q = g.dreh ? [x, z, b, w, d + 90] : r; haus(t, q, g.h, first(g.art, q[3]), g.wand, g.ziegel, 0, auf, i ? 0 : g.solar); }); saat = alt;
  g.eigen = [t.bau.mesh(wandMat), t.dach.mesh(dachMat), t.fenster.mesh(fensterMat, false), t.pv.mesh(pvMat, false)].filter(Boolean);
  if (STIMMUNG[stimmung].schnee) g.eigen.forEach(m => m.geometry.userData.winter && m.geometry.setAttribute('color', m.geometry.userData.winter));
}
function aendere(g) { baueNeu(g); daecher[hausKey(g)] = [g.dreh, g.solar]; try { localStorage.setItem(DACH, JSON.stringify(daecher)); } catch {} zeige(); }
$('drehen').onclick = () => { haus1.dreh = haus1.dreh ? 0 : 1; aendere(haus1); };
$('solar').onclick = () => { haus1.solar = (haus1.solar + 1) % 4; aendere(haus1); };
for (const [k, d] of Object.entries(daecher)) { const [x, z] = k.split(',').map(Number), g = naechstes(x, z, 7); if (g && !g.fest && (g.art || g.sonnig?.length)) { [g.dreh, g.solar] = d; baueNeu(g); } }
/* Adresssuche */
const norm = t => t.toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/str(\.|(?=\s|$))/g, 'strasse').replace(/[^a-z0-9]/g, '');
const register = [...adressen.keys()].map(a => [norm(a), a]).sort((a, b) => a[1].localeCompare(b[1], 'de', { numeric: true })), suche = $('suche'), treffer = $('treffer');
function finde() { const q = norm(suche.value); treffer.replaceChildren(); if (q.length < 2) return []; const l = register.filter(r => r[0].startsWith(q)); if (l.length < 6) l.push(...register.filter(r => !r[0].startsWith(q) && r[0].includes(q)).slice(0, 6 - l.length)); const e = l.slice(0, 6);
  e.forEach(([, a]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = a; b.onclick = () => nimm(a); treffer.append(b); }); if (!e.length) { const p = document.createElement('p'); p.textContent = 'Keine Hausnummer dazu in OpenStreetMap. Tipp das Haus einfach im Modell an.'; treffer.append(p); } return e; }
const nimm = a => { suche.value = a; treffer.replaceChildren(); suche.blur(); zuHaus(adressen.get(a)); };
suche.oninput = finde; $('suchform').onsubmit = e => { e.preventDefault(); const l = finde(); if (l.length) nimm(l[0][1]); };
/* Haus antippen */
const strahl = new THREE.Raycaster(), innen = (p, x, z) => { let k = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) k = !k; return k; };
const drin = (g, x, z) => g.modell ? g.dachP.some(p => innen(p, x, z)) : g.P ? innen(g.P, x, z) : g.R.some(([a, b, w, t, d]) => { const r = d * Math.PI / 180, u = (x - a) * Math.cos(r) + (z - b) * Math.sin(r), v = -(x - a) * Math.sin(r) + (z - b) * Math.cos(r); return Math.abs(u) < w / 2 + .5 && Math.abs(v) < t / 2 + .5; });
function hausBei(cx, cy) { strahl.setFromCamera(new THREE.Vector2(cx / innerWidth * 2 - 1, 1 - cy / innerHeight * 2), kamera); const { origin: o, direction: d } = strahl.ray; if (d.y > -.02) return null;
  for (let y = 24; y >= 0; y -= 1) { const t = (y - o.y) / d.y, x = o.x + d.x * t, z = o.z + d.z * t, i = Math.floor(x / 60), j = Math.floor(z / 60); if (t < 0) continue; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const g of raster.get((i + a) + ',' + (j + b)) ?? []) if (g.h + 3 >= y && drin(g, x, z)) return g; } return null; }
let druck = null; canvas.addEventListener('pointerdown', e => druck = [e.clientX, e.clientY, e.timeStamp]); canvas.addEventListener('pointerup', e => { if (!druck || e.button || Math.hypot(e.clientX - druck[0], e.clientY - druck[1]) > 6 || e.timeStamp - druck[2] > 400) return; if (kamera.position.distanceTo(steuer.target) > 2200) return; const g = hausBei(e.clientX, e.clientY); if (g) zuHaus(g); });
steuer.addEventListener('start', () => fahrt = null);

function groesse() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); kamera.aspect = w / h; kamera.updateProjectionMatrix(); }
addEventListener('resize', groesse); groesse(); setzeStimmung('morgen');
if (ruhig.matches) setze(lage(START)); else { setze(lage([-700, 0, -100, 6200, 40, 52])); flug(START, 4.5); }

/* ---------- Schleife ---------- */
let alt = performance.now(), zeit = 30, schattenStand = ''; const v = new THREE.Vector3();
function bild(jetzt) {
  const dt = Math.min(.05, (jetzt - alt) / 1000); alt = jetzt; const still = ruhig.matches;
  if (!still) { zeit += dt; fahre(dt); wolken.forEach((g, i) => g.position.x = g.userData.x + Math.sin(zeit * .02 + i) * 90);
    if (schnee.visible) { const p = schneeGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) - dt * (14 + i % 9); p.setY(i, y < 0 ? 260 : y); } p.needsUpdate = true; } } else fahre(0);
  fahrplan(still ? 55 : zeit);
  if (fahrt) { fahrt.t = Math.min(1, fahrt.t + dt / fahrt.dauer); const e = fahrt.t < .5 ? 4 * fahrt.t ** 3 : 1 - (-2 * fahrt.t + 2) ** 3 / 2, { v: a, n: b } = fahrt, L = THREE.MathUtils.lerp; setze({ ziel: a.ziel.clone().lerp(b.ziel, e), r: L(a.r, b.r, e) + Math.sin(Math.PI * e) * fahrt.bogen, phi: L(a.phi, b.phi, e), theta: L(a.theta, b.theta, e) }); if (fahrt.t === 1) fahrt = null; }
  const Z = steuer.target, K = THREE.MathUtils.clamp; Z.set(K(Z.x, FX0, FX1), K(Z.y, 0, 80), K(Z.z, FZ0, FZ1)); steuer.update();
  const r = kamera.position.distanceTo(Z); kamera.near = K(r * .04, 2, 160); kamera.far = Math.max(3500, r * 2 + 4500); kamera.updateProjectionMatrix();
  /* Schatten wandern mit dem Ausschnitt */
  const halb = 2 ** (Math.ceil(Math.log2(K(r * .8, 130, 2600)) * 2) / 2), raste = halb / 16, sx = Math.round(Z.x / raste) * raste, sz = Math.round(Z.z / raste) * raste, st = [halb, sx, sz, stimmung].join();
  if (st !== schattenStand) { schattenStand = st; const c = sonne.shadow.camera, [a, b, d] = STIMMUNG[stimmung].pos, w = halb * 2 + 400; sonne.target.position.set(sx, 0, sz); sonne.position.set(sx + a * w, b * w, sz + d * w); Object.assign(c, { left: -halb, right: halb, top: halb, bottom: -halb, near: 10, far: w * 2 }); c.updateProjectionMatrix(); sonne.shadow.normalBias = halb / 900; }
  for (const k of kacheln.values()) { const e = Math.hypot(kamera.position.x - k.mx, kamera.position.y, kamera.position.z - k.mz), nah = e < (klein ? 650 : 950); if (k.fenster) k.fenster.visible = e < (klein ? 1300 : 2100); if (k.nah) { k.nah.visible = k.stamm.visible = nah; k.fern.visible = !nah; } }
  schnee.position.set(Z.x, 0, Z.z); renderer.render(szene, kamera);
  const W = innerWidth, H = innerHeight, belegt = [];
  for (const s of schilder) { if (s === zugSchild) { const w = zugN[1].position; s.v.set(w.x, 9, w.z); }
    const e = kamera.position.distanceTo(s.v); v.copy(s.v).project(kamera); const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H, b = s.b.offsetWidth || 90;
    const ok = !s.aus && e < s.weit && v.z < 1 && x > b / 2 + 4 && x < W - b / 2 - 4 && y > 40 && y < H - 130 && (s !== zugSchild || zugN[1].visible && s.v.x < FX1 && s.v.z < FZ1) && !belegt.some(([a, c, d]) => Math.abs(a - x) < (d + b) / 2 + 4 && Math.abs(c - y) < 32);
    s.b.style.visibility = ok ? 'visible' : 'hidden'; if (ok) { belegt.push([x, y, b]); s.b.style.transform = `translate(${x - b / 2}px,${y - 36}px)`; } }
  requestAnimationFrame(bild);
}
window.fertig = true; $('lade').remove(); requestAnimationFrame(bild);
