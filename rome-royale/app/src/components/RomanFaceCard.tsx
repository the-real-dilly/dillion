import React from 'react';
import { CARD_BY_ID } from '../data/cards';
import type { CardRarity } from '../engine/types';
import { CardPortrait } from './CardPortrait';

interface RomanFaceCardProps {
  cardId: string;
  level?: number;
  elixirAvailable?: number;
  selected?: boolean;
  compact?: boolean;
  inDeckBadge?: boolean;
  hotkey?: string;
  onClick?: () => void;
  onDragStart?: (e: React.DragEvent) => void;
}

const FRAME_CLASS: Record<CardRarity, string> = {
  common: 'card-frame-common',
  rare: 'card-frame-rare',
  epic: 'card-frame-epic',
  legendary: 'card-frame-legendary',
};

const RARITY_TAG: Record<CardRarity, string> = {
  common: 'text-slate-200',
  rare: 'text-amber-200',
  epic: 'text-purple-200',
  legendary: 'text-yellow-200',
};

export const RomanFaceCard: React.FC<RomanFaceCardProps> = ({
  cardId,
  level = 1,
  elixirAvailable,
  selected = false,
  compact = false,
  inDeckBadge = false,
  hotkey,
  onClick,
  onDragStart,
}) => {
  const def = CARD_BY_ID[cardId];
  if (!def) return null;

  const affordable = elixirAvailable === undefined || elixirAvailable >= def.cost;
  const fillPct =
    elixirAvailable === undefined
      ? 100
      : Math.min(100, Math.max(0, (elixirAvailable / def.cost) * 100));

  return (
    <button
      type="button"
      draggable={affordable && !!onDragStart}
      onDragStart={onDragStart}
      onClick={onClick}
      className={`group relative rounded-xl p-[3px] text-left transition-all duration-150 cursor-pointer ${
        FRAME_CLASS[def.rarity]
      } ${
        selected
          ? '-translate-y-2.5 scale-[1.06] ring-2 ring-yellow-300 shadow-[0_0_24px_rgba(250,204,21,0.7)] z-10'
          : affordable
            ? 'hover:-translate-y-1 hover:brightness-105'
            : 'opacity-80'
      } ${compact ? 'w-[76px] sm:w-[88px]' : 'w-full'}`}
    >
      <div className="relative rounded-[9px] overflow-hidden bg-[#160d09]">
        {/* Illustrated Face Portrait */}
        <div className={`relative w-full overflow-hidden ${compact ? 'aspect-[6/7]' : 'aspect-[6/6.6]'}`}>
          <CardPortrait cardId={def.id} className="w-full h-full block" />

          {/* Recharge Shading Mask when not enough Aureus Elixir */}
          {!affordable && (
            <div
              className="absolute inset-x-0 top-0 bg-black/62 transition-[height] duration-100 pointer-events-none"
              style={{ height: `${100 - fillPct}%` }}
            />
          )}

          {/* Subtle bottom vignette for crisp title legibility */}
          <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#120906] via-[#120906]/75 to-transparent" />

          {/* Count badge (×3 / ×6) */}
          {def.count > 1 && (
            <span className="absolute top-1 right-1 px-1 py-0.5 rounded bg-black/75 border border-amber-400/40 font-mono-num text-[9px] font-extrabold text-amber-200">
              ×{def.count}
            </span>
          )}

          {/* Level Badge */}
          <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 font-mono-num text-[9px] font-bold text-amber-300">
            Lv.{level}
          </span>

          {inDeckBadge && (
            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-emerald-500/90 text-[#052e16] text-[9px] font-extrabold uppercase">
              Deck
            </span>
          )}
        </div>

        {/* Card Name Footer */}
        <div className={`px-1.5 py-1 bg-[#160d09] border-t border-amber-500/20 ${compact ? 'text-center' : ''}`}>
          <div
            className={`font-roman font-bold truncate leading-tight ${
              compact ? 'text-[10px]' : 'text-xs'
            } ${RARITY_TAG[def.rarity]}`}
          >
            {def.name}
          </div>
          {!compact && (
            <div className="flex items-center justify-between text-[10px] text-amber-200/60 mt-0.5">
              <span className="capitalize">{def.rarity}</span>
              <span className="capitalize">{def.kind}</span>
            </div>
          )}
        </div>
      </div>

      {/* Glowing Aureus Elixir Crystal Drop Badge (Top-Left) */}
      <div
        className={`absolute -top-2 -left-2 w-7 h-7 rounded-full flex items-center justify-center font-mono-num text-xs font-black shadow-lg border-2 ${
          affordable
            ? 'bg-gradient-to-br from-fuchsia-400 via-purple-600 to-indigo-800 border-fuchsia-200 text-white'
            : 'bg-slate-800 border-slate-500 text-slate-300'
        }`}
      >
        {def.cost}
      </div>

      {hotkey && (
        <span className="hidden sm:flex absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0 rounded bg-[#140b07] border border-amber-500/40 font-mono-num text-[9px] text-amber-300">
          {hotkey}
        </span>
      )}
    </button>
  );
};
