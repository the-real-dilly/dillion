import { D } from './decimal';
import { computeGlobalModifiers, createInitialState, SAVE_VERSION } from './economy';
import { simulateElapsed } from './simulation';
import type { OfflineReport, SaveFile } from './types';

const LS_PRIMARY = 'empire_tycoon_save_v1';
const LS_BACKUP = 'empire_tycoon_backup_v1';
const IDB_NAME = 'EmpireTycoonDB';
const IDB_STORE = 'saves';
const EXPORT_PREFIX = 'ET1:';

function openIDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openIDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: string): Promise<void> {
  const db = await openIDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Deeply validates, migrates, and repairs any loaded save against a fresh schema template.
 * Guarantees safe recovery from partial or corrupted save payloads.
 */
export function migrateAndSanitizeSave(raw: unknown, now = Date.now()): SaveFile | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<SaveFile>;
  const base = createInitialState(now);

  try {
    const out: SaveFile = {
      ...base,
      version: SAVE_VERSION,
      savedAt: typeof src.savedAt === 'number' && Number.isFinite(src.savedAt) ? src.savedAt : now,
      createdAt:
        typeof src.createdAt === 'number' && Number.isFinite(src.createdAt) ? src.createdAt : now,
      cash: D(src.cash ?? base.cash).toString(),
      lifetimeEarnings: D(src.lifetimeEarnings ?? base.lifetimeEarnings).toString(),
      runEarnings: D(src.runEarnings ?? base.runEarnings).toString(),
      empirePoints: D(src.empirePoints ?? '0').toString(),
      totalEmpirePointsEarned: D(src.totalEmpirePointsEarned ?? '0').toString(),
      prestigeCount: Number.isFinite(src.prestigeCount) ? Math.max(0, src.prestigeCount!) : 0,
      buyAmount:
        src.buyAmount === 1 ||
        src.buyAmount === 10 ||
        src.buyAmount === 100 ||
        src.buyAmount === 'MAX'
          ? src.buyAmount
          : 1,
      upgrades: Array.isArray(src.upgrades) ? [...new Set(src.upgrades.filter(Boolean))] : [],
      prestigeUpgrades: Array.isArray(src.prestigeUpgrades)
        ? [...new Set(src.prestigeUpgrades.filter(Boolean))]
        : [],
      epInvestments:
        src.epInvestments && typeof src.epInvestments === 'object'
          ? { ...src.epInvestments }
          : {},
      gildedBusinesses: Array.isArray(src.gildedBusinesses)
        ? [...new Set(src.gildedBusinesses.filter(Boolean))]
        : [],
      ownedSuits: Array.isArray(src.ownedSuits) ? [...new Set(src.ownedSuits.filter(Boolean))] : [],
      equippedSuitId:
        typeof src.equippedSuitId === 'string' && src.equippedSuitId ? src.equippedSuitId : null,
      activeBoosts: Array.isArray(src.activeBoosts)
        ? src.activeBoosts.filter((b) => b && b.remainingSec > 0).slice(0, 8)
        : [],
      stockPortfolio:
        src.stockPortfolio && typeof src.stockPortfolio === 'object'
          ? { ...src.stockPortfolio }
          : {},
      multiplayerName:
        typeof src.multiplayerName === 'string' && src.multiplayerName.trim()
          ? src.multiplayerName.slice(0, 28)
          : base.multiplayerName,
      multiplayerServerUrl:
        typeof src.multiplayerServerUrl === 'string' &&
        src.multiplayerServerUrl.trim() &&
        !(
          typeof window !== 'undefined' &&
          window.location.hostname !== 'localhost' &&
          window.location.hostname !== '127.0.0.1' &&
          /^ws:\/\/(localhost|127\.0\.0\.1)/i.test(src.multiplayerServerUrl.trim())
        )
          ? src.multiplayerServerUrl.trim()
          : base.multiplayerServerUrl,
      unlockedDistricts:
        Array.isArray(src.unlockedDistricts) && src.unlockedDistricts.length > 0
          ? [...new Set(['main_street' as const, ...src.unlockedDistricts])]
          : ['main_street'],
      landmarks: Array.isArray(src.landmarks) ? [...new Set(src.landmarks)] : [],
      researchCompleted: Array.isArray(src.researchCompleted)
        ? [...new Set(src.researchCompleted)]
        : [],
      activeResearch: Array.isArray(src.activeResearch) ? src.activeResearch.slice(0, 6) : [],
      achievements: Array.isArray(src.achievements) ? [...new Set(src.achievements)] : [],
      dailyDate: typeof src.dailyDate === 'string' ? src.dailyDate : base.dailyDate,
      dailyChallenges:
        Array.isArray(src.dailyChallenges) && src.dailyChallenges.length > 0
          ? src.dailyChallenges
          : base.dailyChallenges,
      revenueHistory:
        Array.isArray(src.revenueHistory) && src.revenueHistory.length > 0
          ? src.revenueHistory.slice(-36)
          : base.revenueHistory,
      totalUnitsBought: Number.isFinite(src.totalUnitsBought) ? src.totalUnitsBought! : 0,
      totalClicks: Number.isFinite(src.totalClicks) ? src.totalClicks! : 0,
      totalCycles: Number.isFinite(src.totalCycles) ? src.totalCycles! : 0,
      settings: { ...base.settings, ...(src.settings || {}) },
    };

    // Merge businesses
    if (src.businesses && typeof src.businesses === 'object') {
      for (const id of Object.keys(base.businesses)) {
        const sb = src.businesses[id];
        if (sb && typeof sb === 'object') {
          out.businesses[id] = {
            ...base.businesses[id],
            ...sb,
            owned: Math.max(0, Math.floor(Number(sb.owned) || 0)),
            progress: Math.max(0, Number(sb.progress) || 0),
            running: !!sb.running,
            totalEarned: D(sb.totalEarned ?? '0').toString(),
          };
        }
      }
    }

    // Merge managers
    if (src.managers && typeof src.managers === 'object') {
      for (const id of Object.keys(base.managers)) {
        const sm = src.managers[id];
        if (sm && typeof sm === 'object') {
          out.managers[id] = {
            ...base.managers[id],
            ...sm,
            hired: !!sm.hired,
            level: Math.max(1, Math.floor(Number(sm.level) || 1)),
          };
        }
      }
    }

    // Merge corporate
    if (src.corporate && typeof src.corporate === 'object') {
      out.corporate = {
        ...base.corporate,
        ...src.corporate,
        formed: !!src.corporate.formed,
        companyName:
          typeof src.corporate.companyName === 'string' && src.corporate.companyName.trim()
            ? src.corporate.companyName.slice(0, 40)
            : base.corporate.companyName,
        hqLevel: Math.max(0, Math.floor(Number(src.corporate.hqLevel) || 0)),
        divisions: Array.isArray(src.corporate.divisions) ? src.corporate.divisions : [],
        mergers: Array.isArray(src.corporate.mergers) ? src.corporate.mergers : [],
        realEstate:
          src.corporate.realEstate && typeof src.corporate.realEstate === 'object'
            ? { ...src.corporate.realEstate }
            : {},
        subsidiaries: Array.isArray(src.corporate.subsidiaries) ? src.corporate.subsidiaries : [],
        acquisitionHistory: Array.isArray(src.corporate.acquisitionHistory)
          ? src.corporate.acquisitionHistory.slice(0, 50)
          : [],
        competitors: { ...base.corporate.competitors },
      };
      const needsV2EconomyRebalance = !src.version || src.version < 2;
      if (src.corporate.competitors && typeof src.corporate.competitors === 'object') {
        for (const cid of Object.keys(base.corporate.competitors)) {
          const sc = src.corporate.competitors[cid];
          if (sc && typeof sc === 'object') {
            const resetPrices = needsV2EconomyRebalance && !sc.acquired;
            out.corporate.competitors[cid] = {
              ...base.corporate.competitors[cid],
              ...sc,
              currentValuation: resetPrices
                ? base.corporate.competitors[cid].currentValuation
                : D(sc.currentValuation ?? base.corporate.competitors[cid].currentValuation).toString(),
              currentRevenuePerSec: resetPrices
                ? base.corporate.competitors[cid].currentRevenuePerSec
                : D(sc.currentRevenuePerSec ?? base.corporate.competitors[cid].currentRevenuePerSec).toString(),
              currentExpensesPerSec: resetPrices
                ? base.corporate.competitors[cid].currentExpensesPerSec
                : D(sc.currentExpensesPerSec ?? base.corporate.competitors[cid].currentExpensesPerSec).toString(),
              sharesOwnedPct: Math.max(0, Math.min(100, Number(sc.sharesOwnedPct) || 0)),
              acquired: !!sc.acquired,
            };
          }
        }
      }
    }

    // Merge regions
    if (src.regions && typeof src.regions === 'object') {
      for (const rid of Object.keys(base.regions) as (keyof typeof base.regions)[]) {
        const sr = src.regions[rid];
        if (sr && typeof sr === 'object') {
          out.regions[rid] = { ...base.regions[rid], ...sr };
        }
      }
    }

    // Merge space
    if (src.space && typeof src.space === 'object') {
      out.space = {
        ...base.space,
        unlocked: !!src.space.unlocked,
        shipmentsDelivered: Number(src.space.shipmentsDelivered) || 0,
        planets: { ...base.space.planets },
        routes: { ...base.space.routes, ...(src.space.routes || {}) },
      };
      if (src.space.planets && typeof src.space.planets === 'object') {
        for (const pid of Object.keys(base.space.planets) as (keyof typeof base.space.planets)[]) {
          const sp = src.space.planets[pid];
          if (sp && typeof sp === 'object') {
            out.space.planets[pid] = { ...base.space.planets[pid], ...sp };
          }
        }
      }
    }

    return out;
  } catch {
    return null;
  }
}

export async function saveGameState(state: SaveFile): Promise<boolean> {
  try {
    const payload = JSON.stringify({ ...state, version: SAVE_VERSION, savedAt: Date.now() });
    // Roll previous primary to backup before overwriting
    try {
      const prev = localStorage.getItem(LS_PRIMARY);
      if (prev) localStorage.setItem(LS_BACKUP, prev);
      localStorage.setItem(LS_PRIMARY, payload);
    } catch {
      /* storage quota / private mode */
    }
    const prevIdb = await idbGet('primary');
    if (prevIdb) await idbSet('backup', prevIdb);
    await idbSet('primary', payload);
    return true;
  } catch {
    return false;
  }
}

export async function loadGameState(
  now = Date.now(),
): Promise<{ state: SaveFile; offlineReport: OfflineReport | null; recoveredFromBackup: boolean }> {
  const candidates: { raw: string | null; backup: boolean }[] = [];
  try {
    candidates.push({ raw: await idbGet('primary'), backup: false });
  } catch {
    /* ignore */
  }
  try {
    candidates.push({ raw: localStorage.getItem(LS_PRIMARY), backup: false });
  } catch {
    /* ignore */
  }
  try {
    candidates.push({ raw: await idbGet('backup'), backup: true });
    candidates.push({ raw: localStorage.getItem(LS_BACKUP), backup: true });
  } catch {
    /* ignore */
  }

  let best: SaveFile | null = null;
  let recoveredFromBackup = false;

  for (const c of candidates) {
    if (!c.raw) continue;
    try {
      const parsed = JSON.parse(c.raw);
      const clean = migrateAndSanitizeSave(parsed, now);
      if (clean && (!best || clean.savedAt > best.savedAt)) {
        best = clean;
        recoveredFromBackup = c.backup;
      }
    } catch {
      // Corrupted JSON — skip and fall back to backup slot!
    }
  }

  if (!best) {
    return { state: createInitialState(now), offlineReport: null, recoveredFromBackup: false };
  }

  // Accurate offline earnings simulation
  const elapsedSec = Math.max(0, (now - best.savedAt) / 1000);
  let offlineReport: OfflineReport | null = null;

  if (elapsedSec >= 15) {
    const mods = computeGlobalModifiers(best);
    const maxSec = mods.offlineMaxHours * 3600;
    const effectiveSec = Math.min(elapsedSec, maxSec);
    const res = simulateElapsed(best, effectiveSec, now, {
      isOffline: true,
      efficiency: mods.offlineEfficiency,
    });
    if (res.earned.gt(0)) {
      offlineReport = {
        elapsedSeconds: effectiveSec,
        earned: res.earned.toString(),
        efficiencyPct: Math.round(mods.offlineEfficiency * 100),
      };
    }
  }
  best.savedAt = now;

  return { state: best, offlineReport, recoveredFromBackup };
}

export async function clearSavedGame(): Promise<void> {
  try {
    localStorage.removeItem(LS_PRIMARY);
    localStorage.removeItem(LS_BACKUP);
  } catch {
    /* ignore */
  }
  const db = await openIDB();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export function exportSaveString(state: SaveFile): string {
  const json = JSON.stringify({ ...state, version: SAVE_VERSION, savedAt: Date.now() });
  const encoded = btoa(unescape(encodeURIComponent(json)));
  return EXPORT_PREFIX + encoded;
}

export function importSaveString(input: string): SaveFile | null {
  try {
    const trimmed = input.trim();
    const b64 = trimmed.startsWith(EXPORT_PREFIX) ? trimmed.slice(EXPORT_PREFIX.length) : trimmed;
    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json);
    return migrateAndSanitizeSave(parsed);
  } catch {
    return null;
  }
}
