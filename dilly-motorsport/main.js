// Dilly Motorsport - game shell: menus, input (keyboard / gamepad / touch), loop, HUD + audio glue, window.DMS test API.
import * as THREE from "three";
import { clamp, lerp, fmtLap, ordinal } from "./util.js?v=20261211011758";
import { TRACK_DEFS, TRACK_IDS, trackDef, getTrack, mapPoints, posAt, sampleArr } from "./tracks.js?v=20261211011758";
import { DT, placeCar } from "./physics.js?v=20261211011758";
import { racingLine, speedProfile, makeDriverAI } from "./ai.js?v=20261211011758";
import { createRace, stepRace, raceState, requestPit, forcePit } from "./race.js?v=20261211011758";
import { createRenderer, loadTrack, syncCars, updateCamera, render, resize, setQuality, setStartLights, CAMERAS } from "./render.js?v=20261211011758";

const V = "20261211011758";
// INTEGRATION: cars.js / audio.js / hud.js are built in parallel; loaded when present, else built-in fallbacks.
const [carsMod, audioMod, hudMod] = await Promise.all([
  import(`./cars.js?v=${V}`).catch(() => null),
  import(`./audio.js?v=${V}`).catch(() => null),
  import(`./hud.js?v=${V}`).catch(() => null)
]);

const IS_TOUCH = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
document.body.classList.toggle("dms-touch", IS_TOUCH);
const LS_KEY = "dillion:dillymotorsport";
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------------------------
// settings + bindings (localStorage, guarded)
// ---------------------------------------------------------------------------------------------
const ACTIONS = [
  ["throttle", "Throttle", ["ArrowUp", "KeyW"]], ["brake", "Brake / reverse", ["ArrowDown", "KeyS"]],
  ["left", "Steer left", ["ArrowLeft", "KeyA"]], ["right", "Steer right", ["ArrowRight", "KeyD"]],
  ["shiftUp", "Shift up", ["KeyE"]], ["shiftDown", "Shift down", ["KeyQ"]], ["handbrake", "Handbrake", ["Space"]],
  ["boost", "Overtake boost", ["ShiftLeft", "KeyF"]], ["limiter", "Pit limiter", ["KeyL"]], ["pit", "Request pit stop", ["KeyP"]],
  ["camera", "Change camera", ["KeyC"]], ["pause", "Pause", ["Escape"]]
];
const DEFAULT_SETTINGS = {
  series: "formula", track: "dillvalley", session: "race", laps: null, field: null, difficulty: "pro", quality: IS_TOUCH ? "low" : "medium",
  camera: "chase", assists: { abs: true, tc: true, autoGear: true, stability: true, steerAssist: true, brakingLine: false, autoLimiter: true },
  fuelMult: 1, tyreMult: 1, damage: 1, name: "You", number: 7, livery: 0, muted: false, unit: "kmh"
};
let store = { settings: structuredClone(DEFAULT_SETTINGS), binds: {} };
try { const raw = localStorage.getItem(LS_KEY); if (raw) { const j = JSON.parse(raw); store.settings = Object.assign(structuredClone(DEFAULT_SETTINGS), j.settings || {}); store.settings.assists = Object.assign({}, DEFAULT_SETTINGS.assists, (j.settings || {}).assists || {}); store.binds = j.binds || {}; } } catch (e) { /* storage blocked */ }
const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ } };
const S = store.settings;
const bindsFor = (a) => store.binds[a] || ACTIONS.find((x) => x[0] === a)[2];

// ---------------------------------------------------------------------------------------------
// renderer + audio + hud
// ---------------------------------------------------------------------------------------------
const canvas = $("view");
const RR = createRenderer(canvas, { quality: S.quality, carsMod, preserve: !!window.DMS_PRESERVE });
RR.camMode = S.camera;
let audio = null;
if (audioMod && audioMod.createAudio) { try { audio = audioMod.createAudio(); } catch (e) { audio = null; } }
let hud = null;
if (hudMod && hudMod.createHud) { try { hud = hudMod.createHud($("hud")); hud.onContinue = () => showResultsMenu(); if (hud.setUnit) hud.setUnit(S.unit); } catch (e) { hud = null; } }
const fb = createFallbackHud($("hud"));
if (hud) fb.root.style.display = "none";

function onResize() { const w = innerWidth, h = innerHeight; resize(RR, w, h); if (hud && hud.setLayout) hud.setLayout(IS_TOUCH); }
addEventListener("resize", onResize);
onResize();

// ---------------------------------------------------------------------------------------------
// game state
// ---------------------------------------------------------------------------------------------
const G = { race: null, running: false, paused: false, acc: 0, last: performance.now(), scripted: null, ready: false, lastMsgN: 0, lineMesh: null, shownResults: false, hold: !!window.DMS_HOLD_RAF };
const keys = new Set();
const inputState = { steer: 0, throttle: 0, brake: 0 };

function startRace(cfg = {}) {
  const c = Object.assign({}, {
    series: S.series, track: S.track, session: S.session, laps: S.laps, field: S.field, difficulty: S.difficulty,
    playerName: S.name, playerNumber: S.number, playerLivery: S.livery, fuelMult: S.fuelMult, tyreMult: S.tyreMult, damageMult: S.damage,
    assists: Object.assign({}, S.assists)
  }, cfg);
  if (IS_TOUCH && !cfg.assists) c.assists.autoGear = true;
  const R = createRace(c);
  G.race = R; G.running = true; G.paused = false; G.acc = 0; G.shownResults = false; G.lastMsgN = 0;
  const T = R.T;
  loadTrack(RR, T, R.def);
  if (G.lineMesh) G.lineMesh = null;
  if (S.assists.brakingLine && R.player) G.lineMesh = makeBrakingLine(R);
  hideAll(); $("hud").style.display = "";
  if (hud) { try { hud.hide("results"); } catch (e) { /* */ } }
  $("touch").style.display = IS_TOUCH ? "" : "none";
  syncCars(RR, R.W.cars, 0);
  updateCamera(RR, R.player || R.cars[0], 0);
  G.ready = true;
  if (audio) { try { audio.start(); audio.mute(!!S.muted); } catch (e) { /* needs gesture */ } }
  return R;
}

// ---------------------------------------------------------------------------------------------
// input
// ---------------------------------------------------------------------------------------------
addEventListener("keydown", (e) => {
  if (rebinding) { e.preventDefault(); finishRebind(e.code); return; }
  if (e.repeat) { if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code);
  const is = (a) => bindsFor(a).includes(e.code);
  if (G.running) {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (is("pause")) togglePause();
    else if (is("camera")) cycleCamera();
    else if (is("shiftUp")) pressOnce.shiftUp = true;
    else if (is("shiftDown")) pressOnce.shiftDown = true;
    else if (is("limiter") && G.race && G.race.player) G.race.player.input.limiter = !G.race.player.input.limiter;
    else if (is("pit") && G.race && G.race.player) requestPit(G.race, !G.race.player.rd.pitRequest);
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
const pressOnce = { shiftUp: false, shiftDown: false };
const touch = { left: 0, right: 0, throttle: 0, brake: 0, boost: 0, steer: null };

function readInputs(car, dt) {
  const down = (a) => bindsFor(a).some((k) => keys.has(k));
  let thr = down("throttle") ? 1 : 0, brk = down("brake") ? 1 : 0;
  let steerT = (down("right") ? 1 : 0) - (down("left") ? 1 : 0);
  let analog = false, hb = down("handbrake") ? 1 : 0, boost = down("boost");
  // gamepad
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const ax = p.axes[0] || 0;
    if (Math.abs(ax) > 0.08) { steerT = Math.sign(ax) * Math.pow((Math.abs(ax) - 0.08) / 0.92, 1.4); analog = true; }
    const rt = p.buttons[7] ? p.buttons[7].value : 0, lt = p.buttons[6] ? p.buttons[6].value : 0;
    if (rt > 0.02) thr = Math.max(thr, rt);
    if (lt > 0.02) brk = Math.max(brk, lt);
    if (p.buttons[1] && p.buttons[1].pressed) hb = 1;
    if (p.buttons[0] && p.buttons[0].pressed) boost = true;
    const edge = (i, f) => { const b = p.buttons[i]; const was = G["pb" + i]; G["pb" + i] = b && b.pressed; if (b && b.pressed && !was) f(); };
    edge(5, () => (pressOnce.shiftUp = true)); edge(4, () => (pressOnce.shiftDown = true));
    edge(3, cycleCamera); edge(9, togglePause);
    edge(2, () => { if (G.race && G.race.player) requestPit(G.race, !G.race.player.rd.pitRequest); });
  }
  // touch
  if (IS_TOUCH) {
    if (touch.steer != null) { steerT = touch.steer; analog = true; } else if (touch.left || touch.right) steerT = touch.right - touch.left;
    thr = Math.max(thr, touch.throttle); brk = Math.max(brk, touch.brake);
    if (touch.boost) boost = true;
  }
  // keyboard steering filter: speed-sensitive rate, faster return to centre
  const v = car.speed;
  if (!analog) {
    const rate = (steerT === 0 || Math.sign(steerT) !== Math.sign(inputState.steer) ? 6.5 : 3.2) / (1 + v / 45);
    inputState.steer += clamp(steerT - inputState.steer, -rate * dt, rate * dt);
  } else inputState.steer = steerT;
  // pedals: keyboard ramps a touch so the TC/ABS have something to work with
  inputState.throttle += clamp(thr - inputState.throttle, -8 * dt, (analog ? 20 : 7) * dt);
  inputState.brake += clamp(brk - inputState.brake, -10 * dt, 9 * dt);
  const inp = car.input;
  inp.steer = inputState.steer; inp.throttle = inputState.throttle; inp.brake = inputState.brake; inp.handbrake = hb; inp.boost = boost;
  inp.shiftUp = pressOnce.shiftUp; inp.shiftDown = pressOnce.shiftDown; pressOnce.shiftUp = pressOnce.shiftDown = false;
  if (G.scripted) Object.assign(inp, G.scripted);
}

function cycleCamera() {
  const i = CAMERAS.indexOf(RR.camMode);
  RR.camMode = CAMERAS[(i + 1) % CAMERAS.length]; RR.camState.init = false;
  S.camera = RR.camMode; save();
  toast("Camera: " + RR.camMode);
}

// ---------------------------------------------------------------------------------------------
// loop
// ---------------------------------------------------------------------------------------------
function simStep() {
  const R = G.race;
  if (R.player && !R.cfg.playerAI && !R.player.ai) readInputs(R.player, DT);
  stepRace(R);
}
function frame(dt) {
  const R = G.race;
  if (!R) return;
  const focus = R.player && !R.player.hidden ? R.player : (R.order[0] || R.cars[0]);
  syncCars(RR, R.W.cars, dt);
  updateCamera(RR, focus, dt);
  setStartLights(RR, R.lights, R.phase !== "grid");
  if (G.lineMesh) updateBrakingLine(R, G.lineMesh);
  const st = raceState(R);
  // events -> audio / toasts
  for (const e of R.W.events) handleEvent(e, R);
  R.W.events.length = 0;
  if (R.messages.length) {
    const lastT = R.messages[R.messages.length - 1].t;
    if (lastT !== G.lastMsgN) { G.lastMsgN = lastT; const m = R.messages[R.messages.length - 1]; if (m.car == null || (R.player && m.car === R.player.id)) toast(m.text); }
  }
  if (hud) { try { hud.update(st, R.player, dt); } catch (e) { console.warn(e); hud = null; fb.root.style.display = ""; } }
  else fb.update(st, R.player);
  if (audio) { try { audio.setListener(focus, RR.camera); audio.update(R.W.cars.filter((c) => !c.hidden), dt, RR.camera); } catch (e) { /* audio optional */ } }
  render(RR);
  if (R.finished && !G.shownResults) { G.shownResults = true; setTimeout(() => showResults(R), 1200); }
}
function handleEvent(e, R) {
  if (!audio) return;
  const p = R.player;
  try {
    switch (e.type) {
      case "gearUp": case "gearDown": if (e.car === p) audio.event(e.type, {}); break;
      case "collision": { if (!p) break; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < 60) audio.event("collision", { intensity: clamp(e.impulse / 12, 0.1, 1) * (e.car === p || e.other === p ? 1 : 0.4) }); break; }
      case "kerb": if (e.car === p) audio.event("kerb", { intensity: clamp(e.speed / 50, 0.2, 1) }); break;
      case "countdown": audio.event("countdown", { n: e.lights }); break;
      case "flagGreen": audio.event("countdown", { go: true }); audio.event("flagGreen", {}); break;
      case "flagYellow": audio.event("flagYellow", {}); break;
      case "flagChequered": audio.event("flagChequered", {}); break;
      case "pitLimiter": audio.event("pitLimiter", { on: e.on }); break;
      default: break;
    }
  } catch (err) { /* ignore */ }
}
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - G.last) / 1000); G.last = now;
  if (window.DMS_HOLD_RAF || !G.race) return;
  if (G.running && !G.paused) {
    G.acc += dt;
    let n = 0;
    while (G.acc >= DT && n < 24) { simStep(); G.acc -= DT; n++; }
    if (n >= 24) G.acc = 0;
  }
  frame(dt);
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------------------------------------
// braking-line helper (assist): racing line ahead, coloured by required speed change
// ---------------------------------------------------------------------------------------------
function makeBrakingLine(R) {
  const N = 70;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(N * 2 * 3), 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(N * 2 * 3), 3));
  const idx = []; for (let k = 0; k < N - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.frustumCulled = false; m.renderOrder = 5;
  RR.scene.add(m);
  const p = R.player;
  m.userData = { N, line: racingLine(R.T, R.series), prof: speedProfile(R.T, R.series, 1, { gearFactor: p.gearFactor, powerMult: p.powerMult }) };
  return m;
}
const _pa = {};
function updateBrakingLine(R, m) {
  const p = R.player; if (!p) return;
  const { N, line, prof } = m.userData;
  const pos = m.geometry.attributes.position.array, col = m.geometry.attributes.color.array;
  const v = p.speed;
  for (let k = 0; k < N; k++) {
    const s = p.s + 6 + k * Math.max(2, v * 0.06);
    const lat = sampleArr(R.T, line.lat, s);
    const vt = sampleArr(R.T, prof.vb || prof.v, s);
    const d = s - p.s;
    // required decel to reach vt at s
    const need = (v * v - vt * vt) / (2 * Math.max(1, d));
    const c = need > 9 ? [1, 0.15, 0.1] : need > 3 ? [1, 0.8, 0.1] : [0.2, 0.95, 0.35];
    for (let j = 0; j < 2; j++) {
      const q = posAt(R.T, s, lat + (j ? 0.35 : -0.35), _pa);
      const o = (k * 2 + j) * 3;
      pos[o] = q.x; pos[o + 1] = q.y + 0.05; pos[o + 2] = q.z;
      col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2];
    }
  }
  m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.color.needsUpdate = true;
}

// ---------------------------------------------------------------------------------------------
// menus
// ---------------------------------------------------------------------------------------------
const SERIES = {
  formula: { name: "Formula Brine", tag: "Open-wheel · 8-speed paddles · standing starts · overtake boost", color: "#2f8f4e" },
  stock: { name: "Pickle Cup Stock Series", tag: "Heavy V8 stock cars · drafting packs · rolling starts · cautions", color: "#d8262e" }
};
function hideAll() { for (const id of ["menu", "pause", "results"]) $(id).classList.add("hidden"); }
function show(id) { hideAll(); $(id).classList.remove("hidden"); }
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

function drawMap(cv, id) {
  const T = getTrack(id);
  const pts = mapPoints(T, 10);
  const g = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const sc = Math.min((W - 20) / (x1 - x0), (H - 20) / (z1 - z0));
  const ox = (W - (x1 - x0) * sc) / 2, oz = (H - (z1 - z0) * sc) / 2;
  g.clearRect(0, 0, W, H);
  g.lineJoin = "round"; g.lineCap = "round";
  for (const [w, c] of [[9, "rgba(0,0,0,.45)"], [5, "#f4f7f2"]]) {
    g.strokeStyle = c; g.lineWidth = w; g.beginPath();
    pts.forEach(([x, z], k) => { const px = ox + (x1 - x) * sc, py = oz + (z - z0) * sc; if (k) g.lineTo(px, py); else g.moveTo(px, py); });
    g.closePath(); g.stroke();
  }
  const [sx, sz] = pts[0];
  g.fillStyle = "#e94f4f"; g.beginPath(); g.arc(ox + (x1 - sx) * sc, oz + (sz - z0) * sc, 5, 0, 7); g.fill();
}

function menuSeries() {
  show("menu");
  const m = $("menu"); m.innerHTML = "";
  m.appendChild(el("div", "brand", `<div class="logo">DILLY <b>MOTORSPORT</b></div><div class="sub">Pick your series</div>`));
  const row = el("div", "cards");
  for (const id of ["formula", "stock"]) {
    const c = el("button", "card series " + id, `<div class="stripe" style="background:${SERIES[id].color}"></div><h3>${SERIES[id].name}</h3><p>${SERIES[id].tag}</p>`);
    c.onclick = () => { S.series = id; save(); menuTrack(); };
    row.appendChild(c);
  }
  m.appendChild(row);
  const foot = el("div", "foot");
  const hub = el("a", "ghost", "← Back to Studio"); hub.href = "index.html";
  const ctl = el("button", "ghost", "Controls"); ctl.onclick = () => menuControls(menuSeries);
  foot.append(hub, ctl);
  m.appendChild(foot);
}

function menuTrack() {
  show("menu");
  const m = $("menu"); m.innerHTML = "";
  m.appendChild(el("div", "brand", `<div class="logo small">${SERIES[S.series].name}</div><div class="sub">Choose a circuit</div>`));
  const row = el("div", "cards tracks");
  // Pickle Cup races the banked ovals; Formula Brine races the road and street circuits
  for (const id of TRACK_IDS.filter((id) => (trackDef(id).kind === "oval") === (S.series === "stock"))) {
    const d = trackDef(id), T = getTrack(id);
    const c = el("button", "card track" + (S.track === id ? " sel" : ""));
    const cv = document.createElement("canvas"); cv.width = 220; cv.height = 130;
    c.appendChild(cv);
    c.appendChild(el("div", "tname", d.name));
    c.appendChild(el("div", "tinfo", `${(T.L / 1609.34).toFixed(2)} mi · ${d.kind === "oval" ? "Banked oval" : d.kind === "street" ? "Street · night" : "Road course"}`));
    drawMap(cv, id);
    c.onclick = () => { S.track = id; S.laps = null; S.field = null; save(); menuSettings(); };
    row.appendChild(c);
  }
  m.appendChild(row);
  const foot = el("div", "foot"); const b = el("button", "ghost", "Back"); b.onclick = menuSeries; foot.appendChild(b); m.appendChild(foot);
}

function menuSettings() {
  show("menu");
  const m = $("menu"); m.innerHTML = "";
  const d = trackDef(S.track);
  m.appendChild(el("div", "brand", `<div class="logo small">${d.name}</div><div class="sub">${SERIES[S.series].name} · race settings</div>`));
  const form = el("div", "form");
  const opt = (label, key, values, fmt = (v) => v, obj = S, after = null) => {
    const r = el("div", "frow", `<label>${label}</label>`);
    const box = el("div", "seg");
    for (const v of values) {
      const b = el("button", obj[key] === v ? "on" : "", fmt(v));
      b.onclick = () => { obj[key] = v; if (after) after(v); save(); menuSettings(); };
      box.appendChild(b);
    }
    r.appendChild(box); form.appendChild(r);
  };
  const defLaps = d.laps[S.series];
  if (S.laps == null) S.laps = defLaps;
  if (S.field == null) S.field = S.series === "formula" ? 20 : (d.kind === "oval" ? 30 : 24);
  opt("Session", "session", ["race", "quali", "practice"], (v) => ({ race: "Quick race", quali: "Single-lap quali", practice: "Practice" })[v]);
  if (S.session === "race") {
    opt("Laps", "laps", [...new Set([Math.max(1, Math.round(defLaps / 3)), Math.max(2, Math.round(defLaps / 2)), defLaps, defLaps * 2, defLaps * 4])].sort((a, b) => a - b));
    opt("Field", "field", S.series === "formula" ? [8, 12, 16, 20] : [10, 16, 24, 30]);
  }
  opt("Difficulty", "difficulty", ["rookie", "pro", "legend"], (v) => v[0].toUpperCase() + v.slice(1));
  // Team livery & car number picker
  const livs = carsMod && carsMod.LIVERIES && carsMod.LIVERIES[S.series];
  if (livs && livs.length) {
    const idx = ((S.livery | 0) % livs.length + livs.length) % livs.length;
    S.livery = idx;
    const liv = livs[idx];
    const r = el("div", "frow", "<label>Team &amp; #</label>");
    const box = el("div", "livery-pick");
    const prev = el("button", "key", "◀"); prev.onclick = () => { S.livery = (idx - 1 + livs.length) % livs.length; save(); menuSettings(); };
    const pill = el("div", "livery-pill", `<span class="livery-sw"><i style="background:${liv.colors[0]}"></i><i style="background:${liv.colors[1]}"></i></span><span>#${S.number} · ${liv.name}</span>`);
    const next = el("button", "key", "▶"); next.onclick = () => { S.livery = (idx + 1) % livs.length; save(); menuSettings(); };
    const nums = [7, 1, 24, 44, 77, 88];
    const nBtn = el("button", "key", "# " + S.number + " ↻");
    nBtn.title = "Cycle car number";
    nBtn.onclick = () => { const ni = nums.indexOf(S.number); S.number = nums[(ni + 1) % nums.length]; save(); menuSettings(); };
    box.append(prev, pill, next, nBtn);
    r.appendChild(box); form.appendChild(r);
  }
  opt("Fuel use", "fuelMult", [0, 1, 2, 4], (v) => v === 0 ? "Off" : v + "×");
  opt("Tyre wear", "tyreMult", [0, 1, 2, 4], (v) => v === 0 ? "Off" : v + "×");
  opt("Damage", "damage", [0.25, 1], (v) => v < 1 ? "Light" : "Full");
  const A = S.assists;
  const ass = el("div", "frow", "<label>Assists</label>");
  const box = el("div", "seg wrap");
  for (const [k, lab] of [["abs", "ABS"], ["tc", "Traction"], ["autoGear", "Auto gears"], ["stability", "Stability"], ["steerAssist", "Steer assist"], ["brakingLine", "Braking line"], ["autoLimiter", "Auto pit limiter"]]) {
    const b = el("button", A[k] ? "on" : "", lab); b.onclick = () => { A[k] = !A[k]; save(); menuSettings(); }; box.appendChild(b);
  }
  ass.appendChild(box); form.appendChild(ass);
  opt("Units", "unit", ["kmh", "mph"], (v) => v === "mph" ? "MPH" : "KM/H", S, (v) => { if (hud && hud.setUnit) hud.setUnit(v); try { localStorage.setItem("dms-unit", v); } catch (e) { /* ignore */ } });
  opt("Graphics", "quality", ["low", "medium", "high"], (v) => v[0].toUpperCase() + v.slice(1));
  m.appendChild(form);
  const foot = el("div", "foot");
  const back = el("button", "ghost", "Back"); back.onclick = menuTrack;
  const go = el("button", "go", "GO RACING");
  go.onclick = () => { if (RR.quality !== S.quality) setQuality(RR, S.quality); startRace(); };
  foot.append(back, go); m.appendChild(foot);
}

let rebinding = null;
function menuControls(back) {
  show("menu");
  const m = $("menu"); m.innerHTML = "";
  m.appendChild(el("div", "brand", `<div class="logo small">Controls</div><div class="sub">Click a key to rebind · gamepad: RT/LT pedals, stick steer, RB/LB shift, A boost, Y camera, X pit</div>`));
  const list = el("div", "form binds");
  for (const [a, lab] of ACTIONS) {
    const r = el("div", "frow", `<label>${lab}</label>`);
    const b = el("button", "key", bindsFor(a).join(" / "));
    b.onclick = () => { rebinding = { a, b, back }; b.textContent = "press a key..."; };
    r.appendChild(b); list.appendChild(r);
  }
  m.appendChild(list);
  const foot = el("div", "foot");
  const reset = el("button", "ghost", "Reset defaults"); reset.onclick = () => { store.binds = {}; save(); menuControls(back); };
  const b = el("button", "go", "Done"); b.onclick = back;
  foot.append(reset, b); m.appendChild(foot);
}
function finishRebind(code) {
  const { a, back } = rebinding; rebinding = null;
  if (code !== "Escape") { store.binds[a] = [code]; save(); }
  menuControls(back);
}

function togglePause() {
  if (!G.race) return;
  if (G.paused) { G.paused = false; hideAll(); return; }
  G.paused = true;
  show("pause");
  const p = $("pause"); p.innerHTML = "";
  p.appendChild(el("div", "brand", `<div class="logo small">Paused</div><div class="sub">${G.race.def.name}</div>`));
  const col = el("div", "col");
  const add = (t, f, cls = "") => { const b = el("button", cls, t); b.onclick = f; col.appendChild(b); };
  add("Resume", togglePause, "go");
  add("Restart", () => { startRace(); });
  add("Camera: " + RR.camMode, () => { cycleCamera(); togglePause(); togglePause(); });
  add("Graphics: " + S.quality, () => { const qs = ["low", "medium", "high"]; S.quality = qs[(qs.indexOf(S.quality) + 1) % 3]; save(); setQuality(RR, S.quality); togglePause(); togglePause(); });
  add(S.muted ? "Sound: off" : "Sound: on", () => { S.muted = !S.muted; save(); if (audio) audio.mute(S.muted); togglePause(); togglePause(); });
  if (G.race.session === "practice") add("End session", () => { G.race.finished = true; showResults(G.race); });
  add("Quit to menu", quitToMenu, "ghost");
  p.appendChild(col);
}
function quitToMenu() { G.running = false; G.paused = false; G.race = null; $("hud").style.display = "none"; $("touch").style.display = "none"; menuSeries(); }

function showResults(R) {
  const res = R.results || null;
  if (hud && res && res.rows && R.session === "race") {
    try {
      hud.show("results", res.rows.map((r) => ({ id: r.id, driverName: r.driverName, number: r.number, gapS: r.timeS != null && res.rows[0].timeS != null ? r.timeS - res.rows[0].timeS : null, bestLapS: r.bestLapS, retired: r.retired, isPlayer: r.isPlayer, lapsDown: res.rows[0].laps - r.laps, gap: r.gap })));
      return;
    } catch (e) { /* fall back */ }
  }
  showResultsMenu();
}
function showResultsMenu() {
  const R = G.race; if (!R) return menuSeries();
  G.paused = true;
  show("results");
  const box = $("results"); box.innerHTML = "";
  const res = R.results || { rows: [] };
  const title = R.session === "quali" ? "Qualifying" : R.session === "practice" ? "Practice" : "Race result";
  box.appendChild(el("div", "brand", `<div class="logo small">${title}</div><div class="sub">${R.def.name} · ${SERIES[R.series].name}${res.playerPos ? " · you finished " + ordinal(res.playerPos) : ""}</div>`));
  const tbl = el("table", "res");
  let h = "<tr><th>Pos</th><th>#</th><th>Driver</th><th>" + (R.session === "quali" ? "Lap" : "Gap") + "</th><th>Best</th></tr>";
  if (R.session === "quali") for (const r of res.rows.slice(0, 30)) h += `<tr class="${r.isPlayer ? "me" : ""}"><td>${r.pos}</td><td>${r.number}</td><td>${r.driverName}</td><td>${r.lapS ? fmtLap(r.lapS) : "no time"}</td><td>${r.gapS ? "+" + r.gapS.toFixed(3) : ""}</td></tr>`;
  else if (R.session === "practice") { const p = R.player; h += `<tr class="me"><td>1</td><td>${p.number}</td><td>${p.driverName}</td><td>${p.rd.laps} laps</td><td>${p.rd.bestLap ? fmtLap(p.rd.bestLap) : "-"}</td></tr>`; }
  else for (const r of res.rows) h += `<tr class="${r.isPlayer ? "me" : ""}"><td>${r.pos}</td><td>${r.number}</td><td>${r.driverName}${r.penaltyS ? ` <span class="pen">+${r.penaltyS}s</span>` : ""}</td><td>${r.gap}</td><td>${r.bestLapS ? fmtLap(r.bestLapS) : "-"}</td></tr>`;
  tbl.innerHTML = h; box.appendChild(el("div", "scroll")).appendChild(tbl);
  const foot = el("div", "foot");
  const again = el("button", "ghost", "Race again"); again.onclick = () => startRace();
  if (R.session === "quali" && res.playerPos) { const g = el("button", "ghost", `Race from P${res.playerPos}`); g.onclick = () => { S.session = "race"; save(); startRace({ session: "race", startPos: res.playerPos }); }; foot.appendChild(g); }
  const menu = el("button", "go", "Menu"); menu.onclick = quitToMenu;
  foot.append(again, menu); box.appendChild(foot);
}

let toastT = null;
function toast(t) {
  // the broadcast HUD has its own toast stack placed clear of its flag banner
  if (hud && hud.toast && G.race) { try { hud.toast(t); return; } catch (e) { /* fall back */ } }
  const e = $("toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove("on"), 2600); }

// ---------------------------------------------------------------------------------------------
// fallback HUD (when hud.js is missing)
// ---------------------------------------------------------------------------------------------
function createFallbackHud(root) {
  const r = el("div", "fbhud");
  r.innerHTML = `<div class="tl"><div class="pos"></div><div class="lap"></div><div class="flag"></div></div>
  <div class="tr"><canvas width="180" height="180"></canvas></div>
  <div class="br"><div class="spd"></div><div class="gear"></div><div class="times"></div></div>
  <div class="tower"></div><div class="lights"></div>`;
  root.appendChild(r);
  const q = (s) => r.querySelector(s);
  const mapC = q("canvas"), mg = mapC.getContext("2d");
  let mapKey = null, bounds = null;
  return {
    root: r,
    update(st, p) {
      q(".pos").textContent = st.session === "race" ? `P${st.position}/${st.fieldSize}` : st.session.toUpperCase();
      q(".lap").textContent = st.totalLaps ? `Lap ${st.lap}/${st.totalLaps}` : `Lap ${st.lap}`;
      const fl = q(".flag"); fl.textContent = st.flag === "none" ? "" : st.flag.toUpperCase() + (st.caution ? " · " + st.caution.reason : ""); fl.className = "flag " + st.flag;
      q(".spd").textContent = Math.round(st.speedKmh) + " km/h";
      q(".gear").textContent = st.gear === -1 ? "R" : st.gear === 0 ? "N" : st.gear;
      q(".times").innerHTML = `${fmtLap(st.lapTimeS)}<br><small>best ${st.bestLapS ? fmtLap(st.bestLapS) : "--"}${st.deltaS != null ? ` (${st.deltaS > 0 ? "+" : ""}${st.deltaS.toFixed(2)})` : ""}</small>`;
      q(".lights").textContent = st.phase === "grid" ? "●".repeat(st.lights) + "○".repeat(5 - st.lights) : "";
      q(".tower").innerHTML = st.standings.slice(0, 10).map((s, k) => `<div class="${s.isPlayer ? "me" : ""}">${k + 1}. #${s.number} ${s.driverName.split(" ").pop()} <span>${k === 0 ? "" : s.lapsDown ? "+" + s.lapsDown + "L" : "+" + (s.gapS || 0).toFixed(1)}</span></div>`).join("");
      const tm = st.trackMap;
      if (mapKey !== st.track) {
        mapKey = st.track; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const [x, z] of tm.points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        bounds = { x0, x1, z0, z1, sc: Math.min(160 / (x1 - x0), 160 / (z1 - z0)) };
      }
      const b = bounds, P = (x, z) => [10 + (b.x1 - x) * b.sc, 10 + (z - b.z0) * b.sc];
      mg.clearRect(0, 0, 180, 180); mg.strokeStyle = "rgba(255,255,255,.8)"; mg.lineWidth = 3; mg.beginPath();
      tm.points.forEach(([x, z], k) => { const [px, py] = P(x, z); if (k) mg.lineTo(px, py); else mg.moveTo(px, py); }); mg.closePath(); mg.stroke();
      for (const c of tm.cars) { const [px, py] = P(c.x, c.z); mg.fillStyle = c.isPlayer ? "#ffd400" : c.isPace ? "#ff8c00" : "#e94f4f"; mg.beginPath(); mg.arc(px, py, c.isPlayer ? 4.5 : 3, 0, 7); mg.fill(); }
      void p;
    }
  };
}

// ---------------------------------------------------------------------------------------------
// touch controls
// ---------------------------------------------------------------------------------------------
function setupTouch() {
  const t = $("touch");
  const bind = (sel, on, off) => {
    const e = t.querySelector(sel); if (!e) return;
    e.addEventListener("pointerdown", (ev) => { ev.preventDefault(); e.setPointerCapture(ev.pointerId); on(ev, e); e.classList.add("on"); });
    const end = (ev) => { off(ev, e); e.classList.remove("on"); };
    e.addEventListener("pointerup", end); e.addEventListener("pointercancel", end);
    e.addEventListener("pointermove", (ev) => { if (e.classList.contains("on") && e.dataset.wheel) on(ev, e); });
  };
  bind(".tl", () => (touch.left = 1), () => (touch.left = 0));
  bind(".tr", () => (touch.right = 1), () => (touch.right = 0));
  bind(".gas", () => (touch.throttle = 1), () => (touch.throttle = 0));
  bind(".brk", () => (touch.brake = 1), () => (touch.brake = 0));
  bind(".tboost", () => (touch.boost = 1), () => (touch.boost = 0));
  t.querySelector(".tcam").onclick = cycleCamera;
  t.querySelector(".tpause").onclick = togglePause;
}
setupTouch();

// ---------------------------------------------------------------------------------------------
// window.DMS test API
// ---------------------------------------------------------------------------------------------
window.DMS = {
  get ready() { return G.ready; },
  start(cfg = {}) { const R = startRace(cfg); return { track: R.T.id, series: R.series, cars: R.cars.length }; },
  state() { return G.race ? raceState(G.race) : null; },
  get race() { return G.race; },
  player() { const p = G.race && G.race.player; return p ? { x: p.x, y: p.y, z: p.z, s: p.s, lat: p.lat, speed: p.speed, kph: p.speed * 3.6, gear: p.gear, rpm: p.rpm, yaw: p.yaw, damage: p.damage, laps: p.rd.laps, pos: p.rd.pos, onTrack: p.q.onTrack, inPitLane: p.inPitLane, pitState: p.rd.pitState } : null; },
  advance(sec = 1) { if (!G.race) return null; const n = Math.round(sec / DT); for (let k = 0; k < n; k++) simStep(); frame(sec); return this.player(); },
  step(n = 1) { if (!G.race) return null; for (let k = 0; k < n; k++) simStep(); return this.player(); },
  frame(dt = 1 / 60) { frame(dt); },
  teleport(s, lat = 0, v = 0) { const p = G.race && G.race.player; if (!p) return; placeCar(p, G.race.T, s, lat, v); p.rd.lastS = p.s; RR.camState.init = false; },
  setInput(inp) { G.scripted = inp ? Object.assign({}, inp) : null; },
  camera(mode) { if (CAMERAS.includes(mode)) { RR.camMode = mode; RR.camState.init = false; } return RR.camMode; },
  setPlayerAI(on) { const R = G.race; if (!R || !R.player) return; R.cfg.playerAI = !!on; if (on && !R.player.ai) makeDriverAI(R.player, R.T, { difficulty: "pro", skill: 0.8 }); },
  pit(on = true) { const R = G.race; if (!R) return; if (R.cfg.playerAI && on) forcePit(R, R.player); else requestPit(R, on); },
  pause(on) { if (!!on !== G.paused) togglePause(); },
  menu(name) { ({ series: menuSeries, track: menuTrack, settings: menuSettings, controls: () => menuControls(menuSeries), results: showResultsMenu })[name || "series"](); },
  quality(q) { S.quality = q; setQuality(RR, q); },
  stats() { const i = RR.renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: (i.programs || []).length, camera: RR.camMode, quality: S.quality }; },
  modules: { cars: !!carsMod, audio: !!audioMod, hud: !!hudMod },
  tracks: TRACK_IDS.slice(), defs: TRACK_DEFS
};

$("boot").classList.add("hidden");
menuSeries();
void lerp;
