// DILLION: LAST ZONE - match simulation. Pure game state + fixed-step update, no THREE/DOM.
// Everything a player (human or bot) does arrives as an input struct in p.inp, so the same code
// can later run on an authoritative server. Outputs are state + an event queue (M.events).
import { clamp, lerp, wrapA, mulberry32 } from "./util.js";
import { WEAPONS, WEAPON_IDS, AMMO, ITEMS, RARITY, LOOT_TIERS, WEAPON_WEIGHTS, GAS_STAGES, GAS_START_R, RESURGENCE_GAS, RESURGENCE_START_R, PLATE_HP, PLATE_TIME, MAX_HP, GASMASK_DUR, CALLSIGNS, BUY_ITEMS, VEHICLES, CONTRACTS, PERKS, LOADOUT_DEFAULTS, DIFFICULTY, SEATS } from "./data.js";
import { terrainH, groundAt, collideCyl, ceilingAt, raycast, losClear, SEA, SURF, surfaceAt, POI, boxesNear } from "./world.js";

export const DT = 1 / 60;
const D2R = Math.PI / 180;
const GRAV = 22, JUMP_V = 6.2, RAD = 0.36;
export const STAND_H = 1.8, CROUCH_H = 1.25;

export function emptyInput() {
  return { mx: 0, mz: 0, yaw: 0, pitch: 0, fire: false, ads: false, sprint: false, crouch: false, slide: false, jump: false, reload: false, interact: false, holdE: false, melee: false, slot: -1, heal: null, use: null, throw: null, plateHold: false, handbrake: false, steady: false, seatNext: null };
}

export function createMatch(W, opts = {}) {
  const seed = (opts.seed != null ? opts.seed : (Math.random() * 2 ** 31) | 0) >>> 0;
  const mode = opts.mode || "br";
  const resurgence = mode === "br" && !!opts.resurgence;
  const M = {
    W, seed, rng: mulberry32(seed), lrng: mulberry32(seed ^ 0x51ed), t: 0, mode, phase: "plane", squads: mode === "br" && !!(opts.squads || resurgence),
    resurgence, resurgeActive: resurgence,
    players: [], items: [], igrid: new Map(), crates: [], proj: [], smokes: [], sounds: [], events: [], nextId: 1, alive: 0, over: false, winner: null,
    vehicles: [], contracts: [], drops: [], strikes: [], pit: null,
    vaults: (W.vaults || []).map((v, i) => ({ id: v.id != null ? v.id : i, name: v.name || ("Vault " + (i + 1)), x: v.x, y: v.y, z: v.z, yaw: v.yaw || 0, open: false, openT: 0, openedBy: 0 })),
    fireSaleT: 0, chopper: null, worldEvent: null, eventsDone: { firesale: false, chopper: false, jailbreak: false },
    squadPing: null, freeDropDone: false, highAlertT: 0,
    infAmmo: !!opts.infAmmo, gasOn: mode !== "range", diff: opts.difficulty || "normal", stats: { shots: 0 }
  };
  // crates + vehicles + contracts + floor loot from the world's spawn points (deterministic from seed)
  for (const c of W.crates) M.crates.push({ id: M.crates.length, x: c.x, y: c.y, z: c.z, tier: c.tier, open: false });
  if (W.vehSpawns) for (const vs of W.vehSpawns) {
    const S = VEHICLES[vs.kind];
    M.vehicles.push({ id: vs.id, kind: vs.kind, x: vs.x, y: vs.y, z: vs.z, yaw: vs.yaw, speed: 0, latV: 0, steer: 0, hp: S.hp, maxHp: S.hp, driver: null, occ: new Array(S.seats || 1).fill(null), water: !!S.water, dead: false, wheelRot: 0 });
  }
  if (W.contractSpawns && M.mode === "br") for (const cs of W.contractSpawns) {
    M.contracts.push({ id: cs.id, kind: cs.kind, x: cs.x, y: cs.y, z: cs.z, taken: false });
  }
  if (M.mode === "br") {
    if (M.crates.length) {
      const pc = M.lrng.int(0, M.crates.length - 1); M.crates[pc].pickle = true;
      const kcPool = M.crates.filter((c) => c.tier >= 2 && !c.pickle);
      for (let k = 0; k < 3 && kcPool.length; k++) {
        const idx = M.lrng.int(0, kcPool.length - 1);
        kcPool.splice(idx, 1)[0].keycard = true;
      }
    }
    for (const s of W.loot) {
      if (s.forceWeapon) spawnLootAt(M, s.x, s.y, s.z, s.tier, true, "weapon");
      else if (s.keycard) spawnLootAt(M, s.x, s.y, s.z, s.tier, false, "keycard");
      else if (M.lrng() < 0.90) spawnLootAt(M, s.x, s.y, s.z, s.tier, true);
    }
    makePlane(M);
    initGas(M);
  }
  return M;
}

// ---------------------------------------------------------------------------------------------
// players
export function addPlayer(M, name, o = {}) {
  const id = M.nextId++;
  const perk = o.perk || null;
  const tacMax = perk === "doubletime" ? 5.0 : 3.6;
  const p = {
    id, team: o.team != null ? o.team : id, name, bot: !!o.bot, human: !!o.human, target: !!o.target, pitBot: !!o.pitBot,
    x: o.x || 0, y: o.y || 0, z: o.z || 0, vx: 0, vy: 0, vz: 0, yaw: o.yaw || 0, pitch: 0,
    st: o.st || "plane", onGround: false, crouch: false, sprint: false, ads: false, adsT: 0, swim: false, moveSpd: 0,
    tacMax, tacT: tacMax, tacCool: false, tacSprint: false, stimT: 0, perk, loadout: o.loadout || { ...LOADOUT_DEFAULTS },
    slideT: 0, slideDx: 0, slideDz: 0, slideCd: 0, airT: 0, mantleT: 0, mantleX: 0, mantleY: 0, mantleZ: 0,
    hp: MAX_HP, downHp: 100, revT: 0, revBy: 0, pl: [0, 0, 0],
    lastDmgT: -99, regT: 0, streakN: 0, streakT: -99, lastAlertT: -99, zip: null, steady: false, chuteCd: 0,
    cash: o.cash != null ? o.cash : (M.mode === "br" ? 400 : 5000), mask: 0, selfRev: false, uavT: 0, airstrikes: 0, reconStage: -1, contract: null, veh: null, seat: 0, pitUsed: false,
    resurgeT: 0,
    inv: { w: [null, null], slot: 0, ammo: { light: 0, heavy: 0, shell: 0, sniper: 0 }, plate: 0, bandage: 0, medkit: 0, stim: o.stim ?? 0, frag: 0, smoke: 0, pickle: 0, keycard: o.keycard ?? 0 },
    cd: 0, bloom: 0, recP: 0, recY: 0, shotN: 0, trig: false, act: null, meleeCd: 0, throwCd: 0, swapT: 0,
    kills: 0, dmg: 0, place: 0, deathT: 0, spawnT: M.t, lastAtk: null, lastAtkT: -99, fallT: 0, chuteT: 0, opened: false, landT: -9, lastShotT: -99, lastHitT: -99, autoT: 0, gasT: 0,
    god: false, inp: emptyInput(), home: o.home || null, strafe: o.strafe || 0, ai: null, col: o.col || 0, hurtT: -9, fireT: -9
  };
  M.players.push(p);
  if (!p.target) M.alive++;
  return p;
}
export const isAlive = (p) => p.st !== "dead";
export function eyeY(p) {
  if (p.st === "down") return p.y + 0.72;
  if (p.st === "ground" || p.st === "pit") return p.y + (p.slideT > 0 ? 0.96 : p.crouch ? 1.15 : 1.62);
  if (p.st === "veh") return p.y + 1.15; // seated
  return p.y + 1.5;
}
export function curWeapon(p) { const s = p.inv.slot; return s < 2 ? p.inv.w[s] : null; }
export function armor(p) { return p.pl[0] + p.pl[1] + p.pl[2]; }
function ev(M, type, o) { o.type = type; o.t = M.t; M.events.push(o); if (M.events.length > 4000) M.events.splice(0, 1000); return o; }

// ---------------------------------------------------------------------------------------------
// plane
function makePlane(M) {
  const r = M.rng, ang = r() * Math.PI * 2, rr = Math.sqrt(r()) * 260, ca = Math.cos(ang), sa = Math.sin(ang);
  const px = Math.cos(ang + 1.3) * rr, pz = Math.sin(ang + 1.3) * rr;
  M.plane = { ax: px - ca * 1350, az: pz - sa * 1350, dx: ca, dz: sa, len: 2700, s: 0, speed: 72, y: 470, x: 0, z: 0, gone: false, eject: 2700 - 330 };
  planePos(M);
}
function planePos(M) { const P = M.plane; P.x = P.ax + P.dx * P.s; P.z = P.az + P.dz * P.s; }

// ---------------------------------------------------------------------------------------------
// loot
const icell = (x, z) => ((Math.floor(x / 8) + 4096) << 13) | (Math.floor(z / 8) + 4096);
export function addItem(M, it) {
  it.id = M.nextId++; it.gone = false; M.items.push(it);
  const k = icell(it.x, it.z); let L = M.igrid.get(k); if (!L) M.igrid.set(k, (L = [])); L.push(it);
  ev(M, "item", { item: it });
  return it;
}
function removeItem(M, it) {
  it.gone = true; const L = M.igrid.get(icell(it.x, it.z)); if (L) { const i = L.indexOf(it); if (i >= 0) L.splice(i, 1); }
  ev(M, "itemGone", { item: it });
  if (it.rack) setTimeout0(M, 6, () => { const n = Object.assign({}, it); delete n.id; addItem(M, n); });
}
const timers = new WeakMap();
function setTimeout0(M, delay, fn) { (M.timers = M.timers || []).push({ t: M.t + delay, fn }); }
export function itemsNear(M, x, z, rad, out = []) {
  out.length = 0;
  for (let i = Math.floor((x - rad) / 8); i <= Math.floor((x + rad) / 8); i++) for (let j = Math.floor((z - rad) / 8); j <= Math.floor((z + rad) / 8); j++) {
    const L = M.igrid.get(((i + 4096) << 13) | (j + 4096)); if (!L) continue;
    for (const it of L) if ((it.x - x) ** 2 + (it.z - z) ** 2 < rad * rad) out.push(it);
  }
  return out;
}
export function makeLoot(rng, tier, kindForce) {
  const T = LOOT_TIERS[tier] || LOOT_TIERS[1];
  const k = kindForce || rng.weighted(T.kind);
  if (k === "weapon") { const w = rng.weighted(WEAPON_WEIGHTS); return { k, w, r: rng.weighted(T.rarity), mag: WEAPONS[w].mag }; }
  if (k === "ammo") { const a = rng.pick(Object.keys(AMMO)); return { k, a, n: AMMO[a].pickup }; }
  if (k === "cash") return { k, n: (2 + tier + Math.floor(rng() * 3)) * 100 };
  if (k === "plate") return { k, n: rng() < 0.4 ? 2 : 1 };
  return { k, n: 1 };
}
function spawnLootAt(M, x, y, z, tier, withAmmo, kindForce = null) {
  const it = makeLoot(M.lrng, tier, kindForce); Object.assign(it, { x, y, z }); addItem(M, it);
  if (it.k === "weapon" && withAmmo) addItem(M, { k: "ammo", a: WEAPONS[it.w].ammo, n: AMMO[WEAPONS[it.w].ammo].pickup, x: x + 0.7, y, z: z + 0.4 });
}
function openCrate(M, c, p) {
  c.open = true; c.openedBy = p ? p.id : 0; const r = M.lrng; const n = 3 + (c.tier >= 3 ? 1 : 0);
  const tier = Math.min(4, c.tier + 1);
  const list = [makeLoot(r, tier, "weapon"), makeLoot(r, tier, "plate"), makeLoot(r, tier, "cash"), makeLoot(r, tier)];
  if (n > 3) list.push(makeLoot(r, tier, r() < 0.55 ? "weapon" : (r() < 0.5 ? "medkit" : "frag")));
  if (c.tier >= 3) {
    const w2 = list.find((it, idx) => idx > 0 && it.k === "weapon");
    if (w2) list.push({ k: "ammo", a: WEAPONS[w2.w].ammo, n: AMMO[WEAPONS[w2.w].ammo].pickup });
  }
  list.splice(1, 0, { k: "ammo", a: WEAPONS[list[0].w].ammo, n: AMMO[WEAPONS[list[0].w].ammo].pickup * 2 });
  if (c.pickle) list.push({ k: "pickle", n: 1 });
  if (c.keycard) list.push({ k: "keycard", n: 1 });
  const ring = (k) => { const a = k / list.length * Math.PI * 2 + 0.4; return [c.x + Math.cos(a) * 1.3, c.z + Math.sin(a) * 1.3]; };
  list.forEach((it, k) => { const [x, z] = ring(k); Object.assign(it, { x, y: groundAt(M.W, x, z, c.y + 1), z }); addItem(M, it); });
  if (M.resurgeActive && p) reduceTeamResurge(M, p, 2);
  ev(M, "crate", { crate: c, pid: p ? p.id : 0 });
}
function giveWeapon(M, p, it) {
  const inv = p.inv; let s = inv.w[0] == null ? 0 : inv.w[1] == null ? 1 : (inv.slot < 2 ? inv.slot : 0);
  const old = inv.w[s];
  if (old) dropItem(M, p, { k: "weapon", w: old.id, r: old.r, mag: old.mag });
  inv.w[s] = { id: it.w, r: it.r || 0, mag: it.mag != null ? it.mag : WEAPONS[it.w].mag };
  inv.slot = s; p.act = null; p.swapT = 0.5; p.cd = Math.max(p.cd, 0.35);
}
function dropItem(M, p, it, k = 0) {
  const a = p.yaw + 2.2 + k * 0.9, x = p.x - Math.sin(a) * 1.2, z = p.z - Math.cos(a) * 1.2;
  Object.assign(it, { x, y: groundAt(M.W, x, z, p.y + 1), z }); addItem(M, it);
}
// returns true if any of it was taken
function takeItem(M, p, it) {
  const inv = p.inv;
  if (it.k === "weapon") { giveWeapon(M, p, it); removeItem(M, it); ev(M, "pickup", { pid: p.id, item: it }); return true; }
  if (it.k === "cash") { p.cash += it.n; removeItem(M, it); ev(M, "pickup", { pid: p.id, item: it }); return true; }
  if (it.k === "gasmask") { if (p.mask >= GASMASK_DUR - 0.5) return false; p.mask = GASMASK_DUR; removeItem(M, it); ev(M, "pickup", { pid: p.id, item: it }); return true; }
  if (it.k === "selfrev") { if (p.selfRev) return false; p.selfRev = true; removeItem(M, it); ev(M, "pickup", { pid: p.id, item: it }); return true; }
  if (it.k === "ammo") { const max = AMMO[it.a].max, room = max - inv.ammo[it.a]; if (room <= 0) return false; const n = Math.min(room, it.n); inv.ammo[it.a] += n; it.n -= n; }
  else { const max = ITEMS[it.k].max, room = max - inv[it.k]; if (room <= 0) return false; const n = Math.min(room, it.n); inv[it.k] += n; it.n -= n; }
  ev(M, "pickup", { pid: p.id, item: it });
  if (it.k === "pickle") ev(M, "pickle", { pid: p.id });
  if (it.n <= 0) removeItem(M, it); else ev(M, "itemChanged", { item: it });
  return true;
}
const _items = [];
export function bestInteract(M, p) {
  // Priority: downed ally -> loadout drop -> Buy Station -> Vault -> contract -> vehicle -> zipline -> crate -> floor loot
  for (const ally of M.players) {
    if (isAlly(p, ally) && ally.st === "down" && Math.hypot(ally.x - p.x, ally.z - p.z) < 2.6) return { revive: ally };
  }
  for (const d of M.drops) {
    const claimed = d.claimedBy && (Array.isArray(d.claimedBy) ? d.claimedBy.includes(p.id) : d.claimedBy.has(p.id));
    if (d.landed && !d.opened && !claimed && Math.hypot(d.x - p.x, d.z - p.z) < 3.0 && Math.abs(d.y - p.y) < 2.5) return { drop: d };
  }
  const bs = nearBuyStation(M, p);
  if (bs) return { buy: bs };
  if (M.vaults) for (const v of M.vaults) {
    if (!v.open && Math.hypot(v.x - p.x, v.z - p.z) < 3.2 && Math.abs(v.y - p.y) < 2.5) return { vault: v };
  }
  if (!p.contract) for (const ct of M.contracts) {
    if (!ct.taken && Math.hypot(ct.x - p.x, ct.z - p.z) < 2.6 && Math.abs(ct.y - p.y) < 2.2) return { contract: ct };
  }
  for (const v of M.vehicles) {
    if (v.dead || !canBoard(M, p, v)) continue;
    const wet = v.water;
    if (Math.hypot(v.x - p.x, v.z - p.z) < (wet ? 5.2 : 3.8) && Math.abs(v.y - p.y) < (wet ? 4.2 : 2.5)) return { veh: v };
  }
  for (const z of (M.W.ziplines || [])) {
    const h0 = Math.hypot(z.x0 - p.x, z.z0 - p.z), v0 = Math.abs(z.y0 - p.y);
    const h1 = Math.hypot(z.x1 - p.x, z.z1 - p.z), v1 = Math.abs(z.y1 - p.y);
    const ok0 = h0 < 2.4 && v0 < 2.4, ok1 = h1 < 2.4 && v1 < 2.4;
    if (ok0 && ok1) return { k: "zipline", z, dir: (h0 + v0 <= h1 + v1) ? 1 : -1 };
    if (ok0) return { k: "zipline", z, dir: 1 };
    if (ok1) return { k: "zipline", z, dir: -1 };
  }
  let best = null, bs2 = 1e9;
  for (const c of M.crates) { if (c.open) continue; const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < 2.6 && Math.abs(c.y - p.y) < 2 && d < bs2) { bs2 = d; best = { crate: c }; } }
  if (best) return best;
  itemsNear(M, p.x, p.z, 2.6, _items);
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  for (const it of _items) { if (Math.abs(it.y - p.y) > 2.2) continue; const dx = it.x - p.x, dz = it.z - p.z, d = Math.hypot(dx, dz); const sc = d - (dx * fx + dz * fz) / Math.max(d, 0.01) * 0.8 + (it.k === "weapon" ? -0.3 : 0); if (sc < bs2) { bs2 = sc; best = { item: it }; } }
  return best;
}
function dropAll(M, p) {
  const inv = p.inv, list = [];
  for (const w of inv.w) if (w) list.push({ k: "weapon", w: w.id, r: w.r, mag: w.mag });
  for (const a in inv.ammo) if (inv.ammo[a] > 0) list.push({ k: "ammo", a, n: inv.ammo[a] });
  for (const k of ["plate", "bandage", "medkit", "stim", "frag", "smoke", "keycard"]) if ((inv[k] || 0) > 0) list.push({ k, n: inv[k] });
  if (p.cash >= 200) list.push({ k: "cash", n: Math.min(2000, Math.round(p.cash * 0.5)) });
  if (p.bot && list.length < 3) list.push({ k: "plate", n: 1 });
  list.forEach((it, k) => { const a = k / list.length * Math.PI * 2, rr = 1.0 + (k % 2) * 0.6; const x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr; Object.assign(it, { x, y: groundAt(M.W, x, z, p.y + 1.5), z }); addItem(M, it); });
  inv.w = [null, null]; for (const a in inv.ammo) inv.ammo[a] = 0; for (const k of ["plate", "bandage", "medkit", "stim", "frag", "smoke", "keycard"]) inv[k] = 0;
  p.mask = 0; p.airstrikes = 0; p.contract = null; p.perk = null; p.tacMax = 3.6; p.tacT = Math.min(p.tacT, 3.6);
}

// ---------------------------------------------------------------------------------------------
// gas
const gasStages = (M) => (M && M.resurgence ? RESURGENCE_GAS : GAS_STAGES);
function initGas(M) {
  const stages = gasStages(M);
  let cx = 0, cz = 0, r = GAS_START_R;
  if (M.resurgence) {
    const hot = M.rng() < 0.5 ? [430, 420] : [0, 0];
    cx = hot[0]; cz = hot[1]; r = RESURGENCE_START_R;
  }
  M.gas = { st: 0, ph: "wait", t: stages[0].wait, dur: stages[0].wait, cx, cz, r, ox: cx, oz: cz, or: r, nx: cx, nz: cz, nr: 0, dps: stages[0].dps || 1 };
  chooseNext(M);
}
function chooseNext(M) {
  const stages = gasStages(M);
  const g = M.gas, S = stages[g.st], r = M.rng;
  let best = [g.cx, g.cz], bestH = terrainH(M.W, g.cx, g.cz);
  const maxDist = M.resurgence ? 620 : 700;
  for (let k = 0; k < 50; k++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * Math.max(0, g.r - S.r) * (g.st === 0 ? 0.55 : 0.92);
    const x = g.cx + Math.cos(a) * d, z = g.cz + Math.sin(a) * d;
    const h = terrainH(M.W, x, z);
    if (h > bestH && Math.hypot(x, z) < 750) { best = [x, z]; bestH = h; }
    if (h > 1.5 && Math.hypot(x, z) < maxDist) { best = [x, z]; break; }
  }
  g.nx = best[0]; g.nz = best[1]; g.nr = S.r;
}
function updateGas(M, dt) {
  const g = M.gas; if (!g || !M.gasOn || M.over) return;
  const stages = gasStages(M);
  g.t -= dt;
  if (g.ph === "wait" && g.t <= 0) { const S = stages[g.st]; g.ph = "shrink"; g.t = g.dur = S.shrink; g.ox = g.cx; g.oz = g.cz; g.or = g.r; g.dps = S.dps; ev(M, "gasShrink", { st: g.st }); }
  if (g.ph === "shrink") {
    const k = clamp(1 - g.t / g.dur, 0, 1);
    g.cx = lerp(g.ox, g.nx, k); g.cz = lerp(g.oz, g.nz, k); g.r = lerp(g.or, g.nr, k);
    if (g.t <= 0) {
      g.st++;
      if (M.resurgeActive && g.st >= 3) {
        M.resurgeActive = false;
        for (const q of M.players) q.resurgeT = 0;
        ev(M, "resurgeEnd", {});
      }
      if (g.st < stages.length) { const S = stages[g.st]; g.ph = "wait"; g.t = g.dur = S.wait; chooseNext(M); ev(M, "gasStage", { st: g.st }); }
      else { g.ph = "done"; g.t = 0; g.dps = stages[stages.length - 1].dps * 1.5; }
    }
  }
  if (g.st >= 1 && !M.freeDropDone) {
    M.freeDropDone = true;
    let tx = terrainH(M.W, g.cx, g.cz) > 1.2 ? g.cx : g.nx;
    let tz = terrainH(M.W, g.cx, g.cz) > 1.2 ? g.cz : g.nz;
    for (let k = 0; k < 20; k++) {
      const a = M.rng() * Math.PI * 2, rr = Math.sqrt(M.rng()) * Math.min(80, g.r * 0.35);
      const cx = clamp(g.cx + Math.cos(a) * rr, -900, 900), cz = clamp(g.cz + Math.sin(a) * rr, -900, 900);
      if (terrainH(M.W, cx, cz) > 1.2) { tx = cx; tz = cz; break; }
    }
    const gy = groundAt(M.W, tx, tz, 999);
    const d = { id: M.nextId++, x: tx, y: gy + 115, z: tz, gy, landed: false, opened: false, owner: 0, public: true, claimedBy: [] };
    M.drops.push(d);
    ev(M, "loadoutCall", { pid: 0, drop: d });
    ev(M, "freeLoadout", { drop: d });
  }
  for (const p of M.players) {
    if (p.st === "dead" || p.st === "plane" || p.st === "pit" || p.target) continue;
    const out = Math.hypot(p.x - g.cx, p.z - g.cz) > g.r;
    p.inGas = out;
    if (out) {
      if (p.mask > 0) {
        p.mask = Math.max(0, p.mask - dt);
        if (p.mask <= 0) ev(M, "maskBreak", { pid: p.id });
        p.gasT = 0;
      } else {
        p.gasT += dt;
        if (p.gasT >= 0.5) { p.gasT -= 0.5; damage(M, p, Math.max(1, g.dps) * 0.5, null, "gas", "body"); }
      }
    } else p.gasT = 0;
  }
}
export function forceGasStage(M, st) {
  const g = M.gas; if (!g) return;
  while (g.st < st && g.ph !== "done" && !M.over) { if (g.ph === "wait") g.t = 0; else { g.t = 0; } updateGas(M, 0.0001); updateGas(M, 0.0001); }
}

// ---------------------------------------------------------------------------------------------
// damage
export function damage(M, p, amt, atk, wid, zone, hx, hy, hz) {
  if (p.st === "dead" || amt <= 0) return 0;
  if (atk && isAlly(atk, p)) return 0; // no friendly fire in Trios
  if (p.god) { ev(M, "hit", { pid: p.id, by: atk ? atk.id : 0, dmg: amt, zone, armor: false, kill: false, x: hx, y: hy, z: hz, wid }); return 0; }
  p.lastDmgT = M.t; p.regT = 0;
  if (p.st === "down") {
    p.downHp -= amt; p.hurtT = M.t;
    if (atk && atk !== p) { p.lastAtk = atk.id; p.lastAtkT = M.t; atk.dmg += amt; atk.lastHitT = M.t; }
    const fin = p.downHp <= 0;
    ev(M, "hit", { pid: p.id, by: atk ? atk.id : 0, dmg: amt, zone, armor: false, broke: false, kill: fin, x: hx, y: hy, z: hz, wid, ax: atk ? atk.x : p.x, az: atk ? atk.z : p.z });
    if (fin) killPlayer(M, p, atk, wid, zone === "head", true);
    return amt;
  }
  let rem = amt, broke = false, armorHit = false;
  if (wid !== "gas") for (let i = 2; i >= 0 && rem > 0; i--) { if (p.pl[i] > 0) { armorHit = true; const take = Math.min(p.pl[i], rem); p.pl[i] -= take; rem -= take; if (p.pl[i] <= 0) { broke = true; } } }
  p.hp -= rem; p.hurtT = M.t;
  if (atk && atk !== p) { p.lastAtk = atk.id; p.lastAtkT = M.t; atk.dmg += amt; atk.lastHitT = M.t; }
  const lethal = p.hp <= 0;
  const hasLiveAlly = M.squads && M.players.some((q) => q !== p && isAlly(p, q) && q.st !== "dead" && q.st !== "down");
  const canDown = lethal && !p.target && p.st !== "pit" && (p.selfRev || hasLiveAlly);
  ev(M, "hit", { pid: p.id, by: atk ? atk.id : 0, dmg: amt, zone, armor: armorHit, broke, kill: lethal && !canDown, down: canDown, x: hx, y: hy, z: hz, wid, ax: atk ? atk.x : p.x, az: atk ? atk.z : p.z });
  if (p.act && p.act.k !== "reload" && wid !== "gas") p.act = null; // interrupted healing
  if (canDown) {
    if (p.veh) exitVehicle(M, p);
    if (p.zip) { p.zip = null; ev(M, "zipEnd", { pid: p.id }); }
    p.st = "down"; p.hp = 1; p.downHp = 100; p.revT = 0; p.downWid = wid; p.act = null; p.ads = false; p.slideT = 0;
    if (atk && atk !== p && atk.st !== "dead" && atk.perk === "quickfix") atk.regT = 7.5;
    ev(M, "downed", { pid: p.id, by: atk ? atk.id : 0, wid, selfRev: !!p.selfRev });
  } else if (lethal) killPlayer(M, p, atk, wid, zone === "head");
  return amt;
}
function checkWin(M, fallback) {
  if (M.mode !== "br" || M.over || M.pit) return;
  const live = M.players.filter((q) => q.st !== "dead" && !q.target && !q.pitBot);
  const teams = new Set(live.map((q) => q.team));
  if (teams.size <= 1) {
    M.over = true;
    for (const q of M.players) q.resurgeT = 0;
    const winTeam = live.length ? live[0].team : (fallback ? fallback.team : 0);
    M.winner = live.find((q) => q.human) || live[0] || fallback;
    for (const q of M.players) if (q.team === winTeam && !q.target && !q.pitBot) q.place = 1;
    ev(M, "win", { pid: M.winner ? M.winner.id : 0, team: winTeam });
  }
}
function killPlayer(M, p, atk, wid, head, fromDown = false, fromWipe = false) {
  // Pit duel resolution
  if (M.pit && p.st === "pit") {
    p.hp = 0; p.st = "dead";
    if (p.id === M.pit.botId) {
      if (atk && atk !== p) atk.kills++;
      finishPit(M, true);
    } else if (p.id === M.pit.humanId) {
      finishPit(M, false);
    }
    return;
  }
  if (p.veh) exitVehicle(M, p);
  if (p.zip) { p.zip = null; ev(M, "zipEnd", { pid: p.id }); }
  if (!atk && p.lastAtk && M.t - p.lastAtkT < 10) atk = M.players.find((q) => q.id === p.lastAtk);
  if (atk && atk !== p) {
    atk.kills++; atk.cash += 500;
    if (atk.perk === "quickfix" && atk.st !== "dead") atk.regT = 7.5;
    if (!p.target && !p.pitBot) {
      if (M.t - (atk.streakT ?? -99) <= 8) atk.streakN = (atk.streakN || 0) + 1;
      else atk.streakN = 1;
      atk.streakT = M.t;
      if (atk.streakN >= 2) ev(M, "multiKill", { pid: atk.id, count: atk.streakN });
      if (M.resurgeActive) reduceTeamResurge(M, atk, 4);
    }
  }
  const inResurgence = !!(M.resurgeActive && !p.target && !p.pitBot && M.gas && M.gas.st <= 2);
  // Second chance: send human player to THE PIT on first elimination (stages 1-4, > 4 alive)! Skipped while Resurgence is active.
  const pitEligible = M.mode === "br" && !inResurgence && p.human && !p.pitUsed && !M.over && M.alive > 4 && M.gas && M.gas.st <= 3 && !M.pit;
  if (pitEligible) {
    dropAll(M, p);
    p.cash = Math.round(p.cash * 0.5);
    enterPit(M, p);
    return;
  }
  if (p.veh) {
    if (p.veh.occ && p.veh.occ[p.seat | 0] === p.id) p.veh.occ[p.seat | 0] = null;
    if (p.veh.driver === p.id) p.veh.driver = null;
    p.veh = null; p.seat = 0;
  }
  p.hp = 0; p.st = "dead"; p.deathT = M.t; p.act = null; p.ads = false; p.slideT = 0; p.resurgeT = 0;
  if (!p.target && !p.pitBot) {
    p.place = M.alive; M.alive--; dropAll(M, p);
    // In Trios, if everyone on this team is downed (none standing), finish them unless someone has Self-Revive
    if (M.squads) {
      const mates = M.players.filter((q) => q !== p && isAlly(p, q));
      if (mates.every((q) => q.st === "dead" || q.st === "down") && !mates.some((m) => m.st === "down" && m.selfRev)) {
        for (const m of mates) if (m.st === "down") { m.downHp = 0; killPlayer(M, m, atk, wid, false, true, true); }
      }
      if (!fromWipe && p.team != null && M.players.every((q) => q.team !== p.team || q.target || q.pitBot || q.st === "dead")) {
        for (const m of mates) m.resurgeT = 0;
        p.resurgeT = 0;
        ev(M, "teamWipe", { by: atk ? atk.id : 0, team: p.team });
      } else if (inResurgence && mates.some((q) => q.st !== "dead" && !q.target && !q.pitBot)) {
        p.resurgeT = 18;
        ev(M, "resurgeStart", { pid: p.id, dur: 18 });
      }
    }
  } else if (p.target) setTimeout0(M, 2.5, () => respawnTarget(M, p));
  ev(M, "kill", { pid: p.id, by: atk ? atk.id : 0, wid, head, x: p.x, y: p.y, z: p.z, alive: M.alive, fromDown });
  checkWin(M, p);
}
function respawnTarget(M, p) {
  Object.assign(p, { st: "ground", hp: MAX_HP, x: p.home.x, y: p.home.y, z: p.home.z, vx: 0, vy: 0, vz: 0 }); p.pl = p.home.pl.slice();
  ev(M, "respawn", { pid: p.id });
}
export function plateMax(p) { return p.pl.every((v) => v >= PLATE_HP); }

// capsule hit zones (server-style hitscan)
const ZONES = [["head", 0.15], ["body", 0.27], ["legs", 0.2]];
function rayPlayer(ox, oy, oz, dx, dy, dz, p, maxT) {
  const h = p.st === "down" ? 0.78 : ((p.st === "ground" || p.st === "pit") && p.crouch) || p.st === "veh" ? CROUCH_H : STAND_H;
  const cx = p.x, cz = p.z, by = p.y;
  // broad phase: distance from ray to the body's vertical axis
  const tx = cx - ox, tz = cz - oz, ty = by + h * 0.5 - oy;
  const tc = tx * dx + ty * dy + tz * dz; if (tc < -1 || tc > maxT + 1) return null;
  const px = ox + dx * tc - cx, py = oy + dy * tc - (by + h * 0.5), pz = oz + dz * tc - cz;
  if (px * px + pz * pz > 1.2 || Math.abs(py) > h) return null;
  let best = null;
  { const hy = by + h * 0.91, r = 0.15; const t = raySphere(ox, oy, oz, dx, dy, dz, cx, hy, cz, r); if (t != null && t < maxT) best = { t, zone: "head" }; }
  { const t = rayCapsule(ox, oy, oz, dx, dy, dz, cx, by + h * 0.5, cz, by + h * 0.78, 0.27); if (t != null && t < maxT && (!best || t < best.t)) best = { t, zone: "body" }; }
  { const t = rayCapsule(ox, oy, oz, dx, dy, dz, cx, by + 0.12, cz, by + h * 0.48, 0.2); if (t != null && t < maxT && (!best || t < best.t)) best = { t, zone: "legs" }; }
  return best;
}
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = ox - cx, ly = oy - cy, lz = oz - cz; const b = lx * dx + ly * dy + lz * dz, c = lx * lx + ly * ly + lz * lz - r * r;
  const disc = b * b - c; if (disc < 0) return null; const t = -b - Math.sqrt(disc); return t > 0 ? t : null;
}
function rayCapsule(ox, oy, oz, dx, dy, dz, cx, y0, cz, y1, r) {
  const lx = ox - cx, lz = oz - cz; const a = dx * dx + dz * dz; let best = null;
  if (a > 1e-9) {
    const b = lx * dx + lz * dz, c = lx * lx + lz * lz - r * r, disc = b * b - a * c;
    if (disc >= 0) { const t = (-b - Math.sqrt(disc)) / a; const y = oy + dy * t; if (t > 0 && y >= y0 && y <= y1) best = t; }
  }
  for (const yy of [y0, y1]) { const t = raySphere(ox, oy, oz, dx, dy, dz, cx, yy, cz, r); if (t != null && (best == null || t < best)) best = t; }
  return best;
}
export function traceShot(M, shooter, ox, oy, oz, dx, dy, dz, range) {
  const w = raycast(M.W, ox, oy, oz, dx, dy, dz, range);
  let maxT = w ? w.t : range, hitP = null, zone = null, hitV = null, hitCh = null;
  for (const q of M.players) {
    if (q === shooter || isAlly(shooter, q) || q.st === "dead" || q.st === "plane") continue;
    const h = rayPlayer(ox, oy, oz, dx, dy, dz, q, maxT);
    if (h && h.t < maxT) { maxT = h.t; hitP = q; zone = h.zone; }
  }
  if (M.vehicles) for (const v of M.vehicles) {
    if (v.dead || (shooter && shooter.veh === v)) continue;
    const S = VEHICLES[v.kind];
    // open vehicles (ATV, convertible, boat) leave everyone exposed; SUV passengers lean out of the windows
    if (hitP && hitP.veh === v && (S.open || (hitP.seat > 0 && zone !== "legs"))) continue;
    const rad = Math.max(S.w, S.len) * (v.kind === "suv" ? 0.38 : v.water ? 0.36 : 0.45);
    const t = raySphere(ox, oy, oz, dx, dy, dz, v.x, v.y + S.h * 0.55, v.z, rad);
    if (t != null && t < maxT) { maxT = t; hitV = v; hitP = null; zone = null; }
  }
  if (M.chopper && !M.chopper.dead) {
    const ch = M.chopper;
    const t = raySphere(ox, oy, oz, dx, dy, dz, ch.x, ch.y + 1.0, ch.z, 4.2);
    if (t != null && t < maxT) { maxT = t; hitCh = ch; hitV = null; hitP = null; zone = null; }
  }
  return { t: maxT, p: hitP, v: hitV, ch: hitCh, zone, w: (hitP || hitV || hitCh) ? null : w, x: ox + dx * maxT, y: oy + dy * maxT, z: oz + dz * maxT };
}

// ---------------------------------------------------------------------------------------------
// weapons
function spreadDeg(p, W) {
  const R = RARITY[p.inv.w[p.inv.slot].r];
  let s = lerp(W.hip, W.ads, p.adsT);
  if (p.moveSpd > 1) s += p.adsT > 0.5 ? 0.5 : W.hip * 0.45;
  if (!p.onGround) s += 2.5;
  if (p.crouch) s *= 0.8;
  if (p.st === "veh" && p.veh) s += Math.min(3.5, Math.hypot(p.veh.speed, p.veh.latV || 0) * 0.09) * (1 - 0.5 * p.adsT) + (p.veh.water ? 0.4 : 0);
  let sp = s * R.ctl + p.bloom * (1 - 0.55 * p.adsT);
  if (p.inp && p.inp.steady && W.scope && p.adsT > 0.65) sp *= 0.5;
  return sp;
}
export function currentSpread(p) { const w = curWeapon(p); return w ? spreadDeg(p, WEAPONS[w.id]) : 0; }
function fire(M, p, w) {
  const W = WEAPONS[w.id], R = RARITY[w.r];
  p.cd = 60 / W.rpm; if (!(M.infAmmo && p.human)) w.mag--; else w.mag = Math.max(w.mag - 1, 0) || W.mag;
  p.shotN++; p.lastShotT = M.t; p.fireT = M.t;
  const yaw = p.yaw + p.recY, pitch = p.pitch + p.recP, ex = p.x, ey = eyeY(p), ez = p.z;
  const sp = spreadDeg(p, W) * D2R, pel = W.pellets || 1, rng = M.rng;
  for (let k = 0; k < pel; k++) {
    const a = rng() * Math.PI * 2, rr = sp * Math.sqrt(rng());
    const yy = yaw + Math.cos(a) * rr, pp = pitch + Math.sin(a) * rr;
    const cp = Math.cos(pp), dx = -Math.sin(yy) * cp, dy = Math.sin(pp), dz = -Math.cos(yy) * cp;
    const h = traceShot(M, p, ex, ey, ez, dx, dy, dz, 650);
    let hitInfo = null;
    if (h.p) {
      const fall = h.t <= W.r0 ? 1 : h.t >= W.r1 ? W.minMul : lerp(1, W.minMul, (h.t - W.r0) / (W.r1 - W.r0));
      const zm = h.zone === "head" ? W.hs : h.zone === "legs" ? 0.85 : 1;
      const dmg = Math.round(W.dmg * R.dmg * fall * zm * 10) / 10;
      damage(M, h.p, dmg, p, w.id, h.zone, h.x, h.y, h.z); hitInfo = h.p.id;
    } else if (h.v) {
      damageVehicle(M, h.v, Math.round(W.dmg * R.dmg * 1.1), p);
    } else if (h.ch) {
      const fall = h.t <= W.r0 ? 1 : h.t >= W.r1 ? W.minMul : lerp(1, W.minMul, (h.t - W.r0) / (W.r1 - W.r0));
      const dmg = Math.round(W.dmg * R.dmg * fall * 1.1 * 10) / 10;
      damageChopper(M, h.ch, dmg, p, h.x, h.y, h.z);
    }
    ev(M, "shot", { pid: p.id, wid: w.id, k, ox: ex, oy: ey, oz: ez, x: h.x, y: h.y, z: h.z, hp: hitInfo, s: (h.v || h.ch) ? SURF.METAL : (h.w ? h.w.s : -1), nx: h.w ? h.w.nx : 0, ny: h.w ? h.w.ny : 1, nz: h.w ? h.w.nz : 0, miss: !h.w && !h.p && !h.v && !h.ch });
  }
  ev(M, "fire", { pid: p.id, wid: w.id, x: ex, y: ey, z: ez });
  M.sounds.push({ x: ex, z: ez, t: M.t, pid: p.id, loud: W.snd === "suppressed" ? 0.45 : (W.cls === "Sniper" || W.cls === "Shotgun" ? 1.4 : 1) });
  // recoil (degrees -> radians) and bloom: 60% directly onto pitch/yaw (clamped), 40% onto recP/recY
  const ctl = R.ctl * (p.adsT > 0.5 ? 0.8 : 1) * (p.crouch ? 0.85 : 1);
  const dp = W.rec[0] * ctl * (0.85 + rng() * 0.3) * D2R;
  const dy = W.rec[1 + (p.shotN % (W.rec.length - 1))] * ctl * D2R;
  p.pitch = clamp(p.pitch + dp * 0.6, -1.45, 1.45);
  p.yaw += dy * 0.6;
  p.inp.pitch = p.pitch; p.inp.yaw = p.yaw;
  p.recP += dp * 0.4;
  p.recY += dy * 0.4;
  p.bloom = Math.min(W.bloomMax, p.bloom + W.bloom);
  M.stats.shots++;
}
function updateWeapon(M, p, inp, dt) {
  p.cd -= dt; p.meleeCd -= dt; p.throwCd -= dt; p.swapT -= dt;
  const firingRecently = M.t - p.lastShotT < 0.25;
  p.bloom = Math.max(0, p.bloom - dt * (firingRecently ? 1.2 : 5));
  const rk = Math.exp(-dt * (firingRecently ? 3.2 : 6.5)); p.recP *= rk; p.recY *= rk;
  const inv = p.inv;
  if (inp.slot >= 0 && inp.slot <= 2 && inp.slot !== inv.slot) { inv.slot = inp.slot; if (p.act && p.act.k === "reload") p.act = null; p.swapT = 0.45; p.cd = Math.max(p.cd, 0.35); p.shotN = 0; ev(M, "swap", { pid: p.id, slot: inv.slot }); }
  const gunner = isGunner(p);
  const w = curWeapon(p), canUse = ((p.st === "ground" || p.st === "pit") && !p.swim) || gunner;
  const noAds = gunner && SEATS[p.veh.kind][p.seat] && SEATS[p.veh.kind][p.seat].noAds;
  const Wd = w ? WEAPONS[w.id] : null;
  const adsIn = (Wd && Wd.adsIn) || 0.2, adsOut = (Wd && Wd.adsOut) || 0.15;
  p.ads = !!(inp.ads && canUse && w && inv.slot !== 2 && !p.act && !noAds);
  p.adsT = clamp(p.adsT + (p.ads ? dt / adsIn : -dt / adsOut), 0, 1);
  p.steady = !!(inp.steady && Wd && Wd.scope && p.adsT > 0.65);
  // actions in progress
  if (p.act) {
    p.act.t += dt;
    if (p.act.t >= p.act.dur) {
      const a = p.act; p.act = null;
      if (a.k === "reload" && w) { const W = WEAPONS[w.id]; const need = W.mag - w.mag, have = M.infAmmo && p.human ? need : inv.ammo[W.ammo]; const n = Math.min(need, have); w.mag += n; if (!(M.infAmmo && p.human)) inv.ammo[W.ammo] -= n; ev(M, "reloaded", { pid: p.id }); }
      if (a.k === "plate") {
        let add = PLATE_HP, lastIdx = -1;
        for (let i = 0; i < 3 && add > 0; i++) {
          if (p.pl[i] < PLATE_HP) { const take = Math.min(PLATE_HP - p.pl[i], add); p.pl[i] += take; add -= take; lastIdx = i; }
        }
        if (lastIdx >= 0 && inv.plate > 0) { inv.plate--; ev(M, "plated", { pid: p.id, n: lastIdx }); }
        if (inp.plateHold && inv.plate > 0 && !plateMax(p)) startAct(M, p, "plate");
      }
      if (a.k === "bandage") { inv.bandage--; p.hp = Math.min(MAX_HP, p.hp + ITEMS.bandage.heal); ev(M, "healed", { pid: p.id }); }
      if (a.k === "medkit") { inv.medkit--; p.hp = MAX_HP; ev(M, "healed", { pid: p.id }); }
      if (a.k === "stim") {
        inv.stim--; p.hp = Math.min(MAX_HP, p.hp + ITEMS.stim.heal);
        p.tacT = p.tacMax; p.tacCool = false; p.stimT = 4.0;
        ev(M, "stim", { pid: p.id });
      }
    }
  }
  if (!canUse) { p.trig = inp.fire; return; }
  // stim / heal / plate requests
  if (inp.use === "stim" || inp.heal === "stim") {
    if (inv.stim > 0 && (!p.act || p.act.k !== "stim")) startAct(M, p, "stim", ITEMS.stim.time);
  } else if (inp.heal) {
    const k = inp.heal;
    if (k === "plate" && inv.plate > 0 && !plateMax(p) && (!p.act || p.act.k !== "plate")) startAct(M, p, "plate");
    else if ((k === "bandage" || k === "medkit") && inv[k] > 0 && p.hp < MAX_HP && (!p.act || p.act.k !== k)) startAct(M, p, k);
    else if (k === "heal" && (!p.act || (p.act.k !== "medkit" && p.act.k !== "bandage"))) {
      if (inv.medkit > 0 && p.hp < 60 && p.hp < MAX_HP) startAct(M, p, "medkit");
      else if (inv.bandage > 0 && p.hp < MAX_HP) startAct(M, p, "bandage");
      else if (inv.medkit > 0 && p.hp < MAX_HP) startAct(M, p, "medkit");
    }
  } else if (!p.act && inp.plateHold && !inp.fire && inv.plate > 0 && !plateMax(p)) {
    startAct(M, p, "plate");
  }
  // reload
  if (w) {
    const W = WEAPONS[w.id], reserve = M.infAmmo && p.human ? 999 : inv.ammo[W.ammo];
    const wantReload = inp.reload || (inp.fire && w.mag <= 0 && p.cd <= 0);
    if (wantReload && w.mag < W.mag && reserve > 0 && (!p.act || p.act.k !== "reload")) startAct(M, p, "reload", W.reload * (w.r >= 3 ? 0.88 : 1));
    else if (inp.fire && !p.trig && w.mag <= 0 && reserve <= 0) ev(M, "dry", { pid: p.id });
    if (inp.fire && p.cd <= 0 && w.mag > 0 && p.swapT <= 0 && (W.auto || !p.trig)) {
      if (p.act) p.act = null; // shooting cancels reload/heal
      p.sprint = false; fire(M, p, w);
    }
  }
  // melee: F, or fire with the knife slot
  if (!gunner && (inp.melee || (inv.slot === 2 && inp.fire && !p.trig)) && p.meleeCd <= 0) {
    if (p.act) p.act = null;
    melee(M, p);
  }
  // throwables
  if (inp.throw && p.throwCd <= 0 && inv[inp.throw] > 0) {
    if (p.act) p.act = null;
    inv[inp.throw]--; p.throwCd = 0.9;
    const cp = Math.cos(p.pitch + 0.12), dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch + 0.12), dz = -Math.cos(p.yaw) * cp;
    const sp = 19;
    M.proj.push({ k: inp.throw, x: p.x + dx * 0.6, y: eyeY(p) - 0.1, z: p.z + dz * 0.6, vx: dx * sp + p.vx * 0.5, vy: dy * sp + 3.5, vz: dz * sp + p.vz * 0.5, fuse: inp.throw === "frag" ? 3.0 : 1.4, owner: p.id, id: M.nextId++ });
    ev(M, "throw", { pid: p.id, k: inp.throw });
  }
  p.trig = inp.fire;
}
function startAct(M, p, k, dur) {
  const D = { plate: PLATE_TIME * (p.perk === "quickfix" ? 0.78 : 1.0), bandage: ITEMS.bandage.time, medkit: ITEMS.medkit.time, stim: ITEMS.stim.time };
  if (k === "reload") { p.ads = false; p.adsT = 0; }
  p.act = { k, t: 0, dur: dur || D[k] }; ev(M, "act", { pid: p.id, k });
}
function melee(M, p) {
  p.meleeCd = 0.75; const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), ey = eyeY(p);
  let best = null, bd = 2.4;
  for (const q of M.players) {
    if (q === p || isAlly(p, q) || q.st === "dead" || q.st === "plane") continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > bd || Math.abs(q.y - p.y) > 1.5) continue;
    if ((dx * fx + dz * fz) / Math.max(d, 0.01) < 0.5) continue;
    if (!losClear(M.W, p.x, ey, p.z, q.x, q.y + 1.0, q.z)) continue;
    bd = d; best = q;
  }
  ev(M, "melee", { pid: p.id, hit: best ? best.id : 0 });
  if (best) damage(M, best, 45, p, "knife", "body", best.x, best.y + 1.2, best.z);
}

// ---------------------------------------------------------------------------------------------
// movement (with tactical sprint-slide + obstacle vault/mantle!)
const _mbx = [];
function tryMantle(M, p, fx, fz) {
  const W = M.W, tx = p.x + fx * 0.95, tz = p.z + fz * 0.95;
  boxesNear(W, tx, tz, 0.9, _mbx);
  let bestY = -1;
  for (const b of _mbx) {
    if (b.floor || b.noray || b.tree) continue;
    if (tx < b.x0 - 0.35 || tx > b.x1 + 0.35 || tz < b.z0 - 0.35 || tz > b.z1 + 0.35) continue;
    const h = b.y1 - p.y;
    if (h >= 0.45 && h <= 1.85 && b.y1 > bestY) bestY = b.y1;
  }
  if (bestY < 0) return false;
  // verify clear headroom above ledge
  if (ceilingAt(W, tx, tz, bestY + 0.1) < bestY + STAND_H) return false;
  p.mantleT = 0.28; p.mantleY = bestY + 0.04; p.mantleX = p.x + fx * 1.15; p.mantleZ = p.z + fz * 1.15;
  p.vy = 0; p.onGround = false; p.crouch = false; p.slideT = 0;
  ev(M, "mantle", { pid: p.id });
  return true;
}
function moveGround(M, p, inp, dt) {
  const W = M.W, w = curWeapon(p);
  p.slideCd = Math.max(0, (p.slideCd || 0) - dt);
  if (p.mantleT > 0) {
    p.mantleT = Math.max(0, p.mantleT - dt);
    const k = Math.min(1, dt * 14);
    p.x = lerp(p.x, p.mantleX, k); p.z = lerp(p.z, p.mantleZ, k); p.y = lerp(p.y, p.mantleY, k);
    p.vx = p.vy = p.vz = 0; p.moveSpd = 3.5;
    if (p.mantleT <= 0) {
      p.x = p.mantleX; p.z = p.mantleZ; p.y = p.mantleY;
      collideCyl(W, p, RAD, STAND_H);
      p.x = clamp(p.x, -985, 985); p.z = clamp(p.z, -985, 985);
      p.onGround = true;
    }
    return;
  }
  p.airT = (p.onGround || p.swim) ? 0 : (p.airT || 0) + dt;
  // Cliff/Roof Parachute Redeploy
  if (p.st === "ground" && !p.onGround && !p.swim && p.vy < -9 && inp.jump && p.y - groundAt(W, p.x, p.z, p.y) > 10) {
    p.st = "chute"; p.chuteT = 0; p.chuteCd = 0.6; p.opened = true; p.slideT = 0; p.crouch = false; p.sprint = false; p.tacSprint = false; p.ads = false; p.adsT = 0; p.act = null;
    ev(M, "chute", { pid: p.id, open: true });
    return;
  }
  if (p.slideT > 0 && p.airT > 0.12) p.slideT = 0;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let wx = fx * inp.mz + rx * inp.mx, wz = fz * inp.mz + rz * inp.mx; const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
  // Tactical Sprint-Slide: press crouch while sprinting on ground!
  if ((inp.slide || (inp.crouch && !p.crouch)) && p.sprint && p.onGround && !p.swim && p.slideT <= 0 && p.slideCd <= 0 && p.moveSpd > 5.0) {
    p.slideT = 0.72; p.slideCd = 1.05;
    const dl = Math.hypot(p.vx, p.vz) || 1;
    p.slideDx = p.vx / dl; p.slideDz = p.vz / dl;
    ev(M, "slide", { pid: p.id, x: p.x, y: p.y, z: p.z });
  }
  let jumped = false;
  if (p.slideT > 0) {
    p.slideT = Math.max(0, p.slideT - dt);
    p.crouch = true; p.sprint = false; p.tacSprint = false;
    const sMul = (p.perk === "doubletime" ? 1.15 : 1) * (p.stimT > 0 ? 1.18 : 1);
    const sSpd = lerp(3.4, 10.2, p.slideT / 0.72) * sMul;
    p.vx = p.slideDx * sSpd; p.vz = p.slideDz * sSpd;
    if (inp.jump) {
      p.slideT = 0;
      if (ceilingAt(W, p.x, p.z, p.y + 0.5) >= p.y + STAND_H) p.crouch = false;
      p.vy = JUMP_V * 1.05; p.onGround = false; jumped = true; ev(M, "jump", { pid: p.id });
    }
  } else {
    const wantCrouch = !!inp.crouch && !p.swim;
    if (p.crouch && !wantCrouch && ceilingAt(W, p.x, p.z, p.y + 0.5) < p.y + STAND_H) p.crouch = true;
    else p.crouch = wantCrouch;
    p.sprint = !!inp.sprint && inp.mz > 0.3 && !p.ads && !p.crouch && !p.swim && M.t - p.lastShotT > 0.3 && (!p.act || p.act.k === "reload" || p.act.k === "plate");
    const isTac = p.sprint && (!p.act || p.act.k === "reload") && p.tacT > 0 && !p.tacCool;
    p.tacSprint = isTac;
    let spd = p.swim ? 2.8 : p.crouch ? (p.perk === "doubletime" ? 3.25 : 2.5) : isTac ? 8.6 : p.sprint ? 7.2 : 4.6;
    if (p.adsT > 0.3) spd *= 0.62;
    if (p.act && p.act.k === "plate") spd = Math.min(spd, 3.6);
    else if (p.act && p.act.k !== "reload" && p.act.k !== "stim") spd = Math.min(spd, 2.4);
    if (w) spd *= WEAPONS[w.id].move;
    if (p.stimT > 0) spd *= 1.18;
    if (inp.mz < -0.1 && !p.swim) spd *= 0.85;
    const acc = p.onGround ? 14 : 2.5;
    p.vx += (wx * spd - p.vx) * Math.min(1, acc * dt); p.vz += (wz * spd - p.vz) * Math.min(1, acc * dt);
    // vertical + mantle/vault check on jump
    if (p.swim) { p.vy = 0; }
    else if (p.onGround && inp.jump) {
      if (inp.mz > 0.2 && tryMantle(M, p, fx, fz)) return;
      p.vy = JUMP_V; p.onGround = false; jumped = true; ev(M, "jump", { pid: p.id });
    } else if (!p.onGround) {
      if (inp.jump && p.vy > -3 && inp.mz > 0.2 && tryMantle(M, p, fx, fz)) return;
    }
  }
  if (p.tacSprint) {
    p.tacT = Math.max(0, p.tacT - dt);
    if (p.tacT <= 0) p.tacCool = true;
  } else {
    p.tacT = Math.min(p.tacMax, p.tacT + 0.9 * (p.stimT > 0 ? 2 : 1) * dt);
    if (p.tacT >= 0.7 || !p.sprint) p.tacCool = false;
  }
  if (!p.onGround && !p.swim && !jumped) p.vy -= GRAV * dt;
  const h = p.crouch ? CROUCH_H : STAND_H;
  const steps = Math.ceil(Math.hypot(p.vx, p.vz) * dt / 0.3) || 1;
  for (let s = 0; s < steps; s++) { p.x += p.vx * dt / steps; p.z += p.vz * dt / steps; collideCyl(W, p, RAD, h); }
  p.x = clamp(p.x, -985, 985); p.z = clamp(p.z, -985, 985);
  p.y += p.vy * dt;
  if (p.vy > 0) { const c = ceilingAt(W, p.x, p.z, p.y + h - p.vy * dt); if (p.y + h > c) { p.y = c - h; p.vy = 0; } }
  const g = groundAt(W, p.x, p.z, p.y, 0.6, 0.18);
  const th = terrainH(W, p.x, p.z);
  if (p.st !== "pit" && th < -1.1 && p.y <= SEA - 1.2 + 0.05 && g === th) { // deep water: swim on the surface
    if (!p.swim) ev(M, "splash", { pid: p.id, x: p.x, z: p.z });
    p.swim = true; p.y = SEA - 1.25; p.vy = 0; p.onGround = true; p.slideT = 0;
  } else {
    if (p.swim && th >= -1.1) p.swim = false;
    if (p.y <= g) {
      if (!p.onGround && p.vy < -14) { const fd = (-p.vy - 14) * 5; damage(M, p, fd, null, "fall", "legs"); }
      if (!p.onGround && p.vy < -3) ev(M, "land", { pid: p.id, hard: p.vy < -9 });
      p.y = g; p.vy = 0; p.onGround = true;
    } else if (p.onGround && p.vy <= 0 && p.y - g < 0.65) { p.y = g; }
    else p.onGround = false;
    if (p.swim) p.swim = false;
  }
  p.moveSpd = Math.hypot(p.vx, p.vz);
}
function moveAir(M, p, inp, dt) {
  const W = M.W, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  if (p.chuteCd > 0) p.chuteCd = Math.max(0, p.chuteCd - dt);
  let tvx, tvz, tvy, rate;
  if (p.st === "fall") {
    p.fallT += dt;
    const dive = inp.sprint ? 1 : inp.mz > 0 ? 0.45 : 0;
    const hs = inp.mz > 0 ? 24 + dive * 14 : inp.mz < 0 ? 7 : 13;
    tvx = fx * hs + rx * inp.mx * 11; tvz = fz * hs + rz * inp.mx * 11; tvy = inp.mz < 0 ? -42 : -(50 + dive * 26); rate = 1.4;
  } else {
    p.chuteT += dt;
    const hs = inp.mz > 0 ? 17 : inp.mz < 0 ? 6 : 11;
    tvx = fx * hs + rx * inp.mx * 6; tvz = fz * hs + rz * inp.mx * 6; tvy = inp.mz > 0 ? -7.2 : inp.mz < 0 ? -3.8 : -5.2; rate = 1.1;
  }
  p.vx += (tvx - p.vx) * Math.min(1, rate * dt); p.vz += (tvz - p.vz) * Math.min(1, rate * dt); p.vy += (tvy - p.vy) * Math.min(1, (p.st === "chute" ? 2.2 : 0.9) * dt);
  const steps = Math.ceil(Math.hypot(p.vx, p.vz, p.vy) * dt / 0.4) || 1;
  let landed = false;
  for (let s = 0; s < steps && !landed; s++) {
    p.x += p.vx * dt / steps; p.z += p.vz * dt / steps; p.y += p.vy * dt / steps;
    collideCyl(W, p, RAD, STAND_H, 0.2);
    const g = groundAt(W, p.x, p.z, p.y, 0.3, 0.2, true), th = terrainH(W, p.x, p.z);
    const surf = Math.max(g, th < SEA ? SEA - 1.25 : g);
    if (p.y <= surf + 0.02) { p.y = surf; landed = true; }
  }
  p.x = clamp(p.x, -990, 990); p.z = clamp(p.z, -990, 990);
  const agl = p.y - Math.max(groundAt(W, p.x, p.z, p.y, 0.3, 0, true), SEA);
  if (landed) {
    const hard = p.st === "fall" && p.vy < -14;
    if (hard) damage(M, p, clamp((-p.vy - 14) * 4, 0, 200), null, "fall", "legs");
    p.st = "ground"; p.onGround = true; p.vy = 0; p.vx *= 0.3; p.vz *= 0.3; p.landT = M.t;
    ev(M, "landed", { pid: p.id, x: p.x, y: p.y, z: p.z });
    return;
  }
  if (p.st === "fall") {
    if ((!p.opened && agl < 110) || (inp.jump && p.fallT > 0.8 && agl > 8)) { p.st = "chute"; p.chuteT = 0; p.opened = true; ev(M, "chute", { pid: p.id, open: true }); }
  } else if (p.st === "chute") {
    if (inp.jump && p.chuteT > 0.8 && (p.chuteCd || 0) <= 0) { p.st = "fall"; p.fallT = 0; ev(M, "chute", { pid: p.id, open: false }); }
    else if (agl < 1.6) { p.st = "ground"; p.onGround = true; p.vy = 0; p.landT = M.t; ev(M, "chute", { pid: p.id, open: false }); ev(M, "landed", { pid: p.id, x: p.x, y: p.y, z: p.z }); }
  }
}
function startZipline(M, p, z, dir) {
  const len = Math.max(1, Math.hypot(z.x1 - z.x0, z.y1 - z.y0, z.z1 - z.z0));
  p.st = "zip";
  p.zip = { z, dir, t: dir === 1 ? 0 : 1, len };
  p.act = null; p.ads = false; p.adsT = 0; p.crouch = false; p.slideT = 0; p.sprint = false; p.tacSprint = false; p.onGround = false;
  p.x = dir === 1 ? z.x0 : z.x1; p.y = dir === 1 ? z.y0 : z.y1; p.z = dir === 1 ? z.z0 : z.z1;
  ev(M, "zipStart", { pid: p.id, dir });
}
function moveZip(M, p, inp, dt) {
  const zp = p.zip;
  if (!zp || !zp.z) { p.st = "ground"; p.zip = null; ev(M, "zipEnd", { pid: p.id }); return; }
  const z = zp.z, dir = zp.dir;
  zp.t += dir * (18 / zp.len) * dt;
  const clampedT = clamp(zp.t, 0, 1);
  p.x = lerp(z.x0, z.x1, clampedT); p.y = lerp(z.y0, z.y1, clampedT); p.z = lerp(z.z0, z.z1, clampedT);
  p.vx = (z.x1 - z.x0) / zp.len * 18 * dir;
  p.vy = (z.y1 - z.y0) / zp.len * 18 * dir;
  p.vz = (z.z1 - z.z0) / zp.len * 18 * dir;
  p.moveSpd = 18;
  if (inp.jump) {
    p.zip = null;
    ev(M, "zipEnd", { pid: p.id });
    const agl = p.y - groundAt(M.W, p.x, p.z, p.y);
    if (agl > 10) {
      p.st = "chute"; p.chuteT = 0; p.chuteCd = 0.6; p.opened = true; p.vy = Math.max(p.vy, 2);
      ev(M, "chute", { pid: p.id, open: true });
    } else {
      p.st = "ground"; p.vy = Math.max(p.vy, 3); p.onGround = false;
      collideCyl(M.W, p, RAD, STAND_H);
    }
    return;
  }
  if ((dir === 1 && zp.t >= 1) || (dir === -1 && zp.t <= 0)) {
    p.x = dir === 1 ? z.x1 : z.x0; p.y = dir === 1 ? z.y1 : z.y0; p.z = dir === 1 ? z.z1 : z.z0;
    p.st = "ground"; p.zip = null; p.vx = p.vy = p.vz = 0;
    collideCyl(M.W, p, RAD, STAND_H);
    const g = groundAt(M.W, p.x, p.z, p.y + 0.8, 0.8, 0.18);
    if (Math.abs(p.y - g) < 1.2) { p.y = g; p.onGround = true; } else p.onGround = false;
    ev(M, "zipEnd", { pid: p.id });
  }
}

// ---------------------------------------------------------------------------------------------
// projectiles (grenades)
function updateProj(M, dt) {
  const W = M.W;
  for (let i = M.proj.length - 1; i >= 0; i--) {
    const g = M.proj[i];
    g.fuse -= dt; g.vy -= 18 * dt;
    const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt, nz = g.z + g.vz * dt;
    const dx = nx - g.x, dy = ny - g.y, dz = nz - g.z, d = Math.hypot(dx, dy, dz);
    const h = d > 1e-4 ? raycast(W, g.x, g.y, g.z, dx / d, dy / d, dz / d, d + 0.08) : null;
    if (h) {
      const vn = g.vx * h.nx + g.vy * h.ny + g.vz * h.nz;
      g.vx = (g.vx - 2 * vn * h.nx) * 0.45; g.vy = (g.vy - 2 * vn * h.ny) * 0.38; g.vz = (g.vz - 2 * vn * h.nz) * 0.45;
      g.x = h.x + h.nx * 0.06; g.y = h.y + h.ny * 0.06; g.z = h.z + h.nz * 0.06;
      if (Math.abs(vn) > 2) ev(M, "grenBounce", { x: g.x, y: g.y, z: g.z, k: g.k });
    } else { g.x = nx; g.y = ny; g.z = nz; }
    if (g.y < SEA - 3) g.fuse = Math.min(g.fuse, 0);
    if (g.fuse <= 0) {
      M.proj.splice(i, 1);
      if (g.k === "frag") explode(M, g);
      else { M.smokes.push({ x: g.x, y: g.y, z: g.z, r: 1, t: 0, life: 20, id: g.id }); ev(M, "smoke", { x: g.x, y: g.y, z: g.z, id: g.id }); }
    }
  }
  for (let i = M.smokes.length - 1; i >= 0; i--) { const s = M.smokes[i]; s.t += dt; s.r = Math.min(8.5, 1 + s.t * 3.5); if (s.t > s.life) M.smokes.splice(i, 1); }
}
function explode(M, g) {
  const owner = M.players.find((q) => q.id === g.owner);
  const rad = g.rad || 9, maxDmg = g.dmg || 150, wid = g.wid || "frag";
  ev(M, "explode", { x: g.x, y: g.y, z: g.z, rad, big: wid !== "frag" });
  M.sounds.push({ x: g.x, z: g.z, t: M.t, pid: g.owner, loud: 2.2 });
  for (const q of M.players) {
    if (q.st === "dead" || q.st === "plane") continue;
    const d = Math.hypot(q.x - g.x, q.y + 1 - g.y, q.z - g.z); if (d > rad) continue;
    if (!losClear(M.W, g.x, g.y + 0.3, g.z, q.x, q.y + 1.2, q.z)) continue;
    damage(M, q, Math.round(maxDmg * Math.pow(1 - d / rad, 1.15)), owner || null, wid, "body", q.x, q.y + 1.2, q.z);
  }
  if (M.vehicles) for (const v of M.vehicles) {
    if (v.dead) continue;
    const d = Math.hypot(v.x - g.x, v.y + 1 - g.y, v.z - g.z);
    if (d < rad + 2) damageVehicle(M, v, Math.round(maxDmg * 1.4 * (1 - d / (rad + 2))), owner || null);
  }
}
// segment blocked by smoke?
export function smokeBlocks(M, ax, ay, az, bx, by, bz) {
  for (const s of M.smokes) {
    if (s.r < 3) continue;
    const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz; const t = clamp(((s.x - ax) * dx + (s.y + 1.5 - ay) * dy + (s.z - az) * dz) / l2, 0, 1);
    const px = ax + dx * t - s.x, py = ay + dy * t - s.y - 1.5, pz = az + dz * t - s.z; if (px * px + py * py * 2 + pz * pz < s.r * s.r * 0.8) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Warzone subsystems: Buy Stations, Vehicles, Contracts, Loadout Drops, Airstrikes, The Pit
export function isAlly(a, b) { return !!(a && b && a !== b && a.team != null && a.team === b.team); }

export function nearBuyStation(M, p) {
  if (!M.W.buyStations || p.st !== "ground") return null;
  let best = null, bd = 3.2;
  for (const bs of M.W.buyStations) {
    const d = Math.hypot(bs.x - p.x, bs.z - p.z);
    if (d < bd && Math.abs(bs.y - p.y) < 2.5) { bd = d; best = bs; }
  }
  return best;
}

export function effectiveBuyCost(M, bi) {
  if (!bi) return 0;
  if (M && M.fireSaleT > 0) {
    if (bi.id === "buyback") return 0;
    if (bi.id === "loadout") return Math.round(bi.cost * 0.5);
    return Math.round(bi.cost * 0.3);
  }
  return bi.cost;
}

export function buyItem(M, p, itemId) {
  if (!p || p.st !== "ground") return { ok: false, msg: "Must be on foot" };
  const bi = BUY_ITEMS.find((b) => b.id === itemId);
  if (!bi) return { ok: false, msg: "Unknown item" };
  const cost = effectiveBuyCost(M, bi);
  if (p.cash < cost) return { ok: false, msg: "Not enough cash ($" + cost + ")" };
  const inv = p.inv;
  if (itemId === "plates") {
    if (inv.plate >= ITEMS.plate.max) return { ok: false, msg: "Armour plates full" };
    inv.plate = Math.min(ITEMS.plate.max, inv.plate + 3);
  } else if (itemId === "gasmask") {
    if (p.mask >= GASMASK_DUR - 0.5) return { ok: false, msg: "Gas mask already full" };
    p.mask = GASMASK_DUR;
  } else if (itemId === "selfrev") {
    if (p.selfRev) return { ok: false, msg: "Already carrying Self-Revive" };
    p.selfRev = true;
  } else if (itemId === "uav") {
    p.uavT = Math.max(p.uavT || 0, 25);
    if (M.squads) {
      for (const q of M.players) if (isAlly(p, q) && q.st !== "dead") q.uavT = Math.max(q.uavT || 0, 25);
    }
    ev(M, "uav", { pid: p.id });
  } else if (itemId === "airstrike") {
    p.airstrikes = (p.airstrikes || 0) + 1;
  } else if (itemId === "loadout") {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const tx = clamp(p.x + fx * 14, -920, 920), tz = clamp(p.z + fz * 14, -920, 920);
    const gy = groundAt(M.W, tx, tz, 999);
    const d = { id: M.nextId++, x: tx, y: gy + 115, z: tz, gy, landed: false, opened: false, owner: p.id, claimedBy: [] };
    M.drops.push(d);
    ev(M, "loadoutCall", { pid: p.id, drop: d });
  } else if (itemId === "buyback") {
    const deadAlly = M.players.find((q) => q !== p && isAlly(p, q) && q.st === "dead");
    if (!deadAlly) return { ok: false, msg: "No eliminated squadmate to redeploy" };
    redeployPlayer(M, deadAlly, p.x, p.z);
    ev(M, "redeploy", { pid: deadAlly.id, by: p.id });
  }
  p.cash -= cost;
  ev(M, "buy", { pid: p.id, item: itemId, cost });
  return { ok: true, msg: bi.name + " purchased!" };
}

export function triggerAirstrike(M, p, tx, ty, tz) {
  if (!p || (p.airstrikes || 0) <= 0 || p.st !== "ground") return false;
  p.airstrikes--;
  const ang = p.yaw + Math.PI / 2;
  const dx = Math.sin(ang), dz = Math.cos(ang);
  const strike = { id: M.nextId++, owner: p.id, tx, ty, tz, dx, dz, t: 0, fired: 0, done: false };
  M.strikes.push(strike);
  ev(M, "airstrike", { pid: p.id, strike });
  return true;
}

export function redeployPlayer(M, p, nearX, nearZ) {
  const g = M.gas;
  const wasDead = p.st === "dead";
  const cx = nearX != null ? nearX : (g ? g.cx : 0), cz = nearZ != null ? nearZ : (g ? g.cz : 0);
  p.st = "chute"; p.hp = MAX_HP; p.downHp = 100; p.revT = 0; p.revBy = 0; p.lastDmgT = M.t;
  p.veh = null; p.seat = 0;
  p.pl = [50, 50, 0]; p.onGround = false; p.swim = false; p.inGas = false;
  p.x = clamp(cx + (M.rng() - 0.5) * 40, -900, 900);
  p.z = clamp(cz + (M.rng() - 0.5) * 40, -900, 900);
  p.y = Math.max(terrainH(M.W, p.x, p.z), 4) + 190;
  p.vx = 0; p.vy = -6; p.vz = 0; p.opened = true; p.chuteT = 0; p.chuteCd = 0.6; p.act = null; p.place = 0; p.resurgeT = 0;
  p.inv.w = [{ id: "warden", r: 1, mag: WEAPONS.warden.mag }, null]; p.inv.slot = 0;
  p.inv.ammo.light = Math.max(p.inv.ammo.light, 48);
  p.inv.plate = Math.max(p.inv.plate, 2);
  if (wasDead || p.deathT > 0) { M.alive++; p.deathT = 0; }
}

function triggerResurgeRedeploy(M, p) {
  if (!M.resurgeActive || M.over) { p.resurgeT = 0; return false; }
  const mate = M.players.find((q) => q !== p && isAlly(p, q) && q.st !== "dead" && !q.target && !q.pitBot);
  if (!mate) { p.resurgeT = 0; return false; }
  redeployPlayer(M, p, mate.x, mate.z);
  p.inv.w = [{ id: "hornet", r: 2, mag: WEAPONS.hornet.mag }, null];
  p.inv.slot = 0;
  p.inv.ammo.light = Math.max(p.inv.ammo.light, 60);
  p.inv.ammo.heavy = Math.max(p.inv.ammo.heavy, 60);
  p.inv.plate = Math.max(p.inv.plate, 2);
  p.resurgeT = 0;
  ev(M, "resurgeDone", { pid: p.id });
  return true;
}

function reduceTeamResurge(M, actor, sec) {
  if (!M.resurgeActive || !actor) return;
  for (const q of M.players) {
    if (q !== actor && isAlly(actor, q) && q.st === "dead" && q.resurgeT > 0) {
      q.resurgeT = Math.max(0, q.resurgeT - sec);
      if (q.resurgeT <= 0) triggerResurgeRedeploy(M, q);
    }
  }
}

export function openVault(M, p, v) {
  if (!v || v.open) return false;
  if (!p || (p.inv.keycard || 0) <= 0) {
    ev(M, "vaultLocked", { pid: p ? p.id : 0, vault: v });
    return false;
  }
  p.inv.keycard--;
  v.open = true;
  v.openedBy = p.id;
  v.openT = M.t;
  const yaw = v.yaw || 0;
  const cx = v.x - Math.sin(yaw) * 0.25, cz = v.z - Math.cos(yaw) * 0.25;
  const r = M.lrng;
  const w1 = makeLoot(r, 4, "weapon"); w1.r = Math.max(3, w1.r);
  const w2 = makeLoot(r, 4, "weapon"); w2.r = Math.max(3, w2.r);
  const loot = [
    w1,
    { k: "ammo", a: WEAPONS[w1.w].ammo, n: AMMO[WEAPONS[w1.w].ammo].pickup * 2 },
    w2,
    { k: "ammo", a: WEAPONS[w2.w].ammo, n: AMMO[WEAPONS[w2.w].ammo].pickup * 2 },
    { k: "plate", n: 3 },
    { k: "cash", n: 2500 },
    { k: "selfrev", n: 1 },
    { k: "gasmask", n: 1 },
    { k: "stim", n: 2 }
  ];
  loot.forEach((it, k) => {
    const a = k / loot.length * Math.PI * 2 + 0.3;
    const rad = 0.85;
    const ix = clamp(cx + Math.cos(a) * rad, -985, 985);
    const iz = clamp(cz + Math.sin(a) * rad, -985, 985);
    Object.assign(it, { x: ix, y: groundAt(M.W, ix, iz, v.y + 1.0), z: iz });
    addItem(M, it);
  });
  ev(M, "vaultOpen", { pid: p.id, vault: v });
  return true;
}

export function triggerWorldEvent(M, kind) {
  if (!M) return false;
  if (!M.eventsDone) M.eventsDone = { firesale: false, chopper: false, jailbreak: false };
  if (kind === "firesale") {
    M.eventsDone.firesale = true;
    M.fireSaleT = 55;
    M.worldEvent = { kind: "firesale", t: M.t, dur: 55 };
    ev(M, "worldEvent", { kind: "firesale", dur: 55 });
    return true;
  }
  if (kind === "chopper") {
    M.eventsDone.chopper = true;
    const g = M.gas || { cx: 0, cz: 0, r: 400 };
    const rad = clamp(g.r * 0.55, 65, 220);
    const x = g.cx + rad, z = g.cz;
    const y = Math.max(terrainH(M.W, x, z), 0) + 42;
    const vx = 0, vz = rad * 0.24;
    const yaw = Math.atan2(-vx, -vz);
    M.chopper = { id: M.nextId++, cx: g.cx, cz: g.cz, rad, ang: 0, x, y, z, vx, vz, yaw, hp: 750, maxHp: 750, t: 0, life: 80, dead: false, lastHitBy: 0 };
    M.worldEvent = { kind: "chopper", t: M.t };
    ev(M, "worldEvent", { kind: "chopper", chopper: M.chopper });
    return true;
  }
  if (kind === "jailbreak") {
    M.eventsDone.jailbreak = true;
    const dead = M.players.filter((q) => q.st === "dead" && !q.target && !q.pitBot);
    const deadHumans = dead.filter((q) => q.human);
    const deadBots = dead.filter((q) => !q.human);
    const freed = M.over ? [] : [...deadHumans, ...deadBots.slice(0, 8)];
    for (const q of freed) {
      redeployPlayer(M, q);
      q.resurgeT = 0;
    }
    M.worldEvent = { kind: "jailbreak", t: M.t, count: freed.length };
    ev(M, "worldEvent", { kind: "jailbreak", count: freed.length });
    return true;
  }
  return false;
}

function updateChopper(M, dt) {
  const ch = M.chopper;
  if (!ch || ch.dead) return;
  ch.t += dt;
  if (ch.t >= ch.life) {
    if (M.worldEvent && M.worldEvent.kind === "chopper") M.worldEvent = null;
    M.chopper = null;
    ev(M, "worldEventEnd", { kind: "chopper" });
    return;
  }
  const prevX = ch.x, prevZ = ch.z;
  ch.ang += dt * 0.24;
  ch.x = ch.cx + Math.cos(ch.ang) * ch.rad;
  ch.z = ch.cz + Math.sin(ch.ang) * ch.rad;
  const targetY = Math.max(terrainH(M.W, ch.x, ch.z), 0) + 42;
  ch.y = ch.y ? lerp(ch.y, targetY, Math.min(1, dt * 3)) : targetY;
  if (dt > 1e-5) {
    ch.vx = (ch.x - prevX) / dt;
    ch.vz = (ch.z - prevZ) / dt;
    ch.yaw = Math.atan2(-ch.vx, -ch.vz);
  }
}

function damageChopper(M, ch, dmg, p, hx, hy, hz) {
  if (!ch || ch.dead || dmg <= 0) return;
  ch.hp = Math.max(0, ch.hp - dmg);
  ch.lastHitBy = p ? p.id : 0;
  if (p) p.lastHitT = M.t;
  ev(M, "chopperHit", { pid: p ? p.id : 0, dmg, hp: ch.hp, maxHp: ch.maxHp, x: hx ?? ch.x, y: hy ?? (ch.y + 1), z: hz ?? ch.z });
  if (ch.hp <= 0 && !ch.dead) {
    ch.dead = true;
    if (p) p.cash += 750;
    ev(M, "chopperDown", { pid: p ? p.id : 0, x: ch.x, y: ch.y, z: ch.z });
    ev(M, "explode", { x: ch.x, y: ch.y, z: ch.z, big: true, rad: 16 });
    const gy = groundAt(M.W, ch.x, ch.z, 999);
    const r = M.lrng;
    const w1 = makeLoot(r, 4, "weapon"); w1.r = 4;
    const w2 = makeLoot(r, 4, "weapon"); w2.r = 4;
    const cache = [
      w1,
      { k: "ammo", a: WEAPONS[w1.w].ammo, n: AMMO[WEAPONS[w1.w].ammo].pickup * 2 },
      w2,
      { k: "ammo", a: WEAPONS[w2.w].ammo, n: AMMO[WEAPONS[w2.w].ammo].pickup * 2 },
      { k: "cash", n: 3000 },
      { k: "keycard", n: 1 },
      { k: "selfrev", n: 1 },
      { k: "plate", n: 3 }
    ];
    cache.forEach((it, k) => {
      const a = k / cache.length * Math.PI * 2 + 0.2;
      const ix = clamp(ch.x + Math.cos(a) * 1.6, -980, 980);
      const iz = clamp(ch.z + Math.sin(a) * 1.6, -980, 980);
      Object.assign(it, { x: ix, y: groundAt(M.W, ix, iz, gy + 2), z: iz });
      addItem(M, it);
    });
    if (M.worldEvent && M.worldEvent.kind === "chopper") M.worldEvent = null;
    M.chopper = null;
  }
}

export function enterPit(M, p) {
  const pit = M.W.pit; if (!pit || M.pit) return false;
  p.pitUsed = true;
  if (p.veh) exitVehicle(M, p); p.veh = null; p.seat = 0; p.zip = null; p.act = null; p.ads = false; p.adsT = 0; p.crouch = false; p.slideT = 0; p.inGas = false;
  // save nothing from ground gear (dropped on down), give symmetrical Pit duel kit
  const pool = ["warden", "viper", "marshal", "hornet", "sawed"];
  const wid = pool[Math.floor(M.rng() * pool.length)];
  const givePitKit = (q, sp) => {
    q.st = "pit"; q.hp = MAX_HP; q.pl = [0, 0, 0]; q.x = sp.x; q.y = sp.y; q.z = sp.z; q.yaw = sp.yaw; q.pitch = 0;
    q.vx = q.vy = q.vz = 0; q.onGround = true; q.swim = false; q.inGas = false; q.act = null; q.downHp = 100;
    q.perk = null; q.tacMax = 3.6; q.tacT = 3.6; q.stimT = 0; q.regT = 0; q.lastDmgT = M.t;
    q.inv.w = [{ id: wid, r: 1, mag: WEAPONS[wid].mag }, null]; q.inv.slot = 0;
    q.inv.ammo = { light: 90, heavy: 60, shell: 16, sniper: 10 };
    q.inv.frag = 1; q.inv.smoke = 0; q.inv.plate = 0; q.inv.bandage = 0; q.inv.medkit = 0; q.inv.stim = 0;
  };
  givePitKit(p, pit.spawnA);
  // create dedicated 1v1 Pit rival bot
  const rivalName = "PIT · " + CALLSIGNS[Math.floor(M.rng() * CALLSIGNS.length)];
  const opp = addPlayer(M, rivalName, { bot: true, pitBot: true, team: 9999, st: "pit", x: pit.spawnB.x, y: pit.spawnB.y, z: pit.spawnB.z, yaw: pit.spawnB.yaw });
  M.alive--; // Pit bot is not an island survivor count
  givePitKit(opp, pit.spawnB);
  const diffCfg = DIFFICULTY[M.diff || "normal"] || DIFFICULTY.normal;
  opp.ai = {
    poi: null, tx: pit.x, tz: pit.z, jumpS: 0, mode: "pit", think: 0, goal: null, enemy: p, seenT: M.t,
    lastSeen: { x: p.x, y: p.y, z: p.z }, react: 0.35,
    aimY: pit.spawnB.yaw, aimP: 0, errY: 0, errP: 0, trackT: 0, burst: 0, burstCd: 0, strafe: 1, strafeT: 0, crouchT: 0,
    stuckT: 0, lastX: opp.x, lastZ: opp.z, detT: 0, detA: 0, wanderT: 0, coverT: 0, grenT: M.t + 8,
    rng: mulberry32(M.seed ^ 0x917), stuckN: 0, diff: diffCfg,
    heardT: -99, semi: false, lookY: pit.spawnB.yaw, lastFireT: -9
  };
  M.pit = { active: true, t: 0, countdown: 3.0, dur: 45, ot: false, cap: 0, botCap: 0, humanId: p.id, botId: opp.id, wid, done: false };
  ev(M, "pitStart", { pid: p.id, oppId: opp.id, wid, oppName: rivalName });
  return true;
}

function finishPit(M, won) {
  const pt = M.pit; if (!pt || pt.done) return;
  pt.done = true;
  const p = M.players.find((q) => q.id === pt.humanId);
  const opp = M.players.find((q) => q.id === pt.botId);
  if (opp && opp.st !== "dead") { opp.st = "dead"; opp.hp = 0; }
  M.pit = null;
  if (won && p) {
    p.cash += 500;
    redeployPlayer(M, p);
    ev(M, "pitEnd", { pid: p.id, won: true });
  } else if (p) {
    ev(M, "pitEnd", { pid: p.id, won: false });
    p.hp = 0; p.st = "dead"; p.deathT = M.t; p.place = M.alive; M.alive--;
    ev(M, "kill", { pid: p.id, by: opp ? opp.id : 0, wid: pt.wid, head: false, x: p.x, y: p.y, z: p.z, alive: M.alive });
    checkWin(M, p);
  }
}

function updatePit(M, dt) {
  const pt = M.pit; if (!pt || !pt.active) return;
  const p = M.players.find((q) => q.id === pt.humanId);
  const opp = M.players.find((q) => q.id === pt.botId);
  const pit = M.W.pit;
  if (!p || p.st === "dead") { finishPit(M, false); return; }
  if (!opp || opp.st === "dead") { finishPit(M, true); return; }
  if (pt.countdown > 0) {
    pt.countdown = Math.max(0, pt.countdown - dt);
    p.x = pit.spawnA.x; p.z = pit.spawnA.z; p.y = pit.y; p.vx = p.vz = 0;
    opp.x = pit.spawnB.x; opp.z = pit.spawnB.z; opp.y = pit.y; opp.vx = opp.vz = 0;
    return;
  }
  pt.t += dt;
  if (pt.t >= 20 && !pt.ot) { pt.ot = true; ev(M, "pitOt", { pid: p.id }); }
  if (pt.ot) {
    const pIn = Math.hypot(p.x - pit.x, p.z - pit.z) < 3.4;
    const bIn = Math.hypot(opp.x - pit.x, opp.z - pit.z) < 3.4;
    if (pIn && bIn) {
      // Contested center ring
    } else if (pIn) {
      pt.botCap = Math.max(0, (pt.botCap || 0) - dt * 0.25);
      pt.cap = Math.min(1, pt.cap + dt / 3.0);
      if (pt.cap >= 1) { finishPit(M, true); return; }
    } else if (bIn) {
      pt.cap = Math.max(0, pt.cap - dt * 0.35);
      pt.botCap = Math.min(1, (pt.botCap || 0) + dt / 3.0);
      if (pt.botCap >= 1) { finishPit(M, false); return; }
    } else {
      pt.cap = Math.max(0, pt.cap - dt * 0.25);
      pt.botCap = Math.max(0, (pt.botCap || 0) - dt * 0.25);
    }
  }
  if (pt.t >= pt.dur) finishPit(M, p.hp >= opp.hp);
}

function startContract(M, p, ct) {
  if (p.contract || ct.taken) return false;
  const def = CONTRACTS[ct.kind];
  const c = { id: ct.id, kind: ct.kind, t: def.dur, dur: def.dur, reward: def.reward, done: false };
  if (ct.kind === "bounty") {
    let best = null, bd = 1e9;
    for (const q of M.players) {
      if (q === p || isAlly(p, q) || q.st === "dead" || q.st === "plane" || q.target || q.pitBot) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d > 25 && d < bd) { bd = d; best = q; }
    }
    if (!best) best = M.players.find((q) => q !== p && !isAlly(p, q) && q.st !== "dead" && q.st !== "plane" && !q.target && !q.pitBot);
    if (!best) return false;
    c.targetId = best.id; c.targetName = best.name;
    ct.taken = true;
    p.contract = c;
    ev(M, "contractStart", { pid: p.id, contract: c, ctId: ct.id });
    ev(M, "bountyHunted", { pid: best.id, by: p.id });
    return true;
  } else if (ct.kind === "scavenger") {
    const list = M.crates.filter((cr) => !cr.open && Math.hypot(cr.x - p.x, cr.z - p.z) < 260)
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 3);
    if (!list.length) return false;
    c.crates = list.map((cr) => cr.id); c.stage = 0;
  } else if (ct.kind === "recon") {
    const g = M.gas;
    let fx = p.x, fz = p.z;
    for (let k = 0; k < 12; k++) {
      const ang = M.rng() * Math.PI * 2, dist = 35 + M.rng() * 45;
      let tx = clamp(p.x + Math.cos(ang) * dist, -900, 900);
      let tz = clamp(p.z + Math.sin(ang) * dist, -900, 900);
      if (g) {
        const maxR = Math.max(4, g.r - 12);
        const dx = tx - g.cx, dz = tz - g.cz, gd = Math.hypot(dx, dz);
        if (gd > maxR) { tx = g.cx + dx / gd * maxR; tz = g.cz + dz / gd * maxR; }
      }
      if (terrainH(M.W, tx, tz) >= 1.0) { fx = tx; fz = tz; break; }
    }
    if (g) {
      const maxR = Math.max(4, g.r - 12);
      const dx = fx - g.cx, dz = fz - g.cz, gd = Math.hypot(dx, dz);
      if (gd > maxR) { fx = g.cx + dx / gd * maxR; fz = g.cz + dz / gd * maxR; }
    }
    c.fx = fx; c.fz = fz;
    c.fy = groundAt(M.W, c.fx, c.fz, 999);
    c.cap = 0;
  }
  ct.taken = true;
  p.contract = c;
  ev(M, "contractStart", { pid: p.id, contract: c, ctId: ct.id });
  return true;
}

function updateContracts(M, dt) {
  for (const p of M.players) {
    const c = p.contract; if (!c || p.st === "dead") continue;
    c.t -= dt;
    if (c.t <= 0) { p.contract = null; ev(M, "contractFail", { pid: p.id, kind: c.kind }); continue; }
    if (c.kind === "bounty") {
      const tgt = M.players.find((q) => q.id === c.targetId);
      if (!tgt || tgt.st === "dead") {
        const hunter = tgt && (tgt.lastAtk === p.id || isAlly(p, M.players.find((q) => q.id === tgt.lastAtk)));
        const bonus = hunter ? c.reward : Math.round(c.reward * 0.4);
        p.cash += bonus; p.contract = null;
        if (M.resurgeActive) reduceTeamResurge(M, p, 5);
        ev(M, "contractDone", { pid: p.id, kind: "bounty", reward: bonus, poached: !hunter });
      }
    } else if (c.kind === "scavenger") {
      const cid = c.crates[c.stage];
      const cr = M.crates[cid];
      if (!cr || cr.open) {
        const opener = cr && cr.openedBy ? M.players.find((q) => q.id === cr.openedBy) : null;
        const validOpener = !cr || !cr.openedBy || cr.openedBy === p.id || (opener && isAlly(p, opener));
        if (!validOpener) {
          const used = new Set(c.crates);
          const repl = M.crates.filter((x) => !x.open && !used.has(x.id))
            .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
          if (repl) c.crates[c.stage] = repl.id;
          else { p.contract = null; ev(M, "contractFail", { pid: p.id, kind: c.kind }); }
        } else {
          c.stage++;
          p.cash += 400;
          if (c.stage >= c.crates.length) {
            p.cash += 600;
            const totalReward = 400 * c.crates.length + 600;
            p.contract = null;
            if (M.resurgeActive) reduceTeamResurge(M, p, 5);
            ev(M, "contractDone", { pid: p.id, kind: "scavenger", reward: totalReward });
          } else ev(M, "contractStep", { pid: p.id, stage: c.stage, total: c.crates.length });
        }
      }
    } else if (c.kind === "recon") {
      if (p.st === "ground" && Math.hypot(p.x - c.fx, p.z - c.fz) < 6.5) {
        c.cap = Math.min(1, c.cap + dt / 10.0);
        if (c.cap >= 1) {
          p.cash += c.reward;
          p.reconStage = (M.gas ? M.gas.st : 0) + 2;
          p.contract = null;
          if (M.resurgeActive) reduceTeamResurge(M, p, 5);
          ev(M, "contractDone", { pid: p.id, kind: "recon", reward: c.reward });
        }
      }
    }
  }
}

function updateDrops(M, dt) {
  for (const d of M.drops) {
    if (d.landed) continue;
    d.y -= 14 * dt;
    if (d.y <= d.gy) {
      d.y = d.gy; d.landed = true;
      ev(M, "loadoutLand", { drop: d });
    }
  }
}

function updateStrikes(M, dt) {
  for (let i = M.strikes.length - 1; i >= 0; i--) {
    const s = M.strikes[i];
    s.t += dt;
    if (s.t >= 2.2) {
      const idx = Math.floor((s.t - 2.2) / 0.24);
      while (s.fired <= idx && s.fired < 6) {
        const off = (s.fired - 2.5) * 9.5;
        const ex = s.tx + s.dx * off, ez = s.tz + s.dz * off, ey = groundAt(M.W, ex, ez, 999);
        explode(M, { x: ex, y: ey + 0.4, z: ez, owner: s.owner, rad: 13, dmg: 170, wid: "airstrike" });
        s.fired++;
      }
    }
    if (s.t >= 4.4) { s.done = true; M.strikes.splice(i, 1); }
  }
}

// --- seats: seat 0 drives, seats 1+ are passengers who can aim and fire their own weapon
export const isGunner = (p) => p.st === "veh" && !!p.veh && p.seat > 0;
const _sw = { x: 0, y: 0, z: 0 };
export function seatWorld(v, k, out = _sw) {
  const L = SEATS[v.kind] || SEATS.suv, s = L[Math.min(k, L.length - 1)], c = Math.cos(v.yaw), sn = Math.sin(v.yaw);
  // right = (cos, -sin), rear = (sin, cos)
  out.x = v.x + c * s.x + sn * s.z; out.y = v.y + s.y; out.z = v.z - sn * s.x + c * s.z;
  return out;
}
function occupant(M, v, k) { const id = v.occ ? v.occ[k] : (k === 0 ? v.driver : null); return id != null ? M.players.find((q) => q.id === id) : null; }
// a vehicle can be boarded when a seat is free and everyone already aboard is on your team
export function canBoard(M, p, v) {
  if (!v || v.dead) return false;
  if (!v.occ) v.occ = new Array(VEHICLES[v.kind].seats || 1).fill(null);
  let free = false;
  for (let k = 0; k < v.occ.length; k++) {
    if (v.occ[k] == null) { free = true; continue; }
    const q = occupant(M, v, k);
    if (q && q !== p && !isAlly(p, q)) return false;
  }
  return free;
}
export function enterVehicle(M, p, v, seat = -1) {
  if (!v || v.dead || p.st !== "ground" || !canBoard(M, p, v)) return false;
  let k = seat;
  if (k < 0 || k >= v.occ.length || v.occ[k] != null) k = v.occ.indexOf(null);
  if (k < 0) return false;
  v.occ[k] = p.id; if (k === 0) v.driver = p.id;
  p.veh = v; p.seat = k; p.st = "veh"; p.swim = false; p.act = null; p.ads = false; p.adsT = 0; p.crouch = false; p.slideT = 0; p.sprint = false; p.tacSprint = false;
  const s = seatWorld(v, k); p.x = s.x; p.y = s.y; p.z = s.z; p.onGround = true;
  if (k === 0) p.yaw = v.yaw;
  ev(M, "vehEnter", { pid: p.id, vid: v.id, kind: v.kind, seat: k });
  return true;
}
// move to another free seat (seat < 0: the next free one, cycling)
export function switchSeat(M, p, seat = -1) {
  const v = p.veh; if (!v || !v.occ || p.st !== "veh") return false;
  const n = v.occ.length; let k = -1;
  if (seat >= 0) { if (seat < n && v.occ[seat] == null) k = seat; }
  else for (let i = 1; i < n; i++) { const c = (p.seat + i) % n; if (v.occ[c] == null) { k = c; break; } }
  if (k < 0 || k === p.seat) return false;
  v.occ[p.seat] = null; if (p.seat === 0) v.driver = null;
  v.occ[k] = p.id; if (k === 0) { v.driver = p.id; p.yaw = v.yaw; }
  const from = p.seat; p.seat = k; p.act = null; p.ads = false; p.adsT = 0;
  const s = seatWorld(v, k); p.x = s.x; p.y = s.y; p.z = s.z;
  ev(M, "seat", { pid: p.id, vid: v.id, from, seat: k });
  return true;
}

export function exitVehicle(M, p) {
  const v = p.veh; if (!v) return false;
  const k = p.seat | 0;
  if (v.occ && v.occ[k] === p.id) v.occ[k] = null;
  if (v.driver === p.id) v.driver = null;
  const S = VEHICLES[v.kind], st = (SEATS[v.kind] || SEATS.suv)[Math.min(k, (SEATS[v.kind] || SEATS.suv).length - 1)];
  const side = st.x < -0.01 ? -1 : 1, base = seatWorld(v, k, {});
  p.veh = null; p.seat = 0; p.st = "ground"; p.onGround = true; p.ads = false; p.adsT = 0;
  const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw), off = S.w * 0.5 + 0.95;
  p.x = clamp(base.x + rx * side * off, -985, 985);
  p.z = clamp(base.z + rz * side * off, -985, 985);
  const th = terrainH(M.W, p.x, p.z);
  if (th < -1.1 && groundAt(M.W, p.x, p.z, v.y + 1.5) === th) { p.y = SEA - 1.25; p.swim = true; }
  else { p.y = groundAt(M.W, p.x, p.z, v.y + 1.5); p.swim = false; }
  p.vx = 0; p.vy = 0; p.vz = 0;
  ev(M, "vehExit", { pid: p.id, vid: v.id });
  return true;
}

function damageVehicle(M, v, amt, atk) {
  if (v.dead || amt <= 0) return;
  v.hp -= amt;
  if (v.hp <= 0) {
    v.hp = 0; v.dead = true; v.speed = 0; v.latV = 0;
    // everyone aboard is thrown out, then caught in the blast
    const ids = v.occ ? v.occ.slice() : [v.driver];
    for (const id of ids) { if (id == null) continue; const q = M.players.find((o) => o.id === id); if (q && q.veh === v) exitVehicle(M, q); }
    explode(M, { x: v.x, y: v.y + 1.0, z: v.z, owner: atk ? atk.id : 0, rad: 10, dmg: 145, wid: "vehicle" });
    ev(M, "vehBoom", { vid: v.id, x: v.x, y: v.y, z: v.z });
  }
}

// a hull needs this much water under it
const BOAT_DRAFT = -0.75;
const wetAt = (W, x, z) => Math.abs(x) < 966 && Math.abs(z) < 966 && terrainH(W, x, z) < BOAT_DRAFT; // the map edge counts as a shore
function updateVehicles(M, dt) {
  const W = M.W;
  for (const v of M.vehicles) {
    if (v.dead) continue;
    const S = VEHICLES[v.kind];
    v.latV = v.latV || 0;
    if (!v.occ) v.occ = new Array(S.seats || 1).fill(null);
    // drop stale seat claims (died, ejected, moved elsewhere)
    for (let k = 0; k < v.occ.length; k++) {
      if (v.occ[k] == null) continue;
      const q = M.players.find((o) => o.id === v.occ[k]);
      if (!q || q.st !== "veh" || q.veh !== v || q.seat !== k) v.occ[k] = null;
    }
    v.driver = v.occ[0];
    const drv = v.driver != null ? M.players.find((q) => q.id === v.driver) : null;
    if (!drv) {
      v.driver = null;
      v.speed *= Math.exp(-dt * (v.water ? 0.9 : 2.8));
      v.latV *= Math.exp(-dt * (v.water ? 1.6 : 6.0));
      v.steer *= Math.exp(-dt * 6);
    } else {
      const inp = drv.inp;
      const hb = !!(inp.handbrake || inp.jump);
      const boost = inp.sprint ? (v.water ? 1.15 : 1.22) : 1.0;
      const targetSpd = inp.mz > 0 ? S.top * boost : inp.mz < 0 ? -S.rev : 0;
      const rate = inp.mz !== 0 ? S.acc : (v.water ? 2.2 : 5.5);
      v.steer = lerp(v.steer, -inp.mx, Math.min(1, dt * (v.water ? 4 : 8)));
      if (v.water) {
        // planing hull: throttle, coast, hard reverse-thrust on Space; slides wide in fast turns
        if (hb) v.speed *= Math.exp(-dt * 2.2);
        else v.speed += clamp(targetSpd - v.speed, -rate * dt, rate * dt);
        v.latV = lerp(v.latV, v.steer * Math.abs(v.speed) * 0.22, Math.min(1, dt * 1.8));
        const turnK = clamp(Math.abs(v.speed) / 4, 0.3, 1) * (1.1 - Math.abs(v.speed) / (S.top * 2.6));
        v.yaw = wrapA(v.yaw + v.steer * S.turn * turnK * (v.speed >= -0.3 ? 1 : -1) * dt);
      } else {
        const drifting = hb && Math.abs(v.speed) > 8 && Math.abs(v.steer) > 0.1;
        if (hb) v.speed *= Math.exp(-dt * (drifting ? 3.5 : 8.5)); // handbrake / drift
        else v.speed += clamp(targetSpd - v.speed, -rate * dt, rate * dt);
        if (drifting) v.latV = lerp(v.latV, v.steer * Math.abs(v.speed) * 0.55, Math.min(1, dt * 5));
        else v.latV *= Math.exp(-dt * 6.5);
        const turnDir = v.speed >= -0.3 ? 1 : -1;
        const turnK = clamp(Math.abs(v.speed) / 6, 0, 1) * (1.15 - Math.abs(v.speed) / (S.top * 2.2)) * (drifting ? 1.35 : 1);
        v.yaw = wrapA(v.yaw + v.steer * S.turn * turnK * turnDir * dt);
      }
      if (inp.interact) { inp.interact = false; exitVehicle(M, drv); }
    }
    const pilot = v.driver != null ? drv : null;
    if (Math.abs(v.speed) > 0.05 || Math.abs(v.latV) > 0.05) {
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
      const vx = fx * v.speed + rx * v.latV, vz = fz * v.speed + rz * v.latV;
      const nx = clamp(v.x + vx * dt, -970, 970);
      const nz = clamp(v.z + vz * dt, -970, 970);
      if (v.water) {
        // stays on water: probe the hull centre and the bow (or stern when reversing); land = beached, full stop
        const dir = v.speed >= 0 ? 1 : -1, reach = S.len * 0.46;
        const bx = nx + fx * reach * dir, bz = nz + fz * reach * dir;
        const tmp = { x: nx, y: SEA - 0.4, z: nz };
        collideCyl(W, tmp, S.w * 0.5, S.h);
        const hitBox = Math.hypot(tmp.x - nx, tmp.z - nz) > 0.08;
        if (!wetAt(W, nx, nz) || !wetAt(W, bx, bz) || hitBox) {
          const hard = Math.hypot(v.speed, v.latV);
          if (hard > 3) ev(M, "boatBeach", { vid: v.id, x: bx, y: SEA, z: bz, hard });
          if (hard > 14) damageVehicle(M, v, Math.round((hard - 14) * 6), null);
          v.speed = -0.12 * v.speed; v.latV = 0;
          v.beachT = M.t;
        } else { v.x = nx; v.z = nz; }
        v.y = SEA;
      } else {
        const th = terrainH(W, nx, nz);
        // check building / solid collisions
        const tmp = { x: nx, y: v.y + 0.3, z: nz };
        collideCyl(W, tmp, S.w * 0.58, S.h);
        const blocked = Math.hypot(tmp.x - nx, tmp.z - nz) > 0.08 || th < -0.5;
        if (blocked) {
          v.x = tmp.x; v.z = tmp.z;
          v.speed *= -0.25; v.latV *= -0.25;
        } else {
          v.x = nx; v.z = nz;
        }
        v.y = Math.max(SEA - 0.2, groundAt(W, v.x, v.z, v.y + 1.4, 1.2, 0.25));
      }
      v.wheelRot += v.speed * dt * 2.2;
      // roadkill check against enemy players
      const totSpd = Math.hypot(v.speed, v.latV);
      if (pilot && totSpd > 8.5) {
        for (const q of M.players) {
          if (q === pilot || isAlly(pilot, q) || q.st !== "ground") continue;
          if (Math.hypot(q.x - v.x, q.z - v.z) < S.w * 0.72 + 0.45 && Math.abs(q.y - v.y) < 1.8) {
            damage(M, q, Math.round(totSpd * 4.5), pilot, "vehicle", "body", q.x, q.y + 1, q.z);
          }
        }
      }
    }
    if (v.dead) continue;
    // carry everyone aboard to their seat
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    const pvx = fx * v.speed + rx * v.latV, pvz = fz * v.speed + rz * v.latV, spd = Math.hypot(pvx, pvz);
    for (let k = 0; k < v.occ.length; k++) {
      if (v.occ[k] == null) continue;
      const q = M.players.find((o) => o.id === v.occ[k]);
      if (!q || q.st !== "veh" || q.veh !== v) continue;
      const s = seatWorld(v, k); q.x = s.x; q.y = s.y; q.z = s.z;
      q.vx = pvx; q.vz = pvz; q.vy = 0; q.moveSpd = spd; q.onGround = true; q.swim = false;
    }
  }
}

function updateHighAlert(M) {
  const cosAim = Math.cos(10 * D2R);
  const cosFov = Math.cos(55 * D2R);
  const cosBack = -Math.cos(45 * D2R);
  for (const p of M.players) {
    if (p.perk !== "highalert" || p.st === "dead" || p.st === "plane" || p.target || p.pitBot) continue;
    if (M.t - (p.lastAlertT ?? -99) < 1.4) continue;
    const pfx = -Math.sin(p.yaw), pfz = -Math.cos(p.yaw);
    const prx = Math.cos(p.yaw), prz = -Math.sin(p.yaw);
    const pey = eyeY(p) - 0.15;
    for (const q of M.players) {
      if (q === p || isAlly(p, q) || q.st === "dead" || q.st === "plane" || q.target || q.pitBot) continue;
      if ((p.st === "pit") !== (q.st === "pit")) continue;
      const qey = eyeY(q);
      const dx = p.x - q.x, dy = (p.y + 1.2) - qey, dz = p.z - q.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.5 || dist > 140) continue;
      const cp = Math.cos(q.pitch || 0);
      const qfx = -Math.sin(q.yaw) * cp, qfy = Math.sin(q.pitch || 0), qfz = -Math.cos(q.yaw) * cp;
      const aimDot = (qfx * dx + qfy * dy + qfz * dz) / dist;
      if (aimDot < cosAim) continue;
      const vx = q.x - p.x, vz = q.z - p.z, hd = Math.hypot(vx, vz) || 1;
      const fDot = (pfx * vx + pfz * vz) / hd;
      if (fDot >= cosFov) continue;
      if (!losClear(M.W, q.x, qey, q.z, p.x, pey, p.z)) continue;
      const rDot = (prx * vx + prz * vz) / hd;
      const side = fDot <= cosBack ? "back" : (rDot >= 0 ? "right" : "left");
      p.lastAlertT = M.t;
      ev(M, "highAlert", { pid: p.id, side });
      break;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// main step
export function step(M, dt = DT) {
  M.t += dt;
  if (M.timers) for (let i = M.timers.length - 1; i >= 0; i--) if (M.t >= M.timers[i].t) { const f = M.timers[i].fn; M.timers.splice(i, 1); f(); }
  if (M.fireSaleT > 0) {
    M.fireSaleT = Math.max(0, M.fireSaleT - dt);
    if (M.fireSaleT <= 0) {
      if (M.worldEvent && M.worldEvent.kind === "firesale") M.worldEvent = null;
      ev(M, "worldEventEnd", { kind: "firesale" });
    }
  }
  if (M.resurgeActive && M.gas && M.gas.st >= 3) {
    M.resurgeActive = false;
    for (const q of M.players) q.resurgeT = 0;
    ev(M, "resurgeEnd", {});
  }
  if (M.mode === "br" && !M.over && M.gas) {
    const g = M.gas;
    if (!M.eventsDone.firesale && g.st === 1 && (g.ph === "shrink" || (g.dur - g.t) >= 15)) {
      triggerWorldEvent(M, "firesale");
    }
    if (!M.eventsDone.chopper && g.st === 2) {
      triggerWorldEvent(M, "chopper");
    }
    if (!M.eventsDone.jailbreak && ((g.st === 2 && g.t < 20) || g.st >= 3) && M.players.some((q) => q.st === "dead" && !q.target && !q.pitBot)) {
      triggerWorldEvent(M, "jailbreak");
    }
  }
  const P = M.plane;
  if (P && !P.gone) {
    P.s += P.speed * dt; planePos(M);
    if (P.s > P.len) P.gone = true;
  }
  updateVehicles(M, dt);
  updateChopper(M, dt);
  updatePit(M, dt);
  // Single-tick ally revive pass before player updates (prevents double-tick & exposes revBy cleanly)
  if (M.squads) {
    for (const ally of M.players) {
      if (ally.st !== "down") continue;
      const reviver = M.players.find((q) => isAlly(q, ally) && q.st === "ground" && Math.hypot(ally.x - q.x, ally.z - q.z) < 2.6 && (q.inp.holdE || q.bot));
      if (reviver) {
        ally.revBy = reviver.id;
        ally.revT += dt;
        if (ally.revT >= 3.0) {
          ally.st = "ground"; ally.hp = 45; ally.downHp = 100; ally.revT = 0; ally.revBy = 0; ally.lastDmgT = M.t;
          ev(M, "revived", { pid: ally.id, by: reviver.id });
        }
      } else ally.revBy = 0;
    }
  }
  for (const p of M.players) {
    const inp = p.inp;
    if (p.uavT > 0) p.uavT = Math.max(0, p.uavT - dt);
    if (p.stimT > 0) p.stimT = Math.max(0, p.stimT - dt);
    if (p.regT > 0) p.regT = Math.max(0, p.regT - dt);
    const wantTacMax = p.perk === "doubletime" ? 5.0 : 3.6;
    if (p.tacMax !== wantTacMax) {
      if (wantTacMax > p.tacMax) p.tacT = Math.min(wantTacMax, p.tacT + (wantTacMax - p.tacMax));
      else p.tacT = Math.min(p.tacT, wantTacMax);
      p.tacMax = wantTacMax;
    }
    if (p.st === "dead") {
      if (M.resurgeActive && p.resurgeT > 0) {
        p.resurgeT = Math.max(0, p.resurgeT - dt);
        if (p.resurgeT <= 0) triggerResurgeRedeploy(M, p);
      }
      clearEdges(inp); continue;
    }
    if (p.st !== "down" && p.st !== "plane" && !p.target && !p.inGas && p.hp > 0 && p.hp < MAX_HP) {
      if (M.t - p.lastDmgT >= 6.5 || p.regT > 0) p.hp = Math.min(MAX_HP, p.hp + 14 * dt);
    }
    if (p.st === "veh") {
      p.yaw = inp.yaw; p.pitch = clamp(inp.pitch, p.seat > 0 ? -1.45 : -1.2, p.seat > 0 ? 1.45 : 1.2);
      if (inp.seatNext != null && inp.seatNext !== false) switchSeat(M, p, typeof inp.seatNext === "number" ? inp.seatNext : -1);
      if (p.st === "veh" && p.seat > 0) {
        if (inp.interact) exitVehicle(M, p);
        else updateWeapon(M, p, inp, dt);
      }
      clearEdges(inp); continue;
    }
    p.yaw = inp.yaw; p.pitch = clamp(inp.pitch, -1.45, 1.45);
    if (p.st === "plane") {
      if (P) { p.x = P.x; p.z = P.z; p.y = P.y - 3; p.vx = P.dx * P.speed; p.vz = P.dz * P.speed; p.vy = 0; }
      const can = P && P.s > 140;
      if ((inp.jump && can) || (P && P.s >= P.eject)) {
        p.st = "fall"; p.fallT = 0; p.opened = false; p.vx = P.dx * 30; p.vz = P.dz * 30; p.vy = -5; p.y = P.y - 6;
        ev(M, "jump", { pid: p.id, plane: true });
        inp.jump = false;
      }
    } else if (p.st === "fall" || p.st === "chute") moveAir(M, p, inp, dt);
    else if (p.st === "zip") moveZip(M, p, inp, dt);
    else if (p.st === "down") updateDowned(M, p, inp, dt);
    else if (p.st === "pit") {
      if (!M.pit || M.pit.countdown <= 0) { moveGround(M, p, inp, dt); updateWeapon(M, p, inp, dt); }
    } else {
      moveGround(M, p, inp, dt); updateWeapon(M, p, inp, dt);
    }
    if (p.st === "ground") {
      if (inp.interact) {
        let b = null;
        if (inp.target) {
          const tg = inp.target;
          if (tg.crate) { if (!tg.crate.open && Math.hypot(tg.crate.x - p.x, tg.crate.z - p.z) < 2.8) b = tg; }
          else if (tg.veh) { if (!tg.veh.dead && Math.hypot(tg.veh.x - p.x, tg.veh.z - p.z) < (tg.veh.water ? 5.6 : 4.2)) b = tg; }
          else if (tg.vault) { if (!tg.vault.open && Math.hypot(tg.vault.x - p.x, tg.vault.z - p.z) < 3.5) b = tg; }
          else if (tg.item && !tg.item.gone && Math.hypot(tg.item.x - p.x, tg.item.z - p.z) < 2.8) b = tg;
        } else b = bestInteract(M, p);
        if (b) {
          if (b.revive) { /* handled by continuous hold */ }
          else if (b.drop) claimLoadoutDrop(M, p, b.drop);
          else if (b.buy) ev(M, "openBuy", { pid: p.id, buy: b.buy });
          else if (b.vault) openVault(M, p, b.vault);
          else if (b.contract) startContract(M, p, b.contract);
          else if (b.veh) enterVehicle(M, p, b.veh, b.seat != null ? b.seat : -1);
          else if (b.k === "zipline") startZipline(M, p, b.z, b.dir);
          else if (b.crate) openCrate(M, b.crate, p);
          else if (b.item) takeItem(M, p, b.item);
        }
      }
      p.autoT -= dt;
      if (p.autoT <= 0) {
        p.autoT = 0.15; itemsNear(M, p.x, p.z, 1.5, _items);
        for (const it of _items) if (it.k !== "weapon" && !it.gone && Math.abs(it.y - p.y) < 1.6) takeItem(M, p, it);
      }
    }
    clearEdges(inp);
  }
  updateProj(M, dt);
  updateDrops(M, dt);
  updateStrikes(M, dt);
  updateContracts(M, dt);
  updateGas(M, dt);
  M.highAlertT -= dt;
  if (M.highAlertT <= 0) { M.highAlertT = 0.15; updateHighAlert(M); }
  if (M.sounds.length && M.t - M.sounds[0].t > 2) M.sounds = M.sounds.filter((s) => M.t - s.t < 2);
  if (M.mode === "range") for (const p of M.players) if (p.target && p.strafe && p.st !== "dead") { p.x = p.home.x + Math.sin(M.t * 0.9 + p.id) * p.strafe; p.moveSpd = Math.abs(Math.cos(M.t * 0.9 + p.id) * p.strafe * 0.9); p.yaw = Math.cos(M.t * 0.9 + p.id) > 0 ? -Math.PI / 2 : Math.PI / 2; }
}
function claimLoadoutDrop(M, p, d) {
  if (!p || p.st !== "ground") return;
  if (!d.claimedBy) d.claimedBy = [];
  if (Array.isArray(d.claimedBy)) {
    if (d.claimedBy.includes(p.id)) return;
    d.claimedBy.push(p.id);
  } else {
    if (d.claimedBy.has(p.id)) return;
    d.claimedBy.add(p.id);
  }
  if (!M.squads) d.opened = true;
  const ld = p.loadout || LOADOUT_DEFAULTS;
  const w0 = WEAPONS[ld.primary] ? ld.primary : LOADOUT_DEFAULTS.primary;
  const w1 = WEAPONS[ld.secondary] ? ld.secondary : LOADOUT_DEFAULTS.secondary;
  p.inv.w[0] = { id: w0, r: 4, mag: WEAPONS[w0].mag };
  p.inv.w[1] = { id: w1, r: 4, mag: WEAPONS[w1].mag };
  p.inv.slot = 0; p.act = null;
  const a0 = WEAPONS[w0].ammo, a1 = WEAPONS[w1].ammo;
  p.inv.ammo[a0] = AMMO[a0].max; p.inv.ammo[a1] = AMMO[a1].max;
  p.perk = PERKS[ld.perk] ? ld.perk : LOADOUT_DEFAULTS.perk;
  p.tacMax = p.perk === "doubletime" ? 5.0 : 3.6;
  p.tacT = p.tacMax; p.tacCool = false;
  p.pl = [PLATE_HP, PLATE_HP, PLATE_HP];
  p.inv.plate = ITEMS.plate.max;
  p.inv.medkit = Math.min(ITEMS.medkit.max, p.inv.medkit + 1);
  p.inv.frag = Math.min(ITEMS.frag.max, p.inv.frag + 2);
  if (ld.tactical === "stim") p.inv.stim = Math.min(ITEMS.stim.max, (p.inv.stim || 0) + 2);
  else p.inv.smoke = Math.min(ITEMS.smoke.max, (p.inv.smoke || 0) + 2);
  ev(M, "loadoutClaim", { pid: p.id, drop: d });
}
function updateDowned(M, p, inp, dt) {
  const selfRevving = !!(p.selfRev && !p.revBy && (inp.holdE || inp.interact || p.bot));
  if (!p.revBy && !selfRevving) p.downHp -= 6.0 * dt;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  const wx = fx * inp.mz + rx * inp.mx, wz = fz * inp.mz + rz * inp.mx;
  const wl = Math.hypot(wx, wz);
  const spd = (selfRevving || p.revBy) ? 0.25 : 1.25;
  p.vx = wl > 0.05 ? wx / wl * spd : 0; p.vz = wl > 0.05 ? wz / wl * spd : 0;
  p.x = clamp(p.x + p.vx * dt, -985, 985); p.z = clamp(p.z + p.vz * dt, -985, 985);
  collideCyl(M.W, p, RAD, 0.8);
  p.y = groundAt(M.W, p.x, p.z, p.y + 0.6, 0.6, 0.18);
  p.moveSpd = Math.hypot(p.vx, p.vz);
  if (selfRevving) {
    p.revT += dt;
    if (p.revT >= 3.2) {
      p.selfRev = false; p.st = "ground"; p.hp = 50; p.downHp = 100; p.revT = 0; p.revBy = 0; p.lastDmgT = M.t;
      ev(M, "revived", { pid: p.id, by: p.id, self: true });
      return;
    }
  } else if (!p.revBy) p.revT = Math.max(0, p.revT - dt * 1.5);
  if (p.downHp <= 0) {
    const atk = p.lastAtk ? M.players.find((q) => q.id === p.lastAtk) : null;
    killPlayer(M, p, atk, p.downWid || "bleed", false, true);
  }
}
function clearEdges(inp) { inp.seatNext = null; inp.target = null; inp.jump = false; inp.reload = false; inp.interact = false; inp.melee = false; inp.slot = -1; inp.heal = null; inp.use = null; inp.throw = null; inp.slide = false; }

// ---------------------------------------------------------------------------------------------
// practice range setup
export function setupRange(M, human) {
  const W = M.W, R = W.special.range;
  M.infAmmo = true;
  Object.assign(human, { st: "ground", x: R.x, z: R.z + 3, y: groundAt(W, R.x, R.z + 3, 99), yaw: 0, onGround: true });
  human.inp.yaw = 0;
  let k = 0;
  for (const wid of WEAPON_IDS) {
    const x = R.x - 22 + k * 4, z = R.z + 8;
    addItem(M, { k: "weapon", w: wid, r: 2, mag: WEAPONS[wid].mag, x, y: groundAt(W, x, z, 99), z, rack: true });
    k++;
  }
  const extra = [["plate", 5], ["bandage", 3], ["medkit", 2], ["stim", 2], ["frag", 3], ["smoke", 2], ["gasmask", 1], ["selfrev", 1]];
  extra.forEach(([kk, n], i) => { const x = R.x + 26 + i * 2.4, z = R.z + 8; addItem(M, { k: kk, n, x, y: groundAt(W, x, z, 99), z, rack: true }); });
  const dists = [10, 25, 50, 75, 100, 150, 220];
  dists.forEach((d, i) => {
    const x = R.x + ((i % 3) - 1) * 6, z = R.z - d, y = groundAt(W, x, z, 99);
    const t = addPlayer(M, d + " m", { target: true, st: "ground", x, y, z, yaw: Math.PI, home: { x, y, z, pl: i % 2 ? [50, 50, 50] : [0, 0, 0] }, strafe: i === 2 || i === 4 ? 5 : 0 });
    t.pl = t.home.pl.slice(); t.onGround = true;
  });
}
