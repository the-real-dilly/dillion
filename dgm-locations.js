// Dilly Gone Mad add-on: Gherkin Field International Airport + Fort Brinewater military base.
// Both sit on terrain pads flattened by TMODS in dilly-gone-mad.html (Salt Flats, east of the city).
// Static geometry is merged per material, lights are instanced, groups are distance-culled.
import * as THREE from "three";

export const AIRPORT = {
  name: "Gherkin Field International", code: "GKF", y: 3.4,
  rect: { x0: 905, x1: 1755, z0: -1045, z1: -645 },
  runway: { x0: 960, x1: 1720, z: -800, w: 45 },
  taxi: { x0: 1000, x1: 1680, z: -880, w: 23 },
  apron: { x0: 1390, x1: 1705, z0: -1006, z1: -892 },
  terminal: { x0: 1420, x1: 1640, z0: -1042, z1: -1010, h: 15 },
  hangars: [1000, 1062, 1124], hangarZ: -957,
  tower: { x: 1350, z: -1018 },
  stands: [1452, 1512, 1572, 1632], standZ: -962,
  spur: { x: 1532 },
  jetSpawn: { x: 1062, z: -918, h: 0 }
};
export const BASE = {
  name: "Fort Brinewater", y: 4.6,
  rect: { x0: 1145, x1: 1480, z0: -1470, z1: -1145 },
  gate: { x: 1300, z: -1145 },
  tankSpawn: { x: 1405, z: -1188, h: 0 },
  strip: { x0: 1212, x1: 1472, z: -1330, w: 24 },
  hogSpawn: { x: 1228, z: -1330, h: Math.PI / 2 }
};

export function buildLocations(C) {
  const { MX, G } = C;
  const root = new THREE.Group(); root.name = "dgm-locations"; C.scene.add(root);
  const apG = new THREE.Group(), baseG = new THREE.Group(), apNear = new THREE.Group(), baseNear = new THREE.Group();
  apG.add(apNear); baseG.add(baseNear); root.add(apG, baseG);
  const AY = AIRPORT.y, BY = BASE.y;

  // ---------- textures ----------
  const cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
  const mkTex = (c, rep = true, srgb = true) => { const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t; };
  const noise = (x, w, h, base, amt, n) => { x.fillStyle = base; x.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const v = Math.random() * amt * 2 - amt; x.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } };
  // runway tile: 45 m wide x 60 m long -> 256 x 340 px; edge lines + one centreline dash
  const runwayTex = (() => {
    const [c, x] = cv(256, 340); noise(x, 256, 340, "#2b2d30", 0.07, 9000);
    for (let i = 0; i < 40; i++) { x.fillStyle = "rgba(10,10,10,.25)"; x.fillRect(110 + Math.random() * 36, Math.random() * 340, 6, 30 + Math.random() * 60); } // rubber marks
    x.fillStyle = "#e9e6dc"; x.fillRect(6, 0, 5, 340); x.fillRect(245, 0, 5, 340); x.fillRect(125, 40, 6, 200);
    const t = mkTex(c); return t;
  })();
  const taxiTex = (() => { const [c, x] = cv(128, 128); noise(x, 128, 128, "#33353a", 0.06, 2500); x.fillStyle = "#e3b23c"; x.fillRect(61, 0, 6, 128); x.fillRect(3, 0, 3, 128); x.fillRect(122, 0, 3, 128); return mkTex(c); })();
  const concreteTex = (() => { const [c, x] = cv(256, 256); noise(x, 256, 256, "#a9a59c", 0.06, 9000); x.strokeStyle = "rgba(60,58,54,.55)"; x.lineWidth = 2; x.strokeRect(1, 1, 254, 254); x.beginPath(); x.moveTo(128, 0); x.lineTo(128, 256); x.moveTo(0, 128); x.lineTo(256, 128); x.stroke(); for (let i = 0; i < 18; i++) { x.fillStyle = "rgba(40,36,30,.12)"; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 20, 0, 7); x.fill(); } return mkTex(c); })();
  // threshold decal: piano keys + runway number (drawn for one end; the other end rotates it)
  const thrTex = (num) => {
    const [c, x] = cv(256, 512); x.clearRect(0, 0, 256, 512); x.fillStyle = "#ecebe4";
    // texture top = far end (as seen on approach): aiming bars, number, then piano keys + threshold bar nearest the pilot
    for (let i = 0; i < 8; i++) { const px = 14 + i * 29 + (i >= 4 ? 10 : 0); x.fillRect(px, 350, 16, 150); }
    x.fillRect(4, 506, 248, 6);
    x.font = "bold 150px Impact, 'Arial Black', sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    x.save(); x.translate(128, 215); x.scale(0.8, 1.35); x.fillText(num, 0, 0); x.restore();
    x.fillRect(70, 12, 40, 70); x.fillRect(146, 12, 40, 70); // aiming bars
    const t = mkTex(c, false); return t;
  };
  const corrTex = (() => { const [c, x] = cv(128, 64); for (let i = 0; i < 128; i++) { const v = 150 + 50 * Math.sin(i / 128 * Math.PI * 32); x.fillStyle = `rgb(${v},${v + 4},${v + 8})`; x.fillRect(i, 0, 1, 64); } return mkTex(c); })();
  const fenceTex = (() => { const [c, x] = cv(64, 64); x.clearRect(0, 0, 64, 64); x.strokeStyle = "#c9cdd2"; x.lineWidth = 2.2; for (let i = -64; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke(); x.beginPath(); x.moveTo(i + 64, 0); x.lineTo(i, 64); x.stroke(); } const t = mkTex(c, true, false); return t; })();
  const curtainTex = (() => { const [c, x] = cv(256, 128); const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, "#6f8fa8"); g.addColorStop(0.5, "#2f4a60"); g.addColorStop(1, "#1a2834"); x.fillStyle = g; x.fillRect(0, 0, 256, 128); x.fillStyle = "#d9dde2"; for (let i = 0; i <= 256; i += 32) x.fillRect(i - 1, 0, 3, 128); for (let j = 0; j <= 128; j += 42) x.fillRect(0, j - 1, 256, 3); return mkTex(c); })();
  const curtainEm = (() => { const [c, x] = cv(256, 128); x.fillStyle = "#000"; x.fillRect(0, 0, 256, 128); for (let i = 0; i < 256; i += 32) for (let j = 0; j < 128; j += 42) { if (Math.random() < 0.82) { x.fillStyle = `rgb(255,${200 + Math.random() * 40 | 0},${140 + Math.random() * 60 | 0})`; x.fillRect(i + 2, j + 2, 28, 38); } } return mkTex(c); })();
  const signTex = (txt, bg, fg, w = 1024, h = 128, font = 84) => { const [c, x] = cv(w, h); x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.font = `bold ${font}px 'Barlow Condensed', Impact, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(txt, w / 2, h / 2 + 4); return mkTex(c, false); };
  const heliTex = (() => { const [c, x] = cv(256, 256); x.clearRect(0, 0, 256, 256); x.strokeStyle = "#f1f1ea"; x.lineWidth = 10; x.beginPath(); x.arc(128, 128, 112, 0, 7); x.stroke(); x.fillStyle = "#f1f1ea"; x.fillRect(80, 64, 22, 128); x.fillRect(154, 64, 22, 128); x.fillRect(80, 118, 96, 20); return mkTex(c, false); })();
  const flagTex = (() => { // Los Pepinos National Gherkin flag (original): green-cream-green with a pickle and star
    const [c, x] = cv(256, 160); x.fillStyle = "#1f6b2e"; x.fillRect(0, 0, 256, 160); x.fillStyle = "#f3ecd2"; x.fillRect(85, 0, 86, 160);
    x.fillStyle = "#3f8f2f"; x.save(); x.translate(128, 84); x.rotate(-0.5); x.beginPath(); x.ellipse(0, 0, 18, 44, 0, 0, 7); x.fill(); x.fillStyle = "#2d6e22"; for (let i = -3; i <= 3; i++) { x.beginPath(); x.arc(i % 2 ? 6 : -6, i * 11, 3, 0, 7); x.fill(); } x.restore();
    x.fillStyle = "#d9a326"; x.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 7 : 16; x.lineTo(128 + Math.cos(a) * r, 30 + Math.sin(a) * r); } x.fill();
    return mkTex(c, false);
  })();
  const sockTex = (() => { const [c, x] = cv(128, 16); for (let i = 0; i < 5; i++) { x.fillStyle = i % 2 ? "#f4f4f4" : "#ff6a00"; x.fillRect(i * 25.6, 0, 25.6, 16); } return mkTex(c, false); })();
  const sockGeo = new THREE.CylinderGeometry(0.28, 0.7, 4.2, 14, 6, true); sockGeo.rotateZ(Math.PI / 2); sockGeo.translate(2.1, 0, 0);

  // ---------- materials (shared) ----------
  const M = {
    prop: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.12 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65, envMapIntensity: 1.3 }),
    plane: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 1.5 }),
    corr: new THREE.MeshStandardMaterial({ vertexColors: true, map: corrTex, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide }),
    runway: new THREE.MeshStandardMaterial({ map: runwayTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    taxi: new THREE.MeshStandardMaterial({ map: taxiTex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    concrete: new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.9 }),
    decal: (t) => new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    fence: new THREE.MeshStandardMaterial({ map: fenceTex, alphaMap: fenceTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 }),
    curtain: new THREE.MeshStandardMaterial({ map: curtainTex, emissiveMap: curtainEm, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.12, metalness: 0.55, envMapIntensity: 1.8 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x1b3346, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.55, envMapIntensity: 2 }),
    beam: new THREE.MeshBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
  };
  const batches = new Map(); // key -> {mat, parts, group}
  const add = (grp, mat, geo, m, col) => { const k = grp.uuid + mat.uuid; if (!batches.has(k)) batches.set(k, { grp, mat, parts: [] }); batches.get(k).parts.push([geo, m, col]); };
  const box = (grp, mat, x, y, z, sx, sy, sz, col, ry = 0, rx = 0, rz = 0) => add(grp, mat, G.box, MX(x, y, z, rx, ry, rz, sx, sy, sz), col);
  const cyl = (grp, mat, x, y, z, r, h, col, rx = 0, ry = 0, rz = 0, r2) => add(grp, mat, G.cyl, MX(x, y, z, rx, ry, rz, r, h, r2 == null ? r : r2), col);
  const solid = (x0, x1, z0, z1) => C.addOuterSolid(Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1));
  const prismGeo = (() => { const g = new THREE.BufferGeometry(); const p = [-0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5, -0.5, 0, 0.5, 0, 1, 0.5, 0.5, 0, 0.5]; const ix = [0, 2, 1, 3, 5, 4, 0, 3, 4, 0, 4, 2, 1, 2, 4, 1, 4, 5, 0, 1, 5, 0, 5, 3]; g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const n = g.toNonIndexed(); n.computeVertexNormals(); n.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; })();
  const plane = (grp, mat, x, y, z, w, d, ry = 0) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; grp.add(m); return m; };

  // ---------- instanced lights (glow at night) ----------
  const LIGHTS = {};
  const lightKinds = { white: [1, 0.95, 0.82], green: [0.25, 1, 0.35], red: [1, 0.12, 0.08], blue: [0.25, 0.45, 1], amber: [1, 0.62, 0.2] };
  const lightPts = { white: [], green: [], red: [], blue: [], amber: [] };
  const L = (k, x, y, z, s = 1) => lightPts[k].push([x, y, z, s]);

  // =====================================================================
  // AIRPORT
  // =====================================================================
  const R = AIRPORT.runway, T = AIRPORT.taxi, A = AIRPORT.apron;
  let hangar; const AY0 = (grp) => (grp === apG || grp === apNear ? AY : BY);
  {
    const rlen = R.x1 - R.x0, rm = plane(apG, M.runway, (R.x0 + R.x1) / 2, AY + 0.09, R.z, R.w, rlen, Math.PI / 2);
    runwayTex.repeat.set(1, rlen / 60);
    // shoulders + blast pads
    plane(apG, M.concrete, (R.x0 + R.x1) / 2, AY + 0.02, R.z, R.w + 16, rlen + 60, Math.PI / 2); concreteTex.repeat.set(4, 60);
    const th09 = thrTex("09"), th27 = thrTex("27");
    plane(apG, M.decal(th09), R.x0 + 26, AY + 0.12, R.z, R.w - 4, 46, -Math.PI / 2);
    plane(apG, M.decal(th27), R.x1 - 26, AY + 0.12, R.z, R.w - 4, 46, Math.PI / 2);
    const tdz = (() => { const [c, x] = cv(256, 128); x.clearRect(0, 0, 256, 128); x.fillStyle = "#ecebe4"; for (const px of [30, 60, 90, 146, 176, 206]) x.fillRect(px, 10, 18, 108); return mkTex(c, false); })();
    for (const d of [150, 230]) { plane(apG, M.decal(tdz), R.x0 + d, AY + 0.12, R.z, R.w - 6, 22, -Math.PI / 2); plane(apG, M.decal(tdz), R.x1 - d, AY + 0.12, R.z, R.w - 6, 22, Math.PI / 2); }
    // taxiway + connectors + apron
    const tm = plane(apG, M.taxi, (T.x0 + T.x1) / 2, AY + 0.07, T.z, T.w, T.x1 - T.x0, Math.PI / 2); taxiTex.repeat.set(1, (T.x1 - T.x0) / T.w);
    for (const cx of [T.x0, (T.x0 + T.x1) / 2 + 30, T.x1]) { const len = Math.abs(T.z - R.z) - R.w / 2 + 4; const m = plane(apG, M.taxi.clone(), cx, AY + 0.055, (T.z + R.z + R.w / 2) / 2 - 1, T.w, len); m.material.map = taxiTex.clone(); m.material.map.needsUpdate = true; m.material.map.repeat.set(1, len / T.w); }
    for (const hx of AIRPORT.hangars) { const len = Math.abs(AIRPORT.hangarZ + 20 - T.z); const m = plane(apG, M.taxi.clone(), hx, AY + 0.055, (AIRPORT.hangarZ + 20 + T.z) / 2, 26, len); m.material.map = taxiTex.clone(); m.material.map.needsUpdate = true; m.material.map.repeat.set(1, len / 26); }
    const apronM = plane(apG, M.concrete.clone(), (A.x0 + A.x1) / 2, AY + 0.045, (A.z0 + A.z1) / 2, A.x1 - A.x0, A.z1 - A.z0);
    apronM.material.map = concreteTex.clone(); apronM.material.map.needsUpdate = true; apronM.material.map.repeat.set((A.x1 - A.x0) / 20, (A.z1 - A.z0) / 20);
    const gaM = plane(apG, M.concrete.clone(), 1062, AY + 0.045, -935, 200, 50); gaM.material.map = concreteTex.clone(); gaM.material.map.needsUpdate = true; gaM.material.map.repeat.set(10, 2.5);
    // stand lead-in lines
    const standTex = (() => { const [c, x] = cv(64, 512); x.clearRect(0, 0, 64, 512); x.fillStyle = "#e3b23c"; x.fillRect(29, 0, 6, 512); x.fillRect(4, 480, 56, 8); return mkTex(c, false); })();
    for (const sx of AIRPORT.stands) plane(apG, M.decal(standTex), sx, AY + 0.07, (A.z0 + A.z1) / 2 + 8, 8, A.z1 - A.z0 - 20);
    // runway & taxi lights
    for (let x = R.x0; x <= R.x1 + 0.1; x += 30) for (const s of [-1, 1]) { L(x > R.x1 - 600 && x < R.x1 - 0.1 && false ? "amber" : "white", x, AY + 0.35, R.z + s * (R.w / 2 + 1.5)); }
    for (let i = -3; i <= 3; i++) { L("green", R.x0 - 1.5, AY + 0.35, R.z + i * 6.5); L("red", R.x0 + 1.5, AY + 0.35, R.z + i * 6.5, 0.8); L("green", R.x1 + 1.5, AY + 0.35, R.z + i * 6.5); L("red", R.x1 - 1.5, AY + 0.35, R.z + i * 6.5, 0.8); }
    for (let b = 1; b <= 5; b++) for (let i = -3; i <= 3; i++) L("white", R.x0 - b * 10, AY + 0.9, R.z + i * 2.2, 1.2);
    for (let b = 1; b <= 3; b++) for (let i = -3; i <= 3; i++) L("white", R.x1 + b * 10, AY + 0.9, R.z + i * 2.2, 1.2);
    for (let x = T.x0; x <= T.x1; x += 30) for (const s of [-1, 1]) L("blue", x, AY + 0.3, T.z + s * (T.w / 2 + 1));
    for (let b = 1; b <= 5; b++) for (let i = -3; i <= 3; i++) cyl(apNear, M.metal, R.x0 - b * 10, AY + 0.4, R.z + i * 2.2, 0.08, 0.8, 0x3a3d42);
    // approach light bar frames
    for (let b = 1; b <= 5; b++) box(apNear, M.metal, R.x0 - b * 10, AY + 0.75, R.z, 0.2, 0.12, 14, 0x3a3d42);
    for (let b = 1; b <= 3; b++) box(apNear, M.metal, R.x1 + b * 10, AY + 0.75, R.z, 0.2, 0.12, 14, 0x3a3d42);

    // --- terminal ---
    const t = AIRPORT.terminal, tw = t.x1 - t.x0, td = t.z1 - t.z0, tcx = (t.x0 + t.x1) / 2, tcz = (t.z0 + t.z1) / 2;
    box(apG, M.prop, tcx, AY + 0.6, tcz, tw + 6, 1.2, td + 6, 0xbab4a8); // plinth
    const curtain = new THREE.Mesh(new THREE.BoxGeometry(tw, t.h - 1.2, td), M.curtain); curtain.position.set(tcx, AY + 1.2 + (t.h - 1.2) / 2, tcz); curtainTex.repeat.set(tw / 8, 2); curtainEm.repeat.set(tw / 8, 2); curtain.castShadow = curtain.receiveShadow = true; apG.add(curtain);
    // wave roof: three slanted canopy slabs with deep overhangs
    for (let i = 0; i < 6; i++) { const x = t.x0 + tw / 12 + i * tw / 6; box(apG, M.metal, x, AY + t.h + 0.9 + (i % 2) * 0.8, tcz, tw / 6 + 0.4, 0.7, td + 14, 0xe8ecef, 0, i % 2 ? 0.0 : 0.0, (i % 2 ? 1 : -1) * 0.07); }
    for (let x = t.x0; x <= t.x1; x += tw / 12) for (const z of [t.z0 - 6, t.z1 + 6]) cyl(apG, M.metal, x, AY + t.h / 2 + 0.8, z, 0.35, t.h + 0.6, 0xdfe3e6);
    box(apG, M.prop, tcx, AY + 6, t.z0 - 5.6, tw, 0.5, 11, 0xd6d1c6); // landside drop-off canopy deck
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(60, 6), new THREE.MeshStandardMaterial({ map: signTex("GHERKIN FIELD INTERNATIONAL", "#103a20", "#f6efd2"), emissive: 0xffffff, emissiveMap: signTex("GHERKIN FIELD INTERNATIONAL", "#000", "#9dff7a"), emissiveIntensity: 0.2, roughness: 0.5 }));
    sign.position.set(tcx, AY + t.h - 2.5, t.z0 - 0.2); sign.rotation.y = Math.PI; apG.add(sign); AIRPORT.signMat = sign.material;
    const sign2 = sign.clone(); sign2.position.set(tcx, AY + t.h - 2.5, t.z1 + 0.2); sign2.rotation.y = 0; apG.add(sign2);
    solid(t.x0 - 2, t.x1 + 2, t.z0, t.z1);
    // gates + jet bridges
    const gateTex = ["A1", "A2", "A3", "A4"].map((g) => signTex(g, "#0f172a", "#facc15", 128, 64, 46));
    AIRPORT.stands.forEach((sx, i) => {
      const dz = AIRPORT.standZ - 14, dx = sx - 2.6, ox = sx - 16, oz = t.z1;
      const len = Math.hypot(dx - ox, dz - oz), yaw = Math.atan2(dx - ox, dz - oz);
      const mx = (ox + dx) / 2, mz = (oz + dz) / 2;
      box(apG, M.metal, mx, AY + 4.6, mz, 3.2, 3.2, len, 0xc9ced3, yaw);
      box(apG, M.glass, mx, AY + 4.6, mz, 3.3, 1.0, len - 1, 0x223344, yaw);
      cyl(apG, M.metal, ox + Math.sin(yaw) * 2, AY + 3, oz + Math.cos(yaw) * 2, 2.4, 6, 0xb9bec4);
      const lx = mx + Math.sin(yaw) * len * 0.25, lz = mz + Math.cos(yaw) * len * 0.25;
      for (const s of [-1, 1]) cyl(apNear, M.metal, lx + Math.cos(yaw) * s * 1.1, AY + 1.6, lz - Math.sin(yaw) * s * 1.1, 0.22, 3.2, 0x6b7078);
      box(apNear, M.prop, lx, AY + 0.45, lz, 3.4, 0.6, 1.4, 0x2a2c30, yaw);
      const gs = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), new THREE.MeshBasicMaterial({ map: gateTex[i], toneMapped: false })); gs.position.set(ox + 3, AY + 8.5, oz + 0.3); apG.add(gs);
    });
    // --- control tower ---
    const tx = AIRPORT.tower.x, tz = AIRPORT.tower.z, TH = 42;
    cyl(apG, M.prop, tx, AY + 3, tz, 7, 6, 0xcfc8ba);
    add(apG, M.prop, new THREE.CylinderGeometry(2.4, 3.4, 1, 16), MX(tx, AY + TH / 2, tz, 0, 0, 0, 1, TH, 1), 0xdcd6ca);
    add(apG, M.metal, new THREE.CylinderGeometry(5.4, 4.2, 1, 8), MX(tx, AY + TH + 0.5, tz, 0, 0, 0, 1, 1, 1), 0xe3e6e8);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.0, 4.6, 8, 1, true), M.glass); cab.position.set(tx, AY + TH + 3.3, tz); apG.add(cab);
    add(apG, M.metal, new THREE.CylinderGeometry(6.2, 5.6, 1, 8), MX(tx, AY + TH + 6.1, tz, 0, 0, 0, 1, 1.2, 1), 0x2b2f36);
    cyl(apG, M.metal, tx, AY + TH + 9, tz, 0.15, 5, 0xd0d0d0);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; cyl(apG, M.metal, tx + Math.cos(a) * 5.3, AY + TH + 3.3, tz + Math.sin(a) * 5.3, 0.12, 4.6, 0x2b2f36); }
    solid(tx - 6, tx + 6, tz - 6, tz + 6);
    const beacon = new THREE.Group(); beacon.position.set(tx, AY + TH + 7.4, tz); apG.add(beacon);
    const bGreen = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), new THREE.MeshBasicMaterial({ color: 0x55ff77, toneMapped: false }));
    const bWhite = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    bGreen.position.x = 0.6; bWhite.position.x = -0.6; beacon.add(bGreen, bWhite);
    const beamGeo = new THREE.CylinderGeometry(0.3, 4.5, 120, 16, 1, true); beamGeo.translate(0, 60, 0); beamGeo.rotateZ(-Math.PI / 2 + 0.06);
    const bm1 = new THREE.Mesh(beamGeo, M.beam.clone()); bm1.material.color.set(0x88ffaa); const bm2 = new THREE.Mesh(beamGeo, M.beam.clone()); bm2.rotation.y = Math.PI; beacon.add(bm1, bm2);
    AIRPORT.beacon = beacon; AIRPORT.beams = [bm1, bm2];

    // --- hangars (arched, doors facing the taxiway) ---
    const archGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true, -Math.PI / 2, Math.PI);
    archGeo.rotateX(Math.PI / 2);
    const halfDisc = new THREE.CircleGeometry(1, 28, 0, Math.PI);
    hangar = (grp, cx, cz, w, d, h, col, face = 1) => {
      add(grp, M.corr, archGeo, MX(cx, AY0(grp), cz, 0, 0, 0, w / 2, h, d), col);
      add(grp, M.corr, halfDisc, MX(cx, AY0(grp), cz - face * d / 2, 0, face > 0 ? 0 : Math.PI, 0, w / 2, h, 1), col);
      for (const s of [-1, 1]) box(grp, M.metal, cx + s * (w / 2 - 5), AY0(grp) + h * 0.42, cz + face * (d / 2 - 0.4), 9, h * 0.84, 0.5, 0x8c949c); // slid-open doors
      box(grp, M.metal, cx, AY0(grp) + h * 0.93, cz + face * d / 2, w * 0.7, 1.2, 0.6, 0x23262b);
      solid(cx - w / 2, cx - w / 2 + 1.2, cz - d / 2, cz + d / 2); solid(cx + w / 2 - 1.2, cx + w / 2, cz - d / 2, cz + d / 2); solid(cx - w / 2, cx + w / 2, cz - face * d / 2 - 0.6, cz - face * d / 2 + 0.6);
    };
    AIRPORT.hangars.forEach((hx, i) => {
      hangar(apG, hx, AIRPORT.hangarZ, 52, 40, 17, [0xc7ccd1, 0xb7c3b9, 0xc9c2b4][i]);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.2), new THREE.MeshStandardMaterial({ map: signTex("HANGAR " + (i + 1), "#1f2937", "#fde68a", 512, 80, 60), roughness: 0.6 }));
      s.position.set(hx, AY + 16.3, AIRPORT.hangarZ + 20.4); apG.add(s);
    });
    // --- apron furniture: fuel trucks, tugs, baggage carts, light masts ---
    const truck = (grp, x, z, yaw, cab, tank) => {
      const c = Math.cos(yaw), s = Math.sin(yaw), P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      const y0 = AY0(grp);
      let p = P(0, 2.6); box(grp, M.prop, p[0], y0 + 1.5, p[1], 2.4, 2.0, 2.0, cab, yaw);
      p = P(0, 3.2); box(grp, M.glass, p[0], y0 + 1.95, p[1], 2.3, 0.8, 0.9, 0x223344, yaw);
      p = P(0, -1.2); add(grp, M.metal, G.cyl, MX(p[0], y0 + 1.75, p[1], Math.PI / 2, yaw, 0, 1.15, 5.2, 1.15), tank);
      p = P(0, 0); box(grp, M.prop, p[0], y0 + 0.75, p[1], 2.2, 0.4, 7.4, 0x26282c, yaw);
      for (const lz of [2.6, -0.6, -2.8]) for (const lx of [-1.1, 1.1]) { p = P(lx, lz); add(grp, M.prop, G.cyl, MX(p[0], y0 + 0.5, p[1], 0, yaw, Math.PI / 2, 0.5, 0.4, 0.5), 0x18191b); }
      p = P(0, 0); solid(p[0] - 1.6, p[0] + 1.6, p[1] - 1.6, p[1] + 1.6);
    };
    truck(apNear, 1470, -940, 0.4, 0xf3f1ea, 0xd7dbde); truck(apNear, 1596, -935, -0.3, 0xf3f1ea, 0xd7dbde); truck(apNear, 1205, -925, 1.2, 0xd9a326, 0xc9ced3);
    for (let k = 0; k < 3; k++) { const bx = 1530 + k * 3.4, bz = -1000; box(apNear, M.prop, bx - 30, AY + 0.75, bz, 1.6, 0.5, 2.8, 0x3b82f6); box(apNear, M.prop, bx - 30, AY + 1.35, bz, 1.6, 0.9, 2.8, 0x4b5563); }
    for (const [x, z, yaw] of [[1488, -946, 1.57], [1550, -998, 0.2], [1650, -948, -0.6]]) { box(apNear, M.prop, x, AY + 0.8, z, 1.8, 1.0, 3.0, 0xf59e0b, yaw); box(apNear, M.prop, x, AY + 1.5, z, 1.2, 0.5, 1.2, 0x1f2937, yaw); }
    for (const [x, z] of [[1400, -900], [1560, -900], [1700, -900], [1300, -905], [1120, -905]]) {
      cyl(apG, M.metal, x, AY + 12, z, 0.35, 24, 0x6b7280); box(apG, M.metal, x, AY + 24.2, z, 3.2, 0.8, 1.0, 0x374151);
      for (const s of [-1, -0.33, 0.33, 1]) L("amber", x + s * 1.2, AY + 23.7, z + 0.4, 1.4);
    }
    // --- windsock ---
    const ws = new THREE.Group(); ws.position.set(1700, AY, -760); apG.add(ws);
    cyl(apNear, M.metal, 1700, AY + 4, -760, 0.12, 8, 0xd8d8d8);
    const sock = new THREE.Mesh(sockGeo, new THREE.MeshStandardMaterial({ map: sockTex, side: THREE.DoubleSide, roughness: 0.8 })); sock.position.y = 7.8; ws.add(sock); AIRPORT.sock = sock;
    L("red", 1700, AY + 8.3, -760, 0.8);
    // --- parked airliners (instanced) and GA planes ---
    const liner = buildAirlinerGeo(C);
    const linerIM = new THREE.InstancedMesh(liner, M.plane, AIRPORT.stands.length + 1); linerIM.castShadow = true; linerIM.receiveShadow = true;
    AIRPORT.stands.forEach((sx, i) => { linerIM.setMatrixAt(i, MX(sx, AY, AIRPORT.standZ, 0, Math.PI, 0)); solid(sx - 2.4, sx + 2.4, AIRPORT.standZ - 19, AIRPORT.standZ + 19); });
    linerIM.setMatrixAt(AIRPORT.stands.length, MX(1236, AY, -948, 0, Math.PI * 0.62, 0)); // cargo stand by the tower
    apG.add(linerIM);
    const ga = buildPropPlaneGeo(C);
    const gaIM = new THREE.InstancedMesh(ga, M.plane, 3); gaIM.castShadow = true;
    [[1168, -925, 2.6], [1180, -940, 2.9], [952, -935, 0.4]].forEach(([x, z, h], i) => gaIM.setMatrixAt(i, MX(x, AY, z, 0, h, 0)));
    apG.add(gaIM);
    // --- runway centerline lights, PAPI glideslope indicators, distance-remaining & hold-short signs ---
    for (let x = R.x0 + 40; x <= R.x1 - 40; x += 40) L("white", x, AY + 0.14, R.z, 0.55);
    for (const [px, side] of [[R.x0 + 95, 1], [R.x1 - 95, 1]]) {
      for (let i = 0; i < 4; i++) {
        const pz = R.z + side * (R.w / 2 + 5.5 + i * 2.6);
        box(apNear, M.metal, px, AY + 0.45, pz, 1.1, 0.6, 1.4, 0x262930);
        L(i < 2 ? "white" : "red", px, AY + 0.85, pz, 1.05);
      }
    }
    const distSigns = ["3", "2", "1"].map((n) => signTex(n, "#111318", "#f8fafc", 128, 128, 92));
    [R.x0 + 190, R.x0 + 380, R.x0 + 570].forEach((dx, i) => {
      box(apNear, M.metal, dx, AY + 0.65, R.z + R.w / 2 + 4.5, 1.6, 1.3, 0.28, 0x181a20);
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.1), new THREE.MeshBasicMaterial({ map: distSigns[i], side: THREE.DoubleSide }));
      sm.position.set(dx, AY + 0.65, R.z + R.w / 2 + 4.34); sm.rotation.y = Math.PI; apNear.add(sm);
    });
    const hsTex = signTex("09-27  TWY A", "#b91c1c", "#ffffff", 256, 64, 34);
    for (const cx of [T.x0 + 16, (T.x0 + T.x1) / 2 + 46, T.x1 - 16]) {
      box(apNear, M.metal, cx, AY + 0.55, R.z - R.w / 2 - 7, 3.2, 0.9, 0.25, 0x7f1d1d);
      const hm = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.78), new THREE.MeshBasicMaterial({ map: hsTex, side: THREE.DoubleSide }));
      hm.position.set(cx, AY + 0.55, R.z - R.w / 2 - 7.14); hm.rotation.y = Math.PI; apNear.add(hm);
    }

    // --- south runway complex: ARFF Fire Station, Jet-A Fuel Farm, Cargo Depot, ASR-9 Radar ---
    // 1) Dilly Express Cargo & Logistics Depot (x: 1055, z: -696)
    {
      const cx = 1055, cz = -696;
      const capr = plane(apG, M.concrete.clone(), cx, AY + 0.04, cz, 128, 66);
      capr.material.map = concreteTex.clone(); capr.material.map.needsUpdate = true; capr.material.map.repeat.set(6, 3);
      box(apG, M.corr, cx, AY + 5.0, cz + 10, 56, 10, 24, 0xcbd5e1);
      box(apG, M.metal, cx, AY + 10.2, cz + 10, 58, 0.6, 26, 0x334155);
      for (let b = -18; b <= 18; b += 12) box(apG, M.metal, cx + b, AY + 2.8, cz - 2.1, 6.5, 5.2, 0.25, 0x475569);
      const cSign = new THREE.Mesh(new THREE.PlaneGeometry(24, 2.8), new THREE.MeshStandardMaterial({ map: signTex("DILLY EXPRESS CARGO", "#0f172a", "#facc15", 512, 64, 42), roughness: 0.55 }));
      cSign.position.set(cx, AY + 8.3, cz - 2.2); cSign.rotation.y = Math.PI; apG.add(cSign);
      solid(cx - 28, cx + 28, cz - 2, cz + 22);
      // Stacked shipping containers
      const contCols = [0x1d4ed8, 0xd97706, 0x15803d, 0xb91c1c, 0x0e7490, 0x475569];
      [[cx - 46, cz + 8, 0, 0], [cx - 46, cz + 14, 0, 1], [cx - 46, cz + 8, 2.65, 2], [cx - 35, cz - 14, 0, 3], [cx - 25, cz - 14, 0, 4], [cx - 35, cz - 14, 2.65, 5], [cx + 42, cz + 6, 0, 1], [cx + 42, cz + 12, 0, 0], [cx + 42, cz + 6, 2.65, 3]].forEach(([x, z, y, ci]) => {
        box(apG, M.corr, x, AY + 1.3 + y, z, 6.2, 2.6, 2.5, contCols[ci]);
        if (y === 0) solid(x - 3.2, x + 3.2, z - 1.4, z + 1.4);
      });
      // Cargo pallets & yellow forklifts
      for (let k = 0; k < 5; k++) {
        box(apNear, M.prop, cx - 12 + k * 5.2, AY + 0.7, cz - 14, 2.2, 1.4, 2.2, k % 2 ? 0xa16207 : 0x64748b);
      }
      for (const [fx, fz, fy] of [[cx + 18, cz - 12, 0.5], [cx + 30, cz - 10, -0.8]]) {
        box(apNear, M.prop, fx, AY + 0.85, fz, 1.3, 1.1, 2.2, 0xeab308, fy);
        box(apNear, M.metal, fx, AY + 1.85, fz, 1.1, 1.1, 1.2, 0x1f2937, fy);
      }
    }
    // 2) Airport Fire & Rescue Station — ARFF CRASH-1 (x: 1265, z: -692)
    {
      const fx = 1265, fz = -692;
      const fapr = plane(apG, M.concrete.clone(), fx, AY + 0.04, fz - 4, 72, 58);
      fapr.material.map = concreteTex.clone(); fapr.material.map.needsUpdate = true; fapr.material.map.repeat.set(4, 3);
      box(apG, M.prop, fx, AY + 4.4, fz + 8, 34, 8.8, 18, 0xe2e8f0);
      box(apG, M.prop, fx, AY + 7.6, fz + 8, 34.4, 1.8, 18.4, 0xdc2626); // red fascia band
      box(apG, M.metal, fx, AY + 9.0, fz + 8, 35.4, 0.5, 19.4, 0x334155);
      for (const bx of [-10, 0, 10]) box(apG, M.glass, fx + bx, AY + 2.8, fz - 1.1, 6.6, 5.2, 0.25, 0x1e293b);
      cyl(apG, M.metal, fx + 14, AY + 13.5, fz + 12, 0.14, 9, 0xd1d5db); L("red", fx + 14, AY + 18.2, fz + 12, 0.9);
      const fSign = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.2), new THREE.MeshStandardMaterial({ map: signTex("ARFF FIRE · CRASH-1", "#b91c1c", "#fef08a", 512, 64, 44), roughness: 0.5 }));
      fSign.position.set(fx, AY + 7.6, fz - 1.3); fSign.rotation.y = Math.PI; apG.add(fSign);
      solid(fx - 17, fx + 17, fz - 1, fz + 17);
      // 2 Lime-Yellow Oshkosh Striker ARFF Crash Fire Trucks parked facing the runway
      for (const tx of [fx - 9, fx + 9]) {
        box(apNear, M.prop, tx, AY + 1.65, fz - 14, 3.0, 2.3, 9.2, 0xbef264); // neon safety lime body
        box(apNear, M.glass, tx, AY + 2.1, fz - 17.8, 2.85, 1.1, 1.8, 0x0f172a);
        box(apNear, M.prop, tx, AY + 1.5, fz - 14, 3.06, 0.4, 9.24, 0xdc2626); // red stripe
        box(apNear, M.metal, tx, AY + 3.05, fz - 16.5, 0.6, 0.55, 1.4, 0x1f2937); // roof turret
        for (const lz of [-17.4, -14.2, -10.8]) for (const lx of [-1.45, 1.45]) add(apNear, M.prop, G.cyl, MX(tx + lx, AY + 0.62, fz + lz, 0, 0, Math.PI / 2, 0.62, 0.45, 0.62), 0x18191b);
        L("red", tx, AY + 3.15, fz - 17.4, 0.75);
        solid(tx - 1.8, tx + 1.8, fz - 19, fz - 9);
      }
    }
    // 3) Jet-A1 Aviation Fuel Farm (x: 1455, z: -696)
    {
      const fx = 1455, fz = -696;
      const fpad = plane(apG, M.concrete.clone(), fx, AY + 0.04, fz, 78, 52);
      fpad.material.map = concreteTex.clone(); fpad.material.map.needsUpdate = true; fpad.material.map.repeat.set(4, 3);
      // Concrete containment berm walls
      box(apG, M.prop, fx, AY + 0.7, fz - 22, 68, 1.4, 0.9, 0x9ca3af);
      box(apG, M.prop, fx, AY + 0.7, fz + 22, 68, 1.4, 0.9, 0x9ca3af);
      box(apG, M.prop, fx - 34, AY + 0.7, fz, 0.9, 1.4, 44, 0x9ca3af);
      box(apG, M.prop, fx + 34, AY + 0.7, fz, 0.9, 1.4, 44, 0x9ca3af);
      // 4 Giant pressurized white Jet-A1 horizontal tanks + red hazard bands + pipes
      for (let i = 0; i < 4; i++) {
        const tx = fx - 22.5 + i * 15;
        add(apG, M.metal, G.cyl, MX(tx, AY + 4.0, fz + 2, Math.PI / 2, 0, 0, 3.2, 24, 3.2), 0xf1f5f9);
        add(apG, M.prop, G.cyl, MX(tx, AY + 4.0, fz + 2, Math.PI / 2, 0, 0, 3.26, 2.2, 3.26), 0xdc2626);
        for (const pz of [-6, 10]) box(apG, M.prop, tx, AY + 1.2, fz + pz, 5.2, 2.4, 1.4, 0x6b7280);
        box(apG, M.metal, tx, AY + 7.4, fz + 2, 1.2, 0.16, 22, 0x475569); // top catwalk
        solid(tx - 3.6, tx + 3.6, fz - 11, fz + 15);
      }
      box(apG, M.metal, fx, AY + 1.6, fz - 14, 52, 0.45, 0.45, 0xeab308); // yellow manifold pipe
      const fuelSign = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.2), new THREE.MeshStandardMaterial({ map: signTex("JET-A1 FUEL FARM · NO SMOKING", "#facc15", "#111827", 512, 64, 30), roughness: 0.6, side: THREE.DoubleSide }));
      fuelSign.position.set(fx, AY + 2.6, fz - 22.6); fuelSign.rotation.y = Math.PI; apG.add(fuelSign);
      L("red", fx - 32, AY + 7.6, fz - 20, 0.9); L("red", fx + 32, AY + 7.6, fz + 20, 0.9);
    }
    // 4) ASR-9 Airport Surveillance Radar & Golf-Ball Radome (x: 1650, z: -700)
    {
      const rx = 1650, rz = -700;
      plane(apG, M.concrete, rx, AY + 0.04, rz, 28, 28);
      for (let lv = 0; lv < 4; lv++) {
        const col = lv % 2 ? 0xf8fafc : 0xdc2626;
        box(apG, M.metal, rx, AY + 2 + lv * 4, rz, 5.4 - lv * 0.4, 3.8, 5.4 - lv * 0.4, col);
      }
      box(apG, M.metal, rx, AY + 16.4, rz, 5.8, 0.7, 5.8, 0x334155);
      add(apG, M.prop, G.sph, MX(rx - 8, AY + 6.5, rz + 4, 0, 0, 0, 4.4, 4.4, 4.4), 0xf8fafc); // white geodesic radome
      cyl(apG, M.prop, rx - 8, AY + 2.2, rz + 4, 2.8, 4.4, 0xcbd5e1);
      solid(rx - 12, rx + 4, rz - 4, rz + 9);
      const asr = new THREE.Group(); asr.position.set(rx, AY + 17.0, rz); apG.add(asr);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.5, 0.55), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.4 }));
      bar.position.y = 1.6; asr.add(bar);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 1.6, 10), new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.3 }));
      mast.position.y = 0.8; asr.add(mast);
      AIRPORT.asrRadar = asr;
      L("red", rx, AY + 19.6, rz, 1.1); L("red", rx - 8, AY + 11.2, rz + 4, 0.9);
    }
    // South perimeter service road linking Cargo Depot, ARFF Fire Station, Fuel Farm & Radar + ARFF runway response spur
    roadStrip(C, apG, [[1030, -736], [1655, -736]], 7, M, AY + 0.02);
    roadStrip(C, apG, [[1265, -736], [1265, -772]], 10, M, AY + 0.02);
    // --- Hangar 1, 2 & 3 ramp ground support equipment (keeping all 3 jet rollout lanes clear) ---
    for (const [gx, gz] of [[976, -922], [1148, -920], [1285, -942], [1425, -932]]) {
      box(apNear, M.prop, gx, AY + 0.65, gz, 1.5, 1.1, 2.4, 0xfacc15); // yellow GPU generator cart
      box(apNear, M.metal, gx + 2.2, AY + 0.6, gz, 1.2, 1.2, 0.7, 0xdc2626); // red mechanics tool chest
    }
    for (const [cx, cz] of [[1016, -915], [1024, -915], [1104, -915], [1112, -915], [1442, -934], [1502, -934], [1562, -934], [1622, -934]]) {
      add(apNear, M.prop, G.cone, MX(cx, AY + 0.45, cz, 0, 0, 0, 0.35, 0.9, 0.35), 0xf97316); // orange ramp safety cones
    }

    // --- landside: access spur, frontage road, lively car park, taxis, shuttle & desert palms ---
    const sx = AIRPORT.spur.x;
    roadStrip(C, apG, [[sx, -1104], [sx, -1080], [sx, -1052]], 12, M);
    roadStrip(C, apG, [[t.x0 - 10, -1051], [t.x1 + 10, -1051]], 12, M);
    plane(apG, M.concrete, 1700, AY + 0.04, -1028, 80, 34);
    for (let x = 1666; x <= 1734; x += 6) box(apNear, M.prop, x, AY + 0.07, -1028, 0.15, 0.02, 30, 0xf2f0e6);
    // Solar shade canopies + 20 parked cars in terminal parking lot
    const carCols = [0xef4444, 0x2563eb, 0xf8fafc, 0x1f2937, 0x64748b, 0x10b981, 0xf59e0b, 0x7c3aed];
    for (const pz of [-1037, -1019]) {
      box(apG, M.metal, 1700, AY + 3.4, pz, 66, 0.16, 5.2, 0x1e293b, 0, 0.08);
      for (let x = 1672; x <= 1728; x += 14) cyl(apNear, M.metal, x, AY + 1.7, pz, 0.14, 3.4, 0x64748b);
      for (let i = 0; i < 10; i++) {
        if ((i + (pz < -1028 ? 1 : 0)) % 4 === 0) continue;
        const cx = 1669 + i * 6.4, col = carCols[(i * 3 + (pz < -1028 ? 2 : 0)) % carCols.length];
        box(apNear, M.prop, cx, AY + 0.65, pz, 2.0, 0.85, 4.3, col);
        box(apNear, M.glass, cx, AY + 1.25, pz - 0.1, 1.75, 0.55, 2.2, 0x1e293b);
      }
    }
    // Taxis + blue airport shuttle queued at terminal curb + desert palms
    for (const tx of [1465, 1478, 1492, 1570, 1584]) {
      box(apNear, M.prop, tx, AY + 0.65, -1049, 4.3, 0.85, 1.9, 0xfacc15);
      box(apNear, M.glass, tx, AY + 1.22, -1049, 2.1, 0.52, 1.7, 0x1e293b);
    }
    box(apNear, M.prop, 1545, AY + 1.55, -1049, 10.5, 2.5, 2.6, 0x0284c7); // airport shuttle bus
    box(apNear, M.glass, 1545, AY + 1.95, -1049, 9.6, 0.9, 2.66, 0x0f172a);
    for (const px of [1428, 1458, 1508, 1558, 1608, 1634]) {
      box(apNear, M.prop, px, AY + 0.45, -1045, 2.6, 0.9, 2.6, 0xd6d1c6);
      cyl(apNear, M.prop, px, AY + 3.4, -1045, 0.24, 5.8, 0x785a3a);
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * Math.PI * 2;
        box(apNear, M.prop, px + Math.cos(a) * 1.4, AY + 6.3, -1045 + Math.sin(a) * 1.4, 2.8, 0.14, 0.65, 0x2e7d32, -a, 0, -0.35);
      }
    }
    const welcome = new THREE.Mesh(new THREE.PlaneGeometry(14, 3), new THREE.MeshStandardMaterial({ map: signTex("✈ GHERKIN FIELD INTL  —  GKF", "#14532d", "#fefce8", 1024, 160, 80), roughness: 0.6, side: THREE.DoubleSide }));
    welcome.position.set(sx + 12, C.groundH(sx + 12, -1090) + 4.2, -1090); apG.add(welcome);
    for (const s of [-6, 6]) cyl(apG, M.metal, sx + 12 + s, C.groundH(sx + 12, -1090) + 2, -1090, 0.15, 4, 0x6b7280);
    // --- perimeter fence (gap for the access spur) ---
    fence(C, apG, AIRPORT.rect, AY, [{ side: "n", a: sx - 9, b: sx + 9 }], false, M, box, solid);
  }

  // =====================================================================
  // FORT BRINEWATER
  // =====================================================================
  const B = BASE.rect, gx = BASE.gate.x, gz = BASE.gate.z;
  {
    const pad = plane(baseG, M.concrete.clone(), (B.x0 + B.x1) / 2, BY + 0.02, (B.z0 + B.z1) / 2, B.x1 - B.x0 - 10, B.z1 - B.z0 - 10);
    pad.material.map = concreteTex.clone(); pad.material.map.needsUpdate = true; pad.material.map.repeat.set(16, 16); pad.material.color.set(0xc9c0a8);
    roadStrip(C, baseG, [[gx, -1106], [gx, -1130], [gx, -1150]], 12, M);
    roadStrip(C, baseG, [[gx, -1150], [gx, -1440]], 10, M, BY + 0.03);
    roadStrip(C, baseG, [[1214, -1236], [1442, -1236]], 8, M, BY + 0.03);
    { // short tactical airstrip (the Brinehog's home)
      const S = BASE.strip, len = S.x1 - S.x0, sm = plane(baseG, M.runway.clone(), (S.x0 + S.x1) / 2, BY + 0.09, S.z, S.w, len, Math.PI / 2);
      sm.material.map = runwayTex.clone(); sm.material.map.needsUpdate = true; sm.material.map.repeat.set(1, len / 40);
      const sThr = thrTex("27"); plane(baseG, M.decal(sThr), S.x1 - 16, BY + 0.12, S.z, S.w - 3, 26, Math.PI / 2);
      const wThr = thrTex("09"); plane(baseG, M.decal(wThr), S.x0 + 16, BY + 0.12, S.z, S.w - 3, 26, -Math.PI / 2);
      for (let x = S.x0; x <= S.x1; x += 26) for (const s of [-1, 1]) L("white", x, BY + 0.3, S.z + s * (S.w / 2 + 1));
      for (let i = -2; i <= 2; i++) { L("green", S.x0 - 1, BY + 0.3, S.z + i * 4.5); L("green", S.x1 + 1, BY + 0.3, S.z + i * 4.5); }
    }
    // gate: booth, boom, barriers, sign
    box(baseG, M.prop, gx + 9, BY + 1.5, gz - 4, 3.6, 3, 3.6, 0xd6d0bd); box(baseG, M.glass, gx + 9, BY + 2.1, gz - 4, 3.7, 1.2, 3.7, 0x223344); box(baseG, M.prop, gx + 9, BY + 3.2, gz - 4, 4.4, 0.35, 4.4, 0x3f4a2f);
    solid(gx + 7, gx + 11, gz - 6, gz - 2);
    cyl(baseG, M.metal, gx + 6.5, BY + 0.6, gz + 1, 0.3, 1.2, 0x2b2f36);
    const boom = new THREE.Group(); boom.position.set(gx + 6.5, BY + 1.1, gz + 1); baseG.add(boom);
    const stripes = (() => { const [c, x] = cv(256, 16); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? "#f5f5f5" : "#d12a2a"; x.fillRect(i * 32, 0, 32, 16); } return mkTex(c, false); })();
    const arm = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.22, 0.22), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.5 })); arm.position.x = -6.2; boom.add(arm); BASE.boom = boom;
    const fsign = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.2), new THREE.MeshStandardMaterial({ map: signTex("FORT BRINEWATER · AUTHORIZED PICKLES ONLY", "#2f3b1f", "#f3ecd2", 1024, 128, 56), roughness: 0.6, side: THREE.DoubleSide }));
    fsign.position.set(gx - 16, BY + 3.6, gz + 3); fsign.rotation.y = 0; baseG.add(fsign); for (const s of [-7.5, 7.5]) cyl(baseG, M.metal, gx - 16 + s, BY + 1.8, gz + 3, 0.15, 3.6, 0x3f3f3f);
    for (let i = 0; i < 4; i++) { const z = gz + 12 + i * 6, x = gx + (i % 2 ? 3 : -3); add(baseG, M.prop, prismGeo, MX(x, C.groundH(x, z) , z, 0, 0, 0, 0.9, 1.0, 3.2), 0xbdb8ac); } // jersey chicane
    // sandbag walls
    const sandbags = (x, z, len, yaw, rows = 3) => { const c = Math.cos(yaw), s = Math.sin(yaw); for (let r = 0; r < rows; r++) for (let i = 0; i < len / 0.9; i++) { const o = i * 0.9 - len / 2 + (r % 2) * 0.45; add(baseNear, M.prop, G.sph, MX(x + c * o, BY + 0.18 + r * 0.32, z - s * o, 0, yaw, 0, 0.5, 0.18, 0.3), [0xb8a478, 0xa8956a, 0xc2ae80][(i + r) % 3]); } solid(x - Math.abs(c) * len / 2 - 0.4, x + Math.abs(c) * len / 2 + 0.4, z - Math.abs(s) * len / 2 - 0.4, z + Math.abs(s) * len / 2 + 0.4); };
    sandbags(gx - 8, gz - 6, 7, 0); sandbags(gx + 16, gz - 9, 6, Math.PI / 2); sandbags(1340, -1440, 10, 0); sandbags(1460, -1160, 8, Math.PI / 2);
    // guard towers + sweeping searchlights
    BASE.lights = [];
    for (const [x, z] of [[B.x0 + 6, B.z1 - 6], [B.x1 - 6, B.z1 - 6], [B.x0 + 6, B.z0 + 6], [B.x1 - 6, B.z0 + 6]]) {
      for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) box(baseG, M.metal, x + ox, BY + 4.5, z + oz, 0.3, 9, 0.3, 0x4a4f3a);
      box(baseG, M.prop, x, BY + 9.2, z, 4.6, 0.4, 4.6, 0x5b5f45); box(baseG, M.prop, x, BY + 10.4, z, 4.2, 2.0, 4.2, 0x6b6f50); box(baseG, M.glass, x, BY + 10.8, z, 4.3, 0.9, 4.3, 0x223344); add(baseG, M.prop, G.cone, MX(x, BY + 12.2, z, 0, Math.PI / 4, 0, 3.6, 1.6, 3.6), 0x3f4a2f);
      for (let k = 0; k < 9; k++) box(baseNear, M.metal, x + 2.1, BY + 0.5 + k, z, 0.5, 0.06, 0.06, 0x2b2f36);
      solid(x - 2, x + 2, z - 2, z + 2);
      const g = new THREE.Group(); g.position.set(x, BY + 12.0, z); baseG.add(g);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.7, 12), new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.7, roughness: 0.3 })); lamp.rotation.x = Math.PI / 2; g.add(lamp);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.34, 12), new THREE.MeshBasicMaterial({ color: 0xfff6d0, toneMapped: false })); lens.position.z = 0.36; g.add(lens);
      const bg = new THREE.CylinderGeometry(0.3, 7, 60, 18, 1, true); bg.translate(0, -30, 0); bg.rotateX(-Math.PI / 2 + 0.0);
      const beam = new THREE.Mesh(bg, M.beam.clone()); beam.rotation.x = 0.32; beam.position.z = 0.3; g.add(beam);
      g.userData = { beam, lens, ph: Math.random() * 6, cx: (B.x0 + B.x1) / 2 - x, cz: (B.z0 + B.z1) / 2 - z };
      BASE.lights.push(g);
    }
    // barracks
    for (let i = 0; i < 3; i++) {
      const x = 1195, z = -1375 + i * 62, w = 16, len = 52, h = 5;
      box(baseG, M.prop, x, BY + h / 2, z, w, h, len, 0xc8c0a4); add(baseG, M.prop, prismGeo, MX(x, BY + h, z, 0, 0, 0, w + 1.4, 2.6, len + 1.2), 0x556045);
      for (let k = 0; k < 8; k++) for (const s of [-1, 1]) box(baseG, M.glass, x + s * (w / 2 + 0.03), BY + 2.6, z - len / 2 + 4 + k * 6.2, 0.06, 1.3, 2.0, 0x1c2a36);
      box(baseG, M.prop, x + w / 2 + 0.6, BY + 1.2, z, 1.2, 2.4, 2.2, 0x3f4a2f);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.4), new THREE.MeshStandardMaterial({ map: signTex(["BARRACKS A · DILL", "BARRACKS B · GHERKIN", "BARRACKS C · CORNICHON"][i], "#2f3b1f", "#f3ecd2", 512, 80, 44), roughness: 0.7 }));
      s.position.set(x + w / 2 + 0.05, BY + 3.9, z); s.rotation.y = Math.PI / 2; baseG.add(s);
      solid(x - w / 2, x + w / 2, z - len / 2, z + len / 2);
    }
    // mess hall / HQ
    box(baseG, M.prop, 1260, BY + 4, -1200, 28, 8, 22, 0xd6d0bd); box(baseG, M.prop, 1260, BY + 8.3, -1200, 29, 0.6, 23, 0x3f4a2f); box(baseG, M.glass, 1260, BY + 4.6, -1188.9, 24, 2, 0.1, 0x1c2a36);
    const hq = new THREE.Mesh(new THREE.PlaneGeometry(14, 2), new THREE.MeshStandardMaterial({ map: signTex("HQ · LOS PEPINOS NATIONAL GHERKIN", "#2f3b1f", "#facc15", 1024, 128, 64), roughness: 0.7 }));
    hq.position.set(1260, BY + 7, -1188.8); baseG.add(hq); solid(1246, 1274, -1211, -1189);
    // motor pool: shelter + parked trucks (tank spawns here)
    const mpx = 1405, mpz = -1222;
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) cyl(baseG, M.metal, mpx - 33 + i * 22, BY + 3.5, mpz + s * 12, 0.3, 7, 0x5b6048);
    box(baseG, M.metal, mpx, BY + 7.2, mpz, 72, 0.4, 28, 0x5f6a4a, 0, 0, 0.03);
    for (let x = mpx - 32; x <= mpx + 32; x += 8) box(baseG, M.prop, x, BY + 0.06, mpz, 0.2, 0.02, 22, 0xf2f0e6);
    const mtruck = (x, z, yaw) => {
      const c = Math.cos(yaw), s = Math.sin(yaw), P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      let p = P(0, 2.9); box(baseNear, M.prop, p[0], BY + 1.8, p[1], 2.5, 1.9, 2.0, 0x4d5a36, yaw);
      p = P(0, 3.5); box(baseNear, M.glass, p[0], BY + 2.3, p[1], 2.4, 0.7, 0.9, 0x1c2a36, yaw);
      p = P(0, -1.2); box(baseNear, M.prop, p[0], BY + 1.35, p[1], 2.5, 0.5, 5.4, 0x46512f, yaw);
      p = P(0, -1.2); add(baseNear, M.prop, G.cyl, MX(p[0], BY + 1.6, p[1], 0, yaw, Math.PI / 2, 1.25, 5.3, 1.25), 0x6b6a4a);
      for (const lz of [2.9, -0.3, -2.4]) for (const lx of [-1.15, 1.15]) { p = P(lx, lz); add(baseNear, M.prop, G.cyl, MX(p[0], BY + 0.55, p[1], 0, yaw, Math.PI / 2, 0.55, 0.45, 0.55), 0x18191b); }
      p = P(0, 0.4); solid(p[0] - 2.2, p[0] + 2.2, p[1] - 2.2, p[1] + 2.2);
    };
    mtruck(mpx - 28, mpz - 4, 0); mtruck(mpx - 20, mpz - 4, 0); mtruck(mpx + 22, mpz - 4, 0); mtruck(mpx + 30, mpz - 4, 0); mtruck(1330, -1395, 1.2);
    // hangar + helipads + radar
    hangar(baseG, 1365, -1432, 46, 34, 15, 0x7b8463, 1);
    for (const hx of [1205, 1250]) { plane(baseG, M.concrete, hx, BY + 0.05, -1440, 24, 24); plane(baseG, M.decal(heliTex), hx, BY + 0.08, -1440, 18, 18); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; L("amber", hx + Math.cos(a) * 11, BY + 0.3, -1440 + Math.sin(a) * 11, 0.9); } }
    const rx = 1452, rz = -1420;
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) add(baseG, M.metal, G.box, MX(rx + ox * 0.75, BY + 6, rz + oz * 0.75, ox * 0.03, 0, -oz * 0.0, 0.25, 12, 0.25), 0x9aa0a6);
    for (let k = 1; k < 4; k++) box(baseG, M.metal, rx, BY + k * 3, rz, 3.2, 0.15, 3.2, 0x9aa0a6);
    box(baseG, M.prop, rx, BY + 12.4, rz, 3.6, 0.8, 3.6, 0xe5e7eb); solid(rx - 2, rx + 2, rz - 2, rz + 2);
    const radar = new THREE.Group(); radar.position.set(rx, BY + 13.2, rz); baseG.add(radar);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(4.5, 28, 12, 0, Math.PI * 2, 0, 0.75), new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide }));
    dish.rotation.x = -Math.PI / 2 - 0.35; dish.position.set(0, 3.2, -3.4); radar.add(dish);
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 6), M.metal); feed.material = new THREE.MeshStandardMaterial({ color: 0x9aa0a6 }); feed.position.set(0, 3.0, -1.4); feed.rotation.x = 1.25; radar.add(feed);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 2.4, 10), feed.material); mast.position.y = 1.2; radar.add(mast);
    BASE.radar = radar;
    // --- Fort Brinewater tactical facilities: Ammo Bunkers, SAM Batteries, Water Tower, Obstacle Course, JP-8 Depot, Humvees, Howitzers & Parked Transport Heli ---
    // 1) Hardened Concrete Munitions Bunkers (HAS) + ammo pallets
    const bunker = (bx, bz, yaw = 0) => {
      box(baseG, M.prop, bx, BY + 2.8, bz, 18, 5.6, 13, 0x8b8678, yaw);
      box(baseG, M.metal, bx, BY + 5.75, bz, 18.6, 0.5, 13.6, 0x525747, yaw);
      box(baseG, M.metal, bx, BY + 2.1, bz + (yaw ? 0 : 6.6), 7.2, 4.0, 0.4, 0x374151, yaw);
      box(baseG, M.prop, bx, BY + 4.35, bz + (yaw ? 0 : 6.65), 8.2, 0.45, 0.45, 0xeab308, yaw); // hazard beam
      for (let i = 0; i < 3; i++) box(baseNear, M.prop, bx - 6 + i * 2.4, BY + 0.65, bz + 9.2, 1.8, 1.3, 1.4, 0x4d5a36);
      solid(bx - 9.5, bx + 9.5, bz - 7, bz + 7);
    };
    bunker(1300, -1452, 0);
    bunker(1432, -1374, 0);
    // 2) Patriot / SAM Air-Defense Missile Batteries (2x angled 4-tube launchers + radar trailer + Hesco walls)
    const samSite = (sx, sz, yaw) => {
      const c = Math.cos(yaw), s = Math.sin(yaw), P = (lx, lz) => [sx + lx * c + lz * s, sz - lx * s + lz * c];
      box(baseG, M.prop, sx, BY + 0.85, sz, 3.0, 1.0, 7.6, 0xb5a47e, yaw);
      for (const lz of [-2.4, 2.2]) for (const lx of [-1.45, 1.45]) { const p = P(lx, lz); add(baseNear, M.prop, G.cyl, MX(p[0], BY + 0.55, p[1], 0, yaw, Math.PI / 2, 0.55, 0.4, 0.55), 0x18191b); }
      for (const lx of [-0.75, 0.75]) for (const ly of [0, 0.85]) {
        const p = P(lx, -0.4);
        box(baseG, M.metal, p[0], BY + 2.75 + ly, p[1], 0.68, 0.68, 5.4, 0x9e8f6b, yaw, -0.62); // angled launch canister
      }
      // Surrounding Hesco earth-filled blast walls
      for (const [ox, oz, w, d] of [[-6, 0, 1.4, 11], [6, 0, 1.4, 11], [0, -6, 13, 1.4]]) {
        box(baseG, M.prop, sx + ox, BY + 1.3, sz + oz, w, 2.6, d, 0xb8a478);
      }
      solid(sx - 6.5, sx + 6.5, sz - 6.5, sz + 6.5);
    };
    samSite(1168, -1444, 0.75);
    samSite(1456, -1266, -1.15);
    // 3) Tall Military Water Tower & Communications Array (x: 1168, z: -1178)
    {
      const wx = 1168, wz = -1178;
      for (const [ox, oz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
        cyl(baseG, M.metal, wx + ox, BY + 9.5, wz + oz, 0.24, 19, 0x5b6048, oz * 0.02, 0, -ox * 0.02);
      }
      for (let h = 5; h <= 15; h += 5) box(baseG, M.metal, wx, BY + h, wz, 5.4, 0.22, 5.4, 0x4b523d);
      cyl(baseG, M.metal, wx, BY + 22.0, wz, 4.6, 6.4, 0x9ea38a); // elevated tank drum
      add(baseG, M.metal, G.cone, MX(wx, BY + 26.8, wz, 0, 0, 0, 4.8, 3.2, 4.8), 0x4d563c);
      const wtSign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.5), new THREE.MeshStandardMaterial({ map: signTex("FORT BRINEWATER", "#3f4a2f", "#fef08a", 512, 80, 48), roughness: 0.7, side: THREE.DoubleSide }));
      wtSign.position.set(wx, BY + 22.0, wz + 4.7); baseG.add(wtSign);
      L("red", wx, BY + 28.8, wz, 1.0);
      solid(wx - 4, wx + 4, wz - 4, wz + 4);
      // Comm mast + twin white satellite dishes beside water tower
      cyl(baseG, M.metal, wx + 13, BY + 11, wz - 6, 0.28, 22, 0x94a3b8);
      for (const dy of [15, 19]) box(baseG, M.metal, wx + 13, BY + dy, wz - 6, 2.8, 0.2, 2.8, 0x64748b);
      L("red", wx + 13, BY + 22.5, wz - 6, 0.95);
      for (const [dx, dz] of [[wx + 19, wz - 2], [wx + 19, wz - 10]]) {
        cyl(baseG, M.prop, dx, BY + 1.2, dz, 0.7, 2.4, 0x64748b);
        add(baseG, M.prop, G.sph, MX(dx, BY + 3.4, dz, 0.55, 0.4, 0, 2.4, 0.7, 2.4), 0xf1f5f9);
      }
    }
    // 4) Tactical Obstacle Course, Parade Ground & Firing Range (x: 1230..1280, z: -1290..-1245)
    {
      const px = 1255, pz = -1268;
      plane(baseG, M.concrete, px, BY + 0.05, pz, 52, 44);
      box(baseNear, M.prop, px - 14, BY + 2.2, pz - 12, 10, 4.4, 0.45, 0x785a3a); // wooden scaling wall
      box(baseNear, M.prop, px - 14, BY + 2.2, pz + 4, 8, 3.6, 10, 0x4d5a36); // camo command tent
      add(baseNear, M.prop, prismGeo, MX(px - 14, BY + 4.0, pz + 4, 0, 0, 0, 8.6, 1.8, 10.6), 0x3f4a2f);
      // Tire-run lane + red/white firing-range target boards
      for (let i = 0; i < 8; i++) add(baseNear, M.prop, G.cyl, MX(px + 2 + (i % 2) * 1.4, BY + 0.25, pz - 14 + i * 2.2, 0, 0, 0, 0.55, 0.35, 0.55), 0x18191b);
      for (let i = 0; i < 4; i++) {
        const tx = px + 14 + i * 2.8, tz = pz - 15;
        box(baseNear, M.prop, tx, BY + 1.2, tz, 1.2, 1.6, 0.15, 0xf8fafc);
        box(baseNear, M.prop, tx, BY + 1.3, tz + 0.09, 0.65, 0.65, 0.05, 0xdc2626);
      }
      solid(px - 19, px - 9, pz - 1, pz + 9);
    }
    // 5) Base JP-8 Aviation Fuel Depot (x: 1255, z: -1385) + Airstrip PAPI & Windsock
    {
      const fx = 1255, fz = -1385;
      box(baseG, M.prop, fx, BY + 0.55, fz - 9, 22, 1.1, 0.7, 0x78716c);
      box(baseG, M.prop, fx, BY + 0.55, fz + 9, 22, 1.1, 0.7, 0x78716c);
      for (const tx of [fx - 5, fx + 5]) {
        add(baseG, M.metal, G.cyl, MX(tx, BY + 2.4, fz, Math.PI / 2, 0, 0, 2.0, 14, 2.0), 0x6b7054);
        add(baseG, M.prop, G.cyl, MX(tx, BY + 2.4, fz, Math.PI / 2, 0, 0, 2.04, 1.2, 2.04), 0xfacc15);
      }
      solid(fx - 9, fx + 9, fz - 8, fz + 8);
      // Base airstrip PAPI + windsock
      for (let i = 0; i < 4; i++) {
        box(baseNear, M.metal, BASE.strip.x0 + 42, BY + 0.38, BASE.strip.z + 15.5 + i * 1.9, 0.9, 0.5, 1.1, 0x262930);
        L(i < 2 ? "white" : "red", BASE.strip.x0 + 42, BY + 0.72, BASE.strip.z + 15.5 + i * 1.9, 0.85);
      }
      const bws = new THREE.Group(); bws.position.set(1462, BY, -1302); baseG.add(bws);
      cyl(baseNear, M.metal, 1462, BY + 3.5, -1302, 0.1, 7, 0xd8d8d8);
      const bSock = new THREE.Mesh(sockGeo, new THREE.MeshStandardMaterial({ map: sockTex, side: THREE.DoubleSide, roughness: 0.8 }));
      bSock.position.y = 6.8; bws.add(bSock); BASE.sock = bSock;
    }
    // 6) Armored Humvees (HMMWVs) & Towed 155mm Howitzers (clear of roads, strip & tankSpawn)
    const humvee = (hx, hz, yaw) => {
      const c = Math.cos(yaw), s = Math.sin(yaw), P = (lx, lz) => [hx + lx * c + lz * s, hz - lx * s + lz * c];
      box(baseNear, M.prop, hx, BY + 1.05, hz, 2.25, 0.95, 4.7, 0x9c8f68, yaw);
      const pCab = P(0, -0.1), pWind = P(0, 0.95);
      box(baseNear, M.prop, pCab[0], BY + 1.75, pCab[1], 2.1, 0.65, 2.4, 0x8a7e5a, yaw);
      box(baseNear, M.glass, pWind[0], BY + 1.78, pWind[1], 1.9, 0.5, 0.16, 0x1e293b, yaw);
      cyl(baseNear, M.metal, pCab[0], BY + 2.18, pCab[1], 0.55, 0.25, 0x374151); // roof turret ring
      for (const lz of [1.55, -1.55]) for (const lx of [-1.08, 1.08]) { const p = P(lx, lz); add(baseNear, M.prop, G.cyl, MX(p[0], BY + 0.5, p[1], 0, yaw, Math.PI / 2, 0.5, 0.36, 0.5), 0x18191b); }
      solid(hx - 1.7, hx + 1.7, hz - 2.3, hz + 2.3);
    };
    humvee(1240, -1224, 0.2); humvee(1278, -1224, -0.15); humvee(1344, -1202, 1.45); humvee(1352, -1266, 0.6);
    for (const [ax, az] of [[1448, -1236], [1458, -1236]]) {
      box(baseNear, M.prop, ax, BY + 0.85, az, 1.6, 0.65, 2.2, 0x556045);
      add(baseNear, M.metal, G.cyl, MX(ax, BY + 1.85, az + 2.2, Math.PI / 2 - 0.35, 0, 0, 0.14, 5.4, 0.14), 0x4b533b); // elevated barrel
      for (const lx of [-1.05, 1.05]) add(baseNear, M.prop, G.cyl, MX(ax + lx, BY + 0.55, az, 0, 0, Math.PI / 2, 0.55, 0.34, 0.55), 0x18191b);
    }
    // 7) Static Military Transport Helicopter ("BLACKPICKLE UH-60") on Helipad #1 (x: 1205, z: -1440) with slowly turning rotors
    {
      const hx = 1205, hz = -1440;
      box(baseG, M.prop, hx, BY + 1.8, hz, 2.5, 1.9, 8.4, 0x3b4432);
      box(baseG, M.glass, hx, BY + 2.0, hz + 4.3, 2.1, 1.1, 1.4, 0x0f172a, 0, 0.4);
      box(baseG, M.prop, hx, BY + 2.1, hz - 7.2, 0.65, 0.8, 6.8, 0x3b4432); // tail boom
      box(baseG, M.prop, hx, BY + 3.2, hz - 10.4, 0.25, 2.5, 1.4, 0x3b4432); // tail fin
      box(baseG, M.prop, hx, BY + 1.9, hz - 10.2, 3.2, 0.15, 0.9, 0x3b4432); // tail stabilator
      for (const s of [-1.1, 1.1]) {
        add(baseG, M.metal, G.cyl, MX(hx + s, BY + 3.0, hz + 0.4, Math.PI / 2, 0, 0, 0.45, 2.8, 0.45), 0x2a3026); // twin turbine pods
        add(baseG, M.prop, G.cyl, MX(hx + s * 1.15, BY + 0.45, hz + 1.4, 0, 0, Math.PI / 2, 0.45, 0.3, 0.45), 0x18191b);
      }
      const rot = new THREE.Group(); rot.position.set(hx, BY + 3.65, hz + 0.6); baseG.add(rot);
      const bMat = new THREE.MeshStandardMaterial({ color: 0x1f2421, roughness: 0.5, metalness: 0.4 });
      for (let i = 0; i < 4; i++) {
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 6.4), bMat);
        bl.position.set(Math.sin(i * Math.PI / 2) * 3.2, 0, Math.cos(i * Math.PI / 2) * 3.2);
        bl.rotation.y = i * Math.PI / 2; rot.add(bl);
      }
      BASE.parkedHeliRotor = rot;
      solid(hx - 2.4, hx + 2.4, hz - 5, hz + 5);
    }
    // 8) Hesco blast barriers flanking gate + HQ roof & gatehouse flashing alarm beacons
    for (const [bx, bz] of [[gx - 12, gz - 12], [gx + 16, gz - 14], [1240, -1188], [1280, -1188]]) {
      box(baseG, M.prop, bx, BY + 1.25, bz, 6.5, 2.5, 1.4, 0xb8a478);
    }
    // flagpole with the National Gherkin flag
    cyl(baseG, M.metal, 1300, BY + 9, -1178, 0.14, 18, 0xe5e7eb);
    const flagGeo = new THREE.PlaneGeometry(6, 3.75, 18, 8); flagGeo.translate(3, 0, 0);
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.85 })); flag.position.set(1300.15, BY + 15.9, -1178); baseG.add(flag);
    BASE.flag = flag; BASE.flagBase = Float32Array.from(flagGeo.attributes.position.array);
    // perimeter lights + fence with barbed wire (gap at the gate)
    for (let x = B.x0 + 20; x < B.x1; x += 40) { L("amber", x, BY + 6.2, B.z0 + 1.5, 1.2); L("amber", x, BY + 6.2, B.z1 - 1.5, 1.2); cyl(baseNear, M.metal, x, BY + 3.1, B.z0 + 1.5, 0.12, 6.2, 0x4b5563); cyl(baseNear, M.metal, x, BY + 3.1, B.z1 - 1.5, 0.12, 6.2, 0x4b5563); }
    fence(C, baseG, B, BY, [{ side: "s", a: gx - 7, b: gx + 7 }], true, M, box, solid);
    BASE.alarmLights = [];
    for (const [ax, ay, az] of [[1260, BY + 9.2, -1190], [gx + 9, BY + 3.7, gz - 4], [1365, BY + 15.6, -1415]]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2222, toneMapped: false }));
      m.position.set(ax, ay, az); m.visible = false; baseG.add(m); BASE.alarmLights.push(m);
    }
  }

  // ---------- instanced lights ----------
  const lgeo = new THREE.SphereGeometry(0.22, 8, 6);
  for (const k in lightPts) {
    const pts = lightPts[k]; if (!pts.length) continue;
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const im = new THREE.InstancedMesh(lgeo, mat, pts.length);
    pts.forEach(([x, y, z, s], i) => im.setMatrixAt(i, MX(x, y, z, 0, 0, 0, s, s, s)));
    im.frustumCulled = false; root.add(im);
    LIGHTS[k] = { im, mat, c: lightKinds[k] };
  }

  // ---------- flush batches ----------
  for (const { grp, mat, parts } of batches.values()) {
    const m = new THREE.Mesh(C.merge(parts), mat); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); grp.add(m);
  }

  // ---------- map: paint rich airport & military base detail onto the shared world map canvas ----------
  try {
    const W = C.WMAP, k = W.px / W.S, ctx = C.WMAPCV.getContext("2d"), wx = (x) => (x - W.x0) * k, wz = (z) => (z - W.z0) * k;
    const rect = (x0, z0, x1, z1, col) => { ctx.fillStyle = col; ctx.fillRect(wx(x0), wz(z0), (x1 - x0) * k, (z1 - z0) * k); };
    // Gherkin Field International Airport
    rect(AIRPORT.rect.x0, AIRPORT.rect.z0, AIRPORT.rect.x1, AIRPORT.rect.z1, "#c8b893");
    ctx.strokeStyle = "rgba(226,232,240,.6)"; ctx.lineWidth = 1; ctx.strokeRect(wx(AIRPORT.rect.x0), wz(AIRPORT.rect.z0), (AIRPORT.rect.x1 - AIRPORT.rect.x0) * k, (AIRPORT.rect.z1 - AIRPORT.rect.z0) * k);
    rect(R.x0 - 8, R.z - R.w / 2 - 6, R.x1 + 8, R.z + R.w / 2 + 6, "#8f8a80");
    rect(R.x0, R.z - R.w / 2, R.x1, R.z + R.w / 2, "#34373c");
    ctx.strokeStyle = "#eae6d8"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(wx(R.x0 + 30), wz(R.z)); ctx.lineTo(wx(R.x1 - 30), wz(R.z)); ctx.stroke(); ctx.setLineDash([]);
    rect(T.x0, T.z - T.w / 2, T.x1, T.z + T.w / 2, "#45484e");
    for (const cx of [T.x0, (T.x0 + T.x1) / 2 + 30, T.x1]) rect(cx - 11, T.z, cx + 11, R.z - R.w / 2, "#45484e");
    rect(A.x0, A.z0, A.x1, A.z1, "#9c978c"); rect(962, -960, 1162, -910, "#9c978c");
    rect(AIRPORT.terminal.x0, AIRPORT.terminal.z0, AIRPORT.terminal.x1, AIRPORT.terminal.z1, "#5c7f9e");
    for (const hx of AIRPORT.hangars) rect(hx - 26, AIRPORT.hangarZ - 20, hx + 26, AIRPORT.hangarZ + 20, "#b9c0c7");
    rect(1660, -1045, 1740, -1011, "#7c828a"); // parking lot
    rect(AIRPORT.spur.x - 5, -1100, AIRPORT.spur.x + 5, -1046, "#3a3d42");
    // South runway facilities on map: Cargo Depot, ARFF Fire Station, Jet-A Fuel Farm, ASR-9 Radar + service road
    rect(1030, -739, 1655, -733, "#45484e"); rect(1260, -772, 1270, -733, "#45484e"); // south service road & ARFF spur
    rect(991, -729, 1119, -663, "#9c978c"); rect(1027, -698, 1083, -674, "#94a3b8"); // cargo depot
    rect(1229, -725, 1301, -667, "#9c978c"); rect(1248, -693, 1282, -675, "#dc2626"); // ARFF fire station
    rect(1416, -722, 1494, -670, "#9c978c");
    for (let i = 0; i < 4; i++) rect(1429 + i * 15, -708, 1436 + i * 15, -684, "#f1f5f9"); // fuel tanks
    rect(1636, -714, 1664, -686, "#9c978c");
    ctx.fillStyle = "#f8fafc"; ctx.beginPath(); ctx.arc(wx(1642), wz(-696), Math.max(2, 4.5 * k), 0, 7); ctx.fill(); // radome
    // Fort Brinewater Military Base
    rect(B.x0, B.z0, B.x1, B.z1, "#7c8160"); ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1.2; ctx.strokeRect(wx(B.x0), wz(B.z0), (B.x1 - B.x0) * k, (B.z1 - B.z0) * k);
    rect(gx - 5, -1150, gx + 5, -1100, "#3a3d42"); rect(gx - 4, -1440, gx + 4, -1150, "#4b4e52"); rect(1214, -1240, 1442, -1232, "#4b4e52");
    for (let i = 0; i < 3; i++) rect(1187, -1401 + i * 62, 1203, -1349 + i * 62, "#59603f");
    rect(1246, -1211, 1274, -1189, "#8a8572"); // HQ
    rect(1229, -1290, 1281, -1246, "#9e9882"); // parade / obstacle ground
    rect(1342, -1449, 1388, -1415, "#5d6447"); rect(BASE.strip.x0, BASE.strip.z - 12, BASE.strip.x1, BASE.strip.z + 12, "#34373c");
    ctx.strokeStyle = "#eae6d8"; ctx.lineWidth = 0.8; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(wx(BASE.strip.x0 + 16), wz(BASE.strip.z)); ctx.lineTo(wx(BASE.strip.x1 - 16), wz(BASE.strip.z)); ctx.stroke(); ctx.setLineDash([]);
    rect(1369, -1236, 1441, -1208, "#5d6447"); // motor pool
    rect(1291, -1459, 1309, -1445, "#6b685e"); rect(1423, -1381, 1441, -1367, "#6b685e"); // ammo bunkers
    rect(1245, -1394, 1265, -1376, "#6b7054"); // JP-8 depot
    for (const hx of [1205, 1250]) {
      rect(hx - 12, -1452, hx + 12, -1428, "#8c897d");
      ctx.strokeStyle = "#facc15"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(wx(hx), wz(-1440), Math.max(2.5, 8 * k), 0, 7); ctx.stroke();
    }
    C.MAP_POIS.push(["✈", AIRPORT.name, 1340, -840, "#7dd3fc"], ["✪", BASE.name, 1310, -1300, "#a3e635"]);
  } catch (e) { /* map optional */ }

  // ---------- per-frame ----------
  const center = { ap: new THREE.Vector3(1330, AY, -860), base: new THREE.Vector3(1310, BY, -1300) };
  const ALARM = { on: false, t: 0, cool: 0, msg: 0, nodes: null };
  const PA = ["ATTENTION: UNAUTHORIZED PICKLE ON BASE!", "PLEASE STOP TOUCHING THE MILITARY HARDWARE", "SECURITY TO THE MOTOR POOL. BRING SNACKS.", "THIS IS NOT A DRILL. OK IT'S A LITTLE BIT OF A DRILL."];
  function inBase(x, z) { return x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1; }
  function alarmAudio(on) {
    const AU = C.AU, ctx = AU && AU.ctx; if (!ctx || !AU.sfx) return;
    if (!ALARM.nodes) { const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o.type = "sawtooth"; o.frequency.value = 520; f.type = "lowpass"; f.frequency.value = 1400; g.gain.value = 0; o.connect(f); f.connect(g); g.connect(AU.sfx); o.start(); ALARM.nodes = { o, g }; }
    const t = ctx.currentTime; ALARM.nodes.g.gain.setTargetAtTime(on ? 0.05 : 0, t, 0.15);
    if (on) ALARM.nodes.o.frequency.setTargetAtTime(520 + 260 * (0.5 + 0.5 * Math.sin(t * 3.2)), t, 0.05);
  }
  let t = 0;
  function update(dt) {
    t += dt;
    const cam = C.camera.position, lamp = C.TOD.lamp || 0;
    const dA = cam.distanceTo(center.ap), dB = cam.distanceTo(center.base);
    apG.visible = dA < 1900; baseG.visible = dB < 1700; apNear.visible = dA < 700; baseNear.visible = dB < 600;
    const k = 0.3 + lamp * 2.4;
    for (const key in LIGHTS) { const l = LIGHTS[key]; l.mat.color.setRGB(l.c[0] * k, l.c[1] * k, l.c[2] * k); }
    M.curtain.emissiveIntensity = Math.min(0.9, Math.max(0, lamp - 0.4) * 0.9);
    if (AIRPORT.signMat) AIRPORT.signMat.emissiveIntensity = 0.15 + lamp * 1.6;
    if (apG.visible) {
      AIRPORT.beacon.rotation.y += dt * 2.1;
      if (AIRPORT.asrRadar) AIRPORT.asrRadar.rotation.y += dt * 1.65;
      for (const b of AIRPORT.beams) b.material.opacity = Math.max(0, lamp - 0.3) * 0.045;
      const wind = 0.9 + 0.3 * Math.sin(t * 0.13);
      AIRPORT.sock.rotation.y = lerpA(AIRPORT.sock.rotation.y, wind + Math.sin(t * 2.3) * 0.06, dt);
      AIRPORT.sock.rotation.z = -0.15 - 0.08 * Math.sin(t * 3.1);
    }
    if (baseG.visible) {
      BASE.radar.rotation.y += dt * 0.9;
      if (BASE.parkedHeliRotor) BASE.parkedHeliRotor.rotation.y += dt * 3.2;
      if (BASE.sock) {
        const wind = 0.9 + 0.3 * Math.sin(t * 0.13);
        BASE.sock.rotation.y = lerpA(BASE.sock.rotation.y, wind + Math.sin(t * 2.1) * 0.06, dt);
        BASE.sock.rotation.z = -0.15 - 0.08 * Math.sin(t * 2.9);
      }
      const pa = BASE.flag.geometry.attributes.position, b0 = BASE.flagBase;
      for (let i = 0; i < pa.count; i++) { const x = b0[i * 3], y = b0[i * 3 + 1]; pa.setZ(i, Math.sin(x * 1.3 - t * 5.5 + y * 0.4) * 0.22 * (x / 6) + Math.sin(x * 2.7 - t * 8) * 0.05 * (x / 6)); }
      pa.needsUpdate = true; BASE.flag.geometry.computeVertexNormals();
      for (const g of BASE.lights) {
        const u = g.userData, a = Math.atan2(u.cx, u.cz) + Math.sin(t * 0.45 + u.ph) * 0.85;
        g.rotation.set(0, a, 0); u.beam.material.opacity = (ALARM.on ? 0.05 : 0.012) + lamp * 0.06 + (BASE.trLit || 0); // trLit: trailer boost
        u.beam.material.color.set(ALARM.on && Math.sin(t * 9) > 0 ? 0xff5040 : 0xfff2c4);
      }
      for (const al of BASE.alarmLights) al.visible = ALARM.on && Math.sin(t * 14) > 0;
      // boom barrier opens for whoever walks/drives up
      const me = C.ME || C.D, ex = C.EXP && C.EXP.veh, px = ex ? ex.x : me.x, pz = ex ? ex.z : me.z;
      const near = Math.hypot(px - gx, pz - gz) < 26 || !!BASE.trOpen; // trOpen: the in-engine trailer lifts the barrier
      BASE.boom.rotation.z = lerp(BASE.boom.rotation.z, near ? -1.45 : 0, Math.min(1, dt * 2.5));
    }
    // trespassing alarm
    if (C.mode === "game") {
      const me = C.ME || C.D, ex = C.EXP && C.EXP.veh, px = ex ? ex.x : me.x, pz = ex ? ex.z : me.z, py = ex ? ex.y : (me.y || 0);
      const inside = inBase(px, pz) && py < BY + 40;
      ALARM.cool -= dt;
      if (inside && !ALARM.on) {
        ALARM.on = true; ALARM.t = 0;
        if (ALARM.cool <= 0) { C.toast("🚨 FORT BRINEWATER: RESTRICTED AREA!", "red"); C.addHeat(Math.max(0, 31 - C.W.heat), "TRESPASSING ON A MILITARY BASE!"); ALARM.cool = 25; }
      }
      if (ALARM.on) {
        ALARM.t += dt; ALARM.msg -= dt;
        if (ALARM.msg <= 0) { ALARM.msg = 7; if (ALARM.t > 1) C.toast("📢 " + PA[Math.floor(Math.random() * PA.length)], "red"); }
        if (!inside && ALARM.t > 4) ALARM.on = false;
      }
    } else ALARM.on = false;
    alarmAudio(ALARM.on && C.mode === "game");
  }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function lerpA(a, b, dt) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * Math.min(1, dt * 1.5); }
  return { AIRPORT, BASE, update, inBase, get alarm() { return ALARM.on; }, groups: { apG, baseG } };
}

// ---------- helpers ----------
function roadStrip(C, grp, pts, w, M, yFix) {
  const mat = M.__road || (M.__road = (() => { const m = C.MAT && C.MAT.asphalt ? C.MAT.asphalt.clone() : new THREE.MeshStandardMaterial({ color: 0x2c2e31, roughness: 0.9 }); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; return m; })());
  const pos = [], idx = [], uv = []; let u = 0, n = 0;
  const dense = [];
  for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), s = Math.max(1, Math.ceil(L / 4)); for (let k = 0; k < s; k++) dense.push([ax + (bx - ax) * k / s, az + (bz - az) * k / s]); }
  dense.push(pts[pts.length - 1]);
  for (let i = 0; i < dense.length; i++) {
    const [x, z] = dense[i], [nx, nz] = dense[Math.min(i + 1, dense.length - 1)], [px, pz] = dense[Math.max(i - 1, 0)];
    let dx = nx - px, dz = nz - pz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    if (i) u += Math.hypot(x - dense[i - 1][0], z - dense[i - 1][1]);
    for (const s of [-1, 1]) { const vx = x + dz * s * w / 2, vz = z - dx * s * w / 2; pos.push(vx, (yFix != null ? yFix : C.groundH(vx, vz)) + 0.07, vz); uv.push(s < 0 ? 0 : 1, u / w); }
    if (i) { const a = n - 2, b = n - 1, c = n, d = n + 1; idx.push(a, c, b, b, c, d); }
    n += 2;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal.array[1] < 0) { idx.reverse(); g.setIndex(idx); g.computeVertexNormals(); }
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; grp.add(m); return m;
}
function fence(C, grp, r, y, gaps, barbed, M, box, solid) {
  const H = 2.6, sides = { n: [[r.x0, r.z0], [r.x1, r.z0]], s: [[r.x0, r.z1], [r.x1, r.z1]], w: [[r.x0, r.z0], [r.x0, r.z1]], e: [[r.x1, r.z0], [r.x1, r.z1]] };
  for (const key in sides) {
    const [[ax, az], [bx, bz]] = sides[key], horiz = az === bz, a0 = horiz ? ax : az, a1 = horiz ? bx : bz;
    const segs = []; let cur = a0;
    for (const g of gaps.filter((g) => g.side === key).sort((p, q) => p.a - q.a)) { segs.push([cur, g.a]); cur = g.b; }
    segs.push([cur, a1]);
    for (const [s0, s1] of segs) {
      const len = s1 - s0; if (len < 1) continue;
      const geo = new THREE.PlaneGeometry(len, H); const uvs = geo.attributes.uv; for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * len / 1.6, uvs.getY(i) * H / 1.6);
      const m = new THREE.Mesh(geo, M.fence); const mid = (s0 + s1) / 2;
      if (horiz) m.position.set(mid, y + H / 2, az); else { m.position.set(ax, y + H / 2, mid); m.rotation.y = Math.PI / 2; }
      grp.add(m);
      for (let p = s0; p <= s1 + 0.01; p += 6) { const x = horiz ? p : ax, z = horiz ? az : p; box(grp, M.metal, x, y + (H + (barbed ? 0.6 : 0)) / 2, z, 0.12, H + (barbed ? 0.6 : 0), 0.12, 0x8a9099); }
      if (barbed) for (const o of [0.25, 0.45, 0.62]) { if (horiz) box(grp, M.metal, mid, y + H + o, az, len, 0.04, 0.04, 0x55595f); else box(grp, M.metal, ax, y + H + o, mid, 0.04, 0.04, len, 0x55595f); }
      if (horiz) solid(s0, s1, az - 0.25, az + 0.25); else solid(ax - 0.25, ax + 0.25, s0, s1);
    }
  }
}
// original generic twin-jet airliner (Pickle Air livery): +Z nose, wheels on y = 0
function buildAirlinerGeo(C) {
  const { MX, G } = C, parts = [];
  const fus = new THREE.CylinderGeometry(2.05, 2.05, 30, 20, 1, true); fus.rotateX(Math.PI / 2);
  parts.push([fus, MX(0, 4.2, 0), 0xf4f4f0]);
  const nose = new THREE.SphereGeometry(2.05, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2); nose.rotateX(Math.PI / 2); parts.push([nose, MX(0, 4.2, 15, 0, 0, 0, 1, 0.92, 2.1), 0xf4f4f0]);
  const tail = new THREE.ConeGeometry(2.05, 9, 20, 1, true); tail.rotateX(-Math.PI / 2); parts.push([tail, MX(0, 4.75, -19.4, -0.06, 0, 0, 1, 0.72, 1), 0xf4f4f0]);
  parts.push([G.box, MX(0, 3.0, 0, 0, 0, 0, 3.0, 1.2, 28), 0x2e7d32]); // green belly stripe
  for (const s of [-1, 1]) parts.push([G.box, MX(s * 2.0, 4.8, 1, 0, 0, 0, 0.06, 0.42, 26), 0x1b2733]); // window bands
  parts.push([G.box, MX(0, 5.2, 16.3, 0.5, 0, 0, 2.4, 0.5, 0.06), 0x1b2733]); // cockpit glass
  const wing = (s) => { const g = new THREE.BufferGeometry(); const P = [0, 0, 3.5, 0, 0, -3.8, s * 17, 1.6, -9.6, s * 17, 1.6, -11.2]; g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(s > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]); const n = g.toNonIndexed(); n.computeVertexNormals(); return n; };
  for (const s of [-1, 1]) {
    const w = wing(s); parts.push([w, MX(0, 3.1, -1), 0xd4d8dc]); const wb = wing(s); wb.scale(1, 1, 1); parts.push([wb, MX(0, 2.85, -1, 0, 0, 0, 1, 1, 1), 0xb9bec4]);
    parts.push([G.box, MX(s * 7, 3.3, -3.1, 0, -s * 0.45, 0, 7, 0.3, 4.4), 0xd4d8dc]);
    const nac = new THREE.CylinderGeometry(1.25, 1.05, 4.4, 16, 1, false); nac.rotateX(Math.PI / 2); parts.push([nac, MX(s * 6.2, 2.0, 1.8), 0xe8eaec]);
    parts.push([G.cyl, MX(s * 6.2, 2.0, 4.02, Math.PI / 2, 0, 0, 1.0, 0.05, 1.0), 0x15181c]);
    parts.push([G.box, MX(s * 6.2, 2.9, 0.6, 0, 0, 0, 0.3, 1.0, 2.6), 0xc9ced3]);
    const hs = new THREE.BufferGeometry(); hs.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -18.5, 0, 0, -22.5, s * 6.4, 0.6, -23.6, s * 6.4, 0.6, -24.6], 3)); hs.setIndex(s > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]); const hsn = hs.toNonIndexed(); hsn.computeVertexNormals(); parts.push([hsn, MX(0, 5.4, 0), 0xd4d8dc]);
    parts.push([G.cyl, MX(s * 1.1, 0.55, -1.6, 0, 0, Math.PI / 2, 0.55, 0.7, 0.55), 0x16181b]); parts.push([G.box, MX(s * 1.1, 1.6, -1.6, 0, 0, 0, 0.25, 2.2, 0.25), 0x9aa0a6]);
  }
  const fin = new THREE.BufferGeometry(); fin.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -16.8, 0, 0, -22.8, 0, 7.4, -23.0, 0, 7.4, -25.4], 3)); fin.setIndex([0, 2, 1, 1, 2, 3, 0, 1, 2, 1, 3, 2]); const finN = fin.toNonIndexed(); finN.computeVertexNormals();
  parts.push([finN, MX(0, 5.8, 0), 0x2e7d32]);
  parts.push([G.box, MX(0, 7.0, -21.6, 0.5, 0, 0, 0.1, 2.6, 0.8), 0xd9a326]);
  parts.push([G.cyl, MX(0, 0.55, 12.5, 0, 0, Math.PI / 2, 0.45, 0.5, 0.45), 0x16181b]); parts.push([G.box, MX(0, 1.5, 12.5, 0, 0, 0, 0.2, 2.0, 0.2), 0x9aa0a6]);
  return C.merge(parts);
}
function buildPropPlaneGeo(C) {
  const { MX, G } = C, parts = [];
  const fus = new THREE.CylinderGeometry(0.62, 0.35, 7.2, 12); fus.rotateX(Math.PI / 2); parts.push([fus, MX(0, 1.5, 0), 0xf4f1e8]);
  parts.push([G.sph, MX(0, 1.55, 3.4, 0, 0, 0, 0.62, 0.6, 0.7), 0xf4f1e8]);
  parts.push([G.box, MX(0, 2.05, 0.9, 0, 0, 0, 10.4, 0.12, 1.5), 0xf4f1e8]);
  for (const s of [-1, 1]) parts.push([G.box, MX(s * 3.2, 2.06, 0.9, 0, 0, 0, 0.5, 0.13, 1.52), 0xd12a2a]);
  parts.push([G.box, MX(0, 1.95, 1.4, -0.35, 0, 0, 1.1, 0.5, 1.2), 0x1b2733]);
  parts.push([G.box, MX(0, 1.7, -3.3, 0, 0, 0, 3.4, 0.08, 0.9), 0xf4f1e8]);
  parts.push([G.box, MX(0, 2.35, -3.3, 0, 0, 0, 0.08, 1.4, 1.0), 0xd12a2a]);
  parts.push([G.box, MX(0, 1.55, 3.95, 0, 0, 0, 1.8, 0.12, 0.05), 0x222222]);
  for (const s of [-1, 1]) { parts.push([G.cyl, MX(s * 1.1, 0.32, 0.6, 0, 0, Math.PI / 2, 0.3, 0.2, 0.3), 0x18191b]); parts.push([G.box, MX(s * 0.8, 0.8, 0.6, 0, 0, s * 0.6, 0.08, 1.0, 0.1), 0x9aa0a6]); }
  parts.push([G.cyl, MX(0, 0.3, 2.8, 0, 0, Math.PI / 2, 0.25, 0.16, 0.25), 0x18191b]);
  return C.merge(parts);
}
