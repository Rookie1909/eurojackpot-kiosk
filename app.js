import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createFestive } from './festive.js';
import { isFestiveSeason, festiveOverride } from './season.js';

window.__kioskStarted = true;

// ---------------------------------------------------------------------------
// Konfiguration
// ---------------------------------------------------------------------------
// ?demo zeigt die Beispieldaten, ohne die echte data.json anzufassen.
const DATA_URL = new URLSearchParams(location.search).has('demo') ? 'data.example.json' : 'data.json';
const REFRESH_MS = 5 * 60 * 1000;
const WORLD_W = 10;            // sichtbare Breite in Welteinheiten (unabhängig vom Gerät)
const FOV = 28;
const SLIDE = WORLD_W * 1.08;  // Abstand zweier Wochen im Karussell
const ROW_H = 2.15;
const CARD_W = 9.5;
const CARD_H = 1.95;
const TIP_D = 1.08;            // Durchmesser der Tipp-Kugeln
const MAX_DOTS = 9;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOTION = REDUCED ? 0 : 1;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const PRIZE_CLASSES = {
  '5+2': 1, '5+1': 2, '5+0': 3, '4+2': 4, '4+1': 5, '3+2': 6,
  '4+0': 7, '2+2': 8, '3+1': 9, '3+0': 10, '1+2': 11, '2+1': 12,
};

const $ = (id) => document.getElementById(id);
const dom = {
  app: $('app'), canvas: $('scene'), header: $('header'), footer: $('footer'),
  badge: $('badge'), date: $('date'), status: $('status'), summary: $('summary'),
  listTitle: $('listTitle'), fadeTop: $('fadeTop'), fadeBottom: $('fadeBottom'),
  prev: $('prev'), next: $('next'), dots: $('dots'), message: $('message'), readout: $('readout'),
};

// ---------------------------------------------------------------------------
// Renderer, Kamera, Licht
// ---------------------------------------------------------------------------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
} catch (err) {
  dom.message.textContent = 'Dieses Gerät unterstützt leider kein WebGL.';
  throw err;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.autoClear = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 1, 300);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
pmrem.dispose();

const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
keyLight.position.set(-6, 10, 12);
const rimLight = new THREE.DirectionalLight(0x7f9cff, 0.9);
rimLight.position.set(8, -4, 4);
const ambient = new THREE.HemisphereLight(0xdfe6ff, 0x1a1c30, 0.5);
for (const light of [keyLight, rimLight, ambient]) {
  light.layers.enableAll(); // Ebene 0 = Ziehung, Ebene 1 = Tippliste
  scene.add(light);
}

const festive = createFestive(scene, { motion: MOTION });
const FESTIVE_FORCED = festiveOverride(location.search);
let festiveOn = false;

// ---------------------------------------------------------------------------
// Geteilte Geometrien, Texturen, Materialien
// ---------------------------------------------------------------------------
const sphereGeo = new THREE.SphereGeometry(0.5, 48, 32);

function canvasTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

const BALL_STYLES = {
  // [Kugel oben, Kugel Mitte, Scheibe, Ziffer, Ring]
  'main-normal': ['#ffffff', '#e4e7f0', '#ffffff', '#101633', '#2b3a7a'],
  'euro-normal': ['#f4c95c', '#d99d1f', '#fff6da', '#3a2500', '#9a6a00'],
  'main-hit':    ['#ffd86b', '#f2a800', '#fff8de', '#2a1a00', '#ffffff'],
  'euro-hit':    ['#ffd86b', '#f2a800', '#fff8de', '#2a1a00', '#ffffff'],
  'main-miss':   ['#464e72', '#343a58', null, '#b9c0dc', null],
  'euro-miss':   ['#6b5934', '#4d3f23', null, '#d9c79c', null],
};

// Prozedurale Kugeltextur (equirektangular, 2:1). Die Zahl sitzt vorne (u=0.25) und hinten (u=0.75).
function ballTexture(label, style) {
  const [top, middle, disc, ink, ring] = BALL_STYLES[style];
  return canvasTexture(512, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, middle);
    grad.addColorStop(0.4, top);
    grad.addColorStop(1, middle);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (const x of [w * 0.25, w * 0.75]) {
      if (disc) {
        g.beginPath();
        g.arc(x, h / 2, 62, 0, Math.PI * 2);
        g.fillStyle = disc;
        g.fill();
        g.lineWidth = 6;
        g.strokeStyle = ring;
        g.stroke();
      }
      g.fillStyle = ink;
      g.font = `800 ${disc ? 72 : 76}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, x, h / 2 + 4);
    }
  });
}

const materialCache = new Map();
const hitMaterials = new Set();

function ballMaterial(label, kind, state) {
  const key = `${kind}-${state}-${label}`;
  let material = materialCache.get(key);
  if (!material) {
    const map = ballTexture(label, `${kind}-${state}`);
    const hit = state === 'hit';
    material = new THREE.MeshPhysicalMaterial({
      map,
      roughness: hit ? 0.24 : state === 'miss' ? 0.5 : 0.22,
      metalness: hit ? 0.5 : 0,
      clearcoat: state === 'miss' ? 0.25 : 1,
      clearcoatRoughness: 0.12,
      emissive: hit ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
      emissiveMap: hit ? map : null,
    });
    if (hit) hitMaterials.add(material);
    materialCache.set(key, material);
  }
  return material;
}

const radialTexture = (stops) => canvasTexture(128, 128, (g) => {
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
});

const haloMaterial = new THREE.SpriteMaterial({
  map: radialTexture([[0, 'rgba(255,196,60,.9)'], [0.45, 'rgba(255,170,30,.5)'], [1, 'rgba(255,150,0,0)']]),
  blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false,
});
const sparkMaterial = new THREE.PointsMaterial({
  map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,226,140,.9)'], [1, 'rgba(255,180,0,0)']]),
  size: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false,
});

// ---------------------------------------------------------------------------
// Auswertung und Formatierung
// ---------------------------------------------------------------------------
function evaluate(tip, draw) {
  const main = tip.main.filter((n) => draw.main.includes(n));
  const euro = tip.euro.filter((n) => draw.euro.includes(n));
  const label = `${main.length}+${euro.length}`;
  const cls = PRIZE_CLASSES[label] ?? null;
  const quota = cls && draw.quotas ? draw.quotas.find((q) => q.class === cls) : null;
  return { main, euro, label, class: cls, amount: cls ? (quota?.amount > 0 ? quota.amount : null) : 0 };
}

const money = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const longDate = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 86400000);

function isoWeek(iso) {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

function weekRows(week) {
  return week.tickets.flatMap((ticket) => ticket.tips.map((tip) => ({
    name: ticket.name, tip, result: week.draw ? evaluate(tip, week.draw) : null,
  })));
}

function resultText(result) {
  if (!result) return 'offen';
  if (!result.class) return `${result.label} · kein Gewinn`;
  return `${result.label} · ${result.amount === null ? 'Quote folgt' : money.format(result.amount)}`;
}

// ---------------------------------------------------------------------------
// Layout (Pixel -> Welteinheiten)
// ---------------------------------------------------------------------------
let layout = null;

function computeLayout() {
  const w = dom.app.clientWidth;
  const h = dom.app.clientHeight;
  renderer.setSize(w, h, false);

  // Kamera so weit weg, dass immer genau WORLD_W in die Breite passt.
  camera.aspect = w / h;
  const worldH = WORLD_W / camera.aspect;
  camera.position.set(0, 0, worldH / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  camera.updateProjectionMatrix();

  const unit = WORLD_W / w; // Welteinheiten pro Pixel
  const headerPx = dom.header.offsetHeight;
  const footerPx = dom.footer.offsetHeight;
  // Auf niedrigen Displays werden die gezogenen Kugeln etwas kleiner.
  const ballD = 1.66 * THREE.MathUtils.clamp(worldH / 20, 0.78, 1);
  const stagePx = (ballD * 2.3 + 0.2) / unit;
  const titlePx = dom.listTitle.hidden ? 24 : dom.listTitle.offsetHeight;
  const listTop = headerPx + stagePx + titlePx;
  const listBottom = h - footerPx;
  const toY = (px) => (h / 2 - px) * unit;

  dom.listTitle.style.top = `${headerPx + stagePx}px`;
  dom.fadeTop.style.top = `${listTop}px`;
  dom.fadeBottom.style.top = `${listBottom - 14}px`;

  layout = {
    w, h, unit, ballD, listTop, listBottom,
    stageY: toY(headerPx + stagePx / 2),
    listTopY: toY(listTop),
    listH: Math.max(0, (listBottom - listTop) * unit),
  };
  // Deko auf Höhe der Eurozahlen (untere Kugelreihe)
  festive.layout({ width: WORLD_W, height: worldH, rowY: layout.stageY - ballD * 0.57, ballD });
}

// ---------------------------------------------------------------------------
// Eine Woche als 3D-Gruppe
// ---------------------------------------------------------------------------
class WeekView {
  constructor(week) {
    this.week = week;
    this.group = new THREE.Group();
    this.list = new THREE.Group();
    this.balls = [];
    this.sparks = [];
    this.disposables = [];
    this.revealedAt = -10;
    this.velocity = 0;
    this.scroll = 0;
    this.buildStage();
    this.buildList();
    this.group.add(this.list);
    this.applyScroll();
  }

  addBall(parent, { label, kind, state, x, y, d, layer, order, spin = false }) {
    const mesh = new THREE.Mesh(sphereGeo, ballMaterial(label, kind, state));
    mesh.position.set(x, y, 0);
    mesh.scale.setScalar(d);
    mesh.layers.set(layer);
    parent.add(mesh);
    let halo = null;
    if (state === 'hit') {
      halo = new THREE.Sprite(haloMaterial);
      halo.position.set(x, y, -0.05);
      halo.layers.set(layer);
      halo.renderOrder = 2;
      parent.add(halo);
    }
    this.balls.push({ mesh, halo, y, d, order, spin, hit: state === 'hit', phase: Math.random() * Math.PI * 2 });
  }

  buildStage() {
    const { draw } = this.week;
    const d = layout.ballD;
    const step = d * 1.12;
    const rowOffset = d * 0.57;
    const place = (kind, count, rowY, i) => this.addBall(this.group, {
      label: draw ? String(draw[kind][i]) : '?',
      kind, state: 'normal',
      x: (i - (count - 1) / 2) * step,
      y: layout.stageY + rowY,
      d, layer: 0, order: kind === 'main' ? i : 5 + i, spin: !draw,
    });
    for (let i = 0; i < 5; i++) place('main', 5, rowOffset, i);
    for (let i = 0; i < 2; i++) place('euro', 2, -rowOffset, i);
  }

  buildList() {
    const rows = weekRows(this.week);
    this.contentH = rows.length * ROW_H + 0.15;
    rows.forEach((row, index) => {
      const centerY = -(index * ROW_H + ROW_H / 2);
      this.addCard(row, centerY);
      const numbers = [...row.tip.main.map((n) => ['main', n]), ...row.tip.euro.map((n) => ['euro', n])];
      numbers.forEach(([kind, n], i) => {
        const state = !row.result ? 'normal' : row.result[kind].includes(n) ? 'hit' : 'miss';
        this.addBall(this.list, {
          label: String(n), kind, state,
          x: -3.86 + i * 1.22 + (i >= 5 ? 0.4 : 0),
          y: centerY - 0.27,
          d: TIP_D, layer: 1, order: i + index * 0.6,
        });
      });
      if (row.result?.class && !REDUCED) this.addSparks(centerY);
    });
  }

  addCard(row, centerY) {
    const win = Boolean(row.result?.class);
    const texture = canvasTexture(950, 195, (g, w, h) => {
      g.beginPath();
      if (g.roundRect) g.roundRect(2, 2, w - 4, h - 4, 30);
      else g.rect(2, 2, w - 4, h - 4);
      g.fillStyle = win ? 'rgba(255,190,50,0.16)' : 'rgba(255,255,255,0.055)';
      g.fill();
      g.lineWidth = win ? 4 : 2;
      g.strokeStyle = win ? 'rgba(255,201,74,0.9)' : 'rgba(255,255,255,0.12)';
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(657, 84, 3, 80); // Trenner Haupt-/Eurozahlen

      g.textBaseline = 'middle';
      g.textAlign = 'right';
      g.font = `700 36px ${FONT}`;
      g.fillStyle = win ? '#ffd56b' : '#98a1c4';
      const badge = resultText(row.result);
      g.fillText(badge, w - 28, 38);
      const room = w - 28 - g.measureText(badge).width - 60;

      g.textAlign = 'left';
      g.font = `600 36px ${FONT}`;
      g.fillStyle = '#eef1fb';
      g.fillText(`${row.name} · Tipp ${row.tip.nr}`, 28, 38, room);
    });
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
    const geometry = new THREE.PlaneGeometry(CARD_W, CARD_H);
    const card = new THREE.Mesh(geometry, material);
    card.position.set(0, centerY, 0);
    card.layers.set(1);
    card.renderOrder = 1;
    this.list.add(card);
    this.disposables.push(texture, material, geometry);
  }

  addSparks(centerY) {
    const count = 22;
    const seeds = Array.from({ length: count }, () => ({
      x: (Math.random() - 0.5) * CARD_W, phase: Math.random(), speed: 0.18 + Math.random() * 0.3,
    }));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const points = new THREE.Points(geometry, sparkMaterial);
    points.layers.set(1);
    points.renderOrder = 3;
    points.frustumCulled = false;
    this.list.add(points);
    this.sparks.push({ geometry, seeds, centerY });
    this.disposables.push(geometry);
  }

  get maxScroll() { return Math.max(0, this.contentH - layout.listH); }

  applyScroll() { this.list.position.y = layout.listTopY + this.scroll; }

  update(t, dt, dragging) {
    // Trägheit und Zurückfedern an den Enden
    if (!dragging) {
      this.scroll += this.velocity * dt;
      this.velocity *= Math.exp(-dt * 4.5);
      const clamped = THREE.MathUtils.clamp(this.scroll, 0, this.maxScroll);
      if (clamped !== this.scroll) {
        this.scroll += (clamped - this.scroll) * (1 - Math.exp(-dt * 14));
        this.velocity *= Math.exp(-dt * 14);
      }
    }
    this.applyScroll();

    for (const ball of this.balls) {
      // Einroll-Animation, sobald die Woche aktiv wird
      const p = REDUCED ? 1 : THREE.MathUtils.clamp((t - this.revealedAt - ball.order * 0.055) / 0.75, 0, 1);
      const ease = 1 - (1 - p) ** 3;
      const sway = Math.sin(t * 0.7 + ball.phase) * 0.28 * MOTION;
      // Offene Ziehung: weiter ausschwingen, das "?" bleibt dabei sichtbar
      const swing = ball.spin ? Math.sin(t * 1.1 + ball.phase) * 0.75 * MOTION : sway;
      ball.mesh.rotation.y = swing + (1 - ease) * Math.PI * 2;
      ball.mesh.rotation.x = Math.sin(t * 0.9 + ball.phase) * 0.12 * MOTION;
      const y = ball.y + Math.sin(t * 1.35 + ball.phase) * 0.05 * MOTION;
      const pulse = ball.hit ? 1.06 + Math.sin(t * 3.6) * 0.05 * MOTION : 1;
      ball.mesh.position.y = y;
      ball.mesh.scale.setScalar(ball.d * pulse * (0.55 + 0.45 * ease));
      if (ball.halo) {
        ball.halo.position.y = y;
        ball.halo.scale.setScalar(ball.d * (1.75 + Math.sin(t * 3.6) * 0.18 * MOTION) * ease);
      }
    }

    for (const { geometry, seeds, centerY } of this.sparks) {
      const pos = geometry.attributes.position;
      seeds.forEach((s, i) => {
        const life = (t * s.speed + s.phase) % 1;
        pos.setXYZ(i, s.x + Math.sin(t * 2 + i) * 0.12, centerY - CARD_H / 2 + life * CARD_H, 0.6);
      });
      pos.needsUpdate = true;
    }
  }

  dispose() {
    for (const item of this.disposables) item.dispose();
    this.group.removeFromParent();
  }
}

// ---------------------------------------------------------------------------
// Zustand und Karussell
// ---------------------------------------------------------------------------
let weeks = [];
let updatedAt;
let current = 0;      // Zielwoche
let position = 0;     // angezeigte (gleitende) Position
let drag = null;
const views = new Map();

function ensureViews() {
  const wanted = new Set();
  for (const i of [current - 1, current, current + 1, Math.floor(position), Math.ceil(position)]) {
    if (i >= 0 && i < weeks.length) wanted.add(i);
  }
  for (const [i, view] of views) {
    if (!wanted.has(i)) { view.dispose(); views.delete(i); }
  }
  for (const i of wanted) {
    if (!views.has(i)) {
      const view = new WeekView(weeks[i]);
      views.set(i, view);
      scene.add(view.group);
    }
  }
}

function clearViews() {
  for (const view of views.values()) view.dispose();
  views.clear();
}

function goTo(index, { jump = false } = {}) {
  if (!weeks.length) return;
  const target = THREE.MathUtils.clamp(index, 0, weeks.length - 1);
  const changed = target !== current;
  current = target;
  if (jump) position = target;
  // Bei weiten Sprüngen nur das letzte Stück animieren.
  else if (Math.abs(target - position) > 1.5) position = target - Math.sign(target - position);
  ensureViews();
  if (changed || jump) {
    const view = views.get(current);
    view.revealedAt = clock.elapsedTime;
    view.scroll = 0;
    view.velocity = 0;
    updateHud();
  }
}

// Beim Start: die gerade gezogene Woche (bis 2 Tage danach), sonst die nächste kommende.
function defaultIndex() {
  const today = todayIso();
  const index = weeks.findIndex((w) => daysBetween(w.date, today) <= 2);
  return index === -1 ? weeks.length - 1 : index;
}

// ---------------------------------------------------------------------------
// HTML-Overlay
// ---------------------------------------------------------------------------
function updateHud() {
  const week = weeks[current];
  const rows = weekRows(week);
  const first = week.tickets[0];
  const samePhase = week.tickets.every((t) => t.week === first?.week && t.weeks === first?.weeks);

  dom.badge.textContent = first && samePhase ? `Woche ${first.week}/${first.weeks}` : `KW ${isoWeek(week.date)}`;
  dom.date.textContent = longDate.format(utc(week.date));

  const days = daysBetween(todayIso(), week.date);
  dom.status.className = `chip ${week.draw ? 'drawn' : 'pending'}`;
  dom.status.textContent = week.draw ? '✓ Gezogen'
    : days > 1 ? `Ziehung in ${days} Tagen`
    : days === 1 ? 'Ziehung morgen'
    : days === 0 ? 'Ziehung heute'
    : 'Zahlen folgen';

  const wins = rows.filter((r) => r.result?.class);
  const open = wins.some((r) => r.result.amount === null);
  const total = wins.reduce((sum, r) => sum + (r.result.amount ?? 0), 0);
  let summary = `${rows.length} ${rows.length === 1 ? 'Tipp' : 'Tipps'} im Spiel`;
  if (week.draw) {
    summary = !wins.length ? 'Kein Gewinn'
      : open ? `${wins.length}× Treffer · Quote folgt`
      : `Gewinn ${money.format(total)}`;
  }
  dom.summary.className = `chip ${wins.length ? 'win' : ''}`;
  dom.summary.textContent = summary;

  dom.prev.disabled = current === 0;
  dom.next.disabled = current === weeks.length - 1;
  renderDots();

  dom.readout.textContent = [
    `${longDate.format(utc(week.date))}. ${dom.status.textContent}. ${summary}.`,
    week.draw ? `Gezogen: ${week.draw.main.join(', ')} und Eurozahlen ${week.draw.euro.join(', ')}.` : '',
    ...rows.map((r) => `${r.name}, Tipp ${r.tip.nr}: ${r.tip.main.join(', ')} und ${r.tip.euro.join(', ')}. ${resultText(r.result)}.`),
  ].filter(Boolean).join('\n');
}

function renderDots() {
  const count = Math.min(MAX_DOTS, weeks.length);
  const start = THREE.MathUtils.clamp(current - Math.floor(count / 2), 0, weeks.length - count);
  dom.dots.replaceChildren(...Array.from({ length: count }, (_, k) => {
    const i = start + k;
    const week = weeks[i];
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', longDate.format(utc(week.date)));
    if (i === current) button.setAttribute('aria-current', 'true');
    button.className = [
      i === current && 'active',
      !week.draw && 'pending',
      weekRows(week).some((r) => r.result?.class) && 'win',
    ].filter(Boolean).join(' ');
    button.addEventListener('click', () => goTo(i));
    return button;
  }));
}

function showContent(visible, message = '') {
  dom.message.textContent = message;
  for (const el of [dom.header, dom.footer, dom.listTitle, dom.fadeTop, dom.fadeBottom]) {
    el.style.visibility = visible ? 'visible' : 'hidden';
  }
  for (const el of [dom.listTitle, dom.fadeTop, dom.fadeBottom]) el.hidden = false;
}

// ---------------------------------------------------------------------------
// Gesten: Pointer Events decken Touch, Stift und Maus gemeinsam ab
// ---------------------------------------------------------------------------
dom.app.addEventListener('pointerdown', (e) => {
  if (!weeks.length || !e.isPrimary || e.button !== 0 || e.target.closest('button')) return;
  const view = views.get(current);
  view.velocity = 0;
  drag = {
    id: e.pointerId, x: e.clientX, y: e.clientY, axis: null,
    startPosition: position, startScroll: view.scroll,
    samples: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }],
  };
  dom.app.setPointerCapture(e.pointerId);
});

dom.app.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!drag.axis) {
    if (Math.hypot(dx, dy) < 8) return;
    drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    dom.app.classList.add('dragging');
  }
  drag.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  while (drag.samples.length > 2 && e.timeStamp - drag.samples[0].t > 100) drag.samples.shift();

  if (drag.axis === 'x') {
    let next = drag.startPosition - dx / layout.w;
    // Gummiband am ersten und letzten Eintrag
    if (next < 0) next *= 0.3;
    const last = weeks.length - 1;
    if (next > last) next = last + (next - last) * 0.3;
    position = next;
  } else {
    const view = views.get(current);
    let next = drag.startScroll - dy * layout.unit;
    if (next < 0) next *= 0.35;
    if (next > view.maxScroll) next = view.maxScroll + (next - view.maxScroll) * 0.35;
    view.scroll = next;
  }
});

function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const { axis, x, samples } = drag;
  drag = null;
  dom.app.classList.remove('dragging');
  if (!axis) return;
  const from = samples[0];
  const ms = Math.max(16, e.timeStamp - from.t);
  if (axis === 'y') {
    views.get(current).velocity = -((e.clientY - from.y) / ms) * 1000 * layout.unit;
    return;
  }
  if (e.type === 'pointercancel') return;
  const dx = e.clientX - x;
  const speed = (e.clientX - from.x) / ms; // px pro ms
  const flick = Math.abs(speed) > 0.35 && Math.abs(dx) > 20;
  if (flick) goTo(current - Math.sign(speed));
  else if (Math.abs(dx) > layout.w * 0.22) goTo(current - Math.sign(dx));
}
dom.app.addEventListener('pointerup', endDrag);
dom.app.addEventListener('pointercancel', endDrag);

dom.app.addEventListener('wheel', (e) => {
  const view = views.get(current);
  if (view) view.scroll = THREE.MathUtils.clamp(view.scroll + e.deltaY * layout.unit, 0, view.maxScroll);
}, { passive: true });

addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') goTo(current - 1);
  if (e.key === 'ArrowRight') goTo(current + 1);
});
dom.prev.addEventListener('click', () => goTo(current - 1));
dom.next.addEventListener('click', () => goTo(current + 1));

// ---------------------------------------------------------------------------
// Daten laden
// ---------------------------------------------------------------------------
async function loadData() {
  try {
    const response = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.weeks)) throw new Error('Feld "weeks" fehlt');

    if (weeks.length && data.updatedAt === updatedAt) {
      updateHud(); // "Ziehung in x Tagen" aktuell halten
      return;
    }
    const keepDate = weeks[current]?.date;
    updatedAt = data.updatedAt;
    clearViews();
    weeks = data.weeks.filter((w) => w.tickets?.length).sort((a, b) => a.date.localeCompare(b.date));
    if (!weeks.length) {
      showContent(false, 'Noch keine Tipps erfasst. Bitte zuerst das n8n-Formular ausfüllen.');
      return;
    }
    showContent(true);
    computeLayout();
    const kept = weeks.findIndex((w) => w.date === keepDate);
    goTo(kept === -1 ? defaultIndex() : kept, { jump: true });
  } catch (err) {
    console.error('data.json konnte nicht geladen werden:', err);
    // Bereits angezeigte Daten bleiben stehen.
    if (!weeks.length) showContent(false, 'Zahlen konnten nicht geladen werden. Neuer Versuch folgt automatisch.');
  }
}

// Weihnachtszeit an oder aus (Seite läuft als Kiosk tagelang, daher regelmäßig prüfen).
// Ändert die Kopfzeilenhöhe, deshalb danach neu layouten.
function applySeason() {
  const on = FESTIVE_FORCED ?? isFestiveSeason(todayIso());
  if (on === festiveOn) return false;
  festiveOn = on;
  document.documentElement.classList.toggle('festive', on);
  return true;
}

function resize() {
  computeLayout();
  if (weeks.length) {
    clearViews();
    ensureViews();
  }
}

// ---------------------------------------------------------------------------
// Render-Schleife
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (weeks.length) {
    if (!drag || drag.axis !== 'x') {
      position += (current - position) * (1 - Math.exp(-dt * (REDUCED ? 40 : 11)));
      if (Math.abs(current - position) < 0.001) position = current;
    }
    ensureViews();

    const glow = 0.5 + 0.5 * Math.sin(t * 3.6) * MOTION;
    for (const material of hitMaterials) material.emissiveIntensity = 0.16 + glow * 0.24;
    haloMaterial.opacity = 0.65 + glow * 0.35;

    for (const [i, view] of views) {
      const offset = i - position;
      view.group.visible = Math.abs(offset) < 0.995;
      // 3D-Karussell: Nachbarwochen drehen sich nach hinten weg
      view.group.position.set(offset * SLIDE, 0, -Math.abs(offset) * 4);
      view.group.rotation.y = -offset * 0.55 * MOTION;
      view.update(t, dt, Boolean(drag) && i === current);
    }
  }

  festive.show(festiveOn && weeks.length > 0);
  festive.update(t);

  renderer.setScissorTest(false);
  renderer.clear();
  if (!weeks.length) return;

  camera.layers.set(0);
  renderer.render(scene, camera);

  // Tippliste nur im unteren Bereich zeichnen (Scrollen ohne Überlappung)
  renderer.setScissorTest(true);
  renderer.setScissor(0, layout.h - layout.listBottom, layout.w, Math.max(0, layout.listBottom - layout.listTop));
  renderer.clearDepth();
  camera.layers.set(1);
  renderer.render(scene, camera);

  const view = views.get(current);
  if (view) {
    dom.fadeTop.classList.toggle('on', view.scroll > 0.1);
    dom.fadeBottom.classList.toggle('on', view.scroll < view.maxScroll - 0.1);
  }
}

showContent(false, 'Lade Zahlen …');
applySeason();
computeLayout();
new ResizeObserver(() => {
  if (dom.app.clientWidth !== layout.w || dom.app.clientHeight !== layout.h) resize();
}).observe(dom.app);
renderer.setAnimationLoop(frame);
loadData();
setInterval(() => { if (!document.hidden && !drag) loadData(); }, REFRESH_MS);
setInterval(() => { if (applySeason()) resize(); }, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadData(); });
