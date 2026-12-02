import React from 'react';

interface CardPortraitProps {
  cardId: string;
  className?: string;
  /** Adds the Evolution aura & sigil over the portrait. */
  evolved?: boolean;
}

/**
 * Handcrafted illustrated SVG face portraits for every Roman Face Card.
 */
export const CardPortrait: React.FC<CardPortraitProps> = ({ cardId, className = 'w-full h-full', evolved = false }) => {
  const uid = `rr_${cardId}`;

  const renderArt = () => {
    switch (cardId) {
      case 'julius_caesar':
        return (
          <>
            <defs>
              <radialGradient id={`${uid}_bg`} cx="50%" cy="35%" r="70%">
                <stop offset="0%" stopColor="#fde047" stopOpacity="0.85" />
                <stop offset="45%" stopColor="#7e22ce" />
                <stop offset="100%" stopColor="#1e1033" />
              </radialGradient>
              <linearGradient id={`${uid}_skin`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f6c7a4" />
                <stop offset="100%" stopColor="#d19066" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Radiant imperial sunbeams */}
            <g opacity="0.25" stroke="#fef08a" strokeWidth="3">
              <line x1="60" y1="48" x2="10" y2="6" />
              <line x1="60" y1="48" x2="110" y2="6" />
              <line x1="60" y1="48" x2="0" y2="55" />
              <line x1="60" y1="48" x2="120" y2="55" />
            </g>
            {/* Imperial Purple & Gold Toga + Cuirass */}
            <path d="M14 140 Q24 96 60 94 Q96 96 106 140 Z" fill="#581c87" stroke="#facc15" strokeWidth="2.5" />
            <path d="M26 140 L48 96 L74 96 L94 140 Z" fill="#b45309" />
            <path d="M18 140 Q48 102 92 104 L104 140 Z" fill="#7e22ce" opacity="0.92" />
            <path d="M24 134 Q55 104 94 108" fill="none" stroke="#fde047" strokeWidth="3.5" />
            {/* Golden Brooch */}
            <circle cx="80" cy="106" r="6" fill="#fde047" stroke="#92400e" strokeWidth="1.8" />
            {/* Neck & Strong Roman Jaw */}
            <rect x="49" y="80" width="22" height="18" rx="6" fill="#c78358" />
            <path d="M35 50 Q35 24 60 22 Q85 24 85 50 L82 74 Q74 90 60 91 Q46 90 38 74 Z" fill={`url(#${uid}_skin)`} stroke="#7c3f1d" strokeWidth="1.5" />
            {/* Roman Short Sculpted Hair */}
            <path d="M34 49 Q34 21 60 19 Q86 21 86 49 Q80 34 60 33 Q40 34 34 49 Z" fill="#475569" />
            {/* Golden Laurel Crown */}
            <g fill="#facc15" stroke="#854d0e" strokeWidth="1">
              <ellipse cx="37" cy="36" rx="6" ry="3" transform="rotate(-35 37 36)" />
              <ellipse cx="45" cy="28" rx="6.5" ry="3" transform="rotate(-20 45 28)" />
              <ellipse cx="55" cy="24" rx="6.5" ry="3" transform="rotate(-5 55 24)" />
              <ellipse cx="83" cy="36" rx="6" ry="3" transform="rotate(35 83 36)" />
              <ellipse cx="75" cy="28" rx="6.5" ry="3" transform="rotate(20 75 28)" />
              <ellipse cx="65" cy="24" rx="6.5" ry="3" transform="rotate(5 65 24)" />
            </g>
            {/* Expressive Commanding Face */}
            <path d="M43 50 L55 52" stroke="#1e293b" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M77 50 L65 52" stroke="#1e293b" strokeWidth="2.8" strokeLinecap="round" />
            <ellipse cx="49" cy="56" rx="4.2" ry="2.8" fill="#fff" />
            <circle cx="50" cy="56" r="2" fill="#1e293b" />
            <ellipse cx="71" cy="56" rx="4.2" ry="2.8" fill="#fff" />
            <circle cx="70" cy="56" r="2" fill="#1e293b" />
            <path d="M60 54 L58 67 L63 67" fill="none" stroke="#9a5b35" strokeWidth="1.8" strokeLinecap="round" />
            {/* Confident Imperial Smirk */}
            <path d="M51 75 Q61 79 71 73" fill="none" stroke="#7c2d12" strokeWidth="2.2" strokeLinecap="round" />
            {/* Gleaming Gladius Blade */}
            <polygon points="100,140 107,62 113,70 107,140" fill="#e2e8f0" stroke="#64748b" strokeWidth="1" />
          </>
        );

      case 'centurion':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#991b1b" />
                <stop offset="100%" stopColor="#1f0a0a" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Iconic Transverse Crimson-Gold Centurion Crest */}
            <path d="M12 34 Q60 0 108 34 L100 50 Q60 28 20 50 Z" fill="#dc2626" stroke="#facc15" strokeWidth="2" />
            <path d="M22 36 Q60 12 98 36" fill="none" stroke="#fef08a" strokeWidth="2" opacity="0.65" />
            {/* Shoulders & Lorica Segmentata */}
            <path d="M14 140 Q22 98 60 96 Q98 98 106 140 Z" fill="#94a3b8" stroke="#334155" strokeWidth="2" />
            <path d="M22 114 Q60 106 98 114" fill="none" stroke="#facc15" strokeWidth="3" />
            <path d="M20 128 Q60 120 100 128" fill="none" stroke="#475569" strokeWidth="2.5" />
            {/* Bronze Galea Helmet Dome + Cheek Guards */}
            <path d="M32 54 Q34 26 60 25 Q86 26 88 54 Z" fill="#d97706" stroke="#fef08a" strokeWidth="1.5" />
            <path d="M30 52 Q60 44 90 52 L88 58 Q60 50 32 58 Z" fill="#f59e0b" />
            {/* Fierce Scarred Face */}
            <path d="M38 56 L82 56 L80 82 Q70 96 60 96 Q50 96 40 82 Z" fill="#e6a980" />
            {/* Cheek Plates */}
            <path d="M34 56 L45 64 L44 88 L35 80 Z" fill="#b45309" stroke="#facc15" strokeWidth="1.2" />
            <path d="M86 56 L75 64 L76 88 L85 80 Z" fill="#b45309" stroke="#facc15" strokeWidth="1.2" />
            {/* Battle Scar + Fierce Brows */}
            <line x1="68" y1="58" x2="73" y2="74" stroke="#991b1b" strokeWidth="2" strokeLinecap="round" />
            <path d="M43 62 L56 66" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" />
            <path d="M77 62 L64 66" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" />
            <circle cx="50" cy="68" r="2.6" fill="#0f172a" />
            <circle cx="70" cy="68" r="2.6" fill="#0f172a" />
            {/* Stubble & Gritted Teeth */}
            <path d="M46 82 Q60 94 74 82 Q60 88 46 82 Z" fill="#78350f" opacity="0.45" />
            <rect x="51" y="79" width="18" height="5" rx="2" fill="#fff7ed" stroke="#7c2d12" strokeWidth="1.4" />
          </>
        );

      case 'legionaries':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="100%" stopColor="#0f172a" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Twin background helmets hinting ×3 squad */}
            <circle cx="24" cy="66" r="14" fill="#64748b" opacity="0.7" />
            <circle cx="96" cy="66" r="14" fill="#64748b" opacity="0.7" />
            {/* Red Vertical Plume */}
            <path d="M54 10 Q60 4 66 10 L68 32 L52 32 Z" fill="#dc2626" />
            {/* Steel Imperial Galea Helmet */}
            <path d="M34 52 Q36 24 60 22 Q84 24 86 52 Z" fill="#cbd5e1" stroke="#475569" strokeWidth="1.8" />
            <path d="M32 50 Q60 44 88 50 L87 56 Q60 50 33 56 Z" fill="#f59e0b" />
            {/* Stoic Face */}
            <path d="M39 54 L81 54 L79 84 Q60 96 41 84 Z" fill="#eab38c" />
            <path d="M35 55 L46 66 L44 88 L36 78 Z" fill="#94a3b8" stroke="#475569" strokeWidth="1.2" />
            <path d="M85 55 L74 66 L76 88 L84 78 Z" fill="#94a3b8" stroke="#475569" strokeWidth="1.2" />
            <path d="M46 62 L56 64" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M74 62 L64 64" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="51" cy="67" r="2.4" fill="#0f172a" />
            <circle cx="69" cy="67" r="2.4" fill="#0f172a" />
            <line x1="53" y1="78" x2="67" y2="78" stroke="#7c2d12" strokeWidth="2" strokeLinecap="round" />
            {/* Iconic Red Scutum Shield with Gold Boss */}
            <path d="M18 92 Q60 84 102 92 L98 140 L22 140 Z" fill="#b91c1c" stroke="#facc15" strokeWidth="3" />
            <circle cx="60" cy="116" r="10" fill="#fde047" stroke="#92400e" strokeWidth="2" />
            <path d="M34 116 L48 112 M86 116 L72 112" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" />
          </>
        );

      case 'velites':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#14532d" />
                <stop offset="100%" stopColor="#052e16" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Tunic & Quiver */}
            <path d="M20 140 Q32 96 60 95 Q88 96 100 140 Z" fill="#166534" stroke="#a3e635" strokeWidth="1.5" />
            {/* Wolf-Pelt Roman Velites Hood */}
            <path d="M24 88 Q24 22 60 16 Q96 22 96 88 L84 96 L36 96 Z" fill="#78716c" stroke="#44403c" strokeWidth="2" />
            <polygon points="32,26 42,10 50,24" fill="#57534e" />
            <polygon points="88,26 78,10 70,24" fill="#57534e" />
            {/* Sharp Archer Face */}
            <path d="M38 50 Q60 38 82 50 L80 78 Q60 92 40 78 Z" fill="#f3c19d" />
            {/* Focused Squinting Eye Aiming Bow */}
            <path d="M44 58 L56 60" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M76 57 L64 60" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="50" cy="64" r="2.5" fill="#0f172a" />
            <line x1="65" y1="64" x2="74" y2="64" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M54 76 Q60 79 68 75" fill="none" stroke="#9a3412" strokeWidth="2" strokeLinecap="round" />
            {/* Drawn Recurve Bow & Arrow */}
            <path d="M94 24 Q112 72 94 128" fill="none" stroke="#d97706" strokeWidth="4" strokeLinecap="round" />
            <line x1="94" y1="26" x2="82" y2="75" stroke="#fef3c7" strokeWidth="1.2" />
            <line x1="82" y1="75" x2="94" y2="126" stroke="#fef3c7" strokeWidth="1.2" />
            <line x1="56" y1="75" x2="112" y2="75" stroke="#f8fafc" strokeWidth="2.5" />
            <polygon points="116,75 107,70 107,80" fill="#fde047" />
          </>
        );

      case 'praetorian_titan':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#854d0e" />
                <stop offset="100%" stopColor="#1c1105" />
              </linearGradient>
              <linearGradient id={`${uid}_gold`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="50%" stopColor="#eab308" />
                <stop offset="100%" stopColor="#a16207" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Massive Broad Shoulders */}
            <path d="M4 140 Q12 88 60 84 Q108 88 116 140 Z" fill="#451a03" stroke="#facc15" strokeWidth="3" />
            <ellipse cx="22" cy="108" rx="18" ry="15" fill={`url(#${uid}_gold)`} stroke="#713f12" strokeWidth="2" />
            <ellipse cx="98" cy="108" rx="18" ry="15" fill={`url(#${uid}_gold)`} stroke="#713f12" strokeWidth="2" />
            {/* Tall Royal Purple Crest */}
            <path d="M46 6 Q60 0 74 6 L72 30 L48 30 Z" fill="#9333ea" stroke="#facc15" strokeWidth="1.5" />
            {/* Golden Praetorian War Mask Face */}
            <path d="M32 42 Q34 18 60 18 Q86 18 88 42 L85 82 Q60 98 35 82 Z" fill={`url(#${uid}_gold)`} stroke="#713f12" strokeWidth="2" />
            {/* Glowing Azure Eyes inside Mask Slits */}
            <polygon points="40,54 55,58 42,63" fill="#0f172a" />
            <polygon points="80,54 65,58 78,63" fill="#0f172a" />
            <circle cx="48" cy="58" r="2.6" fill="#38bdf8" />
            <circle cx="72" cy="58" r="2.6" fill="#38bdf8" />
            {/* Chiseled Gold Nose & Jawline */}
            <path d="M60 44 L56 70 L64 70 Z" fill="#ca8a04" />
            <path d="M47 78 L73 78" stroke="#713f12" strokeWidth="2.5" strokeLinecap="round" />
          </>
        );

      case 'gladiator':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#c2410c" />
                <stop offset="100%" stopColor="#270e04" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Spinning Arena Slash Ring */}
            <ellipse cx="60" cy="102" rx="54" ry="16" fill="none" stroke="#fdba74" strokeWidth="3" strokeDasharray="16 8" opacity="0.65" />
            {/* Muscular Bare Chest + Leather Pauldron */}
            <path d="M16 140 Q26 94 60 92 Q94 94 104 140 Z" fill="#d99468" stroke="#7c2d12" strokeWidth="2" />
            <path d="M16 140 Q24 98 44 96 L48 140 Z" fill="#92400e" stroke="#facc15" strokeWidth="2" />
            <line x1="36" y1="98" x2="86" y2="136" stroke="#78350f" strokeWidth="7" />
            {/* Colosseum Murmillo Crested Helmet (Half-Open showing Snarling Face!) */}
            <path d="M52 10 L68 10 L74 30 L46 30 Z" fill="#f97316" />
            <path d="M32 54 Q34 22 60 22 Q86 22 88 54 L94 60 L26 60 Z" fill="#b45309" stroke="#fcd34d" strokeWidth="1.8" />
            <path d="M38 56 L82 56 L78 85 Q60 96 42 85 Z" fill="#e6a377" />
            {/* War Paint Stripes */}
            <line x1="41" y1="68" x2="52" y2="68" stroke="#b91c1c" strokeWidth="2.5" />
            <line x1="68" y1="68" x2="79" y2="68" stroke="#b91c1c" strokeWidth="2.5" />
            <circle cx="49" cy="63" r="2.6" fill="#0f172a" />
            <circle cx="71" cy="63" r="2.6" fill="#0f172a" />
            {/* Roaring Battle Shout Mouth */}
            <ellipse cx="60" cy="79" rx="10" ry="6" fill="#450a0a" stroke="#7c2d12" strokeWidth="1.5" />
            <rect x="53" y="75" width="14" height="3" fill="#fff" />
          </>
        );

      case 'war_elephant':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#581c87" />
                <stop offset="100%" stopColor="#1e102f" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Huge Flared Elephant Ears */}
            <ellipse cx="18" cy="64" rx="18" ry="30" fill="#64748b" stroke="#334155" strokeWidth="2" />
            <ellipse cx="102" cy="64" rx="18" ry="30" fill="#64748b" stroke="#334155" strokeWidth="2" />
            {/* Armored Elephant Head */}
            <path d="M28 46 Q30 16 60 16 Q90 16 92 46 L88 94 Q60 110 32 94 Z" fill="#94a3b8" stroke="#334155" strokeWidth="2" />
            {/* Crimson & Gold Forehead Chamfron Armor */}
            <path d="M40 22 L80 22 L72 64 L60 76 L48 64 Z" fill="#b91c1c" stroke="#facc15" strokeWidth="2.5" />
            <circle cx="60" cy="44" r="6" fill="#fde047" />
            {/* Fierce Amber Eyes */}
            <circle cx="41" cy="56" r="4" fill="#fef08a" stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="41" cy="56" r="1.8" fill="#0f172a" />
            <circle cx="79" cy="56" r="4" fill="#fef08a" stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="79" cy="56" r="1.8" fill="#0f172a" />
            {/* Curving Trunk */}
            <path d="M51 74 Q50 112 64 128 Q74 124 71 112 Q66 102 68 74 Z" fill="#788496" stroke="#334155" strokeWidth="1.8" />
            {/* Massive Ivory War Tusks with Gold Bands */}
            <path d="M36 78 Q12 96 14 122 Q28 112 45 92 Z" fill="#fef9c3" stroke="#ca8a04" strokeWidth="1.8" />
            <path d="M84 78 Q108 96 106 122 Q92 112 75 92 Z" fill="#fef9c3" stroke="#ca8a04" strokeWidth="1.8" />
          </>
        );

      case 'equites_chariot':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0369a1" />
                <stop offset="100%" stopColor="#0c192c" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Speed Charge Streaks */}
            <g stroke="#38bdf8" strokeWidth="2.5" opacity="0.55">
              <line x1="6" y1="30" x2="34" y2="30" />
              <line x1="4" y1="54" x2="26" y2="54" />
              <line x1="88" y1="38" x2="116" y2="38" />
            </g>
            {/* Bronze Chariot Rail */}
            <path d="M12 104 Q60 88 108 104 L104 140 L16 140 Z" fill="#b45309" stroke="#fde047" strokeWidth="3" />
            {/* Flowing Blue Cape */}
            <path d="M24 98 Q12 68 38 66 L82 66 Q106 72 96 98 Z" fill="#1d4ed8" />
            {/* Winged Cavalry Helm */}
            <path d="M36 48 Q38 18 60 18 Q82 18 84 48 Z" fill="#eab308" stroke="#fef08a" strokeWidth="1.6" />
            <path d="M36 36 L16 20 L28 42 Z" fill="#f8fafc" />
            <path d="M84 36 L104 20 L92 42 Z" fill="#f8fafc" />
            {/* Dashing Smirking Charioteer Face */}
            <path d="M40 48 L80 48 L77 78 Q60 90 43 78 Z" fill="#f3be97" />
            <path d="M45 55 L56 57" stroke="#1e293b" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M75 55 L64 57" stroke="#1e293b" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="50" cy="61" r="2.4" fill="#0f172a" />
            <circle cx="70" cy="61" r="2.4" fill="#0f172a" />
            <path d="M51 73 Q61 80 71 71" fill="none" stroke="#7c2d12" strokeWidth="2.2" strokeLinecap="round" />
            {/* Jousting Spear */}
            <line x1="94" y1="138" x2="108" y2="12" stroke="#fde047" strokeWidth="4" />
          </>
        );

      case 'aquila_eagles':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0284c7" />
                <stop offset="100%" stopColor="#0f172a" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Spread Golden Imperial Wings */}
            <path d="M60 72 L4 34 L14 66 L8 82 L44 90 Z" fill="#b45309" stroke="#fde047" strokeWidth="2" />
            <path d="M60 72 L116 34 L106 66 L112 82 L76 90 Z" fill="#b45309" stroke="#fde047" strokeWidth="2" />
            {/* Eagle Head & Fierce Crest */}
            <path d="M36 58 Q38 24 60 22 Q82 24 84 58 L78 96 Q60 110 42 96 Z" fill="#fef3c7" stroke="#92400e" strokeWidth="2" />
            {/* Fierce Brow & Piercing Gold Eyes */}
            <path d="M40 46 L56 54" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M80 46 L64 54" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="48" cy="56" r="4" fill="#facc15" stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="49" cy="56" r="1.8" fill="#0f172a" />
            <circle cx="72" cy="56" r="4" fill="#facc15" stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="71" cy="56" r="1.8" fill="#0f172a" />
            {/* Hooked Golden Beak */}
            <path d="M51 64 Q60 58 69 64 L60 88 Z" fill="#f59e0b" stroke="#78350f" strokeWidth="1.8" />
          </>
        );

      case 'onager_catapult':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#9a3412" />
                <stop offset="100%" stopColor="#1c0d07" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Blazing Flaming Boulder Above */}
            <circle cx="84" cy="34" r="20" fill="#f97316" opacity="0.45" />
            <circle cx="84" cy="34" r="14" fill="#57534e" stroke="#facc15" strokeWidth="2.5" />
            {/* Timber Catapult Arm */}
            <line x1="28" y1="112" x2="80" y2="42" stroke="#92400e" strokeWidth="9" strokeLinecap="round" />
            {/* Bearded Roman Siege Engineer Face */}
            <path d="M22 66 Q24 44 46 44 Q68 44 70 66 L68 92 Q46 104 24 92 Z" fill="#e6a67c" stroke="#7c2d12" strokeWidth="1.5" />
            {/* Leather Cap + Brass Goggles */}
            <path d="M22 62 Q24 38 46 38 Q68 38 70 62 Z" fill="#78350f" />
            <circle cx="38" cy="64" r="7" fill="#38bdf8" stroke="#facc15" strokeWidth="2.4" />
            <circle cx="55" cy="64" r="7" fill="#38bdf8" stroke="#facc15" strokeWidth="2.4" />
            {/* Wild Bearded Grin */}
            <path d="M24 78 Q46 108 68 78 L62 94 Q46 104 30 94 Z" fill="#57534e" />
            <path d="M38 80 Q46 86 55 80" fill="none" stroke="#fff7ed" strokeWidth="2.5" strokeLinecap="round" />
            {/* Timber Carriage Base & Iron Wheel */}
            <rect x="10" y="106" width="100" height="18" rx="4" fill="#78350f" stroke="#d97706" strokeWidth="2" />
            <circle cx="34" cy="126" r="14" fill="#44403c" stroke="#d97706" strokeWidth="3" />
            <circle cx="88" cy="126" r="14" fill="#44403c" stroke="#d97706" strokeWidth="3" />
          </>
        );

      case 'vesta_priestess':
        return (
          <>
            <defs>
              <radialGradient id={`${uid}_bg`} cx="50%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#fb7185" />
                <stop offset="55%" stopColor="#881337" />
                <stop offset="100%" stopColor="#1f0711" />
              </radialGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Sacred Temple Fire Halo */}
            <circle cx="60" cy="54" r="38" fill="none" stroke="#fde047" strokeWidth="2" strokeDasharray="6 4" opacity="0.7" />
            {/* White & Gold Vestal Veil + Robe */}
            <path d="M22 140 Q28 40 60 22 Q92 40 98 140 Z" fill="#f8fafc" stroke="#f59e0b" strokeWidth="2" />
            {/* Radiant Face */}
            <path d="M40 50 Q42 32 60 32 Q78 32 80 50 L77 78 Q60 90 43 78 Z" fill="#f6c7a8" />
            {/* Golden Diadem */}
            <path d="M40 44 Q60 34 80 44" fill="none" stroke="#facc15" strokeWidth="4" />
            <circle cx="60" cy="39" r="3.5" fill="#fb7185" stroke="#fef08a" strokeWidth="1.2" />
            {/* Glowing Sacred Eyes */}
            <ellipse cx="50" cy="58" rx="4" ry="2.8" fill="#fef08a" />
            <circle cx="50" cy="58" r="1.8" fill="#ea580c" />
            <ellipse cx="70" cy="58" rx="4" ry="2.8" fill="#fef08a" />
            <circle cx="70" cy="58" r="1.8" fill="#ea580c" />
            <path d="M54 73 Q60 77 66 73" fill="none" stroke="#be123c" strokeWidth="2" strokeLinecap="round" />
            {/* Sacred Flame Orb in Hand */}
            <circle cx="60" cy="112" r="16" fill="#f97316" opacity="0.45" />
            <path d="M60 94 Q72 110 60 124 Q48 110 60 94 Z" fill="#fde047" stroke="#f97316" strokeWidth="2" />
          </>
        );

      case 'plebeian_mob':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="100%" stopColor="#0f172a" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Background Mob Silhouettes */}
            <circle cx="24" cy="74" r="16" fill="#ca8a66" stroke="#475569" strokeWidth="1.5" />
            <circle cx="96" cy="74" r="16" fill="#ca8a66" stroke="#475569" strokeWidth="1.5" />
            {/* Flaming Torches */}
            <line x1="16" y1="140" x2="18" y2="54" stroke="#78350f" strokeWidth="4" />
            <path d="M18 32 Q28 46 18 58 Q8 46 18 32 Z" fill="#f97316" />
            <line x1="104" y1="140" x2="102" y2="54" stroke="#78350f" strokeWidth="4" />
            <path d="M102 32 Q112 46 102 58 Q92 46 102 32 Z" fill="#facc15" />
            {/* Center Grinning Street Skirmisher */}
            <path d="M30 140 Q36 96 60 94 Q84 96 90 140 Z" fill="#78716c" />
            <path d="M38 56 Q40 30 60 30 Q80 30 82 56 L78 86 Q60 96 42 86 Z" fill="#f0b68f" stroke="#7c2d12" strokeWidth="1.5" />
            {/* Messy Hair + Red Headband */}
            <path d="M36 52 Q42 26 60 26 Q78 26 84 52 Z" fill="#451a03" />
            <rect x="37" y="45" width="46" height="7" rx="2" fill="#dc2626" />
            <circle cx="50" cy="61" r="3" fill="#0f172a" />
            <circle cx="70" cy="61" r="3" fill="#0f172a" />
            {/* Wild Cheeky Grin */}
            <path d="M47 73 Q60 86 73 73 Z" fill="#fff" stroke="#7c2d12" strokeWidth="1.6" />
          </>
        );

      case 'pilum_barrage':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7f1d1d" />
                <stop offset="100%" stopColor="#1c0808" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            <g strokeLinecap="round">
              {[
                [26, 20, 74, 118],
                [48, 12, 94, 108],
                [14, 42, 54, 126],
                [66, 22, 108, 106],
                [38, 34, 80, 126],
              ].map(([x1, y1, x2, y2], idx) => (
                <g key={idx}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#d97706" strokeWidth="4" />
                  <line x1={x2 - 8} y1={y2 - 16} x2={x2} y2={y2} stroke="#e2e8f0" strokeWidth="4.5" />
                  <circle cx={x1} cy={y1} r="4" fill="#ef4444" />
                </g>
              ))}
            </g>
          </>
        );

      case 'greek_fire':
        return (
          <>
            <defs>
              <radialGradient id={`${uid}_bg`} cx="50%" cy="55%" r="65%">
                <stop offset="0%" stopColor="#34d399" />
                <stop offset="45%" stopColor="#ea580c" />
                <stop offset="100%" stopColor="#1c0904" />
              </radialGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Roaring Emerald-Gold Alchemical Flames */}
            <path d="M60 12 Q98 46 88 94 Q60 126 32 94 Q22 46 60 12 Z" fill="#f97316" opacity="0.85" />
            <path d="M60 28 Q84 56 76 92 Q60 112 44 92 Q36 56 60 28 Z" fill="#34d399" />
            {/* Cracked Roman Amphora Pot */}
            <ellipse cx="60" cy="84" rx="22" ry="26" fill="#9a3412" stroke="#fde047" strokeWidth="2.5" />
            <path d="M48 76 L62 84 L54 96 L72 86" fill="none" stroke="#6ee7b7" strokeWidth="3" />
          </>
        );

      case 'jupiters_bolt':
        return (
          <>
            <defs>
              <radialGradient id={`${uid}_bg`} cx="50%" cy="45%" r="70%">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="50%" stopColor="#1e3a8a" />
                <stop offset="100%" stopColor="#080d22" />
              </radialGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            <circle cx="60" cy="70" r="42" fill="#38bdf8" opacity="0.22" />
            <polygon
              points="70,10 30,74 58,74 44,132 92,60 64,60"
              fill="#fde047"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </>
        );

      case 'bronze_colossus':
        return (
          <>
            <defs>
              <radialGradient id={`${uid}_bg`} cx="50%" cy="30%" r="80%">
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="35%" stopColor="#c2410c" />
                <stop offset="100%" stopColor="#1c0a03" />
              </radialGradient>
              <linearGradient id={`${uid}_bronze`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fcd9a0" />
                <stop offset="45%" stopColor="#c27c35" />
                <stop offset="100%" stopColor="#5c3210" />
              </linearGradient>
              <linearGradient id={`${uid}_patina`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#5eead4" stopOpacity="0.0" />
                <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.35" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Shockwave rings & flying rubble */}
            <ellipse cx="60" cy="132" rx="58" ry="10" fill="none" stroke="#fde68a" strokeWidth="2" opacity="0.6" />
            <ellipse cx="60" cy="132" rx="40" ry="6" fill="none" stroke="#fff7cc" strokeWidth="1.5" opacity="0.7" />
            <g fill="#57311a">
              <rect x="10" y="108" width="7" height="5" transform="rotate(-20 13 110)" />
              <rect x="102" y="104" width="8" height="5" transform="rotate(25 106 106)" />
              <rect x="20" y="96" width="5" height="4" transform="rotate(40 22 98)" />
              <rect x="96" y="92" width="5" height="4" />
            </g>
            {/* Massive bronze shoulders & chest */}
            <path d="M6 140 Q10 92 60 86 Q110 92 114 140 Z" fill={`url(#${uid}_bronze)`} stroke="#3b1d07" strokeWidth="2" />
            <path d="M6 140 Q10 92 60 86 Q110 92 114 140 Z" fill={`url(#${uid}_patina)`} />
            <path d="M34 108 Q60 98 86 108 L84 132 Q60 124 36 132 Z" fill="#a8622a" stroke="#fcd9a0" strokeWidth="1.5" />
            <circle cx="60" cy="116" r="7" fill="#fde68a" stroke="#7c3f12" strokeWidth="2" />
            {/* Team cloth sash */}
            <path d="M18 104 L98 136 L92 140 L14 112 Z" fill="#b91c1c" opacity="0.9" />
            {/* Radiant crown spikes */}
            <g fill="#f4b860" stroke="#7c3f12" strokeWidth="1">
              <polygon points="30,34 22,10 38,30" />
              <polygon points="44,26 42,2 52,24" />
              <polygon points="60,24 60,0 66,24" transform="translate(-3 0)" />
              <polygon points="76,26 78,2 68,24" />
              <polygon points="90,34 98,10 82,30" />
            </g>
            {/* Statue head */}
            <path d="M32 48 Q32 22 60 20 Q88 22 88 48 L86 76 Q76 92 60 92 Q44 92 34 76 Z" fill={`url(#${uid}_bronze)`} stroke="#3b1d07" strokeWidth="2" />
            <path d="M32 48 Q32 22 60 20 Q88 22 88 48 L86 76 Q76 92 60 92 Q44 92 34 76 Z" fill={`url(#${uid}_patina)`} />
            <path d="M30 44 Q60 30 90 44" fill="none" stroke="#7c3f12" strokeWidth="4" />
            {/* Glowing molten eyes */}
            <path d="M42 56 L55 58" stroke="#3b1d07" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M78 56 L65 58" stroke="#3b1d07" strokeWidth="3.5" strokeLinecap="round" />
            <ellipse cx="49" cy="63" rx="5" ry="2.6" fill="#fef08a" />
            <ellipse cx="71" cy="63" rx="5" ry="2.6" fill="#fef08a" />
            <ellipse cx="49" cy="63" rx="9" ry="5" fill="#facc15" opacity="0.35" />
            <ellipse cx="71" cy="63" rx="9" ry="5" fill="#facc15" opacity="0.35" />
            <path d="M60 60 L57 74 L63 74" fill="none" stroke="#5c3210" strokeWidth="2" />
            <path d="M49 82 Q60 78 71 82" fill="none" stroke="#3b1d07" strokeWidth="2.5" strokeLinecap="round" />
            {/* Cracks of molten light */}
            <path d="M80 36 L74 46 L78 50" fill="none" stroke="#fde047" strokeWidth="1.4" />
            {/* Great bronze war hammer */}
            <rect x="99" y="34" width="6" height="80" rx="2" fill="#5c3210" />
            <rect x="88" y="22" width="28" height="18" rx="3" fill={`url(#${uid}_bronze)`} stroke="#fde68a" strokeWidth="1.5" />
            <text x="60" y="137" textAnchor="middle" fontFamily="Cinzel, Georgia, serif" fontWeight="900" fontSize="9" fill="#fff7cc" letterSpacing="2">MEGA</text>
          </>
        );

      case 'legatus_corvinus':
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3f6212" />
                <stop offset="60%" stopColor="#1a2e05" />
                <stop offset="100%" stopColor="#0a1002" />
              </linearGradient>
              <linearGradient id={`${uid}_steel`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#e5e7eb" />
                <stop offset="50%" stopColor="#6b7280" />
                <stop offset="100%" stopColor="#1f2937" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Ghostly testudo shields behind */}
            <g opacity="0.3" fill="#a3e635">
              <rect x="4" y="60" width="22" height="34" rx="3" />
              <rect x="94" y="60" width="22" height="34" rx="3" />
              <rect x="14" y="28" width="20" height="30" rx="3" />
              <rect x="86" y="28" width="20" height="30" rx="3" />
            </g>
            {/* Raven-black cloak with lime trim */}
            <path d="M10 140 Q16 94 60 92 Q104 94 110 140 Z" fill="#111827" stroke="#a3e635" strokeWidth="2" />
            <path d="M30 140 L42 100 L78 100 L90 140 Z" fill={`url(#${uid}_steel)`} />
            <path d="M36 112 L84 112 M34 124 L86 124" stroke="#1f2937" strokeWidth="2" />
            <circle cx="60" cy="104" r="5" fill="#a3e635" stroke="#1a2e05" strokeWidth="1.5" />
            {/* Raven-feather crest */}
            <g fill="#0b0f19">
              <ellipse cx="38" cy="22" rx="5" ry="16" transform="rotate(-35 38 22)" />
              <ellipse cx="48" cy="14" rx="5" ry="16" transform="rotate(-15 48 14)" />
              <ellipse cx="60" cy="11" rx="5" ry="16" />
              <ellipse cx="72" cy="14" rx="5" ry="16" transform="rotate(15 72 14)" />
              <ellipse cx="82" cy="22" rx="5" ry="16" transform="rotate(35 82 22)" />
            </g>
            {/* Dark steel helmet */}
            <path d="M33 54 Q34 26 60 25 Q86 26 87 54 Z" fill={`url(#${uid}_steel)`} stroke="#0b0f19" strokeWidth="1.5" />
            <path d="M31 52 Q60 45 89 52 L88 58 Q60 51 32 58 Z" fill="#a3e635" />
            {/* Calm commanding face */}
            <path d="M39 56 L81 56 L79 82 Q70 95 60 95 Q50 95 41 82 Z" fill="#dca37c" />
            <path d="M35 56 L45 64 L44 88 L36 80 Z" fill="#4b5563" stroke="#a3e635" strokeWidth="1" />
            <path d="M85 56 L75 64 L76 88 L84 80 Z" fill="#4b5563" stroke="#a3e635" strokeWidth="1" />
            <path d="M45 63 L56 65" stroke="#111827" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M75 63 L64 65" stroke="#111827" strokeWidth="2.8" strokeLinecap="round" />
            <circle cx="51" cy="69" r="2.4" fill="#111827" />
            <circle cx="69" cy="69" r="2.4" fill="#111827" />
            <path d="M60 67 L58 78 L62 78" fill="none" stroke="#9a5b35" strokeWidth="1.6" />
            <path d="M52 85 Q60 88 68 85" fill="none" stroke="#7c2d12" strokeWidth="2" strokeLinecap="round" />
            {/* Raven perched on the shoulder */}
            <path d="M88 96 Q96 84 106 88 L112 84 L108 92 Q104 100 92 102 Z" fill="#0b0f19" />
            <circle cx="104" cy="88" r="1.3" fill="#a3e635" />
            <text x="60" y="137" textAnchor="middle" fontFamily="Cinzel, Georgia, serif" fontWeight="900" fontSize="8" fill="#d9f99d" letterSpacing="1.5">CHAMPION</text>
          </>
        );

      case 'scorpio_ballista':
      default:
        return (
          <>
            <defs>
              <linearGradient id={`${uid}_bg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#78350f" />
                <stop offset="100%" stopColor="#1a0e07" />
              </linearGradient>
            </defs>
            <rect width="120" height="140" fill={`url(#${uid}_bg)`} />
            {/* Marble Turret Plinth */}
            <rect x="24" y="98" width="72" height="36" rx="4" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />
            {/* Heavy Bronze Torsion Crossbow Arms */}
            <path d="M16 58 Q60 32 104 58" fill="none" stroke="#d97706" strokeWidth="9" strokeLinecap="round" />
            <line x1="18" y1="58" x2="60" y2="92" stroke="#fef3c7" strokeWidth="2.2" />
            <line x1="102" y1="58" x2="60" y2="92" stroke="#fef3c7" strokeWidth="2.2" />
            {/* Central Stock & Glowing Iron Bolt */}
            <rect x="53" y="42" width="14" height="62" rx="3" fill="#78350f" stroke="#facc15" strokeWidth="2" />
            <line x1="60" y1="14" x2="60" y2="90" stroke="#f8fafc" strokeWidth="4" />
            <polygon points="60,6 52,22 68,22" fill="#fde047" />
          </>
        );
    }
  };

  return (
    <svg viewBox="0 0 120 140" className={className} preserveAspectRatio="xMidYMid slice">
      {renderArt()}
      {evolved && (
        <g>
          <defs>
            <radialGradient id={`${uid}_evo`} cx="50%" cy="50%" r="70%">
              <stop offset="55%" stopColor="#e879f9" stopOpacity="0" />
              <stop offset="100%" stopColor="#c026d3" stopOpacity="0.75" />
            </radialGradient>
          </defs>
          <rect width="120" height="140" fill={`url(#${uid}_evo)`} />
          <rect x="3" y="3" width="114" height="134" rx="6" fill="none" stroke="#f0abfc" strokeWidth="3" />
          <rect x="7" y="7" width="106" height="126" rx="4" fill="none" stroke="#fde68a" strokeWidth="1" strokeDasharray="4 3" />
          {/* Evolution sigil: twin laurels around a star */}
          <g transform="translate(98 22)">
            <circle r="13" fill="#581c87" stroke="#f0abfc" strokeWidth="2" />
            <polygon points="0,-8 2.4,-2.4 8,-2.4 3.4,1.2 5,7 0,3.6 -5,7 -3.4,1.2 -8,-2.4 -2.4,-2.4" fill="#fde68a" />
          </g>
        </g>
      )}
    </svg>
  );
};
