import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Cloud,
  Flame,
  Globe,
  LineChart,
  Search,
  Send,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { sfx } from './audio/sfx';
import { AccountModal, type DxSyncState } from './components/AccountModal';
import { CandlestickChart, type ChartPriceMarker } from './components/CandlestickChart';
import { MarketOverview } from './components/MarketOverview';
import { OptionsChainPanel } from './components/OptionsChainPanel';
import { PressConferenceBanner } from './components/PressConferenceBanner';
import {
  SchwabAccountStrip,
  SchwabOrderStatusTable,
  SchwabPositionsTable,
  computeSchwabBalances,
} from './components/SchwabPortfolioDock';
import { SchwabTradeTicket, type PendingStockOrder } from './components/SchwabTradeTicket';
import {
  CLOUD_DX_WS_URL,
  LocalExchangeEngine,
  formatUsd,
  getTraderRank,
  loadProfile,
  saveProfile,
} from './engine/localExchange';
import {
  estimateStockIv,
  formatOptionSymbol,
  markOptionPosition,
  priceOptionBlackScholes,
} from './engine/optionsEngine';
import {
  FALLBACK_GAMES,
  apiAuthLogout,
  apiAuthMe,
  apiAuthPost,
  apiAuthRevokeDevice,
  apiAuthUpdateProfile,
  apiGetDxSave,
  apiPutDxSave,
  detectDeviceName,
  isFreshDefaultProfile,
  loadStoredSession,
  resolveDefaultAuthUrl,
  sanitizeCloudTraderProfile,
  saveStoredSession,
  type DillyDevice,
  type DillyGameSupport,
  type DillySaveMeta,
  type DillyUser,
} from './net/authClient';
import type {
  ExchangeSnapshot,
  KalshiPosition,
  OptionAction,
  OptionContract,
  OptionPosition,
  OrderHistoryEntry,
  PendingOptionOrder,
  TraderLeaderRow,
  TraderProfile,
} from './types';

type DxTab = 'overview' | 'stocks' | 'kalshi' | 'ventures' | 'pit';
type SchwabDockTab = 'positions' | 'orders' | 'options' | 'depth';
type OrderMode = 'BUY' | 'SELL' | 'SHORT' | 'COVER';

function resolveInitialRoute(): { tab: DxTab; ticker?: string } {
  if (typeof window === 'undefined') return { tab: 'overview' };
  const params = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  const [seg, arg] = rawHash.split('/');
  const qTicker = params.get('ticker')?.toUpperCase() || (arg ? arg.toUpperCase() : undefined);
  const qView = params.get('view')?.toLowerCase();
  if (qView === 'trade' || seg === 'trade' || seg === 'stocks' || qTicker) {
    return { tab: 'stocks', ticker: qTicker };
  }
  if (seg === 'predictions' || seg === 'dillycast' || seg === 'kalshi') return { tab: 'kalshi' };
  if (seg === 'ipos' || seg === 'listings' || seg === 'ventures') return { tab: 'ventures' };
  if (seg === 'portfolio' || seg === 'floor' || seg === 'pit') return { tab: 'pit' };
  return { tab: 'overview' };
}

const TAB_TO_HASH: Record<DxTab, string> = {
  overview: '#markets',
  stocks: '#trade',
  kalshi: '#predictions',
  ventures: '#ipos',
  pit: '#portfolio',
};

interface ToastMsg {
  id: number;
  title: string;
  body: string;
  tone: 'emerald' | 'gold' | 'rose' | 'sky';
}

interface ChatRow {
  id: number;
  from: string;
  text: string;
}

let toastSeq = 1;
let chatSeq = 1;

export default function App() {
  const [profile, setProfile] = useState<TraderProfile>(() => {
    const p = loadProfile();
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('ws');
      if (q && (q.startsWith('ws://') || q.startsWith('wss://'))) {
        p.serverUrl = q;
      }
    }
    return p;
  });

  const localEngineRef = useRef<LocalExchangeEngine | null>(null);
  if (!localEngineRef.current) {
    localEngineRef.current = new LocalExchangeEngine();
  }

  const initialRoute = useMemo(() => resolveInitialRoute(), []);
  const [snapshot, setSnapshot] = useState<ExchangeSnapshot>(() => localEngineRef.current!.snapshot());
  const [tab, setTabState] = useState<DxTab>(initialRoute.tab);
  const [schwabDockTab, setSchwabDockTab] = useState<SchwabDockTab>('positions');
  const [selectedTicker, setSelectedTicker] = useState<string>(initialRoute.ticker || 'DLAI');
  const [navSearch, setNavSearch] = useState<string>('');
  const [navSearchFocused, setNavSearchFocused] = useState<boolean>(false);
  const [orderMode, setOrderMode] = useState<OrderMode>('BUY');
  const [shareQty, setShareQty] = useState<number>(10);
  const [leverage, setLeverage] = useState<number>(1);
  const [kalshiStake, setKalshiStake] = useState<number>(500);
  const [pendingOrders, setPendingOrders] = useState<PendingStockOrder[]>([]);
  const [pendingOptionOrders, setPendingOptionOrders] = useState<PendingOptionOrder[]>([]);
  const schwabDockRef = useRef<HTMLDivElement | null>(null);

  const setTab = useCallback((next: DxTab) => {
    setTabState(next);
    if (typeof window !== 'undefined') {
      const targetHash = TAB_TO_HASH[next];
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
    }
  }, []);

  useEffect(() => {
    const onHash = () => {
      const r = resolveInitialRoute();
      setTabState(r.tab);
      if (r.ticker) setSelectedTicker(r.ticker);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, []);

  // Live Dilly Cloud WebSocket state (always connects to cloud first)
  const [wsStatus, setWsStatus] = useState<'local' | 'connecting' | 'rust'>('connecting');
  const [wsError, setWsError] = useState<string | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [leaderboard, setLeaderboard] = useState<TraderLeaderRow[]>([]);
  const [chat, setChat] = useState<ChatRow[]>([
    { id: 0, from: 'DX FLOOR', text: 'Welcome to Dilly Exchange! #1 $DLAI Dilly AI, #2 $DLYG Dilly Gaming, #3 $DELI Dilly Deli lead global markets.' },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  // Dilly ID Multi-Device Account & Spring Boot Cloud Save State
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [authServerUrl, setAuthServerUrl] = useState<string>(() => resolveDefaultAuthUrl());
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<DillyUser | null>(null);
  const [authDevices, setAuthDevices] = useState<DillyDevice[]>([]);
  const [authSaves, setAuthSaves] = useState<DillySaveMeta[]>([]);
  const [authGames, setAuthGames] = useState<DillyGameSupport[]>(FALLBACK_GAMES);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<DxSyncState>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastRevision, setLastRevision] = useState<number | null>(null);
  // last cloud revision this tab loaded or wrote; sent with uploads so an admin edit isn't overwritten
  const lastRevisionRef = useRef<number | null>(null);
  useEffect(() => { lastRevisionRef.current = lastRevision; }, [lastRevision]);
  const pullAfterConflictRef = useRef<(() => Promise<unknown>) | null>(null);
  const [lastSyncedDevice, setLastSyncedDevice] = useState<string | null>(null);
  const deviceNameRef = useRef<string>(detectDeviceName());
  const authServerRef = useRef(authServerUrl);
  const authTokenRef = useRef(authToken);
  const authUserRef = useRef(authUser);
  const skipNextAutoPushRef = useRef(false);

  authServerRef.current = authServerUrl;
  authTokenRef.current = authToken;
  authUserRef.current = authUser;

  const wsRef = useRef<WebSocket | null>(null);
  const wsStatusRef = useRef(wsStatus);
  const profileRef = useRef(profile);
  const snapRef = useRef(snapshot);
  const lastPressIdRef = useRef<string>('');
  const pingSentRef = useRef(0);

  wsStatusRef.current = wsStatus;
  profileRef.current = profile;
  snapRef.current = snapshot;

  useEffect(() => {
    saveProfile(profile);
    sfx.setMuted(profile.muted);
  }, [profile]);

  const pushToast = useCallback((title: string, body: string, tone: ToastMsg['tone'] = 'emerald') => {
    const id = toastSeq++;
    setToasts((prev) => [{ id, title, body, tone }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const settleKalshiOutcome = useCallback(
    (marketId: number, title: string, outcome: 'YES' | 'NO') => {
      let totalPayout = 0;
      let wins = 0;
      let losses = 0;

      setProfile((prev) => {
        const remaining: KalshiPosition[] = [];
        for (const bet of prev.kalshiBets) {
          if (bet.marketId === marketId) {
            if (bet.side === outcome) {
              totalPayout += bet.contracts * 1.0; // Kalshi pays $1.00 per winning contract!
              wins += 1;
            } else {
              losses += 1;
            }
          } else {
            remaining.push(bet);
          }
        }
        if (wins === 0 && losses === 0) return prev;
        const profitDelta = totalPayout;
        return {
          ...prev,
          cash: prev.cash + profitDelta,
          realizedPnl: prev.realizedPnl + totalPayout,
          kalshiWins: prev.kalshiWins + wins,
          kalshiLosses: prev.kalshiLosses + losses,
          kalshiBets: remaining,
        };
      });

      if (wins > 0) {
        sfx.winPayout();
        pushToast(
          `DillyCast Settled ${outcome}!`,
          `WON ${formatUsd(totalPayout)} on "${title}"`,
          'gold',
        );
      } else if (losses > 0) {
        pushToast(`DillyCast Settled ${outcome}`, `Position expired on "${title}"`, 'rose');
      }
    },
    [pushToast],
  );

  const payQuarterlyDividends = useCallback(
    (stocks: ExchangeSnapshot['stocks']) => {
      const p = profileRef.current;
      let divTotal = 0;
      for (const st of stocks) {
        const pos = p.longs[st.ticker];
        if (pos && pos.shares > 0) {
          divTotal += pos.shares * st.price * st.dividendYield;
        }
      }
      if (divTotal >= 1) {
        setProfile((prev) => ({
          ...prev,
          cash: prev.cash + divTotal,
          dividendsEarned: prev.dividendsEarned + divTotal,
        }));
        sfx.winPayout();
        pushToast('Quarterly Dividends Paid!', `+${formatUsd(divTotal)} deposited from your stock holdings`, 'emerald');
      }
    },
    [pushToast],
  );

  const computeNetWorth = useCallback((p: TraderProfile, snap: ExchangeSnapshot): number => {
    let nw = p.cash;
    for (const st of snap.stocks) {
      const lng = p.longs[st.ticker];
      if (lng && lng.shares > 0) nw += lng.shares * st.price;
      const sh = p.shorts[st.ticker];
      if (sh && sh.shares > 0) {
        const pnl = (sh.entryPrice - st.price) * sh.shares * sh.leverage;
        nw += Math.max(0, sh.collateral + pnl);
      }
    }
    for (const v of snap.ventures) {
      const vh = p.ventureHoldings[v.id];
      if (vh && vh.shares > 0) nw += vh.shares * v.sharePrice;
    }
    for (const kb of p.kalshiBets) {
      const m = snap.predictions.find((x) => x.id === kb.marketId);
      const px = m ? (kb.side === 'YES' ? m.yesPrice : m.noPrice) : kb.entryPrice;
      nw += kb.contracts * px;
    }
    for (const opt of p.options || []) {
      const st = snap.stocks.find((s) => s.ticker === opt.ticker);
      nw += markOptionPosition(opt, st).marketValue;
    }
    return nw;
  }, []);

  const netWorth = useMemo(() => computeNetWorth(profile, snapshot), [profile, snapshot, computeNetWorth]);
  const rank = useMemo(() => getTraderRank(netWorth), [netWorth]);

  const manualLocalRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const disconnectRust = useCallback(() => {
    manualLocalRef.current = true;
    clearReconnectTimer();
    if (wsRef.current) {
      const old = wsRef.current;
      wsRef.current = null;
      try {
        old.close();
      } catch {
        /* ignore */
      }
    }
    setWsStatus('local');
    setPingMs(null);
  }, [clearReconnectTimer]);

  const connectRust = useCallback(
    (urlOverride?: string) => {
      manualLocalRef.current = false;
      clearReconnectTimer();
      if (wsRef.current) {
        const old = wsRef.current;
        wsRef.current = null;
        try {
          old.close();
        } catch {
          /* ignore */
        }
      }
      const target = (urlOverride || profileRef.current.serverUrl || CLOUD_DX_WS_URL).trim();
      if (urlOverride) {
        setProfile((p) => ({ ...p, serverUrl: target }));
      }
      setWsStatus('connecting');
      setWsError(null);
      try {
        const ws = new WebSocket(target);
        wsRef.current = ws;

        ws.onopen = () => {
          if (wsRef.current !== ws) return;
          reconnectAttemptRef.current = 0;
          setWsStatus('rust');
          setWsError(null);
          // Clear local-only placeholder leaderboard so only real Dilly Cloud traders display
          setLeaderboard([]);
          pingSentRef.current = performance.now();
          ws.send(JSON.stringify({ type: 'ping' }));
          const nw = computeNetWorth(profileRef.current, snapRef.current);
          ws.send(
            JSON.stringify({
              type: 'sync_trader',
              name: profileRef.current.name,
              netWorth: nw,
              rankTitle: getTraderRank(nw).title,
            }),
          );
          pushToast('Dilly Cloud Connected!', 'Live order-driven market streaming via Dilly Cloud', 'sky');
        };

        ws.onmessage = (ev) => {
          if (wsRef.current !== ws) return;
          try {
            const msg = JSON.parse(String(ev.data));
            switch (msg.type) {
              case 'pong':
                setPingMs(Math.max(1, Math.round(performance.now() - pingSentRef.current)));
                break;
              case 'exchange_tick': {
                const nextSnap: ExchangeSnapshot = {
                  tick: msg.tick,
                  online: msg.online,
                  marketHalted: !!msg.marketHalted,
                  volatilityScale: Number(msg.volatilityScale) || 1,
                  nextPressIn: msg.nextPressIn,
                  press: msg.press ?? null,
                  stocks: Array.isArray(msg.stocks) ? msg.stocks : [],
                  ventures: Array.isArray(msg.ventures) ? msg.ventures : [],
                  predictions: Array.isArray(msg.predictions) ? msg.predictions : [],
                  tape: Array.isArray(msg.tape) ? msg.tape : [],
                  restingOrders: Array.isArray(msg.restingOrders) ? msg.restingOrders : [],
                };
                if (nextSnap.press) {
                  const key = `${nextSnap.press.id}:${nextSnap.press.phase}`;
                  if (key !== lastPressIdRef.current) {
                    lastPressIdRef.current = key;
                    sfx.breakingNews();
                  }
                }
                setSnapshot(nextSnap);
                break;
              }
              case 'kalshi_settled':
                settleKalshiOutcome(
                  Number(msg.marketId),
                  String(msg.title || 'Event Contract'),
                  msg.outcome === 'YES' ? 'YES' : 'NO',
                );
                break;
              case 'dividend_payout':
                payQuarterlyDividends(snapRef.current.stocks);
                break;
              case 'leaderboard':
                if (Array.isArray(msg.data?.traders)) {
                  setLeaderboard(msg.data.traders);
                }
                break;
              case 'chat_msg':
                setChat((prev) => [
                  ...prev.slice(-39),
                  { id: chatSeq++, from: msg.from || 'Trader', text: msg.text || '' },
                ]);
                break;
              default:
                break;
            }
          } catch {
            /* ignore malformed frame */
          }
        };

        ws.onerror = () => {
          if (wsRef.current !== ws) return;
          setWsError('Dilly Cloud is currently offline — running local simulation & retrying automatically.');
        };

        ws.onclose = () => {
          if (wsRef.current !== ws) return;
          wsRef.current = null;
          setWsStatus('local');
          setPingMs(null);
          if (!manualLocalRef.current) {
            const delayMs = Math.min(30_000, 10_000 + reconnectAttemptRef.current * 10_000);
            reconnectAttemptRef.current += 1;
            clearReconnectTimer();
            reconnectTimerRef.current = window.setTimeout(() => {
              if (!manualLocalRef.current && wsStatusRef.current === 'local') {
                connectRust(profileRef.current.serverUrl || CLOUD_DX_WS_URL);
              }
            }, delayMs);
          }
        };
      } catch {
        setWsStatus('local');
        setWsError('Could not connect to Dilly Cloud.');
      }
    },
    [clearReconnectTimer, computeNetWorth, pushToast, settleKalshiOutcome, payQuarterlyDividends],
  );

  // Pull live Global Wall Street Leaderboard directly from Dilly Cloud /api/leaderboard
  const fetchLiveLeaderboard = useCallback(async (urlOverride?: string) => {
    const rawWs = (urlOverride || profileRef.current.serverUrl || CLOUD_DX_WS_URL).trim();
    const httpBase = rawWs
      .replace(/^wss:\/\//i, 'https://')
      .replace(/^ws:\/\//i, 'http://')
      .replace(/\/+$/, '');
    try {
      const res = await fetch(`${httpBase}/api/leaderboard`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { traders?: TraderLeaderRow[] };
      if (Array.isArray(data.traders)) {
        setLeaderboard(data.traders);
      }
    } catch {
      /* ignore when cloud is unreachable */
    }
  }, []);

  // Immediately hydrate live cloud stocks, IPOs, halts & resting order book via GET /api/market
  const fetchLiveMarket = useCallback(async (urlOverride?: string) => {
    const rawWs = (urlOverride || profileRef.current.serverUrl || CLOUD_DX_WS_URL).trim();
    const httpBase = rawWs
      .replace(/^wss:\/\//i, 'https://')
      .replace(/^ws:\/\//i, 'http://')
      .replace(/\/+$/, '');
    try {
      const res = await fetch(`${httpBase}/api/market`, { cache: 'no-store' });
      if (!res.ok) return;
      const msg = (await res.json()) as Partial<ExchangeSnapshot>;
      if (Array.isArray(msg.stocks) && msg.stocks.length > 0) {
        setSnapshot({
          tick: Number(msg.tick) || 0,
          online: Number(msg.online) || 0,
          marketHalted: !!msg.marketHalted,
          volatilityScale: Number(msg.volatilityScale) || 1,
          nextPressIn: Number(msg.nextPressIn) || 0,
          press: msg.press ?? null,
          stocks: msg.stocks,
          ventures: Array.isArray(msg.ventures) ? msg.ventures : [],
          predictions: Array.isArray(msg.predictions) ? msg.predictions : [],
          tape: Array.isArray(msg.tape) ? msg.tape : [],
          restingOrders: Array.isArray(msg.restingOrders) ? msg.restingOrders : [],
        });
      }
    } catch {
      /* ignore when cloud is unreachable */
    }
  }, []);

  // Always connect to Dilly Cloud FIRST on startup (or explicit ?ws= override) + hydrate live market & leaderboard
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('ws');
      if (q && (q.startsWith('ws://') || q.startsWith('wss://'))) {
        connectRust(q);
        void fetchLiveMarket(q);
        void fetchLiveLeaderboard(q);
      } else {
        const target = profileRef.current.serverUrl || CLOUD_DX_WS_URL;
        connectRust(target);
        void fetchLiveMarket(target);
        void fetchLiveLeaderboard(target);
      }
    }
    return () => {
      manualLocalRef.current = true;
      clearReconnectTimer();
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          /* ignore */
        }
        wsRef.current = null;
      }
    };
  }, [connectRust, clearReconnectTimer, fetchLiveMarket, fetchLiveLeaderboard]);

  // Sync verified Dilly ID display name onto trader profile + cloud leaderboard automatically
  useEffect(() => {
    if (!authUser) return;
    const desired = (authUser.displayName || authUser.username || '').trim().slice(0, 26);
    if (desired && profileRef.current.name === 'Dilly Trader') {
      setProfile((p) => ({ ...p, name: desired }));
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      const nw = computeNetWorth(profileRef.current, snapRef.current);
      wsRef.current.send(
        JSON.stringify({
          type: 'sync_trader',
          name: desired || profileRef.current.name,
          netWorth: nw,
          rankTitle: getTraderRank(nw).title,
        }),
      );
    }
  }, [authUser, computeNetWorth]);

  useEffect(() => {
    if (tab !== 'pit') return;
    void fetchLiveLeaderboard();
    const t = window.setInterval(() => {
      void fetchLiveLeaderboard();
    }, 10000);
    return () => window.clearInterval(t);
  }, [tab, fetchLiveLeaderboard]);

  // Local 1Hz simulation tick (runs when NOT connected to live Rust WS) + Cross-Tab Empire Tycoon Bridge!
  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('dilly_exchange_bridge_v1');
      bc.onmessage = (ev) => {
        const msg = ev.data;
        if (msg?.type === 'empire_tycoon_player') {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'register_tycoon_player', ...msg }));
          } else {
            localEngineRef.current?.upsertLiveVenture(msg);
          }
        }
      };
    }

    const timer = window.setInterval(() => {
      if (wsStatusRef.current === 'rust' && wsRef.current?.readyState === WebSocket.OPEN) {
        const nw = computeNetWorth(profileRef.current, snapRef.current);
        if (Math.random() < 0.35) {
          wsRef.current.send(
            JSON.stringify({
              type: 'sync_trader',
              name: profileRef.current.name,
              netWorth: nw,
              rankTitle: getTraderRank(nw).title,
            }),
          );
        }
        return;
      }
      const eng = localEngineRef.current;
      if (!eng) return;
      const res = eng.step();
      const nextSnap = eng.snapshot();
      setSnapshot(nextSnap);
      if (res.pressChanged && nextSnap.press) {
        sfx.breakingNews();
      }
      for (const s of res.settled) {
        settleKalshiOutcome(s.marketId, s.title, s.outcome);
      }
      if (res.dividend) {
        payQuarterlyDividends(nextSnap.stocks);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      bc?.close();
    };
  }, [computeNetWorth, settleKalshiOutcome, payQuarterlyDividends]);

  const sendWsOrLocal = useCallback((wsPayload: Record<string, unknown>, localAction: () => void) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(wsPayload));
    } else {
      localAction();
      if (localEngineRef.current) setSnapshot(localEngineRef.current.snapshot());
    }
  }, []);

  const syncTraderNow = useCallback(() => {
    window.setTimeout(() => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      const nw = computeNetWorth(profileRef.current, snapRef.current);
      wsRef.current.send(
        JSON.stringify({
          type: 'sync_trader',
          name: profileRef.current.name,
          netWorth: nw,
          rankTitle: getTraderRank(nw).title,
        }),
      );
    }, 60);
  }, [computeNetWorth]);

  // Execute Stock Order (BUY / SELL / SHORT / COVER with 1x-5x Margin!)
  const executeStockOrder = useCallback(
    (
      ticker: string,
      mode: OrderMode,
      qty: number,
      lev = 1,
      orderType: OrderHistoryEntry['orderType'] = 'MARKET',
    ): boolean => {
      if (snapRef.current.marketHalted) {
        pushToast('Exchange Circuit Breaker Active', 'Market trading is temporarily halted by Dilly Exchange.', 'rose');
        return false;
      }
      const st = snapRef.current.stocks.find((s) => s.ticker === ticker);
      if (!st || qty <= 0) return false;
      if (st.halted) {
        pushToast(`$${ticker} Trading Halted`, 'Trading on this security is temporarily suspended.', 'rose');
        return false;
      }
      const p = profileRef.current;
      const ordId = `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      if (mode === 'BUY') {
        const cost = st.price * qty;
        if (p.cash < cost) return false;
        const entry: OrderHistoryEntry = {
          id: ordId,
          createdAt: Date.now(),
          assetClass: 'STOCK',
          ticker,
          description: `BUY ${qty} $${ticker}`,
          action: 'BUY',
          orderType,
          qty,
          fillPrice: st.price,
          totalUsd: cost,
          status: 'FILLED',
        };
        setProfile((prev) => {
          const cur = prev.longs[ticker] ?? { shares: 0, avgCost: 0 };
          const totalShares = cur.shares + qty;
          const avgCost = (cur.shares * cur.avgCost + cost) / totalShares;
          return {
            ...prev,
            cash: prev.cash - cost,
            longs: { ...prev.longs, [ticker]: { shares: totalShares, avgCost } },
            orderHistory: [entry, ...(prev.orderHistory || [])].slice(0, 80),
          };
        });
        sfx.fillOrder(true);
        pushToast(`Bought ${qty} $${ticker}`, `Filled @ $${st.price.toFixed(2)} (${formatUsd(cost)})`, 'emerald');
      } else if (mode === 'SELL') {
        const cur = p.longs[ticker];
        if (!cur || cur.shares <= 0) return false;
        const sellQty = Math.min(cur.shares, qty);
        const proceeds = st.price * sellQty;
        const pnl = (st.price - cur.avgCost) * sellQty;
        const entry: OrderHistoryEntry = {
          id: ordId,
          createdAt: Date.now(),
          assetClass: 'STOCK',
          ticker,
          description: `SELL ${sellQty} $${ticker}`,
          action: 'SELL',
          orderType,
          qty: sellQty,
          fillPrice: st.price,
          totalUsd: proceeds,
          status: 'FILLED',
          pnl,
        };
        setProfile((prev) => {
          const nextLongs = { ...prev.longs };
          const rem = (nextLongs[ticker]?.shares || 0) - sellQty;
          if (rem <= 0) delete nextLongs[ticker];
          else nextLongs[ticker] = { shares: rem, avgCost: cur.avgCost };
          return {
            ...prev,
            cash: prev.cash + proceeds,
            realizedPnl: prev.realizedPnl + pnl,
            longs: nextLongs,
            orderHistory: [entry, ...(prev.orderHistory || [])].slice(0, 80),
          };
        });
        sfx.fillOrder(false);
        pushToast(
          `Sold ${sellQty} $${ticker}`,
          `Proceeds ${formatUsd(proceeds)} (${pnl >= 0 ? '+' : ''}${formatUsd(pnl)} P&L)`,
          pnl >= 0 ? 'emerald' : 'rose',
        );
      } else if (mode === 'SHORT') {
        const collateral = (st.price * qty) / Math.max(1, lev);
        if (p.cash < collateral) return false;
        const entry: OrderHistoryEntry = {
          id: ordId,
          createdAt: Date.now(),
          assetClass: 'STOCK',
          ticker,
          description: `SHORT ${qty} $${ticker} (${lev}×)`,
          action: 'SHORT',
          orderType,
          qty,
          fillPrice: st.price,
          totalUsd: collateral,
          status: 'FILLED',
        };
        setProfile((prev) => {
          const prevSh = prev.shorts[ticker];
          const shares = (prevSh?.shares || 0) + qty;
          const totalCol = (prevSh?.collateral || 0) + collateral;
          const entryPrice = prevSh
            ? (prevSh.entryPrice * prevSh.shares + st.price * qty) / shares
            : st.price;
          return {
            ...prev,
            cash: prev.cash - collateral,
            shorts: {
              ...prev.shorts,
              [ticker]: { shares, entryPrice, collateral: totalCol, leverage: lev },
            },
            orderHistory: [entry, ...(prev.orderHistory || [])].slice(0, 80),
          };
        });
        sfx.fillOrder(false);
        pushToast(
          `Shorted ${qty} $${ticker} (${lev}×)`,
          `Margin Posted ${formatUsd(collateral)} @ $${st.price.toFixed(2)}`,
          'rose',
        );
      } else if (mode === 'COVER') {
        const sh = p.shorts[ticker];
        if (!sh || sh.shares <= 0) return false;
        const pnl = (sh.entryPrice - st.price) * sh.shares * sh.leverage;
        const returned = Math.max(0, sh.collateral + pnl);
        const entry: OrderHistoryEntry = {
          id: ordId,
          createdAt: Date.now(),
          assetClass: 'STOCK',
          ticker,
          description: `COVER ${sh.shares} $${ticker}`,
          action: 'COVER',
          orderType,
          qty: sh.shares,
          fillPrice: st.price,
          totalUsd: returned,
          status: 'FILLED',
          pnl,
        };
        setProfile((prev) => {
          const nextShorts = { ...prev.shorts };
          delete nextShorts[ticker];
          return {
            ...prev,
            cash: prev.cash + returned,
            realizedPnl: prev.realizedPnl + pnl,
            shorts: nextShorts,
            orderHistory: [entry, ...(prev.orderHistory || [])].slice(0, 80),
          };
        });
        sfx.fillOrder(true);
        pushToast(
          `Covered $${ticker} Short`,
          `Returned ${formatUsd(returned)} (${pnl >= 0 ? '+' : ''}${formatUsd(pnl)})`,
          pnl >= 0 ? 'emerald' : 'rose',
        );
      }

      sendWsOrLocal(
        { type: 'trade_stock', ticker, side: mode, shares: qty },
        () => localEngineRef.current?.tradeStock(ticker, mode, qty, profileRef.current.name),
      );
      syncTraderNow();
      return true;
    },
    [pushToast, sendWsOrLocal, syncTraderNow],
  );

  // Queue a Limit / Stop / Stop-Limit working order (Schwab Trade Ticket) + broadcast to live Dilly Cloud Level-2 book
  const submitConditionalOrder = useCallback(
    (order: Omit<PendingStockOrder, 'id' | 'createdAt'>): PendingStockOrder => {
      const created: PendingStockOrder = {
        ...order,
        id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      if (snapRef.current.marketHalted) {
        pushToast('Exchange Circuit Breaker Active', 'Cannot queue new orders while market is halted.', 'rose');
        return created;
      }
      const st = snapRef.current.stocks.find((s) => s.ticker === order.ticker);
      if (st?.halted) {
        pushToast(`$${order.ticker} Trading Halted`, 'Cannot queue orders on a halted stock.', 'rose');
        return created;
      }
      setPendingOrders((prev) => [created, ...prev].slice(0, 20));
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'place_limit_order',
            orderId: created.id,
            ticker: created.ticker,
            side: created.action,
            orderType: created.orderType,
            shares: created.shares,
            limitPrice: created.limitPrice ?? null,
            stopPrice: created.stopPrice ?? null,
          }),
        );
      }
      const targetStr =
        order.orderType === 'LIMIT'
          ? `Limit $${(order.limitPrice ?? 0).toFixed(2)}`
          : order.orderType === 'STOP'
            ? `Stop $${(order.stopPrice ?? 0).toFixed(2)}`
            : `Stop $${(order.stopPrice ?? 0).toFixed(2)} / Lmt $${(order.limitPrice ?? 0).toFixed(2)}`;
      pushToast(
        `Open Order Placed (${order.ticker})`,
        `${order.action} ${order.shares} $${order.ticker} · ${targetStr} (${order.timing})`,
        'sky',
      );
      return created;
    },
    [pushToast],
  );

  const cancelPendingOrder = useCallback(
    (orderId: string) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'cancel_limit_order',
            orderId,
          }),
        );
      }
      setPendingOrders((prev) => {
        const target = prev.find((o) => o.id === orderId);
        if (target) {
          const hist: OrderHistoryEntry = {
            id: target.id,
            createdAt: Date.now(),
            assetClass: 'STOCK',
            ticker: target.ticker,
            description: `${target.action} ${target.shares} $${target.ticker}`,
            action: target.action,
            orderType: target.orderType,
            qty: target.shares,
            limitOrStopPrice: target.limitPrice ?? target.stopPrice,
            totalUsd: target.shares * (target.limitPrice ?? target.stopPrice ?? 0),
            status: 'CANCELED',
          };
          setProfile((p) => ({
            ...p,
            orderHistory: [hist, ...(p.orderHistory || [])].slice(0, 80),
          }));
        }
        return prev.filter((o) => o.id !== orderId);
      });
      pushToast('Order Canceled', 'Working open order removed from Dilly Exchange.', 'gold');
    },
    [pushToast],
  );

  // Automatically trigger resting Limit / Stop / Stop-Limit orders when live price hits target
  useEffect(() => {
    if (pendingOrders.length === 0) return;
    const triggered: PendingStockOrder[] = [];
    const remaining: PendingStockOrder[] = [];

    for (const o of pendingOrders) {
      const st = snapshot.stocks.find((s) => s.ticker === o.ticker);
      if (!st) {
        remaining.push(o);
        continue;
      }
      const isBuySide = o.action === 'BUY' || o.action === 'COVER';
      let shouldFire = false;
      if (o.orderType === 'LIMIT' && o.limitPrice != null) {
        shouldFire = isBuySide ? st.price <= o.limitPrice : st.price >= o.limitPrice;
      } else if (o.orderType === 'STOP' && o.stopPrice != null) {
        shouldFire = isBuySide ? st.price >= o.stopPrice : st.price <= o.stopPrice;
      } else if (o.orderType === 'STOP_LIMIT' && o.stopPrice != null && o.limitPrice != null) {
        const stopHit = isBuySide ? st.price >= o.stopPrice : st.price <= o.stopPrice;
        const limitOk = isBuySide ? st.price <= o.limitPrice : st.price >= o.limitPrice;
        shouldFire = stopHit && limitOk;
      }
      if (shouldFire) triggered.push(o);
      else remaining.push(o);
    }

    if (triggered.length > 0) {
      setPendingOrders(remaining);
      for (const o of triggered) {
        executeStockOrder(o.ticker, o.action, o.shares, o.leverage, o.orderType);
      }
    }
  }, [snapshot.stocks, pendingOrders, executeStockOrder]);

  // Execute Option Market / Triggered Limit Order (BTO / STC / STO / BTC)
  const executeOptionOrder = useCallback(
    (
      contract: OptionContract,
      action: OptionAction,
      contracts: number,
      orderType: 'MARKET' | 'LIMIT' = 'MARKET',
      overrideFillPrice?: number,
    ): boolean => {
      if (contracts <= 0) return false;
      if (snapRef.current.marketHalted) {
        pushToast('Exchange Circuit Breaker Active', 'Options trading is halted while the market circuit breaker is active.', 'rose');
        return false;
      }
      const underlying = snapRef.current.stocks.find((s) => s.ticker === contract.ticker);
      if (underlying?.halted) {
        pushToast(`$${contract.ticker} Options Halted`, 'Underlying security trading is temporarily suspended.', 'rose');
        return false;
      }
      const p = profileRef.current;
      const fillPx =
        overrideFillPrice != null && overrideFillPrice > 0
          ? overrideFillPrice
          : action === 'BTO' || action === 'BTC'
            ? contract.ask
            : contract.bid;
      const totalUsd = +(fillPx * contracts * 100).toFixed(2);
      const sym = formatOptionSymbol(contract.ticker, contract.expiryLabel, contract.strike, contract.type);
      const ordId = `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      const relayOptionFlow = () => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'trade_option',
              ticker: contract.ticker,
              optionType: contract.type,
              action,
              contracts,
              delta: contract.delta,
            }),
          );
        }
        syncTraderNow();
      };

      if (action === 'BTO') {
        if (p.cash < totalUsd) return false;
        const hist: OrderHistoryEntry = {
          id: ordId,
          createdAt: Date.now(),
          assetClass: 'OPTION',
          ticker: contract.ticker,
          description: `BTO ${contracts}× ${sym}`,
          action: 'BTO',
          orderType,
          qty: contracts,
          fillPrice: fillPx,
          totalUsd,
          status: 'FILLED',
        };
        setProfile((prev) => {
          const list = [...(prev.options || [])];
          const idx = list.findIndex(
            (o) =>
              o.side === 'LONG' &&
              o.ticker === contract.ticker &&
              o.type === contract.type &&
              Math.abs(o.strike - contract.strike) < 0.01 &&
              o.expiresAt === contract.expiresAt,
          );
          if (idx >= 0) {
            const cur = list[idx];
            const nextQty = cur.contracts + contracts;
            const avgPremium = +((cur.avgPremium * cur.contracts + fillPx * contracts) / nextQty).toFixed(2);
            list[idx] = { ...cur, contracts: nextQty, avgPremium };
          } else {
            const created: OptionPosition = {
              id: `opos_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              contractKey: contract.contractKey,
              ticker: contract.ticker,
              type: contract.type,
              strike: contract.strike,
              expiryId: contract.expiryId,
              expiryLabel: contract.expiryLabel,
              expiresAt: contract.expiresAt,
              side: 'LONG',
              contracts,
              avgPremium: fillPx,
              collateral: 0,
              openedAt: Date.now(),
            };
            list.unshift(created);
          }
          return {
            ...prev,
            cash: +(prev.cash - totalUsd).toFixed(2),
            options: list,
            orderHistory: [hist, ...(prev.orderHistory || [])].slice(0, 80),
          };
        });
        relayOptionFlow();
        sfx.fillOrder(true);
        pushToast(`Bought ${contracts}× ${sym}`, `Filled @ $${fillPx.toFixed(2)} (${formatUsd(totalUsd)})`, 'emerald');
        return true;
      }

      if (action === 'STC') {
        const cur = (p.options || []).find(
          (o) =>
            o.side === 'LONG' &&
            o.ticker === contract.ticker &&
            o.type === contract.type &&
            Math.abs(o.strike - contract.strike) < 0.01 &&
            o.expiresAt === contract.expiresAt,
        );
        if (!cur || cur.contracts < contracts) return false;
        const costBasis = cur.avgPremium * contracts * 100;
        const pnl = +(totalUsd - costBasis).toFixed(2);
        const hist: OrderHistoryEntry = {
          id: ordId,
          createdAt: Date.now(),
          assetClass: 'OPTION',
          ticker: contract.ticker,
          description: `STC ${contracts}× ${sym}`,
          action: 'STC',
          orderType,
          qty: contracts,
          fillPrice: fillPx,
          totalUsd,
          status: 'FILLED',
          pnl,
        };
        setProfile((prev) => {
          const nextOpts = (prev.options || [])
            .map((o) => (o.id === cur.id ? { ...o, contracts: o.contracts - contracts } : o))
            .filter((o) => o.contracts > 0);
          return {
            ...prev,
            cash: +(prev.cash + totalUsd).toFixed(2),
            realizedPnl: +(prev.realizedPnl + pnl).toFixed(2),
            options: nextOpts,
            orderHistory: [hist, ...(prev.orderHistory || [])].slice(0, 80),
          };
        });
        relayOptionFlow();
        sfx.fillOrder(pnl >= 0);
        pushToast(
          `Closed ${contracts}× ${sym}`,
          `Proceeds ${formatUsd(totalUsd)} (${pnl >= 0 ? '+' : ''}${formatUsd(pnl)} P&L)`,
          pnl >= 0 ? 'emerald' : 'rose',
        );
        return true;
      }

      if (action === 'STO') {
        const st = snapRef.current.stocks.find((s) => s.ticker === contract.ticker);
        const spot = st?.price ?? contract.strike;
        const isCovered =
          contract.type === 'CALL' && (p.longs[contract.ticker]?.shares ?? 0) >= contracts * 100;
        const collateral = isCovered
          ? 0
          : contract.type === 'PUT'
            ? +Math.max(0, contract.strike * contracts * 100 * 0.35 - totalUsd).toFixed(2)
            : +Math.max(totalUsd, spot * contracts * 100 * 0.3).toFixed(2);
        if (p.cash < collateral) return false;
        const hist: OrderHistoryEntry = {
          id: ordId,
          createdAt: Date.now(),
          assetClass: 'OPTION',
          ticker: contract.ticker,
          description: `STO ${contracts}× ${sym}${isCovered ? ' (Covered)' : ''}`,
          action: 'STO',
          orderType,
          qty: contracts,
          fillPrice: fillPx,
          totalUsd,
          status: 'FILLED',
        };
        setProfile((prev) => {
          const list = [...(prev.options || [])];
          const idx = list.findIndex(
            (o) =>
              o.side === 'SHORT' &&
              o.ticker === contract.ticker &&
              o.type === contract.type &&
              Math.abs(o.strike - contract.strike) < 0.01 &&
              o.expiresAt === contract.expiresAt,
          );
          if (idx >= 0) {
            const cur = list[idx];
            const nextQty = cur.contracts + contracts;
            const avgPremium = +((cur.avgPremium * cur.contracts + fillPx * contracts) / nextQty).toFixed(2);
            list[idx] = { ...cur, contracts: nextQty, avgPremium, collateral: cur.collateral + collateral };
          } else {
            list.unshift({
              id: `opos_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              contractKey: contract.contractKey,
              ticker: contract.ticker,
              type: contract.type,
              strike: contract.strike,
              expiryId: contract.expiryId,
              expiryLabel: contract.expiryLabel,
              expiresAt: contract.expiresAt,
              side: 'SHORT',
              contracts,
              avgPremium: fillPx,
              collateral,
              openedAt: Date.now(),
            });
          }
          return {
            ...prev,
            cash: +(prev.cash + totalUsd - collateral).toFixed(2),
            options: list,
            orderHistory: [hist, ...(prev.orderHistory || [])].slice(0, 80),
          };
        });
        relayOptionFlow();
        sfx.fillOrder(true);
        pushToast(
          `Sold to Open ${contracts}× ${sym}`,
          `Credit +${formatUsd(totalUsd)}${collateral > 0 ? ` · Margin ${formatUsd(collateral)}` : ' (Covered)'}`,
          'gold',
        );
        return true;
      }

      if (action === 'BTC') {
        const cur = (p.options || []).find(
          (o) =>
            o.side === 'SHORT' &&
            o.ticker === contract.ticker &&
            o.type === contract.type &&
            Math.abs(o.strike - contract.strike) < 0.01 &&
            o.expiresAt === contract.expiresAt,
        );
        if (!cur || cur.contracts < contracts) return false;
        const frac = contracts / cur.contracts;
        const releasedCollateral = +(cur.collateral * frac).toFixed(2);
        if (p.cash + releasedCollateral < totalUsd) return false;
        const creditBasis = cur.avgPremium * contracts * 100;
        const pnl = +(creditBasis - totalUsd).toFixed(2);
        const hist: OrderHistoryEntry = {
          id: ordId,
          createdAt: Date.now(),
          assetClass: 'OPTION',
          ticker: contract.ticker,
          description: `BTC ${contracts}× ${sym}`,
          action: 'BTC',
          orderType,
          qty: contracts,
          fillPrice: fillPx,
          totalUsd,
          status: 'FILLED',
          pnl,
        };
        setProfile((prev) => {
          const nextOpts = (prev.options || [])
            .map((o) =>
              o.id === cur.id
                ? { ...o, contracts: o.contracts - contracts, collateral: +(o.collateral - releasedCollateral).toFixed(2) }
                : o,
            )
            .filter((o) => o.contracts > 0);
          return {
            ...prev,
            cash: +(prev.cash + releasedCollateral - totalUsd).toFixed(2),
            realizedPnl: +(prev.realizedPnl + pnl).toFixed(2),
            options: nextOpts,
            orderHistory: [hist, ...(prev.orderHistory || [])].slice(0, 80),
          };
        });
        relayOptionFlow();
        sfx.fillOrder(pnl >= 0);
        pushToast(
          `Bought to Close ${contracts}× ${sym}`,
          `Cost ${formatUsd(totalUsd)} (${pnl >= 0 ? '+' : ''}${formatUsd(pnl)} P&L)`,
          pnl >= 0 ? 'emerald' : 'rose',
        );
        return true;
      }

      return false;
    },
    [pushToast, syncTraderNow],
  );

  const queueOptionLimitOrder = useCallback(
    (contract: OptionContract, action: OptionAction, contracts: number, limitPrice: number) => {
      const ord: PendingOptionOrder = {
        id: `optord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ticker: contract.ticker,
        contractKey: contract.contractKey,
        type: contract.type,
        strike: contract.strike,
        expiryId: contract.expiryId,
        expiryLabel: contract.expiryLabel,
        expiresAt: contract.expiresAt,
        action,
        contracts,
        limitPrice,
        createdAt: Date.now(),
      };
      setPendingOptionOrders((prev) => [ord, ...prev].slice(0, 20));
      pushToast(
        'Option Limit Order Working',
        `${action} ${contracts}× ${formatOptionSymbol(contract.ticker, contract.expiryLabel, contract.strike, contract.type)} @ $${limitPrice.toFixed(2)}`,
        'sky',
      );
    },
    [pushToast],
  );

  const cancelPendingOptionOrder = useCallback(
    (orderId: string) => {
      setPendingOptionOrders((prev) => {
        const target = prev.find((o) => o.id === orderId);
        if (target) {
          const hist: OrderHistoryEntry = {
            id: target.id,
            createdAt: Date.now(),
            assetClass: 'OPTION',
            ticker: target.ticker,
            description: `${target.action} ${target.contracts}× ${formatOptionSymbol(target.ticker, target.expiryLabel, target.strike, target.type)}`,
            action: target.action,
            orderType: 'LIMIT',
            qty: target.contracts,
            limitOrStopPrice: target.limitPrice,
            totalUsd: target.contracts * 100 * target.limitPrice,
            status: 'CANCELED',
          };
          setProfile((p) => ({
            ...p,
            orderHistory: [hist, ...(p.orderHistory || [])].slice(0, 80),
          }));
        }
        return prev.filter((o) => o.id !== orderId);
      });
      pushToast('Option Order Canceled', 'Working option limit order removed.', 'gold');
    },
    [pushToast],
  );

  const closeOptionPositionById = useCallback(
    (optionId: string) => {
      const pos = (profileRef.current.options || []).find((o) => o.id === optionId);
      if (!pos) return;
      const st = snapRef.current.stocks.find((s) => s.ticker === pos.ticker);
      const m = markOptionPosition(pos, st);
      const synthetic: OptionContract = {
        contractKey: pos.contractKey,
        ticker: pos.ticker,
        type: pos.type,
        strike: pos.strike,
        expiryId: pos.expiryId,
        expiryLabel: pos.expiryLabel,
        expiresAt: pos.expiresAt,
        timeLeftSec: m.timeLeftSec,
        bid: m.bid,
        ask: m.ask,
        mark: m.mark,
        iv: st ? estimateStockIv(st) : 0.45,
        delta: m.delta,
        gamma: 0,
        theta: m.theta,
        vega: 0,
        intrinsic: m.intrinsic,
        extrinsic: Math.max(0, m.mark - m.intrinsic),
        itm: m.itm,
        volume: 0,
        openInterest: 0,
      };
      executeOptionOrder(synthetic, pos.side === 'LONG' ? 'STC' : 'BTC', pos.contracts, 'MARKET');
    },
    [executeOptionOrder],
  );

  const exerciseOptionPositionById = useCallback(
    (optionId: string) => {
      const pos = (profileRef.current.options || []).find((o) => o.id === optionId);
      if (!pos || pos.side !== 'LONG') return;
      const st = snapRef.current.stocks.find((s) => s.ticker === pos.ticker);
      if (!st) return;
      const intrinsic =
        pos.type === 'CALL' ? Math.max(0, st.price - pos.strike) : Math.max(0, pos.strike - st.price);
      if (intrinsic <= 0) {
        pushToast('Cannot Exercise OTM', 'Only In-The-Money options can be exercised.', 'rose');
        return;
      }
      const payout = +(intrinsic * pos.contracts * 100).toFixed(2);
      const costBasis = pos.avgPremium * pos.contracts * 100;
      const pnl = +(payout - costBasis).toFixed(2);
      const sym = formatOptionSymbol(pos.ticker, pos.expiryLabel, pos.strike, pos.type);
      const hist: OrderHistoryEntry = {
        id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
        assetClass: 'OPTION',
        ticker: pos.ticker,
        description: `EXERCISE ${pos.contracts}× ${sym}`,
        action: 'EXERCISE',
        orderType: 'EXERCISE',
        qty: pos.contracts,
        fillPrice: +intrinsic.toFixed(2),
        totalUsd: payout,
        status: 'FILLED',
        pnl,
      };
      setProfile((prev) => ({
        ...prev,
        cash: +(prev.cash + payout).toFixed(2),
        realizedPnl: +(prev.realizedPnl + pnl).toFixed(2),
        options: (prev.options || []).filter((o) => o.id !== optionId),
        orderHistory: [hist, ...(prev.orderHistory || [])].slice(0, 80),
      }));
      sfx.winPayout();
      pushToast(
        `Exercised ${pos.contracts}× ${sym}`,
        `Intrinsic Payout ${formatUsd(payout)} (${pnl >= 0 ? '+' : ''}${formatUsd(pnl)} P&L)`,
        pnl >= 0 ? 'gold' : 'rose',
      );
    },
    [pushToast],
  );

  // Fill working Option Limit orders & auto-settle expired Option Positions
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      const stocks = snapRef.current.stocks;

      // 1. Check working option limit orders
      setPendingOptionOrders((prev) => {
        if (prev.length === 0) return prev;
        const remaining: PendingOptionOrder[] = [];
        for (const o of prev) {
          if (now >= o.expiresAt) {
            const hist: OrderHistoryEntry = {
              id: o.id,
              createdAt: now,
              assetClass: 'OPTION',
              ticker: o.ticker,
              description: `${o.action} ${o.contracts}× ${formatOptionSymbol(o.ticker, o.expiryLabel, o.strike, o.type)}`,
              action: o.action,
              orderType: 'LIMIT',
              qty: o.contracts,
              limitOrStopPrice: o.limitPrice,
              totalUsd: o.contracts * 100 * o.limitPrice,
              status: 'EXPIRED',
            };
            setProfile((p) => ({ ...p, orderHistory: [hist, ...(p.orderHistory || [])].slice(0, 80) }));
            continue;
          }
          const st = stocks.find((s) => s.ticker === o.ticker);
          if (!st) {
            remaining.push(o);
            continue;
          }
          const iv = estimateStockIv(st);
          const priced = priceOptionBlackScholes({
            spot: st.price,
            strike: o.strike,
            timeLeftSec: Math.max(1, Math.round((o.expiresAt - now) / 1000)),
            iv,
            type: o.type,
          });
          const isBuy = o.action === 'BTO' || o.action === 'BTC';
          const hit = isBuy ? priced.ask <= o.limitPrice : priced.bid >= o.limitPrice;
          if (hit) {
            const c: OptionContract = {
              contractKey: o.contractKey,
              ticker: o.ticker,
              type: o.type,
              strike: o.strike,
              expiryId: o.expiryId,
              expiryLabel: o.expiryLabel,
              expiresAt: o.expiresAt,
              timeLeftSec: Math.max(1, Math.round((o.expiresAt - now) / 1000)),
              iv,
              ...priced,
              volume: 0,
              openInterest: 0,
            };
            executeOptionOrder(c, o.action, o.contracts, 'LIMIT', o.limitPrice);
          } else {
            remaining.push(o);
          }
        }
        return remaining;
      });

      // 2. Auto-settle expired option positions
      const curOpts = profileRef.current.options || [];
      const expired = curOpts.filter((o) => now >= o.expiresAt);
      if (expired.length > 0) {
        let cashDelta = 0;
        let pnlDelta = 0;
        const newHist: OrderHistoryEntry[] = [];
        for (const opt of expired) {
          const st = stocks.find((s) => s.ticker === opt.ticker);
          const spot = st?.price ?? opt.strike;
          const intrinsic =
            opt.type === 'CALL' ? Math.max(0, spot - opt.strike) : Math.max(0, opt.strike - spot);
          const sym = formatOptionSymbol(opt.ticker, opt.expiryLabel, opt.strike, opt.type);
          const mult = opt.contracts * 100;
          if (opt.side === 'LONG') {
            const payout = +(intrinsic * mult).toFixed(2);
            const pnl = +(payout - opt.avgPremium * mult).toFixed(2);
            cashDelta += payout;
            pnlDelta += pnl;
            newHist.push({
              id: `exp_${now}_${opt.id.slice(-4)}`,
              createdAt: now,
              assetClass: 'OPTION',
              ticker: opt.ticker,
              description: `${intrinsic > 0 ? 'AUTO-EXERCISE' : 'EXPIRED OTM'} ${opt.contracts}× ${sym}`,
              action: 'EXPIRATION',
              orderType: 'EXPIRATION',
              qty: opt.contracts,
              fillPrice: +intrinsic.toFixed(2),
              totalUsd: payout,
              status: intrinsic > 0 ? 'FILLED' : 'EXPIRED',
              pnl,
            });
            pushToast(
              intrinsic > 0 ? `Option Settled ITM! (${sym})` : `Option Expired OTM (${sym})`,
              intrinsic > 0 ? `Paid ${formatUsd(payout)} intrinsic value` : 'Expired worthless at $0.00',
              intrinsic > 0 ? 'gold' : 'rose',
            );
          } else {
            const assignmentCost = +(intrinsic * mult).toFixed(2);
            const returned = Math.max(0, opt.collateral - assignmentCost);
            const pnl = +(opt.avgPremium * mult - assignmentCost).toFixed(2);
            cashDelta += returned;
            pnlDelta += pnl;
            newHist.push({
              id: `exp_${now}_${opt.id.slice(-4)}`,
              createdAt: now,
              assetClass: 'OPTION',
              ticker: opt.ticker,
              description: `${intrinsic > 0 ? 'ASSIGNED' : 'EXPIRED WORTHLESS'} SHORT ${opt.contracts}× ${sym}`,
              action: 'EXPIRATION',
              orderType: 'EXPIRATION',
              qty: opt.contracts,
              fillPrice: +intrinsic.toFixed(2),
              totalUsd: returned,
              status: 'EXPIRED',
              pnl,
            });
            pushToast(
              intrinsic > 0 ? `Short Option Assigned (${sym})` : `Short Option Expired! (${sym})`,
              intrinsic > 0 ? `Assignment settlement -${formatUsd(assignmentCost)}` : `Kept full premium (+${formatUsd(opt.avgPremium * mult)})`,
              intrinsic > 0 ? 'rose' : 'emerald',
            );
          }
        }
        setProfile((prev) => ({
          ...prev,
          cash: +(prev.cash + cashDelta).toFixed(2),
          realizedPnl: +(prev.realizedPnl + pnlDelta).toFixed(2),
          options: (prev.options || []).filter((o) => now < o.expiresAt),
          orderHistory: [...newHist, ...(prev.orderHistory || [])].slice(0, 80),
        }));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [executeOptionOrder, pushToast]);

  // Place Kalshi Binary YES/NO Prediction Bet ($1.00 payout per winning contract!)
  const placeKalshiBet = useCallback(
    (marketId: number, side: 'YES' | 'NO', stakeUsd: number): boolean => {
      const m = snapRef.current.predictions.find((x) => x.id === marketId);
      if (!m || stakeUsd <= 0 || profileRef.current.cash < stakeUsd) return false;
      const entryPrice = side === 'YES' ? m.yesPrice : m.noPrice;
      const contracts = Math.max(1, Math.floor(stakeUsd / Math.max(0.05, entryPrice)));
      const exactCost = +(contracts * entryPrice).toFixed(2);
      if (profileRef.current.cash < exactCost) return false;

      setProfile((prev) => ({
        ...prev,
        cash: prev.cash - exactCost,
        kalshiBets: [
          {
            id: `kb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            marketId: m.id,
            title: m.title,
            side,
            contracts,
            entryPrice,
            costUsd: exactCost,
          },
          ...prev.kalshiBets,
        ],
      }));
      sfx.fillOrder(side === 'YES');
      pushToast(
        `DillyCast ${side} Contract Bought`,
        `${contracts} ${side} @ ${Math.round(entryPrice * 100)}¢ → Pays ${formatUsd(contracts)} if ${side}!`,
        side === 'YES' ? 'emerald' : 'rose',
      );
      sendWsOrLocal(
        { type: 'bet_kalshi', marketId, side, contracts },
        () => localEngineRef.current?.betKalshi(marketId, side === 'YES', contracts),
      );
      syncTraderNow();
      return true;
    },
    [pushToast, sendWsOrLocal, syncTraderNow],
  );

  // Trade Live Empire Tycoon Player Ventures!
  const tradeVenture = useCallback(
    (ventureId: string, isBuy: boolean, shares: number): boolean => {
      const v = snapRef.current.ventures.find((x) => x.id === ventureId);
      if (!v || shares <= 0) return false;
      const p = profileRef.current;

      if (isBuy) {
        const cost = v.sharePrice * shares;
        if (p.cash < cost) return false;
        setProfile((prev) => {
          const cur = prev.ventureHoldings[ventureId] ?? { shares: 0, avgCost: 0 };
          const total = cur.shares + shares;
          const avgCost = (cur.shares * cur.avgCost + cost) / total;
          return {
            ...prev,
            cash: prev.cash - cost,
            ventureHoldings: { ...prev.ventureHoldings, [ventureId]: { shares: total, avgCost } },
          };
        });
        sfx.fillOrder(true);
        pushToast(`Invested in ${v.companyName}`, `Bought ${shares} $${v.ticker} @ $${v.sharePrice.toFixed(2)}`, 'gold');
      } else {
        const cur = p.ventureHoldings[ventureId];
        if (!cur || cur.shares <= 0) return false;
        const sellQty = Math.min(cur.shares, shares);
        const proceeds = v.sharePrice * sellQty;
        const pnl = (v.sharePrice - cur.avgCost) * sellQty;
        setProfile((prev) => {
          const next = { ...prev.ventureHoldings };
          const rem = (next[ventureId]?.shares || 0) - sellQty;
          if (rem <= 0) delete next[ventureId];
          else next[ventureId] = { shares: rem, avgCost: cur.avgCost };
          return {
            ...prev,
            cash: prev.cash + proceeds,
            realizedPnl: prev.realizedPnl + pnl,
            ventureHoldings: next,
          };
        });
        sfx.fillOrder(false);
        pushToast(`Sold $${v.ticker}`, `Proceeds ${formatUsd(proceeds)} (${pnl >= 0 ? '+' : ''}${formatUsd(pnl)})`, pnl >= 0 ? 'emerald' : 'rose');
      }

      sendWsOrLocal(
        { type: 'trade_venture', ventureId, action: isBuy ? 'buy' : 'sell', shares },
        () => localEngineRef.current?.tradeVenture(ventureId, isBuy, shares, profileRef.current.name),
      );
      syncTraderNow();
      return true;
    },
    [pushToast, sendWsOrLocal, syncTraderNow],
  );

  const triggerPressConf = useCallback(
    (ticker?: string) => {
      sendWsOrLocal(
        { type: 'trigger_press_conf', ...(ticker ? { ticker } : {}) },
        () => localEngineRef.current?.triggerPressConference(ticker),
      );
      sfx.breakingNews();
    },
    [sendWsOrLocal],
  );

  const refreshAuthProfile = useCallback(
    async (serverOverride?: string, tokenOverride?: string): Promise<boolean> => {
      const srv = serverOverride || authServerRef.current;
      const tok = tokenOverride || authTokenRef.current;
      if (!tok) return false;
      try {
        const { status, data } = await apiAuthMe(srv, tok);
        if (status === 401) {
          saveStoredSession(null);
          setAuthToken(null);
          setAuthUser(null);
          setAuthDevices([]);
          setAuthSaves([]);
          setSyncState('idle');
          return false;
        }
        if (!data.ok || !data.user) return false;
        saveStoredSession({
          serverUrl: srv,
          token: tok,
          user: data.user,
          deviceName: deviceNameRef.current,
        });
        setAuthUser(data.user);
        setAuthDevices(Array.isArray(data.devices) ? data.devices : []);
        setAuthSaves(Array.isArray(data.saves) ? data.saves : []);
        if (Array.isArray(data.games) && data.games.length) setAuthGames(data.games);
        return true;
      } catch {
        setSyncState('offline');
        return false;
      }
    },
    [],
  );

  const pushDxCloudSave = useCallback(
    async (silent = false, serverOverride?: string, tokenOverride?: string): Promise<boolean> => {
      const srv = serverOverride || authServerRef.current;
      const tok = tokenOverride || authTokenRef.current;
      if (!tok) return false;
      setSyncState('syncing');
      try {
        const p = profileRef.current;
        const nw = computeNetWorth(p, snapRef.current);
        const summary = {
          traderName: p.name,
          cash: Math.round(p.cash),
          netWorth: Math.round(nw),
          rank: getTraderRank(nw).title,
          kalshiWins: p.kalshiWins,
          kalshiLosses: p.kalshiLosses,
          positionsCount:
            Object.keys(p.longs).length +
            Object.keys(p.shorts).length +
            Object.keys(p.ventureHoldings).length +
            p.kalshiBets.length,
        };
        const { status, data } = await apiPutDxSave(
          srv,
          tok,
          deviceNameRef.current,
          p,
          summary,
          lastRevisionRef.current,
        );
        if (status === 409 && (data as { conflict?: boolean }).conflict) {
          // changed by an admin since we loaded it: take the cloud version instead
          setSyncState('idle');
          if (pullAfterConflictRef.current) await pullAfterConflictRef.current();
          return false;
        }
        if (status === 401) {
          saveStoredSession(null);
          setAuthToken(null);
          setAuthUser(null);
          setSyncState('idle');
          return false;
        }
        if (!data.ok) {
          setSyncState('error');
          setAuthError(data.error || 'Cloud portfolio sync failed.');
          return false;
        }
        setSyncState('synced');
        setLastSyncedAt(Date.now());
        setLastRevision(Number(data.revision || 1));
        setLastSyncedDevice(String(data.updatedByDevice || deviceNameRef.current));
        setAuthError(null);
        if (!silent) {
          void refreshAuthProfile(srv, tok);
          pushToast(
            'Portfolio Synced!',
            `Dilly Exchange rev #${data.revision} synced to Dilly Cloud.`,
            'emerald',
          );
        }
        return true;
      } catch {
        setSyncState('offline');
        return false;
      }
    },
    [computeNetWorth, pushToast, refreshAuthProfile],
  );

  const pullDxCloudSave = useCallback(
    async (
      silent = false,
      serverOverride?: string,
      tokenOverride?: string,
    ): Promise<'loaded' | 'empty' | 'error'> => {
      const srv = serverOverride || authServerRef.current;
      const tok = tokenOverride || authTokenRef.current;
      if (!tok) return 'error';
      setSyncState('syncing');
      try {
        const { status, data } = await apiGetDxSave(srv, tok);
        if (status === 404 || (status === 200 && data.exists === false)) {
          setSyncState('idle');
          return 'empty';
        }
        if (status === 401) {
          saveStoredSession(null);
          setAuthToken(null);
          setAuthUser(null);
          setSyncState('idle');
          return 'error';
        }
        if (!data.ok || !data.payload) {
          setSyncState('error');
          setAuthError(data.error || 'Could not load cloud portfolio.');
          return 'error';
        }
        const hydrated = sanitizeCloudTraderProfile(data.payload, profileRef.current);
        if (!hydrated) {
          setSyncState('error');
          return 'error';
        }
        skipNextAutoPushRef.current = true;
        setProfile(hydrated);
        saveProfile(hydrated);
        setSyncState('synced');
        setLastSyncedAt(Date.now());
        setLastRevision(Number(data.revision || 1));
        setLastSyncedDevice(String(data.updatedByDevice || 'Cloud'));
        setAuthError(null);
        if (!silent) {
          pushToast(
            'Cloud Portfolio Loaded',
            `Synced rev #${data.revision} from ${data.updatedByDevice || 'another device'}.`,
            'emerald',
          );
        }
        return 'loaded';
      } catch {
        setSyncState('offline');
        return 'error';
      }
    },
    [pushToast],
  );
  useEffect(() => {
    pullAfterConflictRef.current = () => pullDxCloudSave(false);
  }, [pullDxCloudSave]);

  const handleRegister = useCallback(
    async (username: string, password: string, displayName?: string, email?: string) => {
      setAuthBusy(true);
      setAuthError(null);
      const srv = authServerRef.current;
      try {
        const { status, data } = await apiAuthPost(
          srv,
          '/api/auth/register',
          {
            username: username.trim(),
            password,
            displayName: displayName?.trim() || undefined,
            email: email?.trim() || undefined,
            deviceName: deviceNameRef.current,
          },
          deviceNameRef.current,
        );
        if (!data.ok || !data.token || !data.user) {
          setAuthBusy(false);
          setAuthError(data.error || `Registration failed (HTTP ${status})`);
          return false;
        }
        saveStoredSession({
          serverUrl: srv,
          token: data.token,
          user: data.user,
          deviceName: deviceNameRef.current,
        });
        setAuthToken(data.token);
        authTokenRef.current = data.token;
        setAuthUser(data.user);
        authUserRef.current = data.user;
        setAuthDevices(Array.isArray(data.devices) ? data.devices : []);
        setAuthSaves(Array.isArray(data.saves) ? data.saves : []);
        if (Array.isArray(data.games) && data.games.length) setAuthGames(data.games);
        if (profileRef.current.name === 'Wolf of Dilly St' && data.user.displayName) {
          setProfile((p) => ({ ...p, name: data.user!.displayName }));
        }
        setAuthBusy(false);
        await pushDxCloudSave(true, srv, data.token);
        pushToast(
          'Dilly ID Created!',
          `Signed in as @${data.user.username}. Portfolio backed up on Dilly Cloud.`,
          'emerald',
        );
        return true;
      } catch {
        setAuthBusy(false);
        setSyncState('offline');
        setAuthError('Could not reach Dilly Cloud right now. Please try again in a moment.');
        return false;
      }
    },
    [pushDxCloudSave, pushToast],
  );

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      setAuthBusy(true);
      setAuthError(null);
      const srv = authServerRef.current;
      try {
        const { status, data } = await apiAuthPost(
          srv,
          '/api/auth/login',
          { username: username.trim(), password, deviceName: deviceNameRef.current },
          deviceNameRef.current,
        );
        if (!data.ok || !data.token || !data.user) {
          setAuthBusy(false);
          setAuthError(data.error || `Sign in failed (HTTP ${status})`);
          return false;
        }
        saveStoredSession({
          serverUrl: srv,
          token: data.token,
          user: data.user,
          deviceName: deviceNameRef.current,
        });
        setAuthToken(data.token);
        authTokenRef.current = data.token;
        setAuthUser(data.user);
        authUserRef.current = data.user;
        setAuthDevices(Array.isArray(data.devices) ? data.devices : []);
        setAuthSaves(Array.isArray(data.saves) ? data.saves : []);
        if (Array.isArray(data.games) && data.games.length) setAuthGames(data.games);
        setAuthBusy(false);

        const pulled = await pullDxCloudSave(false, srv, data.token);
        if (pulled === 'empty') {
          await pushDxCloudSave(true, srv, data.token);
          pushToast(
            `Welcome back, ${data.user.displayName}!`,
            'Local trading portfolio uploaded to Dilly Cloud.',
            'emerald',
          );
        }
        return true;
      } catch {
        setAuthBusy(false);
        setSyncState('offline');
        setAuthError('Could not reach Dilly Cloud right now. Please try again in a moment.');
        return false;
      }
    },
    [pullDxCloudSave, pushDxCloudSave, pushToast],
  );

  const handleLogout = useCallback(async () => {
    const srv = authServerRef.current;
    const tok = authTokenRef.current;
    if (tok) await apiAuthLogout(srv, tok);
    saveStoredSession(null);
    setAuthToken(null);
    authTokenRef.current = null;
    setAuthUser(null);
    authUserRef.current = null;
    setAuthDevices([]);
    setAuthSaves([]);
    setSyncState('idle');
    setLastRevision(null);
    setLastSyncedAt(null);
    setLastSyncedDevice(null);
    pushToast('Signed Out', 'Dilly ID disconnected from this device.', 'gold');
  }, [pushToast]);

  const handleUpdateProfile = useCallback(
    async (patch: { displayName?: string; email?: string }) => {
      const srv = authServerRef.current;
      const tok = authTokenRef.current;
      if (!tok) return false;
      setAuthBusy(true);
      setAuthError(null);
      try {
        const { data } = await apiAuthUpdateProfile(srv, tok, patch);
        setAuthBusy(false);
        if (!data.ok || !data.user) {
          setAuthError(data.error || 'Could not update profile.');
          return false;
        }
        saveStoredSession({
          serverUrl: srv,
          token: tok,
          user: data.user,
          deviceName: deviceNameRef.current,
        });
        setAuthUser(data.user);
        setProfile((p) => ({ ...p, name: data.user!.displayName }));
        pushToast('Profile Updated', `Display name: ${data.user.displayName}`, 'emerald');
        return true;
      } catch {
        setAuthBusy(false);
        setAuthError('Could not reach Dilly Cloud right now.');
        return false;
      }
    },
    [pushToast],
  );

  const handleRevokeDevice = useCallback(
    async (deviceId: string) => {
      const srv = authServerRef.current;
      const tok = authTokenRef.current;
      if (!tok) return false;
      const ok = await apiAuthRevokeDevice(srv, tok, deviceId);
      if (ok) {
        await refreshAuthProfile(srv, tok);
        pushToast('Device Revoked', 'That device has been signed out remotely.', 'gold');
      }
      return ok;
    },
    [pushToast, refreshAuthProfile],
  );

  // Initialize shared Dilly ID session on mount (SSO with Empire Tycoon!)
  useEffect(() => {
    const queryAuth =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('auth')
        : null;
    const stored = loadStoredSession();
    const initUrl =
      queryAuth && /^https?:\/\//i.test(queryAuth.trim())
        ? queryAuth.trim().replace(/\/+$/, '')
        : stored?.serverUrl || resolveDefaultAuthUrl();
    setAuthServerUrl(initUrl);
    authServerRef.current = initUrl;

    if (stored?.token) {
      setAuthToken(stored.token);
      authTokenRef.current = stored.token;
      setAuthUser(stored.user);
      authUserRef.current = stored.user;
      deviceNameRef.current = stored.deviceName || detectDeviceName();

      void (async () => {
        const valid = await refreshAuthProfile(initUrl, stored.token);
        if (!valid) return;
        const { status, data } = await apiGetDxSave(initUrl, stored.token);
        if (status === 200 && data.ok && data.payload) {
          setLastRevision(Number(data.revision || 1));
          setLastSyncedDevice(String(data.updatedByDevice || 'Cloud'));
          setLastSyncedAt(data.updatedAt ? Date.parse(data.updatedAt) : Date.now());
          setSyncState('synced');
          if (isFreshDefaultProfile(profileRef.current)) {
            const hydrated = sanitizeCloudTraderProfile(data.payload, profileRef.current);
            if (hydrated) {
              skipNextAutoPushRef.current = true;
              setProfile(hydrated);
              saveProfile(hydrated);
              pushToast(
                'Cloud Portfolio Synced',
                `Loaded rev #${data.revision} for @${stored.user.username}.`,
                'emerald',
              );
            }
          }
        } else if (status === 404 || (status === 200 && data.exists === false)) {
          await pushDxCloudSave(true, initUrl, stored.token);
        }
      })();
    }
  }, [pushDxCloudSave, pushToast, refreshAuthProfile]);

  // Debounced auto-push after trades/DillyCast bets + 25s heartbeat while signed in
  useEffect(() => {
    if (!authToken) return;
    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }
    const id = window.setTimeout(() => {
      void pushDxCloudSave(true);
    }, 3500);
    return () => window.clearTimeout(id);
  }, [profile, authToken, pushDxCloudSave]);

  useEffect(() => {
    if (!authToken) return;
    const id = window.setInterval(() => {
      void pushDxCloudSave(true);
    }, 25000);
    return () => window.clearInterval(id);
  }, [authToken, pushDxCloudSave]);

  // Expose deterministic test handle window.DX & window.DX_AUTH
  useEffect(() => {
    const api = {
      getSnapshot: () => snapRef.current,
      getProfile: () => profileRef.current,
      getWsStatus: () => wsStatusRef.current,
      setTab: (t: DxTab) => setTab(t),
      selectTicker: (tk: string) => setSelectedTicker(tk),
      connectRust: (url?: string) => connectRust(url),
      tradeStock: (tk: string, mode: OrderMode, qty: number, lev = 1) =>
        executeStockOrder(tk, mode, qty, lev),
      betKalshi: (marketId: number, side: 'YES' | 'NO', stake: number) =>
        placeKalshiBet(marketId, side, stake),
      tradeVenture: (vid: string, isBuy: boolean, qty: number) => tradeVenture(vid, isBuy, qty),
      triggerPressConf: (tk?: string) => triggerPressConf(tk),
      openAccount: () => setAccountModalOpen(true),
      pushCloud: () => pushDxCloudSave(true),
      pullCloud: () => pullDxCloudSave(true),
      getAuthUser: () => authUserRef.current,
    };
    (window as unknown as { DX: typeof api }).DX = api;
  }, [
    connectRust,
    executeStockOrder,
    placeKalshiBet,
    pullDxCloudSave,
    pushDxCloudSave,
    tradeVenture,
    triggerPressConf,
  ]);

  const activeStock =
    snapshot.stocks.find((s) => s.ticker === selectedTicker) ?? snapshot.stocks[0];
  const myLong = activeStock ? profile.longs[activeStock.ticker] : undefined;
  const myShort = activeStock ? profile.shorts[activeStock.ticker] : undefined;

  const schwabBalances = useMemo(
    () => computeSchwabBalances(profile, snapshot.stocks),
    [profile, snapshot.stocks],
  );

  const chartMarkers = useMemo<ChartPriceMarker[]>(() => {
    if (!activeStock) return [];
    const list: ChartPriceMarker[] = [];
    for (const o of pendingOrders) {
      if (o.ticker !== activeStock.ticker) continue;
      const px = o.limitPrice ?? o.stopPrice;
      if (px && px > 0) {
        list.push({
          price: px,
          label: `${o.orderType === 'STOP' ? 'STP' : 'LMT'} ${o.action} $${px.toFixed(0)}`,
          color: '#fbbf24',
          dashed: true,
        });
      }
    }
    for (const opt of profile.options || []) {
      if (opt.ticker !== activeStock.ticker) continue;
      list.push({
        price: opt.strike,
        label: `${opt.side === 'LONG' ? '+' : '-'}${opt.contracts}${opt.type === 'CALL' ? 'C' : 'P'} $${opt.strike.toFixed(0)}`,
        color: opt.type === 'CALL' ? '#a78bfa' : '#f472b6',
        dashed: true,
      });
    }
    return list.slice(0, 6);
  }, [activeStock, pendingOrders, profile.options]);

  const jumpToDock = useCallback((nextDock: SchwabDockTab, ticker?: string) => {
    if (ticker) setSelectedTicker(ticker);
    setSchwabDockTab(nextDock);
    window.setTimeout(() => {
      schwabDockRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }, []);

  // Real live Dilly Cloud Level-2 Order Book from resting player limit/stop orders (synthetic fallback only in offline Local Mode)
  const orderBook = useMemo(() => {
    type BookRow = {
      id?: string;
      price: number;
      size: number;
      trader?: string;
      orderType?: string;
      side?: string;
    };
    if (!activeStock) {
      return { asks: [] as BookRow[], bids: [] as BookRow[], isCloudBook: wsStatus === 'rust', totalResting: 0 };
    }
    if (wsStatus === 'rust') {
      const resting = (snapshot.restingOrders || []).filter((o) => o.ticker === activeStock.ticker);
      const asks: BookRow[] = [];
      const bids: BookRow[] = [];
      for (const o of resting) {
        const px = o.limitPrice ?? o.stopPrice ?? activeStock.price;
        const row: BookRow = {
          id: o.id,
          price: +px.toFixed(2),
          size: Math.round(o.shares),
          trader: o.trader,
          orderType: o.orderType,
          side: o.side,
        };
        if (o.side === 'SELL' || o.side === 'SHORT') asks.push(row);
        else bids.push(row);
      }
      // Asks sorted highest -> lowest (closest ask sits just above the spread line)
      asks.sort((a, b) => b.price - a.price);
      // Bids sorted highest -> lowest (best bid sits just below the spread line)
      bids.sort((a, b) => b.price - a.price);
      return { asks, bids, isCloudBook: true, totalResting: resting.length };
    }
    const p = activeStock.price;
    const step = Math.max(0.05, +(p * 0.0012).toFixed(2));
    const asks: BookRow[] = [5, 4, 3, 2, 1].map((i) => ({
      price: +(p + step * i).toFixed(2),
      size: Math.round(120 + ((i * 73 + snapshot.tick * 17) % 420)),
    }));
    const bids: BookRow[] = [1, 2, 3, 4, 5].map((i) => ({
      price: +(p - step * i).toFixed(2),
      size: Math.round(130 + ((i * 61 + snapshot.tick * 23) % 440)),
    }));
    return { asks, bids, isCloudBook: false, totalResting: 0 };
  }, [activeStock, snapshot.tick, snapshot.restingOrders, wsStatus]);

  const unrealizedStockPnl = useMemo(() => {
    let total = 0;
    for (const st of snapshot.stocks) {
      const l = profile.longs[st.ticker];
      if (l) total += (st.price - l.avgCost) * l.shares;
      const sh = profile.shorts[st.ticker];
      if (sh) total += (sh.entryPrice - st.price) * sh.shares * sh.leverage;
    }
    return total;
  }, [snapshot.stocks, profile.longs, profile.shorts]);

  const navSearchResults = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return snapshot.stocks.slice(0, 6);
    return snapshot.stocks
      .filter(
        (s) =>
          s.ticker.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.sector.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [navSearch, snapshot.stocks]);

  const openTickerTerminal = useCallback(
    (ticker: string, openOptions = false) => {
      setSelectedTicker(ticker);
      setTab('stocks');
      setNavSearch('');
      setNavSearchFocused(false);
      if (openOptions) {
        window.setTimeout(() => jumpToDock('options', ticker), 60);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [jumpToDock, setTab],
  );

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Live Global Scrolling Ticker Strip */}
      <div className="bg-[#03060d] border-b border-slate-800/80 overflow-hidden py-1.5">
        <div className="dx-marquee flex items-center gap-6 px-4 text-xs font-mono-num">
          {[...snapshot.stocks, ...snapshot.stocks].map((st, idx) => {
            const up = st.changePct >= 0;
            return (
              <button
                key={`${st.ticker}-${idx}`}
                type="button"
                onClick={() => openTickerTerminal(st.ticker)}
                className="inline-flex items-center gap-1.5 hover:brightness-125 cursor-pointer shrink-0"
              >
                {st.worldRank <= 3 && (
                  <span className="px-1 py-0.2 rounded bg-amber-400/20 text-amber-300 text-[9px] font-black">
                    #{st.worldRank}
                  </span>
                )}
                <span className="font-extrabold text-white">${st.ticker}</span>
                <span className="text-slate-300">${st.price.toFixed(2)}</span>
                <span className={up ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                  {up ? '▲' : '▼'} {Math.abs(st.changePct).toFixed(2)}%
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Standalone Financial Portal Masthead */}
      <header className="sticky top-0 z-30 bg-[#060a15]/96 backdrop-blur-md border-b border-slate-800/90">
        <div className="max-w-[1560px] mx-auto px-3 sm:px-5 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          {/* Row 1: Standalone Dilly Stock Market Brand + Global Symbol Search + Mobile Utilities */}
          <div className="flex items-center justify-between gap-2 sm:gap-3 flex-1 min-w-0">
            <button
              type="button"
              id="dx-brand-home"
              onClick={() => {
                setTab('overview');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex items-center gap-2 sm:gap-2.5 min-w-0 text-left cursor-pointer group flex-1 lg:flex-initial lg:shrink-0"
            >
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#071324] border border-emerald-400/40 flex items-center justify-center shrink-0 shadow-sm group-hover:border-emerald-300 transition">
                <svg viewBox="0 0 36 36" className="w-5 h-5 sm:w-6 sm:h-6" fill="none" aria-hidden="true">
                  <path
                    d="M5 25L12.5 17.5L18.5 21L29 9.5"
                    stroke="#10b981"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M23.5 9.5H29V15"
                    stroke="#38bdf8"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <rect x="6" y="28" width="4" height="4" rx="1" fill="#334155" />
                  <rect x="13" y="26" width="4" height="6" rx="1" fill="#0ea5e9" />
                  <rect x="20" y="23.5" width="4" height="8.5" rx="1" fill="#10b981" />
                  <rect x="27" y="20" width="4" height="12" rx="1" fill="#34d399" />
                </svg>
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <h1 className="font-display text-[13px] sm:text-lg font-bold tracking-tight text-white truncate">
                    DILLY <span className="text-emerald-400">STOCK MARKET</span>
                  </h1>
                  <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-emerald-500/18 border border-emerald-400/40 font-mono-num text-[10px] font-black text-emerald-300 shrink-0">
                    DX
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 hidden sm:flex items-center gap-2">
                  <span>Live Equities · Options · Event Contracts</span>
                  <span className="text-emerald-400 font-mono-num font-semibold">● 24/7 OPEN</span>
                </div>
              </div>
            </button>

            {/* Desktop Global Symbol Search Bar */}
            <div className="hidden xl:block relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="dx-global-search"
                type="search"
                value={navSearch}
                onFocus={() => setNavSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setNavSearchFocused(false), 160)}
                onChange={(e) => setNavSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && navSearchResults[0]) {
                    openTickerTerminal(navSearchResults[0].ticker);
                  }
                }}
                placeholder="Quote lookup (e.g. DLAI, DELI, QNTX)…"
                aria-label="Search stock ticker or company"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950/90 border border-slate-700/90 focus:border-sky-400 focus:outline-none text-xs text-white placeholder:text-slate-500"
              />
              {navSearchFocused && navSearchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl bg-[#091120] border border-slate-700/90 shadow-2xl overflow-hidden z-50">
                  <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider font-bold text-slate-400 border-b border-slate-800">
                    Listed Equities
                  </div>
                  {navSearchResults.map((st) => {
                    const up = st.changePct >= 0;
                    return (
                      <button
                        key={`sr-${st.ticker}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          openTickerTerminal(st.ticker);
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-800/75 text-left text-xs cursor-pointer"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-num font-bold text-sky-300">${st.ticker}</span>
                          <span className="text-slate-300 ml-2 truncate">{st.name}</span>
                        </div>
                        <div className="font-mono-num shrink-0 flex items-center gap-2">
                          <span className="text-white font-semibold">${st.price.toFixed(2)}</span>
                          <span className={up ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                            {up ? '+' : ''}
                            {st.changePct.toFixed(1)}%
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Mobile-only right utility cluster */}
            <div className="flex lg:hidden items-center gap-1 shrink-0">
              <button
                type="button"
                id="dx-btn-account-mobile"
                aria-label={authUser ? `Dilly ID @${authUser.username}` : 'Sign in with Dilly ID'}
                onClick={() => setAccountModalOpen(true)}
                className={`px-2 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer max-w-[106px] ${
                  authUser
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                    : 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                }`}
              >
                {authUser ? (
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Cloud className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                )}
                <span className="truncate">{authUser ? `@${authUser.username}` : 'Sign In'}</span>
              </button>
              <button
                type="button"
                onClick={() => (wsStatus === 'local' ? connectRust() : setTab('pit'))}
                className={`px-2 py-1.5 rounded-xl border text-[11px] font-mono-num font-bold inline-flex items-center gap-1 cursor-pointer ${
                  wsStatus === 'rust'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : wsStatus === 'connecting'
                      ? 'bg-sky-500/15 border-sky-400/40 text-sky-300 animate-pulse'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {wsStatus === 'rust' ? (
                  <Wifi className="w-3 h-3" />
                ) : wsStatus === 'connecting' ? (
                  <Cloud className="w-3 h-3 text-sky-300" />
                ) : (
                  <WifiOff className="w-3 h-3 text-amber-400" />
                )}
                <span>
                  {wsStatus === 'rust'
                    ? `${pingMs ?? 1}ms`
                    : wsStatus === 'connecting'
                      ? 'Feed…'
                      : 'Local'}
                </span>
              </button>
              <button
                type="button"
                aria-label={profile.muted ? 'Unmute audio' : 'Mute audio'}
                onClick={() => setProfile((p) => ({ ...p, muted: !p.muted }))}
                className="p-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                {profile.muted ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Account Equity Strip & Utilities */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 text-xs shrink-0">
            <div className="px-2.5 py-1 rounded-xl bg-slate-900/90 border border-emerald-500/25 min-w-0">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Buying Power</div>
              <div id="dx-cash" className="font-mono-num text-xs sm:text-sm font-extrabold text-emerald-400 truncate">
                {formatUsd(profile.cash)}
              </div>
            </div>
            <div className="px-2.5 py-1 rounded-xl bg-slate-900/90 border border-amber-500/25 min-w-0">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Total Net Worth</div>
              <div id="dx-networth" className="font-mono-num text-xs sm:text-sm font-extrabold text-amber-300 truncate">
                {formatUsd(netWorth)}
              </div>
            </div>
            <div className="hidden 2xl:block px-2.5 py-1 rounded-xl bg-slate-900/90 border border-slate-800">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Tier</div>
              <div className="font-bold text-slate-100">
                {rank.badge} {rank.title}
              </div>
            </div>

            <button
              type="button"
              id="dx-btn-account"
              onClick={() => setAccountModalOpen(true)}
              className={`hidden lg:inline-flex px-2.5 py-1.5 rounded-xl border text-xs font-bold items-center gap-1.5 cursor-pointer ${
                authUser
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-200'
                  : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/40 text-sky-200'
              }`}
            >
              {authUser ? (
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-sky-300" />
              )}
              <span className="max-w-[110px] truncate">
                {authUser ? `@${authUser.username}` : 'Dilly ID Sign In'}
              </span>
              {authUser && syncState === 'synced' && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Synced to Cloud" />
              )}
            </button>

            <button
              type="button"
              id="dx-cloud-status"
              onClick={() => (wsStatus === 'local' ? connectRust() : setTab('pit'))}
              className={`hidden lg:inline-flex px-2.5 py-1.5 rounded-xl border text-xs font-mono-num font-bold items-center gap-1.5 cursor-pointer ${
                wsStatus === 'rust'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : wsStatus === 'connecting'
                    ? 'bg-sky-500/15 border-sky-400/40 text-sky-300 animate-pulse'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {wsStatus === 'rust' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : wsStatus === 'connecting' ? (
                <Cloud className="w-3.5 h-3.5 text-sky-300" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>
                {wsStatus === 'rust'
                  ? `Dilly Cloud · ${pingMs ?? 1}ms`
                  : wsStatus === 'connecting'
                    ? 'Connecting Feed…'
                    : 'Local Feed · Retry'}
              </span>
            </button>

            <button
              type="button"
              aria-label={profile.muted ? 'Unmute audio' : 'Mute audio'}
              onClick={() => setProfile((p) => ({ ...p, muted: !p.muted }))}
              className="hidden lg:inline-flex p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              {profile.muted ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Desktop Primary Website Navigation Bar */}
        <nav
          aria-label="Primary market sections"
          className="hidden lg:flex items-center justify-between max-w-[1560px] mx-auto px-5 border-t border-slate-800/70"
        >
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                ['overview', 'Market Overview', Globe, null],
                ['stocks', `Trade & Charts (${snapshot.stocks.length})`, LineChart, null],
                ['kalshi', `Prediction Markets (${snapshot.predictions.length})`, Sparkles, null],
                ['ventures', `IPO Listings (${snapshot.ventures.length})`, Building2, snapshot.ventures.some((v) => v.isLivePlayer) ? 'LIVE' : null],
                ['pit', 'Portfolio & Trading Floor', Trophy, null],
              ] as const
            ).map(([id, label, Icon, tag]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  id={`dx-tab-${id}`}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`relative px-3.5 py-2.5 text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                  <span>{label}</span>
                  {tag && (
                    <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono-num text-[9px] font-black">
                      {tag}
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-emerald-400" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] font-mono-num text-slate-400 shrink-0 pl-4">
            DX COMPOSITE · {snapshot.online > 1 ? `${snapshot.online} Active Traders` : 'Continuous 24/7 Session'}
          </div>
        </nav>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-[1560px] w-full mx-auto px-3 sm:px-5 py-3.5 sm:py-5 pb-6 space-y-4">
        {/* DX-TV Live Market News & CEO Press Wire */}
        <PressConferenceBanner
          press={snapshot.press}
          nextPressIn={snapshot.nextPressIn}
          selectedTicker={selectedTicker}
          onTriggerPress={triggerPressConf}
          onFocusTicker={(tk) => openTickerTerminal(tk)}
          onJumpKalshi={() => setTab('kalshi')}
        />

        {/* ==================== VIEW 0: STANDALONE MARKET OVERVIEW HOMEPAGE ==================== */}
        {tab === 'overview' && (
          <MarketOverview
            snapshot={snapshot}
            profile={profile}
            balances={schwabBalances}
            wsStatus={wsStatus}
            authUser={authUser}
            onTradeTicker={openTickerTerminal}
            onOpenTab={(next) => {
              setTab(next);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenAccount={() => setAccountModalOpen(true)}
          />
        )}

        {/* ==================== VIEW 1: GLOBAL STOCK MARKET TERMINAL (CHARLES SCHWAB STYLE) ==================== */}
        {tab === 'stocks' && activeStock && (
          <div className="space-y-3 sm:space-y-4">
            {snapshot.marketHalted && (
              <div
                id="dx-market-halt-banner"
                className="rounded-xl bg-rose-950/90 border border-rose-500/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-100 shadow-lg"
              >
                <div className="flex items-center gap-2 font-bold">
                  <span className="inline-flex h-2.5 w-2.5 rounded-full bg-rose-400 animate-pulse" />
                  <span>🚨 EXCHANGE CIRCUIT BREAKER ACTIVE — Market trading is temporarily halted by Dilly Exchange</span>
                </div>
                <span className="font-mono-num text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-rose-500/30 border border-rose-400/50 text-rose-200 font-black">
                  ORDERS PAUSED
                </span>
              </div>
            )}

            {/* Top Charles Schwab Account Balances & Quick Jump Bar */}
            <SchwabAccountStrip
              balances={schwabBalances}
              realizedPnl={profile.realizedPnl}
              workingCount={pendingOrders.length + pendingOptionOrders.length}
              onJumpPositions={() => jumpToDock('positions')}
              onJumpOrders={() => jumpToDock('orders')}
              onJumpOptions={() => jumpToDock('options')}
            />

            {/* Mobile-Only Horizontal Swipeable Quick-Ticker Bar (instant 1-tap switching above chart!) */}
            <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3">
              {snapshot.stocks.map((st) => {
                const selected = st.ticker === activeStock.ticker;
                const up = st.changePct >= 0;
                const held = profile.longs[st.ticker]?.shares || 0;
                const shorted = profile.shorts[st.ticker]?.shares || 0;
                const optCount = (profile.options || []).filter((o) => o.ticker === st.ticker).length;
                return (
                  <button
                    key={`mchip-${st.ticker}`}
                    type="button"
                    onClick={() => setSelectedTicker(st.ticker)}
                    className={`shrink-0 px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-[#00a0df]/20 border-[#00a0df] shadow-sm'
                        : st.halted
                          ? 'bg-rose-950/30 border-rose-500/50'
                          : st.worldRank <= 3
                            ? 'bg-amber-950/20 border-amber-500/30'
                            : 'bg-slate-900/90 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1 font-mono-num text-[11px] font-black">
                      {st.worldRank <= 3 && (
                        <span className="px-1 rounded bg-amber-400 text-slate-950 text-[9px]">
                          #{st.worldRank}
                        </span>
                      )}
                      <span className="text-white">${st.ticker}</span>
                      {st.halted && (
                        <span className="px-1 rounded bg-rose-500 text-white text-[8px] font-black">HALT</span>
                      )}
                      {(held > 0 || shorted > 0 || optCount > 0) && (
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 font-mono-num text-[10px] mt-0.5">
                      <span className="text-slate-200 font-bold">${st.price.toFixed(0)}</span>
                      <span className={up ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        {up ? '+' : ''}
                        {st.changePct.toFixed(1)}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-start">
              {/* Left Rail on Desktop / Order 3 on Mobile: Full World Market Cap Watchlist */}
              <aside className="order-3 lg:order-1 lg:col-span-3 dx-panel rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#38bdf8]">
                    Schwab Watchlist
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {wsStatus === 'rust' ? 'Dilly Cloud' : 'Local Sim'}
                  </span>
                </div>
                <div className="space-y-1.5 max-h-[380px] lg:max-h-[545px] overflow-y-auto pr-0.5">
                  {snapshot.stocks.map((st) => {
                    const selected = st.ticker === activeStock.ticker;
                    const up = st.changePct >= 0;
                    const held = profile.longs[st.ticker]?.shares || 0;
                    const shorted = profile.shorts[st.ticker]?.shares || 0;
                    const optCount = (profile.options || [])
                      .filter((o) => o.ticker === st.ticker)
                      .reduce((acc, o) => acc + o.contracts, 0);
                    return (
                      <button
                        key={st.ticker}
                        id={`stock-row-${st.ticker}`}
                        type="button"
                        onClick={() => {
                          setSelectedTicker(st.ticker);
                          if (window.innerWidth < 1024) {
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }
                        }}
                        className={`w-full text-left px-2.5 py-2.5 sm:py-2 rounded-xl border transition cursor-pointer ${
                          selected
                            ? 'bg-[#00a0df]/15 border-[#00a0df]'
                            : st.halted
                              ? 'bg-rose-950/20 border-rose-500/45 hover:border-rose-400/70'
                              : st.worldRank <= 3
                                ? 'bg-amber-950/15 border-amber-500/25 hover:border-amber-400/50'
                                : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-mono-num text-[10px] font-black px-1.5 py-0.5 rounded ${
                                st.worldRank <= 3
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              #{st.worldRank}
                            </span>
                            <span className="text-sm">{st.ceoAvatar}</span>
                            <span className="font-mono-num font-black text-xs text-white">
                              ${st.ticker}
                            </span>
                            {st.halted && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/90 text-white font-mono-num text-[9px] font-black">
                                HALTED
                              </span>
                            )}
                          </div>
                          <span className="font-mono-num text-xs font-extrabold text-white">
                            ${st.price.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] mt-1">
                          <span className="text-slate-300 truncate">{st.name}</span>
                          <span className={up ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                            {up ? '+' : ''}
                            {st.changePct.toFixed(2)}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-num mt-0.5">
                          <span>
                            Cap:{' '}
                            {st.marketCapB >= 1000
                              ? `$${(st.marketCapB / 1000).toFixed(2)}T`
                              : `$${st.marketCapB.toFixed(0)}B`}
                          </span>
                          {(held > 0 || shorted > 0 || optCount > 0) && (
                            <span className="text-[#38bdf8] font-bold">
                              {held > 0 ? `L:${held}` : ''}
                              {shorted > 0 ? ` S:${shorted}` : ''}
                              {optCount > 0 ? ` O:${optCount}×` : ''}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {/* Center on Desktop / Order 1 on Mobile: Quote Header + New Schwab Multi-Mode Chart + Snapshot */}
              <section className="order-1 lg:order-2 lg:col-span-5 space-y-3">
                <div className="dx-panel rounded-2xl p-3 sm:p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2 sm:gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="text-xl sm:text-2xl">{activeStock.ceoAvatar}</span>
                        <h2 className="font-display text-base sm:text-2xl font-black text-white leading-tight">
                          {activeStock.name}{' '}
                          <span className="font-mono-num text-[#38bdf8]">${activeStock.ticker}</span>
                        </h2>
                        {activeStock.worldRank <= 3 && (
                          <span className="px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono-num text-[9px] sm:text-[10px] font-black">
                            #{activeStock.worldRank} TITAN
                          </span>
                        )}
                        {activeStock.halted && (
                          <span
                            id="dx-stock-halt-badge"
                            className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-mono-num text-[10px] font-black animate-pulse"
                          >
                            ⛔ TRADING HALTED
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          CEO {activeStock.ceo} · Cap{' '}
                          <b className="text-amber-300 font-mono-num">
                            {activeStock.marketCapB >= 1000
                              ? `$${(activeStock.marketCapB / 1000).toFixed(2)}T`
                              : `$${activeStock.marketCapB.toFixed(0)}B`}
                          </b>
                        </span>
                        <button
                          type="button"
                          id="btn-header-trade-options"
                          onClick={() => jumpToDock('options', activeStock.ticker)}
                          className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-mono-num text-[10px] font-black cursor-pointer"
                        >
                          ⚡ Options Chain
                        </button>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div id="dx-active-price" className="font-mono-num text-xl sm:text-3xl font-black text-white">
                        ${activeStock.price.toFixed(2)}
                      </div>
                      <div
                        className={`font-mono-num text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 ${
                          activeStock.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {activeStock.changePct >= 0 ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" />
                        )}
                        {activeStock.changePct >= 0 ? '+' : ''}
                        {activeStock.changePct.toFixed(2)}%
                      </div>
                    </div>
                  </div>

                  {/* New Charles Schwab / Thinkorswim Multi-Mode Interactive Chart */}
                  <CandlestickChart
                    stock={activeStock}
                    entryPrice={myLong?.avgCost ?? myShort?.entryPrice ?? null}
                    entryLabel={
                      myLong
                        ? `AVG ${myLong.avgCost.toFixed(0)}`
                        : myShort
                          ? `SHRT ${myShort.entryPrice.toFixed(0)}`
                          : undefined
                    }
                    markers={chartMarkers}
                  />

                  {/* Compact Schwab Quote Fundamentals & Your Stake in Selected Ticker */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-num text-[11px]">
                    <div className="rounded-lg bg-slate-950/75 border border-slate-800/90 px-2.5 py-1.5">
                      <div className="text-[9.5px] uppercase text-slate-400">Open</div>
                      <div className="font-bold text-white">${activeStock.openPrice.toFixed(2)}</div>
                    </div>
                    <div className="rounded-lg bg-slate-950/75 border border-slate-800/90 px-2.5 py-1.5">
                      <div className="text-[9.5px] uppercase text-slate-400">Session Vol</div>
                      <div className="font-bold text-sky-300">
                        {Math.round(activeStock.volume).toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-950/75 border border-slate-800/90 px-2.5 py-1.5">
                      <div className="text-[9.5px] uppercase text-slate-400">Dividend</div>
                      <div className="font-bold text-emerald-300">
                        {(activeStock.dividendYield * 100).toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-950/75 border border-[#00a0df]/35 px-2.5 py-1.5">
                      <div className="text-[9.5px] uppercase text-[#38bdf8]">Your Shares</div>
                      <div className="font-black text-white">
                        {myLong ? `${myLong.shares} sh` : myShort ? `-${myShort.shares} sh` : '0 sh'}
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Right Desk on Desktop / Order 2 on Mobile: Charles Schwab All-in-One Trade Ticket */}
              <div className="order-2 lg:order-3 lg:col-span-4">
                <SchwabTradeTicket
                  stocks={snapshot.stocks}
                  activeStock={activeStock}
                  onSelectTicker={(tk) => setSelectedTicker(tk)}
                  accountName={authUser ? authUser.displayName : profile.name}
                  cash={profile.cash}
                  myLong={myLong}
                  myShort={myShort}
                  bidPrice={orderBook.bids[0]?.price ?? +(activeStock.price * 0.999).toFixed(2)}
                  bidSize={orderBook.bids[0]?.size ?? 150}
                  askPrice={
                    orderBook.asks[orderBook.asks.length - 1]?.price ??
                    +(activeStock.price * 1.001).toFixed(2)
                  }
                  askSize={orderBook.asks[orderBook.asks.length - 1]?.size ?? 160}
                  orderMode={orderMode}
                  onChangeOrderMode={setOrderMode}
                  shareQty={shareQty}
                  onChangeShareQty={setShareQty}
                  leverage={leverage}
                  onChangeLeverage={setLeverage}
                  pendingOrders={pendingOrders}
                  onCancelPendingOrder={cancelPendingOrder}
                  onSubmitMarketOrder={executeStockOrder}
                  onSubmitConditionalOrder={submitConditionalOrder}
                />
              </div>
            </div>

            {/* Full-Width Charles Schwab Positions, Order Status, Options Chain & Market Depth Dock */}
            <section
              ref={schwabDockRef}
              id="dx-schwab-workspace-dock"
              className="dx-panel rounded-2xl overflow-hidden border border-[#00a0df]/30"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#0a1628] border-b border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      [
                        'positions',
                        `💼 Positions · What I Own (${schwabBalances.openPositionCount})`,
                      ],
                      [
                        'orders',
                        `📋 Order Status (${pendingOrders.length + pendingOptionOrders.length} Working · ${(profile.orderHistory || []).length} Total)`,
                      ],
                      ['options', `⚡ Options Chain · $${activeStock.ticker}`],
                      ['depth', `📊 Level-2 & Live Tape (${snapshot.tape.length})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      data-dock-tab={id}
                      onClick={() => setSchwabDockTab(id)}
                      className={`px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                        schwabDockTab === id
                          ? 'bg-[#00a0df] text-slate-950 border-[#38bdf8] shadow-sm'
                          : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:text-white hover:border-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-mono-num text-slate-400 hidden sm:inline">
                  Dilly Cloud Brokerage · Instant Settlement
                </span>
              </div>

              <div className="p-3 sm:p-4">
                {schwabDockTab === 'positions' && (
                  <SchwabPositionsTable
                    profile={profile}
                    stocks={snapshot.stocks}
                    onSelectStock={(tk, mode) => {
                      setSelectedTicker(tk);
                      if (mode) setOrderMode(mode);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onQuickSellStock={(tk, sh) => {
                      executeStockOrder(tk, 'SELL', sh);
                    }}
                    onQuickCoverShort={(tk, sh) => {
                      executeStockOrder(tk, 'COVER', sh);
                    }}
                    onCloseOption={closeOptionPositionById}
                    onExerciseOption={exerciseOptionPositionById}
                    onOpenOptionsTab={(tk) => {
                      if (tk) setSelectedTicker(tk);
                      setSchwabDockTab('options');
                    }}
                  />
                )}

                {schwabDockTab === 'orders' && (
                  <SchwabOrderStatusTable
                    stocks={snapshot.stocks}
                    pendingStockOrders={pendingOrders}
                    pendingOptionOrders={pendingOptionOrders}
                    orderHistory={profile.orderHistory || []}
                    onCancelStockOrder={cancelPendingOrder}
                    onCancelOptionOrder={cancelPendingOptionOrder}
                  />
                )}

                {schwabDockTab === 'options' && (
                  <OptionsChainPanel
                    stock={activeStock}
                    cash={profile.cash}
                    myLong={myLong}
                    myOptions={profile.options || []}
                    pressActive={snapshot.press?.ticker === activeStock.ticker}
                    onExecuteOptionMarket={(contract, act, qty) =>
                      executeOptionOrder(contract, act, qty, 'MARKET')
                    }
                    onQueueOptionLimit={queueOptionLimitOrder}
                  />
                )}

                {schwabDockTab === 'depth' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div
                      id="dx-level2-book"
                      className="rounded-xl bg-[#07101f] border border-slate-800 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                          Level-2 Order Book · ${activeStock.ticker}
                        </div>
                        <span
                          className={`text-[9.5px] font-mono-num font-black px-2 py-0.5 rounded-full border ${
                            orderBook.isCloudBook
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-slate-800 border-slate-700 text-slate-400'
                          }`}
                        >
                          {orderBook.isCloudBook
                            ? `LIVE CLOUD BOOK (${orderBook.totalResting} RESTING)`
                            : 'LOCAL SIM DEPTH'}
                        </span>
                      </div>
                      {orderBook.isCloudBook && orderBook.totalResting === 0 ? (
                        <div className="py-6 px-3 text-center space-y-1.5 rounded-lg bg-slate-950/60 border border-slate-800/80">
                          <div className="text-xs font-bold text-slate-200">
                            No resting limit orders on ${activeStock.ticker} yet
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Submit a <b>Limit</b> or <b>Stop</b> order in the Schwab Trade Ticket to post real liquidity to the live Dilly Cloud order book.
                          </div>
                          <div className="pt-1 font-mono-num text-[11px] font-extrabold text-amber-300">
                            LAST TRADE · ${activeStock.price.toFixed(2)}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1 font-mono-num text-xs">
                          {orderBook.asks.length > 0 ? (
                            orderBook.asks.map((a, i) => {
                              const isMe =
                                !!a.trader &&
                                a.trader.toLowerCase() === (profile.name || '').toLowerCase();
                              const maxSize = Math.max(
                                100,
                                ...orderBook.asks.map((x) => x.size),
                                ...orderBook.bids.map((x) => x.size),
                              );
                              return (
                                <div
                                  key={a.id || `ask-${i}`}
                                  data-book-side="ask"
                                  className="relative flex items-center justify-between gap-2 px-2 py-1 rounded overflow-hidden"
                                >
                                  <div
                                    className="absolute inset-y-0 right-0 bg-rose-500/15"
                                    style={{ width: `${Math.min(100, (a.size / maxSize) * 100)}%` }}
                                  />
                                  <div className="relative flex items-center gap-1.5 min-w-0">
                                    <span className="text-rose-400 font-bold">${a.price.toFixed(2)}</span>
                                    {a.orderType && (
                                      <span className="text-[9px] px-1 rounded bg-rose-500/20 text-rose-200 font-bold">
                                        {a.orderType}
                                      </span>
                                    )}
                                    {a.trader && (
                                      <span className="text-[10px] text-slate-400 truncate max-w-[110px]">
                                        {a.trader}
                                      </span>
                                    )}
                                    {isMe && (
                                      <span className="text-[8.5px] px-1 rounded bg-sky-500/30 border border-sky-400/50 text-sky-200 font-black">
                                        YOU
                                      </span>
                                    )}
                                  </div>
                                  <span className="relative text-slate-200 font-bold shrink-0">
                                    {a.size.toLocaleString()} sh
                                  </span>
                                </div>
                              );
                            })
                          ) : orderBook.isCloudBook ? (
                            <div className="text-[10px] text-slate-500 text-center py-1">
                              No resting asks above market
                            </div>
                          ) : null}

                          <div className="border-y border-slate-800 py-1 text-center text-[11px] font-extrabold text-amber-300">
                            LAST / SPREAD · ${activeStock.price.toFixed(2)}
                          </div>

                          {orderBook.bids.length > 0 ? (
                            orderBook.bids.map((b, i) => {
                              const isMe =
                                !!b.trader &&
                                b.trader.toLowerCase() === (profile.name || '').toLowerCase();
                              const maxSize = Math.max(
                                100,
                                ...orderBook.asks.map((x) => x.size),
                                ...orderBook.bids.map((x) => x.size),
                              );
                              return (
                                <div
                                  key={b.id || `bid-${i}`}
                                  data-book-side="bid"
                                  className="relative flex items-center justify-between gap-2 px-2 py-1 rounded overflow-hidden"
                                >
                                  <div
                                    className="absolute inset-y-0 right-0 bg-emerald-500/15"
                                    style={{ width: `${Math.min(100, (b.size / maxSize) * 100)}%` }}
                                  />
                                  <div className="relative flex items-center gap-1.5 min-w-0">
                                    <span className="text-emerald-400 font-bold">${b.price.toFixed(2)}</span>
                                    {b.orderType && (
                                      <span className="text-[9px] px-1 rounded bg-emerald-500/20 text-emerald-200 font-bold">
                                        {b.orderType}
                                      </span>
                                    )}
                                    {b.trader && (
                                      <span className="text-[10px] text-slate-400 truncate max-w-[110px]">
                                        {b.trader}
                                      </span>
                                    )}
                                    {isMe && (
                                      <span className="text-[8.5px] px-1 rounded bg-sky-500/30 border border-sky-400/50 text-sky-200 font-black">
                                        YOU
                                      </span>
                                    )}
                                  </div>
                                  <span className="relative text-slate-200 font-bold shrink-0">
                                    {b.size.toLocaleString()} sh
                                  </span>
                                </div>
                              );
                            })
                          ) : orderBook.isCloudBook ? (
                            <div className="text-[10px] text-slate-500 text-center py-1">
                              No resting bids below market
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#07101f] border border-slate-800 p-3.5 space-y-2">
                      <div className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                        Live Exchange Tape
                      </div>
                      <div className="space-y-1 max-h-[240px] overflow-y-auto font-mono-num text-[11px]">
                        {snapshot.tape.length === 0 ? (
                          <div className="text-slate-500 italic py-4 text-center">
                            Execute a trade or summon a Press Conference to print live tape!
                          </div>
                        ) : (
                          snapshot.tape.slice(0, 16).map((t, i) => (
                            <div
                              key={`${t.ticker}-${i}`}
                              className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-950/65 border border-slate-800/70"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`font-black shrink-0 ${
                                    t.side === 'BUY' || t.side === 'COVER' || t.side === 'OPT_BUY'
                                      ? 'text-emerald-400'
                                      : 'text-rose-400'
                                  }`}
                                >
                                  {t.side} ${t.ticker}
                                </span>
                                {t.trader && (
                                  <span className="text-[10px] text-slate-400 truncate max-w-[100px]">
                                    · {t.trader}
                                  </span>
                                )}
                              </div>
                              <span className="text-slate-300 shrink-0">
                                {Math.round(t.shares)} @ ${t.price.toFixed(2)}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* ==================== TAB 2: DILLYCAST PREDICTION ARENA ==================== */}
        {tab === 'kalshi' && (
          <div className="space-y-4">
            <div className="dx-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[10px] uppercase tracking-widest font-black text-sky-400">
                  DillyCast Event Contracts · Regulated by Dilly Exchange
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-black text-white">
                  DillyCast YES / NO Prediction Markets
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Buy <b>YES</b> or <b>NO</b> contracts priced 5¢–95¢. Winning contracts automatically settle at <b>$1.00 each</b>! Bet on Dilly AI, Press Conferences, Titan Clashes &amp; live Empire Tycoon players!
                </p>
              </div>
              <div className="flex items-center gap-1.5 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400 px-2">Stake:</span>
                {[100, 500, 2500, 10000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setKalshiStake(amt)}
                    className={`px-2.5 py-1 rounded-lg font-mono-num text-xs font-extrabold cursor-pointer ${
                      kalshiStake === amt
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    ${amt >= 1000 ? `${amt / 1000}K` : amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {snapshot.predictions.map((pm) => {
                const yesCents = Math.round(pm.yesPrice * 100);
                const noCents = 100 - yesCents;
                const estYesPayout = Math.floor(kalshiStake / Math.max(0.05, pm.yesPrice));
                const estNoPayout = Math.floor(kalshiStake / Math.max(0.05, pm.noPrice));
                return (
                  <div
                    key={pm.id}
                    className="dx-panel rounded-2xl p-4 flex flex-col justify-between gap-4 border-sky-500/20"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num">
                        <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/35 text-sky-300 font-black uppercase">
                          {pm.category}
                        </span>
                        <span className="text-amber-300 font-bold">
                          Settles in {pm.remainingSec}s · Vol {formatUsd(pm.volumeUsd)}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-white leading-snug">
                        {pm.title}
                      </h3>
                      <p className="text-xs text-slate-400">{pm.subtitle}</p>

                      {/* Live Implied Probability Gauge */}
                      <div className="space-y-1">
                        <div className="flex justify-between font-mono-num text-xs font-black">
                          <span className="text-emerald-400">YES {yesCents}%</span>
                          <span className="text-rose-400">NO {noCents}%</span>
                        </div>
                        <div className="h-2.5 rounded-full bg-rose-500/50 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-300"
                            style={{ width: `${yesCents}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        id={`kalshi-yes-${pm.id}`}
                        data-kalshi-yes="1"
                        disabled={profile.cash < kalshiStake}
                        onClick={() => placeKalshiBet(pm.id, 'YES', kalshiStake)}
                        className="py-2.5 px-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 border border-emerald-400/50 text-center cursor-pointer transition"
                      >
                        <div className="font-mono-num text-xs font-black text-emerald-300">
                          BUY YES · {yesCents}¢
                        </div>
                        <div className="font-mono-num text-[10px] text-emerald-200/80">
                          Pays {formatUsd(estYesPayout)}
                        </div>
                      </button>

                      <button
                        type="button"
                        id={`kalshi-no-${pm.id}`}
                        data-kalshi-no="1"
                        disabled={profile.cash < kalshiStake}
                        onClick={() => placeKalshiBet(pm.id, 'NO', kalshiStake)}
                        className="py-2.5 px-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 disabled:opacity-35 border border-rose-400/50 text-center cursor-pointer transition"
                      >
                        <div className="font-mono-num text-xs font-black text-rose-300">
                          BUY NO · {noCents}¢
                        </div>
                        <div className="font-mono-num text-[10px] text-rose-200/80">
                          Pays {formatUsd(estNoPayout)}
                        </div>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active Open DillyCast Contracts */}
            <div className="dx-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-white">
                  Your Active DillyCast Contracts ({profile.kalshiBets.length})
                </h3>
                <span className="font-mono-num text-xs text-slate-300">
                  Record: <b className="text-emerald-400">{profile.kalshiWins}W</b> -{' '}
                  <b className="text-rose-400">{profile.kalshiLosses}L</b>
                </span>
              </div>
              {profile.kalshiBets.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No open event contracts yet — pick YES or NO on any prediction market above!
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {profile.kalshiBets.map((b) => (
                    <div
                      key={b.id}
                      className="dx-card rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded font-mono-num text-[10px] font-black ${
                              b.side === 'YES'
                                ? 'bg-emerald-500/25 text-emerald-300'
                                : 'bg-rose-500/25 text-rose-300'
                            }`}
                          >
                            {b.side} ×{b.contracts}
                          </span>
                          <span className="font-mono-num text-slate-400">
                            @ {Math.round(b.entryPrice * 100)}¢
                          </span>
                        </div>
                        <div className="text-slate-200 font-semibold truncate mt-1">{b.title}</div>
                      </div>
                      <div className="text-right font-mono-num shrink-0">
                        <div className="text-slate-400 text-[10px]">Payout if {b.side}</div>
                        <div className="text-amber-300 font-black">{formatUsd(b.contracts)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 3: LIVE EMPIRE TYCOON PLAYER VENTURES ==================== */}
        {tab === 'ventures' && (
          <div className="space-y-4">
            <div className="dx-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 border-amber-500/30">
              <div className="max-w-2xl">
                <div className="text-[10px] uppercase tracking-widest font-black text-amber-400">
                  Cross-Game Equity Exchange · Empire Tycoon Live Feed
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-black text-white mt-0.5">
                  Buy Into Live Empire Tycoon Players&apos; Companies
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Every connected <b>Empire Tycoon</b> player automatically lists their corporation here! As they build businesses, gild franchises, and skyrocket their valuation, their share price climbs in real time. Open Empire Tycoon in another tab or connect to Dilly Cloud to watch live players appear!
                </p>
              </div>
              <a
                href="../empire-tycoon/index.html"
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black text-xs inline-flex items-center gap-1.5"
              >
                <Zap className="w-4 h-4" />
                <span>Open Empire Tycoon in New Tab ↗</span>
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {snapshot.ventures.map((v) => {
                const hold = profile.ventureHoldings[v.id];
                const owned = hold?.shares || 0;
                const up = v.changePct >= 0;
                const hist = v.history.length >= 2 ? v.history : [v.sharePrice, v.sharePrice];
                const minP = Math.min(...hist);
                const maxP = Math.max(...hist, minP + 0.01);
                const pts = hist
                  .map((val, i) => {
                    const x = (i / Math.max(1, hist.length - 1)) * 100;
                    const y = 26 - ((val - minP) / (maxP - minP)) * 22;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');

                return (
                  <div
                    key={v.id}
                    data-venture-id={v.id}
                    className={`dx-panel rounded-2xl p-4 flex flex-col justify-between gap-3 ${
                      v.isLivePlayer ? 'border-emerald-400/60 shadow-[0_0_24px_rgba(16,185,129,0.14)]' : ''
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-num text-xs font-black px-2 py-0.5 rounded bg-amber-400/20 text-amber-300">
                            ${v.ticker}
                          </span>
                          {v.isLivePlayer ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 text-[10px] font-black uppercase">
                              ● LIVE PLAYER
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 uppercase font-bold">
                              AI Tycoon
                            </span>
                          )}
                        </div>
                        <span className={`font-mono-num text-xs font-bold ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {up ? '+' : ''}
                          {v.changePct.toFixed(2)}%
                        </span>
                      </div>

                      <div>
                        <h3 className="font-display text-lg font-black text-white truncate">
                          {v.companyName}
                        </h3>
                        <div className="text-xs text-slate-400">
                          Founder: <b className="text-slate-200">{v.playerName}</b> · Prestige #{v.prestigeCount}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs font-mono-num bg-slate-950/70 rounded-xl p-2.5 border border-slate-800">
                        <div>
                          <div className="text-[9px] text-slate-400 uppercase">Share Px</div>
                          <div className="text-amber-300 font-black">${v.sharePrice.toFixed(2)}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-400 uppercase">Valuation</div>
                          <div className="text-white font-bold">{v.valuationDisplay}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-400 uppercase">Cashflow</div>
                          <div className="text-emerald-300 font-bold">{v.rpsDisplay}</div>
                        </div>
                      </div>

                      <svg viewBox="0 0 100 30" className="w-full h-8 overflow-visible">
                        <polyline
                          fill="none"
                          stroke={up ? '#34d399' : '#f43f5e'}
                          strokeWidth="2.2"
                          points={pts}
                        />
                      </svg>

                      {owned > 0 && (
                        <div className="flex justify-between text-xs font-mono-num text-sky-300">
                          <span>Your Stake: {owned} shares</span>
                          <span>Value: {formatUsd(owned * v.sharePrice)}</span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        data-buy-venture={v.id}
                        disabled={profile.cash < v.sharePrice}
                        onClick={() => tradeVenture(v.id, true, 1)}
                        className="py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold cursor-pointer"
                      >
                        Buy 1
                      </button>
                      <button
                        type="button"
                        disabled={profile.cash < v.sharePrice * 10}
                        onClick={() => tradeVenture(v.id, true, 10)}
                        className="py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold cursor-pointer"
                      >
                        Buy 10
                      </button>
                      <button
                        type="button"
                        disabled={owned <= 0}
                        onClick={() => tradeVenture(v.id, false, owned)}
                        className="py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 disabled:opacity-35 border border-rose-400/40 text-rose-300 text-xs font-extrabold cursor-pointer"
                      >
                        Sell All
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== TAB 4: TRADING PIT, PORTFOLIO & DILLY CLOUD ==================== */}
        {tab === 'pit' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Dilly Cloud Connection + Portfolio Ledger */}
            <div className="lg:col-span-7 space-y-4">
              <div className="dx-panel rounded-2xl p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-lg font-black text-white">
                    ☁️ Dilly Cloud Live Exchange
                  </h2>
                  <span className="font-mono-num text-xs text-emerald-300">
                    {wsStatus === 'rust' ? `● LIVE (${snapshot.online} Connected)` : 'Local Simulation Active'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                      Trader Name
                    </label>
                    <input
                      type="text"
                      value={profile.name}
                      onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value.slice(0, 26) }))}
                      className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white"
                    />
                  </div>
                  <div className="sm:col-span-4 flex items-center gap-2 px-3 py-2.5 sm:py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 min-h-[42px]">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        wsStatus === 'rust' ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400'
                      }`}
                    />
                    <span className="font-semibold truncate">
                      {wsStatus === 'rust' ? 'Dilly Cloud Streaming' : 'Powered by Dilly Cloud'}
                    </span>
                  </div>
                  <div className="sm:col-span-3 flex items-end">
                    {wsStatus === 'rust' ? (
                      <button
                        type="button"
                        onClick={disconnectRust}
                        className="w-full py-2.5 sm:py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer min-h-[42px]"
                      >
                        Disconnect
                      </button>
                    ) : (
                      <button
                        type="button"
                        id="btn-dx-connect"
                        onClick={() => connectRust()}
                        className="w-full py-2.5 sm:py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black cursor-pointer min-h-[42px]"
                      >
                        Connect to Dilly Cloud
                      </button>
                    )}
                  </div>
                </div>
                {wsError && <div className="text-xs text-amber-300">{wsError}</div>}
                <div className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 text-xs text-slate-400 leading-relaxed">
                  Real-time order books, live DX-TV press conferences, DillyCast event markets, Empire Tycoon player IPOs, and Wall Street trading pit chat run on <b className="text-slate-200">Dilly Cloud</b>.
                </div>
              </div>

              {/* Account Portfolio Summary */}
              <div className="dx-panel rounded-2xl p-4 sm:p-5 space-y-3">
                <h3 className="font-display font-bold text-base text-white">Account Statement</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono-num">
                  <div className="dx-card rounded-xl p-3">
                    <div className="text-[10px] text-slate-400 uppercase">Unrealized P&amp;L</div>
                    <div className={unrealizedStockPnl >= 0 ? 'text-emerald-400 font-black text-sm' : 'text-rose-400 font-black text-sm'}>
                      {unrealizedStockPnl >= 0 ? '+' : ''}
                      {formatUsd(unrealizedStockPnl)}
                    </div>
                  </div>
                  <div className="dx-card rounded-xl p-3">
                    <div className="text-[10px] text-slate-400 uppercase">Realized P&amp;L</div>
                    <div className={profile.realizedPnl >= 0 ? 'text-emerald-400 font-black text-sm' : 'text-rose-400 font-black text-sm'}>
                      {profile.realizedPnl >= 0 ? '+' : ''}
                      {formatUsd(profile.realizedPnl)}
                    </div>
                  </div>
                  <div className="dx-card rounded-xl p-3">
                    <div className="text-[10px] text-slate-400 uppercase">Dividends</div>
                    <div className="text-amber-300 font-black text-sm">{formatUsd(profile.dividendsEarned)}</div>
                  </div>
                  <div className="dx-card rounded-xl p-3">
                    <div className="text-[10px] text-slate-400 uppercase">DillyCast W/L</div>
                    <div className="text-sky-300 font-black text-sm">
                      {profile.kalshiWins}W - {profile.kalshiLosses}L
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Leaderboard + Live Trading Pit Chat */}
            <div className="lg:col-span-5 space-y-4">
              <div id="dx-global-leaderboard" className="dx-panel rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-400" />
                    <span>Global Wall Street Leaderboard</span>
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono-num text-[10px] font-black ${
                        wsStatus === 'rust'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {wsStatus === 'rust' ? '● LIVE' : 'CLOUD'}
                    </span>
                    <button
                      type="button"
                      id="btn-dx-refresh-lb"
                      onClick={() => void fetchLiveLeaderboard()}
                      className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer"
                    >
                      ↻ Refresh
                    </button>
                  </div>
                </div>
                {leaderboard.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    Waiting for live traders on Dilly Cloud… Place a trade or sign in to appear on the Global Wall Street Leaderboard!
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {leaderboard.slice(0, 10).map((r, i) => {
                      const isMe = r.name.toLowerCase() === profile.name.toLowerCase();
                      return (
                        <div
                          key={`${r.name}-${i}`}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                            isMe
                              ? 'bg-[#00a0df]/15 border-[#00a0df]/50'
                              : 'bg-slate-950/70 border-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono-num font-black text-amber-400 w-5 shrink-0">#{i + 1}</span>
                            <span className="font-bold text-white truncate">{r.name}</span>
                            {isMe && (
                              <span className="px-1 rounded bg-[#00a0df] text-slate-950 text-[9px] font-black">
                                YOU
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400 hidden sm:inline truncate">{r.rankTitle}</span>
                          </div>
                          <span className="font-mono-num font-extrabold text-emerald-300 shrink-0">
                            {formatUsd(r.netWorth)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="dx-panel rounded-2xl p-4 space-y-2.5">
                <h3 className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-amber-400" />
                  <span>Live Trading Pit Chat</span>
                </h3>
                <div className="h-40 overflow-y-auto rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-1.5 text-xs">
                  {chat.map((c) => (
                    <div key={c.id} className="text-slate-200">
                      <b className="text-amber-300 mr-1.5">{c.from}:</b>
                      <span>{c.text}</span>
                    </div>
                  ))}
                </div>
                <form
                  className="flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    const txt = chatInput.trim();
                    setChatInput('');
                    if (wsRef.current?.readyState === WebSocket.OPEN) {
                      wsRef.current.send(JSON.stringify({ type: 'chat', text: txt }));
                    } else {
                      setChat((prev) => [...prev.slice(-39), { id: chatSeq++, from: profile.name, text: txt }]);
                    }
                  }}
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Shout to the trading pit…"
                    className="flex-1 px-3 py-2 sm:py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-xs text-white min-w-0"
                  />
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="px-3.5 py-2 sm:py-1.5 rounded-xl bg-emerald-400 text-slate-950 cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Standalone Dilly Stock Market Website Footer */}
      <footer
        id="dx-site-footer"
        className="border-t border-slate-800/80 bg-[#040710] text-slate-400 pb-24 lg:pb-8"
      >
        <div className="max-w-[1560px] mx-auto px-3 sm:px-5 py-7 grid grid-cols-1 md:grid-cols-12 gap-6 text-xs">
          <div className="md:col-span-5 space-y-2">
            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-sm text-white tracking-tight">
                DILLY <span className="text-emerald-400">STOCK MARKET</span>
              </span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 font-mono-num text-[9px] font-black text-emerald-300">
                DX
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed max-w-md">
              Independent financial portal for real-time equities, live benchmark indices, Black-Scholes options chains, DillyCast prediction contracts, and public IPO listings on Dilly Cloud.
            </p>
            <p className="text-[11px] text-slate-500">
              Simulated continuous 24/7 market exchange for entertainment and educational strategy. No real-money securities are offered.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
              Market Sections
            </div>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  ['overview', 'Market Overview'],
                  ['stocks', 'Trade & Charts Terminal'],
                  ['kalshi', 'DillyCast Prediction Markets'],
                  ['ventures', 'IPO & Venture Listings'],
                  ['pit', 'Portfolio & Trading Floor'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={`ft-${id}`}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-left text-slate-400 hover:text-emerald-300 cursor-pointer w-fit"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-4 space-y-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
              Dilly Network
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <a href="../dilly-ai/" className="inline-flex items-center gap-1 text-slate-300 hover:text-emerald-300">
                <span>Dilly AI 2.0</span>
                <ArrowUpRight className="w-3 h-3" />
              </a>
              <a href="../dilly-studios.html" className="inline-flex items-center gap-1 text-slate-300 hover:text-emerald-300">
                <span>Dilly Studios</span>
                <ArrowUpRight className="w-3 h-3" />
              </a>
              <a href="../dilly-deli/" className="inline-flex items-center gap-1 text-slate-300 hover:text-emerald-300">
                <span>Dilly Deli</span>
                <ArrowUpRight className="w-3 h-3" />
              </a>
              <a href="../index.html" className="inline-flex items-center gap-1 text-slate-300 hover:text-emerald-300">
                <span>Dilly Gaming</span>
                <ArrowUpRight className="w-3 h-3" />
              </a>
              <a href="../empire-tycoon/index.html" className="inline-flex items-center gap-1 text-slate-300 hover:text-amber-300">
                <span>Empire Tycoon</span>
                <ArrowUpRight className="w-3 h-3" />
              </a>
            </div>
            <div className="pt-2 text-[11px] text-slate-500">
              © Dilly Stock Market (DX) · Powered by Dilly Cloud
            </div>
          </div>
        </div>
      </footer>

      {/* Native-Style Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-800/90 bg-[#050914]/96 backdrop-blur-xl px-1.5 pt-1.5 pb-safe"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {(
            [
              ['overview', 'Markets', Globe, null],
              ['stocks', 'Trade', BarChart3, null],
              ['kalshi', 'Cast', Sparkles, snapshot.predictions.length],
              ['ventures', 'IPOs', Building2, snapshot.ventures.some((v) => v.isLivePlayer) ? 'LIVE' : snapshot.ventures.length],
              ['pit', 'Desk', Trophy, null],
            ] as const
          ).map(([id, label, Icon, badge]) => {
            const active = tab === id;
            return (
              <button
                key={`mob-${id}`}
                id={`dx-mob-tab-${id}`}
                type="button"
                onClick={() => {
                  setTab(id);
                  window.scrollTo(0, 0);
                }}
                className={`relative flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl text-[10px] font-extrabold transition cursor-pointer min-h-[48px] ${
                  active
                    ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/35'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 mb-0.5 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                <span className="truncate">{label}</span>
                {badge !== null && (
                  <span
                    className={`absolute top-1 right-1 px-1 rounded-full font-mono-num text-[8px] font-black leading-tight ${
                      badge === 'LIVE'
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-slate-800 text-amber-300 border border-slate-700'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <AccountModal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        user={authUser}
        devices={authDevices}
        saves={authSaves}
        games={authGames}
        busy={authBusy}
        error={authError}
        onClearError={() => setAuthError(null)}
        syncState={syncState}
        lastSyncedAt={lastSyncedAt}
        lastRevision={lastRevision}
        lastSyncedDevice={lastSyncedDevice}
        onRegister={handleRegister}
        onLogin={handleLogin}
        onLogout={handleLogout}
        onUpdateProfile={handleUpdateProfile}
        onRevokeDevice={handleRevokeDevice}
        onPushCloud={() => pushDxCloudSave(false)}
        onPullCloud={async () => (await pullDxCloudSave(false)) === 'loaded'}
      />

      {/* Floating Notification Toasts (Positioned cleanly above mobile bottom bar, tap to dismiss) */}
      <div className="fixed bottom-20 inset-x-3 sm:inset-x-auto sm:bottom-4 sm:right-4 z-50 flex flex-col gap-2 sm:max-w-xs sm:w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
            className={`pointer-events-auto cursor-pointer px-3.5 py-2.5 rounded-xl border shadow-2xl backdrop-blur-md text-xs ${
              t.tone === 'gold'
                ? 'bg-[#1c1404]/95 border-amber-400/60 text-amber-100'
                : t.tone === 'rose'
                  ? 'bg-[#21070d]/95 border-rose-500/60 text-rose-100'
                  : t.tone === 'sky'
                    ? 'bg-[#071828]/95 border-sky-400/60 text-sky-100'
                    : 'bg-[#061c14]/95 border-emerald-400/60 text-emerald-100'
            }`}
          >
            <div className="font-extrabold">{t.title}</div>
            <div className="text-[11px] opacity-85 mt-0.5">{t.body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
