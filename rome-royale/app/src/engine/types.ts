export type CardRarity = 'common' | 'rare' | 'epic' | 'legendary';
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
}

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
  serverUrl: string;
}

export interface LeaderEntry {
  name: string;
  trophies: number;
  wins: number;
  losses: number;
  crowns: number;
}
