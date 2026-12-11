// DILLY MOTORSPORT - small math / PRNG / formatting helpers shared by the sim (no DOM, no three.js).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
export const smoothstep = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const wrapA = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const DEG = Math.PI / 180;
export const KMH = 3.6;
export const MPH = 2.236936;

// approach v toward target by at most rate*dt
export function approach(v, target, rate, dt) {
  const d = target - v, m = rate * dt;
  return d > m ? v + m : d < -m ? v - m : target;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(ix, iz) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}
export const fbm2 = (x, z) => vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 5.2, z * 2.1 - 3.1) * 0.3 + vnoise(x * 4.3 - 9.7, z * 4.3 + 1.3) * 0.15;

// lap time "1:23.456"
export function fmtLap(sec) {
  if (sec == null || !isFinite(sec) || sec <= 0) return "-:--.---";
  const m = Math.floor(sec / 60), s = sec - m * 60;
  const ss = s.toFixed(3);
  return `${m}:${s < 10 ? "0" : ""}${ss}`;
}
// gap "+1.234" / "-0.456"
export function fmtGap(sec) {
  if (sec == null || !isFinite(sec)) return "";
  return (sec >= 0 ? "+" : "-") + Math.abs(sec).toFixed(3);
}
export function ordinal(n) {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
