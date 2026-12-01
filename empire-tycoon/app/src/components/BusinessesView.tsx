import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Zap, Lock, CheckCircle2, Sparkles } from 'lucide-react';
import { CITY_BUSINESSES, REGIONAL_BUSINESSES, SPACE_BUSINESSES } from '../data/businesses';
import { formatDuration, formatMoney, formatRate } from '../engine/decimal';
import { computeGlobalModifiers, getBusinessMetrics } from '../engine/economy';
import type { BusinessDef, BusinessScope, BuyAmount } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { BusinessIcon } from './BusinessIcon';
import { ManagersUpgradesPanel } from './ManagersUpgradesPanel';

const BUY_OPTIONS: BuyAmount[] = [1, 10, 100, 'MAX'];

export const BusinessesView: React.FC = () => {
  const [scope, setScope] = useState<BusinessScope>('city');
  const game = useGameStore((s) => s.game);
  const setBuyAmount = useGameStore((s) => s.setBuyAmount);
  const runBusiness = useGameStore((s) => s.runBusiness);
  const buyBusiness = useGameStore((s) => s.buyBusiness);
  const setActiveTab = useGameStore((s) => s.setActiveTab);

  const mods = computeGlobalModifiers(game);
  const list: BusinessDef[] =
    scope === 'city'
      ? CITY_BUSINESSES
      : scope === 'regional'
        ? REGIONAL_BUSINESSES
        : SPACE_BUSINESSES;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Main Business Operations Grid */}
      <div className="xl:col-span-8 space-y-4">
        <div className="panel-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
              Business Portfolio
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Click any icon to run a manual cycle, hire managers to automate, and scale milestones for massive multipliers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Filter */}
            <div className="flex items-center bg-[#070b14] p-1 rounded-xl border border-slate-800">
              {([
                ['city', 'City (10)'],
                ['regional', 'Global (7)'],
                ['space', 'Space (10)'],
              ] as [BusinessScope, string][]).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setScope(id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    scope === id
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Bulk Buy Selector */}
            <div className="flex items-center bg-[#070b14] p-1 rounded-xl border border-slate-800">
              {BUY_OPTIONS.map((amt) => (
                <button
                  key={String(amt)}
                  id={`buy-amt-${amt}`}
                  type="button"
                  onClick={() => setBuyAmount(amt)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono-num font-bold transition cursor-pointer ${
                    game.buyAmount === amt
                      ? 'bg-amber-400 text-[#1a1002]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {amt === 'MAX' ? 'MAX' : `${amt}×`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Businesses Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {list.map((def) => {
            const rt = game.businesses[def.id];
            const met = getBusinessMetrics(game, def.id, mods);
            const pct =
              met.owned === 0
                ? 0
                : met.automated && met.cycleDuration < 0.25
                  ? 100
                  : Math.min(100, (rt.progress / met.cycleDuration) * 100);
            const turbo = met.automated && met.cycleDuration < 0.25;

            const msRange = met.nextMilestone
              ? Math.max(1, met.nextMilestone.count - met.prevMilestoneCount)
              : 1;
            const msPct = met.nextMilestone
              ? Math.min(100, Math.max(0, ((met.owned - met.prevMilestoneCount) / msRange) * 100))
              : 100;

            return (
              <motion.div
                key={def.id}
                layout="position"
                className={`panel-card rounded-2xl p-3.5 flex flex-col gap-3 transition ${
                  !met.unlocked ? 'opacity-65' : ''
                }`}
              >
                {/* Header */}
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    id={`run-${def.id}`}
                    disabled={!met.unlocked || met.owned <= 0 || met.automated || rt.running}
                    onClick={() => runBusiness(def.id)}
                    title={
                      met.automated
                        ? 'Automated by manager'
                        : met.owned > 0
                          ? 'Click to collect revenue cycle'
                          : 'Purchase first unit to operate'
                    }
                    className={`relative group rounded-xl transition ${
                      met.owned > 0 && !met.automated && !rt.running
                        ? 'cursor-pointer hover:scale-[1.04] ring-2 ring-emerald-500/45'
                        : 'cursor-default'
                    }`}
                  >
                    <BusinessIcon icon={def.icon} accent={def.accentColor} className="w-14 h-14" />
                    <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-[#070b14] border border-slate-700 font-mono-num text-[11px] font-bold text-white shadow">
                      {met.owned}
                    </span>
                    {met.owned > 0 && !met.automated && !rt.running && (
                      <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-emerald-500 text-[#04130d] flex items-center justify-center shadow">
                        <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                      </span>
                    )}
                    {met.automated && met.owned > 0 && (
                      <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-amber-400 text-[#1a1002] flex items-center justify-center shadow">
                        <Zap className="w-3 h-3 fill-current" />
                      </span>
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-base text-white truncate">
                        {def.name}
                      </h3>
                      <span className="font-mono-num text-xs font-semibold text-emerald-400 shrink-0">
                        {met.owned > 0 ? formatRate(met.revenuePerSec) : formatMoney(met.revenuePerCycle)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">{def.tagline}</p>

                    {/* Live Cycle Bar */}
                    <div className="mt-2">
                      <div className="relative h-5 rounded-lg bg-[#070b14] border border-slate-800 overflow-hidden flex items-center justify-between px-2">
                        <div
                          className={`absolute inset-y-0 left-0 transition-[width] duration-100 ${
                            turbo
                              ? 'bg-gradient-to-r from-emerald-500/80 via-emerald-400/90 to-amber-400/80 progress-sheen'
                              : 'bg-gradient-to-r from-emerald-600/85 to-emerald-400/85'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                        <span className="relative z-10 font-mono-num text-[11px] font-bold text-white drop-shadow">
                          {formatMoney(met.revenuePerCycle)}
                        </span>
                        <span className="relative z-10 font-mono-num text-[10px] font-semibold text-slate-200 drop-shadow">
                          {turbo
                            ? 'TURBO'
                            : met.owned > 0 && (rt.running || met.automated)
                              ? formatDuration(Math.max(0, met.cycleDuration - rt.progress))
                              : formatDuration(met.cycleDuration)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Milestone + Buy Action Footer */}
                <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-800/70">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                      <span className="truncate flex items-center gap-1">
                        {met.nextMilestone ? (
                          <>
                            <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
                            <span>Next ×{met.nextMilestone.count}: {met.nextMilestone.label.split('(')[1]?.replace(')', '') || 'Boost'}</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            <span>Max Milestones Unlocked</span>
                          </>
                        )}
                      </span>
                      <span className="font-mono-num text-slate-300 shrink-0">
                        {met.nextMilestone ? `${met.owned}/${met.nextMilestone.count}` : 'MAX'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 rounded-full transition-all duration-300"
                        style={{ width: `${msPct}%` }}
                      />
                    </div>
                  </div>

                  {!met.unlocked ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab(def.scope === 'regional' ? 'global' : 'space')}
                      className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Unlock {def.scope === 'regional' ? 'Region' : 'Planet'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      id={`buy-${def.id}`}
                      disabled={!met.canAfford}
                      onClick={() => buyBusiness(def.id)}
                      className="btn-emerald px-3.5 py-2 rounded-xl text-xs flex flex-col items-end leading-tight min-w-[118px] shrink-0 cursor-pointer"
                    >
                      <span className="text-[10px] uppercase tracking-wider opacity-85">
                        Buy {met.buyCount}×
                      </span>
                      <span className="font-mono-num text-xs font-extrabold">
                        {formatMoney(met.buyCost)}
                      </span>
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Right Column: Managers & Upgrades */}
      <div className="xl:col-span-4">
        <ManagersUpgradesPanel />
      </div>
    </div>
  );
};
