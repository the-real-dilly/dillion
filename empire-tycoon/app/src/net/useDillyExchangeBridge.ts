import { create } from 'zustand';
import { D, Decimal, formatMoney, formatRate } from '../engine/decimal';
import {
  computeGlobalModifiers,
  getEmpireValuation,
  getTotalRevenuePerSec,
} from '../engine/economy';
import { useGameStore } from '../store/useGameStore';

export interface DxStock {
  ticker: string;
  name: string;
  sector: string;
  ceo: string;
  ceoAvatar: string;
  worldRank: number;
  price: number;
  changePct: number;
  marketCapB: number;
  candles: { t: number; o: number; h: number; l: number; c: number; v: number }[];
}

export interface DxPressEvent {
  id: number;
  phase: 'rumor' | 'verdict';
  remainingSec: number;
  ticker: string;
  company: string;
  ceo: string;
  ceoAvatar: string;
  teaser: string;
  headline: string;
  quote: string;
  journalistQ: string;
  bullish: boolean;
  shockPct: number;
}

export interface DxPrediction {
  id: number;
  category: string;
  title: string;
  subtitle: string;
  yesPrice: number;
  noPrice: number;
  volumeUsd: number;
  remainingSec: number;
}

export interface DxKalshiBet {
  id: string;
  marketId: number;
  title: string;
  side: 'YES' | 'NO';
  contracts: number;
  entryPrice: number;
}

interface DillyExchangeBridgeState {
  status: 'local' | 'connecting' | 'rust';
  serverUrl: string;
  online: number;
  pingMs: number | null;
  error: string | null;
  ventureId: string;
  nextPressIn: number;
  press: DxPressEvent | null;
  stocks: DxStock[];
  predictions: DxPrediction[];
  openBets: DxKalshiBet[];

  initBridge: () => void;
  setServerUrl: (url: string) => void;
  connectRust: (urlOverride?: string) => void;
  disconnectRust: () => void;
  tradeStock: (ticker: string, action: 'buy' | 'sell', shares: number) => boolean;
  betKalshi: (marketId: number, side: 'YES' | 'NO', stakeUsd: number) => boolean;
  triggerPressConf: (ticker?: string) => void;
}

const DEFAULT_STOCKS: DxStock[] = [
  { ticker: 'DLAI', name: 'Dilly AI Corp', sector: 'Frontier AI', ceo: 'Dill Gates', ceoAvatar: '🤖', worldRank: 1, price: 970, changePct: 1.8, marketCapB: 4850, candles: [] },
  { ticker: 'DLYG', name: 'Dilly Gaming Global', sector: 'Gaming & Esports', ceo: 'Commander Dilly', ceoAvatar: '🎮', worldRank: 2, price: 720, changePct: 1.2, marketCapB: 3600, candles: [] },
  { ticker: 'DELI', name: 'Dilly Deli Worldwide', sector: 'Food & Retail', ceo: 'Chef Brine', ceoAvatar: '🥪', worldRank: 3, price: 590, changePct: 0.9, marketCapB: 2950, candles: [] },
  { ticker: 'QNTX', name: 'Quantex Silicon Foundry', sector: 'Semiconductors', ceo: 'Dr. Elena Vance', ceoAvatar: '🔬', worldRank: 4, price: 412, changePct: 0.6, marketCapB: 1648, candles: [] },
  { ticker: 'ORBT', name: 'Orbital Transit Corp', sector: 'Aerospace', ceo: 'Capt. Sterling', ceoAvatar: '🚀', worldRank: 5, price: 260, changePct: -0.4, marketCapB: 780, candles: [] },
  { ticker: 'AERO', name: 'Helium-3 Galactic Mining', sector: 'Space Energy', ceo: 'Nova Vance', ceoAvatar: '☄️', worldRank: 6, price: 204, changePct: 1.1, marketCapB: 612, candles: [] },
  { ticker: 'BRNE', name: 'BrineBank Financial', sector: 'Banking', ceo: 'Victoria Sterling', ceoAvatar: '🏦', worldRank: 7, price: 180, changePct: 0.3, marketCapB: 540, candles: [] },
  { ticker: 'LMON', name: 'Lemonade Global Holdings', sector: 'Consumer', ceo: 'Maya Chen', ceoAvatar: '🍋', worldRank: 8, price: 105, changePct: 0.5, marketCapB: 420, candles: [] },
];

const LOCAL_PRESS: { ticker: string; company: string; ceo: string; ceoAvatar: string; teaser: string; headline: string; quote: string; journalistQ: string; shock: number }[] = [
  {
    ticker: 'DLAI',
    company: 'Dilly AI Corp',
    ceo: 'Dill Gates',
    ceoAvatar: '🤖',
    teaser: 'Dilly AI summons reporters for a surprise Silicon Brine keynote!',
    headline: "DILLY AI REVEALS 'BRINE-GPT 9' — 10× FASTER THAN EVERY RIVAL!",
    quote: "Our Pickle-Core neural cluster solved quantum finance before lunch.",
    journalistQ: "WSJ: 'Does Brine-GPT 9 already trade 40% of global equities?'",
    shock: 0.15,
  },
  {
    ticker: 'DLYG',
    company: 'Dilly Gaming Global',
    ceo: 'Commander Dilly',
    ceoAvatar: '🎮',
    teaser: 'Commander Dilly takes the neon esports podium with a golden prototype!',
    headline: 'DILLY GAMING SURPASSES 1.2 BILLION ACTIVE PLAYERS WORLDWIDE!',
    quote: 'Instant zero-download WebGL 2 worlds just crushed every record in gaming.',
    journalistQ: "IGN: 'Are two console acquisitions next?'",
    shock: 0.14,
  },
  {
    ticker: 'DELI',
    company: 'Dilly Deli Worldwide',
    ceo: 'Chef Brine',
    ceoAvatar: '🥪',
    teaser: 'Chef Brine wheels a silver platter onto the Dilly Deli global press stage!',
    headline: "DILLY DELI HITS 50,000 STORES WITH DRONE-DELIVERED 'SOVEREIGN REUBEN'!",
    quote: 'Our secret Kosher Dill Aioli hit 94% global customer retention.',
    journalistQ: "FT: 'Did Dilly Deli just overtake Big Oil in daily cash flow?'",
    shock: 0.13,
  },
];

let dxWs: WebSocket | null = null;
let bridgeBc: BroadcastChannel | null = null;
let bridgeLoopId: number | null = null;
let pingAt = 0;

function getStableVentureId(): string {
  try {
    const k = 'empire_tycoon_venture_id_v1';
    const ex = localStorage.getItem(k);
    if (ex) return ex;
    const fresh = `et_player_${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem(k, fresh);
    return fresh;
  } catch {
    return 'et_player_live';
  }
}

function buildVenturePayload(ventureId: string) {
  const g = useGameStore.getState().game;
  const mods = computeGlobalModifiers(g);
  const val = getEmpireValuation(g, mods);
  const rps = getTotalRevenuePerSec(g, mods);
  const vlog = val.gt(0) ? Number(val.log(10).toNumber().toFixed(3)) : 1;
  return {
    ventureId,
    playerName: g.multiplayerName || 'Apex Mogul',
    companyName: g.corporate.companyName || 'Apex Venture Holdings',
    suit: g.equippedSuitId || '',
    valuationLog: Number.isFinite(vlog) ? vlog : 1,
    valuationDisplay: formatMoney(val),
    rpsDisplay: formatRate(rps),
    prestigeCount: g.prestigeCount,
  };
}

const CLOUD_DX_WS_URL = 'wss://apibuild.dillonmay.com/dx';
let manualLocal = false;
let reconnectTimer: number | null = null;
let reconnectAttempts = 0;

export const useDillyExchangeBridge = create<DillyExchangeBridgeState>((set, get) => ({
  status: 'connecting',
  serverUrl: CLOUD_DX_WS_URL,
  online: 1,
  pingMs: null,
  error: null,
  ventureId: getStableVentureId(),
  nextPressIn: 25,
  press: null,
  stocks: DEFAULT_STOCKS,
  predictions: [
    {
      id: 901,
      category: 'STOCKS',
      title: 'Will Dilly AI ($DLAI) close above $985.00?',
      subtitle: 'Pays $1.00 per YES contract when countdown ends.',
      yesPrice: 0.46,
      noPrice: 0.54,
      volumeUsd: 19200,
      remainingSec: 60,
    },
    {
      id: 902,
      category: 'PRESS CONF',
      title: 'Will the next DX-TV Press Conference be BULLISH (+%)?',
      subtitle: 'Pays $1.00 per YES contract if the CEO drops a rally catalyst!',
      yesPrice: 0.58,
      noPrice: 0.42,
      volumeUsd: 24800,
      remainingSec: 50,
    },
  ],
  openBets: [],

  initBridge: () => {
    if (bridgeLoopId !== null) return;
    if (typeof BroadcastChannel !== 'undefined') {
      bridgeBc = new BroadcastChannel('dilly_exchange_bridge_v1');
    }

    // Always connect to Dilly Cloud first on startup (or explicit ?dx=ws://... override)
    if (typeof window !== 'undefined') {
      const dxParam = new URLSearchParams(window.location.search).get('dx');
      if (dxParam && (dxParam.startsWith('ws://') || dxParam.startsWith('wss://'))) {
        set({ serverUrl: dxParam });
        get().connectRust(dxParam);
      } else {
        get().connectRust(CLOUD_DX_WS_URL);
      }
    }

    bridgeLoopId = window.setInterval(() => {
      const st = get();
      const vp = buildVenturePayload(st.ventureId);

      // Always broadcast live player company to Dilly Exchange browser tabs via BroadcastChannel!
      try {
        bridgeBc?.postMessage({ type: 'empire_tycoon_player', ...vp });
      } catch {
        /* ignore */
      }

      if (dxWs && dxWs.readyState === WebSocket.OPEN) {
        dxWs.send(JSON.stringify({ type: 'register_tycoon_player', ...vp }));
        return;
      }

      // Gentle local simulation when Rust DX server is not connected
      set((prev) => {
        const nextStocks = prev.stocks.map((s) => {
          const d = (Math.random() * 2 - 1) * 0.012;
          const np = +Math.max(20, s.price * (1 + d)).toFixed(2);
          const nchg = +(s.changePct + d * 100).toFixed(2);
          const sharesB = s.marketCapB / Math.max(1, s.price);
          return { ...s, price: np, changePct: nchg, marketCapB: +(np * sharesB).toFixed(1) };
        });

        let nextPress = prev.press;
        let nextPressIn = prev.nextPressIn;
        if (nextPress) {
          if (nextPress.remainingSec > 1) {
            nextPress = { ...nextPress, remainingSec: nextPress.remainingSec - 1 };
          } else if (nextPress.phase === 'rumor') {
            const sc = LOCAL_PRESS.find((x) => x.ticker === nextPress!.ticker) ?? LOCAL_PRESS[0];
            nextPress = {
              ...nextPress,
              phase: 'verdict',
              remainingSec: 12,
              headline: sc.headline,
              quote: sc.quote,
              shockPct: +(sc.shock * 100).toFixed(1),
            };
          } else {
            nextPress = null;
          }
        } else if (nextPressIn > 1) {
          nextPressIn -= 1;
        } else {
          const sc = LOCAL_PRESS[Math.floor(Math.random() * LOCAL_PRESS.length)];
          nextPress = {
            id: Date.now(),
            phase: 'rumor',
            remainingSec: 8,
            ticker: sc.ticker,
            company: sc.company,
            ceo: sc.ceo,
            ceoAvatar: sc.ceoAvatar,
            teaser: sc.teaser,
            headline: '',
            quote: '',
            journalistQ: sc.journalistQ,
            bullish: sc.shock >= 0,
            shockPct: 0,
          };
          nextPressIn = 35;
        }

        const nextPreds = prev.predictions.map((pm) => ({
          ...pm,
          remainingSec: pm.remainingSec > 1 ? pm.remainingSec - 1 : 60,
        }));

        return { stocks: nextStocks, press: nextPress, nextPressIn, predictions: nextPreds };
      });
    }, 2000);
  },

  setServerUrl: (serverUrl) => set({ serverUrl }),

  disconnectRust: () => {
    manualLocal = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (dxWs) {
      try {
        dxWs.close();
      } catch {
        /* ignore */
      }
      dxWs = null;
    }
    set({ status: 'local', pingMs: null });
  },

  connectRust: (urlOverride) => {
    manualLocal = false;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (dxWs) {
      try {
        dxWs.close();
      } catch {
        /* ignore */
      }
      dxWs = null;
    }
    const url = (urlOverride || get().serverUrl || CLOUD_DX_WS_URL).trim();
    set({ serverUrl: url, status: 'connecting', error: null });
    try {
      const sock = new WebSocket(url);
      dxWs = sock;

      sock.onopen = () => {
        if (dxWs !== sock) return;
        reconnectAttempts = 0;
        set({ status: 'rust', error: null });
        pingAt = performance.now();
        sock.send(JSON.stringify({ type: 'ping' }));
        const vp = buildVenturePayload(get().ventureId);
        sock.send(JSON.stringify({ type: 'register_tycoon_player', ...vp }));
        useGameStore.getState().pushNotification(
          'Dilly Exchange Live!',
          'Connected to Dilly Cloud — your Empire is now IPO-listed!',
          'gold',
        );
      };

      sock.onmessage = (ev) => {
        if (dxWs !== sock) return;
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'pong') {
            set({ pingMs: Math.max(1, Math.round(performance.now() - pingAt)) });
          } else if (msg.type === 'exchange_tick') {
            set({
              online: Number(msg.online) || 1,
              nextPressIn: Number(msg.nextPressIn) || 25,
              press: msg.press ?? null,
              stocks: Array.isArray(msg.stocks) ? msg.stocks : get().stocks,
              predictions: Array.isArray(msg.predictions) ? msg.predictions : get().predictions,
            });
          } else if (msg.type === 'kalshi_settled') {
            const mid = Number(msg.marketId);
            const outcome = msg.outcome === 'YES' ? 'YES' : 'NO';
            const open = get().openBets;
            let payout = 0;
            const remaining: DxKalshiBet[] = [];
            for (const b of open) {
              if (b.marketId === mid) {
                if (b.side === outcome) payout += b.contracts;
              } else {
                remaining.push(b);
              }
            }
            if (remaining.length !== open.length) {
              set({ openBets: remaining });
              if (payout > 0) {
                useGameStore.getState().receiveCashGift(String(payout), `Dilly Exchange · DillyCast (${outcome})`);
              }
            }
          }
        } catch {
          /* ignore */
        }
      };

      sock.onerror = () => {
        if (dxWs !== sock) return;
        set({ error: 'Dilly Cloud is currently offline — using built-in market simulation.' });
      };

      sock.onclose = () => {
        if (dxWs !== sock) return;
        dxWs = null;
        set({ status: 'local', pingMs: null });
        if (!manualLocal) {
          const delayMs = Math.min(30_000, 10_000 + reconnectAttempts * 10_000);
          reconnectAttempts++;
          reconnectTimer = window.setTimeout(() => {
            if (!manualLocal && get().status === 'local') {
              get().connectRust(get().serverUrl);
            }
          }, delayMs);
        }
      };
    } catch {
      set({ status: 'local', error: 'Could not connect to Dilly Cloud.' });
    }
  },

  tradeStock: (ticker, action, shares) => {
    const st = get().stocks.find((s) => s.ticker === ticker);
    if (!st) return false;
    const ok =
      action === 'buy'
        ? useGameStore.getState().buyStockShares(ticker, st.price, shares)
        : useGameStore.getState().sellStockShares(ticker, st.price, shares);
    if (!ok) return false;
    if (dxWs?.readyState === WebSocket.OPEN) {
      dxWs.send(
        JSON.stringify({
          type: 'trade_stock',
          ticker,
          side: action === 'buy' ? 'BUY' : 'SELL',
          shares,
        }),
      );
    }
    return true;
  },

  betKalshi: (marketId, side, stakeUsd) => {
    const pm = get().predictions.find((p) => p.id === marketId);
    if (!pm) return false;
    const gs = useGameStore.getState();
    const cash = D(gs.game.cash);
    const entryPrice = side === 'YES' ? pm.yesPrice : pm.noPrice;
    const contracts = Math.max(1, Math.floor(stakeUsd / Math.max(0.05, entryPrice)));
    const cost = new Decimal(contracts).mul(entryPrice);
    if (cash.lt(cost)) return false;

    const next = structuredClone(gs.game);
    next.cash = cash.minus(cost).toString();
    useGameStore.setState({ game: next });

    set((s) => ({
      openBets: [
        {
          id: `etkb_${Date.now()}`,
          marketId,
          title: pm.title,
          side,
          contracts,
          entryPrice,
        },
        ...s.openBets,
      ],
    }));

    if (dxWs?.readyState === WebSocket.OPEN) {
      dxWs.send(JSON.stringify({ type: 'bet_kalshi', marketId, side, contracts }));
    }
    useGameStore.getState().pushNotification(
      `DillyCast ${side} Bought!`,
      `${contracts} contracts @ ${Math.round(entryPrice * 100)}¢ (Pays ${formatMoney(contracts)} if ${side})`,
      'gold',
    );
    return true;
  },

  triggerPressConf: (ticker) => {
    if (dxWs?.readyState === WebSocket.OPEN) {
      dxWs.send(JSON.stringify({ type: 'trigger_press_conf', ...(ticker ? { ticker } : {}) }));
    } else {
      const sc =
        (ticker ? LOCAL_PRESS.find((x) => x.ticker === ticker) : null) ??
        LOCAL_PRESS[Math.floor(Math.random() * LOCAL_PRESS.length)];
      set({
        press: {
          id: Date.now(),
          phase: 'rumor',
          remainingSec: 6,
          ticker: sc.ticker,
          company: sc.company,
          ceo: sc.ceo,
          ceoAvatar: sc.ceoAvatar,
          teaser: sc.teaser,
          headline: '',
          quote: '',
          journalistQ: sc.journalistQ,
          bullish: sc.shock >= 0,
          shockPct: 0,
        },
      });
    }
  },
}));

if (typeof window !== 'undefined') {
  (window as unknown as { ET_DX: typeof useDillyExchangeBridge }).ET_DX = useDillyExchangeBridge;
}
