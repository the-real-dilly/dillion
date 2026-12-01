export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface StockData {
  ticker: string;
  name: string;
  sector: string;
  ceo: string;
  ceoAvatar: string;
  worldRank: number;
  price: number;
  openPrice: number;
  changePct: number;
  marketCapB: number;
  dividendYield: number;
  volume: number;
  candles: Candle[];
}

export interface PressConfEvent {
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

export interface PlayerVenture {
  id: string;
  ticker: string;
  playerName: string;
  companyName: string;
  suit: string;
  isLivePlayer: boolean;
  valuationLog: number;
  valuationDisplay: string;
  rpsDisplay: string;
  prestigeCount: number;
  sharePrice: number;
  changePct: number;
  history: number[];
}

export interface PredictionMarket {
  id: number;
  category: string;
  title: string;
  subtitle: string;
  yesPrice: number;
  noPrice: number;
  volumeUsd: number;
  remainingSec: number;
}

export interface TapePrint {
  ticker: string;
  side: string;
  shares: number;
  price: number;
  trader: string;
}

export interface ExchangeSnapshot {
  tick: number;
  online: number;
  nextPressIn: number;
  press: PressConfEvent | null;
  stocks: StockData[];
  ventures: PlayerVenture[];
  predictions: PredictionMarket[];
  tape: TapePrint[];
}

export interface LongPosition {
  shares: number;
  avgCost: number;
}

export interface ShortPosition {
  shares: number;
  entryPrice: number;
  collateral: number;
  leverage: number;
}

export interface KalshiPosition {
  id: string;
  marketId: number;
  title: string;
  side: 'YES' | 'NO';
  contracts: number;
  entryPrice: number;
  costUsd: number;
}

export interface TraderLeaderRow {
  name: string;
  netWorth: number;
  rankTitle: string;
}

export interface TraderProfile {
  name: string;
  cash: number;
  longs: Record<string, LongPosition>;
  shorts: Record<string, ShortPosition>;
  ventureHoldings: Record<string, LongPosition>;
  kalshiBets: KalshiPosition[];
  realizedPnl: number;
  kalshiWins: number;
  kalshiLosses: number;
  dividendsEarned: number;
  serverUrl: string;
  muted: boolean;
}
