// DILLY NITE - official trailer runtime.
// A fully scripted, deterministic in-engine sequence (no sim / bot AI): every actor is driven directly through
// CharacterRig poses, builds / chests / props come from world.js, everything visual from render.js (read-only).
// The picture is a pure function of time: seek(t) resets the world and fast-forwards in 1/30 s steps.
//   window.DNT = { ready, duration, t, seek(t), frame(dt), play(), pause(), replay(), mute(), renderAudio() }
import * as THREE from "three";
import { buildWorld, terrainH, groundAt, placeBuild, damageBuild, editBuildWall, computeBuildSlot } from "./world.js?v=20261211011758";
import { R, createRenderer, buildIslandScene, updateStormMesh, updateEnvironment, syncWorldProps, syncBuildMeshes, spawnFX, renderFrame, resize } from "./render.js?v=20261211011758";
import { CharacterRig, makeBattleBusMesh, updateBattleBusMesh, loadGunModels } from "./actors.js?v=20261211011758";
import { DURATION, BAR, BEAT, SFX, cue } from "./trailer-timeline.js?v=20261211011758";
import { buildScript } from "./trailer-shots.js?v=20261211011758";
import { Score } from "./trailer-music.js?v=20261211011758";

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const QUALITY = qs.get("q") === "low" ? "low" : "high";
const REC = qs.has("rec");
if (REC) document.body.classList.add("rec");
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------------------------------------
// stage: render.js sizes itself from window.innerWidth/Height, so it is given the fixed 1280x720 film frame
const realW = Object.getOwnPropertyDescriptor(window, "innerWidth"), realH = Object.getOwnPropertyDescriptor(window, "innerHeight");
const rw = () => (realW && realW.get ? realW.get.call(window) : 1280), rh = () => (realH && realH.get ? realH.get.call(window) : 720);
Object.defineProperty(window, "innerWidth", { configurable: true, get: () => 1280 });
Object.defineProperty(window, "innerHeight", { configurable: true, get: () => 720 });
function fitStage() {
  const sc = REC ? 1 : Math.min(rw() / 1280, rh() / 720);
  $("stage").style.transform = `scale(${sc})`;
}
fitStage();
addEventListener("resize", fitStage);
document.addEventListener("fullscreenchange", () => setTimeout(fitStage, 60));

const DNT = (window.DNT = { ready: false, duration: DURATION, t: 0, quality: QUALITY, sfx: SFX });
const setBoot = (f, msg) => { const b = document.querySelector("#bootbar > div"); if (b) b.style.width = Math.round(f * 100) + "%"; if (msg) $("playBig").textContent = msg; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const fatal = (m) => { const f = $("fatal"); f.textContent = m; f.style.display = "flex"; };

// ---------------------------------------------------------------------------------------------
// deterministic randomness (particles / blinking use Math.random inside render.js / actors.js)
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let rng = mulberry32(1234);
const realRandom = Math.random;

// ---------------------------------------------------------------------------------------------
let W, cam, M, bus;
const S = { t: 0, evi: 0, shots: [], events: [], cards: [], hits: [], flashes: [], shakes: [], beams: [], actors: {}, ticks: [], busFn: null, grade: null, stormFn: null, hand: 0, pulse: 0, bars: 56, fadeFn: null, undo: [] };
const projV = new THREE.Vector3();
const _mv = new THREE.Vector3();

const X = {
  THREE, R, S, clamp,
  get W() { return W; }, get cam() { return cam; }, get M() { return M; },
  terrainH: (x, z) => terrainH(W, x, z),
  groundAt: (x, z, py) => groundAt(W, x, z, py),
  spawn: (kind, o) => spawnFX(kind, o),
  cue,
  // ---- actors
  actor(name, skin, pickaxe = "default", glider = "og_glider") { S.actors[name] = { name, skin, pickaxe, glider, rig: null, vis: false, p: null, prev: null, item: null, had: false }; },
  put(name, o) {
    const a = S.actors[name]; if (!a) throw new Error("no actor " + name);
    a.vis = true; a.p = Object.assign({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, state: "ground", onGround: true }, o); a.item = o.item || null;
  },
  muzzle(name, out = new THREE.Vector3()) { const a = S.actors[name]; a.rig.muzzleWorld(out); return out; },
  chest(name, local) { const a = S.actors[name]; const v = new THREE.Vector3(local[0], local[1], local[2]); a.rig.root.updateMatrixWorld(true); return a.rig.root.localToWorld(v); },
  rig: (name) => S.actors[name].rig,
  // ---- camera / look
  setCam(px, py, pz, tx, ty, tz, fov = 50, roll = 0) { S.cam = [px, py, pz, tx, ty, tz, fov, roll]; },
  setBus(fn) { S.busFn = fn; },
  setGrade(fn) { S.grade = fn; },
  setStorm(fn) { S.stormFn = fn; },
  hand(a) { S.hand = a; }, pulse(a) { S.pulse = a; },
  shake(t, amp = 1) { S.shakes.push({ t, amp }); },
  flash(t, amp = 1, dur = 0.35, color = "#fff") { S.flashes.push({ t, amp, dur, color }); },
  project(v) { projV.copy(v).project(cam); return [(projV.x * 0.5 + 0.5) * 1280, (-projV.y * 0.5 + 0.5) * 720, projV.z]; },
  // ---- timeline
  shot(a, b, name, def) { S.shots.push(Object.assign({ a, b, name }, def)); },
  ev(t, fn) { S.events.push({ t, fn }); },
  card(def) { S.cards.push(def); return def; },
  hit(t, getPos, text, crit, dx = 0) { S.hits.push({ t, getPos, text, crit, dx, el: null }); },
  label(t0, t1, getPos, html, cls = "lower", o = {}) { S.hits.push(Object.assign({ t: t0, life: t1 - t0, getPos, html, cls, static: true, follow: true, el: null }, o)); },
  fade(fn) { S.fadeFn = fn; },
  tick(fn) { S.ticks.push(fn); },
  // ---- world edits (all undone by reset())
  place(piece, gx, gy, gz, rot = 0, mat = "wood") {
    const p = { x: (gx + 0.5) * 4, y: gy * 3.6, z: (gz + 0.5) * 4, yaw: 0, pitch: 0, mat, id: 9999 };
    if (piece === "wall") {
      if (rot % 2 === 0) { p.z = gz * 4 + 2.4; p.x = (gx + 0.5) * 4; } else { p.x = gx * 4; p.z = gz * 4 + 2.8 + 2; }
      rot = rot % 2;
    } else if (piece === "ramp") p.z += 3.0;
    else p.z += 2.8;
    const b = placeBuild(W, p, piece, rot);
    return b;
  },
  edit(b) { editBuildWall(W, b); },
  kill(b) { if (b) damageBuild(W, b, 1e9); },
  killAll() { for (const b of Array.from(W.builds.values())) damageBuild(W, b, 1e9); },
  addChest(x, z, yaw = 0) { const c = { x, y: terrainH(W, x, z), z, yaw, opened: false, mine: true, id: "t" + W.chests.length }; W.chests.push(c); return c; },
  openChest(c) { c.opened = true; },
  addItem(it) { M.items.push(it); return it; },
  addRocket(r) { M.rockets.push(r); return r; },
  fell(prop) { prop.destroyed = true; S.undo.push(() => { prop.destroyed = false; prop.hp = 300; }); },
  hurtProp(prop, d) { prop.hp -= d; },
  nearest(kind, x, z, minR = 0, maxR = 80) {
    let best = null, bd = 1e9;
    for (const p of W.props) { if (p.destroyed || !(Array.isArray(kind) ? kind.includes(p.kind) : p.kind === kind)) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < minR || d > maxR) continue; if (d < bd) { bd = d; best = p; } }
    return best;
  }
};

// ---------------------------------------------------------------------------------------------
// overlay DOM driven from time (deterministic, seekable)
const easeOutBack = (u) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); };
const easeOut3 = (u) => 1 - Math.pow(1 - u, 3);
const easeIn2 = (u) => u * u;
function cardEl(c) {
  if (c.el) return c.el;
  const el = document.createElement("div");
  el.style.left = (c.x != null ? c.x : 640) + "px"; el.style.top = (c.y != null ? c.y : 360) + "px";
  el.style.display = "none";
  el.innerHTML = c.letters ? c.html.replace(/<span class="L">(.*?)<\/span>/g, "$&") : c.html;
  if (c.letters) {
    // wrap each character of .big text in a span for staggered pops
    const host = el.querySelector(c.letters === true ? ".big" : c.letters) || el;
    const txt = host.textContent; host.innerHTML = "";
    c.nl = 0;
    for (const ch of txt) { const s = document.createElement("span"); s.className = "ch"; s.style.display = "inline-block"; s.style.willChange = "transform, opacity"; s.textContent = ch === " " ? " " : ch; host.appendChild(s); c.nl++; }
  }
  $("cards").appendChild(el); c.el = el; return el;
}
function updateCards(t) {
  for (const c of S.cards) {
    const el = cardEl(c), u = t - c.t0, dur = c.t1 - c.t0;
    if (u < 0 || u > dur) { if (el.style.display !== "none") el.style.display = "none"; continue; }
    el.style.display = "block";
    const inD = c.in || 0.4, outD = c.out || 0.3;
    const kin = clamp(u / inD, 0, 1), kout = clamp((dur - u) / outD, 0, 1);
    const style = c.anim || "slam";
    let sc = 1, op = 1, tx = 0, ty = 0, rot = c.rot || 0;
    if (style === "slam") { sc = 1 + (1 - easeOutBack(kin)) * 1.9; op = clamp(kin * 3, 0, 1); rot += (1 - easeOut3(kin)) * -5; sc *= 1 + 0.03 * (u / dur); }
    else if (style === "rise") { ty = (1 - easeOut3(kin)) * 40; op = kin; sc = 1 + 0.02 * (u / dur); }
    else if (style === "slide") { tx = (1 - easeOut3(kin)) * (c.from || -300); op = clamp(kin * 2, 0, 1); }
    else if (style === "pop") { sc = easeOutBack(kin); op = clamp(kin * 4, 0, 1); }
    else if (style === "fade") { op = kin; }
    if (kout < 1) { const e = easeIn2(1 - kout); if (c.exit === "up") { ty -= e * 60; op *= 1 - e; } else if (c.exit === "right") { tx += e * 500; op *= 1 - e; } else if (c.exit === "zoom") { sc *= 1 + e * 0.5; op *= 1 - e; } else { op *= kout; } }
    el.style.opacity = op.toFixed(3);
    el.style.transform = `translate(-50%,-50%) translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
    if (c.nl) {
      const kids = el.querySelector(c.letters === true ? ".big" : c.letters).children;
      for (let i = 0; i < kids.length; i++) {
        const k = clamp((u - i * (c.stagger || 0.045)) / 0.28, 0, 1), s = easeOutBack(k);
        kids[i].style.transform = `translateY(${((1 - easeOut3(k)) * -70).toFixed(1)}px) scale(${s.toFixed(3)})`;
        kids[i].style.opacity = clamp(k * 3, 0, 1).toFixed(2);
      }
      el.style.opacity = (kout < 1 ? kout : 1).toFixed(3);
      el.style.transform = `translate(-50%,-50%) translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`;
    }
  }
}
function updateHits(t) {
  const host = $("fx");
  for (const h of S.hits) {
    const u = t - h.t, life = h.life || (h.crit ? 0.9 : 0.75);
    if (u < 0 || u > life) { if (h.el && h.el.style.display !== "none") h.el.style.display = "none"; continue; }
    if (!h.el) { h.el = document.createElement("div"); h.el.className = h.cls || ("hit" + (h.crit ? " crit" : "")); if (h.html) h.el.innerHTML = h.html; else h.el.textContent = h.text; h.el.style.position = "absolute"; host.appendChild(h.el); }
    const p = h.pos || (h.pos = h.getPos().clone());
    const pp = h.follow ? h.getPos() : p;
    const sp = X.project(pp);
    if (sp[2] > 1 || sp[2] < -1) { h.el.style.display = "none"; continue; }
    const k = u / life;
    if (h.static) {
      const kin = clamp(u / 0.18, 0, 1), kout = clamp((life - u) / 0.25, 0, 1), sc = easeOutBack(kin);
      h.el.style.display = "block"; h.el.style.opacity = Math.min(clamp(kin * 3, 0, 1), kout).toFixed(2);
      h.el.style.left = (sp[0] + (h.dx || 0)).toFixed(1) + "px"; h.el.style.top = (sp[1] + (h.dy || 0)).toFixed(1) + "px";
      h.el.style.transform = `translate(-50%,-50%) scale(${sc.toFixed(3)})`;
      continue;
    }
    const rise = easeOut3(k) * 56, sc = (k < 0.12 ? 0.5 + k / 0.12 * 0.9 : 1.4 - 0.4 * clamp((k - 0.12) / 0.2, 0, 1)) * (h.crit ? 1.1 : 1);
    h.el.style.display = "block"; h.el.style.opacity = (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1).toFixed(2);
    h.el.style.left = (sp[0] + (h.dx || 0)).toFixed(1) + "px"; h.el.style.top = (sp[1] - rise).toFixed(1) + "px";
    h.el.style.transform = `translate(-50%,-50%) scale(${sc.toFixed(3)}) rotate(${(h.crit ? -6 : 3)}deg)`;
  }
}
function updateScreen(t) {
  let fl = 0, col = "#fff";
  for (const f of S.flashes) { const u = t - f.t; if (u >= 0 && u < f.dur) { const v = f.amp * Math.pow(1 - u / f.dur, 2); if (v > fl) { fl = v; col = f.color; } } }
  const fe = $("flash"); fe.style.opacity = fl.toFixed(3); fe.style.background = col;
  const fa = S.fadeFn ? S.fadeFn(t) : 0; $("fade").style.opacity = fa.toFixed(3);
  const b = S.barsFn ? S.barsFn(t) : 56; document.querySelectorAll("#bars .bar").forEach((e) => { e.style.height = b.toFixed(1) + "px"; });
}

// ---------------------------------------------------------------------------------------------
// world state reset + the per-frame step
function resetWorld() {
  rng = mulberry32(1234); Math.random = rng;
  for (const u of S.undo.splice(0)) u();
  for (const c of W.chests) { if (c.mine) continue; }
  for (let i = W.chests.length - 1; i >= 0; i--) if (W.chests[i].mine) W.chests.splice(i, 1);
  for (const c of W.chests) c.opened = false;
  for (const b of Array.from(W.builds.values())) damageBuild(W, b, 1e9);
  M.items.length = 0; M.rockets.length = 0;
  for (const a of Object.values(S.actors)) { a.had = false; a.vis = false; if (a.rig) { a.rig.root.visible = false; a.rig._first = true; a.rig._deadT = 0; a.rig._emoteTime = 0; a.rig._lastEmote = null; a.rig._runPhase = 0; a.rig._dive = 0; } }
  S.t = 0; S.evi = 0; S.shakes.length = 0;
  for (const h of S.hits) h.pos = null;
  // flush stale particles / build bookkeeping from before the reset (fixed 1/30 s steps keep it deterministic)
  cam.position.set(0, 400, 900); cam.lookAt(0, 0, 0);
  for (let i = 0; i < 36; i++) { updateEnvironment(1 / 30, cam.position); syncWorldProps(M, 1 / 30); syncBuildMeshes(W, 1 / 30); }
  R.time = 0; R.stormK = 0;
}

const _fwd = new THREE.Vector3();
function step(dt, render) {
  const pt = S.t, t = (S.t += dt);
  DNT.t = t;
  for (const a of Object.values(S.actors)) a.vis = false;
  S.hand = 0; S.pulse = 0;
  // ---- pick the active shot (last one that started) and run its pose phase
  let shot = null;
  for (const s of S.shots) if (t >= s.a && t < s.b) shot = s;
  if (!shot) shot = S.shots[S.shots.length - 1];
  S.cam = null;
  shot.pose(t, t - shot.a, dt);
  if (shot.layer) shot.layer(t, t - shot.a);
  // ---- camera
  if (S.dbg) S.cam = S.dbg;
  const c = S.cam || [0, 300, 600, 0, 0, 0, 50, 0];
  let amp = 0;
  for (const s of S.shakes) { const u = t - s.t; if (u >= 0 && u < 0.8) amp += s.amp * Math.exp(-u * 7); }
  const hh = S.hand;
  cam.position.set(c[0] + Math.sin(t * 1.3) * 0.12 * hh, c[1] + Math.sin(t * 1.7 + 1) * 0.1 * hh, c[2] + Math.cos(t * 1.1) * 0.12 * hh);
  cam.lookAt(c[3], c[4], c[5]);
  cam.rotateZ((c[7] || 0) + Math.sin(t * 0.9) * 0.004 * hh + Math.sin(t * 71) * 0.006 * amp);
  cam.rotateX(Math.sin(t * 63 + 1) * 0.008 * amp + Math.sin(t * 0.7) * 0.003 * hh);
  cam.rotateY(Math.cos(t * 57) * 0.008 * amp);
  const kick = Math.exp(-((t % BEAT) / BEAT) * 5.5);
  cam.fov = c[6] + S.pulse * kick;
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  // ---- actors
  for (const a of Object.values(S.actors)) {
    if (!a.rig) continue;
    if (!a.vis) { a.rig.root.visible = false; a.had = false; continue; }
    const p = a.p;
    if (!a.had) { a.rig._first = true; a.prev = { x: p.x, y: p.y, z: p.z }; a.had = true; }
    const idt = Math.max(dt, 1e-4);
    if (p.vx === undefined) p.vx = (p.x - a.prev.x) / idt;
    if (p.vz === undefined) p.vz = (p.z - a.prev.z) / idt;
    if (p.vy === undefined) p.vy = (p.y - a.prev.y) / idt;
    if (p.speed === undefined) p.speed = Math.hypot(p.vx, p.vz);
    a.prev.x = p.x; a.prev.y = p.y; a.prev.z = p.z;
    a.rig.update(p, a.item ? (typeof a.item === "string" ? { type: a.item === "build" ? "build" : a.item === "pickaxe" ? "pickaxe" : "weapon", id: a.item } : a.item) : null, dt, t);
    if (p.post) p.post(a.rig);
    if (p.hide) a.rig.root.visible = false;
  }
  // ---- blimp
  if (S.busFn) { const b = S.busFn(t); bus.visible = !!b; if (b) { updateBattleBusMesh(bus, { x: b.x, y: b.y, z: b.z, vx: b.vx, vz: b.vz, active: true }, dt); bus.scale.setScalar(b.scale || 1); } }
  // ---- events + continuous fx (after poses so muzzles / feet are current)
  while (S.evi < S.events.length && S.events[S.evi].t <= t) { const e = S.events[S.evi++]; if (e.t > pt || S.evi === 1 || true) e.fn(t); }
  if (shot.fx) shot.fx(t, t - shot.a, pt);
  for (const fn of S.ticks) fn(t, dt, pt);
  for (const s of S.shots) if (s.always && t >= s.always[0] && t < s.always[1] && s !== shot && s.fx) s.fx(t, t - s.a, pt);
  // ---- environment
  const st = S.stormFn ? S.stormFn(t) : { cx: 0, cz: 0, r: 6000, k: 0 };
  updateStormMesh(st, cam.position, dt);
  R.stormK = st.k != null ? st.k : 0;
  if (S.grade) applyGrade(S.grade(t));
  updateEnvironment(dt, cam.position);
  syncWorldProps(M, dt);
  syncBuildMeshes(W, dt);
  if (render) {
    updateCards(t); updateHits(t); updateScreen(t);
    renderFrame();
  }
}

// ---- colour grade: sun elevation / tint, fog, sky --------------------------------------------------
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
let skyU = null, baseSun = null;
function applyGrade(g) {
  if (!g) return;
  if (!baseSun) baseSun = { top: R.sky.material.uniforms.top.value.clone(), mid: R.sky.material.uniforms.mid.value.clone(), fog: R.fogCol.clone(), sun: R.sun.color.clone(), sunI: R.sunI, hemiI: R.hemiI, hemiSky: R.hemi.color.clone(), az: Math.atan2(R.sunDir.x, R.sunDir.z) };
  const u = R.sky.material.uniforms;
  const el = g.el * Math.PI / 180, az = baseSun.az + (g.az || 0);
  R.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
  u.sunDir.value.copy(R.sunDir);
  R.sun.color.set(g.sun || 0xffefd2); R.sunI = baseSun.sunI * (g.sunI != null ? g.sunI : 1); R.hemiI = baseSun.hemiI * (g.hemi != null ? g.hemi : 1);
  if (g.hemiSky != null) R.hemi.color.set(g.hemiSky); else R.hemi.color.copy(baseSun.hemiSky);
  R.fogCol.copy(baseSun.fog); if (g.fog != null) R.fogCol.set(g.fog);
  u.mid.value.copy(baseSun.mid); if (g.mid != null) u.mid.value.set(g.mid);
  u.top.value.copy(baseSun.top); if (g.top != null) u.top.value.set(g.top);
  if (g.sunCol != null) u.sunCol.value.set(g.sunCol);
}

// ---------------------------------------------------------------------------------------------
// public API
DNT.frame = (dt = 1 / 30) => { step(dt, true); return S.t; };
DNT.seek = (t) => {
  resetWorld();
  const n = Math.round(t * 30);
  for (let i = 0; i < n - 1; i++) step(1 / 30, false);
  if (n > 0) step(1 / 30, true); else step(0.0001, true);
  return S.t;
};
DNT.cam = (...a) => { X.setCam(...a); };
DNT.X = X;
DNT.dbg = (a) => { S.dbg = a || null; };

// ---------------------------------------------------------------------------------------------
// playback (interactive page)
const P = { ctx: null, master: null, playing: false, started: false, muted: false, t0: 0, last: 0, wall: 0, score: null };
function ensureAudio() {
  if (P.ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  P.ctx = new AC(); P.master = P.ctx.createGain(); P.master.gain.value = P.muted ? 0 : 1; P.master.connect(P.ctx.destination);
}
function startAt(t) {
  stopAudio();
  seekSilent(t);
  ensureAudio();
  if (P.ctx) {
    if (P.ctx.state === "suspended") P.ctx.resume();
    P.bus = P.ctx.createGain(); P.bus.connect(P.master);
    const when = P.ctx.currentTime + 0.08;
    P.score = Score.schedule(P.ctx, P.bus, when, t, { sfx: SFX });
    P.t0 = when - t;
  } else P.t0 = performance.now() / 1000 + 0.08 - t;
  P.playing = true; P.started = true; P.last = t;
  updateButtons();
}
function seekSilent(t) { DNT.seek(t); }
function stopAudio() { if (P.score) { P.score.stop(); P.score = null; } if (P.bus) { try { P.bus.disconnect(); } catch (e) { /* */ } P.bus = null; } }
const nowT = () => (P.ctx ? P.ctx.currentTime - P.t0 : performance.now() / 1000 - P.t0);
function tick() {
  requestAnimationFrame(tick);
  if (!DNT.ready || !P.playing) return;
  let t = nowT();
  if (t < P.last) return;
  if (t >= DURATION + 0.4) { P.playing = false; P.ended = true; updateButtons(); return; }
  let dt = t - P.last;
  while (dt > 0.12) { step(1 / 30, false); dt -= 1 / 30; } // catch up after a hitch, then render
  step(Math.max(dt, 1 / 240), true); P.last = t;
  $("prog").firstElementChild.style.width = (clamp(t / DURATION, 0, 1) * 100).toFixed(2) + "%";
  const f = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  $("time").textContent = f(Math.max(0, t)) + " / " + f(DURATION);
}
function updateButtons() {
  $("bPlay").textContent = P.playing ? "Pause" : "Play";
  $("bReplay").disabled = !DNT.ready; $("bPlay").disabled = !DNT.ready;
  $("bMute").textContent = P.muted ? "Unmute" : "Mute";
}
DNT.play = () => { if (P.ended || !P.started) startAt(P.ended ? 0 : P.last || 0); else if (!P.playing) { if (P.ctx) P.ctx.resume(); P.t0 = (P.ctx ? P.ctx.currentTime : performance.now() / 1000) - P.last; P.playing = true; } $("start").classList.add("gone"); P.ended = false; updateButtons(); };
DNT.pause = () => { if (!P.playing) return; P.playing = false; if (P.ctx) P.ctx.suspend(); updateButtons(); };
DNT.replay = () => { P.ended = false; $("start").classList.add("gone"); startAt(0); };
DNT.mute = (m) => { P.muted = m == null ? !P.muted : !!m; if (P.master) P.master.gain.value = P.muted ? 0 : 1; updateButtons(); };
// offline render of the exact same score (+ sfx cues) for the video file; returns 16-bit stereo WAV as base64
DNT.renderAudio = async (sr = 44100) => {
  const len = Math.ceil((DURATION + 1.2) * sr);
  const ctx = new OfflineAudioContext(2, len, sr);
  const out = ctx.createGain(); out.gain.value = 1; out.connect(ctx.destination);
  Score.schedule(ctx, out, 0, 0, { sfx: SFX });
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0), Rr = buf.getChannelData(1), n = buf.length;
  const ab = new ArrayBuffer(44 + n * 4), dv = new DataView(ab);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, "RIFF"); dv.setUint32(4, 36 + n * 4, true); ws(8, "WAVE"); ws(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); ws(36, "data"); dv.setUint32(40, n * 4, true);
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(Rr[i]));
  const g = peak > 0.98 ? 0.98 / peak : 1;
  for (let i = 0; i < n; i++) { dv.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i] * g)) * 32767, true); dv.setInt16(46 + i * 4, Math.max(-1, Math.min(1, Rr[i] * g)) * 32767, true); }
  const u8 = new Uint8Array(ab); let s = ""; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return { b64: btoa(s), peak, seconds: n / sr };
};

// ---------------------------------------------------------------------------------------------
async function boot() {
  try { createRenderer($("c"), QUALITY); } catch (e) { console.error(e); fatal("WebGL is not available in this browser."); return; }
  removeEventListener("resize", resize);
  cam = R.camera;
  setBoot(0.08, "Surveying…"); await nextFrame();
  W = buildWorld();
  setBoot(0.35, "Building…"); await nextFrame();
  buildIslandScene(W);
  setBoot(0.65, "Polishing pickles…"); await nextFrame();
  try { await loadGunModels(); } catch (e) { console.warn("gun models", e); }
  M = { W, items: [], supplyDrops: [], rockets: [], llamas: W.llamas, players: [], storm: null };
  bus = makeBattleBusMesh(); bus.visible = false; R.scene.add(bus);
  resize();
  // script (declares actors, shots, events, cards, sfx cues)
  buildScript(X);
  S.shots.sort((a, b) => a.a - b.a); S.events.sort((a, b) => a.t - b.t);
  setBoot(0.8, "Casting…"); await nextFrame();
  for (const a of Object.values(S.actors)) { a.rig = new CharacterRig(a.skin, a.pickaxe, a.glider); R.scene.add(a.rig.root); a.rig.root.visible = false; }
  try { await document.fonts.load('40px "Lilita One"'); await document.fonts.load('800 30px "Barlow Condensed"'); } catch (e) { /* font fallback */ }
  setBoot(1, "Play Trailer");
  SFX.sort((a, b) => a.t - b.t);
  DNT.ready = true;
  DNT.seek(0);
  $("playBig").disabled = false; updateButtons();
}
$("playBig").onclick = () => DNT.replay();
$("bPlay").onclick = () => { if (P.playing) DNT.pause(); else DNT.play(); };
$("bReplay").onclick = () => DNT.replay();
$("bMute").onclick = () => DNT.mute();
$("bFull").onclick = () => { const el = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); };
$("prog").onclick = (e) => { if (!DNT.ready) return; const r = $("prog").getBoundingClientRect(); const t = clamp((e.clientX - r.left) / r.width, 0, 0.98) * DURATION; $("start").classList.add("gone"); startAt(t); };
let hideT = 0;
addEventListener("mousemove", () => { $("ui").classList.remove("hide"); clearTimeout(hideT); hideT = setTimeout(() => { if (P.playing) $("ui").classList.add("hide"); }, 2500); });
addEventListener("keydown", (e) => { if (e.code === "Space" && DNT.ready) { e.preventDefault(); if (!P.started || P.ended) DNT.replay(); else if (P.playing) DNT.pause(); else DNT.play(); } if (e.key === "m") DNT.mute(); if (e.key === "f") $("bFull").onclick(); });
tick();
boot().catch((e) => { console.error(e); fatal("Trailer failed to load: " + (e && e.message)); });
