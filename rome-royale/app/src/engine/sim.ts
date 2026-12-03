import {
  AI_OPPONENTS,
  CARD_BY_ID,
  DEFAULT_DECK,
  EVO_SLOTS,
  ROMAN_CARDS,
  evoMods,
  scaledStat,
} from '../data/cards';
import type {
  AiDifficulty,
  BattleSnapshot,
  CardDef,
  EffectSnap,
  PlayerProfile,
  ProjectileSnap,
  TowerSnap,
  UnitSnap,
} from './types';

export const ARENA_W = 18;
export const ARENA_H = 32;
export const RIVER_Y = 16;
export const LEFT_BRIDGE_X = 3.5;
export const RIGHT_BRIDGE_X = 14.5;
export const REGULATION_SEC = 180;
export const OVERTIME_SEC = 60;
export const MAX_ELIXIR = 10;
export const JUMP_DURATION = 0.8;
export const JUMP_COOLDOWN = 4.0;
export const JUMP_MIN = 3.0;
export const JUMP_MAX = 5.5;
export const SHIELD_ALLY_RADIUS = 3.5;

const PROFILE_KEY = 'imperium_royale_profile_v1';

export function createDefaultProfile(): PlayerProfile {
  const collection: PlayerProfile['collection'] = {};
  for (const c of ROMAN_CARDS) {
    collection[c.id] = { level: 1, copies: 2 };
  }
  const defaultWs =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'ws://127.0.0.1:8085'
      : 'wss://apibuild.dillonmay.com/rome';

  return {
    name: 'Legate',
    trophies: 100,
    gold: 350,
    wins: 0,
    losses: 0,
    crowns: 0,
    chestsReady: 1, // Starter Roman Spoils Chest ready to open!
    deck: [...DEFAULT_DECK],
    collection,
    muted: false,
    serverUrl: defaultWs,
  };
}

export function loadProfile(): PlayerProfile {
  const base = createDefaultProfile();
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const mergedCol = { ...base.collection };
    if (parsed.collection) {
      for (const c of ROMAN_CARDS) {
        if (parsed.collection[c.id]) {
          mergedCol[c.id] = {
            level: Math.max(1, Number(parsed.collection[c.id].level) || 1),
            copies: Math.max(0, Number(parsed.collection[c.id].copies) || 0),
          };
        }
      }
    }
    const validDeck =
      Array.isArray(parsed.deck) &&
      parsed.deck.length === 8 &&
      parsed.deck.every((id) => !!CARD_BY_ID[id])
        ? parsed.deck
        : base.deck;
    const isProd =
      typeof window !== 'undefined' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1';
    const safeServerUrl =
      typeof parsed.serverUrl === 'string' &&
      parsed.serverUrl.trim() &&
      !(isProd && /^ws:\/\/(localhost|127\.0\.0\.1)/i.test(parsed.serverUrl.trim()))
        ? parsed.serverUrl.trim()
        : base.serverUrl;
    return {
      ...base,
      ...parsed,
      serverUrl: safeServerUrl,
      deck: validDeck,
      collection: mergedCol,
    };
  } catch {
    return base;
  }
}

export function saveProfile(p: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export interface ChestReward {
  gold: number;
  cards: { cardId: string; amount: number }[];
}

export function rollRomanChest(): ChestReward {
  const gold = 140 + Math.floor(Math.random() * 140);
  const picks: { cardId: string; amount: number }[] = [];
  const used = new Set<string>();
  for (let i = 0; i < 3; i++) {
    const pool = ROMAN_CARDS.filter((c) => !used.has(c.id));
    const card = pool[Math.floor(Math.random() * pool.length)];
    used.add(card.id);
    const amount =
      card.rarity === 'legendary' || card.rarity === 'champion'
        ? 1
        : card.rarity === 'epic'
          ? 2
          : card.rarity === 'rare'
            ? 3
            : 5;
    picks.push({ cardId: card.id, amount });
  }
  return { gold, cards: picks };
}

interface InternalTower extends TowerSnap {
  range: number;
  dmg: number;
  hitSpeed: number;
  cooldown: number;
}

interface InternalUnit extends UnitSnap {
  cooldown: number;
  chargeDist: number;
  level: number;
  evo: boolean;
  dmgMult: number;
  hsMult: number;
  splash: number;
  heal: number;
  jumpT: number;
  jumpCd: number;
  jsx: number;
  jsy: number;
  jtx: number;
  jty: number;
  shield: number;
  abCd: number;
}

interface InternalProj extends ProjectileSnap {
  sx: number;
  sy: number;
  dur: number;
  dmg: number;
  towerMult: number;
  stunSec: number;
  knockback: number;
  targetUnitId: number | null;
  targetTowerId: number | null;
}

interface HandState {
  name: string;
  elixir: number;
  deck: string[];
  hand: [number, number, number, number];
  queue: number[];
  crowns: number;
  levels: Record<string, number>;
  evoCharge: number[];
}

function makeHand(name: string, deckIn: string[], levels: Record<string, number>): HandState {
  const deck = [...deckIn];
  for (const fb of DEFAULT_DECK) {
    if (deck.length >= 8) break;
    if (!deck.includes(fb)) deck.push(fb);
  }
  const order = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    name,
    elixir: 5,
    deck: deck.slice(0, 8),
    hand: [order[0], order[1], order[2], order[3]],
    queue: [order[4], order[5], order[6], order[7]],
    crowns: 0,
    levels,
    evoCharge: [0, 0, 0, 0, 0, 0, 0, 0],
  };
}

/** Plays needed before the evolved form of the card at deck index `deckIdx` (0 = cannot evolve). */
export function evoNeedFor(deck: string[], deckIdx: number): number {
  if (deckIdx >= EVO_SLOTS) return 0;
  return CARD_BY_ID[deck[deckIdx]]?.evoCycles ?? 0;
}

export function canDeployAt(
  towers: TowerSnap[],
  side: 0 | 1,
  cardId: string,
  x: number,
  y: number,
): boolean {
  const def = CARD_BY_ID[cardId];
  if (!def) return false;
  if (x < 0.5 || x > ARENA_W - 0.5 || y < 0.5 || y > ARENA_H - 0.5) return false;
  if (def.kind === 'spell') return true;

  const enemyLeftDead = (towers[side === 0 ? 3 : 0]?.hp ?? 1) <= 0;
  const enemyRightDead = (towers[side === 0 ? 4 : 1]?.hp ?? 1) <= 0;
  if (side === 0) {
    if (y >= 17.2 && y <= 30.8) return true;
    if (enemyLeftDead && x <= 9.0 && y >= 10.8 && y <= 15.0) return true;
    if (enemyRightDead && x >= 9.0 && y >= 10.8 && y <= 15.0) return true;
    return false;
  }
  if (y >= 1.2 && y <= 14.8) return true;
  if (enemyLeftDead && x <= 9.0 && y >= 17.0 && y <= 21.2) return true;
  if (enemyRightDead && x >= 9.0 && y >= 17.0 && y <= 21.2) return true;
  return false;
}

/**
 * Client-side single-player battle simulation with the tactical Roman AI Legate.
 * Mirrors rome-royale/server/src/sim.rs (the authoritative PvP engine).
 */
export class LocalBattleEngine {
  public matchTime = 0;
  public overtime = false;
  public finished = false;
  public winner: 0 | 1 | null = null;
  public elixirMult = 1;
  private players: [HandState, HandState];
  private towers: InternalTower[];
  private units: InternalUnit[] = [];
  private projectiles: InternalProj[] = [];
  private effects: EffectSnap[] = [];
  private nextId = 100;
  private aiTimer = 1.4;
  private difficulty: AiDifficulty;
  /** True when the most recent successful playCard() spawned an evolved form. */
  public lastEvolved = false;

  constructor(
    playerName: string,
    playerDeck: string[],
    playerLevels: Record<string, number>,
    difficulty: AiDifficulty,
  ) {
    this.difficulty = difficulty;
    const aiCfg = AI_OPPONENTS[difficulty];
    const aiLevel = difficulty === 'imperator' ? 3 : difficulty === 'tribune' ? 2 : 1;
    const aiLevels: Record<string, number> = {};
    for (const c of ROMAN_CARDS) aiLevels[c.id] = aiLevel;

    this.players = [
      makeHand(playerName, playerDeck, playerLevels),
      makeHand(aiCfg.name, aiCfg.deck, aiLevels),
    ];

    this.towers = [
      { id: 0, side: 0, king: false, x: LEFT_BRIDGE_X, y: 25.0, hp: 1600, maxHp: 1600, range: 7.2, dmg: 78, hitSpeed: 0.85, cooldown: 0, active: true, stun: 0 },
      { id: 1, side: 0, king: false, x: RIGHT_BRIDGE_X, y: 25.0, hp: 1600, maxHp: 1600, range: 7.2, dmg: 78, hitSpeed: 0.85, cooldown: 0, active: true, stun: 0 },
      { id: 2, side: 0, king: true, x: 9.0, y: 28.8, hp: 2800, maxHp: 2800, range: 7.5, dmg: 95, hitSpeed: 1.0, cooldown: 0, active: false, stun: 0 },
      { id: 3, side: 1, king: false, x: LEFT_BRIDGE_X, y: 7.0, hp: 1600, maxHp: 1600, range: 7.2, dmg: 78, hitSpeed: 0.85, cooldown: 0, active: true, stun: 0 },
      { id: 4, side: 1, king: false, x: RIGHT_BRIDGE_X, y: 7.0, hp: 1600, maxHp: 1600, range: 7.2, dmg: 78, hitSpeed: 0.85, cooldown: 0, active: true, stun: 0 },
      { id: 5, side: 1, king: true, x: 9.0, y: 3.2, hp: 2800, maxHp: 2800, range: 7.5, dmg: 95, hitSpeed: 1.0, cooldown: 0, active: false, stun: 0 },
    ];
  }

  public playCard(side: 0 | 1, slot: number, x: number, y: number): CardDef | null {
    if (this.finished || slot < 0 || slot >= 4) return null;
    const p = this.players[side];
    const deckIdx = p.hand[slot];
    const cardId = p.deck[deckIdx];
    const def = CARD_BY_ID[cardId];
    if (!def || p.elixir + 0.001 < def.cost) return null;
    if (!canDeployAt(this.towers, side, cardId, x, y)) return null;
    if (def.rarity === 'champion' && this.units.some((u) => u.side === side && u.card === def.id && u.hp > 0)) {
      return null;
    }

    // Evolution cycle: bank normal plays from an Evolution slot until the evolved form is ready.
    const need = evoNeedFor(p.deck, deckIdx);
    let evolved = false;
    if (need > 0) {
      if (p.evoCharge[deckIdx] >= need) {
        evolved = true;
        p.evoCharge[deckIdx] = 0;
      } else {
        p.evoCharge[deckIdx] += 1;
      }
    }
    this.lastEvolved = evolved;
    const mods = evolved ? evoMods(def.id) : evoMods('');

    p.elixir = Math.max(0, p.elixir - def.cost);
    const nextIdx = p.queue.shift()!;
    p.hand[slot] = nextIdx;
    p.queue.push(deckIdx);

    const lvl = p.levels[cardId] || 1;
    const dmg = scaledStat(def.dmg, lvl);
    const hp = Math.round(scaledStat(def.hp, lvl) * mods.hpMult);

    if (def.kind === 'spell') {
      const king = this.towers[side === 0 ? 2 : 5];
      const kind =
        def.id === 'pilum_barrage'
          ? 'pilum'
          : def.id === 'greek_fire'
            ? 'greek_fire'
            : 'lightning';
      this.projectiles.push({
        id: this.nextId++,
        side,
        kind,
        x: king.x,
        y: king.y,
        sx: king.x,
        sy: king.y,
        tx: x,
        ty: y,
        p: 0,
        dur: Math.max(0.1, def.spellDelay),
        r: def.splashRadius,
        dmg,
        towerMult: 0.35,
        stunSec: def.stunSec,
        knockback: def.knockback,
        targetUnitId: null,
        targetTowerId: null,
      });
      return def;
    }

    const offsets: [number, number][] =
      def.count === 1
        ? [[0, 0]]
        : def.count === 2
          ? [[-0.7, 0], [0.7, 0]]
          : def.count === 3
            ? [[0, -0.55], [-0.7, 0.45], [0.7, 0.45]]
            : [
                [-0.9, -0.5],
                [0, -0.65],
                [0.9, -0.5],
                [-0.85, 0.5],
                [0, 0.65],
                [0.85, 0.5],
              ];
    const fwdY = side === 0 ? -1 : 1;
    for (let i = 0; i < def.count; i++) {
      const [ox, oy] = offsets[i % offsets.length];
      this.units.push({
        id: this.nextId++,
        card: def.id,
        side,
        x: Math.max(0.8, Math.min(ARENA_W - 0.8, x + ox)),
        y: Math.max(0.8, Math.min(ARENA_H - 0.8, y + oy)),
        hp,
        maxHp: hp,
        fly: def.flying,
        bld: def.kind === 'building',
        dep: 0.85,
        stun: 0,
        chg: false,
        atk: 0,
        dx: 0,
        dy: fwdY,
        cooldown: 0.25,
        chargeDist: 0,
        level: lvl,
        evo: evolved,
        dmgMult: mods.dmgMult,
        hsMult: mods.hitSpeedMult,
        splash: mods.splash,
        heal: mods.healPerHit,
        jumpT: 0,
        jumpCd: 0,
        jsx: 0,
        jsy: 0,
        jtx: 0,
        jty: 0,
        shield: 0,
        abCd: def.abilityCooldown ? 3 : 0,
      });
    }

    if (evolved) {
      this.effects.push({ id: this.nextId++, kind: 'evolve', x, y, r: 1.8, side, ttl: 0.9 });
    }
    if (def.deployAoeDmg > 0) {
      this.applyAoe(side, x, y, def.deployAoeRadius, scaledStat(def.deployAoeDmg, lvl), 0.4, 0, 1.0);
      this.effects.push({
        id: this.nextId++,
        kind: def.jumpDmg ? 'colossus_quake' : 'caesar_slam',
        x,
        y,
        r: def.deployAoeRadius,
        side,
        ttl: 0.65,
      });
    } else {
      this.effects.push({
        id: this.nextId++,
        kind: 'spawn',
        x,
        y,
        r: 1.4,
        side,
        ttl: 0.45,
      });
    }
    return def;
  }

  /** Activate the side's champion ability (Testudo Wall). Returns true on success. */
  public activateAbility(side: 0 | 1): boolean {
    if (this.finished) return false;
    const p = this.players[side];
    const champ = this.units.find(
      (u) => u.side === side && u.hp > 0 && u.dep <= 0 && !!CARD_BY_ID[u.card]?.abilityCost,
    );
    if (!champ) return false;
    const def = CARD_BY_ID[champ.card];
    const cost = def.abilityCost ?? 0;
    if (champ.abCd > 0 || p.elixir + 0.001 < cost) return false;
    p.elixir = Math.max(0, p.elixir - cost);
    champ.shield = def.abilityDuration ?? 0;
    champ.abCd = def.abilityCooldown ?? 0;
    this.effects.push({ id: this.nextId++, kind: 'testudo', x: champ.x, y: champ.y, r: SHIELD_ALLY_RADIUS, side, ttl: 0.8 });
    return true;
  }

  private shieldMult(target: InternalUnit): number {
    if (target.shield > 0) return 0.25;
    for (const c of this.units) {
      if (c.side === target.side && c.shield > 0 && c.hp > 0 && Math.hypot(c.x - target.x, c.y - target.y) <= SHIELD_ALLY_RADIUS) {
        return 0.5;
      }
    }
    return 1;
  }

  private hitUnit(u: InternalUnit, dmg: number): void {
    u.hp -= dmg * this.shieldMult(u);
  }

  public step(dtIn: number): void {
    if (this.finished) return;
    const dt = Math.min(0.08, Math.max(0, dtIn));
    this.matchTime += dt;

    this.elixirMult = this.overtime ? 3 : this.matchTime >= REGULATION_SEC - 60 ? 2 : 1;
    const aiCfg = AI_OPPONENTS[this.difficulty];
    this.players[0].elixir = Math.min(MAX_ELIXIR, this.players[0].elixir + (dt / 2.8) * this.elixirMult);
    this.players[1].elixir = Math.min(
      MAX_ELIXIR,
      this.players[1].elixir + (dt / 2.8) * this.elixirMult * aiCfg.elixirScale,
    );

    // Smart Tactical Roman AI
    this.aiTimer -= dt;
    if (this.aiTimer <= 0) {
      this.aiTimer = aiCfg.thinkInterval * (0.75 + Math.random() * 0.5);
      this.stepAi();
    }

    for (const e of this.effects) e.ttl -= dt;
    this.effects = this.effects.filter((e) => e.ttl > 0);

    this.stepUnits(dt);
    this.stepTowers(dt);
    this.stepProjectiles(dt);

    this.units = this.units.filter((u) => u.hp > 0);
    this.updateCrowns();
  }

  private stepAi(): void {
    const ai = this.players[1];
    // Champion ability: raise the Testudo when enemies close in.
    const champ = this.units.find((u) => u.side === 1 && u.hp > 0 && u.dep <= 0 && !!CARD_BY_ID[u.card]?.abilityCost);
    if (champ && champ.abCd <= 0 && ai.elixir >= 2) {
      const pressured = this.units.some((u) => u.side === 0 && u.hp > 0 && Math.hypot(u.x - champ.x, u.y - champ.y) < 3.2);
      if (pressured && this.activateAbility(1)) return;
    }
    // Find threats crossing into AI territory (y < 16)
    const blueThreats = this.units.filter((u) => u.side === 0 && u.hp > 0 && u.y < 17.5);
    const affordableSlots = [0, 1, 2, 3]
      .map((slot) => ({ slot, def: CARD_BY_ID[ai.deck[ai.hand[slot]]] }))
      .filter((x) => x.def && ai.elixir >= x.def.cost);
    if (affordableSlots.length === 0) return;

    // 1. Cast spell on clustered enemies or low-HP player tower!
    if (blueThreats.length >= 3) {
      const spell = affordableSlots.find((s) => s.def.kind === 'spell');
      if (spell) {
        const cx = blueThreats.reduce((s, u) => s + u.x, 0) / blueThreats.length;
        const cy = blueThreats.reduce((s, u) => s + u.y, 0) / blueThreats.length;
        this.playCard(1, spell.slot, cx, cy);
        return;
      }
    }

    // 2. Defend incoming threat in its lane
    if (blueThreats.length > 0 && ai.elixir >= 3) {
      const top = blueThreats.sort((a, b) => a.y - b.y)[0];
      const defender =
        affordableSlots.find((s) => s.def.kind === 'building') ||
        affordableSlots.find((s) => s.def.kind === 'troop' && s.def.targetMask !== 'buildings') ||
        affordableSlots[0];
      const deployX = defender.def.kind === 'building' ? 9.0 : Math.max(2.0, Math.min(16.0, top.x));
      const deployY = Math.max(8.0, Math.min(13.8, top.y - 2.6));
      this.playCard(1, defender.slot, deployX, deployY);
      return;
    }

    // 3. Build an offensive push once elixir >= 6 (or >= 4.5 in 2x/3x)
    const pushThreshold = this.elixirMult > 1 ? 4.5 : 6.2;
    if (ai.elixir >= pushThreshold) {
      const tank = affordableSlots.find(
        (s) =>
          s.def.targetMask === 'buildings' ||
          s.def.id === 'julius_caesar' ||
          s.def.id === 'equites_chariot' ||
          s.def.id === 'bronze_colossus' ||
          s.def.id === 'legatus_corvinus',
      );
      const pick = tank || affordableSlots[Math.floor(Math.random() * affordableSlots.length)];
      const laneX = Math.random() < 0.5 ? LEFT_BRIDGE_X : RIGHT_BRIDGE_X;
      const y = pick.def.kind === 'spell' ? 25.0 : pick.def.targetMask === 'buildings' ? 9.5 : 13.5;
      this.playCard(1, pick.slot, laneX + (Math.random() - 0.5) * 1.4, y);
    }
  }

  private stepUnits(dt: number): void {
    const auras = this.units.filter((u) => u.hp > 0 && u.dep <= 0 && u.card === 'julius_caesar');

    for (const u of this.units) {
      const def = CARD_BY_ID[u.card];
      if (!def || u.hp <= 0) continue;
      if (u.atk > 0) u.atk = Math.max(0, u.atk - dt);
      if (u.dep > 0) {
        u.dep = Math.max(0, u.dep - dt);
        continue;
      }
      if (u.shield > 0) u.shield = Math.max(0, u.shield - dt);
      if (u.abCd > 0) u.abCd = Math.max(0, u.abCd - dt);
      // Colossus leap in flight: arc toward the landing point, quake on touchdown.
      if (u.jumpT > 0) {
        u.jumpT = Math.max(0, u.jumpT - dt);
        const jp = 1 - u.jumpT / JUMP_DURATION;
        u.x = u.jsx + (u.jtx - u.jsx) * jp;
        u.y = u.jsy + (u.jty - u.jsy) * jp;
        if (u.jumpT <= 0) {
          const jr = def.jumpRadius ?? 2.4;
          this.applyAoe(u.side, u.x, u.y, jr, scaledStat(def.jumpDmg ?? 0, u.level), 1, 0, 0.6);
          this.effects.push({ id: this.nextId++, kind: 'colossus_quake', x: u.x, y: u.y, r: jr, side: u.side, ttl: 0.7 });
          u.jumpCd = JUMP_COOLDOWN;
          u.cooldown = Math.max(u.cooldown, 0.4);
        }
        continue;
      }
      if (u.jumpCd > 0) u.jumpCd = Math.max(0, u.jumpCd - dt);
      if (u.bld && def.lifetime > 0) {
        u.hp -= (u.maxHp / def.lifetime) * dt;
        if (u.hp <= 0) continue;
      }
      if (u.stun > 0) {
        u.stun = Math.max(0, u.stun - dt);
        u.chg = false;
        u.chargeDist = 0;
        continue;
      }

      const hasHaste = auras.some(
        (a) => a.side === u.side && Math.hypot(a.x - u.x, a.y - u.y) <= 4.0,
      );
      u.cooldown = Math.max(0, u.cooldown - dt * (hasHaste ? 1.25 : 1));

      const sight = Math.max(def.range, 6.2);
      let bestUnit: InternalUnit | null = null;
      let bestUDist = Infinity;
      for (const other of this.units) {
        if (other.side === u.side || other.hp <= 0) continue;
        if (def.targetMask === 'ground' && other.fly) continue;
        if (def.targetMask === 'buildings' && !other.bld) continue;
        const d = Math.hypot(other.x - u.x, other.y - u.y);
        if (d <= sight && d < bestUDist) {
          bestUDist = d;
          bestUnit = other;
        }
      }

      let bestTower: InternalTower | null = null;
      let bestTEff = Infinity;
      let bestTDist = Infinity;
      for (const t of this.towers) {
        if (t.side === u.side || t.hp <= 0) continue;
        const d = Math.hypot(t.x - u.x, t.y - u.y);
        const eff = t.king ? d + 1.8 : d;
        if (eff < bestTEff) {
          bestTEff = eff;
          bestTDist = d;
          bestTower = t;
        }
      }

      const pickUnit =
        bestUnit && (!bestTower || bestUDist <= def.range + 0.5 || bestUDist < bestTDist);
      const tx = pickUnit ? bestUnit!.x : bestTower?.x ?? 9;
      const ty = pickUnit ? bestUnit!.y : bestTower?.y ?? (u.side === 0 ? 3.2 : 28.8);
      const dist = pickUnit ? bestUDist : bestTDist;
      const targetRad = pickUnit ? 0.55 : 1.35;

      if (
        def.jumpDmg &&
        u.jumpCd <= 0 &&
        pickUnit &&
        bestUnit &&
        !bestUnit.fly &&
        dist >= JUMP_MIN &&
        dist <= JUMP_MAX
      ) {
        u.jumpT = JUMP_DURATION;
        u.jsx = u.x;
        u.jsy = u.y;
        u.jtx = bestUnit.x;
        u.jty = bestUnit.y;
        const n = Math.max(0.001, dist);
        u.dx = (bestUnit.x - u.x) / n;
        u.dy = (bestUnit.y - u.y) / n;
        u.chg = false;
        continue;
      }

      if ((pickUnit || bestTower) && dist <= def.range + targetRad) {
        const dx = tx - u.x;
        const dy = ty - u.y;
        const n = Math.max(0.001, Math.hypot(dx, dy));
        u.dx = dx / n;
        u.dy = dy / n;

        if (u.cooldown <= 0) {
          u.cooldown = def.hitSpeed * u.hsMult;
          u.atk = 0.28;
          const mult = u.chg ? def.chargeMult : 1;
          const dmg = scaledStat(def.dmg, u.level) * mult * u.dmgMult;
          u.chg = false;
          u.chargeDist = 0;
          if (u.heal > 0) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * u.heal);
          const splash = def.splashRadius > 0 ? def.splashRadius : u.splash;

          if (def.isRanged) {
            const pkind =
              u.evo && def.id === 'velites'
                ? 'fire_arrow'
                : def.id === 'onager_catapult'
                ? 'boulder'
                : def.id === 'vesta_priestess'
                  ? 'fire'
                  : def.id === 'scorpio_ballista'
                    ? 'bolt'
                    : 'arrow';
            this.projectiles.push({
              id: this.nextId++,
              side: u.side,
              kind: pkind,
              x: u.x,
              y: u.y,
              sx: u.x,
              sy: u.y,
              tx,
              ty,
              p: 0,
              dur: Math.max(0.12, Math.min(1.0, dist / Math.max(6, def.projSpeed))),
              r: splash,
              dmg,
              towerMult: 1,
              stunSec: 0,
              knockback: 0,
              targetUnitId: pickUnit ? bestUnit!.id : null,
              targetTowerId: pickUnit ? null : bestTower?.id ?? null,
            });
          } else {
            if (splash > 0) {
              this.applyAoe(u.side, tx, ty, splash, dmg, 1, 0, 0);
              this.effects.push({
                id: this.nextId++,
                kind: def.jumpDmg ? 'colossus_smash' : 'cleave',
                x: def.jumpDmg ? tx : u.x,
                y: def.jumpDmg ? ty : u.y,
                r: splash,
                side: u.side,
                ttl: 0.35,
              });
            } else if (pickUnit && bestUnit) {
              this.hitUnit(bestUnit, dmg);
              if (mult > 1.5) {
                this.effects.push({
                  id: this.nextId++,
                  kind: 'charge_hit',
                  x: tx,
                  y: ty,
                  r: 1.5,
                  side: u.side,
                  ttl: 0.35,
                });
              }
            } else if (bestTower) {
              this.damageTower(bestTower.id, dmg);
            }
          }
        }
      } else if (!u.bld && def.speed > 0) {
        let gx = tx;
        let gy = ty;
        if (
          !def.flying &&
          ((u.y > RIVER_Y + 0.8 && ty < RIVER_Y - 0.8) ||
            (u.y < RIVER_Y - 0.8 && ty > RIVER_Y + 0.8))
        ) {
          const bx =
            Math.abs(u.x - LEFT_BRIDGE_X) <= Math.abs(u.x - RIGHT_BRIDGE_X)
              ? LEFT_BRIDGE_X
              : RIGHT_BRIDGE_X;
          if (Math.abs(u.x - bx) > 0.9) {
            gx = bx;
            gy = u.y > RIVER_Y ? RIVER_Y + 1.1 : RIVER_Y - 1.1;
          } else {
            gx = bx;
            gy = RIVER_Y;
          }
        }
        const dx = gx - u.x;
        const dy = gy - u.y;
        const dlen = Math.max(0.001, Math.hypot(dx, dy));
        const spd = u.chg ? def.speed * 1.45 : def.speed;
        const step = Math.min(dlen, spd * dt);
        u.x = Math.max(0.7, Math.min(ARENA_W - 0.7, u.x + (dx / dlen) * step));
        u.y = Math.max(0.7, Math.min(ARENA_H - 0.7, u.y + (dy / dlen) * step));
        u.dx = dx / dlen;
        u.dy = dy / dlen;
        if (def.chargeMult > 1) {
          u.chargeDist += step;
          if (u.chargeDist >= 3.0) u.chg = true;
        }
      }
    }

    // Soft troop separation
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i];
      if (a.bld) continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j];
        if (b.bld || a.fly !== b.fly) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < 0.72) {
          const push = (0.72 - d) * 0.35;
          a.x = Math.max(0.7, Math.min(ARENA_W - 0.7, a.x - (dx / d) * push));
          a.y = Math.max(0.7, Math.min(ARENA_H - 0.7, a.y - (dy / d) * push));
          b.x = Math.max(0.7, Math.min(ARENA_W - 0.7, b.x + (dx / d) * push));
          b.y = Math.max(0.7, Math.min(ARENA_H - 0.7, b.y + (dy / d) * push));
        }
      }
    }
  }

  private stepTowers(dt: number): void {
    for (const t of this.towers) {
      if (t.hp <= 0 || !t.active) continue;
      if (t.stun > 0) {
        t.stun = Math.max(0, t.stun - dt);
        continue;
      }
      t.cooldown = Math.max(0, t.cooldown - dt);
      if (t.cooldown > 0) continue;

      let closest: InternalUnit | null = null;
      let bestD = Infinity;
      for (const u of this.units) {
        if (u.side === t.side || u.hp <= 0 || u.dep > 0) continue;
        const d = Math.hypot(u.x - t.x, u.y - t.y);
        if (d <= t.range && d < bestD) {
          bestD = d;
          closest = u;
        }
      }
      if (closest) {
        t.cooldown = t.hitSpeed;
        this.projectiles.push({
          id: this.nextId++,
          side: t.side,
          kind: t.king ? 'bolt' : 'tower',
          x: t.x,
          y: t.y,
          sx: t.x,
          sy: t.y,
          tx: closest.x,
          ty: closest.y,
          p: 0,
          dur: Math.max(0.12, Math.min(0.55, bestD / 16)),
          r: 0,
          dmg: t.dmg,
          towerMult: 1,
          stunSec: 0,
          knockback: 0,
          targetUnitId: closest.id,
          targetTowerId: null,
        });
      }
    }
  }

  private stepProjectiles(dt: number): void {
    const keep: InternalProj[] = [];
    for (const pr of this.projectiles) {
      if (pr.r <= 0 && pr.targetUnitId !== null) {
        const u = this.units.find((x) => x.id === pr.targetUnitId && x.hp > 0);
        if (u) {
          pr.tx = u.x;
          pr.ty = u.y;
        }
      }
      pr.p += dt / Math.max(0.05, pr.dur);
      const t = Math.min(1, Math.max(0, pr.p));
      pr.x = pr.sx + (pr.tx - pr.sx) * t;
      pr.y = pr.sy + (pr.ty - pr.sy) * t;

      if (pr.p >= 1) {
        if (pr.r > 0) {
          this.applyAoe(pr.side, pr.tx, pr.ty, pr.r, pr.dmg, pr.towerMult, pr.stunSec, pr.knockback);
          const fx =
            pr.kind === 'pilum'
              ? 'pilum_hit'
              : pr.kind === 'greek_fire'
                ? 'greek_fire_hit'
                : pr.kind === 'lightning'
                  ? 'lightning_hit'
                  : pr.kind === 'boulder'
                    ? 'boulder_hit'
                    : 'fire_hit';
          this.effects.push({
            id: this.nextId++,
            kind: fx,
            x: pr.tx,
            y: pr.ty,
            r: pr.r,
            side: pr.side,
            ttl: 0.6,
          });
        } else if (pr.targetUnitId !== null) {
          const u = this.units.find((x) => x.id === pr.targetUnitId);
          if (u) this.hitUnit(u, pr.dmg);
        } else if (pr.targetTowerId !== null) {
          this.damageTower(pr.targetTowerId, pr.dmg * pr.towerMult);
        }
      } else {
        keep.push(pr);
      }
    }
    this.projectiles = keep;
  }

  private applyAoe(
    side: 0 | 1,
    cx: number,
    cy: number,
    radius: number,
    dmg: number,
    towerMult: number,
    stunSec: number,
    knockback: number,
  ): void {
    for (const u of this.units) {
      if (u.side === side || u.hp <= 0) continue;
      const d = Math.hypot(u.x - cx, u.y - cy);
      if (d <= radius + 0.55) {
        this.hitUnit(u, dmg);
        if (stunSec > 0) {
          u.stun = Math.max(u.stun, stunSec);
          u.chg = false;
          u.chargeDist = 0;
        }
        if (knockback > 0 && !u.bld && u.maxHp < 2000) {
          const nx = d > 0.01 ? (u.x - cx) / d : 0;
          const ny = d > 0.01 ? (u.y - cy) / d : side === 0 ? -1 : 1;
          u.x = Math.max(0.8, Math.min(ARENA_W - 0.8, u.x + nx * knockback));
          u.y = Math.max(0.8, Math.min(ARENA_H - 0.8, u.y + ny * knockback));
        }
      }
    }
    for (const t of this.towers) {
      if (t.side === side || t.hp <= 0) continue;
      if (Math.hypot(t.x - cx, t.y - cy) <= radius + 1.35) {
        if (stunSec > 0) t.stun = Math.max(t.stun, stunSec);
        this.damageTower(t.id, dmg * towerMult);
      }
    }
  }

  /** Test/verification hook: damage a tower by index (0-2 blue, 3-5 red; 2/5 = kings). */
  public debugDamageTower(index: number, dmg: number): void {
    const t = this.towers[index];
    if (t && !this.finished) this.damageTower(t.id, dmg);
  }

  private damageTower(tid: number, dmg: number): void {
    const t = this.towers.find((x) => x.id === tid);
    if (!t || t.hp <= 0) return;
    t.hp = Math.max(0, t.hp - dmg);
    if (t.king) t.active = true;
    if (t.hp <= 0) {
      if (!t.king) this.towers[t.side === 0 ? 2 : 5].active = true;
      this.effects.push({
        id: this.nextId++,
        kind: 'tower_fall',
        x: t.x,
        y: t.y,
        r: 3.4,
        side: t.side,
        ttl: 1.0,
      });
    }
  }

  private updateCrowns(): void {
    const bKingDead = this.towers[2].hp <= 0;
    const rKingDead = this.towers[5].hp <= 0;
    const bCrowns = rKingDead
      ? 3
      : (this.towers[3].hp <= 0 ? 1 : 0) + (this.towers[4].hp <= 0 ? 1 : 0);
    const rCrowns = bKingDead
      ? 3
      : (this.towers[0].hp <= 0 ? 1 : 0) + (this.towers[1].hp <= 0 ? 1 : 0);

    const prevB = this.players[0].crowns;
    const prevR = this.players[1].crowns;
    this.players[0].crowns = bCrowns;
    this.players[1].crowns = rCrowns;

    if (rKingDead && !bKingDead) {
      this.finished = true;
      this.winner = 0;
      return;
    }
    if (bKingDead && !rKingDead) {
      this.finished = true;
      this.winner = 1;
      return;
    }
    if (bKingDead && rKingDead) {
      this.finished = true;
      this.winner = null;
      return;
    }
    if (this.overtime && (bCrowns !== prevB || rCrowns !== prevR) && bCrowns !== rCrowns) {
      this.finished = true;
      this.winner = bCrowns > rCrowns ? 0 : 1;
      return;
    }
    if (!this.overtime && this.matchTime >= REGULATION_SEC) {
      if (bCrowns !== rCrowns) {
        this.finished = true;
        this.winner = bCrowns > rCrowns ? 0 : 1;
      } else {
        this.overtime = true;
      }
      return;
    }
    if (this.overtime && this.matchTime >= REGULATION_SEC + OVERTIME_SEC) {
      this.finished = true;
      if (bCrowns !== rCrowns) {
        this.winner = bCrowns > rCrowns ? 0 : 1;
      } else {
        const bMin = Math.min(...this.towers.filter((t) => t.side === 0 && t.hp > 0).map((t) => t.hp));
        const rMin = Math.min(...this.towers.filter((t) => t.side === 1 && t.hp > 0).map((t) => t.hp));
        this.winner = Math.abs(bMin - rMin) < 1 ? null : bMin > rMin ? 0 : 1;
      }
    }
  }

  private champInfo(side: 0 | 1): { cd: number; active: number } {
    const champ = this.units.find((u) => u.side === side && u.hp > 0 && !!CARD_BY_ID[u.card]?.abilityCost);
    if (!champ) return { cd: -1, active: 0 };
    return { cd: champ.dep > 0 ? Math.max(champ.abCd, champ.dep) : champ.abCd, active: champ.shield };
  }

  public snapshot(): BattleSnapshot {
    const p = this.players[0];
    const rem = this.overtime
      ? Math.max(0, REGULATION_SEC + OVERTIME_SEC - this.matchTime)
      : Math.max(0, REGULATION_SEC - this.matchTime);
    return {
      side: 0,
      time: this.matchTime,
      remaining: rem,
      overtime: this.overtime,
      elixirMult: this.elixirMult,
      finished: this.finished,
      winner: this.winner,
      elixir: p.elixir,
      crowns: [this.players[0].crowns, this.players[1].crowns],
      names: [this.players[0].name, this.players[1].name],
      oppName: this.players[1].name,
      hand: [
        p.deck[p.hand[0]],
        p.deck[p.hand[1]],
        p.deck[p.hand[2]],
        p.deck[p.hand[3]],
      ],
      nextCard: p.deck[p.queue[0]],
      evo: p.hand.map((idx) => p.evoCharge[idx]),
      evoNeed: p.hand.map((idx) => evoNeedFor(p.deck, idx)),
      champCd: this.champInfo(0).cd,
      champActive: this.champInfo(0).active,
      towers: this.towers.map((t) => ({
        id: t.id,
        side: t.side,
        king: t.king,
        x: t.x,
        y: t.y,
        hp: t.hp,
        maxHp: t.maxHp,
        active: t.active,
        stun: t.stun,
      })),
      units: this.units.map((u) => ({
        id: u.id,
        card: u.card,
        side: u.side,
        x: u.x,
        y: u.y,
        hp: u.hp,
        maxHp: u.maxHp,
        fly: u.fly,
        bld: u.bld,
        dep: u.dep,
        stun: u.stun,
        chg: u.chg,
        atk: u.atk,
        dx: u.dx,
        dy: u.dy,
        evo: u.evo,
        jmp: u.jumpT > 0 ? 1 - u.jumpT / JUMP_DURATION : 0,
        shd: u.shield,
      })),
      projectiles: this.projectiles.map((pr) => ({
        id: pr.id,
        side: pr.side,
        kind: pr.kind,
        x: pr.x,
        y: pr.y,
        tx: pr.tx,
        ty: pr.ty,
        p: pr.p,
        r: pr.r,
      })),
      effects: this.effects.map((e) => ({ ...e })),
    };
  }
}
