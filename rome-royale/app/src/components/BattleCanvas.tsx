import React, { useEffect, useRef, useState } from 'react';
import { CARD_BY_ID } from '../data/cards';
import { ARENA_H, ARENA_W, canDeployAt } from '../engine/sim';
import type { ArenaId, BattleSnapshot, UnitSnap } from '../engine/types';
import { drawFires, drawWater, getArenaLayers } from '../render/arenaArt';
import { FxSystem, drawEffect } from '../render/fx';
import { drawTower, drawUnit, unitScale, type UnitAnim } from '../render/sprites';

interface BattleCanvasProps {
  snapshot: BattleSnapshot;
  selectedCardId: string | null;
  canAffordSelected: boolean;
  arena: ArenaId;
  onDeploy: (x: number, y: number) => void;
  onDropCard: (slot: number, x: number, y: number) => void;
}

interface UnitMem extends UnitAnim {
  x: number;
  y: number;
  hp: number;
  moveTimer: number;
  seen: number;
  card: string;
  fly: boolean;
  bld: boolean;
}

interface RenderMem {
  fx: FxSystem;
  units: Map<number, UnitMem>;
  towers: Map<number, { hp: number; flash: number }>;
  lastT: number;
  frame: number;
}

export const BattleCanvas: React.FC<BattleCanvasProps> = ({
  snapshot,
  selectedCardId,
  canAffordSelected,
  arena,
  onDeploy,
  onDropCard,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapRef = useRef<BattleSnapshot>(snapshot);
  const selRef = useRef<string | null>(selectedCardId);
  const affordRef = useRef<boolean>(canAffordSelected);
  const arenaRef = useRef<ArenaId>(arena);
  const hoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const memRef = useRef<RenderMem>({ fx: new FxSystem(), units: new Map(), towers: new Map(), lastT: 0, frame: 0 });
  const [draggingOver, setDraggingOver] = useState(false);

  snapRef.current = snapshot;
  selRef.current = selectedCardId;
  affordRef.current = canAffordSelected;
  arenaRef.current = arena;

  const clientToWorld = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const wx = Math.max(0.5, Math.min(ARENA_W - 0.5, nx * ARENA_W));
    const rawY = ny * ARENA_H;
    const wy =
      snapRef.current.side === 1
        ? Math.max(0.5, Math.min(ARENA_H - 0.5, ARENA_H - rawY))
        : Math.max(0.5, Math.min(ARENA_H - 0.5, rawY));
    return { x: wx, y: wy };
  };

  useEffect(() => {
    let raf = 0;
    const draw = (nowMs: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cssW = canvas.clientWidth;
        const cssH = canvas.clientHeight;
        if (cssW > 0 && cssH > 0) {
          const targetW = Math.round(cssW * dpr);
          const targetH = Math.round(cssH * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            renderArena(
              ctx,
              cssW,
              cssH,
              dpr,
              nowMs / 1000,
              snapRef.current,
              selRef.current,
              affordRef.current,
              hoverWorldRef.current,
              arenaRef.current,
              memRef.current,
            );
            ctx.restore();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    hoverWorldRef.current = clientToWorld(e.clientX, e.clientY);
  };

  const handlePointerLeave = () => {
    hoverWorldRef.current = null;
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = clientToWorld(e.clientX, e.clientY);
    if (!pt) return;
    onDeploy(pt.x, pt.y);
  };

  const handleDragOver = (e: React.DragEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDraggingOver(true);
    hoverWorldRef.current = clientToWorld(e.clientX, e.clientY);
  };

  const handleDragLeave = () => {
    setDraggingOver(false);
    hoverWorldRef.current = null;
  };

  const handleDrop = (e: React.DragEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setDraggingOver(false);
    const slotStr = e.dataTransfer.getData('text/plain');
    const slot = Number.parseInt(slotStr, 10);
    const pt = clientToWorld(e.clientX, e.clientY);
    if (pt && !Number.isNaN(slot) && slot >= 0 && slot < 4) {
      onDropCard(slot, pt.x, pt.y);
    } else if (pt) {
      onDeploy(pt.x, pt.y);
    }
  };

  return (
    <div
      className={`arena-frame relative mx-auto h-full max-h-full aspect-[9/16] rounded-2xl overflow-hidden transition-shadow ${
        draggingOver ? 'arena-frame-drop' : ''
      } bg-[#2b1a10] select-none`}
    >
      <canvas
        ref={canvasRef}
        data-testid="battle-canvas"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`w-full h-full block touch-none ${selectedCardId ? 'cursor-crosshair' : 'cursor-pointer'}`}
      />
    </div>
  );
};

const FORMATION: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-0.7, 0],
    [0.7, 0],
  ],
  3: [
    [0, -0.55],
    [-0.7, 0.45],
    [0.7, 0.45],
  ],
  6: [
    [-0.9, -0.5],
    [0, -0.65],
    [0.9, -0.5],
    [-0.85, 0.5],
    [0, 0.65],
    [0.85, 0.5],
  ],
};

function renderArena(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  dpr: number,
  t: number,
  snap: BattleSnapshot,
  selectedCardId: string | null,
  canAfford: boolean,
  hoverWorld: { x: number; y: number } | null,
  arena: ArenaId,
  mem: RenderMem,
) {
  const tile = W / ARENA_W;
  const flip = snap.side === 1;
  const sx = (wx: number) => (wx / ARENA_W) * W;
  const sy = (wy: number) => ((flip ? ARENA_H - wy : wy) / ARENA_H) * H;
  const toWorldY = (py: number) => (flip ? ARENA_H - py / tile : py / tile);
  const isFriendly = (side: 0 | 1) => side === snap.side;
  const fx = mem.fx;

  const dt = mem.lastT > 0 ? Math.min(0.1, Math.max(0, t - mem.lastT)) : 1 / 60;
  mem.lastT = t;
  mem.frame++;

  // ---- animation memory: walking, hit flashes, deaths
  for (const u of snap.units) {
    let m = mem.units.get(u.id);
    if (!m) {
      m = { x: u.x, y: u.y, hp: u.hp, walk: Math.random() * 6, moving: false, flash: 0, moveTimer: 0, seen: mem.frame, card: u.card, fly: u.fly, bld: u.bld };
      mem.units.set(u.id, m);
    }
    const moved = Math.hypot(u.x - m.x, u.y - m.y);
    if (moved > 0.0005 && moved < 3) {
      m.walk += moved * 3.4;
      m.moveTimer = 0.18;
    }
    m.moveTimer = Math.max(0, m.moveTimer - dt);
    m.moving = m.moveTimer > 0 && !(u.jmp && u.jmp > 0);
    if (u.hp < m.hp - 0.5) {
      const lost = m.hp - u.hp;
      m.flash = 1;
      if (lost >= 30) fx.burst(u.x, u.y, Math.min(6, 2 + Math.floor(lost / 80)), 'spark', ['#fff7cc', '#fde047', '#f8fafc'], 3.2, 0.3, 0.05, { z: u.fly ? 1 : 0.6, vz: 1.5, gravity: 6 });
      if (lost >= 200) fx.floatText(u.x, u.y - 1.3, `-${Math.round(lost)}`, '#fecaca', 0.8, 0.8);
    }
    m.flash = Math.max(0, m.flash - dt * 7);
    m.x = u.x;
    m.y = u.y;
    m.hp = u.hp;
    m.seen = mem.frame;
  }
  for (const [id, m] of mem.units) {
    if (m.seen !== mem.frame) {
      // Fallen unit: dust puff and rising glints (no gore)
      const big = unitScale(m.card);
      fx.burst(m.x, m.y, Math.round(8 * big), 'dust', ['#d6c3a0', '#b49b78', '#efe4cc'], 2.2 * big, 0.7, 0.18 * big, { grow: 0.6, z: m.fly ? 1 : 0.1 });
      fx.burst(m.x, m.y, 5, 'glint', ['#fef9c3', '#ffffff'], 0.6, 0.9, 0.06, { vz: 2.4, z: 0.4 });
      if (big >= 1.5) fx.addShake(4);
      mem.units.delete(id);
    }
  }
  for (const tw of snap.towers) {
    let m = mem.towers.get(tw.id);
    if (!m) {
      m = { hp: tw.hp, flash: 0 };
      mem.towers.set(tw.id, m);
    }
    if (tw.hp < m.hp - 0.5) {
      m.flash = 1;
      if (m.hp - tw.hp >= 150) fx.floatText(tw.x, tw.y - 2.3, `-${Math.round(m.hp - tw.hp)}`, '#fecaca', 0.85, 0.9);
    }
    m.flash = Math.max(0, m.flash - dt * 6);
    m.hp = tw.hp;
    // Smoke from badly damaged towers
    if (tw.hp > 0 && tw.hp / tw.maxHp < 0.4 && Math.random() < dt * 9) {
      fx.emit({ x: tw.x + (Math.random() - 0.5) * 1.2, y: tw.y, z: 1.6, vz: 1.1, vx: 0.2, kind: 'smoke', color: '#57534e', size: 0.18, grow: 1.1, life: 1.6, max: 1.6, drag: 0.4 });
    }
    if (tw.hp <= 0 && Math.random() < dt * 4) {
      fx.emit({ x: tw.x + (Math.random() - 0.5), y: tw.y + 0.4, z: 0.3, vz: 0.8, kind: 'smoke', color: '#44403c', size: 0.15, grow: 0.9, life: 1.8, max: 1.8, drag: 0.3 });
    }
  }
  fx.onEffects(snap.effects, snap.side);
  fx.trackProjectiles(snap.projectiles, dt);

  // ---- ambient life
  if (arena === 'forum' && Math.random() < dt * 3) {
    fx.emit({ x: Math.random() * ARENA_W, y: Math.random() * 4, z: 3, vx: 0.6, vy: 1.2, vz: -0.25, kind: 'leaf', color: Math.random() < 0.5 ? '#fbcfe8' : '#fef9c3', size: 0.07, life: 6, max: 6, drag: 0, vrot: 2 });
  }
  if (arena === 'castra' && Math.random() < dt * 1.5) {
    fx.emit({ x: Math.random() * ARENA_W, y: Math.random() * 4, z: 3, vx: 0.8, vy: 1.1, vz: -0.3, kind: 'leaf', color: '#86a34a', size: 0.07, life: 6, max: 6, drag: 0, vrot: 3 });
  }
  if (Math.random() < dt * 4) {
    fx.emit({ x: Math.random() * ARENA_W, y: Math.random() * ARENA_H, z: 0.5 + Math.random(), vx: 0.25, vz: 0.1, kind: 'glint', color: '#fff7e0', size: 0.03, life: 2.5, max: 2.5, drag: 0 });
  }
  fx.update(dt);

  // ---- draw
  ctx.fillStyle = '#20140c';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (fx.shake > 0) {
    ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  }
  const layers = getArenaLayers(arena, W, H, dpr);
  ctx.drawImage(layers.ground, 0, 0, W, H);
  drawWater(ctx, arena, W, t, tile);
  ctx.drawImage(layers.bridges, 0, 0, W, H);
  fx.drawDecals(ctx, sx, sy, tile, t);

  const fireSpots = drawFires(ctx, arena, W, H, t, tile);
  if (fireSpots.length && Math.random() < dt * 14) {
    const [fxp, fyp] = fireSpots[Math.floor(Math.random() * fireSpots.length)];
    fx.emit({ x: fxp / tile + (Math.random() - 0.5) * 0.3, y: toWorldY(fyp), z: 0.5, vz: 1.4 + Math.random(), vx: (Math.random() - 0.5) * 0.6, kind: arena === 'castra' && Math.random() < 0.4 ? 'smoke' : 'ember', color: arena === 'castra' ? '#78716c' : '#fb923c', size: arena === 'castra' ? 0.12 : 0.045, grow: arena === 'castra' ? 0.8 : 0, life: 1.4, max: 1.4, drag: 0.6 });
  }

  // Deploy zones & placement preview
  const selDef = selectedCardId ? CARD_BY_ID[selectedCardId] : null;
  if (selDef && selDef.kind !== 'spell') {
    const pulse = 0.12 + Math.sin(t * 5) * 0.04;
    const enemyLeftDead = (snap.towers[snap.side === 0 ? 3 : 0]?.hp ?? 1) <= 0;
    const enemyRightDead = (snap.towers[snap.side === 0 ? 4 : 1]?.hp ?? 1) <= 0;
    const ownTop = sy(flip ? 14.8 : 17.2);
    // enemy half tint
    ctx.fillStyle = 'rgba(220, 38, 38, 0.10)';
    ctx.fillRect(0, 0, W, ownTop - tile * 2.2);
    ctx.fillStyle = canAfford ? `rgba(74, 222, 128, ${pulse})` : 'rgba(245, 158, 11, 0.1)';
    ctx.fillRect(tile * 0.5, ownTop, W - tile, H - ownTop - tile * 0.8);
    for (const [dead, left] of [
      [enemyLeftDead, true],
      [enemyRightDead, false],
    ] as [boolean, boolean][]) {
      if (!dead) continue;
      const yTop = sy(flip ? 21.2 : 10.8);
      const yBot = sy(flip ? 17.0 : 15.0);
      ctx.fillStyle = `rgba(250, 204, 21, ${pulse + 0.06})`;
      ctx.fillRect(left ? tile * 0.5 : W / 2, Math.min(yTop, yBot), W / 2 - tile * 0.5, Math.abs(yBot - yTop));
    }
    ctx.save();
    ctx.strokeStyle = canAfford ? 'rgba(134, 239, 172, 0.85)' : 'rgba(251, 191, 36, 0.6)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -t * 20;
    ctx.strokeRect(tile * 0.55, ownTop, W - tile * 1.1, H - ownTop - tile * 0.9);
    ctx.restore();
  }

  // Caesar rally aura & Testudo radius underlays
  for (const u of snap.units) {
    const aura = u.card === 'julius_caesar' ? 4.0 : u.shd && u.shd > 0 ? 3.5 : 0;
    if (!aura || u.dep > 0) continue;
    const ux = sx(u.x);
    const uy = sy(u.y);
    const r = aura * tile;
    const friendly = isFriendly(u.side);
    ctx.save();
    const g = ctx.createRadialGradient(ux, uy, tile * 0.4, ux, uy, r);
    g.addColorStop(0, friendly ? 'rgba(250,204,21,0.22)' : 'rgba(239,68,68,0.18)');
    g.addColorStop(1, 'rgba(250,204,21,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(ux, uy, r, r * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = friendly ? 'rgba(253,224,71,0.55)' : 'rgba(248,113,113,0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -t * 12;
    ctx.beginPath();
    ctx.ellipse(ux, uy, r, r * 0.75, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Depth-sorted towers + ground units
  type Drawable = { y: number; draw: () => void };
  const list: Drawable[] = [];
  for (const tw of snap.towers) {
    const flash = mem.towers.get(tw.id)?.flash ?? 0;
    list.push({ y: sy(tw.y) + tile * (tw.king ? 0.95 : 0.75), draw: () => drawTower(ctx, tw, sx(tw.x), sy(tw.y), tile, t, isFriendly(tw.side), flash, arena) });
  }
  const anim = (u: UnitSnap): UnitAnim => mem.units.get(u.id) ?? { walk: 0, moving: false, flash: 0 };
  for (const u of snap.units) {
    if (u.fly || (u.jmp && u.jmp > 0)) continue;
    list.push({ y: sy(u.y), draw: () => drawUnit(ctx, u, sx(u.x), sy(u.y), tile, t, isFriendly(u.side), flip, anim(u)) });
  }
  list.sort((a, b) => a.y - b.y);
  for (const d of list) d.draw();

  // Ghost preview of the selected troop at the cursor
  if (selDef && hoverWorld) {
    const valid = canDeployAt(snap.towers, snap.side, selDef.id, hoverWorld.x, hoverWorld.y);
    const ok = valid && canAfford;
    const hx = sx(hoverWorld.x);
    const hy = sy(hoverWorld.y);
    if (selDef.kind === 'spell') {
      ctx.save();
      ctx.fillStyle = ok ? 'rgba(250, 204, 21, 0.2)' : 'rgba(239, 68, 68, 0.2)';
      ctx.strokeStyle = ok ? '#fde047' : '#ef4444';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -t * 18;
      ctx.beginPath();
      ctx.ellipse(hx, hy, selDef.splashRadius * tile, selDef.splashRadius * tile * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (valid) {
      const offs = FORMATION[selDef.count] ?? FORMATION[1];
      const fwd = snap.side === 0 ? -1 : 1;
      for (const [ox, oy] of offs) {
        const ghost: UnitSnap = {
          id: -1,
          card: selDef.id,
          side: snap.side,
          x: hoverWorld.x + ox,
          y: hoverWorld.y + oy,
          hp: 1,
          maxHp: 1,
          fly: selDef.flying,
          bld: selDef.kind === 'building',
          dep: 0,
          stun: 0,
          chg: false,
          atk: 0,
          dx: 0,
          dy: fwd,
        };
        drawUnit(ctx, ghost, sx(ghost.x), sy(ghost.y), tile, t, true, flip, { walk: 0, moving: false, flash: 0 }, true);
      }
    }
    if (selDef.kind !== 'spell') {
      ctx.save();
      ctx.strokeStyle = ok ? '#86efac' : '#f87171';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(hx, hy, tile * 0.95, tile * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.font = `800 ${Math.max(10, Math.round(tile * 0.46))}px Cinzel, Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(15,8,4,0.85)';
    const label = ok ? selDef.name : valid ? 'Need Aureus' : 'Enemy Zone';
    const ly = hy - tile * (selDef.kind === 'spell' ? selDef.splashRadius * 0.8 + 0.4 : 2.6 * Math.max(1, unitScale(selDef.id)));
    ctx.strokeText(label, hx, ly);
    ctx.fillStyle = ok ? '#ffffff' : '#fecaca';
    ctx.fillText(label, hx, ly);
    ctx.restore();
  }

  // Airborne: flying troops and leaping colossi
  const air = snap.units.filter((u) => u.fly || (u.jmp && u.jmp > 0)).sort((a, b) => sy(a.y) - sy(b.y));
  for (const u of air) drawUnit(ctx, u, sx(u.x), sy(u.y), tile, t, isFriendly(u.side), flip, anim(u));

  for (const pr of snap.projectiles) fx.drawProjectile(ctx, pr, sx, sy, tile, isFriendly(pr.side), t);
  for (const e of snap.effects) drawEffect(ctx, e, sx(e.x), sy(e.y), tile, isFriendly(e.side), t);
  fx.drawParticles(ctx, sx, sy, tile);
  fx.drawFloaters(ctx, sx, sy, tile);
  ctx.restore();

  // Lighting, overtime pulse and impact flash
  ctx.drawImage(layers.vignette, 0, 0, W, H);
  if (snap.overtime || snap.elixirMult >= 2) {
    const col = snap.overtime ? '239,68,68' : '217,70,239';
    const a = (snap.overtime ? 0.22 : 0.12) * (0.6 + 0.4 * Math.sin(t * 3));
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, `rgba(${col},0)`);
    g.addColorStop(1, `rgba(${col},${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (fx.flash > 0) {
    ctx.fillStyle = `rgba(${fx.flashColor},${fx.flash})`;
    ctx.fillRect(0, 0, W, H);
  }
}
