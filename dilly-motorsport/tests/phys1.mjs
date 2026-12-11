const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const T = getTrack("brinewater");
// back straight starts around s ~ 1520 (after turn 1-2); find the straight: kappa ~0 run
let best = 0, bl = 0, st = -1;
for (let i = 0; i < T.n * 2; i++) { const k = Math.abs(T.kappa[i % T.n]); if (k < 1e-4) { if (st < 0) st = i; if (i - st > bl) { bl = i - st; best = st; } } else st = -1; }
const s0 = best * T.ds;
console.log("longest straight from", s0.toFixed(0), "len", (bl * T.ds).toFixed(0));
for (const series of ["formula", "stock"]) {
  const W = P.createWorld(T);
  const c = P.makeCar(series, { gearFactor: 1, powerMult: series === "stock" ? 0.66 : 1 });
  c.fuel = 30;
  W.cars.push(c);
  P.placeCar(c, T, s0 + 5, 0, 0);
  c.input.throttle = 1;
  let t = 0, t100 = 0, t200 = 0, steps = 0; const log = [];
  while (t < 40) {
    P.stepWorld(W, P.DT); t += P.DT; steps++;
    // steer to hold the centreline (simple P on lat + heading)
    const hd = Math.atan2(T.tx[c.q.i], T.tz[c.q.i]);
    let he = c.yaw - hd; while (he > Math.PI) he -= 2 * Math.PI; while (he < -Math.PI) he += 2 * Math.PI;
    c.input.steer = Math.max(-1, Math.min(1, (c.lat * 0.05 + he * 1.5) * 1));
    if (!t100 && c.kph >= 100) t100 = t;
    if (!t200 && c.kph >= 200) t200 = t;
    if (steps % 120 === 0 && t < 12) log.push(`${t.toFixed(0)}s ${c.kph.toFixed(0)}kph g${c.gear} ${c.rpm.toFixed(0)}rpm slip ${c.slip.map(v=>v.toFixed(2))} load ${c.load.map(v=>v.toFixed(0))}`);
  }
  console.log(series, "0-100", t100.toFixed(2), "0-200", t200.toFixed(2), "v@40s", c.kph.toFixed(1), "top", (c.topSpeed*3.6).toFixed(1), "gear", c.gear, "rpm", c.rpm.toFixed(0), "lat", c.lat.toFixed(2));
  console.log(log.join("\n"));
}
