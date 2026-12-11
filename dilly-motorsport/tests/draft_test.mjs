// drafting: lone car vs nose-to-tail train on Brinewater (stock + formula)
const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack, trackDef } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const A = await import(WT + "ai.js");
const T = getTrack("brinewater"), def = trackDef("brinewater");
function run(series, n, laps) {
  const W = P.createWorld(T);
  const cars = [];
  for (let k = 0; k < n; k++) {
    const c = P.makeCar(series, { id: k, gearFactor: def.gear[series], powerMult: series === "stock" ? def.restrictor : 1 });
    c.gearFactor = def.gear[series]; c.powerMult = series === "stock" ? def.restrictor : 1;
    c.fuel = 30; W.cars.push(c); cars.push(c);
    A.makeDriverAI(c, T, { difficulty: "legend", skill: 1, seed: 5 }); c.ai.pace = 1; c.ai.mistakes = 0; c.ai.consistency = 1; c.ai.aggr = k === 0 ? 0.2 : 0.95;
    c.ai.prof = A.speedProfile(T, series, 1, c.ai.gripOpt);
    const s = T.L - 300 - k * 9.5;
    P.placeCar(c, T, s, A.lineLat(c.ai.line, T, s), 55);
  }
  const ctx = { T, sorted: cars, race: null };
  let t = 0; const lapT = cars.map(() => []); const last = cars.map(() => null); const top = cars.map(() => 0);
  while (t < laps * 70) {
    for (const c of cars) A.aiDrive(c, ctx, P.DT);
    P.stepWorld(W, P.DT); t += P.DT;
    ctx.sorted = cars.slice().sort((a, b) => a.s - b.s);
    cars.forEach((c, k) => {
      if (c._ls != null && c._ls > T.L - 100 && c.s < 100) { if (last[k] != null) lapT[k].push(t - last[k]); last[k] = t; }
      c._ls = c.s; if (t > 60) top[k] = Math.max(top[k], c.speed * 3.6);
    });
  }
  return { lapT, top, dmg: cars.map(c => c.damage) };
}
for (const series of ["stock", "formula"]) {
  const solo = run(series, 1, 4);
  const pack = run(series, 8, 4);
  const best = (a) => Math.min(...a.slice(1));
  const soloBest = best(solo.lapT[0]);
  const trailers = pack.lapT.slice(1).map(best);
  console.log(`${series}: solo best ${soloBest.toFixed(2)}s top ${solo.top[0].toFixed(0)}kph | 8-car train leader ${best(pack.lapT[0]).toFixed(2)}s top ${pack.top[0].toFixed(0)} | trailing cars avg best ${(trailers.reduce((a,b)=>a+b,0)/trailers.length).toFixed(2)}s top ${Math.max(...pack.top.slice(1)).toFixed(0)}kph | gain vs solo ${(soloBest - best(pack.lapT[0])).toFixed(2)}s (leader) | max dmg ${Math.max(...pack.dmg).toFixed(2)}`);
}
