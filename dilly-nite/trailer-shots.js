// DILLY NITE trailer - the shot script. Declares actors, camera moves, events (fx / builds / chests), title cards and sfx cues.
// Everything is a pure function of time; all coordinates come from the live world (terrainH / POIs) so map edits don't break it.
import { BEAT, BAR, bar, DURATION, cue } from "./trailer-timeline.js?v=20261211011758";
import { fightSection } from "./trailer-fight.js?v=20261211011758";
import { finaleSection } from "./trailer-finale.js?v=20261211011758";

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const eo2 = (u) => 1 - (1 - u) * (1 - u), eo3 = (u) => 1 - Math.pow(1 - u, 3), ei2 = (u) => u * u, ei3 = (u) => u * u * u;
const eio = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const eio3 = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const hyp = Math.hypot;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function buildScript(X) {
  const { THREE } = X;
  const T = {}; // named key times
  const POI = (id) => { const p = X.W.pois ? X.W.pois.find((q) => q.id === id) : null; return p; };

  // ---------------------------------------------------------------------------------------------
  // cast
  X.actor("dill", "classic", "default", "og_glider");
  X.actor("pick", "pickle_trooper", "pickle_axe", "bus_glider");
  X.actor("sky", "raptor", "default", "umbrella");
  X.actor("neon", "drift", "rainbow", "og_glider");
  X.actor("knight", "black_knight", "reaper", "bus_glider");
  X.actor("volt", "omega", "default", "og_glider");
  const SQUAD = ["dill", "pick", "sky", "neon"];

  // ---------------------------------------------------------------------------------------------
  // colour grade keyframes (sun elevation / tint / sky / fog)
  const DEF = { el: 46, sun: 0xffefd2, sunI: 1, hemi: 1, hemiSky: 0x86b2ff, fog: 0xb3daff, mid: 0x5fa8f0, top: 0x2b6fdc, sunCol: 0xfff1cf, az: 0 };
  const KF = [
    { t: 0, el: 7, sun: 0xff9448, sunI: 1.05, hemi: 0.62, hemiSky: 0xffc9a6, fog: 0xffd2ad, mid: 0xffb887, top: 0x5575c0, sunCol: 0xffc487, az: 0.5 },
    { t: 5.5, el: 14, sun: 0xffb36a, sunI: 1.1, hemi: 0.7, hemiSky: 0xffd8c0, fog: 0xf7d3b8, mid: 0xcfc6e4, top: 0x4278d0, sunCol: 0xffd6a0, az: 0.3 },
    { t: 10, ...DEF, el: 38, sun: 0xfff0d4, az: 0.1 },
    { t: 30, ...DEF },
    { t: 44, ...DEF, el: 40 },
    { t: 46.5, el: 34, sun: 0xe7fff3, sunI: 0.85, hemi: 0.95, hemiSky: 0x9be8d6, fog: 0x7fd4c0, mid: 0x6fc0b0, top: 0x2d7d86, sunCol: 0xd8fff0, az: 0 },
    { t: 52, el: 30, sun: 0xdcf7e8, sunI: 0.9, hemi: 0.95, hemiSky: 0x9be8d6, fog: 0x86d6c2, mid: 0x76c4b4, top: 0x2d7d86, sunCol: 0xd8fff0, az: 0 },
    { t: 53.2, el: 22, sun: 0xffc27a, sunI: 1.25, hemi: 0.78, hemiSky: 0xffd6b8, fog: 0xf6d3b2, mid: 0xf3b98e, top: 0x4a72c8, sunCol: 0xffc888, az: 0.4 },
    { t: 63, el: 12, sun: 0xffa255, sunI: 1.2, hemi: 0.7, hemiSky: 0xffc9a6, fog: 0xf8c9a8, mid: 0xf0a982, top: 0x4467b8, sunCol: 0xffb877, az: 0.5 },
    { t: 99, el: 11, sun: 0xff9a50, sunI: 1.2, hemi: 0.68, hemiSky: 0xffc9a6, fog: 0xf8c3a0, mid: 0xee9f7a, top: 0x4467b8, sunCol: 0xffb070, az: 0.5 }
  ];
  const cA = new THREE.Color(), cB = new THREE.Color();
  const mixc = (a, b, k) => { cA.set(a); cB.set(b); return cA.lerp(cB, k).getHex(); };
  X.setGrade((t) => {
    let i = 0; while (i < KF.length - 2 && t >= KF[i + 1].t) i++;
    const a = KF[i], b = KF[i + 1], k = sm(a.t, b.t, t);
    const g = { el: lerp(a.el, b.el, k), sunI: lerp(a.sunI, b.sunI, k), hemi: lerp(a.hemi, b.hemi, k), az: lerp(a.az, b.az, k) };
    for (const key of ["sun", "hemiSky", "fog", "mid", "top", "sunCol"]) g[key] = mixc(a[key], b[key], k);
    return g;
  });

  // ---------------------------------------------------------------------------------------------
  // the Brine Blimp: a straight flight line across the island, 46 m/s, y = 330
  const BD = new THREE.Vector3(0.9, 0, 0.43).normalize();
  const BUS_Y = 330, BUS_V = 46, BUS_T0 = 9.5;
  const BUS_P0 = new THREE.Vector3(96, BUS_Y, 40);
  const busAt = (t) => ({ x: BUS_P0.x + BD.x * BUS_V * (t - BUS_T0), y: BUS_Y + Math.sin(t * 1.3) * 0.4, z: BUS_P0.z + BD.z * BUS_V * (t - BUS_T0), vx: BD.x, vz: BD.z, scale: t < bar(4) - 0.01 ? 4.4 : 1 });
  X.setBus(busAt);
  const side = new THREE.Vector3(BD.z, 0, -BD.x); // left of travel

  // ---------------------------------------------------------------------------------------------
  // layout (all derived from the live map)
  const PLAZA = { x: 250, z: 120 };
  X.fade((t) => (t < 0.9 ? 1 - sm(0, 0.9, t) : t > DURATION - 0.8 ? sm(DURATION - 0.8, DURATION - 0.05, t) : 0));
  X.S.barsFn = (t) => 56 + (1 - sm(0, 1.2, t)) * 70;

  // ============================================================================================
  // 1. DAWN SWEEP (0 - 7.5)
  X.shot(0, bar(4), "dawn", {
    pose(t, u) {
      const k = eio(u / bar(4));
      const p = mix3([660, 10, 250], [400, 70, 230], k);
      p[1] += Math.sin(k * Math.PI) * 6;
      const tilt = sm(0.62, 1, u / bar(4)); // last second: tilt up to the sky and the blimp
      const bb = busAt(7.4), hd = Math.hypot(bb.x - p[0], bb.z - p[2]);
      const aimUp = [p[0] + (bb.x - p[0]) / hd * 120, p[1] + 38, p[2] + (bb.z - p[2]) / hd * 120];
      const look = mix3([250, 40 + k * 14, 112], aimUp, eio(tilt));
      X.setCam(p[0], p[1], p[2], look[0], look[1], look[2], lerp(50, 58, k));
      X.hand(1);
    }
  });
  const tease = (t0, text, cls = "") => X.card({ t0, t1: t0 + 1.7, x: 640, y: 592, letters: true, anim: "fade", in: 0.2, out: 0.3, stagger: 0.04, html: `<div class="big ${cls}" style="font-size:88px">${text}</div>` });
  tease(1.0, "ONE ISLAND."); tease(2.95, "ONE STORM."); tease(4.9, "ONE LAST DILL.", "gold");
  cue(0.9, "riser", 1, { dur: 6.6 });
  cue(1.0, "boom", 0.6); cue(2.95, "boom", 0.7); cue(4.9, "boom", 0.85);
  cue(bar(3.5), "whoosh", 0.8);

  // ============================================================================================
  // 2. DROP IN (7.5 - 18.75)
  const LEAP = [9.5, 9.5 + BEAT / 2, 9.5 + BEAT, 9.5 + BEAT * 1.5];
  const FORM = [[0, 0], [4.2, -3], [-4.2, -3], [0, -6.5]]; // [left, back] formation offsets while diving
  const LAND = [[246, 127], [255, 122], [243, 116], [254, 132]];
  const OPEN_T = bar(8); // glider pop (15.0)
  const LAND_T = bar(10) + 0.32;
  const natural = (i, t) => {
    const s = t - LEAP[i];
    const b0 = busAt(LEAP[i]);
    const S0 = new THREE.Vector3(b0.x, b0.y - 1.15, b0.z).addScaledVector(side, 1.7).addScaledVector(BD, -0.6 + i * 0.35);
    const T = 0.9, fwd = BUS_V * T * (1 - Math.exp(-s / T));
    const tl = LAND_T - LEAP[i];
    const g0 = X.terrainH(LAND[i][0], LAND[i][1]);
    const w = sm(0.35, tl, s);
    const hx = S0.x + BD.x * fwd + (LAND[i][0] - S0.x - BD.x * BUS_V * T) * w;
    const hz = S0.z + BD.z * fwd + (LAND[i][1] - S0.z - BD.z * BUS_V * T) * w;
    const so = OPEN_T - LEAP[i], tv = 1.1;
    const fall = (ss) => 56 * (ss - tv * (1 - Math.exp(-ss / tv)));
    const yOpen = S0.y - fall(so + (LEAP[i] - LEAP[0])) - 6 + (i % 2) * 3;
    let y;
    const catchUp = (LEAP[i] - LEAP[0]) * sm(0.15, 1.9, s);
    if (s < so) y = S0.y - fall(s + catchUp) + (s < 0.5 ? Math.sin(s / 0.5 * Math.PI) * 0.7 : 0);
    else { const k = clamp((s - so) / (LAND_T - OPEN_T), 0, 1); y = lerp(yOpen, g0, eio(k) * 0.6 + k * 0.4); }
    return { x: hx, y, z: hz, s };
  };
  const diverState = (i, t) => {
    const s = t - LEAP[i];
    if (s < 0) return null;
    const n = natural(i, t);
    let { x: hx, y, z: hz } = n;
    if (i > 0) {
      const L = natural(0, t), f = sm(0.2, 2.0, s) * (1 - sm(OPEN_T - 0.2, OPEN_T + 1.8, t));
      const tx = L.x + side.x * FORM[i][0] + BD.x * FORM[i][1], tz = L.z + side.z * FORM[i][0] + BD.z * FORM[i][1];
      hx = lerp(hx, tx, f); hz = lerp(hz, tz, f);
    }
    const yaw = yawTo(BD.x, BD.z);
    const heading = s < 0.45 ? yaw : yawTo(LAND[i][0] - hx + 0.001, LAND[i][1] - hz);
    let st = "fall";
    if (s < 0.4) st = "ground"; else if (t >= OPEN_T) st = "glide";
    if (t >= LAND_T) st = "ground";
    return { x: hx, y, z: hz, yaw: s < 0.4 ? yaw : heading, state: st, s, onGround: t >= LAND_T };
  };
  const gliderPop = (t) => { const u = t - OPEN_T; return u < 0 ? 0 : u < 0.5 ? easeOutBack01(u / 0.5) : 1; };
  const easeOutBack01 = (x) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const placeDivers = (t, only) => {
    SQUAD.forEach((n, i) => {
      if (only && !only.includes(i)) return;
      const d = diverState(i, t); if (!d) return;
      if (d.state === "ground" && t < LAND_T) { X.put(n, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, state: "ground", onGround: false, vy: 4, vx: 0, vz: 0, speed: 0 }); return; }
      if (d.state === "ground") return; // landing handled by the loot shots
      const post = d.state === "glide" ? (rig) => { const g = gliderPop(t); rig.gliderMount.scale.setScalar(Math.max(0.05, g)); rig.gliderMount.rotation.z += Math.sin(t * 2 + i) * 0.1; } : null;
      X.put(n, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, state: d.state, post, vx: 0, vz: 0, speed: 0 });
    });
  };
  const center = (t, ids = [0, 1, 2, 3]) => { const c = new THREE.Vector3(); let n = 0; for (const i of ids) { const d = diverState(i, t); if (d) { c.x += d.x; c.y += d.y; c.z += d.z; n++; } } return n ? c.multiplyScalar(1 / n) : null; };

  // 2a. blimp hero, DILLY NITE logo slam (7.5 - 9.375)
  X.shot(bar(4), bar(5), "blimp", {
    pose(t, u) {
      const b = busAt(t);
      const k = u / BAR;
      const cx = b.x + side.x * 27 + BD.x * (11 - k * 8), cz = b.z + side.z * 27 + BD.z * (11 - k * 8);
      X.setCam(cx, b.y - 5.5 + k * 2, cz, b.x + BD.x * 0.5, b.y + 0.2, b.z + BD.z * 0.5, 46 - k * 5);
      X.hand(0.6); X.pulse(1.2);
    }
  });
  X.card({ t0: bar(4) + 0.05, t1: bar(4) + 1.75, x: 640, y: 392, letters: true, anim: "fade", in: 0.1, out: 0.3, stagger: 0.035, html: `<div class="big" style="font-size:176px">DILLY NITE</div>` });
  X.card({ t0: bar(4) + 0.45, t1: bar(4) + 1.75, x: 640, y: 500, anim: "rise", html: `<div class="sub">The build &amp; fight <b>battle royale</b></div>` });
  X.flash(bar(4), 0.9, 0.5); X.shake(bar(4), 1.2);
  cue(bar(4), "boom", 1.3); cue(bar(4), "hit", 1); cue(bar(4) - 0.4, "whoosh", 0.9);

  // 2b. squad leaps out (9.375 - 11.25)
  X.shot(bar(5), bar(6), "leap", {
    pose(t, u) {
      const b = busAt(t);
      const g = new THREE.Vector3(b.x, b.y - 1, b.z);
      const k = u / BAR;
      const dc = center(t);
      const cp = g.clone().addScaledVector(side, 11 - k * 1).addScaledVector(BD, 3.5 - k * 2);
      cp.y += -2.8;
      const tp = g.clone().addScaledVector(side, 3.8).addScaledVector(BD, -0.6 + k * 1.5);
      const f = sm(0.45, 1, k);
      const tx = lerp(tp.x, dc ? dc.x : tp.x, f), ty = lerp(tp.y - 3.2, dc ? dc.y : tp.y - 3.2, f), tz = lerp(tp.z, dc ? dc.z : tp.z, f);
      X.setCam(cp.x - f * (cp.x - tx) * 0.45, cp.y + (ty - cp.y) * f * 0.5, cp.z - f * (cp.z - tz) * 0.45, tx, ty, tz, 54);
      X.hand(1.2);
      placeDivers(t);
    }
  });
  LEAP.forEach((lt, i) => { cue(lt, "pop", 0.7); cue(lt + 0.05, "whoosh", 0.5); });

  // 2c. skydive chase (11.25 - 13.125) + DROP IN card
  X.shot(bar(6), bar(7), "dive-chase", {
    pose(t, u) {
      const c = center(t) || new THREE.Vector3();
      const k = u / BAR, a = -0.9 + k * 1.1;
      const R_ = 10;
      X.setCam(c.x + Math.cos(a) * R_ * 0.9, c.y + 2.8, c.z + Math.sin(a) * R_, c.x, c.y, c.z, 66 + k * 6);
      X.hand(1.5); X.pulse(1.5);
      placeDivers(t);
    },
    fx(t, u, pt) { SQUAD.forEach((n, i) => { const d = diverState(i, t); if (d && d.state === "fall") X.spawn("glide", { x: d.x, y: d.y + 0.5, z: d.z, vx: -BD.x * 30, vy: 60, vz: -BD.z * 30 }); }); }
  });
  X.card({ t0: bar(6) + 0.0, t1: bar(6) + 2.1, x: 340, y: 560, letters: true, anim: "fade", in: 0.1, out: 0.3, stagger: 0.04, html: `<div class="big gold" style="font-size:150px">DROP IN</div>` });
  X.card({ t0: bar(6) + 0.45, t1: bar(6) + 2.1, x: 340, y: 640, anim: "rise", html: `<div class="sub">Ride the <b>Brine Blimp</b> · pick your landing</div>` });
  X.flash(bar(6), 0.7, 0.4); X.shake(bar(6), 1.0); cue(bar(6), "hit", 0.9); cue(bar(6), "whoosh", 1); cue(bar(6) - 0.05, "boom", 0.9);

  // 2d. low angle, divers rush overhead (13.125 - 15.0)
  X.shot(bar(7), bar(8), "dive-low", {
    pose(t, u) {
      const k = u / BAR;
      const tc = center(t) || new THREE.Vector3();
      const a = 1.9 + k * 0.9;
      X.setCam(tc.x + Math.cos(a) * 10, tc.y - 2 + k * 1.5, tc.z + Math.sin(a) * 10, tc.x, tc.y - 0.5, tc.z, 70 - k * 8);
      X.hand(1.2); X.pulse(1.5);
      placeDivers(t);
    },
    fx(t) { SQUAD.forEach((n, i) => { const d = diverState(i, t); if (d && d.state === "fall") X.spawn("glide", { x: d.x, y: d.y + 0.5, z: d.z, vx: -BD.x * 30, vy: 60, vz: -BD.z * 30 }); }); }
  });
  cue(bar(7), "whoosh", 1);

  // 2e. gliders pop: wide pull-back (15.0 - 16.875)
  X.shot(bar(8), bar(9), "glide-wide", {
    pose(t, u) {
      const c = center(t) || new THREE.Vector3();
      const k = u / BAR;
      const ang = 0.9 + k * 0.5;
      const dist = 11 + k * 9;
      X.setCam(c.x + Math.cos(ang) * dist, c.y + 3 + k * 5, c.z + Math.sin(ang) * dist, c.x, c.y + 1, c.z, 58);
      X.hand(1.2); X.pulse(1.2);
      placeDivers(t);
    }
  });
  X.flash(OPEN_T, 0.55, 0.3); X.shake(OPEN_T, 1.4); cue(OPEN_T, "pop", 1.2); cue(OPEN_T, "hit", 1); cue(OPEN_T - 0.02, "whoosh", 0.9);
  SQUAD.forEach((n, i) => cue(OPEN_T + 0.05 + i * 0.05, "pop", 0.4));

  // 2f. glider close, island below (16.875 - 18.75)
  X.shot(bar(9), bar(10), "glide-close", {
    pose(t, u) {
      const d0 = diverState(0, t) || { x: 250, y: 60, z: 120 };
      const k = u / BAR;
      const a = 2.6 - k * 1.4;
      const cx = d0.x + Math.cos(a) * 9, cz = d0.z + Math.sin(a) * 9;
      X.setCam(cx, d0.y + 1.0 - k * 1.5, cz, d0.x, d0.y + 3.0, d0.z, 50);
      X.hand(1); placeDivers(t);
    }
  });
  SQUAD.forEach((n, i) => cue(LAND_T + i * 0.1, "land", 0.8));

  // ============================================================================================
  // (the rest of the film is appended below)
  buildRest(X, { THREE, placeDivers, T, busAt, BD, side, SQUAD, LAND, LAND_T, POI, PLAZA });
}

// placeholder until the remaining sections are scripted
function buildRest(X, C) {
  lootSection(X, C);
  buildSection(X, C);
  fightSection(X, C);
  finaleSection(X, C);
}

// =================================================================================================
const RCOL = ["#9ca3af", "#22c55e", "#3b82f6", "#a855f7", "#f59e0b"], RNAME = ["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"];
const V3 = (THREE, x, y, z) => new THREE.Vector3(x, y, z);

function lootSection(X, C) {
  const { THREE, SQUAD, LAND, LAND_T, placeDivers } = C;
  const CH = { x: 240, z: 146 };
  const chestY = () => X.terrainH(CH.x, CH.z);
  let chest = null;
  const tOpen = bar(11) + BEAT * 2;
  const LOOT = [
    { type: "weapon", id: "ar", rarity: 4, nm: "Assault Rifle" },
    { type: "weapon", id: "pump", rarity: 3, nm: "Pump Shotgun" },
    { type: "weapon", id: "bolt", rarity: 2, nm: "Bolt-Action Sniper" },
    { type: "weapon", id: "smg", rarity: 1, nm: "Submachine Gun" },
    { type: "heal", id: "mini", rarity: 0, nm: "Shield Sip" }
  ];
  const lootFinal = (i) => { const a = (i - 2) * 0.62; return [CH.x + Math.sin(a) * 2.9, CH.z - Math.cos(a) * 2.9]; };
  const live = [];
  X.ev(0.02, () => { chest = X.addChest(CH.x, CH.z, Math.PI); });
  X.ev(tOpen, () => {
    chest.opened = true; const y = chestY();
    X.spawn("chestOpen", { x: CH.x, y, z: CH.z });
    LOOT.forEach((l) => { const it = X.addItem({ type: l.type, id: l.id, rarity: l.rarity, x: CH.x, y: y + 0.8, z: CH.z }); live.push(it); });
  });
  // loot pops out on an arc (pure function of time)
  X.tick((t) => {
    if (!live.length) return;
    live.forEach((it, i) => {
      const u = clamp((t - tOpen - i * 0.05) / 0.62, 0, 1), f = lootFinal(i), y0 = chestY();
      it.x = lerp(CH.x, f[0], eo2(u)); it.z = lerp(CH.z, f[1], eo2(u));
      it.y = y0 + 0.15 + (1 - u) * 0.65 + Math.sin(u * Math.PI) * 2.2;
    });
  });
  const tPick = (i) => bar(12) + 0.62 + i * 0.3;
  [0, 1, 2, 3].forEach((i) => X.ev(tPick(i) + 0.45, () => {
    const it = live[i]; if (it) it.gone = true;
    const c = RCOL[LOOT[i].rarity], r = parseInt(c.slice(1, 3), 16) / 255, g = parseInt(c.slice(3, 5), 16) / 255, b = parseInt(c.slice(5, 7), 16) / 255;
    const f = lootFinal(i); X.spawn("pickup", { x: f[0], y: chestY() + 0.5, z: f[1], r, g, b });
  }));
  const heldWeapon = (i, t) => (t > tPick(i) + 0.45 ? LOOT[i].id : null);
  const dest = [[CH.x + 0.7, CH.z - 2.3], [CH.x + 3.8, CH.z - 3.4], [CH.x + 6.0, CH.z - 1.8], [CH.x + 3.0, CH.z - 6.0]];
  // squad state for 18.75 .. 24.4 (landing, sprint to the chest, loot, pick up)
  const squad3 = (t) => {
    const out = [];
    SQUAD.forEach((n, i) => {
      const tr0 = LAND_T + 0.3 + i * 0.07, tr1 = tOpen - 0.12 + i * 0.1;
      let x, z, yaw, run = false;
      const pickK = clamp((t - tPick(i)) / 0.45, 0, 1);
      if (t < tr0) { x = LAND[i][0]; z = LAND[i][1]; yaw = yawTo(dest[i][0] - x, dest[i][1] - z); }
      else if (t < tr1) { const k = (t - tr0) / (tr1 - tr0); x = lerp(LAND[i][0], dest[i][0], k); z = lerp(LAND[i][1], dest[i][1], k); yaw = yawTo(dest[i][0] - LAND[i][0], dest[i][1] - LAND[i][1]); run = true; }
      else { x = dest[i][0]; z = dest[i][1]; yaw = yawTo(CH.x - x, CH.z - z); }
      if (pickK > 0) { const f = lootFinal(i === 3 ? 3 : i); const k = eio(pickK); x = lerp(dest[i][0], f[0] + (i < 2 ? 0.6 : -0.3), k); z = lerp(dest[i][1], f[1] - 0.6, k); yaw = yawTo(f[0] - dest[i][0], f[1] - dest[i][1]); run = pickK < 1; }
      out.push({ n, i, x, z, yaw, run });
    });
    return out;
  };
  const putSquad3 = (t) => {
    squad3(t).forEach((s) => {
      const y = X.terrainH(s.x, s.z);
      if (t < LAND_T - 0.01) return; // still in the air (the glide shots place them)
      const crouch = s.i === 0 && t > tOpen - 0.5 && t < tOpen + 0.3;
      X.put(s.n, { x: s.x, y, z: s.z, yaw: s.yaw, state: "ground", onGround: true, sprint: s.run, crouch, landT: LAND_T, item: heldWeapon(s.i, t) });
    });
  };
  // landing puffs
  SQUAD.forEach((n, i) => X.ev(LAND_T + i * 0.04, () => X.spawn("land", { x: LAND[i][0], y: X.terrainH(LAND[i][0], LAND[i][1]), z: LAND[i][1], power: 1.4, surf: "concrete" })));
  X.ev(bar(10) - 0.3, () => {}); // keep ordering stable

  // L1 landing wide (18.75 - 20.625)
  X.shot(bar(10), bar(11), "land-wide", {
    pose(t, u) {
      const k = u / BAR;
      const c0 = LAND[0];
      X.setCam(c0[0] + 17 - k * 4, 23.9 + k * 0.6, c0[1] - 9 + k * 3, c0[0] - 1, 27 - k * 1.5, c0[1] + 6, 62 - k * 8);
      X.hand(0.8); X.pulse(1.0);
      if (t < LAND_T) { /* still gliding */ }
      placeDivers(t);
      putSquad3(t);
    }
  });
  X.card({ t0: bar(10) + 0.1, t1: bar(10) + 2.3, x: 900, y: 150, letters: true, anim: "fade", in: 0.1, out: 0.3, stagger: 0.045, html: `<div class="big gold" style="font-size:150px">LOOT UP</div>` });
  X.card({ t0: bar(10) + 0.55, t1: bar(10) + 2.3, x: 900, y: 235, anim: "rise", html: `<div class="sub">Chests · floor loot · <b>Golden Jars</b></div>` });
  X.flash(bar(10), 0.5, 0.3); X.shake(bar(10) + 0.3, 0.7); cue(bar(10), "hit", 0.9); cue(bar(10), "boom", 0.9);

  // L2 sprint to the chest (20.625 - 21.5625)
  X.shot(bar(11), bar(11) + BEAT * 2, "chest-run", {
    pose(t, u) {
      const d = squad3(t)[0], y = X.terrainH(d.x, d.z);
      const k = u / (BEAT * 2);
      X.setCam(CH.x + 4.2 - k * 1.2, y + 0.9, CH.z + 4.5 - k, d.x, y + 1.1, d.z, 62 - k * 6);
      X.hand(1.0); X.pulse(1.2); putSquad3(t);
    }
  });
  cue(bar(11), "whoosh", 0.8);

  // L3 chest crack (21.5625 - 22.5)
  X.shot(bar(11) + BEAT * 2, bar(12), "chest-crack", {
    pose(t, u) {
      const k = u / (BEAT * 2), y = chestY();
      const back = t > tOpen ? eo3(clamp((t - tOpen) / 0.5, 0, 1)) * 0.9 : 0;
      X.setCam(CH.x - 2.3 - back * 0.9, y + 1.15 - back * 0.2, CH.z - 3.6 - back * 1.3, CH.x, y + 0.55, CH.z, 46 + back * 6);
      X.hand(0.5); putSquad3(t);
    }
  });
  X.flash(tOpen, 0.75, 0.4, "#ffe9a8"); X.shake(tOpen, 1.1); cue(tOpen, "chime", 1.0); cue(tOpen, "hit", 0.8); cue(tOpen - 0.12, "thunk", 0.8);
  LOOT.forEach((l, i) => cue(tOpen + 0.35 + i * 0.12, "sparkle", 0.45 + l.rarity * 0.1, { n: i }));

  // L4 loot with rarity beams, labels pop in rapid succession, pick-ups (22.5 - 24.375)
  X.shot(bar(12), bar(13), "loot-beams", {
    pose(t, u) {
      const k = u / BAR, y = chestY();
      const a = -0.45 + k * 0.55;
      const r = 8.4 - k * 1.8;
      X.setCam(CH.x + Math.sin(a) * r, y + 0.85 + k * 0.3, CH.z - Math.cos(a) * r, CH.x, y + 1.0, CH.z - 3.1, 50 - k * 6);
      X.hand(0.6); putSquad3(t);
    }
  });
  LOOT.forEach((l, i) => {
    const f = lootFinal(i), t0 = bar(12) + 0.08 + i * 0.117;
    X.label(t0, tPick(Math.min(i, 3)) + 0.5 + (i === 4 ? 1 : 0), () => V3(THREE, f[0], chestY() + 1.9, f[1]), `<i style="color:${RCOL[l.rarity]}">${RNAME[l.rarity]}</i>${l.nm}`, "lower", { dy: -8 - (i % 2) * 44 });
    cue(t0, "chime", 0.55, { n: i });
  });
  [0, 1, 2, 3].forEach((i) => cue(tPick(i) + 0.45, "pop", 0.7));

  // L5 armed squad rolls out (24.375 - 26.25)
  const roll = (t) => {
    const u = t - bar(13);
    const dir = V3(THREE, -0.55, 0, -0.83).normalize(); // towards the camera
    const base = V3(THREE, 218, 0, 168);
    return SQUAD.map((n, i) => {
      const f = [[0, 0], [2.6, -1.8], [-2.6, -1.8], [0, -4.2]][i];
      const l = V3(THREE, -dir.z, 0, dir.x);
      const p = base.clone().addScaledVector(dir, u * 7.2 + f[1] * -1).addScaledVector(l, f[0]);
      return { n, i, x: p.x, z: p.z, yaw: yawTo(dir.x, dir.z) };
    });
  };
  X.shot(bar(13), bar(14), "roll-out", {
    pose(t, u) {
      const k = u / BAR, r = roll(t)[0], y = X.terrainH(r.x, r.z);
      X.setCam(r.x - 4.6 + k * 1.2, y + 0.5, r.z - 6.6 + k * 1.2, r.x, y + 1.15, r.z, 58 - k * 5);
      X.hand(1.0); X.pulse(1.0);
      roll(t).forEach((s) => X.put(s.n, { x: s.x, y: X.terrainH(s.x, s.z), z: s.z, yaw: s.yaw, state: "ground", onGround: true, sprint: true, item: LOOT[s.i].id }));
    }
  });
  cue(bar(13), "whoosh", 0.9);
}

function placeFallers(X, C, t) { /* gliders still in the air at the very start of the ground-level cut: handled by put() order in shots */ }

// =================================================================================================
// 4. BUILD FAST (26.25 - 33.75): harvest, rapid fort, wall edit, ramp rush
const SITE = { gx: 83, gz: 14 };       // fort cell (x = 332.., z = 56..)
function siteInfo(X) {
  const h = X.terrainH(340, 60);
  const gy = Math.floor((h + 0.65) / 3.6);
  return { gy, h, yRoof: (gy + 1) * 3.6 + 0.2 };
}
function buildSection(X, C) {
  const { THREE, SQUAD } = C;
  const gx0 = SITE.gx, gz0 = SITE.gz;
  let SI = null; const si = () => SI || (SI = siteInfo(X));
  const t14 = bar(14), t15 = bar(15), t16 = bar(16), t17 = bar(17);
  const MATS = { wall: "brick", floor: "metal", ramp: "wood" };
  const SIXT = BEAT / 4;

  // ---- B1: harvesting a tree (26.25 - 28.125)
  let tree = null; const treeP = () => tree || (tree = X.nearest(["crate"], 352, 54, 0, 140));
  const swingTs = [t14 + 0.3, t14 + 0.68, t14 + 1.06, t14 + 1.44];
  const swingT = (t) => { for (const ts of swingTs) { const u = t - ts; if (u >= 0 && u < 0.38) return 0.38 - u; } return 0; };
  swingTs.forEach((ts, i) => {
    X.ev(ts + 0.2, () => { const p = treeP(); X.spawn("harvest", { x: p.x + 0.4, y: p.y + 0.9, z: p.z, mat: "wood", crit: i === 3, ny: 0.5 }); X.hurtProp(p, 60); if (i === 3) X.fell(p); });
    cue(ts + 0.2, "swing", 0.9, { crit: i === 3 });
    X.hit(ts + 0.22, () => { const p = treeP(); return new THREE.Vector3(p.x, p.y + 1.7, p.z); }, "+" + (i === 3 ? 90 : 30), i === 3, -30);
  });
  X.shot(t14, t15, "harvest", {
    pose(t, u) {
      const p = treeP(), g = X.terrainH(p.x, p.z);
      const dp = new THREE.Vector3(p.x + 1.9, g, p.z + 0.5); // dill stands east of the tree facing it
      const yaw = yawTo(p.x - dp.x, p.z - dp.z);
      X.put("dill", { x: dp.x, y: g, z: dp.z, yaw, state: "ground", onGround: true, swingT: swingT(t), item: "pickaxe", vx: 0, vz: 0, speed: 0 });
      const k = u / BAR;
      const a = 1.35 + k * 0.4;
      X.setCam(p.x + Math.cos(a) * 5.2, g + 1.0 + k * 0.4, p.z + Math.sin(a) * 5.2, p.x + 0.8, g + 1.2, p.z + 0.3, 46 - k * 4);
      X.hand(0.6); X.pulse(0.8);
      // friend chopping the next tree in the background
    }
  });
  X.card({ t0: t14 + 0.05, t1: t14 + 2.0, x: 430, y: 120, letters: true, anim: "fade", in: 0.1, out: 0.3, stagger: 0.04, html: `<div class="big gold" style="font-size:130px">BUILD FAST</div>` });
  X.card({ t0: t14 + 0.5, t1: t14 + 2.0, x: 430, y: 200, anim: "rise", html: `<div class="sub">Harvest · <b>build</b> · edit</div>` });
  X.flash(t14, 0.5, 0.3); X.shake(t14, 0.8); cue(t14, "hit", 0.9); cue(t14, "boom", 0.9);

  // ---- B3: the build spree (28.125 - 30.0)
  const tilesN = [], pieces = [];
  const add = (piece, gx, gy, gz, rot) => pieces.push({ piece, gx, gy, gz, rot });
  const G = () => si().gy;
  // order of placement (walls, roof, ramp) -> filled lazily when events fire
  const plan = [
    ["wall", 0, 0, 0, 0], ["wall", 1, 0, 0, 0], ["wall", 2, 0, 0, 1], ["wall", 2, 0, 1, 1], ["wall", 1, 0, 2, 0], ["wall", 0, 0, 2, 0], ["wall", 0, 0, 1, 1],
    ["floor", 0, 1, 0, 0], ["floor", 1, 1, 0, 0], ["floor", 0, 1, 1, 0], ["floor", 1, 1, 1, 0], ["ramp", -1, 0, 0, 3]
  ];
  const placed = [];
  plan.forEach((pl, k) => {
    const tt = t15 + 0.06 + k * SIXT * 1.0;
    X.ev(tt, () => { const b = X.place(pl[0], gx0 + pl[1], G() + pl[2], gz0 + pl[3], pl[4], MATS[pl[0]]); placed[k] = b; });
    cue(tt, "thunk", 0.55 + (k % 3) * 0.1, { n: k });
  });
  const wallS = () => placed[5];          // the south wall we later edit into a doorway
  const placedCount = (t) => clamp(Math.floor((t - t15 - 0.06) / SIXT) + 1, 0, plan.length);
  const FC = () => new THREE.Vector3((gx0 + 1) * 4, X.terrainH((gx0 + 1) * 4, (gz0 + 1) * 4), (gz0 + 1) * 4);
  X.shot(t15, t16, "build-spree", {
    pose(t, u) {
      const f = FC(), n = placedCount(t);
      // dill turns to each piece as it appears
      const cur = plan[clamp(n - 1, 0, plan.length - 1)];
      const px = (gx0 + cur[1] + 0.5) * 4, pz = (gz0 + cur[3] + (cur[0] === "wall" && cur[4] === 0 ? 0 : 0.5)) * 4;
      X.put("dill", { x: f.x - 0.2, y: f.y, z: f.z - 0.1, yaw: yawTo(px - f.x, pz - f.z), state: "ground", onGround: true, buildMode: true, buildsPlaced: n, item: "build", vx: 0, vz: 0, speed: 0 });
      const k = u / BAR, a = 0.55 + k * 1.0;
      const r = 12.5 - k * 3;
      X.setCam(f.x + Math.cos(a) * r, f.y + 6.2 + k * 1.2, f.z + Math.sin(a) * r, f.x, f.y + 0.6, f.z, 58 - k * 6);
      X.hand(0.7); X.pulse(1.0);
    }
  });
  X.shake(t15 + 0.06 + 11 * SIXT, 0.9);

  // ---- B4: edit a doorway, a squadmate bursts through (30.0 - 31.875)
  const tEdit = t16 + 0.62;
  X.ev(tEdit, () => { X.edit(wallS()); X.spawn("buildPuff", { x: (gx0 + 0.5) * 4, y: si().gy * 3.6 + 1.2, z: (gz0 + 2) * 4, mat: "brick" }); });
  cue(tEdit - 0.1, "chime", 0.6, { n: 2 }); cue(tEdit, "thunk", 0.9); cue(tEdit, "pop", 0.7);
  X.shot(t16, t17, "edit-door", {
    pose(t, u) {
      const f = FC(), k = u / BAR;
      const doorX = (gx0 + 0.5) * 4, wallZ = (gz0 + 2) * 4, y = f.y;
      X.put("dill", { x: f.x + 1.6, y, z: f.z - 1.2, yaw: yawTo(doorX - (f.x + 1.6), wallZ - (f.z - 1.2)), state: "ground", onGround: true, buildMode: true, buildsPlaced: 12 + (t > tEdit ? 1 : 0), item: "build", vx: 0, vz: 0, speed: 0 });
      // sky sprints through the new doorway from the south
      const ts = tEdit + 0.28, kk = clamp((t - ts) / 0.95, 0, 1);
      if (t > ts - 0.4) { const z = lerp(wallZ + 12, wallZ - 5.2, kk); X.put("sky", { x: doorX, y, z, yaw: yawTo(0, -1), state: "ground", onGround: true, sprint: true, item: "smg" }); }
      // camera inside the fort, looking at the south wall
      const push = eio(clamp(k * 1.2, 0, 1));
      X.setCam(doorX + 2.9 - push * 1.0, y + 1.25, wallZ - 6.0 + push * 1.0, doorX, y + 1.35, wallZ, 56 - push * 6);
      X.hand(0.5);
    }
  });
  X.label(tEdit - 0.05, tEdit + 1.1, () => new THREE.Vector3((gx0 + 0.5) * 4, si().gy * 3.6 + 3.0, (gz0 + 2) * 4), `<i>EDIT</i>Doorway`, "lower", { dy: -10 });

  // ---- B5: ramp rush up to a sniper nest (31.875 - 33.75)
  const ramps = [0, 1, 2, 3, 4];
  const rampT = (j) => t17 + 0.02 + j * 0.2;
  ramps.forEach((j) => { X.ev(rampT(j), () => X.place("ramp", gx0 + 2 + j, G() + 1 + j, gz0, 3, "wood")); cue(rampT(j), "thunk", 0.6, { n: j }); });
  const platT = t17 + 0.02 + 5 * 0.2;
  [[7, 0], [8, 0], [7, 1], [8, 1]].forEach(([dx, dz], j) => { X.ev(platT + j * 0.06, () => X.place("floor", gx0 + dx, G() + 6, gz0 + dz, 0, "metal")); });
  const runX = (t, delay = 0) => 338 + 8.2 * (t - t17 - delay);
  const rampY = (x) => si().yRoof - 0.08 + clamp((x - 340) * 0.9, 0, 5 * 3.6);
  const climber = (name, delay, item) => {
    return (t) => {
      let x = runX(t, delay); if (x < 330) return;
      const topX = 361.5; const xx = Math.min(x, topX + 1.2 * 0);
      const y = rampY(xx) + (x > 360 ? 0.0 : 0);
      X.put(name, { x: xx, y, z: (gz0 + 0.5) * 4 + 0.4 + (name === "dill" ? 0 : (name === "pick" ? -0.7 : 0.8)), yaw: yawTo(1, 0), state: "ground", onGround: true, sprint: x < topX, item });
    };
  };
  const cl = [climber("dill", 0, "ar"), climber("pick", 0.42, "pump"), climber("sky", 0.84, "smg")];
  X.shot(t17, bar(18), "ramp-rush", {
    pose(t, u) {
      const k = u / BAR;
      cl.forEach((f) => f(t));
      const lead = new THREE.Vector3(Math.min(runX(t), 361.5), rampY(Math.min(runX(t), 361.5)), (gz0 + 0.5) * 4);
      // low side camera that cranes up with the climbers
      const side = lerp(-11, -7, k);
      X.setCam(lead.x - 6 + k * 3, lead.y - 3.6 + k * 4.5, lead.z + side, lead.x + 2, lead.y + 0.8, lead.z, 58);
      X.hand(0.8); X.pulse(1.2);
    }
  });
  cue(t17, "whoosh", 0.9);
  cue(bar(18) - BEAT, "riser", 0.9, { dur: BEAT, small: true });
}
