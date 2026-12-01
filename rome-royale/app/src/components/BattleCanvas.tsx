import React, { useEffect, useRef, useState } from 'react';
import { CARD_BY_ID } from '../data/cards';
import {
  ARENA_H,
  ARENA_W,
  LEFT_BRIDGE_X,
  RIGHT_BRIDGE_X,
  RIVER_Y,
  canDeployAt,
} from '../engine/sim';
import type { BattleSnapshot, EffectSnap, ProjectileSnap, TowerSnap, UnitSnap } from '../engine/types';

interface BattleCanvasProps {
  snapshot: BattleSnapshot;
  selectedCardId: string | null;
  canAffordSelected: boolean;
  onDeploy: (x: number, y: number) => void;
  onDropCard: (slot: number, x: number, y: number) => void;
}

export const BattleCanvas: React.FC<BattleCanvasProps> = ({
  snapshot,
  selectedCardId,
  canAffordSelected,
  onDeploy,
  onDropCard,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapRef = useRef<BattleSnapshot>(snapshot);
  const selRef = useRef<string | null>(selectedCardId);
  const affordRef = useRef<boolean>(canAffordSelected);
  const hoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const [draggingOver, setDraggingOver] = useState(false);

  snapRef.current = snapshot;
  selRef.current = selectedCardId;
  affordRef.current = canAffordSelected;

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
              nowMs / 1000,
              snapRef.current,
              selRef.current,
              affordRef.current,
              hoverWorldRef.current,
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
      className={`relative mx-auto h-full max-h-full aspect-[9/16] rounded-2xl overflow-hidden border-[3px] transition-shadow ${
        draggingOver
          ? 'border-yellow-300 shadow-[0_0_32px_rgba(250,204,21,0.55)]'
          : 'border-amber-600/80 shadow-[0_14px_48px_rgba(0,0,0,0.75)]'
      } bg-[#2b1a10] select-none`}
    >
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`w-full h-full block touch-none ${
          selectedCardId ? 'cursor-crosshair' : 'cursor-pointer'
        }`}
      />
    </div>
  );
};

function renderArena(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  snap: BattleSnapshot,
  selectedCardId: string | null,
  canAfford: boolean,
  hoverWorld: { x: number; y: number } | null,
) {
  const tileW = W / ARENA_W;
  const tileH = H / ARENA_H;
  const tile = Math.min(tileW, tileH);
  const flip = snap.side === 1;

  const sx = (wx: number) => (wx / ARENA_W) * W;
  const sy = (wy: number) => ((flip ? ARENA_H - wy : wy) / ARENA_H) * H;
  const isFriendly = (side: 0 | 1) => side === snap.side;

  // 1. Terracotta Colosseum Arena Floor
  const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.08, W * 0.5, H * 0.5, H * 0.65);
  bgGrad.addColorStop(0, '#d8b27c');
  bgGrad.addColorStop(0.65, '#b88952');
  bgGrad.addColorStop(1, '#855830');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle alternating Roman paving tiles
  for (let gx = 0; gx < ARENA_W; gx++) {
    for (let gy = 0; gy < ARENA_H; gy++) {
      if ((gx + gy) % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 240, 200, 0.055)';
        ctx.fillRect(gx * tileW, gy * tileH, tileW, tileH);
      }
    }
  }

  // Decorative Stone Roman Roads leading to both bridges
  ctx.fillStyle = 'rgba(226, 203, 168, 0.24)';
  const roadW = tileW * 2.1;
  ctx.fillRect(sx(LEFT_BRIDGE_X) - roadW / 2, tileH * 3.5, roadW, H - tileH * 7);
  ctx.fillRect(sx(RIGHT_BRIDGE_X) - roadW / 2, tileH * 3.5, roadW, H - tileH * 7);
  // Horizontal connecting plaza behind watchtowers
  ctx.fillRect(sx(LEFT_BRIDGE_X) - roadW / 2, sy(7) - tileH * 0.85, sx(RIGHT_BRIDGE_X) - sx(LEFT_BRIDGE_X) + roadW, tileH * 1.7);
  ctx.fillRect(sx(LEFT_BRIDGE_X) - roadW / 2, sy(25) - tileH * 0.85, sx(RIGHT_BRIDGE_X) - sx(LEFT_BRIDGE_X) + roadW, tileH * 1.7);

  // Colosseum Marble Colonnade Border Walls (left & right rims)
  ctx.fillStyle = '#5c3c24';
  ctx.fillRect(0, 0, tileW * 0.45, H);
  ctx.fillRect(W - tileW * 0.45, 0, tileW * 0.45, H);
  ctx.fillStyle = '#d6c3a3';
  for (let py = 1.5; py < ARENA_H; py += 3.0) {
    ctx.beginPath();
    ctx.arc(tileW * 0.25, py * tileH, tile * 0.24, 0, Math.PI * 2);
    ctx.arc(W - tileW * 0.25, py * tileH, tile * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Tiber River across center (y = 15..17)
  const riverTop = sy(flip ? RIVER_Y + 1.05 : RIVER_Y - 1.05);
  const riverH = tileH * 2.1;
  // River stone embankments
  ctx.fillStyle = '#735a42';
  ctx.fillRect(0, riverTop - 3, W, riverH + 6);
  const waterGrad = ctx.createLinearGradient(0, riverTop, 0, riverTop + riverH);
  waterGrad.addColorStop(0, '#0f5c7a');
  waterGrad.addColorStop(0.5, '#1982a8');
  waterGrad.addColorStop(1, '#0b4a63');
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, riverTop, W, riverH);

  // Flowing Tiber ripples
  ctx.strokeStyle = 'rgba(186, 238, 255, 0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 12; i++) {
    const rx = ((i * 58 + t * 24) % (W + 40)) - 20;
    const ry = riverTop + ((i * 7) % Math.max(8, riverH - 6)) + 3;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.quadraticCurveTo(rx + 12, ry - 2.5, rx + 24, ry);
    ctx.stroke();
  }

  // Center SPQR Colosseum Golden Medallion on the river island
  ctx.save();
  ctx.translate(W * 0.5, H * 0.5);
  ctx.fillStyle = 'rgba(120, 74, 34, 0.85)';
  ctx.strokeStyle = '#f5c451';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, tile * 1.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.font = `900 ${Math.max(8, Math.round(tile * 0.56))}px Cinzel, Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SPQR', 0, 0.5);
  ctx.restore();

  // 3. Two Arched Roman Stone Bridges
  for (const bx of [LEFT_BRIDGE_X, RIGHT_BRIDGE_X]) {
    const cx = sx(bx);
    const bw = tileW * 2.55;
    const bh = riverH + tileH * 0.85;
    const top = riverTop - tileH * 0.42;

    // Bridge drop shadow in water
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(cx - bw / 2 + 3, top + 3, bw, bh);

    // Bridge travertine deck
    ctx.fillStyle = '#d7c3a2';
    ctx.fillRect(cx - bw / 2, top, bw, bh);

    // Cobblestone arch planks
    ctx.strokeStyle = 'rgba(92, 64, 38, 0.45)';
    ctx.lineWidth = 1;
    for (let k = 1; k < 5; k++) {
      const py = top + (bh * k) / 5;
      ctx.beginPath();
      ctx.moveTo(cx - bw / 2 + 3, py);
      ctx.lineTo(cx + bw / 2 - 3, py);
      ctx.stroke();
    }

    // Twin marble side parapets + gold studs
    ctx.fillStyle = '#f2e4ca';
    ctx.fillRect(cx - bw / 2 - 2, top, 4.5, bh);
    ctx.fillRect(cx + bw / 2 - 2.5, top, 4.5, bh);
    ctx.fillStyle = '#d49b28';
    ctx.fillRect(cx - bw / 2 - 2, top + 2, 4.5, 4);
    ctx.fillRect(cx - bw / 2 - 2, top + bh - 6, 4.5, 4);
    ctx.fillRect(cx + bw / 2 - 2.5, top + 2, 4.5, 4);
    ctx.fillRect(cx + bw / 2 - 2.5, top + bh - 6, 4.5, 4);
  }

  // Flickering Colosseum Corner Braziers
  const corners = [
    [tileW * 0.9, tileH * 1.1],
    [W - tileW * 0.9, tileH * 1.1],
    [tileW * 0.9, H - tileH * 1.1],
    [W - tileW * 0.9, H - tileH * 1.1],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [fx, fy] = corners[i];
    const flicker = 0.85 + Math.sin(t * 11 + i * 2.1) * 0.18;
    const glow = ctx.createRadialGradient(fx, fy, 1, fx, fy, tile * 1.3 * flicker);
    glow.addColorStop(0, 'rgba(255, 224, 110, 0.85)');
    glow.addColorStop(0.45, 'rgba(249, 115, 22, 0.35)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(fx, fy, tile * 1.3 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3c2415';
    ctx.beginPath();
    ctx.arc(fx, fy, tile * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(fx, fy, tile * 0.18 * flicker, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Valid Deployment Territory Overlay when a card is selected
  const selDef = selectedCardId ? CARD_BY_ID[selectedCardId] : null;
  if (selDef) {
    if (selDef.kind !== 'spell') {
      const pulse = 0.14 + Math.sin(t * 5) * 0.05;
      const enemyLeftDead = (snap.towers[snap.side === 0 ? 3 : 0]?.hp ?? 1) <= 0;
      const enemyRightDead = (snap.towers[snap.side === 0 ? 4 : 1]?.hp ?? 1) <= 0;

      // Highlight player's bottom half (always bottom visually!)
      ctx.fillStyle = canAfford ? `rgba(34, 197, 94, ${pulse})` : 'rgba(245, 158, 11, 0.1)';
      ctx.fillRect(tileW * 0.5, sy(flip ? 14.8 : 17.2), W - tileW, H - sy(flip ? 14.8 : 17.2) - tileH * 0.8);

      // Pocket highlights across river if enemy watchtower fell
      if (enemyLeftDead) {
        const yTop = sy(flip ? 21.2 : 10.8);
        const yBot = sy(flip ? 17.0 : 15.0);
        ctx.fillStyle = `rgba(250, 204, 21, ${pulse + 0.06})`;
        ctx.fillRect(tileW * 0.5, Math.min(yTop, yBot), W * 0.5 - tileW * 0.5, Math.abs(yBot - yTop));
      }
      if (enemyRightDead) {
        const yTop = sy(flip ? 21.2 : 10.8);
        const yBot = sy(flip ? 17.0 : 15.0);
        ctx.fillStyle = `rgba(250, 204, 21, ${pulse + 0.06})`;
        ctx.fillRect(W * 0.5, Math.min(yTop, yBot), W * 0.5 - tileW * 0.5, Math.abs(yBot - yTop));
      }

      // Red dashed border along river deploy line
      ctx.save();
      ctx.strokeStyle = canAfford ? 'rgba(74, 222, 128, 0.7)' : 'rgba(251, 191, 36, 0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.strokeRect(
        tileW * 0.55,
        sy(flip ? 14.8 : 17.2),
        W - tileW * 1.1,
        H - sy(flip ? 14.8 : 17.2) - tileH * 0.9,
      );
      ctx.restore();
    }

    // Hover Reticle / Spell AoE Preview
    if (hoverWorld) {
      const valid = canDeployAt(snap.towers, snap.side, selDef.id, hoverWorld.x, hoverWorld.y);
      const hx = sx(hoverWorld.x);
      const hy = sy(hoverWorld.y);
      const ok = valid && canAfford;

      if (selDef.kind === 'spell') {
        const radPx = selDef.splashRadius * tile;
        ctx.save();
        ctx.fillStyle = ok ? 'rgba(250, 204, 21, 0.22)' : 'rgba(239, 68, 68, 0.2)';
        ctx.strokeStyle = ok ? '#fde047' : '#ef4444';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(hx, hy, radPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(hx - 8, hy);
        ctx.lineTo(hx + 8, hy);
        ctx.moveTo(hx, hy - 8);
        ctx.lineTo(hx, hy + 8);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = ok ? 'rgba(74, 222, 128, 0.34)' : 'rgba(239, 68, 68, 0.32)';
        ctx.strokeStyle = ok ? '#4ade80' : '#f87171';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hx, hy, tile * 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.max(9, Math.round(tile * 0.45))}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(ok ? selDef.name : valid ? 'Need Aureus' : 'Enemy Zone', hx, hy - tile * 1.15);
        ctx.restore();
      }
    }
  }

  // 5. Caesar Rally Aura Underlay
  for (const u of snap.units) {
    if (u.card === 'julius_caesar' && u.dep <= 0 && u.hp > 0) {
      const ux = sx(u.x);
      const uy = sy(u.y);
      const auraR = 4.0 * tile;
      const friendly = isFriendly(u.side);
      ctx.save();
      const grad = ctx.createRadialGradient(ux, uy, tile * 0.4, ux, uy, auraR);
      grad.addColorStop(0, friendly ? 'rgba(250, 204, 21, 0.25)' : 'rgba(239, 68, 68, 0.2)');
      grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ux, uy, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = friendly ? 'rgba(253, 224, 71, 0.55)' : 'rgba(248, 113, 113, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(ux, uy, auraR, t * 0.7, t * 0.7 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 6. Roman Towers (Aquila Watchtowers + Emperor Pantheon Citadel)
  for (const tw of snap.towers) {
    drawRomanTower(ctx, tw, sx(tw.x), sy(tw.y), tile, t, isFriendly(tw.side));
  }

  // 7. Ground Units (sorted by screen Y for clean pseudo-3D overlap)
  const groundUnits = snap.units
    .filter((u) => !u.fly)
    .sort((a, b) => sy(a.y) - sy(b.y));
  for (const u of groundUnits) {
    drawRomanUnit(ctx, u, sx(u.x), sy(u.y), tile, t, isFriendly(u.side), flip);
  }

  // 8. Flying Units (Aquila Eagles)
  const airUnits = snap.units
    .filter((u) => u.fly)
    .sort((a, b) => sy(a.y) - sy(b.y));
  for (const u of airUnits) {
    drawRomanUnit(ctx, u, sx(u.x), sy(u.y), tile, t, isFriendly(u.side), flip);
  }

  // 9. Projectiles (Arrows, Bolts, Boulders, Firebolts, Greek Fire, Pilum Barrage, Lightning)
  for (const pr of snap.projectiles) {
    drawProjectile(ctx, pr, sx, sy, tile, isFriendly(pr.side));
  }

  // 10. Visual Impact Effects
  for (const fx of snap.effects) {
    drawEffect(ctx, fx, sx(fx.x), sy(fx.y), tile, isFriendly(fx.side));
  }
}

function drawRomanTower(
  ctx: CanvasRenderingContext2D,
  tw: TowerSnap,
  x: number,
  y: number,
  tile: number,
  t: number,
  friendly: boolean,
) {
  const size = tw.king ? tile * 1.45 : tile * 1.1;

  if (tw.hp <= 0) {
    // Crumbled Marble Ruins
    ctx.save();
    ctx.fillStyle = 'rgba(42, 27, 17, 0.72)';
    ctx.beginPath();
    ctx.ellipse(x, y + size * 0.15, size * 1.05, size * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9e8c74';
    for (let i = 0; i < 6; i++) {
      const ang = i * 1.05;
      ctx.fillRect(
        x + Math.cos(ang) * size * 0.45 - 4,
        y + Math.sin(ang) * size * 0.3 - 3,
        8,
        6,
      );
    }
    ctx.fillStyle = 'rgba(255, 140, 40, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, size * (0.28 + Math.sin(t * 6) * 0.05), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const teamMain = friendly ? '#2563eb' : '#dc2626';
  const teamDark = friendly ? '#1e3a8a' : '#7f1d1d';
  const teamLight = friendly ? '#60a5fa' : '#f87171';

  ctx.save();
  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.72, size * 1.05, size * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // Travertine marble plinth base
  ctx.fillStyle = '#d8c5a7';
  ctx.strokeStyle = '#5c4228';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - size * 0.9, y - size * 0.75, size * 1.8, size * 1.48, 6);
  ctx.fill();
  ctx.stroke();

  // Fluted Roman Marble Columns on front
  ctx.fillStyle = '#f3e7d1';
  const cols = tw.king ? [-0.62, -0.22, 0.22, 0.62] : [-0.55, 0, 0.55];
  for (const cx of cols) {
    ctx.fillRect(x + cx * size - size * 0.1, y - size * 0.35, size * 0.2, size * 0.95);
  }

  // Imperial Team Banner Roof / Dome
  ctx.fillStyle = teamMain;
  ctx.strokeStyle = '#f5c451';
  ctx.lineWidth = 2;
  if (tw.king) {
    // Pantheon Dome
    ctx.beginPath();
    ctx.arc(x, y - size * 0.25, size * 0.78, Math.PI, 0);
    ctx.lineTo(x + size * 0.85, y + size * 0.02);
    ctx.lineTo(x - size * 0.85, y + size * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Sloped Watchtower Roof
    ctx.beginPath();
    ctx.roundRect(x - size * 0.82, y - size * 0.78, size * 1.64, size * 0.85, 5);
    ctx.fill();
    ctx.stroke();
  }

  // Center Crest (Golden Emperor Crown for King / Golden Aquila Diamond for Watchtower)
  ctx.fillStyle = tw.king ? (tw.active ? '#fde047' : '#d4a74a') : '#fde047';
  ctx.strokeStyle = teamDark;
  ctx.lineWidth = 1.4;
  if (tw.king) {
    ctx.beginPath();
    ctx.moveTo(x - size * 0.34, y - size * 0.14);
    ctx.lineTo(x - size * 0.38, y - size * 0.56);
    ctx.lineTo(x - size * 0.12, y - size * 0.34);
    ctx.lineTo(x, y - size * 0.64);
    ctx.lineTo(x + size * 0.12, y - size * 0.34);
    ctx.lineTo(x + size * 0.38, y - size * 0.56);
    ctx.lineTo(x + size * 0.34, y - size * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!tw.active) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.font = `700 ${Math.max(7, Math.round(tile * 0.34))}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('ZZZ', x, y - size * 0.72);
    }
  } else {
    // Golden Eagle Wing Badge
    ctx.beginPath();
    ctx.moveTo(x, y - size * 0.62);
    ctx.lineTo(x + size * 0.42, y - size * 0.35);
    ctx.lineTo(x, y - size * 0.15);
    ctx.lineTo(x - size * 0.42, y - size * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Stun sparks
  if (tw.stun > 0) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y - size * 0.2, size * 0.92, t * 9, t * 9 + Math.PI * 1.4);
    ctx.stroke();
  }

  // Crisp HP Bar above tower
  const barW = tw.king ? tile * 2.8 : tile * 2.15;
  const barH = 6.5;
  const bx = x - barW / 2;
  const by = y - size * 1.08;
  const pct = Math.max(0, Math.min(1, tw.hp / tw.maxHp));

  ctx.fillStyle = 'rgba(10, 6, 4, 0.88)';
  ctx.beginPath();
  ctx.roundRect(bx - 1.5, by - 1.5, barW + 3, barH + 3, 4);
  ctx.fill();

  ctx.fillStyle = teamLight;
  ctx.beginPath();
  ctx.roundRect(bx, by, barW * pct, barH, 3);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.max(8, Math.round(tile * 0.4))}px JetBrains Mono, monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.ceil(tw.hp)}`, x, by - 3);
  ctx.restore();
}

function drawRomanUnit(
  ctx: CanvasRenderingContext2D,
  u: UnitSnap,
  x: number,
  y: number,
  tile: number,
  t: number,
  friendly: boolean,
  flip: boolean,
) {
  const team = friendly ? '#2563eb' : '#dc2626';
  const teamBright = friendly ? '#60a5fa' : '#f87171';
  const teamDark = friendly ? '#1e3a8a' : '#7f1d1d';
  const isBig =
    u.card === 'war_elephant' || u.card === 'praetorian_titan' || u.card === 'julius_caesar';
  const isMed =
    u.card === 'equites_chariot' ||
    u.card === 'gladiator' ||
    u.card === 'centurion' ||
    u.card === 'onager_catapult' ||
    u.card === 'scorpio_ballista';
  const baseR = isBig ? tile * 0.66 : isMed ? tile * 0.5 : tile * 0.36;

  // Attack lunge offset
  const lunge = u.atk > 0 ? Math.sin((u.atk / 0.28) * Math.PI) * tile * 0.28 : 0;
  const dirY = flip ? -u.dy : u.dy;
  const drawX = x + u.dx * lunge;
  const flyLift = u.fly ? tile * 0.72 + Math.sin(t * 7 + u.id) * 2.5 : 0;
  const drawY = y + dirY * lunge - flyLift;

  ctx.save();
  // Ground shadow
  ctx.fillStyle = u.fly ? 'rgba(0,0,0,0.26)' : 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(x, y + baseR * 0.62, baseR * 0.95, baseR * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Deploying clock ring
  if (u.dep > 0) {
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(drawX, drawY, baseR * 1.28, -Math.PI / 2, -Math.PI / 2 + (1 - u.dep / 0.85) * Math.PI * 2);
    ctx.stroke();
  }

  // Equites Chariot 2x Charge Flame Trail!
  if (u.chg) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(drawX, drawY, baseR * 1.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Team Base Disc
  ctx.fillStyle = team;
  ctx.strokeStyle = u.card === 'julius_caesar' ? '#fde047' : '#f5deb3';
  ctx.lineWidth = u.card === 'julius_caesar' ? 2.6 : 1.5;
  ctx.beginPath();
  ctx.arc(drawX, drawY, baseR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Card-Specific Roman Unit Visual Silhouette
  switch (u.card) {
    case 'julius_caesar': {
      // Imperial purple cloak + golden laurel crown + gleaming gladius
      ctx.fillStyle = '#6b21a8';
      ctx.beginPath();
      ctx.arc(drawX, drawY + baseR * 0.15, baseR * 0.82, 0.2, Math.PI - 0.2);
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(drawX, drawY - baseR * 0.1, baseR * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(drawX, drawY - baseR * 0.15, baseR * 0.56, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      // Gladius sword
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(drawX + baseR * 0.5, drawY);
      ctx.lineTo(drawX + baseR * 1.2, drawY - baseR * 0.5);
      ctx.stroke();
      break;
    }
    case 'war_elephant': {
      // Grey war elephant body + ears + tusks + red/blue howdah turret
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(drawX, drawY, baseR * 0.92, baseR * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      // Ivory tusks
      ctx.strokeStyle = '#fefce8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(drawX - baseR * 0.45, drawY - baseR * 0.3);
      ctx.lineTo(drawX - baseR * 0.72, drawY - baseR * 0.92);
      ctx.moveTo(drawX + baseR * 0.45, drawY - baseR * 0.3);
      ctx.lineTo(drawX + baseR * 0.72, drawY - baseR * 0.92);
      ctx.stroke();
      // Armored Howdah box on back
      ctx.fillStyle = teamDark;
      ctx.strokeStyle = '#f5c451';
      ctx.lineWidth = 1.6;
      ctx.fillRect(drawX - baseR * 0.46, drawY - baseR * 0.35, baseR * 0.92, baseR * 0.7);
      ctx.strokeRect(drawX - baseR * 0.46, drawY - baseR * 0.35, baseR * 0.92, baseR * 0.7);
      break;
    }
    case 'praetorian_titan': {
      // Massive gilded chestplate & plumed helm + giant gold-trimmed scutum
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.arc(drawX, drawY, baseR * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = team;
      ctx.fillRect(drawX - baseR * 0.16, drawY - baseR * 0.95, baseR * 0.32, baseR * 0.65);
      // Giant shield
      ctx.fillStyle = teamDark;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.fillRect(drawX - baseR * 0.98, drawY - baseR * 0.45, baseR * 0.42, baseR * 0.9);
      ctx.strokeRect(drawX - baseR * 0.98, drawY - baseR * 0.45, baseR * 0.42, baseR * 0.9);
      break;
    }
    case 'equites_chariot': {
      // Bronze chariot cab + twin spiked wheels
      ctx.fillStyle = '#b45309';
      ctx.fillRect(drawX - baseR * 0.55, drawY - baseR * 0.5, baseR * 1.1, baseR * 1.0);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(drawX - baseR * 0.85, drawY - baseR * 0.35);
      ctx.lineTo(drawX - baseR * 0.85, drawY + baseR * 0.45);
      ctx.moveTo(drawX + baseR * 0.85, drawY - baseR * 0.35);
      ctx.lineTo(drawX + baseR * 0.85, drawY + baseR * 0.45);
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(drawX, drawY - baseR * 0.45, baseR * 0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'aquila_eagles': {
      // Flapping golden imperial eagle wings
      const flap = Math.sin(t * 16 + u.id * 1.7) * baseR * 0.55;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(drawX - baseR * 1.3, drawY - flap);
      ctx.quadraticCurveTo(drawX - baseR * 0.5, drawY - baseR * 0.5, drawX, drawY);
      ctx.quadraticCurveTo(drawX + baseR * 0.5, drawY - baseR * 0.5, drawX + baseR * 1.3, drawY - flap);
      ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(drawX, drawY, baseR * 0.42, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'onager_catapult': {
      // Wooden catapult chassis + flaming boulder
      ctx.fillStyle = '#78350f';
      ctx.fillRect(drawX - baseR * 0.72, drawY - baseR * 0.6, baseR * 1.44, baseR * 1.2);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(drawX, drawY + baseR * 0.45);
      ctx.lineTo(drawX, drawY - baseR * 0.6);
      ctx.stroke();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(drawX, drawY - baseR * 0.45, baseR * 0.34, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'scorpio_ballista': {
      // Stationary timber octagon + iron torsion bow arms
      ctx.fillStyle = '#5c3416';
      ctx.strokeStyle = '#f5c451';
      ctx.lineWidth = 2;
      ctx.fillRect(drawX - baseR * 0.75, drawY - baseR * 0.75, baseR * 1.5, baseR * 1.5);
      ctx.strokeRect(drawX - baseR * 0.75, drawY - baseR * 0.75, baseR * 1.5, baseR * 1.5);
      const ang = Math.atan2(dirY, u.dx);
      ctx.save();
      ctx.translate(drawX, drawY);
      ctx.rotate(ang);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-baseR * 0.5, 0);
      ctx.lineTo(baseR * 0.95, 0);
      ctx.moveTo(baseR * 0.35, -baseR * 0.75);
      ctx.lineTo(baseR * 0.35, baseR * 0.75);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'vesta_priestess': {
      // Ivory robes + radiant eternal flame orb
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(drawX, drawY, baseR * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(drawX + baseR * 0.45, drawY - baseR * 0.35, baseR * 0.36, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'gladiator': {
      // Bronze murmillo helmet + spinning steel blade
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(drawX, drawY, baseR * 0.64, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(drawX, drawY, baseR * 0.92, t * 4, t * 4 + Math.PI * 0.9);
      ctx.stroke();
      break;
    }
    case 'centurion': {
      // Iconic horizontal plume crest + gold cuirass
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(drawX, drawY, baseR * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = friendly ? '#93c5fd' : '#fca5a5';
      ctx.fillRect(drawX - baseR * 0.85, drawY - baseR * 0.18, baseR * 1.7, baseR * 0.34);
      break;
    }
    default: {
      // Legionaries / Velites / Plebeian Mob: crisp helm + scutum shield or bow
      ctx.fillStyle = u.card === 'velites' ? '#a8a29e' : '#e2e8f0';
      ctx.beginPath();
      ctx.arc(drawX, drawY - baseR * 0.08, baseR * 0.52, 0, Math.PI * 2);
      ctx.fill();
      if (u.card === 'legionaries') {
        ctx.fillStyle = teamDark;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.fillRect(drawX - baseR * 0.88, drawY - baseR * 0.42, baseR * 0.42, baseR * 0.84);
        ctx.strokeRect(drawX - baseR * 0.88, drawY - baseR * 0.42, baseR * 0.42, baseR * 0.84);
      } else if (u.card === 'velites') {
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(drawX + baseR * 0.45, drawY, baseR * 0.48, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      }
      break;
    }
  }

  // Electric stun ring from Jupiter's Bolt
  if (u.stun > 0) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(drawX, drawY, baseR * 1.25, t * 12, t * 12 + Math.PI * 1.3);
    ctx.stroke();
  }

  // Micro HP Bar (shown whenever damaged or for heavy/building units)
  if (u.hp < u.maxHp || isBig || u.bld) {
    const bw = Math.max(tile * 1.05, baseR * 2.2);
    const bh = 4;
    const bx = drawX - bw / 2;
    const by = drawY - baseR - 7;
    const pct = Math.max(0, Math.min(1, u.hp / u.maxHp));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = teamBright;
    ctx.fillRect(bx, by, bw * pct, bh);
  }
  ctx.restore();
}

function drawProjectile(
  ctx: CanvasRenderingContext2D,
  pr: ProjectileSnap,
  sx: (wx: number) => number,
  sy: (wy: number) => number,
  tile: number,
  friendly: boolean,
) {
  const px = sx(pr.x);
  const py = sy(pr.y);
  const arcLift =
    pr.kind === 'greek_fire' || pr.kind === 'boulder' || pr.kind === 'pilum'
      ? Math.sin(Math.min(1, Math.max(0, pr.p)) * Math.PI) * tile * 2.2
      : 0;

  ctx.save();
  // Target ring preview for incoming AoE spells
  if (pr.r > 0 && (pr.kind === 'greek_fire' || pr.kind === 'pilum' || pr.kind === 'lightning')) {
    const tx = sx(pr.tx);
    const ty = sy(pr.ty);
    ctx.strokeStyle =
      pr.kind === 'greek_fire'
        ? 'rgba(16, 185, 129, 0.7)'
        : pr.kind === 'lightning'
          ? 'rgba(56, 189, 248, 0.85)'
          : 'rgba(239, 68, 68, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, pr.r * tile, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (pr.kind === 'greek_fire') {
    const grad = ctx.createRadialGradient(px, py - arcLift, 1, px, py - arcLift, tile * 0.75);
    grad.addColorStop(0, '#ecfdf5');
    grad.addColorStop(0.45, '#10b981');
    grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py - arcLift, tile * 0.75, 0, Math.PI * 2);
    ctx.fill();
  } else if (pr.kind === 'boulder') {
    ctx.fillStyle = '#44403c';
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py - arcLift, tile * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pr.kind === 'pilum') {
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(px + i * 5, py - arcLift - 8);
      ctx.lineTo(px + i * 5 + 3, py - arcLift + 7);
      ctx.stroke();
    }
  } else if (pr.kind === 'fire') {
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(px, py, tile * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (pr.kind === 'lightning') {
    const tx = sx(pr.tx);
    const ty = sy(pr.ty);
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(tx, 0);
    ctx.lineTo(tx - 10, ty * 0.35);
    ctx.lineTo(tx + 9, ty * 0.65);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  } else {
    // Arrow / Ballista Bolt / Tower Shot
    const tx = sx(pr.tx);
    const ty = sy(pr.ty);
    const ang = Math.atan2(ty - py, tx - px);
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.strokeStyle = pr.kind === 'bolt' ? '#fde047' : friendly ? '#93c5fd' : '#fca5a5';
    ctx.lineWidth = pr.kind === 'bolt' ? 2.8 : 2;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(7, 0);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEffect(
  ctx: CanvasRenderingContext2D,
  fx: EffectSnap,
  x: number,
  y: number,
  tile: number,
  friendly: boolean,
) {
  const maxTtl = fx.kind === 'tower_fall' ? 1.0 : fx.kind === 'caesar_slam' ? 0.65 : 0.55;
  const alpha = Math.max(0, Math.min(1, fx.ttl / maxTtl));
  const prog = 1 - alpha;
  const rad = fx.r * tile * (0.4 + prog * 0.72);

  ctx.save();
  ctx.globalAlpha = alpha;

  if (fx.kind === 'caesar_slam') {
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
    g.addColorStop(0.6, 'rgba(245, 158, 11, 0.45)');
    g.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.stroke();
  } else if (fx.kind === 'greek_fire_hit') {
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, '#ecfdf5');
    g.addColorStop(0.4, 'rgba(16, 185, 129, 0.8)');
    g.addColorStop(0.75, 'rgba(249, 115, 22, 0.45)');
    g.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  } else if (fx.kind === 'lightning_hit') {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 14, 0);
    ctx.lineTo(x + 12, y * 0.42);
    ctx.lineTo(x - 8, y * 0.72);
    ctx.lineTo(x, y);
    ctx.stroke();
  } else if (fx.kind === 'tower_fall') {
    const g = ctx.createRadialGradient(x, y, 4, x, y, rad);
    g.addColorStop(0, '#fff7ed');
    g.addColorStop(0.4, 'rgba(251, 146, 60, 0.85)');
    g.addColorStop(1, 'rgba(120, 53, 15, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  } else if (fx.kind === 'cleave' || fx.kind === 'charge_hit') {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.strokeStyle = friendly ? '#60a5fa' : '#f87171';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
