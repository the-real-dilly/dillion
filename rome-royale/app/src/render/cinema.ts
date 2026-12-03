// Cinematic director: camera moves, slow motion, letterbox, intro sweep, outro and
// screen-space celebration effects. One shared instance drives both the canvas renderer
// (camera + overlays) and the local simulation loop (time scale).
import { clamp01 } from './util';

export interface CameraState {
  zoom: number;
  /** Camera centre in canvas CSS pixels. */
  cx: number;
  cy: number;
  W: number;
  H: number;
}

interface Beat {
  u: number;
  v: number;
  zoom: number;
  until: number;
  prio: number;
  box: number;
}

interface Entrance {
  x: number;
  y: number;
  t0: number;
  color: string;
}

interface Callout {
  text: string;
  sub: string;
  color: string;
  t0: number;
  /** Vertical screen position (0..1). */
  y: number;
}

interface ScreenBit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  color: string;
  kind: 'petal' | 'confetti' | 'ash';
  wob: number;
}

const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Intro keyframes in normalised screen space: [time, u, v, zoom]. */
const INTRO_KEYS: [number, number, number, number][] = [
  [0.0, 0.5, 0.1, 2.3],
  [1.1, 0.28, 0.24, 1.9],
  [2.0, 0.5, 0.5, 1.6],
  [2.9, 0.72, 0.76, 1.85],
  [3.6, 0.5, 0.88, 1.55],
  [4.3, 0.5, 0.5, 1.0],
];
export const INTRO_SWEEP = 4.3;

class CinemaDirector {
  /** Cinematic camera, slow-mo, intro and outro enabled (settings toggle). */
  enabled = true;
  /** prefers-reduced-motion: no camera moves, shakes or slow motion. */
  reduced = false;
  zoom = 1;
  u = 0.5;
  v = 0.5;
  box = 0;
  cam: CameraState = { zoom: 1, cx: 0, cy: 0, W: 1, H: 1 };
  introStart = 0;
  introDur = 0;
  outro: { start: number; won: boolean | null; u: number; v: number } | null = null;
  excitement = 0.3;
  entrances: Entrance[] = [];
  callouts: Callout[] = [];
  bits: ScreenBit[] = [];
  private beat: Beat | null = null;
  private slowScale = 1;
  private slowStart = 0;
  private slowUntil = 0;
  readonly seenFx = new Set<number>();

  now(): number {
    return performance.now() / 1000;
  }

  reset(opts: { enabled: boolean; reduced: boolean; intro: number }): void {
    this.enabled = opts.enabled;
    this.reduced = opts.reduced;
    this.zoom = 1;
    this.u = 0.5;
    this.v = 0.5;
    this.box = 0;
    this.beat = null;
    this.outro = null;
    this.slowUntil = 0;
    this.excitement = 0.3;
    this.entrances = [];
    this.callouts = [];
    this.bits = [];
    this.seenFx.clear();
    this.introStart = this.now();
    this.introDur = opts.enabled ? opts.intro : 0;
    if (this.introDur > 0 && !this.reduced) {
      const k = INTRO_KEYS[0];
      this.u = k[1];
      this.v = k[2];
      this.zoom = k[3];
      this.box = 1;
    }
  }

  introActive(): boolean {
    return this.introDur > 0 && this.now() < this.introStart + this.introDur;
  }

  introElapsed(): number {
    return this.now() - this.introStart;
  }

  skipIntro(): void {
    this.introDur = 0;
  }

  get moving(): boolean {
    return this.enabled && !this.reduced;
  }

  /** Simulation speed multiplier (slow motion on big beats). */
  simScale(): number {
    if (!this.moving) return 1;
    const n = this.now();
    if (n >= this.slowUntil) return 1;
    // ease into and out of slow motion
    const inK = clamp01((n - this.slowStart) / 0.12);
    const outK = clamp01((this.slowUntil - n) / 0.3);
    return lerp(1, this.slowScale, Math.min(inK, outK));
  }

  slowMo(scale: number, dur: number): void {
    if (!this.moving) return;
    const n = this.now();
    if (n < this.slowUntil && this.slowScale <= scale) {
      this.slowUntil = Math.max(this.slowUntil, n + dur);
      return;
    }
    this.slowScale = scale;
    this.slowStart = n;
    this.slowUntil = n + dur;
  }

  /** Request a camera beat toward normalised screen point (u, v). */
  focus(u: number, v: number, zoom: number, hold: number, prio: number, box = 0): void {
    this.excitement = Math.min(1, this.excitement + 0.08 * prio);
    if (!this.enabled || this.outro || this.introActive()) return;
    const n = this.now();
    if (this.beat && this.beat.until > n && this.beat.prio > prio) return;
    this.beat = { u, v, zoom: this.reduced ? 1 : zoom, until: n + hold, prio, box };
  }

  entrance(x: number, y: number, color: string, title: string, sub: string, v = 0.5): void {
    this.entrances.push({ x, y, t0: this.now(), color });
    if (this.entrances.length > 6) this.entrances.shift();
    this.callout(title, sub, color, v);
  }

  /** Big-moment title; placed away from the action at screen height `v`. */
  callout(text: string, sub: string, color: string, v = 0.5): void {
    const y = v < 0.45 ? 0.64 : 0.22;
    this.callouts = [...this.callouts.slice(-1), { text, sub, color, t0: this.now(), y }];
  }

  startOutro(won: boolean | null, u: number, v: number): void {
    if (this.outro) return;
    this.outro = { start: this.now(), won, u, v };
    this.beat = null;
    if (this.enabled) this.slowMo(0.22, 1.7);
    this.excitement = 1;
    if (won !== false) this.spawnCelebration(won === true);
  }

  private spawnCelebration(victory: boolean): void {
    const cols = victory
      ? ['#e11d48', '#be123c', '#fb7185', '#facc15', '#fde68a', '#f43f5e', '#ffffff']
      : ['#fde68a', '#e7e5e4', '#facc15'];
    const n = this.reduced ? 24 : 70;
    for (let i = 0; i < n; i++) {
      const petal = i % 3 !== 0;
      this.bits.push({
        x: Math.random(),
        y: -Math.random() * 0.6 - 0.02,
        vx: (Math.random() - 0.5) * 0.06,
        vy: 0.07 + Math.random() * 0.09,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 5,
        size: petal ? 5 + Math.random() * 4 : 3 + Math.random() * 3,
        color: cols[Math.floor(Math.random() * cols.length)],
        kind: petal ? 'petal' : 'confetti',
        wob: Math.random() * 6.28,
      });
    }
  }

  /** Defeat: grey ash drifting down. */
  spawnAsh(): void {
    for (let i = 0; i < (this.reduced ? 12 : 40); i++) {
      this.bits.push({
        x: Math.random(),
        y: -Math.random() * 0.5,
        vx: 0.01 + Math.random() * 0.02,
        vy: 0.03 + Math.random() * 0.04,
        rot: 0,
        vrot: 0,
        size: 1.5 + Math.random() * 2,
        color: Math.random() < 0.5 ? '#a8a29e' : '#57534e',
        kind: 'ash',
        wob: Math.random() * 6.28,
      });
    }
  }

  /** Advance the camera. `dt` is real time. */
  update(dt: number): void {
    const n = this.now();
    let tu = 0.5;
    let tv = 0.5;
    let tz = 1;
    let tb = 0;
    let rate = 3.2;
    if (this.introActive()) {
      tb = 1;
      if (!this.reduced) {
        const e = this.introElapsed();
        let k = INTRO_KEYS.length - 1;
        for (let i = 1; i < INTRO_KEYS.length; i++) {
          if (e < INTRO_KEYS[i][0]) {
            k = i;
            break;
          }
        }
        const a = INTRO_KEYS[k - 1];
        const b = INTRO_KEYS[k];
        const p = ease(clamp01((e - a[0]) / Math.max(0.001, b[0] - a[0])));
        this.u = lerp(a[1], b[1], p);
        this.v = lerp(a[2], b[2], p);
        this.zoom = lerp(a[3], b[3], p);
        this.box += (tb - this.box) * (1 - Math.exp(-6 * dt));
        return;
      }
    } else if (this.outro && this.enabled) {
      const e = n - this.outro.start;
      tb = 1;
      if (!this.reduced) {
        tz = 1 + 0.5 * ease(clamp01(e / 2.4));
        tu = this.outro.u;
        tv = this.outro.v;
        rate = 2.2;
      }
    } else if (this.beat && this.beat.until > n) {
      tu = this.beat.u;
      tv = this.beat.v;
      tz = this.beat.zoom;
      tb = this.beat.box;
      rate = 4.5;
    } else {
      this.beat = null;
      rate = 2.4;
    }
    if (!this.moving) {
      tz = 1;
      tu = 0.5;
      tv = 0.5;
    }
    const k = 1 - Math.exp(-rate * dt);
    this.zoom += (tz - this.zoom) * k;
    this.u += (tu - this.u) * k;
    this.v += (tv - this.v) * k;
    this.box += (tb - this.box) * (1 - Math.exp(-5 * dt));
    if (this.box < 0.002) this.box = 0;
    this.excitement = Math.max(0.25, this.excitement - dt * 0.05);

    // screen bits
    for (const b of this.bits) {
      b.wob += dt * 3;
      b.x += (b.vx + Math.sin(b.wob) * 0.03) * dt;
      b.y += b.vy * dt;
      b.rot += b.vrot * dt;
    }
    if (this.bits.length) this.bits = this.bits.filter((b) => b.y < 1.1);
    this.entrances = this.entrances.filter((e) => n - e.t0 < 1.6);
    this.callouts = this.callouts.filter((c) => n - c.t0 < 2.2);
  }

  /** Apply the camera transform (call inside save/restore). */
  apply(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const z = Math.max(1, this.zoom);
    const hw = 0.5 / z;
    const u = Math.min(1 - hw, Math.max(hw, this.u));
    const v = Math.min(1 - hw, Math.max(hw, this.v));
    this.cam = { zoom: z, cx: u * W, cy: v * H, W, H };
    if (z === 1) return;
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-u * W, -v * H);
  }

  /** Convert a point in canvas CSS pixels to un-zoomed scene pixels. */
  unproject(px: number, py: number): { x: number; y: number } {
    const c = this.cam;
    return { x: (px - c.W / 2) / c.zoom + c.cx, y: (py - c.H / 2) / c.zoom + c.cy };
  }

  /** Inverse of unproject: scene pixels to on-screen canvas pixels. */
  project(x: number, y: number): { x: number; y: number } {
    const c = this.cam;
    return { x: (x - c.cx) * c.zoom + c.W / 2, y: (y - c.cy) * c.zoom + c.H / 2 };
  }

  /** Light pillars for legendary entrances (scene space, inside the camera). */
  drawEntrances(ctx: CanvasRenderingContext2D, sx: (x: number) => number, sy: (y: number) => number, tile: number): void {
    const n = this.now();
    for (const e of this.entrances) {
      const k = (n - e.t0) / 1.6;
      if (k < 0 || k > 1) continue;
      const x = sx(e.x);
      const y = sy(e.y);
      const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      const w = tile * (0.6 + 1.1 * (1 - k)) * 1.4;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(0, y - tile * 14, 0, y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.7, `rgba(255,240,190,${0.35 * a})`);
      g.addColorStop(1, `rgba(255,255,255,${0.7 * a})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.35, y - tile * 14);
      ctx.lineTo(x + w * 0.35, y - tile * 14);
      ctx.lineTo(x + w * 0.5, y);
      ctx.lineTo(x - w * 0.5, y);
      ctx.closePath();
      ctx.fill();
      // core
      ctx.fillStyle = `rgba(255,255,255,${0.5 * a})`;
      ctx.fillRect(x - w * 0.08, y - tile * 14, w * 0.16, tile * 14);
      // ground ring
      const rr = tile * (0.8 + k * 3.2);
      ctx.strokeStyle = e.color;
      ctx.globalAlpha = a;
      ctx.lineWidth = tile * 0.18 * (1 - k) + 1;
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Letterbox, callouts and celebration bits (screen space). */
  drawScreen(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const n = this.now();
    // Callouts (big-moment titles)
    for (const c of this.callouts) {
      const e = n - c.t0;
      const a = e < 0.2 ? e / 0.2 : e > 1.7 ? Math.max(0, 1 - (e - 1.7) / 0.5) : 1;
      const s = 1 + 0.25 * (1 - ease(clamp01(e / 0.25)));
      const fs = Math.max(16, Math.min(34, W * 0.07));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(W / 2, H * c.y);
      ctx.scale(s, s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // ribbon
      const rw = Math.min(W * 0.92, fs * 12);
      const rg = ctx.createLinearGradient(-rw / 2, 0, rw / 2, 0);
      rg.addColorStop(0, 'rgba(20,10,4,0)');
      rg.addColorStop(0.2, 'rgba(20,10,4,0.72)');
      rg.addColorStop(0.8, 'rgba(20,10,4,0.72)');
      rg.addColorStop(1, 'rgba(20,10,4,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(-rw / 2, -fs * 0.95, rw, fs * 2.1);
      ctx.font = `900 ${fs}px Cinzel, Georgia, serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10,5,2,0.9)';
      ctx.strokeText(c.text, 0, -fs * 0.15);
      const tg = ctx.createLinearGradient(0, -fs * 0.7, 0, fs * 0.4);
      tg.addColorStop(0, '#ffffff');
      tg.addColorStop(1, c.color);
      ctx.fillStyle = tg;
      ctx.fillText(c.text, 0, -fs * 0.15);
      ctx.font = `700 ${Math.round(fs * 0.38)}px Georgia, serif`;
      ctx.fillStyle = 'rgba(254,243,199,0.92)';
      ctx.fillText(c.sub, 0, fs * 0.72);
      ctx.restore();
    }
    // Celebration bits
    for (const b of this.bits) {
      const x = b.x * W;
      const y = b.y * H;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(b.rot);
      ctx.fillStyle = b.color;
      if (b.kind === 'petal') {
        ctx.scale(1, 0.55 + 0.45 * Math.sin(b.wob * 1.3));
        ctx.beginPath();
        ctx.ellipse(0, 0, b.size, b.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.ellipse(-b.size * 0.3, -b.size * 0.1, b.size * 0.35, b.size * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'confetti') {
        ctx.scale(1, Math.sin(b.wob * 2));
        ctx.fillRect(-b.size, -b.size * 0.5, b.size * 2, b.size);
      } else {
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.arc(0, 0, b.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // Letterbox bars
    if (this.box > 0.001) {
      const bh = H * 0.085 * ease(this.box);
      ctx.fillStyle = '#050302';
      ctx.fillRect(0, 0, W, bh);
      ctx.fillRect(0, H - bh, W, bh);
      ctx.fillStyle = 'rgba(250,204,21,0.35)';
      ctx.fillRect(0, bh - 1, W, 1);
      ctx.fillRect(0, H - bh, W, 1);
    }
  }
}

export const cinema = new CinemaDirector();
