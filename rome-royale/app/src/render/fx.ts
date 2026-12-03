import type { EffectSnap, ProjectileSnap } from '../engine/types';
import { clamp01, mulberry32, rgba, teamColors } from './util';

/** Client-side particle / decal / screen-shake system layered over the authoritative snapshot. */

type PKind = 'dust' | 'spark' | 'ember' | 'smoke' | 'debris' | 'glint' | 'leaf' | 'shard';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  color: string;
  kind: PKind;
  gravity: number;
  drag: number;
  rot: number;
  vrot: number;
}

interface Decal {
  x: number;
  y: number;
  r: number;
  kind: 'scorch' | 'crack' | 'pila' | 'greenfire';
  life: number;
  max: number;
  seed: number;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  max: number;
  size: number;
}

export type ToScreen = (wx: number) => number;

const MAX_PARTICLES = 900;

export class FxSystem {
  particles: Particle[] = [];
  decals: Decal[] = [];
  floaters: Floater[] = [];
  shake = 0;
  flash = 0;
  flashColor = '255,255,255';
  private seen = new Set<number>();
  private trails = new Map<number, { x: number; y: number; z: number }[]>();

  reset(): void {
    this.particles = [];
    this.decals = [];
    this.floaters = [];
    this.seen.clear();
    this.trails.clear();
    this.shake = 0;
    this.flash = 0;
  }

  emit(p: Partial<Particle> & { x: number; y: number }): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0.6,
      max: p.life ?? 0.6,
      size: 0.1,
      grow: 0,
      color: '#ffffff',
      kind: 'dust',
      gravity: 0,
      drag: 1.5,
      rot: 0,
      vrot: 0,
      ...p,
    } as Particle);
  }

  burst(
    x: number,
    y: number,
    n: number,
    kind: PKind,
    color: string | string[],
    speed: number,
    life: number,
    size: number,
    opts: Partial<Particle> = {},
  ): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.65);
      const l = life * (0.6 + Math.random() * 0.6);
      this.emit({
        x: x + Math.cos(a) * 0.1,
        y: y + Math.sin(a) * 0.1,
        z: opts.z ?? 0.1,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.7,
        vz: opts.vz !== undefined ? opts.vz * (0.5 + Math.random()) : 0,
        life: l,
        max: l,
        size: size * (0.6 + Math.random() * 0.8),
        color: Array.isArray(color) ? color[Math.floor(Math.random() * color.length)] : color,
        kind,
        gravity: opts.gravity ?? 0,
        drag: opts.drag ?? 2.2,
        grow: opts.grow ?? 0,
        rot: Math.random() * 6,
        vrot: (Math.random() - 0.5) * 12,
      });
    }
  }

  flashScreen(color: string, a: number): void {
    this.flash = Math.max(this.flash, a);
    this.flashColor = color;
  }

  addShake(a: number): void {
    this.shake = Math.min(14, Math.max(this.shake, a));
  }

  floatText(x: number, y: number, text: string, color: string, size = 1, life = 1.1): void {
    this.floaters.push({ x, y, text, color, life, max: life, size });
    if (this.floaters.length > 30) this.floaters.shift();
  }

  /** Spawn particles/decals/shake the first time a snapshot effect is seen. */
  onEffects(effects: EffectSnap[], friendlySide: 0 | 1): void {
    for (const e of effects) {
      if (this.seen.has(e.id)) continue;
      this.seen.add(e.id);
      const team = teamColors(e.side === friendlySide);
      switch (e.kind) {
        case 'spawn':
          this.burst(e.x, e.y, 14, 'dust', ['#d6b98c', '#b8956a', '#efe0c4'], 2.6, 0.7, 0.16, { grow: 0.5 });
          this.burst(e.x, e.y, 8, 'glint', [team.light, '#fde68a'], 1.4, 0.7, 0.07, { vz: 2.2 });
          break;
        case 'evolve':
          this.burst(e.x, e.y, 26, 'glint', ['#f0abfc', '#e879f9', '#fde68a'], 2.4, 1.1, 0.09, { vz: 3 });
          this.floatText(e.x, e.y - 1.4, 'EVOLVED!', '#f0abfc', 1.25, 1.4);
          this.addShake(3);
          break;
        case 'caesar_slam':
          this.burst(e.x, e.y, 30, 'dust', ['#e6c99a', '#c9a46f'], 5.2, 0.9, 0.22, { grow: 0.8 });
          this.burst(e.x, e.y, 18, 'spark', ['#fde047', '#fff7cc'], 6, 0.5, 0.06, { vz: 3, gravity: 9 });
          this.decals.push({ x: e.x, y: e.y, r: e.r * 0.6, kind: 'crack', life: 2.5, max: 2.5, seed: e.id });
          this.addShake(7);
          break;
        case 'colossus_quake':
          this.burst(e.x, e.y, 46, 'dust', ['#d9bf93', '#b8956a', '#8b6b45'], 7.5, 1.1, 0.3, { grow: 1 });
          this.burst(e.x, e.y, 22, 'debris', ['#7c5a3a', '#a07a52', '#5a3f26'], 6, 1.0, 0.12, { vz: 5, gravity: 14 });
          this.burst(e.x, e.y, 14, 'spark', ['#fbbf24', '#fff7cc'], 6, 0.45, 0.06, { vz: 2.5, gravity: 8 });
          this.decals.push({ x: e.x, y: e.y, r: e.r, kind: 'crack', life: 3.2, max: 3.2, seed: e.id });
          this.addShake(11);
          this.flash = Math.max(this.flash, 0.12);
          this.flashColor = '255,220,150';
          break;
        case 'colossus_smash':
          this.burst(e.x, e.y, 12, 'dust', ['#d9bf93', '#b8956a'], 3.5, 0.6, 0.18, { grow: 0.6 });
          this.addShake(3.5);
          break;
        case 'testudo':
          this.burst(e.x, e.y, 24, 'glint', ['#fde047', '#fef3c7'], 3.5, 0.9, 0.08, { vz: 1.5 });
          this.floatText(e.x, e.y - 1.6, 'TESTUDO!', '#fde047', 1.1, 1.3);
          break;
        case 'cleave':
          this.burst(e.x, e.y, 6, 'spark', ['#f8fafc', '#fde68a'], 4, 0.3, 0.05, { vz: 1.5, gravity: 6 });
          break;
        case 'charge_hit':
          this.burst(e.x, e.y, 16, 'spark', ['#fde047', '#fb923c', '#fff7cc'], 5.5, 0.45, 0.06, { vz: 2.5, gravity: 8 });
          this.addShake(3);
          break;
        case 'pilum_hit':
          this.burst(e.x, e.y, 24, 'dust', ['#d6b98c', '#a98863'], 4.2, 0.8, 0.18, { grow: 0.5 });
          this.decals.push({ x: e.x, y: e.y, r: e.r, kind: 'pila', life: 2.2, max: 2.2, seed: e.id });
          this.addShake(3);
          break;
        case 'greek_fire_hit':
          this.burst(e.x, e.y, 30, 'ember', ['#34d399', '#a7f3d0', '#fb923c', '#fde047'], 5, 1.0, 0.1, { vz: 3.2, gravity: -0.5 });
          this.burst(e.x, e.y, 16, 'smoke', ['#334155', '#475569'], 1.6, 1.6, 0.35, { vz: 1.4, grow: 1.4 });
          this.decals.push({ x: e.x, y: e.y, r: e.r * 0.85, kind: 'greenfire', life: 2.6, max: 2.6, seed: e.id });
          this.addShake(6);
          break;
        case 'lightning_hit':
          this.burst(e.x, e.y, 26, 'spark', ['#e0f2fe', '#7dd3fc', '#ffffff'], 7, 0.5, 0.06, { vz: 3, gravity: 8 });
          this.decals.push({ x: e.x, y: e.y, r: e.r * 0.6, kind: 'scorch', life: 2, max: 2, seed: e.id });
          this.addShake(5);
          this.flash = Math.max(this.flash, 0.22);
          this.flashColor = '200,235,255';
          break;
        case 'boulder_hit':
          this.burst(e.x, e.y, 18, 'dust', ['#cdb08a', '#9c7f5c'], 4, 0.8, 0.2, { grow: 0.7 });
          this.burst(e.x, e.y, 12, 'debris', ['#57534e', '#78716c'], 4.5, 0.8, 0.09, { vz: 4, gravity: 13 });
          this.burst(e.x, e.y, 10, 'ember', ['#fb923c', '#fde047'], 3, 0.7, 0.06, { vz: 2 });
          this.decals.push({ x: e.x, y: e.y, r: e.r * 0.55, kind: 'scorch', life: 1.8, max: 1.8, seed: e.id });
          this.addShake(3.5);
          break;
        case 'fire_hit':
          this.burst(e.x, e.y, 14, 'ember', ['#fb7185', '#fda4af', '#fde047'], 3.5, 0.7, 0.07, { vz: 2.2 });
          break;
        case 'tower_fall':
          this.burst(e.x, e.y, 50, 'debris', ['#cdb48f', '#a08460', '#7a6248', '#e8d8bb'], 7, 1.4, 0.16, { vz: 7, gravity: 14 });
          this.burst(e.x, e.y, 40, 'smoke', ['#57534e', '#78716c', '#a8a29e'], 3, 2.2, 0.45, { vz: 1.5, grow: 1.6 });
          this.burst(e.x, e.y, 30, 'ember', ['#fb923c', '#fde047', '#f97316'], 5, 1.2, 0.07, { vz: 4, gravity: 2 });
          this.floatText(e.x, e.y - 1.8, '👑 +1', '#fde047', 1.6, 1.8);
          this.decals.push({ x: e.x, y: e.y, r: 2.2, kind: 'scorch', life: 6, max: 6, seed: e.id });
          this.addShake(14);
          this.flash = Math.max(this.flash, 0.3);
          this.flashColor = '255,200,140';
          break;
        default:
          break;
      }
    }
    if (this.seen.size > 4000) {
      const keep = new Set(effects.map((e) => e.id));
      this.seen = keep;
    }
  }

  update(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.vz -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.z < 0) {
        p.z = 0;
        if (p.kind === 'debris' || p.kind === 'spark') {
          p.vz = -p.vz * 0.35;
          p.vx *= 0.6;
          p.vy *= 0.6;
        } else p.vz = 0;
      }
      p.size += p.grow * dt * 0.3;
      p.rot += p.vrot * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const d of this.decals) d.life -= dt;
    this.decals = this.decals.filter((d) => d.life > 0);
    for (const f of this.floaters) {
      f.life -= dt;
      f.y -= dt * 0.9;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    this.shake *= Math.exp(-dt * 7);
    if (this.shake < 0.05) this.shake = 0;
    this.flash = Math.max(0, this.flash - dt * 1.4);
  }

  drawDecals(ctx: CanvasRenderingContext2D, sx: ToScreen, sy: ToScreen, tile: number, t: number): void {
    for (const d of this.decals) {
      const a = clamp01(d.life / Math.min(1, d.max * 0.5));
      const x = sx(d.x);
      const y = sy(d.y);
      const r = d.r * tile;
      const rnd = mulberry32(d.seed);
      ctx.save();
      ctx.globalAlpha = a;
      if (d.kind === 'scorch' || d.kind === 'greenfire') {
        const g = ctx.createRadialGradient(x, y, 1, x, y, r);
        g.addColorStop(0, 'rgba(25,15,8,0.55)');
        g.addColorStop(1, 'rgba(25,15,8,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        if (d.kind === 'greenfire') {
          for (let i = 0; i < 9; i++) {
            const fx = x + (rnd() - 0.5) * r * 1.4;
            const fy = y + (rnd() - 0.5) * r * 0.9;
            const h = tile * (0.25 + 0.2 * Math.sin(t * 12 + i));
            const fg = ctx.createLinearGradient(0, fy, 0, fy - h);
            fg.addColorStop(0, 'rgba(167,243,208,0.9)');
            fg.addColorStop(0.5, 'rgba(16,185,129,0.7)');
            fg.addColorStop(1, 'rgba(16,185,129,0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.moveTo(fx - tile * 0.1, fy);
            ctx.quadraticCurveTo(fx, fy - h * 1.3, fx + tile * 0.1, fy);
            ctx.fill();
          }
        }
      } else if (d.kind === 'crack') {
        ctx.strokeStyle = 'rgba(40,25,12,0.7)';
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 9; i++) {
          let cx = x;
          let cy = y;
          const ang = (i / 9) * Math.PI * 2 + rnd() * 0.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (let k = 1; k <= 4; k++) {
            const rr = (r * k) / 4;
            cx = x + Math.cos(ang + (rnd() - 0.5) * 0.5) * rr;
            cy = y + Math.sin(ang + (rnd() - 0.5) * 0.5) * rr * 0.7;
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
        }
      } else if (d.kind === 'pila') {
        for (let i = 0; i < 14; i++) {
          const px = x + (rnd() - 0.5) * r * 1.6;
          const py = y + (rnd() - 0.5) * r * 1.1;
          ctx.strokeStyle = '#6b4423';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + tile * 0.12, py - tile * 0.45);
          ctx.stroke();
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(px - 1, py - 1, 3, 2);
        }
      }
      ctx.restore();
    }
  }

  drawParticles(ctx: CanvasRenderingContext2D, sx: ToScreen, sy: ToScreen, tile: number): void {
    for (const p of this.particles) {
      const a = clamp01(p.life / p.max);
      const x = sx(p.x);
      const y = sy(p.y) - p.z * tile;
      const r = Math.max(0.6, p.size * tile);
      switch (p.kind) {
        case 'dust':
        case 'smoke':
          ctx.fillStyle = rgba(p.color, (p.kind === 'smoke' ? 0.45 : 0.55) * a);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'spark':
        case 'glint': {
          ctx.strokeStyle = rgba(p.color, a);
          ctx.lineWidth = Math.max(1, r * 0.8);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - p.vx * tile * 0.03, y - p.vy * tile * 0.03 + p.vz * tile * 0.03);
          ctx.stroke();
          if (p.kind === 'glint') {
            ctx.fillStyle = rgba(p.color, a);
            ctx.fillRect(x - r * 0.5, y - r * 0.5, r, r);
          }
          break;
        }
        case 'ember': {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
          g.addColorStop(0, rgba('#fff7cc', a));
          g.addColorStop(0.4, rgba(p.color, a * 0.8));
          g.addColorStop(1, rgba(p.color, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'debris':
        case 'shard':
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = Math.min(1, a * 2);
          ctx.fillStyle = p.color;
          ctx.fillRect(-r, -r * 0.7, r * 2, r * 1.4);
          ctx.restore();
          break;
        case 'leaf':
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = a;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, r, r * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
      }
    }
  }

  drawFloaters(ctx: CanvasRenderingContext2D, sx: ToScreen, sy: ToScreen, tile: number): void {
    for (const f of this.floaters) {
      const a = clamp01(f.life / (f.max * 0.6));
      const pop = 1 + Math.max(0, (f.life - f.max + 0.2) / 0.2) * 0.5;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `900 ${Math.round(tile * 0.55 * f.size * pop)}px Cinzel, Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20,10,4,0.85)';
      ctx.strokeText(f.text, sx(f.x), sy(f.y));
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sx(f.x), sy(f.y));
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- projectiles

  /** Record trail points & emit trail particles; call once per frame per projectile. */
  trackProjectiles(projectiles: ProjectileSnap[], dt: number): void {
    const alive = new Set<number>();
    for (const pr of projectiles) {
      alive.add(pr.id);
      let tr = this.trails.get(pr.id);
      if (!tr) {
        tr = [];
        this.trails.set(pr.id, tr);
      }
      const z = projHeight(pr);
      tr.push({ x: pr.x, y: pr.y, z });
      if (tr.length > 10) tr.shift();
      const rate = dt * 60;
      if (pr.kind === 'boulder' && Math.random() < 0.6 * rate) {
        this.emit({ x: pr.x, y: pr.y, z, kind: 'smoke', color: '#57534e', size: 0.14, grow: 0.8, life: 0.7, max: 0.7, vz: 0.4 });
      }
      if ((pr.kind === 'fire' || pr.kind === 'fire_arrow' || pr.kind === 'boulder') && Math.random() < 0.7 * rate) {
        this.emit({ x: pr.x, y: pr.y, z, kind: 'ember', color: pr.kind === 'fire' ? '#fb7185' : '#fb923c', size: 0.05, life: 0.35, max: 0.35, vz: 0.6 });
      }
      if (pr.kind === 'greek_fire' && Math.random() < 0.9 * rate) {
        this.emit({ x: pr.x, y: pr.y, z, kind: 'ember', color: '#34d399', size: 0.07, life: 0.45, max: 0.45, vz: 0.4 });
      }
    }
    for (const id of this.trails.keys()) if (!alive.has(id)) this.trails.delete(id);
  }

  drawProjectile(ctx: CanvasRenderingContext2D, pr: ProjectileSnap, sx: ToScreen, sy: ToScreen, tile: number, friendly: boolean, t: number): void {
    const z = projHeight(pr);
    const px = sx(pr.x);
    const py = sy(pr.y) - z * tile;
    const tx = sx(pr.tx);
    const ty = sy(pr.ty);
    ctx.save();

    // Landing marker for spells & lobbed shots
    if (pr.r > 0 && (pr.kind === 'greek_fire' || pr.kind === 'pilum' || pr.kind === 'lightning' || pr.kind === 'boulder')) {
      const col = pr.kind === 'greek_fire' ? '#10b981' : pr.kind === 'lightning' ? '#38bdf8' : pr.kind === 'boulder' ? '#fb923c' : '#ef4444';
      ctx.strokeStyle = rgba(col, 0.75);
      ctx.fillStyle = rgba(col, 0.12 + 0.08 * Math.sin(t * 14));
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(tx, ty, pr.r * tile, pr.r * tile * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // shadow for lobbed projectiles
    if (z > 0.6 && pr.kind !== 'lightning' && pr.kind !== 'pilum') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(px, sy(pr.y), tile * 0.22, tile * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // trail
    const tr = this.trails.get(pr.id);
    if (tr && tr.length > 1 && pr.kind !== 'pilum' && pr.kind !== 'lightning') {
      const col =
        pr.kind === 'greek_fire' ? '#34d399' : pr.kind === 'fire' ? '#fb7185' : pr.kind === 'fire_arrow' || pr.kind === 'boulder' ? '#fb923c' : pr.kind === 'bolt' ? '#fde047' : friendly ? '#bfdbfe' : '#fecaca';
      for (let i = 1; i < tr.length; i++) {
        const k = i / tr.length;
        ctx.strokeStyle = rgba(col, k * 0.6);
        ctx.lineWidth = Math.max(1, tile * 0.12 * k);
        ctx.beginPath();
        ctx.moveTo(sx(tr[i - 1].x), sy(tr[i - 1].y) - tr[i - 1].z * tile);
        ctx.lineTo(sx(tr[i].x), sy(tr[i].y) - tr[i].z * tile);
        ctx.stroke();
      }
    }

    switch (pr.kind) {
      case 'greek_fire': {
        ctx.translate(px, py);
        ctx.rotate(t * 10);
        const g = ctx.createRadialGradient(0, 0, 1, 0, 0, tile * 0.6);
        g.addColorStop(0, 'rgba(236,253,245,0.9)');
        g.addColorStop(0.4, 'rgba(16,185,129,0.6)');
        g.addColorStop(1, 'rgba(16,185,129,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, tile * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.ellipse(0, 0, tile * 0.16, tile * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(-tile * 0.06, -tile * 0.34, tile * 0.12, tile * 0.12);
        break;
      }
      case 'boulder': {
        ctx.translate(px, py);
        ctx.rotate(t * 8);
        const g = ctx.createRadialGradient(-tile * 0.08, -tile * 0.08, 1, 0, 0, tile * 0.32);
        g.addColorStop(0, '#a8a29e');
        g.addColorStop(1, '#44403c');
        ctx.fillStyle = g;
        ctx.beginPath();
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          const rr = tile * (0.26 + (k % 2) * 0.05);
          if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(251,146,60,0.9)';
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
      }
      case 'pilum': {
        // A rain of javelins dropping onto the target zone
        const rnd = mulberry32(pr.id);
        const fall = clamp01(pr.p);
        for (let i = 0; i < 16; i++) {
          const ox = (rnd() - 0.5) * pr.r * 1.6 * tile;
          const oy = (rnd() - 0.5) * pr.r * 1.1 * tile;
          const delay = rnd() * 0.35;
          const k = clamp01((fall - delay) / (1 - delay));
          if (k <= 0) continue;
          const h = (1 - k) * tile * 7;
          const jx = tx + ox - (1 - k) * tile * 1.2;
          const jy = ty + oy - h;
          ctx.strokeStyle = '#7a4a1c';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(jx, jy);
          ctx.lineTo(jx - tile * 0.18, jy - tile * 0.7);
          ctx.stroke();
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(jx + tile * 0.04, jy + tile * 0.12);
          ctx.lineTo(jx - tile * 0.04, jy - tile * 0.02);
          ctx.lineTo(jx + tile * 0.05, jy - tile * 0.02);
          ctx.fill();
        }
        break;
      }
      case 'lightning': {
        // Gathering storm glow above the target before the strike
        const k = clamp01(pr.p);
        const g = ctx.createRadialGradient(tx, ty - tile * 2, 1, tx, ty - tile * 2, tile * (1 + k * 1.5));
        g.addColorStop(0, `rgba(224,242,254,${0.5 + k * 0.4})`);
        g.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(tx, ty - tile * 2, tile * (1 + k * 1.5), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'fire': {
        const g = ctx.createRadialGradient(px, py, 1, px, py, tile * 0.42);
        g.addColorStop(0, '#fff7cc');
        g.addColorStop(0.45, '#fb7185');
        g.addColorStop(1, 'rgba(251,113,133,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, tile * 0.42, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      default: {
        // arrows, fire arrows, ballista / citadel bolts, tower shots
        const dx = tx - px;
        const dy = ty - tile * 0.5 - py;
        const ang = Math.atan2(dy, dx);
        ctx.translate(px, py);
        ctx.rotate(ang);
        const len = pr.kind === 'bolt' ? tile * 0.75 : tile * 0.55;
        ctx.strokeStyle = '#7a4a1c';
        ctx.lineWidth = pr.kind === 'bolt' ? 2.6 : 1.6;
        ctx.beginPath();
        ctx.moveTo(-len / 2, 0);
        ctx.lineTo(len / 2, 0);
        ctx.stroke();
        ctx.fillStyle = pr.kind === 'bolt' ? '#fde047' : '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(len / 2 + tile * 0.12, 0);
        ctx.lineTo(len / 2 - tile * 0.02, -tile * 0.06);
        ctx.lineTo(len / 2 - tile * 0.02, tile * 0.06);
        ctx.fill();
        ctx.fillStyle = friendly ? '#93c5fd' : '#fca5a5';
        ctx.fillRect(-len / 2, -tile * 0.06, tile * 0.12, tile * 0.12);
        if (pr.kind === 'fire_arrow') {
          const g = ctx.createRadialGradient(len / 2, 0, 0, len / 2, 0, tile * 0.25);
          g.addColorStop(0, '#fff7cc');
          g.addColorStop(0.5, '#fb923c');
          g.addColorStop(1, 'rgba(251,146,60,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(len / 2, 0, tile * 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}

/** Visual height (in tiles) of a projectile above the ground along its flight. */
export function projHeight(pr: Pick<ProjectileSnap, 'kind' | 'p'>): number {
  const p = clamp01(pr.p);
  const arc = Math.sin(p * Math.PI);
  switch (pr.kind) {
    case 'boulder':
      return 0.6 + arc * 2.6;
    case 'greek_fire':
      return 1.0 * (1 - p) + arc * 3;
    case 'tower':
    case 'bolt':
      return 1.0 * (1 - p) + 0.45 * p + arc * 0.35;
    case 'pilum':
    case 'lightning':
      return 0;
    default:
      return 0.55 + arc * 0.5;
  }
}

// ---------------------------------------------------------------- snapshot effect visuals

export function drawEffect(ctx: CanvasRenderingContext2D, fx: EffectSnap, x: number, y: number, tile: number, friendly: boolean, t: number) {
  const maxTtl =
    fx.kind === 'tower_fall' ? 1.0 : fx.kind === 'caesar_slam' ? 0.65 : fx.kind === 'colossus_quake' ? 0.7 : fx.kind === 'evolve' ? 0.9 : fx.kind === 'testudo' ? 0.8 : fx.kind === 'spawn' ? 0.45 : fx.kind === 'cleave' || fx.kind === 'charge_hit' || fx.kind === 'colossus_smash' ? 0.35 : 0.6;
  const alpha = clamp01(fx.ttl / maxTtl);
  const prog = 1 - alpha;
  const R = fx.r * tile;
  const team = teamColors(friendly);
  ctx.save();
  ctx.globalAlpha = alpha;
  switch (fx.kind) {
    case 'caesar_slam':
    case 'colossus_quake':
    case 'testudo': {
      const col = fx.kind === 'colossus_quake' ? '#f59e0b' : fx.kind === 'testudo' ? '#fde047' : '#fde047';
      const rr = R * (0.25 + prog * 0.9);
      const g = ctx.createRadialGradient(x, y, rr * 0.3, x, y, rr);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(0.75, rgba(col, 0.25));
      g.addColorStop(1, rgba(col, 0.6));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba('#fff7cc', 0.9);
      ctx.lineWidth = Math.max(2, tile * 0.14 * alpha);
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (fx.kind === 'colossus_quake') {
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgba('#fbbf24', 0.7);
        ctx.beginPath();
        ctx.ellipse(x, y, rr * 0.6, rr * 0.43, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'evolve': {
      const h = tile * 3.2;
      const g = ctx.createLinearGradient(0, y - h, 0, y);
      g.addColorStop(0, 'rgba(240,171,252,0)');
      g.addColorStop(1, 'rgba(232,121,249,0.6)');
      ctx.fillStyle = g;
      ctx.fillRect(x - tile * 0.7 * (1 - prog * 0.5), y - h, tile * 1.4 * (1 - prog * 0.5), h);
      ctx.strokeStyle = '#f0abfc';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const a = t * 4 + (i / 8) * Math.PI * 2;
        const rr = R * (0.5 + prog * 0.5);
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.6, 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'spawn': {
      const h = tile * 2.6;
      const g = ctx.createLinearGradient(0, y - h, 0, y);
      g.addColorStop(0, rgba(team.light, 0));
      g.addColorStop(1, rgba(team.light, 0.45));
      ctx.fillStyle = g;
      ctx.fillRect(x - tile * 0.55, y - h, tile * 1.1, h);
      ctx.strokeStyle = rgba(team.light, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, R * (0.4 + prog * 0.6), R * (0.4 + prog * 0.6) * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'greek_fire_hit': {
      const rr = R * (0.4 + prog * 0.8);
      const g = ctx.createRadialGradient(x, y - tile * 0.3, 2, x, y, rr);
      g.addColorStop(0, '#ecfdf5');
      g.addColorStop(0.35, 'rgba(16,185,129,0.85)');
      g.addColorStop(0.7, 'rgba(249,115,22,0.5)');
      g.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y - tile * 0.2, rr, rr * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'lightning_hit': {
      const rnd = mulberry32(fx.id + Math.floor(t * 30));
      ctx.strokeStyle = '#f0f9ff';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 14;
      for (let b = 0; b < 2; b++) {
        ctx.lineWidth = b === 0 ? 4 : 1.8;
        let cx = x + (rnd() - 0.5) * tile;
        let cy = y - tile * 9;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        const steps = 8;
        for (let k = 1; k <= steps; k++) {
          cx = x + (rnd() - 0.5) * tile * 0.9 * (1 - k / steps);
          cy = y - tile * 9 + (tile * 9 * k) / steps;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(186,230,253,0.4)';
      ctx.beginPath();
      ctx.ellipse(x, y, R * (0.5 + prog * 0.5), R * 0.36 * (1 + prog), 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'tower_fall': {
      const rr = R * (0.3 + prog * 0.9);
      const g = ctx.createRadialGradient(x, y - tile, 4, x, y - tile * 0.6, rr);
      g.addColorStop(0, '#fff7ed');
      g.addColorStop(0.35, 'rgba(251,146,60,0.9)');
      g.addColorStop(0.7, 'rgba(194,65,12,0.45)');
      g.addColorStop(1, 'rgba(120,53,15,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y - tile * 0.6, rr, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'cleave': {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(2, tile * 0.18 * alpha);
      const a0 = prog * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(x, y - tile * 0.3, R * 0.8, R * 0.55, 0, a0, a0 + Math.PI * 1.2);
      ctx.stroke();
      break;
    }
    case 'colossus_smash':
    case 'charge_hit':
    case 'boulder_hit':
    case 'pilum_hit':
    case 'fire_hit': {
      const col = fx.kind === 'fire_hit' ? '#fb7185' : fx.kind === 'boulder_hit' ? '#fb923c' : '#fde047';
      ctx.strokeStyle = rgba(col, 0.9);
      ctx.lineWidth = 2.4;
      const rr = R * (0.3 + prog * 0.7);
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    default:
      break;
  }
  ctx.restore();
}
