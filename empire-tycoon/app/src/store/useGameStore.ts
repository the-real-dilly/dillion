import { create } from 'zustand';
import { soundEngine } from '../audio/soundEngine';
import { ALL_BUSINESSES, BUSINESS_BY_ID, DISTRICTS, LANDMARKS } from '../data/businesses';
import {
  BUSINESS_MERGERS,
  COMMERCIAL_REAL_ESTATE,
  COMPETITOR_BY_ID,
  CORP_FORMATION_COST,
  CORPORATE_DIVISIONS,
} from '../data/corporations';
import { MANAGER_BY_ID } from '../data/managers';
import { REGION_BY_ID } from '../data/regions';
import { RESEARCH_BY_ID } from '../data/research';
import { PLANET_BY_ID, SPACE_UNLOCK_COST } from '../data/space';
import {
  EP_INVESTMENT_BY_ID,
  EP_POWERUP_BY_ID,
  EXECUTIVE_SUIT_BY_ID,
  GILD_BUSINESS_EP_COST,
  GILD_REVENUE_MULT,
  UPGRADE_BY_ID,
  getEpInvestmentCost,
} from '../data/upgrades';
import { D, Decimal, formatMoney } from '../engine/decimal';
import {
  calculatePendingEmpirePoints,
  computeGlobalModifiers,
  createInitialState,
  getBusinessMetrics,
  getCompetitorAskPrice,
  getHqUpgradeCost,
  getManagerUpgradeCost,
  getPlanetColonyCost,
  getPlanetFactoryCost,
  getRealEstateCost,
  getSupplyShipCost,
  getTotalRevenuePerSec,
} from '../engine/economy';
import {
  clearSavedGame,
  exportSaveString,
  importSaveString,
  loadGameState,
  saveGameState,
} from '../engine/persistence';
import { incrementDailyChallenge, simulateElapsed } from '../engine/simulation';
import type {
  ActiveBoost,
  BuyAmount,
  DistrictId,
  NotificationItem,
  OfflineReport,
  PlanetId,
  RegionId,
  SaveFile,
  SettingsState,
  TabId,
} from '../engine/types';

interface GameStore {
  ready: boolean;
  game: SaveFile;
  activeTab: TabId;
  lastSavedAt: number;
  offlineReport: OfflineReport | null;
  notifications: NotificationItem[];
  prestigeFlash: boolean;
  saveModalOpen: boolean;

  init: () => Promise<void>;
  tick: (dtSec: number) => void;
  setActiveTab: (tab: TabId) => void;
  setBuyAmount: (amt: BuyAmount) => void;
  setSaveModalOpen: (open: boolean) => void;
  dismissOffline: () => void;
  pushNotification: (title: string, message: string, tone?: NotificationItem['tone']) => void;
  dismissNotification: (id: string) => void;

  // Core businesses
  runBusiness: (businessId: string) => void;
  buyBusiness: (businessId: string) => boolean;

  // Managers & upgrades
  hireManager: (managerId: string) => boolean;
  upgradeManager: (managerId: string) => boolean;
  assignManager: (managerId: string, businessId: string | null) => void;
  buyUpgrade: (upgradeId: string) => boolean;

  // City districts & landmarks
  unlockDistrict: (districtId: DistrictId) => boolean;
  buildLandmark: (landmarkId: string) => boolean;

  // Corporate & acquisitions
  formCorporation: (companyName: string) => boolean;
  renameCorporation: (companyName: string) => void;
  upgradeHq: () => boolean;
  createDivision: (divisionId: string) => boolean;
  completeMerger: (mergerId: string) => boolean;
  buyRealEstate: (id: string) => boolean;
  negotiateCompetitor: (competitorId: string) => boolean;
  buyCompetitorShares: (competitorId: string, pct: number) => boolean;
  acquireCompetitor: (competitorId: string) => boolean;
  toggleSubsidiary: (competitorId: string) => boolean;

  // International regions
  unlockRegion: (regionId: RegionId) => boolean;
  buildRegionalHq: (regionId: RegionId) => boolean;

  // Research tree
  startResearch: (techId: string) => boolean;

  // Space economy
  unlockSpace: () => boolean;
  unlockPlanet: (planetId: PlanetId) => boolean;
  buildColony: (planetId: PlanetId) => boolean;
  buildOrbitalFactory: (planetId: PlanetId) => boolean;
  buySupplyShip: (routeId: string) => boolean;

  // Daily challenges & Prestige / Empire Points Vault
  claimDailyChallenge: (challengeId: string) => boolean;
  performEmpireReset: () => boolean;
  buyEpInvestment: (investmentId: string) => boolean;
  gildBusiness: (businessId: string) => boolean;
  buyEpPowerup: (powerupId: string) => boolean;
  buyExecutiveSuit: (suitId: string) => boolean;
  equipExecutiveSuit: (suitId: string | null) => void;

  // Multiplayer & Live Stock Exchange
  setMultiplayerProfile: (name: string, serverUrl: string) => void;
  applyExternalBoost: (boost: ActiveBoost, announcement?: string) => void;
  grantBonusEp: (amount: number, reason: string) => void;
  receiveCashGift: (amountStr: string, fromName: string) => void;
  spendCashGift: (pct: number) => { amountStr: string; amountDisplay: string } | null;
  spendEpForRoomBoost: (costEp: number) => boolean;
  spendCashForProject: () => boolean;
  buyStockShares: (ticker: string, price: number, shares: number) => boolean;
  sellStockShares: (ticker: string, price: number, shares: number) => boolean;

  // Persistence & settings
  manualSave: () => Promise<void>;
  exportSave: () => string;
  importSave: (str: string) => boolean;
  hardReset: () => Promise<void>;
  updateSettings: (patch: Partial<SettingsState>) => void;
}

function cloneGame(g: SaveFile): SaveFile {
  return structuredClone(g);
}

let tickIntervalId: number | null = null;
let autoSaveIntervalId: number | null = null;
let lastWallClock = Date.now();
let notifSeq = 1;

export const useGameStore = create<GameStore>((set, get) => ({
  ready: false,
  game: createInitialState(),
  activeTab: 'businesses',
  lastSavedAt: Date.now(),
  offlineReport: null,
  notifications: [],
  prestigeFlash: false,
  saveModalOpen: false,

  pushNotification: (title, message, tone = 'emerald') => {
    const id = `n_${notifSeq++}`;
    const item: NotificationItem = { id, title, message, tone, createdAt: Date.now() };
    set((s) => ({ notifications: [item, ...s.notifications].slice(0, 4) }));
    window.setTimeout(() => {
      set((s) => ({ notifications: s.notifications.filter((x) => x.id !== id) }));
    }, 4500);
  },

  dismissNotification: (id) =>
    set((s) => ({ notifications: s.notifications.filter((x) => x.id !== id) })),

  setActiveTab: (activeTab) => set({ activeTab }),
  setSaveModalOpen: (saveModalOpen) => set({ saveModalOpen }),
  dismissOffline: () => set({ offlineReport: null }),

  setBuyAmount: (buyAmount) =>
    set((s) => ({ game: { ...s.game, buyAmount } })),

  init: async () => {
    if (get().ready) return;
    const now = Date.now();
    const { state, offlineReport, recoveredFromBackup } = await loadGameState(now);
    soundEngine.syncSettings(state.settings);
    lastWallClock = Date.now();
    set({
      game: state,
      ready: true,
      offlineReport,
      lastSavedAt: now,
    });

    if (recoveredFromBackup) {
      get().pushNotification(
        'Save Recovered',
        'Restored your empire automatically from the rolling backup.',
        'amber',
      );
    }

    // Wall-clock elapsed-time simulation loop (125ms cadence, frame-rate independent)
    if (tickIntervalId !== null) window.clearInterval(tickIntervalId);
    tickIntervalId = window.setInterval(() => {
      const t = Date.now();
      const dtSec = Math.max(0, (t - lastWallClock) / 1000);
      lastWallClock = t;
      if (dtSec > 0) get().tick(dtSec);
    }, 125);

    // Automatic save every 5 seconds
    if (autoSaveIntervalId !== null) window.clearInterval(autoSaveIntervalId);
    autoSaveIntervalId = window.setInterval(() => {
      const g = get().game;
      saveGameState(g).then((ok) => {
        if (ok) set({ lastSavedAt: Date.now() });
      });
    }, 5000);

    // Best-effort flush on tab hide / close
    const flush = () => {
      try {
        const g = get().game;
        localStorage.setItem(
          'empire_tycoon_save_v1',
          JSON.stringify({ ...g, savedAt: Date.now() }),
        );
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  },

  tick: (dtSec) => {
    const next = cloneGame(get().game);
    const { events } = simulateElapsed(next, dtSec, Date.now());
    set({ game: next });
    for (const ev of events) {
      if (ev.type === 'cycle') {
        soundEngine.playCash();
      } else if (ev.type === 'research_done') {
        soundEngine.playUnlock();
        get().pushNotification('Research Complete', `${ev.label} — ${ev.detail || ''}`, 'sky');
      } else if (ev.type === 'achievement') {
        soundEngine.playAchievement();
        get().pushNotification('Achievement Unlocked', ev.label, 'gold');
      } else if (ev.type === 'market_shift') {
        get().pushNotification('Global Market Shift', `${ev.label} (${ev.detail || ''})`, 'amber');
      }
    }
  },

  runBusiness: (businessId) => {
    const cur = get().game;
    const rt = cur.businesses[businessId];
    if (!rt || rt.owned <= 0 || rt.running) return;
    const next = cloneGame(cur);
    next.businesses[businessId].running = true;
    next.businesses[businessId].progress = 0;
    next.totalClicks += 1;
    set({ game: next });
    soundEngine.playCash();
  },

  buyBusiness: (businessId) => {
    const cur = get().game;
    const def = BUSINESS_BY_ID[businessId];
    if (!def) return false;
    const met = getBusinessMetrics(cur, businessId);
    if (!met.unlocked || !met.canAfford || met.buyCount <= 0) return false;

    const next = cloneGame(cur);
    const prevOwned = next.businesses[businessId].owned;
    next.cash = D(next.cash).minus(met.buyCost).toString();
    next.businesses[businessId].owned = prevOwned + met.buyCount;
    next.businesses[businessId].lastBuiltAt = Date.now();
    next.totalUnitsBought += met.buyCount;
    incrementDailyChallenge(next, 'buy_units', met.buyCount);

    // Check if we crossed a milestone!
    const crossed = def.milestones.filter(
      (ms) => prevOwned < ms.count && next.businesses[businessId].owned >= ms.count,
    );

    set({ game: next });
    if (prevOwned === 0) soundEngine.playBuild();
    else soundEngine.playPurchase();

    if (crossed.length > 0) {
      const top = crossed[crossed.length - 1];
      get().pushNotification('Milestone Reached!', `${def.name} ×${top.count}: ${top.label}`, 'gold');
    }
    return true;
  },

  hireManager: (managerId) => {
    const cur = get().game;
    const def = MANAGER_BY_ID[managerId];
    const rt = cur.managers[managerId];
    if (!def || !rt || rt.hired) return false;
    const cost = D(def.hireCost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.managers[managerId].hired = true;
    next.managers[managerId].level = 1;
    incrementDailyChallenge(next, 'hire_manager', 1);
    set({ game: next });
    soundEngine.playUnlock();
    get().pushNotification('Manager Hired', `${def.name} (${def.title}) joined your empire!`, 'emerald');
    return true;
  },

  upgradeManager: (managerId) => {
    const cur = get().game;
    const def = MANAGER_BY_ID[managerId];
    const rt = cur.managers[managerId];
    if (!def || !rt || !rt.hired) return false;
    const cost = getManagerUpgradeCost(managerId, rt.level);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.managers[managerId].level += 1;
    incrementDailyChallenge(next, 'hire_manager', 1);
    set({ game: next });
    soundEngine.playPurchase();
    return true;
  },

  assignManager: (managerId, businessId) => {
    const cur = get().game;
    const def = MANAGER_BY_ID[managerId];
    const rt = cur.managers[managerId];
    if (!def || !def.assignable || !rt?.hired) return;
    const next = cloneGame(cur);
    next.managers[managerId].assignedBusinessId = businessId;
    set({ game: next });
    soundEngine.playPurchase();
    if (businessId) {
      const b = BUSINESS_BY_ID[businessId];
      get().pushNotification('Executive Assigned', `${def.name} now leads ${b?.name || businessId}`, 'sky');
    }
  },

  buyUpgrade: (upgradeId) => {
    const cur = get().game;
    const def = UPGRADE_BY_ID[upgradeId];
    if (!def) return false;
    const isEp = def.currency === 'ep';
    if (isEp ? cur.prestigeUpgrades.includes(upgradeId) : cur.upgrades.includes(upgradeId)) {
      return false;
    }
    if (def.requiresBusiness) {
      const owned = cur.businesses[def.requiresBusiness.id]?.owned ?? 0;
      if (owned < def.requiresBusiness.count) return false;
    }
    const cost = D(def.cost);
    const bal = isEp ? D(cur.empirePoints) : D(cur.cash);
    if (bal.lt(cost)) return false;

    const next = cloneGame(cur);
    if (isEp) {
      next.empirePoints = bal.minus(cost).toString();
      next.prestigeUpgrades.push(upgradeId);
    } else {
      next.cash = bal.minus(cost).toString();
      next.upgrades.push(upgradeId);
    }
    if (def.effect.kind === 'unlock_space') {
      next.space.unlocked = true;
    }
    set({ game: next });
    soundEngine.playUnlock();
    get().pushNotification('Upgrade Unlocked', `${def.name} — ${def.description}`, isEp ? 'gold' : 'emerald');
    return true;
  },

  unlockDistrict: (districtId) => {
    const cur = get().game;
    if (cur.unlockedDistricts.includes(districtId)) return false;
    const def = DISTRICTS.find((d) => d.id === districtId);
    if (!def) return false;
    const cost = D(def.unlockCost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.unlockedDistricts.push(districtId);
    if (districtId === 'spaceport') next.space.unlocked = true;
    set({ game: next });
    soundEngine.playBuild();
    get().pushNotification('District Expanded!', `${def.name} is now open in your 3D City!`, 'gold');
    return true;
  },

  buildLandmark: (landmarkId) => {
    const cur = get().game;
    if (cur.landmarks.includes(landmarkId)) return false;
    const def = LANDMARKS.find((l) => l.id === landmarkId);
    if (!def || !cur.unlockedDistricts.includes(def.district)) return false;
    const cost = D(def.cost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.landmarks.push(landmarkId);
    set({ game: next });
    soundEngine.playAchievement();
    get().pushNotification('Landmark Constructed!', `${def.name} (+${def.globalBonusPct}% Global Revenue)`, 'gold');
    return true;
  },

  formCorporation: (companyName) => {
    const cur = get().game;
    if (cur.corporate.formed) return false;
    const cost = D(CORP_FORMATION_COST);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.corporate.formed = true;
    next.corporate.hqLevel = 1;
    if (companyName.trim()) next.corporate.companyName = companyName.trim().slice(0, 40);
    set({ game: next });
    soundEngine.playAchievement();
    get().pushNotification('Corporation Formed!', `${next.corporate.companyName} is officially incorporated!`, 'gold');
    return true;
  },

  renameCorporation: (companyName) => {
    if (!companyName.trim()) return;
    const next = cloneGame(get().game);
    next.corporate.companyName = companyName.trim().slice(0, 40);
    set({ game: next });
  },

  upgradeHq: () => {
    const cur = get().game;
    if (!cur.corporate.formed) return false;
    const cost = getHqUpgradeCost(cur.corporate.hqLevel);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.corporate.hqLevel += 1;
    set({ game: next });
    soundEngine.playBuild();
    get().pushNotification('Headquarters Upgraded', `Corporate HQ reached Tier ${next.corporate.hqLevel}!`, 'emerald');
    return true;
  },

  createDivision: (divisionId) => {
    const cur = get().game;
    if (!cur.corporate.formed || cur.corporate.divisions.includes(divisionId)) return false;
    const def = CORPORATE_DIVISIONS.find((d) => d.id === divisionId);
    if (!def) return false;
    const cost = D(def.cost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.corporate.divisions.push(divisionId);
    set({ game: next });
    soundEngine.playUnlock();
    get().pushNotification('Division Established', `${def.name} is now active!`, 'sky');
    return true;
  },

  completeMerger: (mergerId) => {
    const cur = get().game;
    if (!cur.corporate.formed || cur.corporate.mergers.includes(mergerId)) return false;
    const def = BUSINESS_MERGERS.find((m) => m.id === mergerId);
    if (!def) return false;
    if (
      (cur.businesses[def.businessA]?.owned ?? 0) < def.minOwnedEach ||
      (cur.businesses[def.businessB]?.owned ?? 0) < def.minOwnedEach
    ) {
      return false;
    }
    const cost = D(def.cost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.corporate.mergers.push(mergerId);
    set({ game: next });
    soundEngine.playAchievement();
    get().pushNotification('Merger Complete!', `${def.name} synergy activated!`, 'gold');
    return true;
  },

  buyRealEstate: (id) => {
    const cur = get().game;
    const re = COMMERCIAL_REAL_ESTATE.find((x) => x.id === id);
    if (!re) return false;
    const owned = cur.corporate.realEstate[id] || 0;
    const cost = getRealEstateCost(id, owned);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.corporate.realEstate[id] = owned + 1;
    set({ game: next });
    soundEngine.playBuild();
    return true;
  },

  negotiateCompetitor: (competitorId) => {
    const cur = get().game;
    const rt = cur.corporate.competitors[competitorId];
    if (!rt || rt.acquired || rt.negotiatedDiscount >= 0.25) return false;
    const now = Date.now();
    if (now - rt.lastNegotiatedAt < 15000) return false;

    const next = cloneGame(cur);
    const nrt = next.corporate.competitors[competitorId];
    nrt.negotiatedDiscount = Math.min(0.25, +(nrt.negotiatedDiscount + 0.05).toFixed(2));
    nrt.lastNegotiatedAt = now;
    set({ game: next });
    soundEngine.playPurchase();
    get().pushNotification(
      'Deal Negotiated',
      `${COMPETITOR_BY_ID[competitorId].name} acquisition discount now ${Math.round(nrt.negotiatedDiscount * 100)}%!`,
      'sky',
    );
    return true;
  },

  buyCompetitorShares: (competitorId, pct) => {
    const cur = get().game;
    const rt = cur.corporate.competitors[competitorId];
    if (!rt || rt.acquired) return false;
    const remaining = 100 - rt.sharesOwnedPct;
    const actualPct = Math.min(pct, remaining);
    if (actualPct <= 0) return false;
    const fullAsk = getCompetitorAskPrice(cur, competitorId);
    const cost = fullAsk.mul(actualPct / Math.max(1, remaining));
    if (D(cur.cash).lt(cost)) return false;

    if (rt.sharesOwnedPct + actualPct >= 100) {
      return get().acquireCompetitor(competitorId);
    }

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.corporate.competitors[competitorId].sharesOwnedPct += actualPct;
    set({ game: next });
    soundEngine.playPurchase();
    return true;
  },

  acquireCompetitor: (competitorId) => {
    const cur = get().game;
    const def = COMPETITOR_BY_ID[competitorId];
    const rt = cur.corporate.competitors[competitorId];
    if (!def || !rt || rt.acquired) return false;
    const cost = getCompetitorAskPrice(cur, competitorId);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    const nrt = next.corporate.competitors[competitorId];
    nrt.acquired = true;
    nrt.sharesOwnedPct = 100;
    nrt.acquiredAt = Date.now();
    const netRev = Decimal.max(
      new Decimal(0),
      D(nrt.currentRevenuePerSec).minus(D(nrt.currentExpensesPerSec)),
    );
    next.corporate.acquisitionHistory.unshift({
      id: `acq_${Date.now()}_${competitorId}`,
      competitorId,
      competitorName: def.name,
      pricePaid: cost.toString(),
      revenueAdded: netRev.toString(),
      timestamp: Date.now(),
    });
    set({ game: next });
    soundEngine.playAchievement();
    get().pushNotification(
      'Competitor Acquired!',
      `${def.name} absorbed (+${formatMoney(netRev)}/s & +${def.synergyBonus}% global synergy)`,
      'gold',
    );
    return true;
  },

  toggleSubsidiary: (competitorId) => {
    const cur = get().game;
    const rt = cur.corporate.competitors[competitorId];
    if (!rt?.acquired) return false;
    if (cur.corporate.subsidiaries.includes(competitorId)) return false;
    const cost = D(rt.currentValuation).mul(0.25);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.corporate.subsidiaries.push(competitorId);
    set({ game: next });
    soundEngine.playUnlock();
    get().pushNotification(
      'Subsidiary Established',
      `${COMPETITOR_BY_ID[competitorId].name} now yields +35% higher net profit!`,
      'emerald',
    );
    return true;
  },

  unlockRegion: (regionId) => {
    const cur = get().game;
    const def = REGION_BY_ID[regionId];
    const rt = cur.regions[regionId];
    if (!def || !rt || rt.unlocked) return false;
    const cost = D(def.unlockCost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.regions[regionId].unlocked = true;
    next.regions[regionId].condition = 'rally';
    next.regions[regionId].conditionTimer = 90;
    set({ game: next });
    soundEngine.playUnlock();
    get().pushNotification('International Expansion!', `${def.name} market unlocked (${def.localBonusLabel})`, 'gold');
    return true;
  },

  buildRegionalHq: (regionId) => {
    const cur = get().game;
    const def = REGION_BY_ID[regionId];
    const rt = cur.regions[regionId];
    if (!def || !rt || !rt.unlocked || rt.hqBuilt) return false;
    const cost = D(def.hqCost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.regions[regionId].hqBuilt = true;
    set({ game: next });
    soundEngine.playBuild();
    get().pushNotification('Regional HQ Built', `${def.hqCity} Regional Headquarters operational!`, 'emerald');
    return true;
  },

  startResearch: (techId) => {
    const cur = get().game;
    const def = RESEARCH_BY_ID[techId];
    if (!def) return false;
    if (cur.researchCompleted.includes(techId)) return false;
    if (cur.activeResearch.some((a) => a.id === techId)) return false;
    const mods = computeGlobalModifiers(cur);
    if (cur.activeResearch.length >= mods.maxResearchSlots) return false;
    if (!def.prerequisites.every((p) => cur.researchCompleted.includes(p))) return false;
    const cost = D(def.cost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.activeResearch.push({
      id: techId,
      startedAt: Date.now(),
      elapsed: 0,
      duration: def.durationSec,
    });
    set({ game: next });
    soundEngine.playPurchase();
    get().pushNotification('Research Started', `${def.name} (${def.durationSec}s)`, 'sky');
    return true;
  },

  unlockSpace: () => {
    const cur = get().game;
    if (cur.space.unlocked) return false;
    const cost = D(SPACE_UNLOCK_COST);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.space.unlocked = true;
    if (!next.unlockedDistricts.includes('spaceport')) {
      next.unlockedDistricts.push('spaceport');
    }
    set({ game: next });
    soundEngine.playPrestige();
    get().pushNotification('Space Economy Unlocked!', 'Orbital Spaceport & Solar System Map are now live!', 'gold');
    return true;
  },

  unlockPlanet: (planetId) => {
    const cur = get().game;
    if (!cur.space.unlocked) return false;
    const def = PLANET_BY_ID[planetId];
    const rt = cur.space.planets[planetId];
    if (!def || !rt || rt.unlocked) return false;
    const cost = D(def.unlockCost);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.space.planets[planetId].unlocked = true;
    set({ game: next });
    soundEngine.playUnlock();
    get().pushNotification('World Unlocked!', `${def.name} added to your interplanetary charter!`, 'sky');
    return true;
  },

  buildColony: (planetId) => {
    const cur = get().game;
    const rt = cur.space.planets[planetId];
    if (!cur.space.unlocked || !rt?.unlocked) return false;
    const cost = getPlanetColonyCost(planetId, rt.colonies);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.space.planets[planetId].colonies += 1;
    set({ game: next });
    soundEngine.playBuild();
    return true;
  },

  buildOrbitalFactory: (planetId) => {
    const cur = get().game;
    const rt = cur.space.planets[planetId];
    if (!cur.space.unlocked || !rt?.unlocked) return false;
    const cost = getPlanetFactoryCost(planetId, rt.orbitalFactories);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.space.planets[planetId].orbitalFactories += 1;
    set({ game: next });
    soundEngine.playBuild();
    return true;
  },

  buySupplyShip: (routeId) => {
    const cur = get().game;
    if (!cur.space.unlocked) return false;
    const owned = cur.space.routes[routeId] || 0;
    const cost = getSupplyShipCost(routeId, owned);
    if (D(cur.cash).lt(cost)) return false;

    const next = cloneGame(cur);
    next.cash = D(next.cash).minus(cost).toString();
    next.space.routes[routeId] = owned + 1;
    set({ game: next });
    soundEngine.playUnlock();
    return true;
  },

  claimDailyChallenge: (challengeId) => {
    const cur = get().game;
    const dc = cur.dailyChallenges.find((c) => c.id === challengeId);
    if (!dc || dc.claimed || dc.progress < dc.target) return false;
    const revSec = getTotalRevenuePerSec(cur);
    const reward = Decimal.max(new Decimal(500), revSec.mul(dc.rewardCashMultSec));

    const next = cloneGame(cur);
    const target = next.dailyChallenges.find((c) => c.id === challengeId)!;
    target.claimed = true;
    next.cash = D(next.cash).plus(reward).toString();
    next.lifetimeEarnings = D(next.lifetimeEarnings).plus(reward).toString();
    next.runEarnings = D(next.runEarnings).plus(reward).toString();
    set({ game: next });
    soundEngine.playAchievement();
    get().pushNotification('Challenge Reward Claimed!', `+${formatMoney(reward)} added to treasury`, 'gold');
    return true;
  },

  performEmpireReset: () => {
    const cur = get().game;
    const pending = calculatePendingEmpirePoints(cur);
    if (pending.lte(0)) return false;

    const mods = computeGlobalModifiers(cur);
    const fresh = createInitialState(Date.now());

    // Carry over permanent Empire Prestige progression
    fresh.createdAt = cur.createdAt;
    fresh.lifetimeEarnings = cur.lifetimeEarnings;
    fresh.empirePoints = D(cur.empirePoints).plus(pending).toString();
    fresh.totalEmpirePointsEarned = D(cur.totalEmpirePointsEarned).plus(pending).toString();
    fresh.prestigeCount = cur.prestigeCount + 1;
    fresh.prestigeUpgrades = [...cur.prestigeUpgrades];
    fresh.epInvestments = { ...cur.epInvestments };
    fresh.gildedBusinesses = [...cur.gildedBusinesses];
    fresh.ownedSuits = [...cur.ownedSuits];
    fresh.equippedSuitId = cur.equippedSuitId;
    fresh.multiplayerName = cur.multiplayerName;
    fresh.multiplayerServerUrl = cur.multiplayerServerUrl;
    fresh.achievements = [...cur.achievements];
    fresh.corporate.companyName = cur.corporate.companyName;
    fresh.settings = { ...cur.settings };
    fresh.dailyDate = cur.dailyDate;
    fresh.dailyChallenges = cur.dailyChallenges;
    fresh.totalUnitsBought = cur.totalUnitsBought;
    fresh.totalClicks = cur.totalClicks;
    fresh.totalCycles = cur.totalCycles;

    // Starting capital & permanent Dynasty perks
    fresh.cash = mods.startingCash.toString();
    fresh.runEarnings = mods.startingCash.toString();
    if (mods.autoStarterBoard) {
      fresh.businesses.lemonade.owned = Math.max(10, fresh.businesses.lemonade.owned);
      for (const mid of ['mgr_lemonade', 'mgr_newspaper', 'mgr_car_wash']) {
        if (fresh.managers[mid]) {
          fresh.managers[mid].hired = true;
        }
      }
    }
    if (mods.keepCorpFormed) {
      fresh.corporate.formed = true;
      fresh.corporate.hqLevel = 1;
    }
    if (mods.unlockRegionsStarter) {
      fresh.regions.north_america.unlocked = true;
      fresh.regions.europe.unlocked = true;
    }
    if (mods.spacePermanentlyUnlocked) {
      fresh.space.unlocked = true;
      if (!fresh.unlockedDistricts.includes('spaceport')) {
        fresh.unlockedDistricts.push('spaceport');
      }
    }

    set({ game: fresh, prestigeFlash: true, activeTab: 'businesses' });
    soundEngine.playPrestige();
    saveGameState(fresh);
    get().pushNotification(
      'Empire Reset Complete!',
      `+${pending.toFixed(0)} permanent Empire Points claimed!`,
      'gold',
    );
    window.setTimeout(() => set({ prestigeFlash: false }), 1600);
    return true;
  },

  buyEpInvestment: (investmentId) => {
    const cur = get().game;
    const def = EP_INVESTMENT_BY_ID[investmentId];
    if (!def) return false;
    const level = cur.epInvestments[investmentId] || 0;
    if (def.maxLevel && level >= def.maxLevel) return false;
    const cost = new Decimal(getEpInvestmentCost(investmentId, level));
    const bal = D(cur.empirePoints);
    if (bal.lt(cost)) return false;

    const next = cloneGame(cur);
    next.empirePoints = bal.minus(cost).toString();
    next.epInvestments[investmentId] = level + 1;
    set({ game: next });
    soundEngine.playUnlock();
    get().pushNotification(
      `${def.name} Lv.${level + 1}`,
      `${def.bonusPerLevelLabel} permanently stacked!`,
      'gold',
    );
    return true;
  },

  gildBusiness: (businessId) => {
    const cur = get().game;
    const def = BUSINESS_BY_ID[businessId];
    if (!def || cur.gildedBusinesses.includes(businessId)) return false;
    const cost = new Decimal(GILD_BUSINESS_EP_COST);
    const bal = D(cur.empirePoints);
    if (bal.lt(cost)) return false;

    const next = cloneGame(cur);
    next.empirePoints = bal.minus(cost).toString();
    next.gildedBusinesses.push(businessId);
    set({ game: next });
    soundEngine.playAchievement();
    get().pushNotification(
      'Golden Franchise Gilded!',
      `${def.name} permanently yields ×${GILD_REVENUE_MULT} revenue forever!`,
      'gold',
    );
    return true;
  },

  buyEpPowerup: (powerupId) => {
    const cur = get().game;
    const def = EP_POWERUP_BY_ID[powerupId];
    if (!def) return false;
    const cost = new Decimal(def.costEp);
    const bal = D(cur.empirePoints);
    if (bal.lt(cost)) return false;

    const next = cloneGame(cur);
    next.empirePoints = bal.minus(cost).toString();

    if (def.kind === 'time_warp') {
      const rps = getTotalRevenuePerSec(cur);
      const seconds = (def.hours ?? 1) * 3600;
      const earned = Decimal.max(D(def.minCash ?? '25000'), rps.mul(seconds));
      next.cash = D(next.cash).plus(earned).toString();
      next.lifetimeEarnings = D(next.lifetimeEarnings).plus(earned).toString();
      next.runEarnings = D(next.runEarnings).plus(earned).toString();
      set({ game: next });
      soundEngine.playPrestige();
      get().pushNotification(
        `${def.icon} ${def.name}!`,
        `Harvested ${formatMoney(earned)} instantly into your treasury!`,
        'gold',
      );
      return true;
    }

    // Stackable Live Market Surge Boost
    const existingIdx = next.activeBoosts.findIndex((b) => b.id === def.id);
    if (existingIdx >= 0) {
      next.activeBoosts[existingIdx].remainingSec += def.durationSec ?? 180;
    } else {
      next.activeBoosts.push({
        id: def.id,
        label: def.name,
        mult: def.mult ?? 5,
        speedMult: def.speedMult ?? 1,
        remainingSec: def.durationSec ?? 180,
        source: 'ep',
      });
    }
    set({ game: next });
    soundEngine.playAchievement();
    get().pushNotification(
      `${def.icon} ${def.name} ACTIVE!`,
      `×${def.mult} Revenue Overdrive roaring for ${Math.round((def.durationSec ?? 180) / 60)} min!`,
      'gold',
    );
    return true;
  },

  buyExecutiveSuit: (suitId) => {
    const cur = get().game;
    const def = EXECUTIVE_SUIT_BY_ID[suitId];
    if (!def || cur.ownedSuits.includes(suitId)) return false;
    const cost = new Decimal(def.costEp);
    const bal = D(cur.empirePoints);
    if (bal.lt(cost)) return false;

    const next = cloneGame(cur);
    next.empirePoints = bal.minus(cost).toString();
    next.ownedSuits.push(suitId);
    next.equippedSuitId = suitId;
    set({ game: next });
    soundEngine.playPrestige();
    get().pushNotification(
      `${def.badge} ${def.name} Unlocked!`,
      'Equipped automatically — badge now visible on Multiplayer Leaderboards!',
      'gold',
    );
    return true;
  },

  equipExecutiveSuit: (suitId) => {
    const cur = get().game;
    if (suitId !== null && !cur.ownedSuits.includes(suitId)) return;
    const next = cloneGame(cur);
    next.equippedSuitId = suitId;
    set({ game: next });
    soundEngine.playPurchase();
  },

  setMultiplayerProfile: (name, serverUrl) => {
    const next = cloneGame(get().game);
    if (name.trim()) next.multiplayerName = name.trim().slice(0, 28);
    if (serverUrl.trim()) next.multiplayerServerUrl = serverUrl.trim();
    set({ game: next });
  },

  applyExternalBoost: (boost, announcement) => {
    const next = cloneGame(get().game);
    const idx = next.activeBoosts.findIndex((b) => b.id === boost.id);
    if (idx >= 0) {
      next.activeBoosts[idx].remainingSec = Math.max(
        next.activeBoosts[idx].remainingSec,
        boost.remainingSec,
      );
      next.activeBoosts[idx].mult = Math.max(next.activeBoosts[idx].mult, boost.mult);
    } else {
      next.activeBoosts.push({ ...boost });
    }
    set({ game: next });
    soundEngine.playAchievement();
    if (announcement) {
      get().pushNotification('Syndicate Boost Active!', announcement, 'gold');
    }
  },

  grantBonusEp: (amount, reason) => {
    if (amount <= 0) return;
    const next = cloneGame(get().game);
    const add = new Decimal(amount);
    next.empirePoints = D(next.empirePoints).plus(add).toString();
    next.totalEmpirePointsEarned = D(next.totalEmpirePointsEarned).plus(add).toString();
    set({ game: next });
    soundEngine.playPrestige();
    get().pushNotification(`+${amount} Bonus Empire Points!`, reason, 'gold');
  },

  receiveCashGift: (amountStr, fromName) => {
    const amt = D(amountStr);
    if (amt.lte(0)) return;
    const next = cloneGame(get().game);
    next.cash = D(next.cash).plus(amt).toString();
    next.lifetimeEarnings = D(next.lifetimeEarnings).plus(amt).toString();
    next.runEarnings = D(next.runEarnings).plus(amt).toString();
    set({ game: next });
    soundEngine.playAchievement();
    get().pushNotification(
      'Capital Grant Received!',
      `${fromName} wired ${formatMoney(amt)} directly into your treasury!`,
      'emerald',
    );
  },

  spendCashGift: (pct) => {
    const cur = get().game;
    const cash = D(cur.cash);
    const amt = cash.mul(Math.max(0.01, Math.min(0.5, pct))).floor();
    if (amt.lt(10)) return null;
    const next = cloneGame(cur);
    next.cash = cash.minus(amt).toString();
    set({ game: next });
    soundEngine.playPurchase();
    return { amountStr: amt.toString(), amountDisplay: formatMoney(amt) };
  },

  spendEpForRoomBoost: (costEp) => {
    const cur = get().game;
    const bal = D(cur.empirePoints);
    const cost = new Decimal(costEp);
    if (bal.lt(cost)) return false;
    const next = cloneGame(cur);
    next.empirePoints = bal.minus(cost).toString();
    set({ game: next });
    soundEngine.playPrestige();
    return true;
  },

  spendCashForProject: () => {
    const cur = get().game;
    const cash = D(cur.cash);
    const cost = Decimal.max(new Decimal(500), cash.mul(0.05).floor());
    if (cash.lt(cost)) return false;
    const next = cloneGame(cur);
    next.cash = cash.minus(cost).toString();
    set({ game: next });
    soundEngine.playBuild();
    return true;
  },

  buyStockShares: (ticker, price, shares) => {
    const cur = get().game;
    if (price <= 0 || shares <= 0) return false;
    // Scale trade lot size nicely to player's tier while keeping exact share price transparency
    const totalCost = new Decimal(price).mul(shares);
    const cash = D(cur.cash);
    if (cash.lt(totalCost)) return false;

    const next = cloneGame(cur);
    next.cash = cash.minus(totalCost).toString();
    const prev = next.stockPortfolio[ticker] ?? { shares: 0, avgCost: 0 };
    const newShares = prev.shares + shares;
    const newAvg = (prev.shares * prev.avgCost + shares * price) / newShares;
    next.stockPortfolio[ticker] = { shares: newShares, avgCost: +newAvg.toFixed(2) };
    set({ game: next });
    soundEngine.playPurchase();
    return true;
  },

  sellStockShares: (ticker, price, shares) => {
    const cur = get().game;
    const prev = cur.stockPortfolio[ticker];
    if (!prev || prev.shares <= 0 || price <= 0) return false;
    const sellCount = Math.min(prev.shares, shares);
    const proceeds = new Decimal(price).mul(sellCount);

    const next = cloneGame(cur);
    next.cash = D(next.cash).plus(proceeds).toString();
    next.lifetimeEarnings = D(next.lifetimeEarnings).plus(proceeds).toString();
    next.runEarnings = D(next.runEarnings).plus(proceeds).toString();
    const remaining = prev.shares - sellCount;
    if (remaining <= 0) {
      delete next.stockPortfolio[ticker];
    } else {
      next.stockPortfolio[ticker] = { shares: remaining, avgCost: prev.avgCost };
    }
    set({ game: next });
    soundEngine.playCash();
    return true;
  },

  manualSave: async () => {
    const ok = await saveGameState(get().game);
    if (ok) {
      set({ lastSavedAt: Date.now() });
      soundEngine.playPurchase();
      get().pushNotification('Game Saved', 'Empire ledger synced to IndexedDB & LocalStorage.', 'emerald');
    }
  },

  exportSave: () => exportSaveString(get().game),

  importSave: (str) => {
    const parsed = importSaveString(str);
    if (!parsed) {
      get().pushNotification('Import Failed', 'Invalid or corrupted save string.', 'amber');
      return false;
    }
    soundEngine.syncSettings(parsed.settings);
    set({ game: parsed });
    saveGameState(parsed);
    get().pushNotification('Empire Imported', 'Save file loaded and verified!', 'emerald');
    return true;
  },

  hardReset: async () => {
    await clearSavedGame();
    const fresh = createInitialState(Date.now());
    soundEngine.syncSettings(fresh.settings);
    set({ game: fresh, offlineReport: null, activeTab: 'businesses', saveModalOpen: false });
    await saveGameState(fresh);
    get().pushNotification('Fresh Start', 'All empire data wiped cleanly.', 'amber');
  },

  updateSettings: (patch) => {
    const next = cloneGame(get().game);
    next.settings = { ...next.settings, ...patch };
    soundEngine.syncSettings(next.settings);
    set({ game: next });
  },
}));

// Clean global verification / debugging hook (non-intrusive)
declare global {
  interface Window {
    ET?: {
      state: () => SaveFile;
      revPerSec: () => string;
      grantCash: (amount: string) => void;
      grantEp: (amount: string) => void;
      advance: (seconds: number) => void;
      setTab: (tab: TabId) => void;
      store: typeof useGameStore;
      businessCount: () => number;
    };
  }
}

if (typeof window !== 'undefined') {
  window.ET = {
    state: () => useGameStore.getState().game,
    revPerSec: () => getTotalRevenuePerSec(useGameStore.getState().game).toString(),
    grantCash: (amount: string) => {
      const s = cloneGame(useGameStore.getState().game);
      s.cash = D(s.cash).plus(D(amount)).toString();
      s.lifetimeEarnings = D(s.lifetimeEarnings).plus(D(amount)).toString();
      s.runEarnings = D(s.runEarnings).plus(D(amount)).toString();
      useGameStore.setState({ game: s });
    },
    grantEp: (amount: string) => {
      const s = cloneGame(useGameStore.getState().game);
      s.empirePoints = D(s.empirePoints).plus(D(amount)).toString();
      s.totalEmpirePointsEarned = D(s.totalEmpirePointsEarned).plus(D(amount)).toString();
      useGameStore.setState({ game: s });
    },
    advance: (seconds: number) => useGameStore.getState().tick(seconds),
    setTab: (tab: TabId) => useGameStore.getState().setActiveTab(tab),
    store: useGameStore,
    businessCount: () => ALL_BUSINESSES.length,
  };
}
