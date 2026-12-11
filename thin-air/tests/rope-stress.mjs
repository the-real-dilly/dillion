// Rope stability stress: violent climber motion + repeated forced falls in every section.
// Reports max stretch, NaNs, rope energy bounds, solver resets, catch/slide outcomes.
import { buildMountain } from "../mountain.js";
import { createRope, resetRope, stepRope, constrainTeam, ROPE } from "../rope.js";
import { createSim, drain } from "../sim.js";
import { makeRng } from "../util.js";

const M = buildMountain();
const dt = 1 / 60;
let nanCount = 0;

// ---- 1. raw rope: kinematic climbers thrown around (bounded by the team constraint)
{
  const rng = makeRng(42);
  const cl = [0, 1, 2, 3].map((i) => ({ x: i * 6, y: 50, z: 0, mode: "walk", grounded: true, vx: 0, vz: 0 }));
  const ground = (x, z) => 40 + Math.sin(x * 0.2) * 3 + Math.cos(z * 0.13) * 2 - (Math.abs(x - 12) < 2 ? 25 : 0);
  const r = createRope(4);
  resetRope(r, cl, ground);
  let maxE = 0, maxStretch = 0, sumE = 0, maxSolver = 0, sinceTele = 999;
  for (let i = 0; i < 30000; i++) {
    const t = i * dt;
    for (const c of cl) {
      // jitter, sprints, occasional 30 m teleports, drops into the "crevasse"
      c.x += (rng.next() - 0.5) * 0.6 + Math.sin(t * 3 + c.x) * 0.05;
      c.z += (rng.next() - 0.5) * 0.6;
      if (rng.chance(0.0008)) { c.x += (rng.next() - 0.5) * 60; c.z += (rng.next() - 0.5) * 60; sinceTele = 0; }
      c.mode = rng.chance(0.002) ? (c.mode === "fall" ? "walk" : "fall") : c.mode;
      if (c.mode === "fall" && c.dropY == null) c.dropY = rng.next() * 5; else if (c.mode !== "fall") c.dropY = null;
    }
    constrainTeam(cl, () => ROPE.SEG * (1 + ROPE.MAX_STRETCH), () => 0.5, 4);
    for (const c of cl) c.y = ground(c.x, c.z); // never inside terrain (the slot at x~12 is a crevasse)
    stepRope(r, cl, dt, ground);
    if (!r.points.every(Number.isFinite)) nanCount++;
    sinceTele++;
    if (sinceTele > 60) maxStretch = Math.max(maxStretch, r.curStretch);
    // solver stretch: rope path beyond what the climber separation forces
    for (let s2 = 0; s2 < r.segments; s2++) {
      const a = cl[s2], b = cl[s2 + 1];
      const chord = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (sinceTele > 60) maxSolver = Math.max(maxSolver, r.length[s2] / Math.max(r.seg, chord) - 1);
    }
    if (i > 10) { maxE = Math.max(maxE, r.energy); sumE += r.energy; }
  }
  globalThis.RAW = { maxSolver, maxE };
  console.log(`raw rope: 30000 steps of abuse (jitter, 60 m teleports, 25 m crevasse slot)  rope path beyond climber separation: max ${(maxSolver * 100).toFixed(1)}% (wrapping the slot lip)  max energy ${maxE.toFixed(1)} J  mean ${(sumE / 30000).toFixed(2)} J  resets ${r.resets}  NaN frames ${nanCount}`);
}

// ---- 2. sim: forced falls every few seconds in every section, braced and unbraced
{
  const rows = [];
  for (const diff of ["easy", "normal", "fever"]) {
    for (const brace of [true, false]) {
      let falls = 0, catches = 0, slides = 0, maxStretch = 0, maxE = 0, nan = 0, steps = 0, resets = 0;
      for (let sec = 0; sec < 5; sec++) {
        const sim = createSim({ M, seed: 77 + sec, difficulty: diff, team: 3, position: "middle", section: sec, autopilot: true });
        const rng = makeRng(sec * 13 + 5);
        sim.teleportS(M.sections[sec].s0 + (M.sections[sec].s1 - M.sections[sec].s0) * 0.45);
        let nextSlip = 3;
        for (let i = 0; i < 60 * 150; i++) {
          sim.forceBrace = brace && !!sim.fallState && !sim.player.fall;
          sim.step(dt, {});
          drain(sim);
          steps++;
          if (sim.phase === "fell") { sim.startSection(sec); sim.teleportS(M.sections[sec].s0 + 20); }
          if (sim.phase !== "climb" && sim.phase !== "slide") break;
          if (sim.t > nextSlip && !sim.fallState && sim.phase === "climb") {
            const c = sim.climbers[rng.int(0, sim.climbers.length - 1)];
            if (c.mode !== "fall" && c.mode !== "down") { if (c.isLocal && brace) { /* player falls: others hold */ } sim.startFall(c, rng.chance(0.5) ? "crevasse" : "slip-forced"); }
            nextSlip = sim.t + 6 + rng.next() * 5;
          }
          for (const c of sim.climbers) if (!Number.isFinite(c.x + c.y + c.z)) nan++;
          if (sim.rope) { if (!sim.rope.points.every(Number.isFinite)) nan++; maxStretch = Math.max(maxStretch, sim.rope.curStretch || 0); maxE = Math.max(maxE, sim.rope.energy); }
        }
        falls += sim.stats.falls; catches += sim.stats.catches; slides += sim.stats.slides; resets += sim.rope ? sim.rope.resets : 0;
      }
      rows.push({ diff, brace, falls, catches, slides, maxStretch, maxE, nan, steps, resets });
      console.log(`sim ${diff.padEnd(6)} playerBraces=${brace ? "yes" : "no "}  falls ${falls}  catches ${catches}  team slides ${slides}  max stretch ${(maxStretch * 100).toFixed(1)}%  max rope energy ${maxE.toFixed(0)} J  resets ${resets}  NaN ${nan}  (${steps} steps)`);
    }
  }
  // brace matters: rope of two (player + 1 AI) on steep ground, the AI falls
  for (const mode of ["on-time", "late", "never"]) {
    let held = 0, slid = 0, n = 0;
    for (let k = 0; k < 20; k++) {
      const sim = createSim({ M, seed: 300 + k, difficulty: "normal", team: 1, position: "lead", section: 1 });
      sim.teleportS(M.zones.slough.s0 + 30 + k);
      for (let i = 0; i < 30; i++) sim.step(dt, {});
      const ai = sim.climbers.find((c) => !c.isLocal);
      sim.startFall(ai, "slip-forced");
      const t0 = sim.t;
      for (let i = 0; i < 60 * 6; i++) {
        const since = sim.t - t0;
        const br = mode === "on-time" ? since > 0.45 : mode === "late" ? since > 0.85 : false;
        sim.step(dt, { brace: br });
        drain(sim);
        if (sim.phase !== "climb" || (sim.fallState && sim.fallState.resolved)) break;
      }
      n++;
      if (sim.phase === "slide" || sim.phase === "fell" || sim.stats.slides) slid++;
      else if (sim.stats.catches) held++;
    }
    console.log(`brace test (2-rope, AI below falls in the couloir, player brace ${mode === "on-time" ? "at 0.45 s" : mode === "late" ? "at 0.85 s" : "never   "}): held ${held}/${n}  team slides ${slid}/${n}`);
  }
  const bad = rows.filter((r) => r.nan > 0 || r.maxStretch > 0.45 || r.maxE > 2000);
  const rawBad = globalThis.RAW.maxSolver > 0.5 || globalThis.RAW.maxE > 2000;
  console.log(bad.length || rawBad || nanCount ? "FAIL" : "PASS", "rope stress (criteria: no NaN, sim rope path <= 45% over rest length incl. lip wrap during shocks, rope energy < 2000 J, raw solver overshoot < 50%)");
  nanCount += rows.reduce((a, r) => a + r.nan, 0);
}
process.exit(nanCount ? 1 : 0);
