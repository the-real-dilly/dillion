import type {
  ExchangeSnapshot,
  PlayerVenture,
  PredictionMarket,
  PressConfEvent,
  StockData,
  TapePrint,
  TraderProfile,
} from '../types';

const PROFILE_KEY = 'dilly_exchange_profile_v1';

export const TRADER_RANKS = [
  { min: 0, title: 'Retail Intern', badge: '📊' },
  { min: 150_000, title: 'Day Trader', badge: '⚡' },
  { min: 350_000, title: 'Floor Shark', badge: '🦈' },
  { min: 1_000_000, title: 'Hedge Fund Titan', badge: '🏦' },
  { min: 5_000_000, title: 'DillyCast Oracle', badge: '🔮' },
  { min: 25_000_000, title: 'Dilly Exchange Sovereign', badge: '👑' },
];

export function getTraderRank(netWorth: number) {
  let best = TRADER_RANKS[0];
  for (const r of TRADER_RANKS) {
    if (netWorth >= r.min) best = r;
  }
  return best;
}

export function formatUsd(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${sign}$${(abs / 1e3).toFixed(2)}K`;
  return `${sign}$${abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function createDefaultProfile(): TraderProfile {
  const defaultWs =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'ws://127.0.0.1:8087'
      : 'wss://apibuild.dillonmay.com/dx';

  return {
    name: 'Dilly Trader',
    cash: 100_000,
    longs: {},
    shorts: {},
    options: [],
    orderHistory: [],
    ventureHoldings: {},
    kalshiBets: [],
    realizedPnl: 0,
    kalshiWins: 0,
    kalshiLosses: 0,
    dividendsEarned: 0,
    serverUrl: defaultWs,
    muted: false,
  };
}

export function loadProfile(): TraderProfile {
  const base = createDefaultProfile();
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<TraderProfile>;
    const isProd =
      typeof window !== 'undefined' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1';
    const safeServerUrl =
      typeof p.serverUrl === 'string' &&
      p.serverUrl.trim() &&
      !(isProd && /^ws:\/\/(localhost|127\.0\.0\.1)/i.test(p.serverUrl.trim()))
        ? p.serverUrl.trim()
        : base.serverUrl;
    return {
      ...base,
      ...p,
      serverUrl: safeServerUrl,
      cash: Number.isFinite(p.cash) ? Math.max(0, Number(p.cash)) : base.cash,
      longs: p.longs && typeof p.longs === 'object' ? p.longs : {},
      shorts: p.shorts && typeof p.shorts === 'object' ? p.shorts : {},
      options: Array.isArray(p.options) ? p.options : [],
      orderHistory: Array.isArray(p.orderHistory) ? p.orderHistory.slice(0, 80) : [],
      ventureHoldings:
        p.ventureHoldings && typeof p.ventureHoldings === 'object' ? p.ventureHoldings : {},
      kalshiBets: Array.isArray(p.kalshiBets) ? p.kalshiBets : [],
    };
  } catch {
    return base;
  }
}

export function saveProfile(p: TraderProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

interface LocalPressScript {
  ticker: string;
  company: string;
  ceo: string;
  ceoAvatar: string;
  teaser: string;
  headline: string;
  quote: string;
  journalistQ: string;
  shockPct: number;
}

const LOCAL_PRESS_SCRIPTS: LocalPressScript[] = [
  {
    ticker: 'DLAI',
    company: 'Dilly AI Corp',
    ceo: 'Dill Gates',
    ceoAvatar: '🤖',
    teaser: 'Dilly AI calls an unscheduled Silicon Brine keynote — analysts whisper about AGI-5!',
    headline: "DILLY AI UNVEILS 'BRINE-GPT 9' — 10× FASTER THAN EVERY RIVAL!",
    quote: "Our new Pickle-Core neural cluster solved quantum finance during lunch. We're printing trillions.",
    journalistQ: "WSJ: 'Is it true Brine-GPT 9 already runs 40% of Wall Street?'",
    shockPct: 0.16,
  },
  {
    ticker: 'DLAI',
    company: 'Dilly AI Corp',
    ceo: 'Dill Gates',
    ceoAvatar: '🤖',
    teaser: 'Emergency Dilly AI briefing after datacenter steam alarms trigger on live radar!',
    headline: 'DILLY AI ROGUE MODEL ACCIDENTALLY ORDERED 4 MILLION PICKLE JARS',
    quote: "The alignment bug is patched—and we're reselling the jars to Dilly Deli at cost.",
    journalistQ: "Bloomberg: 'How much compute did the pickle procurement consume?'",
    shockPct: -0.11,
  },
  {
    ticker: 'DLYG',
    company: 'Dilly Gaming Global',
    ceo: 'Commander Dilly',
    ceoAvatar: '🎮',
    teaser: 'Dilly Gaming CEO steps onto the neon stage holding a mystery golden cartridge!',
    headline: 'DILLY GAMING CROSSES 1.2 BILLION ACTIVE PLAYERS — RECORD REVENUE!',
    quote: 'Zero downloads, instant WebGL 2, and Imperium Royale just smashed every viewership record!',
    journalistQ: "IGN: 'Are you acquiring two rival console makers next quarter?'",
    shockPct: 0.15,
  },
  {
    ticker: 'DELI',
    company: 'Dilly Deli Worldwide',
    ceo: 'Chef Brine',
    ceoAvatar: '🥪',
    teaser: 'Chef Brine wheels a velvet-draped silver platter onto the Dilly Deli global stage!',
    headline: "DILLY DELI LAUNCHES 24/7 DRONE-DELIVERED 'SOVEREIGN REUBEN' — 50,000 STORES!",
    quote: 'Our secret Kosher Dill Aioli hit 94% global retention. Every continent eats Dilly.',
    journalistQ: "FT: 'Has Dilly Deli officially overtaken Big Oil in daily cash flow?'",
    shockPct: 0.14,
  },
  {
    ticker: 'DELI',
    company: 'Dilly Deli Worldwide',
    ceo: 'Chef Brine',
    ceoAvatar: '🥪',
    teaser: 'Dilly Deli summons reporters after rival chain claims it stole the Garlic Rye formula!',
    headline: 'DILLY DELI FACES TEMPORARY MUSTARD SUPPLY BOTTLENECK IN EUROPE',
    quote: "Our Dijon reserves are completely fine—it's just a 48-hour freight delay at Rotterdam!",
    journalistQ: "Reuters: 'Will sandwich prices climb $0.50 during the squeeze?'",
    shockPct: -0.1,
  },
  {
    ticker: 'DLAI',
    company: 'Dilly AI Corp',
    ceo: 'Dill Gates',
    ceoAvatar: '🤖',
    teaser: 'Joint press podium set up with Dilly AI & Orbital Transit banners side-by-side!',
    headline: 'DILLY AI BREAKS GROUND ON ZERO-GRAVITY LUNAR AI SUPERCLUSTER!',
    quote: 'Space is cold, solar is free, and Dilly AI now owns the first off-world inference citadel.',
    journalistQ: "TechCrunch: 'Does this cement Dilly AI as the first $10 Trillion company?'",
    shockPct: 0.19,
  },
  {
    ticker: 'QNTX',
    company: 'Quantex Silicon Foundry',
    ceo: 'Dr. Elena Vance',
    ceoAvatar: '🔬',
    teaser: 'Quantex Foundry unveils a sealed cleanroom wafer live on DX-TV!',
    headline: 'QUANTEX SHIPS 0.4nm PHOTONIC CHIPS EXCLUSIVELY FOR DILLY AI!',
    quote: 'Zero thermal throttling. Our entire 2027 fabrication output is already prepaid in cash.',
    journalistQ: "Barron's: 'What does this contract add to quarterly EPS?'",
    shockPct: 0.14,
  },
];

interface InternalPred extends PredictionMarket {
  rule:
    | { kind: 'price'; ticker: string; target: number }
    | { kind: 'press' }
    | { kind: 'clash'; a: string; b: string; startA: number; startB: number }
    | { kind: 'tycoon'; ventureId: string; startPrice: number; targetPct: number }
    | { kind: 'big3'; startSum: number };
}

/**
 * High-craft client-side mirror of the Rust Dilly Exchange server so static GitHub Pages
 * players get 100% live candlesticks, Fake Press Conferences, Kalshi YES/NO settlements,
 * and cross-tab Empire Tycoon player listings even before connecting to Rust WS!
 */
export class LocalExchangeEngine {
  private tick = 32;
  private nextMarketId = 201;
  private nextPressId = 1;
  private nextPressIn = 22;
  private activePress: (PressConfEvent & { script: LocalPressScript }) | null = null;
  private lastPressBullish = true;
  private stocks: (StockData & { basePrice: number; vol: number; momentum: number; sharesB: number })[];
  private ventures: PlayerVenture[];
  private predictions: InternalPred[] = [];
  private tape: TapePrint[] = [];

  constructor() {
    const specs = [
      ['DLAI', 'Dilly AI Corp', 'Frontier AI', 'Dill Gates', '🤖', 1, 5.0, 970, 0.017, 0.004],
      ['DLYG', 'Dilly Gaming Global', 'Gaming & Esports', 'Commander Dilly', '🎮', 2, 5.0, 720, 0.015, 0.005],
      ['DELI', 'Dilly Deli Worldwide', 'Food & Retail', 'Chef Brine', '🥪', 3, 5.0, 590, 0.012, 0.007],
      ['QNTX', 'Quantex Silicon Foundry', 'Semiconductors', 'Dr. Elena Vance', '🔬', 4, 4.0, 412, 0.018, 0.004],
      ['ORBT', 'Orbital Transit Corp', 'Aerospace', 'Capt. Sterling', '🚀', 5, 3.0, 260, 0.02, 0.003],
      ['AERO', 'Helium-3 Galactic Mining', 'Space Energy', 'Nova Vance', '☄️', 6, 3.0, 204, 0.022, 0.004],
      ['BRNE', 'BrineBank Financial', 'Banking', 'Victoria Sterling', '🏦', 7, 3.0, 180, 0.011, 0.009],
      ['LMON', 'Lemonade Global Holdings', 'Consumer', 'Maya Chen', '🍋', 8, 4.0, 105, 0.014, 0.008],
      ['NOVA', 'NovaMed BioLabs', 'Biotech', 'Dr. Julian K.', '🧬', 9, 2.5, 136, 0.021, 0.003],
      ['PIZA', 'BrickOven Express Intl.', 'Dining', 'Sofia Conti', '🍕', 10, 2.5, 76, 0.013, 0.006],
    ] as const;

    this.stocks = specs.map(([ticker, name, sector, ceo, ceoAvatar, worldRank, sharesB, basePrice, vol, dividendYield]) => {
      const candles = [];
      let p = basePrice * 0.96;
      for (let i = 0; i < 32; i++) {
        const o = p;
        const r = Math.random() * 2 - 1;
        const c = Math.max(basePrice * 0.4, o * (1 + r * vol * 1.15 + ((basePrice - o) / basePrice) * 0.06));
        const h = Math.max(o, c) * (1 + Math.random() * vol * 0.65);
        const l = Math.min(o, c) * (1 - Math.random() * vol * 0.65);
        candles.push({ t: i, o: +o.toFixed(2), h: +h.toFixed(2), l: +l.toFixed(2), c: +c.toFixed(2), v: Math.round(2500 + Math.random() * 7000) });
        p = c;
      }
      const openPrice = candles[0].o;
      return {
        ticker,
        name,
        sector,
        ceo,
        ceoAvatar,
        worldRank,
        sharesB,
        price: +p.toFixed(2),
        openPrice,
        changePct: +(((p - openPrice) / openPrice) * 100).toFixed(2),
        marketCapB: +(p * sharesB).toFixed(1),
        dividendYield,
        volume: 55000 * Math.max(1, 12 - worldRank),
        candles,
        basePrice,
        vol,
        momentum: 0,
      };
    });

    this.ventures = [
      {
        id: 'ai_ty_apex',
        ticker: 'TY-APEX',
        playerName: 'Apex Sovereign (Tycoon)',
        companyName: 'Apex Venture Holdings',
        suit: 'suit_quantum_crown',
        isLivePlayer: false,
        valuationLog: 11.4,
        valuationDisplay: '$251B',
        rpsDisplay: '$1.4B/s',
        prestigeCount: 5,
        sharePrice: 248.0,
        changePct: 2.48,
        history: [240, 242, 244.5, 246, 248],
      },
      {
        id: 'ai_ty_lemon',
        ticker: 'TY-LEMN',
        playerName: 'MainSt Mogul (Tycoon)',
        companyName: 'Golden Citrus Syndicate',
        suit: 'suit_gold_tux',
        isLivePlayer: false,
        valuationLog: 8.6,
        valuationDisplay: '$398M',
        rpsDisplay: '$2.2M/s',
        prestigeCount: 2,
        sharePrice: 64.5,
        changePct: 4.03,
        history: [61, 62, 63.2, 63.8, 64.5],
      },
      {
        id: 'ai_ty_mars',
        ticker: 'TY-MARS',
        playerName: 'Helios Orbital (Tycoon)',
        companyName: 'Red Planet Logistics',
        suit: 'suit_space_admiral',
        isLivePlayer: false,
        valuationLog: 13.1,
        valuationDisplay: '$12.6T',
        rpsDisplay: '$70B/s',
        prestigeCount: 7,
        sharePrice: 415.0,
        changePct: 2.47,
        history: [402, 406, 410, 412.5, 415],
      },
    ];
    this.ensurePredictions();
  }

  public stockPrice(ticker: string): number {
    return this.stocks.find((s) => s.ticker === ticker)?.price ?? 100;
  }

  public upsertLiveVenture(v: {
    ventureId: string;
    playerName: string;
    companyName: string;
    suit: string;
    valuationLog: number;
    valuationDisplay: string;
    rpsDisplay: string;
    prestigeCount: number;
  }): void {
    const derived = Math.max(10, Math.min(3500, 12 + Math.pow(v.valuationLog, 1.55) * 4.2 + v.prestigeCount * 18));
    const existing = this.ventures.find((x) => x.id === v.ventureId);
    if (existing) {
      existing.playerName = v.playerName;
      existing.companyName = v.companyName;
      existing.suit = v.suit;
      existing.valuationLog = v.valuationLog;
      existing.valuationDisplay = v.valuationDisplay;
      existing.rpsDisplay = v.rpsDisplay;
      existing.prestigeCount = v.prestigeCount;
      const nextP = +(existing.sharePrice * 0.65 + derived * 0.35).toFixed(2);
      const base = existing.history[0] || nextP;
      existing.sharePrice = nextP;
      existing.changePct = +(((nextP - base) / Math.max(1, base)) * 100).toFixed(2);
      existing.history = [...existing.history.slice(-19), nextP];
    } else {
      const clean = v.companyName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'TYC';
      this.ventures.unshift({
        id: v.ventureId,
        ticker: `ET-${clean}`,
        playerName: v.playerName,
        companyName: v.companyName,
        suit: v.suit,
        isLivePlayer: true,
        valuationLog: v.valuationLog,
        valuationDisplay: v.valuationDisplay,
        rpsDisplay: v.rpsDisplay,
        prestigeCount: v.prestigeCount,
        sharePrice: +derived.toFixed(2),
        changePct: 0,
        history: Array(6).fill(+derived.toFixed(2)),
      });
    }
  }

  public triggerPressConference(preferredTicker?: string): PressConfEvent {
    const pool = preferredTicker
      ? LOCAL_PRESS_SCRIPTS.filter((s) => s.ticker === preferredTicker)
      : LOCAL_PRESS_SCRIPTS;
    const pick = (pool.length ? pool : LOCAL_PRESS_SCRIPTS)[
      Math.floor(Math.random() * (pool.length ? pool.length : LOCAL_PRESS_SCRIPTS.length))
    ];
    this.activePress = {
      id: this.nextPressId++,
      phase: 'rumor',
      remainingSec: 8,
      ticker: pick.ticker,
      company: pick.company,
      ceo: pick.ceo,
      ceoAvatar: pick.ceoAvatar,
      teaser: pick.teaser,
      headline: '',
      quote: '',
      journalistQ: pick.journalistQ,
      bullish: pick.shockPct >= 0,
      shockPct: 0,
      script: pick,
    };
    this.nextPressIn = 46;
    return this.activePress;
  }

  public tradeStock(ticker: string, side: string, shares: number, trader: string): void {
    const st = this.stocks.find((s) => s.ticker === ticker);
    if (!st) return;
    const isBuy = side === 'BUY' || side === 'COVER';
    const pct = Math.min(0.065, 0.003 + Math.log1p(Math.min(5000, shares)) * 0.0045);
    st.price = +Math.max(st.basePrice * 0.2, st.price * (isBuy ? 1 + pct : 1 - pct)).toFixed(2);
    st.momentum += (isBuy ? 1 : -1) * pct * 0.25;
    st.changePct = +(((st.price - st.openPrice) / st.openPrice) * 100).toFixed(2);
    st.marketCapB = +(st.price * st.sharesB).toFixed(1);
    const last = st.candles[st.candles.length - 1];
    if (last) {
      last.h = Math.max(last.h, st.price);
      last.l = Math.min(last.l, st.price);
      last.c = st.price;
      last.v += shares * 15;
    }
    this.tape.unshift({ ticker, side, shares, price: st.price, trader });
    this.tape = this.tape.slice(0, 20);
  }

  public tradeVenture(ventureId: string, isBuy: boolean, shares: number, trader: string): void {
    const v = this.ventures.find((x) => x.id === ventureId);
    if (!v) return;
    const pct = Math.min(0.08, 0.008 + Math.log1p(shares) * 0.01);
    v.sharePrice = +Math.max(10, v.sharePrice * (isBuy ? 1 + pct : 1 - pct)).toFixed(2);
    const base = v.history[0] || v.sharePrice;
    v.changePct = +(((v.sharePrice - base) / Math.max(1, base)) * 100).toFixed(2);
    v.history = [...v.history.slice(-19), v.sharePrice];
    this.tape.unshift({ ticker: v.ticker, side: isBuy ? 'BUY' : 'SELL', shares, price: v.sharePrice, trader });
    this.tape = this.tape.slice(0, 20);
  }

  public betKalshi(marketId: number, isYes: boolean, contracts: number): void {
    const pm = this.predictions.find((p) => p.id === marketId);
    if (!pm) return;
    const imp = Math.min(0.14, 0.015 + Math.log1p(contracts) * 0.012);
    pm.yesPrice = +Math.max(0.05, Math.min(0.95, pm.yesPrice + (isYes ? imp : -imp))).toFixed(2);
    pm.noPrice = +(1 - pm.yesPrice).toFixed(2);
    pm.volumeUsd += Math.round(contracts * (isYes ? pm.yesPrice : pm.noPrice));
  }

  public step(): {
    settled: { marketId: number; title: string; outcome: 'YES' | 'NO' }[];
    dividend: boolean;
    pressChanged: boolean;
  } {
    this.tick += 1;
    const newCandle = this.tick % 6 === 0;
    const settled: { marketId: number; title: string; outcome: 'YES' | 'NO' }[] = [];
    let pressChanged = false;

    for (const st of this.stocks) {
      const r = Math.random() * 2 - 1;
      const revert = ((st.basePrice - st.price) / st.basePrice) * 0.014;
      const delta = revert + r * st.vol + st.momentum;
      st.momentum *= 0.68;
      const prev = st.price;
      st.price = +Math.max(st.basePrice * 0.2, st.price * (1 + delta)).toFixed(2);
      st.changePct = +(((st.price - st.openPrice) / st.openPrice) * 100).toFixed(2);
      st.marketCapB = +(st.price * st.sharesB).toFixed(1);
      const volAdd = Math.round(350 + Math.abs(r) * 1800);
      st.volume += volAdd;
      if (newCandle) {
        st.candles.push({
          t: this.tick,
          o: prev,
          h: Math.max(prev, st.price),
          l: Math.min(prev, st.price),
          c: st.price,
          v: volAdd,
        });
        if (st.candles.length > 42) st.candles.shift();
      } else {
        const last = st.candles[st.candles.length - 1];
        if (last) {
          last.h = Math.max(last.h, st.price);
          last.l = Math.min(last.l, st.price);
          last.c = st.price;
          last.v += volAdd;
        }
      }
    }

    for (const v of this.ventures) {
      if (!v.isLivePlayer) {
        const d = 0.002 + (Math.random() * 2 - 1) * 0.015;
        v.sharePrice = +Math.max(15, v.sharePrice * (1 + d)).toFixed(2);
        const base = v.history[0] || v.sharePrice;
        v.changePct = +(((v.sharePrice - base) / Math.max(1, base)) * 100).toFixed(2);
        v.history = [...v.history.slice(-19), v.sharePrice];
      }
    }

    // Step Fake Press Conference
    if (this.activePress) {
      if (this.activePress.remainingSec > 1) {
        this.activePress.remainingSec -= 1;
      } else if (this.activePress.phase === 'rumor') {
        const sc = this.activePress.script;
        this.activePress.phase = 'verdict';
        this.activePress.remainingSec = 14;
        this.activePress.headline = sc.headline;
        this.activePress.quote = sc.quote;
        this.activePress.shockPct = +(sc.shockPct * 100).toFixed(1);
        this.lastPressBullish = sc.shockPct >= 0;
        const target = this.stocks.find((s) => s.ticker === sc.ticker);
        if (target) {
          target.price = +Math.max(target.basePrice * 0.2, target.price * (1 + sc.shockPct)).toFixed(2);
          target.momentum += sc.shockPct * 0.32;
          target.changePct = +(((target.price - target.openPrice) / target.openPrice) * 100).toFixed(2);
          target.marketCapB = +(target.price * target.sharesB).toFixed(1);
          const last = target.candles[target.candles.length - 1];
          if (last) {
            last.h = Math.max(last.h, target.price);
            last.l = Math.min(last.l, target.price);
            last.c = target.price;
          }
          this.tape.unshift({
            ticker: sc.ticker,
            side: sc.shockPct >= 0 ? 'BUY' : 'SELL',
            shares: 1500,
            price: target.price,
            trader: 'DX-TV CATALYST',
          });
          this.tape = this.tape.slice(0, 20);
        }
        pressChanged = true;
      } else {
        this.activePress = null;
        pressChanged = true;
      }
    } else if (this.nextPressIn > 1) {
      this.nextPressIn -= 1;
    } else {
      this.triggerPressConference();
      pressChanged = true;
    }

    // Tick & Settle Kalshi markets
    const keep: InternalPred[] = [];
    for (const pm of this.predictions) {
      if (pm.remainingSec > 1) {
        pm.remainingSec -= 1;
        keep.push(pm);
      } else {
        let yes = false;
        if (pm.rule.kind === 'price') yes = this.stockPrice(pm.rule.ticker) >= pm.rule.target;
        else if (pm.rule.kind === 'press') yes = this.lastPressBullish;
        else if (pm.rule.kind === 'clash') {
          yes =
            this.stockPrice(pm.rule.a) / pm.rule.startA >=
            this.stockPrice(pm.rule.b) / pm.rule.startB;
        } else if (pm.rule.kind === 'tycoon') {
          const tRule = pm.rule;
          const v = this.ventures.find((x) => x.id === tRule.ventureId);
          yes = !!v && (v.sharePrice - tRule.startPrice) / tRule.startPrice >= tRule.targetPct;
        } else {
          const sum = this.stockPrice('DLAI') + this.stockPrice('DLYG') + this.stockPrice('DELI');
          yes = sum >= pm.rule.startSum;
        }
        settled.push({ marketId: pm.id, title: pm.title, outcome: yes ? 'YES' : 'NO' });
      }
    }
    this.predictions = keep;
    this.ensurePredictions();

    return { settled, dividend: this.tick % 90 === 0, pressChanged };
  }

  private ensurePredictions(): void {
    if (!this.predictions.some((p) => p.rule.kind === 'price')) {
      const target = Math.round(this.stockPrice('DLAI') * 1.018 * 2) / 2;
      this.predictions.push({
        id: this.nextMarketId++,
        category: 'STOCKS',
        title: `Will Dilly AI ($DLAI) close above $${target.toFixed(2)}?`,
        subtitle: 'Settles YES ($1.00) if $DLAI prints above target when countdown hits 0.',
        yesPrice: 0.44,
        noPrice: 0.56,
        volumeUsd: 18400,
        remainingSec: 65,
        rule: { kind: 'price', ticker: 'DLAI', target },
      });
    }
    if (!this.predictions.some((p) => p.rule.kind === 'press')) {
      this.predictions.push({
        id: this.nextMarketId++,
        category: 'PRESS CONF',
        title: 'Will the next DX-TV Press Conference be BULLISH (+%)?',
        subtitle: 'Bet YES if the CEO drops a rally catalyst; NO if scandal/delay drops the stock!',
        yesPrice: 0.58,
        noPrice: 0.42,
        volumeUsd: 26900,
        remainingSec: 55,
        rule: { kind: 'press' },
      });
    }
    if (!this.predictions.some((p) => p.rule.kind === 'clash')) {
      this.predictions.push({
        id: this.nextMarketId++,
        category: 'TITAN CLASH',
        title: 'Will Dilly Deli ($DELI) outperform Dilly Gaming ($DLYG)?',
        subtitle: 'Settles YES if $DELI % return beats $DLYG over the 75-second window.',
        yesPrice: 0.5,
        noPrice: 0.5,
        volumeUsd: 15200,
        remainingSec: 75,
        rule: {
          kind: 'clash',
          a: 'DELI',
          b: 'DLYG',
          startA: this.stockPrice('DELI'),
          startB: this.stockPrice('DLYG'),
        },
      });
    }
    if (!this.predictions.some((p) => p.rule.kind === 'tycoon')) {
      const v = this.ventures.find((x) => x.isLivePlayer) ?? this.ventures[0];
      if (v) {
        this.predictions.push({
          id: this.nextMarketId++,
          category: 'TYCOON PLAYERS',
          title: `Will ${v.companyName} ($${v.ticker}) gain +2.5% share value?`,
          subtitle: `Bet on Empire Tycoon mogul ${v.playerName} growing valuation & attracting investors!`,
          yesPrice: 0.48,
          noPrice: 0.52,
          volumeUsd: 11750,
          remainingSec: 80,
          rule: { kind: 'tycoon', ventureId: v.id, startPrice: v.sharePrice, targetPct: 0.025 },
        });
      }
    }
    if (!this.predictions.some((p) => p.rule.kind === 'big3')) {
      const startSum = this.stockPrice('DLAI') + this.stockPrice('DLYG') + this.stockPrice('DELI');
      this.predictions.push({
        id: this.nextMarketId++,
        category: 'BIG 3 INDEX',
        title: 'Will the Big 3 Dilly Index (DLAI + DLYG + DELI) finish GREEN?',
        subtitle: "Settles YES if the combined value of the world's top 3 companies rises!",
        yesPrice: 0.54,
        noPrice: 0.46,
        volumeUsd: 31400,
        remainingSec: 70,
        rule: { kind: 'big3', startSum },
      });
    }
  }

  public snapshot(): ExchangeSnapshot {
    return {
      tick: this.tick,
      online: 1,
      nextPressIn: this.nextPressIn,
      press: this.activePress ? { ...this.activePress } : null,
      stocks: this.stocks.map((s) => ({ ...s, candles: s.candles.map((c) => ({ ...c })) })),
      ventures: this.ventures.map((v) => ({ ...v, history: [...v.history] })),
      predictions: this.predictions.map((p) => ({
        id: p.id,
        category: p.category,
        title: p.title,
        subtitle: p.subtitle,
        yesPrice: p.yesPrice,
        noPrice: p.noPrice,
        volumeUsd: p.volumeUsd,
        remainingSec: p.remainingSec,
      })),
      tape: [...this.tape],
    };
  }
}
