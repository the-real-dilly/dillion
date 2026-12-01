// DILLION: LAST ZONE - match simulation. Pure game state + fixed-step update, no THREE/DOM.
// Everything a player (human or bot) does arrives as an input struct in p.inp, so the same code
// can later run on an authoritative server. Outputs are state + an event queue (M.events).
import { clamp, lerp, wrapA, mulberry32 } from "./util.js";
import { WEAPONS, WEAPON_IDS, AMMO, ITEMS, RARITY, LOOT_TIERS, WEAPON_WEIGHTS, GAS_STAGES, GAS_START_R, PLATE_HP, PLATE_TIME, MAX_HP, GASMASK_DUR, CALLSIGNS, BUY_ITEMS, VEHICLES, CONTRACTS } from "./data.js";
import { terrainH, groundAt, collideCyl, ceilingAt, raycast, losClear, SEA, SURF, surfaceAt, POI, boxesNear } from "./world.js";

export const DT = 1 / 60;
const D2R = Math.PI / 180;
const GRAV = 22, JUMP_V = 6.2, RAD = 0.36;
export const STAND_H = 1.8, CROUCH_H = 1.25;

export function emptyInput() {
  return { mx: 0, mz: 0, yaw: 0, pitch: 0, fire: false, ads: false, sprint: false, crouch: false, slide: false, jump: false, reload: false, interact: false, holdE: false, melee: false, slot: -1, heal: null, throw: null, plateHold: false };
}

export function createMatch(W, opts = {}) {
  const seed = (opts.seed != null ? opts.seed : (Math.random() * 2 ** 31) | 0) >>> 0;
  const M = {
    W, seed, rng: mulberry32(seed), lrng: mulberry32(seed ^ 0x51ed), t: 0, mode: opts.mode || "br", phase: "plane", squads: !!opts.squads,
    players: [], items: [], igrid: new Map(), crates: [], proj: [], smokes: [], sounds: [], events: [], nextId: 1, alive: 0, over: false, winner: null,
    vehicles: [], contracts: [], drops: [], strikes: [], pit: null,
    infAmmo: !!opts.infAmmo, gasOn: opts.mode !== "range", diff: opts.difficulty || "normal", stats: { shots: 0 }
  };
  // crates + vehicles + contracts + floor loot from the world's spawn points (deterministic from seed)
  for (const c of W.crates) M.crates.push({ id: M.crates.length, x: c.x, y: c.y, z: c.z, tier: c.tier, open: false });
  if (W.vehSpawns) for (const vs of W.vehSpawns) {
    const S = VEHICLES[vs.kind];
    M.vehicles.push({ id: vs.id, kind: vs.kind, x: vs.x, y: vs.y, z: vs.z, yaw: vs.yaw, speed: 0, steer: 0, hp: S.hp, maxHp: S.hp, driver: null, dead: false, wheelRot: 0 });
  }
  if (W.contractSpawns && M.mode === "br") for (const cs of W.contractSpawns) {
    M.contracts.push({ id: cs.id, kind: cs.kind, x: cs.x, y: cs.y, z: cs.z, taken: false });
  }
  if (M.mode === "br") {
    const pc = M.lrng.int(0, M.crates.length - 1); M.crates[pc].pickle = true;
    for (const s of W.loot) { if (M.lrng() < 0.78) spawnLootAt(M, s.x, s.y, s.z, s.tier, true); }
    makePlane(M);
    initGas(M);
  }
  return M;
}

// ---------------------------------------------------------------------------------------------
// players
export function addPlayer(M, name, o = {}) {
  const id = M.nextId++;
  const p = {
    id, team: o.team != null ? o.team : id, name, bot: !!o.bot, human: !!o.human, target: !!o.target, pitBot: !!o.pitBot,
    x: o.x || 0, y: o.y || 0, z: o.z || 0, vx: 0, vy: 0, vz: 0, yaw: o.yaw || 0, pitch: 0,
    st: o.st || "plane", onGround: false, crouch: false, sprint: false, ads: false, adsT: 0, swim: false, moveSpd: 0,
    slideT: 0, slideDx: 0, slideDz: 0, slideCd: 0, mantleT: 0, mantleX: 0, mantleY: 0, mantleZ: 0,
    hp: MAX_HP, downHp: 100, revT: 0, revBy: 0, pl: [0, 0, 0],
    cash: o.cash != null ? o.cash : (M.mode === "br" ? 400 : 5000), mask: 0, selfRev: false, uavT: 0, airstrikes: 0, reconStage: -1, contract: null, veh: null, pitUsed: false,
    inv: { w: [null, null], slot: 0, ammo: { light: 0, heavy: 0, shell: 0, sniper: 0 }, plate: 0, bandage: 0, medkit: 0, frag: 0, smoke: 0, pickle: 0 },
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
function spawnLootAt(M, x, y, z, tier, withAmmo) {
  const it = makeLoot(M.lrng, tier); Object.assign(it, { x, y, z }); addItem(M, it);
  if (it.k === "weapon" && withAmmo) addItem(M, { k: "ammo", a: WEAPONS[it.w].ammo, n: AMMO[WEAPONS[it.w].ammo].pickup, x: x + 0.7, y, z: z + 0.4 });
}
function openCrate(M, c, p) {
  c.open = true; const r = M.lrng; const n = 3 + (c.tier >= 3 ? 1 : 0);
  const ring = (k) => { const a = k / (n + 2) * Math.PI * 2 + 0.4; return [c.x + Math.cos(a) * 1.3, c.z + Math.sin(a) * 1.3]; };
  const tier = Math.min(4, c.tier + 1);
  const list = [makeLoot(r, tier, "weapon"), makeLoot(r, tier, "plate"), makeLoot(r, tier, "cash"), makeLoot(r, tier)];
  if (n > 3) list.push(makeLoot(r, tier, r() < 0.5 ? "medkit" : "frag"));
  list.splice(1, 0, { k: "ammo", a: WEAPONS[list[0].w].ammo, n: AMMO[WEAPONS[list[0].w].ammo].pickup * 2 });
  if (c.pickle) list.push({ k: "pickle", n: 1 });
  list.forEach((it, k) => { const [x, z] = ring(k); Object.assign(it, { x, y: groundAt(M.W, x, z, c.y + 1), z }); addItem(M, it); });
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
  // Priority: downed ally -> loadout drop -> Buy Station -> contract -> vehicle -> crate -> floor loot
  for (const ally of M.players) {
    if (isAlly(p, ally) && ally.st === "down" && Math.hypot(ally.x - p.x, ally.z - p.z) < 2.6) return { revive: ally };
  }
  for (const d of M.drops) {
    if (d.landed && !d.opened && Math.hypot(d.x - p.x, d.z - p.z) < 3.0 && Math.abs(d.y - p.y) < 2.5) return { drop: d };
  }
  const bs = nearBuyStation(M, p);
  if (bs) return { buy: bs };
  if (!p.contract) for (const ct of M.contracts) {
    if (!ct.taken && Math.hypot(ct.x - p.x, ct.z - p.z) < 2.6 && Math.abs(ct.y - p.y) < 2.2) return { contract: ct };
  }
  for (const v of M.vehicles) {
    if (!v.dead && !v.driver && Math.hypot(v.x - p.x, v.z - p.z) < 3.8 && Math.abs(v.y - p.y) < 2.5) return { veh: v };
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
  for (const k of ["plate", "bandage", "medkit", "frag", "smoke"]) if (inv[k] > 0) list.push({ k, n: inv[k] });
  if (p.cash >= 200) list.push({ k: "cash", n: Math.min(2000, Math.round(p.cash * 0.5)) });
  if (p.bot && list.length < 3) list.push({ k: "plate", n: 1 });
  list.forEach((it, k) => { const a = k / list.length * Math.PI * 2, rr = 1.0 + (k % 2) * 0.6; const x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr; Object.assign(it, { x, y: groundAt(M.W, x, z, p.y + 1.5), z }); addItem(M, it); });
  inv.w = [null, null]; for (const a in inv.ammo) inv.ammo[a] = 0; for (const k of ["plate", "bandage", "medkit", "frag", "smoke"]) inv[k] = 0;
}

// ---------------------------------------------------------------------------------------------
// gas
function initGas(M) {
  M.gas = { st: 0, ph: "wait", t: GAS_STAGES[0].wait, dur: GAS_STAGES[0].wait, cx: 0, cz: 0, r: GAS_START_R, ox: 0, oz: 0, or: GAS_START_R, nx: 0, nz: 0, nr: 0, dps: 1 };
  chooseNext(M);
}
function chooseNext(M) {
  const g = M.gas, S = GAS_STAGES[g.st], r = M.rng; let best = null;
  for (let k = 0; k < 40; k++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * Math.max(0, g.r - S.r) * (g.st === 0 ? 0.55 : 0.92);
    const x = g.cx + Math.cos(a) * d, z = g.cz + Math.sin(a) * d;
    best = [x, z]; if (terrainH(M.W, x, z) > 1.5 && Math.hypot(x, z) < 700) break;
  }
  g.nx = best[0]; g.nz = best[1]; g.nr = S.r;
}
function updateGas(M, dt) {
  const g = M.gas; if (!g || !M.gasOn || M.over) return;
  g.t -= dt;
  if (g.ph === "wait" && g.t <= 0) { const S = GAS_STAGES[g.st]; g.ph = "shrink"; g.t = g.dur = S.shrink; g.ox = g.cx; g.oz = g.cz; g.or = g.r; g.dps = S.dps; ev(M, "gasShrink", { st: g.st }); }
  if (g.ph === "shrink") {
    const k = clamp(1 - g.t / g.dur, 0, 1);
    g.cx = lerp(g.ox, g.nx, k); g.cz = lerp(g.oz, g.nz, k); g.r = lerp(g.or, g.nr, k);
    if (g.t <= 0) {
      g.st++;
      if (g.st < GAS_STAGES.length) { const S = GAS_STAGES[g.st]; g.ph = "wait"; g.t = g.dur = S.wait; chooseNext(M); ev(M, "gasStage", { st: g.st }); }
      else { g.ph = "done"; g.t = 0; g.dps = GAS_STAGES[GAS_STAGES.length - 1].dps * 1.5; }
    }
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
  while (g.st < st && g.ph !== "done") { if (g.ph === "wait") g.t = 0; else { g.t = 0; } updateGas(M, 0.0001); updateGas(M, 0.0001); }
}

// ---------------------------------------------------------------------------------------------
// damage
export function damage(M, p, amt, atk, wid, zone, hx, hy, hz) {
  if (p.st === "dead" || amt <= 0) return 0;
  if (atk && isAlly(atk, p)) return 0; // no friendly fire in Trios
  if (p.god) { ev(M, "hit", { pid: p.id, by: atk ? atk.id : 0, dmg: amt, zone, armor: false, kill: false, x: hx, y: hy, z: hz, wid }); return 0; }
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
    p.st = "down"; p.hp = 1; p.downHp = 100; p.revT = 0; p.downWid = wid; p.act = null; p.ads = false; p.slideT = 0;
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
    const winTeam = live.length ? live[0].team : (fallback ? fallback.team : 0);
    M.winner = live.find((q) => q.human) || live[0] || fallback;
    for (const q of M.players) if (q.team === winTeam && !q.target && !q.pitBot) q.place = 1;
    ev(M, "win", { pid: M.winner ? M.winner.id : 0, team: winTeam });
  }
}
function killPlayer(M, p, atk, wid, head, fromDown = false) {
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
  // Second chance: send human player to THE PIT on first elimination (stages 1-4, > 4 alive)!
  const pitEligible = M.mode === "br" && p.human && !p.pitUsed && !M.over && M.alive > 4 && M.gas && M.gas.st <= 3 && !M.pit;
  if (pitEligible) {
    dropAll(M, p);
    p.cash = Math.round(p.cash * 0.5);
    enterPit(M, p);
    return;
  }
  p.hp = 0; p.st = "dead"; p.deathT = M.t; p.act = null; p.ads = false; p.slideT = 0;
  if (!atk && p.lastAtk && M.t - p.lastAtkT < 10) atk = M.players.find((q) => q.id === p.lastAtk);
  if (atk && atk !== p) { atk.kills++; atk.cash += 500; }
  if (!p.target && !p.pitBot) {
    p.place = M.alive; M.alive--; dropAll(M, p);
    // In Trios, if everyone on this team is downed (none standing), finish them
    if (M.squads) {
      const mates = M.players.filter((q) => q !== p && isAlly(p, q));
      if (mates.every((q) => q.st === "dead" || q.st === "down")) {
        for (const m of mates) if (m.st === "down") { m.downHp = 0; killPlayer(M, m, atk, wid, false, true); }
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
  const h = p.st === "down" ? 0.78 : (p.st === "ground" || p.st === "pit") && p.crouch ? CROUCH_H : STAND_H;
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
  let maxT = w ? w.t : range, hitP = null, zone = null, hitV = null;
  for (const q of M.players) {
    if (q === shooter || isAlly(shooter, q) || q.st === "dead" || q.st === "plane") continue;
    const h = rayPlayer(ox, oy, oz, dx, dy, dz, q, maxT);
    if (h && h.t < maxT) { maxT = h.t; hitP = q; zone = h.zone; }
  }
  if (M.vehicles) for (const v of M.vehicles) {
    if (v.dead || (shooter && shooter.veh === v)) continue;
    const S = VEHICLES[v.kind];
    const t = raySphere(ox, oy, oz, dx, dy, dz, v.x, v.y + S.h * 0.55, v.z, Math.max(S.w, S.len) * 0.45);
    if (t != null && t < maxT) { maxT = t; hitV = v; hitP = null; zone = null; }
  }
  return { t: maxT, p: hitP, v: hitV, zone, w: (hitP || hitV) ? null : w, x: ox + dx * maxT, y: oy + dy * maxT, z: oz + dz * maxT };
}

// ---------------------------------------------------------------------------------------------
// weapons
function spreadDeg(p, W) {
  const R = RARITY[p.inv.w[p.inv.slot].r];
  let s = lerp(W.hip, W.ads, p.adsT);
  if (p.moveSpd > 1) s += p.adsT > 0.5 ? 0.5 : W.hip * 0.45;
  if (!p.onGround) s += 2.5;
  if (p.crouch) s *= 0.8;
  return s * R.ctl + p.bloom * (1 - 0.55 * p.adsT);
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
    }
    ev(M, "shot", { pid: p.id, wid: w.id, k, ox: ex, oy: ey, oz: ez, x: h.x, y: h.y, z: h.z, hp: hitInfo, s: h.v ? SURF.METAL : (h.w ? h.w.s : -1), nx: h.w ? h.w.nx : 0, ny: h.w ? h.w.ny : 1, nz: h.w ? h.w.nz : 0, miss: !h.w && !h.p && !h.v });
  }
  ev(M, "fire", { pid: p.id, wid: w.id, x: ex, y: ey, z: ez });
  M.sounds.push({ x: ex, z: ez, t: M.t, pid: p.id, loud: W.snd === "suppressed" ? 0.45 : (W.cls === "Sniper" || W.cls === "Shotgun" ? 1.4 : 1) });
  // recoil (degrees -> radians) and bloom
  const ctl = R.ctl * (p.adsT > 0.5 ? 0.8 : 1) * (p.crouch ? 0.85 : 1);
  p.recP += W.rec[0] * ctl * (0.85 + rng() * 0.3) * D2R;
  p.recY += W.rec[1 + (p.shotN % (W.rec.length - 1))] * ctl * D2R;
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
  const w = curWeapon(p), canUse = (p.st === "ground" || p.st === "pit") && !p.swim;
  p.ads = !!(inp.ads && canUse && (w || inv.slot === 2) && (!p.act || p.act.k === "reload")) && inv.slot !== 2;
  p.adsT = clamp(p.adsT + (p.ads ? dt / 0.2 : -dt / 0.15), 0, 1);
  // actions in progress
  if (p.act) {
    p.act.t += dt;
    if (p.act.t >= p.act.dur) {
      const a = p.act; p.act = null;
      if (a.k === "reload" && w) { const W = WEAPONS[w.id]; const need = W.mag - w.mag, have = M.infAmmo && p.human ? need : inv.ammo[W.ammo]; const n = Math.min(need, have); w.mag += n; if (!(M.infAmmo && p.human)) inv.ammo[W.ammo] -= n; ev(M, "reloaded", { pid: p.id }); }
      if (a.k === "plate") { const i = p.pl.findIndex((v) => v < PLATE_HP); if (i >= 0 && inv.plate > 0) { p.pl[i] = PLATE_HP; inv.plate--; ev(M, "plated", { pid: p.id, n: i }); } if (inp.plateHold && inv.plate > 0 && !plateMax(p)) startAct(M, p, "plate"); }
      if (a.k === "bandage") { inv.bandage--; p.hp = Math.min(MAX_HP, p.hp + ITEMS.bandage.heal); ev(M, "healed", { pid: p.id }); }
      if (a.k === "medkit") { inv.medkit--; p.hp = MAX_HP; ev(M, "healed", { pid: p.id }); }
    }
  }
  if (!canUse) { p.trig = inp.fire; return; }
  // heal / plate requests
  if (inp.heal) {
    const k = inp.heal;
    if (k === "plate" && inv.plate > 0 && !plateMax(p)) startAct(M, p, "plate");
    else if ((k === "bandage" || k === "medkit") && inv[k] > 0 && p.hp < MAX_HP) startAct(M, p, k);
    else if (k === "heal") { if (inv.medkit > 0 && p.hp < 60 && p.hp < MAX_HP) startAct(M, p, "medkit"); else if (inv.bandage > 0 && p.hp < MAX_HP) startAct(M, p, "bandage"); else if (inv.medkit > 0 && p.hp < MAX_HP) startAct(M, p, "medkit"); }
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
  if ((inp.melee || (inv.slot === 2 && inp.fire && !p.trig)) && p.meleeCd <= 0) melee(M, p);
  // throwables
  if (inp.throw && p.throwCd <= 0 && inv[inp.throw] > 0) {
    inv[inp.throw]--; p.throwCd = 0.9;
    const cp = Math.cos(p.pitch + 0.12), dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch + 0.12), dz = -Math.cos(p.yaw) * cp;
    const sp = 19;
    M.proj.push({ k: inp.throw, x: p.x + dx * 0.6, y: eyeY(p) - 0.1, z: p.z + dz * 0.6, vx: dx * sp + p.vx * 0.5, vy: dy * sp + 3.5, vz: dz * sp + p.vz * 0.5, fuse: inp.throw === "frag" ? 3.0 : 1.4, owner: p.id, id: M.nextId++ });
    ev(M, "throw", { pid: p.id, k: inp.throw });
  }
  p.trig = inp.fire;
}
function startAct(M, p, k, dur) {
  const D = { plate: PLATE_TIME, bandage: ITEMS.bandage.time, medkit: ITEMS.medkit.time };
  p.act = { k, t: 0, dur: dur || D[k] }; ev(M, "act", { pid: p.id, k });
}
function melee(M, p) {
  p.meleeCd = 0.75; const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  let best = null, bd = 2.4;
  for (const q of M.players) {
    if (q === p || q.st === "dead" || q.st === "plane") continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > bd || Math.abs(q.y - p.y) > 1.5) continue;
    if ((dx * fx + dz * fz) / Math.max(d, 0.01) < 0.5) continue; bd = d; best = q;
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
    if (p.mantleT <= 0) { p.x = p.mantleX; p.z = p.mantleZ; p.y = p.mantleY; p.onGround = true; }
    return;
  }
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let wx = fx * inp.mz + rx * inp.mx, wz = fz * inp.mz + rz * inp.mx; const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
  // Tactical Sprint-Slide: press crouch while sprinting on ground!
  if ((inp.slide || (inp.crouch && !p.crouch)) && p.sprint && p.onGround && !p.swim && p.slideT <= 0 && p.slideCd <= 0 && p.moveSpd > 5.0) {
    p.slideT = 0.72; p.slideCd = 1.05;
    const dl = Math.hypot(p.vx, p.vz) || 1;
    p.slideDx = p.vx / dl; p.slideDz = p.vz / dl;
    ev(M, "slide", { pid: p.id, x: p.x, y: p.y, z: p.z });
  }
  if (p.slideT > 0) {
    p.slideT = Math.max(0, p.slideT - dt);
    p.crouch = true; p.sprint = false;
    const sSpd = lerp(3.4, 10.2, p.slideT / 0.72);
    p.vx = p.slideDx * sSpd; p.vz = p.slideDz * sSpd;
    if (inp.jump) { p.slideT = 0; p.crouch = false; p.vy = JUMP_V * 1.05; p.onGround = false; ev(M, "jump", { pid: p.id }); }
  } else {
    p.crouch = !!inp.crouch && !p.swim;
    p.sprint = !!inp.sprint && inp.mz > 0.3 && !p.ads && !p.crouch && !p.swim && M.t - p.lastShotT > 0.3 && (!p.act || p.act.k === "reload");
    let spd = p.swim ? 2.8 : p.crouch ? 2.5 : p.sprint ? 7.2 : 4.6;
    if (p.adsT > 0.3) spd *= 0.62;
    if (p.act && p.act.k !== "reload") spd = Math.min(spd, 2.4);
    if (w) spd *= WEAPONS[w.id].move;
    if (inp.mz < -0.1 && !p.swim) spd *= 0.85;
    const acc = p.onGround ? 14 : 2.5;
    p.vx += (wx * spd - p.vx) * Math.min(1, acc * dt); p.vz += (wz * spd - p.vz) * Math.min(1, acc * dt);
    // vertical + mantle/vault check on jump
    if (p.swim) { p.vy = 0; }
    else if (p.onGround && inp.jump) {
      if (inp.mz > 0.2 && tryMantle(M, p, fx, fz)) return;
      p.vy = JUMP_V; p.onGround = false; ev(M, "jump", { pid: p.id });
    } else if (!p.onGround) {
      if (inp.jump && p.vy > -3 && inp.mz > 0.2 && tryMantle(M, p, fx, fz)) return;
      p.vy -= GRAV * dt;
    }
  }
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
    if (inp.jump && p.chuteT > 0.8) { p.st = "fall"; p.fallT = 0; ev(M, "chute", { pid: p.id, open: false }); }
    else if (agl < 1.6) { p.st = "ground"; p.onGround = true; p.vy = 0; p.landT = M.t; ev(M, "chute", { pid: p.id, open: false }); ev(M, "landed", { pid: p.id, x: p.x, y: p.y, z: p.z }); }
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
      if (Math.abs(vn) > 2) ev(M, "bounce", { x: g.x, y: g.y, z: g.z });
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
  ev(M, "explode", { x: g.x, y: g.y, z: g.z, big: rad > 10 });
  M.sounds.push({ x: g.x, z: g.z, t: M.t, pid: g.owner, loud: 2.2 });
  for (const q of M.players) {
    if (q.st === "dead" || q.st === "plane") continue;
    const d = Math.hypot(q.x - g.x, q.y + 1 - g.y, q.z - g.z); if (d > rad) continue;
    if (wid === "frag" && !losClear(M.W, g.x, g.y + 0.3, g.z, q.x, q.y + 1.2, q.z)) continue;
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

export function buyItem(M, p, itemId) {
  if (!p || p.st !== "ground") return { ok: false, msg: "Must be on foot" };
  const bi = BUY_ITEMS.find((b) => b.id === itemId);
  if (!bi) return { ok: false, msg: "Unknown item" };
  if (p.cash < bi.cost) return { ok: false, msg: "Not enough cash ($" + bi.cost + ")" };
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
    ev(M, "uav", { pid: p.id });
  } else if (itemId === "airstrike") {
    p.airstrikes = (p.airstrikes || 0) + 1;
  } else if (itemId === "loadout") {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const tx = clamp(p.x + fx * 14, -920, 920), tz = clamp(p.z + fz * 14, -920, 920);
    const gy = groundAt(M.W, tx, tz, 999);
    const d = { id: M.nextId++, x: tx, y: gy + 115, z: tz, gy, landed: false, opened: false, owner: p.id };
    M.drops.push(d);
    ev(M, "loadoutCall", { pid: p.id, drop: d });
  } else if (itemId === "buyback") {
    const deadAlly = M.players.find((q) => q !== p && isAlly(p, q) && q.st === "dead");
    if (!deadAlly) return { ok: false, msg: "No eliminated squadmate to redeploy" };
    redeployPlayer(M, deadAlly, p.x, p.z);
    ev(M, "redeploy", { pid: deadAlly.id, by: p.id });
  }
  p.cash -= bi.cost;
  ev(M, "buy", { pid: p.id, item: itemId, cost: bi.cost });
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
  const cx = nearX != null ? nearX : (g ? g.cx : 0), cz = nearZ != null ? nearZ : (g ? g.cz : 0);
  p.st = "chute"; p.hp = MAX_HP; p.pl = [50, 50, 0]; p.onGround = false; p.swim = false; p.inGas = false;
  p.x = clamp(cx + (M.rng() - 0.5) * 40, -900, 900);
  p.z = clamp(cz + (M.rng() - 0.5) * 40, -900, 900);
  p.y = Math.max(terrainH(M.W, p.x, p.z), 4) + 190;
  p.vx = 0; p.vy = -6; p.vz = 0; p.opened = true; p.chuteT = 0; p.act = null; p.place = 0;
  p.inv.w = [{ id: "warden", r: 1, mag: WEAPONS.warden.mag }, null]; p.inv.slot = 0;
  p.inv.ammo.light = Math.max(p.inv.ammo.light, 48);
  p.inv.plate = Math.max(p.inv.plate, 2);
  if (p.deathT > 0) { M.alive++; p.deathT = 0; }
}

export function enterPit(M, p) {
  const pit = M.W.pit; if (!pit || M.pit) return false;
  p.pitUsed = true;
  p.veh = null; p.act = null; p.ads = false; p.adsT = 0; p.crouch = false; p.slideT = 0; p.inGas = false;
  // save nothing from ground gear (dropped on down), give symmetrical Pit duel kit
  const pool = ["warden", "viper", "marshal", "hornet", "sawed"];
  const wid = pool[Math.floor(M.rng() * pool.length)];
  const givePitKit = (q, sp) => {
    q.st = "pit"; q.hp = MAX_HP; q.pl = [0, 0, 0]; q.x = sp.x; q.y = sp.y; q.z = sp.z; q.yaw = sp.yaw; q.pitch = 0;
    q.vx = q.vy = q.vz = 0; q.onGround = true; q.swim = false; q.inGas = false; q.act = null; q.downHp = 100;
    q.inv.w = [{ id: wid, r: 1, mag: WEAPONS[wid].mag }, null]; q.inv.slot = 0;
    q.inv.ammo = { light: 90, heavy: 60, shell: 16, sniper: 10 };
    q.inv.frag = 1; q.inv.smoke = 0; q.inv.plate = 0; q.inv.bandage = 0; q.inv.medkit = 0;
  };
  givePitKit(p, pit.spawnA);
  // create dedicated 1v1 Pit rival bot
  const rivalName = "PIT · " + CALLSIGNS[Math.floor(M.rng() * CALLSIGNS.length)];
  const opp = addPlayer(M, rivalName, { bot: true, pitBot: true, team: 9999, st: "pit", x: pit.spawnB.x, y: pit.spawnB.y, z: pit.spawnB.z, yaw: pit.spawnB.yaw });
  M.alive--; // Pit bot is not an island survivor count
  givePitKit(opp, pit.spawnB);
  opp.ai = {
    poi: null, tx: pit.x, tz: pit.z, jumpS: 0, mode: "pit", think: 0, goal: null, enemy: p, seenT: M.t, react: 0.35,
    aimY: pit.spawnB.yaw, aimP: 0, errY: 0, errP: 0, trackT: 0, burst: 0, burstCd: 0, strafe: 1, strafeT: 0, crouchT: 0,
    stuckT: 0, lastX: opp.x, lastZ: opp.z, detT: 0, detA: 0, wanderT: 0, coverT: 0, grenT: M.t + 8,
    rng: mulberry32(M.seed ^ 0x917), stuckN: 0, diff: { aimErr: 2.8, react: 0.45, spot: 50, burst: 4, track: 0.85, heal: 0, acc: 0.78 },
    heardT: -99, semi: false, lookY: pit.spawnB.yaw
  };
  M.pit = { active: true, t: 0, countdown: 3.0, dur: 45, ot: false, cap: 0, humanId: p.id, botId: opp.id, wid, done: false };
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
    const dP = Math.hypot(p.x - pit.x, p.z - pit.z);
    if (dP < 3.4) { pt.cap = Math.min(1, pt.cap + dt / 3.0); if (pt.cap >= 1) { finishPit(M, true); return; } }
    else pt.cap = Math.max(0, pt.cap - dt * 0.25);
  }
  if (pt.t >= pt.dur) finishPit(M, p.hp >= opp.hp);
}

function startContract(M, p, ct) {
  if (p.contract) return false;
  ct.taken = true;
  const def = CONTRACTS[ct.kind];
  const c = { id: ct.id, kind: ct.kind, t: def.dur, dur: def.dur, reward: def.reward, done: false };
  if (ct.kind === "bounty") {
    let best = null, bd = 1e9;
    for (const q of M.players) {
      if (q === p || isAlly(p, q) || q.st === "dead" || q.st === "plane" || q.target || q.pitBot) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d > 25 && d < bd) { bd = d; best = q; }
    }
    if (!best) best = M.players.find((q) => q !== p && !isAlly(p, q) && q.st !== "dead" && !q.target && !q.pitBot);
    if (!best) return false;
    c.targetId = best.id; c.targetName = best.name;
  } else if (ct.kind === "scavenger") {
    const list = M.crates.filter((cr) => !cr.open && Math.hypot(cr.x - p.x, cr.z - p.z) < 260)
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 3);
    if (!list.length) return false;
    c.crates = list.map((cr) => cr.id); c.stage = 0;
  } else if (ct.kind === "recon") {
    const ang = M.rng() * Math.PI * 2, dist = 35 + M.rng() * 45;
    c.fx = clamp(p.x + Math.cos(ang) * dist, -900, 900);
    c.fz = clamp(p.z + Math.sin(ang) * dist, -900, 900);
    if (terrainH(M.W, c.fx, c.fz) < 1.0) { c.fx = p.x; c.fz = p.z; }
    c.fy = groundAt(M.W, c.fx, c.fz, 999);
    c.cap = 0;
  }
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
        const bonus = (tgt && tgt.lastAtk === p.id) ? c.reward : Math.round(c.reward * 0.4);
        p.cash += bonus; p.contract = null;
        ev(M, "contractDone", { pid: p.id, kind: "bounty", reward: bonus, poached: !(tgt && tgt.lastAtk === p.id) });
      }
    } else if (c.kind === "scavenger") {
      const cid = c.crates[c.stage];
      const cr = M.crates[cid];
      if (!cr || cr.open) {
        c.stage++;
        p.cash += 400;
        if (c.stage >= c.crates.length) {
          p.cash += c.reward - 400 * c.crates.length + 600;
          p.contract = null;
          ev(M, "contractDone", { pid: p.id, kind: "scavenger", reward: c.reward });
        } else ev(M, "contractStep", { pid: p.id, stage: c.stage, total: c.crates.length });
      }
    } else if (c.kind === "recon") {
      if (p.st === "ground" && Math.hypot(p.x - c.fx, p.z - c.fz) < 6.5) {
        c.cap = Math.min(1, c.cap + dt / 10.0);
        if (c.cap >= 1) {
          p.cash += c.reward;
          p.reconStage = (M.gas ? M.gas.st : 0) + 2;
          p.contract = null;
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

export function enterVehicle(M, p, v) {
  if (!v || v.dead || v.driver || p.st !== "ground") return false;
  v.driver = p.id; p.veh = v; p.st = "veh"; p.act = null; p.ads = false; p.adsT = 0; p.crouch = false; p.slideT = 0;
  p.x = v.x; p.y = v.y + 0.5; p.z = v.z; p.yaw = v.yaw;
  ev(M, "vehEnter", { pid: p.id, vid: v.id, kind: v.kind });
  return true;
}

export function exitVehicle(M, p) {
  const v = p.veh; if (!v) return false;
  v.driver = null; p.veh = null; p.st = "ground"; p.onGround = true;
  const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
  p.x = clamp(v.x + rx * 2.1, -985, 985);
  p.z = clamp(v.z + rz * 2.1, -985, 985);
  p.y = groundAt(M.W, p.x, p.z, v.y + 1.5);
  p.vx = 0; p.vy = 0; p.vz = 0;
  ev(M, "vehExit", { pid: p.id, vid: v.id });
  return true;
}

function damageVehicle(M, v, amt, atk) {
  if (v.dead || amt <= 0) return;
  v.hp -= amt;
  if (v.hp <= 0) {
    v.hp = 0; v.dead = true; v.speed = 0;
    const drv = v.driver ? M.players.find((q) => q.id === v.driver) : null;
    if (drv) exitVehicle(M, drv);
    explode(M, { x: v.x, y: v.y + 1.0, z: v.z, owner: atk ? atk.id : 0, rad: 10, dmg: 145, wid: "vehicle" });
    ev(M, "vehBoom", { vid: v.id, x: v.x, y: v.y, z: v.z });
  }
}

function updateVehicles(M, dt) {
  const W = M.W;
  for (const v of M.vehicles) {
    if (v.dead) continue;
    const S = VEHICLES[v.kind];
    const drv = v.driver ? M.players.find((q) => q.id === v.driver && q.st === "veh") : null;
    if (!drv) {
      v.driver = null;
      v.speed *= Math.exp(-dt * 2.8);
      v.steer *= Math.exp(-dt * 6);
    } else {
      const inp = drv.inp;
      const boost = inp.sprint ? 1.22 : 1.0;
      const targetSpd = inp.mz > 0 ? S.top * boost : inp.mz < 0 ? -S.rev : 0;
      const rate = inp.mz !== 0 ? S.acc : 5.5;
      if (inp.jump) v.speed *= Math.exp(-dt * 8.5); // handbrake
      else v.speed += clamp(targetSpd - v.speed, -rate * dt, rate * dt);
      v.steer = lerp(v.steer, -inp.mx, Math.min(1, dt * 8));
      const turnDir = v.speed >= -0.3 ? 1 : -1;
      const turnK = clamp(Math.abs(v.speed) / 6, 0, 1) * (1.15 - Math.abs(v.speed) / (S.top * 2.2));
      v.yaw = wrapA(v.yaw + v.steer * S.turn * turnK * turnDir * dt);
      if (inp.interact) { inp.interact = false; exitVehicle(M, drv); continue; }
    }
    if (Math.abs(v.speed) > 0.05) {
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      const nx = clamp(v.x + fx * v.speed * dt, -970, 970);
      const nz = clamp(v.z + fz * v.speed * dt, -970, 970);
      const th = terrainH(W, nx, nz);
      // check building / solid collisions
      const tmp = { x: nx, y: v.y + 0.3, z: nz };
      collideCyl(W, tmp, S.w * 0.58, S.h);
      const blocked = Math.hypot(tmp.x - nx, tmp.z - nz) > 0.08 || th < -0.5;
      if (blocked) {
        v.x = tmp.x; v.z = tmp.z;
        v.speed *= -0.25;
      } else {
        v.x = nx; v.z = nz;
      }
      v.y = Math.max(SEA - 0.2, groundAt(W, v.x, v.z, v.y + 1.4, 1.2, 0.25));
      v.wheelRot += v.speed * dt * 2.2;
      // roadkill check against enemy players
      if (drv && Math.abs(v.speed) > 8.5) {
        for (const q of M.players) {
          if (q === drv || isAlly(drv, q) || q.st !== "ground") continue;
          if (Math.hypot(q.x - v.x, q.z - v.z) < S.w * 0.72 + 0.45 && Math.abs(q.y - v.y) < 1.8) {
            damage(M, q, Math.round(Math.abs(v.speed) * 4.5), drv, "vehicle", "body", q.x, q.y + 1, q.z);
          }
        }
      }
    }
    if (drv && drv.st === "veh") { drv.x = v.x; drv.y = v.y + 0.6; drv.z = v.z; drv.vx = -Math.sin(v.yaw) * v.speed; drv.vz = -Math.cos(v.yaw) * v.speed; drv.vy = 0; }
  }
}

// ---------------------------------------------------------------------------------------------
// main step
export function step(M, dt = DT) {
  M.t += dt;
  if (M.timers) for (let i = M.timers.length - 1; i >= 0; i--) if (M.t >= M.timers[i].t) { const f = M.timers[i].fn; M.timers.splice(i, 1); f(); }
  const P = M.plane;
  if (P && !P.gone) {
    P.s += P.speed * dt; planePos(M);
    if (P.s > P.len) P.gone = true;
  }
  updateVehicles(M, dt);
  updatePit(M, dt);
  for (const p of M.players) {
    const inp = p.inp;
    if (p.uavT > 0) p.uavT = Math.max(0, p.uavT - dt);
    if (p.st === "dead") { clearEdges(inp); continue; }
    if (p.st === "veh") { p.yaw = inp.yaw; p.pitch = clamp(inp.pitch, -1.2, 1.2); clearEdges(inp); continue; }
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
          else if (tg.item && !tg.item.gone && Math.hypot(tg.item.x - p.x, tg.item.z - p.z) < 2.8) b = tg;
        } else b = bestInteract(M, p);
        if (b) {
          if (b.revive) { /* handled by continuous hold below */ }
          else if (b.drop) claimLoadoutDrop(M, p, b.drop);
          else if (b.buy) ev(M, "openBuy", { pid: p.id, buy: b.buy });
          else if (b.contract) startContract(M, p, b.contract);
          else if (b.veh) enterVehicle(M, p, b.veh);
          else if (b.crate) openCrate(M, b.crate, p);
          else if (b.item) takeItem(M, p, b.item);
        }
      }
      // continuous squadmate revive when standing near downed ally and holding E (or AI auto-revive)
      for (const ally of M.players) {
        if (!isAlly(p, ally) || ally.st !== "down") continue;
        if (Math.hypot(ally.x - p.x, ally.z - p.z) < 2.6 && (inp.holdE || p.bot)) {
          ally.revT += dt; ally.revBy = p.id;
          if (ally.revT >= 3.0) {
            ally.st = "ground"; ally.hp = 45; ally.downHp = 100; ally.revT = 0; ally.revBy = 0;
            ev(M, "revived", { pid: ally.id, by: p.id });
          }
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
  if (M.sounds.length && M.t - M.sounds[0].t > 2) M.sounds = M.sounds.filter((s) => M.t - s.t < 2);
  if (M.mode === "range") for (const p of M.players) if (p.target && p.strafe && p.st !== "dead") { p.x = p.home.x + Math.sin(M.t * 0.9 + p.id) * p.strafe; p.moveSpd = Math.abs(Math.cos(M.t * 0.9 + p.id) * p.strafe * 0.9); p.yaw = Math.cos(M.t * 0.9 + p.id) > 0 ? -Math.PI / 2 : Math.PI / 2; }
}
function claimLoadoutDrop(M, p, d) {
  d.opened = true;
  p.inv.w[0] = { id: "falcon", r: 4, mag: WEAPONS.falcon.mag };
  p.inv.w[1] = { id: "vandal", r: 4, mag: WEAPONS.vandal.mag };
  p.inv.slot = 0;
  p.inv.ammo.heavy = AMMO.heavy.max; p.inv.ammo.light = AMMO.light.max;
  p.pl = [PLATE_HP, PLATE_HP, PLATE_HP];
  p.inv.plate = ITEMS.plate.max; p.inv.medkit = Math.min(ITEMS.medkit.max, p.inv.medkit + 1);
  p.inv.frag = Math.min(ITEMS.frag.max, p.inv.frag + 2);
  ev(M, "loadoutClaim", { pid: p.id, drop: d });
}
function updateDowned(M, p, inp, dt) {
  p.downHp -= 6.0 * dt;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  const wx = fx * inp.mz + rx * inp.mx, wz = fz * inp.mz + rz * inp.mx;
  const wl = Math.hypot(wx, wz);
  const spd = 1.25;
  p.vx = wl > 0.05 ? wx / wl * spd : 0; p.vz = wl > 0.05 ? wz / wl * spd : 0;
  p.x = clamp(p.x + p.vx * dt, -985, 985); p.z = clamp(p.z + p.vz * dt, -985, 985);
  collideCyl(M.W, p, RAD, 0.8);
  p.y = groundAt(M.W, p.x, p.z, p.y + 0.6, 0.6, 0.18);
  p.moveSpd = Math.hypot(p.vx, p.vz);
  if (p.selfRev && (inp.holdE || inp.interact || p.bot)) {
    p.revT += dt;
    if (p.revT >= 3.2) {
      p.selfRev = false; p.st = "ground"; p.hp = 50; p.downHp = 100; p.revT = 0;
      ev(M, "revived", { pid: p.id, by: p.id, self: true });
      return;
    }
  } else if (!p.revBy) p.revT = Math.max(0, p.revT - dt * 1.5);
  p.revBy = 0;
  if (p.downHp <= 0) {
    const atk = p.lastAtk ? M.players.find((q) => q.id === p.lastAtk) : null;
    killPlayer(M, p, atk, p.downWid || "bleed", false, true);
  }
}
function clearEdges(inp) { inp.target = null; inp.jump = false; inp.reload = false; inp.interact = false; inp.melee = false; inp.slot = -1; inp.heal = null; inp.throw = null; inp.slide = false; }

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
  const extra = [["plate", 5], ["bandage", 3], ["medkit", 2], ["frag", 3], ["smoke", 2], ["gasmask", 1], ["selfrev", 1]];
  extra.forEach(([kk, n], i) => { const x = R.x + 26 + i * 2.4, z = R.z + 8; addItem(M, { k: kk, n, x, y: groundAt(W, x, z, 99), z, rack: true }); });
  const dists = [10, 25, 50, 75, 100, 150, 220];
  dists.forEach((d, i) => {
    const x = R.x + ((i % 3) - 1) * 6, z = R.z - d, y = groundAt(W, x, z, 99);
    const t = addPlayer(M, d + " m", { target: true, st: "ground", x, y, z, yaw: Math.PI, home: { x, y, z, pl: i % 2 ? [50, 50, 50] : [0, 0, 0] }, strafe: i === 2 || i === 4 ? 5 : 0 });
    t.pl = t.home.pl.slice(); t.onGround = true;
  });
}
