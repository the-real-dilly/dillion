const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack, TRACK_IDS, trackDef, dS } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const A = await import(WT + "ai.js");
const only = process.argv[2];
for (const id of TRACK_IDS) for (const series of ["formula", "stock"]) {
  if (only && !id.startsWith(only)) continue;
  const T = getTrack(id), def = trackDef(id);
  const W = P.createWorld(T);
  const gf = def.gear[series], pm = series === "stock" ? def.restrictor : 1;
  const c = P.makeCar(series, { gearFactor: gf, powerMult: pm }); c.fuel = c.spec.fuelMax * 0.4; W.cars.push(c);
  A.makeDriverAI(c, T, { difficulty: "legend", skill: 1 });
  c.ai.pace = 1; c.ai.prof = A.speedProfile(T, series, 1, c.ai.gripOpt);
  P.placeCar(c, T, T.L - 60, A.lineLat(c.ai.line, T, T.L - 60), 30);
  const ctx = { T, sorted: [c], race: null };
  let t = 0, lastS = c.s, lap = 0, lapStart = 0, laps = [], maxOff = 0, walls = 0, offT = 0;
  const t0 = performance.now(); let steps = 0;
  while (lap < 4 && t < 600) {
    A.aiDrive(c, ctx, P.DT);
    P.stepWorld(W, P.DT); t += P.DT; steps++;
    if (c.ai.needReset) { c.ai.needReset = false; P.resetToTrack(c, W, c.s, 0); }
    const d = dS(T, lastS, c.s);
    if (lastS > T.L * 0.8 && c.s < T.L * 0.2 && d > 0) { if (lap > 0) laps.push(t - lapStart); lap++; lapStart = t; }
    lastS = c.s;
    if (!c.q.onTrack) offT += P.DT;
    if (c.hitImpulse > 1.5 && c.lastHit === W.time - P.DT) walls++;
  }
  const ms = (performance.now() - t0) / steps;
  const est = c.ai.prof.lapEst;
  console.log(`${id.padEnd(11)} ${series.padEnd(8)} est ${est.toFixed(2)}s laps ${laps.map((x) => x.toFixed(2)).join(" ")} top ${(c.topSpeed * 3.6).toFixed(0)}kph off ${offT.toFixed(1)}s dmg ${c.damage.toFixed(2)} ms/step ${ms.toFixed(4)}`);
}
