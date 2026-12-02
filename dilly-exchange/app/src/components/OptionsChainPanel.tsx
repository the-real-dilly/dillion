import React, { useEffect, useMemo, useState } from 'react';
import {
  buildOptionsChain,
  formatCountdown,
  formatOptionSymbol,
  getActiveExpiries,
  type OptionChainRow,
} from '../engine/optionsEngine';
import { formatUsd } from '../engine/localExchange';
import type {
  LongPosition,
  OptionAction,
  OptionContract,
  OptionPosition,
  OptionType,
  StockData,
} from '../types';

interface OptionsChainPanelProps {
  stock: StockData;
  cash: number;
  myLong: LongPosition | undefined;
  myOptions: OptionPosition[];
  pressActive: boolean;
  onExecuteOptionMarket: (contract: OptionContract, action: OptionAction, contracts: number) => boolean;
  onQueueOptionLimit: (
    contract: OptionContract,
    action: OptionAction,
    contracts: number,
    limitPrice: number,
  ) => void;
}

export const OptionsChainPanel: React.FC<OptionsChainPanelProps> = ({
  stock,
  cash,
  myLong,
  myOptions,
  pressActive,
  onExecuteOptionMarket,
  onQueueOptionLimit,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expiryIdx, setExpiryIdx] = useState<number>(1); // Default Weekly · 5m
  const [chainFilter, setChainFilter] = useState<'STRADDLE' | 'CALLS' | 'PUTS'>('STRADDLE');
  const [selectedChoice, setSelectedChoice] = useState<{ strike: number; type: OptionType } | null>(null);
  const [action, setAction] = useState<OptionAction>('BTO');
  const [contracts, setContracts] = useState<number>(1);
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [limitInput, setLimitInput] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const expiries = useMemo(() => getActiveExpiries(nowMs), [nowMs]);
  const activeExpiry = expiries[Math.min(expiryIdx, expiries.length - 1)] ?? expiries[0];

  const rows: OptionChainRow[] = useMemo(
    () => buildOptionsChain(stock, activeExpiry, pressActive),
    [stock, activeExpiry, pressActive],
  );

  // Pick ATM Call automatically when switching stocks or before clicking a row
  const selectedContract: OptionContract | null = useMemo(() => {
    if (rows.length === 0) return null;
    if (selectedChoice) {
      const exact = rows.find((r) => Math.abs(r.strike - selectedChoice.strike) < 0.01);
      if (exact) return selectedChoice.type === 'CALL' ? exact.call : exact.put;
    }
    const atmRow = rows.find((r) => r.atm) ?? rows[Math.floor(rows.length / 2)];
    return atmRow ? atmRow.call : null;
  }, [rows, selectedChoice]);

  useEffect(() => {
    setSelectedChoice(null);
    setFeedback(null);
  }, [stock.ticker]);

  // Existing position matching selected contract
  const matchingLong = useMemo(
    () =>
      selectedContract
        ? myOptions.find(
            (p) =>
              p.side === 'LONG' &&
              p.ticker === selectedContract.ticker &&
              p.type === selectedContract.type &&
              Math.abs(p.strike - selectedContract.strike) < 0.01 &&
              p.expiresAt === selectedContract.expiresAt,
          )
        : undefined,
    [myOptions, selectedContract],
  );

  const matchingShort = useMemo(
    () =>
      selectedContract
        ? myOptions.find(
            (p) =>
              p.side === 'SHORT' &&
              p.ticker === selectedContract.ticker &&
              p.type === selectedContract.type &&
              Math.abs(p.strike - selectedContract.strike) < 0.01 &&
              p.expiresAt === selectedContract.expiresAt,
          )
        : undefined,
    [myOptions, selectedContract],
  );

  const pickContract = (c: OptionContract, suggestedAction: OptionAction) => {
    setSelectedChoice({ strike: c.strike, type: c.type });
    setAction(suggestedAction);
    setLimitInput(
      (suggestedAction === 'BTO' || suggestedAction === 'BTC' ? c.ask : c.bid).toFixed(2),
    );
    setFeedback(null);
  };

  const ownedCountFor = (type: OptionType, strike: number): number =>
    myOptions
      .filter(
        (p) =>
          p.ticker === stock.ticker &&
          p.type === type &&
          Math.abs(p.strike - strike) < 0.01 &&
          p.expiresAt === activeExpiry.expiresAt,
      )
      .reduce((acc, p) => acc + (p.side === 'LONG' ? p.contracts : -p.contracts), 0);

  const safeQty = Math.max(1, Math.min(500, Math.floor(contracts || 1)));
  const estPrice = useMemo(() => {
    if (!selectedContract) return 0;
    if (orderType === 'LIMIT') {
      const parsed = parseFloat(limitInput);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : selectedContract.mark;
    }
    return action === 'BTO' || action === 'BTC' ? selectedContract.ask : selectedContract.bid;
  }, [selectedContract, orderType, limitInput, action]);

  const notional = estPrice * safeQty * 100;
  const isCoveredCall =
    action === 'STO' &&
    selectedContract?.type === 'CALL' &&
    (myLong?.shares ?? 0) >= safeQty * 100;

  const requiredCollateral = useMemo(() => {
    if (!selectedContract || action !== 'STO') return 0;
    if (selectedContract.type === 'PUT') {
      // Cash-secured put collateral (25% margin floor or full strike capped cleanly for fun gameplay)
      return Math.max(0, selectedContract.strike * safeQty * 100 * 0.35 - notional);
    }
    if (isCoveredCall) return 0;
    // Naked call margin requirement
    return Math.max(notional, stock.price * safeQty * 100 * 0.3);
  }, [selectedContract, action, safeQty, notional, isCoveredCall, stock.price]);

  const breakeven = useMemo(() => {
    if (!selectedContract) return 0;
    return selectedContract.type === 'CALL'
      ? selectedContract.strike + estPrice
      : Math.max(0, selectedContract.strike - estPrice);
  }, [selectedContract, estPrice]);

  const validationError = useMemo(() => {
    if (!selectedContract) return 'Select an option contract from the chain.';
    if (safeQty <= 0) return 'Enter at least 1 contract.';
    if (orderType === 'LIMIT' && !(parseFloat(limitInput) > 0)) {
      return 'Enter a valid limit price per share.';
    }
    if (action === 'BTO' && cash < notional) {
      return `Insufficient cash (${formatUsd(notional)} needed).`;
    }
    if (action === 'STC' && (!matchingLong || matchingLong.contracts < safeQty)) {
      return `You hold ${matchingLong?.contracts ?? 0} long contract(s) on this strike.`;
    }
    if (action === 'BTC' && (!matchingShort || matchingShort.contracts < safeQty)) {
      return `You hold ${matchingShort?.contracts ?? 0} short contract(s) on this strike.`;
    }
    if (action === 'BTC' && cash < notional) {
      return `Insufficient cash to buy back (${formatUsd(notional)} needed).`;
    }
    if (action === 'STO' && cash < requiredCollateral) {
      return `Need ${formatUsd(requiredCollateral)} collateral to sell to open.`;
    }
    return null;
  }, [selectedContract, safeQty, orderType, limitInput, action, cash, notional, matchingLong, matchingShort, requiredCollateral]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContract || validationError) {
      setFeedback(validationError);
      return;
    }
    if (orderType === 'MARKET') {
      const ok = onExecuteOptionMarket(selectedContract, action, safeQty);
      if (ok) {
        setFeedback(
          `Filled ${action} ${safeQty}× ${formatOptionSymbol(
            selectedContract.ticker,
            selectedContract.expiryLabel,
            selectedContract.strike,
            selectedContract.type,
          )} @ $${estPrice.toFixed(2)}`,
        );
      }
    } else {
      const lim = parseFloat(limitInput);
      onQueueOptionLimit(selectedContract, action, safeQty, +lim.toFixed(2));
      setFeedback(
        `Working Limit: ${action} ${safeQty}× $${selectedContract.strike}${selectedContract.type === 'CALL' ? 'C' : 'P'} @ $${lim.toFixed(2)}`,
      );
    }
  };

  return (
    <div id="dx-options-panel" className="space-y-3">
      {/* Top Expiration & Chain Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0a1526] border border-slate-800 rounded-xl p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-[#38bdf8] px-1">
            Expirations
          </span>
          {expiries.map((ex, i) => (
            <button
              key={ex.id}
              type="button"
              data-expiry-idx={i}
              onClick={() => {
                setExpiryIdx(i);
                setSelectedChoice(null);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono-num font-bold transition cursor-pointer border ${
                i === expiryIdx
                  ? 'bg-[#00a0df] text-slate-950 border-[#38bdf8]'
                  : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              {ex.label}{' '}
              <span className={i === expiryIdx ? 'text-slate-900/80' : 'text-amber-300'}>
                ({formatCountdown(ex.timeLeftSec)})
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="text-[11px] font-mono-num text-slate-300 px-2 py-1 rounded bg-slate-900/90 border border-slate-800">
            Spot <b className="text-white">${stock.price.toFixed(2)}</b> · IV{' '}
            <b className="text-amber-300">
              {rows[4] ? `${Math.round(rows[4].call.iv * 100)}%` : '—'}
            </b>
          </div>
          <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[10px] font-bold">
            {(['STRADDLE', 'CALLS', 'PUTS'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setChainFilter(m)}
                className={`px-2 py-1 rounded cursor-pointer ${
                  chainFilter === m ? 'bg-[#00a0df] text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {m === 'STRADDLE' ? 'Calls & Puts' : m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split: Options Chain Table (left 8 cols) + Schwab Options Ticket (right 4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* Options Chain Table */}
        <div className="xl:col-span-8 rounded-xl bg-[#07101f] border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] font-mono-num border-collapse">
              <thead>
                <tr className="bg-[#0c1a30] text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  {chainFilter !== 'PUTS' && (
                    <th colSpan={5} className="py-1.5 px-2 text-center text-emerald-400 font-black border-r border-slate-800">
                      CALLS (Bullish · Right to Buy 100sh)
                    </th>
                  )}
                  <th className="py-1.5 px-2 text-center text-amber-300 font-black bg-[#10223d] border-r border-slate-800">
                    STRIKE
                  </th>
                  {chainFilter !== 'CALLS' && (
                    <th colSpan={5} className="py-1.5 px-2 text-center text-rose-400 font-black">
                      PUTS (Bearish · Right to Sell 100sh)
                    </th>
                  )}
                </tr>
                <tr className="bg-[#091426] text-[10px] text-slate-400 border-b border-slate-800">
                  {chainFilter !== 'PUTS' && (
                    <>
                      <th className="py-1.5 px-1.5 text-right hidden sm:table-cell">OI</th>
                      <th className="py-1.5 px-1.5 text-right">IV</th>
                      <th className="py-1.5 px-1.5 text-right">Delta</th>
                      <th className="py-1.5 px-1.5 text-right">Bid</th>
                      <th className="py-1.5 px-1.5 text-right border-r border-slate-800">Ask</th>
                    </>
                  )}
                  <th className="py-1.5 px-2 text-center bg-[#0f2038] border-r border-slate-800">
                    ${stock.ticker}
                  </th>
                  {chainFilter !== 'CALLS' && (
                    <>
                      <th className="py-1.5 px-1.5 text-right">Bid</th>
                      <th className="py-1.5 px-1.5 text-right">Ask</th>
                      <th className="py-1.5 px-1.5 text-right">Delta</th>
                      <th className="py-1.5 px-1.5 text-right">IV</th>
                      <th className="py-1.5 px-1.5 text-right hidden sm:table-cell">OI</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const callSel =
                    selectedContract?.type === 'CALL' &&
                    Math.abs(selectedContract.strike - r.strike) < 0.01;
                  const putSel =
                    selectedContract?.type === 'PUT' &&
                    Math.abs(selectedContract.strike - r.strike) < 0.01;
                  const ownCall = ownedCountFor('CALL', r.strike);
                  const ownPut = ownedCountFor('PUT', r.strike);

                  return (
                    <tr
                      key={r.strike}
                      className={`border-b border-slate-800/70 transition ${
                        r.atm ? 'bg-amber-500/5' : ''
                      }`}
                    >
                      {chainFilter !== 'PUTS' && (
                        <>
                          <td
                            className={`py-1.5 px-1.5 text-right text-slate-400 hidden sm:table-cell ${
                              r.call.itm ? 'bg-emerald-950/25' : ''
                            } ${callSel ? 'ring-1 ring-inset ring-[#00a0df]' : ''}`}
                          >
                            {r.call.openInterest.toLocaleString()}
                          </td>
                          <td
                            className={`py-1.5 px-1.5 text-right text-slate-300 ${
                              r.call.itm ? 'bg-emerald-950/25' : ''
                            }`}
                          >
                            {Math.round(r.call.iv * 100)}%
                          </td>
                          <td
                            className={`py-1.5 px-1.5 text-right text-emerald-300 ${
                              r.call.itm ? 'bg-emerald-950/25' : ''
                            }`}
                          >
                            {r.call.delta.toFixed(2)}
                          </td>
                          <td
                            className={`py-1 px-1 text-right ${
                              r.call.itm ? 'bg-emerald-950/25' : ''
                            }`}
                          >
                            <button
                              type="button"
                              data-opt-btn={`CALL-${r.strike}-BID`}
                              onClick={() => pickContract(r.call, ownCall > 0 ? 'STC' : 'STO')}
                              title="Sell Call at Bid"
                              className={`w-full px-1.5 py-1 rounded text-right font-bold cursor-pointer transition ${
                                callSel
                                  ? 'bg-[#00a0df]/25 text-white border border-[#00a0df]'
                                  : 'bg-slate-900/80 text-rose-300 hover:bg-rose-500/20'
                              }`}
                            >
                              {r.call.bid.toFixed(2)}
                            </button>
                          </td>
                          <td
                            className={`py-1 px-1 text-right border-r border-slate-800 ${
                              r.call.itm ? 'bg-emerald-950/25' : ''
                            }`}
                          >
                            <button
                              type="button"
                              data-opt-btn={`CALL-${r.strike}-ASK`}
                              onClick={() => pickContract(r.call, 'BTO')}
                              title="Buy Call at Ask"
                              className={`w-full px-1.5 py-1 rounded text-right font-bold cursor-pointer transition ${
                                callSel
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/30'
                              }`}
                            >
                              {r.call.ask.toFixed(2)}
                            </button>
                          </td>
                        </>
                      )}

                      {/* Center Strike Column */}
                      <td className="py-1.5 px-2 text-center bg-[#0d1c33] border-r border-slate-800 whitespace-nowrap">
                        <div className="font-black text-white text-xs">
                          ${r.strike % 1 === 0 ? r.strike.toFixed(0) : r.strike.toFixed(2)}
                        </div>
                        <div className="flex items-center justify-center gap-1 mt-0.5">
                          {r.atm && (
                            <span className="px-1 rounded bg-amber-400 text-slate-950 text-[8.5px] font-black">
                              ATM
                            </span>
                          )}
                          {ownCall !== 0 && (
                            <span className="px-1 rounded bg-emerald-500/25 text-emerald-300 text-[8.5px] font-black">
                              {ownCall > 0 ? `+${ownCall}C` : `${ownCall}C`}
                            </span>
                          )}
                          {ownPut !== 0 && (
                            <span className="px-1 rounded bg-rose-500/25 text-rose-300 text-[8.5px] font-black">
                              {ownPut > 0 ? `+${ownPut}P` : `${ownPut}P`}
                            </span>
                          )}
                        </div>
                      </td>

                      {chainFilter !== 'CALLS' && (
                        <>
                          <td
                            className={`py-1 px-1 text-right ${
                              r.put.itm ? 'bg-rose-950/25' : ''
                            }`}
                          >
                            <button
                              type="button"
                              data-opt-btn={`PUT-${r.strike}-BID`}
                              onClick={() => pickContract(r.put, ownPut > 0 ? 'STC' : 'STO')}
                              title="Sell Put at Bid"
                              className={`w-full px-1.5 py-1 rounded text-right font-bold cursor-pointer transition ${
                                putSel
                                  ? 'bg-[#00a0df]/25 text-white border border-[#00a0df]'
                                  : 'bg-slate-900/80 text-rose-300 hover:bg-rose-500/20'
                              }`}
                            >
                              {r.put.bid.toFixed(2)}
                            </button>
                          </td>
                          <td
                            className={`py-1 px-1 text-right ${
                              r.put.itm ? 'bg-rose-950/25' : ''
                            }`}
                          >
                            <button
                              type="button"
                              data-opt-btn={`PUT-${r.strike}-ASK`}
                              onClick={() => pickContract(r.put, 'BTO')}
                              title="Buy Put at Ask"
                              className={`w-full px-1.5 py-1 rounded text-right font-bold cursor-pointer transition ${
                                putSel
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/30'
                              }`}
                            >
                              {r.put.ask.toFixed(2)}
                            </button>
                          </td>
                          <td
                            className={`py-1.5 px-1.5 text-right text-rose-300 ${
                              r.put.itm ? 'bg-rose-950/25' : ''
                            }`}
                          >
                            {r.put.delta.toFixed(2)}
                          </td>
                          <td
                            className={`py-1.5 px-1.5 text-right text-slate-300 ${
                              r.put.itm ? 'bg-rose-950/25' : ''
                            }`}
                          >
                            {Math.round(r.put.iv * 100)}%
                          </td>
                          <td
                            className={`py-1.5 px-1.5 text-right text-slate-400 hidden sm:table-cell ${
                              r.put.itm ? 'bg-rose-950/25' : ''
                            }`}
                          >
                            {r.put.openInterest.toLocaleString()}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-1.5 bg-[#0a1426] text-[10px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>Tip: Click any <b className="text-emerald-300">Ask</b> to Buy to Open, or <b className="text-rose-300">Bid</b> to Sell. Shaded rows are In-The-Money (ITM).</span>
            <span className="font-mono-num">1 Contract = 100 Shares</span>
          </div>
        </div>

        {/* Schwab Options Order Ticket */}
        <form
          id="dx-options-ticket"
          onSubmit={handleSubmit}
          className="xl:col-span-4 rounded-xl bg-[#0a1526] border border-[#00a0df]/45 overflow-hidden"
        >
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#0b2340] to-[#0d2d52] border-b border-[#00a0df]/35 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-[#38bdf8]">
                Schwab Options Trade Ticket
              </div>
              <div className="font-mono-num text-sm font-black text-white">
                {selectedContract
                  ? formatOptionSymbol(
                      selectedContract.ticker,
                      selectedContract.expiryLabel,
                      selectedContract.strike,
                      selectedContract.type,
                    )
                  : 'Select Contract'}
              </div>
            </div>
            {selectedContract && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black font-mono-num ${
                  selectedContract.itm
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                }`}
              >
                {selectedContract.itm ? 'ITM' : 'OTM'} · {formatCountdown(selectedContract.timeLeftSec)}
              </span>
            )}
          </div>

          {selectedContract && (
            <div className="p-3.5 space-y-3">
              {/* Bid / Mark / Ask + Greeks */}
              <div className="grid grid-cols-3 gap-1.5 text-center font-mono-num">
                <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-1.5">
                  <div className="text-[9px] uppercase text-slate-400">Bid</div>
                  <div className="text-xs font-black text-rose-300">${selectedContract.bid.toFixed(2)}</div>
                </div>
                <div className="rounded-lg bg-slate-950/80 border border-[#00a0df]/35 p-1.5">
                  <div className="text-[9px] uppercase text-[#38bdf8]">Mark</div>
                  <div className="text-xs font-black text-white">${selectedContract.mark.toFixed(2)}</div>
                </div>
                <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-1.5">
                  <div className="text-[9px] uppercase text-slate-400">Ask</div>
                  <div className="text-xs font-black text-emerald-300">${selectedContract.ask.toFixed(2)}</div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1 text-center font-mono-num bg-slate-950/60 border border-slate-800/80 rounded-lg p-1.5 text-[10px]">
                <div>
                  <div className="text-slate-500">Δ Delta</div>
                  <div className="text-slate-100 font-bold">{selectedContract.delta.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Γ Gamma</div>
                  <div className="text-slate-100 font-bold">{selectedContract.gamma.toFixed(4)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Θ Theta/m</div>
                  <div className="text-rose-300 font-bold">{selectedContract.theta.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-slate-500">IV</div>
                  <div className="text-amber-300 font-bold">{Math.round(selectedContract.iv * 100)}%</div>
                </div>
              </div>

              {/* Action selector */}
              <div>
                <label className="block text-[10px] uppercase font-black tracking-wider text-slate-400 mb-1">
                  Action
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['BTO', 'Buy to Open', 'bg-emerald-500 text-slate-950'],
                      ['STC', 'Sell to Close', 'bg-rose-500 text-white'],
                      ['STO', 'Sell to Open', 'bg-amber-400 text-slate-950'],
                      ['BTC', 'Buy to Close', 'bg-sky-400 text-slate-950'],
                    ] as const
                  ).map(([code, label, activeCls]) => (
                    <button
                      key={code}
                      type="button"
                      data-opt-action={code}
                      onClick={() => {
                        setAction(code);
                        if (selectedContract) {
                          setLimitInput(
                            (code === 'BTO' || code === 'BTC'
                              ? selectedContract.ask
                              : selectedContract.bid
                            ).toFixed(2),
                          );
                        }
                      }}
                      className={`py-2 px-2 rounded-lg text-[11px] font-black transition cursor-pointer border ${
                        action === code
                          ? `${activeCls} border-transparent`
                          : 'bg-slate-950/80 text-slate-300 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Contracts & Order Type */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] uppercase font-black tracking-wider text-slate-400 mb-1">
                    Contracts (×100)
                  </label>
                  <input
                    id="opt-contracts-input"
                    type="number"
                    min={1}
                    max={500}
                    value={contracts}
                    onChange={(e) => setContracts(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-base sm:text-sm font-mono-num font-black text-white focus:border-[#00a0df] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase font-black tracking-wider text-slate-400 mb-1">
                    Order Type
                  </label>
                  <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 h-[42px] sm:h-[38px]">
                    {(['MARKET', 'LIMIT'] as const).map((ot) => (
                      <button
                        key={ot}
                        type="button"
                        onClick={() => {
                          setOrderType(ot);
                          if (ot === 'LIMIT' && !limitInput) {
                            setLimitInput(selectedContract.mark.toFixed(2));
                          }
                        }}
                        className={`rounded text-[11px] font-black cursor-pointer ${
                          orderType === ot ? 'bg-[#00a0df] text-slate-950' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {ot === 'MARKET' ? 'Market' : 'Limit'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Quick contract pills */}
              <div className="flex items-center gap-1.5">
                {[1, 2, 5, 10, 25].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setContracts(q)}
                    className={`flex-1 py-1 rounded text-[11px] font-mono-num font-bold cursor-pointer border ${
                      contracts === q
                        ? 'bg-[#00a0df]/20 border-[#00a0df] text-[#38bdf8]'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {q}×
                  </button>
                ))}
              </div>

              {orderType === 'LIMIT' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] uppercase font-black tracking-wider text-slate-400">
                      Limit Price ($/share)
                    </label>
                    <div className="flex gap-1 text-[10px] font-mono-num">
                      <button
                        type="button"
                        onClick={() => setLimitInput(selectedContract.bid.toFixed(2))}
                        className="px-1.5 py-0.5 rounded bg-slate-800 text-rose-300 cursor-pointer"
                      >
                        Bid
                      </button>
                      <button
                        type="button"
                        onClick={() => setLimitInput(selectedContract.mark.toFixed(2))}
                        className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 cursor-pointer"
                      >
                        Mid
                      </button>
                      <button
                        type="button"
                        onClick={() => setLimitInput(selectedContract.ask.toFixed(2))}
                        className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300 cursor-pointer"
                      >
                        Ask
                      </button>
                    </div>
                  </div>
                  <input
                    id="opt-limit-input"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={limitInput}
                    onChange={(e) => setLimitInput(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-base sm:text-sm font-mono-num font-black text-white focus:border-[#00a0df] outline-none"
                  />
                </div>
              )}

              {/* Payoff / Risk Summary */}
              <div className="rounded-lg bg-slate-950/85 border border-slate-800 p-2.5 space-y-1.5 text-[11px] font-mono-num">
                <div className="flex justify-between">
                  <span className="text-slate-400">
                    {action === 'STO' || action === 'STC' ? 'Est. Credit' : 'Est. Debit'} ({safeQty * 100} sh)
                  </span>
                  <span className="font-black text-white">{formatUsd(notional)}</span>
                </div>
                {action === 'STO' && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">
                      {isCoveredCall ? 'Covered by Stock' : 'Margin Collateral'}
                    </span>
                    <span className="text-amber-300 font-bold">
                      {isCoveredCall ? '$0 (Covered Call)' : formatUsd(requiredCollateral)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">Breakeven at Expiry</span>
                  <span className="text-[#38bdf8] font-bold">${breakeven.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Max Profit / Risk</span>
                  <span className="text-slate-200">
                    {action === 'BTO'
                      ? `${selectedContract.type === 'CALL' ? 'Unlimited' : formatUsd(selectedContract.strike * safeQty * 100 - notional)} / -${formatUsd(notional)}`
                      : action === 'STO'
                        ? `+${formatUsd(notional)} / High`
                        : 'Closing Position'}
                  </span>
                </div>
              </div>

              {validationError && (
                <div className="text-[11px] text-amber-300 bg-amber-950/35 border border-amber-500/35 rounded-lg px-2.5 py-1.5">
                  {validationError}
                </div>
              )}
              {feedback && !validationError && (
                <div className="text-[11px] text-emerald-300 bg-emerald-950/35 border border-emerald-500/35 rounded-lg px-2.5 py-1.5">
                  {feedback}
                </div>
              )}

              <button
                id="btn-place-option-order"
                type="submit"
                disabled={!!validationError}
                className={`w-full py-2.5 rounded-xl font-black text-sm transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  action === 'BTO' || action === 'BTC'
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-[#00a0df] hover:bg-sky-400 text-slate-950'
                }`}
              >
                {orderType === 'MARKET' ? 'Place Option Order' : 'Submit Limit Option Order'} ·{' '}
                {action} {safeQty}×
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
