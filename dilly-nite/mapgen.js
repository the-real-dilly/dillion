// DILLY NITE - map layout: fixed named features (mountains, rivers, biomes), occupancy grid, road network
// (A* between POIs and landmarks, bridges, street signs) and landmark / town-detail generation.
// Pure data + deterministic generation: world.js passes a context of helpers (addBuilding, addProp ...)
// so this module never imports world.js (no import cycle). All randomness comes from the seeded rng passed in.
import { POIS, SEA } from "./data.js?v=20261211164850";
import { clamp, lerp } from "./util.js?v=20261211164850";
import { genPlaces } from "./places.js?v=20261211164850";

export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function segD(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-9 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
function hash2(ix, iz) { let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function vn2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
}

// ---------------------------------------------------------------------------------------------
// fixed features (same on every seed so the named places always exist)
export const MOUNTAINS = [
  { id: "saltback", name: "Saltback Peak", x: -85, z: 125, r: 122, h: 50, terrace: 7, rough: 3.2 },
  { id: "slate", name: "Slate Teeth", ax: 95, az: -510, bx: 270, bz: -445, r: 86, h: 38, terrace: 6, rough: 3.6 },
  { id: "gale", name: "Gale Ridge", ax: 478, az: -175, bx: 510, bz: 125, r: 66, h: 26, terrace: 0, rough: 1.6 },
  { id: "knoll", name: "Antenna Knoll", x: -478, z: -72, r: 76, h: 19, terrace: 0, rough: 1.0 }
];
export const HILLS = [
  [150, 300, 85, 13], [-500, 165, 75, 13], [110, -300, 80, 12], [505, 300, 80, 12], [-60, 505, 70, 9],
  [-120, -160, 70, 10], [20, -255, 60, 8], [300, -150, 70, 9], [-440, 300, 60, 9]
];
export const RIVER_DEFS = [
  { id: "brine_run", name: "Brine Run", pts: [[-258, 150, 8], [-236, 215, 8], [-208, 285, 8.5], [-200, 360, 9], [-206, 430, 9.5], [-192, 500, 10.5], [-196, 570, 12], [-206, 650, 14], [-212, 730, 16]] },
  { id: "glassmere_creek", name: "Glassmere Creek", pts: [[-292, -48, 8], [-272, -112, 8], [-244, -182, 8.5], [-218, -256, 9], [-208, -322, 9], [-226, -392, 9.5], [-216, -462, 10.5], [-236, -542, 12], [-252, -622, 14], [-258, -730, 16]] }
];
export const BIOME_ZONES = {
  forest: [
    { x: 150, z: -262, r: 125, t: "pine" }, { x: 110, z: 472, r: 118, t: "mix" }, { x: -505, z: -140, r: 108, t: "pine" },
    { x: 522, z: 240, r: 98, t: "mix" }, { x: -75, z: 135, r: 150, t: "pine", thin: 0.55 }, { x: 175, z: -470, r: 120, t: "pine", thin: 0.6 },
    { x: 480, z: -20, r: 80, t: "pine", thin: 0.5 }
  ],
  autumn: [{ x: 335, z: 385, r: 175 }],
  scrub: [{ x: -60, z: -382, r: 170 }, { x: 500, z: -300, r: 60 }],
  farm: [{ x: -362, z: 392, r: 175 }, { x: 330, z: 385, r: 0 }]
};
const SUMMIT = MOUNTAINS[0];
// second-wave terrain: a sheltered cove cut into the NW cliffs, a flat-topped mesa and a flooded bayou
export const COVES = [{ x: -442, z: -412, r: 54 }];
export const MESAS = [{ x: 385, z: -75, top: 9, flat: 36, edge: 66 }];
export const BAYOU = { x: -125, z: 535, r: 74 };
export function coveMask(x, z) {
  let m = 0;
  for (let i = 0; i < COVES.length; i++) { const c = COVES[i], dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz; if (d2 < c.r * c.r) m = Math.max(m, ss(c.r, c.r * 0.5, Math.sqrt(d2))); }
  return m;
}
// shallow pools between the stilt-house islets (wadeable, below sea level); runs before the pads so each islet stays dry
export function bayouCarve(x, z, h) {
  const dx = x - BAYOU.x, dz = z - BAYOU.z, d2 = dx * dx + dz * dz;
  if (d2 > BAYOU.r * BAYOU.r) return h;
  const d = Math.sqrt(d2), n = vn2(x * 0.05 + 17, z * 0.05 - 9) * 0.65 + vn2(x * 0.13 + 3, z * 0.13 + 41) * 0.35;
  const pool = ss(0.46, 0.56, n) * ss(BAYOU.r, BAYOU.r * 0.62, d);
  return pool > 0 ? lerp(h, -0.95, pool) : h;
}

export function featureAdd(x, z) {
  let a = 0;
  for (let i = 0; i < MOUNTAINS.length; i++) {
    const m = MOUNTAINS[i];
    const d = m.ax !== undefined ? segD(x, z, m.ax, m.az, m.bx, m.bz) : Math.hypot(x - m.x, z - m.z);
    if (d >= m.r) continue;
    const u = d / m.r; let f = 1 - u * u; f *= f;
    if (m.terrace) { const s = f * m.terrace, fl = Math.floor(s), fr = s - fl; f = lerp(f, (fl + ss(0.4, 0.85, fr)) / m.terrace, 0.72); }
    a += m.h * f * (1 + (vn2(x * 0.021 + 3.1, z * 0.021 - 7.7) - 0.5) * 0.4) + (vn2(x * 0.075 + 11, z * 0.075 + 5) - 0.5) * 2 * m.rough * Math.min(1, f * 3);
  }
  for (let i = 0; i < MESAS.length; i++) {
    const m = MESAS[i], mdx = x - m.x, mdz = z - m.z, md2 = mdx * mdx + mdz * mdz;
    if (md2 < m.edge * m.edge) { const d = Math.sqrt(md2); a += m.top * ss(m.edge, m.flat, d) * (1 + (vn2(x * 0.06 + 2, z * 0.06 - 5) - 0.5) * 0.12 * ss(m.flat, m.edge, d)); }
  }
  for (let i = 0; i < HILLS.length; i++) {
    const h = HILLS[i], dx = x - h[0], dz = z - h[1], r = h[2], d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    const u = 1 - d2 / (r * r); a += h[3] * u * u;
  }
  return a;
}

export function padsApply(W, x, z, h) {
  const P = W._pads;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz;
    if (d2 >= p.o2) continue;
    h = lerp(p.h, h, ss(p.r, p.o, Math.sqrt(d2)));
  }
  const q = W._quarry;
  if (q) {
    const dx = x - q.x, dz = z - q.z, d2 = dx * dx + dz * dz;
    if (d2 < q.o * q.o) {
      const d = Math.sqrt(d2), ang = Math.atan2(dz, dx);
      let da = Math.abs(ang - q.ramp); if (da > Math.PI) da = Math.PI * 2 - da;
      const depth = q.depth * ss(q.r, q.r * 0.2, d), tr = depth / 4, fl = Math.floor(tr), fr = tr - fl;
      const stepped = (fl + ss(0.72, 1.0, fr)) * 4, rampK = ss(0.65, 0.2, da);
      const tgt = q.h - lerp(stepped, depth, rampK);
      h = lerp(tgt, h, ss(q.r, q.o, d));
    }
  }
  return h;
}

// ---- rivers: signed distance (to the bank) field on a 3 m grid -----------------------------------
const RC = 3, REXT = 740, RN = Math.round(REXT * 2 / RC) + 1;
function densify(pts, step, id) {
  const out = []; let s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(2, Math.ceil(L / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]), lerp(p1[2], p2[2], t)]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  // gentle meander (kept off the first/last stretch)
  for (let i = 1; i < out.length - 1; i++) {
    const a = out[i - 1], b = out[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    s += step; const k = Math.min(1, i / 4) * Math.min(1, (out.length - 1 - i) / 4), off = Math.sin(s * 0.024 + id * 2.1) * 5 * k;
    out[i][0] += (-dz / l) * off; out[i][1] += (dx / l) * off;
  }
  return out;
}
export function buildRiverField(W) {
  const f = new Float32Array(RN * RN).fill(99);
  W.rivers = RIVER_DEFS.map((def, id) => ({ id: def.id, name: def.name, pts: densify(def.pts, 14, id) }));
  const reach = 80;
  for (const rv of W.rivers) {
    for (let s = 0; s < rv.pts.length - 1; s++) {
      const A = rv.pts[s], B = rv.pts[s + 1];
      const i0 = Math.max(0, Math.floor((Math.min(A[0], B[0]) - reach + REXT) / RC)), i1 = Math.min(RN - 1, Math.ceil((Math.max(A[0], B[0]) + reach + REXT) / RC));
      const j0 = Math.max(0, Math.floor((Math.min(A[1], B[1]) - reach + REXT) / RC)), j1 = Math.min(RN - 1, Math.ceil((Math.max(A[1], B[1]) + reach + REXT) / RC));
      const dx = B[0] - A[0], dz = B[1] - A[1], l2 = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i * RC - REXT, z = j * RC - REXT, t = clamp(((x - A[0]) * dx + (z - A[1]) * dz) / l2, 0, 1);
        const rd = Math.hypot(x - (A[0] + dx * t), z - (A[1] + dz * t)) - lerp(A[2], B[2], t), k = j * RN + i;
        if (rd < f[k]) f[k] = rd;
      }
    }
  }
  W._riv = f;
}
export function riverRd(W, x, z) {
  const fx = (x + REXT) / RC, fz = (z + REXT) / RC, ix = Math.floor(fx), iz = Math.floor(fz);
  if (ix < 0 || iz < 0 || ix >= RN - 1 || iz >= RN - 1) return 99;
  const tx = fx - ix, tz = fz - iz, f = W._riv, k = iz * RN + ix;
  const a = f[k], b = f[k + 1], c = f[k + RN], d = f[k + RN + 1];
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}
const FLOOD_Y = 1.0;
export function riverCarve(W, x, z, h) {
  const rd = riverRd(W, x, z);
  if (rd > 72) return h;
  const prof = rd < 0 ? -2.9 * ss(0, -4.5, rd) : FLOOD_Y * ss(0, 6, rd);
  if (h <= prof) return h;
  return lerp(prof, h, ss(8, 58, rd));
}

// ---- biomes ---------------------------------------------------------------------------------------
export function biomeAt(x, z, out) {
  out = out || {};
  let f = 0, tmix = 0;
  for (const zn of BIOME_ZONES.forest) {
    const d = Math.hypot(x - zn.x, z - zn.z) / zn.r; if (d > 1.25) continue;
    const w = ss(1.0, 0.5, d + (vn2(x * 0.02 + 1.3, z * 0.02 + 8.1) - 0.5) * 0.55) * (zn.thin || 1);
    if (w > f) { f = w; tmix = zn.t === "pine" ? 0 : 0.5; }
  }
  let au = 0; for (const zn of BIOME_ZONES.autumn) au = Math.max(au, ss(1.0, 0.45, Math.hypot(x - zn.x, z - zn.z) / zn.r + (vn2(x * 0.02 + 5, z * 0.02 + 2) - 0.5) * 0.5));
  let sc = 0; for (const zn of BIOME_ZONES.scrub) sc = Math.max(sc, ss(1.0, 0.5, Math.hypot(x - zn.x, z - zn.z) / zn.r + (vn2(x * 0.02 + 9, z * 0.02 + 4) - 0.5) * 0.5));
  let fm = 0; for (const zn of BIOME_ZONES.farm) if (zn.r) fm = Math.max(fm, ss(1.0, 0.5, Math.hypot(x - zn.x, z - zn.z) / zn.r + (vn2(x * 0.02 + 2, z * 0.02 + 6) - 0.5) * 0.4));
  out.forest = f; out.pineMix = tmix; out.autumn = au; out.scrub = sc; out.farm = fm;
  return out;
}

// ---- occupancy grid (2 m cells): keeps roads, buildings, props and landmarks from overlapping --------
export const OCC = { BLD: 1, ROAD: 2, WATER: 4, PROP: 8, DECO: 16, BRIDGE: 32, PAINT: 64, ALL: 127 };
const ON = 740, OE = 740;
const oi = (v) => Math.floor((v + OE) / 2);
export function occInit(W) { W._occ = new Uint8Array(ON * ON); }
export function occCircle(W, x, z, r, flag) {
  const o = W._occ, i0 = Math.max(0, oi(x - r)), i1 = Math.min(ON - 1, oi(x + r)), j0 = Math.max(0, oi(z - r)), j1 = Math.min(ON - 1, oi(z + r)), r2 = r * r;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const cx = i * 2 - OE + 1 - x, cz = j * 2 - OE + 1 - z; if (cx * cx + cz * cz <= r2 + 2) o[j * ON + i] |= flag; }
}
export function occRect(W, x0, z0, x1, z1, flag) {
  const o = W._occ, i0 = Math.max(0, oi(x0)), i1 = Math.min(ON - 1, oi(x1)), j0 = Math.max(0, oi(z0)), j1 = Math.min(ON - 1, oi(z1));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) o[j * ON + i] |= flag;
}
export function occTest(W, x, z, pad, mask = OCC.ALL) {
  const o = W._occ, i0 = oi(x - pad), i1 = oi(x + pad), j0 = oi(z - pad), j1 = oi(z + pad);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { if (i < 0 || j < 0 || i >= ON || j >= ON) return true; if (o[j * ON + i] & mask) return true; }
  return false;
}
export function occPolyline(W, pts, w, flag) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 1.5));
    for (let k = 0; k <= n; k++) occCircle(W, lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n), w * 0.5 + 0.6, flag);
  }
}
export function roadKindAt(W, x, z) { // 0 none, 1 asphalt, 2 dirt  (cheap: 2 m raster)
  const g = W._roadG; if (!g) return 0;
  const i = oi(x), j = oi(z); if (i < 0 || j < 0 || i >= ON || j >= ON) return 0;
  return g[j * ON + i];
}

// ---------------------------------------------------------------------------------------------
// small helpers
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  let dmax = 0, idx = 0; const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) { const d = segD(pts[i][0], pts[i][1], a[0], a[1], b[0], b[1]); if (d > dmax) { dmax = d; idx = i; } }
  if (dmax <= eps) return [a, b];
  const l = simplify(pts.slice(0, idx + 1), eps), r = simplify(pts.slice(idx), eps);
  return l.slice(0, -1).concat(r);
}
function chaikin(pts, it) {
  for (let k = 0; k < it; k++) {
    const o = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    o.push(pts[pts.length - 1]); pts = o;
  }
  return pts;
}
function resample(pts, step) {
  const out = [pts[0].slice()]; let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue;
    let t = step - carry;
    while (t <= L) { out.push([lerp(a[0], b[0], t / L), lerp(a[1], b[1], t / L)]); t += step; }
    carry = L - (t - step);
  }
  const last = pts[pts.length - 1], q = out[out.length - 1];
  if (Math.hypot(last[0] - q[0], last[1] - q[1]) > 0.5) out.push(last.slice());
  return out;
}
class Heap {
  constructor() { this.k = []; this.v = []; }
  push(key, val) { const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val); while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  pop() {
    const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop(), n = k.length; if (!n) return top;
    let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = lk; v[i] = lv; return top;
  }
  get size() { return this.k.length; }
}
const POI = Object.fromEntries(POIS.map((p) => [p.id, p]));

// ---------------------------------------------------------------------------------------------
// ROAD NETWORK
// edges between POI ids; asphalt highways. Lake roads stop on the crater rim (lake centre is water).
const ROAD_EDGES = [
  ["tilted", "tomato"], ["tomato", "dusty"], ["tilted", "greasy"], ["tilted", "pleasant"], ["pleasant", "salty"], ["salty", "fatal"],
  ["fatal", "lootlake"], ["lootlake", "retail"], ["retail", "dusty"], ["dusty", "greasy"], ["tomato", "lootlake"], ["tilted", "salty"],
  // second-wave places
  ["retail", "gullet"], ["tomato", "cannery"], ["cannery", "tilted"], ["lootlake", "chalets"], ["chalets", "salty"], ["salty", "bayou"],
  ["greasy", "mesa"], ["mesa", "tilted"], ["tomato", "fair"], ["fair", "mesa"], ["dusty", "observ"], ["greasy", "observ"], ["pleasant", "resort"], ["tilted", "resort"]
];

export function genRoads(W, ctx) {
  const GS = 10, N = 131, OFF = -650;
  const ht = new Float32Array(N * N), rdv = new Float32Array(N * N), blk = new Uint8Array(N * N), roadN = new Uint8Array(N * N);
  const nodeXZ = (i, j) => [OFF + i * GS, OFF + j * GS];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const [x, z] = nodeXZ(i, j), k = j * N + i, h = ctx.H(x, z), rd = riverRd(W, x, z);
    ht[k] = h; rdv[k] = rd;
    if ((h < 0.7 && rd > 14) || Math.hypot(x, z) > 585 || occTest(W, x, z, 3.0, OCC.BLD | OCC.DECO)) blk[k] = 1;
  }
  // flood-fill the main open component so endpoints never snap into sealed pockets
  const comp = new Uint8Array(N * N);
  { let s0 = -1; for (let r = 0; r < 40 && s0 < 0; r++) for (let dj = -r; dj <= r && s0 < 0; dj++) for (let di = -r; di <= r; di++) { const i = 65 + di, j = 65 + dj; if (i >= 0 && j >= 0 && i < N && j < N && !blk[j * N + i] && Math.max(Math.abs(di), Math.abs(dj)) === r) { s0 = j * N + i; break; } }
    const st = [s0]; comp[s0] = 1; while (st.length) { const c = st.pop(), ci = c % N, cj = (c / N) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N || j >= N) continue; const n = j * N + i; if (!comp[n] && !blk[n]) { comp[n] = 1; st.push(n); } } } }
  const snap = (x, z) => {
    const ci = clamp(Math.round((x - OFF) / GS), 0, N - 1), cj = clamp(Math.round((z - OFF) / GS), 0, N - 1);
    for (let r = 0; r < 16; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N || j >= N) continue;
      if (!blk[j * N + i] && comp[j * N + i]) return j * N + i;
    }
    return -1;
  };
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const astar = (s, g) => {
    const gc = new Float32Array(N * N).fill(1e9), par = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N), heap = new Heap();
    const gi = g % N, gj = (g / N) | 0;
    gc[s] = 0; heap.push(0, s);
    while (heap.size) {
      const c = heap.pop(); if (done[c]) continue; done[c] = 1; if (c === g) break;
      const ci = c % N, cj = (c / N) | 0;
      for (const [di, dj] of DIRS) {
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const n = j * N + i; if (blk[n] || done[n]) continue;
        const len = (di && dj ? 1.414 : 1) * GS, sl = Math.abs(ht[n] - ht[c]) / len;
        let cost = len * (1 + 22 * sl * sl + 2.5 * sl);
        if (rdv[n] < 13) cost += 55 + (rdv[n] < 0 ? 40 : 0);
        if (roadN[n]) cost *= 0.45;
        const ng = gc[c] + cost; if (ng < gc[n]) { gc[n] = ng; par[n] = c; heap.push(ng + Math.hypot(i - gi, j - gj) * GS * 0.9, n); }
      }
    }
    if (par[g] < 0 && s !== g) return null;
    const path = []; for (let c = g; c >= 0; c = par[c]) { const [x, z] = nodeXZ(c % N, (c / N) | 0); path.push([x, z]); if (c === s) break; }
    return path.reverse();
  };
  const smoothPath = (path, a, b) => {
    let p = simplify(path, 7); p[0] = [a[0], a[1]]; p[p.length - 1] = [b[0], b[1]];
    const sm = chaikin(p, 2), rs = resample(sm, 5);
    return rs;
  };
  const markNodes = (pts) => { for (const q of pts) { const i = Math.round((q[0] - OFF) / GS), j = Math.round((q[1] - OFF) / GS); if (i >= 0 && j >= 0 && i < N && j < N) roadN[j * N + i] = 1; } };
  W.roads = []; W.bridges = []; W.signs = [];
  const addRoad = (type, w, pts, from, to, extra) => { const r = Object.assign({ id: W.roads.length, type, w, pts, from, to }, extra || {}); W.roads.push(r); markNodes(pts); return r; };

  // endpoints
  const endpoint = (pid, other) => {
    const p = POI[pid], o = POI[other];
    if (pid === "lootlake") { const dx = o.x - p.x, dz = o.z - p.z, l = Math.hypot(dx, dz); return [p.x + dx / l * 118, p.z + dz / l * 118]; }
    return [p.x, p.z];
  };
  for (const [A, B] of ROAD_EDGES) {
    const a = endpoint(A, B), b = endpoint(B, A), s = snap(a[0], a[1]), g = snap(b[0], b[1]); if (s < 0 || g < 0) continue;
    const path = astar(s, g); if (!path) continue;
    addRoad("asphalt", 7.2, smoothPath(path, a, b), A, B, { highway: true });
  }
  W._astar = { astar, snap, smoothPath, markNodes, addRoad, nodeXZ, GS, N, OFF, blk };
  return W.roads;
}

// connect a spur (dirt track) from a point to the nearest existing road
export function spurTo(W, x, z, type = "dirt", w = 4.4, name = null) {
  const A = W._astar; if (!A) return null;
  const s = A.snap(x, z); if (s < 0) return null;
  let best = null, bd = 1e9;
  for (const r of W.roads) for (let i = 0; i < r.pts.length; i += 2) { const q = r.pts[i], d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = q; } }
  if (!best || bd < 6) return null;
  const g = A.snap(best[0], best[1]); if (g < 0 || g === s) return null;
  const path = A.astar(s, g); if (!path) return null;
  const pts = A.smoothPath(path, [x, z], best);
  return A.addRoad(type, w, pts, name, null);
}

// bridges where a road enters the river valley floor
export function genBridges(W, ctx) {
  for (const r of W.roads) {
    const pts = r.pts; let i = 0;
    while (i < pts.length) {
      if (riverRd(W, pts[i][0], pts[i][1]) >= 8) { i++; continue; }
      let j = i; while (j + 1 < pts.length && riverRd(W, pts[j + 1][0], pts[j + 1][1]) < 8) j++;
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
      const alongX = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
      let x0, x1, z0, z1;
      if (alongX) { z0 = z1 = (a[1] + b[1]) * 0.5; x0 = Math.min(a[0], b[0]) - 1; x1 = Math.max(a[0], b[0]) + 1; }
      else { x0 = x1 = (a[0] + b[0]) * 0.5; z0 = Math.min(a[1], b[1]) - 1; z1 = Math.max(a[1], b[1]) + 1; }
      // snap span to dry ground edges of the valley floor along the axis
      const len = alongX ? x1 - x0 : z1 - z0, w = Math.max(4.4, r.w);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const br = { x: cx, z: cz, alongX, len, w, y: FLOOD_Y + 0.45, road: r.id };
      W.bridges.push(br);
      // straighten the road across the bridge
      const ia = Math.max(0, i - 1), ib = Math.min(pts.length - 1, j + 1);
      const repl = alongX ? [[x0, cz], [x1, cz]] : [[cx, z0], [cx, z1]];
      const forward = (pts[ib][0] - pts[ia][0]) * (alongX ? 1 : 0) + (pts[ib][1] - pts[ia][1]) * (alongX ? 0 : 1) >= 0;
      if (!forward) repl.reverse();
      pts.splice(ia, ib - ia + 1, repl[0], repl[1]);
      const hl = len * 0.5, hw = w * 0.5;
      const bx0 = alongX ? cx - hl : cx - hw, bx1 = alongX ? cx + hl : cx + hw, bz0 = alongX ? cz - hw : cz - hl, bz1 = alongX ? cz + hw : cz + hl;
      ctx.addBox(bx0, br.y - 0.5, bz0, bx1, br.y, bz1, "wood", 0, { part: "wall", color: "#8a6a47", bridge: true });
      occRect(W, bx0 - 2, bz0 - 2, bx1 + 2, bz1 + 2, OCC.BRIDGE | OCC.ROAD);
      i = ia + 2;
    }
  }
}

// rasterise roads into a 2 m kind grid (1 asphalt / 2 dirt) + occupancy
export function rasterRoads(W) {
  W._roadG = new Uint8Array(ON * ON);
  const g = W._roadG;
  for (const r of W.roads) {
    const kind = r.type === "asphalt" ? 1 : 2;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 1.2)), hw = r.w * 0.5;
      for (let k = 0; k <= n; k++) {
        const x = lerp(a[0], b[0], k / n), z = lerp(a[1], b[1], k / n);
        const i0 = oi(x - hw), i1 = oi(x + hw), j0 = oi(z - hw), j1 = oi(z + hw);
        for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
          if (ii < 0 || j < 0 || ii >= ON || j >= ON) continue;
          const cx = ii * 2 - OE + 1 - x, cz = j * 2 - OE + 1 - z; if (cx * cx + cz * cz > hw * hw) continue;
          const idx = j * ON + ii; if (!g[idx] || kind < g[idx]) g[idx] = kind; W._occ[idx] |= OCC.ROAD;
        }
      }
    }
  }
}

// point + tangent along a road at fraction u (0..1) of its length
export function roadPoint(r, u) {
  const pts = r.pts; let L = 0; const seg = [];
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(l); L += l; }
  let t = clamp(u, 0, 1) * L;
  for (let i = 0; i < seg.length; i++) {
    if (t <= seg[i] || i === seg.length - 1) {
      const a = pts[i], b = pts[i + 1], f = seg[i] > 0 ? t / seg[i] : 0, dx = (b[0] - a[0]) / (seg[i] || 1), dz = (b[1] - a[1]) / (seg[i] || 1);
      return { x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f), dx, dz, len: L };
    }
    t -= seg[i];
  }
  return { x: pts[0][0], z: pts[0][1], dx: 1, dz: 0, len: L };
}
export const SEA_LEVEL = SEA;

// =============================================================================================
// MAP DETAIL: town extras, landmarks, streets, roadside furniture, props
const TAU = Math.PI * 2;
const CARDINAL = (yaw) => ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;

function makeGen(W, ctx) {
  const rng = ctx.rng, H = ctx.H;
  return {
    W, ctx, rng, H,
    rr: (a, b) => a + (b - a) * rng(),
    pick: (arr) => arr[(rng() * arr.length) | 0],
    pad(x, z, r, h) { if (h == null) h = H(x, z); { const sn = Math.round(h / 3.6) * 3.6; if (sn > 2.5 && Math.abs(sn - h) < 1.9) h = sn; } W._pads.push({ x, z, r, o: r + 10, o2: (r + 10) * (r + 10), h }); return h; },
    bld(spec) { return ctx.addBuilding(spec); },
    deco(o) { W.deco.push(o); return o; },
    paint(o) { W.paint.push(o); return o; },
    range(x, z, r) { let lo = 1e9, hi = -1e9; for (let q = 0; q < 8; q++) { const h = H(x + Math.cos(q * 0.785) * r, z + Math.sin(q * 0.785) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); } const h0 = H(x, z); return Math.max(hi, h0) - Math.min(lo, h0); }
  };
}
function farFromPois(x, z, extra) { for (const p of POIS) if (Math.hypot(x - p.x, z - p.z) < p.r * 1.2 + extra) return false; return true; }
function findSpot(G, o) {
  const { W, H, rng } = G, { cx, cz, rad = 60, fr = 12, maxRange = 2.5, minH = 3, maxH = 55, rdMin = 30, tries = 700, anyPoi = false, test } = o;
  let best = null, bs = 1e9;
  for (let k = 0; k < tries; k++) {
    const a = k * 2.399963 + rng() * 0.5, rr = rad * Math.sqrt((k + 0.5) / tries), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    const h = H(x, z); if (h < minH || h > maxH) continue;
    if (riverRd(W, x, z) < rdMin) continue;
    if (!anyPoi && !farFromPois(x, z, fr)) continue;
    if (occTest(W, x, z, fr + 2, OCC.ALL)) continue;
    if (test && !test(x, z, h)) continue;
    const rg = G.range(x, z, fr);
    if (rg <= maxRange) return { x, z, h, rg };
    if (rg < bs) { bs = rg; best = { x, z, h, rg }; }
  }
  return best && bs < maxRange * 2.4 ? best : null;
}
export const props = (G, kind, x, z, sc = 1, yaw, mask) => {
  const D = PROPDEF[kind]; if (!D) return null;
  if (occTest(G.W, x, z, D.r * sc * 0.6, mask == null ? (OCC.BLD | OCC.ROAD | OCC.DECO | OCC.BRIDGE | OCC.PAINT) : mask)) return null;
  if (riverRd(G.W, x, z) < 1.5) return null;
  if (G.ctx.tooClose(x, z, D.gap * sc)) return null;
  return G.ctx.addProp(kind, D.mat, x, z, D.hp, D.yield, D.r, D.h, sc, yaw == null ? G.rng() * TAU : yaw);
};
export const PROPDEF = {
  pine: { mat: "wood", hp: 300, yield: 38, r: 0.72, h: 8.2, gap: 5.2 },
  oak: { mat: "wood", hp: 300, yield: 38, r: 0.72, h: 8.2, gap: 5.6 },
  maple: { mat: "wood", hp: 300, yield: 38, r: 0.72, h: 8.2, gap: 5.6 },
  boulder: { mat: "brick", hp: 300, yield: 32, r: 1.35, h: 2.2, gap: 3.4 },
  car: { mat: "metal", hp: 250, yield: 28, r: 1.45, h: 1.55, gap: 4.5 },
  crate: { mat: "metal", hp: 250, yield: 28, r: 1.05, h: 1.4, gap: 2.6 },
  fence: { mat: "metal", hp: 220, yield: 24, r: 1.1, h: 1.6, gap: 2.2 },
  haybale: { mat: "wood", hp: 140, yield: 20, r: 1.0, h: 1.25, gap: 2.4 },
  barrel: { mat: "metal", hp: 160, yield: 16, r: 0.55, h: 1.1, gap: 1.4 },
  bench: { mat: "wood", hp: 120, yield: 14, r: 0.85, h: 0.95, gap: 2.0 },
  lamp: { mat: "metal", hp: 120, yield: 12, r: 0.25, h: 4.6, gap: 1.2 }
};

// ---------------------------------------------------------------------------------------------
// extra buildings in the nine towns (placed in free slots so nothing overlaps)
const EXTRA = {
  tilted: [
    { kind: "harbor_hotel", w: 12, d: 12, floors: 4, color: "#7dd3fc", roofColor: "#334155", accentColor: "#fef08a", surf: "concrete" },
    { kind: "arcade_hall", w: 12, d: 9, floors: 2, color: "#c084fc", roofColor: "#581c87", accentColor: "#f0abfc", surf: "concrete" },
    { kind: "fish_market_hall", w: 13, d: 8, floors: 1, color: "#fdba74", roofColor: "#0f766e", accentColor: "#14b8a6", surf: "wood", openHangar: true },
    { kind: "brine_bakery", w: 8, d: 7, floors: 1, color: "#fde68a", roofColor: "#b45309", accentColor: "#f97316", surf: "brick" },
    { kind: "tower_flats", w: 10, d: 10, floors: 5, color: "#cbd5e1", roofColor: "#1e293b", accentColor: "#38bdf8", surf: "concrete" }
  ],
  pleasant: [
    { kind: "house_green", w: 10, d: 10, floors: 2, color: "#86efac", roofColor: "#14532d", accentColor: "#f8fafc", surf: "wood" },
    { kind: "house_plum", w: 11, d: 9, floors: 2, color: "#c4b5fd", roofColor: "#3b0764", accentColor: "#fef3c7", surf: "wood" },
    { kind: "house_sand", w: 10, d: 10, floors: 2, color: "#e7d3a9", roofColor: "#7c2d12", accentColor: "#38bdf8", surf: "brick" },
    { kind: "hollow_hall", w: 14, d: 10, floors: 1, color: "#fecaca", roofColor: "#7f1d1d", accentColor: "#fde047", surf: "brick", openHangar: true },
    { kind: "maple_cafe", w: 9, d: 8, floors: 1, color: "#fdba74", roofColor: "#9a3412", accentColor: "#fef08a", surf: "wood" }
  ],
  lootlake: [
    { kind: "lake_cabin_a", w: 8, d: 8, floors: 1, color: "#a16207", roofColor: "#365314", accentColor: "#fde68a", surf: "wood", rim: 1 },
    { kind: "lake_cabin_b", w: 8, d: 8, floors: 2, color: "#78350f", roofColor: "#1e3a8a", accentColor: "#93c5fd", surf: "wood", rim: 1 },
    { kind: "bait_hut", w: 7, d: 6, floors: 1, color: "#0e7490", roofColor: "#134e4a", accentColor: "#67e8f9", surf: "wood", rim: 1 }
  ],
  dusty: [
    { kind: "depot_scrap_shed", w: 12, d: 8, floors: 1, floorH: 4.2, color: "#a8a29e", roofColor: "#44403c", accentColor: "#f59e0b", surf: "metal", openHangar: true },
    { kind: "signal_box", w: 6, d: 6, floors: 2, color: "#d6d3d1", roofColor: "#3f3f46", accentColor: "#ef4444", surf: "brick" },
    { kind: "depot_crew_hut", w: 9, d: 7, floors: 1, color: "#b45309", roofColor: "#292524", accentColor: "#fde047", surf: "wood" }
  ],
  retail: [
    { kind: "mile_bookshop", w: 11, d: 9, floors: 2, color: "#fca5a5", roofColor: "#7f1d1d", accentColor: "#fef2f2", surf: "brick" },
    { kind: "mile_clinic", w: 12, d: 9, floors: 1, color: "#e0f2fe", roofColor: "#0369a1", accentColor: "#ef4444", surf: "concrete" },
    { kind: "mile_florist", w: 8, d: 7, floors: 1, color: "#f9a8d4", roofColor: "#831843", accentColor: "#fde68a", surf: "wood" },
    { kind: "mile_gym", w: 14, d: 10, floors: 2, color: "#94a3b8", roofColor: "#0f172a", accentColor: "#22d3ee", surf: "concrete" }
  ],
  salty: [
    { kind: "bend_green", w: 10, d: 10, floors: 2, color: "#bbf7d0", roofColor: "#166534", accentColor: "#f1f5f9", surf: "wood" },
    { kind: "bend_rose", w: 10, d: 9, floors: 2, color: "#fecdd3", roofColor: "#881337", accentColor: "#fef9c3", surf: "wood" },
    { kind: "bend_bait", w: 9, d: 8, floors: 1, color: "#fed7aa", roofColor: "#7c2d12", accentColor: "#38bdf8", surf: "wood" }
  ],
  fatal: [
    { kind: "grain_elevator_shed", w: 11, d: 10, floors: 1, floorH: 5, color: "#fde68a", roofColor: "#78716c", accentColor: "#ca8a04", surf: "metal", openHangar: true },
    { kind: "farm_stand", w: 8, d: 7, floors: 1, color: "#fb923c", roofColor: "#7c2d12", accentColor: "#fde047", surf: "wood" },
    { kind: "tool_shed", w: 7, d: 7, floors: 1, color: "#a8a29e", roofColor: "#57534e", accentColor: "#f59e0b", surf: "wood" },
    { kind: "farm_cottage", w: 10, d: 9, floors: 2, color: "#f5f5dc", roofColor: "#7c2d12", accentColor: "#22c55e", surf: "wood" }
  ],
  tomato: [
    { kind: "chili_smokehouse", w: 10, d: 8, floors: 1, color: "#b91c1c", roofColor: "#450a0a", accentColor: "#fde047", surf: "brick" },
    { kind: "ridge_cabin", w: 9, d: 8, floors: 2, color: "#92400e", roofColor: "#14532d", accentColor: "#fbbf24", surf: "wood" }
  ],
  greasy: [
    { kind: "car_wash_bay", w: 12, d: 8, floors: 1, color: "#bae6fd", roofColor: "#0c4a6e", accentColor: "#22d3ee", surf: "metal", openHangar: true },
    { kind: "diner_annex", w: 10, d: 8, floors: 1, color: "#fdba74", roofColor: "#1d4ed8", accentColor: "#fde047", surf: "concrete" },
    { kind: "pickle_outlet", w: 11, d: 9, floors: 2, color: "#bbf7d0", roofColor: "#14532d", accentColor: "#facc15", surf: "concrete" }
  ]
};
function townExtras(G) {
  const { W, ctx, rng } = G;
  for (const pid of Object.keys(EXTRA)) {
    const p = ctx.poiById[pid];
    for (const sp of EXTRA[pid]) {
      const fr = Math.max(sp.w, sp.d) * 0.5 + 3.6; let done = false;
      for (let t = 0; t < 500 && !done; t++) {
        const a = rng() * TAU;
        let rr = p.r * (0.26 + rng() * 0.62), x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
        if (sp.rim) { rr = 90 + rng() * 22; x = p.x + Math.cos(a) * rr; z = p.z + Math.sin(a) * rr; }
        if (Math.hypot(x - p.x, z - p.z) < 18 && !sp.rim) continue;
        if (occTest(W, x, z, fr, OCC.ALL)) continue;
        const h = G.H(x, z); if (h < 2.5) continue;
        if (!sp.rim && G.range(x, z, fr * 0.8) > 2.4) continue;
        if (sp.rim && (h < 8 || G.range(x, z, fr * 0.7) > 9)) continue;
        if (riverRd(W, x, z) < 24) continue;
        if (sp.rim) G.pad(x, z, Math.max(sp.w, sp.d) * 0.5 + 3, h);
        const dx = p.x - x, dz = p.z - z, yaw = Math.abs(dz) > Math.abs(dx) ? 0 : Math.PI / 2;
        G.bld({ poiId: p.id, ...sp, x, z, yaw, chests: sp.floors >= 4 ? 2 : (sp.floors >= 2 || rng() < 0.45) ? 1 : 0 }); done = true;
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// remote landmarks between the towns
const LM = (G, id, name, kind, x, z, extra) => G.W.landmarks.push(Object.assign({ id, name, kind, x, z }, extra || {}));
function hutLoot(G, b, n = 3) { for (let i = 0; i < n; i++) G.ctx.addLoot(b.x + (i - 1) * 1.4, b.y + 0.3, b.z + 0.8 * (i % 2 ? 1 : -1), 1); }

function farmstead(G, id, name, cx, cz, rad) {
  const { W, ctx } = G;
  const s = findSpot(G, { cx, cz, rad, fr: 30, maxRange: 5, minH: 4, rdMin: 55, maxH: 34 }); if (!s) return;
  const h = G.pad(s.x, s.z, 26, s.h);
  const yawH = G.rng() < 0.5 ? 0 : Math.PI / 2;
  const house = G.bld({ poiId: id, kind: "farmhouse_" + id, x: s.x - 11, z: s.z - 4, w: 10, d: 9, floors: 2, color: G.pick(["#f1efe6", "#fde68a", "#bfdbfe", "#fecaca"]), roofColor: "#7f1d1d", accentColor: "#22c55e", yaw: yawH, surf: "wood", chests: 1 });
  const barn = G.bld({ poiId: id, kind: "red_barn_" + id, x: s.x + 13, z: s.z + 3, w: 12, d: 15, floors: 1, floorH: 5, color: "#b91c1c", roofColor: "#450a0a", accentColor: "#f8fafc", yaw: 0, surf: "wood", openHangar: true, chests: 1 });
  const shed = G.bld({ poiId: id, kind: "tool_shed_" + id, x: s.x - 9, z: s.z + 14, w: 6, d: 6, floors: 1, color: "#a8a29e", roofColor: "#57534e", accentColor: "#f59e0b", yaw: 0, surf: "wood", chests: 0 });
  const sx = s.x + 12, sz = s.z - 13;
  G.deco({ k: "silo", x: sx, z: sz, y: h, r: 2.9, hgt: 12.5, color: "#cbd5e1" });
  ctx.addBox(sx - 2.9, h, sz - 2.9, sx + 2.9, h + 12, sz + 2.9, "metal", 0, { part: "collider" });
  occRect(W, sx - 5, sz - 5, sx + 5, sz + 5, OCC.DECO);
  G.paint({ t: "disc", x: s.x, z: s.z + 2, r: 21, c: "#b99a62", a: 0.55 });
  for (let i = 0; i < 7; i++) props(G, "haybale", s.x + 4 + G.rr(0, 17), s.z + 15 + G.rr(0, 6), 1, G.rng() * 6);
  for (let i = 0; i < 3; i++) props(G, "crate", s.x - 2 + G.rr(-6, 6), s.z + 10 + G.rr(-3, 3), 0.9);
  for (let i = 0; i < 2; i++) props(G, "barrel", s.x + 21 + G.rr(0, 3), s.z + G.rr(-6, 6), 1);
  // pen fence in front of the barn
  for (let i = 0; i < 6; i++) props(G, "fence", s.x + 5 + i * 2.5, s.z + 19, 1, 0);
  for (let i = 0; i < 3; i++) props(G, "fence", s.x + 5, s.z + 19 - (i + 1) * 2.5, 1, Math.PI / 2);
  hutLoot(G, house, 3); hutLoot(G, barn, 2);
  LM(G, id, name, "farm", s.x, s.z, { r: 28 });
  W._lmSpur = W._lmSpur || []; W._lmSpur.push([s.x - 2, s.z + 12, "dirt", id]);
}

function remoteLandmarks(G) {
  const { W, ctx, H } = G;
  // --- Saltback Lookout (summit of the central mountain) ---
  {
    const m = SUMMIT; let bx = m.x, bz = m.z, bh = -1;
    for (let r = 0; r < 30; r += 3) for (let a = 0; a < TAU; a += 0.6) { const x = m.x + Math.cos(a) * r, z = m.z + Math.sin(a) * r, h = H(x, z); if (h > bh) { bh = h; bx = x; bz = z; } }
    const h = G.pad(bx, bz, 12, bh);
    const b = G.bld({ poiId: "saltback", kind: "ranger_lookout", x: bx, z: bz, w: 6, d: 6, floors: 3, color: "#92400e", roofColor: "#14532d", accentColor: "#fbbf24", yaw: 0, surf: "wood", chests: 2 });
    G.deco({ k: "flag", x: bx + 3.9, z: bz + 3.9, y: h, hgt: 9 });
    hutLoot(G, b, 3); LM(G, "lookout", "Saltback Lookout", "lookout", bx, bz, { y: h });
    W._lmSpur = [[bx + 8, bz + 6, "dirt", "lookout"]];
  }
  // --- Antenna Knoll: lattice radio tower + equipment hut ---
  {
    const kn = MOUNTAINS[3]; let bx = kn.x, bz = kn.z, bh = -1;
    for (let r = 0; r < 24; r += 3) for (let a = 0; a < TAU; a += 0.6) { const x = kn.x + Math.cos(a) * r, z = kn.z + Math.sin(a) * r, h = H(x, z); if (h > bh) { bh = h; bx = x; bz = z; } }
    const h = G.pad(bx, bz, 11, bh);
    G.deco({ k: "radio", x: bx, z: bz, y: h, hgt: 58 });
    ctx.addBox(bx - 1.9, h, bz - 1.9, bx + 1.9, h + 7, bz + 1.9, "metal", 0, { part: "collider" });
    occCircle(W, bx, bz, 6, OCC.DECO);
    const b = G.bld({ poiId: "knoll", kind: "relay_hut", x: bx + 9, z: bz + 3, w: 6, d: 6, floors: 1, color: "#d6d3d1", roofColor: "#7f1d1d", accentColor: "#ef4444", yaw: 0, surf: "concrete", chests: 1 });
    for (let i = 0; i < 3; i++) props(G, "crate", bx - 7 + i * 2.2, bz + 7, 0.9);
    hutLoot(G, b, 2); LM(G, "radio", "Antenna Knoll", "radio", bx, bz, { y: h });
    W._lmSpur.push([bx + 8, bz + 10, "dirt", "radio"]);
  }
  // --- Gale Ridge wind turbines ---
  {
    const m = MOUNTAINS[2]; const ts = [];
    for (let i = 0; i < 6; i++) {
      const t = 0.1 + i * 0.16; let x = lerp(m.ax, m.bx, t), z = lerp(m.az, m.bz, t), bh = -1, bx = x, bz = z;
      for (let d = -14; d <= 14; d += 4) { const px = x + d * 0.95, pz = z + d * 0.3, hh = H(px, pz); if (hh > bh) { bh = hh; bx = px; bz = pz; } }
      const h = G.pad(bx, bz, 5, bh); ts.push([bx, bz, h]);
      G.deco({ k: "turbine", x: bx, z: bz, y: h, hgt: 44, ph: i * 1.7 });
      ctx.addBox(bx - 1.5, h, bz - 1.5, bx + 1.5, h + 6, bz + 1.5, "metal", 0, { part: "collider" });
      occCircle(W, bx, bz, 8, OCC.DECO);
    }
    const t3 = ts[2], b = G.bld({ poiId: "gale", kind: "turbine_hut", x: t3[0] - 16, z: t3[1] + 2, w: 6, d: 6, floors: 1, color: "#e2e8f0", roofColor: "#0369a1", accentColor: "#22d3ee", yaw: 0, surf: "concrete", chests: 1 });
    if (b) { G.pad(b.x, b.z, 7, G.H(b.x, b.z)); hutLoot(G, b, 3); }
    ctx.addChest("gale", ts[4][0] + 3, ts[4][2] + 0.0, ts[4][1] + 3, 0.7);
    LM(G, "turbines", "Gale Ridge Turbines", "turbines", t3[0], t3[1], { y: t3[2] });
    W._lmSpur.push([t3[0] - 16, t3[1] + 8, "dirt", "turbines"]);
  }
  // --- farmsteads ---
  farmstead(G, "farm_a", "Dale Farm", -505, 285, 60);
  farmstead(G, "farm_b", "Orchard Row Farm", -105, 480, 55);
  farmstead(G, "farm_c", "Sunup Farm", 480, 350, 70);
  farmstead(G, "farm_d", "Hollis Acres", 115, 405, 55);
  // --- Needle Wood Camp (tents in a pine clearing) ---
  {
    const s = findSpot(G, { cx: 150, cz: -262, rad: 70, fr: 15, maxRange: 4, rdMin: 40 });
    if (s) {
      const h = G.pad(s.x, s.z, 13, s.h);
      G.paint({ t: "disc", x: s.x, z: s.z, r: 14, c: "#a8875a", a: 0.7 });
      G.deco({ k: "firepit", x: s.x, z: s.z, y: h });
      occCircle(W, s.x, s.z, 14, OCC.DECO);
      const cols = ["#f59e0b", "#38bdf8", "#22c55e", "#f43f5e"];
      for (let i = 0; i < 4; i++) {
        const a = i * (TAU / 4) + 0.5, tx = s.x + Math.cos(a) * 8.5, tz = s.z + Math.sin(a) * 8.5;
        G.deco({ k: "tent", x: tx, z: tz, y: G.H(tx, tz), yaw: a + Math.PI / 2, color: cols[i] });
        ctx.addBox(tx - 1.5, G.H(tx, tz), tz - 1.3, tx + 1.5, G.H(tx, tz) + 1.5, tz + 1.3, "wood", 0, { part: "collider" });
        if (i < 2) ctx.addChest("camp", tx + Math.cos(a) * 3.2, G.H(tx + Math.cos(a) * 3.2, tz + Math.sin(a) * 3.2), tz + Math.sin(a) * 3.2, a);
      }
      for (let i = 0; i < 3; i++) { const a = 1.2 + i * 2.1; props(G, "bench", s.x + Math.cos(a) * 3.2, s.z + Math.sin(a) * 3.2, 1, a + Math.PI / 2); }
      props(G, "crate", s.x + 5, s.z - 5, 0.9); props(G, "barrel", s.x - 5, s.z + 5.5, 1);
      for (let i = 0; i < 4; i++) ctx.addLoot(s.x + G.rr(-9, 9), s.z && G.H(s.x, s.z) + 0.3, s.z + G.rr(-9, 9), 1);
      LM(G, "camp", "Needle Wood Camp", "camp", s.x, s.z, { y: h });
      W._lmSpur.push([s.x + 14, s.z + 2, "dirt", "camp"]);
    }
  }
  // --- Weathergate Ruins ---
  {
    const s = findSpot(G, { cx: 262, cz: -205, rad: 70, fr: 14, maxRange: 4, rdMin: 40, minH: 8 });
    if (s) {
      const h = G.pad(s.x, s.z, 12, s.h), st = ["#a8a29e", "#9c9690", "#b5afa6"];
      const wall = (x0, z0, x1, z1, ht) => ctx.addBox(x0, h, z0, x1, h + ht, z1, "concrete", 0, { part: "wall", color: G.pick(st) });
      const hx = 8.5, hz = 6.5, t = 0.55;
      // north & south walls with doorway gaps and broken tops
      for (const side of [-1, 1]) {
        const zc = s.z + side * hz;
        wall(s.x - hx, zc - t, s.x - 3, zc + t, G.rr(1.4, 3.6)); wall(s.x + 2, zc - t, s.x + hx, zc + t, G.rr(1.2, 3.6));
        if (side < 0) wall(s.x - 3, zc - t, s.x + 2, zc + t, 0.5);
      }
      wall(s.x - hx - t, s.z - hz, s.x - hx + t, s.z - 1.5, 3.4); wall(s.x - hx - t, s.z + 1.5, s.x - hx + t, s.z + hz, 1.6);
      wall(s.x + hx - t, s.z - hz, s.x + hx + t, s.z + 2, 2.2);
      for (const [px, pz] of [[-3.2, 0], [3.2, 0]]) wall(s.x + px - 0.6, s.z + pz - 0.6, s.x + px + 0.6, s.z + pz + 0.6, 4.2);
      wall(s.x - 3.9, s.z - 0.7, s.x + 3.9, s.z + 0.7, 0) ;
      occRect(W, s.x - hx - 3, s.z - hz - 3, s.x + hx + 3, s.z + hz + 3, OCC.DECO);
      ctx.addChest("ruins", s.x - 5, h + 0.05, s.z - 3, 0.4); ctx.addChest("ruins", s.x + 4.5, h + 0.05, s.z + 3, 3.4);
      for (let i = 0; i < 5; i++) { const a = G.rng() * TAU, rr = G.rr(10, 15); props(G, "boulder", s.x + Math.cos(a) * rr, s.z + Math.sin(a) * rr, G.rr(0.7, 1.4)); }
      for (let i = 0; i < 4; i++) ctx.addLoot(s.x + G.rr(-6, 6), h + 0.3, s.z + G.rr(-4, 4), 1);
      LM(G, "ruins", "Weathergate Ruins", "ruins", s.x, s.z, { y: h });
      W._lmSpur.push([s.x + 12, s.z + 10, "dirt", "ruins"]);
    }
  }
  // --- Slateback Quarry (stepped pit at the foot of Slate Teeth) ---
  {
    const s = findSpot(G, { cx: 245, cz: -400, rad: 60, fr: 34, maxRange: 24, rdMin: 60, minH: 19, maxH: 45 });
    if (s) {
      W._quarry = { x: s.x, z: s.z, r: 30, o: 44, depth: 12, h: s.h, ramp: Math.PI * 0.5 };
      occCircle(W, s.x, s.z, 46, OCC.DECO);
      const ox = s.x + 62, oz = s.z + 20;
      const oh = G.pad(ox, oz, 13, G.H(ox, oz));
      const office = G.bld({ poiId: "quarry", kind: "quarry_office", x: ox, z: oz, w: 10, d: 8, floors: 2, color: "#eab308", roofColor: "#3f3f46", accentColor: "#f8fafc", yaw: 0, surf: "metal", chests: 1 });
      const sh = G.bld({ poiId: "quarry", kind: "crusher_shed", x: ox - 17, z: oz + 8, w: 12, d: 9, floors: 1, floorH: 4.8, color: "#a8a29e", roofColor: "#292524", accentColor: "#f59e0b", yaw: 0, surf: "metal", openHangar: true, chests: 0 });
      G.deco({ k: "conveyor", x: s.x + 34, z: s.z - 26, y: s.h, yaw: 2.2 });
      for (let i = 0; i < 9; i++) { const a = G.rng() * TAU, rr = G.rr(4, 26); props(G, "boulder", s.x + Math.cos(a) * rr, s.z + Math.sin(a) * rr, G.rr(0.8, 1.9)); }
      for (let i = 0; i < 4; i++) props(G, "barrel", ox + 9 + i * 1.3, oz - 8, 1);
      for (let i = 0; i < 2; i++) props(G, "car", ox - 6 + i * 6, oz + 18, 1.25, 0.3 * i);
      const pitY = s.h - 12;
      ctx.addChest("quarry", s.x - 6, pitY, s.z - 3, 0.5);
      for (let i = 0; i < 5; i++) ctx.addLoot(s.x + G.rr(-12, 12), pitY + 0.3, s.z + G.rr(-12, 12), 1);
      hutLoot(G, office, 2);
      G.paint({ t: "disc", x: s.x, z: s.z, r: 46, c: "#8d887f", a: 0.5 });
      LM(G, "quarry", "Slateback Quarry", "quarry", s.x, s.z, { y: s.h });
      W._lmSpur.push([s.x, s.z + 30, "dirt", "quarry"]); W._lmSpur.push([ox - 2, oz + 14, "dirt", "quarry"]);
    }
  }
  // --- Old Pickle Mine entrance on a steep slope of Saltback Peak ---
  {
    const m = SUMMIT; let best = null, bs = -1;
    for (let a = 0; a < TAU; a += 0.12) for (let r = 62; r <= 88; r += 6) {
      const x = m.x + Math.cos(a) * r, z = m.z + Math.sin(a) * r, h = H(x, z);
      if (h < 20 || riverRd(W, x, z) < 40 || occTest(W, x, z, 12, OCC.ALL) || !farFromPois(x, z, 12)) continue;
      const gx = H(x + 3, z) - H(x - 3, z), gz = H(x, z + 3) - H(x, z - 3), sl = Math.hypot(gx, gz) / 6;
      const east = Math.cos(a) > 0.5; // face a side players can reach from the east roads
      const sc = sl - (sl > 0.9 ? 1 : 0) + (east ? 0.15 : 0); if (sl > 0.3 && sc > bs) { bs = sc; best = { x, z, h, gx, gz }; }
    }
    if (best) {
      const down = [-best.gx, -best.gz]; const face = Math.abs(down[0]) > Math.abs(down[1]) ? (down[0] > 0 ? 3 : 1) : (down[1] > 0 ? 2 : 0); // 0:-z 1:-x 2:+z 3:+x (outward)
      const dir = [[0, -1], [-1, 0], [0, 1], [1, 0]][face];
      const h = G.pad(best.x, best.z, 6, best.h - 0.5);
      const px = best.x, pz = best.z, nx = dir[0], nz = dir[1], tx = -nz, tz = nx;
      // rock face behind + timber frame
      const bx = px - nx * 2.4, bz = pz - nz * 2.4;
      const rockMin = [Math.min(bx - 3.6 * Math.abs(tx) - 1.6 * Math.abs(nx), bx + 3.6 * Math.abs(tx) + 1.6 * Math.abs(nx)), Math.min(bz - 3.6 * Math.abs(tz) - 1.6 * Math.abs(nz), bz + 3.6 * Math.abs(tz) + 1.6 * Math.abs(nz))];
      const rockMax = [Math.max(bx - 3.6 * Math.abs(tx) - 1.6 * Math.abs(nx), bx + 3.6 * Math.abs(tx) + 1.6 * Math.abs(nx)), Math.max(bz - 3.6 * Math.abs(tz) - 1.6 * Math.abs(nz), bz + 3.6 * Math.abs(tz) + 1.6 * Math.abs(nz))];
      ctx.addBox(rockMin[0], h, rockMin[1], rockMax[0], h + 5.2, rockMax[1], "concrete", 0, { part: "wall", color: "#6b6760" });
      for (const sd of [-1, 1]) { const qx = px + tx * 2.0 * sd, qz = pz + tz * 2.0 * sd; ctx.addBox(qx - 0.3, h, qz - 0.3, qx + 0.3, h + 3.2, qz + 0.3, "wood", 0, { part: "collider" }); }
      G.deco({ k: "portal", x: px, z: pz, y: h, face, yaw: Math.atan2(nx, nz) });
      occCircle(W, px, pz, 9, OCC.DECO);
      ctx.addChest("mine", px + nx * 3.6 + tx * 2.4, h, pz + nz * 3.6 + tz * 2.4, 0.8);
      props(G, "crate", px + nx * 4 - tx * 3, pz + nz * 4 - tz * 3, 0.9); props(G, "barrel", px + nx * 3.5 - tx * 4.6, pz + nz * 3.5 - tz * 4.6, 1);
      for (let i = 0; i < 3; i++) ctx.addLoot(px + nx * 5 + tx * (i - 1) * 2, h + 0.3, pz + nz * 5 + tz * (i - 1) * 2, 1);
      LM(G, "mine", "Old Pickle Mine", "mine", px, pz, { y: h });
      W._lmSpur.push([px + nx * 8, pz + nz * 8, "dirt", "mine"]);
    }
  }
  // --- Gull Pier: small dock on a south-coast beach ---
  {
    let ok = null;
    for (let dx = 0; dx <= 160 && !ok; dx += 10) for (const sgn of [1, -1]) {
      const x = 30 + dx * sgn; let zc = null;
      for (let z = 520; z < 690; z += 2) if (H(x, z) < 1.1) { zc = z; break; }
      if (zc && H(x, zc - 10) < 5.5 && H(x, zc - 10) > 0.6 && Math.abs(H(x + 6, zc) - H(x - 6, zc)) < 1.5 && !occTest(W, x, zc - 6, 6, OCC.ALL) && riverRd(W, x, zc) > 60) { ok = { x: Math.round(x / 2) * 2, z: zc }; break; }
    }
    if (ok) {
      const x = ok.x, z0 = ok.z - 3, z1 = ok.z + 26, y = 1.15;
      ctx.addBox(x - 1.5, y - 0.3, z0, x + 1.5, y, z1, "wood", 0, { part: "wall", color: "#a07a4a" });
      ctx.addBox(x - 5, y - 0.3, z1 - 6, x + 5, y, z1, "wood", 0, { part: "wall", color: "#a07a4a" });
      G.deco({ k: "pier", x, z0, z1, w: 3, y, endW: 10, endD: 6 });
      G.deco({ k: "boat", x: x + 5.6, z: z1 - 11, y: 0.0, yaw: 1.5708 });
      occRect(W, x - 6, z0 - 2, x + 6, z1 + 2, OCC.DECO);
      ctx.addChest("pier", x + 1.5, y, z1 - 3, 3.14); ctx.addLoot(x, y + 0.2, z0 + 12, 1); ctx.addLoot(x - 2, y + 0.2, z1 - 1, 1);
      props(G, "crate", x - 3.5, z1 - 3, 0.8, 0); props(G, "barrel", x - 4, z1 - 5.4, 1);
      LM(G, "pier", "Gull Pier", "pier", x, z0 + 10, { y });
      W._lmSpur.push([x, z0 - 6, "dirt", "pier"]);
    }
  }
}

// connect roads, spurs
const POI_STOP = { pleasant: 22, salty: 17 };
function truncateAtPoi(pts, p, stop, fromEnd) {
  const arr = fromEnd ? pts.slice().reverse() : pts.slice(); let cut = -1;
  for (let i = 0; i < arr.length; i++) if (Math.hypot(arr[i][0] - p.x, arr[i][1] - p.z) >= stop) { cut = i; break; }
  if (cut <= 0) return pts;
  const q = arr[cut], pr = arr[cut - 1], dq = Math.hypot(q[0] - p.x, q[1] - p.z), dp = Math.hypot(pr[0] - p.x, pr[1] - p.z), t = (stop - dp) / ((dq - dp) || 1);
  const out = [[lerp(pr[0], q[0], clamp(t, 0, 1)), lerp(pr[1], q[1], clamp(t, 0, 1))]].concat(arr.slice(cut));
  return fromEnd ? out.reverse() : out;
}

function townStreets(G) {
  const { W, ctx } = G;
  const A = W._astar;
  // ring roads around the green / bend
  for (const pid of Object.keys(POI_STOP)) {
    const p = ctx.poiById[pid], R = POI_STOP[pid], pts = [];
    for (let i = 0; i <= 40; i++) { const a = (i / 40) * TAU; pts.push([p.x + Math.cos(a) * R, p.z + Math.sin(a) * R]); }
    A.addRoad("asphalt", 6, pts, pid, pid, { ring: true });
    G.paint({ t: "disc", x: p.x, z: p.z, r: R - 3, c: "#5fbf4a", a: 0.8 });
    occCircle(W, p.x, p.z, R + 3, OCC.ROAD);
  }
  rasterRoads(W);
  // paths from every building door to the nearest road (local A* on a 2 m grid)
  const GS = 2, NN = 61;
  for (const b of W.buildings) {
    if (b.lm || b.poiId === "lootlake") continue;
    const poi = ctx.poiById[b.poiId]; if (!poi) continue;
    // door front: the door side that faces the POI centre
    const dAlongZ = Math.abs(Math.cos(b.yaw)) >= 0.5; let fx, fz;
    if (dAlongZ) { fx = b.x; fz = b.z + Math.sign(poi.z - b.z || 1) * (b.d / 2 + 3.3); } else { fz = b.z; fx = b.x + Math.sign(poi.x - b.x || 1) * (b.w / 2 + 3.3); }
    if (occTest(W, fx, fz, 1, OCC.ROAD | OCC.BLD)) { if (!occTest(W, fx, fz, 1, OCC.BLD)) continue; }
    const ox = fx - (NN >> 1) * GS, oz = fz - (NN >> 1) * GS;
    const blk = new Uint8Array(NN * NN), goal = new Uint8Array(NN * NN);
    for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) {
      const x = ox + i * GS, z = oz + j * GS, k = j * NN + i;
      if (occTest(W, x, z, 0.5, OCC.BLD | OCC.DECO | OCC.PAINT | OCC.PROP)) blk[k] = 1;
      else if (riverRd(W, x, z) < 6) blk[k] = 1;
      if (occTest(W, x, z, 0.5, OCC.ROAD) && !blk[k]) goal[k] = 1;
    }
    const s = (NN >> 1) * NN + (NN >> 1); blk[s] = 0; if (goal[s]) continue;
    const gc = new Float32Array(NN * NN).fill(1e9), par = new Int32Array(NN * NN).fill(-1), done = new Uint8Array(NN * NN), heap = new Heap();
    const hc = new Float32Array(NN * NN).fill(NaN), hAt = (i, j) => { const k = j * NN + i; let v = hc[k]; if (v !== v) v = hc[k] = ctx.H(ox + i * GS, oz + j * GS); return v; };
    gc[s] = 0; heap.push(0, s); let gotG = -1;
    while (heap.size) {
      const c = heap.pop(); if (done[c]) continue; done[c] = 1; if (goal[c]) { gotG = c; break; }
      const ci = c % NN, cj = (c / NN) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= NN || j >= NN) continue;
        const n = j * NN + i; if (blk[n] || done[n]) continue;
        if (hAt(i, j) < 1.2) { blk[n] = 1; continue; }
        const ng = gc[c] + (di && dj ? 1.414 : 1) * GS * (1 + Math.abs(hAt(i, j) - hAt(ci, cj)) * 0.8);
        if (ng < gc[n]) { gc[n] = ng; par[n] = c; heap.push(ng + Math.hypot(di, dj) * 0, n); }
      }
    }
    if (gotG < 0) continue;
    const path = []; for (let c = gotG; c >= 0; c = par[c]) { path.push([ox + (c % NN) * GS, oz + ((c / NN) | 0) * GS]); if (c === s) break; }
    path.reverse(); path.unshift([dAlongZ ? b.x : (fx > b.x ? b.x + b.w / 2 : b.x - b.w / 2), dAlongZ ? (fz > b.z ? b.z + b.d / 2 : b.z - b.d / 2) : b.z]);
    const sm = resample(chaikin(simplify(path, 1.5), 1), 3);
    const asph = ["city", "retail", "suburb", "greasy", "cannery", "fair", "mesa", "resort"].includes(poi.theme);
    A.addRoad(asph ? "asphalt" : "dirt", asph ? 4.2 : 3.4, sm, b.id, null, { drive: true });
    occPolyline(W, sm, asph ? 4.2 : 3.4, OCC.ROAD);
  }
}

function signs(G) {
  const { W, ctx } = G;
  const name = (id) => ctx.poiById[id].name;
  const lenOf = (r) => { let L = 0; for (let i = 0; i < r.pts.length - 1; i++) L += Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]); return L; };
  const place = (r, u, toId, rev) => {
    const q = roadPoint(r, u), dx = rev ? -q.dx : q.dx, dz = rev ? -q.dz : q.dz; // travel direction
    const nx = -dx, nz = -dz, side = [dz, -dx], off = r.w / 2 + 2.6;
    const x = q.x + side[0] * off, z = q.z + side[1] * off;
    if (occTest(W, x, z, 1.4, OCC.BLD | OCC.DECO | OCC.BRIDGE) || riverRd(W, x, z) < 4 || ctx.H(x, z) < 1) return;
    const poiTo = ctx.poiById[toId];
    const dist = Math.max(20, Math.round((Math.hypot(poiTo.x - x, poiTo.z - z)) / 10) * 10);
    W.signs.push({ x, z, yaw: Math.atan2(nx, nz), text: `${name(toId)}  ${dist} m`, w: 4.2, h: 1.0, big: false });
    occCircle(W, x, z, 1.2, OCC.DECO);
  };
  for (const r of W.roads) {
    if (!r.highway) continue; const L = lenOf(r);
    place(r, Math.min(0.45, 85 / L), r.to, false);
    place(r, Math.max(0.55, 1 - 85 / L), r.from, true);
    place(r, 0.5, r.to, false);
  }
  // big POI name boards at the first highway entrance of every town
  const seen = new Set();
  for (const r of W.roads) {
    if (!r.highway) continue;
    for (const [pid, rev] of [[r.from, false], [r.to, true]]) {
      if (seen.has(pid) || pid === "lootlake" && false) continue;
      const p = ctx.poiById[pid]; const L = lenOf(r), u = rev ? 1 - (p.r * 0.98) / L : (p.r * 0.98) / L;
      const q = roadPoint(r, clamp(u, 0.02, 0.98)), dx = rev ? -q.dx : q.dx, dz = rev ? -q.dz : q.dz;
      // sign faces travellers approaching the town: they travel toward the town centre
      const tdx = -dx, tdz = -dz; // travelling into town = opposite of leaving
      const side = [tdz, -tdx], off = r.w / 2 + 3.2, x = q.x + side[0] * off, z = q.z + side[1] * off;
      if (occTest(W, x, z, 2.2, OCC.BLD | OCC.DECO | OCC.BRIDGE) || riverRd(W, x, z) < 4 || ctx.H(x, z) < 1) continue;
      W.signs.push({ x, z, yaw: Math.atan2(-tdx, -tdz), text: p.name.toUpperCase(), w: 6.0, h: 1.5, big: true });
      occCircle(W, x, z, 2.4, OCC.DECO); seen.add(pid);
    }
  }
}

function roadside(G) {
  const { W, ctx } = G;
  const hw = (a, b) => W.roads.find((r) => r.highway && ((r.from === a && r.to === b) || (r.from === b && r.to === a)));
  // --- Pickle Pump gas station beside the highway between towns ---
  for (const rd of [hw("pleasant", "salty"), hw("tilted", "salty"), hw("tilted", "greasy"), hw("tilted", "tomato")]) {
    if (!rd) continue;
    for (let u of [0.5, 0.42, 0.58, 0.36, 0.64, 0.3, 0.7, 0.25, 0.75]) {
      const q = roadPoint(rd, u), px = q.x, pz = q.z;
      for (const side of [1, -1]) {
        const nx = -q.dz * side, nz = q.dx * side, x = px + nx * 17, z = pz + nz * 17;
        if (occTest(W, x, z, 12, OCC.ALL & ~OCC.PAINT) || riverRd(W, x, z) < 30 || G.range(x, z, 13) > 7 || ctx.H(x, z) < 6 || !farFromPois(x, z, 6)) continue;
        const h = G.pad(x, z, 15, ctx.H(x, z));
        const sh = G.bld({ poiId: "gas", kind: "pickle_pump_shop", x: x + (nx > 0 ? 6 : -6) * Math.abs(nx) , z: z + (nz > 0 ? 6 : -6) * Math.abs(nz), w: 10, d: 7, floors: 1, color: "#e2e8f0", roofColor: "#15803d", accentColor: "#facc15", yaw: Math.abs(nz) > Math.abs(nx) ? 0 : Math.PI / 2, surf: "concrete", chests: 1 });
        const cx = x - (nx > 0 ? 7 : -7) * Math.abs(nx), cz = z - (nz > 0 ? 7 : -7) * Math.abs(nz);
        G.deco({ k: "canopy", x: cx, z: cz, y: h, w: 12, d: 8, hgt: 4.6 });
        for (const [ox, oz] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) ctx.addBox(cx + ox - 0.3, h, cz + oz - 0.3, cx + ox + 0.3, h + 4.6, cz + oz + 0.3, "metal", 0, { part: "collider" });
        for (const ox of [-2.5, 2.5]) G.deco({ k: "pump", x: cx + ox, z: cz, y: h });
        occRect(W, cx - 7, cz - 5, cx + 7, cz + 5, OCC.DECO);
        G.deco({ k: "pricesign", x: x + nx * 4.5 * -1 + q.dx * 4, z: z + nz * 4.5 * -1 + q.dz * 4, y: h, hgt: 8 });
        props(G, "barrel", cx + 8.2, cz - 4, 1); props(G, "barrel", cx + 9.6, cz - 4, 1); props(G, "car", cx - 2, cz + 7.5, 1, 0.2);
        hutLoot(G, sh, 2); ctx.addLoot(cx, h + 0.3, cz + 1, 1);
        LM(G, "gas", "Pickle Pump", "gas", x, z, { y: h });
        W._lmSpur.push([x, z, "dirt", "gas"]);
        return;
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
export function genMapDetail(W, ctx) {
  const G = makeGen(W, ctx);
  W._lmSpur = [];
  // a graded, grid-aligned clearing east of Harvest Flats (flat build/training ground for tests and players alike)
  G.pad(401, 276, 16, 14.4); occCircle(W, 401, 276, 13, OCC.DECO);
  townExtras(G);
  remoteLandmarks(G);
  genPlaces(G, { OCC, occTest, occCircle, occRect, props });
  genRoads(W, ctx);
  // trim highways at suburb rings
  for (const r of W.roads) {
    if (!r.highway) continue;
    if (POI_STOP[r.from]) r.pts = truncateAtPoi(r.pts, ctx.poiById[r.from], POI_STOP[r.from], false);
    if (POI_STOP[r.to]) r.pts = truncateAtPoi(r.pts, ctx.poiById[r.to], POI_STOP[r.to], true);
  }
  rasterRoads(W);
  // dirt tracks to the remote landmarks
  for (const s of W._lmSpur) { const r = spurTo(W, s[0], s[1], s[2], 4.4, s[3]); if (r) r.spur = true; }
  genBridges(W, ctx);
  rasterRoads(W);
  roadside(G);
  townStreets(G);
  rasterRoads(W);
  signs(G);
  W.landmarks = W.landmarks || [];
  genScenery(G);
}

// forests, rocks, field patchwork, town furniture ...
function genScenery(G) {
  const { W, ctx, rng, H } = G;
  const bw = {}; 
  const slopeAt = (x, z) => Math.hypot(H(x + 3, z) - H(x - 3, z), H(x, z + 3) - H(x, z - 3)) / 6;
  const roadSet = W.roads.filter((r) => r.highway || r.type === "asphalt");

  // --- field patchwork around the farms ---
  W.fields = [];
  const crops = ["wheat", "wheat", "green", "plow", "sunflower", "pumpkin", "green", "lavender"];
  const farmCenters = [[-362, 392, 175]].concat(W.landmarks.filter((l) => l.kind === "farm").map((l) => [l.x, l.z, 95]));
  for (const [cx, cz, cr] of farmCenters) {
    let n = 0, want = cr > 120 ? 22 : 7;
    for (let t = 0; t < 500 && n < want; t++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * cr, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      const w = G.rr(24, 42), d = G.rr(18, 32), yaw = rng() < 0.5 ? 0 : Math.PI / 2, ew = yaw ? d : w, ed = yaw ? w : d;
      const h = H(x, z); if (h < 3.5 || h > 38 || G.range(x, z, Math.min(ew, ed) * 0.5) > 2.6) continue;
      if (occTest(W, x, z, Math.max(ew, ed) * 0.5 + 1, OCC.ALL & ~OCC.PAINT)) continue;
      if (W.fields.some((f) => Math.abs(f.x - x) < (f.ew + ew) / 2 + 3 && Math.abs(f.z - z) < (f.ed + ed) / 2 + 3)) continue;
      if (!farFromPois(x, z, 0) && Math.hypot(x - ctx.poiById.fatal.x, z - ctx.poiById.fatal.z) > ctx.poiById.fatal.r * 1.15) continue;
      // reject any with a river / steep neighbour on the corners
      let bad = false; for (const [ox, oz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const px = x + ox * ew / 2, pz = z + oz * ed / 2; if (H(px, pz) < 3 || riverRd(W, px, pz) < 12 || occTest(W, px, pz, 1, OCC.ALL & ~OCC.PAINT)) bad = true; }
      if (bad) continue;
      W.fields.push({ x, z, w, d, yaw, ew, ed, crop: crops[(rng() * crops.length) | 0] }); occRect(W, x - ew / 2, z - ed / 2, x + ew / 2, z + ed / 2, OCC.PAINT); n++;
    }
  }
  // hay bales scattered in the fields
  for (const f of W.fields) if (rng() < 0.55) for (let i = 0; i < 1 + ((rng() * 3) | 0); i++) props(G, "haybale", f.x + G.rr(-f.ew / 2 + 3, f.ew / 2 - 3), f.z + G.rr(-f.ed / 2 + 3, f.ed / 2 - 3), 1, rng() * 3, OCC.BLD | OCC.ROAD | OCC.DECO);

  // --- trees ---
  const treeOK = (x, z, sc) => {
    const h = H(x, z); if (h < 2.2 || h > 47) return false;
    if (occTest(W, x, z, 3.2, OCC.BLD | OCC.ROAD | OCC.DECO | OCC.BRIDGE | OCC.PAINT)) return false;
    if (riverRd(W, x, z) < 4) return false;
    if (ctx.tooClose(x, z, 4.6 * sc)) return false;
    return slopeAt(x, z) < 0.85;
  };
  const bio = {};
  const plant = (kind, x, z) => {
    const sc = kind === "pine" ? G.rr(0.9, 1.6) : G.rr(0.9, 1.45);
    if (!treeOK(x, z, sc)) return false;
    const D = PROPDEF[kind]; return !!ctx.addProp(kind, D.mat, x, z, D.hp, D.yield, D.r, D.h, sc, rng() * TAU);
  };
  let trees = 0;
  for (const zn of BIOME_ZONES.forest) {
    const want = Math.round(zn.r * zn.r * 0.016 * (zn.thin || 1)); let n = 0;
    for (let t = 0; t < want * 16 && n < want; t++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * zn.r * 1.1, x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
      const b = biomeAt(x, z, bio); if (rng() > Math.pow(b.forest, 0.9)) continue;
      // clumps: noise-modulated density
      if (vn2(x * 0.05, z * 0.05) < 0.28) continue;
      const kind = rng() < (zn.t === "pine" ? 0.82 : 0.5) ? "pine" : (b.autumn > 0.5 ? "maple" : "oak");
      if (plant(kind, x, z)) { n++; trees++; }
    }
  }
  // meadow copses
  for (let c = 0, made = 0; c < 400 && made < 20; c++) {
    const a = rng() * TAU, rr = Math.sqrt(rng()) * 540, cx = Math.cos(a) * rr, cz = Math.sin(a) * rr;
    const h = H(cx, cz); if (h < 5 || h > 38) continue; if (biomeAt(cx, cz, bio).forest > 0.1) continue;
    if (!farFromPois(cx, cz, 10)) continue;
    let k = 0; const n = 4 + ((rng() * 4) | 0);
    for (let i = 0; i < n * 3 && k < n; i++) { const aa = rng() * TAU, r2 = Math.sqrt(rng()) * 10; if (plant(rng() < 0.5 ? "oak" : "pine", cx + Math.cos(aa) * r2, cz + Math.sin(aa) * r2)) k++; }
    if (k) made++;
  }
  // autumn maples around Maple Hollow
  for (const zn of BIOME_ZONES.autumn) {
    let n = 0; for (let t = 0; t < 4000 && n < 160; t++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * zn.r, x = zn.x + Math.cos(a) * rr, z = zn.z + Math.sin(a) * rr;
      if (rng() > biomeAt(x, z, bio).autumn * 0.9) continue; if (vn2(x * 0.045 + 9, z * 0.045) < 0.25) continue;
      const poi = ctx.poiById.pleasant, inTown = Math.hypot(x - poi.x, z - poi.z) < poi.r; if (inTown && rng() < 0.5) continue;
      if (plant("maple", x, z)) n++;
    }
  }
  // roadside rows of trees
  for (const r of roadSet) {
    if (!r.highway) continue; const L = Math.max(1, r.pts.length);
    for (let i = 4; i < L - 4; i += 4 + ((rng() * 6) | 0)) {
      const a = r.pts[i], b = r.pts[Math.min(L - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, side = rng() < 0.5 ? 1 : -1, off = r.w / 2 + 3.4 + rng() * 4;
      plant(rng() < 0.5 ? "oak" : "pine", a[0] + (-dz / l) * off * side, a[1] + (dx / l) * off * side);
    }
  }

  // --- rocks ---
  const rock = (x, z, sc) => { if (occTest(W, x, z, 2.5 * sc, OCC.BLD | OCC.ROAD | OCC.DECO | OCC.BRIDGE | OCC.PAINT) || H(x, z) < 1.6) return false; return !!props(G, "boulder", x, z, sc, rng() * TAU); };
  let rocks = 0;
  for (const m of MOUNTAINS) for (let t = 0; t < 4000 && rocks < 150; t++) {
    const a = rng() * TAU, rr = Math.sqrt(rng()) * m.r;
    let x, z; if (m.ax !== undefined) { const u = rng(); x = lerp(m.ax, m.bx, u) + Math.cos(a) * rr; z = lerp(m.az, m.bz, u) + Math.sin(a) * rr; } else { x = m.x + Math.cos(a) * rr; z = m.z + Math.sin(a) * rr; }
    if (slopeAt(x, z) < 0.38 && rng() < 0.9) continue;
    if (rock(x, z, G.rr(0.9, 2.5))) rocks++;
  }
  for (let t = 0, n = 0; t < 3000 && n < 70; t++) { const a = rng() * TAU, rr = Math.sqrt(rng()) * 560; if (rock(Math.cos(a) * rr, Math.sin(a) * rr, G.rr(0.8, 1.7))) n++; }
  for (const rv of W.rivers) for (let i = 2; i < rv.pts.length - 2; i += 2) for (const sd of [-1, 1]) {
    if (rng() > 0.55) continue; const p = rv.pts[i], q = rv.pts[i + 1], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, off = p[2] + 2 + rng() * 5;
    rock(p[0] + (-dz / l) * off * sd, p[1] + (dx / l) * off * sd, G.rr(0.7, 1.4));
  }

  // --- cars on the highways and in towns ---
  let cars = 0;
  for (const r of roadSet) {
    const n = r.highway ? 4 : 0;
    for (let k = 0; k < n; k++) {
      const q = roadPoint(r, G.rr(0.12, 0.88)), side = rng() < 0.5 ? 1 : -1, off = r.w * 0.27 * side;
      const x = q.x - q.dz * off, z = q.z + q.dx * off;
      if (occTest(W, x, z, 2, OCC.BRIDGE | OCC.BLD | OCC.DECO) || H(x, z) < 2) continue;
      if (props(G, "car", x, z, 1, Math.atan2(q.dx, q.dz) + (rng() < 0.5 ? 0 : Math.PI) + G.rr(-0.12, 0.12), OCC.BLD | OCC.DECO | OCC.BRIDGE)) cars++;
    }
  }
  for (const p of POIS) {
    if (!["city", "retail", "suburb", "greasy"].includes(p.theme)) continue;
    for (let t = 0, n = 0; t < 80 && n < (p.theme === "suburb" ? 3 : 5); t++) {
      const b = W.buildings[(rng() * W.buildings.length) | 0]; if (b.poiId !== p.id) continue;
      const side = rng() < 0.5 ? 1 : -1, x = b.x + (rng() < 0.5 ? side * (b.w / 2 + 4) : G.rr(-b.w / 2, b.w / 2)), z = b.z + (x === b.x ? 0 : 0) + (Math.abs(x - b.x) > b.w / 2 ? G.rr(-b.d / 2, b.d / 2) : side * (b.d / 2 + 4));
      if (props(G, "car", x, z, 1, rng() < 0.5 ? 0 : Math.PI / 2)) n++;
    }
  }

  // --- crates & barrels by buildings, hay and fences in yards ---
  for (const b of W.buildings) {
    const poi = ctx.poiById[b.poiId]; if (b.lm || !poi) continue;
    if (rng() < 0.55) { const sx = rng() < 0.5 ? 1 : -1; props(G, "crate", b.x + sx * (b.w / 2 + 2.2), b.z + b.d / 2 * (rng() < 0.5 ? 1 : -1) * 0.7, G.rr(0.8, 1), rng() * 3); }
    if (rng() < 0.3) props(G, "barrel", b.x + (rng() < 0.5 ? 1 : -1) * (b.w / 2 + 1.6), b.z + G.rr(-b.d / 3, b.d / 3), 1);
    if (poi.theme === "suburb" && /house|bend_|mile_home/.test(b.kind)) {
      // front yard fence on the side facing the centre, with a gate gap
      const fx = Math.sign(poi.x - b.x), fz = Math.sign(poi.z - b.z);
      const alongX = Math.abs(poi.z - b.z) > Math.abs(poi.x - b.x);
      const m = 5.6;
      if (alongX) { const zc = b.z + fz * (b.d / 2 + m); for (let x = b.x - b.w / 2 - m; x <= b.x + b.w / 2 + m; x += 2.5) if (Math.abs(x - b.x) > 3.4) props(G, "fence", x, zc, 1, 0); for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) props(G, "fence", b.x + sx * (b.w / 2 + m), zc - fz * (k + 1) * 2.5, 1, Math.PI / 2); }
      else { const xc = b.x + fx * (b.w / 2 + m); for (let z = b.z - b.d / 2 - m; z <= b.z + b.d / 2 + m; z += 2.5) if (Math.abs(z - b.z) > 3.4) props(G, "fence", xc, z, 1, Math.PI / 2); for (const sz of [-1, 1]) for (let k = 0; k < 2; k++) props(G, "fence", xc - fx * (k + 1) * 2.5, b.z + sz * (b.d / 2 + m), 1, 0); }
    }
  }
  // Rustbelt rails + parked wagons
  {
    const p = ctx.poiById.dusty, zr = p.z + 9;
    G.paint({ t: "rail", x0: p.x - 95, z0: zr, x1: p.x + 95, z1: zr });
    G.paint({ t: "rail", x0: p.x - 14, z0: zr, x1: p.x - 14, z1: p.z + 22 });
    occRect(W, p.x - 95, zr - 3, p.x + 95, zr + 3, OCC.PAINT);
    const cols = ["#b91c1c", "#1d4ed8", "#ca8a04", "#15803d"];
    for (let i = 0; i < 3; i++) { const x0 = p.x - 78 + i * 13.4; if (occTest(W, x0 + 6, zr, 3, OCC.BLD | OCC.DECO)) continue; ctx.addBox(x0, G.H(x0, zr) + 0.5, zr - 1.5, x0 + 12.4, G.H(x0, zr) + 3.6, zr + 1.5, "metal", 0, { part: "wall", color: cols[i % 4] }); }
  }

  // --- street lamps & benches in the towns ---
  const lampRoads = W.roads.filter((r) => r.type === "asphalt" && (r.drive || r.ring || r.highway));
  for (const p of POIS) {
    if (!["city", "retail", "suburb", "greasy"].includes(p.theme)) continue;
    let n = 0; const cap = p.theme === "suburb" ? 8 : 12;
    for (const r of lampRoads) for (let i = 2; i < r.pts.length - 2 && n < cap; i += 8) {
      const a = r.pts[i]; if (Math.hypot(a[0] - p.x, a[1] - p.z) > p.r * 0.85) continue; const b = r.pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, side = ((i >> 3) & 1) ? 1 : -1, off = r.w / 2 + 1.5;
      if (props(G, "lamp", a[0] + (-dz / l) * off * side, a[1] + (dx / l) * off * side, 1, 0, OCC.BLD | OCC.DECO | OCC.BRIDGE)) n++;
    }
    for (let t = 0, k = 0; t < 60 && k < 4; t++) {
      const a = rng() * TAU, rr = G.rr(10, p.r * 0.6), x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
      if (props(G, "bench", x, z, 1, Math.atan2(p.x - x, p.z - z) + Math.PI)) k++;
    }
  }
  // parks: trees on the Maple green, a gazebo, a plaza fountain
  { const p = ctx.poiById.pleasant; for (let i = 0; i < 9; i++) { const a = i * 0.7, rr = G.rr(5, 15); const x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr; plant(i % 3 ? "maple" : "oak", x, z); }
    G.deco({ k: "gazebo", x: p.x + 4, z: p.z - 2, y: G.H(p.x + 4, p.z - 2) }); occCircle(W, p.x + 4, p.z - 2, 6, OCC.DECO); }
  { const p = ctx.poiById.salty; for (let i = 0; i < 4; i++) plant("maple", p.x + G.rr(-9, 9), p.z + G.rr(-9, 9)); }
  { const p = ctx.poiById.tilted, fx = p.x + 12, fz = p.z - 14; if (!occTest(W, fx, fz, 6, OCC.BLD | OCC.DECO)) { G.deco({ k: "fountain", x: fx, z: fz, y: G.H(fx, fz) }); occCircle(W, fx, fz, 6.5, OCC.DECO); ctx.addBox(fx - 3.6, G.H(fx, fz), fz - 3.6, fx + 3.6, G.H(fx, fz) + 1.0, fz + 3.6, "concrete", 0, { part: "wall", color: "#cbd5e1" }); } }
  // plazas painted for the two paved towns
  for (const id of ["tilted", "retail"]) { const p = ctx.poiById[id]; G.paint({ t: "plaza", x: p.x, z: p.z, r: p.r * 0.66 }); }

  // --- power line, billboard ---
  powerline(G);
  billboard(G);
  // a handful of crates on the open hillsides for mats
  for (let t = 0, n = 0; t < 600 && n < 26; t++) { const a = rng() * TAU, rr = Math.sqrt(rng()) * 520, x = Math.cos(a) * rr, z = Math.sin(a) * rr; if (H(x, z) > 4 && props(G, "crate", x, z, 0.9)) n++; }
}

function powerline(G) {
  const { W, ctx } = G;
  const r = W.roads.find((q) => q.highway && ((q.from === "tilted" && q.to === "greasy") || (q.from === "greasy" && q.to === "tilted"))); if (!r) return;
  const L = (() => { let l = 0; for (let i = 0; i < r.pts.length - 1; i++) l += Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]); return l; })();
  let last = null; const towers = [];
  for (let s = 90; s < L - 90; s += 52) {
    const q = roadPoint(r, s / L), side = 1, off = r.w / 2 + 15, x = q.x - q.dz * off * side, z = q.z + q.dx * off * side;
    if (occTest(W, x, z, 4, OCC.ALL) || ctx.H(x, z) < 2.5 || riverRd(W, x, z) < 14) { last = null; continue; }
    const h = ctx.H(x, z), yaw = Math.atan2(q.dx, q.dz);
    G.deco({ k: "pylon", x, z, y: h, yaw, hgt: 17 }); ctx.addBox(x - 0.9, h, z - 0.9, x + 0.9, h + 5, z + 0.9, "metal", 0, { part: "collider" }); occCircle(W, x, z, 4, OCC.DECO);
    towers.push([x, z, h, yaw]);
    if (last) {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      for (const [off2, hh] of [[-3.3, 14.6], [3.3, 14.6], [0, 17.2]]) W.wires.push([last[0] + c * off2, last[2] + hh, last[1] - sn * off2, x + c * off2, h + hh, z - sn * off2]);
    }
    last = [x, z, h, yaw];
  }
  if (towers.length) G.W.landmarks.push({ id: "powerline", name: "Powerline", kind: "powerline", x: towers[0][0], z: towers[0][1] });
}
function billboard(G) {
  const { W, ctx } = G;
  for (const [a, b] of [["pleasant", "salty"], ["tilted", "pleasant"], ["tilted", "tomato"]]) {
    const r = W.roads.find((q) => q.highway && ((q.from === a && q.to === b) || (q.from === b && q.to === a))); if (!r) continue;
    for (const u of [0.5, 0.4, 0.6, 0.33, 0.67]) {
      const q = roadPoint(r, u);
      for (const side of [1, -1]) {
        const off = r.w / 2 + 14, x = q.x - q.dz * off * side, z = q.z + q.dx * off * side;
        if (occTest(W, x, z, 10, OCC.ALL) || ctx.H(x, z) < 4 || riverRd(W, x, z) < 20 || G.range(x, z, 8) > 3) continue;
        const h = G.pad(x, z, 8, ctx.H(x, z)), yaw = Math.atan2(q.x - x, q.z - z); // face the road
        G.deco({ k: "billboard", x, z, y: h, yaw, w: 15, hh: 6.2, hgt: 8 });
        const c = Math.cos(yaw), sn = Math.sin(yaw);
        for (const o of [-5.5, 5.5]) { const lx = x + c * o, lz = z - sn * o; ctx.addBox(lx - 0.35, h, lz - 0.35, lx + 0.35, h + 8, lz + 0.35, "metal", 0, { part: "collider" }); }
        occCircle(W, x, z, 9, OCC.DECO); G.W.landmarks.push({ id: "billboard", name: "Dilly Brine Billboard", kind: "billboard", x, z });
        return;
      }
    }
  }
}
