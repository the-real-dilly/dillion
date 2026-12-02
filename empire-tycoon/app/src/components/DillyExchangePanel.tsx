import React, { useState } from 'react';
import {
  ArrowUpRight,
  Mic,
  Radio,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { D, formatMoney } from '../engine/decimal';
import { useDillyExchangeBridge } from '../net/useDillyExchangeBridge';
import { useGameStore } from '../store/useGameStore';
import { emitFxFromElement } from './FxLayer';

export const DillyExchangePanel: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const dx = useDillyExchangeBridge();
  const [kalshiStake, setKalshiStake] = useState(500);

  const cash = D(game.cash);
  const connected = dx.status === 'rust';

  return (
    <div className="space-y-5">
      {/* Header + Dilly Cloud Live Exchange Connector */}
      <section className="panel-surface rounded-2xl p-5 space-y-4 border border-amber-500/30">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {connected ? (
                <Wifi className="w-4 h-4 text-emerald-400" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-400" />
              )}
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
                Dilly Exchange (DX) · Live Global Market
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Trade the world&apos;s top corporations (<b>#1 Dilly AI</b>, <b>#2 Dilly Gaming</b>, <b>#3 Dilly Deli</b>), watch live <b>Fake Press Conferences</b>, bet <b>DillyCast YES/NO</b> contracts, and automatically IPO-list your Empire Tycoon company on Dilly Cloud so traders can invest in you!
            </p>
          </div>
          <a
            href="../dilly-exchange/index.html"
            target="_blank"
            rel="noreferrer"
            className="btn-gold px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <span>Open Full Dilly Exchange Terminal</span>
            <ArrowUpRight className="w-4 h-4" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          <div className="md:col-span-6 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                connected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-white">
                {connected ? `Dilly Cloud Live · ${dx.online} Traders Online` : 'Powered by Dilly Cloud'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {connected
                  ? 'Your Empire Tycoon company is IPO-listed live on the global tape.'
                  : 'Connect to sync live global quotes & list your Empire IPO.'}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 md:contents gap-2">
          <div className="md:col-span-3 flex items-end">
            {connected ? (
              <button
                type="button"
                onClick={() => dx.disconnectRust()}
                className="w-full py-2.5 sm:py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer min-h-[42px]"
              >
                Disconnect ({dx.pingMs ?? 1}ms)
              </button>
            ) : (
              <button
                type="button"
                id="btn-et-dx-connect"
                onClick={() => dx.connectRust()}
                className="btn-emerald w-full py-2.5 sm:py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[42px]"
              >
                Connect to Dilly Cloud
              </button>
            )}
          </div>
          <div className="md:col-span-3 flex items-end">
            <button
              type="button"
              id="btn-et-dx-press"
              onClick={() => dx.triggerPressConf('DLAI')}
              className="w-full py-2.5 sm:py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px]"
            >
              <Mic className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Dilly AI Press Conf</span>
            </button>
          </div>
          </div>
        </div>
        {dx.error && <div className="text-xs text-amber-300">{dx.error}</div>}
      </section>

      {/* Live Fake Press Conference Wire */}
      {dx.press && (
        <div
          className={`rounded-2xl p-4 border-2 ${
            dx.press.phase === 'rumor'
              ? 'bg-rose-950/60 border-rose-500/70'
              : dx.press.bullish
                ? 'bg-emerald-950/60 border-emerald-400/70'
                : 'bg-rose-950/60 border-rose-500/70'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-xl bg-slate-950 border border-amber-400/60 flex items-center justify-center text-2xl shrink-0">
              {dx.press.ceoAvatar}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black inline-flex items-center gap-1">
                  <Radio className="w-3 h-3 animate-pulse" /> DX-TV PRESS CONFERENCE
                </span>
                <span className="font-mono-num font-black text-amber-300">
                  ${dx.press.ticker} · {dx.press.company}
                </span>
                <span className="text-slate-300">CEO {dx.press.ceo}</span>
              </div>
              {dx.press.phase === 'rumor' ? (
                <div className="font-display font-bold text-white text-sm sm:text-base">
                  🎙️ {dx.press.teaser} (Verdict in {dx.press.remainingSec}s!)
                </div>
              ) : (
                <>
                  <div className="font-display font-black text-white text-sm sm:text-base">
                    {dx.press.headline} ({dx.press.bullish ? '+' : ''}
                    {dx.press.shockPct}%)
                  </div>
                  <div className="text-xs italic text-slate-200">&ldquo;{dx.press.quote}&rdquo;</div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* World's Top Listed Companies Grid — Charles Schwab Brokerage Style */}
      <section className="rounded-xl overflow-hidden bg-white text-[#0f1d2b] border border-[#cbd5e1] shadow-2xl">
        <div className="px-4 sm:px-5 py-3 bg-gradient-to-b from-[#0b2239] to-[#071728] border-b-[3px] border-[#00a0df] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[3px] bg-[#00a0df] text-white flex flex-col items-center justify-center leading-none shrink-0 font-display">
              <span className="text-[7px] font-semibold">dilly</span>
              <span className="text-[10px] font-black -mt-0.5">DX</span>
            </div>
            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-white leading-tight">
                Equities Trade Desk · Top Global Corporations
              </h2>
              <p className="text-[11px] text-sky-200/85">
                Led by #1 Dilly AI ($DLAI), #2 Dilly Gaming ($DLYG) &amp; #3 Dilly Deli ($DELI) · $0.00 Online Commissions
              </p>
            </div>
          </div>
          <div className="text-right font-mono-num">
            <div className="text-[9.5px] uppercase tracking-wider text-sky-200/80 font-bold">Cash Available</div>
            <div className="text-sm font-extrabold text-white">{formatMoney(game.cash)}</div>
          </div>
        </div>

        <div className="p-3.5 sm:p-4 bg-[#f3f6f9] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {dx.stocks.slice(0, 8).map((st) => {
            const held = game.stockPortfolio[st.ticker];
            const owned = held?.shares || 0;
            const up = st.changePct >= 0;
            const spread = Math.max(0.05, +(st.price * 0.0012).toFixed(2));
            const bid = +(st.price - spread).toFixed(2);
            const ask = +(st.price + spread).toFixed(2);
            return (
              <div
                key={st.ticker}
                className={`rounded-[6px] bg-white p-3.5 flex flex-col justify-between gap-2.5 border shadow-xs ${
                  st.worldRank <= 3 ? 'border-[#00a0df]/70 border-t-[3px] border-t-[#00a0df]' : 'border-[#d0dae5]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`font-mono-num text-[10px] font-black px-1.5 py-0.5 rounded-[3px] ${
                          st.worldRank <= 3 ? 'bg-[#0070ba] text-white' : 'bg-[#e8eff6] text-[#3a4d60]'
                        }`}
                      >
                        #{st.worldRank}
                      </span>
                      <span>{st.ceoAvatar}</span>
                      <span className="font-mono-num font-extrabold text-sm text-[#0f1d2b]">${st.ticker}</span>
                    </span>
                    <span
                      className={`font-mono-num text-xs font-bold inline-flex items-center gap-0.5 ${
                        up ? 'text-[#0b7a3e]' : 'text-[#c62828]'
                      }`}
                    >
                      {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      {up ? '+' : ''}
                      {st.changePct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="font-bold text-xs text-[#3a4d60] mt-1 truncate">{st.name}</div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="font-mono-num text-lg font-extrabold text-[#0f1d2b]">
                      ${st.price.toFixed(2)}
                    </span>
                    <span className="font-mono-num text-[10px] font-semibold text-[#526578]">
                      Cap{' '}
                      {st.marketCapB >= 1000
                        ? `$${(st.marketCapB / 1000).toFixed(2)}T`
                        : `$${st.marketCapB.toFixed(0)}B`}
                    </span>
                  </div>
                  <div className="mt-1.5 px-2 py-1 rounded-[4px] bg-[#f3f6f9] border border-[#dce4ec] flex justify-between text-[10px] font-mono-num text-[#4a5c6e]">
                    <span>Bid <b className="text-[#0070ba]">${bid.toFixed(2)}</b></span>
                    <span>Ask <b className="text-[#0070ba]">${ask.toFixed(2)}</b></span>
                  </div>
                  {owned > 0 && (
                    <div className="text-[11px] font-mono-num font-bold text-[#005b96] mt-1.5">
                      Position: {owned} sh ({formatMoney(owned * st.price)})
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={cash.lt(st.price)}
                    onClick={(e) => {
                      if (dx.tradeStock(st.ticker, 'buy', 1)) {
                        emitFxFromElement(e.currentTarget, { label: `+1 $${st.ticker}`, tone: 'emerald', count: 8 });
                      }
                    }}
                    className="py-2 sm:py-1.5 rounded-[4px] bg-[#0b7a3e] hover:bg-[#086131] disabled:opacity-40 text-white text-xs sm:text-[11px] font-bold cursor-pointer min-h-[38px] sm:min-h-0"
                  >
                    Buy 1
                  </button>
                  <button
                    type="button"
                    disabled={cash.lt(st.price * 10)}
                    onClick={(e) => {
                      if (dx.tradeStock(st.ticker, 'buy', 10)) {
                        emitFxFromElement(e.currentTarget, { label: `+10 $${st.ticker}`, tone: 'gold', count: 12 });
                      }
                    }}
                    className="py-2 sm:py-1.5 rounded-[4px] bg-[#0070ba] hover:bg-[#005b96] disabled:opacity-40 text-white text-xs sm:text-[11px] font-bold cursor-pointer min-h-[38px] sm:min-h-0"
                  >
                    Buy 10
                  </button>
                  <button
                    type="button"
                    disabled={owned <= 0}
                    onClick={() => dx.tradeStock(st.ticker, 'sell', owned)}
                    className="py-2 sm:py-1.5 rounded-[4px] bg-[#c62828] hover:bg-[#a51e1e] disabled:opacity-40 text-white text-xs sm:text-[11px] font-bold cursor-pointer min-h-[38px] sm:min-h-0"
                  >
                    Sell
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Quick DillyCast YES/NO Event Markets inside Empire Tycoon */}
      <section className="panel-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400" />
              <span>DillyCast Prediction Contracts (Live YES/NO)</span>
            </h2>
            <p className="text-xs text-slate-400">
              Wager Empire Cash on live Dilly AI prices, Press Conferences &amp; Titan Clashes — winning contracts pay $1.00 each!
            </p>
          </div>
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono-num">
            {[100, 500, 5000].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setKalshiStake(amt)}
                className={`px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-lg font-bold cursor-pointer ${
                  kalshiStake === amt ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                ${amt >= 1000 ? `${amt / 1000}K` : amt}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {dx.predictions.slice(0, 3).map((pm) => {
            const yesC = Math.round(pm.yesPrice * 100);
            const noC = 100 - yesC;
            return (
              <div key={pm.id} className="panel-card rounded-xl p-3.5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex justify-between text-[10px] font-mono-num">
                    <span className="text-sky-300 font-black">{pm.category}</span>
                    <span className="text-amber-300">{pm.remainingSec}s left</span>
                  </div>
                  <div className="font-bold text-sm text-white mt-1">{pm.title}</div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={cash.lt(kalshiStake)}
                    onClick={() => dx.betKalshi(pm.id, 'YES', kalshiStake)}
                    className="py-2.5 sm:py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 border border-emerald-400/45 text-emerald-300 font-mono-num text-xs font-black cursor-pointer min-h-[42px]"
                  >
                    YES · {yesC}¢
                  </button>
                  <button
                    type="button"
                    disabled={cash.lt(kalshiStake)}
                    onClick={() => dx.betKalshi(pm.id, 'NO', kalshiStake)}
                    className="py-2.5 sm:py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 disabled:opacity-35 border border-rose-400/45 text-rose-300 font-mono-num text-xs font-black cursor-pointer min-h-[42px]"
                  >
                    NO · {noC}¢
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
