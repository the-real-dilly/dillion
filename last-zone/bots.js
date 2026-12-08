// DILLION: LAST ZONE - bot contractors. Reads match state, writes p.inp (same input struct as a human),
// so bots run unchanged on a future server.
// Layout: updateBots -> (staggered) think() = perception + decisions, every tick act() = aim/fire/move.
// Expensive work (LOS rays, cover search, loot scans, route checks) only happens in think() or on timers.
import { clamp, wrapA, mulberry32 } from "./util.js";
import { WEAPONS, AMMO, DIFFICULTY, CALLSIGNS, ITEMS, GAS_STAGES, RESURGENCE_GAS } from "./data.js";
import { POIS, losClear, terrainH, boxesNear, buildingAt, SEA, groundAt, stairWaypoint } from "./world.js";
import { addPlayer, curWeapon, eyeY, itemsNear, armor, smokeBlocks, plateMax, isAlly, canBoard } from "./sim.js";

const CLS_VAL = { LMG: 54, "Assault rifle": 50, SMG: 46, DMR: 44, Shotgun: 40, Sniper: 34, Revolver: 24, Sidearm: 14 };
const IDEAL = { LMG: [14, 65], "Assault rifle": [12, 55], SMG: [4, 20], DMR: [28, 120], Shotgun: [2, 9], Sniper: [35, 160], Revolver: [6, 28], Sidearm: [5, 22] };
const SHORT = { SMG: 1, Shotgun: 1, Sidearm: 1, Revolver: 1 };
const D2R = Math.PI / 180;
export const wScore = (w) => (w ? (CLS_VAL[WEAPONS[w.id].cls] || 20) + w.r * 7 : -1);

// personalities: small per-bot biases so 50 bots don't play identically
const PERS = {
  aggressive: { agg: 0.9, caut: 0.3, rangeMul: 0.8, greed: 0.8, rotEarly: 1.05, retreatHp: 60, third: 0.85, pref: { SMG: 9, Shotgun: 8 } },
  cautious: { agg: 0.25, caut: 0.95, rangeMul: 1.15, greed: 1.0, rotEarly: 1.6, retreatHp: 125, third: 0.15, pref: { "Assault rifle": 5, DMR: 5 } },
  sniper: { agg: 0.3, caut: 0.75, rangeMul: 1.35, greed: 1.0, rotEarly: 1.45, retreatHp: 105, third: 0.3, pref: { Sniper: 18, DMR: 15 } },
  looter: { agg: 0.45, caut: 0.6, rangeMul: 1.0, greed: 1.6, rotEarly: 1.2, retreatHp: 95, third: 0.35, pref: {} },
  balanced: { agg: 0.55, caut: 0.6, rangeMul: 1.0, greed: 1.1, rotEarly: 1.3, retreatHp: 90, third: 0.5, pref: { "Assault rifle": 4 } }
};
const PERS_W = [["aggressive", 22], ["cautious", 20], ["sniper", 14], ["looter", 18], ["balanced", 26]];
const gauss = (r) => (r() + r() + r() - 1.5) / 1.5;

export function initBots(M, n, diffName) {
  const r = mulberry32(M.seed ^ 0xb075), names = CALLSIGNS.slice();
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  const P = M.plane;
  const weights = POIS.map((p) => [p, p.w]);
  const human = M.players.find((q) => q.human);
  const squadPois = new Map();
  for (let i = 0; i < n; i++) {
    const isHumanSquad = M.squads && human && i < 2;
    const team = isHumanSquad ? human.team : (M.squads ? 10 + Math.floor((i - 2) / 3) : null);
    const nm = isHumanSquad ? (i === 0 ? "Brine-2" : "Gherkin-3") : (names[i % names.length] + (i >= names.length ? "-" + (i + 1) : ""));
    const p = addPlayer(M, nm, { bot: true, col: i, team });
    let poi = squadPois.get(team);
    if (!poi) { poi = r.weighted(weights); if (team != null) squadPois.set(team, poi); }
    const spots = M.W.loot.filter((s) => Math.hypot(s.x - poi.x, s.z - poi.z) < poi.r);
    const sp = spots.length && r() < 0.8 ? r.pick(spots) : { x: poi.x + (r() - 0.5) * poi.r, z: poi.z + (r() - 0.5) * poi.r };
    const tx = sp.x + (r() - 0.5) * 6, tz = sp.z + (r() - 0.5) * 6;
    const sStar = (tx - P.ax) * P.dx + (tz - P.az) * P.dz;
    p.ai = { poi, tx, tz, jumpS: clamp(sStar - 120 - r() * 160, 160, P.eject - 10), mode: "drop", think: r() * 0.3, goal: null, enemy: null, seenT: -99, react: 0, aimY: 0, aimP: 0, errY: 0, errP: 0, trackT: 0,
      burst: 0, burstCd: 0, strafe: r() < 0.5 ? 1 : -1, strafeT: 0, crouchT: 0, stuckT: 0, lastX: 0, lastZ: 0, detT: 0, detA: 0, wanderT: 0, inv: null, itemId: 0, crate: null, coverT: 0, grenT: 5 + r() * 10, rng: mulberry32(M.seed + i * 977), stuckN: 0, diff: DIFFICULTY[diffName] || DIFFICULTY.normal, heardT: -99, semi: false, lookY: 0, squadAlly: isHumanSquad, pitOt: false };
  }
}

// lazily add the v2 brain state (also covers bots made elsewhere: test API spawnBots, the Pit rival)
function ensure(M, p, b) {
  if (b.v2) return;
  b.v2 = true;
  b.diff = Object.assign({}, DIFFICULTY.normal, b.diff || {});
  const r = b.rng || (b.rng = mulberry32(M.seed + p.id * 977));
  const kind = r.weighted(PERS_W), P = PERS[kind], j = () => (r() - 0.5) * 0.2;
  b.pers = { kind, agg: clamp(P.agg + j(), 0, 1), caut: clamp(P.caut + j(), 0, 1), rangeMul: P.rangeMul * (1 + j() * 0.5), greed: P.greed * (1 + j()), rotEarly: P.rotEarly * (1 + j()), retreatHp: P.retreatHp * (0.85 + r() * 0.3) * (0.7 + b.diff.heal * 0.7), third: P.third, pref: P.pref };
  Object.assign(b, { vY: 0, vP: 0, vis: false, losT: 0, tac: "strafe", tacT: 0, cover: null, coverRT: 0, mem: null, hsAim: false, rc: b.diff.rcomp, burstLen: 0, shotN0: 0, swapCd: 0, wantSlot: null,
    hideT: 0, peekT: 0, peeking: false, glanceT: 2 + r() * 4, glanceE: 0, glanceA: 0, wp: null, wpT: 0, wpG: null, threats: 0, heardD: 1e9, heardK: null, lootT: 0, lootG: null, smokeT: 0,
    holdT: 0, lostT: 0, ideal: [10, 50], veh: null, vehT: 0, vehStuck: 0, crawl: null, thirdT: 0, flinchT: -99, revSmoke: -99, pitOt: false, pingGoal: null, pingSkipT: -99, chopperTgt: false, chBurst: 0, chShotN: 0 });
  if (b.lookY == null) b.lookY = 0;
}

const _it = [], _bx = [], _cand = [];
export function updateBots(M, dt) {
  const claims = M.claims || (M.claims = new Map());
  const human = M.players.find((q) => q.human);
  for (const p of M.players) {
    if (!p.bot || p.st === "dead") continue;
    const b = p.ai, inp = p.inp;
    if (!b) continue;
    ensure(M, p, b);
    if (p.st === "down") { downedAct(M, p, b, inp, dt); continue; }
    if (p.st === "zip") { inp.fire = false; inp.mx = 0; inp.mz = 0; inp.jump = false; inp.plateHold = false; continue; }
    if (p.st === "pit") {
      if (M.pit && M.pit.countdown <= 0) {
        const tgt = M.players.find((q) => q.id === M.pit.humanId);
        if (tgt && tgt.st === "pit") {
          b.pitOt = !!(M.pit && M.pit.ot);
          b.think -= dt;
          if (b.think <= 0 || b.enemy !== tgt) {
            b.think = 0.25; const vis = canSee(M, p, tgt);
            if (b.enemy !== tgt) acquire(M, p, b, tgt, true);
            b.enemy = tgt; b.vis = vis; if (vis) { b.seenT = M.t; remember(M, b, tgt); } else if (!b.mem) remember(M, b, tgt);
            b.mode = "fight"; b.threats = vis ? 1 : 0; fightPlan(M, p, b);
          }
          act(M, p, b, inp, dt);
        }
      }
      continue;
    }
    b.pitOt = false;
    if (p.st === "plane") {
      inp.yaw = Math.atan2(-M.plane.dx, -M.plane.dz);
      if (b.squadAlly && human) {
        if (human.st !== "plane") { inp.jump = true; b.tx = human.x + (b.rng() - 0.5) * 18; b.tz = human.z + (b.rng() - 0.5) * 18; }
      } else if (M.plane.s >= b.jumpS) inp.jump = true;
      continue;
    }
    if (p.st === "fall" || p.st === "chute") {
      if (b.squadAlly && human && human.st !== "dead" && human.st !== "plane") { b.tx = human.x + (p.id % 2 ? 12 : -12); b.tz = human.z + 10; }
      else if (M.gas && p.chuteT < 0.2 && Math.hypot(b.tx - M.gas.cx, b.tz - M.gas.cz) > M.gas.r * 0.85) { b.tx = p.x; b.tz = p.z; }
      dropSteer(M, p, b, inp); continue;
    }
    if (p.st === "veh") { if (p.seat > 0) gunnerAct(M, p, b, inp, dt, human); else driveAct(M, p, b, inp, dt); continue; }
    b.think -= dt;
    if (b.think <= 0) { b.think = b.diff.think * (0.8 + b.rng() * 0.4); think(M, p, b, claims, human); }
    act(M, p, b, inp, dt);
  }
}

function dropSteer(M, p, b, inp) {
  const dx = b.tx - p.x, dz = b.tz - p.z, d = Math.hypot(dx, dz);
  inp.yaw = Math.atan2(-dx, -dz); inp.pitch = -0.6; inp.mx = 0; inp.plateHold = false;
  const agl = p.y - Math.max(terrainH(M.W, p.x, p.z), SEA);
  if (p.st === "fall") { inp.mz = d > agl * 0.25 ? 1 : 0; inp.sprint = d < agl * 0.5; }
  else inp.mz = d > 12 ? 1 : d > 4 ? 0 : -1;
}
// downed (Trios): crawl to the nearest standing teammate, else away from whoever dropped us
function downedAct(M, p, b, inp, dt) {
  inp.fire = false; inp.ads = false; inp.mx = 0; inp.mz = 0; inp.plateHold = false;
  b.think -= dt;
  if (b.think <= 0) {
    b.think = 0.5; let best = null, bd = 90;
    for (const q of M.players) if (isAlly(p, q) && (q.st === "ground" || q.st === "veh")) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } }
    if (best) b.crawl = { x: best.x, z: best.z, d: bd };
    else { const a = p.lastAtk ? M.players.find((q) => q.id === p.lastAtk) : null; b.crawl = a ? { x: p.x * 2 - a.x, z: p.z * 2 - a.z, d: 99 } : null; }
  }
  if (b.crawl && b.crawl.d > 2.2) { inp.yaw = Math.atan2(-(b.crawl.x - p.x), -(b.crawl.z - p.z)); inp.mz = 1; }
}

// --------------------------------------------------------------------------------------------- perception
function canSee(M, p, q) {
  const ex = p.x, ey = eyeY(p), ez = p.z, ty = q.st === "down" ? q.y + 0.5 : q.st === "veh" ? q.y + 0.9 : q.y + (q.crouch ? 1.0 : 1.35);
  return losClear(M.W, ex, ey, ez, q.x, ty, q.z) && !smokeBlocks(M, ex, ey, ez, q.x, ty, q.z);
}
function remember(M, b, q, noise = 0) {
  const r = b.rng, m = b.mem || (b.mem = { x: 0, y: 0, z: 0, t: 0, id: 0 });
  m.x = q.x + (r() - 0.5) * noise; m.y = q.y; m.z = q.z + (r() - 0.5) * noise; m.t = M.t; m.id = q.id;
}
function intelOf(M, p) {
  if (!M.squads || p.team == null) return null;
  const T = M.teamIntel || (M.teamIntel = new Map());
  let I = T.get(p.team); if (!I) T.set(p.team, (I = { spots: new Map(), focus: 0, focusT: -99 }));
  return I;
}
// a new target: reaction delay + initial aim error. Pre-aimed (expected) targets react faster.
function acquire(M, p, b, q, expected) {
  const D = b.diff, ang = Math.abs(wrapA(Math.atan2(-(q.x - p.x), -(q.z - p.z)) - b.lookY));
  b.react = D.react * (0.75 + b.rng() * 0.6) * (expected ? 0.6 : 1) * (ang > 1 ? 1.25 : 1);
  b.trackT = 0; b.burstLen = 0; newError(b, p, q, 1);
  b.hsAim = false;
}
function newError(b, p, q, scale) {
  const D = b.diff, d = Math.hypot(q.x - p.x, q.z - p.z), r = b.rng;
  const k = D.aimErr * D2R * scale * (0.75 + Math.min(d, 150) / 110) * (q.moveSpd > 3 ? 1.35 : 1) * (p.moveSpd > 3 ? 1.25 : 1) * (q.st === "fall" || q.st === "chute" || q.st === "veh" ? 1.6 : 1);
  b.errY = gauss(r) * k * 1.5; b.errP = gauss(r) * k * 0.9;
}

function perceive(M, p, b, human) {
  const D = b.diff, P = b.pers, ex = p.x, ey = eyeY(p), ez = p.z, intel = intelOf(M, p), r = b.rng;
  const hitBy = M.t - p.lastAtkT < 3 ? p.lastAtk : -1;
  _cand.length = 0;
  for (const q of M.players) {
    if (q === p || q.st === "dead" || q.st === "plane" || q.st === "pit" || q.target || q.pitBot || isAlly(p, q)) continue;
    const dx = q.x - ex, dz = q.z - ez, d2 = dx * dx + dz * dz, atk = q.id === hitBy;
    let range = D.spot * (M.t - q.lastShotT < 1.2 ? 1.6 : 1) * (q.crouch ? 0.75 : 1) * (q.st === "fall" || q.st === "chute" ? 0.6 : q.st === "veh" ? 1.4 : 1);
    if (atk) range = Math.max(range, 170);
    if (q === b.enemy) range = Math.max(range, D.spot * 1.3);
    if (d2 > range * range) continue;
    const d = Math.sqrt(d2), ang = Math.abs(wrapA(Math.atan2(-dx, -dz) - b.lookY));
    if (ang > D.fov && d > 9 && !atk && q !== b.enemy) {
      // out of view: footsteps / engines give them away up close
      const steps = q.st === "veh" ? 70 : q.st === "ground" && !q.crouch ? (q.moveSpd > 5.5 ? 26 : q.moveSpd > 2.5 ? 12 : 0) * D.hear : 0;
      if (d < steps && (M.t - b.heardT > 1 || d < b.heardD)) { b.heard = { x: q.x, z: q.z }; b.heardT = M.t; b.heardD = d; b.heardK = "steps"; }
      continue;
    }
    // peripheral / distant contacts aren't always noticed on the first glance
    if (q !== b.enemy && !atk && r() > clamp(1.3 - d / range, 0.3, 1) * (ang > D.fov * 0.55 ? 0.6 : 1)) continue;
    let sc = d - (atk ? 45 : 0) - (q === b.enemy ? 18 : 0);
    if (d < 90) { const fx = -Math.sin(q.yaw), fz = -Math.cos(q.yaw); if ((-dx * fx - dz * fz) / Math.max(d, 0.1) > 0.96) sc -= 12; } // aiming our way
    if (intel && intel.focus === q.id && M.t - intel.focusT < 4) sc -= 15;
    if (q.st === "down") sc += 35 * (1.2 - P.agg);
    const qw = curWeapon(q); if (qw && SHORT[WEAPONS[qw.id].cls] && d < 15) sc -= 10;
    _cand.push({ q, d, sc });
  }
  _cand.sort((a, c) => a.sc - c.sc);
  let best = null, bd = 0, nVis = 0;
  for (let i = 0, rays = 0; i < _cand.length && rays < 4; i++) {
    const c = _cand[i]; rays++;
    if (!canSee(M, p, c.q)) continue;
    nVis++; if (!best) { best = c.q; bd = c.d; }
  }
  b.threats = nVis;
  if (best) {
    const expected = b.mem && b.mem.id === best.id && M.t - b.mem.t < 6;
    if (b.enemy !== best || M.t - b.seenT > 2.5) acquire(M, p, b, best, expected);
    else if (!b.vis && M.t - b.seenT > 0.6) { b.react = Math.max(b.react, D.react * 0.45); newError(b, p, best, 0.6); }
    b.enemy = best; b.vis = true; b.seenT = M.t; remember(M, b, best);
    if (intel) { intel.spots.set(best.id, { q: best, x: best.x, y: best.y, z: best.z, t: M.t }); intel.focus = best.id; intel.focusT = M.t; }
  } else {
    b.vis = false;
    // hit by someone we can't see: we know the direction, roughly where they are
    if (hitBy > 0 && M.t - p.lastAtkT < 0.6 && (!b.enemy || M.t - b.seenT > 2)) {
      const a = M.players.find((q) => q.id === hitBy);
      if (a && a.st !== "dead") { b.enemy = a; remember(M, b, a, Math.hypot(a.x - p.x, a.z - p.z) * 0.25); b.seenT = M.t - 1.6; b.flinchT = M.t; }
    }
    if (b.enemy && (b.enemy.st === "dead" || b.enemy.st === "pit" || M.t - b.seenT > 9 + P.agg * 5)) b.enemy = null;
  }
  // squad callouts: take a teammate's fresh spot if we have nothing
  if (intel && !b.enemy) {
    let s = null; for (const v of intel.spots.values()) if (M.t - v.t < 4 && v.q.st !== "dead" && Math.hypot(v.x - p.x, v.z - p.z) < 150 && (!s || v.t > s.t)) s = v;
    if (s) { b.enemy = s.q; b.mem = { x: s.x, y: s.y, z: s.z, t: s.t, id: s.q.id }; b.seenT = M.t - 1.6; b.vis = false; }
  }
  // the human's squad bots react to what the human is doing
  if (b.squadAlly && human && human.st !== "dead" && !b.enemy) {
    if (human.lastAtk && M.t - human.lastAtkT < 1.5) {
      const a = M.players.find((q) => q.id === human.lastAtk);
      if (a && a.st !== "dead" && !isAlly(p, a) && Math.hypot(a.x - p.x, a.z - p.z) < 150) { b.enemy = a; remember(M, b, a, 6); b.seenT = M.t - 1.6; b.vis = false; }
    } else if (M.t - human.lastShotT < 1.5) { b.heard = { x: human.x - Math.sin(human.yaw) * 45, z: human.z - Math.cos(human.yaw) * 45 }; b.heardT = M.t; b.heardK = "callout"; b.heardD = 45; }
  }
  // gunfire & explosions (ignore own and allied shots)
  let shots = 0;
  for (const s of M.sounds) {
    if (s.pid === p.id || M.t - s.t > 1) continue;
    if (M.squads && s.pid) { const shooter = M.players.find((q) => q.id === s.pid); if (shooter && isAlly(p, shooter)) continue; }
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d < 140 * s.loud * D.hear && d > 8) { shots++; if (M.t - b.heardT > 0.5 || d < b.heardD) { b.heard = { x: s.x, z: s.z }; b.heardT = M.t; b.heardD = d; b.heardK = "shots"; } }
  }
  if (shots >= 3) b.thirdT = M.t; // a fight is going on over there
}

// --------------------------------------------------------------------------------------------- decisions
function hasGun(p) { const inv = p.inv; for (const w of inv.w) if (w && (w.mag > 0 || inv.ammo[WEAPONS[w.id].ammo] > 0)) return true; return false; }
function think(M, p, b, claims, human) {
  const D = b.diff, P = b.pers, inv = p.inv, g = M.gas;
  perceive(M, p, b, human);
  if (inv.slot === 2 && (inv.w[0] || inv.w[1])) p.inp.slot = inv.w[0] ? 0 : 1;
  const armed = hasGun(p), meds = inv.medkit + inv.bandage + (inv.stim || 0);
  b.chopperTgt = false;
  if (M.mode === "br" && M.chopper && !M.chopper.dead && !b.enemy && !p.act && !p.inGas && armed) {
    const ch = M.chopper;
    if (Math.hypot(ch.x - p.x, ch.z - p.z) <= 140 && losClear(M.W, p.x, eyeY(p), p.z, ch.x, ch.y + 1.0, ch.z)) {
      b.chopperTgt = true;
    }
  }
  const eArmed = b.enemy && b.enemy.inv && (b.enemy.inv.w[0] || b.enemy.inv.w[1]), eD = b.enemy ? Math.hypot(b.enemy.x - p.x, b.enemy.z - p.z) : 1e9;
  const recentFight = (eArmed && M.t - b.seenT < 4 && eD < 90) || M.t - p.lastAtkT < 4;
  // revive downed teammate when it's safe enough (smoke it if the enemy is still around)
  if (M.squads) {
    let mate = null, md = 80;
    for (const q of M.players) if (isAlly(p, q) && q.st === "down") { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < md) { md = d; mate = q; } }
    if (mate && !(b.vis && b.enemy && Math.hypot(b.enemy.x - p.x, b.enemy.z - p.z) < 25 && M.t - p.lastAtkT < 2) && (!b.vis || md < 8)) {
      b.mode = "revive"; b.goal = { x: mate.x, z: mate.z, mate }; return;
    }
  }
  const gp = gasPlan(M, p, b);
  b.gasUrgent = !!gp && gp.urgent;
  if (p.inGas && p.hp < 30 && g.dps <= 2 && meds > 0 && !b.vis) { b.mode = "heal"; return; }
  const engaged = b.enemy && armed && (b.vis || M.t - b.seenT < (b.tac === "hunt" ? 9 + P.agg * 5 : 3));
  if (engaged && !(p.inGas && !b.vis && g && g.dps > 2) && !(p.inGas && Math.hypot(b.enemy.x - p.x, b.enemy.z - p.z) > 18)) { fightPlan(M, p, b); return; }
  if (!armed) { // unarmed: grabbing a gun beats everything; run from armed enemies up close
    if (b.lootT-- <= 0 || !b.lootG || (b.lootG.item && b.lootG.item.gone) || (b.lootG.crate && b.lootG.crate.open)) { b.lootT = 2; b.lootG = lootTarget(M, p, b, claims); }
    const lt = b.lootG, close = b.vis && eArmed && eD < 30;
    if (lt && !(close && Math.hypot(lt.x - b.enemy.x, lt.z - b.enemy.z) < eD)) { b.mode = "loot"; b.goal = lt; return; }
    if (close) { b.mode = "flee"; b.goal = { x: p.x * 2 - b.enemy.x, z: p.z * 2 - b.enemy.z }; return; }
  }
  if (M.squads && armed && !recentFight && !p.inGas && M.t > (b.boardT || 0)) {
    const ride = rideTarget(M, p);
    if (ride) { b.mode = "board"; b.goal = { x: ride.x, z: ride.z, veh: ride }; return; }
  }
  if (b.mode === "vehicle" && b.vehGoal && !b.vehGoal.dead && !b.vehGoal.driver && M.t < b.vehGiveUp) { const v = b.vehGoal; b.goal = { x: v.x, z: v.z, veh: v }; return; }
  if (p.inGas) { b.mode = "rotate"; setRotGoal(M, p, b, gp, true); return; }
  // out of the fight: patch up somewhere quiet
  const needHeal = (p.hp < 75 && meds > 0) || (!plateMax(p) && inv.plate > 0 && armor(p) < 150 - (recentFight ? 0 : 1));
  if (needHeal && M.t - b.seenT > 2.5 && M.t - p.lastAtkT > 2.5) { b.mode = "heal"; return; }
  if (gp && gp.urgent) { b.mode = "rotate"; setRotGoal(M, p, b, gp, false); maybeVehicle(M, p, b, gp, claims); return; }
  // human Trios squad ping context (only when not fighting/reviving/healing/escaping gas)
  const sp = M.squadPing;
  const pingActive = !!(b.squadAlly && sp && sp.x != null && sp.z != null && (sp.t == null || M.t - sp.t < 20) && sp.t !== b.pingSkipT);
  const pingDanger = !!(pingActive && (sp.danger || sp.kind === "danger" || sp.kind === "red" || sp.kind === "enemy" || sp.type === "danger" || sp.type === "red" || sp.col === "#ef4444" || sp.col === "#e5484d"));
  if (pingDanger && armed && Math.hypot(sp.x - p.x, sp.z - p.z) > 8) {
    if (!b.pingGoal || b.pingGoal.pingT !== sp.t || b.pingGoal.sx !== sp.x || b.pingGoal.sz !== sp.z) {
      b.pingGoal = { x: sp.x, z: sp.z, stop: 6, pingT: sp.t, sx: sp.x, sz: sp.z };
    }
    b.mode = "investigate"; b.goal = b.pingGoal; return;
  }
  // loot (not mid-fight; leave the zone slack for the trip)
  if (!recentFight && (!gp || gp.travel * 1.6 < gp.tEdge)) {
    b.lootT -= 1;
    if (b.lootT <= 0 || (b.lootG && b.lootG.item && b.lootG.item.gone) || (b.lootG && b.lootG.crate && b.lootG.crate.open)) { b.lootT = 3; b.lootG = lootTarget(M, p, b, claims); }
    const lt = b.lootG;
    if (lt && (!b.squadAlly || !armed || Math.hypot(lt.x - p.x, lt.z - p.z) < (pingActive ? 10 : 18))) { b.mode = "loot"; b.goal = lt; return; }
  } else b.lootG = null;
  // human Trios squadmate response to gold/move ping
  if (pingActive) {
    const dp = Math.hypot(sp.x - p.x, sp.z - p.z);
    if (dp > 6) {
      if (!b.pingGoal || b.pingGoal.pingT !== sp.t || b.pingGoal.sx !== sp.x || b.pingGoal.sz !== sp.z) {
        b.pingGoal = { x: sp.x + (p.id % 2 ? 2 : -2), z: sp.z + 2, pingT: sp.t, sx: sp.x, sz: sp.z };
      }
      b.mode = "follow"; b.goal = b.pingGoal; return;
    }
  }
  // squads move as a loose group
  const lead = leaderOf(M, p, human);
  if (lead) {
    const d = Math.hypot(lead.x - p.x, lead.z - p.z), leash = lead.human ? 16 : 32;
    if (d > leash) { const side = (p.id % 2 ? 1 : -1) * 6; b.mode = "follow"; b.goal = { x: lead.x + side, z: lead.z + (p.id % 3 - 1) * 5 }; return; }
  }
  if (!armed) { b.mode = "search"; if (!b.goal || b.wanderT < M.t || Math.hypot(b.goal.x - p.x, b.goal.z - p.z) < 5) { b.goal = searchGoal(M, p, b) || wanderGoal(M, p, b); b.wanderT = M.t + 25; } return; }
  // sounds: investigate, or third-party a fight in progress (personality + health dependent)
  if (b.heard && M.t - b.heardT < 6) {
    const d = Math.hypot(b.heard.x - p.x, b.heard.z - p.z), healthy = p.hp + armor(p) > 120;
    const go = b.heardK === "callout" || (b.heardK === "steps" ? d < 30 : (M.t - b.thirdT < 3 ? b.rng() < P.third + (healthy ? 0.2 : -0.3) : d < 70 || P.agg > 0.6));
    if (go || b.mode === "investigate") { b.mode = "investigate"; b.goal = { x: b.heard.x, z: b.heard.z, stop: P.agg > 0.6 ? 6 : 25 }; return; }
  }
  // early rotation (cautious players beat the gas), then hold a spot or wander between POIs
  if (gp && gp.dSafe > 0 && gp.travel * P.rotEarly * 1.6 + 20 > gp.tEdge) { b.mode = "rotate"; setRotGoal(M, p, b, gp, false); maybeVehicle(M, p, b, gp, claims); return; }
  if (P.caut > 0.65 && g && g.st >= 1 && gp.dSafe < -20) {
    if (b.mode !== "hold" && M.t > b.holdT + 20 && b.rng() < 0.3) { b.holdT = M.t + 12 + b.rng() * 20; const c = findCover(M, p, p.x - Math.sin(b.lookY) * 40, p.z - Math.cos(b.lookY) * 40, false); b.goal = c ? { x: c.x, z: c.z } : { x: p.x, z: p.z }; }
    if (M.t < b.holdT) { b.mode = "hold"; return; }
  }
  b.mode = "wander";
  if (!b.goal || b.wanderT < M.t || Math.hypot(b.goal.x - p.x, b.goal.z - p.z) < 4) { b.goal = wanderGoal(M, p, b); b.wanderT = M.t + 15 + b.rng() * 25; }
}
function leaderOf(M, p, human) {
  if (!M.squads) return null;
  if (p.ai.squadAlly) return human && (human.st === "ground" || human.st === "veh") ? human : null;
  let lead = null; for (const q of M.players) if (q.bot && isAlly(p, q) && q.st === "ground" && (!lead || q.id < lead.id)) lead = q;
  return lead && lead !== p && (!lead.ai || lead.ai.mode !== "follow") ? lead : null;
}

// fight tactics (strafe / cover+peek / retreat / push / hunt) are chosen here, executed per tick in act()
function fightPlan(M, p, b) {
  const q = b.enemy, P = b.pers, D = b.diff, inv = p.inv, w = curWeapon(p);
  if (!b.mem) remember(M, b, q);
  const d = Math.hypot(b.mem.x - p.x, b.mem.z - p.z), Wd = w ? WEAPONS[w.id] : null;
  const id = IDEAL[Wd ? Wd.cls : "Sidearm"]; b.ideal[0] = id[0] * P.rangeMul; b.ideal[1] = id[1] * P.rangeMul;
  b.wantSlot = pickSlot(p, d);
  const hpT = p.hp + armor(p), canHeal = (inv.medkit + inv.bandage > 0 && p.hp < 90) || ((inv.stim || 0) > 0 && p.hp < 70) || (inv.plate > 0 && !plateMax(p));
  const hurt = M.t - p.lastAtkT < 1.6, reserve = w ? inv.ammo[Wd.ammo] : 0, needReload = w && w.mag <= Wd.mag * 0.2 && reserve > 0;
  const weakFoe = q.st === "down" || (q.lastAtk === p.id && M.t - q.lastAtkT < 2.5 && armor(q) === 0 && q.hp < 70);
  const keep = M.t < b.tacT;
  let tac;
  if (!b.vis && M.t - b.seenT > 1.5 && !(b.tac === "retreat" && canHeal)) tac = "hunt";
  else if (q.st === "down" && b.threats <= 1) tac = P.agg > 0.35 || d < 20 ? "push" : "strafe";
  else if (hpT < P.retreatHp && canHeal && d > 6) tac = "retreat";
  else if (b.tac === "retreat" && keep && canHeal) tac = "retreat";
  else if (b.threats >= 2 && P.caut > 0.45 && hpT < 220) tac = "cover";
  else if (needReload && d > 9) tac = "cover";
  else if (keep && b.tac === "cover" && d > 7) tac = "cover";
  else if (hurt && b.rng() < D.cover * (0.35 + P.caut * 0.6) && d > 8) tac = "cover";
  else if (weakFoe && P.agg > 0.3 && hpT > 110) tac = "push";
  else if (d > b.ideal[1] * 1.4 && (P.agg > 0.5 || Wd && SHORT[Wd.cls]) && hpT > 140) tac = "push";
  else tac = "strafe";
  if (tac === "cover" || tac === "retreat") {
    if (!b.cover || M.t > b.coverRT || Math.hypot(b.cover.ex - b.mem.x, b.cover.ez - b.mem.z) > 8) { b.cover = findCover(M, p, b.mem.x, b.mem.z, tac === "retreat"); b.coverRT = M.t + 2.5; if (b.cover) b.cover.ex = b.mem.x, b.cover.ez = b.mem.z; }
    if (!b.cover && tac === "cover") tac = "strafe";
    if (tac !== b.tac) { b.tacT = M.t + 2.5 + P.caut * 2; b.peeking = false; b.hideT = 0.4 + b.rng() * 0.6; }
  }
  b.tac = tac; b.mode = tac === "strafe" ? "fight" : tac;
  // grenade at a target that ducked behind something
  if (!b.vis && inv.frag > 0 && M.t > b.grenT && M.t - b.seenT > 0.8 && M.t - b.seenT < 5 && d > 8 && d < 26 && b.rng() < 0.35 + P.agg * 0.4) b.wantFrag = true;
}
function rangeFit(p, w, d) {
  if (!w) return -99; const W = WEAPONS[w.id], inv = p.inv;
  if (w.mag <= 0 && inv.ammo[W.ammo] <= 0) return -99;
  const [lo, hi] = IDEAL[W.cls]; let s = CLS_VAL[W.cls] + w.r * 5;
  if (d > hi) s -= (d - hi) / hi * 40; if (d < lo) s -= (lo - d) / lo * 25; if (W.cls === "Shotgun" && d > W.r1) s -= 40;
  return s;
}
function pickSlot(p, d) {
  const inv = p.inv, c = inv.slot < 2 ? inv.slot : 0, o = c === 0 ? 1 : 0;
  return rangeFit(p, inv.w[o], d) > rangeFit(p, inv.w[c], d) + 12 ? o : c;
}
// cover: the far side of a nearby solid box (2D occlusion test, then one LOS ray to confirm). Peek = the nearer edge.
function findCover(M, p, ex, ez, away) {
  boxesNear(M.W, p.x, p.z, 15, _bx);
  let c1 = null, s1 = 1e9, c2 = null, s2 = 1e9;
  for (const bx of _bx) {
    if (bx.floor || bx.roof || bx.noray || bx.y1 < p.y + 1.3 || bx.y0 > p.y + 0.4) continue;
    const hx = (bx.x1 - bx.x0) / 2, hz = (bx.z1 - bx.z0) / 2; if (Math.max(hx, hz) < 0.4) continue;
    const cx = (bx.x0 + bx.x1) / 2, cz = (bx.z0 + bx.z1) / 2, ux = cx - ex, uz = cz - ez;
    let x, z, px = 0, pz = 0, pd = 0;
    if (Math.abs(ux) * hz > Math.abs(uz) * hx) { x = ux > 0 ? bx.x1 + 0.55 : bx.x0 - 0.55; z = clamp(p.z, bx.z0 + 0.3, bx.z1 - 0.3); const lo = p.z - bx.z0 < bx.z1 - p.z; px = x; pz = lo ? bx.z0 - 0.75 : bx.z1 + 0.75; pd = Math.abs(pz - z); }
    else { z = uz > 0 ? bx.z1 + 0.55 : bx.z0 - 0.55; x = clamp(p.x, bx.x0 + 0.3, bx.x1 - 0.3); const lo = p.x - bx.x0 < bx.x1 - p.x; pz = z; px = lo ? bx.x0 - 0.75 : bx.x1 + 0.75; pd = Math.abs(px - x); }
    if (!segHitsBox(ex, ez, x, z, bx)) continue;
    const dm = Math.hypot(x - p.x, z - p.z), de = Math.hypot(x - ex, z - ez); if (dm > 16 || de < 6) continue;
    if (terrainH(M.W, x, z) < -0.8 || buildingAt(M.W, x, z) !== buildingAt(M.W, p.x, p.z) && dm > 6) continue;
    const sc = dm - (away ? de * 0.35 : 0) + (bx.tree ? 3 : 0);
    const c = { x, z, y: bx.y1, low: bx.y1 < p.y + 1.75, px: pd < 6 ? px : null, pz };
    if (sc < s1) { c2 = c1; s2 = s1; c1 = c; s1 = sc; } else if (sc < s2) { c2 = c; s2 = sc; }
  }
  for (const c of [c1, c2]) if (c && !losClear(M.W, ex, groundAt(M.W, ex, ez, p.y + 3) + 1.5, ez, c.x, p.y + (c.low ? 0.95 : 1.4), c.z)) return c;
  return null;
}
function segHitsBox(ax, az, bx_, bz, b) {
  let t0 = 0, t1 = 1; const dx = bx_ - ax, dz = bz - az;
  for (const [o, d, lo, hi] of [[ax, dx, b.x0, b.x1], [az, dz, b.z0, b.z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; }
    let a = (lo - o) / d, c = (hi - o) / d; if (a > c) { const s = a; a = c; c = s; }
    t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false;
  }
  return true;
}

// --------------------------------------------------------------------------------------------- zone + routes
function gasPlan(M, p, b) {
  const g = M.gas; if (!g) return null;
  const stages = M.resurgence ? RESURGENCE_GAS : GAS_STAGES;
  const done = g.ph === "done", tx = done ? g.cx : g.nx, tz = done ? g.cz : g.nz, tr = done ? g.r : g.nr;
  const dNext = Math.hypot(p.x - tx, p.z - tz), dSafe = dNext - tr * 0.8;
  let tEdge;
  if (done) tEdge = Math.hypot(p.x - g.cx, p.z - g.cz) > g.r - 4 ? 0 : 60;
  else { const st = stages[g.st] || stages[stages.length - 1]; const shrink = g.ph === "wait" ? st.shrink : g.t, frac = clamp((g.r - dNext) / Math.max(1, g.r - tr), 0, 1); tEdge = (g.ph === "wait" ? g.t : 0) + frac * shrink; }
  const travel = Math.max(0, dSafe) / 5.6 + (b.wpWater ? 12 : 0);
  const dNow = Math.hypot(p.x - g.cx, p.z - g.cz);
  const urgent = dNow > g.r - 6 || (dSafe > 0 && travel * 1.25 + 6 > tEdge);
  return { tx, tz, tr, dSafe, travel, tEdge, urgent };
}
function setRotGoal(M, p, b, gp, inGas) {
  if (!gp) return;
  const key = M.gas.st * 10 + (M.gas.ph === "done" ? 1 : 0);
  // squads share the leader's spot; solo bots pick a spot on their side of the circle, cautious ones deeper inside
  if (b.rotGoal && b.rotSt === key && !(inGas && Math.hypot(b.rotGoal.x - gp.tx, b.rotGoal.z - gp.tz) > gp.tr)) { b.goal = b.rotGoal; return; }
  const lead = M.squads ? M.players.find((q) => q.bot && q !== p && isAlly(p, q) && q.ai && q.ai.rotSt === key && q.ai.rotGoal) : null;
  const r = b.rng; let x, z;
  if (lead) { x = lead.ai.rotGoal.x + (r() - 0.5) * 12; z = lead.ai.rotGoal.z + (r() - 0.5) * 12; }
  else {
    const dx = p.x - gp.tx, dz = p.z - gp.tz, d = Math.hypot(dx, dz) || 1, k = (b.pers.caut > 0.7 ? 0.2 : 0.5) * gp.tr;
    let best = null, bs = -1;
    for (let i = 0; i < 5; i++) {
      const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * gp.tr * 0.3, cx = gp.tx + dx / d * k + Math.cos(a) * rr, cz = gp.tz + dz / d * k + Math.sin(a) * rr;
      if (terrainH(M.W, cx, cz) < 0.8) continue;
      const s = boxesNear(M.W, cx, cz, 7, _bx).length + r() * 2; if (s > bs) { bs = s; best = { x: cx, z: cz }; }
    }
    if (!best) best = { x: gp.tx, z: gp.tz };
    x = best.x; z = best.z;
  }
  b.rotGoal = { x, z }; b.rotSt = key; b.goal = b.rotGoal;
}
function wanderGoal(M, p, b) {
  const g = M.gas, r = b.rng;
  const cx = g ? g.nx : p.x, cz = g ? g.nz : p.z, cr = g ? Math.min(g.nr || g.r, g.r) * 0.75 : 200;
  const pois = POIS.filter((q) => Math.hypot(q.x - cx, q.z - cz) < cr);
  for (let k = 0; k < 12; k++) {
    let x, z;
    if (pois.length && r() < 0.6) { const q = r.pick(pois); x = q.x + (r() - 0.5) * q.r; z = q.z + (r() - 0.5) * q.r; }
    else { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * cr; x = cx + Math.cos(a) * d; z = cz + Math.sin(a) * d; }
    if (terrainH(M.W, x, z) > 0.8) return { x, z };
  }
  return { x: cx, z: cz };
}
// unarmed: check loot spots (houses, sheds) we haven't visited yet, nearer ones first, inside the next circle
function searchGoal(M, p, b) {
  const vis = b.visited || (b.visited = new Set()), g = M.gas, r = b.rng; let best = null, bs = -1;
  for (const s of M.W.loot) {
    const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < 8) vis.add(s); if (d > 170 || vis.has(s)) continue;
    if (g && Math.hypot(s.x - g.nx, s.z - g.nz) > Math.max(g.nr, 60) * 1.1 && Math.hypot(s.x - g.cx, s.z - g.cz) > g.r * 0.8) continue;
    const sc = (d < 25 ? 0.4 : 1) / (d + 30) * (0.6 + r() * 0.8); if (sc > bs) { bs = sc; best = s; }
  }
  if (best) vis.add(best);
  return best && { x: best.x, z: best.z };
}
// distance along a straight line to the first deep water (or -1)
function waterOnLine(W, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 10);
  for (let i = 1; i <= n; i++) { const t = i / n; if (terrainH(W, ax + (bx - ax) * t, az + (bz - az) * t) < -0.9) return t * d; }
  return -1;
}
// next waypoint toward a goal: straight if dry, else the best dry detour (cached for a few seconds)
function route(M, p, b, gx, gz) {
  const d = Math.hypot(gx - p.x, gz - p.z);
  if (d < 25) return { x: gx, z: gz };
  if (M.t < b.wpT && b.wpG && Math.abs(b.wpG.x - gx) + Math.abs(b.wpG.z - gz) < 5) return b.wp || { x: gx, z: gz };
  b.wpT = M.t + 3; b.wpG = { x: gx, z: gz }; b.wp = null; b.wpWater = false;
  const W = M.W, L = Math.min(d, 220), ex = p.x + (gx - p.x) / d * L, ez = p.z + (gz - p.z) / d * L;
  const wt = waterOnLine(W, p.x, p.z, ex, ez);
  if (wt < 0 || p.swim) return { x: gx, z: gz };
  b.wpWater = true;
  const a0 = Math.atan2(gx - p.x, gz - p.z); let best = null, bs = 1e9;
  for (const da of [0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.7, -1.7]) {
    const l = clamp(wt + 35, 50, 170), x = p.x + Math.sin(a0 + da) * l, z = p.z + Math.cos(a0 + da) * l;
    if (terrainH(W, x, z) < 0.8 || waterOnLine(W, p.x, p.z, x, z) >= 0) continue;
    const s = l + Math.hypot(gx - x, gz - z); if (s < bs) { bs = s; best = { x, z }; }
  }
  if (best) { b.wp = best; b.wpWater = false; }
  return b.wp || { x: gx, z: gz };
}

// vehicles: only for long, quiet rotations in solo; drive until close, then get out on foot
function maybeVehicle(M, p, b, gp, claims) {
  if ((M.squads && (b.squadAlly || leaderOf(M, p, null))) || !M.vehicles || gp.dSafe < 120 || M.t - b.seenT < 8 || M.t < b.vehT || M.gas.st > 3) return;
  b.vehT = M.t + 4;
  let best = null, bd = 60;
  for (const v of M.vehicles) {
    if (v.dead || v.driver || v.water || v.hp < v.maxHp * 0.4 || !canBoard(M, p, v)) continue;
    const c = claims.get("v" + v.id); if (c && c.id !== p.id && M.t - c.t < 12) continue;
    const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < bd && Math.abs(v.y - p.y) < 3) { bd = d; best = v; }
  }
  if (!best) return;
  claims.set("v" + best.id, { id: p.id, t: M.t });
  b.mode = "vehicle"; b.vehGoal = best; b.goal = { x: best.x, z: best.z, veh: best }; b.vehGiveUp = M.t + 14;
}
function driveAct(M, p, b, inp, dt) {
  const v = p.veh; inp.fire = false; inp.ads = false; inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.jump = false;
  if (!v) return;
  b.mode = "drive";
  b.think -= dt;
  if (b.think <= 0) { b.think = 0.3; perceive(M, p, b, null); const gp = gasPlan(M, p, b); if (gp) setRotGoal(M, p, b, gp, p.inGas); b.dgp = gp; }
  const gp = b.dgp, goal = b.goal || b.rotGoal;
  const dGoal = goal ? Math.hypot(goal.x - p.x, goal.z - p.z) : 0;
  // bail out: arrived, fight, wreck, or hopelessly stuck
  if (!goal || dGoal < 45 || (b.vis && b.enemy && Math.hypot(b.enemy.x - p.x, b.enemy.z - p.z) < 70) || M.t - p.lastAtkT < 1 || v.hp < v.maxHp * 0.3 || b.vehStuck > 3 || (gp && gp.dSafe < -30)) {
    if (Math.abs(v.speed) > 4) inp.jump = true;
    else { inp.interact = true; b.vProgV = null; b.vehT = M.t + 40; b.mode = "rotate"; if (b.vehStuck > 3) M.claims.set("v" + v.id, { id: -1, t: M.t + 90 }); }
    return;
  }
  if (b.rideV !== v) { b.rideV = v; b.rideT0 = M.t; }
  if (M.squads && M.t - b.rideT0 < 8 && v.occ && v.occ.includes(null)) {
    let waiting = false;
    for (const q of M.players) if (q.bot && q !== p && isAlly(p, q) && q.st === "ground" && q.ai && q.ai.mode === "board" && Math.hypot(q.x - p.x, q.z - p.z) < 50) { waiting = true; break; }
    if (waiting) { if (Math.abs(v.speed) > 1) inp.jump = true; inp.yaw = v.yaw; inp.pitch = 0; return; }
  }
  const wp = route(M, p, b, goal.x, goal.z);
  let want = Math.atan2(-(wp.x - p.x), -(wp.z - p.z));
  // steer toward the clear heading nearest the waypoint (probe for walls / water ahead)
  const clear = (a) => { for (const la of [5, 9]) { const hx = p.x - Math.sin(a) * la, hz = p.z - Math.cos(a) * la; if (terrainH(M.W, hx, hz) < -0.5) return false; boxesNear(M.W, hx, hz, 1.5, _bx); for (const bx of _bx) if (!bx.floor && bx.y1 > v.y + 0.8 && bx.y0 < v.y + 2) return false; } return true; };
  if (!clear(want)) for (const da of [0.5, -0.5, 1.0, -1.0, 1.6, -1.6]) if (clear(want + da * b.strafe)) { want += da * b.strafe; break; }
  // progress check: if we're not getting closer, walk instead
  if (b.vProgV !== v) { b.vProgV = v; b.vProgD = dGoal; b.vProgT = M.t; } else if (dGoal < b.vProgD - 15) { b.vProgD = dGoal; b.vProgT = M.t; } else if (M.t - b.vProgT > 10) b.vehStuck = 9;
  const diff = wrapA(want - v.yaw);
  if (M.t < b.revT2) { inp.mz = -1; inp.mx = diff > 0 ? 1 : -1; }
  else { inp.mz = 1; inp.mx = clamp(-diff * 2.2, -1, 1); inp.sprint = Math.abs(diff) < 0.3; if (Math.abs(diff) > 1.2 && Math.abs(v.speed) > 14) inp.mz = 0; }
  b.stuckT += dt;
  if (b.stuckT > 1.5) { const moved = Math.hypot(p.x - b.lastX, p.z - b.lastZ); b.stuckT = 0; b.lastX = p.x; b.lastZ = p.z; if (moved < 3) { b.vehStuck++; b.revT2 = M.t + 1.1; b.strafe = -b.strafe; } else b.vehStuck = Math.max(0, b.vehStuck - 1); }
  inp.yaw = v.yaw; inp.pitch = 0; b.lookY = v.yaw;
}

// squads: a teammate is at the wheel nearby with a free seat and not speeding off -> go ride with them
function rideTarget(M, p) {
  let best = null, bd = 45;
  for (const v of M.vehicles) {
    if (v.dead || v.driver == null || Math.abs(v.speed) > 4 || v.hp < v.maxHp * 0.35) continue;
    const drv = M.players.find((q) => q.id === v.driver);
    if (!drv || !isAlly(p, drv) || !canBoard(M, p, v)) continue;
    const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < bd && Math.abs(v.y - p.y) < 6) { bd = d; best = v; }
  }
  return best;
}
// riding as a passenger: scan, then shoot with the normal combat aim; hop out when the ride is parked and empty up front
function gunnerAct(M, p, b, inp, dt, human) {
  const v = p.veh;
  inp.fire = false; inp.ads = false; inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.jump = false; inp.crouch = false; inp.plateHold = false;
  if (!v) return;
  b.mode = "ride";
  b.burstCd -= dt; b.react -= dt; b.swapCd -= dt;
  b.think -= dt;
  if (b.think <= 0) { b.think = 0.25; perceive(M, p, b, human); }
  const parked = v.driver == null && Math.abs(v.speed) < 1.5;
  b.rideIdle = parked ? (b.rideIdle || 0) + dt : 0;
  if (b.rideIdle > 1.0 || (v.hp < v.maxHp * 0.25 && Math.abs(v.speed) < 6)) { inp.interact = true; b.rideIdle = 0; b.boardT = M.t + 15; b.mode = "rotate"; b.goal = null; b.think = 0; return; }
  const q = b.enemy;
  if (q && q.st !== "dead" && q.st !== "pit") {
    if (!b.mem) remember(M, b, q);
    if (!b.tac || b.tac === "cover") b.tac = "strafe";
    const r = combat(M, p, b, inp, dt);
    inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.crouch = false; inp.jump = false;
    if (!r) b.enemy = null;
    b.lookY = inp.yaw;
  } else {
    // watch the flanks while riding
    const look = wrapA(v.yaw + (p.seat % 2 ? 1 : -1) * 0.9 + Math.sin(M.t * 0.35 + p.id) * 0.9);
    b.aimY = look; b.aimP = -0.05; b.vY = 0; b.vP = 0; inp.yaw = look; inp.pitch = -0.05; b.lookY = look;
    const w = curWeapon(p); if (w && w.mag < WEAPONS[w.id].mag * 0.5 && !p.act && p.inv.ammo[WEAPONS[w.id].ammo] > 0) inp.reload = true;
  }
}

// --------------------------------------------------------------------------------------------- loot
function lootTarget(M, p, b, claims) {
  const inv = p.inv, P = b.pers, cur = [inv.w[0], inv.w[1]];
  const wv = (id, r) => CLS_VAL[WEAPONS[id].cls] + (r || 0) * 7 + (P.pref[WEAPONS[id].cls] || 0);
  const kit = (a, c) => { const s = [a, c].filter(Boolean); if (!s.length) return 0; s.sort((x, y) => y.v - x.v); return s[0].v + (s[1] ? s[1].v * 0.6 : 0) + (s.length === 2 && SHORT[s[0].cls] !== SHORT[s[1].cls] ? 12 : 0); };
  const cw = cur.map((w) => w && { v: wv(w.id, w.r), cls: WEAPONS[w.id].cls });
  const kitNow = kit(cw[0], cw[1]), worst = !cw[0] ? 0 : !cw[1] ? 1 : (cw[0].v <= cw[1].v ? 0 : 1);
  const ammoFor = new Set(cur.filter(Boolean).map((w) => WEAPONS[w.id].ammo));
  itemsNear(M, p.x, p.z, 42 * P.greed, _it);
  let best = null, bs = 0;
  for (const it of _it) {
    if (it.gone || Math.abs(it.y - p.y) > 6) continue;
    const c = claims.get(it.id); if (c && c.id !== p.id && M.t - c.t < 8) continue;
    let v = 0;
    if (it.k === "weapon") { const nw = { v: wv(it.w, it.r), cls: WEAPONS[it.w].cls }; const k2 = worst === 0 ? kit(nw, cw[1]) : kit(cw[0], nw); if (k2 > kitNow + 6) v = 38 + (k2 - kitNow); }
    else if (it.k === "ammo") { if (ammoFor.has(it.a) && inv.ammo[it.a] < AMMO[it.a].max * 0.6) v = inv.ammo[it.a] < AMMO[it.a].pickup ? 34 : 20; }
    else if (it.k === "plate") { if (inv.plate < 5) v = inv.plate < 2 ? 28 : 16; }
    else if (it.k === "medkit" || it.k === "bandage") { if (inv[it.k] < ITEMS[it.k].max) v = (it.k === "medkit" ? 16 : 9) * (inv.medkit + inv.bandage < 2 ? 1.6 : 1); }
    else if (it.k === "stim") { if ((inv.stim || 0) < ITEMS.stim.max) v = 13 * (inv.medkit + inv.bandage + (inv.stim || 0) < 2 ? 1.5 : 1); }
    else if (it.k === "frag" || it.k === "smoke") { if (inv[it.k] < ITEMS[it.k].max) v = 7; }
    else if (it.k === "gasmask" || it.k === "selfrev") v = 12;
    else if (it.k === "keycard") v = (inv.keycard || 0) < ITEMS.keycard.max ? 9 : 0;
    else if (it.k === "pickle") v = 5;
    if (!v) continue;
    const d = Math.hypot(it.x - p.x, it.z - p.z), sc = v * P.greed / (d + 6);
    if (sc > bs) { bs = sc; best = it; }
  }
  for (const c of M.crates) { if (c.open) continue; const d = Math.hypot(c.x - p.x, c.z - p.z); if (d > 55 * P.greed || Math.abs(c.y - p.y) > 6) continue; const cl = claims.get("c" + c.id); if (cl && cl.id !== p.id && M.t - cl.t < 10) continue; const sc = 45 * P.greed / (d + 6); if (sc > bs) { bs = sc; best = { crate: c, x: c.x, z: c.z, y: c.y }; } }
  if (!best) return null;
  claims.set(best.crate ? "c" + best.crate.id : best.id, { id: p.id, t: M.t });
  return { x: best.x, z: best.z, y: best.y, item: best.crate ? null : best, crate: best.crate || null, slot: best.k === "weapon" && cur[0] && cur[1] ? worst : -1 };
}

// --------------------------------------------------------------------------------------------- per-tick action
function act(M, p, b, inp, dt) {
  const inv = p.inv;
  inp.fire = false; inp.ads = false; inp.sprint = false; inp.mx = 0; inp.mz = 0; inp.crouch = false; inp.plateHold = false;
  b.burstCd -= dt; b.react -= dt; b.swapCd -= dt;
  let wish = null, face = false, sprint = false;
  if (b.enemy && (b.mode === "fight" || b.mode === "cover" || b.mode === "retreat" || b.mode === "push" || b.mode === "hunt")) {
    const r = combat(M, p, b, inp, dt); if (!r) { b.mode = "wander"; b.enemy = null; } else { wish = r.wish; face = r.face; sprint = r.sprint; }
  } else if (b.mode === "heal") {
    inp.crouch = !p.inGas;
    if (!p.act) {
      if (p.inGas && p.hp < 85 && (inv.stim || 0) > 0) inp.heal = "stim";
      else if (!plateMax(p) && inv.plate > 0) inp.heal = "plate";
      else if ((inv.stim || 0) > 0 && (p.hp < 70 || (p.inGas && p.hp < 85))) inp.heal = "stim";
      else if (p.hp < 100 && (inv.medkit > 0 || inv.bandage > 0)) inp.heal = "heal";
      else b.mode = "wander";
    }
    if (p.act && p.act.k === "plate") inp.plateHold = true;
    if (p.inGas && M.gas) wish = toward(p, M.gas.cx, M.gas.cz);
    const w = curWeapon(p); if (w && w.mag < WEAPONS[w.id].mag * 0.5 && !p.act && !inp.heal && inv.ammo[WEAPONS[w.id].ammo] > 0) inp.reload = true;
  } else if (b.mode === "revive" && b.goal && b.goal.mate) {
    const m = b.goal.mate, d = Math.hypot(m.x - p.x, m.z - p.z);
    if (m.st !== "down") { b.mode = "wander"; b.think = 0; }
    else if (d > 1.6) { wish = toward(p, m.x, m.z); sprint = d > 6; }
    else inp.crouch = true;
    // smoke the revive if the enemy was around a moment ago
    if (b.mem && M.t - b.seenT < 6 && inv.smoke > 0 && d < 10 && M.t > b.revSmoke) { b.revSmoke = M.t + 20; inp.throw = "smoke"; inp.yaw = Math.atan2(-(b.mem.x - p.x), -(b.mem.z - p.z)); inp.pitch = -0.1; b.lookY = inp.yaw; return; }
  } else {
    if (!p.act && (inv.stim || 0) > 0 && (p.hp < 70 || (p.inGas && p.hp < 85))) inp.heal = "stim";
    const w = curWeapon(p); if (w && w.mag < WEAPONS[w.id].mag * 0.4 && !p.act && !inp.heal && inv.ammo[WEAPONS[w.id].ammo] > 0) inp.reload = true;
    if (b.mode === "hold") { inp.crouch = true; if (b.goal && Math.hypot(b.goal.x - p.x, b.goal.z - p.z) > 1.2) { wish = toward(p, b.goal.x, b.goal.z); inp.crouch = false; } }
    else if (b.goal) {
      let gx = b.goal.x, gz = b.goal.z;
      const d = Math.hypot(gx - p.x, gz - p.z);
      if (b.mode === "rotate" || b.mode === "wander" || b.mode === "follow" || b.mode === "flee" || b.mode === "search" || b.mode === "investigate") { const wp = route(M, p, b, gx, gz); gx = wp.x; gz = wp.z; }
      const nav = navPoint(M, p, gx, gz, b.goal.y);
      wish = toward(p, nav.x, nav.z);
      // crossing open ground near a known threat: bend the path away from it
      if (b.mem && M.t - b.mem.t < 15 && (b.mode === "rotate" || b.mode === "wander")) { const tx = p.x - b.mem.x, tz = p.z - b.mem.z, td = Math.hypot(tx, tz); if (td < 70) { const l = Math.hypot(wish[0], wish[1]) || 1; wish = [wish[0] / l + tx / td * 0.6, wish[1] / l + tz / td * 0.6]; } }
      sprint = d > 14 && !p.act;
      // no progress toward this goal for a while (unreachable loot, wall oscillation): give it up
      if (b.progG !== b.goal) { b.progG = b.goal; b.progD = d + (b.goal.y != null ? Math.abs(b.goal.y - p.y) : 0); b.progT = M.t; }
      else if (d + (b.goal.y != null ? Math.abs(b.goal.y - p.y) : 0) < b.progD - 1) { b.progD = d + (b.goal.y != null ? Math.abs(b.goal.y - p.y) : 0); b.progT = M.t; }
      else if (M.t - b.progT > 6 && d > 3) { giveUp(M, b); b.progG = null; wish = null; }
      if (b.mode === "loot" && d < 1.7) {
        if (b.goal.slot >= 0 && inv.slot !== b.goal.slot) inp.slot = b.goal.slot;
        inp.interact = true; inp.target = b.goal.crate ? { crate: b.goal.crate } : { item: b.goal.item }; b.goal = null; b.lootG = null; b.lootT = 0; b.think = Math.min(b.think, 0.05);
      }
      if (b.mode === "vehicle" && b.goal) {
        const v = b.goal.veh;
        if (v.dead || v.driver || M.t > b.vehGiveUp) { b.goal = null; b.mode = "rotate"; b.vehT = M.t + 15; }
        else if (d < 2.8) { inp.interact = true; b.goal = b.rotGoal; b.vehStuck = 0; }
        else b.goal = { x: v.x, z: v.z, veh: v };
      }
      if (b.mode === "board" && b.goal && b.goal.veh) {
        const v = b.goal.veh;
        if (v.dead || v.driver == null || Math.abs(v.speed) > 6 || !canBoard(M, p, v)) { b.goal = null; b.mode = "wander"; b.boardT = M.t + 8; b.think = 0; }
        else if (d < (v.water ? 4.6 : 3.2)) { inp.interact = true; inp.target = { veh: v }; b.goal = null; b.boardT = M.t + 4; }
        else { b.goal = { x: v.x, z: v.z, veh: v }; sprint = true; }
      }
      if (b.mode === "investigate" && b.goal) { sprint = d > 35; if (d < (b.goal.stop || 6)) { wish = null; inp.crouch = b.pers.caut > 0.6; } }
    }
    if (M.mode === "br" && M.chopper && !M.chopper.dead && !b.enemy && !p.act && b.chopperTgt) {
      const ch = M.chopper, dCh = Math.hypot(ch.x - p.x, ch.z - p.z);
      if (dCh <= 140) {
        if (!w || (w.mag <= 0 && inv.ammo[WEAPONS[w.id].ammo] <= 0)) {
          const os = inv.slot === 0 ? 1 : 0, ow = inv.w[os];
          if (ow && (ow.mag > 0 || inv.ammo[WEAPONS[ow.id].ammo] > 0) && b.swapCd <= 0) { inp.slot = os; b.swapCd = 1.0; }
        } else {
          const Wd = WEAPONS[w.id], dx = ch.x - p.x, dz = ch.z - p.z, ey = eyeY(p);
          const wantY = Math.atan2(-dx, -dz), wantP = Math.atan2(ch.y + 1.0 - ey, Math.max(0.1, dCh));
          inp.yaw = wantY - p.recY * b.rc;
          inp.pitch = clamp(wantP - p.recP * b.rc, -1.4, 1.4);
          b.aimY = inp.yaw; b.aimP = inp.pitch;
          inp.ads = true; face = true; sprint = false;
          if (w.mag <= 0) {
            if (inv.ammo[Wd.ammo] > 0) inp.reload = true;
          } else if (p.swapT <= 0) {
            if (Wd.auto) {
              if (b.chBurst > 0) {
                inp.fire = true;
                if (p.shotN !== b.chShotN) { b.chShotN = p.shotN; b.chBurst--; if (b.chBurst <= 0) b.burstCd = 0.35 + b.rng() * 0.35; }
              } else if (b.burstCd <= 0) {
                b.chBurst = 4 + (b.rng() * 4 | 0); b.chShotN = p.shotN; inp.fire = true;
              }
            } else if (b.burstCd <= 0 && p.cd <= 0 && !p.trig) {
              inp.fire = true; b.burstCd = 60 / Wd.rpm + 0.14;
            }
          }
        }
      }
    }
  }
  steer(M, p, b, inp, wish, face, sprint, dt);
}
// combat: human-ish aim (reaction, spring flicks with overshoot, settling error, lag on movers, imperfect recoil control),
// fire discipline by range, reload/swap logic, and the tactic chosen in fightPlan
function combat(M, p, b, inp, dt) {
  const D = b.diff, P = b.pers, q = b.enemy, inv = p.inv;
  if (q.st === "dead" || (q.st === "pit" && p.st !== "pit")) { b.enemy = null; return null; }
  b.losT -= dt;
  if (b.losT <= 0) {
    b.losT = 0.1 + b.rng() * 0.05;
    const v = canSee(M, p, q);
    if (v && !b.vis && M.t - b.seenT > 0.6) { b.react = Math.max(b.react, D.react * 0.45); newError(b, p, q, 0.6); }
    b.vis = v; if (v) { b.seenT = M.t; remember(M, b, q); }
  }
  const vis = b.vis, m = b.mem;
  const tx = vis ? q.x : m.x, tz = vis ? q.z : m.z, ty = vis ? q.y : m.y;
  const dx = tx - p.x, dz = tz - p.z, d = Math.max(0.1, Math.hypot(dx, dz)), ey = eyeY(p);
  // aim point: head or chest, lagging a moving target a little (less the longer we track)
  const h = q.st === "down" ? 0.45 : q.st === "veh" ? 1.0 : q.crouch ? (b.hsAim ? 1.12 : 0.8) : (b.hsAim ? 1.62 : 1.15);
  const lag = vis ? D.lag * (1 - Math.min(b.trackT / 3, 0.3)) : 0;
  const ax = tx - (vis ? q.vx * lag : 0) - p.x, az = tz - (vis ? q.vz * lag : 0) - p.z;
  let wantY = Math.atan2(-ax, -az); const wantP = Math.atan2(ty + h - ey, Math.hypot(ax, az));
  if (b.tac === "hunt" && !vis && d < 12) wantY += Math.sin(M.t * 1.4 + p.id) * 0.75; // check the angles around the last spot
  // aim spring with target-rate feed-forward (tracks smooth movers; big flicks overshoot a little)
  const wn = 16 * D.track, z = D.damp, eY = wrapA(wantY - b.aimY), eP = wantP - b.aimP, vmax = 12 * D.track;
  const rY = b.pwY != null && b.pwQ === q ? clamp(wrapA(wantY - b.pwY) / dt, -3, 3) : 0, rP = b.pwY != null && b.pwQ === q ? clamp((wantP - b.pwP) / dt, -3, 3) : 0;
  b.pwY = wantY; b.pwP = wantP; b.pwQ = q;
  b.vY = clamp(b.vY + (wn * wn * eY + 2 * z * wn * (rY - b.vY)) * dt, -vmax, vmax); b.vP = clamp(b.vP + (wn * wn * eP + 2 * z * wn * (rP - b.vP)) * dt, -vmax, vmax);
  b.aimY = wrapA(b.aimY + b.vY * dt); b.aimP += b.vP * dt;
  b.trackT += dt;
  const k = Math.exp(-dt * D.settle * (p.moveSpd > 3 ? 0.6 : 1) * (q.moveSpd > 3 ? 0.7 : 1)); b.errY *= k; b.errP *= k;
  const sway = D.aimErr * D2R * 0.3 * (p.moveSpd > 2.5 ? 1.8 : 1) * (p.adsT > 0.5 ? 0.75 : 1) * (p.crouch ? 0.8 : 1);
  inp.yaw = b.aimY + b.errY + Math.sin(M.t * 2.3 + p.id) * sway - p.recY * b.rc;
  inp.pitch = clamp(b.aimP + b.errP + Math.sin(M.t * 1.7 + p.id * 2) * sway * 0.6 - p.recP * b.rc, -1.4, 1.4);
  // weapon handling
  const w = curWeapon(p), os = inv.slot === 0 ? 1 : 0, ow = inv.w[os];
  const oUsable = ow && (ow.mag > 0 || inv.ammo[WEAPONS[ow.id].ammo] > 0);
  if (!w) { if (oUsable && b.swapCd <= 0) { inp.slot = os; b.swapCd = 1; } else if (!oUsable && inv.slot !== 2 && d < 6) inp.slot = 2; }
  if (inv.slot === 2 && vis && d < 2.2) inp.fire = Math.floor(M.t * 3) % 2 === 0;
  if (w) {
    const Wd = WEAPONS[w.id], res = inv.ammo[Wd.ammo];
    if (w.mag === 0) {
      if (ow && ow.mag > 0 && (vis || M.t - b.seenT < 1) && d < 25 && b.swapCd <= 0) { inp.slot = os; b.swapCd = 1.2; }
      else if (!p.act && res > 0) inp.reload = true;
      else if (oUsable && b.swapCd <= 0 && res <= 0) { inp.slot = os; b.swapCd = 1.2; }
    } else if (!vis && !p.act && w.mag < Wd.mag * 0.55 && M.t - b.seenT > 0.8 && res > 0) inp.reload = true;
    else if (b.wantSlot != null && b.wantSlot !== inv.slot && b.swapCd <= 0 && !(p.act && p.act.k === "reload") && b.burstLen === 0) { inp.slot = b.wantSlot; b.swapCd = 1.6; }
    inp.ads = d > 10 && Wd.cls !== "Shotgun";
    const maxR = Wd.cls === "Shotgun" ? Wd.r1 * 1.2 : Math.min(Wd.r1 * 1.7 + 20, D.spot * 1.4);
    const busy = p.act && p.act.k !== "reload" && d > 15; // finish the plate unless they're on top of us
    if (vis && b.react <= 0 && w.mag > 0 && d < maxR && p.swapT <= 0 && !busy) {
      const trueY = Math.atan2(-(q.x - p.x), -(q.z - p.z)), trueP = Math.atan2(q.y + h - ey, d);
      const tol = Math.atan2(0.45, d) * (1.7 - D.acc * 0.7) + 0.004;
      const onT = Math.abs(wrapA(inp.yaw + p.recY - trueY)) < tol * 1.3 && Math.abs(inp.pitch + p.recP - trueP) < tol * 1.8;
      if (Wd.auto) {
        if (b.burstLen > 0) {
          inp.fire = true;
          if (p.shotN - b.shotN0 >= b.burstLen || p.shotN < b.shotN0) { b.burstLen = 0; inp.fire = false; b.burstCd = (d < 10 ? 0.06 : 0.14 + d / 240) + b.rng() * 0.25 / D.acc; newError(b, p, q, 0.45); b.hsAim = b.rng() < headChance(b, Wd, d, q); b.rc = D.rcomp * (0.8 + b.rng() * 0.4); }
        } else if (b.burstCd <= 0 && onT) {
          b.burstLen = d < 10 ? 30 : d < 25 ? D.burst + 3 : d < 50 ? D.burst : 1 + (b.rng() < 0.5 ? 1 : 0); b.shotN0 = p.shotN; inp.fire = true;
        }
      } else if (b.burstCd <= 0 && onT && p.cd <= 0 && !p.trig) {
        inp.fire = true;
        const extra = Wd.cls === "Sniper" ? 0.45 : Wd.cls === "DMR" ? 0.16 : Wd.cls === "Shotgun" ? 0.02 : 0.08;
        b.burstCd = 60 / Wd.rpm + extra + d / 320 + b.rng() * 0.2 / D.acc; newError(b, p, q, 0.25); b.hsAim = b.rng() < headChance(b, Wd, d, q);
      }
    } else if (b.burstLen > 0 && (!vis || w.mag === 0)) b.burstLen = 0;
  }
  // grenade over cover
  if (b.wantFrag && inv.frag > 0 && !p.act && !vis) {
    b.wantFrag = false; b.grenT = M.t + 9 + b.rng() * 8;
    inp.throw = "frag"; inp.yaw = Math.atan2(-dx, -dz) + (b.rng() - 0.5) * 0.08; inp.pitch = throwPitch(d * (0.92 + b.rng() * 0.16));
    b.aimY = inp.yaw;
  }
  // patch up / stim / reload when safe or taking cover
  const canStim = !p.act && !inp.fire && !inp.reload && !inp.throw && (inv.stim || 0) > 0 && (p.hp < 70 || (p.inGas && p.hp < 85));
  const safe = !vis && M.t - b.seenT > 0.6 && (b.tac === "retreat" || (b.tac === "cover" && !b.peeking) || M.t - b.seenT > 2.5);
  if (canStim && (p.inGas || b.tac === "retreat" || (b.tac === "cover" && !b.peeking) || safe)) {
    inp.heal = "stim";
  } else if (safe && !p.act && !inp.fire && !inp.reload && !inp.throw) {
    if (!plateMax(p) && inv.plate > 0 && armor(p) < 150) inp.heal = "plate";
    else if (p.hp < 80 && inv.medkit + inv.bandage > 0) inp.heal = "heal";
  }
  if (p.act && p.act.k === "plate") inp.plateHold = true;
  // movement
  const fx = dx / d, fz = dz / d, [lo, hi] = b.ideal;
  b.strafeT -= dt;
  if (b.strafeT <= 0) {
    b.strafeT = (0.3 + b.rng() * 0.8) / Math.sqrt(D.strafe);
    if (b.rng() < 0.65) b.strafe = -b.strafe;
    b.still = b.rng() < (1 - D.strafe) * 0.45;
    b.crouchT = d < 30 && b.rng() < 0.12 + 0.18 * P.agg * D.strafe ? M.t + 0.25 + b.rng() * 0.35 : 0;
  }
  let wish = null, sprint = false, faceMove = false;
  const strafeWish = (along, side) => [fx * along - fz * b.strafe * side, fz * along + fx * b.strafe * side];
  if (b.tac === "cover" && b.cover) {
    const c = b.cover, dc = Math.hypot(c.x - p.x, c.z - p.z);
    if (!b.peeking) {
      if (dc > 0.8) { wish = toward(p, c.x, c.z); sprint = !vis && dc > 3; faceMove = !vis && dc > 3; }
      if (c.low || dc <= 0.8) inp.crouch = c.low;
      b.hideT -= dt;
      if (b.hideT <= 0 && !p.act && dc < 1.5) { b.peeking = true; b.peekT = 0.9 + b.rng() * 1.3 + P.agg * 0.6; }
    } else {
      if (c.px != null) { const dp = Math.hypot(c.px - p.x, c.pz - p.z); if (dp > 0.4) wish = toward(p, c.px, c.pz); }
      else if (!c.low) wish = strafeWish(0, 0.8);
      b.peekT -= dt;
      if (b.peekT <= 0 || (M.t - p.hurtT < 0.15 && b.rng() < 0.08 + P.caut * 0.1)) { b.peeking = false; b.hideT = 0.5 + b.rng() * (0.6 + P.caut * 1.2); }
    }
    if (d < 7) wish = strafeWish(-0.3, 0.9);
  } else if (b.tac === "retreat") {
    const c = b.cover;
    if (c && Math.hypot(c.x - p.x, c.z - p.z) > 0.8) { wish = toward(p, c.x, c.z); inp.crouch = false; }
    else if (!c) wish = strafeWish(-1, 0.5);
    else inp.crouch = c.low || !vis;
    sprint = !vis; faceMove = !vis && wish != null;
    // no cover in sight while hurt and seen: smoke ourselves
    if (!c && vis && inv.smoke > 0 && M.t > b.smokeT && d > 12) { b.smokeT = M.t + 18; inp.throw = "smoke"; inp.yaw = Math.atan2(-dx, -dz); inp.pitch = -0.15; }
  } else if (b.tac === "push") {
    const n = navPoint(M, p, tx, tz, q.y); wish = toward(p, n.x, n.z);
    const l = Math.hypot(wish[0], wish[1]) || 1; wish[0] /= l; wish[1] /= l;
    if (vis && d > 4) { wish[0] += -fz * b.strafe * 0.45; wish[1] += fx * b.strafe * 0.45; }
    if (q.st === "down" && d < 3) wish = null;
    sprint = !vis && d > 8; faceMove = sprint;
  } else if (b.tac === "hunt") {
    const hold = P.agg > 0.6 ? 2 : Math.max(4, hi * 0.5);
    if (d > hold) { const n = navPoint(M, p, tx, tz, q.y); wish = toward(p, n.x, n.z); sprint = d > 30 && P.caut < 0.7; faceMove = sprint; }
    inp.crouch = d <= hold && P.caut > 0.6;
  } else {
    const along = d > hi ? 1 : d < lo ? -1 : 0;
    wish = b.still ? (along ? strafeWish(along, 0) : null) : strafeWish(along, 0.85);
    inp.crouch = M.t < b.crouchT;
    if (!vis && M.t - b.seenT > 0.5) { const n = navPoint(M, p, tx, tz, q.y); wish = toward(p, n.x, n.z); }
  }
  // Pit Overtime: steer toward and hold center flag while aiming/shooting at opponent
  if (b.pitOt && M.W.pit) {
    const pit = M.W.pit, dp = Math.hypot(pit.x - p.x, pit.z - p.z);
    if (dp > 1.8) { wish = toward(p, pit.x, pit.z); if (!vis && dp > 3) inp.ads = false; sprint = dp > 5 && !inp.ads && !inp.fire; inp.crouch = false; }
    else wish = [(pit.x - p.x) * 0.8 - fz * b.strafe * 0.4, (pit.z - p.z) * 0.8 + fx * b.strafe * 0.4];
    faceMove = false;
  }
  if (inp.throw) return { wish, face: true, sprint: false };
  if (faceMove && !p.act) { inp.ads = false; return { wish, face: false, sprint }; }
  if (p.act && p.act.k !== "reload") inp.ads = false;
  return { wish, face: true, sprint: b.pitOt ? sprint : false };
}
function headChance(b, Wd, d, q) {
  if (q.st === "down") return 0;
  return b.diff.hs * (Wd.cls === "Sniper" || Wd.cls === "DMR" || Wd.cls === "Revolver" ? 1.5 : 1) * (d > 70 ? 0.6 : 1) * (b.pers.kind === "sniper" ? 1.2 : 1);
}
// grenade pitch for a flat throw distance (sim: speed 19 + 3.5 up, gravity 18, launch = pitch + 0.12)
function throwPitch(d) {
  let best = 0, be = 1e9;
  for (let a = 0.05; a < 0.8; a += 0.025) { const vx = 19 * Math.cos(a), vy = 19 * Math.sin(a) + 3.5, t = (vy + Math.sqrt(vy * vy + 54)) / 18, e = Math.abs(vx * t - d); if (e < be) { be = e; best = a; } }
  return best - 0.12;
}

// shared movement: look direction, obstacle avoidance, stuck handling
function steer(M, p, b, inp, wish, face, sprint, dt) {
  if (!face) {
    // glance around while travelling; look toward anything heard close by
    b.glanceT -= dt;
    if (b.glanceT <= 0) { b.glanceT = 2.5 + b.rng() * 4; b.glanceE = M.t + 0.35 + b.rng() * 0.45; b.glanceA = (b.rng() < 0.5 ? -1 : 1) * (0.7 + b.rng() * 1.0); }
  }
  let my = null;
  if (wish) {
    let wx = wish[0], wz = wish[1]; const wl = Math.hypot(wx, wz);
    if (wl > 0.01) {
      wx /= wl; wz /= wl;
      let a = Math.atan2(wx, wz);
      if (M.t < b.detT) a += b.detA;
      else if (blocked(M, p, a)) { for (const da of [0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) if (!blocked(M, p, a + da)) { b.detA = da; b.detT = M.t + 0.5; a += da; break; } }
      wx = Math.sin(a); wz = Math.cos(a); my = Math.atan2(-wx, -wz);
      b.stuckT += dt;
      if (b.stuckT > 1.2) {
        const moved = Math.hypot(p.x - b.lastX, p.z - b.lastZ); b.stuckT = 0; b.lastX = p.x; b.lastZ = p.z;
        if (moved < 0.8) { b.stuckN++; inp.jump = true; b.detA = (b.rng() < 0.5 ? 1 : -1) * (1 + b.rng()); b.detT = M.t + 1.0; if (b.stuckN > 4) { giveUp(M, b); b.stuckN = 0; b.cover = null; } }
        else b.stuckN = 0;
      }
    }
  }
  if (!face) {
    let y = my != null ? my : b.lookY;
    const heardNear = b.heard && M.t - b.heardT < 1.5 && b.heardD < 40 && b.mode !== "rotate";
    if (heardNear) { y = Math.atan2(-(b.heard.x - p.x), -(b.heard.z - p.z)); sprint = false; }
    else if (M.t < b.glanceE && !b.gasUrgent) y += b.glanceA;
    else if (my == null && (b.mode === "hold" || b.mode === "investigate")) y += Math.sin(M.t * 0.6 + p.id) * 0.02;
    inp.yaw = y; inp.pitch = 0; b.aimY = y; b.aimP = 0; b.vY = 0; b.vP = 0;
  }
  if (my != null) {
    const fx = -Math.sin(inp.yaw), fz = -Math.cos(inp.yaw), rx = Math.cos(inp.yaw), rz = -Math.sin(inp.yaw), wx = -Math.sin(my), wz = -Math.cos(my);
    inp.mz = wx * fx + wz * fz; inp.mx = wx * rx + wz * rz;
    inp.sprint = sprint && inp.mz > 0.7;
  }
  b.lookY = inp.yaw;
}
function giveUp(M, b) {
  const g = b.goal; if (!g) return;
  if (g.item) M.claims.set(g.item.id, { id: -1, t: M.t + 60 });
  if (g.crate) M.claims.set("c" + g.crate.id, { id: -1, t: M.t + 60 });
  if (g.veh) M.claims.set("v" + g.veh.id, { id: -1, t: M.t + 60 });
  if (g.pingT != null) b.pingSkipT = g.pingT;
  if (g === b.rotGoal) b.rotGoal = null;
  b.goal = null; b.lootG = null; b.lootT = 0; b.wanderT = 0; b.wp = null; b.detA = (b.rng() < 0.5 ? 1 : -1) * 1.5; b.detT = M.t + 1.5;
}
function toward(p, x, z) { return [x - p.x, z - p.z]; }
function blocked(M, p, a) {
  const px = p.x + Math.sin(a) * 1.1, pz = p.z + Math.cos(a) * 1.1;
  boxesNear(M.W, px, pz, 0.35, _bx);
  for (const bx of _bx) if (!bx.stair && bx.y1 > p.y + 0.6 && bx.y0 < p.y + 1.7) return true;
  if (terrainH(M.W, px, pz) < -1 && terrainH(M.W, p.x, p.z) > -1) return true;
  if (groundAt(M.W, px, pz, p.y + 0.5) < p.y - 9) return true;
  return false;
}
// route through doorways when entering/leaving buildings
function navPoint(M, p, gx, gz, gy) {
  const W = M.W, cb = buildingAt(W, p.x, p.z), gb = buildingAt(W, gx, gz);
  // multi-storey (Mason Heights) blocks: climb/descend the stair core first
  if (cb && cb.lv && (gy != null || cb !== gb)) { const sw = stairWaypoint(cb, p.x, p.y, p.z, gx, gy, gz); if (sw) return sw; }
  if (cb === gb) return { x: gx, z: gz };
  const bld = cb || gb, leaving = !!cb && cb !== gb;
  if (!bld || !bld.doors.length) return { x: gx, z: gz };
  let best = null, bd = 1e9;
  for (const d of bld.doors) { const dd = Math.hypot(d.x - p.x, d.z - p.z) + Math.hypot(d.x - gx, d.z - gz) * 0.5; if (dd < bd) { bd = dd; best = d; } }
  const out = { x: best.x + best.ox * 1.8, z: best.z + best.oz * 1.8 }, inn = { x: best.x - best.ox * 1.4, z: best.z - best.oz * 1.4 };
  if (leaving) { const dIn = Math.hypot(inn.x - p.x, inn.z - p.z); return dIn > 0.9 && Math.hypot(best.x - p.x, best.z - p.z) > 0.8 ? inn : out; }
  const dOut = Math.hypot(out.x - p.x, out.z - p.z);
  return dOut > 1.0 && Math.hypot(best.x - p.x, best.z - p.z) > 0.8 ? out : inn;
}
