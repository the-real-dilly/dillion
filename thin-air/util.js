// THIN AIR — shared math / RNG / noise helpers. DOM-free (runs headless in Node).

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
export const smoothstep = (a, b, v) => {
  const t = clamp(invLerp(a, b, v));
  return t * t * (3 - 2 * t);
};
export const sat = (v) => clamp(v, 0, 1);
export const sign = (v) => (v < 0 ? -1 : 1);
export const wrapAngle = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const angleDiff = (a, b) => wrapAngle(b - a);
/** Exponential approach that is frame-rate independent. */
export const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
export const approach = (cur, target, step) =>
  cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);

export function fmtTime(s) {
  s = Math.max(0, Math.floor(s));
  const m = Math.floor(s / 60);
  const ss = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}:${String(m % 60).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  }
  return `${m}:${String(ss).padStart(2, "0")}`;
}
/** Game clock seconds-of-day → "HH:MM". */
export function fmtClock(sec) {
  sec = ((sec % 86400) + 86400) % 86400;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- RNG
/** mulberry32 seeded RNG. Returns an object with helpers. */
export function makeRng(seed = 1) {
  let a = (seed >>> 0) || 0x9e3779b9;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length) % arr.length],
    sign: () => (next() < 0.5 ? -1 : 1),
    gauss: () => {
      let u = 0;
      for (let i = 0; i < 4; i++) u += next();
      return (u - 2) * 1.732;
    },
    weighted: (arr, wf) => {
      let tot = 0;
      for (const x of arr) tot += Math.max(0, wf(x));
      if (tot <= 0) return null;
      let k = next() * tot;
      for (const x of arr) {
        k -= Math.max(0, wf(x));
        if (k <= 0) return x;
      }
      return arr[arr.length - 1];
    },
    get state() { return a; },
    set state(v) { a = v >>> 0; },
  };
  return r;
}
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

// ---------------------------------------------------------------- noise
export function hash2(ix, iz, seed = 0) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function valueNoise2(x, z, seed = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz) * 2 - 1; // -1..1
}
export function fbm2(x, z, oct = 4, seed = 0, lac = 2.03, gain = 0.5) {
  let s = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * valueNoise2(x * f, z * f, seed + i * 17);
    norm += amp;
    amp *= gain;
    f *= lac;
  }
  return s / norm;
}
export function ridged2(x, z, oct = 4, seed = 0) {
  let s = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(valueNoise2(x * f, z * f, seed + i * 31));
    s += amp * n * n;
    norm += amp;
    amp *= 0.5;
    f *= 2.1;
  }
  return s / norm; // 0..1
}

// ---------------------------------------------------------------- geometry
export const len2 = (x, z) => Math.sqrt(x * x + z * z);
export const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const dist2 = (a, b) => len2(a.x - b.x, a.z - b.z);
export const dist3 = (a, b) => len3(a.x - b.x, a.y - b.y, a.z - b.z);
/** Closest point param t (0..1) of p on segment a-b in XZ. */
export function segT2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L = dx * dx + dz * dz;
  if (L < 1e-9) return 0;
  return clamp(((px - ax) * dx + (pz - az) * dz) / L);
}
export function segDist2(px, pz, ax, az, bx, bz) {
  const t = segT2(px, pz, ax, az, bx, bz);
  return len2(px - (ax + (bx - ax) * t), pz - (az + (bz - az) * t));
}
/** Yaw (0 = facing -Z, +yaw turns toward -X, three.js convention) from a direction. */
export const yawOf = (dx, dz) => Math.atan2(-dx, -dz);
export const dirOfYaw = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];

/** Catmull-Rom on arrays of {x,z}; returns dense polyline samples every `step` metres. */
export function catmullRomXZ(pts, step = 2) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    const segLen = len2(p2.x - p1.x, p2.z - p1.z);
    const k = Math.max(2, Math.ceil(segLen / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: cr(p0.x, p1.x, p2.x, p3.x), z: cr(p0.z, p1.z, p2.z, p3.z), wp: i, wt: t });
    }
  }
  const last = pts[n - 1];
  out.push({ x: last.x, z: last.z, wp: n - 2, wt: 1 });
  return out;
}

/** Tiny fixed-capacity ring of {t, ...} records (input lag buffers, histories). */
export class Ring {
  constructor(n) { this.a = new Array(n); this.n = n; this.i = 0; this.c = 0; }
  push(v) { this.a[this.i] = v; this.i = (this.i + 1) % this.n; this.c = Math.min(this.n, this.c + 1); }
  /** k = 0 newest, 1 previous ... */
  get(k) { if (k >= this.c) return undefined; return this.a[(this.i - 1 - k + this.n * 2) % this.n]; }
  get size() { return this.c; }
  clear() { this.i = 0; this.c = 0; }
}
