// DILLY NITE — constants, weapons, heals, building mats, POIs, storm phases & locker cosmetics.

export const GRID = 4.0;
export const GRID_H = 3.6;
export const HALF = 700;
export const SEA = 0;

export const RARITIES = [
  { id: 0, name: "Common",    short: "COM", color: "#9ca3af", glow: 0x9ca3af, dmgMul: 1.00, relMul: 1.00, weight: 38 },
  { id: 1, name: "Uncommon",  short: "UNC", color: "#22c55e", glow: 0x22c55e, dmgMul: 1.08, relMul: 0.94, weight: 30 },
  { id: 2, name: "Rare",      short: "RAR", color: "#3b82f6", glow: 0x3b82f6, dmgMul: 1.16, relMul: 0.88, weight: 18 },
  { id: 3, name: "Epic",      short: "EPC", color: "#a855f7", glow: 0xa855f7, dmgMul: 1.25, relMul: 0.82, weight: 10 },
  { id: 4, name: "Legendary", short: "LEG", color: "#f59e0b", glow: 0xf59e0b, dmgMul: 1.35, relMul: 0.76, weight: 4 }
];

export const WEAPONS = {
  ar: {
    id: "ar", name: "Assault Rifle", cls: "AR", model: "AssaultRifle_1", scale: 0.17,
    ammo: "medium", dmg: 30, rpm: 330, auto: true, mag: 30, reload: 2.2,
    pellets: 1, fsa: true, bloomBase: 0.012, bloomMove: 0.032, bloomMax: 0.075,
    hs: 1.5, r0: 55, r1: 165, minMul: 0.66, zoom: 1.35, minRar: 0, maxRar: 4,
    buildDmg: 33, snd: "ar", rec: 0.018
  },
  burst: {
    id: "burst", name: "Burst Assault Rifle", cls: "AR", model: "AssaultRifle2_1", scale: 0.17,
    ammo: "medium", dmg: 27, rpm: 420, auto: false, burst: 3, mag: 30, reload: 2.4,
    pellets: 1, fsa: true, bloomBase: 0.010, bloomMove: 0.028, bloomMax: 0.068,
    hs: 1.5, r0: 50, r1: 155, minMul: 0.66, zoom: 1.38, minRar: 0, maxRar: 4,
    buildDmg: 29, snd: "burst", rec: 0.015
  },
  pump: {
    id: "pump", name: "Pump Shotgun", cls: "Shotgun", model: "Shotgun_1", scale: 0.18,
    ammo: "shells", dmg: 9, rpm: 46, auto: false, mag: 5, reload: 3.6,
    pellets: 10, fsa: false, bloomBase: 0.055, bloomMove: 0.068, bloomMax: 0.085,
    hs: 2.0, r0: 9, r1: 26, minMul: 0.25, zoom: 1.15, minRar: 1, maxRar: 4,
    buildDmg: 75, snd: "pump", rec: 0.045
  },
  tac: {
    id: "tac", name: "Tactical Shotgun", cls: "Shotgun", model: "Shotgun_SawedOff", scale: 0.19,
    ammo: "shells", dmg: 6.7, rpm: 90, auto: true, mag: 8, reload: 3.2,
    pellets: 10, fsa: false, bloomBase: 0.068, bloomMove: 0.082, bloomMax: 0.10,
    hs: 1.75, r0: 8, r1: 22, minMul: 0.22, zoom: 1.12, minRar: 0, maxRar: 3,
    buildDmg: 65, snd: "tac", rec: 0.032
  },
  smg: {
    id: "smg", name: "Submachine Gun", cls: "SMG", model: "SubmachineGun_1", scale: 0.16,
    ammo: "light", dmg: 17, rpm: 660, auto: true, mag: 30, reload: 2.0,
    pellets: 1, fsa: false, bloomBase: 0.022, bloomMove: 0.040, bloomMax: 0.088,
    hs: 1.5, r0: 22, r1: 68, minMul: 0.45, zoom: 1.22, minRar: 0, maxRar: 2,
    buildDmg: 22, snd: "smg", rec: 0.011
  },
  pistol: {
    id: "pistol", name: "Suppressed Pistol", cls: "Pistol", model: "Pistol_1", scale: 0.15,
    ammo: "light", dmg: 23, rpm: 360, auto: false, mag: 16, reload: 1.5,
    pellets: 1, fsa: true, bloomBase: 0.010, bloomMove: 0.025, bloomMax: 0.055,
    hs: 2.0, r0: 32, r1: 95, minMul: 0.55, zoom: 1.24, minRar: 0, maxRar: 3,
    buildDmg: 24, snd: "pistol", rec: 0.014
  },
  bolt: {
    id: "bolt", name: "Bolt-Action Sniper", cls: "Sniper", model: "SniperRifle_1", scale: 0.18,
    ammo: "heavy", dmg: 95, rpm: 28, auto: false, mag: 1, reload: 2.5,
    pellets: 1, fsa: true, bloomBase: 0.002, bloomMove: 0.040, bloomMax: 0.055,
    hs: 2.5, r0: 140, r1: 380, minMul: 0.90, zoom: 4.0, scope: true, minRar: 2, maxRar: 4,
    buildDmg: 105, snd: "bolt", rec: 0.06
  },
  rpg: {
    id: "rpg", name: "Rocket Launcher", cls: "Explosive", model: null, scale: 0.22,
    ammo: "rockets", dmg: 100, rpm: 30, auto: false, mag: 1, reload: 2.8,
    pellets: 1, projectile: "rocket", speed: 34, splashR: 5.5, fsa: false,
    bloomBase: 0.012, bloomMove: 0.024, bloomMax: 0.036,
    hs: 1.0, r0: 120, r1: 300, minMul: 1.0, zoom: 1.25, minRar: 2, maxRar: 4,
    buildDmg: 350, snd: "rpg", rec: 0.07
  }
};

export const WEAPON_LIST = Object.keys(WEAPONS);

export const HEALS = {
  mini:    { id: "mini",    name: "Shield Sip", short: "Sip",    rarity: 1, maxStack: 6,  time: 2.0, hp: 0,   hpCap: 100, sh: 25,  shCap: 50,  slurp: false, color: "#38bdf8" },
  bigpot:  { id: "bigpot",  name: "Shield Flask",       short: "Flask", rarity: 2, maxStack: 3,  time: 5.0, hp: 0,   hpCap: 100, sh: 50,  shCap: 100, slurp: false, color: "#0ea5e9" },
  bandage: { id: "bandage", name: "Bandages",           short: "Bandage", rarity: 0, maxStack: 15, time: 3.5, hp: 15,  hpCap: 75,  sh: 0,   shCap: 100, slurp: false, color: "#f8fafc" },
  medkit:  { id: "medkit",  name: "Med Kit",            short: "Med Kit", rarity: 1, maxStack: 3,  time: 7.0, hp: 100, hpCap: 100, sh: 0,   shCap: 100, slurp: false, color: "#22c55e" },
  slurp:   { id: "slurp",   name: "Brine Juice",        short: "Brine",   rarity: 3, maxStack: 2,  time: 2.0, hp: 0,   hpCap: 100, sh: 0,   shCap: 100, slurp: 75,    color: "#34d399" },
  chug:    { id: "chug",    name: "Big Dill Keg",       short: "Keg",    rarity: 4, maxStack: 1,  time: 8.0, hp: 100, hpCap: 100, sh: 100, shCap: 100, slurp: false, color: "#eab308" }
};

export const HEAL_LIST = Object.keys(HEALS);

export const AMMO_CAPS = {
  light:   { name: "Light Bullets",   max: 500, drop: 18, color: "#facc15" },
  medium:  { name: "Medium Bullets",  max: 500, drop: 14, color: "#fb923c" },
  heavy:   { name: "Heavy Bullets",   max: 120, drop: 6,  color: "#ef4444" },
  shells:  { name: "Shells",          max: 150, drop: 5,  color: "#f43f5e" },
  rockets: { name: "Rockets",         max: 16,  drop: 2,  color: "#a855f7" }
};

export const MATS = {
  wood:  { id: "wood",  name: "Wood",  hp: 150, startHp: 80,  buildRate: 35, cost: 10, max: 999, color: "#c88a4b", hex: 0xc88a4b },
  brick: { id: "brick", name: "Brick", hp: 300, startHp: 90,  buildRate: 30, cost: 10, max: 999, color: "#b4533c", hex: 0xb4533c },
  metal: { id: "metal", name: "Metal", hp: 500, startHp: 110, buildRate: 26, cost: 10, max: 999, color: "#64748b", hex: 0x64748b }
};

export const MAT_LIST = ["wood", "brick", "metal"];

export const BUILD_PIECES = [
  { id: "wall",  name: "Wall",  key: "Z" },
  { id: "floor", name: "Floor", key: "X" },
  { id: "ramp",  name: "Ramp",  key: "C" },
  { id: "cone",  name: "Cone",  key: "V" }
];

export const POIS = [
  { id: "tilted",   name: "Highbrine Plaza", x: 250,  z: 120,  r: 95,  baseH: 22, theme: "city" },
  { id: "pleasant", name: "Maple Hollow",    x: 330,  z: 380,  r: 90,  baseH: 18, theme: "suburb" },
  { id: "lootlake", name: "Glassmere Lake",  x: -300, z: 60,   r: 105, baseH: 3,  theme: "lake" },
  { id: "dusty",    name: "Rustbelt Yard",   x: -60,  z: -380, r: 65,  baseH: 18, theme: "depot" },
  { id: "retail",   name: "Market Mile",     x: -380, z: -260, r: 90,  baseH: 20, theme: "retail" },
  { id: "salty",    name: "Cedar Bend",      x: -40,  z: 330,  r: 75,  baseH: 19, theme: "suburb" },
  { id: "fatal",    name: "Harvest Flats",   x: -360, z: 390,  r: 95,  baseH: 15, theme: "farm" },
  { id: "tomato",   name: "Pepper Ridge",    x: 40,   z: -120, r: 70,  baseH: 16, theme: "tomato" },
  { id: "greasy",   name: "Fryer Junction",  x: 380,  z: -320, r: 85,  baseH: 17, theme: "greasy" },
  // second wave: eight medium places (layouts live in places.js, terrain tweaks in mapgen.js)
  { id: "gullet",   name: "Gullet Cove",       x: -395, z: -367, r: 56, baseH: 15,   theme: "harbor", core: 0.86 },
  { id: "cannery",  name: "Crock Cannery",     x: 60,   z: 60,   r: 62, baseH: 24,   theme: "cannery", core: 0.86 },
  { id: "chalets",  name: "Saltback Chalets",  x: -150, z: 150,  r: 52, baseH: 37, theme: "alpine", core: 0.86 },
  { id: "bayou",    name: "Gherkin Bayou",     x: -125, z: 535,  r: 64, baseH: 1.4,  theme: "bayou", core: 0.86 },
  { id: "mesa",     name: "Parch Mesa",        x: 385,  z: -75,  r: 60, baseH: 36.3, theme: "mesa", core: 0.86 },
  { id: "fair",     name: "Wobbly Wheel Fair", x: 205,  z: -90,  r: 62, baseH: 23.9, theme: "fair", core: 0.86 },
  { id: "observ",   name: "Skyjar Observatory", x: 140, z: -490, r: 48, baseH: 47,   theme: "observatory", core: 0.86 },
  { id: "resort",   name: "Spray Point Resort", x: 530, z: 190,  r: 66, baseH: 3.6,  theme: "resort", core: 0.86 }
];

export const STORM_PHASES = [
  { wait: 65, shrink: 45, endR: 380, dps: 1 },
  { wait: 45, shrink: 35, endR: 220, dps: 2 },
  { wait: 35, shrink: 28, endR: 120, dps: 5 },
  { wait: 25, shrink: 22, endR: 55,  dps: 8 },
  { wait: 18, shrink: 16, endR: 22,  dps: 10 },
  { wait: 10, shrink: 14, endR: 0,   dps: 15 }
];

export const SKINS = [
  { id: "classic",         name: "Dilly Classic",  rarity: 0, primary: 0x2f6f8f, secondary: 0x3f3f46, skin: 0xe0ac69, hair: 0x7c2d12, helmet: null,   bling: 0x1e3a5f },
  { id: "pickle_trooper", name: "Pickle Trooper", rarity: 3, primary: 0x22c55e, secondary: 0x15803d, skin: 0x4ade80, hair: 0x166534, helmet: "beret", bling: 0x14532d },
  { id: "raptor",         name: "Sky Courier",    rarity: 4, primary: 0x0e7490, secondary: 0xf8fafc, skin: 0xc68642, hair: 0x1c1917, helmet: "mask",  bling: 0x155e75 },
  { id: "drift",          name: "Neon Runner",    rarity: 4, primary: 0x7c3aed, secondary: 0x22d3ee, skin: 0xf1c27d, hair: 0x22d3ee, helmet: "kitsune", bling: 0x5b21b6 },
  { id: "black_knight",   name: "Brine Knight",   rarity: 4, primary: 0x94a3b8, secondary: 0x16a34a, skin: 0x8d5524, hair: 0x09090b, helmet: "knight", bling: 0x166534 },
  { id: "omega",          name: "Voltline",       rarity: 4, primary: 0xfacc15, secondary: 0x1f2937, skin: 0x8d5524, hair: 0x09090b, helmet: "visor",  bling: 0x0ea5e9 },
  { id: "nyx",            name: "Nyx Brinewood",  rarity: 4, primary: 0x6d28d9, secondary: 0x111018, skin: 0xf8d6bf, hair: 0x1a1626, helmet: null,   bling: 0xc4b5fd },
  { id: "sunny",          name: "Sunny Tide",     rarity: 4, primary: 0xdc2626, secondary: 0x1e224e, skin: 0xf6c496, hair: 0xf2c255, helmet: null,   bling: 0xfacc15 }
];

export const PICKAXES = [
  { id: "default",    name: "Standard Issue",   rarity: 0, head: 0x94a3b8, shaft: 0x475569, accent: 0x38bdf8 },
  { id: "pickle_axe", name: "Brine Smasher",    rarity: 2, head: 0x4ade80, shaft: 0x15803d, accent: 0xfacc15 },
  { id: "rainbow",    name: "Prism Mallet",     rarity: 3, head: 0xf472b6, shaft: 0x38bdf8, accent: 0xfde047 },
  { id: "reaper",     name: "Harvest Hook",     rarity: 3, head: 0xe2e8f0, shaft: 0x78350f, accent: 0xf59e0b }
];

export const GLIDERS = [
  { id: "og_glider",  name: "Classic Wing",      rarity: 0, canopy: 0x3b82f6, trim: 0xfacc15, frame: 0x334155, style: "wing" },
  { id: "umbrella",   name: "Champion Parasol",  rarity: 4, canopy: 0xfef3c7, trim: 0x16a34a, frame: 0x94a3b8, style: "umbrella", requiresWin: true },
  { id: "bus_glider", name: "Paper Blimp",       rarity: 3, canopy: 0x16a34a, trim: 0xf59e0b, frame: 0x1e293b, style: "wing" }
];

export const EMOTES = [
  { id: "default_dance", name: "Dilly Shuffle", dur: 5.5 },
  { id: "floss",         name: "Pickle Wiggle", dur: 5.0 },
  { id: "take_l",        name: "Victory Lap",   dur: 5.0 },
  { id: "wave",          name: "GG Wave",       dur: 3.0 }
];

export const BOT_NAMES = [
  "PicklePete0", "BrineTime", "JarHead77", "DillWithIt", "CrunchCaptain",
  "GherkinGhost", "BushNinja42", "KegChamp", "MalletMaster", "ZeroLagZed",
  "RampRunner", "FogWalker", "CedarSam", "FryerFrank", "HarvestHal",
  "MarketMia", "RustyRay", "MapleMolly", "Voltline99", "KnightOfBrine",
  "SipSipHooray", "FlaskFinn", "BrineSally", "SkyFortSteve", "EditEddie",
  "NinetiesNina", "HeadshotHal", "RocketRosa", "ScopeSofia", "GliderGwen",
  "PadHopper", "CritChris", "WoodWendy", "BrickByBrick", "MetalMo",
  "PickleBandit", "BrineLord", "BlimpJumper", "FogSurge", "ChampChamp",
  "ShuffleKing", "WiggleQueen", "PilotPal", "JarCracker", "NeonNell"
];

export const LOADOUT_DEFAULT = {
  skin: "classic",
  pickaxe: "default",
  glider: "og_glider",
  emote: "default_dance"
};
