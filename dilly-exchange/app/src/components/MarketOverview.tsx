import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Building2,
  Cloud,
  LineChart,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatUsd } from '../engine/localExchange';
import type { ExchangeSnapshot, StockData, TraderProfile } from '../types';
import type { AccountBalances } from './SchwabPortfolioDock';

interface MarketOverviewProps {
  snapshot: ExchangeSnapshot;
  profile: TraderProfile;
  balances: AccountBalances;
  wsStatus: 'local' | 'connecting' | 'rust';
  authUser: { username: string; displayName: string } | null;
  onTradeTicker: (ticker: string, openOptions?: boolean) => void;
  onOpenTab: (tab: 'stocks' | 'kalshi' | 'ventures' | 'pit') => void;
  onOpenAccount: () => void;
}

type SortKey = 'worldRank' | 'price' | 'changePct' | 'marketCapB' | 'dividendYield' | 'volume';

function MiniSparkline({
  values,
  positive,
  height = 28,
  width = 88,
  filled = false,
}: {
  values: number[];
  positive: boolean;
  height?: number;
  width?: number;
  filled?: boolean;
}) {
  const pts = values.length >= 2 ? values : [1, 1];
  const min = Math.min(...pts);
  const max = Math.max(...pts, min + 0.01);
  const stroke = positive ? '#10b981' : '#f43f5e';
  const coords = pts.map((v, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * width;
    const y = height - 3 - ((v - min) / (max - min)) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const poly = coords.join(' ');
  const area = `0,${height} ${poly} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
      style={{ width, height }}
      aria-hidden="true"
    >
      {filled && (
        <polygon
          points={area}
          fill={positive ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.14)'}
        />
      )}
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth={filled ? '2' : '1.75'}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={poly}
      />
    </svg>
  );
}

export const MarketOverview: React.FC<MarketOverviewProps> = ({
  snapshot,
  profile,
  balances,
  wsStatus,
  authUser,
  onTradeTicker,
  onOpenTab,
  onOpenAccount,
}) => {
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('worldRank');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [moverMode, setMoverMode] = useState<'gainers' | 'losers' | 'active'>('gainers');
  const [spotlightTicker, setSpotlightTicker] = useState<string>('DLAI');

  const stocks = snapshot.stocks;

  // Compute live benchmark market indices from real-time equity tape
  const indices = useMemo(() => {
    const totalCap = stocks.reduce((s, x) => s + x.marketCapB, 0);
    const totalOpenCap = stocks.reduce((s, x) => {
      const shares = x.price > 0 ? x.marketCapB / x.price : 0;
      return s + x.openPrice * shares;
    }, 0);
    const dx500Change = totalOpenCap > 0 ? ((totalCap - totalOpenCap) / totalOpenCap) * 100 : 0;
    const dx500Level = +(5840 * (1 + dx500Change / 100)).toFixed(2);

    const big3 = stocks.filter((s) => s.worldRank <= 3);
    const big3Avg = big3.length ? big3.reduce((s, x) => s + x.changePct, 0) / big3.length : 0;
    const big3Level = +(21450 * (1 + big3Avg / 100)).toFixed(2);

    const techTickers = new Set(['DLAI', 'QNTX', 'ORBT', 'AERO', 'NOVA']);
    const tech = stocks.filter((s) => techTickers.has(s.ticker));
    const techAvg = tech.length ? tech.reduce((s, x) => s + x.changePct, 0) / tech.length : 0;
    const techLevel = +(14920 * (1 + techAvg / 100)).toFixed(2);

    const sampleLen = Math.min(32, ...stocks.map((s) => s.candles.length || 0));
    const buildCurve = (group: StockData[]) => {
      if (sampleLen < 2 || group.length === 0) return [1, 1];
      return Array.from({ length: sampleLen }, (_, idx) => {
        let sum = 0;
        for (const st of group) {
          const c = st.candles[st.candles.length - sampleLen + idx];
          sum += c ? c.c / Math.max(0.01, st.openPrice) : 1;
        }
        return sum / group.length;
      });
    };

    const advancers = stocks.filter((s) => s.changePct >= 0).length;
    const decliners = stocks.length - advancers;
    const totalVol = stocks.reduce((s, x) => s + x.volume, 0);

    return {
      totalCap,
      advancers,
      decliners,
      totalVol,
      cards: [
        {
          code: 'DX 500',
          name: 'Dilly Composite',
          level: dx500Level,
          changePct: dx500Change,
          curve: buildCurve(stocks),
        },
        {
          code: 'DL3',
          name: 'Dilly Big 3 Titans',
          level: big3Level,
          changePct: big3Avg,
          curve: buildCurve(big3),
        },
        {
          code: 'DTX',
          name: 'Frontier Tech & Space',
          level: techLevel,
          changePct: techAvg,
          curve: buildCurve(tech),
        },
      ],
    };
  }, [stocks]);

  const sectors = useMemo(() => {
    const map = new Map<string, { sector: string; stocks: StockData[]; avgChange: number; totalCapB: number }>();
    for (const st of stocks) {
      const cur = map.get(st.sector) ?? { sector: st.sector, stocks: [], avgChange: 0, totalCapB: 0 };
      cur.stocks.push(st);
      cur.totalCapB += st.marketCapB;
      map.set(st.sector, cur);
    }
    return [...map.values()]
      .map((g) => ({
        ...g,
        avgChange: g.stocks.reduce((a, b) => a + b.changePct, 0) / g.stocks.length,
      }))
      .sort((a, b) => b.totalCapB - a.totalCapB);
  }, [stocks]);

  const movers = useMemo(() => {
    const copy = [...stocks];
    if (moverMode === 'gainers') return copy.sort((a, b) => b.changePct - a.changePct).slice(0, 5);
    if (moverMode === 'losers') return copy.sort((a, b) => a.changePct - b.changePct).slice(0, 5);
    return copy.sort((a, b) => b.volume - a.volume).slice(0, 5);
  }, [stocks, moverMode]);

  const spotlight = useMemo(
    () => stocks.find((s) => s.ticker === spotlightTicker) ?? stocks[0],
    [stocks, spotlightTicker],
  );

  const filteredStocks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return stocks
      .filter((s) => (sectorFilter === 'ALL' ? true : s.sector === sectorFilter))
      .filter((s) =>
        !q
          ? true
          : s.ticker.toLowerCase().includes(q) ||
            s.name.toLowerCase().includes(q) ||
            s.sector.toLowerCase().includes(q) ||
            s.ceo.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
      });
  }, [stocks, sectorFilter, searchTerm, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(key === 'worldRank');
    }
  };

  const spotlightCandles = spotlight?.candles ?? [];
  const dayHigh = spotlightCandles.length
    ? Math.max(...spotlightCandles.map((c) => c.h))
    : spotlight?.price ?? 0;
  const dayLow = spotlightCandles.length
    ? Math.min(...spotlightCandles.map((c) => c.l))
    : spotlight?.price ?? 0;
  const spotlightUp = (spotlight?.changePct ?? 0) >= 0;

  return (
    <div id="dx-market-overview" className="space-y-4 sm:space-y-5">
      {/* Live Market Benchmark Indices Bar */}
      <section aria-label="Market indices" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {indices.cards.map((idx) => {
          const up = idx.changePct >= 0;
          return (
            <div
              key={idx.code}
              className="dx-panel rounded-xl px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-[11px] font-extrabold text-sky-300 tracking-wide">
                    {idx.code}
                  </span>
                  <span className="text-[11px] text-slate-400 truncate">{idx.name}</span>
                </div>
                <div className="font-mono-num text-xl font-extrabold text-white mt-0.5">
                  {idx.level.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div
                  className={`font-mono-num text-xs font-bold inline-flex items-center gap-0.5 mt-0.5 ${
                    up ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                  {up ? '+' : ''}
                  {idx.changePct.toFixed(2)}%
                </div>
              </div>
              <MiniSparkline values={idx.curve} positive={up} height={38} width={84} filled />
            </div>
          );
        })}

        {/* Global Exchange Cap & Market Breadth */}
        <div className="dx-panel rounded-xl px-4 py-3 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Exchange Cap &amp; Breadth
            </span>
            <span className="font-mono-num text-[10px] font-bold text-emerald-300">
              {wsStatus === 'rust' ? 'LIVE FEED' : '24/7 OPEN'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <span className="font-mono-num text-xl font-extrabold text-white">
              ${(indices.totalCap / 1000).toFixed(2)}T
            </span>
            <span className="font-mono-num text-xs text-slate-300">
              Vol {(indices.totalVol / 1e6).toFixed(2)}M
            </span>
          </div>
          <div className="mt-2 space-y-1">
            <div className="h-1.5 rounded-full bg-rose-500/70 overflow-hidden flex">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${(indices.advancers / Math.max(1, stocks.length)) * 100}%` }}
              />
            </div>
            <div className="flex items-center justify-between font-mono-num text-[10px]">
              <span className="text-emerald-400 font-bold">{indices.advancers} Advancing</span>
              <span className="text-rose-400 font-bold">{indices.decliners} Declining</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Editorial Desk: Featured Equity Quote + Movers & Account Summary */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Featured Equity Spotlight */}
        {spotlight && (
          <div className="lg:col-span-8 dx-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono-num font-bold text-sky-300">DX EQUITY QUOTE</span>
                  <span>·</span>
                  <span>{spotlight.sector}</span>
                  <span>·</span>
                  <span>Rank #{spotlight.worldRank} Global Market Cap</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {spotlight.name}{' '}
                  <span className="font-mono-num text-sky-400">${spotlight.ticker}</span>
                </h2>
                <p className="text-xs text-slate-400">
                  CEO {spotlight.ceo} · Real-time continuous pricing &amp; institutional Level-2 liquidity
                </p>
              </div>
              <div className="sm:text-right shrink-0">
                <div className="font-mono-num text-3xl sm:text-4xl font-extrabold text-white">
                  ${spotlight.price.toFixed(2)}
                </div>
                <div
                  className={`font-mono-num text-sm font-bold inline-flex items-center gap-1 ${
                    spotlightUp ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {spotlightUp ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                  {spotlightUp ? '+' : ''}
                  {spotlight.changePct.toFixed(2)}% today
                </div>
              </div>
            </div>

            {/* Clean Wide Intraday Sparkline Banner */}
            <div className="rounded-xl bg-[#050914] border border-slate-800/90 p-3 sm:p-4">
              <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 mb-2">
                <span>INTRADAY SESSION CURVE · {spotlight.ticker}</span>
                <span>
                  Open ${spotlight.openPrice.toFixed(2)} · Range ${dayLow.toFixed(2)} – ${dayHigh.toFixed(2)}
                </span>
              </div>
              <div className="w-full h-24 sm:h-28">
                <svg viewBox="0 0 600 100" preserveAspectRatio="none" className="w-full h-full">
                  {(() => {
                    const vals = spotlightCandles.map((c) => c.c);
                    if (vals.length < 2) return null;
                    const min = Math.min(...vals);
                    const max = Math.max(...vals, min + 0.01);
                    const pts = vals
                      .map((v, i) => {
                        const x = (i / (vals.length - 1)) * 600;
                        const y = 92 - ((v - min) / (max - min)) * 82;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    const openY = Math.min(
                      94,
                      Math.max(6, 92 - ((spotlight.openPrice - min) / (max - min)) * 82),
                    );
                    const stroke = spotlightUp ? '#10b981' : '#f43f5e';
                    return (
                      <>
                        <line
                          x1="0"
                          y1={openY}
                          x2="600"
                          y2={openY}
                          stroke="rgba(148,163,184,0.3)"
                          strokeDasharray="4 4"
                          strokeWidth="1"
                        />
                        <polygon
                          points={`0,100 ${pts} 600,100`}
                          fill={spotlightUp ? 'rgba(16,185,129,0.13)' : 'rgba(244,63,94,0.13)'}
                        />
                        <polyline
                          fill="none"
                          stroke={stroke}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={pts}
                        />
                      </>
                    );
                  })()}
                </svg>
              </div>
            </div>

            {/* Key Stats & Direct Terminal Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="grid grid-cols-3 gap-3 sm:gap-5 font-mono-num text-xs">
                <div>
                  <div className="text-[10px] uppercase text-slate-400">Market Cap</div>
                  <div className="font-bold text-white">
                    {spotlight.marketCapB >= 1000
                      ? `$${(spotlight.marketCapB / 1000).toFixed(2)}T`
                      : `$${spotlight.marketCapB.toFixed(0)}B`}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-400">Div Yield</div>
                  <div className="font-bold text-emerald-300">
                    {(spotlight.dividendYield * 100).toFixed(2)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-400">Volume</div>
                  <div className="font-bold text-slate-200">{spotlight.volume.toLocaleString()}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  id="btn-overview-open-terminal"
                  onClick={() => onTradeTicker(spotlight.ticker, false)}
                  className="px-4 py-2.5 rounded-lg bg-[#00a0df] hover:bg-[#19b5f2] text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <LineChart className="w-4 h-4" />
                  <span>Open Chart &amp; Trade ${spotlight.ticker}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onTradeTicker(spotlight.ticker, true)}
                  className="px-3.5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <span>Options Chain</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Right: Account Snapshot + Top Market Movers */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {/* Brokerage Portfolio Summary Card */}
          <div className="dx-panel rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-wider font-bold text-sky-300">
                  Brokerage Account
                </div>
                <div className="text-sm font-bold text-white">
                  {authUser ? authUser.displayName : profile.name}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAccount}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-sky-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{authUser ? 'Synced' : 'Dilly ID'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 font-mono-num">
              <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Net Liquidation</div>
                <div className="text-base font-extrabold text-white mt-0.5">
                  {formatUsd(balances.netLiq)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5">
                <div className="text-[10px] uppercase text-slate-400">Cash Available</div>
                <div className="text-base font-extrabold text-emerald-400 mt-0.5">
                  {formatUsd(balances.cash)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs font-mono-num px-1">
              <span className="text-slate-400">
                Open Positions: <b className="text-white">{balances.openPositionCount}</b>
              </span>
              <span className={balances.unrealizedPnl >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                Open P&amp;L {balances.unrealizedPnl >= 0 ? '+' : ''}
                {formatUsd(balances.unrealizedPnl)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onOpenTab('stocks')}
                className="py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer transition"
              >
                Trade Terminal
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('pit')}
                className="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer transition"
              >
                Account Statement
              </button>
            </div>
          </div>

          {/* Market Movers Switcher */}
          <div className="dx-panel rounded-2xl p-4 flex-1 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                Market Movers
              </span>
              <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[10px] font-bold">
                {(
                  [
                    ['gainers', 'Gainers'],
                    ['losers', 'Losers'],
                    ['active', 'Active'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMoverMode(key)}
                    className={`px-2 py-1 rounded cursor-pointer transition ${
                      moverMode === key ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-800/80">
              {movers.map((st) => {
                const up = st.changePct >= 0;
                const isSpot = st.ticker === spotlight?.ticker;
                return (
                  <button
                    key={`mv-${st.ticker}`}
                    type="button"
                    onClick={() => setSpotlightTicker(st.ticker)}
                    className={`w-full py-2 px-1.5 flex items-center justify-between gap-2 text-left rounded hover:bg-slate-800/40 cursor-pointer transition ${
                      isSpot ? 'bg-sky-500/10' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-xs font-extrabold text-white">
                          ${st.ticker}
                        </span>
                        <span className="text-[11px] text-slate-400 truncate">{st.name}</span>
                      </div>
                    </div>
                    <div className="font-mono-num text-right shrink-0 flex items-center gap-2.5">
                      <span className="text-xs font-bold text-slate-200">${st.price.toFixed(2)}</span>
                      <span
                        className={`text-[11px] font-bold w-14 text-right ${
                          up ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {up ? '+' : ''}
                        {st.changePct.toFixed(2)}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Sector Heatmap Strip */}
      <section aria-label="Sector performance" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm sm:text-base font-bold text-white">Sector Performance</h2>
          {sectorFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSectorFilter('ALL')}
              className="text-xs text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
            >
              Show all sectors
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {sectors.map((sec) => {
            const up = sec.avgChange >= 0;
            const active = sectorFilter === sec.sector;
            return (
              <button
                key={sec.sector}
                type="button"
                onClick={() => setSectorFilter(active ? 'ALL' : sec.sector)}
                className={`rounded-xl px-3 py-2.5 border text-left transition cursor-pointer ${
                  active
                    ? 'bg-sky-500/18 border-sky-400'
                    : up
                      ? 'bg-emerald-950/25 border-emerald-500/25 hover:border-emerald-400/50'
                      : 'bg-rose-950/25 border-rose-500/25 hover:border-rose-400/50'
                }`}
              >
                <div className="text-[11px] font-semibold text-slate-200 truncate">{sec.sector}</div>
                <div className="flex items-baseline justify-between gap-2 mt-1 font-mono-num">
                  <span className={`text-sm font-extrabold ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {up ? '+' : ''}
                    {sec.avgChange.toFixed(2)}%
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {sec.totalCapB >= 1000
                      ? `$${(sec.totalCapB / 1000).toFixed(1)}T`
                      : `$${sec.totalCapB.toFixed(0)}B`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Complete Sortable Equities Screener Table */}
      <section aria-label="Listed equities" className="dx-panel rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              Global Equities Board
            </h2>
            <p className="text-xs text-slate-400">
              All {stocks.length} DX-listed corporations ranked by live market capitalization. Select any equity to chart or trade.
            </p>
          </div>
          <label className="relative flex items-center sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              id="dx-overview-filter"
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter ticker, company, sector…"
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700/90 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-950/75 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <th className="py-2.5 px-3 sm:px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('worldRank')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>#</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2">Company</th>
                <th className="py-2.5 px-2 hidden md:table-cell">Sector</th>
                <th className="py-2.5 px-2 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('price')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Last</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('changePct')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Day %</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right hidden sm:table-cell">
                  <button
                    type="button"
                    onClick={() => toggleSort('marketCapB')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Mkt Cap</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right hidden lg:table-cell">
                  <button
                    type="button"
                    onClick={() => toggleSort('dividendYield')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Yield</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-center hidden md:table-cell">Trend</th>
                <th className="py-2.5 px-3 sm:px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredStocks.map((st) => {
                const up = st.changePct >= 0;
                const held = profile.longs[st.ticker]?.shares || 0;
                const shorted = profile.shorts[st.ticker]?.shares || 0;
                return (
                  <tr
                    key={`tbl-${st.ticker}`}
                    data-overview-row={st.ticker}
                    className="hover:bg-slate-800/35 transition"
                  >
                    <td className="py-2.5 px-3 sm:px-4 font-mono-num font-bold text-slate-400">
                      {st.worldRank <= 3 ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px]">
                          #{st.worldRank}
                        </span>
                      ) : (
                        st.worldRank
                      )}
                    </td>
                    <td className="py-2.5 px-2">
                      <button
                        type="button"
                        onClick={() => onTradeTicker(st.ticker)}
                        className="text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num font-extrabold text-sky-300 group-hover:text-sky-200">
                            ${st.ticker}
                          </span>
                          {st.halted && (
                            <span className="px-1 py-0.2 rounded bg-rose-500 text-white text-[9px] font-black">
                              HALT
                            </span>
                          )}
                          {(held > 0 || shorted > 0) && (
                            <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 font-mono-num text-[9px] font-bold">
                              {held > 0 ? `${held} sh` : `Short ${shorted}`}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-200 font-medium truncate max-w-[140px] sm:max-w-[220px]">
                          {st.name}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-2 text-slate-400 hidden md:table-cell">{st.sector}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num font-bold text-white">
                      ${st.price.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded font-bold ${
                          up
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {up ? '+' : ''}
                        {st.changePct.toFixed(2)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-slate-300 hidden sm:table-cell">
                      {st.marketCapB >= 1000
                        ? `$${(st.marketCapB / 1000).toFixed(2)}T`
                        : `$${st.marketCapB.toFixed(0)}B`}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-slate-300 hidden lg:table-cell">
                      {(st.dividendYield * 100).toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-2 hidden md:table-cell">
                      <div className="flex justify-center">
                        <MiniSparkline
                          values={st.candles.slice(-24).map((c) => c.c)}
                          positive={up}
                          height={24}
                          width={76}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 sm:px-4 text-right">
                      <button
                        type="button"
                        data-trade-ticker={st.ticker}
                        onClick={() => onTradeTicker(st.ticker)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-[#00a0df] hover:text-slate-950 border border-slate-700 hover:border-[#00a0df] text-slate-200 font-bold text-[11px] cursor-pointer transition"
                      >
                        Trade
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredStocks.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-400">
              No equities match &ldquo;{searchTerm}&rdquo;. Try clearing your filter.
            </div>
          )}
        </div>
      </section>

      {/* Bottom Portal Strip: DillyCast Event Markets + Live IPO Listings Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* DillyCast Event Contracts */}
        <div className="dx-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-sky-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                DillyCast Event Exchange
              </div>
              <h3 className="font-display text-base font-bold text-white">Active Prediction Contracts</h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('kalshi')}
              className="text-xs font-bold text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>All markets</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {snapshot.predictions.slice(0, 3).map((m) => {
              const yesPct = Math.round(m.yesPrice * 100);
              return (
                <button
                  key={`ov-pred-${m.id}`}
                  type="button"
                  onClick={() => onOpenTab('kalshi')}
                  className="w-full text-left rounded-xl bg-slate-950/70 hover:bg-slate-900 border border-slate-800 px-3 py-2.5 space-y-1.5 cursor-pointer transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100 line-clamp-1">{m.title}</span>
                    <span className="font-mono-num text-[11px] font-bold text-emerald-400 shrink-0">
                      YES {yesPct}¢
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-rose-500/50 overflow-hidden">
                    <div className="h-full bg-emerald-400" style={{ width: `${yesPct}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Public Listings / Ventures */}
        <div className="dx-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-amber-400 flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                DX Venture Listings
              </div>
              <h3 className="font-display text-base font-bold text-white">Public IPOs &amp; Growth Ventures</h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('ventures')}
              className="text-xs font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Explore IPOs</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {snapshot.ventures.slice(0, 3).map((v) => {
              const up = v.changePct >= 0;
              return (
                <button
                  key={`ov-ven-${v.id}`}
                  type="button"
                  onClick={() => onOpenTab('ventures')}
                  className="w-full text-left rounded-xl bg-slate-950/70 hover:bg-slate-900 border border-slate-800 px-3 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-num text-[11px] font-extrabold text-amber-300">
                        ${v.ticker}
                      </span>
                      {v.isLivePlayer && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                          LIVE IPO
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-white truncate">{v.companyName}</div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-xs font-bold text-white">${v.sharePrice.toFixed(2)}</div>
                    <div className={`text-[10px] font-bold ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {up ? '+' : ''}
                      {v.changePct.toFixed(2)}%
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Live Tape Activity Ribbon */}
      {snapshot.tape.length > 0 && (
        <section className="dx-panel rounded-xl px-4 py-3 flex items-center gap-3 overflow-x-auto no-scrollbar">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-sky-400" />
            Recent Fills
          </span>
          <div className="flex items-center gap-2">
            {snapshot.tape.slice(0, 8).map((t, i) => {
              const buy = t.side === 'BUY' || t.side === 'COVER' || t.side === 'OPT_BUY';
              return (
                <button
                  key={`ov-tape-${t.ticker}-${i}`}
                  type="button"
                  onClick={() => onTradeTicker(t.ticker)}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-slate-800 hover:border-slate-700 font-mono-num text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className={buy ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {t.side}
                  </span>
                  <span className="text-white font-bold">${t.ticker}</span>
                  <span className="text-slate-400">
                    {Math.round(t.shares)} @ ${t.price.toFixed(2)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
