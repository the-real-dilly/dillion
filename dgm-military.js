// Dilly Gone Mad add-on: military vehicles (all names fictional).
//   BRINEBREAKER  - Gherkin MBT-1 main battle tank            (spawns at Fort Brinewater motor pool)
//   DW-1 DILLWING - twin-engine stealth air-superiority jet  (spawns at Gherkin Field hangar 2)
//   HOG-7 BRINEHOG  - straight-wing close-air-support jet      (spawns on the Fort Brinewater airstrip)
// Hooks into the expansion through window.DGM_CORE (bridge defined in dilly-gone-mad.html) and
// registers into DGM_EXP.vehs so E-to-enter, the Vehicles menu, exitVehicle, MP sync and the trailer see them.
import * as THREE from "three";

const C = window.DGM_CORE || await new Promise((res) => window.addEventListener("dgm-core-ready", () => res(window.DGM_CORE), { once: true }));
const LOC = await import("./dgm-locations.js" + new URL(import.meta.url).search);
const locs = LOC.buildLocations(C);
const { scene, camera, EXP, keys, D, traffic, cops, peds, PROPS, camState } = C;

// ---------------------------------------------------------------- utils
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const wrapA = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v1 = V3(), _v2 = V3(), _v3 = V3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _e = new THREE.Euler();
const AXX = V3(1, 0, 0), AXY = V3(0, 1, 0), AXZ = V3(0, 0, 1);
const gY = (x, z) => Math.max(C.groundH(x, z), -0.9);
const isMil = (v) => !!(v && v.mil);

// ---------------------------------------------------------------- geometry helpers
// Loft a closed polygon ring list (each ring = array of [x,y,z]); faceted (flat normals), outward-facing.
function polyLoft(rings, capA = true, capB = true) {
  const pos = [], uv = [], cen = rings.map((r) => r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length, a[2] + p[2] / r.length], [0, 0, 0]));
  const tri = (a, b, c, ra, rb, rc) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ox = (a[0] + b[0] + c[0] - ra[0] - rb[0] - rc[0]) / 3, oy = (a[1] + b[1] + c[1] - ra[1] - rb[1] - rc[1]) / 3, oz = (a[2] + b[2] + c[2] - ra[2] - rb[2] - rc[2]) / 3;
    const L = nx * ox + ny * oy + nz * oz < 0 ? [a, c, b] : [a, b, c];
    for (const p of L) { pos.push(p[0], p[1], p[2]); uv.push((p[2] + p[0] * 0.6) * 0.22, (p[1] + p[0] * 0.4) * 0.22); }
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i], B = rings[i + 1], n = A.length;
    for (let j = 0; j < n; j++) { const j2 = (j + 1) % n; tri(A[j], A[j2], B[j2], cen[i], cen[i], cen[i + 1]); tri(A[j], B[j2], B[j], cen[i], cen[i + 1], cen[i + 1]); }
  }
  const cap = (k, adj) => { const R = rings[k], c = cen[k], o = cen[adj]; for (let j = 0; j < R.length; j++) { const a = R[j], b = R[(j + 1) % R.length]; const far = [c[0] * 2 - o[0], c[1] * 2 - o[1], c[2] * 2 - o[2]]; tri(c, a, b, o, o, o); void far; } };
  if (capA) cap(0, 1); if (capB) cap(rings.length - 1, rings.length - 2);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
const ringZ = (z, pts) => pts.map(([x, y]) => [x, y, z]);
// symmetric 6-point section: top-left, top-right, right-upper, right-lower, left-lower, left-upper
const hex6 = (z, hw, yTop, yMid, hwL, yBot, hwT = hw) => ringZ(z, [[-hwT, yTop], [hwT, yTop], [hw, yMid], [hwL, yBot], [-hwL, yBot], [-hw, yMid]]);
// chined stealth section (8 points)
const chine8 = (z, w, yt, yc, yb, cy = 0) => ringZ(z, [[0, yt + cy], [w * 0.5, yt * 0.82 + cy], [w, yc + cy], [w * 0.62, yb * 0.7 + cy], [0, yb + cy], [-w * 0.62, yb * 0.7 + cy], [-w, yc + cy], [-w * 0.5, yt * 0.82 + cy]]);
// round section
const round = (z, rx, ry, cy, n = 14, flatB = 1) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; const s = Math.sin(a); p.push([Math.cos(a) * rx, cy + (s < 0 ? s * flatB : s) * ry, z]); } return p; };
// faceted diamond-airfoil panel between a root and a tip chord (x = span station)
function wingPanel(root, tip) {
  const ring = (s) => { const zm = s.zLE + (s.zTE - s.zLE) * 0.42; return [[s.x, s.y, s.zLE], [s.x, s.y + s.t / 2, zm], [s.x, s.y, s.zTE], [s.x, s.y - s.t / 2, zm]]; };
  return polyLoft([ring(root), ring(tip)]);
}
const mesh = (g, m, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; o.receiveShadow = true; if (parent) parent.add(o); return o; };
const boxG = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cylZ = (r1, r2, len, seg = 16, open = false) => { const g = new THREE.CylinderGeometry(r2, r1, len, seg, 1, open); g.rotateX(Math.PI / 2); return g; }; // r1 at -z end, r2 at +z end
const cylX = (r, len, seg = 18) => { const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); return g; };

// ---------------------------------------------------------------- textures & materials
const cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
const mkTex = (c, rep = true, srgb = true) => { const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t; };
const camoTex = (() => { // "Brine Desert" camo: tan base, olive + brown blotches, faint grime
  const [c, x] = cv(512, 512); x.fillStyle = "#b39a6a"; x.fillRect(0, 0, 512, 512);
  const blob = (col, n, r0, r1) => { x.fillStyle = col; for (let i = 0; i < n; i++) { const cx = Math.random() * 512, cy = Math.random() * 512, r = r0 + Math.random() * (r1 - r0); for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) { x.beginPath(); for (let k = 0; k <= 14; k++) { const a = k / 14 * Math.PI * 2, rr = r * (0.6 + 0.4 * Math.sin(a * 3 + i) + 0.2 * Math.random()); x.lineTo(cx + ox + Math.cos(a) * rr * 1.6, cy + oy + Math.sin(a) * rr); } x.fill(); } } };
  blob("#8b7a4e", 22, 22, 46); blob("#6c5a3a", 16, 14, 30); blob("#c9b68a", 14, 10, 22);
  for (let i = 0; i < 26000; i++) { const v = Math.random() * 0.1 - 0.05; x.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
  return mkTex(c);
})();
const trackTex = (() => { const [c, x] = cv(64, 64); x.fillStyle = "#2a2a28"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#3d3c38"; x.fillRect(4, 2, 56, 26); x.fillRect(4, 34, 56, 26); x.fillStyle = "#151514"; x.fillRect(0, 28, 64, 6); x.fillRect(29, 0, 6, 64); x.fillStyle = "#57554e"; x.fillRect(8, 10, 18, 8); x.fillRect(38, 10, 18, 8); x.fillRect(8, 42, 18, 8); x.fillRect(38, 42, 18, 8); return mkTex(c); })();
const panelTex = (() => { const [c, x] = cv(512, 512); x.fillStyle = "#808080"; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 9000; i++) { const v = Math.random() * 0.05; x.fillStyle = `rgba(0,0,0,${v})`; x.fillRect(Math.random() * 512, Math.random() * 512, 3, 3); } x.strokeStyle = "rgba(40,40,40,.35)"; x.lineWidth = 1.4; for (let i = 0; i < 30; i++) { x.beginPath(); const x0 = Math.random() * 512, y0 = Math.random() * 512; x.moveTo(x0, y0); x.lineTo(x0 + (Math.random() < 0.5 ? 80 : 0), y0 + (Math.random() < 0.5 ? 0 : 80)); x.stroke(); } x.strokeStyle = "rgba(30,30,30,.4)"; for (let i = 0; i < 6; i++) { x.save(); x.translate(Math.random() * 512, Math.random() * 512); x.rotate(0.7); x.strokeRect(0, 0, 60, 34); x.restore(); } const t = mkTex(c); return t; })();
const decalTex = (txt, col = "#1b3a17", sub) => { const [c, x] = cv(256, 128); x.clearRect(0, 0, 256, 128); x.fillStyle = "#3f8f2f"; x.save(); x.translate(46, 64); x.rotate(-0.6); x.beginPath(); x.ellipse(0, 0, 16, 38, 0, 0, 7); x.fill(); x.fillStyle = "#2d6e22"; for (let i = -2; i <= 2; i++) { x.beginPath(); x.arc(i % 2 ? 5 : -5, i * 12, 3, 0, 7); x.fill(); } x.restore(); x.fillStyle = col; x.font = "bold 44px 'Barlow Condensed', Impact, sans-serif"; x.textBaseline = "middle"; x.fillText(txt, 90, sub ? 48 : 64); if (sub) { x.font = "bold 26px 'Barlow Condensed', Impact, sans-serif"; x.fillText(sub, 92, 92); } return mkTex(c, false); };
const noiseTex = (() => { // streaky grayscale (alphaMap reads the green channel), fading at both ends of the cone
  const [c, x] = cv(128, 128); const id = x.createImageData(128, 128);
  const col = Array.from({ length: 128 }, () => 0.35 + Math.random() * 0.65);
  for (let j = 0; j < 128; j++) { const v = j / 127, fade = Math.min(1, v / 0.25) * Math.min(1, (1 - v) / 0.45); for (let i = 0; i < 128; i++) { const n = col[i] * (0.75 + Math.random() * 0.25) * fade * 255; const k = (j * 128 + i) * 4; id.data[k] = id.data[k + 1] = id.data[k + 2] = n; id.data[k + 3] = 255; } }
  x.putImageData(id, 0, 0); return mkTex(c, true, false);
})();
const MAT = {
  camo: new THREE.MeshStandardMaterial({ map: camoTex, roughness: 0.78, metalness: 0.22, envMapIntensity: 0.9 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2b2c29, roughness: 0.6, metalness: 0.55 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x55574f, roughness: 0.42, metalness: 0.8, envMapIntensity: 1.2 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.92, metalness: 0 }),
  olive: new THREE.MeshStandardMaterial({ color: 0x5b5a3c, roughness: 0.85, metalness: 0.05 }),
  glassDk: new THREE.MeshPhysicalMaterial({ color: 0x0b1620, roughness: 0.05, metalness: 0.6, envMapIntensity: 2 }),
  stealth: new THREE.MeshPhysicalMaterial({ color: 0x7c828a, map: panelTex, roughness: 0.52, metalness: 0.38, clearcoat: 0.18, clearcoatRoughness: 0.4, envMapIntensity: 1.2 }),
  stealthDk: new THREE.MeshPhysicalMaterial({ color: 0x5c626a, map: panelTex, roughness: 0.6, metalness: 0.35, envMapIntensity: 1.0 }),
  nozzle: new THREE.MeshStandardMaterial({ color: 0x4a4440, roughness: 0.35, metalness: 0.9, envMapIntensity: 1.2 }),
  hot: new THREE.MeshStandardMaterial({ color: 0x1a0d06, emissive: 0xff6a1a, emissiveIntensity: 0, roughness: 0.6 }),
  canopyGold: new THREE.MeshPhysicalMaterial({ color: 0xd8a640, roughness: 0.05, metalness: 0.92, transparent: true, opacity: 0.78, envMapIntensity: 2.4, clearcoat: 1 }),
  canopyClr: new THREE.MeshPhysicalMaterial({ color: 0x8fb4c8, roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.38, envMapIntensity: 2.2, clearcoat: 1 }),
  hog: new THREE.MeshPhysicalMaterial({ color: 0x79837c, map: panelTex, roughness: 0.62, metalness: 0.28, clearcoat: 0.1, envMapIntensity: 1.0 }),
  hogDk: new THREE.MeshPhysicalMaterial({ color: 0x5d6660, map: panelTex, roughness: 0.66, metalness: 0.28, envMapIntensity: 0.9 }),
  pickle: new THREE.MeshStandardMaterial({ color: 0x4e9a2c, roughness: 0.55, metalness: 0.1 }),
  white: new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.5, metalness: 0.15 }),
  helmet: new THREE.MeshPhysicalMaterial({ color: 0x3f7f2a, roughness: 0.3, metalness: 0.1, clearcoat: 1 }),
  gear: new THREE.MeshStandardMaterial({ color: 0xd6d8da, roughness: 0.4, metalness: 0.6 }),
  rusOlive: new THREE.MeshStandardMaterial({ color: 0x455234, roughness: 0.86, metalness: 0.16 }),
  rusRust: new THREE.MeshStandardMaterial({ color: 0x6e4222, roughness: 0.94, metalness: 0.1 }),
  rusStar: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55, metalness: 0.1 }),
  rusSilver: new THREE.MeshStandardMaterial({ color: 0xa6aeb6, map: panelTex, roughness: 0.44, metalness: 0.38, envMapIntensity: 1.25 }),
  rusCone: new THREE.MeshStandardMaterial({ color: 0x2c6e3b, roughness: 0.45, metalness: 0.2 }),
  gunship: new THREE.MeshPhysicalMaterial({ color: 0x6a737d, map: panelTex, roughness: 0.58, metalness: 0.22, clearcoat: 0.1, envMapIntensity: 1.05 }),
  gunshipDk: new THREE.MeshStandardMaterial({ color: 0x3e454d, roughness: 0.68, metalness: 0.28 }),
  propBlur: new THREE.MeshBasicMaterial({ color: 0x1a1e22, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }),
  blackbird: new THREE.MeshPhysicalMaterial({ color: 0x262b33, map: panelTex, roughness: 0.42, metalness: 0.48, clearcoat: 0.3, clearcoatRoughness: 0.25, envMapIntensity: 1.45 }),
  blackbirdDk: new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.55, metalness: 0.55 }),
  darkstar: new THREE.MeshPhysicalMaterial({ color: 0x8b929c, map: panelTex, roughness: 0.34, metalness: 0.55, clearcoat: 0.42, clearcoatRoughness: 0.18, envMapIntensity: 1.65 }),
  tomcat: new THREE.MeshPhysicalMaterial({ color: 0x9aa4ae, map: panelTex, roughness: 0.44, metalness: 0.32, clearcoat: 0.24, clearcoatRoughness: 0.32, envMapIntensity: 1.35 }),
  tomcatDk: new THREE.MeshPhysicalMaterial({ color: 0x1b2028, map: panelTex, roughness: 0.42, metalness: 0.4, clearcoat: 0.3, envMapIntensity: 1.25 }),
  tomcatGold: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38, metalness: 0.25 }),
  chute: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.85, side: THREE.DoubleSide }),
  add: (col, op = 1) => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
};
const redStarTex = (() => {
  const [c, x] = cv(128, 128); x.clearRect(0, 0, 128, 128);
  const star = (r, col) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.4 : r; x.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr); } x.closePath(); x.fill(); };
  star(56, "#f8fafc"); star(49, "#dc2626");
  return mkTex(c, false);
})();
camoTex.repeat.set(0.9, 0.9); panelTex.repeat.set(0.25, 0.25);

// pad ring like the expansion's (base update spins userData.ring and hides it while boarded)
function padRing(color, r) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.3, r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.1; g.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.45, 6, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })); beam.position.y = 3; g.add(beam);
  g.userData.ring = ring; g.userData.beam = beam; return g;
}

// =====================================================================
// TANK MODEL: Gherkin MBT-1 "Brinebreaker"
// =====================================================================
function buildTank() {
  const root = new THREE.Group(), U = {}; root.userData = U;
  const run = new THREE.Group(); root.add(run); // running gear (wheels + tracks) stays on the ground
  const hull = new THREE.Group(); root.add(hull); U.hull = hull;
  // upper hull with glacis and sponsons
  mesh(polyLoft([hex6(-3.95, 1.8, 1.68, 1.16, 1.1, 0.66, 1.7), hex6(-3.6, 1.86, 1.8, 1.18, 1.15, 0.55, 1.8), hex6(2.35, 1.86, 1.8, 1.18, 1.15, 0.55, 1.8), hex6(3.95, 1.8, 1.26, 1.04, 1.1, 0.62, 1.72)]), MAT.camo, hull);
  // lower front plate
  mesh(polyLoft([hex6(3.2, 1.12, 0.66, 0.5, 1.0, 0.36), hex6(3.9, 1.08, 0.66, 0.6, 1.0, 0.56)]), MAT.camo, hull);
  // side skirts (segmented, the front pair thicker) over the tracks
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const z0 = 3.75 - i * 1.06, th = i < 2 ? 0.16 : 0.08;
      mesh(boxG(th, 0.72, 1.02), MAT.camo, hull, s * 1.9, 0.92, z0 - 0.5, 0, 0, -s * 0.05);
    }
    mesh(boxG(0.66, 0.06, 0.6), MAT.camo, hull, s * 1.5, 1.32, 3.9, 0.25); // front fender
    // headlight clusters with guards
    const hl = mesh(boxG(0.28, 0.2, 0.14), MAT.dark, hull, s * 1.45, 1.42, 3.92);
    mesh(new THREE.CircleGeometry(0.07, 10), new THREE.MeshBasicMaterial({ color: 0xfff4d0, toneMapped: false }), hl, 0, 0, 0.075);
    mesh(boxG(0.36, 0.04, 0.3), MAT.steel, hull, s * 1.45, 1.56, 3.95);
    mesh(cylX(0.06, 0.32, 8), MAT.steel, hull, s * 0.7, 0.72, 4.0); // tow hooks
  }
  // driver hatch + periscopes, deck stowage, exhaust grille, tail lights
  mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.1, 18), MAT.camo, hull, 0, 1.82, 2.55);
  for (const x of [-0.25, 0, 0.25]) mesh(boxG(0.16, 0.1, 0.08), MAT.glassDk, hull, x, 1.86, 2.98, -0.4);
  mesh(boxG(2.6, 0.24, 0.12), MAT.dark, hull, 0, 1.38, -3.98);
  for (let i = 0; i < 9; i++) mesh(boxG(0.22, 0.06, 0.06), MAT.steel, hull, -1.0 + i * 0.25, 1.38, -4.05);
  for (const s of [-1, 1]) { mesh(boxG(0.18, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false }), hull, s * 1.55, 1.55, -3.98); mesh(boxG(0.4, 0.05, 1.6), MAT.olive, hull, s * 1.2, 1.84, -2.6); }
  mesh(boxG(0.08, 0.05, 1.4), new THREE.MeshStandardMaterial({ color: 0x6a4b2c, roughness: 0.9 }), hull, 0.55, 1.83, 1.2); // pickaxe handle
  mesh(boxG(0.22, 0.04, 0.3), MAT.steel, hull, 0.55, 1.84, 1.95);
  // tracks: belt loop per side + road wheels, idler, sprocket
  const wheelsZ = [-2.75, -1.84, -0.92, 0, 0.92, 1.84, 2.75], wr = 0.4;
  const loop = trackLoop([[-3.62, 0.88, 0.44], [3.56, 0.82, 0.38], ...wheelsZ.map((z) => [z, 0.47, wr + 0.07])]);
  U.wheels = []; U.trackMats = []; U.trackLen = loop.len;
  for (const s of [-1, 1]) {
    const mat = new THREE.MeshStandardMaterial({ map: trackTex.clone(), roughness: 0.75, metalness: 0.6, side: THREE.DoubleSide });
    mat.map.needsUpdate = true; mat.map.repeat.set(1, 1); U.trackMats.push(mat); // [0] = right (-x), [1] = left (+x)
    const belt = mesh(loop.geo, mat, run, s * 1.45, 0, 0);
    belt.castShadow = true;
    for (const z of wheelsZ) {
      const w = new THREE.Group(); w.position.set(s * 1.45, 0.47, z); run.add(w);
      mesh(cylX(wr, 0.26, 20), MAT.camo, w); mesh(cylX(wr - 0.06, 0.3, 16), MAT.rubber, w);
      mesh(cylX(0.14, 0.34, 10), MAT.dark, w);
      w.userData.base = 0.47; U.wheels.push(w);
    }
    for (const [z, y, r] of [[-3.62, 0.88, 0.44], [3.56, 0.82, 0.38]]) {
      const w = new THREE.Group(); w.position.set(s * 1.45, y, z); run.add(w); w.userData.base = y; w.userData.r = r;
      mesh(cylX(r, 0.42, 22), MAT.dark, w); for (let k = 0; k < 10; k++) mesh(boxG(0.44, 0.08, 0.08), MAT.steel, w, 0, Math.cos(k / 10 * Math.PI * 2) * r, Math.sin(k / 10 * Math.PI * 2) * r);
      U.wheels.push(w);
    }
    for (const z of [-1.4, 0.4, 2.2]) mesh(cylX(0.1, 0.2, 8), MAT.dark, run, s * 1.45, 1.22, z); // return rollers
  }
  // turret
  const tur = new THREE.Group(); tur.position.set(0, 1.8, -0.35); hull.add(tur); U.turret = tur;
  mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.14, 24), MAT.dark, tur, 0, 0.04, 0);
  mesh(polyLoft([hex6(-2.6, 1.42, 0.82, 0.55, 1.2, 0.14, 1.3), hex6(-1.5, 1.7, 0.9, 0.58, 1.5, 0.02, 1.55), hex6(0.2, 1.72, 0.9, 0.58, 1.6, 0.0, 1.58), hex6(1.3, 1.56, 0.86, 0.54, 1.46, 0.0, 1.4), hex6(2.05, 0.6, 0.62, 0.4, 0.52, 0.06, 0.5)]), MAT.camo, tur);
  for (const s of [-1, 1]) { // turret side decals + smoke launchers
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.65), new THREE.MeshStandardMaterial({ map: decalTex("D-22", "#1b2a14", "NATL GHERKIN"), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
    dm.position.set(s * 1.715, 0.46, -0.6); dm.rotation.y = s * Math.PI / 2; tur.add(dm);
    for (let k = 0; k < 6; k++) mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.32, 8), MAT.olive, tur, s * (1.45 + (k % 2) * 0.12), 0.72 + Math.floor(k / 2) * 0.0, 0.85 + Math.floor(k / 2) * 0.13, 0.9, 0, s * 0.5);
  }
  // commander's cupola + roof MG, loader hatch, gunner's sight "doghouse", independent viewer, antennas, bustle rack
  const cup = new THREE.Group(); cup.position.set(-0.68, 0.9, -0.35); tur.add(cup);
  mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.32, 16), MAT.camo, cup, 0, 0.16, 0);
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; mesh(boxG(0.12, 0.08, 0.06), MAT.glassDk, cup, Math.sin(a) * 0.44, 0.22, Math.cos(a) * 0.44, 0, a); }
  mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 16), MAT.camo, cup, 0, 0.35, -0.08, -0.2);
  mesh(boxG(0.16, 0.18, 0.5), MAT.dark, cup, 0, 0.48, 0.2); mesh(cylZ(0.025, 0.025, 1.0, 8), MAT.dark, cup, 0, 0.52, 0.85);
  mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.08, 16), MAT.camo, tur, 0.72, 0.94, -0.5);
  const sight = mesh(boxG(0.5, 0.42, 0.6), MAT.camo, tur, -0.55, 1.08, 1.0); mesh(boxG(0.36, 0.24, 0.04), MAT.glassDk, sight, 0, 0.02, 0.31);
  U.sightPos = V3(-0.55, 1.12, 1.35);
  mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.4, 12), MAT.camo, tur, 0.95, 1.1, 0.3); mesh(boxG(0.36, 0.26, 0.3), MAT.camo, tur, 0.95, 1.38, 0.32); mesh(boxG(0.26, 0.14, 0.03), MAT.glassDk, tur, 0.95, 1.4, 0.48);
  U.antennas = [];
  for (const s of [-1, 1]) { const a = new THREE.Group(); a.position.set(s * 1.05, 0.9, -2.15); tur.add(a); mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8), MAT.dark, a, 0, 0.06, 0); mesh(new THREE.CylinderGeometry(0.008, 0.015, 2.6, 4), MAT.dark, a, 0, 1.36, 0); U.antennas.push(a); }
  mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), MAT.dark, tur, 0.3, 1.14, 1.4);
  for (const s of [-1, 1]) mesh(boxG(0.05, 0.05, 1.4), MAT.steel, tur, s * 1.5, 0.95, -2.7);
  mesh(boxG(3.0, 0.05, 0.05), MAT.steel, tur, 0, 0.95, -3.4); mesh(boxG(3.0, 0.05, 0.05), MAT.steel, tur, 0, 0.55, -3.4);
  for (let k = 0; k < 5; k++) mesh(boxG(0.5, 0.36, 0.55), k % 2 ? MAT.olive : new THREE.MeshStandardMaterial({ color: 0x8a7d5a, roughness: 0.95 }), tur, -1.15 + k * 0.58, 0.72, -2.95, 0, rnd(-0.1, 0.1));
  // gun: mantlet + long smoothbore with thermal sleeve, bore evacuator, muzzle reference; coax beside
  const gun = new THREE.Group(); gun.position.set(0, 0.46, 1.95); tur.add(gun); U.gun = gun;
  mesh(boxG(0.82, 0.56, 0.62), MAT.camo, gun, 0, 0, 0.05);
  const barrel = new THREE.Group(); gun.add(barrel); U.barrel = barrel;
  mesh(cylZ(0.13, 0.11, 0.8, 18), MAT.camo, barrel, 0, 0, 0.7);
  mesh(cylZ(0.105, 0.095, 4.6, 18), MAT.camo, barrel, 0, 0, 3.4);
  for (const z of [1.6, 2.6, 3.6, 4.6]) mesh(cylZ(0.115, 0.115, 0.08, 18), MAT.dark, barrel, 0, 0, z);
  mesh(cylZ(0.14, 0.14, 0.55, 18), MAT.camo, barrel, 0, 0, 3.1);
  mesh(cylZ(0.1, 0.1, 0.14, 18), MAT.dark, barrel, 0, 0, 5.72);
  mesh(new THREE.CircleGeometry(0.075, 16), new THREE.MeshBasicMaterial({ color: 0x050505 }), barrel, 0, 0, 5.8);
  U.muzzle = V3(0, 0, 5.85);
  mesh(cylZ(0.03, 0.03, 0.5, 8), MAT.dark, gun, -0.5, 0.04, 0.45); U.coax = V3(-0.5, 0.04, 0.72);
  const flash = new THREE.Group(); flash.position.copy(U.muzzle); barrel.add(flash); U.flash = flash; flash.visible = false;
  for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.5 + k * 0.25, 2.4 - k * 0.5, 10, 1, true), MAT.add(k ? 0xffb347 : 0xfff2b0, 0.9 - k * 0.2)); f.rotation.x = Math.PI / 2; f.position.z = 1.0 - k * 0.2; flash.add(f); }
  for (let k = 0; k < 4; k++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), MAT.add(0xffd27a, 0.8)); p.rotation.z = k * Math.PI / 4; flash.add(p); }
  const cflash = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 8, 1, true), MAT.add(0xffd27a, 0.9)); cflash.rotation.x = Math.PI / 2; cflash.position.set(-0.5, 0.04, 1.0); gun.add(cflash); U.cflash = cflash; cflash.visible = false;
  // pickle-green flag pennant on the antenna
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}
function trackLoop(circles) {
  // convex hull of circle samples in (z, y) then resample by arc length
  const pts = [];
  for (const [z, y, r] of circles) for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; pts.push([z + Math.cos(a) * r, y + Math.sin(a) * r]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const hull = lo.slice(0, -1).concat(up.slice(0, -1)); hull.push(hull[0]);
  const pos = [], uv = [], idx = []; let s = 0; const W = 0.66, n = hull.length;
  const cz = circles.reduce((a, c) => a + c[0], 0) / circles.length, cy = circles.reduce((a, c) => a + c[1], 0) / circles.length;
  for (let i = 0; i < n; i++) {
    if (i) s += Math.hypot(hull[i][0] - hull[i - 1][0], hull[i][1] - hull[i - 1][1]);
    const [z, y] = hull[i];
    for (const [off, k] of [[0, 1], [-0.09, -1]]) { // outer and inner face
      const dz = z - cz, dy = y - cy, l = Math.hypot(dz, dy) || 1, oz = z + dz / l * off, oy = y + dy / l * off;
      pos.push(-W / 2, oy, oz, W / 2, oy, oz); uv.push(0, s / 0.32, 1, s / 0.32);
    }
  }
  for (let i = 0; i < n - 1; i++) for (const f of [0, 2]) { const a = i * 4 + f, b = a + 1, c = (i + 1) * 4 + f, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return { geo: g, len: s };
}

// =====================================================================
// JET MODEL: DW-1 "Dillwing" (faceted stealth air-superiority fighter)
// =====================================================================
function buildJet() {
  const root = new THREE.Group(), U = {}; root.userData = U;
  const af = new THREE.Group(); af.position.y = 2.15; root.add(af); U.af = af; // airframe above the gear
  // fuselage (chined faceted sections nose -> tail)
  const S = [[9.6, 0.03, 0.05, 0, -0.05], [8.6, 0.34, 0.3, 0.0, -0.24], [7.2, 0.62, 0.52, 0.02, -0.42], [5.8, 0.86, 0.68, 0.04, -0.52], [4.4, 1.05, 0.72, 0.04, -0.58], [2.6, 1.95, 0.6, 0.0, -0.62], [0.0, 2.3, 0.54, -0.04, -0.64], [-3.0, 2.24, 0.5, -0.05, -0.6], [-5.6, 2.0, 0.42, -0.05, -0.56], [-7.4, 1.62, 0.36, -0.05, -0.46], [-8.2, 1.5, 0.32, -0.05, -0.42]];
  mesh(polyLoft(S.map(([z, w, yt, yc, yb]) => chine8(z, w, yt, yc, yb))), MAT.stealth, af);
  // dorsal spine hump between the engines
  mesh(polyLoft([chine8(3.8, 0.7, 0.86, 0.5, 0.3), chine8(-2.0, 1.05, 0.82, 0.48, 0.3), chine8(-6.4, 0.8, 0.6, 0.42, 0.3)]), MAT.stealth, af);
  // caret intakes either side
  for (const s of [-1, 1]) {
    const ring = (z, x0, x1, y0, y1, sk) => [[s * x0, y1, z], [s * (x1 + sk), y1 - 0.05, z], [s * x1, y0, z], [s * (x0 + sk * 0.4), y0 + 0.05, z]];
    mesh(polyLoft([ring(5.0, 0.95, 1.75, -0.55, 0.38, 0.22), ring(3.2, 0.9, 2.0, -0.6, 0.42, 0.1), ring(1.2, 0.9, 2.1, -0.62, 0.4, 0.0)], false, false), MAT.stealth, af);
    const mouth = mesh(new THREE.PlaneGeometry(0.82, 0.92), MAT.dark, af, s * 1.36, -0.08, 4.98, 0, s * 0.18, 0);
    mouth.material = new THREE.MeshBasicMaterial({ color: 0x050607, side: THREE.DoubleSide });
  }
  // canopy (gold tinted) + frame + helmet + cockpit
  const can = mesh(new THREE.SphereGeometry(1, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2), MAT.canopyGold, af, 0, 0.6, 5.5);
  can.scale.set(0.62, 0.78, 2.15); U.canopy = can;
  mesh(boxG(0.05, 0.05, 1.0), MAT.stealthDk, af, 0, 1.3, 4.0, 0.12);
  mesh(new THREE.SphereGeometry(0.2, 14, 10), MAT.helmet, af, 0, 1.02, 5.25); U.helmet = af.children[af.children.length - 1];
  mesh(boxG(0.95, 0.2, 0.5), MAT.dark, af, 0, 0.66, 6.35); // glare shield / panel
  for (const x of [-0.24, 0, 0.24]) mesh(boxG(0.2, 0.16, 0.02), new THREE.MeshBasicMaterial({ color: x ? 0x12321d : 0x1d3d52, toneMapped: false }), af, x, 0.7, 6.08, -0.6);
  U.cockpit = V3(0, 1.08, 5.05);
  // wings (trapezoid diamond planform) + control surfaces
  U.ail = []; U.flap = [];
  for (const s of [-1, 1]) {
    mesh(wingPanel({ x: s * 1.9, y: -0.08, zLE: 2.7, zTE: -4.9, t: 0.26 }, { x: s * 6.8, y: -0.18, zLE: -1.55, zTE: -3.25, t: 0.06 }), MAT.stealth, af);
    const ail = new THREE.Group(); ail.position.set(s * 5.4, -0.16, -3.45); af.add(ail);
    mesh(wingPanel({ x: -s * 1.35, y: 0, zLE: 0.05, zTE: -0.6, t: 0.06 }, { x: s * 1.1, y: 0, zLE: 0.2, zTE: -0.25, t: 0.04 }), MAT.stealthDk, ail); U.ail.push(ail);
    const fl = new THREE.Group(); fl.position.set(s * 2.9, -0.11, -4.4); af.add(fl);
    mesh(wingPanel({ x: -s * 0.95, y: 0, zLE: 0.05, zTE: -0.62, t: 0.08 }, { x: s * 1.0, y: 0, zLE: 0.4, zTE: -0.2, t: 0.06 }), MAT.stealthDk, fl); U.flap.push(fl);
  }
  // all-moving stabilators
  U.stab = [];
  for (const s of [-1, 1]) {
    const st = new THREE.Group(); st.position.set(s * 2.6, -0.12, -6.9); af.add(st);
    mesh(wingPanel({ x: 0, y: 0, zLE: 1.4, zTE: -1.5, t: 0.1 }, { x: s * 2.6, y: 0, zLE: -0.9, zTE: -2.05, t: 0.04 }), MAT.stealth, st); U.stab.push(st);
  }
  // canted twin vertical tails + rudders
  U.rud = [];
  for (const s of [-1, 1]) {
    const tg = new THREE.Group(); tg.position.set(s * 1.72, 0.42, -4.6); tg.rotation.z = -s * 0.47; af.add(tg);
    const ring = (y, zLE, zTE, t) => { const zm = zLE + (zTE - zLE) * 0.42; return [[0, y, zLE], [t / 2, y, zm], [0, y, zTE], [-t / 2, y, zm]]; };
    mesh(polyLoft([ring(0, 0.6, -3.1, 0.18), ring(3.0, -1.6, -3.3, 0.05)]), MAT.stealth, tg);
    const rd = new THREE.Group(); rd.position.set(0, 1.4, -3.05); tg.add(rd);
    mesh(boxG(0.05, 1.8, 0.55), MAT.stealthDk, rd, 0, 0, -0.27); U.rud.push(rd);
  }
  // engines: 2D thrust-vectoring nozzles with petals, hot cores, afterburner flames
  U.noz = []; U.flames = [];
  for (const s of [-1, 1]) {
    const n = new THREE.Group(); n.position.set(s * 0.78, -0.08, -8.25); af.add(n);
    mesh(boxG(1.15, 0.78, 0.9), MAT.nozzle, n, 0, 0, 0);
    const hot = mesh(new THREE.PlaneGeometry(0.85, 0.5), MAT.hot, n, 0, 0, -0.46, 0, Math.PI); hot.material = MAT.hot;
    const up = new THREE.Group(); up.position.set(0, 0.39, -0.45); n.add(up); mesh(boxG(1.15, 0.06, 0.9), MAT.nozzle, up, 0, 0, -0.42, 0.12);
    const dn = new THREE.Group(); dn.position.set(0, -0.39, -0.45); n.add(dn); mesh(boxG(1.15, 0.06, 0.9), MAT.nozzle, dn, 0, 0, -0.42, -0.12);
    U.noz.push({ up, dn });
    const fl = new THREE.Group(); fl.position.set(0, 0, -1.0); n.add(fl);
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1, 16, 1, true), MAT.add(0xff8a3c, 0.55)); outer.rotation.x = Math.PI / 2; outer.geometry.translate(0, -0.5, 0); fl.add(outer);
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1, 12, 1, true), MAT.add(0xb8d4ff, 0.75)); core.rotation.x = Math.PI / 2; core.geometry.translate(0, -0.5, 0); fl.add(core);
    const diam = []; for (let k = 0; k < 4; k++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), MAT.add(0xfff0c8, 0.6)); d.scale.set(1, 0.7, 1.6); fl.add(d); diam.push(d); }
    U.flames.push({ fl, outer, core, diam });
  }
  // landing gear (nose + mains) with doors; weapons bay doors
  U.gearParts = [];
  const strut = (x, z, h, r, axis) => {
    const g = new THREE.Group(); g.position.set(x, 2.15 - 0.55, z); root.add(g);
    mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 8), MAT.gear, g, 0, -h / 2, 0);
    const w = mesh(cylX(r, 0.28, 18), MAT.rubber, g, 0, -h, 0); mesh(cylX(r * 0.5, 0.3, 10), MAT.gear, w);
    U.gearParts.push({ g, axis }); return g;
  };
  strut(0, 6.1, 1.25, 0.34, "nose"); strut(-1.45, -1.3, 1.22, 0.38, "R"); strut(1.45, -1.3, 1.22, 0.38, "L");
  U.doors = [];
  for (const [x, z, l, s] of [[0.32, 6.1, 1.6, 1], [-0.32, 6.1, 1.6, -1], [1.45, -1.3, 1.7, 1], [-1.45, -1.3, 1.7, -1]]) { const d = new THREE.Group(); d.position.set(x + s * 0.0, -0.62, z); af.add(d); mesh(boxG(0.03, 0.6, l), MAT.stealthDk, d, 0, -0.3, 0); d.userData.s = s; U.doors.push(d); }
  U.bay = [];
  for (const s of [-1, 1]) { const d = new THREE.Group(); d.position.set(s * 0.62, -0.62, 1.2); af.add(d); mesh(boxG(0.6, 0.03, 3.4), MAT.stealthDk, d, s * -0.3, 0, 0); d.userData.s = s; U.bay.push(d); }
  // internal-bay missile visible while doors are open
  U.bayMissile = mesh(cylZ(0.09, 0.09, 3, 10), MAT.pickle, af, 0, -0.35, 1.2);
  // dorsal speedbrake behind the spine (hinges open when braking)
  const spb = new THREE.Group(); spb.position.set(0, 0.80, -1.2); af.add(spb);
  mesh(boxG(1.18, 0.06, 1.95), MAT.stealthDk, spb, 0, 0.03, -0.95);
  U.brake = spb;
  // over-wing LEX condensation vapor clouds (visible at high G / high AoA)
  U.lexVapor = [];
  for (const s of [-1, 1]) {
    const lv = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 5.2),
      new THREE.MeshBasicMaterial({ color: 0xf4faff, alphaMap: noiseTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    );
    lv.rotation.x = -Math.PI / 2; lv.rotation.z = s * 0.28; lv.position.set(s * 2.55, 0.34, -0.6);
    af.add(lv); U.lexVapor.push(lv);
  }
  const abLight = new THREE.PointLight(0xff9238, 0, 26, 2); abLight.position.set(0, 0.1, -10.5); af.add(abLight); U.abLight = abLight;
  // vapor cone (shown near "mach 1")
  const vg = new THREE.LatheGeometry([[0.1, 4.2], [1.8, 3.4], [3.2, 1.6], [4.1, -1.0], [4.7, -4.2], [4.9, -6.4]].map(([r, y]) => new THREE.Vector2(r, y)), 32);
  vg.rotateX(Math.PI / 2); // lathe axis -> z: apex forward, bell opening backwards
  const vmat = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: noiseTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  noiseTex.repeat.set(3, 1);
  const vapor = new THREE.Mesh(vg, vmat); vapor.position.set(0, 0.1, 1.0); vapor.scale.set(1, 0.72, 1); af.add(vapor); U.vapor = vapor;
  // nav lights
  for (const [x, c] of [[6.8, 0x34ff6a], [-6.8, 0xff3030]]) mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), af, x, -0.16, -2.4);
  // national-gherkin roundel (low-vis)
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.65), new THREE.MeshStandardMaterial({ map: decalTex("DW-1", "#3a4048"), transparent: true, opacity: 0.8, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })); r.position.set(s * 4.4, 0.0, -2.5); r.rotation.set(-Math.PI / 2, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2); af.add(r); }
  root.traverse((o) => { if (o.isMesh && !(o.material && o.material.blending === THREE.AdditiveBlending) && o !== vapor && !U.lexVapor.includes(o)) { o.castShadow = true; o.receiveShadow = true; } });
  U.belly = 1.45; U.gearLen = 0; U.baseY = 2.15;
  return root;
}

// =====================================================================
// ATTACK JET MODEL: HOG-7 "Brinehog" (straight-wing close air support)
// =====================================================================
function buildHog() {
  const root = new THREE.Group(), U = {}; root.userData = U;
  const af = new THREE.Group(); af.position.y = 1.85; root.add(af); U.af = af;
  // fuselage (rounded, slab-sided)
  const st = [[8.0, 0.32, 0.3, 0.05], [7.3, 0.62, 0.62, 0.05], [6.2, 0.86, 0.86, 0.1], [4.6, 0.98, 1.0, 0.12], [2.6, 1.0, 1.02, 0.1], [0.0, 0.96, 0.95, 0.05], [-2.6, 0.78, 0.8, 0.12], [-5.2, 0.52, 0.56, 0.3], [-7.2, 0.3, 0.36, 0.45], [-7.9, 0.12, 0.16, 0.5]];
  mesh(polyLoft(st.map(([z, rx, ry, cy]) => round(z, rx, ry, cy, 16, 0.9))), MAT.hog, af);
  // pickle-green nose with a grumpy grin
  const nose = mesh(new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), MAT.pickle, af, 0, 0.05, 7.95, Math.PI / 2); nose.scale.set(0.34, 0.5, 0.32);
  const grin = (() => { const [c, x] = cv(256, 128); x.clearRect(0, 0, 256, 128); x.fillStyle = "#7a1414"; x.beginPath(); x.moveTo(10, 50); x.quadraticCurveTo(128, 128, 246, 50); x.quadraticCurveTo(128, 92, 10, 50); x.fill(); x.fillStyle = "#fff"; for (let i = 0; i < 12; i++) { const px = 22 + i * 18.5, py = 56 + Math.sin(i / 11 * Math.PI) * 26; x.beginPath(); x.moveTo(px - 7, py - 6); x.lineTo(px + 7, py - 6); x.lineTo(px, py + 8); x.fill(); } x.fillStyle = "#fff"; x.beginPath(); x.arc(214, 30, 14, 0, 7); x.fill(); x.fillStyle = "#111"; x.beginPath(); x.arc(218, 32, 6, 0, 7); x.fill(); return mkTex(c, false); })();
  for (const s of [-1, 1]) { const gm = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.05), new THREE.MeshStandardMaterial({ map: grin, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 })); gm.position.set(s * 0.84, -0.12, 6.3); gm.rotation.y = s * Math.PI / 2; if (s < 0) gm.scale.x = -1; af.add(gm); }
  // rotary cannon
  const gunG = new THREE.Group(); gunG.position.set(-0.12, -0.32, 8.1); af.add(gunG); U.gat = gunG;
  for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; mesh(cylZ(0.04, 0.04, 1.6, 6), MAT.dark, gunG, Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.6); }
  mesh(cylZ(0.18, 0.18, 0.14, 14), MAT.steel, gunG, 0, 0, 1.25); mesh(cylZ(0.2, 0.2, 0.3, 14), MAT.dark, gunG, 0, 0, -0.05);
  U.muzzle = V3(-0.12, -0.32 + 1.85, 9.5);
  const gflash = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.4, 10, 1, true), MAT.add(0xffc870, 0.95)); gflash.rotation.x = Math.PI / 2; gflash.position.set(0, 0, 2.0); gunG.add(gflash); gflash.visible = false; U.gflash = gflash;
  // bubble canopy + helmet + panel
  const can = mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), MAT.canopyClr, af, 0, 0.78, 5.0); can.scale.set(0.62, 0.66, 1.4);
  U.helmet = mesh(new THREE.SphereGeometry(0.2, 14, 10), MAT.helmet, af, 0, 1.12, 4.7);
  mesh(boxG(0.9, 0.2, 0.4), MAT.dark, af, 0, 0.86, 5.85);
  U.cockpit = V3(0, 1.34, 4.5);
  // thick straight wings (low-mounted), wheel pods, STOL flaps, iconic split-aileron deceleron airbrakes, 11 pylons with stores
  U.ail = []; U.flap = []; U.decelTop = []; U.decelBot = []; U.stores = [];
  for (const s of [-1, 1]) {
    mesh(wingPanel({ x: s * 0.6, y: -0.38, zLE: 1.9, zTE: -1.15, t: 0.42 }, { x: s * 3.4, y: -0.38, zLE: 1.75, zTE: -1.05, t: 0.38 }), MAT.hog, af);
    mesh(wingPanel({ x: s * 3.4, y: -0.38, zLE: 1.75, zTE: -1.05, t: 0.38 }, { x: s * 8.7, y: 0.25, zLE: 1.3, zTE: -0.4, t: 0.2 }), MAT.hog, af);
    const fl = new THREE.Group(); fl.position.set(s * 2.1, -0.38, -1.10); af.add(fl);
    mesh(boxG(2.3, 0.08, 0.56), MAT.hogDk, fl, 0, 0, -0.28); U.flap.push(fl);
    const ail = new THREE.Group(); ail.position.set(s * 6.8, 0.02, -0.55); ail.rotation.z = s * 0.11; af.add(ail);
    const dt = new THREE.Group(); ail.add(dt); mesh(boxG(3.2, 0.05, 0.54), MAT.hogDk, dt, 0, 0.025, -0.27); U.decelTop.push(dt);
    const db = new THREE.Group(); ail.add(db); mesh(boxG(3.2, 0.05, 0.54), MAT.hogDk, db, 0, -0.025, -0.27); U.decelBot.push(db);
    U.ail.push(ail);
    mesh(new THREE.SphereGeometry(1, 14, 10), MAT.hog, af, s * 2.3, -0.62, 0.6).scale.set(0.42, 0.42, 1.5); // wheel pod
    for (const [x, kind] of [[1.6, "bomb"], [3.0, "bomb"], [4.3, "rkt"], [5.5, "bomb"], [6.7, "msl"], [7.8, "pod"]]) {
      mesh(boxG(0.1, 0.22, 1.0), MAT.hogDk, af, s * x, -0.62 + (x > 3.4 ? (x - 3.4) / 5.3 * 0.63 : 0), 0.4);
      const y = -0.92 + (x > 3.4 ? (x - 3.4) / 5.3 * 0.63 : 0); let m;
      if (kind === "bomb") { m = new THREE.Group(); mesh(cylZ(0.12, 0.2, 1.9, 12), MAT.olive, m); mesh(new THREE.SphereGeometry(0.2, 10, 8), MAT.olive, m, 0, 0, 0.95); for (let k = 0; k < 4; k++) mesh(boxG(0.02, 0.32, 0.3), MAT.olive, m, 0, 0, -0.9, 0, 0, k * Math.PI / 2 + Math.PI / 4); }
      else if (kind === "rkt") { m = new THREE.Group(); mesh(cylZ(0.24, 0.24, 2.0, 14), MAT.white, m); mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 14), MAT.dark, m, 0, 0, 1.01, Math.PI / 2); }
      else if (kind === "msl") { m = new THREE.Group(); mesh(cylZ(0.07, 0.07, 2.4, 10), MAT.white, m); mesh(new THREE.ConeGeometry(0.07, 0.3, 10), MAT.pickle, m, 0, 0, 1.35, Math.PI / 2); }
      else { m = new THREE.Group(); mesh(cylZ(0.14, 0.18, 1.6, 10), MAT.dark, m); }
      m.position.set(s * x, y, 0.4); af.add(m); U.stores.push({ m, kind });
    }
  }
  // high-mounted twin engine pods on pylons
  U.fans = []; U.hogHot = [];
  for (const s of [-1, 1]) {
    mesh(boxG(0.16, 0.7, 2.2), MAT.hog, af, s * 0.8, 0.85, -2.8, 0, 0, -s * 0.5);
    mesh(polyLoft([round(-1.6, 0.66, 0.66, 1.25, 18).map(([x, y, z]) => [x + s * 1.28, y, z - 2.4]), round(-0.2, 0.7, 0.7, 1.25, 18).map(([x, y, z]) => [x + s * 1.28, y, z - 2.4]), round(1.2, 0.66, 0.66, 1.25, 18).map(([x, y, z]) => [x + s * 1.28, y, z - 2.4]), round(1.4, 0.6, 0.6, 1.25, 18).map(([x, y, z]) => [x + s * 1.28, y, z - 2.4])], false, false), MAT.hog, af);
    const fan = new THREE.Group(); fan.position.set(s * 1.28, 1.25, -1.2); af.add(fan);
    mesh(new THREE.CircleGeometry(0.6, 20), MAT.steel, fan, 0, 0, -0.1); mesh(cylZ(0.14, 0.02, 0.35, 10), MAT.dark, fan, 0, 0, 0.05);
    for (let k = 0; k < 12; k++) mesh(boxG(0.06, 0.55, 0.02), MAT.dark, fan, 0, 0, -0.05, 0, 0, k / 12 * Math.PI * 2).geometry.translate(0, 0.28, 0);
    U.fans.push(fan);
    mesh(cylZ(0.5, 0.56, 0.5, 18), MAT.nozzle, af, s * 1.28, 1.25, -4.15);
    const hot = mesh(new THREE.CircleGeometry(0.42, 16), MAT.hot, af, s * 1.28, 1.25, -4.41, 0, Math.PI); U.hogHot.push(hot);
  }
  // horizontal stabilizer + twin square fins + elevators/rudders
  mesh(wingPanel({ x: -2.9, y: 0.5, zLE: -5.9, zTE: -7.5, t: 0.14 }, { x: 2.9, y: 0.5, zLE: -5.9, zTE: -7.5, t: 0.14 }), MAT.hog, af);
  U.stab = []; U.rud = [];
  const el = new THREE.Group(); el.position.set(0, 0.5, -7.45); af.add(el); mesh(boxG(5.4, 0.06, 0.6), MAT.hogDk, el, 0, 0, -0.3); U.stab.push(el);
  for (const s of [-1, 1]) {
    const ring = (y, zLE, zTE, t) => { const zm = zLE + (zTE - zLE) * 0.4; return [[s * 2.95, y, zLE], [s * 2.95 + t / 2, y, zm], [s * 2.95, y, zTE], [s * 2.95 - t / 2, y, zm]]; };
    mesh(polyLoft([ring(-0.55, -6.0, -7.4, 0.14), ring(2.4, -6.2, -7.5, 0.12)]), MAT.hog, af);
    const rd = new THREE.Group(); rd.position.set(s * 2.95, 0.9, -7.45); af.add(rd); mesh(boxG(0.06, 2.6, 0.5), MAT.hogDk, rd, 0, 0, -0.25); U.rud.push(rd);
  }
  // landing gear: nose + mains (retract forward into the pods)
  U.gearParts = [];
  const strut = (x, z, h, r, axis) => { const g = new THREE.Group(); g.position.set(x, 1.85 - 0.55, z); root.add(g); mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 8), MAT.gear, g, 0, -h / 2, 0); const w = mesh(cylX(r, 0.3, 18), MAT.rubber, g, 0, -h, 0); mesh(cylX(r * 0.5, 0.32, 10), MAT.gear, w); U.gearParts.push({ g, axis }); };
  strut(0.35, 6.4, 0.95, 0.34, "nose"); strut(-2.3, 0.9, 0.9, 0.4, "fwd"); strut(2.3, 0.9, 0.9, 0.4, "fwd");
  U.doors = [];
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), new THREE.MeshStandardMaterial({ map: decalTex("HOG-7", "#2b3330"), transparent: true, opacity: 0.85, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })); r.position.set(s * 0.97, 0.2, -2.6); r.rotation.y = s * Math.PI / 2; af.add(r); }
  for (const [x, c] of [[8.72, 0x34ff6a], [-8.72, 0xff3030]]) mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), af, x, 0.26, 0.5);
  root.traverse((o) => { if (o.isMesh && !(o.material && o.material.blending === THREE.AdditiveBlending)) { o.castShadow = true; o.receiveShadow = true; } });
  U.belly = 1.0; U.baseY = 1.85;
  return root;
}

// =====================================================================
// REGISTER VEHICLES & RUNWAYS
// =====================================================================
// =====================================================================
// GP-4 "GHOSTPICKLE" GUNSHIP MODEL (high-wing 4-turboprop + port 25/40/105mm)
// =====================================================================
function buildAc130() {
  const root = new THREE.Group();
  const U = root.userData;
  const af = new THREE.Group(); af.position.y = 2.65; root.add(af); U.af = af;
  // High-volume PC-30 cargo fuselage (blunt radome nose, boxy cabin, upswept cargo ramp tail)
  mesh(polyLoft([
    round(11.3, 0.28, 0.26, -0.42, 16),
    round(10.5, 0.92, 0.85, -0.35, 16),
    round(8.6, 1.55, 1.48, -0.05, 16, 0.72),
    round(6.6, 1.92, 1.95, 0.12, 16, 0.66),
    round(2.8, 1.98, 2.02, 0.12, 16, 0.64),
    round(-4.6, 1.98, 2.02, 0.12, 16, 0.64),
    round(-8.2, 1.42, 1.55, 0.58, 16, 0.72),
    round(-11.4, 0.58, 0.72, 1.15, 16)
  ]), MAT.gunship, af);
  // Dark weather radar nosecone + chin EO/IR FLIR sensor ball
  mesh(new THREE.SphereGeometry(0.95, 14, 10), MAT.gunshipDk, af, 0, -0.35, 10.6).scale.set(0.96, 0.88, 1.12);
  mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.35, 10), MAT.gunshipDk, af, 0.55, -1.48, 8.75);
  mesh(new THREE.SphereGeometry(0.42, 12, 10), MAT.dark, af, 0.55, -1.82, 8.75);
  mesh(new THREE.SphereGeometry(0.16, 8, 8), MAT.glassDk, af, 0.86, -1.86, 8.82); // FLIR lens
  // Multi-pane greenhouse cockpit windows
  mesh(boxG(2.35, 0.74, 1.45), MAT.glassDk, af, 0, 0.76, 8.25, 0.36);
  mesh(boxG(1.45, 0.42, 0.62), MAT.glassDk, af, 0, 1.24, 7.65, 0.15);
  // Wheel-well fuselage sponsons (classic PC-30 bulge)
  for (const s of [-1, 1]) {
    mesh(polyLoft([
      hex6(-4.2, 0.52, 0.45, 0.0, 0.48, -0.58, 0.35),
      hex6(-2.4, 0.72, 0.55, 0.0, 0.66, -0.68, 0.5),
      hex6(2.2, 0.72, 0.55, 0.0, 0.66, -0.68, 0.5),
      hex6(3.6, 0.48, 0.42, 0.0, 0.42, -0.52, 0.32)
    ]), MAT.gunshipDk, af, s * 1.98, -0.85, 0);
  }
  // High-mounted PC-30 straight/tapered wings (30m span!)
  U.flap = []; U.ail = [];
  for (const s of [-1, 1]) {
    mesh(wingPanel(
      { x: s * 1.5, y: 1.58, zLE: 3.1, zTE: -1.65, t: 0.55 },
      { x: s * 7.8, y: 1.52, zLE: 2.85, zTE: -1.45, t: 0.44 }
    ), MAT.gunship, af);
    mesh(wingPanel(
      { x: s * 7.8, y: 1.52, zLE: 2.85, zTE: -1.45, t: 0.44 },
      { x: s * 15.2, y: 1.38, zLE: 1.85, zTE: -0.92, t: 0.18 }
    ), MAT.gunship, af);
    // Wingtip nav strobes (port +X = red, starboard -X = green)
    mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: s > 0 ? 0xff3030 : 0x34ff6a, toneMapped: false }), af, s * 15.25, 1.38, 0.45);
    const fl = new THREE.Group(); fl.position.set(s * 5.4, 1.46, -1.48); af.add(fl);
    mesh(boxG(5.4, 0.12, 0.85), MAT.gunshipDk, fl, 0, 0, -0.4); U.flap.push(fl);
    const al = new THREE.Group(); al.position.set(s * 11.8, 1.42, -1.16); af.add(al);
    mesh(boxG(4.6, 0.1, 0.65), MAT.gunshipDk, al, 0, 0, -0.32); U.ail.push(al);
  }
  // 4 Wing-Mounted Turboprop Engines + 6-blade spinning scimitar propellers + prop blur discs
  U.props = []; U.propBlurs = [];
  for (const ex of [-9.4, -4.9, 4.9, 9.4]) {
    const ey = Math.abs(ex) > 7 ? 1.12 : 1.18;
    mesh(cylZ(0.46, 0.54, 4.4, 14), MAT.gunshipDk, af, ex, ey, 2.35);
    mesh(cylZ(0.54, 0.42, 1.15, 14), MAT.gunship, af, ex, ey, 4.75);
    mesh(boxG(0.48, 0.36, 1.3), MAT.dark, af, ex, ey - 0.54, 3.8); // chin oil-cooler scoop
    mesh(cylZ(0.18, 0.22, 0.5, 10), MAT.nozzle, af, ex, ey - 0.1, -0.05); // turbine exhaust
    const hub = new THREE.Group(); hub.position.set(ex, ey, 5.42); af.add(hub);
    mesh(new THREE.ConeGeometry(0.32, 0.85, 12), MAT.gear, hub, 0, 0, 0.36, Math.PI / 2);
    for (let b = 0; b < 6; b++) {
      const a = b / 6 * Math.PI * 2;
      const bl = mesh(boxG(0.14, 1.95, 0.04), MAT.dark, hub, Math.sin(a) * 1.05, Math.cos(a) * 1.05, 0, 0, 0.22, -a);
      void bl;
    }
    const blur = new THREE.Mesh(new THREE.CircleGeometry(2.05, 22), MAT.propBlur);
    blur.position.z = 0.04; blur.visible = false; hub.add(blur);
    U.props.push(hub); U.propBlurs.push(blur);
  }
  // Tall swept PC-30 vertical tailfin + rudder + wide horizontal stabilizers
  const fin = mesh(new THREE.ExtrudeGeometry((() => {
    const sh = new THREE.Shape(); sh.moveTo(-5.8, 1.45); sh.lineTo(-9.6, 8.15); sh.lineTo(-11.4, 8.15); sh.lineTo(-11.2, 1.2); sh.closePath(); return sh;
  })(), { depth: 0.34, bevelEnabled: false }), MAT.gunship, af, 0.17, 0, 0);
  fin.rotation.y = -Math.PI / 2;
  const rud = new THREE.Group(); rud.position.set(0, 4.6, -11.25); af.add(rud);
  mesh(boxG(0.22, 5.6, 0.95), MAT.gunshipDk, rud, 0, 0, -0.48);
  U.rud = [rud];
  U.stab = [];
  for (const s of [-1, 1]) {
    mesh(wingPanel(
      { x: s * 0.55, y: 1.55, zLE: -8.6, zTE: -11.3, t: 0.28 },
      { x: s * 6.0, y: 1.55, zLE: -9.5, zTE: -11.2, t: 0.12 }
    ), MAT.gunship, af);
    const el = new THREE.Group(); el.position.set(s * 3.3, 1.55, -11.25); af.add(el);
    mesh(boxG(4.9, 0.1, 0.65), MAT.gunshipDk, el, 0, 0, -0.32); U.stab.push(el);
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4), new THREE.MeshStandardMaterial({ map: decalTex("GP-4", "#d9f99d", "GHOSTPICKLE"), transparent: true, opacity: 0.9, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
    dec.position.set(s * 0.22, 5.4, -9.85); dec.rotation.y = s * Math.PI / 2; af.add(dec);
  }
  // PORT-SIDE (+X) SIDE-FIRING GUNSHIP ARTILLERY BATTERY (25mm PAU-12, 40mm Brinefors, 105mm PM-102 Howitzer!)
  // 1) Forward 25mm PAU-12 Gatling gun (+X, z: +3.6)
  mesh(boxG(0.45, 0.55, 0.95), MAT.gunshipDk, af, 1.95, -0.25, 3.6);
  mesh(cylX(0.14, 1.55, 10), MAT.steel, af, 2.75, -0.35, 3.6, 0, 0, -0.18);
  const f25 = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), MAT.add(0xffd060, 0.95)); f25.position.set(3.6, -0.5, 3.6); f25.visible = false; af.add(f25);
  // 2) Mid 40mm L/60 Brinefors autocannon (+X, z: -0.2)
  mesh(boxG(0.52, 0.62, 1.05), MAT.gunshipDk, af, 1.98, -0.22, -0.2);
  mesh(cylX(0.11, 2.25, 10), MAT.dark, af, 3.05, -0.38, -0.2, 0, 0, -0.18);
  mesh(cylX(0.18, 0.28, 10), MAT.steel, af, 4.15, -0.56, -0.2, 0, 0, -0.18); // flared flash suppressor
  const f40 = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), MAT.add(0xff9a30, 0.95)); f40.position.set(4.35, -0.6, -0.2); f40.visible = false; af.add(f40);
  // 3) Aft 105mm PM-102 Howitzer heavy cannon (+X, z: -3.5)
  mesh(boxG(0.75, 0.85, 1.55), MAT.gunshipDk, af, 1.98, -0.18, -3.5);
  mesh(cylX(0.19, 3.15, 12), MAT.steel, af, 3.45, -0.44, -3.5, 0, 0, -0.18);
  mesh(cylX(0.26, 0.42, 12), MAT.dark, af, 4.95, -0.7, -3.5, 0, 0, -0.18); // heavy muzzle brake
  const f105 = new THREE.Mesh(new THREE.SphereGeometry(1.75, 12, 8), MAT.add(0xffb440, 0.98)); f105.position.set(5.25, -0.75, -3.5); f105.visible = false; af.add(f105);
  U.gunFlashes = [f25, f40, f105];
  U.gunMuzzles = [V3(3.6, 2.15, 3.6), V3(4.35, 2.05, -0.2), V3(5.25, 1.9, -3.5)];
  // Retractable Heavy Landing Gear (twin nose + tandem main pods)
  U.gearParts = []; U.doors = [];
  const strut = (x, z, h, r, axis, twin = false) => {
    const g = new THREE.Group(); g.position.set(x, 1.48, z); root.add(g);
    mesh(new THREE.CylinderGeometry(0.1, 0.12, h, 8), MAT.gear, g, 0, -h / 2, 0);
    if (twin) { for (const ox of [-0.26, 0.26]) mesh(cylX(r, 0.28, 16), MAT.rubber, g, ox, -h, 0); }
    else mesh(cylX(r, 0.44, 16), MAT.rubber, g, 0, -h, 0);
    U.gearParts.push({ g, axis });
  };
  strut(0, 8.6, 1.05, 0.42, "nose", true);
  strut(-2.05, -0.2, 1.0, 0.52, "L"); strut(2.05, -0.2, 1.0, 0.52, "R");
  strut(-2.05, -1.9, 1.0, 0.52, "L"); strut(2.05, -1.9, 1.0, 0.52, "R");
  U.cockpit = V3(0, 0.9, 8.2);
  U.belly = 1.2; U.baseY = 2.65;
  root.traverse((o) => { if (o.isMesh && !(o.material && o.material.blending === THREE.AdditiveBlending)) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}

// =====================================================================
// BPX-3 "BLACKPICKLE" (Mach 3.3+ recon jet) & HX-10 BRINE COMET
// =====================================================================
function mkBurner(parent, x, y, z, colOut, colCore, colDiam, r = 0.52) {
  const fl = new THREE.Group(); fl.position.set(x, y, z); parent.add(fl);
  const outer = new THREE.Mesh(new THREE.ConeGeometry(r, 1.0, 14, 1, true), MAT.add(colOut, 0.55));
  outer.geometry.translate(0, 0.5, 0); outer.rotation.x = -Math.PI / 2; fl.add(outer);
  const core = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, 1.0, 12, 1, true), MAT.add(colCore, 0.72));
  core.geometry.translate(0, 0.5, 0); core.rotation.x = -Math.PI / 2; fl.add(core);
  const diam = [];
  for (let i = 0; i < 5; i++) {
    const d = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.42, 0), MAT.add(colDiam, 0.78));
    d.position.z = -0.9 - i * 1.1; fl.add(d); diam.push(d);
  }
  return { fl, outer, core, diam };
}

function buildSr71() {
  const root = new THREE.Group();
  const U = root.userData;
  const af = new THREE.Group(); af.position.y = 2.05; root.add(af); U.af = af;
  // Iconic BPX-3 long needle fuselage with razor-sharp cobra-hood chines (uniform 8-pt chine8 loft)
  mesh(polyLoft([
    chine8(12.2, 0.14, 0.14, 0.0, -0.1, 0.0),
    chine8(10.6, 0.85, 0.36, 0.02, -0.22, 0.02),
    chine8(8.4, 1.38, 0.54, 0.04, -0.34, 0.04),
    chine8(5.8, 1.56, 0.68, 0.06, -0.44, 0.05),
    chine8(2.6, 1.68, 0.74, 0.06, -0.46, 0.04),
    chine8(-2.4, 1.85, 0.72, 0.04, -0.46, 0.02),
    chine8(-6.6, 1.72, 0.62, 0.04, -0.38, 0.02),
    chine8(-9.8, 0.92, 0.36, 0.04, -0.22, 0.04),
    chine8(-11.4, 0.18, 0.16, 0.04, -0.1, 0.06)
  ]), MAT.blackbird, af);
  // Sleek tandem flush-framed pilot & RSO cockpits + red Brine Works accent stripes
  mesh(boxG(0.86, 0.44, 1.95), MAT.glassDk, af, 0, 0.72, 5.45, 0.24);
  mesh(boxG(0.82, 0.34, 1.65), MAT.glassDk, af, 0, 0.74, 3.25, -0.06);
  for (const s of [-1, 1]) {
    mesh(boxG(0.06, 0.06, 6.2), MAT.rusStar, af, s * 1.48, 0.18, 4.6); // signature BPX-3 red no-step chine stripe
  }
  // Blended double-delta wings (inner fuselage-to-nacelle strake + sleek outer delta!)
  U.ail = []; U.stab = []; U.flap = []; U.flames = []; U.rud = []; U.heatEdge = [];
  for (const s of [-1, 1]) {
    mesh(wingPanel(
      { x: s * 1.25, y: 0.04, zLE: 2.2, zTE: -7.8, t: 0.24 },
      { x: s * 3.15, y: 0.02, zLE: 1.4, zTE: -8.0, t: 0.22 }
    ), MAT.blackbird, af);
    mesh(wingPanel(
      { x: s * 3.15, y: 0.02, zLE: 1.6, zTE: -8.0, t: 0.22 },
      { x: s * 6.95, y: -0.08, zLE: -5.4, zTE: -7.9, t: 0.09 }
    ), MAT.blackbird, af);
    // Elevons along delta trailing edge
    const el = new THREE.Group(); el.position.set(s * 5.05, -0.04, -7.95); af.add(el);
    mesh(boxG(3.1, 0.07, 0.65), MAT.blackbirdDk, el, 0, 0, -0.32);
    U.ail.push(el); U.stab.push(el);
    // Iconic mid-wing Pratt & Whitney J58 turboramjet nacelles + pointed shock cones!
    mesh(cylZ(0.84, 0.92, 11.4, 18), MAT.blackbird, af, s * 3.15, 0.08, -2.5);
    mesh(cylZ(0.86, 0.78, 0.65, 18), MAT.blackbirdDk, af, s * 3.15, 0.08, 3.35); // inlet lip
    mesh(new THREE.ConeGeometry(0.58, 2.35, 16), MAT.steel, af, s * 3.15, 0.08, 4.15, Math.PI / 2); // pointed inlet spike!
    mesh(cylZ(0.68, 0.82, 1.35, 16), MAT.nozzle, af, s * 3.15, 0.08, -8.55); // turkey-feather nozzle
    mesh(cylZ(0.56, 0.56, 0.2, 14), MAT.hot, af, s * 3.15, 0.08, -9.15);
    U.flames.push(mkBurner(af, s * 3.15, 0.08, -9.2, 0x8b5cf6, 0xffd080, 0xffe4b5, 0.58));
    // Signature INWARD-canted twin vertical tailfins perched right atop the J58 nacelles!
    const finG = new THREE.Group(); finG.position.set(s * 3.15, 0.88, -6.2); finG.rotation.z = s * 0.27; af.add(finG);
    const fin = mesh(new THREE.ExtrudeGeometry((() => {
      const sh = new THREE.Shape(); sh.moveTo(2.4, 0); sh.lineTo(-0.4, 3.35); sh.lineTo(-2.1, 3.35); sh.lineTo(-2.4, 0); sh.closePath(); return sh;
    })(), { depth: 0.12, bevelEnabled: false }), MAT.blackbird, finG, 0.06, 0, 0);
    fin.rotation.y = -Math.PI / 2;
    const rud = new THREE.Group(); rud.position.set(0, 1.6, -2.25); finG.add(rud);
    mesh(boxG(0.08, 2.9, 0.55), MAT.blackbirdDk, rud, 0, 0, -0.28); U.rud.push(rud);
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), new THREE.MeshStandardMaterial({ map: decalTex("BPX-3", "#ef4444", "MACH 3.3"), transparent: true, opacity: 0.92, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
    dec.position.set(s * 0.14, 1.75, -0.7); dec.rotation.y = s * Math.PI / 2; finG.add(dec);
    // Thermal leading-edge heat glow strips (fade in above Mach 2.2!)
    const hg = new THREE.Mesh(boxG(0.18, 0.12, 8.2), MAT.add(0xff6b20, 0));
    hg.position.set(s * 5.05, 0.02, -1.9); hg.rotation.y = -s * 0.48; hg.visible = false; af.add(hg);
    U.heatEdge.push(hg);
    mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: s > 0 ? 0xff3030 : 0x34ff6a, toneMapped: false }), af, s * 6.98, -0.06, -6.7);
  }
  const nhg = new THREE.Mesh(new THREE.ConeGeometry(0.75, 4.6, 12, 1, true), MAT.add(0xff7a28, 0));
  nhg.rotation.x = Math.PI / 2; nhg.position.set(0, 0.05, 10.2); nhg.visible = false; af.add(nhg); U.heatEdge.push(nhg);
  U.abLight = new THREE.PointLight(0xa78bfa, 0, 22, 2); U.abLight.position.set(0, 0.1, -12.5); af.add(U.abLight);
  // Iconic BPX-3 orange/white runway drag chute (blossoms out the tailcone when braking on ground!)
  const chute = new THREE.Group(); chute.position.set(0, 0.15, -11.4); chute.visible = false; af.add(chute);
  for (const [ox, oy] of [[-0.6, 0.4], [0.6, 0.4], [-0.6, -0.4], [0.6, -0.4]]) {
    mesh(cylZ(0.03, 0.03, 7.2, 6), MAT.white, chute, ox * 0.45, oy * 0.45, -3.6, oy * 0.09, -ox * 0.09);
  }
  const canop = mesh(new THREE.SphereGeometry(2.7, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), MAT.chute, chute, 0, 0, -8.8);
  canop.rotation.x = Math.PI / 2;
  U.chute = chute;
  // Retractable Tricycle Gear
  U.gearParts = []; U.doors = [];
  const strut = (x, z, h, r, axis) => {
    const g = new THREE.Group(); g.position.set(x, 1.55, z); root.add(g);
    mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 8), MAT.gear, g, 0, -h / 2, 0);
    mesh(cylX(r, 0.34, 16), MAT.rubber, g, 0, -h, 0);
    U.gearParts.push({ g, axis });
  };
  strut(0, 8.2, 1.15, 0.36, "nose"); strut(-3.15, -2.6, 1.1, 0.44, "L"); strut(3.15, -2.6, 1.1, 0.44, "R");
  U.cockpit = V3(0, 0.88, 5.2); U.belly = 1.05; U.baseY = 2.05;
  root.traverse((o) => { if (o.isMesh && !(o.material && o.material.blending === THREE.AdditiveBlending)) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}

function buildDarkstar() {
  // HX-10 "BRINE COMET": original generic hypersonic dart. Slim round-topped waverider body, raised teardrop canopy,
  // small canards, clipped mid-aft delta with anhedral tip fins, single dorsal fin, one belly scramjet duct + one nozzle.
  const root = new THREE.Group();
  const U = root.userData;
  const af = new THREE.Group(); af.position.y = 1.95; root.add(af); U.af = af;
  mesh(polyLoft([
    chine8(13.8, 0.05, 0.04, 0.0, -0.03, 0.0),
    chine8(11.8, 0.42, 0.30, 0.0, -0.20, 0.0),
    chine8(9.0, 0.78, 0.58, 0.02, -0.40, 0.0),
    chine8(5.5, 1.05, 0.80, 0.02, -0.52, 0.0),
    chine8(1.0, 1.18, 0.86, 0.02, -0.56, 0.0),
    chine8(-4.0, 1.15, 0.80, 0.02, -0.56, 0.0),
    chine8(-8.0, 1.0, 0.66, 0.02, -0.52, 0.0),
    chine8(-10.6, 0.88, 0.52, 0.02, -0.46, 0.0)
  ]), MAT.darkstar, af);
  // raised teardrop canopy + pickle-green spine stripe
  const can = mesh(new THREE.SphereGeometry(0.5, 16, 10), MAT.canopyGold, af, 0, 0.74, 7.3); can.scale.set(0.95, 0.62, 2.7);
  mesh(boxG(0.14, 0.03, 8.5), MAT.pickle, af, 0, 0.86, -0.6);
  // dorsal airbrake panel
  const brk = new THREE.Group(); brk.position.set(0, 0.84, -3.2); af.add(brk);
  mesh(boxG(1.2, 0.06, 2.2), MAT.blackbirdDk, brk, 0, 0.03, -1.1);
  U.brake = brk;
  // single belly scramjet duct with a splitter plate and a dark intake mouth
  mesh(boxG(1.7, 0.6, 14.1), MAT.blackbirdDk, af, 0, -0.74, -3.35);
  mesh(boxG(1.56, 0.44, 0.3), MAT.dark, af, 0, -0.74, 3.72);
  mesh(boxG(1.84, 0.05, 1.3), MAT.blackbirdDk, af, 0, -0.42, 4.1);
  U.ail = []; U.stab = []; U.flap = []; U.rud = []; U.flames = []; U.plasmaFlames = []; U.heatEdge = [];
  const glowMat = () => MAT.add(0xff8c32, 0);
  for (const s of [-1, 1]) {
    // canards
    mesh(wingPanel({ x: s * 0.95, y: 0.05, zLE: 6.6, zTE: 5.2, t: 0.07 }, { x: s * 2.2, y: 0.08, zLE: 5.6, zTE: 5.0, t: 0.04 }), MAT.darkstar, af);
    // clipped mid-aft delta + anhedral tip fins
    mesh(wingPanel({ x: s * 1.05, y: 0.0, zLE: -1.0, zTE: -8.8, t: 0.18 }, { x: s * 4.7, y: -0.05, zLE: -7.0, zTE: -8.9, t: 0.06 }), MAT.darkstar, af);
    mesh(boxG(0.06, 1.0, 1.6), MAT.blackbirdDk, af, s * 4.78, -0.45, -8.1, 0, 0, -s * 0.25);
    const el = new THREE.Group(); el.position.set(s * 3.0, -0.03, -8.85); af.add(el);
    mesh(boxG(3.2, 0.05, 0.55), MAT.blackbirdDk, el, 0, 0, -0.27);
    U.ail.push(el); U.stab.push(el);
    // small outward-down ventral strakes under the tail
    mesh(boxG(0.07, 0.8, 1.8), MAT.blackbirdDk, af, s * 0.75, -0.95, -9.0, 0, 0, s * 0.5);
    // leading-edge plasma glow bars (shown above ~Mach 4)
    const hg = new THREE.Mesh(boxG(0.18, 0.12, 7.0), glowMat());
    hg.position.set(s * 2.875, -0.02, -4.0); hg.rotation.y = Math.atan2(s * 3.65, -6.0); hg.visible = false; af.add(hg); U.heatEdge.push(hg);
    mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: s > 0 ? 0xff3030 : 0x38bdf8, toneMapped: false }), af, s * 4.74, -0.05, -7.6);
  }
  // single swept dorsal fin + rudder, fin decals
  const finG = new THREE.Group(); finG.position.set(0, 0.62, -7.6); af.add(finG);
  const fin = mesh(new THREE.ExtrudeGeometry((() => {
    const sh = new THREE.Shape(); sh.moveTo(1.8, 0); sh.lineTo(-1.2, 2.6); sh.lineTo(-2.3, 2.6); sh.lineTo(-2.6, 0); sh.closePath(); return sh;
  })(), { depth: 0.12, bevelEnabled: false }), MAT.darkstar, finG, 0.06, 0, 0);
  fin.rotation.y = -Math.PI / 2;
  const rud = new THREE.Group(); rud.position.set(0, 1.3, -2.45); finG.add(rud);
  mesh(boxG(0.08, 2.3, 0.45), MAT.blackbirdDk, rud, 0, 0, -0.2); U.rud.push(rud);
  for (const s of [-1, 1]) {
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), new THREE.MeshStandardMaterial({ map: decalTex("HX-10", "#38bdf8", "BRINE COMET"), transparent: true, opacity: 0.95, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }));
    dec.position.set(s * 0.13, 1.0, -0.7); dec.rotation.y = s * Math.PI / 2; finG.add(dec);
  }
  // one wide 2D nozzle: turbojet (amber) + scramjet plasma (cyan) plumes
  mesh(boxG(1.6, 0.62, 1.0), MAT.nozzle, af, 0, -0.62, -10.9);
  mesh(boxG(1.36, 0.42, 0.18), MAT.hot, af, 0, -0.62, -11.42);
  U.flames.push(mkBurner(af, 0, -0.62, -11.45, 0xff7b29, 0xffe8a3, 0xfff5d6, 0.62));
  U.plasmaFlames.push(mkBurner(af, 0, -0.62, -11.5, 0x06b6d4, 0xe0f2fe, 0x38bdf8, 0.8));
  const nhg = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3.2, 12, 1, true), MAT.add(0xffaa44, 0));
  nhg.rotation.x = Math.PI / 2; nhg.position.set(0, 0.0, 12.2); nhg.visible = false; af.add(nhg); U.heatEdge.push(nhg);
  U.abLight = new THREE.PointLight(0x38bdf8, 0, 56, 2); U.abLight.position.set(0, -0.5, -12.4); af.add(U.abLight);
  // retractable tricycle gear
  U.gearParts = []; U.doors = [];
  const strut = (x, z, h, r, axis) => {
    const g = new THREE.Group(); g.position.set(x, 1.48, z); root.add(g);
    mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 8), MAT.gear, g, 0, -h / 2, 0);
    mesh(cylX(r, 0.34, 16), MAT.rubber, g, 0, -h, 0);
    U.gearParts.push({ g, axis });
  };
  strut(0, 8.6, 1.08, 0.34, "nose"); strut(-1.7, -3.6, 1.05, 0.42, "L"); strut(1.7, -3.6, 1.05, 0.42, "R");
  U.cockpit = V3(0, 0.95, 7.2); U.belly = 1.0; U.baseY = 1.95;
  root.traverse((o) => { if (o.isMesh && !(o.material && o.material.blending === THREE.AdditiveBlending)) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}

// =====================================================================
// AIRCRAFT MODEL: Gherkman PK-14D DILLCAT (Carrier Variable-Sweep Fighter)
//   Animated 20°↔68° swing-wings, tandem Pilot+RIO cockpit, twin boxy
//   intakes, VF-84 black-and-gold twin tailfins, arresting tailhook!
// =====================================================================
function buildF14() {
  const root = new THREE.Group(), U = {}; root.userData = U;
  const af = new THREE.Group(); af.position.y = 2.05; root.add(af); U.af = af;
  mesh(polyLoft([
    chine8(10.6, 0.05, 0.04, 0.0, -0.04, -0.02),
    chine8(9.4, 0.46, 0.42, 0.02, -0.38, 0.0),
    chine8(7.4, 0.88, 0.78, 0.08, -0.56, 0.06),
    chine8(4.4, 1.48, 0.92, 0.25, -0.62, 0.0),
    chine8(1.6, 2.35, 0.92, 0.28, -0.64, 0.0),
    chine8(-3.4, 2.45, 0.86, 0.26, -0.64, 0.0),
    chine8(-6.6, 2.15, 0.68, 0.16, -0.52, 0.0),
    chine8(-8.4, 0.72, 0.22, 0.02, -0.22, 0.0)
  ]), MAT.tomcat, af);
  mesh(cylZ(0.32, 0.03, 1.7, 12), MAT.tomcatDk, af, 0, -0.01, 9.8);
  mesh(cylZ(0.02, 0.008, 0.85, 6), MAT.steel, af, 0, -0.01, 10.95);
  mesh(cylZ(0.18, 0.14, 1.35, 10), MAT.tomcatDk, af, 0, -0.56, 7.6);
  mesh(boxG(0.75, 0.12, 2.3), MAT.tomcatDk, af, 0, 0.68, 7.2, 0.16);
  const can = mesh(new THREE.SphereGeometry(0.68, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), MAT.canopyClr, af, 0, 0.72, 4.75);
  can.scale.set(0.98, 0.96, 3.85);
  mesh(new THREE.TorusGeometry(0.65, 0.045, 6, 14, Math.PI), MAT.tomcatDk, af, 0, 0.74, 5.1);
  mesh(new THREE.SphereGeometry(0.24, 10, 8), MAT.white, af, 0, 1.02, 5.55);
  mesh(new THREE.SphereGeometry(0.24, 10, 8), MAT.tomcatGold, af, 0, 1.04, 4.15);
  U.helmet = mesh(new THREE.SphereGeometry(0.12, 8, 6), MAT.dark, af, 0, 1.05, 5.74);

  U.flames = []; U.noz = []; U.stab = []; U.rud = []; U.swingWings = [];
  for (const s of [-1, 1]) {
    mesh(boxG(1.18, 1.08, 9.6), MAT.tomcat, af, s * 1.62, -0.02, -1.6);
    mesh(boxG(1.15, 0.96, 2.2), MAT.tomcatDk, af, s * 1.65, 0.02, 3.25, 0.24, s * 0.12, 0);
    mesh(boxG(0.95, 0.78, 0.2), MAT.dark, af, s * 1.65, -0.02, 4.28);
    mesh(wingPanel({ x: s * 1.5, y: 0.34, zLE: 4.5, zTE: 0.4, t: 0.34 }, { x: s * 2.6, y: 0.32, zLE: 2.8, zTE: 0.2, t: 0.24 }), MAT.tomcat, af);
    mesh(boxG(0.85, 0.22, 2.6), MAT.tomcatDk, af, s * 2.0, 0.36, -0.8);

    // REAL ANIMATED VARIABLE-GEOMETRY SWING-WING (20° ↔ 68°!)
    const sw = new THREE.Group();
    sw.position.set(s * 2.1, 0.34, 1.55);
    af.add(sw);
    mesh(wingPanel(
      { x: 0, y: 0, zLE: 1.05, zTE: -1.35, t: 0.24 },
      { x: s * 7.6, y: -0.14, zLE: -1.65, zTE: -2.85, t: 0.08 }
    ), MAT.tomcat, sw);
    mesh(boxG(0.28, 0.1, 0.55), s < 0 ? MAT.rusStar : MAT.pickle, sw, s * 7.55, -0.14, -2.25);
    U.swingWings.push({ g: sw, s });

    // Twin VF-84 Jolly Rogers black-and-gold outward-canted vertical tailfins!
    const finG = new THREE.Group();
    finG.position.set(s * 1.72, 0.52, -5.65);
    finG.rotation.z = -s * 0.09;
    af.add(finG);
    const fSh = new THREE.Shape(); fSh.moveTo(1.75, 0); fSh.lineTo(-2.15, 0); fSh.lineTo(-2.25, 3.05); fSh.lineTo(-0.35, 3.05); fSh.closePath();
    mesh(new THREE.ExtrudeGeometry(fSh, { depth: 0.14, bevelEnabled: false }).rotateY(-Math.PI / 2), MAT.tomcatDk, finG, 0.07, 0, 0);
    mesh(boxG(0.18, 0.42, 1.92), MAT.tomcatGold, finG, 0, 2.82, -1.28);
    mesh(boxG(0.19, 0.42, 0.62), MAT.white, finG, 0, 1.72, -1.05);
    const rud = new THREE.Group(); rud.position.set(0, 1.35, -2.18); finG.add(rud);
    mesh(boxG(0.11, 2.55, 0.52), MAT.tomcatDk, rud, 0, 0, -0.26);
    U.rud.push(rud);

    mesh(boxG(0.1, 0.72, 3.1), MAT.tomcat, af, s * 1.75, -0.78, -4.4, 0, 0, s * 0.22);
    const st = new THREE.Group(); st.position.set(s * 2.05, 0.08, -6.2); af.add(st);
    mesh(wingPanel({ x: 0, y: 0, zLE: 1.35, zTE: -1.15, t: 0.14 }, { x: s * 3.15, y: -0.06, zLE: -0.45, zTE: -1.75, t: 0.06 }), MAT.tomcat, st);
    U.stab.push(st);

    mesh(cylZ(0.62, 0.54, 1.35, 16), MAT.nozzle, af, s * 1.56, -0.04, -7.1);
    mesh(cylZ(0.46, 0.42, 0.25, 12), MAT.hot, af, s * 1.56, -0.04, -7.75);
    U.flames.push(mkBurner(af, s * 1.56, -0.04, -7.82, 0xff8a2b, 0xffe49e, 0xd8f3ff, 0.58));

    mesh(cylZ(0.16, 0.16, 3.6, 10), MAT.white, af, s * 0.55, -0.72, 0.5);
    mesh(cylZ(0.16, 0.02, 0.55, 10), MAT.white, af, s * 0.55, -0.72, 2.55);
  }
  U.abLight = new THREE.PointLight(0xff9b42, 0, 48, 2); U.abLight.position.set(0, 0.0, -9.2); af.add(U.abLight);

  const hook = new THREE.Group(); hook.position.set(0, -0.35, -6.9); af.add(hook);
  mesh(cylZ(0.055, 0.045, 2.5, 8), MAT.tomcatDk, hook, 0, 0, -1.25);
  mesh(boxG(0.28, 0.16, 0.35), MAT.tomcatGold, hook, 0, -0.1, -2.45);
  U.hook = hook;

  U.gearParts = []; U.doors = [];
  const strut = (x, z, h, r, axis, twin = false) => {
    const g = new THREE.Group(); g.position.set(x, 1.48, z); root.add(g);
    mesh(new THREE.CylinderGeometry(0.08, 0.09, h, 8), MAT.gear, g, 0, -h / 2, 0);
    if (twin) { mesh(cylX(r, 0.22, 14), MAT.rubber, g, -0.22, -h, 0); mesh(cylX(r, 0.22, 14), MAT.rubber, g, 0.22, -h, 0); }
    else mesh(cylX(r, 0.38, 16), MAT.rubber, g, 0, -h, 0);
    U.gearParts.push({ g, axis });
  };
  strut(0, 6.2, 1.12, 0.34, "nose", true); strut(-2.15, -1.35, 1.08, 0.44, "L"); strut(2.15, -1.35, 1.08, 0.44, "R");
  U.cockpit = V3(0, 1.12, 5.4); U.belly = 1.0; U.baseY = 2.05;
  root.traverse((o) => { if (o.isMesh && !(o.material && o.material.blending === THREE.AdditiveBlending)) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}

// =====================================================================
// REGISTER VEHICLES & RUNWAYS
// =====================================================================
const AP = LOC.AIRPORT, BS = LOC.BASE;
const AC130_SPAWN = { x: 1330, z: -942, h: 0 };
const SR71_SPAWN = { x: 1000, z: -918, h: 0 };
const DARKSTAR_SPAWN = { x: 1124, z: -918, h: 0 };
const F14_SPAWN = { x: -332, y: 14.2, z: 686, h: Math.PI / 2 }; // Parked on DNS Gherkin PCV-69!
const RUNWAYS = [
  { id: "GKF 09", x0: AP.runway.x0 + 60, z0: AP.runway.z, x1: AP.runway.x1 - 50, z1: AP.runway.z, y: AP.y, h: Math.PI / 2, w: AP.runway.w, len: AP.runway.x1 - AP.runway.x0 - 110, pref: 0 },
  { id: "GKF 27", x0: AP.runway.x1 - 60, z0: AP.runway.z, x1: AP.runway.x0 + 50, z1: AP.runway.z, y: AP.y, h: -Math.PI / 2, w: AP.runway.w, len: AP.runway.x1 - AP.runway.x0 - 110, pref: 160 },
  { id: "BRINE 09", x0: BS.strip.x0 + 24, z0: BS.strip.z, x1: BS.strip.x1 - 24, z1: BS.strip.z, y: BS.y, h: Math.PI / 2, w: BS.strip.w, len: BS.strip.x1 - BS.strip.x0 - 48, pref: 90 },
  { id: "BRINE 27", x0: BS.strip.x1 - 24, z0: BS.strip.z, x1: BS.strip.x0 + 24, z1: BS.strip.z, y: BS.y, h: -Math.PI / 2, w: BS.strip.w, len: BS.strip.x1 - BS.strip.x0 - 48, pref: 190 },
  { id: "PCV-69", x0: -355, z0: 690, x1: -165, z1: 690, y: 14.2, h: Math.PI / 2, w: 42, len: 190, pref: 75, carrier: true },
  { id: "TOMATO 18", x0: 470, z0: 1230, x1: 470, z1: 1412, y: 5.2, h: 0, w: 34, len: 182, pref: 110 },
  { id: "TOMATO 36", x0: 470, z0: 1412, x1: 470, z1: 1230, y: 5.2, h: Math.PI, w: 34, len: 182, pref: 140 }
];
const AIR = {
  jet: { name: "DW-1 DILLWING", thr: 28, ab: 52, drag: 0.00086, gearDrag: 0.0009, brakeDrag: 0.0042, gBrake: 25, stall: 32, rotate: 42, approach: 46, pitch: 1.38, roll: 2.05, yaw: 0.78, grip: 5.4, auth: 48, gLim: 9.5, hp: 180, mach: 205, cannonRate: 28, cannonDmg: 14 },
  f14: { name: "PK-14D DILLCAT", thr: 32, ab: 62, drag: 0.00076, gearDrag: 0.00095, brakeDrag: 0.0048, gBrake: 28, stall: 27, rotate: 36, approach: 40, pitch: 1.44, roll: 2.12, yaw: 0.84, grip: 5.6, auth: 44, gLim: 9.5, hp: 230, mach: 180, cannonRate: 30, cannonDmg: 16 },
  hog: { name: "HOG-7 BRINEHOG", thr: 18, ab: 25, drag: 0.00105, gearDrag: 0.0007, brakeDrag: 0.0056, gBrake: 28, stall: 22, rotate: 30, approach: 33, pitch: 1.30, roll: 1.62, yaw: 0.90, grip: 5.6, auth: 32, gLim: 7.5, hp: 500, mach: 999, cannonRate: 36, cannonDmg: 24 },
  gunship: { name: "GP-4 GHOSTPICKLE", thr: 16, ab: 22, drag: 0.00118, gearDrag: 0.0008, brakeDrag: 0.0062, gBrake: 30, stall: 23, rotate: 29, approach: 33, pitch: 0.96, roll: 1.08, yaw: 0.80, grip: 5.6, auth: 32, gLim: 4.5, hp: 900, mach: 999, cannonRate: 24, cannonDmg: 18 },
  sr71: { name: "BPX-3 BLACKPICKLE", thr: 34, ab: 78, drag: 0.00068, gearDrag: 0.0011, brakeDrag: 0.0072, gBrake: 34, stall: 34, rotate: 44, approach: 48, pitch: 1.18, roll: 1.65, yaw: 0.72, grip: 5.4, auth: 50, gLim: 7.5, hp: 260, mach: 98, cannonRate: 1, cannonDmg: 0 },
  darkstar: { name: "HX-10 BRINE COMET", thr: 42, ab: 140, drag: 0.00050, gearDrag: 0.0011, brakeDrag: 0.0094, gBrake: 36, stall: 34, rotate: 44, approach: 48, pitch: 1.28, roll: 1.82, yaw: 0.78, grip: 5.6, auth: 54, gLim: 10.5, hp: 320, mach: 52, cannonRate: 22, cannonDmg: 20 }
};
const AC130_WEPS = [
  { id: "25mm", name: "25MM BUZZ-DILL", rate: 22, key: "ammo25", max: 1800, power: 0.0, desc: "RAPID GATLING" },
  { id: "40mm", name: "40MM THUMP-JAR", rate: 2.2, key: "ammo40", max: 120, power: 1.05, desc: "AUTOCANNON" },
  { id: "105mm", name: "105MM BIG DILL", rate: 0.28, key: "ammo105", max: 40, power: 2.6, desc: "HEAVY ARTILLERY" }
];
const AC130_ZOOMS = [46, 26, 13];
function mkVeh(id, o) {
  const pad = padRing(o.padCol, o.padR); const y = o.y != null ? o.y : gY(o.x, o.z); pad.position.set(o.x, y, o.z); scene.add(pad);
  o.mesh.position.set(o.x, y, o.z); o.mesh.rotation.set(0, o.h, 0, "YXZ"); scene.add(o.mesh);
  const v = Object.assign({ id, mil: o.kind, name: o.name, icon: o.icon, x: o.x, y, z: o.z, h: o.h, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, speed: 0, mesh: o.mesh, pad, home: { x: o.x, y, z: o.z, h: o.h }, hp: o.hp || 100 }, o.extra || {});
  EXP.vehs[id] = v; return v;
}
const tank = mkVeh("tank", { kind: "tank", name: "BRINEBREAKER MBT", icon: "🪖", x: BS.tankSpawn.x, z: BS.tankSpawn.z, h: BS.tankSpawn.h, mesh: buildTank(), padCol: 0xa3e635, padR: 5.5, hp: 1000,
  extra: { tYaw: 0, gunEl: 0, reload: 0, ammo: 40, mg: 1500, mgCd: 0, dist: 0, distL: 0, distR: 0, bob: 0, bobV: 0, recoil: 0, rp: 0, rpV: 0, sight: false, aimYaw: BS.tankSpawn.h, aimPitch: 0, turn: 0 } });
function airExtra(id, o) {
  return {
    P: AIR[id], q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, o.h, 0, "YXZ")), vel: V3(), throttle: 0, abOn: false, wasAb: false, gear: 1, gearT: 1, brake: 0, brakeT: 0, flapT: 0, squat: 0, squatV: 0, autoLand: false, landRw: null, landPhase: "", touchCount: 0, autoGearCd: 0, onGround: true, gPull: 1,
    ammoGun: id === "jet" ? 480 : id === "f14" ? 675 : id === "hog" ? 1350 : id === "darkstar" ? 600 : id === "sr71" ? 0 : 1800, ammoMsl: id === "jet" ? 8 : id === "f14" ? 6 : 0, ammoRkt: id === "hog" ? 38 : 0, ammoBomb: id === "hog" ? 6 : 0,
    ammo25: 1800, ammo40: 120, ammo105: 40, wepIdx: 2, wepCd: 0,
    orbit: false, orbitCx: o.x, orbitCz: o.z, orbitR: 155, orbitAlt: 150, orbitAng: 0,
    gunner: false, flir: 1, zoomIdx: 0, gunAimX: o.x, gunAimZ: o.z,
    scramjet: false, maxMach: 0, hitMach10: false, reconCd: 0, sweepT: 0,
    flares: id === "gunship" ? 120 : 60, cd: 0, mslCd: 0, bayT: 0, cockpit: false, mach: 0, wasSuper: false, abandoned: false, wreckT: 0, stall: false, lock: null, lockT: 0, groundPitch: 0, ctl: { p: 0, r: 0, y: 0 }, spin: 0
  };
}
const jet = mkVeh("jet", { kind: "air", name: "DW-1 DILLWING", icon: "🛩️", x: AP.jetSpawn.x, z: AP.jetSpawn.z, h: AP.jetSpawn.h, mesh: buildJet(), padCol: 0x7dd3fc, padR: 7.2, hp: AIR.jet.hp, extra: airExtra("jet", AP.jetSpawn) });
const f14 = mkVeh("f14", { kind: "air", name: "PK-14D DILLCAT", icon: "🛩️", x: F14_SPAWN.x, y: F14_SPAWN.y, z: F14_SPAWN.z, h: F14_SPAWN.h, mesh: buildF14(), padCol: 0xfacc15, padR: 7.6, hp: AIR.f14.hp, extra: airExtra("f14", F14_SPAWN) });
if (f14.pad && f14.pad.userData.beam) f14.pad.userData.beam.visible = false;
const hog = mkVeh("hog", { kind: "air", name: "HOG-7 BRINEHOG", icon: "🐗", x: BS.hogSpawn.x, z: BS.hogSpawn.z, h: BS.hogSpawn.h, mesh: buildHog(), padCol: 0xfacc15, padR: 7.2, hp: AIR.hog.hp, extra: airExtra("hog", BS.hogSpawn) });
const gunship = mkVeh("gunship", { kind: "air", name: "GP-4 GHOSTPICKLE", icon: "🦅", x: AC130_SPAWN.x, z: AC130_SPAWN.z, h: AC130_SPAWN.h, mesh: buildAc130(), padCol: 0xf97316, padR: 11.5, hp: AIR.gunship.hp, extra: airExtra("gunship", AC130_SPAWN) });
const sr71 = mkVeh("sr71", { kind: "air", name: "BPX-3 BLACKPICKLE", icon: "🖤", x: SR71_SPAWN.x, z: SR71_SPAWN.z, h: SR71_SPAWN.h, mesh: buildSr71(), padCol: 0xef4444, padR: 8.6, hp: AIR.sr71.hp, extra: airExtra("sr71", SR71_SPAWN) });
const darkstar = mkVeh("darkstar", { kind: "air", name: "HX-10 BRINE COMET", icon: "⚡", x: DARKSTAR_SPAWN.x, z: DARKSTAR_SPAWN.z, h: DARKSTAR_SPAWN.h, mesh: buildDarkstar(), padCol: 0x38bdf8, padR: 8.6, hp: AIR.darkstar.hp, extra: airExtra("darkstar", DARKSTAR_SPAWN) });
const MILV = { tank, jet, f14, hog, gunship, sr71, darkstar };
for (const v of [jet, f14, hog, gunship, sr71, darkstar]) poseAir(v);
const flashLight = new THREE.PointLight(0xffb060, 0, 60, 2); scene.add(flashLight);

// =====================================================================
// INPUT
// =====================================================================
const MK = { lmb: false, rmb: false, f: false, space: false, ctrl: false, b: false, q: false, mx: 0, my: 0 };
const myVeh = () => (isMil(EXP.veh) ? EXP.veh : null);
const INTERCEPT = new Set(["g", "f", "c", "r", "x", "q", " ", "v", "b", "l"]);
const GUNSHIP_KEYS = new Set(["1", "2", "3", "o", "z"]);
window.addEventListener("keydown", (e) => {
  const v = myVeh(); if (!v || C.mode !== "game") return;
  const k = e.key.toLowerCase();
  if (v.mil === "air" && (k === "control" || e.ctrlKey)) {
    MK.ctrl = true;
    if (k !== "c" || e.shiftKey) e.preventDefault();
  }
  if (!INTERCEPT.has(k) && !(v === gunship && GUNSHIP_KEYS.has(k))) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (k === "f") MK.f = true; if (k === " ") MK.space = true; if (k === "b") MK.b = true; if (k === "q") MK.q = true;
  if (e.repeat) return;
  if (k === "c") {
    if (v === tank) { tank.sight = !tank.sight; C.toast(tank.sight ? "🎯 GUNNER'S SIGHT" : "🪖 THIRD-PERSON", "gold"); }
    else if (v === gunship) { toggleGunshipGunner(!gunship.gunner); }
    else { v.cockpit = !v.cockpit; C.toast(v.cockpit ? "👨‍✈️ COCKPIT VIEW" : "🎥 CHASE CAM", "gold"); }
  }
  if (k === "o" && v === gunship) toggleGunshipOrbit();
  if (k === "1" && v === gunship) selectGunshipWep(0);
  if (k === "2" && v === gunship) selectGunshipWep(1);
  if (k === "3" && v === gunship) selectGunshipWep(2);
  if (k === "r" && v === gunship) selectGunshipWep((gunship.wepIdx + 1) % 3);
  if (k === "z" && v === gunship) { gunship.zoomIdx = (gunship.zoomIdx + 1) % AC130_ZOOMS.length; C.toast("🔭 FLIR ZOOM " + ["1X WIDE", "2X MED", "4X NARROW"][gunship.zoomIdx], "gold"); }
  if ((k === "v" || k === "q") && v === gunship) { gunship.flir = (gunship.flir + 1) % 3; C.toast("📺 FLIR MODE: " + ["OPTICAL", "WHOT (WHITE-HOT)", "BHOT (BLACK-HOT)"][gunship.flir], "gold"); }
  if (k === "g" && v.mil === "air") { if (v.onGround && v.gear) { C.toast("WEIGHT ON WHEELS — GEAR LOCKED", "red"); } else { v.gear = v.gear ? 0 : 1; v.autoGearCd = v.gear ? 0 : 6; C.toast(v.gear ? "⬇ GEAR DOWN" : "⬆ GEAR UP", "gold"); sfxGear(); } }
  if (k === "l" && v.mil === "air") { if (v === gunship) { gunship.orbit = false; gunship.gunner = false; } toggleAutoLand(v); }
  if (k === "r" && (v === jet || v === f14)) fireMissile(v);
  if (k === "r" && v === hog) fireRockets(hog);
  if ((k === "q" || k === "v") && v === hog) dropBomb(hog);
  if (k === "x" && v.mil === "air") dropFlares(v);
  if (k === " " && v === tank) fireCannon();
}, true);
window.addEventListener("keyup", (e) => { const k = e.key.toLowerCase(); if (k === "f") MK.f = false; if (k === " ") MK.space = false; if (k === "control") MK.ctrl = false; if (k === "b") MK.b = false; if (k === "q") MK.q = false; }, true);
window.addEventListener("mousedown", (e) => {
  const v = myVeh(); if (!v || C.mode !== "game" || e.target !== C.canvas) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (document.pointerLockElement !== C.canvas && C.canvas.requestPointerLock) { try { const r = C.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
  if (e.button === 0) { MK.lmb = true; if (v === tank) fireCannon(); }
  if (e.button === 2) {
    MK.rmb = true;
    if (v === jet || v === f14) fireMissile(v);
    if (v === hog) fireRockets(hog);
    if (v === gunship) { gunship.zoomIdx = (gunship.zoomIdx + 1) % AC130_ZOOMS.length; C.toast("🔭 FLIR ZOOM " + ["1X WIDE", "2X MED", "4X NARROW"][gunship.zoomIdx], "gold"); }
  }
}, true);
window.addEventListener("mouseup", (e) => { if (e.button === 0) MK.lmb = false; if (e.button === 2) MK.rmb = false; }, true);
window.addEventListener("contextmenu", (e) => { if (myVeh()) e.preventDefault(); });
document.addEventListener("mousemove", (e) => { if (!myVeh() || document.pointerLockElement !== C.canvas) return; MK.mx += e.movementX || 0; MK.my += e.movementY || 0; });
window.addEventListener("blur", () => { MK.lmb = MK.rmb = MK.f = MK.space = MK.ctrl = MK.b = MK.q = false; });
// armour: cop bullets ping off military vehicles instead of hurting Dilly
window.__dgmArmor = (p) => { const v = myVeh(); if (!v) return false; v.hp -= v === tank ? 2 : v === gunship ? 2 : v === hog ? 3 : 6; C.emitSparks(p.x, p.y, p.z, 8); if (Math.random() < 0.3) C.sfxCrash(3); if (v.mil === "air" && v.hp <= 0) crashAir(v, "SHOT DOWN BY A VERY LUCKY COP"); return true; };

// =====================================================================
// AUDIO (synthesised, routed through the game's SFX bus)
// =====================================================================
const SND = { ready: false };
function audioNodes() {
  const AU = C.AU, ctx = AU && AU.ctx; if (!ctx || !AU.sfx || !AU.noise) return null;
  if (SND.ready) return SND;
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to || AU.sfx); return g; };
  const filt = (type, f, q = 1, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
  const osc = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
  const noise = (to) => { const s = ctx.createBufferSource(); s.buffer = AU.noise; s.loop = true; s.connect(to); s.start(); return s; };
  // tank: diesel-turbine rumble + turbine whine + track rattle
  SND.tRumG = gain(0); SND.tRumF = filt("lowpass", 160, 2, SND.tRumG); SND.tRum = osc("square", 34, SND.tRumF); osc("sawtooth", 51, SND.tRumF);
  SND.tWhG = gain(0); SND.tWhF = filt("bandpass", 1300, 6, SND.tWhG); SND.tWh = osc("triangle", 1300, SND.tWhF);
  SND.tTrkG = gain(0); noise(filt("bandpass", 380, 1.4, SND.tTrkG));
  // jets: roar (noise), whine (osc), afterburner rumble, wind, airbrake buffet
  SND.roarG = gain(0); SND.roarF = filt("lowpass", 600, 0.8, SND.roarG); noise(SND.roarF);
  SND.whG = gain(0); SND.whF = filt("bandpass", 900, 5, SND.whG); SND.wh = osc("sawtooth", 900, SND.whF); SND.wh2 = osc("triangle", 2400, SND.whF);
  SND.abG = gain(0); noise(filt("lowpass", 170, 1.2, SND.abG));
  SND.windG = gain(0); SND.windF = filt("bandpass", 700, 0.7, SND.windG); noise(SND.windF);
  SND.brkG = gain(0); SND.brkF = filt("bandpass", 260, 1.1, SND.brkG); noise(SND.brkF);
  // rotary cannon "BRRRT": dual-layer sub-bass thump + gritty rotary saw + mechanical rattle
  SND.brG = gain(0); const brF = filt("lowpass", 980, 1.7, SND.brG); SND.br = osc("sawtooth", 68, brF); SND.brSub = osc("square", 34, brF);
  const dist = ctx.createWaveShaper(); const cu = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cu[i] = Math.tanh(x * 7); } dist.curve = cu;
  SND.br.disconnect(); SND.brSub.disconnect(); SND.br.connect(dist); SND.brSub.connect(dist); dist.connect(brF);
  noise(filt("bandpass", 460, 1.8, SND.brG));
  SND.mgG = gain(0); const mgF = filt("bandpass", 1500, 1.2, SND.mgG); noise(mgF); SND.mgO = osc("square", 22, mgF);
  SND.ready = true; return SND;
}
const setG = (g, v, tc = 0.08) => { if (g) g.gain.setTargetAtTime(v, C.AU.ctx.currentTime, tc); };
const setF = (p, v, tc = 0.1) => { if (p) p.setTargetAtTime(v, C.AU.ctx.currentTime, tc); };
function audioUpdate(dt) {
  const S = audioNodes(); if (!S) return;
  const v = myVeh(), on = C.mode === "game";
  if (v === tank && on) {
    const sp = Math.abs(tank.speed), load = clamp(sp / 18 + Math.abs(tank.turn) * 0.4, 0, 1);
    setG(S.tRumG, 0.12 + load * 0.16); setF(S.tRum.frequency, 30 + load * 22); setF(S.tRumF.frequency, 140 + load * 260);
    setG(S.tWhG, 0.02 + load * 0.035); setF(S.tWh.frequency, 1150 + load * 700);
    setG(S.tTrkG, clamp(sp / 10, 0, 1) * 0.25); tank.clank = (tank.clank || 0) + dt * sp * 1.8;
    if (tank.clank > 1) { tank.clank = 0; C.noiseHit(C.AU.ctx.currentTime, 0.03, 0.12 + Math.random() * 0.1, "bandpass", 1600 + Math.random() * 800, C.AU.sfx, 3); }
  } else { setG(S.tRumG, 0); setG(S.tWhG, 0); setG(S.tTrkG, 0); }
  if (v && v.mil === "air" && on) {
    const thr = v.throttle, ab = v.abOn ? 1 : 0, sp = v.vel.length(), hogT = v === hog, acT = v === gunship;
    setG(S.roarG, acT ? (0.09 + thr * 0.16) : (0.06 + thr * 0.22 + ab * 0.18)); setF(S.roarF.frequency, acT ? (145 + thr * 195) : (380 + thr * 1350 + ab * 700));
    setG(S.whG, acT ? (0.04 + thr * 0.045) : (hogT ? 0.035 + thr * 0.055 : 0.02 + thr * 0.035)); setF(S.wh.frequency, (acT ? 112 : hogT ? 1550 : 540) + thr * (acT ? 62 : hogT ? 950 : 750)); setF(S.wh2.frequency, (acT ? 224 : hogT ? 3500 : 2100) + thr * (acT ? 120 : 850)); setF(S.whF.frequency, (acT ? 320 : hogT ? 2600 : 920) + thr * (acT ? 220 : 900));
    setG(S.abG, acT ? 0 : ab * 0.55); setG(S.windG, clamp(sp / 210, 0, 1) * (v.cockpit || v.gunner ? 0.10 : 0.22)); setF(S.windF.frequency, 400 + sp * 4);
    setG(S.brkG, v.brakeT * clamp(sp / 45, 0, 1) * 0.28, 0.06); setF(S.brkF.frequency, 190 + sp * 1.8);
    const firing = acT ? ((MK.lmb || MK.f || MK.space) && gunship.wepIdx === 0 && gunship.ammo25 > 0) : ((MK.lmb || MK.f) && v.ammoGun > 0);
    setG(S.brG, firing && (hogT || acT) ? (acT ? 0.48 : 0.65) : 0, firing ? 0.008 : 0.16);
    setG(S.mgG, firing && !hogT && !acT ? 0.25 : 0, 0.02); setF(S.mgO.frequency, 100);
  } else { setG(S.roarG, 0); setG(S.whG, 0); setG(S.abG, 0); setG(S.windG, 0); setG(S.brkG, 0); setG(S.brG, 0, 0.15); setG(S.mgG, 0); }
  if (v === tank && on) { const mg = (MK.rmb || MK.f) && tank.mg > 0; setG(S.mgG, mg ? 0.2 : 0, 0.02); setF(S.mgO.frequency, 13); }
}
function sfxBofors() { const ctx = C.AU && C.AU.ctx; if (!ctx) return; const t = ctx.currentTime; C.tone(t, 96, 0.16, "triangle", 0.52, 220, C.AU.sfx, 42); C.noiseHit(t, 0.11, 0.48, "bandpass", 620, C.AU.sfx, 1.4); }
function sfxHowitzer() { const ctx = C.AU && C.AU.ctx; if (!ctx) return; const t = ctx.currentTime; C.sfxBoom(1.35); C.tone(t, 42, 0.85, "sine", 0.95, 190, C.AU.sfx, 18); C.noiseHit(t, 0.24, 0.9, "lowpass", 520, C.AU.sfx, 0.9); }
function sfxGear() { const ctx = C.AU && C.AU.ctx; if (!ctx) return; const t = ctx.currentTime; C.tone(t, 160, 0.48, "sawtooth", 0.05, 600, C.AU.sfx, 120); C.noiseHit(t + 0.44, 0.08, 0.3, "bandpass", 900, C.AU.sfx, 3); }
function sfxWhoosh(len = 0.7, f = 900) { const ctx = C.AU && C.AU.ctx; if (!ctx) return; C.noiseHit(ctx.currentTime, len, 0.6, "bandpass", f, C.AU.sfx, 0.7); }
function sfxTankGun() { const ctx = C.AU && C.AU.ctx; if (!ctx) return; const t = ctx.currentTime; C.sfxBoom(1.1); C.noiseHit(t, 0.12, 0.95, "highpass", 1800, C.AU.sfx); C.tone(t, 48, 0.9, "sine", 0.9, 300, C.AU.sfx, 20); C.noiseHit(t + 2.6, 0.06, 0.3, "bandpass", 2200, C.AU.sfx, 4); C.noiseHit(t + 2.75, 0.08, 0.35, "bandpass", 1500, C.AU.sfx, 4); }
function sfxSonic() { const ctx = C.AU && C.AU.ctx; if (!ctx) return; C.sfxBoom(0.9); setTimeout(() => C.sfxBoom(0.7), 140); }
function sfxTouchdown(sink = 3) {
  const ctx = C.AU && C.AU.ctx; if (!ctx) return; const t = ctx.currentTime;
  const k = clamp(sink / 8, 0.35, 1.2);
  C.noiseHit(t, 0.18, 0.36 * k, "bandpass", 2200, C.AU.sfx, 3.2); // rubber chirp
  C.tone(t, 82, 0.22, "sine", 0.42 * k, 220, C.AU.sfx, 36); // gear strut thump
}
function sfxAbIgnite() {
  const ctx = C.AU && C.AU.ctx; if (!ctx) return; const t = ctx.currentTime;
  C.tone(t, 92, 0.32, "sine", 0.36, 260, C.AU.sfx, 38);
  C.noiseHit(t, 0.35, 0.42, "lowpass", 420, C.AU.sfx, 0.8);
}
function sfxLock() {
  const ctx = C.AU && C.AU.ctx; if (!ctx) return; const t = ctx.currentTime;
  C.tone(t, 1320, 0.06, "sine", 0.14, 2400, C.AU.sfx, 1680);
}

// =====================================================================
// FX: tracers, shockwaves, comic pop-text, slapstick explosions
// =====================================================================
const TR_N = 260;
const tracerIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.42, 1), (() => { const m = MAT.add(0xffffff, 1); m.color.setRGB(3.2, 2.1, 0.8); return m; })(), TR_N); tracerIM.count = 0; tracerIM.frustumCulled = false; scene.add(tracerIM);
const BUL = [], SHELLS = [], MSL = [], RINGS = [], SMOKERS = [], CRUSHED = [];
const ringGeo = new THREE.RingGeometry(0.85, 1, 48); ringGeo.rotateX(-Math.PI / 2);
const FIREBALLS = [], fbGeo = new THREE.IcosahedronGeometry(1, 2);
function fireball(x, y, z, power) {
  const core = new THREE.Mesh(fbGeo, MAT.add(0xffffff, 1)); core.material.color.setRGB(2.4, 0.85, 0.18); core.position.set(x, y + 1.2 * power, z); scene.add(core);
  const smk = new THREE.Mesh(fbGeo, new THREE.MeshStandardMaterial({ color: 0x2d2a26, roughness: 1, transparent: true, opacity: 0.85, depthWrite: false })); smk.position.copy(core.position); smk.renderOrder = -1; core.renderOrder = 2; scene.add(smk);
  FIREBALLS.push({ core, smk, t: 0, p: power, rx: rnd(0, 6) });
}
function updateFireballs(dt) {
  for (let i = FIREBALLS.length - 1; i >= 0; i--) {
    const f = FIREBALLS[i]; f.t += dt; const u = f.t;
    const s = f.p * (1.2 + 4.2 * (1 - Math.exp(-u * 9)));
    f.core.scale.setScalar(s * (u < 0.5 ? 1 : 0.9)); f.core.material.opacity = clamp(1 - u / 0.55, 0, 1); f.core.rotation.y = f.rx + u;
    f.smk.scale.setScalar(s * (0.55 + u * 0.7)); f.smk.position.y += dt * 5 * f.p; f.smk.material.opacity = clamp(0.6 * (u < 0.45 ? (u - 0.15) / 0.3 : 1 - (u - 0.45) / 2.0), 0, 0.6);
    if (u > 2.5) { scene.remove(f.core, f.smk); f.core.material.dispose(); f.smk.material.dispose(); FIREBALLS.splice(i, 1); }
  }
}
function shockRing(x, y, z, r, col = 0xfff1d0, life = 0.6) { const m = new THREE.Mesh(ringGeo, MAT.add(col, 0.9)); m.position.set(x, y, z); scene.add(m); RINGS.push({ m, t: 0, life, r }); }
const popLayer = document.createElement("div"); popLayer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:930;overflow:hidden;"; document.body.appendChild(popLayer);
const POPS = [];
function popText(x, y, z, txt, col = "#ffe14d") {
  if (POPS.length > 6) return;
  const el = document.createElement("div"); el.textContent = txt; el.style.cssText = `position:absolute;font:900 34px/1 'Barlow Condensed',Impact,sans-serif;color:${col};-webkit-text-stroke:2px #1a0a00;text-shadow:3px 3px 0 #1a0a00;letter-spacing:1px;transform:translate(-50%,-50%) rotate(${rnd(-12, 12).toFixed(1)}deg);white-space:nowrap;`;
  popLayer.appendChild(el); POPS.push({ el, p: V3(x, y, z), t: 0 });
}
const BOOM_WORDS = ["KA-BRINE!", "BRINE-BOOM!", "KER-PICKLE!", "SPLORT!", "KABLAMMO!", "DILL-ASTER!", "BA-DILL!"];
// Slapstick explosion: fire, dust, pickle confetti, shockwave; knocks people over (no blood), yeets cars and props.
function boom(x, y, z, power = 1, opt = {}) {
  const g = gY(x, z); y = Math.max(y, g);
  for (let i = 0; i < Math.round(30 * power); i++) { const a = rnd(0, 6.28), s = rnd(2, 12 * power); C.spawnQ(1, x + rnd(-0.6, 0.6), y + 0.5, z + rnd(-0.6, 0.6), Math.cos(a) * s, rnd(2, 11 * power), Math.sin(a) * s, rnd(0.3, 0.8), rnd(1.2, 2.8) * power, 1.0, rnd(0.35, 0.75), 0.08, 3, 2.2); }
  for (let i = 0; i < Math.round(16 * power); i++) { const a = rnd(0, 6.28), s = rnd(1, 6 * power); C.spawnQ(0, x + rnd(-1, 1), y + 0.8, z + rnd(-1, 1), Math.cos(a) * s, rnd(2, 8 * power), Math.sin(a) * s, rnd(1.4, 2.8), rnd(1.6, 3.2) * power, 0.16, 0.15, 0.15, -1.2, 1.1); }
  for (let i = 0; i < Math.round(14 * power); i++) { const a = rnd(0, 6.28), s = rnd(4, 11 * power); C.spawnQ(0, x, g + 0.3, z, Math.cos(a) * s, rnd(0.3, 1.5), Math.sin(a) * s, rnd(1.2, 2.2), rnd(1.4, 2.6) * power, 0.78, 0.68, 0.5, -0.3, 1.6); } // dust ring
  for (let i = 0; i < Math.round(40 * power); i++) { const a = rnd(0, 6.28), s = rnd(2, 10); C.spawnQ(2, x, y + 0.6, z, Math.cos(a) * s, rnd(4, 13), Math.sin(a) * s, rnd(2, 3.5), rnd(0.16, 0.3), 0.32, rnd(0.62, 0.85), 0.18, 3.2, 1.6); } // pickle confetti
  C.emitSparks(x, y + 0.5, z, Math.round(18 * power));
  C.addDecal(x, g + 0.03, z, [0, 1, 0], 3.2 * power, 0x111110);
  shockRing(x, g + 0.25, z, 14 * power); fireball(x, g, z, power);
  flashLight.position.set(x, y + 3, z); flashLight.intensity = 60 * power; flashLight.distance = 50 * power;
  C.sfxBoom(Math.min(1.6, power));
  const me = C.ME || D, md = Math.hypot(me.x - x, me.z - z);
  camState.shake += clamp(1.3 * power - md / 70, 0, 1.4);
  if (!opt.quiet) popText(x, y + 2.5, z, pick(BOOM_WORDS));
  const R = 11 * power;
  for (const p of peds) {
    if (p.state === "dead") continue;
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
    if (d < R) { const k = 1 - d / R; C.knockPed(p, dx / (d || 1) * (7 + 10 * k), dz / (d || 1) * (7 + 10 * k), 5 + 8 * k, Math.random() < 0.25 ? "slip" : "tumble"); }
    else if (d < R * 4) { p.flee = Math.max(p.flee || 0, 8); p.pause = 0; }
  }
  for (const c of traffic.concat(cops)) {
    if (c.off) continue;
    const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
    if (d < R + 3) yeetCar(c, dx / (d || 1), dz / (d || 1), (1 - d / (R + 3)) * power, opt.src !== "none");
  }
  for (const pr of PROPS) { const dx = pr.x - x, dz = pr.z - z, d = Math.hypot(dx, dz); if (d < R) C.hitProp(pr, dx / (d || 1) * 12, 9 + rnd(0, 5), dz / (d || 1) * 12); }
  if (!opt.fromArmy) hitArmyArea(x, y, z, R + 5, 115 * power);
  if (opt.src !== "none" && !opt.fromArmy && C.mode === "game") C.addHeat(Math.round(10 * power), opt.why || pick(["MILITARY-GRADE CHAOS!", "EXPLOSION!", "KA-BRINE!"]));
}
function yeetCar(c, nx, nz, k, byMe = true) {
  if (k <= 0) return;
  c.vx = (c.vx || 0) + nx * 18 * k; c.vz = (c.vz || 0) + nz * 18 * k; c.vy = Math.max(c.vy || 0, 6 + 10 * k); c.air = true;
  if (!c.cop) C.knockTraffic(c, 14); else { c.wreck = Math.max(c.wreck || 0, 2.5); C.dizzyCop(c, 5, 2); }
  c.spin = rnd(-6, 6) * (0.5 + k);
  c.hp = (c.hp == null ? 100 : c.hp) - 80 * k;
  if (!SMOKERS.some((s) => s.c === c)) SMOKERS.push({ c, t: 4 + 4 * k });
  if (byMe && c.cop && C.mode === "game") C.addHeat(6, "COP CAR YEETED!");
}
function crushCar(c) {
  if (c.mesh.scale.y < 0.6) return;
  c.mesh.scale.y = 0.38; c.mesh.scale.x = 1.12; c.mesh.scale.z = 1.06;
  c.wreck = Math.max(c.wreck || 0, 6); c.v = 0; c.vx = (c.vx || 0) * 0.2; c.vz = (c.vz || 0) * 0.2; c.hp = 0;
  if (c.cop) C.dizzyCop(c, 8, 3);
  CRUSHED.push({ c, x: c.x, z: c.z, t: 0 });
  C.sfxCrash(22); C.emitSparks(c.x, (c.y || 0) + 0.8, c.z, 22); camState.shake += 0.25;
  popText(c.x, (c.y || 0) + 2, c.z, pick(["PANCAKED!", "FLAT-PACKED!", "SQUISH!", "CRUNCH!"]), "#ff9f43");
  for (const p of peds) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < 30) { p.flee = Math.max(p.flee || 0, 8); p.pause = 0; } }
  if (C.mode === "game") C.addHeat(c.cop ? 14 : 8, c.cop ? "PANCAKED A POLICE CRUISER!" : "CAR CRUSHED BY A TANK!");
}

// ---- bullets (MG / cannons): ray-marched, tracers, slapstick hits only ----
function spawnBullet(x, y, z, dx, dy, dz, sp, kind, spread) {
  if (BUL.length > TR_N - 4) BUL.shift();
  const s = spread; dx += rnd(-s, s); dy += rnd(-s, s); dz += rnd(-s, s); const l = Math.hypot(dx, dy, dz);
  BUL.push({ x, y, z, px: x, py: y, pz: z, vx: dx / l * sp, vy: dy / l * sp, vz: dz / l * sp, life: 0, kind });
}
function bulletImpact(b, x, y, z, hitCar, hitPed) {
  const big = b.kind === "brrt", med = b.kind === "jet";
  if (hitPed) { C.knockPed(hitPed, b.vx * 0.02, b.vz * 0.02, 3, "tumble"); hitPed.flee = 8; if (C.mode === "game") C.addHeat(3); }
  if (hitCar) {
    hitCar.hp = (hitCar.hp == null ? 100 : hitCar.hp) - (big ? 26 : med ? 14 : 5);
    hitCar.vx = (hitCar.vx || 0) + b.vx * 0.006; hitCar.vz = (hitCar.vz || 0) + b.vz * 0.006;
    if (!hitCar.cop) C.knockTraffic(hitCar, big ? 7 : 3); else C.dizzyCop(hitCar, 1.5, 0.6);
    C.emitSparks(x, y, z, 6);
    if (hitCar.hp <= 0 && !(hitCar.air)) { boom(hitCar.x, (hitCar.y || 0) + 0.8, hitCar.z, 0.7, { why: hitCar.cop ? "COP CAR BRRRT'D!" : "VEHICLE BRRRT'D!" }); }
    return;
  }
  if (big) { // 30 mm: dirt geysers walking along the ground
    for (let i = 0; i < 4; i++) C.spawnQ(0, x, y + 0.2, z, rnd(-2, 2), rnd(3, 9), rnd(-2, 2), rnd(0.8, 1.6), rnd(0.9, 1.7), 0.74, 0.64, 0.46, 4, 1.2);
    C.spawnQ(1, x, y + 0.4, z, 0, 2, 0, 0.18, 1.6, 1, 0.7, 0.3, 0, 0);
    if (Math.random() < 0.18) shockRing(x, y + 0.2, z, 4, 0xffe0a0, 0.35);
    for (const p of peds) { const d = Math.hypot(p.x - x, p.z - z); if (d < 3.2 && p.state !== "dead") C.knockPed(p, (p.x - x) * 2, (p.z - z) * 2, 4.5, "tumble"); else if (d < 25) { p.flee = Math.max(p.flee || 0, 6); p.pause = 0; } }
    for (const pr of PROPS) { const d = Math.hypot(pr.x - x, pr.z - z); if (d < 3) C.hitProp(pr, rnd(-4, 4), 6, rnd(-4, 4)); }
  } else {
    C.spawnQ(0, x, y + 0.1, z, rnd(-1, 1), rnd(1, 3), rnd(-1, 1), rnd(0.5, 0.9), med ? 0.9 : 0.5, 0.72, 0.64, 0.48, 2, 1.5);
    if (Math.random() < 0.4) C.emitSparks(x, y + 0.1, z, 2);
  }
}
function updateBullets(dt) {
  const cars = traffic.concat(cops);
  let n = 0;
  for (let i = BUL.length - 1; i >= 0; i--) {
    const b = BUL[i]; b.life += dt; b.px = b.x; b.py = b.y; b.pz = b.z;
    b.vy -= 3 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    let dead = b.life > 2.2;
    const sx = b.x - b.px, sy = b.y - b.py, sz = b.z - b.pz, L2 = sx * sx + sy * sy + sz * sz || 1;
    const segD = (x, y, z) => { const t = clamp(((x - b.px) * sx + (y - b.py) * sy + (z - b.pz) * sz) / L2, 0, 1); return [Math.hypot(b.px + sx * t - x, b.py + sy * t - y, b.pz + sz * t - z), t]; };
    if (!dead && hitArmyPoint(b.x, b.y, b.z, 3.6, 5.2, b.kind === "brrt" ? 30 : b.kind === "jet" ? 18 : 7)) { C.emitSparks(b.x, b.y, b.z, 8); dead = true; }
    if (!dead) for (const c of cars) { if (c.off) continue; const [d, t] = segD(c.x, (c.y || 0) + 0.8, c.z); if (d < 1.9) { bulletImpact(b, b.px + sx * t, b.py + sy * t, b.pz + sz * t, c, null); dead = true; break; } }
    if (!dead) for (const p of peds) { if (p.state === "dead" || p.state === "tumble") continue; const [d, t] = segD(p.x, (p.y || 0) + 0.9, p.z); if (d < 0.8) { bulletImpact(b, p.x, p.y + 0.9, p.z, null, p); dead = true; break; } }
    if (!dead) { const g = gY(b.x, b.z); if (b.y <= g) { bulletImpact(b, b.x, g, b.z); dead = true; } else if (b.y < g + 14 && C.solidAt(b.x, b.z)) { C.emitSparks(b.px, b.py, b.pz, 4); dead = true; } }
    if (dead) { BUL.splice(i, 1); continue; }
    if (n < TR_N) { const len = Math.min(Math.sqrt(L2) * 1.6, b.kind === "brrt" ? 16 : b.kind === "jet" ? 12 : 7); _v1.set(b.x - sx * 0.5, b.y - sy * 0.5, b.z - sz * 0.5); _m4.lookAt(_v1, _v2.set(b.x, b.y, b.z), AXY); _q1.setFromRotationMatrix(_m4); _m4.compose(_v1, _q1, _v3.set(b.kind === "mg" ? 0.6 : 1.4, b.kind === "mg" ? 0.6 : 1.4, len)); tracerIM.setMatrixAt(n++, _m4); }
  }
  tracerIM.count = n; tracerIM.instanceMatrix.needsUpdate = true;
}

// ---- tank shell, missiles, rockets, bombs ----
const shellGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8); shellGeo.rotateX(Math.PI / 2);
function launchShell(pos, dir, opt = {}) {
  const m = new THREE.Mesh(shellGeo, MAT.add(opt.col || 0xffd27a, 1)); m.position.copy(pos);
  if (opt.scale) m.scale.setScalar(opt.scale);
  scene.add(m);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), MAT.add(opt.glow || 0xffa040, 0.85)); m.add(glow);
  SHELLS.push({ m, p: pos.clone(), v: dir.clone().multiplyScalar(opt.speed || 175), t: 0, power: opt.power || 1.35, why: opt.why || "TANK SHELLING!", dmg: opt.dmg || 140 });
}
function updateShells(dt) {
  const cars = traffic.concat(cops);
  for (let i = SHELLS.length - 1; i >= 0; i--) {
    const s = SHELLS[i]; s.t += dt; const p0 = s.p.clone();
    s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.m.position.copy(s.p); s.m.lookAt(_v1.copy(s.p).add(s.v));
    if (Math.random() < 0.6) C.emitSmoke(s.p.x, s.p.y, s.p.z, 0.18, 0.5, 0.05, 0.9);
    let hit = s.t > 6, at = s.p;
    if (!hit && hitArmyPoint(s.p.x, s.p.y, s.p.z, 4.0, 6.0, s.dmg || 140)) hit = true;
    if (!hit) for (const c of cars) { if (c.off) continue; if (Math.hypot(c.x - s.p.x, c.z - s.p.z) < 2.8 && Math.abs((c.y || 0) + 0.8 - s.p.y) < 2.2) { hit = true; break; } }
    if (!hit) { const g = gY(s.p.x, s.p.z); if (s.p.y <= g) { hit = true; at = V3(s.p.x, g, s.p.z); } else if (s.p.y < g + 18 && C.solidAt(s.p.x, s.p.z)) { hit = true; at = p0; } }
    if (hit) { scene.remove(s.m); SHELLS.splice(i, 1); boom(at.x, at.y, at.z, s.power || 1.35, { why: s.why || "TANK SHELLING!" }); }
  }
}
const mslGeo = (() => { const g = new THREE.Group(); mesh(cylZ(0.13, 0.13, 2.6, 12), MAT.pickle, g); mesh(new THREE.ConeGeometry(0.13, 0.45, 12), MAT.white, g, 0, 0, 1.52, Math.PI / 2); for (let k = 0; k < 4; k++) mesh(boxG(0.02, 0.4, 0.4), MAT.white, g, 0, 0, -1.1, 0, 0, k * Math.PI / 2); for (let k = 0; k < 4; k++) mesh(boxG(0.02, 0.3, 0.3), MAT.white, g, 0, 0, 0.5, 0, 0, k * Math.PI / 2); return g; })();
function addMissile(kind, pos, vel, target, opt = {}) {
  const m = kind === "bomb" ? hog.mesh.userData.stores.find((s) => s.kind === "bomb").m.clone() : mslGeo.clone();
  if (kind === "rocket") m.scale.setScalar(0.6);
  m.position.copy(pos); scene.add(m);
  const fl = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.6, 8, 1, true), MAT.add(0xffb050, 0.9)); fl.rotation.x = -Math.PI / 2; fl.position.z = -2.0; fl.visible = kind !== "bomb"; m.add(fl);
  MSL.push({ kind, m, fl, p: pos.clone(), v: vel.clone(), target, t: 0, ign: opt.ign || 0, src: opt.src });
}
function updateMissiles(dt) {
  for (let i = MSL.length - 1; i >= 0; i--) {
    const s = MSL[i]; s.t += dt;
    if (s.kind === "missile") {
      if (s.t < s.ign) { s.v.y -= 9.8 * dt; s.fl.visible = false; }
      else {
        s.fl.visible = true; const sp = Math.min(330, s.v.length() + 140 * dt);
        if (s.target && !s.target.off && !s.target.dead) { _v1.set(s.target.x - s.p.x, (s.target.y || 0) + 0.8 - s.p.y, s.target.z - s.p.z).normalize(); _v2.copy(s.v).normalize(); const ang = _v2.angleTo(_v1), mx = 3.2 * dt; if (ang > 1e-4) _v2.lerp(_v1, Math.min(1, mx / ang)).normalize(); s.v.copy(_v2).multiplyScalar(sp); }
        else s.v.setLength(sp);
        C.emitSmoke(s.p.x, s.p.y, s.p.z, 0.3, 0.9, 0.1, 0.95);
      }
    } else if (s.kind === "rocket") { s.v.y -= 2 * dt; s.v.setLength(Math.min(240, s.v.length() + 90 * dt)); C.emitSmoke(s.p.x, s.p.y, s.p.z, 0.25, 0.7, 0.08, 0.9); }
    else { s.v.y -= 9.8 * dt; s.v.multiplyScalar(Math.exp(-0.05 * dt)); }
    s.p.addScaledVector(s.v, dt); s.m.position.copy(s.p); s.m.lookAt(_v1.copy(s.p).add(s.v));
    let hit = s.t > 10, at = s.p;
    const g = gY(s.p.x, s.p.z);
    if (s.p.y <= g) { hit = true; at = V3(s.p.x, g, s.p.z); }
    else if (s.p.y < g + 14 && C.solidAt(s.p.x, s.p.z)) hit = true;
    else if (s.kind !== "bomb" && hitArmyPoint(s.p.x, s.p.y, s.p.z, 4.5, 7.5, 160)) hit = true;
    else if (s.target && !s.target.dead && Math.hypot(s.target.x - s.p.x, s.target.z - s.p.z) < 5 && Math.abs((s.target.y || 0) - s.p.y) < 6) hit = true;
    else if (s.kind !== "bomb") for (const c of traffic.concat(cops)) if (!c.off && Math.hypot(c.x - s.p.x, c.z - s.p.z) < 2.6 && Math.abs((c.y || 0) + 0.8 - s.p.y) < 2) { hit = true; break; }
    if (hit) { scene.remove(s.m); MSL.splice(i, 1); boom(at.x, at.y, at.z, s.kind === "bomb" ? 2.1 : s.kind === "rocket" ? 0.95 : 1.6, { why: s.kind === "bomb" ? "BRINE BOMB!" : s.kind === "rocket" ? "ROCKET STRIKE!" : "DILL PICKLE MISSILE!" }); }
  }
}
function fwdOf(v, out = V3()) { return out.set(0, 0, 1).applyQuaternion(v.q); }
function upOf(v, out = V3()) { return out.set(0, 1, 0).applyQuaternion(v.q); }
function leftOf(v, out = V3()) { return out.set(1, 0, 0).applyQuaternion(v.q); }
function worldPt(v, lx, ly, lz, out = V3()) { return out.set(lx, ly, lz).applyQuaternion(v.q).add(_v3.set(v.x, v.y, v.z)); }
function fireMissile(v) {
  if (v.ammoMsl <= 0 || v.mslCd > 0) { if (v.ammoMsl <= 0) C.toast(v === f14 ? "OUT OF PA-54 PICKLENIX MISSILES — LAND TO REARM" : "OUT OF DILL PICKLE MISSILES — LAND TO REARM", "red"); return; }
  v.ammoMsl--; v.mslCd = 0.7; v.bayT = 1.1;
  const p = worldPt(v, 0, 1.4, 1.2), vel = v.vel.clone().add(upOf(v).multiplyScalar(-6));
  addMissile("missile", p, vel, v.lock, { ign: 0.28, src: v.id }); sfxWhoosh(1.1, 700);
  C.toast(v === f14 ? (v.lock ? "🚀 FOX 3 — PA-54 PICKLENIX LOCKED!" : "🚀 PA-54 PICKLENIX AWAY!") : (v.lock ? "🥒 FOX PICKLE — LOCKED" : "🥒 DILL PICKLE MISSILE AWAY"), "gold");
}
function fireRockets(v) {
  if (v.ammoRkt <= 0 || v.mslCd > 0) return;
  v.mslCd = 0.28; const f = fwdOf(v);
  for (const s of [-1, 1]) { if (v.ammoRkt <= 0) break; v.ammoRkt--; const p = worldPt(v, s * 4.3, 1.85 - 0.75, 1.5); addMissile("rocket", p, v.vel.clone().addScaledVector(f, 60).add(V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1))), null, { src: v.id }); }
  sfxWhoosh(0.5, 1400);
}
function dropBomb(v) {
  if (v.ammoBomb <= 0 || v.mslCd > 0) return;
  v.ammoBomb--; v.mslCd = 0.5;
  const p = worldPt(v, (v.ammoBomb % 2 ? -1 : 1) * 3.0, 1.85 - 1.0, 0.4);
  addMissile("bomb", p, v.vel.clone().add(V3(0, -2, 0)), null, { src: v.id }); C.toast("💣 BRINE BOMB AWAY!", "gold"); sfxWhoosh(0.4, 500);
}
function dropFlares(v) {
  if (v.flares <= 0) return;
  if (v === gunship) {
    // Iconic GP-4 "Angel of Brine" sweeping dual-wing countermeasure flare pattern!
    v.flares = Math.max(0, v.flares - 14);
    let k = 0;
    const iv = setInterval(() => {
      if (k++ >= 7) return clearInterval(iv);
      const p = worldPt(v, 0, 1.6, -9.5), lt = leftOf(v), up = upOf(v);
      for (const s of [-1, 1]) {
        const fan = 10 + k * 4.2, lift = 5 - k * 1.4;
        const vx = v.vel.x * 0.35 + lt.x * s * fan + up.x * lift;
        const vy = v.vel.y * 0.35 + lt.y * s * fan + up.y * lift - 2.2;
        const vz = v.vel.z * 0.35 + lt.z * s * fan + up.z * lift;
        C.spawnQ(1, p.x, p.y, p.z, vx, vy, vz, 3.0, 1.7, 1, 0.88, 0.55, 5.5, 0.85);
        C.spawnQ(0, p.x, p.y, p.z, vx * 0.8, vy * 0.8, vz * 0.8, 3.6, 1.4, 0.94, 0.94, 0.94, 1.2, 0.85);
      }
      C.noiseHit(C.AU.ctx ? C.AU.ctx.currentTime : 0, 0.09, 0.35, "highpass", 2600, C.AU.sfx);
    }, 85);
    C.toast("👼 ANGEL-WING FLARES DEPLOYED!", "gold");
    return;
  }
  v.flares -= 6; let k = 0;
  const iv = setInterval(() => { if (k++ >= 6) return clearInterval(iv); const p = worldPt(v, rnd(-1, 1), 1.8, -6); for (const s of [-1, 1]) { const l = leftOf(v).multiplyScalar(s * rnd(10, 18)); C.spawnQ(1, p.x, p.y, p.z, v.vel.x * 0.4 + l.x, v.vel.y * 0.4 - 3 + l.y, v.vel.z * 0.4 + l.z, 2.4, 1.3, 1, 0.85, 0.55, 6, 0.9); C.spawnQ(3, p.x, p.y, p.z, v.vel.x * 0.4 + l.x, v.vel.y * 0.4 - 3, v.vel.z * 0.4 + l.z, 2.0, 0.8, 1, 0.9, 0.7, 6, 0.9); } C.noiseHit(C.AU.ctx ? C.AU.ctx.currentTime : 0, 0.08, 0.3, "highpass", 3000, C.AU.sfx); }, 90);
  if (window.__dgmOnFlares) window.__dgmOnFlares(v);
  C.toast("✨ FLARES", "gold");
}
function selectGunshipWep(idx) {
  gunship.wepIdx = ((idx % 3) + 3) % 3;
  const w = AC130_WEPS[gunship.wepIdx];
  C.toast(`🎯 ${w.name} SELECTED · ${gunship[w.key]} RDS`, "gold");
}
function toggleGunshipOrbit(forceOn) {
  const next = forceOn != null ? !!forceOn : !gunship.orbit;
  gunship.orbit = next;
  if (next) {
    gunship.autoLand = false; gunship.landPhase = "";
    if (gunship.onGround) {
      // Instant airborne pylon-orbit deployment right above the current zone so you can jump straight into FLIR gunner action!
      gunship.onGround = false; gunship.gear = 0; gunship.gearT = 0; gunship.throttle = 0.72;
      gunship.orbitCx = gunship.x; gunship.orbitCz = gunship.z;
      gunship.orbitAng = 0;
      gunship.x = gunship.orbitCx + gunship.orbitR;
      gunship.z = gunship.orbitCz;
      gunship.y = gY(gunship.orbitCx, gunship.orbitCz) + gunship.orbitAlt;
      gunship.vel.set(0, 0, -44);
      gunship.gunAimX = gunship.orbitCx; gunship.gunAimZ = gunship.orbitCz;
      gunship.gunner = true;
      C.toast("🦅 GHOSTPICKLE AIRBORNE ON STATION! [1/2/3] WEAPONS · [LMB] FIRE · [Z] ZOOM · [V] FLIR", "gold");
    } else {
      const lt = leftOf(gunship, V3());
      gunship.orbitCx = gunship.x + lt.x * gunship.orbitR;
      gunship.orbitCz = gunship.z + lt.z * gunship.orbitR;
      gunship.orbitAng = Math.atan2(gunship.z - gunship.orbitCz, gunship.x - gunship.orbitCx);
      gunship.gunAimX = gunship.orbitCx; gunship.gunAimZ = gunship.orbitCz;
      C.toast("🔄 PYLON ORBIT ENGAGED · PRESS [C] FOR FLIR GUNNER VIEW", "gold");
    }
  } else {
    gunship.gunner = false;
    C.toast("✋ PILOT FLIGHT CONTROL", "gold");
  }
}
function toggleGunshipGunner(forceOn) {
  const next = forceOn != null ? !!forceOn : !gunship.gunner;
  if (next && gunship.onGround) { toggleGunshipOrbit(true); return; }
  gunship.gunner = next;
  if (next && !gunship.orbit) toggleGunshipOrbit(true);
  C.toast(gunship.gunner ? "📺 FLIR GUNNER STATION · [1] 25MM · [2] 40MM · [3] 105MM · [Z] ZOOM · [V] WHOT/BHOT" : "🎥 PILOT CHASE CAM", "gold");
}
function fireGunship() {
  const g = gunship, w = AC130_WEPS[g.wepIdx], U = g.mesh.userData;
  if (g.wepCd > 0) return;
  if (g[w.key] <= 0) { C.toast(`OUT OF ${w.name} — LAND TO REARM`, "red"); g.wepCd = 0.6; return; }
  g[w.key]--;
  g.wepCd = 1 / w.rate;
  const mz = worldPt(g, U.gunMuzzles[g.wepIdx].x, U.gunMuzzles[g.wepIdx].y - (g.squat || 0), U.gunMuzzles[g.wepIdx].z);
  const tgt = g.gunner
    ? V3(g.gunAimX, gY(g.gunAimX, g.gunAimZ) + 0.6, g.gunAimZ)
    : mz.clone().addScaledVector(leftOf(g, V3()), 160).add(V3(0, -110, 0));
  const dist = mz.distanceTo(tgt);
  // Lead slightly for gravity drop on heavy shells
  const spd = g.wepIdx === 0 ? 480 : g.wepIdx === 1 ? 245 : 195;
  const flightT = dist / spd;
  const aimPt = tgt.clone();
  aimPt.y += (g.wepIdx === 0 ? 0.5 * 3.0 : 0.5 * 9.8) * flightT * flightT;
  const dir = aimPt.sub(mz).normalize();
  const fl = U.gunFlashes && U.gunFlashes[g.wepIdx];
  if (fl) { fl.visible = true; fl.userData.t = g.wepIdx === 2 ? 0.14 : 0.07; fl.scale.setScalar(rnd(0.85, 1.35)); }
  if (g.wepIdx === 0) {
    // 25mm PAU-12 Brinealizer rapid gatling stream
    spawnBullet(mz.x, mz.y, mz.z, dir.x, dir.y, dir.z, spd, "brrt", 0.011);
    camState.shake = Math.min(camState.shake + 0.035, 0.35);
    if (C.mode === "game" && Math.random() < 0.16) C.addHeat(1);
  } else if (g.wepIdx === 1) {
    // 40mm L/60 Brinefors autocannon
    launchShell(mz, dir, { speed: spd, power: 1.15, scale: 1.35, dmg: 130, why: "GHOSTPICKLE 40MM THUMP!" });
    sfxBofors();
    camState.shake = Math.min(camState.shake + 0.18, 0.65);
  } else {
    // 105mm PM-102 Howitzer — earth-shattering heavy artillery!
    launchShell(mz, dir, { speed: spd, power: 2.6, scale: 2.4, dmg: 260, col: 0xffe49e, glow: 0xff7b29, why: "GHOSTPICKLE 105MM BIG DILL!" });
    sfxHowitzer();
    camState.shake = Math.min(camState.shake + 0.55, 1.2);
    C.emitSmoke(mz.x, mz.y, mz.z, 0.9, 3.2, 0.5, 0.75);
    if (C.mode === "game") C.toast("💥 105MM SHOT OUT — SPLASH INBOUND!", "gold");
  }
}

// =====================================================================
// TANK PHYSICS / WEAPONS
// =====================================================================
const TANK = { maxF: 19, maxR: 7, acc: 3.8, brake: 9, turnPivot: 0.95, turnMove: 0.62, trav: 0.8, elev: 0.45, elMin: -0.16, elMax: 0.35, half: 1.45 };
function gunWorld(out, dirOut) {
  tank.mesh.updateMatrixWorld(true);
  tank.mesh.userData.barrel.localToWorld(out.copy(tank.mesh.userData.muzzle));
  if (dirOut) { const b = tank.mesh.userData.barrel; b.getWorldQuaternion(_q1); dirOut.set(0, 0, 1).applyQuaternion(_q1); }
  return out;
}
function fireCannon() {
  if (myVeh() !== tank || tank.reload > 0) return;
  if (tank.ammo <= 0) { C.toast("OUT OF BRINE ROUNDS", "red"); return; }
  tank.ammo--; tank.reload = 3.0; tank.recoil = 1; tank.rpV -= 0.55;
  const p = gunWorld(V3()), d = V3(); gunWorld(V3(), d); launchShell(p, d);
  const U = tank.mesh.userData; U.flash.visible = true; U.flash.userData.t = 0.07; U.flash.rotation.z = rnd(0, 6);
  for (let i = 0; i < 26; i++) C.spawnQ(1, p.x, p.y, p.z, d.x * rnd(6, 30) + rnd(-3, 3), d.y * 20 + rnd(-2, 3), d.z * rnd(6, 30) + rnd(-3, 3), rnd(0.08, 0.22), rnd(0.8, 1.8), 1, rnd(0.6, 0.85), 0.3, 0, 4);
  for (let i = 0; i < 14; i++) C.spawnQ(0, p.x + d.x * 2, p.y, p.z + d.z * 2, d.x * rnd(4, 12) + rnd(-2, 2), rnd(0, 2), d.z * rnd(4, 12) + rnd(-2, 2), rnd(1.2, 2.4), rnd(1.2, 2.2), 0.6, 0.6, 0.6, -0.4, 1.4);
  // muzzle-blast dust kick around the hull
  const g = gY(tank.x, tank.z);
  for (let i = 0; i < 30; i++) { const a = rnd(0, 6.28), r = rnd(3, 7); C.spawnQ(0, tank.x + Math.cos(a) * r + d.x * 5, g + 0.3, tank.z + Math.sin(a) * r + d.z * 5, Math.cos(a) * rnd(3, 8), rnd(0.5, 2.5), Math.sin(a) * rnd(3, 8), rnd(1.2, 2.4), rnd(1.6, 2.8), 0.78, 0.68, 0.5, -0.2, 1.4); }
  flashLight.position.copy(p); flashLight.intensity = 45; flashLight.distance = 40;
  camState.shake += tank.sight ? 0.5 : 0.75; sfxTankGun();
  for (const q of peds) if (Math.hypot(q.x - tank.x, q.z - tank.z) < 60) { q.flee = Math.max(q.flee || 0, 9); q.pause = 0; }
  if (C.mode === "game") C.addHeat(6, "TANK CANNON FIRED!");
}
function updateTank(dt, active) {
  const t = tank, U = t.mesh.userData;
  let fwd = 0, turn = 0;
  if (active) { fwd = (keys.w ? 1 : 0) - (keys.s ? 1 : 0); turn = (keys.a ? 1 : 0) - (keys.d ? 1 : 0); }
  const target = fwd > 0 ? TANK.maxF : fwd < 0 ? -TANK.maxR : 0;
  const prev = t.speed;
  if (fwd !== 0 && Math.sign(target) === Math.sign(t.speed || target)) t.speed += clamp(target - t.speed, -TANK.acc * dt, TANK.acc * dt);
  else t.speed += clamp(-t.speed, -TANK.brake * dt, TANK.brake * dt);
  const pivot = Math.abs(t.speed) < 1.5;
  const tr = turn * (pivot ? TANK.turnPivot : TANK.turnMove * (1 - Math.abs(t.speed) / 40)) * (t.speed < -0.5 ? -1 : 1);
  t.turn = lerp(t.turn, tr, Math.min(1, dt * 4));
  t.h += t.turn * dt;
  const fx = Math.sin(t.h), fz = Math.cos(t.h);
  let nx = t.x + fx * t.speed * dt, nz = t.z + fz * t.speed * dt;
  // buildings / solids (three circles along the hull)
  let imp = 0;
  for (const off of [-2.3, 0, 2.3]) { const o = { x: nx + fx * off, z: nz + fz * off, y: t.y, vx: fx * t.speed, vz: fz * t.speed }; const i0 = C.collideCircle(o, o.x, o.z, 2.0, 0); if (i0 > 0) { nx += o.x - (nx + fx * off); nz += o.z - (nz + fz * off); imp = Math.max(imp, i0); } }
  if (imp > 2) { t.speed *= 0.3; camState.shake += Math.min(0.5, imp / 30); C.sfxCrash(imp); C.emitSparks(nx + fx * 3.6, t.y + 1, nz + fz * 3.6, 10); }
  t.x = nx; t.z = nz; t.vx = fx * t.speed; t.vz = fz * t.speed;
  // terrain follow: pitch/roll from ground samples + sprung hull bob/squat
  const gF = gY(t.x + fx * 3.4, t.z + fz * 3.4), gB = gY(t.x - fx * 3.4, t.z - fz * 3.4), gL = gY(t.x + fz * 1.6, t.z - fx * 1.6), gR = gY(t.x - fz * 1.6, t.z + fx * 1.6);
  t.y = lerp(t.y, (gF + gB + gL + gR) / 4, Math.min(1, dt * 10));
  t.pitch = lerp(t.pitch, -Math.atan2(gF - gB, 6.8), Math.min(1, dt * 8)); t.roll = lerp(t.roll, Math.atan2(gL - gR, 3.2), Math.min(1, dt * 8));
  const accel = (t.speed - prev) / Math.max(dt, 1e-3);
  t.rpV += (-t.rp * 60 - t.rpV * 9 - accel * 0.012) * dt; t.rp += t.rpV * dt; // hull squat / recoil rock
  t.bobV += (-t.bob * 90 - t.bobV * 10 + (Math.random() - 0.5) * Math.abs(t.speed) * 1.4) * dt; t.bob += t.bobV * dt;
  t.mesh.position.set(t.x, t.y, t.z); t.mesh.rotation.set(t.pitch, t.h, t.roll, "YXZ");
  U.hull.position.y = t.bob * 0.6; U.hull.rotation.x = t.rp;
  // tracks & wheels
  const dL = (t.speed - t.turn * TANK.half) * dt, dR = (t.speed + t.turn * TANK.half) * dt; // left = +x
  t.distL += dL; t.distR += dR;
  U.trackMats[1].map.offset.y = -t.distL / 0.32 % 1; U.trackMats[0].map.offset.y = -t.distR / 0.32 % 1;
  U.wheels.forEach((w, i) => { const left = w.position.x > 0, r = w.userData.r || 0.4; w.rotation.x += (left ? dL : dR) / r; if (!w.userData.r) w.position.y = w.userData.base + Math.sin(t.distL * 2.1 + i * 1.7) * 0.025 * clamp(Math.abs(t.speed) / 8, 0, 1); });
  for (const a of U.antennas) { a.rotation.x = lerp(a.rotation.x, clamp(accel * 0.03 + t.rpV * 0.3, -0.4, 0.4), Math.min(1, dt * 6)); a.rotation.z = Math.sin(C.gameTime * 6 + a.position.x) * 0.03 * Math.abs(t.speed) / 10; }
  // turret / gun aim (independent of hull, traverse + elevation limits)
  if (active) {
    const sens = t.sight ? 0.0007 : 0.0024;
    t.aimYaw -= MK.mx * sens; t.aimPitch = clamp(t.aimPitch - MK.my * sens * 0.85, -0.25, 0.4);
    const ay = (keys.arrowleft ? 1 : 0) - (keys.arrowright ? 1 : 0), ap = (keys.arrowup ? 1 : 0) - (keys.arrowdown ? 1 : 0);
    t.aimYaw += ay * dt * (t.sight ? 0.35 : 1.2); t.aimPitch = clamp(t.aimPitch + ap * dt * (t.sight ? 0.2 : 0.5), -0.25, 0.4);
  }
  const relT = wrapA(t.aimYaw - t.h);
  t.tYaw += clamp(wrapA(relT - t.tYaw), -TANK.trav * dt, TANK.trav * dt);
  const hullSlope = -t.pitch * Math.cos(t.tYaw) + t.roll * Math.sin(t.tYaw);
  const elT = clamp(t.aimPitch + (t.sight ? 0 : 0.05) - hullSlope, TANK.elMin, TANK.elMax);
  t.gunEl += clamp(elT - t.gunEl, -TANK.elev * dt, TANK.elev * dt);
  U.turret.rotation.y = t.tYaw; U.gun.rotation.x = -t.gunEl;
  t.recoil = Math.max(0, t.recoil - dt * 2.2); U.barrel.position.z = -0.55 * Math.pow(t.recoil, 0.6);
  if (U.flash.visible) { U.flash.userData.t -= dt; U.flash.scale.setScalar(0.8 + Math.random() * 0.5); if (U.flash.userData.t <= 0) U.flash.visible = false; }
  t.reload = Math.max(0, t.reload - dt);
  // coax MG
  t.mgCd -= dt; U.cflash.visible = false;
  if (active && (MK.rmb || MK.f) && t.mg > 0 && t.mgCd <= 0) {
    t.mgCd = 1 / 13; t.mg--; t.mesh.updateMatrixWorld(true);
    const p = U.gun.localToWorld(V3().copy(U.coax)), d = V3(); U.gun.getWorldQuaternion(_q1); d.set(0, 0, 1).applyQuaternion(_q1);
    spawnBullet(p.x, p.y, p.z, d.x, d.y, d.z, 380, "mg", 0.012); U.cflash.visible = true; U.cflash.scale.setScalar(rnd(0.7, 1.3));
    if (C.mode === "game" && Math.random() < 0.1) C.addHeat(1);
  }
  // crush cars, bowl over people, flatten props
  const sp = Math.abs(t.speed), cs = Math.cos(t.h), sn = Math.sin(t.h);
  for (const c of traffic.concat(cops)) {
    if (c.off) continue; const dx = c.x - t.x, dz = c.z - t.z; if (dx * dx + dz * dz > 80) continue;
    const lz = dx * sn + dz * cs, lx = dx * cs - dz * sn;
    if (Math.abs(lx) < 2.9 && Math.abs(lz) < 5.6) {
      if (sp > 1.2 && Math.abs(lz) < 4.6) crushCar(c);
      else { const push = (2.9 - Math.abs(lx)) * Math.sign(lx || 1); c.x += cs * push * 0.3; c.z -= sn * push * 0.3; }
      t.speed *= 0.985;
    }
  }
  for (const rt of ARMY.tanks) {
    if (rt.dead) continue;
    const dx = rt.x - t.x, dz = rt.z - t.z, d = Math.hypot(dx, dz);
    if (d < 5.6 && d > 0.01) {
      const nx = dx / d, nz = dz / d, pen = 5.6 - d;
      rt.x += nx * pen * 0.7; rt.z += nz * pen * 0.7;
      if (sp > 2.5) { damageArmyTank(rt, sp * 6.5); C.emitSparks((t.x + rt.x) / 2, t.y + 1.2, (t.z + rt.z) / 2, 16); C.sfxCrash(16); t.speed *= 0.75; }
    }
  }
  if (sp > 0.8) for (const p of peds) {
    if (p.state === "dead" || p.state === "tumble" || p.state === "slip") continue; const dx = p.x - t.x, dz = p.z - t.z; const d2 = dx * dx + dz * dz; if (d2 > 60) { if (d2 < 900 && sp > 4) { p.flee = Math.max(p.flee || 0, 5); p.pause = 0; } continue; }
    const lz = dx * sn + dz * cs, lx = dx * cs - dz * sn;
    if (Math.abs(lx) < 2.4 && Math.abs(lz) < 4.6) { C.knockPed(p, cs * Math.sign(lx || 1) * 7 + fx * t.speed, -sn * Math.sign(lx || 1) * 7 + fz * t.speed, 5, "tumble"); popText(p.x, p.y + 2, p.z, pick(["BOING!", "WHOOPS!", "OOF!"]), "#7dd3fc"); if (C.mode === "game") C.addHeat(4); }
  }
  if (sp > 0.8) for (const pr of PROPS) { const dx = pr.x - t.x, dz = pr.z - t.z; if (dx * dx + dz * dz < 12 && Math.abs((pr.y || 0) - t.y) < 2) C.hitProp(pr, fx * sp * 0.8 + rnd(-2, 2), 4 + sp * 0.2, fz * sp * 0.8 + rnd(-2, 2)); }
  // dust from the tracks + exhaust haze
  if (sp > 4 && Math.random() < dt * 14) { const s = Math.random() < 0.5 ? -1 : 1; C.spawnQ(0, t.x - fx * 3.8 + fz * s * 1.45, t.y + 0.3, t.z - fz * 3.8 - fx * s * 1.45, -fx * 2 + rnd(-1, 1), rnd(0.4, 1.4), -fz * 2 + rnd(-1, 1), rnd(1.2, 2.2), rnd(1.2, 2.0), 0.76, 0.66, 0.5, -0.2, 1.2); }
  if (active && Math.random() < dt * (3 + Math.abs(accel) * 2)) C.emitSmoke(t.x - fx * 4.1, t.y + 1.4, t.z - fz * 4.1, 0.12, 0.9, 0.3, 0.55);
}
function tankCamera(dt) {
  const t = tank, U = t.mesh.userData;
  if (t.sight) {
    t.mesh.updateMatrixWorld(true);
    const p = U.turret.localToWorld(V3().copy(U.sightPos)); const d = V3(); U.gun.getWorldQuaternion(_q1); d.set(0, 0, 1).applyQuaternion(_q1);
    return [p.x, p.y, p.z, p.x + d.x * 100, p.y + d.y * 100, p.z + d.z * 100, 18];
  }
  const ay = t.aimYaw, ap = t.aimPitch, cx = t.x, cy = t.y + 3.2, cz = t.z;
  let px = cx - Math.sin(ay) * 13 * Math.cos(ap * 0.6), pz = cz - Math.cos(ay) * 13 * Math.cos(ap * 0.6), py = cy + 3.2 - ap * 8;
  py = Math.max(py, gY(px, pz) + 1.2);
  return [px, py, pz, cx + Math.sin(ay) * 20, cy + 0.8 + Math.sin(ap) * 20, cz + Math.cos(ay) * 20, 58];
}

// =====================================================================
// AIRCRAFT FLIGHT MODEL (Fly-By-Wire, Airbrakes, Auto-Land, Easy Landings)
// =====================================================================
function bestRunway(v) {
  let best = RUNWAYS[0], bestScore = Infinity;
  for (const rw of RUNWAYS) {
    const rdx = Math.sin(rw.h), rdz = Math.cos(rw.h);
    const d = Math.hypot(rw.x0 - v.x, rw.z0 - v.z);
    const along = (v.x - rw.x0) * rdx + (v.z - rw.z0) * rdz;
    const hDiff = Math.abs(wrapA(v.h - rw.h));
    const score = d + hDiff * 160 + (along > 90 ? 380 : 0) + (v === jet ? rw.pref : rw.pref * 0.2);
    if (score < bestScore) { bestScore = score; best = rw; }
  }
  return best;
}
function toggleAutoLand(v, force) {
  if (!v || v.mil !== "air") return;
  const want = force != null ? !!force : !v.autoLand;
  if (want && v.onGround && v.vel.length() < 3) { C.toast("🛬 ALREADY PARKED ON THE GROUND", "gold"); return; }
  v.autoLand = want;
  if (want) {
    v.landRw = bestRunway(v);
    v.landPhase = v.onGround ? "ROLLOUT" : "APPROACH";
    v.abOn = false;
    C.toast("🛬 AUTO-LAND ENGAGED · " + v.landRw.id + " · [L] OR STEER TO OVERRIDE", "gold");
  } else {
    v.landPhase = "";
    C.toast("✋ MANUAL FLIGHT CONTROL", "gold");
  }
}
function poseAir(v) {
  v.mesh.position.set(v.x, v.y, v.z); v.mesh.quaternion.copy(v.q);
  const f = fwdOf(v, _v1); v.h = Math.atan2(f.x, f.z); _e.setFromQuaternion(v.q, "YXZ"); v.pitch = _e.x; v.roll = _e.z;
}
function resetAir(v) {
  const h = v.home; v.x = h.x; v.z = h.z; v.y = h.y != null ? h.y : gY(h.x, h.z); v.q.setFromEuler(new THREE.Euler(0, h.h, 0, "YXZ")); v.vel.set(0, 0, 0);
  v.throttle = 0; v.abOn = false; v.wasAb = false; v.gear = 1; v.gearT = 1; v.brake = 0; v.brakeT = 0; v.flapT = 0; v.squat = 0; v.squatV = 0;
  v.autoLand = false; v.landRw = null; v.landPhase = ""; v.autoGearCd = 0;
  v.onGround = true; v.groundPitch = 0; v.hp = v.P.hp; v.abandoned = false; v.mesh.visible = true; v.lock = null;
  v.ammoGun = v === jet ? 480 : v === f14 ? 675 : v === hog ? 1350 : v === darkstar ? 600 : v === sr71 ? 0 : 1800; v.ammoMsl = v === jet ? 8 : v === f14 ? 6 : 0; v.ammoRkt = v === hog ? 38 : 0; v.ammoBomb = v === hog ? 6 : 0;
  v.ammo25 = 1800; v.ammo40 = 120; v.ammo105 = 40; v.wepCd = 0; v.orbit = false; v.gunner = false;
  v.scramjet = false; v.reconCd = 0; v.sweepT = 0;
  v.flares = v === gunship ? 120 : 60; v.wasSuper = false;
  poseAir(v);
}
function crashAir(v, why) {
  if (v.wreckT > 0) return;
  const piloted = EXP.veh === v;
  v.autoLand = false; v.landPhase = ""; v.orbit = false; v.gunner = false; v.scramjet = false;
  boom(v.x, v.y + 1, v.z, 2.2, { src: piloted ? "me" : "none", why: "AIRCRAFT CRASH!" });
  for (let i = 0; i < 40; i++) C.spawnQ(0, v.x, v.y + 1, v.z, rnd(-14, 14), rnd(4, 18), rnd(-14, 14), rnd(2, 4), rnd(1.5, 3.5), 0.2, 0.2, 0.2, -0.5, 0.8);
  v.mesh.visible = false; v.wreckT = 5; v.vel.set(0, 0, 0);
  if (piloted) {
    const ex = v.x, ez = v.z;
    C.exitVehicle(true); D.x = ex + rnd(-6, 6); D.z = ez + rnd(-6, 6); D.y = gY(D.x, D.z) + 22; D.vy = 4; D.air = true;
    C.toast("🪂 EJECTED! " + (why || "DILLY BOUNCES OFF A CACTUS"), "red");
    popText(D.x, D.y, D.z, "EJECT-O-SEAT!", "#facc15");
  }
}
function emitTireSmoke(v, count = 10) {
  const offs = v === jet ? [-1.45, 1.45] : v === f14 ? [-2.15, 2.15] : v === gunship ? [-2.05, 2.05] : v === sr71 ? [-3.15, 3.15] : v === darkstar ? [-2.6, 2.6] : [-2.3, 2.3];
  for (const sx of offs) {
    const p = worldPt(v, sx, 0.25, (v === jet || v === f14) ? -1.3 : v === gunship ? -1.0 : (v === sr71 || v === darkstar) ? -2.7 : 0.9);
    for (let i = 0; i < count; i++) {
      C.spawnQ(0, p.x + rnd(-0.3, 0.3), gY(p.x, p.z) + 0.25, p.z + rnd(-0.3, 0.3), rnd(-2.2, 2.2), rnd(0.6, 2.4), rnd(-2.2, 2.2), rnd(0.8, 1.6), rnd(0.9, 1.9), 0.92, 0.93, 0.95, -0.4, 1.2);
    }
  }
}
function updateAir(v, dt, active) {
  const P = v.P, U = v.mesh.userData;
  if (v.wreckT > 0) { v.wreckT -= dt; if (v.wreckT <= 0) { resetAir(v); } return; }
  if (!active && !v.abandoned && v.onGround && v.vel.lengthSq() < 0.01) { animAir(v, dt, false); return; }
  const k = keys;
  v.autoGearCd = Math.max(0, (v.autoGearCd || 0) - dt);
  // --- AC-130J Pylon-Orbit Autopilot + Stabilized FLIR Gunner Aiming ---
  if (v === gunship && v.orbit) {
    v.wepCd = Math.max(0, (v.wepCd || 0) - dt);
    v.gear = 0; v.gearT = Math.max(0, v.gearT - dt * 1.4);
    v.throttle = 0.72; v.abOn = false; v.brakeT = 0; v.flapT = 0.12;
    const orbSpd = 44, omega = orbSpd / v.orbitR;
    v.orbitAng -= omega * dt; // counter-clockwise so port (+X) cannons point straight into the orbit center!
    const targetX = v.orbitCx + Math.cos(v.orbitAng) * v.orbitR;
    const targetZ = v.orbitCz + Math.sin(v.orbitAng) * v.orbitR;
    const targetY = Math.max(gY(v.orbitCx, v.orbitCz), gY(targetX, targetZ)) + v.orbitAlt;
    v.x = lerp(v.x, targetX, Math.min(1, dt * 3.5));
    v.z = lerp(v.z, targetZ, Math.min(1, dt * 3.5));
    v.y = lerp(v.y, targetY, Math.min(1, dt * 2.2));
    const vx = Math.sin(v.orbitAng) * orbSpd, vz = -Math.cos(v.orbitAng) * orbSpd;
    v.vel.set(vx, 0, vz);
    const h = Math.atan2(vx, vz);
    v.q.setFromEuler(new THREE.Euler(0.02, h, -0.36, "YXZ")); // steady 21-deg left-wing-down pylon bank!
    v.ctl.p = 0; v.ctl.r = -0.25; v.ctl.y = 0;
    if (active) {
      // Pan stabilized FLIR ground crosshair relative to current camera heading (mouse OR WASD/Arrows)
      const zoomScale = [1.0, 0.52, 0.24][v.zoomIdx];
      const panSpd = 125 * zoomScale;
      const dxLook = v.gunAimX - v.x, dzLook = v.gunAimZ - v.z;
      const lLen = Math.hypot(dxLook, dzLook) || 1;
      const fwdX = dxLook / lLen, fwdZ = dzLook / lLen;
      const rgtX = -fwdZ, rgtZ = fwdX;
      const inR = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0);
      const inF = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0);
      const mR = MK.mx * 0.42 * zoomScale, mF = -MK.my * 0.42 * zoomScale;
      v.gunAimX += (rgtX * (inR * panSpd * dt + mR) + fwdX * (inF * panSpd * dt + mF));
      v.gunAimZ += (rgtZ * (inR * panSpd * dt + mR) + fwdZ * (inF * panSpd * dt + mF));
      // Orbit center gently drifts along if gunner pans far away so you can sweep the entire map!
      const offD = Math.hypot(v.gunAimX - v.orbitCx, v.gunAimZ - v.orbitCz);
      if (offD > 55) {
        const pull = Math.min(1, dt * 0.65);
        v.orbitCx = lerp(v.orbitCx, v.gunAimX, pull);
        v.orbitCz = lerp(v.orbitCz, v.gunAimZ, pull);
      }
      if (MK.lmb || MK.f || MK.space) fireGunship();
    }
    animAir(v, dt, active);
    return;
  }
  let thrIn = 0, pIn = 0, rIn = 0, yIn = 0, steer = 0, brakeCmd = 0;
  let climbIn = 0, diveIn = 0, altClimb = 0, altDive = 0, aeroPitch = 0;
  let manualOverride = false;
  if (active) {
    thrIn = (k.w ? 1 : 0) - (k.s ? 1 : 0);
    altClimb = MK.space ? 1 : 0;
    altDive = (MK.ctrl || k.control || (v !== hog && v !== gunship && MK.q)) ? 1 : 0;
    aeroPitch = (k.arrowdown ? 1 : 0) - (k.arrowup ? 1 : 0) - MK.my * 0.008;
    climbIn = (altClimb || k.arrowdown) ? 1 : 0;
    diveIn = (altDive || k.arrowup) ? 1 : 0;
    pIn = altClimb - altDive + aeroPitch;
    rIn = (k.d ? 1 : 0) - (k.a ? 1 : 0) + MK.mx * 0.007;
    yIn = (k.arrowleft ? 1 : 0) - (k.arrowright ? 1 : 0);
    steer = (k.a ? 1 : 0) - (k.d ? 1 : 0) + yIn;
    pIn = clamp(pIn, -1, 1); rIn = clamp(rIn, -1, 1);
    manualOverride = Math.abs(pIn) > 0.25 || Math.abs(rIn) > 0.25 || !!k.shift || diveIn > 0;
    if (v.autoLand && manualOverride) { v.autoLand = false; v.landPhase = ""; C.toast("✋ MANUAL CONTROL", "gold"); }
    if (!v.autoLand) {
      if (v.onGround && (k.s || MK.b)) v.throttle = Math.max(0, v.throttle - dt * 3.4);
      else if (!v.onGround && k.s && !MK.b && v.gearT < 0.4) v.throttle = Math.max(0.18, v.throttle - dt * 1.15);
      else v.throttle = clamp(v.throttle + thrIn * dt * 1.15, 0, 1);
      v.abOn = !!k.shift && (v.throttle > 0.05 || k.w || !v.onGround);
      if (v.abOn) v.throttle = Math.min(1, v.throttle + dt * 2.6);
      brakeCmd = MK.b ? 1 : (k.s ? (v.onGround ? 1 : (v.gearT > 0.4 ? 0.85 : 0.65)) : 0);
    }
  } else {
    v.throttle = Math.max(0, v.throttle - dt * 0.45); v.abOn = false; brakeCmd = v.onGround ? 1 : 0;
  }
  v.altMode = (active && !v.onGround && !v.autoLand) ? (diveIn && !climbIn ? "DIVE" : climbIn && !diveIn ? "CLIMB" : "HOLD") : "";

  // Afterburner ignition punch
  if (active && v.abOn && !v.wasAb) {
    sfxAbIgnite();
    camState.shake += v === jet ? 0.28 : 0.14;
  }
  v.wasAb = v.abOn;

  const f = fwdOf(v, V3()), up = upOf(v, V3()), left = leftOf(v, V3());
  let sp = v.vel.length();
  const g0 = gY(v.x, v.z);
  const agl0 = Math.max(0, v.y - g0);
  _e.setFromQuaternion(v.q, "YXZ");
  const curPitchUp = -_e.x, curBank = _e.z;

  // --- Auto-Land Autopilot (guides smoothly to nearest runway, flares, touches down, and stops) ---
  if (active && v.autoLand) {
    const rw = v.landRw || (v.landRw = bestRunway(v));
    const rdx = Math.sin(rw.h), rdz = Math.cos(rw.h);
    const along = (v.x - rw.x0) * rdx + (v.z - rw.z0) * rdz;
    const cross = (v.x - rw.x0) * rdz - (v.z - rw.z0) * rdx;
    v.abOn = false;
    if (v.onGround) {
      v.landPhase = "ROLLOUT";
      v.throttle = 0; brakeCmd = 1;
      const aimX = rw.x0 + rdx * Math.min(rw.len, along + 120), aimZ = rw.z0 + rdz * Math.min(rw.len, along + 120);
      const hErr = wrapA(Math.atan2(aimX - v.x, aimZ - v.z) - v.h);
      steer = clamp(hErr * 2.5, -1, 1);
      if (sp < 1.2) {
        v.vel.set(0, 0, 0); v.autoLand = false; v.landPhase = "";
        C.toast("🛬 AUTO-LAND COMPLETE · " + rw.id + " · REARMED!", "gold");
      }
    } else {
      const hAlign = Math.abs(wrapA(v.h - rw.h));
      const onFinal = along < rw.len * 0.65 && along > -950 && Math.abs(cross) < 120 && hAlign < 1.1;
      let tx, ty, tz, wantSp;
      const aheadG = Math.max(gY(v.x + f.x * 65, v.z + f.z * 65), gY(v.x + f.x * 130, v.z + f.z * 130));
      const obsAhead = along < -90 && (C.solidAt(v.x + f.x * 75, v.z + f.z * 75) || C.solidAt(v.x + f.x * 135, v.z + f.z * 135));
      if (!onFinal) {
        v.landPhase = "APPROACH";
        const backDist = Math.hypot(v.x - (rw.x0 - rdx * 460), v.z - (rw.z0 - rdz * 460)) < 170 ? 230 : 460;
        tx = clamp(rw.x0 - rdx * backDist, -1720, 2180); tz = clamp(rw.z0 - rdz * backDist, -1820, 2320);
        ty = Math.max(rw.y + (backDist > 300 ? 58 : 30), aheadG + (obsAhead ? 36 : 20), gY(tx, tz) + 26);
        wantSp = P.approach * 1.4;
      } else {
        const tdAlong = clamp(along + 185, 45, rw.len - 15);
        tx = rw.x0 + rdx * tdAlong; tz = rw.z0 + rdz * tdAlong;
        const distToTd = Math.max(0, 75 - along);
        ty = rw.y + clamp(distToTd * 0.12, -1.2, 72);
        if (along < -95) ty = Math.max(ty, aheadG + (obsAhead ? 34 : 12));
        wantSp = P.approach * (agl0 < 12 ? 0.82 : 0.96);
        if (!v.gear) { v.gear = 1; sfxGear(); }
        v.landPhase = (agl0 < 8 && along > -25 && !obsAhead) ? "FLARE" : "FINAL";
      }
      const horizD = Math.max(15, Math.hypot(tx - v.x, tz - v.z));
      const wantH = Math.atan2(tx - v.x, tz - v.z);
      const hErr = wrapA(wantH - v.h);
      const maxBank = v.landPhase === "FLARE" ? 0.04 : (v.landPhase === "FINAL" ? 0.34 : 0.56);
      const wantBank = clamp(-hErr * 1.2, -maxBank, maxBank);
      const pitchD = v.landPhase === "FINAL" ? Math.max(55, 95 - along) : horizD;
      const pitchTargetY = (v.landPhase === "FINAL" && along > -95) ? (rw.y - 1.0) : ty;
      const wantPitch = v.landPhase === "FLARE" ? -0.06 : clamp(Math.atan2(pitchTargetY - v.y, pitchD), -0.26, 0.28);
      rIn = clamp((wantBank - curBank) * 2.5, -0.85, 0.85);
      pIn = clamp((wantPitch - curPitchUp) * 3.0, -0.85, 0.85);
      yIn = clamp(hErr * 1.2, -0.7, 0.7);
      if (v.landPhase === "FLARE") {
        v.throttle = Math.max(0, v.throttle - dt * 3.0);
        brakeCmd = sp > P.approach * 0.78 ? 0.85 : 0.35;
      } else {
        const spErr = wantSp - sp;
        if (spErr > 1.5) { v.throttle = clamp(v.throttle + dt * 1.1, 0, 0.88); brakeCmd = 0; }
        else if (spErr < -3) { v.throttle = Math.max(0, v.throttle - dt * 1.4); brakeCmd = clamp((-spErr - 3) / 18, 0, 1); }
        else { v.throttle = lerp(v.throttle, 0.34, Math.min(1, dt * 2)); brakeCmd = 0; }
      }
    }
  }

  v.brake = brakeCmd;
  v.brakeT = lerp(v.brakeT, brakeCmd, Math.min(1, dt * 7));
  v.ctl.p = lerp(v.ctl.p, pIn, Math.min(1, dt * 10));
  v.ctl.r = lerp(v.ctl.r, rIn, Math.min(1, dt * 10));
  v.ctl.y = lerp(v.ctl.y, yIn, Math.min(1, dt * 8));
  v.gearT += clamp(v.gear - v.gearT, -dt / 1.25, dt / 1.25);
  const wantFlap = (!v.onGround && (v.gearT > 0.35 || sp < P.approach * 1.25)) ? 1 : (v.onGround && v.throttle > 0.3 ? 0.55 : 0);
  v.flapT = lerp(v.flapT, wantFlap, Math.min(1, dt * 4));
  // Suspension strut spring recovery
  v.squatV += (-v.squat * 55 - v.squatV * 9) * dt;
  v.squat = clamp(v.squat + v.squatV * dt, -0.08, 0.45);

  const thrust = v.throttle * (v.abOn ? P.ab : P.thr);
  if (v.onGround) {
    // --- taxi / takeoff roll / landing rollout ---
    const fl = V3(f.x, 0, f.z).normalize();
    let s = v.vel.dot(fl);
    const groundBraking = active && (k.s || MK.b || v.autoLand);
    if (groundBraking && s <= 0.6 && active && k.s && !v.autoLand) {
      // Smooth reverse pushback so you can back out of hangars or reposition easily
      s = Math.max(-7.5, s - 6.5 * dt);
    } else {
      const onDeck = v.y > 12.5 && v.x > -380 && v.x < -140 && Math.abs(v.z - 690) < 28;
      const catBoost = onDeck && active && (v.throttle > 0.72 || v.abOn) && !groundBraking && s < P.rotate * 1.35;
      if (catBoost) {
        s += (thrust + 66) * dt;
        if (Math.random() < 0.85) C.emitSmoke(v.x, v.y + 0.4, v.z, 0.55, 2.2, 0.4, 0.95);
        if (!v.catShot) { v.catShot = true; sfxAbIgnite(); camState.shake += 0.35; C.toast("💨 DNS GHERKIN STEAM CATAPULT SHOT!", "gold"); }
      } else {
        if (s < 5) v.catShot = false;
        s += thrust * dt;
      }
      const decel = 0.45 + (groundBraking ? P.gBrake : 0);
      s -= Math.sign(s) * Math.min(Math.abs(s), decel * dt);
      s -= (P.drag + P.brakeDrag * v.brakeT) * s * Math.abs(s) * dt;
    }
    const h0 = Math.atan2(f.x, f.z);
    const lowSpdTurn = clamp(Math.abs(s) / 2.2, 0.25, 1);
    const steerRate = steer * 1.15 * clamp(1.35 - Math.abs(s) / 48, 0.16, 1) * lowSpdTurn * (s < -0.2 ? -1 : 1);
    const h1 = h0 + steerRate * dt;
    // Easy takeoff rotation: Space/ArrowDown rotates at P.rotate*0.8, and auto-rotate helps once well above rotation speed!
    const autoRot = active && v.throttle > 0.55 && s > P.rotate * 1.14 && !groundBraking;
    if (s > P.rotate * 0.78 && (pIn > 0.15 || autoRot)) {
      v.groundPitch = Math.min(0.24, v.groundPitch + dt * (autoRot ? 0.28 : 0.45 * Math.max(0.4, pIn)));
    } else {
      v.groundPitch = Math.max(0, v.groundPitch - dt * 0.55);
    }
    v.q.setFromEuler(_e.set(-v.groundPitch, h1, 0, "YXZ"));
    fwdOf(v, f);
    v.vel.set(Math.sin(h1) * s, 0, Math.cos(h1) * s);
    v.x += v.vel.x * dt; v.z += v.vel.z * dt;
    const prevY = v.y, nextG = gY(v.x, v.z);
    if (prevY > 10 && nextG < prevY - 4 && s > 22) {
      // Clean launch off the DNS Gherkin carrier bow!
      v.onGround = false; v.catShot = false;
      v.q.setFromEuler(_e.set(-0.14, h1, 0, "YXZ"));
      fwdOf(v, f);
      v.vel.copy(f).multiplyScalar(Math.max(s, P.rotate * 1.15)); v.vel.y = Math.max(v.vel.y, 8.2);
      C.toast("🛫 LAUNCHED OFF DNS GHERKIN PCV-69!", "gold");
    } else {
      v.y = nextG;
    }
    if (C.solidAt(v.x, v.z) && Math.abs(s) > 2.5) {
      if (Math.abs(s) > 34) { crashAir(v, "TAXIED INTO A BUILDING"); return; }
      v.x -= v.vel.x * dt * 2.2; v.z -= v.vel.z * dt * 2.2; v.vel.multiplyScalar(-0.25); C.sfxCrash(6); C.emitSparks(v.x, v.y + 1, v.z, 8);
    }
    if (s > P.rotate && v.groundPitch > 0.045) {
      v.onGround = false;
      const liftPitch = Math.max(v.groundPitch, 0.14);
      v.q.setFromEuler(_e.set(-liftPitch, h1, 0, "YXZ"));
      fwdOf(v, f);
      v.vel.copy(f).multiplyScalar(s); v.vel.y = Math.max(v.vel.y, 8.5); v.y += 0.2;
      C.toast("🛫 WHEELS UP — " + v.name + " · [G] GEAR · [L] AUTO-LAND", "gold");
    }
    if (v.gearT < 0.4) { v.gear = 1; v.gearT = 1; }
    for (const c of traffic.concat(cops)) if (!c.off && Math.hypot(c.x - v.x, c.z - v.z) < 4.5 && Math.abs(s) > 6) yeetCar(c, f.x, f.z, 0.5);
    v.gPull = 1; v.stall = false; v.gcas = false;
  } else {
    // --- Smart Fly-By-Wire (FBW) Flight ---
    const effStall = P.stall * (1 - v.flapT * 0.18);
    const liftF = clamp((sp - effStall * 0.45) / (effStall * 0.55), 0.12, 1);
    const auth = clamp(sp / P.auth, 0.40, 1) * (sp > 260 ? 0.88 : 1);

    // Snappy auto-leveling bank & governed climb/dive pitch stability (Arrows/Mouse still allow full 360° aerobatic loops!)
    let rCmd = v.ctl.r;
    if (active && !v.autoLand && Math.abs(rIn) < 0.04 && Math.abs(curPitchUp) < 1.32) {
      rCmd = clamp(-curBank * 2.85, -1.0, 1.0);
    }
    let pCmd = v.ctl.p;
    if (active && !v.autoLand && Math.abs(aeroPitch) < 0.04 && up.y > 0.12 && liftF > 0.40) {
      if (altDive && !altClimb) {
        // Controlled smooth descent (-25° for fighters, -18° for gunship) — never violently pitches into -7G plummet
        const wantDive = v === gunship ? -0.32 : -0.44;
        pCmd = clamp((wantDive - curPitchUp) * 2.2, -0.52, 0.45);
      } else if (altClimb && !altDive) {
        // Commanding smooth climb (+32° for fighters, +20° for gunship) — never accidentally flips inverted
        const wantClimb = v === gunship ? 0.35 : 0.56;
        pCmd = clamp((wantClimb - curPitchUp) * 2.4, -0.35, 0.72);
      } else if (Math.abs(pIn) < 0.04 && Math.abs(curPitchUp) < 1.38) {
        // Instant smooth auto-level recovery back to horizon when Space/Ctrl are released
        const targetPitch = (v.gearT > 0.5 && (v.throttle < 0.18 || v.brakeT > 0.3)) ? -0.055 : (v.throttle > 0.78 && agl0 < 30 ? 0.08 : 0.0);
        pCmd = clamp((targetPitch - curPitchUp) * 2.45, -0.78, 0.78);
      }
    }
    // Auto-GCAS terrain-avoidance pullout cushion when diving low with gear up (disabled when gear is down for clean landings!)
    const sinkRate = Math.max(0, -v.vel.y);
    const gcasAlt = Math.max(20, 14 + sinkRate * 1.25);
    let pulloutActive = false;
    if (active && !v.autoLand && v.gearT < 0.35 && agl0 < gcasAlt && (curPitchUp < -0.05 || sinkRate > 7)) {
      const prox = clamp((gcasAlt - agl0) / Math.max(12, gcasAlt * 0.65), 0, 1);
      if (pCmd < 0) pCmd *= (1 - prox * 0.95);
      if (agl0 < gcasAlt * 0.72) { pCmd = Math.max(pCmd, prox * 0.85); pulloutActive = true; }
    }
    v.gcas = pulloutActive;

    let pr = pCmd * P.pitch * auth;
    const gMax = (P.gLim * 9.8) / Math.max(sp, 1); pr = clamp(pr, -gMax * 0.85, gMax);
    v.gPull = 1 + (pr * sp) / 9.8;
    _q1.setFromAxisAngle(AXX, -pr * dt); v.q.multiply(_q1);
    _q1.setFromAxisAngle(AXZ, rCmd * P.roll * auth * dt); v.q.multiply(_q1);
    const yawCtrl = v.ctl.y - (active && !v.autoLand && Math.abs(rIn) > 0.05 ? v.ctl.r * 0.24 : 0);
    _q1.setFromAxisAngle(AXY, yawCtrl * P.yaw * auth * dt); v.q.multiply(_q1);
    // Smooth coordinated bank-to-turn yaw (carves crisp fighter turns when rolling with A/D)
    leftOf(v, left);
    const turnGain = (v === jet || v === f14) ? 1.24 : 1.08;
    const yawW = -left.y * turnGain * liftF * clamp(sp / 50, 0.42, 1.45);
    _q1.setFromAxisAngle(AXY, yawW * dt); v.q.premultiply(_q1);
    v.q.normalize(); fwdOf(v, f); upOf(v, up);

    // Thrust, airbrakes, flaps drag, lift + turn-lift compensation
    v.vel.addScaledVector(f, thrust * dt);
    const dragK = P.drag + P.gearDrag * v.gearT + P.brakeDrag * v.brakeT + 0.00035 * v.flapT;
    const drag = dragK * sp * sp;
    if (sp > 0.1) v.vel.addScaledVector(v.vel, -drag / sp * dt);
    const bankComp = active && !v.autoLand && Math.abs(pIn) < 0.04 ? Math.abs(Math.sin(curBank)) * 2.2 * liftF : 0;
    const wingLift = (9.8 + bankComp) * liftF * clamp(Math.max(0, up.y) * 1.35 + (1 - Math.abs(up.y)) * 0.35, 0, 1.08);
    v.vel.y += (wingLift - 9.8) * dt;
    // Direct responsive climb / reduce-altitude assist when holding Space or Ctrl
    if (active && !v.autoLand && !pulloutActive && liftF > 0.35) {
      if (diveIn && !climbIn) {
        const diveRate = v === gunship ? 12 : 16;
        v.vel.y = Math.max(v.vel.y - diveRate * dt, -Math.max(24, sp * 0.46));
      } else if (climbIn && !diveIn) {
        const climbRate = v === gunship ? 12 : 16;
        v.vel.y = Math.min(v.vel.y + climbRate * dt, Math.max(26, sp * 0.56));
      }
    }
    // Crisp level-flight altitude hold when no climb/dive stick input is held
    if (active && !v.autoLand && Math.abs(pIn) < 0.04 && Math.abs(curPitchUp) < 0.45 && up.y > 0.35 && v.gearT < 0.5 && liftF > 0.65) {
      v.vel.y *= Math.exp(-dt * 3.4);
    }
    if (pulloutActive && v.vel.y < -2.5) {
      v.vel.y = lerp(v.vel.y, Math.max(-2.0, 5 - agl0 * 0.35), Math.min(1, dt * 6.5));
    }
    // Aerodynamic ground effect cushion below 9m AGL when landing with gear down (cushions hard sink without blocking touchdown!)
    if (agl0 < 9 && v.gearT > 0.5 && v.vel.y < -2.4) {
      v.vel.y = lerp(v.vel.y, -2.0, Math.min(1, dt * (1 - agl0 / 9) * 3.0));
    }
    sp = v.vel.length();
    if (sp > 0.5) { _v1.copy(v.vel).divideScalar(sp); _v1.lerp(f, 1 - Math.exp(-P.grip * liftF * dt)).normalize(); v.vel.copy(_v1).multiplyScalar(sp); }

    // Soft FBW stall warning & gentle nose-drop protection (never snaps violently!)
    v.stall = sp < effStall && agl0 > 8;
    if (v.stall && curPitchUp > -0.15) {
      _q1.setFromAxisAngle(AXX, 0.35 * (1 - liftF) * dt); v.q.multiply(_q1); v.q.normalize();
    }

    v.x += v.vel.x * dt; v.y += v.vel.y * dt; v.z += v.vel.z * dt;
    if (v.y > 1500) { v.y = 1500; v.vel.y = Math.min(0, v.vel.y); }
    v.x = clamp(v.x, -1780, 2250); v.z = clamp(v.z, -1880, 2400);

    // Auto-Gear Assist on low-speed approach so landing is smooth & natural
    const g = gY(v.x, v.z), agl = v.y - g;
    if (active && !v.gear && v.autoGearCd <= 0 && agl < 58 && sp < P.approach * 1.48 && (v.throttle < 0.42 || v.vel.y < -1.5)) {
      v.gear = 1; sfxGear(); C.toast("⬇ AUTO-GEAR DEPLOYED — READY TO LAND", "gold");
    }

    // Contact & Forgiving Landing Touchdown
    const belly = v.gearT > 0.55 ? 0 : U.belly * (1 - v.gearT * 0.7);
    if (v.y - belly <= g) {
      const sink = -v.vel.y; _e.setFromQuaternion(v.q, "YXZ"); const pitchUp = -_e.x, bank = Math.abs(_e.z);
      const gearReady = v.gearT > 0.38 || (v.gear === 1 && sink < 11);
      const safeAttitude = sink < 17.5 && bank < 0.68 && pitchUp > -0.32 && pitchUp < 0.58 && !C.solidAt(v.x, v.z);
      if (gearReady && safeAttitude) {
        v.onGround = true; v.gear = 1; v.gearT = 1; v.y = g; v.groundPitch = clamp(pitchUp, 0, 0.22);
        const fl = V3(f.x, 0, f.z).normalize(); const s = Math.max(0, v.vel.dot(fl)); v.vel.copy(fl).multiplyScalar(s);
        v.q.setFromEuler(_e.set(-v.groundPitch, Math.atan2(fl.x, fl.z), 0, "YXZ"));
        v.squatV += clamp(sink * 0.28, 0.5, 3.2);
        v.touchCount = (v.touchCount || 0) + 1;
        emitTireSmoke(v, sink > 8 ? 14 : 8);
        sfxTouchdown(sink);
        camState.shake += clamp(sink / 16, 0.06, 0.42);
        const onCarrier = g > 12.5 && v.x > -380 && v.x < -140 && Math.abs(v.z - 690) < 28;
        if (onCarrier) {
          v.vel.multiplyScalar(0.24);
          C.emitSparks(v.x, g + 0.3, v.z, 18);
          camState.shake += 0.35;
        }
        if (active) {
          v.ammoMsl = v === jet ? 8 : v === f14 ? 6 : 0; v.ammoRkt = v === hog ? 38 : 0; v.ammoBomb = v === hog ? 6 : 0;
          v.ammoGun = v === jet ? 480 : v === f14 ? 675 : v === hog ? 1350 : v === darkstar ? 600 : v === sr71 ? 0 : 1800; v.flares = v === gunship ? 120 : 60; v.hp = P.hp;
          if (v === gunship) { v.ammo25 = 1800; v.ammo40 = 120; v.ammo105 = 40; }
          if (onCarrier) { C.toast("🪝 WIRE #3 CAUGHT! DNS GHERKIN CARRIER LANDING! +$400", "gold"); C.addCash(400, "CARRIER TRAP"); }
          else if (sink < 3.5) { C.toast("🧈 BUTTER LANDING! +$250 · REARMED & REPAIRED", "gold"); C.addCash(250, "GREASED IT"); }
          else if (sink < 9.5) { C.toast("🛬 CLEAN TOUCHDOWN! +$100 · REARMED & REPAIRED", "gold"); C.addCash(100, "SOLID LANDING"); }
          else { C.toast("💥 HARD LANDING — GEAR HELD! · REARMED & REPAIRED", "gold"); C.emitSparks(v.x, g + 0.3, v.z, 12); }
        }
      } else {
        crashAir(v, !gearReady ? "FORGOT THE LANDING GEAR" : "TOO FAST / STEEP FOR LANDING"); return;
      }
    } else {
      const inRwyCorridor = (Math.abs(v.z - AP.runway.z) < 36 && v.x > AP.rect.x0 - 30 && v.x < AP.rect.x1 + 30)
        || (Math.abs(v.z - BS.strip.z) < 22 && v.x > BS.rect.x0 - 30 && v.x < BS.rect.x1 + 30);
      const colH = inRwyCorridor ? 3.2 : 9.0;
      if (agl < colH && C.solidAt(v.x, v.z)) {
        if (sp < 45 && v.hp > 40) {
          v.hp -= 35; v.y = g + colH + 1.5; v.vel.y = Math.max(v.vel.y, 5.5); C.emitSparks(v.x, v.y, v.z, 16); C.sfxCrash(12);
          C.toast("⚠️ WING SCRAPED STRUCTURE — PULL UP!", "red");
        } else { crashAir(v, "FLEW INTO A BUILDING"); return; }
      }
    }

    // vapor / mach / Brine Comet dual-cycle Scramjet Ignition!
    v.mach = sp / P.mach;
    v.maxMach = Math.max(v.maxMach || 0, v.mach);
    if (v === jet || v === f14 || v === sr71 || v === darkstar) {
      if (v.mach >= 1 && !v.wasSuper) { v.wasSuper = true; sonicBoom(v); }
      if (v.mach < 0.96) v.wasSuper = false;
    }
    if (v === darkstar) {
      const wantScram = active && v.abOn && v.mach >= 2.6;
      if (wantScram && !v.scramjet) {
        v.scramjet = true;
        sfxAbIgnite();
        camState.shake += 0.45;
        C.toast("⚡ SCRAMJET IGNITION — HYPERSONIC PLASMA ONLINE!", "gold");
      } else if (!wantScram && (v.mach < 2.2 || !v.abOn)) {
        v.scramjet = false;
      }
      if (v.scramjet && sp < 545) {
        // Hypersonic scramjet surge all the way past Mach 10.0!
        v.vel.addScaledVector(fwdOf(v, _v1), 42 * dt);
      }
      if (active && v.mach >= 10.0 && !v.hitMach10) {
        v.hitMach10 = true;
        C.toast("🏆 MACH 10.0! HYPERSONIC PICKLE RECORD! +$500", "gold");
        C.addCash(500, "MACH 10 RECORD");
        popText(v.x, v.y + 4, v.z, "MACH 10.0!", "#38bdf8");
      }
    }
    // wingtip vortices at high G
    if (v.gPull > 3.2 && sp > 58 && Math.random() < 0.8) {
      for (const s of [-1, 1]) {
        const p = worldPt(v, s * (v === jet ? 6.7 : v === f14 ? lerp(9.4, 5.8, v.sweepT || 0) : v === gunship ? 15.1 : v === sr71 ? 6.9 : v === darkstar ? 7.2 : 8.6), (v === jet || v === f14) ? 2.1 : v === gunship ? 4.0 : 2.0, (v === jet || v === f14) ? -2.6 : (v === sr71 || v === darkstar) ? -6.5 : 0.4);
        C.spawnQ(0, p.x, p.y, p.z, 0, 0, 0, 0.85, 0.38, 0.95, 0.98, 1, 0, 0);
      }
    }
  }
  // weapons & recon pulse
  v.cd -= dt; v.mslCd -= dt; v.bayT = Math.max(0, v.bayT - dt); v.wepCd = Math.max(0, (v.wepCd || 0) - dt); v.reconCd = Math.max(0, (v.reconCd || 0) - dt);
  if (v === gunship) {
    if (active && (MK.lmb || MK.f)) fireGunship();
  } else if (v === sr71) {
    if (active && (MK.lmb || MK.f) && v.reconCd <= 0) {
      v.reconCd = 6.0;
      const gx = v.x, gz = v.z, gy = gY(gx, gz) + 0.6;
      shockRing(gx, gy, gz, 220, 0x38bdf8, 0.95);
      sfxLock();
      const hostiles = ARMY.tanks.filter((t) => !t.dead).length + ARMY.jets.filter((j) => !j.dead).length + cops.filter((c) => !c.blown).length;
      if (C.mode === "game") { C.addCash(150, "BLACKPICKLE RECON INTEL"); C.toast(`📡 BLACKPICKLE RECON SCAN · ${hostiles} TARGETS TAGGED · +$150`, "gold"); }
    }
  } else {
    const firing = active && (MK.lmb || MK.f) && v.ammoGun > 0;
    if (firing && v.cd <= 0) {
      v.cd = 1 / P.cannonRate; v.ammoGun--;
      const mz = v === hog ? worldPt(v, U.muzzle.x, U.muzzle.y, U.muzzle.z) : v === darkstar ? worldPt(v, 0, 1.85, 11.4) : v === f14 ? worldPt(v, -0.75, 2.0, 6.8) : worldPt(v, -1.95, 2.35, 3.2), d = fwdOf(v, V3());
      spawnBullet(mz.x, mz.y, mz.z, d.x, d.y, d.z, (v === hog ? 540 : v === darkstar ? 880 : 620) + v.vel.length(), v === hog ? "brrt" : "jet", v === hog ? 0.008 : 0.004);
      if (v === hog) {
        v.vel.addScaledVector(d, -1.4 * dt * P.cannonRate * 0.08);
        camState.shake = Math.min(camState.shake + 0.055, 0.45);
        if (C.mode === "game" && Math.random() < 0.2) C.addHeat(1);
      } else {
        camState.shake = Math.min(camState.shake + 0.02, 0.2);
      }
      if (Math.random() < 0.7) C.spawnQ(0, mz.x, mz.y, mz.z, v.vel.x * 0.78, v.vel.y * 0.78, v.vel.z * 0.78, 0.55, v === hog ? 0.85 : 0.55, 0.82, 0.82, 0.82, 0, 2);
    }
    if (v === hog) { U.gflash.visible = firing && Math.random() < 0.85; if (U.gflash.visible) U.gflash.scale.setScalar(rnd(0.85, 1.45)); v.spin += dt * (firing ? 68 : 0); U.gat.rotation.z = v.spin; }
  }
  // missile lock (DW-1 & PK-14D Picklenix) + lock audio chirp
  if ((v === jet || v === f14) && active) {
    v.lockT -= dt;
    if (v.lockT <= 0) {
      v.lockT = 0.22;
      const prevLock = v.lock;
      v.lock = findLock(v);
      if (v.lock && v.lock !== prevLock) sfxLock();
    }
  } else v.lock = null;
  animAir(v, dt, active);
}
function sonicBoom(v) {
  const p = worldPt(v, 0, 2, -2);
  shockRing(p.x, p.y, p.z, 70, 0xffffff, 1.0); sfxSonic(); camState.shake += 0.6;
  C.toast("💥 SONIC BOOM!", "gold"); popText(p.x, p.y + 4, p.z, "KA-BOOOM!", "#e0f2fe");
  const agl = v.y - gY(v.x, v.z);
  if (agl < 160) for (const q of peds) { const d = Math.hypot(q.x - v.x, q.z - v.z); if (d < 90 && q.state !== "dead") C.knockPed(q, (q.x - v.x) / (d || 1) * 4, (q.z - v.z) / (d || 1) * 4, 3.5, "slip"); else if (d < 250) { q.flee = Math.max(q.flee || 0, 6); q.pause = 0; } }
  if (agl < 160 && C.mode === "game") C.addHeat(8, "WINDOWS RATTLED ACROSS TOWN!");
}
function findLock(v) {
  const f = fwdOf(v, V3()), maxR = v === f14 ? 2600 : 1800; let best = null, ba = 0.62;
  const storyTgts = window.__dgmStoryTargets ? window.__dgmStoryTargets() : [];
  const battleTgts = window.__dgmBattleTargets ? window.__dgmBattleTargets() : [];
  const islandTgts = window.__dgmIslandTargets ? window.__dgmIslandTargets() : [];
  for (const a of storyTgts.concat(battleTgts, islandTgts, ARMY.jets, ARMY.tanks)) { if (a.dead || a.crashing) continue; _v1.set(a.x - v.x, (a.y || 0) - v.y, a.z - v.z); const d = _v1.length(); if (d > maxR || d < 25) continue; const ang = _v1.divideScalar(d).angleTo(f); if (ang < ba) { ba = ang; best = a; } }
  if (best) return best;
  for (const c of traffic.concat(cops)) { if (c.off) continue; _v1.set(c.x - v.x, (c.y || 0) - v.y, c.z - v.z); const d = _v1.length(); if (d > 1500 || d < 30) continue; const a = _v1.divideScalar(d).angleTo(f); if (a < ba) { ba = a; best = c; } }
  return best;
}
function animAir(v, dt, active) {
  const U = v.mesh.userData, P = v.P;
  poseAir(v);
  if (U.af && U.baseY != null) U.af.position.y = U.baseY - (v.squat || 0);
  // gear (struts swing into the airframe), doors, carrier tailhook & PK-14D variable-sweep swing-wings!
  const gt = v.gearT;
  for (const { g, axis } of U.gearParts) {
    if (axis === "nose") g.rotation.x = -(1 - gt) * 1.7; else if (axis === "L") g.rotation.z = (1 - gt) * 1.6; else if (axis === "R") g.rotation.z = -(1 - gt) * 1.6; else g.rotation.x = -(1 - gt) * 1.5;
    g.visible = gt > 0.04;
  }
  if (U.hook) U.hook.rotation.x = lerp(0.04, 0.72, gt);
  if (U.swingWings) {
    const tgtSweep = v.onGround || v.gearT > 0.45 ? 0 : clamp((v.vel.length() - 55) / 140, 0, 1);
    v.sweepT = lerp(v.sweepT || 0, tgtSweep, Math.min(1, dt * 2.6));
    const swAng = lerp(0.0, 0.84, v.sweepT); // 20° spread → 68° supersonic Mach-2 dart sweep!
    for (const w of U.swingWings) w.g.rotation.y = w.s * swAng;
  }
  if (U.doors) for (const d of U.doors) d.rotation.z = d.userData.s * (gt > 0.02 && gt < 0.98 ? 1.3 : gt >= 0.98 ? 1.3 : 0) * Math.min(1, gt * 4 + (gt > 0.02 ? 0.5 : 0));
  if (U.bay) { const o = clamp(v.bayT * 3, 0, 1); for (const d of U.bay) d.rotation.z = d.userData.s * o * 1.4; U.bayMissile.visible = o > 0.3 && v.ammoMsl > 0; }
  // control surfaces, flaps & airbrakes
  if (U.stab) for (const s of U.stab) s.rotation.x = v.ctl.p * -0.34;
  if (U.ail) U.ail.forEach((a, i) => { a.rotation.x = (i ? -1 : 1) * v.ctl.r * 0.38; });
  if (U.flap) U.flap.forEach((a, i) => { a.rotation.x = (v === jet ? (i ? -1 : 1) * v.ctl.r * 0.2 : 0) + v.flapT * (v === hog ? 0.55 : 0.32); });
  if (U.decelTop) U.decelTop.forEach((d) => { d.rotation.x = -v.brakeT * 0.72; });
  if (U.decelBot) U.decelBot.forEach((d) => { d.rotation.x = v.brakeT * 0.72; });
  if (U.brake) U.brake.rotation.x = -v.brakeT * 0.78;
  if (U.rud) U.rud.forEach((r, i) => {
    const flare = (v === jet || v === f14) ? (i ? -1 : 1) * v.brakeT * 0.36 : 0;
    r.rotation.y = v.ctl.y * 0.35 + flare;
  });
  if (U.noz) U.noz.forEach((n, i) => {
    const a = v.ctl.p * 0.28 + (i ? -1 : 1) * v.ctl.r * 0.12;
    n.up.rotation.x = a - v.throttle * 0.1; n.dn.rotation.x = a + v.throttle * 0.1;
  });
  // engines: hot cores, flames, Brine Comet cyan scramjet plasma plumes, thermal heat glow & BPX-3 drag chute!
  MAT.hot.emissiveIntensity = (active || v.abandoned ? 0.25 : 0.03) + v.throttle * 2.1 + (v.abOn ? 3.4 : 0);
  if (U.abLight) U.abLight.intensity = (active && v.abOn) ? (v.scramjet ? 44 : 28) + Math.random() * 12 : (active && v.throttle > 0.4 ? v.throttle * 5 : 0);
  if (U.flames) for (const F of U.flames) {
    const ab = v.abOn ? 1 : 0, len = 0.4 + v.throttle * 1.4 + ab * ((v === sr71 ? 9.5 : 6.2) + Math.random() * 1.1);
    F.fl.visible = v.throttle > 0.05 && (active || v.abandoned) && !v.scramjet;
    F.outer.scale.set(1 + ab * 0.35, len, 1 + ab * 0.35); F.outer.material.opacity = 0.15 + ab * 0.58; F.core.scale.set(1, len * 0.72, 1); F.core.material.opacity = 0.35 + ab * 0.48;
    F.diam.forEach((d, i) => { d.visible = ab > 0; d.position.z = -0.9 - i * len * 0.2; d.scale.set(0.92 - i * 0.12, 0.65 - i * 0.08, 1.45); d.material.opacity = 0.74 - i * 0.12; });
  }
  if (U.plasmaFlames) for (const F of U.plasmaFlames) {
    const on = !!v.scramjet && (active || v.abandoned);
    F.fl.visible = on;
    if (on) {
      const k = clamp((v.mach - 2.5) / 7.5, 0.25, 1.0);
      const len = 7.5 + k * 7.5 + Math.random() * 1.4;
      F.outer.scale.set(1.25 + k * 0.35, len, 1.25 + k * 0.35); F.outer.material.opacity = 0.55 + k * 0.35;
      F.core.scale.set(1.1, len * 0.78, 1.1); F.core.material.opacity = 0.72 + k * 0.25;
      F.diam.forEach((d, i) => { d.visible = true; d.position.z = -1.1 - i * len * 0.19; d.scale.set(1.05 - i * 0.1, 0.78 - i * 0.08, 1.65); d.material.opacity = 0.85 - i * 0.12; });
    }
  }
  if (U.heatEdge) {
    const thresh = v === darkstar ? 3.5 : 2.1, span = v === darkstar ? 5.5 : 1.3;
    const glow = !v.onGround ? clamp((v.mach - thresh) / span, 0, 0.78) : 0;
    for (const hg of U.heatEdge) { hg.visible = glow > 0.02; hg.material.opacity = glow * (0.88 + Math.random() * 0.18); }
  }
  if (U.chute) {
    const deploy = v.onGround && v.brakeT > 0.25 && v.vel.length() > 8;
    U.chute.visible = deploy;
    if (deploy) {
      const s = clamp(v.vel.length() / 32, 0.45, 1.15);
      U.chute.scale.set(s, s, 0.85 + Math.random() * 0.08);
      U.chute.rotation.z = Math.sin(hudT * 8) * 0.08;
    }
  }
  if (U.fans) for (const f of U.fans) f.rotation.z += dt * (8 + v.throttle * 65);
  if (U.props) {
    const rpm = (active || !v.onGround ? 12 : 0) + v.throttle * 42;
    U.props.forEach((p, i) => { p.rotation.z += dt * rpm * (i % 2 ? 1 : -1); });
    if (U.propBlurs) for (const b of U.propBlurs) b.visible = rpm > 18;
  }
  if (U.gunFlashes) for (const gf of U.gunFlashes) { if (gf.visible) { gf.userData.t -= dt; if (gf.userData.t <= 0) gf.visible = false; } }
  if (U.hogHot) for (const h of U.hogHot) h.material = MAT.hot;
  if (U.lexVapor) {
    const lvA = (!v.onGround && v.vel.length() > 65) ? clamp((v.gPull - 2.6) / 3.2, 0, 0.52) : 0;
    for (const lv of U.lexVapor) { lv.visible = lvA > 0.02; lv.material.opacity = lvA * (0.85 + Math.random() * 0.2); }
  }
  if (U.vapor) {
    const m = v.mach || 0, near = clamp(1 - Math.abs(m - 1.0) / 0.08, 0, 1), hiG = v.gPull > 4.6 && m > 0.72 ? clamp((v.gPull - 4.6) / 3, 0, 0.65) : 0;
    const a = Math.max(near, hiG) * (v.onGround ? 0 : 1);
    U.vapor.visible = a > 0.01; U.vapor.material.opacity = a * (0.28 + Math.random() * 0.08); U.vapor.material.alphaMap.offset.x += dt * 0.6; U.vapor.scale.set(0.82 + Math.random() * 0.03, 0.62, 0.9 - near * 0.12);
  }
  if (U.helmet) U.helmet.visible = active ? !v.cockpit : false;
}
function airCamera(v, dt) {
  const U = v.mesh.userData, f = fwdOf(v, V3()), up = upOf(v, V3());
  // AC-130J Side-Looking EO/IR FLIR Thermal Gunner Camera!
  if (v === gunship && v.gunner) {
    const camP = worldPt(v, 3.2, 0.75, 4.0);
    const ty = gY(v.gunAimX, v.gunAimZ) + 0.5;
    camera.up.set(0, 1, 0);
    return [camP.x, camP.y, camP.z, v.gunAimX, ty, v.gunAimZ, AC130_ZOOMS[v.zoomIdx]];
  }
  if (v.cockpit) {
    const p = worldPt(v, U.cockpit.x, U.cockpit.y + ((v === jet || v === f14) ? 2.15 : v === gunship ? 2.65 : v === sr71 ? 2.05 : v === darkstar ? 1.95 : 1.85) - (v.squat || 0), U.cockpit.z);
    camera.up.copy(up);
    return [p.x, p.y, p.z, p.x + f.x * 100, p.y + f.y * 100, p.z + f.z * 100, 72 + (v.abOn ? 4 : 0) + (v.scramjet ? 4 : 0)];
  }
  const sp = v.vel.length();
  const baseDist = v === gunship ? 34.0 : (v === sr71 || v === darkstar) ? 24.5 : (v === jet || v === f14) ? 21.5 : 18.5;
  const dist = baseDist + clamp(sp * 0.018, 0, 7.5) + (v.abOn ? 2.2 : 0) - v.brakeT * 1.4;
  const hgt = (v === gunship ? 9.8 : (v === sr71 || v === darkstar) ? 6.0 : (v === jet || v === f14) ? 5.6 : 5.2) + (v.onGround || v.gearT > 0.5 ? 1.0 : 0) + (!v.onGround && v.ctl.p < -0.15 ? 1.2 * Math.min(1, -v.ctl.p) : 0);
  const camUp = V3(0, 1, 0).lerp(up, v.onGround ? 0 : (v.gearT > 0.5 ? 0.12 : 0.22)).normalize();
  const back = f.clone().negate(); if (v.camYaw) back.applyAxisAngle(camUp, v.camYaw);
  const want = V3(v.x, v.y + (v === gunship ? 3.2 : 2.1), v.z).addScaledVector(back, dist).addScaledVector(camUp, hgt);
  v.camPos = v.camPos || want.clone(); v.camPos.lerp(want, 1 - Math.exp(-dt * 11.0));
  const gp = gY(v.camPos.x, v.camPos.z) + 1.4; if (v.camPos.y < gp) v.camPos.y = gp;
  camera.up.copy(camUp);
  const pitchLook = v.onGround ? 0 : clamp(v.ctl.p * 3.0, -3.5, 2.2);
  const look = V3(v.x, v.y + (v === gunship ? 3.4 : v.onGround ? 2.6 : 2.3) + pitchLook, v.z).addScaledVector(f, v.camYaw ? 2 : 28);
  const fov = 59 + clamp(sp / 22, 0, 16) + (v.abOn ? 4 : 0) + (v.scramjet ? 4 : 0) - v.brakeT * 2.5;
  return [v.camPos.x, v.camPos.y, v.camPos.z, look.x, look.y, look.z, fov];
}

// =====================================================================
// HUD
// =====================================================================
const css = document.createElement("style");
css.textContent = `
  body.dgm-mil-on #xhair, body.dgm-mil-on #wep { display:none !important; }
  #dgm-mil-hud{position:fixed;inset:0;pointer-events:none;z-index:935;display:none;font-family:'Barlow Condensed',system-ui,sans-serif;}
  #dgm-mil-hud .panel{position:absolute;right:22px;bottom:126px;background:rgba(10,14,10,.76);border:1px solid rgba(163,230,53,.45);border-radius:12px;padding:8px 12px;color:#e8f5d0;min-width:196px;backdrop-filter:blur(6px);}
  #dgm-mil-hud .t{font-size:12px;letter-spacing:1.4px;color:#a3e635;font-weight:800;}
  #dgm-mil-hud .big{font-size:28px;font-weight:800;line-height:1;}
  #dgm-mil-hud .row{display:flex;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;margin-top:2px;}
  #dgm-mil-hud .bar{height:7px;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden;margin-top:6px;}
  #dgm-mil-hud .bar>i{display:block;height:100%;background:linear-gradient(90deg,#f59e0b,#a3e635);}
  #dgm-mil-ret{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border:2px solid rgba(255,240,180,.9);border-radius:50%;box-shadow:0 0 6px rgba(0,0,0,.6);}
  #dgm-mil-ret:after{content:"";position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;background:#fff0b4;border-radius:50%;}
  #dgm-mil-aim{position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-7px;border-left:2px solid rgba(255,255,255,.7);border-top:2px solid rgba(255,255,255,.7);transform:rotate(45deg);}
  #dgm-mil-sight{position:absolute;inset:0;display:none;background:radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0 31vh, rgba(0,0,0,.92) 31.4vh);}
  #dgm-mil-hudcv{position:absolute;inset:0;width:100%;height:100%;}
`;
document.head.appendChild(css);
const hudEl = document.createElement("div"); hudEl.id = "dgm-mil-hud";
hudEl.innerHTML = `<canvas id="dgm-mil-hudcv"></canvas><div id="dgm-mil-sight"></div><div id="dgm-mil-aim"></div><div id="dgm-mil-ret"></div><div class="panel" id="dgm-mil-panel"></div>`;
document.body.appendChild(hudEl);
const hudCv = hudEl.querySelector("#dgm-mil-hudcv"), hctx = hudCv.getContext("2d"), panelEl = hudEl.querySelector("#dgm-mil-panel"), retEl = hudEl.querySelector("#dgm-mil-ret"), aimEl = hudEl.querySelector("#dgm-mil-aim"), sightEl = hudEl.querySelector("#dgm-mil-sight");
const proj = (x, y, z) => { _v1.set(x, y, z).project(camera); return [(_v1.x * 0.5 + 0.5) * innerWidth, (-_v1.y * 0.5 + 0.5) * innerHeight, _v1.z < 1]; };
let hudT = 0;
function hudUpdate(dt) {
  const v = myVeh(), on = v && C.mode === "game";
  hudEl.style.display = on ? "block" : "none"; document.body.classList.toggle("dgm-mil-on", !!on);
  for (let i = POPS.length - 1; i >= 0; i--) { const p = POPS[i]; p.t += dt; const [sx, sy, vis] = proj(p.p.x, p.p.y + p.t * 2, p.p.z); p.el.style.left = sx + "px"; p.el.style.top = sy + "px"; p.el.style.opacity = vis ? clamp(1.4 - p.t, 0, 1) : 0; p.el.style.scale = String(1 + Math.min(p.t * 3, 0.4)); if (p.t > 1.4) { p.el.remove(); POPS.splice(i, 1); } }
  if (!on) { if (sightActive) { C.canvas.style.filter = ""; sightActive = false; } return; }
  const W = innerWidth, H = innerHeight;
  if (hudCv.width !== W || hudCv.height !== H) { hudCv.width = W; hudCv.height = H; }
  hctx.clearRect(0, 0, W, H);
  hudT += dt;
  if (v === tank) {
    const t = tank; sightEl.style.display = t.sight ? "block" : "none";
    if (t.sight !== sightActive) { C.canvas.style.filter = t.sight ? "saturate(0.25) sepia(0.4) hue-rotate(48deg) contrast(1.2) brightness(1.05)" : ""; sightActive = t.sight; }
    const p = gunWorld(V3()), d = V3(); gunWorld(V3(), d); const tp = p.clone().addScaledVector(d, 250); tp.y -= 0.5 * 9.8 * (250 / 175) ** 2;
    const [rx, ry, vis] = proj(tp.x, tp.y, tp.z); retEl.style.display = vis && !t.sight ? "block" : "none"; retEl.style.left = rx + "px"; retEl.style.top = ry + "px"; retEl.style.borderColor = t.reload > 0 ? "rgba(255,120,80,.9)" : "rgba(255,240,180,.95)";
    aimEl.style.display = t.sight ? "none" : "block";
    if (t.sight) drawSight(W, H, t);
    const compass = 46, cx = 0, cy = 0; void cx; void cy; void compass;
    panelEl.innerHTML = `<div class="t">🪖 GHERKIN MBT-1 · BRINEBREAKER</div>
      <div class="row"><span class="big">${Math.round(Math.abs(t.speed) * 2.237)}</span><span>MPH ${t.speed < -0.3 ? "R" : "D"}</span></div>
      <div class="row"><span>HULL ${hdg(t.h)}°</span><span>TURRET ${hdg(t.h + t.tYaw)}°</span><span>EL ${(t.gunEl * 57.3).toFixed(0)}°</span></div>
      <canvas id="dgm-mil-cmp" width="92" height="92" style="display:block;margin:6px auto 0;"></canvas>
      <div class="row"><span>MAIN ${t.ammo}</span><span>${t.reload > 0 ? "RELOADING " + t.reload.toFixed(1) + "s" : "READY"}</span></div>
      <div class="bar"><i style="width:${Math.round((1 - t.reload / 3) * 100)}%"></i></div>
      <div class="row"><span>COAX ${t.mg}</span><span>ARMOR ${Math.max(0, Math.round(t.hp / 10))}%</span></div>
      <div class="row" style="font-size:11px;color:#a8b89a;"><span>${t.sight ? "GUNNER SIGHT" : "3RD PERSON"} · [C]</span></div>`;
    const cc = panelEl.querySelector("#dgm-mil-cmp").getContext("2d");
    cc.translate(46, 46); cc.strokeStyle = "rgba(163,230,53,.6)"; cc.lineWidth = 1.5; cc.beginPath(); cc.arc(0, 0, 42, 0, 7); cc.stroke();
    cc.fillStyle = "#a3e635"; cc.font = "bold 11px sans-serif"; cc.textAlign = "center"; cc.fillText("N", 0, -30);
    cc.save(); cc.rotate(Math.PI - t.h); cc.fillStyle = "rgba(200,220,180,.35)"; cc.fillRect(-11, -18, 22, 36); cc.restore();
    cc.save(); cc.rotate(Math.PI - (t.h + t.tYaw)); cc.fillStyle = "#facc15"; cc.beginPath(); cc.arc(0, 0, 8, 0, 7); cc.fill(); cc.fillRect(-1.5, -34, 3, 30); cc.restore();
  } else if (v === gunship) {
    retEl.style.display = "none"; aimEl.style.display = "none"; sightEl.style.display = "none";
    const wantFlir = gunship.gunner ? gunship.flir : 0;
    const flirCss = wantFlir === 1 ? "grayscale(1) contrast(1.55) brightness(0.94)" : wantFlir === 2 ? "grayscale(1) invert(0.92) contrast(1.45) brightness(1.08)" : "";
    if (flirCss !== flirApplied) { C.canvas.style.filter = flirCss; flirApplied = flirCss; sightActive = !!flirCss; }
    if (gunship.gunner) drawGunshipHud(W, H, gunship);
    else drawFlightHud(W, H, gunship);
    const w = AC130_WEPS[gunship.wepIdx];
    const modeTag = gunship.orbit ? (gunship.gunner ? "PYLON ORBIT · FLIR GUNNER" : "PYLON ORBIT · CHASE") : (gunship.autoLand ? `AUTO-LAND · ${gunship.landPhase || "ON"}` : (gunship.onGround ? "GROUND · [O] ORBIT / [W] ROLL" : "PILOT MANUAL"));
    panelEl.innerHTML = `<div class="t">🦅 GP-4 · GHOSTPICKLE</div>
      <div class="row"><span>${w.name}</span><span>${gunship[w.key]} RDS</span></div>
      <div class="row"><span>25MM ${gunship.ammo25}</span><span>40MM ${gunship.ammo40}</span><span>105MM ${gunship.ammo105}</span></div>
      <div class="row"><span>FLR ${gunship.flares}</span><span>HULL ${Math.max(0, Math.round(gunship.hp / gunship.P.hp * 100))}%</span></div>
      <div class="row" style="font-size:11px;color:${gunship.orbit ? "#facc15" : "#a8b89a"};"><span>${modeTag}</span><span>${["EO", "WHOT", "BHOT"][gunship.flir]} [V]</span></div>`;
  } else {
    retEl.style.display = "none"; aimEl.style.display = "none"; sightEl.style.display = "none"; if (sightActive || flirApplied) { C.canvas.style.filter = ""; sightActive = false; flirApplied = ""; }
    drawFlightHud(W, H, v);
    const aglM = Math.round(Math.max(0, v.y - gY(v.x, v.z)));
    const vsMs = Math.round(v.vel.y);
    const modeTag = v.autoLand ? `AUTO-LAND · ${v.landPhase || "ON"}`
      : v.onGround ? (v === sr71 && v.brakeT > 0.25 && v.vel.length() > 3 ? "DRAG CHUTE DEPLOYED" : "GROUND · [W] ROLL")
      : v.gcas ? "AUTO-GCAS PULLUP"
      : v.altMode === "DIVE" ? "DIVING [CTRL]"
      : v.altMode === "CLIMB" ? "CLIMBING [SPC]"
      : v.scramjet ? "SCRAMJET HYPERSONIC"
      : v.brakeT > 0.2 ? "AIRBRAKE ON"
      : "FBW ALT HOLD";
    const modeCol = v.gcas ? "#fb923c" : (v.altMode === "DIVE" || v.scramjet || v.autoLand) ? "#38bdf8" : v.altMode === "CLIMB" ? "#a3e635" : "#a8b89a";
    const abTag = v.scramjet ? " · SCRAMJET" : (v.abOn ? ((v === jet || v === f14 || v === sr71 || v === darkstar) ? " · AB" : " · WEP") : "");
    const wepRow = v === sr71
      ? `<span>MACH ${(v.mach || 0).toFixed(2)}</span><span>${v.reconCd > 0 ? "RECON " + v.reconCd.toFixed(1) + "S" : "RECON READY"}</span>`
      : v === darkstar
        ? `<span>MACH ${(v.mach || 0).toFixed(2)} · MAX ${(v.maxMach || 0).toFixed(1)}</span><span>GUN ${v.ammoGun}</span>`
        : v === f14
          ? `<span>SWEEP ${Math.round(lerp(20, 68, v.sweepT || 0))}°</span><span>PA-54 ${v.ammoMsl} · GUN ${v.ammoGun}</span>`
          : `<span>GUN ${v.ammoGun}</span><span>${v === jet ? "MSL " + v.ammoMsl : "RKT " + v.ammoRkt + " · BMB " + v.ammoBomb}</span>`;
    panelEl.innerHTML = `<div class="t">${v.icon} ${v.name}</div>
      <div class="row"><span>THR ${Math.round(v.throttle * 100)}%${abTag}</span><span>GEAR ${v.gearT > 0.98 ? "DOWN" : v.gearT < 0.02 ? "UP" : "TRANSIT"}</span></div>
      <div class="row"><span>ALT ${aglM}M</span><span style="color:${vsMs < -4 ? "#38bdf8" : vsMs > 4 ? "#a3e635" : "#e8f5d0"};">VS ${vsMs >= 0 ? "+" : ""}${vsMs} M/S</span></div>
      <div class="row">${wepRow}</div>
      <div class="row"><span>FLR ${v.flares}</span><span>HULL ${Math.max(0, Math.round(v.hp / v.P.hp * 100))}%</span></div>
      <div class="row" style="font-size:11px;color:${modeCol};"><span>${modeTag}</span><span>${v.cockpit ? "COCKPIT" : "CHASE"} [C]</span></div>`;
  }
}
let sightActive = false, flirApplied = "";
function drawGunshipHud(W, H, g) {
  const c = hctx, cx = W / 2, cy = H / 2;
  const darkInk = g.flir === 2;
  const col = darkInk ? "rgba(18,22,26,0.92)" : "rgba(225,245,235,0.92)";
  const dim = darkInk ? "rgba(18,22,26,0.55)" : "rgba(225,245,235,0.55)";
  const warn = darkInk ? "rgba(180,24,24,0.95)" : "rgba(255,95,80,0.95)";
  c.save();
  // Subtle CRT scanlines + vignette border
  c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1.6;
  const m = 34, bLen = 28;
  for (const [sx, sy, dx, dy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    c.beginPath(); c.moveTo(sx + dx * bLen, sy); c.lineTo(sx, sy); c.lineTo(sx, sy + dy * bLen); c.stroke();
  }
  // Weapon-specific GP-4 FLIR reticle
  const w = AC130_WEPS[g.wepIdx];
  c.lineWidth = 2;
  if (g.wepIdx === 2) {
    // 105mm Howitzer: iconic large blast-zone box + corner ticks + center cross
    const rw = 58, rh = 44;
    c.strokeRect(cx - rw, cy - rh, rw * 2, rh * 2);
    c.beginPath();
    c.moveTo(cx - rw - 24, cy); c.lineTo(cx - rw, cy); c.moveTo(cx + rw, cy); c.lineTo(cx + rw + 24, cy);
    c.moveTo(cx, cy - rh - 20); c.lineTo(cx, cy - rh); c.moveTo(cx, cy + rh); c.lineTo(cx, cy + rh + 20);
    c.moveTo(cx - 8, cy); c.lineTo(cx + 8, cy); c.moveTo(cx, cy - 8); c.lineTo(cx, cy + 8);
    c.stroke();
  } else if (g.wepIdx === 1) {
    // 40mm Brinefors: calibrated crosshairs with stadia ticks
    c.beginPath();
    c.moveTo(cx - 90, cy); c.lineTo(cx - 12, cy); c.moveTo(cx + 12, cy); c.lineTo(cx + 90, cy);
    c.moveTo(cx, cy - 72); c.lineTo(cx, cy - 12); c.moveTo(cx, cy + 12); c.lineTo(cx, cy + 72);
    for (const d of [28, 52, 76]) {
      c.moveTo(cx - d, cy - 6); c.lineTo(cx - d, cy + 6); c.moveTo(cx + d, cy - 6); c.lineTo(cx + d, cy + 6);
    }
    c.stroke();
  } else {
    // 25mm PAU-12 Brinealizer: tight rotary ring + center pip
    c.beginPath(); c.arc(cx, cy, 22, 0, Math.PI * 2); c.stroke();
    c.beginPath();
    c.moveTo(cx - 46, cy); c.lineTo(cx - 26, cy); c.moveTo(cx + 26, cy); c.lineTo(cx + 46, cy);
    c.moveTo(cx, cy - 46); c.lineTo(cx, cy - 26); c.moveTo(cx, cy + 26); c.lineTo(cx, cy + 46);
    c.stroke();
    c.fillRect(cx - 2, cy - 2, 4, 4);
  }
  // Thermal ground target highlight markers (Tomatograd Army + Police + Vehicles)
  c.font = "bold 11px monospace"; c.textAlign = "center";
  for (const rt of ARMY.tanks) {
    if (rt.dead) continue;
    const [tx, ty, vis] = proj(rt.x, rt.y + 1.5, rt.z);
    if (!vis || tx < 40 || tx > W - 40 || ty < 40 || ty > H - 40) continue;
    c.strokeStyle = warn; c.fillStyle = warn; c.lineWidth = 1.8;
    c.strokeRect(tx - 15, ty - 15, 30, 30); c.fillText("RUSTBUCKET", tx, ty - 19);
  }
  for (const rj of ARMY.jets) {
    if (rj.dead || rj.crashing) continue;
    const [tx, ty, vis] = proj(rj.x, rj.y, rj.z);
    if (!vis || tx < 40 || tx > W - 40 || ty < 40 || ty > H - 40) continue;
    c.strokeStyle = warn; c.fillStyle = warn; c.lineWidth = 1.8;
    c.save(); c.translate(tx, ty); c.rotate(Math.PI / 4); c.strokeRect(-12, -12, 24, 24); c.restore();
    c.fillText("FLOPBED", tx, ty - 20);
  }
  c.strokeStyle = dim; c.lineWidth = 1.2;
  for (const cp of cops) {
    if (cp.blown || cp.off) continue;
    const [tx, ty, vis] = proj(cp.x, (cp.y || 0) + 1.0, cp.z);
    if (!vis || tx < 50 || tx > W - 50 || ty < 50 || ty > H - 50) continue;
    c.strokeRect(tx - 9, ty - 9, 18, 18);
  }
  // FLIR Telemetry Strip (top) + Weapon Selector Bar (above bottom prompt)
  const bg = darkInk ? "rgba(235,240,245,0.68)" : "rgba(8,12,14,0.62)";
  c.fillStyle = bg;
  c.fillRect(m + 8, m + 4, 290, 48);
  c.fillRect(W - m - 298, m + 4, 290, 48);
  c.fillStyle = col; c.font = "bold 15px monospace"; c.textAlign = "left";
  const alt = Math.round((g.y - gY(g.x, g.z)) * 3.281);
  const slant = Math.round(Math.hypot(g.gunAimX - g.x, g.y - gY(g.gunAimX, g.gunAimZ), g.gunAimZ - g.z));
  c.fillText(`FLIR ${["EO-DAY", "WHOT", "BHOT"][g.flir]}  ·  ZOOM ${["1X", "2X", "4X"][g.zoomIdx]}`, m + 16, m + 23);
  c.fillText(`ALT ${alt} FT  ·  SLANT ${slant} M  ·  HDG ${hdg(g.h)}°`, m + 16, m + 43);
  c.textAlign = "right";
  c.fillText("GHOSTPICKLE-01 · PYLON ORBIT", W - m - 16, m + 23);
  c.fillText(g.wepCd > 0.25 ? `RELOADING ${g.wepCd.toFixed(1)}S` : "WEAPONS FREE · READY", W - m - 16, m + 43);
  // Weapon selector bar (clear of bottom control prompt & subtitles)
  c.textAlign = "center"; c.font = "bold 15px monospace";
  const barY = H - 132;
  AC130_WEPS.forEach((wp, i) => {
    const bx = cx + (i - 1) * 185;
    const sel = i === g.wepIdx;
    c.fillStyle = bg; c.fillRect(bx - 82, barY - 18, 164, 28);
    c.strokeStyle = sel ? col : dim; c.fillStyle = sel ? col : dim; c.lineWidth = sel ? 2.4 : 1.1;
    c.strokeRect(bx - 82, barY - 18, 164, 28);
    c.fillText(`[${i + 1}] ${wp.id.toUpperCase()} · ${g[wp.key]}`, bx, barY + 1);
  });
  c.restore();
}
const hdg = (h) => { let d = Math.round((Math.PI - h) * 57.2958) % 360; if (d < 0) d += 360; return String(d).padStart(3, "0"); };
function drawSight(W, H, t) {
  const c = hctx, cx = W / 2, cy = H / 2, R = H * 0.31;
  c.strokeStyle = "rgba(30,255,120,.9)"; c.fillStyle = "rgba(30,255,120,.9)"; c.lineWidth = 2;
  c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
  c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx - 26, cy); c.moveTo(cx + 26, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy + 26); c.lineTo(cx, cy + R); c.moveTo(cx, cy - R); c.lineTo(cx, cy - 60); c.stroke();
  c.beginPath(); c.moveTo(cx - 12, cy); c.lineTo(cx + 12, cy); c.moveTo(cx, cy - 12); c.lineTo(cx, cy + 12); c.stroke();
  c.font = "bold 13px monospace"; c.textAlign = "left";
  for (let i = 1; i <= 6; i++) { const y = cy + i * 22; c.beginPath(); c.moveTo(cx - 10 - i * 2, y); c.lineTo(cx + 10 + i * 2, y); c.stroke(); c.fillText(String(i * 2) + "00", cx + 18 + i * 2, y + 4); }
  // laser range readout: march along the gun line until it hits the ground
  const p = gunWorld(V3()), d = V3(); gunWorld(V3(), d); let rng = 0;
  for (let s = 5; s < 2500; s += 5) { const x = p.x + d.x * s, y = p.y + d.y * s, z = p.z + d.z * s; if (y <= gY(x, z) || C.solidAt(x, z) && y < gY(x, z) + 20) { rng = s; break; } }
  c.fillText("RNG " + (rng ? String(rng).padStart(4, "0") + " m" : "----"), cx - R + 20, cy + R - 16);
  c.fillText(t.reload > 0 ? "LOADING" : "READY  BRINE-HEAT", cx + R - 170, cy + R - 16);
  c.fillText("x10  GPS · NATL GHERKIN", cx - R + 20, cy - R + 30);
}
function drawFlightHud(W, H, v) {
  const c = hctx, col = v.cockpit ? "rgba(110,255,140,0.92)" : "rgba(110,255,140,0.68)", f = fwdOf(v, V3());
  c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1.6; c.font = "bold 14px monospace"; c.textAlign = "center";
  _e.setFromQuaternion(v.q, "YXZ"); const pitch = -_e.x, roll = _e.z, ppd = H / 60; // px per degree
  const cx = W / 2, cy = H / 2;
  // pitch ladder (rotated by roll)
  c.save(); c.translate(cx, cy); c.rotate(roll); c.beginPath(); c.rect(-W * 0.22, -H * 0.32, W * 0.44, H * 0.64); c.clip();
  for (let d = -90; d <= 90; d += 5) {
    const y = (pitch * 57.3 - d) * ppd; if (Math.abs(y) > H * 0.34) continue;
    const w = d === 0 ? W * 0.18 : 70; c.setLineDash(d < 0 ? [8, 6] : []);
    c.beginPath(); c.moveTo(-w, y); c.lineTo(-26, y); c.moveTo(26, y); c.lineTo(w, y); if (d !== 0) { c.moveTo(-w, y); c.lineTo(-w, y + (d > 0 ? 8 : -8)); c.moveTo(w, y); c.lineTo(w, y + (d > 0 ? 8 : -8)); } c.stroke();
    if (d !== 0) { c.setLineDash([]); c.fillText(String(Math.abs(d)), -w - 18, y + 5); c.fillText(String(Math.abs(d)), w + 18, y + 5); }
  }
  c.setLineDash([]); c.restore();
  // boresight + flight path marker (velocity vector)
  c.beginPath(); c.moveTo(cx - 18, cy); c.lineTo(cx - 6, cy); c.lineTo(cx, cy + 6); c.lineTo(cx + 6, cy); c.lineTo(cx + 18, cy); c.stroke();
  let fpmX = cx, fpmY = cy, fpmVis = false;
  if (v.vel.lengthSq() > 4) {
    const p = V3(v.x, v.y + 2, v.z).addScaledVector(v.vel.clone().normalize(), 300);
    const [fx, fy, vis] = proj(p.x, p.y, p.z);
    if (vis) {
      fpmX = fx; fpmY = fy; fpmVis = true;
      c.beginPath(); c.arc(fx, fy, 7, 0, 7); c.moveTo(fx - 18, fy); c.lineTo(fx - 7, fy); c.moveTo(fx + 7, fy); c.lineTo(fx + 18, fy); c.moveTo(fx, fy - 7); c.lineTo(fx, fy - 14); c.stroke();
    }
  }
  // gun pipper + HOG-7 CCIP ground bomb/strafe impact pipper
  {
    const p = V3(v.x, v.y + 2, v.z).addScaledVector(f, 600);
    const [gx, gy, vis] = proj(p.x, p.y, p.z);
    if (vis) { c.beginPath(); c.arc(gx, gy, 14, 0, 7); c.stroke(); c.fillRect(gx - 1.5, gy - 1.5, 3, 3); }
    if (v === hog && !v.onGround && v.y > gY(v.x, v.z) + 10) {
      const aglM = Math.max(4, v.y - gY(v.x, v.z));
      const vy = v.vel.y - 2, disc = vy * vy + 2 * 9.8 * aglM;
      const tImp = clamp((vy + Math.sqrt(Math.max(0, disc))) / 9.8, 0.2, 8);
      const bx = v.x + v.vel.x * tImp, bz = v.z + v.vel.z * tImp, by = gY(bx, bz) + 0.4;
      const [ix, iy, ivis] = proj(bx, by, bz);
      if (ivis && iy > 40 && iy < H - 40 && ix > 40 && ix < W - 40) {
        c.save(); c.strokeStyle = "rgba(250,204,21,0.88)"; c.fillStyle = "rgba(250,204,21,0.9)";
        if (fpmVis) { c.setLineDash([5, 5]); c.beginPath(); c.moveTo(fpmX, fpmY); c.lineTo(ix, iy); c.stroke(); c.setLineDash([]); }
        c.beginPath(); c.arc(ix, iy, 10, 0, 7); c.stroke(); c.fillRect(ix - 2, iy - 2, 4, 4);
        c.font = "bold 11px monospace"; c.fillText("CCIP", ix, iy + 22);
        c.restore();
      }
    }
  }
  // 3D Runway Approach Guide (ILS diamond + distance when gear down, auto-land, or near a runway)
  const rw = v.landRw || bestRunway(v);
  const rwDist = Math.hypot(rw.x0 - v.x, rw.z0 - v.z);
  if (!v.onGround && (v.autoLand || v.gearT > 0.3 || rwDist < 1450)) {
    const [rx, ry, rvis] = proj(rw.x0, rw.y + 1.5, rw.z0);
    if (rvis && rx > 20 && rx < W - 20 && ry > 20 && ry < H - 20) {
      c.save(); c.strokeStyle = "rgba(56,189,248,0.92)"; c.fillStyle = "rgba(56,189,248,0.95)"; c.lineWidth = 2;
      c.translate(rx, ry); c.beginPath(); c.moveTo(0, -11); c.lineTo(11, 0); c.lineTo(0, 11); c.lineTo(-11, 0); c.closePath(); c.stroke();
      c.font = "bold 12px monospace"; c.fillText(`${rw.id} · ${Math.round(rwDist)}m`, 0, -16);
      c.restore();
    }
  }
  // heading tape
  const hd = (Math.PI - v.h) * 57.2958; c.save(); c.translate(0, 64); c.beginPath(); c.rect(cx - 160, 40, 320, 40); c.clip();
  for (let d = Math.floor((hd - 40) / 5) * 5; d <= hd + 40; d += 5) { const x = cx + (d - hd) * 4; c.beginPath(); c.moveTo(x, 70); c.lineTo(x, d % 10 === 0 ? 58 : 64); c.stroke(); if (d % 10 === 0) { let n = ((d % 360) + 360) % 360; c.fillText(String(n / 10).padStart(2, "0"), x, 52); } }
  c.restore();
  c.fillStyle = "rgba(8,14,10,0.78)"; c.fillRect(cx - 24, 98, 48, 20);
  c.fillStyle = col; c.strokeRect(cx - 24, 98, 48, 20); c.fillText(hdg(v.h), cx, 113);
  // speed / altitude boxes, throttle, G, mach, gear, airbrake, flaps, warnings
  const isSuper = v === jet || v === f14 || v === sr71 || v === darkstar;
  const sp = v.vel.length(), machVal = isSuper ? (v.mach || 0) : (sp / 343);
  const kts = (v === sr71 || v === darkstar) ? Math.round(machVal * 661) : Math.round(sp * 1.944 * ((v === jet || v === f14) ? 1.6 : 1.25));
  const alt = Math.round((v.y - gY(v.x, v.z)) * 3.28), msl = Math.round(v.y * 3.28);
  const by = cy - 42;
  c.textAlign = "right"; c.strokeRect(cx - W * 0.25 - 80, by - 16, 84, 32); c.font = "bold 20px monospace"; c.fillText(String(kts), cx - W * 0.25, by + 7);
  c.font = "bold 13px monospace"; c.fillText("KTS", cx - W * 0.25, by + 34);
  if (v === darkstar && machVal >= 9.95) c.fillStyle = "rgba(56,189,248,0.98)";
  c.fillText("MACH " + machVal.toFixed(2), cx - W * 0.25, by - 26);
  c.fillStyle = col;
  c.fillText("G " + v.gPull.toFixed(1), cx - W * 0.25, by + 56);
  c.textAlign = "left"; c.strokeRect(cx + W * 0.25 - 4, by - 16, 96, 32); c.font = "bold 20px monospace"; c.fillText(String(msl), cx + W * 0.25 + 4, by + 7);
  c.font = "bold 13px monospace"; c.fillText("AGL " + alt, cx + W * 0.25, by + 34);
  const vs = Math.round(v.vel.y * 196.85);
  c.fillStyle = v.altMode === "DIVE" ? "rgba(56,189,248,.96)" : v.altMode === "CLIMB" ? "rgba(163,230,53,.96)" : col;
  c.fillText("VS " + (vs >= 0 ? "+" : "") + vs, cx + W * 0.25, by - 26);
  if (v.altMode === "DIVE" || v.altMode === "CLIMB") {
    c.font = "bold 12px monospace";
    c.fillText(v.altMode === "DIVE" ? "▼ DIVE [CTRL]" : "▲ CLIMB [SPC]", cx + W * 0.25, by - 44);
    c.font = "bold 13px monospace";
  }
  c.fillStyle = col;
  // throttle bar
  const tx = cx - W * 0.3, ty = cy + H * 0.12; c.strokeRect(tx - 6, ty, 12, 110); c.fillRect(tx - 5, ty + 110 - v.throttle * 108, 10, v.throttle * 108);
  c.textAlign = "center"; c.fillText(v.scramjet ? "SCRAM" : v.abOn ? (isSuper ? "AB" : "WEP") : "THR", tx, ty + 128);
  if (v.scramjet) {
    c.fillStyle = "rgba(56,189,248,.98)"; c.font = "bold 16px monospace";
    c.fillText(machVal >= 10.0 ? "⚡ SCRAMJET · MACH 10+ HYPERSONIC ⚡" : "⚡ SCRAMJET HYPERSONIC ⚡", cx, cy + H * 0.26);
    c.fillStyle = col; c.font = "bold 14px monospace";
  } else if (v.abOn) {
    c.fillStyle = v === sr71 ? "rgba(216,180,254,.96)" : "rgba(255,170,60,.95)";
    c.fillText(v === sr71 ? "▲ RAMJET BURNER ▲" : isSuper ? "▲ AFTERBURNER ▲" : "▲ WEP BOOST ▲", cx, cy + H * 0.26);
    c.fillStyle = col;
  }
  if (v === sr71 && v.onGround && v.brakeT > 0.25 && sp > 3) {
    c.fillStyle = "rgba(251,146,60,.96)"; c.fillText("🪂 DRAG CHUTE", cx - 125, cy + H * 0.3); c.fillStyle = col;
  } else if (v.brakeT > 0.2) { c.fillStyle = "rgba(250,204,21,.95)"; c.fillText("◆ AIRBRAKE ◆", cx - 120, cy + H * 0.3); c.fillStyle = col; }
  if (v.flapT > 0.35) { c.fillText("FLAPS " + Math.round(v.flapT * 100) + "%", cx + 120, cy + H * 0.3); }
  c.fillText("GEAR " + (v.gearT > 0.98 ? "DN" : v.gearT < 0.02 ? "UP" : "▒▒"), cx, cy + H * 0.3);
  if (v.autoLand) {
    c.fillStyle = "rgba(56,189,248,.96)"; c.font = "bold 16px monospace";
    c.fillText(`🛬 AUTO-LAND · ${(v.landRw ? v.landRw.id : "RWY")} · ${v.landPhase}`, cx, cy - H * 0.28);
    c.fillStyle = col; c.font = "bold 14px monospace";
  } else if (!v.onGround && v.gearT > 0.5 && alt < 380) {
    const okSink = -v.vel.y < 14, okSpd = sp < v.P.approach * 1.45;
    c.fillStyle = (okSink && okSpd) ? "rgba(110,255,140,.95)" : "rgba(250,204,21,.95)";
    c.fillText(okSpd ? (alt < 40 ? "FLARE · CUT THROTTLE [S]" : "LANDING READY · TOUCHDOWN OK") : "SLOW DOWN · HOLD [B] AIRBRAKE", cx, cy - H * 0.25);
    c.fillStyle = col;
  }
  c.textAlign = "left";
  const armText = v === sr71 ? (v.reconCd > 0 ? "RECON CD " + v.reconCd.toFixed(1) + "S" : "RECON [LMB] READY")
    : v === darkstar ? ("PULSE GUN " + v.ammoGun + "   MAX M " + (v.maxMach || 0).toFixed(1))
      : v === f14 ? ("PA-54 " + v.ammoMsl + "   GUN " + v.ammoGun + "   SWP " + Math.round(lerp(20, 68, v.sweepT || 0)) + "°")
        : ((v === jet ? "MSL " + v.ammoMsl : "RKT " + v.ammoRkt + "  BMB " + v.ammoBomb) + "   GUN " + v.ammoGun);
  c.fillText(armText, cx + W * 0.25 - 4, cy + H * 0.2);
  if (v.stall && Math.sin(hudT * 12) > 0) { c.fillStyle = "rgba(255,80,60,.95)"; c.textAlign = "center"; c.font = "bold 24px monospace"; c.fillText("LOW SPEED · ADD THRUST", cx, cy - H * 0.21); }
  if (v.gcas) { c.fillStyle = "rgba(251,146,60,.98)"; c.textAlign = "center"; c.font = "bold 20px monospace"; c.fillText("▲ AUTO-GCAS · TERRAIN PULLOUT ▲", cx, cy - H * 0.17); }
  else if (!v.onGround && v.gearT < 0.45 && alt < 100 && v.vel.y < -4 && Math.sin(hudT * 10) > 0) { c.fillStyle = "rgba(255,80,60,.95)"; c.textAlign = "center"; c.font = "bold 22px monospace"; c.fillText("PULL UP · [G] GEAR / [L] AUTO-LAND", cx, cy - H * 0.17); }
  if (v.lock) { const [lx, ly, vis] = proj(v.lock.x, (v.lock.y || 0) + 1, v.lock.z); if (vis) { const lc = v.lock.lockCol || "rgba(255,90,70,.95)"; c.strokeStyle = lc; c.lineWidth = 2.2; c.save(); c.translate(lx, ly); c.rotate(Math.PI / 4); c.strokeRect(-15, -15, 30, 30); c.restore(); c.fillStyle = lc; c.textAlign = "center"; c.font = "bold 13px monospace"; c.fillText(v.lock.lockLabel || "LOCK", lx, ly - 26); } }
}

// =====================================================================
// BUDGET SURPLUS ARMY OF GHERKISTAN PURSUIT (fictional faction) (triggered when stealing cop car or tank!)
// They bought cheap clearance-bin RUSTBUCKET tanks & FLOPBED jets so they aren't very good.
// =====================================================================
const starDecalMat = new THREE.MeshBasicMaterial({ map: redStarTex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
const rusShellGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.85, 8); rusShellGeo.rotateX(Math.PI / 2);
const rusRktGeo = new THREE.CylinderGeometry(0.09, 0.09, 1.35, 8); rusRktGeo.rotateX(Math.PI / 2);

function buildRussianTank() {
  const root = new THREE.Group();
  const matOlive = MAT.rusOlive, matRust = MAT.rusRust, matDark = MAT.dark, matSteel = MAT.steel;
  // Sculpted low-profile TR-72 Tomatograd-era hull with glacis plate & sponsons
  mesh(polyLoft([
    hex6(-3.55, 1.66, 1.42, 1.06, 1.48, 0.44, 1.48),
    hex6(-1.85, 1.76, 1.48, 1.10, 1.56, 0.42, 1.56),
    hex6(2.15, 1.76, 1.48, 1.10, 1.56, 0.42, 1.56),
    hex6(3.62, 1.62, 0.98, 0.80, 1.44, 0.56, 1.44)
  ]), matOlive, root);
  // Kontakt-1 ERA reactive armor bricks on glacis (a couple slightly rusty/crooked!)
  for (let i = -3; i <= 3; i++) {
    mesh(boxG(0.38, 0.12, 0.34), i === 1 ? matRust : matOlive, root, i * 0.42, 1.32, 2.86, 0.36, 0, i === -2 ? 0.08 : 0);
    mesh(boxG(0.38, 0.12, 0.34), i === -1 ? matRust : matOlive, root, i * 0.42, 1.14, 3.24, 0.36);
  }
  // Rear engine grille louvers, driver hatch + periscopes, headlights + brush guards, tow hooks
  for (let i = 0; i < 7; i++) mesh(boxG(2.4, 0.05, 0.09), matDark, root, 0, 1.50, -1.85 - i * 0.21);
  mesh(boxG(1.05, 0.06, 1.15), matRust, root, 0.46, 1.51, -1.45); // rusty weld patch
  mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.08, 14), matOlive, root, 0, 1.50, 2.38);
  mesh(boxG(0.46, 0.09, 0.09), MAT.glassDk, root, 0, 1.54, 2.75);
  // Full ground-contact track loops + 6 ribbed Tomatograd-era road wheels + rear sprocket + front idler + ERA side skirts
  for (const s of [-1, 1]) {
    // Track runs (ground contact bottom, sloped front/rear climbs, upper return run, grouser tread links)
    mesh(boxG(0.60, 0.10, 5.45), MAT.rubber, root, s * 1.45, 0.06, -0.02);
    mesh(boxG(0.60, 0.08, 6.45), MAT.rubber, root, s * 1.45, 1.02, 0.02);
    mesh(boxG(0.60, 0.10, 1.05), MAT.rubber, root, s * 1.45, 0.42, 3.04, -0.76);
    mesh(boxG(0.60, 0.10, 1.08), MAT.rubber, root, s * 1.45, 0.44, -3.02, 0.76);
    for (let k = 0; k < 20; k++) mesh(boxG(0.64, 0.06, 0.10), matDark, root, s * 1.45, 0.03, -2.55 + k * 0.27);
    // Segmented armored side skirts + rusty ERA skirt patch + rubber mudflap
    for (let i = 0; i < 6; i++) mesh(boxG(0.14, 0.46, 0.96), (s < 0 && i === 2) ? matRust : matOlive, root, s * 1.80, 0.96, 2.55 - i * 1.02, 0, 0, -s * 0.05);
    mesh(boxG(0.06, 0.18, 6.4), matDark, root, s * 1.79, 0.64, 0.05);
    // 6 large road wheels w/ steel hubcaps + rear toothed drive sprocket + front idler
    for (let i = 0; i < 6; i++) {
      const wz = -2.4 + i * 0.96;
      mesh(cylX(0.39, 0.54, 16), matDark, root, s * 1.45, 0.48, wz);
      mesh(cylX(0.24, 0.58, 12), matOlive, root, s * 1.45, 0.48, wz);
      mesh(cylX(0.09, 0.62, 8), matSteel, root, s * 1.45, 0.48, wz);
    }
    mesh(cylX(0.37, 0.56, 14), matSteel, root, s * 1.45, 0.80, -3.32);
    mesh(cylX(0.33, 0.52, 14), matDark, root, s * 1.45, 0.78, 3.30);
    // Headlights w/ armored guards + rear red taillights
    mesh(boxG(0.24, 0.16, 0.14), matDark, root, s * 1.24, 1.38, 3.45);
    mesh(new THREE.CircleGeometry(0.06, 10), new THREE.MeshBasicMaterial({ color: 0xfef3c7, toneMapped: false }), root, s * 1.24, 1.38, 3.53);
    mesh(boxG(0.30, 0.03, 0.22), matSteel, root, s * 1.24, 1.48, 3.48);
    mesh(boxG(0.16, 0.10, 0.05), new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false }), root, s * 1.36, 1.34, -3.56);
    // Twin external diesel fuel drums + straps
    mesh(cylX(0.30, 1.15, 14), matRust, root, s * 0.72, 1.42, -3.65);
    mesh(boxG(0.04, 0.64, 0.64), matDark, root, s * 0.48, 1.42, -3.65);
    mesh(boxG(0.04, 0.64, 0.64), matDark, root, s * 0.96, 1.42, -3.65);
  }
  mesh(cylZ(0.11, 0.11, 1.2, 8), matDark, root, -1.35, 1.28, -3.25); // exhaust stub
  mesh(cylX(0.15, 2.75, 10), new THREE.MeshStandardMaterial({ color: 0x5c3d22, roughness: 0.95 }), root, 0, 1.02, -3.68); // unditching log
  // Detachable cast hemisphere "frying-pan" TR-72 dome turret (pops off on Turret Toss!)
  const turret = new THREE.Group(); turret.position.set(0, 1.48, 0.15); root.add(turret);
  mesh(new THREE.CylinderGeometry(1.36, 1.42, 0.14, 20), matDark, turret, 0, 0.05, 0);
  const dome = mesh(new THREE.SphereGeometry(1.44, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), matOlive, turret);
  dome.scale.set(1.08, 0.72, 1.20);
  // Cheek Kontakt-1 ERA wedges + Tucha smoke grenade tubes + Luna IR spotlight!
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) mesh(boxG(0.42, 0.34, 0.24), k === 1 && s > 0 ? matRust : matOlive, turret, s * (0.62 + k * 0.34), 0.42, 1.46 - k * 0.32, 0, s * 0.56);
    for (let k = 0; k < 4; k++) mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 8), matDark, turret, s * (1.28 + k * 0.06), 0.64, 0.72 - k * 0.22, 0.85, 0, -s * 0.45);
  }
  mesh(boxG(0.32, 0.28, 0.28), matDark, turret, 0.66, 0.54, 1.56); // Luna IR searchlight
  mesh(new THREE.CircleGeometry(0.11, 10), new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false }), turret, 0.66, 0.54, 1.71);
  mesh(boxG(0.76, 0.56, 0.64), matDark, turret, 0, 0.42, 1.48); // mantlet
  // Long 125mm barrel + thermal sleeve rings + bore evacuator + muzzle reference sensor
  const barrel = new THREE.Group(); barrel.position.set(0, 0.46, 1.6); turret.add(barrel);
  mesh(cylZ(0.11, 0.09, 4.7, 14), matOlive, barrel, 0, 0, 2.35);
  for (const bz of [1.1, 2.8, 3.7, 4.3]) mesh(cylZ(0.115, 0.115, 0.08, 12), matDark, barrel, 0, 0, bz);
  mesh(cylZ(0.165, 0.165, 0.85, 14), matRust, barrel, 0, 0, 2.08); // rusty bore evacuator
  mesh(cylZ(0.085, 0.085, 0.18, 10), matDark, barrel, 0, 0, 4.72);
  // Commander cupola + roof DShK heavy MG + radio antenna + red star emblems on turret cheeks
  mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.34, 14), matOlive, turret, -0.45, 0.96, -0.2);
  mesh(boxG(0.16, 0.18, 0.45), matDark, turret, -0.45, 1.24, 0.05);
  mesh(cylZ(0.028, 0.028, 1.15, 8), matDark, turret, -0.45, 1.26, 0.75);
  mesh(new THREE.CylinderGeometry(0.014, 0.02, 2.2, 6), matDark, turret, 0.72, 1.72, -0.85);
  for (const s of [-1, 1]) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), starDecalMat);
    st.position.set(s * 1.46, 0.48, -0.15); st.rotation.y = s * Math.PI / 2; turret.add(st);
  }
  // Comical welded "cope cage" slatted metal roof rack (Budget Surplus signature!)
  for (const [cx, cz] of [[-0.92, -0.75], [0.92, -0.75], [-0.92, 0.75], [0.92, 0.75]]) {
    mesh(boxG(0.06, 0.88, 0.06), matRust, turret, cx, 1.34, cz);
  }
  for (let i = -2; i <= 2; i++) mesh(boxG(2.05, 0.05, 0.09), matRust, turret, 0, 1.76, i * 0.36);
  for (const sx of [-0.95, 0.95]) mesh(boxG(0.06, 0.06, 1.62), matRust, turret, sx, 1.76, 0);
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 6), MAT.add(0xffaa30, 0.95));
  flash.position.set(0, 0, 4.85); flash.visible = false; barrel.add(flash);
  root.userData = { turret, barrel, flash };
  return root;
}

function buildRussianJet() {
  const root = new THREE.Group();
  const matMig = new THREE.MeshPhysicalMaterial({ color: 0xbac4ce, map: panelTex, roughness: 0.40, metalness: 0.34, clearcoat: 0.22, envMapIntensity: 1.35 });
  // Smooth tapered lofted MiG-21bis "Fishbed/Flopbed" fuselage (nose intake lip -> waist -> exhaust tail)
  mesh(polyLoft([
    round(7.35, 0.56, 0.56, 0, 16),
    round(6.6, 0.68, 0.68, 0, 16),
    round(4.4, 0.76, 0.76, 0, 16),
    round(1.0, 0.80, 0.78, 0, 16),
    round(-2.6, 0.74, 0.74, 0, 16),
    round(-5.5, 0.58, 0.58, 0, 16)
  ], false, true), matMig, root);
  // Metallic intake lip ring + recessed black intake throat + iconic green TiG-21 radar shock cone + nose pitot probe!
  mesh(new THREE.TorusGeometry(0.55, 0.07, 10, 20), MAT.steel, root, 0, 0, 7.34);
  mesh(cylZ(0.52, 0.52, 0.35, 16), MAT.dark, root, 0, 0, 7.18);
  mesh(new THREE.ConeGeometry(0.38, 1.75, 16), MAT.rusCone, root, 0, 0, 7.68, Math.PI / 2);
  mesh(cylZ(0.022, 0.012, 1.7, 6), MAT.steel, root, 0, -0.42, 8.05); // under-nose pitot boom
  // Blended dorsal avionics spine + framed bubble canopy with pilot helmet inside!
  mesh(polyLoft([
    hex6(2.5, 0.28, 1.02, 0.78, 0.34, 0.62, 0.20),
    hex6(-1.5, 0.30, 1.04, 0.76, 0.36, 0.60, 0.22),
    hex6(-4.8, 0.20, 0.92, 0.68, 0.26, 0.52, 0.14)
  ]), MAT.rusOlive, root);
  const can = mesh(new THREE.SphereGeometry(0.58, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), MAT.canopyClr, root, 0, 0.58, 3.35);
  can.scale.set(0.84, 0.92, 2.55);
  mesh(new THREE.SphereGeometry(0.19, 10, 8), MAT.white, root, 0, 0.88, 3.35); // pilot helmet
  mesh(boxG(0.36, 0.28, 0.42), MAT.dark, root, 0, 0.66, 3.15); // ejection seat headrest
  // Sharp cropped delta wings + boundary-layer wing fences + red stars + UB-16 rocket pods + R-3S Atoll missiles!
  for (const s of [-1, 1]) {
    mesh(wingPanel(
      { x: s * 0.72, y: -0.05, zLE: 2.45, zTE: -2.65, t: 0.24 },
      { x: s * 4.85, y: -0.16, zLE: -1.65, zTE: -2.68, t: 0.09 }
    ), matMig, root);
    mesh(boxG(0.05, 0.24, 1.85), MAT.steel, root, s * 2.95, 0.06, -1.45); // iconic TiG-21 wing fence!
    for (const wy of [0.10, -0.22]) {
      const st = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), starDecalMat);
      st.position.set(s * 2.85, wy, -1.35); st.rotation.x = -Math.PI / 2; root.add(st);
    }
    // Swept horizontal stabilators
    mesh(wingPanel(
      { x: s * 0.55, y: -0.04, zLE: -3.95, zTE: -5.35, t: 0.12 },
      { x: s * 2.35, y: -0.10, zLE: -5.05, zTE: -5.65, t: 0.06 }
    ), matMig, root);
    // Inboard rusty UB-16 rocket pod + outboard R-3S Atoll IR air-to-air missile
    mesh(boxG(0.08, 0.34, 0.9), MAT.dark, root, s * 2.15, -0.24, -0.65);
    mesh(cylZ(0.21, 0.21, 1.85, 12), MAT.rusRust, root, s * 2.15, -0.44, -0.65);
    mesh(cylZ(0.08, 0.08, 2.35, 10), MAT.white, root, s * 3.55, -0.36, -1.45);
    mesh(new THREE.ConeGeometry(0.08, 0.34, 10), MAT.dark, root, s * 3.55, -0.36, -0.12, Math.PI / 2);
  }
  // Tall swept vertical tailfin + ventral stabilizer fin + red star insignia on both sides
  const fin = mesh(new THREE.ExtrudeGeometry((() => {
    const sh = new THREE.Shape(); sh.moveTo(-2.5, 0.55); sh.lineTo(-4.7, 3.25); sh.lineTo(-5.68, 3.25); sh.lineTo(-5.38, 0.55); sh.closePath(); return sh;
  })(), { depth: 0.14, bevelEnabled: false }), matMig, root, 0.07, 0, 0);
  fin.rotation.y = -Math.PI / 2;
  const vfin = mesh(new THREE.ExtrudeGeometry((() => {
    const sh = new THREE.Shape(); sh.moveTo(-3.2, -0.60); sh.lineTo(-5.1, -1.42); sh.lineTo(-5.45, -1.42); sh.lineTo(-5.35, -0.60); sh.closePath(); return sh;
  })(), { depth: 0.10, bevelEnabled: false }), matMig, root, 0.05, 0, 0);
  vfin.rotation.y = -Math.PI / 2;
  for (const s of [-1, 1]) {
    const fst = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), starDecalMat);
    fst.position.set(s * 0.11, 2.08, -4.65); fst.rotation.y = s * Math.PI / 2; root.add(fst);
  }
  // Metallic exhaust nozzle + dual-core sputtering orange/blue Mach-diamond flame
  mesh(cylZ(0.46, 0.56, 0.95, 16), MAT.nozzle, root, 0, 0, -5.85);
  const flame = new THREE.Group(); flame.position.set(0, 0, -6.3); root.add(flame);
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.44, 3.8, 12, 1, true), MAT.add(0xff7a1a, 0.80));
  outer.rotation.x = -Math.PI / 2; outer.position.z = -1.9; flame.add(outer);
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.24, 2.0, 10, 1, true), MAT.add(0xbae6fd, 0.88));
  core.rotation.x = -Math.PI / 2; core.position.z = -1.0; flame.add(core);
  root.userData = { flame };
  return root;
}

const ARMY_CHATTER = [
  "📻 ARMY HQ: RUSTBUCKET #1 THREW A TRACK... AGAIN!",
  "📻 ARMY HQ: FLOPBED PILOT FORGOT TO REMOVE ENGINE COVERS!",
  "📻 ARMY HQ: TARGET LOCK FAILED — AIMING BY VIBES!",
  "📻 ARMY HQ: OUR SOUP-CAN TURRET ONLY TURNS LEFT TODAY!",
  "📻 ARMY HQ: CADET PILOT, THAT'S A PALM TREE NOT THE SUSPECT!",
  "📻 ARMY HQ: HALF OUR SHELLS ARE FROM 1963 — WATCH FOR DUDS!",
  "📻 ARMY HQ: FLOPBED FUEL GAUGE SAYS 'MAYBE'!"
];
const ARMY = {
  active: false, reason: "", graceT: 0, spawnT: 0, chatterT: 0, kills: 0,
  tanks: [], jets: [], shells: [], rockets: [], tossedTurrets: [],
  hudEl: null
};
window.__dgmArmyBlips = [];
(() => {
  const el = document.createElement("div");
  el.id = "dgm-army-hud";
  el.style.cssText = "position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:925;display:none;pointer-events:none;padding:6px 14px;border-radius:999px;background:rgba(127,29,29,.88);border:1.5px solid rgba(250,204,21,.85);color:#fef08a;font:800 13px/1.1 'Barlow Condensed',Impact,sans-serif;letter-spacing:1.1px;text-transform:uppercase;box-shadow:0 6px 20px rgba(0,0,0,.45);white-space:nowrap;";
  document.body.appendChild(el);
  ARMY.hudEl = el;
})();

function armyTargetPos() {
  const v = myVeh();
  if (v) return V3(v.x, v.y || gY(v.x, v.z), v.z);
  const me = C.ME || D;
  return V3(me.x, me.y != null ? me.y : gY(me.x, me.z), me.z);
}
function spawnRussianTank(nearPos) {
  let sx = nearPos.x + 125, sz = nearPos.z + 40;
  for (let tries = 0; tries < 24; tries++) {
    const a = rnd(0, Math.PI * 2), dist = rnd(105, 165);
    const tx = nearPos.x + Math.cos(a) * dist, tz = nearPos.z + Math.sin(a) * dist;
    if (C.groundH(tx, tz) > -0.25 && !C.solidAt(tx, tz)) { sx = tx; sz = tz; break; }
  }
  const m = buildRussianTank();
  const sy = gY(sx, sz);
  const h = Math.atan2(nearPos.x - sx, nearPos.z - sz);
  m.position.set(sx, sy, sz); m.rotation.y = h;
  scene.add(m);
  const rt = {
    kind: "tank", name: Math.random() < 0.5 ? "RB-7 RUSTBUCKET" : "SC-5 SOUP-CAN",
    mesh: m, x: sx, y: sy, z: sz, h, speed: 0, tYaw: 0,
    hp: 110, dead: false, deadT: 0, fireCd: rnd(2.2, 4.0), stallT: 0, nextStall: rnd(9, 17)
  };
  ARMY.tanks.push(rt);
  return rt;
}
function spawnRussianJet(nearPos) {
  const a = rnd(0, Math.PI * 2), dist = rnd(260, 360);
  const sx = nearPos.x + Math.cos(a) * dist, sz = nearPos.z + Math.sin(a) * dist;
  const sy = Math.max(gY(sx, sz), nearPos.y) + rnd(62, 102);
  const h = Math.atan2(nearPos.x - sx, nearPos.z - sz);
  const m = buildRussianJet();
  m.position.set(sx, sy, sz);
  scene.add(m);
  const rj = {
    kind: "jet", name: Math.random() < 0.55 ? "FB-2 FLOPBED" : "SF-9 SMOKEFROG",
    mesh: m, x: sx, y: sy, z: sz, h, pitch: 0, roll: 0, speed: rnd(50, 58),
    hp: 65, dead: false, crashing: false, deadT: 0, fireCd: rnd(2.5, 4.5),
    phase: rnd(0, 6.28), coughT: rnd(7, 14), pullUpT: 0, vy: 0
  };
  ARMY.jets.push(rj);
  return rj;
}
function triggerArmy(reason = "cop") {
  const wasActive = ARMY.active;
  ARMY.active = true;
  ARMY.reason = reason;
  ARMY.graceT = 18;
  ARMY.chatterT = Math.min(ARMY.chatterT || 7, 7);
  if (C.mode === "game" && !C.W.noHeat) {
    C.addHeat(Math.max(0, 36 - C.W.heat), reason === "tank" ? "TANK STOLEN — ARMY DEPLOYED!" : "COP CAR STOLEN — ARMY DEPLOYED!");
  }
  const tp = armyTargetPos();
  while (ARMY.tanks.filter((t) => !t.dead).length < 2) spawnRussianTank(tp);
  while (ARMY.jets.filter((j) => !j.dead && !j.crashing).length < 2) spawnRussianJet(tp);
  if (!wasActive) {
    C.toast("🚨 ARMY MOBILIZED! THE BUDGET SURPLUS ARMY OF GHERKISTAN IS COMING!", "red");
  }
}
function clearArmy() {
  ARMY.active = false; ARMY.reason = ""; ARMY.graceT = 0;
  for (const rt of ARMY.tanks) scene.remove(rt.mesh);
  for (const rj of ARMY.jets) scene.remove(rj.mesh);
  for (const s of ARMY.shells) scene.remove(s.m);
  for (const r of ARMY.rockets) scene.remove(r.m);
  for (const tt of ARMY.tossedTurrets) scene.remove(tt.m);
  ARMY.tanks.length = 0; ARMY.jets.length = 0; ARMY.shells.length = 0; ARMY.rockets.length = 0; ARMY.tossedTurrets.length = 0;
  window.__dgmArmyBlips = [];
  if (ARMY.hudEl) ARMY.hudEl.style.display = "none";
}
function damageArmyTank(rt, amt) {
  if (rt.dead) return;
  rt.hp -= amt;
  if (rt.hp <= 0) {
    rt.dead = true; rt.deadT = 0; ARMY.kills++;
    // Classic TR-72 Turret Toss! Detach turret and launch it spinning into the sky!
    const U = rt.mesh.userData;
    if (U && U.turret && U.turret.parent) {
      rt.mesh.updateMatrixWorld(true);
      const wp = V3(), wq = new THREE.Quaternion();
      U.turret.getWorldPosition(wp); U.turret.getWorldQuaternion(wq);
      U.turret.parent.remove(U.turret);
      U.turret.position.copy(wp); U.turret.quaternion.copy(wq);
      scene.add(U.turret);
      ARMY.tossedTurrets.push({ m: U.turret, p: wp, v: V3(rnd(-5, 5), rnd(22, 29), rnd(-5, 5)), rx: rnd(-7, 7), rz: rnd(-7, 7), t: 0 });
    }
    boom(rt.x, rt.y + 1.2, rt.z, 1.3, { src: "none", fromArmy: true, quiet: true });
    popText(rt.x, rt.y + 4.2, rt.z, pick(["TURRET TOSS! +$500", "BLOOP-BOOM! +$500", "RUST-TOAST! +$500"]), "#fde047");
    if (C.mode === "game") C.addCash(500, rt.name + " DESTROYED");
  }
}
function damageArmyJet(rj, amt) {
  if (rj.dead || rj.crashing) return;
  rj.hp -= amt;
  if (rj.hp <= 0) {
    rj.crashing = true; rj.deadT = 0; rj.vy = -8; ARMY.kills++;
    boom(rj.x, rj.y, rj.z, 1.15, { src: "none", fromArmy: true, quiet: true });
    popText(rj.x, rj.y + 3, rj.z, pick(["SMOKED FLOPBED! +$750", "FLOPBED DOWN! +$750", "EJECTED! +$750"]), "#fde047");
    if (C.mode === "game") C.addCash(750, rj.name + " SHOT DOWN");
  }
}
function hitArmyPoint(x, y, z, rTank, rJet, dmg) {
  if (window.__dgmStoryHitPoint && window.__dgmStoryHitPoint(x, y, z, rTank, rJet, dmg)) return true;
  if (window.__dgmBattleHitPoint && window.__dgmBattleHitPoint(x, y, z, rTank, rJet, dmg)) return true;
  if (window.__dgmIslandHitPoint && window.__dgmIslandHitPoint(x, y, z, rTank, rJet, dmg)) return true;
  for (const rt of ARMY.tanks) {
    if (rt.dead) continue;
    if (Math.hypot(rt.x - x, rt.z - z) < rTank && Math.abs((rt.y + 1.2) - y) < 2.8) { damageArmyTank(rt, dmg); return true; }
  }
  for (const rj of ARMY.jets) {
    if (rj.dead || rj.crashing) continue;
    if (Math.hypot(rj.x - x, rj.y - y, rj.z - z) < rJet) { damageArmyJet(rj, dmg); return true; }
  }
  return false;
}
function hitArmyArea(x, y, z, radius, dmg) {
  if (window.__dgmStoryHitArea) window.__dgmStoryHitArea(x, y, z, radius, dmg);
  if (window.__dgmBattleHitArea) window.__dgmBattleHitArea(x, y, z, radius, dmg);
  if (window.__dgmIslandHitArea) window.__dgmIslandHitArea(x, y, z, radius, dmg);
  for (const rt of ARMY.tanks) {
    if (rt.dead) continue;
    const d = Math.hypot(rt.x - x, rt.z - z);
    if (d < radius && Math.abs((rt.y + 1.2) - y) < radius * 0.7) damageArmyTank(rt, dmg * (1 - d / (radius * 1.2)));
  }
  for (const rj of ARMY.jets) {
    if (rj.dead || rj.crashing) continue;
    const d = Math.hypot(rj.x - x, rj.y - y, rj.z - z);
    if (d < radius + 5) damageArmyJet(rj, dmg * (1 - d / ((radius + 5) * 1.2)));
  }
}
function armySplashPlayer(x, y, z, power) {
  const tp = armyTargetPos(), d = Math.hypot(tp.x - x, tp.z - z);
  if (d > 14 * power) return;
  const k = clamp(1 - d / (14 * power), 0, 1);
  camState.shake += 0.65 * k;
  const nx = (tp.x - x) / (d || 1), nz = (tp.z - z) / (d || 1);
  if (!myVeh() && !D.onFoot && C.P) {
    C.P.vx += nx * 9 * k; C.P.vz += nz * 9 * k; C.P.vy = Math.max(C.P.vy || 0, 2.5 * k);
  }
}
function fireRussianTankShell(rt, tp) {
  const U = rt.mesh.userData; if (!U || !U.barrel) return;
  rt.mesh.updateMatrixWorld(true);
  const muzzle = U.barrel.localToWorld(V3(0, 0, 4.7));
  // Terrible aim: huge random scatter so they miss constantly!
  const yaw = rt.h + rt.tYaw + rnd(-0.26, 0.26);
  const dist = Math.hypot(tp.x - muzzle.x, tp.z - muzzle.z);
  const pitch = clamp(Math.atan2(tp.y - muzzle.y + dist * 0.08, dist) + rnd(-0.08, 0.08), -0.05, 0.36);
  const dir = V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize();
  const dud = Math.random() < 0.28;
  const m = new THREE.Mesh(rusShellGeo, MAT.add(dud ? 0x9ca3af : 0xff6b35, 0.95));
  m.position.copy(muzzle); scene.add(m);
  ARMY.shells.push({ m, p: muzzle, v: dir.multiplyScalar(72), t: 0, dud });
  if (U.flash) { U.flash.visible = true; U.flash.userData.t = 0.08; }
  C.emitSmoke(muzzle.x, muzzle.y, muzzle.z, 0.35, 1.3, 0.35, 0.7);
  if (Math.hypot(tp.x - rt.x, tp.z - rt.z) < 220) C.sfxBoom(0.45);
}
function fireRussianJetRocket(rj, tp) {
  const fwd = V3(Math.sin(rj.h), Math.sin(rj.pitch), Math.cos(rj.h)).normalize();
  // Wildly inaccurate unguided dumb rockets
  const aim = V3(tp.x - rj.x, tp.y - rj.y, tp.z - rj.z).normalize();
  const dir = fwd.clone().lerp(aim, 0.55).add(V3(rnd(-0.30, 0.30), rnd(-0.14, 0.14), rnd(-0.30, 0.30))).normalize();
  const pos = V3(rj.x + rnd(-2, 2), rj.y - 0.5, rj.z + rnd(-2, 2));
  const m = new THREE.Mesh(rusRktGeo, MAT.add(0xff8c42, 0.95));
  m.position.copy(pos); scene.add(m);
  ARMY.rockets.push({ m, p: pos, v: dir.multiplyScalar(118), t: 0 });
  if (Math.hypot(tp.x - rj.x, tp.z - rj.z) < 380) sfxWhoosh(0.35, 1100);
}
function updateArmy(dt) {
  if (window.__dgmStoryTrailerActive || (window.DGM_TOMATO_ISLAND && window.DGM_TOMATO_ISLAND.state && window.DGM_TOMATO_ISLAND.state.invasionActive)) {
    if (ARMY.active) clearArmy();
    if (ARMY.hudEl) ARMY.hudEl.style.display = "none";
    return;
  }
  const play = C.mode === "game";
  if (!play) {
    if (C.mode === "busted") clearArmy();
    if (ARMY.hudEl) ARMY.hudEl.style.display = "none";
    if (C.mode === "trailer") {
      for (let i = ARMY.tossedTurrets.length - 1; i >= 0; i--) {
        const tt = ARMY.tossedTurrets[i]; tt.t += dt;
        tt.v.y -= 18 * dt; tt.p.addScaledVector(tt.v, dt);
        const g = gY(tt.p.x, tt.p.z) + 0.55;
        if (tt.p.y < g) { tt.p.y = g; tt.v.y = Math.abs(tt.v.y) * 0.28; tt.v.x *= 0.6; tt.v.z *= 0.6; tt.rx *= 0.5; tt.rz *= 0.5; }
        tt.m.position.copy(tt.p); tt.m.rotation.x += tt.rx * dt; tt.m.rotation.z += tt.rz * dt;
        if (tt.t < 4 && Math.random() < dt * 14) C.emitSmoke(tt.p.x, tt.p.y, tt.p.z, 0.35, 1.5, 0.4, 0.2);
        if (tt.t > 12) { scene.remove(tt.m); ARMY.tossedTurrets.splice(i, 1); }
      }
    }
    return;
  }
  const tp = armyTargetPos();
  if (ARMY.active) {
    ARMY.graceT = Math.max(0, ARMY.graceT - dt);
    const stolenVehicleActive = myVeh() === tank || (!D.onFoot && !myVeh() && C.P && C.P.kind === "cop");
    if (ARMY.graceT <= 0 && !stolenVehicleActive && C.W.stars === 0) {
      C.toast("📻 ARMY STANDING DOWN — THEY RAN OUT OF DIESEL", "gold");
      clearArmy();
      return;
    }
    // Keep up to 2 T-72s and 2 MiG-21s rolling in (slowly, because Tomatograd logistics!)
    ARMY.spawnT -= dt;
    if (ARMY.spawnT <= 0) {
      ARMY.spawnT = 8.5;
      if (ARMY.tanks.filter((t) => !t.dead).length < 2) spawnRussianTank(tp);
      if (ARMY.jets.filter((j) => !j.dead && !j.crashing).length < 2) spawnRussianJet(tp);
    }
    ARMY.chatterT -= dt;
    if (ARMY.chatterT <= 0) {
      ARMY.chatterT = rnd(14, 22);
      C.toast(pick(ARMY_CHATTER), "red");
    }
  }
  // --- Update Tomatograd Tanks ---
  for (let i = ARMY.tanks.length - 1; i >= 0; i--) {
    const rt = ARMY.tanks[i], U = rt.mesh.userData;
    if (U && U.flash && U.flash.visible) { U.flash.userData.t -= dt; if (U.flash.userData.t <= 0) U.flash.visible = false; }
    if (rt.dead) {
      rt.deadT += dt;
      if (Math.random() < dt * 7) C.emitSmoke(rt.x, rt.y + 1.3, rt.z, 0.45, 2.2, 0.5, 0.12);
      if (rt.deadT > 16) { scene.remove(rt.mesh); ARMY.tanks.splice(i, 1); }
      continue;
    }
    const dx = tp.x - rt.x, dz = tp.z - rt.z, dist = Math.hypot(dx, dz);
    // Despawn & redeploy if player sped way out of range (these tanks are super slow!)
    if (dist > 460) { scene.remove(rt.mesh); ARMY.tanks.splice(i, 1); continue; }
    // Random stalls / thrown tracks!
    rt.nextStall -= dt;
    if (rt.stallT > 0) {
      rt.stallT -= dt;
      rt.speed *= Math.exp(-dt * 4);
      if (Math.random() < dt * 10) C.emitSmoke(rt.x, rt.y + 1.5, rt.z, 0.55, 2.0, 0.5, 0.14);
    } else if (rt.nextStall <= 0) {
      rt.stallT = rnd(2.6, 4.0); rt.nextStall = rnd(14, 24);
      if (dist < 180) popText(rt.x, rt.y + 3.2, rt.z, pick(["STALLED!", "THROWN TRACK!", "ENGINE SPUTTER!"]), "#fb923c");
    } else {
      const wantH = Math.atan2(dx, dz);
      const dh = wrapA(wantH - rt.h);
      rt.h = wrapA(rt.h + clamp(dh, -0.55 * dt, 0.55 * dt));
      const wantSpd = dist > 52 ? 10.5 : dist < 28 ? 0 : 5.5;
      rt.speed = lerp(rt.speed, wantSpd * Math.max(0.2, Math.cos(dh)), dt * 1.4);
    }
    const nx = rt.x + Math.sin(rt.h) * rt.speed * dt, nz = rt.z + Math.cos(rt.h) * rt.speed * dt;
    if (!C.solidAt(nx, nz) && C.groundH(nx, nz) > -0.3) { rt.x = nx; rt.z = nz; }
    else { rt.h = wrapA(rt.h + 0.9 * dt); rt.speed *= 0.4; }
    rt.y = gY(rt.x, rt.z);
    // Constant smoky diesel exhaust
    if (Math.random() < dt * 9) {
      C.emitSmoke(rt.x - Math.sin(rt.h) * 3.4, rt.y + 1.35, rt.z - Math.cos(rt.h) * 3.4, 0.3, 1.5, 0.45, 0.16);
    }
    // Slow creaky turret traversal + lousy aim wobble
    const aimH = Math.atan2(dx, dz) + Math.sin(C.gameTime * 1.3 + i * 2) * 0.16;
    const rel = wrapA(aimH - rt.h);
    rt.tYaw = wrapA(rt.tYaw + clamp(wrapA(rel - rt.tYaw), -0.48 * dt, 0.48 * dt));
    if (U && U.turret && U.turret.parent === rt.mesh) U.turret.rotation.y = rt.tYaw;
    rt.mesh.position.set(rt.x, rt.y, rt.z);
    rt.mesh.rotation.set(0, rt.h, 0);
    // Fire inaccurate cannon every 4.5-6.5s
    rt.fireCd -= dt;
    if (rt.fireCd <= 0 && rt.stallT <= 0 && dist < 250 && dist > 22 && Math.abs(wrapA(rel - rt.tYaw)) < 0.42) {
      rt.fireCd = rnd(4.5, 6.5);
      fireRussianTankShell(rt, tp);
    }
  }
  // --- Update Tomatograd TiG-21 Jets ---
  for (let i = ARMY.jets.length - 1; i >= 0; i--) {
    const rj = ARMY.jets[i], U = rj.mesh.userData;
    if (rj.dead) { scene.remove(rj.mesh); ARMY.jets.splice(i, 1); continue; }
    if (rj.crashing) {
      rj.deadT += dt;
      rj.vy -= 18 * dt;
      rj.h += dt * 2.4;
      rj.roll += dt * 5.2;
      rj.pitch = clamp(rj.pitch - dt * 0.6, -1.1, 0.4);
      rj.x += Math.sin(rj.h) * rj.speed * 0.65 * dt;
      rj.z += Math.cos(rj.h) * rj.speed * 0.65 * dt;
      rj.y += rj.vy * dt;
      if (Math.random() < dt * 20) C.emitSmoke(rj.x, rj.y, rj.z, 0.65, 2.8, 0.6, 0.14);
      rj.mesh.position.set(rj.x, rj.y, rj.z);
      rj.mesh.rotation.set(-rj.pitch, rj.h, rj.roll, "YXZ");
      if (rj.y <= gY(rj.x, rj.z) + 1.5 || rj.deadT > 6) {
        boom(rj.x, gY(rj.x, rj.z), rj.z, 1.5, { src: "none", fromArmy: true, quiet: true });
        rj.dead = true;
      }
      continue;
    }
    rj.phase += dt;
    const dx = tp.x - rj.x, dz = tp.z - rj.z, dist = Math.hypot(dx, dz);
    if (dist > 780) { scene.remove(rj.mesh); ARMY.jets.splice(i, 1); continue; }
    // Clumsy wide turns & panic pull-ups if too close
    if (dist < 115 && rj.pullUpT <= 0) {
      rj.pullUpT = rnd(3.2, 4.8);
      if (dist < 130 && Math.random() < 0.45) popText(rj.x, rj.y - 3, rj.z, pick(["TOO CLOSE!", "MISSED WIDE!", "PULL UP!"]), "#fca5a5");
    }
    let wantH = Math.atan2(dx, dz);
    if (rj.pullUpT > 0) { rj.pullUpT -= dt; wantH = wrapA(wantH + Math.PI * 0.72); }
    const dh = wrapA(wantH - rj.h);
    const turn = clamp(dh, -0.68 * dt, 0.68 * dt); // clumsy turning radius
    rj.h = wrapA(rj.h + turn);
    const groundAlt = Math.max(gY(rj.x, rj.z), tp.y);
    const wantY = rj.pullUpT > 0 ? groundAlt + 95 : groundAlt + clamp(dist * 0.24, 34, 92);
    const wantPitch = clamp((wantY - rj.y) * 0.012, -0.22, 0.28);
    rj.pitch = lerp(rj.pitch, wantPitch, dt * 1.8);
    // Visible Tomatograd surplus flight wobble!
    const wobble = Math.sin(rj.phase * 2.8) * 0.22;
    rj.roll = lerp(rj.roll, clamp(-dh * 0.85, -0.75, 0.75) + wobble, dt * 3.0);
    // Occasional engine cough
    rj.coughT -= dt;
    if (rj.coughT <= 0) {
      rj.coughT = rnd(9, 16);
      rj.pitch -= 0.1;
      C.emitSmoke(rj.x, rj.y, rj.z, 0.9, 3.0, 0.8, 0.12);
      if (dist < 260) popText(rj.x, rj.y - 4, rj.z, "ENGINE COUGH!", "#fdba74");
    }
    const csP = Math.cos(rj.pitch);
    rj.x += Math.sin(rj.h) * csP * rj.speed * dt;
    rj.z += Math.cos(rj.h) * csP * rj.speed * dt;
    rj.y = Math.max(gY(rj.x, rj.z) + 20, rj.y + Math.sin(rj.pitch) * rj.speed * dt);
    rj.mesh.position.set(rj.x, rj.y, rj.z);
    rj.mesh.rotation.set(-rj.pitch, rj.h, rj.roll, "YXZ");
    if (U && U.flame) { U.flame.scale.setScalar(0.65 + Math.random() * 0.65); }
    // Thick black kerosene smoke trail!
    if (Math.random() < dt * 16) {
      C.emitSmoke(rj.x - Math.sin(rj.h) * 6.5, rj.y, rj.z - Math.cos(rj.h) * 6.5, 0.48, 2.2, 0.55, 0.16);
    }
    // Wildly inaccurate strafing rocket salvo
    rj.fireCd -= dt;
    if (rj.fireCd <= 0 && rj.pullUpT <= 0 && dist > 125 && dist < 340 && Math.abs(dh) < 0.45) {
      rj.fireCd = rnd(4.2, 6.2);
      fireRussianJetRocket(rj, tp);
      fireRussianJetRocket(rj, tp);
    }
  }
  // --- Update Tomatograd Tank Shells (with comic DUDS!) ---
  for (let i = ARMY.shells.length - 1; i >= 0; i--) {
    const s = ARMY.shells[i]; s.t += dt;
    s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt);
    s.m.position.copy(s.p); s.m.lookAt(_v1.copy(s.p).add(s.v));
    if (Math.random() < 0.5) C.emitSmoke(s.p.x, s.p.y, s.p.z, 0.16, 0.5, 0.08, 0.35);
    const g = gY(s.p.x, s.p.z);
    if (s.t > 6 || s.p.y <= g || (s.p.y < g + 16 && C.solidAt(s.p.x, s.p.z))) {
      scene.remove(s.m); ARMY.shells.splice(i, 1);
      if (s.dud) {
        C.emitSparks(s.p.x, Math.max(s.p.y, g) + 0.2, s.p.z, 5);
        C.emitSmoke(s.p.x, Math.max(s.p.y, g) + 0.2, s.p.z, 0.25, 1.0, 0.4, 0.65);
        if (Math.hypot(tp.x - s.p.x, tp.z - s.p.z) < 160) popText(s.p.x, Math.max(s.p.y, g) + 1.8, s.p.z, "DUD!", "#cbd5e1");
      } else {
        boom(s.p.x, Math.max(s.p.y, g), s.p.z, 0.72, { src: "none", fromArmy: true, quiet: true });
        armySplashPlayer(s.p.x, s.p.y, s.p.z, 0.75);
      }
    }
  }
  // --- Update Tomatograd MiG Rockets ---
  for (let i = ARMY.rockets.length - 1; i >= 0; i--) {
    const r = ARMY.rockets[i]; r.t += dt;
    r.v.y -= 3.5 * dt; r.p.addScaledVector(r.v, dt);
    r.m.position.copy(r.p); r.m.lookAt(_v1.copy(r.p).add(r.v));
    if (Math.random() < 0.7) C.emitSmoke(r.p.x, r.p.y, r.p.z, 0.24, 0.8, 0.1, 0.45);
    const g = gY(r.p.x, r.p.z);
    if (r.t > 5.5 || r.p.y <= g || (r.p.y < g + 14 && C.solidAt(r.p.x, r.p.z))) {
      scene.remove(r.m); ARMY.rockets.splice(i, 1);
      boom(r.p.x, Math.max(r.p.y, g), r.p.z, 0.65, { src: "none", fromArmy: true, quiet: true });
      armySplashPlayer(r.p.x, r.p.y, r.p.z, 0.65);
    }
  }
  // --- Update TR-72 Tossed Turrets ---
  for (let i = ARMY.tossedTurrets.length - 1; i >= 0; i--) {
    const tt = ARMY.tossedTurrets[i]; tt.t += dt;
    tt.v.y -= 18 * dt; tt.p.addScaledVector(tt.v, dt);
    const g = gY(tt.p.x, tt.p.z) + 0.55;
    if (tt.p.y < g) { tt.p.y = g; tt.v.y = Math.abs(tt.v.y) * 0.28; tt.v.x *= 0.6; tt.v.z *= 0.6; tt.rx *= 0.5; tt.rz *= 0.5; }
    tt.m.position.copy(tt.p); tt.m.rotation.x += tt.rx * dt; tt.m.rotation.z += tt.rz * dt;
    if (tt.t < 4 && Math.random() < dt * 14) C.emitSmoke(tt.p.x, tt.p.y, tt.p.z, 0.35, 1.5, 0.4, 0.2);
    if (tt.t > 12) { scene.remove(tt.m); ARMY.tossedTurrets.splice(i, 1); }
  }
  // --- Sync minimap/big-map blips & HUD badge ---
  const blips = [];
  let liveT = 0, liveJ = 0;
  for (const rt of ARMY.tanks) if (!rt.dead) { liveT++; blips.push({ x: rt.x, z: rt.z, kind: "tank", dead: false }); }
  for (const rj of ARMY.jets) if (!rj.dead && !rj.crashing) { liveJ++; blips.push({ x: rj.x, z: rj.z, kind: "jet", dead: false }); }
  window.__dgmArmyBlips = blips;
  if (ARMY.hudEl) {
    if (ARMY.active && (liveT > 0 || liveJ > 0)) {
      ARMY.hudEl.style.display = "block";
      ARMY.hudEl.textContent = `⚑ GHERKISTAN SURPLUS ARMY · ${liveT} RUSTBUCKETS · ${liveJ} FLOPBEDS`;
    } else {
      ARMY.hudEl.style.display = "none";
    }
  }
}
window.addEventListener("dgm-stole-cop", () => triggerArmy("cop"));

// =====================================================================
// MAIN TICK (wraps the expansion updater)
// =====================================================================
let prevVeh = null;
function onEnter(v) {
  C.toast(v === tank ? "🪖 BRINEBREAKER ONLINE · LMB/SPACE FIRE · RMB/F COAX · C SIGHT"
    : v === f14 ? "🛩️ PK-14D DILLCAT (DNS GHERKIN) · [W]+[SHIFT] STEAM CATAPULT · SWING-WINGS AUTO · [R] PA-54 PICKLENIX · [L] AUTO-LAND"
    : v === jet ? "🛩️ DW-1 DILLWING · W/S THR · SHIFT AB · B AIRBRAKE · L AUTO-LAND · G GEAR"
    : v === gunship ? "🦅 GP-4 GHOSTPICKLE · [O] AIRBORNE ORBIT + FLIR GUNNER · [1/2/3] 25/40/105MM · [L] AUTO-LAND"
    : v === sr71 ? "🖤 BPX-3 BLACKPICKLE · MACH 3.3 RECON · SHIFT RAMJET AB · B DRAG CHUTE · LMB RECON SCAN · L AUTO-LAND"
    : v === darkstar ? "⚡ HX-10 BRINE COMET · HOLD SHIFT PAST MACH 3 FOR SCRAMJET PLASMA · B AIRBRAKE · L AUTO-LAND"
    : "🐗 HOG-7 BRINEHOG · W/S THR · B AIRBRAKE · L AUTO-LAND · LMB BRRRT · Q BOMBS", "gold");
  if (C.mode === "game") C.addHeat(Math.max(0, 31 - C.W.heat), "STOLEN MILITARY HARDWARE!");
  if (v.mil === "air") { if (v.wreckT > 0) { v.wreckT = 0; resetAir(v); } v.abandoned = false; v.autoLand = false; v.landPhase = ""; v.mesh.visible = true; v.camPos = null; }
  if (v === tank) { tank.aimYaw = tank.h + tank.tYaw; tank.aimPitch = tank.gunEl; if (C.mode === "game") triggerArmy("tank"); }
  MK.mx = MK.my = 0;
}
function onExit(v) {
  camera.up.set(0, 1, 0);
  if (sightActive || flirApplied) { C.canvas.style.filter = ""; sightActive = false; flirApplied = ""; }
  tank.sight = false;
  if (v === gunship) { gunship.gunner = false; gunship.orbit = false; }
  if (v.mil === "air") v.autoLand = false;
  if (v.mil === "air" && !v.onGround && v.wreckT <= 0) { v.abandoned = true; C.toast("🪂 DILLY BAILED OUT — THE " + v.name + " IS ON ITS OWN", "red"); D.y = Math.max(D.y, gY(D.x, D.z)); }
  if (v.mil === "air" && v.onGround) { v.vel.multiplyScalar(0.3); }
}
const _base = window.__dgmUpdateExp;
window.__dgmUpdateExp = function (dt) {
  _base(dt);
  try { milTick(dt); } catch (e) { console.error("[dgm-military]", e); }
};
function milTick(dt) {
  const v = myVeh();
  if (v !== prevVeh) { if (prevVeh) onExit(prevVeh); if (v) onEnter(v); prevVeh = v; }
  if (v && (C.mode === "busted")) { C.exitVehicle(true); return; }
  const play = C.mode === "game", sdt = C.mode === "pause" ? 0 : dt;
  locs.update(dt);
  if (play || C.mode === "trailer") {
    if (play && (v === tank || tank.speed !== 0)) updateTank(sdt, play && v === tank);
    if (play) for (const a of [jet, f14, hog, gunship, sr71, darkstar]) updateAir(a, sdt, v === a);
    updateBullets(sdt); updateShells(sdt); updateMissiles(sdt);
    updateArmy(sdt);
  }
  // FX housekeeping
  for (let i = RINGS.length - 1; i >= 0; i--) { const r = RINGS[i]; r.t += sdt; const u = r.t / r.life; r.m.scale.setScalar(1 + u * r.r); r.m.material.opacity = 0.9 * (1 - u); if (u >= 1) { scene.remove(r.m); RINGS.splice(i, 1); } }
  flashLight.intensity *= Math.exp(-sdt * 14); updateFireballs(sdt);
  for (let i = SMOKERS.length - 1; i >= 0; i--) { const s = SMOKERS[i]; s.t -= sdt; if (Math.random() < sdt * 10) C.emitSmoke(s.c.x, (s.c.y || 0) + 1.2, s.c.z, 0.3, 1.4, 0.4, 0.3); if (s.t <= 0) SMOKERS.splice(i, 1); }
  for (let i = CRUSHED.length - 1; i >= 0; i--) { const k = CRUSHED[i]; k.t += sdt; if (k.t > 25 || Math.hypot(k.c.x - k.x, k.c.z - k.z) > 30) { k.c.mesh.scale.set(1, 1, 1); CRUSHED.splice(i, 1); } }
  audioUpdate(dt);
  if (v && play) {
    D.hp = 100;
    let cam;
    if (v === tank) {
      D.x = tank.x; D.y = tank.y + 1.2; D.z = tank.z; D.h = tank.h; D.vx = tank.vx; D.vz = tank.vz; D.vy = 0;
      cam = tankCamera(dt);
      C.showPrompt(`🪖 ${tank.name} · ${Math.round(Math.abs(tank.speed) * 2.237)} MPH · [WASD] Drive · [Mouse/Arrows] Aim · [LMB/Space] Cannon · [RMB/F] Coax · [C] Sight · [E] Exit`);
    } else if (v.wreckT <= 0) {
      D.x = v.x; D.y = v.y + 1.5; D.z = v.z; D.h = v.h; D.vx = v.vel.x; D.vz = v.vel.z; D.vy = 0;
      cam = airCamera(v, dt);
      C.showPrompt(v === f14 ? `🛩️ PK-14D · SWEEP ${Math.round(lerp(20, 68, v.sweepT || 0))}° · [W/S] Thr · [Shift] AB · [A/D] Bank · [Space/Ctrl] Climb/Dive · [B] Brake · [L] Land · [R] PA-54 · [LMB] Gun · [C] Cam · [E] Exit`
        : v === jet ? `🛩️ DW-1 · [W/S] Thr · [Shift] AB · [A/D] Bank · [Space/Ctrl] Climb/Dive · [B] Brake · [L] Land · [G] Gear · [LMB] Gun · [R] Msl · [C] Cam · [E] Exit`
        : v === gunship ? (gunship.gunner ? `🦅 GHOSTPICKLE FLIR · [Mouse/WASD] Aim · [1] 25mm · [2] 40mm · [3] 105mm · [LMB/Space] Fire · [Z/RMB] Zoom · [V] FLIR · [X] Flares · [C] Chase · [O] Pilot`
          : `🦅 GP-4 GHOSTPICKLE · [O] Orbit+FLIR · [C] Gunner · [W/S] Thr · [A/D] Bank · [Space/Ctrl] Climb/Dive · [L] Land · [G] Gear · [X] Flares · [E] Exit`)
        : v === sr71 ? `🖤 BPX-3 · [W/S] Thr · [Shift] Ramjet AB · [A/D] Bank · [Space/Ctrl] Climb/Dive · [B] Brake/Chute · [LMB/F] Recon · [L] Land · [G] Gear · [C] Cam · [E] Exit`
        : v === darkstar ? `⚡ HX-10 · [W/S] Thr · [Shift] Scramjet · [A/D] Bank · [Space/Ctrl] Climb/Dive · [B] Brake · [LMB] Gun · [L] Land · [G] Gear · [C] Cam · [E] Exit`
        : `🐗 HOG-7 · [W/S] Thr · [A/D] Bank · [Space/Ctrl] Climb/Dive · [B] Brake · [L] Land · [G] Gear · [LMB] BRRRT · [R] Rkt · [Q] Bomb · [C] Cam · [E] Exit`);
    }
    if (cam && !window.__dgmStoryTrailerActive) {
      const sh = Math.min(camState.shake, 1.2) * 0.35; camState.shake *= Math.exp(-dt * 4.5);
      cam[0] += rnd(-sh, sh); cam[1] += rnd(-sh, sh); cam[2] += rnd(-sh, sh);
      if (v === tank || (v === gunship && gunship.gunner)) camera.up.set(0, 1, 0);
      C.camOverride = cam;
      camera.position.set(cam[0], cam[1], cam[2]); camera.lookAt(cam[3], cam[4], cam[5]); camera.updateMatrixWorld();
    }
    MK.mx = 0; MK.my = 0;
  } else { MK.mx = 0; MK.my = 0; }
  if (window.__dgmStoryTrailerActive) { hudEl.style.display = "none"; hudCv.style.display = "none"; }
  else hudUpdate(dt);
}

// ---------------------------------------------------------------- menu extras: fast travel
(() => {
  const menu = document.getElementById("dgm-exp-menu"); if (!menu) return;
  const grids = [...menu.querySelectorAll(".dgm-grid")], h4 = [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
  const grid = h4 && h4.nextElementSibling; if (!grid) return;
  const mk = (label, fn) => { const b = document.createElement("button"); b.className = "dgm-btn"; b.textContent = label; b.onclick = (e) => { e.stopPropagation(); fn(); C.toggleMenu(false); }; grid.appendChild(b); };
  const go = (x, z, h, name) => { if (EXP.veh) C.exitVehicle(true); if (EXP.interior && window.DGM_EXP) window.DGM_EXP.exitInterior(true); C.avatarOnFoot(x, z, h); C.camState.init = false; C.toast("📍 " + name, "gold"); };
  mk("✈ Travel: Gherkin Field", () => go(1532, -1040, Math.PI, LOC.AIRPORT.name.toUpperCase()));
  mk("✪ Travel: Fort Brinewater", () => go(1300, -1125, Math.PI, LOC.BASE.name.toUpperCase()));
  void grids;
})();

// ---------------------------------------------------------------- public API (tests / trailer)
window.DGM_MIL = {
  vehs: MILV, locations: locs, runways: RUNWAYS,
  army: {
    trigger: (r = "cop") => triggerArmy(r),
    clear: () => clearArmy(),
    damage(kind, idx = 0, amt = 120) { const a = kind === "jet" ? ARMY.jets[idx] : ARMY.tanks[idx]; if (!a) return; if (kind === "jet") damageArmyJet(a, amt); else damageArmyTank(a, amt); },
    get state() {
      return {
        active: ARMY.active, reason: ARMY.reason, kills: ARMY.kills,
        tanks: ARMY.tanks.map((t) => ({ name: t.name, x: +t.x.toFixed(1), y: +t.y.toFixed(1), z: +t.z.toFixed(1), hp: Math.round(t.hp), dead: t.dead, stalled: t.stallT > 0 })),
        jets: ARMY.jets.map((j) => ({ name: j.name, x: +j.x.toFixed(1), y: +j.y.toFixed(1), z: +j.z.toFixed(1), hp: Math.round(j.hp), dead: j.dead, crashing: j.crashing })),
        tossedTurrets: ARMY.tossedTurrets.length,
        shells: ARMY.shells.length,
        rockets: ARMY.rockets.length
      };
    }
  },
  gunship: {
    orbit: (on) => toggleGunshipOrbit(on),
    gunner: (on) => toggleGunshipGunner(on),
    wep: (i) => selectGunshipWep(i),
    flir: (m) => { gunship.flir = m % 3; },
    zoom: (z) => { gunship.zoomIdx = z % AC130_ZOOMS.length; },
    aim: (x, z) => { gunship.gunAimX = x; gunship.gunAimZ = z; gunship.orbitCx = x; gunship.orbitCz = z; },
    fire: () => fireGunship()
  },
  trailer: {
    poseAir(id, o) {
      const v = MILV[id]; if (!v || v.mil !== "air") return;
      v.x = o.x; v.y = o.y; v.z = o.z;
      v.q.setFromEuler(new THREE.Euler(o.pitch || 0, o.h || 0, o.roll || 0, "YXZ"));
      v.onGround = !!o.onGround;
      v.gear = v.gearT = o.gear != null ? o.gear : 0;
      v.throttle = o.throttle != null ? o.throttle : 1;
      v.abOn = !!o.ab;
      v.scramjet = !!o.scramjet;
      v.mach = o.mach != null ? o.mach : 0;
      v.brakeT = o.brake || 0;
      v.vel.copy(fwdOf(v)).multiplyScalar(o.speed != null ? o.speed : 80);
      animAir(v, o.dt || 0.016, true);
    },
    poseTank(x, z, h, tYaw = 0, gunEl = 0.05) {
      tank.x = x; tank.z = z; tank.y = gY(x, z); tank.h = h; tank.tYaw = tYaw; tank.gunEl = gunEl; tank.speed = 0;
      tank.mesh.position.set(x, tank.y, z); tank.mesh.rotation.set(0, h, 0, "YXZ");
      const U = tank.mesh.userData;
      if (U.turret) U.turret.rotation.y = tYaw;
      if (U.gun) U.gun.rotation.x = -gunEl;
    },
    fireTank() { tank.reload = 0; tank.ammo = Math.max(tank.ammo, 10); fireCannon(); },
    ring(x, y, z, r = 90, col = 0xffffff, life = 0.9) { shockRing(x, y, z, r, col, life); },
    angelFlares() {
      const v = gunship, p = worldPt(v, 0, 1.6, -9.5), lt = leftOf(v), up = upOf(v);
      for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
        const fan = 10 + k * 4.5, lift = 5 - k * 1.4;
        const vx = v.vel.x * 0.25 + lt.x * s * fan + up.x * lift;
        const vy = v.vel.y * 0.25 + lt.y * s * fan + up.y * lift - 2.0;
        const vz = v.vel.z * 0.25 + lt.z * s * fan + up.z * lift;
        C.spawnQ(1, p.x, p.y, p.z, vx, vy, vz, 2.2, 1.8, 1, 0.88, 0.55, 5.5, 0.85);
        C.spawnQ(0, p.x, p.y, p.z, vx * 0.8, vy * 0.8, vz * 0.8, 2.6, 1.4, 0.94, 0.94, 0.94, 1.2, 0.85);
      }
    },
    armyDemo(tx, tz, th, jx, jy, jz, jh) {
      clearArmy();
      const tm = buildRussianTank(); const ty = gY(tx, tz);
      tm.position.set(tx, ty, tz); tm.rotation.set(0, th, 0, "YXZ"); scene.add(tm);
      const rt = { kind: "tank", name: "RB-7 RUSTBUCKET", mesh: tm, x: tx, y: ty, z: tz, h: th, tYaw: 0, speed: 0, hp: 90, dead: false, deadT: 0, stallT: 0, fireCd: 99, smokeT: 0, turretPhase: 0 };
      ARMY.tanks.push(rt);
      const jm = buildRussianJet(); jm.position.set(jx, jy, jz); jm.rotation.set(0, jh, 0, "YXZ"); scene.add(jm);
      const rj = { kind: "jet", name: "FB-2 FLOPBED", mesh: jm, x: jx, y: jy, z: jz, h: jh, pitch: 0, roll: 0, speed: 55, hp: 65, dead: false, crashing: false, deadT: 0, fireCd: 99, phase: 0, coughT: 99, pullUpT: 0, vy: 0 };
      ARMY.jets.push(rj);
      return { tank: rt, jet: rj };
    },
    armyStep(dt, jx, jy, jz, jh, roll = 0) {
      const rt = ARMY.tanks[0];
      if (rt && !rt.dead && Math.random() < dt * 16) C.emitSmoke(rt.x - Math.sin(rt.h) * 3.1, rt.y + 1.5, rt.z - Math.cos(rt.h) * 3.1, 0.42, 1.6, 0.45, 0.14);
      const rj = ARMY.jets[0];
      if (rj && !rj.dead) {
        rj.x = jx; rj.y = jy; rj.z = jz; rj.h = jh; rj.roll = roll;
        rj.mesh.position.set(jx, jy, jz); rj.mesh.rotation.set(0, jh, roll, "YXZ");
        if (Math.random() < dt * 28) C.emitSmoke(jx - Math.sin(jh) * 7.8, jy, jz - Math.cos(jh) * 7.8, 0.55, 2.1, 0.4, 0.16);
      }
    },
    armyToss() { const rt = ARMY.tanks[0]; if (rt && !rt.dead) damageArmyTank(rt, 999); },
    clear() {
      clearArmy();
      for (const a of [jet, f14, hog, gunship, sr71, darkstar]) { resetAir(a); animAir(a, 0.016, false); }
      Object.assign(tank, { x: tank.home.x, z: tank.home.z, y: gY(tank.home.x, tank.home.z), h: tank.home.h, tYaw: 0, gunEl: 0, speed: 0 });
      tank.mesh.position.set(tank.x, tank.y, tank.z); tank.mesh.rotation.set(0, tank.h, 0, "YXZ");
      if (tank.mesh.userData.turret) tank.mesh.userData.turret.rotation.y = 0;
      if (tank.mesh.userData.gun) tank.mesh.userData.gun.rotation.x = 0;
    }
  },
  aim(yaw, pitch) { if (yaw != null) tank.aimYaw = yaw; if (pitch != null) tank.aimPitch = pitch; },
  fire() { fireCannon(); }, missile(id = "jet") { fireMissile(MILV[id] || jet); }, rockets() { fireRockets(hog); }, bomb() { dropBomb(hog); }, flares(id = "jet") { dropFlares(MILV[id]); },
  trigger(on) { MK.lmb = !!on; }, coax(on) { MK.f = !!on; }, brake(on) { MK.b = !!on; },
  gear(id) { const v = MILV[id]; if (v && !(v.onGround && v.gear)) v.gear = v.gear ? 0 : 1; },
  autoLand(id, on) { const v = MILV[id]; if (v && v.mil === "air") toggleAutoLand(v, on); },
  camYaw(id, a) { MILV[id].camYaw = a; MILV[id].camPos = null; },
  cam(id, on) { const v = MILV[id]; if (v === tank) tank.sight = on; else if (v === gunship) toggleGunshipGunner(on); else if (v) v.cockpit = on; },
  boom: (x, y, z, p) => boom(x, y, z, p, { src: "none" }),
  setAir(id, o) { const v = MILV[id]; if (o.x != null) { v.x = o.x; v.z = o.z; v.y = o.y; } if (o.h != null) v.q.setFromEuler(new THREE.Euler(o.pitch || 0, o.h, 0, "YXZ")); if (o.speed != null) v.vel.copy(fwdOf(v)).multiplyScalar(o.speed); if (o.onGround != null) v.onGround = o.onGround; if (o.gear != null) { v.gear = v.gearT = o.gear; } if (o.throttle != null) v.throttle = o.throttle; if (o.autoLand != null) v.autoLand = !!o.autoLand; poseAir(v); },
  reset(id) { const v = MILV[id]; if (v.mil === "air") resetAir(v); else { Object.assign(tank, { x: tank.home.x, z: tank.home.z, h: tank.home.h, speed: 0 }); } },
  get state() {
    const a = (v) => ({ x: +v.x.toFixed(1), y: +v.y.toFixed(1), z: +v.z.toFixed(1), speed: +v.vel.length().toFixed(1), throttle: +v.throttle.toFixed(2), ab: v.abOn, gear: v.gear, gearT: +v.gearT.toFixed(2), brake: +v.brakeT.toFixed(2), flap: +v.flapT.toFixed(2), autoLand: v.autoLand, landPhase: v.landPhase, touchCount: v.touchCount || 0, onGround: v.onGround, mach: +(v.mach || 0).toFixed(2), hp: v.hp, wreck: v.wreckT > 0, cockpit: v.cockpit, ammoGun: v.ammoGun, ammoMsl: v.ammoMsl, ammoRkt: v.ammoRkt, ammoBomb: v.ammoBomb, lock: !!v.lock });
    return {
      active: myVeh() ? myVeh().id : null,
      tank: { x: +tank.x.toFixed(1), z: +tank.z.toFixed(1), h: +tank.h.toFixed(2), speed: +tank.speed.toFixed(1), tYaw: +tank.tYaw.toFixed(2), gunEl: +tank.gunEl.toFixed(2), reload: +tank.reload.toFixed(2), ammo: tank.ammo, mg: tank.mg, sight: tank.sight, crushed: CRUSHED.length },
      jet: a(jet), f14: Object.assign(a(f14), { sweepDeg: Math.round(lerp(20, 68, f14.sweepT || 0)) }), hog: a(hog),
      gunship: Object.assign(a(gunship), { orbit: gunship.orbit, gunner: gunship.gunner, flir: gunship.flir, zoomIdx: gunship.zoomIdx, wepIdx: gunship.wepIdx, ammo25: gunship.ammo25, ammo40: gunship.ammo40, ammo105: gunship.ammo105 }),
      sr71: Object.assign(a(sr71), { maxMach: +(sr71.maxMach || 0).toFixed(2), reconCd: +(sr71.reconCd || 0).toFixed(2), chuteVis: !!(sr71.mesh.userData.chute && sr71.mesh.userData.chute.visible) }),
      darkstar: Object.assign(a(darkstar), { scramjet: darkstar.scramjet, maxMach: +(darkstar.maxMach || 0).toFixed(2), hitMach10: darkstar.hitMach10 }),
      fx: { bullets: BUL.length, shells: SHELLS.length, missiles: MSL.length },
      alarm: locs.alarm,
      army: window.DGM_MIL.army.state
    };
  }
};
// ---------------------------------------------------------------- in-engine trailer hooks (scripted poses, no physics)
// The trailer in dilly-gone-mad.html snapshots these vehicles first and restores them afterwards via snap()/restore().
{
  const TRK = ["throttle", "abOn", "gear", "gearT", "mach", "gPull", "scramjet", "brakeT", "flapT", "squat", "onGround", "bayT", "spin", "recoil"];
  const _tE = new THREE.Euler(), PROPS_TR = { tanks: [], jets: [] };
  const hideProps = () => { for (const m of PROPS_TR.tanks.concat(PROPS_TR.jets)) m.visible = false; };
  window.DGM_MIL.tr = {
    snap() {
      return Object.values(MILV).map((v) => { const s = {}; for (const k of TRK) if (k in v) s[k] = v[k]; return [v, s, v.q ? v.q.clone() : null, v.vel ? v.vel.clone() : null, v.ctl ? Object.assign({}, v.ctl) : null]; });
    },
    restore(S, end) {
      for (const [v, s, q, vel, ctl] of S || []) {
        Object.assign(v, s); if (q) v.q.copy(q); if (vel) v.vel.copy(vel); if (ctl) Object.assign(v.ctl, ctl);
        const U = v.mesh.userData;
        if (v === tank) { U.turret.rotation.y = tank.tYaw; U.gun.rotation.x = -tank.gunEl; }
        if (U.flash) U.flash.visible = false; if (U.gflash) U.gflash.visible = false; if (U.gat) U.gat.rotation.z = v.spin || 0;
        if (U.gunFlashes) for (const g of U.gunFlashes) g.visible = false;
        if (v.mil === "air") animAir(v, 0, false);
        if (v.pad && v.pad.userData.ring) { v.pad.userData.ring.visible = !!end; v.pad.userData.beam.visible = !!end; }
      }
      hideProps(); flashLight.intensity = 0;
      if (end) { BUL.length = 0; for (const sh of SHELLS) scene.remove(sh.m); SHELLS.length = 0; } // no stray trailer rounds land in gameplay
    },
    // pose an aircraft and run its visual animation (gear, flames, scramjet plasma, vapor cone, heat glow) as if piloted
    air(id, x, y, z, h, pitch = 0, roll = 0, o = {}, dt = 0) {
      const v = MILV[id]; v.x = x; v.y = y; v.z = z; v.q.setFromEuler(_tE.set(pitch, h, roll, "YXZ")); v.onGround = false; v.ctl.p = 0; v.ctl.r = 0; v.ctl.y = 0;
      const { firing, ...rest } = o; Object.assign(v, rest); if (v.mesh.userData.gat && firing) v.mesh.userData.gat.rotation.z = (v.spin = (v.spin || 0) + dt * 68);
      if (v.mesh.userData.gflash) v.mesh.userData.gflash.visible = !!firing && Math.random() < 0.85;
      animAir(v, dt, true); return v;
    },
    tank(x, y, z, h, pitch = 0, roll = 0) { const U = tank.mesh.userData; U.turret.rotation.y = 0; U.gun.rotation.x = -0.02; tank.x = x; tank.y = y; tank.z = z; tank.h = h; tank.mesh.position.set(x, y, z); tank.mesh.rotation.set(pitch, h, roll, "YXZ"); return tank; },
    tankFire() { // muzzle flash, blast smoke & dust, cannon report; returns the muzzle point
      const p = gunWorld(V3()), d = V3(); gunWorld(V3(), d); const U = tank.mesh.userData; U.flash.visible = true; U.flash.rotation.z = rnd(0, 6);
      for (let i = 0; i < 26; i++) C.spawnQ(1, p.x, p.y, p.z, d.x * rnd(6, 30) + rnd(-3, 3), d.y * 20 + rnd(-2, 3), d.z * rnd(6, 30) + rnd(-3, 3), rnd(0.08, 0.22), rnd(0.8, 1.8), 1, rnd(0.6, 0.85), 0.3, 0, 4);
      for (let i = 0; i < 14; i++) C.spawnQ(0, p.x + d.x * 2, p.y, p.z + d.z * 2, d.x * rnd(4, 12) + rnd(-2, 2), rnd(0, 2), d.z * rnd(4, 12) + rnd(-2, 2), rnd(1.2, 2.4), rnd(1.2, 2.2), 0.6, 0.6, 0.6, -0.4, 1.4);
      flashLight.position.copy(p); flashLight.intensity = 45; flashLight.distance = 40; sfxTankGun(); return p;
    },
    tankFlash(on) { tank.mesh.userData.flash.visible = !!on; },
    brrt(id = "hog", down = 0.3) { // one 30 mm round from the nose gun (tracers + dirt geysers walk along the ground)
      const v = MILV[id], U = v.mesh.userData, mz = worldPt(v, U.muzzle.x, U.muzzle.y, U.muzzle.z), d = fwdOf(v, V3()); d.y -= down; d.normalize();
      spawnBullet(mz.x, mz.y, mz.z, d.x, d.y, d.z, 560, "brrt", 0.012);
      if (Math.random() < 0.5) C.spawnQ(0, mz.x, mz.y, mz.z, 0, 0, 0, 0.55, 0.85, 0.82, 0.82, 0.82, 0, 2);
    },
    gunshipShell(x, z, big) { // side-gun shell from the gunship's port battery at a ground point
      const g = gunship, i = big ? 2 : 1, m = g.mesh.userData.gunMuzzles[i], mz = worldPt(g, m.x, m.y, m.z), tgt = V3(x, gY(x, z) + 0.6, z), spd = big ? 195 : 245;
      const ft = mz.distanceTo(tgt) / spd; tgt.y += 0.5 * 9.8 * ft * ft; const dir = tgt.sub(mz).normalize();
      const fl = g.mesh.userData.gunFlashes && g.mesh.userData.gunFlashes[i]; if (fl) fl.visible = true;
      launchShell(mz, dir, big ? { speed: spd, power: 2.0, scale: 2.4, col: 0xffe49e, glow: 0xff7b29 } : { speed: spd, power: 1.1, scale: 1.35 });
      if (big) sfxHowitzer(); else sfxBofors();
    },
    gunFlashOff() { const f = gunship.mesh.userData.gunFlashes; if (f) for (const g of f) g.visible = false; },
    armyTank(i) { // trailer-only surplus-army tank prop (fresh turret each shot)
      let m = PROPS_TR.tanks[i]; if (!m) { m = PROPS_TR.tanks[i] = buildRussianTank(); scene.add(m); m.userData.t0 = m.userData.turret.position.clone(); }
      m.visible = true; return m;
    },
    armyJet(i) { let m = PROPS_TR.jets[i]; if (!m) { m = PROPS_TR.jets[i] = buildRussianJet(); scene.add(m); } m.visible = true; return m; },
    boom(x, y, z, p = 1, quiet = false) { boom(x, y, z, p, { src: "none", quiet }); },
    fxBoom(x, y, z, p = 1) { boom(x, y, z, p, { src: "none", fromArmy: true, quiet: true }); },
    pop(x, y, z, txt, col) { popText(x, y, z, txt, col); },
    ring(x, y, z, r, col, life) { shockRing(x, y, z, r, col, life); },
    sonic() { sfxSonic(); }, whoosh(len, f) { sfxWhoosh(len, f); }, gearSfx() { sfxGear(); }, abSfx() { sfxAbIgnite(); }
  };
}
console.info("[dgm-military] Brinebreaker, Dillwing, Brinehog, Ghostpickle gunship, Blackpickle & Brine Comet ready");
