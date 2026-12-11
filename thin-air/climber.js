// THIN AIR — one climber: state + movement controller. DOM-free.
// The same controller runs the local player and the AI teammates; only the input source differs
// (per-climber input objects, so online co-op can plug a remote input source in later).
//
// Input object (all optional):
//   mx, mz     world-space desired move (|m| <= 1)
//   ax, ay     raw strafe / forward axes (-1..1) — ladder balance uses ax, ladder walking uses ay
//   stepL, stepR  edge presses (kick-step feet / front-point axes), LMB / RMB
//   brace      held (Shift)       jump  edge (Space)     haul  held (R)
//
// Modes (contract): walk | climb | ladder | fall | arrest | brace | down | rest | summit | emote
// c.gait: 'walk' | 'kick' | 'front' (mode 'climb' = kick or front)

import { clamp, lerp, damp, wrapAngle, yawOf, DEG } from "./util.js?v=20261210164520";
import { altOf } from "./mountain.js?v=20261210164520";
import { initOxygen } from "./oxygen.js?v=20261210164520";

export const GAIT = { KICK_FROM: 36, FRONT_FROM: 61, HYST: 3 };
export const KICK = { T: 0.55, T_HYP: 0.25, WIN: 0.17, RUSH: 0.2, BAD: 0.26, DECAY: 0.3, SLIP_WINDOW: 0.42 };
export const FRONT = { SWING: 0.5, REACH: 0.5, ROCK_FAIL: 0.25 };

export function createClimber(o) {
  const c = {
    id: o.id, name: o.name || `Climber ${o.id}`, isLocal: !!o.isLocal, isBot: !o.isLocal,
    look: o.look || { suit: 0xff6a3d, accent: 0x1f3b73, helmet: 0xffffff, pack: 0x333333, pattern: 0 },
    x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, speed: 0,
    mode: "walk", gait: "walk", grounded: true, slope: 0, surface: "snow",
    axeL: 0, axeR: 0, stepPhase: 0,
    hands: { L: null, R: null }, feet: { L: null, R: null },
    o2: 1, o2Flow: 0, hypoxia: 0, stamina: 1, ropeTension: 0, slipping: false, breath: Math.random(),
    emote: null, ping: null,
    // ---- core extras (see CONTRACT.md "Climber extras")
    idx: o.idx ?? 0, skill: o.skill ?? 0.8, personality: o.personality || 0,
    exertion: 0, slipRisk: 0, slipT: 0,
    brace: false, braceStart: -1, braceT: 0,
    clip: null, ladder: null, fall: null, down: null, arrest: null, jump: null,
    busy: 0, busyKind: null, busyCb: null,
    kick: { last: -9, side: 0, combo: 0, pend: 0, rate: 2, dir: [0, -1], autoT: 0, lastQ: null, lastQT: -9 },
    front: { queue: null, autoT: 0, pend: 0, rate: 2, dir: [0, -1], next: "L" },
    routeS: 0, crumbs: [], crumbPL: 0,
    idleT: 0, crackT: 0, cornT: 0, stepAcc: 0, emoteT: 0, wideStep: 0,
    ropeTug: 0,
  };
  initOxygen(c, 1, 0, o.spares ?? 1);
  return c;
}

export function placeClimber(c, x, z, M, yaw = 0) {
  c.x = x; c.z = z; c.y = M.height(x, z); c.yaw = yaw;
  c.vx = c.vy = c.vz = 0; c.speed = 0;
  c.mode = "walk"; c.gait = "walk"; c.grounded = true;
  c.fall = c.down = c.arrest = c.ladder = c.jump = c.clip = null;
  c.slipping = false; c.slipRisk = 0; c.busy = 0; c.axeL = c.axeR = 0;
  c.kick.pend = 0; c.front.pend = 0; c.brace = false;
  c.crumbs.length = 0; c.crumbPL = 0;
}

const SURF_MU = { snow: 0.3, ice: 0.09, rock: 0.4, crevasse: 0.3, cornice: 0.3 };

/** Main per-step update. W = world context from sim.js. */
export function stepClimber(c, inp, dt, W) {
  const px = c.x, py = c.y, pz = c.z;
  c.breath = (c.breath + dt * (0.24 + 0.5 * c.exertion + 0.4 * c.hypoxia)) % 1;
  if (c.emoteT > 0) { c.emoteT -= dt; if (c.emoteT <= 0) { c.emote = null; if (c.mode === "emote") c.mode = "walk"; } }
  if (c.wideStep > 0) c.wideStep -= dt;
  switch (c.mode) {
    case "fall":
    case "arrest":
      break; // driven by the sim's fall system
    case "down":
      stepDown(c, inp, dt, W);
      break;
    case "summit":
      c.exertion = damp(c.exertion, 0.1, 1, dt);
      c.stamina = Math.min(1, c.stamina + dt * 0.05);
      break;
    default:
      stepActive(c, inp, dt, W);
  }
  c.vx = (c.x - px) / dt; c.vy = (c.y - py) / dt; c.vz = (c.z - pz) / dt;
  c.speed = Math.hypot(c.vx, c.vz);
  c.stamina = clamp(c.stamina);
  // breadcrumb trail (followers tread in the footsteps of the climber ahead)
  const last = c.crumbs[c.crumbs.length - 1];
  if (c.mode !== "fall" && c.mode !== "down" && c.mode !== "arrest" && (!last || Math.hypot(c.x - last.x, c.y - last.y, c.z - last.z) > 0.5)) {
    if (last) c.crumbPL += Math.hypot(c.x - last.x, c.y - last.y, c.z - last.z);
    c.crumbs.push({ x: c.x, y: c.y, z: c.z, pl: c.crumbPL, lad: c.mode === "ladder" ? c.ladder.L.id : null });
    if (c.crumbs.length > 160) c.crumbs.shift();
  }
}

function stepActive(c, inp, dt, W) {
  const M = W.M;
  if (c.busy > 0) {
    c.busy -= dt;
    c.exertion = damp(c.exertion, 0.15, 1.5, dt);
    c.stamina = Math.min(1, c.stamina + dt * 0.03);
    if (c.busy <= 0) {
      c.busy = 0;
      const cb = c.busyCb; c.busyCb = null; c.busyKind = null;
      cb && cb();
    }
    return;
  }
  // brace
  const brace = !!inp.brace;
  if (brace && !c.brace) { c.brace = true; c.braceStart = W.t; }
  if (!brace) c.brace = false;
  c.braceT = c.brace ? W.t - c.braceStart : 0;

  if (c.slipping) {
    c.slipT -= dt;
    if (c.brace) {
      c.slipping = false;
      c.slipRisk = 0.35;
      W.event("recover", { id: c.id });
      if (c.isLocal) W.toast("Caught it — axe in!", "good");
    } else if (c.slipT <= 0) {
      c.slipping = false;
      W.startFall(c, "slip");
      return;
    }
  }
  if (c.mode === "ladder") { stepLadder(c, inp, dt, W); return; }

  const n = M.normal(c.x, c.z);
  const slope = Math.acos(clamp(n[1], -1, 1)) / DEG;
  c.slope = slope;
  c.surface = M.surface(c.x, c.z);
  let gait = c.gait;
  if (!c.jump) {
    if (gait === "walk") { if (slope > GAIT.KICK_FROM + GAIT.HYST) gait = slope > GAIT.FRONT_FROM + GAIT.HYST ? "front" : "kick"; }
    else if (gait === "kick") { if (slope < GAIT.KICK_FROM - GAIT.HYST) gait = "walk"; else if (slope > GAIT.FRONT_FROM + GAIT.HYST) gait = "front"; }
    else if (slope < GAIT.FRONT_FROM - GAIT.HYST) gait = slope < GAIT.KICK_FROM - GAIT.HYST ? "walk" : "kick";
  }
  if (gait !== c.gait) changeGait(c, gait);

  const mv = Math.hypot(inp.mx || 0, inp.mz || 0);
  const dir = mv > 0.05 ? [inp.mx / mv, inp.mz / mv] : null;
  const amt = Math.min(1, mv);
  // uphill direction (horizontal part of the normal points downhill)
  const hl = Math.hypot(n[0], n[2]) || 1;
  const up = [-n[0] / hl, -n[2] / hl];

  if (c.brace && !c.jump) {
    c.mode = c.gait === "front" ? "climb" : "brace";
    c.exertion = damp(c.exertion, 0.3, 2, dt);
    c.stamina -= dt * 0.004;
    if (c.gait !== "front") { c.axeL = 2; c.axeR = 0; }
    c.slipRisk = Math.max(0, c.slipRisk - dt * 0.6);
    c.kick.pend = 0; c.front.pend = 0;
    return;
  }
  if (c.mode === "brace") c.mode = c.gait === "walk" ? "walk" : "climb";

  if (c.gait === "walk") stepWalk(c, inp, dt, W, dir, amt);
  else if (c.gait === "kick") stepKick(c, inp, dt, W, dir, amt, up);
  else stepFront(c, inp, dt, W, dir, amt, up);
  if (c.mode === "fall") return;

  // ---- post-move world checks
  postMove(c, inp, dt, W, dir);
}

function changeGait(c, g) {
  c.gait = g;
  c.kick.pend = 0; c.front.pend = 0; c.kick.combo = 0;
  if (g === "front") { c.axeL = 2; c.axeR = 2; c.front.queue = null; }
  else { c.axeL = 0; c.axeR = 0; }
  c.mode = g === "walk" ? "walk" : "climb";
}

function speedFactors(c, W) {
  const alt = altOf(c.y);
  const fAlt = 1 - 0.25 * clamp((alt - 5100) / 3440);
  const fHyp = 1 - 0.32 * c.hypoxia;
  const fSt = 0.55 + 0.45 * c.stamina;
  return fAlt * fHyp * fSt * W.diff.speed;
}

function tryMove(c, nx, nz, W) {
  const M = W.M;
  // visible open crevasses block (walk around or take the ladder); hidden ones are handled in postMove
  const cv = M.crevasseAt(nx, nz, true, 0.25);
  if (cv && !c.jump) {
    const st = W.crev(cv.id);
    if (!cv.hidden && st) {
      // slide along the crevasse edge
      const cx = M.crevasseAt(nx, c.z, true, 0.25), cz = M.crevasseAt(c.x, nz, true, 0.25);
      if (!cx || cx.hidden) { c.x = nx; return true; }
      if (!cz || cz.hidden) { c.z = nz; return true; }
      return false;
    }
  }
  c.x = nx; c.z = nz;
  return true;
}

function stepWalk(c, inp, dt, W, dir, amt) {
  const M = W.M;
  c.axeL = 0; c.axeR = 0;
  // jump / step-up
  if (inp.jump && !c.jump && c.stamina > 0.12) {
    c.jump = { t: 0, vy: 3.3, y: 0, dir: dir || [-Math.sin(c.yaw), -Math.cos(c.yaw)], v: Math.max(1.6, c.speed + 1.6) };
    c.stamina -= 0.05;
    W.event("jump", { id: c.id });
  }
  if (c.jump) {
    const J = c.jump;
    J.t += dt; J.vy -= 9.8 * dt; J.y += J.vy * dt;
    tryMove(c, c.x + J.dir[0] * J.v * dt, c.z + J.dir[1] * J.v * dt, W);
    const g = M.height(c.x, c.z);
    c.y = Math.max(g, c.y + J.vy * dt);
    c.grounded = false;
    if ((J.t > 0.12 && c.y <= g + 0.02) || J.t > 1.2) { c.y = g; c.jump = null; c.grounded = true; c.wideStep = 0.2; }
    c.mode = "walk";
    return;
  }
  c.grounded = true;
  if (!dir || amt < 0.05) {
    c.idleT += dt;
    c.mode = c.idleT > 2.5 ? "rest" : "walk";
    c.stamina += dt * 0.075 * (1 - 0.5 * c.hypoxia) * (c.mode === "rest" ? 1.3 : 1);
    c.exertion = damp(c.exertion, 0.08, 1.2, dt);
    c.y = M.height(c.x, c.z);
    return;
  }
  c.idleT = 0;
  c.mode = "walk";
  const grade = M.gradeAlong(c.x, c.z, dir[0], dir[1]);
  const fSlope = grade > 0 ? 1 / (1 + 1.25 * grade) : 1 / (1 + 0.5 * -grade);
  const surfF = c.surface === "ice" ? 0.86 : c.surface === "rock" ? 0.9 : 1;
  // adrenaline dash out from under falling ice
  const dash = W.inShadow && W.inShadow(c) ? 1.8 : 1;
  const v = 2.2 * amt * fSlope * surfF * speedFactors(c, W) * dash;
  tryMove(c, c.x + dir[0] * v * dt, c.z + dir[1] * v * dt, W);
  c.y = M.height(c.x, c.z);
  c.yaw = c.yaw + wrapAngle(yawOf(dir[0], dir[1]) - c.yaw) * Math.min(1, dt * 8);
  const prev = c.stepPhase;
  c.stepPhase = (c.stepPhase + (v * dt) / 1.5) % 1;
  if ((prev < 0.5 && c.stepPhase >= 0.5) || c.stepPhase < prev) W.event("step", { id: c.id, surface: c.surface });
  const ex = clamp((v / 2.2) * (0.35 + 2.2 * Math.max(0, grade)));
  c.exertion = damp(c.exertion, ex, 1.0, dt);
  c.stamina -= dt * 0.0032 * ex * (1 + c.hypoxia);
  if (ex < 0.35) c.stamina += dt * 0.02;
}

function surfaceStep(c, d, dir, W) {
  // move d metres along the surface in horizontal direction dir
  const M = W.M;
  const g = M.gradeAlong(c.x, c.z, dir[0], dir[1], 0.8);
  const h = d / Math.sqrt(1 + g * g);
  tryMove(c, c.x + dir[0] * h, c.z + dir[1] * h, W);
  c.y = M.height(c.x, c.z);
}

function slipCheck(c, W) {
  if (c.slipRisk >= 1 && !c.slipping) {
    c.slipRisk = 0;
    c.slipping = true;
    c.slipT = KICK.SLIP_WINDOW * W.diff.win;
    W.event("slip", { id: c.id });
    if (c.isLocal) W.toast("Slipping — BRACE!", "warn");
  }
}

function stepKick(c, inp, dt, W, dir, amt, up) {
  c.mode = "climb";
  c.grounded = true;
  const K = c.kick;
  const now = W.t;
  if (K.pend > 0) {
    const d = Math.min(K.pend, dt * K.rate);
    K.pend -= d;
    surfaceStep(c, d, K.dir, W);
  } else c.y = W.M.height(c.x, c.z);
  const sdir = dir || up;
  const T = (KICK.T + KICK.T_HYP * c.hypoxia) / Math.sqrt(W.diff.speed);
  const win = KICK.WIN * (1 - 0.45 * c.hypoxia) * W.diff.win;
  const press = inp.stepL ? -1 : inp.stepR ? 1 : 0;
  const both = inp.stepL && inp.stepR;
  const f = speedFactors(c, W);
  if (press) {
    const since = now - K.last;
    let q;
    if (both) q = "bad";
    else if (press === K.side && since < 1.6) q = "bad";
    else if (since < T - win) q = "rush";
    else if (since <= T + win) q = "good";
    else q = "ok";
    if (c.stamina < 0.08 && q === "good") q = "ok";
    const d = { good: 0.54 + 0.035 * Math.min(4, K.combo), ok: 0.42, rush: 0.26, bad: 0.12 }[q] * (0.75 + 0.25 * f);
    const risk = { good: 0, ok: 0, rush: KICK.RUSH, bad: KICK.BAD }[q] * (1 + c.hypoxia) / W.diff.win;
    c.slipRisk += risk * (c.surface === "ice" ? 1.25 : 1);
    K.combo = q === "good" ? K.combo + 1 : 0;
    K.last = now; K.side = press; K.lastQ = q; K.lastQT = now;
    K.pend += d; K.dir = sdir; K.rate = d / 0.24;
    K.autoT = 0;
    c.stepPhase = press < 0 ? 0.0 : 0.5;
    c.axeL = press < 0 ? 2 : 0.4; c.axeR = press > 0 ? 2 : 0.4;
    c.stamina -= 0.011 * (1 + 0.8 * c.hypoxia);
    c.exertion = Math.min(1, c.exertion + 0.08);
    W.event("step", { id: c.id, surface: c.surface, q });
    if (c.isLocal) W.stat("steps", 1);
  } else if (dir && amt > 0.3) {
    // single held key: slow, safe auto-steps
    K.autoT += dt;
    const autoInt = T * 2.0;
    if (K.autoT >= autoInt && now - K.last > autoInt * 0.9) {
      K.autoT = 0;
      K.side = -K.side || 1;
      const d = 0.38 * (0.75 + 0.25 * f);
      K.pend += d; K.dir = sdir; K.rate = d / 0.3; K.last = now; K.combo = 0; K.lastQ = "auto"; K.lastQT = now;
      c.stepPhase = K.side < 0 ? 0 : 0.5;
      c.axeL = K.side < 0 ? 2 : 0.4; c.axeR = K.side > 0 ? 2 : 0.4;
      c.stamina -= 0.008 * (1 + 0.8 * c.hypoxia);
      W.event("step", { id: c.id, surface: c.surface, q: "auto" });
    }
  } else K.autoT = 0;
  if (now - K.last > 2.5) {
    c.stamina += dt * 0.025;
    K.combo = 0;
  }
  c.exertion = damp(c.exertion, now - K.last < 1.2 ? 0.72 : 0.3, 1.2, dt);
  c.slipRisk = Math.max(0, c.slipRisk - dt * KICK.DECAY);
  if (c.stamina <= 0.02) c.slipRisk += dt * 0.08;
  slipCheck(c, W);
  const fy = yawOf(up[0], up[1]);
  c.yaw = c.yaw + wrapAngle(fy - c.yaw) * Math.min(1, dt * 6);
}

function stepFront(c, inp, dt, W, dir, amt, up) {
  c.mode = "climb";
  c.grounded = true;
  const F = c.front;
  if (F.pend > 0) {
    const d = Math.min(F.pend, dt * F.rate);
    F.pend -= d;
    surfaceStep(c, d, F.dir, W);
  } else c.y = W.M.height(c.x, c.z);
  const Ts = FRONT.SWING * (1 + 0.6 * c.hypoxia) * (c.stamina < 0.15 ? 1.6 : 1) / W.diff.speed;
  // climbing direction: up (default) or down, with some lateral drift allowed
  let fdir = up;
  if (dir) {
    const along = dir[0] * up[0] + dir[1] * up[1];
    if (along < -0.35) fdir = [-up[0], -up[1]];
    else {
      const rx = -up[1], rz = up[0];
      const lat = dir[0] * rx + dir[1] * rz;
      const fx = up[0] + rx * lat * 0.4, fz = up[1] + rz * lat * 0.4;
      const L = Math.hypot(fx, fz) || 1;
      fdir = [fx / L, fz / L];
    }
  }
  const startSwing = (side) => {
    if (side === "L") c.axeL = 0.01; else c.axeR = 0.01;
    F.next = side === "L" ? "R" : "L";
    W.event("swing", { id: c.id, side });
  };
  // swings in progress
  for (const side of ["L", "R"]) {
    const k = side === "L" ? "axeL" : "axeR";
    const v = c[k];
    if (v > 0 && v < 2) {
      let nv = v + dt / Ts;
      if (nv >= 1) {
        if (c.surface === "rock" && W.rng.chance(FRONT.ROCK_FAIL)) {
          nv = 0.02;
          W.event("skitter", { id: c.id });
          if (c.isLocal) W.toast("Axe skitters on rock — swing again", "warn");
        } else {
          nv = 2;
          W.event("axe", { id: c.id, side, surface: c.surface });
          const d = fdir === up || fdir[0] * up[0] + fdir[1] * up[1] > 0 ? FRONT.REACH : FRONT.REACH * 0.8;
          F.pend += d * (0.8 + 0.2 * speedFactors(c, W)); F.dir = fdir; F.rate = d / 0.26;
          c.stamina -= 0.012 * (1 + 0.6 * c.hypoxia);
          c.exertion = Math.min(1, c.exertion + 0.1);
          if (F.queue && F.queue !== side) { const q = F.queue; F.queue = null; c[k] = nv; startSwing(q); continue; }
        }
      }
      c[k] = nv;
    }
  }
  const both = inp.stepL && inp.stepR;
  const handle = (side) => {
    const me = side === "L" ? "axeL" : "axeR", other = side === "L" ? "axeR" : "axeL";
    if (c[me] !== 2) return; // already swinging
    if (c[other] === 2) { startSwing(side); F.autoT = 0; return; }
    if (c[other] >= 0.75) { F.queue = side; return; }
    // released the second axe while the first is still in the air: both out -> fall
    c[me] = 0; c[other] = 0;
    W.event("bothAxes", { id: c.id });
    if (c.isLocal) W.toast("Both axes out!", "bad");
    W.startFall(c, "axes");
  };
  if (both) { c.slipRisk += 0.3 / W.diff.win; handle("L"); }
  else if (inp.stepL) handle("L");
  else if (inp.stepR) handle("R");
  if (c.mode === "fall") return;
  if (!inp.stepL && !inp.stepR && dir && amt > 0.3) {
    F.autoT += dt;
    if (c.axeL === 2 && c.axeR === 2 && F.autoT > 0.55 / Math.sqrt(W.diff.speed)) { F.autoT = 0; startSwing(F.next); }
  } else if (!dir) F.autoT = 0;
  c.stamina -= dt * 0.01 * (1 + 0.5 * c.hypoxia);
  if (c.stamina <= 0.02) c.slipRisk += dt * 0.14;
  c.slipRisk = Math.max(0, c.slipRisk - dt * KICK.DECAY);
  c.exertion = damp(c.exertion, 0.85, 0.8, dt);
  slipCheck(c, W);
  const fy = yawOf(up[0], up[1]);
  c.yaw = c.yaw + wrapAngle(fy - c.yaw) * Math.min(1, dt * 6);
  // IK hints: axe tips on the wall above
  const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
  const hx = c.x - sy * 0.35, hz = c.z - cy * 0.35;
  c.hands.L = c.axeL === 2 ? [hx - cy * 0.32, c.y + 2.0, hz + sy * 0.32] : null;
  c.hands.R = c.axeR === 2 ? [hx + cy * 0.32, c.y + 2.0, hz - sy * 0.32] : null;
}

// ---------------------------------------------------------------- ladder
export function enterLadder(c, L, fromA, W) {
  c.mode = "ladder";
  c.ladder = { L, t: fromA ? 0 : 1, dir: fromA ? 1 : -1, bal: 0, balV: 0, pert: 0, vanished: false };
  c.kick.pend = 0;
  W.event("ladder", { id: c.id, on: true });
}

function stepLadder(c, inp, dt, W) {
  const Ld = c.ladder, L = Ld.L;
  const ax = L.b[0] - L.a[0], az = L.b[2] - L.a[2];
  const al = Math.hypot(ax, az) || 1;
  // forward along the ladder: raw forward axis for players, projected move for bots
  let fwd = 0;
  if (typeof inp.ay === "number" && (c.isLocal || !(inp.mx || inp.mz))) fwd = inp.ay;
  else if (inp.mx || inp.mz) fwd = ((inp.mx || 0) * ax + (inp.mz || 0) * az) / al * Ld.dir;
  fwd = clamp(fwd, -0.6, 1);
  const v = 0.72 * fwd * (1 - 0.3 * c.hypoxia) * W.diff.speed;
  Ld.t += (Ld.dir * v * dt) / L.len;
  const sigma = (0.8 + 1.5 * Math.abs(v) + 1.3 * c.hypoxia + (W.gustPush || 0) * 2) * W.diff.ladder;
  Ld.pert += (W.rng.gauss() * sigma * 2.4 - Ld.pert * 1.3) * dt;
  const balA = Ld.pert + Ld.bal * 1.15 + clamp(inp.ax || 0, -1, 1) * 3.4 - Ld.balV * 1.7;
  Ld.balV += balA * dt;
  Ld.bal += Ld.balV * dt;
  c.mode = "ladder";
  c.grounded = false;
  const t = clamp(Ld.t);
  c.x = lerp(L.a[0], L.b[0], t); c.z = lerp(L.a[2], L.b[2], t); c.y = lerp(L.a[1], L.b[1], t) + 0.08;
  c.yaw = yawOf(ax * Ld.dir, az * Ld.dir);
  c.stepPhase = (c.stepPhase + Math.abs(v) * dt / 0.9) % 1;
  c.exertion = damp(c.exertion, 0.45, 1, dt);
  if (!L.real && c.isLocal && !Ld.vanished && Math.abs(Ld.t - (Ld.dir > 0 ? 0 : 1)) > 0.22) {
    Ld.vanished = true;
    W.fakeLadder(c, L);
    return;
  }
  if (Math.abs(Ld.bal) >= 1) {
    W.event("ladderFall", { id: c.id });
    if (c.isLocal) W.toast("Lost your balance!", "bad");
    W.startFall(c, "ladder", { crevasse: L.crevasse });
    return;
  }
  const prog = Ld.dir > 0 ? Ld.t : 1 - Ld.t;
  if (prog >= 1 || prog < -0.02) {
    c.ladder = null;
    c.mode = "walk"; c.gait = "walk"; c.grounded = true;
    c.y = W.M.height(c.x, c.z);
    W.event("ladder", { id: c.id, on: false });
  }
}

// ---------------------------------------------------------------- after movement
function postMove(c, inp, dt, W, dir) {
  const M = W.M;
  // hidden crevasses / snow bridges
  const cv = M.crevasseAt(c.x, c.z, true, -0.05);
  if (cv && !c.jump) {
    const st = W.crev(cv.id);
    if (cv.hidden && !st.revealed && !st.collapsed) {
      c.crackT += dt;
      if (c.crackT === dt) W.event("bridgeCrack", { id: c.id, cv: cv.id });
      if (c.crackT > 0.28) {
        c.crackT = 0;
        W.collapseBridge(cv, c);
        W.startFall(c, "crevasse", { crevasse: cv.id });
        return;
      }
    } else if (cv.hidden) c.wideStep = 0.35; // "step wide" over a marked crevasse
    else if (!c.ladder) {
      W.startFall(c, "crevasse", { crevasse: cv.id });
      return;
    }
  } else c.crackT = 0;
  // cornices
  if (M.isCornice(c.x, c.z) && c.mode !== "ladder") {
    if (c.cornT === 0) {
      W.event("corniceCrack", { id: c.id });
      if (c.isLocal) W.toast("The cornice creaks — step back!", "bad");
    }
    c.cornT += dt;
    if (c.cornT > 0.5) { c.cornT = 0; W.collapseCornice(c); W.startFall(c, "cornice"); return; }
  } else c.cornT = Math.max(0, c.cornT - dt * 2);
  // ladder entry
  if (c.gait === "walk" && dir && !c.jump) {
    const list = c.isLocal ? W.ladders.concat(W.localLadders) : W.ladders;
    for (const L of list) {
      const dA = Math.hypot(c.x - L.a[0], c.z - L.a[2]), dB = Math.hypot(c.x - L.b[0], c.z - L.b[2]);
      if (Math.min(dA, dB) > 1.3) continue;
      const lx = L.b[0] - L.a[0], lz = L.b[2] - L.a[2], ll = Math.hypot(lx, lz);
      const dot = (dir[0] * lx + dir[1] * lz) / ll;
      if (dA <= dB && dot > 0.55) { enterLadder(c, L, true, W); break; }
      if (dB < dA && dot < -0.55) { enterLadder(c, L, false, W); break; }
    }
  }
}

// ---------------------------------------------------------------- down (knocked over / hanging)
function stepDown(c, inp, dt, W) {
  const d = c.down;
  d.t += dt;
  c.exertion = damp(c.exertion, 0.35, 1, dt);
  c.stamina = Math.min(1, c.stamina + dt * 0.02);
  if (d.kind === "knock") {
    c.y = Math.max(c.y, W.M.height(c.x, c.z));
    if (d.t >= d.dur) getUp(c, W);
  }
  // 'hang' recovery is driven by the sim (needs the rope / holders)
}

export function getUp(c, W) {
  c.down = null;
  c.fall = null;
  c.mode = "walk"; c.gait = "walk"; c.grounded = true;
  c.slipping = false; c.slipRisk = 0;
  c.y = W.M.height(c.x, c.z);
  c.axeL = c.axeR = 0;
  W.event("getUp", { id: c.id });
}

export function knockDown(c, W, dur = 1.6, why = "gust") {
  c.mode = "down";
  c.down = { kind: "knock", t: 0, dur, why };
  c.ladder = null; c.jump = null;
  c.kick.pend = 0; c.front.pend = 0;
  W.event("knock", { id: c.id, why });
}

// ---------------------------------------------------------------- falling body physics
export function stepFallBody(c, dt, W) {
  const M = W.M;
  const F = c.fall;
  F.t += dt;
  c.grounded = false;
  if (F.kind === "drop") {
    F.vy -= 9.8 * dt;
    c.y += F.vy * dt;
    if (F.cx != null) { c.x = damp(c.x, F.cx, 3, dt); c.z = damp(c.z, F.cz, 3, dt); }
    if (c.y <= F.floor) { c.y = F.floor; F.vy = 0; }
    F.speed = Math.abs(F.vy);
  } else {
    const n = M.normal(c.x, c.z);
    const ny = clamp(n[1], 0.05, 1);
    const sinT = Math.sqrt(1 - ny * ny);
    const hl = Math.hypot(n[0], n[2]) || 1;
    const gx = n[0] / hl, gz = n[2] / hl; // downhill
    const surf = M.surface(c.x, c.z);
    const mu = SURF_MU[surf] ?? 0.3;
    let a = 9.8 * (sinT - mu * ny);
    a = Math.max(a, 0.8);
    F.vx += gx * a * dt; F.vz += gz * a * dt;
    // self-arrest: axe into the snow
    const sp = Math.hypot(F.vx, F.vz);
    if (c.brace && F.canSelfArrest && sinT < Math.sin(52 * DEG) && surf !== "ice") {
      const dec = 7.5 * dt;
      const k = sp > dec ? (sp - dec) / sp : 0;
      F.vx *= k; F.vz *= k;
      F.selfArrest = (F.selfArrest || 0) + dt;
      c.stamina -= dt * 0.08;
    }
    const sp2 = Math.hypot(F.vx, F.vz);
    if (sp2 > 15) { F.vx *= 15 / sp2; F.vz *= 15 / sp2; }
    c.x += F.vx * dt; c.z += F.vz * dt;
    const g = W.floor(c.x, c.z);
    c.y = g;
    F.speed = Math.hypot(F.vx, F.vz) / Math.max(0.2, ny);
    F.spin = (F.spin || 0) + dt * F.speed * 1.4;
  }
  c.yaw += dt * Math.min(8, (F.speed || 0) * 0.6) * (F.spinDir || 1);
}
