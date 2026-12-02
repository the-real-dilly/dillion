import React, { useEffect, useMemo, useState } from 'react';
import { formatCountdown, formatOptionSymbol, markOptionPosition } from '../engine/optionsEngine';
import { formatUsd } from '../engine/localExchange';
import type {
  OptionPosition,
  OrderHistoryEntry,
  PendingOptionOrder,
  StockData,
  TraderProfile,
} from '../types';
import type { PendingStockOrder } from './SchwabTradeTicket';

interface SchwabPortfolioDockProps {
  profile: TraderProfile;
  stocks: StockData[];
  pendingStockOrders: PendingStockOrder[];
  pendingOptionOrders: PendingOptionOrder[];
  activeTicker: string;
  onSelectStock: (ticker: string, mode?: 'BUY' | 'SELL' | 'SHORT' | 'COVER') => void;
  onQuickSellStock: (ticker: string, shares: number) => void;
  onQuickCoverShort: (ticker: string, shares: number) => void;
  onCloseOption: (optionId: string) => void;
  onExerciseOption: (optionId: string) => void;
  onCancelStockOrder: (orderId: string) => void;
  onCancelOptionOrder: (orderId: string) => void;
  onOpenOptionsTab: (ticker?: string) => void;
}

export interface AccountBalances {
  netLiq: number;
  cash: number;
  buyingPower: number;
  equitiesValue: number;
  optionsValue: number;
  unrealizedPnl: number;
  unrealizedPct: number;
  openPositionCount: number;
}

export function computeSchwabBalances(
  profile: TraderProfile,
  stocks: StockData[],
  nowMs = Date.now(),
): AccountBalances {
  let equitiesValue = 0;
  let equitiesCost = 0;
  let optionsValue = 0;
  let optionsCost = 0;
  let unrealizedPnl = 0;
  let openPositionCount = 0;

  for (const st of stocks) {
    const lng = profile.longs[st.ticker];
    if (lng && lng.shares > 0) {
      const mv = lng.shares * st.price;
      const cost = lng.shares * lng.avgCost;
      equitiesValue += mv;
      equitiesCost += cost;
      unrealizedPnl += mv - cost;
      openPositionCount++;
    }
    const sh = profile.shorts[st.ticker];
    if (sh && sh.shares > 0) {
      const pnl = (sh.entryPrice - st.price) * sh.shares * sh.leverage;
      const eq = Math.max(0, sh.collateral + pnl);
      equitiesValue += eq;
      equitiesCost += sh.collateral;
      unrealizedPnl += pnl;
      openPositionCount++;
    }
  }

  for (const opt of profile.options || []) {
    const st = stocks.find((s) => s.ticker === opt.ticker);
    const m = markOptionPosition(opt, st, nowMs);
    optionsValue += m.marketValue;
    optionsCost += opt.side === 'LONG' ? opt.avgPremium * opt.contracts * 100 : opt.collateral;
    unrealizedPnl += m.unrealizedPnl;
    openPositionCount++;
  }

  const netLiq = profile.cash + equitiesValue + optionsValue;
  const totalCost = equitiesCost + optionsCost;
  const unrealizedPct = totalCost > 0 ? (unrealizedPnl / totalCost) * 100 : 0;
  return {
    netLiq,
    cash: profile.cash,
    buyingPower: profile.cash * 2,
    equitiesValue,
    optionsValue,
    unrealizedPnl,
    unrealizedPct,
    openPositionCount,
  };
}

export const SchwabAccountStrip: React.FC<{
  balances: AccountBalances;
  realizedPnl: number;
  workingCount: number;
  onJumpPositions: () => void;
  onJumpOrders: () => void;
  onJumpOptions: () => void;
}> = ({
  balances,
  realizedPnl,
  workingCount,
  onJumpPositions,
  onJumpOrders,
  onJumpOptions,
}) => {
  const pnlUp = balances.unrealizedPnl >= 0;
  return (
    <div
      id="dx-schwab-account-strip"
      className="rounded-2xl bg-gradient-to-r from-[#09182d] via-[#0c1f38] to-[#081527] border border-[#00a0df]/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono-num">
        <div>
          <div className="text-[9.5px] uppercase tracking-wider text-slate-400 font-bold">
            Total Account Value
          </div>
          <div className="text-sm sm:text-base font-black text-white">
            {formatUsd(balances.netLiq)}
          </div>
        </div>
        <div>
          <div className="text-[9.5px] uppercase tracking-wider text-slate-400 font-bold">
            Cash &amp; Sweep
          </div>
          <div className="text-sm sm:text-base font-black text-emerald-400">
            {formatUsd(balances.cash)}
          </div>
        </div>
        <div>
          <div className="text-[9.5px] uppercase tracking-wider text-slate-400 font-bold">
            Stocks Owned
          </div>
          <div className="text-xs sm:text-sm font-extrabold text-slate-100">
            {formatUsd(balances.equitiesValue)}
          </div>
        </div>
        <div>
          <div className="text-[9.5px] uppercase tracking-wider text-slate-400 font-bold">
            Options Value
          </div>
          <div className="text-xs sm:text-sm font-extrabold text-sky-300">
            {formatUsd(balances.optionsValue)}
          </div>
        </div>
        <div>
          <div className="text-[9.5px] uppercase tracking-wider text-slate-400 font-bold">
            Unrealized P&amp;L
          </div>
          <div
            className={`text-xs sm:text-sm font-black ${
              pnlUp ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {pnlUp ? '+' : ''}
            {formatUsd(balances.unrealizedPnl)} ({pnlUp ? '+' : ''}
            {balances.unrealizedPct.toFixed(1)}%)
          </div>
        </div>
        <div className="hidden md:block">
          <div className="text-[9.5px] uppercase tracking-wider text-slate-400 font-bold">
            Realized P&amp;L
          </div>
          <div
            className={`text-xs sm:text-sm font-bold ${
              realizedPnl >= 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {realizedPnl >= 0 ? '+' : ''}
            {formatUsd(realizedPnl)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onJumpPositions}
          className="px-2.5 py-1.5 rounded-lg bg-[#00a0df]/15 hover:bg-[#00a0df]/25 border border-[#00a0df]/45 text-[#38bdf8] text-[11px] font-black cursor-pointer"
        >
          💼 Positions ({balances.openPositionCount})
        </button>
        <button
          type="button"
          onClick={onJumpOrders}
          className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-300 text-[11px] font-black cursor-pointer"
        >
          📋 Orders ({workingCount} Working)
        </button>
        <button
          type="button"
          onClick={onJumpOptions}
          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-300 text-[11px] font-black cursor-pointer"
        >
          ⚡ Trade Options
        </button>
      </div>
    </div>
  );
};

export const SchwabPositionsTable: React.FC<{
  profile: TraderProfile;
  stocks: StockData[];
  onSelectStock: (ticker: string, mode?: 'BUY' | 'SELL' | 'SHORT' | 'COVER') => void;
  onQuickSellStock: (ticker: string, shares: number) => void;
  onQuickCoverShort: (ticker: string, shares: number) => void;
  onCloseOption: (optionId: string) => void;
  onExerciseOption: (optionId: string) => void;
  onOpenOptionsTab: (ticker?: string) => void;
}> = ({
  profile,
  stocks,
  onSelectStock,
  onQuickSellStock,
  onQuickCoverShort,
  onCloseOption,
  onExerciseOption,
  onOpenOptionsTab,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'STOCKS' | 'OPTIONS' | 'SHORTS'>('ALL');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const longRows = useMemo(
    () =>
      Object.entries(profile.longs)
        .filter(([, p]) => p && p.shares > 0)
        .map(([ticker, pos]) => {
          const st = stocks.find((s) => s.ticker === ticker);
          const mark = st?.price ?? pos.avgCost;
          const mv = pos.shares * mark;
          const cost = pos.shares * pos.avgCost;
          const pnl = mv - cost;
          const pct = cost > 0 ? (pnl / cost) * 100 : 0;
          return { ticker, name: st?.name ?? ticker, pos, mark, mv, cost, pnl, pct, dayChg: st?.changePct ?? 0 };
        }),
    [profile.longs, stocks],
  );

  const shortRows = useMemo(
    () =>
      Object.entries(profile.shorts)
        .filter(([, p]) => p && p.shares > 0)
        .map(([ticker, sh]) => {
          const st = stocks.find((s) => s.ticker === ticker);
          const mark = st?.price ?? sh.entryPrice;
          const pnl = (sh.entryPrice - mark) * sh.shares * sh.leverage;
          const eq = Math.max(0, sh.collateral + pnl);
          const pct = sh.collateral > 0 ? (pnl / sh.collateral) * 100 : 0;
          return { ticker, name: st?.name ?? ticker, sh, mark, eq, pnl, pct };
        }),
    [profile.shorts, stocks],
  );

  const optionRows = useMemo(
    () =>
      (profile.options || []).map((opt: OptionPosition) => {
        const st = stocks.find((s) => s.ticker === opt.ticker);
        const m = markOptionPosition(opt, st, nowMs);
        return { opt, st, ...m };
      }),
    [profile.options, stocks, nowMs],
  );

  const totalCount = longRows.length + shortRows.length + optionRows.length;

  return (
    <div id="dx-schwab-positions" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['ALL', `All (${totalCount})`],
              ['STOCKS', `Stocks (${longRows.length})`],
              ['OPTIONS', `Options (${optionRows.length})`],
              ['SHORTS', `Shorts (${shortRows.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer border transition ${
                filter === id
                  ? 'bg-[#00a0df] text-slate-950 border-[#38bdf8]'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onOpenOptionsTab()}
          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-black cursor-pointer"
        >
          + Open Options Chain
        </button>
      </div>

      {totalCount === 0 ? (
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-6 text-center space-y-2">
          <div className="text-sm font-bold text-slate-200">No Open Stock or Option Positions Yet</div>
          <p className="text-xs text-slate-400">
            Buy shares in the Charles Schwab Trade Ticket above, or open the Options Chain to trade Calls &amp; Puts. Everything you own appears right here with live P&amp;L.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#07101f]">
          <table className="w-full text-xs font-mono-num border-collapse">
            <thead>
              <tr className="bg-[#0c1a30] text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <th className="py-2 px-3 text-left">Symbol / Contract</th>
                <th className="py-2 px-2 text-left">Position</th>
                <th className="py-2 px-2 text-right">Qty</th>
                <th className="py-2 px-2 text-right">Avg Cost</th>
                <th className="py-2 px-2 text-right">Mark</th>
                <th className="py-2 px-2 text-right">Market Value</th>
                <th className="py-2 px-2 text-right">Gain / Loss</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(filter === 'ALL' || filter === 'STOCKS') &&
                longRows.map((r) => (
                  <tr
                    key={`long-${r.ticker}`}
                    className="border-b border-slate-800/70 hover:bg-slate-900/60"
                  >
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectStock(r.ticker, 'BUY')}
                        className="text-left cursor-pointer group"
                      >
                        <div className="font-black text-[#38bdf8] group-hover:underline">
                          ${r.ticker}
                        </div>
                        <div className="text-[10px] text-slate-400 font-sans truncate max-w-[160px]">
                          {r.name}
                        </div>
                      </button>
                    </td>
                    <td className="py-2 px-2">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black">
                        LONG EQUITY
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-white">
                      {r.pos.shares.toLocaleString()} sh
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      ${r.pos.avgCost.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-white">
                      ${r.mark.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right font-black text-white">
                      {formatUsd(r.mv)}
                    </td>
                    <td
                      className={`py-2 px-2 text-right font-black ${
                        r.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {r.pnl >= 0 ? '+' : ''}
                      {formatUsd(r.pnl)}{' '}
                      <span className="text-[10px] opacity-85">
                        ({r.pct >= 0 ? '+' : ''}
                        {r.pct.toFixed(1)}%)
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectStock(r.ticker, 'BUY')}
                          className="px-2 py-1 rounded bg-[#00a0df]/20 hover:bg-[#00a0df]/35 text-[#38bdf8] text-[10px] font-black cursor-pointer"
                        >
                          Trade
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenOptionsTab(r.ticker)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 text-[10px] font-black cursor-pointer"
                        >
                          Options
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickSellStock(r.ticker, r.pos.shares)}
                          className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[10px] font-black cursor-pointer"
                        >
                          Sell All
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

              {(filter === 'ALL' || filter === 'OPTIONS') &&
                optionRows.map((r) => (
                  <tr
                    key={`opt-${r.opt.id}`}
                    className="border-b border-slate-800/70 hover:bg-slate-900/60"
                  >
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => onOpenOptionsTab(r.opt.ticker)}
                        className="text-left cursor-pointer group"
                      >
                        <div className="font-black text-amber-300 group-hover:underline">
                          {formatOptionSymbol(
                            r.opt.ticker,
                            r.opt.expiryLabel,
                            r.opt.strike,
                            r.opt.type,
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Exp {formatCountdown(r.timeLeftSec)} · Δ {r.delta.toFixed(2)} ·{' '}
                          <span className={r.itm ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                            {r.itm ? `ITM ($${r.intrinsic.toFixed(2)})` : 'OTM'}
                          </span>
                        </div>
                      </button>
                    </td>
                    <td className="py-2 px-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                          r.opt.side === 'LONG'
                            ? r.opt.type === 'CALL'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-sky-500/20 text-sky-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {r.opt.side} {r.opt.type}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-white">
                      {r.opt.side === 'SHORT' ? '-' : ''}
                      {r.opt.contracts}×
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      ${r.opt.avgPremium.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-white">
                      ${r.mark.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right font-black text-white">
                      {formatUsd(r.marketValue)}
                    </td>
                    <td
                      className={`py-2 px-2 text-right font-black ${
                        r.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {r.unrealizedPnl >= 0 ? '+' : ''}
                      {formatUsd(r.unrealizedPnl)}{' '}
                      <span className="text-[10px] opacity-85">
                        ({r.pnlPct >= 0 ? '+' : ''}
                        {r.pnlPct.toFixed(1)}%)
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {r.opt.side === 'LONG' && r.itm && (
                          <button
                            type="button"
                            onClick={() => onExerciseOption(r.opt.id)}
                            className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 text-[10px] font-black cursor-pointer"
                          >
                            Exercise
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCloseOption(r.opt.id)}
                          className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[10px] font-black cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

              {(filter === 'ALL' || filter === 'SHORTS') &&
                shortRows.map((r) => (
                  <tr
                    key={`short-${r.ticker}`}
                    className="border-b border-slate-800/70 hover:bg-slate-900/60"
                  >
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectStock(r.ticker, 'COVER')}
                        className="text-left cursor-pointer group"
                      >
                        <div className="font-black text-rose-300 group-hover:underline">
                          ${r.ticker}
                        </div>
                        <div className="text-[10px] text-slate-400 font-sans truncate max-w-[160px]">
                          {r.name}
                        </div>
                      </button>
                    </td>
                    <td className="py-2 px-2">
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-black">
                        SHORT {r.sh.leverage}×
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-rose-200">
                      -{r.sh.shares.toLocaleString()} sh
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      ${r.sh.entryPrice.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-white">
                      ${r.mark.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right font-black text-white">
                      {formatUsd(r.eq)}
                    </td>
                    <td
                      className={`py-2 px-2 text-right font-black ${
                        r.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {r.pnl >= 0 ? '+' : ''}
                      {formatUsd(r.pnl)}{' '}
                      <span className="text-[10px] opacity-85">
                        ({r.pct >= 0 ? '+' : ''}
                        {r.pct.toFixed(1)}%)
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onQuickCoverShort(r.ticker, r.sh.shares)}
                        className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-300 text-[10px] font-black cursor-pointer"
                      >
                        Cover Short
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const SchwabOrderStatusTable: React.FC<{
  stocks: StockData[];
  pendingStockOrders: PendingStockOrder[];
  pendingOptionOrders: PendingOptionOrder[];
  orderHistory: OrderHistoryEntry[];
  onCancelStockOrder: (id: string) => void;
  onCancelOptionOrder: (id: string) => void;
}> = ({
  stocks,
  pendingStockOrders,
  pendingOptionOrders,
  orderHistory,
  onCancelStockOrder,
  onCancelOptionOrder,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'WORKING' | 'FILLED' | 'CANCELED'>('ALL');
  const workingCount = pendingStockOrders.length + pendingOptionOrders.length;
  const filledCount = orderHistory.filter((o) => o.status === 'FILLED').length;

  const filteredHistory = useMemo(() => {
    if (filter === 'WORKING') return [];
    if (filter === 'FILLED') return orderHistory.filter((o) => o.status === 'FILLED');
    if (filter === 'CANCELED') {
      return orderHistory.filter((o) => o.status === 'CANCELED' || o.status === 'EXPIRED');
    }
    return orderHistory;
  }, [orderHistory, filter]);

  const showWorking = filter === 'ALL' || filter === 'WORKING';

  return (
    <div id="dx-schwab-orders" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['ALL', `All Orders (${workingCount + orderHistory.length})`],
              ['WORKING', `Working (${workingCount})`],
              ['FILLED', `Filled (${filledCount})`],
              ['CANCELED', 'Canceled / Expired'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer border transition ${
                filter === id
                  ? 'bg-[#00a0df] text-slate-950 border-[#38bdf8]'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[10px] font-mono-num text-slate-400">
          Schwab Order Status · Real-Time Execution Ledger
        </span>
      </div>

      {(!showWorking || workingCount === 0) && filteredHistory.length === 0 ? (
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-6 text-center space-y-1.5">
          <div className="text-sm font-bold text-slate-200">No Orders in This View</div>
          <p className="text-xs text-slate-400">
            Place a Market, Limit, Stop, Stop-Limit, or Options order and track its live status right here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#07101f]">
          <table className="w-full text-xs font-mono-num border-collapse">
            <thead>
              <tr className="bg-[#0c1a30] text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <th className="py-2 px-3 text-left">Time</th>
                <th className="py-2 px-2 text-left">Status</th>
                <th className="py-2 px-2 text-left">Order Description</th>
                <th className="py-2 px-2 text-left">Type</th>
                <th className="py-2 px-2 text-right">Trigger / Fill</th>
                <th className="py-2 px-2 text-right">Est / Total</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {showWorking &&
                pendingStockOrders.map((o) => {
                  const st = stocks.find((s) => s.ticker === o.ticker);
                  const target = o.limitPrice ?? o.stopPrice ?? 0;
                  const distPct = st && target > 0 ? ((target - st.price) / st.price) * 100 : null;
                  return (
                    <tr
                      key={o.id}
                      className="border-b border-slate-800/70 bg-sky-950/15 hover:bg-sky-950/25"
                    >
                      <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                        {new Date(o.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2 px-2">
                        <span className="px-1.5 py-0.5 rounded bg-[#00a0df]/25 text-[#38bdf8] text-[10px] font-black">
                          ● WORKING
                        </span>
                      </td>
                      <td className="py-2 px-2 font-bold text-white">
                        {o.action} {o.shares} ${o.ticker}{' '}
                        <span className="text-[10px] text-slate-400">({o.timing})</span>
                      </td>
                      <td className="py-2 px-2 text-amber-300">{o.orderType.replace('_', ' ')}</td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {o.stopPrice != null && `Stp $${o.stopPrice.toFixed(2)} `}
                        {o.limitPrice != null && `Lmt $${o.limitPrice.toFixed(2)}`}
                        {distPct != null && (
                          <div className="text-[10px] text-slate-400">
                            {Math.abs(distPct).toFixed(1)}% {distPct >= 0 ? 'above' : 'below'} spot
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-white">
                        {formatUsd(o.shares * target)}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onCancelStockOrder(o.id)}
                          className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[10px] font-black cursor-pointer"
                        >
                          Cancel
                        </button>
                      </td>
                    </tr>
                  );
                })}

              {showWorking &&
                pendingOptionOrders.map((o) => (
                  <tr
                    key={o.id}
                    className="border-b border-slate-800/70 bg-amber-950/15 hover:bg-amber-950/25"
                  >
                    <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                      {new Date(o.createdAt).toLocaleTimeString()}
                    </td>
                    <td className="py-2 px-2">
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 text-[10px] font-black">
                        ● WORKING OPT
                      </span>
                    </td>
                    <td className="py-2 px-2 font-bold text-amber-200">
                      {o.action} {o.contracts}×{' '}
                      {formatOptionSymbol(o.ticker, o.expiryLabel, o.strike, o.type)}
                    </td>
                    <td className="py-2 px-2 text-sky-300">OPT LIMIT</td>
                    <td className="py-2 px-2 text-right text-slate-200">
                      Lmt ${o.limitPrice.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-white">
                      {formatUsd(o.contracts * 100 * o.limitPrice)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onCancelOptionOrder(o.id)}
                        className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[10px] font-black cursor-pointer"
                      >
                        Cancel
                      </button>
                    </td>
                  </tr>
                ))}

              {filteredHistory.map((h) => {
                const statusCls =
                  h.status === 'FILLED'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : h.status === 'CANCELED'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-slate-700 text-slate-300';
                return (
                  <tr key={h.id} className="border-b border-slate-800/60 hover:bg-slate-900/50">
                    <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                      {new Date(h.createdAt).toLocaleTimeString()}
                    </td>
                    <td className="py-2 px-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${statusCls}`}>
                        {h.status}
                      </span>
                    </td>
                    <td className="py-2 px-2 font-bold text-slate-100">
                      {h.description}
                      {h.assetClass === 'OPTION' && (
                        <span className="ml-1.5 px-1 py-0.2 rounded bg-violet-500/20 text-violet-300 text-[9px] font-black">
                          OPT
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-slate-400">{h.orderType.replace('_', ' ')}</td>
                    <td className="py-2 px-2 text-right text-slate-200">
                      {h.fillPrice != null
                        ? `$${h.fillPrice.toFixed(2)}`
                        : h.limitOrStopPrice != null
                          ? `$${h.limitOrStopPrice.toFixed(2)}`
                          : '—'}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-white">
                      {formatUsd(h.totalUsd)}
                      {h.pnl != null && (
                        <div
                          className={`text-[10px] ${
                            h.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {h.pnl >= 0 ? '+' : ''}
                          {formatUsd(h.pnl)}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right text-[10px] text-slate-500">
                      {h.id.slice(-6).toUpperCase()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
