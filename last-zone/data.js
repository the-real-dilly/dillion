// DILLION: LAST ZONE - static game data (weapons, items, loot tables, gas, callsigns). Pure data.

export const RARITY = [
  { id: 0, name: "Common", col: "#b9bdb4", dmg: 1.0, ctl: 1.0 },
  { id: 1, name: "Uncommon", col: "#62d26f", dmg: 1.04, ctl: 0.93 },
  { id: 2, name: "Rare", col: "#4aa3ff", dmg: 1.08, ctl: 0.86 },
  { id: 3, name: "Epic", col: "#b65cff", dmg: 1.12, ctl: 0.8 },
  { id: 4, name: "Legendary", col: "#ffb52e", dmg: 1.16, ctl: 0.72 }
];

export const AMMO = {
  light: { name: "Light rounds", max: 240, pickup: 60, col: "#d9c27a" },
  heavy: { name: "Heavy rounds", max: 210, pickup: 45, col: "#7fb5d9" },
  shell: { name: "Shells", max: 48, pickup: 12, col: "#ff7a45" },
  sniper: { name: "Marksman rounds", max: 30, pickup: 8, col: "#c99bff" }
};

// Fictional weapons. Models are CC0 Quaternius low-poly guns (assets/guns). Stats are game-balance only.
// rec: [vertical kick deg, horizontal pattern deg...], spread in degrees, ranges in metres.
export const WEAPONS = {
  warden: { name: "Warden P9", cls: "Sidearm", model: "Pistol_1", scale: 0.12, ammo: "light", dmg: 24, rpm: 420, auto: false, mag: 12, reload: 1.35, adsIn: 0.13, adsOut: 0.11,
    r0: 20, r1: 45, minMul: 0.6, hip: 1.6, ads: 0.35, bloom: 0.55, bloomMax: 3.2, rec: [1.1, 0.25, -0.2, 0.3, -0.35], hs: 1.9, zoom: 1.2, move: 1.0, snd: "pistol", tracer: 0.5 },
  viper: { name: "Viper-9 Tactical", cls: "Sidearm", model: "Pistol_3", scale: 0.125, ammo: "light", dmg: 28, rpm: 380, auto: false, mag: 15, reload: 1.25, adsIn: 0.13, adsOut: 0.11,
    r0: 26, r1: 58, minMul: 0.65, hip: 1.25, ads: 0.2, bloom: 0.4, bloomMax: 2.6, rec: [0.85, 0.15, -0.15, 0.2, -0.18], hs: 2.0, zoom: 1.28, move: 1.0, snd: "suppressed", tracer: 0.35 },
  marshal: { name: "Marshal .44", cls: "Revolver", model: "Revolver_1", scale: 0.115, ammo: "heavy", dmg: 58, rpm: 150, auto: false, mag: 6, reload: 2.4, adsIn: 0.16, adsOut: 0.13,
    r0: 30, r1: 70, minMul: 0.65, hip: 2.2, ads: 0.25, bloom: 1.6, bloomMax: 4, rec: [3.6, 0.6, -0.8], hs: 2.0, zoom: 1.3, move: 1.0, snd: "revolver", tracer: 0.7 },
  hornet: { name: "Hornet SMG", cls: "SMG", model: "SubmachineGun_1", scale: 0.17, ammo: "light", dmg: 19, rpm: 920, auto: true, mag: 32, reload: 2.0, adsIn: 0.16, adsOut: 0.13,
    r0: 14, r1: 38, minMul: 0.55, hip: 2.4, ads: 1.0, bloom: 0.22, bloomMax: 3.4, rec: [0.3, 0.2, 0.25, -0.15, 0.3, -0.35, 0.1], hs: 1.45, zoom: 1.25, move: 0.98, snd: "smg", tracer: 0.4 },
  vandal: { name: "Vandal-45 SMG", cls: "SMG", model: "SubmachineGun_3", scale: 0.17, ammo: "light", dmg: 23, rpm: 740, auto: true, mag: 30, reload: 2.2, adsIn: 0.16, adsOut: 0.13,
    r0: 18, r1: 45, minMul: 0.55, hip: 2.6, ads: 0.85, bloom: 0.26, bloomMax: 3.6, rec: [0.38, -0.25, -0.3, 0.2, -0.15, 0.25], hs: 1.5, zoom: 1.25, move: 0.97, snd: "smg", tracer: 0.45 },
  falcon: { name: "Falcon-9 Carbine", cls: "Assault rifle", model: "AssaultRifle_1", scale: 0.21, ammo: "heavy", dmg: 26, rpm: 680, auto: true, mag: 30, reload: 2.3, adsIn: 0.22, adsOut: 0.17,
    r0: 40, r1: 95, minMul: 0.7, hip: 3.0, ads: 0.35, bloom: 0.2, bloomMax: 3.0, rec: [0.42, 0.18, 0.12, -0.2, 0.25, -0.1, 0.15], hs: 1.6, zoom: 1.45, move: 0.93, snd: "rifle", tracer: 0.6 },
  kestrel: { name: "Kestrel Bullpup", cls: "Assault rifle", model: "Bullpup_1", scale: 0.18, ammo: "heavy", dmg: 30, rpm: 600, auto: true, mag: 30, reload: 2.6, adsIn: 0.22, adsOut: 0.17,
    r0: 50, r1: 115, minMul: 0.72, hip: 3.2, ads: 0.28, bloom: 0.24, bloomMax: 3.2, rec: [0.5, -0.2, -0.25, 0.3, -0.1, 0.2], hs: 1.6, zoom: 1.55, move: 0.91, snd: "rifle2", tracer: 0.6 },
  ridge: { name: "Ridge-240 LMG", cls: "LMG", model: "AssaultRifle2_1", scale: 0.22, ammo: "heavy", dmg: 29, rpm: 620, auto: true, mag: 60, reload: 3.4, adsIn: 0.34, adsOut: 0.24,
    r0: 45, r1: 120, minMul: 0.74, hip: 4.0, ads: 0.48, bloom: 0.28, bloomMax: 3.8, rec: [0.46, 0.22, -0.26, 0.28, -0.2, 0.18], hs: 1.55, zoom: 1.4, move: 0.85, snd: "rifle2", tracer: 0.75 },
  breaker: { name: "Breaker 12", cls: "Shotgun", model: "Shotgun_1", scale: 0.2, ammo: "shell", dmg: 14, pellets: 9, rpm: 72, auto: false, mag: 6, reload: 3.0, adsIn: 0.21, adsOut: 0.16,
    r0: 7, r1: 22, minMul: 0.25, hip: 4.6, ads: 3.6, bloom: 0, bloomMax: 0, rec: [5.0, 0.8, -0.8], hs: 1.3, zoom: 1.15, move: 0.95, snd: "shotgun", tracer: 0.3 },
  sawed: { name: "Stubby Double", cls: "Shotgun", model: "Shotgun_SawedOff", scale: 0.19, ammo: "shell", dmg: 16, pellets: 10, rpm: 145, auto: false, mag: 2, reload: 1.85, adsIn: 0.21, adsOut: 0.16,
    r0: 5, r1: 16, minMul: 0.2, hip: 5.6, ads: 4.4, bloom: 0, bloomMax: 0, rec: [6.4, 1.1, -1.1], hs: 1.35, zoom: 1.12, move: 0.99, snd: "shotgun", tracer: 0.35 },
  lynx: { name: "Lynx-14 DMR", cls: "DMR", model: "SniperRifle_3", scale: 0.18, ammo: "sniper", dmg: 54, rpm: 185, auto: false, mag: 10, reload: 2.5, adsIn: 0.28, adsOut: 0.20,
    r0: 85, r1: 240, minMul: 0.8, hip: 4.4, ads: 0.1, bloom: 0.45, bloomMax: 2.2, rec: [2.6, 0.35, -0.3], hs: 2.0, zoom: 2.6, move: 0.9, snd: "rifle2", tracer: 0.85, scope: true },
  vigil: { name: "Vigil Marksman", cls: "Sniper", model: "SniperRifle_1", scale: 0.17, ammo: "sniper", dmg: 108, rpm: 46, auto: false, mag: 5, reload: 3.1, adsIn: 0.36, adsOut: 0.24,
    r0: 150, r1: 400, minMul: 0.85, hip: 6.0, ads: 0.02, bloom: 0, bloomMax: 0, rec: [6.5, 0.6, -0.5], hs: 2.4, zoom: 4.2, move: 0.88, snd: "sniper", tracer: 1, scope: true }
};
export const WEAPON_IDS = Object.keys(WEAPONS);

export const ITEMS = {
  plate: { name: "Armour plate", max: 5, col: "#7fd0ff" },
  bandage: { name: "Bandage", max: 6, heal: 25, time: 2.0, col: "#f2f2f2" },
  medkit: { name: "Med kit", max: 3, heal: 100, time: 4.5, col: "#ff6b6b" },
  stim: { name: "Stim shot", max: 2, heal: 45, time: 0.65, col: "#34d399" },
  frag: { name: "Frag grenade", max: 3, col: "#a4b06a" },
  smoke: { name: "Smoke grenade", max: 2, col: "#cfd6d9" },
  cash: { name: "Cash stack", max: 999999, col: "#4ade80" },
  gasmask: { name: "Gas mask", max: 1, dur: 18, col: "#38bdf8" },
  selfrev: { name: "Self-revive kit", max: 1, col: "#facc15" },
  pickle: { name: "Golden pickle", max: 99, col: "#ffd166" },
  keycard: { name: "Vault Keycard", max: 2, col: "#f59e0b" }
};
export const PLATE_HP = 50, PLATE_TIME = 1.4, MAX_HP = 100, GASMASK_DUR = 18;

export const PERKS = {
  quickfix: { id: "quickfix", name: "Quick Fix", short: "QF", desc: "Faster plating & instant health regen on elimination or down", col: "#34d399" },
  doubletime: { id: "doubletime", name: "Double Time", short: "DT", desc: "+40% Tac-Sprint stamina & faster crouch and slide movement", col: "#60a5fa" },
  ghost: { id: "ghost", name: "Ghost", short: "GH", desc: "Undetectable by enemy UAV sweeps while moving", col: "#a78bfa" },
  highalert: { id: "highalert", name: "High Alert", short: "HA", desc: "Pulses screen edge when enemies aim at you from outside your FOV", col: "#facc15" }
};
export const LOADOUT_DEFAULTS = { primary: "falcon", secondary: "vandal", perk: "quickfix", tactical: "smoke", skin: "contractor", camo: "standard" };

export const OPERATOR_SKINS = {
  contractor: {
    id: "contractor", name: "Dilly Contractor", desc: "Standard Zone Nine tactical rig", unlockLabel: "LVL 1",
    minLevel: 1, minWins: null, swatch: "#9a8866",
    style: { top: 0x9a8866, legs: 0x46494b, boots: 0x3a3026, skin: 0x9a7055, glove: 0x34312c, helmet: 0x7c7a5c, vest: 0x7d6e4f, pack: 0x5f5643, joint: 0x3a3833, headset: true, hat: "helmet", face: "bare", packType: "hydro", patch: 0xff7a45, belt: 0x4a4436, knee: 0x2a2a26 }
  },
  desert: {
    id: "desert", name: "Sand Viper", desc: "Arid tan desert recon fatigues", unlockLabel: "LVL 2",
    minLevel: 2, minWins: null, swatch: "#c7a97b",
    style: { top: 0xc7a97b, legs: 0x9b835e, boots: 0x5d4b34, skin: 0x9a7055, glove: 0x4a3f30, helmet: 0xb59b70, vest: 0xa68c64, pack: 0x85704f, joint: 0x473f33, headset: true, hat: "helmet", face: "goggles", packType: "hydro", patch: 0xf59e0b, belt: 0x6b5a42, knee: 0x4a4033, camo: 1, camoA: 0x9f855e, camoB: 0xd9c29c, camoC: 0x735e40, seed: 2.1 }
  },
  nightops: {
    id: "nightops", name: "Shadow Recon", desc: "Matte obsidian kit with cyan optics", unlockLabel: "LVL 4",
    minLevel: 4, minWins: null, swatch: "#2c343d",
    style: { top: 0x2c343d, legs: 0x1e2329, boots: 0x15181c, skin: 0x1d2024, glove: 0x1b1e23, helmet: 0x222830, vest: 0x272e36, pack: 0x1d2228, joint: 0x1c2026, headset: true, hat: "helmet", face: "goggles", packType: "assault", patch: 0x38bdf8, belt: 0x1f242b, knee: 0x16191d }
  },
  arctic: {
    id: "arctic", name: "Frost Spec-Ops", desc: "Winter white & slate alpine kit", unlockLabel: "LVL 6",
    minLevel: 6, minWins: null, swatch: "#cdd6df",
    style: { top: 0xcdd6df, legs: 0x8996a3, boots: 0x39414a, skin: 0x9a7055, glove: 0x444e58, helmet: 0xdce3ea, vest: 0x7c8a98, pack: 0x606c78, joint: 0x4e5863, headset: true, hat: "helmet", face: "goggles", packType: "assault", patch: 0x60a5fa, belt: 0x4a5562, knee: 0x3a434d, camo: 2, camoA: 0xaab6c2, camoB: 0xe6ecf2, camoC: 0x6a7682, seed: 4.7 }
  },
  crimson: {
    id: "crimson", name: "Bloodline Merc", desc: "Crimson & gunmetal strike armor", unlockLabel: "LVL 8",
    minLevel: 8, minWins: null, swatch: "#9e332b",
    style: { top: 0x9e332b, legs: 0x36393f, boots: 0x1f2124, skin: 0x232020, glove: 0x262426, helmet: 0x3b3e45, vest: 0x7a2620, pack: 0x4a2523, joint: 0x27282c, headset: true, hat: "helmet", face: "shades", packType: "assault", patch: 0xef4444, belt: 0x2c2e33, knee: 0x242629 }
  },
  gold: {
    id: "gold", name: "Dillion Executive", desc: "Championship obsidian & gold armor trim", unlockLabel: "1 WIN or LVL 10",
    minLevel: 10, minWins: 1, swatch: "#ffd166",
    style: { top: 0x222428, legs: 0x1a1c20, boots: 0x1a1815, skin: 0x9a7055, glove: 0x22201c, helmet: 0x282a2e, vest: 0xd4a438, pack: 0xb88c28, joint: 0x2c2a24, headset: true, hat: "helmet", face: "shades", packType: "assault", patch: 0xffd166, belt: 0xd4a438, knee: 0xb88c28 }
  }
};

export const WEAPON_CAMOS = {
  standard: { id: "standard", name: "Factory Standard", desc: "Default factory hardware finish", unlockLabel: "LVL 1", minLevel: 1, minKills: null, minWins: null, minPickles: null, swatch: "#6b7280", tint: null, metalness: null, roughness: null, emissive: null },
  woodland: { id: "woodland", name: "Woodland Olive", desc: "Matte forest drab tactical coat", unlockLabel: "LVL 2 or 3 KILLS", minLevel: 2, minKills: 3, minWins: null, minPickles: null, swatch: "#4d6b3c", tint: 0x4d6b3c, metalness: 0.25, roughness: 0.65, emissive: null },
  desert_tan: { id: "desert_tan", name: "Desert Tan", desc: "Flat dark earth ceramic coat", unlockLabel: "LVL 3 or 5 KILLS", minLevel: 3, minKills: 5, minWins: null, minPickles: null, swatch: "#c2a676", tint: 0xc2a676, metalness: 0.22, roughness: 0.6, emissive: null },
  cobalt: { id: "cobalt", name: "Cobalt Alloy", desc: "Anodized tactical cobalt alloy", unlockLabel: "LVL 5 or 10 KILLS", minLevel: 5, minKills: 10, minWins: null, minPickles: null, swatch: "#3b82f6", tint: 0x3b82f6, metalness: 0.62, roughness: 0.34, emissive: 0x0a1c3a },
  crimson_carbon: { id: "crimson_carbon", name: "Crimson Carbon", desc: "High-sheen crimson carbon lacquer", unlockLabel: "LVL 7 or 20 KILLS", minLevel: 7, minKills: 20, minWins: null, minPickles: null, swatch: "#b91c1c", tint: 0xb91c1c, metalness: 0.58, roughness: 0.3, emissive: 0x2a0808 },
  gold_pickle: { id: "gold_pickle", name: "Golden Pickle", desc: "Prestige 24k Dillion Group finish", unlockLabel: "1 WIN or 1 PICKLE", minLevel: null, minKills: null, minWins: 1, minPickles: 1, swatch: "#ffd166", tint: 0xffd166, metalness: 0.85, roughness: 0.2, emissive: 0x3a2804 }
};

export const CHALLENGES = [
  { id: "first_blood", name: "First Blood", desc: "Eliminate 3 rival contractors", stat: "kills", goal: 3, xp: 250 },
  { id: "deadeye", name: "Deadeye", desc: "Score 2 headshot eliminations", stat: "headshots", goal: 2, xp: 350 },
  { id: "contract_hunter", name: "Contract Hunter", desc: "Complete 2 field contracts", stat: "contracts", goal: 2, xp: 300 },
  { id: "vault_breaker", name: "Vault Breaker", desc: "Breach a locked Dillion Vault with a Keycard", stat: "vaults", goal: 1, xp: 400 },
  { id: "sky_hunter", name: "Sky Hunter", desc: "Shoot down an Attack Chopper", stat: "choppers", goal: 1, xp: 350 },
  { id: "zone_champion", name: "Zone Nine Champion", desc: "Win a match in Zone Nine", stat: "wins", goal: 1, xp: 600 }
];

// Buy Station catalog (spend match cash at green Buy Stations around POIs)
export const BUY_ITEMS = [
  { id: "plates", key: "1", name: "Armour Plate Bundle", desc: "+3 armour plates", cost: 600, col: "#7fd0ff" },
  { id: "gasmask", key: "2", name: "Tactical Gas Mask", desc: "18s automatic gas protection", cost: 1200, col: "#38bdf8" },
  { id: "selfrev", key: "3", name: "Self-Revive Kit", desc: "Revive yourself once when downed", cost: 1800, col: "#facc15" },
  { id: "uav", key: "4", name: "UAV Recon Sweep", desc: "Reveals all contractors on radar (25s)", cost: 2000, col: "#4ade80" },
  { id: "airstrike", key: "5", name: "Precision Airstrike", desc: "Twin jet bombing run on aimed spot (Press J)", cost: 2500, col: "#ff7a45" },
  { id: "loadout", key: "6", name: "Loadout Supply Drop", desc: "Legendary weapons + full kit dropped by air", cost: 3000, col: "#ffb52e" },
  { id: "buyback", key: "7", name: "Squad Redeploy", desc: "Redeploy an eliminated squadmate", cost: 1500, col: "#60a5fa", squadOnly: true }
];

// Drivable ground vehicles parked along roads & POIs
export const VEHICLES = {
  suv: { name: "Tactical 4×4", top: 24, rev: 9, acc: 11, turn: 2.0, hp: 520, w: 2.1, len: 4.5, h: 1.9, col: 0x4b533b, seats: 4 },
  atv: { name: "Sand Quad ATV", top: 27, rev: 8, acc: 15, turn: 2.6, hp: 260, w: 1.35, len: 2.3, h: 1.25, col: 0x8f7a54, seats: 2 },
  dilly: { name: "Dilly's Convertible", top: 30, rev: 11, acc: 14, turn: 2.35, hp: 380, w: 1.95, len: 4.4, h: 1.35, col: 0xc82828, seats: 2, open: true },
  boat: { name: "Harbor Patrol Skiff", top: 25, rev: 6, acc: 8.5, turn: 1.45, hp: 440, w: 2.3, len: 6.4, h: 1.5, col: 0x30475e, seats: 4, open: true, water: true }
};
VEHICLES.atv.open = true;
// Seat layout per vehicle (seat 0 = driver). Local offsets: x = right, z = toward the rear (vehicles face -z),
// y = seated hip height above the vehicle origin. Passengers (seat > 0) can aim and fire; noAds = no aiming down sights.
export const SEATS = {
  suv: [{ n: "Driver", x: -0.45, y: 0.5, z: 0.05 }, { n: "Front passenger", x: 0.82, y: 0.95, z: 0.05 }, { n: "Rear left", x: -0.82, y: 0.95, z: 1.15 }, { n: "Rear right", x: 0.82, y: 0.95, z: 1.15 }],
  atv: [{ n: "Driver", x: 0, y: 0.32, z: 0.05 }, { n: "Rear seat", x: 0, y: 0.48, z: 0.62, noAds: true }],
  dilly: [{ n: "Driver", x: -0.34, y: 0.14, z: 0.25 }, { n: "Passenger", x: 0.34, y: 0.14, z: 0.25 }],
  boat: [{ n: "Helm", x: 0, y: 0.55, z: 0.2 }, { n: "Bow left", x: -0.55, y: 0.55, z: -1.5 }, { n: "Bow right", x: 0.55, y: 0.55, z: -1.5 }, { n: "Stern", x: 0, y: 0.55, z: 1.9 }]
};

export const CONTRACTS = {
  bounty: { name: "Bounty", reward: 2000, dur: 120, col: "#ffd166", desc: "Eliminate the marked rival contractor" },
  scavenger: { name: "Scavenger", reward: 1800, dur: 180, col: "#fb923c", desc: "Open 3 marked supply crates" },
  recon: { name: "Recon Uplink", reward: 1500, dur: 150, col: "#38bdf8", desc: "Secure the flare to reveal the next safe zone" }
};

// loot tier weights per POI tier (1 = outskirts .. 4 = compound)
export const LOOT_TIERS = {
  1: { rarity: [[0, 52], [1, 30], [2, 13], [3, 4], [4, 1]], kind: [["weapon", 40], ["ammo", 11], ["cash", 15], ["plate", 14], ["bandage", 10], ["medkit", 3], ["frag", 4], ["smoke", 3]] },
  2: { rarity: [[0, 32], [1, 35], [2, 22], [3, 9], [4, 2]], kind: [["weapon", 42], ["ammo", 9], ["cash", 15], ["plate", 15], ["bandage", 7], ["medkit", 4], ["frag", 4], ["smoke", 2], ["stim", 2]] },
  3: { rarity: [[0, 18], [1, 30], [2, 28], [3, 16], [4, 8]], kind: [["weapon", 43], ["ammo", 7], ["cash", 15], ["plate", 15], ["bandage", 5], ["medkit", 5], ["frag", 4], ["gasmask", 2], ["smoke", 1], ["stim", 3]] },
  4: { rarity: [[0, 0], [1, 12], [2, 34], [3, 34], [4, 20]], kind: [["weapon", 44], ["ammo", 6], ["cash", 14], ["plate", 13], ["medkit", 6], ["frag", 5], ["gasmask", 5], ["selfrev", 4], ["stim", 3]] }
};
export const WEAPON_WEIGHTS = [["warden", 10], ["viper", 9], ["marshal", 7], ["hornet", 11], ["vandal", 10], ["falcon", 12], ["kestrel", 9], ["ridge", 7], ["breaker", 8], ["sawed", 6], ["lynx", 6], ["vigil", 5]];

// gas circle schedule: wait (s), shrink (s), radius at end (m), damage per second outside
export const GAS_STAGES = [
  { wait: 90, shrink: 60, r: 620, dps: 1 },
  { wait: 60, shrink: 45, r: 360, dps: 2 },
  { wait: 45, shrink: 40, r: 200, dps: 4 },
  { wait: 35, shrink: 35, r: 105, dps: 7 },
  { wait: 30, shrink: 30, r: 45, dps: 11 },
  { wait: 25, shrink: 30, r: 0, dps: 18 }
];
export const GAS_START_R = 1150;

export const RESURGENCE_GAS = [
  { wait: 48, shrink: 32, r: 420, dps: 2 },
  { wait: 38, shrink: 28, r: 250, dps: 3 },
  { wait: 32, shrink: 24, r: 140, dps: 5 },
  { wait: 26, shrink: 22, r: 60, dps: 9 },
  { wait: 20, shrink: 22, r: 0, dps: 16 }
];
export const RESURGENCE_START_R = 680;

export const CALLSIGNS = ["Viper", "Kestrel", "Nomad", "Rook", "Banshee", "Sable", "Tusk", "Wraith", "Juno", "Havoc", "Ember", "Mako", "Onyx", "Drift", "Cinder", "Quill",
  "Bishop", "Torque", "Rivet", "Gannet", "Lynx", "Pike", "Mosaic", "Sparrow", "Brick", "Halcyon", "Talon", "Saber", "Ghostline", "Flint", "Moth", "Ratchet",
  "Bramble", "Cobalt", "Dune", "Fennec", "Gristle", "Hatchet", "Ibex", "Jackal", "Kiln", "Lumen", "Marlin", "Nettle", "Osprey", "Piston", "Quarry", "Rumble", "Skiff", "Thistle", "Umber", "Vesper"];

// bot skill. aimErr deg initial error, react s, spot m, burst rounds, track aim speed, heal eagerness, acc trigger discipline,
// hs head-aim chance, rcomp recoil control 0..1, lag s behind movers, settle error decay /s, damp aim spring (lower = more overshoot),
// fov half-angle rad, hear range mul, cover use chance, strafe skill, think s between decisions
export const DIFFICULTY = {
  easy: { aimErr: 4.6, react: 0.8, spot: 70, burst: 3, track: 0.6, heal: 0.35, acc: 0.55, hs: 0.07, rcomp: 0.3, lag: 0.27, settle: 1.0, damp: 0.5, fov: 1.15, hear: 0.7, cover: 0.3, strafe: 0.45, think: 0.32 },
  normal: { aimErr: 2.9, react: 0.5, spot: 95, burst: 5, track: 0.8, heal: 0.45, acc: 0.8, hs: 0.22, rcomp: 0.6, lag: 0.12, settle: 1.5, damp: 0.6, fov: 1.3, hear: 1, cover: 0.65, strafe: 0.75, think: 0.24 },
  hard: { aimErr: 1.8, react: 0.32, spot: 120, burst: 7, track: 1.05, heal: 0.55, acc: 1.0, hs: 0.38, rcomp: 0.8, lag: 0.09, settle: 2.2, damp: 0.68, fov: 1.45, hear: 1.25, cover: 0.9, strafe: 1, think: 0.18 }
};

// radio chatter subtitles (Zone Nine control, the Dillion Group)
export const RADIO = {
  plane: ["Control: Zone Nine tournament is live. Contractors, stand by at the ramp.", "Pilot: Green light. Jump when ready.", "Control: The Dillion Group wishes you a profitable afternoon."],
  stage: ["Control: The zone is collapsing. Move to the marked area.", "Control: Gas is spreading. Rotate now.", "Control: Final zones. Keep your head down."],
  near: ["Control: Shots fired nearby.", "Control: Hostile contractors in your area."],
  kill: ["Control: Contractor eliminated. Bounty credited.", "Control: Target down. Keep moving."],
  uav: "Control: UAV overhead. Sweeping Zone Nine for hostile transponders.",
  loadout: "Pilot: Loadout crate away. Watch for red smoke.",
  freeLoadout: "Control: Public Loadout Supply Drop inbound near the safe zone.",
  bountyHunted: "Control: Warning — a rival contractor has a bounty contract on you!",
  teamWipe: "Control: Squad wiped. Nice work, contractor.",
  airstrike: "Strike-1: Copy target mark. Twin jets inbound hot — danger close!",
  pitEnter: "Warden: Welcome to The Pit. Win this 1v1 and you earn a ticket back to the sky.",
  pitWin: "Warden: Pit winner cleared for redeployment. Back in the fight, contractor!",
  contractStart: { bounty: "Control: Bounty contract active. Hunt the marked target.", scavenger: "Control: Scavenger contract online. Hit all three supply crates.", recon: "Control: Recon uplink live. Hold the flare to decrypt the next safe zone." },
  contractDone: "Control: Contract complete. Payout transferred to your account.",
  pickle: "Control: ...is that a golden pickle? Someone at head office has a sense of humour.",
  resurgenceOn: "Control: Resurgence active — stay alive to redeploy fallen squadmates.",
  resurgenceOff: "Control: Resurgence disabled. All future eliminations are permanent.",
  fireSale: "Control: Fire Sale active! Buy Station prices slashed for 55 seconds.",
  jailbreak: "Control: Jailbreak! All eliminated contractors cleared for sky-drop.",
  chopperIn: "Control: Hostile Attack Chopper entering Zone Nine. Shoot it down for high-tier loot.",
  chopperDown: "Control: Attack Chopper down! Secure the supply cache at the crash site.",
  vaultOpen: "Control: Vault breached! High-value Dillion gear unlocked inside."
};
