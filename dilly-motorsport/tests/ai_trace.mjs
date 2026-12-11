const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack, trackDef, dS } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const A = await import(WT + "ai.js");
const [id, series, tmax, every] = [process.argv[2], process.argv[3], +process.argv[4] || 40, +process.argv[5] || 30];
const T = getTrack(id), def = trackDef(id);
const W = P.createWorld(T);
const c = P.makeCar(series, { gearFactor: def.gear[series], powerMult: series === "stock" ? def.restrictor : 1 }); c.fuel = 30; W.cars.push(c);
A.makeDriverAI(c, T, { difficulty: "legend", skill: 1 }); c.ai.pace = 1; c.ai.prof = A.speedProfile(T, series, 1, c.ai.gripOpt);
P.placeCar(c, T, T.L - 60, A.lineLat(c.ai.line, T, T.L - 60), 30);
const ctx = { T, sorted: [c], race: null };
let t = 0, k = 0;
while (t < tmax) {
  A.aiDrive(c, ctx, P.DT); P.stepWorld(W, P.DT); t += P.DT; k++;
  if (k % every === 0) console.log(`t${t.toFixed(2)} s${c.s.toFixed(0)} v${c.speed.toFixed(1)} vT${A.profV(c.ai.prof, T, c.s).toFixed(1)} lat${c.lat.toFixed(2)} latT${c.ai.latT.toFixed(2)} st${c.input.steer.toFixed(2)} thr${c.throttle.toFixed(2)} brk${c.brake.toFixed(2)} g${c.gear} beta${(Math.atan2(c.vr, Math.max(1, c.vf))*57.3).toFixed(1)} yr${c.yawRate.toFixed(2)} kap${(1/Math.max(1e-3,Math.abs(T.kappa[c.q.i]))).toFixed(0)} wl${c.q.wallL.toFixed(1)} wr${c.q.wallR.toFixed(1)} on${c.q.onTrack?1:0} dmg${c.damage.toFixed(2)}`);
}
