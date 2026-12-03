// Per-arena lighting & weather: Colosseum at sunset, Forum at noon, Legion Camp at night
// (torch-lit, sometimes rain-swept). Everything is procedural and cached where possible.
import type { ArenaId, BattleSnapshot } from '../engine/types';
import { setSun } from './sprites';

export interface Atmosphere {
  arena: ArenaId;
  rain: boolean;
  night: boolean;
}

interface Preset {
  sun: [number, number, number, number];
  /** Multiply colour grade (top, bottom). */
  grade: [string, string] | null;
  rays: { color: string; alpha: number; fromX: number; spread: number } | null;
  dark: number;
  darkColor: string;
}

const PRESETS: Record<ArenaId, Preset> = {
  colosseum: {
    sun: [0.95, 0.42, 1.9, 1.05],
    grade: ['rgb(255,206,165)', 'rgb(255,236,214)'],
    rays: { color: '255,196,120', alpha: 0.2, fromX: -0.25, spread: 0.55 },
    dark: 0,
    darkColor: '0,0,0',
  },
  forum: {
    sun: [0.1, 0.06, 1.0, 1.15],
    grade: ['rgb(255,252,240)', 'rgb(250,250,246)'],
    rays: { color: '255,250,225', alpha: 0.1, fromX: 0.5, spread: 0.35 },
    dark: 0,
    darkColor: '0,0,0',
  },
  castra: {
    sun: [-0.55, 0.32, 1.45, 0.65],
    grade: null,
    rays: null,
    dark: 0.6,
    darkColor: '7,11,34',
  },
};

export function atmosphereFor(arena: ArenaId, rainRoll = Math.random()): Atmosphere {
  return { arena, night: arena === 'castra', rain: arena === 'castra' && rainRoll < 0.5 };
}

let lightSprite: HTMLCanvasElement | null = null;
const glowSprites = new Map<string, HTMLCanvasElement>();
let fogSprite: HTMLCanvasElement | null = null;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function getLightSprite(): HTMLCanvasElement {
  if (!lightSprite) {
    lightSprite = makeCanvas(128, 128);
    const g = lightSprite.getContext('2d')!;
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(0,0,0,1)');
    rg.addColorStop(0.45, 'rgba(0,0,0,0.75)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
  }
  return lightSprite;
}

function getGlow(color: string): HTMLCanvasElement {
  let c = glowSprites.get(color);
  if (!c) {
    c = makeCanvas(96, 96);
    const g = c.getContext('2d')!;
    const rg = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    rg.addColorStop(0, `rgba(${color},0.9)`);
    rg.addColorStop(0.35, `rgba(${color},0.35)`);
    rg.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = rg;
    g.fillRect(0, 0, 96, 96);
    glowSprites.set(color, c);
  }
  return c;
}

function getFog(): HTMLCanvasElement {
  if (!fogSprite) {
    fogSprite = makeCanvas(160, 80);
    const g = fogSprite.getContext('2d')!;
    for (let i = 0; i < 7; i++) {
      const x = 30 + i * 17 + Math.sin(i * 2.1) * 8;
      const y = 40 + Math.cos(i * 1.7) * 10;
      const r = 26 + (i % 3) * 8;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(200,214,240,0.22)');
      rg.addColorStop(1, 'rgba(200,214,240,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, 160, 80);
    }
  }
  return fogSprite;
}

interface Light {
  x: number;
  y: number;
  r: number;
  color: string;
  a: number;
}

const FIRE = '255,150,60';
const BLUE = '120,180,255';
const GREEN = '80,255,170';
const GOLD = '255,220,120';

const rayCache = new Map<string, HTMLCanvasElement>();
function getRays(p: Preset, W: number, H: number): HTMLCanvasElement | null {
  if (!p.rays) return null;
  const key = `${p.rays.color}|${p.rays.fromX}|${Math.round(W)}x${Math.round(H)}`;
  let c = rayCache.get(key);
  if (c) return c;
  if (rayCache.size > 8) rayCache.clear();
  c = makeCanvas(Math.max(1, Math.round(W * 0.5)), Math.max(1, Math.round(H * 0.5)));
  const g = c.getContext('2d')!;
  const w = c.width;
  const h = c.height;
  const ox = p.rays.fromX * w;
  const oy = -h * 0.18;
  const beams = 6;
  for (let i = 0; i < beams; i++) {
    const ang = Math.PI / 2 - (p.rays.fromX < 0.5 ? 1 : -1) * (0.25 + (i / beams) * p.rays.spread * 1.4) + (p.rays.fromX === 0.5 ? (i - beams / 2) * 0.12 : 0);
    const len = h * 1.5;
    const width = 0.04 + ((i * 37) % 5) * 0.012;
    const ex1 = ox + Math.cos(ang - width) * len;
    const ey1 = oy + Math.sin(ang - width) * len;
    const ex2 = ox + Math.cos(ang + width) * len;
    const ey2 = oy + Math.sin(ang + width) * len;
    const lg = g.createLinearGradient(ox, oy, (ex1 + ex2) / 2, (ey1 + ey2) / 2);
    const a = p.rays.alpha * (0.55 + ((i * 53) % 7) / 14);
    lg.addColorStop(0, `rgba(${p.rays.color},${a})`);
    lg.addColorStop(0.55, `rgba(${p.rays.color},${a * 0.35})`);
    lg.addColorStop(1, `rgba(${p.rays.color},0)`);
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(ox, oy);
    g.lineTo(ex1, ey1);
    g.lineTo(ex2, ey2);
    g.closePath();
    g.fill();
  }
  rayCache.set(key, c);
  return c;
}

export class AtmosphereRenderer {
  private dark: HTMLCanvasElement | null = null;
  private lights: Light[] = [];
  lightning = 0;
  private nextBolt = 0;
  /** Thunder requested this frame (played by the caller). */
  thunder = false;

  setup(atmo: Atmosphere): void {
    const p = PRESETS[atmo.arena];
    setSun(p.sun[0], p.sun[1], p.sun[2], p.sun[3]);
  }

  /** Collect light sources for this frame (scene pixels). */
  gather(
    atmo: Atmosphere,
    snap: BattleSnapshot,
    sx: (x: number) => number,
    sy: (y: number) => number,
    tile: number,
    fireSpots: [number, number][],
    t: number,
  ): void {
    const L = this.lights;
    L.length = 0;
    if (!atmo.night) return;
    for (const [x, y] of fireSpots) L.push({ x, y, r: tile * (3.2 + Math.sin(t * 9 + x) * 0.2), color: FIRE, a: 1 });
    for (const tw of snap.towers) {
      if (tw.hp <= 0) {
        L.push({ x: sx(tw.x), y: sy(tw.y), r: tile * 1.8, color: FIRE, a: 0.55 });
        continue;
      }
      // tower torches
      const flick = 1 + Math.sin(t * 11 + tw.id * 3) * 0.06;
      L.push({ x: sx(tw.x), y: sy(tw.y) - tile * 0.6, r: tile * (tw.king ? 4.6 : 3.8) * flick, color: FIRE, a: 0.95 });
    }
    for (const u of snap.units) {
      // every troop carries a small lantern glow so they stay readable at night
      L.push({ x: sx(u.x), y: sy(u.y) - tile * 0.4, r: tile * (u.card === 'bronze_colossus' || u.card === 'war_elephant' ? 2.4 : 1.6), color: GOLD, a: 0.55 });
    }
    for (const pr of snap.projectiles) {
      const c = pr.kind === 'greek_fire' ? GREEN : pr.kind === 'lightning' ? BLUE : pr.kind === 'fire' || pr.kind === 'fire_arrow' || pr.kind === 'boulder' ? FIRE : null;
      if (c) L.push({ x: sx(pr.x), y: sy(pr.y), r: tile * 2, color: c, a: 0.9 });
    }
    for (const e of snap.effects) {
      const c =
        e.kind === 'greek_fire_hit'
          ? GREEN
          : e.kind === 'lightning_hit'
            ? BLUE
            : e.kind === 'fire_hit' || e.kind === 'boulder_hit' || e.kind === 'tower_fall' || e.kind === 'caesar_slam' || e.kind === 'colossus_quake'
              ? FIRE
              : e.kind === 'evolve' || e.kind === 'testudo' || e.kind === 'spawn'
                ? GOLD
                : null;
      if (c) L.push({ x: sx(e.x), y: sy(e.y), r: tile * Math.max(2.4, e.r * 1.6), color: c, a: Math.min(1, e.ttl * 2 + 0.3) });
    }
  }

  /** Night darkness with light pools, drawn in scene space (inside the camera). */
  drawWorld(ctx: CanvasRenderingContext2D, atmo: Atmosphere, W: number, H: number, t: number, tile: number, dt: number): void {
    if (!atmo.night) return;
    const p = PRESETS[atmo.arena];
    const s = 0.5;
    const dw = Math.max(1, Math.round(W * s));
    const dh = Math.max(1, Math.round(H * s));
    if (!this.dark || this.dark.width !== dw || this.dark.height !== dh) this.dark = makeCanvas(dw, dh);
    const d = this.dark.getContext('2d')!;
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, dw, dh);
    const darkness = p.dark * (1 - Math.min(0.85, this.lightning));
    d.fillStyle = `rgba(${p.darkColor},${darkness})`;
    d.fillRect(0, 0, dw, dh);
    d.globalCompositeOperation = 'destination-out';
    const spr = getLightSprite();
    for (const l of this.lights) {
      d.globalAlpha = l.a;
      d.drawImage(spr, (l.x - l.r) * s, (l.y - l.r) * s, l.r * 2 * s, l.r * 2 * s);
    }
    d.globalAlpha = 1;
    d.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.dark, 0, 0, W, H);

    // Warm additive glow around the light sources
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      if (l.color === GOLD && l.a < 0.6) continue;
      ctx.globalAlpha = 0.22 * l.a;
      const r = l.r * 0.7;
      ctx.drawImage(getGlow(l.color), l.x - r, l.y - r, r * 2, r * 2);
    }
    ctx.restore();

    // Drifting ground fog
    const fog = getFog();
    ctx.save();
    ctx.globalAlpha = atmo.rain ? 0.55 : 0.8;
    for (let i = 0; i < 6; i++) {
      const fw = tile * 9;
      const fh = tile * 4.5;
      const x = ((((t * (0.25 + i * 0.05) * tile + i * W * 0.37) % (W + fw)) + W + fw) % (W + fw)) - fw;
      const y = H * (0.12 + i * 0.15) + Math.sin(t * 0.3 + i) * tile * 0.5;
      ctx.drawImage(fog, x, y - fh / 2, fw, fh);
    }
    ctx.restore();

    // Fireflies on clear nights
    if (!atmo.rain) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 14; i++) {
        const fx = (Math.sin(i * 12.9898) * 0.5 + 0.5) * W + Math.sin(t * 0.7 + i) * tile * 1.2;
        const fy = (Math.sin(i * 78.233) * 0.5 + 0.5) * H + Math.cos(t * 0.5 + i * 2) * tile;
        const a = Math.max(0, Math.sin(t * 2 + i * 1.7));
        ctx.globalAlpha = a * 0.9;
        ctx.drawImage(getGlow('200,255,120'), fx - tile * 0.3, fy - tile * 0.3, tile * 0.6, tile * 0.6);
      }
      ctx.restore();
    }
    void dt;
  }

  /** Screen-space grade, god rays, rain and lightning (after the camera is restored). */
  drawScreen(ctx: CanvasRenderingContext2D, atmo: Atmosphere, W: number, H: number, t: number, dt: number, reduced: boolean): void {
    const p = PRESETS[atmo.arena];
    this.thunder = false;
    if (p.grade) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const g = ctx.createLinearGradient(0, 0, W * 0.3, H);
      g.addColorStop(0, p.grade[0]);
      g.addColorStop(1, p.grade[1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    const rays = getRays(p, W, H);
    if (rays) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.75 + Math.sin(t * 0.35) * 0.2;
      const sway = reduced ? 0 : Math.sin(t * 0.2) * W * 0.015;
      ctx.drawImage(rays, sway, 0, W, H);
      ctx.restore();
    }
    if (atmo.arena === 'colosseum') {
      // low sun haze over the stands
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const hz = ctx.createRadialGradient(-W * 0.1, -H * 0.05, 0, -W * 0.1, -H * 0.05, W * 0.9);
      hz.addColorStop(0, 'rgba(255,170,90,0.2)');
      hz.addColorStop(1, 'rgba(255,170,90,0)');
      ctx.fillStyle = hz;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (atmo.night) {
      // moonlight sheen from the top-left
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const mg = ctx.createRadialGradient(W * 0.05, 0, 0, W * 0.05, 0, W * 0.8);
      mg.addColorStop(0, 'rgba(140,170,255,0.16)');
      mg.addColorStop(1, 'rgba(140,170,255,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (atmo.rain) {
      ctx.save();
      ctx.strokeStyle = 'rgba(190,210,255,0.38)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const n = W < 500 ? 70 : 120;
      const len = H * 0.035;
      for (let i = 0; i < n; i++) {
        const sp = 1.1 + ((i * 37) % 10) / 20;
        const x0 = ((Math.sin(i * 91.7) * 0.5 + 0.5) * (W + H * 0.3)) - H * 0.15;
        const y = ((t * sp * H + i * 97.3) % (H + len)) - len;
        const x = x0 - (y / H) * H * 0.12;
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.18, y + len);
      }
      ctx.stroke();
      // splashes
      ctx.fillStyle = 'rgba(200,220,255,0.35)';
      for (let i = 0; i < 26; i++) {
        const ph = (t * 3 + i * 0.37) % 1;
        const cyc = Math.floor(t * 3 + i * 0.37);
        const sxp = (Math.sin(cyc * 12.9 + i * 4.1) * 0.5 + 0.5) * W;
        const syp = (Math.sin(cyc * 7.3 + i * 9.7) * 0.5 + 0.5) * H;
        const r = 1 + ph * 4;
        ctx.globalAlpha = 1 - ph;
        ctx.beginPath();
        ctx.ellipse(sxp, syp, r, r * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // dim, wet grade
      ctx.fillStyle = 'rgba(20,30,60,0.12)';
      ctx.fillRect(0, 0, W, H);
      // lightning
      if (this.nextBolt === 0) this.nextBolt = t + 4 + Math.random() * 6;
      if (t >= this.nextBolt) {
        this.nextBolt = t + 7 + Math.random() * 9;
        this.lightning = 1;
        this.thunder = true;
      }
    }
    if (this.lightning > 0) {
      if (!reduced) {
        const flick = this.lightning > 0.6 ? 1 : this.lightning > 0.45 ? 0.3 : this.lightning > 0.3 ? 0.8 : 0.4;
        ctx.fillStyle = `rgba(200,215,255,${0.38 * this.lightning * flick})`;
        ctx.fillRect(0, 0, W, H);
      }
      this.lightning = Math.max(0, this.lightning - dt * 1.6);
    }
  }
}
