import React, { useState } from 'react';
import {
  Briefcase,
  Building2,
  GitMerge,
  Layers,
  ShieldCheck,
  TrendingUp,
  CheckCircle2,
  History,
  Landmark,
} from 'lucide-react';
import { BUSINESS_BY_ID } from '../data/businesses';
import {
  BUSINESS_MERGERS,
  COMMERCIAL_REAL_ESTATE,
  COMPETITORS,
  CORP_FORMATION_COST,
  CORPORATE_DIVISIONS,
} from '../data/corporations';
import { D, Decimal, formatMoney, formatPercent, formatRate } from '../engine/decimal';
import {
  computeGlobalModifiers,
  getEmpireValuation,
  getHqUpgradeCost,
  getPassiveIncomePerSec,
  getRealEstateCost,
  getTotalMarketShare,
  getTotalRevenuePerSec,
} from '../engine/economy';
import { useGameStore } from '../store/useGameStore';

export const CorporateView: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const formCorporation = useGameStore((s) => s.formCorporation);
  const renameCorporation = useGameStore((s) => s.renameCorporation);
  const upgradeHq = useGameStore((s) => s.upgradeHq);
  const createDivision = useGameStore((s) => s.createDivision);
  const completeMerger = useGameStore((s) => s.completeMerger);
  const buyRealEstate = useGameStore((s) => s.buyRealEstate);
  const toggleSubsidiary = useGameStore((s) => s.toggleSubsidiary);
  const setActiveTab = useGameStore((s) => s.setActiveTab);

  const [corpNameInput, setCorpNameInput] = useState(game.corporate.companyName);

  const mods = computeGlobalModifiers(game);
  const cash = D(game.cash);
  const valuation = getEmpireValuation(game, mods);
  const revSec = getTotalRevenuePerSec(game, mods);
  const passiveSec = getPassiveIncomePerSec(game, mods);
  const marketShare = getTotalMarketShare(game);
  const hqCost = getHqUpgradeCost(game.corporate.hqLevel);

  const acquiredList = COMPETITORS.filter((c) => game.corporate.competitors[c.id]?.acquired);
  const totalRealEstate = Object.values(game.corporate.realEstate).reduce((s, n) => s + n, 0);

  let totalCorpAssets = cash;
  for (const c of acquiredList) {
    totalCorpAssets = totalCorpAssets.plus(D(game.corporate.competitors[c.id].currentValuation));
  }
  for (const re of COMMERCIAL_REAL_ESTATE) {
    const q = game.corporate.realEstate[re.id] || 0;
    if (q > 0) totalCorpAssets = totalCorpAssets.plus(D(re.valuationBoost).mul(q));
  }

  return (
    <div className="space-y-5">
      {/* Corporate Charter Banner */}
      <div className="panel-surface rounded-2xl p-5">
        {!game.corporate.formed ? (
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="max-w-xl">
              <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
                Corporate Incorporation
              </div>
              <h1 className="font-display text-2xl font-bold text-white mt-1">
                Establish Your Holding Corporation
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Incorporate to erect your 3D Corporate Headquarters (+15% revenue immediately), unlock industry divisions, execute strategic mergers, and dominate M&amp;A markets.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
              <input
                type="text"
                value={corpNameInput}
                onChange={(e) => setCorpNameInput(e.target.value)}
                placeholder="Holding Company Name"
                maxLength={40}
                className="w-full sm:w-auto bg-[#070b14] border border-slate-700 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-emerald-400 sm:min-w-[220px]"
              />
              <button
                type="button"
                id="btn-form-corp"
                disabled={cash.lt(D(CORP_FORMATION_COST))}
                onClick={() => formCorporation(corpNameInput)}
                className="btn-gold px-5 py-2.5 rounded-xl text-sm font-mono-num shrink-0 cursor-pointer"
              >
                Incorporate ({formatMoney(CORP_FORMATION_COST)})
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Incorporated Conglomerate · HQ Tier {game.corporate.hqLevel}</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="text"
                  value={corpNameInput}
                  onChange={(e) => setCorpNameInput(e.target.value)}
                  onBlur={() => renameCorporation(corpNameInput)}
                  className="font-display text-2xl font-bold bg-transparent text-white border-b border-transparent hover:border-slate-700 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Corporate Synergy Bonus: <span className="font-mono-num text-emerald-300 font-bold">+{mods.corporateSynergyPct.toFixed(0)}%</span> across every venture
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="btn-upgrade-hq"
                disabled={cash.lt(hqCost)}
                onClick={upgradeHq}
                className="btn-gold px-4 py-2.5 rounded-xl text-xs font-mono-num inline-flex items-center gap-2 cursor-pointer"
              >
                <Building2 className="w-4 h-4" />
                <span>Upgrade HQ to Lv.{game.corporate.hqLevel + 1} ({formatMoney(hqCost)})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('acquisitions')}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer"
              >
                M&amp;A Marketplace →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Corporate Overview Dashboard Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="panel-card rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 font-semibold">Total Valuation</div>
          <div className="font-mono-num text-lg font-bold text-amber-300 mt-1">{formatMoney(valuation)}</div>
        </div>
        <div className="panel-card rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 font-semibold">Revenue / Sec</div>
          <div className="font-mono-num text-lg font-bold text-emerald-400 mt-1">{formatRate(revSec)}</div>
        </div>
        <div className="panel-card rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 font-semibold">Total Hard Assets</div>
          <div className="font-mono-num text-lg font-bold text-white mt-1">{formatMoney(totalCorpAssets)}</div>
        </div>
        <div className="panel-card rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 font-semibold">Market Share</div>
          <div className="font-mono-num text-lg font-bold text-sky-300 mt-1">{formatPercent(marketShare)}</div>
        </div>
        <div className="panel-card rounded-xl p-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] text-slate-400 font-semibold">Subsidiaries &amp; RE</div>
          <div className="font-mono-num text-lg font-bold text-white mt-1">
            {game.corporate.subsidiaries.length} Sub · {totalRealEstate} RE
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Divisions & Mergers */}
        <div className="lg:col-span-7 space-y-5">
          <div className="panel-surface rounded-2xl p-4">
            <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-3">
              <Layers className="w-4 h-4 text-emerald-400" />
              <span>Corporate Divisions</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CORPORATE_DIVISIONS.map((div) => {
                const owned = game.corporate.divisions.includes(div.id);
                const cost = D(div.cost);
                const canBuy = game.corporate.formed && !owned && cash.gte(cost);
                return (
                  <div key={div.id} className="panel-card rounded-xl p-3 flex flex-col justify-between gap-2">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-white">{div.name}</span>
                        <span className="font-mono-num text-xs font-bold text-emerald-400">
                          ×{div.multiplier}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{div.description}</p>
                    </div>
                    {owned ? (
                      <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Operational
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!canBuy}
                        onClick={() => createDivision(div.id)}
                        className="btn-emerald w-full py-1.5 rounded-lg text-xs font-mono-num cursor-pointer"
                      >
                        {game.corporate.formed ? `Launch (${formatMoney(cost)})` : 'Incorporate First'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel-surface rounded-2xl p-4">
            <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-3">
              <GitMerge className="w-4 h-4 text-amber-400" />
              <span>Strategic Business Mergers</span>
            </h2>
            <div className="space-y-2.5">
              {BUSINESS_MERGERS.map((m) => {
                const done = game.corporate.mergers.includes(m.id);
                const bizA = BUSINESS_BY_ID[m.businessA];
                const bizB = BUSINESS_BY_ID[m.businessB];
                const ownA = game.businesses[m.businessA]?.owned ?? 0;
                const ownB = game.businesses[m.businessB]?.owned ?? 0;
                const reqMet = ownA >= m.minOwnedEach && ownB >= m.minOwnedEach;
                const cost = D(m.cost);
                const canMerge = game.corporate.formed && !done && reqMet && cash.gte(cost);
                return (
                  <div key={m.id} className="panel-card rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm text-amber-200">{m.name}</div>
                      <p className="text-xs text-slate-400 mt-0.5">{m.description}</p>
                      <div className="text-[11px] text-slate-300 font-mono-num mt-1">
                        {bizA?.name}: {ownA}/{m.minOwnedEach} · {bizB?.name}: {ownB}/{m.minOwnedEach}
                      </div>
                    </div>
                    {done ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" /> Merged (×{m.synergyMult})
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canMerge}
                        onClick={() => completeMerger(m.id)}
                        className="btn-gold px-3.5 py-2 rounded-lg text-xs font-mono-num shrink-0 cursor-pointer"
                      >
                        Merge {formatMoney(cost)}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Commercial Real Estate + Subsidiaries + Acquisition History */}
        <div className="lg:col-span-5 space-y-5">
          <div className="panel-surface rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-400" />
                <span>Commercial Real Estate</span>
              </h2>
              <span className="text-xs font-mono-num text-emerald-400">
                Passive {formatRate(passiveSec)}
              </span>
            </div>
            <div className="space-y-2.5">
              {COMMERCIAL_REAL_ESTATE.map((re) => {
                const owned = game.corporate.realEstate[re.id] || 0;
                const cost = getRealEstateCost(re.id, owned);
                return (
                  <div key={re.id} className="panel-card rounded-xl p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-white truncate">{re.name}</span>
                        <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          ×{owned}
                        </span>
                      </div>
                      <div className="text-[11px] text-emerald-300 font-mono-num mt-0.5">
                        +{formatRate(re.incomePerSec)} · +{Math.round(re.globalMult * 100)}% Global Rev
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={cash.lt(cost)}
                      onClick={() => buyRealEstate(re.id)}
                      className="btn-emerald px-3 py-1.5 rounded-lg text-xs font-mono-num shrink-0 cursor-pointer"
                    >
                      {formatMoney(cost)}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Subsidiaries */}
          <div className="panel-surface rounded-2xl p-4">
            <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-3">
              <Briefcase className="w-4 h-4 text-sky-400" />
              <span>Acquired Subsidiaries ({acquiredList.length})</span>
            </h2>
            {acquiredList.length === 0 ? (
              <p className="text-xs text-slate-400">
                Acquire competitors in the M&amp;A Marketplace to absorb their cashflow and spin them into high-yield operating subsidiaries.
              </p>
            ) : (
              <div className="space-y-2">
                {acquiredList.map((c) => {
                  const rt = game.corporate.competitors[c.id];
                  const isSub = game.corporate.subsidiaries.includes(c.id);
                  const subCost = D(rt.currentValuation).mul(0.25);
                  const net = Decimal.max(
                    new Decimal(0),
                    D(rt.currentRevenuePerSec).minus(D(rt.currentExpensesPerSec)),
                  );
                  return (
                    <div key={c.id} className="panel-card rounded-xl p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white">{c.name}</div>
                        <div className="text-[11px] font-mono-num text-emerald-400">
                          Net {formatRate(isSub ? net.mul(1.35) : net)} · +{c.synergyBonus}% Synergy
                        </div>
                      </div>
                      {isSub ? (
                        <span className="text-[11px] px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                          Subsidiary (+35%)
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={cash.lt(subCost)}
                          onClick={() => toggleSubsidiary(c.id)}
                          className="btn-gold px-2.5 py-1.5 rounded-lg text-[11px] font-mono-num cursor-pointer"
                        >
                          Charter ({formatMoney(subCost)})
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Acquisition History */}
          {game.corporate.acquisitionHistory.length > 0 && (
            <div className="panel-surface rounded-2xl p-4">
              <h2 className="font-display font-bold text-sm text-slate-200 flex items-center gap-2 mb-2">
                <History className="w-4 h-4 text-amber-400" />
                <span>Acquisition Ledger</span>
              </h2>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {game.corporate.acquisitionHistory.map((h) => (
                  <div key={h.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-800/60">
                    <span className="text-slate-200 font-medium">{h.competitorName}</span>
                    <span className="font-mono-num text-emerald-400 flex items-center gap-1">
                      <TrendingUp className="w-3 h-3" /> +{formatRate(h.revenueAdded)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
