// DILLY NITE — match simulation. Pure game state + fixed-step update (no THREE / DOM), so it runs
// headless in Node. Humans and bots both drive their player through the same input struct (p.inp);
// the sim outputs state plus an event queue (M.events) that render/audio/hud drain each frame,
// and a short human-readable kill/feed log (M.feed).
//
// Conventions: yaw forward = (-sin yaw, -cos yaw); pitch > 0 looks up. Player states:
// "bus" | "fall" (skydive) | "glide" | "ground" | "dead". Hotbar = 6 slots, slot 0 is the pickaxe.
import { clamp, lerp, mulberry32, rayBox, raySphere } from "./util.js?v=20261208233859";
import {
  GRID, GRID_H, HALF, SEA, RARITIES, WEAPONS, HEALS, AMMO_CAPS, MATS, MAT_LIST,
  BUILD_PIECES, STORM_PHASES, EMOTES
} from "./data.js?v=20261208233859";
import {
  terrainH, groundAt, raycastWorld, computeBuildSlot, placeBuild, damageBuild, editBuildWall, collideWorld, EDIT_NAMES
} from "./world.js?v=20261208233859";

export const DT = 1 / 60;
const GRAV = 24;
const GRAV_FALL = 29;          // a little heavier on the way down: snappier, less floaty jumps
const JUMP_V = 7.6;
// movement feel: linear accel / decel (reaches run speed in ~70 ms, stops in ~60 ms; no ice-skating),
// real air control (excess momentum from a slide-jump bleeds off slowly), coyote time and jump buffering
const GROUND_ACC = 80, GROUND_DEC = 95, AIR_ACC = 24, AIR_DRAG = 1.2, AIR_BLEED = 2.5;
const FIRE_BUF_T = 0.16;
const RAD = 0.38;
export const STAND_H = 1.8;
export const CROUCH_H = 1.3;
const RUN = 5.9, SPRINT = 7.0, TAC_SPRINT = 9.0, CROUCH_SPD = 3.2, ADS_SPD = 3.9, HEAL_SPD = 2.7;
const SLIDE_MIN_SPD = 5.5, SLIDE_INIT_SPD = 10.6, SLIDE_MAX_SPD = 13.6, SLIDE_DUR = 0.95;
const COYOTE_TIME = 0.13, JUMP_BUF_TIME = 0.14;
const STAMINA_MAX = 100, STAMINA_DRAIN = 25, STAMINA_REGEN = 34, STAMINA_DELAY = 1.15;
const BUS_Y = 235, BUS_SPEED = 46, BUS_HALF = 700, BUS_JUMP_R = 600;
const GLIDE_AGL = 55;
const ISLAND_R = 660;
const MAX_HP = 100, MAX_SHIELD = 100;
const HARVEST_MUL = 1.5;
const PICK_RANGE = 3.4;
const BUILD_COST = 10;
const TURBO_CD = 0.09;
const ACT_LABEL = { reload: "Reloading", chest: "Opening Chest", llama: "Cracking Golden Jar", drop: "Claiming Supply Drop" };
const WEAPON_WEIGHTS = { ar: 22, burst: 10, pump: 14, tac: 12, smg: 16, pistol: 14, bolt: 6, rpg: 4 };
const HEAL_WEIGHTS = { bandage: 28, mini: 28, medkit: 14, bigpot: 14, slurp: 9, chug: 3 };
const HEAL_COUNT = { bandage: 5, mini: 3, medkit: 1, bigpot: 1, slurp: 1, chug: 1 };
const PICKAXE_ITEM = () => ({ type: "pickaxe", kind: "pickaxe", id: "pickaxe", name: "Harvesting Tool" });

export function emptyInput() {
  return {
    mx: 0, mz: 0, yaw: 0, pitch: 0,
    fire: false, ads: false, sprint: false, crouch: false,
    // edge-triggered (cleared by step after being consumed)
    jump: false, reload: false, interact: false, slot: -1, build: null, rot: false, matNext: false, mat: null,
    edit: false, emote: null, thank: false, drop: false, pick: 0, // pick: uid of a specific floor item to take
    // optional crosshair target (third-person parallax fix): when aimOn, shots / pickaxe / edits go from the eye
    // toward (aimX, aimY, aimZ) instead of straight along yaw/pitch. Movement and build placement keep yaw/pitch.
    aimOn: false, aimX: 0, aimY: 0, aimZ: 0
  };
}
function clearEdges(inp) {
  inp.jump = false; inp.reload = false; inp.interact = false; inp.slot = -1; inp.build = null; inp.rot = false;
  inp.matNext = false; inp.mat = null; inp.edit = false; inp.emote = null; inp.thank = false; inp.drop = false; inp.pick = 0;
}

function ev(M, type, o = {}) {
  o.type = type; o.t = M.t; M.events.push(o);
  if (M.events.length > 6000) M.events.splice(0, 2000);
  return o;
}
function feed(M, text, kind = "info", extra = {}) {
  const f = Object.assign({ t: M.t, text, kind }, extra);
  M.feed.push(f);
  if (M.feed.length > 40) M.feed.shift();
  ev(M, "feed", { text, kind, entry: f });
  return f;
}

// small rng helpers -------------------------------------------------------------------------------
function weighted(rng, table) {
  let tot = 0; for (const k in table) tot += table[k];
  let r = rng() * tot;
  for (const k in table) { r -= table[k]; if (r <= 0) return k; }
  return Object.keys(table)[0];
}
function rollRarity(rng, bias = 0) {
  let tot = 0; for (const R of RARITIES) tot += R.weight;
  let r = rng() * tot, idx = 0;
  for (let i = 0; i < RARITIES.length; i++) { r -= RARITIES[i].weight; if (r <= 0) { idx = i; break; } }
  return clamp(idx + bias, 0, RARITIES.length - 1);
}

// ---------------------------------------------------------------------------------------------
// match
export function createMatch(W, opts = {}) {
  const seed = (opts.seed != null ? opts.seed : (Math.random() * 2 ** 31) | 0) >>> 0;
  // A match owns the world's mutable state: reset builds / props so rematches on one W are clean.
  W.builds.clear();
  if (W._buildGrid) W._buildGrid.clear();
  W.version = (W.version || 0) + 1;
  for (const pr of W.props) { pr.hp = pr.maxHp; pr.destroyed = false; pr.hitT = 0; }
  for (const c of W.chests) c.opened = false;
  for (const l of W.llamas) l.opened = false;

  const M = {
    W, seed, rng: mulberry32(seed), lrng: mulberry32(seed ^ 0x51ed1), t: 0, mode: opts.mode || "solo",
    bus: null, storm: null, players: [], items: [], igrid: new Map(),
    chests: W.chests.map((c) => ({ id: c.id, poiId: c.poiId, x: c.x, y: c.y, z: c.z, yaw: c.yaw || 0, opened: false, openedBy: 0 })),
    llamas: W.llamas.map((l) => ({ id: l.id, x: l.x, y: l.y, z: l.z, yaw: l.yaw || 0, opened: false, openedBy: 0 })),
    supplyDrops: [], rockets: [], events: [], feed: [], nextId: 1, alive: 0, total: 0, over: false, winner: null,
    botCount: opts.botCount != null ? opts.botCount : 49,
    stormScale: opts.stormScale != null ? opts.stormScale : 1.6,
    stormOn: opts.storm !== false,
    stats: { shots: 0, builds: 0, chests: 0, elims: 0, harvested: 0 },
    growing: [], bgrid: new Map(), boxGrid: new Map(), lastKilled: null
  };
  M.crates = M.chests; // contract alias
  // static box grid (terrain-independent support checks for builds)
  for (const bx of W.boxes) {
    for (let cx = Math.floor(bx.minX / 16); cx <= Math.floor(bx.maxX / 16); cx++)
      for (let cz = Math.floor(bx.minZ / 16); cz <= Math.floor(bx.maxZ / 16); cz++) {
        const k = cx * 4096 + cz; let L = M.boxGrid.get(k); if (!L) M.boxGrid.set(k, (L = [])); L.push(bx);
      }
  }
  // floor loot
  for (const s of W.lootSpots) {
    if (M.lrng() > 0.78) continue;
    const y = groundAt(W, s.x, s.z, s.y + 0.6);
    spawnLootAt(M, s.x, y, s.z, s.tier || 0);
  }
  makeBus(M);
  initStorm(M);
  return M;
}

// ---------------------------------------------------------------------------------------------
// players
export function addPlayer(M, name, o = {}) {
  const id = M.nextId++;
  const p = {
    id, name: name || ("Player" + id), bot: !!o.bot, human: !!o.human, team: id,
    x: 0, y: BUS_Y, z: 0, vx: 0, vy: 0, vz: 0, yaw: o.yaw || 0, pitch: 0, speed: 0,
    st: "bus", onGround: false, crouch: false, sprint: false, tacSprint: false, ads: false, adsT: 0,
    stamina: STAMINA_MAX, staminaCd: 0,
    sliding: false, slideT: 0, slideCd: 0, slideVx: 0, slideVz: 0,
    mantleT: 0, mantleDur: 0.32, mantleX0: 0, mantleY0: 0, mantleZ0: 0, mantleX1: 0, mantleY1: 0, mantleZ1: 0,
    coyoteT: 0, jumpBufT: 0, wasCrouch: false,
    hp: MAX_HP, shield: 0, slurpLeft: 0, slurpT: 0,
    slots: [PICKAXE_ITEM(), null, null, null, null, null], slot: 0,
    ammo: { light: 0, medium: 0, heavy: 0, shells: 0, rockets: 0 },
    mats: { wood: 0, brick: 0, metal: 0 }, mat: "wood",
    buildMode: false, buildPiece: "wall", buildRot: 0, buildCd: 0, lastBuildKey: null,
    act: null, cd: 0, bloom: 0, bloomAcc: 0, recoil: 0, fsaReady: false, lastWeaponCls: null,
    trig: false, burstLeft: 0, burstT: 0, lastShotT: -99,
    swingCd: 0, swingT: 0, lastSwingT: -99, weakPoint: null,
    emote: null, emoteT: 0, emoteElapsed: 0,
    inStorm: false, stormTick: 0, lastDmgT: -99, lastAtk: 0, lastAtkT: -99, hurtT: -99,
    kills: 0, elims: 0, dmg: 0, harvested: 0, buildsPlaced: 0, chestsOpened: 0, place: 0, eliminatedBy: null, deathT: 0,
    thanked: false, landT: -99, padT: -99, fallT: 0, airVy: 0, god: !!o.god,
    fireBuf: 0, bq: -1, bpit: 0, aimOn: false, aimX: 0, aimY: 0, aimZ: 0,
    loadout: o.loadout || null, inp: emptyInput(), ai: null
  };
  if (M.bus) { p.x = M.bus.x; p.y = M.bus.y; p.z = M.bus.z; }
  M.players.push(p);
  M.alive++; M.total = M.players.length;
  return p;
}
export const isAlive = (p) => p.st !== "dead";
export function eyeY(p) { return p.y + (p.st === "ground" ? (p.sliding ? 0.92 : p.crouch ? 1.15 : 1.6) : 1.2); }
export function curSlotItem(p) { return p && p.slots ? p.slots[p.slot] || null : null; }
export function curWeapon(p) { const it = curSlotItem(p); return it && it.type === "weapon" ? it : null; }
export function aimDir(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}
// Direction a player's shots / swings travel: from the eye toward the crosshair target when the view layer
// supplied one (over-the-shoulder camera parallax), else straight along yaw/pitch.
export function aimVec(p) {
  if (p.aimOn) {
    const dx = p.aimX - p.x, dy = p.aimY - eyeY(p), dz = p.aimZ - p.z, l = Math.hypot(dx, dy, dz);
    if (l > 1.2) {
      const fx = dx / l, fy = dy / l, fz = dz / l, a = aimDir(p.yaw, p.pitch);
      // never more than ~35 degrees off the view direction (target right behind a corner of the camera)
      if (fx * a[0] + fy * a[1] + fz * a[2] > 0.82) return [fx, fy, fz];
    }
  }
  return aimDir(p.yaw, p.pitch);
}
// Crosshair trace for the view layer: first world / player hit along a ray (players included, shooter skipped).
export function aimTrace(M, p, ox, oy, oz, dx, dy, dz, maxD = 300) {
  const hw = raycastWorld(M.W, ox, oy, oz, dx, dy, dz, maxD);
  const wd = hw ? hw.dist : maxD;
  const hp = rayPlayers(M, p, ox, oy, oz, dx, dy, dz, wd);
  if (hp) return { dist: hp.t, kind: "player", p: hp.p, head: hp.head };
  return hw ? { dist: hw.dist, kind: hw.kind, build: hw.build || null, prop: hw.prop || null } : null;
}

// ---------------------------------------------------------------------------------------------
// the Brine Blimp (internally: bus)
function makeBus(M) {
  const r = M.rng, a = r() * Math.PI * 2, off = (r() - 0.5) * 380;
  const dx = Math.cos(a), dz = Math.sin(a);
  const cx = -dz * off, cz = dx * off;
  const ax = cx - dx * BUS_HALF, az = cz - dz * BUS_HALF, bx = cx + dx * BUS_HALF, bz = cz + dz * BUS_HALF;
  M.bus = { ax, az, bx, bz, dx, dz, len: BUS_HALF * 2, s: 0, speed: BUS_SPEED, x: ax, y: BUS_Y, z: az, vx: dx * BUS_SPEED, vz: dz * BUS_SPEED,
    active: true, canJump: false, doorsOpen: false, name: "the Brine Blimp" };
}
function updateBus(M, dt) {
  const B = M.bus;
  if (!B.active) return;
  B.s += B.speed * dt;
  B.x = B.ax + B.dx * B.s; B.z = B.az + B.dz * B.s;
  const r = Math.hypot(B.x, B.z);
  const wasOpen = B.canJump;
  B.canJump = r < BUS_JUMP_R || (B.s > B.len * 0.5 && r < BUS_JUMP_R + 30);
  if (B.canJump && !wasOpen && !B.doorsOpen) { B.doorsOpen = true; ev(M, "busDoors", {}); feed(M, "The Brine Blimp hatch is open — jump when ready!", "system"); }
  // auto-eject anyone still aboard once we leave island airspace on the far side
  if (B.s > B.len * 0.5 && r > BUS_JUMP_R - 20) {
    for (const p of M.players) if (p.st === "bus") jumpFromBus(M, p, true);
  }
  if (B.s >= B.len) { B.active = false; B.canJump = false; ev(M, "busGone", {}); }
}
export function thankBusDriver(M, p) {
  if (!p || p.thanked || p.st !== "bus") return false;
  p.thanked = true;
  ev(M, "thank", { pid: p.id });
  feed(M, `${p.name} saluted the pilot`, "thank", { pid: p.id });
  return true;
}
export function jumpFromBus(M, p, force = false) {
  if (!p || p.st !== "bus") return false;
  const B = M.bus;
  if (!force && !B.canJump) return false;
  p.st = "fall"; p.fallT = 0;
  p.x = B.x - B.dx * 2; p.z = B.z - B.dz * 2; p.y = B.y - 4;
  p.vx = B.dx * 8; p.vz = B.dz * 8; p.vy = -6;
  p.yaw = Math.atan2(-B.dx, -B.dz);
  ev(M, "busJump", { pid: p.id, x: p.x, y: p.y, z: p.z, auto: !!force });
  return true;
}

// ---------------------------------------------------------------------------------------------
// storm
function initStorm(M) {
  const r0 = HALF * 1.45;
  M.storm = {
    phase: 0, state: "form", t: 0, dur: 0, cx: 0, cz: 0, r: r0, nx: 0, nz: 0, nr: r0, ox: 0, oz: 0, or: r0,
    shrinking: false, done: false, dps: 1, active: M.stormOn
  };
  // the eye forms once the Blimp has crossed most of the island
  M.storm.t = M.storm.dur = (M.bus.len / M.bus.speed) + 30;
}
function pickNextCircle(M, phase) {
  const S = M.storm, P = STORM_PHASES[phase], rng = M.rng;
  const nr = P.endR;
  let maxOff = Math.max(0, S.r - nr);
  if (phase === 0) maxOff = Math.min(maxOff, 560 - nr * 0.9);
  for (let k = 0; k < 12; k++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * maxOff * 0.85;
    const nx = S.cx + Math.cos(a) * d, nz = S.cz + Math.sin(a) * d;
    if (Math.hypot(nx, nz) + nr * 0.4 < 600 || k === 11) { S.nx = nx; S.nz = nz; break; }
  }
  S.nr = nr;
}
function beginWait(M, phase) {
  const S = M.storm, P = STORM_PHASES[phase];
  S.phase = phase; S.state = "wait"; S.shrinking = false; S.done = false;
  S.t = S.dur = P.wait * M.stormScale; S.dps = phase > 0 ? STORM_PHASES[phase - 1].dps : 1;
  pickNextCircle(M, phase);
  ev(M, "stormPhase", { phase, nx: S.nx, nz: S.nz, nr: S.nr });
  feed(M, `Storm eye forming — phase ${phase + 1}`, "storm");
  if (phase >= 1 && phase <= 3) {
    const a = M.rng() * Math.PI * 2, d = Math.sqrt(M.rng()) * S.nr * 0.7;
    spawnSupplyDrop(M, S.nx + Math.cos(a) * d, S.nz + Math.sin(a) * d);
  }
}
function updateStorm(M, dt) {
  const S = M.storm;
  if (!S.active || S.done) return;
  S.t -= dt;
  if (S.state === "form") { if (S.t <= 0) beginWait(M, 0); return; }
  if (S.state === "wait") {
    if (S.t <= 0) {
      const P = STORM_PHASES[S.phase];
      S.state = "shrink"; S.shrinking = true; S.t = S.dur = P.shrink * M.stormScale;
      S.ox = S.cx; S.oz = S.cz; S.or = S.r; S.dps = P.dps;
      ev(M, "stormShrink", { phase: S.phase });
      feed(M, "The storm is closing in!", "storm");
    }
    return;
  }
  if (S.state === "shrink") {
    const k = clamp(1 - S.t / S.dur, 0, 1);
    S.cx = lerp(S.ox, S.nx, k); S.cz = lerp(S.oz, S.nz, k); S.r = lerp(S.or, S.nr, k);
    if (S.t <= 0) {
      S.cx = S.nx; S.cz = S.nz; S.r = S.nr;
      if (S.phase + 1 < STORM_PHASES.length) beginWait(M, S.phase + 1);
      else { S.state = "done"; S.done = true; S.shrinking = false; S.t = 0; ev(M, "stormDone", {}); }
    }
  }
}
// Jump the storm to the start of `phase` ("wait" by default, or "shrink"); tLeft = seconds left in that state.
export function advanceStormTo(M, phase, state = "wait", tLeft = null) {
  const S = M.storm;
  phase = clamp(phase | 0, 0, STORM_PHASES.length - 1);
  S.active = true;
  if (phase > 0) {
    const prevR = STORM_PHASES[phase - 1].endR;
    if (S.r > prevR) { if (S.nr <= prevR + 1) { S.cx = S.nx; S.cz = S.nz; } S.r = prevR; }
  }
  beginWait(M, phase);
  if (state === "shrink") {
    S.t = 0; updateStorm(M, 0);
    if (tLeft != null) S.t = S.dur = Math.max(0.01, tLeft);
  } else S.t = Math.max(0.01, tLeft != null ? tLeft : 3);
  return S;
}
function stormDamage(M, p, dt) {
  const S = M.storm;
  if (!S.active || S.state === "form") { p.inStorm = false; return; }
  const d = Math.hypot(p.x - S.cx, p.z - S.cz);
  p.inStorm = d > S.r;
  if (!p.inStorm) { p.stormTick = 0; return; }
  p.stormTick += dt;
  if (p.stormTick >= 1) { p.stormTick -= 1; damage(M, p, S.dps, null, "storm", { storm: true }); }
}

// ---------------------------------------------------------------------------------------------
// loot / items
const icell = (x, z) => ((Math.floor(x / 8) + 4096) << 13) | (Math.floor(z / 8) + 4096);
export function addItem(M, it) {
  it.uid = M.nextId++; it.gone = false; it.kind = it.type; it.spawnT = M.t;
  M.items.push(it);
  const k = icell(it.x, it.z); let L = M.igrid.get(k); if (!L) M.igrid.set(k, (L = [])); L.push(it);
  ev(M, "item", { item: it });
  return it;
}
function removeItem(M, it) {
  if (it.gone) return;
  it.gone = true;
  const L = M.igrid.get(icell(it.x, it.z)); if (L) { const i = L.indexOf(it); if (i >= 0) L.splice(i, 1); }
  ev(M, "itemGone", { item: it });
  // compact occasionally
  if (M.items.length > 900) M.items = M.items.filter((q) => !q.gone);
}
export function itemsNear(M, x, z, rad, out = []) {
  out.length = 0;
  for (let i = Math.floor((x - rad) / 8); i <= Math.floor((x + rad) / 8); i++)
    for (let j = Math.floor((z - rad) / 8); j <= Math.floor((z + rad) / 8); j++) {
      const L = M.igrid.get(((i + 4096) << 13) | (j + 4096)); if (!L) continue;
      for (const it of L) if ((it.x - x) ** 2 + (it.z - z) ** 2 < rad * rad) out.push(it);
    }
  return out;
}
export function itemLabel(it) {
  if (!it) return "";
  if (it.type === "weapon") return `${RARITIES[it.rarity].name} ${WEAPONS[it.id].name}`;
  if (it.type === "heal") return `${HEALS[it.id].name}${it.count > 1 ? " ×" + it.count : ""}`;
  if (it.type === "ammo") return `${AMMO_CAPS[it.id].name} ×${it.count}`;
  if (it.type === "mat") return `${MATS[it.id].name} ×${it.count}`;
  return String(it.id);
}
export function makeWeaponItem(id, rarity) {
  const w = WEAPONS[id];
  const r = clamp(rarity, w.minRar, w.maxRar);
  return { type: "weapon", id, rarity: r, mag: w.mag, count: 1 };
}
export function makeHealItem(id, count) {
  return { type: "heal", id, rarity: HEALS[id].rarity, count: count != null ? count : HEAL_COUNT[id] };
}
function rollWeapon(rng, bias) { return makeWeaponItem(weighted(rng, WEAPON_WEIGHTS), rollRarity(rng, bias)); }
function rollHeal(rng) { const id = weighted(rng, HEAL_WEIGHTS); return makeHealItem(id); }
function ammoItem(id, mul = 2) { return { type: "ammo", id, count: AMMO_CAPS[id].drop * mul }; }
function spawnLootAt(M, x, y, z, tier) {
  const r = M.lrng(), rng = M.lrng;
  if (r < 0.46) {
    const w = rollWeapon(rng, tier >= 2 ? 1 : 0);
    addItem(M, Object.assign(w, { x, y, z }));
    addItem(M, Object.assign(ammoItem(WEAPONS[w.id].ammo, 2), { x: x + 0.7, y, z: z + 0.4 }));
  } else if (r < 0.72) addItem(M, Object.assign(rollHeal(rng), { x, y, z }));
  else if (r < 0.92) addItem(M, Object.assign(ammoItem(weighted(rng, { light: 5, medium: 5, heavy: 2, shells: 4, rockets: 1 }), 2), { x, y, z }));
  else addItem(M, { type: "mat", id: MAT_LIST[(rng() * 3) | 0], count: 30, x, y, z });
}
function spill(M, x, y, z, list, rad = 1.3) {
  const W = M.W;
  list.forEach((it, k) => {
    const a = (k / Math.max(1, list.length)) * Math.PI * 2 + 0.4 + M.lrng() * 0.3;
    const ix = x + Math.cos(a) * rad, iz = z + Math.sin(a) * rad;
    const iy = Math.max(groundAt(W, ix, iz, y + 1.2), SEA - 1);
    addItem(M, Object.assign(it, { x: ix, y: iy, z: iz }));
  });
}
export function openChest(M, p, c) {
  if (!c || c.opened) return false;
  c.opened = true; c.openedBy = p ? p.id : 0;
  const wc = M.W.chests.find((q) => q.id === c.id); if (wc) wc.opened = true;
  const rng = M.lrng;
  const w = rollWeapon(rng, 1);
  const list = [w, ammoItem(WEAPONS[w.id].ammo, 3), rng() < 0.6 ? rollHeal(rng) : ammoItem(weighted(rng, { light: 3, medium: 3, shells: 2, heavy: 1 }), 2),
    { type: "mat", id: MAT_LIST[(rng() * 3) | 0], count: 30 }];
  if (rng() < 0.3) list.push(rollHeal(rng));
  spill(M, c.x, c.y, c.z, list, 1.2);
  if (p) { p.chestsOpened++; }
  M.stats.chests++;
  ev(M, "chest", { chest: c, pid: p ? p.id : 0, x: c.x, y: c.y, z: c.z });
  return true;
}
export function openLlama(M, p, l) {
  if (!l || l.opened) return false;
  l.opened = true; l.openedBy = p ? p.id : 0;
  const wl = M.W.llamas.find((q) => q.id === l.id); if (wl) wl.opened = true;
  const list = [
    { type: "mat", id: "wood", count: 200 }, { type: "mat", id: "brick", count: 200 }, { type: "mat", id: "metal", count: 200 },
    ammoItem("light", 6), ammoItem("medium", 6), ammoItem("heavy", 4), ammoItem("shells", 6), ammoItem("rockets", 2),
    makeHealItem("bigpot", 2), makeHealItem("medkit", 2)
  ];
  spill(M, l.x, l.y, l.z, list, 1.8);
  ev(M, "llama", { llama: l, pid: p ? p.id : 0, x: l.x, y: l.y, z: l.z });
  if (p) feed(M, `${p.name} cracked open a Golden Jar`, "loot", { pid: p.id });
  return true;
}
export function spawnSupplyDrop(M, x, z) {
  const W = M.W;
  const gy = Math.max(groundAt(W, x, z, 400), SEA);
  const d = { id: M.nextId++, x, y: gy + 150, z, gy, vy: -6.5, landed: false, opened: false, claimed: false, claimedBy: 0 };
  M.supplyDrops.push(d);
  ev(M, "supplyDrop", { drop: d, x, z });
  feed(M, "A supply drop is falling!", "loot");
  return d;
}
export function claimSupplyDrop(M, p, d) {
  if (!d || d.opened) return false;
  d.opened = true; d.claimed = true; d.claimedBy = p ? p.id : 0;
  const rng = M.lrng;
  const w = rollWeapon(rng, 4);
  const w2 = rollWeapon(rng, 3);
  const list = [w, ammoItem(WEAPONS[w.id].ammo, 3), w2, ammoItem(WEAPONS[w2.id].ammo, 2), makeHealItem("chug", 1), makeHealItem("bigpot", 2),
    { type: "mat", id: "metal", count: 100 }];
  spill(M, d.x, d.y, d.z, list, 1.6);
  ev(M, "dropClaim", { drop: d, pid: p ? p.id : 0, x: d.x, y: d.y, z: d.z });
  return true;
}
function updateDrops(M, dt) {
  for (const d of M.supplyDrops) {
    if (d.landed) continue;
    d.y += d.vy * dt;
    if (d.y <= d.gy) { d.y = d.gy; d.landed = true; ev(M, "dropLand", { drop: d, x: d.x, y: d.y, z: d.z }); }
  }
}
// Put an item into the hotbar / pouches. Returns true when (fully or partly) taken.
function takeItem(M, p, it, forceSwap = true) {
  if (it.type === "ammo") {
    const cap = AMMO_CAPS[it.id].max, room = cap - p.ammo[it.id]; if (room <= 0) return false;
    const n = Math.min(room, it.count); p.ammo[it.id] += n; it.count -= n;
    ev(M, "pickup", { pid: p.id, item: it, n });
    if (it.count <= 0) removeItem(M, it); else ev(M, "itemChanged", { item: it });
    return true;
  }
  if (it.type === "mat") {
    const room = MATS[it.id].max - p.mats[it.id]; if (room <= 0) return false;
    const n = Math.min(room, it.count); p.mats[it.id] += n; it.count -= n;
    ev(M, "pickup", { pid: p.id, item: it, n });
    if (it.count <= 0) removeItem(M, it); else ev(M, "itemChanged", { item: it });
    return true;
  }
  if (it.type === "heal") {
    const H = HEALS[it.id];
    let merged = 0;
    for (let s = 1; s < 6; s++) {
      const q = p.slots[s];
      if (q && q.type === "heal" && q.id === it.id && q.count < H.maxStack) {
        const n = Math.min(H.maxStack - q.count, it.count); q.count += n; it.count -= n; merged += n;
        ev(M, "pickup", { pid: p.id, item: it, n });
        if (it.count <= 0) { removeItem(M, it); return true; }
      }
    }
    // topped up a stack but no free slot for the rest: leave the remainder on the floor
    if (merged > 0 && p.slots.indexOf(null, 1) < 0) { ev(M, "itemChanged", { item: it }); return true; }
  }
  // weapon, or heal needing a fresh slot
  let s = p.slots.indexOf(null, 1);
  if (s < 0) {
    if (!forceSwap) return false;
    s = p.slot >= 1 ? p.slot : 1;
    const old = p.slots[s];
    p.slots[s] = null;
    if (old) dropItemObj(M, p, old);
  }
  const copy = { type: it.type, kind: it.type, id: it.id, rarity: it.rarity, mag: it.mag, count: it.count };
  if (copy.type === "heal") copy.count = Math.min(copy.count, HEALS[copy.id].maxStack);
  p.slots[s] = copy;
  if (it.type === "heal" && it.count > copy.count) { it.count -= copy.count; ev(M, "itemChanged", { item: it }); }
  else removeItem(M, it);
  ev(M, "pickup", { pid: p.id, item: copy, slot: s });
  if (p.slot === 0 && !p.buildMode && it.type === "weapon") {
    p.slot = s;
    const w = WEAPONS[it.id];
    if (w) p.lastWeaponCls = w.cls;
  }
  return true;
}
function dropItemObj(M, p, obj) {
  const a = p.yaw + Math.PI * 0.75, x = p.x - Math.sin(a) * 1.1, z = p.z - Math.cos(a) * 1.1;
  addItem(M, { type: obj.type, id: obj.id, rarity: obj.rarity, mag: obj.mag, count: obj.count, x, y: groundAt(M.W, x, z, p.y + 1), z });
}
export function pickupItem(M, p, it) { return it && !it.gone ? takeItem(M, p, it, true) : false; }

// Best thing to interact with ([E]) near p, or null. {kind, target, label, dist}
export function bestInteract(M, p) {
  if (!p || p.st !== "ground") return null;
  let best = null, bd = 1e9;
  const consider = (kind, target, d, label) => { if (d < bd) { bd = d; best = { kind, target, label, dist: d }; } };
  for (const d of M.supplyDrops) {
    if (!d.landed || d.opened) continue;
    const dd = Math.hypot(d.x - p.x, d.z - p.z);
    if (dd < 3.0 && Math.abs(d.y - p.y) < 2.5) consider("drop", d, dd - 0.5, "Claim Supply Drop");
  }
  for (const l of M.llamas) {
    if (l.opened) continue;
    const dd = Math.hypot(l.x - p.x, l.z - p.z);
    if (dd < 2.8 && Math.abs(l.y - p.y) < 2.5) consider("llama", l, dd - 0.4, "Crack Golden Jar");
  }
  for (const c of M.chests) {
    if (c.opened) continue;
    const dx = c.x - p.x, dz = c.z - p.z;
    if (dx * dx + dz * dz > 7.3) continue;
    if (Math.abs(c.y - p.y) > 2.2) continue;
    consider("chest", c, Math.hypot(dx, dz) - 0.3, "Open Chest");
  }
  const near = itemsNear(M, p.x, p.z, 2.2, _near);
  for (const it of near) {
    if (it.gone || it.type === "ammo" || it.type === "mat" || Math.abs(it.y - p.y) > 2.0) continue;
    const dd = Math.hypot(it.x - p.x, it.z - p.z);
    consider("item", it, dd, "Pick up " + itemLabel(it));
  }
  // Repair damaged friendly build under crosshair (lower priority than adjacent chests/items)
  const tb = targetBuild(M, p, 4.6);
  if (tb && tb.hp > 0 && !tb.growing && tb.hp < tb.maxHp * 0.92 && (tb.ownerId == null || tb.ownerId === p.id)) {
    const cost = repairCost(tb);
    if (p.mats[tb.mat] >= cost) {
      consider("repair", tb, 2.4, `Repair ${MATS[tb.mat].name} (${cost} ${MATS[tb.mat].name})`);
    }
  }
  return best;
}
const _near = [];

// ---------------------------------------------------------------------------------------------
// damage / eliminations
export function damage(M, p, amt, atk, wid, o = {}) {
  if (!p || p.st === "dead" || p.st === "bus" || amt <= 0 || M.over) return 0;
  if (p.god) { ev(M, "hit", { pid: p.id, by: atk ? atk.id : 0, dmg: amt, shieldDmg: 0, head: !!o.head, kill: false, x: o.x ?? p.x, y: o.y ?? p.y + 1.2, z: o.z ?? p.z, wid }); return 0; }
  let sh = 0;
  if (!o.storm && !o.fall) { sh = Math.min(p.shield, amt); p.shield -= sh; amt -= sh; }
  const hd = Math.min(p.hp, amt); p.hp -= hd;
  const total = sh + hd;
  p.lastDmgT = M.t; p.hurtT = M.t;
  if (p.emote) { p.emote = null; p.emoteT = 0; }
  if (atk && atk !== p) { atk.dmg += total; p.lastAtk = atk.id; p.lastAtkT = M.t; }
  const kill = p.hp <= 0;
  ev(M, "hit", { pid: p.id, by: atk ? atk.id : 0, dmg: Math.round(total * 10) / 10, shieldDmg: sh, head: !!o.head, kill, storm: !!o.storm,
    x: o.x ?? p.x, y: o.y ?? p.y + 1.2, z: o.z ?? p.z, wid, ax: atk ? atk.x : p.x, az: atk ? atk.z : p.z });
  if (sh > 0 && p.shield <= 0) ev(M, "shieldBreak", { pid: p.id, by: atk ? atk.id : 0 });
  if (kill) eliminate(M, p, atk, wid, o);
  return total;
}
function weaponVerb(wid, head) {
  if (wid === "pickaxe") return "bonked";
  if (wid === "rpg") return "blasted";
  if (head) return "headshot";
  return "eliminated";
}
function eliminate(M, p, atk, wid, o = {}) {
  let killer = atk && atk !== p ? atk : null;
  if (!killer && p.lastAtk && M.t - p.lastAtkT < 12) killer = M.players.find((q) => q.id === p.lastAtk) || null;
  p.st = "dead"; p.hp = 0; p.shield = 0; p.deathT = M.t; p.act = null; p.buildMode = false; p.emote = null;
  p.sliding = false; p.mantleT = 0; p.tacSprint = false;
  p.vx = p.vy = p.vz = 0; p.speed = 0;
  p.place = M.alive;
  M.alive--;
  M.stats.elims++;
  M.lastKilled = p;
  if (killer && killer !== p) {
    killer.kills++; killer.elims = killer.kills; p.eliminatedBy = killer.name;
    // Elimination Siphon: reward aggressive play with instant HP/Shield + bonus building mats
    if (killer.st !== "dead") {
      const siphonPool = M.mode === "blitz" ? 50 : 25;
      const hpGain = Math.min(MAX_HP - killer.hp, siphonPool);
      killer.hp += hpGain;
      const shGain = Math.min(MAX_SHIELD - killer.shield, siphonPool - hpGain);
      killer.shield += shGain;
      const matsGain = M.mode === "blitz" ? 50 : 30;
      for (const m of MAT_LIST) killer.mats[m] = Math.min(MATS[m].max, killer.mats[m] + matsGain);
      ev(M, "siphon", { pid: killer.id, hpGain: Math.round(hpGain), shGain: Math.round(shGain), matsGain });
    }
  }
  // drop everything
  const list = [];
  for (let s = 1; s < 6; s++) if (p.slots[s]) { const q = p.slots[s]; list.push({ type: q.type, id: q.id, rarity: q.rarity, mag: q.mag, count: q.count }); p.slots[s] = null; }
  for (const a in p.ammo) if (p.ammo[a] > 0) { list.push({ type: "ammo", id: a, count: p.ammo[a] }); p.ammo[a] = 0; }
  for (const m of MAT_LIST) if (p.mats[m] > 0) { list.push({ type: "mat", id: m, count: Math.min(999, p.mats[m]) }); p.mats[m] = 0; }
  if (list.length) spill(M, p.x, p.y, p.z, list, 1.4);
  let text;
  const wname = wid && WEAPONS[wid] ? WEAPONS[wid].name : wid === "pickaxe" ? "a pickaxe" : "";
  if (killer && o.storm) text = `${killer.name} left ${p.name} to the storm`;
  else if (killer && o.fall) text = `${killer.name} knocked ${p.name} off balance`;
  else if (killer) {
    const verb = weaponVerb(wid, o.head);
    text = `${killer.name} ${verb} ${p.name}` + (wname && wid !== "pickaxe" ? ` with a ${wname}` : "");
  } else if (o.storm) text = `${p.name} got lost in the storm`;
  else if (o.fall) text = `${p.name} misjudged the landing`;
  else if (atk === p) text = `${p.name} caught their own blast`;
  else text = `${p.name} was eliminated`;
  ev(M, "elim", { pid: p.id, by: killer ? killer.id : 0, wid, head: !!o.head, storm: !!o.storm, x: p.x, y: p.y, z: p.z, alive: M.alive, place: p.place, text });
  feed(M, text, "elim", { pid: p.id, by: killer ? killer.id : 0, wid, head: !!o.head });
  if (M.alive <= 1 && M.total > 1 && !M.over) {
    const w = M.players.find((q) => q.st !== "dead") || p;
    declareWinner(M, w);
  }
}
function declareWinner(M, w) {
  M.over = true; M.winner = w; w.place = 1;
  if (w.st === "dead") { w.place = 1; }
  ev(M, "win", { pid: w.id, name: w.name });
  feed(M, `${w.name} is the Last Dill Standing!`, "win", { pid: w.id });
}
export function forceVictory(M, p) {
  if (!p || M.over) return false;
  for (const q of M.players) {
    if (q === p || q.st === "dead") continue;
    q.st = "dead"; q.hp = 0; q.place = M.alive; q.deathT = M.t; M.alive--;
  }
  if (p.st === "dead") { p.st = "ground"; p.hp = MAX_HP; M.alive = Math.max(M.alive, 1); }
  M.alive = 1;
  declareWinner(M, p);
  return true;
}

// ---------------------------------------------------------------------------------------------
// hit tests
function rayPlayers(M, shooter, ox, oy, oz, dx, dy, dz, maxD) {
  let best = null, bt = maxD;
  for (const q of M.players) {
    if (q === shooter || q.st === "dead" || q.st === "bus") continue;
    const h = q.st === "ground" ? (q.sliding ? 1.05 : q.crouch ? CROUCH_H : STAND_H) : STAND_H;
    const lx = q.x - ox, ly = q.y + h * 0.5 - oy, lz = q.z - oz;
    const t = lx * dx + ly * dy + lz * dz;
    if (t < -1 || t > bt + 1.5) continue;
    const perp2 = lx * lx + ly * ly + lz * lz - t * t;
    if (perp2 > 2.6) continue;
    const th = raySphere(ox, oy, oz, dx, dy, dz, q.x, q.y + h - 0.2, q.z, 0.25, bt);
    if (th !== null && th < bt) { bt = th; best = { p: q, t: th, head: true }; }
    const hb = rayBox(ox, oy, oz, dx, dy, dz, { minX: q.x - 0.36, maxX: q.x + 0.36, minY: q.y, maxY: q.y + h - 0.42, minZ: q.z - 0.36, maxZ: q.z + 0.36 }, bt);
    if (hb && hb.t < bt) { bt = hb.t; best = { p: q, t: hb.t, head: false }; }
  }
  return best;
}
function falloff(w, d) {
  if (d <= w.r0) return 1;
  if (d >= w.r1) return w.minMul;
  return lerp(1, w.minMul, (d - w.r0) / (w.r1 - w.r0));
}

// ---------------------------------------------------------------------------------------------
// builds: placement, support graph, damage, collapse
const bkey = (gx, gz) => (gx + 2048) * 4096 + (gz + 2048);
function bgridAdd(M, b) { const k = bkey(b.gx, b.gz); let L = M.bgrid.get(k); if (!L) M.bgrid.set(k, (L = [])); L.push(b); }
function bgridDel(M, b) { const L = M.bgrid.get(bkey(b.gx, b.gz)); if (L) { const i = L.indexOf(b); if (i >= 0) L.splice(i, 1); } }
function buildsNear(M, gx, gz, r, out) {
  out.length = 0;
  for (let i = gx - r; i <= gx + r; i++) for (let j = gz - r; j <= gz + r; j++) {
    const L = M.bgrid.get(bkey(i, j)); if (L) for (const b of L) if (b.hp > 0) out.push(b);
  }
  return out;
}
function bAABB(b) {
  const x0 = b.gx * GRID, z0 = b.gz * GRID;
  if (b.piece === "wall") {
    if (b.rot % 2 === 0) return [x0, b.y, b.z - 0.14, x0 + GRID, b.y + GRID_H, b.z + 0.14];
    return [b.x - 0.14, b.y, z0, b.x + 0.14, b.y + GRID_H, z0 + GRID];
  }
  if (b.piece === "floor") return [x0, b.y, z0, x0 + GRID, b.y + 0.2, z0 + GRID];
  return [x0, b.y, z0, x0 + GRID, b.y + GRID_H, z0 + GRID];
}
function touching(a, b) {
  const A = bAABB(a), B = bAABB(b), e = 0.12;
  if (A[0] > B[3] + e || B[0] > A[3] + e) return false;
  if (A[1] > B[4] + e || B[1] > A[4] + e) return false;
  if (A[2] > B[5] + e || B[2] > A[5] + e) return false;
  // require a real shared edge/face, not a bare corner
  const ox = Math.min(A[3], B[3]) - Math.max(A[0], B[0]);
  const oz = Math.min(A[5], B[5]) - Math.max(A[2], B[2]);
  return ox > 0.2 || oz > 0.2;
}
function staticGround(M, x, z, maxY) {
  let g = terrainH(M.W, x, z);
  const L = M.boxGrid.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16));
  if (L) for (const bx of L) {
    if (x >= bx.minX && x <= bx.maxX && z >= bx.minZ && z <= bx.maxZ && bx.maxY <= maxY && bx.maxY > g) g = bx.maxY;
  }
  return g;
}
function isGrounded(M, b) {
  const A = bAABB(b);
  const pts = [[A[0] + 0.3, A[2] + 0.3], [A[3] - 0.3, A[5] - 0.3], [A[0] + 0.3, A[5] - 0.3], [A[3] - 0.3, A[2] + 0.3], [(A[0] + A[3]) / 2, (A[2] + A[5]) / 2]];
  for (const [x, z] of pts) if (b.y <= staticGround(M, x, z, b.y + 1.0) + 0.6) return true;
  return false;
}
const _bn = [], _bn2 = [];
function hasSupport(M, b) {
  if (isGrounded(M, b)) return true;
  buildsNear(M, b.gx, b.gz, 1, _bn);
  for (const n of _bn) if (n !== b && touching(b, n)) return true;
  return false;
}
// Breadth-first search over the touching-graph from `start`; returns {nodes, grounded}.
function component(M, start, limit = 400) {
  const seen = new Set([start]), q = [start];
  let grounded = false;
  for (let i = 0; i < q.length && q.length < limit; i++) {
    const b = q[i];
    if (b.grounded) { grounded = true; break; }
    const near = buildsNear(M, b.gx, b.gz, 1, []);
    for (const n of near) if (!seen.has(n) && touching(b, n)) { seen.add(n); q.push(n); }
  }
  if (q.length >= limit) grounded = true; // huge structures: assume supported (cheap + safe)
  return { nodes: q, grounded };
}
function onBuildGone(M, b, cause) {
  bgridDel(M, b);
  ev(M, "buildDestroyed", { b, key: b.key, x: b.x, y: b.y, z: b.z, piece: b.piece, mat: b.mat, cause });
  if (cause === "collapse") return;
  // structural check: any neighbour component that lost its last link to the ground collapses
  buildsNear(M, b.gx, b.gz, 1, _bn2);
  const near = _bn2.slice();
  const checked = new Set();
  for (const n of near) {
    if (checked.has(n) || n.hp <= 0) continue;
    const comp = component(M, n);
    for (const c of comp.nodes) checked.add(c);
    if (!comp.grounded) {
      for (const c of comp.nodes) if (c.hp > 0) { damageBuild(M.W, c, 1e9); onBuildGone(M, c, "collapse"); }
      ev(M, "collapse", { n: comp.nodes.length, x: n.x, y: n.y, z: n.z });
    }
  }
}
export function hitBuild(M, b, dmg, atk, o = {}) {
  if (!b || b.hp <= 0) return false;
  const gone = damageBuild(M.W, b, dmg);
  ev(M, "buildHit", { b, dmg, by: atk ? atk.id : 0, x: o.x ?? b.x, y: o.y ?? b.y + 1.8, z: o.z ?? b.z, gone });
  if (gone) onBuildGone(M, b, "damage");
  return gone;
}
// Build aim with hysteresis. computeBuildSlot picks the facing quadrant from yaw and the storey / floor
// distance from pitch thresholds; right at a boundary tiny mouse noise flips the slot every tick (ghost
// flicker, pieces landing in the other slot). The sim tracks the current quadrant / pitch band per player
// (p.bq, p.bpit) and only switches once the view is clearly past the boundary; the yaw / pitch handed to
// computeBuildSlot are nudged to stay inside the held band. Updated in step() only (deterministic).
const Q = Math.PI / 2, BQ_HYST = 0.13, PITCH_EDGES = [-0.68, -0.5, 0.48], PITCH_HYST = 0.045;
const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
function updateBuildAim(p) {
  const qRaw = ((Math.round(p.yaw / Q) % 4) + 4) % 4, fresh = p.bq < 0;
  if (fresh || Math.abs(wrapPi(p.yaw - p.bq * Q)) > Q / 2 + BQ_HYST) p.bq = qRaw;
  let band = 0; while (band < PITCH_EDGES.length && p.pitch > PITCH_EDGES[band]) band++;
  const cur = p.bpit | 0;
  if (band !== cur) {
    const lo = cur > 0 ? PITCH_EDGES[cur - 1] : -9, hi = cur < PITCH_EDGES.length ? PITCH_EDGES[cur] : 9;
    if (fresh || p.pitch < lo - PITCH_HYST || p.pitch > hi + PITCH_HYST) p.bpit = band;
  }
}
const _ba = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
function buildAim(p) {
  const a = _ba; a.x = p.x; a.y = p.y; a.z = p.z; a.yaw = p.yaw; a.pitch = p.pitch;
  if (p.bq >= 0) {
    const d = wrapPi(p.yaw - p.bq * Q), lim = Q / 2 - 1e-3;
    if (d > lim || d < -lim) a.yaw = p.bq * Q + clamp(d, -lim, lim);
    const b = p.bpit | 0, lo = b > 0 ? PITCH_EDGES[b - 1] + 1e-3 : -9, hi = b < PITCH_EDGES.length ? PITCH_EDGES[b] - 1e-3 : 9;
    a.pitch = clamp(p.pitch, lo, hi);
  }
  return a;
}
// Slot the next placement would use: the (hysteresis-held) build aim, falling back one storey down when the
// primary slot floats unsupported above sloping terrain.
function resolveBuildSlot(M, p, piece, rot) {
  const aim = buildAim(p);
  const slot0 = computeBuildSlot(aim, piece, rot, 0);
  if (M.W.builds.has(slot0.key)) return { slot: slot0, grounded: false, supported: false, occupied: true };
  const probe0 = { piece: slot0.piece, gx: slot0.gx, gy: slot0.gy, gz: slot0.gz, rot: slot0.rot, x: slot0.x, y: slot0.y, z: slot0.z, hp: 1 };
  const grounded0 = isGrounded(M, probe0);
  if (grounded0 || hasSupport(M, probe0)) return { slot: slot0, grounded: grounded0, supported: true, occupied: false };
  // Hillside / slope terrain-snap fallback: drop 1 vertical tier if primary slot floats above sloping terrain
  const slot1 = computeBuildSlot(aim, piece, rot, -1);
  if (!M.W.builds.has(slot1.key)) {
    const probe1 = { piece: slot1.piece, gx: slot1.gx, gy: slot1.gy, gz: slot1.gz, rot: slot1.rot, x: slot1.x, y: slot1.y, z: slot1.z, hp: 1 };
    const grounded1 = isGrounded(M, probe1);
    if (grounded1 || hasSupport(M, probe1)) return { slot: slot1, grounded: grounded1, supported: true, occupied: false };
  }
  return { slot: slot0, grounded: false, supported: false, occupied: false };
}
export function tryPlaceBuild(M, p, piece, rot) {
  if (!p || p.st !== "ground") return null;
  piece = piece || p.buildPiece || "wall";
  rot = rot != null ? rot : p.buildRot || 0;
  if (!(p.mats[p.mat] >= BUILD_COST)) {
    const alt = MAT_LIST.find((m) => p.mats[m] >= BUILD_COST);
    if (!alt) { ev(M, "buildFail", { pid: p.id, why: "mats" }); return null; }
    p.mat = alt;
  }
  const res = resolveBuildSlot(M, p, piece, rot);
  if (res.occupied) return null;
  if (!res.supported) { ev(M, "buildFail", { pid: p.id, why: "support" }); return null; }
  const b = placeBuild(M.W, p, piece, rot, res.slot);
  if (!b) return null;
  b.grounded = res.grounded;
  b.buildT = 0; b.growing = true; b.placedT = M.t;
  p.mats[p.mat] -= BUILD_COST;
  p.buildsPlaced++;
  p.lastBuildKey = b.key;
  M.stats.builds++;
  bgridAdd(M, b);
  M.growing.push(b);
  if (p.act && p.act.kind !== "reload") cancelAct(M, p);
  if (p.emote) p.emote = null;
  ev(M, "build", { pid: p.id, b, key: b.key, piece: b.piece, mat: b.mat, x: b.x, y: b.y, z: b.z });
  return b;
}
// Ghost preview helper for the view layer: { slot, valid } for what the next tryPlaceBuild would do (no side effects).
export function previewBuild(M, p) {
  if (!p || p.st !== "ground") return null;
  const res = resolveBuildSlot(M, p, p.buildPiece || "wall", p.buildRot || 0);
  const valid = !res.occupied && res.supported && MAT_LIST.some((m) => p.mats[m] >= BUILD_COST);
  return { slot: res.slot, valid };
}
function updateGrowth(M, dt) {
  const G = M.growing;
  for (let i = G.length - 1; i >= 0; i--) {
    const b = G[i];
    if (b.hp <= 0) { G.splice(i, 1); continue; }
    const S = MATS[b.mat];
    b.hp = Math.min(b.maxHp, b.hp + S.buildRate * dt);
    b.buildT = clamp((M.t - b.placedT) / ((S.hp - S.startHp) / S.buildRate), 0, 1);
    if (b.buildT >= 1) { b.growing = false; b.buildT = 1; G.splice(i, 1); }
  }
}
// Build under the crosshair for edit / repair: edited walls count as whole panels, so looking through your
// own door / window / arch still re-edits or repairs that wall.
export function targetBuild(M, p, maxD = 6) {
  const [dx, dy, dz] = aimVec(p);
  const h = raycastWorld(M.W, p.x, eyeY(p), p.z, dx, dy, dz, maxD, { onlyBuilds: true, solidWalls: true });
  return h && h.build ? h.build : null;
}
// Wall edit: each press cycles Solid -> Door -> Window -> Arch -> Solid (or sets `mode` 0..3 directly).
export function tryEditBuild(M, p, b, mode = null) {
  if (!p || p.st !== "ground") return false;
  b = b || targetBuild(M, p, 6);
  if (!b || b.piece !== "wall" || b.hp <= 0) return false;
  if (b.ownerId != null && b.ownerId !== p.id) return false;
  if (!editBuildWall(M.W, b, mode)) return false;
  const editMode = b.editMode != null ? b.editMode : (b.editDoor ? 1 : 0);
  ev(M, "edit", { pid: p.id, b, editMode, editName: EDIT_NAMES[editMode] || "Solid", door: b.editDoor, x: b.x, y: b.y, z: b.z });
  return true;
}
export function repairCost(b) {
  if (!b || b.maxHp <= 0) return BUILD_COST;
  return Math.max(2, Math.ceil(BUILD_COST * (1 - clamp(b.hp / b.maxHp, 0, 1)) * 0.6));
}
export function repairBuild(M, p, b) {
  if (!p || p.st !== "ground") return false;
  b = b || targetBuild(M, p, 4.6);
  if (!b || b.hp <= 0 || b.growing || b.hp >= b.maxHp * 0.92) return false;
  if (b.ownerId != null && b.ownerId !== p.id) return false;
  const cost = repairCost(b);
  if ((p.mats[b.mat] || 0) < cost) return false;
  p.mats[b.mat] -= cost;
  b.hp = b.maxHp;
  b.version++;
  M.W.version++;
  ev(M, "repair", { pid: p.id, b, mat: b.mat, cost, x: b.x, y: b.y, z: b.z });
  return true;
}

// ---------------------------------------------------------------------------------------------
// harvesting
export function swingPickaxe(M, p) {
  if (!p || p.st !== "ground" || p.swingCd > 0) return null;
  p.swingCd = 0.42; p.swingT = 0.38; p.lastSwingT = M.t;
  if (p.emote) p.emote = null;
  const W = M.W;
  const ex = p.x, ey = eyeY(p), ez = p.z;
  const [dx, dy, dz] = aimVec(p);
  const hw = raycastWorld(W, ex, ey, ez, dx, dy, dz, PICK_RANGE, { ignoreTerrain: false });
  const hp = rayPlayers(M, p, ex, ey, ez, dx, dy, dz, hw ? hw.dist : PICK_RANGE);
  ev(M, "swing", { pid: p.id });
  if (hp) { damage(M, hp.p, 20, p, "pickaxe", { x: ex + dx * hp.t, y: ey + dy * hp.t, z: ez + dz * hp.t }); return { kind: "player", p: hp.p }; }
  if (!hw) return null;
  if (hw.kind === "build") { hitBuild(M, hw.build, 50, p, { x: hw.x, y: hw.y, z: hw.z }); return { kind: "build", b: hw.build }; }
  if (hw.kind === "prop") return harvestProp(M, p, hw.prop, ex, ey, ez, dx, dy, dz, hw);
  ev(M, "pickTerrain", { pid: p.id, x: hw.x, y: hw.y, z: hw.z });
  return { kind: hw.kind };
}
export function weakPointPos(pr) { return { x: pr.x + pr.weakOff.x, y: pr.y + pr.weakOff.y, z: pr.z + pr.weakOff.z }; }
function harvestProp(M, p, pr, ex, ey, ez, dx, dy, dz, hw) {
  if (pr.destroyed) return null;
  const wp = weakPointPos(pr);
  let crit = false;
  if (p.weakPoint && p.weakPoint.propId === pr.id) {
    const vx = wp.x - ex, vy = wp.y - ey, vz = wp.z - ez;
    const t = vx * dx + vy * dy + vz * dz;
    if (t > 0 && t < PICK_RANGE + 1.2) {
      const px = vx - dx * t, py = vy - dy * t, pz = vz - dz * t;
      crit = px * px + py * py + pz * pz < 0.5 * 0.5;
    }
  }
  const dmg = crit ? 100 : 50;
  const done = Math.min(pr.hp, dmg);
  pr.hp -= done; pr.hitT = 0.2;
  const amt = Math.max(1, Math.round((pr.yield * done / pr.maxHp) * HARVEST_MUL));
  const mat = pr.mat;
  const got = Math.min(amt, MATS[mat].max - p.mats[mat]);
  p.mats[mat] += got; p.harvested += got; M.stats.harvested += got;
  if (crit || !p.weakPoint || p.weakPoint.propId !== pr.id) {
    // (re)place the weak point on the side facing the harvester
    const a = Math.atan2(p.z - pr.z, p.x - pr.x) + (M.rng() - 0.5) * 1.5;
    pr.weakOff = { x: Math.cos(a) * (pr.r + 0.14), y: clamp(0.8 + M.rng() * 0.9, 0.6, Math.max(0.7, pr.h * 0.65)), z: Math.sin(a) * (pr.r + 0.14) };
  }
  const nwp = weakPointPos(pr);
  p.weakPoint = { x: nwp.x, y: nwp.y, z: nwp.z, active: true, propId: pr.id, t: M.t };
  ev(M, "harvest", { pid: p.id, prop: pr, propId: pr.id, mat, amt: got, crit, x: hw.x, y: hw.y, z: hw.z });
  if (pr.hp <= 0) {
    pr.hp = 0; pr.destroyed = true; p.weakPoint = null;
    M.W.version++;
    ev(M, "propDestroyed", { prop: pr, propId: pr.id, x: pr.x, y: pr.y, z: pr.z, kind: pr.kind });
  }
  return { kind: "prop", prop: pr, crit, amt: got };
}

// ---------------------------------------------------------------------------------------------
// consumables & timed actions
export function useConsumable(M, p, slotIdx) {
  if (!p || p.st !== "ground") return false;
  const s = slotIdx != null ? slotIdx : p.slot;
  const it = p.slots[s];
  if (!it || it.type !== "heal" || it.count <= 0) return false;
  if (p.act) return false;
  const H = HEALS[it.id];
  const needSh = H.sh > 0 && p.shield < H.shCap;
  const needHp = H.hp > 0 && p.hp < H.hpCap;
  const needSl = H.slurp && (p.hp < MAX_HP || p.shield < MAX_SHIELD);
  if (!needSh && !needHp && !needSl) { ev(M, "healDenied", { pid: p.id, id: it.id }); return false; }
  p.act = { kind: it.id, k: "heal", label: "Using " + H.name, t: 0, dur: H.time, slot: s };
  if (p.emote) p.emote = null;
  ev(M, "healStart", { pid: p.id, id: it.id });
  return true;
}
function startAct(M, p, kind, dur, target) {
  p.act = { kind, k: kind, label: ACT_LABEL[kind] || kind, t: 0, dur, target };
  if (p.emote) p.emote = null;
  ev(M, "act", { pid: p.id, kind });
}
function cancelAct(M, p) { if (p.act) { ev(M, "actCancel", { pid: p.id, kind: p.act.kind }); p.act = null; } }
function finishAct(M, p, a) {
  if (a.kind === "reload") {
    const it = p.slots[a.slot];
    if (it && it.type === "weapon") {
      const w = WEAPONS[it.id], need = w.mag - it.mag, n = Math.min(need, p.ammo[w.ammo]);
      it.mag += n; p.ammo[w.ammo] -= n;
      ev(M, "reloaded", { pid: p.id, wid: it.id });
    }
  } else if (a.kind === "chest") { if (openChest(M, p, a.target)) {} }
  else if (a.kind === "llama") openLlama(M, p, a.target);
  else if (a.kind === "drop") claimSupplyDrop(M, p, a.target);
  else if (HEALS[a.kind]) {
    const it = p.slots[a.slot];
    if (!it || it.id !== a.kind) return;
    const H = HEALS[a.kind];
    if (H.hp > 0 && p.hp < H.hpCap) p.hp = Math.min(H.hpCap, p.hp + H.hp);
    if (H.sh > 0 && p.shield < H.shCap) p.shield = Math.min(H.shCap, p.shield + H.sh);
    if (H.slurp) p.slurpLeft += H.slurp;
    it.count--;
    if (it.count <= 0) { p.slots[a.slot] = null; if (p.slot === a.slot) p.slot = 0; }
    ev(M, "heal", { pid: p.id, id: a.kind, hp: p.hp, shield: p.shield });
  }
}
function updateAct(M, p, dt) {
  const a = p.act;
  if (!a) return;
  if (a.target && (a.kind === "chest" || a.kind === "llama" || a.kind === "drop")) {
    if (a.target.opened || Math.hypot(a.target.x - p.x, a.target.z - p.z) > 3.4) { cancelAct(M, p); return; }
  }
  if (a.slot != null && a.kind !== "reload" && p.slot !== a.slot) { cancelAct(M, p); return; }
  a.t += dt;
  if (a.t >= a.dur) { p.act = null; finishAct(M, p, a); }
}
export function triggerEmote(M, p, id) {
  if (!p || p.st !== "ground" || p.act || p.buildMode) return false;
  const E = EMOTES.find((e) => e.id === id) || EMOTES[0];
  p.emote = E.id; p.emoteT = E.dur; p.emoteElapsed = 0;
  ev(M, "emote", { pid: p.id, id: E.id });
  return true;
}

// ---------------------------------------------------------------------------------------------
// weapons
function startReload(M, p) {
  const it = curSlotItem(p);
  if (!it || it.type !== "weapon") return false;
  const w = WEAPONS[it.id];
  if (it.mag >= w.mag || p.ammo[w.ammo] <= 0 || (p.act && p.act.kind === "reload")) return false;
  if (p.act) cancelAct(M, p);
  p.act = { kind: "reload", k: "reload", label: ACT_LABEL.reload, t: 0, dur: w.reload * RARITIES[it.rarity].relMul, slot: p.slot };
  p.burstLeft = 0;
  ev(M, "reload", { pid: p.id, wid: it.id });
  return true;
}
function spreadFor(M, p, w) {
  const moving = p.speed > 0.6 || !p.onGround;
  let base = moving ? w.bloomMove : w.bloomBase;
  if (!p.onGround) base *= 1.5;
  if (p.crouch && p.onGround) base *= 0.8;
  if (p.ads) base *= w.cls === "Shotgun" ? 0.85 : 0.55;
  let s = Math.min(w.bloomMax, base + p.bloomAcc);
  if (w.fsa && !moving && M.t - p.lastShotT > 0.30 && w.pellets === 1) s = 0;
  return s;
}
export function currentSpread(M, p) { const it = curWeapon(p); return it ? spreadFor(M, p, WEAPONS[it.id]) : 0; }
const _hitAcc = new Map(), _bAcc = new Map();
function fireWeapon(M, p, it) {
  const w = WEAPONS[it.id], W = M.W;
  const dmgMul = RARITIES[it.rarity].dmgMul;
  it.mag--;
  M.stats.shots++;
  const ex = p.x, ey = eyeY(p), ez = p.z;
  const [fx, fy, fz] = aimVec(p);
  const spread = spreadFor(M, p, w);
  p.lastShotT = M.t;
  p.recoil = Math.min(1, p.recoil + w.rec * 6);
  p.bloomAcc = Math.min(w.bloomMax, p.bloomAcc + (w.bloomMax - w.bloomBase) * (w.auto ? 0.16 : 0.32));
  if (p.emote) p.emote = null;
  if (p.act && p.act.kind !== "reload") cancelAct(M, p);
  // basis for spread (orthonormal around the actual shot direction)
  const hl = Math.hypot(fx, fz) || 1e-6;
  const rx = -fz / hl, rz = fx / hl; // right (horizontal)
  const upx = -fy * fx / hl, upy = hl, upz = -fy * fz / hl; // up, perpendicular to the shot
  if (w.projectile === "rocket") {
    const a = M.rng() * Math.PI * 2, r = Math.sqrt(M.rng()) * spread;
    let dx = fx + (rx * Math.cos(a) + upx * Math.sin(a)) * r, dy = fy + upy * Math.sin(a) * r, dz = fz + (rz * Math.cos(a) + upz * Math.sin(a)) * r;
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const rk = { id: M.nextId++, owner: p.id, wid: it.id, x: ex + dx * 0.9, y: ey + dy * 0.9 - 0.1, z: ez + dz * 0.9, vx: dx * w.speed, vy: dy * w.speed, vz: dz * w.speed,
      dmg: w.dmg * dmgMul, buildDmg: w.buildDmg * dmgMul, splashR: w.splashR, life: 0, dead: false };
    M.rockets.push(rk);
    ev(M, "rocket", { pid: p.id, rocket: rk, x: rk.x, y: rk.y, z: rk.z });
    ev(M, "fire", { pid: p.id, wid: it.id, x: ex, y: ey, z: ez });
    return;
  }
  const maxD = Math.max(60, Math.min(420, w.r1 * 1.6));
  _hitAcc.clear(); _bAcc.clear();
  const ends = [];
  for (let k = 0; k < w.pellets; k++) {
    let dx = fx, dy = fy, dz = fz;
    if (spread > 0) {
      const a = M.rng() * Math.PI * 2, r = (w.pellets > 1 ? (0.35 + 0.65 * Math.sqrt(M.rng())) : Math.sqrt(M.rng())) * spread;
      dx += (rx * Math.cos(a) + upx * Math.sin(a)) * r; dy += upy * Math.sin(a) * r; dz += (rz * Math.cos(a) + upz * Math.sin(a)) * r;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    }
    const hw = raycastWorld(W, ex, ey, ez, dx, dy, dz, maxD);
    const wd = hw ? hw.dist : maxD;
    const hp = rayPlayers(M, p, ex, ey, ez, dx, dy, dz, wd);
    if (hp) {
      const d = falloff(w, hp.t) * w.dmg * dmgMul * (hp.head ? w.hs : 1);
      const acc = _hitAcc.get(hp.p) || { dmg: 0, head: false, x: 0, y: 0, z: 0 };
      acc.dmg += d; acc.head = acc.head || hp.head; acc.x = ex + dx * hp.t; acc.y = ey + dy * hp.t; acc.z = ez + dz * hp.t;
      _hitAcc.set(hp.p, acc);
      ends.push({ x: acc.x, y: acc.y, z: acc.z, kind: "player", pid: hp.p.id });
    } else if (hw) {
      ends.push({ x: hw.x, y: hw.y, z: hw.z, kind: hw.kind, nx: hw.nx, ny: hw.ny, nz: hw.nz });
      if (hw.kind === "build") {
        const acc = _bAcc.get(hw.build) || { dmg: 0, x: hw.x, y: hw.y, z: hw.z };
        acc.dmg += w.buildDmg * dmgMul / w.pellets; _bAcc.set(hw.build, acc);
      } else if (hw.kind === "prop" && !hw.prop.destroyed) {
        const pr = hw.prop; pr.hp -= w.dmg * 0.5 / w.pellets; pr.hitT = 0.15;
        if (pr.hp <= 0) { pr.hp = 0; pr.destroyed = true; M.W.version++; ev(M, "propDestroyed", { prop: pr, propId: pr.id, x: pr.x, y: pr.y, z: pr.z, kind: pr.kind }); }
      }
    } else ends.push({ x: ex + dx * maxD, y: ey + dy * maxD, z: ez + dz * maxD, kind: "miss" });
  }
  ev(M, "shot", { pid: p.id, wid: it.id, ox: ex, oy: ey, oz: ez, x: ends[0].x, y: ends[0].y, z: ends[0].z, hitKind: ends[0].kind, ends });
  for (const [b, acc] of _bAcc) hitBuild(M, b, acc.dmg, p, acc);
  for (const [q, acc] of _hitAcc) damage(M, q, acc.dmg, p, it.id, { head: acc.head, x: acc.x, y: acc.y, z: acc.z });
}
function updateRockets(M, dt) {
  const W = M.W;
  for (const rk of M.rockets) {
    if (rk.dead) continue;
    rk.life += dt;
    const sp = Math.hypot(rk.vx, rk.vy, rk.vz), len = sp * dt;
    const dx = rk.vx / sp, dy = rk.vy / sp, dz = rk.vz / sp;
    const owner = M.players.find((q) => q.id === rk.owner);
    const hw = raycastWorld(W, rk.x, rk.y, rk.z, dx, dy, dz, len);
    const hp = rayPlayers(M, rk.life < 0.15 ? owner : null, rk.x, rk.y, rk.z, dx, dy, dz, hw ? hw.dist : len);
    if (hp || hw || rk.life > 9) {
      const t = hp ? hp.t : hw ? hw.dist : len;
      explode(M, rk, rk.x + dx * t, rk.y + dy * t, rk.z + dz * t, owner, hw && hw.kind === "build" && !hp ? hw.build : null);
      continue;
    }
    rk.x += rk.vx * dt; rk.y += rk.vy * dt; rk.z += rk.vz * dt;
  }
  if (M.rockets.length && M.rockets.every((r) => r.dead)) M.rockets.length = 0;
}
const _ex = [];
function explode(M, rk, x, y, z, owner, directBuild) {
  rk.dead = true;
  rk.x = x; rk.y = y; rk.z = z;
  const R = rk.splashR;
  ev(M, "explode", { x, y, z, r: R, pid: rk.owner, wid: rk.wid });
  for (const q of M.players) {
    if (q.st === "dead" || q.st === "bus") continue;
    const d = Math.hypot(q.x - x, q.y + 0.9 - y, q.z - z);
    if (d > R) continue;
    damage(M, q, rk.dmg * (1 - 0.55 * (d / R)), owner, rk.wid, { x: q.x, y: q.y + 1.2, z: q.z });
  }
  if (directBuild) hitBuild(M, directBuild, rk.buildDmg, owner, { x, y, z });
  buildsNear(M, Math.floor(x / GRID), Math.floor(z / GRID), 2, _ex);
  const list = _ex.slice();
  for (const b of list) {
    if (b === directBuild || b.hp <= 0) continue;
    const A = bAABB(b);
    const cx = clamp(x, A[0], A[3]), cy = clamp(y, A[1], A[4]), cz = clamp(z, A[2], A[5]);
    if (Math.hypot(cx - x, cy - y, cz - z) <= R * 0.7) hitBuild(M, b, rk.buildDmg * 0.85, owner, { x: cx, y: cy, z: cz });
  }
}

function updateWeapon(M, p, inp, dt) {
  if (p.cd > 0) p.cd -= dt;
  if (p.swingCd > 0) p.swingCd -= dt;
  if (p.swingT > 0) p.swingT = Math.max(0, p.swingT - dt);
  if (p.buildCd > 0) p.buildCd -= dt;
  p.recoil *= Math.exp(-dt * 9);
  const it = curSlotItem(p);
  const w = it && it.type === "weapon" ? WEAPONS[it.id] : null;
  p.bloomAcc = Math.max(0, p.bloomAcc - dt * (w ? (w.bloomMax - w.bloomBase) * 2.2 : 0.1));
  p.bloom = w ? spreadFor(M, p, w) : 0.02;
  // ADS blend (0..1, ~0.14 s) - read by the camera and the character rig
  const adsTo = p.ads ? 1 : 0;
  p.adsT += clamp(adsTo - p.adsT, -dt / 0.14, dt / 0.14);
  // a fresh trigger press is remembered briefly, so a click during a semi-auto cooldown still fires when ready
  const fresh = inp.fire && !p.trig;
  if (fresh) p.fireBuf = FIRE_BUF_T; else if (p.fireBuf > 0) p.fireBuf -= dt;
  // first-shot accuracy is ready (standing still, single-pellet weapon, rested) - the HUD tightens the crosshair
  p.fsaReady = !!(p.st === "ground" && !p.buildMode && w && w.fsa && w.pellets === 1 && p.speed <= 0.6 && p.onGround && M.t - p.lastShotT > 0.30);
  if (p.st !== "ground") { p.trig = inp.fire; return; }

  if (p.buildMode) {
    if (fresh) p.buildCd = 0; // a new click always places at once; holding = turbo cadence
    if (inp.fire) {
      let ready = p.buildCd <= 0;
      // turbo sweep: while holding, a brand-new grid cell may be filled after 0.035 s instead of the full cadence
      if (!ready && p.buildCd <= TURBO_CD - 0.035) {
        const res = resolveBuildSlot(M, p, p.buildPiece, p.buildRot);
        if (!res.occupied && res.supported && res.slot.key !== p.lastBuildKey) ready = true;
      }
      if (ready) {
        const b = tryPlaceBuild(M, p, p.buildPiece, p.buildRot);
        p.buildCd = b ? TURBO_CD : 0.04;
      }
    }
    p.trig = inp.fire; return;
  }
  if (!it || it.type === "pickaxe") {
    if (inp.fire) swingPickaxe(M, p);
    p.trig = inp.fire; return;
  }
  if (it.type === "heal") {
    if (inp.fire && !p.trig && !p.act) useConsumable(M, p, p.slot);
    p.trig = inp.fire; return;
  }
  if (!w) { p.trig = inp.fire; return; }
  if (inp.reload) startReload(M, p);
  const reloading = p.act && p.act.kind === "reload";
  // burst continuation
  if (p.burstLeft > 0) {
    p.burstT -= dt;
    if (p.burstT <= 0 && it.mag > 0) { fireWeapon(M, p, it); p.burstLeft--; p.burstT = 0.075; }
    if (it.mag <= 0) p.burstLeft = 0;
    p.trig = inp.fire; return;
  }
  const pressed = w.auto ? inp.fire : p.fireBuf > 0;
  if (pressed && p.cd <= 0) {
    if (it.mag > 0) {
      if (reloading) {
        if (w.cls === "Shotgun") cancelAct(M, p); else { p.trig = inp.fire; return; }
      }
      p.fireBuf = 0;
      fireWeapon(M, p, it);
      if (w.burst) { p.burstLeft = Math.min(w.burst - 1, it.mag); p.burstT = 0.075; p.cd = 60 / w.rpm * w.burst + 0.15; }
      else p.cd = 60 / w.rpm;
    } else if (!reloading) {
      p.fireBuf = 0;
      if (!startReload(M, p) && fresh) ev(M, "dry", { pid: p.id, wid: it.id });
    }
  } else if (it.mag <= 0 && !p.act && p.cd <= 0 && p.ammo[w.ammo] > 0) startReload(M, p);
  p.trig = inp.fire;
}

// ---------------------------------------------------------------------------------------------
// movement
function wishVec(p, inp) {
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let wx = fx * inp.mz + rx * inp.mx, wz = fz * inp.mz + rz * inp.mx;
  const l = Math.hypot(wx, wz);
  if (l > 1) { wx /= l; wz /= l; }
  return [wx, wz];
}
function floorAt(W, x, z, py) { return Math.max(groundAt(W, x, z, py), SEA - 1.0); }
function keepOnIsland(p) {
  const r = Math.hypot(p.x, p.z);
  if (r > ISLAND_R) { p.x *= ISLAND_R / r; p.z *= ISLAND_R / r; }
}
function moveAir(M, p, inp, dt) {
  const W = M.W;
  const [wx, wz] = wishVec(p, inp);
  const g = floorAt(W, p.x, p.z, p.y);
  const agl = p.y - g;
  p.fallT += dt;
  p.sliding = false; p.tacSprint = false; p.mantleT = 0;
  if (p.st === "fall") {
    if (inp.jump && agl > GLIDE_AGL && p.fallT > 0.25) { setGlide(M, p, true); }
    else if (agl < GLIDE_AGL && p.vy <= 0) { setGlide(M, p, true); }
  } else if (p.st === "glide") {
    if (inp.jump && agl > GLIDE_AGL && p.fallT > 0.25) setGlide(M, p, false);
  }
  const dive = inp.mz > 0.5 && inp.mx * inp.mx < 0.5;
  let hs, vyT;
  if (p.st === "fall") { hs = dive ? 26 : 17; vyT = dive ? -44 : -27; }
  else { hs = dive ? 19 : 14; vyT = dive ? -10.5 : -7; }
  const tvx = wx * hs, tvz = wz * hs;
  const k = Math.min(1, dt * (p.st === "fall" ? 2.1 : 2.8));
  p.vx += (tvx - p.vx) * k; p.vz += (tvz - p.vz) * k;
  if (p.vy > 0) p.vy -= GRAV * dt; // launch pad ascent
  else p.vy += (vyT - p.vy) * Math.min(1, dt * 2.5);
  p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
  keepOnIsland(p);
  collideWorld(W, p, RAD, STAND_H);
  const g2 = floorAt(W, p.x, p.z, p.y + 0.5);
  if (p.y <= g2 + 0.02 && p.vy <= 0) {
    const impact = -p.vy;
    p.y = g2; p.st = "ground"; p.onGround = true; p.vy = 0; p.landT = M.t; p.airVy = 0; p.coyoteT = COYOTE_TIME;
    // touch down running, not skating: keep the heading but cap to sprint speed
    const hs = Math.hypot(p.vx, p.vz);
    if (hs > SPRINT) { p.vx *= SPRINT / hs; p.vz *= SPRINT / hs; }
    ev(M, "glide", { pid: p.id, open: false });
    ev(M, "land", { pid: p.id, x: p.x, y: p.y, z: p.z, skydive: true, vy: impact });
  }
  p.speed = Math.hypot(p.vx, p.vz);
}
function setGlide(M, p, open) {
  if (open && p.st !== "glide") { p.st = "glide"; p.fallT = 0; ev(M, "glide", { pid: p.id, open: true }); }
  else if (!open && p.st === "glide") { p.st = "fall"; p.fallT = 0; ev(M, "glide", { pid: p.id, open: false }); }
}
// Move velocity (vx, vz) toward (tx, tz) by at most `rate * dt` (linear, frame-rate independent).
function accelToward(p, tx, tz, rate, dt) {
  const dvx = tx - p.vx, dvz = tz - p.vz, dl = Math.hypot(dvx, dvz);
  if (dl < 1e-6) return;
  const k = Math.min(1, (rate * dt) / dl);
  p.vx += dvx * k; p.vz += dvz * k;
}
// After collideWorld pushed the body out of something, drop the velocity component into it, so you slide
// along walls / trees at the remaining speed instead of grinding (and animations don't run in place).
function slideVelocity(p, bx, bz) {
  const cx = p.x - bx, cz = p.z - bz, cl = Math.hypot(cx, cz);
  if (cl < 1e-5) return;
  const nx = cx / cl, nz = cz / cl, vn = p.vx * nx + p.vz * nz;
  if (vn < 0) { p.vx -= vn * nx; p.vz -= vn * nz; }
}
// Ledge mantle: a jump (or a forward push mid-air) next to a chest-high ledge vaults the player onto it.
function tryStartMantle(M, p, inp) {
  const W = M.W;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  const probeD = 0.96;
  const lx = p.x + fx * probeD, lz = p.z + fz * probeD;
  const ledgeY = groundAt(W, lx, lz, p.y + 1.85);
  if (ledgeY <= SEA - 0.5) return false;
  const dy = ledgeY - p.y;
  if (dy < 0.45 || dy > 2.45) return false;
  // Require a genuine elevated ledge step above normal step-up height relative to ground under feet
  const feetG = groundAt(W, p.x, p.z, p.y);
  if (ledgeY - feetG < 0.85) return false;
  // Confirm clear space above ledge and no solid wall blocking chest height above the lip
  if (raycastWorld(W, lx, ledgeY + 0.16, lz, 0, 1, 0, 1.5)) return false;
  if (raycastWorld(W, p.x, ledgeY + 0.35, p.z, fx, 0, fz, probeD + 0.05)) return false;
  p.mantleDur = 0.32;
  p.mantleT = p.mantleDur;
  p.mantleX0 = p.x; p.mantleY0 = p.y; p.mantleZ0 = p.z;
  p.mantleX1 = lx; p.mantleY1 = ledgeY; p.mantleZ1 = lz;
  p.vx = 0; p.vy = 0; p.vz = 0;
  p.sliding = false; p.crouch = false; p.tacSprint = false; p.jumpBufT = 0; p.coyoteT = 0;
  if (p.emote) { p.emote = null; p.emoteT = 0; }
  ev(M, "mantle", { pid: p.id, x: lx, y: ledgeY, z: lz });
  return true;
}
function moveGround(M, p, inp, dt) {
  const W = M.W;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);

  // Cooldowns & input buffers
  if (p.staminaCd > 0) p.staminaCd = Math.max(0, p.staminaCd - dt);
  if (p.slideCd > 0) p.slideCd = Math.max(0, p.slideCd - dt);
  if (p.onGround) p.coyoteT = COYOTE_TIME;
  else p.coyoteT = Math.max(0, p.coyoteT - dt);
  if (inp.jump) p.jumpBufT = JUMP_BUF_TIME;
  else p.jumpBufT = Math.max(0, p.jumpBufT - dt);

  // Active ledge mantle vault animation
  if (p.mantleT > 0) {
    p.mantleT = Math.max(0, p.mantleT - dt);
    const u = 1 - p.mantleT / Math.max(0.01, p.mantleDur);
    const e = 1 - Math.pow(1 - u, 3);
    p.x = lerp(p.mantleX0, p.mantleX1, e);
    p.z = lerp(p.mantleZ0, p.mantleZ1, e);
    p.y = lerp(p.mantleY0, p.mantleY1, e) + Math.sin(u * Math.PI) * 0.24;
    p.vx = 0; p.vy = 0; p.vz = 0; p.speed = 3.2;
    p.crouch = false; p.sliding = false; p.ads = false; p.tacSprint = false; p.onGround = false;
    if (p.mantleT <= 0) {
      p.x = p.mantleX1; p.y = p.mantleY1; p.z = p.mantleZ1;
      p.onGround = true; p.vy = 0; p.airVy = 0; p.coyoteT = COYOTE_TIME;
      p.vx = fx * 2.5; p.vz = fz * 2.5;
    }
    p.wasCrouch = !!inp.crouch;
    return;
  }

  p.ads = !!inp.ads && !p.buildMode;
  const healing = !!(p.act && HEALS[p.act.kind]);
  const crouchEdge = !!inp.crouch && !p.wasCrouch;

  // Trigger Crouch-Slide when pressing crouch at high ground speed
  if (!p.sliding && p.onGround && p.slideCd <= 0 && !p.ads && !healing &&
      (crouchEdge || (inp.crouch && p.tacSprint)) && p.speed >= SLIDE_MIN_SPD) {
    let sdx = p.vx, sdz = p.vz;
    const sl = Math.hypot(sdx, sdz);
    if (sl > 0.2) { sdx /= sl; sdz /= sl; } else { sdx = fx; sdz = fz; }
    const initSpd = Math.max(SLIDE_INIT_SPD, p.speed * 1.24);
    p.sliding = true;
    p.slideT = SLIDE_DUR;
    p.slideVx = sdx * initSpd;
    p.slideVz = sdz * initSpd;
    p.vx = p.slideVx; p.vz = p.slideVz;
    p.crouch = true; p.tacSprint = false; p.sprint = false;
    if (p.emote) { p.emote = null; p.emoteT = 0; }
    ev(M, "slide", { pid: p.id, x: p.x, y: p.y, z: p.z });
  }

  // Tactical Sprint + Stamina pool
  const wantTac = !!inp.sprint && inp.mz > 0.35 && !inp.crouch && !p.ads && !p.sliding && !healing && p.onGround;
  if (wantTac && p.stamina > (p.tacSprint ? 0.5 : 12)) {
    p.tacSprint = true;
    p.sprint = true;
    p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN * dt);
    p.staminaCd = STAMINA_DELAY;
  } else {
    p.tacSprint = false;
    p.sprint = !!inp.sprint && !inp.crouch && !p.ads && !p.sliding && inp.mz > 0.3;
    if (p.staminaCd <= 0 && p.stamina < STAMINA_MAX) {
      p.stamina = Math.min(STAMINA_MAX, p.stamina + STAMINA_REGEN * dt);
    }
  }

  const tH = terrainH(W, p.x, p.z);
  const inWater = tH < SEA - 0.3 && p.y < SEA;

  if (p.sliding) {
    p.crouch = true;
    p.sprint = false;
    p.tacSprint = false;
    let curSpd = Math.hypot(p.vx, p.vz);
    let vdx = curSpd > 0.1 ? p.vx / curSpd : fx;
    let vdz = curSpd > 0.1 ? p.vz / curSpd : fz;
    // Slight directional steering while sliding
    if (Math.abs(inp.mx) > 0.05) {
      vdx += rx * inp.mx * dt * 1.45;
      vdz += rz * inp.mx * dt * 1.45;
      const vl = Math.hypot(vdx, vdz) || 1;
      vdx /= vl; vdz /= vl;
    }
    // Downhill slope boosts speed and extends the slide!
    const gNow = floorAt(W, p.x, p.z, p.y);
    const gAhead = floorAt(W, p.x + vdx * 1.2, p.z + vdz * 1.2, p.y + 0.9);
    const slope = (gNow - gAhead) / 1.2;
    if (slope > 0.07) {
      curSpd = Math.min(SLIDE_MAX_SPD, curSpd + slope * 14.5 * dt);
      p.slideT = Math.max(p.slideT, 0.35);
    } else {
      const drag = slope < -0.05 ? 11.5 : 5.2;
      curSpd = Math.max(0, curSpd - drag * dt);
      p.slideT -= dt;
    }
    p.vx = vdx * curSpd;
    p.vz = vdz * curSpd;
    if (!inp.crouch || p.slideT <= 0 || curSpd < 3.6 || !p.onGround || p.ads || inWater) {
      p.sliding = false;
      p.slideCd = 0.32;
    }
  } else {
    p.crouch = !!inp.crouch;
    let spd = p.tacSprint ? TAC_SPRINT : p.sprint ? SPRINT : RUN;
    if (p.crouch) spd = CROUCH_SPD;
    if (p.ads) spd = Math.min(spd, ADS_SPD);
    if (healing) spd = Math.min(spd, HEAL_SPD);
    if (inWater) spd *= 0.82; // faster agile water wading/swimming
    const [wx, wz] = wishVec(p, inp);
    const tvx = wx * spd, tvz = wz * spd;
    if (p.onGround) {
      // speeding up uses GROUND_ACC; slowing down / reversing uses the (stronger) GROUND_DEC
      const cur2 = p.vx * p.vx + p.vz * p.vz, tgt2 = tvx * tvx + tvz * tvz;
      const braking = tgt2 < cur2 - 0.01 || tvx * p.vx + tvz * p.vz < 0;
      accelToward(p, tvx, tvz, braking ? GROUND_DEC : GROUND_ACC, dt);
    } else {
      // air control: steer toward the wish velocity, but keep momentum when there's no input
      if (wx !== 0 || wz !== 0) {
        const cur = Math.hypot(p.vx, p.vz);
        accelToward(p, tvx, tvz, AIR_ACC, dt);
        // don't let steering bleed speed you already had (jumping off a sprint stays fast); extra momentum
        // above sprint speed (slide-jumps) only bleeds off slowly
        const cap = Math.max(spd, SPRINT), now = Math.hypot(p.vx, p.vz);
        const keep = cur > cap ? Math.max(cap, cur - AIR_BLEED * dt) : cur;
        if (now < keep && now > 1e-4) { const f = keep / now; p.vx *= f; p.vz *= f; }
      } else {
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 1e-4) { const f = Math.max(0, sp - AIR_DRAG * dt) / sp; p.vx *= f; p.vz *= f; }
      }
    }
  }

  if (p.emote && (Math.abs(inp.mx) + Math.abs(inp.mz) > 0.1 || inp.fire || inp.jump)) { p.emote = null; p.emoteT = 0; }

  // Jump with Coyote time, Jump Input Buffer, Slide-Jump momentum carry & Water Dolphin-Hop
  const canJump = p.onGround || p.coyoteT > 0;
  if (p.jumpBufT > 0 && canJump) {
    if (p.sliding) {
      p.vx *= 1.06; p.vz *= 1.06;
      p.vy = JUMP_V * 1.03;
      p.sliding = false; p.slideCd = 0.35;
    } else if (inWater) {
      p.vy = JUMP_V * 0.92;
      p.vx += fx * 1.4; p.vz += fz * 1.4;
    } else {
      p.vy = JUMP_V;
    }
    p.onGround = false; p.coyoteT = 0; p.jumpBufT = 0;
    ev(M, "jump", { pid: p.id, x: p.x, y: p.y, z: p.z });
  } else if (!p.onGround && p.vy > -11 && !p.sliding) {
    // Mid-air ledge mantle on Jump press or forward-vault right near a ledge
    const wantMantle = inp.jump || (p.jumpBufT > 0 && inp.mz > 0.25) || (inp.mz > 0.45 && p.vy < 5.5 && p.vy > -8);
    if (wantMantle && tryStartMantle(M, p, inp)) {
      p.wasCrouch = !!inp.crouch;
      return;
    }
  }

  p.x += p.vx * dt; p.z += p.vz * dt;
  keepOnIsland(p);
  const bx = p.x, bz = p.z;
  collideWorld(W, p, RAD, (p.crouch || p.sliding) ? CROUCH_H : STAND_H);
  slideVelocity(p, bx, bz);
  if (!p.onGround) { p.vy -= (p.vy > 0 ? GRAV : GRAV_FALL) * dt; p.airVy = Math.min(p.airVy, p.vy); }
  p.y += p.vy * dt;
  const g = floorAt(W, p.x, p.z, p.y);
  if (p.y <= g) {
    if (!p.onGround) {
      const impact = -p.vy;
      // fall damage on the same drop heights as before the heavier fall gravity
      const eq = impact * Math.sqrt(GRAV / GRAV_FALL);
      ev(M, "land", { pid: p.id, x: p.x, y: g, z: p.z, hard: eq > 12, vy: impact });
      if (impact > 6) p.landT = M.t;
      if (eq > 19 && M.t - p.padT > 2) damage(M, p, Math.round((eq - 19) * 6), null, "fall", { fall: true });
    }
    p.y = g; p.vy = 0; p.onGround = true; p.airVy = 0; p.coyoteT = COYOTE_TIME;
  } else if (p.onGround && p.y - g < 0.78 && p.vy <= 0) {
    p.y = g; // stick to slopes / stairs going down
  } else p.onGround = false;
  p.speed = Math.hypot(p.vx, p.vz);
  p.wasCrouch = !!inp.crouch;
  if (p.st !== "ground") return;
  // launch pads
  for (const pad of W.launchPads) {
    if (Math.abs(pad.x - p.x) < 1.6 && Math.abs(pad.z - p.z) < 1.6 && Math.abs(pad.y - p.y) < 1.2 && M.t - p.padT > 1.5) {
      p.padT = M.t; p.st = "fall"; p.onGround = false; p.vy = 46; p.fallT = 0;
      p.sliding = false; p.tacSprint = false; p.mantleT = 0;
      if (p.act) cancelAct(M, p);
      p.buildMode = false; p.emote = null;
      ev(M, "pad", { pid: p.id, x: pad.x, y: pad.y, z: pad.z });
      break;
    }
  }
}
const _auto = [];
function autoPickup(M, p) {
  const near = itemsNear(M, p.x, p.z, 1.5, _auto);
  for (const it of near) {
    if (it.gone || Math.abs(it.y - p.y) > 1.8) continue;
    if (it.type === "ammo" || it.type === "mat") {
      takeItem(M, p, it, false);
    } else if (it.type === "heal") {
      // Auto top-up matching stackable heals already in the player's hotbar
      const H = HEALS[it.id];
      if (!H) continue;
      let canMerge = false;
      for (let s = 1; s < 6; s++) {
        const q = p.slots[s];
        if (q && q.type === "heal" && q.id === it.id && q.count < H.maxStack) { canMerge = true; break; }
      }
      if (canMerge) {
        for (let s = 1; s < 6 && it.count > 0; s++) {
          const q = p.slots[s];
          if (q && q.type === "heal" && q.id === it.id && q.count < H.maxStack) {
            const n = Math.min(H.maxStack - q.count, it.count);
            q.count += n; it.count -= n;
            ev(M, "pickup", { pid: p.id, item: it, n });
          }
        }
        if (it.count <= 0) removeItem(M, it);
        else ev(M, "itemChanged", { item: it });
      }
    }
  }
}

function handleInput(M, p, inp) {
  // slot selection / build toggles
  if (inp.slot != null && inp.slot >= 0 && inp.slot < 6) {
    if (inp.slot !== p.slot || p.buildMode) {
      const prevIt = curSlotItem(p);
      const prevCls = prevIt && prevIt.type === "weapon" && WEAPONS[prevIt.id] ? WEAPONS[prevIt.id].cls : p.lastWeaponCls;
      p.slot = inp.slot; p.buildMode = false;
      if (p.act && (p.act.kind === "reload" || HEALS[p.act.kind])) cancelAct(M, p);
      const nextIt = curSlotItem(p);
      const nextCls = nextIt && nextIt.type === "weapon" && WEAPONS[nextIt.id] ? WEAPONS[nextIt.id].cls : null;
      // Snappy 0.15s swap for combos, with a fair 0.55s delay only for shotgun->shotgun
      const swapDelay = (prevCls === "Shotgun" && nextCls === "Shotgun" && M.t - p.lastShotT < 1.1) ? 0.55 : 0.15;
      p.cd = Math.max(p.cd, swapDelay); p.burstLeft = 0;
      if (nextCls) p.lastWeaponCls = nextCls;
      ev(M, "swap", { pid: p.id, slot: p.slot });
    }
  }
  if (inp.build) {
    if (inp.build === "exit") { if (p.buildMode) { p.buildMode = false; ev(M, "buildMode", { pid: p.id, on: false }); } }
    else if (inp.build === "toggle") { p.buildMode = !p.buildMode; ev(M, "buildMode", { pid: p.id, on: p.buildMode }); }
    else if (BUILD_PIECES.some((b) => b.id === inp.build)) {
      p.buildPiece = inp.build;
      if (!p.buildMode) { p.buildMode = true; ev(M, "buildMode", { pid: p.id, on: true }); }
    }
    if (p.buildMode && p.act && p.act.kind !== "reload") cancelAct(M, p);
  }
  if (inp.rot) p.buildRot = (p.buildRot + 1) % 4;
  if (inp.mat && MATS[inp.mat]) p.mat = inp.mat;
  if (inp.matNext) p.mat = MAT_LIST[(MAT_LIST.indexOf(p.mat) + 1) % MAT_LIST.length];
  if (inp.edit) tryEditBuild(M, p);
  if (inp.emote) triggerEmote(M, p, inp.emote);
  if (inp.drop && p.slot > 0 && p.slots[p.slot]) {
    const it = p.slots[p.slot]; p.slots[p.slot] = null; dropItemObj(M, p, it);
    if (p.act && p.act.slot === p.slot) cancelAct(M, p);
    ev(M, "dropItem", { pid: p.id });
  }
  if (inp.pick) {
    const it = itemsNear(M, p.x, p.z, 2.6, _near).find((q) => q.uid === inp.pick);
    if (it && Math.abs(it.y - p.y) < 2.2) takeItem(M, p, it, true);
  } else if (inp.interact && !p.act) {
    const bi = bestInteract(M, p);
    if (bi) {
      if (bi.kind === "chest") startAct(M, p, "chest", 0.45, bi.target);
      else if (bi.kind === "llama") startAct(M, p, "llama", 1.2, bi.target);
      else if (bi.kind === "drop") startAct(M, p, "drop", 1.5, bi.target);
      else if (bi.kind === "item") takeItem(M, p, bi.target, true);
      else if (bi.kind === "repair") repairBuild(M, p, bi.target);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// step
export function step(M, dt = DT) {
  M.t += dt; M.tick = (M.tick || 0) + 1;
  updateBus(M, dt);
  if (!M.over) updateStorm(M, dt);
  updateDrops(M, dt);
  updateRockets(M, dt);
  updateGrowth(M, dt);
  const B = M.bus;
  for (const p of M.players) {
    const inp = p.inp;
    if (p.st === "dead") { clearEdges(inp); continue; }
    p.yaw = inp.yaw;
    p.pitch = clamp(inp.pitch, -1.45, 1.45);
    p.aimOn = !!inp.aimOn; // crosshair target from the view layer (see aimVec)
    if (p.aimOn) { p.aimX = inp.aimX; p.aimY = inp.aimY; p.aimZ = inp.aimZ; }
    if (p.st === "bus") {
      p.x = B.x; p.y = B.y - 1.5; p.z = B.z; p.vx = B.vx; p.vz = B.vz; p.vy = 0; p.adsT = 0;
      if (inp.thank) thankBusDriver(M, p);
      if (inp.jump) jumpFromBus(M, p);
      clearEdges(inp); continue;
    }
    if (p.st === "fall" || p.st === "glide") {
      moveAir(M, p, inp, dt);
      p.ads = false; // updateWeapon blends adsT back down
    } else {
      if (p.buildMode || inp.build) updateBuildAim(p); else p.bq = -1;
      handleInput(M, p, inp);
      moveGround(M, p, inp, dt);
      if (p.st === "ground") {
        updateAct(M, p, dt);
        if ((M.tick + p.id) % 4 === 0) autoPickup(M, p);
      } else p.ads = false;
    }
    if (p.st !== "dead") updateWeapon(M, p, inp, dt);
    // slurp regen
    if (p.slurpLeft > 0 && p.st !== "dead") {
      p.slurpT += dt;
      while (p.slurpT >= 0.5 && p.slurpLeft > 0) {
        p.slurpT -= 0.5; p.slurpLeft--;
        if (p.hp < MAX_HP) p.hp++; else if (p.shield < MAX_SHIELD) p.shield++; else p.slurpLeft = 0;
      }
    }
    if (p.emote) { p.emoteElapsed += dt; p.emoteT -= dt; if (p.emoteT <= 0) { p.emote = null; p.emoteT = 0; } }
    if (p.weakPoint && (M.t - p.weakPoint.t > 4 || p.slot !== 0)) p.weakPoint = null;
    if (p.st !== "dead") stormDamage(M, p, dt);
    p.healing = !!(p.act && p.act.k === "heal");
    clearEdges(inp);
  }
  return M;
}
