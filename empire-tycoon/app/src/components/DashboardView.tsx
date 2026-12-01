import React from 'react';
import {
  TrendingUp,
  Building2,
  Crown,
  Globe2,
  Rocket,
  FlaskConical,
  CheckCircle2,
  ArrowRight,
  PieChart,
  Award,
} from 'lucide-react';
import { ALL_BUSINESSES } from '../data/businesses';
import { RESEARCH_BY_ID } from '../data/research';
import { formatDuration, formatMoney, formatNumber, formatPercent, formatRate } from '../engine/decimal';
import {
  calculatePendingEmpirePoints,
  computeGlobalModifiers,
  getBusinessMetrics,
  getEmpireValuation,
  getPassiveIncomePerSec,
  getTotalMarketShare,
  getTotalRevenuePerSec,
} from '../engine/economy';
import { useGameStore } from '../store/useGameStore';
import { BusinessIcon } from './BusinessIcon';

export const DashboardView: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const claimDailyChallenge = useGameStore((s) => s.claimDailyChallenge);

  const mods = computeGlobalModifiers(game);
  const revPerSec = getTotalRevenuePerSec(game, mods);
  const passivePerSec = getPassiveIncomePerSec(game, mods);
  const valuation = getEmpireValuation(game, mods);
  const marketShare = getTotalMarketShare(game);
  const pendingEP = calculatePendingEmpirePoints(game);

  const ownedBiz = ALL_BUSINESSES.map((def) => ({
    def,
    met: getBusinessMetrics(game, def.id, mods),
  }))
    .filter((x) => x.met.owned > 0)
    .sort((a, b) => (b.met.revenuePerSec.gt(a.met.revenuePerSec) ? 1 : -1));

  const totalUnits = ownedBiz.reduce((acc, x) => acc + x.met.owned, 0);
  const unlockedRegions = Object.values(game.regions).filter((r) => r.unlocked).length;
  const acquiredCount = Object.values(game.corporate.competitors).filter((c) => c.acquired).length;

  // Sparkline SVG points
  const hist = game.revenueHistory.length >= 2 ? game.revenueHistory : [0, 0];
  const maxH = Math.max(1e-9, ...hist);
  const minH = Math.min(...hist);
  const span = Math.max(1e-9, maxH - minH);
  const sparkPts = hist
    .map((v, i) => {
      const x = (i / Math.max(1, hist.length - 1)) * 100;
      const y = 38 - ((v - minH) / span) * 32;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-5">
      {/* Executive Header */}
      <div className="panel-surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
            Executive Command Overview
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            {game.corporate.formed ? game.corporate.companyName : 'Your Growing Business Empire'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {totalUnits.toLocaleString()} operating locations · {game.unlockedDistricts.length}/8 city districts · {unlockedRegions}/7 global regions · {acquiredCount}/12 acquisitions
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('businesses')}
            className="btn-emerald px-4 py-2.5 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer"
          >
            <span>Operate Businesses</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('city')}
            className="px-4 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-sm font-semibold text-white inline-flex items-center gap-2 transition cursor-pointer"
          >
            <Building2 className="w-4 h-4 text-amber-400" />
            <span>Explore 3D City</span>
          </button>
        </div>
      </div>

      {/* Primary Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="panel-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
            <span>Enterprise Valuation</span>
            <Crown className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-amber-300 mt-2">
            {formatMoney(valuation)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Lifetime Earned: <span className="font-mono-num text-slate-200">{formatMoney(game.lifetimeEarnings)}</span>
          </div>
        </div>

        <div className="panel-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
            <span>Total Cashflow</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-emerald-400 mt-2">
            {formatRate(revPerSec)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Passive Corp/RE: <span className="font-mono-num text-emerald-300">{formatRate(passivePerSec)}</span>
          </div>
        </div>

        <div className="panel-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
            <span>Global Multiplier</span>
            <Award className="w-4 h-4 text-sky-400" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-white mt-2">
            ×{formatNumber(mods.globalRevenueMult, 2)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Speed: <span className="font-mono-num text-sky-300">×{mods.globalSpeedMult.toFixed(2)}</span> · Investor: <span className="font-mono-num text-amber-300">+{formatNumber(mods.investorBonusPct, 0)}%</span>
          </div>
        </div>

        <div className="panel-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
            <span>Global Market Share</span>
            <PieChart className="w-4 h-4 text-emerald-300" />
          </div>
          <div className="font-mono-num text-2xl font-bold text-white mt-2">
            {formatPercent(marketShare)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Pending Prestige: <span className="font-mono-num text-amber-300">+{formatNumber(pendingEP, 0)} EP</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Revenue Trend + Top Businesses */}
        <div className="lg:col-span-7 space-y-5">
          <div className="panel-surface rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-display font-bold text-base text-white">Live Revenue Trajectory</h2>
                <p className="text-xs text-slate-400">Real-time cashflow per second across all active divisions</p>
              </div>
              <span className="font-mono-num text-sm font-bold text-emerald-400">
                {formatRate(revPerSec)}
              </span>
            </div>
            <div className="h-28 rounded-xl bg-[#070b14] border border-slate-800/90 p-2">
              <svg viewBox="0 0 100 42" preserveAspectRatio="none" className="w-full h-full">
                <defs>
                  <linearGradient id="sparkFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <polygon points={`0,42 ${sparkPts} 100,42`} fill="url(#sparkFill)" />
                <polyline
                  points={sparkPts}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </div>
          </div>

          <div className="panel-surface rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display font-bold text-base text-white">Top Revenue Generators</h2>
              <button
                type="button"
                onClick={() => setActiveTab('businesses')}
                className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Manage all →
              </button>
            </div>
            <div className="space-y-2.5">
              {ownedBiz.slice(0, 6).map(({ def, met }) => (
                <div
                  key={def.id}
                  className="panel-card rounded-xl p-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <BusinessIcon icon={def.icon} accent={def.accentColor} className="w-10 h-10" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{def.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {met.owned} owned · {met.automated ? 'Automated' : 'Manual'} · {formatDuration(met.cycleDuration)}/cycle
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-num text-sm font-bold text-emerald-400">
                      {formatRate(met.revenuePerSec)}
                    </div>
                    <div className="font-mono-num text-[11px] text-slate-400">
                      {formatMoney(met.revenuePerCycle)}/cycle
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Daily Challenges, Active Research, Strategic Gateways */}
        <div className="lg:col-span-5 space-y-5">
          {/* Daily Challenges */}
          <div className="panel-surface rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display font-bold text-base text-white">Daily Challenges</h2>
              <span className="text-[11px] font-mono-num text-slate-400">{game.dailyDate}</span>
            </div>
            <div className="space-y-2.5">
              {game.dailyChallenges.map((dc) => {
                const done = dc.progress >= dc.target;
                const pct = Math.min(100, (dc.progress / Math.max(1, dc.target)) * 100);
                return (
                  <div key={dc.id} className="panel-card rounded-xl p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-100">{dc.title}</div>
                        <div className="text-xs text-slate-400">{dc.description}</div>
                      </div>
                      {dc.claimed ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 shrink-0">
                          <CheckCircle2 className="w-4 h-4" /> Claimed
                        </span>
                      ) : done ? (
                        <button
                          type="button"
                          onClick={() => claimDailyChallenge(dc.id)}
                          className="btn-gold px-3 py-1.5 rounded-lg text-xs shrink-0 cursor-pointer"
                        >
                          Claim Bonus
                        </button>
                      ) : (
                        <span className="font-mono-num text-xs text-slate-300 shrink-0">
                          {dc.progress}/{dc.target}
                        </span>
                      )}
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 mt-2 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Research */}
          <div className="panel-surface rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-sky-400" />
                <span>Active R&amp;D Projects</span>
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('research')}
                className="text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                Open Tree ({game.researchCompleted.length}/27) →
              </button>
            </div>
            {game.activeResearch.length === 0 ? (
              <p className="text-xs text-slate-400">
                No active research. Start a technology project to unlock permanent efficiency, AI, and Space Exploration multipliers.
              </p>
            ) : (
              <div className="space-y-2 mt-2">
                {game.activeResearch.map((ar) => {
                  const tech = RESEARCH_BY_ID[ar.id];
                  const pct = Math.min(100, (ar.elapsed / Math.max(1, ar.duration)) * 100);
                  return (
                    <div key={ar.id} className="panel-card rounded-xl p-2.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-sky-300">{tech?.name || ar.id}</span>
                        <span className="font-mono-num text-slate-300">
                          {formatDuration(Math.max(0, ar.duration - ar.elapsed))}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-900 mt-1.5 overflow-hidden">
                        <div className="h-full bg-sky-400 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Strategic Expansion Gateways */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('global')}
              className="panel-card rounded-xl p-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer"
            >
              <Globe2 className="w-5 h-5 text-emerald-400 mb-1.5" />
              <div className="font-bold text-sm text-white">Global Markets</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {unlockedRegions}/7 continents live
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('space')}
              className="panel-card rounded-xl p-3.5 text-left hover:border-amber-500/40 transition cursor-pointer"
            >
              <Rocket className="w-5 h-5 text-amber-400 mb-1.5" />
              <div className="font-bold text-sm text-white">Space Economy</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {game.space.unlocked ? 'Solar system active' : 'Unlock orbital charter'}
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
