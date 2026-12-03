export type CardRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'champion';
export type CardKind = 'troop' | 'spell' | 'building';
export type TargetMask = 'ground' | 'air_ground' | 'buildings';
export type AiDifficulty = 'recruit' | 'tribune' | 'imperator';

export interface CardDef {
  id: string;
  name: string;
  latinTitle: string;
  cost: number;
  rarity: CardRarity;
  kind: CardKind;
  count: number;
  hp: number;
  dmg: number;
  hitSpeed: number;
  range: number;
  speed: number;
  flying: boolean;
  targetMask: TargetMask;
  splashRadius: number;
  chargeMult: number;
  deployAoeDmg: number;
  deployAoeRadius: number;
  auraHaste: number;
  lifetime: number;
  spellDelay: number;
  stunSec: number;
  knockback: number;
  isRanged: boolean;
  projSpeed: number;
  accent: string;
  description: string;
  /** Heavyweight leap: jumps onto enemy ground troops 3–5.5 tiles away, dealing splash on landing. */
  jumpDmg?: number;
  jumpRadius?: number;
  /** Card evolution: number of normal plays from an Evolution slot before the next play is evolved. */
  evoCycles?: number;
  evoName?: string;
  evoDescription?: string;
  /** Champion activatable ability. */
  abilityName?: string;
  abilityCost?: number;
  abilityDuration?: number;
  abilityCooldown?: number;
  abilityDescription?: string;
}

export type ArenaId = 'colosseum' | 'forum' | 'castra';

export interface TowerSnap {
  id: number;
  side: 0 | 1;
  king: boolean;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  active: boolean;
  stun: number;
}

export interface UnitSnap {
  id: number;
  card: string;
  side: 0 | 1;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  fly: boolean;
  bld: boolean;
  dep: number;
  stun: number;
  chg: boolean;
  atk: number;
  dx: number;
  dy: number;
  /** Evolved unit. */
  evo?: boolean;
  /** Leap progress 0..1 while jumping (0 when grounded). */
  jmp?: number;
  /** Remaining champion shield (Testudo) seconds. */
  shd?: number;
}

export interface ProjectileSnap {
  id: number;
  side: 0 | 1;
  kind: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  p: number;
  r: number;
}

export interface EffectSnap {
  id: number;
  kind: string;
  x: number;
  y: number;
  r: number;
  side: 0 | 1;
  ttl: number;
}

export interface BattleSnapshot {
  side: 0 | 1;
  time: number;
  remaining: number;
  overtime: boolean;
  elixirMult: number;
  finished: boolean;
  winner: 0 | 1 | null;
  elixir: number;
  crowns: [number, number];
  names: [string, string];
  oppName: string;
  hand: [string, string, string, string];
  nextCard: string;
  /** Evolution charge per hand slot (plays banked so far). */
  evo?: number[];
  /** Plays needed before the evolved form for each hand slot (0 = slot card cannot evolve). */
  evoNeed?: number[];
  /** Viewer's champion ability cooldown: -1 when no champion is on the field. */
  champCd?: number;
  /** Viewer's champion ability remaining active time. */
  champActive?: number;
  towers: TowerSnap[];
  units: UnitSnap[];
  projectiles: ProjectileSnap[];
  effects: EffectSnap[];
}

export interface CardCollectionEntry {
  level: number;
  copies: number;
}

export interface PlayerProfile {
  name: string;
  trophies: number;
  gold: number;
  wins: number;
  losses: number;
  crowns: number;
  chestsReady: number;
  deck: string[];
  collection: Record<string, CardCollectionEntry>;
  muted: boolean;
  /** Match intro, cinematic camera, slow motion and outro (default on). */
  cinematics?: boolean;
  serverUrl: string;
  arena?: ArenaId;
}

export interface LeaderEntry {
  name: string;
  trophies: number;
  wins: number;
  losses: number;
  crowns: number;
}
