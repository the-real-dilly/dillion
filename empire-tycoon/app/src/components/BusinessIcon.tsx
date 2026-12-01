import React from 'react';

interface BusinessIconProps {
  icon: string;
  accent: string;
  className?: string;
}

export const BusinessIcon: React.FC<BusinessIconProps> = ({ icon, accent, className = 'w-12 h-12' }) => {
  const renderArtwork = () => {
    switch (icon) {
      case 'lemonade':
        return (
          <>
            <rect x="10" y="28" width="44" height="24" rx="3" fill="#1e293b" stroke={accent} strokeWidth="2" />
            <path d="M8 28 L14 14 H50 L56 28 Z" fill={accent} fillOpacity="0.88" />
            <path d="M18 14 L16 28 M32 14 V28 M46 14 L48 28" stroke="#0f172a" strokeWidth="2.5" />
            <circle cx="32" cy="40" r="7" fill="#fef08a" stroke="#ca8a04" strokeWidth="2" />
            <path d="M32 33 V47 M25 40 H39" stroke="#ca8a04" strokeWidth="1.5" />
          </>
        );
      case 'newspaper':
        return (
          <>
            <rect x="11" y="13" width="42" height="38" rx="4" fill="#1e293b" stroke="#cbd5e1" strokeWidth="2" />
            <rect x="16" y="18" width="32" height="7" rx="1.5" fill={accent} />
            <rect x="16" y="29" width="14" height="16" rx="1.5" fill="#334155" stroke="#94a3b8" strokeWidth="1.2" />
            <path d="M34 31 H47 M34 36 H47 M34 41 H44" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
          </>
        );
      case 'car_wash':
        return (
          <>
            <path d="M10 42 H54 V50 H10 Z" fill="#1e293b" />
            <path d="M16 42 L20 31 H44 L48 42 Z" fill={accent} fillOpacity="0.9" />
            <circle cx="21" cy="44" r="4" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
            <circle cx="43" cy="44" r="4" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
            <circle cx="22" cy="18" r="4" fill="#bae6fd" opacity="0.8" />
            <circle cx="33" cy="15" r="5" fill="#7dd3fc" opacity="0.85" />
            <circle cx="43" cy="20" r="3.5" fill="#bae6fd" opacity="0.75" />
          </>
        );
      case 'pizza':
        return (
          <>
            <path d="M32 10 L54 48 A40 40 0 0 1 10 48 Z" fill="#facc15" stroke="#ea580c" strokeWidth="3" strokeLinejoin="round" />
            <path d="M10 48 Q32 56 54 48" stroke="#c2410c" strokeWidth="5" fill="none" strokeLinecap="round" />
            <circle cx="32" cy="28" r="4" fill="#dc2626" />
            <circle cx="24" cy="39" r="4" fill="#dc2626" />
            <circle cx="40" cy="40" r="4" fill="#dc2626" />
          </>
        );
      case 'donut':
        return (
          <>
            <circle cx="32" cy="32" r="20" fill="#d97706" stroke="#92400e" strokeWidth="2" />
            <path d="M14 29 C16 16, 48 16, 50 29 C48 34, 43 32, 40 35 C36 39, 28 38, 24 35 C20 32, 16 34, 14 29 Z" fill={accent} />
            <circle cx="32" cy="32" r="7" fill="#0d1526" stroke="#92400e" strokeWidth="2" />
            <path d="M23 21 L26 23 M38 20 L41 22 M30 18 L33 19" stroke="#fef08a" strokeWidth="2.2" strokeLinecap="round" />
          </>
        );
      case 'grocery':
        return (
          <>
            <rect x="11" y="23" width="42" height="29" rx="3" fill="#1e293b" stroke={accent} strokeWidth="2" />
            <path d="M9 23 L13 13 H51 L55 23 Z" fill={accent} />
            <rect x="26" y="34" width="12" height="18" fill="#0f172a" stroke="#4ade80" strokeWidth="1.5" />
            <rect x="15" y="29" width="8" height="10" rx="1" fill="#38bdf8" fillOpacity="0.45" />
            <rect x="41" y="29" width="8" height="10" rx="1" fill="#38bdf8" fillOpacity="0.45" />
          </>
        );
      case 'gas':
        return (
          <>
            <rect x="15" y="14" width="24" height="38" rx="3" fill="#1e293b" stroke={accent} strokeWidth="2.2" />
            <rect x="20" y="19" width="14" height="10" rx="1.5" fill="#10b981" fillOpacity="0.7" />
            <path d="M39 24 H46 V42 A3 3 0 0 0 52 42 V22 L47 16" fill="none" stroke="#f87171" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="11" y="50" width="32" height="4" rx="1" fill="#475569" />
          </>
        );
      case 'theater':
        return (
          <>
            <rect x="10" y="20" width="44" height="32" rx="3" fill="#1e293b" stroke={accent} strokeWidth="2" />
            <rect x="15" y="11" width="34" height="10" rx="2" fill={accent} />
            <path d="M22 16 H42" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
            <polygon points="27,29 27,45 41,37" fill="#fef08a" />
          </>
        );
      case 'bank':
        return (
          <>
            <polygon points="32,10 54,22 10,22" fill={accent} />
            <rect x="12" y="48" width="40" height="5" rx="1" fill={accent} />
            <rect x="16" y="24" width="5" height="22" fill="#e2e8f0" />
            <rect x="25" y="24" width="5" height="22" fill="#e2e8f0" />
            <rect x="34" y="24" width="5" height="22" fill="#e2e8f0" />
            <rect x="43" y="24" width="5" height="22" fill="#e2e8f0" />
          </>
        );
      case 'tech':
      case 'cloud':
      case 'chip':
        return (
          <>
            <rect x="18" y="18" width="28" height="28" rx="5" fill="#0f172a" stroke={accent} strokeWidth="2.5" />
            <rect x="25" y="25" width="14" height="14" rx="2" fill={accent} fillOpacity="0.8" />
            <path d="M24 10 V18 M32 10 V18 M40 10 V18 M24 46 V54 M32 46 V54 M40 46 V54 M10 24 H18 M10 32 H18 M10 40 H18 M46 24 H54 M46 32 H54 M46 40 H54" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          </>
        );
      case 'rocket':
      case 'freight':
      case 'anchor':
        return (
          <>
            <path d="M32 8 C40 16, 42 28, 40 40 L24 40 C22 28, 24 16, 32 8 Z" fill="#e2e8f0" stroke={accent} strokeWidth="2" />
            <circle cx="32" cy="24" r="4.5" fill={accent} />
            <path d="M24 34 L15 44 L24 42 Z M40 34 L49 44 L40 42 Z" fill={accent} />
            <path d="M28 42 L32 54 L36 42 Z" fill="#f59e0b" />
          </>
        );
      case 'moon':
      case 'mars':
      case 'asteroid':
      case 'dome':
        return (
          <>
            <circle cx="32" cy="32" r="19" fill={accent} fillOpacity="0.85" stroke="#f8fafc" strokeWidth="1.5" />
            <circle cx="25" cy="25" r="4" fill="#0f172a" fillOpacity="0.3" />
            <circle cx="39" cy="37" r="5" fill="#0f172a" fillOpacity="0.28" />
            <ellipse cx="32" cy="32" rx="27" ry="8" fill="none" stroke="#38bdf8" strokeWidth="1.8" transform="rotate(-18 32 32)" />
          </>
        );
      case 'galaxy':
        return (
          <>
            <circle cx="32" cy="32" r="8" fill="#facc15" />
            <ellipse cx="32" cy="32" rx="24" ry="9" fill="none" stroke="#eab308" strokeWidth="2.2" transform="rotate(-25 32 32)" />
            <ellipse cx="32" cy="32" rx="24" ry="9" fill="none" stroke="#10b981" strokeWidth="2" transform="rotate(35 32 32)" />
            <circle cx="48" cy="22" r="3" fill="#34d399" />
            <circle cx="16" cy="40" r="2.5" fill="#38bdf8" />
          </>
        );
      default:
        return (
          <>
            <rect x="16" y="14" width="14" height="38" rx="2" fill="#1e293b" stroke={accent} strokeWidth="2" />
            <rect x="34" y="22" width="14" height="30" rx="2" fill="#0f172a" stroke={accent} strokeWidth="2" />
            <path d="M20 21 H26 M20 28 H26 M20 35 H26 M38 29 H44 M38 36 H44" stroke={accent} strokeWidth="2" />
          </>
        );
    }
  };

  return (
    <div
      className={`relative shrink-0 rounded-xl flex items-center justify-center bg-[#09101f] border border-slate-700/50 shadow-inner overflow-hidden ${className}`}
    >
      <svg viewBox="0 0 64 64" className="w-[82%] h-[82%]">
        {renderArtwork()}
      </svg>
    </div>
  );
};
