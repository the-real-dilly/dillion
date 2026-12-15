// THIN AIR — AI teammates (and the player autopilot). DOM-free.
// A brain turns sim state into the same input object a human produces (climber.js), so bots,
// the autopilot and later remote players all drive climbers the same way.
// The AI never reads the hallucination director: it cannot see or react to hallucinations.

import { clamp, lerp, len2 } from "./util.js?v=20261215223905";
import { ROPE } from "./rope.js?v=20261215223905";

export const LINES = {
  falling: ["Falling!", "FALLING!", "I'm off!"],
  hold: ["Hold!", "HOLD!", "Dig in — hold!"],
  caught: ["Got you!", "Holding — you're on!", "Caught! Easy now."],
  rope: ["Rope!", "Rope's tight!", "Rope — wait up!"],
  clip: ["Clip in", "Clip in to the fixed line", "Fixed rope — clip in"],
  crevasse: ["Crevasse — step wide", "Crevasse here — step wide!", "Soft bridge — step wide"],
  gust: ["Gust!", "Gust — get low!", "Wind! Brace!"],
  camp: ["Camp ahead", "Camp ahead — nearly there", "Tents! Camp ahead"],
  slow: ["Slow down", "Slow down — find the rhythm", "Easy — slow down"],
  slough: ["Slough coming — brace!", "Snow from above — brace!"],
  ice: ["Ice! Wait for it...", "Watch the seracs — time it", "Go — now, go!"],
  o2low: ["I'm nearly out of O2 — can you spare a bottle?", "My regulator's sucking air. Got a spare bottle?"],
  thanks: ["Thanks — I owe you a cocoa.", "Ahh. Air. Thank you!", "You're a star."],
  nothing: ["Where? There's nothing there.", "Where? There's nothing there. You OK?", "Where? There's nothing there. Breathe slow."],
  see: ["Yeah, I see it.", "Yeah, I see it — good spot.", "Yeah, I see it."],
  hear: ["Hear what? Only wind up here.", "I don't hear anything. Keep moving."],
  what: ["What am I looking at?", "Just snow, mate.", "Nothing there but rock."],
  probe: ["Probing...", "Hang on, testing the snow."],
  personality: [
    ["Breathe. Step. Breathe. Step.", "Slow is smooth, smooth is up.", "Every step's a summit at this height."],
    ["My toes stopped talking to me an hour ago.", "Cocoa at the next camp. I'm holding you to that.", "Whose idea was this again? Oh. Mine."],
    ["Look at that sea of clouds.", "Keep the rope off your crampons.", "The mountain's quiet today. I don't trust it."],
    ["Left foot, right foot, don't think about the drop.", "If I sing, it's the altitude.", "Nearly there. Probably. Ish."],
  ],
};

const pick = (rng, a) => a[Math.floor(rng.next() * a.length) % a.length];

export function createBrain(c, opts = {}) {
  return {
    c,
    autopilot: !!opts.autopilot,
    skill: opts.skill ?? c.skill ?? 0.8,
    braceAt: null, braceUntil: 0, lastCallT: null,
    nextStepAt: 0, nextSwingAt: 0, side: 1,
    probeT: 0, probing: null,
    waitT: 0, ropeTautT: 0,
    nextLineT: 40 + Math.random() * 40,
    lastSay: -99, saidCamp: -1, saidClip: new Set(), askedO2: -99,
    slipClock: 0, stuckT: 0, lastPos: null, lastProgressT: 0,
    iceWait: false,
  };
}

/** Say a line (throttled). important = bypass throttle. */
function say(B, sim, kind, important = false, text = null) {
  const t = sim.t;
  if (!important && t - B.lastSay < 5) return;
  B.lastSay = t;
  const line = text || (kind === "personality" ? pick(sim.rng, LINES.personality[B.c.personality % LINES.personality.length]) : pick(sim.rng, LINES[kind]));
  sim.callout(B.c, line, kind);
}
export { say as brainSay };

/** Produce this climber's input for one step. */
export function think(B, sim, dt) {
  const c = B.c;
  const M = sim.M;
  const D = sim.diff;
  const inp = { mx: 0, mz: 0, ax: 0, ay: 0, stepL: false, stepR: false, brace: false, jump: false, haul: false, sprint: false };
  const team = sim.climbers;
  const ahead = team[c.idx - 1] || null;
  const behind = team[c.idx + 1] || null;
  const L = ROPE.SEG;
  const t = sim.t;
  c.boost = 1;

  // ---------------- O2 management
  if (!B.autopilot || sim.autopilotO2) manageO2(B, sim);

  // ---------------- emergencies: falls on the rope
  const FS = sim.fallState;
  if (FS && c.mode !== "fall" && c.mode !== "down") {
    if (B.lastCallT !== FS.callT) {
      B.lastCallT = FS.callT;
      const [lo, hi] = B.autopilot ? [0.2, 0.32] : D.aiReact;
      let r = lerp(lo, hi, sim.rng.next()) * lerp(1.15, 0.85, B.skill);
      if (!B.autopilot && sim.rng.chance(D.aiMiss)) r += 0.9; // froze
      B.braceAt = FS.callT + r;
    }
    if (B.braceAt != null && t >= B.braceAt) inp.brace = true;
    if (FS.resolved) inp.brace = false;
    B.braceUntil = t + 0.45;
    // haul a hanging teammate
    if (B.autopilot && sim.anyHanging()) inp.haul = true;
    return inp;
  }
  if (t < B.braceUntil && c.mode !== "down") { inp.brace = true; return inp; }

  if (c.mode === "down") {
    // hanging: climb back up (sim moves us); knocked: wait
    inp.ay = 1; inp.mx = 0; inp.mz = 0;
    return inp;
  }
  if (c.mode === "fall" || c.mode === "arrest") { inp.brace = true; return inp; }

  // own slip: react within the window (skill)
  if (c.slipping) {
    if (!B.slipPlan) {
      const ok = B.autopilot ? sim.rng.chance(0.95) : sim.rng.chance(clamp((0.3 + 0.55 * B.skill) / Math.pow(D.aiSlip / 0.55, 0.35), 0.15, 0.95));
      B.slipPlan = { ok, react: (B.autopilot ? 0.16 : lerp(0.34, 0.16, B.skill)) * (1 + c.hypoxia * 0.4), win: c.slipT };
    }
    if (B.slipPlan.ok && B.slipPlan.win - c.slipT >= B.slipPlan.react) inp.brace = true;
    return inp;
  }
  B.slipPlan = null;

  // ---------------- hazards
  const hz = sim.hazards;
  if (hz.gust && hz.gust.phase !== "done" && sim.inGustZone(c)) {
    if (hz.gust.phase === "tell" && hz.gust.tellLeft < 1.3 - (B.autopilot ? 0.25 : lerp(0.75, 0.3, B.skill))) inp.brace = true;
    if (hz.gust.phase === "active") inp.brace = !hz.gust.missed?.has(c.id);
    if (hz.gust.phase === "tell" && !hz.gust.called && !c.isLocal) { hz.gust.called = true; say(B, sim, "gust", true); }
    if (inp.brace) return inp;
  }
  if (hz.slough && hz.slough.phase !== "done" && sim.inSloughZone(c)) {
    if (hz.slough.phase === "active" || hz.slough.tellLeft < 1.6) { inp.brace = true; return inp; }
  }

  // ---------------- busy? (clipping, giving O2)
  if (c.busy > 0) return inp;

  // ---------------- movement target
  let target = null, amt = 1, wait = false;
  if (c.mode === "ladder") {
    const Ld = c.ladder;
    // Never deadlock mid-ladder — cross steadily while correcting balance
    inp.ay = Math.abs(Ld.bal) > 0.55 ? 0.35 : 1.0;
    const lag = B.autopilot ? 0 : (1 - B.skill) * 0.32;
    inp.ax = -clamp(Ld.bal * 2.5 + Ld.balV * (0.8 - lag) + (B.autopilot ? 0 : (sim.rng.next() - 0.5) * 0.22 * (1 - B.skill)), -1, 1);
    return inp;
  }

  if (c.idx === 0 || !ahead) {
    // ---- leader: follow the route, never solo away
    const S = sim.section;
    const sEnd = M.sections[S].s1;
    const look = c.gait === "walk" ? 3.5 : 1.8;
    const p = M.routeAt(Math.min(sEnd + 1.5, c.routeS + look));
    target = p;
    if (behind) {
      const d = dist3(c, behind);
      if (d > L * 0.92) wait = true;
      if (behind.mode === "fall" || behind.mode === "down" || behind.mode === "arrest") wait = true;
      if (behind.busy > 0 && d > L * 0.78) wait = true;
      if (behind.mode === "ladder" && d > L * 0.68) wait = true;
    }
    // camp ahead?
    if (sEnd - c.routeS < 45 && B.saidCamp !== S && !sim.soloTeam) { B.saidCamp = S; say(B, sim, "camp", true); }
    if (sEnd - c.routeS < 1.5) wait = true;
    // probe hidden crevasses ahead (brisk 0.85s check)
    const cv = sim.hiddenCrevasseAhead(c, 4.5);
    if (cv && !wait) {
      if (B.probing !== cv.id) { B.probing = cv.id; B.probeT = 0; say(B, sim, "probe", false); }
      B.probeT += dt;
      c.emote = "point"; c.emoteT = 0.3;
      if (B.probeT > 0.85) {
        sim.revealCrevasse(cv, c);
        B.probing = null;
        if (!c.isLocal) say(B, sim, "crevasse", true);
      }
      return inp;
    }
  } else {
    // ---- follower: tread in the footsteps of the climber ahead with catch-up boost
    const d = dist3(c, ahead);
    const spacing = L * 0.64;
    if (d < spacing * 0.75) wait = true;
    if (d > L * 0.68) c.boost = 1.28;
    else if (d > L * 0.52) c.boost = 1.12;
    target = trailPoint(ahead, c, spacing);
    if (behind) {
      const db = dist3(c, behind);
      if (db > L * 0.94 && d < L * 0.95) wait = true;
      if ((behind.mode === "fall" || behind.mode === "down") && d < L) wait = true;
    }
    if (ahead.mode === "ladder" && d < L * 0.82) wait = true;
    if (d > L * 0.82) wait = false; // keep up
  }

  // falling ice: wait out shadows ahead, dash through
  const ice = sim.iceDanger(c, target);
  if (ice === "wait") wait = true;
  else if (ice === "dash") {
    wait = false; amt = 1; inp.sprint = true;
    const sh = sim._dashFrom;
    const ss = M.routeQuery(sh.x, sh.z, c.routeS).s;
    target = M.routeAt(c.routeS + (ss <= c.routeS ? 5 : -5));
  }

  // clip into fixed ropes (bots always do; autopilot too)
  if (!c.clip && c.mode !== "ladder") {
    const fr = sim.fixedRopeNear(c, 2.2);
    if (fr && c.routeS < fr.s1 - 2) {
      sim.clipIn(c, fr);
      if (!c.isLocal && !B.saidClip.has(fr.id) && !sim.player.clip) { B.saidClip.add(fr.id); say(B, sim, "clip", true); }
      return inp;
    }
  }
  // autopilot: pick up caches on the way
  if (B.autopilot) {
    const cache = sim.cacheNear(c, 4.5);
    if (cache && c.bottles < 3) {
      const dd = len2(cache.x - c.x, cache.z - c.z);
      if (dd < 2.4) { sim.interact(c); return inp; }
      target = { x: cache.x, y: cache.y, z: cache.z };
      wait = false;
    }
    // give O2 if asked
    const needy = sim.climbers.find((o) => o !== c && o.o2 < 0.25 && o.asked && c.bottles > 1);
    if (needy && dist3(c, needy) < 18) { sim.giveO2(c); return inp; }
  }

  // talk to the player
  if (!c.isLocal && !B.autopilot) {
    const P = sim.player;
    if (P && P !== c && P.slipRisk > 0.55 && dist3(c, P) < 20) say(B, sim, "slow", false);
    if (t > B.nextLineT && !sim.fallState && c.mode !== "ladder") {
      B.nextLineT = t + 45 + sim.rng.next() * 55;
      say(B, sim, "personality", false);
    }
    // rope taut to the player
    const nb = P && Math.abs(P.idx - c.idx) === 1 ? P : null;
    if (nb && dist3(c, nb) > L * 0.97) { B.ropeTautT += dt; if (B.ropeTautT > 1.4) { B.ropeTautT = -6; say(B, sim, "rope", false); } }
    else if (B.ropeTautT > 0) B.ropeTautT = 0;
  }

  // catch your breath: brief rest only when truly spent and not holding up the climber ahead
  if (c.stamina < 0.14 && c.gait === "walk" && (!ahead || dist3(c, ahead) < L * 0.72)) B.resting = true;
  if (B.resting && (c.stamina > 0.40 || c.gait !== "walk" || (ahead && dist3(c, ahead) > L * 0.80))) B.resting = false;
  if (B.resting && ice !== "dash") { if (!B.saidBreath && !c.isLocal && sim.rng.chance(0.25)) { B.saidBreath = true; sim.callout(c, "Quick breather.", "rest"); } wait = true; }
  else B.saidBreath = false;
  if (wait || !target) { c.kick.autoT = 0; return inp; }

  // ---------------- drive toward target
  const dx = target.x - c.x, dz = target.z - c.z;
  const dl = Math.hypot(dx, dz);
  if (dl < 0.25) return inp;
  inp.mx = (dx / dl) * amt; inp.mz = (dz / dl) * amt;
  inp.ay = 1;
  if (B.autopilot && c.gait === "walk" && c.stamina > 0.55 && sim.section === 2) inp.sprint = true;

  // gait-specific technique
  if (c.gait === "kick") {
    const T = (0.40 + 0.14 * c.hypoxia) / Math.sqrt(D.speed);
    if (t >= B.nextStepAt && c.kick.pend <= 0.18) {
      const sigma = B.autopilot ? 0.025 : (1 - B.skill) * 0.09;
      B.side = -B.side;
      if (B.side < 0) inp.stepL = true; else inp.stepR = true;
      let next = T + sim.rng.gauss() * sigma;
      // occasional sloppy step (bots only)
      if (!B.autopilot && sim.rng.chance(0.03 * (1.2 - B.skill) * D.aiSlip)) next = T * 0.45;
      B.nextStepAt = t + Math.max(0.12, next);
    }
  } else if (c.gait === "front") {
    if (c.axeL === 2 && c.axeR === 2 && c.front.pend <= 0.16 && t >= B.nextSwingAt) {
      if (c.front.next === "L") inp.stepL = true; else inp.stepR = true;
      B.nextSwingAt = t + (B.autopilot ? 0.02 : 0.06 + (1 - B.skill) * 0.16);
    }
  }
  // random slips on steep ground (bots; difficulty-scaled)
  if (!B.autopilot && (c.gait !== "walk" || c.mode === "ladder")) {
    if (sim.rng.chance(dt * (D.aiSlip / 50) * (1.3 - B.skill) * (1 + c.hypoxia))) c.slipRisk = Math.max(c.slipRisk, 1.01);
  }
  // stuck detection: nudge sideways
  if (!B.lastPos || t - B.lastProgressT > 1.8) {
    if (B.lastPos && Math.hypot(c.x - B.lastPos.x, c.z - B.lastPos.z) < 0.3 && c.gait === "walk") B.stuckT += 2;
    else B.stuckT = 0;
    B.lastPos = { x: c.x, z: c.z };
    B.lastProgressT = t;
  }
  if (B.stuckT > 3 && c.gait === "walk") {
    const s = Math.sin(t * 0.7) > 0 ? 1 : -1;
    inp.mx += -inp.mz * 0.8 * s; inp.mz += inp.mx * 0.8 * s;
    if (B.stuckT > 5 && !M.crevasseAt(c.x + inp.mx * 3, c.z + inp.mz * 3, true, 1.5)) inp.jump = true;
  }
  return inp;
}

function manageO2(B, sim) {
  const c = B.c;
  const alt = sim.M.altOf(c.y);
  let f = alt < 5900 ? 0 : alt < 6800 ? 1 : alt < 7800 ? 2 : 2;
  if (alt > 7800 && c.hypoxia > 0.45 && c.o2 > 0.25) f = 3;
  if (c.o2 <= 0 && c.bottles <= 0) f = 0;
  if (c.flowSet !== f) { c.flowSet = f; c.o2Flow = f / 4; }
  if (!c.isLocal && c.o2 < 0.18 && c.bottles <= 0 && c.flowSet > 0 && sim.t - B.askedO2 > 40) {
    B.askedO2 = sim.t;
    c.asked = true;
    say(B, sim, "o2low", true);
  }
  if (c.o2 > 0.5) c.asked = false;
}

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Point on `lead`'s breadcrumb trail `spacing` metres (path length) behind it, ahead of `me`. */
function trailPoint(lead, me, spacing) {
  const cr = lead.crumbs;
  if (!cr.length) return { x: lead.x, y: lead.y, z: lead.z };
  const want = lead.crumbPL - spacing;
  // nearest crumb to me (search newest-first window)
  let bi = 0, bd = 1e18;
  for (let i = cr.length - 1; i >= 0; i--) {
    const q = cr[i];
    const d = (q.x - me.x) ** 2 + (q.z - me.z) ** 2 + (q.y - me.y) ** 2;
    if (d < bd) { bd = d; bi = i; }
  }
  if (bd > 25) return cr[bi]; // off the trail: rejoin
  // step along the trail toward `want`, at least 1.2 m ahead of my nearest crumb
  let i = bi;
  while (i < cr.length - 1 && (cr[i].pl < want || cr[i].pl - cr[bi].pl < 1.2) && cr[i].pl < lead.crumbPL - 0.6) i++;
  if (cr[i].pl > want + 0.5 && i > bi + 1 && cr[i].pl - cr[bi].pl > 1.2) i--;
  return cr[i];
}
