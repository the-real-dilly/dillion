// node cartrace.mjs track series laps field number t0 t1 [every]
const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const RC = await import(WT + "race.js");
const [track, series, laps, field, num, t0, t1, every] = process.argv.slice(2);
const R = RC.createRace({ track, series, laps: +laps, field: +field, seed: 1, playerAI: true });
const step = Math.round((+every || 0.25) * 120);
let k = 0;
while (R.time < +t1) {
  RC.stepRace(R); R.W.events.length = 0; k++;
  if (R.time >= +t0 && k % step === 0) {
    const c = R.cars.find(c => c.number === +num);
    const a = c.ai;
    const beta = Math.atan2(c.vr, Math.max(1, Math.abs(c.vf))) * 57.3;
    console.log(`t${R.time.toFixed(2)} s${c.s.toFixed(0)} lat${c.lat.toFixed(1)} latT${a.latT.toFixed(1)} off${a.offset.toFixed(1)}/${a.offsetT.toFixed(1)} v${c.speed.toFixed(1)} vCap${Math.min(a.vCap,999).toFixed(0)} thr${c.throttle.toFixed(2)} brk${c.brake.toFixed(2)} st${c.input.steer.toFixed(2)} beta${beta.toFixed(1)} mode ${a.mode} ahead ${a.ahead ? "#" + a.ahead.number + "@" + a.aheadGap.toFixed(1) : "-"} L ${a.sideL ? "#" + a.sideL.number : "-"} R ${a.sideR ? "#" + a.sideR.number : "-"} pass ${a.passSide} min ${a.minLat?.toFixed(1)} max ${a.maxLat?.toFixed(1)} sM ${c._sMag.map(v=>v.toFixed(2))} dmg ${c.damage.toFixed(2)} draft ${c.drafting.toFixed(2)}`);
  }
}
