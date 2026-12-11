// Headless autopilot full climbs: base camp -> summit, N seeds x 3 difficulties.
// Usage: node thin-air/tests/sim-headless.mjs [seeds=5] [team=2] [position=middle]
import { buildMountain } from "../mountain.js";
import { createSim, drain } from "../sim.js";
import { fmtTime } from "../util.js";

const SEEDS = +(process.argv[2] || 5);
const TEAM = +(process.argv[3] ?? 2);
const POS = process.argv[4] || "middle";
const VERBOSE = process.env.V === "1";
const M = buildMountain();
const dt = 1 / 60;
const SECTION_CAP = 20 * 60; // seconds of sim time per section attempt before we call it stuck

function climb(seed, difficulty) {
  const sim = createSim({ M, seed, difficulty, team: TEAM, position: POS, section: 0, autopilot: true });
  const r = { seed, difficulty, sectionTimes: [], retries: 0, stuck: false, nan: false, summit: false, slideLog: [], fallWhy: {} };
  let guard = 0;
  while (guard++ < 2e6) {
    sim.step(dt, {});
    const ev = drain(sim);
    for (const e of ev.events) {
      if (e.type === "fall") r.fallWhy[e.why] = (r.fallWhy[e.why] || 0) + 1;
      if (VERBOSE && ["fall", "arrest", "teamSlide", "camp", "summit"].includes(e.type)) console.log(seed, difficulty, sim.t.toFixed(1), e.type, e.why || e.kind || "", e.id || "");
    }
    for (const c of sim.climbers) if (!Number.isFinite(c.x + c.y + c.z)) r.nan = true;
    if (sim.rope && !sim.rope.points.every(Number.isFinite)) r.nan = true;
    if (r.nan) break;
    if (sim.phase === "camp") { sim.startSection(sim.section + 1, true); continue; }
    if (sim.phase === "summit") { r.summit = true; break; }
    if (sim.phase === "fell") { r.retries++; r.slideLog.push(sim.section); sim.startSection(sim.section, true); continue; }
    if (sim.sectionT > SECTION_CAP) {
      r.stuck = true;
      const P = sim.player;
      r.stuckAt = { section: sim.section, routeS: +P.routeS.toFixed(1), mode: P.mode, gait: P.gait, modes: sim.climbers.map((c) => c.mode + "/" + c.gait + "@" + c.routeS.toFixed(0)) };
      break;
    }
  }
  const s = sim.stats;
  r.sectionTimes = s.sectionTimes.map((x) => x || 0);
  r.total = s.time;
  r.falls = s.falls; r.playerFalls = s.playerFalls; r.catches = s.catches; r.clipCatches = s.clipCatches; r.selfArrests = s.selfArrests;
  r.slides = s.slides; r.stumbles = s.stumbles; r.o2Used = s.o2Used; r.halluSeen = s.halluSeen; r.maxStretch = s.maxStretch;
  r.ropeResets = sim.rope ? sim.rope.resets : 0;
  return r;
}

const all = [];
const t0 = Date.now();
for (const difficulty of ["easy", "normal", "fever"]) {
  const rows = [];
  for (let k = 0; k < SEEDS; k++) {
    const r = climb(1000 + k * 7, difficulty);
    rows.push(r); all.push(r);
    console.log(`${difficulty.padEnd(6)} seed ${r.seed}  ${r.summit ? "SUMMIT" : r.stuck ? "STUCK " + JSON.stringify(r.stuckAt) : "fail"}  total ${fmtTime(r.total)}  sections [${r.sectionTimes.map((x) => fmtTime(x)).join(", ")}]  falls ${r.falls} catches ${r.catches} (clip ${r.clipCatches}, self ${r.selfArrests}) slides ${r.slides} stumbles ${r.stumbles} O2 ${r.o2Used.toFixed(2)} halluc ${r.halluSeen} stretch ${(r.maxStretch * 100).toFixed(1)}%  why ${JSON.stringify(r.fallWhy)}${r.nan ? " NaN!" : ""}`);
  }
  const ok = rows.filter((r) => r.summit);
  const avg = (f) => (ok.length ? ok.reduce((a, r) => a + f(r), 0) / ok.length : 0);
  const secAvg = [0, 1, 2, 3, 4].map((i) => fmtTime(avg((r) => r.sectionTimes[i] || 0)));
  console.log(`== ${difficulty}: summit ${ok.length}/${rows.length}  avg total ${fmtTime(avg((r) => r.total))}  avg sections [${secAvg.join(", ")}]  avg falls ${avg((r) => r.falls).toFixed(1)} catches ${avg((r) => r.catches).toFixed(1)} slides ${avg((r) => r.slides).toFixed(1)}\n`);
}
console.log("wall ms", Date.now() - t0, "NaN runs", all.filter((r) => r.nan).length, "max stretch", (Math.max(...all.map((r) => r.maxStretch)) * 100).toFixed(1) + "%");
