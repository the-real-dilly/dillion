// =====================================================================
// DILLY GONE MAD — REALISTIC FORCES KIT (ships, aircraft, armour, infantry)
//  Loaded by dgm-enemy-models.js, which swaps these builders into the
//  shared enemy kit so every module (Invasion Mode, Red Octomato, Tomato
//  Island, Operation Red Giant) gets the upgraded models with the same userData.
//
//  The shapes and proportions follow real-world hardware TYPES (a US-style
//  destroyer with an angled deckhouse and octagonal radar panels, a
//  ski-jump carrier, a swing-wing strategic bomber, twin-engine fighters,
//  coaxial-rotor attack helicopters, MBTs with reactive armour, 8x8 APCs…)
//  but every visible name, hull number, insignia and marking is fictional:
//  the Tomato faction (Tomatograd) and Dilly's pickle forces.
//
//  Tech: smooth lofted hulls/fuselages, chamfered (beveled) boxes, tapered
//  prisms for faceted superstructures, world-projected UVs so canvas
//  panel/rust/soot textures + generated normal maps keep a constant texel
//  density, merged buckets per material, THREE.LOD (hi/lo) per vehicle,
//  instanced infantry, decals, nav lights, wakes, bow spray, rotor blur,
//  afterburner glow and damage smoke/fire driven by one shared ticker.
// =====================================================================
export function makeRealKit(C) {
  if (C.__realKit) return C.__realKit;
  const { THREE } = C;
  const PI = Math.PI, HP = PI / 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const SRGB = (t) => { t.encoding = THREE.sRGBEncoding; return t; };

  // ------------------------------------------------------------------ canvas textures
  const cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
  const mkTex = (c, srgb = true, rep = true) => { const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) SRGB(t); t.anisotropy = 8; return t; };
  const noise = (x, w, h, n, a = 0.08, s = 2) => { for (let i = 0; i < n; i++) { const v = Math.random() * a * 2 - a; x.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; x.fillRect(Math.random() * w, Math.random() * h, s, s); } };
  // height canvas -> tangent-space normal map (sobel)
  function normalFrom(src, strength = 2) {
    const w = src.width, h = src.height, sx = src.getContext("2d").getImageData(0, 0, w, h).data;
    const [c, x] = cv(w, h); const img = x.createImageData(w, h), d = img.data;
    const H = (i, j) => sx[(((j + h) % h) * w + ((i + w) % w)) * 4] / 255;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const dx = (H(i + 1, j) - H(i - 1, j)) * strength, dy = (H(i, j + 1) - H(i, j - 1)) * strength;
      const L = Math.hypot(dx, dy, 1), o = (j * w + i) * 4;
      d[o] = (-dx / L * 0.5 + 0.5) * 255; d[o + 1] = (dy / L * 0.5 + 0.5) * 255; d[o + 2] = (1 / L * 0.5 + 0.5) * 255; d[o + 3] = 255;
    }
    x.putImageData(img, 0, 0); return mkTex(c, false);
  }
  // naval hull plating: plate seams, weld beads, rust drips & salt grime (v runs vertically on side faces)
  const TX = {};
  {
    const [c, x] = cv(512, 512), [hc, hx] = cv(512, 512);
    x.fillStyle = "#d6d8da"; x.fillRect(0, 0, 512, 512); hx.fillStyle = "#808080"; hx.fillRect(0, 0, 512, 512);
    for (let py = 0; py < 512; py += 64) { x.fillStyle = "rgba(30,34,40,0.32)"; x.fillRect(0, py, 512, 1.5); hx.fillStyle = "#5a5a5a"; hx.fillRect(0, py, 512, 2); }
    for (let row = 0; row < 8; row++) for (let px = (row % 2) * 80; px < 512; px += 160) { x.fillStyle = "rgba(30,34,40,0.26)"; x.fillRect(px, row * 64, 1.5, 64); hx.fillStyle = "#606060"; hx.fillRect(px, row * 64, 2, 64); }
    for (let i = 0; i < 140; i++) { // plate tone variation
      x.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${rnd(0.01, 0.045)})`; x.fillRect((Math.random() * 4 | 0) * 160 - 80 * (Math.random() < 0.5), (Math.random() * 8 | 0) * 64, 160, 64);
    }
    for (let i = 0; i < 120; i++) { // rust drips from seams/scuppers
      const px = Math.random() * 512, py = (Math.random() * 8 | 0) * 64 + rnd(0, 4), L = rnd(14, 70), g = x.createLinearGradient(0, py, 0, py + L);
      g.addColorStop(0, `rgba(120,62,30,${rnd(0.25, 0.5)})`); g.addColorStop(1, "rgba(120,62,30,0)"); x.fillStyle = g; x.fillRect(px, py, rnd(1.5, 4), L);
    }
    for (let i = 0; i < 60; i++) { const px = Math.random() * 512, py = Math.random() * 512, g = x.createLinearGradient(0, py, 0, py + 90); g.addColorStop(0, "rgba(20,22,24,0.12)"); g.addColorStop(1, "rgba(20,22,24,0)"); x.fillStyle = g; x.fillRect(px, py, rnd(4, 18), 90); }
    noise(x, 512, 512, 16000, 0.05); noise(hx, 512, 512, 9000, 0.06);
    TX.hull = mkTex(c); TX.hullN = normalFrom(hc, 2.5);
  }
  { // non-skid deck
    const [c, x] = cv(512, 512); x.fillStyle = "#b9bbbd"; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(0,0,0,${rnd(0.02, 0.08)})`; x.beginPath(); x.ellipse(Math.random() * 512, Math.random() * 512, rnd(10, 60), rnd(6, 30), Math.random() * 3, 0, 7); x.fill(); }
    for (let i = 0; i < 40; i++) { x.strokeStyle = "rgba(0,0,0,0.12)"; x.lineWidth = rnd(1, 3); x.beginPath(); const px = Math.random() * 512, py = Math.random() * 512; x.moveTo(px, py); x.lineTo(px + rnd(-90, 90), py + rnd(-20, 20)); x.stroke(); }
    noise(x, 512, 512, 30000, 0.09, 1.5);
    TX.deck = mkTex(c);
  }
  { // aircraft skin: panel lines, fastener rows, access hatches, exhaust staining
    const [c, x] = cv(512, 512), [hc, hx] = cv(512, 512);
    x.fillStyle = "#dfe2e5"; x.fillRect(0, 0, 512, 512); hx.fillStyle = "#808080"; hx.fillRect(0, 0, 512, 512);
    const line = (x0, y0, x1, y1) => { x.strokeStyle = "rgba(25,30,36,0.42)"; x.lineWidth = 1.1; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); hx.strokeStyle = "#4a4a4a"; hx.lineWidth = 2; hx.beginPath(); hx.moveTo(x0, y0); hx.lineTo(x1, y1); hx.stroke(); };
    for (let gx = 0; gx < 512; gx += 128) line(gx, 0, gx, 512);
    for (let gy = 0; gy < 512; gy += 96) line(0, gy, 512, gy);
    for (let i = 0; i < 26; i++) { const px = Math.random() * 480, py = Math.random() * 480, w = rnd(14, 60), h = rnd(10, 44); line(px, py, px + w, py); line(px + w, py, px + w, py + h); line(px + w, py + h, px, py + h); line(px, py + h, px, py); }
    x.fillStyle = "rgba(25,30,36,0.3)"; for (let gy = 4; gy < 512; gy += 96) for (let px = 0; px < 512; px += 6) x.fillRect(px, gy, 1.2, 1.2);
    for (let gx = 4; gx < 512; gx += 128) for (let py = 0; py < 512; py += 6) x.fillRect(gx, py, 1.2, 1.2);
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${rnd(0.02, 0.06)})`; x.fillRect((Math.random() * 4 | 0) * 128, (Math.random() * 6 | 0) * 96, 128, 96); }
    noise(x, 512, 512, 12000, 0.035); noise(hx, 512, 512, 4000, 0.03);
    TX.air = mkTex(c); TX.airN = normalFrom(hc, 2.0);
  }
  { // splinter camo for flankers (tinted by vertex colour)
    const [c, x] = cv(512, 512); x.fillStyle = "#e4e8ec"; x.fillRect(0, 0, 512, 512);
    const cols = ["#b5c0cc", "#9aa8b8", "#c9d1da"];
    for (let i = 0; i < 46; i++) { x.fillStyle = cols[i % 3]; x.beginPath(); const px = Math.random() * 512, py = Math.random() * 512; x.moveTo(px, py); for (let k = 0; k < 4; k++) x.lineTo(px + rnd(-150, 150), py + rnd(-110, 110)); x.closePath(); x.fill(); }
    for (let gx = 0; gx < 512; gx += 128) { x.fillStyle = "rgba(25,30,36,0.35)"; x.fillRect(gx, 0, 1, 512); }
    for (let gy = 0; gy < 512; gy += 96) { x.fillStyle = "rgba(25,30,36,0.35)"; x.fillRect(0, gy, 512, 1); }
    noise(x, 512, 512, 9000, 0.035);
    TX.splinter = mkTex(c);
  }
  { // armour: cast/rolled steel mottling, scratches, dust
    const [c, x] = cv(256, 256), [hc, hx] = cv(256, 256);
    x.fillStyle = "#d4d4d0"; x.fillRect(0, 0, 256, 256); hx.fillStyle = "#808080"; hx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? "255,250,235" : "20,20,10"},${rnd(0.02, 0.07)})`; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, rnd(8, 40), 0, 7); x.fill(); }
    for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(255,255,240,${rnd(0.08, 0.2)})`; x.lineWidth = 0.8; x.beginPath(); const px = Math.random() * 256, py = Math.random() * 256; x.moveTo(px, py); x.lineTo(px + rnd(-14, 14), py + rnd(-6, 6)); x.stroke(); }
    for (let i = 0; i < 400; i++) { hx.fillStyle = `rgba(${Math.random() < 0.5 ? 255 : 0},${Math.random() < 0.5 ? 255 : 0},${0},0.15)`; hx.beginPath(); hx.arc(Math.random() * 256, Math.random() * 256, rnd(1, 5), 0, 7); hx.fill(); }
    noise(x, 256, 256, 9000, 0.07); noise(hx, 256, 256, 6000, 0.12);
    TX.armor = mkTex(c); TX.armorN = normalFrom(hc, 1.2);
  }
  { // 3-tone woodland camo (Tomato ground forces) — tinted lightly by vertex colour
    const [c, x] = cv(512, 512); x.fillStyle = "#8a9060"; x.fillRect(0, 0, 512, 512);
    const blob = (col, n, r) => { x.fillStyle = col; for (let i = 0; i < n; i++) { x.beginPath(); const px = Math.random() * 512, py = Math.random() * 512; for (let k = 0; k < 9; k++) { const a = k / 9 * PI * 2, rr = r * rnd(0.5, 1.2); x.lineTo(px + Math.cos(a) * rr * 1.6, py + Math.sin(a) * rr); } x.closePath(); x.fill(); } };
    blob("#5d6a3c", 34, 46); blob("#2c2f22", 26, 30); blob("#b5a777", 14, 22);
    noise(x, 512, 512, 14000, 0.07);
    for (let i = 0; i < 40; i++) { x.fillStyle = "rgba(90,72,48,0.12)"; x.fillRect(Math.random() * 512, Math.random() * 512, rnd(2, 6), rnd(20, 60)); }
    TX.camo = mkTex(c);
  }
  { // anechoic tiles
    const [c, x] = cv(256, 256), [hc, hx] = cv(256, 256);
    x.fillStyle = "#30343a"; x.fillRect(0, 0, 256, 256); hx.fillStyle = "#000"; hx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 16) for (let px = (py / 16 % 2) * 8; px < 256; px += 16) { const v = 200 + Math.random() * 55 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(px + 1, py + 1, 14, 14); hx.fillStyle = "#c0c0c0"; hx.fillRect(px + 1, py + 1, 14, 14); if (Math.random() < 0.03) { x.fillStyle = "#555"; x.fillRect(px + 1, py + 1, 14, 14); } }
    for (let i = 0; i < 30; i++) { x.fillStyle = "rgba(140,80,40,0.25)"; x.fillRect(Math.random() * 256, Math.random() * 256, rnd(2, 6), rnd(10, 40)); }
    TX.tile = mkTex(c); TX.tileN = normalFrom(hc, 1.5);
  }
  { // rotor blur disc
    const [c, x] = cv(256, 256); const g = x.createRadialGradient(128, 128, 8, 128, 128, 127);
    g.addColorStop(0, "rgba(30,32,36,0.0)"); g.addColorStop(0.08, "rgba(30,32,36,0.35)"); g.addColorStop(0.9, "rgba(40,42,46,0.22)"); g.addColorStop(1, "rgba(40,42,46,0)");
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    for (let r = 20; r < 128; r += 9) { x.strokeStyle = `rgba(20,20,20,${0.04 + Math.random() * 0.05})`; x.lineWidth = 2; x.beginPath(); x.arc(128, 128, r, 0, 7); x.stroke(); }
    TX.blur = mkTex(c, true, false);
  }
  { // wake foam (u across, v along: v=0 at stern)
    const [c, x] = cv(256, 512); x.clearRect(0, 0, 256, 512);
    for (let i = 0; i < 2600; i++) {
      const v = Math.random(), spread = 0.12 + v * 0.42, side = Math.random() < 0.5 ? -1 : 1;
      const inner = Math.random() < 0.55; const u = 0.5 + (inner ? (Math.random() - 0.5) * (0.16 + v * 0.2) : side * spread * rnd(0.85, 1.05));
      const a = (1 - v) * rnd(0.25, 0.7); x.fillStyle = `rgba(255,255,255,${a})`;
      x.beginPath(); x.ellipse(u * 256, v * 512, rnd(2, 7), rnd(3, 12), 0, 0, 7); x.fill();
    }
    TX.wake = mkTex(c, true, false); TX.wake.wrapT = THREE.RepeatWrapping;
  }
  { // bow spray
    const [c, x] = cv(128, 128); for (let i = 0; i < 500; i++) { const a = Math.random(); x.fillStyle = `rgba(255,255,255,${(1 - a) * 0.6})`; x.beginPath(); x.arc(rnd(10, 118), 128 - a * 120, rnd(1, 5), 0, 7); x.fill(); }
    TX.spray = mkTex(c, true, false);
  }
  { // railing (stanchions + two wires) — alphaTest strip
    const [c, x] = cv(256, 32); x.clearRect(0, 0, 256, 32); x.fillStyle = "#e6e8ea";
    x.fillRect(0, 2, 256, 2); x.fillRect(0, 15, 256, 2); for (let px = 4; px < 256; px += 32) x.fillRect(px, 2, 3, 30);
    TX.rail = mkTex(c, true); TX.rail.wrapT = THREE.ClampToEdgeWrapping;
  }

  // ------------------------------------------------------------------ materials (shared)
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true }, o));
  const M = {
    hull: std({ map: TX.hull, normalMap: TX.hullN, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.62, metalness: 0.3 }),
    deck: std({ map: TX.deck, roughness: 0.93, metalness: 0.08 }),
    air: std({ map: TX.air, normalMap: TX.airN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.46, metalness: 0.36 }),
    splinter: std({ map: TX.splinter, normalMap: TX.airN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.5, metalness: 0.3 }),
    armor: std({ map: TX.armor, normalMap: TX.armorN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.84, metalness: 0.22 }),
    camo: std({ map: TX.camo, normalMap: TX.armorN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.86, metalness: 0.15 }),
    steel: std({ map: TX.armor, roughness: 0.36, metalness: 0.82 }),
    rubber: std({ roughness: 0.95, metalness: 0.02 }),
    paint: std({ roughness: 0.55, metalness: 0.25 }),
    tile: std({ map: TX.tile, normalMap: TX.tileN, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.9, metalness: 0.05 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0d1a26, roughness: 0.06, metalness: 0.7, clearcoat: 1, clearcoatRoughness: 0.05 }),
    canopy: new THREE.MeshPhysicalMaterial({ color: 0x9fb8c8, roughness: 0.03, metalness: 0.25, transparent: true, opacity: 0.45, clearcoat: 1, emissive: 0x1a1406, emissiveIntensity: 0.25 }),
    navR: new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }),
    navG: new THREE.MeshBasicMaterial({ color: 0x2aff6a, toneMapped: false }),
    navW: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false }),
    burner: new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    burnCore: new THREE.MeshBasicMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    heat: new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    fire: new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    blur: new THREE.MeshBasicMaterial({ map: TX.blur, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    wake: new THREE.MeshBasicMaterial({ map: TX.wake, transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }),
    spray: new THREE.MeshBasicMaterial({ map: TX.spray, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    rail: new THREE.MeshStandardMaterial({ map: TX.rail, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 })
  };
  // per-material world-projection UV density (metres per texture tile)
  const UVS = { hull: 1 / 14, deck: 1 / 18, air: 1 / 5.5, splinter: 1 / 9, armor: 1 / 2.6, camo: 1 / 5.5, steel: 1 / 2, tile: 1 / 3.2, rubber: 1, paint: 1 / 4 };

  // ------------------------------------------------------------------ geometry primitives
  const GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
    cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
    cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
    oct: new THREE.CylinderGeometry(1, 1, 1, 8),
    sph: new THREE.SphereGeometry(1, 18, 12),
    hsph: new THREE.SphereGeometry(1, 18, 9, 0, PI * 2, 0, HP),
    cone: new THREE.ConeGeometry(1, 1, 16),
    torus: new THREE.TorusGeometry(1, 0.12, 8, 28)
  };
  const MX = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "XYZ")), new THREE.Vector3(sx, sy, sz));
  // chamfered box of exact size (cached)
  const bevCache = new Map();
  function bevBox(w, h, d, c) {
    c = Math.min(c, w * 0.45, h * 0.45, d * 0.45);
    const key = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}|${c.toFixed(3)}`;
    let g = bevCache.get(key);
    if (!g) {
      const s = new THREE.Shape(), hw = w / 2 - c, hh = h / 2 - c, k = Math.min(c * 0.8, hw * 0.9, hh * 0.9);
      s.moveTo(-hw + k, -hh); s.lineTo(hw - k, -hh); s.lineTo(hw, -hh + k); s.lineTo(hw, hh - k); s.lineTo(hw - k, hh); s.lineTo(-hw + k, hh); s.lineTo(-hw, hh - k); s.lineTo(-hw, -hh + k); s.lineTo(-hw + k, -hh);
      g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * c), bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelSegments: 1, curveSegments: 1 });
      g.translate(0, 0, -(d - 2 * c) / 2);
      if (g.index) g = g.toNonIndexed(); g.computeVertexNormals();
      bevCache.set(key, g);
    }
    return g;
  }
  // tapered prism: footprint polygon in XZ (CCW seen from above), bottom y0, height h, top scale [sx,sz] (+offset dz)
  function prism(pts, y0, h, sx = 1, sz = 1, dz = 0, dx = 0) {
    const n = pts.length, cx = pts.reduce((a, p) => a + p[0], 0) / n, cz = pts.reduce((a, p) => a + p[1], 0) / n;
    const top = pts.map(([x, z]) => [cx + (x - cx) * sx + dx, cz + (z - cz) * sz + dz]);
    const pos = [];
    const tri = (a, b, c2) => pos.push(...a, ...b, ...c2);
    // orient so normals face out: use signed area
    let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const flip = area > 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = [pts[i][0], y0, pts[i][1]], b = [pts[j][0], y0, pts[j][1]], c2 = [top[j][0], y0 + h, top[j][1]], d = [top[i][0], y0 + h, top[i][1]];
      if (flip) { tri(a, c2, b); tri(a, d, c2); } else { tri(a, b, c2); tri(a, c2, d); }
    }
    for (let i = 1; i < n - 1; i++) {
      const a = [top[0][0], y0 + h, top[0][1]], b = [top[i][0], y0 + h, top[i][1]], c2 = [top[i + 1][0], y0 + h, top[i + 1][1]];
      if (flip) tri(a, c2, b); else tri(a, b, c2);
      const e = [pts[0][0], y0, pts[0][1]], f = [pts[i][0], y0, pts[i][1]], g2 = [pts[i + 1][0], y0, pts[i + 1][1]];
      if (flip) tri(e, f, g2); else tri(e, g2, f);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  }
  // smooth loft through closed rings of [x,y,z] (equal length). caps: flat fans.
  function loft(rings, capA = true, capB = true, smooth = true) {
    const n = rings[0].length, pos = [], idx = [];
    for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2]);
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
      const k = (j + 1) % n, a = i * n + j, b = i * n + k, c2 = (i + 1) * n + k, d = (i + 1) * n + j;
      idx.push(a, b, c2, a, c2, d);
    }
    const cap = (ri, rev) => {
      const r = rings[ri], base = pos.length / 3; let cx = 0, cy = 0, cz = 0;
      for (const p of r) { cx += p[0] / n; cy += p[1] / n; cz += p[2] / n; pos.push(p[0], p[1], p[2]); }
      pos.push(cx, cy, cz); const ci = base + n;
      for (let j = 0; j < n; j++) { const k = (j + 1) % n; if (rev) idx.push(ci, base + k, base + j); else idx.push(ci, base + j, base + k); }
    };
    if (capA) cap(0, false); if (capB) cap(rings.length - 1, true);
    let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    // fix winding so normals point away from ring centroid
    g.computeVertexNormals();
    const P0 = rings[Math.floor(rings.length / 2)], cen = P0.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n, a[2] + p[2] / n], [0, 0, 0]);
    const ii = Math.floor(rings.length / 2) * n, nn = g.attributes.normal;
    let dot = 0; for (let j = 0; j < n; j++) { const p = P0[j]; dot += (p[0] - cen[0]) * nn.getX(ii + j) + (p[1] - cen[1]) * nn.getY(ii + j) + (p[2] - cen[2]) * nn.getZ(ii + j); }
    if (dot < 0) { const I = g.index.array; for (let t = 0; t < I.length; t += 3) { const tmp = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = tmp; } g.computeVertexNormals(); }
    if (!smooth) { g = g.toNonIndexed(); g.computeVertexNormals(); }
    return g;
  }
  const ell = (z, rx, ry, cy = 0, n = 16, cx = 0, sq = 1) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * PI * 2, c2 = Math.cos(a), s = Math.sin(a); p.push([cx + Math.sign(c2) * Math.pow(Math.abs(c2), sq) * rx, cy + Math.sign(s) * Math.pow(Math.abs(s), sq) * ry, z]); } return p; };
  // flat-bottomed chined section (stealth fuselages) — 10 pts
  const chineSec = (z, w, top, chineY, bot, cy = 0, cw = 1) => [[0, top], [w * 0.42, top * 0.9], [w * cw, chineY], [w * 0.8, bot * 0.75], [w * 0.3, bot], [-w * 0.3, bot], [-w * 0.8, bot * 0.75], [-w * cw, chineY], [-w * 0.42, top * 0.9], [0, top]].slice(0, 9).map(([x, y]) => [x, y + cy, z]);
  // airfoil panel loft between two chord stations (each: {x,y,zLE,zTE,t})
  function wingGeo(st) {
    const sec = (s) => { const L = s.zLE - s.zTE, t = s.t; return [[s.x, s.y, s.zLE], [s.x, s.y + t * 0.55, s.zLE - L * 0.18], [s.x, s.y + t * 0.5, s.zLE - L * 0.45], [s.x, s.y + t * 0.15, s.zTE + L * 0.08], [s.x, s.y, s.zTE], [s.x, s.y - t * 0.1, s.zTE + L * 0.1], [s.x, s.y - t * 0.3, s.zLE - L * 0.45], [s.x, s.y - t * 0.25, s.zLE - L * 0.15]]; };
    return loft(st.map(sec), true, true, true);
  }
  // vertical fin (span along local +Y) — stations {y, zLE, zTE, t}
  function finGeo(st) {
    const sec = (s) => { const L = s.zLE - s.zTE, t = s.t; return [[0, s.y, s.zLE], [t * 0.5, s.y, s.zLE - L * 0.3], [t * 0.3, s.y, s.zTE + L * 0.15], [0, s.y, s.zTE], [-t * 0.3, s.y, s.zTE + L * 0.15], [-t * 0.5, s.y, s.zLE - L * 0.3]]; };
    return loft(st.map(sec), true, true, true);
  }

  // world-projected UVs (box mapping) so textures keep constant density on any part
  function boxUV(g, s) {
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      if (ay >= ax && ay >= az) { uv[i * 2] = p.getX(i) * s; uv[i * 2 + 1] = p.getZ(i) * s; }
      else if (ax >= az) { uv[i * 2] = p.getZ(i) * s; uv[i * 2 + 1] = p.getY(i) * s; }
      else { uv[i * 2] = p.getX(i) * s; uv[i * 2 + 1] = p.getY(i) * s; }
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
  // merge [geo, matrix, colour|null] (null keeps the geo's own colour attribute)
  const _c = new THREE.Color(), _n3 = new THREE.Matrix3();
  function mergeParts(parts) {
    let n = 0; const gs = [];
    for (const [g0, m, col] of parts) { const g = g0.index ? g0.toNonIndexed() : g0.clone(); if (m) { g.applyMatrix4(m); } if (!g.attributes.normal) g.computeVertexNormals(); gs.push([g, col]); n += g.attributes.position.count; }
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), colA = new Float32Array(n * 3); let o = 0;
    for (const [g, col] of gs) {
      const cnt = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      if (col == null && g.attributes.color) colA.set(g.attributes.color.array, o * 3);
      else { _c.set(col == null ? 0xffffff : col); for (let i = 0; i < cnt; i++) { colA[(o + i) * 3] = _c.r; colA[(o + i) * 3 + 1] = _c.g; colA[(o + i) * 3 + 2] = _c.b; } }
      o += cnt; g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); geo.setAttribute("color", new THREE.BufferAttribute(colA, 3));
    geo.computeBoundingSphere();
    return geo;
  }

  // ------------------------------------------------------------------ builder (material buckets, hi/lo detail tiers)
  function Builder() {
    const B = { buckets: {}, mat: "hull", tier: "base" };
    const push = (g, m, c) => { const k = B.mat; (B.buckets[k] || (B.buckets[k] = { base: [], hi: [] }))[B.tier].push([g, m, c]); return B; };
    B.use = (mat) => { B.mat = mat; return B; };
    B.hi = (fn) => { const t = B.tier; B.tier = "hi"; fn(); B.tier = t; return B; };
    B.geo = (g, m, c) => push(g, m || null, c);
    B.box = (x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0, bev = -1) => {
      const b = bev < 0 ? Math.min(0.22, Math.min(w, h, d) * 0.12) : bev;
      return b > 0.004 ? push(bevBox(w, h, d, b), MX(x, y, z, rx, ry, rz), c) : push(GEO.box, MX(x, y, z, rx, ry, rz, w, h, d), c);
    };
    B.cyl = (x, y, z, r, h, c, rx = 0, ry = 0, rz = 0, r2 = r, seg = 16) => push(r2 === r ? (seg <= 6 ? GEO.cyl6 : seg <= 8 ? GEO.cyl8 : GEO.cyl) : new THREE.CylinderGeometry(r2, r, 1, seg), MX(x, y, z, rx, ry, rz, r2 === r ? r : 1, h, r2 === r ? r : 1), c);
    B.cylZ = (x, y, z, r, len, c, r2 = r, seg = 16) => B.cyl(x, y, z, r, len, c, HP, 0, 0, r2, seg); // tip (r2) toward +Z
    B.cylX = (x, y, z, r, len, c, seg = 16) => B.cyl(x, y, z, r, len, c, 0, 0, HP, r, seg);
    B.sph = (x, y, z, rx, ry, rz, c, rotX = 0, rotY = 0, rotZ = 0) => push(GEO.sph, MX(x, y, z, rotX, rotY, rotZ, rx, ry, rz), c);
    B.hsph = (x, y, z, rx, ry, rz, c, rotX = 0) => push(GEO.hsph, MX(x, y, z, rotX, 0, 0, rx, ry, rz), c);
    B.cone = (x, y, z, r, h, c, rx = 0, ry = 0, rz = 0) => push(GEO.cone, MX(x, y, z, rx, ry, rz, r, h, r), c);
    B.prism = (pts, y0, h, c, sx = 1, sz = 1, dz = 0, m = null, dx = 0) => push(prism(pts, y0, h, sx, sz, dz, dx), m, c);
    B.loft = (rings, c, capA = true, capB = true, smooth = true, m = null) => push(loft(rings, capA, capB, smooth), m, c);
    B.oct = (x, y, z, r, t, c, rx = 0, ry = 0, rz = 0) => push(GEO.oct, MX(x, y, z, rx, ry, rz, r, t, r), c);
    B.torus = (x, y, z, r, c, rx = 0, ry = 0, rz = 0, sy = 1) => push(GEO.torus, MX(x, y, z, rx, ry, rz, r, r, r * sy), c);
    // build: returns {hi: Group, lo: Group}, attaching a THREE.LOD to parent when lodDist given
    B.build = (parent, lodDist = 0, shadow = true) => {
      const hi = new THREE.Group(), lo = new THREE.Group();
      for (const k in B.buckets) {
        const bk = B.buckets[k], mat = M[k] || k;
        const s = UVS[k] || 0.2;
        const all = bk.base.concat(bk.hi);
        if (all.length) { const g = mergeParts(all); boxUV(g, s); const m = new THREE.Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = shadow; hi.add(m); }
        if (lodDist && bk.base.length) { const g = mergeParts(bk.base); boxUV(g, s); const m = new THREE.Mesh(g, mat); m.castShadow = false; m.receiveShadow = false; lo.add(m); }
      }
      if (lodDist) {
        const lod = new THREE.LOD(); lod.addLevel(hi, 0); lod.addLevel(lo, lodDist); parent.add(lod);
      } else parent.add(hi);
      return { hi, lo };
    };
    return B;
  }

  // ------------------------------------------------------------------ decals
  function textTex(txt, o = {}) {
    const w = o.w || 512, h = o.h || 128, [c, x] = cv(w, h);
    x.textAlign = "center"; x.textBaseline = "middle"; x.font = `${o.weight || 900} ${o.font || Math.round(h * 0.78)}px ${o.family || "'Barlow Condensed', Impact, sans-serif"}`;
    if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, w, h); }
    if (o.shadow) { x.fillStyle = o.shadow; x.fillText(txt, w / 2 + h * 0.05, h / 2 + h * 0.05); }
    if (o.stroke) { x.lineWidth = o.lw || h * 0.06; x.strokeStyle = o.stroke; x.strokeText(txt, w / 2, h / 2); }
    x.fillStyle = o.col || "#f3f4f6"; x.fillText(txt, w / 2, h / 2);
    if (o.wear) { x.globalCompositeOperation = "destination-out"; for (let i = 0; i < o.wear; i++) { x.fillStyle = `rgba(0,0,0,${rnd(0.2, 0.7)})`; x.fillRect(Math.random() * w, Math.random() * h, rnd(1, 4), rnd(1, 4)); } x.globalCompositeOperation = "source-over"; }
    return mkTex(c, true, false);
  }
  const decalMat = (tex, opacity = 1) => new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide });
  const decalCache = new Map();
  const cachedMat = (key, fn) => { let m = decalCache.get(key); if (!m) { m = fn(); decalCache.set(key, m); } return m; };
  const plane = new THREE.PlaneGeometry(1, 1);
  function decal(parent, mat, x, y, z, w, h, rx = 0, ry = 0, rz = 0) { const d = new THREE.Mesh(plane, mat); d.position.set(x, y, z); d.rotation.set(rx, ry, rz); d.scale.set(w, h, 1); d.renderOrder = 2; parent.add(d); return d; }
  // fictional insignia
  const insigniaTex = {
    tomato: (() => { const [c, x] = cv(256, 256);
      x.fillStyle = "#facc15"; x.beginPath(); x.arc(128, 128, 124, 0, 7); x.fill(); x.fillStyle = "#14532d"; x.beginPath(); x.arc(128, 128, 108, 0, 7); x.fill();
      x.fillStyle = "#dc2626"; x.beginPath(); x.moveTo(128, 70); x.bezierCurveTo(200, 58, 214, 120, 196, 160); x.bezierCurveTo(180, 200, 150, 208, 128, 196); x.bezierCurveTo(106, 208, 76, 200, 60, 160); x.bezierCurveTo(42, 120, 56, 58, 128, 70); x.fill();
      x.strokeStyle = "rgba(120,10,10,0.55)"; x.lineWidth = 4; for (const dx of [-30, 0, 30]) { x.beginPath(); x.moveTo(128 + dx * 0.4, 78); x.quadraticCurveTo(128 + dx, 140, 128 + dx * 0.6, 194); x.stroke(); }
      x.fillStyle = "rgba(255,255,255,0.35)"; x.beginPath(); x.ellipse(92, 104, 16, 9, -0.6, 0, 7); x.fill();
      x.fillStyle = "#4ade80"; for (let k = 0; k < 5; k++) { const a = -HP + (k - 2) * 0.62; x.beginPath(); x.moveTo(128, 74); x.lineTo(128 + Math.cos(a - 0.25) * 18, 74 + Math.sin(a - 0.25) * 14); x.lineTo(128 + Math.cos(a) * 46, 74 + Math.sin(a) * 30 + 14); x.lineTo(128 + Math.cos(a + 0.25) * 18, 74 + Math.sin(a + 0.25) * 14); x.fill(); }
      x.fillRect(123, 40, 10, 36); return mkTex(c, true, false); })(),
    pickle: (() => { const [c, x] = cv(256, 256); x.fillStyle = "#1e3a8a"; x.beginPath(); x.arc(128, 128, 122, 0, 7); x.fill(); x.fillStyle = "#f8fafc"; x.beginPath(); x.arc(128, 128, 98, 0, 7); x.fill(); x.fillStyle = "#3f8f2a"; x.beginPath(); x.ellipse(128, 128, 34, 84, 0.5, 0, 7); x.fill(); x.fillStyle = "#77c043"; for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(128 + rnd(-22, 22) + (i - 6) * 4, 128 + (i - 6) * 10, 4, 0, 7); x.fill(); } return mkTex(c, true, false); })()
  };
  const insig = (k) => cachedMat("ins_" + k, () => decalMat(insigniaTex[k]));
  const flagTex = {
    tomato: (() => { const [c, x] = cv(192, 128); x.fillStyle = "#7f1d1d"; x.fillRect(0, 0, 192, 128); x.fillStyle = "#facc15"; x.fillRect(0, 100, 192, 28); x.fillStyle = "#facc15"; x.beginPath(); x.arc(70, 54, 36, 0, 7); x.fill(); x.fillStyle = "#c81e1e"; x.beginPath(); x.arc(70, 54, 30, 0, 7); x.fill(); x.fillStyle = "#2f7d32"; x.fillRect(66, 16, 8, 14); x.beginPath(); x.moveTo(70, 26); x.lineTo(52, 30); x.lineTo(70, 34); x.lineTo(88, 30); x.fill(); return mkTex(c, true, false); })(),
    pickle: (() => { const [c, x] = cv(192, 128); x.fillStyle = "#14532d"; x.fillRect(0, 0, 192, 128); x.fillStyle = "#facc15"; x.fillRect(0, 0, 192, 12); x.fillRect(0, 116, 192, 12); x.fillStyle = "#86efac"; x.beginPath(); x.ellipse(96, 64, 18, 44, 0.6, 0, 7); x.fill(); return mkTex(c, true, false); })()
  };
  function flag(parent, side, x, y, z, s = 1) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    const m = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ map: flagTex[side], side: THREE.DoubleSide, roughness: 0.8 }));
    m.scale.set(1.5 * s, 1.0 * s, 1); m.position.set(0, 0, -0.75 * s); m.rotation.y = HP; g.add(m); return g;
  }
  function railStrip(parent, pts, y, h = 1.1) { // pts: [[x,z],...] polyline at deck height y
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0);
      const m = new THREE.Mesh(plane, M.rail); m.scale.set(L, h, 1); m.position.set((x0 + x1) / 2, y + h / 2, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      const t = M.rail.map; void t; parent.add(m);
    }
  }
  // navigation light (tiny emissive sphere); blink: 0 steady, >0 strobe period
  const navGeo = new THREE.SphereGeometry(1, 8, 6);
  function navLight(parent, mat, x, y, z, r = 0.25, blink = 0) { const m = new THREE.Mesh(navGeo, mat); m.position.set(x, y, z); m.scale.setScalar(r); parent.add(m); if (blink) FX.blinkers.push({ m, p: blink, o: Math.random() * blink }); return m; }

  // ------------------------------------------------------------------ shared FX ticker (wakes, spray, rotor blur, damage, blinkers)
  const FX = { list: [], blinkers: [], t: 0 };
  const _v = new THREE.Vector3();
  function attached(o) { let p = o; while (p) { if (p.isScene) return true; p = p.parent; } return false; }
  function register(root, o) { o.root = root; o.px = null; o.speed = 0; o.dmg = 0; o.detT = 0; FX.list.push(o); root.userData.setDamage = (k) => { o.dmg = clamp(k, 0, 1); }; return o; }
  function wakeFX(root, L, B, opts = {}) {
    const g = new THREE.Group(); root.add(g);
    const wake = new THREE.Mesh(plane, M.wake.clone()); wake.rotation.x = -HP; wake.scale.set(B * 3.2, L * 1.7, 1); wake.position.set(0, 0, -L * 0.5 - L * 0.62); g.add(wake);
    const hullFoam = new THREE.Mesh(plane, M.wake.clone()); hullFoam.rotation.x = -HP; hullFoam.rotation.z = PI; hullFoam.scale.set(B * 1.5, L * 1.08, 1); hullFoam.position.set(0, 0, 0.04 * L); g.add(hullFoam);
    const sprays = [];
    for (const s of [-1, 1]) { const sp = new THREE.Mesh(plane, M.spray.clone()); sp.scale.set(L * 0.16, (opts.sprayH || 3.5), 1); sp.position.set(s * B * 0.18, (opts.sprayH || 3.5) * 0.4, L * 0.47); sp.rotation.y = s * 0.35 + HP * 0; g.add(sp); sprays.push(sp); }
    return { g, wake, hullFoam, sprays, L };
  }
  function tick(dt) {
    FX.t += dt;
    const night = C.TOD && C.TOD.lamp != null ? C.TOD.lamp : 0;
    for (const b of FX.blinkers) { const on = ((FX.t + b.o) % b.p) < 0.12; b.m.visible = on; }
    for (let i = FX.list.length - 1; i >= 0; i--) {
      const o = FX.list[i];
      if (!attached(o.root)) { o.detT += dt; o.px = null; if (o.detT > 60) FX.list.splice(i, 1); continue; }
      o.detT = 0;
      o.root.getWorldPosition(_v);
      if (o.px) { const sp = Math.hypot(_v.x - o.px.x, _v.z - o.px.z) / Math.max(1e-3, dt); o.speed = lerp(o.speed, Math.min(sp, 400), Math.min(1, dt * 3)); }
      o.px = o.px || new THREE.Vector3(); o.px.copy(_v);
      if (o.wake) {
        const w = o.wake, k = clamp(o.speed / 14, 0, 1);
        w.g.position.y = -o.root.position.y + 0.32; // stay on the sea surface while the hull bobs
        w.g.visible = _v.y > -6;
        w.wake.material.opacity = 0.12 + k * 0.8; w.wake.material.map.offset.y = -(FX.t * (0.05 + k * 0.25)) % 1;
        w.hullFoam.material.opacity = 0.25 + k * 0.5;
        for (const sp of w.sprays) { sp.visible = k > 0.15; sp.material.opacity = k * (0.55 + Math.sin(FX.t * 9 + sp.position.x) * 0.25); sp.scale.y = (o.sprayH || 3.5) * (0.6 + k * 0.6 + Math.sin(FX.t * 6) * 0.1); }
      }
      if (o.blur) for (const b of o.blur) { const k = b.ref ? clamp(Math.abs(b.ref.rotation.y - (b.last || 0)) / Math.max(dt, 1e-3) / 12, 0, 1) : 1; b.last = b.ref ? b.ref.rotation.y : 0; b.m.material.opacity = 0.25 + k * 0.6; for (const bl of b.blades || []) bl.visible = k < 0.85; }
      if (o.heat) for (const h of o.heat) h.material.opacity = 0.35 + Math.sin(FX.t * 40 + h.id) * 0.1 + clamp(o.speed / 120, 0, 1) * 0.2;
      if (o.dmg > 0.35 && o.smokeAt) {
        const rate = (o.dmg - 0.3) * (o.kind === "ship" ? 26 : 18);
        if (Math.random() < dt * rate) {
          const p = o.smokeAt[(Math.random() * o.smokeAt.length) | 0]; _v.set(p[0], p[1], p[2]); o.root.localToWorld(_v);
          if (C.emitSmoke) C.emitSmoke(_v.x, _v.y, _v.z, o.kind === "ship" ? 1.3 : 0.6, o.kind === "ship" ? 4.5 : 2.0, o.kind === "ship" ? 1.0 : 0.5, 0.32);
          if (o.dmg > 0.6 && C.dynGlow) C.dynGlow.add(_v.x, _v.y, _v.z, 1.0, 0.55, 0.2, o.kind === "ship" ? 9 : 4, 0.9);
        }
        if (o.fires) for (const f of o.fires) { f.visible = o.dmg > 0.55; f.scale.y = f.userData.s * (0.8 + Math.sin(FX.t * 13 + f.userData.s * 7) * 0.25); }
      } else if (o.fires) for (const f of o.fires) f.visible = false;
      if (o.lights && night > 0.2 && C.dynGlow && Math.random() < 0.5) for (const L of o.lights) { L.getWorldPosition(_v); C.dynGlow.add(_v.x, _v.y, _v.z, L.material.color.r, L.material.color.g, L.material.color.b, 3, 0.6); }
    }
    CROWD.update();
  }
  const fireGeo = new THREE.ConeGeometry(1, 1, 8, 1, true);
  function fires(root, pts) { return pts.map(([x, y, z, s]) => { const f = new THREE.Mesh(fireGeo, M.fire); f.position.set(x, y + s * 0.5, z); f.scale.set(s * 0.6, s, s * 0.6); f.userData.s = s; f.visible = false; root.add(f); return f; }); }

  // ------------------------------------------------------------------ extra builder helpers
  const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
  function oriM(x, y, z, dx, dy, dz, sx, sy, sz) { _d.set(dx, dy, dz).normalize(); _q.setFromUnitVectors(_up, _d); return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(sx, sy, sz)); }
  function rod(B, x0, y0, z0, x1, y1, z1, r, c, seg = 8) { const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0); return B.geo(seg <= 8 ? GEO.cyl8 : GEO.cyl, oriM((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, r, L, r), c); }
  function disc(B, x, y, z, nx, ny, nz, r, t, c, seg8 = true) { return B.geo(seg8 ? GEO.oct : GEO.cyl, oriM(x, y, z, nx, ny, nz, r, t, r), c); }
  function edgeBox(B, x0, z0, x1, z1, y, h, t, c, lean = 0) { const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(-(z1 - z0), x1 - x0); return B.geo(GEO.box, MX((x0 + x1) / 2, y, (z0 + z1) / 2, 0, a, lean, L, h, t), c); }
  // one merged mesh of railing quads following 3D polylines
  function railMesh(parent, lines, h = 1.05) {
    const pos = [], uv = [], nor = [];
    for (const pts of lines) {
      let u = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0, z0] = pts[i], [x1, y1, z1] = pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0, y1 - y0), u1 = u + L / 7;
        pos.push(x0, y0, z0, x1, y1, z1, x1, y1 + h, z1, x0, y0, z0, x1, y1 + h, z1, x0, y0 + h, z0);
        uv.push(u, 0, u1, 0, u1, 1, u, 0, u1, 1, u, 1);
        const nx = -(z1 - z0) / L, nz = (x1 - x0) / L; for (let k = 0; k < 6; k++) nor.push(nx, 0, nz);
        u = u1;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.Mesh(g, M.rail); parent.add(m); return m;
  }
  // VLS hatch-grid decal & helo-deck markings
  const vlsMat = cachedMat("vls", () => { const [c, x] = cv(256, 256); x.fillStyle = "#4b5159"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 7 ? "#5b626b" : "#454b52"; x.fillRect(4 + i * 31.5, 4 + j * 31.5, 28, 28); x.strokeStyle = "#2a2e33"; x.lineWidth = 2; x.strokeRect(4 + i * 31.5, 4 + j * 31.5, 28, 28); } noise(x, 256, 256, 3000, 0.06); return new THREE.MeshStandardMaterial({ map: mkTex(c, true, false), roughness: 0.7, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -4 }); });
  const heloDeckMat = (num) => cachedMat("helo" + num, () => { const [c, x] = cv(256, 512); x.clearRect(0, 0, 256, 512); x.strokeStyle = "#f4f4f0"; x.lineWidth = 6; x.beginPath(); x.arc(128, 300, 92, 0, 7); x.stroke(); x.lineWidth = 5; x.beginPath(); x.moveTo(128, 30); x.lineTo(128, 500); x.stroke(); x.beginPath(); x.moveTo(40, 300); x.lineTo(216, 300); x.stroke(); x.strokeStyle = "#facc15"; x.lineWidth = 4; x.strokeRect(10, 10, 236, 492); x.fillStyle = "#f4f4f0"; x.font = "900 70px 'Barlow Condensed', Impact"; x.textAlign = "center"; x.fillText(num, 128, 470); return decalMat(mkTex(c, true, false), 0.85); });
  const hullNumMat = (txt, col = "#f4f5f6", shadow = "#141820") => cachedMat("hn" + txt + col, () => decalMat(textTex(txt, { w: 512, h: 256, col, shadow, wear: 900, family: "'Barlow Condensed', 'Arial Narrow', Impact, sans-serif", weight: 800 })));
  const nameMat = (txt, col = "#e5e7eb") => cachedMat("nm" + txt + col, () => decalMat(textTex(txt, { w: 1024, h: 128, col, font: 96, wear: 500 })));

  // ------------------------------------------------------------------ parametric ship hull
  // stations stern(t=0) -> bow(t=1); +Z forward. Returns geometry with vertex colours & hard deck edge.
  function shipHull(o) {
    const L = o.L, Bw = o.B / 2, T = o.T, D = o.D, N = o.N || 44;
    const bs = o.bowStart ?? 0.5, tr = o.transom ?? 0.84, s1 = o.stripeTop ?? 1.25, s0 = o.bootTop ?? 0.45;
    const wl = (t) => t < 0.1 ? lerp(tr, 1, Math.pow(t / 0.1, 0.6)) : t < bs ? 1 : Math.max(0, 1 - Math.pow((t - bs) / (1 - bs), o.entry ?? 1.6));
    const dk = (t) => { const b2 = Math.min(0.92, bs + (o.deckLag ?? 0.1)); return t < 0.08 ? lerp(tr * 1.02, 1.03, t / 0.08) : t < b2 ? 1.03 : Math.max(0, 1.03 * (1 - Math.pow((t - b2) / (1 - b2), o.deckEntry ?? 2.2))); };
    const dY = (t) => D + (o.sheer ?? 3) * Math.pow(Math.max(0, (t - 0.55) / 0.45), 2);
    const kl = (t) => -T * (t < 0.14 ? 0.5 + 0.5 * t / 0.14 : t > 0.84 ? Math.max(0.3, 1 - 0.7 * (t - 0.84) / 0.16) : 1);
    const zAt = (t, y) => -L / 2 + t * L + (t > 0.86 ? ((t - 0.86) / 0.14) * (o.rake ?? 0.4) * (y - kl(t)) : 0) - (t < 0.03 ? (0.03 - t) / 0.03 * (o.sternRake ?? 0) * Math.max(0, y) : 0);
    const half = (t) => {
      const hd = dk(t) * Bw * (o.deckW ?? 1), hw = wl(t) * Bw, y = dY(t), k = kl(t);
      const kY = y * (o.knuckleY ?? 0.55), kn = o.knuckle ? Math.max(hd, hw) : (hd * 0.6 + hw * 0.4);
      const sx = (yy) => yy >= kY ? lerp(kn, hd, (yy - kY) / Math.max(0.01, y - kY)) : lerp(hw, kn, yy / kY);
      return { y, k, hd, hw, kY, kn, sx };
    };
    const pos = [], col = [], idx = [];
    const cD = new THREE.Color(o.deck), cH = new THREE.Color(o.hull), cS = new THREE.Color(o.stripe ?? 0x15181c), cB = new THREE.Color(o.boot);
    let n = 0;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), h = half(t);
      const H = [[0, h.y, cD], [h.hd, h.y, cD], [h.hd, h.y, cH], [h.kn, h.kY, cH], [h.sx(s1), s1, cH], [h.sx(s1), s1, cS], [h.sx(s0), s0, cS], [h.sx(s0), s0, cB], [h.hw * 0.97, h.k * 0.4, cB], [h.hw * 0.8, h.k * 0.85, cB], [h.hw * 0.35, h.k, cB]];
      const ring = H.concat([[0, h.k, cB]], H.slice(1).reverse().map(([x, y, c]) => [-x, y, c]));
      n = ring.length;
      for (const [x, y, c] of ring) { pos.push(x, y, zAt(t, y)); col.push(c.r, c.g, c.b); }
    }
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n, a = i * n + j, b = i * n + k, c = (i + 1) * n + k, d = (i + 1) * n + j; idx.push(a, c, b, a, d, c); }
    // transom cap
    const base = pos.length / 3; let cy = 0; for (let j = 0; j < n; j++) cy += pos[j * 3 + 1] / n;
    for (let j = 0; j < n; j++) { pos.push(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]); const c = pos[j * 3 + 1] < s0 ? cB : cH; col.push(c.r, c.g, c.b); }
    pos.push(0, cy, pos[2]); col.push(cH.r, cH.g, cH.b);
    for (let j = 0; j < n; j++) idx.push(base + n, base + j, base + (j + 1) % n);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    // verify outward winding with a deck-centre normal (must point up)
    const mid = Math.floor(N / 2) * n; if (g.attributes.normal.getY(mid) < 0) { const I = g.index.array; for (let q = 0; q < I.length; q += 3) { const tmp = I[q + 1]; I[q + 1] = I[q + 2]; I[q + 2] = tmp; } g.computeVertexNormals(); }
    const tOf = (z) => clamp((z + L / 2) / L, 0, 1);
    return { geo: g, deckY: (z) => dY(tOf(z)), sideX: (z, y) => half(tOf(z)).sx(y), halfDeck: (z) => half(tOf(z)).hd, L, B: o.B };
  }
  function deckRails(parent, H, z0, z1, step = 6, inset = 0.25) {
    const L = [], R = [];
    for (let z = z0; z <= z1 + 0.01; z += step) { const y = H.deckY(z), x = H.halfDeck(z) - inset; if (x < 0.5) break; L.push([-x, y, z]); R.push([x, y, z]); }
    return railMesh(parent, [L, R.reverse()]);
  }

  // ------------------------------------------------------------------ shared ship fittings
  const HAZE = 0x7c8794, HAZE_LT = 0x8a95a2, HAZE_DK = 0x606a76, DECKG = 0x50565e, BOOTR = 0x7d2a22, SOOT = 0x22252a, WHITE = 0xe6e8ea;
  function ciws(B, x, y, z, ry = 0, col = WHITE) { // closed-in gatling mount with radome
    B.cyl(x, y + 0.6, z, 1.1, 1.2, HAZE_DK); B.cyl(x, y + 1.9, z, 0.95, 1.5, col); B.sph(x, y + 3.15, z, 0.95, 1.05, 0.95, col);
    B.box(x + Math.sin(ry) * 0.9, y + 1.6, z + Math.cos(ry) * 0.9, 0.9, 0.8, 0.7, 0x3b4048, 0, ry);
    B.geo(GEO.cyl8, MX(x + Math.sin(ry) * 1.9, y + 1.6, z + Math.cos(ry) * 1.9, HP, ry, 0, 0.22, 1.6, 0.22), 0x1f2328);
  }
  function navalGun(B, x, y, z, s = 1, faceted = true, ry = 0, twin = false, col = HAZE_LT) {
    const r = (px, pz) => [x + (px * Math.cos(ry) + pz * Math.sin(ry)) * s, z + (-px * Math.sin(ry) + pz * Math.cos(ry)) * s];
    B.cyl(x, y + 0.25 * s, z, 2.2 * s, 0.5 * s, HAZE_DK);
    if (faceted) B.prism([r(-1.7, -2.2), r(1.7, -2.2), r(1.7, 1.0), r(1.0, 2.6), r(-1.0, 2.6), r(-1.7, 1.0)], y + 0.5 * s, 2.1 * s, col, 0.78, 0.8, 0);
    else { B.prism([r(-2.0, -2.4), r(2.0, -2.4), r(2.0, 1.4), r(1.3, 2.8), r(-1.3, 2.8), r(-2.0, 1.4)], y + 0.5 * s, 2.4 * s, col, 0.88, 0.86); B.box(x, y + 3.05 * s, z - 0.6 * s, 2.4 * s, 0.25 * s, 2.4 * s, col); }
    for (const ox of twin ? [-0.65, 0.65] : [0]) {
      const [bx, bz] = r(ox, 2.6);
      B.geo(GEO.cyl, MX(bx + Math.sin(ry) * 3.4 * s, y + 1.45 * s, bz + Math.cos(ry) * 3.4 * s, HP - 0.04, ry, 0, 0.2 * s, 6.8 * s, 0.2 * s), 0x3c424a);
      B.geo(GEO.cyl, MX(bx + Math.sin(ry) * 1.0 * s, y + 1.45 * s, bz + Math.cos(ry) * 1.0 * s, HP - 0.04, ry, 0, 0.34 * s, 1.4 * s, 0.34 * s), col);
    }
  }
  function funnel(B, x, z, y0, w, d, h, col, sx = 0.82, sz = 0.86, rake = 0) {
    const c = Math.min(w, d) * 0.22, P2 = [[x - w / 2, z - d / 2 + c], [x - w / 2 + c, z - d / 2], [x + w / 2 - c, z - d / 2], [x + w / 2, z - d / 2 + c], [x + w / 2, z + d / 2 - c], [x + w / 2 - c, z + d / 2], [x - w / 2 + c, z + d / 2], [x - w / 2, z + d / 2 - c]];
    B.prism(P2, y0, h * 0.78, col, (1 + sx) / 2 + 0.05, (1 + sz) / 2 + 0.03, -rake * 0.6);
    B.prism(P2.map(([px, pz]) => [x + (px - x) * ((1 + sx) / 2 + 0.05), z + (pz - z) * ((1 + sz) / 2 + 0.03) - rake * 0.6]), y0 + h * 0.78, h * 0.22, SOOT, 0.9, 0.9, -rake * 0.2);
    B.hi(() => { for (const ox of [-w * 0.18, w * 0.18]) B.cyl(x + ox, y0 + h + 0.4, z - rake * 0.8, Math.min(w, d) * 0.13, 1.4, 0x141619); B.box(x, y0 + h + 0.05, z - rake * 0.8, w * sx * 0.8, 0.15, d * sz * 0.8, 0x101214); });
  }
  function quadLauncher(B, x, y, z, ry, n = 4, len = 4.2, col = HAZE_DK, el = 0.3, r = 0.35) {
    B.box(x, y + 0.5, z, 2.6, 1.0, 2.4, HAZE_DK, 0, ry);
    for (let i = 0; i < n; i++) {
      const ox = (i % 2 ? 0.55 : -0.55), oy = 1.2 + Math.floor(i / 2) * 0.78;
      B.geo(GEO.cyl8, MX(x + Math.cos(ry) * ox + Math.sin(ry) * 0.3, y + oy, z - Math.sin(ry) * ox + Math.cos(ry) * 0.3, HP - el, ry, 0, r, len, r), col);
    }
  }
  function rhib(B, x, y, z, col = 0xf97316) { B.loft([ell(z - 3, 0.9, 0.5, y, 10), ell(z, 1.1, 0.6, y, 10), ell(z + 2.6, 0.7, 0.5, y + 0.1, 10), ell(z + 3.3, 0.1, 0.2, y + 0.3, 10)], col); }
  const shipRadar = (parent, x, y, z, w = 4.2, col = 0x3f454d) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); const B = Builder().use("steel"); B.box(0, 0, 0, w, w * 0.22, 0.28, col); B.box(0, -0.4, 0.3, 0.5, 0.5, 0.8, col); B.cyl(0, -0.7, 0, 0.25, 0.8, col); B.build(g); return g; };

  // ================================================================== ALLIED DESTROYER (US-style BRINEGIS DDG look) — "DNS Dill Burke"
  function allyDestroyer(hullNum = "42", frigate = false, name = "DILL BURKE") {
    const root = new THREE.Group();
    const S = frigate ? 0.8 : 1;
    const H = shipHull({ L: 150 * S, B: 19.5 * S, T: 6 * S, D: 7.4 * S, sheer: 3.6 * S, knuckle: true, knuckleY: 0.6, hull: HAZE, boot: BOOTR, deck: DECKG, entry: 1.55, deckEntry: 2.3, bowStart: 0.47, transom: 0.86, rake: 0.42, stripeTop: 1.1 * S, bootTop: 0.35 });
    const B = Builder().use("hull"); B.geo(H.geo, null, null);
    const d = (z) => H.deckY(z * S);
    const sc = (a) => a.map(([x, z]) => [x * S, z * S]);
    const y0 = d(0);
    // 01 deckhouse running from the hangar to the bridge (stealth-angled sides)
    B.prism(sc([[-7.4, -56], [7.4, -56], [7.4, 22], [5.6, 28.5], [-5.6, 28.5], [-7.4, 22]]), y0, 3.2 * S, HAZE_LT, 0.96, 0.995);
    // forward "radar house" with strongly raked faces carrying the four octagonal arrays
    const yA = y0 + 3.2 * S;
    B.prism(sc([[-6.7, 3], [6.7, 3], [6.7, 21], [4.7, 26.5], [-4.7, 26.5], [-6.7, 21]]), yA, 6.6 * S, HAZE_LT, 0.76, 0.9, -0.3 * S);
    const yB = yA + 6.6 * S;
    B.prism(sc([[-4.9, 8], [4.9, 8], [4.9, 19], [3.5, 22.5], [-3.5, 22.5], [-4.9, 19]]), yB, 2.8 * S, HAZE_LT, 0.92, 0.94, 0);
    // bridge glazing, wings
    B.use("glass");
    edgeBox(B, -3.5 * S, 22.5 * S, 3.5 * S, 22.5 * S, yB + 1.7 * S, 0.95 * S, 0.12, 0x0d1a26, 0);
    for (const s of [-1, 1]) { edgeBox(B, s * 4.9 * S, 19 * S, s * 3.5 * S, 22.5 * S, yB + 1.7 * S, 0.95 * S, 0.12, 0x0d1a26); edgeBox(B, s * 4.95 * S, 10 * S, s * 4.95 * S, 18.8 * S, yB + 1.75 * S, 0.8 * S, 0.12, 0x0d1a26); }
    B.use("hull");
    for (const s of [-1, 1]) B.box(s * 6.4 * S, yB + 0.3 * S, 17.5 * S, 3.2 * S, 0.35, 3.2 * S, HAZE_LT);
    // four octagonal phased-array faces (2 forward-oblique, 2 aft-oblique) on the raked radar house
    for (const s of [-1, 1]) {
      disc(B, s * 5.25 * S, yA + 3.4 * S, 22.6 * S, s * 0.68, 0.32, 0.66, 2.05 * S, 0.3, 0x6c7581);
      disc(B, s * 5.55 * S, yA + 3.4 * S, 5.4 * S, s * 0.66, 0.32, -0.68, 2.05 * S, 0.3, 0x6c7581);
    }
    // aft deckhouse / hangar block, helo deck
    B.prism(sc([[-6.6, -36], [6.6, -36], [6.6, -14], [-6.6, -14]]), yA, 3.4 * S, HAZE_LT, 0.86, 0.92);
    B.prism(sc([[-7.4, -60], [7.4, -60], [7.4, -48], [-7.4, -48]]), y0, 6.2 * S, HAZE_LT, 0.95, 0.97);
    B.use("deck"); B.box(0, d(-67) + 0.08, -67 * S, 12.5 * S, 0.12, 14 * S, 0x3c4248, 0, 0, 0, 0);
    B.use("hull");
    // funnels: two raked stacks
    funnel(B, 0, -4 * S, yA, 5.6 * S, 7.2 * S, 7.0 * S, HAZE_LT, 0.8, 0.82, 1.2 * S);
    if (!frigate) funnel(B, 0, -25 * S, yA + 3.4 * S, 5.4 * S, 6.6 * S, 5.4 * S, HAZE_LT, 0.8, 0.82, 1.0 * S);
    // raked tripod mast
    B.use("steel");
    const mb = yB + 2.8 * S;
    rod(B, 0, mb, 12.5 * S, 0, mb + 15 * S, 9 * S, 0.42 * S, HAZE_LT);
    for (const s of [-1, 1]) rod(B, s * 2.6 * S, mb, 9.5 * S, 0, mb + 12 * S, 9.4 * S, 0.3 * S, HAZE_LT);
    B.box(0, mb + 9 * S, 9.8 * S, 3.4 * S, 0.3, 2.6 * S, HAZE_LT);
    B.box(0, mb + 11.5 * S, 9.4 * S, 10 * S, 0.22, 0.22, HAZE_LT);
    B.hi(() => { B.cyl(0, mb + 16.5 * S, 8.8 * S, 0.55 * S, 1.4 * S, 0xd1d5db); for (const s of [-1, 1]) { B.cyl(s * 4.5 * S, mb + 13 * S, 9.4 * S, 0.05, 3 * S, 0x222222); B.sph(s * 2.2 * S, mb + 9.6 * S, 10.9 * S, 0.45, 0.45, 0.45, 0xd1d5db); } });
    B.use("hull");
    // guns, missile cells, close-in weapons
    navalGun(B, 0, d(44), 44 * S, S, true, 0, false, HAZE_LT);
    B.use("steel");
    B.box(0, d(34) + 0.12, 34 * S, 6.4 * S, 0.3, 7.2 * S, 0x4b5159, 0, 0, 0, 0.05);
    if (!frigate) B.box(0, yA - 3.2 * S + 0.12 + 0, -42 * S, 6.4 * S, 0.3, 9.6 * S, 0x4b5159, 0, 0, 0, 0.05);
    B.use("paint");
    ciws(B, 0, yA, 27 * S); ciws(B, 0, yA + 3.4 * S, -33 * S, PI);
    B.hi(() => {
      for (const s of [-1, 1]) quadLauncher(B, s * 3.2 * S, yA + 3.4 * S, -17 * S, s * HP * 0.95, 4, 4.4 * S, 0x7d8692, 0.18, 0.36 * S);
      for (const s of [-1, 1]) { B.use("paint"); B.loft([ell(-12 * S, 1.0 * S, 0.55 * S, yA + 0.8 * S, 10, s * 7.9 * S), ell(-9 * S, 1.2 * S, 0.65 * S, yA + 0.8 * S, 10, s * 7.9 * S), ell(-6.6 * S, 0.7 * S, 0.5 * S, yA + 0.95 * S, 10, s * 7.9 * S), ell(-6 * S, 0.1, 0.2, yA + 1.2 * S, 10, s * 7.9 * S)], 0xf97316); B.use("steel"); rod(B, s * 7.4 * S, yA, -11 * S, s * 8.4 * S, yA + 2.2 * S, -11 * S, 0.1, 0x9aa1aa); rod(B, s * 7.4 * S, yA, -7 * S, s * 8.4 * S, yA + 2.2 * S, -7 * S, 0.1, 0x9aa1aa); }
      B.use("steel"); for (const s of [-1, 1]) { B.box(s * 5.6 * S, d(58) + 0.35, 58 * S, 0.9, 0.7, 1.8, 0x1c1f23); B.box(s * 3.2 * S, yA + 3.6 * S, -28 * S, 1.6, 1.6, 1.6, 0x9aa1aa); B.cyl(s * 3.2 * S, yA + 4.5 * S, -28 * S, 0.8, 0.3, 0x30353b); }
      for (let i = 0; i < 2; i++) B.box(0, d(34) + 0.3, (31.5 + i * 5) * S, 6.2 * S, 0.08, 0.15, 0x2a2e33);
    });
    // bridge-top fire-control director & small domes
    B.use("hull"); B.box(0, yB + 3.3 * S, 15 * S, 2.4 * S, 1.0 * S, 2.4 * S, HAZE_LT); B.sph(0, yB + 4.2 * S, 15 * S, 1.0 * S, 1.0 * S, 1.0 * S, 0xd1d5db);
    const { hi } = B.build(root, 900);
    // decals: VLS hatches, helo deck, hull numbers, name, insignia
    decal(hi, vlsMat, 0, d(34) + 0.3, 34 * S, 6.0 * S, 6.8 * S, -HP);
    if (!frigate) decal(hi, vlsMat, 0, yA - 3.2 * S + 0.3, -42 * S, 6.0 * S, 9.2 * S, -HP);
    decal(hi, heloDeckMat(hullNum), 0, d(-67) + 0.2, -67 * S, 12 * S, 15 * S, -HP, 0, PI);
    for (const s of [-1, 1]) {
      const z = 52 * S, y = d(52) * 0.55, x = H.sideX(z, y) + 0.12;
      decal(root, hullNumMat(hullNum), s * x, y, z, 7 * S, 3.6 * S, 0, s * HP, s * 0.06);
    }
    decal(root, nameMat(name), 0, 3.2 * S, -75 * S - 0.1, 14 * S, 1.6 * S, 0, PI, 0);
    deckRails(hi, H, -72 * S, 64 * S, 6 * S);
    const flagG = flag(root, "pickle", 0, mb + 10.4 * S, 7.2 * S, 1.6 * S);
    const radar = shipRadar(root, 0, mb + 14.2 * S, 9.2 * S, 4.4 * S);
    const lights = [navLight(root, M.navR, -6.6 * S, yB + 0.8 * S, 17.5 * S, 0.3), navLight(root, M.navG, 6.6 * S, yB + 0.8 * S, 17.5 * S, 0.3), navLight(root, M.navW, 0, mb + 15.8 * S, 9 * S, 0.3), navLight(root, M.navW, 0, d(-74) + 1.5, -74.5 * S, 0.25)];
    register(root, { kind: "ship", wake: wakeFX(root, 150 * S, 19.5 * S), smokeAt: [[0, yA + 8, -4 * S], [3, y0 + 3, 30 * S], [-3, y0 + 2, -40 * S]], fires: fires(root, [[0, yA, 12 * S, 6], [2, y0, -40 * S, 5]]), lights });
    root.userData.radar = radar; root.userData.flag = flagG;
    return root;
  }

  // ================================================================== TOMATO DESTROYER (heavy-gun Tomatograd-era-era DDG look) — "TNS Saucepan" class
  const TGREY = 0x8794a1, TGREY_LT = 0x96a2ae, TDECK = 0x5b3d36, TBOOT = 0x7a2620;
  function tomatoDestroyer(hullNum = "610") {
    const root = new THREE.Group();
    const H = shipHull({ L: 150, B: 17.4, T: 5.8, D: 8.0, sheer: 5.4, knuckle: false, hull: TGREY, boot: TBOOT, deck: TDECK, entry: 1.45, deckEntry: 1.8, bowStart: 0.45, deckLag: 0.2, transom: 0.8, rake: 0.75, stripeTop: 1.0 });
    const B = Builder().use("hull"); B.geo(H.geo, null, null);
    const d = (z) => H.deckY(z), y0 = d(0);
    B.prism([[-7.0, -44], [7.0, -44], [7.0, 22], [5.4, 29], [-5.4, 29], [-7.0, 22]], y0, 3.4, TGREY_LT, 0.97, 0.99);
    const yA = y0 + 3.4;
    B.prism([[-5.8, 6], [5.8, 6], [5.8, 22], [4.4, 26], [-4.4, 26], [-5.8, 22]], yA, 3.4, TGREY_LT, 0.9, 0.95);
    const yB = yA + 3.4;
    B.prism([[-5.0, 10], [5.0, 10], [5.0, 21], [3.6, 24], [-3.6, 24], [-5.0, 21]], yB, 3.0, TGREY_LT, 0.94, 0.95);
    B.use("glass"); edgeBox(B, -3.6, 24.05, 3.6, 24.05, yB + 1.9, 1.0, 0.12, 0x0d1a26); for (const s of [-1, 1]) edgeBox(B, s * 5.0, 21, s * 3.6, 24, yB + 1.9, 1.0, 0.12, 0x0d1a26);
    B.use("hull");
    for (const s of [-1, 1]) B.box(s * 6.2, yB + 0.2, 20, 2.6, 0.3, 2.6, TGREY_LT);
    // massive pyramid lattice-style foremast with the big back-to-back air-search array
    const mb = yB + 3.0;
    B.prism([[-3.2, 9], [3.2, 9], [3.2, 17], [-3.2, 17]], mb, 11, TGREY_LT, 0.38, 0.45, -0.6);
    B.box(0, mb + 11.2, 12.4, 3.8, 0.35, 3.8, TGREY_LT);
    // aft mast + fire-control domes
    B.prism([[-2.6, -24], [2.6, -24], [2.6, -18], [-2.6, -18]], yA, 9, TGREY_LT, 0.45, 0.55);
    B.sph(0, yA + 9.6, -21, 1.3, 1.3, 1.3, 0xd5d8dc);
    // single wide funnel
    funnel(B, 0, -8, yA, 7.6, 11.5, 7.2, TGREY_LT, 0.86, 0.88, 0.6);
    // telescopic hangar & helo spot
    B.prism([[-4.8, -40], [4.8, -40], [4.8, -30], [-4.8, -30]], yA, 3.0, TGREY_LT, 0.94, 0.95);
    // twin 130mm turrets fore & aft, single-arm SAM launchers
    navalGun(B, 0, d(46), 46, 1.15, false, 0, true, TGREY_LT);
    B.box(0, d(-58) + 0.9, -58, 6.4, 1.8, 7, TGREY_LT);
    navalGun(B, 0, d(-58) + 1.8, -58, 1.15, false, PI, true, TGREY_LT);
    for (const [z, f] of [[34, 1], [-48, -1]]) { B.cyl(0, d(z) + 0.8, z, 2.0, 1.6, TGREY_LT); B.box(0, d(z) + 2.2, z + f * 0.3, 1.0, 1.0, 2.2, TGREY_LT); B.hi(() => { B.use("paint"); rod(B, 0, d(z) + 2.6, z, 0, d(z) + 3.6, z + f * 3.2, 0.32, 0xcbd5e1); B.use("hull"); }); }
    // quad heavy anti-ship tubes alongside the bridge (2 x 2 each side)
    B.use("hull");
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) B.geo(GEO.cyl8, MX(s * (5.6 + j * 1.55), y0 + 1.2 + i * 1.5, 15, HP - 0.22, s * 0.08, 0, 0.72, 10.5, 0.72), TGREY);
    B.use("paint");
    B.hi(() => { for (const [x, z] of [[5.6, 3], [-5.6, 3], [5.4, -26], [-5.4, -26]]) { B.cyl(x, yA + 0.5, z, 1.0, 1.0, TGREY_LT); B.sph(x, yA + 1.2, z, 0.9, 0.8, 0.9, TGREY_LT); B.geo(GEO.cyl8, MX(x, yA + 1.2, z + 1.4, HP, 0, 0, 0.18, 1.8, 0.18), 0x1f2328); }
      for (const s of [-1, 1]) { B.box(s * 5.0, d(60) + 0.4, 60, 0.9, 0.8, 2.0, 0x1c1f23); B.cyl(s * 6.4, yA + 0.6, -14, 0.7, 2.6, 0x6b7280, HP); } });
    const { hi } = B.build(root, 900);
    decal(hi, heloDeckMat(""), 0, d(-25) + 0.2, -25, 9, 11, -HP, 0, PI);
    for (const s of [-1, 1]) { const z = 54, y = d(54) * 0.55; decal(root, hullNumMat(hullNum), s * (H.sideX(z, y) + 0.12), y, z, 8, 4, 0, s * HP, s * 0.12); decal(hi, insig("tomato"), s * (H.sideX(-50, 4) + 0.1), 4.5, -50, 3, 3, 0, s * HP, 0); }
    deckRails(hi, H, -72, 66, 6);
    const radar = new THREE.Group(); radar.position.set(0, mb + 12.4, 12.4); root.add(radar);
    { const R = Builder().use("steel"); R.box(0, 1.6, 0.45, 7.5, 2.8, 0.35, 0x3a4048); R.box(0, 1.6, -0.45, 7.5, 2.8, 0.35, 0x3a4048); R.cyl(0, 0.2, 0, 0.5, 0.6, 0x3a4048); R.build(radar); }
    const flagG = flag(root, "tomato", 0, 2 + d(-74) + 4, -74.5, 1.8);
    const lights = [navLight(root, M.navR, -6.2, yB + 0.7, 20, 0.3), navLight(root, M.navG, 6.2, yB + 0.7, 20, 0.3), navLight(root, M.navW, 0, mb + 15.5, 12.4, 0.3)];
    register(root, { kind: "ship", wake: wakeFX(root, 150, 17.4), smokeAt: [[0, yA + 8, -8], [0, y0 + 3, 34], [0, y0 + 2, -48]], fires: fires(root, [[0, yA, 14, 6], [0, y0, -40, 5]]), lights });
    root.userData.radar = radar; root.userData.flag = flagG;
    return root;
  }

  // ================================================================== TOMATO FRIGATE (modern stealth-frigate look) — "TNS Passata" class
  function tomatoFrigate(hullNum = "571") {
    const root = new THREE.Group(), FG = 0x8d97a1, FG_LT = 0x98a2ac;
    const H = shipHull({ L: 132, B: 16, T: 5, D: 7.4, sheer: 3.2, knuckle: true, knuckleY: 0.6, hull: FG, boot: TBOOT, deck: 0x5d6168, entry: 1.5, deckEntry: 2.1, bowStart: 0.47, transom: 0.86, rake: 0.5 });
    const B = Builder().use("hull"); B.geo(H.geo, null, null);
    const d = (z) => H.deckY(z), y0 = d(0);
    B.prism([[-7.0, -46], [7.0, -46], [7.0, 20], [5.0, 27], [-5.0, 27], [-7.0, 20]], y0, 5.4, FG_LT, 0.86, 0.97);
    const yA = y0 + 5.4;
    B.prism([[-5.2, 8], [5.2, 8], [5.2, 20], [3.6, 24], [-3.6, 24], [-5.2, 20]], yA, 3.2, FG_LT, 0.86, 0.92);
    B.use("glass"); edgeBox(B, -3.3, 23.6, 3.3, 23.6, yA + 2.0, 0.9, 0.12, 0x0d1a26); for (const s of [-1, 1]) edgeBox(B, s * 4.85, 19.6, s * 3.3, 23.4, yA + 2.0, 0.9, 0.12, 0x0d1a26);
    B.use("hull");
    // enclosed pyramid mast carrying the big rotating 3D radar
    B.prism([[-3.6, 0], [3.6, 0], [3.6, 10], [-3.6, 10]], yA, 12, FG_LT, 0.32, 0.4, -0.4);
    for (const s of [-1, 1]) { B.prism([[s * 2.6 - 1.5, -14], [s * 2.6 + 1.5, -14], [s * 2.6 + 1.5, -8], [s * 2.6 - 1.5, -8]], yA, 4.5, FG_LT, 0.85, 0.85); B.box(s * 2.6, yA + 4.6, -11, 2.4, 0.3, 5, SOOT); }
    navalGun(B, 0, d(44), 44, 0.9, true, 0, false, FG_LT);
    B.use("steel"); B.box(0, d(34) + 0.12, 34, 6, 0.3, 6.4, 0x4b5159, 0, 0, 0, 0.05);
    B.use("hull");
    for (const s of [-1, 1]) for (let k = 0; k < 2; k++) for (let i = 0; i < 2; i++) B.geo(GEO.box, MX(s * (1.4 + i * 1.2), yA + 0.9 + k * 0.9, -20, 0.12, s * (0.55 + k * 0.0) * (k ? -1 : 1), 0, 1.0, 0.8, 7), FG);
    B.use("paint"); for (const s of [-1, 1]) ciws(B, s * 3.6, yA, -40, PI, 0xdde1e5);
    const { hi } = B.build(root, 900);
    decal(hi, vlsMat, 0, d(34) + 0.3, 34, 5.8, 6.2, -HP);
    decal(hi, heloDeckMat(""), 0, d(-56) + 0.2, -56, 12, 16, -HP, 0, PI);
    for (const s of [-1, 1]) { const z = 47, y = d(47) * 0.55; decal(root, hullNumMat(hullNum), s * (H.sideX(z, y) + 0.12), y, z, 7, 3.6, 0, s * HP, s * 0.06); }
    deckRails(hi, H, -64, 58, 6);
    const radar = new THREE.Group(); radar.position.set(0, yA + 12.4, 4); root.add(radar);
    { const R = Builder().use("steel"); R.box(0, 1.3, 0.4, 6, 2.4, 0.3, 0x3a4048); R.box(0, 1.3, -0.4, 6, 2.4, 0.3, 0x3a4048); R.cyl(0, 0.1, 0, 0.5, 0.5, 0x3a4048); R.build(radar); }
    const flagG = flag(root, "tomato", 0, d(-66) + 5, -66, 1.6);
    const lights = [navLight(root, M.navR, -5.4, yA + 0.8, 18, 0.28), navLight(root, M.navG, 5.4, yA + 0.8, 18, 0.28), navLight(root, M.navW, 0, yA + 15.5, 4, 0.28)];
    register(root, { kind: "ship", wake: wakeFX(root, 132, 16), smokeAt: [[0, yA + 6, -11], [0, y0 + 3, 30]], fires: fires(root, [[0, yA, 6, 5]]), lights });
    root.userData.radar = radar; root.userData.flag = flagG;
    return root;
  }

  // ================================================================== TOMATO SKI-JUMP CARRIER — "Admiral Ketchupov"
  const carrierDeckTex = (() => {
    const W = 512, Hh = 2048, [c, x] = cv(W, Hh); // u: x from -40..+22 (62 m), v: z from -128..+84 (212 m)
    const X = (xx) => (xx + 40) / 62 * W, Z = (zz) => (84 - zz) / 212 * Hh;
    x.clearRect(0, 0, W, Hh);
    x.strokeStyle = "rgba(245,245,240,0.88)"; x.lineWidth = 4;
    const dash = (x0, z0, x1, z1, on = 18, off = 16, lw = 4, col = "rgba(245,245,240,0.88)") => { x.save(); x.strokeStyle = col; x.lineWidth = lw; x.setLineDash([on, off]); x.beginPath(); x.moveTo(X(x0), Z(z0)); x.lineTo(X(x1), Z(z1)); x.stroke(); x.restore(); };
    // angled landing deck: centreline + edges + threshold bars
    dash(-6, -124, -27, 36, 30, 22, 5); dash(4, -124, -17, 36, 8, 0, 3); dash(-16, -124, -37, 36, 8, 0, 3);
    for (let i = 0; i < 6; i++) { const t = i * 2.2; x.fillStyle = "rgba(245,245,240,0.75)"; x.save(); x.translate(X(-6 - t * 0.13), Z(-112 + t)); x.rotate(-0.13); x.fillRect(-50, 0, 100, 5); x.restore(); }
    x.strokeStyle = "rgba(220,40,40,0.85)"; x.lineWidth = 5; x.setLineDash([]); x.beginPath(); x.moveTo(X(-4), Z(40)); x.lineTo(X(2), Z(-124)); x.stroke(); // foul line
    // take-off lines converging on the ski-jump
    for (const [sx, sz] of [[10, -20], [12, 18], [-6, 30]]) dash(sx, sz, 0, 82, 26, 12, 4, "rgba(250,204,21,0.9)");
    // deck edge & helo spots
    x.strokeStyle = "rgba(245,245,240,0.7)"; x.lineWidth = 3; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(X(14), Z(-110 + i * 20), 16, 0, 7); x.stroke(); }
    // elevators
    x.strokeStyle = "rgba(250,204,21,0.8)"; x.lineWidth = 3; x.strokeRect(X(10), Z(-36), X(19) - X(10), Z(-50) - Z(-36)); x.strokeRect(X(10), Z(56), X(19) - X(10), Z(44) - Z(56));
    // big deck number
    x.save(); x.translate(X(-4), Z(66)); x.scale(-1, 1); x.fillStyle = "rgba(245,245,240,0.85)"; x.font = "900 150px 'Barlow Condensed', Impact"; x.textAlign = "center"; x.fillText("063", 0, 0); x.restore();
    // tyre marks / exhaust soot along the landing area
    for (let i = 0; i < 160; i++) { const t = Math.random(); x.fillStyle = `rgba(10,10,10,${rnd(0.04, 0.12)})`; x.fillRect(X(-6 - t * 21) + rnd(-30, 30), Z(-124 + t * 160), rnd(2, 6), rnd(20, 70)); }
    return mkTex(c, true, false);
  })();
  function tomatoCarrier() {
    // built in a mirrored inner group so the island sits to starboard and the angled deck to port, like the real ski-jump carriers
    const outer = new THREE.Group(), root = new THREE.Group(); root.scale.x = -1; outer.add(root);
    const CG = 0x7d8893, CG_LT = 0x8a95a0, DK = 0x3f4349;
    const H = shipHull({ L: 250, B: 33, T: 9, D: 14.5, sheer: 1.0, knuckle: false, hull: CG, boot: TBOOT, deck: DK, entry: 1.6, deckEntry: 1.9, bowStart: 0.5, transom: 0.86, rake: 0.6, stripeTop: 1.6, bootTop: 0.5 });
    const B = Builder().use("hull"); B.geo(H.geo, null, null);
    const yF = 16.4;
    // overhanging flight deck with the angled deck sponson to port
    const outline = [[-17, -126], [19, -126], [21, -60], [21, 60], [17, 92], [12, 112], [-12, 112], [-16, 92], [-26, 52], [-38, 22], [-38, -30], [-27, -100]];
    B.use("deck"); B.prism(outline.map(([x, z]) => [x, z]), yF - 1.8, 1.8, DK, 1, 1);
    B.use("hull");
    // sponson undersides + supports along port side
    B.prism([[-38, -30], [-27, -100], [-14, -100], [-14, 22], [-38, 22]], yF - 6, 4.2, CG, 0.92, 1.0);
    // ski-jump bow ramp (12°)
    const rings = []; for (let i = 0; i <= 8; i++) { const u = i / 8, z = 84 + u * 38, w = 15 - u * 4.5, yt = yF + 6.8 * u * u, yb = yF - 1.8; rings.push([[-w, yb, z], [w, yb, z], [w, yt, z], [-w, yt, z]]); }
    B.use("deck"); B.loft(rings, DK, true, true, false);
    B.use("hull");
    // starboard island: two stacked faceted blocks + bridge + four octagonal array faces + raked funnel
    B.prism([[11.5, -18], [20.5, -18], [20.5, 34], [11.5, 34]], yF, 11, CG_LT, 0.92, 0.96);
    B.prism([[12.6, -8], [19.6, -8], [19.6, 30], [12.6, 30]], yF + 11, 8, CG_LT, 0.86, 0.92);
    B.use("glass"); edgeBox(B, 12.8, 30.1, 19.4, 30.1, yF + 16.4, 1.2, 0.15, 0x0d1a26); B.use("hull");
    for (const [x, z, nx, nz] of [[16, 30.6, 0, 1], [16, -8.6, 0, -1], [12.1, 12, -1, 0], [20.2, 12, 1, 0]]) disc(B, x, yF + 14.6, z, nx, 0.12, nz, 2.6, 0.3, 0x6c7581);
    funnel(B, 16, -12, yF + 11, 6.4, 10, 9.5, CG_LT, 0.82, 0.8, 2.2);
    B.prism([[13.5, 8], [18.5, 8], [18.5, 20], [13.5, 20]], yF + 19, 7, CG_LT, 0.5, 0.5);
    // sponson close-in weapons + boats
    B.use("paint");
    for (const [x, z] of [[20, 78], [-17, 82], [21, -110], [-25, -98]]) { B.box(x, yF - 3.4, z, 6, 1.4, 6, CG); ciws(B, x, yF - 2.7, z, x > 0 ? 0.7 : -0.7, 0xd9dde2); }
    B.hi(() => { for (let i = 0; i < 4; i++) for (const s of [-1, 1]) B.loft([ell(-40 + i * 16 - 3, 1.0, 0.6, 9.5, 10, s * 17.6), ell(-40 + i * 16, 1.2, 0.7, 9.5, 10, s * 17.6), ell(-40 + i * 16 + 3, 0.2, 0.3, 9.8, 10, s * 17.6)], 0xf97316); });
    const { hi } = B.build(root, 1200);
    // deck markings (one transparent decal across the deck)
    const deckDec = new THREE.Mesh(plane, decalMat(carrierDeckTex, 0.95)); deckDec.rotation.x = -HP; deckDec.scale.set(62, 212, 1); deckDec.position.set(-9, yF + 0.06, -22); deckDec.renderOrder = 2; root.add(deckDec);
    for (const s of [-1, 1]) { const z = 106, y = 10.5; decal(outer, hullNumMat("063"), s * (H.sideX(z, y) + 0.2), y, z, 11, 5.5, 0, s * HP, s * 0.08); }
    decal(outer, nameMat("ADMIRAL KETCHUPOV"), 0, 6.5, -125.2, 34, 2.6, 0, PI, 0);
    // parked air group: fighters (instanced), deck helicopters, tractors, crew & arresting wires
    const fl = fighterLo("flanker"), spots = [[12, -64, -2.4], [12, -80, -2.4], [12, -96, -2.4], [12, -112, -2.4], [-2, 56, 0.4], [6, 44, 0.3], [14, 66, -2.6], [14, 80, -2.6], [-30, -8, 0.9], [-30, 8, 0.9]];
    { const im = new THREE.InstancedMesh(fl.geo, fl.mat, spots.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      spots.forEach(([x, z, h], i) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, yF + 1.6, z), q.setFromEuler(e.set(0, h, 0)), new THREE.Vector3(1, 1, 1)))); im.castShadow = true; hi.add(im); }
    { const D = Builder().use("paint");
      for (let w = 0; w < 4; w++) { const z = -96 + w * 11; D.cyl(-14 - w * 1.4, yF + 0.12, z, 0.07, 30, 0x9aa0a6, 0, 0.13, HP, 0.07, 6); } // cross-deck pendants on the angled deck
      for (const [x, z, h] of [[4, -118, 0.3], [14, 30, 1.2], [-20, 70, 0.4], [9, -40, 0.1]]) { D.box(x, yF + 0.55, z, 1.7, 0.8, 2.6, 0xd6b11a, 0, h); D.box(x, yF + 1.15, z - Math.cos(h) * 0.6, 1.4, 0.55, 0.9, 0x2a2e33, 0, h); } // tow tractors
      for (const [x, z] of [[2, -104], [2, -88], [-8, 62], [6, 38], [16, -30], [8, 22], [-24, 0], [-18, -60], [0, 80], [10, -10], [-10, 30], [17, 96]]) { D.box(x, yF + 0.95, z, 0.5, 0.95, 0.3, [0xdc2626, 0xf2c318, 0x22a447, 0x7c3aed, 0x2563eb, 0xe5e7eb][(Math.abs(x + z) | 0) % 6]); D.box(x, yF + 0.25, z, 0.42, 0.5, 0.25, 0x2a2b24); D.sph(x, yF + 1.55, z, 0.15, 0.17, 0.15, 0xd2a47f); } // deck crew
      // two shipborne coaxial helicopters with folded blades near the stern
      for (const z of [-118, -104]) { D.loft([ell(z + 6, 0.4, 0.6, yF + 1.6, 10, -20), ell(z + 4, 1.4, 1.4, yF + 1.8, 10, -20), ell(z - 1, 1.4, 1.5, yF + 2.0, 10, -20), ell(z - 3, 0.6, 0.8, yF + 2.4, 10, -20)], 0x6b7a5a); D.box(-20, yF + 2.6, z - 5.5, 0.5, 0.6, 5, 0x6b7a5a); D.box(-20, yF + 3.8, z + 0.5, 0.4, 0.1, 7.5, 0x2a2e33); D.box(-20, yF + 4.2, z + 0.5, 0.4, 0.1, 7.5, 0x2a2e33); }
      // Kashtan-style gun/missile mounts + anchors + radar mast lattice
      for (const [x, z] of [[18, -100], [-26, -86], [16, 70]]) { D.box(x, yF - 2.4, z, 5, 1.2, 5, CG); D.cyl(x, yF - 1.2, z, 1.4, 1.2, 0xd9dde2); D.box(x, yF - 0.3, z, 2.2, 1.2, 2.2, 0xd9dde2); for (const s of [-0.6, 0.6]) D.cyl(x + s, yF - 0.2, z + 1.6, 0.12, 2.0, 0x2a2e33, HP); }
      for (const s of [-1, 1]) D.box(s * 6.5, 9.5, 112, 1.6, 2.2, 0.8, 0x15171a);
      D.cyl(16, yF + 30, 14, 0.4, 10, 0x9aa1aa); D.box(16, yF + 33.5, 14, 0.4, 0.3, 8, 0x9aa1aa);
      D.build(root, 900); }
    const radar = new THREE.Group(); radar.position.set(16, yF + 26.4, 14); root.add(radar);
    { const R = Builder().use("steel"); R.box(0, 1.3, 0.4, 6.5, 2.6, 0.3, 0x3a4048); R.box(0, 1.3, -0.4, 6.5, 2.6, 0.3, 0x3a4048); R.cyl(0, 0.1, 0, 0.5, 0.5, 0x3a4048); R.build(radar); }
    const flagG = flag(root, "tomato", 16, yF + 33, 14, 2.4);
    const lights = [navLight(root, M.navR, -38, yF + 0.6, 22, 0.4), navLight(root, M.navG, 21, yF + 0.6, 60, 0.4), navLight(root, M.navW, 16, yF + 32, 14, 0.4, 1.4)];
    register(outer, { kind: "ship", wake: wakeFX(root, 250, 33, { sprayH: 6 }), smokeAt: [[-16, yF + 20, -12], [10, yF + 1, -40], [0, yF + 1, 60]], fires: fires(root, [[-10, yF, -40, 9], [4, yF, 60, 8]]), lights });
    outer.userData.radar = radar; outer.userData.flag = flagG; outer.userData.funnel = new THREE.Vector3(-16, yF + 22, -14);
    return outer;
  }

  // ================================================================== TOMATO HEAVY MISSILE SUB (twin-pressure-hull giant look) — "Red Octomato"
  function tomatoSub(hullNum = "TMK-28") {
    const root = new THREE.Group(), BK = 0x2a2f35, BK2 = 0x23282d;
    const B = Builder().use("tile");
    const rings = []; const N = 26;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), z = -78 + t * 152;
      const f = t > 0.86 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2))) : t < 0.32 ? Math.pow(t / 0.32, 0.75) : 1;
      rings.push(ell(z, Math.max(0.3, 11.5 * f), Math.max(0.3, 6.8 * f), -2.6, 20, 0, 0.85));
    }
    B.loft(rings, BK, true, true, true);
    // missile deck hump ahead of the sail + hatch rows
    B.loft([ell(-2, 0.5, 0.5, 4.0, 12, 0, 0.5), ell(2, 5.0, 1.2, 4.0, 12, 0, 0.5), ell(48, 5.0, 1.2, 4.0, 12, 0, 0.5), ell(54, 0.6, 0.5, 4.0, 12, 0, 0.5)], BK2);
    // sail (rounded, swept back) with periscope masts
    B.loft([ell(-22, 0.4, 1.5, 6.5, 14, 0, 0.6), ell(-18, 3.0, 4.6, 8.8, 14, 0, 0.6), ell(-6, 3.4, 4.6, 8.8, 14, 0, 0.6), ell(-1, 2.6, 4.0, 8.2, 14, 0, 0.6), ell(1, 0.4, 1.2, 6.0, 14, 0, 0.6)], BK);
    B.hi(() => { for (const [z, h] of [[-10, 4.5], [-13, 3.6], [-15.5, 2.8], [-8, 2.2]]) B.cyl(0, 13.4 + h / 2, z, 0.28, h, 0x707a85); B.use("glass"); B.box(0, 12.2, -1.6, 2.2, 0.5, 0.2, 0x0d1a26, -0.6); B.use("tile"); });
    // stern cruciform planes with endplates, upper rudder, bow planes
    B.box(0, 4.6, -70, 0.6, 7, 7, BK); for (const s of [-1, 1]) { B.box(s * 9, -2.6, -70, 9, 0.5, 6, BK); B.box(s * 13.4, -2.6, -70, 0.5, 3.2, 6, BK); B.box(s * 12.5, 1.0, 54, 4, 0.4, 3, BK); }
    // weathering: rust/salt streak strip at the waterline
    B.use("paint"); B.box(0, 0.05, -2, 22.6, 0.12, 120, 0x3a3226, 0, 0, 0, 0);
    const { hi } = B.build(root, 1000);
    // hatch decal (20 tubes, 2 rows) & markings
    const hatch = cachedMat("subhatch", () => { const [c, x] = cv(128, 1024); x.fillStyle = "#2b3036"; x.fillRect(0, 0, 128, 1024); for (let i = 0; i < 10; i++) for (const cx of [34, 94]) { x.fillStyle = "#3b4148"; x.beginPath(); x.arc(cx, 52 + i * 100, 26, 0, 7); x.fill(); x.strokeStyle = "#16191c"; x.lineWidth = 4; x.stroke(); } noise(x, 128, 1024, 4000, 0.08); return new THREE.MeshStandardMaterial({ map: mkTex(c, true, false), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4 }); });
    decal(hi, hatch, 0, 5.22, 25, 9, 46, -HP, 0, 0);
    for (const s of [-1, 1]) decal(root, hullNumMat(hullNum, "#f3f4f6", "#7f1d1d"), s * 3.5, 9.8, -11, 6, 2.6, 0, s * HP, 0);
    decal(root, nameMat("RED OCTOMATO", "#fde047"), 0, 5.3, 54, 12, 1.6, -HP, 0, 0);
    register(root, { kind: "ship", wake: wakeFX(root, 152, 23, { sprayH: 4 }), smokeAt: [[0, 9, -10], [0, 5, 20]], fires: fires(root, [[0, 5, 20, 5]]) });
    return root;
  }

  // ================================================================== TOMATO AMPHIBIOUS DOCK SHIP (LPD look) — "TNS Ketchup Dock"
  function tomatoDockShip(hullNum = "998") {
    const root = new THREE.Group(), LG = 0x8a949e, LG_LT = 0x96a0aa;
    const H = shipHull({ L: 172, B: 26, T: 6.5, D: 11, sheer: 2.6, knuckle: true, knuckleY: 0.62, hull: LG, boot: TBOOT, deck: 0x5a5f66, entry: 1.5, deckEntry: 2.0, bowStart: 0.55, transom: 0.95, rake: 0.5 });
    const B = Builder().use("hull"); B.geo(H.geo, null, null);
    const d = (z) => H.deckY(z), y0 = d(0);
    B.prism([[-12.4, -32], [12.4, -32], [12.4, 46], [9, 52], [-9, 52], [-12.4, 46]], y0, 7, LG_LT, 0.97, 0.99);
    B.prism([[-11, 0], [11, 0], [11, 44], [8, 49], [-8, 49], [-11, 44]], y0 + 7, 6, LG_LT, 0.92, 0.96);
    B.prism([[-9.5, 26], [9.5, 26], [9.5, 42], [6.5, 46], [-6.5, 46], [-9.5, 42]], y0 + 13, 3.6, LG_LT, 0.94, 0.95);
    B.use("glass"); edgeBox(B, -6.5, 46.05, 6.5, 46.05, y0 + 15, 1.1, 0.15, 0x0d1a26); for (const s of [-1, 1]) edgeBox(B, s * 9.5, 42, s * 6.5, 46, y0 + 15, 1.1, 0.15, 0x0d1a26);
    B.use("hull");
    B.prism([[-4, 20], [4, 20], [4, 30], [-4, 30]], y0 + 16.6, 10, LG_LT, 0.35, 0.45);
    for (const s of [-1, 1]) funnel(B, s * 6, 8, y0 + 13, 3.6, 6, 5.5, LG_LT, 0.85, 0.85, 0.6);
    B.prism([[-12, -48], [12, -48], [12, -32], [-12, -32]], y0, 8.2, LG_LT, 0.97, 0.98);
    navalGun(B, 0, d(70), 70, 1.0, true, 0, false, LG_LT);
    B.use("paint"); ciws(B, 0, y0 + 13, 2, PI); ciws(B, 9, y0 + 8.2, -34, PI);
    B.use("steel"); B.box(0, 3.6, -86.1, 15, 7, 0.3, 0x1b1e22, 0, 0, 0, 0.05);
    B.hi(() => { B.use("paint"); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) B.loft([ell(-6 + i * 14 - 3.5, 1.2, 0.7, y0 + 2.5, 10, s * 13.6), ell(-6 + i * 14, 1.4, 0.8, y0 + 2.5, 10, s * 13.6), ell(-6 + i * 14 + 3.5, 0.2, 0.3, y0 + 2.9, 10, s * 13.6)], 0xf97316); });
    const { hi } = B.build(root, 1000);
    decal(hi, heloDeckMat(""), 0, d(-60) + 0.2, -60, 16, 18, -HP, 0, PI);
    decal(hi, heloDeckMat(""), 0, d(-78) + 0.2, -76, 14, 14, -HP, 0, PI);
    for (const s of [-1, 1]) { const z = 64, y = d(64) * 0.55; decal(root, hullNumMat(hullNum), s * (H.sideX(z, y) + 0.15), y, z, 9, 4.5, 0, s * HP, s * 0.06); }
    decal(root, nameMat("KETCHUP DOCK"), 0, 9, -86.3, 18, 1.8, 0, PI, 0);
    deckRails(hi, H, -84, 76, 7);
    const radar = new THREE.Group(); radar.position.set(0, y0 + 26.8, 25); root.add(radar);
    { const R = Builder().use("steel"); R.box(0, 1.1, 0.35, 5.5, 2.0, 0.3, 0x3a4048); R.box(0, 1.1, -0.35, 5.5, 2.0, 0.3, 0x3a4048); R.build(radar); }
    const flagG = flag(root, "tomato", 0, d(-84) + 5, -84, 1.8);
    const lights = [navLight(root, M.navR, -9.5, y0 + 14, 40, 0.3), navLight(root, M.navG, 9.5, y0 + 14, 40, 0.3), navLight(root, M.navW, 0, y0 + 28.5, 25, 0.3, 1.6)];
    register(root, { kind: "ship", wake: wakeFX(root, 172, 26), smokeAt: [[0, y0 + 14, 8], [0, y0 + 2, -60]], fires: fires(root, [[0, y0, -60, 7]]), lights });
    root.userData.radar = radar; root.userData.flag = flagG;
    return root;
  }

  // ================================================================== TOMATO ASSAULT HOVERCRAFT (big air-cushion landing craft look)
  function tomatoHovercraft(hullNum = "722") {
    const root = new THREE.Group(), HG = 0x7f8a95, HG_LT = 0x8f9aa5, RB = 0x1d1f22;
    const B = Builder().use("rubber");
    // air-cushion skirt: superelliptic bag
    const sk = []; for (let i = 0; i <= 10; i++) { const t = i / 10, z = -16.5 + t * 33, f = Math.pow(1 - Math.pow(Math.abs(t - 0.5) * 2, 6), 0.25); sk.push(ell(z, Math.max(1, 7.6 * f), 1.5, 1.3, 20, 0, 0.45)); }
    B.loft(sk, RB);
    B.use("hull");
    B.box(0, 3.1, 0, 14.6, 0.9, 31.5, HG, 0, 0, 0, 0.3);
    // side superstructures along the cargo well + raised wheelhouse
    for (const s of [-1, 1]) {
      B.prism([[s * 3.4, -14], [s * 7.0, -14], [s * 7.0, 11], [s * 3.4, 13]].map(([x, z]) => [x, z]), 3.5, 3.9, HG_LT, 0.94, 0.98);
      B.use("glass"); B.box(s * 7.05, 6.2, -1, 0.08, 0.7, 18, 0x0d1a26, 0, 0, 0, 0); B.use("hull");
    }
    B.prism([[2.8, 4], [7.0, 4], [7.0, 11], [3.4, 13]], 7.4, 2.8, HG_LT, 0.9, 0.9);
    B.use("glass"); edgeBox(B, 3.4, 13.0, 7.0, 11.0, 9.1, 1.0, 0.12, 0x0d1a26); B.use("hull");
    B.use("deck"); B.box(0, 3.6, -1, 6.6, 0.12, 27, 0x40454c, 0, 0, 0, 0);
    // three ducted propellers on pylons aft
    B.use("hull");
    for (const x of [-4.8, 0, 4.8]) { B.box(x, 6.0, -13.6, 0.9, 4.8, 2.2, HG_LT); B.torus(x, 9.6, -13.6, 2.45, HG, 0, 0, 0, 2.6); for (const s of [-1, 1]) B.box(x + s * 0.8, 9.6, -15.8, 0.12, 3.8, 1.4, HG_LT); }
    // bow visor cowls either side of the ramp
    for (const s of [-1, 1]) B.prism([[s * 3.3, 12], [s * 7.2, 12], [s * 6.0, 16.2], [s * 3.3, 16.2]], 3.5, 2.6, HG, 0.98, 0.95);
    B.use("paint"); B.hi(() => { for (const s of [-1, 1]) { B.cyl(s * 5.4, 7.9, 6, 0.7, 0.8, HG_LT); B.sph(s * 5.4, 8.4, 6, 0.6, 0.55, 0.6, HG_LT); B.geo(GEO.cyl8, MX(s * 5.4, 8.4, 7.2, HP, 0, 0, 0.12, 1.4, 0.12), 0x1f2328); B.box(s * 5.2, 7.9, -6, 1.8, 1.0, 2.6, 0x5a6470); } });
    const { hi } = B.build(root, 600);
    const fans = [];
    for (const x of [-4.8, 0, 4.8]) { const f = new THREE.Group(); f.position.set(x, 9.6, -13.4); root.add(f); const F = Builder().use("steel"); F.cylZ(0, 0, 0, 0.45, 0.9, 0x2a2e33); for (let k = 0; k < 4; k++) F.box(0, 0, 0, 0.42, 4.4, 0.1, 0x2f343a, 0, 0.25, k / 4 * PI); F.build(f); const bl = new THREE.Mesh(new THREE.CircleGeometry(2.3, 24), M.blur.clone()); bl.material.opacity = 0.4; f.add(bl); fans.push(f); }
    const radar = new THREE.Group(); radar.position.set(5.2, 11.8, 8); root.add(radar);
    { const R = Builder().use("steel"); R.box(0, 0, 0, 2.2, 0.2, 0.4, 0x30353a); R.cyl(0, -0.8, 0, 0.1, 1.6, 0x30353a); R.build(radar); }
    const ramp = new THREE.Group(); ramp.position.set(0, 3.5, 15.8); root.add(ramp);
    { const R = Builder().use("hull"); R.box(0, 2.3, 0, 6.4, 4.6, 0.35, HG); R.use("steel"); for (let i = 0; i < 10; i++) R.box(0, 0.35 + i * 0.42, -0.24, 5.8, 0.07, 0.08, 0x8a9098); R.use("paint"); R.box(0, 4.5, 0.2, 6.2, 0.22, 0.06, 0xfacc15, 0, 0, 0, 0); R.build(ramp); }
    for (const s of [-1, 1]) { decal(root, hullNumMat(hullNum), s * 7.12, 5.0, 6, 4.6, 2.3, 0, s * HP, 0); decal(hi, insig("tomato"), s * 7.12, 5.4, -8, 2.0, 2.0, 0, s * HP, 0); }
    const badge = new THREE.Object3D(); badge.position.y = 12; root.add(badge);
    const lights = [navLight(root, M.navR, -7.1, 7.6, 12, 0.18), navLight(root, M.navG, 7.1, 7.6, 12, 0.18), navLight(root, M.navW, 5.2, 12.6, 8, 0.18, 1.2)];
    register(root, { kind: "ship", wake: wakeFX(root, 34, 15, { sprayH: 5 }), sprayH: 5, smokeAt: [[0, 6, -4], [4, 6, 4]], fires: fires(root, [[0, 3.6, -2, 3]]), lights });
    root.userData = Object.assign(root.userData, { ramp, badge, fans, radar });
    return root;
  }

  // ================================================================== AIRCRAFT
  // afterburner plume group (scale.z is pulsed by the battle loop)
  const burnGeoO = new THREE.ConeGeometry(1, 1, 14, 1, true); burnGeoO.rotateX(-HP); burnGeoO.translate(0, 0, -0.5);
  const burnGeoC = new THREE.ConeGeometry(1, 1, 10, 1, true); burnGeoC.rotateX(-HP); burnGeoC.translate(0, 0, -0.5);
  const diaGeo = new THREE.SphereGeometry(1, 8, 6);
  function burner(parent, x, y, z, r = 0.5, len = 4.2) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    const o = new THREE.Mesh(burnGeoO, M.burner); o.scale.set(r, r, len); g.add(o);
    const c = new THREE.Mesh(burnGeoC, M.burnCore); c.scale.set(r * 0.55, r * 0.55, len * 0.55); g.add(c);
    for (let k = 1; k <= 3; k++) { const d = new THREE.Mesh(diaGeo, M.burnCore); d.scale.setScalar(r * (0.4 - k * 0.07)); d.position.z = -k * len * 0.2; g.add(d); }
    const glow = new THREE.Mesh(diaGeo, M.heat); glow.scale.setScalar(r * 0.95); glow.position.z = 0.05; parent.add(glow); glow.position.set(x, y, z + 0.05); glow.userData.id = Math.random() * 9;
    g.userData.glow = glow; return g;
  }
  function missileParts(B, x, y, z, len, r, body = 0xe8eaec, tip = 0x9ca3af) {
    B.cylZ(x, y, z, r, len, body, r, 10); B.geo(GEO.cone, MX(x, y, z + len / 2 + r * 1.4, HP, 0, 0, r, r * 2.8, r), tip);
    B.box(x, y, z - len / 2 + 0.25, r * 5, 0.03, 0.4, body, 0, 0, 0, 0); B.box(x, y, z - len / 2 + 0.25, 0.03, r * 5, 0.4, body, 0, 0, 0, 0);
  }
  const canopyGeo = new THREE.SphereGeometry(1, 22, 12, 0, PI * 2, 0, HP);
  const fuseSec = (z, rx, ry, cy, sq = 0.9) => ell(z, rx, ry, cy, 18, 0, sq);
  // spec-driven fighter (flanker | stealthT | raptor | tomcat); +Z nose
  const FIGHTERS = {
    flanker: { mat: "splinter", c1: 0xa3b2c2, c2: 0x8696a8, nose: 0xcfd4da, side: "tomato", num: "07",
      fus: [[11.3, 0.04, 0.04, 0.35], [10.2, 0.42, 0.42, 0.35], [8.2, 0.74, 0.7, 0.42], [6.2, 0.86, 0.92, 0.5], [4, 1.2, 0.9, 0.42], [1.8, 2.3, 0.72, 0.3], [-1.5, 2.55, 0.62, 0.25], [-5, 2.1, 0.52, 0.2], [-8, 1.0, 0.42, 0.15], [-11.2, 0.3, 0.2, 0.12]],
      nac: { x: 1.3, z0: 2.6, z1: -9.2, r: 0.62, y: -0.55, nozR: 0.58 }, sq: 0.9,
      wing: [{ x: 2.3, y: 0.05, zLE: 2.2, zTE: -5.2, t: 0.45 }, { x: 7.6, y: -0.05, zLE: -3.6, zTE: -5.6, t: 0.1 }],
      lerx: [{ x: 0.9, y: 0.2, zLE: 7.0, zTE: 0.5, t: 0.16 }, { x: 2.4, y: 0.08, zLE: 2.4, zTE: -1.5, t: 0.2 }],
      tailp: [{ x: 2.2, y: 0.05, zLE: -7.2, zTE: -10.3, t: 0.14 }, { x: 5.6, y: 0.05, zLE: -9.5, zTE: -10.6, t: 0.06 }],
      fins: { x: 2.05, cant: 0.04, st: [{ y: 0.4, zLE: -4.2, zTE: -8.3, t: 0.22 }, { y: 4.2, zLE: -7.0, zTE: -8.8, t: 0.07 }] },
      canopy: [0.56, 0.62, 2.0, 5.4, 1.05], tipRails: true },
    stealthT: { mat: "splinter", c1: 0x9aa6b4, c2: 0x7d8a99, nose: 0x8b96a3, side: "tomato", num: "51", chined: true,
      fus: [[10.8, 0.05, 0.04, 0.3], [9.4, 0.62, 0.36, 0.3], [7.0, 1.05, 0.58, 0.35], [4.6, 1.5, 0.66, 0.35], [2, 2.6, 0.6, 0.25], [-2, 2.9, 0.56, 0.2], [-6, 2.6, 0.5, 0.15], [-8.6, 1.0, 0.4, 0.1], [-10.6, 0.4, 0.25, 0.1]],
      nac: { x: 1.7, z0: 3.4, z1: -9.0, r: 0.64, y: -0.45, nozR: 0.6, rect: true }, sq: 0.5,
      wing: [{ x: 2.6, y: 0.1, zLE: 1.2, zTE: -5.8, t: 0.4 }, { x: 7.0, y: 0.0, zLE: -4.0, zTE: -5.8, t: 0.08 }],
      lerx: [{ x: 1.2, y: 0.18, zLE: 6.2, zTE: 1.0, t: 0.14 }, { x: 2.8, y: 0.12, zLE: 2.0, zTE: -0.4, t: 0.16 }],
      tailp: [{ x: 2.5, y: 0.05, zLE: -7.4, zTE: -10.0, t: 0.12 }, { x: 5.0, y: 0.05, zLE: -9.2, zTE: -10.3, t: 0.05 }],
      fins: { x: 2.2, cant: 0.45, st: [{ y: 0.3, zLE: -5.0, zTE: -8.2, t: 0.2 }, { y: 3.0, zLE: -7.6, zTE: -8.8, t: 0.06 }] },
      canopy: [0.55, 0.55, 2.1, 4.6, 0.85], gold: true },
    raptor: { mat: "air", c1: 0x8e979f, c2: 0x7a838c, nose: 0x858e97, side: "pickle", num: "DB", chined: true,
      fus: [[9.4, 0.05, 0.04, 0.3], [8.0, 0.66, 0.4, 0.3], [5.8, 1.0, 0.62, 0.35], [3.5, 1.7, 0.68, 0.3], [0.5, 2.4, 0.66, 0.25], [-3.5, 2.5, 0.6, 0.2], [-7, 2.0, 0.52, 0.15], [-9.2, 1.4, 0.4, 0.1]],
      nac: { x: 0.95, z0: 3.5, z1: -9.0, r: 0.6, y: -0.35, nozR: 0.58, rect: true }, sq: 0.55,
      wing: [{ x: 2.2, y: 0.1, zLE: 1.8, zTE: -6.2, t: 0.38 }, { x: 6.8, y: 0.0, zLE: -3.6, zTE: -5.4, t: 0.08 }],
      lerx: [{ x: 1.0, y: 0.15, zLE: 5.0, zTE: 0.5, t: 0.12 }, { x: 2.3, y: 0.12, zLE: 2.2, zTE: -0.5, t: 0.14 }],
      tailp: [{ x: 1.8, y: 0.0, zLE: -6.6, zTE: -10.0, t: 0.12 }, { x: 4.8, y: 0.0, zLE: -9.0, zTE: -10.2, t: 0.05 }],
      fins: { x: 2.0, cant: 0.5, st: [{ y: 0.3, zLE: -3.8, zTE: -7.6, t: 0.2 }, { y: 3.3, zLE: -6.2, zTE: -8.2, t: 0.06 }] },
      canopy: [0.55, 0.6, 2.2, 4.4, 0.85], gold: true },
    tomcat: { mat: "air", c1: 0xa9b3bd, c2: 0x8c97a2, nose: 0xd8dde2, side: "pickle", num: "101",
      fus: [[11.6, 0.04, 0.04, 0.4], [10.4, 0.45, 0.45, 0.4], [8.0, 0.82, 0.8, 0.45], [5.5, 0.95, 1.0, 0.55], [3.0, 1.4, 0.9, 0.45], [0, 2.9, 0.5, 0.3], [-4, 2.9, 0.45, 0.25], [-8, 1.6, 0.35, 0.2], [-10.6, 0.6, 0.2, 0.15]],
      nac: { x: 2.0, z0: 3.4, z1: -9.6, r: 0.7, y: -0.5, nozR: 0.62 }, sq: 0.75,
      wing: [{ x: 3.0, y: 0.25, zLE: -0.4, zTE: -4.8, t: 0.35 }, { x: 9.6, y: 0.15, zLE: -2.4, zTE: -4.2, t: 0.08 }], swing: { px: 3.2, pz: -1.2, sweep: 0.35 },
      lerx: [{ x: 1.0, y: 0.25, zLE: 6.4, zTE: 0.5, t: 0.14 }, { x: 3.2, y: 0.25, zLE: 0.6, zTE: -1.4, t: 0.22 }],
      tailp: [{ x: 2.6, y: 0.1, zLE: -7.6, zTE: -10.4, t: 0.14 }, { x: 6.2, y: 0.1, zLE: -9.8, zTE: -10.8, t: 0.06 }],
      fins: { x: 1.9, cant: 0.08, st: [{ y: 0.4, zLE: -4.6, zTE: -8.6, t: 0.22 }, { y: 3.9, zLE: -7.4, zTE: -9.0, t: 0.07 }] },
      canopy: [0.55, 0.62, 2.8, 5.2, 1.1], twoSeat: true },
    hornet: { // twin-engine naval strike fighter — "PK-18 'Dillhornet'"
      mat: "air", c1: 0x97a1ab, c2: 0x86909a, nose: 0x9da5ad, side: "pickle", num: "201",
      fus: [[8.6, 0.04, 0.04, 0.35], [7.6, 0.4, 0.42, 0.35], [5.6, 0.72, 0.75, 0.42], [3.4, 0.85, 0.9, 0.5], [1.0, 1.5, 0.75, 0.35], [-2, 1.9, 0.6, 0.3], [-5, 1.7, 0.5, 0.25], [-7.4, 1.2, 0.42, 0.2], [-8.4, 0.9, 0.35, 0.15]],
      nac: { x: 0.75, z0: 1.6, z1: -8.2, r: 0.55, y: -0.45, nozR: 0.52 }, sq: 0.8,
      wing: [{ x: 1.8, y: 0.1, zLE: 0.4, zTE: -3.6, t: 0.32 }, { x: 6.9, y: 0.05, zLE: -2.6, zTE: -4.0, t: 0.07 }],
      lerx: [{ x: 0.7, y: 0.25, zLE: 5.4, zTE: 0.0, t: 0.12 }, { x: 1.9, y: 0.15, zLE: 0.6, zTE: -1.0, t: 0.16 }],
      tailp: [{ x: 1.4, y: 0.0, zLE: -5.8, zTE: -8.4, t: 0.12 }, { x: 4.0, y: 0.0, zLE: -7.4, zTE: -8.6, t: 0.05 }],
      fins: { x: 1.25, cant: 0.35, st: [{ y: 0.3, zLE: -3.8, zTE: -6.6, t: 0.18 }, { y: 2.9, zLE: -5.8, zTE: -7.0, t: 0.06 }] },
      canopy: [0.5, 0.55, 2.4, 4.0, 0.95] }
  };
  function fighterParts(B, S, lo = false) {
    B.use(S.mat);
    // fuselage (chined for stealth types)
    const rings = S.fus.map(([z, rx, ry, cy]) => S.chined ? chineSec(z, rx, ry * 0.95, ry * 0.1 * 0 + 0.05, -ry * 0.8, cy) : fuseSec(z, rx, ry, cy, S.sq));
    B.loft(rings, S.c1);
    B.geo(GEO.cone, MX(0, S.fus[0][3], S.fus[0][0] - 0.6, HP, 0, 0, S.fus[1][1] * 0.95, 1.4, S.fus[1][2] * 0.95), S.nose);
    for (const s of [-1, 1]) {
      const N = S.nac, x = s * N.x;
      // intake trunk -> engine -> nozzle
      if (N.rect) B.loft([ringFn(N.z0, x, N.y, 0.75, 0.62, s, 0.5), ringFn(N.z0 - 3, x, N.y, 0.7, 0.62, s, 0.2), ringFn(N.z1 + 1.2, x, N.y + 0.05, N.r, N.r, s, 0), ringFn(N.z1, x, N.y + 0.05, N.nozR, N.nozR, s, 0)], S.c2, true, true, true);
      else B.loft([ringFn(N.z0, x, N.y, 0.65, 0.58, s, 0.15), ringFn(N.z0 - 2.5, x, N.y, 0.66, 0.6, s, 0.1), ringFn(N.z1 + 2, x, N.y + 0.1, N.r, N.r, s, 0), ringFn(N.z1 + 0.5, x, N.y + 0.1, N.r * 0.96, N.r * 0.96, s, 0)], S.c2, true, true, true);
      B.use("steel"); B.cylZ(x, N.y + 0.08, N.z1 + 0.1, N.nozR * 0.92, 1.2, 0x5b5550, N.nozR, 14); B.cylZ(x, N.y + 0.08, N.z1 - 0.45, N.nozR * 0.98, 0.15, 0x221c18, N.nozR * 0.98, 14);
      B.box(x, N.y, N.z0 + 0.02, 1.1, 0.9, 0.05, 0x0a0b0c, 0, 0, 0, 0); B.use(S.mat);
      // wings (optionally swinging), LERX/glove, tailplanes, fins
      if (!S.swing) B.geo(wingGeo(S.wing.map((w) => Object.assign({}, w, { x: s * w.x }))), null, S.c1);
      B.geo(wingGeo(S.lerx.map((w) => Object.assign({}, w, { x: s * w.x }))), null, S.c2);
      B.geo(wingGeo(S.tailp.map((w) => Object.assign({}, w, { x: s * w.x }))), null, S.c1);
      B.geo(finGeo(S.fins.st), MX(s * S.fins.x, 0.1, 0, 0, 0, -s * S.fins.cant), S.c1);
      if (!lo) {
        if (S.tipRails) { B.box(s * 7.7, -0.05, -4.2, 0.14, 0.14, 2.6, 0xc9ced4); missileParts(B, s * 7.8, -0.05, -3.4, 3.0, 0.09, 0xe5e7eb, 0xdc2626); }
        missileParts(B, s * 4.2, -0.45, -1.6, 3.4, 0.11); B.box(s * 4.2, -0.22, -1.6, 0.12, 0.28, 2.2, 0x9aa3ad, 0, 0, 0, 0);
        B.geo(finGeo([{ y: 0, zLE: -6.2, zTE: -8.0, t: 0.1 }, { y: -0.9, zLE: -7.4, zTE: -8.3, t: 0.04 }]), MX(s * (N.x + 0.2), N.y - 0.4, 0), S.c2);
      }
    }
    if (!lo) { B.use("paint"); B.sph(0.3, S.canopy[4] + 0.1, S.canopy[3] + S.canopy[2] * 0.75, 0.14, 0.14, 0.14, 0x111111); B.cylZ(0, S.fus[0][3], S.fus[0][0] + 0.6, 0.025, 1.4, 0x333333); }
  }
  // ring around a nacelle centre (rectangular-ish when sq small)
  function ringFn(z, cx, cy, rx, ry, s, flat) { const p = []; for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2, c2 = Math.cos(a), sn = Math.sin(a), e = 1 - flat; p.push([cx + Math.sign(c2) * Math.pow(Math.abs(c2), e) * rx, cy + Math.sign(sn) * Math.pow(Math.abs(sn), e) * ry, z]); } return p; }
  const fighterLoCache = {};
  function fighterLo(type) { // single merged low-detail mesh (parked aircraft, distant LOD)
    if (fighterLoCache[type]) return fighterLoCache[type];
    const S = FIGHTERS[type], B = Builder(); fighterParts(B, S, true);
    const parts = []; for (const k in B.buckets) parts.push(...B.buckets[k].base, ...B.buckets[k].hi);
    const geo = mergeParts(parts); boxUV(geo, UVS[S.mat]);
    return (fighterLoCache[type] = { geo, mat: M[S.mat] });
  }
  function fighter(type) {
    const S = FIGHTERS[type], root = new THREE.Group(), af = new THREE.Group(); root.add(af);
    const B = Builder(); fighterParts(B, S, false);
    // the hi tier is the full set; lo tier comes from the cached merged copy
    for (const k in B.buckets) { B.buckets[k].hi.push(...B.buckets[k].base); B.buckets[k].base = []; }
    const { hi } = B.build(af, 0);
    const lod = new THREE.LOD(); af.remove(hi); lod.addLevel(hi, 0); const lo = fighterLo(type); lod.addLevel(new THREE.Mesh(lo.geo, lo.mat), 420); af.add(lod);
    // swing wings
    let wingL = null, wingR = null;
    if (S.swing) for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(s * S.swing.px, 0.2, S.swing.pz); af.add(g);
      const W = Builder().use(S.mat); W.geo(wingGeo(S.wing.map((w) => ({ x: s * (w.x - S.swing.px), y: w.y - 0.2, zLE: w.zLE - S.swing.pz, zTE: w.zTE - S.swing.pz, t: w.t }))), null, S.c1); W.build(g);
      g.rotation.y = s * S.swing.sweep; if (s < 0) wingL = g; else wingR = g;
    }
    const can = new THREE.Mesh(canopyGeo, S.gold ? new THREE.MeshPhysicalMaterial({ color: 0xc8a050, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.85, clearcoat: 1 }) : M.canopy);
    const [cx, cy, cl, cz, cyy] = S.canopy; can.scale.set(cx, cy, cl); can.position.set(0, cyy, cz); af.add(can);
    { const P2 = Builder().use("paint"); P2.box(0, cyy + 0.1, cz + (S.twoSeat ? 0.9 : 0), 0.4, 0.4, 0.5, 0x2a2e33); P2.sph(0, cyy + 0.42, cz + (S.twoSeat ? 0.9 : 0), 0.19, 0.21, 0.2, S.side === "tomato" ? 0x7f1d1d : 0x365314); if (S.twoSeat) P2.sph(0, cyy + 0.4, cz - 0.8, 0.19, 0.21, 0.2, 0x365314); P2.build(af, 0, false); }
    // markings
    for (const s of [-1, 1]) {
      decal(af, insig(S.side), s * (S.fins.x + s * 0.0) + s * 0.14, 2.2, -6.9, 1.0, 1.0, 0, s * HP, 0);
      decal(af, insig(S.side), s * 5.2, 0.32, -3.6, 1.2, 1.2, -HP, 0, 0);
      decal(af, cachedMat("tn" + S.num, () => decalMat(textTex(S.num, { w: 256, h: 128, col: S.side === "tomato" ? "#e11d1d" : "#f1f5f9", stroke: "#f8fafc", lw: 4 }))), s * (S.fus[2][1] + 0.02), S.fus[2][3] - 0.05, S.fus[2][0], 1.0, 0.5, 0, s * HP, 0);
    }
    const N = S.nac, burners = [-1, 1].map((s) => burner(af, s * N.x, N.y + 0.08, N.z1 - 0.5, N.nozR * 0.85, 4.4));
    const lights = [navLight(af, M.navR, -S.wing[1].x - 0.1, S.wing[1].y, S.wing[1].zTE + 0.5, 0.12), navLight(af, M.navG, S.wing[1].x + 0.1, S.wing[1].y, S.wing[1].zTE + 0.5, 0.12), navLight(af, M.navW, 0, 4.0, -8.6, 0.1, 1.1)];
    register(root, { kind: "air", heat: burners.map((b) => b.userData.glow), smokeAt: [[0, 0, -9], [2, 0, -3]], fires: fires(af, [[1.2, 0, -7, 1.6]]), lights });
    root.userData.af = af; root.userData.burners = burners; root.userData.wingL = wingL; root.userData.wingR = wingR;
    return root;
  }

  // ================================================================== STRATEGIC SWING-WING BOMBER — "Tm-16 'Blackjar'"
  function bomber() {
    const root = new THREE.Group(), af = new THREE.Group(); root.add(af);
    const WH = 0xe9ecef, GY = 0xb8c0c8, DK = 0x5b636b;
    const B = Builder().use("air");
    const F = [[25, 0.05, 0.05, 0.6], [23, 0.7, 0.7, 0.6], [19, 1.45, 1.5, 0.8], [15, 1.85, 1.9, 0.9], [10, 2.1, 2.0, 0.8], [4, 2.4, 1.9, 0.6], [-4, 2.4, 1.8, 0.6], [-12, 2.0, 1.6, 0.7], [-18, 1.2, 1.3, 1.0], [-22, 0.4, 0.5, 1.3]];
    B.loft(F.map(([z, rx, ry, cy]) => fuseSec(z, rx, ry, cy, 0.95)), WH);
    B.cylZ(0, 1.2, 25.6, 0.06, 2.8, DK);
    // blended glove (fixed inner wing)
    for (const s of [-1, 1]) {
      B.geo(wingGeo([{ x: s * 1.8, y: 0.2, zLE: 14, zTE: -10, t: 1.2 }, { x: s * 9.6, y: 0.1, zLE: 2, zTE: -6, t: 0.7 }]), null, WH);
      // paired engine nacelles beneath the glove (two engines each)
      const nx = s * 5.2;
      B.loft([ringFn(3.5, nx, -1.5, 1.9, 0.9, s, 0.55), ringFn(0, nx, -1.6, 2.0, 1.05, s, 0.4), ringFn(-10, nx, -1.6, 2.0, 1.05, s, 0.35), ringFn(-13.6, nx, -1.5, 1.85, 0.95, s, 0.3)], GY);
      B.use("steel"); for (const o of [-0.95, 0.95]) { B.cylZ(nx + o, -1.5, -13.9, 0.82, 1.1, 0x5f5850, 0.86, 14); B.cylZ(nx + o, -1.5, -14.5, 0.86, 0.12, 0x1e1813, 0.86, 14); } B.box(nx, -1.5, 3.55, 3.4, 1.4, 0.05, 0x0a0b0c, 0, 0, 0, 0); B.use("air");
      // tailplane on the fin
      B.geo(wingGeo([{ x: s * 0.4, y: 6.2, zLE: -15.5, zTE: -21, t: 0.4 }, { x: s * 6.8, y: 6.0, zLE: -19.4, zTE: -22, t: 0.12 }]), null, WH);
    }
    B.geo(finGeo([{ y: 1.4, zLE: -11, zTE: -22.2, t: 0.6 }, { y: 6.4, zLE: -15.5, zTE: -22.4, t: 0.4 }, { y: 10.4, zLE: -19, zTE: -22.6, t: 0.16 }]), null, WH);
    B.use("glass"); B.box(0, 2.15, 17.3, 2.2, 0.5, 1.4, 0x0d1a26, -0.55, 0, 0, 0.1); for (const s of [-1, 1]) B.box(s * 1.45, 1.9, 16.2, 0.1, 0.45, 1.6, 0x0d1a26, 0, s * 0.25, 0, 0);
    B.use("paint"); B.hi(() => { B.box(0, -2.0, -2, 2.6, 0.08, 9, 0x9aa1a8, 0, 0, 0, 0); for (const z of [8, -8]) B.box(0, 2.55, z, 0.06, 0.6, 0.3, DK); });
    B.build(af, 600);
    // variable-sweep outer wings (pivot near the glove tip)
    const wings = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(s * 9.2, 0.15, -1.5); af.add(g);
      const W = Builder().use("air"); W.geo(wingGeo([{ x: 0, y: 0, zLE: 3.0, zTE: -3.2, t: 0.55 }, { x: s * 18.5, y: -0.1, zLE: -0.6, zTE: -2.6, t: 0.14 }]), null, WH); W.build(g);
      navLight(g, s < 0 ? M.navR : M.navG, s * 18.6, -0.1, -1.6, 0.18);
      g.rotation.y = s * 0.9; wings.push(g);
    }
    for (const s of [-1, 1]) { decal(af, insig("tomato"), s * 0.42, 7.5, -18.8, 2.4, 2.4, 0, s * HP, 0); decal(af, insig("tomato"), s * 6.5, 0.85, -2, 2.4, 2.4, -HP, 0, 0); decal(af, cachedMat("bjname", () => decalMat(textTex("BLACKJAR", { w: 512, h: 96, col: "#1f2937", font: 70 }))), s * 1.88, 1.1, 13.5, 4.2, 0.8, 0, s * HP, 0); decal(af, cachedMat("bjnum", () => decalMat(textTex("16", { w: 256, h: 128, col: "#e11d1d" }))), s * 2.3, 0.4, 7.5, 1.6, 0.8, 0, s * HP, 0); }
    const burners = []; for (const s of [-1, 1]) for (const o of [-0.95, 0.95]) burners.push(burner(af, s * 5.2 + o, -1.5, -14.6, 0.7, 6));
    const lights = [navLight(af, M.navW, 0, 10.6, -22.6, 0.2, 1.3), navLight(af, M.navR, 0, -2.1, 2, 0.2, 0.9)];
    register(root, { kind: "air", heat: burners.map((b) => b.userData.glow), smokeAt: [[5, -1.5, -10], [-5, -1.5, -10], [0, 1, 0]], fires: fires(af, [[5, -1.5, -8, 3], [-5, -1.5, -8, 3]]), lights });
    root.userData.af = af; root.userData.burners = burners; root.userData.wingL = wings[0]; root.userData.wingR = wings[1];
    return root;
  }

  // ================================================================== HELICOPTERS
  function rotor(parent, x, y, z, n, R, chord, col, blurOpacity = 0.45, bladeDroop = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    const Rb = Builder().use("paint"); Rb.cyl(0, 0, 0, 0.42, 0.42, 0x2a2e33);
    for (let i = 0; i < n; i++) { const a = i / n * PI * 2; Rb.box(Math.sin(a) * R / 2, -bladeDroop, Math.cos(a) * R / 2, chord, 0.08, R, col, 0, a, 0, 0.02); }
    const { hi } = Rb.build(g, 0, false);
    const d = new THREE.Mesh(new THREE.CircleGeometry(R, 40), M.blur.clone()); d.rotation.x = -HP; d.position.y = 0.05; g.add(d);
    return { g, blur: { m: d, ref: g, blades: [hi] } };
  }
  function attackHeli() { // coaxial side-by-side attack helicopter — "Kt-52 'Salsagator'"
    const root = new THREE.Group(), DG = 0x3e464e, LG = 0x59626b, B = Builder().use("air");
    const F = [[7.4, 0.15, 0.15, 0.2], [6.6, 0.85, 0.8, 0.4], [5.0, 1.15, 1.25, 0.7], [2.8, 1.2, 1.4, 0.8], [0, 1.1, 1.35, 0.8], [-2.4, 0.85, 1.0, 0.95], [-4.5, 0.42, 0.5, 1.25], [-8.4, 0.28, 0.32, 1.35], [-9.0, 0.1, 0.15, 1.4]];
    B.loft(F.map(([z, rx, ry, cy]) => fuseSec(z, rx, ry, cy, 0.8)), DG);
    B.box(0, 2.4, 0.4, 1.7, 0.8, 4.4, DG, 0, 0, 0, 0.3); // engine/gearbox deck
    for (const s of [-1, 1]) { B.cylZ(s * 1.05, 2.25, 0.8, 0.45, 3.2, LG, 0.45, 12); B.box(s * 1.05, 2.25, 2.5, 0.7, 0.7, 0.06, 0x101112, 0, 0, 0, 0); }
    // stub wings with pylons
    for (const s of [-1, 1]) {
      B.geo(wingGeo([{ x: s * 1.0, y: 0.6, zLE: 1.4, zTE: -0.6, t: 0.3 }, { x: s * 3.4, y: 0.4, zLE: 1.2, zTE: -0.3, t: 0.15 }]), null, DG);
      B.hi(() => { B.use("paint"); B.cylZ(s * 2.0, 0.0, 0.4, 0.36, 2.2, 0x4a5340, 0.36, 12); B.box(s * 2.0, 0.42, 0.4, 0.1, 0.4, 0.6, 0x333333); for (const o of [-0.18, 0.18]) B.cylZ(s * 3.1 + o, 0.0, 0.3, 0.1, 1.9, 0x4a5340); B.use("air"); });
    }
    // tail with twin end-plate fins
    B.geo(wingGeo([{ x: -2.1, y: 1.6, zLE: -7.6, zTE: -8.6, t: 0.12 }, { x: 2.1, y: 1.6, zLE: -7.6, zTE: -8.6, t: 0.12 }]), null, DG);
    for (const s of [-1, 1]) B.geo(finGeo([{ y: 0.9, zLE: -7.4, zTE: -8.7, t: 0.12 }, { y: 2.7, zLE: -8.0, zTE: -8.9, t: 0.06 }]), MX(s * 2.1, 0, 0), DG);
    B.geo(finGeo([{ y: 1.4, zLE: -8.0, zTE: -9.1, t: 0.16 }, { y: 2.9, zLE: -8.6, zTE: -9.2, t: 0.08 }]), null, DG);
    B.use("steel"); B.cyl(0, 3.7, 0.3, 0.16, 2.6, 0x30353a); B.box(1.25, 0.2, 1.6, 0.4, 0.4, 1.6, 0x2a2e33); B.cylZ(1.25, 0.2, 3.3, 0.07, 2.0, 0x1f2328);
    B.hi(() => { B.use("rubber"); for (const s of [-1, 1]) { B.cylX(s * 1.3, -1.25, 2.8, 0.32, 0.22, 0x111213); B.box(s * 1.1, -0.65, 2.8, 0.12, 1.0, 0.12, 0x333333); } B.cylX(0, -0.55, -6.5, 0.2, 0.14, 0x111213); B.use("paint"); B.sph(0, -0.35, 6.2, 0.4, 0.4, 0.4, 0x222428); });
    B.build(root, 360);
    const can = new THREE.Mesh(canopyGeo, M.canopy); can.scale.set(1.12, 0.95, 2.4); can.position.set(0, 1.1, 4.3); root.add(can);
    { const P2 = Builder().use("paint"); for (const s of [-0.45, 0.45]) { P2.sph(s, 1.45, 4.2, 0.19, 0.21, 0.2, 0x7f1d1d); P2.box(s, 1.15, 4.2, 0.4, 0.35, 0.5, 0x2a2e33); } P2.build(root, 0, false); }
    const top = rotor(root, 0, 4.85, 0.3, 3, 7.2, 0.5, 0x22262a), bot = rotor(root, 0, 3.75, 0.3, 3, 7.2, 0.5, 0x22262a);
    for (const s of [-1, 1]) { decal(root, insig("tomato"), s * 0.32, 1.8, -7.0, 0.9, 0.9, 0, s * HP, 0); decal(root, cachedMat("h52", () => decalMat(textTex("52", { w: 256, h: 128, col: "#f1f5f9" }))), s * 1.15, 0.6, 1.0, 0.9, 0.45, 0, s * HP, 0); }
    const badge = new THREE.Object3D(); root.add(badge);
    const lights = [navLight(root, M.navR, -3.45, 0.4, 0.4, 0.1), navLight(root, M.navG, 3.45, 0.4, 0.4, 0.1), navLight(root, M.navR, 0, 3.0, -9.1, 0.12, 1.0)];
    register(root, { kind: "air", blur: [top.blur, bot.blur], smokeAt: [[0, 2.4, 0], [0, 1.5, -4]], fires: fires(root, [[0, 2.4, -0.5, 1.4]]), lights });
    root.userData = Object.assign(root.userData, { rotTop: top.g, rotBot: bot.g, badge });
    return root;
  }
  function heavyHeli() { // giant 8-blade transport helicopter — "Mt-26 'Big Bruschetta'"
    const root = new THREE.Group(), OL = 0x58614c, GY = 0x6c757d, DK = 0x262b30, B = Builder().use("camo");
    const F = [[12.6, 0.2, 0.2, 0.2], [11.8, 1.5, 1.3, 0.1], [9.6, 2.35, 2.2, 0.15], [4, 2.5, 2.35, 0.2], [-3.5, 2.45, 2.3, 0.2], [-6.5, 1.9, 1.9, 0.6], [-9.5, 0.9, 1.0, 1.4], [-16, 0.55, 0.6, 1.8]];
    B.loft(F.map(([z, rx, ry, cy]) => fuseSec(z, rx, ry, cy, 0.6)), OL);
    B.box(0, 2.9, 1.8, 2.8, 1.4, 9, OL, 0, 0, 0, 0.4);
    for (const s of [-1, 1]) { B.cylZ(s * 1.1, 2.95, 1.4, 0.75, 7.2, OL, 0.6, 14); B.use("steel"); B.cylZ(s * 1.1, 2.95, 5.1, 0.55, 0.3, 0x101112); B.cylZ(s * 1.5, 3.0, -2.6, 0.45, 0.8, 0x3b3532); B.use("camo"); B.box(s * 2.55, -1.3, -0.8, 0.9, 0.9, 3.0, GY); }
    B.geo(finGeo([{ y: 1.6, zLE: -14.6, zTE: -17.2, t: 0.45 }, { y: 5.4, zLE: -16.2, zTE: -17.6, t: 0.18 }]), null, OL);
    B.geo(wingGeo([{ x: -2.6, y: 2.0, zLE: -14.6, zTE: -15.8, t: 0.18 }, { x: 2.6, y: 2.0, zLE: -14.6, zTE: -15.8, t: 0.18 }]), null, OL);
    B.use("rubber"); for (const s of [-1, 1]) { B.cylX(s * 2.6, -2.25, -0.8, 0.6, 0.5, 0x141517); } B.cylX(0, -2.25, 9, 0.48, 0.6, 0x141517);
    B.use("glass"); B.box(0, 1.0, 11.3, 2.6, 0.9, 0.12, 0x0d1a26, -0.55, 0, 0, 0); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) B.box(s * 2.42, 0.8, 6 - i * 2.2, 0.06, 0.55, 0.55, 0x0d1a26, 0, 0, 0, 0);
    B.build(root, 420);
    const ramp = new THREE.Group(); ramp.position.set(0, -1.6, -6.2); root.add(ramp);
    { const R = Builder().use("camo"); R.box(0, 0.12, -1.9, 3.2, 0.24, 3.8, GY); R.build(ramp); }
    const mr = rotor(root, 0, 4.4, 1.4, 8, 15.8, 0.75, 0x1d2229, 0.5, 0.15);
    const tailRot = new THREE.Group(); tailRot.position.set(0.7, 5.0, -16.6); root.add(tailRot);
    { const T2 = Builder().use("paint"); T2.cylX(0, 0, 0, 0.28, 0.3, DK); for (let i = 0; i < 5; i++) { const a = i * (PI * 2 / 5); T2.box(0, Math.sin(a) * 1.5, Math.cos(a) * 1.5, 0.08, 0.26, 3.0, 0x181c22, a, 0, 0, 0); } T2.build(tailRot); }
    for (const s of [-1, 1]) decal(root, insig("tomato"), s * 0.5, 4.0, -16.0, 1.7, 1.7, 0, s * HP, 0);
    const badge = new THREE.Object3D(); badge.position.set(0, 6, 1); root.add(badge);
    const lights = [navLight(root, M.navR, -2.5, 0.5, 3, 0.14), navLight(root, M.navG, 2.5, 0.5, 3, 0.14), navLight(root, M.navR, 0, 3.2, -5, 0.16, 1.0)];
    register(root, { kind: "air", blur: [mr.blur], smokeAt: [[0, 3, 1], [0, 1.5, -6]], fires: fires(root, [[0, 3, 1, 2]]), lights });
    root.userData = Object.assign(root.userData, { mainRot: mr.g, tailRot, ramp, badge });
    return root;
  }

  // ================================================================== ARMOUR
  function runningGear(B, n, z0, z1, x, r, col = 0x2b2e30, trackCol = 0x1b1c1e, yW = 0.55) {
    const dz = (z1 - z0) / (n - 1);
    B.use("steel");
    for (let i = 0; i < n; i++) { const z = z0 + i * dz; B.cylX(x, yW, z, r, 0.5, col, 16); B.cylX(x, yW, z, r * 0.42, 0.56, 0x45494c, 8); }
    B.cylX(x, yW + 0.25, z1 + dz * 0.75, r * 0.8, 0.45, 0x3a3d40, 12); B.cylX(x, yW + 0.15, z0 - dz * 0.7, r * 0.7, 0.45, 0x3a3d40, 12);
    B.use("rubber");
    const L = z1 - z0 + dz * 1.6, zc = (z0 + z1) / 2;
    B.box(x, yW - r - 0.06, zc, 0.62, 0.12, L - 0.4, trackCol, 0, 0, 0, 0.03); B.box(x, yW + r + 0.08, zc, 0.62, 0.1, L - 0.6, trackCol, 0, 0, 0, 0.03);
    B.box(x, yW - 0.05, z1 + dz * 0.95, 0.62, r * 1.4, 0.3, trackCol, 0.5); B.box(x, yW - 0.05, z0 - dz * 0.95, 0.62, r * 1.4, 0.3, trackCol, -0.5);
  }
  function tomatoTank() { // MBT with reactive-armour slabs — "TR-90 'Pomodoro'"
    const root = new THREE.Group(), C1 = 0xc9c7b4, C2 = 0x9a987f, DK = 0x2a2c2e, B = Builder().use("camo");
    B.prism([[-1.75, -3.4], [1.75, -3.4], [1.75, 2.6], [1.2, 3.55], [-1.2, 3.55], [-1.75, 2.6]], 0.75, 0.95, C1, 0.98, 0.97, -0.05);
    B.prism([[-1.7, 2.6], [1.7, 2.6], [1.55, 3.6], [-1.55, 3.6]], 0.3, 0.45, C2, 1, 1);
    for (const s of [-1, 1]) runningGear(B, 6, -2.7, 2.4, s * 1.5, 0.4);
    B.use("camo");
    for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) B.box(s * 1.95, 1.18, 2.2 - i * 0.62, 0.12, 0.62, 0.58, C2, 0, 0, s * 0.05, 0.03); B.box(s * 1.95, 1.2, -1.2, 0.08, 0.5, 3.2, 0x2a2b26, 0, 0, s * 0.05, 0.02); }
    for (let i = 0; i < 5; i++) B.box(-1.25 + i * 0.62, 1.78, 2.95, 0.58, 0.14, 0.9, C2, -0.22, 0, 0, 0.03); // glacis ERA bricks
    B.hi(() => { B.use("steel"); for (const s of [-1, 1]) B.cylZ(s * 0.85, 1.4, -3.65, 0.32, 0.9, 0x4a4f3a, 0.32, 12); B.cylX(0, 1.95, -3.55, 0.16, 3.0, 0x3a3d3f); B.box(0, 1.1, -3.45, 2.4, 0.4, 0.06, 0x1a1b1c); });
    const { hi } = B.build(root, 260);
    const turret = new THREE.Group(); turret.position.set(0, 1.72, -0.2); root.add(turret);
    const T = Builder().use("camo");
    T.prism([[-1.55, -1.5], [1.55, -1.5], [1.65, 0.6], [1.0, 1.7], [-1.0, 1.7], [-1.65, 0.6]], 0, 0.85, C1, 0.86, 0.9, -0.1);
    for (const s of [-1, 1]) T.prism([[s * 0.35, 1.2], [s * 1.55, 0.6], [s * 1.75, 1.55], [s * 0.5, 2.25]].map(([x, z]) => [x, z]), 0.05, 0.72, C2, 0.95, 0.92); // wedge ERA cheeks
    T.box(0, 0.45, -2.1, 2.8, 0.6, 1.2, 0x5f604c, 0, 0, 0, 0.05);
    T.use("steel"); T.cylZ(0, 0.42, 4.6, 0.12, 5.6, 0x3d4130, 0.11, 12); T.cylZ(0, 0.42, 3.2, 0.2, 0.9, 0x3d4130, 0.2, 12); T.cylZ(0, 0.42, 1.95, 0.22, 0.9, 0x3d4130, 0.24, 12); T.cylZ(0, 0.42, 7.4, 0.15, 0.25, 0x23241c, 0.15, 12);
    T.box(0.75, 0.95, 0.4, 0.45, 0.4, 0.6, 0x4a4b3c); T.use("glass"); T.box(0.75, 0.95, 0.72, 0.36, 0.24, 0.05, 0x0d1a26, 0, 0, 0, 0); T.use("steel");
    T.hi(() => { T.cyl(-0.55, 1.0, -0.4, 0.38, 0.28, 0x4a4b3c); T.cylZ(-0.55, 1.25, 0.2, 0.05, 1.2, 0x1f2328); T.box(-0.55, 1.25, -0.4, 0.3, 0.3, 0.5, 0x3a3b30); for (const s of [-1, 1]) for (let k = 0; k < 4; k++) T.geo(GEO.cyl8, MX(s * 1.35, 0.95, -0.6 + k * 0.22, -0.6, 0, s * 0.4, 0.07, 0.4, 0.07), 0x2a2b26); T.cyl(1.2, 1.3, -1.6, 0.03, 1.6, 0x111111); });
    T.build(turret, 260);
    // dazzler "eyes" either side of the gun (comic-menacing glow)
    for (const s of [-1, 1]) { const e = new THREE.Mesh(diaGeo, M.amber); e.scale.set(0.16, 0.12, 0.05); e.position.set(s * 0.6, 0.55, 1.9); turret.add(e); }
    const flash = new THREE.Mesh(diaGeo, M.burnCore); flash.scale.set(0.5, 0.5, 1.2); flash.position.set(0, 0.42, 8.0); flash.visible = false; turret.add(flash);
    for (const s of [-1, 1]) decal(hi, insig("tomato"), s * 1.79, 1.25, 0.2, 0.7, 0.7, 0, s * HP, 0);
    decal(turret, cachedMat("tn421", () => decalMat(textTex("421", { w: 256, h: 128, col: "#f1f5f9", wear: 300 }))), 1.42, 0.45, -1.0, 0.8, 0.4, 0, HP, 0);
    const badge = new THREE.Object3D(); root.add(badge);
    register(root, { kind: "ground", smokeAt: [[0, 2.2, -1], [0, 1.6, -3]], fires: fires(root, [[0, 1.8, -2, 1.5]]) });
    root.userData = Object.assign(root.userData, { turret, badge, flash });
    return root;
  }
  function allyTank() { // flat angular-turret MBT — "PM-1 'Brinebreaker'"
    const root = new THREE.Group(), G1 = 0x5b6a3e, G2 = 0x4a5734, B = Builder().use("armor");
    B.prism([[-1.8, -3.7], [1.8, -3.7], [1.8, 2.8], [1.5, 3.75], [-1.5, 3.75], [-1.8, 2.8]], 0.8, 0.85, G1, 0.99, 0.97, -0.04);
    B.prism([[-1.75, 2.8], [1.75, 2.8], [1.6, 3.8], [-1.6, 3.8]], 0.32, 0.5, G2);
    for (const s of [-1, 1]) runningGear(B, 7, -3.0, 2.7, s * 1.55, 0.38, 0x30352a);
    B.use("armor"); for (const s of [-1, 1]) { B.box(s * 2.0, 1.15, -0.2, 0.1, 0.75, 6.4, G1, 0, 0, 0, 0.03); B.box(s * 2.0, 1.15, 3.35, 0.1, 0.75, 0.9, G1, 0.5, 0, 0, 0.03); }
    B.hi(() => { B.use("steel"); B.box(0, 1.25, -3.75, 2.6, 0.5, 0.08, 0x1f2328); for (let i = 0; i < 6; i++) B.box(-1.25 + i * 0.5, 1.25, -3.8, 0.06, 0.4, 0.05, 0x2f3438); });
    const { hi } = B.build(root, 260);
    const turret = new THREE.Group(); turret.position.set(0, 1.65, 0.1); root.add(turret);
    const T = Builder().use("armor");
    T.prism([[-1.7, -1.8], [1.7, -1.8], [1.8, 1.0], [0.9, 2.3], [-0.9, 2.3], [-1.8, 1.0]], 0, 0.82, G1, 0.95, 0.94, -0.05);
    T.box(0, 0.45, -2.5, 2.9, 0.62, 1.4, G2, 0, 0, 0, 0.04);
    T.use("steel"); T.cylZ(0, 0.4, 4.9, 0.12, 5.4, 0x3d4430, 0.12, 12); T.cylZ(0, 0.4, 3.9, 0.19, 0.9, 0x3d4430, 0.19, 12); T.cylZ(0, 0.4, 2.55, 0.28, 0.7, G2, 0.28, 12);
    T.box(-0.8, 0.98, 0.6, 0.5, 0.4, 0.55, G2); T.use("glass"); T.box(-0.8, 0.98, 0.89, 0.4, 0.25, 0.04, 0x0d1a26, 0, 0, 0, 0); T.use("steel");
    T.hi(() => { T.cyl(0.7, 0.95, -0.4, 0.4, 0.3, G2); T.cylZ(0.7, 1.25, 0.25, 0.05, 1.3, 0x1f2328); T.box(0.7, 1.22, -0.35, 0.3, 0.3, 0.6, 0x2a2e33); for (const s of [-1, 1]) for (let k = 0; k < 3; k++) T.geo(GEO.cyl8, MX(s * 1.55, 0.9, 1.4 - k * 0.2, -0.7, 0, s * 0.5, 0.07, 0.36, 0.07), 0x2a2b26); T.cyl(-1.3, 1.4, -2.2, 0.03, 1.8, 0x111111); });
    T.build(turret, 260);
    const flash = new THREE.Mesh(diaGeo, M.burnCore); flash.scale.set(0.5, 0.5, 1.2); flash.position.set(0, 0.4, 7.9); flash.visible = false; turret.add(flash);
    for (const s of [-1, 1]) decal(turret, insig("pickle"), s * 1.73, 0.45, -0.5, 0.65, 0.65, 0, s * HP, 0);
    const badge = new THREE.Object3D(); root.add(badge);
    register(root, { kind: "ground", smokeAt: [[0, 2.2, -1], [0, 1.6, -3]], fires: fires(root, [[0, 1.8, -2, 1.5]]) });
    root.userData = Object.assign(root.userData, { turret, badge, flash });
    return root;
  }
  function tomatoAPC() { // 8x8 amphibious APC — "TBR-82 'Saucemobile'"
    const root = new THREE.Group(), C1 = 0xc4c2ad, C2 = 0x97957b, B = Builder().use("camo");
    const sec = (z, w, wt, yb, yt, cy = 0) => [[-w, yb], [w, yb], [w * 1.04, (yb + yt) * 0.55], [wt, yt], [-wt, yt], [-w * 1.04, (yb + yt) * 0.55]].map(([x, y]) => [x, y + cy, z]);
    B.loft([sec(4.1, 1.0, 0.7, 0.9, 1.25), sec(3.4, 1.45, 1.05, 0.7, 2.0), sec(1.5, 1.45, 1.1, 0.6, 2.25), sec(-3.4, 1.45, 1.1, 0.6, 2.25), sec(-3.85, 1.35, 1.0, 0.75, 2.15)], C1, true, true, false);
    B.use("rubber"); for (const s of [-1, 1]) for (const z of [2.7, 1.3, -1.2, -2.6]) { B.cylX(s * 1.45, 0.62, z, 0.6, 0.48, 0x161718, 18); B.use("steel"); B.cylX(s * 1.48, 0.62, z, 0.3, 0.5, 0x5a5c4a, 8); B.use("rubber"); }
    B.use("camo"); for (const s of [-1, 1]) { B.box(s * 1.5, 1.1, 0.1, 0.12, 0.3, 7.4, C2, 0, 0, s * 0.15, 0.02); B.box(s * 1.42, 1.55, 0.05, 0.08, 0.85, 0.7, 0x3a3b30, 0, 0, s * 0.1, 0.02); }
    B.box(0, 1.3, 4.05, 2.0, 0.5, 0.1, C2, -0.8, 0, 0, 0.02);
    B.hi(() => { B.use("glass"); for (const x of [-0.6, 0.6]) B.box(x, 2.12, 3.2, 0.3, 0.15, 0.05, 0x0d1a26, -0.6, 0, 0, 0); B.use("steel"); B.box(0, 2.3, -2.6, 1.6, 0.06, 1.2, 0x2a2b26); for (const s of [-1, 1]) B.cyl(s * 0.9, 2.5, 1.8, 0.03, 1.4, 0x111111); });
    const { hi } = B.build(root, 240);
    const tur = new THREE.Group(); tur.position.set(0, 2.25, 0.8); root.add(tur);
    const T = Builder().use("camo"); T.prism([[-0.75, -0.7], [0.75, -0.7], [0.8, 0.4], [0.4, 0.9], [-0.4, 0.9], [-0.8, 0.4]], 0, 0.55, C1, 0.8, 0.85); T.use("steel"); T.cylZ(0.12, 0.3, 2.2, 0.06, 2.6, 0x2a2b26); T.cylZ(-0.2, 0.3, 1.2, 0.04, 0.8, 0x2a2b26); T.box(0.5, 0.6, 0.2, 0.25, 0.25, 0.35, 0x3a3b30); T.build(tur);
    for (const s of [-1, 1]) decal(hi, insig("tomato"), s * 1.53, 1.65, -1.8, 0.55, 0.55, 0, s * HP, 0);
    decal(root, cachedMat("apcn", () => decalMat(textTex("214", { w: 256, h: 128, col: "#f1f5f9", wear: 300 }))), 1.49, 1.9, 1.6, 0.8, 0.4, 0, HP, 0);
    const badge = new THREE.Object3D(); root.add(badge);
    register(root, { kind: "ground", smokeAt: [[0, 2.2, -1]], fires: fires(root, [[0, 2.2, -1.5, 1.2]]) });
    root.userData = Object.assign(root.userData, { badge, turret: tur });
    return root;
  }

  // ================================================================== INFANTRY (instanced crowd; each trooper root is a light proxy)
  const CROWD = (() => {
    const CAP = 420;
    const mk = (side) => {
      const uni = side === "ally" ? 0x5d6b3a : 0x6b6a52, vest = side === "ally" ? 0x8a7d55 : 0x4b4f3c, helm = side === "ally" ? 0x55613a : 0x5b5c48, skin = 0xd6a98a, arm = side === "ally" ? 0x4a5530 : 0x7f1d1d;
      const Bb = Builder().use("armor");
      Bb.box(0, 1.2, 0, 0.42, 0.56, 0.24, uni, 0, 0, 0, 0.06); // torso
      Bb.box(0, 1.24, 0.02, 0.46, 0.44, 0.3, vest, 0, 0, 0, 0.05); // plate carrier
      for (let i = 0; i < 3; i++) Bb.box(-0.12 + i * 0.12, 1.12, 0.18, 0.1, 0.14, 0.06, vest, 0, 0, 0, 0.02); // mag pouches
      Bb.box(0, 1.25, -0.24, 0.34, 0.42, 0.18, vest, 0, 0, 0, 0.05); // pack
      Bb.box(0, 0.93, 0, 0.36, 0.14, 0.22, uni, 0, 0, 0, 0.04); // hips/belt
      Bb.sph(0, 1.6, 0.01, 0.1, 0.12, 0.11, skin); Bb.cyl(0, 1.49, 0, 0.05, 0.1, skin);
      Bb.hsph(0, 1.63, 0, 0.135, 0.11, 0.145, helm); Bb.box(0, 1.645, 0.12, 0.16, 0.035, 0.04, 0x1f2328, 0, 0, 0, 0);
      // arms in a rifle-ready pose + rifle
      Bb.geo(GEO.cyl8, oriM(-0.25, 1.28, 0.1, 0.25, -0.55, 0.8, 0.06, 0.34, 0.06), uni); Bb.geo(GEO.cyl8, oriM(-0.1, 1.15, 0.33, 0.6, 0.15, 0.6, 0.05, 0.28, 0.05), uni);
      Bb.geo(GEO.cyl8, oriM(0.25, 1.28, 0.08, -0.2, -0.6, 0.6, 0.06, 0.3, 0.06), uni); Bb.geo(GEO.cyl8, oriM(0.16, 1.17, 0.26, -0.3, 0.2, 0.9, 0.05, 0.26, 0.05), uni);
      Bb.box(0.1, 1.2, 0.45, 0.06, 0.1, 0.8, 0x1d1f21, 0, 0, 0, 0.01); Bb.box(0.1, 1.08, 0.42, 0.05, 0.16, 0.08, 0x1d1f21, 0.3, 0, 0, 0.01); Bb.cylZ(0.1, 1.22, 0.95, 0.018, 0.3, 0x111111);
      Bb.box(-0.23, 1.38, 0, 0.03, 0.08, 0.12, arm, 0, 0, 0, 0); // armband
      const Bl = Builder().use("armor");
      Bl.geo(GEO.cyl8, MX(0, -0.24, 0, 0, 0, 0, 0.085, 0.48, 0.09), uni); Bl.geo(GEO.cyl8, MX(0, -0.62, 0.01, 0, 0, 0, 0.07, 0.36, 0.075), uni);
      Bl.box(0, -0.4, 0.07, 0.11, 0.1, 0.06, vest, 0, 0, 0, 0.02); Bl.box(0, -0.86, 0.05, 0.11, 0.1, 0.24, 0x1b1c1d, 0, 0, 0, 0.03);
      const geoOf = (B) => { const parts = []; for (const k in B.buckets) parts.push(...B.buckets[k].base, ...B.buckets[k].hi); const g = mergeParts(parts); boxUV(g, UVS.armor); return g; };
      const body = new THREE.InstancedMesh(geoOf(Bb), M.armor, CAP), legs = new THREE.InstancedMesh(geoOf(Bl), M.armor, CAP * 2);
      for (const im of [body, legs]) { im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; im.count = 0; }
      return { body, legs, slots: [], added: false };
    };
    const F = { ally: null, enemy: null };
    const set = new Set();
    const _m = new THREE.Matrix4(), _l = new THREE.Matrix4(), _r = new THREE.Matrix4();
    return {
      add(root, side) { set.add(root); root.userData.side = side; },
      update() {
        if (!set.size) return;
        for (const k of ["ally", "enemy"]) { if (F[k]) { F[k].body.count = 0; F[k].legs.count = 0; } }
        for (const root of set) {
          if (!attached(root)) { root.userData._det = (root.userData._det || 0) + 1; if (root.userData._det > 1800) set.delete(root); continue; }
          root.userData._det = 0;
          if (!root.visible) continue;
          const side = root.userData.side;
          let f = F[side]; if (!f) { f = F[side] = mk(side); }
          if (!f.added || !f.body.parent) { C.scene.add(f.body); C.scene.add(f.legs); f.added = true; }
          if (f.body.count >= CAP) continue;
          root.updateWorldMatrix(true, false); _m.copy(root.matrixWorld);
          f.body.setMatrixAt(f.body.count++, _m);
          const u = root.userData;
          _l.makeRotationX(u.legL ? u.legL.rotation.x : 0).setPosition(-0.1, 0.92, 0); f.legs.setMatrixAt(f.legs.count++, _r.multiplyMatrices(_m, _l));
          _l.makeRotationX(u.legR ? u.legR.rotation.x : 0).setPosition(0.1, 0.92, 0); f.legs.setMatrixAt(f.legs.count++, _r.multiplyMatrices(_m, _l));
        }
        for (const k of ["ally", "enemy"]) if (F[k]) { F[k].body.instanceMatrix.needsUpdate = true; F[k].legs.instanceMatrix.needsUpdate = true; }
      },
      get size() { return set.size; }
    };
  })();
  function trooper(side = "enemy") {
    const root = new THREE.Group();
    const legL = new THREE.Object3D(), legR = new THREE.Object3D(), badge = new THREE.Object3D();
    root.add(legL, legR, badge);
    const flash = new THREE.Mesh(diaGeo, M.burnCore); flash.scale.set(0.12, 0.12, 0.3); flash.position.set(0.1, 1.22, 1.2); flash.visible = false; root.add(flash);
    root.userData = { legL, legR, badge, flash };
    CROWD.add(root, side);
    return root;
  }

  // ================================================================== AIR DEFENCE (allied)
  function samBattery() { // truck-trailer SAM launcher + phased-array radar — "BS-104 'Brine Shield'"
    const root = new THREE.Group(), TAN = 0x6b7550, DK = 0x24282b, B = Builder().use("armor");
    // sandbag berm
    for (let k = 0; k < 14; k++) { const a = PI * 0.35 + k / 13 * PI * 1.3; B.box(Math.sin(a) * 9, 0.45, Math.cos(a) * 9, 2.6, 0.9, 1.1, 0x9c8a62, 0, a, 0, 0.3); B.box(Math.sin(a) * 9, 1.15, Math.cos(a) * 9, 2.3, 0.5, 0.95, 0x8c7b55, 0, a, 0, 0.22); }
    // launcher semitrailer & tractor
    B.box(2.2, 1.3, 0, 2.5, 0.35, 8.5, TAN); for (const s of [-1, 1]) for (const z of [-3.2, -2.0]) { B.use("rubber"); B.cylX(2.2 + s * 1.15, 0.55, z, 0.55, 0.4, 0x151617); B.use("armor"); }
    B.box(2.2, 1.7, 5.2, 2.5, 1.7, 2.4, TAN); B.use("glass"); B.box(2.2, 2.2, 6.42, 2.0, 0.6, 0.05, 0x0d1a26, 0, 0, 0, 0); B.use("rubber"); for (const s of [-1, 1]) for (const z of [5.4, 3.6]) B.cylX(2.2 + s * 1.15, 0.55, z, 0.55, 0.4, 0x151617);
    // radar trailer
    B.use("armor"); B.box(-4.2, 1.2, 0, 2.4, 0.35, 5.2, TAN); for (const s of [-1, 1]) { B.use("rubber"); B.cylX(-4.2 + s * 1.1, 0.55, -1.4, 0.55, 0.4, 0x151617); B.use("armor"); }
    B.box(-4.2, 0.9, -5.5, 2.2, 1.6, 2.2, 0x55603f); B.cyl(-4.2, 2.3, -5.5, 0.08, 2.2, DK);
    B.build(root, 300);
    const launcher = new THREE.Group(); launcher.position.set(2.2, 1.5, -0.5); root.add(launcher);
    const L = Builder().use("armor"); L.cyl(0, 0.2, 0, 1.0, 0.4, TAN);
    const el = 0.66; for (const sx of [-0.62, 0.62]) for (const sy of [1.1, 2.0]) { L.box(sx, sy + Math.sin(el) * 1.4, 0.4 + Math.cos(el) * 1.4, 1.15, 0.85, 5.6, TAN, -el, 0, 0, 0.06); L.use("paint"); L.box(sx, sy + Math.sin(el) * 4.2, 0.4 + Math.cos(el) * 4.2, 1.0, 0.75, 0.06, 0x111316, -el, 0, 0, 0); L.use("armor"); }
    L.box(0, 1.0, -1.0, 1.3, 1.4, 1.0, 0x55603f); L.build(launcher);
    const radar = new THREE.Group(); radar.position.set(-4.2, 1.5, 0.6); root.add(radar);
    const R = Builder().use("armor"); R.box(0, 1.4, 0, 2.6, 2.6, 0.5, TAN, -0.45, 0, 0, 0.08); R.use("paint"); R.oct(0, 1.45, 0.3, 1.0, 0.06, 0x2c3540, HP - 0.45); R.box(0, 0.2, -0.6, 1.4, 0.6, 1.2, 0x55603f); R.build(radar);
    decal(root, cachedMat("bsname", () => decalMat(textTex("BRINE SHIELD", { w: 512, h: 96, col: "#fde047", font: 64 }))), 3.47, 1.7, 5.2, 1.9, 0.36, 0, HP, 0);
    const led = navLight(root, M.navG, -4.2, 3.5, -5.5, 0.18, 1.0);
    register(root, { kind: "ground", smokeAt: [[2, 2, 0]], lights: [led] });
    return { root, launcher, radar };
  }
  function aaGun() { // twin-cannon self-propelled anti-aircraft gun — "Gherkin-35 SPAAG"
    const root = new THREE.Group(), G1 = 0x5b6a3e, B = Builder().use("armor");
    B.prism([[-1.6, -3.3], [1.6, -3.3], [1.6, 2.6], [1.3, 3.4], [-1.3, 3.4], [-1.6, 2.6]], 0.75, 0.85, G1, 0.98, 0.97);
    for (const s of [-1, 1]) runningGear(B, 6, -2.6, 2.4, s * 1.4, 0.36, 0x30352a);
    B.build(root, 240);
    const turret = new THREE.Group(); turret.position.set(0, 1.6, -0.3); root.add(turret);
    const T = Builder().use("armor"); T.prism([[-1.3, -1.6], [1.3, -1.6], [1.3, 1.2], [0.8, 1.7], [-0.8, 1.7], [-1.3, 1.2]], 0, 1.2, G1, 0.9, 0.9);
    T.box(0, 1.6, -0.8, 0.8, 0.12, 1.6, 0x3a4048); T.oct(0, 1.75, -0.8, 0.5, 0.08, 0x3a4048);
    const guns = new THREE.Group(); guns.position.set(0, 0.75, 0.3); turret.add(guns);
    const Gb = Builder().use("steel"); for (const s of [-1, 1]) { Gb.box(s * 1.55, 0, 0, 0.5, 0.6, 1.6, G1); Gb.cylZ(s * 1.55, 0.05, 2.4, 0.07, 3.2, 0x2a2b26); Gb.cylZ(s * 1.55, 0.05, 3.9, 0.1, 0.3, 0x1f2328); } Gb.build(guns);
    T.build(turret);
    for (const s of [-1, 1]) decal(turret, insig("pickle"), s * 1.25, 0.6, -0.4, 0.6, 0.6, 0, s * HP, 0);
    register(root, { kind: "ground", smokeAt: [[0, 2.4, 0]] });
    root.userData = Object.assign(root.userData, { turret, guns });
    return root;
  }

  // ------------------------------------------------------------------ install ticker once
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) { if (prevTick) prevTick(dt); try { tick(dt); } catch (e) { if (!FX.err) { FX.err = 1; console.warn("[dgm-real-models] fx", e); } } };

  const kit = {
    allyDestroyer, tomatoDestroyer, tomatoFrigate, tomatoCarrier, tomatoSub, tomatoDockShip, tomatoHovercraft,
    fighter, fighterLo, bomber, attackHeli, heavyHeli, tomatoTank, allyTank, tomatoAPC, trooper, samBattery, aaGun,
    M, TX, CROWD, FX, tick,
    // builder internals for add-on modules (dgm-supercarrier.js, dgm-invasion-epic.js)
    lib: { Builder, GEO, MX, UVS, shipHull, mergeParts, boxUV, decal, decalMat, textTex, cachedMat, plane, prism, loft, ell, fuseSec, rod, disc, edgeBox, oriM, ciws, navalGun, quadLauncher, funnel, navLight, register, wakeFX, fires, railMesh, deckRails, FIGHTERS, fighterParts, wingGeo, finGeo, flag, insig, mkTex, cv, noise, rotor, canopyGeo, shipRadar }
  };
  C.__realKit = kit;
  return kit;
}

// Swap the realistic builders into the shared enemy kit (same userData contracts).
export function upgradeKit(EK, C) {
  if (EK.__upgraded) return EK;
  const R = makeRealKit(C);
  EK.__legacy = Object.assign({}, EK);
  Object.assign(EK, {
    tankT90: () => R.tomatoTank(),
    apcBTR82: () => R.tomatoAPC(),
    trooperRu: () => R.trooper("enemy"),
    landingCraft: () => R.tomatoHovercraft(String(700 + Math.floor(Math.random() * 90))),
    su35: () => R.fighter("flanker"),
    su57: () => R.fighter("stealthT"),
    tu160: () => R.bomber(),
    sovremenny: (n) => R.tomatoDestroyer(n),
    typhoon: () => R.tomatoSub(),
    ketchupov: () => R.tomatoCarrier(),
    patriotBattery: () => R.samBattery(),
    allyF14: () => R.fighter("tomcat"),
    allyF22: () => R.fighter("raptor"),
    ka52: () => R.attackHeli(),
    mi26: () => R.heavyHeli(),
    real: R
  });
  EK.__upgraded = true;
  return EK;
}
