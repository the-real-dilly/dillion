import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  Laptop,
  LogOut,
  RefreshCw,
  Server,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  DillyDevice,
  DillyGameSupport,
  DillySaveMeta,
  DillyUser,
} from '../net/authClient';

export type DxSyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  serverUrl: string;
  onChangeServerUrl: (url: string) => void;
  user: DillyUser | null;
  devices: DillyDevice[];
  saves: DillySaveMeta[];
  games: DillyGameSupport[];
  busy: boolean;
  error: string | null;
  onClearError: () => void;
  syncState: DxSyncState;
  lastSyncedAt: number | null;
  lastRevision: number | null;
  lastSyncedDevice: string | null;
  onRegister: (username: string, password: string, displayName?: string, email?: string) => Promise<boolean>;
  onLogin: (username: string, password: string) => Promise<boolean>;
  onLogout: () => Promise<void>;
  onUpdateProfile: (patch: { displayName?: string; email?: string }) => Promise<boolean>;
  onRevokeDevice: (deviceId: string) => Promise<boolean>;
  onPushCloud: () => Promise<boolean>;
  onPullCloud: () => Promise<boolean>;
}

function formatRelTime(tsOrIso: number | string | null | undefined): string {
  if (!tsOrIso) return 'Never';
  const ms = typeof tsOrIso === 'number' ? tsOrIso : Date.parse(tsOrIso);
  if (!Number.isFinite(ms)) return 'Recently';
  const sec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (sec < 10) return 'Just now';
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  onClose,
  serverUrl,
  onChangeServerUrl,
  user,
  devices,
  saves,
  games,
  busy,
  error,
  onClearError,
  syncState,
  lastSyncedAt,
  lastRevision,
  lastSyncedDevice,
  onRegister,
  onLogin,
  onLogout,
  onUpdateProfile,
  onRevokeDevice,
  onPushCloud,
  onPullCloud,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [showServer, setShowServer] = useState(false);
  const [urlDraft, setUrlDraft] = useState(serverUrl);
  const [activePanel, setActivePanel] = useState<'sync' | 'devices' | 'profile'>('sync');
  const [editDisplay, setEditDisplay] = useState('');
  const [editEmail, setEditEmail] = useState('');

  useEffect(() => {
    setUrlDraft(serverUrl);
  }, [serverUrl]);

  useEffect(() => {
    if (user) {
      setEditDisplay(user.displayName || '');
      setEditEmail(user.email || '');
    }
  }, [user]);

  if (!open) return null;

  const activeGames = games.filter((g) => g.status === 'active');
  const comingSoonGames = games.filter((g) => g.status !== 'active');
  const dxSave = saves.find((s) => s.gameId === 'dilly-exchange');
  const etSave = saves.find((s) => s.gameId === 'empire-tycoon');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (urlDraft.trim() && urlDraft.trim() !== serverUrl) {
      onChangeServerUrl(urlDraft.trim());
    }
    const ok =
      mode === 'register'
        ? await onRegister(username, password, displayName, email)
        : await onLogin(username, password);
    if (ok) {
      setPassword('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        id="dx-account-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[92dvh] overflow-y-auto dx-panel border border-emerald-500/40 rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 shadow-2xl space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/25 to-sky-500/25 border border-emerald-400/40 flex items-center justify-center shrink-0">
              {user ? (
                <UserCheck className="w-5 h-5 text-emerald-300" />
              ) : (
                <Cloud className="w-5 h-5 text-sky-300" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg font-bold text-white leading-tight">
                  Dilly ID Account
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-bold text-emerald-300">
                  Spring Boot Cloud
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Sync your Dilly Exchange portfolio, DillyCast bets &amp; Empire Tycoon across every device.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close account modal"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-start justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={onClearError} className="text-rose-300 hover:text-white cursor-pointer shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {!user ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950/90 border border-slate-800">
              <button
                type="button"
                id="dx-auth-tab-login"
                onClick={() => {
                  setMode('login');
                  onClearError();
                }}
                className={`py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  mode === 'login' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                id="dx-auth-tab-register"
                onClick={() => {
                  setMode('register');
                  onClearError();
                }}
                className={`py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  mode === 'register' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">Username</label>
                <input
                  id="dx-auth-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. dilly_mogul"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white focus:border-emerald-400 outline-none"
                />
              </div>

              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Display Name (optional)
                    </label>
                    <input
                      id="dx-auth-displayname"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Floor Whale"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Email (optional)
                    </label>
                    <input
                      id="dx-auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Password {mode === 'register' && <span className="text-slate-500">(min 6 chars)</span>}
                </label>
                <input
                  id="dx-auth-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white focus:border-emerald-400 outline-none"
                />
              </div>

              <button
                id="dx-auth-submit"
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 disabled:opacity-60 text-slate-950 font-extrabold text-sm transition cursor-pointer flex items-center justify-center gap-2"
              >
                {busy ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Connecting to Spring Boot Auth…</span>
                  </>
                ) : mode === 'register' ? (
                  <span>Create Dilly ID &amp; Back Up Portfolio</span>
                ) : (
                  <span>Sign In &amp; Sync Across Devices</span>
                )}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span id="dx-auth-signed-user" className="font-bold text-white truncate">
                    {user.displayName}
                  </span>
                  <span className="text-xs font-mono-num text-emerald-300">@{user.username}</span>
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5 flex items-center gap-2 flex-wrap">
                  {syncState === 'synced' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Synced {lastRevision ? `rev #${lastRevision}` : ''} · {formatRelTime(lastSyncedAt)}
                    </span>
                  ) : syncState === 'syncing' ? (
                    <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Syncing portfolio…
                    </span>
                  ) : syncState === 'offline' ? (
                    <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                      <CloudOff className="w-3.5 h-3.5" />
                      Auth server offline (saved locally)
                    </span>
                  ) : (
                    <span className="text-slate-400">Ready to sync</span>
                  )}
                  {lastSyncedDevice && <span className="text-slate-400">· Last: {lastSyncedDevice}</span>}
                </div>
              </div>
              <button
                type="button"
                id="dx-auth-logout"
                onClick={() => void onLogout()}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-xs font-bold text-slate-200 hover:text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-950/90 border border-slate-800 text-xs font-bold">
              {(
                [
                  ['sync', 'Cloud Sync'],
                  ['devices', `Devices (${devices.length})`],
                  ['profile', 'Profile'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActivePanel(id)}
                  className={`py-1.5 rounded-lg transition cursor-pointer focus:outline-none ${
                    activePanel === id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/45'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {activePanel === 'sync' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    id="dx-cloud-push"
                    disabled={syncState === 'syncing'}
                    onClick={() => void onPushCloud()}
                    className="py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CloudUpload className="w-4 h-4" />
                    Push Portfolio → Cloud
                  </button>
                  <button
                    type="button"
                    id="dx-cloud-pull"
                    disabled={syncState === 'syncing'}
                    onClick={() => void onPullCloud()}
                    className="py-2.5 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CloudDownload className="w-4 h-4" />
                    Pull Cloud → This Device
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">📈 Dilly Exchange</span>
                      <span className="text-[10px] font-mono-num text-emerald-300">
                        {dxSave ? `rev #${dxSave.revision}` : lastRevision ? `rev #${lastRevision}` : 'Ready'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {dxSave
                        ? `Updated ${formatRelTime(dxSave.updatedAt)} · ${dxSave.updatedByDevice}`
                        : 'Auto-syncs after trades & bets.'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">🏛️ Empire Tycoon</span>
                      <span className="text-[10px] font-mono-num text-emerald-300">
                        {etSave ? `rev #${etSave.revision}` : 'Shared SSO'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between gap-2">
                      <span className="truncate">
                        {etSave ? `Updated ${formatRelTime(etSave.updatedAt)}` : 'Shared Dilly ID ready!'}
                      </span>
                      <a
                        href="../empire-tycoon/index.html"
                        className="text-amber-300 hover:text-amber-200 font-bold inline-flex items-center gap-0.5 shrink-0"
                      >
                        Open <ArrowUpRight className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activePanel === 'devices' && (
              <div className="space-y-2">
                {devices.length === 0 ? (
                  <div className="text-xs text-slate-400 p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                    No active device sessions found.
                  </div>
                ) : (
                  devices.map((d) => {
                    const isMob = /iPhone|Android|iPad/i.test(d.deviceName);
                    return (
                      <div
                        key={d.id}
                        className="p-2.5 rounded-xl bg-slate-900/75 border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isMob ? (
                            <Smartphone className="w-4 h-4 text-sky-300 shrink-0" />
                          ) : (
                            <Laptop className="w-4 h-4 text-emerald-300 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white flex items-center gap-1.5">
                              <span className="truncate">{d.deviceName}</span>
                              {d.current && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-extrabold shrink-0">
                                  THIS DEVICE
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Last active {formatRelTime(d.lastSeenAt)}
                            </div>
                          </div>
                        </div>
                        {!d.current && (
                          <button
                            type="button"
                            onClick={() => void onRevokeDevice(d.id)}
                            className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-bold text-rose-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                            Sign Out
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activePanel === 'profile' && (
              <form
                className="space-y-2.5"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onUpdateProfile({ displayName: editDisplay, email: editEmail });
                }}
              >
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Display Name</label>
                  <input
                    type="text"
                    value={editDisplay}
                    onChange={(e) => setEditDisplay(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Email</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Optional recovery email"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs cursor-pointer"
                >
                  Save Profile
                </button>
              </form>
            )}
          </div>
        )}

        {/* Game Support Matrix — Active vs Coming Soon */}
        <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Multi-Device Cloud Save Support</span>
            </div>
            <span className="text-[10px] text-slate-400">1 Dilly ID · All Devices</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {activeGames.map((g) => (
              <div
                key={g.id}
                className="px-2.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-bold text-white truncate">
                  {g.icon ? `${g.icon} ` : ''}
                  {g.name || g.title || g.id}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase shrink-0">
                  LIVE SYNC
                </span>
              </div>
            ))}
          </div>

          <div className="pt-1 border-t border-slate-800/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90 flex items-center gap-1 mb-1.5">
              <Clock className="w-3 h-3" />
              <span>Other Dilly Gaming Titles — Coming Soon</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {comingSoonGames.map((g) => (
                <span
                  key={g.id}
                  title={g.description}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-200"
                >
                  <span>
                    {g.icon ? `${g.icon} ` : ''}
                    {g.name || g.title || g.id}
                  </span>
                  <span className="text-[9px] font-extrabold uppercase text-amber-300 bg-amber-500/15 px-1 rounded">
                    Coming Soon
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Spring Boot Auth Server URL */}
        <div className="border-t border-slate-800 pt-2.5">
          <button
            type="button"
            onClick={() => setShowServer((v) => !v)}
            className="text-[11px] font-semibold text-slate-400 hover:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Server className="w-3.5 h-3.5 text-sky-400" />
            <span>Spring Boot Auth Server: {serverUrl}</span>
          </button>
          {showServer && (
            <div className="mt-2 flex gap-2">
              <input
                id="dx-auth-server-url"
                type="url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="http://127.0.0.1:8088"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-base sm:text-xs font-mono-num text-white min-w-0"
              />
              <button
                type="button"
                onClick={() => onChangeServerUrl(urlDraft)}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer shrink-0"
              >
                Save URL
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
