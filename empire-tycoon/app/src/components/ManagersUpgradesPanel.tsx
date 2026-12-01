import React, { useState } from 'react';
import { Award, ArrowUpCircle, CheckCircle2, Sparkles, UserCheck, Users } from 'lucide-react';
import { ALL_BUSINESSES, BUSINESS_BY_ID } from '../data/businesses';
import { MANAGERS } from '../data/managers';
import { CASH_UPGRADES } from '../data/upgrades';
import { D, formatMoney } from '../engine/decimal';
import { getManagerUpgradeCost } from '../engine/economy';
import type { ManagerTier } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { emitFxFromElement } from './FxLayer';

const TIER_META: Record<ManagerTier, { label: string; badgeClass: string }> = {
  basic: { label: 'Basic', badgeClass: 'bg-slate-800 text-slate-300 border-slate-700' },
  regional: { label: 'Regional', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  executive: { label: 'Executive', badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  global: { label: 'Global Exec', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  legendary: { label: 'Legendary', badgeClass: 'bg-yellow-500/20 text-yellow-200 border-yellow-400/40' },
};

export const ManagersUpgradesPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<'managers' | 'upgrades'>('managers');
  const [tierFilter, setTierFilter] = useState<ManagerTier | 'all'>('all');

  const game = useGameStore((s) => s.game);
  const hireManager = useGameStore((s) => s.hireManager);
  const upgradeManager = useGameStore((s) => s.upgradeManager);
  const assignManager = useGameStore((s) => s.assignManager);
  const buyUpgrade = useGameStore((s) => s.buyUpgrade);

  const cash = D(game.cash);
  const ownedBusinesses = ALL_BUSINESSES.filter((b) => (game.businesses[b.id]?.owned ?? 0) > 0);

  const availableUpgrades = CASH_UPGRADES.filter((u) => !game.upgrades.includes(u.id));
  const affordableUpgrades = availableUpgrades.filter((u) => {
    const reqOk = !u.requiresBusiness || (game.businesses[u.requiresBusiness.id]?.owned ?? 0) >= u.requiresBusiness.count;
    return reqOk && cash.gte(D(u.cost));
  }).length;

  const affordableManagers = MANAGERS.filter((m) => {
    const rt = game.managers[m.id];
    return !rt?.hired && cash.gte(D(m.hireCost));
  }).length;

  const filteredManagers = MANAGERS.filter((m) => tierFilter === 'all' || m.tier === tierFilter);

  return (
    <div className="panel-surface rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
        <button
          type="button"
          id="subtab-managers"
          onClick={() => setSubTab('managers')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
            subTab === 'managers'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
              : 'bg-slate-900/70 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Managers</span>
          {affordableManagers > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-[#04130d] text-[10px]">
              {affordableManagers}
            </span>
          )}
        </button>

        <button
          type="button"
          id="subtab-upgrades"
          onClick={() => setSubTab('upgrades')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
            subTab === 'upgrades'
              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
              : 'bg-slate-900/70 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Upgrades</span>
          {affordableUpgrades > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#1a1002] text-[10px]">
              {affordableUpgrades}
            </span>
          )}
        </button>
      </div>

      {subTab === 'managers' ? (
        <>
          <div className="flex flex-wrap gap-1">
            {(['all', 'basic', 'regional', 'executive', 'global', 'legendary'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTierFilter(t)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold capitalize transition cursor-pointer ${
                  tierFilter === t
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-900/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
            {filteredManagers.map((m) => {
              const rt = game.managers[m.id];
              const hired = !!rt?.hired;
              const level = rt?.level ?? 1;
              const hireCost = D(m.hireCost);
              const upgCost = getManagerUpgradeCost(m.id, level);
              const canHire = !hired && cash.gte(hireCost);
              const canUpg = hired && cash.gte(upgCost);
              const tierInfo = TIER_META[m.tier];
              const primaryBiz = m.businessId ? BUSINESS_BY_ID[m.businessId] : null;

              return (
                <div key={m.id} className="panel-card rounded-xl p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-sm text-slate-100">{m.name}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${tierInfo.badgeClass}`}>
                          {tierInfo.label}
                        </span>
                        {hired && (
                          <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                            Lv.{level}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-amber-300/90 font-medium">{m.title}</div>
                    </div>

                    {!hired ? (
                      <button
                        type="button"
                        id={`hire-${m.id}`}
                        disabled={!canHire}
                        onClick={(e) => {
                          if (hireManager(m.id)) {
                            emitFxFromElement(e.currentTarget, {
                              label: 'HIRED!',
                              tone: 'emerald',
                              count: 12,
                            });
                          }
                        }}
                        className="btn-emerald px-3 py-1.5 rounded-lg text-xs font-mono-num shrink-0 cursor-pointer"
                      >
                        Hire {formatMoney(hireCost)}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canUpg}
                        onClick={(e) => {
                          if (upgradeManager(m.id)) {
                            emitFxFromElement(e.currentTarget, {
                              label: `Lv.${level + 1}!`,
                              tone: 'gold',
                              count: 10,
                            });
                          }
                        }}
                        className="btn-gold px-2.5 py-1.5 rounded-lg text-[11px] font-mono-num inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5" />
                        <span>{formatMoney(upgCost)}</span>
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-400 leading-snug">{m.bio}</p>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                    {primaryBiz && (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <UserCheck className="w-3 h-3" />
                        Auto: {primaryBiz.name}
                      </span>
                    )}
                    <span className="font-mono-num text-slate-400">
                      +{Math.round(m.revenueBonusPerLevel * level * 100)}% Rev · +{Math.round(m.speedBonusPerLevel * level * 100)}% Spd
                    </span>
                  </div>

                  {hired && m.assignable && (
                    <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">Assign Lead:</span>
                      <select
                        value={rt.assignedBusinessId || ''}
                        onChange={(e) => assignManager(m.id, e.target.value || null)}
                        className="bg-[#08101f] border border-slate-700 text-xs text-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:border-emerald-400 max-w-[175px]"
                      >
                        <option value="">Unassigned (Global Aura Only)</option>
                        {ownedBusinesses.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="space-y-2.5 max-h-[650px] overflow-y-auto pr-1">
          {availableUpgrades.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-sm">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
              All cash upgrades purchased!
            </div>
          ) : (
            availableUpgrades.map((u) => {
              const cost = D(u.cost);
              const reqBiz = u.requiresBusiness ? BUSINESS_BY_ID[u.requiresBusiness.id] : null;
              const reqMet =
                !u.requiresBusiness ||
                (game.businesses[u.requiresBusiness.id]?.owned ?? 0) >= u.requiresBusiness.count;
              const canBuy = reqMet && cash.gte(cost);

              return (
                <div key={u.id} className="panel-card rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="font-bold text-sm text-slate-100 truncate">{u.name}</span>
                    </div>
                    <p className="text-xs text-emerald-300/90 mt-0.5">{u.description}</p>
                    {!reqMet && reqBiz && (
                      <p className="text-[11px] text-amber-400 mt-0.5">
                        Requires {u.requiresBusiness!.count} {reqBiz.name}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    id={`upgrade-${u.id}`}
                    disabled={!canBuy}
                    onClick={(e) => {
                      if (buyUpgrade(u.id)) {
                        emitFxFromElement(e.currentTarget, {
                          label: 'UPGRADED!',
                          tone: 'gold',
                          count: 14,
                        });
                      }
                    }}
                    className="btn-gold px-3 py-1.5 rounded-lg text-xs font-mono-num shrink-0 cursor-pointer"
                  >
                    {formatMoney(cost)}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
