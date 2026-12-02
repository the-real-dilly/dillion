import React, { useMemo, useState } from 'react';
import {
  CARD_BY_ID,
  EVO_SLOTS,
  ROMAN_CARDS,
  cardCopiesNeeded,
  cardUpgradeCost,
  scaledStat,
} from '../data/cards';
import type { PlayerProfile } from '../engine/types';
import { CardPortrait } from './CardPortrait';
import { RomanFaceCard } from './RomanFaceCard';

interface DeckBuilderViewProps {
  profile: PlayerProfile;
  onSwapDeckCard: (slotIndex: number, newCardId: string) => void;
  onUpgradeCard: (cardId: string) => void;
  onOpenChest: () => void;
}

export const DeckBuilderView: React.FC<DeckBuilderViewProps> = ({
  profile,
  onSwapDeckCard,
  onUpgradeCard,
  onOpenChest,
}) => {
  const [selectedCardId, setSelectedCardId] = useState<string>('julius_caesar');
  const [swappingCardId, setSwappingCardId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'troop' | 'spell' | 'building' | 'legendary' | 'special'>('all');

  const avgElixir = useMemo(() => {
    const sum = profile.deck.reduce((acc, id) => acc + (CARD_BY_ID[id]?.cost ?? 0), 0);
    return (sum / Math.max(1, profile.deck.length)).toFixed(1);
  }, [profile.deck]);

  const filteredCards = useMemo(() => {
    return ROMAN_CARDS.filter((c) => {
      if (filter === 'all') return true;
      if (filter === 'legendary') return c.rarity === 'legendary' || c.rarity === 'epic' || c.rarity === 'champion';
      if (filter === 'special') return !!(c.evoCycles || c.jumpDmg || c.abilityCost);
      return c.kind === filter;
    });
  }, [filter]);

  const inspected = CARD_BY_ID[selectedCardId] ?? ROMAN_CARDS[0];
  const entry = profile.collection[inspected.id] ?? { level: 1, copies: 0 };
  const inDeck = profile.deck.includes(inspected.id);
  const needed = cardCopiesNeeded(entry.level);
  const goldCost = cardUpgradeCost(entry.level);
  const canUpgrade = entry.copies >= needed && profile.gold >= goldCost;

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 space-y-6">
      {/* Active 8-Card Imperial Battle Deck */}
      <section className="imperial-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-roman text-lg sm:text-xl font-extrabold text-amber-200 tracking-wide">
              Active Imperial Battle Deck (8 Cards)
            </h2>
            <p className="text-xs text-amber-100/70">
              {swappingCardId
                ? `Tap any deck slot below to deploy ${CARD_BY_ID[swappingCardId]?.name} into your deck!`
                : `Click any Face Card to inspect stats, upgrade with Denarii Gold, or swap cards. The first ${EVO_SLOTS} slots are Evolution slots.`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="px-3 py-1.5 rounded-xl bg-purple-950/70 border border-fuchsia-400/40 flex items-center gap-2">
              <span className="text-fuchsia-300 text-xs font-semibold">Avg Aureus</span>
              <span className="font-mono-num text-sm font-black text-fuchsia-200">{avgElixir}</span>
            </div>
            {profile.chestsReady > 0 && (
              <button
                type="button"
                onClick={onOpenChest}
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-[#1b0f07] text-xs font-black tracking-wide shadow-lg hover:brightness-110 transition cursor-pointer"
              >
                Open Spoils Chest ({profile.chestsReady})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5 sm:gap-3">
          {profile.deck.map((cid, idx) => (
            <div key={`${cid}-${idx}`} className="relative">
              {idx < EVO_SLOTS && (
                <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 px-1.5 py-0.5 rounded-full bg-fuchsia-700 border border-fuchsia-300 text-[8px] font-black uppercase tracking-wide text-white whitespace-nowrap">
                  {CARD_BY_ID[cid]?.evoCycles ? `Evo · ${CARD_BY_ID[cid]?.evoCycles} cycle` : 'Evo slot'}
                </div>
              )}
              <RomanFaceCard
                cardId={cid}
                level={profile.collection[cid]?.level ?? 1}
                evoSlot={idx < EVO_SLOTS}
                selected={selectedCardId === cid || !!swappingCardId}
                onClick={() => {
                  if (swappingCardId) {
                    onSwapDeckCard(idx, swappingCardId);
                    setSelectedCardId(swappingCardId);
                    setSwappingCardId(null);
                  } else {
                    setSelectedCardId(cid);
                  }
                }}
              />
              {swappingCardId && (
                <div className="pointer-events-none absolute inset-0 rounded-xl border-2 border-emerald-400 bg-emerald-500/15 flex items-center justify-center">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-[#052e16] text-[10px] font-black uppercase">
                    Replace
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>

        {swappingCardId && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => setSwappingCardId(null)}
              className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-amber-100 cursor-pointer"
            >
              Cancel Swap
            </button>
          </div>
        )}
      </section>

      {/* Main Split: Enlarged Face Card Inspector + Full 16-Card Roman Gallery */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Card Inspector */}
        <aside className="lg:col-span-4 imperial-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-start gap-4">
            <div className="w-28 shrink-0 rounded-xl overflow-hidden border-2 border-amber-400/70 shadow-xl bg-[#120906]">
              <CardPortrait
                cardId={inspected.id}
                evolved={!!inspected.evoCycles && profile.deck.indexOf(inspected.id) > -1 && profile.deck.indexOf(inspected.id) < EVO_SLOTS}
                className="w-full h-auto block"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-purple-700/80 border border-fuchsia-300/40 font-mono-num text-xs font-black text-white">
                  {inspected.cost} Aureus
                </span>
                <span className="text-[11px] uppercase tracking-wider font-bold text-amber-300">
                  {inspected.rarity}
                </span>
              </div>
              <h3 className="font-roman text-xl font-black text-amber-100 mt-1 leading-tight">
                {inspected.name}
              </h3>
              <p className="text-xs italic text-amber-300/75">{inspected.latinTitle}</p>
              <p className="text-xs text-amber-100/80 mt-2 leading-relaxed">
                {inspected.description}
              </p>
            </div>
          </div>

          {inspected.evoCycles ? (
            <div className="rounded-xl border border-fuchsia-400/50 bg-fuchsia-950/40 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-roman font-black text-fuchsia-200">✨ {inspected.evoName}</span>
                <span className="font-mono-num text-[10px] text-fuchsia-300">
                  {inspected.evoCycles} cycle{inspected.evoCycles > 1 ? 's' : ''}
                </span>
              </div>
              <p className="text-fuchsia-100/80 leading-relaxed">{inspected.evoDescription}</p>
              <p className="text-[10px] text-fuchsia-200/60">
                Place it in deck slot 1 or 2. Play it {inspected.evoCycles}× and the next play is evolved.
              </p>
            </div>
          ) : null}
          {inspected.abilityCost ? (
            <div className="rounded-xl border border-lime-400/50 bg-lime-950/40 p-3 text-xs space-y-1">
              <div className="font-roman font-black text-lime-200">🛡️ Champion Ability · {inspected.abilityName}</div>
              <p className="text-lime-100/80 leading-relaxed">{inspected.abilityDescription}</p>
              <p className="text-[10px] text-lime-200/60">Press the ability button (or E) in battle. Only one Champion can be on the field.</p>
            </div>
          ) : null}
          {inspected.jumpDmg ? (
            <div className="rounded-xl border border-amber-400/50 bg-amber-950/40 p-3 text-xs space-y-1">
              <div className="font-roman font-black text-amber-200">🗿 Mega Unit · Colossal Leap</div>
              <p className="text-amber-100/80 leading-relaxed">
                Deploy quake {inspected.deployAoeDmg} ({inspected.deployAoeRadius} tiles). Leaps onto ground troops 3–5.5 tiles away for{' '}
                {scaledStat(inspected.jumpDmg, entry.level)} damage in a {inspected.jumpRadius} tile radius, every 4s.
              </p>
            </div>
          ) : null}

          {/* Scaled Card Stats Grid */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            {inspected.hp > 0 && (
              <div className="rounded-lg bg-black/35 border border-amber-500/20 px-3 py-2">
                <div className="text-amber-200/60 text-[10px] uppercase">Hitpoints</div>
                <div className="font-mono-num font-bold text-emerald-300 text-sm">
                  {scaledStat(inspected.hp, entry.level)}
                </div>
              </div>
            )}
            <div className="rounded-lg bg-black/35 border border-amber-500/20 px-3 py-2">
              <div className="text-amber-200/60 text-[10px] uppercase">Damage</div>
              <div className="font-mono-num font-bold text-rose-300 text-sm">
                {scaledStat(inspected.dmg, entry.level)}
                {inspected.chargeMult > 1 ? ` (${inspected.chargeMult}× Charge)` : ''}
              </div>
            </div>
            <div className="rounded-lg bg-black/35 border border-amber-500/20 px-3 py-2">
              <div className="text-amber-200/60 text-[10px] uppercase">Targets</div>
              <div className="font-semibold text-amber-100 capitalize">
                {inspected.targetMask.replace('_', ' & ')}
              </div>
            </div>
            <div className="rounded-lg bg-black/35 border border-amber-500/20 px-3 py-2">
              <div className="text-amber-200/60 text-[10px] uppercase">
                {inspected.kind === 'spell' ? 'Blast Radius' : 'Count / Range'}
              </div>
              <div className="font-mono-num font-semibold text-amber-100">
                {inspected.kind === 'spell'
                  ? `${inspected.splashRadius} tiles`
                  : `×${inspected.count} · ${inspected.range}t`}
              </div>
            </div>
          </div>

          {/* Upgrade Progress & Actions */}
          <div className="rounded-xl bg-black/35 border border-amber-500/25 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-amber-200">Level {entry.level}</span>
              <span className="font-mono-num text-amber-300">
                {entry.copies} / {needed} Cards
              </span>
            </div>
            <div className="h-2 rounded-full bg-black/60 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all"
                style={{ width: `${Math.min(100, (entry.copies / Math.max(1, needed)) * 100)}%` }}
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={!canUpgrade}
                onClick={() => onUpgradeCard(inspected.id)}
                className={`flex-1 py-2 rounded-xl font-bold text-xs transition cursor-pointer ${
                  canUpgrade
                    ? 'bg-gradient-to-r from-emerald-500 to-green-400 text-[#052e16] hover:brightness-110 shadow-md'
                    : 'bg-white/10 text-amber-200/45 cursor-not-allowed'
                }`}
              >
                Upgrade · {goldCost} 🪙
              </button>
              {!inDeck ? (
                <button
                  type="button"
                  onClick={() => setSwappingCardId(inspected.id)}
                  className="flex-1 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-[#1b0f07] font-black text-xs hover:brightness-110 transition cursor-pointer"
                >
                  Use in Deck
                </button>
              ) : (
                <span className="flex-1 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-bold text-xs text-center">
                  Equipped ✓
                </span>
              )}
            </div>
          </div>
        </aside>

        {/* All 16 Illustrated Roman Face Cards */}
        <section className="lg:col-span-8 imperial-panel rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="font-roman text-base sm:text-lg font-extrabold text-amber-200">
              All {ROMAN_CARDS.length} Roman Face Cards
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', `All (${ROMAN_CARDS.length})`],
                  ['troop', 'Troops'],
                  ['spell', 'Spells'],
                  ['building', 'Buildings'],
                  ['legendary', 'Epic+'],
                  ['special', 'Mega · Evo · Champion'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    filter === key
                      ? 'bg-amber-500 text-[#1a0d06]'
                      : 'bg-black/35 text-amber-200/75 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {filteredCards.map((c) => (
              <RomanFaceCard
                key={c.id}
                cardId={c.id}
                level={profile.collection[c.id]?.level ?? 1}
                inDeckBadge={profile.deck.includes(c.id)}
                selected={selectedCardId === c.id}
                onClick={() => setSelectedCardId(c.id)}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
