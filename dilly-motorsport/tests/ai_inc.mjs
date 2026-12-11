// print incidents (|beta|>10deg or leaving the track) with 1.5 s of history
const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack, trackDef } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const A = await import(WT + "ai.js");
const [id, series, tmax, maxInc] = [process.argv[2], process.argv[3], +process.argv[4] || 300, +process.argv[5] || 2];
const T = getTrack(id), def = trackDef(id);
const W = P.createWorld(T);
const c = P.makeCar(series, { gearFactor: def.gear[series], powerMult: series === "stock" ? def.restrictor : 1 }); c.fuel = 30; W.cars.push(c);
A.makeDriverAI(c, T, { difficulty: "legend", skill: 1 }); c.ai.pace = 1; c.ai.prof = A.speedProfile(T, series, 1, c.ai.gripOpt);
P.placeCar(c, T, T.L - 60, A.lineLat(c.ai.line, T, T.L - 60), 30);
const ctx = { T, sorted: [c], race: null };
let t = 0, k = 0, hist = [], inc = 0, cool = 0;
while (t < tmax && inc < maxInc) {
  A.aiDrive(c, ctx, P.DT); P.stepWorld(W, P.DT); t += P.DT; k++;
  if (c.ai.needReset) { c.ai.needReset = false; P.resetToTrack(c, W, c.s, 0); }
  const beta = Math.atan2(c.vr, Math.max(1, Math.abs(c.vf))) * 57.3;
  if (k % 6 === 0) { hist.push(`t${t.toFixed(2)} s${c.s.toFixed(0)} v${c.speed.toFixed(1)} vT${A.profV(c.ai.prof, T, c.s + c.speed*0.12 + 2).toFixed(1)} lat${c.lat.toFixed(2)} latT${c.ai.latT.toFixed(2)} st${c.input.steer.toFixed(2)} thr${c.throttle.toFixed(2)} brk${c.brake.toFixed(2)} g${c.gear} beta${beta.toFixed(1)} yr${c.yawRate.toFixed(2)} ay${c.ayF.toFixed(1)} R${(1/Math.max(1e-3,Math.abs(T.kappa[c.q.i]))).toFixed(0)} sM ${c._sMag.map(v=>v.toFixed(2))} T ${c.tyreTemp.map(v=>v.toFixed(0))} on${c.q.onTrack?1:0} surf ${c.surface.map(s=>s[0]).join("")}`); if (hist.length > 30) hist.shift(); }
  cool -= P.DT;
  if (cool <= 0 && (Math.abs(beta) > 10 || !c.q.onTrack)) { inc++; console.log("=== incident", inc, "at t", t.toFixed(2)); console.log(hist.join("\n")); cool = 15; }
}
