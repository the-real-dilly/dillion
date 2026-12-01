import React, { useState } from 'react';
import { Trophy, CheckCircle2, Lock, Flame } from 'lucide-react';
import { ACHIEVEMENTS } from '../data/achievements';
import { computeGlobalModifiers } from '../engine/economy';
import { useGameStore } from '../store/useGameStore';

export const AchievementsView: React.FC = () => {
  const [filter, setFilter] = useState<string>('all');
  const game = useGameStore((s) => s.game);
  const claimDailyChallenge = useGameStore((s) => s.claimDailyChallenge);

  const mods = computeGlobalModifiers(game);
  const list = ACHIEVEMENTS.filter((a) => filter === 'all' || a.category === filter);

  return (
    <div className="space-y-5">
      <div className="panel-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <span>Achievement Center &amp; Daily Challenges</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Every unlocked achievement permanently boosts your global revenue multiplier — even across Empire Resets!
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <div className="px-3 py-1.5 rounded-xl bg-[#070b14] border border-slate-800">
            <span className="text-slate-400">Unlocked: </span>
            <span className="font-mono-num font-bold text-amber-300">
              {game.achievements.length} / {ACHIEVEMENTS.length}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#070b14] border border-emerald-500/30">
            <span className="text-slate-400">Permanent Bonus: </span>
            <span className="font-mono-num font-bold text-emerald-400">
              +{mods.achievementBonusPct}%
            </span>
          </div>
        </div>
      </div>

      {/* Daily Challenges Strip */}
      <div className="panel-surface rounded-2xl p-4">
        <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-3">
          <Flame className="w-4 h-4 text-amber-400" />
          <span>Daily Challenges ({game.dailyDate})</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {game.dailyChallenges.map((dc) => {
            const done = dc.progress >= dc.target;
            const pct = Math.min(100, (dc.progress / Math.max(1, dc.target)) * 100);
            return (
              <div key={dc.id} className="panel-card rounded-xl p-3.5 flex flex-col justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-white">{dc.title}</div>
                  <p className="text-xs text-slate-400 mt-0.5">{dc.description}</p>
                </div>
                <div>
                  <div className="flex justify-between text-xs font-mono-num text-slate-300 mb-1">
                    <span>{dc.progress}/{dc.target}</span>
                    <span className="text-amber-300">{dc.rewardCashMultSec}s Cash Bonus</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-900 overflow-hidden mb-2">
                    <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  {dc.claimed ? (
                    <div className="text-xs font-bold text-emerald-400 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Reward Claimed
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!done}
                      onClick={() => claimDailyChallenge(dc.id)}
                      className="btn-gold w-full py-1.5 rounded-lg text-xs cursor-pointer"
                    >
                      {done ? 'Claim Reward' : 'In Progress'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Achievement Category Filter */}
      <div className="flex flex-wrap gap-1.5">
        {['all', 'wealth', 'empire', 'corporate', 'global', 'space', 'prestige'].map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilter(c)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize border transition cursor-pointer ${
              filter === c
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Achievements Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {list.map((ach) => {
          const unlocked = game.achievements.includes(ach.id);
          return (
            <div
              key={ach.id}
              className={`panel-card rounded-xl p-3.5 flex items-start gap-3 ${
                unlocked ? 'border-amber-400/40' : 'opacity-65'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  unlocked
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                    : 'bg-slate-900 text-slate-500 border border-slate-800'
                }`}
              >
                {unlocked ? <Trophy className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-white truncate">{ach.name}</span>
                  <span className="font-mono-num text-[11px] font-bold text-emerald-400 shrink-0">
                    +{ach.rewardBonusPct}%
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{ach.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
