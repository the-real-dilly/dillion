import React, { useEffect, useState } from 'react';
import { Rocket, Lock, Factory, Home, Ship, Sparkles, CheckCircle2 } from 'lucide-react';
import { SPACE_BUSINESSES } from '../data/businesses';
import { PLANET_BY_ID, PLANETS, SPACE_UNLOCK_COST, SUPPLY_ROUTES } from '../data/space';
import { D, formatMoney, formatRate } from '../engine/decimal';
import {
  computeGlobalModifiers,
  getBusinessMetrics,
  getPlanetColonyCost,
  getPlanetFactoryCost,
  getSupplyShipCost,
} from '../engine/economy';
import type { PlanetId } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { BusinessIcon } from '../components/BusinessIcon';

export const SolarSystemMap: React.FC = () => {
  const [selectedPlanet, setSelectedPlanet] = useState<PlanetId>('earth_orbit');
  const [orbitTime, setOrbitTime] = useState(0);

  const game = useGameStore((s) => s.game);
  const unlockSpace = useGameStore((s) => s.unlockSpace);
  const unlockPlanet = useGameStore((s) => s.unlockPlanet);
  const buildColony = useGameStore((s) => s.buildColony);
  const buildOrbitalFactory = useGameStore((s) => s.buildOrbitalFactory);
  const buySupplyShip = useGameStore((s) => s.buySupplyShip);
  const buyBusiness = useGameStore((s) => s.buyBusiness);
  const runBusiness = useGameStore((s) => s.runBusiness);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      acc += dt;
      if (acc >= 0.04) {
        const delta = acc;
        acc = 0;
        setOrbitTime((t) => t + delta);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  const cash = D(game.cash);
  const mods = computeGlobalModifiers(game);
  const spaceUnlocked = game.space.unlocked;

  if (!spaceUnlocked) {
    const cost = D(SPACE_UNLOCK_COST);
    return (
      <div className="panel-surface rounded-2xl p-8 text-center max-w-2xl mx-auto my-6 space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center mx-auto">
          <Rocket className="w-8 h-8 text-sky-400" />
        </div>
        <h1 className="font-display text-3xl font-bold text-white">Space Economy Endgame</h1>
        <p className="text-sm text-slate-300 leading-relaxed">
          Transcend Earth’s markets. Launch Space Tourism, Orbital Hotels, Lunar Helium-3 Mining, Asteroid Drone Swarms, Mars Colonies, Interplanetary Supply Chains, and Galactic Financial Markets.
        </p>
        <div className="text-xs text-slate-400">
          Unlock directly with capital, by developing the <b>Orbital Spaceport</b> city district, completing <b>Reusable Heavy-Lift Boosters</b> R&amp;D, or claiming the <b>Early Orbital Charter</b> prestige upgrade.
        </div>
        <button
          type="button"
          id="btn-unlock-space"
          disabled={cash.lt(cost)}
          onClick={unlockSpace}
          className="btn-gold px-6 py-3 rounded-xl text-sm font-mono-num inline-flex items-center gap-2 cursor-pointer"
        >
          <Rocket className="w-4 h-4" />
          <span>Launch Space Program ({formatMoney(cost)})</span>
        </button>
      </div>
    );
  }

  // Compute animated planet coordinates inside 800x440 SVG viewport
  const CX = 400;
  const CY = 220;
  const planetPos: Record<PlanetId, { x: number; y: number }> = {} as Record<
    PlanetId,
    { x: number; y: number }
  >;
  PLANETS.forEach((p, idx) => {
    const a = orbitTime * p.orbitSpeed + idx * 1.15;
    planetPos[p.id] = {
      x: CX + Math.cos(a) * p.orbitRadius * 1.04,
      y: CY + Math.sin(a) * p.orbitRadius * 0.54,
    };
  });

  const pDef = PLANET_BY_ID[selectedPlanet];
  const pRt = game.space.planets[selectedPlanet];
  const colonyCost = getPlanetColonyCost(selectedPlanet, pRt.colonies);
  const factoryCost = getPlanetFactoryCost(selectedPlanet, pRt.orbitalFactories);
  const planetBusinesses = SPACE_BUSINESSES.filter((b) => b.planetId === selectedPlanet);

  return (
    <div className="space-y-5">
      <div className="panel-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Rocket className="w-5 h-5 text-sky-400" />
            <span>Interplanetary Solar Economy</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Click any world to construct colonies &amp; orbital factories, run 10 off-world industries, and dispatch interplanetary supply freighters.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <div className="px-3 py-1.5 rounded-xl bg-[#070b14] border border-slate-800">
            <span className="text-slate-400">Logistics Mult: </span>
            <span className="font-mono-num font-bold text-emerald-400">
              ×{mods.spaceLogisticsMult.toFixed(2)}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#070b14] border border-slate-800">
            <span className="text-slate-400">Shipments: </span>
            <span className="font-mono-num font-bold text-amber-300">
              {Math.floor(game.space.shipmentsDelivered).toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Solar System SVG Map */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 panel-surface rounded-2xl p-3">
          <div className="relative rounded-xl bg-[#040812] border border-slate-800/90 overflow-hidden">
            <svg viewBox="0 0 800 440" className="w-full h-auto block">
              {/* Background starfield */}
              {Array.from({ length: 48 }).map((_, i) => (
                <circle
                  key={i}
                  cx={(i * 97 + 31) % 800}
                  cy={(i * 61 + 19) % 440}
                  r={i % 4 === 0 ? 1.3 : 0.8}
                  fill="#cbd5e1"
                  opacity={0.25 + (i % 5) * 0.12}
                />
              ))}

              {/* Solar Core */}
              <defs>
                <radialGradient id="sunGlow">
                  <stop offset="0%" stopColor="#fef08a" />
                  <stop offset="45%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx={CX} cy={CY} r="44" fill="url(#sunGlow)" opacity="0.65" />
              <circle cx={CX} cy={CY} r="20" fill="#facc15" />

              {/* Orbital Rings */}
              {PLANETS.map((p) => (
                <ellipse
                  key={p.id}
                  cx={CX}
                  cy={CY}
                  rx={p.orbitRadius * 1.04}
                  ry={p.orbitRadius * 0.54}
                  fill="none"
                  stroke={game.space.planets[p.id]?.unlocked ? '#1e3a5f' : '#111b2e'}
                  strokeWidth={p.id === 'asteroid_belt' ? 3.5 : 1.1}
                  strokeDasharray={p.id === 'asteroid_belt' ? '3 5' : undefined}
                />
              ))}

              {/* Active Interplanetary Supply Routes & Animated Freighters */}
              {SUPPLY_ROUTES.map((route, idx) => {
                const ships = game.space.routes[route.id] || 0;
                const a = planetPos[route.from];
                const b = planetPos[route.to];
                if (!a || !b) return null;
                const bothUnlocked =
                  game.space.planets[route.from]?.unlocked && game.space.planets[route.to]?.unlocked;
                if (!bothUnlocked && ships === 0) return null;
                const prog = (orbitTime * 0.25 + idx * 0.37) % 1;
                const fx = a.x + (b.x - a.x) * prog;
                const fy = a.y + (b.y - a.y) * prog;
                return (
                  <g key={route.id}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={ships > 0 ? '#10b981' : '#334155'}
                      strokeWidth={ships > 0 ? 1.8 : 0.9}
                      strokeDasharray="4 4"
                      opacity={ships > 0 ? 0.75 : 0.4}
                    />
                    {ships > 0 && (
                      <circle cx={fx} cy={fy} r="3.6" fill="#34d399" stroke="#04130d" strokeWidth="1" />
                    )}
                  </g>
                );
              })}

              {/* Planets */}
              {PLANETS.map((p) => {
                const pos = planetPos[p.id];
                const unlocked = !!game.space.planets[p.id]?.unlocked;
                const sel = selectedPlanet === p.id;
                return (
                  <g
                    key={p.id}
                    onClick={() => setSelectedPlanet(p.id)}
                    className="cursor-pointer"
                  >
                    {sel && (
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={p.size + 6}
                        fill="none"
                        stroke="#facc15"
                        strokeWidth="1.8"
                        strokeDasharray="3 2"
                      />
                    )}
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={p.size}
                      fill={unlocked ? p.color : '#334155'}
                      stroke={unlocked ? '#f8fafc' : '#475569'}
                      strokeWidth="1.2"
                    />
                    <text
                      x={pos.x}
                      y={pos.y + p.size + 14}
                      textAnchor="middle"
                      fill={sel ? '#facc15' : unlocked ? '#e2e8f0' : '#64748b'}
                      fontSize="11"
                      fontWeight="700"
                    >
                      {p.name}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Quick Planet Selector Strip */}
          <div className="flex flex-wrap gap-1.5 mt-3">
            {PLANETS.map((p) => {
              const unlocked = !!game.space.planets[p.id]?.unlocked;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlanet(p.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    selectedPlanet === p.id
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : unlocked
                        ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-400/50'
                        : 'bg-slate-950 border-slate-800 text-slate-500'
                  }`}
                >
                  {unlocked ? '' : '🔒 '}
                  {p.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Planet Command Inspector */}
        <div className="xl:col-span-5 panel-surface rounded-2xl p-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] uppercase tracking-widest font-bold text-sky-400">
                {pDef.subtitle}
              </div>
              <h2 className="font-display text-2xl font-bold text-white">{pDef.name}</h2>
            </div>
            {pRt.unlocked ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400 bg-emerald-500/15 px-2.5 py-1 rounded-lg">
                <CheckCircle2 className="w-3.5 h-3.5" /> Active Charter
              </span>
            ) : (
              <span className="text-xs font-semibold text-slate-400 bg-slate-800 px-2.5 py-1 rounded-lg">
                Uncharted
              </span>
            )}
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">{pDef.description}</p>

          {!pRt.unlocked ? (
            <button
              type="button"
              id={`unlock-planet-${pDef.id}`}
              disabled={cash.lt(D(pDef.unlockCost))}
              onClick={() => unlockPlanet(pDef.id)}
              className="btn-gold w-full py-3 rounded-xl text-sm font-mono-num inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>Unlock {pDef.name} ({formatMoney(pDef.unlockCost)})</span>
            </button>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="panel-card rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-400">{pDef.resourceName}</div>
                  <div className="font-mono-num font-bold text-sky-300 mt-0.5">
                    {Math.floor(pRt.storedResource).toLocaleString()} t
                  </div>
                </div>
                <div className="panel-card rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-400">Colonies</div>
                  <div className="font-mono-num font-bold text-white mt-0.5">{pRt.colonies}</div>
                </div>
                <div className="panel-card rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-400">Orbital Factories</div>
                  <div className="font-mono-num font-bold text-emerald-400 mt-0.5">
                    {pRt.orbitalFactories}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={cash.lt(colonyCost)}
                  onClick={() => buildColony(pDef.id)}
                  className="btn-emerald py-2.5 px-3 rounded-xl text-xs font-mono-num flex flex-col items-center cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1 font-sans font-bold">
                    <Home className="w-3.5 h-3.5" /> Build Colony (+35%)
                  </span>
                  <span>{formatMoney(colonyCost)}</span>
                </button>
                <button
                  type="button"
                  disabled={cash.lt(factoryCost)}
                  onClick={() => buildOrbitalFactory(pDef.id)}
                  className="btn-gold py-2.5 px-3 rounded-xl text-xs font-mono-num flex flex-col items-center cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1 font-sans font-bold">
                    <Factory className="w-3.5 h-3.5" /> Orbital Factory (+60%)
                  </span>
                  <span>{formatMoney(factoryCost)}</span>
                </button>
              </div>

              {/* Space Industries hosted on this body */}
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Space Industries on {pDef.name}
                </div>
                {planetBusinesses.map((b) => {
                  const met = getBusinessMetrics(game, b.id, mods);
                  const rt = game.businesses[b.id];
                  return (
                    <div key={b.id} className="panel-card rounded-xl p-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => runBusiness(b.id)}
                          className="cursor-pointer"
                        >
                          <BusinessIcon icon={b.icon} accent={b.accentColor} className="w-10 h-10" />
                        </button>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {b.name} <span className="font-mono-num text-emerald-400">×{met.owned}</span>
                          </div>
                          <div className="text-[11px] font-mono-num text-slate-400">
                            {formatRate(met.revenuePerSec)} · {met.automated ? 'Auto' : rt.running ? 'Running' : 'Click icon'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!met.canAfford}
                        onClick={() => buyBusiness(b.id)}
                        className="btn-emerald px-3 py-1.5 rounded-lg text-xs font-mono-num shrink-0 cursor-pointer"
                      >
                        Buy {met.buyCount}× ({formatMoney(met.buyCost)})
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Interplanetary Supply Chains */}
      <div className="panel-surface rounded-2xl p-4">
        <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-3">
          <Ship className="w-4 h-4 text-emerald-400" />
          <span>Interplanetary Supply Chains</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {SUPPLY_ROUTES.map((route) => {
            const ships = game.space.routes[route.id] || 0;
            const cost = getSupplyShipCost(route.id, ships);
            const ready =
              game.space.planets[route.from]?.unlocked && game.space.planets[route.to]?.unlocked;
            return (
              <div key={route.id} className="panel-card rounded-xl p-3 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-white">{route.label}</span>
                    <span className="font-mono-num text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold">
                      {ships} Ships
                    </span>
                  </div>
                  <div className="text-xs text-amber-300 mt-1 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    <span>+{Math.round(route.revenueMultiplier * 100)}% Space &amp; Empire Output per Freighter</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!ready || cash.lt(cost)}
                  onClick={() => buySupplyShip(route.id)}
                  className="btn-emerald w-full py-2 rounded-lg text-xs font-mono-num cursor-pointer"
                >
                  {ready ? `Commission Freighter (${formatMoney(cost)})` : 'Unlock Both Worlds First'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
