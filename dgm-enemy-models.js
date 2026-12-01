// =====================================================================
// DILLY GONE MAD — HIGH-DETAIL ENEMY FORCE MODELS (shared kit)
//  Used by dgm-battle.js (Invasion Mode) and dgm-piss-nuke.js (Operation Last Light storyline).
//  Lofted/extruded silhouettes + procedural camo, hull & deck textures:
//   TR-90 Pomodoro, TBR-82, Rattomato infantry, Salsa landing craft,
//   Tk-35 Flankenstein, Tk-57 Phantomato, Saucepan DDG, Octomato-class TMK-28,
//   Admiral Ketchupov TCV-063 and TSA-3 "Tomato-SAM" batteries.
// =====================================================================
const REAL_MOD = await import("./dgm-real-models.js" + new URL(import.meta.url).search); // realistic model upgrade (dgm-real-models.js)
export function makeEnemyKit(C) {
  if (C.__enemyKit) return C.__enemyKit;
  const { THREE, MX, G, merge } = C;
  const PI = Math.PI, HP = PI / 2;

  // ------------------------------------------------------------ geometry
  // Loft closed rings ([x,y,z] arrays, equal length) into a faceted hull.
  function loft(rings, capA = true, capB = true) {
    const pos = [];
    const cen = rings.map((r) => r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length, a[2] + p[2] / r.length], [0, 0, 0]));
    const tri = (a, b, c, o) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const ox = (a[0] + b[0] + c[0]) / 3 - o[0], oy = (a[1] + b[1] + c[1]) / 3 - o[1], oz = (a[2] + b[2] + c[2]) / 3 - o[2];
      const L = nx * ox + ny * oy + nz * oz < 0 ? [a, c, b] : [a, b, c];
      for (const p of L) pos.push(p[0], p[1], p[2]);
    };
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], B = rings[i + 1], n = A.length;
      const o = [(cen[i][0] + cen[i + 1][0]) / 2, (cen[i][1] + cen[i + 1][1]) / 2, (cen[i][2] + cen[i + 1][2]) / 2];
      for (let j = 0; j < n; j++) { const k = (j + 1) % n; tri(A[j], A[k], B[k], o); tri(A[j], B[k], B[j], o); }
    }
    const cap = (k, adj) => { const R = rings[k], c = cen[k], o = cen[adj]; const far = [c[0] * 2 - o[0], c[1] * 2 - o[1], c[2] * 2 - o[2]]; void far; for (let j = 0; j < R.length; j++) tri(c, R[j], R[(j + 1) % R.length], o); };
    if (capA) cap(0, 1); if (capB) cap(rings.length - 1, rings.length - 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push((pos[i + 2] + pos[i] * 0.6) * 0.12, (pos[i + 1] + pos[i] * 0.4) * 0.12);
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }
  const ringZ = (z, pts, cy = 0) => pts.map(([x, y]) => [x, y + cy, z]);
  // 8-pt chined section (stealth/flanker fuselage)
  const chine = (z, w, yt, yc, yb, cy = 0) => ringZ(z, [[0, yt], [w * 0.5, yt * 0.8], [w, yc], [w * 0.6, yb * 0.7], [0, yb], [-w * 0.6, yb * 0.7], [-w, yc], [-w * 0.5, yt * 0.8]], cy);
  // round/elliptic section
  const ell = (z, rx, ry, cy = 0, n = 14, cx = 0) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * PI * 2; p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, z]); } return p; };
  // ship hull section: flared deck edge, rounded bilge, keel
  const hullSec = (z, hw, deckY, keelY, flare = 1.08) => ringZ(z, [[-hw * flare, deckY], [hw * flare, deckY], [hw, deckY * 0.45 + keelY * 0.55], [hw * 0.82, keelY * 0.85], [hw * 0.3, keelY], [-hw * 0.3, keelY], [-hw * 0.82, keelY * 0.85], [-hw, deckY * 0.45 + keelY * 0.55]]);
  // hexagonal armor section (tank hulls)
  const hex6 = (z, hw, yTop, yMid, hwL, yBot, hwT = hw) => ringZ(z, [[-hwT, yTop], [hwT, yTop], [hw, yMid], [hwL, yBot], [-hwL, yBot], [-hw, yMid]]);
  // diamond-airfoil wing panel between root & tip chord (x span station)
  function wing(root, tip) {
    const r = (s) => { const zm = s.zLE + (s.zTE - s.zLE) * 0.42; return [[s.x, s.y, s.zLE], [s.x, s.y + s.t / 2, zm], [s.x, s.y, s.zTE], [s.x, s.y - s.t / 2, zm]]; };
    return loft([r(root), r(tip)]);
  }
  // vertical fin in local (y = span) space
  function fin(h0, h1, zLE0, zTE0, zLE1, zTE1, t0 = 0.2, t1 = 0.06) {
    const r = (y, zLE, zTE, t) => { const zm = zLE + (zTE - zLE) * 0.42; return [[0, y, zLE], [t / 2, y, zm], [0, y, zTE], [-t / 2, y, zm]]; };
    return loft([r(h0, zLE0, zTE0, t0), r(h1, zLE1, zTE1, t1)]);
  }
  const P = (g, m, c) => [g, m, c];
  const box = (x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) => [G.box, MX(x, y, z, rx, ry, rz, w, h, d), c];
  const cyl = (x, y, z, r, h, c, rx = 0, ry = 0, rz = 0, r2 = r) => [G.cyl, MX(x, y, z, rx, ry, rz, r, h, r2), c];
  const cylZ = (x, y, z, r, len, c) => cyl(x, y, z, r, len, c, HP);
  const cylX = (x, y, z, r, len, c) => cyl(x, y, z, r, len, c, 0, 0, HP);
  const sph = (x, y, z, rx, ry, rz, c) => [G.sph, MX(x, y, z, 0, 0, 0, rx, ry, rz), c];
  const cone = (x, y, z, r, h, c, rx = 0, ry = 0, rz = 0) => [G.cone, MX(x, y, z, rx, ry, rz, r, h, r), c];
  const mesh = (parts, mat, parent, shadow = true) => { const m = new THREE.Mesh(merge(parts), mat); m.castShadow = shadow; m.receiveShadow = shadow; if (parent) parent.add(m); return m; };

  // ------------------------------------------------------------ textures
  const cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
  const tex = (c, rep = true) => { const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const grime = (x, w, h, n, a = 0.08) => { for (let i = 0; i < n; i++) { const v = Math.random() * a * 2 - a; x.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } };
  // Tomatograd digital "Tsifra" pixel camo — greyscale-ish so vertex colours tint it
  const digiCamo = (() => {
    const [c, x] = cv(256, 256); x.fillStyle = "#c9c9b8"; x.fillRect(0, 0, 256, 256);
    const cols = ["#9c9c86", "#7a7c66", "#5a5c4c", "#e0dccb"];
    for (let k = 0; k < cols.length; k++) { x.fillStyle = cols[k]; for (let i = 0; i < 70; i++) { let px = Math.random() * 256 | 0, py = Math.random() * 256 | 0; for (let s = 0; s < 9; s++) { x.fillRect(px & ~7, py & ~7, 8 + (Math.random() < 0.5 ? 8 : 0), 8); px += (Math.random() * 3 - 1 | 0) * 8; py += (Math.random() * 3 - 1 | 0) * 8; } } }
    grime(x, 256, 256, 7000, 0.07);
    for (let i = 0; i < 26; i++) { x.fillStyle = "rgba(60,40,20,0.12)"; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 10 + Math.random() * 30); } // rust streaks
    return tex(c);
  })();
  // Flankenstein / Phantomato splinter camo (light, tinted by vertex colour)
  const splinter = (() => {
    const [c, x] = cv(512, 512); x.fillStyle = "#d8dde2"; x.fillRect(0, 0, 512, 512);
    const cols = ["#aab3bd", "#8a95a2", "#6d7885", "#c4ccd4"];
    for (let i = 0; i < 70; i++) { x.fillStyle = cols[i % 4]; x.beginPath(); const cx = Math.random() * 512, cy = Math.random() * 512; x.moveTo(cx, cy); for (let k = 0; k < 3; k++) x.lineTo(cx + (Math.random() - 0.5) * 220, cy + (Math.random() - 0.5) * 160); x.closePath(); x.fill(); }
    x.strokeStyle = "rgba(20,24,30,0.28)"; x.lineWidth = 1.2; // panel lines
    for (let i = 0; i < 40; i++) { const px = Math.random() * 512, py = Math.random() * 512; x.strokeRect(px, py, 30 + Math.random() * 90, 20 + Math.random() * 60); }
    x.fillStyle = "rgba(20,24,30,0.3)"; for (let i = 0; i < 600; i++) x.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5); // rivets
    grime(x, 512, 512, 6000, 0.05);
    return tex(c);
  })();
  // Steel hull plating with weld seams & rust drips (naval)
  const hullTex = (() => {
    const [c, x] = cv(512, 256); x.fillStyle = "#d4d6d8"; x.fillRect(0, 0, 512, 256);
    x.strokeStyle = "rgba(40,44,50,0.35)"; x.lineWidth = 1.5;
    for (let px = 0; px < 512; px += 64) { x.beginPath(); x.moveTo(px, 0); x.lineTo(px, 256); x.stroke(); }
    for (let py = 0; py < 256; py += 42) { x.beginPath(); x.moveTo(0, py); x.lineTo(512, py); x.stroke(); }
    for (let i = 0; i < 70; i++) { const g = x.createLinearGradient(0, 0, 0, 40); g.addColorStop(0, "rgba(110,60,30,0.32)"); g.addColorStop(1, "rgba(110,60,30,0)"); x.fillStyle = g; const px = Math.random() * 512, py = Math.random() * 256; x.save(); x.translate(px, py); x.fillRect(0, 0, 2 + Math.random() * 3, 20 + Math.random() * 40); x.restore(); }
    grime(x, 512, 256, 9000, 0.06);
    return tex(c);
  })();
  // Anechoic rubber tiles (submarine)
  const tileTex = (() => {
    const [c, x] = cv(256, 256); x.fillStyle = "#cfcfcf"; x.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 16) for (let px = 0; px < 256; px += 16) { const v = 190 + Math.random() * 50 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(px + 1, py + 1, 14, 14); if (Math.random() < 0.04) { x.fillStyle = "#555"; x.fillRect(px + 1, py + 1, 14, 14); } }
    return tex(c);
  })();
  digiCamo.repeat.set(1.2, 1.2); splinter.repeat.set(0.35, 0.35); hullTex.repeat.set(0.18, 0.4); tileTex.repeat.set(1.6, 1.6);

  // ------------------------------------------------------------ materials (vertexColors tint the maps)
  const M = {
    camo: new THREE.MeshStandardMaterial({ vertexColors: true, map: digiCamo, roughness: 0.82, metalness: 0.18 }),
    plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.35 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.78 }),
    rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.02 }),
    air: new THREE.MeshPhysicalMaterial({ vertexColors: true, map: splinter, roughness: 0.48, metalness: 0.32, clearcoat: 0.25, clearcoatRoughness: 0.4 }),
    hull: new THREE.MeshStandardMaterial({ vertexColors: true, map: hullTex, roughness: 0.7, metalness: 0.3 }),
    tile: new THREE.MeshStandardMaterial({ vertexColors: true, map: tileTex, roughness: 0.92, metalness: 0.05 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1620, roughness: 0.05, metalness: 0.6, clearcoat: 1 }),
    canopy: new THREE.MeshPhysicalMaterial({ color: 0x86a9c0, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.42, clearcoat: 1 }),
    gold: new THREE.MeshPhysicalMaterial({ color: 0xd8a640, roughness: 0.06, metalness: 0.92, transparent: true, opacity: 0.82, clearcoat: 1, emissive: 0x3a2205, emissiveIntensity: 0.4 }),
    red: new THREE.MeshBasicMaterial({ color: 0xff2424, toneMapped: false }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false }),
    burnCore: new THREE.MeshBasicMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    burn: new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    beam: new THREE.MeshBasicMaterial({ color: 0xff2b2b, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  };
  // decal helpers
  const starTex = (() => { const [c, x] = cv(128, 128); const st = (r, col) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2 - HP, rr = i % 2 ? r * 0.4 : r; x.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr); } x.closePath(); x.fill(); }; st(58, "#f8fafc"); st(50, "#dc2626"); return tex(c, false); })();
  const starMat = new THREE.MeshBasicMaterial({ map: starTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const textMat = (txt, col = "#f8fafc", w = 256, h = 128, font = 96, outline = "#111") => {
    const [c, x] = cv(w, h); x.textAlign = "center"; x.textBaseline = "middle"; x.font = `900 ${font}px 'Barlow Condensed', Impact, sans-serif`;
    x.lineWidth = 6; x.strokeStyle = outline; x.strokeText(txt, w / 2, h / 2); x.fillStyle = col; x.fillText(txt, w / 2, h / 2);
    return new THREE.MeshBasicMaterial({ map: tex(c, false), transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  };
  const decal = (mat, parent, x, y, z, w, h, rx = 0, ry = 0, rz = 0) => { const d = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); d.position.set(x, y, z); d.rotation.set(rx, ry, rz); parent.add(d); return d; };
  const badgeMesh = (parent, y, r) => { const b = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), M.red); b.position.set(0, y, 0); parent.add(b); return b; };

  // =================================================================== GROUND
  const OLIVE = 0x6f7a52, OLIVE_DK = 0x515b3c, ERA = 0x7c8658, DARK = 0x1c1f22, STEEL = 0x50555a, RUST = 0x6e4a2c;

  function tankT90() {
    const root = new THREE.Group();
    const hp = [
      // lofted hull: sharp glacis wedge, sponsons, sloped rear
      P(loft([hex6(-3.7, 1.74, 1.5, 1.1, 1.5, 0.48, 1.6), hex6(-3.3, 1.8, 1.62, 1.12, 1.55, 0.42, 1.72), hex6(2.4, 1.8, 1.62, 1.12, 1.55, 0.42, 1.72), hex6(3.75, 1.74, 1.08, 0.86, 1.45, 0.6, 1.6)]), null, OLIVE),
      // ERA bricks on glacis (Relikt) — 2 staggered rows
    ];
    for (let r = 0; r < 2; r++) for (let i = -3; i <= 3; i++) hp.push(box(i * 0.44, 1.5 - r * 0.24, 2.95 + r * 0.38, 0.4, 0.12, 0.34, ERA, 0.42));
    for (const s of [-1, 1]) {
      // side ERA skirt panels + rubber flaps
      for (let i = 0; i < 6; i++) hp.push(box(s * 1.86, 1.08, 3.0 - i * 0.62, 0.16, 0.5, 0.58, i % 2 ? ERA : OLIVE_DK, 0, 0, -s * 0.06));
      hp.push(box(s * 1.84, 0.98, -1.3, 0.08, 0.6, 3.6, OLIVE_DK));
      hp.push(box(s * 1.84, 0.62, 0.3, 0.06, 0.2, 7.0, DARK));
      // full ground-contact track loop (bottom run on ground, sloped front/rear climbs, upper return run, grouser links)
      hp.push(box(s * 1.45, 0.08, -0.05, 0.66, 0.12, 5.7, DARK), box(s * 1.45, 1.12, -0.02, 0.66, 0.08, 6.7, DARK));
      hp.push(box(s * 1.45, 0.44, 3.1, 0.66, 0.11, 1.05, DARK, -0.78), box(s * 1.45, 0.46, -3.12, 0.66, 0.11, 1.12, DARK, 0.78));
      for (let k = 0; k < 22; k++) hp.push(box(s * 1.45, 0.04, -2.75 + k * 0.26, 0.7, 0.07, 0.11, 0x2d2f30));
      // 6 large Tomatograd road wheels w/ hubs, rear drive sprocket & front idler
      for (let i = 0; i < 6; i++) { const z = -2.55 + i * 1.01; hp.push(cylX(s * 1.45, 0.50, z, 0.40, 0.52, 0x222620), cylX(s * 1.72, 0.50, z, 0.22, 0.08, STEEL), cylX(s * 1.76, 0.50, z, 0.08, 0.06, DARK)); }
      hp.push(cylX(s * 1.45, 0.86, -3.45, 0.38, 0.56, STEEL), cylX(s * 1.45, 0.82, 3.42, 0.34, 0.52, 0x2a2e27));
      for (let k = 0; k < 10; k++) { const a = k / 10 * PI * 2; hp.push(box(s * 1.45, 0.86 + Math.cos(a) * 0.40, -3.45 + Math.sin(a) * 0.40, 0.6, 0.08, 0.08, DARK)); }
      // headlights w/ armored brush guards + mud flaps + rear external fuel drums & mounting straps
      hp.push(box(s * 1.32, 1.56, 3.55, 0.26, 0.18, 0.14, DARK), box(s * 1.32, 1.56, 3.63, 0.16, 0.10, 0.04, 0xfef3c7), box(s * 1.32, 1.67, 3.58, 0.32, 0.03, 0.24, STEEL));
      hp.push(box(s * 1.4, 1.12, -3.85, 0.5, 0.5, 0.06, DARK), box(s * 1.42, 1.48, -3.76, 0.18, 0.10, 0.05, 0xdc2626));
      hp.push(cylX(s * 0.72, 1.78, -3.85, 0.32, 1.12, RUST), box(s * 0.44, 1.78, -3.85, 0.05, 0.68, 0.68, DARK), box(s * 1.0, 1.78, -3.85, 0.05, 0.68, 0.68, DARK));
    }
    // rear engine grille + exhaust, driver hatch, unditching log, tow cables
    for (let i = 0; i < 8; i++) hp.push(box(0, 1.66, -2.1 - i * 0.18, 2.6, 0.05, 0.08, DARK));
    hp.push(box(-1.45, 1.4, -3.62, 0.6, 0.3, 0.1, 0x111111), cyl(0, 1.66, 2.55, 0.34, 0.08, OLIVE_DK), box(0, 1.72, 2.92, 0.5, 0.1, 0.1, 0x0e1418));
    hp.push(cylX(0, 1.72, -3.4, 0.16, 3.0, 0x6b4a2a));
    for (const s of [-1, 1]) hp.push(cylZ(s * 1.1, 1.66, 0.2, 0.04, 4.6, 0x3a3a35));
    mesh(hp, M.camo, root);

    // ---- turret: faceted cast/welded wedge with Relikt arrowhead ERA
    const turret = new THREE.Group(); turret.position.set(0, 1.74, 0.1); root.add(turret);
    const tp = [
      P(loft([hex6(-2.2, 1.25, 0.72, 0.4, 1.35, 0.0, 1.05), hex6(-1.2, 1.55, 0.8, 0.45, 1.6, 0.0, 1.25), hex6(0.7, 1.55, 0.78, 0.44, 1.6, 0.0, 1.2), hex6(1.55, 0.7, 0.62, 0.36, 0.95, 0.04, 0.55)]), null, OLIVE),
      cyl(0, 0.05, 0, 1.3, 0.16, DARK)
    ];
    for (const s of [-1, 1]) {
      // arrowhead ERA wedges: 3 stacked faceted blocks per cheek
      for (let k = 0; k < 3; k++) tp.push(box(s * (0.62 + k * 0.32), 0.42 + k * 0.04, 1.65 - k * 0.42, 0.72, 0.42, 0.42, ERA, 0, s * 0.62, 0));
      for (let k = 0; k < 4; k++) tp.push(box(s * 1.42, 0.5, 0.6 - k * 0.5, 0.18, 0.46, 0.46, ERA, 0, 0, -s * 0.12)); // side ERA
      // Tucha 3+3 smoke dischargers
      for (let k = 0; k < 4; k++) tp.push(cyl(s * (1.2 + k * 0.1), 0.95, 0.8 - k * 0.25, 0.07, 0.42, OLIVE_DK, 0.9, 0, -s * 0.4));
      // Shtomato IR dazzler armored housings + hinged shutters (glowing crimson eyes added separately)
      tp.push(box(s * 0.78, 0.58, 1.72, 0.42, 0.34, 0.34, DARK), box(s * 0.78, 0.78, 1.78, 0.44, 0.05, 0.24, OLIVE_DK, -0.35));
    }
    // rear bustle stowage cage, Sosna-U thermal sight, commander RWS w/ Kord 12.7mm MG, twin whip antennas
    tp.push(box(0, 0.5, -2.45, 2.3, 0.62, 0.7, OLIVE_DK));
    for (let k = 0; k < 4; k++) tp.push(box(-0.9 + k * 0.6, 0.5, -2.85, 0.5, 0.48, 0.1, k % 2 ? 0x8a7d5a : OLIVE_DK));
    tp.push(box(-0.62, 1.0, 0.5, 0.52, 0.42, 0.62, OLIVE_DK), box(-0.62, 1.0, 0.82, 0.32, 0.24, 0.04, 0x0b1620));
    tp.push(cyl(0.55, 0.94, -0.35, 0.38, 0.22, OLIVE_DK), box(0.55, 1.22, -0.25, 0.3, 0.26, 0.56, STEEL));
    tp.push(cylZ(0.55, 1.28, 0.45, 0.04, 1.3, DARK), box(0.55, 1.2, 0.05, 0.14, 0.16, 0.3, DARK));
    for (const s of [-1, 1]) tp.push(cyl(s * 0.9, 1.4, -1.9, 0.015, 2.0, DARK));
    // 125mm 2A46M-5: mantlet, thermal sleeve bands, bore evacuator, muzzle reference sensor
    tp.push(box(0, 0.48, 1.85, 0.7, 0.5, 0.5, OLIVE_DK));
    tp.push(cylZ(0, 0.48, 4.3, 0.12, 4.9, OLIVE), cylZ(0, 0.48, 3.25, 0.19, 0.9, OLIVE_DK), cylZ(0, 0.48, 6.75, 0.14, 0.2, DARK), box(0, 0.68, 6.6, 0.1, 0.1, 0.18, DARK));
    for (const z of [2.5, 4.2, 5.2, 6.1]) tp.push(cylZ(0, 0.48, z, 0.135, 0.07, DARK));
    mesh(tp, M.camo, turret);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), M.red); e.position.set(s * 0.78, 0.58, 1.90); turret.add(e); }
    for (const s of [-1, 1]) {
      decal(starMat, turret, s * 1.54, 0.52, -0.45, 0.52, 0.52, 0, s * HP, 0);
      decal(textMat("412", "#f8fafc", 160, 96, 78, "#111"), turret, s * 1.48, 0.52, -1.45, 0.85, 0.46, 0, s * HP, 0);
    }
    const badge = badgeMesh(root, 4.4, 0.55);
    root.userData = { turret, badge };
    return root;
  }

  function apcBTR82() {
    const root = new THREE.Group();
    // octagonal boat hull — chamfered upper & lower side plates, wedge bow, sloped rear
    const sec = (z, hw, top, bot, tw) => ringZ(z, [[-tw, top], [tw, top], [hw, top - 0.55], [hw, bot + 0.55], [hw * 0.72, bot], [-hw * 0.72, bot], [-hw, bot + 0.55], [-hw, top - 0.55]]);
    const hp = [P(loft([sec(-3.75, 1.3, 1.95, 0.55, 0.95), sec(-3.3, 1.45, 2.05, 0.45, 1.1), sec(2.2, 1.45, 2.05, 0.45, 1.1), sec(3.3, 1.35, 1.75, 0.6, 1.0), sec(3.95, 1.1, 1.15, 0.85, 0.85)]), null, OLIVE)];
    for (const s of [-1, 1]) {
      // raised wheel arches clearing the 8 treaded off-road tires + armored hubcaps
      for (const z of [-2.55, -1.2, 1.0, 2.35]) {
        hp.push(box(s * 1.46, 1.24, z, 0.24, 0.12, 1.34, OLIVE_DK));
        hp.push(cylX(s * 1.45, 0.58, z, 0.58, 0.44, 0x161718), cylX(s * 1.68, 0.58, z, 0.3, 0.05, STEEL), cylX(s * 1.71, 0.58, z, 0.11, 0.06, DARK));
        for (let k = 0; k < 12; k++) { const a = k / 12 * PI * 2; hp.push(box(s * 1.45, 0.58 + Math.cos(a) * 0.58, z + Math.sin(a) * 0.58, 0.46, 0.06, 0.1, 0x222324, a)); }
      }
      // firing ports, side crew door, grab rails, rear exhaust muffler, headlights + brush guards
      for (const z of [-1.9, -0.6, 0.6]) hp.push(box(s * 1.47, 1.62, z, 0.06, 0.16, 0.24, DARK));
      hp.push(box(s * 1.46, 1.24, -0.05, 0.05, 0.62, 0.9, OLIVE_DK), cylZ(s * 1.25, 2.02, -1.0, 0.03, 3.2, DARK));
      hp.push(box(s * 1.38, 1.78, -3.15, 0.28, 0.28, 0.92, 0x2a2a28));
      hp.push(box(s * 0.85, 1.34, 3.82, 0.22, 0.16, 0.08, 0xfff0c0), box(s * 0.85, 1.34, 3.90, 0.3, 0.24, 0.03, DARK));
    }
    // bow water-trim vane (folded), driver/commander armored windscreen shutters, roof hatches, stern water-jet
    hp.push(box(0, 1.25, 4.04, 2.0, 0.56, 0.08, OLIVE_DK, -0.55));
    for (const s of [-1, 1]) hp.push(box(s * 0.46, 1.96, 3.0, 0.62, 0.30, 0.06, 0x0f1418, -0.95), box(s * 0.46, 2.05, 3.12, 0.68, 0.06, 0.30, OLIVE_DK, -0.95));
    hp.push(cyl(-0.5, 2.1, 1.9, 0.3, 0.08, OLIVE_DK), cyl(0.5, 2.1, 1.9, 0.3, 0.08, OLIVE_DK), cyl(0, 0.78, -3.88, 0.3, 0.22, DARK, HP));
    for (let i = 0; i < 6; i++) hp.push(box(0, 2.07, -1.8 - i * 0.24, 1.6, 0.04, 0.08, DARK)); // engine deck grille
    // Vertical faceted BPPU 30mm autocannon turret + coax PKTM + thermal optics + 3+3 smoke dischargers + twin whip antennas
    const octY = (y, r, cz = 0.5) => { const pts = []; for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * PI * 2; pts.push([Math.cos(a) * r, y, cz + Math.sin(a) * r * 1.12]); } return pts; };
    hp.push(cyl(0, 2.12, 0.5, 0.86, 0.16, OLIVE_DK), P(loft([octY(2.16, 0.86, 0.5), octY(2.54, 0.78, 0.5), octY(2.86, 0.56, 0.48)]), null, OLIVE));
    hp.push(box(0, 2.52, 1.32, 0.54, 0.36, 0.34, OLIVE_DK)); // gun mantlet
    hp.push(cylZ(0.08, 2.56, 2.95, 0.045, 2.95, DARK), cylZ(0.08, 2.56, 1.68, 0.085, 0.52, OLIVE_DK), cylZ(0.08, 2.56, 4.44, 0.07, 0.22, STEEL)); // 30mm 2A72 + muzzle brake
    hp.push(cylZ(-0.18, 2.52, 1.72, 0.028, 0.88, DARK)); // coaxial PKTM
    hp.push(box(-0.46, 2.96, 0.65, 0.30, 0.24, 0.38, OLIVE_DK), box(-0.46, 2.96, 0.85, 0.20, 0.14, 0.03, 0x0b1620)); // TKN-4GA gunner optic
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) hp.push(cyl(s * (0.74 + k * 0.04), 2.72, 0.65 - k * 0.18, 0.055, 0.32, OLIVE_DK, 0.8, 0, -s * 0.5));
    for (const s of [-1, 1]) hp.push(cyl(s * 1.0, 3.3, -3.0, 0.015, 2.5, DARK));
    mesh(hp, M.camo, root);
    for (const s of [-1, 1]) decal(starMat, root, s * 1.48, 1.56, 1.65, 0.56, 0.56, 0, s * HP, 0);
    for (const s of [-1, 1]) decal(textMat("214", "#f8fafc", 160, 96, 82, "#111"), root, s * 1.48, 1.54, -1.45, 1.05, 0.52, 0, s * HP, 0);
    const badge = badgeMesh(root, 4.1, 0.48);
    root.userData = { badge };
    return root;
  }

  // Rattomato-kit infantry: plate carrier, helmet + goggles, AK-74M, articulated legs
  const TROOP_GEO = (() => {
    const BODY = 0x6b7255, VEST = 0x4b5238, SKIN = 0xd9a88a, BLK = 0x151617;
    const p = [
      box(0, 1.14, 0, 0.5, 0.62, 0.3, BODY), box(0, 1.16, 0.02, 0.56, 0.5, 0.38, VEST), // torso + plate carrier
      box(-0.14, 1.0, 0.22, 0.12, 0.16, 0.06, VEST), box(0, 1.0, 0.22, 0.12, 0.16, 0.06, VEST), box(0.14, 1.0, 0.22, 0.12, 0.16, 0.06, VEST), // mag pouches
      box(0, 1.2, -0.26, 0.44, 0.5, 0.2, 0x3e4430), box(0, 0.86, 0, 0.5, 0.1, 0.32, BLK), // backpack + belt
      cyl(0, 1.5, 0, 0.09, 0.1, SKIN), sph(0, 1.64, 0.01, 0.15, 0.17, 0.16, SKIN), // neck + head
      sph(0, 1.72, -0.01, 0.2, 0.15, 0.21, 0x4f553e), box(0, 1.66, 0.17, 0.26, 0.07, 0.04, 0x0b0f12), box(0, 1.8, 0.16, 0.08, 0.06, 0.06, BLK), // helmet, goggles, NVG mount
      // arms holding the rifle
      box(-0.3, 1.2, 0.12, 0.13, 0.13, 0.42, BODY, 0.3, 0.3), box(0.3, 1.2, 0.14, 0.13, 0.13, 0.42, BODY, 0.3, -0.3),
      box(-0.12, 1.06, 0.4, 0.12, 0.12, 0.3, BODY, -0.2, 0.6), box(0.12, 1.08, 0.36, 0.12, 0.12, 0.26, BODY, -0.2, -0.6),
      sph(-0.06, 1.05, 0.52, 0.06, 0.06, 0.06, BLK), sph(0.06, 1.08, 0.3, 0.06, 0.06, 0.06, BLK), // gloves
      // AK-74M: stock, receiver, banana mag, barrel, gas tube, red-dot
      box(0.04, 1.1, 0.15, 0.06, 0.12, 0.3, BLK), box(0.04, 1.12, 0.44, 0.07, 0.11, 0.36, 0x26282a), box(0.04, 1.0, 0.5, 0.05, 0.18, 0.08, 0x7a4a24, 0.35),
      cylZ(0.04, 1.13, 0.85, 0.018, 0.5, BLK), cylZ(0.04, 1.17, 0.72, 0.02, 0.3, 0x5a3a20), box(0.04, 1.2, 0.46, 0.04, 0.05, 0.08, BLK)
    ];
    return merge(p);
  })();
  const LEG_GEO = merge([box(0, -0.36, 0, 0.17, 0.64, 0.19, 0x6b7255), box(0, -0.32, 0.1, 0.16, 0.12, 0.04, 0x3e4430), box(0, -0.72, 0.04, 0.18, 0.12, 0.28, 0x151617)]);
  function trooperRu() {
    const root = new THREE.Group();
    const body = new THREE.Mesh(TROOP_GEO, M.camo); body.castShadow = true; root.add(body);
    const legL = new THREE.Mesh(LEG_GEO, M.camo); legL.position.set(-0.13, 0.8, 0); root.add(legL);
    const legR = new THREE.Mesh(LEG_GEO, M.camo); legR.position.set(0.13, 0.8, 0); root.add(legR);
    const flash = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 6, 1, true), M.burn); flash.rotation.x = HP; flash.position.set(0.04, 1.13, 1.2); flash.visible = false; root.add(flash);
    decal(starMat, root, 0.33, 1.26, 0.02, 0.16, 0.16, 0, HP, 0);
    const badge = badgeMesh(root, 2.45, 0.22);
    root.userData = { legL, legR, badge, flash };
    return root;
  }

  // =================================================================== LANDING CRAFT (Project 117-T "Salsa")
  function landingCraft() {
    const root = new THREE.Group();
    const GRY = 0x6b7480, GRY_DK = 0x4a525c, BOOT = 0x8a1f1f;
    // flared hull with sponson bow shoulders (lofted), ramp opening at +Z
    const hs = (z, hw, top, bot) => ringZ(z, [[-hw * 1.06, top], [hw * 1.06, top], [hw, top * 0.4], [hw * 0.86, bot], [-hw * 0.86, bot], [-hw, top * 0.4]]);
    const hp = [P(loft([hs(-9.9, 3.4, 1.6, -0.3), hs(-8.8, 3.9, 1.7, -0.6), hs(6.5, 3.95, 1.7, -0.6), hs(9.3, 3.7, 1.55, -0.1), hs(9.8, 3.5, 1.45, 0.3)]), null, GRY)];
    hp.push(P(loft([hs(-9.6, 3.55, 0.25, -0.35), hs(-8.8, 4.02, 0.25, -0.65), hs(6.5, 4.07, 0.25, -0.65), hs(9.3, 3.8, 0.25, -0.15)]), null, BOOT)); // boot topping
    for (const s of [-1, 1]) {
      // bulwarks, rub rails, railings
      hp.push(box(s * 3.55, 2.45, -0.4, 0.5, 1.6, 16.8, GRY_DK), box(s * 3.9, 1.55, 0, 0.18, 0.18, 19.2, 0x2a2e33));
      for (let z = -7.5; z <= 7.5; z += 1.5) hp.push(cyl(s * 3.45, 3.65, z, 0.04, 0.8, 0xc9ced4));
      hp.push(cylZ(s * 3.45, 4.05, 0, 0.04, 15.2, 0xc9ced4));
      // twin 14.5mm MG tubs with shields (fwd)
      hp.push(cyl(s * 2.6, 3.4, 6.6, 0.55, 0.6, GRY_DK), box(s * 2.6, 3.95, 7.0, 0.9, 0.6, 0.08, GRY), cylZ(s * 2.6, 3.85, 7.7, 0.06, 1.4, 0x1a1c1e));
      // life rings
      hp.push(cyl(s * 3.82, 2.6, -4.5, 0.36, 0.12, 0xf97316, 0, 0, HP));
      // stern ducted fans: shroud + rudders
      hp.push(cylZ(s * 2.0, 2.9, -9.6, 1.45, 1.2, GRY_DK), box(s * 2.0, 2.9, -10.4, 0.1, 2.4, 0.9, GRY));
    }
    // well-deck non-skid + cargo crates & barrels
    hp.push(box(0, 1.62, 0.2, 6.3, 0.12, 15.8, 0x2b3036));
    for (const [cx, cz] of [[-1.8, -2], [-1.8, 1], [1.6, -3.5], [1.9, -1]]) hp.push(box(cx, 2.1, cz, 1.2, 0.85, 1.4, 0x55603e), box(cx, 2.1, cz + 0.71, 1.0, 0.1, 0.02, 0xd6c27a));
    for (const [bx, bz] of [[0.2, -5], [0.9, -5.2], [0.5, -4.4]]) hp.push(cyl(bx, 2.1, bz, 0.32, 0.9, 0x3d5a2a));
    // starboard wheelhouse: sloped armoured glass, mast, nav radar post, searchlight
    hp.push(P(loft([ringZ(-8.6, [[0.6, 2.0], [3.4, 2.0], [3.4, 5.1], [0.9, 5.1]]), ringZ(-4.6, [[0.6, 2.0], [3.4, 2.0], [3.2, 4.5], [0.9, 4.5]])]), null, GRY));
    hp.push(box(2.1, 4.75, -4.75, 2.4, 0.5, 0.06, 0x0e1a24, -0.25), box(3.42, 4.6, -6.5, 0.04, 0.5, 2.6, 0x0e1a24));
    hp.push(cyl(2.1, 6.4, -6.8, 0.08, 2.8, 0xc9ced4), box(2.1, 7.0, -6.8, 1.2, 0.06, 0.06, 0xc9ced4), cyl(1.3, 5.35, -5.4, 0.18, 0.3, 0x222222, HP));
    mesh(hp, M.hull, root);
    // spinning fan rotors
    const fans = [];
    for (const s of [-1, 1]) { const f = new THREE.Group(); f.position.set(s * 2.0, 2.9, -9.6); root.add(f); mesh([cylZ(0, 0, 0, 0.3, 0.4, 0x222222), ...[0, 1, 2, 3, 4].map((k) => box(0, 0, 0, 0.18, 2.5, 0.08, 0x30353a, 0, 0, k / 5 * PI))], M.metal, f); fans.push(f); }
    const radar = new THREE.Group(); radar.position.set(2.1, 7.9, -6.8); root.add(radar); mesh([box(0, 0, 0, 1.6, 0.14, 0.3, 0x30353a), cyl(0, -0.2, 0, 0.06, 0.4, 0x30353a)], M.metal, radar);
    // hydraulic bow ramp: ribbed treads, flush side hinge struts, yellow hazard trim
    const ramp = new THREE.Group(); ramp.position.set(0, 1.5, 9.65); root.add(ramp);
    const rp = [box(0, 1.6, 0, 6.2, 3.2, 0.3, GRY_DK), box(0, 1.6, -0.18, 5.6, 2.8, 0.06, 0x3a4048)];
    for (let i = 0; i < 9; i++) rp.push(box(0, 0.3 + i * 0.33, -0.22, 5.4, 0.06, 0.08, 0x8a9098));
    rp.push(box(0, 3.1, 0.18, 6.0, 0.3, 0.06, 0xfacc15));
    for (const s of [-1, 1]) rp.push(box(s * 3.0, 1.6, 0.18, 0.12, 3.2, 0.06, 0xfacc15), cyl(s * 2.95, 1.6, -0.16, 0.08, 2.8, 0x9aa0a6));
    mesh(rp, M.hull, ramp);
    for (const s of [-1, 1]) decal(textMat(s > 0 ? "D-144" : "D-156", "#f8fafc", 256, 128, 92), root, s * 4.12, 1.0, 4.5, 3.0, 1.4, 0, s * HP, 0);
    for (const s of [-1, 1]) decal(starMat, root, s * 3.82, 2.6, 1.0, 1.1, 1.1, 0, s * HP, 0);
    const badge = badgeMesh(root, 9.0, 0.9);
    root.userData = { ramp, badge, fans, radar };
    return root;
  }

  // =================================================================== AIRCRAFT
  function afterburner(parent, x, y, z, r = 0.55, len = 4.6) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    const outer = new THREE.Mesh(new THREE.ConeGeometry(r, len, 12, 1, true), M.burn); outer.rotation.x = -HP; outer.position.z = -len / 2; g.add(outer);
    const core = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, len * 0.55, 10, 1, true), M.burnCore); core.rotation.x = -HP; core.position.z = -len * 0.28; g.add(core);
    for (let k = 1; k <= 3; k++) { const d = new THREE.Mesh(new THREE.SphereGeometry(r * (0.42 - k * 0.07), 8, 6), M.burnCore); d.position.z = -k * len * 0.2; g.add(d); } // Mach diamonds
    return g;
  }
  function missile(x, y, z, len, r, body = 0xf1f5f9, tip = 0x9ca3af) {
    return [cylZ(x, y, z, r, len, body), cone(x, y, z + len / 2 + r * 1.5, r, r * 3, tip, HP), box(x, y, z - len / 2 + 0.25, r * 5, 0.03, 0.4, body), box(x, y, z - len / 2 + 0.25, 0.03, r * 5, 0.4, body), cyl(x, y + r + 0.12, z, 0.06, 0.25, 0x5a6470)];
  }

  // Tk-35 Flankenstein: drooping nose, IRST, LERX, swept wings, twin canted fins, stinger, TR-77/TR-73
  function su35() {
    const root = new THREE.Group(); const af = new THREE.Group(); root.add(af);
    const B1 = 0x9fb3c6, B2 = 0x7f95ab, DK = 0x3d4652;
    const S = [[10.6, 0.04, 0.05, 0, -0.04, -0.35], [9.4, 0.42, 0.42, 0, -0.38, -0.22], [7.8, 0.72, 0.68, 0, -0.62, -0.08], [6.0, 0.86, 0.82, 0, -0.72, 0], [4.0, 1.0, 0.84, 0.05, -0.74, 0], [2.0, 2.2, 0.7, 0.05, -0.7, 0], [0, 2.7, 0.62, 0.02, -0.66, 0], [-3.0, 2.7, 0.56, 0.0, -0.62, 0], [-5.4, 2.1, 0.46, 0.0, -0.5, 0], [-7.0, 1.5, 0.36, 0.0, -0.4, 0]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb, cy]) => chine(z, w, yt, yc, yb, cy))), null, B1)];
    p.push(P(loft([ell(10.0, 0.06, 0.06, -0.33, 10), ell(10.8, 0.02, 0.02, -0.36, 10)]), null, DK), cylZ(0, -0.36, 11.4, 0.02, 1.4, DK)); // radome tip + pitot
    p.push(P(loft([ell(-5.4, 0.42, 0.3, 0.05, 10), ell(-9.4, 0.3, 0.22, 0.05, 10)]), null, B2)); // tail stinger
    for (const s of [-1, 1]) {
      // box intakes + long nacelles + nozzles
      p.push(P(loft([ringZ(3.0, [[s * 0.55, -0.55], [s * 1.55, -0.55], [s * 1.55, -1.45], [s * 0.55, -1.45]]), ringZ(-2.0, [[s * 0.55, -0.5], [s * 1.6, -0.5], [s * 1.6, -1.5], [s * 0.55, -1.5]]), ringZ(-6.6, [[s * 0.75, -0.3], [s * 1.55, -0.3], [s * 1.55, -1.2], [s * 0.75, -1.2]])]), null, B2));
      p.push(box(s * 1.05, -1.0, 3.02, 0.9, 0.8, 0.04, 0x0a0b0c));
      p.push(P(loft([ell(-6.5, 0.56, 0.56, -0.75, 14, s * 1.15), ell(-7.6, 0.5, 0.5, -0.75, 14, s * 1.15)], false, false), null, 0x7a6a58), cylZ(s * 1.15, -0.75, -7.62, 0.38, 0.04, 0x1a120c));
      // wings, blended LERX (sweeping seamlessly from cockpit cheeks into wing root), tailplanes
      p.push(P(wing({ x: s * 1.8, y: -0.05, zLE: 2.4, zTE: -3.8, t: 0.3 }, { x: s * 7.4, y: -0.12, zLE: -2.6, zTE: -4.2, t: 0.07 }), null, B1));
      p.push(P(wing({ x: s * 0.72, y: -0.06, zLE: 5.8, zTE: 1.4, t: 0.14 }, { x: s * 2.05, y: -0.06, zLE: 2.5, zTE: -0.6, t: 0.12 }), null, B2));
      p.push(P(wing({ x: s * 1.7, y: -0.5, zLE: -5.2, zTE: -7.6, t: 0.14 }, { x: s * 4.6, y: -0.5, zLE: -7.0, zTE: -8.0, t: 0.05 }), null, B1));
      p.push(box(s * 7.45, -0.12, -3.2, 0.12, 0.12, 1.6, 0xd6dbe0)); // wingtip ECM pod
      // metallic titanium burnished rear heat shield around engine nacelles
      p.push(box(s * 1.15, -0.12, -5.6, 1.05, 0.08, 2.2, 0x8f8374));
      // underwing TR-77 & TR-73 missiles
      p.push(...missile(s * 4.2, -0.6, -1.4, 3.4, 0.11), ...missile(s * 6.0, -0.45, -2.6, 2.6, 0.09, 0xe5e7eb, 0xdc2626));
    }
    // IRST glass ball, canopy bow frame, dorsal avionics spine
    p.push(sph(0.28, 0.72, 6.85, 0.16, 0.16, 0.16, 0x1a1a1a), box(0, 0.62, 2.5, 0.6, 0.3, 5.6, B2));
    mesh(p, M.air, af);
    for (const s of [-1, 1]) { const tg = new THREE.Group(); tg.position.set(s * 1.6, 0.35, -4.6); tg.rotation.z = -s * 0.12; af.add(tg); mesh([P(fin(0, 3.4, 0.6, -2.6, -1.8, -3.2), null, B1), box(0, 3.45, -2.4, 0.16, 0.16, 1.2, DK)], M.air, tg); decal(starMat, tg, 0.1, 1.9, -1.3, 0.9, 0.9, 0, HP, 0); decal(starMat, tg, -0.1, 1.9, -1.3, 0.9, 0.9, 0, -HP, 0); }
    for (const s of [-1, 1]) decal(starMat, af, s * 5.3, 0.12, -2.6, 1.3, 1.3, -HP, 0, 0);
    const can = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, PI * 2, 0, HP), M.canopy); can.scale.set(0.55, 0.62, 1.9); can.position.set(0, 0.62, 5.2); af.add(can);
    mesh([sph(0, 0.95, 5.0, 0.2, 0.22, 0.2, 0x3a4a2a), box(0, 0.72, 5.0, 0.4, 0.3, 0.5, 0x222222), box(0, 0.96, 6.1, 0.32, 0.24, 0.03, 0x38bdf8, -0.45)], M.plain, af);
    decal(textMat("07", "#f8fafc", 128, 96, 80, "#c00"), af, 0.86, 0.1, 7.2, 0.9, 0.6, 0, HP, 0); decal(textMat("07", "#f8fafc", 128, 96, 80, "#c00"), af, -0.86, 0.1, 7.2, 0.9, 0.6, 0, -HP, 0);
    const burners = [afterburner(af, -1.15, -0.75, -7.7, 0.48), afterburner(af, 1.15, -0.75, -7.7, 0.48)];
    root.userData = { af, burners };
    return root;
  }

  // Tk-57 Phantomato: flat lifting body, LEVCONs, trapezoid wings, canted all-moving V-tails, gold canopy, 3D TVC nozzles
  function su57() {
    const root = new THREE.Group(); const af = new THREE.Group(); root.add(af);
    const G1 = 0x5d6672, G2 = 0x434b56, DK = 0x22262c, RED = 0xa11d1d;
    const S = [[10.4, 0.05, 0.05, 0, -0.05], [9.0, 0.5, 0.36, 0, -0.32], [7.2, 0.9, 0.6, 0.02, -0.5], [5.4, 1.15, 0.72, 0.02, -0.56], [3.4, 2.2, 0.64, 0, -0.6], [1.0, 3.0, 0.56, -0.03, -0.62], [-2.4, 3.0, 0.5, -0.04, -0.6], [-5.2, 2.6, 0.42, -0.04, -0.52], [-7.0, 2.2, 0.32, -0.04, -0.44]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, G1)];
    p.push(P(loft([chine(4.0, 0.7, 0.86, 0.5, 0.3), chine(-2.0, 1.0, 0.8, 0.46, 0.3), chine(-6.0, 0.6, 0.55, 0.4, 0.3)]), null, G2)); // dorsal spine
    for (const s of [-1, 1]) {
      // serrated trapezoid intakes under LEVCON, widely spaced nacelles
      p.push(P(loft([ringZ(3.6, [[s * 0.9, -0.5], [s * 2.0, -0.45], [s * 1.8, -1.35], [s * 1.0, -1.25]]), ringZ(0, [[s * 0.9, -0.5], [s * 2.1, -0.5], [s * 2.1, -1.4], [s * 0.9, -1.35]]), ringZ(-6.8, [[s * 1.1, -0.35], [s * 2.2, -0.35], [s * 2.2, -1.2], [s * 1.1, -1.2]])]), null, G2));
      p.push(box(s * 1.45, -0.9, 3.62, 1.0, 0.75, 0.04, 0x08090a, 0, s * 0.12));
      p.push(P(loft([ell(-6.7, 0.52, 0.5, -0.78, 12, s * 1.65), ell(-7.9, 0.46, 0.44, -0.78, 12, s * 1.65)], false, false), null, 0x6b6258), cylZ(s * 1.65, -0.78, -7.92, 0.36, 0.04, 0x140d08));
      // LEVCON, main wing, crimson splinter band, all-moving tailplane
      p.push(P(wing({ x: s * 1.2, y: 0.0, zLE: 6.4, zTE: 3.2, t: 0.1 }, { x: s * 2.7, y: -0.02, zLE: 3.6, zTE: 2.6, t: 0.04 }), null, G2));
      p.push(P(wing({ x: s * 2.6, y: -0.05, zLE: 3.0, zTE: -4.6, t: 0.28 }, { x: s * 7.6, y: -0.12, zLE: -2.6, zTE: -4.2, t: 0.06 }), null, G1));
      p.push(P(wing({ x: s * 4.5, y: -0.1, zLE: -0.8, zTE: -2.0, t: 0.12 }, { x: s * 7.0, y: -0.12, zLE: -2.4, zTE: -3.3, t: 0.05 }), null, RED)); // crimson splinter band
      p.push(P(wing({ x: s * 2.5, y: -0.25, zLE: -5.4, zTE: -8.0, t: 0.12 }, { x: s * 5.4, y: -0.25, zLE: -7.4, zTE: -8.4, t: 0.04 }), null, G1));
      p.push(box(s * 0.56, -0.64, -1.0, 0.92, 0.05, 3.5, DK)); // flush serrated ventral weapons-bay doors
    }
    p.push(box(0, -0.63, -1.0, 2.0, 0.04, 3.6, 0x111418)); // internal bay seam
    mesh(p, M.air, af);
    for (const s of [-1, 1]) { const tg = new THREE.Group(); tg.position.set(s * 2.0, 0.3, -5.0); tg.rotation.z = -s * 0.45; af.add(tg); mesh([P(fin(0, 2.8, 0.6, -2.6, -1.5, -3.0, 0.16, 0.05), null, G1), P(fin(1.9, 2.8, -1.0, -2.9, -1.5, -3.0, 0.1, 0.05), null, RED)], M.air, tg); decal(starMat, tg, 0.09, 1.2, -1.3, 0.8, 0.8, 0, HP, 0); decal(starMat, tg, -0.09, 1.2, -1.3, 0.8, 0.8, 0, -HP, 0); }
    for (const s of [-1, 1]) decal(starMat, af, s * 5.5, 0.12, -2.4, 1.3, 1.3, -HP, 0, 0);
    const can = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 12, 0, PI * 2, 0, HP), M.gold); can.scale.set(0.6, 0.66, 2.3); can.position.set(0, 0.56, 5.6); af.add(can);
    mesh([sph(0, 0.92, 5.4, 0.2, 0.22, 0.2, 0x2b2f36), box(0, 0.66, 5.4, 0.42, 0.3, 0.5, 0x222222)], M.plain, af);
    decal(textMat("057", "#f8fafc", 160, 96, 80, "#300"), af, 1.0, 0.0, 7.0, 0.9, 0.5, 0, HP, 0); decal(textMat("057", "#f8fafc", 160, 96, 80, "#300"), af, -1.0, 0.0, 7.0, 0.9, 0.5, 0, -HP, 0);
    const burners = [afterburner(af, -1.65, -0.78, -8.0, 0.46, 5.2), afterburner(af, 1.65, -0.78, -8.0, 0.46, 5.2)];
    root.userData = { af, burners };
    return root;
  }

  // =================================================================== NAVY
  const HAZE = 0x8e98a6, HAZE_DK = 0x727d8c, DECKRED = 0x6a2a24, BOOTRED = 0x8a1c1c;
  function radarMast(parent, x, y, z, h) {
    const p = [];
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push(cyl(x + dx * 1.1, y + h / 2, z + dz * 1.1, 0.12, h, 0x9aa3ad, dz * 0.04, 0, -dx * 0.04));
    for (let k = 1; k < 5; k++) { const yy = y + k * h / 5; p.push(box(x, yy, z - 1.05, 2.2, 0.1, 0.1, 0x9aa3ad), box(x, yy, z + 1.05, 2.2, 0.1, 0.1, 0x9aa3ad), box(x - 1.05, yy, z, 0.1, 0.1, 2.2, 0x9aa3ad), box(x + 1.05, yy, z, 0.1, 0.1, 2.2, 0x9aa3ad)); }
    p.push(box(x, y + h, z, 3.0, 0.3, 3.0, HAZE_DK));
    mesh(p, M.metal, parent);
    // Top Platter back-to-back planar arrays (spins)
    const r = new THREE.Group(); r.position.set(x, y + h + 1.6, z); parent.add(r);
    mesh([box(0, 0, 0.35, 6.4, 2.0, 0.22, 0xb8c4d4), box(0, 0, -0.35, 6.4, 2.0, 0.22, 0xb8c4d4), box(0, -1.1, 0, 0.6, 0.4, 1.0, HAZE_DK)], M.metal, r);
    return r;
  }
  function ciws(x, y, z, c = 0xe5e7eb) { return [cyl(x, y, z, 0.9, 0.6, HAZE_DK), sph(x, y + 0.9, z, 0.85, 1.0, 0.85, c), cylZ(x, y + 0.7, z + 1.2, 0.08, 1.4, 0x1f2937)]; }

  function sovremenny(hullNum = "610") {
    const root = new THREE.Group();
    const Z = [[-50, 7.4, 5.6, -2.2], [-42, 8.2, 5.6, -2.6], [20, 8.3, 5.6, -2.7], [42, 7.4, 6.0, -2.6], [56, 5.0, 6.6, -2.3], [66, 2.4, 7.1, -1.6], [73, 0.3, 7.5, -0.6]];
    const hp = [P(loft(Z.map(([z, hw, dy, ky]) => hullSec(z, hw, dy, ky))), null, HAZE)];
    hp.push(P(loft(Z.map(([z, hw, , ky]) => hullSec(z, hw * 1.015 + 0.04, 0.55, ky - 0.04, 1.0))), null, BOOTRED));
    hp.push(P(loft(Z.map(([z, hw, , ky]) => hullSec(z, hw * 1.02 + 0.06, 0.85, 0.55, 1.0)), false, false), null, 0xe5e7eb)); // white waterline stripe
    // rust-red weather deck plates with safety lines, follows sheer
    hp.push(P(loft(Z.slice(0, 6).map(([z, hw, dy]) => ringZ(z, [[-hw * 1.07 + 0.2, dy + 0.06], [hw * 1.07 - 0.2, dy + 0.06], [hw * 1.07 - 0.2, dy - 0.2], [-hw * 1.07 + 0.2, dy - 0.2]]))), null, DECKRED));
    for (const s of [-1, 1]) { hp.push(box(s * 7.6, 5.74, -10, 0.25, 0.04, 60, 0xf1f5f9)); hp.push(cylX(s * 3.4, 6.6, 62, 0.45, 0.6, 0x1a1a1a)); } // safety line + hawsepipes
    // TK-130 twin turrets fwd & aft (symmetrical faceted cupola)
    for (const [tz, dir] of [[38, 1], [-40, -1]]) {
      hp.push(cyl(0, 6.6, tz, 2.4, 0.5, HAZE_DK), P(loft([ringZ(tz - dir * 2.4, [[-2.1, 6.8], [2.1, 6.8], [1.7, 8.8], [-1.7, 8.8]]), ringZ(tz + dir * 2.0, [[-1.8, 6.8], [1.8, 6.8], [1.4, 8.4], [-1.4, 8.4]])]), null, HAZE));
      for (const sx of [-0.6, 0.6]) hp.push(cylZ(sx, 7.8, tz + dir * 5.4, 0.16, 6.6, 0x2a3038), cylZ(sx, 7.8, tz + dir * 2.6, 0.3, 0.8, HAZE_DK));
    }
    // quad P-270 Mosquitomato canisters per side on support frames + blast shields
    for (const s of [-1, 1]) {
      hp.push(box(s * 5.3, 7.6, 18.5, 3.6, 0.3, 6, HAZE_DK), box(s * 4.0, 8.6, 15.8, 0.25, 2.4, 1.2, HAZE_DK));
      for (let t = 0; t < 4; t++) { const x = s * (4.4 + (t % 2) * 1.5), y = 8.4 + Math.floor(t / 2) * 1.3; hp.push(cyl(x, y, 19, 0.62, 9.4, 0x55606c, HP - 0.26), cyl(x, y + 1.2, 23.4, 0.66, 0.2, 0x8a1c1c, HP - 0.26)); }
    }
    // stepped bridge superstructure, wrap-around windows, funnel, lifeboats, helo hangar & pad
    hp.push(P(loft([ringZ(-4, [[-6.4, 5.6], [6.4, 5.6], [6.0, 12.5], [-6.0, 12.5]]), ringZ(16, [[-6.4, 5.6], [6.4, 5.6], [5.4, 12.5], [-5.4, 12.5]])]), null, HAZE));
    hp.push(P(loft([ringZ(4, [[-4.6, 12.5], [4.6, 12.5], [4.2, 17.0], [-4.2, 17.0]]), ringZ(15, [[-4.6, 12.5], [4.6, 12.5], [3.6, 16.6], [-3.6, 16.6]])]), null, HAZE));
    hp.push(box(0, 15.6, 15.15, 7.4, 0.9, 0.12, 0x0b1620, -0.2));
    for (const s of [-1, 1]) hp.push(box(s * 4.35, 15.6, 9.5, 0.12, 0.9, 10, 0x0b1620, 0, 0, s * -0.12));
    hp.push(P(loft([ringZ(-18, [[-3.6, 12.0], [3.6, 12.0], [3.0, 20.5], [-3.0, 20.5]]), ringZ(-8, [[-3.6, 12.0], [3.6, 12.0], [3.0, 20.5], [-3.0, 20.5]])]), null, HAZE_DK), box(0, 20.8, -13, 6.2, 0.7, 10.2, 0x161718));
    hp.push(box(0, 9.0, -12, 13.6, 6.8, 14, HAZE), box(0, 8.4, -24, 11.5, 5.4, 9, HAZE_DK));
    for (const s of [-1, 1]) hp.push(box(s * 7.3, 10.6, -6, 1.2, 1.4, 5.2, 0xf97316), box(s * 7.0, 11.6, -6, 0.2, 0.9, 6.4, 0x9aa3ad));
    hp.push(box(0, 5.8, -34, 14, 0.1, 9, 0x2a2e33));
    for (const s of [-1, 1]) hp.push(box(s * 2.2, 5.88, -34, 0.55, 0.04, 4.6, 0xfacc15)); // helipad "H" uprights
    hp.push(box(0, 5.88, -34, 4.4, 0.04, 0.55, 0xfacc15)); // helipad "H" crossbar
    hp.push(...ciws(-5.2, 12.8, 2), ...ciws(5.2, 12.8, 2), ...ciws(-4.6, 11.4, -26), ...ciws(4.6, 11.4, -26));
    // Kt-27 Helix on pad (coaxial rotors)
    hp.push(P(loft([ell(-31, 0.9, 1.0, 7.2, 10), ell(-34.5, 1.1, 1.3, 7.4, 10), ell(-37, 0.5, 0.6, 7.6, 10)]), null, 0x6a7d68), box(0, 8.6, -39.5, 0.2, 1.8, 1.0, 0x6a7d68));
    for (const ry of [0, 0.8]) for (let k = 0; k < 3; k++) hp.push(box(0, 9.0 + ry * 0.5, -34.5, 0.4, 0.04, 14, 0x222222, 0, k / 3 * PI + ry, 0));
    hp.push(cyl(0, 8.9, -34.5, 0.16, 1.0, 0x222222));
    mesh(hp, M.hull, root);
    const radar = radarMast(root, 0, 17.0, 6, 9);
    radarMast(root, 0, 20.5, -4, 3); // aft Fregat stub
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshBasicMaterial({ map: (() => { const [c, x] = cv(128, 80); x.fillStyle = "#fff"; x.fillRect(0, 0, 128, 80); x.strokeStyle = "#1d4ed8"; x.lineWidth = 14; x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 80); x.moveTo(128, 0); x.lineTo(0, 80); x.stroke(); return tex(c, false); })(), side: THREE.DoubleSide }));
    flag.position.set(1.2, 30.5, 6); root.add(flag);
    const numM = textMat(hullNum, "#f8fafc", 256, 128, 110, "#0f172a");
    for (const s of [-1, 1]) decal(numM, root, s * 8.42, 4.0, 32, 6.2, 3.0, 0, s * (HP - 0.04), 0);
    for (const s of [-1, 1]) decal(starMat, root, s * 6.32, 9.4, 4, 2.6, 2.6, 0, s * HP, 0);
    root.userData = { radar, flag };
    return root;
  }

  function typhoon() {
    const root = new THREE.Group();
    const DK = 0x2b3038, BOOT = 0x7f1d1d;
    const hp = [];
    // twin pressure hulls under a shared rounded-shoulder casing
    for (const s of [-1, 1]) {
      const st = [[-62, 2.0, 2.0], [-52, 5.0, 4.4], [-30, 6.4, 5.4], [40, 6.4, 5.4], [56, 5.2, 4.6], [64, 2.6, 2.6], [67, 0.6, 0.8]];
      hp.push(P(loft(st.map(([z, rx, ry]) => ell(z, rx, ry, 0.2, 16, s * 5.6))), null, DK));
    }
    // flat casing deck + bulbous sonar bow + stern taper
    hp.push(P(loft([ringZ(-56, [[-7, 3.6], [7, 3.6], [8, 2.0], [-8, 2.0]]), ringZ(-40, [[-10, 4.6], [10, 4.6], [11.6, 2.0], [-11.6, 2.0]]), ringZ(46, [[-10, 4.6], [10, 4.6], [11.6, 2.0], [-11.6, 2.0]]), ringZ(60, [[-5.5, 3.8], [5.5, 3.8], [7, 2.0], [-7, 2.0]]), ringZ(68, [[-0.8, 2.6], [0.8, 2.6], [1.4, 2.0], [-1.4, 2.0]])]), null, DK));
    hp.push(P(loft([ell(-62, 5.4, 0.55, -0.1, 18), ell(-50, 11.4, 0.6, -0.1, 18), ell(54, 11.4, 0.6, -0.1, 18), ell(66, 3.6, 0.55, -0.1, 18)]), null, BOOT));
    // stern: cruciform planes, towering rudder fin + towed-array pod, twin shrouded propulsors
    hp.push(box(0, 2.0, -64, 22, 0.5, 4.5, DK), box(0, 7.0, -65, 0.9, 11, 6.5, DK), cylZ(0, 12.6, -64.5, 0.9, 6, DK), box(0, -2.5, -65, 0.8, 5, 5, DK));
    for (const s of [-1, 1]) hp.push(cylZ(s * 5.6, 0.2, -63.5, 2.4, 2.4, 0x23272d), cylZ(s * 5.6, 0.2, -64.8, 0.5, 1.0, 0xb08d57));
    for (const s of [-1, 1]) hp.push(box(s * 13.5, 1.0, 48, 6.5, 0.45, 3.4, DK));
    // 20 SLBM silos with beveled collars; 2 open with R-39 missile + interior glow ring
    const openSilos = [];
    for (const sx of [-4.6, 4.6]) for (let i = 0; i < 10; i++) {
      const hz = 40 - i * 6.2, open = (i === 2 && sx < 0) || (i === 4 && sx > 0);
      hp.push(cyl(sx, 4.6, hz, 2.45, 0.12, 0x3a414b), cyl(sx, 4.66, hz, 2.25, 0.12, 0x46505c));
      if (open) {
        openSilos.push([sx, hz]);
        hp.push(cyl(sx, 4.6, hz, 1.75, 0.2, 0x050608));
        const hx = sx + (sx < 0 ? -2.1 : 2.1);
        hp.push(cyl(hx, 6.3, hz, 1.9, 0.3, 0x3a414b, 0, 0, HP * (sx < 0 ? 1 : -1)), cyl(hx + (sx < 0 ? 0.2 : -0.2), 6.3, hz, 1.6, 0.32, BOOT, 0, 0, HP * (sx < 0 ? 1 : -1)));
        hp.push(cyl(sx, 6.0, hz, 0.95, 3.0, 0xf1f5f9), cyl(sx, 7.9, hz, 0.88, 0.9, 0x1f2937), cyl(sx, 8.9, hz, 0.8, 1.0, 0xf1f5f9), cone(sx, 10.2, hz, 0.8, 1.7, 0xdc2626));
      } else {
        hp.push(cyl(sx, 4.76, hz, 1.9, 0.14, i % 3 === 0 ? 0x5b2020 : 0x2f363f), box(sx, 4.86, hz, 0.25, 0.04, 3.4, 0x1c2026));
      }
    }
    // streamlined aft sail: curved leading edge, fairwater planes, windows, masts
    const sailR = (z, w, top) => ringZ(z, [[-w, 4.4], [w, 4.4], [w, top], [w * 0.7, top + 0.4], [-w * 0.7, top + 0.4], [-w, top]]);
    hp.push(P(loft([sailR(-36, 1.2, 9.5), sailR(-33, 3.0, 13.5), sailR(-20, 3.4, 14.0), sailR(-14, 2.6, 13.4), sailR(-11, 0.6, 11.0)]), null, DK));
    for (const s of [-1, 1]) hp.push(box(s * 4.6, 11.0, -18, 3.2, 0.3, 2.4, DK));
    hp.push(box(0, 13.3, -12.6, 3.4, 0.6, 0.1, 0x0b1620, -0.5), box(0, 14.45, -24, 5.0, 0.12, 14, 0x7f1d1d));
    for (const [mz, h] of [[-17, 6.5], [-19.5, 5.2], [-22, 4.0], [-24.5, 4.8]]) hp.push(cyl(0, 14.4 + h / 2, mz, 0.24, h, 0x8a96a3));
    mesh(hp, M.tile, root);
    for (const [sx, hz] of openSilos) { const g = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.7, 20), M.amber); g.rotation.x = -HP; g.position.set(sx, 4.72, hz); root.add(g); }
    const foam = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
    foam.rotation.x = -HP; foam.scale.set(12.0, 61, 1); foam.position.set(0, 0.15, 2.0); root.add(foam);
    for (const s of [-1, 1]) { decal(starMat, root, s * 3.45, 11.6, -26, 3.0, 3.0, 0, s * HP, 0); decal(textMat("TMK-28", "#f8fafc", 256, 96, 74, "#7f1d1d"), root, s * 3.45, 8.0, -24, 7.0, 2.6, 0, s * HP, 0); }
    decal(textMat("RED OCTOMATO", "#fde047", 512, 96, 76, "#7f1d1d"), root, 0, 4.66, 50, 14, 2.6, -HP, 0, 0);
    return root;
  }

  // weathered Ketchupov flight deck canvas (u = stern->bow [0..1], v = starboard->port [0..1])
  const kuzDeck = (() => {
    const W = 2048, H = 512; const [c, x] = cv(W, H);
    x.fillStyle = "#3a3d42"; x.fillRect(0, 0, W, H); grime(x, W, H, 60000, 0.06);
    for (let i = 0; i < 120; i++) { x.strokeStyle = `rgba(10,10,10,${0.08 + Math.random() * 0.12})`; x.lineWidth = 6 + Math.random() * 10; x.beginPath(); const px = Math.random() * W, py = Math.random() * H; x.moveTo(px, py); x.lineTo(px + 120 + Math.random() * 220, py + (Math.random() - 0.5) * 40); x.stroke(); } // tire skids
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.1})`; x.beginPath(); x.ellipse(Math.random() * W, Math.random() * H, 30 + Math.random() * 70, 10 + Math.random() * 30, 0, 0, 7); x.fill(); } // oil
    // angled landing runway on port side (high y = port side)
    x.save(); x.translate(W * 0.05, H * 0.72); x.rotate(0.11);
    x.strokeStyle = "#f8fafc"; x.lineWidth = 6; x.strokeRect(0, -68, W * 0.64, 136);
    x.setLineDash([46, 34]); x.beginPath(); x.moveTo(0, 0); x.lineTo(W * 0.64, 0); x.stroke(); x.setLineDash([]);
    x.strokeStyle = "#cbd5e1"; x.lineWidth = 5; for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(180 + k * 56, -64); x.lineTo(180 + k * 56, 64); x.stroke(); } // arresting wires
    x.restore();
    // red/yellow Ketchupov ski-jump launch tracks aiming cleanly into bow ramp (+u)
    for (const [ly, col] of [[H * 0.34, "#facc15"], [H * 0.50, "#ef4444"]]) { x.strokeStyle = col; x.lineWidth = 9; x.beginPath(); x.moveTo(W * 0.44, ly); x.lineTo(W, ly); x.stroke(); }
    x.fillStyle = "#f8fafc"; for (let k = 0; k < 12; k++) x.fillRect(W * 0.05 + k * 155, H * 0.08, 76, 8); // starboard safety line
    for (const bx of [W * 0.52, W * 0.68]) { x.fillStyle = "#565b62"; x.fillRect(bx, H * 0.26, 24, 136); x.fillStyle = "#facc15"; for (let k = 0; k < 6; k++) x.fillRect(bx, H * 0.26 + k * 22, 24, 9); } // blast deflectors
    x.save(); x.translate(W * 0.86, H * 0.42); x.rotate(-HP); x.font = "900 175px 'Barlow Condensed', Impact, sans-serif"; x.textAlign = "center"; x.fillStyle = "#f8fafc"; x.fillText("063", 0, 56); x.restore();
    return tex(c, false);
  })();

  function ketchupov() {
    const root = new THREE.Group();
    const Z = [[-100, 15, 12.8, -3.5], [-90, 17, 13.2, -4.5], [60, 17.5, 13.2, -4.6], [86, 13, 13.6, -4.2], [100, 6.5, 14.0, -3.0], [108, 1.0, 14.3, -1.0]];
    const hp = [P(loft(Z.map(([z, hw, dy, ky]) => hullSec(z, hw, dy, ky, 1.25))), null, HAZE_DK)];
    hp.push(P(loft(Z.map(([z, hw, , ky]) => hullSec(z, hw * 1.015 + 0.05, 1.2, ky - 0.05, 1.0))), null, BOOTRED));
    // overhanging flight-deck slab (port bulge for angled deck), sponsons & struts
    hp.push(P(loft([ringZ(-100, [[-22, 14.3], [17, 14.3], [17, 12.6], [-20, 12.6]]), ringZ(-20, [[-27, 14.3], [24, 14.3], [24, 12.6], [-25, 12.6]]), ringZ(50, [[-20, 14.3], [24, 14.3], [24, 12.6], [-18, 12.6]]), ringZ(80, [[-16, 14.3], [17, 14.3], [17, 12.6], [-15, 12.6]])]), null, HAZE));
    for (let z = -90; z <= 60; z += 15) for (const s of [-1, 1]) hp.push(box(s * 19, 9.5, z, 0.6, 6, 0.6, HAZE_DK, 0, 0, s * 0.5));
    for (const z of [-70, -30]) hp.push(box(24.8, 13.6, z, 4, 1.2, 14, 0x34383e), box(22.4, 10.5, z, 0.4, 5, 13, 0x0c0d10)); // starboard elevators + hangar opening
    for (const s of [-1, 1]) for (const z of [-80, 40]) hp.push(box(s * 17.5, 10.5, z, 3.2, 3.6, 8, HAZE)); // sponsons
    // smooth 14° ski-jump (lofted curve + red/yellow edge & launch stripes)
    const sj = []; for (let k = 0; k <= 8; k++) { const t = k / 8, z = 78 + t * 30, y = 14.3 + Math.pow(t, 1.8) * 7.6, hw = 16 - t * 9; sj.push(ringZ(z, [[-hw, y], [hw, y], [hw, 12.6], [-hw, 12.6]])); }
    hp.push(P(loft(sj), null, 0x3a3d42));
    for (let k = 0; k < 8; k++) {
      const t0 = k / 8, t1 = (k + 1) / 8, z0 = 78 + t0 * 30, z1 = 78 + t1 * 30, y0 = 14.3 + Math.pow(t0, 1.8) * 7.6, y1 = 14.3 + Math.pow(t1, 1.8) * 7.6;
      const hw = 16 - (t0 + t1) / 2 * 9, segLen = Math.hypot(z1 - z0, y1 - y0), ang = -Math.atan2(y1 - y0, z1 - z0), my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
      for (const s of [-1, 1]) hp.push(box(s * (hw - 0.4), my + 0.25, mz, 0.5, 0.5, segLen, 0xdc2626, ang));
      hp.push(box(3.5, my + 0.14, mz, 0.65, 0.1, segLen, 0xfacc15, ang), box(-3.5, my + 0.14, mz, 0.65, 0.1, segLen, 0xef4444, ang));
    }
    // stepped Ketchupov island with phased-array Sky-Watch panels, bridge, Pri-Fly, angled funnel
    hp.push(box(19, 22, -8, 9, 15, 38, HAZE), box(19, 32, -2, 8, 6, 22, HAZE), box(19, 37.5, 2, 6.4, 5, 12, HAZE));
    hp.push(box(14.45, 25.5, -6, 0.1, 1.4, 30, 0x0b1620), box(15.0, 33.5, -2, 0.1, 1.2, 18, 0x0b1620), box(19, 33.5, 9.05, 6, 1.2, 0.1, 0x0b1620));
    for (const [px, pz, ry] of [[14.9, 4, -HP], [23.1, 4, HP], [19, 8.1, 0], [19, -4.1, PI]]) hp.push(box(px, 38, pz, 3.6, 3.6, 0.15, 0x9aa7b8, 0, ry));
    hp.push(P(loft([ringZ(-24, [[15, 29], [23, 29], [23, 38], [16, 38]]), ringZ(-14, [[15, 29], [23, 29], [23, 40], [16, 40]])]), null, HAZE_DK), box(19.5, 40.4, -19, 7, 1, 10.5, 0x141414));
    hp.push(...ciws(10, 15.6, -95, 0xcbd5e1), ...ciws(-20, 15.6, -95, 0xcbd5e1), ...ciws(-15, 15.6, 76, 0xcbd5e1), ...ciws(14, 15.6, 72, 0xcbd5e1));
    mesh(hp, M.hull, root);
    // Custom-shaped textured flight deck matching exact flared deck outline (zero rectangular overhang!)
    const dSh = new THREE.Shape();
    const dPts = [[-100, -21.8], [-20, -26.8], [50, -19.8], [80, -15.8], [80, 16.8], [50, 23.8], [-20, 23.8], [-100, 16.8]];
    dSh.moveTo(dPts[0][0], dPts[0][1]);
    for (let i = 1; i < dPts.length; i++) dSh.lineTo(dPts[i][0], dPts[i][1]);
    dSh.closePath();
    const dGeo = new THREE.ShapeGeometry(dSh);
    const dPos = dGeo.attributes.position, dUv = dGeo.attributes.uv;
    for (let i = 0; i < dPos.count; i++) {
      const zVal = dPos.getX(i), xVal = dPos.getY(i);
      dPos.setXYZ(i, xVal, 14.34, zVal);
      dUv.setXY(i, (zVal + 100) / 180, 1 - (24 - xVal) / 51);
    }
    dGeo.computeVertexNormals();
    const deck = new THREE.Mesh(dGeo, new THREE.MeshStandardMaterial({ map: kuzDeck, roughness: 0.9, metalness: 0.08, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    deck.receiveShadow = true; root.add(deck);
    const radar = radarMast(root, 19, 40, 2, 7);
    // Parked high-detail Tk-35 & Tk-57 stealth fighters on Admiral Ketchupov's flight deck!
    for (const [jx, jz, ry, kind] of [[-12, 30, 0.3, 0], [-14, -6, 0.3, 1], [-11, -42, 0.3, 0], [8, -70, -0.6, 1]]) {
      const j = kind ? su57() : su35(); j.scale.setScalar(0.92); j.position.set(jx, 15.5, jz); j.rotation.y = ry + PI;
      j.userData.burners.forEach((b) => (b.visible = false)); root.add(j);
    }
    // Flush hull & island markings (zero floating!)
    const n063 = textMat("063", "#f8fafc", 256, 128, 114, "#7f1d1d");
    const kName = textMat("ADMIRAL KETCHUPOV", "#fde047", 512, 96, 56, "#7f1d1d");
    for (const s of [-1, 1]) {
      decal(n063, root, s * 19.6, 8.2, 48, 9, 4.5, 0, s * HP, 0);
      decal(kName, root, s * 19.2, 7.2, -55, 22, 4.0, 0, s * HP, 0);
    }
    decal(n063, root, 14.42, 22.0, -2, 8.4, 4.2, 0, -HP, 0);
    decal(n063, root, 23.58, 22.0, -2, 8.4, 4.2, 0, HP, 0);
    decal(starMat, root, 14.42, 30.2, -12, 4.5, 4.5, 0, -HP, 0);
    decal(starMat, root, 23.58, 30.2, -12, 4.5, 4.5, 0, HP, 0);
    root.userData = { radar, funnel: new THREE.Vector3(19.5, 41, -19) };
    return root;
  }

  // =================================================================== TSA-3 "TOMATO-SAM" BATTERY
  function samSite() {
    const root = new THREE.Group();
    const p = [cyl(0, -0.9, 0, 10.6, 4.4, 0x4a4d52), cyl(0, 1.35, 0, 10.2, 0.15, 0x3b3e44)];
    // horseshoe concrete revetment w/ sandbags + hazard chevrons (open toward +Z/+X apron)
    for (let k = 0; k < 12; k++) { const a = PI * 0.34 + k / 11 * PI * 1.42, x = Math.sin(a) * 9.2, z = Math.cos(a) * 9.2; p.push(box(x, 2.6, z, 3.9, 2.8, 1.0, 0x6b6e70, 0, a), box(x * 0.92, 4.15, z * 0.92, 3.4, 0.5, 1.2, 0x8b7a55, 0, a)); if (k % 2) p.push(box(x * 1.06, 2.6, z * 1.06, 1.2, 0.6, 0.06, 0xfacc15, 0, a)); }
    // pedestal & generator shed & cable runs
    p.push(cyl(0, 2.1, 0, 1.9, 1.5, 0x5a3a2a), cyl(0, 3.0, 0, 2.25, 0.4, 0x991b1b));
    p.push(box(-5.2, 2.4, -2.0, 2.4, 2.0, 3.2, 0x55603e), box(-5.2, 3.5, -2.0, 2.6, 0.2, 3.4, 0x3d452c), box(-3.8, 1.48, -1.4, 3.0, 0.1, 0.12, 0x111111));
    mesh(p, M.camo, root);
    // camo netting over the shed
    const net = new THREE.Mesh(new THREE.PlaneGeometry(6, 5, 6, 5), new THREE.MeshStandardMaterial({ color: 0x5b6b3a, map: digiCamo, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }));
    const pa = net.geometry.attributes.position; for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.random() * 0.5); net.geometry.computeVertexNormals();
    net.rotation.x = -HP; net.position.set(-5.2, 4.0, -2); root.add(net);
    // 4-rail S-125 launcher (rotates) with elevation frame and finned 2-stage missiles
    const launcher = new THREE.Group(); launcher.position.set(0, 3.3, 0); root.add(launcher);
    const lp = [cyl(0, 0.3, 0, 1.6, 0.5, 0x6b2020), box(0, 1.3, -0.6, 1.0, 2.0, 1.2, 0x5a3a2a)];
    for (const s of [-1, 1]) lp.push(box(s * 0.8, 1.2, 0, 0.2, 1.8, 2.4, 0x5a3a2a, 0.6), cyl(s * 0.5, 1.0, 0.8, 0.12, 2.2, 0x9aa0a6, 0.5));
    for (const sx of [-1.3, 1.3]) for (const sy of [1.9, 3.1]) {
      const el = 0.62, cz = 0.6, cyy = sy;
      const dirY = Math.sin(el), dirZ = Math.cos(el);
      lp.push(box(sx, cyy - 0.35, cz, 0.18, 0.12, 6.4, 0x3d3d3d, -el));
      lp.push(cyl(sx, cyy, cz, 0.3, 4.2, 0xf1f5f9, HP - el)); // sustainer
      lp.push(cyl(sx, cyy - dirY * 2.9, cz - dirZ * 2.9, 0.4, 2.0, 0xdc2626, HP - el)); // booster
      lp.push(cone(sx, cyy + dirY * 2.6, cz + dirZ * 2.6, 0.3, 1.0, 0xdc2626, HP - el));
      for (let k = 0; k < 4; k++) { const a = k * HP; lp.push(box(sx + Math.cos(a) * 0.55, cyy - dirY * 3.6 + Math.sin(a) * 0.55 * dirZ, cz - dirZ * 3.6 - Math.sin(a) * 0.55 * dirY, k % 2 ? 0.05 : 0.8, k % 2 ? 0.8 : 0.05, 0.9, 0xb91c1c, -el)); }
    }
    mesh(lp, M.metal, launcher);
    // Low Blow radar trailer: sits proudly on concrete pad apron w/ twin double-sided parabolic dishes + sweep cone
    const rx = 5.0, rz = 1.6;
    const tp = [box(rx, 2.9, rz, 2.8, 2.4, 5.0, 0x55603e), box(rx, 4.2, rz, 3.0, 0.2, 5.2, 0x3d452c), box(rx, 3.1, rz + 2.52, 1.6, 0.5, 0.05, 0x0b1620)];
    for (const s of [-1, 1]) for (const z of [rz - 1.5, rz + 1.5]) tp.push(cylX(rx + s * 1.5, 1.9, z, 0.52, 0.42, 0x151617));
    tp.push(cyl(rx, 5.5, rz, 0.25, 2.4, 0x6b6e70));
    mesh(tp, M.camo, root);
    const radar = new THREE.Group(); radar.position.set(rx, 6.9, rz); root.add(radar);
    const dishMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.72, side: THREE.DoubleSide });
    const dish = (y) => { const g = new THREE.SphereGeometry(1.5, 16, 8, 0, PI * 2, 0, 0.95); g.rotateX(-HP); g.translate(0, y, 1.15); return g; };
    mesh([P(dish(0.0), null, 0xd4d4d8), P(dish(1.65), null, 0xb91c1c), box(0, 0.8, -0.35, 0.4, 2.4, 0.4, 0x3d3d3d), cylZ(0, 0, 0.65, 0.08, 1.4, 0x3d3d3d), cylZ(0, 1.65, 0.65, 0.08, 1.4, 0x3d3d3d)], dishMat, radar);
    const sweep = new THREE.Mesh(new THREE.ConeGeometry(4.5, 40, 16, 1, true), M.beam); sweep.rotation.x = -HP; sweep.position.set(0, 0.8, 21); radar.add(sweep);
    for (const [lx, lz] of [[rx - 1.1, rz + 2.56], [rx + 1.1, rz + 2.56]]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), M.red); l.position.set(lx, 3.65, lz); root.add(l); }
    decal(starMat, root, rx + 1.44, 3.0, rz, 1.1, 1.1, 0, HP, 0);
    decal(starMat, root, rx - 1.44, 3.0, rz, 1.1, 1.1, 0, -HP, 0);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), M.red); beacon.position.set(0, 8.5, 0); root.add(beacon);
    return { root, launcher, radar, beacon };
  }

  // =================================================================== HEAVY STRATEGIC BOMBER (Tm-16 "Blackjar")
  function tu160() {
    const root = new THREE.Group(); const af = new THREE.Group(); root.add(af);
    const W1 = 0xedf2f7, W2 = 0xd3dce6, DK = 0x2b313a, RED = 0xdc2626;
    // Sleek 35m needle-nosed supersonic blended lifting fuselage (anti-flash white!)
    const S = [
      [19.2, 0.06, 0.06, 0, -0.06], [17.4, 0.52, 0.50, 0, -0.45], [14.5, 1.05, 0.96, 0, -0.82],
      [11.2, 1.38, 1.25, 0.05, -0.96], [7.5, 2.85, 1.18, 0.08, -1.04], [2.5, 4.9, 1.06, 0.06, -1.08],
      [-3.5, 4.8, 0.98, 0.02, -1.04], [-8.5, 3.1, 0.86, 0, -0.90], [-12.5, 1.5, 0.72, 0, -0.70], [-15.2, 0.42, 0.35, 0, -0.35]
    ];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, W1)];
    p.push(cylZ(0, 0, 20.6, 0.03, 2.8, 0x94a3b8)); // long supersonic nose pitot boom
    p.push(box(0, 1.12, 1.5, 1.15, 0.34, 14.5, W2)); // dorsal spine ridge
    // Dark multi-pane strategic bomber flight-deck greenhouse windows
    p.push(box(0, 1.16, 13.3, 1.48, 0.56, 1.9, 0x0b1620, 0.24), box(0, 1.24, 13.8, 0.10, 0.58, 1.7, W1, 0.24));
    // Ventral tandem weapons bay doors (where carpet-bombing sticks drop!)
    p.push(box(0, -1.09, 0.8, 1.85, 0.06, 10.6, 0x1e242c));
    for (const s of [-1, 1]) {
      // Broad sweeping variable-geometry heavy bomber wings (36m wingspan!)
      p.push(P(wing({ x: s * 3.8, y: -0.05, zLE: 5.6, zTE: -5.4, t: 0.52 }, { x: s * 18.2, y: -0.25, zLE: -4.8, zTE: -7.8, t: 0.14 }), null, W1));
      // Crimson strategic aviation wingtip trim
      p.push(P(wing({ x: s * 15.6, y: -0.22, zLE: -3.0, zTE: -7.2, t: 0.18 }, { x: s * 18.2, y: -0.25, zLE: -4.8, zTE: -7.8, t: 0.14 }), null, RED));
      // Massive paired underslung twin-engine rectangular nacelles (2 huge TK-32 turbofans per side = 4 engines!)
      p.push(P(loft([
        ringZ(3.2, [[s * 2.0, -0.95], [s * 5.6, -0.95], [s * 5.6, -2.55], [s * 2.0, -2.55]]),
        ringZ(-2.5, [[s * 2.0, -0.90], [s * 5.7, -0.90], [s * 5.7, -2.60], [s * 2.0, -2.60]]),
        ringZ(-8.8, [[s * 2.2, -0.95], [s * 5.5, -0.95], [s * 5.5, -2.45], [s * 2.2, -2.45]])
      ]), null, W2));
      // Dark split intake faces + central splitter wedge
      p.push(box(s * 3.8, -1.75, 3.24, 3.35, 1.4, 0.06, 0x0a0c10), box(s * 3.8, -1.75, 3.45, 0.22, 1.45, 0.55, W1));
      // Paired titanium TK-32 exhaust nozzles (inner & outer per pod!)
      for (const nx of [2.95, 4.68]) {
        p.push(P(loft([ell(-8.7, 0.72, 0.72, -1.72, 12, s * nx), ell(-10.1, 0.64, 0.64, -1.72, 12, s * nx)], false, false), null, 0x6b6054));
        p.push(cylZ(s * nx, -1.72, -10.14, 0.50, 0.05, 0x1a120c));
      }
      // Mid-mounted swept cruciform tailplanes (mounted high on the vertical tailfin!)
      p.push(P(wing({ x: s * 0.25, y: 2.55, zLE: -10.4, zTE: -14.2, t: 0.22 }, { x: s * 6.4, y: 2.45, zLE: -13.6, zTE: -15.4, t: 0.08 }), null, W1));
    }
    // Towering swept cruciform vertical tailfin + crimson crown cap
    p.push(P(fin(0.6, 6.4, -7.2, -14.2, -12.6, -15.4, 0.42, 0.14), null, W1));
    p.push(P(fin(5.4, 6.4, -11.7, -15.2, -12.6, -15.4, 0.20, 0.14), null, RED));
    mesh(p, M.air, af);

    // Crisp Tomatograd Red Stars on huge white wings & tall vertical tailfin + "01" nose markings
    for (const s of [-1, 1]) {
      decal(starMat, af, s * 11.8, 0.22, -4.0, 2.8, 2.8, -HP, 0, 0);
      decal(starMat, af, s * 11.8, -0.45, -4.0, 2.8, 2.8, HP, 0, 0);
      decal(starMat, af, s * 0.24, 4.3, -12.6, 2.0, 2.0, 0, s * HP, 0);
      decal(textMat("01", "#dc2626", 128, 96, 84, "#111"), af, s * 1.32, 0.25, 11.5, 1.6, 1.0, 0, s * HP, 0);
    }
    // Quad blazing TK-32 Mach-diamond afterburners!
    const burners = [];
    for (const s of [-1, 1]) for (const nx of [2.95, 4.68]) burners.push(afterburner(af, s * nx, -1.72, -10.2, 0.62, 6.8));
    root.userData = { af, burners };
    return root;
  }

  // =================================================================== ALLIED BS-104 BRINE SHIELD AIR DEFENSE BATTERY
  function patriotBattery() {
    const root = new THREE.Group();
    const TAN = 0x9c8b68, OLV = 0x5c6848, GRN = 0x22c55e, DK = 0x1c2026;
    const p = [cyl(0, -0.8, 0, 8.2, 4.0, 0x4b5058), cyl(0, 1.25, 0, 7.9, 0.14, 0x383d45)];
    // Sandbagged coastal defense berm around back/sides
    for (let k = 0; k < 10; k++) {
      const a = PI * 0.42 + k / 9 * PI * 1.16, x = Math.sin(a) * 7.2, z = Math.cos(a) * 7.2;
      p.push(box(x, 2.0, z, 3.4, 1.4, 1.1, 0x8d7b54, 0, a), box(x * 0.96, 2.8, z * 0.96, 2.8, 0.55, 0.95, 0x7c6b47, 0, a));
    }
    // M903 Brine Shield Semi-Trailer Chassis + 4 Rear Tires + Deployed Outrigger Stabilizer Jacks + Rear Generator
    p.push(box(1.5, 2.05, 0.2, 2.6, 0.48, 6.4, TAN), box(1.5, 2.85, -2.1, 2.1, 1.2, 1.6, OLV));
    for (const s of [-1, 1]) {
      for (const wz of [-2.2, -0.8]) p.push(cylX(1.5 + s * 1.38, 1.72, wz, 0.48, 0.42, 0x161718), cylX(1.5 + s * 1.60, 1.72, wz, 0.22, 0.06, TAN));
      for (const jz of [-2.6, 2.6]) p.push(box(1.5 + s * 2.0, 1.85, jz, 1.6, 0.18, 0.22, TAN), cyl(1.5 + s * 2.7, 1.55, jz, 0.16, 0.65, DK));
    }
    // Separate AN/MPQ-53 Phased-Array Radar Trailer beside launcher!
    const rx = -3.8, rz = 0.6;
    p.push(box(rx, 2.05, rz, 2.5, 0.48, 4.8, TAN), box(rx, 3.0, rz - 0.8, 2.3, 1.5, 2.2, OLV));
    for (const s of [-1, 1]) for (const wz of [rz - 1.4, rz + 1.4]) p.push(cylX(rx + s * 1.35, 1.72, wz, 0.48, 0.40, 0x161718));
    mesh(p, M.camo, root);

    // Rotating Brine Shield M903 4-Canister Quad-Pack Turret (tracks overhead bombers & enemy jets!)
    const launcher = new THREE.Group(); launcher.position.set(1.5, 2.35, 0.8); root.add(launcher);
    const lp = [cyl(0, 0.24, 0, 1.25, 0.48, OLV), box(0, 1.2, -0.6, 1.4, 1.8, 1.2, TAN)];
    const el = 0.66; // iconic 38° Brine Shield launch elevation!
    for (const sx of [-0.72, 0.72]) for (const sy of [1.45, 2.55]) {
      // Rectangular ribbed BS-104 missile canister + hazard band + dark muzzle cap
      lp.push(box(sx, sy, 0.6, 1.05, 0.92, 5.4, TAN, -el));
      lp.push(box(sx, sy + Math.sin(el) * 2.1, 0.6 + Math.cos(el) * 2.1, 1.10, 0.96, 0.35, 0xfacc15, -el));
      lp.push(box(sx, sy + Math.sin(el) * 2.72, 0.6 + Math.cos(el) * 2.72, 0.96, 0.84, 0.08, 0x1a1e24, -el));
      lp.push(box(sx, sy - Math.sin(el) * 2.72, 0.6 - Math.cos(el) * 2.72, 0.96, 0.84, 0.08, 0x333840, -el));
    }
    mesh(lp, M.plain, launcher);

    // Rotating AN/MPQ-53 Tilted Octagonal Phased-Array Radar Dish + Glowing Green Sky Scan Cone
    const radar = new THREE.Group(); radar.position.set(rx, 3.9, rz + 0.6); root.add(radar);
    const rp = [box(0, 0.7, 0, 2.8, 2.5, 0.55, TAN, -0.52), box(0, 0.72, 0.28, 2.3, 2.0, 0.08, 0x2c3642, -0.52), box(0, 1.5, 0.32, 0.9, 0.5, 0.08, 0x1e293b, -0.52)];
    mesh(rp, M.metal, radar);
    const scanBeam = new THREE.Mesh(
      new THREE.ConeGeometry(4.2, 38, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    scanBeam.rotation.x = -HP - 0.52; scanBeam.position.set(0, 11.0, 16.5); radar.add(scanBeam);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshBasicMaterial({ color: GRN, toneMapped: false }));
    led.position.set(rx, 5.7, rz + 0.4); root.add(led);
    decal(textMat("BRINE SHIELD AD", "#fde047", 256, 80, 44, "#14532d"), root, 1.5, 2.95, -2.93, 1.92, 0.62, 0, PI, 0);
    return { root, launcher, radar };
  }

  // =================================================================== ALLIED DEFENDING INTERCEPTORS (PK-14D & PK-22)
  function allyF14() {
    const root = new THREE.Group(); const af = new THREE.Group(); root.add(af);
    const G1 = 0x9aa6b4, G2 = 0x768290, BLK = 0x1a1f28, GLD = 0xfacc15;
    const S = [[9.8, 0.04, 0.04, 0, -0.04], [8.4, 0.46, 0.44, 0, -0.40], [6.4, 0.78, 0.72, 0, -0.62], [4.0, 1.25, 0.78, 0.04, -0.68], [1.4, 2.55, 0.68, 0.02, -0.68], [-2.6, 2.58, 0.60, 0, -0.64], [-5.8, 2.15, 0.52, 0, -0.54], [-7.4, 1.85, 0.36, 0, -0.40]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, G1), cylZ(0, 0, 10.6, 0.02, 1.6, 0x475569)];
    for (const s of [-1, 1]) {
      p.push(P(loft([ringZ(3.2, [[s * 0.9, -0.55], [s * 2.0, -0.55], [s * 1.9, -1.42], [s * 0.95, -1.42]]), ringZ(-6.8, [[s * 1.0, -0.35], [s * 2.05, -0.35], [s * 2.05, -1.25], [s * 1.0, -1.25]])]), null, G2));
      p.push(box(s * 1.45, -0.98, 3.22, 0.95, 0.78, 0.04, 0x080a0d));
      p.push(P(loft([ell(-6.8, 0.50, 0.50, -0.78, 12, s * 1.52), ell(-7.8, 0.44, 0.44, -0.78, 12, s * 1.52)], false, false), null, 0x4a4440));
      // Swept Grumman variable-geometry wings + horizontal stabilators + AIM-54 Phoenix missiles
      p.push(P(wing({ x: s * 2.2, y: 0.05, zLE: 2.2, zTE: -2.2, t: 0.28 }, { x: s * 7.8, y: -0.05, zLE: -2.8, zTE: -4.4, t: 0.07 }), null, G1));
      p.push(P(wing({ x: s * 1.9, y: -0.25, zLE: -4.8, zTE: -7.2, t: 0.14 }, { x: s * 4.8, y: -0.28, zLE: -6.8, zTE: -7.8, t: 0.05 }), null, G1));
      p.push(...missile(s * 0.75, -0.82, -0.4, 3.6, 0.13, 0xf8fafc, 0xfacc15), ...missile(s * 3.0, -0.42, 0.2, 2.7, 0.09, 0xf8fafc, 0x38bdf8));
    }
    mesh(p, M.air, af);
    // Iconic VF-84 Jolly Rogers black & gold outward-canted twin PK-14D tailfins!
    for (const s of [-1, 1]) {
      const tg = new THREE.Group(); tg.position.set(s * 1.75, 0.35, -4.6); tg.rotation.z = -s * 0.10; af.add(tg);
      mesh([P(fin(0, 3.2, 0.6, -2.5, -1.6, -3.1, 0.18, 0.06), null, BLK), P(fin(2.65, 3.2, -1.25, -3.0, -1.6, -3.1, 0.12, 0.06), null, GLD)], M.plain, tg);
    }
    const can = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, PI * 2, 0, HP), M.canopy); can.scale.set(0.58, 0.64, 2.4); can.position.set(0, 0.65, 4.8); af.add(can);
    mesh([sph(0, 0.96, 5.4, 0.18, 0.20, 0.18, 0x4e9a2c), sph(0, 0.96, 4.2, 0.18, 0.20, 0.18, 0xfacc15)], M.plain, af); // Pilot + RIO helmets!
    const burners = [afterburner(af, -1.52, -0.78, -7.9, 0.44, 4.6), afterburner(af, 1.52, -0.78, -7.9, 0.44, 4.6)];
    root.userData = { af, burners };
    return root;
  }

  function allyF22() {
    const root = new THREE.Group(); const af = new THREE.Group(); root.add(af);
    const S1 = 0x838c96, S2 = 0x626b76, GRN = 0x22c55e;
    const S = [[9.6, 0.04, 0.05, 0, -0.05], [8.2, 0.46, 0.38, 0, -0.30], [6.2, 0.86, 0.64, 0.04, -0.48], [3.6, 1.85, 0.60, 0.02, -0.58], [0.2, 2.35, 0.54, -0.02, -0.60], [-3.6, 2.20, 0.46, -0.04, -0.56], [-6.8, 1.65, 0.34, -0.04, -0.44]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, S1)];
    for (const s of [-1, 1]) {
      p.push(P(wing({ x: s * 1.9, y: -0.05, zLE: 2.6, zTE: -4.4, t: 0.26 }, { x: s * 6.9, y: -0.14, zLE: -1.6, zTE: -3.2, t: 0.06 }), null, S1));
      p.push(P(wing({ x: s * 4.4, y: -0.10, zLE: -0.5, zTE: -1.6, t: 0.10 }, { x: s * 6.4, y: -0.14, zLE: -1.6, zTE: -2.4, t: 0.05 }), null, GRN)); // green Dilly wing flash
      p.push(P(wing({ x: s * 1.8, y: -0.12, zLE: -5.2, zTE: -7.4, t: 0.12 }, { x: s * 4.5, y: -0.12, zLE: -6.8, zTE: -7.8, t: 0.04 }), null, S2));
      p.push(box(s * 0.85, -0.12, -7.2, 0.88, 0.52, 1.2, 0x45413e)); // 2D rectangular TVC nozzles
    }
    mesh(p, M.air, af);
    for (const s of [-1, 1]) {
      const tg = new THREE.Group(); tg.position.set(s * 1.65, 0.36, -4.6); tg.rotation.z = -s * 0.46; af.add(tg);
      mesh([P(fin(0, 2.85, 0.5, -2.6, -1.5, -3.1, 0.16, 0.05), null, S1), P(fin(2.2, 2.85, -1.1, -2.95, -1.5, -3.1, 0.10, 0.05), null, 0xfacc15)], M.plain, tg);
    }
    const can = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, PI * 2, 0, HP), M.gold); can.scale.set(0.58, 0.64, 2.15); can.position.set(0, 0.56, 5.2); af.add(can);
    const burners = [afterburner(af, -0.85, -0.12, -7.9, 0.42, 4.6), afterburner(af, 0.85, -0.12, -7.9, 0.42, 4.6)];
    root.userData = { af, burners };
    return root;
  }

  // =================================================================== KT-52 "SALSAGATOR" ATTACK HELICOPTER (Coaxial Twin-Rotor)
  function ka52() {
    const root = new THREE.Group();
    const SHK = 0x383f47, DK = 0x20252b, RED = 0xb91c1c, STL = 0x4b5563;
    const S = [[6.8, 0.06, 0.08, 0, -0.08], [5.8, 0.52, 0.42, -0.04, -0.45], [4.0, 0.96, 0.72, 0.04, -0.68], [1.4, 1.08, 0.96, 0.14, -0.74], [-2.2, 0.92, 0.88, 0.08, -0.62], [-6.8, 0.36, 0.42, 0, -0.26], [-8.4, 0.20, 0.30, 0, -0.18]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, SHK)];
    // Twin side turbine nacelles + exhaust baffles + stub weapons wings
    for (const s of [-1, 1]) {
      p.push(box(s * 1.15, 0.62, -0.4, 0.62, 0.68, 3.6, DK));
      p.push(P(wing({ x: s * 1.0, y: 0.18, zLE: 0.8, zTE: -1.4, t: 0.24 }, { x: s * 3.8, y: -0.05, zLE: -0.2, zTE: -1.3, t: 0.08 }), null, SHK));
      // 6-tube Vikhr ATGM rack + S-8 rocket pod under each wing!
      p.push(cylZ(s * 2.1, -0.28, -0.1, 0.26, 1.6, STL), box(s * 3.1, -0.26, -0.3, 0.56, 0.38, 1.9, DK));
      p.push(cylX(s * 0.85, -1.05, 1.6, 0.28, 0.22, 0x141517)); // main wheels
    }
    p.push(sph(0, -0.46, 5.2, 0.34, 0.30, 0.34, 0x111827)); // chin GOES-451 FLIR ball
    p.push(cylZ(0.85, -0.52, 3.2, 0.08, 2.4, 0x1f2937)); // starboard 30mm 2A42 autocannon!
    // Swept vertical tailfin + horizontal stabilizer w/ endplates
    p.push(P(fin(0.2, 2.5, -6.2, -8.3, -7.8, -8.9, 0.20, 0.08), null, SHK));
    p.push(box(0, 0.45, -7.8, 3.4, 0.14, 0.9, SHK));
    for (const s of [-1, 1]) p.push(box(s * 1.68, 0.45, -7.8, 0.12, 0.95, 0.85, RED));
    // Rotor mast shaft
    p.push(cyl(0, 1.9, 0.2, 0.18, 2.0, STL));
    mesh(p, M.camo, root);
    const can = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, PI * 2, 0, HP), M.canopy);
    can.scale.set(0.84, 0.62, 1.95); can.position.set(0, 0.58, 3.0); root.add(can);
    for (const s of [-1, 1]) decal(starMat, root, s * 0.14, 1.45, -7.6, 0.85, 0.85, 0, s * HP, 0);
    // Iconic Kamov dual counter-rotating coaxial 3-blade rotors!
    const mkRot = (ry) => {
      const rg = new THREE.Group(); rg.position.set(0, ry, 0.2);
      const rp = [cyl(0, 0, 0, 0.36, 0.22, DK)];
      for (let i = 0; i < 3; i++) {
        const a = i * (PI * 2 / 3);
        rp.push(box(Math.sin(a) * 3.1, 0, Math.cos(a) * 3.1, 0.32, 0.05, 6.0, 0x181c22, 0, a));
        rp.push(box(Math.sin(a) * 5.8, 0, Math.cos(a) * 5.8, 0.33, 0.06, 0.45, 0xfacc15, 0, a));
      }
      mesh(rp, M.plain, rg); root.add(rg); return rg;
    };
    const rotTop = mkRot(2.85), rotBot = mkRot(2.15);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false }));
    badge.position.set(0, 4.6, 0); root.add(badge);
    root.userData = { rotTop, rotBot, badge };
    return root;
  }

  // =================================================================== MT-26 "BIG BRUSCHETTA" HEAVY TRANSPORT HELICOPTER
  function mi26() {
    const root = new THREE.Group();
    const OLV = 0x525d49, GY = 0x6c757d, DK = 0x262b30;
    const S = [[11.5, 0.15, 0.1, 0, -0.3], [10.4, 1.4, 1.2, 0.1, -1.2], [7.8, 2.25, 2.15, 0.2, -1.75], [2.0, 2.4, 2.25, 0.15, -1.85], [-4.5, 2.2, 2.1, 0.1, -1.55], [-8.8, 1.1, 1.5, 0.4, -0.2], [-15.8, 0.45, 1.15, 0.6, 0.35]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, OLV)];
    // Twin huge Lotarato D-36 overhead engine cowlings + rotor gearbox doghouse
    p.push(box(0, 2.75, 1.4, 2.4, 1.25, 7.6, DK));
    for (const s of [-1, 1]) {
      p.push(cylZ(s * 0.92, 2.78, 5.1, 0.48, 0.9, 0x111317), cylZ(s * 0.92, 2.72, -2.5, 0.44, 0.9, 0x3b3532));
      p.push(box(s * 2.1, -1.25, -1.0, 0.85, 1.0, 2.8, GY), cylX(s * 2.35, -2.15, -1.0, 0.56, 0.52, 0x141517));
    }
    p.push(cylX(0, -2.15, 7.8, 0.44, 0.65, 0x141517)); // nose twin wheel
    p.push(P(fin(1.0, 5.2, -13.4, -16.4, -15.6, -17.4, 0.42, 0.16), null, OLV));
    p.push(box(0, 1.8, -14.8, 4.6, 0.20, 1.1, OLV));
    mesh(p, M.camo, root);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 1.6), M.canopy); glass.position.set(0, 1.05, 9.6); glass.rotation.x = 0.25; root.add(glass);
    for (const s of [-1, 1]) decal(starMat, root, s * 0.24, 3.4, -15.6, 1.5, 1.5, 0, s * HP, 0);
    // Hinged rear clamshell troop-drop ramp!
    const ramp = new THREE.Group(); ramp.position.set(0, -1.55, -5.0);
    mesh([box(0, 0.75, -1.9, 2.8, 0.24, 3.8, GY)], M.metal, ramp); root.add(ramp);
    // Colossal 8-blade Mt-26 main rotor!
    const mainRot = new THREE.Group(); mainRot.position.set(0, 3.85, 1.2);
    const mr = [cyl(0, 0, 0, 0.75, 0.45, DK)];
    for (let i = 0; i < 8; i++) {
      const a = i * (PI / 4);
      mr.push(box(Math.sin(a) * 6.4, 0, Math.cos(a) * 6.4, 0.42, 0.06, 12.6, 0x1d2229, 0, a));
    }
    mesh(mr, M.plain, mainRot); root.add(mainRot);
    const tailRot = new THREE.Group(); tailRot.position.set(0.65, 4.6, -16.2);
    const tr = [cylX(0, 0, 0, 0.28, 0.3, DK)];
    for (let i = 0; i < 5; i++) {
      const a = i * (PI * 2 / 5);
      tr.push(box(0, Math.sin(a) * 1.45, Math.cos(a) * 1.45, 0.08, 0.24, 2.8, 0x181c22, a, 0));
    }
    mesh(tr, M.plain, tailRot); root.add(tailRot);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), new THREE.MeshBasicMaterial({ color: 0xf97316, toneMapped: false }));
    badge.position.set(0, 6.2, 1.2); root.add(badge);
    root.userData = { mainRot, tailRot, ramp, badge };
    return root;
  }

  // =================================================================== ARMORED TOMATO WAR TRAIN BOSS (Locomotive + Turret Cars)
  function warTrainLoco() {
    const root = new THREE.Group();
    const CRM = 0x7f1d1d, STL = 0x2c323b, DK = 0x16191e, GLD = 0xfacc15;
    const p = [
      box(0, 1.4, 0, 3.8, 1.1, 16.4, DK), // armored underframe
      box(0, 3.1, -0.4, 3.6, 2.4, 14.2, CRM), // riveted red-steel armored body
      box(0, 3.3, 6.2, 3.2, 2.2, 2.8, STL, 0.24), // sloped front glacis armor
      // Giant V-shaped steel ramming plow on nose!
      box(-0.9, 1.2, 8.5, 2.1, 1.8, 0.35, STL, -0.18, 0.42),
      box(0.9, 1.2, 8.5, 2.1, 1.8, 0.35, STL, -0.18, -0.42),
      // Raised armored command cab + viewing slits + exhaust stack
      box(0, 4.75, 2.2, 3.3, 1.4, 4.4, STL),
      box(0, 4.85, 4.42, 2.5, 0.38, 0.12, 0xfef08a), // armored cab visor glow
      cyl(0, 5.2, -3.5, 0.52, 2.4, DK), // heavy diesel stack
      box(0, 4.42, -0.4, 3.66, 0.18, 14.3, GLD) // gold trim stripe
    ];
    for (const s of [-1, 1]) {
      p.push(box(s * 1.94, 1.2, 0, 0.24, 1.35, 14.8, STL)); // armored wheel skirts
      for (const wz of [-5.8, -3.8, -1.8, 1.8, 3.8, 5.8]) p.push(cylX(s * 1.62, 0.62, wz, 0.62, 0.28, 0x111317));
    }
    mesh(p, M.hull, root);
    for (const s of [-1, 1]) {
      decal(textMat("KETCHUP EXPRESS", "#fde047", 512, 96, 52, "#7f1d1d"), root, s * 1.82, 3.1, -1.2, 7.2, 1.3, 0, s * HP, 0);
      decal(starMat, root, s * 1.67, 4.75, 2.2, 1.15, 1.15, 0, s * HP, 0);
    }
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b3b, toneMapped: false }));
    hl.position.set(0, 3.9, 7.6); root.add(hl);
    // Rotating Roof Twin-Autocannon Turret!
    const turret = new THREE.Group(); turret.position.set(0, 4.45, -5.0);
    mesh([cyl(0, 0.45, 0, 1.2, 0.85, STL), cylZ(-0.28, 0.55, 1.8, 0.10, 3.0, DK), cylZ(0.28, 0.55, 1.8, 0.10, 3.0, DK)], M.metal, turret);
    root.add(turret);
    root.userData = { turret };
    return root;
  }

  function warTrainCar(kind = "tank") {
    const root = new THREE.Group();
    const CRM = 0x7f1d1d, STL = 0x333a44, DK = 0x181c22;
    const p = [
      box(0, 1.25, 0, 3.7, 0.9, 15.6, DK),
      box(0, 2.25, -7.5, 3.7, 1.3, 0.45, CRM), box(0, 2.25, 7.5, 3.7, 1.3, 0.45, CRM)
    ];
    for (const s of [-1, 1]) {
      p.push(box(s * 1.78, 2.25, 0, 0.24, 1.3, 15.2, CRM));
      for (const wz of [-5.4, -3.6, 3.6, 5.4]) p.push(cylX(s * 1.56, 0.58, wz, 0.58, 0.26, 0x111317));
    }
    mesh(p, M.hull, root);
    const turret = new THREE.Group(); turret.position.set(0, 1.8, 0);
    if (kind === "aa") {
      const tp = [box(0, 0.85, 0, 2.5, 1.35, 2.8, STL), box(0, 1.85, -0.8, 1.8, 0.85, 0.3, 0x64748b)]; // ZSU radar dish
      for (const sx of [-0.45, -0.15, 0.15, 0.45]) tp.push(cylZ(sx, 1.15, 1.8, 0.07, 3.2, DK, -0.35));
      mesh(tp, M.metal, turret);
    } else {
      mesh([
        box(0, 0.85, 0, 2.8, 1.05, 3.2, STL),
        box(0, 0.85, 1.65, 2.2, 0.85, 0.65, STL, 0.25),
        box(0, 1.48, -0.4, 1.1, 0.35, 1.2, DK),
        cylZ(0, 0.95, 3.2, 0.13, 5.6, DK), cylZ(0, 0.95, 3.5, 0.20, 0.9, CRM)
      ], M.metal, turret);
    }
    root.add(turret);
    root.userData = { turret };
    return root;
  }

  // =================================================================== PLAYABLE AH-64D PICKLEHAWK ("PICKLE PICKLEHAWK")
  function apacheModel() {
    const root = new THREE.Group();
    const OLV = 0x3b4932, DK = 0x1d231c, GLD = 0xfacc15, STL = 0x374151;
    const S = [[6.8, 0.12, 0.18, 0, -0.22], [5.4, 0.56, 0.52, -0.05, -0.58], [3.6, 0.82, 0.92, 0.05, -0.78], [0.8, 0.94, 1.12, 0.15, -0.85], [-2.4, 0.78, 0.95, 0.05, -0.68], [-7.8, 0.28, 0.42, 0, -0.22], [-9.2, 0.16, 0.30, 0, -0.16]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, OLV)];
    // Side EFAB avionics sponsons + twin T700 turbine pods + stub wings + Hellfires & Hydrill pods
    for (const s of [-1, 1]) {
      p.push(box(s * 0.96, -0.45, 1.2, 0.55, 0.65, 4.4, OLV));
      p.push(cylZ(s * 1.15, 0.65, -0.4, 0.36, 3.0, DK));
      p.push(P(wing({ x: s * 0.88, y: 0.08, zLE: 0.9, zTE: -1.1, t: 0.22 }, { x: s * 3.15, y: -0.12, zLE: 0.1, zTE: -1.0, t: 0.08 }), null, OLV));
      p.push(cylZ(s * 1.85, -0.35, 0.0, 0.25, 1.45, STL)); // 19-tube Hydrill-70 rocket pod
      for (const mx of [2.55, 2.90]) p.push(...missile(s * mx, -0.36, 0.1, 1.7, 0.09, 0x181b20, GLD)); // AGM-114 Hellbrine rails!
      p.push(cylX(s * 1.05, -1.25, 1.4, 0.30, 0.24, 0x141517));
    }
    p.push(cylX(0, -0.58, -8.8, 0.18, 0.16, 0x141517)); // tailwheel
    p.push(box(0, -0.25, 6.2, 0.72, 0.58, 0.95, DK), sph(0, -0.28, 6.72, 0.22, 0.20, 0.16, 0x38bdf8)); // TADS/PNVS nose turret!
    p.push(P(fin(0.2, 2.6, -7.2, -9.2, -8.5, -9.8, 0.24, 0.08), null, OLV));
    p.push(box(0, 0.55, -8.6, 2.8, 0.12, 0.72, OLV)); // low stabilator
    mesh(p, M.camo, root);
    // Stepped tandem flat-pane armored glass canopy + Pilot & Gunner helmets!
    const can = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.88, 3.4), M.canopy); can.position.set(0, 0.95, 2.3); can.rotation.x = 0.16; root.add(can);
    mesh([sph(0, 1.05, 3.0, 0.18, 0.20, 0.18, 0x4ade80), sph(0, 1.24, 1.6, 0.18, 0.20, 0.18, 0xfacc15)], M.plain, root);
    // Under-chin M230 30mm Chain Gun!
    const gun = new THREE.Group(); gun.position.set(0, -0.92, 4.4);
    mesh([box(0, 0, 0, 0.34, 0.34, 0.8, DK), cylZ(0, -0.05, 1.15, 0.06, 2.0, 0x181b20)], M.metal, gun);
    root.add(gun);
    // 4-Blade Main Rotor + iconic AH-64D AN/APG-78 Longbow Mast Radar Cheese-Wheel!
    const mainRot = new THREE.Group(); mainRot.position.set(0, 2.25, 0.3);
    const mr = [cyl(0, -0.3, 0, 0.22, 0.9, STL), cyl(0, 0.42, 0, 0.72, 0.42, OLV), cyl(0, 0.42, 0, 0.76, 0.10, GLD)];
    for (let i = 0; i < 4; i++) {
      const a = i * HP;
      mr.push(box(Math.sin(a) * 3.8, 0, Math.cos(a) * 3.8, 0.34, 0.05, 7.4, 0x181c22, 0, a));
      mr.push(box(Math.sin(a) * 7.2, 0, Math.cos(a) * 7.2, 0.35, 0.06, 0.48, GLD, 0, a));
    }
    mesh(mr, M.plain, mainRot); root.add(mainRot);
    // Iconic X-shaped scissors tail rotor!
    const tailRot = new THREE.Group(); tailRot.position.set(-0.45, 2.15, -9.1);
    const tr = [cylX(0, 0, 0, 0.20, 0.22, DK)];
    for (const a of [0.35, 1.5, 3.49, 4.64]) tr.push(box(0, Math.sin(a) * 0.95, Math.cos(a) * 0.95, 0.06, 0.16, 1.85, 0x181c22, a, 0));
    mesh(tr, M.plain, tailRot); root.add(tailRot);
    for (const s of [-1, 1]) decal(textMat("DILLY ARMY", "#fde047", 256, 64, 34, "#2c3824"), root, s * 0.80, 0.18, -3.8, 2.6, 0.62, 0, s * HP, 0);
    root.userData = { mainRot, tailRot, gun };
    return root;
  }

  // =================================================================== PLAYABLE PB-2 SPIRIT STEALTH FLYING-WING BOMBER
  function b2Model() {
    const root = new THREE.Group();
    const STL = 0x262b33, DK = 0x171b21, GRN = 0x22c55e;
    // True sawtooth-trailing-edge stealth flying wing (28m wingspan, 12m length)!
    const S = [[6.8, 0.08, 0.12, 0, -0.10], [5.4, 1.85, 0.68, 0.05, -0.45], [2.6, 3.85, 1.12, 0.12, -0.68], [-0.8, 4.65, 1.05, 0.05, -0.70], [-3.8, 3.45, 0.62, 0, -0.45], [-6.2, 0.12, 0.08, 0, -0.08]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, STL)];
    for (const s of [-1, 1]) {
      // Swept stealth wing panels creating the iconic double-W PB-2 sawtooth trailing edge!
      p.push(P(wing({ x: s * 2.4, y: 0.02, zLE: 4.4, zTE: -4.2, t: 0.72 }, { x: s * 8.2, y: -0.08, zLE: 0.6, zTE: -2.4, t: 0.34 }), null, STL));
      p.push(P(wing({ x: s * 8.0, y: -0.08, zLE: 0.7, zTE: -2.4, t: 0.34 }, { x: s * 14.4, y: -0.18, zLE: -4.6, zTE: -6.4, t: 0.10 }), null, STL));
      // Recessed dorsal serrated S-duct engine intakes + dark exhaust troughs
      p.push(box(s * 3.1, 0.72, 0.8, 1.9, 0.55, 3.6, DK, 0, -s * 0.18));
      p.push(box(s * 3.1, 0.52, -2.2, 1.65, 0.28, 2.2, 0x0b0e13));
      // Subtle green stealth tactical wing chevron
      p.push(P(wing({ x: s * 9.8, y: -0.02, zLE: -0.9, zTE: -2.0, t: 0.05 }, { x: s * 12.2, y: -0.12, zLE: -2.8, zTE: -3.7, t: 0.04 }), null, GRN));
    }
    mesh(p, M.air, root);
    // Flush faceted tinted stealth cockpit canopy (4 iconic dark windshield panes!)
    const can = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, PI * 2, 0, HP), M.gold);
    can.scale.set(1.38, 0.58, 1.75); can.position.set(0, 0.78, 3.6); root.add(can);
    // Animated split ventral rotary JDAM bomb-bay doors!
    const bayL = new THREE.Group(); bayL.position.set(-1.1, -0.72, -0.4);
    mesh([box(0.52, 0, 0, 1.04, 0.12, 4.8, DK)], M.plain, bayL); root.add(bayL);
    const bayR = new THREE.Group(); bayR.position.set(1.1, -0.72, -0.4);
    mesh([box(-0.52, 0, 0, 1.04, 0.12, 4.8, DK)], M.plain, bayR); root.add(bayR);
    // Subtle recessed dorsal exhaust glow strips
    const burners = [];
    for (const s of [-1, 1]) {
      const eg = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.14, 0.9), new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, toneMapped: false }));
      eg.position.set(s * 3.1, 0.54, -3.1); root.add(eg); burners.push(eg);
    }
    root.userData = { bayL, bayR, burners };
    return root;
  }

  // =================================================================== ORBITING PKC-35 STRATOTANKER (Mid-Air Refueling!)
  function kc135Model() {
    const root = new THREE.Group();
    const GY = 0xb8c2cc, GY2 = 0x8d99a6, DK = 0x1e252e, GLD = 0xfacc15;
    const S = [[18.5, 0.1, 0.08, 0, -0.08], [16.5, 1.4, 1.35, 0, -1.3], [12.0, 2.05, 2.05, 0, -1.95], [0, 2.1, 2.1, 0, -2.0], [-11.5, 1.95, 1.95, 0, -1.8], [-17.5, 0.95, 1.15, 0.35, -0.35], [-19.8, 0.25, 0.55, 0.25, 0.1]];
    const p = [P(loft(S.map(([z, w, yt, yc, yb]) => chine(z, w, yt, yc, yb))), null, GY)];
    for (const s of [-1, 1]) {
      // Swept Boeing 707 / PKC-35 wings (38m wingspan!) + 4 underslung CFM56 turbofan pods!
      p.push(P(wing({ x: s * 1.9, y: -0.35, zLE: 5.5, zTE: -3.2, t: 0.85 }, { x: s * 19.2, y: 0.95, zLE: -6.8, zTE: -9.5, t: 0.22 }), null, GY));
      p.push(P(wing({ x: s * 1.1, y: 0.45, zLE: -13.4, zTE: -17.6, t: 0.32 }, { x: s * 7.8, y: 0.72, zLE: -17.4, zTE: -19.2, t: 0.10 }), null, GY2));
      for (const [ex, ey, ez] of [[6.8, -1.35, 2.6], [12.4, -0.75, -1.4]]) {
        p.push(box(s * ex, ey + 0.95, ez - 0.5, 0.36, 1.25, 2.2, GY2));
        p.push(cylZ(s * ex, ey, ez, 0.82, 3.8, GY2), cylZ(s * ex, ey, ez + 1.92, 0.68, 0.15, 0x0b0e13));
      }
    }
    p.push(P(fin(1.5, 9.6, -11.8, -18.8, -16.8, -20.2, 0.58, 0.18), null, GY));
    p.push(P(fin(7.8, 9.6, -15.6, -19.7, -16.8, -20.2, 0.62, 0.20), null, GLD));
    mesh(p, M.air, root);
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.78, 1.4), M.canopy); cockpit.position.set(0, 0.95, 15.6); cockpit.rotation.x = 0.28; root.add(cockpit);
    for (const s of [-1, 1]) decal(textMat("DILLY AIR FORCE · PKC-35", "#0f172a", 512, 80, 34, "#e2e8f0"), root, s * 2.08, 0.45, 3.5, 9.8, 1.35, 0, s * HP, 0);
    // Articulated Telescoping Flying Refueling Boom + Glowing Green Alignment Strip!
    const boom = new THREE.Group(); boom.position.set(0, -1.45, -15.2);
    const bp = [cylZ(0, 0, -5.8, 0.22, 11.6, 0x475569), box(0, 0.35, -7.8, 2.8, 0.14, 0.95, GLD)];
    mesh(bp, M.metal, boom);
    const tipGlow = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false }));
    tipGlow.position.set(0, 0, -11.6); boom.add(tipGlow);
    boom.rotation.x = 0.46; // angled 26° down behind tail ready for mid-air jet contact!
    root.add(boom);
    // Illuminated belly director light bar so pilots can line up cleanly!
    const guideBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 6.2), new THREE.MeshBasicMaterial({ color: 0x22c55e, toneMapped: false }));
    guideBar.position.set(0, -2.02, 2.0); root.add(guideBar);
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false }));
    strobe.position.set(0, 9.8, -18.5); root.add(strobe);
    root.userData = { boom, strobe, tipGlow };
    return root;
  }

  const kit = {
    tankT90, apcBTR82, trooperRu, landingCraft, su35, su57, tu160,
    sovremenny, typhoon, ketchupov, samSite, patriotBattery, allyF14, allyF22,
    ka52, mi26, warTrainLoco, warTrainCar, apacheModel, b2Model, kc135Model,
    M
  };
  REAL_MOD.upgradeKit(kit, C); // swap in the realistic builders (same userData contracts)
  C.__enemyKit = kit;
  return kit;
}
