const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const RC = await import(WT + "race.js");
const [track, series, laps, field, t1] = process.argv.slice(2);
const R = RC.createRace({ track, series, laps: +laps, field: +field, seed: 1, playerAI: true });
let k = 0;
while (R.time < +t1) {
  RC.stepRace(R); R.W.events.length = 0; k++;
  if (k % 600 === 0 && R.caution.active) {
    const pc = R.pace, C = R.caution, ld = R.order[0];
    console.log(`t${R.time.toFixed(0)} C ${C.phase} pickup ${C.leaderLapAtPickup} lapsLeft ${C.lapsLeft} leader #${ld.number} s${ld.s.toFixed(0)} laps ${ld.rd.laps} mode ${ld.ai.mode} v${ld.speed.toFixed(1)} | pace hid ${pc.hidden} mode ${pc.ai.mode} s${pc.s.toFixed(0)} lat${pc.lat.toFixed(1)} v${pc.speed.toFixed(1)} pl ${pc.inPitLane} | paceRef ${R.paceCar === pc ? "pc" : R.paceCar ? "virtual" : "none"} | ret visible ${R.cars.filter(c=>c.retired&&!c.hidden).length} sOut ${R.T.pit.sOut.toFixed(0)}`);
  }
}
