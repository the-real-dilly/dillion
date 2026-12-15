// THIN AIR — the Brinehorn. Heightfield, route, sections, camps and features.
// DOM-free: runs headless in Node. Deterministic (no seed: the mountain is handcrafted).
//
// World: metres, +Y up, summit at (0, SUMMIT_Y, 0), Base Camp due south (+Z).
// Displayed altitude = ALT_BASE + y * ALT_SCALE (the world height is compressed 5x so the
// full climb lands at ~25-35 min; see CONTRACT.md "Altitude scale").

import {
  clamp, lerp, smoothstep, fbm2, ridged2, valueNoise2, hash2, catmullRomXZ, len2, len3, segT2, makeRng,
} from "./util.js?v=20261215172834";

export const ALT_BASE = 5100;
export const ALT_SCALE = 5;
export const SUMMIT_ALT = 8540;
export const SUMMIT_Y = (SUMMIT_ALT - ALT_BASE) / ALT_SCALE; // 688
export const altOf = (y) => ALT_BASE + y * ALT_SCALE;
export const yOfAlt = (alt) => (alt - ALT_BASE) / ALT_SCALE;

export const SURF = { snow: 0, ice: 1, rock: 2, crevasse: 3, cornice: 4 };
export const SURF_NAMES = ["snow", "ice", "rock", "crevasse", "cornice"];

export const GRID = { x0: -1400, z0: -1200, cell: 4, nx: 701, nz: 751 };

export const CAMP_DEFS = [
  { name: "Base Camp", short: "BC", alt: 5100 },
  { name: "Camp I", short: "C1", alt: 5900 },
  { name: "Camp II", short: "C2", alt: 6700 },
  { name: "Camp III", short: "C3", alt: 7500 },
  { name: "Camp IV", short: "C4", alt: 8000 },
  { name: "Summit", short: "Top", alt: 8540 },
];

// Section i runs from camp i to camp i+1.
export const SECTION_DEFS = [
  { id: "icefall", name: "The Shattered Icefall", blurb: "Crevasses, snow bridges and ladders." },
  { id: "couloir", name: "The Ink Couloir", blurb: "Steep ice, fixed ropes, spindrift." },
  { id: "shoulder", name: "The Windback Shoulder", blurb: "Open slopes and wind gusts." },
  { id: "serac", name: "The Serac Gate", blurb: "Falling ice and an overhanging wall." },
  { id: "ridge", name: "The Summit Ridge", blurb: "Knife edge, cornices, the thinnest air." },
];

// Waypoints: [x, z, y, opts]. y is world height. opts.camp marks a camp index.
// prof: corridor cross-profile ('flat' | 'camp' | 'couloir' | 'ridge'), w: corridor core half-width.
const Y = yOfAlt;
const WAYPOINTS = [
  // --- Section 0: the Shattered Icefall (BC 5100 -> C1 5900)
  [0, 1170, 0, { camp: 0, prof: "camp", w: 20 }],
  [6, 1130, 2, { w: 12 }],
  [10, 1090, 7, { w: 12 }],
  [-2, 1048, 16, { w: 11 }],
  [-16, 1010, 28, { w: 11 }],
  [-15, 975, 40, { w: 10 }],
  [-2, 950, 48, { w: 10 }],
  [4, 941, 58, { w: 10, surf: "ice" }], // ice step 1 (~43 deg)
  [16, 910, 70, { w: 10 }],
  [18, 880, 82, { w: 10 }],
  [6, 858, 92, { w: 10 }],
  [-8, 836, 104, { w: 10 }],
  [-14, 828, 114, { w: 10, surf: "ice" }], // ice step 2 (~45 deg)
  [-28, 803, 128, { w: 10 }],
  [-38, 778, 144, { w: 10 }],
  [-44, 752, Y(5900), { camp: 1, prof: "camp", w: 15 }],
  // --- Section 1: the Ink Couloir (C1 -> C2 6700)
  [-47, 728, 168, { w: 9 }],
  [-50, 706, 178, { w: 8 }],
  [-52, 690, 188, { w: 7, prof: "couloir" }],
  [-54, 662, 214, { w: 7, prof: "couloir" }],
  [-56, 636, 240, { w: 7, prof: "couloir", surf: "ice" }],
  [-57, 629, 258, { w: 7, prof: "couloir", surf: "ice" }], // ice step (~68 deg, front-pointing)
  [-58, 606, 280, { w: 7, prof: "couloir" }],
  [-60, 582, 303, { w: 7, prof: "couloir" }],
  [-62, 566, 316, { w: 8 }],
  [-66, 548, Y(6700), { camp: 2, prof: "camp", w: 14 }],
  // --- Section 2: the Windback Shoulder (C2 -> C3 7500)
  [-40, 522, 332, { w: 14 }],
  [-4, 500, 347, { w: 14 }],
  [30, 470, 364, { w: 14 }],
  [46, 440, 380, { w: 14 }],
  [62, 412, 398, { w: 14 }],
  [86, 386, 418, { w: 14 }],
  [108, 360, 440, { w: 14 }],
  [128, 330, 462, { w: 14 }],
  [146, 304, Y(7500), { camp: 3, prof: "camp", w: 14 }],
  // --- Section 3: the Serac Gate (C3 -> C4 8000)
  [132, 284, 485, { w: 9 }],
  [114, 266, 490, { w: 9 }],
  [96, 252, 495, { w: 9 }],
  [82, 242, 500, { w: 8 }],
  [79, 234, 527, { w: 8, surf: "ice" }], // the overhung ice wall (~72 deg)
  [84, 220, 540, { w: 8, surf: "ice" }],
  [96, 206, 552, { w: 9 }],
  [110, 192, 566, { w: 10 }],
  [124, 178, Y(8000), { camp: 4, prof: "camp", w: 12 }],
  // --- Section 4: the Summit Ridge (C4 -> summit 8540)
  [112, 154, 590, { w: 6, prof: "ridge" }],
  [100, 130, 600, { w: 4, prof: "ridge" }],
  [86, 108, 610, { w: 4, prof: "ridge" }],
  [74, 92, 618, { w: 4, prof: "ridge" }],
  [70.5, 88.2, 633.5, { w: 4, prof: "ridge", surf: "rock" }], // the Broken Tooth rock step (~66 deg front-point)
  [58, 71, 642, { w: 4, prof: "ridge" }],
  [44, 54, 650, { w: 4, prof: "ridge" }],
  [30, 36, 661, { w: 4, prof: "ridge" }],
  [16, 18, 674, { w: 5, prof: "ridge" }],
  [0, 0, SUMMIT_Y, { camp: 5, prof: "camp", w: 5 }],
];

// Base mountain: ridge lines [x, z, y]. Height = max over segments of (ridge height - face drop).
const RIDGES = [
  // SE ridge: summit -> Camp IV -> the shoulder -> down to the south-east
  [[0, 0, SUMMIT_Y + 2], [124, 178, 582], [150, 300, 470], [250, 560, 300], [380, 900, 140], [520, 1300, -40]],
  // SW ridge
  [[0, 0, SUMMIT_Y], [-170, 150, 540], [-330, 360, 400], [-560, 700, 200], [-820, 1150, 0]],
  // N ridge
  [[0, 0, SUMMIT_Y], [-40, -260, 470], [-120, -650, 200], [-200, -1100, -80]],
  // E ridge
  [[0, 0, SUMMIT_Y], [260, -60, 470], [620, -150, 220], [1050, -260, -60]],
  // W spur off the SW ridge
  [[-170, 150, 540], [-480, 60, 330], [-950, -40, 20]],
  // South buttress (holds the couloir and the shoulder)
  [[0, 0, SUMMIT_Y], [-40, 300, 440], [-80, 560, 334], [-70, 760, 168], [-40, 1000, 30], [0, 1350, -30]],
  // Subsidiary peaks framing the valley
  [[-640, 980, 210], [-760, 1300, 60]],
  [[700, 820, 180], [860, 1200, 30]],
  [[-700, -600, 260], [-1000, -900, 40]],
  [[780, 500, 240], [1100, 300, 40]],
];

// Broad glacier / apron shapes: [x, z, y] lines with a gentle cross slope.
const APRONS = [
  { pts: [[0, 1700, -60], [0, 1170, -3], [-10, 1010, 22], [-30, 860, 90], [-44, 752, 152]], k: 0.16 },
  { pts: [[-66, 548, 312], [40, 460, 362], [146, 304, 472]], k: 0.55 },
];

let CACHED = null;

/** Build (once) and return the mountain. */
export function buildMountain() {
  if (CACHED) return CACHED;
  const t0 = Date.now();
  const M = {};
  M.ALT_BASE = ALT_BASE;
  M.ALT_SCALE = ALT_SCALE;
  M.SUMMIT_Y = SUMMIT_Y;
  M.altOf = altOf;
  M.yOfAlt = yOfAlt;
  M.grid = GRID;

  buildRoute(M);
  buildSectionsAndCamps(M);
  buildFeatures(M);
  buildHeightfield(M);
  finishFeatures(M);
  M.genMs = Date.now() - t0;
  CACHED = M;
  return M;
}

// ------------------------------------------------------------------ route
function buildRoute(M) {
  const wps = WAYPOINTS.map(([x, z, y, o = {}], i) => ({ x, z, y, i, ...o, prof: o.prof || "flat", w: o.w || 10 }));
  M.waypoints = wps;
  const dense = catmullRomXZ(wps, 2);
  // y: piecewise-linear in horizontal arc length within each waypoint segment
  const segLen = new Array(wps.length).fill(0);
  const segAcc = [];
  for (let k = 0; k < dense.length; k++) {
    const p = dense[k];
    if (k > 0) {
      const q = dense[k - 1];
      const d = len2(p.x - q.x, p.z - q.z);
      if (q.wp === p.wp) segLen[p.wp] += d;
      else segLen[q.wp] += d;
    }
  }
  const acc = new Array(wps.length).fill(0);
  const samples = [];
  let s = 0, sh = 0;
  for (let k = 0; k < dense.length; k++) {
    const p = dense[k];
    let wp = p.wp;
    if (k > 0) {
      const q = dense[k - 1];
      const d = len2(p.x - q.x, p.z - q.z);
      acc[q.wp === p.wp ? p.wp : q.wp] += d;
      sh += d;
    }
    let f;
    if (k === dense.length - 1) { wp = wps.length - 2; f = 1; }
    else f = segLen[wp] > 0 ? clamp(acc[wp] / segLen[wp]) : 0;
    if (p.wt === 0 && k > 0) f = 0;
    const a = wps[wp], b = wps[wp + 1];
    const y = lerp(a.y, b.y, f);
    if (k > 0) {
      const q = samples[k - 1];
      s += len3(p.x - q.x, y - q.y, p.z - q.z);
    }
    // section: the segment wp belongs to the section of the camp at or before it
    samples.push({ x: p.x, z: p.z, y, s, sh, wp, f, sec: 0, tx: 0, tz: -1, rx: 1, rz: 0, w: lerp(a.w, b.w, f), prof: f < 0.5 ? a.prof : b.prof, surf: b.surf || null, grade: 0 });
  }
  // fix wp segment start samples (wt=0 means start of segment)
  for (let k = 0; k < samples.length; k++) {
    const p = samples[k];
    const a = Math.max(0, k - 1), b = Math.min(samples.length - 1, k + 1);
    let tx = samples[b].x - samples[a].x, tz = samples[b].z - samples[a].z;
    const L = Math.hypot(tx, tz) || 1;
    tx /= L; tz /= L;
    p.tx = tx; p.tz = tz; p.rx = -tz; p.rz = tx;
    const dh = Math.hypot(samples[b].x - samples[a].x, samples[b].z - samples[a].z) || 1;
    p.grade = (samples[b].y - samples[a].y) / dh;
    // the "prof" of camp waypoints only applies close to them
    const A = wps[p.wp], B = wps[p.wp + 1];
    const dA = len2(p.x - A.x, p.z - A.z), dB = B ? len2(p.x - B.x, p.z - B.z) : 1e9;
    let prof = "flat", w = lerp(A.w, B ? B.w : A.w, p.f);
    if (A.prof === "camp" && dA < 18) { prof = "camp"; w = Math.max(w, A.w); }
    else if (B && B.prof === "camp" && dB < 18) { prof = "camp"; w = Math.max(w, B.w); }
    else if (A.prof === B?.prof) prof = A.prof;
    else prof = p.f < 0.5 ? (A.prof === "camp" ? B.prof : A.prof) : (B.prof === "camp" ? A.prof : B.prof);
    p.prof = prof;
    p.w = w;
    p.surf = B && B.surf ? B.surf : null;
  }
  M.route = samples;
  M.routeLength = samples[samples.length - 1].s;
  M.routeStep = 2;

  // spatial hash of samples for nearest queries
  const BK = 16;
  const buckets = new Map();
  samples.forEach((p, i) => {
    const key = Math.floor(p.x / BK) + "," + Math.floor(p.z / BK);
    let arr = buckets.get(key);
    if (!arr) buckets.set(key, (arr = []));
    arr.push(i);
  });
  M._routeBuckets = { BK, buckets };

  /** Interpolated route point at arc length s. */
  M.routeAt = (sq) => {
    const R = M.route;
    sq = clamp(sq, 0, M.routeLength);
    let lo = 0, hi = R.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (R[mid].s <= sq) lo = mid; else hi = mid;
    }
    const a = R[lo], b = R[hi];
    const f = b.s > a.s ? (sq - a.s) / (b.s - a.s) : 0;
    return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), z: lerp(a.z, b.z, f), tx: a.tx, tz: a.tz, rx: a.rx, rz: a.rz, i: lo, s: sq, sec: a.sec, grade: a.grade, w: a.w, prof: a.prof };
  };
  /** Nearest route sample to (x,z). Optional hint index window for speed/disambiguation. */
  M.routeQuery = (x, z, hintS = null, win = 40) => {
    const R = M.route;
    let best = -1, bd = 1e18;
    if (hintS != null) {
      const c = M.routeAt(hintS).i;
      const n = Math.ceil(win / 2);
      for (let k = Math.max(0, c - n); k <= Math.min(R.length - 1, c + n); k++) {
        const p = R[k];
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) { bd = d; best = k; }
      }
      if (bd < 900) return finishQuery(R, best, x, z);
    }
    const { BK, buckets } = M._routeBuckets;
    const bx = Math.floor(x / BK), bz = Math.floor(z / BK);
    for (let r = 0; r < 12 && (best < 0 || r < 3); r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const arr = buckets.get(bx + i + "," + (bz + j));
        if (!arr) continue;
        for (const k of arr) {
          const p = R[k];
          const d = (p.x - x) ** 2 + (p.z - z) ** 2;
          if (d < bd) { bd = d; best = k; }
        }
      }
    }
    if (best < 0) {
      for (let k = 0; k < R.length; k += 4) {
        const p = R[k];
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) { bd = d; best = k; }
      }
    }
    return finishQuery(R, best, x, z);
  };
}

function finishQuery(R, k, x, z) {
  // refine on neighbouring segments
  let bestS = R[k].s, bestD = 1e18, bestI = k, along = 0, lat = 0;
  for (const [a, b] of [[k - 1, k], [k, k + 1]]) {
    if (a < 0 || b >= R.length) continue;
    const A = R[a], B = R[b];
    const t = segT2(x, z, A.x, A.z, B.x, B.z);
    const px = lerp(A.x, B.x, t), pz = lerp(A.z, B.z, t);
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bestD) {
      bestD = d; bestS = lerp(A.s, B.s, t); bestI = t < 0.5 ? a : b;
      lat = (x - px) * A.rx + (z - pz) * A.rz;
      along = t;
    }
  }
  const p = R[bestI];
  return { s: bestS, d: lat, dist: Math.sqrt(bestD), i: bestI, sec: p.sec, y: p.y, prof: p.prof, w: p.w };
}

// ------------------------------------------------------------------ sections / camps
function buildSectionsAndCamps(M) {
  const camps = [];
  for (const wp of M.waypoints) {
    if (wp.camp == null) continue;
    let bi = 0, bd = 1e9;
    M.route.forEach((p, i) => {
      const d = len2(p.x - wp.x, p.z - wp.z);
      if (d < bd) { bd = d; bi = i; }
    });
    const def = CAMP_DEFS[wp.camp];
    camps.push({ idx: wp.camp, name: def.name, short: def.short, alt: def.alt, x: wp.x, y: wp.y, z: wp.z, s: M.route[bi].s, ri: bi });
  }
  M.camps = camps;
  M.sections = SECTION_DEFS.map((d, i) => ({
    idx: i, id: d.id, name: d.name, blurb: d.blurb,
    from: i, to: i + 1, fromCamp: camps[i], toCamp: camps[i + 1],
    s0: camps[i].s, s1: camps[i + 1].s, alt0: camps[i].alt, alt1: camps[i + 1].alt,
  }));
  for (const p of M.route) {
    let sec = 0;
    for (const S of M.sections) if (p.s >= S.s0 - 1e-6) sec = S.idx;
    p.sec = Math.min(sec, M.sections.length - 1);
  }
  M.sectionAt = (s) => {
    let sec = 0;
    for (const S of M.sections) if (s >= S.s0) sec = S.idx;
    return Math.min(sec, M.sections.length - 1);
  };
}

// ------------------------------------------------------------------ features (route-relative)
function buildFeatures(M) {
  const rng = makeRng(0xb21e);
  const F = [];
  const sec = (id) => M.sections.find((s) => s.id === id);
  const at = (s) => M.routeAt(s);
  let uid = 1;

  // ---- crevasses + ladders (icefall)
  const ice = sec("icefall");
  const crevasses = [];
  const ladders = [];
  // ladder crossings at fixed fractions of the icefall, on gentle ground
  const ladderS = [ice.s0 + (ice.s1 - ice.s0) * 0.37, ice.s0 + (ice.s1 - ice.s0) * 0.665];
  for (const s of ladderS) {
    const p = at(s);
    const width = 3.6 + rng.next() * 1.2;
    const c = { kind: "crevasse", id: "cv" + uid++, x: p.x, z: p.z, ax: p.rx, az: p.rz, len: 64, width, depth: 26, hidden: false, ladder: null, onRoute: true, s };
    crevasses.push(c);
    const half = width / 2 + 0.9;
    const a = at(s - half), b = at(s + half);
    const L = { kind: "ladder", id: "ld" + uid++, a: [a.x, a.y, a.z], b: [b.x, b.y, b.z], len: len3(b.x - a.x, b.y - a.y, b.z - a.z), crevasse: c.id, s0: s - half, s1: s + half, real: true };
    c.ladder = L.id;
    ladders.push(L);
  }
  // hidden snow-bridge crevasses across the route
  const hiddenS = [0.12, 0.22, 0.30, 0.47, 0.56, 0.78, 0.88].map((f) => ice.s0 + (ice.s1 - ice.s0) * f);
  for (const s of hiddenS) {
    const p = at(s);
    const ang = (rng.next() - 0.5) * 0.5;
    const ax = p.rx * Math.cos(ang) - p.rz * Math.sin(ang), az = p.rx * Math.sin(ang) + p.rz * Math.cos(ang);
    crevasses.push({ kind: "crevasse", id: "cv" + uid++, x: p.x, z: p.z, ax, az, len: 22 + rng.next() * 10, width: 1.3 + rng.next() * 0.4, depth: 18, hidden: true, ladder: null, onRoute: true, s });
  }
  // visible off-route crevasses (scenery + fake-ladder candidates)
  for (let k = 0; k < 26; k++) {
    const s = ice.s0 + 40 + rng.next() * (ice.s1 - ice.s0 - 60);
    const p = at(s);
    const side = rng.sign();
    const off = 18 + rng.next() * 55;
    const ang = (rng.next() - 0.5) * 0.7;
    const ax = p.rx * Math.cos(ang) - p.rz * Math.sin(ang), az = p.rx * Math.sin(ang) + p.rz * Math.cos(ang);
    const cx = p.x + p.rx * off * side, cz = p.z + p.rz * off * side;
    const len = 14 + rng.next() * 26;
    // keep clear of the route core
    const near = M.routeQuery(cx, cz);
    if (Math.abs(near.d) - len / 2 < 12) continue;
    crevasses.push({ kind: "crevasse", id: "cv" + uid++, x: cx, z: cz, ax, az, len, width: 2 + rng.next() * 2.4, depth: 22, hidden: false, ladder: null, onRoute: false, s });
  }
  M.crevasses = crevasses;
  M.ladders = ladders;

  // ---- fixed ropes + anchors
  const fixedRopes = [];
  const anchors = [];
  const addFixed = (s0, s1, side = 1) => {
    const pts = [];
    for (let s = s0; s <= s1 + 0.01; s += 2) {
      const p = at(Math.min(s, s1));
      pts.push([p.x + p.rx * 1.1 * side, p.y + 0.35, p.z + p.rz * 1.1 * side, Math.min(s, s1)]);
    }
    const id = "fr" + uid++;
    const anc = [];
    let acc = 0, last = -1e9;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) acc += len3(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      if (i === 0 || i === pts.length - 1 || acc - last >= 18) {
        last = acc;
        const a = { kind: "anchor", id: "an" + uid++, rope: id, x: pts[i][0], y: pts[i][1], z: pts[i][2], s: pts[i][3], k: anc.length };
        anc.push(a);
        anchors.push(a);
      }
    }
    const fr = { kind: "fixed-rope", id, points: pts.map((p) => [p[0], p[1], p[2]]), s0, s1, anchors: anc, side, real: true };
    fixedRopes.push(fr);
    return fr;
  };
  const cou = sec("couloir");
  const wpS = (wi) => M.route.find((p) => p.wp === wi)?.s ?? 0;
  const wpIndex = (x, z) => M.waypoints.findIndex((w) => w.x === x && w.z === z);
  addFixed(wpS(wpIndex(-52, 690)) - 2, wpS(wpIndex(-62, 566)), 1);
  const ser = sec("serac");
  const wallS0 = wpS(wpIndex(82, 242)), wallS1 = wpS(wpIndex(84, 220));
  addFixed(wallS0 - 6, wallS1 + 8, -1);
  const rid = sec("ridge");
  const stepS0 = wpS(wpIndex(74, 92)), stepS1 = wpS(wpIndex(70, 87.5));
  addFixed(stepS0 - 5, stepS1 + 6, -1);
  M.fixedRopes = fixedRopes;
  M.anchors = anchors;

  // ---- O2 caches (real), one per section above the icefall
  const caches = [];
  for (const [id, f, side] of [["couloir", 0.45, -1], ["shoulder", 0.55, 1], ["serac", 0.3, -1], ["ridge", 0.42, -1]]) {
    const S = sec(id);
    const s = S.s0 + (S.s1 - S.s0) * f;
    const p = at(s);
    const off = id === "ridge" ? 2.2 : 3.2;
    caches.push({ kind: "o2-cache", id: "oc" + uid++, x: p.x + p.rx * off * side, z: p.z + p.rz * off * side, y: 0, s, bottles: 1, real: true });
  }
  M.caches = caches;

  // ---- hazard zones
  M.zones = {
    slough: { s0: wpS(wpIndex(-52, 690)) - 4, s1: wpS(wpIndex(-62, 566)) },
    icefall: { s0: ser.s0 + 6, s1: wallS0 - 3 },
    gust: [
      { s0: sec("shoulder").s0 + 10, s1: sec("shoulder").s1 - 6, k: 1 },
      { s0: rid.s0 + 4, s1: rid.s1 - 4, k: 1.15 },
    ],
    cornice: { s0: rid.s0 + 22, s1: rid.s1 - 14, side: 1, crest: 2.2, lip: 6.0 },
    wall: [
      { s0: wpS(wpIndex(-56, 636)), s1: wpS(wpIndex(-57, 629)) },
      { s0: wallS0, s1: wallS1 },
    ],
  };

  // ---- seracs (props; also rendered as icy blocks)
  const seracs = [];
  for (let k = 0; k < 34; k++) {
    const s = ice.s0 + 30 + rng.next() * (ice.s1 - ice.s0 - 40);
    const p = at(s);
    const side = rng.sign();
    const off = 15 + rng.next() * 60;
    const cx = p.x + p.rx * off * side, cz = p.z + p.rz * off * side;
    if (Math.abs(M.routeQuery(cx, cz).d) < 13) continue;
    seracs.push({ kind: "serac", x: cx, z: cz, y: 0, size: 5 + rng.next() * 9, yaw: rng.next() * 6.28, sec: 0 });
  }
  // the Serac Gate: a band of big overhanging blocks upslope (north) of the traverse
  for (let k = 0; k < 9; k++) {
    const s = M.zones.icefall.s0 + (k / 8) * (M.zones.icefall.s1 - M.zones.icefall.s0 + 6);
    const p = at(s);
    const off = -(13 + (k % 3) * 4); // left side of travel = upslope
    seracs.push({ kind: "serac", x: p.x + p.rx * off, z: p.z + p.rz * off, y: 0, size: 12 + (k % 4) * 3, yaw: k * 1.3, sec: 3, overhang: true });
  }
  {
    const p = at(wallS1 + 1);
    seracs.push({ kind: "serac", x: p.x - p.tx * 2, z: p.z - p.tz * 2, y: 0, size: 10, yaw: 0.4, sec: 3, overhang: true, lip: true });
  }
  M.seracs = seracs;
}

// ------------------------------------------------------------------ heightfield
function baseHeight(x, z) {
  let h = -320;
  for (const R of RIDGES) {
    for (let i = 0; i < R.length - 1; i++) {
      const a = R[i], b = R[i + 1];
      const t = segT2(x, z, a[0], a[1], b[0], b[1]);
      const px = lerp(a[0], b[0], t), pz = lerp(a[1], b[1], t);
      const hr = lerp(a[2], b[2], t);
      const d = Math.hypot(x - px, z - pz);
      const k = lerp(0.42, 1.38, smoothstep(40, 520, hr));
      // concave faces: steep near the ridge, easing off lower down
      const drop = d < 120 ? d * k : 120 * k + (d - 120) * k * 0.62;
      const v = hr - drop;
      if (v > h) h = v;
    }
  }
  for (const A of APRONS) {
    const P = A.pts;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1];
      const t = segT2(x, z, a[0], a[1], b[0], b[1]);
      const px = lerp(a[0], b[0], t), pz = lerp(a[1], b[1], t);
      const d = Math.hypot(x - px, z - pz);
      const v = lerp(a[2], b[2], t) - d * A.k - Math.max(0, d - 160) * A.k * 1.5;
      if (v > h) h = v;
    }
  }
  // far edges fall away under the cloud sea
  const ex = Math.max(0, Math.abs(x) - 1050), ez = Math.max(0, z - 1500, -z - 900);
  h -= (ex + ez) * 0.6;
  return h;
}

function ridgeProfile(d, Z) {
  // d: signed lateral (+ = leeward/cornice side). Walkable strip, crest at Z.crest, cornice lip to Z.lip, then sheer.
  if (d < -3) {
    const e = -3 - d;
    return -(Math.min(e, 10) * 1.43 + Math.max(0, e - 10) * 1.0);
  }
  if (d <= Z.crest) return 0.35 * smoothstep(-3, Z.crest, d);
  if (d <= Z.lip) return 0.35 + 0.25 * Math.sin(((d - Z.crest) / (Z.lip - Z.crest)) * Math.PI);
  const e = d - Z.lip;
  return 0.35 - Math.min(e, 14) * 4.0 - Math.max(0, e - 14) * 1.2;
}

function buildHeightfield(M) {
  const { x0, z0, cell, nx, nz } = GRID;
  const N = nx * nz;
  const H = new Float32Array(N);
  const RS = new Float32Array(N).fill(-1); // nearest route sample index
  const RD = new Float32Array(N).fill(1e9); // dist^2 to nearest route sample
  const R = M.route;
  const INF = 130;
  // nearest route sample per vertex within INF
  for (let k = 0; k < R.length; k++) {
    const p = R[k];
    const i0 = Math.max(0, Math.floor((p.x - INF - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((p.x + INF - x0) / cell));
    const j0 = Math.max(0, Math.floor((p.z - INF - z0) / cell)), j1 = Math.min(nz - 1, Math.ceil((p.z + INF - z0) / cell));
    for (let j = j0; j <= j1; j++) {
      const z = z0 + j * cell, dz = z - p.z, dz2 = dz * dz;
      if (dz2 > INF * INF) continue;
      const row = j * nx;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * cell, dx = x - p.x;
        const d2 = dx * dx + dz2;
        if (d2 < RD[row + i]) { RD[row + i] = d2; RS[row + i] = k; }
      }
    }
  }
  const Zc = M.zones.cornice;
  const secOf = (k) => R[k].sec;
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * cell;
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell;
      const id = j * nx + i;
      let hb = baseHeight(x, z);
      // natural detail
      const n1 = fbm2(x / 160, z / 160, 4, 11) * 14;
      const n2 = (ridged2(x / 55, z / 55, 3, 5) - 0.5) * 9;
      let detail = n1 + n2;
      let h = hb + detail;
      const k = RS[id];
      if (k >= 0) {
        const p = R[k];
        const dx = x - p.x, dz = z - p.z;
        const dl = dx * p.rx + dz * p.rz; // signed lateral
        const dist = Math.sqrt(RD[id]);
        const ad = Math.abs(dl);
        const hb2 = h;
        let hc = p.y, target;
        const w = p.w;
        if (p.prof === "ridge") {
          const inCor = p.s >= Zc.s0 - 10 && p.s <= Zc.s1 + 8;
          const prof = inCor ? ridgeProfile(dl, Zc) : ridgeProfile(dl, { crest: 2.2, lip: 3.0 });
          hc = p.y + prof;
          const t = smoothstep(16, 75, dist);
          target = lerp(hc, Math.min(hb2, hc + 4), t);
        } else if (p.prof === "couloir") {
          const wall = Math.max(hb2, p.y + 24 + n2 * 0.5);
          if (ad <= w) target = hc;
          else if (ad <= w + 40) target = lerp(hc, wall, smoothstep(w, w + 8, ad));
          else target = lerp(wall, hb2, smoothstep(w + 40, w + 90, ad));
        } else {
          const bw = clamp(Math.abs(hb2 - hc) * 1.05 + 10, 14, 115);
          target = lerp(hc, hb2, smoothstep(w, w + bw, dist));
          // the icefall jumble: blocky steps beside the route
          if (secOf(k) === 0 && p.prof !== "camp" && dist > w + 4) {
            const q = Math.floor((valueNoise2(x / 15, z / 15, 77) + 1) * 2.2) * 2.6;
            target += q * smoothstep(w + 4, w + 22, dist) * (1 - smoothstep(70, 120, dist));
          }
        }
        h = target;
      }
      H[id] = h;
    }
  }
  M.H = H;
  M._RS = RS;
  M._RD = RD;

  // --- queries
  const hAt = (i, j) => H[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  M.hAt = hAt;
  M.height = (x, z) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    let i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0) i = 0; else if (i > nx - 2) i = nx - 2;
    if (j < 0) j = 0; else if (j > nz - 2) j = nz - 2;
    const u = clamp(fx - i), v = clamp(fz - j);
    const r = j * nx + i;
    const h00 = H[r], h10 = H[r + 1], h01 = H[r + nx], h11 = H[r + nx + 1];
    // split along (0,0)-(1,1) diagonal, matching terrain.js triangulation
    if (u >= v) return h00 + u * (h10 - h00) + v * (h11 - h10);
    return h00 + v * (h01 - h00) + u * (h11 - h01);
  };
  /** Smooth normal (central differences over 2 cells) -> [nx, ny, nz]. */
  M.normal = (x, z, e = 2.5) => {
    const hx = M.height(x + e, z) - M.height(x - e, z);
    const hz = M.height(x, z + e) - M.height(x, z - e);
    const L = Math.hypot(hx, 2 * e, hz);
    return [-hx / L, (2 * e) / L, -hz / L];
  };
  /** Slope in degrees at (x,z), optionally along direction (dx,dz) (signed: + uphill). */
  M.slopeDeg = (x, z) => Math.acos(clamp(M.normal(x, z)[1], -1, 1)) * 57.2958;
  M.gradeAlong = (x, z, dx, dz, e = 1.2) => (M.height(x + dx * e, z + dz * e) - M.height(x - dx * e, z - dz * e)) / (2 * e);

  // --- vertex surfaces
  const S = new Uint8Array(N);
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * cell;
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell;
      const id = j * nx + i;
      const hx = hAt(i + 1, j) - hAt(i - 1, j), hz = hAt(i, j + 1) - hAt(i, j - 1);
      const slope = Math.atan(Math.hypot(hx, hz) / (2 * cell)) * 57.2958;
      const nz2 = valueNoise2(x / 30, z / 30, 9);
      let s = SURF.snow;
      if (slope > 54) s = nz2 > -0.2 ? SURF.rock : SURF.ice;
      else if (slope > 40) s = nz2 > 0.35 ? SURF.rock : nz2 > -0.25 ? SURF.ice : SURF.snow;
      else if (slope > 31 && nz2 > 0.55) s = SURF.rock;
      if (H[id] < -90 && slope > 20) s = SURF.rock;
      const k = RS[id];
      if (k >= 0) {
        const p = R[k];
        const dist = Math.sqrt(RD[id]);
        if (dist < p.w + 3) {
          if (p.surf === "ice" && slope > 30) s = SURF.ice;
          else if (p.surf === "rock" && slope > 35) s = SURF.rock;
          else if (p.sec === 1 && slope > 36) s = SURF.ice;
          else if (p.sec === 3 && slope > 36) s = SURF.ice;
          else if (slope < 50) s = SURF.snow;
        }
        if (p.prof === "ridge" && p.s >= M.zones.cornice.s0 && p.s <= M.zones.cornice.s1) {
          const dl = (x - p.x) * p.rx + (z - p.z) * p.rz;
          if (dl > M.zones.cornice.crest - 0.5 && dl < M.zones.cornice.lip + 1.5) s = SURF.cornice;
        }
      }
      S[id] = s;
    }
  }
  M.S = S;

  /** Static surface at (x,z): 'snow'|'ice'|'rock'|'crevasse'|'cornice'. Hidden crevasses read as snow. */
  M.surfaceId = (x, z) => {
    const cv = M.crevasseAt(x, z, false);
    if (cv) return SURF.crevasse;
    if (M.isCornice(x, z)) return SURF.cornice;
    const i = clamp(Math.round((x - x0) / cell), 0, nx - 1), j = clamp(Math.round((z - z0) / cell), 0, nz - 1);
    const s = S[j * nx + i];
    return s === SURF.cornice ? SURF.snow : s;
  };
  M.surface = (x, z) => SURF_NAMES[M.surfaceId(x, z)];
}

function finishFeatures(M) {
  // snap feature heights to the finished terrain
  for (const c of M.caches) c.y = M.height(c.x, c.z);
  for (const s of M.seracs) s.y = M.height(s.x, s.z);
  for (const c of M.crevasses) c.y = M.height(c.x, c.z);
  for (const c of M.camps) c.y = M.height(c.x, c.z);
  for (const L of M.ladders) {
    L.a[1] = M.height(L.a[0], L.a[2]) + 0.15;
    L.b[1] = M.height(L.b[0], L.b[2]) + 0.15;
  }
  for (const fr of M.fixedRopes) {
    for (const p of fr.points) p[1] = M.height(p[0], p[2]) + 0.45;
    for (const a of fr.anchors) a.y = M.height(a.x, a.z) + 0.5;
  }

  /** Crevasse (static def) containing (x,z), or null. includeHidden: also hidden ones. */
  M.crevasseAt = (x, z, includeHidden = true, pad = 0) => {
    for (const c of M.crevasses) {
      if (c.hidden && !includeHidden) continue;
      const dx = x - c.x, dz = z - c.z;
      if (Math.abs(dx) > c.len && Math.abs(dz) > c.len) continue;
      const a = dx * c.ax + dz * c.az; // along long axis
      const b = -dx * c.az + dz * c.ax; // across
      if (Math.abs(a) <= c.len / 2 + pad && Math.abs(b) <= c.width / 2 + pad) return c;
    }
    return null;
  };
  M.isCornice = (x, z) => {
    const Z = M.zones.cornice;
    const q = M.routeQuery(x, z);
    if (q.s < Z.s0 || q.s > Z.s1) return false;
    return q.d > Z.crest + 0.3 && q.d < Z.lip + 1.0;
  };

  // cornice lip polyline (for rendering the overhang)
  const Z = M.zones.cornice;
  const lip = [];
  for (let s = Z.s0; s <= Z.s1; s += 4) {
    const p = M.routeAt(s);
    const ox = p.x + p.rx * (Z.lip + 0.6), oz = p.z + p.rz * (Z.lip + 0.6);
    const cx = p.x + p.rx * Z.crest, cz = p.z + p.rz * Z.crest;
    lip.push({ crest: [cx, M.height(cx, cz), cz], lip: [ox, p.y + 0.5, oz], s });
  }
  M.cornices = [{ kind: "cornice", id: "cn1", points: lip, side: 1 }];

  // camp layouts (tents etc.) — offsets to the side of the route
  M.campProps = M.camps.map((c, i) => {
    const p = M.routeAt(c.s);
    const props = [];
    if (i === 5) {
      props.push({ kind: "summit-cairn", x: c.x, z: c.z - 0.5 });
      props.push({ kind: "flagpole", x: c.x + 1.2, z: c.z + 0.4 });
      return props;
    }
    const nT = i === 0 ? 6 : i === 4 ? 2 : 3;
    for (let k = 0; k < nT; k++) {
      const side = k % 2 ? 1 : -1;
      const off = 6 + Math.floor(k / 2) * 4.5;
      const along = (k - nT / 2) * 3.4;
      props.push({ kind: "tent", x: c.x + p.rx * off * side + p.tx * along, z: c.z + p.rz * off * side + p.tz * along, yaw: Math.atan2(p.tx, p.tz) + side * 0.4 + k });
    }
    props.push({ kind: "o2-cache", x: c.x - p.rx * 4 - p.tx * 2, z: c.z - p.rz * 4 - p.tz * 2 });
    props.push({ kind: "camp-lamp", x: c.x + p.rx * 3.2, z: c.z + p.rz * 3.2 });
    if (i === 0) {
      props.push({ kind: "pennants", x: c.x - p.rx * 10, z: c.z - p.rz * 10, x2: c.x + p.rx * 12, z2: c.z + p.rz * 12 });
      props.push({ kind: "crate", x: c.x - p.rx * 7 + p.tx * 5, z: c.z - p.rz * 7 + p.tz * 5 });
      props.push({ kind: "stove", x: c.x + p.rx * 2.5 + p.tx * 4, z: c.z + p.rz * 2.5 + p.tz * 4 });
    } else {
      props.push({ kind: "stove", x: c.x + p.rx * 2.5 + p.tx * 2, z: c.z + p.rz * 2.5 + p.tz * 2 });
    }
    return props;
  });
  for (const list of M.campProps) for (const pr of list) pr.y = M.height(pr.x, pr.z);

  // flat feature list (contract: M.features[])
  M.features = [
    ...M.ladders, ...M.fixedRopes, ...M.anchors, ...M.caches, ...M.seracs,
    ...M.crevasses.filter((c) => !c.hidden), ...M.cornices,
    ...M.camps.map((c) => ({ kind: "camp", ...c })),
  ];
}
