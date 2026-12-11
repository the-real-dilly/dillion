// Dilly Motorsport - race control: sessions, starts, timing, flags, pit stops, cautions, penalties.
// Pure logic (no DOM / three.js) so it runs headless in node tests.
//
//   const R = createRace({ series, track, laps, field, difficulty, session, ... });
//   stepRace(R)            // one fixed physics step (DT)
//   advanceRace(R, sec)    // many steps
//   raceState(R)           // HUD contract object
//   results(R)             // classification
import { clamp, lerp, mulberry32, fmtLap } from "./util.js?v=20261211164850";
import { getTrack, trackDef, wrapS, dS, inRange, pitLaneLat, mapPoints, sampleArr } from "./tracks.js?v=20261211164850";
import { DT, SERIES, makeCar, placeCar, createWorld, stepWorld, resetToTrack, gearRatios } from "./physics.js?v=20261211164850";
import { makeDriverAI, aiDrive, aiEnterPit, aiLeavePit, aiResetMode, lineLat, speedProfile, DIFFICULTY } from "./ai.js?v=20261211164850";

void gearRatios; void SERIES;

// ---------------------------------------------------------------------------------------------
// fictional field
// ---------------------------------------------------------------------------------------------
const FIRST = ["Dilly", "Gus", "Penny", "Rory", "Tess", "Mo", "Ivy", "Otto", "Bea", "Cass", "Juno", "Rex", "Lulu", "Hank", "Pip",
  "Wren", "Ozzie", "Marlo", "Suki", "Dex", "Fern", "Bram", "Nell", "Tibor", "Zuzu", "Kit", "Mabel", "Rocco", "Edie", "Vik",
  "Clem", "Pearl", "Lars", "Opal", "Benji", "Tilda", "Arlo", "Greta", "Fritz", "Coco", "Nash", "Elsie", "Hugo", "Rosa"];
const LAST = ["Brineworth", "Gherkinson", "Vinegaro", "Crunchley", "Dillwyn", "Picklesby", "Saltmarsh", "Cornichon", "Jarvis",
  "Spearman", "Kettlewell", "Bramley", "Dillinger-Pope", "Sourbeck", "Cucumbry", "Brackwater", "Mustardseed", "Peppercorn",
  "Garlick", "Fennelly", "Crockett", "Vatsworth", "Snapwell", "Tanglebrook", "Okra", "Relishaw", "Barrelman", "Pickett",
  "Zestwick", "Wedgewood", "Halfsour", "Kosherby", "Dillsworth", "Brinsley", "Speargrass", "Cloverdale", "Jarrow", "Puckett",
  "Tangwell", "Sprigg", "Cellarman", "Fizzwick", "Grovesend", "Seedley"];

export const SESSIONS = ["race", "practice", "quali"];

const DEFAULTS = {
  series: "formula", track: "dillvalley", laps: null, field: null, difficulty: "pro", session: "race",
  playerName: "You", playerNumber: 7, playerLivery: 0, startPos: null, playerAI: false, noPlayer: false,
  fuelMult: 1, tyreMult: 1, damageMult: 1, cautions: true, debrisRate: 1 / 900, seed: 1,
  assists: null
};

// ---------------------------------------------------------------------------------------------
export function createRace(cfgIn = {}) {
  const cfg = Object.assign({}, DEFAULTS, cfgIn);
  const series = cfg.series === "stock" ? "stock" : "formula";
  const def = trackDef(cfg.track) || trackDef("dillvalley");
  const T = getTrack(def.id);
  const rnd = mulberry32(cfg.seed * 9973 + 17);
  const session = SESSIONS.includes(cfg.session) ? cfg.session : "race";
  let field = cfg.field ?? (series === "formula" ? 20 : 30);
  if (session === "quali") field = 1;
  if (session === "practice") field = Math.max(1, cfg.field ?? 1);
  field = clamp(field | 0, 1, T.grid.length);
  const totalLaps = session === "race" ? Math.max(1, cfg.laps ?? def.laps[series]) : (session === "quali" ? 1 : 9999);
  const W = createWorld(T, { fuelMult: cfg.fuelMult, tyreMult: cfg.tyreMult, damageMult: cfg.damageMult });
  // Formula Brine: standing starts; Pickle Cup: always rolling starts behind the pace car
  const startKind = session !== "race" ? "none" : (series === "stock" ? "rolling" : "standing");
  const R = {
    cfg, series, def, T, W, session, totalLaps, field, rnd, startKind,
    cars: [], player: null, paceCar: null, pace: null, vpace: null,
    phase: "pre", flag: "none", time: 0, raceStart: 0, countdown: 0, lights: 0, lightsOutAt: 0,
    caution: { active: false, phase: "none", lapsLeft: 0, count: 0, laps: 0, reason: "", t: 0, wreckS: 0 },
    leaderLaps: 0, finished: false, finishT: 0, chequeredAt: 0, order: [], sorted: [],
    loopN: 40, loopT: new Map(), messages: [], events: W.events, stepN: 0, wrecks: 0,
    incidents: [], _incT: 0, _orderT: 0, _lineT: 0, results: null,
    localYellow: null
  };
  R.localYellow = (car) => localYellowFor(R, car);

  // drivers
  const usedNames = new Set();
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const name = () => { for (let k = 0; k < 50; k++) { const n = pick(FIRST) + " " + pick(LAST); if (!usedNames.has(n)) { usedNames.add(n); return n; } } return "Driver " + usedNames.size; };
  const numbers = new Set([cfg.playerNumber]);
  const num = () => { for (;;) { const n = 2 + Math.floor(rnd() * 97); if (!numbers.has(n)) { numbers.add(n); return n; } } };
  const gearFactor = def.gear[series] ?? 1;
  const powerMult = series === "stock" ? (def.restrictor ?? 1) : 1;
  const hasPlayer = !cfg.noPlayer;
  let playerSlot = hasPlayer ? (cfg.startPos != null ? clamp((cfg.startPos | 0) - 1, 0, field - 1) : Math.min(field - 1, Math.floor(field * 0.6))) : -1;
  if (session !== "race") playerSlot = 0;
  for (let k = 0; k < field; k++) {
    const isPlayer = k === playerSlot;
    const car = makeCar(series, {
      id: k, liveryId: isPlayer ? cfg.playerLivery : (k * 7 + 3) % 24, driverName: isPlayer ? cfg.playerName : name(),
      number: isPlayer ? cfg.playerNumber : num(), gearFactor, powerMult
    });
    car.gearFactor = gearFactor; car.powerMult = powerMult;
    car.isPlayer = isPlayer;
    car.rd = newRD(car);
    W.cars.push(car); R.cars.push(car);
    if (!isPlayer || cfg.playerAI) {
      makeDriverAI(car, T, { difficulty: cfg.difficulty, seed: cfg.seed, skill: isPlayer ? 0.9 : undefined });
      // grid order loosely follows pace (faster drivers further up), with some shuffle
    } else {
      if (cfg.assists) Object.assign(car.assist, cfg.assists);
    }
    if (isPlayer) R.player = car;
  }
  if (session === "race") {
    // order the AI by pace (quick ones in front) with noise; player keeps its slot
    const ais = R.cars.filter((c) => !c.isPlayer).sort((a, b) => (b.ai.pace + (rnd() - 0.5) * 0.02) - (a.ai.pace + (rnd() - 0.5) * 0.02));
    const order = [];
    for (let k = 0, j = 0; k < field; k++) order.push(k === playerSlot ? R.player : ais[j++]);
    R.gridOrder = order;
  } else R.gridOrder = R.cars.slice();
  // fuel load: enough for the race (+ margin) if it fits, else a full tank
  for (const c of R.cars) {
    const sp = c.spec;
    const lapEst = speedProfile(T, series, 1, { gearFactor, powerMult }).lapEst;
    const perLap = sp.fuelRate * lapEst * 0.85 * cfg.fuelMult;
    c.rd.fuelPerLapEst = perLap;
    c.fuel = session === "race" ? Math.min(c.fuelMax, Math.max(perLap * (totalLaps + 1.3) + 1.5, c.fuelMax * 0.25)) : Math.min(c.fuelMax, perLap * 6 + 2);
  }
  // pace car (stock: rolling starts + cautions)
  if (series === "stock" && session === "race") {
    const pc = makeCar("pace", { id: 999, liveryId: 0, driverName: "Pace Car", number: 0 });
    pc.isPace = true; pc.series = "pace";
    makeDriverAI(pc, T, { difficulty: "pro", skill: 0.5, seed: 3 });
    pc.ai.vMax = def.paceSpeed;
    pc.rd = newRD(pc);
    W.cars.push(pc);
    R.pace = pc;
    R.vpace = { s: 0, vf: 0, lat: 0, isPace: true, x: 0, z: 0, speed: 0 };
  }
  setupStart(R);
  updateOrder(R); // positions are valid before the first step (grid HUD / tower)
  return R;
}

function newRD(car) {
  return {
    laps: -1, lapStart: 0, lastLap: 0, bestLap: 0, curLapValid: true, sector: 0, secStart: 0,
    lastSec: [0, 0, 0], bestSec: [0, 0, 0], curSec: [0, 0, 0], loops: new Float64Array(41), bestLoops: null,
    lastS: car.s || 0, loopIdx: 0, gapS: 0, lapsDown: 0, finished: false, finishT: 0, progress: 0,
    pitRequest: false, pitState: "none", pitStops: 0, serviceT: 0, serviceTotal: 0, box: null, speeding: false,
    penaltyS: 0, warnings: 0, cutT: 0, cutCount: 0, fuelLapStart: 0, fuelPerLap: 0, fuelPerLapEst: 0,
    retiredAt: 0, stoppedT: 0, towed: false, pos: 0, startPos: 0, boostEligible: false, zone: -1, lucky: false,
    cutFlagT: 0, msg: ""
  };
}

// ---------------------------------------------------------------------------------------------
// session setup
// ---------------------------------------------------------------------------------------------
function setupStart(R) {
  const { T, def, cars } = R;
  if (R.session === "quali") {
    const c = R.player || cars[0];
    const s0 = wrapS(T, -Math.min(650, T.L * 0.3));
    placeCar(c, T, s0, lineLatFor(c, T, s0), 32);
    c.gear = 3;
    c.rd.laps = -1;
    R.phase = "green"; R.flag = "green"; R.raceStart = 0;
    msg(R, "Qualifying: one flying lap. Cross the line to start the clock.");
    return;
  }
  if (R.session === "practice") {
    // start in the pit lane at the boxes, AI spread around the lap
    const P = T.pit;
    cars.forEach((c, k) => {
      c.rd.box = P.boxes[k % P.boxes.length];
      if (c.isPlayer) {
        const s = c.rd.box.s + 6;
        placeCar(c, T, s, pitLaneLat(T, s, false) ?? 0, 0);
        c.rd.pitState = "out";
      } else {
        const s = wrapS(T, T.L * (k / cars.length) + 200);
        placeCar(c, T, s, lineLatFor(c, T, s), 30);
      }
      c.rd.laps = -1;
    });
    R.phase = "green"; R.flag = "green";
    msg(R, "Practice: no limits. Press Esc to finish the session.");
    return;
  }
  const order = R.gridOrder;
  order.forEach((c, k) => { c.rd.startPos = k + 1; c.rd.box = T.pit.boxes[k % T.pit.boxes.length]; });
  if (R.startKind === "rolling" && R.pace) {
    const pc = R.pace;
    const s0 = wrapS(T, -(def.rollStart + 260));
    placeCar(pc, T, s0, 0, def.paceSpeed * 0.9);
    pc.gear = 2;
    order.forEach((c, k) => {
      const slot = T.rollGrid[k];
      const s = wrapS(T, s0 - slot.back);
      placeCar(c, T, s, slot.lat, def.paceSpeed * 0.85);
      c.gear = 2;
      if (c.ai) { c.ai.mode = "formation"; c.ai.slot = { back: slot.back, lat: slot.lat }; }
      // crossed the line yet? cars that start ahead of the line (s small) have not "started" their lap 0 yet
      c.rd.laps = -1;
      c.rd.lastS = c.s;
    });
    R.paceCar = pc;
    R.phase = "formation"; R.flag = "yellow";
    msg(R, "Rolling start: hold your spot behind the pace car.");
  } else {
    if (R.pace) { R.pace.hidden = true; R.pace.noCollide = true; placeCar(R.pace, T, T.pit.sOut - 40, pitLaneLat(T, T.pit.sOut - 40, false) ?? 0, 0); }
    order.forEach((c, k) => {
      const g = T.grid[k];
      placeCar(c, T, g.s, g.lat, 0);
      c.gear = 1; c.parked = true;
      if (c.ai) c.ai.mode = "grid";
      c.rd.laps = -1; c.rd.lastS = c.s;
    });
    R.phase = "grid"; R.flag = "none"; R.countdown = 3.0; R.lights = 0;
    R.lightsOutAt = 3.0 + 5 + 0.4 + R.rnd() * 1.6;
    msg(R, "Standing start: lights out and away we go.");
  }
}

function lineLatFor(c, T, s) { return c.ai ? lineLat(c.ai.line, T, s) : 0; }
function msg(R, text, car = null) { R.messages.push({ t: R.time, text, car: car ? car.id : null }); if (R.messages.length > 30) R.messages.shift(); }
function ev(R, type, data = {}) { R.W.events.push(Object.assign({ type }, data)); }

// ---------------------------------------------------------------------------------------------
// main step
// ---------------------------------------------------------------------------------------------
export function stepRace(R) {
  const { W, T } = R;
  const dt = DT;
  R.stepN++;
  // ---- phase machine (pre-physics)
  if (R.phase === "grid") gridPhase(R, dt);
  else if (R.phase === "formation") formationPhase(R, dt);
  if (R.caution.active) cautionPhase(R, dt);
  // ---- sorted list for the AI (insertion sort, nearly sorted every step)
  const S = R.sorted;
  if (S.length !== W.cars.length) { S.length = 0; for (const c of W.cars) S.push(c); }
  for (let i = 1; i < S.length; i++) { const c = S[i]; let j = i - 1; while (j >= 0 && S[j].s > c.s) { S[j + 1] = S[j]; j--; } S[j + 1] = c; }
  const ctx = { T, sorted: S, race: R };
  // ---- drivers
  for (const c of W.cars) {
    if (c.hidden) continue;
    if (c.retired) { c.input.throttle = 0; c.input.brake = 1; c.input.steer = 0; continue; }
    if (c.ai && (!c.isPlayer || R.cfg.playerAI)) aiDrive(c, ctx, dt);
  }
  // ---- per car race logic that touches the inputs (limiter, boost, parked service)
  for (const c of R.cars) preCar(R, c, dt);
  if (R.pace) pacePre(R, dt);
  stepWorld(W, dt);
  R.time += dt;
  // ---- timing / scoring / flags
  for (const c of R.cars) postCar(R, c, dt);
  if (R.pace && !R.pace.hidden) { R.pace.rd.lastS = R.pace.s; }
  R._orderT -= dt;
  if (R._orderT <= 0) { R._orderT = 0.25; updateOrder(R); updateIncidents(R); }
  if (R.session === "race") raceControl(R, dt);
  else if (R.session === "quali") { const c = R.player || R.cars[0]; if (c.rd.laps >= 1 && !R.finished) finish(R); }
}

export function advanceRace(R, sec) {
  const n = Math.max(1, Math.round(sec / DT));
  for (let k = 0; k < n; k++) stepRace(R);
}

// ---------------------------------------------------------------------------------------------
// standing start
// ---------------------------------------------------------------------------------------------
function gridPhase(R, dt) {
  const t = R.time;
  // countdown: 3 s to settle, then 5 lights 1 s apart, then a random hold
  const lit = clamp(Math.floor(t - 3.0) + 1, 0, 5);
  if (lit !== R.lights && t >= 3.0) { R.lights = lit; ev(R, "countdown", { lights: lit }); }
  R.countdown = Math.max(0, R.lightsOutAt - t);
  // jump start: player creeping forward before lights out
  const p = R.player;
  if (p && !R.cfg.playerAI && p.parked && p.input.throttle > 0.5 && t > 3.0 && t < R.lightsOutAt - 0.25 && p.input.clutchDump) {
    // not used: clutch modelling is automatic; jump starts are not possible with the parked hold
  }
  if (t >= R.lightsOutAt) {
    R.lights = 0; R.phase = "green"; R.flag = "green"; R.raceStart = t;
    ev(R, "flagGreen", {});
    msg(R, "Lights out!");
    for (const c of R.cars) {
      c.parked = false;
      if (c.ai && (!c.isPlayer || R.cfg.playerAI)) { c.ai.mode = "launch"; c.ai.launchT = 1.0 + c.ai.reaction; }
      c.rd.lapStart = t; c.rd.secStart = t; c.rd.fuelLapStart = c.fuel;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// rolling start / restarts: pace car leads, peels off, green at the restart zone
// ---------------------------------------------------------------------------------------------
function formationPhase(R, dt) {
  const { T, def } = R;
  const pc = R.pace;
  // the pace car (or its virtual stand-in after it peels off) sets the pace
  if (R.paceCar === pc) {
    pc.ai.vMax = def.paceSpeed;
    // peel off into the pit lane
    if (inRange(T, pc.s, T.L - def.rollStart, T.L - def.rollStart + 60) && pc.ai.mode === "race") {
      peelOff(R);
    }
  } else advanceVirtualPace(R, dt);
  const leader = R.gridOrder.find((c) => !c.retired);
  if (!leader) return;
  // green when the leader reaches the restart zone (after the pace car has peeled off)
  if (R.paceCar !== pc) {
    const toLine = dS(T, leader.s, 0);
    if (toLine > 0 && toLine < def.restartZone) goGreen(R, "Green flag! Rolling start.");
  }
}

function peelOff(R) {
  const pc = R.pace, T = R.T;
  aiEnterPit(pc, null);
  R.vpace.s = pc.s; R.vpace.vf = Math.max(R.def.paceSpeed, pc.vf || 0); R.vpace.lat = 0;
  R.paceCar = R.vpace;
  msg(R, "Pace car is in. Get ready...");
  void T;
}

function advanceVirtualPace(R, dt) {
  const vp = R.vpace;
  vp.vf = R.def.paceSpeed; vp.speed = vp.vf;
  vp.s = wrapS(R.T, vp.s + vp.vf * dt);
}

function goGreen(R, text) {
  R.phase = "green"; R.flag = "green"; R.greenAt = R.time;
  if (!R.raceStart) R.raceStart = R.time;
  R.caution.active = false; R.caution.phase = "none";
  R.paceCar = null;
  for (const c of R.cars) {
    c.rd.curLapValid = false; c.rd.stoppedT = 0;
    if (c.ai && (!c.isPlayer || R.cfg.playerAI) && (c.ai.mode === "formation" || c.ai.mode === "cautionLine")) { c.ai.mode = "race"; c.ai.offsetT = 0; }
    if (c.ai) c.ai.vMax = null;
  }
  ev(R, "flagGreen", {});
  msg(R, text);
}

// pace car management outside formation: park it once it is down the pit lane
function pacePre(R, dt) {
  const pc = R.pace, T = R.T, P = T.pit;
  if (pc.hidden) return;
  // stuck on its way in (blocked / nosed into a wall): it is heading for the garage anyway
  R._paceStuckT = pc.ai.mode === "pit" && pc.speed < 1.5 ? (R._paceStuckT || 0) + dt : 0;
  if (pc.ai.mode === "pit" && ((inRange(T, pc.s, P.sIn, P.sOut) && wrapS(T, pc.s - P.sIn) > 90) || R._paceStuckT > 2.5)) {
    // park out of sight (garage)
    pc.hidden = true; pc.parked = false; pc.noCollide = true;
    pc.vx = pc.vy = pc.vz = 0;
  }
}

function deployPaceCar(R) {
  const pc = R.pace, T = R.T, P = T.pit;
  const s = wrapS(T, P.sOut - Math.min(60, P.len * 0.2));
  placeCar(pc, T, s, pitLaneLat(T, s, false) ?? 0, 12);
  pc.hidden = false; pc.parked = false; pc.noCollide = false; pc.gear = 2;
  aiResetMode(pc); aiLeavePit(pc); pc.ai.inPitPath = true;
  pc.ai.vMax = R.def.paceSpeed;
  R.paceCar = pc;
}

// ---------------------------------------------------------------------------------------------
// cautions (stock): wait -> lead (single file) -> oneToGo (double file) -> green
// ---------------------------------------------------------------------------------------------
function throwCaution(R, reason, s) {
  const C = R.caution;
  if (C.active || R.phase !== "green" || R.finished || R.chequeredAt) return;
  if (!R.pace) return;
  C.active = true; C.phase = "wait"; C.reason = reason; C.t = R.time; C.count++; C.wreckS = s ?? 0;
  C.lapsLeft = R.totalLaps >= 30 ? 3 : 2; C.laps = 0; C.leaderLapAtPickup = null; C.lucky = false; C.formed = false;
  R.flag = "yellow";
  for (const c of R.cars) c.rd.curLapValid = false;
  ev(R, "flagYellow", { reason });
  msg(R, "Caution: " + reason);
  // AI pit decisions under yellow are taken when they approach pit entry
  for (const c of R.cars) if (c.ai) c.ai.cautionPitChecked = false;
}

function cautionPhase(R, dt) {
  const C = R.caution, T = R.T, P = T.pit, def = R.def;
  const pc = R.pace;
  const running = R.order.filter((c) => !c.retired && !c.rd.finished);
  const leader = running[0];
  if (!leader) return;
  const cautionV = def.paceSpeed * 1.35;
  if (C.phase === "wait") {
    // field slows and holds position until the pace car can pull out right in front of the leader
    // ease off gradually (no accordion wrecks): the cap drops ~2.5 m/s per second toward caution pace
    const vCapC = Math.max(cautionV, 95 - (R.time - C.t) * 2.5);
    for (const c of running) if (c.ai && c.ai.mode === "race" && (!c.isPlayer || R.cfg.playerAI)) c.ai.vMax = vCapC;
    const toExit = dS(T, leader.s, P.sOut);
    const lo = Math.min(220, T.L * 0.12), hi = Math.min(900, T.L * 0.35);
    if (pc.hidden && toExit > lo && toExit < hi && R.time - C.t > 2) {
      deployPaceCar(R);
      C.phase = "lead";
      msg(R, "Pace car on track. Line up behind it.");
    }
    return;
  }
  // lead / oneToGo: AI cars form the line
  R._lineT -= dt;
  if (R._lineT <= 0) {
    R._lineT = 0.3;
    const ref = R.paceCar;
    const line = R.cars.filter((c) => !c.retired && !c.hidden && !c.inPitLane && !(c.ai && (c.ai.mode === "pit" || c.ai.mode === "pitExit")))
      .map((c) => ({ c, d: wrapS(T, ref.s - c.s) })).sort((a, b) => a.d - b.d);
    const double = C.phase === "oneToGo";
    let maxErr = 0;
    line.forEach((e, k) => {
      const c = e.c;
      const back = double ? 14 + Math.floor(k / 2) * 10.5 : 14 + k * 10;
      const d = e.d > T.L - 40 ? e.d - T.L : e.d;
      maxErr = Math.max(maxErr, Math.abs(d - back));
      const lat = double ? (k % 2 === 0 ? -2.6 : 2.6) * (T.pit.side < 0 ? 1 : -1) : 0;
      if (c.ai && (!c.isPlayer || R.cfg.playerAI)) {
        if (c.ai.mode === "race" || c.ai.mode === "cautionLine") { c.ai.mode = "cautionLine"; c.ai.slot = { back, lat }; c.ai.vMax = null; }
      }
    });
    C.line = line.map((e) => e.c);
    C.formed = maxErr < 140;
  }
  // pit lane open under caution: AI decides near pit entry
  for (const c of running) {
    if (!c.ai || (c.isPlayer && !R.cfg.playerAI) || c.ai.cautionPitChecked) continue;
    const toIn = dS(T, c.s, P.sIn);
    if (toIn > 60 && toIn < 260 && C.phase === "lead") {
      c.ai.cautionPitChecked = true;
      if (wantsPit(R, c, true)) callPit(R, c);
    }
  }
  // leader laps under caution
  if (C.phase === "lead" && C.leaderLapAtPickup == null && pc && !pc.hidden && pc.ai.mode === "race" && (wrapS(T, pc.s - leader.s) < 250 || C.formed)) C.leaderLapAtPickup = leader.rd.laps;
  if (C.phase === "lead" && C.leaderLapAtPickup != null) {
    const done = leader.rd.laps - C.leaderLapAtPickup;
    // wreck must be cleared (towed) before we go green
    const blocked = R.cars.some((c) => c.retired && !c.hidden);
    if (done >= C.lapsLeft - 1 && !blocked && (C.formed || done >= C.lapsLeft)) {
      C.phase = "oneToGo";
      msg(R, "One to go! Double-file restart.");
      // free pass: first car one lap down gets its lap back
      const lucky = R.order.find((c) => !c.retired && c.rd.lapsDown >= 1);
      if (lucky) { lucky.rd.laps += 1; lucky.rd.lucky = true; msg(R, `Free pass: #${lucky.number} ${lucky.driverName} gets a lap back.`, lucky); }
    }
  }
  if (C.phase === "oneToGo") {
    if (R.paceCar === pc && pc.ai.mode === "race" && inRange(T, pc.s, T.L - def.rollStart, T.L - def.rollStart + 80)) peelOff(R);
    if (R.paceCar !== pc) {
      advanceVirtualPace(R, dt);
      const toLine = dS(T, leader.s, 0);
      if (toLine > 0 && toLine < def.restartZone) goGreen(R, "Green flag! Restart.");
    }
  }
}

// ---------------------------------------------------------------------------------------------
// pit stops
// ---------------------------------------------------------------------------------------------
function wantsPit(R, c, underCaution) {
  const rd = c.rd;
  const lapsLeft = R.totalLaps - Math.max(0, rd.laps);
  if (lapsLeft <= 1) return false;
  const perLap = rd.fuelPerLap || rd.fuelPerLapEst;
  const wear = Math.max(...c.tyreWear);
  const fuelShort = c.fuel < perLap * (lapsLeft + 0.3);
  // under yellow: stop when it is needed (fuel to the end, worn tyres, damage) or for tyres with a long run left;
  // a race-length fuel load does not need topping off
  if (underCaution) return fuelShort || wear > 0.3 || c.damage > 0.25 || (wear > 0.16 && lapsLeft > 10);
  return (fuelShort && c.fuel < perLap * 1.6) || (wear > 0.72 && lapsLeft > 2) || (c.damage > 0.45 && lapsLeft > 3);
}

function callPit(R, c) {
  const rd = c.rd;
  if (rd.pitState !== "none") return;
  rd.pitState = "in";
  if (c.ai && (!c.isPlayer || R.cfg.playerAI)) aiEnterPit(c, rd.box);
}

function serviceFor(R, c) {
  const rd = c.rd, stock = c.series === "stock";
  const lapsLeft = Math.max(0, R.totalLaps - Math.max(0, rd.laps) - 1);
  const perLap = rd.fuelPerLap || rd.fuelPerLapEst;
  const want = R.session === "race" ? Math.min(c.fuelMax, perLap * (lapsLeft + 1.2) + 1) : c.fuelMax * 0.8;
  const add = Math.max(0, want - c.fuel);
  const tyres = Math.max(...c.tyreWear) > 0.18 || c.isPlayer;
  const tyreT = tyres ? (stock ? 4.2 : 2.4) : 0;
  const fuelT = add / (stock ? 4.5 : 6);
  const repairT = c.damage > 0.08 ? 2 + c.damage * 10 : 0;
  return { add, tyres, time: Math.max(tyreT, fuelT) + repairT + 1.2 };
}

function pitLogic(R, c, dt) {
  const rd = c.rd, T = R.T, P = T.pit;
  const inZone = P && inRange(T, c.s, P.sLimA, P.sLimB) && c.inPitLane;
  // player: auto limiter assist
  if (c.isPlayer && !R.cfg.playerAI) {
    c.limiter = !!c.input.limiter || (c.assist.autoLimiter && inZone);
  }
  // speeding in the pit lane
  if (inZone && c.speed > P.limit + 1.2 && !rd.speeding && R.session === "race") {
    rd.speeding = true; rd.penaltyS += 5; rd.msg = "Pit lane speeding: +5 s";
    if (c.isPlayer) msg(R, "Pit lane speeding: +5 s penalty", c);
  }
  if (!c.inPitLane && !inRange(T, c.s, P.sIn, P.sOut)) rd.speeding = false;
  if (c.limiter && !c._limOn && c.isPlayer) ev(R, "pitLimiter", { on: true, car: c });
  if (!c.limiter && c._limOn && c.isPlayer) ev(R, "pitLimiter", { on: false, car: c });
  c._limOn = c.limiter;
  // box stop
  if (rd.pitState === "in" && rd.box && c.inPitLane) {
    const dBox = dS(T, c.s, rd.box.s);
    const stopped = c.speed < (c.isPlayer ? 2.0 : 1.2);
    if (Math.abs(dBox) < (c.isPlayer ? 4.5 : 2.2) && stopped && (c.ai && (!c.isPlayer || R.cfg.playerAI) ? c.ai.atBox : true)) {
      const sv = serviceFor(R, c);
      rd.service = sv; rd.serviceT = sv.time; rd.serviceTotal = sv.time;
      rd.pitState = "service"; c.parked = true; c.inPit = true;
      if (c.isPlayer) msg(R, `Pit stop: ${sv.tyres ? "four tyres" : "no tyres"}${sv.add > 0.5 ? ", fuel" : ""}${c.damage > 0.08 ? ", repairs" : ""}`, c);
    }
  }
  if (rd.pitState === "service") {
    rd.serviceT -= dt;
    c.inPit = true;
    if (rd.serviceT <= 0) {
      const sv = rd.service;
      c.fuel = Math.min(c.fuelMax, c.fuel + sv.add);
      if (sv.tyres) for (let w = 0; w < 4; w++) { c.tyreWear[w] = 0; c.tyreTemp[w] = c.spec.tyre.tInit + 15; }
      if (c.damage > 0.08) c.damage = Math.max(0, c.damage * 0.25);
      rd.pitStops++; rd.pitState = "out"; c.parked = false;
      if (c.ai && (!c.isPlayer || R.cfg.playerAI)) aiLeavePit(c);
      ev(R, "pitDone", { car: c });
    }
  }
  if (rd.pitState === "out" && !c.inPitLane && !inRange(T, c.s, P.sIn, P.sOut)) { rd.pitState = "none"; c.inPit = false; rd.pitRequest = false; }
  if (rd.pitState === "out" && c.ai && c.ai.mode === "race" && !c.inPitLane) { rd.pitState = "none"; c.inPit = false; }
  // player pit request: entering the pit lane with a request (or any time they drive in) heads for the box
  if (c.isPlayer && !R.cfg.playerAI && rd.pitState === "none" && c.inPitLane && inRange(T, c.s, P.sIn, P.boxes[0] ? wrapS(T, P.boxes[0].s - 30) : P.sOut)) {
    rd.pitState = "in";
  }
}

// ---------------------------------------------------------------------------------------------
// per-car pre / post physics
// ---------------------------------------------------------------------------------------------
function preCar(R, c, dt) {
  const rd = c.rd;
  if (c.hidden) return;
  if (R.session !== "quali") pitLogic(R, c, dt);
  // overtake boost (formula): eligible at detection within 1 s of the car ahead, active inside the zone
  c.boostAvail = false;
  if (c.series === "formula" && rd.boostEligible && rd.zone >= 0 && R.flag === "green" && !R.localYellow(c)) {
    const z = R.T.boostZones[rd.zone];
    if (z && inRange(R.T, c.s, z.start, z.end) && c.boostEnergy > 0.02) c.boostAvail = true;
  }
  c.boost = c.boostAvail && !!c.input.boost;
  if (c.boost) c.boostEnergy = Math.max(0, c.boostEnergy - dt * 0.12);
  // finished cars cruise
  if (rd.finished && c.ai) c.ai.vMax = Math.max(38, 90 - (R.time - R.raceStart - rd.finishT) * 2.5);
  if (rd.finished && c.isPlayer && !R.cfg.playerAI && !c.ai) {
    // hand the player car to an autopilot for the cool-down lap
    makeDriverAI(c, R.T, { difficulty: "rookie", skill: 0.5 }); c.ai.vMax = 38;
  }
  // retired cars: stop, then get towed away
  if (c.retired) {
    if (!rd.retiredAt) { rd.retiredAt = R.time; if (c.ai) c.ai.mode = "parked"; }
    if (R.time - rd.retiredAt > (c.isPlayer ? 1e9 : 9)) { c.hidden = true; c.noCollide = true; rd.towed = true; }
  }
}

function postCar(R, c, dt) {
  const rd = c.rd, T = R.T;
  if (c.hidden) { rd.lastS = c.s; return; }
  // AI recovery resets
  if (c.ai && c.ai.needReset) {
    c.ai.needReset = false;
    const s = wrapS(T, c.s - 5);
    resetToTrack(c, R.W, s, lineLat(c.ai.line, T, s));
    aiResetMode(c);
    if (R.caution.active && R.caution.phase !== "wait") c.ai.mode = "cautionLine";
  }
  // AI stuck in the pit lane (pinned on the pit wall): put it back on the lane centre
  if (c.ai && c.inPitLane && (c.ai.mode === "pit" || c.ai.mode === "pitExit") && rd.pitState !== "service" && !c.parked) {
    if (c.speed < 0.6 && !(c.ai.atBox)) rd.pitStuckT = (rd.pitStuckT || 0) + dt; else rd.pitStuckT = 0;
    if (rd.pitStuckT > 2.5) {
      rd.pitStuckT = 0;
      const s = wrapS(T, c.s + 3);
      const l = pitLaneLat(T, s, false);
      if (l != null) { placeCar(c, T, s, l, 3); c.yawRate = 0; }
    }
  }
  // line crossing
  const crossed = rd.lastS > T.L - 60 && c.s < 60 && !(c.ai && c.ai.mode === "grid");
  const back = rd.lastS < 60 && c.s > T.L - 60;
  if (back) rd.laps -= 1; // reversing over the line
  if (crossed && R.phase !== "pre") onLine(R, c);
  // timing loops (gaps + live delta)
  const li = Math.floor(c.s / T.L * R.loopN);
  if (li !== rd.loopIdx) {
    const fwd = ((li - rd.loopIdx + R.loopN) % R.loopN) < R.loopN / 2;
    if (fwd && rd.laps >= 0) {
      const key = rd.laps * R.loopN + li;
      const tl = R.loopT.get(key);
      if (tl == null) { R.loopT.set(key, R.time); rd.gapS = 0; }
      else rd.gapS = R.time - tl;
      rd.loops[li] = R.time - rd.lapStart;
    }
    rd.loopIdx = li;
  }
  // sectors
  const sec = c.s < T.sectors[1] ? 0 : c.s < T.sectors[2] ? 1 : 2;
  if (sec !== rd.sector && rd.laps >= 0) {
    if (sec === rd.sector + 1) {
      const st = R.time - rd.secStart;
      rd.curSec[rd.sector] = st;
      rd.secStart = R.time;
    }
    rd.sector = sec;
  }
  // overtake boost detection points
  if (c.series === "formula" && R.T.boostZones.length) {
    R.T.boostZones.forEach((z, k) => {
      if (passed(T, rd.lastS, c.s, z.detect)) {
        const last = z._lastPass ?? -1e9;
        rd.boostEligible = R.time - last < 1.0 && rd.laps >= 1 && R.phase === "green";
        rd.zone = k;
        z._lastPass = R.time;
      }
      if (rd.zone === k && passed(T, rd.lastS, c.s, z.end)) { rd.boostEligible = false; rd.zone = -1; }
    });
  }
  // track limits: cutting the inside of a corner (centre beyond the kerb) on road / street courses
  if (T.kind !== "oval" && !c.inPitLane && rd.laps >= 0 && c.speed > 15) {
    const i = c.q.i | 0;
    const k = T.kappa[i];
    if (Math.abs(k) > 1 / 260) {
      const insideL = k > 0; // left-hand corner -> inside is the left (negative lat)
      const lim = insideL ? -(T.wl[i] + T.kL[i] + 1.2) : (T.wr[i] + T.kR[i] + 1.2);
      const cut = insideL ? c.lat < lim : c.lat > lim;
      if (cut) rd.cutT += dt; else if (rd.cutT > 0) {
        if (rd.cutT > 0.12 && R.time - rd.cutFlagT > 3) {
          rd.cutFlagT = R.time; rd.curLapValid = false; rd.warnings++;
          if (rd.warnings >= 3 && R.session === "race") { rd.penaltyS += 5; rd.warnings = 0; rd.cutCount++; rd.msg = "Track limits: +5 s"; if (c.isPlayer) msg(R, "Track limits: +5 s penalty", c); }
          else if (c.isPlayer) msg(R, R.session === "race" ? `Track limits warning ${rd.warnings}/3 - lap deleted` : "Track limits - lap deleted", c);
        }
        rd.cutT = 0;
      }
    }
  }
  // stopped / wrecked detection (cautions + local yellows)
  if (!c.inPitLane && !c.parked && R.phase === "green" && rd.laps >= 0 && !rd.finished) {
    const spun = Math.abs(Math.atan2(c.vr || 0, Math.max(Math.abs(c.vf || 0), 1))) > 1.0 && c.speed > 8;
    if (c.speed < 5 || spun || c.retired) rd.stoppedT += dt; else rd.stoppedT = Math.max(0, rd.stoppedT - dt * 2);
  } else rd.stoppedT = 0;
  rd.lastS = c.s;
}

function passed(T, a, b, x) {
  // did s go from a to b passing x (forward, short hop)?
  const d1 = dS(T, a, x), d2 = dS(T, x, b);
  return d1 >= 0 && d2 > 0 && d1 + d2 < 60;
}

function onLine(R, c) {
  const rd = c.rd, t = R.time;
  if (rd.finished) return;
  if (rd.laps >= 0 && (R.phase === "green" || R.phase === "chequered" || R.session !== "race")) {
    const lt = t - rd.lapStart;
    // first racing lap from a standing start includes the run from the grid
    rd.lastLap = lt;
    const valid = rd.curLapValid && !(R.caution.active) && !(c.inPit) && !rd.pitStopThisLap;
    if (valid && (rd.laps > 0 || R.session !== "race") && (!rd.bestLap || lt < rd.bestLap)) {
      rd.bestLap = lt;
      rd.bestLoops = Float64Array.from(rd.loops);
    }
    rd.lastSec = [rd.curSec[0], rd.curSec[1], t - rd.secStart];
    for (let k = 0; k < 3; k++) if (rd.lastSec[k] > 0 && valid && (!rd.bestSec[k] || rd.lastSec[k] < rd.bestSec[k])) rd.bestSec[k] = rd.lastSec[k];
    const used = rd.fuelLapStart - c.fuel;
    if (used > 0 && !R.caution.active) rd.fuelPerLap = rd.fuelPerLap ? lerp(rd.fuelPerLap, used, 0.5) : used;
    if (R.session === "quali") rd.qualiLap = valid ? lt : null;
  }
  rd.laps += 1;
  rd.lapStart = t; rd.secStart = t; rd.curLapValid = true; rd.fuelLapStart = c.fuel; rd.pitStopThisLap = false;
  rd.loops.fill(0);
  rd.sector = 0;
  if (R.session !== "race") return;
  if (R.phase !== "green" && R.phase !== "chequered") return;
  // leader / chequered
  if (rd.laps > R.leaderLaps) R.leaderLaps = rd.laps;
  if (R.chequeredAt || (rd.laps >= R.totalLaps && R.leaderLaps >= R.totalLaps)) {
    if (!R.chequeredAt) { R.chequeredAt = t; R.flag = "chequered"; R.phase = "chequered"; ev(R, "flagChequered", { car: c }); msg(R, `Chequered flag! #${c.number} ${c.driverName} wins.`, c); R.caution.active = false; R.paceCar = null; }
    rd.finished = true; rd.finishT = t - R.raceStart;
  } else if (c.ai && (!c.isPlayer || R.cfg.playerAI) && rd.pitState === "none" && !R.caution.active && wantsPit(R, c, false)) {
    callPit(R, c);
  }
}

// ---------------------------------------------------------------------------------------------
// order, incidents, race control
// ---------------------------------------------------------------------------------------------
function updateOrder(R) {
  const T = R.T;
  for (const c of R.cars) {
    const rd = c.rd;
    rd.progress = rd.laps * T.L + (rd.laps < 0 ? c.s - T.L : c.s);
    if (rd.laps < 0 && c.s < T.L * 0.5) rd.progress = c.s; // already past the line before lap counting began (formation)
  }
  const ord = R.cars.slice().sort((a, b) => {
    const fa = a.rd.finished, fb = b.rd.finished;
    if (fa && fb) return (b.rd.laps - a.rd.laps) || (a.rd.finishT - b.rd.finishT);
    if (fa !== fb) {
      // a finisher is ahead of anyone on the same or a lower lap count
      const f = fa ? a : b, o = fa ? b : a;
      const fAhead = f.rd.laps >= o.rd.laps;
      return fa ? (fAhead ? -1 : 1) : (fAhead ? 1 : -1);
    }
    if (a.retired !== b.retired) return a.retired ? 1 : -1;
    return b.rd.progress - a.rd.progress;
  });
  R.order = ord;
  const lead = ord[0];
  ord.forEach((c, k) => {
    c.rd.pos = k + 1;
    const dl = lead.rd.progress - c.rd.progress;
    c.rd.lapsDown = Math.max(0, Math.floor((dl + (c.s > lead.s ? 0 : 0)) / T.L));
  });
}

function updateIncidents(R) {
  const list = [];
  for (const c of R.cars) {
    if (c.hidden) continue;
    if ((c.rd.stoppedT > 1.0 || c.retired) && !c.inPitLane) list.push(c);
  }
  R.incidents = list;
}

function localYellowFor(R, car) {
  if ((R.series !== "formula" && R.T.kind === "oval") || !R.incidents.length) return false;
  for (const o of R.incidents) {
    if (o === car) continue;
    const d = dS(R.T, car.s, o.s);
    if (d > -20 && d < 280) return true;
  }
  return false;
}

function raceControl(R, dt) {
  const T = R.T;
  // cautions (stock): wrecks, stopped cars, debris
  // (no new cautions once the leader is on the final lap: they race to the flag)
  // full-course cautions run on the ovals (stock); road and street courses use local yellows
  if (R.series === "stock" && T.kind === "oval" && R.cfg.cautions && R.phase === "green" && !R.caution.active && !R.chequeredAt
    && R.leaderLaps < R.totalLaps - 1 && R.time - (R.greenAt || 0) > 12) {
    const stopLim = T.kind === "oval" ? 2.0 : 4.0;
    for (const c of R.cars) {
      if (c.hidden || c.inPitLane) continue;
      if (c.rd.stoppedT > stopLim || (c.retired && !c.rd.towed)) {
        R.wrecks++;
        throwCaution(R, c.retired ? `#${c.number} ${c.driverName} is out` : `#${c.number} ${c.driverName} stopped on track`, c.s);
        break;
      }
    }
    if (!R.caution.active && R.leaderLaps >= 2 && R.leaderLaps < R.totalLaps - 2 && R.rnd() < R.cfg.debrisRate * dt) throwCaution(R, "debris on track", R.rnd() * T.L);
  }
  // chequered -> finished when every running car is home (or a time limit)
  if (R.chequeredAt && !R.finished) {
    const pending = R.cars.filter((c) => !c.retired && !c.rd.finished && !c.hidden);
    const limit = R.time - R.chequeredAt > Math.max(60, R.def.laps ? 90 : 60);
    if (!pending.length || limit) finish(R);
  }
  // overall safety net: hard time limit (some AI stuck forever)
  const lapEst = speedProfile(T, R.series, 1).lapEst;
  if (!R.finished && R.time > (R.totalLaps + 6) * lapEst * 2.2 + 240) { if (!R.chequeredAt) R.chequeredAt = R.time; finish(R); }
}

function finish(R) {
  R.finished = true; R.phase = "finished";
  R.finishT = R.time;
  updateOrder(R);
  R.results = results(R);
}

// ---------------------------------------------------------------------------------------------
// classification
// ---------------------------------------------------------------------------------------------
export function results(R) {
  if (R.session === "quali") {
    const p = R.player || R.cars[0];
    const lap = p.rd.qualiLap || p.rd.bestLap || null;
    // AI reference laps from each simulated driver's pace (field of the series' default size)
    const n = R.series === "formula" ? 20 : 30;
    const rnd = mulberry32(R.cfg.seed * 31 + 7);
    const diff = DIFFICULTY[R.cfg.difficulty] || DIFFICULTY.pro;
    const prof = speedProfile(R.T, R.series, 1, { gearFactor: p.gearFactor, powerMult: p.powerMult });
    const real = R.series === "formula" ? 1.03 : 1.06;
    const rows = [];
    for (let k = 0; k < n - 1; k++) {
      const pace = clamp(diff.pace + (rnd() - 0.5) * 2 * diff.spread, 0.82, 1);
      rows.push({ id: 100 + k, driverName: FIRST[k % FIRST.length] + " " + LAST[(k * 7) % LAST.length], number: 2 + ((k * 13) % 97), lapS: prof.lapEst * real / pace * (1 + rnd() * 0.006), isPlayer: false });
    }
    rows.push({ id: p.id, driverName: p.driverName, number: p.number, lapS: lap, isPlayer: true });
    rows.sort((a, b) => (a.lapS ?? 1e9) - (b.lapS ?? 1e9));
    rows.forEach((r, k) => { r.pos = k + 1; r.gapS = r.lapS != null && rows[0].lapS != null ? r.lapS - rows[0].lapS : null; });
    return { session: "quali", rows, playerPos: rows.findIndex((r) => r.isPlayer) + 1 };
  }
  const T = R.T;
  const rows = R.cars.map((c) => {
    const rd = c.rd;
    const total = rd.finished ? rd.finishT + rd.penaltyS : null;
    return {
      id: c.id, driverName: c.driverName, number: c.number, isPlayer: !!c.isPlayer, series: c.series, liveryId: c.liveryId,
      laps: Math.max(0, Math.min(rd.laps, R.totalLaps)), finished: rd.finished, retired: !!c.retired, why: c.retireWhy || "",
      timeS: total, bestLapS: rd.bestLap || null, pitStops: rd.pitStops, penaltyS: rd.penaltyS, startPos: rd.startPos,
      progress: rd.progress, damage: c.damage
    };
  });
  rows.sort((a, b) => {
    if (a.finished && b.finished) return (b.laps - a.laps) || (a.timeS - b.timeS);
    if (a.finished !== b.finished) return a.finished ? (a.laps >= b.laps ? -1 : 1) : (b.laps >= a.laps ? 1 : -1);
    if (a.retired !== b.retired) return a.retired ? 1 : -1;
    return b.progress - a.progress;
  });
  const win = rows[0];
  rows.forEach((r, k) => {
    r.pos = k + 1;
    if (r.finished && win.finished && r.laps === win.laps) r.gap = k === 0 ? fmtLap(r.timeS) : "+" + (r.timeS - win.timeS).toFixed(3);
    else if (r.retired) r.gap = "DNF";
    else { const ld = win.laps - r.laps; r.gap = ld > 0 ? `+${ld} lap${ld > 1 ? "s" : ""}` : "running"; }
  });
  let fastest = null;
  for (const r of rows) if (r.bestLapS && (!fastest || r.bestLapS < fastest.bestLapS)) fastest = r;
  void T;
  return { session: R.session, rows, fastest, playerPos: (rows.find((r) => r.isPlayer) || {}).pos ?? null, laps: R.totalLaps, cautions: R.caution.count };
}

// ---------------------------------------------------------------------------------------------
// HUD contract
// ---------------------------------------------------------------------------------------------
let _mapCache = null;
export function raceState(R) {
  const p = R.player || R.order[0] || R.cars[0];
  const T = R.T;
  if (!_mapCache || _mapCache.id !== T.id) _mapCache = { id: T.id, pts: mapPoints(T, 12) };
  const lead = R.order[0];
  const standings = R.order.map((c) => ({
    id: c.id, driverName: c.driverName, number: c.number, gapS: c === lead ? 0 : c.rd.gapS, lastLapS: c.rd.lastLap || null,
    bestLapS: c.rd.bestLap || null, inPit: !!(c.inPit || c.inPitLane), retired: !!c.retired, lapsDown: c.rd.lapsDown,
    isPlayer: !!c.isPlayer, liveryId: c.liveryId, finished: c.rd.finished, penaltyS: c.rd.penaltyS
  }));
  const rd = p.rd;
  const lapT = rd.laps >= 0 && (R.phase === "green" || R.phase === "chequered" || R.session !== "race") ? R.time - rd.lapStart : 0;
  let delta = null;
  if (rd.bestLoops && rd.laps >= 0) {
    const f = p.s / T.L * R.loopN, i = Math.floor(f), t = f - i;
    const a = i === 0 ? 0 : rd.bestLoops[i], b = i + 1 >= R.loopN ? rd.bestLap : rd.bestLoops[i + 1];
    if (a || i === 0) delta = lapT - lerp(a, b || a, t);
  }
  let flag = R.flag;
  if (flag === "green" && R.localYellow(p)) flag = "yellow";
  if (R.phase === "formation") flag = "none"; // pace laps before a rolling start are not a caution (no banner)
  return {
    session: R.session, phase: R.phase, series: R.series, track: T.id, trackName: R.def.name,
    lap: clamp(rd.laps + 1, R.session === "race" ? 1 : 0, R.totalLaps), totalLaps: R.session === "race" ? R.totalLaps : null,
    position: rd.pos || 1, fieldSize: R.cars.length, standings, flag,
    countdown: R.phase === "grid" ? R.countdown : (R.phase === "formation" ? null : 0), lights: R.lights,
    lapTimeS: lapT, bestLapS: rd.bestLap || null, lastLapS: rd.lastLap || null, deltaS: delta,
    sectors: { cur: rd.sector, last: rd.lastSec, best: rd.bestSec },
    fuel: p.fuelMax ? p.fuel / p.fuelMax : 0, fuelLaps: (rd.fuelPerLap || rd.fuelPerLapEst) ? p.fuel / (rd.fuelPerLap || rd.fuelPerLapEst) : null,
    tyreWear: p.tyreWear.slice(), tyreTemp: p.tyreTemp.slice(), damage: p.damage,
    boostZones: { zones: T.boostZones.map((z) => ({ start: z.start, end: z.end, detect: z.detect })), available: !!p.boostAvail, active: !!p.boost, eligible: !!rd.boostEligible, energy: p.boostEnergy },
    trackMap: { points: _mapCache.pts, cars: R.cars.filter((c) => !c.hidden).map((c) => ({ id: c.id, x: c.x, z: c.z, isPlayer: !!c.isPlayer })).concat(R.pace && !R.pace.hidden ? [{ id: R.pace.id, x: R.pace.x, z: R.pace.z, isPlayer: false, isPace: true }] : []) },
    caution: R.caution.active ? { phase: R.caution.phase, reason: R.caution.reason, count: R.caution.count } : null,
    cautions: R.caution.count,
    pit: { state: rd.pitState, request: rd.pitRequest, serviceT: rd.serviceT, serviceTotal: rd.serviceTotal, limiter: !!p.limiter, limit: T.pit.limit, stops: rd.pitStops },
    penaltyS: rd.penaltyS, warnings: rd.warnings, lapValid: rd.curLapValid,
    messages: R.messages.slice(-4), time: R.time, finished: R.finished, results: R.results,
    speedKmh: p.speed * 3.6, gear: p.gear, rpm: p.rpm, maxRpm: p.maxRpm, drafting: p.drafting
  };
}

// player helpers
export function forcePit(R, c) { if (c && c.rd) callPit(R, c); }
export function requestPit(R, on = true) {
  const p = R.player; if (!p) return;
  p.rd.pitRequest = on;
  msg(R, on ? "Box this lap: pit request confirmed" : "Pit request cancelled", p);
}
export { lineLat, sampleArr };
