// slingshot: identical cars, follower starts 30 m behind on the same line (ghosts through); how fast does it close?
const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { getTrack, trackDef } = await import(WT + "tracks.js");
const P = await import(WT + "physics.js");
const A = await import(WT + "ai.js");
const T = getTrack("brinewater"), def = trackDef("brinewater");
for (const series of ["stock", "formula"]) {
  for (const draftOn of [true, false]) {
    const W = P.createWorld(T); const cars = [];
    for (let k = 0; k < 2; k++) {
      const pm = series === "stock" ? def.restrictor : 1;
      const c = P.makeCar(series, { id: k, gearFactor: def.gear[series], powerMult: pm }); c.powerMult = pm; c.gearFactor = def.gear[series];
      c.fuel = 30; c.ghost = true; W.cars.push(c); cars.push(c);
      if (!draftOn) c.spec = Object.assign({}, c.spec, { aero: Object.assign({}, c.spec.aero, { draft: 0, push: 0, dirty: 0 }) });
      A.makeDriverAI(c, T, { difficulty: "legend", skill: 1, seed: 5 }); c.ai.pace = 1; c.ai.mistakes = 0; c.ai.noFollow = true; c.ai.consistency = 1;
      c.ai.prof = A.speedProfile(T, series, 1, c.ai.gripOpt);
    }
    // roll both at speed out of turn 2 onto the back straight
    const s0 = 1150;
    P.placeCar(cars[0], T, s0, A.lineLat(cars[0].ai.line, T, s0), 70);
    P.placeCar(cars[1], T, s0 - 30, A.lineLat(cars[1].ai.line, T, s0 - 30), 70);
    const ctx = { T, sorted: [cars[1], cars[0]], race: null };
    let t = 0, vMaxF = 0;
    while (t < 12) { for (const c of cars) A.aiDrive(c, ctx, P.DT); P.stepWorld(W, P.DT); t += P.DT; vMaxF = Math.max(vMaxF, cars[1].speed * 3.6); }
    const gap = cars[0].s - cars[1].s;
    console.log(`${series} draft ${draftOn ? "ON " : "OFF"}: gap 30.0 m -> ${gap.toFixed(1)} m after 12 s; follower ${(cars[1].speed*3.6).toFixed(1)} km/h vs leader ${(cars[0].speed*3.6).toFixed(1)} km/h`);
  }
}
