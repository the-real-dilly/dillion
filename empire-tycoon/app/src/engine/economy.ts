import { ACHIEVEMENT_BY_ID } from '../data/achievements';
import { createDailyChallenges } from '../data/achievements';
import { ALL_BUSINESSES, BUSINESS_BY_ID, DISTRICTS, LANDMARKS } from '../data/businesses';
import {
  BUSINESS_MERGERS,
  COMMERCIAL_REAL_ESTATE,
  COMPETITORS,
  COMPETITOR_BY_ID,
  CORPORATE_DIVISIONS,
} from '../data/corporations';
import { MANAGER_BY_ID, MANAGERS } from '../data/managers';
import { MARKET_CONDITION_INFO, REGION_BY_ID, REGIONS } from '../data/regions';
import { RESEARCH_BY_ID } from '../data/research';
import { PLANET_BY_ID, PLANETS, SUPPLY_ROUTES } from '../data/space';
import {
  EP_INVESTMENTS,
  EXECUTIVE_SUIT_BY_ID,
  GILD_REVENUE_MULT,
  UPGRADE_BY_ID,
} from '../data/upgrades';
import {
  D,
  Decimal,
  geometricSeriesCost,
  maxAffordableCount,
  ONE,
  ZERO,
} from './decimal';
import type {
  BusinessMilestone,
  BusinessRuntime,
  CompetitorRuntime,
  DistrictId,
  ManagerRuntime,
  PlanetId,
  PlanetRuntime,
  RegionId,
  RegionRuntime,
  SaveFile,
} from './types';

export const SAVE_VERSION = 3;

let liveSyndicateSynergyPct = 0;

export function setLiveSyndicateSynergyPct(pct: number): void {
  liveSyndicateSynergyPct = Math.max(0, Math.min(200, Math.round(pct)));
}

export function getLiveSyndicateSynergyPct(): number {
  return liveSyndicateSynergyPct;
}

export function todayDateKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function createInitialState(now = Date.now()): SaveFile {
  const businesses: Record<string, BusinessRuntime> = {};
  for (const b of ALL_BUSINESSES) {
    businesses[b.id] = {
      id: b.id,
      owned: b.id === 'lemonade' ? 1 : 0,
      progress: 0,
      running: false,
      totalEarned: '0',
      cyclesCompleted: 0,
      lastBuiltAt: b.id === 'lemonade' ? now : 0,
    };
  }

  const managers: Record<string, ManagerRuntime> = {};
  for (const m of MANAGERS) {
    managers[m.id] = {
      id: m.id,
      hired: false,
      level: 1,
      assignedBusinessId: m.businessId ?? null,
    };
  }

  const competitors: Record<string, CompetitorRuntime> = {};
  for (const c of COMPETITORS) {
    competitors[c.id] = {
      id: c.id,
      currentValuation: c.baseValuation,
      currentRevenuePerSec: c.baseRevenuePerSec,
      currentExpensesPerSec: c.baseExpensesPerSec,
      sharesOwnedPct: 0,
      acquired: false,
      acquiredAt: null,
      negotiatedDiscount: 0,
      lastNegotiatedAt: 0,
    };
  }

  const regions = {} as Record<RegionId, RegionRuntime>;
  for (const r of REGIONS) {
    regions[r.id] = {
      id: r.id,
      unlocked: false,
      hqBuilt: false,
      condition: 'steady',
      conditionTimer: 90,
    };
  }

  const planets = {} as Record<PlanetId, PlanetRuntime>;
  for (const p of PLANETS) {
    planets[p.id] = {
      id: p.id,
      unlocked: p.id === 'earth_orbit',
      colonies: 0,
      orbitalFactories: 0,
      storedResource: 0,
    };
  }

  const routes: Record<string, number> = {};
  for (const r of SUPPLY_ROUTES) {
    routes[r.id] = 0;
  }

  const dateStr = todayDateKey(now);

  return {
    version: SAVE_VERSION,
    savedAt: now,
    createdAt: now,
    cash: '10',
    lifetimeEarnings: '10',
    runEarnings: '10',
    empirePoints: '0',
    totalEmpirePointsEarned: '0',
    prestigeCount: 0,
    buyAmount: 1,
    businesses,
    managers,
    upgrades: [],
    prestigeUpgrades: [],
    epInvestments: {},
    gildedBusinesses: [],
    ownedSuits: [],
    equippedSuitId: null,
    activeBoosts: [],
    stockPortfolio: {},
    multiplayerName: 'Apex Mogul',
    multiplayerServerUrl:
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'ws://127.0.0.1:8086'
        : 'wss://apibuild.dillonmay.com/tycoon',
    unlockedDistricts: ['main_street'],
    landmarks: [],
    corporate: {
      formed: false,
      companyName: 'Apex Venture Holdings',
      hqLevel: 0,
      divisions: [],
      mergers: [],
      realEstate: {},
      subsidiaries: [],
      competitors,
      acquisitionHistory: [],
    },
    regions,
    researchCompleted: [],
    activeResearch: [],
    space: {
      unlocked: false,
      planets,
      routes,
      shipmentsDelivered: 0,
    },
    achievements: [],
    dailyDate: dateStr,
    dailyChallenges: createDailyChallenges(dateStr),
    revenueHistory: [0, 0, 0, 0, 0, 0, 0, 0],
    totalUnitsBought: 0,
    totalClicks: 0,
    totalCycles: 0,
    settings: {
      masterVolume: 0.65,
      sfxVolume: 0.75,
      musicVolume: 0.35,
      muted: false,
      musicEnabled: false,
      cityDayNightMode: 'auto',
      graphicsQuality: 'high',
      scientificNotation: false,
    },
  };
}

export interface GlobalModifiers {
  globalRevenueMult: Decimal;
  globalSpeedMult: number;
  costDiscount: number; // 0..0.72
  managerPowerMult: number;
  investorBonusPct: Decimal;
  epPerUnitRatePct: number;
  epGainMult: number;
  researchSpeedMult: number;
  cityRevMult: number;
  regionalSuitMult: number;
  spaceRevMult: number;
  passiveIncomeMult: number;
  clickSurgeMult: number;
  activeBoostRevMult: number;
  syndicateSynergyPct: number;
  autoStarterBoard: boolean;
  keepCorpFormed: boolean;
  unlockRegionsStarter: boolean;
  achievementBonusPct: number;
  districtBonusPct: number;
  landmarkBonusPct: number;
  corporateSynergyPct: number;
  spaceLogisticsMult: number;
  offlineMaxHours: number;
  offlineEfficiency: number;
  maxResearchSlots: number;
  startingCash: Decimal;
  spacePermanentlyUnlocked: boolean;
}

export function computeGlobalModifiers(state: SaveFile): GlobalModifiers {
  let revMult = ONE;
  let speedMult = 1;
  let costDiscount = 0;
  let managerPowerMult = 1;
  let offlineMaxHours = 8;
  let offlineEfficiency = 0.65;
  let maxResearchSlots = 1;
  let startingCash = new Decimal(10);
  let spacePermanentlyUnlocked = false;
  let extraEpRate = 0;
  let epGainMult = 1;
  let researchSpeedMult = 1;
  let cityRevMult = 1;
  let regionalSuitMult = 1;
  let spaceRevMult = 1;
  let passiveIncomeMult = 1;
  let clickSurgeMult = 1;
  let autoStarterBoard = false;
  let keepCorpFormed = false;
  let unlockRegionsStarter = false;

  const applyEffect = (effect: import('./types').UpgradeEffect) => {
    switch (effect.kind) {
      case 'global_rev':
        revMult = revMult.mul(effect.mult);
        break;
      case 'global_speed':
        speedMult *= effect.mult;
        break;
      case 'cost_discount':
        costDiscount += effect.pct;
        break;
      case 'manager_boost':
        managerPowerMult *= effect.mult;
        break;
      case 'offline_cap':
        offlineMaxHours += effect.extraHours;
        offlineEfficiency = Math.min(1, offlineEfficiency + 0.15);
        break;
      case 'offline_eff':
        offlineEfficiency = Math.min(1, offlineEfficiency + effect.pct);
        break;
      case 'starting_cash':
        startingCash = Decimal.max(startingCash, D(effect.amount));
        break;
      case 'research_slots':
        maxResearchSlots += effect.extra;
        break;
      case 'unlock_space':
        spacePermanentlyUnlocked = true;
        revMult = revMult.mul(1.5);
        break;
      case 'ep_rate_bonus':
        extraEpRate += effect.extraPerEp;
        break;
      case 'ep_gain_mult':
        epGainMult *= effect.mult;
        break;
      case 'research_speed':
        researchSpeedMult *= effect.mult;
        break;
      case 'city_rev':
        cityRevMult *= effect.mult;
        break;
      case 'space_rev':
        spaceRevMult *= effect.mult;
        break;
      case 'auto_starter_board':
        autoStarterBoard = true;
        break;
      case 'keep_corp_formed':
        keepCorpFormed = true;
        break;
      case 'unlock_regions_starter':
        unlockRegionsStarter = true;
        break;
      case 'click_surge':
        clickSurgeMult *= effect.mult;
        speedMult *= 1.25;
        break;
      default:
        break;
    }
  };

  for (const id of state.upgrades) {
    const u = UPGRADE_BY_ID[id];
    if (u) applyEffect(u.effect);
  }
  for (const id of state.prestigeUpgrades) {
    const u = UPGRADE_BY_ID[id];
    if (u) applyEffect(u.effect);
  }
  for (const id of state.researchCompleted) {
    const r = RESEARCH_BY_ID[id];
    if (r) applyEffect(r.effect);
  }

  // Repeatable Infinite EP Investments
  for (const inv of EP_INVESTMENTS) {
    const lvl = state.epInvestments?.[inv.id] || 0;
    if (lvl <= 0) continue;
    switch (inv.kind) {
      case 'global_rev':
        revMult = revMult.mul(Decimal.pow(1.25, lvl));
        break;
      case 'global_speed':
        speedMult *= 1 + lvl * 0.15;
        break;
      case 'cost_discount':
        costDiscount += Math.min(0.3, lvl * 0.03);
        break;
      case 'research_speed':
        researchSpeedMult *= 1 + lvl * 0.25;
        break;
      case 'ep_gain':
        epGainMult *= 1 + lvl * 0.1;
        break;
      case 'passive_income':
        passiveIncomeMult *= 1 + lvl * 0.4;
        break;
    }
  }

  // Equipped Executive Suit / Prestige Relic
  const suit = state.equippedSuitId ? EXECUTIVE_SUIT_BY_ID[state.equippedSuitId] : null;
  if (suit) {
    revMult = revMult.mul(suit.revMult);
    speedMult *= suit.speedMult;
    epGainMult *= 1 + suit.epGainPct / 100;
    regionalSuitMult *= suit.regionalMult;
    spaceRevMult *= suit.spaceMult;
    passiveIncomeMult *= suit.passiveMult;
    offlineMaxHours += suit.offlineHours;
  }

  // Live Active Boosts (5x/10x EP Surges + Multiplayer Room-Wide Bull Booms)
  let activeBoostRevMult = 1;
  for (const boost of state.activeBoosts || []) {
    if (boost.remainingSec > 0) {
      activeBoostRevMult *= boost.mult;
      speedMult *= Math.max(1, boost.speedMult);
    }
  }
  if (activeBoostRevMult > 1) {
    revMult = revMult.mul(activeBoostRevMult);
  }

  // Live Multiplayer Syndicate Synergy (+15% per online Syndicate partner)
  const syndicateSynergyPct = liveSyndicateSynergyPct;
  if (syndicateSynergyPct > 0) {
    revMult = revMult.mul(1 + syndicateSynergyPct / 100);
  }

  // Investor / Empire Points bonus: +(12% + bonus) permanent revenue per total EP earned (doubled by Luxury District)
  const hasLuxury = state.unlockedDistricts.includes('luxury');
  const baseEpRate = 0.12 + extraEpRate;
  const epRate = hasLuxury ? baseEpRate * 2 : baseEpRate;
  const epPerUnitRatePct = Math.round(epRate * 100);
  const epTotal = D(state.totalEmpirePointsEarned);
  const investorBonusPct = epTotal.mul(epRate * 100);
  if (epTotal.gt(0)) {
    revMult = revMult.mul(ONE.plus(epTotal.mul(epRate)));
  }

  // Achievements additive permanent bonus
  let achievementBonusPct = 0;
  for (const id of state.achievements) {
    const a = ACHIEVEMENT_BY_ID[id];
    if (a) achievementBonusPct += a.rewardBonusPct;
  }
  if (achievementBonusPct > 0) {
    revMult = revMult.mul(1 + achievementBonusPct / 100);
  }

  // Districts & Landmarks bonuses
  let districtBonusPct = 0;
  for (const dId of state.unlockedDistricts) {
    const d = DISTRICTS.find((x) => x.id === dId);
    if (d) districtBonusPct += d.globalBonusPct;
  }
  if (districtBonusPct > 0) {
    revMult = revMult.mul(1 + districtBonusPct / 100);
  }

  let landmarkBonusPct = 0;
  for (const lId of state.landmarks) {
    const l = LANDMARKS.find((x) => x.id === lId);
    if (l) landmarkBonusPct += l.globalBonusPct;
  }
  if (landmarkBonusPct > 0) {
    revMult = revMult.mul(1 + landmarkBonusPct / 100);
  }

  // Managers global aura + cost discount
  let managerGlobalAura = 0;
  for (const m of MANAGERS) {
    const rt = state.managers[m.id];
    if (!rt?.hired) continue;
    costDiscount += m.costDiscount * 0.35;
    if (m.globalBonus) {
      managerGlobalAura += m.globalBonus * (1 + (rt.level - 1) * 0.25) * managerPowerMult;
    }
  }
  if (managerGlobalAura > 0) {
    revMult = revMult.mul(1 + managerGlobalAura);
  }

  // Corporate HQ, acquired competitor synergies, and real estate multipliers
  let corporateSynergyPct = 0;
  if (state.corporate.formed) {
    corporateSynergyPct += 15 + state.corporate.hqLevel * 12;
  }
  for (const c of COMPETITORS) {
    const rt = state.corporate.competitors[c.id];
    if (rt?.acquired) {
      corporateSynergyPct += c.synergyBonus;
    }
  }
  for (const re of COMMERCIAL_REAL_ESTATE) {
    const qty = state.corporate.realEstate[re.id] || 0;
    if (qty > 0) corporateSynergyPct += qty * re.globalMult * 100;
  }
  if (corporateSynergyPct > 0) {
    revMult = revMult.mul(1 + corporateSynergyPct / 100);
  }

  // International Regions unlocked & Regional HQ bonuses
  let regionGlobalBoost = 1;
  for (const r of REGIONS) {
    const rt = state.regions[r.id];
    if (!rt?.unlocked) continue;
    const cond = MARKET_CONDITION_INFO[rt.condition];
    const hqMult = rt.hqBuilt ? 1.25 : 1.0;
    regionGlobalBoost *= 1 + (r.revenueMult - 1) * 0.45 * cond.mult * hqMult;
    speedMult *= 1 + (r.speedMult - 1) * 0.35;
  }
  revMult = revMult.mul(regionGlobalBoost);

  // Space colonies, orbital factories & interplanetary supply chains
  let spaceLogisticsMult = 1;
  if (state.space.unlocked) {
    let colonies = 0;
    let factories = 0;
    for (const p of PLANETS) {
      const pr = state.space.planets[p.id];
      if (!pr?.unlocked) continue;
      colonies += pr.colonies;
      factories += pr.orbitalFactories;
    }
    let routeBoost = 0;
    for (const route of SUPPLY_ROUTES) {
      const ships = state.space.routes[route.id] || 0;
      if (ships > 0) routeBoost += ships * route.revenueMultiplier;
    }
    spaceLogisticsMult = 1 + colonies * 0.12 + factories * 0.25 + routeBoost;
    revMult = revMult.mul(1 + (spaceLogisticsMult - 1) * 0.5);
  }

  return {
    globalRevenueMult: revMult,
    globalSpeedMult: speedMult,
    costDiscount: Math.min(0.72, costDiscount),
    managerPowerMult,
    investorBonusPct,
    epPerUnitRatePct,
    epGainMult,
    researchSpeedMult,
    cityRevMult,
    regionalSuitMult,
    spaceRevMult,
    passiveIncomeMult,
    clickSurgeMult,
    activeBoostRevMult,
    syndicateSynergyPct,
    autoStarterBoard,
    keepCorpFormed,
    unlockRegionsStarter,
    achievementBonusPct,
    districtBonusPct,
    landmarkBonusPct,
    corporateSynergyPct,
    spaceLogisticsMult,
    offlineMaxHours,
    offlineEfficiency,
    maxResearchSlots,
    startingCash,
    spacePermanentlyUnlocked,
  };
}

export function isBusinessAutomated(state: SaveFile, businessId: string): boolean {
  const def = BUSINESS_BY_ID[businessId];
  if (!def) return false;
  for (const m of MANAGERS) {
    const rt = state.managers[m.id];
    if (!rt?.hired) continue;
    if (m.businessId === businessId) return true;
    if (rt.assignedBusinessId === businessId) return true;
    if (def.scope === 'regional' && (m.tier === 'global' || m.tier === 'legendary')) return true;
    if (def.scope === 'space' && m.tier === 'legendary') return true;
  }
  return false;
}

export function isBusinessUnlocked(state: SaveFile, businessId: string): boolean {
  const def = BUSINESS_BY_ID[businessId];
  if (!def) return false;
  if (def.scope === 'city') return true;
  if (def.scope === 'regional' && def.regionId) {
    return !!state.regions[def.regionId]?.unlocked;
  }
  if (def.scope === 'space' && def.planetId) {
    return state.space.unlocked && !!state.space.planets[def.planetId]?.unlocked;
  }
  return false;
}

export interface BusinessMetrics {
  owned: number;
  automated: boolean;
  unlocked: boolean;
  revenuePerCycle: Decimal;
  cycleDuration: number;
  revenuePerSec: Decimal;
  singleUnitCost: Decimal;
  buyCount: number;
  buyCost: Decimal;
  canAfford: boolean;
  nextMilestone: BusinessMilestone | null;
  prevMilestoneCount: number;
  milestoneRevMult: number;
  milestoneSpeedMult: number;
  assignedManagers: string[];
}

export function getBusinessMetrics(
  state: SaveFile,
  businessId: string,
  mods?: GlobalModifiers,
): BusinessMetrics {
  const def = BUSINESS_BY_ID[businessId];
  const rt = state.businesses[businessId];
  const m = mods ?? computeGlobalModifiers(state);
  const owned = rt?.owned ?? 0;
  const automated = isBusinessAutomated(state, businessId);
  const unlocked = isBusinessUnlocked(state, businessId);

  // Milestones
  let milestoneRevMult = 1;
  let milestoneSpeedMult = 1;
  let prevMilestoneCount = 0;
  let nextMilestone: BusinessMilestone | null = null;
  for (const ms of def.milestones) {
    if (owned >= ms.count) {
      if (ms.revenueMult) milestoneRevMult *= ms.revenueMult;
      if (ms.speedMult) milestoneSpeedMult *= ms.speedMult;
      prevMilestoneCount = ms.count;
    } else if (!nextMilestone) {
      nextMilestone = ms;
    }
  }

  // Business-specific upgrades
  let bizRevMult = new Decimal(milestoneRevMult);
  let bizSpeedMult = milestoneSpeedMult * m.globalSpeedMult;

  for (const id of state.upgrades) {
    const u = UPGRADE_BY_ID[id];
    if (!u) continue;
    if (u.effect.kind === 'business_rev' && u.effect.businessId === businessId) {
      bizRevMult = bizRevMult.mul(u.effect.mult);
    } else if (u.effect.kind === 'business_speed' && u.effect.businessId === businessId) {
      bizSpeedMult *= u.effect.mult;
    }
  }

  // Managers assigned or tied to this business
  const assignedManagers: string[] = [];
  let localCostDiscount = m.costDiscount;
  for (const mgr of MANAGERS) {
    const mrt = state.managers[mgr.id];
    if (!mrt?.hired) continue;
    const affectsThis = mgr.businessId === businessId || mrt.assignedBusinessId === businessId;
    if (affectsThis) {
      assignedManagers.push(mgr.name);
      const revBoost = 1 + mgr.revenueBonusPerLevel * mrt.level * m.managerPowerMult;
      const spdBoost = 1 + mgr.speedBonusPerLevel * mrt.level;
      bizRevMult = bizRevMult.mul(revBoost);
      bizSpeedMult *= spdBoost;
      localCostDiscount += mgr.costDiscount;
    }
  }

  // Corporate Divisions industry boost
  for (const divId of state.corporate.divisions) {
    const div = CORPORATE_DIVISIONS.find((d) => d.id === divId);
    if (!div) continue;
    const match =
      div.industry === def.industry ||
      (div.id === 'div_consumer' && (def.industry === 'food' || def.industry === 'retail')) ||
      (div.id === 'div_logistics' &&
        (def.industry === 'logistics' || def.industry === 'services' || def.industry === 'energy')) ||
      (div.id === 'div_capital' &&
        (def.industry === 'finance' || def.industry === 'entertainment')) ||
      (div.id === 'div_tech' &&
        (def.industry === 'technology' || def.industry === 'manufacturing')) ||
      (div.id === 'div_aerospace' &&
        (def.industry === 'aerospace' || def.industry === 'mining' || def.industry === 'galactic'));
    if (match) bizRevMult = bizRevMult.mul(div.multiplier);
  }

  // Strategic Business Mergers
  for (const mrgId of state.corporate.mergers) {
    const mrg = BUSINESS_MERGERS.find((x) => x.id === mrgId);
    if (mrg && (mrg.businessA === businessId || mrg.businessB === businessId)) {
      bizRevMult = bizRevMult.mul(mrg.synergyMult);
    }
  }

  // Golden Franchise Ticket (Permanent x7.77 Gilding!)
  if (state.gildedBusinesses?.includes(businessId)) {
    bizRevMult = bizRevMult.mul(GILD_REVENUE_MULT);
  }

  // City Businesses EP multiplier
  if (def.scope === 'city' && m.cityRevMult > 1) {
    bizRevMult = bizRevMult.mul(m.cityRevMult);
  }

  // Regional market condition multiplier for regional businesses
  if (def.scope === 'regional' && def.regionId) {
    const regRt = state.regions[def.regionId];
    const regDef = REGION_BY_ID[def.regionId];
    if (regRt?.unlocked && regDef) {
      const cond = MARKET_CONDITION_INFO[regRt.condition];
      bizRevMult = bizRevMult.mul(
        regDef.revenueMult * cond.mult * (regRt.hqBuilt ? 1.5 : 1) * m.regionalSuitMult,
      );
      bizSpeedMult *= regDef.speedMult;
    }
  }

  // Space planet colony & orbital logistics multiplier for space industries
  if (def.scope === 'space' && def.planetId) {
    const pr = state.space.planets[def.planetId];
    const pMult = pr ? 1 + pr.colonies * 0.35 + pr.orbitalFactories * 0.6 : 1;
    bizRevMult = bizRevMult.mul(pMult * m.spaceLogisticsMult * m.spaceRevMult);
  }

  const effectiveOwned = Math.max(1, owned);
  const revenuePerCycle = D(def.baseRevenue)
    .mul(effectiveOwned)
    .mul(bizRevMult)
    .mul(m.globalRevenueMult);

  const cycleDuration = Math.max(0.05, def.baseDuration / Math.max(0.1, bizSpeedMult));
  const revenuePerSec = owned > 0 ? revenuePerCycle.div(cycleDuration) : ZERO;

  const discMult = Math.max(0.25, 1 - Math.min(0.75, localCostDiscount));
  const baseCost = D(def.baseCost);
  const cash = D(state.cash);
  const singleUnitCost = geometricSeriesCost(baseCost, def.costGrowth, owned, 1, discMult);

  let buyCount: number;
  if (state.buyAmount === 'MAX') {
    buyCount = Math.max(1, maxAffordableCount(baseCost, def.costGrowth, owned, cash, discMult));
  } else {
    buyCount = state.buyAmount;
  }
  const buyCost = geometricSeriesCost(baseCost, def.costGrowth, owned, buyCount, discMult);
  const canAfford = unlocked && cash.gte(buyCost);

  return {
    owned,
    automated,
    unlocked,
    revenuePerCycle,
    cycleDuration,
    revenuePerSec,
    singleUnitCost,
    buyCount,
    buyCost,
    canAfford,
    nextMilestone,
    prevMilestoneCount,
    milestoneRevMult,
    milestoneSpeedMult,
    assignedManagers,
  };
}

export function getPassiveIncomePerSec(state: SaveFile, mods?: GlobalModifiers): Decimal {
  const m = mods ?? computeGlobalModifiers(state);
  let passive = ZERO;

  // Competitors: acquired full net revenue (+25% if operating subsidiary) OR partial share dividends
  for (const c of COMPETITORS) {
    const rt = state.corporate.competitors[c.id];
    if (!rt) continue;
    const net = Decimal.max(ZERO, D(rt.currentRevenuePerSec).minus(D(rt.currentExpensesPerSec)));
    if (rt.acquired) {
      const subMult = state.corporate.subsidiaries.includes(c.id) ? 1.35 : 1.0;
      passive = passive.plus(net.mul(subMult));
    } else if (rt.sharesOwnedPct > 0) {
      passive = passive.plus(net.mul(rt.sharesOwnedPct / 100));
    }
  }

  // Commercial Real Estate passive income
  for (const re of COMMERCIAL_REAL_ESTATE) {
    const qty = state.corporate.realEstate[re.id] || 0;
    if (qty > 0) {
      passive = passive.plus(D(re.incomePerSec).mul(qty));
    }
  }

  return passive
    .mul(ONE.plus(m.investorBonusPct.div(100)))
    .mul(m.passiveIncomeMult)
    .mul(m.activeBoostRevMult)
    .mul(1 + m.syndicateSynergyPct / 100);
}

export function getTotalRevenuePerSec(state: SaveFile, mods?: GlobalModifiers): Decimal {
  const m = mods ?? computeGlobalModifiers(state);
  let total = getPassiveIncomePerSec(state, m);
  for (const b of ALL_BUSINESSES) {
    const rt = state.businesses[b.id];
    if (!rt || rt.owned <= 0) continue;
    const met = getBusinessMetrics(state, b.id, m);
    if (met.automated || rt.running) {
      total = total.plus(met.revenuePerSec);
    }
  }
  return total;
}

export function getEmpireValuation(state: SaveFile, mods?: GlobalModifiers): Decimal {
  const m = mods ?? computeGlobalModifiers(state);
  const revSec = getTotalRevenuePerSec(state, m);
  let assets = D(state.cash);

  // 180s Enterprise Value revenue multiple (boosted by Capital Markets division)
  const evMult = state.corporate.divisions.includes('div_capital') ? 220 : 180;
  assets = assets.plus(revSec.mul(evMult));

  // Acquired competitor assets & partial equity
  for (const c of COMPETITORS) {
    const rt = state.corporate.competitors[c.id];
    if (!rt) continue;
    if (rt.acquired) {
      assets = assets.plus(D(rt.currentValuation));
    } else if (rt.sharesOwnedPct > 0) {
      assets = assets.plus(D(rt.currentValuation).mul(rt.sharesOwnedPct / 100));
    }
  }

  // Commercial real estate portfolio
  for (const re of COMMERCIAL_REAL_ESTATE) {
    const qty = state.corporate.realEstate[re.id] || 0;
    if (qty > 0) assets = assets.plus(D(re.valuationBoost).mul(qty));
  }

  // Corporate HQ equity
  if (state.corporate.formed) {
    assets = assets.plus(new Decimal(100000).mul(Decimal.pow(3.5, state.corporate.hqLevel)));
  }

  return assets;
}

export function getTotalMarketShare(state: SaveFile): number {
  let share = 0;
  const totalUnits = Object.values(state.businesses).reduce((s, b) => s + b.owned, 0);
  share += Math.min(25, Math.log10(Math.max(1, totalUnits)) * 7.5);
  for (const c of COMPETITORS) {
    const rt = state.corporate.competitors[c.id];
    if (!rt) continue;
    if (rt.acquired) share += c.marketShare * 0.45;
    else share += c.marketShare * (rt.sharesOwnedPct / 100) * 0.35;
  }
  return Math.min(100, share);
}

export function calculateTotalEmpirePointsForEarnings(lifetimeEarnings: Decimal): Decimal {
  const threshold = new Decimal(1e6);
  if (lifetimeEarnings.lt(threshold)) return ZERO;
  // Cube-root scaling * 2 so $1M = 2 EP, $1B = 20 EP, $1T = 200 EP, $1Qa = 2000 EP, etc.
  return lifetimeEarnings.div(threshold).cbrt().mul(2).floor();
}

export function calculatePendingEmpirePoints(state: SaveFile): Decimal {
  const mods = computeGlobalModifiers(state);
  const target = calculateTotalEmpirePointsForEarnings(D(state.lifetimeEarnings)).mul(mods.epGainMult).floor();
  const already = D(state.totalEmpirePointsEarned);
  const diff = target.minus(already);
  return diff.gt(0) ? diff : ZERO;
}

export function getManagerUpgradeCost(managerId: string, currentLevel: number): Decimal {
  const m = MANAGER_BY_ID[managerId];
  if (!m) return ZERO;
  return D(m.upgradeBaseCost).mul(Decimal.pow(m.upgradeGrowth, currentLevel - 1));
}

export function getCompetitorAskPrice(state: SaveFile, competitorId: string): Decimal {
  const rt = state.corporate.competitors[competitorId];
  if (!rt) return ZERO;
  const remainingPct = Math.max(0, 100 - rt.sharesOwnedPct) / 100;
  const reg = COMPETITOR_BY_ID[competitorId]?.regionId;
  const volDiscount = reg && state.regions[reg]?.condition === 'volatile' ? 0.9 : 1.0;
  return D(rt.currentValuation)
    .mul(remainingPct)
    .mul(1 - rt.negotiatedDiscount)
    .mul(volDiscount);
}

export function getHqUpgradeCost(hqLevel: number): Decimal {
  return new Decimal(150000).mul(Decimal.pow(3.2, Math.max(0, hqLevel - 1)));
}

export function getRealEstateCost(id: string, owned: number): Decimal {
  const re = COMMERCIAL_REAL_ESTATE.find((x) => x.id === id);
  if (!re) return ZERO;
  return D(re.cost).mul(Decimal.pow(1.45, owned));
}

export function getPlanetColonyCost(planetId: PlanetId, owned: number): Decimal {
  const p = PLANET_BY_ID[planetId];
  return D(p.colonyCost).mul(Decimal.pow(1.65, owned));
}

export function getPlanetFactoryCost(planetId: PlanetId, owned: number): Decimal {
  const p = PLANET_BY_ID[planetId];
  return D(p.factoryCost).mul(Decimal.pow(1.75, owned));
}

export function getSupplyShipCost(routeId: string, owned: number): Decimal {
  const r = SUPPLY_ROUTES.find((x) => x.id === routeId);
  if (!r) return ZERO;
  return D(r.shipCost).mul(Decimal.pow(1.55, owned));
}

export function canUnlockDistrict(state: SaveFile, districtId: DistrictId): boolean {
  if (state.unlockedDistricts.includes(districtId)) return false;
  const def = DISTRICTS.find((d) => d.id === districtId);
  if (!def) return false;
  return D(state.cash).gte(D(def.unlockCost));
}
