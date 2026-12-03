import React, { useEffect, useState } from 'react';
import {
  Users,
  Wifi,
  WifiOff,
  TrendingUp,
  TrendingDown,
  Send,
  Gift,
  Flame,
  Trophy,
  Rocket,
  Timer,
  Copy,
  Check,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { EXECUTIVE_SUIT_BY_ID } from '../data/upgrades';
import { D, formatMoney } from '../engine/decimal';
import { useMultiplayerStore } from '../net/useMultiplayerStore';
import { useGameStore } from '../store/useGameStore';
import { emitFxFromElement } from './FxLayer';

const QUICK_REACTIONS = [
  '📈 Bullish!',
  '🚀 To the Moon!',
  '💰 Deal Closed!',
  '👑 Hostile Takeover!',
];

export const MultiplayerView: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const setMultiplayerProfile = useGameStore((s) => s.setMultiplayerProfile);

  const mp = useMultiplayerStore();

  const [nameInput, setNameInput] = useState(game.multiplayerName || game.corporate.companyName || 'Apex Mogul');
  const [joinCode, setJoinCode] = useState('');
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const connected = mp.status === 'connected';
  const epBal = D(game.empirePoints);
  const cashBal = D(game.cash);
  const suitBadge = (id?: string) => (id && EXECUTIVE_SUIT_BY_ID[id]?.badge) || '🏢';

  // Pull live Global Wall Street Leaderboard immediately & auto-connect to Dilly Cloud
  useEffect(() => {
    const store = useMultiplayerStore.getState();
    void store.fetchLiveLeaderboard();
    if (store.status === 'disconnected') {
      store.connectRust();
    }
    const timer = window.setInterval(() => {
      void useMultiplayerStore.getState().fetchLiveLeaderboard();
    }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSaveAndConnect = () => {
    setMultiplayerProfile(nameInput, game.multiplayerServerUrl);
    mp.connectRust();
  };

  const handleCopyCode = () => {
    try {
      navigator.clipboard?.writeText(mp.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="space-y-5">
      {/* Connection & Syndicate Room Control Bar */}
      <section className="panel-surface rounded-2xl p-5 space-y-4 border border-emerald-500/25">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {connected ? (
                <Wifi className="w-4 h-4 text-emerald-400" />
              ) : (
                <WifiOff className="w-4 h-4 text-rose-400" />
              )}
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
                Wall Street Syndicate &amp; Live Exchange
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Powered by <b>Dilly Cloud</b> — team up in Private Syndicate Rooms for <b>+15% Synergy per partner</b>, pool Co-op Mega-Projects, race in 2-min Capitalist Sprints, trade a shared real-time Stock Exchange, wire Cash Gifts, and trigger Room-Wide EP Bull Surges!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
            {connected && (
              <>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold">
                  ● {mp.onlineTotal} Online ({mp.transport === 'rust' ? 'Dilly Cloud' : 'Local Tabs'})
                </span>
                {mp.pingMs !== null && (
                  <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300">
                    {mp.pingMs} ms
                  </span>
                )}
                <span
                  id="mp-synergy-badge"
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/45 text-amber-300 font-extrabold"
                >
                  +{mp.synergyPct}% Partner Synergy
                </span>
              </>
            )}
          </div>
        </div>

        {/* Profile + Dilly Cloud Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-1">
              Mogul Callsign
            </label>
            <input
              type="text"
              id="mp-name-input"
              maxLength={28}
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                setMultiplayerProfile(e.target.value, game.multiplayerServerUrl);
              }}
              className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-slate-950/90 border border-slate-700 text-base sm:text-sm text-white focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div className="md:col-span-3 flex items-center gap-2 px-3 py-2.5 sm:py-2 rounded-xl bg-slate-950/75 border border-slate-800 text-xs text-slate-300">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                connected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-500'
              }`}
            />
            <span className="font-semibold truncate">
              {connected ? 'Dilly Cloud Live' : 'Dilly Cloud Ready'}
            </span>
          </div>

          <div className="md:col-span-4 flex items-end gap-2">
            {connected ? (
              <button
                type="button"
                id="btn-mp-disconnect"
                onClick={() => mp.disconnect()}
                className="flex-1 py-2.5 sm:py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
              >
                Disconnect
              </button>
            ) : (
              <>
                <button
                  type="button"
                  id="btn-mp-connect"
                  onClick={handleSaveAndConnect}
                  className="btn-emerald flex-1 py-2.5 sm:py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                >
                  {mp.status === 'connecting' ? 'Connecting…' : 'Connect to Dilly Cloud'}
                </button>
                <button
                  type="button"
                  id="btn-mp-local"
                  onClick={() => {
                    setMultiplayerProfile(nameInput, game.multiplayerServerUrl);
                    mp.connectLocalTabs();
                  }}
                  title="Play live across multiple browser tabs on this device"
                  className="px-3 py-2.5 sm:py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Multi-Tab</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Syndicate Room Controls when Connected to Rust Server */}
        {connected && mp.transport === 'rust' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Active Syndicate Room:</span>
              <span
                id="mp-room-code"
                className="font-mono-num text-sm font-black tracking-[0.2em] px-3 py-1 rounded-lg bg-slate-950 border border-amber-400/50 text-amber-300"
              >
                {mp.roomCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                title="Copy Room Code"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="btn-mp-create-room"
                onClick={() => mp.createRoom()}
                className="btn-gold px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer"
              >
                Host Private Syndicate
              </button>
              {mp.roomCode !== 'WALLST' && (
                <button
                  type="button"
                  onClick={() => mp.joinGlobal()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  Wall St. Floor
                </button>
              )}
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  id="mp-join-code-input"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE"
                  className="w-32 px-2.5 py-2 sm:py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono-num text-base sm:text-xs uppercase tracking-widest text-white"
                />
                <button
                  type="button"
                  id="btn-mp-join-room"
                  disabled={joinCode.trim().length < 3}
                  onClick={() => {
                    mp.joinRoom(joinCode);
                    setJoinCode('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  Join
                </button>
              </div>
            </div>
          </div>
        )}

        {mp.error && (
          <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-3.5 py-2 text-xs text-rose-200">
            {mp.error}
          </div>
        )}
      </section>

      {/* Co-op Syndicate Mega-Project + Room-Wide EP Bull Surge + Capitalist Sprint */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Syndicate Co-op Mega-Project & Bull Boost */}
        <div className="lg:col-span-6 panel-surface rounded-2xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-widest font-bold text-emerald-400">
                Co-op Syndicate Mega-Project · Tier {mp.project.tier}
              </div>
              <h2 className="font-display font-bold text-base text-white flex items-center gap-1.5">
                <Rocket className="w-4 h-4 text-emerald-400" />
                <span>{mp.project.name}</span>
              </h2>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 font-mono-num text-xs font-extrabold text-amber-300">
              +{mp.project.epReward} EP ALL
            </span>
          </div>

          <p className="text-xs text-slate-300">{mp.project.desc}</p>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono-num">
              <span className="text-slate-400">Syndicate Funding Progress</span>
              <span id="mp-project-progress" className="text-emerald-300 font-bold">
                {mp.project.progress.toFixed(0)}%
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400 transition-all duration-300"
                style={{ width: `${Math.min(100, mp.project.progress)}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              id="btn-mp-fund-project"
              disabled={!connected || mp.transport !== 'rust' || cashBal.lt(500)}
              onClick={(e) => {
                if (mp.contributeProject()) {
                  emitFxFromElement(e.currentTarget, { label: '+20% FUNDED!', tone: 'emerald', count: 14 });
                }
              }}
              className="btn-emerald flex-1 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
            >
              Fund +20% (5% Cash, min $500)
            </button>
            <button
              type="button"
              id="btn-mp-bull-boost"
              disabled={!connected || epBal.lt(2)}
              onClick={(e) => {
                if (mp.triggerBullBoost()) {
                  emitFxFromElement(e.currentTarget, { label: '3× ROOM BOOM!', tone: 'gold', count: 18 });
                }
              }}
              className="btn-gold flex-1 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Room 3× Bull Boom (2 EP)</span>
            </button>
          </div>
        </div>

        {/* Competitive 2-Minute Capitalist Sprint Race */}
        <div className="lg:col-span-6 panel-surface rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-widest font-bold text-amber-400">
                Competitive Multiplayer Event
              </div>
              <h2 className="font-display font-bold text-base text-white flex items-center gap-1.5">
                <Timer className="w-4 h-4 text-amber-400" />
                <span>Capitalist Wealth Sprint (+5 Bonus EP)</span>
              </h2>
            </div>
            {mp.sprint.active ? (
              <span className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-400/50 font-mono-num text-sm font-black text-rose-200 animate-pulse">
                {mp.sprint.remainingSec}s LEFT
              </span>
            ) : (
              <button
                type="button"
                id="btn-mp-start-sprint"
                disabled={!connected || mp.transport !== 'rust'}
                onClick={() => mp.startSprint(120)}
                className="btn-gold px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Start 2-Min Race
              </button>
            )}
          </div>

          {mp.sprint.active ? (
            <div className="space-y-2">
              {[...mp.members]
                .sort((a, b) => b.sprintDeltaLog - a.sprintDeltaLog)
                .slice(0, 4)
                .map((m, idx) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/70 border border-amber-500/25 text-xs"
                  >
                    <span className="font-bold text-white flex items-center gap-2">
                      <span className="font-mono-num text-amber-400">#{idx + 1}</span>
                      <span>{suitBadge(m.suit)}</span>
                      <span>{m.name}</span>
                    </span>
                    <span className="font-mono-num font-extrabold text-emerald-300">
                      +{m.sprintDeltaDisplay}
                    </span>
                  </div>
                ))}
            </div>
          ) : (
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 text-xs text-slate-300 space-y-1.5">
              <p>
                Race every tycoon in your Syndicate Room to earn the most cash in 120 seconds! Use Time Warps, Bull Surges, and Stock Trades to pull ahead — winner claims <b>+5 Bonus Empire Points</b>.
              </p>
              {mp.lastSprintWinner && (
                <div className="pt-1 text-amber-300 font-bold">
                  🏆 Last Winner: {mp.lastSprintWinner.name} (+{mp.lastSprintWinner.earned} · +{mp.lastSprintWinner.epReward} EP)
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Shared Live Multiplayer Stock Exchange */}
      <section className="panel-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              <span>Shared Live Wall Street Exchange</span>
            </h2>
            <p className="text-xs text-slate-400">
              Every connected player trades on the same live Dilly Cloud order book — your buys lift the price for everyone, and your sells move the market down!
            </p>
          </div>
          <span className="text-xs font-mono-num text-emerald-300">
            Liquid Cash: {formatMoney(game.cash)}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {mp.stocks.map((st) => {
            const holding = game.stockPortfolio[st.ticker];
            const owned = holding?.shares || 0;
            const up = st.changePct >= 0;
            const hist = st.history.length >= 2 ? st.history : [st.price, st.price];
            const minP = Math.min(...hist);
            const maxP = Math.max(...hist, minP + 0.01);
            const pts = hist
              .map((v, i) => {
                const x = (i / Math.max(1, hist.length - 1)) * 100;
                const y = 26 - ((v - minP) / (maxP - minP)) * 22;
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(' ');
            const pnl = owned > 0 ? (st.price - holding.avgCost) * owned : 0;

            return (
              <div
                key={st.ticker}
                className="panel-card rounded-xl p-3 flex flex-col justify-between gap-2.5 border border-slate-800"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num font-black text-sm text-white">{st.ticker}</span>
                    <span
                      className={`font-mono-num text-[11px] font-bold inline-flex items-center gap-0.5 ${
                        up ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      {up ? '+' : ''}
                      {st.changePct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{st.name}</div>
                  <div
                    id={`stock-price-${st.ticker}`}
                    className="font-mono-num text-lg font-extrabold text-amber-200 mt-1"
                  >
                    ${st.price.toFixed(2)}
                  </div>

                  {/* Mini Sparkline */}
                  <svg viewBox="0 0 100 30" className="w-full h-7 mt-1 overflow-visible">
                    <polyline
                      fill="none"
                      stroke={up ? '#34d399' : '#f87171'}
                      strokeWidth="2"
                      points={pts}
                    />
                  </svg>

                  {owned > 0 && (
                    <div className="text-[10px] font-mono-num flex justify-between text-slate-300 mt-1">
                      <span>Owned: {owned}</span>
                      <span className={pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {pnl >= 0 ? '+' : ''}
                        {formatMoney(pnl)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    id={`stock-buy1-${st.ticker}`}
                    disabled={cashBal.lt(st.price)}
                    onClick={() => mp.tradeStock(st.ticker, 'buy', 1)}
                    className="py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 border border-emerald-500/35 text-emerald-300 text-[10px] font-extrabold cursor-pointer"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    id={`stock-buy10-${st.ticker}`}
                    disabled={cashBal.lt(st.price * 10)}
                    onClick={() => mp.tradeStock(st.ticker, 'buy', 10)}
                    className="py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 border border-emerald-500/35 text-emerald-300 text-[10px] font-extrabold cursor-pointer"
                  >
                    +10
                  </button>
                  <button
                    type="button"
                    id={`stock-sell-${st.ticker}`}
                    disabled={owned <= 0}
                    onClick={() => mp.tradeStock(st.ticker, 'sell', owned)}
                    className="py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 disabled:opacity-35 border border-rose-500/35 text-rose-300 text-[10px] font-extrabold cursor-pointer"
                  >
                    Sell
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Split: Live Syndicate Members + Chat | Global Tycoon Leaderboard + Dilly Cloud Info */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Active Room Partners & Wire Cash Gifts */}
        <div className="lg:col-span-5 panel-surface rounded-2xl p-4 space-y-3">
          <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" />
            <span>Syndicate Partners ({mp.members.length})</span>
          </h3>

          {mp.members.length === 0 ? (
            <p className="text-xs text-slate-400">
              Connect to Dilly Cloud (or Local Multi-Tab Mode) to see live tycoon partners and wire Capital Grants!
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {mp.members.map((m) => {
                const isSelf = m.id === mp.myId;
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl p-2.5 border flex items-center justify-between gap-2 ${
                      isSelf
                        ? 'bg-emerald-950/30 border-emerald-500/35'
                        : 'bg-slate-950/60 border-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                        <span>{suitBadge(m.suit)}</span>
                        <span className="truncate">{m.name}</span>
                        {isSelf && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 uppercase">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                        {m.valuationDisplay} · <span className="text-emerald-300">{m.rpsDisplay}</span> · P{m.prestigeCount}
                      </div>
                    </div>

                    {!isSelf && (
                      <button
                        type="button"
                        data-gift-target={m.id}
                        disabled={cashBal.lt(100)}
                        onClick={(e) => {
                          if (mp.sendCashGift(m.id, 0.1)) {
                            emitFxFromElement(e.currentTarget, { label: 'WIRE SENT!', tone: 'emerald', count: 10 });
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 disabled:opacity-35 border border-amber-400/40 text-amber-200 text-[10px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Gift className="w-3 h-3" />
                        <span>Gift 10%</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Syndicate Floor Chat */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="h-36 overflow-y-auto rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 space-y-1.5 text-xs">
              {mp.chat.length === 0 ? (
                <div className="text-slate-500 italic">Floor wire quiet — send a message or reaction!</div>
              ) : (
                mp.chat.map((c) => (
                  <div key={c.id} className={c.system ? 'text-amber-300/90' : 'text-slate-200'}>
                    <span className="font-bold mr-1.5">
                      {c.system ? `[${c.from}]` : `${suitBadge(c.suit)} ${c.from}:`}
                    </span>
                    <span>{c.text}</span>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap gap-1">
              {QUICK_REACTIONS.map((rx) => (
                <button
                  key={rx}
                  type="button"
                  disabled={!connected}
                  onClick={() => mp.sendChat(rx)}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-[10px] text-slate-200 cursor-pointer"
                >
                  {rx}
                </button>
              ))}
            </div>

            <form
              className="flex gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatText.trim()) return;
                mp.sendChat(chatText);
                setChatText('');
              }}
            >
              <input
                type="text"
                id="mp-chat-input"
                disabled={!connected}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={connected ? 'Message Syndicate floor…' : 'Connect to chat'}
                className="flex-1 min-w-0 px-3 py-2 sm:py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-xs text-white focus:outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                id="btn-mp-send-chat"
                disabled={!connected || !chatText.trim()}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>

        {/* Global Tycoon Leaderboard + Dilly Cloud Network Card */}
        <div className="lg:col-span-7 space-y-4">
          <div id="et-global-leaderboard" className="panel-surface rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                <span>Global Wall Street Leaderboard</span>
              </h3>
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-1.5 py-0.5 rounded font-mono-num text-[10px] font-black ${
                    connected || mp.leaderboardUpdatedAt
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {connected ? '● LIVE' : mp.leaderboardUpdatedAt ? '● CLOUD' : 'SYNCING'}
                </span>
                <button
                  type="button"
                  id="btn-et-refresh-lb"
                  onClick={() => void mp.fetchLiveLeaderboard()}
                  disabled={mp.leaderboardLoading}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${mp.leaderboardLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>
            {mp.leaderboard.length === 0 ? (
              <p className="text-xs text-slate-400">
                {mp.leaderboardLoading
                  ? 'Pulling live Global Wall Street rankings from Dilly Cloud…'
                  : 'No live players ranked yet on Dilly Cloud — connect above to claim #1 on the Global Wall Street Leaderboard!'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {mp.leaderboard.slice(0, 10).map((row, idx) => {
                  const myName = (game.multiplayerName || game.corporate.companyName || '').toLowerCase();
                  const isMe = myName && row.name.toLowerCase() === myName;
                  return (
                    <div
                      key={`${row.name}-${idx}`}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs ${
                        isMe
                          ? 'bg-sky-500/15 border-sky-400/50'
                          : 'bg-slate-950/65 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono-num font-black text-amber-400 w-6">#{idx + 1}</span>
                        <span>{suitBadge(row.suit)}</span>
                        <span className="font-bold text-white truncate">{row.name}</span>
                        {isMe && (
                          <span className="px-1 rounded bg-sky-400 text-slate-950 text-[9px] font-black">
                            YOU
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400 hidden sm:inline">
                          Prestige #{row.prestigeCount}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono-num shrink-0">
                        <span className="text-emerald-300 hidden sm:inline">{row.rpsDisplay}</span>
                        <span className="text-amber-300 font-extrabold">{row.valuationDisplay}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="panel-surface rounded-2xl p-4 space-y-2 border border-sky-500/20">
            <h3 className="font-display font-bold text-sm text-sky-300">
              ☁️ Powered by Dilly Cloud
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Live Syndicate rooms, real-time Wall Street order books, Co-op Mega-Projects, Capitalist Sprints, and worldwide Valuation leaderboards run on <b>Dilly Cloud</b>. Share your Syndicate room code with friends to stack +15% Partner Synergy!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
