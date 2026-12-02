import { ARENA_W, LEFT_BRIDGE_X, RIGHT_BRIDGE_X, RIVER_Y } from '../engine/sim';
import type { ArenaId } from '../engine/types';
import { darken, lighten, mulberry32, rgba } from './util';

/** Original painted arena art: three Roman battlegrounds drawn procedurally on canvas. */

const RIVER_HALF = 1.05;
const BRIDGE_W = 2.6;

export const TOWER_SPOTS: [number, number, boolean][] = [
  [LEFT_BRIDGE_X, 7, false],
  [RIGHT_BRIDGE_X, 7, false],
  [9, 3.2, true],
  [LEFT_BRIDGE_X, 25, false],
  [RIGHT_BRIDGE_X, 25, false],
  [9, 28.8, true],
];

interface LayerCache {
  key: string;
  ground: HTMLCanvasElement;
  bridges: HTMLCanvasElement;
  vignette: HTMLCanvasElement;
}

let cache: LayerCache | null = null;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function getArenaLayers(arena: ArenaId, W: number, H: number, dpr: number, useCache = true): LayerCache {
  const key = `${arena}|${Math.round(W)}|${Math.round(H)}|${dpr}`;
  if (useCache && cache && cache.key === key) return cache;
  const ground = makeCanvas(W * dpr, H * dpr);
  const bridges = makeCanvas(W * dpr, H * dpr);
  const vignette = makeCanvas(W * dpr, H * dpr);
  const g = ground.getContext('2d')!;
  const b = bridges.getContext('2d')!;
  const v = vignette.getContext('2d')!;
  g.scale(dpr, dpr);
  b.scale(dpr, dpr);
  v.scale(dpr, dpr);
  const tile = W / ARENA_W;
  if (arena === 'forum') paintForum(g, W, H, tile);
  else if (arena === 'castra') paintCastra(g, W, H, tile);
  else paintColosseum(g, W, H, tile);
  paintBridges(b, arena, tile);
  paintVignette(v, W, H);
  const built = { key, ground, bridges, vignette };
  if (useCache) cache = built;
  return built;
}

const riverTopY = (tile: number) => (RIVER_Y - RIVER_HALF) * tile;
const riverH = (tile: number) => RIVER_HALF * 2 * tile;

// ---------------------------------------------------------------- shared helpers

function speckle(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  rnd: () => number,
  count: number,
  colors: string[],
  maxSize: number,
  alpha: [number, number],
) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rgba(colors[Math.floor(rnd() * colors.length)], alpha[0] + rnd() * (alpha[1] - alpha[0]));
    const s = 0.6 + rnd() * maxSize;
    ctx.fillRect(rnd() * W, rnd() * H, s, s * (0.6 + rnd() * 0.8));
  }
}

function softPath(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  width: number,
  color: string,
  edge: string,
) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const draw = (w: number, c: string) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  };
  draw(width * 1.18, edge);
  draw(width, color);
  ctx.restore();
}

/** Lane paths from each king tower via the watchtowers to the bridges (both halves). */
function lanePaths(tile: number): [number, number][][] {
  const out: [number, number][][] = [];
  for (const bx of [LEFT_BRIDGE_X, RIGHT_BRIDGE_X]) {
    out.push([
      [9 * tile, 3.2 * tile],
      [bx * tile, 5.2 * tile],
      [bx * tile, (RIVER_Y - 0.6) * tile],
    ]);
    out.push([
      [9 * tile, 28.8 * tile],
      [bx * tile, 26.8 * tile],
      [bx * tile, (RIVER_Y + 0.6) * tile],
    ]);
  }
  return out;
}

function towerPad(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  stone: string,
  seam: string,
  rnd: () => number,
) {
  ctx.save();
  ctx.fillStyle = rgba('#000000', 0.18);
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.08, r * 1.04, r * 0.98, 0, 0, Math.PI * 2);
  ctx.fill();
  const grad = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
  grad.addColorStop(0, lighten(stone, 0.12));
  grad.addColorStop(1, darken(stone, 0.12));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = seam;
  ctx.lineWidth = 1;
  for (let ring = 0.45; ring < 1; ring += 0.27) {
    ctx.beginPath();
    ctx.arc(x, y, r * ring, 0, Math.PI * 2);
    ctx.stroke();
  }
  const spokes = 12;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2 + rnd() * 0.1;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.strokeStyle = darken(stone, 0.35);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function stoneBlocks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  base: string,
  rnd: () => number,
  bw: number,
  bh: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = darken(base, 0.32);
  ctx.fillRect(x, y, w, h);
  let row = 0;
  for (let yy = y; yy < y + h; yy += bh, row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let xx = x - off; xx < x + w; xx += bw) {
      const col = rnd() < 0.5 ? lighten(base, rnd() * 0.07) : darken(base, rnd() * 0.07);
      const g = ctx.createLinearGradient(0, yy, 0, yy + bh);
      g.addColorStop(0, lighten(col, 0.1));
      g.addColorStop(1, darken(col, 0.06));
      ctx.fillStyle = g;
      ctx.fillRect(xx + 0.8, yy + 0.8, bw - 1.6, bh - 1.6);
    }
  }
  ctx.restore();
}

function riverBank(ctx: CanvasRenderingContext2D, W: number, tile: number, kind: 'stone' | 'marble' | 'earth', rnd: () => number) {
  const top = riverTopY(tile);
  const h = riverH(tile);
  const lip = tile * 0.32;
  if (kind === 'earth') {
    for (const [yy, dir] of [
      [top, -1],
      [top + h, 1],
    ] as [number, number][]) {
      ctx.fillStyle = '#6b4a2b';
      ctx.beginPath();
      ctx.moveTo(0, yy);
      for (let x = 0; x <= W + 8; x += 8) ctx.lineTo(x, yy + dir * (lip * 0.6 + Math.sin(x * 0.09) * 2.4 + rnd() * 2));
      ctx.lineTo(W, yy);
      ctx.closePath();
      ctx.fill();
      // pebbles & reeds
      for (let i = 0; i < 26; i++) {
        const px = rnd() * W;
        ctx.fillStyle = rnd() < 0.5 ? '#9c8f7b' : '#7d715f';
        ctx.beginPath();
        ctx.ellipse(px, yy + dir * lip * 0.4, 1.5 + rnd() * 2.5, 1 + rnd() * 1.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#4d6b23';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 34; i++) {
        const px = rnd() * W;
        const len = tile * (0.25 + rnd() * 0.35);
        ctx.beginPath();
        ctx.moveTo(px, yy + dir * lip * 0.2);
        ctx.quadraticCurveTo(px + 2, yy - dir * len * 0.2 + dir * lip * 0.2, px + (rnd() - 0.5) * 6, yy + dir * (lip * 0.2 + len));
        ctx.stroke();
      }
    }
    return;
  }
  const base = kind === 'marble' ? '#efe7d8' : '#b9a385';
  stoneBlocks(ctx, 0, top - lip, W, lip, base, rnd, tile * 0.9, lip / 2);
  stoneBlocks(ctx, 0, top + h, W, lip, base, rnd, tile * 0.9, lip / 2);
  ctx.fillStyle = rgba('#000000', 0.25);
  ctx.fillRect(0, top + h + lip, W, 2);
  if (kind === 'marble') {
    ctx.fillStyle = '#d4a63c';
    ctx.fillRect(0, top - lip, W, 1.5);
    ctx.fillRect(0, top + h + lip - 1.5, W, 1.5);
  }
}

// ---------------------------------------------------------------- Colosseum

function paintColosseum(ctx: CanvasRenderingContext2D, W: number, H: number, tile: number) {
  const rnd = mulberry32(1337);
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.1, W * 0.5, H * 0.5, H * 0.7);
  bg.addColorStop(0, '#e2bd86');
  bg.addColorStop(0.6, '#c99a5f');
  bg.addColorStop(1, '#94673a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  speckle(ctx, W, H, rnd, 5200, ['#fff1cf', '#a77a45', '#8b5e32', '#f5d9a6'], 1.6, [0.08, 0.28]);
  // Raked sand arcs
  ctx.strokeStyle = rgba('#7a5230', 0.09);
  ctx.lineWidth = 1;
  for (let r = tile * 2; r < H * 0.9; r += tile * 0.55) {
    ctx.beginPath();
    ctx.ellipse(W / 2, H / 2, r * 0.62, r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Footprint scuffs
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = rgba('#7a5230', 0.08 + rnd() * 0.08);
    ctx.beginPath();
    ctx.ellipse(rnd() * W, rnd() * H, 2 + rnd() * 2, 1 + rnd(), rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const p of lanePaths(tile)) softPath(ctx, p, tile * 1.7, rgba('#a8794a', 0.42), rgba('#8f6339', 0.18));
  for (const [x, y, king] of TOWER_SPOTS) towerPad(ctx, x * tile, y * tile, tile * (king ? 2.0 : 1.55), '#d8c4a2', rgba('#6b5233', 0.35), rnd);
  // Arena mosaic emblems in each half
  for (const cy of [10.6, 21.4]) {
    ctx.save();
    ctx.translate(W / 2, cy * tile);
    ctx.strokeStyle = rgba('#7a4a22', 0.28);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, tile * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * tile * 1.2, Math.sin(a) * tile * 1.2, tile * 0.22, tile * 0.09, a + Math.PI / 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  riverBank(ctx, W, tile, 'stone', rnd);
  // Travertine stands with arcades on the left/right rims
  const rim = tile * 0.62;
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : W - rim;
    stoneBlocks(ctx, x0, 0, rim, H, '#cdb894', rnd, rim, tile * 0.55);
    ctx.fillStyle = rgba('#3b2414', 0.75);
    for (let y = tile * 0.9; y < H - tile * 0.5; y += tile * 1.4) {
      ctx.beginPath();
      const ax = x0 + rim * 0.5;
      ctx.moveTo(ax - rim * 0.26, y + tile * 0.5);
      ctx.lineTo(ax - rim * 0.26, y);
      ctx.arc(ax, y, rim * 0.26, Math.PI, 0);
      ctx.lineTo(ax + rim * 0.26, y + tile * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = rgba('#000000', 0.25);
    ctx.fillRect(side === 0 ? rim : W - rim - 3, 0, 3, H);
  }
  // Crowd strips top & bottom
  for (const y0 of [0, H - tile * 0.55]) {
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(0, y0, W, tile * 0.55);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = ['#e9c39b', '#c98b5b', '#f1e3c6', '#b91c1c', '#1d4ed8', '#eab308', '#7c3aed'][Math.floor(rnd() * 7)];
      ctx.beginPath();
      ctx.arc(rnd() * W, y0 + tile * (0.12 + rnd() * 0.32), 1.2 + rnd() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Brazier stone bowls in the corners (flames are animated)
  for (const [bx, by] of brazierSpots('colosseum', W, H, tile)) {
    ctx.fillStyle = rgba('#000000', 0.3);
    ctx.beginPath();
    ctx.ellipse(bx + 2, by + 3, tile * 0.42, tile * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a3020';
    ctx.beginPath();
    ctx.arc(bx, by, tile * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c9a15a';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- Forum

function paintForum(ctx: CanvasRenderingContext2D, W: number, H: number, tile: number) {
  const rnd = mulberry32(4242);
  ctx.fillStyle = '#e4dccb';
  ctx.fillRect(0, 0, W, H);
  // Marble slabs 2x1.5 tiles with veins
  const sw = tile * 2;
  const sh = tile * 1.5;
  for (let y = 0, row = 0; y < H; y += sh, row++) {
    for (let x = -(row % 2) * sw * 0.5; x < W; x += sw) {
      const shade = rnd();
      ctx.fillStyle = shade < 0.33 ? '#ece5d6' : shade < 0.66 ? '#e0d6c2' : '#d9cdb6';
      ctx.fillRect(x + 0.8, y + 0.8, sw - 1.6, sh - 1.6);
      ctx.strokeStyle = rgba('#8a8070', 0.18);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      const vx = x + rnd() * sw;
      ctx.moveTo(vx, y + 1);
      ctx.bezierCurveTo(vx + (rnd() - 0.5) * sw, y + sh * 0.3, vx + (rnd() - 0.5) * sw, y + sh * 0.7, vx + (rnd() - 0.5) * sw * 0.6, y + sh - 1);
      ctx.stroke();
    }
  }
  ctx.fillStyle = rgba('#7d7362', 0.35);
  for (let y = 0; y < H; y += sh) ctx.fillRect(0, y, W, 0.8);
  speckle(ctx, W, H, rnd, 1800, ['#ffffff', '#b7ab95'], 1.2, [0.1, 0.3]);
  // Garden lawns with clipped hedges
  const lawns: [number, number, number, number][] = [
    [6.2, 9.2, 5.6, 3.6],
    [6.2, 19.2, 5.6, 3.6],
  ];
  for (const [lx, ly, lw, lh] of lawns) {
    const x = lx * tile;
    const y = ly * tile;
    const w = lw * tile;
    const h = lh * tile;
    ctx.fillStyle = '#3f6b2a';
    ctx.beginPath();
    ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 8);
    ctx.fill();
    const gg = ctx.createLinearGradient(x, y, x, y + h);
    gg.addColorStop(0, '#6fa046');
    gg.addColorStop(1, '#5a8b38');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.strokeStyle = rgba('#a8d878', 0.35);
    ctx.lineWidth = 1;
    for (let i = 0; i < 260; i++) {
      const gx = x + 3 + rnd() * (w - 6);
      const gy = y + 3 + rnd() * (h - 6);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + (rnd() - 0.5) * 2, gy - 2 - rnd() * 2);
      ctx.stroke();
    }
    // Fountain basin in each lawn
    const fx = x + w / 2;
    const fy = y + h / 2;
    ctx.fillStyle = '#efe7d8';
    ctx.beginPath();
    ctx.arc(fx, fy, tile * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b9bc4';
    ctx.beginPath();
    ctx.arc(fx, fy, tile * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d8cfbf';
    ctx.beginPath();
    ctx.arc(fx, fy, tile * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  // Basalt via (cobbled lanes)
  for (const p of lanePaths(tile)) {
    softPath(ctx, p, tile * 1.55, '#5c5a57', '#3f3d3a');
  }
  for (const p of lanePaths(tile)) {
    for (let i = 0; i < p.length - 1; i++) {
      const [x1, y1] = p[i];
      const [x2, y2] = p[i + 1];
      const len = Math.hypot(x2 - x1, y2 - y1);
      const steps = Math.ceil(len / (tile * 0.32));
      for (let s = 0; s < steps; s++) {
        const k = s / steps;
        for (let j = -2; j <= 2; j++) {
          const nx = -(y2 - y1) / len;
          const ny = (x2 - x1) / len;
          const cx = x1 + (x2 - x1) * k + nx * j * tile * 0.3 + (rnd() - 0.5) * 2;
          const cy = y1 + (y2 - y1) * k + ny * j * tile * 0.3 + (rnd() - 0.5) * 2;
          ctx.fillStyle = rnd() < 0.5 ? '#77736d' : '#6a6661';
          ctx.beginPath();
          const r = tile * (0.12 + rnd() * 0.05);
          for (let q = 0; q < 6; q++) {
            const a = (q / 6) * Math.PI * 2 + rnd() * 0.4;
            const rr = r * (0.8 + rnd() * 0.3);
            if (q === 0) ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
            else ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }
  for (const [x, y, king] of TOWER_SPOTS) towerPad(ctx, x * tile, y * tile, tile * (king ? 2.0 : 1.55), '#f1ebdf', rgba('#9b8d74', 0.45), rnd);
  riverBank(ctx, W, tile, 'marble', rnd);
  // Colonnade along the long edges: top-down columns with shadows
  for (const cx of [tile * 0.45, W - tile * 0.45]) {
    ctx.fillStyle = '#b7aa92';
    ctx.fillRect(cx - tile * 0.45, 0, tile * 0.9, H);
    for (let y = tile * 1.2; y < H; y += tile * 2.2) {
      if (Math.abs(y - RIVER_Y * tile) < tile * 1.4) continue;
      ctx.fillStyle = rgba('#000000', 0.25);
      ctx.beginPath();
      ctx.ellipse(cx + tile * 0.12, y + tile * 0.14, tile * 0.36, tile * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      const cg = ctx.createRadialGradient(cx - tile * 0.1, y - tile * 0.1, 1, cx, y, tile * 0.34);
      cg.addColorStop(0, '#fffaf0');
      cg.addColorStop(1, '#cfc3ab');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, y, tile * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c9a24a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
  // Cypress trees at the corners
  for (const [tx, ty] of [
    [1.6, 1.3],
    [16.4, 1.3],
    [1.6, 30.7],
    [16.4, 30.7],
  ]) {
    const x = tx * tile;
    const y = ty * tile;
    ctx.fillStyle = rgba('#000000', 0.25);
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 4, tile * 0.6, tile * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const tg = ctx.createRadialGradient(x - tile * 0.2, y - tile * 0.2, 1, x, y, tile * 0.6);
    tg.addColorStop(0, '#5e8f3c');
    tg.addColorStop(1, '#244a1c');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(x, y, tile * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- Legion Camp

function paintCastra(ctx: CanvasRenderingContext2D, W: number, H: number, tile: number) {
  const rnd = mulberry32(9001);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#6f9142');
  bg.addColorStop(0.5, '#5f8338');
  bg.addColorStop(1, '#6b8c3e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // Patchy meadow
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = rgba(rnd() < 0.5 ? '#8aa954' : '#4c6e2c', 0.25 + rnd() * 0.2);
    ctx.beginPath();
    ctx.ellipse(rnd() * W, rnd() * H, tile * (0.6 + rnd() * 1.4), tile * (0.4 + rnd()), rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < 3600; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    ctx.strokeStyle = rgba(rnd() < 0.5 ? '#a6c46a' : '#3e5e22', 0.35 + rnd() * 0.3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 3, y - 2 - rnd() * 3);
    ctx.stroke();
  }
  // Wildflowers
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = ['#fef08a', '#fda4af', '#f8fafc', '#c4b5fd'][Math.floor(rnd() * 4)];
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, 1.1 + rnd() * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Dirt roads with wheel ruts
  for (const p of lanePaths(tile)) softPath(ctx, p, tile * 1.7, '#8d6c45', '#6e5233');
  ctx.strokeStyle = rgba('#5a4128', 0.45);
  ctx.lineWidth = 1.5;
  for (const p of lanePaths(tile)) {
    for (const off of [-0.38, 0.38]) {
      ctx.beginPath();
      for (let i = 0; i < p.length; i++) {
        const x = p[i][0] + off * tile;
        if (i === 0) ctx.moveTo(x, p[i][1]);
        else ctx.lineTo(x, p[i][1]);
      }
      ctx.stroke();
    }
  }
  // Mud puddles
  for (let i = 0; i < 10; i++) {
    const p = lanePaths(tile)[i % 4];
    const k = rnd();
    const x = p[1][0] + (rnd() - 0.5) * tile;
    const y = p[1][1] + (p[2][1] - p[1][1]) * k;
    ctx.fillStyle = rgba('#4b3a26', 0.55);
    ctx.beginPath();
    ctx.ellipse(x, y, tile * (0.3 + rnd() * 0.3), tile * (0.18 + rnd() * 0.12), rnd(), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba('#a7c3d6', 0.25);
    ctx.beginPath();
    ctx.ellipse(x - 2, y - 1, tile * 0.12, tile * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [x, y, king] of TOWER_SPOTS) towerPad(ctx, x * tile, y * tile, tile * (king ? 2.0 : 1.55), '#a08a68', rgba('#4a3a24', 0.45), rnd);
  riverBank(ctx, W, tile, 'earth', rnd);
  // Timber palisade (top-down stakes) on both long edges
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : W - tile * 0.7;
    ctx.fillStyle = '#3d2b18';
    ctx.fillRect(x0, 0, tile * 0.7, H);
    for (let y = tile * 0.2; y < H; y += tile * 0.36) {
      if (Math.abs(y - RIVER_Y * tile) < tile * 1.2) continue;
      const cx = x0 + tile * 0.35 + (rnd() - 0.5) * 2;
      const r = tile * 0.19;
      const lg = ctx.createRadialGradient(cx - r * 0.3, y - r * 0.3, 1, cx, y, r);
      lg.addColorStop(0, '#c49a62');
      lg.addColorStop(0.6, '#8c6438');
      lg.addColorStop(1, '#5a3d1f');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba('#3d2b18', 0.6);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(cx, y, r * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = rgba('#000000', 0.28);
    ctx.fillRect(side === 0 ? tile * 0.7 : W - tile * 0.7 - 4, 0, 4, H);
  }
  // Leather tents & supply crates
  const tents: [number, number][] = [
    [2.3, 11.6],
    [15.7, 11.6],
    [2.3, 20.4],
    [15.7, 20.4],
  ];
  for (const [tx, ty] of tents) {
    const x = tx * tile;
    const y = ty * tile;
    const w = tile * 1.5;
    const h = tile * 1.2;
    ctx.fillStyle = rgba('#000000', 0.3);
    ctx.fillRect(x - w / 2 + 4, y - h / 2 + 5, w, h);
    ctx.fillStyle = '#c9a272';
    ctx.fillRect(x - w / 2, y - h / 2, w / 2, h);
    ctx.fillStyle = '#a98353';
    ctx.fillRect(x, y - h / 2, w / 2, h);
    ctx.strokeStyle = '#6e5233';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y - h / 2 - 2);
    ctx.lineTo(x, y + h / 2 + 2);
    ctx.stroke();
    ctx.strokeStyle = rgba('#6e5233', 0.5);
    ctx.lineWidth = 0.8;
    for (let k = 1; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(x - w / 2, y - h / 2 + (h * k) / 4);
      ctx.lineTo(x + w / 2, y - h / 2 + (h * k) / 4);
      ctx.stroke();
    }
    ctx.fillStyle = '#7a5530';
    ctx.fillRect(x + w / 2 + 2, y + h / 2 - tile * 0.4, tile * 0.38, tile * 0.38);
    ctx.strokeStyle = '#4a3220';
    ctx.strokeRect(x + w / 2 + 2, y + h / 2 - tile * 0.4, tile * 0.38, tile * 0.38);
  }
  // Campfire stone rings
  for (const [bx, by] of brazierSpots('castra', W, H, tile)) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = i % 2 ? '#8b8478' : '#6f695f';
      ctx.beginPath();
      ctx.arc(bx + Math.cos(a) * tile * 0.36, by + Math.sin(a) * tile * 0.3, tile * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2b1d12';
    ctx.beginPath();
    ctx.ellipse(bx, by, tile * 0.26, tile * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- bridges

function paintBridges(ctx: CanvasRenderingContext2D, arena: ArenaId, tile: number) {
  const top = riverTopY(tile) - tile * 0.5;
  const h = riverH(tile) + tile * 1.0;
  const rnd = mulberry32(77);
  for (const bx of [LEFT_BRIDGE_X, RIGHT_BRIDGE_X]) {
    const w = BRIDGE_W * tile;
    const x = bx * tile - w / 2;
    // Shadow cast onto the water
    ctx.fillStyle = rgba('#001018', 0.38);
    ctx.fillRect(x + 4, top + 6, w, h);
    if (arena === 'castra') {
      // Log bridge with plank deck and rope rails
      ctx.fillStyle = '#5d3f22';
      ctx.fillRect(x, top, w, h);
      for (let yy = top; yy < top + h; yy += tile * 0.32) {
        ctx.fillStyle = rnd() < 0.5 ? '#9a7044' : '#8a6238';
        ctx.fillRect(x + 2, yy + 1, w - 4, tile * 0.3 - 2);
        ctx.fillStyle = rgba('#2f1d0d', 0.6);
        ctx.fillRect(x + 2 + rnd() * (w - 10), yy + tile * 0.12, 3, 1.5);
      }
      for (const px of [x + 1, x + w - 1]) {
        for (const py of [top + 2, top + h / 2, top + h - 2]) {
          ctx.fillStyle = '#4a3019';
          ctx.beginPath();
          ctx.arc(px, py, tile * 0.16, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#8c6438';
          ctx.beginPath();
          ctx.arc(px, py, tile * 0.09, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = '#d6c08f';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px, top + 2);
        ctx.quadraticCurveTo(px + (px < bx * tile ? -2 : 2), top + h * 0.25, px, top + h / 2);
        ctx.quadraticCurveTo(px + (px < bx * tile ? -2 : 2), top + h * 0.75, px, top + h - 2);
        ctx.stroke();
      }
      continue;
    }
    const deck = arena === 'forum' ? '#ece4d4' : '#cdb48f';
    stoneBlocks(ctx, x, top, w, h, deck, rnd, tile * 0.86, tile * 0.52);
    // Worn centre track
    ctx.fillStyle = rgba(arena === 'forum' ? '#8c8273' : '#7a5a37', 0.15);
    ctx.fillRect(x + w * 0.22, top, w * 0.56, h);
    // Parapets
    const pw = tile * 0.26;
    for (const px of [x - pw * 0.5, x + w - pw * 0.5]) {
      const pg = ctx.createLinearGradient(px, 0, px + pw, 0);
      pg.addColorStop(0, arena === 'forum' ? '#fffaf0' : '#e8d8bb');
      pg.addColorStop(1, arena === 'forum' ? '#cfc3ab' : '#a98d66');
      ctx.fillStyle = pg;
      ctx.fillRect(px, top - 2, pw, h + 4);
      ctx.fillStyle = arena === 'forum' ? '#d4a63c' : '#8f6d43';
      for (const py of [top - 2, top + h / 2 - pw / 2, top + h + 2 - pw]) {
        ctx.fillRect(px - 1, py, pw + 2, pw);
      }
    }
  }
}

function paintVignette(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(20,8,2,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // warm top light
  const l = ctx.createLinearGradient(0, 0, 0, H);
  l.addColorStop(0, 'rgba(255,214,150,0.07)');
  l.addColorStop(0.5, 'rgba(255,214,150,0)');
  l.addColorStop(1, 'rgba(40,20,10,0.08)');
  ctx.fillStyle = l;
  ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- animated parts

export function brazierSpots(arena: ArenaId, W: number, H: number, tile: number): [number, number][] {
  if (arena === 'forum') return [];
  const inset = arena === 'castra' ? 1.35 : 1.05;
  return [
    [tile * inset, tile * (inset + 0.15)],
    [W - tile * inset, tile * (inset + 0.15)],
    [tile * inset, H - tile * (inset + 0.15)],
    [W - tile * inset, H - tile * (inset + 0.15)],
  ];
}

const WATER: Record<ArenaId, [string, string, string]> = {
  colosseum: ['#0f5c7a', '#1d8fb5', '#0b4a63'],
  forum: ['#1f86b0', '#47b8d8', '#16739a'],
  castra: ['#2f5a46', '#4d7c5e', '#264a3a'],
};

export function drawWater(ctx: CanvasRenderingContext2D, arena: ArenaId, W: number, t: number, tile: number) {
  const top = riverTopY(tile);
  const h = riverH(tile);
  const [c0, c1, c2] = WATER[arena];
  const g = ctx.createLinearGradient(0, top, 0, top + h);
  g.addColorStop(0, c0);
  g.addColorStop(0.5, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.fillRect(0, top, W, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, W, h);
  ctx.clip();
  if (arena === 'forum') {
    // Submerged mosaic tiles
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let x = (t * 6) % (tile * 0.7); x < W; x += tile * 0.7) {
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + h);
      ctx.stroke();
    }
  }
  // Rolling wave bands
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const y = top + ((i + 0.5) / bands) * h;
    ctx.strokeStyle = `rgba(220, 245, 255, ${0.08 + (i % 2) * 0.05})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 6) {
      const yy = y + Math.sin(x * 0.045 + t * (1.4 + i * 0.2) + i * 1.7) * 1.8;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // Drifting highlight streaks
  for (let i = 0; i < 16; i++) {
    const speed = 18 + (i % 4) * 7;
    const rx = ((i * 71 + t * speed) % (W + 60)) - 30;
    const ry = top + 4 + ((i * 13.7) % Math.max(8, h - 8));
    ctx.strokeStyle = `rgba(235, 250, 255, ${0.22 + 0.15 * Math.sin(t * 2 + i)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.quadraticCurveTo(rx + 9, ry - 2.2, rx + 18, ry);
    ctx.stroke();
  }
  // Sparkles
  for (let i = 0; i < 22; i++) {
    const a = Math.sin(t * 3.1 + i * 12.9898) * 0.5 + 0.5;
    if (a < 0.72) continue;
    const sx = ((i * 97.3 + t * 9) % W + W) % W;
    const sy = top + ((i * 31.7) % h);
    ctx.fillStyle = `rgba(255,255,255,${(a - 0.72) * 3})`;
    ctx.fillRect(sx, sy, 2, 2);
  }
  // Foam at the banks
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.6;
  for (const yy of [top + 1.5, top + h - 1.5]) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 5) {
      const y = yy + Math.sin(x * 0.12 + t * 3) * 1.1;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Wakes downstream of the bridge piers
  for (const bx of [LEFT_BRIDGE_X, RIGHT_BRIDGE_X]) {
    const x = bx * tile + (BRIDGE_W / 2) * tile;
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.9 + k / 3) % 1;
      ctx.strokeStyle = `rgba(255,255,255,${0.35 * (1 - ph)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x + ph * tile * 1.6, top + h / 2, tile * 0.3 + ph * tile * 0.6, h * 0.36, 0, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Flickering fires (braziers / campfires); returns emitter points for ember particles. */
export function drawFires(ctx: CanvasRenderingContext2D, arena: ArenaId, W: number, H: number, t: number, tile: number): [number, number][] {
  const spots = brazierSpots(arena, W, H, tile);
  spots.forEach(([fx, fy], i) => {
    const flick = 0.85 + Math.sin(t * 11 + i * 2.1) * 0.12 + Math.sin(t * 23 + i) * 0.06;
    const glow = ctx.createRadialGradient(fx, fy, 1, fx, fy, tile * 1.6 * flick);
    glow.addColorStop(0, 'rgba(255, 214, 120, 0.55)');
    glow.addColorStop(0.5, 'rgba(249, 115, 22, 0.18)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(fx, fy, tile * 1.6 * flick, 0, Math.PI * 2);
    ctx.fill();
    // Tongue-shaped flames
    for (let k = 0; k < 3; k++) {
      const sway = Math.sin(t * 9 + k * 2 + i) * tile * 0.06;
      const hgt = tile * (0.55 + 0.15 * Math.sin(t * 13 + k + i)) * (k === 1 ? 1.15 : 0.8);
      const ox = (k - 1) * tile * 0.12;
      const fg = ctx.createLinearGradient(0, fy, 0, fy - hgt);
      fg.addColorStop(0, '#fff3b0');
      fg.addColorStop(0.45, '#fb923c');
      fg.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(fx + ox - tile * 0.14, fy);
      ctx.quadraticCurveTo(fx + ox - tile * 0.12 + sway, fy - hgt * 0.6, fx + ox + sway * 1.6, fy - hgt);
      ctx.quadraticCurveTo(fx + ox + tile * 0.12 + sway, fy - hgt * 0.6, fx + ox + tile * 0.14, fy);
      ctx.closePath();
      ctx.fill();
    }
  });
  return spots;
}

