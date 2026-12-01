import React from 'react';
import { Handshake, Percent, TrendingUp, CheckCircle2, Scale } from 'lucide-react';
import { COMPETITORS } from '../data/corporations';
import { D, Decimal, formatMoney, formatPercent, formatRate } from '../engine/decimal';
import { getCompetitorAskPrice } from '../engine/economy';
import { useGameStore } from '../store/useGameStore';
import { emitFxFromElement } from './FxLayer';

export const AcquisitionsView: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const negotiateCompetitor = useGameStore((s) => s.negotiateCompetitor);
  const buyCompetitorShares = useGameStore((s) => s.buyCompetitorShares);
  const acquireCompetitor = useGameStore((s) => s.acquireCompetitor);

  const cash = D(game.cash);
  const now = Date.now();
  const acquiredCount = COMPETITORS.filter((c) => game.corporate.competitors[c.id]?.acquired).length;

  return (
    <div className="space-y-4">
      <div className="panel-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Handshake className="w-5 h-5 text-amber-400" />
            <span>Mergers &amp; Acquisitions Marketplace</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track rival valuations, negotiate discounts, accumulate dividend-paying shares, or execute full takeovers to absorb competitors into your empire.
          </p>
        </div>
        <div className="px-3.5 py-2 rounded-xl bg-[#070b14] border border-slate-800 text-xs">
          <span className="text-slate-400">Competitors Absorbed: </span>
          <span className="font-mono-num font-bold text-amber-300">
            {acquiredCount} / {COMPETITORS.length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {COMPETITORS.map((c) => {
          const rt = game.corporate.competitors[c.id];
          if (!rt) return null;
          const rev = D(rt.currentRevenuePerSec);
          const exp = D(rt.currentExpensesPerSec);
          const net = Decimal.max(new Decimal(0), rev.minus(exp));
          const askPrice = getCompetitorAskPrice(game, c.id);
          const remaining = Math.max(0, 100 - rt.sharesOwnedPct);
          const share10Cost = remaining > 0 ? askPrice.mul(Math.min(10, remaining) / remaining) : new Decimal(0);
          const negCooldown = Math.max(0, Math.ceil((15000 - (now - rt.lastNegotiatedAt)) / 1000));
          const canNegotiate = !rt.acquired && rt.negotiatedDiscount < 0.25 && negCooldown <= 0;

          return (
            <div key={c.id} className="panel-card rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-bold">
                        {c.ticker}
                      </span>
                      <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                        {c.industry}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-base text-white mt-1">{c.name}</h3>
                  </div>

                  {rt.acquired ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-bold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Owned
                    </span>
                  ) : (
                    <span className="font-mono-num text-xs px-2 py-1 rounded-lg bg-[#070b14] border border-slate-800 text-sky-300 font-semibold shrink-0">
                      {rt.sharesOwnedPct}% Stake
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{c.description}</p>

                <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
                  <div className="bg-[#070b14] rounded-lg p-2">
                    <div className="text-[10px] text-slate-400">Valuation</div>
                    <div className="font-mono-num font-bold text-amber-300">
                      {formatMoney(rt.currentValuation)}
                    </div>
                  </div>
                  <div className="bg-[#070b14] rounded-lg p-2">
                    <div className="text-[10px] text-slate-400">Net Profit/s</div>
                    <div className="font-mono-num font-bold text-emerald-400">
                      +{formatRate(net)}
                    </div>
                  </div>
                  <div className="bg-[#070b14] rounded-lg p-2">
                    <div className="text-[10px] text-slate-400">Rev / Exp</div>
                    <div className="font-mono-num text-[11px] text-slate-200">
                      {formatMoney(rev)} / {formatMoney(exp)}
                    </div>
                  </div>
                  <div className="bg-[#070b14] rounded-lg p-2">
                    <div className="text-[10px] text-slate-400">Share · Growth</div>
                    <div className="font-mono-num text-[11px] text-sky-300 flex items-center gap-1">
                      <span>{formatPercent(c.marketShare)}</span>
                      <TrendingUp className="w-3 h-3 text-emerald-400" />
                      <span>+{c.growthRate}%/m</span>
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-[11px]">
                  <span className="text-emerald-300 font-semibold">
                    Takeover Synergy: +{c.synergyBonus}% Global Revenue
                  </span>
                  {rt.negotiatedDiscount > 0 && !rt.acquired && (
                    <span className="text-amber-300 font-mono-num font-bold">
                      -{Math.round(rt.negotiatedDiscount * 100)}% Discount
                    </span>
                  )}
                </div>
              </div>

              {!rt.acquired && (
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!canNegotiate}
                      onClick={(e) => {
                        if (negotiateCompetitor(c.id)) {
                          emitFxFromElement(e.currentTarget, { label: '-5% DEAL', tone: 'sky', count: 8 });
                        }
                      }}
                      className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-xs font-semibold text-sky-300 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      <span>
                        {rt.negotiatedDiscount >= 0.25
                          ? 'Max -25%'
                          : negCooldown > 0
                            ? `Wait ${negCooldown}s`
                            : 'Negotiate -5%'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={cash.lt(share10Cost)}
                      onClick={(e) => {
                        if (buyCompetitorShares(c.id, 10)) {
                          emitFxFromElement(e.currentTarget, { label: '+10% STAKE', tone: 'emerald', count: 10 });
                        }
                      }}
                      className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-xs font-mono-num font-semibold text-emerald-300 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Percent className="w-3 h-3" />
                      <span>+10% ({formatMoney(share10Cost)})</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    id={`acquire-${c.id}`}
                    disabled={cash.lt(askPrice)}
                    onClick={(e) => {
                      if (acquireCompetitor(c.id)) {
                        emitFxFromElement(e.currentTarget, { label: 'ACQUIRED!', tone: 'gold', count: 18 });
                      }
                    }}
                    className="btn-gold w-full py-2 rounded-xl text-xs font-mono-num cursor-pointer"
                  >
                    Acquire {remaining}% Full Control — {formatMoney(askPrice)}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
