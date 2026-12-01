import React from 'react';
import { Mic, Radio, TrendingUp, TrendingDown, Tv } from 'lucide-react';
import type { PressConfEvent } from '../types';

interface PressConferenceBannerProps {
  press: PressConfEvent | null;
  nextPressIn: number;
  selectedTicker: string;
  onTriggerPress: (ticker?: string) => void;
  onFocusTicker: (ticker: string) => void;
  onJumpKalshi: () => void;
}

export const PressConferenceBanner: React.FC<PressConferenceBannerProps> = ({
  press,
  nextPressIn,
  selectedTicker,
  onTriggerPress,
  onFocusTicker,
  onJumpKalshi,
}) => {
  if (!press) {
    return (
      <div className="dx-panel rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 border-sky-500/20">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0">
            <Tv className="w-4 h-4 text-sky-300" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-sky-300">
              <span>DX-TV Wire</span>
              <span className="font-mono-num text-[10px] sm:text-[11px] text-amber-300">
                Keynote in {nextPressIn}s
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-400 line-clamp-1 sm:truncate">
              Live CEO Press Conferences shock candles &amp; settle DillyCast contracts!
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            id="btn-trigger-press-selected"
            onClick={() => onTriggerPress(selectedTicker)}
            className="px-3 py-2 sm:py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition min-h-[38px]"
          >
            <Mic className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{selectedTicker} Press Conf</span>
          </button>
          <button
            type="button"
            id="btn-trigger-press-any"
            onClick={() => onTriggerPress()}
            className="px-3 py-2 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer min-h-[38px]"
          >
            Random CEO
          </button>
        </div>
      </div>
    );
  }

  const isVerdict = press.phase === 'verdict';
  const bullish = press.bullish;

  return (
    <div
      id="dx-press-stage"
      className={`rounded-2xl p-3 sm:p-4 border-2 transition-all ${
        !isVerdict
          ? 'dx-live-tv bg-gradient-to-r from-rose-950/90 via-[#140c18] to-slate-950 border-rose-500/70'
          : bullish
            ? 'bg-gradient-to-r from-emerald-950/90 via-[#081b15] to-slate-950 border-emerald-400/75 shadow-[0_0_28px_rgba(16,185,129,0.22)]'
            : 'bg-gradient-to-r from-rose-950/90 via-[#1f0a0e] to-slate-950 border-rose-500/75 shadow-[0_0_28px_rgba(244,63,94,0.22)]'
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
        {/* CEO Podium Avatar + Live Broadcast Feed */}
        <div className="flex items-start gap-3 sm:gap-3.5 min-w-0 flex-1">
          <div className="relative shrink-0">
            <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-slate-950 border-2 border-amber-400/65 flex items-center justify-center text-2xl sm:text-3xl shadow-xl">
              {press.ceoAvatar}
            </div>
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono-num text-[8px] sm:text-[9px] font-black uppercase tracking-wider flex items-center gap-0.5">
              <Radio className="w-2.5 h-2.5 animate-pulse" /> LIVE
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="px-1.5 sm:px-2 py-0.5 rounded bg-rose-600/90 text-white text-[9px] sm:text-[10px] font-black uppercase tracking-wider">
                DX-TV BREAKING
              </span>
              <span className="font-mono-num text-[11px] sm:text-xs font-extrabold text-amber-300">
                ${press.ticker} · {press.company}
              </span>
              <span className="hidden sm:inline text-xs text-slate-300">CEO {press.ceo}</span>
              <span className="font-mono-num text-[10px] sm:text-[11px] px-1.5 sm:px-2 py-0.5 rounded bg-black/50 border border-white/15 text-slate-200">
                {isVerdict ? `${press.remainingSec}s` : `Verdict ${press.remainingSec}s`}
              </span>
            </div>

            {!isVerdict ? (
              <>
                <div className="font-display text-sm sm:text-lg font-bold text-white leading-snug">
                  🎙️ {press.teaser}
                </div>
                <div className="text-[11px] sm:text-xs italic text-amber-200/85">{press.journalistQ}</div>
              </>
            ) : (
              <>
                <div className="font-display text-sm sm:text-lg font-extrabold text-white leading-snug flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span>{press.headline}</span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-mono-num text-[11px] sm:text-xs font-black ${
                      bullish
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-rose-500 text-white'
                    }`}
                  >
                    {bullish ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                    {bullish ? '+' : ''}
                    {press.shockPct.toFixed(1)}%
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-200 italic">&ldquo;{press.quote}&rdquo;</p>
              </>
            )}
          </div>
        </div>

        {/* Fast Reaction Buttons */}
        <div className="grid grid-cols-2 md:flex md:flex-col gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onFocusTicker(press.ticker)}
            className="px-3 py-2.5 sm:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer min-h-[40px]"
          >
            Trade ${press.ticker}
          </button>
          <button
            type="button"
            onClick={onJumpKalshi}
            className="px-3 py-2.5 sm:py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-200 text-xs font-extrabold cursor-pointer min-h-[40px]"
          >
            Bet DillyCast
          </button>
        </div>
      </div>
    </div>
  );
};
