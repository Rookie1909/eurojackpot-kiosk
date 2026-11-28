// Weihnachtsdeko: 3D-Tannenbaum, Airbus A320 und Schneefall.
// Alles liegt auf Ebene 0 (Ziehungsbereich), die Tippliste wird darüber gezeichnet.
import * as THREE from 'three';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...extra });

function mesh(parent, geometry, material, [x = 0, y = 0, z = 0] = []) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// Flache Form (Punkte in der Ebene) mit etwas Dicke
function plate(points, depth) {
  const shape = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

// ---------------------------------------------------------------------------
// Tannenbaum (Höhe 2 Einheiten, Mitte im Ursprung)
// ---------------------------------------------------------------------------
function buildTree() {
  const tree = new THREE.Group();
  mesh(tree, new THREE.CylinderGeometry(0.11, 0.13, 0.3, 16), std(0x6b4226), [0, -0.85, 0]);

  const needles = std(0x1f8a4c, { roughness: 0.8, flatShading: true });
  const snow = std(0xf4f8ff, { roughness: 0.9 });
  const tiers = [ // [Radius, Höhe, Unterkante]
    [0.74, 0.78, -0.74],
    [0.58, 0.68, -0.30],
    [0.41, 0.60, 0.13],
  ];
  for (const [r, h, base] of tiers) {
    mesh(tree, new THREE.ConeGeometry(r, h, 22), needles, [0, base + h / 2, 0]);
    const rim = mesh(tree, new THREE.TorusGeometry(r * 0.93, 0.022, 8, 44), snow, [0, base + 0.04, 0]);
    rim.rotation.x = Math.PI / 2;
  }

  // Kugeln und Lichter sitzen auf der Kegeloberfläche
  const baubleGeo = new THREE.SphereGeometry(0.065, 20, 14);
  const bulbGeo = new THREE.SphereGeometry(0.032, 10, 8);
  const baubles = [0xe23b3b, 0xffc94a, 0x4d8dff].map((c) => std(c, { metalness: 0.6, roughness: 0.2 }));
  const bulbs = [0xfff1b0, 0xff8a5c, 0x9fd8ff].map((c) => new THREE.MeshStandardMaterial({
    color: c, emissive: c, emissiveIntensity: 1, toneMapped: false,
  }));
  tiers.forEach(([r, h, base], tier) => {
    const count = 9 - tier * 2;
    for (let i = 0; i < count; i++) {
      for (const [geo, material, at, turn, out] of [
        [baubleGeo, baubles[(i + tier) % 3], 0.2, 0, 0.02],
        [bulbGeo, bulbs[(i + tier) % 3], 0.44, 0.5, 0.01],
      ]) {
        const a = ((i + turn) / count) * Math.PI * 2 + tier * 0.7;
        const radius = r * (1 - at) + out;
        mesh(tree, geo, material, [Math.cos(a) * radius, base + h * at, Math.sin(a) * radius]);
      }
    }
  });

  const star = plate(Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.085 : 0.2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }), 0.06);
  const starMesh = mesh(tree, star, new THREE.MeshStandardMaterial({
    color: 0xffd35c, emissive: 0xffb300, emissiveIntensity: 0.8, metalness: 0.4, roughness: 0.3,
  }), [0, 0.86, 0]);

  // Geschenke
  const gift = (size, color, ribbon, x, z, turn) => {
    const box = new THREE.Group();
    box.position.set(x, -1 + size / 2, z);
    box.rotation.y = turn;
    mesh(box, new THREE.BoxGeometry(size, size, size), std(color));
    mesh(box, new THREE.BoxGeometry(size * 1.04, size * 1.04, size * 0.18), std(ribbon));
    mesh(box, new THREE.BoxGeometry(size * 0.18, size * 1.04, size * 1.04), std(ribbon));
    tree.add(box);
  };
  gift(0.28, 0xc92f3b, 0xffd35c, -0.48, 0.55, 0.4);
  gift(0.22, 0x2f6fd6, 0xffffff, 0.46, 0.6, -0.5);

  return { object: tree, star: starMesh, bulbs };
}

// ---------------------------------------------------------------------------
// Airbus A320 (vereinfacht, Nase zeigt nach +X, Länge etwa 3 Einheiten)
// ---------------------------------------------------------------------------
function buildAirliner() {
  const plane = new THREE.Group();
  const white = std(0xf2f5fb, { metalness: 0.25, roughness: 0.35 });
  const grey = std(0xb9c2d4, { metalness: 0.45, roughness: 0.35 });
  const blue = std(0x1d4fa8, { metalness: 0.3, roughness: 0.35 });
  const dark = std(0x131a30, { roughness: 0.2, metalness: 0.5 });
  const red = std(0xd5333f);
  const R = 0.17;

  // Rumpf als Rotationskörper: runde Nase, zum Heck hin spitz zulaufend
  const profile = [
    [0.001, -1.55], [0.045, -1.45], [0.1, -1.15], [R, -0.65], [R, 1.1],
    [R * 0.95, 1.24], [R * 0.8, 1.36], [R * 0.52, 1.45], [0.001, 1.51],
  ].map(([r, x]) => new THREE.Vector2(r, x));
  const body = mesh(plane, new THREE.LatheGeometry(profile, 36), white);
  body.rotation.z = -Math.PI / 2;

  // Fensterreihen und Cockpit
  const windowGeo = new THREE.SphereGeometry(0.019, 8, 6);
  for (let x = -0.75; x <= 1.05; x += 0.09) {
    for (const side of [-1, 1]) mesh(plane, windowGeo, dark, [x, 0.035, side * (R - 0.006)]);
  }
  for (const side of [-1, 1]) {
    const glass = mesh(plane, new THREE.BoxGeometry(0.11, 0.045, 0.075), dark, [1.31, 0.095, side * 0.062]);
    glass.rotation.set(side * 0.35, side * 0.4, -0.38);
  }

  for (const side of [-1, 1]) {
    // Tragfläche (gepfeilt, leichte V-Stellung) mit Sharklet
    const wing = new THREE.Group();
    wing.position.set(0, -0.07, 0);
    wing.rotation.x = -side * 0.09;
    const wingGeo = plate([[0.42, 0], [-0.38, side * 1.45], [-0.58, side * 1.45], [-0.24, side * 0.5], [-0.28, 0]], 0.035);
    wingGeo.rotateX(Math.PI / 2);
    mesh(wing, wingGeo, grey);
    const tip = plate([[-0.38, 0], [-0.58, 0.27], [-0.66, 0.27], [-0.58, 0]], 0.025);
    mesh(wing, tip, blue, [0, 0, side * 1.45]);
    mesh(wing, new THREE.SphereGeometry(0.025, 8, 6), side > 0 ? std(0x24d06a, { emissive: 0x24d06a }) : std(0xff3b3b, { emissive: 0xff3b3b }), [-0.45, 0, side * 1.47]);

    // Triebwerk
    const engine = new THREE.Group();
    engine.position.set(0.17, -0.17, side * 0.52);
    const nacelle = mesh(engine, new THREE.CylinderGeometry(0.12, 0.095, 0.42, 24), white);
    nacelle.rotation.z = -Math.PI / 2;
    const intake = mesh(engine, new THREE.CircleGeometry(0.095, 24), dark, [0.212, 0, 0]);
    intake.rotation.y = Math.PI / 2;
    const lip = mesh(engine, new THREE.TorusGeometry(0.108, 0.016, 8, 28), grey, [0.212, 0, 0]);
    lip.rotation.y = Math.PI / 2;
    mesh(engine, new THREE.SphereGeometry(0.032, 10, 8), grey, [0.22, 0, 0]);
    mesh(engine, new THREE.BoxGeometry(0.2, 0.09, 0.03), grey, [-0.05, 0.12, 0]);
    plane.add(engine);

    // Höhenleitwerk
    const stabGeo = plate([[-1.08, 0], [-1.46, side * 0.56], [-1.6, side * 0.56], [-1.4, 0]], 0.025);
    stabGeo.rotateX(Math.PI / 2);
    mesh(plane, stabGeo, grey, [0, 0.04, 0]);

    plane.add(wing);
  }

  // Seitenleitwerk
  mesh(plane, plate([[-0.82, 0.12], [-1.38, 0.68], [-1.6, 0.68], [-1.45, 0.07]], 0.04), blue);

  // Nikolausmütze auf der Leitwerksspitze
  const hat = new THREE.Group();
  hat.position.set(-1.49, 0.7, 0);
  hat.rotation.z = 0.3;
  mesh(hat, new THREE.ConeGeometry(0.1, 0.24, 18), red, [0, 0.13, 0]);
  const brim = mesh(hat, new THREE.TorusGeometry(0.095, 0.03, 8, 24), white, [0, 0.02, 0]);
  brim.rotation.x = Math.PI / 2;
  mesh(hat, new THREE.SphereGeometry(0.045, 12, 10), white, [0, 0.26, 0]);
  plane.add(hat);

  return plane;
}

// ---------------------------------------------------------------------------
// Schnee
// ---------------------------------------------------------------------------
function buildSnow(count) {
  const flake = document.createElement('canvas');
  flake.width = flake.height = 64;
  const g = flake.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(235,244,255,.75)');
  grad.addColorStop(1, 'rgba(220,235,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);

  const seeds = Array.from({ length: count }, () => ({
    x: Math.random() - 0.5, y: Math.random(), z: -5 + Math.random() * 3,
    speed: 0.02 + Math.random() * 0.04, drift: 0.15 + Math.random() * 0.35, phase: Math.random() * 6.28,
  }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    map: new THREE.CanvasTexture(flake), size: 0.28, transparent: true, opacity: 0.85,
    depthWrite: false, toneMapped: false,
  }));
  points.frustumCulled = false;
  return { points, geometry, seeds };
}

// ---------------------------------------------------------------------------
export function createFestive(scene, { motion = 1 } = {}) {
  const tree = buildTree();
  const treeHolder = new THREE.Group();
  treeHolder.add(tree.object);

  const plane = buildAirliner();
  const planeHolder = new THREE.Group();
  planeHolder.add(plane);

  const snow = buildSnow(150);
  const all = new THREE.Group();
  all.add(treeHolder, planeHolder, snow.points);
  all.visible = false;
  scene.add(all);

  let size = { width: 10, height: 18 };

  return {
    // Baum links, Flugzeug rechts neben den Eurozahlen
    layout({ width, height, rowY, ballD }) {
      size = { width, height };
      const s = ballD / 1.66;
      treeHolder.position.set(-3.35 * s, rowY - 0.04 * s, -1.5);
      treeHolder.scale.setScalar(0.98 * s);
      planeHolder.position.set(3.6 * s, rowY, -2);
      planeHolder.scale.setScalar(0.94 * s);
    },
    show(visible) { all.visible = visible; },
    update(t) {
      const time = t * motion;
      tree.object.rotation.set(0.1, time * 0.35, 0);
      tree.star.rotation.y = -time * 0.35; // Stern bleibt zur Kamera gedreht
      tree.bulbs.forEach((m, i) => { m.emissiveIntensity = 0.75 + Math.sin(time * 3 + i * 2.1) * 0.65 * motion; });

      // Leichtes Schweben und Rollen im Steigflug
      plane.rotation.set(0.55 + Math.sin(time * 0.8) * 0.1 * motion, -0.9, 0.2, 'XYZ');
      plane.position.set(Math.sin(time * 0.5) * 0.08, Math.sin(time * 1.1) * 0.08, 0);

      const pos = snow.geometry.attributes.position;
      snow.seeds.forEach((s, i) => {
        const fall = (s.y + time * s.speed) % 1;
        pos.setXYZ(i,
          s.x * size.width * 1.15 + Math.sin(time * 0.7 + s.phase) * s.drift,
          (0.5 - fall) * size.height * 1.15,
          s.z);
      });
      pos.needsUpdate = true;
    },
  };
}
