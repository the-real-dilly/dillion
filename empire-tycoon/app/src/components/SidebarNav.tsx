import React from 'react';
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
  { id: 'prestige', label: 'EP Vault & Reset', shortLabel: 'EP', icon: Crown },
  { id: 'exchange', label: 'Dilly Exchange', shortLabel: 'Stocks', icon: TrendingUp },
  { id: 'multiplayer', label: 'Multiplayer', shortLabel: 'Live', icon: Users },
];

export const SidebarNav: React.FC = () => {
  const activeTab = useGameStore((s) => s.activeTab);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const game = useGameStore((s) => s.game);
  const mpStatus = useMultiplayerStore((s) => s.status);
  const mpOnline = useMultiplayerStore((s) => s.onlineTotal);

  const pendingEP = calculatePendingEmpirePoints(game);
  const claimableDailies = game.dailyChallenges.filter(
    (d) => !d.claimed && d.progress >= d.target,
  ).length;
  const activeResearchCount = game.activeResearch.length;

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
              onClick={() => setActiveTab(item.id)}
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
              {item.id === 'prestige' && pendingEP.gt(0) && (
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                  +{formatNumber(pendingEP, 0)}
                </span>
              )}
              {item.id === 'multiplayer' && mpStatus === 'connected' && (
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300">
                  ● {mpOnline}
                </span>
              )}
              {item.id === 'achievements' && claimableDailies > 0 && (
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300">
                  {claimableDailies}
                </span>
              )}
              {item.id === 'research' && activeResearchCount > 0 && (
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-300">
                  {activeResearchCount}
                </span>
              )}
            </button>
          );
        })}
      </aside>

      {/* Mobile Bottom Scrollable Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#070B14]/96 backdrop-blur-md px-1 py-1.5 flex items-center gap-1 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center min-w-[60px] px-2 py-1.5 rounded-lg text-[10px] font-semibold transition shrink-0 ${
                active
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
