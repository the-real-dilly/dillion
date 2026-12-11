// DILLY MOTORSPORT - track data + builder + fast track queries (pure data/math, no DOM, no three.js).
//
// A track is designed as a "turtle" path of straights and constant-radius arcs (with elevation, banking,
// width and per-side run-off/wall specs per segment). buildTrack() solves the two `len: "auto"` straights so
// the loop closes exactly, smooths curvature (so corners get transition spirals), resamples everything into a
// dense ~2 m spline and precomputes per-sample arrays. trackQuery() maps a world (x, z) to track coordinates
// (progress s, lateral offset lat - positive = to the RIGHT of the driving direction), ground height and
// normal (on banking), surface and wall clearance using a hinted local search (1-3 iterations per call).
//
// Coordinate frame (same as three.js): Y up, heading/yaw 0 = +Z, forward = (sin yaw, cos yaw),
// right = (-cos yaw, sin yaw). Positive curvature = left turn (yaw increasing).

import { clamp, lerp, DEG, smoothstep } from "./util.js?v=20261211164850";

export const SURF = ["asphalt", "kerb", "grass", "gravel", "apron"];
export const S_ASPHALT = 0, S_KERB = 1, S_GRASS = 2, S_GRAVEL = 3, S_APRON = 4;
export const WALL = ["none", "concrete", "safer", "tyres", "armco", "fence"];
const SURF_ID = { asphalt: 0, kerb: 1, grass: 2, gravel: 3, apron: 4 };
const WALL_ID = { none: 0, concrete: 1, safer: 2, tyres: 3, armco: 4, fence: 5 };

// ---------------------------------------------------------------------------------------------
// Track designs. All layouts are original. Lengths in metres, angles in degrees.
// Side spec: { k: kerb width (auto kerbs on tight arcs if omitted), a: [width, type, slopeDeg], b: [...], wall }
// ---------------------------------------------------------------------------------------------
const OVAL_IN = (apronW, grassW, apronSlope = 6) => ({ k: 0, a: [apronW, "apron", apronSlope], b: [grassW, "grass", 0], wall: "concrete" });
const OVAL_OUT = { k: 0, a: [1.2, "asphalt", 0], b: [0, "grass", 0], wall: "safer" };

export const TRACK_DEFS = [
  {
    id: "brinewater",
    name: "Brinewater Superspeedway",
    short: "Brinewater",
    blurb: "2.5-mile tri-oval, 30° banking. Flat out, three-wide, all about the draft.",
    kind: "oval", night: false, dir: 1,
    width: 20, ds: 2.0, smoothK: 70, bankSmooth: 150, ySmooth: 60,
    defaults: { L: OVAL_IN(13, 30, 7), R: OVAL_OUT },
    segs: [
      { arc: 10, r: 900, bank: 11 },
      { len: 420, bank: 4 },
      { arc: 170, r: 305, bank: 30 },
      { len: "auto", bank: 4 },
      { arc: 170, r: 305, bank: 30 },
      { len: "auto", bank: 4 },
      { arc: 10, r: 900, bank: 11 }
    ],
    pit: { side: -1, sIn: -540, sWallA: -360, sWallB: 330, sOut: 500, wallLat: 16.5, laneW: 13, limit: 24.6, boxA: -300, boxB: 280 },
    start: { formula: "standing", stock: "rolling" },
    rollStart: 640, restartZone: 260, paceSpeed: 52,
    restrictor: 0.66, gear: { formula: 1.0, stock: 1.0 },
    laps: { formula: 8, stock: 10 },
    env: { sky: "day", ground: "infield", stands: "superspeedway", seed: 11 }
  },
  {
    id: "gherkin",
    name: "Gherkin Bowl",
    short: "Gherkin Bowl",
    blurb: "Half-mile bullring with 24° banking. Elbows out, bump and run.",
    kind: "oval", night: false, dir: 1,
    width: 16, ds: 1.5, smoothK: 34, bankSmooth: 55, ySmooth: 30,
    defaults: { L: OVAL_IN(7, 12, 6), R: { ...OVAL_OUT, a: [0.8, "asphalt", 0] } },
    segs: [
      { len: 103, bank: 6 },
      { arc: 180, r: 64, bank: 24 },
      { len: 206, bank: 6 },
      { arc: 180, r: 64, bank: 24 },
      { len: 103, bank: 6 }
    ],
    pit: { side: -1, sIn: -250, sWallA: -110, sWallB: 95, sOut: 215, wallLat: 15.2, laneW: 11, limit: 15.6, boxA: -90, boxB: 80 },
    start: { formula: "standing", stock: "rolling" },
    rollStart: 330, restartZone: 90, paceSpeed: 27,
    restrictor: 1.0, gear: { formula: 0.62, stock: 0.6 },
    laps: { formula: 25, stock: 40 },
    env: { sky: "dusk", ground: "bowl", stands: "bowl", seed: 23 }
  },
  {
    id: "harbor",
    name: "Harbor Lights Street Circuit",
    short: "Harbor Lights",
    blurb: "Night race through the docks. Concrete walls, tight hairpin, no room for error.",
    kind: "street", night: true, dir: -1,
    width: 12.5, ds: 2.0, smoothK: 12, bankSmooth: 30, ySmooth: 50,
    defaults: {
      L: { a: [1.4, "asphalt", 1], b: [0, "asphalt", 0], wall: "concrete" },
      R: { a: [1.4, "asphalt", 1], b: [0, "asphalt", 0], wall: "concrete" }
    },
    segs: [
      { len: 300 },
      { arc: -90, r: 19, runout: 9 },
      { len: 150 },
      { arc: 90, r: 24 },
      { len: 120 },
      { arc: -90, r: 28 },
      { len: 260, y: 2 },
      { arc: -22, r: 230, y: 3 },
      { len: 150, y: 3 },
      { arc: 38, r: 30, y: 3, w: 12 },
      { arc: -76, r: 26, y: 3, w: 12 },
      { arc: 38, r: 30, y: 3 },
      { len: 190, y: 2 },
      { arc: -180, r: 15, runout: 12, y: 1, w: 13 },
      { len: 240, y: 4 },
      { arc: 112, r: 32, y: 6 },
      { len: 420, y: 7 },
      { arc: -90, r: 24, y: 3 },
      { len: "auto", y: 1 },
      { arc: -90, r: 30, y: 0 },
      { len: "auto", y: 0 }
    ],
    pit: { side: 1, sIn: -240, sWallA: -190, sWallB: 170, sOut: 215, wallLat: 9.0, laneW: 11, limit: 16.7, boxA: -150, boxB: 140 },
    start: { formula: "standing", stock: "standing" },
    rollStart: 400, restartZone: 150, paceSpeed: 30,
    restrictor: 1.0, gear: { formula: 0.82, stock: 0.72 },
    laps: { formula: 6, stock: 6 },
    env: { sky: "night", ground: "city", stands: "street", seed: 37 }
  },
  {
    id: "dillvalley",
    name: "Dill Valley GP",
    short: "Dill Valley",
    blurb: "Flowing hillside road course: blind crests, fast esses, gravel traps.",
    kind: "road", night: false, dir: -1,
    width: 14, ds: 2.0, smoothK: 22, bankSmooth: 40, ySmooth: 90,
    defaults: {
      L: { a: [3, "asphalt", 2], b: [14, "grass", 2], wall: "armco" },
      R: { a: [3, "asphalt", 2], b: [14, "grass", 2], wall: "armco" }
    },
    segs: [
      { len: 520, y: 0 },
      { arc: -90, r: 42, y: -6, out: { a: [4, "asphalt", 1], b: [26, "gravel", 0], wall: "tyres" } },
      { len: 130, y: -10 },
      { arc: 58, r: 95, y: -12, bank: 3 },
      { arc: -78, r: 125, y: -14, bank: 3, out: { a: [3, "asphalt", 1], b: [22, "gravel", 0], wall: "tyres" } },
      { len: 540, y: -4 },
      { arc: -160, r: 17, y: 2, runout: 16, out: { a: [3, "asphalt", 1], b: [28, "gravel", 0], wall: "tyres" } },
      { len: 230, y: 8 },
      { arc: 55, r: 105, y: 14, bank: 2 },
      { arc: -60, r: 96, y: 19, bank: 3 },
      { arc: 50, r: 118, y: 23, bank: 2 },
      { len: 260, y: 27 },
      { arc: 45, r: 70, y: 25, out: { a: [3, "asphalt", 1], b: [20, "gravel", 0], wall: "tyres" } },
      { len: 380, y: 10 },
      { arc: -90, r: 52, y: 5, out: { a: [3, "asphalt", 1], b: [24, "gravel", 0], wall: "tyres" } },
      { len: "auto", y: 2 },
      { arc: -90, r: 64, y: 0, bank: 4, out: { a: [3, "asphalt", 1], b: [20, "gravel", 0], wall: "tyres" } },
      { len: "auto", y: 0 }
    ],
    pit: { side: -1, sIn: -260, sWallA: -210, sWallB: 200, sOut: 250, wallLat: 11.5, laneW: 12, limit: 22.2, boxA: -170, boxB: 170 },
    start: { formula: "standing", stock: "standing" },
    rollStart: 500, restartZone: 200, paceSpeed: 34,
    restrictor: 1.0, gear: { formula: 0.95, stock: 0.82 },
    laps: { formula: 5, stock: 5 },
    env: { sky: "day", ground: "hills", stands: "road", seed: 53 }
  }
];

export const TRACK_IDS = TRACK_DEFS.map((d) => d.id);
export function trackDef(id) { return TRACK_DEFS.find((d) => d.id === id) || TRACK_DEFS[0]; }

// ---------------------------------------------------------------------------------------------
// builder
// ---------------------------------------------------------------------------------------------
function normSide(spec, fallback) {
  const s = Object.assign({}, fallback || {}, spec || {});
  const a = s.a || [0, "asphalt", 0], b = s.b || [0, "grass", 0];
  return {
    k: s.k, // undefined => auto kerbs
    aW: a[0], aT: SURF_ID[a[1]] ?? 0, aS: (a[2] || 0) * DEG,
    bW: b[0], bT: SURF_ID[b[1]] ?? 2, bS: (b[2] || 0) * DEG,
    wall: WALL_ID[s.wall] ?? 1
  };
}

// circular box filter (applied `passes` times => smooth bell)
function smoothArr(a, win, passes = 2) {
  const n = a.length, h = Math.max(1, Math.round(win / 2));
  if (win <= 0) return a;
  let src = Float64Array.from(a);
  for (let p = 0; p < passes; p++) {
    const dst = new Float64Array(n);
    let acc = 0;
    for (let k = -h; k <= h; k++) acc += src[((k % n) + n) % n];
    for (let i = 0; i < n; i++) {
      dst[i] = acc / (2 * h + 1);
      acc += src[(i + h + 1) % n] - src[((i - h) % n + n) % n];
    }
    src = dst;
  }
  return src;
}

// geometry of the raw turtle path (exact arcs) - used to solve the auto straights
function turtleRaw(segs, autoLens) {
  let x = 0, z = 0, yaw = 0, ai = 0;
  const dirs = [];
  for (const g of segs) {
    if (g.arc != null) {
      const a = g.arc * DEG, r = g.r;
      // integrate exactly: arc of radius r, signed angle a (left positive)
      const cx = x + Math.cos(yaw) * r * Math.sign(a), cz = z - Math.sin(yaw) * r * Math.sign(a);
      // rotate (x,z) around centre by a (in yaw sense)
      const yaw2 = yaw + a;
      x = cx - Math.cos(yaw2) * r * Math.sign(a);
      z = cz + Math.sin(yaw2) * r * Math.sign(a);
      yaw = yaw2;
    } else {
      const L = g.len === "auto" ? autoLens[ai++] : g.len;
      if (g.len === "auto") dirs.push([Math.sin(yaw), Math.cos(yaw)]);
      x += Math.sin(yaw) * L; z += Math.cos(yaw) * L;
    }
  }
  return { x, z, yaw, dirs };
}

function solveAuto(segs) {
  const nAuto = segs.filter((g) => g.len === "auto").length;
  if (nAuto === 0) return [];
  if (nAuto !== 2) throw new Error("track needs exactly 0 or 2 auto straights");
  const base = turtleRaw(segs, [0, 0]);
  const [d1, d2] = base.dirs;
  // base + a*d1 + b*d2 = 0
  const det = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(det) < 1e-6) throw new Error("auto straights are parallel");
  const a = (-base.x * d2[1] + base.z * d2[0]) / det;
  const b = (-d1[0] * base.z + d1[1] * base.x) / det;
  return [a, b];
}

export function buildTrack(def) {
  // solve the auto straights on the exact arc geometry, then refine them so the *smoothed* path closes too
  let auto = solveAuto(def.segs);
  let T = buildTrackOnce(def, auto);
  const autoIdx = def.segs.map((g, k) => (g.len === "auto" ? k : -1)).filter((k) => k >= 0);
  for (let it = 0; it < 4 && auto.length === 2 && T.closureErr > 0.05; it++) {
    const [d1, d2] = T._autoDirs;
    const det = d1[0] * d2[1] - d1[1] * d2[0];
    const ex = T._closure[0], ez = T._closure[1];
    const a = (-ex * d2[1] + ez * d2[0]) / det, b = (-d1[0] * ez + d1[1] * ex) / det;
    auto = [auto[0] + a, auto[1] + b];
    T = buildTrackOnce(def, auto);
  }
  void autoIdx;
  return T;
}

function buildTrackOnce(def, auto) {
  const segs = def.segs;
  const totalYaw = segs.reduce((acc, g) => acc + (g.arc != null ? g.arc : 0), 0);
  if (Math.abs(Math.abs(totalYaw) - 360) > 1e-6) throw new Error(`${def.id}: turns sum to ${totalYaw}`);

  // segment table with lengths + keyframes
  let ai = 0, acc = 0;
  const tab = [];
  let yPrev = 0;
  const lastY = segs[segs.length - 1].y ?? 0;
  yPrev = lastY;
  let wPrev = def.width;
  for (const g of segs) {
    const len = g.arc != null ? Math.abs(g.arc * DEG) * g.r : (g.len === "auto" ? auto[ai++] : g.len);
    if (len < 5) throw new Error(`${def.id}: segment too short (${len.toFixed(1)} m)`);
    const kap = g.arc != null ? Math.sign(g.arc) / g.r : 0;
    const y1 = g.y ?? yPrev;
    const w1 = g.w ?? def.width;
    tab.push({ g, s0: acc, s1: acc + len, len, kap, y0: yPrev, y1, w0: wPrev, w1 });
    yPrev = y1; wPrev = w1;
    acc += len;
  }
  const Lraw = acc;
  const n = Math.round(Lraw / def.ds), ds = Lraw / n;

  // per-sample raw arrays
  const kap = new Float64Array(n), yv = new Float64Array(n), wv = new Float64Array(n), bankT = new Float64Array(n);
  const segIdx = new Int32Array(n);
  let si = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * ds;
    while (si < tab.length - 1 && s >= tab[si].s1) si++;
    const tb = tab[si], u = clamp((s - tb.s0) / tb.len, 0, 1);
    segIdx[i] = si;
    kap[i] = tb.kap;
    yv[i] = lerp(tb.y0, tb.y1, smoothstep(0, 1, u));
    wv[i] = lerp(tb.w0, tb.w1, smoothstep(0, 1, u));
    const g = tb.g;
    const bankMag = g.bank ?? 0;
    const sgn = tb.kap !== 0 ? Math.sign(tb.kap) : (def.kind === "oval" ? def.dir : 0);
    bankT[i] = g.bankSigned != null ? g.bankSigned : bankMag * sgn;
  }
  const kapS = smoothArr(kap, def.smoothK / ds, 2);
  // normalise total turning to exactly +-2pi
  let tot = 0;
  for (let i = 0; i < n; i++) tot += kapS[i] * ds;
  const want = Math.sign(totalYaw) * Math.PI * 2;
  for (let i = 0; i < n; i++) kapS[i] *= want / tot;

  // integrate centreline
  const X = new Float64Array(n), Z = new Float64Array(n), H = new Float64Array(n);
  let x = 0, z = 0, yaw = 0;
  for (let i = 0; i < n; i++) {
    X[i] = x; Z[i] = z; H[i] = yaw;
    const ym = yaw + kapS[i] * ds * 0.5;
    x += Math.sin(ym) * ds; z += Math.cos(ym) * ds;
    yaw += kapS[i] * ds;
  }
  // distribute closure error
  const ex = x, ez = z;
  const autoDirs = [];
  for (let k = 0; k < tab.length; k++) if (tab[k].g.len === "auto") {
    const im = Math.min(n - 1, Math.floor((tab[k].s0 + tab[k].len / 2) / ds));
    autoDirs.push([Math.sin(H[im]), Math.cos(H[im])]);
  }
  for (let i = 0; i < n; i++) { X[i] -= ex * (i / n); Z[i] -= ez * (i / n); }

  const Y = smoothArr(yv, def.ySmooth / ds, 2);
  const W = smoothArr(wv, 24 / ds, 2);
  const BANK = smoothArr(bankT, def.bankSmooth / ds, 2);

  const T = {
    id: def.id, name: def.name, short: def.short, blurb: def.blurb, kind: def.kind, night: !!def.night, def,
    n, ds, L: Lraw, closureErr: Math.hypot(ex, ez),
    x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
    tx: new Float32Array(n), tz: new Float32Array(n), rx: new Float32Array(n), rz: new Float32Array(n),
    heading: new Float32Array(n), kappa: new Float32Array(n), bank: new Float32Array(n), grade: new Float32Array(n),
    wl: new Float32Array(n), wr: new Float32Array(n),
    kL: new Float32Array(n), kR: new Float32Array(n),
    aWL: new Float32Array(n), aTL: new Uint8Array(n), aSL: new Float32Array(n),
    bWL: new Float32Array(n), bTL: new Uint8Array(n), bSL: new Float32Array(n), wallTL: new Uint8Array(n),
    aWR: new Float32Array(n), aTR: new Uint8Array(n), aSR: new Float32Array(n),
    bWR: new Float32Array(n), bTR: new Uint8Array(n), bSR: new Float32Array(n), wallTR: new Uint8Array(n),
    kerbSide: new Int8Array(n), // which side the auto kerb is on (for rendering stripes)
    bbox: null, pit: null, grid: null, sectors: null, boostZones: []
  };
  for (let i = 0; i < n; i++) {
    T.x[i] = X[i]; T.z[i] = Z[i]; T.y[i] = Y[i];
    T.bank[i] = BANK[i] * DEG;
    T.wl[i] = W[i] / 2; T.wr[i] = W[i] / 2;
  }
  // tangents from positions (central difference) + curvature from heading change
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n, b = (i + 1) % n;
    let dx = X[b] - X[a], dz = Z[b] - Z[a];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    T.tx[i] = dx; T.tz[i] = dz; T.rx[i] = -dz; T.rz[i] = dx;
    T.heading[i] = Math.atan2(dx, dz);
    T.grade[i] = (Y[b] - Y[a]) / (2 * ds);
  }
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n, b = (i + 1) % n;
    let dh = T.heading[b] - T.heading[a];
    while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    T.kappa[i] = dh / (2 * ds);
  }

  // sides
  const dL = normSide(def.defaults.L), dR = normSide(def.defaults.R);
  const sideL = [], sideR = [];
  for (const tb of tab) {
    const g = tb.g;
    // "out" overrides the outside of the turn, "in" the inside; L/R explicit
    let L = g.L ? normSide(g.L, def.defaults.L) : dL, R = g.R ? normSide(g.R, def.defaults.R) : dR;
    if (g.out && tb.kap !== 0) { if (tb.kap > 0) R = normSide(g.out, def.defaults.R); else L = normSide(g.out, def.defaults.L); }
    if (g.in && tb.kap !== 0) { if (tb.kap > 0) L = normSide(g.in, def.defaults.L); else R = normSide(g.in, def.defaults.R); }
    if (g.runout) { // extra paved run-off on the outside of a tight corner (street circuits)
      const o = tb.kap > 0 ? "R" : "L";
      const base = o === "R" ? R : L;
      const ext = Object.assign({}, base, { aW: base.aW + g.runout });
      if (o === "R") R = ext; else L = ext;
    }
    sideL.push(L); sideR.push(R);
  }
  // smooth run-off widths a little so walls don't jump
  const aWL = new Float64Array(n), bWL = new Float64Array(n), aWR = new Float64Array(n), bWR = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const L = sideL[segIdx[i]], R = sideR[segIdx[i]];
    aWL[i] = L.aW; bWL[i] = L.bW; aWR[i] = R.aW; bWR[i] = R.bW;
    T.aTL[i] = L.aT; T.aSL[i] = L.aS; T.bTL[i] = L.bT; T.bSL[i] = L.bS; T.wallTL[i] = L.wall;
    T.aTR[i] = R.aT; T.aSR[i] = R.aS; T.bTR[i] = R.bT; T.bSR[i] = R.bS; T.wallTR[i] = R.wall;
  }
  const sm = (a) => smoothArr(a, 30 / ds, 2);
  const aWL2 = sm(aWL), bWL2 = sm(bWL), aWR2 = sm(aWR), bWR2 = sm(bWR);
  for (let i = 0; i < n; i++) { T.aWL[i] = aWL2[i]; T.bWL[i] = bWL2[i]; T.aWR[i] = aWR2[i]; T.bWR[i] = bWR2[i]; }

  // auto kerbs: inside of tight arcs (apex) + outside at the exit / entry
  if (def.kind !== "oval") {
    const kw = def.kind === "street" ? 1.0 : 1.5;
    const kerbArr = { L: new Float64Array(n), R: new Float64Array(n) };
    const mark = (side, s0, s1, w) => {
      const i0 = Math.floor(s0 / ds), i1 = Math.ceil(s1 / ds);
      for (let k = i0; k <= i1; k++) { const i = ((k % n) + n) % n; kerbArr[side][i] = Math.max(kerbArr[side][i], w); }
    };
    for (const tb of tab) {
      const g = tb.g;
      if (g.arc == null || g.r > 300 || g.kerb === false) continue;
      const inside = tb.kap > 0 ? "L" : "R", outside = inside === "L" ? "R" : "L";
      const mid = (tb.s0 + tb.s1) / 2, half = tb.len / 2;
      mark(inside, mid - half * 0.75 - 6, mid + half * 0.75 + 6, kw);
      mark(outside, tb.s1 - Math.min(tb.len * 0.35, 40), tb.s1 + Math.min(30, 8 + tb.len * 0.3), kw);
      if (g.r < 120) mark(outside, tb.s0 - 18, tb.s0 + Math.min(10, tb.len * 0.1), kw * 0.9);
    }
    for (let i = 0; i < n; i++) {
      T.kL[i] = kerbArr.L[i]; T.kR[i] = kerbArr.R[i];
      T.kerbSide[i] = (T.kL[i] > 0 ? 1 : 0) | (T.kR[i] > 0 ? 2 : 0);
    }
  }

  // pit lane
  if (def.pit) {
    const p = def.pit, wrap = (s) => ((s % Lraw) + Lraw) % Lraw;
    const pit = {
      side: p.side, limit: p.limit, laneW: p.laneW, wallLat: p.wallLat,
      sIn: wrap(p.sIn), sWallA: wrap(p.sWallA), sWallB: wrap(p.sWallB), sOut: wrap(p.sOut),
      sLimA: wrap(p.sWallA - 10), sLimB: wrap(p.sWallB + 10),
      laneIn: p.wallLat + 1.0, laneOut: p.wallLat + 1.0 + p.laneW,
      boxes: [], len: 0
    };
    pit.fastLat = p.side * (pit.laneIn + p.laneW * 0.3);
    pit.boxLat = p.side * (pit.laneIn + p.laneW * 0.66);
    pit.len = wrap(p.sOut - p.sIn);
    const nb = Math.max(4, Math.floor((p.boxB - p.boxA) / 13));
    for (let k = 0; k < nb; k++) pit.boxes.push({ s: wrap(p.boxA + (p.boxB - p.boxA) * (k + 0.5) / nb), lat: pit.boxLat });
    T.pit = pit;
  }

  // grid slots (behind the line). formula: staggered 2-wide, stock: double file
  T.grid = [];
  for (let k = 0; k < 44; k++) {
    const row = Math.floor(k / 2), side = k % 2 === 0 ? -1 : 1;
    const wl = T.wl[0];
    T.grid.push({ s: wrapS(T, -(9 + k * 8.2)), lat: side * Math.min(wl * 0.42, 3.0), row });
  }
  T.rollGrid = [];
  for (let k = 0; k < 44; k++) {
    const row = Math.floor(k / 2), side = (def.dir || 1) > 0 ? (k % 2 === 0 ? -1 : 1) : (k % 2 === 0 ? 1 : -1);
    T.rollGrid.push({ back: 22 + row * 10.5, lat: side * Math.min(T.wl[0] * 0.38, 3.2), row });
  }
  T.sectors = [0, Lraw / 3, (2 * Lraw) / 3];

  // overtake-boost zones: long low-curvature stretches
  {
    const straight = new Uint8Array(n);
    for (let i = 0; i < n; i++) straight[i] = Math.abs(T.kappa[i]) < 1 / 420 ? 1 : 0;
    // find runs (circular)
    let start = -1;
    const runs = [];
    let first = 0; while (first < n && straight[first]) first++;
    for (let k = 1; k <= n; k++) {
      const i = (first + k) % n;
      if (straight[i] && start < 0) start = first + k;
      if ((!straight[i] || k === n) && start >= 0) { runs.push([start, first + k]); start = -1; }
    }
    runs.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
    for (const r of runs.slice(0, 2)) {
      const len = (r[1] - r[0]) * ds;
      if (len < 330) continue;
      const s0 = r[0] * ds, s1 = r[1] * ds;
      T.boostZones.push({ detect: wrapS(T, s0 - 140), start: wrapS(T, s0 + 70), end: wrapS(T, s1 - 60), len: len - 130 });
    }
  }

  // bbox
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]);
    y0 = Math.min(y0, T.y[i]); y1 = Math.max(y1, T.y[i]);
  }
  T.bbox = { x0, x1, z0, z1, y0, y1 };
  T.autoLens = auto;
  T._closure = [ex, ez];
  T._autoDirs = autoDirs;
  return T;
}

const _cache = new Map();
export function getTrack(id) {
  if (!_cache.has(id)) _cache.set(id, buildTrack(trackDef(id)));
  return _cache.get(id);
}

// ---------------------------------------------------------------------------------------------
// queries
// ---------------------------------------------------------------------------------------------
export const wrapS = (T, s) => ((s % T.L) + T.L) % T.L;
// signed shortest distance a->b along the loop (b ahead of a => positive)
export function dS(T, a, b) {
  let d = b - a;
  const h = T.L / 2;
  if (d > h) d -= T.L; else if (d < -h) d += T.L;
  return d;
}
// is s inside the wrap-aware range [a, b]
export function inRange(T, s, a, b) {
  if (a <= b) return s >= a && s <= b;
  return s >= a || s <= b;
}

function globalNearest(T, x, z) {
  let best = 0, bd = 1e18;
  for (let i = 0; i < T.n; i += 4) {
    const dx = x - T.x[i], dz = z - T.z[i], d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

const Q0 = {};
// Full query. out fields: i, t, s, lat, x, z (centre), h (ground height at x,z), nx, ny, nz, surf (index), surface (name),
// onTrack (within road+kerbs), wallL, wallR (clearance to walls, metres), wallTL, wallTR (wall types), edgeL, edgeR (road
// edge lats), bank, inPit (inside pit lane band), pitSide (lat on pit side beyond track area), tx, tz, rx, rz
export function trackQuery(T, x, z, hintS, out = {}) {
  const n = T.n;
  let i = hintS == null || !(hintS >= 0) ? globalNearest(T, x, z) : Math.floor(hintS / T.ds) % n;
  let t = 0, it = 0, back = 0, fwd = 0;
  for (; it < 400; it++) {
    const j = i + 1 === n ? 0 : i + 1;
    const di = (x - T.x[i]) * T.tx[i] + (z - T.z[i]) * T.tz[i];
    if (di < 0) { i = i === 0 ? n - 1 : i - 1; back++; if (fwd && back > 3) { t = 0; break; } continue; }
    const dj = (x - T.x[j]) * T.tx[j] + (z - T.z[j]) * T.tz[j];
    if (dj >= 0) { i = j; fwd++; if (back && fwd > 3) { t = 1; break; } continue; }
    t = di / (di - dj);
    break;
  }
  if (it >= 400) { // lost: restart from global nearest without further walking
    i = globalNearest(T, x, z); t = 0;
  }
  const j = i + 1 === n ? 0 : i + 1;
  const cx = T.x[i] + (T.x[j] - T.x[i]) * t, cz = T.z[i] + (T.z[j] - T.z[i]) * t;
  let tx = T.tx[i] + (T.tx[j] - T.tx[i]) * t, tz = T.tz[i] + (T.tz[j] - T.tz[i]) * t;
  const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  const rx = -tz, rz = tx;
  const lat = (x - cx) * rx + (z - cz) * rz;
  const s = (i + t) * T.ds;
  out.i = i; out.t = t; out.s = s; out.lat = lat; out.x = cx; out.z = cz;
  out.tx = tx; out.tz = tz; out.rx = rx; out.rz = rz;
  profileAt(T, i, j, t, lat, s, out);
  // normal from along-track grade and lateral slope
  const grade = T.grade[i] + (T.grade[j] - T.grade[i]) * t;
  const sl = out.slope;
  // n = Lv x T3 with Lv = (rx, sl, rz), T3 = (tx, grade, tz)
  let nx = sl * tz - rz * grade, ny = rz * tx - rx * tz, nz = rx * grade - sl * tx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  out.nx = nx / nl; out.ny = ny / nl; out.nz = nz / nl;
  out.grade = grade;
  return out;
}

// lateral profile: height, slope, surface, walls, pit at (i, j, t, lat)
function profileAt(T, i, j, t, lat, s, out) {
  const yc = T.y[i] + (T.y[j] - T.y[i]) * t;
  const bank = T.bank[i] + (T.bank[j] - T.bank[i]) * t;
  const tb = Math.tan(bank);
  const wl = T.wl[i] + (T.wl[j] - T.wl[i]) * t, wr = T.wr[i] + (T.wr[j] - T.wr[i]) * t;
  const kL = T.kL[i] + (T.kL[j] - T.kL[i]) * t, kR = T.kR[i] + (T.kR[j] - T.kR[i]) * t;
  const aWL = T.aWL[i] + (T.aWL[j] - T.aWL[i]) * t, aWR = T.aWR[i] + (T.aWR[j] - T.aWR[i]) * t;
  const bWL = T.bWL[i] + (T.bWL[j] - T.bWL[i]) * t, bWR = T.bWR[i] + (T.bWR[j] - T.bWR[i]) * t;
  const tA = t < 0.5 ? i : j;
  let wallLatL = -(wl + kL + aWL + bWL), wallLatR = wr + kR + aWR + bWR;
  let wallTL = T.wallTL[tA], wallTR = T.wallTR[tA];
  let h, slope, surf, inPit = false;
  // pit lane overrides
  const P = T.pit;
  let pitZone = false, pitWallZone = false;
  if (P && inRange(T, s, P.sIn, P.sOut)) {
    pitZone = true;
    pitWallZone = inRange(T, s, P.sWallA, P.sWallB);
    if (P.side < 0) {
      if (pitWallZone && -lat < P.wallLat + 0.5) { wallLatL = -P.wallLat; wallTL = 1; }
      else { wallLatL = -P.laneOut; wallTL = 1; }
    } else {
      if (pitWallZone && lat < P.wallLat + 0.5) { wallLatR = P.wallLat; wallTR = 1; }
      else { wallLatR = P.laneOut; wallTR = 1; }
    }
  }
  if (lat >= -wl && lat <= wr) {
    h = lat * tb; slope = tb; surf = S_ASPHALT;
  } else {
    const L = lat < 0;
    const edge = L ? -wl : wr;
    const d = L ? -wl - lat : lat - wr; // > 0
    const k = L ? kL : kR, aW = L ? aWL : aWR, bW = L ? bWL : bWR;
    const aS = Math.tan(L ? T.aSL[tA] : T.aSR[tA]), bS = Math.tan(L ? T.bSL[tA] : T.bSR[tA]);
    const sg = L ? -1 : 1; // moving outward on this side changes lat by sg
    // banking keeps rising across kerb; run-off bands use their own slopes (signed so that they continue the side's tilt)
    const sideTilt = tb * sg >= 0 ? 1 : -1; // whether the road rises toward this side
    let hh = edge * tb;
    let sl;
    if (d <= k) { hh += d * tb * sg; sl = tb; surf = S_KERB; hh += kerbBump(d, k); }
    else {
      hh += k * tb * sg;
      const d2 = d - k;
      const aSlope = aS * sideTilt * sg, bSlope = bS * sideTilt * sg;
      if (d2 <= aW) { hh += d2 * aSlope * sg; sl = aSlope; surf = L ? T.aTL[tA] : T.aTR[tA]; }
      else {
        hh += aW * aSlope * sg;
        const d3 = Math.min(d2 - aW, bW);
        hh += d3 * bSlope * sg; sl = d2 - aW <= bW ? bSlope : 0;
        surf = L ? T.bTL[tA] : T.bTR[tA];
        if (d2 - aW > bW) surf = S_GRASS;
      }
    }
    h = hh; slope = sl;
    if (pitZone && (P.side < 0) === L) {
      const al = Math.abs(lat);
      if (pitWallZone) {
        if (al >= P.wallLat + 0.5) { inPit = true; surf = S_ASPHALT; slope = 0; h = pitLaneHeight(T, i, j, t, tb, wl, wr, kL, kR, aWL, aWR, P); }
      } else if (al > (L ? wl + kL : wr + kR) + 0.3) {
        surf = S_ASPHALT;
        if (al >= P.laneIn - 0.5) { inPit = true; }
        // blend toward flat pit lane height
        const hp = pitLaneHeight(T, i, j, t, tb, wl, wr, kL, kR, aWL, aWR, P);
        const e0 = L ? wl + kL : wr + kR;
        const u = clamp((al - e0) / Math.max(1, P.laneIn - e0), 0, 1);
        h = lerp(h, hp, u * u * (3 - 2 * u));
        slope = 0;
      }
    }
  }
  out.h = yc + h;
  out.slope = slope;
  out.surf = surf;
  out.surface = SURF[surf];
  out.onTrack = lat >= -(wl + kL) && lat <= wr + kR;
  out.edgeL = -wl; out.edgeR = wr;
  out.kerbL = kL; out.kerbR = kR;
  out.wallLatL = wallLatL; out.wallLatR = wallLatR;
  out.wallL = lat - wallLatL; out.wallR = wallLatR - lat;
  out.wallTL = wallTL; out.wallTR = wallTR;
  out.bank = bank;
  out.yc = yc;
  out.inPit = inPit;
  out.pitZone = pitZone;
  return out;
}

function kerbBump(d, k) {
  // low rounded kerb, 4 cm high
  const u = d / Math.max(k, 0.01);
  return 0.04 * Math.sin(Math.PI * clamp(u * 1.1, 0, 1));
}

function pitLaneHeight(T, i, j, t, tb, wl, wr, kL, kR, aWL, aWR, P) {
  // flat lane at the height of the profile at the pit wall line on the pit side
  const L = P.side < 0;
  const edge = L ? -wl : wr, k = L ? kL : kR, aW = L ? aWL : aWR;
  const tA = t < 0.5 ? i : j;
  const aS = Math.tan(L ? T.aSL[tA] : T.aSR[tA]);
  const sg = L ? -1 : 1;
  const sideTilt = tb * sg >= 0 ? 1 : -1;
  const d = Math.max(0, P.wallLat - (L ? wl : wr) - k);
  const aSlope = aS * sideTilt * sg;
  return edge * tb + k * tb * sg + Math.min(d, aW) * aSlope * sg;
}

// world position of track coords (s, lat) - x, y (ground), z
export function posAt(T, s, lat, out = {}) {
  s = wrapS(T, s);
  const f = s / T.ds, i = Math.floor(f) % T.n, j = (i + 1) % T.n, t = f - Math.floor(f);
  const cx = T.x[i] + (T.x[j] - T.x[i]) * t, cz = T.z[i] + (T.z[j] - T.z[i]) * t;
  let tx = T.tx[i] + (T.tx[j] - T.tx[i]) * t, tz = T.tz[i] + (T.tz[j] - T.tz[i]) * t;
  const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  const rx = -tz, rz = tx;
  out.x = cx + rx * lat; out.z = cz + rz * lat;
  profileAt(T, i, j, t, lat, s, Q0);
  out.y = Q0.h;
  out.heading = Math.atan2(tx, tz);
  out.tx = tx; out.tz = tz; out.rx = rx; out.rz = rz;
  out.bank = Q0.bank; out.surf = Q0.surf; out.yc = Q0.yc; out.inPit = Q0.inPit;
  out.wallLatL = Q0.wallLatL; out.wallLatR = Q0.wallLatR; out.wallTL = Q0.wallTL; out.wallTR = Q0.wallTR;
  return out;
}

// interpolated per-sample scalar
export function sampleArr(T, arr, s) {
  s = wrapS(T, s);
  const f = s / T.ds, i = Math.floor(f) % T.n, j = (i + 1) % T.n, t = f - Math.floor(f);
  return arr[i] + (arr[j] - arr[i]) * t;
}

// pit lane lateral target as a function of s (for AI / pace car). null when s is outside the pit range.
export function pitLaneLat(T, s, box = false) {
  const P = T.pit;
  if (!P || !inRange(T, s, P.sIn, P.sOut)) return null;
  const lane = box ? P.boxLat : P.fastLat;
  const i = Math.floor(wrapS(T, s) / T.ds) % T.n;
  const edge = P.side < 0 ? -(T.wl[i] * 0.55) : T.wr[i] * 0.55;
  // forward distances (s is inside [sIn, sOut]); signed shortest distances break when the lane spans over half a lap
  const dIn = wrapS(T, s - P.sIn), dOut = wrapS(T, P.sOut - s);
  const wA = Math.max(1, wrapS(T, P.sWallA - P.sIn)), wB = Math.max(1, wrapS(T, P.sOut - P.sWallB));
  if (dIn < wA) return lerp(edge, P.fastLat, smoothstep(0, 1, dIn / wA));
  if (dOut < wB) return lerp(edge, P.fastLat, smoothstep(0, 1, dOut / wB));
  return lane;
}

// cheap per-wheel ground lookup given a full query (q) for the car centre: shifts along s by ds_ and lat by dl
// (no search). Returns ground height and surface index in out.
export function groundNear(T, q, dsAlong, latW, out) {
  let s = q.s + dsAlong;
  if (s < 0) s += T.L; else if (s >= T.L) s -= T.L;
  const f = s / T.ds, i = Math.floor(f) % T.n, j = (i + 1) % T.n, t = f - Math.floor(f);
  profileAt(T, i, j, t, latW, s, out);
  return out;
}

// minimap polyline (decimated)
export function mapPoints(T, step = 8) {
  const pts = [];
  for (let i = 0; i < T.n; i += Math.max(1, Math.round(step / T.ds))) pts.push([+T.x[i].toFixed(1), +T.z[i].toFixed(1)]);
  return pts;
}
