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
  halted?: boolean;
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

export interface RestingOrderBookEntry {
  id: string;
  ticker: string;
  side: string;
  orderType: string;
  shares: number;
  limitPrice: number | null;
  stopPrice: number | null;
  trader: string;
}

export interface ExchangeSnapshot {
  tick: number;
  online: number;
  marketHalted?: boolean;
  volatilityScale?: number;
  nextPressIn: number;
  press: PressConfEvent | null;
  stocks: StockData[];
  ventures: PlayerVenture[];
  predictions: PredictionMarket[];
  tape: TapePrint[];
  restingOrders?: RestingOrderBookEntry[];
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

export type OptionType = 'CALL' | 'PUT';
export type OptionAction = 'BTO' | 'STC' | 'STO' | 'BTC';

export interface OptionContract {
  contractKey: string;
  ticker: string;
  type: OptionType;
  strike: number;
  expiryId: string;
  expiryLabel: string;
  expiresAt: number;
  timeLeftSec: number;
  bid: number;
  ask: number;
  mark: number;
  iv: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  intrinsic: number;
  extrinsic: number;
  itm: boolean;
  volume: number;
  openInterest: number;
}

export interface OptionPosition {
  id: string;
  contractKey: string;
  ticker: string;
  type: OptionType;
  strike: number;
  expiryId: string;
  expiryLabel: string;
  expiresAt: number;
  side: 'LONG' | 'SHORT';
  contracts: number;
  avgPremium: number;
  collateral: number;
  openedAt: number;
}

export interface PendingOptionOrder {
  id: string;
  ticker: string;
  contractKey: string;
  type: OptionType;
  strike: number;
  expiryId: string;
  expiryLabel: string;
  expiresAt: number;
  action: OptionAction;
  contracts: number;
  limitPrice: number;
  createdAt: number;
}

export interface OrderHistoryEntry {
  id: string;
  createdAt: number;
  assetClass: 'STOCK' | 'OPTION';
  ticker: string;
  description: string;
  action: string;
  orderType: 'MARKET' | 'LIMIT' | 'STOP' | 'STOP_LIMIT' | 'EXPIRATION' | 'EXERCISE';
  qty: number;
  limitOrStopPrice?: number;
  fillPrice?: number;
  totalUsd: number;
  status: 'FILLED' | 'CANCELED' | 'EXPIRED';
  pnl?: number;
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
  options: OptionPosition[];
  orderHistory: OrderHistoryEntry[];
  ventureHoldings: Record<string, LongPosition>;
  kalshiBets: KalshiPosition[];
  realizedPnl: number;
  kalshiWins: number;
  kalshiLosses: number;
  dividendsEarned: number;
  serverUrl: string;
  muted: boolean;
}
