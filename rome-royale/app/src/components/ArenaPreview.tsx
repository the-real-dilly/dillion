import React, { useEffect, useRef } from 'react';
import { ARENA_W } from '../engine/sim';
import type { ArenaId } from '../engine/types';
import { drawFires, drawWater, getArenaLayers } from '../render/arenaArt';

/** Small static thumbnail of an arena, painted with the same art as the battlefield. */
export const ArenaPreview: React.FC<{ arena: ArenaId; className?: string }> = ({ arena, className = '' }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const W = 90;
    const H = 160;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const tile = W / ARENA_W;
    // Thumbnails use their own layer build so they never evict the battle cache.
    const layers = getArenaLayers(arena, W, H, dpr, false);
    ctx.drawImage(layers.ground, 0, 0, W, H);
    drawWater(ctx, arena, W, 1.3, tile);
    ctx.drawImage(layers.bridges, 0, 0, W, H);
    drawFires(ctx, arena, W, H, 1.3, tile);
    ctx.drawImage(layers.vignette, 0, 0, W, H);
  }, [arena]);
  return <canvas ref={ref} className={`block ${className}`} aria-label={`${arena} arena preview`} />;
};
