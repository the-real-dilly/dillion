// skidpad + braking
const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { buildTrack, getTrack } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const pad = buildTrack({ id: "pad", name: "pad", kind: "road", dir: 1, width: 60, ds: 2, smoothK: 0, bankSmooth: 10, ySmooth: 10,
  defaults: { L: { a: [5, "asphalt", 0], b: [5, "grass", 0], wall: "fence" }, R: { a: [5, "asphalt", 0], b: [5, "grass", 0], wall: "fence" } },
  segs: [{ arc: 360, r: 120 }] });
for (const series of ["formula", "stock"]) {
  const W = P.createWorld(pad);
  const c = P.makeCar(series, {}); c.fuel = 30; W.cars.push(c);
  P.placeCar(c, pad, 10, 0, 15);
  let t = 0, vT = 15, best = 0, bestV = 0;
  while (t < 120) {
    P.stepWorld(W, P.DT); t += P.DT;
    // hold radius 120 (lat 0): PD on lat + heading; speed target ramps up
    const hd = Math.atan2(pad.tx[c.q.i], pad.tz[c.q.i]);
    let he = c.yaw - hd; while (he > Math.PI) he -= 2 * Math.PI; while (he < -Math.PI) he += 2 * Math.PI;
    const ff = -Math.atan(c.spec.wb / 120) / c.spec.maxSteer; // left turn => negative steer
    c.input.steer = Math.max(-1, Math.min(1, ff - c.lat * 0.06 + he * 1.6));
    vT += 0.25 * P.DT * 4;
    const e = vT - c.speed;
    c.input.throttle = Math.max(0, Math.min(1, e * 0.5 + 0.3)); c.input.brake = 0;
    const ay = c.speed * c.speed / 120;
    if (Math.abs(c.lat) < 2 && ay > best) { best = ay; bestV = c.speed; }
    if (Math.abs(c.lat) > 6) break;
  }
  console.log(series, "skidpad R120 max lat g", (best / 9.81).toFixed(2), "at", (bestV * 3.6).toFixed(0), "kph");
}
const T = getTrack("brinewater");
for (const series of ["formula", "stock"]) for (const abs of [true, false]) {
  const W = P.createWorld(T);
  const c = P.makeCar(series, {}); c.fuel = 30; c.assist.abs = abs; W.cars.push(c);
  const v0 = series === "formula" ? 300 / 3.6 : 250 / 3.6;
  P.placeCar(c, T, 1540, 0, v0);
  let t = 0, d = 0, t100 = 0;
  c.input.throttle = 0; c.input.brake = 1;
  while (c.speed > 0.5 && t < 20) { P.stepWorld(W, P.DT); t += P.DT; d += c.speed * P.DT; if (!t100 && c.kph < 100) t100 = t;
    const hd = Math.atan2(T.tx[c.q.i], T.tz[c.q.i]); let he = c.yaw - hd; while (he > Math.PI) he -= 2 * Math.PI; while (he < -Math.PI) he += 2 * Math.PI;
    c.input.steer = Math.max(-1, Math.min(1, -c.lat * 0.08 + he * 2.0)); }
  console.log(series, "abs", abs, "brake from", (v0 * 3.6).toFixed(0), "to 0:", t.toFixed(2), "s", d.toFixed(0), "m; to 100kph", t100.toFixed(2), "s; peak decel g ~", (v0 / t / 9.81).toFixed(2), "avg");
}
