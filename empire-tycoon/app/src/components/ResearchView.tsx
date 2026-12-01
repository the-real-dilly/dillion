import React, { useState } from 'react';
import { FlaskConical, CheckCircle2, Clock, Lock } from 'lucide-react';
import { RESEARCH_BY_ID, RESEARCH_CATEGORIES, RESEARCH_TECHS } from '../data/research';
import { D, formatDuration, formatMoney } from '../engine/decimal';
import { computeGlobalModifiers } from '../engine/economy';
import type { ResearchCategory } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { emitFxFromElement } from './FxLayer';

export const ResearchView: React.FC = () => {
  const [catFilter, setCatFilter] = useState<ResearchCategory | 'all'>('all');
  const game = useGameStore((s) => s.game);
  const startResearch = useGameStore((s) => s.startResearch);

  const cash = D(game.cash);
  const mods = computeGlobalModifiers(game);
  const categories =
    catFilter === 'all'
      ? RESEARCH_CATEGORIES
      : RESEARCH_CATEGORIES.filter((c) => c.id === catFilter);

  return (
    <div className="space-y-5">
      <div className="panel-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-sky-400" />
            <span>Technology Research Tree</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Invest cash &amp; R&amp;D time across 9 scientific disciplines to unlock permanent multipliers, extra research slots, and Space Exploration.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <div className="px-3 py-1.5 rounded-xl bg-[#070b14] border border-slate-800">
            <span className="text-slate-400">Slots: </span>
            <span className="font-mono-num font-bold text-sky-300">
              {game.activeResearch.length} / {mods.maxResearchSlots}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#070b14] border border-slate-800">
            <span className="text-slate-400">Completed: </span>
            <span className="font-mono-num font-bold text-emerald-400">
              {game.researchCompleted.length} / {RESEARCH_TECHS.length}
            </span>
          </div>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setCatFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
            catFilter === 'all'
              ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
              : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          All 9 Disciplines
        </button>
        {RESEARCH_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCatFilter(c.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              catFilter === c.id
                ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Research Tracks by Category (Tier 1 -> Tier 2 -> Tier 3) */}
      <div className="space-y-4">
        {categories.map((cat) => {
          const techs = RESEARCH_TECHS.filter((t) => t.category === cat.id).sort(
            (a, b) => a.tier - b.tier,
          );
          return (
            <div key={cat.id} className="panel-surface rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: cat.accent }} />
                <h2 className="font-display font-bold text-base text-white">{cat.label}</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {techs.map((tech) => {
                  const done = game.researchCompleted.includes(tech.id);
                  const active = game.activeResearch.find((a) => a.id === tech.id);
                  const prereqsMet = tech.prerequisites.every((p) =>
                    game.researchCompleted.includes(p),
                  );
                  const slotFree = game.activeResearch.length < mods.maxResearchSlots;
                  const cost = D(tech.cost);
                  const canStart = !done && !active && prereqsMet && slotFree && cash.gte(cost);
                  const pct = active
                    ? Math.min(100, (active.elapsed / Math.max(1, active.duration)) * 100)
                    : 0;

                  return (
                    <div
                      key={tech.id}
                      className={`panel-card rounded-xl p-3.5 flex flex-col justify-between gap-2.5 ${
                        done
                          ? 'border-emerald-500/35'
                          : active
                            ? 'border-sky-400/50'
                            : !prereqsMet
                              ? 'opacity-65'
                              : ''
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider">
                          <span style={{ color: cat.accent }}>Tier {tech.tier}</span>
                          <span className="font-mono-num text-slate-400 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {formatDuration(tech.durationSec)}
                          </span>
                        </div>
                        <h3 className="font-display font-bold text-sm text-white mt-1">
                          {tech.name}
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          {tech.description}
                        </p>
                        {tech.prerequisites.length > 0 && !prereqsMet && (
                          <div className="text-[11px] text-amber-400 mt-1.5 flex items-center gap-1">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              Needs: {tech.prerequisites.map((p) => RESEARCH_BY_ID[p]?.name || p).join(', ')}
                            </span>
                          </div>
                        )}
                      </div>

                      {done ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 pt-1">
                          <CheckCircle2 className="w-4 h-4" /> Completed
                        </div>
                      ) : active ? (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-mono-num text-sky-300">
                            <span>Researching…</span>
                            <span>{formatDuration(Math.max(0, active.duration - active.elapsed))}</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 progress-sheen rounded-full transition-all duration-150"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          id={`research-${tech.id}`}
                          disabled={!canStart}
                          onClick={(e) => {
                            if (startResearch(tech.id)) {
                              emitFxFromElement(e.currentTarget, {
                                label: 'R&D STARTED',
                                tone: 'sky',
                                count: 10,
                              });
                            }
                          }}
                          className="btn-emerald w-full py-2 rounded-lg text-xs font-mono-num cursor-pointer"
                        >
                          {!slotFree && prereqsMet
                            ? 'R&D Slot Busy'
                            : `Research (${formatMoney(cost)})`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
