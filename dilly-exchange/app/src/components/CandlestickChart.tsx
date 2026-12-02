import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Candle, StockData } from '../types';

export type ChartStyle = 'candles' | 'ohlc' | 'area' | 'line';
export type ChartRange = '20' | '40' | 'ALL';

export interface ChartPriceMarker {
  price: number;
  label: string;
  color: string;
  dashed?: boolean;
}

interface CandlestickChartProps {
  stock: StockData;
  entryPrice?: number | null;
  entryLabel?: string;
  markers?: ChartPriceMarker[];
}

interface IndicatorState {
  sma10: boolean;
  ema20: boolean;
  vwap: boolean;
  bb: boolean;
  rsi: boolean;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  stock,
  entryPrice = null,
  entryLabel,
  markers = [],
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [style, setStyle] = useState<ChartStyle>('candles');
  const [range, setRange] = useState<ChartRange>('ALL');
  const [ind, setInd] = useState<IndicatorState>({
    sma10: true,
    ema20: false,
    vwap: true,
    bb: false,
    rsi: false,
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverYPrice, setHoverYPrice] = useState<number | null>(null);
  const hoverIdxRef = useRef<number | null>(null);
  const hoverYRef = useRef<number | null>(null);
  const [resizeTick, setResizeTick] = useState(0);

  const visibleCandles = useMemo(() => {
    const all = stock.candles || [];
    if (range === '20') return all.slice(-20);
    if (range === '40') return all.slice(-40);
    return all;
  }, [stock.candles, range]);

  const series = useMemo(() => computeStudies(visibleCandles), [visibleCandles]);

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
    drawSchwabChart(
      ctx,
      w,
      h,
      stock,
      visibleCandles,
      series,
      style,
      ind,
      entryPrice,
      entryLabel,
      markers,
      hoverIdxRef.current,
      hoverYRef.current,
    );
    ctx.restore();
  }, [stock, visibleCandles, series, style, ind, entryPrice, entryLabel, markers, hoverIdx, hoverYPrice, resizeTick]);

  const inspectPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || visibleCandles.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 10;
    const padR = 72;
    const plotW = Math.max(10, rect.width - padL - padR);
    const x = clientX - rect.left - padL;
    const y = clientY - rect.top;
    if (x < 0 || x > plotW) {
      hoverIdxRef.current = null;
      hoverYRef.current = null;
      setHoverIdx(null);
      setHoverYPrice(null);
      return;
    }
    const idx = Math.max(
      0,
      Math.min(visibleCandles.length - 1, Math.floor((x / plotW) * visibleCandles.length)),
    );
    hoverIdxRef.current = idx;
    hoverYRef.current = y;
    setHoverIdx(idx);
    setHoverYPrice(y);
  };

  const clearHover = () => {
    hoverIdxRef.current = null;
    hoverYRef.current = null;
    setHoverIdx(null);
    setHoverYPrice(null);
  };

  const activeIdx = hoverIdx !== null && visibleCandles[hoverIdx] ? hoverIdx : visibleCandles.length - 1;
  const shown = visibleCandles[activeIdx];
  const shownSma = series.sma10[activeIdx];
  const shownEma = series.ema20[activeIdx];
  const shownVwap = series.vwap[activeIdx];
  const shownRsi = series.rsi14[activeIdx];

  const toggleInd = (k: keyof IndicatorState) =>
    setInd((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div id="dx-schwab-chart" className="rounded-xl bg-[#070d19] border border-slate-800/90 overflow-hidden select-none">
      {/* Schwab / Thinkorswim-Style Top Chart Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-[#0b1526] border-b border-slate-800/90 text-[10px] sm:text-[11px]">
        {/* Chart Style */}
        <div className="flex items-center gap-1">
          {(
            [
              ['candles', 'Candles'],
              ['ohlc', 'OHLC'],
              ['area', 'Area'],
              ['line', 'Line'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-chart-style={id}
              onClick={() => setStyle(id)}
              className={`px-2 py-1 rounded font-bold transition cursor-pointer ${
                style === id
                  ? 'bg-[#00a0df] text-slate-950'
                  : 'bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Studies / Technical Indicators */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            data-study="sma10"
            onClick={() => toggleInd('sma10')}
            className={`px-2 py-1 rounded font-mono-num font-bold border transition cursor-pointer ${
              ind.sma10
                ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            SMA10
          </button>
          <button
            type="button"
            data-study="ema20"
            onClick={() => toggleInd('ema20')}
            className={`px-2 py-1 rounded font-mono-num font-bold border transition cursor-pointer ${
              ind.ema20
                ? 'bg-cyan-400/20 border-cyan-400/60 text-cyan-300'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            EMA20
          </button>
          <button
            type="button"
            data-study="vwap"
            onClick={() => toggleInd('vwap')}
            className={`px-2 py-1 rounded font-mono-num font-bold border transition cursor-pointer ${
              ind.vwap
                ? 'bg-fuchsia-400/20 border-fuchsia-400/60 text-fuchsia-300'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            VWAP
          </button>
          <button
            type="button"
            data-study="bb"
            onClick={() => toggleInd('bb')}
            className={`px-2 py-1 rounded font-mono-num font-bold border transition cursor-pointer ${
              ind.bb
                ? 'bg-sky-400/20 border-sky-400/60 text-sky-300'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            BB
          </button>
          <button
            type="button"
            data-study="rsi"
            onClick={() => toggleInd('rsi')}
            className={`px-2 py-1 rounded font-mono-num font-bold border transition cursor-pointer ${
              ind.rsi
                ? 'bg-violet-400/25 border-violet-400/60 text-violet-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            RSI14
          </button>
        </div>

        {/* Zoom / Range */}
        <div className="flex items-center gap-1">
          {(['20', '40', 'ALL'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-2 py-1 rounded font-mono-num font-bold transition cursor-pointer ${
                range === r
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-900/60 text-slate-400 hover:text-white'
              }`}
            >
              {r === 'ALL' ? 'ALL' : `${r}B`}
            </button>
          ))}
        </div>
      </div>

      {/* Live OHLC + Active Studies Ribbon */}
      {shown && (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-3 py-1 bg-[#08101f] border-b border-slate-800/70 text-[10px] sm:text-[11px] font-mono-num">
          <span className="font-black text-[#38bdf8]">${stock.ticker}</span>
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
          <span className="text-slate-400">
            Vol <b className="text-sky-300">{Math.round(shown.v).toLocaleString()}</b>
          </span>
          {ind.sma10 && shownSma != null && (
            <span className="text-amber-300">SMA10 {shownSma.toFixed(2)}</span>
          )}
          {ind.ema20 && shownEma != null && (
            <span className="text-cyan-300">EMA20 {shownEma.toFixed(2)}</span>
          )}
          {ind.vwap && shownVwap != null && (
            <span className="text-fuchsia-300">VWAP {shownVwap.toFixed(2)}</span>
          )}
          {ind.rsi && shownRsi != null && (
            <span
              className={
                shownRsi >= 70
                  ? 'text-rose-400 font-bold'
                  : shownRsi <= 30
                    ? 'text-emerald-400 font-bold'
                    : 'text-violet-300'
              }
            >
              RSI {shownRsi.toFixed(1)}
            </span>
          )}
        </div>
      )}

      {/* Main Chart Canvas */}
      <div className={`relative w-full ${ind.rsi ? 'h-[310px] sm:h-[375px]' : 'h-[245px] sm:h-[315px]'}`}>
        <canvas
          ref={canvasRef}
          onMouseMove={(e) => inspectPointer(e.clientX, e.clientY)}
          onMouseLeave={clearHover}
          onTouchStart={(e) => e.touches[0] && inspectPointer(e.touches[0].clientX, e.touches[0].clientY)}
          onTouchMove={(e) => e.touches[0] && inspectPointer(e.touches[0].clientX, e.touches[0].clientY)}
          onTouchEnd={clearHover}
          onTouchCancel={clearHover}
          className="w-full h-full block cursor-crosshair touch-pan-y"
        />
      </div>
    </div>
  );
};

interface StudySeries {
  sma10: (number | null)[];
  ema20: (number | null)[];
  vwap: (number | null)[];
  bbUpper: (number | null)[];
  bbMid: (number | null)[];
  bbLower: (number | null)[];
  rsi14: (number | null)[];
}

function computeStudies(candles: Candle[]): StudySeries {
  const n = candles.length;
  const sma10: (number | null)[] = new Array(n).fill(null);
  const ema20: (number | null)[] = new Array(n).fill(null);
  const vwap: (number | null)[] = new Array(n).fill(null);
  const bbUpper: (number | null)[] = new Array(n).fill(null);
  const bbMid: (number | null)[] = new Array(n).fill(null);
  const bbLower: (number | null)[] = new Array(n).fill(null);
  const rsi14: (number | null)[] = new Array(n).fill(null);

  let cumPV = 0;
  let cumV = 0;
  let emaPrev: number | null = null;
  const k20 = 2 / (20 + 1);

  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 0; i < n; i++) {
    const c = candles[i];
    const tp = (c.h + c.l + c.c) / 3;
    const v = Math.max(1, c.v);
    cumPV += tp * v;
    cumV += v;
    vwap[i] = cumPV / cumV;

    // SMA 10
    const s10 = Math.max(0, i - 9);
    let sum10 = 0;
    for (let j = s10; j <= i; j++) sum10 += candles[j].c;
    sma10[i] = sum10 / (i - s10 + 1);

    // EMA 20
    emaPrev = emaPrev === null ? c.c : c.c * k20 + emaPrev * (1 - k20);
    ema20[i] = emaPrev;

    // Bollinger Bands (20, 2)
    const sb = Math.max(0, i - 19);
    const cnt = i - sb + 1;
    let sumB = 0;
    for (let j = sb; j <= i; j++) sumB += candles[j].c;
    const mean = sumB / cnt;
    let varSum = 0;
    for (let j = sb; j <= i; j++) {
      const d = candles[j].c - mean;
      varSum += d * d;
    }
    const sd = Math.sqrt(varSum / cnt);
    bbMid[i] = mean;
    bbUpper[i] = mean + 2 * sd;
    bbLower[i] = mean - 2 * sd;

    // RSI 14
    if (i > 0) {
      const diff = c.c - candles[i - 1].c;
      const gain = Math.max(0, diff);
      const loss = Math.max(0, -diff);
      if (i <= 14) {
        avgGain += gain / 14;
        avgLoss += loss / 14;
      } else {
        avgGain = (avgGain * 13 + gain) / 14;
        avgLoss = (avgLoss * 13 + loss) / 14;
      }
      if (i >= 4) {
        const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
        rsi14[i] = 100 - 100 / (1 + rs);
      }
    }
  }

  return { sma10, ema20, vwap, bbUpper, bbMid, bbLower, rsi14 };
}

function drawSchwabChart(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  stock: StockData,
  candles: Candle[],
  series: StudySeries,
  style: ChartStyle,
  ind: IndicatorState,
  entryPrice: number | null,
  entryLabel: string | undefined,
  markers: ChartPriceMarker[],
  hoverIdx: number | null,
  hoverY: number | null,
) {
  ctx.fillStyle = '#070d19';
  ctx.fillRect(0, 0, W, H);
  if (candles.length === 0) return;

  const padL = 10;
  const padR = 72;
  const padT = 12;
  const padB = 18;
  const plotW = Math.max(10, W - padL - padR);

  const rsiH = ind.rsi ? 62 : 0;
  const rsiGap = ind.rsi ? 10 : 0;
  const volH = Math.max(26, (H - padT - padB - rsiH - rsiGap) * 0.17);
  const priceH = Math.max(60, H - padT - padB - volH - rsiH - rsiGap - 8);
  const volBottom = padT + priceH + 6 + volH;
  const rsiTop = volBottom + rsiGap;

  let minP = Infinity;
  let maxP = -Infinity;
  let maxV = 1;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.l < minP) minP = c.l;
    if (c.h > maxP) maxP = c.h;
    if (c.v > maxV) maxV = c.v;
    if (ind.bb) {
      const up = series.bbUpper[i];
      const lo = series.bbLower[i];
      if (up != null && up > maxP) maxP = up;
      if (lo != null && lo < minP) minP = lo;
    }
  }
  if (entryPrice && entryPrice > 0) {
    minP = Math.min(minP, entryPrice * 0.992);
    maxP = Math.max(maxP, entryPrice * 1.008);
  }
  for (const m of markers) {
    if (m.price > 0 && Math.abs(m.price - stock.price) / Math.max(1, stock.price) < 0.35) {
      minP = Math.min(minP, m.price * 0.995);
      maxP = Math.max(maxP, m.price * 1.005);
    }
  }

  const span = Math.max(0.5, maxP - minP);
  minP -= span * 0.08;
  maxP += span * 0.08;
  const fullSpan = maxP - minP;

  const py = (price: number) => padT + ((maxP - price) / fullSpan) * priceH;
  const priceAtY = (y: number) => maxP - ((y - padT) / priceH) * fullSpan;

  // Grid lines & price axis
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
  ctx.lineWidth = 1;
  ctx.font = '600 10px JetBrains Mono, monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (let i = 0; i <= 5; i++) {
    const val = maxP - (fullSpan * i) / 5;
    const y = py(val);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.fillText(`$${val.toFixed(2)}`, W - padR + 6, y);
  }

  // Right axis separator
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.beginPath();
  ctx.moveTo(W - padR, padT);
  ctx.lineTo(W - padR, H - padB);
  ctx.stroke();

  const slotW = plotW / candles.length;
  const bodyW = Math.max(3, Math.min(14, slotW * 0.64));
  const cxOf = (i: number) => padL + i * slotW + slotW * 0.5;

  // Bollinger Bands shaded channel
  if (ind.bb && candles.length >= 2) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < candles.length; i++) {
      const u = series.bbUpper[i] ?? candles[i].c;
      if (i === 0) ctx.moveTo(cxOf(i), py(u));
      else ctx.lineTo(cxOf(i), py(u));
    }
    for (let i = candles.length - 1; i >= 0; i--) {
      const l = series.bbLower[i] ?? candles[i].c;
      ctx.lineTo(cxOf(i), py(l));
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fill();
    drawLineSeries(ctx, series.bbUpper, cxOf, py, 'rgba(56, 189, 248, 0.45)', 1);
    drawLineSeries(ctx, series.bbLower, cxOf, py, 'rgba(56, 189, 248, 0.45)', 1);
    ctx.restore();
  }

  // Volume histogram
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const cx = cxOf(i);
    const bull = c.c >= c.o;
    const vh = Math.max(2, (c.v / maxV) * volH);
    ctx.fillStyle = bull ? 'rgba(16, 185, 129, 0.24)' : 'rgba(244, 63, 94, 0.24)';
    ctx.fillRect(cx - bodyW / 2, volBottom - vh, bodyW, vh);
  }

  // Price series based on chosen Schwab Chart Style
  if (style === 'candles') {
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const cx = cxOf(i);
      const bull = c.c >= c.o;
      const color = bull ? '#10b981' : '#f43f5e';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, py(c.h));
      ctx.lineTo(cx, py(c.l));
      ctx.stroke();

      const yO = py(c.o);
      const yC = py(c.c);
      const top = Math.min(yO, yC);
      const bh = Math.max(2, Math.abs(yC - yO));
      ctx.fillStyle = color;
      ctx.fillRect(cx - bodyW / 2, top, bodyW, bh);
    }
  } else if (style === 'ohlc') {
    const tickW = Math.max(2.5, bodyW * 0.55);
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const cx = cxOf(i);
      const bull = c.c >= c.o;
      ctx.strokeStyle = bull ? '#10b981' : '#f43f5e';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(cx, py(c.h));
      ctx.lineTo(cx, py(c.l));
      ctx.moveTo(cx - tickW, py(c.o));
      ctx.lineTo(cx, py(c.o));
      ctx.moveTo(cx, py(c.c));
      ctx.lineTo(cx + tickW, py(c.c));
      ctx.stroke();
    }
  } else {
    // Area or Line chart (Schwab signature blue/green/red gradient)
    const up = stock.changePct >= 0;
    const strokeCol = style === 'area' ? '#00a0df' : up ? '#10b981' : '#f43f5e';
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < candles.length; i++) {
      const x = cxOf(i);
      const y = py(candles[i].c);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    if (style === 'area') {
      ctx.lineTo(cxOf(candles.length - 1), padT + priceH);
      ctx.lineTo(cxOf(0), padT + priceH);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, padT, 0, padT + priceH);
      grad.addColorStop(0, 'rgba(0, 160, 223, 0.34)');
      grad.addColorStop(1, 'rgba(0, 160, 223, 0.01)');
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  // Overlay Studies
  if (ind.sma10) drawLineSeries(ctx, series.sma10, cxOf, py, 'rgba(250, 204, 21, 0.85)', 1.5);
  if (ind.ema20) drawLineSeries(ctx, series.ema20, cxOf, py, 'rgba(34, 211, 238, 0.85)', 1.5);
  if (ind.vwap) drawLineSeries(ctx, series.vwap, cxOf, py, 'rgba(232, 121, 249, 0.82)', 1.5, [4, 3]);

  // Custom Markers (Working Limit/Stop Orders & Owned Option Strikes)
  for (const m of markers) {
    if (m.price < minP || m.price > maxP) continue;
    const my = py(m.price);
    ctx.save();
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.2;
    if (m.dashed !== false) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, my);
    ctx.lineTo(W - padR, my);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.roundRect(W - padR + 2, my - 7.5, 68, 15, 3);
    ctx.fill();
    ctx.fillStyle = '#04101c';
    ctx.font = '800 8.5px JetBrains Mono, monospace';
    ctx.fillText(m.label.slice(0, 12), W - padR + 4, my);
    ctx.restore();
  }

  // Avg Entry Line
  if (entryPrice && entryPrice >= minP && entryPrice <= maxP) {
    const ey = py(entryPrice);
    ctx.save();
    ctx.strokeStyle = '#00a0df';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, ey);
    ctx.lineTo(W - padR, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#00a0df';
    ctx.beginPath();
    ctx.roundRect(W - padR + 2, ey - 8, 68, 16, 3);
    ctx.fill();
    ctx.fillStyle = '#04121f';
    ctx.font = '800 9px JetBrains Mono, monospace';
    ctx.fillText((entryLabel || `AVG ${entryPrice.toFixed(0)}`).slice(0, 12), W - padR + 4, ey);
    ctx.restore();
  }

  // Live Current Price Line + Pill
  const liveY = Math.max(padT + 8, Math.min(padT + priceH - 8, py(stock.price)));
  const up = stock.changePct >= 0;
  ctx.save();
  ctx.strokeStyle = up ? 'rgba(16, 185, 129, 0.7)' : 'rgba(244, 63, 94, 0.7)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(padL, liveY);
  ctx.lineTo(W - padR, liveY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = up ? '#10b981' : '#f43f5e';
  ctx.beginPath();
  ctx.roundRect(W - padR + 2, liveY - 9, 68, 18, 4);
  ctx.fill();
  ctx.fillStyle = '#04120c';
  ctx.font = '800 10px JetBrains Mono, monospace';
  ctx.fillText(`$${stock.price.toFixed(2)}`, W - padR + 5, liveY);
  ctx.restore();

  // RSI (14) Sub-Pane
  if (ind.rsi) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.moveTo(padL, rsiTop);
    ctx.lineTo(W - padR, rsiTop);
    ctx.stroke();

    const ry = (v: number) => rsiTop + ((100 - v) / 100) * rsiH;
    // 70 / 30 shaded zone
    ctx.fillStyle = 'rgba(139, 92, 246, 0.08)';
    ctx.fillRect(padL, ry(70), plotW, ry(30) - ry(70));

    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.beginPath();
    ctx.moveTo(padL, ry(70));
    ctx.lineTo(W - padR, ry(70));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
    ctx.beginPath();
    ctx.moveTo(padL, ry(30));
    ctx.lineTo(W - padR, ry(30));
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '600 9px JetBrains Mono, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('RSI 70', W - padR + 6, ry(70));
    ctx.fillText('RSI 30', W - padR + 6, ry(30));

    drawLineSeries(ctx, series.rsi14, cxOf, ry, '#a78bfa', 1.6);
    ctx.restore();
  }

  // Interactive Crosshair (vertical + horizontal price guide)
  if (hoverIdx !== null && candles[hoverIdx]) {
    const cx = cxOf(hoverIdx);
    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, H - padB);
    ctx.stroke();

    if (hoverY !== null && hoverY >= padT && hoverY <= padT + priceH) {
      ctx.beginPath();
      ctx.moveTo(padL, hoverY);
      ctx.lineTo(W - padR, hoverY);
      ctx.stroke();
      ctx.setLineDash([]);
      const hp = priceAtY(hoverY);
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(W - padR + 2, hoverY - 8, 68, 16, 3);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 9.5px JetBrains Mono, monospace';
      ctx.fillText(`$${hp.toFixed(2)}`, W - padR + 5, hoverY);
    }
    ctx.restore();
  }
}

function drawLineSeries(
  ctx: CanvasRenderingContext2D,
  values: (number | null)[],
  cxOf: (i: number) => number,
  py: (v: number) => number,
  color: string,
  width: number,
  dash?: number[],
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) continue;
    const x = cxOf(i);
    const y = py(v);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}
