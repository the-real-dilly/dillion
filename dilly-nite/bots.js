// DILLY NITE — bots. They read match state and write p.inp (the same input struct a human fills),
// so the sim treats them exactly like players.
// Layout: updateBots -> per bot: (staggered) think() = perception + decisions, every tick act() = aim/move/fire/build.
// Expensive work (line-of-sight rays, loot/prop scans, path waypoints, cover probes) only happens in think().
//
// Perception is human-like: a field of view (central + peripheral), hearing (gunshots, footsteps, building,
// harvesting, chests) and a memory of last-known positions. A bot never reads the position of someone it can't see
// or hear, so walls really hide you. Aim is a "virtual mouse": a turn-rate-limited view that flicks onto a target
// with some overshoot, settles, trails strafing targets (its velocity estimate lags behind real strafes), has a little
// tremor and fights weapon kick. Difficulty scales all of it plus reaction time, building and decision making.
import { clamp, mulberry32 } from "./util.js?v=20261211164850";
import { WEAPONS, HEALS, POIS, BOT_NAMES, STORM_PHASES } from "./data.js?v=20261211164850";
import { raycastWorld, terrainH, computeBuildSlot } from "./world.js?v=20261211164850";
import { addPlayer, curSlotItem, eyeY, itemsNear, aimDir } from "./sim.js?v=20261211164850";

// think: seconds between decisions; react: seen -> first shot; notice: seen -> starts turning; turn: max view turn
// rate (rad/s); flick: acquisition error (rad); settle: how fast it decays (1/s); jit: aim tremor (rad);
// lag/velT: how far the crosshair trails a strafe change; rec: share of weapon kick pulled down; head: head aim
// share; tol: how sloppy the crosshair may be before firing (x target size); view: sight range (m); fov: half
// field of view (rad); hear: hearing range multiplier; agg: chance to take a fight; push: chance to push;
// retreat: hp+shield below which it disengages; build: chance to build when shot; bgap: seconds between build
// pieces; box: chance to box up when hurt; ramp: ramp-rush chance; edit: edit-peek skill; plant: stop-and-shoot
// share at range; strafe: strafe intensity; jump / crouch: how much it uses them; heal: chance to heal when safe;
// mats: materials it farms up to; rot: storm rotation safety margin.
export const BOT_DIFF = {
  easy: {
    think: 0.36, react: 0.55, notice: 0.22, turn: 7, flick: 0.24, settle: 2.8, jit: 0.02, lag: 0.17, velT: 0.28, rec: 0.4, head: 0.04, tol: 2.6,
    view: 80, fov: 0.95, hear: 0.75, agg: 0.32, push: 0.25, retreat: 35, build: 0.3, bgap: 0.3, box: 0, ramp: 0, edit: 0, peek: 0.3,
    plant: 0.3, strafe: 0.55, jump: 0.12, crouch: 0.1, heal: 0.75, mats: 120, rot: 1.25
  },
  normal: {
    think: 0.3, react: 0.33, notice: 0.14, turn: 10, flick: 0.15, settle: 4.6, jit: 0.011, lag: 0.12, velT: 0.2, rec: 0.65, head: 0.13, tol: 1.7,
    view: 105, fov: 1.1, hear: 1.0, agg: 0.55, push: 0.5, retreat: 60, build: 0.65, bgap: 0.19, box: 0.55, ramp: 0.35, edit: 0.4, peek: 0.65,
    plant: 0.65, strafe: 0.85, jump: 0.25, crouch: 0.35, heal: 0.9, mats: 220, rot: 1.6
  },
  hard: {
    think: 0.24, react: 0.22, notice: 0.09, turn: 14, flick: 0.11, settle: 6.5, jit: 0.0075, lag: 0.075, velT: 0.13, rec: 0.85, head: 0.3, tol: 1.25,
    view: 135, fov: 1.25, hear: 1.2, agg: 0.75, push: 0.75, retreat: 70, build: 0.92, bgap: 0.11, box: 0.85, ramp: 0.7, edit: 0.85, peek: 0.9,
    plant: 0.85, strafe: 1.0, jump: 0.35, crouch: 0.6, heal: 1.0, mats: 320, rot: 2.0
  }
};
const CLASS_VAL = { AR: 50, Shotgun: 48, SMG: 44, Sniper: 38, Explosive: 34, Pistol: 22 };
// preferred engagement distance band per weapon class [min, max]
const IDEAL = { AR: [9, 95], Shotgun: [0, 11], SMG: [3, 26], Sniper: [50, 300], Explosive: [14, 80], Pistol: [4, 38] };
// how much a loadout wants one of each class (shotgun + AR is the classic pair)
const ROLE = { Shotgun: 20, AR: 22, SMG: 12, Sniper: 8, Explosive: 3, Pistol: 0 };
const HEAL_VAL = { chug: 34, bigpot: 30, slurp: 29, mini: 27, medkit: 22, bandage: 12 };
// Match pacing: how readily fights start (aim, perception and movement are separate). Tuned so a 40-player
// solo match keeps most of the lobby through the early circles and is decided in the late ones (phase 4-5).
//   dropPoi / dropSep   share landing at POIs; spacing kept between drop spots
//   lootT / lootD       right after landing, only fight what's this close
//   earlyT / earlyMul / earlyD   the first stretch on the ground: engage-chance scale, always-fight distance
//   closeD / eng        later on: always-fight distance; engage-chance scale
//   hold                mid-game chance (minus agg / 2) to sit on a spot inside the zone
//   invest / investLate / investR   chasing gunfire (mid game / late), and how far
//   endCaution          engage-chance scale once 12 or fewer are left
//   lateAlive / latePhase   from then on nobody passes on a fight
//   campGap / campHold / campEdge   held spots: distance from known enemies and other holders, seconds before
//                       repositioning, how far out in the next circle (share of its radius)
//   rotPhase / rotAlive from then on rotate as soon as the next circle shows (else when the shrink / clock says go)
const PACE = { dropPoi: 0.5, dropSep: 45, lootT: 35, lootD: 2.5, earlyT: 90, earlyMul: 0.25, earlyD: 5, closeD: 6, eng: 0.35, hold: 1.0, invest: 0.3, investR: 80, lateAlive: 2, latePhase: 5, campGap: 55, campHold: 60, endCaution: 0.15, investLate: 0.3, rotPhase: 5, rotAlive: 3, campEdge: 0.92 };
const HQ = Math.PI / 2, TAU = Math.PI * 2;
const gauss = (r) => (r() + r() + r() - 1.5) * 2; // ~N(0,1), bounded to +-3
const wrapPi = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const matsOf = (p) => p.mats.wood + p.mats.brick + p.mats.metal;
const bodyH = (q) => (q.st === "ground" ? (q.sliding ? 1.05 : q.crouch ? 1.3 : 1.8) : 1.8);
const _items = [], _props = [], _pseen = new Set();

export function weaponScore(it) {
  if (!it || it.type !== "weapon") return -1;
  const w = WEAPONS[it.id];
  return (CLASS_VAL[w.cls] || 20) + (w.id === "burst" ? -3 : 0) + it.rarity * 6;
}

// ---------------------------------------------------------------------------------------------
// per-match shared state: who made noise this tick, how many bots are on each human
const SHARED = new WeakMap();
function shared(M) {
  let S = SHARED.get(M);
  if (!S) { S = { tick: -1, noise: new Map(), shot: new Map(), nb: new Map(), sw: new Map(), focus: new Map(), camps: new Map() }; SHARED.set(M, S); }
  return S;
}
function updateShared(M, S) {
  const now = M.t;
  S.focus.clear();
  for (const q of M.players) {
    if (q.st === "dead") continue;
    const a = q.ai;
    if (a && a.enemy && a.enemy.human && a.mode === "fight") S.focus.set(a.enemy.id, (S.focus.get(a.enemy.id) || 0) + 1);
    if (q.st !== "ground") continue;
    let r = 0, kind = 0;
    if (q.lastShotT > -50 && q.lastShotT !== S.shot.get(q.id)) {
      S.shot.set(q.id, q.lastShotT);
      const it = curSlotItem(q), w = it && it.type === "weapon" ? WEAPONS[it.id] : null;
      r = !w ? 110 : w.id === "pistol" ? 36 : w.cls === "Sniper" ? 240 : w.cls === "Explosive" ? 170 : w.cls === "Shotgun" ? 110 : 130;
      kind = 1;
    }
    if (q.buildsPlaced !== (S.nb.get(q.id) || 0)) { S.nb.set(q.id, q.buildsPlaced); if (r < 55) { r = 55; kind = 2; } }
    if (q.lastSwingT > -50 && q.lastSwingT !== S.sw.get(q.id)) { S.sw.set(q.id, q.lastSwingT); if (r < 38) { r = 38; kind = 3; } }
    if (q.act && q.act.target && q.act.t < 0.05 && r < 26) { r = 26; kind = 4; } // cracking a chest / jar / drop
    if (r > 0) {
      let n = S.noise.get(q.id);
      if (!n) S.noise.set(q.id, (n = { t: 0, r: 0, x: 0, z: 0, kind: 0 }));
      n.t = now; n.r = r; n.x = q.x; n.z = q.z; n.kind = kind;
    }
  }
}

// ---------------------------------------------------------------------------------------------
export function initBots(M, count, opts = {}) {
  const n = count != null ? count : M.botCount;
  const r = mulberry32(M.seed ^ 0xb075);
  const names = BOT_NAMES.slice();
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  const B = M.bus;
  const bots = [], taken = new Set(), spots = []; // people spread out rather than all landing on one chest
  for (let i = 0; i < n; i++) {
    const nm = names[i % names.length] + (i >= names.length ? String(i) : "");
    const p = addPlayer(M, nm, { bot: true });
    let diff = opts.difficulty;
    if (!diff) { const d = r(); diff = d < 0.35 ? "easy" : d < 0.8 ? "normal" : "hard"; }
    // drop target: often a POI (bigger = more popular), else a quieter lone chest / loot spot;
    // like players eyeing who else jumps, most steer clear of a spot someone already called
    let tx, tz;
    for (let tries = 0; tries < 6; tries++) {
      let c = null;
      if (r() < PACE.dropPoi) {
        let tot = 0; for (const q of POIS) tot += q.r; let k = r() * tot, poi = POIS[0];
        for (const q of POIS) { k -= q.r; if (k <= 0) { poi = q; break; } }
        const inPoi = M.chests.filter((ch) => Math.hypot(ch.x - poi.x, ch.z - poi.z) < poi.r);
        if (inPoi.length && r() < 0.6) for (let k = 0; k < 4 && (!c || taken.has(c)); k++) c = inPoi[(r() * inPoi.length) | 0];
        if (c && !taken.has(c)) { tx = c.x + (r() - 0.5) * 8; tz = c.z + (r() - 0.5) * 8; }
        else { c = null; tx = poi.x + (r() - 0.5) * poi.r * 1.5; tz = poi.z + (r() - 0.5) * poi.r * 1.5; }
      } else {
        c = M.chests[(r() * M.chests.length) | 0];
        tx = c.x + (r() - 0.5) * 10; tz = c.z + (r() - 0.5) * 10;
      }
      if (!spots.some(([x, z]) => Math.hypot(x - tx, z - tz) < PACE.dropSep) || r() < 0.15) { if (c) taken.add(c); break; }
    }
    spots.push([tx, tz]);
    const sStar = (tx - B.ax) * B.dx + (tz - B.az) * B.dz;
    const perp = Math.abs((tx - B.ax) * -B.dz + (tz - B.az) * B.dx);
    const b = newBrain(M, p, diff, r());
    b.tx = tx; b.tz = tz; b.jumpS = clamp(sStar - perp * 0.45 - r() * 40, 0, B.len); b.thank = r() < 0.12; b.mode = "drop";
    p.ai = b;
    bots.push(p);
  }
  return bots;
}

function newBrain(M, p, diff, r0) {
  const D = BOT_DIFF[diff] || BOT_DIFF.normal;
  const r = r0 != null ? r0 : ((p.id * 0.6180339) % 1);
  return {
    diff: D, diffName: BOT_DIFF[diff] ? diff : "normal", rng: mulberry32(M.seed + p.id * 977),
    tx: p.x, tz: p.z, jumpS: 0, thank: false, glideToggled: 0,
    mode: "idle", tac: "", thinkT: r * D.think, lastThink: M.t, goal: null, path: [], mem: new Map(), rolls: {},
    enemy: null, em: null, fireOkT: 0, noticeT: 0, hurtSeenT: -99, lastHurtT: -99, alertT: -99,
    // aim
    vy: p.yaw, vp: 0, turning: false, aimErr: 1, errY: 0, errP: 0, jy: 0, jp: 0, recP: 0, recY: 0, evx: 0, evz: 0, shotSeen: -99,
    headAim: false, headT: 0, burstEnd: 0, pauseT: 0, clearT: 0, blocked: false, swapT: 0,
    // movement
    strafe: r < 0.5 ? 1 : -1, strafeT: 0, planted: false, crouchRoll: false, tacT: 0, prevDY: null, prevDP: 0, jumpT: 1 + r * 3, peekOut: false, peekT: 0, angleDir: 1,
    stuckT: 0, stuckN: 0, lastX: p.x, lastZ: p.z, detourT: 0, detourA: 0, lastWp: null, lastWpD: null, lastGoalX: null, lastGoalZ: null,
    weaveP: r * TAU, weaveW: 0.35 + r * 0.3, glanceT: 0, nextGlance: 2 + r * 4, glanceYaw: 0, lookT: -99, lookYaw: 0, scanT: 0, scanYaw: p.yaw, hopT: 3 + r * 6, crouchT: 0,
    // building / editing
    buildQ: [], buildT: 0, buildCd: 0, pendTag: null, lastPlaced: null, coverB: null, coverT: -99, box: [], boxT: -99, boxX: 0, boxZ: 0,
    editQ: 0, editB: null, peekB: null, peekEnd: 0, breakB: null, breakT: 0, breakHp: 0, breakChk: 0, breakGun: false,
    rampYaw: 0, rampN: 0, rampT: -99, rampY: 0, rampGy: 0, rampNext: 0,
    // loot / misc
    ignore: new Set(), discard: new Map(), healSlot: -1, harvest: null, harvestStart: 0, wanderT: 0, investT: -99, stormGoal: null,
    camp: null, campBuilt: false, flee: null, lootTries: 0, dropT: 0
  };
}

export function updateBots(M, dt) {
  const B = M.bus, S = shared(M);
  if (S.tick !== (M.tick || 0)) { S.tick = M.tick || 0; updateShared(M, S); }
  for (const p of M.players) {
    if (!p.bot || p.st === "dead") continue;
    const b = p.ai || (p.ai = newBrain(M, p, "normal"));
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

// ---------------------------------------------------------------------------------------------
// skydive / glide toward the drop target
function dropSteer(M, p, b, inp) {
  const dx = b.tx - p.x, dz = b.tz - p.z, d = Math.hypot(dx, dz);
  const agl = p.y - Math.max(terrainH(M.W, p.x, p.z), 0);
  inp.yaw = yawTo(dx, dz); inp.pitch = -0.6;
  b.vy = inp.yaw; b.vp = 0;
  inp.mx = 0; inp.mz = d > 4 ? 1 : 0;
  const reachFall = (agl - 55) * 0.6 + 100;
  if (p.st === "fall" && agl > 60 && d > reachFall + 30 && p.fallT > 0.5 && b.glideToggled < 3) { inp.jump = true; b.glideToggled++; }
  else if (p.st === "glide" && agl > 75 && d < reachFall - 30 && p.fallT > 0.5 && b.glideToggled < 3) { inp.jump = true; b.glideToggled++; }
}

// ---------------------------------------------------------------------------------------------
// perception
function newMem(q) {
  return { q, vis: false, t: -99, x: 0, y: q.y, z: 0, vx: 0, vz: 0, ht: -99, hx: 0, hz: 0, hk: 0, atkT: -99, gunT: -99, blk: null, fresh: false, eng: false, engT: -1 };
}
// best guess of where a remembered contact is: last sighting, or the last thing we heard if that's newer
function known(m) { return m.t >= m.ht ? [m.x, m.z] : [m.hx, m.hz]; }

function perceive(M, p, b, S) {
  const D = b.diff, now = M.t, ex = p.x, ez = p.z, ey = eyeY(p), face = b.vy;
  const since = b.lastThink - 0.02;
  for (const [id, m] of b.mem) {
    if (m.q.st === "dead" || now - Math.max(m.t, m.ht, m.atkT) > 18) b.mem.delete(id);
    else m.vis = false;
  }
  let c0 = null, s0 = -1e9, c1 = null, s1 = -1e9, loud = null, loudD = 1e9;
  for (const q of M.players) {
    if (q === p || q.st === "dead" || q.st === "bus") continue;
    const dx = q.x - ex, dz = q.z - ez, d = Math.hypot(dx, dz);
    let m = b.mem.get(q.id);
    // hearing: shots, builds, pickaxes, chests (noise radius) and footsteps (speed)
    const n = S.noise.get(q.id);
    let hk = 0;
    if (n && n.t > since && Math.hypot(n.x - ex, n.z - ez) < n.r * D.hear) hk = n.kind;
    else if (q.st === "ground" && q.onGround && q.speed > 3.6 && !q.crouch && d < (q.speed > 6.6 ? 22 : 12) * D.hear) hk = 5;
    if (hk) {
      if (!m) { m = newMem(q); b.mem.set(q.id, m); }
      const e = Math.min(18, 1 + d * 0.1);
      m.hx = q.x + gauss(b.rng) * e * 0.5; m.hz = q.z + gauss(b.rng) * e * 0.5; m.ht = now; m.hk = hk;
      if (hk === 1) m.gunT = now;
      if (d < loudD && now - m.t > 1.5) { loud = m; loudD = d; }
    }
    // sight: central field of view, a weaker periphery (movement / muzzle flashes pop), nothing behind
    if (d > D.view || (q.st !== "ground" && d > 70)) continue;
    const rel = Math.abs(wrapPi(yawTo(dx, dz) - face));
    let range;
    if (rel < D.fov) range = D.view;
    else if (rel < D.fov + 0.7) range = D.view * (q.speed > 3 || now - q.lastShotT < 1 || q.st !== "ground" ? 0.5 : 0.22);
    else range = m && now - m.t < 1.5 ? 14 : 3;
    if (q.crouch && q.speed < 1 && !(m && now - m.t < 2)) range *= 0.6;
    if (d > range) continue;
    let sc = -d;
    if (q === b.enemy) sc += 500;
    if (m && now - m.t < 3) sc += 150;
    if (q.id === p.lastAtk && now - p.lastAtkT < 4) sc += 200;
    if (sc > s0) { c1 = c0; s1 = s0; c0 = q; s0 = sc; } else if (sc > s1) { c1 = q; s1 = sc; }
  }
  // line of sight only for the two most interesting people in view (attention is limited, rays cost)
  if (c0) look(M, p, b, c0, ex, ey, ez);
  if (c1) look(M, p, b, c1, ex, ey, ez);
  // being shot: the damage direction tells roughly where it came from
  if (p.lastAtkT > b.hurtSeenT) {
    b.hurtSeenT = p.lastAtkT;
    const atk = M.players.find((q) => q.id === p.lastAtk);
    if (atk && atk !== p && atk.st !== "dead" && now - p.lastAtkT < 1) {
      let m = b.mem.get(atk.id); if (!m) { m = newMem(atk); b.mem.set(atk.id, m); }
      m.atkT = p.lastAtkT;
      if (!m.vis) {
        const e = 1 + Math.hypot(atk.x - ex, atk.z - ez) * 0.06;
        m.hx = atk.x + gauss(b.rng) * e; m.hz = atk.z + gauss(b.rng) * e; m.ht = now; m.hk = 1;
        if (now - m.t > 3) m.y = atk.y;
        b.lookT = now + 0.9; b.lookYaw = yawTo(m.hx - ex, m.hz - ez);
      }
      b.alertT = now;
    }
  }
  // something close we can't see: turn and look
  if (loud && !b.enemy && loudD < 50 && now > b.lookT + 0.6) { b.lookT = now + 0.6 + b.rng() * 0.5; b.lookYaw = yawTo(loud.hx - ex, loud.hz - ez); b.alertT = now; }
  b.lastThink = now;
}

function look(M, p, b, q, ex, ey, ez) {
  const now = M.t;
  let m = b.mem.get(q.id); if (!m) { m = newMem(q); b.mem.set(q.id, m); }
  const h = bodyH(q);
  let vis = false, blk = null;
  for (let k = 0; k < 2; k++) {
    const ty = q.y + (k === 0 ? h * 0.6 : h - 0.15);
    const dx = q.x - ex, dy = ty - ey, dz = q.z - ez, dist = Math.hypot(dx, dy, dz);
    const hit = raycastWorld(M.W, ex, ey, ez, dx, dy, dz, dist);
    if (!hit || hit.dist > dist - 0.45) { vis = true; break; }
    if (hit.kind === "build" && !blk) blk = hit.build;
    if (q !== b.enemy && now - m.t > 2) break; // only peek for the head of someone we're tracking
  }
  if (vis) {
    if (now - m.t > 1.2) m.fresh = true; // (re)spotted: reaction time applies
    m.vis = true; m.t = now; m.x = q.x; m.y = q.y; m.z = q.z; m.vx = q.vx; m.vz = q.vz; m.blk = null;
  } else m.blk = now - m.t < 3 ? blk : null;
}

function chooseTarget(M, p, b, S) {
  const now = M.t;
  const late = M.alive <= PACE.lateAlive || M.storm.phase >= PACE.latePhase; // endgame: no more passing on fights
  const armed = bestGunSlot(p, 30) >= 0;
  const maxFocus = M.alive > 10 ? 2 : 3;
  let best = null, bs = -1e9;
  for (const m of b.mem.values()) {
    const q = m.q;
    if (q.st === "dead" || q.st === "bus") continue;
    const attacked = now - m.atkT < 5;
    const seenAge = now - m.t;
    if (!m.vis && seenAge > 8 && !attacked) continue;
    if (!m.vis && q !== b.enemy && !attacked) continue; // only pick fresh fights with people we can see
    const [kx, kz] = known(m);
    const d = Math.hypot(kx - p.x, kz - p.z);
    // fairness: only a couple of bots may gang up on a human at once
    if (q.human && q !== b.enemy && !attacked && d > 10 && (S.focus.get(q.id) || 0) >= maxFocus) continue;
    if (!attacked && q !== b.enemy) {
      if (!armed) continue;
      if (!late) {
        if (now > m.engT) { m.eng = b.rng() < engageChance(M, p, b, d); m.engT = now + 5 + b.rng() * 8; }
        // fresh off the glider: grab loot first, only fight what's in our face
        if (now - p.landT < PACE.lootT && d > PACE.lootD) continue;
        if (!m.eng && d > (now - p.landT < PACE.earlyT ? PACE.earlyD : PACE.closeD)) continue;
      }
    }
    let s = 150 - d;
    if (m.vis) s += 60;
    if (attacked) s += 100 - (now - m.atkT) * 10;
    if (q === b.enemy) s += 40;
    if (q.st !== "ground") s -= 60;
    if (m.vis && now - q.lastDmgT < 3 && q.lastAtk !== p.id) s += 25; // someone else softened them up: third party
    if (s > bs) { bs = s; best = m; }
  }
  return best;
}
function engageChance(M, p, b, d) {
  // poking at range is cheap (and noisy, which draws others in); closing in is the real commitment
  let c = b.diff.agg;
  if (d < 25) c += 0.3; else if (d > 80) c *= 0.5;
  c *= PACE.eng;
  if (M.alive <= 12) c *= PACE.endCaution; // few left: let the others thin each other out first
  if (p.hp + p.shield < 70) c *= 0.5;
  if (p.shield < 25 && countType(p, "weapon") < 2) c *= 0.75; // still kitting up
  if (M.t - p.landT < PACE.earlyT) c *= PACE.earlyMul; // first stretch on the ground: loot up first
  const s = bestGunSlot(p, d);
  if (s >= 0 && d > IDEAL[WEAPONS[p.slots[s].id].cls][1] * 1.2) c *= 0.5; // nothing that reaches that far
  return c;
}
// sticky random decisions so a bot doesn't flip its mind every think
function chance(b, key, pr, dur, now) {
  const r = b.rolls[key];
  if (r && r.t > now) return r.v;
  const v = b.rng() < pr; b.rolls[key] = { v, t: now + dur }; return v;
}

function acquire(M, p, b, m) {
  const D = b.diff, now = M.t, q = m.q;
  const [kx, kz] = known(m);
  const ang = Math.abs(wrapPi(yawTo(kx - p.x, kz - p.z) - b.vy));
  const pre = ang < 0.25 ? 0.55 : 1; // already looking that way: quicker
  const alert = now - b.alertT < 4 ? 0.8 : 1;
  b.noticeT = now + D.notice * (0.6 + b.rng() * 0.8) * pre;
  b.fireOkT = now + D.react * (0.75 + b.rng() * 0.5) * pre * alert + (q.human ? 0.06 : 0);
  const mag = clamp(ang / 0.6, 0.35, 1.6);
  b.errY = gauss(b.rng) * D.flick * mag * 0.5; b.errP = gauss(b.rng) * D.flick * mag * 0.22;
  b.evx = 0; b.evz = 0; b.burstEnd = 0;
}
function isWeak(M, p, m) {
  const q = m.q, now = M.t, hp = q.hp + q.shield;
  if (q.lastAtk === p.id && now - q.lastAtkT < 5 && hp < 95) return true; // our hit markers say they're low
  return m.vis && now - q.lastDmgT < 3 && hp < 60;
}

// ---------------------------------------------------------------------------------------------
// decisions (staggered)
function think(M, p, b) {
  const D = b.diff, now = M.t, S = shared(M);
  perceive(M, p, b, S);
  const prev = b.enemy;
  const tm = chooseTarget(M, p, b, S);
  b.em = tm; b.enemy = tm ? tm.q : null;
  if (tm && (tm.q !== prev || tm.fresh)) acquire(M, p, b, tm);
  if (tm) tm.fresh = false;
  if (b.enemy !== prev) { if (b.tac !== "turtle") b.tac = ""; b.peekOut = false; b.prevDY = null; }
  const hpT = p.hp + p.shield, mats = matsOf(p);
  if (p.lastDmgT > b.lastHurtT) { b.lastHurtT = p.lastDmgT; reactToDamage(M, p, b, hpT, mats); }
  if (b.coverB && (b.coverB.hp <= 0 || now - b.coverT > 30)) b.coverB = null;
  const storm = stormPlan(M, p, b);
  b.flee = null;
  if (tm && fightPlan(M, p, b, tm, storm)) return;
  if (b.mode === "fight") { b.mode = "move"; b.tac = ""; }
  if (storm && storm.urgent) { goTo(M, p, b, storm.goal, "move"); b.harvest = null; return; }
  if (planHeal(M, p, b)) return;
  if (p.act && (p.act.kind === "chest" || p.act.kind === "llama" || p.act.kind === "drop" || p.act.k === "heal")) return; // finish what we started
  // unarmed and someone is after us: grab the nearest gun or run for it
  if (b.flee) {
    const lg = lootGoal(M, p, b, 50, true);
    if (lg) { setGoal(M, p, b, lg); b.mode = "loot"; return; }
    const a = Math.atan2(p.z - b.flee.z, p.x - b.flee.x) + (b.rng() - 0.5) * 0.6;
    goTo(M, p, b, { kind: "flee", x: p.x + Math.cos(a) * 35, z: p.z + Math.sin(a) * 35 }, "move");
    return;
  }
  const late = M.alive <= 12 || M.storm.phase >= 3;
  const danger = recentDanger(b, p, now);
  if (storm) {
    // rotating: still grab what's right on the way
    const lg = !danger ? lootGoal(M, p, b, 10, false) : null;
    if (lg) { setGoal(M, p, b, lg); b.mode = "loot"; return; }
    goTo(M, p, b, storm.goal, "move"); b.harvest = null; return;
  }
  if (planInvestigate(M, p, b, late)) return;
  // continue harvesting
  if (b.harvest && !b.harvest.destroyed && matsOf(p) < D.mats && p.harvested - b.harvestStart < 90 && !danger) {
    if (!b.goal || b.goal.target !== b.harvest) setGoal(M, p, b, { kind: "prop", x: b.harvest.x, z: b.harvest.z, target: b.harvest });
    b.mode = "harvest"; return;
  }
  b.harvest = null;
  const armed = bestGunSlot(p, 40) >= 0;
  const lg = lootGoal(M, p, b, danger ? 12 : !armed ? 80 : late ? 20 : M.t - p.landT < 150 ? 45 : 32, false);
  if (lg) { setGoal(M, p, b, lg); b.mode = "loot"; return; }
  if (!danger && planHarvest(M, p, b, late)) return;
  // mid game: kitted-up players often sit on a good spot inside the zone for a while instead of roaming
  const kitted = countType(p, "weapon") >= 2 && p.shield >= 25;
  if ((late || (kitted && chance(b, "hold", PACE.hold - b.diff.agg * 0.5, 30, now))) && planCamp(M, p, b)) return;
  b.camp = null;
  // wander toward the safe zone / a POI
  if (!b.goal || b.goal.kind !== "wander" || now > b.wanderT || Math.hypot(b.goal.x - p.x, b.goal.z - p.z) < 4) {
    const Sm = M.storm;
    let gx, gz;
    if (Sm.state !== "form") {
      // drift through our own part of the next circle (not everyone to its middle)
      const a = b.rng() * TAU, rr = 25 + b.rng() * 45;
      gx = p.x + Math.cos(a) * rr; gz = p.z + Math.sin(a) * rr;
      const dn = Math.hypot(gx - Sm.nx, gz - Sm.nz), lim = Sm.nr * 0.7;
      if (dn > lim) { gx = Sm.nx + (gx - Sm.nx) * lim / dn; gz = Sm.nz + (gz - Sm.nz) * lim / dn; }
    }
    else {
      // head for the nearest POI that still has closed chests
      let bp = null, bv = -1e9;
      for (const poi of POIS) {
        const d = Math.hypot(poi.x - p.x, poi.z - p.z);
        const v = -d + b.rng() * 120;
        if (v > bv && d > poi.r * 0.6) { bv = v; bp = poi; }
      }
      const poi = bp || POIS[(b.rng() * POIS.length) | 0];
      gx = poi.x + (b.rng() - 0.5) * poi.r; gz = poi.z + (b.rng() - 0.5) * poi.r;
    }
    setGoal(M, p, b, { kind: "wander", x: gx, z: gz });
    b.wanderT = now + 25;
  }
  b.mode = "move";
}

function goTo(M, p, b, g, mode) {
  if (!b.goal || b.goal.kind !== g.kind || Math.hypot(b.goal.x - g.x, b.goal.z - g.z) > 3) setGoal(M, p, b, g);
  b.mode = mode;
}
function recentDanger(b, p, now) {
  for (const m of b.mem.values()) {
    const [kx, kz] = known(m);
    const age = now - Math.max(m.t, m.gunT, m.atkT);
    if (age < 6 && Math.hypot(kx - p.x, kz - p.z) < 45) return true;
  }
  return false;
}

function reactToDamage(M, p, b, hpT, mats) {
  const D = b.diff, now = M.t;
  if (now - p.lastAtkT > 0.6) return; // storm / fall
  const atk = M.players.find((q) => q.id === p.lastAtk);
  if (!atk || atk === p || atk.st === "dead") return;
  const d = Math.hypot(atk.x - p.x, atk.z - p.z);
  if (b.buildQ.length || now < b.buildCd || p.st !== "ground" || !p.onGround || mats < 10 || d < 6 || p.act && p.act.kind !== "reload") return;
  if (buildingAt(M.W, p.x, p.z, p.y) || covered(b, p, atk.x, atk.z) || !wallUseful(p)) return;
  b.buildCd = now + 2.5 + b.rng() * 2.5;
  if (b.rng() > D.build) return;
  const yaw = yawTo(atk.x - p.x, atk.z - p.z);
  if (D.box > 0 && mats >= 40 && hpT < D.retreat + 35 && boxOk(p) && b.rng() < D.box) { queueBox(M, p, b, yaw); return; }
  b.buildQ = [["wall", yaw, 0, "cover"]];
  if (mats >= 20 && b.diffName !== "easy") b.buildQ.push(["ramp", yaw, 0, "cover"]);
  b.buildT = D.react * (0.3 + b.rng() * 0.5); // takes a beat to react
}
// walls snap to storeys: on some slopes the wall we'd get only reaches our waist
function wallUseful(p) { const gy = Math.floor((p.y + 0.65) / 3.6); return (gy + 1) * 3.6 - p.y >= 1.95; }
// a box we can still door our way out of (on a slope the walls' doorways can end up below head height)
function boxOk(p) { return p.y - Math.floor((p.y + 0.65) / 3.6) * 3.6 <= 1.0; }
function covered(b, p, x, z) {
  const c = b.coverB;
  if (c && c.hp > 0 && Math.hypot(c.x - p.x, c.z - p.z) < 4.5) {
    const ux = x - p.x, uz = z - p.z, l = Math.hypot(ux, uz) || 1;
    if (((c.x - p.x) * ux + (c.z - p.z) * uz) / l > 0.8) return true;
  }
  return boxIntact(b, p);
}
function boxIntact(b, p) {
  if (b.box.length < 3 || Math.hypot(b.boxX - p.x, b.boxZ - p.z) > 2.6) return false;
  let n = 0; for (const w of b.box) if (w.hp > 0) n++;
  return n >= 3;
}
function queueBox(M, p, b, yawE) {
  const q0 = Math.round(yawE / HQ);
  b.buildQ = [["wall", q0 * HQ, 0, "box"], ["wall", (q0 + 1) * HQ, 0, "box"], ["wall", (q0 - 1) * HQ, 0, "box"], ["wall", (q0 + 2) * HQ, 0, "box"]];
  b.buildT = b.diff.react * (0.2 + b.rng() * 0.3);
  b.box = []; b.boxT = M.t; b.boxX = p.x; b.boxZ = p.z; b.buildCd = M.t + 6;
}

function fightPlan(M, p, b, m, storm) {
  const D = b.diff, now = M.t, q = m.q;
  const [kx, kz] = known(m);
  const d = Math.hypot(kx - p.x, kz - p.z);
  const hpT = p.hp + p.shield, mats = matsOf(p);
  const attacked = now - m.atkT < 4;
  if (storm && storm.urgent && !(attacked && d < 30) && !(m.vis && d < 15)) return false;
  if (bestGunSlot(p, d) < 0) {
    if (attacked && d < 4 && hpT > 35) { b.mode = "fight"; b.tac = "brawl"; return true; }
    b.flee = q; return false;
  }
  const age = now - m.t;
  if (!m.vis && age > 10 && !attacked) { m.t = -99; return false; }
  b.mode = "fight";
  const weak = isWeak(M, p, m);
  const hs = pickHeal(p);
  // boxed up: heal / edit-peek from inside
  if (b.tac === "turtle" && boxIntact(b, p) && now - b.boxT < 25 && (hpT < 160 || !m.vis)) {
    if (!m.vis && hs >= 0 && now - p.lastDmgT > 1.5) { b.mode = "heal"; b.healSlot = hs; }
    return true;
  }
  // hurt: get out (or box up) and heal
  if (hpT < D.retreat && !weak && (hs >= 0 || mats >= 40) && !(m.vis && d < 6)) {
    if (D.box > 0 && mats >= 40 && p.onGround && !b.buildQ.length && now - b.boxT > 10 && boxOk(p) && chance(b, "box", D.box, 6, now)) {
      queueBox(M, p, b, yawTo(kx - p.x, kz - p.z)); b.tac = "turtle"; return true;
    }
    // can't box here: throw a wall between us while backing off
    if (m.vis && d > 5 && mats >= 10 && p.onGround && !b.buildQ.length && now > b.buildCd && wallUseful(p) && !covered(b, p, kx, kz) && b.rng() < D.build) {
      b.buildQ = [["wall", yawTo(kx - p.x, kz - p.z), 0, "cover"]]; b.buildCd = now + 2.5 + b.rng() * 2; b.buildT = D.react * 0.5;
    }
    if (!m.vis && hs >= 0 && now - p.lastDmgT > 2.5 && (d > 25 || age > 3)) { b.mode = "heal"; b.healSlot = hs; b.tac = "retreat"; return true; }
    b.tac = "retreat"; return true;
  }
  if (b.tac === "ramp" && now - b.rampT < 7 && b.rampN < 3 && mats >= 10) return true;
  // our own cover is between us: peek it (side-step or edit a window)
  if (!m.vis && m.blk && m.blk.ownerId === p.id && age < 5) { b.tac = "peek"; return true; }
  if (b.tac === "peek" && b.peekB && b.peekB.hp > 0 && now < b.peekEnd + 2) return true;
  if (!m.vis) {
    if (m.blk && age < 4) {
      if ((weak || chance(b, "breach", D.push, 5, now)) && d < 30) { b.tac = "breach"; return true; }
      if (D.ramp > 0 && mats >= 30 && d < 25 && d > 5 && now - b.rampT > 10 && chance(b, "rampB", D.ramp * 0.6, 8, now)) { startRamp(M, p, b, kx, kz); return true; }
      if (b.tac !== "angle" && b.tac !== "hold") { b.tac = chance(b, "angle", 0.65, 4, now) ? "angle" : "hold"; b.angleDir = b.rng() < 0.5 ? 1 : -1; b.tacT = now; }
      return true;
    }
    if (age > 1.0) {
      if (b.tac !== "hunt" && b.tac !== "hold") b.tac = weak || chance(b, "hunt", D.agg, 6, now) ? "hunt" : "hold";
      if (b.tac === "hold" && age > 6 + D.agg * 4) b.tac = "hunt";
      if (b.tac === "hunt") {
        if (d < 4) { m.t = m.ht = -99; b.lookT = M.t + 0.8; b.lookYaw = b.vy + Math.PI * (b.rng() < 0.5 ? 0.6 : -0.6); return false; } // they're gone: look around
        const g = { kind: "hunt", x: kx, z: kz }; if (!b.goal || b.goal.kind !== "hunt" || Math.hypot(b.goal.x - kx, b.goal.z - kz) > 6) setGoal(M, p, b, g);
      }
      return true;
    }
    if (b.tac) return true;
  }
  // take the high ground on someone above us
  if (D.ramp > 0 && mats >= 40 && d < 30 && d > 7 && q.y - p.y > 2.6 && now - b.rampT > 12 && chance(b, "ramp", D.ramp, 8, now)) { startRamp(M, p, b, kx, kz); return true; }
  const exposed = m.vis && q.act && (q.act.k === "heal" || q.act.kind === "reload");
  if (weak || exposed || (hpT >= 140 && chance(b, "push", D.push * 0.6, 5, now))) { b.tac = "push"; return true; }
  b.tac = "engage";
  return true;
}
function startRamp(M, p, b, kx, kz) {
  b.tac = "ramp"; b.rampN = 0; b.rampT = M.t; b.rampNext = M.t + b.diff.bgap;
  b.rampYaw = Math.round(yawTo(kx - p.x, kz - p.z) / HQ) * HQ;
}

function planHeal(M, p, b) {
  const now = M.t;
  if (now - p.lastDmgT < 2.5 || p.inStorm) return false;
  const hs = pickHeal(p);
  if (hs < 0) return false;
  if (!chance(b, "heal", b.diff.heal, 3, now)) return false;
  b.mode = "heal"; b.healSlot = hs;
  return true;
}
function planInvestigate(M, p, b, late) {
  const now = M.t, D = b.diff;
  if (b.goal && b.goal.kind === "invest" && now - b.investT < 25 && Math.hypot(b.goal.x - p.x, b.goal.z - p.z) > 6) { b.mode = "move"; return true; }
  if (now - b.investT < 12 || p.hp + p.shield < 110 || bestGunSlot(p, 40) < 0) return false;
  let best = null, bd = PACE.investR;
  for (const m of b.mem.values()) {
    if (now - m.gunT > 3 || m.vis) continue;
    const d = Math.hypot(m.hx - p.x, m.hz - p.z);
    if (d < bd && d > 15) { bd = d; best = m; }
  }
  if (!best || !chance(b, "invest", D.agg * (late ? PACE.investLate : PACE.invest), 12, now)) return false;
  b.investT = now;
  setGoal(M, p, b, { kind: "invest", x: best.hx, z: best.hz });
  b.mode = "move";
  return true;
}
function planHarvest(M, p, b, late) {
  const D = b.diff, mats = matsOf(p);
  if (mats >= D.mats || (late && mats >= 60) || M.t - p.landT < 15) return false;
  let pr = null, pd = 34;
  for (const q of propsNear(M.W, p.x, p.z, 34)) {
    if (b.ignore.has(q) || Math.abs(q.y - p.y) > 3 || q.hp < 30) continue;
    let d = Math.hypot(q.x - p.x, q.z - p.z);
    if (q.kind === "fence" || q.kind === "lamp" || q.kind === "bench") d += 10;
    if (d < pd) { pd = d; pr = q; }
  }
  if (!pr) return false;
  b.harvest = pr; b.harvestStart = p.harvested; b.mode = "harvest";
  setGoal(M, p, b, { kind: "prop", x: pr.x, z: pr.z, target: pr });
  return true;
}
function planCamp(M, p, b) {
  const S = M.storm, now = M.t;
  if (S.state === "form" || !S.active) return false;
  // re-pick when the circle moves on, or after holding a while (restless/aggressive players reposition sooner)
  if (!b.camp || b.camp.ph !== S.phase || now > b.camp.until || b.camp.st !== S.state && S.state === "shrink" && Math.hypot(b.camp.x - S.nx, b.camp.z - S.nz) > S.nr * 0.85) {
    // high ground inside the next circle, close by, away from people we know about and others' spots
    const camps = shared(M).camps;
    let bx = 0, bz = 0, bh = -1e9;
    for (let k = 0; k < 8; k++) {
      const a = b.rng() * TAU, rr = 6 + b.rng() * 34;
      let x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
      const dn = Math.hypot(x - S.nx, z - S.nz), lim = S.nr * PACE.campEdge;
      if (dn > lim) { x = S.nx + (x - S.nx) * lim / dn; z = S.nz + (z - S.nz) * lim / dn; }
      const h = terrainH(M.W, x, z);
      if (h < 0.4) continue;
      let v = h + b.rng() * 2 - Math.hypot(x - p.x, z - p.z) * 0.05;
      const G = PACE.campGap;
      for (const m of b.mem.values()) if (now - m.t < 30 && m.q.st !== "dead") { const dd = Math.hypot(x - m.x, z - m.z); if (dd < G) v -= (G - dd) * 0.5; }
      for (const c of camps.values()) if (c.p !== p && c.p.st !== "dead") { const dd = Math.hypot(x - c.x, z - c.z); if (dd < G) v -= (G - dd) * 0.35; }
      if (v > bh) { bh = v; bx = x; bz = z; }
    }
    if (bh === -1e9) return false;
    camps.set(p.id, { x: bx, z: bz, p });
    b.camp = { x: bx, z: bz, ph: S.phase, st: S.state, t: now, until: now + PACE.campHold * (1 + b.rng() * (1.4 - b.diff.agg)) };
    b.campBuilt = false;
    setGoal(M, p, b, { kind: "camp", x: bx, z: bz });
  } else if (!b.goal || b.goal.kind !== "camp") setGoal(M, p, b, { kind: "camp", x: b.camp.x, z: b.camp.z });
  b.mode = "camp";
  return true;
}

// storm: rotate early to a spot inside the next circle on our side (zone-edge play, higher ground preferred)
function stormPlan(M, p, b) {
  const S = M.storm, D = b.diff;
  if (!S.active || S.state === "form") return null;
  const dCur = Math.hypot(p.x - S.cx, p.z - S.cz), dNext = Math.hypot(p.x - S.nx, p.z - S.nz);
  const inStorm = dCur > S.r - 3;
  const P = STORM_PHASES[Math.min(S.phase, STORM_PHASES.length - 1)];
  const shrinkDur = P.shrink * M.stormScale;
  const tLeft = S.state === "wait" ? S.t + shrinkDur * 0.55 : S.state === "shrink" ? S.t * 0.55 : 0;
  const margin = S.nr > 60 ? S.nr * 0.85 : S.nr * 0.6;
  const need = Math.max(0, dNext - margin) / 6.2;
  const late = S.phase >= PACE.rotPhase || M.alive <= PACE.rotAlive; // later on, rotate as soon as the next circle shows
  const go = inStorm || (need > 0 && (tLeft < need * D.rot + 12 || (late && b.diffName !== "easy") || S.state === "shrink"));
  if (!go) { if (b.stormGoal && b.stormGoal.ph !== S.phase) b.stormGoal = null; return null; }
  const g = b.stormGoal;
  if (!g || g.ph !== S.phase || Math.hypot(g.x - S.nx, g.z - S.nz) > Math.max(S.nr * 0.9, 3)) {
    const base = Math.atan2(p.z - S.nz, p.x - S.nx);
    let bx = S.nx, bz = S.nz, bh = -1e9;
    for (let k = 0; k < 5; k++) {
      const a = base + (b.rng() - 0.5) * 1.3, rr = S.nr * (S.nr > 60 ? 0.45 + b.rng() * 0.35 : 0.1 + b.rng() * 0.45);
      const x = S.nx + Math.cos(a) * rr, z = S.nz + Math.sin(a) * rr, h = terrainH(M.W, x, z);
      if (h < 0.4 && k < 4) continue;
      const v = h - Math.hypot(x - p.x, z - p.z) * 0.08 + b.rng() * 3;
      if (v > bh) { bh = v; bx = x; bz = z; }
    }
    b.stormGoal = { kind: "storm", x: bx, z: bz, ph: S.phase };
  }
  return { goal: b.stormGoal, urgent: inStorm || tLeft < need * 1.3 + 5, inStorm };
}

// ---------------------------------------------------------------------------------------------
// inventory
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
function gunValue(p, it, d) {
  const w = WEAPONS[it.id], [lo, hi] = IDEAL[w.cls] || [0, 50];
  let v = weaponScore(it);
  if (d < lo) v -= (lo - d) * (w.cls === "Explosive" ? 14 : w.cls === "Sniper" ? 1 : 3);
  if (d > hi) v -= Math.min(80, (d - hi) * (w.cls === "Shotgun" ? 5 : 0.8));
  if (w.cls === "Shotgun" && d < 9) v += 22;
  if (w.cls === "SMG" && d < 14) v += 6;
  if (w.cls === "Sniper" && d > 70) v += 14;
  if (it.mag <= 0) v -= 25;
  return v;
}
function bestGunSlot(p, d) {
  let best = -1, bv = -1e9;
  for (let s = 1; s < 6; s++) {
    const it = p.slots[s];
    if (!it || it.type !== "weapon" || !hasAmmo(p, it)) continue;
    const v = gunValue(p, it, d);
    if (v > bv) { bv = v; best = s; }
  }
  return best;
}
function countType(p, type) { let n = 0; for (let s = 1; s < 6; s++) if (p.slots[s] && p.slots[s].type === type) n++; return n; }
function hasCls(p, a, b2) { for (let s = 1; s < 6; s++) { const it = p.slots[s]; if (it && it.type === "weapon") { const c = WEAPONS[it.id].cls; if (c === a || c === b2) return true; } } return false; }
// how much a slot is worth keeping (junk = duplicate class, pistol next to a rifle, dry gun, small heal stack)
function keepValue(p, s) {
  const it = p.slots[s]; if (!it) return -1;
  if (it.type === "weapon") {
    const w = WEAPONS[it.id], sc = weaponScore(it);
    let v = sc + (ROLE[w.cls] || 0);
    for (let k = 1; k < 6; k++) {
      const o = p.slots[k];
      if (k !== s && o && o.type === "weapon" && WEAPONS[o.id].cls === w.cls && (weaponScore(o) > sc || weaponScore(o) === sc && k < s)) { v -= 45; break; }
    }
    if (w.cls === "Pistol" && hasCls(p, "AR", "SMG")) v -= 25;
    if (!hasAmmo(p, it)) v -= 30;
    return v;
  }
  if (it.type === "heal") return (HEAL_VAL[it.id] || 10) + Math.min(10, it.count * 2);
  return 0;
}
// value of picking an item up, and the slot it should replace (-1: free slot / stack / pouch)
function lootPlan(p, it) {
  if (it.type === "weapon") {
    const w = WEAPONS[it.id], sc = weaponScore(it);
    for (let s = 1; s < 6; s++) {
      const q = p.slots[s];
      if (q && q.type === "weapon" && WEAPONS[q.id].cls === w.cls) {
        const qs = weaponScore(q);
        return sc > qs + 5 || !hasAmmo(p, q) ? { v: 15 + sc - qs, slot: s } : { v: 0, slot: -1 };
      }
    }
    let role = ROLE[w.cls] || 0;
    if (w.cls === "SMG" && hasCls(p, "AR")) role = 2;
    if (w.cls === "Pistol" && hasCls(p, "AR", "SMG")) role = -25;
    const val = sc + role, guns = countType(p, "weapon"), free = p.slots.indexOf(null, 1) >= 0;
    if (free && guns < 3) return { v: val, slot: -1 };
    let ws = -1, wv = 1e9;
    for (let s = 1; s < 6; s++) {
      const q = p.slots[s];
      if (!q || (q.type !== "weapon" && guns >= 3) || (q.type === "heal" && countType(p, "heal") < 2)) continue;
      const kv = keepValue(p, s);
      if (kv < wv) { wv = kv; ws = s; }
    }
    return ws >= 1 && val > wv + 8 ? { v: val - wv, slot: ws } : { v: 0, slot: -1 };
  }
  if (it.type === "heal") {
    const hv = HEAL_VAL[it.id] || 10;
    for (let s = 1; s < 6; s++) { const q = p.slots[s]; if (q && q.type === "heal" && q.id === it.id && q.count < HEALS[it.id].maxStack) return { v: 18, slot: -1 }; }
    const free = p.slots.indexOf(null, 1) >= 0, heals = countType(p, "heal");
    if (free) return { v: heals < 2 || countType(p, "weapon") >= 3 ? hv : hv * 0.4, slot: -1 };
    let ws = -1, wv = 1e9;
    for (let s = 1; s < 6; s++) {
      const q = p.slots[s];
      if (!q || q.type === "weapon" && countType(p, "weapon") <= 2) continue;
      const kv = keepValue(p, s);
      if (kv < wv) { wv = kv; ws = s; }
    }
    return ws >= 1 && hv > wv + 6 ? { v: hv - wv, slot: ws } : { v: 0, slot: -1 };
  }
  if (it.type === "ammo") {
    for (let s = 1; s < 6; s++) { const q = p.slots[s]; if (q && q.type === "weapon" && WEAPONS[q.id].ammo === it.id && p.ammo[it.id] < 60) return { v: 14, slot: -1 }; }
    return { v: 0, slot: -1 };
  }
  if (it.type === "mat") return { v: p.mats[it.id] < 500 ? 8 : 0, slot: -1 };
  return { v: 0, slot: -1 };
}
// loot someone else is clearly closer to is a fight waiting to happen: look elsewhere
const _rivals = [];
function contested(x, z, d) {
  for (let i = 0; i < _rivals.length; i += 2) { const dr = Math.hypot(_rivals[i] - x, _rivals[i + 1] - z); if (dr < 14 && dr < d - 1.5) return 0.25; }
  return 1;
}
function lootGoal(M, p, b, range, gunsOnly) {
  let best = null, bv = 0;
  _rivals.length = 0;
  for (const m of b.mem.values()) if (M.t - m.t < 3 && m.q.st === "ground" && Math.hypot(m.x - p.x, m.z - p.z) < range + 14) _rivals.push(m.x, m.z);
  if (!gunsOnly || countType(p, "weapon") === 0) {
    for (const c of M.chests) {
      if (c.opened || b.ignore.has(c)) continue;
      const dx = c.x - p.x, dz = c.z - p.z;
      if (Math.abs(dx) > range || Math.abs(dz) > range) continue;
      const d = Math.hypot(dx, dz);
      if (d > range || c.y - p.y > 2.4 || (p.y - c.y > 2.4 && d < 6)) continue;
      if (c._upper === undefined) { const B = buildingAt(M.W, c.x, c.z); c._upper = !!(B && c.y > B.y + 2); c._bld = B; }
      if (c._upper && (Math.abs(c.y - p.y) > 1.5 || buildingAt(M.W, p.x, p.z) !== c._bld)) continue; // upper floors only when already up there
      const v = 45 / (d + 8) * (b.goal && b.goal.target === c ? 1.4 : 1) * contested(c.x, c.z, d);
      if (v > bv) { bv = v; best = { kind: "chest", x: c.x, z: c.z, y: c.y, target: c }; }
    }
  }
  if (!gunsOnly) {
    for (const l of M.llamas) {
      if (l.opened || b.ignore.has(l)) continue;
      const d = Math.hypot(l.x - p.x, l.z - p.z);
      if (d > range * 1.6) continue;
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
  }
  for (const it of itemsNear(M, p.x, p.z, Math.min(range, 32), _items)) {
    if (it.gone || b.ignore.has(it) || Math.abs(it.y - p.y) > 2.2) continue;
    if (gunsOnly && it.type !== "weapon" && it.type !== "ammo") continue;
    if (M.t - (b.discard.get(it.id) ?? -1e9) < 90) continue; // just swapped that out: don't flip-flop
    if (it.y > p.y + 1.2) { const B = buildingAt(M.W, it.x, it.z); if (B && it.y > B.y + 2 && buildingAt(M.W, p.x, p.z) !== B) continue; }
    const lp = lootPlan(p, it);
    if (lp.v <= 0) continue;
    const d = Math.hypot(it.x - p.x, it.z - p.z);
    const v = lp.v / (d + 8) * (b.goal && b.goal.target === it ? 1.4 : 1) * contested(it.x, it.z, d);
    if (v > bv) { bv = v; best = { kind: "item", x: it.x, z: it.z, y: it.y, target: it }; }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// navigation: cheap waypoint routing through building doorways, props from the world grid
function propsNear(W, x, z, r) {
  _props.length = 0; _pseen.clear();
  const G = W._propGrid;
  if (!G) { for (const q of W.props) if (!q.destroyed && Math.abs(q.x - x) < r && Math.abs(q.z - z) < r) _props.push(q); return _props; }
  const x0 = Math.floor((x - r) / 16), x1 = Math.floor((x + r) / 16), z0 = Math.floor((z - r) / 16), z1 = Math.floor((z + r) / 16);
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
    const arr = G.get((cx + 2048) * 4096 + (cz + 2048));
    if (arr) for (const q of arr) if (!q.destroyed && !_pseen.has(q)) { _pseen.add(q); _props.push(q); }
  }
  return _props;
}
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
  if (M.over) { if (M.winner === p && !p.emote && p.st === "ground") inp.emote = "default_dance"; inp.yaw = p.yaw; inp.pitch = p.pitch; return; }
  if (Math.abs(wrapPi(p.yaw - b.vy)) > 1e-4) { b.vy = p.yaw; b.vp = p.pitch; } // someone else moved the view (landing, tests)
  // what did our last build click make?
  if (p.lastBuildKey !== b.lastPlaced) {
    b.lastPlaced = p.lastBuildKey;
    const B = M.W.builds.get(p.lastBuildKey);
    if (B && b.pendTag === "box") b.box.push(B);
    else if (B && b.pendTag === "cover" && B.piece === "wall") { b.coverB = B; b.coverT = M.t; }
  }
  // building sequence has priority
  if (b.buildQ.length) { doBuild(M, p, b, inp, dt); return; }
  if (p.buildMode) inp.build = "exit";
  if (b.editQ > 0) { doEdit(M, p, b, inp); return; }
  if (b.breakB) { if (doBreak(M, p, b, inp, dt)) return; }
  switch (b.mode) {
    case "fight": fightAct(M, p, b, inp, dt); break;
    case "heal": doHeal(M, p, b, inp, dt); break;
    case "harvest": doHarvest(M, p, b, inp, dt); break;
    case "loot": doLoot(M, p, b, inp, dt); break;
    case "camp": doCamp(M, p, b, inp, dt); break;
    case "move": if (b.goal) moveTo(M, p, b, inp, dt, b.goal.kind !== "hunt" && b.goal.kind !== "camp"); else lookAround(M, p, b, inp, dt); break;
    default: lookAround(M, p, b, inp, dt); break;
  }
}

// world-space wish direction -> the input's local stick (movement is relative to the view yaw)
function setMove(inp, yaw, wx, wz) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  inp.mz = clamp(wx * fx + wz * fz, -1, 1); inp.mx = clamp(wx * rx + wz * rz, -1, 1);
}
// rate-limited "mouse": fast exponential approach near the target, capped turn speed on big flicks
function turnView(b, yaw, pitch, rate, dt) {
  const dy = wrapPi(yaw - b.vy), mx = rate * dt, k = Math.min(1, dt * 26);
  b.vy = wrapPi(b.vy + clamp(dy * k, -mx, mx));
  b.vp = clamp(b.vp + clamp((pitch - b.vp) * k, -mx, mx), -1.4, 1.4);
  b.turning = Math.abs(dy) > 0.12;
}
function lookAround(M, p, b, inp, dt) {
  const now = M.t;
  if (now < b.lookT) turnView(b, b.lookYaw, 0, 8, dt);
  else {
    if (now > b.scanT) { b.scanT = now + 1 + b.rng() * 1.8; b.scanYaw = b.vy + (b.rng() - 0.5) * 2.4; }
    turnView(b, b.scanYaw, -0.04, 2.6, dt);
  }
  inp.yaw = b.vy; inp.pitch = b.vp;
}

function doBuild(M, p, b, inp, dt) {
  b.buildT -= dt;
  inp.yaw = b.vy; inp.pitch = b.vp;
  if (b.buildT > 0) return;
  const [piece, yaw, pitch, tag] = b.buildQ.shift();
  b.vy = wrapPi(yaw); b.vp = pitch || 0;
  inp.yaw = b.vy; inp.pitch = b.vp; inp.build = piece; inp.fire = true;
  b.pendTag = tag || null;
  b.buildT = b.diff.bgap * (0.7 + b.rng() * 0.6);
}
// press edit on a wall (each press cycles Solid -> Door -> Window -> Arch)
function doEdit(M, p, b, inp) {
  const B = b.editB;
  if (!B || B.hp <= 0 || Math.hypot(B.x - p.x, B.z - p.z) > 5) { b.editQ = 0; b.editB = null; inp.yaw = b.vy; inp.pitch = b.vp; return; }
  const ey = eyeY(p), ty = B.y + 1.7;
  b.vy = yawTo(B.x - p.x, B.z - p.z); b.vp = Math.atan2(ty - ey, Math.hypot(B.x - p.x, B.z - p.z));
  inp.yaw = b.vy; inp.pitch = b.vp; inp.edit = true;
  b.editQ--;
}
// pickaxe through someone else's build that blocks the path
function doBreak(M, p, b, inp, dt) {
  const B = b.breakB, now = M.t;
  const d = B ? Math.hypot(B.x - p.x, B.z - p.z) : 99;
  if (!B || B.hp <= 0 || now > b.breakT || d > 4.5) { b.breakB = null; b.breakGun = false; return false; }
  if (now > b.breakChk) {
    // not getting anywhere with the pickaxe: shoot it, else give up on this route
    b.breakChk = now + 1.6;
    if (B.hp >= b.breakHp) {
      if (!b.breakGun && bestGunSlot(p, 5) >= 0) b.breakGun = true;
      else {
        b.breakB = null; b.breakGun = false;
        if (b.goal && b.goal.target) b.ignore.add(b.goal.target);
        if (b.harvest) { b.ignore.add(b.harvest); b.harvest = null; }
        if (b.goal && b.goal.kind === "camp") b.camp = null;
        b.goal = null; b.path = []; b.thinkT = 0; return false;
      }
    }
    b.breakHp = B.hp;
  }
  const s = b.breakGun ? bestGunSlot(p, 5) : 0;
  if (s >= 0 && p.slot !== s) { inp.slot = s; inp.yaw = b.vy; inp.pitch = b.vp; return true; }
  // aim at a solid part: above a door / window / arch, the middle of a plain wall
  // (on slopes a wall's base can sit below our feet: keep the aim point above the ground we stand on)
  const ey = eyeY(p), ty = B.piece === "wall" ? (B.editMode ? B.y + 3.1 : clamp(p.y + 0.8, B.y + 1.6, B.y + 3.3)) : B.piece === "floor" ? B.y + 0.1 : Math.max(B.y + 1.0, p.y + 0.6);
  turnView(b, yawTo(B.x - p.x, B.z - p.z), Math.atan2(ty - ey, Math.max(0.5, d)), 14, dt);
  inp.yaw = b.vy; inp.pitch = b.vp;
  if (d > 2.2) inp.mz = 1;
  inp.fire = b.breakGun ? !p.trig : true;
  return true;
}

function aimH(q, b) {
  const h = bodyH(q);
  return b.headAim ? h - 0.2 : h * 0.52;
}
// the virtual mouse: aims at (tx, ty, tz); target velocity (tvx, tvz) feeds the lagging strafe estimate
function aimUpdate(M, p, b, inp, dt, tx, ty, tz, tvx, tvz, w) {
  const D = b.diff;
  const ex = p.x, ey = eyeY(p), ez = p.z;
  const k = 1 - Math.exp(-dt / D.velT);
  b.evx += (tvx - b.evx) * k; b.evz += (tvz - b.evz) * k;
  const ax = tx - (tvx - b.evx) * D.lag, az = tz - (tvz - b.evz) * D.lag;
  const hd = Math.hypot(ax - ex, az - ez) || 0.01;
  const wantY = yawTo(ax - ex, az - ez), wantP = Math.atan2(ty - ey, hd);
  const s = Math.exp(-dt * D.settle);
  b.errY *= s; b.errP *= s;
  // tremor: an Ornstein-Uhlenbeck wobble, worse while moving and against fast targets
  const sig = D.jit * (1 + Math.hypot(tvx, tvz) * 0.06) * (p.speed > 1 ? 1.25 : 1) * (p.ads ? 0.85 : 1);
  const th = 7, kk = Math.sqrt(2 * th * dt) * sig;
  b.jy += -b.jy * th * dt + gauss(b.rng) * kk;
  b.jp += -b.jp * th * dt + gauss(b.rng) * kk * 0.6;
  // weapon kick, like a player's aim recoil, partly pulled back down
  if (p.lastShotT > b.shotSeen) {
    b.shotSeen = p.lastShotT;
    if (w) { b.recP = Math.min(0.1, b.recP + w.rec * (p.ads ? 0.33 : 0.55) * (1 - D.rec)); b.recY += (b.rng() - 0.5) * w.rec * 0.4 * (1 - D.rec); }
  }
  const rd = Math.exp(-dt * 8); b.recP *= rd; b.recY *= rd;
  const dY = wantY + b.errY + b.jy + b.recY, dP = wantP + b.errP + b.jp + b.recP;
  // follow the target's motion (feed-forward), then close the remaining gap like a mouse hand would
  if (b.prevDY != null && !b.turning) { const ff = wrapPi(dY - b.prevDY); if (Math.abs(ff) < 0.15) { b.vy = wrapPi(b.vy + ff); b.vp += clamp(dP - b.prevDP, -0.15, 0.15); } }
  b.prevDY = dY; b.prevDP = dP;
  turnView(b, dY, dP, D.turn, dt);
  inp.yaw = b.vy; inp.pitch = b.vp;
  // how far the crosshair is off the real target (what a player sees on screen)
  const thd = Math.hypot(tx - ex, tz - ez) || 0.01;
  b.aimErr = Math.hypot(wrapPi(b.vy - yawTo(tx - ex, tz - ez)), b.vp - Math.atan2(ty - ey, thd));
}

function fightAct(M, p, b, inp, dt) {
  const q = b.enemy, m = b.em, D = b.diff, now = M.t;
  if (!q || !m || q.st === "dead") { b.mode = "move"; b.enemy = null; b.em = null; lookAround(M, p, b, inp, dt); return; }
  const vis = m.vis;
  let tx, ty, tz, tvx = 0, tvz = 0;
  if (now > b.headT) { b.headT = now + 0.6 + b.rng() * 0.8; b.headAim = b.rng() < D.head; }
  if (vis) { tx = q.x; tz = q.z; ty = q.y + aimH(q, b); tvx = q.vx; tvz = q.vz; }
  else if (m.t >= m.ht) { const a = Math.min(0.6, now - m.t); tx = m.x + m.vx * a; tz = m.z + m.vz * a; ty = m.y + 1.25; }
  else { tx = m.hx; tz = m.hz; ty = m.y + 1.25; }
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 0.01;
  const ux = dx / d, uz = dz / d;
  const it = curSlotItem(p), w = it && it.type === "weapon" ? WEAPONS[it.id] : null;
  manageWeapon(M, p, b, inp, d, vis, it, w);
  // breach: shoot / pick the build they hide behind instead of them
  let shootBuild = null;
  if (b.tac === "breach" && !vis && m.blk && m.blk.hp > 0) {
    shootBuild = m.blk;
    tx = m.blk.x; tz = m.blk.z; ty = m.blk.y + (m.blk.piece === "wall" ? 1.4 : 0.6); tvx = 0; tvz = 0;
  }
  // ramp rushing / running away: the view goes where we're going, not on them
  const aiming = now >= b.noticeT && b.tac !== "ramp" && !(b.tac === "retreat" && !(vis && d < 20));
  if (aiming) aimUpdate(M, p, b, inp, dt, tx, ty, tz, tvx, tvz, w);
  else { inp.yaw = b.vy; inp.pitch = b.vp; b.prevDY = null; }
  fightMove(M, p, b, inp, dt, d, ux, uz, vis, w, m);
  if (aiming) fireControl(M, p, b, inp, d, vis, it, w, shootBuild);
  if (b.tac !== "hunt") stuckCheck(M, p, b, inp, dt, true);
}

function manageWeapon(M, p, b, inp, d, vis, it, w) {
  const now = M.t;
  if (b.tac === "brawl") { if (p.slot !== 0) inp.slot = 0; return; }
  if (now < b.swapT) return;
  const reloading = p.act && p.act.kind === "reload";
  const want = bestGunSlot(p, d);
  if (want < 0) return;
  if (want === p.slot) {
    // reload when there's nothing to shoot at
    if (w && !vis && !reloading && it.mag < w.mag * 0.6 && p.ammo[w.ammo] > 0 && !p.act) inp.reload = true;
    return;
  }
  const cur = w && hasAmmo(p, it) ? gunValue(p, it, d) : -1e9;
  const nv = gunValue(p, p.slots[want], d);
  const swapToShoot = w && it.mag <= 0 && p.slots[want].mag > 0 && vis && d < 35 && b.diffName !== "easy";
  if (nv > cur + 8 || swapToShoot || !w) { inp.slot = want; b.swapT = now + 0.4 + b.rng() * 0.3; b.burstEnd = 0; }
}

function fightMove(M, p, b, inp, dt, d, ux, uz, vis, w, m) {
  const D = b.diff, now = M.t, tac = b.tac;
  const [lo, hi] = w ? IDEAL[w.cls] : [0, 2];
  const px = -uz, pz = ux; // strafe axis
  let fwd = 0, side = 0;
  if (now > b.strafeT) {
    b.strafeT = now + (0.25 + b.rng() * 0.6) * (1.6 - D.strafe * 0.6);
    if (b.rng() < 0.7) b.strafe = -b.strafe;
    const canPlant = vis && w && w.cls !== "Shotgun" && d > 16 && tac !== "push";
    b.planted = canPlant && b.rng() < D.plant * (d > 45 ? 1 : 0.65);
    if (b.planted) b.strafeT = now + 0.45 + b.rng() * 0.75;
    b.crouchRoll = b.rng() < D.crouch;
  }
  if (tac === "brawl") { fwd = d > 1.6 ? 1 : 0; side = b.strafe * 0.4; inp.sprint = d > 4; }
  else if (tac === "retreat") {
    if (vis && d < 20) { fwd = -1; side = b.strafe * 0.6; }
    else {
      // turn and run, breaking line of sight
      const ay = yawTo(-ux, -uz) + b.strafe * 0.35;
      turnView(b, ay, 0, 10, dt); inp.yaw = b.vy; inp.pitch = b.vp;
      setMove(inp, b.vy, -Math.sin(ay), -Math.cos(ay)); inp.sprint = true;
      return;
    }
  } else if (tac === "hunt") {
    if (b.goal && b.goal.kind === "hunt") {
      const keepAim = inp.yaw, keepP = inp.pitch;
      moveTo(M, p, b, inp, dt, d > 30);
      inp.yaw = keepAim; inp.pitch = keepP; b.vy = keepAim; b.vp = keepP; // keep pre-aiming where they were
      const gx = b.path.length ? b.path[0][0] - p.x : 0, gz = b.path.length ? b.path[0][1] - p.z : 0, gl = Math.hypot(gx, gz);
      if (gl > 0.6) setMove(inp, b.vy, gx / gl, gz / gl);
      inp.sprint = false;
      if (d < 22 && b.diffName !== "easy") inp.crouch = p.speed < 4.5;
      return;
    }
    fwd = 1;
  } else if (tac === "hold") {
    if (b.crouchRoll || b.diffName === "hard") inp.crouch = true;
    side = now % 4 < 0.5 ? b.strafe * 0.5 : 0;
  } else if (tac === "angle") {
    fwd = d > hi ? 0.5 : d < lo ? -0.4 : 0.1; side = b.angleDir;
    if (now - b.tacT > 2.5) { b.tac = "hold"; }
  } else if (tac === "breach") {
    const bd = m.blk ? Math.hypot(m.blk.x - p.x, m.blk.z - p.z) : d;
    fwd = bd > 7 ? 1 : bd < 3.5 ? -0.5 : 0; side = b.strafe * 0.5; inp.sprint = bd > 15;
  } else if (tac === "push") {
    fwd = d > 3 ? 1 : 0; side = b.strafe * (d < 8 ? 0.9 : 0.5);
    inp.sprint = !vis && d > 10 || d > 22;
  } else if (tac === "ramp") { rampMove(M, p, b, inp, dt); return; }
  else if (tac === "turtle") {
    const bx = b.boxX - p.x, bz = b.boxZ - p.z, bl = Math.hypot(bx, bz);
    if (bl > 0.6) setMove(inp, b.vy, bx / bl, bz / bl);
    if (b.diff.edit > 0) editPeek(M, p, b, m, d);
    if (vis || b.peekB) inp.crouch = false; else inp.crouch = b.crouchRoll;
    return;
  } else if (tac === "peek") {
    if (peekMove(M, p, b, inp, dt, m, d, ux, uz)) return;
    side = b.strafe;
  } else {
    // engage: hold the weapon's range band, strafing; stop and shoot (crouched for the better ones) at range
    if (d > hi) fwd = 1; else if (d < lo) fwd = -1;
    if (b.planted) { if (d < hi + 15) fwd = 0; } else side = b.strafe * (0.55 + 0.45 * D.strafe);
    if (b.coverB && b.coverB.hp > 0 && D.peek > 0) { if (coverPeek(M, p, b, inp, d, ux, uz, vis)) return; }
    inp.sprint = fwd > 0 && d > hi + 25 && !vis;
  }
  setMove(inp, b.vy, ux * fwd + px * side, uz * fwd + pz * side);
  if (b.planted && p.speed < 2.5 && b.crouchRoll) inp.crouch = true;
  // jumps: mostly in close fights and when caught in the open
  if (now > b.jumpT) {
    b.jumpT = now + 0.9 + b.rng() * 2.6;
    const pj = D.jump * (d < 14 ? 2.2 : 1) * (now - p.lastDmgT < 1 ? 1.5 : 1);
    if (!b.planted && b.rng() < pj && tac !== "hold") inp.jump = true;
  }
}
// fighting around a lone wall we put up: step out past its edge to shoot, back behind it to reload / recover
function coverPeek(M, p, b, inp, d, ux, uz, vis) {
  const c = b.coverB, now = M.t;
  const cx = c.x - p.x, cz = c.z - p.z, cd = Math.hypot(cx, cz);
  if (cd > 6 || (cx * ux + cz * uz) < 0.4 || d < 8) return false; // not between us any more
  const px = -uz, pz = ux;
  const lat = -(cx * px + cz * pz); // our sideways offset from the wall centre
  if (now > b.peekT) {
    b.peekOut = !b.peekOut;
    b.peekT = now + (b.peekOut ? 0.8 + b.rng() * 0.9 : 0.45 + b.rng() * 0.8);
    if (b.peekOut && Math.abs(lat) < 0.5) b.strafe = b.rng() < 0.5 ? 1 : -1; else if (b.peekOut) b.strafe = Math.sign(lat);
  }
  const want = b.peekOut ? b.strafe * 3.1 : 0;
  let side = clamp((want - lat) * 1.6, -1, 1);
  if (Math.abs(want - lat) < 0.3) side = 0;
  const back = cx * ux + cz * uz; // keep ~1.8 m behind it
  const fwd = clamp((back - 1.8) * 0.8, -1, 1);
  setMove(inp, b.vy, ux * fwd + px * side, uz * fwd + pz * side);
  const it = curSlotItem(p);
  if (!b.peekOut && it && it.type === "weapon" && it.mag < WEAPONS[it.id].mag * 0.7 && !p.act) inp.reload = true;
  if (b.peekOut && p.speed < 2.5 && b.crouchRoll) inp.crouch = true;
  return true;
}
// our own build blocks the shot: edit a window into it (boxed) or side-step around it
function peekMove(M, p, b, inp, dt, m, d, ux, uz) {
  return b.diff.edit > 0 && editPeek(M, p, b, m, d);
}
function editPeek(M, p, b, m, d) {
  const now = M.t, D = b.diff;
  const [kx, kz] = known(m);
  let B = b.peekB && b.peekB.hp > 0 ? b.peekB : null;
  if (!B) {
    // the wall of ours that faces them
    const ux = kx - p.x, uz = kz - p.z, l = Math.hypot(ux, uz) || 1;
    let bv = 0.5;
    const cands = m.blk ? b.box.concat([m.blk]) : b.box;
    for (const w of cands) {
      if (!w || w.hp <= 0 || w.piece !== "wall" || w.ownerId !== p.id) continue;
      const wx = w.x - p.x, wz = w.z - p.z, wl = Math.hypot(wx, wz) || 1;
      if (wl > 4.6) continue;
      const v = (wx * ux + wz * uz) / (wl * l);
      if (v > bv) { bv = v; B = w; }
    }
    if (!B) return false;
    b.peekB = B; b.peekEnd = 0;
  }
  if (Math.hypot(B.x - p.x, B.z - p.z) > 4.8) { b.peekB = null; return false; }
  if (b.editQ > 0 || now < b.swapT) return true;
  const mode = B.editMode || 0;
  if (mode === 0 && now > b.peekEnd && p.hp + p.shield > D.retreat && chance(b, "editpeek", D.edit, 1.5, now)) {
    b.editB = B; b.editQ = 2; b.peekEnd = now + 1.1 + b.rng() * 1.2; // open a window, shoot through it
  } else if (mode !== 0 && now > b.peekEnd) {
    b.editB = B; b.editQ = 4 - mode; b.peekEnd = now + 0.5 + b.rng() * (1.6 - D.edit); // close it back up
  }
  return true;
}
// ramp rush: chain ramps toward the target, placing the next one near the top of the current
function rampMove(M, p, b, inp, dt) {
  const now = M.t, yaw = b.rampYaw;
  turnView(b, yaw, -0.05, 14, dt); inp.yaw = b.vy; inp.pitch = b.vp;
  inp.mz = 1;
  if (now < b.rampNext || !p.onGround || Math.abs(wrapPi(b.vy - yaw)) > 0.05) return;
  const slot = computeBuildSlot({ x: p.x, y: p.y, z: p.z, yaw, pitch: 0 }, "ramp", 0);
  if ((b.rampN === 0 || (p.y > b.rampY + 2.4 && slot.gy > b.rampGy)) && !M.W.builds.has(slot.key) && matsOf(p) >= 10) {
    inp.build = "ramp"; inp.fire = true; b.pendTag = "ramp";
    b.rampN++; b.rampY = slot.y; b.rampGy = slot.gy; b.rampNext = now + 0.25;
  }
  if (b.rampN >= 3 && p.y > b.rampY + 2) b.tac = "engage";
}

function fireControl(M, p, b, inp, d, vis, it, w, shootBuild) {
  const D = b.diff, now = M.t;
  if (!w) { if (vis && d < 2.7 && b.aimErr < 0.4 && it && it.type === "pickaxe") inp.fire = true; return; }
  if (p.act && p.act.kind === "reload" && w.cls !== "Shotgun") return;
  if (it.mag <= 0) return; // the sim reloads on its own
  const tgtVis = vis || !!shootBuild;
  inp.ads = tgtVis && (w.cls === "Sniper" || (w.cls !== "Shotgun" && (b.planted || d > 28 || w.cls === "Explosive")));
  if (!tgtVis || now < b.fireOkT || b.turning) return;
  if (w.cls === "Shotgun" && d > 24) return;
  if (w.cls === "Explosive" && d < 9 && !shootBuild) return;
  if (w.cls !== "Sniper" && d > w.r1 * 1.1) return;
  // is the crosshair on them? (target size + some slack for sloppier players)
  const size = Math.atan2(shootBuild ? 1.4 : 0.4, d) + (w.pellets > 1 ? p.bloom * 0.5 : 0);
  if (b.aimErr > size * D.tol + 0.004) return;
  if (w.cls === "Sniper" && b.aimErr > size * 0.9) return;
  if (now < b.pauseT) return;
  // nothing of ours / theirs in the way that would just eat the bullets
  if (!shootBuild && now > b.clearT) {
    b.clearT = now + 0.12;
    const f = aimDir(b.vy, b.vp);
    const h = raycastWorld(M.W, p.x, eyeY(p), p.z, f[0], f[1], f[2], Math.min(d + 1, 150), { onlyBuilds: true });
    b.blocked = !!(h && h.dist < d - 0.9);
  }
  if (b.blocked && !shootBuild) return;
  // rhythm: taps for first-shot accuracy at range, bursts at mid range, spray up close
  if (w.fsa && w.pellets === 1 && !w.auto && w.cls !== "Sniper" || w.fsa && w.auto && d > 45 && b.planted) {
    if (w.auto && now - p.lastShotT < 0.31) return;
    inp.fire = w.auto ? true : !p.trig;
    if (w.auto && p.trig) inp.fire = false; // one tap
    return;
  }
  if (w.auto) {
    if (!b.burstEnd) b.burstEnd = now + (d < 14 ? 0.7 + b.rng() * 0.9 : d < 40 ? 0.3 + b.rng() * 0.5 : 0.18 + b.rng() * 0.25);
    if (now > b.burstEnd) { b.burstEnd = 0; b.pauseT = now + (d < 14 ? 0.08 : 0.14) + b.rng() * (b.diffName === "easy" ? 0.45 : 0.22); return; }
    inp.fire = true;
  } else inp.fire = !p.trig;
}

function doHeal(M, p, b, inp, dt) {
  const s = b.healSlot;
  const it = s >= 0 ? p.slots[s] : null;
  if (!it || it.type !== "heal") { b.mode = "move"; b.thinkT = 0; lookAround(M, p, b, inp, dt); return; }
  lookAround(M, p, b, inp, dt);
  if (b.tac === "turtle" && Math.hypot(b.boxX - p.x, b.boxZ - p.z) > 0.7) setMove(inp, b.vy, b.boxX - p.x, b.boxZ - p.z);
  if (p.slot !== s) { inp.slot = s; return; }
  if (b.diffName !== "easy" && p.speed < 2) inp.crouch = true;
  if (!p.act) {
    const h = pickHeal(p);
    if (h < 0) { b.mode = "move"; b.thinkT = 0; return; }
    if (h !== s) { b.healSlot = h; return; }
    inp.fire = !p.trig;
  }
}

function doHarvest(M, p, b, inp, dt) {
  const pr = b.harvest;
  if (!pr || pr.destroyed) { b.harvest = null; b.mode = "move"; b.thinkT = 0; return; }
  const d = Math.hypot(pr.x - p.x, pr.z - p.z);
  if (d > pr.r + 1.9) { moveTo(M, p, b, inp, dt, false); return; }
  if (p.slot !== 0) { inp.slot = 0; inp.yaw = b.vy; inp.pitch = b.vp; return; }
  // no progress (prop out of reach below/above, blocked swing): give up on it
  if (b.harvChkP !== pr || p.harvested !== b.harvChkV) { b.harvChkP = pr; b.harvChkV = p.harvested; b.harvChkT = M.t; }
  else if (M.t - b.harvChkT > 2.4) { b.ignore.add(pr); b.harvest = null; b.goal = null; b.mode = "move"; b.thinkT = 0; return; }
  const ex = p.x, ey = eyeY(p), ez = p.z;
  let tx = pr.x, ty = pr.y + Math.min(1.3, pr.h * 0.5), tz = pr.z;
  if (p.weakPoint && p.weakPoint.propId === pr.id) { tx = p.weakPoint.x; ty = p.weakPoint.y; tz = p.weakPoint.z; }
  turnView(b, yawTo(tx - ex, tz - ez), Math.atan2(ty - ey, Math.hypot(tx - ex, tz - ez)), 9, dt);
  inp.yaw = b.vy; inp.pitch = b.vp;
  if (!b.turning) inp.fire = true;
  stuckCheck(M, p, b, inp, dt, false);
}

function doLoot(M, p, b, inp, dt) {
  const g = b.goal;
  if (!g || !g.target) { b.mode = "move"; lookAround(M, p, b, inp, dt); return; }
  const T = g.target;
  if (T.opened || T.gone) { b.goal = null; b.mode = "move"; b.thinkT = 0; lookAround(M, p, b, inp, dt); return; }
  if (p.act && (p.act.kind === "chest" || p.act.kind === "llama" || p.act.kind === "drop")) { lookAround(M, p, b, inp, dt); return; }
  const d = Math.hypot(T.x - p.x, T.z - p.z);
  if (d < 2.1 && b.path.length <= 1 && Math.abs((T.y ?? p.y) - p.y) >= 2.2) { b.ignore.add(T); b.goal = null; b.thinkT = 0; return; } // wrong level
  if (d < (g.kind === "item" ? 1.6 : 2.1) && Math.abs((T.y ?? p.y) - p.y) < 2.2) {
    turnView(b, yawTo(T.x - p.x, T.z - p.z), -0.3, 9, dt);
    inp.yaw = b.vy; inp.pitch = b.vp;
    if (g.kind === "item" && (T.type === "weapon" || T.type === "heal")) {
      const lp = lootPlan(p, T);
      if (lp.v <= 0) { b.ignore.add(T); b.goal = null; b.thinkT = 0; return; }
      if (lp.slot >= 1) {
        if (p.slot !== lp.slot) { inp.slot = lp.slot; return; }
        if (p.slots[lp.slot]) b.discard.set(p.slots[lp.slot].id, M.t);
        // a free slot would take it: drop the junk first so the new item lands in its place
        if (p.slots.indexOf(null, 1) >= 0 && p.slots[lp.slot] && M.t > b.dropT) { inp.drop = true; b.dropT = M.t + 0.3; return; }
      }
    }
    if (g.kind === "item") inp.pick = T.uid; else inp.interact = true;
    b.lootTries++;
    if (b.lootTries > 40) { b.ignore.add(T); b.goal = null; b.lootTries = 0; b.thinkT = 0; }
    return;
  }
  b.lootTries = 0;
  moveTo(M, p, b, inp, dt, d > 8);
}

function doCamp(M, p, b, inp, dt) {
  const c = b.camp;
  if (!c) { b.mode = "move"; lookAround(M, p, b, inp, dt); return; }
  const d = Math.hypot(c.x - p.x, c.z - p.z);
  if (d > 2.5) { moveTo(M, p, b, inp, dt, d > 20); return; }
  if (!b.campBuilt) {
    b.campBuilt = true;
    if (b.diff.box > 0 && matsOf(p) >= 60 && boxOk(p) && b.rng() < b.diff.build) { queueBox(M, p, b, b.vy); b.tac = "turtle"; return; }
  }
  lookAround(M, p, b, inp, dt);
  if (b.diffName !== "easy" && chance(b, "campCrouch", 0.6, 8, M.t)) inp.crouch = true;
  const it = curSlotItem(p);
  if (p.slot === 0 || !it || it.type !== "weapon") { const s = bestGunSlot(p, 40); if (s >= 0 && s !== p.slot) inp.slot = s; }
  else if (it.mag < WEAPONS[it.id].mag && !p.act && p.ammo[WEAPONS[it.id].ammo] > 0) inp.reload = true;
}

function moveTo(M, p, b, inp, dt, sprint) {
  const now = M.t;
  if (!b.path.length && b.goal) b.path = [[b.goal.x, b.goal.z]];
  let wp = b.path[0];
  while (wp && b.path.length > 1 && Math.hypot(wp[0] - p.x, wp[1] - p.z) < 1.2) { b.path.shift(); wp = b.path[0]; b.lastWpD = null; }
  if (!wp) { lookAround(M, p, b, inp, dt); return; }
  const dx = wp[0] - p.x, dz = wp[1] - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.6 && b.path.length <= 1) { lookAround(M, p, b, inp, dt); return; }
  let my = yawTo(dx, dz);
  const detour = b.detourT > now;
  if (detour) my += b.detourA;
  else if (d > 10 && b.path.length <= 1) my += Math.sin(now * b.weaveW + b.weaveP) * 0.2; // natural curves, not laser lines
  // view: mostly where we're going, with glances around (and toward noises / hits)
  let vy = my;
  if (now < b.lookT) vy = b.lookYaw;
  else if (now < b.glanceT) vy = b.glanceYaw;
  else if (now > b.nextGlance && d > 6) {
    b.glanceYaw = my + (b.rng() < 0.5 ? -1 : 1) * (0.5 + b.rng() * 0.8);
    b.glanceT = now + 0.3 + b.rng() * 0.4; b.nextGlance = now + 3 + b.rng() * 6;
  }
  turnView(b, vy, -0.06, detour ? 14 : 8, dt);
  inp.yaw = b.vy; inp.pitch = b.vp;
  setMove(inp, b.vy, -Math.sin(my), -Math.cos(my));
  inp.sprint = (sprint || d > 25) && inp.mz > 0.4;
  if (now < b.crouchT) { inp.crouch = true; inp.sprint = false; }
  // downhill crouch-slide when sprinting across steep terrain (storm rotation & fast traversal)
  if (b.diffName !== "easy" && inp.sprint && d > 12 && p.onGround && !detour) {
    const fx = -Math.sin(my), fz = -Math.cos(my);
    const h0 = terrainH(M.W, p.x, p.z);
    const h1 = terrainH(M.W, p.x + fx * 2.5, p.z + fz * 2.5);
    if (p.sliding) { if (h0 - h1 > 0.16 && p.speed > 5.0) inp.crouch = true; }
    else if (p.speed >= 6.0 && p.slideCd <= 0 && h0 - h1 > 0.36) inp.crouch = true;
  }
  // the odd hop while running in the open
  if (inp.sprint && now > b.hopT) { b.hopT = now + 4 + b.rng() * 8; if (b.rng() < 0.35 && p.onGround) inp.jump = true; }
  // keep a gun out while travelling (pickaxe while harvesting is fine)
  if (p.slot === 0 && b.mode !== "harvest" && now > b.swapT) { const s = bestGunSlot(p, 40); if (s >= 0) { inp.slot = s; b.swapT = now + 0.5; } }
  stuckCheck(M, p, b, inp, dt, false);
}

function probe(M, p, yaw) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const h = raycastWorld(M.W, p.x, p.y + 0.9, p.z, fx, 0, fz, 7, { ignoreTerrain: true });
  return h ? h.dist : 7;
}
function stuckCheck(M, p, b, inp, dt, fighting) {
  const now = M.t;
  b.stuckT += dt;
  if (b.stuckT < 0.7) return;
  const moved = Math.hypot(p.x - b.lastX, p.z - b.lastZ);
  b.lastX = p.x; b.lastZ = p.z; b.stuckT = 0;
  let progress = 1;
  if (!fighting && b.path.length && b.detourT <= now) {
    const wp = b.path[0], dNow = Math.hypot(wp[0] - p.x, wp[1] - p.z);
    if (b.lastWp === wp && b.lastWpD != null) progress = b.lastWpD - dNow; // progress toward an unchanged waypoint
    b.lastWp = wp; b.lastWpD = dNow;
  }
  const wants = Math.abs(inp.mx) + Math.abs(inp.mz) > 0.3 && !inp.crouch;
  if (!wants || (moved > (fighting ? 0.35 : 0.6) && progress > 0.4)) { b.stuckN = Math.max(0, b.stuckN - 1); return; }
  b.stuckN++;
  if (b.stuckN >= 7 && b.goal && !fighting) { giveUpGoal(b); return; }
  // which way are we trying to go, and what's in the way?
  const fx = -Math.sin(inp.yaw), fz = -Math.cos(inp.yaw), rx = Math.cos(inp.yaw), rz = -Math.sin(inp.yaw);
  let wx = fx * inp.mz + rx * inp.mx, wz = fz * inp.mz + rz * inp.mx;
  const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
  const hb = raycastWorld(M.W, p.x, p.y + 1.0, p.z, wx, 0, wz, 2.6, { onlyBuilds: true });
  if (hb && hb.build) {
    const B = hb.build;
    if (B.piece === "wall" && B.ownerId === p.id && b.stuckN < 8) {
      // walls snap to grid storeys: on a slope a doorway can be too low to fit through (then pickaxe out)
      const mode = B.editMode || 0, room = B.y + (mode >= 2 ? 2.62 : 2.4) - p.y;
      if (room >= 1.35) {
        if (mode === 0 || mode === 2) { b.editB = B; b.editQ = 1; return; } // edit a door (or window -> arch) to walk out
        if (!fighting) {
          // line up with the doorway instead of grinding on its frame (crouch if it's a tight fit)
          const nx = B.rot % 2 === 0 ? 0 : (wx >= 0 ? 1 : -1), nz = B.rot % 2 === 0 ? (wz >= 0 ? 1 : -1) : 0;
          const ax = B.x - nx * 1.4, az = B.z - nz * 1.4;
          if (!b.path.length || Math.hypot(b.path[0][0] - ax, b.path[0][1] - az) > 0.3) b.path.unshift([ax, az], [B.x + nx * 1.4, B.z + nz * 1.4]);
          b.lastWp = null; b.lastWpD = null;
          if (room < 1.85) b.crouchT = now + 1.6;
          return;
        }
      }
    }
    // pickaxe through (not our own ramp: that's the way up, walk it)
    if (!fighting && !(B.piece === "ramp" && B.ownerId === p.id)) { b.breakB = B; b.breakT = now + 5; b.breakHp = B.hp; b.breakChk = now + 1.6; b.vy = yawTo(wx, wz); return; }
  }
  const my = Math.atan2(-wx, -wz);
  if (b.stuckN === 1 || b.stuckN === 3 || b.stuckN === 5) inp.jump = true; // hop / mantle
  if (b.stuckN >= 2) {
    const L = probe(M, p, my + 0.9), R = probe(M, p, my - 0.9);
    const side = Math.abs(L - R) < 0.5 ? (b.rng() < 0.5 ? 1 : -1) : L > R ? 1 : -1;
    b.detourA = side * (0.9 + b.rng() * 0.5) * (b.stuckN >= 4 ? 1.3 : 1);
    b.detourT = now + 0.8 + b.rng() * 0.6 + b.stuckN * 0.2;
  }
  if (b.stuckN >= 4 && matsOf(p) >= 10 && b.rng() < 0.4 && !fighting) { b.buildQ = [["ramp", my, 0]]; b.buildT = 0; } // build our way up and over
  if (b.stuckN >= 6 && b.goal) giveUpGoal(b);
}
function giveUpGoal(b) {
  if (b.goal.target) b.ignore.add(b.goal.target);
  if (b.goal.kind === "storm") b.stormGoal = null;
  if (b.goal.kind === "camp") b.camp = null;
  if (b.harvest) b.ignore.add(b.harvest);
  b.goal = null; b.path = []; b.stuckN = 0; b.thinkT = 0; b.harvest = null;
}
