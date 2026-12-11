const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack, trackDef } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const A = await import(WT + "ai.js");
const [id, series, t0, t1] = [process.argv[2], process.argv[3], +process.argv[4], +process.argv[5]];
const T = getTrack(id), def = trackDef(id);
const W = P.createWorld(T);
const c = P.makeCar(series, { gearFactor: def.gear[series], powerMult: series === "stock" ? def.restrictor : 1 }); c.fuel = 30; W.cars.push(c);
A.makeDriverAI(c, T, { difficulty: "legend", skill: 1 }); c.ai.pace = 1; c.ai.prof = A.speedProfile(T, series, 1, c.ai.gripOpt);
P.placeCar(c, T, T.L - 60, A.lineLat(c.ai.line, T, T.L - 60), 30);
const ctx = { T, sorted: [c], race: null };
let t = 0, k = 0;
while (t < t1) {
  A.aiDrive(c, ctx, P.DT); P.stepWorld(W, P.DT); t += P.DT; k++;
  if (t >= t0 && k % 6 === 0) console.log(`t${t.toFixed(2)} v${c.speed.toFixed(1)} st${c.input.steer.toFixed(2)} δ${c.steerAngle.toFixed(3)} thr${c.throttle.toFixed(2)} brk${c.brake.toFixed(2)} g${c.gear} beta${(Math.atan2(c.vr, Math.max(1, c.vf))*57.3).toFixed(1)} yr${c.yawRate.toFixed(2)} ay${c.ayF.toFixed(1)} ax${c.axF.toFixed(1)} L ${c.load.map(v=>(v/1000).toFixed(1))} sM ${c._sMag.map(v=>v.toFixed(2))} fy ${c._fy.map(v=>(v/1000).toFixed(1))} T ${c.tyreTemp.map(v=>v.toFixed(0))} abs ${c.absK.map(v=>v.toFixed(2))} om ${c.omega.map(v=>(v).toFixed(0))}`);
}
