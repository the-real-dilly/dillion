import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatUsd } from '../engine/localExchange';
import type { LongPosition, ShortPosition, StockData } from '../types';

export type OrderMode = 'BUY' | 'SELL' | 'SHORT' | 'COVER';
export type SchwabOrderType = 'MARKET' | 'LIMIT' | 'STOP' | 'STOP_LIMIT';
export type SchwabTiming = 'DAY' | 'GTC' | 'IOC' | 'FOK';

export interface PendingStockOrder {
  id: string;
  ticker: string;
  action: OrderMode;
  shares: number;
  orderType: Exclude<SchwabOrderType, 'MARKET'>;
  limitPrice?: number;
  stopPrice?: number;
  timing: SchwabTiming;
  leverage: number;
  createdAt: number;
}

export interface TradeReceipt {
  confirmId: string;
  ticker: string;
  companyName: string;
  action: OrderMode;
  shares: number;
  orderType: SchwabOrderType;
  timing: SchwabTiming;
  execPrice: number;
  totalUsd: number;
  status: 'FILLED' | 'OPEN';
  timestamp: string;
}

interface SchwabTradeTicketProps {
  stocks: StockData[];
  activeStock: StockData;
  onSelectTicker: (ticker: string) => void;
  accountName: string;
  cash: number;
  myLong?: LongPosition;
  myShort?: ShortPosition;
  bidPrice: number;
  bidSize: number;
  askPrice: number;
  askSize: number;
  orderMode: OrderMode;
  onChangeOrderMode: (mode: OrderMode) => void;
  shareQty: number;
  onChangeShareQty: (qty: number) => void;
  leverage: number;
  onChangeLeverage: (lev: number) => void;
  pendingOrders: PendingStockOrder[];
  onCancelPendingOrder: (id: string) => void;
  onSubmitMarketOrder: (
    ticker: string,
    mode: OrderMode,
    qty: number,
    leverage: number,
  ) => boolean;
  onSubmitConditionalOrder: (order: Omit<PendingStockOrder, 'id' | 'createdAt'>) => PendingStockOrder;
}

const ACTION_LABELS: Record<OrderMode, string> = {
  BUY: 'Buy',
  SELL: 'Sell',
  SHORT: 'Sell Short',
  COVER: 'Buy to Cover',
};

const ORDER_TYPE_LABELS: Record<SchwabOrderType, string> = {
  MARKET: 'Market',
  LIMIT: 'Limit',
  STOP: 'Stop',
  STOP_LIMIT: 'Stop Limit',
};

const TIMING_LABELS: Record<SchwabTiming, string> = {
  DAY: 'Day Only',
  GTC: 'Good Till Canceled (GTC)',
  IOC: 'Immediate or Cancel',
  FOK: 'Fill or Kill',
};

export const SchwabTradeTicket: React.FC<SchwabTradeTicketProps> = ({
  stocks,
  activeStock,
  onSelectTicker,
  accountName,
  cash,
  myLong,
  myShort,
  bidPrice,
  bidSize,
  askPrice,
  askSize,
  orderMode,
  onChangeOrderMode,
  shareQty,
  onChangeShareQty,
  leverage,
  onChangeLeverage,
  pendingOrders,
  onCancelPendingOrder,
  onSubmitMarketOrder,
  onSubmitConditionalOrder,
}) => {
  const [step, setStep] = useState<'entry' | 'review' | 'confirm'>('entry');
  const [qtyUnit, setQtyUnit] = useState<'SHARES' | 'DOLLARS'>('SHARES');
  const [dollarInput, setDollarInput] = useState<string>('5000');
  const [orderType, setOrderType] = useState<SchwabOrderType>('MARKET');
  const [limitPriceInput, setLimitPriceInput] = useState<string>(activeStock.price.toFixed(2));
  const [stopPriceInput, setStopPriceInput] = useState<string>((activeStock.price * 0.97).toFixed(2));
  const [timing, setTiming] = useState<SchwabTiming>('DAY');
  const [reinvestDivs, setReinvestDivs] = useState<boolean>(true);
  const [skipReview, setSkipReview] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<TradeReceipt | null>(null);
  const [quoteClock, setQuoteClock] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );

  // Sync default limit/stop prices when ticker changes
  useEffect(() => {
    setLimitPriceInput(activeStock.price.toFixed(2));
    setStopPriceInput((activeStock.price * (orderMode === 'BUY' || orderMode === 'COVER' ? 1.03 : 0.97)).toFixed(2));
    setValidationError(null);
    if (step === 'review') setStep('entry');
  }, [activeStock.ticker]);

  // Live ET quote clock refresh on tick
  useEffect(() => {
    setQuoteClock(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    );
  }, [activeStock.price]);

  const parsedLimit = Math.max(0.01, Number(limitPriceInput) || activeStock.price);
  const parsedStop = Math.max(0.01, Number(stopPriceInput) || activeStock.price);

  const effectivePrice = useMemo(() => {
    if (orderType === 'LIMIT' || orderType === 'STOP_LIMIT') return parsedLimit;
    if (orderType === 'STOP') return parsedStop;
    return activeStock.price;
  }, [orderType, parsedLimit, parsedStop, activeStock.price]);

  const effectiveShares = useMemo(() => {
    if (orderMode === 'COVER' && myShort) {
      return Math.min(Math.max(1, shareQty), myShort.shares);
    }
    if (qtyUnit === 'DOLLARS') {
      const usd = Math.max(0, Number(dollarInput) || 0);
      return Math.max(1, Math.min(5000, Math.floor(usd / Math.max(0.01, effectivePrice))));
    }
    return Math.max(1, Math.min(5000, Math.round(shareQty || 1)));
  }, [qtyUnit, dollarInput, shareQty, effectivePrice, orderMode, myShort]);

  const estimatedTotal = useMemo(() => {
    const gross = effectivePrice * effectiveShares;
    return orderMode === 'SHORT' ? gross / leverage : gross;
  }, [effectivePrice, effectiveShares, orderMode, leverage]);

  const priceDeltaUsd = useMemo(() => {
    const open = activeStock.candles[0]?.o ?? activeStock.price;
    return activeStock.price - open;
  }, [activeStock]);

  const isUp = activeStock.changePct >= 0;
  const isBuySide = orderMode === 'BUY' || orderMode === 'COVER';

  const applyMaxQty = () => {
    setValidationError(null);
    if (orderMode === 'SELL') {
      const maxSh = Math.max(1, myLong?.shares || 1);
      onChangeShareQty(maxSh);
      setDollarInput((maxSh * effectivePrice).toFixed(0));
    } else if (orderMode === 'COVER') {
      const maxSh = Math.max(1, myShort?.shares || 1);
      onChangeShareQty(maxSh);
      setDollarInput((maxSh * effectivePrice).toFixed(0));
    } else if (orderMode === 'SHORT') {
      const maxSh = Math.max(1, Math.min(5000, Math.floor((cash * leverage) / Math.max(0.01, effectivePrice))));
      onChangeShareQty(maxSh);
      setDollarInput(Math.floor(cash).toString());
    } else {
      const maxSh = Math.max(1, Math.min(5000, Math.floor(cash / Math.max(0.01, effectivePrice))));
      onChangeShareQty(maxSh);
      setDollarInput(Math.floor(cash).toString());
    }
  };

  const validateOrder = (): string | null => {
    if (effectiveShares <= 0) return 'Enter a valid quantity of at least 1 share.';
    if (orderMode === 'BUY' && estimatedTotal > cash) {
      return `Insufficient cash available (${formatUsd(cash)}). Reduce quantity or enter a smaller amount.`;
    }
    if (orderMode === 'SHORT' && estimatedTotal > cash) {
      return `Insufficient margin collateral (${formatUsd(cash)} available).`;
    }
    if (orderMode === 'SELL') {
      const held = myLong?.shares || 0;
      if (held <= 0) return `You do not hold any long shares of ${activeStock.ticker} to sell.`;
      if (effectiveShares > held) return `You only hold ${held} shares of ${activeStock.ticker}.`;
    }
    if (orderMode === 'COVER') {
      const shorted = myShort?.shares || 0;
      if (shorted <= 0) return `No open short position in ${activeStock.ticker} to cover.`;
    }
    if ((orderType === 'LIMIT' || orderType === 'STOP_LIMIT') && parsedLimit <= 0) {
      return 'Enter a valid Limit Price.';
    }
    if ((orderType === 'STOP' || orderType === 'STOP_LIMIT') && parsedStop <= 0) {
      return 'Enter a valid Stop Price.';
    }
    return null;
  };

  const executeOrderNow = () => {
    const err = validateOrder();
    if (err) {
      setValidationError(err);
      setStep('entry');
      return;
    }
    setValidationError(null);

    const confirmId = `DX-${Math.floor(100000 + Math.random() * 900000)}`;
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    // Check whether Limit/Stop order is immediately marketable right now
    const isLimitImmediatelyMarketable =
      orderType === 'LIMIT' &&
      ((isBuySide && activeStock.price <= parsedLimit) || (!isBuySide && activeStock.price >= parsedLimit));

    const isStopImmediatelyTriggered =
      orderType === 'STOP' &&
      ((isBuySide && activeStock.price >= parsedStop) || (!isBuySide && activeStock.price <= parsedStop));

    if (orderType === 'MARKET' || isLimitImmediatelyMarketable || isStopImmediatelyTriggered) {
      const ok = onSubmitMarketOrder(activeStock.ticker, orderMode, effectiveShares, leverage);
      if (!ok) {
        setValidationError('Order could not be executed — check cash or position balance.');
        setStep('entry');
        return;
      }
      setReceipt({
        confirmId,
        ticker: activeStock.ticker,
        companyName: activeStock.name,
        action: orderMode,
        shares: orderMode === 'COVER' && myShort ? myShort.shares : effectiveShares,
        orderType,
        timing,
        execPrice: activeStock.price,
        totalUsd:
          orderMode === 'SHORT'
            ? (activeStock.price * effectiveShares) / leverage
            : activeStock.price * (orderMode === 'COVER' && myShort ? myShort.shares : effectiveShares),
        status: 'FILLED',
        timestamp: ts,
      });
      setStep('confirm');
      return;
    }

    // Queue working Limit / Stop / Stop-Limit order
    onSubmitConditionalOrder({
      ticker: activeStock.ticker,
      action: orderMode,
      shares: effectiveShares,
      orderType,
      limitPrice: orderType === 'LIMIT' || orderType === 'STOP_LIMIT' ? parsedLimit : undefined,
      stopPrice: orderType === 'STOP' || orderType === 'STOP_LIMIT' ? parsedStop : undefined,
      timing,
      leverage,
    });

    setReceipt({
      confirmId,
      ticker: activeStock.ticker,
      companyName: activeStock.name,
      action: orderMode,
      shares: effectiveShares,
      orderType,
      timing,
      execPrice: effectivePrice,
      totalUsd: estimatedTotal,
      status: 'OPEN',
      timestamp: ts,
    });
    setStep('confirm');
  };

  const handlePrimaryClick = () => {
    const err = validateOrder();
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    if (skipReview) {
      executeOrderNow();
    } else {
      setStep('review');
    }
  };

  const handleClear = () => {
    onChangeOrderMode('BUY');
    onChangeShareQty(10);
    setQtyUnit('SHARES');
    setDollarInput('5000');
    setOrderType('MARKET');
    setTiming('DAY');
    setLimitPriceInput(activeStock.price.toFixed(2));
    setStopPriceInput((activeStock.price * 0.97).toFixed(2));
    setValidationError(null);
    setStep('entry');
  };

  const clickQuoteFill = (px: number) => {
    setLimitPriceInput(px.toFixed(2));
    if (orderType === 'MARKET') {
      setOrderType('LIMIT');
    }
  };

  return (
    <aside id="schwab-trade-ticket" className="schwab-ticket">
      {/* 1. Iconic Charles Schwab Navy Header + Cyan-Blue Square Mark */}
      <div className="schwab-header px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="schwab-square w-9 h-9 rounded-[3px] flex flex-col items-center justify-center shrink-0 select-none shadow-sm"
            aria-hidden="true"
          >
            <span className="text-[8px] font-semibold tracking-tight opacity-95">dilly</span>
            <span className="text-[11px] font-black tracking-tight -mt-0.5">DX</span>
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-bold tracking-tight text-white leading-tight truncate">
              All-in-One Trade Ticket
            </div>
            <div className="text-[10px] text-sky-200/90 flex items-center gap-1.5 mt-0.5">
              <span className="font-semibold text-[#66d9ff]">Stocks &amp; Equities</span>
              <span>·</span>
              <span>$0 Online Commissions</span>
            </div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>Dilly Cloud</span>
          </div>
          <div className="text-[10px] font-mono-num text-slate-300">{quoteClock}</div>
        </div>
      </div>

      {/* 2. Schwab Account Strip */}
      <div className="px-3.5 py-2 bg-[#edf2f7] border-b border-[#d5dfe9] flex items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <span className="text-[10px] uppercase tracking-wider font-bold text-[#526578] block">
            Account
          </span>
          <span className="font-bold text-[#0f1d2b] truncate block">
            {accountName} · Individual (...8421)
          </span>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[10px] uppercase tracking-wider font-bold text-[#526578] block">
            Cash Available
          </span>
          <span className="font-mono-num font-extrabold text-[#005b96]">{formatUsd(cash)}</span>
        </div>
      </div>

      {/* 3. Symbol Lookup + Live Schwab Bid/Ask Quote Strip */}
      <div className="px-3.5 pt-3 pb-2.5 space-y-2.5 border-b border-[#dce4ec]">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <label htmlFor="schwab-symbol-select" className="schwab-field-label">
              Symbol
            </label>
            <select
              id="schwab-symbol-select"
              value={activeStock.ticker}
              onChange={(e) => onSelectTicker(e.target.value)}
              className="schwab-select font-mono-num"
            >
              {stocks.map((st) => (
                <option key={st.ticker} value={st.ticker}>
                  {st.ticker} — {st.name} (${st.price.toFixed(2)})
                </option>
              ))}
            </select>
          </div>
          <div className="text-right shrink-0 pt-3.5">
            <div className="font-mono-num text-lg font-extrabold text-[#0f1d2b] leading-none">
              ${activeStock.price.toFixed(2)}
            </div>
            <div
              className={`font-mono-num text-[11px] font-bold mt-0.5 ${
                isUp ? 'text-[#0b7a3e]' : 'text-[#c62828]'
              }`}
            >
              {priceDeltaUsd >= 0 ? '+' : ''}
              {priceDeltaUsd.toFixed(2)} ({isUp ? '+' : ''}
              {activeStock.changePct.toFixed(2)}%)
            </div>
          </div>
        </div>

        {/* Classic Schwab Bid / Ask Quote Ribbon */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#f3f6f9] border border-[#dce4ec] rounded-[4px] p-2 text-[11px] font-mono-num">
          <button
            type="button"
            onClick={() => clickQuoteFill(bidPrice)}
            title="Click to set Limit Price to Bid"
            className="text-left hover:bg-[#e5eef7] rounded px-1.5 py-0.5 transition cursor-pointer"
          >
            <div className="text-[9.5px] uppercase font-sans font-bold text-[#526578]">Bid</div>
            <div className="font-bold text-[#0070ba]">${bidPrice.toFixed(2)}</div>
            <div className="text-[9.5px] text-[#5c7084]">× {bidSize}</div>
          </button>
          <button
            type="button"
            onClick={() => clickQuoteFill(askPrice)}
            title="Click to set Limit Price to Ask"
            className="text-left hover:bg-[#e5eef7] rounded px-1.5 py-0.5 border-x border-[#dce4ec] transition cursor-pointer"
          >
            <div className="text-[9.5px] uppercase font-sans font-bold text-[#526578]">Ask</div>
            <div className="font-bold text-[#0070ba]">${askPrice.toFixed(2)}</div>
            <div className="text-[9.5px] text-[#5c7084]">× {askSize}</div>
          </button>
          <div className="px-1.5 py-0.5">
            <div className="text-[9.5px] uppercase font-sans font-bold text-[#526578]">Mkt Cap</div>
            <div className="font-bold text-[#0f1d2b]">
              {activeStock.marketCapB >= 1000
                ? `$${(activeStock.marketCapB / 1000).toFixed(2)}T`
                : `$${activeStock.marketCapB.toFixed(0)}B`}
            </div>
            <div className="text-[9.5px] text-[#5c7084]">
              Div {(activeStock.dividendYield * 100).toFixed(2)}%
            </div>
          </div>
        </div>
      </div>

      {/* ==================== STEP 3: SCHWAB ORDER CONFIRMATION ==================== */}
      {step === 'confirm' && receipt && (
        <div id="schwab-order-confirm" className="p-3.5 space-y-3">
          <div className="rounded-[4px] bg-[#eaf7ef] border border-[#9fd4b5] p-3 flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#0b7a3e] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[#0b7a3e]">
                {receipt.status === 'FILLED' ? 'Order Executed' : 'Order Received (Open)'}
              </div>
              <div className="text-xs text-[#1c3326] mt-0.5">
                Confirmation <span className="font-mono-num font-bold">#{receipt.confirmId}</span> ·{' '}
                {receipt.timestamp}
              </div>
            </div>
          </div>

          <div className="rounded-[4px] border border-[#dce4ec] divide-y divide-[#e6ecf2] text-xs">
            <div className="flex justify-between px-3 py-2 bg-[#f8fafc]">
              <span className="text-[#4a5c6e] font-semibold">Action &amp; Symbol</span>
              <span className="font-bold text-[#0f1d2b]">
                {ACTION_LABELS[receipt.action]} {receipt.shares.toLocaleString()} {receipt.ticker}
              </span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">Order Type / Timing</span>
              <span className="font-semibold text-[#0f1d2b]">
                {ORDER_TYPE_LABELS[receipt.orderType]} · {TIMING_LABELS[receipt.timing]}
              </span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">
                {receipt.status === 'FILLED' ? 'Execution Price' : 'Target Price'}
              </span>
              <span className="font-mono-num font-bold text-[#0f1d2b]">
                ${receipt.execPrice.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">Commission</span>
              <span className="font-mono-num font-bold text-[#0b7a3e]">$0.00</span>
            </div>
            <div className="flex justify-between px-3 py-2 bg-[#f3f6f9]">
              <span className="font-bold text-[#0f1d2b]">
                {receipt.action === 'SHORT' ? 'Margin Collateral' : 'Total Trade Value'}
              </span>
              <span className="font-mono-num font-extrabold text-[#0f1d2b]">
                {formatUsd(receipt.totalUsd)}
              </span>
            </div>
          </div>

          <button
            type="button"
            id="schwab-btn-new-order"
            onClick={() => setStep('entry')}
            className="schwab-btn-blue w-full py-2.5 text-xs tracking-wide cursor-pointer min-h-[42px]"
          >
            Place Another Order
          </button>
        </div>
      )}

      {/* ==================== STEP 2: SCHWAB VERIFY YOUR ORDER ==================== */}
      {step === 'review' && (
        <div id="schwab-order-review" className="p-3.5 space-y-3">
          <div className="rounded-[4px] bg-[#eef6fc] border-l-4 border-[#0070ba] px-3 py-2.5">
            <div className="text-xs font-extrabold text-[#005288]">Verify Your Order</div>
            <p className="text-[11px] text-[#334e68] mt-0.5 leading-snug">
              Please review your order details carefully before submitting to Dilly Exchange.
            </p>
          </div>

          <div className="rounded-[4px] border border-[#dce4ec] divide-y divide-[#e6ecf2] text-xs">
            <div className="flex justify-between px-3 py-2 bg-[#f8fafc]">
              <span className="text-[#4a5c6e] font-semibold">Account</span>
              <span className="font-bold text-[#0f1d2b]">Individual (...8421)</span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">Action</span>
              <span className={`font-extrabold ${isBuySide ? 'text-[#0b7a3e]' : 'text-[#c62828]'}`}>
                {ACTION_LABELS[orderMode]}
                {orderMode === 'SHORT' ? ` (${leverage}× Margin)` : ''}
              </span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">Symbol</span>
              <span className="font-mono-num font-bold text-[#0f1d2b]">
                {activeStock.ticker} ({activeStock.name})
              </span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">Quantity</span>
              <span className="font-mono-num font-bold text-[#0f1d2b]">
                {effectiveShares.toLocaleString()} {effectiveShares === 1 ? 'Share' : 'Shares'}
              </span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">Order Type</span>
              <span className="font-semibold text-[#0f1d2b]">
                {ORDER_TYPE_LABELS[orderType]}
                {orderType === 'LIMIT' ? ` @ $${parsedLimit.toFixed(2)}` : ''}
                {orderType === 'STOP' ? ` @ $${parsedStop.toFixed(2)}` : ''}
                {orderType === 'STOP_LIMIT'
                  ? ` (Stop $${parsedStop.toFixed(2)} / Lmt $${parsedLimit.toFixed(2)})`
                  : ''}
              </span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">Timing</span>
              <span className="font-semibold text-[#0f1d2b]">{TIMING_LABELS[timing]}</span>
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-[#4a5c6e] font-semibold">Commission</span>
              <span className="font-mono-num font-bold text-[#0b7a3e]">$0.00</span>
            </div>
            <div className="flex justify-between px-3 py-2.5 bg-[#f3f6f9]">
              <span className="font-extrabold text-[#0f1d2b]">
                {orderMode === 'SHORT' ? 'Est. Margin Requirement' : 'Estimated Order Total'}
              </span>
              <span className="font-mono-num text-sm font-extrabold text-[#0f1d2b]">
                {formatUsd(estimatedTotal)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              id="schwab-btn-change"
              onClick={() => setStep('entry')}
              className="schwab-btn-outline py-2.5 text-xs cursor-pointer min-h-[44px]"
            >
              ← Change Order
            </button>
            <button
              type="button"
              id="schwab-btn-place-order"
              onClick={executeOrderNow}
              className={`${
                isBuySide ? 'schwab-btn-review' : 'schwab-btn-sell'
              } py-2.5 text-xs tracking-wide cursor-pointer min-h-[44px]`}
            >
              Place Order
            </button>
          </div>
        </div>
      )}

      {/* ==================== STEP 1: SCHWAB ORDER ENTRY FORM ==================== */}
      {step === 'entry' && (
        <div className="p-3.5 space-y-3">
          {validationError && (
            <div
              role="alert"
              className="rounded-[4px] bg-[#fef2f2] border border-[#f5b7b1] px-3 py-2 text-xs text-[#9e1c1c] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#c62828]" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Schwab Action Selector */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="schwab-field-label !mb-0">Action</span>
              <span
                className={`text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-[3px] ${
                  isBuySide
                    ? 'bg-[#e6f4ec] text-[#0b7a3e]'
                    : 'bg-[#fdecec] text-[#c62828]'
                }`}
              >
                {ACTION_LABELS[orderMode]}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(['BUY', 'SELL', 'SHORT', 'COVER'] as OrderMode[]).map((m) => {
                const active = orderMode === m;
                return (
                  <button
                    key={m}
                    id={`order-mode-${m}`}
                    type="button"
                    onClick={() => {
                      onChangeOrderMode(m);
                      setValidationError(null);
                    }}
                    className={`py-2 sm:py-1.5 rounded-[4px] text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? m === 'BUY' || m === 'COVER'
                          ? 'bg-[#0b7a3e] border-[#096432] text-white shadow-xs'
                          : 'bg-[#c62828] border-[#9e1c1c] text-white shadow-xs'
                        : 'bg-[#f8fafc] border-[#cbd5e1] text-[#3a4d60] hover:bg-[#eef4fa] hover:border-[#0070ba]'
                    }`}
                  >
                    {m === 'SHORT' ? 'Sell Short' : m === 'COVER' ? 'Cover' : m === 'BUY' ? 'Buy' : 'Sell'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity + Shares/Dollars Toggle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="schwab-qty-input" className="schwab-field-label !mb-0">
                Quantity
              </label>
              <div className="inline-flex rounded-[4px] border border-[#cbd5e1] overflow-hidden text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setQtyUnit('SHARES')}
                  className={`px-2 py-0.5 cursor-pointer ${
                    qtyUnit === 'SHARES'
                      ? 'bg-[#0070ba] text-white'
                      : 'bg-white text-[#4a5c6e] hover:bg-[#f3f6f9]'
                  }`}
                >
                  Shares
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQtyUnit('DOLLARS');
                    setDollarInput(Math.max(100, Math.round(shareQty * effectivePrice)).toString());
                  }}
                  className={`px-2 py-0.5 cursor-pointer border-l border-[#cbd5e1] ${
                    qtyUnit === 'DOLLARS'
                      ? 'bg-[#0070ba] text-white'
                      : 'bg-white text-[#4a5c6e] hover:bg-[#f3f6f9]'
                  }`}
                >
                  Dollars $
                </button>
              </div>
            </div>

            {qtyUnit === 'SHARES' ? (
              <div className="flex items-stretch gap-1">
                <button
                  type="button"
                  aria-label="Decrease shares"
                  onClick={() => onChangeShareQty(Math.max(1, shareQty - 1))}
                  className="px-3 rounded-[4px] border border-[#aebcc9] bg-[#f8fafc] hover:bg-[#e8eff6] font-bold text-[#0f1d2b] cursor-pointer"
                >
                  −
                </button>
                <input
                  id="schwab-qty-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={5000}
                  value={shareQty}
                  onChange={(e) => {
                    onChangeShareQty(Math.max(1, Number(e.target.value) || 1));
                    setValidationError(null);
                  }}
                  className="schwab-input font-mono-num text-center"
                />
                <button
                  type="button"
                  aria-label="Increase shares"
                  onClick={() => onChangeShareQty(Math.min(5000, shareQty + 1))}
                  className="px-3 rounded-[4px] border border-[#aebcc9] bg-[#f8fafc] hover:bg-[#e8eff6] font-bold text-[#0f1d2b] cursor-pointer"
                >
                  +
                </button>
              </div>
            ) : (
              <div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4a5c6e] font-bold text-sm">
                    $
                  </span>
                  <input
                    id="schwab-qty-input"
                    type="number"
                    inputMode="decimal"
                    min={1}
                    value={dollarInput}
                    onChange={(e) => {
                      setDollarInput(e.target.value);
                      setValidationError(null);
                    }}
                    className="schwab-input font-mono-num !pl-7"
                  />
                </div>
                <div className="text-[10.5px] text-[#4a5c6e] mt-1 font-mono-num">
                  ≈ <b>{effectiveShares.toLocaleString()}</b> whole shares @ ${effectivePrice.toFixed(2)}
                </div>
              </div>
            )}

            <div className="grid grid-cols-5 gap-1 text-[11px] font-mono-num">
              {[1, 10, 50, 100].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQtyUnit('SHARES');
                    onChangeShareQty(q);
                    setValidationError(null);
                  }}
                  className="py-1.5 sm:py-1 rounded-[4px] bg-[#f8fafc] hover:bg-[#e6f2fb] border border-[#cbd5e1] hover:border-[#0070ba] text-[#1e3246] font-bold cursor-pointer"
                >
                  {q}
                </button>
              ))}
              <button
                type="button"
                onClick={applyMaxQty}
                className="py-1.5 sm:py-1 rounded-[4px] bg-[#eef6fc] hover:bg-[#dbeeff] border border-[#0070ba]/50 text-[#005b96] font-extrabold cursor-pointer"
              >
                Max
              </button>
            </div>
          </div>

          {/* Order Type + Timing (Classic Schwab 2-Column Row) */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="schwab-order-type" className="schwab-field-label">
                Order Type
              </label>
              <select
                id="schwab-order-type"
                value={orderType}
                onChange={(e) => {
                  const next = e.target.value as SchwabOrderType;
                  setOrderType(next);
                  setLimitPriceInput(activeStock.price.toFixed(2));
                  setStopPriceInput((activeStock.price * (isBuySide ? 1.02 : 0.98)).toFixed(2));
                }}
                className="schwab-select"
              >
                <option value="MARKET">Market</option>
                <option value="LIMIT">Limit</option>
                <option value="STOP">Stop</option>
                <option value="STOP_LIMIT">Stop Limit</option>
              </select>
            </div>
            <div>
              <label htmlFor="schwab-timing" className="schwab-field-label">
                Timing
              </label>
              <select
                id="schwab-timing"
                value={timing}
                onChange={(e) => setTiming(e.target.value as SchwabTiming)}
                className="schwab-select"
              >
                <option value="DAY">Day Only</option>
                <option value="GTC">GTC</option>
                <option value="IOC">IOC</option>
                <option value="FOK">Fill or Kill</option>
              </select>
            </div>
          </div>

          {/* Conditional Limit / Stop Price Inputs */}
          {(orderType === 'LIMIT' || orderType === 'STOP' || orderType === 'STOP_LIMIT') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-[4px] bg-[#f3f6f9] border border-[#dce4ec]">
              {(orderType === 'STOP' || orderType === 'STOP_LIMIT') && (
                <div>
                  <label htmlFor="schwab-stop-price" className="schwab-field-label">
                    Stop Price ($)
                  </label>
                  <input
                    id="schwab-stop-price"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={stopPriceInput}
                    onChange={(e) => setStopPriceInput(e.target.value)}
                    className="schwab-input font-mono-num"
                  />
                </div>
              )}
              {(orderType === 'LIMIT' || orderType === 'STOP_LIMIT') && (
                <div className={orderType === 'LIMIT' ? 'sm:col-span-2' : ''}>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="schwab-limit-price" className="schwab-field-label !mb-0">
                      Limit Price ($)
                    </label>
                    <div className="flex gap-1 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setLimitPriceInput(bidPrice.toFixed(2))}
                        className="text-[#0070ba] hover:underline cursor-pointer"
                      >
                        Bid
                      </button>
                      <span className="text-[#94a3b8]">|</span>
                      <button
                        type="button"
                        onClick={() => setLimitPriceInput(activeStock.price.toFixed(2))}
                        className="text-[#0070ba] hover:underline cursor-pointer"
                      >
                        Last
                      </button>
                      <span className="text-[#94a3b8]">|</span>
                      <button
                        type="button"
                        onClick={() => setLimitPriceInput(askPrice.toFixed(2))}
                        className="text-[#0070ba] hover:underline cursor-pointer"
                      >
                        Ask
                      </button>
                    </div>
                  </div>
                  <input
                    id="schwab-limit-price"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={limitPriceInput}
                    onChange={(e) => setLimitPriceInput(e.target.value)}
                    className="schwab-input font-mono-num"
                  />
                </div>
              )}
            </div>
          )}

          {/* Margin Leverage selector when Sell Short is active */}
          {orderMode === 'SHORT' && (
            <div className="p-2.5 rounded-[4px] bg-[#fff8eb] border border-[#f5d08a] space-y-1.5">
              <div className="flex justify-between text-[11px] font-bold text-[#7c4d03]">
                <span>Margin Leverage</span>
                <span className="font-mono-num">{leverage}× Margin</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 font-mono-num text-xs">
                {[1, 2, 5].map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => onChangeLeverage(lv)}
                    className={`py-1.5 rounded-[4px] font-bold border cursor-pointer ${
                      leverage === lv
                        ? 'bg-[#0070ba] border-[#005b96] text-white'
                        : 'bg-white border-[#cbd5e1] text-[#3a4d60]'
                    }`}
                  >
                    {lv}×
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Schwab Special Options Checkboxes */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#3a4d60]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={reinvestDivs}
                onChange={(e) => setReinvestDivs(e.target.checked)}
                className="accent-[#0070ba] w-3.5 h-3.5"
              />
              <span>Reinvest Dividends</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                id="schwab-skip-review"
                type="checkbox"
                checked={skipReview}
                onChange={(e) => setSkipReview(e.target.checked)}
                className="accent-[#0070ba] w-3.5 h-3.5"
              />
              <span>1-Click (Skip Review)</span>
            </label>
          </div>

          {/* Schwab Estimated Order Summary Band */}
          <div className="schwab-band -mx-3.5 px-3.5 py-2.5 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#4a5c6e] font-medium">
                {orderMode === 'SHORT' ? 'Margin Requirement' : 'Estimated Order Value'}
              </span>
              <span className="font-mono-num font-extrabold text-[#0f1d2b]">
                {formatUsd(estimatedTotal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4a5c6e] font-medium">Commission</span>
              <span className="font-mono-num font-bold text-[#0b7a3e]">$0.00</span>
            </div>
            <div className="flex justify-between pt-1 border-t border-[#d8e1ea] text-[11px]">
              <span className="text-[#4a5c6e]">Your Position ({activeStock.ticker})</span>
              <span className="font-mono-num font-bold text-[#0f1d2b]">
                {myLong ? `${myLong.shares} Long` : '0 Long'}
                {myShort ? ` · ${myShort.shares} Short (${myShort.leverage}×)` : ''}
              </span>
            </div>
          </div>

          {/* Schwab Primary Action Footer: Clear + Review Order / Place Order */}
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleClear}
              className="px-3.5 py-2.5 rounded-[4px] border border-[#cbd5e1] bg-white hover:bg-[#f3f6f9] text-[#3a4d60] text-xs font-bold cursor-pointer min-h-[44px]"
            >
              Clear
            </button>
            <button
              type="button"
              id="btn-submit-order"
              onClick={handlePrimaryClick}
              className={`${
                isBuySide ? 'schwab-btn-review' : 'schwab-btn-sell'
              } flex-1 py-2.5 px-4 text-xs sm:text-[13px] tracking-wide cursor-pointer min-h-[44px]`}
            >
              {skipReview
                ? orderMode === 'COVER'
                  ? `Place Order · Cover ${activeStock.ticker}`
                  : `Place ${ACTION_LABELS[orderMode]} Order (${effectiveShares})`
                : 'Review Order'}
            </button>
          </div>
        </div>
      )}

      {/* 4. Working Open Orders (Limit / Stop / Stop Limit) */}
      {pendingOrders.length > 0 && (
        <div className="border-t border-[#dce4ec] bg-[#f8fafc] px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-[#005288]">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#0070ba]" />
              Open Orders ({pendingOrders.length})
            </span>
            <span className="text-[10px] font-semibold text-[#526578]">Auto-executes live</span>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {pendingOrders.map((o) => (
              <div
                key={o.id}
                className="flex items-center justify-between gap-2 bg-white border border-[#d5dfe9] rounded-[4px] px-2.5 py-1.5 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#0f1d2b] truncate">
                    <span
                      className={
                        o.action === 'BUY' || o.action === 'COVER'
                          ? 'text-[#0b7a3e]'
                          : 'text-[#c62828]'
                      }
                    >
                      {ACTION_LABELS[o.action]}
                    </span>{' '}
                    {o.shares} {o.ticker}
                  </div>
                  <div className="text-[10px] font-mono-num text-[#526578]">
                    {o.orderType === 'LIMIT' && o.limitPrice != null
                      ? `Limit $${o.limitPrice.toFixed(2)}`
                      : o.orderType === 'STOP' && o.stopPrice != null
                        ? `Stop $${o.stopPrice.toFixed(2)}`
                        : `Stop $${(o.stopPrice ?? 0).toFixed(2)} / Lmt $${(o.limitPrice ?? 0).toFixed(2)}`}{' '}
                    · {o.timing}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onCancelPendingOrder(o.id)}
                  title="Cancel Order"
                  className="px-2 py-1 rounded-[3px] border border-[#f5b7b1] bg-[#fef2f2] hover:bg-[#fde2e2] text-[#c62828] text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                  Cancel
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Open Position Gain/Loss Footer Strip */}
      {(myLong || myShort) && (
        <div className="border-t border-[#dce4ec] bg-[#eef6fc] px-3.5 py-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-extrabold text-[#005288]">
            <span>Open Position · {activeStock.ticker}</span>
            <ShieldCheck className="w-3.5 h-3.5 text-[#0070ba]" />
          </div>
          {myLong && (
            <div className="flex justify-between font-mono-num">
              <span className="text-[#2c3e50]">
                Long {myLong.shares} @ ${myLong.avgCost.toFixed(2)}
              </span>
              <span
                className={
                  activeStock.price >= myLong.avgCost
                    ? 'text-[#0b7a3e] font-extrabold'
                    : 'text-[#c62828] font-extrabold'
                }
              >
                {activeStock.price >= myLong.avgCost ? '+' : ''}
                {formatUsd((activeStock.price - myLong.avgCost) * myLong.shares)}
              </span>
            </div>
          )}
          {myShort && (
            <div className="flex justify-between font-mono-num">
              <span className="text-[#2c3e50]">
                Short {myShort.shares} @ ${myShort.entryPrice.toFixed(2)} ({myShort.leverage}×)
              </span>
              <span
                className={
                  myShort.entryPrice >= activeStock.price
                    ? 'text-[#0b7a3e] font-extrabold'
                    : 'text-[#c62828] font-extrabold'
                }
              >
                {myShort.entryPrice >= activeStock.price ? '+' : ''}
                {formatUsd((myShort.entryPrice - activeStock.price) * myShort.shares * myShort.leverage)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Subtle Schwab Brokerage Footer */}
      <div className="px-3.5 py-2 bg-[#f8fafc] border-t border-[#e2e8f0] flex items-center justify-between text-[10px] text-[#5c7084]">
        <span className="inline-flex items-center gap-1">
          <RefreshCw className="w-2.5 h-2.5 text-[#0070ba]" />
          Real-time quotes · Dilly Exchange
        </span>
        <span>$0 Online Equity Trades</span>
      </div>
    </aside>
  );
};
