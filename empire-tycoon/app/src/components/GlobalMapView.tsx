import React, { useState } from 'react';
import { Globe2, Building2, Lock, CheckCircle2, TrendingUp } from 'lucide-react';
import { REGIONAL_BUSINESSES } from '../data/businesses';
import { MARKET_CONDITION_INFO, REGIONS } from '../data/regions';
import { D, formatMoney, formatRate } from '../engine/decimal';
import { computeGlobalModifiers, getBusinessMetrics } from '../engine/economy';
import type { RegionId } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { BusinessIcon } from './BusinessIcon';

export const GlobalMapView: React.FC = () => {
  const [selectedRegion, setSelectedRegion] = useState<RegionId>('north_america');
  const game = useGameStore((s) => s.game);
  const unlockRegion = useGameStore((s) => s.unlockRegion);
  const buildRegionalHq = useGameStore((s) => s.buildRegionalHq);
  const buyBusiness = useGameStore((s) => s.buyBusiness);

  const cash = D(game.cash);
  const mods = computeGlobalModifiers(game);
  const unlockedCount = REGIONS.filter((r) => game.regions[r.id]?.unlocked).length;

  return (
    <div className="space-y-5">
      <div className="panel-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Globe2 className="w-5 h-5 text-emerald-400" />
            <span>International Expansion &amp; Global Markets</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Unlock all 7 global regions, erect Regional Headquarters, capitalize on live market booms, and operate region-exclusive mega-ventures.
          </p>
        </div>
        <div className="px-3.5 py-2 rounded-xl bg-[#070b14] border border-slate-800 text-xs">
          <span className="text-slate-400">Global Footprint: </span>
          <span className="font-mono-num font-bold text-emerald-400">{unlockedCount} / 7 Regions</span>
        </div>
      </div>

      {/* Interactive Stylized World Trade Map */}
      <div className="panel-surface rounded-2xl p-4 overflow-hidden">
        <div className="relative w-full aspect-[2.15/1] min-h-[250px] rounded-xl bg-[#060c1a] border border-slate-800/90 overflow-hidden">
          <svg viewBox="0 0 100 48" className="w-full h-full">
            {/* Subtle latitude/longitude graticule */}
            {[12, 24, 36].map((y) => (
              <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#1e293b" strokeWidth="0.2" strokeDasharray="1 1" />
            ))}
            {[20, 40, 60, 80].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="48" stroke="#1e293b" strokeWidth="0.2" strokeDasharray="1 1" />
            ))}

            {/* Clean stylized continental silhouettes */}
            <path d="M8,10 L29,9 L33,18 L24,25 L16,24 L11,17 Z" fill="#132238" stroke="#233754" strokeWidth="0.35" />
            <path d="M25,27 L34,27 L37,35 L32,43 L27,40 L25,32 Z" fill="#132238" stroke="#233754" strokeWidth="0.35" />
            <path d="M44,10 L57,9 L58,18 L48,20 L44,16 Z" fill="#132238" stroke="#233754" strokeWidth="0.35" />
            <path d="M45,22 L57,21 L61,32 L54,41 L47,36 L44,28 Z" fill="#132238" stroke="#233754" strokeWidth="0.35" />
            <path d="M56,18 L64,19 L65,26 L58,27 L55,22 Z" fill="#15263d" stroke="#233754" strokeWidth="0.35" />
            <path d="M61,9 L87,11 L90,23 L78,28 L66,25 L62,17 Z" fill="#132238" stroke="#233754" strokeWidth="0.35" />
            <path d="M77,31 L89,31 L91,39 L81,41 L76,36 Z" fill="#132238" stroke="#233754" strokeWidth="0.35" />

            {/* Trade corridor arcs + animated trade packets between unlocked regions */}
            {REGIONS.map((a, i) =>
              REGIONS.slice(i + 1).map((b, j) => {
                const both = game.regions[a.id]?.unlocked && game.regions[b.id]?.unlocked;
                if (!both) return null;
                const ax = a.mapX;
                const ay = (a.mapY / 100) * 48;
                const bx = b.mapX;
                const by = (b.mapY / 100) * 48;
                const mx = (ax + bx) / 2;
                const my = Math.min(ay, by) - 4;
                const pathD = `M${ax},${ay} Q${mx},${my} ${bx},${by}`;
                const dur = `${3.4 + ((i + j) % 4) * 0.7}s`;
                return (
                  <g key={`${a.id}-${b.id}`}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#10b981"
                      strokeOpacity="0.45"
                      strokeWidth="0.35"
                      strokeDasharray="1.2 1"
                    />
                    <circle r="0.65" fill="#facc15" opacity="0.9">
                      <animateMotion dur={dur} repeatCount="indefinite" path={pathD} />
                    </circle>
                  </g>
                );
              }),
            )}

            {/* Interactive Region Markers with Animated Radar Pulses */}
            {REGIONS.map((r) => {
              const rt = game.regions[r.id];
              const unlocked = !!rt?.unlocked;
              const cx = r.mapX;
              const cy = (r.mapY / 100) * 48;
              const sel = selectedRegion === r.id;
              return (
                <g
                  key={r.id}
                  onClick={() => setSelectedRegion(r.id)}
                  className="cursor-pointer"
                >
                  {unlocked && (
                    <>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={sel ? 3.2 : 2.3}
                        fill={r.accent}
                        fillOpacity="0.2"
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r="1.5"
                        fill="none"
                        stroke={r.accent}
                        strokeWidth="0.28"
                      >
                        <animate attributeName="r" from="1.5" to="5.2" dur="2.4s" repeatCount="indefinite" />
                        <animate attributeName="opacity" from="0.75" to="0" dur="2.4s" repeatCount="indefinite" />
                      </circle>
                    </>
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={sel ? 1.5 : 1.15}
                    fill={unlocked ? r.accent : '#475569'}
                    stroke={sel ? '#facc15' : '#070b14'}
                    strokeWidth="0.35"
                  />
                  <text
                    x={cx}
                    y={cy + 3.4}
                    textAnchor="middle"
                    fill={unlocked ? '#f1f5f9' : '#94a3b8'}
                    fontSize="1.9"
                    fontWeight="700"
                  >
                    {r.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* 7 Regional Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {REGIONS.map((r) => {
          const rt = game.regions[r.id];
          const cond = MARKET_CONDITION_INFO[rt.condition];
          const regBiz = REGIONAL_BUSINESSES.find((b) => b.regionId === r.id);
          const regBizMet = regBiz ? getBusinessMetrics(game, regBiz.id, mods) : null;
          const uCost = D(r.unlockCost);
          const hqCost = D(r.hqCost);
          const sel = selectedRegion === r.id;

          return (
            <div
              key={r.id}
              onClick={() => setSelectedRegion(r.id)}
              className={`panel-card rounded-2xl p-4 flex flex-col justify-between gap-3 transition ${
                sel ? 'ring-1 ring-amber-400/60' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: r.accent }} />
                      <h3 className="font-display font-bold text-base text-white">{r.name}</h3>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{r.hqCity}</div>
                  </div>
                  {rt.unlocked ? (
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-md border"
                      style={{
                        color: cond.color,
                        borderColor: `${cond.color}55`,
                        background: `${cond.color}18`,
                      }}
                    >
                      {cond.label}
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                      Locked
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-400 mt-2">{r.description}</p>
                <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>{r.localBonusLabel}</span>
                </div>

                {regBiz && regBizMet && (
                  <div className="mt-3 p-2.5 rounded-xl bg-[#070b14] border border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BusinessIcon icon={regBiz.icon} accent={regBiz.accentColor} className="w-9 h-9" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-100 truncate">{regBiz.name}</div>
                        <div className="text-[10px] font-mono-num text-emerald-400">
                          ×{regBizMet.owned} · {formatRate(regBizMet.revenuePerSec)}
                        </div>
                      </div>
                    </div>
                    {rt.unlocked && (
                      <button
                        type="button"
                        disabled={!regBizMet.canAfford}
                        onClick={(e) => {
                          e.stopPropagation();
                          buyBusiness(regBiz.id);
                        }}
                        className="btn-emerald px-2.5 py-1.5 rounded-lg text-[11px] font-mono-num shrink-0 cursor-pointer"
                      >
                        Buy {formatMoney(regBizMet.buyCost)}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/80">
                {!rt.unlocked ? (
                  <button
                    type="button"
                    id={`unlock-region-${r.id}`}
                    disabled={cash.lt(uCost)}
                    onClick={(e) => {
                      e.stopPropagation();
                      unlockRegion(r.id);
                    }}
                    className="btn-gold w-full py-2 rounded-xl text-xs font-mono-num inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Expand to {r.name} ({formatMoney(uCost)})</span>
                  </button>
                ) : !rt.hqBuilt ? (
                  <button
                    type="button"
                    disabled={cash.lt(hqCost)}
                    onClick={(e) => {
                      e.stopPropagation();
                      buildRegionalHq(r.id);
                    }}
                    className="btn-emerald w-full py-2 rounded-xl text-xs font-mono-num inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Build Regional HQ (+50% · {formatMoney(hqCost)})</span>
                  </button>
                ) : (
                  <div className="flex items-center justify-center gap-1.5 py-1.5 text-xs font-bold text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Regional HQ Operational</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
