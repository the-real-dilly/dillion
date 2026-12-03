import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { BattleCanvas } from './components/BattleCanvas';
import { CardPortrait } from './components/CardPortrait';
import { DeckBuilderView } from './components/DeckBuilderView';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { RomanFaceCard } from './components/RomanFaceCard';
import {
  AI_OPPONENTS,
  ARENAS,
  ARENA_BY_ID,
  CARD_BY_ID,
  EMOTES,
  ROMAN_CARDS,
  ROMAN_RANKS,
  bestUnlockedArena,
  cardCopiesNeeded,
  cardUpgradeCost,
  getRomanRank,
} from './data/cards';
import { ArenaPreview } from './components/ArenaPreview';
import { cinema, INTRO_SWEEP } from './render/cinema';
import { atmosphereFor, type Atmosphere } from './render/atmosphere';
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
  ArenaId,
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

interface BattleBanner {
  id: number;
  text: string;
  sub: string;
  color: string;
}

interface FlyCard {
  id: number;
  cardId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
}

const prefersReducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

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
  const [banner, setBanner] = useState<BattleBanner | null>(null);
  const bannerPhaseRef = useRef<string>('');
  const [introOn, setIntroOn] = useState(false);
  const [outroPlaying, setOutroPlaying] = useState(false);
  const [rainRoll, setRainRoll] = useState(1);
  const [flyCards, setFlyCards] = useState<FlyCard[]>([]);
  const outroStartedRef = useRef(false);
  const forfeitRef = useRef(false);
  const outroTimerRef = useRef<number | null>(null);
  const soundFxSeenRef = useRef<Set<number>>(new Set());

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

  /** Reset the cinematic director, weather and ambience for a new battle. */
  const beginCinematic = useCallback((mode: 'solo' | 'pvp') => {
    const p = profileRef.current;
    const enabled = p.cinematics !== false;
    const reduced = prefersReducedMotion();
    const intro = !enabled ? 0 : reduced ? 1.8 : mode === 'pvp' ? 3.0 : INTRO_SWEEP + 0.2;
    cinema.reset({ enabled, reduced, intro });
    setRainRoll(Math.random());
    outroStartedRef.current = false;
    forfeitRef.current = false;
    if (outroTimerRef.current !== null) window.clearTimeout(outroTimerRef.current);
    setOutroPlaying(false);
    setFlyCards([]);
    bannerPhaseRef.current = '';
    setBanner(null);
    setIntroOn(intro > 0);
    soundEngine.stopDrums();
    if (intro > 0) {
      soundEngine.playCrowdRoar(1);
      if (!reduced) soundEngine.playWhoosh(true);
    } else {
      soundEngine.playHorn();
    }
  }, []);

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
        beginCinematic('pvp');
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
      onAbility: () => {
        /* sound plays from the Testudo effect in the snapshot */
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
  }, [applyMatchResult, pushEmoteBubble, beginCinematic]);

  // Single-Player Local Simulation Loop (60Hz RAF)
  useEffect(() => {
    if (battleMode !== 'solo') return;
    let raf = 0;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const eng = soloEngineRef.current;
      frame++;
      if (frame % 20 === 0) soundEngine.setCrowd(cinema.excitement);
      if (eng && !cinema.introActive()) {
        // Slow motion on big beats (towers falling, colossus landing, the final blow)
        eng.step(dt * cinema.simScale());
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
    beginCinematic('solo');
  }, [beginCinematic]);

  const launchFlyCard = useCallback((slot: number, cardId: string | undefined, cx?: number, cy?: number) => {
    if (!cardId || cx === undefined || cy === undefined || prefersReducedMotion()) return;
    const el = document.querySelector(`[data-hand-slot="${slot}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const id = Date.now() + Math.random();
    const fly: FlyCard = { id, cardId, x: r.left, y: r.top, w: r.width, h: r.height, dx: cx - (r.left + r.width / 2), dy: cy - (r.top + r.height / 2) };
    setFlyCards((prev) => [...prev.slice(-3), fly]);
    window.setTimeout(() => setFlyCards((prev) => prev.filter((f) => f.id !== id)), 520);
  }, []);

  const deploySlotAt = useCallback((slot: number, x: number, y: number, cx?: number, cy?: number) => {
    if (battleModeRef.current === 'solo' && soloEngineRef.current) {
      if (cinema.introActive()) return;
      const cardId = soloEngineRef.current.snapshot().hand[slot];
      const def = soloEngineRef.current.playCard(0, slot, x, y);
      if (def) {
        launchFlyCard(slot, cardId, cx, cy);
        if (def.kind === 'spell') {
          soundEngine.playSpell(def.id === 'jupiters_bolt' ? 'lightning' : def.id);
        } else {
          soundEngine.playDeploy(def.rarity === 'legendary');
        }
        setSnapshot(soloEngineRef.current.snapshot());
      }
    } else if (battleModeRef.current === 'pvp' && clientRef.current?.isOpen()) {
      const s = snapRef.current;
      const cardId = s?.hand[slot];
      const def = cardId ? CARD_BY_ID[cardId] : undefined;
      if (s && def && s.elixir + 0.001 >= def.cost) launchFlyCard(slot, cardId, cx, cy);
      clientRef.current.playCard(slot, Number(x.toFixed(2)), Number(y.toFixed(2)));
    }
  }, [launchFlyCard]);

  const activateAbility = useCallback(() => {
    if (battleModeRef.current === 'solo' && soloEngineRef.current) {
      if (soloEngineRef.current.activateAbility(0)) setSnapshot(soloEngineRef.current.snapshot());
    } else if (battleModeRef.current === 'pvp') {
      clientRef.current?.activateAbility();
    }
  }, []);

  // Announcer banners (battle start, 2x Aureus, sudden death) & effect-driven sounds
  useEffect(() => {
    if (!snapshot || battleMode === 'none') {
      bannerPhaseRef.current = '';
      return;
    }
    const phase = snapshot.finished ? 'end' : snapshot.overtime ? 'ot' : snapshot.elixirMult >= 2 ? 'x2' : 'start';
    if (phase !== bannerPhaseRef.current && !introOn) {
      const prev = bannerPhaseRef.current;
      bannerPhaseRef.current = phase;
      const id = Date.now();
      if (phase === 'start' && (prev === '' || prev === 'end')) {
        setBanner({ id, text: 'AD ARMA!', sub: 'Battle begins', color: '#fde68a' });
      } else if (phase === 'x2') {
        setBanner({ id, text: '2× AUREUS', sub: 'Final minute — Aureus flows twice as fast', color: '#f0abfc' });
        soundEngine.playAlert(false);
        soundEngine.startDrums(false);
      } else if (phase === 'ot') {
        setBanner({ id, text: 'SUDDEN DEATH', sub: 'Overtime · 3× Aureus · next crown wins', color: '#fca5a5' });
        soundEngine.playAlert(true);
        soundEngine.startDrums(true);
      } else if (phase === 'end') {
        soundEngine.stopDrums();
      }
    }
    const seen = soundFxSeenRef.current;
    for (const e of snapshot.effects) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      if (e.kind === 'colossus_quake') soundEngine.playQuake();
      else if (e.kind === 'evolve') soundEngine.playEvolve();
      else if (e.kind === 'testudo') soundEngine.playAbility();
      else if (e.kind === 'tower_fall') {
        const king = snapshot.towers.some((tw) => tw.king && tw.hp <= 0 && Math.hypot(tw.x - e.x, tw.y - e.y) < 0.5);
        soundEngine.playExplosion(true);
        soundEngine.playCrowdRoar(king ? 1.5 : 1.1);
      } else if (e.kind === 'greek_fire_hit') soundEngine.playExplosion(false);
    }
    if (seen.size > 2000) soundFxSeenRef.current = new Set(snapshot.effects.map((e) => e.id));
  }, [snapshot, battleMode, introOn]);

  // Intro: wait for the sweep (or a skip), then sound the horn and start the banners
  useEffect(() => {
    if (!introOn) return;
    const h = window.setInterval(() => {
      if (!cinema.introActive()) {
        setIntroOn(false);
        soundEngine.playHorn();
      }
    }, 80);
    return () => window.clearInterval(h);
  }, [introOn]);

  const skipIntro = useCallback(() => {
    cinema.skipIntro();
  }, []);

  // Outro: slow-motion push-in and stinger before the result screen
  useEffect(() => {
    if (!snapshot?.finished || battleMode === 'none' || outroStartedRef.current) return;
    outroStartedRef.current = true;
    soundEngine.stopDrums();
    const won = snapshot.winner === null ? null : snapshot.winner === snapshot.side;
    soundEngine.playStinger(forfeitRef.current ? false : won);
    if (forfeitRef.current || profileRef.current.cinematics === false) return;
    setOutroPlaying(true);
    outroTimerRef.current = window.setTimeout(() => setOutroPlaying(false), cinema.reduced ? 2000 : 3800);
  }, [snapshot, battleMode]);

  useEffect(() => {
    if (!banner) return;
    const h = window.setTimeout(() => setBanner((b) => (b && b.id === banner.id ? null : b)), 2700);
    return () => window.clearTimeout(h);
  }, [banner]);

  const handleCanvasDeploy = useCallback(
    (x: number, y: number, cx: number, cy: number) => {
      if (selectedSlot === null) return;
      deploySlotAt(selectedSlot, x, y, cx, cy);
    },
    [selectedSlot, deploySlotAt],
  );

  // Hotkeys 1-4 to select cards in hand during battle
  useEffect(() => {
    if (battleMode === 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '1' && e.key <= '4') {
        setSelectedSlot(Number(e.key) - 1);
      } else if (e.key === 'e' || e.key === 'E') {
        activateAbility();
      } else if (e.key === 'Escape') {
        if (cinema.introActive()) cinema.skipIntro();
        else setSelectedSlot(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [battleMode, activateAbility]);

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
    forfeitRef.current = true;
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
    soundEngine.stopAmbience();
    soundEngine.stopDrums();
    if (outroTimerRef.current !== null) window.clearTimeout(outroTimerRef.current);
    setOutroPlaying(false);
    setIntroOn(false);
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
      getSnapshot: () =>
        battleModeRef.current === 'solo' && soloEngineRef.current ? soloEngineRef.current.snapshot() : snapRef.current,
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
      ability: () => activateAbility(),
      skipIntro: () => cinema.skipIntro(),
      cinemaState: () => ({
        intro: cinema.introActive(),
        enabled: cinema.enabled,
        reduced: cinema.reduced,
        zoom: cinema.zoom,
        letterbox: cinema.box,
        timeScale: cinema.simScale(),
        outro: Boolean(cinema.outro),
      }),
      setCinematics: (on: boolean) => setProfile((p) => ({ ...p, cinematics: on })),
      /** Force (or clear) the storm at the Legion Camp for the current/next battle. */
      setRain: (on: boolean) => setRainRoll(on ? 0 : 1),
      /** Test hook: damage a tower by index (0-2 yours, 3-5 enemy; 2/5 = kings). */
      debugDamageTower: (index: number, dmg: number) => soloEngineRef.current?.debugDamageTower(index, dmg),
      /** Test hook: jump the local match clock (e.g. to verify overtime). */
      setClock: (sec: number) => {
        if (soloEngineRef.current) soloEngineRef.current.matchTime = Math.max(0, sec);
      },
      setArena: (id: ArenaId) => setProfile((p) => ({ ...p, arena: id })),
      getRoomCode: () => roomCodeRef.current,
      getNetStatus: () => netStatusRef.current,
    };
    (window as unknown as { RR: typeof api }).RR = api;
  }, [startSoloBattle, deploySlotAt, handleOpenChest, sendEmote, activateAbility]);

  const rank = useMemo(() => getRomanRank(profile.trophies), [profile.trophies]);
  const arenaId: ArenaId = profile.arena ?? bestUnlockedArena(profile.trophies);
  const arenaDef = ARENA_BY_ID[arenaId] ?? ARENAS[0];
  const atmo: Atmosphere = useMemo(() => atmosphereFor(arenaId, rainRoll), [arenaId, rainRoll]);

  // Crowd murmur (and rain) ambience for the whole battle
  useEffect(() => {
    if (battleMode === 'none') return;
    soundEngine.startAmbience({ rain: atmo.rain, night: atmo.night });
    return () => soundEngine.stopAmbience();
  }, [battleMode, atmo.rain, atmo.night]);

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
            <div className="text-[8px] uppercase tracking-[0.2em] font-black text-amber-300/70 leading-none mb-0.5">
              {snapshot.overtime ? 'Overtime' : 'Time Left'}
            </div>
            <div
              className={`hud-timer font-mono-num text-sm sm:text-lg font-black px-3 py-0.5 rounded-lg ${
                snapshot.overtime
                  ? 'text-rose-200 border-rose-400 animate-pulse'
                  : snapshot.elixirMult >= 2
                    ? 'text-fuchsia-200 border-fuchsia-400'
                    : snapshot.remaining <= 10
                      ? 'text-rose-300'
                      : 'text-amber-100'
              }`}
            >
              {formatClock(snapshot.remaining)}
            </div>
            {snapshot.elixirMult > 1 && (
              <span
                className={`text-[9px] font-black uppercase tracking-wider mt-0.5 ${
                  snapshot.overtime ? 'text-rose-300' : 'text-fuchsia-300'
                }`}
              >
                {snapshot.overtime ? '3× · Sudden Death' : '2× Aureus'}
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
                    {arenaDef.name}
                  </div>
                  <div className="font-roman text-base font-black text-amber-100">
                    {battleMode === 'pvp' ? 'Dilly Cloud 1v1' : 'Roman Campaign'}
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
              arena={arenaId}
              atmo={atmo}
              onDeploy={handleCanvasDeploy}
              onDropCard={deploySlotAt}
            />

            {/* Match intro title card */}
            {introOn && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none" data-testid="intro-card">
                <div className="intro-card text-center px-4">
                  <div className="text-[10px] sm:text-xs uppercase tracking-[0.45em] font-black text-amber-300/90">
                    {battleMode === 'pvp' ? 'Dilly Cloud Duel' : 'Imperium Royale'}
                  </div>
                  <div className="intro-arena font-roman text-3xl sm:text-5xl font-black text-amber-50 mt-1">{arenaDef.name}</div>
                  <div className="intro-sub text-[11px] sm:text-sm italic text-amber-200/85 mt-0.5">
                    {atmo.night ? (atmo.rain ? 'Night · Storm over the castra' : 'Night · Torches lit') : atmo.arena === 'forum' ? 'High noon · The Senate watches' : 'Sunset · The crowd roars'}
                  </div>
                  <div className="intro-vs mt-4 flex items-center justify-center gap-3 sm:gap-5">
                    <span className="intro-name intro-name-l font-roman text-base sm:text-xl font-black text-sky-200 truncate max-w-[120px] sm:max-w-[140px]">{myName}</span>
                    <span className="intro-versus font-roman text-xl sm:text-3xl font-black text-yellow-300">VS</span>
                    <span className="intro-name intro-name-r font-roman text-base sm:text-xl font-black text-rose-200 truncate max-w-[120px] sm:max-w-[140px]">{oppName}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={skipIntro}
                  data-testid="skip-intro"
                  className="pointer-events-auto absolute bottom-[11%] right-3 px-3 py-1.5 rounded-lg bg-black/60 border border-amber-400/50 text-[11px] font-black uppercase tracking-wider text-amber-100 hover:bg-black/80 cursor-pointer"
                >
                  Skip ▸▸
                </button>
              </div>
            )}

            {/* Outro title: slow-motion final blow before the result screen */}
            {outroPlaying && snapshot.finished && (() => {
              const won = snapshot.winner === null ? null : snapshot.winner === snapshot.side;
              return (
                <button
                  type="button"
                  onClick={() => setOutroPlaying(false)}
                  className="absolute inset-0 z-20 flex flex-col items-center justify-center cursor-pointer"
                  data-testid="outro-card"
                >
                  <span className={`outro-title font-roman font-black ${won === true ? 'outro-win' : won === false ? 'outro-lose' : 'outro-draw'}`}>
                    {won === true ? 'VICTORIA!' : won === false ? 'DEFEAT' : 'STALEMATE'}
                  </span>
                  <span className="outro-sub mt-2 text-xs sm:text-sm font-bold text-amber-50/90 tracking-wide">
                    {won === true ? 'Rome triumphs — the citadel falls!' : won === false ? 'Clades — the standard falls' : 'Both standards still fly'}
                  </span>
                  <span className="mt-6 text-[10px] uppercase tracking-[0.3em] text-amber-200/60">Tap to continue</span>
                </button>
              );
            })()}

            {banner && (
              <div
                key={banner.id}
                className="battle-banner z-20 text-center"
                style={{ color: banner.color }}
                data-testid="battle-banner"
              >
                <div className="font-roman text-3xl sm:text-5xl font-black">{banner.text}</div>
                <div className="mt-1 text-[11px] sm:text-sm font-bold text-amber-50/90 tracking-wide">{banner.sub}</div>
              </div>
            )}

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
                {selectedDef.evoDescription && (
                  <p className="text-[10px] text-fuchsia-200/90 leading-relaxed text-center">
                    {selectedDef.evoDescription}
                  </p>
                )}
                {selectedDef.abilityDescription && (
                  <p className="text-[10px] text-lime-200/90 leading-relaxed text-center">
                    {selectedDef.abilityName}: {selectedDef.abilityDescription}
                  </p>
                )}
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

        {/* Bottom Dock: Aureus bar + 4-card hand + champion ability + next card */}
        <footer className="w-full max-w-[540px] imperial-panel rounded-2xl px-2.5 pt-2 pb-2 shrink-0 space-y-2">
          <div className="flex items-end justify-between gap-1.5">
            {snapshot.champCd !== undefined && snapshot.champCd >= 0 && (() => {
              const champ = ROMAN_CARDS.find((c) => c.rarity === 'champion');
              const cost = champ?.abilityCost ?? 2;
              const cdMax = champ?.abilityCooldown ?? 15;
              const active = (snapshot.champActive ?? 0) > 0;
              const ready = snapshot.champCd <= 0 && snapshot.elixir + 0.001 >= cost;
              const pct = snapshot.champCd > 0 ? Math.min(1, snapshot.champCd / cdMax) : 0;
              return (
                <button
                  type="button"
                  onClick={activateAbility}
                  title={`${champ?.abilityName ?? 'Ability'} (E) — ${champ?.abilityDescription ?? ''}`}
                  data-testid="ability-button"
                  className={`relative w-12 sm:w-16 shrink-0 self-stretch rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
                    active
                      ? 'bg-yellow-900/70 border-yellow-300'
                      : ready
                        ? 'bg-lime-950/80 border-lime-300 ability-ready'
                        : 'bg-black/50 border-white/15 opacity-80'
                  }`}
                >
                  <span className="text-xl leading-none">🛡️</span>
                  <span className="font-roman text-[8px] font-black uppercase text-lime-100 leading-tight text-center">
                    {active ? 'Active' : 'Testudo'}
                  </span>
                  <span className="font-mono-num text-[9px] font-black text-fuchsia-200">{cost}⚡</span>
                  {pct > 0 && (
                    <span
                      className="pointer-events-none absolute inset-0 rounded-[10px] bg-black/65"
                      style={{ clipPath: `inset(${(1 - pct) * 100}% 0 0 0)` }}
                    />
                  )}
                  {snapshot.champCd > 0 && (
                    <span className="absolute inset-0 flex items-center justify-center font-mono-num text-sm font-black text-white drop-shadow">
                      {Math.ceil(snapshot.champCd)}
                    </span>
                  )}
                </button>
              );
            })()}
            <div className="flex items-end justify-center gap-1.5 sm:gap-2 flex-1">
              {snapshot.hand.map((cid, idx) => {
                const def = CARD_BY_ID[cid];
                const champLocked =
                  def?.rarity === 'champion' && snapshot.champCd !== undefined && snapshot.champCd >= 0;
                return (
                  <div key={`${cid}-${idx}`} data-hand-slot={idx} className="hand-slot">
                  <RomanFaceCard
                    cardId={cid}
                    compact
                    level={profile.collection[cid]?.level ?? 1}
                    elixirAvailable={snapshot.elixir}
                    selected={selectedSlot === idx}
                    hotkey={String(idx + 1)}
                    evoCharge={snapshot.evo?.[idx] ?? 0}
                    evoNeed={snapshot.evoNeed?.[idx] ?? 0}
                    lockedLabel={champLocked ? 'On the field' : undefined}
                    onClick={() => setSelectedSlot(idx)}
                    onDragStart={(e) => {
                      setSelectedSlot(idx);
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                  />
                  </div>
                );
              })}
            </div>

            {/* Next Card Mini Preview */}
            <div className="w-10 sm:w-14 shrink-0 flex flex-col items-center gap-0.5 pl-1 border-l border-amber-500/25">
              <span className="text-[9px] uppercase tracking-wider font-bold text-amber-300/75">
                Next
              </span>
              <div className="w-9 sm:w-12 rounded-lg overflow-hidden border border-amber-500/45 bg-[#120906]">
                <CardPortrait cardId={snapshot.nextCard} className="w-full h-auto block" />
              </div>
              <span className="font-mono-num text-[9px] font-bold text-fuchsia-300">
                {CARD_BY_ID[snapshot.nextCard]?.cost ?? 0}⚡
              </span>
            </div>
          </div>

          {/* 10-pip Aureus bar */}
          <div className="flex items-center gap-2">
            <div className="aureus-drop w-8 h-8 rounded-full border-2 border-fuchsia-200 flex items-center justify-center font-mono-num text-sm font-black text-white shrink-0">
              {Math.floor(snapshot.elixir)}
            </div>
            <div className="aureus-bar relative flex-1 h-5 rounded-full border border-fuchsia-400/50 overflow-hidden">
              <div
                className="h-full elixir-shimmer transition-[width] duration-75"
                style={{ width: `${Math.min(100, (snapshot.elixir / MAX_ELIXIR) * 100)}%` }}
              />
              <div className="pointer-events-none absolute inset-0 grid grid-cols-10">
                {Array.from({ length: 10 }).map((_, idx) => (
                  <div key={idx} className="border-r border-black/50 last:border-r-0 flex items-center justify-center">
                    <span className="font-mono-num text-[8px] font-black text-white/45">{idx + 1}</span>
                  </div>
                ))}
              </div>
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-white/10 rounded-t-full" />
            </div>
            <span className="font-mono-num text-[10px] font-bold text-fuchsia-200 w-12 text-right shrink-0">
              {snapshot.elixirMult > 1 ? `${snapshot.elixirMult}× ` : ''}
              {snapshot.elixir.toFixed(1)}
            </span>
          </div>
        </footer>

        {/* Flying cards: hand -> drop point */}
        {flyCards.map((f) => (
          <div
            key={f.id}
            className="card-fly pointer-events-none fixed z-40 rounded-xl overflow-hidden border-2 border-amber-300 shadow-2xl bg-[#120906]"
            style={{ left: f.x, top: f.y, width: f.w, height: f.h, ['--dx' as string]: `${f.dx}px`, ['--dy' as string]: `${f.dy}px` } as React.CSSProperties}
          >
            <CardPortrait cardId={f.cardId} className="w-full h-full block" />
          </div>
        ))}

        {/* Match Results 3-Crown Modal */}
        {summary && !outroPlaying && !(snapshot.finished && !outroStartedRef.current && profile.cinematics !== false && !forfeitRef.current) && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden" data-testid="result-screen">
            <div
              className={`pointer-events-none absolute left-1/2 top-1/2 w-[160vmax] h-[160vmax] -translate-x-1/2 -translate-y-1/2 ${
                summary.won === false ? 'defeat-rays' : 'victory-rays'
              }`}
            />
            <div className="result-pop relative imperial-panel rounded-3xl max-w-md w-full p-6 text-center space-y-4 border-2 border-amber-400/70">
              <div className="text-[10px] uppercase tracking-[0.3em] font-black text-amber-400">
                {summary.mode === 'pvp' ? 'Online Multiplayer Duel' : `${arenaDef.name} · Skirmish`}
              </div>
              <div className="relative">
                <div className="text-4xl">{summary.won === true ? '🏆' : summary.won === false ? '🛡️' : '⚖️'}</div>
                <h2
                  className={`font-roman text-4xl font-black tracking-wide drop-shadow-[0_4px_0_rgba(0,0,0,0.6)] ${
                    summary.won === true ? 'text-yellow-300' : summary.won === false ? 'text-rose-400' : 'text-amber-200'
                  }`}
                >
                  {summary.won === true ? 'VICTORIA!' : summary.won === false ? 'DEFEAT' : 'DRAW'}
                </h2>
                <div className="text-xs text-amber-100/75 mt-1">
                  {summary.won === true
                    ? 'The legions march in triumph.'
                    : summary.won === false
                      ? 'Regroup the cohorts and strike again.'
                      : 'Both standards still fly.'}
                </div>
              </div>

              {/* Crown tally */}
              <div className="flex items-center justify-center gap-5 py-1">
                <div>
                  <div className="text-[11px] text-sky-300 font-bold mb-1">You</div>
                  <div className="flex items-center justify-center gap-1 text-3xl">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={i < summary.myCrowns ? `crown-drop crown-slot-${i}` : 'opacity-20 grayscale'}
                      >
                        👑
                      </span>
                    ))}
                  </div>
                </div>
                <div className="font-roman text-xl font-black text-amber-400">VS</div>
                <div>
                  <div className="text-[11px] text-rose-300 font-bold mb-1 truncate max-w-[120px]">{summary.oppName}</div>
                  <div className="flex items-center justify-center gap-1 text-3xl">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={i < summary.oppCrowns ? `crown-drop crown-slot-${i}` : 'opacity-20 grayscale'}
                      >
                        👑
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {summary.reason && <p className="text-xs text-amber-200/75">Outcome: {summary.reason}</p>}

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl bg-black/45 border border-amber-500/30 p-2.5">
                  <div className="text-amber-200/60 text-[10px]">Trophies</div>
                  <div className={`font-mono-num text-base font-black ${summary.trophyDelta >= 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                    {summary.trophyDelta >= 0 ? `+${summary.trophyDelta}` : summary.trophyDelta} 🏆
                  </div>
                </div>
                <div className="rounded-xl bg-black/45 border border-amber-500/30 p-2.5">
                  <div className="text-amber-200/60 text-[10px]">Denarii</div>
                  <div className="font-mono-num text-base font-black text-yellow-300">+{summary.goldEarned} 🪙</div>
                </div>
                <div className="rounded-xl bg-black/45 border border-amber-500/30 p-2.5">
                  <div className="text-amber-200/60 text-[10px]">Spoils</div>
                  <div className={`font-mono-num text-base font-black text-amber-200 ${summary.chestEarned ? 'chest-shake' : ''}`}>
                    {summary.chestEarned ? '+1 🧰' : '—'}
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-amber-200/70">
                Now at <b className="text-yellow-300">{profile.trophies} 🏆</b> · {rank.badge} {rank.title}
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
                Battle for Rome · Single-Player &amp; Online PvP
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
            <button
              type="button"
              onClick={() => setProfile((p) => ({ ...p, cinematics: p.cinematics === false }))}
              title={profile.cinematics === false ? 'Cinematics off — tap to enable intro, camera & slow-mo' : 'Cinematics on — tap to disable'}
              data-testid="cinematics-toggle"
              className={`w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer ${
                profile.cinematics === false ? 'bg-black/45 border-white/15 opacity-60' : 'bg-amber-900/50 border-amber-400/60'
              }`}
            >
              🎬
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="max-w-6xl mx-auto px-3 sm:px-6 pb-2 flex gap-1.5 overflow-x-auto">
          {(
            [
              ['arena', '⚔️ Battle Arena'],
              ['deck', '🃏 Face Cards & Deck'],
              ['multiplayer', `🌐 Online PvP${netStatus !== 'disconnected' ? ' ●' : ''}`],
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
                    <span>🏛️ SEASON II · BRONZE &amp; GLORY</span>
                    <span>•</span>
                    <span>{ROMAN_CARDS.length} ILLUSTRATED ROMAN FACE CARDS</span>
                  </div>
                  <h2 className="font-roman text-2xl sm:text-4xl font-black text-amber-100 leading-tight">
                    Command the Legions.
                    <br />
                    <span className="bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">
                      Shatter the Emperor&apos;s Citadel.
                    </span>
                  </h2>
                  <p className="text-sm text-amber-100/80 max-w-xl leading-relaxed">
                    Drop the towering Bronze Colossus, cycle Evolution slots into gilded war-forms, and raise Legatus Corvinus&apos;s Testudo Wall. Battle tactical Roman AI Legates across three arenas or duel players live on Dilly Cloud.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                    {[
                      ['🗿', 'Mega Colossus', 'Leaps & quakes'],
                      ['✨', 'Evolutions', 'Deck slots 1–2'],
                      ['🛡️', 'Champion', 'Testudo ability'],
                      ['🏟️', '3 Arenas', 'Trophy unlocks'],
                    ].map(([icon, title, sub]) => (
                      <div key={title} className="rounded-xl bg-black/40 border border-amber-500/25 px-2.5 py-2">
                        <div className="text-base leading-none">{icon}</div>
                        <div className="font-roman font-black text-amber-100 mt-1">{title}</div>
                        <div className="text-amber-200/60">{sub}</div>
                      </div>
                    ))}
                  </div>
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
                      🌐 Online 1v1 Multiplayer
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

            {/* Arena selection */}
            <section className="space-y-3" data-testid="arena-picker">
              <div className="flex items-center justify-between">
                <h3 className="font-roman text-lg font-extrabold text-amber-200">Battlegrounds</h3>
                <span className="text-xs text-amber-200/65">Unlock new arenas on the Trophy Road</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {ARENAS.map((a) => {
                  const unlocked = profile.trophies >= a.minTrophies;
                  const active = arenaId === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => setProfile((p) => ({ ...p, arena: a.id }))}
                      className={`relative text-left rounded-2xl overflow-hidden border-2 transition cursor-pointer disabled:cursor-not-allowed ${
                        active ? 'border-yellow-300 shadow-[0_0_24px_rgba(250,204,21,0.45)]' : 'border-amber-500/30 hover:border-amber-400/70'
                      }`}
                    >
                      <div className="flex h-28">
                        <ArenaPreview arena={a.id} className="h-full aspect-[9/16] shrink-0" />
                        <div className="flex-1 p-3 bg-gradient-to-br from-[#2a1a10] to-[#140b07] space-y-1">
                          <div className="text-[10px] uppercase tracking-wider font-black text-amber-400">{a.latin}</div>
                          <div className="font-roman font-black text-amber-50 leading-tight">{a.name}</div>
                          <div className="text-[11px] text-amber-100/70 leading-snug">{a.blurb}</div>
                        </div>
                      </div>
                      {!unlocked && (
                        <div className="absolute inset-0 bg-black/65 flex items-center justify-center">
                          <span className="px-3 py-1 rounded-lg bg-black/80 border border-amber-500/50 font-mono-num text-xs font-black text-amber-200">
                            🔒 {a.minTrophies} 🏆
                          </span>
                        </div>
                      )}
                      {active && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-yellow-400 text-[#1a0d06] text-[10px] font-black uppercase">
                          Selected
                        </span>
                      )}
                    </button>
                  );
                })}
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
            netStatus={netStatus}
            netDetail={netDetail}
            netError={netError}
            onlineCount={onlineCount}
            pingMs={pingMs}
            roomCode={roomCode}
            leaderboard={leaderboard}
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
                  Rise from a humble Legionary to Caesar Imperator across Single-Player and Online PvP matches.
                </p>
              </div>
              <div className="px-4 py-2 rounded-xl bg-black/45 border border-amber-400/45 text-center">
                <div className="text-[10px] uppercase text-amber-300">Current Standing</div>
                <div className="font-roman text-lg font-black text-yellow-300">
                  {rank.badge} {rank.title} · {profile.trophies} 🏆
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {ARENAS.map((a) => {
                const unlocked = profile.trophies >= a.minTrophies;
                return (
                  <div
                    key={a.id}
                    className={`rounded-2xl overflow-hidden border flex ${unlocked ? 'border-amber-400/60' : 'border-white/10 opacity-70'}`}
                  >
                    <ArenaPreview arena={a.id} className="h-24 aspect-[9/16] shrink-0" />
                    <div className="p-3 bg-black/40 flex-1">
                      <div className="font-roman font-black text-amber-100 text-sm">{a.name}</div>
                      <div className="font-mono-num text-xs text-amber-300/75">{a.minTrophies}+ 🏆</div>
                      <div className={`mt-1 text-[10px] font-black uppercase ${unlocked ? 'text-emerald-300' : 'text-amber-200/40'}`}>
                        {unlocked ? 'Arena unlocked' : 'Locked'}
                      </div>
                    </div>
                  </div>
                );
              })}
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
            <div className="text-5xl chest-shake inline-block">🧰</div>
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
              {chestModal.cards.map((item, i) => {
                const def = CARD_BY_ID[item.cardId];
                return (
                  <div
                    key={item.cardId}
                    className="card-reveal rounded-xl bg-black/45 border border-amber-400/45 p-2 space-y-1"
                    style={{ animationDelay: `${0.35 + i * 0.18}s` }}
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
