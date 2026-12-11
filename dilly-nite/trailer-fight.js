// DILLY NITE trailer - 5. OUTPLAY (33.75 - 45.0): the firefight around the sniper nest.
import { BEAT, BAR, bar, cue } from "./trailer-timeline.js?v=20261211164850";

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const eo3 = (u) => 1 - Math.pow(1 - u, 3);
const eio = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

export function fightSection(X, C) {
  const { THREE } = C;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const GY = Math.floor((X.terrainH(340, 60) + 0.65) / 3.6);
  const TOP = (GY + 6) * 3.6 + 0.2;                       // platform standing height
  const PC = { x: 364, z: 60 };
  const g = (x, z) => X.terrainH(x, z);
  const t0 = bar(18), tB = bar(20), tVoltDown = 38.85, tKnightDown = 40.45, tNeonDown = 41.95;

  // ---- who stands where ------------------------------------------------------------------------
  const SQ = { dill: [363.2, 58.3], pick: [365.8, 60.9], sky: [362.4, 61.6] };
  const ITEM = { dill: "ar", pick: "pump", sky: "smg" };
  const EY = { knight: TOP - 7.2, volt: TOP - 10.8, neon: TOP - 3.4 };
  const knight = (t) => [392 + Math.sin(t * 1.9) * 1.5, 62 + Math.cos(t * 1.3) * 0.7];
  const volt = (t) => [386 + Math.sin(t * 1.4 + 1) * 0.9, 46 + Math.cos(t * 1.7) * 0.8];
  const NEON = [402, 70];
  const yOf = (n, x, z) => (EY[n] != null ? EY[n] : TOP);
  const chestOf = (n, t) => { const p = n === "knight" ? knight(t) : n === "volt" ? volt(t) : n === "neon" ? NEON : SQ[n]; return V(p[0], yOf(n) + 1.15, p[1]); };
  // the enemies build up to meet the nest: three small platforms, popped in just before the cut
  const PLAT = [[97, 15, GY + 4, 2], [96, 11, GY + 3, 2], [100, 17, GY + 5, 1]];
  PLAT.forEach(([gx, gz, gy, n], i) => { for (let j = 0; j < n; j++) { const tt = t0 - 1.3 + i * 0.2 + j * 0.07; X.ev(tt, () => X.place("floor", gx + j, gy, gz, 0, i === 1 ? "brick" : "metal")); } });
  X.ev(t0 - 1.25, () => {});

  // shot log per shooter -> recoil + muzzle fx
  const SHOTS = { dill: [], pick: [], sky: [], knight: [], volt: [], neon: [] };
  const volley = (who, tgt, ta, tb, rate, opt = {}) => {
    for (let t = ta; t < tb - 1e-6; t += 1 / rate) {
      SHOTS[who].push(t);
      const miss = opt.miss && Math.sin(t * 91.7) > 0.2;
      X.ev(t, () => {
        const m = X.muzzle(who, V(0, 0, 0)), c = chestOf(tgt, t);
        if (miss) { c.x += Math.sin(t * 40) * 1.8; c.y += Math.cos(t * 33) * 1.2 - 0.4; c.z += Math.cos(t * 51) * 1.8; }
        const d = c.clone().sub(m).normalize();
        X.spawn("muzzle", { x: m.x, y: m.y, z: m.z, dx: d.x, dy: d.y, dz: d.z, big: !!opt.big });
        X.spawn("tracer", { x: m.x, y: m.y, z: m.z, x1: c.x, y1: c.y, z1: c.z, speed: opt.speed || 420, color: opt.color || 0xfff1b8, w: opt.w || 0.05, tail: opt.tail || 8 });
        X.spawn("impact", { x: c.x, y: c.y, z: c.z, surf: miss ? "dirt" : "roof", nx: -d.x, ny: 0.4, nz: -d.z });
      });
      if (!opt.mute) cue(t, opt.cue || "shot", opt.vol || 0.45);
    }
  };
  const recoil = (who, t) => { let r = 0; for (const s of SHOTS[who]) { if (s <= t && t - s < 0.1) r = Math.max(r, 1 - (t - s) / 0.1); } return r; };
  const aim = (from, to) => { const d = to.clone().sub(from); return { yaw: yawTo(d.x, d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) }; };

  // ---- the beats -------------------------------------------------------------------------------
  // F1: dill + sky hose down knight / volt
  volley("dill", "knight", t0 + 0.12, t0 + 1.8, 9, { miss: true });
  volley("sky", "volt", t0 + 0.4, t0 + 1.8, 12, { miss: true, vol: 0.3 });
  volley("knight", "dill", t0 + 0.55, t0 + 1.7, 7, { miss: true, vol: 0.2, color: 0xffb27a });
  // F2 (35.6 - 37.5): trade fire, then the rocket
  volley("dill", "knight", bar(19), bar(19) + 1.0, 9, { miss: true });
  volley("pick", "knight", bar(19) + 0.3, bar(19) + 0.9, 3, { big: true, mute: true });
  volley("knight", "pick", bar(19) + 0.1, bar(19) + 0.9, 7, { miss: true, vol: 0.2, color: 0xffb27a });
  // F3/F4: sky snipes volt, dill takes the knight
  volley("sky", "volt", 38.2, 38.85, 5, { vol: 0.55, w: 0.07 });
  volley("dill", "knight", 39.5, tKnightDown + 0.001, 10, { vol: 0.55 });
  volley("knight", "dill", 39.5, 40.2, 6, { miss: true, vol: 0.2, color: 0xffb27a });
  SQ.neon = NEON;
  // F5: sniper shot at neon
  const tSnipe = tNeonDown;
  SHOTS.sky.push(tSnipe - 0.03);
  X.ev(tSnipe - 0.03, () => { const m = X.muzzle("sky", V(0, 0, 0)), c = chestOf("neon", tSnipe); X.spawn("muzzle", { x: m.x, y: m.y, z: m.z, dx: 0.9, dy: -0.15, dz: 0, big: true }); X.spawn("tracer", { x: m.x, y: m.y, z: m.z, x1: c.x, y1: c.y, z1: c.z, speed: 900, color: 0xbff7ff, w: 0.09, tail: 16 }); });
  cue(tSnipe - 0.03, "shot", 1, { big: true });

  // hit numbers
  const hn = (t, who, text, crit, dx = 0) => X.hit(t, () => chestOf(who, t).add(V(0, 0.9, 0)), text, crit, dx);
  hn(t0 + 0.55, "knight", "27", false, -24); hn(t0 + 0.8, "knight", "27", false, 20); hn(t0 + 1.05, "knight", "54", true, -6);
  hn(t0 + 0.9, "volt", "12", false, 24); hn(t0 + 1.3, "volt", "12", false, -26);
  hn(bar(19) + 0.3, "knight", "27", false, 18); hn(bar(19) + 0.55, "knight", "71", true, -20);
  hn(38.3, "volt", "86", true, 0); hn(38.62, "volt", "86", true, 20);
  hn(39.75, "knight", "27", false, -22); hn(39.98, "knight", "54", true, 12); hn(40.2, "knight", "27", false, -10);
  hn(tNeonDown, "neon", "150", true, 0);

  // eliminations
  const elim = (t, who, label, shooter) => {
    X.ev(t, () => { const c = chestOf(who, t); X.spawn("eliminate", { x: c.x, y: c.y - 1.1, z: c.z }); X.flash(t, 0.35, 0.3, "#d6fbff"); });
    X.shake(t, 0.7);
    cue(t, "elim", 1);
    X.card({ t0: t, t1: t + 1.5, x: 1010, y: 168, anim: "slide", from: 340, in: 0.25, out: 0.3, exit: "right", html: `<div class="elim">${shooter} <em>eliminated</em> ${label}</div>` });
  };
  elim(tVoltDown, "volt", "VOLTLINE99", "SKY");
  elim(tKnightDown, "knight", "KNIGHTOFBRINE", "DILL");
  elim(tNeonDown, "neon", "NEONNELL", "SKY");
  const isDead = (who, t) => (who === "volt" ? t >= tVoltDown : who === "knight" ? t >= tKnightDown : who === "neon" ? t >= tNeonDown : false);
  const deadGone = (who, t) => t >= (who === "volt" ? tVoltDown : who === "knight" ? tKnightDown : tNeonDown) + 1.25;

  // ---- the rocket (launched 36.92, lands on the nest's ramp on the downbeat) ------------------
  const tFire = tB - 0.62, IMP = V(350.4, TOP - 9.2, 60.0);
  const rocket = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, dead: true };
  const rocketPos = (t) => { const k = clamp((t - tFire) / (tB - tFire), 0, 1); const m0 = rocketStart; return V(lerp(m0.x, IMP.x, k), lerp(m0.y, IMP.y, k) + Math.sin(k * Math.PI) * 1.2, lerp(m0.z, IMP.z, k)); };
  let rocketStart = V(386, EY.volt + 1.5, 46);
  SHOTS.volt.push(tFire);
  X.addRocket(rocket);
  X.tick((t) => {
    if (t < tFire - 0.001 || t >= tB) { rocket.dead = true; return; }
    const p = rocketPos(t), q = rocketPos(t + 0.02);
    rocket.dead = false; rocket.x = p.x; rocket.y = p.y; rocket.z = p.z; rocket.vx = (q.x - p.x) * 50; rocket.vy = (q.y - p.y) * 50; rocket.vz = (q.z - p.z) * 50;
  });
  X.ev(tFire, () => { rocketStart = X.muzzle("volt", V(0, 0, 0)); X.spawn("muzzle", { x: rocketStart.x, y: rocketStart.y, z: rocketStart.z, dx: -1, dy: 0.3, dz: 0.1, big: true }); });
  cue(tFire, "rocket", 1);
  X.ev(tB, () => {
    X.spawn("explosion", { x: IMP.x, y: IMP.y, z: IMP.z, r: 8 });
    for (const b of Array.from(X.W.builds.values())) {
      if (Math.hypot(b.x - IMP.x, b.y - IMP.y, b.z - IMP.z) < 6.2 && b.piece === "ramp") { X.spawn("buildBreak", { x: b.x, y: b.y + 1, z: b.z, mat: b.mat }); X.kill(b); }
    }
  });
  X.ev(tB + 0.12, () => { for (const b of Array.from(X.W.builds.values())) if (b.piece === "ramp" && b.hp > 0 && Math.hypot(b.x - IMP.x, b.y - IMP.y, b.z - IMP.z) < 8) { X.spawn("buildBreak", { x: b.x, y: b.y + 1, z: b.z, mat: b.mat }); } });
  X.flash(tB, 0.9, 0.45, "#ffe2b0"); X.shake(tB, 2.2); cue(tB, "blast", 1.2); cue(tB, "boom", 1.1); cue(tB, "hit", 1);

  // ---- pose for everyone ----------------------------------------------------------------------
  const hurtOf = {};
  const hurtTimes = { knight: [t0 + 0.55, t0 + 0.8, t0 + 1.05, bar(19) + 0.3, bar(19) + 0.55, 39.75, 39.98, 40.2], volt: [t0 + 0.9, t0 + 1.3, 38.3, 38.62], neon: [], dill: [tB + 0.05], pick: [bar(19) + 0.5], sky: [] };
  const lastHurt = (who, t) => { let h = -9; for (const s of hurtTimes[who]) if (s <= t) h = s; return h; };
  const enemyPose = (n, t, item) => {
    const p = n === "knight" ? knight(t) : n === "volt" ? volt(t) : NEON;
    if (n === "neon" && t < tNeonDown - 2.4) return;
    if (n === "volt" && t > tVoltDown && deadGone("volt", t)) return;
    if (n === "knight" && deadGone("knight", t)) return;
    if (n === "neon" && deadGone("neon", t)) return;
    const y = yOf(n);
    const dead = isDead(n, t);
    // the Voltline fighter faces the nest, the knight sprints at it
    const tgt = V(PC.x, TOP, PC.z);
    const d = aim(V(p[0], y + 1.4, p[1]), tgt.setY(TOP));
    const moving = false;
    X.put(n, { x: p[0], y, z: p[1], yaw: yawTo(PC.x - p[0], PC.z - p[1]), pitch: clamp(d.pitch, -0.6, 0.6), state: dead ? "dead" : "ground", alive: !dead, onGround: true, sprint: false, item, recoil: recoil(n, t), hurtT: lastHurt(n, t), vx: moving ? -6 : 0, vz: 0, speed: moving ? 6.5 : 0, ads: n === "volt" && t > tFire - 0.7 && t < tFire + 0.4, hideDead: false });
  };
  const fightPose = (t) => {
    const crouchPick = t > bar(19) + 0.5 && t < bar(19) + 1.2;
    for (const n of ["dill", "pick", "sky"]) {
      const tg = n === "sky" ? (t > 38.0 ? "volt" : "volt") : "knight";
      let a = aim(V(SQ[n][0], TOP + 1.4, SQ[n][1]), chestOf(t > tNeonDown - 1.0 && n === "sky" ? "neon" : tg, t));
      if (n === "pick" && t > tB - 0.1) a = aim(V(SQ[n][0], TOP + 1.4, SQ[n][1]), chestOf("knight", t));
      X.put(n, { x: SQ[n][0], y: TOP, z: SQ[n][1], yaw: a.yaw, pitch: clamp(a.pitch, -0.7, 0.4), state: "ground", onGround: true, item: n === "sky" && t > 37.6 ? "bolt" : ITEM[n], recoil: recoil(n, t), crouch: n === "pick" && crouchPick, hurtT: lastHurt(n, t), ads: n === "sky" && t > 37.9, adsT: 0, vx: 0, vz: 0, speed: 0 });
    }
    enemyPose("knight", t, "ar"); enemyPose("volt", t, t < tFire + 0.35 ? "rpg" : "smg"); enemyPose("neon", t, "smg");
  };
  const ctr = (t) => V(lerp(366, 392, 0.5), TOP - 8, 56);

  // ---- OUTPLAY title card -------------------------------------------------------------------------
  X.card({ t0: t0 + 0.05, t1: t0 + 1.75, x: 400, y: 120, letters: true, anim: "fade", in: 0.1, out: 0.3, stagger: 0.04, html: `<div class="big gold" style="font-size:150px">OUTPLAY</div>` });
  X.card({ t0: t0 + 0.5, t1: t0 + 1.75, x: 400, y: 206, anim: "rise", html: `<div class="sub">Every shot · <b>every edit</b> · counts</div>` });
  X.flash(t0, 0.5, 0.3); X.shake(t0, 0.8); cue(t0, "hit", 1); cue(t0, "boom", 1);
  cue(t0 - 0.05, "whoosh", 0.8);

  // ---- shots -----------------------------------------------------------------------------------------
  // F1 (33.75 - 35.625): over dill's shoulder, down at the rush
  X.shot(t0, bar(19), "fight-ots", {
    pose(t, u) {
      fightPose(t);
      const k = u / BAR;
      const d = chestOf("dill", t);
      X.setCam(d.x - 8.5 + k * 3, TOP + 4.6 - k * 0.6, d.z - 7.5 + k * 2.5, 391, TOP - 9 + k * 1, 59, 45 - k * 6, 0.04 * (1 - k));
      X.hand(1.0); X.pulse(1.4);
    }
  });
  // F2a (35.625 - 36.56): ground level, looking up the hill at the nest while its squad fires down
  X.shot(bar(19), bar(19) + BEAT * 2, "fight-low", {
    pose(t, u) {
      fightPose(t);
      const k = u / (BEAT * 2), kn = knight(t);
      X.setCam(kn[0] + 7.5 - k * 2, EY.knight + 2.0 + k * 0.4, kn[1] + 4.5, 356, TOP + 0.5, 60, 50 + k * 6, -0.04);
      X.hand(1.0); X.pulse(1.2);
    }
  });
  // F2b (36.56 - 37.5): behind volt, the rocket leaves the tube and the camera chases it
  X.shot(bar(19) + BEAT * 2, tB, "rocket-chase", {
    pose(t, u) {
      fightPose(t);
      const v = volt(t), vy = EY.volt;
      if (t < tFire + 0.05) {
        const k = (t - bar(19) - BEAT * 2) / (tFire - bar(19) - BEAT * 2);
        X.setCam(v[0] + 4.2, vy + 1.3 + k * 0.2, v[1] - 3.2, v[0] - 4, vy + 1.6, v[1] + 0.2, 52 - k * 6);
      } else {
        const p = rocketPos(t), q = rocketPos(t + 0.1), d = q.clone().sub(p).normalize();
        X.setCam(p.x - d.x * 4.2 + 0.8, p.y - d.y * 4.2 + 0.9, p.z - d.z * 4.2 + 1.2, p.x + d.x * 8, p.y + d.y * 8, p.z + d.z * 8, 66 - (t - tFire) * 20, 0.08);
      }
      X.hand(0.6);
    }
  });
  // F3 (37.5 - 39.375): side wide, ramp collapses; sky drops volt
  X.shot(tB, bar(21), "blast-wide", {
    pose(t, u) {
      fightPose(t);
      const k = u / BAR;
      X.setCam(IMP.x - 4 - k * 5, IMP.y + 4.5 + k * 2.0, IMP.z - 21 + k * 3, IMP.x + 7, IMP.y + 6.5 + k * 1.5, IMP.z + 1, 62 - k * 8, 0.06 * (1 - k));
      X.hand(0.8);
    }
  });
  X.label(tB + 0.15, tB + 1.6, () => V(IMP.x - 2, IMP.y + 4.5, IMP.z), `<i>BOOM</i>Rocket vs. wood`, "lower", { dy: 0 });
  // F4 (39.375 - 41.25): the knight takes the nest's fire, side-on from his own platform
  X.shot(bar(21), bar(22), "knight-down", {
    pose(t, u) {
      fightPose(t);
      const k = u / BAR;
      X.setCam(389.5 - k * 1.5, EY.knight + 1.7, 55.0 + k * 0.8, 392.5, EY.knight + 1.3, 62, 48 - k * 8, 0.03 * (1 - k));
      X.hand(1.0); X.pulse(1.6);
    }
  });
  // F5a (41.25 - 42.19): sky lines up the long shot, F5b: neon goes down
  X.shot(bar(22), bar(22) + BEAT * 2, "sniper", {
    pose(t, u) {
      fightPose(t);
      const k = u / (BEAT * 2), s = chestOf("sky", t);
      X.setCam(s.x - 1.0 - k * 0.6, s.y + 0.55, s.z - 2.4 + k * 0.5, s.x + 12, s.y - 3.4, s.z + 9, 46 - k * 14, 0.0);
      X.hand(0.5); X.pulse(0.6);
    }
  });
  X.shot(bar(22) + BEAT * 2, bar(23), "neon-down", {
    pose(t, u) {
      fightPose(t);
      const k = u / (BEAT * 2);
      const n = chestOf("neon", t);
      X.setCam(n.x + 8 - k * 2.5, EY.neon + 1.5, n.z + 9 - k * 2, n.x - 1, n.y + 0.3, n.z, 52 - k * 6);
      X.hand(0.8);
    }
  });
  // F6 (43.125 - 45.0): the survivors, crane back to the wide, storm wall on the horizon
  X.shot(bar(23), bar(24), "survivors", {
    pose(t, u) {
      fightPose(t);
      const k = u / BAR, e = eio(k);
      X.setCam(PC.x - 9 + e * -16, TOP + 1.1 + e * 19, PC.z - 12 - e * 22, PC.x + 2 + e * 14, TOP + 1.3 + e * 4, PC.z + 1 - e * 3, 52 + e * 16);
      X.hand(0.8);
    }
  });
  X.card({ t0: bar(23) + 0.1, t1: bar(24) - 0.1, x: 340, y: 590, anim: "rise", html: `<div class="sub">3 ELIMS · <b>SQUAD</b> STILL STANDING</div>` });
  cue(bar(24) - BEAT * 2, "riser", 0.9, { dur: BEAT * 2, small: true });
}
