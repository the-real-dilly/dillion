/** Small deterministic PRNG so cached arena art is stable between rebuilds. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mixCache = new Map<string, string>();

/** Linear blend of two hex colours (t = 0 → a, t = 1 → b). */
export function mix(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const key = `${a}|${b}|${Math.round(t * 40)}`;
  const hit = mixCache.get(key);
  if (hit) return hit;
  const q = Math.round(t * 40) / 40;
  const [r1, g1, b1] = parseHex(a);
  const [r2, g2, b2] = parseHex(b);
  const r = Math.round(r1 + (r2 - r1) * q);
  const g = Math.round(g1 + (g2 - g1) * q);
  const bl = Math.round(b1 + (b2 - b1) * q);
  const out = `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
  if (mixCache.size > 4000) mixCache.clear();
  mixCache.set(key, out);
  return out;
}

export const lighten = (c: string, t: number) => mix(c, '#ffffff', t);
export const darken = (c: string, t: number) => mix(c, '#000000', t);

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export interface TeamColors {
  main: string;
  light: string;
  dark: string;
  trim: string;
}

export function teamColors(friendly: boolean): TeamColors {
  return friendly
    ? { main: '#2f6fe0', light: '#7fb2ff', dark: '#1b3a86', trim: '#fde68a' }
    : { main: '#d33a2c', light: '#ff8a7a', dark: '#7c1b14', trim: '#fde68a' };
}
