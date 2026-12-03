import type { ArenaId, TowerSnap, UnitSnap } from '../engine/types';
import { clamp01, darken, lighten, mix, mulberry32, rgba, teamColors, type TeamColors } from './util';

/** Per-unit animation memory kept by the renderer between frames. */
export interface UnitAnim {
  walk: number;
  moving: boolean;
  flash: number;
}

type Helmet = 'galea' | 'crest' | 'hood' | 'murmillo' | 'laurel' | 'veil' | 'hair' | 'raven' | 'titan' | 'statue';
type Shield = 'scutum' | 'round' | 'tower' | null;
type Weapon = 'gladius' | 'bow' | 'club' | 'flame' | 'blade' | 'hammer' | 'spear';

interface HumanoidCfg {
  scale: number;
  skin: string;
  tunic: string | 'team';
  armor: string | null;
  helmet: Helmet;
  plume: string | 'team' | null;
  shield: Shield;
  weapon: Weapon;
  cape: string | 'team' | null;
  metal?: boolean;
}

const HUMANOIDS: Record<string, HumanoidCfg> = {
  legionaries: { scale: 0.78, skin: '#e0a77f', tunic: 'team', armor: '#b8c2cc', helmet: 'galea', plume: 'team', shield: 'scutum', weapon: 'gladius', cape: null },
  velites: { scale: 0.74, skin: '#e3b08a', tunic: '#5b6b3a', armor: null, helmet: 'hood', plume: null, shield: null, weapon: 'bow', cape: 'team' },
  centurion: { scale: 0.92, skin: '#d9a07a', tunic: 'team', armor: '#e0b54a', helmet: 'crest', plume: 'team', shield: 'round', weapon: 'gladius', cape: 'team' },
  gladiator: { scale: 0.95, skin: '#c98d62', tunic: '#7a4a24', armor: null, helmet: 'murmillo', plume: 'team', shield: 'round', weapon: 'blade', cape: null },
  vesta_priestess: { scale: 0.86, skin: '#efc3a0', tunic: '#f6efe2', armor: null, helmet: 'veil', plume: null, shield: null, weapon: 'flame', cape: 'team' },
  plebeian_mob: { scale: 0.64, skin: '#d29a70', tunic: '#8a6a48', armor: null, helmet: 'hair', plume: null, shield: null, weapon: 'club', cape: 'team' },
  julius_caesar: { scale: 1.1, skin: '#e8b48c', tunic: '#6b21a8', armor: '#f2c94c', helmet: 'laurel', plume: null, shield: null, weapon: 'gladius', cape: '#7e22ce' },
  praetorian_titan: { scale: 1.32, skin: '#d9a07a', tunic: 'team', armor: '#eab308', helmet: 'titan', plume: '#9333ea', shield: 'tower', weapon: 'spear', cape: 'team' },
  legatus_corvinus: { scale: 1.04, skin: '#dca37c', tunic: '#1f2937', armor: '#6b7280', helmet: 'raven', plume: '#111827', shield: 'scutum', weapon: 'gladius', cape: '#4d7c0f' },
  bronze_colossus: { scale: 1.78, skin: '#b87333', tunic: '#8a5a2b', armor: '#c98a3d', helmet: 'statue', plume: 'team', shield: null, weapon: 'hammer', cape: 'team', metal: true },
};

export const UNIT_SCALE: Record<string, number> = {
  war_elephant: 1.55,
  equites_chariot: 1.15,
  aquila_eagles: 0.8,
  onager_catapult: 1.1,
  scorpio_ballista: 1.1,
};

/** Global sprite magnification relative to the 1-tile simulation grid. */
export const SPRITE_K = 1.5;

/** Scene lighting for cast shadows (set per frame by the atmosphere pass). */
export const SUN = {
  /** Shadow offset in shadow-radius units (screen space). */
  dx: 0.12,
  dy: 0.04,
  /** Elongation of the shadow along its angle. */
  stretch: 1,
  angle: 0,
  alpha: 1,
};

export function setSun(dx: number, dy: number, stretch: number, alpha: number): void {
  SUN.dx = dx;
  SUN.dy = dy;
  SUN.stretch = stretch;
  SUN.alpha = alpha;
  SUN.angle = Math.atan2(dy, dx || 0.0001) * (stretch > 1.05 ? 1 : 0);
}

export function unitScale(card: string): number {
  return HUMANOIDS[card]?.scale ?? UNIT_SCALE[card] ?? 0.8;
}

interface Pal {
  team: TeamColors;
  f: number;
  c: (hex: string) => string;
}

function palette(friendly: boolean, flash: number, evo: boolean): Pal {
  const team = teamColors(friendly);
  const f = clamp01(flash);
  const c = (hex: string) => (f > 0 ? mix(hex, '#ffffff', f * 0.85) : hex);
  if (evo) team.trim = '#f5d0fe';
  return { team, f, c };
}

// ------------------------------------------------------------------ units

export function drawUnit(
  ctx: CanvasRenderingContext2D,
  u: UnitSnap,
  x: number,
  y: number,
  tile: number,
  t: number,
  friendly: boolean,
  flip: boolean,
  anim: UnitAnim,
  ghost = false,
) {
  const evo = !!u.evo;
  const pal = palette(friendly, anim.flash, evo);
  const sdy = flip ? -u.dy : u.dy;
  const facing = u.dx < -0.05 ? -1 : u.dx > 0.05 ? 1 : friendly ? 1 : -1;
  const back = sdy < -0.45;
  const scale = unitScale(u.card);

  // Deploy drop-in from the sky
  const dropK = u.dep > 0 ? clamp01((u.dep - 0.5) / 0.35) : 0;
  const jumpLift = u.jmp && u.jmp > 0 ? Math.sin(u.jmp * Math.PI) * tile * 2.4 : 0;
  const flyLift = u.fly ? tile * 0.9 + Math.sin(t * 6 + u.id) * tile * 0.08 : 0;
  const lift = dropK * dropK * tile * 3 + jumpLift + flyLift;
  const alpha = ghost ? 0.55 : u.dep > 0 ? 0.55 + 0.45 * (1 - dropK) : 1;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Ground shadow (shrinks while airborne)
  const shR = tile * 0.36 * SPRITE_K * scale * (u.card === 'war_elephant' || u.card === 'equites_chariot' ? 1.35 : 1);
  const shK = 1 / (1 + lift / (tile * 2.2));
  ctx.fillStyle = `rgba(0,0,0,${(0.32 * shK + 0.06) * SUN.alpha})`;
  ctx.beginPath();
  {
    const st = 1 + (SUN.stretch - 1) * shK;
    const sl = shR * shK * st;
    ctx.ellipse(
      x + shR * SUN.dx * st * (1 + lift / tile),
      y + tile * 0.05 + shR * SUN.dy * st,
      sl,
      shR * 0.42 * shK,
      SUN.angle,
      0,
      Math.PI * 2,
    );
  }
  ctx.fill();

  // Evolution aura
  if (evo && !ghost) {
    const ar = tile * 0.75 * SPRITE_K * scale;
    const g = ctx.createRadialGradient(x, y, 1, x, y, ar);
    g.addColorStop(0, 'rgba(232,121,249,0.45)');
    g.addColorStop(1, 'rgba(232,121,249,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, ar, ar * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Team ring at the feet
  ctx.strokeStyle = rgba(pal.team.main, 0.75);
  ctx.lineWidth = Math.max(1.2, tile * 0.07);
  ctx.beginPath();
  ctx.ellipse(x, y + tile * 0.03, shR * 0.9, shR * 0.38, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Deploy clock
  if (u.dep > 0 && !ghost) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y, shR * 1.15, shR * 0.5, 0, -Math.PI / 2, -Math.PI / 2 + (1 - u.dep / 0.85) * Math.PI * 2);
    ctx.stroke();
  }

  // Charge streaks (chariot)
  if (u.chg) {
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.7)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * tile * 0.16;
      ctx.beginPath();
      ctx.moveTo(x - u.dx * tile * 0.5 + off, y - sdy * tile * 0.5 - tile * 0.4);
      ctx.lineTo(x - u.dx * tile * 1.6 + off, y - sdy * tile * 1.6 - tile * 0.4);
      ctx.stroke();
    }
  }

  ctx.translate(x, y - lift);
  const bob = anim.moving ? Math.abs(Math.sin(anim.walk * 2)) * tile * 0.05 : Math.sin(t * 2.4 + u.id) * tile * 0.012;
  ctx.translate(0, -bob);
  ctx.scale(SPRITE_K, SPRITE_K);
  const swing = u.atk > 0 ? Math.sin((1 - u.atk / 0.28) * Math.PI) : 0;

  const hcfg = HUMANOIDS[u.card];
  if (hcfg) {
    drawHumanoid(ctx, hcfg, tile, t, pal, facing, back, anim, swing, u, evo);
  } else {
    switch (u.card) {
      case 'war_elephant':
        drawElephant(ctx, tile, t, pal, facing, anim, swing);
        break;
      case 'equites_chariot':
        drawChariot(ctx, tile, t, pal, facing, anim, !!u.chg);
        break;
      case 'aquila_eagles':
        drawEagle(ctx, tile, t, pal, u.id);
        break;
      case 'onager_catapult':
        drawOnager(ctx, tile, pal, facing, anim, swing);
        break;
      case 'scorpio_ballista':
        drawBallista(ctx, tile, pal, u.dx, sdy, swing);
        break;
      default:
        drawHumanoid(ctx, HUMANOIDS.legionaries, tile, t, pal, facing, back, anim, swing, u, evo);
    }
  }

  // Testudo shield dome (champion ability)
  if (u.shd && u.shd > 0) {
    const r = tile * 0.85 * scale;
    ctx.save();
    ctx.globalAlpha = alpha * (0.55 + 0.25 * Math.sin(t * 8));
    const dg = ctx.createRadialGradient(0, -r * 0.6, r * 0.2, 0, -r * 0.6, r * 1.1);
    dg.addColorStop(0, 'rgba(253,230,138,0.05)');
    dg.addColorStop(1, 'rgba(250,204,21,0.45)');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.6, r, r * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = t * 1.6 + (i / 6) * Math.PI * 2;
      const sx = Math.cos(a) * r * 0.95;
      const sy = -r * 0.6 + Math.sin(a) * r * 0.45;
      ctx.fillStyle = pal.team.main;
      ctx.fillRect(sx - tile * 0.12, sy - tile * 0.16, tile * 0.24, tile * 0.32);
      ctx.strokeRect(sx - tile * 0.12, sy - tile * 0.16, tile * 0.24, tile * 0.32);
    }
    ctx.restore();
  }

  // Stun sparks
  if (u.stun > 0) {
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.6;
    const hy = -tile * 1.2 * scale;
    for (let i = 0; i < 3; i++) {
      const a = t * 9 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * tile * 0.35;
      const sy = hy + Math.sin(a) * tile * 0.1;
      ctx.beginPath();
      ctx.moveTo(sx - 3, sy - 3);
      ctx.lineTo(sx + 1, sy);
      ctx.lineTo(sx - 1, sy + 1);
      ctx.lineTo(sx + 3, sy + 4);
      ctx.stroke();
    }
  }

  // Evolution sparkles
  if (evo && !ghost) {
    for (let i = 0; i < 3; i++) {
      const a = t * 2.5 + i * 2.1 + u.id;
      ctx.fillStyle = i % 2 ? '#f5d0fe' : '#fde68a';
      const sx = Math.cos(a) * tile * 0.45 * scale;
      const sy = -tile * 0.6 * scale + Math.sin(a * 1.3) * tile * 0.45 * scale;
      ctx.fillRect(sx - 1, sy - 1, 2.2, 2.2);
    }
  }

  ctx.restore();

  // Health bar
  if (!ghost && u.dep <= 0 && (u.hp < u.maxHp || scale >= 1.1 || u.bld)) {
    const bw = Math.max(tile * 1.1, tile * 1.0 * scale);
    const bh = Math.max(3, tile * 0.13);
    const top = y - lift - tile * (u.fly ? 1.05 : 1.25) * SPRITE_K * scale - bh - 2;
    const pct = clamp01(u.hp / u.maxHp);
    ctx.fillStyle = 'rgba(10,6,4,0.85)';
    ctx.beginPath();
    ctx.roundRect(x - bw / 2 - 1.5, top - 1.5, bw + 3, bh + 3, 3);
    ctx.fill();
    const hg = ctx.createLinearGradient(0, top, 0, top + bh);
    hg.addColorStop(0, pal.team.light);
    hg.addColorStop(1, pal.team.main);
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, top, bw * pct, bh, 2);
    ctx.fill();
    if (evo) {
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.arc(x - bw / 2 - 4, top + bh / 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawHumanoid(
  ctx: CanvasRenderingContext2D,
  cfg: HumanoidCfg,
  tile: number,
  t: number,
  pal: Pal,
  facing: number,
  back: boolean,
  anim: UnitAnim,
  swing: number,
  u: UnitSnap,
  evo: boolean,
) {
  const { c, team } = pal;
  const s = tile * 0.5 * cfg.scale;
  const tunic = cfg.tunic === 'team' ? team.main : cfg.tunic;
  const cape = cfg.cape === 'team' ? team.dark : cfg.cape;
  const plume = cfg.plume === 'team' ? team.main : cfg.plume;
  const metal = !!cfg.metal;
  const armor = cfg.armor ? (evo ? '#f2c94c' : cfg.armor) : null;
  const skin = metal ? '#b87333' : cfg.skin;
  const leg = anim.moving ? Math.sin(anim.walk * 2) : 0;
  const jumping = !!u.jmp && u.jmp > 0;

  ctx.save();
  ctx.scale(facing, 1);

  const metalFill = (x0: number, y0: number, x1: number, y1: number, base: string) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, c(lighten(base, 0.35)));
    g.addColorStop(0.5, c(base));
    g.addColorStop(1, c(darken(base, 0.35)));
    return g;
  };

  // Cape behind
  if (cape && !back) {
    ctx.fillStyle = c(darken(cape, 0.1));
    ctx.beginPath();
    ctx.moveTo(-s * 0.32, -s * 1.22);
    ctx.quadraticCurveTo(-s * 0.62 - leg * s * 0.06, -s * 0.6, -s * 0.5 - leg * s * 0.1, -s * 0.18);
    ctx.lineTo(s * 0.05, -s * 0.3);
    ctx.lineTo(s * 0.18, -s * 1.2);
    ctx.closePath();
    ctx.fill();
  }

  // Legs (sandals + greaves)
  const legW = s * (metal ? 0.22 : 0.16);
  for (const [lx, ph] of [
    [-s * 0.13, leg],
    [s * 0.13, -leg],
  ] as [number, number][]) {
    const off = ph * s * 0.2;
    const lift = jumping ? -s * 0.18 : Math.max(0, -ph) * s * 0.08;
    ctx.fillStyle = metal ? metalFill(-s, 0, s, 0, '#b87333') : c(skin);
    ctx.beginPath();
    ctx.roundRect(lx + off - legW / 2, -s * 0.6 - lift, legW, s * 0.6, legW * 0.4);
    ctx.fill();
    ctx.fillStyle = c(metal ? '#7a4a1c' : '#5b3a1e');
    ctx.fillRect(lx + off - legW * 0.6, -s * 0.08 - lift, legW * 1.3, s * 0.09);
  }

  // Tunic skirt (pteruges strips)
  ctx.fillStyle = c(tunic);
  ctx.beginPath();
  ctx.moveTo(-s * 0.36, -s * 0.95);
  ctx.lineTo(s * 0.36, -s * 0.95);
  ctx.lineTo(s * 0.42, -s * 0.5);
  ctx.lineTo(-s * 0.42, -s * 0.5);
  ctx.closePath();
  ctx.fill();
  if (cfg.helmet === 'veil') {
    // Long priestess robe to the ground
    ctx.fillStyle = c(tunic);
    ctx.beginPath();
    ctx.moveTo(-s * 0.34, -s * 1.1);
    ctx.lineTo(s * 0.34, -s * 1.1);
    ctx.lineTo(s * 0.5, -s * 0.04);
    ctx.lineTo(-s * 0.5, -s * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = c(darken(tunic, 0.15));
    ctx.lineWidth = 1;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(k * s * 0.08, -s * 0.9);
      ctx.lineTo(k * s * 0.14, -s * 0.06);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = c(darken(tunic, 0.3));
  ctx.lineWidth = 1;
  for (let k = -3; k <= 3; k++) {
    ctx.beginPath();
    ctx.moveTo(k * s * 0.11, -s * 0.82);
    ctx.lineTo(k * s * 0.125, -s * 0.5);
    ctx.stroke();
  }

  // Torso / armour
  const torsoTop = -s * 1.32;
  const torsoH = s * 0.5;
  ctx.fillStyle = armor ? metalFill(-s * 0.35, torsoTop, s * 0.35, torsoTop + torsoH, armor) : c(tunic);
  ctx.beginPath();
  ctx.roundRect(-s * 0.36, torsoTop, s * 0.72, torsoH + s * 0.06, s * 0.14);
  ctx.fill();
  if (armor) {
    ctx.strokeStyle = c(darken(armor, 0.4));
    ctx.lineWidth = 1;
    for (let k = 1; k <= 3; k++) {
      ctx.beginPath();
      ctx.moveTo(-s * 0.34, torsoTop + (torsoH * k) / 4);
      ctx.lineTo(s * 0.34, torsoTop + (torsoH * k) / 4);
      ctx.stroke();
    }
  }
  if (cfg.helmet === 'murmillo') {
    // Bare chest with leather strap
    ctx.fillStyle = c(skin);
    ctx.beginPath();
    ctx.roundRect(-s * 0.34, torsoTop, s * 0.68, torsoH, s * 0.12);
    ctx.fill();
    ctx.strokeStyle = c('#6b3f1d');
    ctx.lineWidth = s * 0.08;
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, torsoTop + s * 0.02);
    ctx.lineTo(s * 0.3, torsoTop + torsoH - s * 0.04);
    ctx.stroke();
  }
  // Belt
  ctx.fillStyle = c(metal ? '#6b3f12' : '#4a2c14');
  ctx.fillRect(-s * 0.38, -s * 0.9, s * 0.76, s * 0.1);
  ctx.fillStyle = c('#e7c15a');
  ctx.fillRect(-s * 0.06, -s * 0.9, s * 0.12, s * 0.1);

  // Off-hand / shield arm
  if (cfg.shield && !back) {
    drawShield(ctx, cfg.shield, s, pal, evo, metal);
  } else if (cfg.weapon === 'bow') {
    // bow held forward
    ctx.strokeStyle = c('#8a5a2b');
    ctx.lineWidth = Math.max(1.4, s * 0.09);
    const draw = swing * s * 0.25;
    ctx.beginPath();
    ctx.arc(s * 0.38, -s * 1.02, s * 0.5, -Math.PI / 2.1, Math.PI / 2.1);
    ctx.stroke();
    ctx.strokeStyle = c('#f3eada');
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(s * 0.38 + Math.cos(-Math.PI / 2.1) * s * 0.5, -s * 1.02 + Math.sin(-Math.PI / 2.1) * s * 0.5);
    ctx.lineTo(s * 0.3 - draw, -s * 1.02);
    ctx.lineTo(s * 0.38 + Math.cos(Math.PI / 2.1) * s * 0.5, -s * 1.02 + Math.sin(Math.PI / 2.1) * s * 0.5);
    ctx.stroke();
    if (evo) {
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(s * 0.86, -s * 1.02, s * 0.1 + Math.sin(t * 20) * s * 0.02, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Head
  const headY = -s * 1.58;
  const headR = s * 0.27;
  ctx.fillStyle = metal ? metalFill(-headR, headY - headR, headR, headY + headR, '#c98a3d') : c(skin);
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  if (!back) {
    if (metal) {
      // glowing statue eyes
      ctx.fillStyle = '#fef08a';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 6;
      ctx.fillRect(headR * 0.15, headY - headR * 0.15, headR * 0.35, headR * 0.16);
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = c('#1f130b');
      ctx.beginPath();
      ctx.arc(headR * 0.38, headY - headR * 0.08, Math.max(0.8, headR * 0.12), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = c(darken(skin, 0.35));
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(headR * 0.2, headY + headR * 0.4);
      ctx.lineTo(headR * 0.55, headY + headR * 0.38);
      ctx.stroke();
    }
  }
  drawHeadgear(ctx, cfg.helmet, headY, headR, s, pal, plume, back, t, evo);

  // Weapon arm (swings on attack)
  ctx.save();
  ctx.translate(s * 0.22, -s * 1.2);
  const raise = jumping ? -2.2 : 0;
  const ang = -0.5 + swing * 1.9 + raise;
  ctx.rotate(ang);
  ctx.fillStyle = metal ? metalFill(0, 0, s, s, '#b87333') : c(armor && cfg.helmet === 'titan' ? armor : skin);
  ctx.beginPath();
  ctx.roundRect(-s * 0.08, -s * 0.02, s * 0.16, s * 0.44, s * 0.07);
  ctx.fill();
  ctx.translate(0, s * 0.4);
  drawWeapon(ctx, cfg.weapon, s, pal, t, evo, swing);
  ctx.restore();

  // Back view: cape covers the body
  if (cape && back) {
    const cw = metal ? 0.22 : 0.4;
    ctx.fillStyle = c(cape);
    ctx.beginPath();
    ctx.moveTo(-s * cw, -s * 1.3);
    ctx.lineTo(s * cw, -s * 1.3);
    ctx.lineTo(s * (cw + 0.06) + leg * s * 0.04, -s * 0.42);
    ctx.lineTo(-s * (cw + 0.06) + leg * s * 0.04, -s * 0.42);
    ctx.closePath();
    ctx.fill();
  }
  if (back && cfg.shield) {
    ctx.save();
    ctx.translate(-s * 0.5, 0);
    drawShield(ctx, cfg.shield, s * 0.8, pal, evo, metal);
    ctx.restore();
  }
  ctx.restore();
}

function drawShield(ctx: CanvasRenderingContext2D, kind: NonNullable<Shield>, s: number, pal: Pal, evo: boolean, metal: boolean) {
  const { c, team } = pal;
  const rim = evo ? '#f0abfc' : metal ? '#e2a04a' : '#facc15';
  if (kind === 'round') {
    const g = ctx.createRadialGradient(-s * 0.4, -s * 1.0, 1, -s * 0.36, -s * 0.95, s * 0.36);
    g.addColorStop(0, c(lighten(team.main, 0.3)));
    g.addColorStop(1, c(team.dark));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(-s * 0.36, -s * 0.95, s * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c(rim);
    ctx.lineWidth = Math.max(1, s * 0.07);
    ctx.stroke();
    ctx.fillStyle = c('#e7c15a');
    ctx.beginPath();
    ctx.arc(-s * 0.36, -s * 0.95, s * 0.09, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const tall = kind === 'tower';
  const w = s * (tall ? 0.62 : 0.5);
  const h = s * (tall ? 1.3 : 0.98);
  const x0 = -s * 0.62 - w / 2;
  const y0 = -s * 1.45 + (tall ? 0 : s * 0.15);
  const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
  g.addColorStop(0, c(darken(team.main, 0.25)));
  g.addColorStop(0.5, c(team.main));
  g.addColorStop(1, c(darken(team.main, 0.35)));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x0, y0, w, h, s * 0.1);
  ctx.fill();
  ctx.strokeStyle = c(rim);
  ctx.lineWidth = Math.max(1, s * 0.07);
  ctx.stroke();
  // Boss & wings motif
  ctx.fillStyle = c('#e7c15a');
  ctx.beginPath();
  ctx.arc(x0 + w / 2, y0 + h / 2, s * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = c(rgba('#fde68a', 0.85));
  ctx.lineWidth = Math.max(0.8, s * 0.04);
  ctx.beginPath();
  ctx.moveTo(x0 + w * 0.18, y0 + h * 0.3);
  ctx.lineTo(x0 + w / 2, y0 + h * 0.45);
  ctx.lineTo(x0 + w * 0.82, y0 + h * 0.3);
  ctx.moveTo(x0 + w * 0.18, y0 + h * 0.7);
  ctx.lineTo(x0 + w / 2, y0 + h * 0.55);
  ctx.lineTo(x0 + w * 0.82, y0 + h * 0.7);
  ctx.stroke();
}

function drawHeadgear(
  ctx: CanvasRenderingContext2D,
  kind: Helmet,
  hy: number,
  r: number,
  s: number,
  pal: Pal,
  plume: string | null,
  back: boolean,
  t: number,
  evo: boolean,
) {
  const { c } = pal;
  const steel = evo ? '#f2c94c' : '#c7cfd6';
  const helm = (col: string) => {
    const g = ctx.createLinearGradient(0, hy - r * 1.2, 0, hy);
    g.addColorStop(0, c(lighten(col, 0.35)));
    g.addColorStop(1, c(darken(col, 0.2)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, hy - r * 0.05, r * 1.08, Math.PI * 1.02, Math.PI * 1.98);
    ctx.lineTo(r * 1.08, hy + r * 0.15);
    ctx.lineTo(-r * 1.08, hy + r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c(darken(col, 0.25));
    ctx.fillRect(-r * 1.15, hy + r * 0.05, r * 2.3, r * 0.16);
    if (!back) {
      ctx.fillStyle = c(col);
      ctx.fillRect(r * 0.55, hy + r * 0.1, r * 0.32, r * 0.7);
    }
  };
  switch (kind) {
    case 'galea':
      helm(steel);
      if (plume) {
        ctx.fillStyle = c(plume);
        ctx.beginPath();
        ctx.ellipse(0, hy - r * 1.18, r * 0.25, r * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'crest':
      helm(evo ? '#f2c94c' : '#d6a23c');
      if (plume) {
        ctx.fillStyle = c(plume);
        ctx.beginPath();
        ctx.ellipse(0, hy - r * 1.05, r * 1.25, r * 0.32, 0, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = c(lighten(plume, 0.4));
        ctx.lineWidth = 0.8;
        for (let k = -3; k <= 3; k++) {
          ctx.beginPath();
          ctx.moveTo(k * r * 0.3, hy - r * 1.05);
          ctx.lineTo(k * r * 0.33, hy - r * 1.3);
          ctx.stroke();
        }
      }
      break;
    case 'murmillo': {
      helm('#b7792f');
      // visor grille
      if (!back) {
        ctx.fillStyle = c('#5a3a16');
        ctx.fillRect(r * 0.1, hy - r * 0.35, r * 0.85, r * 0.55);
        ctx.strokeStyle = c('#d9a85a');
        ctx.lineWidth = 0.7;
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.moveTo(r * 0.1 + k * r * 0.22, hy - r * 0.35);
          ctx.lineTo(r * 0.1 + k * r * 0.22, hy + r * 0.2);
          ctx.stroke();
        }
      }
      ctx.fillStyle = c(plume ?? '#b91c1c');
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, hy - r * 0.9);
      ctx.quadraticCurveTo(0, hy - r * 1.9, r * 0.9, hy - r * 0.9);
      ctx.quadraticCurveTo(0, hy - r * 1.3, -r * 0.9, hy - r * 0.9);
      ctx.fill();
      break;
    }
    case 'hood':
      ctx.fillStyle = c('#6d5a45');
      ctx.beginPath();
      ctx.arc(0, hy - r * 0.05, r * 1.18, Math.PI * 0.95, Math.PI * 2.05);
      ctx.lineTo(r * 0.9, hy + r * 0.9);
      ctx.lineTo(-r * 1.1, hy + r * 0.9);
      ctx.closePath();
      ctx.fill();
      // wolf ears
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, hy - r * 0.8);
      ctx.lineTo(-r * 0.45, hy - r * 1.55);
      ctx.lineTo(-r * 0.15, hy - r * 1.0);
      ctx.moveTo(r * 0.15, hy - r * 1.0);
      ctx.lineTo(r * 0.45, hy - r * 1.55);
      ctx.lineTo(r * 0.75, hy - r * 0.8);
      ctx.fill();
      if (!back) {
        ctx.fillStyle = c(pal.team.main);
        ctx.fillRect(-r * 1.1, hy + r * 0.6, r * 2.1, r * 0.25);
      }
      break;
    case 'laurel':
      ctx.fillStyle = c('#4b3b2f');
      ctx.beginPath();
      ctx.arc(0, hy - r * 0.15, r * 0.98, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c('#facc15');
      for (let k = 0; k < 7; k++) {
        const a = Math.PI + (k / 6) * Math.PI;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * r * 0.95, hy - r * 0.15 + Math.sin(a) * r * 0.75, r * 0.22, r * 0.1, a + Math.PI / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'veil':
      ctx.fillStyle = c('#fbf6ec');
      ctx.beginPath();
      ctx.arc(0, hy - r * 0.1, r * 1.12, Math.PI * 0.9, Math.PI * 2.1);
      ctx.lineTo(r * 1.0, hy + r * 1.8);
      ctx.lineTo(-r * 1.2, hy + r * 1.8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = c(pal.team.main);
      ctx.lineWidth = Math.max(1, r * 0.2);
      ctx.beginPath();
      ctx.arc(0, hy - r * 0.1, r * 1.0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      break;
    case 'hair':
      ctx.fillStyle = c('#3b2a1c');
      ctx.beginPath();
      ctx.arc(0, hy - r * 0.2, r * 1.0, Math.PI * 0.95, Math.PI * 2.05);
      ctx.fill();
      break;
    case 'raven':
      helm('#4b5563');
      ctx.fillStyle = c('#111827');
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.ellipse(-r * 0.6 + k * r * 0.3, hy - r * 1.15 - Math.sin((k / 4) * Math.PI) * r * 0.3, r * 0.16, r * 0.55, -0.6 + k * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = c('#a3e635');
      ctx.beginPath();
      ctx.arc(0, hy - r * 0.95, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'titan':
      helm('#eab308');
      if (!back) {
        ctx.fillStyle = c('#1c1105');
        ctx.fillRect(r * 0.15, hy - r * 0.25, r * 0.8, r * 0.16);
      }
      ctx.fillStyle = c(plume ?? '#9333ea');
      ctx.beginPath();
      ctx.ellipse(0, hy - r * 1.3, r * 0.3, r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'statue': {
      helm('#c98a3d');
      // radiant bronze crown spikes
      ctx.fillStyle = c('#e2a04a');
      for (let k = 0; k < 7; k++) {
        const a = Math.PI * 1.08 + (k / 6) * Math.PI * 0.84;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.12) * r * 1.05, hy + Math.sin(a - 0.12) * r * 1.05);
        ctx.lineTo(Math.cos(a) * r * 1.75, hy + Math.sin(a) * r * 1.75);
        ctx.lineTo(Math.cos(a + 0.12) * r * 1.05, hy + Math.sin(a + 0.12) * r * 1.05);
        ctx.fill();
      }
      if (plume) {
        ctx.fillStyle = c(plume);
        ctx.fillRect(-r * 1.1, hy + r * 0.05, r * 2.2, r * 0.2);
      }
      void t;
      void s;
      break;
    }
  }
}

function drawWeapon(ctx: CanvasRenderingContext2D, kind: Weapon, s: number, pal: Pal, t: number, evo: boolean, swing: number) {
  const { c } = pal;
  switch (kind) {
    case 'gladius': {
      ctx.fillStyle = c('#7a4a1c');
      ctx.fillRect(-s * 0.05, -s * 0.04, s * 0.1, s * 0.12);
      ctx.fillStyle = c('#e7c15a');
      ctx.fillRect(-s * 0.12, s * 0.06, s * 0.24, s * 0.05);
      const g = ctx.createLinearGradient(-s * 0.06, 0, s * 0.06, 0);
      g.addColorStop(0, c('#f8fafc'));
      g.addColorStop(1, c('#94a3b8'));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-s * 0.06, s * 0.11);
      ctx.lineTo(s * 0.06, s * 0.11);
      ctx.lineTo(s * 0.04, s * 0.62);
      ctx.lineTo(0, s * 0.72);
      ctx.lineTo(-s * 0.04, s * 0.62);
      ctx.closePath();
      ctx.fill();
      if (swing > 0.2) {
        ctx.strokeStyle = `rgba(255,255,255,${swing * 0.5})`;
        ctx.lineWidth = s * 0.08;
        ctx.beginPath();
        ctx.arc(0, -s * 0.4, s * 1.05, 0.9, 2.1);
        ctx.stroke();
      }
      break;
    }
    case 'spear':
      ctx.strokeStyle = c('#7a4a1c');
      ctx.lineWidth = Math.max(1.4, s * 0.08);
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.6);
      ctx.lineTo(0, s * 1.0);
      ctx.stroke();
      ctx.fillStyle = c('#e2e8f0');
      ctx.beginPath();
      ctx.moveTo(-s * 0.08, s * 1.0);
      ctx.lineTo(s * 0.08, s * 1.0);
      ctx.lineTo(0, s * 1.3);
      ctx.closePath();
      ctx.fill();
      break;
    case 'club':
      ctx.fillStyle = c('#6b4423');
      ctx.beginPath();
      ctx.moveTo(-s * 0.05, 0);
      ctx.lineTo(s * 0.05, 0);
      ctx.lineTo(s * 0.11, s * 0.6);
      ctx.lineTo(-s * 0.11, s * 0.6);
      ctx.closePath();
      ctx.fill();
      break;
    case 'flame': {
      const r = s * (0.2 + Math.sin(t * 14) * 0.03);
      const g = ctx.createRadialGradient(0, s * 0.12, 1, 0, s * 0.12, r * 2.2);
      g.addColorStop(0, '#fff7cc');
      g.addColorStop(0.4, '#fb7185');
      g.addColorStop(1, 'rgba(251,113,133,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, s * 0.12, r * 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'blade': {
      // curved arena blade with a spin trail
      ctx.fillStyle = c(evo ? '#f0abfc' : '#e2e8f0');
      ctx.beginPath();
      ctx.moveTo(-s * 0.05, 0);
      ctx.quadraticCurveTo(s * 0.35, s * 0.4, s * 0.1, s * 0.85);
      ctx.quadraticCurveTo(s * 0.12, s * 0.4, -s * 0.05, s * 0.12);
      ctx.closePath();
      ctx.fill();
      if (swing > 0.1) {
        ctx.strokeStyle = evo ? `rgba(240,171,252,${swing * 0.7})` : `rgba(255,255,255,${swing * 0.55})`;
        ctx.lineWidth = s * 0.12;
        ctx.beginPath();
        ctx.arc(0, -s * 0.4, s * 1.25, 0, Math.PI * 1.6);
        ctx.stroke();
      }
      break;
    }
    case 'hammer': {
      ctx.fillStyle = c('#6b3f12');
      ctx.fillRect(-s * 0.05, -s * 0.1, s * 0.1, s * 0.9);
      const g = ctx.createLinearGradient(-s * 0.3, s * 0.8, s * 0.3, s * 1.1);
      g.addColorStop(0, c('#f0c27a'));
      g.addColorStop(0.5, c('#b87333'));
      g.addColorStop(1, c('#6b3f12'));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-s * 0.32, s * 0.72, s * 0.64, s * 0.38, s * 0.08);
      ctx.fill();
      ctx.strokeStyle = c('#fde68a');
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case 'bow':
    default:
      break;
  }
}

function drawElephant(ctx: CanvasRenderingContext2D, tile: number, t: number, pal: Pal, facing: number, anim: UnitAnim, swing: number) {
  const { c, team } = pal;
  const s = tile * 0.5 * 1.55;
  ctx.save();
  ctx.scale(facing, 1);
  const leg = anim.moving ? Math.sin(anim.walk * 1.4) : 0;
  // legs
  for (const [lx, ph] of [
    [-s * 0.55, leg],
    [-s * 0.25, -leg],
    [s * 0.25, leg],
    [s * 0.55, -leg],
  ] as [number, number][]) {
    ctx.fillStyle = c('#6b7280');
    ctx.beginPath();
    ctx.roundRect(lx + ph * s * 0.08 - s * 0.12, -s * 0.55, s * 0.24, s * 0.55, s * 0.08);
    ctx.fill();
    ctx.fillStyle = c('#d6d3d1');
    ctx.fillRect(lx + ph * s * 0.08 - s * 0.12, -s * 0.06, s * 0.24, s * 0.06);
  }
  // body
  const bg = ctx.createRadialGradient(-s * 0.1, -s * 1.05, s * 0.1, 0, -s * 0.85, s * 0.95);
  bg.addColorStop(0, c('#a8a29e'));
  bg.addColorStop(1, c('#57534e'));
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.85, s * 0.85, s * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  // armour blanket
  ctx.fillStyle = c(team.main);
  ctx.beginPath();
  ctx.ellipse(-s * 0.05, -s * 0.9, s * 0.62, s * 0.4, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.lineTo(s * 0.55, -s * 0.62);
  ctx.lineTo(-s * 0.65, -s * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = c('#facc15');
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // head, ear, trunk, tusk
  ctx.fillStyle = c('#78716c');
  ctx.beginPath();
  ctx.ellipse(s * 0.82, -s * 1.0, s * 0.32, s * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  const ear = Math.sin(t * 3) * s * 0.04;
  ctx.fillStyle = c('#8b8580');
  ctx.beginPath();
  ctx.ellipse(s * 0.66, -s * 0.98, s * 0.2 + ear, s * 0.3, -0.2, 0, Math.PI * 2);
  ctx.fill();
  const trunk = Math.sin(t * 2.2) * 0.25 + swing * 0.9;
  ctx.strokeStyle = c('#78716c');
  ctx.lineWidth = s * 0.14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(s * 1.05, -s * 0.95);
  ctx.quadraticCurveTo(s * 1.3, -s * 0.6, s * 1.2 + Math.sin(trunk) * s * 0.25, -s * 0.25 - swing * s * 0.5);
  ctx.stroke();
  ctx.strokeStyle = c('#fefce8');
  ctx.lineWidth = s * 0.07;
  ctx.beginPath();
  ctx.moveTo(s * 0.98, -s * 0.85);
  ctx.quadraticCurveTo(s * 1.25, -s * 0.75, s * 1.32, -s * 0.95);
  ctx.stroke();
  ctx.fillStyle = c('#111');
  ctx.beginPath();
  ctx.arc(s * 0.92, -s * 1.08, s * 0.035, 0, Math.PI * 2);
  ctx.fill();
  // howdah tower with banner
  ctx.fillStyle = c('#7c4a1e');
  ctx.fillRect(-s * 0.38, -s * 1.62, s * 0.72, s * 0.42);
  ctx.strokeStyle = c('#facc15');
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-s * 0.38, -s * 1.62, s * 0.72, s * 0.42);
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = c('#7c4a1e');
    ctx.fillRect(-s * 0.38 + k * s * 0.21, -s * 1.72, s * 0.12, s * 0.1);
  }
  ctx.strokeStyle = c('#4a2c14');
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-s * 0.3, -s * 1.62);
  ctx.lineTo(-s * 0.3, -s * 2.15);
  ctx.stroke();
  const wave = Math.sin(t * 6) * s * 0.06;
  ctx.fillStyle = c(team.main);
  ctx.beginPath();
  ctx.moveTo(-s * 0.3, -s * 2.15);
  ctx.quadraticCurveTo(-s * 0.05, -s * 2.08 + wave, s * 0.12, -s * 2.0);
  ctx.lineTo(-s * 0.3, -s * 1.9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawChariot(ctx: CanvasRenderingContext2D, tile: number, t: number, pal: Pal, facing: number, anim: UnitAnim, charging: boolean) {
  const { c, team } = pal;
  const s = tile * 0.5 * 1.15;
  ctx.save();
  ctx.scale(facing, 1);
  const gallop = anim.moving ? anim.walk * (charging ? 3 : 2) : 0;
  // two horses ahead
  for (const off of [-s * 0.12, s * 0.12]) {
    ctx.save();
    ctx.translate(s * 0.85, off * 0.4);
    const bob = Math.sin(gallop * 2) * s * 0.06;
    for (let k = 0; k < 4; k++) {
      const ph = Math.sin(gallop * 2 + k * 1.6);
      ctx.strokeStyle = c('#5b3a1e');
      ctx.lineWidth = s * 0.08;
      ctx.beginPath();
      ctx.moveTo(-s * 0.35 + k * s * 0.22, -s * 0.5 - bob);
      ctx.lineTo(-s * 0.35 + k * s * 0.22 + ph * s * 0.12, -s * 0.05);
      ctx.stroke();
    }
    ctx.fillStyle = c(off < 0 ? '#8b5a2b' : '#6b4423');
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.62 - bob, s * 0.45, s * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(s * 0.45, -s * 0.85 - bob, s * 0.13, s * 0.22, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c(team.main);
    ctx.fillRect(-s * 0.2, -s * 0.8 - bob, s * 0.3, s * 0.08);
    ctx.fillStyle = c('#1f130b');
    ctx.fillRect(s * 0.32, -s * 1.08 - bob, s * 0.08, s * 0.18);
    ctx.restore();
  }
  // chariot cab
  const cg = ctx.createLinearGradient(-s * 0.5, -s * 0.9, s * 0.3, -s * 0.3);
  cg.addColorStop(0, c('#f0c27a'));
  cg.addColorStop(1, c('#9a5a1e'));
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(-s * 0.55, -s * 0.95);
  ctx.quadraticCurveTo(s * 0.35, -s * 1.05, s * 0.35, -s * 0.35);
  ctx.lineTo(-s * 0.55, -s * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = c(team.main);
  ctx.lineWidth = s * 0.08;
  ctx.beginPath();
  ctx.moveTo(-s * 0.5, -s * 0.62);
  ctx.lineTo(s * 0.3, -s * 0.62);
  ctx.stroke();
  // driver
  ctx.fillStyle = c(team.main);
  ctx.fillRect(-s * 0.28, -s * 1.3, s * 0.3, s * 0.38);
  ctx.fillStyle = c('#e0a77f');
  ctx.beginPath();
  ctx.arc(-s * 0.13, -s * 1.42, s * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c('#c7cfd6');
  ctx.beginPath();
  ctx.arc(-s * 0.13, -s * 1.46, s * 0.14, Math.PI, 0);
  ctx.fill();
  // spinning scythed wheel
  ctx.save();
  ctx.translate(-s * 0.15, -s * 0.3);
  ctx.rotate(gallop * 1.5);
  ctx.strokeStyle = c('#4a2c14');
  ctx.lineWidth = s * 0.07;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3);
    ctx.stroke();
  }
  ctx.fillStyle = c('#e2e8f0');
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3);
    ctx.lineTo(Math.cos(a + 0.3) * s * 0.55, Math.sin(a + 0.3) * s * 0.55);
    ctx.lineTo(Math.cos(a + 0.2) * s * 0.3, Math.sin(a + 0.2) * s * 0.3);
    ctx.fill();
  }
  ctx.restore();
  if (charging) {
    ctx.fillStyle = `rgba(253, 186, 116, ${0.4 + Math.sin(t * 30) * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(s * 1.3, -s * 0.6, s * 0.25, s * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEagle(ctx: CanvasRenderingContext2D, tile: number, t: number, pal: Pal, id: number) {
  const { c, team } = pal;
  const s = tile * 0.5 * 0.85;
  const flap = Math.sin(t * 14 + id * 1.7);
  ctx.save();
  for (const dir of [-1, 1]) {
    ctx.fillStyle = c('#8a5a22');
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.15, -s * 0.5);
    ctx.quadraticCurveTo(dir * s * 0.8, -s * 0.9 - flap * s * 0.6, dir * s * 1.35, -s * 0.55 - flap * s * 0.8);
    ctx.quadraticCurveTo(dir * s * 0.8, -s * 0.35 - flap * s * 0.2, dir * s * 0.15, -s * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = c('#fde68a');
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = c('#a16207');
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.4, s * 0.22, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c('#fef3c7');
  ctx.beginPath();
  ctx.arc(0, -s * 0.82, s * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c('#f59e0b');
  ctx.beginPath();
  ctx.moveTo(-s * 0.05, -s * 0.85);
  ctx.lineTo(0, -s * 1.02);
  ctx.lineTo(s * 0.05, -s * 0.85);
  ctx.fill();
  ctx.fillStyle = c(team.main);
  ctx.fillRect(-s * 0.18, -s * 0.5, s * 0.36, s * 0.08);
  ctx.restore();
}

function drawOnager(ctx: CanvasRenderingContext2D, tile: number, pal: Pal, facing: number, anim: UnitAnim, swing: number) {
  const { c, team } = pal;
  const s = tile * 0.5 * 1.1;
  ctx.save();
  ctx.scale(facing, 1);
  // wheels
  for (const wx of [-s * 0.55, s * 0.55]) {
    ctx.save();
    ctx.translate(wx, -s * 0.22);
    ctx.rotate(anim.walk);
    ctx.strokeStyle = c('#4a2c14');
    ctx.lineWidth = s * 0.08;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, 0);
    ctx.lineTo(s * 0.22, 0);
    ctx.moveTo(0, -s * 0.22);
    ctx.lineTo(0, s * 0.22);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = c('#8a5a2b');
  ctx.fillRect(-s * 0.8, -s * 0.55, s * 1.6, s * 0.22);
  ctx.fillStyle = c('#6b4423');
  ctx.fillRect(-s * 0.5, -s * 1.05, s * 0.16, s * 0.55);
  ctx.fillRect(s * 0.34, -s * 1.05, s * 0.16, s * 0.55);
  ctx.fillRect(-s * 0.5, -s * 1.1, s * 1.0, s * 0.12);
  ctx.fillStyle = c(team.main);
  ctx.fillRect(-s * 0.8, -s * 0.47, s * 1.6, s * 0.06);
  // throwing arm (snaps forward on attack)
  ctx.save();
  ctx.translate(0, -s * 0.5);
  ctx.rotate(-1.1 + swing * 1.6);
  ctx.fillStyle = c('#a0703c');
  ctx.fillRect(-s * 0.05, -s * 1.0, s * 0.1, s * 1.0);
  if (swing < 0.3) {
    ctx.fillStyle = c('#57534e');
    ctx.beginPath();
    ctx.arc(0, -s * 1.02, s * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(251,146,60,0.8)';
    ctx.beginPath();
    ctx.arc(0, -s * 1.08, s * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
}

function drawBallista(ctx: CanvasRenderingContext2D, tile: number, pal: Pal, dx: number, sdy: number, swing: number) {
  const { c, team } = pal;
  const s = tile * 0.5 * 1.1;
  // base platform
  ctx.fillStyle = c('#7a5530');
  ctx.beginPath();
  ctx.roundRect(-s * 0.7, -s * 0.45, s * 1.4, s * 0.45, s * 0.08);
  ctx.fill();
  ctx.fillStyle = c('#5b3a1e');
  ctx.fillRect(-s * 0.7, -s * 0.12, s * 1.4, s * 0.12);
  ctx.fillStyle = c(team.main);
  ctx.fillRect(-s * 0.7, -s * 0.45, s * 1.4, s * 0.08);
  ctx.fillStyle = c('#4a2c14');
  ctx.fillRect(-s * 0.08, -s * 0.85, s * 0.16, s * 0.45);
  // rotating bow assembly aimed at the target
  ctx.save();
  ctx.translate(0, -s * 0.9);
  ctx.rotate(Math.atan2(sdy, dx));
  const recoil = swing * s * 0.15;
  ctx.fillStyle = c('#8a5a2b');
  ctx.fillRect(-s * 0.6 - recoil, -s * 0.07, s * 1.3, s * 0.14);
  ctx.strokeStyle = c('#c7cfd6');
  ctx.lineWidth = s * 0.08;
  ctx.beginPath();
  ctx.moveTo(s * 0.3 - recoil, -s * 0.6);
  ctx.quadraticCurveTo(s * 0.5 - recoil, 0, s * 0.3 - recoil, s * 0.6);
  ctx.stroke();
  ctx.strokeStyle = c('#f3eada');
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(s * 0.3 - recoil, -s * 0.6);
  ctx.lineTo(-s * 0.2 - recoil * 2, 0);
  ctx.lineTo(s * 0.3 - recoil, s * 0.6);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ towers

const TOWER_MATERIAL: Record<ArenaId, { wall: string; top: string; trim: string; roof: string }> = {
  colosseum: { wall: '#cdb48f', top: '#e2d2b4', trim: '#d4a63c', roof: '#a16207' },
  forum: { wall: '#ece4d4', top: '#fbf7ee', trim: '#d4a63c', roof: '#b45309' },
  castra: { wall: '#8c6a44', top: '#a98353', trim: '#c9a15a', roof: '#6b4423' },
};

export function drawTower(
  ctx: CanvasRenderingContext2D,
  tw: TowerSnap,
  x: number,
  y: number,
  tile: number,
  t: number,
  friendly: boolean,
  flash: number,
  arena: ArenaId,
  noUi = false,
) {
  const team = teamColors(friendly);
  const mat = TOWER_MATERIAL[arena];
  const f = clamp01(flash);
  const c = (hex: string) => (f > 0 ? mix(hex, '#ffffff', f * 0.8) : hex);
  const king = tw.king;
  const w = tile * (king ? 2.9 : 2.1);
  const bodyH = tile * (king ? 1.55 : 1.35);
  const depth = tile * (king ? 0.95 : 0.75);
  const baseY = y + tile * (king ? 0.95 : 0.75);
  const topY = baseY - bodyH;
  const rnd = mulberry32(tw.id * 97 + 13);

  if (tw.hp <= 0) {
    drawRuins(ctx, x, baseY, w, tile, t, mat, rnd);
    return;
  }
  const pct = clamp01(tw.hp / tw.maxHp);

  ctx.save();
  // Shadow
  ctx.fillStyle = `rgba(0,0,0,${0.38 * SUN.alpha})`;
  ctx.beginPath();
  ctx.ellipse(
    x + tile * 0.25 + w * 0.5 * SUN.dx * SUN.stretch,
    baseY + w * 0.3 * SUN.dy * SUN.stretch,
    w * 0.62 * (0.75 + 0.25 * SUN.stretch),
    tile * 0.45,
    SUN.angle * 0.6,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Front wall with stone courses
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - w / 2, topY, w, bodyH);
  ctx.clip();
  const wg = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  wg.addColorStop(0, c(darken(mat.wall, 0.18)));
  wg.addColorStop(0.35, c(lighten(mat.wall, 0.08)));
  wg.addColorStop(1, c(darken(mat.wall, 0.28)));
  ctx.fillStyle = wg;
  ctx.fillRect(x - w / 2, topY, w, bodyH);
  const course = tile * 0.27;
  ctx.strokeStyle = c(rgba(darken(mat.wall, 0.5), 0.35));
  ctx.lineWidth = 0.8;
  for (let yy = topY + course, r = 0; yy < baseY; yy += course, r++) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, yy);
    ctx.lineTo(x + w / 2, yy);
    ctx.stroke();
    for (let xx = x - w / 2 + (r % 2 ? tile * 0.25 : 0); xx < x + w / 2; xx += tile * 0.5) {
      ctx.beginPath();
      ctx.moveTo(xx, yy - course);
      ctx.lineTo(xx, yy);
      ctx.stroke();
    }
  }
  if (arena === 'castra') {
    // timber cladding planks on the upper storey
    ctx.fillStyle = c('#6b4423');
    ctx.fillRect(x - w / 2, topY, w, bodyH * 0.45);
    ctx.strokeStyle = c('#3d2814');
    for (let xx = x - w / 2; xx < x + w / 2; xx += tile * 0.22) {
      ctx.beginPath();
      ctx.moveTo(xx, topY);
      ctx.lineTo(xx, topY + bodyH * 0.45);
      ctx.stroke();
    }
  }
  if (king) {
    // Temple columns across the front
    for (let k = 0; k < 5; k++) {
      const cx = x - w * 0.38 + (k * w * 0.76) / 4;
      const cg = ctx.createLinearGradient(cx - tile * 0.12, 0, cx + tile * 0.12, 0);
      cg.addColorStop(0, c('#fffaf0'));
      cg.addColorStop(1, c('#bfb29a'));
      ctx.fillStyle = cg;
      ctx.fillRect(cx - tile * 0.12, topY + tile * 0.28, tile * 0.24, bodyH - tile * 0.4);
      ctx.fillStyle = c(mat.trim);
      ctx.fillRect(cx - tile * 0.17, topY + tile * 0.24, tile * 0.34, tile * 0.08);
    }
    // great door
    ctx.fillStyle = c('#3b2414');
    ctx.beginPath();
    ctx.moveTo(x - tile * 0.32, baseY);
    ctx.lineTo(x - tile * 0.32, baseY - tile * 0.6);
    ctx.arc(x, baseY - tile * 0.6, tile * 0.32, Math.PI, 0);
    ctx.lineTo(x + tile * 0.32, baseY);
    ctx.fill();
  } else {
    // arrow slit + arched gate
    ctx.fillStyle = c('#2a1a10');
    ctx.fillRect(x - tile * 0.05, topY + tile * 0.3, tile * 0.1, tile * 0.32);
    ctx.beginPath();
    ctx.moveTo(x - tile * 0.24, baseY);
    ctx.lineTo(x - tile * 0.24, baseY - tile * 0.34);
    ctx.arc(x, baseY - tile * 0.34, tile * 0.24, Math.PI, 0);
    ctx.lineTo(x + tile * 0.24, baseY);
    ctx.fill();
  }
  // Team banners hanging on the wall
  const wave = Math.sin(t * 3 + tw.id) * tile * 0.04;
  for (const bx of king ? [x - w * 0.46, x + w * 0.46 - tile * 0.34] : [x - w * 0.42, x + w * 0.42 - tile * 0.3]) {
    const bw = tile * (king ? 0.34 : 0.3);
    const bh = bodyH * 0.62;
    ctx.fillStyle = c(team.main);
    ctx.beginPath();
    ctx.moveTo(bx, topY + tile * 0.12);
    ctx.lineTo(bx + bw, topY + tile * 0.12);
    ctx.lineTo(bx + bw + wave, topY + bh);
    ctx.lineTo(bx + bw / 2 + wave, topY + bh - tile * 0.14);
    ctx.lineTo(bx + wave, topY + bh);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c('#fde68a');
    ctx.beginPath();
    ctx.arc(bx + bw / 2 + wave * 0.5, topY + bh * 0.45, bw * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  // Damage cracks
  if (pct < 0.66) {
    ctx.strokeStyle = 'rgba(30,18,10,0.75)';
    ctx.lineWidth = 1.3;
    const cracks = pct < 0.33 ? 5 : 2;
    for (let k = 0; k < cracks; k++) {
      let cx = x - w / 2 + rnd() * w;
      let cy = topY + rnd() * bodyH * 0.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let q = 0; q < 4; q++) {
        cx += (rnd() - 0.5) * tile * 0.4;
        cy += tile * (0.12 + rnd() * 0.2);
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  }
  if (pct < 0.33) {
    ctx.fillStyle = 'rgba(20,12,8,0.35)';
    ctx.beginPath();
    ctx.ellipse(x + w * 0.2, topY + bodyH * 0.35, tile * 0.35, tile * 0.25, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // outline
  ctx.strokeStyle = c(darken(mat.wall, 0.55));
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x - w / 2, topY, w, bodyH);

  // Top platform (3/4 view)
  const tg = ctx.createLinearGradient(0, topY - depth, 0, topY);
  tg.addColorStop(0, c(lighten(mat.top, 0.1)));
  tg.addColorStop(1, c(darken(mat.top, 0.12)));
  ctx.fillStyle = tg;
  ctx.fillRect(x - w / 2, topY - depth, w, depth);
  ctx.strokeStyle = c(darken(mat.wall, 0.5));
  ctx.strokeRect(x - w / 2, topY - depth, w, depth);
  // Crenellations along the front edge
  const merlons = king ? 7 : 5;
  const mw = w / (merlons * 2 - 1);
  for (let k = 0; k < merlons; k++) {
    if (pct < 0.33 && k === 1) continue; // knocked-out merlon
    const mx = x - w / 2 + k * mw * 2;
    ctx.fillStyle = c(lighten(mat.wall, 0.05));
    ctx.fillRect(mx, topY - tile * 0.26, mw, tile * 0.26);
    ctx.fillStyle = c(lighten(mat.top, 0.15));
    ctx.fillRect(mx, topY - tile * 0.32, mw, tile * 0.08);
  }
  ctx.fillStyle = c(mat.trim);
  ctx.fillRect(x - w / 2, topY - 1, w, 2);

  const cy = topY - depth * 0.55;
  if (king) {
    // Team-coloured dome with gilded ribs + eagle finial
    const dg = ctx.createRadialGradient(x - tile * 0.3, cy - tile * 0.6, 2, x, cy - tile * 0.2, tile * 1.1);
    dg.addColorStop(0, c(lighten(team.main, 0.4)));
    dg.addColorStop(1, c(team.dark));
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.ellipse(x, cy, tile * 0.95, tile * 0.32, 0, 0, Math.PI);
    ctx.arc(x, cy, tile * 0.95, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = c('#facc15');
    ctx.lineWidth = 1.2;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.ellipse(x, cy, Math.abs(k) * tile * 0.22, tile * 0.95, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    const awake = tw.active;
    const gy = cy - tile * 1.15 + (awake ? Math.sin(t * 3) * 1.5 : 0);
    ctx.fillStyle = c(awake ? '#fde047' : '#b08d3a');
    ctx.beginPath();
    ctx.moveTo(x, gy - tile * 0.25);
    ctx.lineTo(x + tile * 0.45, gy - tile * 0.05);
    ctx.lineTo(x + tile * 0.12, gy + tile * 0.02);
    ctx.lineTo(x, gy + tile * 0.25);
    ctx.lineTo(x - tile * 0.12, gy + tile * 0.02);
    ctx.lineTo(x - tile * 0.45, gy - tile * 0.05);
    ctx.closePath();
    ctx.fill();
    if (awake) {
      const ag = ctx.createRadialGradient(x, gy, 1, x, gy, tile * 0.8);
      ag.addColorStop(0, 'rgba(253,224,71,0.45)');
      ag.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(x, gy, tile * 0.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `800 ${Math.max(8, Math.round(tile * 0.34))}px Cinzel, Georgia, serif`;
      ctx.textAlign = 'center';
      const zt = (t * 0.8) % 1;
      ctx.globalAlpha = 1 - zt;
      ctx.fillText('z', x + tile * 0.6 + zt * tile * 0.3, gy - tile * 0.2 - zt * tile * 0.5);
      ctx.globalAlpha = 1;
    }
  } else {
    // Archer sentry on the platform
    const s = tile * 0.36;
    const bob = Math.sin(t * 2 + tw.id) * 0.8;
    ctx.fillStyle = c(team.main);
    ctx.fillRect(x - s * 0.35, cy - s * 0.9 + bob, s * 0.7, s * 0.8);
    ctx.fillStyle = c('#e0a77f');
    ctx.beginPath();
    ctx.arc(x, cy - s * 1.15 + bob, s * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c('#c7cfd6');
    ctx.beginPath();
    ctx.arc(x, cy - s * 1.2 + bob, s * 0.3, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = c(team.light);
    ctx.fillRect(x - s * 0.06, cy - s * 1.65 + bob, s * 0.12, s * 0.2);
    ctx.strokeStyle = c('#8a5a2b');
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x + s * 0.4, cy - s * 0.65 + bob, s * 0.45, -Math.PI / 2.2, Math.PI / 2.2);
    ctx.stroke();
    // pennant pole
    ctx.strokeStyle = c('#4a2c14');
    ctx.beginPath();
    ctx.moveTo(x + w * 0.38, topY - depth * 0.3);
    ctx.lineTo(x + w * 0.38, topY - depth - tile * 0.6);
    ctx.stroke();
    ctx.fillStyle = c(team.main);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.38, topY - depth - tile * 0.6);
    ctx.quadraticCurveTo(x + w * 0.38 + tile * 0.25, topY - depth - tile * 0.5 + wave, x + w * 0.38 + tile * 0.45, topY - depth - tile * 0.45);
    ctx.lineTo(x + w * 0.38, topY - depth - tile * 0.32);
    ctx.closePath();
    ctx.fill();
  }

  // Stun ring
  if (tw.stun > 0) {
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(x, topY, w * 0.6, tile * 0.5, 0, t * 9, t * 9 + Math.PI * 1.4);
    ctx.stroke();
  }
  ctx.restore();
  if (noUi) return;

  // HP plate
  const barW = tile * (king ? 2.6 : 2.0);
  const barH = Math.max(6, tile * 0.24);
  const by = king ? baseY + tile * 0.12 : topY - depth - tile * 1.0;
  ctx.save();
  ctx.fillStyle = 'rgba(12,7,4,0.88)';
  ctx.beginPath();
  ctx.roundRect(x - barW / 2 - 2, by - 2, barW + 4, barH + 4, 4);
  ctx.fill();
  const hg = ctx.createLinearGradient(0, by, 0, by + barH);
  hg.addColorStop(0, team.light);
  hg.addColorStop(1, team.main);
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.roundRect(x - barW / 2, by, barW * pct, barH, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(x - barW / 2 + 2, by + 1, Math.max(0, barW * pct - 4), barH * 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.max(8, Math.round(tile * 0.36))}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 2;
  ctx.fillText(`${Math.ceil(tw.hp)}`, x, by + barH / 2 + 0.5);
  ctx.shadowBlur = 0;
  if (king) {
    ctx.fillStyle = '#fde047';
    const kx = x - barW / 2 - tile * 0.35;
    const ky = by + barH / 2;
    ctx.beginPath();
    ctx.moveTo(kx - tile * 0.22, ky + tile * 0.12);
    ctx.lineTo(kx - tile * 0.24, ky - tile * 0.14);
    ctx.lineTo(kx - tile * 0.1, ky - tile * 0.02);
    ctx.lineTo(kx, ky - tile * 0.18);
    ctx.lineTo(kx + tile * 0.1, ky - tile * 0.02);
    ctx.lineTo(kx + tile * 0.24, ky - tile * 0.14);
    ctx.lineTo(kx + tile * 0.22, ky + tile * 0.12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawRuins(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  w: number,
  tile: number,
  t: number,
  mat: { wall: string; top: string },
  rnd: () => number,
) {
  ctx.save();
  ctx.fillStyle = 'rgba(25,15,8,0.55)';
  ctx.beginPath();
  ctx.ellipse(x, baseY - tile * 0.3, w * 0.62, tile * 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
  // stub of the wall
  ctx.fillStyle = darken(mat.wall, 0.2);
  ctx.beginPath();
  ctx.moveTo(x - w * 0.42, baseY);
  ctx.lineTo(x - w * 0.42, baseY - tile * 0.45);
  for (let k = 0; k <= 6; k++) ctx.lineTo(x - w * 0.42 + (k * w * 0.84) / 6, baseY - tile * (0.25 + rnd() * 0.45));
  ctx.lineTo(x + w * 0.42, baseY);
  ctx.closePath();
  ctx.fill();
  // scattered blocks
  for (let k = 0; k < 9; k++) {
    const bx = x + (rnd() - 0.5) * w * 1.1;
    const by = baseY - tile * 0.2 + (rnd() - 0.5) * tile * 0.7;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(rnd() * 1.2 - 0.6);
    ctx.fillStyle = rnd() < 0.5 ? mat.wall : darken(mat.wall, 0.15);
    ctx.fillRect(-tile * 0.16, -tile * 0.1, tile * 0.32, tile * 0.2);
    ctx.fillStyle = lighten(mat.top, 0.1);
    ctx.fillRect(-tile * 0.16, -tile * 0.1, tile * 0.32, tile * 0.05);
    ctx.restore();
  }
  // smouldering embers
  const glow = 0.25 + Math.sin(t * 5) * 0.08;
  const g = ctx.createRadialGradient(x, baseY - tile * 0.35, 1, x, baseY - tile * 0.35, tile * 0.7);
  g.addColorStop(0, `rgba(255,140,40,${glow})`);
  g.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, baseY - tile * 0.35, tile * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
