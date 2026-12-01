import React, { useState } from 'react';
import {
  LayoutDashboard,
  Store,
  Building,
  Briefcase,
  Handshake,
  Globe2,
  Rocket,
  FlaskConical,
  Trophy,
  Crown,
  Users,
  TrendingUp,
  LayoutGrid,
  X,
} from 'lucide-react';
import { formatNumber } from '../engine/decimal';
import { calculatePendingEmpirePoints } from '../engine/economy';
import type { TabId } from '../engine/types';
import { useMultiplayerStore } from '../net/useMultiplayerStore';
import { useGameStore } from '../store/useGameStore';

interface NavItem {
  id: TabId;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'businesses', label: 'Businesses', shortLabel: 'Biz', icon: Store },
  { id: 'city', label: '3D Metropolis', shortLabel: 'City', icon: Building },
  { id: 'corporate', label: 'Corporation', shortLabel: 'Corp', icon: Briefcase },
  { id: 'acquisitions', label: 'Acquisitions', shortLabel: 'M&A', icon: Handshake },
  { id: 'global', label: 'Global Map', shortLabel: 'Global', icon: Globe2 },
  { id: 'space', label: 'Space Economy', shortLabel: 'Space', icon: Rocket },
  { id: 'research', label: 'Research Tree', shortLabel: 'R&D', icon: FlaskConical },
  { id: 'achievements', label: 'Achievements', shortLabel: 'Awards', icon: Trophy },
  { id: 'prestige', label: 'EP Vault & Reset', shortLabel: 'EP Vault', icon: Crown },
  { id: 'exchange', label: 'Dilly Exchange', shortLabel: 'Stocks', icon: TrendingUp },
  { id: 'multiplayer', label: 'Multiplayer', shortLabel: 'Live', icon: Users },
];

// Primary 4 thumb-bar destinations on mobile + "More" sheet for all 12 screens!
const MOBILE_PRIMARY_TABS: TabId[] = ['businesses', 'exchange', 'city', 'prestige'];

export const SidebarNav: React.FC = () => {
  const activeTab = useGameStore((s) => s.activeTab);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const game = useGameStore((s) => s.game);
  const mpStatus = useMultiplayerStore((s) => s.status);
  const mpOnline = useMultiplayerStore((s) => s.onlineTotal);
  const [moreOpen, setMoreOpen] = useState(false);

  const pendingEP = calculatePendingEmpirePoints(game);
  const claimableDailies = game.dailyChallenges.filter(
    (d) => !d.claimed && d.progress >= d.target,
  ).length;
  const activeResearchCount = game.activeResearch.length;
  const moreBadgeCount = claimableDailies + activeResearchCount;
  const isSecondaryActive = !MOBILE_PRIMARY_TABS.includes(activeTab);

  const navigate = (id: TabId) => {
    setActiveTab(id);
    setMoreOpen(false);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.scrollTo(0, 0);
    }
  };

  const renderBadge = (id: TabId) => {
    if (id === 'prestige' && pendingEP.gt(0)) {
      return (
        <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
          +{formatNumber(pendingEP, 0)}
        </span>
      );
    }
    if (id === 'multiplayer' && mpStatus === 'connected') {
      return (
        <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300">
          ● {mpOnline}
        </span>
      );
    }
    if (id === 'achievements' && claimableDailies > 0) {
      return (
        <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300">
          {claimableDailies}
        </span>
      );
    }
    if (id === 'research' && activeResearchCount > 0) {
      return (
        <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-300">
          {activeResearchCount}
        </span>
      );
    }
    return null;
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-56 shrink-0 border-r border-slate-800/80 bg-[#090f1d]/95 p-3 gap-1">
        <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          Command Center
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                active
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </span>
              {renderBadge(item.id)}
            </button>
          );
        })}
      </aside>

      {/* Mobile Slide-Up All-Screens Command Drawer */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMoreOpen(false)}
          />
          <div
            id="mobile-command-drawer"
            className="relative z-10 rounded-t-3xl bg-[#0a1222] border-t border-slate-700/80 px-4 pt-3 pb-24 shadow-2xl max-h-[82vh] overflow-y-auto"
          >
            <div className="w-10 h-1 rounded-full bg-slate-700 mx-auto mb-3" />
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                  Empire Command Center
                </div>
                <div className="font-display text-base font-bold text-white">All 12 Views</div>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMoreOpen(false)}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const badge = renderBadge(item.id);
                return (
                  <button
                    key={`sheet-${item.id}`}
                    id={`mob-drawer-${item.id}`}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`relative flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border text-center transition cursor-pointer min-h-[76px] ${
                      active
                        ? 'bg-emerald-500/18 border-emerald-400/50 text-emerald-300'
                        : 'bg-slate-900/85 border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${active ? 'text-emerald-400' : 'text-slate-300'}`} />
                    <span className="text-[11px] font-bold leading-tight">{item.shortLabel}</span>
                    {badge && <div className="absolute top-1.5 right-1.5">{badge}</div>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Native 5-Button Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-800/90 bg-[#070B14]/96 backdrop-blur-xl px-2 pt-1.5 pb-safe"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {MOBILE_PRIMARY_TABS.map((tabId) => {
            const item = NAV_ITEMS.find((n) => n.id === tabId)!;
            const Icon = item.icon;
            const active = activeTab === item.id && !moreOpen;
            return (
              <button
                key={`mob-${item.id}`}
                id={`mob-nav-${item.id}`}
                type="button"
                onClick={() => navigate(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] font-bold transition cursor-pointer min-h-[48px] ${
                  active
                    ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/35'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 mb-0.5 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                <span className="truncate">{item.shortLabel}</span>
                {item.id === 'prestige' && pendingEP.gt(0) && (
                  <span className="absolute top-1 right-1 px-1 rounded-full bg-amber-400 text-[#1a1002] font-mono-num text-[8px] font-black leading-tight">
                    +{formatNumber(pendingEP, 0)}
                  </span>
                )}
              </button>
            );
          })}

          <button
            id="mob-nav-more"
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] font-bold transition cursor-pointer min-h-[48px] ${
              moreOpen || isSecondaryActive
                ? 'bg-amber-500/18 text-amber-300 border border-amber-400/35'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <LayoutGrid className="w-4 h-4 mb-0.5" />
            <span>More</span>
            {(moreBadgeCount > 0 || mpStatus === 'connected') && (
              <span className="absolute top-1.5 right-2.5 w-2 h-2 rounded-full bg-emerald-400" />
            )}
          </button>
        </div>
      </nav>
    </>
  );
};
