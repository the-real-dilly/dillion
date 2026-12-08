// DILLY NITE - entry point: game loop, input (keyboard / mouse / gamepad / touch), cameras, lobby scene,
// character + Brine Blimp sync, event wiring (render FX / audio / HUD) and the window.DN test API.
import * as THREE from "three";
import { buildWorld, terrainH, groundAt, raycastWorld, surfaceAt, computeBuildSlot, poiAt } from "./world.js?v=20261208233859";
import * as Sim from "./sim.js?v=20261208233859";
import { initBots, updateBots } from "./bots.js?v=20261208233859";
import {
  R, createRenderer, setQuality, buildIslandScene, updateStormMesh, updateEnvironment, syncWorldProps,
  syncBuildMeshes, setBuildGhost, spawnFX, renderFrame, makeLobbyPineMesh
} from "./render.js?v=20261208233859";
import { CharacterRig, makeBattleBusMesh, updateBattleBusMesh, loadGunModels } from "./actors.js?v=20261208233859";
import * as HUD from "./hud.js?v=20261208233859";
import * as AUD from "./audio.js?v=20261208233859";
import {
  WEAPONS, HEALS, MATS, MAT_LIST, SKINS, PICKAXES, GLIDERS, EMOTES, LOADOUT_DEFAULT, POIS, BUILD_PIECES, GRID_H
} from "./data.js?v=20261208233859";
import { clamp, lerp, wrapA, fmtTime } from "./util.js?v=20261208233859";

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
  E: { jump: false, reload: false, interact: false, thank: false, edit: false, matNext: false, rot: false, drop: false, slot: -1, build: null, emote: null, mat: null },
  pad: { mx: 0, mz: 0, fire: false, ads: false, sprint: false, crouch: false, lx: 0, ly: 0, prev: [], on: false },
  tch: { mx: 0, mz: 0, fire: false, ads: false, sprint: false, stickId: null, lookId: null, lx: 0, ly: 0, adsToggle: false },
  test: null, acc: 0, snap: false, frameN: 0, last: 0, camPos: new THREE.Vector3(),
  camDist: 1, camFov: 76, hurt: 0, aimD: 60, recoilP: 0, recoilY: 0, slideFxT: 0,
  endTimer: -1, resultShown: false, won: false,
  specId: 0, fps: 60, fpsAcc: 0, fpsN: 0, miniT: 0, curQuality: S.quality, draft: null, prevInside: false, wasBus: false,
  statTimer: 0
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
// lobby stage: Chapter 1 Fortnite grassy cliff overlook + glowing holographic blue pad, stylized pines, hero lights, Battle Bus soaring behind
const _v3 = new THREE.Vector3(), _v3b = new THREE.Vector3(), _v3c = new THREE.Vector3();
function makeLobbyPadTex() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const g = c.getContext("2d");
  const rg = g.createRadialGradient(256, 256, 10, 256, 256, 250);
  rg.addColorStop(0, "#6be5ff"); rg.addColorStop(0.22, "#1c8ef2"); rg.addColorStop(0.58, "#0f429c"); rg.addColorStop(0.88, "#092159"); rg.addColorStop(1, "#38bdf8");
  g.fillStyle = rg; g.fillRect(0, 0, 512, 512);
  // Concentric blueprint tech circles & glowing geometric runes
  g.strokeStyle = "rgba(186, 238, 255, 0.62)"; g.lineWidth = 3;
  for (const r of [62, 118, 174, 218]) { g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke(); }
  // Dashed precision ring
  g.save(); g.setLineDash([14, 10]); g.strokeStyle = "rgba(125, 224, 255, 0.72)"; g.lineWidth = 3;
  g.beginPath(); g.arc(256, 256, 148, 0, Math.PI * 2); g.stroke(); g.restore();
  // Radial spokes
  g.strokeStyle = "rgba(155, 228, 255, 0.45)"; g.lineWidth = 2.5;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath(); g.moveTo(256 + Math.cos(a) * 62, 256 + Math.sin(a) * 62); g.lineTo(256 + Math.cos(a) * 218, 256 + Math.sin(a) * 218); g.stroke();
  }
  // Stylized geometric rune chevrons around the outer ring (174..214)
  g.strokeStyle = "rgba(210, 245, 255, 0.88)"; g.lineWidth = 3.2; g.lineCap = "round";
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.save(); g.translate(256 + Math.cos(a) * 196, 256 + Math.sin(a) * 196); g.rotate(a + Math.PI / 2);
    g.beginPath();
    if (i % 3 === 0) { g.moveTo(-7, 6); g.lineTo(0, -7); g.lineTo(7, 6); }
    else if (i % 3 === 1) { g.moveTo(-6, -5); g.lineTo(6, -5); g.moveTo(0, -5); g.lineTo(0, 7); g.moveTo(-5, 3); g.lineTo(5, 3); }
    else { g.moveTo(-6, 5); g.lineTo(-6, -6); g.lineTo(6, 5); g.lineTo(6, -6); }
    g.stroke(); g.restore();
  }
  g.strokeStyle = "#7dd3fc"; g.lineWidth = 8; g.beginPath(); g.arc(256, 256, 238, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
function makeLobbyTurfTex() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#3a8428"; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 220; i++) {
    const px = ((i * 73) % 256), py = ((i * 139) % 256), r = 10 + (i % 18);
    x.fillStyle = i % 3 === 0 ? "rgba(92, 168, 52, 0.28)" : (i % 3 === 1 ? "rgba(32, 84, 24, 0.24)" : "rgba(116, 178, 56, 0.18)");
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t;
}
function makeLobbyStage() {
  const grp = new THREE.Group();
  const SX = 30, SY = 152, SZ = -40;
  // Sculpted Chapter 1 grassy cliff overlook with painted meadow turf, granite rock clusters & instanced grass/flowers
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x626c78, roughness: 0.90, metalness: 0.04, flatShading: true });
  const rockDarkMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.94, metalness: 0.04, flatShading: true });
  const grassMat = new THREE.MeshStandardMaterial({ map: makeLobbyTurfTex(), roughness: 0.94, metalness: 0 });
  const cliff = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 2.35, 4.2, 14), rockDarkMat);
  cliff.position.set(SX + 0.3, SY - 2.28, SZ - 0.2);
  const turf = new THREE.Mesh(new THREE.CylinderGeometry(3.95, 3.7, 0.38, 18), grassMat);
  turf.position.set(SX + 0.3, SY - 0.22, SZ - 0.2);
  turf.receiveShadow = true;
  grp.add(cliff, turf);

  // Sculpted granite boulder clusters flanking the cliff overlook (clean layered stones, zero clipping caps)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  for (const [rx, ry, rz, sx, sy, sz, rot, dark] of [
    [-2.15, -0.05, -1.65, 0.80, 0.48, 0.68, 0.5, false],
    [-1.55, -0.14, -1.95, 0.42, 0.28, 0.40, 1.8, true],
    [2.22, -0.05, -1.52, 0.74, 0.46, 0.64, 1.3, false],
    [2.65, -0.14, -1.10, 0.38, 0.26, 0.36, 0.2, true],
    [-2.00, -0.08, 1.18, 0.62, 0.36, 0.56, 1.9, false],
    [2.58, -0.10, 0.38, 0.52, 0.32, 0.48, 2.2, true]
  ]) {
    const rk = new THREE.Mesh(rockGeo, dark ? rockDarkMat : rockMat);
    rk.position.set(SX + rx, SY + ry, SZ + rz); rk.scale.set(sx, sy, sz); rk.rotation.y = rot;
    rk.castShadow = rk.receiveShadow = true;
    grp.add(rk);
  }

  // Soft low instanced meadow grass tufts & wildflowers (only 2 draw calls instead of 234!)
  const tuftGeo = new THREE.BufferGeometry();
  const tPos = [], tNor = [], tCol = [];
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * Math.PI * 2 + 0.3, lean = 0.14, h = 0.18 + (b % 2) * 0.05;
    const bx = Math.cos(a) * 0.03, bz = Math.sin(a) * 0.03, tx = Math.cos(a) * lean, tz = Math.sin(a) * lean, sx2 = -Math.sin(a) * 0.032, sz2 = Math.cos(a) * 0.032;
    tPos.push(bx - sx2, 0, bz - sz2, bx + sx2, 0, bz + sz2, tx, h, tz);
    tNor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    tCol.push(0.24, 0.54, 0.16, 0.24, 0.54, 0.16, 0.42, 0.78, 0.24);
  }
  tuftGeo.setAttribute("position", new THREE.Float32BufferAttribute(tPos, 3));
  tuftGeo.setAttribute("normal", new THREE.Float32BufferAttribute(tNor, 3));
  tuftGeo.setAttribute("color", new THREE.Float32BufferAttribute(tCol, 3));
  const grassIM = new THREE.InstancedMesh(tuftGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, side: THREE.DoubleSide }), 96);
  const flGeo = new THREE.CircleGeometry(0.068, 6).rotateX(-Math.PI / 2);
  const flIM = new THREE.InstancedMesh(flGeo, new THREE.MeshStandardMaterial({ roughness: 0.72, side: THREE.DoubleSide }), 24);
  const lm = new THREE.Matrix4(), lq = new THREE.Quaternion(), ls = new THREE.Vector3(), lp = new THREE.Vector3(), lc = new THREE.Color(), lUp = new THREE.Vector3(0, 1, 0);
  let fi = 0;
  for (let i = 0; i < 96; i++) {
    const a = (i * 2.39996) + 0.15;
    const rad = 1.62 + ((i * 37) % 100) / 100 * 1.95;
    const gx = SX + Math.cos(a) * rad + 0.18, gz = SZ + Math.sin(a) * rad - 0.12;
    const sc = 0.75 + ((i * 19) % 10) * 0.065;
    lm.compose(lp.set(gx, SY - 0.04, gz), lq.setFromAxisAngle(lUp, a * 2.1), ls.set(sc, sc, sc));
    grassIM.setMatrixAt(i, lm);
    const gv = 0.85 + ((i * 13) % 10) * 0.03;
    grassIM.setColorAt(i, lc.setRGB(gv * 0.94, gv, gv * 0.88));
    if (i % 4 === 0 && fi < 24) {
      lm.compose(lp.set(gx, SY + 0.12, gz), lq.setFromAxisAngle(lUp, a), ls.set(1, 1, 1));
      flIM.setMatrixAt(fi, lm);
      flIM.setColorAt(fi, lc.setHex(fi % 3 === 0 ? 0xfde047 : 0xffffff));
      fi++;
    }
  }
  grassIM.instanceMatrix.needsUpdate = true; grassIM.instanceColor.needsUpdate = true;
  flIM.instanceMatrix.needsUpdate = true; flIM.instanceColor.needsUpdate = true;
  grp.add(grassIM, flIM);

  // Framing lush painterly multi-tiered pine trees on the outer edges (keeping the hero & island vista wide open!)
  for (const [tx, tz, sc, ry] of [[3.05, -2.15, 0.56, 0.45], [-2.95, -1.95, 0.52, 2.1]]) {
    const tree = makeLobbyPineMesh();
    tree.position.set(SX + tx, SY - 0.14, SZ + tz);
    tree.rotation.y = ry;
    tree.scale.setScalar(sc);
    grp.add(tree);
  }

  // Sleek circular Fortnite holographic royal-blue lobby pad with beveled metallic rim, glowing runes & rising energy aura
  const padRim = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.54, 0.17, 48), new THREE.MeshStandardMaterial({ color: 0x1c2b46, roughness: 0.34, metalness: 0.62 }));
  padRim.position.set(SX, SY + 0.02, SZ);
  padRim.receiveShadow = true;
  const padLowerGlow = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.024, 8, 56).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  padLowerGlow.position.set(SX, SY + 0.01, SZ);
  const padTop = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.30, 0.07, 48), new THREE.MeshStandardMaterial({ map: makeLobbyPadTex(), roughness: 0.28, metalness: 0.18, emissive: 0x0e58c8, emissiveIntensity: 0.32 }));
  padTop.position.set(SX, SY + 0.1, SZ);
  padTop.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.33, 0.036, 10, 56).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x56d9ff }));
  ring.position.set(SX, SY + 0.125, SZ);
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.016, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9be7ff }));
  innerRing.position.set(SX, SY + 0.142, SZ);
  // Low vertically fading holographic rim aura (0.44m tall, smooth zero fade at top)
  const auraC = document.createElement("canvas"); auraC.width = 16; auraC.height = 64;
  const ax = auraC.getContext("2d");
  const ag = ax.createLinearGradient(0, 0, 0, 64);
  ag.addColorStop(0, "rgba(56,189,248,0)"); ag.addColorStop(0.5, "rgba(56,189,248,0.16)"); ag.addColorStop(1, "rgba(125,211,252,0.52)");
  ax.fillStyle = ag; ax.fillRect(0, 0, 16, 64);
  const auraTex = new THREE.CanvasTexture(auraC);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.33, 0.44, 36, 1, true), new THREE.MeshBasicMaterial({ map: auraTex, transparent: true, opacity: 0.70, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.set(SX, SY + 0.34, SZ);
  grp.add(padRim, padLowerGlow, padTop, ring, innerRing, glow);

  // Rising glowing cyan energy spark motes drifting up from the holographic pad perimeter
  const spN = 32, spPos = new Float32Array(spN * 3), spSeed = new Float32Array(spN * 3);
  for (let i = 0; i < spN; i++) {
    const a = (i / spN) * Math.PI * 2 + (i % 5) * 0.17;
    const rad = 1.05 + (i % 7) * 0.05;
    spSeed[i * 3] = a; spSeed[i * 3 + 1] = rad; spSeed[i * 3 + 2] = (i * 0.31) % 1;
    spPos[i * 3] = SX + Math.cos(a) * rad; spPos[i * 3 + 1] = SY + 0.16; spPos[i * 3 + 2] = SZ + Math.sin(a) * rad;
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  const spTexC = document.createElement("canvas"); spTexC.width = 32; spTexC.height = 32;
  const sx2 = spTexC.getContext("2d");
  const sg2 = sx2.createRadialGradient(16, 16, 0, 16, 16, 15);
  sg2.addColorStop(0, "rgba(255,255,255,1)"); sg2.addColorStop(0.45, "rgba(125,211,252,0.75)"); sg2.addColorStop(1, "rgba(56,189,248,0)");
  sx2.fillStyle = sg2; sx2.fillRect(0, 0, 32, 32);
  const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(spTexC), size: 0.14, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  grp.add(sparks);

  // Balanced Fortnite lobby hero key + cool cyan rim lights (auto-hidden when grp.visible = false in-game)
  const lobbyKey = new THREE.PointLight(0xfff1d6, 0.62, 14, 1.5);
  lobbyKey.position.set(SX - 2.4, SY + 2.9, SZ + 3.2);
  const lobbyRim = new THREE.PointLight(0x38bdf8, 1.05, 12, 1.5);
  lobbyRim.position.set(SX + 2.4, SY + 2.3, SZ - 2.0);
  grp.add(lobbyKey, lobbyRim);

  R.scene.add(grp);
  const L = G.lobby = { grp, x: SX, y: SY + 0.14, z: SZ, rig: null, t: 0, ring, innerRing, padTop, glow, sparks, spSeed, emote: null, emoteLeft: 0, emoteEl: 0, gliderLeft: 0, nextEmote: 8, fake: null, busA: -1.42 };
  L.fake = { st: "ground", lobby: true, x: SX, y: L.y, z: SZ, yaw: 0.55, pitch: 0, speed: 0, vx: 0, vz: 0, onGround: true, crouch: false, ads: false, adsT: 0, emote: null, emoteT: 0, emoteElapsed: 0, recoil: 0 };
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
  f.lobby = true;
  f.yaw = -0.22 + Math.PI + 0.34 + Math.sin(L.t * 0.35) * 0.14;
  L.rig.update(f, null, dt, L.t);
  L.ring.rotation.y += dt * 0.65;
  if (L.padTop) L.padTop.rotation.y += dt * 0.16;
  if (L.innerRing) L.innerRing.rotation.y -= dt * 0.45;
  if (L.glow) L.glow.material.opacity = 0.66 + 0.18 * Math.sin(L.t * 3.0);
  if (L.sparks && L.spSeed) {
    const pos = L.sparks.geometry.attributes.position, sd = L.spSeed;
    for (let i = 0; i < pos.count; i++) {
      const a0 = sd[i * 3], r0 = sd[i * 3 + 1], ph0 = sd[i * 3 + 2];
      const cyc = (L.t * 0.38 + ph0) % 1;
      const a = a0 + L.t * 0.32;
      pos.setXYZ(i, L.x + Math.cos(a) * r0, L.y + 0.04 + cyc * 1.15, L.z + Math.sin(a) * r0);
    }
    pos.needsUpdate = true;
  }
  // Heroic Fortnite lobby camera: character framed clearly on right, sunlit island vista & flying Battle Bus behind!
  const cam = R.camera, w = window.innerWidth, h = window.innerHeight, portrait = w < h;
  const ang = -0.24 + Math.sin(L.t * 0.12) * 0.06;
  const dist = portrait ? 7.6 : 5.75;
  _v3.set(L.x + Math.sin(ang) * dist, L.y + (portrait ? 1.55 : 1.48), L.z + Math.cos(ang) * dist);
  cam.position.copy(_v3);
  const side = portrait ? 0.0 : -1.16;
  _v3b.set(L.x + Math.cos(ang) * side, L.y + (portrait ? 0.78 : 0.98), L.z - Math.sin(ang) * side);
  cam.lookAt(_v3b);
  cam.fov = portrait ? 48 : 37; cam.updateProjectionMatrix();
  G.camPos.copy(cam.position);
  // Iconic blue Battle Bus & balloon cruising across the sunlit sky behind the lobby overlook
  L.busA += dt * 0.045;
  const r = 235, bx = Math.cos(L.busA) * r, bz = Math.sin(L.busA) * r;
  const fake = { x: bx, y: 174, z: bz, vx: -Math.sin(L.busA), vz: Math.cos(L.busA), active: true };
  updateBattleBusMesh(G.busMesh, fake, dt);
}

// ---------------------------------------------------------------------------------------------
// game flow
function toLobby() {
  G.mode = "lobby";
  for (const id of ["hud"]) hide(id);
  show("titleScreen");
  hide("mapModal"); hide("summaryModal"); hide("pauseModal");
  G.mapOpen = false; G.paused = false;
  if (G.lobby) G.lobby.grp.visible = true;
  if (G.lobby && G.lobby.rig) G.lobby.rig.root.visible = true;
  document.body.classList.remove("in-game");
  if (R.stormMesh) R.stormMesh.visible = false;
  if (R.stormCap) R.stormCap.visible = false;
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
  G.paused = false; G.mapOpen = false; G.specId = 0; G.test = null; G.camDist = 1; G.aimD = 60; G.wasBus = false;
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
function lockPointer() {
  const c = $("c"); if (!c || G.touch) return;
  try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ }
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
const BIND_UI = { listening: null };
function buildBindUI() {
  const host = $("bindList"); if (!host) return;
  host.innerHTML = ACTIONS.map(([id, label]) => `<div class="bindRow"><span>${esc(label)}</span><button type="button" class="bindBtn" data-act="${id}">${esc(codeName(bindOf(id)))}</button></div>`).join("");
  host.querySelectorAll(".bindBtn").forEach((b) => b.addEventListener("click", () => startListen(b.dataset.act)));
  refreshBindUI();
}
function refreshBindUI() {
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
  if (is("fire") && me.st === "dead") cycleSpec(1);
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
  window.addEventListener("mousemove", (e) => {
    if (!G.locked || !acceptingInput()) return;
    const mx = clamp(e.movementX || 0, -300, 300), my = clamp(e.movementY || 0, -300, 300);
    const me = G.me, scoped = isScoped(me);
    const k = 0.0022 * S.sens * (scoped ? 0.35 : me.ads ? 0.7 : 1);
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
  btn("tFire", () => { if (G.me && G.me.st === "dead") cycleSpec(1); T.fire = true; }, () => { T.fire = false; });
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
  P.fire = bt(7) || (gp.buttons[7] && gp.buttons[7].value > 0.4);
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
  inp.mx = h.mx; inp.mz = h.mz; inp.fire = !!h.fire; inp.ads = !!h.ads; inp.sprint = !!h.sprint; inp.crouch = !!h.crouch;
  const t = G.test;
  inp.yaw = t && t.yaw != null ? t.yaw : G.yaw;
  inp.pitch = t && t.pitch != null ? t.pitch : G.pitch;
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
  const M = G.M, me = G.me;
  for (const p of M.players) { p._px = p.x; p._py = p.y; p._pz = p.z; }
  const B = M.bus; G._bpx = B.x; G._bpy = B.y; G._bpz = B.z;
  if (me.st !== "dead") feedInput(me);
  updateBots(M, DT);
  Sim.step(M, DT);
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
        if (e.by === me.id && e.pid !== me.id) { HUD.flashHitMarker(kind); AUD.sfxHit(e.shieldDmg > 0, e.head); }
        if (e.dmg > 0.5 && (e.by === me.id || e.pid === me.id) && dist(e.x, e.y, e.z) < 400) HUD.pushDamageNumber(e.x, e.y, e.z, e.dmg, e.storm ? "storm" : kind === "elim" ? "crit" : kind);
        if (e.pid === me.id) {
          G.hurt = Math.min(0.85, G.hurt + Math.min(0.5, (e.dmg || 0) / 55));
          R.shake = Math.max(R.shake, e.storm ? 0.05 : Math.min(0.4, (e.dmg || 0) / 120));
          if (!e.storm) {
            AUD.sfxHit(e.shieldDmg > 0, false);
            if (e.ax != null && e.az != null && (e.ax !== me.x || e.az !== me.z)) HUD.pushDamageDir(e.ax, e.az);
          }
        }
        break;
      }
      case "shieldBreak": {
        if (e.pid === me.id || e.by === me.id) AUD.sfxShieldBreak();
        if (e.by === me.id && e.pid !== me.id) HUD.toast("SHIELD CRACKED!", 1.3);
        break;
      }
      case "elim": {
        spawnFX("eliminate", { x: e.x, y: e.y, z: e.z });
        const d = dist(e.x, e.y, e.z);
        if (d < 140 || e.by === me.id) AUD.sfxElim();
        if (e.by === me.id && e.pid !== me.id) HUD.toast(`You eliminated ${nameOf(e.pid)}`, 2);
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
        if (mine) {
          const w = WEAPONS[e.wid];
          const rec = w ? (w.rec || 0.015) : 0.015;
          const adsScale = p.ads ? 0.65 : 1.0;
          G.recoilP = Math.min(0.11, G.recoilP + rec * 0.52 * adsScale);
          G.recoilY = clamp(G.recoilY + (Math.random() - 0.5) * rec * 0.35 * adsScale, -0.04, 0.04);
        }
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
        if (d < 300) AUD.sfxShot(e.wid, d);
        break;
      }
      case "explode": spawnFX("explosion", { x: e.x, y: e.y, z: e.z, r: e.r }); AUD.sfxRocketBoom(dist(e.x, e.y, e.z)); break;
      case "swing": if (mine) AUD.sfxSwing(); break;
      case "harvest": {
        spawnFX("harvest", { x: e.x, y: e.y, z: e.z, mat: e.mat, crit: e.crit });
        if (mine) { AUD.sfxHarvest(e.mat, e.crit); if (e.amt > 0) HUD.pushDamageNumber(e.x, e.y + 0.2, e.z, e.amt, e.crit ? "weak" : "hp"); }
        else if (dist(e.x, e.y, e.z) < 40) AUD.sfxHarvest(e.mat, false);
        break;
      }
      case "pickTerrain": spawnFX("impact", { x: e.x, y: e.y, z: e.z, nx: 0, ny: 1, nz: 0, surf: surfFor("terrain", e.x, e.z) }); if (mine) AUD.sfxHarvest("brick", false); break;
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
      case "build": if (dist(e.x, e.y, e.z) < 50) AUD.sfxBuildPlace(e.mat); break;
      case "buildFail": if (mine) HUD.toast(e.why === "mats" ? "Not enough materials — harvest with your pickaxe" : "Build piece needs support", 1.6); break;
      case "edit": {
        if (mine) {
          AUD.sfxBuildEdit();
          HUD.toast(`Wall → ${e.editName || (e.door ? "Door" : "Solid")}`, 1.1);
        }
        break;
      }
      case "repair": {
        if (mine) {
          AUD.sfxBuildPlace(e.mat);
          HUD.toast(`Repaired ${(MATS[e.mat] && MATS[e.mat].name) || e.mat} (-${e.cost})`, 1.2);
        }
        break;
      }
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
        if (mine) { spawnFX("land", { x: e.x, y: e.y, z: e.z, power: e.skydive ? 1.6 : e.hard ? 1.4 : 0.6, surf: SURF_OF[surfaceAt(W, e.x, e.z)] || "grass" }); if (e.hard || e.skydive) R.shake = Math.max(R.shake, 0.2); }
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
// actors: Brine Blimp mesh + character rigs
function interpPos(p, a, out) {
  out.x = p._px != null ? lerp(p._px, p.x, a) : p.x;
  out.y = p._py != null ? lerp(p._py, p.y, a) : p.y;
  out.z = p._pz != null ? lerp(p._pz, p.z, a) : p.z;
}
function getProxy(p) {
  if (!p._proxy) p._proxy = Object.create(p);
  return p._proxy;
}
function syncActors(M, dt, a) {
  const cam = R.camera.position, me = G.me;
  const B = M.bus;
  const bus = { x: lerp(G._bpx, B.x, a), y: lerp(G._bpy, B.y, a), z: lerp(G._bpz, B.z, a), vx: B.vx, vz: B.vz, active: B.active };
  updateBattleBusMesh(G.busMesh, bus, dt);
  G.frameN++;
  for (const p of M.players) {
    let rig = G.rigs.get(p.id);
    const pr = getProxy(p);
    interpPos(p, a, pr);
    if (p.st === "bus") { if (rig) rig.root.visible = false; continue; }
    const dx = pr.x - cam.x, dz = pr.z - cam.z, dy = pr.y - cam.y;
    const d2 = dx * dx + dz * dz + dy * dy;
    const far = p === me ? 0 : d2;
    if (far > 300 * 300) { if (rig) rig.root.visible = false; continue; }
    if (p.st === "dead" && M.t - p.deathT > 3.0) { if (rig) rig.root.visible = false; continue; }
    if (!rig) {
      const ld = p.loadout || S.loadout;
      rig = new CharacterRig(ld.skin, ld.pickaxe, ld.glider);
      R.scene.add(rig.root); G.rigs.set(p.id, rig); rig._acc = 0;
    }
    rig._acc = (rig._acc || 0) + dt;
    const every = d2 > 140 * 140 ? 4 : d2 > 70 * 70 ? 2 : 1;
    if (every > 1 && ((G.frameN + p.id) % every) !== 0 && rig.root.visible) continue;
    p.hideDead = M.t - p.deathT > 2.2;
    rig.update(pr, Sim.curSlotItem(p), rig._acc, M.t);
    rig._acc = 0;
    // my own character vanishes in first-person scope view
    if (p === me && G.scopedView) rig.root.visible = false;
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

const _cp = new THREE.Vector3();
const _pp = { x: 0, y: 0, z: 0 };
function updateCamera(dt, a) {
  const cam = R.camera, M = G.M, W_ = W;
  const me = specTarget();
  interpPos(me, a, _pp);
  const st = me.st;
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  let baseFov = S.fov * (aspect < 1 ? 1 + (1 - aspect) * 0.38 : 1);
  baseFov = Math.min(105, baseFov);
  let fovT = baseFov, dist = 3.6, shoulder = 0.85, lift = 0.3, headY = 1.65, scoped = false;
  // Smooth spring recovery on weapon recoil kick
  const recDecay = Math.exp(-dt * 12);
  G.recoilP *= recDecay;
  G.recoilY *= recDecay;
  let yaw = G.yaw + G.recoilY;
  let pitch = clamp(G.pitch + G.recoilP, -1.45, 1.45);
  if (G.me.st === "dead" && me !== G.me) { /* orbit spectate target with mouse */ }
  const wpn = st === "ground" ? Sim.curWeapon(me) : null;
  const ads = clamp(me.adsT || 0, 0, 1);
  let px = _pp.x, py = _pp.y, pz = _pp.z;
  let eyeX = px, eyeY, eyeZ = pz;
  if (st === "bus") {
    const B = M.bus;
    px = lerp(G._bpx, B.x, a); py = lerp(G._bpy, B.y, a) + 7.2; pz = lerp(G._bpz, B.z, a);
    dist = 33; shoulder = 4.6; lift = 5.4; eyeY = py;
    fovT = baseFov + 4;
  } else if (st === "fall" || st === "glide") {
    py += 1.1; dist = st === "fall" ? 8 : 10; shoulder = 0.7; lift = 0.5; eyeY = py;
    fovT = baseFov + (st === "fall" ? 8 : 2);
  } else {
    headY = me.sliding ? 0.88 : me.crouch ? 1.2 : 1.65;
    py += headY;
    eyeY = _pp.y + (me.sliding ? 0.92 : me.crouch ? 1.15 : 1.6);
    if (wpn && WEAPONS[wpn.id].scope && me.ads) { scoped = true; dist = 0; shoulder = 0; lift = 0; fovT = baseFov / WEAPONS[wpn.id].zoom; }
    else {
      const z = wpn ? WEAPONS[wpn.id].zoom : 1.1;
      dist = lerp(me.buildMode ? 4.4 : me.sliding ? 3.35 : 3.7, 1.9, ads);
      shoulder = lerp(me.sliding ? 0.72 : 0.9, 0.5, ads);
      lift = lerp(me.sliding ? 0.14 : 0.35, 0.15, ads);
      fovT = lerp(baseFov, baseFov / (1 + (z - 1) * 0.85), ads);
      if (me.sliding) fovT += 9;
      else if (me.tacSprint) fovT += 6.5;
      else if (me.sprint) fovT += 2.5;
    }
  }
  G.scopedView = scoped && me === G.me;
  G.camFov += (fovT - G.camFov) * Math.min(1, dt * 11);
  if (Math.abs(cam.fov - G.camFov) > 0.01) { cam.fov = G.camFov; cam.updateProjectionMatrix(); }
  const dir = Sim.aimDir(yaw, pitch);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  let cx = px - dir[0] * dist + rx * shoulder, cy = py - dir[1] * dist + lift, cz = pz - dir[2] * dist + rz * shoulder;
  if (dist > 0.01) {
    // collision: pull the camera toward the pivot if world geometry (terrain, buildings, builds) is in between
    let vx = cx - px, vy = cy - py, vz = cz - pz; const len = Math.hypot(vx, vy, vz) || 1;
    vx /= len; vy /= len; vz /= len;
    const hit = st === "bus" ? null : raycastWorld(W_, px, py, pz, vx, vy, vz, len + 0.3);
    let f = 1;
    if (hit) f = clamp((hit.dist - 0.4) / len, 0.08, 1);
    G.camDist = f < G.camDist ? f : G.camDist + (f - G.camDist) * Math.min(1, dt * 5);
    if (G.snapCam) { G.camDist = f; G.snapCam = false; }
    cx = px + vx * len * G.camDist; cy = py + vy * len * G.camDist; cz = pz + vz * len * G.camDist;
  }
  const gh = Math.max(0, terrainH(W_, cx, cz)) + 0.35;
  if (cy < gh && st !== "bus") cy = gh;
  cam.position.set(cx, cy, cz);
  // aim convergence: look at the point along the player's eye ray where the crosshair should land
  let tx, ty, tz;
  if (st === "ground" || st === "fall" || st === "glide") {
    let ad = 70;
    if (st === "ground") {
      const hh = raycastWorld(W_, eyeX, eyeY, eyeZ, dir[0], dir[1], dir[2], 120);
      ad = hh ? clamp(hh.dist, 6, 120) : 70;
    }
    G.aimD += (ad - G.aimD) * Math.min(1, dt * 8);
    tx = eyeX + dir[0] * G.aimD; ty = eyeY + dir[1] * G.aimD; tz = eyeZ + dir[2] * G.aimD;
  } else { tx = px; ty = py - 2; tz = pz; }
  if (dist < 0.01) { tx = cx + dir[0] * 50; ty = cy + dir[1] * 50; tz = cz + dir[2] * 50; }
  cam.lookAt(tx, ty, tz);
  G.camPos.copy(cam.position);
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
  }
  handleEvents(true);
  if (G.endTimer >= 0 && !G.paused) {
    G.endTimer -= dt;
    if (G.endTimer <= 0) { G.endTimer = -1; showResults(me.st !== "dead" && !!M.over && M.winner === me); }
  }
  render(dt);
}

function render(dt) {
  const M = G.M, me = G.me;
  const a = G.snap ? 1 : clamp(G.acc / DT, 0, 1);
  G.snap = false;
  G.hurt = Math.max(0, G.hurt - dt * 1.1);
  updateCamera(dt, a);
  const cp = R.camera.position;
  updateEnvironment(dt, cp);
  const st = updateStormMesh(M.storm, cp, dt);
  syncWorldProps(M, dt);
  syncBuildMeshes(M, dt);
  // build ghost
  if (me.st === "ground" && me.buildMode) {
    const pv = Sim.previewBuild(M, me);
    if (pv) setBuildGhost(me.buildPiece, pv.slot, pv.valid); else setBuildGhost(null, null);
  } else setBuildGhost(null, null);
  syncActors(M, dt, a);
  // slide dust trail puffs
  if (me.st === "ground" && me.sliding) {
    G.slideFxT -= dt;
    if (G.slideFxT <= 0) {
      G.slideFxT = 0.085;
      spawnFX("land", { x: me.x, y: me.y + 0.08, z: me.z, power: 0.45, surf: SURF_OF[surfaceAt(W, me.x, me.z)] || "dirt" });
    }
  } else G.slideFxT = 0;
  // glide / skydive wind trail + wind audio
  if (me.st === "fall" || me.st === "glide") {
    const sp = Math.hypot(me.vx, me.vy, me.vz);
    if (G.frameN % 2 === 0) spawnFX("glide", { x: me.x, y: me.y + 0.8, z: me.z, vx: -me.vx, vy: -me.vy, vz: -me.vz });
    AUD.updateWind(true, sp);
  } else AUD.updateWind(false, 0);
  // HUD
  const bi = me.st === "ground" && !me.buildMode ? Sim.bestInteract(M, me) : null;
  const scoped = isScoped(me);
  HUD.updateHUD(M, me, R.camera, {
    dt, yaw: G.yaw, ping: G.ping, hurt: G.hurt, scoped, bloom: Sim.currentSpread(M, me), fsa: !!me.fsaReady,
    promptHtml: bi ? `${kbdOf("interact")} ${esc(bi.label)}` : "", weakPoint: me.weakPoint
  });
  const tint = $("stormTint");
  if (tint) tint.style.opacity = me.st === "bus" || me.st === "dead" ? "0" : String(clamp(st.k, 0, 1).toFixed(2));
  G.miniT -= dt;
  if (G.miniT <= 0) { G.miniT = 0.09; HUD.drawMinimap(M, me, G.yaw, G.ping); }
  if (G.mapOpen) HUD.drawFullMap(M, me, G.yaw, G.ping);
  const eh = $("editHint"); if (eh) eh.textContent = hintText(me);
  const bp = $("busPrompt");
  if (bp && me.st === "dead") bp.classList.add("hidden");
  else if (bp && me.st === "bus") { const n = (id) => codeName(bindOf(id)); bp.textContent = M.bus.canJump ? `[${n("jump")}] JUMP FROM THE BLIMP · [${n("salute")}] SALUTE THE PILOT · [${n("map")}] MAP` : `[${n("salute")}] SALUTE THE PILOT · PREPARING DROP…`; }
  else if (bp && me.st === "fall") bp.textContent = bp.textContent.replace(/\[[^\]]*\] DEPLOY GLIDER/, `[${codeName(bindOf("jump"))}] DEPLOY GLIDER`);
  renderFrame();
}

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
  editWall() { const M = G.M, me = G.me; const ok = Sim.tryEditBuild(M, me); handleEvents(true); return ok; },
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
  pause(on) { setPause(on); return G.paused; },
  openLocker, locker() { openLocker(); },
  setLoadout(o) { Object.assign(S.loadout, o); sanitizeLoadout(S.loadout); persist(); applyLobbyLoadout(); },
  quality(q) { S.quality = q; setQuality(q); persist(); },
  showResults(won) { showResults(!!won); },
  G, R, W: () => W
};

boot();
