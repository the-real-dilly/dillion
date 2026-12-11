const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const RC = await import(WT + "race.js");
const R = RC.createRace({ track: "brinewater", series: "stock", laps: 6, field: 30, seed: 1, playerAI: true });
let shown = 0;
while (R.time < 120) {
  RC.stepRace(R); R.W.events.length = 0;
  const c = R.cars.find(c => c.number === 23);
  if (c.inPitLane && Math.round(R.time * 120) % 30 === 0 && shown < 40) {
    shown++;
    const near = R.W.cars.filter(o => o !== c && Math.abs(((o.s - c.s + R.T.L*1.5) % R.T.L) - R.T.L/2) < 30).map(o => `#${o.number}${o.isPace?"PACE":""} s${o.s.toFixed(0)} lat${o.lat.toFixed(1)} v${o.speed.toFixed(1)} hid${o.hidden?1:0} pl${o.inPitLane?1:0} park${o.parked?1:0}`).join(" | ");
    console.log(`t${R.time.toFixed(2)} #23 s${c.s.toFixed(1)} lat${c.lat.toFixed(2)} latT${c.ai.latT.toFixed(2)} v${c.speed.toFixed(1)} thr${c.throttle.toFixed(2)} brk${c.brake.toFixed(2)} st${c.input.steer.toFixed(2)} mode ${c.ai.mode} pitV ${c.ai.pitV?.toFixed(1)} || ${near}`);
  }
}
