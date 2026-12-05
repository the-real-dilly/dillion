import type {
  KalshiPosition,
  LongPosition,
  OptionPosition,
  OrderHistoryEntry,
  ShortPosition,
  TraderProfile,
} from '../types';

export const DILLY_SESSION_KEY = 'dilly_id_session_v1';
export const DILLY_AUTH_URL_KEY = 'dilly_id_server_url_v1';
export const DX_GAME_ID = 'dilly-exchange';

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

export interface StoredSession {
  serverUrl: string;
  token: string;
  user: DillyUser;
  deviceName: string;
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

export function loadStoredSession(): StoredSession | null {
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

export function saveStoredSession(session: StoredSession | null): void {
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

export function isFreshDefaultProfile(p: TraderProfile): boolean {
  return (
    Math.abs(p.cash - 100_000) < 0.01 &&
    Object.keys(p.longs).length === 0 &&
    Object.keys(p.shorts).length === 0 &&
    Object.keys(p.ventureHoldings).length === 0 &&
    p.kalshiBets.length === 0 &&
    p.kalshiWins === 0 &&
    p.kalshiLosses === 0 &&
    Math.abs(p.realizedPnl) < 0.01
  );
}

export function sanitizeCloudTraderProfile(
  raw: unknown,
  fallback: TraderProfile,
): TraderProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<TraderProfile>;
  const longs: Record<string, LongPosition> = {};
  if (src.longs && typeof src.longs === 'object') {
    for (const [k, v] of Object.entries(src.longs)) {
      if (v && Number.isFinite(v.shares) && v.shares > 0 && Number.isFinite(v.avgCost)) {
        longs[k] = { shares: v.shares, avgCost: v.avgCost };
      }
    }
  }
  const shorts: Record<string, ShortPosition> = {};
  if (src.shorts && typeof src.shorts === 'object') {
    for (const [k, v] of Object.entries(src.shorts)) {
      if (v && Number.isFinite(v.shares) && v.shares > 0 && Number.isFinite(v.entryPrice)) {
        shorts[k] = {
          shares: v.shares,
          entryPrice: v.entryPrice,
          collateral: Number.isFinite(v.collateral) ? v.collateral : 0,
          leverage: Number.isFinite(v.leverage) ? v.leverage : 1,
        };
      }
    }
  }
  const ventureHoldings: Record<string, LongPosition> = {};
  if (src.ventureHoldings && typeof src.ventureHoldings === 'object') {
    for (const [k, v] of Object.entries(src.ventureHoldings)) {
      if (v && Number.isFinite(v.shares) && v.shares > 0 && Number.isFinite(v.avgCost)) {
        ventureHoldings[k] = { shares: v.shares, avgCost: v.avgCost };
      }
    }
  }
  const kalshiBets: KalshiPosition[] = Array.isArray(src.kalshiBets)
    ? src.kalshiBets.filter(
        (b): b is KalshiPosition =>
          !!b && typeof b.id === 'string' && Number.isFinite(b.contracts) && b.contracts > 0,
      )
    : [];
  const options: OptionPosition[] = Array.isArray(src.options)
    ? src.options.filter(
        (o): o is OptionPosition =>
          !!o &&
          typeof o.id === 'string' &&
          typeof o.ticker === 'string' &&
          (o.type === 'CALL' || o.type === 'PUT') &&
          Number.isFinite(o.contracts) &&
          o.contracts > 0,
      )
    : [];
  const orderHistory: OrderHistoryEntry[] = Array.isArray(src.orderHistory)
    ? src.orderHistory
        .filter((e): e is OrderHistoryEntry => !!e && typeof e.id === 'string' && typeof e.ticker === 'string')
        .slice(0, 80)
    : [];

  return {
    name: typeof src.name === 'string' && src.name.trim() ? src.name.slice(0, 32) : fallback.name,
    cash: typeof src.cash === 'number' && Number.isFinite(src.cash) ? Math.max(0, src.cash) : fallback.cash,
    longs,
    shorts,
    options,
    orderHistory,
    ventureHoldings,
    kalshiBets,
    realizedPnl: typeof src.realizedPnl === 'number' && Number.isFinite(src.realizedPnl) ? src.realizedPnl : 0,
    kalshiWins: typeof src.kalshiWins === 'number' && Number.isFinite(src.kalshiWins) ? Math.max(0, Math.floor(src.kalshiWins)) : 0,
    kalshiLosses: typeof src.kalshiLosses === 'number' && Number.isFinite(src.kalshiLosses) ? Math.max(0, Math.floor(src.kalshiLosses)) : 0,
    dividendsEarned: typeof src.dividendsEarned === 'number' && Number.isFinite(src.dividendsEarned) ? Math.max(0, src.dividendsEarned) : 0,
    serverUrl: fallback.serverUrl,
    muted: typeof src.muted === 'boolean' ? src.muted : fallback.muted,
  };
}

export interface AuthResponsePayload {
  ok?: boolean;
  error?: string;
  token?: string;
  user?: DillyUser;
  devices?: DillyDevice[];
  saves?: DillySaveMeta[];
  games?: DillyGameSupport[];
}

export async function apiAuthPost(
  serverUrl: string,
  path: '/api/auth/register' | '/api/auth/login',
  body: Record<string, unknown>,
  deviceName: string,
): Promise<{ status: number; data: AuthResponsePayload }> {
  const res = await fetch(`${serverUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Name': deviceName },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as AuthResponsePayload;
  return { status: res.status, data };
}

export async function apiAuthMe(
  serverUrl: string,
  token: string,
): Promise<{ status: number; data: AuthResponsePayload }> {
  const res = await fetch(`${serverUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => ({}))) as AuthResponsePayload;
  return { status: res.status, data };
}

export async function apiAuthUpdateProfile(
  serverUrl: string,
  token: string,
  patch: { displayName?: string; email?: string },
): Promise<{ status: number; data: AuthResponsePayload }> {
  const res = await fetch(`${serverUrl}/api/auth/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(patch),
  });
  const data = (await res.json().catch(() => ({}))) as AuthResponsePayload;
  return { status: res.status, data };
}

export async function apiAuthLogout(serverUrl: string, token: string): Promise<void> {
  await fetch(`${serverUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
}

export async function apiAuthRevokeDevice(
  serverUrl: string,
  token: string,
  deviceId: string,
): Promise<boolean> {
  const res = await fetch(`${serverUrl}/api/auth/devices/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}

export interface CloudSaveGetPayload {
  ok?: boolean;
  exists?: boolean;
  error?: string;
  revision?: number;
  updatedAt?: string;
  updatedByDevice?: string;
  payload?: Record<string, unknown>;
}

export async function apiGetDxSave(
  serverUrl: string,
  token: string,
): Promise<{ status: number; data: CloudSaveGetPayload }> {
  const res = await fetch(`${serverUrl}/api/saves/${DX_GAME_ID}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => ({}))) as CloudSaveGetPayload;
  return { status: res.status, data };
}

export async function apiPutDxSave(
  serverUrl: string,
  token: string,
  deviceName: string,
  profile: TraderProfile,
  summary: Record<string, unknown>,
  baseRevision?: number | null,
): Promise<{ status: number; data: { ok?: boolean; conflict?: boolean; revision?: number; updatedAt?: string; updatedByDevice?: string; error?: string } }> {
  const res = await fetch(`${serverUrl}/api/saves/${DX_GAME_ID}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'X-Device-Name': deviceName,
    },
    body: JSON.stringify({
      payload: { ...profile, savedAt: Date.now() },
      summary,
      deviceName,
      ...(baseRevision ? { baseRevision } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
