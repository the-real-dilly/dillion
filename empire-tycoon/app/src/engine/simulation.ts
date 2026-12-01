import { ACHIEVEMENTS, createDailyChallenges } from '../data/achievements';
import { ALL_BUSINESSES, CITY_BUSINESSES } from '../data/businesses';
import { COMPETITORS } from '../data/corporations';
import { MARKET_CONDITION_INFO, REGIONS } from '../data/regions';
import { RESEARCH_BY_ID } from '../data/research';
import { PLANETS, SUPPLY_ROUTES } from '../data/space';
import { D, Decimal, ZERO } from './decimal';
import {
  computeGlobalModifiers,
  getBusinessMetrics,
  getPassiveIncomePerSec,
  getTotalRevenuePerSec,
  todayDateKey,
} from './economy';
import type { MarketCondition, SaveFile } from './types';

export interface SimEvent {
  type: 'cycle' | 'research_done' | 'achievement' | 'market_shift' | 'shipment';
  label: string;
  detail?: string;
}

export interface SimulationTickResult {
  earned: Decimal;
  events: SimEvent[];
}

const CONDITIONS: MarketCondition[] = ['steady', 'rally', 'boom', 'volatile'];

/**
 * Pure elapsed-time simulation step (frame-rate independent).
 * Mutates a cloned/draft SaveFile in-place for zero-GC-pressure high-frequency stepping.
 */
export function simulateElapsed(
  state: SaveFile,
  dtSec: number,
  nowMs: number,
  options?: { isOffline?: boolean; efficiency?: number },
): SimulationTickResult {
  const clampedDt = Math.max(0, Math.min(dtSec, 365 * 86400));
  if (clampedDt <= 0) return { earned: ZERO, events: [] };

  const efficiency = options?.efficiency ?? 1;
  const events: SimEvent[] = [];
  const mods = computeGlobalModifiers(state);
  let totalEarned = ZERO;
  let completedCyclesDelta = 0;

  // 1. Business production cycles (exact O(1) math for arbitrary dtSec!)
  for (const def of ALL_BUSINESSES) {
    const rt = state.businesses[def.id];
    if (!rt || rt.owned <= 0) continue;
    const met = getBusinessMetrics(state, def.id, mods);
    if (!met.unlocked) continue;

    if (met.automated) {
      rt.running = true;
      const totalElapsed = rt.progress + clampedDt;
      if (totalElapsed >= met.cycleDuration) {
        const cycles = Math.floor(totalElapsed / met.cycleDuration);
        const remainder = totalElapsed - cycles * met.cycleDuration;
        const payout = met.revenuePerCycle.mul(cycles).mul(efficiency);
        totalEarned = totalEarned.plus(payout);
        rt.totalEarned = D(rt.totalEarned).plus(payout).toString();
        rt.cyclesCompleted += cycles;
        rt.progress = remainder;
        completedCyclesDelta += cycles;
      } else {
        rt.progress = totalElapsed;
      }
    } else if (rt.running) {
      const totalElapsed = rt.progress + clampedDt;
      if (totalElapsed >= met.cycleDuration) {
        const payout = met.revenuePerCycle.mul(efficiency).mul(mods.clickSurgeMult);
        totalEarned = totalEarned.plus(payout);
        rt.totalEarned = D(rt.totalEarned).plus(payout).toString();
        rt.cyclesCompleted += 1;
        rt.progress = 0;
        rt.running = false;
        completedCyclesDelta += 1;
        if (!options?.isOffline) {
          events.push({ type: 'cycle', label: def.name, detail: payout.toString() });
        }
      } else {
        rt.progress = totalElapsed;
      }
    }
  }

  // 2. Passive Corporate (acquired companies, partial shares) & Real Estate income
  const passivePerSec = getPassiveIncomePerSec(state, mods);
  if (passivePerSec.gt(0)) {
    totalEarned = totalEarned.plus(passivePerSec.mul(clampedDt).mul(efficiency));
  }

  // Apply cash & earnings
  if (totalEarned.gt(0)) {
    state.cash = D(state.cash).plus(totalEarned).toString();
    state.lifetimeEarnings = D(state.lifetimeEarnings).plus(totalEarned).toString();
    state.runEarnings = D(state.runEarnings).plus(totalEarned).toString();
  }
  state.totalCycles += completedCyclesDelta;

  // 2b. Decay Active Timed Surge / Syndicate Bull Boosts
  if (state.activeBoosts && state.activeBoosts.length > 0) {
    state.activeBoosts = state.activeBoosts
      .map((b) => ({ ...b, remainingSec: b.remainingSec - clampedDt }))
      .filter((b) => b.remainingSec > 0.05);
  }

  // 3. Active Technology Research timers (accelerated by EP Research Speed multipliers!)
  if (state.activeResearch.length > 0) {
    const remaining: typeof state.activeResearch = [];
    for (const active of state.activeResearch) {
      active.elapsed += clampedDt * mods.researchSpeedMult;
      if (active.elapsed >= active.duration) {
        if (!state.researchCompleted.includes(active.id)) {
          state.researchCompleted.push(active.id);
          const tech = RESEARCH_BY_ID[active.id];
          if (tech) {
            if (tech.effect.kind === 'unlock_space') {
              state.space.unlocked = true;
            }
            events.push({
              type: 'research_done',
              label: tech.name,
              detail: tech.description,
            });
          }
          incrementDailyChallenge(state, 'hire_manager', 1);
        }
      } else {
        remaining.push(active);
      }
    }
    state.activeResearch = remaining;
  }

  // 4. Competitor organic market growth (gentle bounded growth so valuations stay alive)
  const dtMinutes = Math.min(clampedDt, 600) / 60;
  if (dtMinutes > 0.001) {
    for (const c of COMPETITORS) {
      const rt = state.corporate.competitors[c.id];
      if (!rt) continue;
      // Cap organic growth at 4x base valuation so companies stay achievable
      const maxVal = D(c.baseValuation).mul(4);
      const curVal = D(rt.currentValuation);
      if (curVal.lt(maxVal)) {
        const factor = 1 + (c.growthRate / 100) * dtMinutes * 0.25;
        const nextVal = Decimal.min(maxVal, curVal.mul(factor));
        const ratio = nextVal.div(curVal);
        rt.currentValuation = nextVal.toString();
        rt.currentRevenuePerSec = D(rt.currentRevenuePerSec).mul(ratio).toString();
        rt.currentExpensesPerSec = D(rt.currentExpensesPerSec).mul(ratio).toString();
      }
    }
  }

  // 5. International Regional Market Condition rotations
  for (const r of REGIONS) {
    const rt = state.regions[r.id];
    if (!rt?.unlocked) continue;
    rt.conditionTimer -= clampedDt;
    if (rt.conditionTimer <= 0) {
      const nextIdx = (CONDITIONS.indexOf(rt.condition) + 1 + Math.floor((nowMs / 1000) % 3)) % CONDITIONS.length;
      rt.condition = CONDITIONS[nextIdx];
      rt.conditionTimer = 75 + ((nowMs % 45) | 0);
      if (!options?.isOffline) {
        events.push({
          type: 'market_shift',
          label: `${r.name}: ${MARKET_CONDITION_INFO[rt.condition].label}`,
          detail: MARKET_CONDITION_INFO[rt.condition].desc,
        });
      }
    }
  }

  // 6. Space Economy resource mining & Interplanetary Supply Chain shipments
  if (state.space.unlocked) {
    for (const p of PLANETS) {
      const pr = state.space.planets[p.id];
      if (!pr?.unlocked) continue;
      const rate = (pr.colonies * 1.2 + pr.orbitalFactories * 2.5) * p.baseResourceRate;
      if (rate > 0) {
        pr.storedResource = Math.min(999999, pr.storedResource + rate * clampedDt * 0.2);
      }
    }
    let activeShips = 0;
    for (const route of SUPPLY_ROUTES) {
      activeShips += state.space.routes[route.id] || 0;
    }
    if (activeShips > 0) {
      state.space.shipmentsDelivered += activeShips * clampedDt * 0.12;
    }
  }

  // 7. Refresh daily challenges if calendar day rolled over & update cycle progress
  const today = todayDateKey(nowMs);
  if (state.dailyDate !== today) {
    state.dailyDate = today;
    state.dailyChallenges = createDailyChallenges(today);
  }
  if (completedCyclesDelta > 0) {
    incrementDailyChallenge(state, 'collect_cycles', completedCyclesDelta);
  }

  // 8. Evaluate Achievements
  const unlockedNow = evaluateAchievements(state);
  for (const achName of unlockedNow) {
    events.push({ type: 'achievement', label: achName });
  }

  // 9. Update sparkline revenue history on live ticks
  if (!options?.isOffline && dtSec >= 0.05) {
    const revSec = getTotalRevenuePerSec(state, mods);
    const val = revSec.gt(0) ? revSec.toNumber() : 0;
    const safeVal = Number.isFinite(val) ? val : Number.MAX_VALUE / 1e10;
    if (Math.floor(nowMs / 2500) !== Math.floor((nowMs - dtSec * 1000) / 2500)) {
      state.revenueHistory.push(safeVal);
      if (state.revenueHistory.length > 36) state.revenueHistory.shift();
    }
  }

  state.savedAt = nowMs;
  return { earned: totalEarned, events };
}

export function incrementDailyChallenge(
  state: SaveFile,
  kind: 'buy_units' | 'collect_cycles' | 'earn_cash' | 'hire_manager' | 'complete_research',
  amount: number,
): void {
  for (const dc of state.dailyChallenges) {
    if (dc.kind === kind && !dc.claimed) {
      dc.progress = Math.min(dc.target, dc.progress + amount);
    }
  }
}

export function evaluateAchievements(state: SaveFile): string[] {
  const unlocked: string[] = [];
  const life = D(state.lifetimeEarnings);
  const ownedTotal = Object.values(state.businesses).reduce((s, b) => s + b.owned, 0);
  const hiredManagers = Object.values(state.managers).filter((m) => m.hired).length;
  const acquiredCount = Object.values(state.corporate.competitors).filter((c) => c.acquired).length;
  const unlockedRegions = Object.values(state.regions).filter((r) => r.unlocked).length;
  const totalShips = Object.values(state.space.routes).reduce((s, n) => s + n, 0);

  const checks: Record<string, boolean> = {
    ach_first_hundred: life.gte(1e3),
    ach_first_million: life.gte(1e6),
    ach_first_billion: life.gte(1e9),
    ach_first_trillion: life.gte(1e12),
    ach_quadrillion: life.gte(1e15),
    ach_first_manager: hiredManagers >= 1,
    ach_executive_suite: hiredManagers >= 5,
    ach_ten_industries: CITY_BUSINESSES.every((b) => (state.businesses[b.id]?.owned ?? 0) >= 1),
    ach_hundred_units: ownedTotal >= 100,
    ach_thousand_units: ownedTotal >= 1000,
    ach_city_builder: state.unlockedDistricts.length >= 4,
    ach_full_metropolis: state.unlockedDistricts.length >= 8,
    ach_first_corporation: state.corporate.formed,
    ach_first_acquisition: acquiredCount >= 1,
    ach_merger_mogul: state.corporate.mergers.length >= 1,
    ach_hostile_baron: acquiredCount >= 6,
    ach_first_region: unlockedRegions >= 1,
    ach_global_monopoly: unlockedRegions >= REGIONS.length,
    ach_tech_pioneer: state.researchCompleted.length >= 5,
    ach_quantum_age: state.researchCompleted.length >= 15,
    ach_space_pioneer:
      state.space.unlocked &&
      ALL_BUSINESSES.some((b) => b.scope === 'space' && (state.businesses[b.id]?.owned ?? 0) >= 1),
    ach_lunar_tycoon:
      state.space.planets.moon?.unlocked &&
      ((state.businesses.lunar_mining?.owned ?? 0) >= 1 ||
        (state.businesses.moon_colonies?.owned ?? 0) >= 1),
    ach_mars_baron:
      state.space.planets.mars?.unlocked &&
      state.space.planets.mars.colonies >= 1 &&
      totalShips >= 1,
    ach_galactic_billionaire:
      (state.businesses.galactic_markets?.owned ?? 0) >= 1 && life.gte(1e18),
    ach_first_prestige: state.prestigeCount >= 1,
    ach_eternal_dynasty: D(state.totalEmpirePointsEarned).gte(100),
  };

  for (const ach of ACHIEVEMENTS) {
    if (!state.achievements.includes(ach.id) && checks[ach.id]) {
      state.achievements.push(ach.id);
      unlocked.push(ach.name);
    }
  }
  return unlocked;
}
