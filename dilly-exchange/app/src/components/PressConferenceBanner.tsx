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
      <div className="dx-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-sky-500/20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0">
            <Tv className="w-4 h-4 text-sky-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-sky-300">
              <span>DX-TV Financial Wire</span>
              <span className="font-mono-num text-[11px] text-amber-300">
                Next CEO Keynote in {nextPressIn}s
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate">
              Stand by for live CEO Fake Press Conferences — big announcements shock stock candles &amp; settle DillyCast contracts!
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            id="btn-trigger-press-selected"
            onClick={() => onTriggerPress(selectedTicker)}
            className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Call {selectedTicker} Press Conf</span>
          </button>
          <button
            type="button"
            id="btn-trigger-press-any"
            onClick={() => onTriggerPress()}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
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
      className={`rounded-2xl p-4 border-2 transition-all ${
        !isVerdict
          ? 'dx-live-tv bg-gradient-to-r from-rose-950/90 via-[#140c18] to-slate-950 border-rose-500/70'
          : bullish
            ? 'bg-gradient-to-r from-emerald-950/90 via-[#081b15] to-slate-950 border-emerald-400/75 shadow-[0_0_28px_rgba(16,185,129,0.22)]'
            : 'bg-gradient-to-r from-rose-950/90 via-[#1f0a0e] to-slate-950 border-rose-500/75 shadow-[0_0_28px_rgba(244,63,94,0.22)]'
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* CEO Podium Avatar + Live Broadcast Feed */}
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="relative shrink-0">
            <div className="w-14 h-14 rounded-2xl bg-slate-950 border-2 border-amber-400/65 flex items-center justify-center text-3xl shadow-xl">
              {press.ceoAvatar}
            </div>
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono-num text-[9px] font-black uppercase tracking-wider flex items-center gap-0.5">
              <Radio className="w-2.5 h-2.5 animate-pulse" /> LIVE
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-rose-600/90 text-white text-[10px] font-black uppercase tracking-widest">
                DX-TV BREAKING PRESS CONFERENCE
              </span>
              <span className="font-mono-num text-xs font-extrabold text-amber-300">
                ${press.ticker} · {press.company}
              </span>
              <span className="text-xs text-slate-300">CEO {press.ceo}</span>
              <span className="font-mono-num text-[11px] px-2 py-0.5 rounded bg-black/50 border border-white/15 text-slate-200">
                {isVerdict ? `Coverage ${press.remainingSec}s` : `Verdict in ${press.remainingSec}s!`}
              </span>
            </div>

            {!isVerdict ? (
              <>
                <div className="font-display text-base sm:text-lg font-bold text-white leading-snug">
                  🎙️ {press.teaser}
                </div>
                <div className="text-xs italic text-amber-200/85">{press.journalistQ}</div>
              </>
            ) : (
              <>
                <div className="font-display text-base sm:text-lg font-extrabold text-white leading-snug flex flex-wrap items-center gap-2">
                  <span>{press.headline}</span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-mono-num text-xs font-black ${
                      bullish
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-rose-500 text-white'
                    }`}
                  >
                    {bullish ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                    {bullish ? '+' : ''}
                    {press.shockPct.toFixed(1)}% SHOCK
                  </span>
                </div>
                <p className="text-xs text-slate-200 italic">&ldquo;{press.quote}&rdquo;</p>
              </>
            )}
          </div>
        </div>

        {/* Fast Reaction Buttons */}
        <div className="flex md:flex-col gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onFocusTicker(press.ticker)}
            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
          >
            Trade ${press.ticker} Now
          </button>
          <button
            type="button"
            onClick={onJumpKalshi}
            className="px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-200 text-xs font-extrabold cursor-pointer"
          >
            Bet DillyCast YES/NO
          </button>
        </div>
      </div>
    </div>
  );
};
