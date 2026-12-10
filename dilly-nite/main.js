// DILLY NITE - entry point: game loop, input (keyboard / mouse / gamepad / touch), cameras, lobby scene,
// character + Brine Blimp sync, event wiring (render FX / audio / HUD) and the window.DN test API.
import * as THREE from "three";
import { buildWorld, terrainH, groundAt, raycastWorld, surfaceAt, computeBuildSlot, poiAt } from "./world.js?v=20261210164520";
import * as Sim from "./sim.js?v=20261210164520";
import { initBots, updateBots } from "./bots.js?v=20261210164520";
import {
  R, createRenderer, setQuality, buildIslandScene, updateStormMesh, updateEnvironment, syncWorldProps,
  syncBuildMeshes, setBuildGhost, spawnFX, renderFrame
} from "./render.js?v=20261210164520";
import { CharacterRig, makeBattleBusMesh, updateBattleBusMesh, loadGunModels } from "./actors.js?v=20261210164520";
import * as HUD from "./hud.js?v=20261210164520";
import * as AUD from "./audio.js?v=20261210164520";
import {
  WEAPONS, HEALS, MATS, MAT_LIST, SKINS, PICKAXES, GLIDERS, EMOTES, LOADOUT_DEFAULT, POIS, BUILD_PIECES, GRID_H
} from "./data.js?v=20261210164520";
import { clamp, lerp, wrapA, fmtTime } from "./util.js?v=20261210164520";

const $ = (id) => document.getElementById(id);
const DT = Sim.DT;
const params = new URLSearchParams(location.search);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------------------------------------------------------------------------------------------
// settings + career (localStorage `dillion:dillynite`, always wrapped in try/catch)
const STORE = "dillion:dillynite";
const IS_TOUCH = params.get("touch") === "1" || (typeof window !== "undefined" && (("ontouchstart" in window) || (navigator.maxTouchPoints | 0) > 0) && params.get("touch") !== "0");
const S = {
  sens: 1, fov: 76, inv: 0, master: 0.8, sfx: 0.9, music: 0.55, quality: IS_TOUCH ? "low" : "high", mode: "solo",
  wins: 0, kills: 0, matches: 0, bestPlace: 0, loadout: { ...LOADOUT_DEFAULT }
};
try {
  const s = JSON.parse(localStorage.getItem(STORE) || "null");
  if (s && typeof s === "object") {
    const ld = s.loadout || {};
    Object.assign(S, s);
    S.loadout = {
      skin: SKINS.some((x) => x.id === ld.skin) ? ld.skin : LOADOUT_DEFAULT.skin,
      pickaxe: PICKAXES.some((x) => x.id === ld.pickaxe) ? ld.pickaxe : LOADOUT_DEFAULT.pickaxe,
      glider: GLIDERS.some((x) => x.id === ld.glider) ? ld.glider : LOADOUT_DEFAULT.glider,
      emote: EMOTES.some((x) => x.id === ld.emote) ? ld.emote : LOADOUT_DEFAULT.emote
    };
  }
} catch (e) { /* storage blocked */ }
if (params.get("q") === "low" || params.get("q") === "high") S.quality = params.get("q");
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* ignore */ } };
const hasWin = () => (S.wins | 0) >= 1;
function sanitizeLoadout(ld) {
  const gl = GLIDERS.find((g) => g.id === ld.glider);
  if (gl && gl.requiresWin && !hasWin()) ld.glider = LOADOUT_DEFAULT.glider;
  return ld;
}
sanitizeLoadout(S.loadout);

// ---------------------------------------------------------------------------------------------
const G = {
  mode: "boot", W: null, M: null, lobbyM: null, me: null,
  rigs: new Map(), busMesh: null, lobby: null, hold: false,
  yaw: 0, pitch: -0.2, keys: Object.create(null), mouse: { l: false, r: false },
  paused: false, mapOpen: false, ping: null, locked: false, touch: IS_TOUCH,
  E: { jump: false, reload: false, interact: false, thank: false, edit: false, matNext: false, rot: false, drop: false, slot: -1, build: null, emote: null, mat: null, fire: false },
  pad: { mx: 0, mz: 0, fire: false, ads: false, sprint: false, crouch: false, lx: 0, ly: 0, prev: [], on: false },
  tch: { mx: 0, mz: 0, fire: false, ads: false, sprint: false, stickId: null, lookId: null, lx: 0, ly: 0, adsToggle: false },
  test: null, acc: 0, snap: false, frameN: 0, last: 0, camPos: new THREE.Vector3(),
  camFov: 76, hurt: 0, slideFxT: 0, endTimer: -1, resultShown: false, won: false,
  specId: 0, fps: 60, fpsAcc: 0, fpsN: 0, miniT: 0, curQuality: S.quality, draft: null, prevInside: false, wasBus: false,
  statTimer: 0,
  // ---- feel layer (camera springs, recoil, shake, hit-stop) - see updateCamera / feelEvents
  cam: null, trauma: 0, hitStop: 0, aimFix: null, aimT: { x: 0, y: 0, z: 0, on: false, kind: null, dist: 0 },
  rec: null, punch: null,
  harvest: { prop: -1, t: -9, combo: 0 }, step: { acc: 0 }, mapT: 0, interT: 0, inter: null, hudT: 0,
  prof: { on: false, n: 0, sim: 0, cam: 0, actors: 0, hud: 0, mini: 0, gl: 0, total: 0, max: 0, sims: 0 }
};
window.DN_G = G;
window.DN_R = R;

let W = null;

// ---------------------------------------------------------------------------------------------
// boot
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
function fatal(msg) { const f = $("fatal"); if (f) { f.textContent = msg; f.classList.remove("hidden"); } const b = $("boot"); if (b) b.classList.add("hidden"); }

async function boot() {
  const bar = $("bootBar"), tip = $("bootTip");
  try { createRenderer($("c"), S.quality); } catch (e) { console.error(e); fatal("WebGL is not available in this browser, so DILLY NITE can't load."); return; }
  G.hold = !!window.DN_HOLD_RAF;
  try {
    tip.textContent = "Surveying the island…"; bar.style.width = "8%"; await nextFrame();
    W = G.W = buildWorld();
    bar.style.width = "30%"; tip.textContent = "Planting trees and pouring concrete…"; await nextFrame();
    buildIslandScene(W);
    bar.style.width = "62%"; tip.textContent = "Polishing the pickles…"; await nextFrame();
    HUD.initHUD(hudActions);
    tip.textContent = "Charting the island…"; await nextFrame();
    HUD.ensureMapCache(W); // ~1 s of work: do it behind the loading bar, not on the first in-match frame
    AUD.setVolumes(S.master, S.sfx, S.music);
    try { await loadGunModels(); } catch (e) { console.warn("gun models", e); }
    bar.style.width = "85%";
    G.busMesh = makeBattleBusMesh(); R.scene.add(G.busMesh);
    makeLobbyStage();
    G.lobbyM = Sim.createMatch(W, { botCount: 0, storm: false });
    bindUI(); bindInput(); bindTouch();
    applySettingsUI(); buildBindUI();
    bar.style.width = "100%";
  } catch (e) {
    console.error(e); fatal("DILLY NITE could not start: " + (e && e.message ? e.message : e)); return;
  }
  $("boot").classList.add("hidden");
  toLobby();
  G.ready = true;
  G.last = performance.now();
  requestAnimationFrame(loop);
  if (params.get("play") != null) startMatch({});
}

// ---------------------------------------------------------------------------------------------
// UI wiring
const hudActions = {
  onMapPin: (x, z) => { G.ping = { x, z }; },
  onClearPin: () => { G.ping = null; },
  onToggleMap: (on) => toggleMap(on),
  onSelectPiece: (p) => { G.E.build = p; },
  onSelectMat: (m) => { G.E.mat = m; },
  onSelectSlot: (i) => { G.E.slot = i; }
};

const MODALS = ["lockerModal", "pauseModal", "settingsModal", "helpModal", "summaryModal"];
const modalOpen = () => MODALS.some((id) => { const e = $(id); return e && !e.classList.contains("hidden"); });
const show = (id) => { const e = $(id); if (e) e.classList.remove("hidden"); };
const hide = (id) => { const e = $(id); if (e) e.classList.add("hidden"); };

function bindUI() {
  const on = (id, fn) => { const e = $(id); if (e) e.addEventListener("click", (ev) => { initAudioSafe(); fn(ev); }); };
  on("bPlay", () => startMatch({}));
  on("bLocker", openLocker);
  on("bSettings", () => openSettings());
  on("bHelp", () => show("helpModal"));
  on("bHelpClose", () => hide("helpModal"));
  on("mSolo40", () => setPlaylist("solo"));
  on("mBlitz20", () => setPlaylist("blitz"));
  on("bLockerSave", () => {
    if (G.draft) { S.loadout = sanitizeLoadout({ ...S.loadout, ...G.draft }); persist(); applyLobbyLoadout(); }
    G.draft = null; hide("lockerModal");
  });
  on("bLockerClose", () => { G.draft = null; applyLobbyLoadout(); hide("lockerModal"); });
  on("bSettingsClose", () => { hide("settingsModal"); BIND_UI.listening = null; refreshBindUI(); persist(); });
  on("bBindReset", resetBinds);
  on("bResume", () => setPause(false));
  on("bPauseSettings", () => openSettings());
  on("bPauseHelp", () => show("helpModal"));
  on("bPauseLobby", () => { hide("pauseModal"); G.paused = false; endMatchToLobby(); });
  on("bPlayAgain", () => { hide("summaryModal"); startMatch({}); });
  on("bReturnLobby", () => { hide("summaryModal"); endMatchToLobby(); });
  on("bClearPing", () => { G.ping = null; });
  on("bMapClose", () => toggleMap(false));
  const sl = (id, out, key, fmt, apply) => {
    const e = $(id), o = $(out); if (!e) return;
    e.addEventListener("input", () => {
      S[key] = key === "inv" ? +e.value : parseFloat(e.value);
      if (o) o.textContent = fmt(S[key]);
      if (apply) apply();
      persist();
    });
  };
  sl("sSens", "oSens", "sens", (v) => v.toFixed(2));
  sl("sFov", "oFov", "fov", (v) => String(Math.round(v)));
  sl("sMaster", "oMaster", "master", (v) => Math.round(v * 100) + "%", applyAudio);
  sl("sSfx", "oSfx", "sfx", (v) => Math.round(v * 100) + "%", applyAudio);
  sl("sMusic", "oMusic", "music", (v) => Math.round(v * 100) + "%", applyAudio);
  const inv = $("sInv"); if (inv) inv.addEventListener("change", () => { S.inv = +inv.value; persist(); });
  const q = $("sQual"); if (q) q.addEventListener("change", () => { S.quality = q.value === "low" ? "low" : "high"; setQuality(S.quality); G.curQuality = S.quality; persist(); });
  document.querySelectorAll(".modal").forEach((m) => m.addEventListener("pointerdown", (e) => e.stopPropagation()));
}
function applyAudio() { AUD.setVolumes(S.master, S.sfx, S.music); }
function applySettingsUI() {
  const set = (id, v) => { const e = $(id); if (e) e.value = String(v); };
  set("sSens", S.sens); set("sFov", S.fov); set("sInv", S.inv ? 1 : 0); set("sMaster", S.master); set("sSfx", S.sfx); set("sMusic", S.music); set("sQual", S.quality);
  const t = (id, v) => { const e = $(id); if (e) e.textContent = v; };
  t("oSens", S.sens.toFixed(2)); t("oFov", String(Math.round(S.fov))); t("oMaster", Math.round(S.master * 100) + "%"); t("oSfx", Math.round(S.sfx * 100) + "%"); t("oMusic", Math.round(S.music * 100) + "%");
  document.querySelectorAll(".modeBtn").forEach((b) => b.classList.toggle("active", b.dataset.mode === S.mode));
  HUD.updateWinsBadge(S);
}
function openSettings() { applySettingsUI(); show("settingsModal"); }
function setPlaylist(m) { S.mode = m === "blitz" ? "blitz" : "solo"; persist(); applySettingsUI(); }
let audioInit = false;
function initAudioSafe() { if (audioInit) { try { AUD.initAudio(); } catch (e) { /* ignore */ } return; } audioInit = true; try { AUD.initAudio(); applyAudio(); } catch (e) { /* ignore */ } }

function openLocker() {
  G.draft = { ...S.loadout };
  HUD.renderLockerModal({ loadout: G.draft }, hasWin(), (cat, id) => {
    G.draft[cat] = id;
    applyLobbyLoadout(G.draft);
    if (cat === "emote") { G.lobby.emote = id; G.lobby.emoteLeft = (EMOTES.find((e) => e.id === id) || EMOTES[0]).dur; G.lobby.emoteEl = 0; }
    if (cat === "glider") G.lobby.gliderLeft = 3.2;
  });
  show("lockerModal");
}

// ---------------------------------------------------------------------------------------------
// lobby stage: pedestal in the sky above the island, the player's locker character, a circling Brine Blimp
const _v3 = new THREE.Vector3(), _v3b = new THREE.Vector3(), _v3c = new THREE.Vector3();
function makeLobbyStage() {
  const grp = new THREE.Group();
  const SX = 30, SY = 150, SZ = -40;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.95, 0.55, 40), new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.5, metalness: 0.25 }));
  base.position.set(SX, SY - 0.28, SZ);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.5, 0.12, 40), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.1 }));
  top.position.set(SX, SY + 0.04, SZ);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.07, 10, 56).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
  ring.position.set(SX, SY - 0.02, SZ);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 6, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
  glow.position.set(SX, SY + 3, SZ);
  const under = new THREE.Mesh(new THREE.ConeGeometry(1.95, 2.2, 32, 1, true).rotateX(Math.PI), new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.7 }));
  under.position.set(SX, SY - 1.6, SZ);
  grp.add(base, top, ring, under);
  R.scene.add(grp);
  const L = G.lobby = { grp, x: SX, y: SY + 0.1, z: SZ, rig: null, t: 0, ring, glow, emote: null, emoteLeft: 0, emoteEl: 0, gliderLeft: 0, nextEmote: 6, fake: null, busA: 0, spin: 0, drag: false, dragX: 0 };
  L.fake = { st: "ground", x: SX, y: L.y, z: SZ, yaw: 0.6, pitch: 0, speed: 0, vx: 0, vz: 0, onGround: true, crouch: false, ads: false, adsT: 0, emote: null, emoteT: 0, emoteElapsed: 0, recoil: 0 };
  if (R.canvas) {
    R.canvas.addEventListener("pointerdown", (e) => { if (G.mode === "lobby" && !modalOpen()) { L.drag = true; L.dragX = e.clientX; } });
    window.addEventListener("pointermove", (e) => { if (L.drag && G.mode === "lobby") { L.spin += (e.clientX - L.dragX) * 0.012; L.dragX = e.clientX; } });
    window.addEventListener("pointerup", () => { L.drag = false; });
  }
  applyLobbyLoadout();
}
function applyLobbyLoadout(ld) {
  const L = G.lobby; if (!L) return;
  ld = ld || S.loadout;
  if (!L.rig) { L.rig = new CharacterRig(ld.skin, ld.pickaxe, ld.glider); R.scene.add(L.rig.root); }
  else L.rig.setCosmetics(ld.skin, ld.pickaxe, ld.glider);
}

function lobbyUpdate(dt, t) {
  const L = G.lobby; if (!L || !L.rig) return;
  L.t += dt;
  const f = L.fake;
  // idle sway + occasional emote
  L.nextEmote -= dt;
  if (L.emoteLeft <= 0 && L.nextEmote <= 0 && !modalOpen()) { L.emote = S.loadout.emote; L.emoteLeft = (EMOTES.find((e) => e.id === L.emote) || EMOTES[0]).dur; L.emoteEl = 0; L.nextEmote = 12; }
  if (L.emoteLeft > 0) { L.emoteLeft -= dt; L.emoteEl += dt; f.emote = L.emote; f.emoteT = L.emoteLeft; f.emoteElapsed = L.emoteEl; } else { f.emote = null; f.emoteT = 0; }
  if (L.gliderLeft > 0) { L.gliderLeft -= dt; f.st = "glide"; f.y = L.y + 0.9; } else { f.st = "ground"; f.y = L.y; }
  f.yaw = -0.28 + Math.PI + 0.45 + L.spin + (L.spin === 0 ? Math.sin(L.t * 0.35) * 0.3 : 0);
  L.rig.update(f, null, dt, L.t);
  L.ring.rotation.y += dt * 0.6;
  // camera: slightly low, looking up at the hero with the island below / sky above; hero offset to the right of the lobby panel
  const cam = R.camera, w = window.innerWidth, h = window.innerHeight, portrait = w < h;
  const ang = -0.28 + Math.sin(L.t * 0.12) * 0.12;
  const dist = portrait ? 11 : 8.6;
  _v3.set(L.x + Math.sin(ang) * dist, L.y + 1.5, L.z + Math.cos(ang) * dist);
  cam.position.copy(_v3);
  const side = portrait ? 0.0 : -2.0;
  _v3b.set(L.x + Math.cos(ang) * side, L.y + (portrait ? 0.7 : 1.05), L.z - Math.sin(ang) * side);
  cam.lookAt(_v3b);
  cam.fov = portrait ? 52 : 38; cam.updateProjectionMatrix();
  G.camPos.copy(cam.position);
  // blimp circles the island in the background
  L.busA += dt * 0.07;
  const r = 330, bx = Math.cos(L.busA) * r, bz = Math.sin(L.busA) * r;
  const fake = { x: bx, y: 235, z: bz, vx: -Math.sin(L.busA), vz: Math.cos(L.busA), active: true };
  updateBattleBusMesh(G.busMesh, fake, dt);
}

// ---------------------------------------------------------------------------------------------
// game flow
function toLobby() {
  G.mode = "lobby";
  HUD.clearTransient();
  for (const id of ["hud"]) hide(id);
  show("titleScreen");
  hide("mapModal"); hide("summaryModal"); hide("pauseModal");
  G.mapOpen = false; G.paused = false;
  if (G.lobby) G.lobby.grp.visible = true;
  if (G.lobby && G.lobby.rig) G.lobby.rig.root.visible = true;
  document.body.classList.remove("in-game");
  if (R.stormMesh) R.stormMesh.visible = false;
  if (R.nextRing) R.nextRing.visible = false;
  R.stormK = 0;
  HUD.updateWinsBadge(S);
  applyLobbyLoadout();
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
}

function clearRigs() {
  for (const r of G.rigs.values()) r.dispose();
  G.rigs.clear();
}

function startMatch(o = {}) {
  initAudioSafe();
  clearRigs();
  const blitz = (o.mode || S.mode) === "blitz";
  const bots = o.bots != null ? o.bots : (blitz ? 19 : 39);
  const M = Sim.createMatch(W, { mode: blitz ? "blitz" : "solo", seed: o.seed, botCount: bots, stormScale: o.stormScale != null ? o.stormScale : (blitz ? 0.7 : 1.6), storm: o.storm !== false });
  const me = Sim.addPlayer(M, "Dilly", { human: true, loadout: { ...S.loadout }, god: !!o.god });
  initBots(M, bots);
  for (const p of M.players) {
    if (p === me) continue;
    p.loadout = {
      skin: SKINS[(Math.random() * SKINS.length) | 0].id,
      pickaxe: PICKAXES[(Math.random() * PICKAXES.length) | 0].id,
      glider: GLIDERS.filter((g) => !g.requiresWin)[(Math.random() * 2) | 0].id
    };
  }
  G.M = M; G.me = me; G.mode = "game";
  G.acc = 0; G.snap = true; G.endTimer = -1; G.resultShown = false; G.won = false; G.hurt = 0; G.ping = null;
  G.paused = false; G.mapOpen = false; G.specId = 0; G.test = null; G.wasBus = false;
  resetFeel();
  const B = M.bus;
  G.yaw = Math.atan2(-B.dx, -B.dz); G.pitch = -0.28;
  for (const p of M.players) { p._px = p.x; p._py = p.y; p._pz = p.z; }
  G._bpx = B.x; G._bpy = B.y; G._bpz = B.z;
  HUD.resetHUD(); HUD.invalidateMapCache && 0;
  hide("titleScreen"); hide("summaryModal"); hide("mapModal"); hide("pauseModal"); hide("lockerModal"); hide("settingsModal"); hide("helpModal");
  show("hud");
  document.body.classList.add("in-game");
  if (G.lobby) { G.lobby.grp.visible = false; if (G.lobby.rig) G.lobby.rig.root.visible = false; }
  R.camera.fov = S.fov; G.camFov = S.fov; R.camera.updateProjectionMatrix();
  HUD.banner("BRINE BLIMP", blitz ? "Blitz · 20 players · fast storm" : "Solo · 40 players · jump when the hatch opens", 3.6);
  AUD.sfxBusHorn && AUD.sfxBusHorn();
  if (!G.touch) lockPointer();
  return M;
}

function endMatchToLobby() {
  clearRigs();
  G.M = null; G.me = null; G.test = null;
  G.lobbyM = Sim.createMatch(W, { botCount: 0, storm: false });
  toLobby();
}

function showResults(won) {
  if (G.resultShown || !G.M) return;
  G.resultShown = true; G.won = won;
  const M = G.M, me = G.me;
  S.matches = (S.matches | 0) + 1;
  S.kills = (S.kills | 0) + (me.kills | 0);
  if (won) { S.wins = (S.wins | 0) + 1; me.place = 1; }
  const pl = me.place || M.alive || 2;
  if (!S.bestPlace || pl < S.bestPlace) S.bestPlace = pl;
  persist();
  HUD.updateWinsBadge(S);
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
  HUD.showSummaryModal(me, M, won);
}

function setPause(on) {
  if (G.mode !== "game") return;
  G.paused = !!on;
  if (on) {
    show("pauseModal");
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
  } else {
    hide("pauseModal"); hide("settingsModal"); hide("helpModal");
    if (!G.touch) lockPointer();
  }
}
function toggleMap(on) {
  if (G.mode !== "game") return;
  G.mapOpen = on == null ? !G.mapOpen : !!on;
  $("mapModal").classList.toggle("hidden", !G.mapOpen);
  if (G.mapOpen) { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ } }
  else if (!G.touch && !modalOpen()) lockPointer();
}
// Raw mouse: ask for unadjusted (no OS acceleration) movement where supported, fall back to a plain lock.
function lockPointer() {
  const c = $("c"); if (!c || G.touch) return;
  const plain = () => { try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ } };
  try {
    const r = c.requestPointerLock({ unadjustedMovement: true });
    if (r && r.catch) r.catch(() => plain());
  } catch (e) { plain(); }
}

// ---------------------------------------------------------------------------------------------
// input
// Rebindable controls: every PC action reads its key/mouse code from S.binds (saved in the career save).
const ACTIONS = [
  ["fwd", "Move forward", "KeyW"], ["back", "Move backward", "KeyS"], ["left", "Move left", "KeyA"], ["right", "Move right", "KeyD"],
  ["jump", "Jump / glider / leave Blimp", "Space"], ["sprint", "Sprint", "ShiftLeft"], ["crouch", "Crouch", "ControlLeft"],
  ["fire", "Fire / swing / place build", "Mouse0"], ["ads", "Aim / build material", "Mouse2"],
  ["reload", "Reload", "KeyR"], ["interact", "Interact / open / pick up", "KeyE"],
  ["slot1", "Hotbar slot 1 (pickaxe)", "Digit1"], ["slot2", "Hotbar slot 2", "Digit2"], ["slot3", "Hotbar slot 3", "Digit3"],
  ["slot4", "Hotbar slot 4", "Digit4"], ["slot5", "Hotbar slot 5", "Digit5"], ["slot6", "Hotbar slot 6", "Digit6"],
  ["build", "Toggle build mode", "KeyQ"], ["wall", "Wall", "KeyZ"], ["floor", "Floor", "KeyX"], ["ramp", "Ramp", "KeyC"], ["cone", "Cone", "KeyV"],
  ["rotate", "Rotate piece (build mode)", "KeyR"], ["edit", "Edit wall", "KeyG"], ["mat", "Cycle material", "KeyF"],
  ["salute", "Salute the pilot", "KeyB"], ["map", "Island map", "KeyM"], ["inventory", "Inventory / map", "Tab"],
  ["emote", "Emote", "KeyT"], ["menu", "Menu (Esc always works)", "Escape"]
];
const DEFAULT_BINDS = Object.fromEntries(ACTIONS.map((a) => [a[0], a[2]]));
const SHARED_OK = new Set(["reload|rotate", "rotate|reload"]); // R reloads, or rotates while in build mode
S.binds = Object.assign({}, DEFAULT_BINDS, S.binds && typeof S.binds === "object" ? S.binds : {});
for (const k of Object.keys(S.binds)) if (!(k in DEFAULT_BINDS)) delete S.binds[k];
const bindOf = (id) => S.binds[id] || DEFAULT_BINDS[id];
const isDown = (id) => !!G.keys[bindOf(id)];
function codeName(c) {
  if (!c) return "—";
  if (c.startsWith("Mouse")) return ["LMB", "MMB", "RMB", "Mouse 4", "Mouse 5"][+c.slice(5)] || c;
  if (c.startsWith("Key")) return c.slice(3);
  if (c.startsWith("Digit")) return c.slice(5);
  if (c.startsWith("Numpad")) return "Num " + c.slice(6);
  const m = { Space: "Space", ShiftLeft: "L-Shift", ShiftRight: "R-Shift", ControlLeft: "L-Ctrl", ControlRight: "R-Ctrl", AltLeft: "L-Alt", AltRight: "R-Alt", Escape: "Esc", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backslash: "\\" };
  return m[c] || c;
}
const kbdOf = (id) => `<kbd>${esc(codeName(bindOf(id)))}</kbd>`;
const SLOT_ACTIONS = ["slot1", "slot2", "slot3", "slot4", "slot5", "slot6"];
const PIECE_ACTIONS = { wall: "wall", floor: "floor", ramp: "ramp", cone: "cone" };

// Rebind UI inside the Settings modal
const BIND_UI = { listening: null, rev: 0 };
function buildBindUI() {
  const host = $("bindList"); if (!host) return;
  host.innerHTML = ACTIONS.map(([id, label]) => `<div class="bindRow"><span>${esc(label)}</span><button type="button" class="bindBtn" data-act="${id}">${esc(codeName(bindOf(id)))}</button></div>`).join("");
  host.querySelectorAll(".bindBtn").forEach((b) => b.addEventListener("click", () => startListen(b.dataset.act)));
  refreshBindUI();
}
function refreshBindUI() {
  BIND_UI.rev++;
  document.querySelectorAll(".bindBtn").forEach((b) => { b.textContent = BIND_UI.listening === b.dataset.act ? "Press a key…" : codeName(bindOf(b.dataset.act)); b.classList.toggle("listening", BIND_UI.listening === b.dataset.act); });
  refreshBindHints();
}
function setBindMsg(t) { const m = $("bindMsg"); if (m) m.textContent = t || ""; }
function startListen(act) { BIND_UI.listening = act; setBindMsg("Press a key or mouse button for \"" + ACTIONS.find((a) => a[0] === act)[1] + "\" — Esc cancels."); refreshBindUI(); }
function applyBind(act, code) {
  const old = bindOf(act);
  let msg = `${ACTIONS.find((a) => a[0] === act)[1]} → ${codeName(code)}`;
  for (const [id, , ] of ACTIONS) {
    if (id === act || bindOf(id) !== code || SHARED_OK.has(id + "|" + act)) continue;
    S.binds[id] = old; msg += ` (swapped with "${ACTIONS.find((a) => a[0] === id)[1]}", now ${codeName(old)})`;
  }
  S.binds[act] = code; persist();
  setBindMsg(msg);
}
function bindCapture(e) {
  const act = BIND_UI.listening; if (!act) return false;
  e.preventDefault(); e.stopPropagation();
  if (e.type === "keydown") {
    if (e.code === "Escape") { BIND_UI.listening = null; setBindMsg("Rebind cancelled."); refreshBindUI(); return true; }
    if (e.code === "F5" || e.code === "F12") return true;
    applyBind(act, e.code);
  } else applyBind(act, "Mouse" + e.button);
  BIND_UI.listening = null; refreshBindUI(); return true;
}
function resetBinds() { S.binds = Object.assign({}, DEFAULT_BINDS); BIND_UI.listening = null; persist(); setBindMsg("Controls reset to defaults."); refreshBindUI(); }
function refreshBindHints() {
  document.querySelectorAll("#buildBar .bPiece").forEach((el) => { const k = el.querySelector("kbd"); if (k && PIECE_ACTIONS[el.dataset.piece]) k.textContent = codeName(bindOf(el.dataset.piece)); });
  const kg = document.querySelector("#helpModal .keyGrid");
  if (kg) {
    const row = (ids, txt) => `<span class="kcol">${ids.map(kbdOf).join("")}</span><span>${txt}</span>`;
    kg.innerHTML = [
      row(["fwd", "left", "back", "right"], "Move · Skydive / Glide steer"),
      `<span class="kcol"><kbd>Mouse</kbd></span><span>Look &amp; Aim (click the game to lock the pointer)</span>`,
      row(["fire"], "Fire weapon · Swing Pickaxe · Place Build piece"),
      row(["ads"], "Aim Down Sights (Bolt Sniper Scope) · Switch Material while Building"),
      row(["jump"], "Jump · Ledge Mantle (near ledges) · Jump from the Blimp · Glider"),
      row(["salute"], "Salute the pilot"),
      row(["sprint", "crouch"], "Tactical Sprint / Crouch · Power-Slide while Sprinting"),
      row(["interact"], "Open Chest / Golden Jar / Supply Drop / Pick Up / Repair Build"),
      row(["reload", "rotate"], "Reload weapon · Rotate piece while Building"),
      row(SLOT_ACTIONS, "Hotbar: slot 1 Pickaxe · 2–6 Weapons &amp; Heals (or Mouse Wheel)"),
      row(["build"], "Toggle Build Mode on/off"),
      row(["wall", "floor", "ramp", "cone"], "Quick-select Wall · Floor · Ramp · Cone"),
      row(["edit"], "Edit your placed Wall (Solid ↔ Door ↔ Window ↔ Arch)"),
      row(["mat"], "Cycle build material"),
      row(["emote"], "Perform equipped Emote"),
      row(["map", "inventory"], "Toggle Full Island Map (click to place a marker)"),
      `<span class="kcol"><kbd>Esc</kbd> ${kbdOf("menu")}</span><span>Pause Menu · rebind everything in Settings → Controls</span>`,
      `<span class="kcol"><kbd>Gamepad</kbd></span><span>Sticks Move/Aim · RT Fire/Place · LT ADS/Mat · A Jump · B Build · X Interact/Reload · Y Pickaxe · LB/RB Cycle</span>`
    ].join("");
  }
}
function hintText(me) {
  const n = (id) => codeName(bindOf(id));
  if (me && me.buildMode) return `BUILD MODE (${(MATS[me.mat] || MATS.wood).name.toUpperCase()}) · [${n("fire")}] PLACE · [${n("ads")}] MAT · [${n("rotate")}] ROTATE · [${n("edit")}] EDIT · [${n("build")}] EXIT`;
  return `[${n("build")}] BUILD · [${n("edit")}] EDIT WALL · [${n("emote")}] EMOTE · [${n("map")}] MAP`;
}
function inGame() { return G.mode === "game" && G.me && G.M; }
function acceptingInput() { return inGame() && !G.paused && !modalOpen() && !G.mapOpen; }

// one-shot (edge) actions bound to `c`
function pressCode(c) {
  const B = S.binds, me = G.me;
  const is = (id) => B[id] === c;
  if (is("map") || is("inventory")) { toggleMap(); return; }
  if (!acceptingInput()) return;
  if (is("jump")) G.E.jump = true;
  if (is("reload") || is("rotate")) { if (me.buildMode && is("rotate")) G.E.rot = true; else if (is("reload") && !(me.buildMode && is("rotate"))) G.E.reload = true; }
  if (is("interact")) G.E.interact = true;
  if (is("salute")) G.E.thank = true;
  if (is("build")) G.E.build = "toggle";
  if (is("edit")) G.E.edit = true;
  if (is("emote")) G.E.emote = S.loadout.emote;
  if (is("mat")) G.E.matNext = true;
  if (is("ads") && me.buildMode) G.E.matNext = true;
  if (is("fire")) { if (me.st === "dead") cycleSpec(1); else G.E.fire = true; } // latched: a click shorter than a tick still counts
  for (const p in PIECE_ACTIONS) if (is(PIECE_ACTIONS[p])) G.E.build = p;
  SLOT_ACTIONS.forEach((id, i) => { if (is(id)) G.E.slot = i; });
}

function bindInput() {
  window.addEventListener("keydown", (e) => {
    if (bindCapture(e)) return;
    const c = e.code;
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (c === "Escape" || (c === bindOf("menu") && inGame())) {
      if (G.mode !== "game") { for (const id of MODALS) hide(id); return; }
      if (!$("settingsModal").classList.contains("hidden") || !$("helpModal").classList.contains("hidden")) { hide("settingsModal"); hide("helpModal"); return; }
      if (G.mapOpen) { toggleMap(false); return; }
      if (!$("summaryModal").classList.contains("hidden")) return;
      setPause(!G.paused);
      return;
    }
    if (!inGame()) return;
    if (c === "Tab" || c === "Space" || c.startsWith("F") && c.length <= 3) e.preventDefault();
    if (e.repeat) return;
    G.keys[c] = true;
    pressCode(c);
  });
  window.addEventListener("keyup", (e) => { G.keys[e.code] = false; });
  window.addEventListener("blur", () => { G.keys = Object.create(null); });
  const cv = $("c");
  cv.addEventListener("mousedown", (e) => {
    initAudioSafe();
    if (bindCapture(e)) return;
    if (!inGame() || G.touch) return;
    if (!G.locked && acceptingInput()) { lockPointer(); return; }
    if (!acceptingInput()) return;
    const c = "Mouse" + e.button; G.keys[c] = true;
    pressCode(c);
  });
  window.addEventListener("mouseup", (e) => { G.keys["Mouse" + e.button] = false; });
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  // mouse look is raw and immediate: deltas go straight into yaw / pitch (no smoothing, no acceleration);
  // the camera reads them on the very next render
  window.addEventListener("mousemove", (e) => {
    if (!G.locked || !acceptingInput()) return;
    const mx = clamp(e.movementX || 0, -600, 600), my = clamp(e.movementY || 0, -600, 600);
    const me = G.me, scoped = isScoped(me);
    const k = 0.0022 * S.sens * (scoped ? 0.32 : me.ads ? 0.72 : 1);
    G.yaw = wrapA(G.yaw - mx * k);
    G.pitch = clamp(G.pitch - my * k * (S.inv ? -1 : 1), -1.45, 1.45);
  });
  window.addEventListener("wheel", (e) => {
    if (!acceptingInput() || G.me.st !== "ground") return;
    cycleSlot(e.deltaY > 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener("pointerlockchange", () => {
    G.locked = document.pointerLockElement === $("c");
    if (!G.locked && inGame() && !G.touch && !G.mapOpen && !modalOpen() && !G.resultShown) setPause(true);
  });
  document.addEventListener("pointerlockerror", () => { /* headless / blocked: mouse look unavailable */ });
}
function cycleSlot(dir) {
  const me = G.me; if (!me) return;
  const idx = [];
  for (let i = 0; i < 6; i++) if (i === 0 || me.slots[i]) idx.push(i);
  const cur = me.buildMode ? -1 : me.slot;
  let k = idx.indexOf(cur); if (k < 0) k = 0;
  G.E.slot = idx[(k + dir + idx.length) % idx.length];
}
function isScoped(p) {
  if (!p || p.st !== "ground" || !p.ads || p.buildMode) return false;
  const it = Sim.curWeapon(p); return !!(it && WEAPONS[it.id].scope);
}

// touch controls (existing #touchHud elements)
function bindTouch() {
  const T = G.tch;
  if (G.touch || params.get("touch") === "1") document.body.classList.add("touch-on");
  window.addEventListener("touchstart", () => { if (!G.touch) { G.touch = true; document.body.classList.add("touch-on"); } }, { passive: true, once: true });
  const stick = $("tStick"), knob = $("tKnob"), look = $("tLook");
  if (!stick || !look) return;
  const stickR = 46;
  const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  stick.addEventListener("touchstart", (e) => {
    e.preventDefault(); initAudioSafe();
    const t = e.changedTouches[0]; T.stickId = t.identifier;
    const r = stick.getBoundingClientRect(); T.cx = r.left + r.width / 2; T.cy = r.top + r.height / 2;
    moveStick(t);
  }, { passive: false });
  const moveStick = (t) => {
    let dx = t.clientX - T.cx, dy = t.clientY - T.cy;
    const l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / stickR);
    dx = dx / l * k; dy = dy / l * k;
    T.mx = dx; T.mz = -dy; T.sprint = k > 0.95 && -dy > 0.5;
    setKnob(dx * stickR, dy * stickR);
  };
  stick.addEventListener("touchmove", (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === T.stickId) moveStick(t); }, { passive: false });
  const endStick = (e) => { for (const t of e.changedTouches) if (t.identifier === T.stickId) { T.stickId = null; T.mx = T.mz = 0; T.sprint = false; setKnob(0, 0); } };
  stick.addEventListener("touchend", endStick); stick.addEventListener("touchcancel", endStick);
  look.addEventListener("touchstart", (e) => {
    e.preventDefault(); initAudioSafe();
    const t = e.changedTouches[0]; T.lookId = t.identifier; T.lx = t.clientX; T.ly = t.clientY;
  }, { passive: false });
  look.addEventListener("touchmove", (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === T.lookId) {
      if (!acceptingInput()) { T.lx = t.clientX; T.ly = t.clientY; continue; }
      const dx = t.clientX - T.lx, dy = t.clientY - T.ly; T.lx = t.clientX; T.ly = t.clientY;
      const k = 0.0058 * S.sens;
      G.yaw = wrapA(G.yaw - dx * k); G.pitch = clamp(G.pitch - dy * k * (S.inv ? -1 : 1), -1.45, 1.45);
    }
  }, { passive: false });
  const endLook = (e) => { for (const t of e.changedTouches) if (t.identifier === T.lookId) T.lookId = null; };
  look.addEventListener("touchend", endLook); look.addEventListener("touchcancel", endLook);
  const btn = (id, down, up) => {
    const b = $(id); if (!b) return;
    b.addEventListener("touchstart", (e) => { e.preventDefault(); e.stopPropagation(); initAudioSafe(); b.classList.add("on"); down && down(); }, { passive: false });
    const end = (e) => { e.preventDefault(); b.classList.remove("on"); up && up(); };
    b.addEventListener("touchend", end, { passive: false }); b.addEventListener("touchcancel", end, { passive: false });
    b.addEventListener("click", (e) => { if (e.detail === 0 || !G.touch) { down && down(); up && up(); } });
  };
  btn("tFire", () => { if (G.me && G.me.st === "dead") cycleSpec(1); T.fire = true; G.E.fire = true; }, () => { T.fire = false; });
  btn("tAds", () => { T.adsToggle = !T.adsToggle; $("tAds").classList.toggle("on", T.adsToggle); if (G.me && G.me.buildMode) G.E.matNext = true; });
  btn("tJump", () => { G.E.jump = true; });
  btn("tUse", () => { if (G.me && G.me.st === "bus") G.E.thank = true; else G.E.interact = true; });
  btn("tBuild", () => { G.E.build = "toggle"; });
  btn("tWall", () => { const me = G.me; G.E.build = me && me.buildMode && me.buildPiece === "wall" ? "floor" : "wall"; });
  btn("tRamp", () => { const me = G.me; G.E.build = me && me.buildMode && me.buildPiece === "ramp" ? "cone" : "ramp"; });
  btn("tEdit", () => { G.E.edit = true; });
  btn("tMap", () => toggleMap());
  btn("tPause", () => setPause(!G.paused));
}

// gamepad (standard mapping)
function pollGamepad() {
  const P = G.pad;
  let gp = null;
  try { const l = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of l) if (g && g.connected) { gp = g; break; } } catch (e) { /* ignore */ }
  if (!gp) { if (P.on) { P.on = false; P.mx = P.mz = 0; P.fire = P.ads = P.sprint = P.crouch = false; } return; }
  P.on = true;
  const dz = (v) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
  const ax = gp.axes, bt = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
  P.mx = dz(ax[0] || 0); P.mz = -dz(ax[1] || 0); P.lx = dz(ax[2] || 0); P.ly = dz(ax[3] || 0);
  const fireNow = bt(7) || (gp.buttons[7] && gp.buttons[7].value > 0.4);
  if (fireNow && !P.fire) G.E.fire = true;
  P.fire = fireNow;
  P.ads = bt(6); P.sprint = bt(10); P.crouch = bt(11);
  const edge = (i) => { const v = bt(i), was = !!P.prev[i]; P.prev[i] = v; return v && !was; };
  const me = G.me;
  const e = {}; for (const i of [0, 1, 2, 3, 4, 5, 6, 8, 9, 12, 13, 14, 15]) e[i] = edge(i);
  if (!inGame()) return;
  if (e[9]) setPause(!G.paused);
  if (e[8]) toggleMap();
  if (!acceptingInput()) return;
  if (e[0]) G.E.jump = true;
  if (e[1]) { if (me.st === "bus") G.E.thank = true; else G.E.build = "toggle"; }
  if (e[2]) { const bi = Sim.bestInteract(G.M, me); if (bi) G.E.interact = true; else if (me.buildMode) G.E.rot = true; else G.E.reload = true; }
  if (e[3]) G.E.slot = 0;
  if (e[4]) cycleSlot(-1);
  if (e[5]) cycleSlot(1);
  if (e[6] && me.buildMode) G.E.matNext = true;
  if (me.buildMode) { if (e[12]) G.E.build = "wall"; if (e[15]) G.E.build = "floor"; if (e[13]) G.E.build = "ramp"; if (e[14]) G.E.build = "cone"; }
  else if (e[12]) G.E.edit = true;
  if (P.lx || P.ly) {
    const k = 2.9 * S.sens * (isScoped(me) ? 0.4 : 1) * (1 / 60);
    G.yaw = wrapA(G.yaw - P.lx * Math.abs(P.lx) * k * G.frameDt * 60 * 1.0);
    G.pitch = clamp(G.pitch - P.ly * Math.abs(P.ly) * k * G.frameDt * 60 * (S.inv ? -1 : 1), -1.45, 1.45);
  }
}

function heldInput() {
  const K = G.keys, T = G.tch, P = G.pad;
  const kb = (c) => (K[c] ? 1 : 0);
  let mx = kb(bindOf("right")) - kb(bindOf("left")) + T.mx + P.mx, mz = kb(bindOf("fwd")) - kb(bindOf("back")) + T.mz + P.mz;
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  const h = {
    mx, mz,
    fire: isDown("fire") || T.fire || P.fire,
    ads: isDown("ads") || T.adsToggle || P.ads,
    sprint: !!(isDown("sprint") || T.sprint || P.sprint),
    crouch: !!(isDown("crouch") || P.crouch)
  };
  const t = G.test;
  if (t) for (const k in t) if (k in h) h[k] = t[k];
  return h;
}

function feedInput(me) {
  const inp = me.inp, h = heldInput(), E = G.E;
  inp.mx = h.mx; inp.mz = h.mz; inp.fire = !!h.fire || E.fire; inp.ads = !!h.ads; inp.sprint = !!h.sprint; inp.crouch = !!h.crouch;
  E.fire = false;
  const t = G.test;
  inp.yaw = t && t.yaw != null ? t.yaw : G.yaw;
  inp.pitch = t && t.pitch != null ? t.pitch : G.pitch;
  computeAim(me, inp);
  if (E.jump) { inp.jump = true; E.jump = false; }
  if (E.reload) { inp.reload = true; E.reload = false; }
  if (E.interact) { inp.interact = true; E.interact = false; }
  if (E.thank) { inp.thank = true; E.thank = false; }
  if (E.edit) { inp.edit = true; E.edit = false; }
  if (E.matNext) { inp.matNext = true; E.matNext = false; }
  if (E.rot) { inp.rot = true; E.rot = false; }
  if (E.drop) { inp.drop = true; E.drop = false; }
  if (E.slot >= 0) { inp.slot = E.slot; E.slot = -1; }
  if (E.build) { inp.build = E.build; E.build = null; }
  if (E.emote) { inp.emote = E.emote; E.emote = null; }
  if (E.mat) { inp.mat = E.mat; E.mat = null; }
}

// ---------------------------------------------------------------------------------------------
// sim stepping
function tick() {
  const M = G.M, me = G.me, P = M.players;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    p._px = p.x; p._py = p.y; p._pz = p.z; p._pyaw = p.yaw; p._pso = p._so || 0;
    p._pog = p.st === "ground" && p.onGround; p._pst = p.st;
  }
  const B = M.bus; G._bpx = B.x; G._bpy = B.y; G._bpz = B.z;
  if (me.st !== "dead") feedInput(me);
  updateBots(M, DT);
  Sim.step(M, DT);
  // visual step smoothing: a grounded player whose height jumped more than walking a slope explains (stairs,
  // kerbs, ramp lips) gets an offset that cancels the pop. The offset is eaten at roughly the walking climb rate
  // (so a flight of stairs reads as one steady glide instead of a sawtooth) with an exponential floor so it always
  // settles quickly when standing still. Sim positions stay exact.
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    let so = p._so || 0;
    const hd = Math.hypot(p.x - p._px, p.z - p._pz);
    if (so !== 0) { const r = Math.max(Math.abs(so) * 0.2, hd * 0.9, 0.01); so = Math.abs(so) <= r ? 0 : so - Math.sign(so) * r; }
    const dy = p.y - p._py;
    // grounded both ticks, or popped up onto a ledge from a hop (never absorb a fall: landings must stay crisp)
    if (p.st === "ground" && p.onGround && (p._pog || (dy > 0 && p._pst === "ground"))) {
      if (dy !== 0 && Math.abs(dy) < 1.3) {
        const allow = hd * 1.05 + 0.015;
        // a clear step: absorb all of it; a slope that's just a bit too steep: absorb only the excess
        if (Math.abs(dy) > Math.max(allow, 0.2)) so -= dy;
        else so -= dy - clamp(dy, -allow, allow);
      }
    }
    p._so = Math.abs(so) < 0.002 ? 0 : clamp(so, -1.3, 1.3);
  }
}

// ---------------------------------------------------------------------------------------------
// events -> render FX / audio / HUD
const SURF_OF = { grass: "grass", sand: "dirt", dirt: "dirt", rock: "rock", asphalt: "asphalt", water: "water" };
function surfFor(kind, x, z, e) {
  if (kind === "build") return "wood";
  if (kind === "box") return "brick";
  if (kind === "prop") return "wood";
  if (kind === "player") return "grass";
  return SURF_OF[surfaceAt(W, x, z)] || "dirt";
}
const nameOf = (id) => { const p = G.M && G.M.players.find((q) => q.id === id); return p ? p.name : "Someone"; };
const _mz = new THREE.Vector3();

function handleEvents(fx = true) {
  const M = G.M; if (!M) return;
  const evs = M.events; if (!evs.length) return;
  const me = G.me, cam = R.camera.position;
  const dist = (x, y, z) => Math.hypot(x - cam.x, y - cam.y, z - cam.z);
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    const mine = e.pid === me.id;
    if (!fx) {
      if (e.type === "elim" && e.pid === me.id) onMeEliminated();
      else if (e.type === "win") onWin(e);
      continue;
    }
    switch (e.type) {
      case "feed": {
        const en = e.entry || {};
        if (en.kind === "info") break;
        let t = esc(e.text);
        const mn = esc(me.name);
        if (t.includes(mn)) t = t.split(mn).join(`<b style="color:#ffe234">${mn}</b>`);
        HUD.pushKillFeed(t);
        break;
      }
      case "busDoors": HUD.banner("HATCH OPEN", "Jump when ready — [SPACE]", 2.6); AUD.sfxBusHorn(); break;
      case "busJump": if (mine) AUD.sfxBusJump(); break;
      case "thank": if (mine) HUD.toast("You saluted the pilot", 1.6); break;
      case "stormPhase": HUD.banner("STORM EYE FORMING", "Phase " + (e.phase + 1) + " — head for the white circle", 3.2, "storm"); break;
      case "stormShrink": HUD.banner("THE BRINE STORM IS CLOSING", "Get inside the safe zone!", 3, "storm"); break;
      case "stormDone": HUD.toast("The final storm is closing in!", 3); break;
      case "supplyDrop": HUD.toast("Supply drop incoming — check your map [M]", 3.2); break;
      case "hit": {
        const kind = e.kill ? "elim" : e.head ? "crit" : e.shieldDmg > 0 && e.shieldDmg >= e.dmg - 0.01 ? "shield" : "hp";
        if (e.by === me.id && e.pid !== me.id) {
          HUD.flashHitMarker(kind);
          if (!e.kill) AUD.sfxHit(e.shieldDmg > 0, e.head);
          hitFlash(e.x, e.y, e.z, kind);
        }
        if (e.dmg > 0.5 && (e.by === me.id || e.pid === me.id) && dist(e.x, e.y, e.z) < 400) HUD.pushDamageNumber(e.x, e.y, e.z, e.dmg, e.storm ? "storm" : e.pid === me.id ? "self" : kind === "elim" ? "crit" : kind);
        if (e.pid === me.id && e.dmg > 0) {
          G.hurt = Math.min(0.85, G.hurt + Math.min(0.5, (e.dmg || 0) / 55));
          feelHurt(e.dmg || 0, e.storm);
          if (e.storm) AUD.sfxStormTick(); else AUD.sfxHurt(e.shieldDmg > 0);
          if (e.by && e.by !== me.id && e.ax != null) HUD.damageDir(Math.atan2(e.ax - me.x, e.az - me.z), G.yaw);
        }
        break;
      }
      case "shieldBreak":
        if (e.by === me.id && e.pid !== me.id) { HUD.flashHitMarker("break"); AUD.sfxShieldBreak(); }
        else if (e.pid === me.id) AUD.sfxShieldBreak();
        break;
      case "elim": {
        spawnFX("eliminate", { x: e.x, y: e.y, z: e.z });
        const d = dist(e.x, e.y, e.z);
        if (d < 140 || e.by === me.id) AUD.sfxElim();
        if (e.by === me.id && e.pid !== me.id) {
          HUD.toast(`You eliminated ${nameOf(e.pid)}`, 2);
          camState(); G.punch.F.x -= 3; G.trauma = Math.max(G.trauma, 0.18);
        }
        if (e.pid === me.id) onMeEliminated();
        break;
      }
      case "siphon": {
        if (mine) {
          AUD.sfxSiphon();
          spawnFX("heal", { x: me.x, y: me.y, z: me.z, shield: (e.shGain || 0) > 0 });
          const vit = (e.hpGain || 0) + (e.shGain || 0);
          const msg = vit > 0 ? `+${vit} SIPHON · +${e.matsGain} MATS` : `SIPHON · +${e.matsGain} MATS`;
          HUD.toast(msg, 2.0);
        }
        break;
      }
      case "win": onWin(e); break;
      case "shot": case "fire": {
        const p = M.players.find((q) => q.id === e.pid); if (!p) break;
        const d = dist(e.ox != null ? e.ox : e.x, e.oy != null ? e.oy : e.y, e.oz != null ? e.oz : e.z);
        let ox = e.ox != null ? e.ox : e.x, oy = e.oy != null ? e.oy : e.y, oz = e.oz != null ? e.oz : e.z;
        const rig = G.rigs.get(p.id);
        let dx = 0, dy = 0, dz = -1;
        const ends = e.ends || [];
        if (ends[0]) { dx = ends[0].x - ox; dy = ends[0].y - oy; dz = ends[0].z - oz; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; }
        else { [dx, dy, dz] = Sim.aimDir(p.yaw, p.pitch); }
        if (rig && rig.root.visible && d < 160) { rig.muzzleWorld(_mz); ox = _mz.x; oy = _mz.y; oz = _mz.z; }
        else { ox += dx * 0.7; oy += dy * 0.7 - 0.12; oz += dz * 0.7; }
        if (d < 260) {
          spawnFX("muzzle", { x: ox, y: oy, z: oz, dx, dy, dz, big: e.wid === "pump" || e.wid === "tac" || e.wid === "rpg" });
          const rare = e.wid === "rpg" ? 0xffb84a : e.wid === "bolt" ? 0xbff3ff : 0xfff1b8;
          for (const en of ends) {
            if (en.kind === "miss") spawnFX("tracer", { x: ox, y: oy, z: oz, x1: en.x, y1: en.y, z1: en.z, color: rare });
            else spawnFX("tracer", { x: ox, y: oy, z: oz, x1: en.x, y1: en.y, z1: en.z, color: rare });
            if (en.kind !== "miss" && en.kind !== "player") spawnFX("impact", { x: en.x, y: en.y, z: en.z, nx: en.nx || 0, ny: en.ny == null ? 1 : en.ny, nz: en.nz || 0, surf: surfFor(en.kind, en.x, en.z) });
            else if (en.kind === "player") {
              const v = en.pid != null ? G.M.players.find((q) => q.id === en.pid) : null;
              spawnFX("impact", { x: en.x, y: en.y, z: en.z, surf: (v && v.shield > 0) ? "shield" : "body", nx: 0, ny: 1, nz: 0, soft: true });
            }
          }
        }
        if (d < 300) AUD.sfxShot(e.wid, d, mine);
        if (mine) feelShot(e.wid);
        break;
      }
      case "explode": {
        spawnFX("explosion", { x: e.x, y: e.y, z: e.z, r: e.r });
        const d = dist(e.x, e.y, e.z);
        AUD.sfxRocketBoom(d);
        if (d < 90) { G.trauma = Math.max(G.trauma, clamp(1.1 - d / 60, 0.15, 1)); camState(); G.punch.F.x += clamp(4 - d / 10, 0, 4); }
        break;
      }
      case "swing": if (mine) AUD.sfxSwing(); break;
      case "harvest": {
        spawnFX("harvest", { x: e.x, y: e.y, z: e.z, mat: e.mat, crit: e.crit });
        if (mine) {
          // consecutive hits on the same thing climb in pitch; a short hit-stop + punch sells the impact
          const H = G.harvest, now = performance.now() / 1000;
          H.combo = H.prop === e.propId && now - H.t < 1.3 ? Math.min(10, H.combo + 1) : 0;
          H.prop = e.propId; H.t = now;
          AUD.sfxHarvest(e.mat, e.crit, H.combo);
          G.hitStop = e.crit ? 0.07 : 0.045;
          camState(); G.punch.P.x += e.crit ? 0.012 : 0.006; G.punch.R.x += (Math.random() - 0.5) * 0.012; G.punch.F.x -= e.crit ? 0.9 : 0.35;
          G.trauma = Math.max(G.trauma, e.crit ? 0.2 : 0.11);
          HUD.crosshairKick(e.crit ? 0.6 : 0.3);
          if (e.crit) HUD.flashHitMarker("weak");
          if (e.amt > 0) HUD.pushDamageNumber(e.x, e.y + 0.2, e.z, e.amt, e.crit ? "weak" : "mat");
        }
        else if (dist(e.x, e.y, e.z) < 40) AUD.sfxHarvest(e.mat, false);
        break;
      }
      case "buildHit": if (e.by === me.id && e.dmg > 0.5 && dist(e.x, e.y, e.z) < 90) { HUD.pushDamageNumber(e.x, e.y, e.z, e.dmg, "build"); if (e.gone) AUD.sfxBuildBreak(); } break;
      case "pickTerrain": spawnFX("impact", { x: e.x, y: e.y, z: e.z, nx: 0, ny: 1, nz: 0, surf: surfFor("terrain", e.x, e.z) }); if (mine) { AUD.sfxHarvest("brick", false); G.hitStop = 0.03; camState(); G.punch.P.x += 0.004; } break;
      case "propDestroyed": spawnFX("harvest", { x: e.x, y: e.y + 1.2, z: e.z, mat: e.kind === "boulder" ? "rock" : "wood", big: true, ny: 0.8 }); break;
      case "chest": spawnFX("chestOpen", { x: e.x, y: e.y, z: e.z }); if (dist(e.x, e.y, e.z) < 60) AUD.sfxChestOpen(); break;
      case "llama": spawnFX("jarOpen", { x: e.x, y: e.y, z: e.z }); if (dist(e.x, e.y, e.z) < 80) AUD.sfxChestOpen(); if (mine) HUD.banner("GOLDEN JAR", "Cracked open!", 2); break;
      case "dropClaim": spawnFX("chestOpen", { x: e.x, y: e.y, z: e.z }); AUD.sfxChestOpen(); break;
      case "dropLand": spawnFX("land", { x: e.x, y: e.y, z: e.z, power: 2.4, surf: "grass" }); break;
      case "pickup": {
        if (!mine) break;
        const it = e.item;
        if (it && (it.type === "weapon" || it.type === "heal")) HUD.toast("Picked up " + Sim.itemLabel(it), 1.4);
        spawnFX("pickup", { x: me.x, y: me.y + 0.6, z: me.z });
        break;
      }
      case "healStart": break;
      case "healDenied": if (mine) HUD.toast("Already topped up", 1.4); break;
      case "heal": if (mine) { AUD.sfxDrinkDone(); spawnFX("heal", { x: me.x, y: me.y, z: me.z, shield: (HEALS[e.id] || {}).sh > 0 }); } break;
      case "build":
        if (mine) { AUD.sfxBuildPlace(e.mat, true); camState(); G.punch.F.x -= 0.35; G.punch.P.x += 0.003; HUD.crosshairKick(0.2); }
        else if (dist(e.x, e.y, e.z) < 50) AUD.sfxBuildPlace(e.mat, false, dist(e.x, e.y, e.z));
        break;
      case "buildFail": if (mine) { AUD.sfxDenied(); HUD.toast(e.why === "mats" ? "Not enough materials — harvest with your pickaxe" : "Build piece needs support", 1.6); } break;
      case "reload": if (mine) AUD.sfxReload(false, e.wid); break;
      case "reloaded": if (mine) AUD.sfxReload(true, e.wid); break;
      case "dry": if (mine) { AUD.sfxDry(); HUD.toast("Out of ammo", 1); } break;
      case "swap": if (mine) AUD.sfxSwap(); break;
      case "jump": if (mine) AUD.sfxJump(); break;
      case "edit": if (mine) { AUD.sfxBuildEdit(); HUD.toast(`Wall edit: ${(e.editName || (e.door ? "Door" : "Solid")).toUpperCase()}`, 1.1); } break;
      case "repair":
        if (mine) { AUD.sfxBuildPlace(e.mat, true); HUD.toast(`Repaired ${(MATS[e.mat] && MATS[e.mat].name) || e.mat} (−${e.cost})`, 1.2); }
        break;
      case "buildDestroyed": spawnFX("buildBreak", { x: e.x, y: e.y + 1.5, z: e.z, mat: e.mat }); break;
      case "emote": if (mine) AUD.sfxEmote(e.id); break;
      case "slide": {
        if (mine) AUD.sfxSlide();
        if (dist(e.x, e.y, e.z) < 40) spawnFX("land", { x: e.x, y: e.y, z: e.z, power: 0.75, surf: SURF_OF[surfaceAt(W, e.x, e.z)] || "dirt" });
        break;
      }
      case "mantle": {
        if (mine) AUD.sfxMantle();
        if (dist(e.x, e.y, e.z) < 35) spawnFX("land", { x: e.x, y: e.y, z: e.z, power: 0.55, surf: SURF_OF[surfaceAt(W, e.x, e.z)] || "dirt" });
        break;
      }
      case "land": {
        if (mine) {
          if (e.skydive || (e.vy || 0) > 5) spawnFX("land", { x: e.x, y: e.y, z: e.z, power: e.skydive ? 1.6 : e.hard ? 1.4 : 0.6, surf: SURF_OF[surfaceAt(W, e.x, e.z)] || "grass" });
          feelLand(e.vy || 0, !!e.skydive);
          AUD.sfxLand(e.skydive ? 1 : clamp(((e.vy || 0) - 2) / 12, 0.1, 1));
          G.step.acc = 0;
        }
        break;
      }
      case "glide": if (mine) AUD.sfxGlider(e.open); break;
      case "pad": spawnFX("land", { x: e.x, y: e.y, z: e.z, power: 1.8, surf: "grass" }); if (dist(e.x, e.y, e.z) < 80) AUD.sfxLaunchPad(); break;
      default: break;
    }
  }
  evs.length = 0;
}

function onMeEliminated() {
  if (G.endTimer < 0 && !G.resultShown) {
    G.endTimer = 2.6;
    HUD.banner("ELIMINATED", G.me.eliminatedBy ? `by ${G.me.eliminatedBy}` : "Better luck next drop", 2.6);
    G.specId = G.me.lastAtk || 0;
  }
}
function onWin(e) {
  const me = G.me;
  if (e.pid === me.id && !G.resultShown) {
    HUD.banner("LAST DILL STANDING!", "Victory — you outlasted everyone", 4.5, "victory");
    AUD.sfxVictory();
    G.endTimer = 2.8;
    G.won = true;
  } else if (G.endTimer < 0 && !G.resultShown) G.endTimer = 1.2;
}

// ---------------------------------------------------------------------------------------------
// hit flash: a short additive burst on the target where my shot landed (pooled sprites, no allocations)
const FLASH = { pool: [], i: 0, tex: null };
const FLASH_COL = { hp: 0xffffff, shield: 0x7dd3fc, crit: 0xffe066, elim: 0xff6b6b };
function hitFlash(x, y, z, kind) {
  if (!R.scene) return;
  if (!FLASH.tex) {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.75)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    FLASH.tex = new THREE.CanvasTexture(c);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: FLASH.tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      m.visible = false; m.renderOrder = 9; m.userData.t = 0; m.userData.s = 1;
      R.scene.add(m); FLASH.pool.push(m);
    }
  }
  const m = FLASH.pool[FLASH.i++ % FLASH.pool.length], cp = R.camera.position;
  // pull it a little toward the camera so it isn't buried in the body
  const dx = cp.x - x, dy = cp.y - y, dz = cp.z - z, l = Math.hypot(dx, dy, dz) || 1, k = Math.min(0.45, l * 0.5) / l;
  m.position.set(x + dx * k, y + dy * k, z + dz * k);
  m.material.color.setHex(FLASH_COL[kind] || 0xffffff);
  m.userData.t = 0.11; m.userData.s = (kind === "crit" || kind === "elim" ? 1.25 : 0.85) * clamp(l / 12, 0.6, 2.2);
  m.visible = true;
}
function updateHitFlash(dt) {
  for (const m of FLASH.pool) {
    if (!m.visible) continue;
    m.userData.t -= dt;
    if (m.userData.t <= 0) { m.visible = false; continue; }
    const k = m.userData.t / 0.11;
    m.material.opacity = k; m.scale.setScalar(m.userData.s * (1.35 - 0.35 * k));
  }
}

// ---------------------------------------------------------------------------------------------
// actors: Brine Blimp mesh + character rigs
// render-time position: lerp between the last two sim ticks (alpha = accumulator / DT), plus the visual
// step-smoothing offset (stairs / ledges snap in the sim; the eye and the rig glide over ~0.1 s)
function interpPos(p, a, out) {
  out.x = p._px != null ? lerp(p._px, p.x, a) : p.x;
  out.y = p._py != null ? lerp(p._py, p.y, a) : p.y;
  out.z = p._pz != null ? lerp(p._pz, p.z, a) : p.z;
  out.so = p._so ? lerp(p._pso || 0, p._so, a) : 0;
}
function getProxy(p) {
  if (!p._proxy) p._proxy = Object.create(p);
  return p._proxy;
}
const _bus = { x: 0, y: 0, z: 0, vx: 0, vz: 0, active: false };
function syncActors(M, dt, a) {
  const cam = R.camera.position, me = G.me;
  const B = M.bus, bus = _bus;
  bus.x = lerp(G._bpx, B.x, a); bus.y = lerp(G._bpy, B.y, a); bus.z = lerp(G._bpz, B.z, a); bus.vx = B.vx; bus.vz = B.vz; bus.active = B.active;
  updateBattleBusMesh(G.busMesh, bus, dt);
  G.frameN++;
  G.rigBudget = 2;
  for (const p of M.players) {
    let rig = G.rigs.get(p.id);
    const pr = getProxy(p);
    interpPos(p, a, pr);
    pr.y += pr.so;
    // facing: my own character turns with the camera every frame (no 60 Hz stepping); others interpolate
    if (p === me && me.st !== "dead") { pr.yaw = G.yaw; pr.pitch = G.pitch; }
    else if (p._pyaw != null) pr.yaw = p._pyaw + wrapA(p.yaw - p._pyaw) * a;
    if (p.st === "bus") { if (rig) rig.root.visible = false; continue; }
    const dx = pr.x - cam.x, dz = pr.z - cam.z, dy = pr.y - cam.y;
    const d2 = dx * dx + dz * dz + dy * dy;
    const far = p === me ? 0 : d2;
    if (far > 300 * 300) { if (rig) rig.root.visible = false; continue; }
    if (p.st === "dead" && M.t - p.deathT > 3.0) { if (rig) rig.root.visible = false; continue; }
    if (!rig) {
      // building a rig is expensive (meshes + materials): at most 2 new rigs per frame (mine always), so 40
      // players leaving the Blimp at once don't freeze a frame for 100+ ms
      if (p !== me && G.rigBudget <= 0) continue;
      G.rigBudget--;
      const ld = p.loadout || S.loadout;
      rig = new CharacterRig(ld.skin, ld.pickaxe, ld.glider);
      R.scene.add(rig.root); G.rigs.set(p.id, rig); rig._acc = 0;
      G.prof.rigs++;
    }
    rig._acc = (rig._acc || 0) + dt;
    const every = d2 > 140 * 140 ? 4 : d2 > 70 * 70 ? 2 : 1;
    if (every > 1 && ((G.frameN + p.id) % every) !== 0 && rig.root.visible) continue;
    p.hideDead = M.t - p.deathT > 2.2;
    if (p === me && G.hitStop > 0 && p.st === "ground") {
      // harvest hit-stop: hold the pose for a couple of frames (the body still follows its position)
      rig.root.position.set(pr.x, pr.y, pr.z);
    } else {
      rig.update(pr, Sim.curSlotItem(p), rig._acc, M.t);
      rig._acc = 0;
    }
    // my own character vanishes in first-person scope view and when the camera is squeezed into it
    if (p === me && (G.scopedView || (G.cam && G.cam.near))) rig.root.visible = false;
  }
}

// ---------------------------------------------------------------------------------------------
// camera
function specTarget() {
  const M = G.M, me = G.me;
  if (me.st !== "dead") return me;
  const alive = M.players.filter((p) => p.st !== "dead");
  if (!alive.length) return me;
  let t = alive.find((p) => p.id === G.specId);
  if (!t) { t = alive.find((p) => p.id === me.lastAtk) || alive[0]; G.specId = t.id; }
  return t;
}
function cycleSpec(dir) {
  const M = G.M, me = G.me; if (!M || me.st !== "dead") return;
  const alive = M.players.filter((p) => p.st !== "dead"); if (!alive.length) return;
  const i = alive.findIndex((p) => p.id === G.specId);
  G.specId = alive[(i + dir + alive.length) % alive.length].id;
}

// Critically damped spring (implicit Euler: unconditionally stable at any dt, never overshoots).
// s = { x, v }; omega ~ 4.7 / (95% settle time in seconds).
function spring(s, target, omega, dt) {
  if (dt <= 0) return s.x;
  const f = 1 + 2 * dt * omega, oo = omega * omega, hoo = dt * oo, hhoo = dt * hoo, inv = 1 / (f + hhoo);
  const x = (f * s.x + dt * s.v + hhoo * target) * inv;
  s.v = (s.v + hoo * (target - s.x)) * inv;
  s.x = x;
  return x;
}
const spr = (x = 0) => ({ x, v: 0 });
function camState() {
  if (!G.cam) {
    G.cam = {
      dist: spr(3.6), sh: spr(0.85), lift: spr(0.32), head: spr(1.62), fov: spr(S.fov), coll: 1, collOut: spr(1), collHold: 0,
      land: spr(0), scoped: false, near: false, mode: "", wind: 0, lx: 0, ly: 0, lz: 0
    };
  }
  if (!G.rec) G.rec = { P: spr(), Y: spr(), tp: 0, ty: 0, rate: 7 };
  if (!G.punch) G.punch = { P: spr(), Y: spr(), F: spr(), R: spr() };
  return G.cam;
}
function resetFeel() {
  G.cam = null; G.rec = null; G.punch = null; camState();
  G.trauma = 0; G.hitStop = 0; G.harvest.combo = 0; G.step.acc = 0;
  G.cam.fov.x = S.fov; G.snapCam = true;
}
const aimFixOn = () => (G.aimFix != null ? !!G.aimFix : (G.locked || G.touch || G.pad.on));

// Crosshair target, computed every sim tick from the same ray the camera looks along: the trace starts at the
// point of the camera ray closest to the player's eye (so nothing behind the player counts) and includes other
// players. The sim then fires from the eye toward that point (Sim.aimVec), so what is under the crosshair is
// what gets hit, even with the over-the-shoulder offset. Aim recoil is folded in here (it never moves builds).
function computeAim(me, inp) {
  const A = G.aimT, C = camState();
  inp.aimOn = false; A.on = false;
  if (!G.M || me.st !== "ground" || !aimFixOn() || (G.test && G.test.yaw != null)) return;
  const yaw = G.yaw + G.rec.Y.x, pitch = clamp(G.pitch + G.rec.P.x, -1.5, 1.5);
  const f = Sim.aimDir(yaw, pitch);
  const ex = me.x, ey = Sim.eyeY(me), ez = me.z;
  let ox = ex, oy = ey, oz = ez;
  if (!G.scopedView) {
    const k = C.coll, rx = Math.cos(yaw), rz = -Math.sin(yaw);
    ox = me.x + (-f[0] * C.dist.x + rx * C.sh.x) * k;
    oy = me.y + C.head.x + (-f[1] * C.dist.x + C.lift.x) * k;
    oz = me.z + (-f[2] * C.dist.x + rz * C.sh.x) * k;
  }
  const t0 = Math.max(0, (ex - ox) * f[0] + (ey - oy) * f[1] + (ez - oz) * f[2]);
  const sx = ox + f[0] * t0, sy = oy + f[1] * t0, sz = oz + f[2] * t0;
  const h = Sim.aimTrace(G.M, me, sx, sy, sz, f[0], f[1], f[2], 320);
  const d = h ? h.dist : 320;
  A.x = sx + f[0] * d; A.y = sy + f[1] * d; A.z = sz + f[2] * d; A.kind = h ? h.kind : null; A.dist = t0 + d; A.on = true;
  inp.aimOn = true; inp.aimX = A.x; inp.aimY = A.y; inp.aimZ = A.z;
}

// smooth layered noise for trauma shake (amplitude = trauma^2: small kicks stay subtle, blasts rock you)
function shakeNoise(t, a, b, c) { return Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.3) * 0.3 + Math.sin(t * c + 2.1) * 0.1; }
const HEAVY = { pump: 1, tac: 0.7, bolt: 1, rpg: 1.2 };
// own-shot feel: aim recoil (kick + recovery), view punch, FOV punch, trauma, crosshair kick
function feelShot(wid) {
  camState();
  const w = WEAPONS[wid]; if (!w) return;
  const me = G.me, ads = me && me.ads ? 1 : 0, hv = HEAVY[wid] || 0;
  const kick = w.rec * (0.55 - 0.22 * ads), side = (Math.random() - 0.5) * w.rec * (0.4 - 0.15 * ads);
  G.rec.tp = Math.min(0.11, G.rec.tp + kick); G.rec.ty = clamp(G.rec.ty + side, -0.05, 0.05);
  G.rec.rate = hv ? 5.5 : 8.5;
  G.punch.P.x += w.rec * (0.7 + hv * 0.5) * (1 - ads * 0.4);
  G.punch.Y.x += (Math.random() - 0.5) * w.rec * 0.6;
  G.punch.R.x += (Math.random() - 0.5) * w.rec * (hv ? 1.6 : 0.6);
  G.punch.F.x += hv ? 2.6 : 0.45;
  G.trauma = Math.max(G.trauma, hv ? 0.3 + hv * 0.12 : 0.1);
  HUD.crosshairKick(hv ? 1 : 0.35);
}
function feelHurt(dmg, storm) {
  camState();
  const k = clamp(dmg / 40, 0.15, 1);
  if (storm) { G.trauma = Math.max(G.trauma, 0.16); return; }
  G.punch.P.x += 0.02 * k; G.punch.Y.x += (Math.random() - 0.5) * 0.035 * k; G.punch.R.x += (Math.random() - 0.5) * 0.04 * k;
  G.trauma = Math.max(G.trauma, 0.2 + 0.35 * k);
}
function feelLand(vy, skydive) {
  const C = camState();
  if (vy < 3.5 && !skydive) return;
  const s = skydive ? 1 : clamp((vy - 3.5) / 11, 0.12, 1);
  C.land.v -= 3.6 * s; // impulse: the camera dips ~0.1-0.15 m and springs back
  G.punch.P.x -= 0.012 * s;
  if (s > 0.45) G.trauma = Math.max(G.trauma, 0.22 * s);
}

const _cp = new THREE.Vector3();
const _pp = { x: 0, y: 0, z: 0, so: 0 };
const _ray = { x: 0, y: 0, z: 0 };
// Camera collision: probe the pivot -> camera segment with 5 rays (centre + near-plane corners) so thin edges
// don't make it flicker; props (tree crowns, crates) are ignored. Pull-in is instant, easing back out waits a
// beat (hysteresis) and then springs out, so the view never pops.
function cameraCollision(C, px, py, pz, ox, oy, oz, rx, rz, dt) {
  const len = Math.hypot(ox, oy, oz);
  if (len < 0.05) { C.coll = 1; return 1; }
  let f = 1;
  const off = [[0, 0], [0.24, 0.16], [-0.24, 0.16], [0.24, -0.16], [-0.24, -0.16]];
  for (let i = 0; i < off.length; i++) {
    const ex = ox + rx * off[i][0], ey = oy + off[i][1], ez = oz + rz * off[i][0];
    const l = Math.hypot(ex, ey, ez);
    const hit = raycastWorld(W, px, py, pz, ex / l, ey / l, ez / l, l + 0.25, { ignoreProps: true });
    if (hit) f = Math.min(f, clamp((hit.dist - 0.28) / l, 0.06, 1));
  }
  if (G.snapCam) { C.coll = f; C.collOut.x = f; C.collOut.v = 0; C.collHold = 0; return f; }
  if (f < C.coll - 0.001) { C.coll = f; C.collOut.x = f; C.collOut.v = 0; C.collHold = 0.14; }
  else {
    C.collHold -= dt;
    if (C.collHold <= 0) C.coll = Math.min(f, spring(C.collOut, f, 7, dt));
    else C.collOut.x = C.coll;
  }
  return C.coll;
}

function updateCamera(dt, a) {
  const cam = R.camera, M = G.M, C = camState();
  const me = specTarget(), own = me === G.me, st = me.st;
  // render.js asks for shake through R.shake (explosions); fold it into smooth trauma and drive it here
  if (R.shake > 0) { G.trauma = Math.max(G.trauma, Math.min(1, R.shake)); R.shake = 0; }
  interpPos(me, a, _pp);
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  let baseFov = S.fov * (aspect < 1 ? 1 + (1 - aspect) * 0.38 : 1);
  baseFov = Math.min(105, baseFov);
  const wpn = st === "ground" ? Sim.curWeapon(me) : null;
  let px = _pp.x, py = _pp.y + _pp.so, pz = _pp.z;
  let distT = 3.6, shT = 0.85, liftT = 0.32, headT = 1.62, fovT = baseFov, distW = 20, wind = 0;
  let scoped = false;
  const mode = st === "bus" ? "bus" : st === "fall" || st === "glide" ? "air" : "ground";
  if (st === "bus") {
    const B = M.bus;
    px = lerp(G._bpx, B.x, a); py = lerp(G._bpy, B.y, a) + 3.5; pz = lerp(G._bpz, B.z, a);
    distT = 34; shT = 0; liftT = 0; headT = 0; distW = 6;
  } else if (mode === "air") {
    // skydive / glide: pulled back, FOV widens and the view buffets with speed
    const sp = Math.hypot(me.vx || 0, me.vy || 0, me.vz || 0);
    headT = 1.1; shT = 0.55; liftT = 0.7; distW = 5;
    if (st === "fall") { distT = 7.2 + clamp((sp - 25) * 0.08, 0, 2.6); fovT = baseFov + 4 + clamp((sp - 22) * 0.45, 0, 14); wind = clamp((sp - 24) / 26, 0, 1) * 0.3; }
    else { distT = 9.5; fovT = baseFov + 2 + clamp((sp - 12) * 0.3, 0, 5); wind = 0.07; }
  } else {
    headT = me.sliding ? 0.88 : me.crouch ? 1.2 : 1.62; // sliding drops the view low to the ground
    const adsOn = own && me.ads && !me.buildMode && st === "ground";
    if (adsOn && wpn && WEAPONS[wpn.id].scope && (me.adsT || 0) > 0.55) {
      scoped = true; distT = 0; shT = 0; liftT = 0; fovT = baseFov / WEAPONS[wpn.id].zoom;
    } else {
      const zoom = wpn ? WEAPONS[wpn.id].zoom : 1.1;
      distT = adsOn ? 1.85 : me.buildMode ? 4.3 : me.sliding ? 3.35 : 3.6;
      shT = adsOn ? 0.58 : me.sliding ? 0.72 : 0.85; liftT = adsOn ? 0.14 : me.sliding ? 0.16 : 0.32;
      fovT = adsOn ? baseFov / (1 + (zoom - 1) * 0.85) : baseFov;
      // speed FOV kick: slide > tactical sprint > sprint
      if (!adsOn) { const sp = me.speed || 0; if (me.sliding) fovT += 8; else if (me.tacSprint && sp > 7.5) fovT += 6.5; else if (me.sprint && sp > 5.8) fovT += 5; }
      distW = 22;
    }
    if (st === "dead" && own) { distT = 5.5; liftT = 1.2; }
  }
  // springs: mode changes ease, ADS settles in ~0.2 s, crouch in ~0.25 s
  if (C.mode !== mode || G.snapCam) {
    if (G.snapCam || C.mode === "" || mode === "bus" || C.mode === "bus") { C.dist.x = distT; C.dist.v = 0; C.sh.x = shT; C.lift.x = liftT; C.head.x = headT; C.fov.x = fovT; C.fov.v = 0; }
    C.mode = mode;
  }
  if (scoped !== C.scoped) { C.scoped = scoped; if (scoped) { C.dist.x = 0; C.dist.v = 0; C.sh.x = 0; C.lift.x = 0; } }
  spring(C.dist, distT, distW, dt); spring(C.sh, shT, 20, dt); spring(C.lift, liftT, 20, dt); spring(C.head, headT, 19, dt);
  spring(C.fov, fovT, scoped ? 30 : st === "ground" ? 20 : 6, dt);
  spring(C.land, 0, 11, dt);
  C.land.x = clamp(C.land.x, -0.5, 0.2);
  // recoil (aim) and punch (visual) springs
  const RC = G.rec, P = G.punch;
  const rk = Math.exp(-dt * RC.rate); RC.tp *= rk; RC.ty *= rk;
  spring(RC.P, RC.tp, 42, dt); spring(RC.Y, RC.ty, 42, dt);
  spring(P.P, 0, 16, dt); spring(P.Y, 0, 16, dt); spring(P.R, 0, 13, dt); spring(P.F, 0, 10, dt);
  G.scopedView = scoped && own;
  // orientation: straight from yaw / pitch (raw mouse) + recoil; visual punch / shake added after the aim ray
  const yaw = G.yaw + (own ? RC.Y.x : 0), pitch = clamp(G.pitch + (own ? RC.P.x : 0), -1.5, 1.5);
  const f = Sim.aimDir(yaw, pitch), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const hx = px, hy = py + C.head.x + (own ? C.land.x : 0), hz = pz;
  let cx, cy, cz;
  if (scoped) {
    cx = _pp.x; cy = _pp.y + (me.sliding ? 0.92 : me.crouch ? 1.15 : 1.6); cz = _pp.z; C.coll = 1;
  } else {
    const ox = -f[0] * C.dist.x + rx * C.sh.x, oy = -f[1] * C.dist.x + C.lift.x, oz = -f[2] * C.dist.x + rz * C.sh.x;
    const k = st === "bus" ? 1 : cameraCollision(C, hx, hy, hz, ox, oy, oz, rx, rz, dt);
    cx = hx + ox * k; cy = hy + oy * k; cz = hz + oz * k;
    if (st !== "bus") { const gh = Math.max(0, terrainH(W, cx, cz)) + 0.3; if (cy < gh) cy = gh; }
  }
  G.snapCam = false;
  C.near = !scoped && own && st === "ground" && Math.hypot(cx - hx, cy - hy, cz - hz) < 0.75;
  // trauma shake: smooth noise, never white jitter; wind buffet while skydiving
  G.trauma = Math.max(0, G.trauma - dt * 1.7);
  C.wind += (wind - C.wind) * Math.min(1, dt * 3);
  const amp = Math.max(G.trauma * G.trauma, C.wind * C.wind), tt = performance.now() / 1000;
  const shP = amp * 0.03 * shakeNoise(tt, 31, 47, 71), shY = amp * 0.03 * shakeNoise(tt + 3.1, 27, 41, 67), shR = amp * 0.045 * shakeNoise(tt + 7.7, 23, 37, 59);
  cam.position.set(cx + rx * amp * 0.05 * shakeNoise(tt + 1.9, 29, 43, 61), cy + amp * 0.05 * shakeNoise(tt + 5.3, 33, 39, 53), cz + rz * amp * 0.05 * shakeNoise(tt + 1.9, 29, 43, 61));
  cam.rotation.order = "YXZ";
  cam.rotation.set(pitch + (own ? P.P.x : 0) + shP, yaw + (own ? P.Y.x : 0) + shY, (own ? P.R.x : 0) + shR);
  const fov = clamp(C.fov.x + (own ? P.F.x : 0), 10, 120);
  if (Math.abs(cam.fov - fov) > 0.005) { cam.fov = fov; cam.updateProjectionMatrix(); }
  G.camFov = fov;
  G.camPos.copy(cam.position);
  C.lx = cx; C.ly = cy; C.lz = cz;
  cam.updateMatrixWorld(true);
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
}

// ---------------------------------------------------------------------------------------------
// main loop
function loop(now) {
  requestAnimationFrame(loop);
  if (window.DN_HOLD_RAF || G.hold) { G.last = now; return; }
  const rdt = clamp((now - G.last) / 1000, 0, 0.5);
  G.last = now;
  frame(Math.min(rdt, 0.1), rdt);
}

function frame(dt, rdt) {
  const PR = G.prof, pf = PR.on, f0 = pf ? performance.now() : 0;
  G.frameDt = dt;
  const t = performance.now() / 1000;
  G.fpsAcc += rdt != null ? rdt : dt; G.fpsN++;
  if (G.fpsAcc >= 0.5) { G.fps = G.fpsN / G.fpsAcc; G.fpsAcc = 0; G.fpsN = 0; }
  pollGamepad();
  if (G.mode === "lobby") {
    lobbyUpdate(dt, t);
    updateEnvironment(dt, R.camera.position);
    syncWorldProps(G.lobbyM, dt);
    syncBuildMeshes(W, dt);
    setBuildGhost(null, null);
    renderFrame();
    return;
  }
  if (G.mode !== "game") return;
  const M = G.M, me = G.me;
  if (!G.paused) {
    G.acc += dt;
    let steps = 0;
    while (G.acc >= DT && steps < 8) { tick(); G.acc -= DT; steps++; }
    if (steps >= 8) G.acc = 0;
    if (pf) PR.sims += steps;
  }
  handleEvents(true);
  if (pf) PR.sim += performance.now() - f0;
  if (G.endTimer >= 0 && !G.paused) {
    G.endTimer -= dt;
    if (G.endTimer <= 0) { G.endTimer = -1; showResults(me.st !== "dead" && !!M.over && M.winner === me); }
  }
  render(dt);
  if (pf) { const ft = performance.now() - f0; PR.total += ft; PR.max = Math.max(PR.max, ft); PR.n++; }
}

// footsteps: one soft step per stride while running on the ground (surface-aware)
function footsteps(me, dt) {
  const S_ = G.step;
  if (me.st !== "ground" || !me.onGround || me.sliding || (me.speed || 0) < 1.1) { S_.acc = Math.min(S_.acc, 0.9); return; }
  S_.acc += me.speed * dt;
  const stride = me.sprint ? 2.2 : me.crouch ? 1.2 : 1.75;
  if (S_.acc < stride) return;
  S_.acc -= stride;
  const onTop = me.y > terrainH(W, me.x, me.z) + 0.35;
  const surf = onTop ? "hard" : (surfaceAt(W, me.x, me.z) || "grass");
  AUD.sfxStep(surf, me.crouch ? 0.35 : me.sprint ? 1 : 0.7);
}

const _hud = { dt: 0, yaw: 0, ping: null, hurt: 0, scoped: false, bloom: 0, promptHtml: "", weakPoint: null, stormK: 0, hint: "", kn: null, aim: null, fsa: false };
let _promptKey = "", _promptHtml = "", _hintKey = "", _hintTxt = "";
function render(dt) {
  const M = G.M, me = G.me, PR = G.prof, pf = PR.on;
  let t0 = pf ? performance.now() : 0, t1 = 0;
  const a = G.snap ? 1 : clamp(G.acc / DT, 0, 1);
  G.snap = false;
  G.hurt = Math.max(0, G.hurt - dt * 1.1);
  if (G.hitStop > 0) G.hitStop -= dt;
  updateCamera(dt, a);
  if (pf) { t1 = performance.now(); PR.cam += t1 - t0; t0 = t1; }
  const cp = R.camera.position;
  updateEnvironment(dt, cp);
  const st = updateStormMesh(M.storm, cp, dt);
  syncWorldProps(M, dt);
  syncBuildMeshes(M, dt);
  // build ghost (sim state, with the sim's facing hysteresis, so it never flickers between two slots)
  if (me.st === "ground" && me.buildMode) {
    const pv = Sim.previewBuild(M, me);
    if (pv) setBuildGhost(me.buildPiece, pv.slot, pv.valid); else setBuildGhost(null, null);
  } else setBuildGhost(null, null);
  syncActors(M, dt, a);
  updateHitFlash(dt);
  if (pf) { t1 = performance.now(); PR.actors += t1 - t0; t0 = t1; }
  footsteps(me, dt);
  // slide dust trail
  if (me.st === "ground" && me.sliding) {
    G.slideFxT -= dt;
    if (G.slideFxT <= 0) { G.slideFxT = 0.085; spawnFX("land", { x: me.x, y: me.y + 0.08, z: me.z, power: 0.45, surf: SURF_OF[surfaceAt(W, me.x, me.z)] || "dirt" }); }
  } else G.slideFxT = 0;
  // glide / skydive wind trail + wind audio
  if (me.st === "fall" || me.st === "glide") {
    const sp = Math.hypot(me.vx, me.vy, me.vz);
    if (G.frameN % 2 === 0) spawnFX("glide", { x: me.x, y: me.y + 0.8, z: me.z, vx: -me.vx, vy: -me.vy, vz: -me.vz });
    AUD.updateWind(true, sp);
  } else AUD.updateWind(false, 0);
  // HUD (interact lookup at 10 Hz; strings rebuilt only when their inputs change)
  G.interT -= dt;
  if (G.interT <= 0) { G.interT = 0.1; G.inter = me.st === "ground" && !me.buildMode ? Sim.bestInteract(M, me) : null; }
  const bi = G.inter && !(G.inter.target && (G.inter.target.gone || G.inter.target.opened)) ? G.inter : null;
  const pk = bi ? bi.label + "|" + bindOf("interact") : "";
  if (pk !== _promptKey) { _promptKey = pk; _promptHtml = bi ? `${kbdOf("interact")} ${esc(bi.label)}` : ""; }
  const hk = (me.buildMode ? 1 : 0) + "|" + me.mat + "|" + BIND_UI.rev;
  if (hk !== _hintKey) { _hintKey = hk; _hintTxt = hintText(me); }
  const H = _hud;
  H.dt = dt; H.yaw = G.yaw; H.ping = G.ping; H.hurt = G.hurt; H.scoped = isScoped(me) && G.scopedView; H.bloom = Sim.currentSpread(M, me);
  H.promptHtml = _promptHtml; H.weakPoint = me.weakPoint; H.stormK = me.st === "bus" || me.st === "dead" ? 0 : clamp(st.k, 0, 1);
  H.hint = _hintTxt; H.kn = keyName; H.aim = G.aimT; H.fsa = !!me.fsaReady;
  HUD.updateHUD(M, me, R.camera, H);
  if (pf) { t1 = performance.now(); PR.hud += t1 - t0; t0 = t1; }
  // minimap at 10 Hz, full map at 15 Hz (canvas redraws are the priciest HUD work)
  G.miniT -= dt;
  if (G.miniT <= 0) { G.miniT = 0.1; HUD.drawMinimap(M, me, G.yaw, G.ping); }
  if (G.mapOpen) { G.mapT -= dt; if (G.mapT <= 0) { G.mapT = 1 / 15; HUD.drawFullMap(M, me, G.yaw, G.ping); } } else G.mapT = 0;
  if (pf) { t1 = performance.now(); PR.mini += t1 - t0; t0 = t1; }
  renderFrame();
  if (pf) { t1 = performance.now(); PR.gl += t1 - t0; }
}
const keyName = (id) => codeName(bindOf(id));

// ---------------------------------------------------------------------------------------------
// test / debug API
function simSteps(n, fx) {
  const M = G.M; if (!M) return;
  for (let i = 0; i < n; i++) {
    tick();
    if (i % 120 === 119) handleEvents(false);
  }
  handleEvents(!!fx);
  G.acc = 0; G.snap = true;
}
const r1 = (v) => Math.round(v * 10) / 10;
function stateOf() {
  const M = G.M, me = G.me;
  const o = { mode: G.mode, quality: R.quality, fps: Math.round(G.fps), calls: R.info.calls, triangles: R.info.triangles, wins: S.wins, kills: S.kills, matches: S.matches, locked: G.locked, paused: G.paused, mapOpen: G.mapOpen, touch: G.touch };
  if (M && me) {
    Object.assign(o, {
      t: r1(M.t), alive: M.alive, over: M.over, winner: M.winner ? M.winner.name : null, builds: M.W.builds.size,
      me: {
        st: me.st, x: r1(me.x), y: r1(me.y), z: r1(me.z), hp: r1(me.hp), shield: r1(me.shield), stamina: r1(me.stamina), mats: { ...me.mats }, ammo: { ...me.ammo },
        slot: me.slot, buildMode: me.buildMode, piece: me.buildPiece, mat: me.mat, kills: me.kills, harvested: me.harvested, place: me.place, god: me.god,
        slots: me.slots.map((s) => (s ? (s.type === "weapon" ? `${s.id}:${s.rarity}:${s.mag}` : s.type === "heal" ? `${s.id}x${s.count}` : s.type) : null)),
        inStorm: me.inStorm, onGround: me.onGround, tacSprint: !!me.tacSprint, sliding: !!me.sliding, mantling: (me.mantleT || 0) > 0, adsT: r1(me.adsT), fsaReady: !!me.fsaReady,
        act: me.act ? me.act.kind : null, thanked: me.thanked, emote: me.emote, yaw: r1(me.yaw), pitch: r1(me.pitch)
      },
      bus: { x: r1(M.bus.x), z: r1(M.bus.z), y: M.bus.y, canJump: M.bus.canJump, active: M.bus.active },
      storm: { phase: M.storm.phase, state: M.storm.state, r: r1(M.storm.r), cx: r1(M.storm.cx), cz: r1(M.storm.cz), nr: r1(M.storm.nr), t: r1(M.storm.t), dps: M.storm.dps },
      botStates: M.players.filter((p) => p.bot).reduce((acc, p) => { acc[p.st] = (acc[p.st] || 0) + 1; return acc; }, {}),
      feed: Array.from(document.querySelectorAll("#killFeed .kfRow")).map((n) => n.textContent)
    });
  }
  return o;
}
function nearestProp(kind) {
  const me = G.me; let best = null, bd = 1e9;
  for (const p of W.props) { if (p.destroyed) continue; if (kind && p.kind !== kind) continue; const d = Math.hypot(p.x - me.x, p.z - me.z); if (d < bd) { bd = d; best = p; } }
  return best;
}
function faceTarget(x, y, z) {
  const me = G.me, dx = x - me.x, dz = z - me.z, dy = y - (me.y + 1.6);
  G.yaw = Math.atan2(-dx, -dz); G.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -1.4, 1.4);
}
function placeAt(x, z, y) {
  const me = G.me;
  me.x = x; me.z = z; me.y = y != null ? y : groundAt(W, x, z, terrainH(W, x, z) + 2);
  me.st = "ground"; me.onGround = true; me.vx = me.vy = me.vz = 0; me._px = me.x; me._py = me.y; me._pz = me.z;
  G.snap = true; G.snapCam = true;
}

window.DN = {
  S,
  state: stateOf,
  play(o = {}) { startMatch(o); return stateOf(); },
  title() { if (G.mode === "game") endMatchToLobby(); else toLobby(); return stateOf(); },
  lobby() { return this.title(); },
  frame(dt = 1 / 60, n = 1) { for (let i = 0; i < n; i++) frame(dt, dt); return stateOf(); },
  jumpBus() { const M = G.M, me = G.me; if (!M) return false; const ok = Sim.jumpFromBus(M, me, true); handleEvents(true); return ok; },
  thankDriver() { const M = G.M; if (!M) return false; const ok = Sim.thankBusDriver(M, G.me); handleEvents(true); return ok; },
  teleport(x, z, y) { if (!G.me) return; placeAt(x, z, y); },
  look(yaw, pitch) { G.yaw = yaw; if (pitch != null) G.pitch = clamp(pitch, -1.45, 1.45); if (G.me) { G.me.yaw = G.yaw; G.me.pitch = G.pitch; } },
  input(o) { G.test = o ? Object.assign({}, o) : null; },
  press(k) { if (k in G.E) G.E[k] = true; },
  give(wid, rarity = 2) {
    const me = G.me, w = WEAPONS[wid]; if (!w) return false;
    const it = Sim.makeWeaponItem(wid, rarity);
    let s = me.slots.findIndex((q, i) => i > 0 && !q); if (s < 0) s = 1;
    me.slots[s] = it; me.slot = s; me.buildMode = false;
    me.ammo[w.ammo] = Math.min(999, (me.ammo[w.ammo] || 0) + (w.ammo === "rockets" ? 8 : 150));
    return s;
  },
  giveHeal(id, n = 3) {
    const me = G.me; let s = me.slots.findIndex((q, i) => i > 0 && !q); if (s < 0) s = 5;
    me.slots[s] = Sim.makeHealItem(id, n); me.slot = s; me.buildMode = false; return s;
  },
  giveMats(n = 300) { const me = G.me; for (const m of MAT_LIST) me.mats[m] = Math.min(999, (me.mats[m] || 0) + n); return { ...me.mats }; },
  buildMode(on = true, piece) { const me = G.me; if (!me) return; if (piece) { me.buildPiece = piece; } if (!!on !== me.buildMode) { me.buildMode = !!on; } return me.buildMode; },
  placeBuild(piece, rot) {
    const M = G.M, me = G.me; if (piece) me.buildPiece = piece;
    const b = Sim.tryPlaceBuild(M, me, piece || me.buildPiece, rot != null ? rot : me.buildRot);
    handleEvents(true); return b ? { piece: b.piece, x: b.x, y: b.y, z: b.z, hp: b.hp, key: b.key } : null;
  },
  editWall(mode) { const M = G.M, me = G.me; const ok = Sim.tryEditBuild(M, me, null, mode == null ? null : mode); handleEvents(true); return ok; },
  repairBuild() { const M = G.M, me = G.me; const ok = Sim.repairBuild(M, me); handleEvents(true); return ok; },
  harvest(kind = "tree") {
    const M = G.M, me = G.me; const pr = nearestProp(kind) || nearestProp();
    if (!pr) return null;
    const a = Math.atan2(me.z - pr.z, me.x - pr.x);
    const px = pr.x + Math.cos(a) * (pr.r + 1.4), pz = pr.z + Math.sin(a) * (pr.r + 1.4);
    placeAt(px, pz); me.slot = 0; me.buildMode = false;
    const before = { ...me.mats }; let swings = 0;
    for (let i = 0; i < 14 && !pr.destroyed; i++) {
      faceTarget(pr.x + (pr.weakOff ? pr.weakOff.x : 0), pr.y + (pr.weakOff ? pr.weakOff.y : 1.2), pr.z + (pr.weakOff ? pr.weakOff.z : 0));
      G.test = Object.assign({}, G.test || {}, { fire: true });
      simSteps(30, true); swings++;
      G.test = Object.assign({}, G.test, { fire: false }); simSteps(6, true);
      if (me.mats.wood + me.mats.brick + me.mats.metal > before.wood + before.brick + before.metal + 20 && i >= 2) break;
    }
    G.test = null;
    return { kind: pr.kind, mat: pr.mat, before, after: { ...me.mats }, swings, destroyed: !!pr.destroyed };
  },
  openNearestChest() {
    const M = G.M, me = G.me; let best = null, bd = 1e9;
    for (const c of M.chests) { if (c.opened) continue; const d = Math.hypot(c.x - me.x, c.z - me.z); if (d < bd) { bd = d; best = c; } }
    if (!best) return null;
    const a = best.yaw || 0;
    placeAt(best.x + Math.sin(a) * 1.2, best.z + Math.cos(a) * 1.2, best.y);
    faceTarget(best.x, best.y + 0.4, best.z);
    G.E.interact = true; simSteps(2, true);
    simSteps(60, true);
    // gather every item that spilled near the chest
    let taken = 0;
    for (let k = 0; k < 14; k++) {
      const near = Sim.itemsNear(M, best.x, best.z, 7, []).filter((it) => !it.gone);
      if (!near.length) break;
      const it = near[0]; placeAt(it.x, it.z, it.y); G.E.interact = false;
      const inp = me.inp; inp.pick = it.uid; Sim.step(M, DT); taken++;
      handleEvents(true);
    }
    simSteps(10, true);
    return { opened: best.opened, taken, slots: stateOf().me.slots, ammo: { ...me.ammo }, mats: { ...me.mats } };
  },
  emote(id) { G.E.emote = id || S.loadout.emote; simSteps(2, true); return !!G.me.emote; },
  spawnSupplyDrop(x, z) { const M = G.M, me = G.me; const d = Sim.spawnSupplyDrop(M, x != null ? x : me.x + 12, z != null ? z : me.z + 12); handleEvents(true); return { x: d.x, z: d.z, y: d.y }; },
  step(n = 1) { simSteps(n, true); return stateOf(); },
  advance(sec, fx = false) { simSteps(Math.round(sec / DT), fx); return stateOf(); },
  god(on = true) { if (G.me) G.me.god = !!on; },
  forceVictory() { const M = G.M, me = G.me; if (!M) return false; Sim.forceVictory(M, me); handleEvents(false); HUD.banner("LAST DILL STANDING!", "Victory", 4, "victory"); AUD.sfxVictory(); showResults(true); return true; },
  spawnBotsNear(n = 2, d = 25) {
    const M = G.M, me = G.me; const out = [];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + 0.7, x = me.x + Math.cos(ang) * d, z = me.z + Math.sin(ang) * d;
      const p = Sim.addPlayer(M, "TargetDummy" + (i + 1), { bot: true });
      p.st = "ground"; p.onGround = true; p.x = x; p.z = z; p.y = groundAt(W, x, z, terrainH(W, x, z) + 2); p._px = p.x; p._py = p.y; p._pz = p.z;
      p.loadout = { skin: SKINS[(i + 1) % SKINS.length].id, pickaxe: "default", glider: "og_glider" };
      p.ai = null;
      out.push(p.id);
    }
    return out;
  },
  mapOpen(on) { toggleMap(on); return G.mapOpen; },
  // feel / perf probes
  prof(on) {
    const P = G.prof, n = Math.max(1, P.n);
    const out = { frames: P.n, avgFrameMs: +(P.total / n).toFixed(3), maxFrameMs: +P.max.toFixed(2), simMs: +(P.sim / n).toFixed(3), simSteps: P.sims, camMs: +(P.cam / n).toFixed(3), actorsMs: +(P.actors / n).toFixed(3), hudMs: +(P.hud / n).toFixed(3), miniMs: +(P.mini / n).toFixed(3), glMs: +(P.gl / n).toFixed(3), rigsBuilt: P.rigs | 0 };
    if (on != null) { Object.assign(P, { on: !!on, n: 0, sim: 0, cam: 0, actors: 0, hud: 0, mini: 0, gl: 0, total: 0, max: 0, sims: 0, rigs: 0 }); }
    return out;
  },
  aimFix(on) { G.aimFix = on == null ? null : !!on; return aimFixOn(); },
  cam() {
    const c = R.camera, C = G.cam || {};
    return { x: c.position.x, y: c.position.y, z: c.position.z, fov: c.fov, rx: c.rotation.x, ry: c.rotation.y, dist: C.dist && C.dist.x, coll: C.coll, land: C.land && C.land.x, trauma: G.trauma, recP: G.rec && G.rec.P.x, aim: { ...G.aimT } };
  },
  pause(on) { setPause(on); return G.paused; },
  openLocker, locker() { openLocker(); },
  setLoadout(o) { Object.assign(S.loadout, o); sanitizeLoadout(S.loadout); persist(); applyLobbyLoadout(); },
  quality(q) { S.quality = q; setQuality(q); persist(); },
  showResults(won) { showResults(!!won); },
  G, R, W: () => W
};

boot();
