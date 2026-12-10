// DILLY NITE trailer - 6. OUTLAST THE BRINE STORM (45.0 - 52.5), 7. LAST DILL STANDING (52.5 - 63.75), 8. END CARD (63.75 - 71.25)
import { BEAT, BAR, bar, DURATION, cue } from "./trailer-timeline.js?v=20261210164520";

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const eo3 = (u) => 1 - Math.pow(1 - u, 3);
const eio = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function finaleSection(X, C) {
  const { THREE } = C;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const g = (x, z) => X.terrainH(x, z);

  // =============================================================================================
  // storm: a function of time, with a different (invisible-cut) circle per shot
  const STORM = [
    // [t0, t1, cx, cz, r0, r1]
    [bar(23), bar(24), 60, 60, 520, 470],                  // (still the fight; the wall creeps in at the very end)
    [bar(24), bar(25), 132, 180, 250, 215],                  // S1 aerial over the cannery
    [bar(25), bar(26), 262, 180, 150, 118],                 // S2 runners ahead of the wall
    [bar(26), bar(27), -453, -285, 170, 150],              // S3 lighthouse
    [bar(27), bar(28), -86, 61, 200, 170],               // S4 chalets
    [bar(28), 1e9, 205, -95, 300, 70]                      // finale circle around the fair
  ];
  X.setStorm((t) => {
    let w = STORM[0]; for (const s of STORM) if (t >= s[0]) w = s;
    const k = clamp((t - w[0]) / Math.max(0.001, Math.min(w[1], w[0] + 12) - w[0]), 0, 1);
    if (t < bar(23)) return { cx: 0, cz: 0, r: 6000, k: 0 };
    return { cx: w[2], cz: w[3], r: lerp(w[4], w[5], t < bar(28) ? k : clamp((t - bar(28)) / (DURATION - bar(28)), 0, 1)), k: 0 };
  });

  // ---- S1: aerial over the Crock Cannery (45.0 - 46.875) ---------------------------------------------------------------
  const t24 = bar(24), t25 = bar(25), t26 = bar(26), t27 = bar(27), t28 = bar(28);
  X.card({ t0: t24 + 0.05, t1: t26 - 0.05, x: 410, y: 128, letters: true, anim: "fade", in: 0.1, out: 0.35, stagger: 0.035, html: `<div class="big teal" style="font-size:112px">OUTLAST</div>` });
  X.card({ t0: t24 + 0.45, t1: t26 - 0.05, x: 410, y: 214, letters: true, anim: "fade", in: 0.1, out: 0.35, stagger: 0.03, html: `<div class="big teal" style="font-size:62px">THE BRINE STORM</div>` });
  X.flash(t24, 0.45, 0.35, "#b4fff0"); X.shake(t24, 0.9); cue(t24, "hit", 1); cue(t24, "boom", 1.1); cue(t24 - 0.1, "whoosh", 0.9);
  cue(t24, "riser", 0.8, { dur: BAR * 4, teal: true });
  X.shot(t24, t25, "storm-aerial", {
    pose(t, u) {
      const k = eio(u / BAR);
      const p = mix3([120, 66, 160], [34, 54, 138], k);
      X.setCam(p[0], p[1], p[2], 60 - k * 55, 30 - k * 4, 60 - k * 60, lerp(54, 62, k), 0.04 * (1 - k));
      X.hand(1);
    }
  });

  // ---- S2: the squad sprints ahead of the wall (46.875 - 48.75) ---------------------------------------------------------------
  const RUN = ["dill", "pick", "sky", "neon"];
  const RP = (i, t) => { // runners head along +x on the open ground south of the Cannery (z = 138 + lane)
    const lanes = [0, -2.1, 2.3, 0.8], lead = [0, -3.2, -1.6, -5.2];
    const u = t - t25;
    const x = 152 + u * 8.6 + lead[i], z = 180 + lanes[i];
    return V(x, g(x, z), z);
  };
  X.card({ t0: t25 + 0.35, t1: t26 - 0.1, x: 880, y: 560, anim: "slide", from: 300, html: `<div class="stormtxt">STORM CLOSING · MOVE UP</div>` });
  X.shot(t25, t26, "storm-run", {
    pose(t, u) {
      const k = u / BAR;
      RUN.forEach((n, i) => { const p = RP(i, t); X.put(n, { x: p.x, y: p.y, z: p.z, yaw: yawTo(1, 0), state: "ground", onGround: true, sprint: true, item: i === 1 ? "pump" : i === 3 ? "smg" : "ar", vx: 8.6, vz: 0, vy: 0, speed: 8.6 }); });
      // camera in front of the group, looking back at them with the teal wall rising behind
      const lead = RP(0, t);
      X.setCam(lead.x + 8.5 - k * 2, lead.y + 1.0 + k * 0.5, lead.z + 6.0 - k * 3.0, lead.x - 6, lead.y + 2.6, lead.z - 0.5, 56 - k * 8);
      X.hand(0.9); X.pulse(1.0);
    }
  });
  // storm tick on the straggler
  X.hit(t25 + 0.9, () => { const p = RP(3, t25 + 0.9); return V(p.x - 1.4, p.y + 2.0, p.z); }, "-1", false, 0);
  X.hit(t25 + 1.25, () => { const p = RP(3, t25 + 1.25); return V(p.x - 1.4, p.y + 2.0, p.z); }, "-1", false, 0);
  cue(t25, "whoosh", 0.9);

  // ---- S3: Gullet Cove lighthouse (48.75 - 50.625) --------------------------------------------------------------------------
  X.label(t26 + 0.1, t27 - 0.1, () => V(-396, 40, -366), `<i>GULLET COVE</i>Brine wall closing`, "lower", { dy: 0 });
  X.shot(t26, t27, "lighthouse", {
    pose(t, u) {
      const k = eio(u / BAR);
      X.setCam(lerp(-440, -372, k), lerp(20, 30, k), lerp(-305, -308, k), -396, 38 + k * 4, -368, lerp(58, 50, k), -0.05 * (1 - k));
      X.hand(0.9);
      // a lone runner dashes along the shore road
      const x = -420 + (t - t26) * 9, z = -330;
      X.put("volt", { x, y: g(x, z), z, yaw: yawTo(1, 0), state: "ground", onGround: true, sprint: true, item: "smg", vx: 9, vz: 0, vy: 0, speed: 9 });
    }
  });
  cue(t26, "whoosh", 0.8);

  // ---- S4: Saltback Chalets high above the cloud line (50.625 - 52.5) -----------------------------------------------------
  X.label(t27 + 0.1, t28 - 0.1, () => V(-150, 62, 150), `<i>SALTBACK CHALETS</i>Higher ground`, "lower", { dy: 0 });
  X.shot(t27, t28, "chalets", {
    pose(t, u) {
      const k = eio(u / BAR);
      const p = mix3([-92, 78, 70], [-118, 70, 104], k);
      X.setCam(p[0], p[1], p[2], -150, 46, 150, lerp(50, 44, k), 0.03);
      X.hand(0.9);
    }
  });
  cue(t27, "whoosh", 0.8);
  cue(t28 - BEAT * 2, "riser", 1, { dur: BEAT * 2, small: true });

  // =============================================================================================
  // 7. FINAL DUEL on two tall builds beside the Wobbly Wheel Fair (52.5 - 63.75)
  const GYF = Math.floor((g(205, -62) + 0.65) / 3.6);
  const TOPY = (GYF + 6) * 3.6 + 0.2;
  const ZD = -61.6;                       // ramp lane centre
  const RAMP0 = { dill: 43, volt: 60 };   // first ramp cell (x = cell * 4)
  const tD = t28 + 0.15;                  // first piece
  const dillRampT = (j) => tD + j * 0.17, voltRampT = (j) => tD + 0.08 + j * 0.17;
  for (let j = 0; j < 6; j++) {
    X.ev(dillRampT(j), () => X.place("ramp", RAMP0.dill + j, GYF + j, -16, 3, "wood"));
    X.ev(voltRampT(j), () => X.place("ramp", RAMP0.volt - j, GYF + j, -16, 1, "metal"));
    cue(dillRampT(j), "thunk", 0.55 + j * 0.05, { n: j }); cue(voltRampT(j), "thunk", 0.4, { n: j });
  }
  const tPlat = tD + 6 * 0.17 + 0.05;
  [[49, -16], [50, -16], [49, -15], [50, -15]].forEach(([gx, gz], i) => X.ev(tPlat + i * 0.05, () => X.place("floor", gx, GYF + 6, gz, 0, "brick")));
  [[53, -16], [54, -16], [53, -15], [54, -15]].forEach(([gx, gz], i) => X.ev(tPlat + 0.12 + i * 0.05, () => X.place("floor", gx, GYF + 6, gz, 0, "metal")));
  cue(tPlat, "pop", 0.8); cue(tPlat + 0.2, "chime", 0.6, { n: 1 });
  const wallsD = [], wallsV = [];

  // runners on the ramps
  const slopeY = (who, x) => GYF * 3.6 + 0.12 + (who === "dill" ? (x - RAMP0.dill * 4) : ((RAMP0.volt + 1) * 4 - x)) * 0.9;
  const climbX = (who, t) => { const t0r = who === "dill" ? dillRampT(0) : voltRampT(0); const u = t - t0r - 0.12; const x0 = who === "dill" ? RAMP0.dill * 4 - 3 : (RAMP0.volt + 1) * 4 + 3; const v = 8.6, sgn = who === "dill" ? 1 : -1; return x0 + sgn * clamp(u, 0, 100) * v; };
  const APEX = { dill: 197.6, volt: 218.4 };
  const STAND = { dill: [199.2, -59.4], volt: [217.2, -60.6] };
  const atTop = (who, t) => (who === "dill" ? climbX("dill", t) >= APEX.dill : climbX("volt", t) <= APEX.volt);

  // fire log
  const SH = { dill: [], volt: [] };
  const sfxMiss = (t, s) => Math.sin(t * 91.7 + s) > 0.15;
  const volley = (who, ta, tb, rate, o = {}) => {
    const other = who === "dill" ? "volt" : "dill";
    for (let t = ta; t < tb - 1e-6; t += 1 / rate) {
      SH[who].push(t);
      const miss = !o.hit && sfxMiss(t, who === "dill" ? 0 : 3);
      X.ev(t, () => {
        const m = X.muzzle(who, V(0, 0, 0)), c = V(STAND[other][0], TOPY + 1.15, STAND[other][1]);
        if (miss) { c.x += Math.sin(t * 40) * 1.4; c.y += Math.cos(t * 33) * 1.0 - 0.5; c.z += Math.cos(t * 51) * 1.4; }
        const d = c.clone().sub(m).normalize();
        X.spawn("muzzle", { x: m.x, y: m.y, z: m.z, dx: d.x, dy: d.y, dz: d.z, big: !!o.big });
        X.spawn("tracer", { x: m.x, y: m.y, z: m.z, x1: c.x, y1: c.y, z1: c.z, speed: 420, color: who === "dill" ? 0xfff1b8 : 0xb7f1ff, w: 0.05, tail: 8 });
        X.spawn("impact", { x: c.x, y: c.y, z: c.z, surf: "roof", nx: -d.x, ny: 0.3, nz: -d.z });
      });
      cue(t, "shot", o.vol || 0.4);
    }
  };
  const recoil = (who, t) => { let r = 0; for (const s of SH[who]) if (s <= t && t - s < 0.1) r = Math.max(r, 1 - (t - s) / 0.1); return r; };

  const tA = bar(29), tB = bar(30), tC = bar(31), tE = bar(32), tF = bar(33);
  const tVoltDown = tC + 1.18;
  volley("dill", tA + 0.15, tA + 1.7, 9); volley("volt", tA + 0.3, tA + 1.7, 8, { vol: 0.25 });
  volley("volt", tB + 0.1, tB + 1.7, 9, { vol: 0.35 }); volley("dill", tB + 0.2, tB + 1.7, 9);
  volley("dill", tC + 0.1, tVoltDown, 10, { hit: true, big: true, vol: 0.55 });
  X.hit(tA + 0.5, () => V(STAND.volt[0], TOPY + 2.6, STAND.volt[1]), "26", false, 20); X.hit(tA + 0.9, () => V(STAND.volt[0], TOPY + 2.6, STAND.volt[1]), "26", false, -20);
  X.hit(tB + 0.45, () => V(STAND.dill[0], TOPY + 2.6, STAND.dill[1]), "18", false, -26); X.hit(tB + 1.0, () => V(STAND.dill[0], TOPY + 2.6, STAND.dill[1]), "18", false, 20);
  X.hit(tC + 0.55, () => V(STAND.volt[0], TOPY + 2.6, STAND.volt[1]), "198", true, 0);
  X.hit(tC + 0.8, () => V(STAND.volt[0], TOPY + 2.6, STAND.volt[1]), "74", true, 26);
  X.ev(tVoltDown, () => { X.spawn("eliminate", { x: STAND.volt[0], y: TOPY, z: STAND.volt[1] }); X.flash(tVoltDown, 0.6, 0.4, "#ffffff"); });
  X.shake(tVoltDown, 1.4); cue(tVoltDown, "elim", 1.1); cue(tVoltDown, "hit", 0.9);
  X.card({ t0: tVoltDown + 0.05, t1: tVoltDown + 1.5, x: 1010, y: 168, anim: "slide", from: 340, exit: "right", html: `<div class="elim">DILL <em>eliminated</em> VOLTLINE99</div>` });
  X.card({ t0: tA + 0.25, t1: tA + 1.8, x: 980, y: 560, anim: "slide", from: 300, html: `<div class="stormtxt" style="color:#fff;text-shadow:0 3px 0 rgba(0,0,0,0.6)">FINAL CIRCLE · <span style="color:#ffe234">2 LEFT</span></div>` });

  // actors
  const duelPose = (t) => {
    const pD = atTop("dill", t) ? STAND.dill : null;
    ["dill", "volt"].forEach((who) => {
      const dir = who === "dill" ? 1 : -1;
      const x = atTop(who, t) ? lerp(APEX[who], STAND[who][0], sm(0, 0.35, t - (who === "dill" ? 0 : 0) - climbTop(who))) : climbX(who, t);
      const top = atTop(who, t);
      const y = top ? TOPY : slopeY(who, Math.min(Math.max(x, 172), 244)) + (who === "dill" ? 0 : 0);
      if (climbX(who, t) < (who === "dill" ? RAMP0.dill * 4 - 2 : (RAMP0.volt + 1) * 4 + 2) && t < tD) { /* not on the lane yet */ }
      const opp = who === "dill" ? STAND.volt : STAND.dill;
      const z = top ? STAND[who][1] : ZD;
      const dead = who === "volt" && t >= tVoltDown;
      if (who === "volt" && t > tVoltDown + 1.3) return;
      const sprinting = !top;
      const px = top ? STAND[who][0] : x;
      X.put(who, { x: px, y, z, yaw: top ? yawTo(opp[0] - STAND[who][0], opp[1] - STAND[who][1]) : yawTo(dir, 0), pitch: 0, state: dead ? "dead" : "ground", alive: !dead, onGround: true, sprint: sprinting, item: top ? (who === "dill" ? (t > tC ? "pump" : "ar") : "smg") : (sprinting ? "build" : "smg"), buildMode: false, recoil: recoil(who, t), crouch: top && who === "dill" && t > tB + 0.35 && t < tB + 1.0, vx: sprinting ? 8.6 * dir : 0, vz: 0, vy: 0, speed: sprinting ? 8.6 : 0, hurtT: who === "dill" ? tB + 0.45 : tC + 0.55 });
    });
  };
  const climbTop = (who) => { // time the runner first reaches the apex
    const x0 = who === "dill" ? RAMP0.dill * 4 - 3 : (RAMP0.volt + 1) * 4 + 3, t0r = (who === "dill" ? dillRampT(0) : voltRampT(0)) + 0.12;
    return t0r + Math.abs((who === "dill" ? APEX.dill : APEX.volt) - x0) / 8.6;
  };

  // --- shots
  X.shot(t28, tA, "duel-wide", {
    pose(t, u) {
      duelPose(t);
      const k = eio(u / BAR);
      const p = mix3([140, 60, -20], [258, 52, -18], k);
      X.setCam(p[0], p[1], p[2], 208, 38 + k * 6, -62, lerp(56, 50, k), 0.03 - k * 0.05);
      X.hand(1); X.pulse(1.2);
    }
  });
  X.card({ t0: t28 + 0.15, t1: t28 + 1.7, x: 380, y: 112, letters: true, anim: "fade", in: 0.1, out: 0.3, stagger: 0.04, html: `<div class="big gold" style="font-size:96px">FINAL CIRCLE</div>` });
  X.flash(t28, 0.6, 0.35, "#fff0c8"); X.shake(t28, 0.8); cue(t28, "hit", 1.1); cue(t28, "boom", 1.2);

  X.shot(tA, bar(29) + BEAT * 4 + 0.0001, "duel-dill-ots", {
    pose(t, u) {
      duelPose(t);
      const k = u / BAR;
      X.setCam(STAND.dill[0] - 3.4 + k * 1.0, TOPY + 2.1, -57.4 - k * 0.2, STAND.volt[0] - 4, TOPY + 1.0, STAND.volt[1], 40 - k * 4);
      X.hand(0.9); X.pulse(1.3);
    }
  });
  X.shot(tB, tB + BEAT * 2, "duel-volt-ots", {
    pose(t, u) {
      duelPose(t);
      const k = u / (BEAT * 2);
      X.setCam(STAND.volt[0] + 3.4 - k * 1.0, TOPY + 2.1, -57.6 - k * 0.2, STAND.dill[0] + 4, TOPY + 1.0, STAND.dill[1], 40 - k * 4);
      X.hand(0.9); X.pulse(1.3);
    }
  });
  X.shot(tB + BEAT * 2, tC, "duel-side", {
    pose(t, u) {
      duelPose(t);
      const k = u / (tC - tB - BEAT * 2);
      X.setCam(208 - k * 2, TOPY + 3.0 + k * 1.0, ZD + 16 - k * 5, 208, TOPY + 1.3, STAND.dill[1], 52 - k * 8);
      X.hand(0.7);
    }
  });
  X.card({ t0: tB + BEAT * 2 + 0.1, t1: tC - 0.1, x: 330, y: 566, anim: "pop", html: `<div class="tag">HIGH GROUND · HIGH STAKES</div>` });
  X.shot(tC, tC + BEAT * 3, "duel-blast", {
    pose(t, u) {
      duelPose(t);
      const k = u / (BEAT * 3);
      X.setCam(STAND.dill[0] + 1.0, TOPY + 2.9 + k * 0.3, -54.6 + k * 0.5, STAND.volt[0], TOPY + 1.2, STAND.volt[1], 38 - k * 8);
      X.hand(0.5); X.pulse(1.5);
    }
  });
  X.shot(tC + BEAT * 3, tE, "duel-low", {
    pose(t, u) {
      duelPose(t);
      const k = u / (tE - tC - BEAT * 3);
      X.setCam(208 + k * 2, TOPY + 5.2 + k * 1.5, -40 + k * 3, 208, TOPY + 0.6, -60.4, 50 - k * 6);
      X.hand(0.8);
    }
  });
  // --- winner (tE .. tF .. end of final)
  const emoteT = tE + 0.1;
  const winnerPose = (t) => {
    const ang = -0.6 - (t - tE) * 0.3;
    X.put("dill", { x: STAND.dill[0] + 1.5, y: TOPY, z: STAND.dill[1], yaw: yawTo(-0.4, 1), state: "ground", onGround: true, emote: "take_l", emoteT: 5, emoteElapsed: Math.max(0, t - emoteT), vx: 0, vz: 0, speed: 0, item: null });
    return ang;
  };
  X.shot(tE, tF, "winner-orbit", {
    pose(t, u) {
      winnerPose(t);
      const k = u / BAR, c = V(STAND.dill[0] + 1.5, TOPY + 1.0, STAND.dill[1]);
      const a = lerp(-0.2, 0.9, eio(k)); // sweep from low front-left round to the wheel
      X.setCam(c.x + Math.cos(a) * 6.2 - 1.0, TOPY + 0.35 + k * 0.8, c.z + Math.sin(a) * 6.2 + 1.5, c.x, c.y + 0.35, c.z, lerp(46, 40, k));
      X.hand(0.6);
    }
  });
  X.shot(tF, bar(34), "winner-crane", {
    pose(t, u) {
      winnerPose(t);
      const k = eio(u / (bar(34) - tF));
      X.setCam(lerp(214, 252, k), lerp(TOPY - 0.2, TOPY + 9, k), lerp(-47, -12, k), lerp(202, 207, k), lerp(TOPY + 0.8, TOPY - 8, k), -70, lerp(46, 54, k));
      X.hand(0.8);
    }
  });
  X.card({ t0: tE + 0.3, t1: bar(34) - 0.25, x: 390, y: 150, letters: true, anim: "fade", in: 0.1, out: 0.4, stagger: 0.045, html: `<div class="big gold" style="font-size:112px">LAST DILL</div>` });
  X.card({ t0: tE + 0.7, t1: bar(34) - 0.25, x: 390, y: 262, letters: true, anim: "fade", in: 0.1, out: 0.4, stagger: 0.045, html: `<div class="big" style="font-size:112px">STANDING</div>` });
  X.flash(tE, 0.7, 0.45, "#fff3c4"); X.shake(tE, 1.2); cue(tE, "win", 1); cue(tE, "boom", 1.2); cue(tE, "hit", 1);
  X.card({ t0: tE + 1.2, t1: bar(34) - 0.2, x: 280, y: 590, anim: "rise", html: `<div class="sub"><b>#1</b> · 7 ELIMS · ZERO QUIT</div>` });
  // confetti of stars around the winner
  for (let i = 0; i < 9; i++) { const tt = tE + 0.25 + i * 0.22; X.ev(tt, () => X.spawn("pickup", { x: STAND.dill[0] + 1.5 + Math.sin(tt * 9) * 2.4, y: TOPY + 1.5 + (i % 3) * 0.6, z: STAND.dill[1] + Math.cos(tt * 7) * 2.4, r: 1, g: 0.85, b: 0.25 })); cue(tt, "sparkle", 0.3, { n: i }); }

  // =============================================================================================
  // 8. END CARD (63.75 - 71.25): the lineup on a stage of floors, logo + call to action
  const tEnd = bar(34);
  const LX = 226, LZ = -14;
  let gmax = 0; for (let ix = 0; ix < 5; ix++) for (let iz = 0; iz < 3; iz++) gmax = Math.max(gmax, g(LX + 2 + ix * 4, -16 + iz * 4));
  const GS = Math.floor((gmax + 0.65) / 3.6) + 1;
  for (let i = 0; i < 5; i++) X.ev(0.5, () => {});
  const stageCells = [57, 58, 59, 60];
  X.ev(tEnd - 0.3, () => { stageCells.forEach((gx) => { X.place("floor", gx, GS, -4, 0, "metal"); X.place("floor", gx, GS, -3, 0, "metal"); }); });
  const LINE = [["dill", "DILLY CLASSIC", "wave"], ["pick", "PICKLE TROOPER", "floss"], ["sky", "SKY COURIER", "default_dance"], ["neon", "NEON RUNNER", "take_l"], ["knight", "BRINE KNIGHT", "wave"], ["volt", "VOLTLINE", "floss"]];
  const sx = (i) => LX + 2.0 + i * 2.55 + 0.4, sz = -11.6, sy = GS * 3.6 + 0.2;
  const linePose = (t) => {
    LINE.forEach(([n, nm, em], i) => {
      const arrive = tEnd + 0.1 + i * 0.12, u = t - arrive;
      if (u < 0) return;
      const pop = u < 0.35 ? 1 : 0; // short hop in
      X.put(n, { x: sx(i), y: sy + (u < 0.4 ? Math.sin(clamp(u / 0.4, 0, 1) * Math.PI) * 1.2 : 0), z: sz, yaw: yawTo(0.18 * (2.5 - i), 1), state: "ground", onGround: u > 0.4, emote: u > 0.9 ? em : null, emoteElapsed: Math.max(0, u - 0.9), emoteT: 4, vx: 0, vz: 0, speed: 0, item: null });
    });
  };
  LINE.forEach(([n, nm], i) => X.label(tEnd + 0.7 + i * 0.12, DURATION - 0.7, () => V(sx(i), sy - 0.15, sz), `<span style="font-size:19px;letter-spacing:2px">${nm}</span>`, "tag", { dy: 24 }));
  X.shot(tEnd, DURATION + 1, "lineup", {
    pose(t, u) {
      linePose(t);
      const k = clamp(u / (DURATION - tEnd), 0, 1);
      const cx = LX + 2.0 + 2.5 * 2.55 + 0.4;
      X.setCam(cx - 1.4 + k * 2.8, sy + 2.9, sz + 14.2 - k * 2.2, cx, sy + 1.45, sz, lerp(42, 38, k));
      X.hand(0.5);
    }
  });
  X.card({ t0: tEnd + 0.15, t1: DURATION + 1, x: 640, y: 128, letters: ".logo", anim: "fade", in: 0.1, out: 0.2, stagger: 0.05, html: `<div class="logo" style="font-size:132px;letter-spacing:3px;text-shadow:0 7px 0 #0a3a30,0 0 40px rgba(20,184,166,0.6)">DILLY NITE</div>` });
  X.card({ t0: tEnd + 0.9, t1: DURATION + 1, x: 640, y: 214, anim: "rise", html: `<div class="cta" style="font-size:40px;color:#ffe234;-webkit-text-stroke:5px #07231f;paint-order:stroke fill">Play free in your browser</div>` });
  X.card({ t0: tEnd + 1.6, t1: DURATION + 1, x: 640, y: 618, anim: "pop", html: `<div class="tag" style="font-size:38px;letter-spacing:3px;padding:6px 26px;text-transform:none">dillion.dillonmay.com</div>` });
  X.flash(tEnd, 0.85, 0.5, "#ffffff"); X.shake(tEnd, 0.8); cue(tEnd, "hit", 1.2); cue(tEnd, "boom", 1.3);
  [0, 1, 2, 3, 4, 5].forEach((i) => cue(tEnd + 0.1 + i * 0.12, "pop", 0.5));
  cue(tEnd + 0.9, "chime", 0.9, { n: 3 }); cue(tEnd + 1.6, "sparkle", 0.8, { n: 2 });
}
