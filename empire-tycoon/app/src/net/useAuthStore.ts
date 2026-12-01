import { create } from 'zustand';
import { D, formatMoney, formatRate } from '../engine/decimal';
import { computeGlobalModifiers, getEmpireValuation, getTotalRevenuePerSec } from '../engine/economy';
import { migrateAndSanitizeSave, saveGameState } from '../engine/persistence';
import { simulateElapsed } from '../engine/simulation';
import type { OfflineReport, SaveFile } from '../engine/types';
import { useGameStore } from '../store/useGameStore';

export const DILLY_SESSION_KEY = 'dilly_id_session_v1';
export const DILLY_AUTH_URL_KEY = 'dilly_id_server_url_v1';
export const GAME_ID = 'empire-tycoon';

export interface DillyUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface DillyDevice {
  id: string;
  deviceName: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface DillySaveMeta {
  gameId: string;
  revision: number;
  updatedAt: string;
  updatedByDevice: string;
  summaryJson?: string | null;
}

export interface DillyGameSupport {
  id: string;
  name?: string;
  title?: string;
  icon?: string;
  status: 'active' | 'coming_soon';
  description: string;
}

export const FALLBACK_GAMES: DillyGameSupport[] = [
  {
    id: 'empire-tycoon',
    name: 'Empire Tycoon',
    icon: '🏛️',
    status: 'active',
    description: 'Idle business empire, 3D metropolis, space economy & prestige progress.',
  },
  {
    id: 'dilly-exchange',
    name: 'Dilly Exchange (DX) & DillyCast',
    icon: '📈',
    status: 'active',
    description: 'Stock portfolio, short positions, Tycoon Ventures & DillyCast record.',
  },
  {
    id: 'rome-royale',
    name: 'Imperium Royale',
    icon: '⚔️',
    status: 'coming_soon',
    description: 'Roman deck progress & trophy road cloud sync — coming soon.',
  },
  {
    id: 'dilly-strike',
    name: 'Dilly Strike',
    icon: '🎯',
    status: 'coming_soon',
    description: 'Unified Dilly ID loadout & ranked cross-save — coming soon.',
  },
  {
    id: 'dillyverse',
    name: 'DillyVerse',
    icon: '🧊',
    status: 'coming_soon',
    description: 'World inventory & avatar cross-device sync — coming soon.',
  },
  {
    id: 'dilly-gone-mad',
    name: 'Dilly Gone Mad',
    icon: '🎬',
    status: 'coming_soon',
    description: 'Story missions, garage & heist cloud saves — coming soon.',
  },
  {
    id: 'dilly-fortress',
    name: 'Dilly Fortress',
    icon: '🏰',
    status: 'coming_soon',
    description: 'Cross-device campaign & skins sync — coming soon.',
  },
  {
    id: 'last-zone',
    name: 'Last Zone',
    icon: '🪂',
    status: 'coming_soon',
    description: 'Battle Royale career stats & cosmetics sync — coming soon.',
  },
];

interface StoredSession {
  serverUrl: string;
  token: string;
  user: DillyUser;
  deviceName: string;
}

export function detectDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';
  const platform =
    /iPhone/i.test(ua)
      ? 'iPhone'
      : /iPad/i.test(ua)
        ? 'iPad'
        : /Android/i.test(ua)
          ? 'Android'
          : /Macintosh|Mac OS X/i.test(ua)
            ? 'Mac'
            : /Windows/i.test(ua)
              ? 'Windows'
              : /Linux/i.test(ua)
                ? 'Linux'
                : 'Device';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome|CriOS/i.test(ua)
      ? 'Chrome'
      : /Firefox|FxiOS/i.test(ua)
        ? 'Firefox'
        : /Safari/i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${platform} · ${browser}`;
}

export function resolveDefaultAuthUrl(): string {
  if (typeof window !== 'undefined') {
    const qp = new URLSearchParams(window.location.search).get('auth');
    if (qp && /^https?:\/\//i.test(qp.trim())) {
      const clean = qp.trim().replace(/\/+$/, '');
      try {
        localStorage.setItem(DILLY_AUTH_URL_KEY, clean);
      } catch {
        /* ignore */
      }
      return clean;
    }
    try {
      const saved = localStorage.getItem(DILLY_AUTH_URL_KEY);
      if (saved && /^https?:\/\//i.test(saved)) return saved.replace(/\/+$/, '');
    } catch {
      /* ignore */
    }
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://127.0.0.1:8088';
    }
  }
  return 'https://apibuild.dillonmay.com/auth';
}

function loadStoredSession(): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DILLY_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (parsed && parsed.token && parsed.user && parsed.user.username) {
      return {
        serverUrl: (parsed.serverUrl || resolveDefaultAuthUrl()).replace(/\/+$/, ''),
        token: parsed.token,
        user: parsed.user,
        deviceName: parsed.deviceName || detectDeviceName(),
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function saveStoredSession(session: StoredSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      localStorage.removeItem(DILLY_SESSION_KEY);
    } else {
      localStorage.setItem(DILLY_SESSION_KEY, JSON.stringify(session));
      localStorage.setItem(DILLY_AUTH_URL_KEY, session.serverUrl);
    }
  } catch {
    /* ignore */
  }
}

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

interface AuthStore {
  modalOpen: boolean;
  serverUrl: string;
  token: string | null;
  user: DillyUser | null;
  devices: DillyDevice[];
  saves: DillySaveMeta[];
  games: DillyGameSupport[];
  deviceName: string;
  busy: boolean;
  error: string | null;
  syncState: SyncState;
  lastSyncedAt: number | null;
  lastRevision: number | null;
  lastSyncedDevice: string | null;

  setModalOpen: (open: boolean) => void;
  setServerUrl: (url: string) => void;
  clearError: () => void;
  initAuth: () => Promise<void>;
  register: (
    username: string,
    password: string,
    displayName?: string,
    email?: string,
  ) => Promise<boolean>;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<boolean>;
  updateProfile: (patch: {
    displayName?: string;
    email?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<boolean>;
  revokeDevice: (deviceId: string) => Promise<boolean>;
  pushCloudSave: (silent?: boolean) => Promise<boolean>;
  pullCloudSave: (silent?: boolean) => Promise<'loaded' | 'empty' | 'error'>;
}

let autoSyncTimer: number | null = null;

function buildSaveSummary(game: SaveFile) {
  const mods = computeGlobalModifiers(game);
  return {
    companyName: game.corporate.formed ? game.corporate.companyName : 'Startup Venture',
    cash: formatMoney(game.cash),
    revPerSec: formatRate(getTotalRevenuePerSec(game, mods)),
    valuation: formatMoney(getEmpireValuation(game, mods)),
    empirePoints: D(game.empirePoints).toFixed(0),
    prestigeCount: game.prestigeCount,
    savedAt: Date.now(),
  };
}

function isStarterFreshState(game: SaveFile): boolean {
  return (
    game.totalClicks === 0 &&
    game.totalUnitsBought === 0 &&
    game.prestigeCount === 0 &&
    D(game.lifetimeEarnings).lte(25)
  );
}

async function applyCloudPayloadToGameStore(
  payload: unknown,
  revision: number,
  fromDevice: string,
  silent: boolean,
): Promise<boolean> {
  const now = Date.now();
  const clean = migrateAndSanitizeSave(payload, now);
  if (!clean) return false;

  const elapsedSec = Math.max(0, (now - clean.savedAt) / 1000);
  let offlineReport: OfflineReport | null = null;
  if (elapsedSec >= 15) {
    const mods = computeGlobalModifiers(clean);
    const effectiveSec = Math.min(elapsedSec, mods.offlineMaxHours * 3600);
    const res = simulateElapsed(clean, effectiveSec, now, {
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
  clean.savedAt = now;

  useGameStore.setState({
    game: clean,
    offlineReport: offlineReport ?? useGameStore.getState().offlineReport,
    lastSavedAt: now,
  });
  await saveGameState(clean);

  if (!silent) {
    useGameStore
      .getState()
      .pushNotification(
        'Cloud Empire Loaded',
        `Synced revision #${revision} from ${fromDevice || 'another device'}.`,
        'emerald',
      );
  }
  return true;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  modalOpen: false,
  serverUrl: resolveDefaultAuthUrl(),
  token: null,
  user: null,
  devices: [],
  saves: [],
  games: FALLBACK_GAMES,
  deviceName: detectDeviceName(),
  busy: false,
  error: null,
  syncState: 'idle',
  lastSyncedAt: null,
  lastRevision: null,
  lastSyncedDevice: null,

  setModalOpen: (open) => set({ modalOpen: open, error: null }),

  setServerUrl: (url) => {
    const clean = url.trim().replace(/\/+$/, '');
    if (!clean) return;
    try {
      localStorage.setItem(DILLY_AUTH_URL_KEY, clean);
    } catch {
      /* ignore */
    }
    const { token, user, deviceName } = get();
    if (token && user) {
      saveStoredSession({ serverUrl: clean, token, user, deviceName });
    }
    set({ serverUrl: clean });
  },

  clearError: () => set({ error: null }),

  initAuth: async () => {
    const queryAuth =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('auth')
        : null;
    const stored = loadStoredSession();
    const initialUrl =
      queryAuth && /^https?:\/\//i.test(queryAuth.trim())
        ? queryAuth.trim().replace(/\/+$/, '')
        : stored?.serverUrl || resolveDefaultAuthUrl();

    set({
      serverUrl: initialUrl,
      token: stored?.token ?? null,
      user: stored?.user ?? null,
      deviceName: stored?.deviceName || detectDeviceName(),
    });

    if (autoSyncTimer) window.clearInterval(autoSyncTimer);
    autoSyncTimer = window.setInterval(() => {
      const st = get();
      if (st.token && st.user && !st.busy) {
        void st.pushCloudSave(true);
      }
    }, 20000);

    if (stored?.token) {
      const ok = await get().refreshProfile();
      if (ok) {
        // Auto-pull cloud save if it's newer than local or local is a clean starter state
        try {
          const res = await fetch(`${get().serverUrl}/api/saves/${GAME_ID}`, {
            headers: { Authorization: `Bearer ${get().token}` },
          });
          if (res.ok) {
            const data = await res.json();
            if (data.exists === false) {
              await get().pushCloudSave(true);
            } else {
              const localGame = useGameStore.getState().game;
              const cloudSavedAt = Number(data?.payload?.savedAt || 0);
              const cloudIsNewer =
                isStarterFreshState(localGame) || cloudSavedAt > (localGame.savedAt || 0) + 1500;
              set({
                lastRevision: data.revision ?? null,
                lastSyncedDevice: data.updatedByDevice ?? null,
                lastSyncedAt: data.updatedAt ? Date.parse(data.updatedAt) : Date.now(),
                syncState: 'synced',
              });
              if (cloudIsNewer && data.payload) {
                await applyCloudPayloadToGameStore(
                  data.payload,
                  Number(data.revision || 1),
                  String(data.updatedByDevice || 'Cloud'),
                  false,
                );
              }
            }
          } else if (res.status === 404) {
            await get().pushCloudSave(true);
          }
        } catch {
          set({ syncState: 'offline' });
        }
      }
    }
  },

  register: async (username, password, displayName, email) => {
    set({ busy: true, error: null });
    const { serverUrl, deviceName } = get();
    try {
      const res = await fetch(`${serverUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Device-Name': deviceName },
        body: JSON.stringify({
          username: username.trim(),
          password,
          displayName: displayName?.trim() || undefined,
          email: email?.trim() || undefined,
          deviceName,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        set({ busy: false, error: data.error || `Registration failed (HTTP ${res.status})` });
        return false;
      }

      const session: StoredSession = {
        serverUrl,
        token: data.token,
        user: data.user,
        deviceName,
      };
      saveStoredSession(session);
      set({
        busy: false,
        error: null,
        token: data.token,
        user: data.user,
        devices: Array.isArray(data.devices) ? data.devices : [],
        saves: Array.isArray(data.saves) ? data.saves : [],
        games: Array.isArray(data.games) && data.games.length ? data.games : FALLBACK_GAMES,
      });

      // Sync multiplayer profile display name if still default
      const gs = useGameStore.getState();
      if (gs.game.multiplayerName === 'Founder' && data.user?.displayName) {
        gs.setMultiplayerProfile(data.user.displayName, gs.game.multiplayerServerUrl);
      }

      // Immediately upload current Empire Tycoon progress to Spring Boot cloud!
      await get().pushCloudSave(true);
      useGameStore
        .getState()
        .pushNotification(
          'Dilly ID Created!',
          `Signed in as @${data.user.username}. Your Empire is now synced to the cloud.`,
          'emerald',
        );
      return true;
    } catch {
      set({
        busy: false,
        syncState: 'offline',
        error: `Could not reach Spring Boot Auth Server at ${serverUrl}. Check the server URL in Advanced Settings.`,
      });
      return false;
    }
  },

  login: async (username, password) => {
    set({ busy: true, error: null });
    const { serverUrl, deviceName } = get();
    try {
      const res = await fetch(`${serverUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Device-Name': deviceName },
        body: JSON.stringify({ username: username.trim(), password, deviceName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        set({ busy: false, error: data.error || `Sign in failed (HTTP ${res.status})` });
        return false;
      }

      const session: StoredSession = {
        serverUrl,
        token: data.token,
        user: data.user,
        deviceName,
      };
      saveStoredSession(session);
      set({
        busy: false,
        error: null,
        token: data.token,
        user: data.user,
        devices: Array.isArray(data.devices) ? data.devices : [],
        saves: Array.isArray(data.saves) ? data.saves : [],
        games: Array.isArray(data.games) && data.games.length ? data.games : FALLBACK_GAMES,
      });

      // Automatically pull cloud Empire Tycoon save if one exists; else push current local save
      const pullRes = await get().pullCloudSave(false);
      if (pullRes === 'empty') {
        await get().pushCloudSave(true);
        useGameStore
          .getState()
          .pushNotification(
            `Welcome back, ${data.user.displayName}!`,
            'Local Empire uploaded as your initial cloud save.',
            'emerald',
          );
      }
      return true;
    } catch {
      set({
        busy: false,
        syncState: 'offline',
        error: `Could not reach Spring Boot Auth Server at ${serverUrl}.`,
      });
      return false;
    }
  },

  logout: async () => {
    const { serverUrl, token } = get();
    if (token) {
      try {
        await fetch(`${serverUrl}/api/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        /* ignore network errors on logout */
      }
    }
    saveStoredSession(null);
    set({
      token: null,
      user: null,
      devices: [],
      saves: [],
      syncState: 'idle',
      lastSyncedAt: null,
      lastRevision: null,
      lastSyncedDevice: null,
      error: null,
    });
    useGameStore
      .getState()
      .pushNotification('Signed Out', 'Dilly ID disconnected from this device.', 'amber');
  },

  refreshProfile: async () => {
    const { serverUrl, token, deviceName } = get();
    if (!token) return false;
    try {
      const res = await fetch(`${serverUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        saveStoredSession(null);
        set({ token: null, user: null, devices: [], saves: [], syncState: 'idle' });
        return false;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return false;
      saveStoredSession({ serverUrl, token, user: data.user, deviceName });
      set({
        user: data.user,
        devices: Array.isArray(data.devices) ? data.devices : [],
        saves: Array.isArray(data.saves) ? data.saves : [],
        games: Array.isArray(data.games) && data.games.length ? data.games : FALLBACK_GAMES,
      });
      return true;
    } catch {
      set({ syncState: 'offline' });
      return false;
    }
  },

  updateProfile: async (patch) => {
    const { serverUrl, token, deviceName } = get();
    if (!token) return false;
    set({ busy: true, error: null });
    try {
      const res = await fetch(`${serverUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        set({ busy: false, error: data.error || 'Could not update profile.' });
        return false;
      }
      saveStoredSession({ serverUrl, token, user: data.user, deviceName });
      set({
        busy: false,
        user: data.user,
        devices: Array.isArray(data.devices) ? data.devices : get().devices,
      });
      useGameStore
        .getState()
        .pushNotification('Profile Updated', `Display name: ${data.user.displayName}`, 'emerald');
      return true;
    } catch {
      set({ busy: false, error: 'Failed to reach auth server.' });
      return false;
    }
  },

  revokeDevice: async (deviceId) => {
    const { serverUrl, token } = get();
    if (!token) return false;
    try {
      const res = await fetch(`${serverUrl}/api/auth/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return false;
      await get().refreshProfile();
      useGameStore
        .getState()
        .pushNotification('Device Revoked', 'That device has been signed out remotely.', 'amber');
      return true;
    } catch {
      return false;
    }
  },

  pushCloudSave: async (silent = false) => {
    const { serverUrl, token, deviceName } = get();
    if (!token) return false;
    set({ syncState: 'syncing' });
    try {
      const game = { ...useGameStore.getState().game, savedAt: Date.now() };
      const res = await fetch(`${serverUrl}/api/saves/${GAME_ID}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Device-Name': deviceName,
        },
        body: JSON.stringify({
          payload: game,
          summary: buildSaveSummary(game),
          deviceName,
        }),
      });
      if (res.status === 401) {
        saveStoredSession(null);
        set({ token: null, user: null, syncState: 'idle' });
        return false;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        set({ syncState: 'error', error: data.error || 'Cloud upload failed.' });
        return false;
      }
      set({
        syncState: 'synced',
        lastSyncedAt: Date.now(),
        lastRevision: Number(data.revision || 1),
        lastSyncedDevice: String(data.updatedByDevice || deviceName),
        error: null,
      });
      if (!silent) {
        await get().refreshProfile();
        useGameStore
          .getState()
          .pushNotification(
            'Synced to Cloud',
            `Empire Tycoon revision #${data.revision} backed up to Spring Boot.`,
            'emerald',
          );
      }
      return true;
    } catch {
      set({ syncState: 'offline' });
      return false;
    }
  },

  pullCloudSave: async (silent = false) => {
    const { serverUrl, token } = get();
    if (!token) return 'error';
    set({ syncState: 'syncing' });
    try {
      const res = await fetch(`${serverUrl}/api/saves/${GAME_ID}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 404) {
        set({ syncState: 'idle' });
        return 'empty';
      }
      if (res.status === 401) {
        saveStoredSession(null);
        set({ token: null, user: null, syncState: 'idle' });
        return 'error';
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.exists === false) {
        set({ syncState: 'idle' });
        return 'empty';
      }
      if (!res.ok || !data.ok || !data.payload) {
        set({ syncState: 'error', error: data.error || 'Failed to download cloud save.' });
        return 'error';
      }
      const applied = await applyCloudPayloadToGameStore(
        data.payload,
        Number(data.revision || 1),
        String(data.updatedByDevice || 'Cloud'),
        silent,
      );
      if (!applied) {
        set({ syncState: 'error', error: 'Cloud save format could not be migrated.' });
        return 'error';
      }
      set({
        syncState: 'synced',
        lastSyncedAt: Date.now(),
        lastRevision: Number(data.revision || 1),
        lastSyncedDevice: String(data.updatedByDevice || 'Cloud'),
        error: null,
      });
      return 'loaded';
    } catch {
      set({ syncState: 'offline' });
      return 'error';
    }
  },
}));

declare global {
  interface Window {
    ET_AUTH?: {
      store: typeof useAuthStore;
      open: () => void;
    };
  }
}

if (typeof window !== 'undefined') {
  window.ET_AUTH = {
    store: useAuthStore,
    open: () => useAuthStore.getState().setModalOpen(true),
  };
}
