// DILLY NITE — bots. They read match state and write p.inp (the same input struct a human fills),
// so the sim treats them exactly like players.
// Layout: updateBots -> per bot: (staggered) think() = perception + decisions, every tick act() = aim/move/fire.
// Expensive work (line-of-sight rays, loot/prop scans, path waypoints) only happens in think().
import { clamp, mulberry32 } from "./util.js?v=20261208233859";
import { WEAPONS, HEALS, POIS, BOT_NAMES } from "./data.js?v=20261208233859";
import { raycastWorld, terrainH } from "./world.js?v=20261208233859";
import { addPlayer, curSlotItem, eyeY, itemsNear } from "./sim.js?v=20261208233859";

export const BOT_DIFF = {
  easy:   { err: 0.13,  flick: 0.30, react: 1.0,  track: 2.0, head: 0.03, view: 50,  build: 0.2,  think: 0.42, heal: 0.6,  agg: 0.06, pause: 1.0 },
  normal: { err: 0.085, flick: 0.22, react: 0.7,  track: 2.8, head: 0.10, view: 75,  build: 0.55, think: 0.32, heal: 0.85, agg: 0.15, pause: 0.7 },
  hard:   { err: 0.05,  flick: 0.14, react: 0.42, track: 4.0, head: 0.20, view: 105, build: 0.9,  think: 0.24, heal: 1.0,  agg: 0.3,  pause: 0.45 }
};
const CLASS_VAL = { AR: 50, Shotgun: 47, SMG: 44, Sniper: 38, Explosive: 36, Pistol: 22 };
// preferred engagement distance band per weapon class [min, max]
const IDEAL = { AR: [10, 90], Shotgun: [0, 9], SMG: [4, 24], Sniper: [45, 260], Explosive: [12, 70], Pistol: [5, 35] };
const gauss = (r) => (r() + r() + r() - 1.5) / 1.5;
const _items = [];

export function weaponScore(it) {
  if (!it || it.type !== "weapon") return -1;
  const w = WEAPONS[it.id];
  return (CLASS_VAL[w.cls] || 20) + (w.id === "burst" ? -3 : 0) + it.rarity * 6;
}

export function initBots(M, count, opts = {}) {
  const n = count != null ? count : M.botCount;
  const r = mulberry32(M.seed ^ 0xb075);
  const names = BOT_NAMES.slice();
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  const B = M.bus;
  const bots = [];
  for (let i = 0; i < n; i++) {
    const nm = names[i % names.length] + (i >= names.length ? String(i) : "");
    const p = addPlayer(M, nm, { bot: true });
    let diff = opts.difficulty;
    if (!diff) { const d = r(); diff = d < 0.35 ? "easy" : d < 0.8 ? "normal" : "hard"; }
    // drop target: mostly POIs (bigger = more popular), sometimes a lone chest or loot spot
    let tx, tz;
    if (r() < 0.75) {
      let tot = 0; for (const q of POIS) tot += q.r; let k = r() * tot, poi = POIS[0];
      for (const q of POIS) { k -= q.r; if (k <= 0) { poi = q; break; } }
      const inPoi = M.chests.filter((c) => Math.hypot(c.x - poi.x, c.z - poi.z) < poi.r);
      if (inPoi.length && r() < 0.7) { const c = inPoi[(r() * inPoi.length) | 0]; tx = c.x + (r() - 0.5) * 8; tz = c.z + (r() - 0.5) * 8; }
      else { tx = poi.x + (r() - 0.5) * poi.r; tz = poi.z + (r() - 0.5) * poi.r; }
    } else {
      const c = M.chests[(r() * M.chests.length) | 0];
      tx = c.x + (r() - 0.5) * 10; tz = c.z + (r() - 0.5) * 10;
    }
    const sStar = (tx - B.ax) * B.dx + (tz - B.az) * B.dz;
    const perp = Math.abs((tx - B.ax) * -B.dz + (tz - B.az) * B.dx);
    const jumpS = clamp(sStar - perp * 0.45 - r() * 40, 0, B.len);
    p.ai = {
      diff: BOT_DIFF[diff] || BOT_DIFF.normal, diffName: diff, rng: mulberry32(M.seed + p.id * 977),
      tx, tz, jumpS, thank: r() < 0.12, glideToggled: 0,
      mode: "drop", thinkT: r() * 0.4, goal: null, path: [], enemy: null, vis: false, visBuild: null, seenT: -99, reactT: 0,
      errY: 0, errP: 0, jitY: 0, jitP: 0, jitT: 0, aimY: 0, aimP: 0, headAim: false,
      strafe: r() < 0.5 ? 1 : -1, strafeT: 0, jumpT: 1 + r() * 3, crouchT: 0,
      stuckT: 0, stuckN: 0, lastX: 0, lastZ: 0, detourT: 0, detourA: 0,
      buildQ: [], buildT: 0, buildCd: 0, buildYaw: 0, lastHurtT: -99,
      ignore: new Set(), pass: new Map(), fireT: 0, pauseT: 0, fleeT: -99, healSlot: -1, wantSlot: -1, harvest: null, harvestStart: 0, wanderT: 0
    };
    bots.push(p);
  }
  return bots;
}

export function updateBots(M, dt) {
  const B = M.bus;
  for (const p of M.players) {
    if (!p.bot || p.st === "dead") continue;
    const b = p.ai || (p.ai = fallbackBrain(M, p));
    const inp = p.inp;
    if (p.st === "bus") {
      if (b.thank && !p.thanked && B.s > 40) inp.thank = true;
      if (B.canJump && B.s >= b.jumpS) inp.jump = true;
      continue;
    }
    if (p.st === "fall" || p.st === "glide") { dropSteer(M, p, b, inp); continue; }
    b.thinkT -= dt;
    if (b.thinkT <= 0) { b.thinkT = b.diff.think * (0.8 + b.rng() * 0.4); think(M, p, b); }
    act(M, p, b, inp, dt);
  }
}

function fallbackBrain(M, p) {
  return { diff: BOT_DIFF.normal, diffName: "normal", rng: mulberry32(M.seed + p.id * 977), tx: p.x, tz: p.z, jumpS: 0, thank: false, glideToggled: 0,
    mode: "idle", thinkT: 0, goal: null, path: [], enemy: null, vis: false, visBuild: null, seenT: -99, reactT: 0, errY: 0, errP: 0, jitY: 0, jitP: 0, jitT: 0,
    aimY: p.yaw, aimP: 0, headAim: false, strafe: 1, strafeT: 0, jumpT: 2, crouchT: 0, stuckT: 0, stuckN: 0, lastX: p.x, lastZ: p.z, detourT: 0, detourA: 0,
    buildQ: [], buildT: 0, buildCd: 0, buildYaw: 0, lastHurtT: -99, ignore: new Set(), pass: new Map(), fireT: 0, pauseT: 0, fleeT: -99, healSlot: -1, wantSlot: -1, harvest: null, harvestStart: 0, wanderT: 0 };
}

const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

// ---------------------------------------------------------------------------------------------
// skydive / glide toward the drop target
function dropSteer(M, p, b, inp) {
  const dx = b.tx - p.x, dz = b.tz - p.z, d = Math.hypot(dx, dz);
  const agl = p.y - Math.max(terrainH(M.W, p.x, p.z), 0);
  inp.yaw = yawTo(dx, dz); inp.pitch = -0.6;
  inp.mx = 0; inp.mz = d > 4 ? 1 : 0;
  const reachFall = (agl - 55) * 0.6 + 100;
  if (p.st === "fall" && agl > 60 && d > reachFall + 30 && p.fallT > 0.5 && b.glideToggled < 3) { inp.jump = true; b.glideToggled++; }
  else if (p.st === "glide" && agl > 75 && d < reachFall - 30 && p.fallT > 0.5 && b.glideToggled < 3) { inp.jump = true; b.glideToggled++; }
}

// ---------------------------------------------------------------------------------------------
// perception + decisions (staggered)
function think(M, p, b) {
  const W = M.W, D = b.diff;
  // --- enemy perception
  let best = null, bd = D.view;
  for (const q of M.players) {
    if (q === p || q.st !== "ground" || b.pass.get(q.id) > M.t) continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < bd) { bd = d; best = q; }
  }
  // whoever just hurt us takes priority
  if (p.lastAtkT > M.t - 2.5) {
    const atk = M.players.find((q) => q.id === p.lastAtk);
    if (atk && atk.st !== "dead") { best = atk; bd = Math.hypot(atk.x - p.x, atk.z - p.z); }
  }
  b.vis = false; b.visBuild = null;
  if (best) {
    const ex = p.x, ey = eyeY(p), ez = p.z;
    const tx = best.x, ty = best.y + 1.2, tz = best.z;
    const dx = tx - ex, dy = ty - ey, dz = tz - ez, dist = Math.hypot(dx, dy, dz);
    const h = raycastWorld(W, ex, ey, ez, dx, dy, dz, dist);
    if (!h || h.dist > dist - 0.6) b.vis = true;
    else if (h.kind === "build" && h.dist > 1.2) { b.vis = true; b.visBuild = h.build; }
    const attacked = p.lastAtk === best.id && p.lastAtkT > M.t - 2.5;
    // not shooting at us: maybe let them pass (less aggressive bots mostly do, more so early on)
    if (b.vis && !attacked && b.enemy !== best) {
      const early = M.t - p.landT < 120 ? 0.3 : 1;
      const close = bd < 10 ? 0.15 : 0;
      if (b.rng() > D.agg * early + close) { b.pass.set(best.id, M.t + 35 + b.rng() * 35); b.vis = false; best = null; }
    }
    if (best && (b.vis || attacked)) {
      if (b.enemy !== best || M.t - b.seenT > 3) {
        b.reactT = D.react * (0.7 + b.rng() * 0.6);
        b.errY = gauss(b.rng) * D.flick; b.errP = gauss(b.rng) * D.flick * 0.5;
      }
      b.enemy = best; b.seenT = M.t;
    }
  }
  if (b.enemy && (b.enemy.st === "dead" || M.t - b.seenT > 2.5)) b.enemy = null;
  // defensive building when shot
  if (p.lastDmgT > b.lastHurtT) {
    b.lastHurtT = p.lastDmgT;
    const atk = M.players.find((q) => q.id === p.lastAtk);
    const matsTotal = p.mats.wood + p.mats.brick + p.mats.metal;
    if (atk && atk !== p && b.buildCd <= M.t && !b.buildQ.length && p.st === "ground" && matsTotal >= 20 &&
        Math.hypot(atk.x - p.x, atk.z - p.z) > 6 && b.rng() < D.build) {
      b.buildYaw = yawTo(atk.x - p.x, atk.z - p.z);
      if (matsTotal >= 50 && b.diffName === "hard" && b.rng() < 0.5) b.buildQ = [["wall", 0], ["wall", Math.PI / 2], ["wall", Math.PI], ["wall", -Math.PI / 2]];
      else b.buildQ = [["wall", 0], ["ramp", 0]];
      b.buildT = 0; b.buildCd = M.t + 7 + b.rng() * 4;
    }
  }
  // --- weapon choice
  const hasGun = bestGunSlot(p, b.enemy ? Math.hypot(b.enemy.x - p.x, b.enemy.z - p.z) : 40);
  // --- storm
  const S = M.storm;
  let stormGoal = null, stormUrgent = false;
  if (S.active && S.state !== "form") {
    const dCur = Math.hypot(p.x - S.cx, p.z - S.cz);
    const dNext = Math.hypot(p.x - S.nx, p.z - S.nz);
    if (dCur > S.r - 4) stormUrgent = true;
    const rotating = b.goal && b.goal.kind === "storm" && Math.hypot(b.goal.x - p.x, b.goal.z - p.z) > 3 && dNext > S.nr * 0.6;
    if (stormUrgent || rotating || (dNext > S.nr * 0.85 && (S.state === "shrink" || S.t < S.dur * 0.65))) {
      if (!b.goal || b.goal.kind !== "storm" || Math.hypot(b.goal.x - S.nx, b.goal.z - S.nz) > S.nr * 0.7) {
        const a = Math.atan2(p.z - S.nz, p.x - S.nx) + (b.rng() - 0.5) * 1.2;
        const rr = S.nr * (0.2 + b.rng() * 0.4);
        stormGoal = { kind: "storm", x: S.nx + Math.cos(a) * rr, z: S.nz + Math.sin(a) * rr };
      } else stormGoal = b.goal;
    }
  }
  // --- choose mode
  // badly hurt: break off and run (then heal), unless cornered
  if (b.enemy && p.hp + p.shield < 55 && b.diffName !== "easy" && Math.hypot(b.enemy.x - p.x, b.enemy.z - p.z) > 8 && b.fleeT < M.t - 8) {
    const e = b.enemy, a = Math.atan2(p.z - e.z, p.x - e.x) + (b.rng() - 0.5) * 0.8;
    b.pass.set(e.id, M.t + 12); b.enemy = null; b.fleeT = M.t;
    setGoal(M, p, b, { kind: "flee", x: p.x + Math.cos(a) * 40, z: p.z + Math.sin(a) * 40 });
    b.mode = "move"; return;
  }
  if (b.goal && b.goal.kind === "flee" && M.t - b.fleeT < 5) { b.mode = "move"; return; }
  if (b.enemy && hasGun >= 0 && !(stormUrgent && Math.hypot(b.enemy.x - p.x, b.enemy.z - p.z) > 25)) { b.mode = "fight"; return; }
  if (b.enemy && hasGun < 0 && p.lastAtk === b.enemy.id && p.lastAtkT > M.t - 2 && Math.hypot(b.enemy.x - p.x, b.enemy.z - p.z) < 3.5) { b.mode = "fight"; return; } // pickaxe brawl (retaliate only)
  if (stormGoal) { setGoal(M, p, b, stormGoal); b.mode = "move"; b.harvest = null; return; }
  // heal when safe
  if (M.t - p.lastDmgT > 2.5 && b.rng() < D.heal) {
    const hs = pickHeal(p);
    if (hs >= 0) { b.mode = "heal"; b.healSlot = hs; return; }
  }
  if (p.act && (p.act.kind === "chest" || p.act.kind === "llama" || p.act.kind === "drop" || HEALS[p.act.kind])) return; // finish what we started
  // continue harvesting
  if (b.harvest && !b.harvest.destroyed && p.harvested - b.harvestStart < 60) {
    if (!b.goal || b.goal.target !== b.harvest) setGoal(M, p, b, { kind: "prop", x: b.harvest.x, z: b.harvest.z, target: b.harvest });
    b.mode = "harvest"; return;
  }
  b.harvest = null;
  // loot
  const lg = lootGoal(M, p, b, hasGun >= 0 ? 40 : 80);
  if (lg) { setGoal(M, p, b, lg); b.mode = "loot"; return; }
  // harvest a little
  const matsTotal = p.mats.wood + p.mats.brick + p.mats.metal;
  if (matsTotal < 120) {
    let pr = null, pd = 40;
    for (const q of W.props) {
      if (q.destroyed) continue;
      const d = Math.abs(q.x - p.x) + Math.abs(q.z - p.z);
      if (d < pd && Math.abs(q.y - p.y) < 3) { pd = d; pr = q; }
    }
    if (pr) { b.harvest = pr; b.harvestStart = p.harvested; b.mode = "harvest"; setGoal(M, p, b, { kind: "prop", x: pr.x, z: pr.z, target: pr }); return; }
  }
  // wander toward the safe zone / a POI
  if (!b.goal || b.goal.kind !== "wander" || M.t > b.wanderT || Math.hypot(b.goal.x - p.x, b.goal.z - p.z) < 4) {
    let gx, gz;
    if (S.state !== "form") { const a = b.rng() * Math.PI * 2, rr = Math.sqrt(b.rng()) * S.nr * 0.6; gx = S.nx + Math.cos(a) * rr; gz = S.nz + Math.sin(a) * rr; }
    else { const poi = POIS[(b.rng() * POIS.length) | 0]; gx = poi.x + (b.rng() - 0.5) * poi.r; gz = poi.z + (b.rng() - 0.5) * poi.r; }
    setGoal(M, p, b, { kind: "wander", x: gx, z: gz });
    b.wanderT = M.t + 25;
  }
  b.mode = "move";
}

function pickHeal(p) {
  let best = -1, bv = 0;
  for (let s = 1; s < 6; s++) {
    const it = p.slots[s];
    if (!it || it.type !== "heal") continue;
    const H = HEALS[it.id];
    let v = 0;
    if (H.id === "chug" && p.hp + p.shield < 110) v = 9;
    if (H.sh > 0 && p.shield < Math.min(H.shCap, 100) - 20) v = Math.max(v, H.id === "bigpot" ? 6 : 7);
    if (H.hp > 0 && p.hp < Math.min(H.hpCap, 100) - 25) v = Math.max(v, H.id === "medkit" ? (p.hp < 50 ? 8 : 4) : 5);
    if (H.slurp && (p.hp < 80 || p.shield < 50)) v = Math.max(v, 6);
    if (v > bv) { bv = v; best = s; }
  }
  return best;
}
function hasAmmo(p, it) { return it.mag > 0 || p.ammo[WEAPONS[it.id].ammo] > 0; }
function bestGunSlot(p, d) {
  let best = -1, bv = -1e9;
  for (let s = 1; s < 6; s++) {
    const it = p.slots[s];
    if (!it || it.type !== "weapon" || !hasAmmo(p, it)) continue;
    const w = WEAPONS[it.id], [lo, hi] = IDEAL[w.cls] || [0, 50];
    let v = weaponScore(it);
    if (d < lo) v -= (lo - d) * (w.cls === "Explosive" ? 12 : 3);
    if (d > hi) v -= Math.min(60, (d - hi) * 0.8);
    if (w.cls === "Shotgun" && d > 18) v -= 30;
    if (it.mag <= 0) v -= 12;
    if (v > bv) { bv = v; best = s; }
  }
  return best;
}
function worstWeaponSlot(p) {
  let s0 = -1, v0 = 1e9;
  for (let s = 1; s < 6; s++) { const it = p.slots[s]; if (it && it.type === "weapon") { const v = weaponScore(it); if (v < v0) { v0 = v; s0 = s; } } }
  return [s0, v0];
}
function countType(p, type) { let n = 0; for (let s = 1; s < 6; s++) if (p.slots[s] && p.slots[s].type === type) n++; return n; }
function itemValue(p, it) {
  if (it.type === "weapon") {
    const sc = weaponScore(it);
    for (let s = 1; s < 6; s++) { const q = p.slots[s]; if (q && q.type === "weapon" && q.id === it.id && q.rarity >= it.rarity) return 0; }
    const free = p.slots.indexOf(null, 1) >= 0;
    const guns = countType(p, "weapon");
    if (free && guns < 3) return sc;
    const [, wv] = worstWeaponSlot(p);
    return sc > wv + 6 ? sc - wv : 0;
  }
  if (it.type === "heal") {
    for (let s = 1; s < 6; s++) { const q = p.slots[s]; if (q && q.type === "heal" && q.id === it.id && q.count < HEALS[it.id].maxStack) return 18; }
    return p.slots.indexOf(null, 1) >= 0 && countType(p, "heal") < 2 ? 16 : 0;
  }
  if (it.type === "ammo") {
    for (let s = 1; s < 6; s++) { const q = p.slots[s]; if (q && q.type === "weapon" && WEAPONS[q.id].ammo === it.id && p.ammo[it.id] < 40) return 14; }
    return 0;
  }
  if (it.type === "mat") return p.mats[it.id] < 300 ? 8 : 0;
  return 0;
}
function lootGoal(M, p, b, range) {
  let best = null, bv = 0;
  for (const c of M.chests) {
    if (c.opened || b.ignore.has(c)) continue;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (d > range || c.y - p.y > 2.4 || (p.y - c.y > 2.4 && d < 6)) continue;
    if (c._upper === undefined) { const B = buildingAt(M.W, c.x, c.z); c._upper = !!(B && c.y > B.y + 2); c._bld = B; }
    if (c._upper && (Math.abs(c.y - p.y) > 1.5 || buildingAt(M.W, p.x, p.z) !== c._bld)) continue; // upper floors only when already up there
    const v = 45 / (d + 8) * (b.goal && b.goal.target === c ? 1.4 : 1);
    if (v > bv) { bv = v; best = { kind: "chest", x: c.x, z: c.z, y: c.y, target: c }; }
  }
  for (const l of M.llamas) {
    if (l.opened || b.ignore.has(l)) continue;
    const d = Math.hypot(l.x - p.x, l.z - p.z);
    if (d > range * 1.5) continue;
    const v = 80 / (d + 8);
    if (v > bv) { bv = v; best = { kind: "llama", x: l.x, z: l.z, y: l.y, target: l }; }
  }
  for (const sd of M.supplyDrops) {
    if (!sd.landed || sd.opened || b.ignore.has(sd)) continue;
    const d = Math.hypot(sd.x - p.x, sd.z - p.z);
    if (d > range * 2) continue;
    const v = 90 / (d + 8);
    if (v > bv) { bv = v; best = { kind: "drop", x: sd.x, z: sd.z, y: sd.y, target: sd }; }
  }
  for (const it of itemsNear(M, p.x, p.z, Math.min(range, 32), _items)) {
    if (it.gone || b.ignore.has(it) || Math.abs(it.y - p.y) > 2.2) continue;
    if (it.y > p.y + 1.2) { const B = buildingAt(M.W, it.x, it.z); if (B && it.y > B.y + 2 && buildingAt(M.W, p.x, p.z) !== B) continue; }
    const val = itemValue(p, it);
    if (val <= 0) continue;
    const d = Math.hypot(it.x - p.x, it.z - p.z);
    const v = val / (d + 8) * (b.goal && b.goal.target === it ? 1.4 : 1);
    if (v > bv) { bv = v; best = { kind: "item", x: it.x, z: it.z, y: it.y, target: it }; }
  }
  return best;
}

// --- cheap waypoint routing through building doorways
function buildingAt(W, x, z, y) {
  for (const B of W.buildings) {
    if (Math.abs(x - B.x) < B.w * 0.5 && Math.abs(z - B.z) < B.d * 0.5) {
      if (y != null && (y < B.y - 1.5 || y > B.y + B.h + 1.5)) continue; // under a building on a slope / above it
      return B;
    }
  }
  return null;
}
function doorsOf(B) {
  const alongZ = Math.abs(Math.cos(B.yaw || 0)) >= 0.5;
  if (alongZ) return [
    { out: [B.x, B.z - B.d * 0.5 - 1.6], inn: [B.x, B.z - B.d * 0.5 + 1.4] },
    { out: [B.x, B.z + B.d * 0.5 + 1.6], inn: [B.x, B.z + B.d * 0.5 - 1.4] }];
  const west = { out: [B.x - B.w * 0.5 - 1.6, B.z], inn: [B.x - B.w * 0.5 + 1.4, B.z] };
  // world.js tucks the stairwell along the +X wall, which sits right behind the east doorway on
  // these rotated multi-storey buildings: route through the west door only.
  if (B.floors > 1) return [west, west];
  return [west, { out: [B.x + B.w * 0.5 + 1.6, B.z], inn: [B.x + B.w * 0.5 - 1.4, B.z] }];
}
function nearestDoor(B, x, z) {
  const ds = doorsOf(B);
  return Math.hypot(ds[0].out[0] - x, ds[0].out[1] - z) < Math.hypot(ds[1].out[0] - x, ds[1].out[1] - z) ? ds[0] : ds[1];
}
// Waypoints down from an upper floor / roof of building B to its ground floor.
function descendPath(B, p, path) {
  const fh = B.h / B.floors;
  const fl = Math.round((p.y - B.y) / fh);
  const x1 = B.x + B.w * 0.5, z0 = B.z - B.d * 0.5, z1 = B.z + B.d * 0.5;
  if (fl >= B.floors) {
    // roof: step off the edge nearest to us
    const dl = p.x - (B.x - B.w * 0.5), dr = x1 - p.x, dn = p.z - z0, ds = z1 - p.z, m = Math.min(dl, dr, dn, ds);
    if (m === dl) path.push([B.x - B.w * 0.5 - 2.5, p.z]); else if (m === dr) path.push([x1 + 2.5, p.z]);
    else if (m === dn) path.push([p.x, z0 - 2.5]); else path.push([p.x, z1 + 2.5]);
    return false;
  }
  // mirrors world.js addBuilding(): stairwell along the +X wall, two lanes for 3+ storeys
  const stairRun = Math.min(4.2, B.d - 2.6), stX0 = x1 - 0.34 - 1.9 * (B.floors > 2 ? 2 : 1) - 0.15, stX1 = x1 - 0.34 - 0.15;
  if (B.floors < 2 || stX0 <= B.x - B.w * 0.5 + 2.2) return false;
  const sz0 = B.z - stairRun * 0.5, sz1 = B.z + stairRun * 0.5;
  for (let f = fl; f >= 1; f--) {
    const sx = B.floors > 2 && (f - 1) % 2 === 1 ? stX0 + 0.95 : stX1 - 0.95;
    const goNegZ = (f - 1) % 2 === 0; // flight f-1 -> f rises toward -Z when even
    if (goNegZ) path.push([sx, sz0 - 1.1], [sx, sz1 + 1.0]);
    else path.push([sx, sz1 + 1.1], [sx, sz0 - 1.0]);
  }
  return true;
}
function setGoal(M, p, b, g) {
  if (b.goal && b.goal.target && g.target === b.goal.target && b.path.length) { b.goal = g; return; }
  b.goal = g;
  const W = M.W, path = [];
  const Bf = buildingAt(W, p.x, p.z, p.y), Bt = buildingAt(W, g.x, g.z, g.y);
  let onGroundFloor = !Bf || p.y < Bf.y + 2;
  if (Bf && !onGroundFloor && !(Bt === Bf && g.y != null && Math.abs(g.y - p.y) < 2)) onGroundFloor = descendPath(Bf, p, path);
  if (Bf && Bf !== Bt && onGroundFloor) { const d = nearestDoor(Bf, g.x, g.z); path.push(d.inn, d.out); }
  if (Bt && Bt !== Bf && (g.y == null || g.y < Bt.y + 2)) { const d = nearestDoor(Bt, p.x, p.z); path.push(d.out, d.inn); }
  path.push([g.x, g.z]);
  const same = b.lastGoalX != null && Math.hypot(g.x - b.lastGoalX, g.z - b.lastGoalZ) < 6;
  b.lastGoalX = g.x; b.lastGoalZ = g.z;
  b.path = path;
  if (!same) { b.stuckN = 0; b.stuckT = 0; b.lastWpD = null; }
}

// ---------------------------------------------------------------------------------------------
// per-tick actuation
function act(M, p, b, inp, dt) {
  inp.mx = 0; inp.mz = 0; inp.fire = false; inp.sprint = false; inp.ads = false; inp.crouch = false;
  if (M.over) { if (M.winner === p && !p.emote && p.st === "ground") inp.emote = "default_dance"; return; }
  // building sequence has priority
  if (b.buildQ.length) { doBuild(M, p, b, inp, dt); return; }
  if (p.buildMode) inp.build = "exit";
  switch (b.mode) {
    case "fight": fight(M, p, b, inp, dt); break;
    case "heal": doHeal(M, p, b, inp); break;
    case "harvest": doHarvest(M, p, b, inp, dt); break;
    case "loot": doLoot(M, p, b, inp, dt); break;
    case "move": if (b.goal) moveTo(M, p, b, inp, dt, true); break;
    default: break;
  }
}

function doBuild(M, p, b, inp, dt) {
  b.buildT -= dt;
  if (b.buildT > 0) { inp.yaw = p.yaw; inp.pitch = p.pitch; return; }
  const [piece, off, pitch] = b.buildQ.shift();
  inp.yaw = b.buildYaw + off; inp.pitch = pitch != null ? pitch : 0;
  inp.build = piece; inp.fire = true;
  if (piece === "ramp") b.peekT = 0.85;
  b.buildT = 0.14;
  if (!b.buildQ.length) b.wantSlot = -1;
}

function aimAt(M, p, b, q, dt, inp) {
  const ex = p.x, ey = eyeY(p), ez = p.z;
  const h = q.st === "ground" && q.crouch ? 1.3 : 1.8;
  const ty = b.headAim ? q.y + h - 0.2 : q.y + h * 0.55;
  const dx = q.x - ex, dz = q.z - ez, hd = Math.hypot(dx, dz);
  const wantY = yawTo(dx, dz), wantP = Math.atan2(ty - ey, hd);
  // error: initial flick decays, plus a slowly re-rolled jitter that grows with target speed
  b.errY *= Math.exp(-dt * b.diff.track); b.errP *= Math.exp(-dt * b.diff.track);
  b.jitT -= dt;
  if (b.jitT <= 0) {
    b.jitT = 0.25 + b.rng() * 0.2;
    const mv = 1 + (q.speed || 0) * 0.12;
    b.jitY = gauss(b.rng) * b.diff.err * mv; b.jitP = gauss(b.rng) * b.diff.err * 0.6 * mv;
    b.headAim = b.rng() < b.diff.head;
  }
  inp.yaw = wantY + b.errY + b.jitY;
  inp.pitch = clamp(wantP + b.errP + b.jitP, -1.4, 1.4);
  return hd;
}

function fight(M, p, b, inp, dt) {
  const q = b.enemy;
  if (!q || q.st === "dead") { b.mode = "move"; return; }
  const d = aimAt(M, p, b, q, dt, inp);
  b.reactT -= dt;
  // weapon
  const s = bestGunSlot(p, d);
  if (s >= 0 && s !== p.slot && !(p.act && p.act.kind === "reload" && p.slot === s)) { inp.slot = s; return; }
  if (s < 0 && p.slot !== 0) inp.slot = 0;
  const it = curSlotItem(p);
  // movement: hold the ideal range band while strafing
  const w = it && it.type === "weapon" ? WEAPONS[it.id] : null;
  const [lo, hi] = w ? IDEAL[w.cls] : [0, 2];
  b.strafeT -= dt;
  if (b.strafeT <= 0) { b.strafeT = 0.5 + b.rng() * 1.2; if (b.rng() < 0.6) b.strafe = -b.strafe; }
  inp.mx = b.strafe * (b.diffName === "easy" ? 0.5 : 1);
  if (b.peekT > 0) {
    b.peekT = Math.max(0, b.peekT - dt);
    inp.mz = 1;
    inp.mx *= 0.4;
  } else if (d > hi) { inp.mz = 1; inp.sprint = d > hi + 20; }
  else if (d < lo) inp.mz = -1;
  b.jumpT -= dt;
  if (b.jumpT <= 0) { b.jumpT = 1.5 + b.rng() * 3.5; if (b.diffName !== "easy" && b.rng() < 0.5) inp.jump = true; }
  stuckCheck(M, p, b, inp, dt, true);
  if (!w || p.act && p.act.kind === "reload") {
    if (!w && d < 3) inp.fire = true; // pickaxe swing
    return;
  }
  if (b.reactT > 0 || !b.vis) return;
  if (d > w.r1 * 1.4 && w.cls !== "Sniper") return;
  if (w.cls === "Explosive" && d < 8) return;
  inp.ads = w.cls === "Sniper" || (w.cls === "AR" && d > 35);
  inp.crouch = inp.ads && b.diffName !== "easy" && d > 40;
  if (inp.ads) inp.mx *= 0.3;
  const aimOk = Math.abs(b.errY) < 0.06 + w.bloomBase && Math.abs(b.errP) < 0.06 + w.bloomBase;
  if (!aimOk) return;
  // fire in bursts with pauses (humans can out-play them in the gaps)
  if (b.pauseT > 0) { b.pauseT -= dt; return; }
  b.fireT += dt;
  if (b.fireT > (w.auto ? 0.5 + b.rng() * 0.6 : 1.2 + b.rng())) { b.fireT = 0; b.pauseT = b.diff.pause * (0.6 + b.rng() * 0.8); }
  inp.fire = w.auto ? true : !p.trig;
}

function doHeal(M, p, b, inp) {
  const s = b.healSlot;
  const it = s >= 0 ? p.slots[s] : null;
  if (!it || it.type !== "heal") { b.mode = "move"; return; }
  inp.yaw = p.yaw; inp.pitch = 0;
  if (p.slot !== s) { inp.slot = s; return; }
  if (!p.act) {
    if (pickHeal(p) !== s && pickHeal(p) < 0) { b.mode = "move"; return; }
    inp.fire = !p.trig;
  }
}

function doHarvest(M, p, b, inp, dt) {
  const pr = b.harvest;
  if (!pr || pr.destroyed) { b.harvest = null; b.mode = "move"; return; }
  const d = Math.hypot(pr.x - p.x, pr.z - p.z);
  if (d > pr.r + 1.9) { moveTo(M, p, b, inp, dt, false); return; }
  if (p.slot !== 0) { inp.slot = 0; return; }
  const ex = p.x, ey = eyeY(p), ez = p.z;
  let tx = pr.x, ty = pr.y + Math.min(1.3, pr.h * 0.5), tz = pr.z;
  if (p.weakPoint && p.weakPoint.propId === pr.id) { tx = p.weakPoint.x; ty = p.weakPoint.y; tz = p.weakPoint.z; }
  inp.yaw = yawTo(tx - ex, tz - ez);
  inp.pitch = Math.atan2(ty - ey, Math.hypot(tx - ex, tz - ez));
  inp.fire = true;
}

function doLoot(M, p, b, inp, dt) {
  const g = b.goal;
  if (!g || !g.target) { b.mode = "move"; return; }
  const T = g.target;
  if (T.opened || T.gone) { b.goal = null; b.mode = "move"; b.thinkT = 0; return; }
  if (p.act && (p.act.kind === "chest" || p.act.kind === "llama" || p.act.kind === "drop")) { inp.yaw = p.yaw; return; }
  const d = Math.hypot(T.x - p.x, T.z - p.z);
  if (d < 2.1 && b.path.length <= 1 && Math.abs((T.y ?? p.y) - p.y) >= 2.2) { b.ignore.add(T); b.goal = null; b.thinkT = 0; return; } // wrong level
  if (d < (g.kind === "item" ? 1.6 : 2.1) && Math.abs((T.y ?? p.y) - p.y) < 2.2) {
    inp.yaw = yawTo(T.x - p.x, T.z - p.z);
    if (g.kind === "item" && T.type === "weapon" && p.slots.indexOf(null, 1) < 0) {
      const [ws] = worstWeaponSlot(p);
      if (ws >= 1 && p.slot !== ws) { inp.slot = ws; return; }
    }
    if (g.kind === "item") inp.pick = T.uid; else inp.interact = true;
    b.lootTries = (b.lootTries || 0) + 1;
    if (b.lootTries > 40) { b.ignore.add(T); b.goal = null; b.lootTries = 0; b.thinkT = 0; }
    return;
  }
  b.lootTries = 0;
  moveTo(M, p, b, inp, dt, false);
}

function moveTo(M, p, b, inp, dt, sprint) {
  if (!b.path.length && b.goal) b.path = [[b.goal.x, b.goal.z]];
  let wp = b.path[0];
  while (wp && b.path.length > 1 && Math.hypot(wp[0] - p.x, wp[1] - p.z) < 1.2) { b.path.shift(); wp = b.path[0]; b.lastWpD = null; }
  if (!wp) return;
  let dx = wp[0] - p.x, dz = wp[1] - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.6 && b.path.length <= 1) return;
  let yaw = yawTo(dx, dz);
  if (b.detourT > 0) { b.detourT -= dt; yaw += b.detourA; }
  inp.yaw = yaw; inp.pitch = 0;
  inp.mz = 1; inp.sprint = sprint || d > 25;
  // Downhill crouch-slide when sprinting across steep terrain (storm rotation & fast traversal)
  if (b.diffName !== "easy" && inp.sprint && d > 12 && p.onGround && b.detourT <= 0) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const h0 = terrainH(M.W, p.x, p.z);
    const h1 = terrainH(M.W, p.x + fx * 2.5, p.z + fz * 2.5);
    if (p.sliding) {
      if (h0 - h1 > 0.16 && p.speed > 5.0) inp.crouch = true;
    } else if (p.speed >= 6.0 && p.slideCd <= 0 && h0 - h1 > 0.36) {
      inp.crouch = true;
    }
  }
  // keep a gun out while travelling (pickaxe while harvesting / looting is fine)
  if (p.slot === 0 && b.mode !== "harvest") { const s = bestGunSlot(p, 40); if (s >= 0) inp.slot = s; }
  stuckCheck(M, p, b, inp, dt, false);
}

function stuckCheck(M, p, b, inp, dt, fighting) {
  b.stuckT += dt;
  if (b.stuckT < 0.9) return;
  const moved = Math.hypot(p.x - b.lastX, p.z - b.lastZ);
  b.lastX = p.x; b.lastZ = p.z; b.stuckT = 0;
  let progress = 1;
  if (!fighting && b.path.length && b.detourT <= 0) {
    const wp = b.path[0], dNow = Math.hypot(wp[0] - p.x, wp[1] - p.z);
    if (b.lastWp === wp && b.lastWpD != null) progress = b.lastWpD - dNow; // progress toward an unchanged waypoint
    b.lastWp = wp; b.lastWpD = dNow;
  }
  const wants = Math.abs(inp.mx) + Math.abs(inp.mz) > 0.3;
  if (!wants || (moved > (fighting ? 0.45 : 0.6) && progress > 0.5)) { b.stuckN = Math.max(0, b.stuckN - 1); return; }
  b.stuckN++;
  // If boxed behind our own solid wall, edit a doorway right through it!
  const fx = -Math.sin(inp.yaw), fz = -Math.cos(inp.yaw);
  const bh = raycastWorld(M.W, p.x, eyeY(p), p.z, fx, 0, fz, 2.8, { onlyBuilds: true });
  if (bh && bh.build && bh.build.piece === "wall" && bh.build.ownerId === p.id && !bh.build.editMode) {
    inp.edit = true;
    return;
  }
  inp.jump = true;
  if (b.stuckN >= 2) { b.detourT = 0.9 + b.rng() * 0.8; b.detourA = (b.rng() < 0.5 ? 1 : -1) * (1.1 + b.rng() * 0.6); }
  if (b.stuckN >= 4 && p.mats.wood + p.mats.brick + p.mats.metal >= 10 && b.rng() < 0.4 && !fighting) {
    // build our way up and over
    b.buildYaw = p.yaw; b.buildQ = [["ramp", 0]]; b.buildT = 0;
  }
  if (b.stuckN >= 6 && b.goal) {
    if (b.goal.target) b.ignore.add(b.goal.target);
    b.goal = null; b.path = []; b.stuckN = 0; b.thinkT = 0; b.harvest = null;
  }
}
