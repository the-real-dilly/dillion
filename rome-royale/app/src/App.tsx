import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { BattleCanvas } from './components/BattleCanvas';
import { CardPortrait } from './components/CardPortrait';
import { DeckBuilderView } from './components/DeckBuilderView';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { RomanFaceCard } from './components/RomanFaceCard';
import {
  AI_OPPONENTS,
  CARD_BY_ID,
  EMOTES,
  ROMAN_RANKS,
  cardCopiesNeeded,
  cardUpgradeCost,
  getRomanRank,
} from './data/cards';
import {
  LocalBattleEngine,
  MAX_ELIXIR,
  loadProfile,
  rollRomanChest,
  saveProfile,
  type ChestReward,
} from './engine/sim';
import type {
  AiDifficulty,
  BattleSnapshot,
  LeaderEntry,
  PlayerProfile,
} from './engine/types';
import { RustMultiplayerClient, type NetStatus } from './net/rustClient';

type AppTab = 'arena' | 'deck' | 'multiplayer' | 'ranks';
type BattleMode = 'none' | 'solo' | 'pvp';

interface MatchSummary {
  mode: 'solo' | 'pvp';
  won: boolean | null; // null = draw
  myCrowns: number;
  oppCrowns: number;
  oppName: string;
  trophyDelta: number;
  goldEarned: number;
  chestEarned: boolean;
  reason?: string;
}

interface FloatingEmote {
  id: number;
  fromOpp: boolean;
  icon: string;
  label: string;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export default function App() {
  const [profile, setProfile] = useState<PlayerProfile>(() => {
    const p = loadProfile();
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('ws');
      if (q && (q.startsWith('ws://') || q.startsWith('wss://'))) {
        p.serverUrl = q;
      }
    }
    return p;
  });

  const [tab, setTab] = useState<AppTab>('arena');
  const [battleMode, setBattleMode] = useState<BattleMode>('none');
  const [soloDiff, setSoloDiff] = useState<AiDifficulty>('tribune');
  const [snapshot, setSnapshot] = useState<BattleSnapshot | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(0);
  const [summary, setSummary] = useState<MatchSummary | null>(null);
  const [chestModal, setChestModal] = useState<ChestReward | null>(null);
  const [emoteMenuOpen, setEmoteMenuOpen] = useState(false);
  const [floatingEmotes, setFloatingEmotes] = useState<FloatingEmote[]>([]);

  // Multiplayer State
  const [netStatus, setNetStatus] = useState<NetStatus>('disconnected');
  const [netDetail, setNetDetail] = useState('');
  const [netError, setNetError] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState(0);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderEntry[]>([]);

  const soloEngineRef = useRef<LocalBattleEngine | null>(null);
  const clientRef = useRef<RustMultiplayerClient | null>(null);
  const pvpSideRef = useRef<0 | 1>(0);
  const pvpOppRef = useRef<string>('Rival');
  const prevCrownsRef = useRef<[number, number]>([0, 0]);
  const battleFinishedHandledRef = useRef(false);
  const profileRef = useRef(profile);
  const snapRef = useRef(snapshot);
  const battleModeRef = useRef(battleMode);
  const roomCodeRef = useRef(roomCode);
  const netStatusRef = useRef(netStatus);

  profileRef.current = profile;
  snapRef.current = snapshot;
  battleModeRef.current = battleMode;
  roomCodeRef.current = roomCode;
  netStatusRef.current = netStatus;

  useEffect(() => {
    saveProfile(profile);
    soundEngine.setMuted(profile.muted);
  }, [profile]);

  const pushEmoteBubble = useCallback((fromOpp: boolean, emoteId: string) => {
    const found = EMOTES.find((e) => e.id === emoteId) ?? EMOTES[0];
    const id = Date.now() + Math.random();
    setFloatingEmotes((prev) => [...prev.slice(-3), { id, fromOpp, icon: found.icon, label: found.label }]);
    window.setTimeout(() => {
      setFloatingEmotes((prev) => prev.filter((e) => e.id !== id));
    }, 2600);
  }, []);

  const applyMatchResult = useCallback(
    (
      mode: 'solo' | 'pvp',
      winner: 0 | 1 | null,
      mySide: 0 | 1,
      crowns: [number, number],
      oppName: string,
      diff: AiDifficulty,
      reason?: string,
    ) => {
      if (battleFinishedHandledRef.current) return;
      battleFinishedHandledRef.current = true;

      const myCrowns = crowns[mySide];
      const oppCrowns = crowns[mySide === 0 ? 1 : 0];
      const won = winner === null ? null : winner === mySide;

      const aiCfg = AI_OPPONENTS[diff];
      const trophyDelta =
        won === true
          ? mode === 'pvp'
            ? 32
            : aiCfg.trophiesReward
          : won === false
            ? mode === 'pvp'
              ? -14
              : -10
            : 5;
      const goldEarned =
        won === true
          ? mode === 'pvp'
            ? 260
            : aiCfg.goldReward
          : won === false
            ? 45
            : 90;
      const chestEarned = won === true;

      soundEngine.playVictory(won !== false);
      setProfile((prev) => ({
        ...prev,
        trophies: Math.max(0, prev.trophies + trophyDelta),
        gold: prev.gold + goldEarned,
        wins: prev.wins + (won === true ? 1 : 0),
        losses: prev.losses + (won === false ? 1 : 0),
        crowns: prev.crowns + myCrowns,
        chestsReady: prev.chestsReady + (chestEarned ? 1 : 0),
      }));
      setSummary({
        mode,
        won,
        myCrowns,
        oppCrowns,
        oppName,
        trophyDelta,
        goldEarned,
        chestEarned,
        reason,
      });
    },
    [],
  );

  // Initialize Rust WebSocket Client once
  useEffect(() => {
    const client = new RustMultiplayerClient({
      onStatus: (status, detail) => {
        setNetStatus(status);
        if (detail !== undefined) setNetDetail(detail);
        if (status === 'connected') setNetError(null);
      },
      onOnlineCount: setOnlineCount,
      onRoomCode: setRoomCode,
      onMatchStart: (_room, side, opponent) => {
        pvpSideRef.current = side;
        pvpOppRef.current = opponent;
        prevCrownsRef.current = [0, 0];
        battleFinishedHandledRef.current = false;
        soloEngineRef.current = null;
        setSummary(null);
        setSelectedSlot(0);
        setBattleMode('pvp');
        soundEngine.playHorn();
      },
      onSnapshot: (snap) => {
        if (
          snap.crowns[0] > prevCrownsRef.current[0] ||
          snap.crowns[1] > prevCrownsRef.current[1]
        ) {
          soundEngine.playCrown();
        }
        prevCrownsRef.current = [snap.crowns[0], snap.crowns[1]];
        setSnapshot(snap);
      },
      onCardPlayed: (_side, cardId) => {
        const def = CARD_BY_ID[cardId];
        if (!def) return;
        if (def.kind === 'spell') {
          soundEngine.playSpell(def.id === 'jupiters_bolt' ? 'lightning' : def.id);
        } else {
          soundEngine.playDeploy(def.rarity === 'legendary');
        }
      },
      onEmote: (side, emote) => {
        pushEmoteBubble(side !== pvpSideRef.current, emote);
      },
      onMatchOver: (winner, crowns, reason) => {
        applyMatchResult(
          'pvp',
          winner,
          pvpSideRef.current,
          crowns,
          pvpOppRef.current,
          'tribune',
          reason,
        );
      },
      onLeaderboard: setLeaderboard,
      onError: (msg) => setNetError(msg),
      onPing: setPingMs,
    });
    clientRef.current = client;

    // Auto-connect if ?ws= query parameter is supplied
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('ws');
      if (q && (q.startsWith('ws://') || q.startsWith('wss://'))) {
        client.connect(q);
      }
    }

    return () => {
      client.disconnect();
    };
  }, [applyMatchResult, pushEmoteBubble]);

  // Single-Player Local Simulation Loop (60Hz RAF)
  useEffect(() => {
    if (battleMode !== 'solo') return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const eng = soloEngineRef.current;
      if (eng) {
        eng.step(dt);
        const snap = eng.snapshot();
        if (
          snap.crowns[0] > prevCrownsRef.current[0] ||
          snap.crowns[1] > prevCrownsRef.current[1]
        ) {
          soundEngine.playCrown();
        }
        prevCrownsRef.current = [snap.crowns[0], snap.crowns[1]];
        setSnapshot(snap);
        if (snap.finished && !battleFinishedHandledRef.current) {
          applyMatchResult('solo', snap.winner, 0, snap.crowns, snap.oppName, soloDiff);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [battleMode, soloDiff, applyMatchResult]);

  const startSoloBattle = useCallback((diff: AiDifficulty) => {
    const p = profileRef.current;
    const levels: Record<string, number> = {};
    for (const [k, v] of Object.entries(p.collection)) levels[k] = v.level;
    const eng = new LocalBattleEngine(p.name || 'Legate', p.deck, levels, diff);
    soloEngineRef.current = eng;
    prevCrownsRef.current = [0, 0];
    battleFinishedHandledRef.current = false;
    setSoloDiff(diff);
    setSummary(null);
    setSelectedSlot(0);
    setSnapshot(eng.snapshot());
    setBattleMode('solo');
    soundEngine.playHorn();
  }, []);

  const deploySlotAt = useCallback((slot: number, x: number, y: number) => {
    if (battleModeRef.current === 'solo' && soloEngineRef.current) {
      const def = soloEngineRef.current.playCard(0, slot, x, y);
      if (def) {
        if (def.kind === 'spell') {
          soundEngine.playSpell(def.id === 'jupiters_bolt' ? 'lightning' : def.id);
        } else {
          soundEngine.playDeploy(def.rarity === 'legendary');
        }
        setSnapshot(soloEngineRef.current.snapshot());
      }
    } else if (battleModeRef.current === 'pvp' && clientRef.current?.isOpen()) {
      clientRef.current.playCard(slot, Number(x.toFixed(2)), Number(y.toFixed(2)));
    }
  }, []);

  const handleCanvasDeploy = useCallback(
    (x: number, y: number) => {
      if (selectedSlot === null) return;
      deploySlotAt(selectedSlot, x, y);
    },
    [selectedSlot, deploySlotAt],
  );

  // Hotkeys 1-4 to select cards in hand during battle
  useEffect(() => {
    if (battleMode === 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '1' && e.key <= '4') {
        setSelectedSlot(Number(e.key) - 1);
      } else if (e.key === 'Escape') {
        setSelectedSlot(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [battleMode]);

  const handleSwapDeckCard = useCallback((slotIndex: number, newCardId: string) => {
    setProfile((prev) => {
      const nextDeck = [...prev.deck];
      const existingIdx = nextDeck.indexOf(newCardId);
      if (existingIdx !== -1) {
        [nextDeck[existingIdx], nextDeck[slotIndex]] = [nextDeck[slotIndex], nextDeck[existingIdx]];
      } else {
        nextDeck[slotIndex] = newCardId;
      }
      return { ...prev, deck: nextDeck };
    });
  }, []);

  const handleUpgradeCard = useCallback((cardId: string) => {
    setProfile((prev) => {
      const entry = prev.collection[cardId];
      if (!entry) return prev;
      const needed = cardCopiesNeeded(entry.level);
      const cost = cardUpgradeCost(entry.level);
      if (entry.copies < needed || prev.gold < cost) return prev;
      soundEngine.playChest();
      return {
        ...prev,
        gold: prev.gold - cost,
        collection: {
          ...prev.collection,
          [cardId]: {
            level: entry.level + 1,
            copies: entry.copies - needed,
          },
        },
      };
    });
  }, []);

  const handleOpenChest = useCallback(() => {
    if (profileRef.current.chestsReady <= 0) return;
    const reward = rollRomanChest();
    soundEngine.playChest();
    setProfile((prev) => {
      const nextCol = { ...prev.collection };
      for (const item of reward.cards) {
        const cur = nextCol[item.cardId] ?? { level: 1, copies: 0 };
        nextCol[item.cardId] = { ...cur, copies: cur.copies + item.amount };
      }
      return {
        ...prev,
        gold: prev.gold + reward.gold,
        chestsReady: Math.max(0, prev.chestsReady - 1),
        collection: nextCol,
      };
    });
    setChestModal(reward);
  }, []);

  const handleForfeit = useCallback(() => {
    if (battleMode === 'solo' && soloEngineRef.current) {
      const snap = soloEngineRef.current.snapshot();
      soloEngineRef.current.finished = true;
      soloEngineRef.current.winner = 1;
      applyMatchResult('solo', 1, 0, snap.crowns, snap.oppName, soloDiff, 'Forfeited');
    } else if (battleMode === 'pvp') {
      clientRef.current?.forfeit();
    }
  }, [battleMode, soloDiff, applyMatchResult]);

  const leaveBattle = useCallback(() => {
    soloEngineRef.current = null;
    setBattleMode('none');
    setSnapshot(null);
    setSummary(null);
    setEmoteMenuOpen(false);
    setFloatingEmotes([]);
  }, []);

  const sendEmote = useCallback(
    (emoteId: string) => {
      setEmoteMenuOpen(false);
      pushEmoteBubble(false, emoteId);
      if (battleModeRef.current === 'pvp') {
        clientRef.current?.sendEmote(emoteId);
      } else if (battleModeRef.current === 'solo') {
        window.setTimeout(() => {
          const replies = ['salute', 'laugh', 'angry', 'gg'];
          pushEmoteBubble(true, replies[Math.floor(Math.random() * replies.length)]);
        }, 900);
      }
    },
    [pushEmoteBubble],
  );

  // Expose deterministic test/verification handle window.RR
  useEffect(() => {
    const api = {
      startSolo: (diff: AiDifficulty = 'tribune') => startSoloBattle(diff),
      stepLocal: (sec: number) => {
        const eng = soloEngineRef.current;
        if (!eng) return null;
        const steps = Math.max(1, Math.ceil(sec / 0.05));
        const dt = sec / steps;
        for (let i = 0; i < steps; i++) eng.step(dt);
        const snap = eng.snapshot();
        setSnapshot(snap);
        return snap;
      },
      playCard: (slot: number, x: number, y: number) => deploySlotAt(slot, x, y),
      getSnapshot: () => snapRef.current,
      setTab: (t: AppTab) => setTab(t),
      openChest: () => handleOpenChest(),
      connect: (url?: string) => {
        const target = url || profileRef.current.serverUrl;
        setProfile((p) => ({ ...p, serverUrl: target }));
        clientRef.current?.connect(target);
      },
      createRoom: (name?: string) => {
        const p = profileRef.current;
        clientRef.current?.createRoom(name || p.name, p.deck);
      },
      joinRoom: (code: string, name?: string) => {
        const p = profileRef.current;
        clientRef.current?.joinRoom(code, name || p.name, p.deck);
      },
      queueMatch: (name?: string) => {
        const p = profileRef.current;
        clientRef.current?.queueMatch(name || p.name, p.deck);
      },
      sendEmote: (id: string) => sendEmote(id),
      getRoomCode: () => roomCodeRef.current,
      getNetStatus: () => netStatusRef.current,
    };
    (window as unknown as { RR: typeof api }).RR = api;
  }, [startSoloBattle, deploySlotAt, handleOpenChest, sendEmote]);

  const rank = useMemo(() => getRomanRank(profile.trophies), [profile.trophies]);
  const selectedCardId =
    snapshot && selectedSlot !== null ? snapshot.hand[selectedSlot] ?? null : null;
  const selectedDef = selectedCardId ? CARD_BY_ID[selectedCardId] : null;
  const canAffordSelected = Boolean(
    snapshot && selectedDef && snapshot.elixir + 0.001 >= selectedDef.cost,
  );

  // ========================== ACTIVE BATTLE VIEW ==========================
  if (battleMode !== 'none' && snapshot) {
    const mySide = snapshot.side;
    const oppSide = mySide === 0 ? 1 : 0;
    const myCrowns = snapshot.crowns[mySide];
    const oppCrowns = snapshot.crowns[oppSide];
    const myName = snapshot.names[mySide] || profile.name;
    const oppName = snapshot.oppName || snapshot.names[oppSide] || 'Rival';

    return (
      <div className="h-dvh w-full overflow-hidden flex flex-col items-center justify-between px-2 py-1.5 sm:py-2 bg-[#140b07]">
        {/* Top Match Scoreboard Bar */}
        <header className="w-full max-w-[520px] imperial-panel rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-rose-900/80 border border-rose-400/50 text-[10px] font-black text-rose-100 uppercase">
              {battleMode === 'pvp' ? 'PvP' : 'AI'}
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-rose-200 truncate">{oppName}</div>
              <div className="text-[10px] text-amber-200/75 font-mono-num">
                👑 {oppCrowns} — {myCrowns} 👑 <span className="text-sky-300">({myName})</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center shrink-0">
            <div
              className={`font-mono-num text-sm sm:text-base font-black px-2.5 py-0.5 rounded-lg border ${
                snapshot.overtime
                  ? 'bg-rose-950 border-rose-400 text-rose-200 animate-pulse'
                  : snapshot.elixirMult >= 2
                    ? 'bg-purple-950 border-fuchsia-400 text-fuchsia-200'
                    : 'bg-black/55 border-amber-500/40 text-amber-200'
              }`}
            >
              {formatClock(snapshot.remaining)}
            </div>
            {snapshot.elixirMult > 1 && (
              <span className="text-[9px] font-black uppercase tracking-wider text-fuchsia-300 mt-0.5">
                {snapshot.overtime ? '3× Sudden Death' : '2× Aureus'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {battleMode === 'pvp' && pingMs !== null && (
              <span className="hidden sm:inline font-mono-num text-[10px] text-emerald-300 bg-black/50 px-1.5 py-0.5 rounded">
                {pingMs}ms
              </span>
            )}
            <button
              type="button"
              onClick={() => setEmoteMenuOpen((v) => !v)}
              title="Roman Emotes"
              className="w-8 h-8 rounded-lg bg-amber-950/80 border border-amber-500/45 hover:bg-amber-900 text-sm flex items-center justify-center cursor-pointer"
            >
              🦅
            </button>
            <button
              type="button"
              onClick={handleForfeit}
              className="px-2 py-1.5 rounded-lg bg-rose-950/80 border border-rose-500/45 hover:bg-rose-900 text-[10px] font-bold text-rose-200 cursor-pointer"
            >
              Exit
            </button>
          </div>
        </header>

        {/* Center Colosseum Canvas + Desktop Tactical Wings */}
        <div className="relative flex-1 min-h-0 w-full max-w-[1320px] flex items-center justify-center gap-6 py-1.5">
          {/* Left Desktop Wing: Imperial Telemetry & Controls */}
          <aside className="hidden xl:flex flex-col justify-between w-64 h-[86%] max-h-[600px] imperial-panel rounded-2xl p-4 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-amber-500/25 pb-2.5">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.2em] text-amber-400 font-extrabold">
                    SPQR Colosseum
                  </div>
                  <div className="font-roman text-base font-black text-amber-100">
                    {battleMode === 'pvp' ? 'Rust 1v1 PvP' : 'Roman Campaign'}
                  </div>
                </div>
                <span className="text-2xl">🏛️</span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-black/40 border border-amber-500/20 p-2.5">
                  <div className="text-[10px] text-amber-200/60 uppercase">Aureus Rate</div>
                  <div className="font-mono-num text-base font-black text-fuchsia-300">
                    {snapshot.elixirMult}× Speed
                  </div>
                </div>
                <div className="rounded-xl bg-black/40 border border-amber-500/20 p-2.5">
                  <div className="text-[10px] text-amber-200/60 uppercase">Active Troops</div>
                  <div className="font-mono-num text-base font-black text-amber-200">
                    {snapshot.units.length}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-black/35 border border-amber-500/20 p-3 space-y-2 text-[11px] text-amber-100/80">
                <div className="font-roman font-bold text-amber-300 text-xs">
                  Battlefield Commands
                </div>
                <p>• <b className="text-amber-200">Click or Drag</b> any card onto highlighted sand to deploy legions.</p>
                <p>• Press <b className="font-mono-num text-amber-200">1–4</b> to fast-select cards in hand.</p>
                <p>• Cast <b className="text-amber-200">Spells</b> (Greek Fire, Pilum, Jupiter&apos;s Bolt) anywhere!</p>
                <p>• Shatter a Watchtower to unlock <b className="text-yellow-300">Pocket Deployment</b> across the Tiber River.</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider font-bold text-amber-300/75">
                Quick Roman Emotes
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {EMOTES.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => sendEmote(em.id)}
                    title={em.label}
                    className="py-1.5 rounded-lg bg-black/45 hover:bg-amber-900/60 border border-amber-500/25 text-base flex items-center justify-center cursor-pointer transition"
                  >
                    {em.icon}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Center 9:16 Colosseum Arena */}
          <div className="relative h-full flex items-center justify-center">
            <BattleCanvas
              snapshot={snapshot}
              selectedCardId={selectedCardId}
              canAffordSelected={canAffordSelected}
              onDeploy={handleCanvasDeploy}
              onDropCard={deploySlotAt}
            />

            {/* Floating Roman Emote Bubbles */}
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3">
              <div className="flex justify-end gap-1.5">
                {floatingEmotes
                  .filter((e) => e.fromOpp)
                  .map((e) => (
                    <div
                      key={e.id}
                      className="emote-pop px-3 py-1.5 rounded-2xl bg-rose-950/95 border-2 border-rose-400 shadow-xl flex items-center gap-1.5"
                    >
                      <span className="text-lg">{e.icon}</span>
                      <span className="font-roman text-xs font-black text-rose-100">{e.label}</span>
                    </div>
                  ))}
              </div>
              <div className="flex justify-end gap-1.5">
                {floatingEmotes
                  .filter((e) => !e.fromOpp)
                  .map((e) => (
                    <div
                      key={e.id}
                      className="emote-pop px-3 py-1.5 rounded-2xl bg-sky-950/95 border-2 border-amber-400 shadow-xl flex items-center gap-1.5"
                    >
                      <span className="text-lg">{e.icon}</span>
                      <span className="font-roman text-xs font-black text-amber-100">{e.label}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          {/* Right Desktop Wing: Selected Face Card Live Dossier */}
          <aside className="hidden xl:flex flex-col justify-between w-64 h-[86%] max-h-[600px] imperial-panel rounded-2xl p-4 space-y-3">
            {selectedDef ? (
              <div className="space-y-3">
                <div className="text-[10px] uppercase tracking-[0.2em] text-amber-400 font-extrabold">
                  Selected Face Card
                </div>
                <div className="w-36 mx-auto rounded-xl overflow-hidden border-2 border-amber-400/75 shadow-xl bg-[#120906]">
                  <CardPortrait cardId={selectedDef.id} className="w-full h-auto block" />
                </div>
                <div className="text-center">
                  <div className="font-roman text-lg font-black text-amber-100 leading-tight">
                    {selectedDef.name}
                  </div>
                  <div className="text-[11px] italic text-amber-300/75">
                    {selectedDef.latinTitle} · {selectedDef.cost} Aureus
                  </div>
                </div>
                <p className="text-[11px] text-amber-100/80 leading-relaxed text-center">
                  {selectedDef.description}
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {selectedDef.hp > 0 && (
                    <div className="rounded-lg bg-black/40 border border-amber-500/20 px-2.5 py-1.5">
                      <div className="text-[9px] uppercase text-amber-200/60">HP</div>
                      <div className="font-mono-num font-bold text-emerald-300">{selectedDef.hp}</div>
                    </div>
                  )}
                  <div className="rounded-lg bg-black/40 border border-amber-500/20 px-2.5 py-1.5">
                    <div className="text-[9px] uppercase text-amber-200/60">Damage</div>
                    <div className="font-mono-num font-bold text-rose-300">{selectedDef.dmg}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-amber-200/60">Select a Face Card below to inspect &amp; deploy.</div>
            )}

            <div className="rounded-xl bg-black/40 border border-amber-500/25 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-amber-300/75 font-bold">
                Deploy Readiness
              </div>
              <div
                className={`font-roman text-xs font-black mt-0.5 ${
                  canAffordSelected ? 'text-emerald-300' : 'text-amber-400'
                }`}
              >
                {canAffordSelected ? 'READY — CLICK ARENA!' : 'RECHARGING AUREUS…'}
              </div>
            </div>
          </aside>

          {/* Emote Tray Popup */}
          {emoteMenuOpen && (
            <div className="absolute top-2 right-3 sm:right-1/2 sm:translate-x-[230px] z-30 imperial-panel rounded-xl p-2 grid grid-cols-2 gap-1.5 w-52 shadow-2xl">
              {EMOTES.map((em) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => sendEmote(em.id)}
                  className="px-2 py-1.5 rounded-lg bg-black/45 hover:bg-amber-900/60 border border-amber-500/25 text-left flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{em.icon}</span>
                  <span className="text-[10px] font-bold text-amber-100 truncate">{em.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Bottom Dock: 10-Elixir Bar + 4-Card Hand + Next Card */}
        <footer className="w-full max-w-[520px] imperial-panel rounded-2xl px-2.5 pt-2 pb-2 shrink-0 space-y-2">
          {/* 10 Aureus Elixir Bar */}
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-fuchsia-400 via-purple-600 to-indigo-800 border-2 border-fuchsia-200 flex items-center justify-center font-mono-num text-xs font-black text-white shadow-md shrink-0">
              {Math.floor(snapshot.elixir)}
            </div>
            <div className="relative flex-1 h-4 rounded-full bg-black/70 border border-fuchsia-400/40 overflow-hidden">
              <div
                className="h-full elixir-shimmer transition-[width] duration-75"
                style={{ width: `${Math.min(100, (snapshot.elixir / MAX_ELIXIR) * 100)}%` }}
              />
              {/* 10 Segment Ticks */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-10">
                {Array.from({ length: 10 }).map((_, idx) => (
                  <div key={idx} className="border-r border-black/45 last:border-r-0" />
                ))}
              </div>
            </div>
            <span className="font-mono-num text-[10px] font-bold text-fuchsia-200 w-10 text-right shrink-0">
              {snapshot.elixir.toFixed(1)}/10
            </span>
          </div>

          {/* 4-Card Hand + Next Preview */}
          <div className="flex items-end justify-between gap-1.5">
            <div className="flex items-end justify-center gap-1.5 sm:gap-2 flex-1">
              {snapshot.hand.map((cid, idx) => (
                <RomanFaceCard
                  key={`${cid}-${idx}`}
                  cardId={cid}
                  compact
                  level={profile.collection[cid]?.level ?? 1}
                  elixirAvailable={snapshot.elixir}
                  selected={selectedSlot === idx}
                  hotkey={String(idx + 1)}
                  onClick={() => setSelectedSlot(idx)}
                  onDragStart={(e) => {
                    setSelectedSlot(idx);
                    e.dataTransfer.setData('text/plain', String(idx));
                  }}
                />
              ))}
            </div>

            {/* Next Card Mini Preview */}
            <div className="w-12 sm:w-14 shrink-0 flex flex-col items-center gap-0.5 pl-1 border-l border-amber-500/25">
              <span className="text-[9px] uppercase tracking-wider font-bold text-amber-300/75">
                Next
              </span>
              <div className="w-11 sm:w-12 rounded-lg overflow-hidden border border-amber-500/45 bg-[#120906]">
                <CardPortrait cardId={snapshot.nextCard} className="w-full h-auto block" />
              </div>
              <span className="font-mono-num text-[9px] font-bold text-fuchsia-300">
                {CARD_BY_ID[snapshot.nextCard]?.cost ?? 0}⚡
              </span>
            </div>
          </div>
        </footer>

        {/* Match Results 3-Crown Modal */}
        {summary && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="imperial-panel rounded-3xl max-w-md w-full p-6 text-center space-y-5 border-2 border-amber-400/70">
              <div className="text-xs uppercase tracking-[0.25em] font-black text-amber-400">
                {summary.mode === 'pvp' ? 'Rust Multiplayer Duel Complete' : 'Colosseum Skirmish Complete'}
              </div>
              <h2
                className={`font-roman text-3xl font-black tracking-wide ${
                  summary.won === true
                    ? 'text-yellow-300'
                    : summary.won === false
                      ? 'text-rose-400'
                      : 'text-amber-200'
                }`}
              >
                {summary.won === true ? 'VICTORIA ROMA!' : summary.won === false ? 'DEFEAT' : 'HONORABLE DRAW'}
              </h2>

              {/* 3-Crown Score Row */}
              <div className="flex items-center justify-center gap-6 py-2">
                <div>
                  <div className="text-xs text-sky-300 font-bold mb-1">Your Crowns</div>
                  <div className="flex items-center justify-center gap-1 text-2xl">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={i < summary.myCrowns ? 'crown-drop opacity-100' : 'opacity-20 grayscale'}
                      >
                        👑
                      </span>
                    ))}
                  </div>
                </div>
                <div className="font-roman text-xl font-black text-amber-400">VS</div>
                <div>
                  <div className="text-xs text-rose-300 font-bold mb-1">{summary.oppName}</div>
                  <div className="flex items-center justify-center gap-1 text-2xl">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={i < summary.oppCrowns ? 'crown-drop opacity-100' : 'opacity-20 grayscale'}
                      >
                        👑
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {summary.reason && (
                <p className="text-xs text-amber-200/75">Outcome: {summary.reason}</p>
              )}

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl bg-black/45 border border-amber-500/30 p-2.5">
                  <div className="text-amber-200/60 text-[10px]">Trophies</div>
                  <div
                    className={`font-mono-num text-base font-black ${
                      summary.trophyDelta >= 0 ? 'text-emerald-300' : 'text-rose-400'
                    }`}
                  >
                    {summary.trophyDelta >= 0 ? `+${summary.trophyDelta}` : summary.trophyDelta}
                  </div>
                </div>
                <div className="rounded-xl bg-black/45 border border-amber-500/30 p-2.5">
                  <div className="text-amber-200/60 text-[10px]">Denarii</div>
                  <div className="font-mono-num text-base font-black text-yellow-300">
                    +{summary.goldEarned} 🪙
                  </div>
                </div>
                <div className="rounded-xl bg-black/45 border border-amber-500/30 p-2.5">
                  <div className="text-amber-200/60 text-[10px]">Spoils</div>
                  <div className="font-mono-num text-base font-black text-amber-200">
                    {summary.chestEarned ? '+1 🧰' : '—'}
                  </div>
                </div>
              </div>

              <div className="flex gap-2.5 pt-1">
                {summary.mode === 'solo' && (
                  <button
                    type="button"
                    onClick={() => startSoloBattle(soloDiff)}
                    className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-green-400 text-[#052e16] font-black text-sm cursor-pointer hover:brightness-110"
                  >
                    Rematch
                  </button>
                )}
                <button
                  type="button"
                  onClick={leaveBattle}
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-[#1b0f07] font-black text-sm cursor-pointer hover:brightness-110"
                >
                  Return to Forum
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ========================== ROMAN FORUM LOBBY VIEW ==========================
  return (
    <div className="min-h-dvh flex flex-col">
      {/* Imperial Header */}
      <header className="sticky top-0 z-30 bg-[#1a0e09]/92 backdrop-blur-md border-b border-amber-600/35">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <a
              href="../index.html"
              className="px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-amber-500/30 text-xs font-bold text-amber-200 transition"
            >
              ← Studio
            </a>
            <div>
              <h1 className="font-roman text-base sm:text-xl font-black tracking-wider bg-gradient-to-r from-yellow-200 via-amber-400 to-yellow-200 bg-clip-text text-transparent">
                IMPERIUM ROYALE
              </h1>
              <div className="text-[10px] uppercase tracking-[0.2em] text-amber-300/70 hidden sm:block">
                Clash of Rome · Single-Player &amp; Rust PvP
              </div>
            </div>
          </div>

          {/* Player Resources Strip */}
          <div className="flex items-center gap-2 text-xs">
            <div className="px-2.5 py-1 rounded-xl bg-black/45 border border-amber-500/35 flex items-center gap-1.5">
              <span>{rank.badge}</span>
              <span className="hidden md:inline font-bold text-amber-200">{rank.title}</span>
              <span className="font-mono-num font-black text-yellow-300">🏆 {profile.trophies}</span>
            </div>
            <div className="px-2.5 py-1 rounded-xl bg-black/45 border border-amber-500/35 font-mono-num font-black text-amber-300">
              🪙 {profile.gold}
            </div>
            <button
              type="button"
              onClick={handleOpenChest}
              disabled={profile.chestsReady <= 0}
              className={`px-2.5 py-1 rounded-xl font-black text-xs transition cursor-pointer ${
                profile.chestsReady > 0
                  ? 'bg-gradient-to-r from-amber-500 to-yellow-400 text-[#1b0f07] animate-pulse shadow-md'
                  : 'bg-black/40 border border-white/10 text-amber-200/40 cursor-not-allowed'
              }`}
            >
              🧰 {profile.chestsReady}
            </button>
            <button
              type="button"
              onClick={() => setProfile((p) => ({ ...p, muted: !p.muted }))}
              title={profile.muted ? 'Unmute Roman Audio' : 'Mute Audio'}
              className="w-8 h-8 rounded-xl bg-black/45 border border-amber-500/30 hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              {profile.muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="max-w-6xl mx-auto px-3 sm:px-6 pb-2 flex gap-1.5 overflow-x-auto">
          {(
            [
              ['arena', '⚔️ Battle Arena'],
              ['deck', '🃏 Face Cards & Deck'],
              ['multiplayer', `🌐 Rust PvP${netStatus !== 'disconnected' ? ' ●' : ''}`],
              ['ranks', '🏆 Trophy Road'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer ${
                tab === id
                  ? 'bg-amber-400 text-[#1a0d06] shadow'
                  : 'bg-black/45 text-amber-200/85 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Page View */}
      <main className="flex-1 pb-8">
        {tab === 'arena' && (
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 space-y-6">
            {/* Hero Colosseum Banner */}
            <section className="imperial-panel rounded-3xl p-5 sm:p-7 relative overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-7 space-y-3">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-[11px] font-bold text-amber-300">
                    <span>🏛️ COLOSSEUM SEASON I</span>
                    <span>•</span>
                    <span>16 ILLUSTRATED ROMAN FACE CARDS</span>
                  </div>
                  <h2 className="font-roman text-2xl sm:text-4xl font-black text-amber-100 leading-tight">
                    Command the Legions.
                    <br />
                    <span className="bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">
                      Shatter the Emperor&apos;s Citadel.
                    </span>
                  </h2>
                  <p className="text-sm text-amber-100/80 max-w-xl leading-relaxed">
                    Deploy Julius Caesar, War Elephants, Equites Chariots, Aquila Eagles, and Greek Fire across the twin bridges of the Tiber River. Battle tactical Roman AI Legates solo or duel players live on our authoritative Rust WebSocket backend.
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => startSoloBattle('tribune')}
                      className="px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-[#1b0f07] font-roman font-black text-sm tracking-wide shadow-[0_6px_28px_rgba(245,158,11,0.45)] hover:brightness-110 transition cursor-pointer"
                    >
                      ⚔️ Quick Solo Battle
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('multiplayer')}
                      className="px-5 py-3 rounded-2xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg transition cursor-pointer"
                    >
                      🌐 Rust 1v1 Multiplayer
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('deck')}
                      className="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-amber-400/35 text-amber-100 font-bold text-sm transition cursor-pointer"
                    >
                      🃏 Edit Deck (8)
                    </button>
                  </div>
                </div>

                {/* Active Deck Portrait Fan Preview */}
                <div className="lg:col-span-5">
                  <div className="rounded-2xl bg-black/40 border border-amber-500/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-roman font-bold text-amber-200">
                        Your Active 8-Card Deck
                      </span>
                      <span className="font-mono-num text-emerald-300 font-bold">
                        {profile.wins}W · {profile.losses}L · 👑 {profile.crowns}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {profile.deck.map((cid) => (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => setTab('deck')}
                          className="rounded-lg overflow-hidden border border-amber-400/50 hover:scale-105 transition bg-[#120906] cursor-pointer"
                          title={CARD_BY_ID[cid]?.name}
                        >
                          <CardPortrait cardId={cid} className="w-full h-auto block" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Single-Player Roman AI Legates */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-roman text-lg font-extrabold text-amber-200">
                  Single-Player Roman Campaign
                </h3>
                <span className="text-xs text-amber-200/65">
                  Earn 🏆 Trophies, 🪙 Denarii &amp; 🧰 Spoils Chests
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(['recruit', 'tribune', 'imperator'] as AiDifficulty[]).map((diff) => {
                  const cfg = AI_OPPONENTS[diff];
                  const accent =
                    diff === 'imperator'
                      ? 'from-yellow-400 to-amber-600'
                      : diff === 'tribune'
                        ? 'from-purple-500 to-fuchsia-600'
                        : 'from-sky-400 to-blue-600';
                  return (
                    <div
                      key={diff}
                      className="imperial-panel rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-amber-400/65 transition"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] uppercase tracking-wider font-extrabold text-amber-300">
                            {cfg.title}
                          </span>
                          <span className="font-mono-num text-xs font-bold text-yellow-300">
                            +{cfg.trophiesReward} 🏆
                          </span>
                        </div>
                        <h4 className="font-roman text-xl font-black text-amber-50">{cfg.name}</h4>
                        <p className="text-xs text-amber-100/75 leading-relaxed">{cfg.desc}</p>
                        <div className="flex items-center gap-1 pt-1">
                          {cfg.deck.slice(0, 4).map((cid) => (
                            <div
                              key={cid}
                              className="w-9 rounded-md overflow-hidden border border-amber-500/40 bg-black"
                            >
                              <CardPortrait cardId={cid} className="w-full h-auto block" />
                            </div>
                          ))}
                          <span className="text-[10px] text-amber-300/70 ml-1">+4 cards</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => startSoloBattle(diff)}
                        className={`w-full py-2.5 rounded-xl bg-gradient-to-r ${accent} text-slate-950 font-black text-xs uppercase tracking-wider hover:brightness-110 transition shadow-md cursor-pointer`}
                      >
                        Battle · +{cfg.goldReward} 🪙
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {tab === 'deck' && (
          <DeckBuilderView
            profile={profile}
            onSwapDeckCard={handleSwapDeckCard}
            onUpgradeCard={handleUpgradeCard}
            onOpenChest={handleOpenChest}
          />
        )}

        {tab === 'multiplayer' && (
          <MultiplayerLobby
            profile={profile}
            serverUrl={profile.serverUrl}
            netStatus={netStatus}
            netDetail={netDetail}
            netError={netError}
            onlineCount={onlineCount}
            pingMs={pingMs}
            roomCode={roomCode}
            leaderboard={leaderboard}
            onServerUrlChange={(url) => setProfile((p) => ({ ...p, serverUrl: url }))}
            onPlayerNameChange={(name) => setProfile((p) => ({ ...p, name }))}
            onConnect={() => clientRef.current?.connect(profile.serverUrl)}
            onDisconnect={() => clientRef.current?.disconnect()}
            onQuickMatch={() => clientRef.current?.queueMatch(profile.name || 'Legate', profile.deck)}
            onCancelQueue={() => clientRef.current?.cancelQueue()}
            onCreateRoom={() => clientRef.current?.createRoom(profile.name || 'Legate', profile.deck)}
            onJoinRoom={(code) => clientRef.current?.joinRoom(code, profile.name || 'Legate', profile.deck)}
          />
        )}

        {tab === 'ranks' && (
          <div className="max-w-4xl mx-auto px-3 sm:px-6 py-5 space-y-4">
            <div className="imperial-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-roman text-xl font-black text-amber-200">
                  Imperial Trophy Road
                </h2>
                <p className="text-xs text-amber-100/70">
                  Rise from a humble Legionary to Caesar Imperator across Single-Player and Rust PvP matches.
                </p>
              </div>
              <div className="px-4 py-2 rounded-xl bg-black/45 border border-amber-400/45 text-center">
                <div className="text-[10px] uppercase text-amber-300">Current Standing</div>
                <div className="font-roman text-lg font-black text-yellow-300">
                  {rank.badge} {rank.title} · {profile.trophies} 🏆
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ROMAN_RANKS.map((r) => {
                const unlocked = profile.trophies >= r.min;
                return (
                  <div
                    key={r.title}
                    className={`rounded-2xl p-4 border flex items-center justify-between ${
                      unlocked
                        ? 'imperial-panel border-amber-400/60'
                        : 'bg-black/30 border-white/10 opacity-65'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{r.badge}</span>
                      <div>
                        <div className="font-roman font-black text-amber-100">{r.title}</div>
                        <div className="font-mono-num text-xs text-amber-300/75">
                          {r.min}+ Trophies
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase ${
                        unlocked
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-white/5 text-amber-200/40'
                      }`}
                    >
                      {unlocked ? 'Achieved' : 'Locked'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Roman Spoils Chest Modal */}
      {chestModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="imperial-panel rounded-3xl max-w-md w-full p-6 text-center space-y-5 border-2 border-yellow-400/75">
            <div className="text-4xl">🧰✨</div>
            <div>
              <h3 className="font-roman text-2xl font-black text-yellow-300">
                Roman Spoils Chest!
              </h3>
              <p className="text-xs text-amber-100/75 mt-1">
                Loot claimed from the Colosseum treasury:
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 font-mono-num text-lg font-black text-yellow-300">
              +{chestModal.gold} Denarii Gold 🪙
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {chestModal.cards.map((item) => {
                const def = CARD_BY_ID[item.cardId];
                return (
                  <div
                    key={item.cardId}
                    className="rounded-xl bg-black/45 border border-amber-400/45 p-2 space-y-1"
                  >
                    <div className="rounded-lg overflow-hidden">
                      <CardPortrait cardId={item.cardId} className="w-full h-auto block" />
                    </div>
                    <div className="font-roman text-[11px] font-bold text-amber-100 truncate">
                      {def?.name}
                    </div>
                    <div className="font-mono-num text-xs font-black text-emerald-300">
                      +{item.amount} Cards
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setChestModal(null)}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-[#1b0f07] font-black text-sm cursor-pointer hover:brightness-110"
            >
              Claim Spoils
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
