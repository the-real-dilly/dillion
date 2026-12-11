// Dilly Motorsport - procedural track scenery: road bands (asphalt, kerbs, run-off, apron, pit lane),
// walls/barriers, start gantry, pit garages, grandstands, terrain, trees / city / lights. No external assets.
import * as THREE from "three";
import { clamp, lerp, smoothstep, mulberry32, fbm2 } from "./util.js?v=20261211011758";
import { posAt, wrapS, dS, inRange, trackQuery, S_ASPHALT, S_KERB, S_GRASS, S_GRAVEL, S_APRON } from "./tracks.js?v=20261211011758";

// ---------------------------------------------------------------------------------------------
// canvas textures
// ---------------------------------------------------------------------------------------------
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  t.encoding = THREE.sRGBEncoding;
  return t;
}
function speckle(g, w, h, base, spread, n, rnd, size = 1) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let k = 0; k < n; k++) {
    const v = (rnd() - 0.5) * spread;
    const l = clamp(0.5 + v, 0, 1) * 255 | 0;
    g.fillStyle = `rgba(${l},${l},${l},${0.08 + rnd() * 0.12})`;
    g.fillRect(rnd() * w, rnd() * h, size + rnd() * size, size + rnd() * size);
  }
}
const TEX = {};
function textures(night) {
  const key = night ? "n" : "d";
  if (TEX[key]) return TEX[key];
  const rnd = mulberry32(7);
  const T = {};
  T.asphalt = canvasTex(256, 256, (g, w, h) => {
    speckle(g, w, h, "#4a4c50", 0.9, 9000, rnd, 1);
    // faint rubbered-in streaks
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(20,20,22,${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * w, 0, 2 + rnd() * 10, h); }
  });
  T.pit = canvasTex(256, 256, (g, w, h) => speckle(g, w, h, "#5d6066", 0.7, 7000, rnd, 1));
  T.apron = canvasTex(256, 256, (g, w, h) => speckle(g, w, h, "#7a7d82", 0.6, 6000, rnd, 1));
  T.grass = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#4f8a34"; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 14000; k++) { const v = rnd(); g.fillStyle = v < 0.5 ? `rgba(40,90,30,0.25)` : `rgba(120,170,70,0.18)`; g.fillRect(rnd() * w, rnd() * h, 1, 2 + rnd() * 3); }
    // mowing stripes
    for (let k = 0; k < 4; k++) { g.fillStyle = "rgba(255,255,255,0.035)"; g.fillRect(0, k * 64, w, 32); }
  });
  T.gravel = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#c8b38a"; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 12000; k++) { const l = 150 + rnd() * 90 | 0; g.fillStyle = `rgba(${l},${l - 15},${l - 45},0.6)`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
  });
  T.kerb = canvasTex(64, 256, (g, w, h) => {
    for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? "#f2f2f2" : "#d8262e"; g.fillRect(0, k * 64, w, 64); }
    g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(w - 8, 0, 8, h);
  });
  T.concrete = canvasTex(128, 128, (g, w, h) => { speckle(g, w, h, "#c9cbc8", 0.5, 2500, rnd, 1); g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(0, 0, 2, h); });
  T.safer = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = "#eef1f4"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1f5fb0"; g.fillRect(0, h * 0.62, w, h * 0.16);
    g.fillStyle = "#2a8a3a"; g.fillRect(0, h * 0.8, w, h * 0.08);
    g.fillStyle = "rgba(0,0,0,0.15)"; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h);
  });
  T.tyres = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = "#16171a"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = "#26282c"; g.beginPath(); g.arc(x * 16 + 8 + (y % 2) * 4, y * 16 + 8, 7, 0, 7); g.fill();
      g.fillStyle = "#0d0d0f"; g.beginPath(); g.arc(x * 16 + 8 + (y % 2) * 4, y * 16 + 8, 3, 0, 7); g.fill();
    }
    g.fillStyle = "#e7e7e7"; g.fillRect(0, h - 10, w, 10); g.fillStyle = "#d8262e"; for (let x = 0; x < w; x += 32) g.fillRect(x, h - 10, 16, 10);
  });
  T.armco = canvasTex(128, 32, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#d9dde2"); gr.addColorStop(0.5, "#8f969e"); gr.addColorStop(1, "#c2c7cc");
    g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, h * 0.45, w, 2);
  });
  T.fence = canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = "rgba(190,195,200,0.85)"; g.lineWidth = 1.2;
    for (let k = -64; k < 128; k += 8) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, h); g.stroke(); g.beginPath(); g.moveTo(k + 64, 0); g.lineTo(k, h); g.stroke(); }
  });
  T.check = canvasTex(64, 64, (g, w, h) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? "#111" : "#f4f4f4"; g.fillRect(x * 16, y * 16, 16, 16); } });
  T.crowd = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = "#3a3f4a"; g.fillRect(0, 0, w, h);
    const cols = ["#e94f4f", "#f2c14e", "#4fb0e9", "#f4f4f4", "#7cd36b", "#c77de8", "#ff8c42", "#2d2d2d"];
    for (let y = 0; y < h; y += 8) { g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, y + 6, w, 2); for (let x = 0; x < w; x += 4) { if (rnd() < 0.85) { g.fillStyle = cols[(rnd() * cols.length) | 0]; g.fillRect(x, y + 1 + rnd() * 2, 3, 4); } } }
  });
  T.garage = canvasTex(512, 64, (g, w, h) => {
    const cols = ["#2f8f4e", "#d8262e", "#1f5fb0", "#f2c14e", "#7b3fb5", "#ef7d22", "#20a5a5", "#3a3a3a"];
    for (let k = 0; k < 8; k++) {
      g.fillStyle = "#e9ebee"; g.fillRect(k * 64, 0, 64, h);
      g.fillStyle = cols[k]; g.fillRect(k * 64 + 6, 14, 52, h - 14);
      g.fillStyle = "rgba(255,255,255,0.18)"; for (let y = 18; y < h; y += 6) g.fillRect(k * 64 + 6, y, 52, 1);
      g.fillStyle = "#1c1d20"; g.fillRect(k * 64, 0, 64, 10);
    }
  });
  T.windows = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = night ? "#15171d" : "#8d97a6"; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 12) for (let x = 4; x < w; x += 10) {
      const lit = rnd() < (night ? 0.45 : 0.15);
      g.fillStyle = night ? (lit ? (rnd() < 0.5 ? "#ffd98a" : "#fff1c9") : "#262a33") : (lit ? "#dfe8f3" : "#5d6b80");
      g.fillRect(x, y, 6, 8);
    }
  }, true);
  T.lines = canvasTex(8, 8, (g) => { g.fillStyle = "#f2f2f2"; g.fillRect(0, 0, 8, 8); });
  TEX[key] = T;
  return T;
}

// ---------------------------------------------------------------------------------------------
// geometry builder
// ---------------------------------------------------------------------------------------------
class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.idx = []; this.vc = false; }
  vert(x, y, z, u, v, nx = 0, ny = 1, nz = 0, col = null) {
    this.p.push(x, y, z); this.uv.push(u, v); this.n.push(nx, ny, nz);
    if (col) { this.vc = true; this.c.push(col[0], col[1], col[2]); } else this.c.push(1, 1, 1);
    return this.p.length / 3 - 1;
  }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  geo(computeNormals = true) {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.vc) g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.idx);
    if (computeNormals) g.computeVertexNormals(); else g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.computeBoundingSphere();
    return g;
  }
}
// box at (x,y,z) with yaw, size (w,h,d) into a builder (uv = world metres / scale)
function boxInto(B, x, y, z, yaw, w, h, d, us = 1) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  const hw = w / 2, hd = d / 2;
  const faces = [
    [[-hw, 0, hd], [hw, 0, hd], [hw, h, hd], [-hw, h, hd], w],
    [[hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd], w],
    [[hw, 0, hd], [hw, 0, -hd], [hw, h, -hd], [hw, h, hd], d],
    [[-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd], d],
    [[-hw, h, hd], [hw, h, hd], [hw, h, -hd], [-hw, h, -hd], w]
  ];
  for (const f of faces) {
    const L = f[4];
    const a = B.vert(...P(...f[0]), 0, 0), b = B.vert(...P(...f[1]), L / us, 0), cc = B.vert(...P(...f[2]), L / us, h / us), dd = B.vert(...P(...f[3]), 0, h / us);
    B.quad(a, b, cc, dd);
  }
}

const SURF_KEY = ["asphalt", "kerb", "grass", "gravel", "apron"];
const WALL_H = [0, 1.05, 1.25, 0.95, 0.75, 1.1];

// ---------------------------------------------------------------------------------------------
// main entry
// ---------------------------------------------------------------------------------------------
export function buildTrackScene(T, def, quality = "medium") {
  const env = def.env || {};
  const night = env.sky === "night";
  const tx = textures(night);
  const group = new THREE.Group(); group.name = "track:" + T.id;
  const hi = quality === "high", lo = quality === "low";
  const step = lo ? 4 : 2; // metres between cross-sections
  const n = Math.ceil(T.L / step);
  const P = T.pit;
  const _a = {}, _b = {};
  const mats = {
    asphalt: new THREE.MeshStandardMaterial({ map: tx.asphalt, roughness: 0.92, metalness: 0 }),
    pit: new THREE.MeshStandardMaterial({ map: tx.pit, roughness: 0.9 }),
    apron: new THREE.MeshStandardMaterial({ map: tx.apron, roughness: 0.9 }),
    kerb: new THREE.MeshStandardMaterial({ map: tx.kerb, roughness: 0.7 }),
    grass: new THREE.MeshStandardMaterial({ map: tx.grass, roughness: 1 }),
    gravel: new THREE.MeshStandardMaterial({ map: tx.gravel, roughness: 1 }),
    lines: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c400, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    check: new THREE.MeshStandardMaterial({ map: tx.check, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
  };
  const B = { asphalt: new Builder(), pit: new Builder(), apron: new Builder(), kerb: new Builder(), grass: new Builder(), gravel: new Builder() };
  // ---- road bands: per cross-section stations from the far left wall to the far right wall
  const sideStations = (i, side) => {
    const wl = side < 0 ? T.wl[i] : T.wr[i], k = side < 0 ? T.kL[i] : T.kR[i];
    const aW = side < 0 ? T.aWL[i] : T.aWR[i], bW = side < 0 ? T.bWL[i] : T.bWR[i];
    const s = i * T.ds;
    let outer = wl + k + aW + bW;
    const pitSide = P && P.side === side && inRange(T, s, P.sIn - 4, P.sOut + 4);
    if (pitSide) outer = Math.max(outer, P.laneOut + 0.2);
    const st = [wl, wl + Math.max(k, 0.01), wl + k + Math.max(aW, 0.01)];
    const rest = outer - st[2];
    for (let q = 1; q <= 6; q++) st.push(st[2] + rest * q / 6);
    return st.map((v) => v * side);
  };
  const lat0 = [];
  const sec = [];
  for (let k = 0; k <= n; k++) {
    const s = Math.min(k * step, T.L);
    const i = Math.floor(wrapS(T, s) / T.ds) % T.n;
    const L = sideStations(i, -1).reverse(), R = sideStations(i, 1);
    const lats = L.concat([0], R);
    const pts = lats.map((lat) => { const p = posAt(T, s, lat, _a); return { x: p.x, y: p.y, z: p.z, lat }; });
    sec.push({ s, pts });
    lat0.push(lats);
  }
  for (let k = 0; k < n; k++) {
    const A = sec[k], C = sec[k + 1];
    const m = A.pts.length;
    for (let q = 0; q < m - 1; q++) {
      const la = (A.pts[q].lat + A.pts[q + 1].lat) / 2;
      const sm = (A.s + C.s) / 2;
      const pm = posAt(T, sm, la, _b);
      let key = SURF_KEY[pm.surf] || "asphalt";
      if (pm.inPit || (P && Math.abs(la) > (P.side < 0 ? T.wl[0] : T.wr[0]) + 0.5 && inRange(T, sm, P.sIn, P.sOut) && Math.sign(la) === P.side && Math.abs(la) <= P.laneOut + 0.3 && Math.abs(la) >= P.laneIn - 0.5 && pm.surf === S_ASPHALT)) key = "pit";
      const b = B[key];
      const u0 = A.pts[q].lat / 4, u1 = A.pts[q + 1].lat / 4;
      const v0 = A.s / 4, v1 = C.s / 4;
      const kv = key === "kerb" ? 0.5 : 1;
      const i0 = b.vert(A.pts[q].x, A.pts[q].y, A.pts[q].z, u0, v0 * kv), i1 = b.vert(A.pts[q + 1].x, A.pts[q + 1].y, A.pts[q + 1].z, u1, v0 * kv);
      const i2 = b.vert(C.pts[q + 1].x, C.pts[q + 1].y, C.pts[q + 1].z, u1, v1 * kv), i3 = b.vert(C.pts[q].x, C.pts[q].y, C.pts[q].z, u0, v1 * kv);
      b.quad(i0, i1, i2, i3);
    }
  }
  for (const key in B) { const g = B[key].geo(); if (g) { const m = new THREE.Mesh(g, mats[key]); m.receiveShadow = true; m.name = "surf:" + key; group.add(m); } }

  // ---- painted lines: edge lines, pit lane line, start line, grid boxes
  const LB = new Builder(), YB = new Builder(), CB = new Builder();
  const strip = (Bd, s0, s1, latA, latB, lift = 0.02, ds = 4) => {
    let prev = null;
    for (let s = s0; s <= s1 + 1e-6; s += ds) {
      const a = posAt(T, s, latA, {}), b = posAt(T, s, latB, {});
      const ia = Bd.vert(a.x, a.y + lift, a.z, 0, s), ib = Bd.vert(b.x, b.y + lift, b.z, 1, s);
      if (prev) Bd.quad(prev[0], prev[1], ib, ia);
      prev = [ia, ib];
    }
  };
  if (T.kind !== "oval" || true) {
    // edge lines all round (white), skipping the pit-lane mouth on the pit side
    for (let s = 0; s < T.L; s += 40) {
      const i = Math.floor(s / T.ds) % T.n;
      strip(LB, s, Math.min(s + 40, T.L), -T.wl[i] + 0.15, -T.wl[i] + 0.4, 0.015, step * 2);
      strip(LB, s, Math.min(s + 40, T.L), T.wr[i] - 0.4, T.wr[i] - 0.15, 0.015, step * 2);
    }
  }
  if (T.kind === "oval") {
    // yellow line on the inside boundary (apron)
    for (let s = 0; s < T.L; s += 40) { const i = Math.floor(s / T.ds) % T.n; strip(YB, s, Math.min(s + 40, T.L), -T.wl[i] - 0.45, -T.wl[i] - 0.15, 0.02, step * 2); }
  }
  // start / finish line (chequered) + grid slots
  strip(CB, -0.75, 0.75, -T.wl[0], T.wr[0], 0.03, 1.5);
  for (const g of T.grid.slice(0, 30)) {
    strip(LB, g.s - 0.12, g.s + 0.12, g.lat - 1.1, g.lat + 1.1, 0.025, 0.24);
  }
  // pit-lane speed limit lines
  if (P) for (const sL of [P.sLimA, P.sLimB]) { const l = posAt(T, sL, P.side * (P.laneIn + P.laneW * 0.5), {}); void l; strip(YB, sL - 0.3, sL + 0.3, P.side < 0 ? -P.laneOut : P.laneIn, P.side < 0 ? -P.laneIn : P.laneOut, 0.03, 0.6); }
  // box markings
  if (P) for (const bx of P.boxes) strip(LB, bx.s - 3.2, bx.s - 3.0, bx.lat - 1.6, bx.lat + 1.6, 0.03, 0.2);
  [[LB, mats.lines], [YB, mats.yellow], [CB, mats.check]].forEach(([b, m]) => { const g = b.geo(); if (g) { const me = new THREE.Mesh(g, m); me.receiveShadow = true; group.add(me); } });

  // ---- walls
  const WB = { concrete: new Builder(), safer: new Builder(), tyres: new Builder(), armco: new Builder(), fence: new Builder() };
  const WKEY = [null, "concrete", "safer", "tyres", "armco", "fence"];
  const wallSide = (side) => {
    let run = null;
    const flush = () => { run = null; };
    for (let k = 0; k <= n; k++) {
      const s = Math.min(k * step, T.L);
      const p = posAt(T, s, 0, {});
      const lat = side < 0 ? p.wallLatL : p.wallLatR;
      const wt = side < 0 ? p.wallTL : p.wallTR;
      const key = WKEY[wt];
      if (!key) { flush(); continue; }
      const q = posAt(T, s, lat, {});
      const h = WALL_H[wt] + (T.kind === "oval" && wt === 2 ? 0 : 0);
      // vertical face toward the track + top + back
      const nx = -side * q.rx, nz = -side * q.rz;
      const th = wt === 3 ? 1.0 : 0.35;
      const bx = q.x - nx * th, bz = q.z - nz * th;
      const b = WB[key];
      const y0 = q.y - 2.5, y1 = q.y + h;
      const v = s / (key === "safer" ? 8 : 4);
      const f0 = b.vert(q.x, y0, q.z, v, -2.5 / h), f1 = b.vert(q.x, y1, q.z, v, 1);
      const t0 = b.vert(bx, y1, bz, v, 1.15), k0 = b.vert(bx, y0, bz, v, -2.5 / h);
      if (run && run.key === key && Math.abs(run.lat - lat) < 3) {
        if (side < 0) { b.quad(run.f0, f0, f1, run.f1); b.quad(run.f1, f1, t0, run.t0); b.quad(run.t0, t0, k0, run.k0); }
        else { b.quad(run.f0, run.f1, f1, f0); b.quad(run.f1, run.t0, t0, f1); b.quad(run.t0, run.k0, k0, t0); }
      }
      run = { key, lat, f0, f1, t0, k0 };
    }
  };
  wallSide(-1); wallSide(1);
  // pit wall (separates the lane from the track) + catch fences on ovals
  const FB = new Builder();
  if (P) {
    const b = WB.concrete;
    let prev = null;
    for (let s = P.sWallA; dS(T, s, P.sWallB) > -0.01; s += step) {
      const lat = P.side * P.wallLat;
      const q = posAt(T, s, lat, {});
      const nx = q.rx * 0.45, nz = q.rz * 0.45;
      const a0 = b.vert(q.x - nx, q.y - 1, q.z - nz, s / 4, 0), a1 = b.vert(q.x - nx, q.y + 1.1, q.z - nz, s / 4, 1);
      const c0 = b.vert(q.x + nx, q.y - 1, q.z + nz, s / 4, 0), c1 = b.vert(q.x + nx, q.y + 1.1, q.z + nz, s / 4, 1);
      if (prev) { b.quad(prev[0], a0, a1, prev[1]); b.quad(prev[3], c1, c0, prev[2]); b.quad(prev[1], a1, c1, prev[3]); }
      prev = [a0, a1, c0, c1];
      if (dS(T, s, P.sWallB) < step) break;
    }
  }
  if (T.kind === "oval") {
    // catch fence above the outside wall
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const s = Math.min(k * step, T.L);
      const p = posAt(T, s, 0, {});
      const q = posAt(T, s, p.wallLatR, {});
      const a = FB.vert(q.x, q.y + 1.2, q.z, s / 3, 0), b2 = FB.vert(q.x + q.rx * 0.6, q.y + 5.2, q.z + q.rz * 0.6, s / 3, 1.4);
      if (prev) FB.quad(prev[0], prev[1], b2, a);
      prev = [a, b2];
    }
  }
  const wallMats = {
    concrete: new THREE.MeshStandardMaterial({ map: tx.concrete, roughness: 0.85 }),
    safer: new THREE.MeshStandardMaterial({ map: tx.safer, roughness: 0.6 }),
    tyres: new THREE.MeshStandardMaterial({ map: tx.tyres, roughness: 0.9 }),
    armco: new THREE.MeshStandardMaterial({ map: tx.armco, roughness: 0.35, metalness: 0.6 }),
    fence: new THREE.MeshStandardMaterial({ map: tx.fence, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 })
  };
  for (const key in WB) { const g = WB[key].geo(); if (g) { const m = new THREE.Mesh(g, wallMats[key]); m.castShadow = !lo; m.receiveShadow = true; group.add(m); } }
  { const g = FB.geo(); if (g) { const m = new THREE.Mesh(g, wallMats.fence); group.add(m); } }

  // ---- start gantry with lights
  const gantry = new THREE.Group(); gantry.name = "gantry";
  const p0 = posAt(T, 4, 0, {});
  const wlg = T.wl[0] + T.kL[0] + 2.5, wrg = T.wr[0] + T.kR[0] + 2.5;
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5, metalness: 0.5 });
  const brand = new THREE.MeshStandardMaterial({ color: 0x2f8f4e, roughness: 0.5 });
  const pl = posAt(T, 4, -wlg, {}), pr = posAt(T, 4, wrg, {});
  for (const q of [pl, pr]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), steel); m.position.set(q.x, q.y + 4.5, q.z); m.castShadow = true; gantry.add(m); }
  const span = Math.hypot(pr.x - pl.x, pr.z - pl.z);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 1.6, 0.8), brand);
  beam.position.set((pl.x + pr.x) / 2, Math.max(pl.y, pr.y) + 8.2, (pl.z + pr.z) / 2);
  beam.rotation.y = Math.atan2(p0.tx, p0.tz); beam.castShadow = true;
  gantry.add(beam);
  const lightMats = [];
  for (let k = 0; k < 5; k++) {
    const m = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0x000000, roughness: 0.4 });
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.3), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), m);
    const off = (k - 2) * 1.4;
    const lp = posAt(T, 4, off, {});
    pod.position.set(lp.x, beam.position.y - 1.3, lp.z); pod.rotation.y = beam.rotation.y;
    lens.position.set(lp.x - p0.tx * 0.17, beam.position.y - 1.3, lp.z - p0.tz * 0.17); lens.rotation.y = beam.rotation.y + Math.PI;
    gantry.add(pod, lens); lightMats.push(m);
  }
  group.add(gantry);

  // ---- pit garages
  if (P) {
    const GB = new Builder();
    const roofB = new Builder();
    const s0 = P.boxes[0].s - 12, s1 = P.boxes[P.boxes.length - 1].s + 12;
    const len = dS(T, s0, s1);
    for (let d = 0; d < len; d += 8) {
      const s = s0 + d;
      const q = posAt(T, s, P.side * (P.laneOut + 4.5), {});
      const yaw = Math.atan2(q.tx, q.tz);
      boxInto(roofB, q.x, q.y - 0.5, q.z, yaw, 8, 6.5, 8, 8);
      // door face toward the lane
      const f = posAt(T, s, P.side * (P.laneOut + 0.45), {});
      const f2 = posAt(T, s + 8, P.side * (P.laneOut + 0.45), {});
      const a = GB.vert(f.x, f.y, f.z, (d / 8) % 8 / 8, 0), b = GB.vert(f2.x, f2.y, f2.z, ((d / 8) % 8 + 1) / 8, 0);
      const c = GB.vert(f2.x, f2.y + 5.2, f2.z, ((d / 8) % 8 + 1) / 8, 1), e = GB.vert(f.x, f.y + 5.2, f.z, (d / 8) % 8 / 8, 1);
      if (P.side < 0) GB.quad(a, b, c, e); else GB.quad(a, e, c, b);
    }
    const gm = new THREE.MeshStandardMaterial({ map: tx.garage, roughness: 0.6 });
    const g1 = GB.geo(); if (g1) group.add(new THREE.Mesh(g1, gm));
    const g2 = roofB.geo(); if (g2) { const m = new THREE.Mesh(g2, new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.7 })); m.castShadow = true; m.receiveShadow = true; group.add(m); }
  }

  // ---- grandstands along the main straight (opposite the pits) and more on ovals
  const standB = new Builder(), roofSB = new Builder();
  const standPillarPos = [];
  const standSide = P ? -P.side : 1;
  const addStand = (sa, sb, side, rows = 12, gap = 6) => {
    // continuous stepped terraces (tread + riser per row) following the track, plus a roof strip & stanchions
    const prevs = new Array(rows).fill(null); let prevRoof = null; let idx = 0;
    for (let s = sa; s <= sb + 1e-6; s += 6, idx++) {
      const base = posAt(T, s, 0, {});
      const wallLat = side < 0 ? base.wallLatL : base.wallLatR;
      const y0 = Math.max(posAt(T, s, wallLat, {}).y, 0) - 0.8;
      for (let r = 0; r < rows; r++) {
        const la = wallLat + side * (gap + r * 1.4), lb = la + side * 1.4;
        const qa = posAt(T, s, la, {}), qb = posAt(T, s, lb, {});
        const yt = y0 + (r + 1) * 0.9;
        const v = s / 6;
        const a0 = standB.vert(qa.x, yt - 0.9, qa.z, v, 0), a1 = standB.vert(qa.x, yt, qa.z, v, 0.45), b1 = standB.vert(qb.x, yt, qb.z, v, 1);
        const cur = [a0, a1, b1];
        const p = prevs[r];
        if (p) {
          if (side > 0) { standB.quad(p[0], p[1], a1, a0); standB.quad(p[1], p[2], b1, a1); }
          else { standB.quad(p[0], a0, a1, p[1]); standB.quad(p[1], a1, b1, p[2]); }
        }
        prevs[r] = cur;
      }
      const lr = wallLat + side * (gap + rows * 1.4 + 1.5), lf = wallLat + side * (gap - 1);
      const qr = posAt(T, s, lr, {}), qf = posAt(T, s, lf, {});
      const yr = y0 + rows * 0.9 + 4.2;
      const r0 = roofSB.vert(qf.x, yr - 0.6, qf.z, s / 12, 0), r1 = roofSB.vert(qr.x, yr, qr.z, s / 12, 1);
      if (prevRoof) { if (side > 0) roofSB.quad(prevRoof[0], prevRoof[1], r1, r0); else roofSB.quad(prevRoof[0], r0, r1, prevRoof[1]); }
      prevRoof = [r0, r1];
      if (idx % 4 === 0 || s + 6 > sb + 1e-6) {
        standPillarPos.push([qr.x, y0, qr.z, yr - y0]);
        standPillarPos.push([qf.x, y0, qf.z, (yr - 0.6) - y0]);
      }
    }
  };
  if (T.kind === "oval") { addStand(-T.L * 0.08, T.L * 0.08, standSide, 18, 8); if (T.L < 1500) { addStand(T.L * 0.3, T.L * 0.45, standSide, 12, 7); addStand(T.L * 0.55, T.L * 0.7, standSide, 12, 7); } }
  else addStand(-160, 120, standSide, 10, 8);
  { const crowd = new THREE.MeshStandardMaterial({ map: tx.crowd, roughness: 0.9, side: THREE.DoubleSide }); const g = standB.geo(); if (g) { const m = new THREE.Mesh(g, crowd); m.castShadow = !lo; m.receiveShadow = true; group.add(m); } }
  { const g = roofSB.geo(); if (g) { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xe6e9ee, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide })); m.castShadow = !lo; group.add(m); } }
  if (standPillarPos.length) {
    const pg = new THREE.CylinderGeometry(0.24, 0.3, 1, 6); pg.translate(0, 0.5, 0);
    const pm = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.55, metalness: 0.5 });
    const im = new THREE.InstancedMesh(pg, pm, standPillarPos.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3();
    standPillarPos.forEach(([x, y, z, h], k) => { S.set(1, Math.max(1, h), 1); M.compose(V.set(x, y, z), Q, S); im.setMatrixAt(k, M); });
    im.instanceMatrix.needsUpdate = true; group.add(im);
  }

  // ---- terrain
  const terrain = buildTerrain(T, def, tx, quality);
  group.add(terrain);

  // ---- scenery
  const rnd = mulberry32((env.seed || 1) * 101);
  if (env.ground === "hills") group.add(trees(T, rnd, terrain.userData.hAt, lo ? 220 : hi ? 900 : 500));
  if (env.ground === "city") group.add(city(T, rnd, tx, lo ? 80 : 180, night));
  if (env.ground === "infield") group.add(lake(T));
  if (night || env.sky === "dusk") group.add(lightPoles(T, night ? (lo ? 36 : 28) : 60, night));
  if (env.ground === "infield" || env.ground === "bowl") group.add(trees(T, rnd, terrain.userData.hAt, lo ? 80 : 220, true));

  group.userData = { startLights: lightMats, night, env };
  return group;
}

// terrain heightfield following the track, with hills further out
function buildTerrain(T, def, tx, quality) {
  const env = def.env || {};
  const m = 420;
  const bb = T.bbox;
  const x0 = bb.x0 - m, x1 = bb.x1 + m, z0 = bb.z0 - m, z1 = bb.z1 + m;
  const res = quality === "low" ? 14 : 9;
  const nx = Math.ceil((x1 - x0) / res), nz = Math.ceil((z1 - z0) / res);
  const hills = env.ground === "hills" ? 1 : env.ground === "bowl" ? 0.4 : 0.15;
  const q = {};
  const H = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * res, z = z0 + j * res;
      trackQuery(T, x, z, undefined, q);
      const p = posAt(T, q.s, 0, {});
      const outer = q.lat < 0 ? -p.wallLatL : p.wallLatR;
      const d = Math.abs(q.lat) - outer;
      const near = q.yc ?? p.yc ?? 0;
      const bankDrop = (Math.max(-p.edgeL || 10, p.edgeR || 10) + 6) * Math.abs(Math.tan(q.bank || 0));
      const baseLow = Math.min(q.h ?? near, near - bankDrop);
      const far = (fbm2(x * 0.004, z * 0.004, 4) - 0.35) * 60 * hills + near * 0.5;
      const w = smoothstep(14, 220, d);
      let h = lerp(baseLow - 0.6, far, w);
      if (d < 12) h = Math.min(h, baseLow - 1.4);
      H[j * (nx + 1) + i] = h;
    }
  }
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k) + (x0 + x1) / 2, z = pos.getZ(k) + (z0 + z1) / 2;
    const i = Math.round((x - x0) / res), j = Math.round((z - z0) / res);
    pos.setXYZ(k, x, H[clamp(j, 0, nz) * (nx + 1) + clamp(i, 0, nx)], z);
  }
  g.computeVertexNormals();
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (x1 - x0) / 6, uv.getY(k) * (z1 - z0) / 6);
  const mat = new THREE.MeshStandardMaterial({ map: env.ground === "city" ? tx.pit : tx.grass, roughness: 1, color: env.ground === "city" ? 0x9a9ca2 : 0xffffff });
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true; mesh.name = "terrain";
  mesh.userData.hAt = (x, z) => {
    const i = clamp(Math.round((x - x0) / res), 0, nx), j = clamp(Math.round((z - z0) / res), 0, nz);
    return H[j * (nx + 1) + i];
  };
  return mesh;
}

function offTrack(T, x, z, minD) {
  const q = trackQuery(T, x, z, undefined, {});
  const p = posAt(T, q.s, 0, {});
  const outer = q.lat < 0 ? -p.wallLatL : p.wallLatR;
  return Math.abs(q.lat) - outer > minD && !(T.pit && inRange(T, q.s, T.pit.sIn - 30, T.pit.sOut + 30) && Math.abs(q.lat) < T.pit.laneOut + 40);
}

function trees(T, rnd, hAt, count, sparse = false) {
  const g = new THREE.Group();
  const trunkG = new THREE.CylinderGeometry(0.25, 0.35, 3, 6); trunkG.translate(0, 1.5, 0);
  const crownG = new THREE.ConeGeometry(2.6, 7, 7); crownG.translate(0, 6.2, 0);
  const crownB = new THREE.IcosahedronGeometry(3.2, 0); crownB.translate(0, 5.5, 0);
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 }), count);
  const pines = new THREE.InstancedMesh(crownG, new THREE.MeshStandardMaterial({ color: 0x2f6b34, roughness: 1, flatShading: true }), count);
  const leafy = new THREE.InstancedMesh(crownB, new THREE.MeshStandardMaterial({ color: 0x4f8f3a, roughness: 1, flatShading: true }), count);
  const bb = T.bbox, m = sparse ? 300 : 380;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3();
  let np = 0, nl = 0, nt = 0, tries = 0;
  while (nt < count && tries < count * 8) {
    tries++;
    const x = lerp(bb.x0 - m, bb.x1 + m, rnd()), z = lerp(bb.z0 - m, bb.z1 + m, rnd());
    if (!offTrack(T, x, z, sparse ? 60 : 18)) continue;
    const y = hAt(x, z);
    const sc = 0.7 + rnd() * 0.8;
    Q.setFromAxisAngle(V.set(0, 1, 0), rnd() * 6.28); S.set(sc, sc * (0.85 + rnd() * 0.4), sc);
    M.compose(V.set(x, y - 0.2, z), Q, S);
    trunks.setMatrixAt(nt++, M);
    if (rnd() < 0.5) pines.setMatrixAt(np++, M); else leafy.setMatrixAt(nl++, M);
  }
  trunks.count = nt; pines.count = np; leafy.count = nl;
  for (const im of [trunks, pines, leafy]) { im.castShadow = true; im.receiveShadow = false; im.instanceMatrix.needsUpdate = true; g.add(im); }
  return g;
}

function city(T, rnd, tx, count, night) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k), uv.getY(k));
  const mat = new THREE.MeshStandardMaterial({ map: tx.windows, roughness: 0.6, metalness: 0.1, emissive: night ? 0xffffff : 0x000000, emissiveMap: night ? tx.windows : null, emissiveIntensity: night ? 0.55 : 0 });
  const im = new THREE.InstancedMesh(geo, mat, count);
  const bb = T.bbox, m = 360;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3();
  let k = 0, tries = 0;
  while (k < count && tries < count * 10) {
    tries++;
    const x = lerp(bb.x0 - m, bb.x1 + m, rnd()), z = lerp(bb.z0 - m, bb.z1 + m, rnd());
    if (!offTrack(T, x, z, 14)) continue;
    const w = 14 + rnd() * 26, d = 14 + rnd() * 26, h = 12 + rnd() * rnd() * 110;
    Q.setFromAxisAngle(V.set(0, 1, 0), (rnd() < 0.5 ? 0 : 0.5) + Math.round(rnd() * 3) * Math.PI / 2);
    S.set(w, h, d); M.compose(V.set(x, -0.5, z), Q, S);
    im.setMatrixAt(k++, M);
  }
  im.count = k; im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true;
  g.add(im);
  // harbour water on one side
  const bb2 = T.bbox;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 900), new THREE.MeshStandardMaterial({ color: night ? 0x0b1a2a : 0x2a5f7f, roughness: 0.15, metalness: 0.3 }));
  water.rotation.x = -Math.PI / 2; water.position.set((bb2.x0 + bb2.x1) / 2, -0.6, bb2.z0 - 650);
  g.add(water);
  return g;
}

function lake(T) {
  // a brine lake in the infield of the superspeedway
  const bb = T.bbox;
  const g = new THREE.CircleGeometry(1, 48);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3a7f9c, roughness: 0.12, metalness: 0.35 }));
  m.rotation.x = -Math.PI / 2;
  const cx = (bb.x0 + bb.x1) / 2, cz = (bb.z0 + bb.z1) / 2;
  m.position.set(cx, 0.05, cz);
  m.scale.set((bb.x1 - bb.x0) * 0.16, (bb.z1 - bb.z0) * 0.22, 1);
  m.receiveShadow = true;
  return m;
}

function lightPoles(T, spacing, night) {
  const g = new THREE.Group();
  const count = Math.ceil(T.L / spacing);
  const poleG = new THREE.CylinderGeometry(0.15, 0.22, 11, 6); poleG.translate(0, 5.5, 0);
  const headG = new THREE.BoxGeometry(1.6, 0.35, 0.7); headG.translate(0, 11, 0);
  const poles = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.5, metalness: 0.6 }), count);
  const heads = new THREE.InstancedMesh(headG, new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: night ? 0xfff0c8 : 0x332e22, emissiveIntensity: night ? 2.2 : 0.4 }), count);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
  for (let k = 0; k < count; k++) {
    const s = k * spacing;
    const side = k % 2 ? 1 : -1;
    const base = posAt(T, s, 0, {});
    const wl = side < 0 ? base.wallLatL : base.wallLatR;
    const p = posAt(T, s, wl + side * 1.2, {});
    Q.setFromAxisAngle(V.set(0, 1, 0), Math.atan2(p.tx, p.tz) + Math.PI / 2);
    M.compose(V.set(p.x, p.y - 0.3, p.z), Q, S);
    poles.setMatrixAt(k, M); heads.setMatrixAt(k, M);
  }
  poles.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true;
  g.add(poles, heads);
  return g;
}

// sky dome (gradient + optional stars)
export function makeSky(kind) {
  const top = { day: 0x2f6fd0, dusk: 0x2a2f6a, night: 0x03050d }[kind] || 0x2f6fd0;
  const mid = { day: 0x8fbfe8, dusk: 0xd9776a, night: 0x0c1428 }[kind] || 0x8fbfe8;
  const bot = { day: 0xdfe9f1, dusk: 0xf5c07a, night: 0x1a2236 }[kind] || 0xdfe9f1;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, mid: { value: new THREE.Color(mid) }, bot: { value: new THREE.Color(bot) }, stars: { value: kind === "night" ? 1 : 0 } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform float stars; varying vec3 vP;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){ float y = vP.y; vec3 c = y > 0.0 ? mix(mid, top, pow(clamp(y,0.0,1.0), 0.6)) : mix(mid, bot, clamp(-y*4.0,0.0,1.0));
        if (stars > 0.5 && y > 0.05) { vec3 q = floor(vP * 400.0); float s = step(0.9975, h(q)); c += vec3(s) * 0.9 * clamp(y*3.0,0.0,1.0); }
        gl_FragColor = vec4(c, 1.0); }`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat);
  m.name = "sky"; m.frustumCulled = false; m.renderOrder = -100;
  return m;
}

export { textures, S_KERB, S_GRASS, S_GRAVEL, S_APRON, clamp };
