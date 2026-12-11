// full race test: node race_test.mjs track series laps field [seed] [extra JSON cfg]
const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const RC = await import(WT + "race.js");
const [track, series, laps, field, seed, extra] = [process.argv[2] || "dillvalley", process.argv[3] || "formula", +process.argv[4] || 3, +process.argv[5] || 20, +process.argv[6] || 1, process.argv[7]];
const cfg = Object.assign({ track, series, laps, field, seed, playerAI: true, difficulty: "pro" }, extra ? JSON.parse(extra) : {});
const R = RC.createRace(cfg);
const t0 = performance.now();
let steps = 0, lastPhase = "", lastFlag = "", maxStuck = 0;
const contactsBefore = 0;
const evCount = {};
const log = [];
while (!R.finished && R.time < 3600) {
  RC.stepRace(R); steps++;
  for (const e of R.W.events) { evCount[e.type] = (evCount[e.type] || 0) + 1;
    if (process.env.HITS && e.type === "collision" && e.impulse > 3) log.push(`  HIT t${R.time.toFixed(1)} #${e.car.number}(${e.car.ai&&e.car.ai.mode} v${e.car.speed.toFixed(0)} lat${e.car.lat.toFixed(1)} dmg${e.car.damage.toFixed(2)}) ${e.wall ? "WALL" : "#" + e.other.number + "(" + (e.other.ai&&e.other.ai.mode) + " v" + e.other.speed.toFixed(0) + " lat" + e.other.lat.toFixed(1) + ")"} imp ${e.impulse.toFixed(1)} s${e.car.s.toFixed(0)} phase ${R.phase}${R.caution.active ? "/" + R.caution.phase : ""}${e.bump ? " bump" : ""}`);
    if (e.type === "retired") log.push(`  RETIRED t${R.time.toFixed(1)} #${e.car.number} ${e.why}`);
  }
  R.W.events.length = 0;
  if (R.phase !== lastPhase || R.flag !== lastFlag) { log.push(`t${R.time.toFixed(1)} phase ${R.phase} flag ${R.flag} leaderLaps ${R.leaderLaps}${R.caution.active ? " caution:" + R.caution.phase + " " + R.caution.reason : ""}`); lastPhase = R.phase; lastFlag = R.flag; }
  if (steps % 1200 === 0 && R.phase !== "formation") {
    for (const c of R.cars) {
      const pr = c.rd.progress; const prev = c._prevProg ?? pr; c._prevProg = pr;
      if (!c.hidden && !c.rd.finished && pr - prev < 60 && R.time > 20) log.push(`  STUCK? #${c.number} mode ${c.ai && c.ai.mode} s ${c.s.toFixed(0)} lat ${c.lat.toFixed(1)} v ${c.speed.toFixed(1)} pitLane ${c.inPitLane} pit ${c.rd.pitState} parked ${c.parked} ret ${c.retired} laps ${c.rd.laps} gear ${c.gear} thr ${c.throttle.toFixed(2)} brk ${c.brake.toFixed(2)} vCap ${c.ai && c.ai.vCap.toFixed(1)} vMax ${c.ai && c.ai.vMax} revT ${c.ai && c.ai.revT.toFixed(1)} stuckT ${c.ai && c.ai.stuckT.toFixed(1)} surf ${c.surface.join(",")} wallL ${c.q.wallL.toFixed(1)} wallR ${c.q.wallR.toFixed(1)}`);
    }
    const st = RC.raceState(R);
    log.push(`t${R.time.toFixed(0)} lap ${R.leaderLaps}/${R.totalLaps} ${R.caution.active ? "CAUTION " + R.caution.phase : ""} lead #${R.order[0].number} p1 ${R.order.slice(0,3).map(c=>c.number+":"+c.rd.gapS.toFixed(1)).join(" ")} ...`);
  }
}
const ms = performance.now() - t0;
console.log(log.join("\n"));
const res = R.results;
console.log(`\n${track} ${series} laps ${laps} field ${field}: finished ${R.finished} raceTime ${(R.time - R.raceStart).toFixed(1)}s cautions ${R.caution.count} wrecks ${R.wrecks} contacts ${R.W.stats.contacts} hard ${R.W.stats.hardContacts}`);
console.log(`perf: ${steps} steps, ${(ms / steps).toFixed(3)} ms/step (${R.W.cars.length} cars) => ${(ms/steps*2).toFixed(2)} ms per 60fps frame`);
console.log("events", JSON.stringify(evCount));
for (const r of res.rows) console.log(`${String(r.pos).padStart(2)} #${String(r.number).padStart(2)} ${r.driverName.padEnd(26)} ${r.isPlayer ? "P" : " "} laps ${r.laps} ${String(r.gap).padStart(10)} best ${r.bestLapS ? r.bestLapS.toFixed(3) : "-"} pits ${r.pitStops} pen ${r.penaltyS} start ${r.startPos} dmg ${r.damage.toFixed(2)} ${r.retired ? "RET " + r.why : ""}`);
