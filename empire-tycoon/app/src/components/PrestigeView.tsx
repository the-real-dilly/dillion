import React, { useState } from 'react';
import {
  Crown,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Zap,
  Award,
  Layers,
  Clock,
} from 'lucide-react';
import { ALL_BUSINESSES } from '../data/businesses';
import {
  EP_INVESTMENTS,
  EP_POWERUPS,
  EXECUTIVE_SUITS,
  GILD_BUSINESS_EP_COST,
  GILD_REVENUE_MULT,
  PRESTIGE_UPGRADES,
  getEpInvestmentCost,
} from '../data/upgrades';
import { D, Decimal, formatMoney, formatNumber } from '../engine/decimal';
import {
  calculatePendingEmpirePoints,
  computeGlobalModifiers,
  getTotalRevenuePerSec,
} from '../engine/economy';
import { useGameStore } from '../store/useGameStore';
import { emitFxFromElement } from './FxLayer';

type EpShopTab = 'upgrades' | 'funds' | 'gild' | 'warps' | 'suits';

const TIER_META = [
  { id: 'foundation', label: 'Tier I · Foundation Dynasty', color: 'text-emerald-300 border-emerald-500/30' },
  { id: 'expansion', label: 'Tier II · Corporate Expansion', color: 'text-sky-300 border-sky-500/30' },
  { id: 'sovereign', label: 'Tier III · Sovereign Hegemony', color: 'text-amber-300 border-amber-500/30' },
  { id: 'intergalactic', label: 'Tier IV · Intergalactic Reserve', color: 'text-fuchsia-300 border-fuchsia-500/30' },
] as const;

export const PrestigeView: React.FC = () => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [shopTab, setShopTab] = useState<EpShopTab>('upgrades');
  const [gildScope, setGildScope] = useState<'all' | 'city' | 'regional' | 'space'>('all');

  const game = useGameStore((s) => s.game);
  const buyUpgrade = useGameStore((s) => s.buyUpgrade);
  const performEmpireReset = useGameStore((s) => s.performEmpireReset);
  const buyEpInvestment = useGameStore((s) => s.buyEpInvestment);
  const gildBusiness = useGameStore((s) => s.gildBusiness);
  const buyEpPowerup = useGameStore((s) => s.buyEpPowerup);
  const buyExecutiveSuit = useGameStore((s) => s.buyExecutiveSuit);
  const equipExecutiveSuit = useGameStore((s) => s.equipExecutiveSuit);

  const mods = computeGlobalModifiers(game);
  const pendingEP = calculatePendingEmpirePoints(game);
  const rps = getTotalRevenuePerSec(game, mods);
  const epBal = D(game.empirePoints);
  const totalEP = D(game.totalEmpirePointsEarned);
  const nextTotalEP = totalEP.plus(pendingEP);
  const nextInvestorPct = nextTotalEP.mul(mods.epPerUnitRatePct);

  const filteredGildBusinesses = ALL_BUSINESSES.filter(
    (b) => gildScope === 'all' || b.scope === gildScope,
  );

  return (
    <div className="space-y-5">
      {/* Empire Reset Hero */}
      <div className="panel-surface rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-amber-500/30">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-400">
            <Crown className="w-4 h-4" />
            <span>Empire Points Vault · Dynasty Prestige #{game.prestigeCount}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            Ascend &amp; Spend Empire Points
          </h1>
          <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
            Liquidating your holdings grants permanent <b>Empire Points (EP)</b>. Every earned EP boosts global revenue by{' '}
            <b className="text-amber-300">+{mods.epPerUnitRatePct}%</b> (EP Gain Rate:{' '}
            <b className="text-emerald-300">×{mods.epGainMult.toFixed(2)}</b>) AND unlocks{' '}
            <b>22 Dynasty Upgrades</b>, <b>6 Infinite EP Funds</b>, <b>×{GILD_REVENUE_MULT} Golden Franchises</b>,{' '}
            <b>Chrono Warps</b>, and <b>Executive Luxury Suits</b>!
          </p>
        </div>

        <div className="panel-card rounded-2xl p-4 min-w-[270px] space-y-2.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Available EP</span>
            <span id="ep-available" className="font-mono-num font-bold text-amber-300 text-sm">
              {formatNumber(epBal, 0)} EP
            </span>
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

      {/* Active Timed Boosts Banner (when any EP Surge or Syndicate Bull Boom is live!) */}
      {game.activeBoosts.length > 0 && (
        <div className="panel-surface rounded-2xl p-3.5 border border-amber-400/40 bg-amber-950/20 flex flex-wrap items-center gap-3">
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-amber-400" /> Active Overdrive Boosts:
          </div>
          {game.activeBoosts.map((b) => (
            <div
              key={b.id}
              className="px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-400/45 text-xs font-bold text-amber-200 flex items-center gap-2"
            >
              <span>{b.label}</span>
              <span className="font-mono-num text-emerald-300">×{b.mult}</span>
              <span className="font-mono-num text-slate-300 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {Math.ceil(b.remainingSec)}s
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="panel-surface rounded-2xl p-6 max-w-md w-full border border-amber-400/40 space-y-4">
            <div className="flex items-center gap-2 text-amber-300 font-display text-xl font-bold">
              <AlertTriangle className="w-5 h-5" />
              <span>Confirm Empire Reset</span>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Liquidate current cash, businesses, and regional holdings in exchange for{' '}
              <b className="text-emerald-400 font-mono-num">+{formatNumber(pendingEP, 0)} Empire Points</b>. You restart with{' '}
              <b className="text-amber-300 font-mono-num">{formatMoney(mods.startingCash)}</b> seed capital while keeping all{' '}
              <b>Dynasty Upgrades, Infinite EP Funds, ×7.77 Golden Franchises, Executive Suits, and Achievements</b>!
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

      {/* Sub-Navigation for All 5 Empire Points Categories */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['upgrades', `Dynasty Upgrades (${game.prestigeUpgrades.length}/${PRESTIGE_UPGRADES.length})`, Sparkles],
            ['funds', `Infinite EP Funds (${EP_INVESTMENTS.length})`, TrendingUp],
            ['gild', `Golden Franchises (${game.gildedBusinesses.length}/${ALL_BUSINESSES.length})`, Layers],
            ['warps', 'Time Warps & Boosts (4)', Zap],
            ['suits', `Luxury Suits & Relics (${game.ownedSuits.length}/${EXECUTIVE_SUITS.length})`, Award],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = shopTab === id;
          return (
            <button
              key={id}
              id={`ep-tab-${id}`}
              type="button"
              onClick={() => setShopTab(id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                active
                  ? 'bg-amber-400 text-slate-950 shadow-md'
                  : 'bg-slate-900/90 border border-slate-800 text-slate-300 hover:border-amber-500/40 hover:text-amber-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: 22 PERMANENT DYNASTY UPGRADES */}
      {shopTab === 'upgrades' && (
        <div className="space-y-4">
          {TIER_META.map((tier) => {
            const list = PRESTIGE_UPGRADES.filter((u) => (u.tier || 'foundation') === tier.id);
            return (
              <div key={tier.id} className="panel-surface rounded-2xl p-4">
                <h2 className={`font-display font-bold text-sm uppercase tracking-wider mb-3 pb-2 border-b ${tier.color}`}>
                  {tier.label}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {list.map((u) => {
                    const owned = game.prestigeUpgrades.includes(u.id);
                    const cost = D(u.cost);
                    const canBuy = !owned && epBal.gte(cost);
                    return (
                      <div
                        key={u.id}
                        className={`panel-card rounded-xl p-3.5 flex flex-col justify-between gap-2.5 ${
                          owned ? 'border-emerald-500/40 bg-emerald-950/10' : ''
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-amber-200">{u.name}</span>
                            <span className="font-mono-num text-xs font-bold text-amber-400 shrink-0">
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
                            onClick={(e) => {
                              if (buyUpgrade(u.id)) {
                                emitFxFromElement(e.currentTarget, { label: u.name, tone: 'gold', count: 14 });
                              }
                            }}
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
            );
          })}
        </div>
      )}

      {/* TAB 2: 6 REPEATABLE INFINITE EP FUNDS */}
      {shopTab === 'funds' && (
        <div className="panel-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-amber-400" />
              <span>Repeatable Infinite EP Investments</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Stack permanent sovereign funds as high as you want! Every level persists forever through all future Empire Resets.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {EP_INVESTMENTS.map((inv) => {
              const lvl = game.epInvestments[inv.id] || 0;
              const maxed = inv.maxLevel !== undefined && lvl >= inv.maxLevel;
              const cost = getEpInvestmentCost(inv.id, lvl);
              const canBuy = !maxed && epBal.gte(cost);
              const totalBonusText =
                inv.kind === 'global_rev'
                  ? `×${Decimal.pow(1.25, lvl).toFixed(2)}`
                  : inv.kind === 'global_speed'
                    ? `+${lvl * 15}%`
                    : inv.kind === 'cost_discount'
                      ? `-${Math.min(30, lvl * 3)}%`
                      : inv.kind === 'research_speed'
                        ? `+${lvl * 25}%`
                        : inv.kind === 'ep_gain'
                          ? `+${lvl * 10}%`
                          : `+${lvl * 40}%`;

              return (
                <div
                  key={inv.id}
                  className="panel-card rounded-xl p-4 flex flex-col justify-between gap-3 border border-amber-500/20"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-amber-200">{inv.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono-num text-[11px] font-bold">
                        Lv.{lvl}{inv.maxLevel ? `/${inv.maxLevel}` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1">{inv.tagline}</p>
                    <div className="mt-2.5 flex items-center justify-between text-xs bg-slate-950/60 rounded-lg px-2.5 py-1.5 border border-slate-800">
                      <span className="text-slate-400">Active Stacked Bonus</span>
                      <span className="font-mono-num font-bold text-emerald-300">{totalBonusText}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    id={`ep-inv-${inv.id}`}
                    disabled={!canBuy}
                    onClick={(e) => {
                      if (buyEpInvestment(inv.id)) {
                        emitFxFromElement(e.currentTarget, { label: `Lv.${lvl + 1}!`, tone: 'gold', count: 12 });
                      }
                    }}
                    className="btn-gold w-full py-2 rounded-lg text-xs font-mono-num cursor-pointer"
                  >
                    {maxed ? 'MAX LEVEL REACHED' : `Invest Level ${lvl + 1} (${formatNumber(cost, 0)} EP)`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: GOLDEN FRANCHISE TICKETS (PERMANENT x7.77 BUSINESS GILDING!) */}
      {shopTab === 'gild' && (
        <div className="panel-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-lg text-amber-200 flex items-center gap-2">
                <Layers className="w-5 h-5 text-amber-400" />
                <span>Golden Franchise Gilding (×{GILD_REVENUE_MULT} Permanent!)</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Coat any of your 27 ventures in 24K Gold for <b>{GILD_BUSINESS_EP_COST} EP</b>. Gilded franchises yield <b>×{GILD_REVENUE_MULT} permanent revenue</b> forever and survive every Empire Reset!
              </p>
            </div>
            <div className="flex gap-1.5">
              {(['all', 'city', 'regional', 'space'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setGildScope(sc)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                    gildScope === sc
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900 border border-slate-800 text-slate-300'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredGildBusinesses.map((b) => {
              const gilded = game.gildedBusinesses.includes(b.id);
              const canBuy = !gilded && epBal.gte(GILD_BUSINESS_EP_COST);
              return (
                <div
                  key={b.id}
                  className={`rounded-xl p-3.5 flex items-center justify-between gap-3 border transition ${
                    gilded
                      ? 'bg-gradient-to-br from-amber-500/20 via-yellow-500/10 to-slate-950 border-amber-400/65 shadow-[0_0_20px_rgba(250,204,21,0.18)]'
                      : 'panel-card border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm text-white truncate">{b.name}</span>
                      {gilded && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black">
                          ×{GILD_REVENUE_MULT}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 capitalize mt-0.5">
                      {b.scope} Venture · Owned: {game.businesses[b.id]?.owned ?? 0}
                    </div>
                  </div>
                  {gilded ? (
                    <span className="text-xs font-extrabold text-amber-300 shrink-0 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Gilded
                    </span>
                  ) : (
                    <button
                      type="button"
                      id={`gild-biz-${b.id}`}
                      disabled={!canBuy}
                      onClick={(e) => {
                        if (gildBusiness(b.id)) {
                          emitFxFromElement(e.currentTarget, { label: `×${GILD_REVENUE_MULT} GOLD!`, tone: 'gold', count: 16 });
                        }
                      }}
                      className="btn-gold px-3 py-1.5 rounded-lg text-xs font-mono-num shrink-0 cursor-pointer"
                    >
                      Gild ({GILD_BUSINESS_EP_COST} EP)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: INSTANT TIME WARPS & OVERDRIVE SURGES */}
      {shopTab === 'warps' && (
        <div className="panel-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-400" />
              <span>Instant Chrono Time Warps &amp; Market Surges</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Spend spare Empire Points anytime for instant cash bursts or stackable live revenue multipliers — deadly during Multiplayer Capitalist Sprints!
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {EP_POWERUPS.map((pw) => {
              const canBuy = epBal.gte(pw.costEp);
              const previewCash =
                pw.kind === 'time_warp'
                  ? Decimal.max(D(pw.minCash ?? '25000'), rps.mul((pw.hours ?? 1) * 3600))
                  : null;
              return (
                <div
                  key={pw.id}
                  className="panel-card rounded-2xl p-4 flex flex-col justify-between gap-3 border border-amber-500/25"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-2xl shrink-0">
                      {pw.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-base text-amber-200">{pw.name}</span>
                        <span className="font-mono-num text-xs font-extrabold text-amber-300">
                          {pw.costEp} EP
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1">{pw.description}</p>
                      {previewCash && (
                        <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-mono-num font-bold text-emerald-300">
                          Instant Payout Now: +{formatMoney(previewCash)}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    id={`ep-powerup-${pw.id}`}
                    disabled={!canBuy}
                    onClick={(e) => {
                      if (buyEpPowerup(pw.id)) {
                        emitFxFromElement(e.currentTarget, {
                          label: previewCash ? `+${formatMoney(previewCash)}` : `×${pw.mult} SURGE!`,
                          tone: 'gold',
                          count: 18,
                        });
                      }
                    }}
                    className="btn-gold w-full py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    Activate Now ({pw.costEp} EP)
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: EXECUTIVE LUXURY SUITS & PRESTIGE RELICS */}
      {shopTab === 'suits' && (
        <div className="panel-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-400" />
              <span>Executive Luxury Suits &amp; Prestige Relics</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Unlock iconic mogul attire &amp; flagships with Empire Points. Equip one at a time for powerful bonuses AND display its prestige badge on Multiplayer Leaderboards!
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {EXECUTIVE_SUITS.map((suit) => {
              const owned = game.ownedSuits.includes(suit.id);
              const equipped = game.equippedSuitId === suit.id;
              const canBuy = !owned && epBal.gte(suit.costEp);
              return (
                <div
                  key={suit.id}
                  className={`rounded-2xl p-4 flex flex-col justify-between gap-3 border transition ${
                    equipped
                      ? 'bg-gradient-to-b from-amber-500/20 to-slate-950 border-amber-400 shadow-[0_0_24px_rgba(250,204,21,0.22)]'
                      : owned
                        ? 'panel-card border-emerald-500/35'
                        : 'panel-card border-slate-800'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-2xl border"
                          style={{
                            borderColor: `${suit.accent}66`,
                            backgroundColor: `${suit.accent}1f`,
                          }}
                        >
                          {suit.badge}
                        </span>
                        <div>
                          <div className="font-display font-bold text-sm text-white">{suit.name}</div>
                          <div className="text-[10px] uppercase tracking-wider font-bold text-amber-300">
                            {suit.tier} Relic
                          </div>
                        </div>
                      </div>
                      {!owned && (
                        <span className="font-mono-num text-xs font-extrabold text-amber-300">
                          {suit.costEp} EP
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{suit.description}</p>
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-mono-num font-bold">
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                        ×{suit.revMult} Rev
                      </span>
                      {suit.speedMult > 1 && (
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">
                          ×{suit.speedMult} Speed
                        </span>
                      )}
                      {suit.epGainPct > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                          +{suit.epGainPct}% EP Gain
                        </span>
                      )}
                      {suit.regionalMult > 1 && (
                        <span className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-300">
                          ×{suit.regionalMult} Global
                        </span>
                      )}
                      {suit.spaceMult > 1 && (
                        <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                          ×{suit.spaceMult} Space
                        </span>
                      )}
                      {suit.offlineHours > 0 && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                          +{suit.offlineHours}h Offline
                        </span>
                      )}
                    </div>
                  </div>

                  {equipped ? (
                    <div className="py-2 rounded-xl bg-amber-400/20 border border-amber-400/50 text-center text-xs font-extrabold text-amber-200">
                      ✓ Currently Equipped
                    </div>
                  ) : owned ? (
                    <button
                      type="button"
                      id={`equip-suit-${suit.id}`}
                      onClick={() => equipExecutiveSuit(suit.id)}
                      className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs cursor-pointer"
                    >
                      Equip Suit
                    </button>
                  ) : (
                    <button
                      type="button"
                      id={`buy-suit-${suit.id}`}
                      disabled={!canBuy}
                      onClick={(e) => {
                        if (buyExecutiveSuit(suit.id)) {
                          emitFxFromElement(e.currentTarget, { label: `${suit.badge} EQUIPPED!`, tone: 'gold', count: 16 });
                        }
                      }}
                      className="btn-gold w-full py-2 rounded-xl text-xs font-mono-num cursor-pointer"
                    >
                      Unlock &amp; Equip ({suit.costEp} EP)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
