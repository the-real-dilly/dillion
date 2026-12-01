import React, { useEffect, useRef, useState } from 'react';
import type { Candle, StockData } from '../types';

interface CandlestickChartProps {
  stock: StockData;
  entryPrice?: number | null;
  entryLabel?: string;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  stock,
  entryPrice = null,
  entryLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverCandle, setHoverCandle] = useState<Candle | null>(null);
  const hoverIdxRef = useRef<number | null>(null);

  const [resizeTick, setResizeTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setResizeTick((t) => t + 1));
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    drawCandles(ctx, w, h, stock, entryPrice, entryLabel, hoverIdxRef.current);
    ctx.restore();
  }, [stock, entryPrice, entryLabel, hoverCandle, resizeTick]);

  const inspectClientX = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas || stock.candles.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 12;
    const padR = 68;
    const plotW = Math.max(10, rect.width - padL - padR);
    const x = clientX - rect.left - padL;
    if (x < 0 || x > plotW) {
      hoverIdxRef.current = null;
      setHoverCandle(null);
      return;
    }
    const idx = Math.max(
      0,
      Math.min(stock.candles.length - 1, Math.floor((x / plotW) * stock.candles.length)),
    );
    hoverIdxRef.current = idx;
    setHoverCandle(stock.candles[idx]);
  };

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    inspectClientX(e.clientX);
  };

  const handleTouch = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length > 0) {
      inspectClientX(e.touches[0].clientX);
    }
  };

  const clearHover = () => {
    hoverIdxRef.current = null;
    setHoverCandle(null);
  };

  const shown = hoverCandle ?? stock.candles[stock.candles.length - 1];

  return (
    <div className="relative w-full h-[215px] sm:h-[285px] lg:h-[310px] rounded-xl bg-[#060b16] border border-slate-800/90 overflow-hidden select-none">
      {/* OHLC Overlay Ribbon */}
      {shown && (
        <div className="pointer-events-none absolute top-1.5 left-2 sm:top-2 sm:left-3 z-10 flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-0.5 text-[10px] sm:text-[11px] font-mono-num bg-[#060b16]/88 px-2 py-0.5 sm:py-1 rounded-lg border border-slate-800/80 max-w-[calc(100%-1rem)]">
          <span className="font-bold text-slate-300">{stock.ticker} · 6s</span>
          <span className="text-slate-400">
            O <b className="text-slate-100">{shown.o.toFixed(2)}</b>
          </span>
          <span className="text-slate-400">
            H <b className="text-emerald-400">{shown.h.toFixed(2)}</b>
          </span>
          <span className="text-slate-400">
            L <b className="text-rose-400">{shown.l.toFixed(2)}</b>
          </span>
          <span className="text-slate-400">
            C{' '}
            <b className={shown.c >= shown.o ? 'text-emerald-400' : 'text-rose-400'}>
              {shown.c.toFixed(2)}
            </b>
          </span>
          <span className="text-slate-400 hidden sm:inline">
            Vol <b className="text-sky-300">{Math.round(shown.v).toLocaleString()}</b>
          </span>
        </div>
      )}

      <canvas
        ref={canvasRef}
        onMouseMove={handleMove}
        onMouseLeave={clearHover}
        onTouchStart={handleTouch}
        onTouchMove={handleTouch}
        onTouchEnd={clearHover}
        onTouchCancel={clearHover}
        className="w-full h-full block cursor-crosshair touch-pan-y"
      />
    </div>
  );
};

function drawCandles(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  stock: StockData,
  entryPrice: number | null,
  entryLabel: string | undefined,
  hoverIdx: number | null,
) {
  ctx.fillStyle = '#060b16';
  ctx.fillRect(0, 0, W, H);

  const candles = stock.candles;
  if (candles.length === 0) return;

  const padL = 12;
  const padR = 68;
  const padT = 34;
  const padB = 22;
  const plotW = Math.max(10, W - padL - padR);
  const volH = Math.max(28, (H - padT - padB) * 0.18);
  const priceH = Math.max(40, H - padT - padB - volH - 8);

  let minP = Infinity;
  let maxP = -Infinity;
  let maxV = 1;
  for (const c of candles) {
    if (c.l < minP) minP = c.l;
    if (c.h > maxP) maxP = c.h;
    if (c.v > maxV) maxV = c.v;
  }
  if (entryPrice && entryPrice > 0) {
    minP = Math.min(minP, entryPrice * 0.992);
    maxP = Math.max(maxP, entryPrice * 1.008);
  }
  const span = Math.max(0.5, maxP - minP);
  minP -= span * 0.08;
  maxP += span * 0.08;
  const fullSpan = maxP - minP;

  const py = (price: number) => padT + ((maxP - price) / fullSpan) * priceH;

  // Horizontal price grid lines + right axis labels
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
  ctx.lineWidth = 1;
  ctx.font = '600 10px JetBrains Mono, monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (let i = 0; i <= 4; i++) {
    const val = maxP - (fullSpan * i) / 4;
    const y = py(val);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.fillText(`$${val.toFixed(2)}`, W - padR + 6, y);
  }

  const slotW = plotW / candles.length;
  const bodyW = Math.max(3, Math.min(14, slotW * 0.64));

  // Volume bars + Candlesticks
  const volBottom = H - padB;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const cx = padL + i * slotW + slotW * 0.5;
    const bull = c.c >= c.o;
    const color = bull ? '#10b981' : '#f43f5e';

    // Volume bar
    const vh = Math.max(2, (c.v / maxV) * volH);
    ctx.fillStyle = bull ? 'rgba(16, 185, 129, 0.22)' : 'rgba(244, 63, 94, 0.22)';
    ctx.fillRect(cx - bodyW / 2, volBottom - vh, bodyW, vh);

    // Wick
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, py(c.h));
    ctx.lineTo(cx, py(c.l));
    ctx.stroke();

    // Body
    const yO = py(c.o);
    const yC = py(c.c);
    const top = Math.min(yO, yC);
    const bh = Math.max(2, Math.abs(yC - yO));
    ctx.fillStyle = color;
    ctx.fillRect(cx - bodyW / 2, top, bodyW, bh);
  }

  // 7-period Golden Moving Average Ribbon
  if (candles.length >= 4) {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < candles.length; i++) {
      const start = Math.max(0, i - 6);
      let sum = 0;
      for (let k = start; k <= i; k++) sum += candles[k].c;
      const avg = sum / (i - start + 1);
      const cx = padL + i * slotW + slotW * 0.5;
      const cy = py(avg);
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Entry price reference line if player has an open Long/Short
  if (entryPrice && entryPrice > 0) {
    const ey = py(entryPrice);
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, ey);
    ctx.lineTo(W - padR, ey);
    ctx.stroke();
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(W - padR + 2, ey - 8, 63, 16);
    ctx.fillStyle = '#04121f';
    ctx.font = '800 9px JetBrains Mono, monospace';
    ctx.fillText(entryLabel || `AVG ${entryPrice.toFixed(0)}`, W - padR + 5, ey);
    ctx.restore();
  }

  // Live Current Price Line + Pill
  const liveY = py(stock.price);
  const up = stock.changePct >= 0;
  ctx.save();
  ctx.strokeStyle = up ? 'rgba(16, 185, 129, 0.65)' : 'rgba(244, 63, 94, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(padL, liveY);
  ctx.lineTo(W - padR, liveY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = up ? '#10b981' : '#f43f5e';
  ctx.beginPath();
  ctx.roundRect(W - padR + 2, liveY - 9, 64, 18, 4);
  ctx.fill();
  ctx.fillStyle = '#04120c';
  ctx.font = '800 10px JetBrains Mono, monospace';
  ctx.fillText(`$${stock.price.toFixed(2)}`, W - padR + 5, liveY);
  ctx.restore();

  // Hover Crosshair
  if (hoverIdx !== null && candles[hoverIdx]) {
    const cx = padL + hoverIdx * slotW + slotW * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, H - padB);
    ctx.stroke();
    ctx.restore();
  }
}
