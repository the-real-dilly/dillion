const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const T = getTrack("brinewater");
const s0 = 1536;
for (const series of ["formula", "stock"]) for (const tc of [true, false]) {
  const W = P.createWorld(T);
  const c = P.makeCar(series, { powerMult: series === "stock" ? 0.66 : 1 });
  c.fuel = 30; c.assist.tc = tc;
  W.cars.push(c);
  P.placeCar(c, T, s0 + 5, 0, 0);
  c.input.throttle = 1;
  let t = 0, t100 = 0, t200 = 0, steps = 0; const log = [];
  while (t < 30) {
    P.stepWorld(W, P.DT); t += P.DT; steps++;
    const hd = Math.atan2(T.tx[c.q.i], T.tz[c.q.i]);
    let he = c.yaw - hd; while (he > Math.PI) he -= 2 * Math.PI; while (he < -Math.PI) he += 2 * Math.PI;
    c.input.steer = Math.max(-1, Math.min(1, (-c.lat * 0.08 + he * 2.0 - c.yawRate * 0.0)));
    if (!t100 && c.kph >= 100) t100 = t;
    if (!t200 && c.kph >= 200) t200 = t;
    if (steps % 30 === 0 && t < 3) { const R = c.spec.Rr; log.push(`${t.toFixed(2)}s ${c.kph.toFixed(0)}kph g${c.gear} ${c.rpm.toFixed(0)}rpm tcK ${c.tcK.toFixed(2)} kapR ${((c.omega[2]*R - c.vf)/Math.max(Math.abs(c.vf),2)).toFixed(3)} ax ${c.axF.toFixed(1)}`); }
  }
  console.log(series, "tc", tc, "0-100", t100.toFixed(2), "0-200", t200.toFixed(2), "v@30s", c.kph.toFixed(1), "top", (c.topSpeed*3.6).toFixed(1), "gear", c.gear, "rpm", c.rpm.toFixed(0), "lat", c.lat.toFixed(2));
  if (tc) console.log(log.join("\n"));
}
