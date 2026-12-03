import React, { Suspense, lazy, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TopBar } from './components/TopBar';
import { SidebarNav } from './components/SidebarNav';
import { DashboardView } from './components/DashboardView';
import { BusinessesView } from './components/BusinessesView';
import { CorporateView } from './components/CorporateView';
import { AcquisitionsView } from './components/AcquisitionsView';
import { GlobalMapView } from './components/GlobalMapView';
import { ResearchView } from './components/ResearchView';
import { AchievementsView } from './components/AchievementsView';
import { PrestigeView } from './components/PrestigeView';
import { DillyExchangePanel } from './components/DillyExchangePanel';
import { MultiplayerView } from './components/MultiplayerView';
import { OfflineModal, SaveSettingsModal, ToastStack } from './components/ModalsAndToasts';
import { AccountModal } from './components/AccountModal';
import { FxLayer } from './components/FxLayer';
import { useAuthStore } from './net/useAuthStore';
import { useDillyExchangeBridge } from './net/useDillyExchangeBridge';
import { useMultiplayerStore } from './net/useMultiplayerStore';
import { useGameStore } from './store/useGameStore';

// Lazy-load 3D Three.js Metropolis and Space Solar System chunks for crisp initial load
const CityViewport3D = lazy(() =>
  import('./city/CityViewport3D').then((m) => ({ default: m.CityViewport3D })),
);
const SolarSystemMap = lazy(() =>
  import('./space/SolarSystemMap').then((m) => ({ default: m.SolarSystemMap })),
);

const LazyFallback: React.FC<{ label: string }> = ({ label }) => (
  <div className="panel-surface rounded-2xl p-12 text-center">
    <div className="w-8 h-8 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
    <div className="text-sm font-semibold text-slate-300">{label}</div>
  </div>
);

export const App: React.FC = () => {
  const ready = useGameStore((s) => s.ready);
  const init = useGameStore((s) => s.init);
  const activeTab = useGameStore((s) => s.activeTab);
  const prestigeFlash = useGameStore((s) => s.prestigeFlash);

  useEffect(() => {
    init().then(() => {
      useDillyExchangeBridge.getState().initBridge();
      void useAuthStore.getState().initAuth();
      if (typeof window !== 'undefined') {
        const wsParam = new URLSearchParams(window.location.search).get('ws');
        if (wsParam && (wsParam.startsWith('ws://') || wsParam.startsWith('wss://'))) {
          useMultiplayerStore.getState().connectRust(wsParam);
        } else {
          useMultiplayerStore.getState().connectRust();
        }
      }
    });
  }, [init]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#070B14] flex flex-col items-center justify-center p-6 text-center">
        <div className="font-display text-3xl font-bold text-white tracking-tight">
          EMPIRE <span className="text-amber-400">TYCOON</span>
        </div>
        <div className="text-xs text-slate-400 mt-2">Synchronizing arbitrary-precision treasury ledger…</div>
        <div className="w-48 h-1.5 rounded-full bg-slate-900 overflow-hidden mt-4">
          <div className="h-full w-2/3 bg-emerald-400 progress-sheen rounded-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#070B14] text-slate-100">
      <TopBar />

      <div className="flex-1 flex max-w-[1600px] w-full mx-auto">
        <SidebarNav />

        <main className="flex-1 min-w-0 p-3 sm:p-5 pb-24 lg:pb-8 overflow-x-hidden">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {activeTab === 'dashboard' && <DashboardView />}
            {activeTab === 'businesses' && <BusinessesView />}
            {activeTab === 'city' && (
              <Suspense fallback={<LazyFallback label="Constructing 3D Metropolis…" />}>
                <CityViewport3D />
              </Suspense>
            )}
            {activeTab === 'corporate' && <CorporateView />}
            {activeTab === 'acquisitions' && <AcquisitionsView />}
            {activeTab === 'global' && <GlobalMapView />}
            {activeTab === 'space' && (
              <Suspense fallback={<LazyFallback label="Charting Solar System Telemetry…" />}>
                <SolarSystemMap />
              </Suspense>
            )}
            {activeTab === 'research' && <ResearchView />}
            {activeTab === 'achievements' && <AchievementsView />}
            {activeTab === 'prestige' && <PrestigeView />}
            {activeTab === 'exchange' && <DillyExchangePanel />}
            {activeTab === 'multiplayer' && <MultiplayerView />}
          </motion.div>
        </main>
      </div>

      {/* Prestige Celebration Flash */}
      <AnimatePresence>
        {prestigeFlash && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 pointer-events-none bg-gradient-to-br from-amber-500/35 via-emerald-500/20 to-transparent flex items-center justify-center"
          >
            <motion.div
              initial={{ scale: 0.8 }}
              animate={{ scale: 1.05 }}
              className="font-display text-4xl sm:text-5xl font-bold text-amber-200 drop-shadow-2xl tracking-tight"
            >
              DYNASTY ASCENDED
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <OfflineModal />
      <SaveSettingsModal />
      <AccountModal />
      <ToastStack />
      <FxLayer />
    </div>
  );
};

export default App;
