const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const T = getTrack("brinewater");
const W = P.createWorld(T);
const c = P.makeCar("formula", {}); c.fuel = 30; W.cars.push(c);
P.placeCar(c, T, 1541, 0, 0);
c.input.throttle = 1;
let t = 0, steps = 0;
while (t < 3.2) {
  P.stepWorld(W, P.DT); t += P.DT; steps++;
  if (steps % 12 === 0) { const R = c.spec.Rr; console.log(`${t.toFixed(2)}s ${c.kph.toFixed(1)}kph g${c.gear} ${c.rpm.toFixed(0)}rpm tcK ${c.tcK.toFixed(2)} kapR ${((c.omega[2]*R - c.vf)/Math.max(Math.abs(c.vf),2)).toFixed(3)} ax ${c.axF.toFixed(1)} loadR ${(c.load[2]+c.load[3]).toFixed(0)} N ${c.Nf.toFixed(0)} slip ${c.clutchSlip.toFixed(2)} F ${c._dbgF.toFixed(0)} Td ${c._dbgTd.toFixed(0)} om ${c.omega.map(v=>v.toFixed(1))}`); }
}
