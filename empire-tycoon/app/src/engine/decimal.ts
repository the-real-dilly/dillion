import Decimal from 'decimal.js';

// Configure high precision with very large exponent range for interplanetary & galactic scales
Decimal.set({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpPos: 100,
  toExpNeg: -18,
  maxE: 9e14,
  minE: -9e14,
});

export { Decimal };

export const ZERO = new Decimal(0);
export const ONE = new Decimal(1);
export const TEN = new Decimal(10);

export type DecimalInput = Decimal | string | number;

export function D(v: DecimalInput | undefined | null): Decimal {
  if (v instanceof Decimal) return v.isFinite() ? v : ZERO;
  if (v === undefined || v === null || v === '') return ZERO;
  try {
    const d = new Decimal(v);
    return d.isFinite() ? d : ZERO;
  } catch {
    return ZERO;
  }
}

const SUFFIXES = [
  '',
  'K',
  'M',
  'B',
  'T',
  'Qa',
  'Qi',
  'Sx',
  'Sp',
  'Oc',
  'No',
  'Dc',
  'Ud',
  'Dd',
  'Td',
  'Qad',
  'Qid',
  'Sxd',
  'Spd',
  'Ocd',
  'Nod',
  'Vg',
  'Uvg',
  'Dvg',
  'Tvg',
  'Qavg',
  'Qivg',
  'Sxvg',
  'Spvg',
  'Ocvg',
  'Novg',
  'Tg',
  'Utg',
  'Dtg',
  'Ce',
];

export function formatNumber(value: DecimalInput, decimals = 2): string {
  const d = D(value);
  if (d.isZero()) return '0';
  const neg = d.isNegative();
  const abs = d.abs();

  if (abs.lt(1000)) {
    const num = abs.toNumber();
    if (Number.isInteger(num) || abs.gte(100)) {
      return (neg ? '-' : '') + (abs.lt(10) && !Number.isInteger(num) ? abs.toFixed(decimals) : abs.toFixed(abs.gte(100) ? 0 : decimals));
    }
    return (neg ? '-' : '') + abs.toFixed(decimals);
  }

  const exp = abs.e;
  const tier = Math.floor(exp / 3);
  if (tier < SUFFIXES.length) {
    const scaled = abs.div(Decimal.pow(10, tier * 3));
    const fixed = scaled.gte(100) ? scaled.toFixed(1) : scaled.toFixed(decimals);
    return `${neg ? '-' : ''}${fixed}${SUFFIXES[tier]}`;
  }

  // Beyond Centillion: clean engineering/scientific notation
  const mantissa = abs.div(Decimal.pow(10, exp));
  return `${neg ? '-' : ''}${mantissa.toFixed(2)}e${exp}`;
}

export function formatMoney(value: DecimalInput, decimals = 2): string {
  const d = D(value);
  if (d.isNegative()) return `-$${formatNumber(d.abs(), decimals)}`;
  if (d.lt(1000)) {
    const n = d.toNumber();
    if (d.lt(100)) return `$${n.toFixed(2)}`;
    return `$${n.toFixed(n % 1 === 0 ? 0 : 2)}`;
  }
  return `$${formatNumber(d, decimals)}`;
}

export function formatRate(value: DecimalInput): string {
  return `${formatMoney(value)}/s`;
}

export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  if (seconds < 0.1) return `${Math.round(seconds * 1000)}ms`;
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  const s = Math.floor(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rs = s % 60;
  if (m < 60) return rs > 0 ? `${m}m ${rs}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h < 24) return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
  const days = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${days}d ${rh}h` : `${days}d`;
}

/**
 * Closed-form geometric series cost for buying `count` units starting at `owned`.
 * Cost = baseCost * r^owned * (r^count - 1) / (r - 1)
 */
export function geometricSeriesCost(
  baseCost: Decimal,
  growthRate: number,
  owned: number,
  count: number,
  costDiscountMultiplier = 1,
): Decimal {
  if (count <= 0) return ZERO;
  const r = new Decimal(growthRate);
  const firstTerm = baseCost.mul(r.pow(owned)).mul(costDiscountMultiplier);
  if (count === 1) return firstTerm;
  const num = r.pow(count).minus(1);
  const den = r.minus(1);
  return firstTerm.mul(num).div(den);
}

/**
 * Exact O(1) maximum affordable count for a given budget using logarithms in Decimal.js.
 * Solves: firstTerm * (r^n - 1) / (r - 1) <= budget
 */
export function maxAffordableCount(
  baseCost: Decimal,
  growthRate: number,
  owned: number,
  budget: Decimal,
  costDiscountMultiplier = 1,
): number {
  if (budget.lte(0)) return 0;
  const r = new Decimal(growthRate);
  const firstTerm = baseCost.mul(r.pow(owned)).mul(costDiscountMultiplier);
  if (budget.lt(firstTerm)) return 0;

  const ratio = budget.mul(r.minus(1)).div(firstTerm).plus(1);
  if (ratio.lte(1)) return 0;

  // n = floor(ln(ratio) / ln(r))
  const lnRatio = ratio.ln();
  const lnR = r.ln();
  let n = lnRatio.div(lnR).floor().toNumber();
  if (!Number.isFinite(n) || n < 0) return 0;
  if (n > 100000) n = 100000; // cap per single transaction for clean milestone/UI feedback

  // Verify exact boundary due to floating conversion
  while (n > 0 && geometricSeriesCost(baseCost, growthRate, owned, n, costDiscountMultiplier).gt(budget)) {
    n--;
  }
  while (n < 100000 && geometricSeriesCost(baseCost, growthRate, owned, n + 1, costDiscountMultiplier).lte(budget)) {
    n++;
  }
  return n;
}
