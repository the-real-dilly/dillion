// top speed in the draft: follower ghosts through a leader that runs its normal lap
const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack, trackDef } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const A = await import(WT + "ai.js");
const T = getTrack("brinewater"), def = trackDef("brinewater");
for (const series of ["stock", "formula"]) {
  const W = P.createWorld(T); const cars = [];
  for (let k = 0; k < 2; k++) {
    const pm = (series === "stock" ? def.restrictor : 1) * (k === 0 ? 1.25 : 1);
    const c = P.makeCar(series, { id: k, gearFactor: def.gear[series], powerMult: pm }); c.powerMult = pm;
    c.fuel = 30; c.ghost = true; W.cars.push(c); cars.push(c);
    A.makeDriverAI(c, T, { difficulty: "legend", skill: 1, seed: 5 }); c.ai.pace = 1; c.ai.mistakes = 0; c.ai.noFollow = true;
    c.ai.prof = A.speedProfile(T, series, 1, c.ai.gripOpt);
    const s = T.L - 300 - k * 12; P.placeCar(c, T, s, A.lineLat(c.ai.line, T, s), 60);
  }
  const ctx = { T, sorted: cars, race: null };
  let t = 0, topSolo = 0, topDraft = 0, maxDraft = 0, closing = 0;
  while (t < 200) {
    for (const c of cars) A.aiDrive(c, ctx, P.DT);
    P.stepWorld(W, P.DT); t += P.DT; ctx.sorted = cars.slice().sort((a, b) => a.s - b.s);
    const f = cars[1];
    if (t > 40) { if (f.drafting > 0.6) topDraft = Math.max(topDraft, f.speed * 3.6); maxDraft = Math.max(maxDraft, f.draftEff); closing = Math.max(closing, cars[0].speed*3.6); }
    if (t > 40 && t < 41) console.log(`  t40 gap ${(cars[0].s - f.s).toFixed(1)} m`);
    if (Math.abs(t - 199) < 0.005) console.log(`  t199 gap ${(((cars[0].s - f.s) % T.L + T.L) % T.L).toFixed(1)} m (follower stays in the tow of a 25% more powerful car if gap stays small)`);
  }
  // solo reference for the follower spec
  const W2 = P.createWorld(T); const c2 = P.makeCar(series, { id: 9, gearFactor: def.gear[series], powerMult: series === "stock" ? def.restrictor : 1 }); c2.powerMult = series === "stock" ? def.restrictor : 1; c2.fuel = 30; W2.cars.push(c2);
  A.makeDriverAI(c2, T, { difficulty: "legend", skill: 1, seed: 5 }); c2.ai.pace = 1; c2.ai.mistakes = 0; c2.ai.prof = A.speedProfile(T, series, 1, c2.ai.gripOpt);
  P.placeCar(c2, T, T.L - 300, A.lineLat(c2.ai.line, T, T.L - 300), 60); let t2 = 0;
  while (t2 < 200) { A.aiDrive(c2, { T, sorted: [c2], race: null }, P.DT); P.stepWorld(W2, P.DT); t2 += P.DT; if (t2 > 40) topSolo = Math.max(topSolo, c2.speed * 3.6); }
  console.log(`${series}: follower-spec car top speed alone ${topSolo.toFixed(1)} km/h; same car in the draft of a stronger car ${topDraft.toFixed(1)} km/h (+${(topDraft - topSolo).toFixed(1)}); leader top ${closing.toFixed(1)}; max draftEff ${maxDraft.toFixed(2)}`);
}
