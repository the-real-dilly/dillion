import type { OptionContract, OptionPosition, OptionType, StockData } from '../types';

export interface OptionExpiryBucket {
  id: string;
  label: string;
  shortLabel: string;
  durationSec: number;
  expiresAt: number;
  timeLeftSec: number;
}

export interface OptionChainRow {
  strike: number;
  atm: boolean;
  call: OptionContract;
  put: OptionContract;
}

const EXPIRY_SPECS = [
  { id: '0DTE', label: '0DTE · 2m', shortLabel: '2m 0DTE', durationSec: 120 },
  { id: 'WKLY', label: 'Weekly · 5m', shortLabel: '5m Wkly', durationSec: 300 },
  { id: 'MTHLY', label: 'Monthly · 15m', shortLabel: '15m Mthly', durationSec: 900 },
  { id: 'LEAPS', label: 'LEAPS · 30m', shortLabel: '30m LEAPS', durationSec: 1800 },
] as const;

// Standard normal PDF & CDF (Abramowitz & Stegun 7.1.26)
function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function normCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

export function getActiveExpiries(nowMs = Date.now()): OptionExpiryBucket[] {
  const nowSec = Math.floor(nowMs / 1000);
  return EXPIRY_SPECS.map((spec) => {
    const step = spec.durationSec;
    let bucketEnd = (Math.floor(nowSec / step) + 1) * step;
    // Roll smoothly to next cycle if fewer than 18s remain so users can comfortably buy new contracts
    if (bucketEnd - nowSec < 18) {
      bucketEnd += step;
    }
    const expiresAt = bucketEnd * 1000;
    return {
      id: `${spec.id}_${bucketEnd}`,
      label: spec.label,
      shortLabel: spec.shortLabel,
      durationSec: spec.durationSec,
      expiresAt,
      timeLeftSec: Math.max(0, Math.round((expiresAt - nowMs) / 1000)),
    };
  });
}

export function strikeIncrement(spot: number): number {
  if (spot < 25) return 1;
  if (spot < 75) return 2.5;
  if (spot < 200) return 5;
  if (spot < 500) return 10;
  if (spot < 1500) return 25;
  return 50;
}

export function generateStrikes(spot: number, countEachSide = 4): number[] {
  const step = strikeIncrement(spot);
  const atm = Math.max(step, Math.round(spot / step) * step);
  const strikes: number[] = [];
  for (let i = -countEachSide; i <= countEachSide; i++) {
    const k = +(atm + i * step).toFixed(2);
    if (k > 0) strikes.push(k);
  }
  return strikes;
}

/** Estimate live annualized IV from recent candles + volatility smile */
export function estimateStockIv(stock: StockData): number {
  const candles = stock.candles;
  if (!candles || candles.length < 4) return 0.48;
  let sumSq = 0;
  let n = 0;
  for (let i = Math.max(1, candles.length - 16); i < candles.length; i++) {
    const prev = candles[i - 1].c;
    const cur = candles[i].c;
    if (prev > 0 && cur > 0) {
      const r = Math.log(cur / prev);
      sumSq += r * r;
      n++;
    }
  }
  const perCandleVol = n > 0 ? Math.sqrt(sumSq / n) : 0.015;
  // Scale game candle volatility into an expressive option IV band (28% - 145%)
  const rawIv = perCandleVol * 26;
  return Math.max(0.28, Math.min(1.45, rawIv));
}

export function priceOptionBlackScholes(params: {
  spot: number;
  strike: number;
  timeLeftSec: number;
  iv: number;
  type: OptionType;
  riskFreeRate?: number;
}): {
  mark: number;
  bid: number;
  ask: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  intrinsic: number;
  extrinsic: number;
  itm: boolean;
} {
  const { spot, strike, timeLeftSec, iv, type, riskFreeRate = 0.045 } = params;
  const intrinsic =
    type === 'CALL' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
  const itm = intrinsic > 0;

  if (timeLeftSec <= 1 || spot <= 0 || strike <= 0) {
    const mark = +Math.max(0.01, intrinsic).toFixed(2);
    return {
      mark,
      bid: +Math.max(0.01, mark - 0.02).toFixed(2),
      ask: +(mark + 0.02).toFixed(2),
      delta: type === 'CALL' ? (itm ? 1 : 0) : itm ? -1 : 0,
      gamma: 0,
      theta: 0,
      vega: 0,
      intrinsic: +intrinsic.toFixed(2),
      extrinsic: 0,
      itm,
    };
  }

  // Map game time (seconds) to option time-to-expiry years: 1 game minute ≈ 1 trading week (7/365 yr)
  // This makes 2m 0DTE, 5m Weekly, 15m Monthly, 30m LEAPS feel rich, responsive, and realistic!
  const T = Math.max(0.0002, (timeLeftSec / 60) * (7 / 365));
  const sqrtT = Math.sqrt(T);
  const sigma = Math.max(0.15, iv);
  const d1 = (Math.log(spot / strike) + (riskFreeRate + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;

  const disc = Math.exp(-riskFreeRate * T);
  const nd1 = normCdf(d1);
  const nd2 = normCdf(d2);
  const pdf1 = normPdf(d1);

  const rawPrice =
    type === 'CALL'
      ? spot * nd1 - strike * disc * nd2
      : strike * disc * normCdf(-d2) - spot * normCdf(-d1);

  const mark = +Math.max(0.05, Math.max(intrinsic, rawPrice)).toFixed(2);
  const extrinsic = +Math.max(0, mark - intrinsic).toFixed(2);

  // Bid/Ask spread tighter near ATM, slightly wider far OTM
  const moneyness = Math.abs(spot - strike) / Math.max(1, spot);
  const spreadPct = Math.min(0.06, 0.014 + moneyness * 0.12);
  const halfSpread = Math.max(0.02, +(mark * spreadPct * 0.5).toFixed(2));
  const bid = +Math.max(0.01, mark - halfSpread).toFixed(2);
  const ask = +(mark + halfSpread).toFixed(2);

  const delta = +(type === 'CALL' ? nd1 : nd1 - 1).toFixed(3);
  const gamma = +(pdf1 / (spot * sigma * sqrtT)).toFixed(4);
  // Theta scaled to $/min in game-time so traders can read real time decay
  const annualTheta =
    type === 'CALL'
      ? -(spot * pdf1 * sigma) / (2 * sqrtT) - riskFreeRate * strike * disc * nd2
      : -(spot * pdf1 * sigma) / (2 * sqrtT) + riskFreeRate * strike * disc * normCdf(-d2);
  const thetaPerMin = +(annualTheta * (7 / 365)).toFixed(3);
  const vega = +((spot * pdf1 * sqrtT) / 100).toFixed(3);

  return {
    mark,
    bid,
    ask,
    delta,
    gamma,
    theta: thetaPerMin,
    vega,
    intrinsic: +intrinsic.toFixed(2),
    extrinsic,
    itm,
  };
}

function deterministicActivity(ticker: string, strike: number, moneyness: number, isCall: boolean) {
  let h = 2166136261;
  const s = `${ticker}:${strike}:${isCall ? 'C' : 'P'}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const r = ((h >>> 0) % 1000) / 1000;
  const atmBoost = Math.exp(-moneyness * 9);
  const oi = Math.round((450 + r * 3800) * (0.25 + atmBoost * 2.2));
  const vol = Math.round(oi * (0.18 + r * 0.45));
  return { volume: Math.max(12, vol), openInterest: Math.max(40, oi) };
}

export function buildOptionsChain(
  stock: StockData,
  expiry: OptionExpiryBucket,
  pressActive = false,
): OptionChainRow[] {
  const baseIv = estimateStockIv(stock) * (pressActive ? 1.38 : 1);
  const strikes = generateStrikes(stock.price, 4);
  const step = strikeIncrement(stock.price);
  const nearestAtm = Math.round(stock.price / step) * step;

  return strikes.map((strike) => {
    const moneyness = Math.abs(stock.price - strike) / Math.max(1, stock.price);
    // Volatility smile + skew (puts slightly richer OTM)
    const callIv = +(baseIv * (1 + moneyness * 0.55)).toFixed(3);
    const putIv = +(baseIv * (1 + moneyness * 0.78)).toFixed(3);

    const cPx = priceOptionBlackScholes({
      spot: stock.price,
      strike,
      timeLeftSec: expiry.timeLeftSec,
      iv: callIv,
      type: 'CALL',
    });
    const pPx = priceOptionBlackScholes({
      spot: stock.price,
      strike,
      timeLeftSec: expiry.timeLeftSec,
      iv: putIv,
      type: 'PUT',
    });

    const cAct = deterministicActivity(stock.ticker, strike, moneyness, true);
    const pAct = deterministicActivity(stock.ticker, strike, moneyness, false);

    const call: OptionContract = {
      contractKey: `${stock.ticker}-${expiry.id}-CALL-${strike}`,
      ticker: stock.ticker,
      type: 'CALL',
      strike,
      expiryId: expiry.id,
      expiryLabel: expiry.label,
      expiresAt: expiry.expiresAt,
      timeLeftSec: expiry.timeLeftSec,
      iv: callIv,
      ...cPx,
      ...cAct,
    };

    const put: OptionContract = {
      contractKey: `${stock.ticker}-${expiry.id}-PUT-${strike}`,
      ticker: stock.ticker,
      type: 'PUT',
      strike,
      expiryId: expiry.id,
      expiryLabel: expiry.label,
      expiresAt: expiry.expiresAt,
      timeLeftSec: expiry.timeLeftSec,
      iv: putIv,
      ...pPx,
      ...pAct,
    };

    return {
      strike,
      atm: Math.abs(strike - nearestAtm) < 0.001,
      call,
      put,
    };
  });
}

/** Live mark valuation for an existing OptionPosition */
export function markOptionPosition(
  pos: OptionPosition,
  stock: StockData | undefined,
  nowMs = Date.now(),
): {
  mark: number;
  bid: number;
  ask: number;
  delta: number;
  theta: number;
  timeLeftSec: number;
  marketValue: number;
  unrealizedPnl: number;
  pnlPct: number;
  itm: boolean;
  intrinsic: number;
} {
  const spot = stock?.price ?? pos.strike;
  const baseIv = stock ? estimateStockIv(stock) : 0.45;
  const timeLeftSec = Math.max(0, Math.round((pos.expiresAt - nowMs) / 1000));
  const priced = priceOptionBlackScholes({
    spot,
    strike: pos.strike,
    timeLeftSec,
    iv: baseIv,
    type: pos.type,
  });

  const multiplier = pos.contracts * 100;
  const costBasis = pos.avgPremium * multiplier;
  if (pos.side === 'LONG') {
    const marketValue = priced.mark * multiplier;
    const unrealizedPnl = marketValue - costBasis;
    const pnlPct = costBasis > 0 ? (unrealizedPnl / costBasis) * 100 : 0;
    return {
      ...priced,
      timeLeftSec,
      marketValue,
      unrealizedPnl,
      pnlPct,
    };
  } else {
    // SHORT option: liability = mark * 100 * contracts; equity = collateral + credit_received - buyback_cost
    const buybackCost = priced.mark * multiplier;
    const unrealizedPnl = costBasis - buybackCost;
    const marketValue = pos.collateral + unrealizedPnl;
    const denom = Math.max(1, pos.collateral || costBasis);
    const pnlPct = (unrealizedPnl / denom) * 100;
    return {
      ...priced,
      timeLeftSec,
      marketValue,
      unrealizedPnl,
      pnlPct,
    };
  }
}

export function formatOptionSymbol(
  ticker: string,
  expiryLabel: string,
  strike: number,
  type: OptionType,
): string {
  const shortExp = expiryLabel.split('·')[0]?.trim() || expiryLabel;
  return `$${ticker} ${shortExp} $${strike % 1 === 0 ? strike.toFixed(0) : strike.toFixed(2)}${type === 'CALL' ? 'C' : 'P'}`;
}

export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}
