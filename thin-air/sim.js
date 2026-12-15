// THIN AIR — the climb simulation. DOM-free (runs headless in Node).
// Holds an array of climbers with per-climber input sources (local player, bots, later remote),
// the team rope, hazards, the clock/weather, falls and arrests, camps and stats.
// The local viewer's hallucination director lives in sim.local (never shared, never read by AI).

import { clamp, lerp, smoothstep, makeRng, len2, len3, yawOf, fmtClock, hashStr } from "./util.js?v=20261215172834";
import { ROPE, createRope, resetRope, stepRope, climberTension, constrainTeam } from "./rope.js?v=20261215172834";
import { createClimber, placeClimber, stepClimber, stepFallBody, knockDown, getUp, enterLadder, KICK } from "./climber.js?v=20261215172834";
import { stepOxygen, setFlow, hypoxiaTarget, O2 } from "./oxygen.js?v=20261215172834";
import { createBrain, think, brainSay, LINES } from "./ai.js?v=20261215172834";
import { createDirector, PLACEHOLDER_HALLUCINATIONS, trapKind } from "./hallucinate.js?v=20261215172834";

export const DIFFS = {
  easy: { id: "easy", name: "Easy", speed: 1.08, win: 1.4, hyp: 0.82, o2: 0.85, shockDelay: 1.0, aiReact: [0.22, 0.38], aiMiss: 0.01, aiSlip: 0.25, hazard: 0.7, ladder: 0.72, iceTell: 2.4, iceR: 2.0, cap: 1.12, reclip: 0.8, knock: 0.7 },
  normal: { id: "normal", name: "Normal", speed: 1.0, win: 1.0, hyp: 1.0, o2: 1.0, shockDelay: 0.82, aiReact: [0.3, 0.55], aiMiss: 0.04, aiSlip: 0.55, hazard: 1.0, ladder: 1.0, iceTell: 2.0, iceR: 2.3, cap: 1.0, reclip: 1.0, knock: 1.0 },
  fever: { id: "fever", name: "Summit Fever", speed: 0.96, win: 0.75, hyp: 1.18, o2: 1.15, shockDelay: 0.7, aiReact: [0.4, 0.75], aiMiss: 0.1, aiSlip: 1.1, hazard: 1.35, ladder: 1.25, iceTell: 1.6, iceR: 2.6, cap: 0.95, reclip: 1.25, knock: 1.3 },
};

// Placeholder teammates until art SUIT_PRESETS land. INTEGRATION: look.SUIT_PRESETS (names + looks)
export const PLACEHOLDER_SUITS = [
  { name: "Ottie Brask", look: { suit: 0xff5a36, accent: 0x1e2f6b, helmet: 0xfff3d6, pack: 0x2b2b33, pattern: 1 } },
  { name: "Juno Calder", look: { suit: 0x2fb7ff, accent: 0xffd23a, helmet: 0xffffff, pack: 0x37415a, pattern: 0 } },
  { name: "Teodor Fennick", look: { suit: 0xffc928, accent: 0xd8324a, helmet: 0x20242c, pack: 0x5a3b26, pattern: 2 } },
  { name: "Mara Quill", look: { suit: 0x8d5cff, accent: 0x5ff0c8, helmet: 0xf5f5ff, pack: 0x2a2a40, pattern: 3 } },
  { name: "Sol Vantreed", look: { suit: 0x29d17a, accent: 0xff7ac8, helmet: 0xffffff, pack: 0x283a30, pattern: 1 } },
  { name: "Ines Larkholm", look: { suit: 0xff7a1a, accent: 0x2a8cff, helmet: 0xfafafa, pack: 0x3a2d26, pattern: 0 } },
  { name: "Pip Andrisa", look: { suit: 0xe83b8c, accent: 0xffe14d, helmet: 0xffffff, pack: 0x2f2233, pattern: 2 } },
  { name: "Rook Delacava", look: { suit: 0x1fd0d0, accent: 0xff5d3a, helmet: 0x1d2230, pack: 0x223338, pattern: 3 } },
];

// Compressed day: start clock (s of day), clock seconds per real second, turnaround clock.
export const CLOCK = [
  { start: 6.0 * 3600, rate: 62, turn: 10.0 * 3600 },
  { start: 9.5 * 3600, rate: 62, turn: 13.4 * 3600 },
  { start: 12.75 * 3600, rate: 60, turn: 16.6 * 3600 },
  { start: 15.5 * 3600, rate: 62, turn: 19.0 * 3600 },
  { start: 23.0 * 3600, rate: 120, turn: (24 + 6.5) * 3600 }, // summit push: night start, dawn near the top
];
const STORM_BASE = [0.06, 0.14, 0.3, 0.2, 0.38];
const FLOW_DEFAULT = [0, 0, 1, 2, 2];
const OBJECTIVES = [
  "Cross the Shattered Icefall to Camp I",
  "Climb the Ink Couloir to Camp II",
  "Cross the Windback Shoulder to Camp III",
  "Pass the Serac Gate to Camp IV",
  "Follow the Summit Ridge to the top",
];

export function createSim(opts) {
  const M = opts.M;
  const diff = DIFFS[opts.difficulty] || DIFFS.normal;
  const seed = (opts.seed ?? 1) >>> 0;
  const sim = {
    M, diff, seed, cfg: { ...opts },
    rng: makeRng(seed * 2654435761 + 17),
    t: 0, frame: 0,
    climbers: [], player: null, rope: null, brains: new Map(),
    section: 0, sectionT: 0, phase: "climb", phaseT: 0,
    events: [], callouts: [], toasts: [],
    crevState: new Map(),
    caches: M.caches.map((c) => ({ ...c, taken: false })),
    fallState: null,
    hazards: { gust: null, gustNext: 15, slough: null, sloughNext: 30, ice: [], iceNext: 6 },
    clock: 0, clockAbs: 0, sun: { elev: 30, azim: 0, dir: [0.4, 0.8, 0.4] }, night: 0,
    weather: { storm: 0, wind: 0.2, whiteout: 0, late: 0, gust: 0 },
    stats: { time: 0, sectionTimes: [], attempts: [], falls: 0, playerFalls: 0, catches: 0, playerCatches: 0, clipCatches: 0, selfArrests: 0, slides: 0, stumbles: 0, halluSpotted: 0, halluFooled: 0, halluSeen: 0, o2Used: 0, steps: 0, braceTimes: [], bottlesGiven: 0, maxStretch: 0 },
    autopilotOn: !!opts.autopilot,
    autopilotO2: true,
    forceBrace: false,
    fxIntensity: opts.hypoFx ?? 1,
    soloTeam: (opts.team ?? 2) === 0,
    view: null, // { pos:{x,y,z}, dir:[x,y,z] } from the camera (local only)
    pings: [],
    localInputHist: [],
  };
  const team = clamp(opts.team ?? 2, 0, 3);
  const n = team + 1;
  const posName = opts.position || "lead";
  let pIdx = posName === "lead" || posName === 0 ? 0 : posName === "last" ? n - 1 : typeof posName === "number" ? clamp(posName, 0, n - 1) : Math.min(n - 1, Math.max(1, Math.floor((n - 1) / 2)));
  if (n === 2 && posName === "middle") pIdx = 1;
  const suits = opts.suits || PLACEHOLDER_SUITS;
  const playerLook = opts.playerLook || suits[(opts.suit ?? 0) % suits.length].look;
  let si = (opts.suit ?? 0) + 1;
  for (let i = 0; i < n; i++) {
    const isLocal = i === pIdx;
    const s = isLocal ? null : suits[si++ % suits.length];
    const c = createClimber({
      id: i + 1, idx: i, isLocal,
      name: isLocal ? opts.playerName || "You" : s.name,
      look: isLocal ? playerLook : s.look,
      skill: isLocal ? 0.9 : 0.72 + 0.2 * ((i * 37) % 10) / 10,
      personality: i,
    });
    sim.climbers.push(c);
    if (isLocal) sim.player = c;
    else sim.brains.set(c.id, createBrain(c));
  }
  sim.autoBrain = createBrain(sim.player, { autopilot: true, skill: 0.95 });
  sim.rope = createRope(n);
  sim.local = {
    director: createDirector({ list: opts.halluList || PLACEHOLDER_HALLUCINATIONS, seed: seed ^ 0x5eed, M }),
  };

  // ---------------------------------------------------------------- world context for climbers
  const W = {
    M, diff,
    get t() { return sim.t; },
    get rng() { return sim.rng; },
    get ladders() { return M.ladders; },
    get localLadders() { return sim.local.director.ladders; },
    get inFall() { return !!(sim.fallState && !sim.fallState.resolved); },
    gustPush: 0,
    event: (type, data) => sim.event(type, data),
    toast: (text, kind) => sim.toast(text, kind),
    stat: (k, v) => { sim.stats[k] = (sim.stats[k] || 0) + v; },
    crev: (id) => crevState(id),
    startFall: (c, kind, info) => startFall(c, kind, info),
    collapseBridge: (cv, c) => { const st = crevState(cv.id); st.collapsed = true; sim.event("bridgeCollapse", { cv: cv.id, x: c.x, y: c.y, z: c.z }); },
    collapseCornice: (c) => sim.event("corniceCollapse", { x: c.x, y: c.y, z: c.z }),
    fakeLadder: (c, L) => {
      const D = sim.local.director;
      const inst = D.instForLadder(L);
      D.fooled(inst, hctx(), "The ladder was never there!");
      c.ladder = null;
      startFall(c, "crevasse", { crevasse: L.crevasse, fake: true });
    },
    floor: (x, z) => floorAt(x, z),
    inShadow: (c) => sim.hazards.ice.some((s) => !s.done && Math.hypot(s.x - c.x, s.z - c.z) < s.r + 0.6),
    inFixedZone: (c) => !!sim.fixedRopeNear(c, 3.2),
  };
  sim.W = W;

  function crevState(id) {
    let st = sim.crevState.get(id);
    if (!st) {
      const cv = M.crevasses.find((c) => c.id === id);
      st = { revealed: cv ? !cv.hidden : true, collapsed: false };
      sim.crevState.set(id, st);
    }
    return st;
  }
  function floorAt(x, z) {
    const h = M.height(x, z);
    const cv = M.crevasseAt(x, z, true);
    if (!cv) return h;
    if (!cv.hidden || crevState(cv.id).collapsed) return h - cv.depth;
    return h;
  }
  sim.floorAt = floorAt;
  sim.crev = crevState;

  // ---------------------------------------------------------------- events / talk
  sim.event = (type, data = {}) => { sim.events.push({ type, t: sim.t, ...data }); };
  sim.toast = (text, kind = "info") => { sim.toasts.push({ text, kind, t: sim.t }); };
  sim.callout = (c, text, kind) => {
    sim.callouts.push({ id: c.id, name: c.name, text, kind, t: sim.t, color: c.look.suit, isLocal: c.isLocal });
    sim.event("callout", { id: c.id, kind, text });
  };
  const nearestBot = (c) => {
    let best = null, bd = 1e9;
    for (const o of sim.climbers) {
      if (o === c || o.isLocal) continue;
      const d = len3(o.x - c.x, o.y - c.y, o.z - c.z);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  };
  const radio = { id: 0, name: "Base radio", look: { suit: 0x9fb3c8 }, isLocal: false };
  const botSay = (c, kind, important = true) => {
    const b = c && sim.brains.get(c.id);
    if (b) brainSay(b, sim, kind, important);
    else sim.callout(radio, LINES[kind][0], kind);
  };
  sim.botSay = botSay;

  // ---------------------------------------------------------------- section setup
  function routePoint(s) {
    if (s >= 0) return M.routeAt(s);
    const p = M.routeAt(0);
    return { ...p, x: p.x - p.tx * -s, z: p.z - p.tz * -s, y: M.height(p.x - p.tx * -s, p.z - p.tz * -s) };
  }
  sim.startSection = (idx, keep = false) => {
    idx = clamp(idx | 0, 0, M.sections.length - 1);
    sim.section = idx;
    sim.sectionT = 0;
    sim.phase = "climb";
    sim.phaseT = 0;
    sim.fallState = null;
    sim.hazards = { gust: null, gustNext: 10 + sim.rng.next() * 8, slough: null, sloughNext: 18 + sim.rng.next() * 12, ice: [], iceNext: 4 };
    const camp = M.camps[idx];
    const spacing = ROPE.SEG * 0.68;
    const n = sim.climbers.length;
    const lead = camp.s + 3 + (n - 1) * 0.5;
    for (const c of sim.climbers) {
      const s = lead - c.idx * spacing;
      const p = routePoint(s);
      placeClimber(c, p.x, p.z, M, yawOf(p.tx, p.tz));
      c.routeS = Math.max(0, s);
      // seed a breadcrumb trail behind each climber
      c.crumbs.length = 0; c.crumbPL = 0;
      for (let k = 30; k >= 0; k -= 1) {
        const q = routePoint(s - k);
        const y = M.height(q.x, q.z);
        const last = c.crumbs[c.crumbs.length - 1];
        if (last) c.crumbPL += len3(q.x - last.x, y - last.y, q.z - last.z);
        c.crumbs.push({ x: q.x, y, z: q.z, pl: c.crumbPL });
      }
      // camp: refill and rest
      c.o2 = 1; c.stamina = 1; c.swapT = 0;
      c.bottles = c.isLocal ? Math.max(c.bottles ?? 1, 1) : idx >= 3 && c.idx === (sim.player.idx === n - 1 ? 0 : n - 1) ? 0 : 1;
      c.flowSet = c.isLocal ? (keep ? c.flowSet : FLOW_DEFAULT[idx]) : FLOW_DEFAULT[idx];
      c.o2Flow = c.flowSet / 4;
      const alt = M.altOf(c.y);
      c.hypoxia = hypoxiaTarget(alt, c.flowSet, 1, 0.3, 0, diff.hyp) * 0.7;
      c.timeHigh = idx >= 4 ? 0.3 : 0;
      c.asked = false;
      c.slipRisk = 0;
    }
    for (const b of sim.brains.values()) { b.braceAt = null; b.probing = null; b.nextLineT = 22 + sim.rng.next() * 35; }
    resetRope(sim.rope, sim.climbers, floorAt);
    sim.local.director.reset(idx);
    const C = CLOCK[idx];
    sim.clockAbs = C.start;
    sim.event("sectionStart", { section: idx });
    sim.stats.attempts.push({ section: idx, t: sim.t });
    updateClock(0);
  };

  // ---------------------------------------------------------------- clock / weather
  function updateClock(dt) {
    const C = CLOCK[sim.section];
    sim.clockAbs += dt * C.rate;
    sim.clock = sim.clockAbs % 86400;
    const h = sim.clock / 3600;
    // sun: rises ~05:10, sets ~19:10
    const dayF = (h - 5.17) / 14;
    const elev = dayF >= 0 && dayF <= 1 ? 62 * Math.sin(Math.PI * dayF) : -22 * Math.sin(Math.PI * Math.min(1, ((h - 19.17 + 24) % 24) / 10));
    const azim = (h - 12) * 15 * (Math.PI / 180) + Math.PI;
    const ce = Math.cos(elev * Math.PI / 180);
    sim.sun = { elev, azim, dir: [Math.sin(azim) * ce, Math.sin(elev * Math.PI / 180), Math.cos(azim) * ce] };
    sim.night = smoothstep(4, -7, elev);
    const late = clamp((sim.clockAbs - C.turn) / 5400);
    const W2 = sim.weather;
    W2.late = late;
    const storm = clamp((STORM_BASE[sim.section] + late * 0.6) * Math.sqrt(diff.hazard));
    W2.storm = lerp(W2.storm, storm, Math.min(1, dt * 0.3 + (dt === 0 ? 1 : 0)));
    const g = sim.hazards.gust;
    W2.gust = g && g.phase === "active" ? g.str : 0;
    W2.wind = clamp(0.15 + W2.storm * 0.7 + W2.gust * 0.6);
    const slough = sim.hazards.slough;
    W2.whiteout = clamp((sim.section === 4 ? W2.storm * 0.45 : W2.storm * 0.16) + (slough && slough.phase === "active" && sim.inSloughZone(sim.player) ? 0.42 : 0) + W2.gust * 0.24);
    W2.turnaround = fmtClock(C.turn);
  }

  // ---------------------------------------------------------------- zones / queries for AI
  sim.inGustZone = (c) => M.zones.gust.some((z) => c.routeS >= z.s0 && c.routeS <= z.s1);
  sim.inSloughZone = (c) => c.routeS >= M.zones.slough.s0 && c.routeS <= M.zones.slough.s1 + 4;
  sim.inIceZone = (c, pad = 0) => c.routeS >= M.zones.icefall.s0 - pad && c.routeS <= M.zones.icefall.s1 + pad;
  sim.hiddenCrevasseAhead = (c, dist) => {
    for (const cv of M.crevasses) {
      if (!cv.hidden || !cv.onRoute) continue;
      const st = crevState(cv.id);
      if (st.revealed || st.collapsed) continue;
      const ds = cv.s - c.routeS;
      if (ds > 0 && ds < dist) return cv;
    }
    return null;
  };
  sim.revealCrevasse = (cv, by) => {
    const st = crevState(cv.id);
    if (st.revealed) return;
    st.revealed = true;
    sim.event("reveal", { cv: cv.id, by: by && by.id, x: cv.x, y: cv.y, z: cv.z });
  };
  sim.anyHanging = () => sim.climbers.some((c) => c.mode === "down" && c.down && c.down.kind === "hang");
  sim.fixedRopeNear = (c, r = 2.6) => {
    for (const fr of M.fixedRopes) {
      if (c.routeS < fr.s0 - 4 || c.routeS > fr.s1 + 2) continue;
      for (const p of fr.points) if (Math.hypot(p[0] - c.x, p[2] - c.z) < r) return fr;
    }
    return null;
  };
  sim.ladderNear = (c, r = 2.5) => {
    const list = c.isLocal ? M.ladders.concat(sim.local.director.ladders) : M.ladders;
    for (const L of list) {
      const dA = Math.hypot(c.x - L.a[0], c.z - L.a[2]), dB = Math.hypot(c.x - L.b[0], c.z - L.b[2]);
      if (Math.min(dA, dB) <= r) return { L, fromA: dA <= dB };
    }
    return null;
  };
  sim.cacheNear = (c, r = 2.8) => sim.caches.find((k) => !k.taken && Math.hypot(k.x - c.x, k.z - c.z) < r) || null;
  sim.clipIn = (c, fr) => {
    // the anchor at or below the climber
    let k = 0;
    for (let i = 0; i < fr.anchors.length; i++) if (fr.anchors[i].s <= c.routeS + 0.3) k = i;
    c.busy = 0.55 * diff.reclip; c.busyKind = "clip";
    c.busyCb = () => {
      c.clip = { rope: fr.id, fr, k };
      sim.event("clip", { id: c.id, rope: fr.id });
      if (c.isLocal) sim.toast("Clipped in to the fixed rope", "good");
    };
  };
  sim.iceDanger = (c, target) => {
    const sh = sim.hazards.ice;
    if (!sh.length) return null;
    const ahead = M.routeAt(c.routeS + 4.5);
    for (const s of sh) {
      if (s.done) continue;
      const d = Math.hypot(s.x - c.x, s.z - c.z);
      if (d < s.r + 1.2) { sim._dashFrom = s; return "dash"; }
      const da = Math.hypot(s.x - ahead.x, s.z - ahead.z);
      if (da < s.r + 1.8 && s.tLeft > 0) return "wait";
    }
    return null;
  };

  // ---------------------------------------------------------------- interactions
  sim.interact = (c) => {
    const D = sim.local.director;
    const cache = sim.cacheNear(c, 2.8);
    if (cache) {
      cache.taken = true;
      c.bottles = Math.min(O2.MAX_SPARES, c.bottles + cache.bottles);
      sim.event("cache", { id: c.id, cache: cache.id });
      if (c.isLocal) sim.toast("Found a spare O2 bottle (+1)", "good");
      return "cache";
    }
    if (c.isLocal) {
      const fc = D.nearFakeCache(c.x, c.z);
      if (fc) { D.fooled(fc, hctx(), "The cache is empty. It was never there."); return "fake-cache"; }
    }
    if (c.mode !== "ladder" && c.gait === "walk") {
      const nearL = sim.ladderNear(c, 2.5);
      if (nearL) { enterLadder(c, nearL.L, nearL.fromA, W); return "ladder"; }
    }
    if (c.clip) {
      c.clip = null;
      sim.event("unclip", { id: c.id });
      if (c.isLocal) sim.toast("Unclipped — +14% speed, unprotected", "warn");
      return "unclip";
    }
    const fr = sim.fixedRopeNear(c, 3.0);
    if (fr) { sim.clipIn(c, fr); return "clip"; }
    if (c.isLocal) {
      const fake = D.nearFakeRope(c.x, c.z, 3.0);
      if (fake) {
        D.fooled(fake, hctx(), "Your clip closes on nothing.");
        sim.event("fakeClip", { id: c.id });
        return "fake-rope";
      }
      sim.toast("Nothing to clip into here", "info");
    }
    return null;
  };
  sim.giveO2 = (c) => {
    const needy = sim.climbers.filter((o) => o !== c && o.mode !== "fall" && len3(o.x - c.x, o.y - c.y, o.z - c.z) < 22).sort((a, b) => a.o2 - b.o2)[0];
    if (!needy || needy.o2 > 0.45) { if (c.isLocal) sim.toast("Nobody needs a bottle right now", "info"); return false; }
    if (c.bottles <= 0) { if (c.isLocal) sim.toast("You have no spare bottles", "warn"); return false; }
    c.busy = 0.85; c.busyKind = "give";
    c.busyCb = () => {
      c.bottles -= 1;
      needy.o2 = 1; needy.asked = false;
      sim.stats.bottlesGiven++;
      sim.event("give", { from: c.id, to: needy.id });
      if (c.isLocal) sim.toast(`You handed ${needy.name} a bottle`, "good");
      botSay(needy, "thanks", true);
    };
    return true;
  };

  // ---------------------------------------------------------------- falls
  function startFall(c, kind, info = {}) {
    if (sim.phase !== "climb") return;
    if (c.mode === "fall" || c.mode === "arrest" || (c.mode === "down" && kind !== "pulled")) return;
    const slope = M.slopeDeg(c.x, c.z);
    const soft = ["slip", "axes", "gust", "ice", "slough"].includes(kind);
    if (soft && slope < 24 && c.mode !== "ladder") {
      knockDown(c, W, kind === "ice" ? 1.2 : 0.9, kind);
      sim.stats.stumbles++;
      if (c.isLocal) sim.toast(kind === "ice" ? "Hit by falling ice — knocked flat" : kind === "gust" ? "Knocked down by the gust" : "You stumble", "warn");
      return;
    }
    const wasLadder = c.mode === "ladder" ? c.ladder && c.ladder.L : null;
    c.ladder = null; c.jump = null; c.busy = 0; c.busyCb = null; c.slipping = false;
    c.kick.pend = 0; c.kick.bufSide = 0; c.front.pend = 0; c.axeL = c.axeR = 0;
    const selfOk = kind === "slip" || kind === "slough" || kind === "gust" || kind === "gust-edge" || kind === "axes" || kind === "ice";
    const F = { kind: "slide", why: kind, t: 0, vx: c.vx * 0.5, vz: c.vz * 0.5, vy: 0, callT: sim.t, spinDir: sim.rng.sign(), canSelfArrest: selfOk, sx: c.x, sz: c.z };
    let cvId = info.crevasse || (wasLadder && wasLadder.crevasse);
    if (kind === "crevasse" || kind === "ladder" || cvId) {
      const cv = M.crevasses.find((k) => k.id === cvId) || M.crevasseAt(c.x, c.z, true, 1);
      if (cv) {
        const a = clamp((c.x - cv.x) * cv.ax + (c.z - cv.z) * cv.az, -cv.len / 2, cv.len / 2);
        F.kind = "drop";
        F.cx = cv.x + cv.ax * a; F.cz = cv.z + cv.az * a;
        F.floor = M.height(F.cx, F.cz) - cv.depth + 1;
        F.cv = cv.id;
        F.canSelfArrest = false;
      }
    }
    if (kind === "cornice") {
      const q = M.routeQuery(c.x, c.z, c.routeS);
      const p = M.routeAt(q.s);
      F.vx = p.rx * 4; F.vz = p.rz * 4;
      c.x += p.rx * 1.2; c.z += p.rz * 1.2;
      F.canSelfArrest = false;
    }
    if (kind === "pulled" && info.by) {
      const dx = info.by.x - c.x, dz = info.by.z - c.z, dl = Math.hypot(dx, dz) || 1;
      F.vx = (dx / dl) * 3.5; F.vz = (dz / dl) * 3.5;
      F.pulledBy = info.by.id;
      F.canSelfArrest = false;
    }
    if (c.clip && F.kind !== "drop") {
      const a = c.clip.fr.anchors[c.clip.k];
      const above = a ? Math.max(0, c.routeS - a.s) : 0;
      F.clip = true;
      F.clipDist = Math.min(4, 0.9 + above * 0.5);
    }
    c.down = null;
    c.mode = "fall";
    c.fall = F;
    sim.stats.falls++;
    if (c.isLocal) sim.stats.playerFalls++;
    sim.event("fall", { id: c.id, why: kind, x: c.x, y: c.y, z: c.z, clip: !!F.clip });
    // the call
    if (!c.isLocal) botSay(c, "falling", true);
    else if (!sim.soloTeam) { const nb = nearestBot(c); nb && sim.callout(nb, kind === "crevasse" ? "Crevasse! FALLING!" : "FALLING!", "falling"); }
    if (F.clip) return;
    if (!sim.rope) { sim.fallState = sim.fallState || { callT: sim.t, callT0: sim.t, resolved: false, solo: true }; return; }
    if (!sim.fallState) sim.fallState = { callT: sim.t, callT0: sim.t, resolved: false, shocks: 0 };
    else { sim.fallState.callT = sim.t; sim.fallState.resolved = false; }
    sim.fallState.allFallT = 0;
  }
  sim.startFall = startFall;

  const isFaller = (c) => c.mode === "fall" && c.fall && !c.fall.clip;
  const isHanging = (c) => c.mode === "down" && c.down && c.down.kind === "hang";

  function holdCap(h) {
    const FS = sim.fallState;
    if (h.clip) return 3;
    if (h.mode === "arrest") return h.capHeld || 1;
    if (h.mode === "ladder") return 0;
    if (h.mode === "down") return 0.05;
    let cap = 0.12;
    const penalty = 0.2 * (1 - h.stamina) + (h.surface === "ice" ? 0.08 : 0) + h.hypoxia * 0.1;
    if (h.brace) {
      const dig = clamp(h.braceT / 0.3);
      const planted = h.braceStart < (FS ? FS.callT0 : sim.t) - 0.05 || (h.gait === "front" && h.axeL === 2 && h.axeR === 2) ? 0.35 : 0;
      cap = 0.12 + (1.05 + planted) * dig - penalty;
    } else if (h.gait === "front" && h.axeL === 2 && h.axeR === 2) cap = 0.7 - penalty * 0.5;
    return Math.max(0.05, cap * diff.cap);
  }
  sim.holdCap = holdCap;

  function stepFalls(dt) {
    const FS = sim.fallState;
    const team = sim.climbers;
    // physics for fallers
    for (const c of team) {
      if (c.mode !== "fall") continue;
      stepFallBody(c, dt, W);
      const F = c.fall;
      // sliding into an open crevasse turns into a drop
      if (F.kind === "slide") {
        const cv = M.crevasseAt(c.x, c.z, true);
        if (cv && (!cv.hidden || crevState(cv.id).collapsed || crevState(cv.id).revealed)) {
          if (cv.hidden) crevState(cv.id).collapsed = true;
          const a = clamp((c.x - cv.x) * cv.ax + (c.z - cv.z) * cv.az, -cv.len / 2, cv.len / 2);
          F.kind = "drop"; F.cx = cv.x + cv.ax * a; F.cz = cv.z + cv.az * a; F.floor = M.height(F.cx, F.cz) - cv.depth + 1; F.vy = 0; F.cv = cv.id;
        }
      }
      if (F.clip) {
        const trav = Math.hypot(c.x - F.sx, c.z - F.sz);
        if (trav >= F.clipDist || F.t > 0.6 || (F.t > 0.22 && (F.speed || 0) < 0.3)) { // the fixed rope (and the team rope) take the load
          c.mode = "down"; c.down = { kind: "clip", t: 0, dur: 0.75 }; c.fall = null;
          sim.stats.catches++; sim.stats.clipCatches++;
          sim.event("catch", { id: c.id, kind: "clip", x: c.x, y: c.y, z: c.z });
          sim.event("arrest", { id: c.id, kind: "clip" });
          if (c.isLocal) sim.toast("The fixed rope holds you", "good");
        }
        continue;
      }
      if (F.selfArrest && F.selfArrest > 0.14 && (F.speed || 0) < 0.85 && F.kind === "slide") {
        c.mode = "down"; c.down = { kind: "knock", t: 0, dur: 0.65 }; c.fall = null;
        sim.stats.selfArrests++; sim.stats.catches++;
        sim.event("catch", { id: c.id, kind: "self", x: c.x, y: c.y, z: c.z });
        sim.event("arrest", { id: c.id, kind: "self" });
        if (c.isLocal) sim.toast("Self-arrest! Axe in, you stopped yourself", "good");
        else botSay(c, "caught", false);
      }
    }
    // clipped-catch / knock recovery
    for (const c of team) {
      if (c.mode === "down" && c.down && c.down.kind === "clip") {
        c.down.t += dt;
        if (c.down.t > c.down.dur) getUp(c, W);
      }
    }
    if (!FS) return;
    const fallers = team.filter(isFaller);
    const hanging = team.filter(isHanging);
    if (!sim.rope) {
      // solo: no rope — a long uncontrolled fall ends the attempt
      if (fallers.length && fallers[0].fall.t > 1.6) teamSlide();
      else if (!fallers.length) sim.fallState = null;
      return;
    }
    if (fallers.length && !FS.resolved) {
      // all off? -> the team slides
      const holders = team.filter((c) => !isFaller(c) && !isHanging(c));
      if (!holders.length) { FS.allFallT += dt; if (FS.allFallT > 0.9) { teamSlide(); return; } }
      // taut rope between a faller and a non-faller?
      let taut = false;
      for (let s = 0; s < team.length - 1; s++) {
        const a = team[s], b = team[s + 1];
        if (isFaller(a) === isFaller(b)) continue;
        if (len3(a.x - b.x, a.y - b.y, a.z - b.z) >= ROPE.SEG - 0.05) taut = true;
      }
      const delayOk = sim.t >= FS.callT + diff.shockDelay;
      const stretchMax = fallers.some((f) => f.fall.t > diff.shockDelay + 1.2);
      if ((taut && delayOk) || stretchMax) resolve(fallers, hanging, holders);
    } else if (!fallers.length) {
      FS.resolved = true;
    }
    // recovery of hanging climbers
    if (!fallers.length && hanging.length) {
      for (const h of hanging) recoverStep(h, dt);
    }
    if (!fallers.length && !team.some(isHanging)) {
      // release holders
      for (const c of team) if (c.mode === "arrest") { c.mode = "walk"; c.gait = "walk"; c.arrest = null; c.capHeld = 0; c.y = M.height(c.x, c.z); }
      sim.fallState = null;
      sim.event("recovered", {});
    }
    // holders' arrest slide
    for (const c of team) {
      if (c.mode !== "arrest" || !c.arrest) continue;
      const A = c.arrest;
      if (A.left > 0) {
        const d = Math.min(A.left, A.v * dt);
        A.left -= d; A.v = Math.max(0.5, A.v - 5 * dt);
        c.x += A.dx * d; c.z += A.dz * d;
        const cv = M.crevasseAt(c.x, c.z, true, 0.9);
        if (cv && (!cv.hidden || crevState(cv.id).collapsed)) { c.x -= A.dx * d; c.z -= A.dz * d; A.left = 0; }
        c.y = M.height(c.x, c.z);
      }
    }
  }

  function resolve(fallers, hanging, holders) {
    const FS = sim.fallState;
    FS.shocks++;
    const load = fallers.reduce((a, f) => a + 0.85 + 0.15 * clamp((f.fall.speed || 0) / 8), 0) + hanging.length * 0.75;
    const caps = holders.map((h) => ({ h, cap: holdCap(h) }));
    const cap = caps.reduce((a, x) => a + x.cap, 0);
    FS.lastLoad = load; FS.lastCap = cap;
    sim.event("ropeTaut", { amount: 1 });
    if (sim.rope) for (let s = 0; s < sim.rope.segments; s++) {
      const a = sim.climbers[s], b = sim.climbers[s + 1];
      if (isFaller(a) || isFaller(b)) sim.rope.shock[s] = 1;
    }
    if (cap >= load) {
      // ARREST
      FS.resolved = true;
      FS.arrestT = sim.t;
      for (const f of fallers) {
        const F = f.fall;
        f.mode = "down"; f.down = { kind: "hang", t: 0, inCv: F.kind === "drop" ? F.cv : null };
        f.fall = null;
      }
      const ratio = clamp(load / Math.max(0.01, cap));
      for (const { h, cap: hc } of caps) {
        // find direction toward the nearest faller
        let tgt = fallers[0], bd = 1e9;
        for (const f of fallers) { const d = Math.abs(f.idx - h.idx); if (d < bd) { bd = d; tgt = f; } }
        const dx = tgt.x - h.x, dz = tgt.z - h.z, dl = Math.hypot(dx, dz) || 1;
        h.mode = "arrest";
        h.capHeld = hc;
        h.arrest = { dx: dx / dl, dz: dz / dl, left: h.clip ? 0.2 : 0.5 + 2.4 * Math.max(0, ratio - 0.35), v: 3.2 };
        h.ladder = null; h.busy = 0;
      }
      sim.stats.catches++;
      const P = sim.player;
      const pHolder = caps.find((x) => x.h === P);
      if (pHolder && P.brace) {
        sim.stats.playerCatches++;
        sim.stats.braceTimes.push(+(P.braceStart - FS.callT0).toFixed(2));
      }
      sim.event("arrest", { kind: "rope", load, cap, ids: fallers.map((f) => f.id) });
      sim.event("catch", { kind: "rope", ids: fallers.map((f) => f.id), x: fallers[0].x, y: fallers[0].y, z: fallers[0].z });
      const speaker = holders.find((h) => !h.isLocal);
      if (speaker) botSay(speaker, "caught", true);
      if (P.mode === "arrest") sim.toast(pHolder && P.brace && P.braceStart - FS.callT0 < 0.62 ? "Held! Great brace." : "Held!", "good");
      if (fallers.includes(P)) sim.toast("Caught on the rope — climb back up (W)", "good");
    } else {
      // not enough: the weakest climber next to a faller is pulled off
      let victim = null, vc = 1e9;
      for (const { h, cap: hc } of caps) {
        const adj = fallers.some((f) => Math.abs(f.idx - h.idx) === 1);
        if (!adj) continue;
        if (hc < vc) { vc = hc; victim = h; }
      }
      if (!victim) victim = caps.sort((a, b) => a.cap - b.cap)[0]?.h;
      if (!victim) { teamSlide(); return; }
      const by = fallers.reduce((b, f) => (Math.abs(f.idx - victim.idx) < Math.abs(b.idx - victim.idx) ? f : b), fallers[0]);
      if (victim.isLocal) sim.toast(victim.brace ? "Pulled off — you braced too late!" : "Pulled off your feet!", "bad");
      startFall(victim, "pulled", { by });
      const nextHolder = sim.climbers.find((c) => !isFaller(c) && !isHanging(c) && !c.isLocal);
      if (nextHolder) botSay(nextHolder, "hold", true);
    }
  }

  function recoverStep(h, dt) {
    // climb back toward the nearest non-hanging rope neighbour
    const team = sim.climbers;
    const cands = [team[h.idx - 1], team[h.idx + 1]].filter((x) => x && !isHanging(x));
    const tgt = cands.sort((a, b) => len3(a.x - h.x, a.y - h.y, a.z - h.z) - len3(b.x - h.x, b.y - h.y, b.z - h.z))[0];
    h.down.t += dt;
    if (!tgt) return;
    let v = 0;
    if (h.isLocal && !sim.autopilotOn) {
      const inp = sim._lastPlayerInput || {};
      const fwd = Math.max(inp.ay || 0, Math.hypot(inp.mx || 0, inp.mz || 0) > 0.3 ? 1 : 0);
      v = 1.45 * fwd;
      if (h.down.t > 1.8 && v === 0) v = 0.55; // teammates haul you if you wait
    } else v = h.isLocal ? 1.5 : 1.05 + 0.35 * (h.skill || 0.8);
    // haul: holders pulling (the player holds R)
    for (const o of cands) {
      if (o.isLocal && sim._lastPlayerInput && sim._lastPlayerInput.haul) { v += 1.25; o.hauling = true; }
      else if (!o.isLocal && h.down.t > 0.8) v += 0.3;
    }
    h.recoverV = v;
    const g = M.height(h.x, h.z);
    // inside a crevasse: aim for the lip on the holder's side, not the holder
    let gx = tgt.x, gz = tgt.z;
    const cvIn = M.crevasseAt(h.x, h.z, true, 0.4);
    if (cvIn) {
      const a = (h.x - cvIn.x) * cvIn.ax + (h.z - cvIn.z) * cvIn.az;
      const bh = -(tgt.x - cvIn.x) * cvIn.az + (tgt.z - cvIn.z) * cvIn.ax;
      const side = bh >= 0 ? 1 : -1;
      const off = cvIn.width / 2 + 1.3;
      gx = cvIn.x + cvIn.ax * a - cvIn.az * off * side;
      gz = cvIn.z + cvIn.az * a + cvIn.ax * off * side;
    }
    const dx = gx - h.x, dz = gz - h.z, dl = Math.hypot(dx, dz) || 1;
    if (h.y < g - 0.4) {
      h.y = Math.min(g, h.y + v * dt * 1.15);
      if (g - h.y < 1.5) { h.x += (dx / dl) * v * dt * 0.85; h.z += (dz / dl) * v * dt * 0.85; }
    } else {
      const step = Math.min(dl - (cvIn ? 0 : 0.5), v * dt);
      if (step > 0) {
        const nx = h.x + (dx / dl) * step, nz = h.z + (dz / dl) * step;
        const cv = M.crevasseAt(nx, nz, true);
        if (!cv || cv.hidden && !crevState(cv.id).collapsed) { h.x = nx; h.z = nz; }
        else { h.x = nx; h.z = nz; } // climbing out over the lip
      }
      h.y = Math.max(floorAt(h.x, h.z), Math.min(h.y + v * dt, g));
    }
    const d = len3(tgt.x - h.x, tgt.y - h.y, tgt.z - h.z);
    const gg = M.height(h.x, h.z);
    if ((d <= ROPE.SEG * 0.72 || dl < 0.3) && h.y >= gg - 0.3 && !M.crevasseAt(h.x, h.z, true, 0.3)) {
      getUp(h, W);
      if (h.isLocal) sim.toast("Back on your feet", "good");
      sim.event("recovered", { id: h.id });
    }
  }

  function teamSlide() {
    if (sim.phase !== "climb") return;
    sim.phase = "slide";
    sim.phaseT = 0;
    sim.stats.slides++;
    for (const c of sim.climbers) {
      if (c.mode !== "fall") {
        c.mode = "fall";
        c.fall = { kind: "slide", why: "team", t: 0, vx: 0, vz: 0, vy: 0, spinDir: sim.rng.sign(), canSelfArrest: false };
      }
      c.fall.cine = true;
    }
    sim.event("teamSlide", { section: sim.section });
    sim.toast("The whole team is sliding!", "bad");
  }
  sim.teamSlide = teamSlide;

  function stepSlide(dt) {
    sim.phaseT += dt;
    for (const c of sim.climbers) {
      if (!c.fall) c.fall = { kind: "slide", t: 0, vx: 0, vz: 0, vy: 0, spinDir: 1 };
      const F = c.fall;
      F.t += dt;
      if (F.kind === "drop") { F.vy -= 9.8 * dt; c.y = Math.max(F.floor, c.y + F.vy * dt); continue; }
      const n = M.normal(c.x, c.z);
      const hl = Math.hypot(n[0], n[2]) || 1;
      const sp = Math.max(6, Math.hypot(F.vx, F.vz) + dt * 3);
      const gx = n[0] / hl, gz = n[2] / hl;
      F.vx = lerp(F.vx, gx * sp, Math.min(1, dt * 2)); F.vz = lerp(F.vz, gz * sp, Math.min(1, dt * 2));
      c.x += F.vx * dt; c.z += F.vz * dt;
      c.y = M.height(c.x, c.z);
      F.speed = sp;
      c.yaw += dt * 5 * (F.spinDir || 1);
      c.vx = F.vx; c.vz = F.vz; c.speed = sp;
    }
    // keep the rope bunched
    if (sim.rope) constrainTeam(sim.climbers, () => ROPE.SEG * 0.8, () => 1, 2);
    if (sim.phaseT > 2.4 && sim.phase === "slide") {
      sim.phase = "fell";
      sim.phaseT = 0;
      sim.event("fell", { section: sim.section, camp: M.camps[sim.section].name });
    }
  }

  // ---------------------------------------------------------------- hazards
  function stepHazards(dt) {
    const H = sim.hazards;
    const P = sim.player;
    const team = sim.climbers;
    const sec = sim.section;
    W.gustPush = 0;
    // --- gusts (shoulder, ridge; light elsewhere)
    const gustSec = sec === 2 || sec === 4;
    if (gustSec && team.some((c) => sim.inGustZone(c))) {
      if (!H.gust) {
        H.gustNext -= dt * (0.7 + sim.weather.storm * 0.8) * diff.hazard;
        if (H.gustNext <= 0) {
          const p = M.routeAt(P.routeS);
          const side = sim.rng.sign();
          const missed = new Set();
          for (const c of team) if (!c.isLocal && sim.rng.chance(diff.aiMiss * 2)) missed.add(c.id);
          H.gust = { phase: "tell", tellLeft: 1.3, activeLeft: 1.6 + sim.rng.next() * 0.9, str: (0.6 + 0.4 * sim.rng.next()) * (0.8 + sim.weather.storm * 0.6), dir: [p.rx * side, p.rz * side], peakDone: false, missed, called: false };
          sim.event("gustTell", { amount: H.gust.str, dir: H.gust.dir });
        }
      }
    }
    const G = H.gust;
    if (G) {
      if (G.phase === "tell") {
        G.tellLeft -= dt;
        if (G.tellLeft <= 0) { G.phase = "active"; sim.event("gust", { amount: G.str, dir: G.dir }); }
      } else if (G.phase === "active") {
        G.activeLeft -= dt;
        W.gustPush = G.str;
        const peak = !G.peakDone && G.activeLeft < 1.0;
        for (const c of team) {
          if (!sim.inGustZone(c)) continue;
          const safe = c.brace || c.mode === "arrest" || c.mode === "down" || c.mode === "fall" || c.mode === "summit" || c.busy > 0 && c.clip || (c.gait === "front" && c.axeL === 2 && c.axeR === 2);
          if (safe) { c.stamina -= dt * 0.03; continue; }
          if (c.mode === "ladder") continue;
          const push = G.str * 0.9 * dt * (c.gait === "walk" ? 1 : 0.4);
          c.x += G.dir[0] * push; c.z += G.dir[1] * push;
          c.y = M.height(c.x, c.z);
          if (peak) {
            const p = G.str * (0.25 + 0.75 * (1 - c.stamina)) * diff.knock * (c.gait === "kick" ? 0.7 : 1);
            if (sim.rng.chance(clamp(p, 0, 0.9))) {
              const q = M.routeQuery(c.x, c.z, c.routeS);
              const edge = q.prof === "ridge" && Math.abs(q.d) > 2.5;
              if (M.slopeDeg(c.x, c.z) > 28 || edge) startFall(c, "gust-edge");
              else startFall(c, "gust");
            }
          }
        }
        if (peak) G.peakDone = true;
        if (G.activeLeft <= 0) { G.phase = "done"; H.gust = null; H.gustNext = 14 + sim.rng.next() * 14; }
      }
    }
    // --- slough / spindrift (couloir)
    if (sec === 1 && team.some((c) => sim.inSloughZone(c))) {
      if (!H.slough) {
        H.sloughNext -= dt * diff.hazard;
        if (H.sloughNext <= 0) { H.slough = { phase: "tell", tellLeft: 2.1, activeLeft: 2.8, str: 0.8 + 0.4 * sim.rng.next() }; sim.event("avalanche", { dist: 60, tell: true }); }
      }
    }
    const S = H.slough;
    if (S) {
      if (S.phase === "tell") {
        S.tellLeft -= dt;
        if (S.tellLeft < 1.8 && !S.called) { S.called = true; const b = sim.climbers.find((c) => !c.isLocal); if (b && sim.inSloughZone(b)) botSay(b, "slough", true); }
        if (S.tellLeft <= 0) { S.phase = "active"; sim.event("avalanche", { dist: 15, slough: true }); }
      } else {
        S.activeLeft -= dt;
        for (const c of team) {
          if (!sim.inSloughZone(c) || c.brace || c.mode === "fall" || c.mode === "down" || c.mode === "arrest") continue;
          c.slipRisk += dt * (c.clip ? 0.28 : 0.62) * S.str * diff.hazard;
          if (c.gait === "walk") c.slipRisk = Math.min(c.slipRisk, 0.6);
          if (c.slipRisk >= 1 && !c.slipping) { c.slipRisk = 0; c.slipping = true; c.slipT = KICK.SLIP_WINDOW * diff.win; sim.event("slip", { id: c.id }); if (c.isLocal) sim.toast("The slough knocks your feet — BRACE!", "warn"); }
        }
        if (S.activeLeft <= 0) { H.slough = null; H.sloughNext = 24 + sim.rng.next() * 20; }
      }
    }
    // --- falling ice (serac gate)
    const iceZ = M.zones.icefall;
    const inIce = team.filter((c) => sim.inIceZone(c, 0) && c.mode !== "fall" && c.gait === "walk");
    if (sec === 3 && inIce.length) {
      H.iceNext -= dt * diff.hazard;
      if (H.iceNext <= 0) {
        H.iceNext = 6.5 + sim.rng.next() * 5;
        // mostly the gate ahead of the team (wait, then dash); sometimes right on someone
        const lead = inIce.reduce((a, c) => (c.routeS > a.routeS ? c : a), inIce[0]);
        const onSomeone = sim.rng.chance(0.18);
        const tgt = onSomeone ? (inIce.includes(P) && sim.rng.chance(0.6) ? P : sim.rng.pick(inIce)) : lead;
        let s = onSomeone ? tgt.routeS + lerp(-1, 1.5, sim.rng.next()) : lead.routeS + lerp(4, 11, sim.rng.next());
        if (!onSomeone && s > iceZ.s1) {
          // the lead is through the gate: drop ice on the path the followers still have to walk
          const tail = inIce.reduce((a, c) => Math.min(a, c.routeS), 1e9);
          s = lerp(tail + 3, lead.routeS - 3, sim.rng.next());
        }
        s = clamp(s, iceZ.s0, iceZ.s1);
        const p = M.routeAt(s);
        const lat = (sim.rng.next() - 0.5) * 3;
        const x = p.x + p.rx * lat, z = p.z + p.rz * lat;
        H.ice.push({ x, z, y: M.height(x, z), r: diff.iceR, tLeft: diff.iceTell, tell: diff.iceTell, done: false });
        sim.event("icefallTell", { pos: [x, M.height(x, z), z], tell: diff.iceTell });
      }
    }
    for (const s of H.ice) {
      if (s.done) { s.after = (s.after || 0) + dt; continue; }
      s.tLeft -= dt;
      if (s.tLeft <= 0) {
        s.done = true;
        sim.event("icefall", { pos: [s.x, s.y, s.z] });
        for (const c of team) {
          if (Math.hypot(c.x - s.x, c.z - s.z) > s.r || c.mode === "fall") continue;
          if (c.isLocal) sim.toast("Hit by falling ice!", "bad");
          startFall(c, "ice");
        }
      }
    }
    H.ice = H.ice.filter((s) => !s.done || s.after < 2.5);
  }

  // ---------------------------------------------------------------- local hallucination context
  function hctx() {
    const P = sim.player;
    const v = sim.view || { pos: { x: P.x - Math.sin(P.yaw) * -4, y: P.y + 2.2, z: P.z }, dir: [-Math.sin(P.yaw), -0.05, -Math.cos(P.yaw)] };
    return {
      t: sim.t, viewer: P, viewPos: v.pos, viewDir: v.dir, hypoxia: P.hypoxia, night: sim.night,
      onEvent: (type, data) => sim.event(type, data),
      toast: (text, kind) => sim.toast(text, kind),
    };
  }
  sim.hctx = hctx;

  // ---------------------------------------------------------------- local input (subtle hypoxia sway, razor-sharp response)
  function processLocalInput(inp, dt) {
    const P = sim.player;
    const h = P.hypoxia * sim.fxIntensity;
    sim.localInputHist.push({ t: sim.t, mx: inp.mx || 0, mz: inp.mz || 0 });
    if (sim.localInputHist.length > 20) sim.localInputHist.shift();
    const lag = h * 0.025;
    let mx = inp.mx || 0, mz = inp.mz || 0;
    if (lag > 0.015) {
      for (let i = sim.localInputHist.length - 1; i >= 0; i--) {
        const e = sim.localInputHist[i];
        if (sim.t - e.t >= lag) { mx = e.mx; mz = e.mz; break; }
      }
    }
    const suppressSway = P.mode === "ladder" || M.isCornice(P.x, P.z);
    const sway = suppressSway ? 0 : (Math.sin(sim.t * 0.83) * 0.06 * h + Math.sin(sim.t * 2.1) * 0.02 * h);
    const cs = Math.cos(sway), sn = Math.sin(sway);
    return { ...inp, mx: mx * cs - mz * sn, mz: mx * sn + mz * cs };
  }

  // ---------------------------------------------------------------- step
  sim.step = (dt, playerInput = {}) => {
    sim.frame++;
    if (sim.phase === "slide") { sim.t += dt; sim.stats.time += dt; stepSlide(dt); if (sim.rope) stepRope(sim.rope, sim.climbers, dt, floorAt); updateClock(dt); return; }
    if (sim.phase !== "climb") { if (sim.rope) stepRope(sim.rope, sim.climbers, dt, floorAt); return; }
    sim.t += dt;
    sim.sectionT += dt;
    sim.stats.time += dt;
    updateClock(dt);
    const P = sim.player;
    // inputs
    let pin = sim.autopilotOn ? think(sim.autoBrain, sim, dt) : playerInput;
    if (!sim.autopilotOn) {
      pin = processLocalInput(pin, dt);
      if (playerInput.flowSet != null) setFlow(P, playerInput.flowSet);
      if (playerInput.flowDelta) setFlow(P, P.flowSet + playerInput.flowDelta);
    }
    if (sim.forceBrace) pin = { ...pin, brace: true };
    sim._lastPlayerInput = pin;
    const inputs = new Map();
    for (const c of sim.climbers) inputs.set(c.id, c.isLocal ? pin : think(sim.brains.get(c.id), sim, dt));
    // AI "Hold!" when bracing for a fall
    if (sim.fallState && !sim.fallState.saidHold) {
      for (const c of sim.climbers) {
        if (!c.isLocal && inputs.get(c.id).brace && c.mode !== "fall") { sim.fallState.saidHold = true; botSay(c, "hold", true); break; }
      }
    }
    // interactions (edge inputs)
    if (!sim.autopilotOn && P.mode !== "fall" && P.mode !== "down") {
      if (pin.clip) sim.interact(P);
      if (pin.give) sim.giveO2(P);
    }
    // climbers
    for (const c of sim.climbers) {
      stepClimber(c, inputs.get(c.id), dt, W);
      c.hauling = false;
    }
    stepHazards(dt);
    stepFalls(dt);
    if (sim.phase !== "climb") return;
    // re-clip at anchors / leave fixed ropes (snappy transfer without killing stride momentum)
    for (const c of sim.climbers) {
      if (c.mode === "fall" || c.mode === "down" || c.mode === "arrest") continue;
      c.routeS = M.routeQuery(c.x, c.z, c.routeS).s;
      if (c.clip && c.busy <= 0) {
        const fr = c.clip.fr;
        const next = fr.anchors[c.clip.k + 1];
        if (!next) { if (c.routeS > fr.s1 + 0.6) { c.clip = null; sim.event("unclip", { id: c.id }); if (c.isLocal) sim.toast("End of the fixed rope — unclipped", "info"); } }
        else if (len3(next.x - c.x, next.y - 0.5 - c.y, next.z - c.z) < 1.1 || c.routeS > next.s + 0.5) {
          c.busy = 0.28 * diff.reclip; c.busyKind = "reclip";
          const k = c.clip.k + 1;
          c.busyCb = () => { if (c.clip) { c.clip.k = k; sim.event("reclip", { id: c.id }); } };
        }
        if (c.clip && Math.abs(M.routeQuery(c.x, c.z, c.routeS).d) > 5) { c.clip = null; if (c.isLocal) sim.toast("Too far from the fixed rope — unclipped", "warn"); }
      }
    }
    // team rope constraint (gameplay level), then rope dynamics (visual + tension)
    if (sim.rope) {
      const team = sim.climbers;
      const FS = sim.fallState;
      // straight-line limit, shortened when the rope wraps an edge (crevasse lip, ridge crest)
      const R = sim.rope;
      const wrap = (s) => {
        const o = s * R.sub * 3, e = (s + 1) * R.sub * 3, P2 = R.points;
        const chord = Math.hypot(P2[e] - P2[o], P2[e + 1] - P2[o + 1], P2[e + 2] - P2[o + 2]);
        return clamp(chord / Math.max(chord, R.length[s] || chord), 0.6, 1);
      };
      const maxLen = (s) => {
        const a = team[s], b = team[s + 1];
        let L = ROPE.SEG;
        if (isFaller(a) || isFaller(b)) L = ROPE.SEG * (1 + ROPE.MAX_STRETCH);
        else if (FS && FS.arrestT != null && (isHanging(a) || isHanging(b))) L = ROPE.SEG * (1 + ROPE.MAX_STRETCH * clamp(1 - (sim.t - FS.arrestT) / 0.6));
        return L * (R.length[s] > ROPE.SEG * 0.98 ? wrap(s) : 1);
      };
      const weight = (a, b) => {
        if (isFaller(a)) return 1;
        if (isFaller(b)) return 0;
        if (isHanging(a)) return 1;
        if (isHanging(b)) return 0;
        if (a.mode === "arrest" || a.brace || a.mode === "ladder") return 0;
        if (a.gait === "front" && a.axeL === 2 && a.axeR === 2) return 0.08;
        if (a.clip) return 0.15;
        if (a.mode === "down") return 0.5;
        // During normal climbing, gently urge lagging followers forward instead of wall-blocking the player
        const dx = a.x - b.x, dz = a.z - b.z, dl = Math.hypot(dx, dz) || 1;
        const away = (a.vx * dx + a.vz * dz) / dl;
        if (a.isLocal && !b.isLocal) return away > 0.05 ? 0.38 : 0.25;
        if (!a.isLocal && b.isLocal) return away > 0.05 ? 0.72 : 0.62;
        return away > 0.05 ? 0.65 : 0.35;
      };
      const snapY = () => {
        for (const c of team) {
          if (c.mode === "fall" && c.fall && c.fall.kind === "drop") continue;
          if (isHanging(c) && c.y < M.height(c.x, c.z) - 0.4) continue;
          if (c.mode !== "ladder" && !c.jump) c.y = c.mode === "fall" ? floorAt(c.x, c.z) : M.height(c.x, c.z);
        }
      };
      constrainTeam(team, maxLen, weight, 4);
      snapY();
      constrainTeam(team, maxLen, weight, 2);
      snapY();
      stepRope(sim.rope, team, dt, floorAt);
      for (const c of team) {
        const prev = c.ropeTension;
        c.ropeTension = climberTension(sim.rope, c.idx);
        if (c.isLocal && prev < 0.85 && c.ropeTension >= 0.95 && sim.t - (sim._lastTautT || 0) > 1.5) { sim._lastTautT = sim.t; sim.event("ropeTaut", { amount: c.ropeTension }); }
      }
      sim.stats.maxStretch = Math.max(sim.stats.maxStretch, sim.rope.curStretch || 0);
    }
    // oxygen
    for (const c of sim.climbers) {
      const was = c.o2 > 0;
      stepOxygen(c, dt, { alt: M.altOf(c.y), diff, rng: sim.rng, onEvent: (type, d) => { sim.event(type, d); if (c.isLocal && type === "o2swap") sim.toast("Swapped to a fresh O2 bottle", "good"); } });
      if (c.isLocal && was && c.o2 <= 0 && c.bottles <= 0) { sim.toast("Your O2 bottle is empty!", "bad"); sim.event("o2", { on: false }); }
    }
    sim.stats.o2Used = P.o2Used;
    // hallucinations (local viewer only)
    const D = sim.local.director;
    D.update(dt, hctx());
    sim.stats.halluSpotted = D.stats.spotted;
    sim.stats.halluFooled = D.stats.fooled;
    sim.stats.halluSeen = D.stats.spawned;
    // pings expire
    for (const c of sim.climbers) if (c.ping && sim.t - c.ping.t > 4) c.ping = null;
    // section completion
    const camp = M.camps[sim.section + 1];
    const dP = len2(P.x - camp.x, P.z - camp.z);
    const leadAt = sim.climbers.some((c) => len2(c.x - camp.x, c.z - camp.z) < 7);
    if (P.mode !== "fall" && P.mode !== "down" && !sim.fallState && (dP < 9 || (leadAt && dP < 22 && P.routeS > camp.s - 22))) completeSection();
  };

  function completeSection() {
    const idx = sim.section;
    sim.stats.sectionTimes[idx] = +(sim.sectionT).toFixed(1);
    const last = idx === M.sections.length - 1;
    sim.phase = last ? "summit" : "camp";
    sim.phaseT = 0;
    for (const c of sim.climbers) { c.clip = null; if (last) { c.mode = "summit"; c.emote = "summit"; c.emoteT = 99; } else c.mode = "rest"; }
    sim.event(last ? "summit" : "camp", { section: idx, camp: M.camps[idx + 1].name, time: sim.sectionT });
  }
  sim.completeSection = completeSection;

  // ---------------------------------------------------------------- ping (local only)
  sim.ping = (origin, dir) => {
    const P = sim.player;
    if (!origin) { const v = hctx(); origin = v.viewPos; dir = v.viewDir; }
    const D = sim.local.director;
    const responder = nearestBot(P);
    const say = (kind, text) => { if (responder) sim.callout(responder, text || LINES[kind][0], kind); else sim.callout(radio, text || LINES[kind][0], kind); };
    sim.event("ping", { id: P.id });
    const h = D.pingQuery(origin, dir);
    // real targets in the cone
    const real = nearestRealTarget(origin, dir);
    if (h && (!real || h._d < real.dist || h._ang < real.ang)) {
      D.spot(h);
      P.stamina = Math.min(1, P.stamina + 0.18);
      if (P.hypoxiaLock == null) P.hypoxia = Math.max(0, P.hypoxia - 0.05);
      P.ping = { kind: "nothing", x: h.x, y: h.y, z: h.z, t: sim.t };
      say("nothing", sim.rng.pick(LINES.nothing));
      sim.toast("Reality check — cleared your head (+stamina)", "good");
      sim.stats.halluSpotted = D.stats.spotted;
      return { kind: "hallucination", id: h.id };
    }
    if (real) {
      P.ping = { kind: real.kind, x: real.x, y: real.y, z: real.z, t: sim.t };
      if (real.kind === "crevasse-hidden") {
        sim.revealCrevasse(real.cv, P);
        say("crevasse", "Yeah, I see it — crevasse. Step wide.");
      } else say("see", `${sim.rng.pick(LINES.see)}${real.label ? " " + real.label : ""}`);
      return { kind: "real", target: real.kind };
    }
    if (D.voice && !D.voice.gone) {
      say("hear", sim.rng.pick(LINES.hear));
      D.spot(D.voice);
      P.stamina = Math.min(1, P.stamina + 0.12);
      return { kind: "voice" };
    }
    const hit = raycastTerrain(origin, dir, 150);
    if (hit) P.ping = { kind: "spot", x: hit[0], y: hit[1], z: hit[2], t: sim.t };
    say("what", sim.rng.pick(LINES.what));
    return { kind: "none" };
  };
  function raycastTerrain(o, d, maxD) {
    let prev = 0;
    for (let s = 1; s < maxD; s += 1.5) {
      const x = o.x + d[0] * s, y = o.y + d[1] * s, z = o.z + d[2] * s;
      if (y <= M.height(x, z)) {
        let lo = prev, hi = s;
        for (let k = 0; k < 8; k++) {
          const m = (lo + hi) / 2;
          if (o.y + d[1] * m <= M.height(o.x + d[0] * m, o.z + d[2] * m)) hi = m; else lo = m;
        }
        return [o.x + d[0] * hi, o.y + d[1] * hi, o.z + d[2] * hi];
      }
      prev = s;
    }
    return null;
  }
  sim.raycastTerrain = raycastTerrain;
  function nearestRealTarget(o, d) {
    const cands = [];
    for (const L of M.ladders) cands.push({ kind: "ladder", x: (L.a[0] + L.b[0]) / 2, y: L.a[1] + 0.5, z: (L.a[2] + L.b[2]) / 2, size: 2.5, label: "That's the ladder." });
    for (const a of M.anchors) cands.push({ kind: "anchor", x: a.x, y: a.y, z: a.z, size: 1.2, label: "Anchor's good." });
    for (const k of sim.caches) if (!k.taken) cands.push({ kind: "cache", x: k.x, y: k.y + 0.5, z: k.z, size: 1.5, label: "O2 cache — grab it." });
    for (const c of M.camps) cands.push({ kind: "camp", x: c.x, y: c.y + 1, z: c.z, size: 6, label: `${c.name}.` });
    for (const c of sim.climbers) if (!c.isLocal) cands.push({ kind: "teammate", x: c.x, y: c.y + 1, z: c.z, size: 1.2, label: "That's me, waving!" });
    for (const s of M.seracs) if (s.sec === sim.section || sim.section === 0) cands.push({ kind: "serac", x: s.x, y: s.y + s.size * 0.5, z: s.z, size: s.size * 0.6, label: "Big serac. Don't linger under it." });
    for (const cv of M.crevasses) {
      if (Math.hypot(cv.x - o.x, cv.z - o.z) > 60) continue;
      const st = crevState(cv.id);
      cands.push({ kind: cv.hidden && !st.revealed && !st.collapsed ? "crevasse-hidden" : "crevasse", cv, x: cv.x, y: cv.y, z: cv.z, size: cv.hidden ? 2.5 : 4, label: "Crevasse." });
    }
    let best = null;
    for (const c of cands) {
      const tx = c.x - o.x, ty = c.y - o.y, tz = c.z - o.z;
      const tl = Math.hypot(tx, ty, tz);
      if (tl > 160 || tl < 0.5 || (c.kind === "camp" && tl < 15)) continue;
      const cos = (tx * d[0] + ty * d[1] + tz * d[2]) / tl;
      const ang = Math.acos(clamp(cos, -1, 1));
      if (ang < 0.09 + Math.atan2(c.size, tl)) { if (!best || ang < best.ang) best = { ...c, ang, dist: tl }; }
    }
    return best;
  }

  // ---------------------------------------------------------------- test / debug hooks
  sim.forceSlip = (id) => {
    const c = id == null ? sim.player : sim.climbers.find((x) => x.id === id || x.name === id) || sim.player;
    // put them on steep ground semantics: a real fall (not a stumble)
    if (c.mode === "ladder") { startFall(c, "ladder"); return c.id; }
    const slope = M.slopeDeg(c.x, c.z);
    if (slope < 24) { startFall(c, "forced"); return c.id; }
    c.slipRisk = 1.01;
    c.slipping = true; c.slipT = 0.01;
    return c.id;
  };
  sim.setO2 = (v) => { sim.player.o2 = clamp(v); };
  sim.setHypoxia = (v) => { sim.player.hypoxiaLock = v == null || v < 0 ? null : clamp(v); if (v != null && v >= 0) sim.player.hypoxia = clamp(v); };
  sim.forceHallucination = (id) => sim.local.director.force(id, hctx());
  sim.teleport = (where) => {
    if (where && typeof where === "object" && "x" in where) {
      const P = sim.player;
      const dx = where.x - P.x, dz = where.z - P.z;
      for (const c of sim.climbers) {
        placeClimber(c, c.x + dx, c.z + dz, M, c.yaw);
        c.routeS = M.routeQuery(c.x, c.z).s;
      }
      resetRope(sim.rope, sim.climbers, floorAt);
      sim.fallState = null;
      return;
    }
    let idx = where;
    if (typeof where === "string") idx = M.sections.findIndex((s) => s.id === where || s.name === where);
    if (typeof idx === "number" && idx >= 0) sim.startSection(idx);
  };
  /** Move the whole team to route arc length s (keeping rope order). */
  sim.teleportS = (s) => {
    const spacing = ROPE.SEG * 0.68;
    for (const c of sim.climbers) {
      const p = routePoint(s - c.idx * spacing);
      placeClimber(c, p.x, p.z, M, yawOf(p.tx, p.tz));
      c.routeS = Math.max(0, s - c.idx * spacing);
      c.crumbs.length = 0; c.crumbPL = 0;
      for (let k = 20; k >= 0; k--) { const q = routePoint(s - c.idx * spacing - k); const y = M.height(q.x, q.z); const last = c.crumbs[c.crumbs.length - 1]; if (last) c.crumbPL += len3(q.x - last.x, y - last.y, q.z - last.z); c.crumbs.push({ x: q.x, y, z: q.z, pl: c.crumbPL }); }
    }
    sim.section = M.sectionAt(s);
    resetRope(sim.rope, sim.climbers, floorAt);
    sim.fallState = null;
  };

  // ---------------------------------------------------------------- HUD data (DOM-free)
  sim.hudData = () => {
    const P = sim.player;
    const S = M.sections[sim.section];
    const camp = M.camps[sim.section + 1];
    const FS = sim.fallState;
    const prompts = [], warnings = [];
    const fallingOther = FS && !FS.resolved && sim.climbers.some((c) => isFaller(c) && c !== P);
    if (P.slipping) prompts.push({ key: "SHIFT", text: "BRACE!", urgent: true });
    if (fallingOther && P.mode !== "fall") { prompts.push({ key: "SHIFT", text: "BRACE — HOLD THE ROPE!", urgent: true }); warnings.push("FALLING!"); }
    if (P.mode === "fall") { warnings.push("FALLING!"); if (P.fall && P.fall.canSelfArrest) prompts.push({ key: "SHIFT", text: "Self-arrest!", urgent: true }); }
    if (isHanging(P)) prompts.push({ key: "W", text: "Climb back up the rope" });
    if (P.mode === "arrest" && sim.anyHanging()) prompts.push({ key: "R", text: "Hold to haul" });
    const H = sim.hazards;
    if (H.gust && sim.inGustZone(P)) { warnings.push("GUST!"); if (H.gust.phase === "tell") prompts.push({ key: "SHIFT", text: "Brace for the gust", urgent: true }); }
    if (H.slough && sim.inSloughZone(P)) { warnings.push("SLOUGH!"); prompts.push({ key: "SHIFT", text: "Brace — snow from above", urgent: true }); }
    if (H.ice.some((s) => !s.done && Math.hypot(s.x - P.x, s.z - P.z) < s.r + 6)) warnings.push("ICE!");
    if (M.isCornice(P.x, P.z)) warnings.push("CORNICE — STEP BACK!");
    if (P.mode === "ladder") prompts.push({ key: "A / D", text: "Balance centered for speed boost" });
    else if (P.gait === "kick" && P.mode === "climb") prompts.push({ key: "LMB/RMB · J/K", text: "Alternate kick-steps in rhythm (or hold W)" });
    else if (P.gait === "front" && P.mode === "climb") prompts.push({ key: "LMB/RMB · J/K", text: "Alternate axe swings" });
    const fr = sim.fixedRopeNear(P, 3.0);
    const nearLad = P.mode !== "ladder" && P.gait === "walk" ? sim.ladderNear(P, 2.5) : null;
    if (nearLad) prompts.push({ key: "E", text: "Step onto the ladder" });
    else if (P.clip) prompts.push({ key: "E", text: P.busyKind === "reclip" ? "Re-clipping past anchor..." : "Unclip (+14% speed, unprotected)" });
    else if (fr && P.routeS < fr.s1 - 1) prompts.push({ key: "E", text: "Clip in to the fixed rope" });
    else if (sim.local.director.nearFakeRope(P.x, P.z, 3.0)) prompts.push({ key: "E", text: "Clip in to the fixed rope" });
    if (sim.cacheNear(P, 2.8) || sim.local.director.nearFakeCache(P.x, P.z)) prompts.push({ key: "E", text: "Take the O2 bottle" });
    const needy = sim.climbers.find((o) => o !== P && o.asked && o.o2 < 0.45 && len3(o.x - P.x, o.y - P.y, o.z - P.z) < 22);
    if (needy) prompts.push({ key: "G", text: P.bottles > 0 ? `Give ${needy.name} a bottle` : `${needy.name} needs O2 — you have none spare` });
    if (P.o2 <= 0.12 && P.flowSet > 0) warnings.push("LOW O2");
    if (P.stamina < 0.15) warnings.push("EXHAUSTED");
    if (sim.weather.late > 0) warnings.push("PAST TURNAROUND");
    const dCamp = Math.max(0, camp.s - P.routeS);
    return {
      alt: Math.round(M.altOf(P.y)),
      o2: P.o2, o2Shown: P.o2Shown, o2Flow: P.o2Flow, flowSet: P.flowSet, bottles: P.bottles,
      stamina: P.stamina, hypoxia: P.hypoxia,
      team: sim.climbers.map((c) => ({
        id: c.id, name: c.name, color: c.look.suit, alt: Math.round(M.altOf(c.y)), o2: c.o2,
        status: c.mode === "fall" ? "falling" : isHanging(c) ? "hanging" : c.mode === "arrest" ? "holding" : c.brace ? "braced" : c.asked ? "needs O2" : c.mode,
        dist: +len3(c.x - P.x, c.y - P.y, c.z - P.z).toFixed(1), isLocal: c.isLocal, idx: c.idx,
      })),
      ropeTension: P.ropeTension,
      rope: sim.rope ? Array.from(sim.rope.tension) : [],
      section: { idx: sim.section, id: S.id, name: S.name },
      nextCamp: { name: camp.name, alt: camp.alt, dist: Math.round(dCamp) },
      progress: clamp((P.routeS - S.s0) / (S.s1 - S.s0)),
      objective: OBJECTIVES[sim.section],
      pings: [], prompts, warnings,
      timer: { clock: fmtClock(sim.clock), turnaround: sim.weather.turnaround, late: sim.weather.late > 0, elapsed: sim.sectionT, total: sim.stats.time },
      // extras (core)
      mode: P.mode, gait: P.gait, slipRisk: clamp(P.slipRisk), slipping: P.slipping,
      momentum: P.momentum || 0, speed: P.speed || 0,
      o2Boost: P.o2 > 0 && P.flowSet >= 3 ? P.flowSet : 0,
      unclippedBoost: !P.clip && W.inFixedZone(P),
      balance: P.mode === "ladder" && P.ladder ? P.ladder.bal : null,
      rhythm: P.gait === "kick" ? {
        since: sim.t - P.kick.last,
        target: (KICK.T + KICK.T_HYP * P.hypoxia) / Math.sqrt(diff.speed),
        window: KICK.WIN * (1 - 0.35 * P.hypoxia) * diff.win,
        last: sim.t - P.kick.lastQT < 0.8 ? P.kick.lastQ : null,
        combo: P.kick.combo,
        nextSide: P.kick.side <= 0 ? "R" : "L",
      } : null,
      axes: P.gait === "front" ? { L: P.axeL, R: P.axeR, combo: P.front.combo || 0 } : null,
      clip: !!P.clip, busy: P.busy > 0 ? { kind: P.busyKind, left: P.busy } : null,
      falling: FS && !FS.resolved ? { t: sim.t - FS.callT, window: diff.shockDelay, braced: P.brace } : null,
      storm: sim.weather.storm, night: sim.night, whiteout: sim.weather.whiteout,
      difficulty: diff.name,
    };
  };

  /** Compact state snapshot (test API). */
  sim.state = () => ({
    t: +sim.t.toFixed(2), phase: sim.phase, section: sim.section, sectionT: +sim.sectionT.toFixed(1),
    clock: fmtClock(sim.clock), night: +sim.night.toFixed(2), storm: +sim.weather.storm.toFixed(2),
    fall: sim.fallState ? { resolved: sim.fallState.resolved, load: sim.fallState.lastLoad, cap: sim.fallState.lastCap } : null,
    climbers: sim.climbers.map((c) => ({ id: c.id, name: c.name, isLocal: c.isLocal, idx: c.idx, mode: c.mode, gait: c.gait, x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), alt: Math.round(M.altOf(c.y)), routeS: +c.routeS.toFixed(1), o2: +c.o2.toFixed(3), o2Shown: +(c.o2Shown ?? c.o2).toFixed(3), flow: c.flowSet, hypoxia: +c.hypoxia.toFixed(3), stamina: +c.stamina.toFixed(2), tension: +c.ropeTension.toFixed(2), clip: !!c.clip, bottles: c.bottles })),
    rope: sim.rope ? { maxStretch: +sim.rope.maxStretch.toFixed(4), cur: +(sim.rope.curStretch || 0).toFixed(4), energy: +sim.rope.energy.toFixed(2), resets: sim.rope.resets } : null,
    halluc: sim.local.director.active.map((a) => ({ id: a.id, trap: a.trap, alpha: +a.alpha.toFixed(2), x: +a.x.toFixed(1), y: +a.y.toFixed(1), z: +a.z.toFixed(1) })),
    stats: { ...sim.stats },
  });

  sim.startSection(opts.section ?? 0);
  return sim;
}

/** Drain queued events/callouts/toasts (main loop / tests). */
export function drain(sim) {
  const out = { events: sim.events, callouts: sim.callouts, toasts: sim.toasts };
  sim.events = []; sim.callouts = []; sim.toasts = [];
  return out;
}
