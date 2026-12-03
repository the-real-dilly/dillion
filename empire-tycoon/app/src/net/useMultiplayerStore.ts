import { create } from 'zustand';
import { D, formatMoney, formatRate } from '../engine/decimal';
import {
  computeGlobalModifiers,
  getEmpireValuation,
  getTotalRevenuePerSec,
  setLiveSyndicateSynergyPct,
} from '../engine/economy';
import { useGameStore } from '../store/useGameStore';

export type MpStatus = 'disconnected' | 'connecting' | 'connected';

export interface StockQuote {
  ticker: string;
  name: string;
  sector: string;
  price: number;
  changePct: number;
  history: number[];
}

export interface RoomMember {
  id: number;
  name: string;
  suit: string;
  valuationLog: number;
  valuationDisplay: string;
  rpsDisplay: string;
  epTotal: number;
  prestigeCount: number;
  sprintDeltaLog: number;
  sprintDeltaDisplay: string;
}

export interface RoomProject {
  tier: number;
  name: string;
  desc: string;
  epReward: number;
  progress: number;
}

export interface RoomSprint {
  active: boolean;
  remainingSec: number;
  sprintId: number;
}

export interface ChatMessage {
  id: string;
  from: string;
  fromId?: number;
  suit?: string;
  system: boolean;
  text: string;
  ts: number;
}

export interface GlobalLeaderRow {
  name: string;
  suit: string;
  valuationLog: number;
  valuationDisplay: string;
  rpsDisplay: string;
  epTotal: number;
  prestigeCount: number;
}

interface MultiplayerState {
  status: MpStatus;
  transport: 'none' | 'rust' | 'local';
  myId: number | null;
  roomCode: string;
  hostId: number;
  onlineTotal: number;
  synergyPct: number;
  pingMs: number | null;
  error: string | null;
  members: RoomMember[];
  project: RoomProject;
  sprint: RoomSprint;
  sprintStartLifetime: string | null;
  lastSprintWinner: { name: string; earned: string; epReward: number } | null;
  stocks: StockQuote[];
  leaderboard: GlobalLeaderRow[];
  leaderboardLoading: boolean;
  leaderboardUpdatedAt: number | null;
  chat: ChatMessage[];

  connectRust: (url?: string) => void;
  connectLocalTabs: () => void;
  disconnect: () => void;
  fetchLiveLeaderboard: (urlOverride?: string) => Promise<void>;
  joinGlobal: () => void;
  createRoom: () => void;
  joinRoom: (code: string) => void;
  sendChat: (text: string) => void;
  sendCashGift: (targetId: number, pct?: number) => boolean;
  triggerBullBoost: () => boolean;
  contributeProject: () => boolean;
  startSprint: (durationSec?: number) => void;
  tradeStock: (ticker: string, action: 'buy' | 'sell', shares: number) => boolean;
  syncNow: () => void;
}

const DEFAULT_STOCKS: StockQuote[] = [
  { ticker: 'LMON', name: 'Lemonade Global Corp', sector: 'Consumer', price: 42.5, changePct: 0, history: [42.5, 42.5] },
  { ticker: 'DILL', name: 'Dilly Venture Holdings', sector: 'Conglomerate', price: 128.0, changePct: 0, history: [128, 128] },
  { ticker: 'ORBT', name: 'Orbital Transit Co.', sector: 'Aerospace', price: 310.0, changePct: 0, history: [310, 310] },
  { ticker: 'QNTX', name: 'Quantex AI Labs', sector: 'Technology', price: 540.0, changePct: 0, history: [540, 540] },
  { ticker: 'AERO', name: 'Helium-3 Galactic', sector: 'Space Mining', price: 890.0, changePct: 0, history: [890, 890] },
];

let ws: WebSocket | null = null;
let bc: BroadcastChannel | null = null;
let syncTimer: number | null = null;
let pingTimer: number | null = null;
let pingSentAt = 0;
let localClientId = Math.floor(10000 + Math.random() * 89999);
let chatSeq = 1;

function safeLog10(valStr: string): number {
  const d = D(valStr);
  if (d.lte(0)) return 0;
  const n = d.log(10).toNumber();
  return Number.isFinite(n) ? Number(n.toFixed(3)) : 0;
}

function buildStatsPayload() {
  const gs = useGameStore.getState();
  const g = gs.game;
  const mods = computeGlobalModifiers(g);
  const val = getEmpireValuation(g, mods);
  const rps = getTotalRevenuePerSec(g, mods);
  const mp = useMultiplayerStore.getState();

  let sprintDelta = D('0');
  if (mp.sprint.active && mp.sprintStartLifetime) {
    sprintDelta = D(g.lifetimeEarnings).minus(D(mp.sprintStartLifetime));
    if (sprintDelta.lt(0)) sprintDelta = D('0');
  }

  return {
    name: g.multiplayerName || g.corporate.companyName || 'Apex Mogul',
    suit: g.equippedSuitId || '',
    valuationLog: safeLog10(val.toString()),
    valuationDisplay: formatMoney(val),
    rpsDisplay: formatRate(rps),
    epTotal: D(g.totalEmpirePointsEarned).toNumber(),
    prestigeCount: g.prestigeCount,
    sprintDeltaLog: safeLog10(sprintDelta.toString()),
    sprintDeltaDisplay: formatMoney(sprintDelta),
  };
}

function sendWs(payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function clearTimers(): void {
  if (syncTimer !== null) {
    window.clearInterval(syncTimer);
    syncTimer = null;
  }
  if (pingTimer !== null) {
    window.clearInterval(pingTimer);
    pingTimer = null;
  }
}

const CLOUD_TYCOON_WS_URL = 'wss://apibuild.dillonmay.com/tycoon';

function resolveTycoonWsUrl(urlOverride?: string): string {
  if (urlOverride && urlOverride.trim()) return urlOverride.trim();
  if (typeof window !== 'undefined') {
    const qp = new URLSearchParams(window.location.search).get('ws');
    if (qp && (qp.startsWith('ws://') || qp.startsWith('wss://'))) return qp.trim();
  }
  const saved = (useGameStore.getState().game.multiplayerServerUrl || '').trim();
  if (saved && !/^ws:\/\/(localhost|127\.0\.0\.1)/i.test(saved)) {
    return saved;
  }
  return CLOUD_TYCOON_WS_URL;
}

function wsUrlToHttpBase(wsUrl: string): string {
  return wsUrl
    .trim()
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
}

export const useMultiplayerStore = create<MultiplayerState>((set, get) => ({
  status: 'disconnected',
  transport: 'none',
  myId: null,
  roomCode: 'WALLST',
  hostId: 0,
  onlineTotal: 0,
  synergyPct: 0,
  pingMs: null,
  error: null,
  members: [],
  project: {
    tier: 1,
    name: 'Global Fiber Backbone',
    desc: 'Pool capital with Syndicate partners to unlock a 3× Boom + Bonus EP!',
    epReward: 3,
    progress: 0,
  },
  sprint: { active: false, remainingSec: 0, sprintId: 0 },
  sprintStartLifetime: null,
  lastSprintWinner: null,
  stocks: DEFAULT_STOCKS,
  leaderboard: [],
  leaderboardLoading: false,
  leaderboardUpdatedAt: null,
  chat: [],

  fetchLiveLeaderboard: async (urlOverride) => {
    const wsUrl = resolveTycoonWsUrl(urlOverride);
    const httpBase = wsUrlToHttpBase(wsUrl);
    set({ leaderboardLoading: true });
    try {
      const res = await fetch(`${httpBase}/api/leaderboard`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { players?: GlobalLeaderRow[] };
      if (Array.isArray(json.players)) {
        set({
          leaderboard: json.players,
          leaderboardUpdatedAt: Date.now(),
          leaderboardLoading: false,
        });
        return;
      }
      set({ leaderboardLoading: false });
    } catch {
      set({ leaderboardLoading: false });
    }
  },

  disconnect: () => {
    clearTimers();
    if (ws) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      ws = null;
    }
    if (bc) {
      try {
        bc.close();
      } catch {
        /* ignore */
      }
      bc = null;
    }
    setLiveSyndicateSynergyPct(0);
    set({
      status: 'disconnected',
      transport: 'none',
      myId: null,
      synergyPct: 0,
      pingMs: null,
      members: [],
      onlineTotal: 0,
    });
  },

  connectRust: (urlOverride) => {
    get().disconnect();
    const g = useGameStore.getState().game;
    const url = resolveTycoonWsUrl(urlOverride);
    if (urlOverride) {
      useGameStore.getState().setMultiplayerProfile(g.multiplayerName, url);
    }

    set({ status: 'connecting', transport: 'rust', error: null });
    void get().fetchLiveLeaderboard(url);
    try {
      const sock = new WebSocket(url);
      ws = sock;

      sock.onopen = () => {
        set({ status: 'connected', error: null });
        sendWs({ type: 'sync_stats', ...buildStatsPayload() });
        sendWs({ type: 'leaderboard' });
        pingSentAt = performance.now();
        sendWs({ type: 'ping' });

        syncTimer = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            sendWs({ type: 'sync_stats', ...buildStatsPayload() });
          }
        }, 1600);

        pingTimer = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            pingSentAt = performance.now();
            sendWs({ type: 'ping' });
          }
        }, 5000);
      };

      sock.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          switch (msg.type) {
            case 'welcome':
              set({
                myId: Number(msg.id) || null,
                onlineTotal: Number(msg.online) || 1,
                roomCode: msg.room || 'WALLST',
              });
              break;
            case 'pong':
              set({ pingMs: Math.max(1, Math.round(performance.now() - pingSentAt)) });
              break;
            case 'room_created':
            case 'room_joined':
              set({ roomCode: msg.code || 'WALLST', error: null });
              break;
            case 'room_state': {
              const syn = Number(msg.synergyPct) || 0;
              setLiveSyndicateSynergyPct(syn);
              const prevSprint = get().sprint;
              const nextSprint: RoomSprint = msg.sprint || { active: false, remainingSec: 0, sprintId: 0 };
              let sprintStart = get().sprintStartLifetime;
              if (nextSprint.active && (!prevSprint.active || nextSprint.sprintId !== prevSprint.sprintId)) {
                sprintStart = useGameStore.getState().game.lifetimeEarnings;
              } else if (!nextSprint.active) {
                sprintStart = null;
              }
              set({
                roomCode: msg.room || get().roomCode,
                hostId: Number(msg.hostId) || 0,
                onlineTotal: Number(msg.onlineTotal) || 1,
                synergyPct: syn,
                project: msg.project || get().project,
                sprint: nextSprint,
                sprintStartLifetime: sprintStart,
                members: Array.isArray(msg.members) ? msg.members : [],
              });
              break;
            }
            case 'market_tick':
              if (Array.isArray(msg.stocks)) {
                set({ stocks: msg.stocks });
              }
              break;
            case 'leaderboard':
              if (Array.isArray(msg.data?.players)) {
                set({ leaderboard: msg.data.players, leaderboardUpdatedAt: Date.now() });
              }
              break;
            case 'chat_msg':
              set((s) => ({
                chat: [
                  ...s.chat.slice(-45),
                  {
                    id: `m_${chatSeq++}`,
                    from: msg.from || 'SYNDICATE',
                    fromId: msg.fromId,
                    suit: msg.suit,
                    system: !!msg.system,
                    text: msg.text || '',
                    ts: Date.now(),
                  },
                ],
              }));
              break;
            case 'cash_gift_received':
              useGameStore.getState().receiveCashGift(String(msg.amountStr || '0'), msg.from || 'Partner');
              break;
            case 'bull_boost_started':
              useGameStore.getState().applyExternalBoost(
                {
                  id: 'syndicate_bull_market',
                  label: `Syndicate ${msg.mult || 3}× Bull Market`,
                  mult: Number(msg.mult) || 3,
                  speedMult: 1.2,
                  remainingSec: Number(msg.durationSec) || 90,
                  source: 'syndicate',
                },
                `${msg.from || 'Partner'} ignited a Room-Wide ${msg.mult || 3}× Bull Market Surge!`,
              );
              break;
            case 'project_completed': {
              const ep = Number(msg.epReward) || 3;
              const mult = Number(msg.mult) || 3;
              const dur = Number(msg.durationSec) || 180;
              useGameStore.getState().grantBonusEp(ep, `Syndicate completed ${msg.projectName}!`);
              useGameStore.getState().applyExternalBoost(
                {
                  id: 'project_mega_boom',
                  label: `${msg.projectName} ${mult}× Boom`,
                  mult,
                  speedMult: 1.3,
                  remainingSec: dur,
                  source: 'project',
                },
                `${msg.projectName} finished! Everyone gained +${ep} EP & ${mult}× Revenue Boom!`,
              );
              break;
            }
            case 'sprint_started':
              set({
                sprintStartLifetime: useGameStore.getState().game.lifetimeEarnings,
                lastSprintWinner: null,
              });
              useGameStore.getState().pushNotification(
                'Capitalist Sprint LIVE!',
                `${msg.startedBy || 'Host'} launched a ${msg.durationSec}s wealth race — winner claims +5 EP!`,
                'gold',
              );
              break;
            case 'sprint_ended': {
              const wid = Number(msg.winnerId);
              const ep = Number(msg.epReward) || 5;
              set({
                lastSprintWinner: {
                  name: msg.winnerName || 'Winner',
                  earned: msg.earnedDisplay || '$0',
                  epReward: ep,
                },
                sprintStartLifetime: null,
              });
              if (wid && wid === get().myId) {
                useGameStore.getState().grantBonusEp(ep, 'Won the Syndicate Capitalist Sprint!');
              }
              break;
            }
            case 'error':
              set({ error: msg.message || 'Dilly Cloud error' });
              break;
            default:
              break;
          }
        } catch {
          /* ignore malformed frame */
        }
      };

      sock.onerror = () => {
        set({
          error: 'Could not reach Dilly Cloud right now — please try again or use Local Multi-Tab Mode!',
        });
      };

      sock.onclose = () => {
        clearTimers();
        setLiveSyndicateSynergyPct(0);
        set({ status: 'disconnected', synergyPct: 0, pingMs: null });
      };
    } catch {
      set({ status: 'disconnected', error: 'Could not connect to Dilly Cloud.' });
    }
  },

  // Zero-setup Local Multi-Tab BroadcastChannel mode so players can test multiplayer across browser tabs anywhere!
  connectLocalTabs: () => {
    get().disconnect();
    if (typeof BroadcastChannel === 'undefined') {
      set({ error: 'BroadcastChannel not supported in this browser.' });
      return;
    }
    const channel = new BroadcastChannel('empire_tycoon_mp_v1');
    bc = channel;
    const peers = new Map<number, RoomMember & { lastSeen: number }>();

    const publishSelf = () => {
      const stats = buildStatsPayload();
      const selfMember: RoomMember = { id: localClientId, ...stats };
      peers.set(localClientId, { ...selfMember, lastSeen: Date.now() });
      channel.postMessage({ type: 'peer_stats', member: selfMember });
      // Prune stale tabs (>6s)
      const now = Date.now();
      for (const [k, v] of peers.entries()) {
        if (k !== localClientId && now - v.lastSeen > 6000) peers.delete(k);
      }
      const list = Array.from(peers.values()).sort((a, b) => b.valuationLog - a.valuationLog);
      const syn = Math.min(150, Math.max(0, list.length - 1) * 15);
      setLiveSyndicateSynergyPct(syn);
      set({ members: list, onlineTotal: list.length, synergyPct: syn });
    };

    channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'peer_stats' && msg.member) {
        peers.set(msg.member.id, { ...msg.member, lastSeen: Date.now() });
        const list = Array.from(peers.values()).sort((a, b) => b.valuationLog - a.valuationLog);
        const syn = Math.min(150, Math.max(0, list.length - 1) * 15);
        setLiveSyndicateSynergyPct(syn);
        set({ members: list, onlineTotal: list.length, synergyPct: syn });
      } else if (msg.type === 'chat_msg') {
        set((s) => ({ chat: [...s.chat.slice(-45), { ...msg, id: `m_${chatSeq++}`, ts: Date.now() }] }));
      } else if (msg.type === 'cash_gift' && msg.targetId === localClientId) {
        useGameStore.getState().receiveCashGift(msg.amountStr, msg.from);
      } else if (msg.type === 'bull_boost') {
        useGameStore.getState().applyExternalBoost(
          {
            id: 'syndicate_bull_market',
            label: 'Syndicate 3× Bull Market',
            mult: 3,
            speedMult: 1.2,
            remainingSec: 90,
            source: 'syndicate',
          },
          `${msg.from} ignited a Local Syndicate 3× Bull Market!`,
        );
      }
    };

    set({
      status: 'connected',
      transport: 'local',
      myId: localClientId,
      roomCode: 'LOCAL-TABS',
      pingMs: 1,
      error: null,
      chat: [
        {
          id: `m_${chatSeq++}`,
          from: 'LOCAL SYNC',
          system: true,
          text: 'Connected to Local Multi-Tab Syndicate! Open Empire Tycoon in another tab to link up live.',
          ts: Date.now(),
        },
      ],
    });
    publishSelf();
    syncTimer = window.setInterval(publishSelf, 1500);
  },

  joinGlobal: () => {
    if (get().transport === 'rust') {
      sendWs({ type: 'join_global', ...buildStatsPayload() });
    }
  },

  createRoom: () => {
    if (get().transport === 'rust') {
      sendWs({ type: 'create_room', ...buildStatsPayload() });
    }
  },

  joinRoom: (code) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    if (get().transport === 'rust') {
      sendWs({ type: 'join_room', code: clean, ...buildStatsPayload() });
    }
  },

  sendChat: (text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (get().transport === 'rust') {
      sendWs({ type: 'chat', text: trimmed });
    } else if (get().transport === 'local' && bc) {
      const g = useGameStore.getState().game;
      const item = {
        type: 'chat_msg',
        from: g.multiplayerName || 'Apex Mogul',
        suit: g.equippedSuitId || '',
        system: false,
        text: trimmed,
      };
      bc.postMessage(item);
      set((s) => ({ chat: [...s.chat.slice(-45), { ...item, id: `m_${chatSeq++}`, ts: Date.now() }] }));
    }
  },

  sendCashGift: (targetId, pct = 0.1) => {
    const res = useGameStore.getState().spendCashGift(pct);
    if (!res) return false;
    if (get().transport === 'rust') {
      sendWs({ type: 'gift_cash', targetId, ...res });
    } else if (get().transport === 'local' && bc) {
      const g = useGameStore.getState().game;
      bc.postMessage({ type: 'cash_gift', targetId, from: g.multiplayerName, ...res });
    }
    return true;
  },

  triggerBullBoost: () => {
    const ok = useGameStore.getState().spendEpForRoomBoost(2);
    if (!ok) return false;
    if (get().transport === 'rust') {
      sendWs({ type: 'trigger_bull_boost', mult: 3, durationSec: 90 });
    } else if (get().transport === 'local' && bc) {
      const g = useGameStore.getState().game;
      bc.postMessage({ type: 'bull_boost', from: g.multiplayerName });
      useGameStore.getState().applyExternalBoost(
        {
          id: 'syndicate_bull_market',
          label: 'Syndicate 3× Bull Market',
          mult: 3,
          speedMult: 1.2,
          remainingSec: 90,
          source: 'syndicate',
        },
        'You ignited a Local Syndicate 3× Bull Market!',
      );
    }
    return true;
  },

  contributeProject: () => {
    const ok = useGameStore.getState().spendCashForProject();
    if (!ok) return false;
    if (get().transport === 'rust') {
      sendWs({ type: 'contribute_project', amountPct: 20 });
    }
    return true;
  },

  startSprint: (durationSec = 120) => {
    if (get().transport === 'rust') {
      sendWs({ type: 'start_sprint', durationSec });
    }
  },

  tradeStock: (ticker, action, shares) => {
    const quote = get().stocks.find((s) => s.ticker === ticker);
    if (!quote) return false;
    const ok =
      action === 'buy'
        ? useGameStore.getState().buyStockShares(ticker, quote.price, shares)
        : useGameStore.getState().sellStockShares(ticker, quote.price, shares);
    if (!ok) return false;
    if (get().transport === 'rust') {
      sendWs({ type: 'trade_stock', ticker, action, shares });
    }
    return true;
  },

  syncNow: () => {
    if (get().transport === 'rust') {
      sendWs({ type: 'sync_stats', ...buildStatsPayload() });
    }
  },
}));

// Expose multiplayer test handle cleanly on window.ET_MP
if (typeof window !== 'undefined') {
  (window as unknown as { ET_MP: typeof useMultiplayerStore }).ET_MP = useMultiplayerStore;
}
