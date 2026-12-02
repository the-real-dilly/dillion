import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Building2,
  Cloud,
  Flame,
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
import { CandlestickChart } from './components/CandlestickChart';
import { PressConferenceBanner } from './components/PressConferenceBanner';
import {
  LocalExchangeEngine,
  formatUsd,
  getTraderRank,
  loadProfile,
  saveProfile,
} from './engine/localExchange';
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
  TraderLeaderRow,
  TraderProfile,
} from './types';

type DxTab = 'stocks' | 'kalshi' | 'ventures' | 'pit';
type OrderMode = 'BUY' | 'SELL' | 'SHORT' | 'COVER';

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

  const [snapshot, setSnapshot] = useState<ExchangeSnapshot>(() => localEngineRef.current!.snapshot());
  const [tab, setTab] = useState<DxTab>('stocks');
  const [selectedTicker, setSelectedTicker] = useState<string>('DLAI');
  const [orderMode, setOrderMode] = useState<OrderMode>('BUY');
  const [shareQty, setShareQty] = useState<number>(10);
  const [leverage, setLeverage] = useState<number>(1);
  const [kalshiStake, setKalshiStake] = useState<number>(500);
  const [mobileBookTab, setMobileBookTab] = useState<'book' | 'tape'>('book');

  // Live Rust WebSocket state
  const [wsStatus, setWsStatus] = useState<'local' | 'connecting' | 'rust'>('local');
  const [wsError, setWsError] = useState<string | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [leaderboard, setLeaderboard] = useState<TraderLeaderRow[]>([
    { name: 'Dill Buffett', netWorth: 2_450_000, rankTitle: 'Dilly Exchange Sovereign' },
    { name: 'Brine Capital LP', netWorth: 1_180_000, rankTitle: 'Hedge Fund Titan' },
    { name: 'DillyCast Queen', netWorth: 640_000, rankTitle: 'Floor Shark' },
    { name: 'Option Pickle', netWorth: 315_000, rankTitle: 'Day Trader' },
  ]);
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
    return nw;
  }, []);

  const netWorth = useMemo(() => computeNetWorth(profile, snapshot), [profile, snapshot, computeNetWorth]);
  const rank = useMemo(() => getTraderRank(netWorth), [netWorth]);

  const disconnectRust = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        /* ignore */
      }
      wsRef.current = null;
    }
    setWsStatus('local');
    setPingMs(null);
  }, []);

  const connectRust = useCallback(
    (urlOverride?: string) => {
      disconnectRust();
      const target = (urlOverride || profileRef.current.serverUrl || 'ws://127.0.0.1:8087').trim();
      if (urlOverride) {
        setProfile((p) => ({ ...p, serverUrl: target }));
      }
      setWsStatus('connecting');
      setWsError(null);
      try {
        const ws = new WebSocket(target);
        wsRef.current = ws;

        ws.onopen = () => {
          setWsStatus('rust');
          setWsError(null);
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
          pushToast('Rust Exchange Connected!', `Live market feed streaming from ${target}`, 'sky');
        };

        ws.onmessage = (ev) => {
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
                  nextPressIn: msg.nextPressIn,
                  press: msg.press ?? null,
                  stocks: Array.isArray(msg.stocks) ? msg.stocks : [],
                  ventures: Array.isArray(msg.ventures) ? msg.ventures : [],
                  predictions: Array.isArray(msg.predictions) ? msg.predictions : [],
                  tape: Array.isArray(msg.tape) ? msg.tape : [],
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
          setWsError(`Rust server offline at ${target} — running full local exchange seamlessly!`);
        };

        ws.onclose = () => {
          setWsStatus('local');
          setPingMs(null);
        };
      } catch {
        setWsStatus('local');
        setWsError('Invalid WebSocket URL.');
      }
    },
    [disconnectRust, computeNetWorth, pushToast, settleKalshiOutcome, payQuarterlyDividends],
  );

  // Auto-connect if ?ws= query param is provided
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('ws');
      if (q && (q.startsWith('ws://') || q.startsWith('wss://'))) {
        connectRust(q);
      }
    }
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, [connectRust]);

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

  // Execute Stock Order (BUY / SELL / SHORT / COVER with 1x-5x Margin!)
  const executeStockOrder = useCallback(
    (ticker: string, mode: OrderMode, qty: number, lev = 1): boolean => {
      const st = snapRef.current.stocks.find((s) => s.ticker === ticker);
      if (!st || qty <= 0) return false;
      const p = profileRef.current;

      if (mode === 'BUY') {
        const cost = st.price * qty;
        if (p.cash < cost) return false;
        setProfile((prev) => {
          const cur = prev.longs[ticker] ?? { shares: 0, avgCost: 0 };
          const totalShares = cur.shares + qty;
          const avgCost = (cur.shares * cur.avgCost + cost) / totalShares;
          return {
            ...prev,
            cash: prev.cash - cost,
            longs: { ...prev.longs, [ticker]: { shares: totalShares, avgCost } },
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
        setProfile((prev) => {
          const nextShorts = { ...prev.shorts };
          delete nextShorts[ticker];
          return {
            ...prev,
            cash: prev.cash + returned,
            realizedPnl: prev.realizedPnl + pnl,
            shorts: nextShorts,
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
      return true;
    },
    [pushToast, sendWsOrLocal],
  );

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
      return true;
    },
    [pushToast, sendWsOrLocal],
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
      return true;
    },
    [pushToast, sendWsOrLocal],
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

  const changeAuthServerUrl = useCallback((rawUrl: string) => {
    const clean = rawUrl.trim().replace(/\/+$/, '');
    if (!clean) return;
    setAuthServerUrl(clean);
    authServerRef.current = clean;
    try {
      localStorage.setItem('dilly_id_server_url_v1', clean);
    } catch {
      /* ignore */
    }
    if (authTokenRef.current && authUserRef.current) {
      saveStoredSession({
        serverUrl: clean,
        token: authTokenRef.current,
        user: authUserRef.current,
        deviceName: deviceNameRef.current,
      });
    }
  }, []);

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
        );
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
            `Dilly Exchange rev #${data.revision} saved to Spring Boot cloud.`,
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
          `Signed in as @${data.user.username}. Portfolio backed up across devices.`,
          'emerald',
        );
        return true;
      } catch {
        setAuthBusy(false);
        setSyncState('offline');
        setAuthError(`Could not reach Spring Boot Auth Server at ${srv}.`);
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
            'Local trading portfolio uploaded as your initial cloud save.',
            'emerald',
          );
        }
        return true;
      } catch {
        setAuthBusy(false);
        setSyncState('offline');
        setAuthError(`Could not reach Spring Boot Auth Server at ${srv}.`);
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
        setAuthError('Could not reach Spring Boot Auth Server.');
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

  // Synthetic realistic Level-2 Order Book ladder around live spread
  const orderBook = useMemo(() => {
    if (!activeStock) return { asks: [], bids: [] };
    const p = activeStock.price;
    const step = Math.max(0.05, +(p * 0.0012).toFixed(2));
    const asks = [5, 4, 3, 2, 1].map((i) => ({
      price: +(p + step * i).toFixed(2),
      size: Math.round(120 + ((i * 73 + snapshot.tick * 17) % 420)),
    }));
    const bids = [1, 2, 3, 4, 5].map((i) => ({
      price: +(p - step * i).toFixed(2),
      size: Math.round(130 + ((i * 61 + snapshot.tick * 23) % 440)),
    }));
    return { asks, bids };
  }, [activeStock, snapshot.tick]);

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
                onClick={() => {
                  setSelectedTicker(st.ticker);
                  setTab('stocks');
                }}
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

      {/* Institutional Header (Compact on Mobile, Full Terminal on Desktop) */}
      <header className="sticky top-0 z-30 bg-[#060a15]/95 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-[1560px] mx-auto px-3 sm:px-5 py-2 sm:py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 sm:gap-3">
          {/* Row 1 on Mobile: Brand + Connection + Sound */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <a
                href="../index.html"
                aria-label="Back to Dilly Gaming Studio"
                className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 inline-flex items-center gap-1 shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Studio</span>
              </a>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <h1 className="font-display text-sm sm:text-xl font-bold tracking-tight text-white truncate">
                    DILLY <span className="text-emerald-400">EXCHANGE</span>
                  </h1>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono-num text-[9px] sm:text-[10px] font-black text-emerald-300 shrink-0">
                    DX
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 hidden sm:block">
                  Global Stock Exchange · DillyCast Predictions · Live Empire Tycoon IPOs
                </div>
              </div>
            </div>

            {/* Mobile-only right utility cluster (keeps header slim on phones!) */}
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
                onClick={() => setTab('pit')}
                className={`px-2 py-1.5 rounded-xl border text-[11px] font-mono-num font-bold inline-flex items-center gap-1 cursor-pointer ${
                  wsStatus === 'rust'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {wsStatus === 'rust' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3 text-amber-400" />}
                <span>{wsStatus === 'rust' ? `${pingMs ?? 1}ms` : 'Local'}</span>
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

          {/* Account Equity Strip (Compact 2-col bar on Mobile, Inline on Desktop) */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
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
            <div className="hidden md:block px-2.5 py-1 rounded-xl bg-slate-900/90 border border-slate-800">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Rank</div>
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
              onClick={() => setTab('pit')}
              className={`hidden lg:inline-flex px-2.5 py-1.5 rounded-xl border text-xs font-mono-num font-bold items-center gap-1.5 cursor-pointer ${
                wsStatus === 'rust'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {wsStatus === 'rust' ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5 text-amber-400" />}
              <span>{wsStatus === 'rust' ? `Rust Live · ${pingMs ?? 1}ms` : 'Local Engine'}</span>
            </button>

            <a
              href="../empire-tycoon/index.html"
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 font-bold text-xs"
            >
              <span>Empire Tycoon</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>

            <button
              type="button"
              onClick={() => setProfile((p) => ({ ...p, muted: !p.muted }))}
              className="hidden lg:inline-flex p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              {profile.muted ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Desktop Navigation Tabs (Mobile uses Native Bottom Tab Bar below!) */}
        <nav className="hidden lg:flex max-w-[1560px] mx-auto px-5 pb-2 gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              ['stocks', `📈 Stock Market (${snapshot.stocks.length})`, BarChart3],
              ['kalshi', `🔮 DillyCast (${snapshot.predictions.length})`, Sparkles],
              ['ventures', `🏛️ Tycoon Ventures (${snapshot.ventures.length})`, Building2],
              ['pit', '🏆 Pit, Portfolio & Rust Server', Trophy],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              id={`dx-tab-${id}`}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer ${
                tab === id
                  ? 'bg-emerald-400 text-slate-950 shadow'
                  : 'bg-slate-900/90 border border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content Workspace (Extra bottom clearance on mobile for Bottom Tab Bar) */}
      <main className="flex-1 max-w-[1560px] w-full mx-auto px-3 sm:px-5 py-3 sm:py-4 pb-24 lg:pb-6 space-y-3 sm:space-y-4">
        {/* DX-TV Live Fake Press Conference Stage (Always Visible Above Workspace!) */}
        <PressConferenceBanner
          press={snapshot.press}
          nextPressIn={snapshot.nextPressIn}
          selectedTicker={selectedTicker}
          onTriggerPress={triggerPressConf}
          onFocusTicker={(tk) => {
            setSelectedTicker(tk);
            setTab('stocks');
          }}
          onJumpKalshi={() => setTab('kalshi')}
        />

        {/* ==================== TAB 1: GLOBAL STOCK MARKET TERMINAL ==================== */}
        {tab === 'stocks' && activeStock && (
          <div className="space-y-3 lg:space-y-0">
            {/* Mobile-Only Horizontal Swipeable Quick-Ticker Bar (instant 1-tap switching above chart!) */}
            <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3">
              {snapshot.stocks.map((st) => {
                const selected = st.ticker === activeStock.ticker;
                const up = st.changePct >= 0;
                const held = profile.longs[st.ticker]?.shares || 0;
                const shorted = profile.shorts[st.ticker]?.shares || 0;
                return (
                  <button
                    key={`mchip-${st.ticker}`}
                    type="button"
                    onClick={() => setSelectedTicker(st.ticker)}
                    className={`shrink-0 px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-emerald-500/20 border-emerald-400/75 shadow-sm'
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
                      {(held > 0 || shorted > 0) && (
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
            {/* Left Rail on Desktop / Order 3 on Mobile: Full World Market Cap Rank */}
            <aside className="order-3 lg:order-1 lg:col-span-3 dx-panel rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                  World Market Cap Rank
                </span>
                <span className="text-[10px] text-slate-400">Live 1Hz</span>
              </div>
              <div className="space-y-1.5 max-h-[380px] lg:max-h-[540px] overflow-y-auto pr-0.5">
                {snapshot.stocks.map((st) => {
                  const selected = st.ticker === activeStock.ticker;
                  const up = st.changePct >= 0;
                  const held = profile.longs[st.ticker]?.shares || 0;
                  const shorted = profile.shorts[st.ticker]?.shares || 0;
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
                          ? 'bg-emerald-500/15 border-emerald-400/60'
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
                        {(held > 0 || shorted > 0) && (
                          <span className="text-sky-300 font-bold">
                            {held > 0 ? `L:${held}` : ''} {shorted > 0 ? `S:${shorted}` : ''}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Center on Desktop / Order 1 on Mobile: Interactive Candlestick Chart + Level-2 Order Book + Trade Tape */}
            <section className="order-1 lg:order-2 lg:col-span-6 space-y-3 sm:space-y-4">
              <div className="dx-panel rounded-2xl p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                <div className="flex items-start justify-between gap-2 sm:gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="text-xl sm:text-2xl">{activeStock.ceoAvatar}</span>
                      <h2 className="font-display text-base sm:text-2xl font-black text-white leading-tight">
                        {activeStock.name}{' '}
                        <span className="font-mono-num text-emerald-400">${activeStock.ticker}</span>
                      </h2>
                      {activeStock.worldRank <= 3 && (
                        <span className="px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono-num text-[9px] sm:text-[10px] font-black">
                          #{activeStock.worldRank} TITAN
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                      CEO {activeStock.ceo} · Cap{' '}
                      <b className="text-amber-300 font-mono-num">
                        {activeStock.marketCapB >= 1000
                          ? `$${(activeStock.marketCapB / 1000).toFixed(2)}T`
                          : `$${activeStock.marketCapB.toFixed(0)}B`}
                      </b>{' '}
                      <span className="hidden sm:inline">
                        · {activeStock.sector} · Div {(activeStock.dividendYield * 100).toFixed(2)}%/90s
                      </span>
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

                <CandlestickChart
                  stock={activeStock}
                  entryPrice={myLong?.avgCost ?? myShort?.entryPrice ?? null}
                  entryLabel={myLong ? `LONG ${myLong.avgCost.toFixed(0)}` : myShort ? `SHRT ${myShort.entryPrice.toFixed(0)}` : undefined}
                />
              </div>

              {/* Mobile Toggle for Order Book / Live Tape (saves vertical scroll on phones) */}
              <div className="sm:hidden grid grid-cols-2 gap-1.5 bg-slate-950/90 p-1 rounded-xl border border-slate-800 text-xs font-extrabold">
                <button
                  type="button"
                  onClick={() => setMobileBookTab('book')}
                  className={`py-2 rounded-lg cursor-pointer ${
                    mobileBookTab === 'book' ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  Level-2 Book
                </button>
                <button
                  type="button"
                  onClick={() => setMobileBookTab('tape')}
                  className={`py-2 rounded-lg cursor-pointer ${
                    mobileBookTab === 'tape' ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  Live Tape ({snapshot.tape.length})
                </button>
              </div>

              {/* Level-2 Order Book + Live Trade Tape */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div className={`${mobileBookTab === 'book' ? 'block' : 'hidden'} sm:block dx-panel rounded-2xl p-3.5 space-y-2`}>
                  <div className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                    Level-2 Order Book · ${activeStock.ticker}
                  </div>
                  <div className="space-y-1 font-mono-num text-xs">
                    {orderBook.asks.map((a, i) => (
                      <div key={`ask-${i}`} className="relative flex justify-between px-2 py-0.5 rounded overflow-hidden">
                        <div
                          className="absolute inset-y-0 right-0 bg-rose-500/15"
                          style={{ width: `${Math.min(100, (a.size / 520) * 100)}%` }}
                        />
                        <span className="relative text-rose-400 font-bold">${a.price.toFixed(2)}</span>
                        <span className="relative text-slate-300">{a.size}</span>
                      </div>
                    ))}
                    <div className="border-y border-slate-800 py-1 text-center text-[11px] font-extrabold text-amber-300">
                      SPREAD · ${activeStock.price.toFixed(2)}
                    </div>
                    {orderBook.bids.map((b, i) => (
                      <div key={`bid-${i}`} className="relative flex justify-between px-2 py-0.5 rounded overflow-hidden">
                        <div
                          className="absolute inset-y-0 right-0 bg-emerald-500/15"
                          style={{ width: `${Math.min(100, (b.size / 520) * 100)}%` }}
                        />
                        <span className="relative text-emerald-400 font-bold">${b.price.toFixed(2)}</span>
                        <span className="relative text-slate-300">{b.size}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className={`${mobileBookTab === 'tape' ? 'block' : 'hidden'} sm:block dx-panel rounded-2xl p-3.5 space-y-2`}>
                  <div className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                    Live Exchange Tape
                  </div>
                  <div className="space-y-1 max-h-[210px] overflow-y-auto font-mono-num text-[11px]">
                    {snapshot.tape.length === 0 ? (
                      <div className="text-slate-500 italic py-4 text-center">
                        Execute a trade or summon a Press Conference to print live tape!
                      </div>
                    ) : (
                      snapshot.tape.slice(0, 12).map((t, i) => (
                        <div
                          key={`${t.ticker}-${i}`}
                          className="flex items-center justify-between px-2 py-1 rounded bg-slate-950/65 border border-slate-800/70"
                        >
                          <span
                            className={`font-black ${
                              t.side === 'BUY' || t.side === 'COVER' ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {t.side} ${t.ticker}
                          </span>
                          <span className="text-slate-300">
                            {Math.round(t.shares)} @ ${t.price.toFixed(2)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Right Desk on Desktop / Order 2 on Mobile: Institutional Order Ticket */}
            <aside className="order-2 lg:order-3 lg:col-span-3 dx-panel rounded-2xl p-3.5 sm:p-4 space-y-3.5 sm:space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-white">Order Ticket</h3>
                <span className="font-mono-num text-xs text-emerald-400 font-bold">${activeStock.ticker}</span>
              </div>

              <div className="grid grid-cols-4 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs sm:text-[11px] font-black">
                {(['BUY', 'SELL', 'SHORT', 'COVER'] as OrderMode[]).map((m) => (
                  <button
                    key={m}
                    id={`order-mode-${m}`}
                    type="button"
                    onClick={() => setOrderMode(m)}
                    className={`py-2.5 sm:py-1.5 rounded-lg cursor-pointer transition ${
                      orderMode === m
                        ? m === 'BUY' || m === 'COVER'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-rose-500 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              {/* Share Quantity (16px font on mobile prevents iOS Safari auto-zoom!) */}
              <div className="space-y-2">
                <label className="block text-[10px] uppercase font-bold text-slate-400">Shares</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={5000}
                  value={shareQty}
                  onChange={(e) => setShareQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono-num text-base sm:text-sm font-bold text-white"
                />
                <div className="grid grid-cols-5 gap-1.5 text-xs sm:text-[11px] font-mono-num">
                  {[1, 10, 50, 100].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setShareQty(q)}
                      className="py-2 sm:py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      if (orderMode === 'SELL') {
                        setShareQty(Math.max(1, myLong?.shares || 1));
                      } else if (orderMode === 'COVER') {
                        setShareQty(Math.max(1, myShort?.shares || 1));
                      } else if (orderMode === 'SHORT') {
                        setShareQty(
                          Math.max(
                            1,
                            Math.min(5000, Math.floor((profile.cash * leverage) / Math.max(0.01, activeStock.price))),
                          ),
                        );
                      } else {
                        setShareQty(
                          Math.max(1, Math.min(5000, Math.floor(profile.cash / Math.max(0.01, activeStock.price)))),
                        );
                      }
                    }}
                    className="py-2 sm:py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-300 font-black cursor-pointer"
                  >
                    MAX
                  </button>
                </div>
              </div>

              {/* Short Margin Leverage Selector */}
              {orderMode === 'SHORT' && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[10px] uppercase font-bold text-amber-300">
                    <span>Margin Leverage</span>
                    <span className="font-mono-num">{leverage}× Leverage</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 font-mono-num text-xs">
                    {[1, 2, 5].map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => setLeverage(lv)}
                        className={`py-2.5 sm:py-1.5 rounded-lg font-extrabold cursor-pointer ${
                          leverage === lv
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-900 border border-slate-700 text-slate-300'
                        }`}
                      >
                        {lv}×
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Order Summary Box */}
              <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5 text-xs font-mono-num">
                <div className="flex justify-between">
                  <span className="text-slate-400">Market Price</span>
                  <span className="text-white font-bold">${activeStock.price.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">
                    {orderMode === 'SHORT' ? 'Margin Required' : 'Est. Order Total'}
                  </span>
                  <span className="text-amber-300 font-extrabold">
                    {formatUsd(
                      orderMode === 'SHORT'
                        ? (activeStock.price * shareQty) / leverage
                        : activeStock.price * shareQty,
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Your Long Position</span>
                  <span className="text-emerald-300 font-bold">{myLong?.shares || 0} sh</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Your Short Position</span>
                  <span className="text-rose-300 font-bold">
                    {myShort ? `${myShort.shares} sh (${myShort.leverage}×)` : '0 sh'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                id="btn-submit-order"
                onClick={() => executeStockOrder(activeStock.ticker, orderMode, shareQty, leverage)}
                className={`w-full py-3.5 sm:py-3 rounded-xl font-display font-black text-sm tracking-wide cursor-pointer transition min-h-[48px] ${
                  orderMode === 'BUY' || orderMode === 'COVER'
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 hover:brightness-110'
                    : 'bg-gradient-to-r from-rose-600 to-pink-500 text-white hover:brightness-110'
                }`}
              >
                {orderMode === 'COVER'
                  ? `COVER ALL $${activeStock.ticker} SHORTS`
                  : `${orderMode} ${shareQty} $${activeStock.ticker}`}
              </button>

              {/* Current Stock Position Live P&L Card */}
              {(myLong || myShort) && (
                <div className="rounded-xl bg-slate-950/75 border border-sky-500/30 p-3 space-y-1.5 text-xs">
                  <div className="text-[10px] uppercase font-bold text-sky-300">Open Position P&amp;L</div>
                  {myLong && (
                    <div className="flex justify-between font-mono-num">
                      <span className="text-slate-300">Long ({myLong.shares} @ ${myLong.avgCost.toFixed(2)})</span>
                      <span
                        className={
                          activeStock.price >= myLong.avgCost
                            ? 'text-emerald-400 font-bold'
                            : 'text-rose-400 font-bold'
                        }
                      >
                        {activeStock.price >= myLong.avgCost ? '+' : ''}
                        {formatUsd((activeStock.price - myLong.avgCost) * myLong.shares)}
                      </span>
                    </div>
                  )}
                  {myShort && (
                    <div className="flex justify-between font-mono-num">
                      <span className="text-slate-300">Short ({myShort.shares} @ ${myShort.entryPrice.toFixed(2)})</span>
                      <span
                        className={
                          myShort.entryPrice >= activeStock.price
                            ? 'text-emerald-400 font-bold'
                            : 'text-rose-400 font-bold'
                        }
                      >
                        {myShort.entryPrice >= activeStock.price ? '+' : ''}
                        {formatUsd((myShort.entryPrice - activeStock.price) * myShort.shares * myShort.leverage)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </aside>
            </div>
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
                  Every connected <b>Empire Tycoon</b> player automatically lists their corporation here! As they build businesses, gild franchises, and skyrocket their valuation, their share price climbs in real time. Open Empire Tycoon in another tab or connect to the Rust server to watch live players appear!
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

        {/* ==================== TAB 4: TRADING PIT, PORTFOLIO & RUST BACKEND ==================== */}
        {tab === 'pit' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Rust Exchange Server Connection + Portfolio Ledger */}
            <div className="lg:col-span-7 space-y-4">
              <div className="dx-panel rounded-2xl p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-black text-white">
                    Dedicated Rust Dilly Exchange Server
                  </h2>
                  <span className="font-mono-num text-xs text-emerald-300">
                    {wsStatus === 'rust' ? `● LIVE (${snapshot.online} Connected)` : 'Local Simulation Active'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-4">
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
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">
                      Rust Exchange WS URL
                    </label>
                    <input
                      type="text"
                      value={profile.serverUrl}
                      onChange={(e) => setProfile((p) => ({ ...p, serverUrl: e.target.value }))}
                      className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono-num text-base sm:text-sm text-white"
                    />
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
                        Connect Rust WS
                      </button>
                    )}
                  </div>
                </div>
                {wsError && <div className="text-xs text-amber-300">{wsError}</div>}
                <pre className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 font-mono-num text-[11px] text-emerald-300 overflow-x-auto">
{`cd dilly-exchange/server
cargo run --release -- 8087`}
                </pre>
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
              <div className="dx-panel rounded-2xl p-4 space-y-2.5">
                <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400" />
                  <span>Top Dilly Exchange Traders</span>
                </h3>
                <div className="space-y-1.5">
                  {leaderboard.slice(0, 7).map((r, i) => (
                    <div
                      key={`${r.name}-${i}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-num font-black text-amber-400 w-5 shrink-0">#{i + 1}</span>
                        <span className="font-bold text-white truncate">{r.name}</span>
                        <span className="text-[10px] text-slate-400 hidden sm:inline truncate">{r.rankTitle}</span>
                      </div>
                      <span className="font-mono-num font-extrabold text-emerald-300 shrink-0">
                        {formatUsd(r.netWorth)}
                      </span>
                    </div>
                  ))}
                </div>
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

      {/* Native-Style Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-800/90 bg-[#050914]/96 backdrop-blur-xl px-2 pt-1.5 pb-safe"
      >
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          {(
            [
              ['stocks', 'Market', BarChart3, null],
              ['kalshi', 'DillyCast', Sparkles, snapshot.predictions.length],
              ['ventures', 'IPOs', Building2, snapshot.ventures.some((v) => v.isLivePlayer) ? 'LIVE' : snapshot.ventures.length],
              ['pit', 'Pit', Trophy, null],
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
                className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] font-extrabold transition cursor-pointer min-h-[48px] ${
                  active
                    ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/35'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 mb-0.5 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                <span>{label}</span>
                {badge !== null && (
                  <span
                    className={`absolute top-1 right-2 px-1 rounded-full font-mono-num text-[8px] font-black leading-tight ${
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
        serverUrl={authServerUrl}
        onChangeServerUrl={changeAuthServerUrl}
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
