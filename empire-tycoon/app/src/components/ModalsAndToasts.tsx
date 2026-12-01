import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Save,
  Upload,
  Download,
  Trash2,
  X,
  Volume2,
  Clock,
  Sparkles,
  Check,
  AlertTriangle,
  Cloud,
} from 'lucide-react';
import { formatDuration, formatMoney } from '../engine/decimal';
import { computeGlobalModifiers } from '../engine/economy';
import { useAuthStore } from '../net/useAuthStore';
import { useGameStore } from '../store/useGameStore';

export const OfflineModal: React.FC = () => {
  const report = useGameStore((s) => s.offlineReport);
  const dismiss = useGameStore((s) => s.dismissOffline);

  if (!report) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        className="panel-surface rounded-2xl p-6 max-w-md w-full border border-emerald-500/40 text-center space-y-4"
      >
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center mx-auto">
          <Clock className="w-7 h-7 text-emerald-400" />
        </div>
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-emerald-400">
            Welcome Back, Chairman
          </div>
          <h2 className="font-display text-2xl font-bold text-white mt-1">
            Offline Revenue Collected
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Your automated managers operated for <b>{formatDuration(report.elapsedSeconds)}</b> at{' '}
            <b>{report.efficiencyPct}%</b> offline efficiency.
          </p>
        </div>

        <div className="panel-card rounded-xl py-4 px-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Net Treasury Added
          </div>
          <div className="font-mono-num text-3xl font-extrabold text-emerald-400 mt-1">
            +{formatMoney(report.earned)}
          </div>
        </div>

        <button
          type="button"
          onClick={dismiss}
          className="btn-emerald w-full py-2.5 rounded-xl text-sm cursor-pointer"
        >
          Collect &amp; Resume Operations
        </button>
      </motion.div>
    </div>
  );
};

export const SaveSettingsModal: React.FC = () => {
  const open = useGameStore((s) => s.saveModalOpen);
  const setOpen = useGameStore((s) => s.setSaveModalOpen);
  const game = useGameStore((s) => s.game);
  const lastSavedAt = useGameStore((s) => s.lastSavedAt);
  const manualSave = useGameStore((s) => s.manualSave);
  const exportSave = useGameStore((s) => s.exportSave);
  const importSave = useGameStore((s) => s.importSave);
  const hardReset = useGameStore((s) => s.hardReset);
  const updateSettings = useGameStore((s) => s.updateSettings);

  const [exportStr, setExportStr] = useState('');
  const [importStr, setImportStr] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);

  if (!open) return null;

  const mods = computeGlobalModifiers(game);
  const savedAgo = Math.max(0, Math.round((Date.now() - lastSavedAt) / 1000));

  const handleExport = () => {
    const s = exportSave();
    setExportStr(s);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(s).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }).catch(() => {});
    }
  };

  const handleImport = () => {
    if (!importStr.trim()) return;
    if (importSave(importStr)) {
      setImportStr('');
      setOpen(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="panel-surface rounded-2xl p-5 sm:p-6 max-w-lg w-full space-y-5 my-auto border border-slate-700/70">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Save Ledger &amp; Audio</h2>
            <p className="text-xs text-slate-400">
              Auto-saves every 5s to IndexedDB &amp; LocalStorage · Last saved {savedAgo}s ago
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Audio Controls */}
        <div className="panel-card rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-emerald-400" /> Audio Controls
            </span>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={game.settings.musicEnabled}
                onChange={(e) => updateSettings({ musicEnabled: e.target.checked })}
                className="accent-emerald-500"
              />
              Ambient Lounge Music
            </label>
          </div>
          {([
            ['Master Volume', 'masterVolume'],
            ['Sound Effects', 'sfxVolume'],
            ['Music Volume', 'musicVolume'],
          ] as const).map(([label, key]) => (
            <div key={key} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-400 w-28">{label}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={game.settings[key]}
                onChange={(e) => updateSettings({ [key]: Number(e.target.value) })}
                className="flex-1 accent-emerald-500"
              />
              <span className="font-mono-num text-slate-200 w-10 text-right">
                {Math.round(game.settings[key] * 100)}%
              </span>
            </div>
          ))}
        </div>

        {/* Multi-Device Cloud Account (Dilly ID) */}
        <div className="panel-card rounded-xl p-3.5 border border-sky-500/25 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Cloud className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Multi-Device Cloud Account (Dilly ID)</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {useAuthStore.getState().user
                ? `Signed in as @${useAuthStore.getState().user?.username} · Live on Empire Tycoon & Dilly Exchange`
                : 'Sign in to play across phones & desktop · Other games coming soon'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              useAuthStore.getState().setModalOpen(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-bold text-sky-200 cursor-pointer shrink-0"
          >
            {useAuthStore.getState().user ? 'Manage' : 'Sign In'}
          </button>
        </div>

        {/* Save Management */}
        <div className="panel-card rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-slate-300">
              Persistence · v{game.version}
            </span>
            <span className="text-slate-400">
              Offline Cap: {mods.offlineMaxHours}h @ {Math.round(mods.offlineEfficiency * 100)}%
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              id="btn-manual-save"
              onClick={() => {
                void manualSave();
                if (useAuthStore.getState().token) {
                  void useAuthStore.getState().pushCloudSave(true);
                }
              }}
              className="btn-emerald py-2 px-3 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Now</span>
            </button>
            <button
              type="button"
              id="btn-export-save"
              onClick={handleExport}
              className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied!' : 'Export Save'}</span>
            </button>
          </div>

          {exportStr && (
            <textarea
              readOnly
              value={exportStr}
              rows={2}
              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
              className="w-full bg-[#070b14] border border-slate-700 rounded-lg p-2 font-mono-num text-[10px] text-emerald-300"
            />
          )}

          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <label className="text-[11px] font-semibold text-slate-400">
              Import Exported Save String (ET1:...)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={importStr}
                onChange={(e) => setImportStr(e.target.value)}
                placeholder="Paste ET1:... save code"
                className="flex-1 min-w-0 bg-[#070b14] border border-slate-700 rounded-lg px-2.5 py-2 sm:py-1.5 text-base sm:text-xs font-mono-num text-white focus:outline-none focus:border-emerald-400"
              />
              <button
                type="button"
                onClick={handleImport}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-sky-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Import
              </button>
            </div>
          </div>
        </div>

        {/* Hard Reset Confirmation */}
        <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-3">
          {!confirmWipe ? (
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="text-xs font-semibold text-rose-400 hover:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Hard Reset All Progress
            </button>
          ) : (
            <div className="flex items-center gap-2 w-full">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="text-xs text-rose-300 flex-1">Wipe entire empire permanently?</span>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="px-2.5 py-1 rounded bg-slate-800 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  hardReset();
                  setConfirmWipe(false);
                }}
                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
              >
                Wipe Save
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const ToastStack: React.FC = () => {
  const notifications = useGameStore((s) => s.notifications);
  const dismiss = useGameStore((s) => s.dismissNotification);

  const toneBorder = {
    emerald: 'border-l-emerald-400',
    gold: 'border-l-amber-400',
    sky: 'border-l-sky-400',
    amber: 'border-l-amber-500',
  };

  return (
    <div className="fixed bottom-20 inset-x-3 sm:inset-x-auto sm:bottom-4 sm:right-4 z-40 flex flex-col gap-2 sm:max-w-xs sm:w-full pointer-events-none">
      <AnimatePresence>
        {notifications.map((n) => (
          <motion.div
            key={n.id}
            initial={{ opacity: 0, x: 30, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, scale: 0.95 }}
            onClick={() => dismiss(n.id)}
            className={`pointer-events-auto panel-surface rounded-xl p-3 border-l-4 ${toneBorder[n.tone]} shadow-xl cursor-pointer`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{n.title}</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">{n.message}</p>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
