import React, { useState } from 'react';
import { Crown, RefreshCw, Sparkles, CheckCircle2, AlertTriangle } from 'lucide-react';
import { PRESTIGE_UPGRADES } from '../data/upgrades';
import { D, formatMoney, formatNumber } from '../engine/decimal';
import {
  calculatePendingEmpirePoints,
  computeGlobalModifiers,
} from '../engine/economy';
import { useGameStore } from '../store/useGameStore';

export const PrestigeView: React.FC = () => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const game = useGameStore((s) => s.game);
  const buyUpgrade = useGameStore((s) => s.buyUpgrade);
  const performEmpireReset = useGameStore((s) => s.performEmpireReset);

  const mods = computeGlobalModifiers(game);
  const pendingEP = calculatePendingEmpirePoints(game);
  const epBal = D(game.empirePoints);
  const totalEP = D(game.totalEmpirePointsEarned);
  const nextTotalEP = totalEP.plus(pendingEP);
  const hasLuxury = game.unlockedDistricts.includes('luxury');
  const nextInvestorPct = nextTotalEP.mul(hasLuxury ? 24 : 12);

  return (
    <div className="space-y-5">
      {/* Empire Reset Hero */}
      <div className="panel-surface rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-amber-500/30">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-400">
            <Crown className="w-4 h-4" />
            <span>Empire Reset · Dynasty Prestige #{game.prestigeCount}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            Ascend &amp; Claim Permanent Empire Points
          </h1>
          <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
            Liquidating your current holdings grants permanent <b>Empire Points (EP)</b> based on lifetime earnings. Every earned EP permanently boosts global revenue by <b>+12%</b> (<b>+24%</b> with Luxury District) AND unlocks permanent Dynasty Upgrades below. Achievements and Prestige Upgrades are always preserved.
          </p>
        </div>

        <div className="panel-card rounded-2xl p-4 min-w-[260px] space-y-3">
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Available EP</span>
            <span className="font-mono-num font-bold text-amber-300">{formatNumber(epBal, 0)} EP</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Pending on Reset</span>
            <span id="pending-ep" className="font-mono-num font-bold text-emerald-400">
              +{formatNumber(pendingEP, 0)} EP
            </span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Investor Bonus</span>
            <span className="font-mono-num font-bold text-white">
              +{formatNumber(mods.investorBonusPct, 0)}% →{' '}
              <span className="text-amber-300">+{formatNumber(nextInvestorPct, 0)}%</span>
            </span>
          </div>
          <button
            type="button"
            id="btn-open-prestige"
            disabled={pendingEP.lte(0)}
            onClick={() => setConfirmOpen(true)}
            className="btn-gold w-full py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>
              {pendingEP.gt(0)
                ? `Empire Reset (+${formatNumber(pendingEP, 0)} EP)`
                : 'Earn $1M Lifetime to Reset'}
            </span>
          </button>
        </div>
      </div>

      {/* Confirmation Dialog */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="panel-surface rounded-2xl p-6 max-w-md w-full border border-amber-400/40 space-y-4">
            <div className="flex items-center gap-2 text-amber-300 font-display text-xl font-bold">
              <AlertTriangle className="w-5 h-5" />
              <span>Confirm Empire Reset</span>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              You will liquidate current businesses, cash, corporate divisions, and regional holdings in exchange for{' '}
              <b className="text-emerald-400 font-mono-num">+{formatNumber(pendingEP, 0)} Empire Points</b>. You will restart with{' '}
              <b className="text-amber-300 font-mono-num">{formatMoney(mods.startingCash)}</b> seed capital plus all Achievements and Dynasty Prestige Upgrades intact.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-prestige"
                onClick={() => {
                  performEmpireReset();
                  setConfirmOpen(false);
                }}
                className="btn-gold flex-1 py-2.5 rounded-xl text-sm cursor-pointer"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Dynasty Upgrades Shop */}
      <div className="panel-surface rounded-2xl p-4">
        <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>Permanent Dynasty Prestige Shop</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {PRESTIGE_UPGRADES.map((u) => {
            const owned = game.prestigeUpgrades.includes(u.id);
            const cost = D(u.cost);
            const canBuy = !owned && epBal.gte(cost);
            return (
              <div
                key={u.id}
                className={`panel-card rounded-xl p-3.5 flex flex-col justify-between gap-2.5 ${
                  owned ? 'border-emerald-500/35' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-amber-200">{u.name}</span>
                    <span className="font-mono-num text-xs font-bold text-amber-400">
                      {formatNumber(cost, 0)} EP
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1">{u.description}</p>
                </div>
                {owned ? (
                  <div className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" /> Permanently Owned
                  </div>
                ) : (
                  <button
                    type="button"
                    id={`prestige-upg-${u.id}`}
                    disabled={!canBuy}
                    onClick={() => buyUpgrade(u.id)}
                    className="btn-gold w-full py-2 rounded-lg text-xs font-mono-num cursor-pointer"
                  >
                    Unlock ({formatNumber(cost, 0)} EP)
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
