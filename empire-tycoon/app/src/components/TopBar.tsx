import React, { useEffect, useRef, useState } from 'react';
import {
  Crown,
  Save,
  TrendingUp,
  Volume2,
  VolumeX,
  Music,
  Building2,
  ArrowLeft,
  Zap,
  Cloud,
  UserCheck,
} from 'lucide-react';
import { EXECUTIVE_SUIT_BY_ID } from '../data/upgrades';
import { D, formatMoney, formatNumber, formatRate } from '../engine/decimal';
import {
  calculatePendingEmpirePoints,
  computeGlobalModifiers,
  getEmpireValuation,
  getTotalRevenuePerSec,
} from '../engine/economy';
import { useAuthStore } from '../net/useAuthStore';
import { useGameStore } from '../store/useGameStore';

interface CashDeltaPill {
  id: number;
  text: string;
  positive: boolean;
}

let pillSeq = 1;

export const TopBar: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const setSaveModalOpen = useGameStore((s) => s.setSaveModalOpen);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const authUser = useAuthStore((s) => s.user);
  const authSync = useAuthStore((s) => s.syncState);
  const setAuthModalOpen = useAuthStore((s) => s.setModalOpen);

  const prevCashRef = useRef(game.cash);
  const lastPillAtRef = useRef(0);
  const [popKey, setPopKey] = useState(0);
  const [deltas, setDeltas] = useState<CashDeltaPill[]>([]);

  useEffect(() => {
    const prev = D(prevCashRef.current);
    const cur = D(game.cash);
    prevCashRef.current = game.cash;
    if (cur.eq(prev)) return;
    const diff = cur.minus(prev);
    const now = performance.now();
    // Show floating +/- cash delta pills smoothly (throttled cleanly for automated streams, instant for big spends)
    if (diff.isNegative() || now - lastPillAtRef.current > 520) {
      lastPillAtRef.current = now;
      const positive = diff.gt(0);
      const id = pillSeq++;
      const text = `${positive ? '+' : '-'}${formatMoney(diff.abs())}`;
      setPopKey((k) => k + 1);
      setDeltas([{ id, text, positive }]);
      window.setTimeout(() => {
        setDeltas((list) => list.filter((p) => p.id !== id));
      }, 880);
    }
  }, [game.cash]);

  const mods = computeGlobalModifiers(game);
  const revPerSec = getTotalRevenuePerSec(game, mods);
  const valuation = getEmpireValuation(game, mods);
  const pendingEP = calculatePendingEmpirePoints(game);
  const equippedSuit = game.equippedSuitId ? EXECUTIVE_SUIT_BY_ID[game.equippedSuitId] : null;
  const maxBoostRem = game.activeBoosts.reduce((mx, b) => Math.max(mx, b.remainingSec), 0);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B14]/95 backdrop-blur-md">
      <div className="max-w-[1600px] mx-auto px-2.5 sm:px-5 py-1.5 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        {/* Brand + Back to Dilly Gaming */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <a
            href="../index.html"
            title="Back to Dilly Gaming Studio"
            aria-label="Back to Dilly Gaming Studio"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-emerald-300 transition px-2 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Studio</span>
          </a>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-gradient-to-br from-emerald-500 to-amber-500 p-[1.5px] shadow-md shrink-0">
              <div className="w-full h-full rounded-[7px] bg-[#08101f] flex items-center justify-center">
                {equippedSuit ? (
                  <span className="text-base sm:text-lg leading-none" title={equippedSuit.name}>
                    {equippedSuit.badge}
                  </span>
                ) : (
                  <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
                )}
              </div>
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-100 leading-tight truncate">
                EMPIRE <span className="text-amber-400">TYCOON</span>
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-400 leading-none mt-0.5 truncate max-w-[140px] sm:max-w-[180px]">
                {equippedSuit
                  ? `${equippedSuit.name}`
                  : game.corporate.formed
                    ? game.corporate.companyName
                    : 'Startup Venture · Main Street'}
              </div>
            </div>
          </div>
        </div>

        {/* Live Financial Ticker */}
        <div className="order-3 lg:order-2 w-full lg:w-auto flex items-center gap-1.5 sm:gap-3 lg:flex-1 justify-between lg:justify-start lg:ml-4">
          <div className="relative flex-1 sm:flex-initial px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-xl bg-[#0d1628] border border-emerald-500/25 min-w-0 sm:min-w-[156px]">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[9px] sm:text-[10px] uppercase tracking-wider font-semibold text-slate-400 truncate">
                <span className="sm:hidden">Cash</span>
                <span className="hidden sm:inline">Liquid Treasury</span>
              </span>
              {deltas.map((d) => (
                <span
                  key={d.id}
                  className={`font-mono-num text-[9px] sm:text-[10px] font-extrabold px-1 sm:px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                    d.positive
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {d.text}
                </span>
              ))}
            </div>
            <div
              key={popKey}
              id="hud-cash"
              className="anim-ticker-pop font-mono-num text-sm sm:text-xl font-bold text-emerald-400 leading-tight truncate origin-left"
            >
              {formatMoney(game.cash)}
            </div>
          </div>

          <div className="flex-1 sm:flex-initial px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-[#0d1628] border border-slate-800 min-w-0 sm:min-w-[115px]">
            <div className="text-[9px] sm:text-[10px] uppercase tracking-wider font-semibold text-slate-400 flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="truncate">Cashflow</span>
            </div>
            <div id="hud-rps" className="font-mono-num text-xs sm:text-base font-bold text-slate-100 truncate">
              {formatRate(revPerSec)}
            </div>
          </div>

          <div className="hidden md:block px-3 py-1.5 rounded-xl bg-[#0d1628] border border-slate-800 min-w-[120px]">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Empire Valuation
            </div>
            <div className="font-mono-num text-sm sm:text-base font-bold text-amber-300">
              {formatMoney(valuation)}
            </div>
          </div>

          {mods.activeBoostRevMult > 1 && (
            <button
              type="button"
              onClick={() => setActiveTab('prestige')}
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] sm:text-xs font-extrabold animate-pulse cursor-pointer shrink-0"
            >
              <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
              <span className="font-mono-num">
                ×{mods.activeBoostRevMult} · {Math.ceil(maxBoostRem)}s
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('prestige')}
            className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-[#0d1628] hover:bg-[#13203a] border border-amber-500/25 text-left transition cursor-pointer shrink-0"
          >
            <div className="text-[9px] sm:text-[10px] uppercase tracking-wider font-semibold text-amber-400 flex items-center gap-1">
              <Crown className="w-3 h-3" />
              <span className="hidden sm:inline">Empire Points</span>
              <span className="sm:hidden">EP</span>
            </div>
            <div className="font-mono-num text-xs sm:text-sm font-bold text-amber-200 flex items-center gap-1">
              <span>{formatNumber(game.empirePoints, 0)}</span>
              {pendingEP.gt(0) && (
                <span className="text-[9px] sm:text-[11px] px-1 sm:px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                  +{formatNumber(pendingEP, 0)}
                </span>
              )}
            </div>
          </button>
        </div>

        {/* Utility Actions */}
        <div className="order-2 lg:order-3 flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            aria-label={game.settings.musicEnabled ? 'Stop ambient music' : 'Play ambient music'}
            title={game.settings.musicEnabled ? 'Stop ambient music' : 'Play ambient music'}
            onClick={() => updateSettings({ musicEnabled: !game.settings.musicEnabled })}
            className={`p-2 rounded-lg border text-xs transition cursor-pointer ${
              game.settings.musicEnabled
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Music className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label={game.settings.muted ? 'Unmute audio' : 'Mute audio'}
            title={game.settings.muted ? 'Unmute audio' : 'Mute audio'}
            onClick={() => updateSettings({ muted: !game.settings.muted })}
            className="p-2 rounded-lg bg-slate-900/70 border border-slate-800 text-slate-300 hover:text-emerald-300 transition cursor-pointer"
          >
            {game.settings.muted ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            id="btn-account-cloud"
            aria-label={authUser ? `Dilly ID account @${authUser.username}` : 'Sign in for Multi-Device Cloud Save'}
            onClick={() => setAuthModalOpen(true)}
            className={`inline-flex items-center gap-1.5 px-2 sm:px-3 py-2 rounded-lg border text-xs font-bold transition cursor-pointer shrink-0 ${
              authUser
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-200'
                : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/40 text-sky-200'
            }`}
          >
            {authUser ? (
              <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Cloud className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            )}
            <span className="max-w-[78px] sm:max-w-[110px] truncate">
              {authUser ? `@${authUser.username}` : 'Sign In'}
            </span>
            {authUser && authSync === 'synced' && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" title="Synced to Cloud" />
            )}
          </button>
          <button
            type="button"
            id="btn-save-settings"
            aria-label="Save & Audio Settings"
            onClick={() => setSaveModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 text-xs font-semibold text-slate-200 transition cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Save &amp; Audio</span>
          </button>
        </div>
      </div>
    </header>
  );
};
