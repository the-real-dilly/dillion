import React, { useState } from 'react';
import type { LeaderEntry, PlayerProfile } from '../engine/types';
import type { NetStatus } from '../net/rustClient';

interface MultiplayerLobbyProps {
  profile: PlayerProfile;
  netStatus: NetStatus;
  netDetail: string;
  netError: string | null;
  onlineCount: number;
  pingMs: number | null;
  roomCode: string | null;
  leaderboard: LeaderEntry[];
  onPlayerNameChange: (name: string) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onQuickMatch: () => void;
  onCancelQueue: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
}

export const MultiplayerLobby: React.FC<MultiplayerLobbyProps> = ({
  profile,
  netStatus,
  netDetail,
  netError,
  onlineCount,
  pingMs,
  roomCode,
  leaderboard,
  onPlayerNameChange,
  onConnect,
  onDisconnect,
  onQuickMatch,
  onCancelQueue,
  onCreateRoom,
  onJoinRoom,
}) => {
  const [joinInput, setJoinInput] = useState('');
  const connected = netStatus !== 'disconnected' && netStatus !== 'connecting';

  const statusColor =
    netStatus === 'connected' || netStatus === 'in_match'
      ? 'bg-emerald-400'
      : netStatus === 'queued' || netStatus === 'hosting' || netStatus === 'connecting'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-rose-500';

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 space-y-5">
      {/* Dilly Cloud Arena Connection Header */}
      <section className="imperial-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${statusColor}`} />
              <h2 className="font-roman text-lg sm:text-xl font-black text-amber-200">
                Dilly Cloud 1v1 Multiplayer Arena
              </h2>
            </div>
            <p className="text-xs text-amber-100/70 mt-0.5">
              Live real-time 1v1 Colosseum matchmaking powered by Dilly Cloud with fair-play Aureus checks and Senate ELO rankings.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono-num">
            {connected && (
              <>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-emerald-300">
                  {onlineCount} Online
                </span>
                {pingMs !== null && (
                  <span className="px-2.5 py-1 rounded-lg bg-black/45 border border-amber-500/30 text-amber-200">
                    {pingMs} ms
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-[11px] uppercase tracking-wider text-amber-300/80 font-bold mb-1">
              Legate Name
            </label>
            <input
              type="text"
              maxLength={20}
              value={profile.name}
              onChange={(e) => onPlayerNameChange(e.target.value)}
              placeholder="Maximus"
              className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-black/45 border border-amber-500/35 text-base sm:text-sm text-amber-50 focus:outline-none focus:border-amber-300"
            />
          </div>
          <div className="md:col-span-4 flex items-center gap-2 px-3 py-2.5 sm:py-2 rounded-xl bg-black/40 border border-amber-500/25 text-xs text-amber-100/85">
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusColor}`} />
            <span className="font-semibold truncate">
              {connected ? 'Dilly Cloud Live' : 'Powered by Dilly Cloud'}
            </span>
          </div>
          <div className="md:col-span-3 flex items-end">
            {connected ? (
              <button
                type="button"
                onClick={onDisconnect}
                className="w-full py-2.5 sm:py-2 rounded-xl bg-rose-700/80 hover:bg-rose-600 text-white text-xs font-black uppercase tracking-wide cursor-pointer"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={onConnect}
                className="w-full py-2.5 sm:py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-[#1b0f07] text-xs font-black uppercase tracking-wide hover:brightness-110 cursor-pointer"
              >
                {netStatus === 'connecting' ? 'Linking…' : 'Connect to Dilly Cloud'}
              </button>
            )}
          </div>
        </div>

        {netError && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-500/45 px-3.5 py-2.5 text-xs text-rose-200">
            {netError}
          </div>
        )}
        {netDetail && connected && (
          <div className="rounded-xl bg-amber-950/55 border border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2">
            <span>{netDetail}</span>
            {roomCode && (
              <span className="font-mono-num text-base font-black tracking-[0.25em] text-yellow-300 bg-black/50 px-3 py-1 rounded-lg border border-yellow-400/50">
                {roomCode}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Matchmaking & Private Room Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="imperial-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-widest text-amber-400 font-bold">
              Ranked Colosseum Queue
            </div>
            <h3 className="font-roman text-xl font-black text-amber-100 mt-1">
              Quick 1v1 PvP Match
            </h3>
            <p className="text-xs text-amber-100/75 mt-1.5 leading-relaxed">
              Enter the live Dilly Cloud matchmaking queue with your 8-card Roman deck. Both players view the Colosseum facing upward while Dilly Cloud resolves every bridge battle in real time.
            </p>
          </div>
          {netStatus === 'queued' ? (
            <button
              type="button"
              onClick={onCancelQueue}
              className="w-full py-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-black text-sm cursor-pointer"
            >
              Cancel Matchmaking Queue
            </button>
          ) : (
            <button
              type="button"
              disabled={!connected || netStatus === 'hosting'}
              onClick={onQuickMatch}
              className={`w-full py-3 rounded-xl font-black text-sm tracking-wide transition cursor-pointer ${
                connected && netStatus !== 'hosting'
                  ? 'bg-gradient-to-r from-emerald-500 to-green-400 text-[#052e16] hover:brightness-110 shadow-lg'
                  : 'bg-white/10 text-amber-200/40 cursor-not-allowed'
              }`}
            >
              ⚔️ Find Live 1v1 Opponent
            </button>
          )}
        </div>

        <div className="imperial-panel rounded-2xl p-5 space-y-4">
          <div>
            <div className="text-xs uppercase tracking-widest text-amber-400 font-bold">
              Friendly Duel · Private Code
            </div>
            <h3 className="font-roman text-xl font-black text-amber-100 mt-1">
              Host or Join a Room
            </h3>
            <p className="text-xs text-amber-100/75 mt-1">
              Create a 5-character Roman duel room and send the code to a friend (or open a second tab to duel yourself!).
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={!connected || netStatus === 'queued'}
              onClick={onCreateRoom}
              className={`flex-1 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition cursor-pointer ${
                connected && netStatus !== 'queued'
                  ? 'bg-gradient-to-r from-amber-500 to-yellow-400 text-[#1b0f07] hover:brightness-110'
                  : 'bg-white/10 text-amber-200/40 cursor-not-allowed'
              }`}
            >
              🏛️ Host Room
            </button>
            <div className="flex flex-[1.3] gap-1.5">
              <input
                type="text"
                maxLength={6}
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                placeholder="CODE"
                className="w-full px-3 py-2 rounded-xl bg-black/45 border border-amber-500/35 font-mono-num uppercase tracking-widest text-base sm:text-sm text-amber-100 focus:outline-none focus:border-amber-300"
              />
              <button
                type="button"
                disabled={!connected || joinInput.trim().length < 3}
                onClick={() => onJoinRoom(joinInput)}
                className={`px-4 py-2 rounded-xl font-black text-xs uppercase cursor-pointer ${
                  connected && joinInput.trim().length >= 3
                    ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                    : 'bg-white/10 text-amber-200/40 cursor-not-allowed'
                }`}
              >
                Join
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live Leaderboard + Dilly Cloud Info */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        <div className="md:col-span-7 imperial-panel rounded-2xl p-5">
          <h3 className="font-roman text-base font-extrabold text-amber-200 mb-3">
            Live Senate ELO Leaderboard
          </h3>
          {leaderboard.length === 0 ? (
            <p className="text-xs text-amber-100/60">
              {connected
                ? 'No multiplayer battles recorded yet — finish a 1v1 PvP duel to claim #1!'
                : 'Connect to Dilly Cloud to view live online Senate ELO rankings.'}
            </p>
          ) : (
            <div className="space-y-1.5">
              {leaderboard.slice(0, 8).map((row, i) => (
                <div
                  key={`${row.name}-${i}`}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-black/35 border border-amber-500/20 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-num font-black text-amber-400 w-5">#{i + 1}</span>
                    <span className="font-bold text-amber-100">{row.name}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono-num">
                    <span className="text-emerald-300">{row.wins}W-{row.losses}L</span>
                    <span className="text-yellow-300 font-black">🏆 {row.trophies}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="md:col-span-5 imperial-panel rounded-2xl p-5 space-y-2.5">
          <h3 className="font-roman text-base font-extrabold text-amber-200">
            ☁️ Powered by Dilly Cloud
          </h3>
          <p className="text-xs text-amber-100/75 leading-relaxed">
            Every live Colosseum duel, trophy leaderboard, and private room runs on <b>Dilly Cloud</b> for low-latency 1v1 battles with fair-play Aureus verification.
          </p>
          <p className="text-[11px] text-amber-200/60">
            Host a 5-character room code above to challenge friends immediately, or enter Quick 1v1 Matchmaking to climb the Imperial Trophy Road.
          </p>
        </div>
      </div>
    </div>
  );
};
