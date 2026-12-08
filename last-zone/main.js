// DILLION: LAST ZONE - entry point: game flow, input, cameras, event wiring, test API (window.LZ).
import * as THREE from "three";
import { buildWorld, terrainH, groundAt, raycast, POIS, SURF, surfaceAt, HALF, poiAt, SEA } from "./world.js";
import * as Sim from "./sim.js";
import { initBots, updateBots } from "./bots.js";
import { R, createRenderer, buildIsland, applyPreset, updateSun, updateWorld, renderFrame, setQuality } from "./render.js";
import { A, loadAssets, Avatar, STYLES, rivalStyle, getOperatorStyle, makePlaneMesh, updatePlaneMesh, planeCamera, makeItemMesh, makeCrateMesh, makeGun, makeGrenadeMesh, makeVMArms, poseVMArm, FORE, makeVehicleMesh, makeBuyStationMesh, makeContractMesh, makeLoadoutDropMesh, makeStrikeJetMesh, makeChopperMesh, updateChopperMesh } from "./actors.js";
import { FX, initFX, updateFX, impact, bodyHit, armorBreak, tracer, muzzle, shell, explosion, smokeCloud, landingDust, splash, redSmoke, slideDust, vehicleDamageSmoke, boostExhaust, boatWake, vaultSparks, chopperTrail } from "./fx.js";
import * as AUD from "./audio.js";
import * as HUD from "./hud.js";
import { WEAPONS, RARITY, RADIO, CALLSIGNS, AMMO, ITEMS, PERKS, LOADOUT_DEFAULTS, BUY_ITEMS, VEHICLES, CONTRACTS, DIFFICULTY, SEATS, OPERATOR_SKINS, WEAPON_CAMOS, CHALLENGES } from "./data.js";
import { clamp, lerp, wrapA, fmtTime, mulberry32 } from "./util.js";

const $ = (id) => document.getElementById(id);
const DT = Sim.DT;
// 50 rival bots per match (solo: you + 50; trios: you + 2 squad bots + 16 rival trios)
const BOTS_DEFAULT = 50;
const params = new URLSearchParams(location.search);

// ---------------------------------------------------------------------------------------------
// settings + career progression + custom loadout
const STORE = "dillion:lastzone";
const S = {
  sens: 1, adsSens: 0.75, fov: 72, invert: 0, master: 0.8, sfx: 0.9, music: 0.5,
  diff: "normal", quality: "high", time: "random", blood: 0, subs: 1,
  pickles: 0, wins: 0, best: 0, xp: 0, kills: 0, matches: 0,
  headshots: 0, contracts: 0, vaults: 0, choppers: 0, challenges: [],
  loadout: { ...LOADOUT_DEFAULTS }
};
try {
  const s = JSON.parse(localStorage.getItem(STORE) || "null");
  if (s && typeof s === "object") {
    const ld = s.loadout;
    Object.assign(S, s);
    if (!Array.isArray(S.challenges)) S.challenges = [];
    S.loadout = {
      primary: ld && WEAPONS[ld.primary] ? ld.primary : LOADOUT_DEFAULTS.primary,
      secondary: ld && WEAPONS[ld.secondary] ? ld.secondary : LOADOUT_DEFAULTS.secondary,
      perk: ld && PERKS[ld.perk] ? ld.perk : LOADOUT_DEFAULTS.perk,
      tactical: ld && (ld.tactical === "smoke" || ld.tactical === "stim") ? ld.tactical : LOADOUT_DEFAULTS.tactical,
      skin: ld && OPERATOR_SKINS[ld.skin] ? ld.skin : LOADOUT_DEFAULTS.skin,
      camo: ld && WEAPON_CAMOS[ld.camo] ? ld.camo : LOADOUT_DEFAULTS.camo
    };
  }
} catch (e) { /* storage blocked */ }
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* ignore */ } };
if (params.get("q") === "low" || params.get("q") === "high") S.quality = params.get("q");

// ---------------------------------------------------------------------------------------------
const G = {
  mode: "boot", M: null, me: null, av: new Map(), items: new Map(), crates: [], gren: new Map(), vehs: new Map(), buys: [], contracts: new Map(), drops: new Map(), strikeJets: new Map(), plane: null, demoPlane: null,
  squads: params.get("trios") != null || params.get("resurgence") != null, resurgence: params.get("resurgence") != null, buyOpen: false,
  yaw: 0, pitch: -0.1, camMode: "tp", keys: {}, mouse: { l: false, r: false }, crouch: false, paused: false, mapOpen: false, invOpen: false,
  acc: 0, timeScale: 1, spec: { idx: 0, free: false, x: 0, y: 60, z: 0, yaw: 0, pitch: -0.3 }, deadT: -1,
  resultsShown: false, resultsPending: false, resultsTimer: null, lobbyT: 0,
  testInput: null, hurt: 0, shake: 0, camRoll: 0, slideSide: 1, stepAcc: new Map(),
  lastFrame: performance.now(), fps: { acc: 0, n: 0, low: 0, locked: !!params.get("q") },
  camPos: new THREE.Vector3(), aimPt: new THREE.Vector3(), radioT: 0, vm: null, vmId: null, vmCamo: null, vmSkin: null, kick: 0,
  pingCd: 0, lastBTap: 0, lastMapTap: 0, frame: 0, smokeAcc: 0, vehSmokeAcc: 0,
  contractsDone: 0, pitWins: 0, trackedKills: 0, lastAliveCall: null, baseFov: null,
  chopperMesh: null, chopperTrailAcc: 0, padPrev: {}, padMenuPrev: {}, padActive: false,
  feel: { pp: 0, py: 0, fov: 0, land: 0, landV: 0, roll: 0, swX: 0, swY: 0, lastYaw: 0, lastPitch: 0, followY: null, air: false, airVy: 0, vmRoll: 0, lowT: 0 },
  touchMode: false, wasLocked: false, wantPauseOnUnlock: false,
  touchMove: { mx: 0, mz: 0, sprint: false }, touchHold: { fire: false, ads: false, use: false, plate: false, jump: false },
  ldDraft: null
};
window.LZ_G = G;

let W;
async function boot() {
  const bar = $("bootBar"), tip = $("bootTip");
  try { createRenderer($("c")); } catch (e) { fatal("WebGL is not available in this browser, so Zone Nine can't load."); return; }
  const T0 = performance.now(), lg = (m) => console.log("[LZ] " + m + " " + Math.round(performance.now() - T0) + "ms");
  tip.textContent = "Surveying the island…"; await frame();
  W = buildWorld(); bar.style.width = "15%"; await frame();
  tip.textContent = "Building Los Pepinos…"; await frame();
  lg("world"); buildIsland(W); lg("island"); bar.style.width = "35%"; await frame();
  initFX(); HUD.initHUD(W); HUD.updateOperatorStats(S);
  applyPreset(pickPreset()); setQuality(S.quality);
  tip.textContent = "Loading contractors and hardware…";
  try { await loadAssets((k) => { bar.style.width = (35 + k * 60) + "%"; }); } catch (e) { console.error(e); fatal("Could not load the character and weapon models (assets/). " + (e.message || e)); return; }
  bar.style.width = "100%"; lg("assets");
  G.plane = makePlaneMesh(); R.scene.add(G.plane); G.plane.visible = false;
  G.demoPlane = makePlaneMesh(); R.scene.add(G.demoPlane);
  // parked transport at the airfield + permanent Buy Stations
  const pp = makePlaneMesh(); const sp = W.special.parkedPlane; pp.position.set(sp.x, terrainH(W, sp.x, sp.z) + 3.4, sp.z); pp.rotation.y = sp.rot; R.scene.add(pp);
  if (W.buyStations) for (const bs of W.buyStations) { const m = makeBuyStationMesh(bs); R.scene.add(m); G.buys.push(m); }
  makePreview();
  bindUI(); bindInput(); bindTouch();
  $("boot").classList.add("hidden"); lg("ready");
  toTitle();
  requestAnimationFrame(loop);
  if (params.get("resurgence") != null) { G.squads = true; G.resurgence = true; startLobby(); }
  else if (params.get("play") != null || params.get("trios") != null) startLobby();
  if (params.get("range") != null) startRange();
}
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
function fatal(msg) { const f = $("fatal"); f.textContent = msg; f.classList.remove("hidden"); $("boot").classList.add("hidden"); }
function pickPreset() { if (S.time !== "random") return S.time; const r = Math.random(); return r < 0.5 ? "daylight" : r < 0.8 ? "golden" : "overcast"; }

// ---------------------------------------------------------------------------------------------
// operator preview on the title screen (scissor render after the post stack)
const PV = {}; window.LZ_PV = PV;
function rebuildPreview() {
  if (!PV.scene) return;
  if (PV.av) PV.av.dispose();
  const skinId = OPERATOR_SKINS[S.loadout.skin] ? S.loadout.skin : LOADOUT_DEFAULTS.skin;
  const camoId = WEAPON_CAMOS[S.loadout.camo] ? S.loadout.camo : LOADOUT_DEFAULTS.camo;
  const primId = WEAPONS[S.loadout.primary] ? S.loadout.primary : LOADOUT_DEFAULTS.primary;
  PV.av = new Avatar(getOperatorStyle(skinId), { scene: PV.scene });
  if (!PV.p) PV.p = fakePlayer();
  PV.p.loadout = { ...S.loadout, skin: skinId, camo: camoId };
  PV.p.inv.w[0] = { id: primId, r: 4, mag: WEAPONS[primId].mag, camo: camoId };
  const cardDesc = document.querySelector("#operator .card .d");
  if (cardDesc) {
    const skName = OPERATOR_SKINS[skinId] ? OPERATOR_SKINS[skinId].name : "Dilly Contractor";
    const cmName = WEAPON_CAMOS[camoId] ? WEAPON_CAMOS[camoId].name : "Factory Standard";
    cardDesc.textContent = `${skName} · ${cmName}`;
  }
}
function makePreview() {
  PV.scene = new THREE.Scene();
  PV.cam = new THREE.PerspectiveCamera(30, 0.6, 0.1, 50);
  PV.scene.add(new THREE.HemisphereLight(0xd8dce0, 0x3a3428, 0.6));
  const key = new THREE.DirectionalLight(0xffe2c0, 1.5); key.position.set(2, 3, 3); PV.scene.add(key);
  const rim = new THREE.DirectionalLight(0xff9a60, 1.4); rim.position.set(-3, 2, -2); PV.scene.add(rim);
  PV.p = fakePlayer();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 })); PV.scene.add(floor);
  rebuildPreview();
}
function fakePlayer() { return { st: "ground", x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, onGround: true, crouch: false, sprint: false, adsT: 0, lastShotT: -99, act: null, inv: { w: [null, null], slot: 0 }, moveSpd: 0, inp: { mz: 0 }, recP: 0, recY: 0 }; }
function renderPreview(dt, t) {
  if (!PV.av || G.mode !== "title" || !$("settings").classList.contains("hidden") || !$("help").classList.contains("hidden") || ($("loadoutModal") && !$("loadoutModal").classList.contains("hidden")) || ($("challengesModal") && !$("challengesModal").classList.contains("hidden"))) return;
  const w = window.innerWidth, h = window.innerHeight; if (w < 760) return;
  const pw = Math.min(380, w * 0.3), ph = Math.min(h * 0.7, pw * 1.7), px = w - pw - w * 0.04, py = h * 0.06 + 120;
  PV.p.yaw = Math.PI + 0.5 + Math.sin(t * 0.4) * 0.35; PV.p.adsT = (Math.sin(t * 0.5) > 0.6) ? 1 : 0; PV.p.pitch = 0.05;
  PV.av.update(PV.p, dt, t, true);
  PV.cam.aspect = pw / ph; PV.cam.updateProjectionMatrix(); PV.cam.position.set(0, 1.1, 4.6); PV.cam.lookAt(0, 0.95, 0);
  const r = R.renderer; const ac = r.autoClear; r.autoClear = false;
  r.setScissorTest(true); r.setScissor(px, h - py - ph, pw, ph); r.setViewport(px, h - py - ph, pw, ph); r.clearDepth();
  r.render(PV.scene, PV.cam);
  r.setScissorTest(false); r.setViewport(0, 0, w, h); r.autoClear = ac;
}

// ---------------------------------------------------------------------------------------------
// screens + custom loadout modal
function show(id, on) { const el = $(id); if (el) el.classList.toggle("hidden", !on); }
function flushEdges() { for (const k in EDGE) EDGE[k] = false; }
function toTitle() {
  clearMatch(); G.mode = "title"; applyPreset(S.time === "overcast" ? "overcast" : "golden");
  show("title", true); show("hud", false); show("results", false); show("lobby", false); show("pause", false);
  HUD.updateOperatorStats(S);
  rebuildPreview();
  AUD.radioStop(); AUD.musicStop(); document.exitPointerLock && document.exitPointerLock();
}
function clearMatch() {
  if (G.resultsTimer) { clearTimeout(G.resultsTimer); G.resultsTimer = null; }
  for (const a of G.av.values()) a.dispose(); G.av.clear();
  for (const m of G.items.values()) R.scene.remove(m); G.items.clear();
  for (const c of G.crates) R.scene.remove(c); G.crates = [];
  for (const m of G.gren.values()) R.scene.remove(m); G.gren.clear();
  for (const m of G.vehs.values()) R.scene.remove(m); G.vehs.clear();
  for (const m of G.contracts.values()) R.scene.remove(m); G.contracts.clear();
  for (const m of G.drops.values()) R.scene.remove(m); G.drops.clear();
  for (const arr of G.strikeJets.values()) for (const m of arr) R.scene.remove(m); G.strikeJets.clear();
  if (G.chopperMesh) { R.scene.remove(G.chopperMesh); G.chopperMesh = null; }
  G.chopperTrailAcc = 0; G.trackedKills = 0;
  if (G.vm) { R.vmScene.remove(G.vm); G.vm = null; G.vmId = null; } G.vmCamo = null;
  if (G.vmArms) { R.vmScene.remove(G.vmArms); G.vmArms = null; G.vmSkin = null; }
  R.vmPass.enabled = false;
  if (R.vaultDoors) {
    for (const vd of R.vaultDoors.values()) {
      if (vd.door) vd.door.rotation.y = 0;
      if (vd.statusMat) { vd.statusMat.color.setHex(0xff3b30); vd.statusMat.emissive.setHex(0xff3b30); }
    }
  }
  G.M = null; G.me = null; G.winnerName = null; G.lastAliveCall = null; G.plane.visible = false;
  G.resultsShown = false; G.resultsPending = false; G.deadT = -1;
  G.contractsDone = 0; G.pitWins = 0; G.wasLocked = false; G.baseFov = null;
  Object.assign(G.feel, { pp: 0, py: 0, fov: 0, land: 0, landV: 0, roll: 0, swX: 0, swY: 0, followY: null, air: false, airVy: 0, vmRoll: 0, lowT: 0 });
  HUD.clearPings(); G.spec.free = false; G.buyOpen = false; G.mapOpen = false; G.invOpen = false;
  G.keys = {}; G.mouse.l = G.mouse.r = false; G.crouch = false; flushEdges();
  show("buymenu", false); show("mapov", false); show("inventory", false); show("loadoutModal", false); show("challengesModal", false);
  document.body.classList.remove("in-veh");
  R.grade.uniforms.gas.value = 0; R.grade.uniforms.hurt.value = 0; $("gastint").style.opacity = 0; $("feed").innerHTML = "";
  $("toast").style.opacity = 0; HUD.H.toastT = 0;
}
function newMatch(o = {}) {
  clearMatch();
  applyPreset(o.preset || pickPreset());
  S.pickleThis = 0; G.watch = null;
  const mode = o.mode || "br";
  const resurgence = o.resurgence != null ? !!o.resurgence : !!G.resurgence;
  const squads = resurgence || (o.squads != null ? !!o.squads : !!G.squads);
  const M = G.M = Sim.createMatch(W, { seed: o.seed != null ? o.seed : (params.get("seed") ? +params.get("seed") : undefined), difficulty: o.difficulty || S.diff, mode, squads: mode === "br" && squads, resurgence: mode === "br" && resurgence });
  const me = G.me = Sim.addPlayer(M, "Dilly", { human: true, team: 1, loadout: { ...S.loadout } });
  if (M.mode === "br") initBots(M, o.bots != null ? o.bots : (params.get("bots") ? +params.get("bots") : BOTS_DEFAULT), o.difficulty || S.diff);
  else Sim.setupRange(M, me);
  G.yaw = me.yaw; G.pitch = -0.15;
  if (M.plane) { G.yaw = Math.atan2(-M.plane.dx, -M.plane.dz); }
  // avatars
  let ri = 0;
  for (const p of M.players) {
    const style = p.human ? getOperatorStyle(S.loadout.skin) : p.target ? STYLES.target : Sim.isAlly(me, p) ? STYLES.ally : rivalStyle(M.seed + 31 * ri++);
    G.av.set(p.id, new Avatar(style));
  }
  for (const c of M.crates) { const m = makeCrateMesh(c); R.scene.add(m); G.crates.push(m); }
  for (const v of M.vehicles) { const m = makeVehicleMesh(v.kind); m.position.set(v.x, v.y, v.z); m.rotation.y = v.yaw; R.scene.add(m); G.vehs.set(v.id, m); }
  for (const ct of M.contracts) { const m = makeContractMesh(ct); R.scene.add(m); G.contracts.set(ct.id, m); }
  handleEvents();
  G.plane.visible = !!M.plane; G.demoPlane.visible = false;
  return M;
}
function startLobby() {
  initAudioSafe();
  newMatch();
  G.mode = "lobby"; G.lobbyT = params.get("lobby") ? +params.get("lobby") : 20; show("title", false); show("lobby", true); show("hud", false);
  $("lobbyList").innerHTML = ""; G.lobbyShown = 0;
  AUD.radioStart();
  const songs = ['"Low Tide Shuffle" — the Pickled Pelicans', '"Dill With It" — Marisol & the Brine', '"Vinegar Sunset" — DJ Gherkin', '"Relish Ave After Dark" — Cucumber Heights Collective'];
  $("radioNow").textContent = songs[Math.floor(Math.random() * songs.length)];
}
function deploy() {
  if (!G.M) newMatch();
  if (G.me) G.me.loadout = { ...S.loadout };
  show("lobby", false); show("title", false); show("loadoutModal", false); show("challengesModal", false); show("hud", true);
  G.mode = "match"; AUD.radioStop(); AUD.musicStart();
  HUD.H.noSubs = !S.subs;
  radio(RADIO.plane[0]); setTimeout(() => G.mode === "match" && radio(RADIO.plane[1]), 4500);
  if (G.M.resurgence) {
    HUD.banner("ZONE NINE · RESURGENCE", "Squad: Dilly, Brine-2, Gherkin-3 · Auto-redeploy active", 4);
    setTimeout(() => G.mode === "match" && radio(RADIO.resurgenceOn), 7500);
  } else {
    HUD.banner(G.M.squads ? "ZONE NINE · TRIOS" : "ZONE NINE", (G.M.squads ? "Squad: Dilly, Brine-2, Gherkin-3 · " : "Jump when ready · ") + G.M.players.length + " contractors", 4);
  }
  if (!G.touchMode) lockPointer();
}
function startRange() {
  initAudioSafe();
  newMatch({ mode: "range", preset: "golden", squads: false, resurgence: false });
  G.mode = "range"; show("title", false); show("hud", true); show("lobby", false); show("loadoutModal", false); show("challengesModal", false);
  HUD.banner("PRACTICE RANGE", "All 12 guns & gear on the racks · targets 10 to 220 m", 4);
  if (!G.touchMode) lockPointer();
}
function openLoadoutModal() {
  G.ldDraft = { ...S.loadout };
  const ps = $("ldPrimary"), ss = $("ldSecondary");
  if (ps) { ps.value = G.ldDraft.primary; HUD.renderWeaponStats($("ldPrimStats"), ps.value); }
  if (ss) { ss.value = G.ldDraft.secondary; HUD.renderWeaponStats($("ldSecStats"), ss.value); }
  syncLoadoutButtons();
  HUD.renderArmoryCosmetics(S, G.ldDraft);
  show("loadoutModal", true);
  document.exitPointerLock && document.exitPointerLock();
}
function openChallengesModal() {
  HUD.renderChallenges(S);
  show("challengesModal", true);
  document.exitPointerLock && document.exitPointerLock();
}
function syncLoadoutButtons() {
  const d = G.ldDraft || S.loadout;
  for (const el of document.querySelectorAll("#ldPerks .ldChoice")) {
    const on = el.dataset.perk === d.perk;
    el.classList.toggle("on", on);
    el.setAttribute("aria-pressed", on ? "true" : "false");
  }
  for (const el of document.querySelectorAll("#ldTactical .ldChoice")) {
    const on = el.dataset.tac === d.tactical;
    el.classList.toggle("on", on);
    el.setAttribute("aria-pressed", on ? "true" : "false");
  }
}
function openBuyMenu() {
  if (!G.M || !G.me || G.me.st !== "ground") return;
  G.buyOpen = true;
  HUD.fillBuyMenu(G.M, G.me, doBuy, "Press 1–7 or click an item to purchase");
  show("buymenu", true);
  document.exitPointerLock && document.exitPointerLock();
}
function closeBuyMenu() {
  if (!G.buyOpen) return;
  G.buyOpen = false;
  show("buymenu", false);
  if (inGame() && !G.paused && !G.touchMode) lockPointer();
}
function doBuy(itemId) {
  if (!G.M || !G.me) return;
  const res = Sim.buyItem(G.M, G.me, itemId);
  if (res.ok) { handleEvents(false); }
  else AUD.sfxDry();
  HUD.fillBuyMenu(G.M, G.me, doBuy, res.msg);
}
function showResults(win) {
  if (G.resultsShown) return;
  G.resultsShown = true;
  G.resultsPending = false;
  if (G.resultsTimer) { clearTimeout(G.resultsTimer); G.resultsTimer = null; }
  closeBuyMenu();
  if (G.mapOpen) toggleMap(false);
  const M = G.M, me = G.me, n = M.players.filter((p) => !p.target && !p.pitBot).length;
  const place = win ? 1 : me.place || 1;
  $("resKicker").textContent = win ? "VICTORY" : "ELIMINATED";
  $("resPlace").innerHTML = `#${place}<small>/${n}</small>`;
  $("resLine").textContent = win ? (M.squads ? "Last squad standing" : "Last contractor standing") : place <= 5 ? "Top five. Close." : place <= 10 ? "Top ten finish" : "Back to the staging area";
  $("resKills").textContent = me.kills; $("resDmg").textContent = Math.round(me.dmg);
  $("resTime").textContent = fmtTime((me.st === "dead" ? me.deathT : M.t));
  $("resPickle").textContent = me.inv.pickle || S.pickleThis || 0;
  const killer = me.st === "dead" ? M.players.find((q) => q.id === me.killedBy) : null;
  const wn = M.over && !win && G.winnerName ? ` · Match won by ${G.winnerName}` : "";
  $("resNote").textContent = (win ? "The Dillion Group thanks you for your service." : killer ? `Eliminated by ${killer.name}${me.killWid ? " · " + (WEAPONS[me.killWid] ? WEAPONS[me.killWid].name : me.killWid === "gas" ? "the gas" : me.killWid) : ""}` : me.killWid === "gas" ? "Caught in the gas." : "") + wn;

  // Match XP breakdown & career persistence
  const xpRows = [];
  const placeXp = win ? 600 : place <= 3 ? 350 : place <= 5 ? 250 : place <= 10 ? 150 : 60;
  xpRows.push([`Placement (#${place})`, placeXp]);
  if (me.kills > 0) xpRows.push([`Eliminations (${me.kills} × 120)`, me.kills * 120]);
  const dmgXp = Math.round((me.dmg || 0) * 0.25);
  if (dmgXp > 0) xpRows.push([`Combat Damage (${Math.round(me.dmg)})`, dmgXp]);
  if (G.contractsDone > 0) xpRows.push([`Contracts Completed (${G.contractsDone} × 150)`, G.contractsDone * 150]);
  if (G.pitWins > 0) xpRows.push([`The Pit 1v1 Victory`, G.pitWins * 200]);
  if (win) xpRows.push(["Zone Nine Victory Bonus", 400]);
  const totalXp = xpRows.reduce((acc, [, v]) => acc + v, 0);

  S.xp = (S.xp || 0) + totalXp;
  const remKills = Math.max(0, (me.kills || 0) - (G.trackedKills || 0));
  if (remKills > 0) trackStat("kills", remKills);
  S.matches = (S.matches || 0) + 1;
  if (win) trackStat("wins", 1);
  S.best = S.best ? Math.min(S.best, place) : place;
  persist();
  HUD.updateOperatorStats(S);

  const rxEl = $("resXp");
  if (rxEl) {
    rxEl.innerHTML = xpRows.map(([k, v]) => `<div class="xpRow"><span>${k}</span><b>+${v} XP</b></div>`).join("")
      + `<div class="xpRow xpTotal"><span>Match Total</span><b>+${totalXp} XP</b></div>`;
  }
  const rk = HUD.getRankInfo(S.xp);
  if ($("resRank")) $("resRank").textContent = rk.label;
  if ($("resXpTxt")) $("resXpTxt").textContent = `${rk.curXp} / ${rk.nextXp} XP`;
  if ($("resXpFill")) $("resXpFill").style.width = rk.pct.toFixed(1) + "%";

  show("results", true); $("bSpectate").classList.toggle("hidden", M.over);
  document.exitPointerLock && document.exitPointerLock();
}

// ---------------------------------------------------------------------------------------------
// UI bindings
function bindUI() {
  $("bPlay").onclick = () => { G.squads = false; G.resurgence = false; AUD.sfxUI(); startLobby(); };
  $("bTrios").onclick = () => { G.squads = true; G.resurgence = false; AUD.sfxUI(); startLobby(); };
  if ($("bResurgence")) $("bResurgence").onclick = () => { G.squads = true; G.resurgence = true; AUD.sfxUI(); startLobby(); };
  $("bRange").onclick = () => { G.resurgence = false; AUD.sfxUI(); startRange(); };
  if ($("bLoadout")) $("bLoadout").onclick = () => { AUD.sfxUI(); openLoadoutModal(); };
  if ($("bLobbyLoadout")) $("bLobbyLoadout").onclick = () => { AUD.sfxUI(); openLoadoutModal(); };
  if ($("bChallenges")) $("bChallenges").onclick = () => { AUD.sfxUI(); openChallengesModal(); };
  if ($("bChalClose")) $("bChalClose").onclick = () => show("challengesModal", false);
  if ($("bLoadoutSave")) $("bLoadoutSave").onclick = () => {
    const ps = $("ldPrimary"), ss = $("ldSecondary");
    const d = G.ldDraft || { ...S.loadout };
    if (ps && WEAPONS[ps.value]) d.primary = ps.value;
    if (ss && WEAPONS[ss.value]) d.secondary = ss.value;
    if (!OPERATOR_SKINS[d.skin] || !HUD.isSkinUnlocked(OPERATOR_SKINS[d.skin], S)) d.skin = "contractor";
    if (!WEAPON_CAMOS[d.camo] || !HUD.isCamoUnlocked(WEAPON_CAMOS[d.camo], S)) d.camo = "standard";
    S.loadout = { ...d };
    if (G.me) {
      G.me.loadout = { ...S.loadout };
      if (G.av.has(G.me.id)) {
        G.av.get(G.me.id).dispose();
        G.av.set(G.me.id, new Avatar(getOperatorStyle(S.loadout.skin)));
      }
    }
    rebuildPreview();
    persist();
    show("loadoutModal", false);
    HUD.toast(`Loadout Saved · ${WEAPONS[S.loadout.primary].name} + ${PERKS[S.loadout.perk].name}`);
    AUD.sfxUI("ping");
  };
  if ($("bLoadoutClose")) $("bLoadoutClose").onclick = () => show("loadoutModal", false);
  for (const el of document.querySelectorAll("#ldPerks .ldChoice")) {
    el.addEventListener("click", () => {
      if (!G.ldDraft) G.ldDraft = { ...S.loadout };
      if (PERKS[el.dataset.perk]) G.ldDraft.perk = el.dataset.perk;
      syncLoadoutButtons();
      AUD.sfxUI();
    });
  }
  for (const el of document.querySelectorAll("#ldTactical .ldChoice")) {
    el.addEventListener("click", () => {
      if (!G.ldDraft) G.ldDraft = { ...S.loadout };
      if (el.dataset.tac === "smoke" || el.dataset.tac === "stim") G.ldDraft.tactical = el.dataset.tac;
      syncLoadoutButtons();
      AUD.sfxUI();
    });
  }
  if ($("ldSkins")) $("ldSkins").addEventListener("click", (e) => {
    const btn = e.target.closest("button.ldChoice");
    if (!btn || btn.disabled || btn.dataset.locked === "1") return;
    const id = btn.dataset.skin;
    if (!id || !OPERATOR_SKINS[id] || !HUD.isSkinUnlocked(OPERATOR_SKINS[id], S)) return;
    if (!G.ldDraft) G.ldDraft = { ...S.loadout };
    G.ldDraft.skin = id;
    HUD.renderArmoryCosmetics(S, G.ldDraft);
    AUD.sfxUI();
  });
  if ($("ldCamos")) $("ldCamos").addEventListener("click", (e) => {
    const btn = e.target.closest("button.ldChoice");
    if (!btn || btn.disabled || btn.dataset.locked === "1") return;
    const id = btn.dataset.camo;
    if (!id || !WEAPON_CAMOS[id] || !HUD.isCamoUnlocked(WEAPON_CAMOS[id], S)) return;
    if (!G.ldDraft) G.ldDraft = { ...S.loadout };
    G.ldDraft.camo = id;
    HUD.renderArmoryCosmetics(S, G.ldDraft);
    AUD.sfxUI();
  });
  $("bSettings").onclick = () => openSettings();
  $("bHelp").onclick = () => show("help", true);
  $("bHelpClose").onclick = () => show("help", false);
  $("bSetClose").onclick = () => { show("settings", false); persist(); };
  $("bDeploy").onclick = () => deploy();
  $("bLobbyBack").onclick = () => toTitle();
  $("bResume").onclick = () => { setPause(false); if (!G.touchMode) lockPointer(); };
  $("bPSettings").onclick = () => openSettings();
  $("bPHelp").onclick = () => show("help", true);
  $("bQuit").onclick = () => { setPause(false); toTitle(); };
  $("bBuyClose").onclick = () => closeBuyMenu();
  $("bReplay").onclick = () => { show("results", false); startLobby(); };
  $("bToTitle").onclick = () => toTitle();
  $("bSpectate").onclick = () => { show("results", false); if (!G.touchMode) lockPointer(); };
  const bind = (id, key, fmt, apply) => { const el = $(id), out = $("o" + id.slice(1)); el.value = S[key]; const upd = () => { S[key] = el.type === "range" ? +el.value : el.value; if (out) out.textContent = fmt ? fmt(S[key]) : S[key]; apply && apply(); persist(); }; el.oninput = upd; el.onchange = upd; if (out) out.textContent = fmt ? fmt(S[key]) : S[key]; };
  const pct = (v) => Math.round(v * 100) + "%";
  bind("sSens", "sens", (v) => (+v).toFixed(2)); bind("sAds", "adsSens", (v) => (+v).toFixed(2)); bind("sFov", "fov", (v) => v + "°");
  bind("sInv", "invert", null, () => { S.invert = +S.invert; });
  const vol = () => { AUD.AU.vol.master = S.master; AUD.AU.vol.sfx = S.sfx; AUD.AU.vol.music = S.music; AUD.applyVolumes(); };
  bind("sMaster", "master", pct, vol); bind("sSfx", "sfx", pct, vol); bind("sMusic", "music", pct, vol);
  bind("sDiff", "diff"); bind("sQual", "quality", null, () => { setQuality(S.quality); G.fps.locked = true; });
  bind("sTime", "time", null, () => { if (S.time !== "random") applyPreset(S.time); });
  bind("sBlood", "blood", null, () => { S.blood = +S.blood; }); bind("sSubs", "subs", null, () => { S.subs = +S.subs; HUD.H.noSubs = !S.subs; });
  vol();
}
function openSettings() { for (const [id, k] of [["sSens", "sens"], ["sAds", "adsSens"], ["sFov", "fov"], ["sInv", "invert"], ["sMaster", "master"], ["sSfx", "sfx"], ["sMusic", "music"], ["sDiff", "diff"], ["sQual", "quality"], ["sTime", "time"], ["sBlood", "blood"], ["sSubs", "subs"]]) $(id).value = S[k]; show("settings", true); }
function setPause(on) {
  G.paused = on;
  show("pause", on);
  if (on) {
    G.invOpen = false; show("inventory", false);
    if (G.mapOpen) { G.mapOpen = false; show("mapov", false); }
    G.keys = {}; G.mouse.l = G.mouse.r = false; flushEdges();
    document.exitPointerLock && document.exitPointerLock();
  }
}
function toggleMap(on) {
  const next = on != null ? !!on : !G.mapOpen;
  G.mapOpen = next;
  show("mapov", next);
  if (next) {
    G.invOpen = false; show("inventory", false);
    document.exitPointerLock && document.exitPointerLock();
    if (G.M && G.me) HUD.drawMap(G.M, G.me, G.yaw);
  } else if (inGame() && !G.paused && !G.buyOpen && !G.touchMode) {
    lockPointer();
  }
}
function inGame() { return (G.mode === "match" || G.mode === "range") && G.M; }
function lockPointer() { if (G.touchMode) return; const c = $("c"); try { if (c.requestPointerLock && !document.pointerLockElement) { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } } catch (e) { /* headless */ } }
function initAudioSafe() { try { AUD.initAudio(); AUD.AU.vol.master = S.master; AUD.AU.vol.sfx = S.sfx; AUD.AU.vol.music = S.music; AUD.applyVolumes(); } catch (e) { /* no audio */ } }

// ---------------------------------------------------------------------------------------------
// input
const EDGE = {};
function bindInput() {
  const c = $("c");
  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) return;
    const k = e.code; if (!G.keys[k]) EDGE[k] = true; G.keys[k] = true;
    initAudioSafe();
    if (k === "Tab" || k === "Space" || k.startsWith("Arrow")) e.preventDefault();
    if (!e.repeat && k === "KeyK") { AUD.setMute(!AUD.AU.muted); HUD.toast(AUD.AU.muted ? "Sound off" : "Sound on"); }
    if (!e.repeat && k === "KeyQ") { const q = R.quality === "high" ? "low" : "high"; setQuality(q); S.quality = q; persist(); G.fps.locked = true; HUD.toast("Quality: " + q.toUpperCase()); }
    if ($("loadoutModal") && !$("loadoutModal").classList.contains("hidden")) {
      if (k === "Escape") show("loadoutModal", false);
      return;
    }
    if ($("challengesModal") && !$("challengesModal").classList.contains("hidden")) {
      if (k === "Escape") show("challengesModal", false);
      return;
    }
    if (G.buyOpen) {
      if (k === "Escape" || k === "KeyE") { closeBuyMenu(); return; }
      const d = k.startsWith("Digit") ? +k.slice(5) - 1 : -1;
      if (d >= 0 && d < BUY_ITEMS.length) { doBuy(BUY_ITEMS[d].id); return; }
      return;
    }
    if (k === "Escape" && !e.repeat) {
      if (G.mapOpen) { toggleMap(false); return; }
      if (!$("settings").classList.contains("hidden")) { show("settings", false); persist(); return; }
      if (!$("help").classList.contains("hidden")) { show("help", false); return; }
      if (inGame() && !G.resultsShown) setPause(!G.paused);
      return;
    }
    if (!inGame()) return;
    if (k === "KeyM" && !G.paused && !e.repeat) { toggleMap(!G.mapOpen); return; }
    if (G.paused || G.mapOpen || e.repeat) return;
    if (k === "Tab") { G.invOpen = true; show("inventory", true); HUD.fillInventory(G.me); }
    if (k === "KeyV") { G.camMode = G.camMode === "tp" ? "fp" : "tp"; HUD.toast(G.camMode === "fp" ? "First person" : "Third person"); }
    if (k === "KeyC") {
      const me = G.me;
      if (me && (me.st === "ground" || me.st === "pit") && me.sprint && me.onGround && me.moveSpd > 5.0) {
        EDGE.Slide = true; G.crouch = false;
      } else G.crouch = !G.crouch;
    }
    if (k === "KeyJ" && G.me && G.me.st === "ground" && (G.me.airstrikes || 0) > 0 && G.aimHit) {
      Sim.triggerAirstrike(G.M, G.me, G.aimHit.x, G.aimHit.y, G.aimHit.z);
    }
    if (k === "KeyH" && G.me && G.me.st === "veh") AUD.sfxHorn();
    if (k === "KeyB") ping();
    if (G.me && G.me.st === "dead") {
      if (k === "ArrowRight" || k === "KeyD") G.spec.idx++;
      if (k === "ArrowLeft" || k === "KeyA") G.spec.idx--;
      if (k === "KeyF") { G.spec.free = !G.spec.free; if (G.spec.free) { G.spec.x = R.camera.position.x; G.spec.y = R.camera.position.y; G.spec.z = R.camera.position.z; } }
      if (k === "Enter" && G.resultsShown) show("results", true);
    }
  });
  window.addEventListener("keyup", (e) => { G.keys[e.code] = false; if (e.code === "Tab") { G.invOpen = false; show("inventory", false); } });
  window.addEventListener("blur", () => { G.keys = {}; G.mouse.l = G.mouse.r = false; G.invOpen = false; show("inventory", false); flushEdges(); });
  c.addEventListener("mousedown", (e) => {
    initAudioSafe();
    if (!inGame() || G.paused || G.buyOpen || G.mapOpen) return;
    if (!document.pointerLockElement && !G.touchMode) { lockPointer(); return; }
    if (e.button === 0) G.mouse.l = true; if (e.button === 2) G.mouse.r = true; if (e.button === 1) { e.preventDefault(); ping(); }
  });
  window.addEventListener("mouseup", (e) => { if (e.button === 0) G.mouse.l = false; if (e.button === 2) G.mouse.r = false; });
  c.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("mousemove", (e) => {
    if (!inGame() || G.paused || G.buyOpen || G.mapOpen) return;
    if ($("loadoutModal") && !$("loadoutModal").classList.contains("hidden")) return;
    if ($("challengesModal") && !$("challengesModal").classList.contains("hidden")) return;
    const locked = !!document.pointerLockElement;
    if (!locked && !(e.buttons & 3)) return;
    const me = G.me, ads = me && me.adsT > 0.5, w = me && Sim.curWeapon(me);
    const zoom = ads && w ? WEAPONS[w.id].zoom : 1;
    const k = 0.0022 * S.sens * (ads ? S.adsSens / zoom : 1);
    if (G.spec.free && me && me.st === "dead") { G.spec.yaw -= e.movementX * k; G.spec.pitch = clamp(G.spec.pitch - e.movementY * k, -1.5, 1.5); return; }
    G.yaw -= e.movementX * k; G.pitch = clamp(G.pitch - e.movementY * k * (S.invert ? -1 : 1), -1.45, 1.45);
  });
  c.addEventListener("wheel", (e) => { if (!inGame() || !G.me || G.buyOpen || G.paused || G.mapOpen) return; const s = ((G.me.inv.slot + (e.deltaY > 0 ? 1 : -1)) % 3 + 3) % 3; G.wheelSlot = s; }, { passive: true });
  $("mapC").addEventListener("mousedown", (e) => {
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    e.preventDefault();
    const [x, z] = HUD.mapToWorld(e.clientX, e.clientY, $("mapC").getBoundingClientRect());
    const now = performance.now();
    const danger = e.button === 2 || e.shiftKey || (now - G.lastMapTap < 400);
    G.lastMapTap = now;
    addPing(x, z, null, danger ? "danger" : "gold");
    if (G.M && G.me) HUD.drawMap(G.M, G.me, G.yaw);
  });
  $("mapC").addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement) { G.wasLocked = true; return; }
    if (G.wasLocked) {
      G.wasLocked = false;
      if (inGame() && !G.paused && !G.resultsShown && !G.mapOpen && !G.buyOpen && G.wantPauseOnUnlock) setPause(true);
    }
  });
  window.addEventListener("gamepadconnected", (e) => {
    G.padActive = true;
    HUD.toast("Controller connected: " + (e.gamepad && e.gamepad.id ? e.gamepad.id.slice(0, 28) : "Gamepad"), 2.5);
  });
}

// ---------------------------------------------------------------------------------------------
// mobile / touch controls
function bindTouch() {
  const enableTouch = () => {
    if (G.touchMode) return;
    G.touchMode = true;
    document.body.classList.add("touch-on");
    document.exitPointerLock && document.exitPointerLock();
  };
  if (typeof window !== "undefined" && ("ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0 || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches))) {
    enableTouch();
  }
  window.addEventListener("touchstart", () => enableTouch(), { passive: true, once: true });

  const stick = $("tStick"), knob = $("tKnob"), look = $("tLook");
  let stickId = null, lookId = null, lx = 0, ly = 0;

  if (stick && knob) {
    const updStick = (cx, cy) => {
      const r = stick.getBoundingClientRect();
      const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
      const maxR = r.width * 0.42;
      let dx = cx - ox, dy = cy - oy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = dx / dist * maxR; dy = dy / dist * maxR; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / maxR, ny = -dy / maxR;
      G.touchMove.mx = Math.abs(nx) < 0.14 ? 0 : clamp(nx, -1, 1);
      G.touchMove.mz = Math.abs(ny) < 0.14 ? 0 : clamp(ny, -1, 1);
      G.touchMove.sprint = ny > 0.72 && dist / maxR > 0.72;
    };
    const resetStick = () => {
      stickId = null;
      knob.style.transform = "";
      G.touchMove.mx = 0; G.touchMove.mz = 0; G.touchMove.sprint = false;
    };
    stick.addEventListener("touchstart", (e) => {
      enableTouch(); initAudioSafe();
      if (stickId != null) return;
      const t = e.changedTouches[0]; stickId = t.identifier;
      updStick(t.clientX, t.clientY); e.preventDefault();
    }, { passive: false });
    stick.addEventListener("touchmove", (e) => {
      for (const t of e.changedTouches) if (t.identifier === stickId) { updStick(t.clientX, t.clientY); e.preventDefault(); }
    }, { passive: false });
    stick.addEventListener("touchend", (e) => {
      for (const t of e.changedTouches) if (t.identifier === stickId) resetStick();
    }, { passive: true });
    stick.addEventListener("touchcancel", resetStick, { passive: true });
  }

  if (look) {
    look.addEventListener("touchstart", (e) => {
      enableTouch(); initAudioSafe();
      if (lookId != null || !inGame() || G.paused || G.mapOpen || G.buyOpen) return;
      const t = e.changedTouches[0]; lookId = t.identifier; lx = t.clientX; ly = t.clientY;
    }, { passive: true });
    look.addEventListener("touchmove", (e) => {
      if (!inGame() || G.paused || G.mapOpen || G.buyOpen) return;
      for (const t of e.changedTouches) {
        if (t.identifier !== lookId) continue;
        const dx = t.clientX - lx, dy = t.clientY - ly;
        lx = t.clientX; ly = t.clientY;
        const me = G.me, ads = me && me.adsT > 0.5, w = me && Sim.curWeapon(me);
        const zoom = ads && w ? WEAPONS[w.id].zoom : 1;
        const k = 0.0046 * S.sens * (ads ? S.adsSens / zoom : 1);
        G.yaw -= dx * k;
        G.pitch = clamp(G.pitch - dy * k * (S.invert ? -1 : 1), -1.45, 1.45);
        e.preventDefault();
      }
    }, { passive: false });
    const endLook = (e) => { for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null; };
    look.addEventListener("touchend", endLook, { passive: true });
    look.addEventListener("touchcancel", endLook, { passive: true });
  }

  const holdBtn = (id, onDown, onUp) => {
    const el = $(id); if (!el) return;
    el.addEventListener("touchstart", (e) => { enableTouch(); initAudioSafe(); el.classList.add("on"); onDown && onDown(); e.preventDefault(); }, { passive: false });
    const end = (e) => { el.classList.remove("on"); onUp && onUp(); e && e.preventDefault(); };
    el.addEventListener("touchend", end, { passive: false });
    el.addEventListener("touchcancel", end, { passive: false });
  };

  holdBtn("tFire", () => { G.touchHold.fire = true; }, () => { G.touchHold.fire = false; });
  const adsEl = $("tAds");
  if (adsEl) adsEl.addEventListener("touchstart", (e) => {
    enableTouch(); initAudioSafe();
    G.touchHold.ads = !G.touchHold.ads;
    adsEl.classList.toggle("on", G.touchHold.ads);
    e.preventDefault();
  }, { passive: false });
  holdBtn("tJump", () => { EDGE.Space = true; G.touchHold.jump = true; }, () => { G.touchHold.jump = false; });
  holdBtn("tCrouch", () => {
    const me = G.me;
    if (me && (me.st === "ground" || me.st === "pit") && me.sprint && me.onGround && me.moveSpd > 5.0) {
      EDGE.Slide = true; G.crouch = false;
    } else G.crouch = !G.crouch;
  });
  holdBtn("tReload", () => { EDGE.KeyR = true; });
  holdBtn("tUse", () => { EDGE.KeyE = true; G.touchHold.use = true; }, () => { G.touchHold.use = false; });
  holdBtn("tPlate", () => { EDGE.KeyX = true; G.touchHold.plate = true; }, () => { G.touchHold.plate = false; });
  holdBtn("tSwap", () => { if (G.me) G.wheelSlot = (G.me.inv.slot + 1) % 3; });
  holdBtn("tFrag", () => { EDGE.KeyG = true; });
  holdBtn("tSeat", () => { EDGE.KeyF = true; });
  holdBtn("tStim", () => { EDGE.Digit7 = true; });
  holdBtn("tMap", () => { if (inGame() && !G.paused) toggleMap(!G.mapOpen); });
  holdBtn("tPause", () => { if (inGame() && !G.resultsShown) setPause(!G.paused); });
}

function edge(k) { if (EDGE[k]) { EDGE[k] = false; return true; } return false; }
function ping() {
  if (!G.me || G.pingCd > 0) return;
  const now = performance.now();
  const danger = now - G.lastBTap < 450;
  G.lastBTap = now;
  const h = G.aimHit;
  if (h) addPing(h.x, h.z, h.y, danger ? "danger" : "gold");
}
function addPing(x, z, y, kind = "gold") {
  G.pingCd = 0.25;
  const py = y != null ? y : terrainH(W, x, z);
  if (kind === "danger" && HUD.H.pings.length && HUD.H.pings[HUD.H.pings.length - 1]._age < 0.6) {
    HUD.H.pings.pop();
  }
  HUD.H.pings.push({ x, z, y: py, kind, _age: 0 });
  if (HUD.H.pings.length > 3) HUD.H.pings.shift();
  if (G.M) G.M.squadPing = { x, z, kind, t: G.M.t };
  AUD.sfxUI("ping");
  if (kind === "danger") HUD.toast("DANGER PING — Squad alerted!", 1.8);
}

function activePad() {
  if (!navigator.getGamepads) return null;
  const pads = navigator.getGamepads();
  for (let i = 0; i < pads.length; i++) {
    const gp = pads[i];
    if (gp && gp.connected && gp.axes && gp.axes.length >= 4 && gp.buttons && gp.buttons.length >= 12) return gp;
  }
  return null;
}

function pollGamepadMenu() {
  const pad = activePad();
  if (!pad) return;
  G.padActive = true;
  const prev = G.padMenuPrev || (G.padMenuPrev = {});
  const p8 = !!(pad.buttons[8] && (pad.buttons[8].pressed || pad.buttons[8].value > 0.5));
  const p9 = !!(pad.buttons[9] && (pad.buttons[9].pressed || pad.buttons[9].value > 0.5));
  if (p9 && !prev[9]) {
    if ($("challengesModal") && !$("challengesModal").classList.contains("hidden")) show("challengesModal", false);
    else if ($("loadoutModal") && !$("loadoutModal").classList.contains("hidden")) show("loadoutModal", false);
    else if ($("settings") && !$("settings").classList.contains("hidden")) { show("settings", false); persist(); }
    else if ($("help") && !$("help").classList.contains("hidden")) show("help", false);
    else if (G.buyOpen) closeBuyMenu();
    else if (G.mapOpen) toggleMap(false);
    else if (!G.resultsShown) setPause(!G.paused);
  }
  if (p8 && !prev[8] && !G.paused && !G.buyOpen && !G.resultsShown) {
    toggleMap(!G.mapOpen);
  }
  prev[8] = p8;
  prev[9] = p9;
}

function pollGamepad(dt, me, inp, blocked) {
  const pad = activePad();
  if (!pad) return null;
  G.padActive = true;
  const prev = G.padPrev || (G.padPrev = {});
  const btn = (i) => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
  const trig = (i) => pad.buttons[i] ? (pad.buttons[i].value ?? (pad.buttons[i].pressed ? 1 : 0)) : 0;
  const edgeIdx = [];
  for (let i = 0; i < 16; i++) {
    const cur = btn(i);
    edgeIdx[i] = cur && !prev[i];
    prev[i] = cur;
  }
  if (blocked) return { mx: 0, mz: 0 };

  const dz = (v) => Math.abs(v) < 0.15 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.15) / 0.85);
  const mx = dz(pad.axes[0] || 0), mz = dz(-(pad.axes[1] || 0));
  const rxRaw = dz(pad.axes[2] || 0), ryRaw = dz(pad.axes[3] || 0);
  const rMag = Math.hypot(rxRaw, ryRaw);
  if (rMag > 0 && me.st !== "dead") {
    const rx = Math.sign(rxRaw) * rxRaw * rxRaw;
    const ry = Math.sign(ryRaw) * ryRaw * ryRaw;
    const ads = me.adsT > 0.5, w = Sim.curWeapon(me), zoom = ads && w ? WEAPONS[w.id].zoom : 1;
    let sensMul = 2.6 * S.sens * (ads ? S.adsSens / zoom : 1);
    if (me.st === "ground" || me.st === "pit" || Sim.isGunner(me)) {
      R.camera.getWorldDirection(_ray);
      const cx = R.camera.position.x, cy = R.camera.position.y, cz = R.camera.position.z;
      let bestQ = null, bestPerp = 1.4, bestDist = 85;
      for (const q of G.M.players) {
        if (q === me || Sim.isAlly(me, q) || q.st === "dead" || q.st === "plane") continue;
        const qx = q.x - cx, qy = q.y + 1.15 - cy, qz = q.z - cz;
        const fwd = qx * _ray.x + qy * _ray.y + qz * _ray.z;
        if (fwd < 1.5 || fwd > bestDist) continue;
        const px = cx + _ray.x * fwd - q.x, py = cy + _ray.y * fwd - (q.y + 1.15), pz = cz + _ray.z * fwd - q.z;
        const perp = Math.hypot(px, py, pz);
        if (perp < bestPerp) { bestPerp = perp; bestDist = fwd; bestQ = q; }
      }
      if (bestQ) {
        sensMul *= 0.68;
        const ex = me.x, ey = Sim.eyeY(me), ez = me.z;
        const dx = bestQ.x - ex, dy = (bestQ.y + 1.15) - ey, dzp = bestQ.z - ez;
        const ty = Math.atan2(-dx, -dzp), tp = Math.atan2(dy, Math.max(0.5, Math.hypot(dx, dzp)));
        G.yaw = wrapA(G.yaw + clamp(wrapA(ty - G.yaw), -0.18 * dt, 0.18 * dt));
        G.pitch = clamp(G.pitch + clamp(tp - G.pitch, -0.18 * dt, 0.18 * dt), -1.45, 1.45);
      }
    }
    G.yaw -= rx * sensMul * dt;
    G.pitch = clamp(G.pitch - ry * sensMul * 0.72 * (S.invert ? -1 : 1) * dt, -1.45, 1.45);
  }

  const inVeh = me.st === "veh" && !!me.veh;
  if (trig(7) > 0.25) inp.fire = true;
  if (trig(6) > 0.25) inp.ads = true;
  if (btn(10)) { inp.sprint = true; if (me.adsT > 0.65) inp.steady = true; }
  if (edgeIdx[0]) inp.jump = true;
  if (btn(0)) inp.handbrake = true;
  if (edgeIdx[1]) {
    if ((me.st === "ground" || me.st === "pit") && inp.sprint && me.onGround && me.moveSpd > 5.0) {
      inp.slide = true; G.crouch = false;
    } else G.crouch = !G.crouch;
  }
  if (edgeIdx[2]) {
    if (inVeh || Sim.bestInteract(G.M, me)) inp.interact = true;
    else inp.reload = true;
  }
  if (btn(2)) inp.holdE = true;
  if (edgeIdx[3] && !inVeh) inp.slot = (me.inv.slot + 1) % 3;
  if (edgeIdx[11]) {
    if (inVeh) inp.seatNext = -1;
    else inp.melee = true;
  }
  if (edgeIdx[4]) inp.heal = "plate";
  if (btn(4)) inp.plateHold = true;
  if (edgeIdx[5]) inp.throw = "frag";
  if (edgeIdx[12]) ping();
  if (edgeIdx[13] && me.st !== "veh") inp.throw = "smoke";
  if (edgeIdx[14]) inp.heal = "bandage";
  if (edgeIdx[15]) {
    if ((me.inv.stim || 0) > 0) inp.use = "stim";
    else inp.heal = "medkit";
  }
  return { mx, mz };
}

function humanInput(dt) {
  const me = G.me, inp = me.inp, K = G.keys;
  const blocked = G.paused || G.mapOpen || G.buyOpen || ($("loadoutModal") && !$("loadoutModal").classList.contains("hidden")) || ($("challengesModal") && !$("challengesModal").classList.contains("hidden"));
  if (blocked) flushEdges();
  // keyboard look fallback (guards blocked + respects invert & ADS zoom)
  if (!blocked) {
    const ads = me.adsT > 0.5, w = Sim.curWeapon(me), zoom = ads && w ? WEAPONS[w.id].zoom : 1;
    const lk = 2.0 * dt * S.sens * (ads ? S.adsSens / zoom : 1);
    if (K.ArrowLeft && me.st !== "dead") G.yaw += lk; if (K.ArrowRight && me.st !== "dead") G.yaw -= lk;
    if (K.ArrowUp) G.pitch = clamp(G.pitch + lk * 0.7 * (S.invert ? -1 : 1), -1.45, 1.45);
    if (K.ArrowDown) G.pitch = clamp(G.pitch - lk * 0.7 * (S.invert ? -1 : 1), -1.45, 1.45);
  }
  const kmx = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0), kmz = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0);
  inp.sprint = !blocked && (!!(K.ShiftLeft || K.ShiftRight) || G.touchMove.sprint);
  inp.steady = !blocked && !!(K.ShiftLeft || K.ShiftRight) && me.adsT > 0.65;
  inp.slide = !blocked && edge("Slide");
  inp.holdE = !blocked && (!!K.KeyE || G.touchHold.use);
  inp.handbrake = !blocked && (!!K.Space || G.touchHold.jump);
  inp.fire = !blocked && (G.mouse.l || !!K.Enter || G.touchHold.fire);
  inp.ads = !blocked && (G.mouse.r || !!K.Slash || G.touchHold.ads);
  if (!blocked && edge("Space")) inp.jump = true;
  if (!blocked && edge("KeyR")) inp.reload = true;
  if (!blocked && edge("KeyE")) inp.interact = true;
  const inVeh = me.st === "veh" && !!me.veh, driving = inVeh && !(me.seat > 0);
  if (!blocked && edge("KeyF")) { if (inVeh) inp.seatNext = -1; else inp.melee = true; } // in a vehicle F cycles seats
  if (driving) { for (let k = 0; k < 4; k++) if (!blocked && edge("Digit" + (k + 1))) inp.seatNext = k; } // the driver can't shoot: 1-4 pick a seat
  if (!blocked && edge("Digit1")) inp.slot = 0; if (!blocked && edge("Digit2")) inp.slot = 1; if (!blocked && edge("Digit3")) inp.slot = 2;
  if (G.wheelSlot != null) { inp.slot = blocked ? null : G.wheelSlot; G.wheelSlot = null; }
  if (!blocked && (edge("KeyX") || edge("Digit4"))) inp.heal = "plate";
  inp.plateHold = !blocked && (!!(K.KeyX || K.Digit4) || G.touchHold.plate);
  if (!blocked && edge("Digit5")) inp.heal = "bandage"; if (!blocked && edge("Digit6")) inp.heal = "medkit";
  if (!blocked && edge("Digit7")) inp.use = "stim";
  if (!blocked && edge("KeyG")) inp.throw = "frag"; if (!blocked && me.st !== "veh" && edge("KeyH")) inp.throw = "smoke";
  const padMove = pollGamepad(dt, me, inp, blocked);
  inp.mx = blocked ? 0 : clamp(kmx + G.touchMove.mx + (padMove ? padMove.mx : 0), -1, 1);
  inp.mz = blocked ? 0 : clamp(kmz + G.touchMove.mz + (padMove ? padMove.mz : 0), -1, 1);
  inp.crouch = G.crouch;
  if (inp.crouch && inp.sprint && inp.mz > 0) { G.crouch = false; inp.crouch = false; }
  // aim: from the eye toward what the crosshair is over (third-person parallax correction)
  let ay = G.yaw, ap = G.pitch;
  if ((me.st === "ground" || me.st === "pit" || Sim.isGunner(me)) && G.aimHit && G.camMode === "tp") {
    const ex = me.x, ey = Sim.eyeY(me), ez = me.z, dx = G.aimHit.x - ex, dy = G.aimHit.y - ey, dz = G.aimHit.z - ez, d = Math.hypot(dx, dz);
    if (Math.hypot(dx, dy, dz) > 2.5) { ay = Math.atan2(-dx, -dz); ap = Math.atan2(dy, d); }
  }
  inp.yaw = ay; inp.pitch = ap;
  if (G.testInput) { const t = G.testInput; for (const k in t) inp[k] = t[k]; if (t.yaw != null) G.yaw = t.yaw; if (t.pitch != null) G.pitch = t.pitch; }
}

function stepSimTick() {
  const M = G.M, me = G.me;
  const track = me && !G.testInput && me.st !== "dead";
  const preShotN = track ? me.shotN : 0;
  updateBots(M, DT);
  const preYaw = track ? me.inp.yaw : 0, prePitch = track ? me.inp.pitch : 0;
  Sim.step(M, DT);
  if (track && me.shotN !== preShotN) {
    G.yaw = wrapA(G.yaw + wrapA(me.yaw - preYaw));
    G.pitch = clamp(G.pitch + (me.pitch - prePitch), -1.45, 1.45);
  }
}

// ---------------------------------------------------------------------------------------------
// simulation stepping + events
function simSteps(seconds, fast) {
  const M = G.M; let n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    if (G.me && G.me.st !== "dead" && !fast) humanInput(DT);
    else if (G.me && G.testInput && G.me.st !== "dead") humanInput(DT);
    stepSimTick();
    if (fast && M.events.length > 2000) handleEvents(true);
  }
  handleEvents(fast);
}
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
function playerById(id) { return G.M.players.find((p) => p.id === id); }
function listenerDist(x, y, z) { return R.camera.position.distanceTo(_v.set(x, y, z)); }
function panOf(x, z) { const cam = R.camera; const a = Math.atan2(x - cam.position.x, z - cam.position.z); const cy = Math.atan2(-Math.sin(G.camYaw || 0), -Math.cos(G.camYaw || 0)); return clamp(Math.sin(a - cy) * -1, -1, 1) * 0.8; }
function radio(text) { if (!S.subs) return; HUD.subtitle(`<b>RADIO</b> ${text}`, 4.5); AUD.sfxRadioBlip(); }
function trackStat(stat, n = 1) {
  if (!stat || !n) return;
  S[stat] = (S[stat] || 0) + n;
  if (!Array.isArray(S.challenges)) S.challenges = [];
  for (const ch of CHALLENGES) {
    if (ch.stat === stat && !S.challenges.includes(ch.id) && S[stat] >= ch.goal) {
      S.challenges.push(ch.id);
      S.xp = (S.xp || 0) + (ch.xp || 0);
      AUD.sfxUI("kill");
      HUD.toast(`CHALLENGE COMPLETE · ${ch.name} (+${ch.xp} XP)`, 3.2);
    }
  }
  persist();
  HUD.updateOperatorStats(S);
  if ($("challengesModal") && !$("challengesModal").classList.contains("hidden")) HUD.renderChallenges(S);
}
function handleEvents(fast) {
  const M = G.M; if (!M) return; const me = G.me;
  for (const e of M.events) {
    switch (e.type) {
      case "item": if (!G.items.has(e.item.id)) { const m = makeItemMesh(e.item); m.visible = false; R.scene.add(m); G.items.set(e.item.id, m); } break;
      case "itemGone": { const m = G.items.get(e.item.id); if (m) { R.scene.remove(m); G.items.delete(e.item.id); } break; }
      case "crate": {
        const m = G.crates[e.crate.id];
        if (m) { m.userData.open = true; if (m.userData.glow) m.userData.glow.visible = false; }
        if (!fast && (e.pid === me.id || listenerDist(e.crate.x, e.crate.y, e.crate.z) < 28)) AUD.sfxCrateOpen();
        break;
      }
      case "pickup": if (e.pid === me.id && !fast) {
        AUD.sfxPickup(e.item.k);
        if (e.item.k === "weapon") HUD.toast(`${RARITY[e.item.r || 0].name} ${WEAPONS[e.item.w].name}`);
        else if (e.item.k === "cash") HUD.toast(`+$${e.item.n} Cash`);
        else if (e.item.k === "gasmask") HUD.toast("Gas Mask equipped (18s)");
        else if (e.item.k === "selfrev") HUD.toast("Self-Revive Kit equipped");
        else if (e.item.k === "stim") HUD.toast(`Stim Shot (${e.item.n || 1}) · Press 7`);
        else if (e.item.k === "keycard") HUD.toast("Vault Keycard acquired! Breach a Dillion Vault", 2.6);
      } break;
      case "pickle": if (e.pid === me.id) { S.pickles++; S.pickleThis = (S.pickleThis || 0) + 1; persist(); HUD.updateOperatorStats(S); radio(RADIO.pickle); HUD.banner("GOLDEN PICKLE", "Collected · " + S.pickles + " all-time", 3); } break;
      case "openBuy": if (e.pid === me.id && !fast) openBuyMenu(); break;
      case "buy": if (e.pid === me.id && !fast) AUD.sfxBuy(); break;
      case "uav": if ((e.pid === me.id || Sim.isAlly(me, playerById(e.pid))) && !fast) { AUD.sfxUav(); HUD.banner("UAV ONLINE", "Enemy contractors revealed on radar (25s)", 3); radio(RADIO.uav); } break;
      case "loadoutCall": {
        if (!G.drops.has(e.drop.id)) { const m = makeLoadoutDropMesh(e.drop); R.scene.add(m); G.drops.set(e.drop.id, m); }
        if (e.pid === me.id && !fast) { HUD.banner("LOADOUT INBOUND", "Watch for the red smoke flare", 3); radio(RADIO.loadout); }
        break;
      }
      case "freeLoadout": {
        if (e.drop && !G.drops.has(e.drop.id)) { const m = makeLoadoutDropMesh(e.drop); R.scene.add(m); G.drops.set(e.drop.id, m); }
        if (!fast) { AUD.sfxUav(); HUD.banner("FREE LOADOUT DROP", "Public supply crate inbound near safe zone", 3.5); radio(RADIO.freeLoadout); }
        break;
      }
      case "loadoutLand": {
        const m = G.drops.get(e.drop.id); if (m && m.userData.chute) m.userData.chute.visible = false;
        if (!fast) { landingDust(e.drop.x, e.drop.y, e.drop.z); redSmoke(e.drop.x, e.drop.y + 0.8, e.drop.z, 0xe5484d); }
        break;
      }
      case "loadoutClaim": {
        const m = G.drops.get(e.drop.id);
        if (m && e.drop.opened) { R.scene.remove(m); G.drops.delete(e.drop.id); }
        if (e.pid === me.id && !fast) {
          const ld = me.loadout || S.loadout || LOADOUT_DEFAULTS;
          const pName = WEAPONS[ld.primary]?.name || "Falcon-9";
          const sName = WEAPONS[ld.secondary]?.name || "Vandal-45";
          const pkName = PERKS[ld.perk]?.name || "Perk";
          AUD.sfxBuy();
          HUD.banner("CUSTOM LOADOUT", `${pName} + ${sName} · ${pkName}`, 3.2);
        }
        break;
      }
      case "airstrike": {
        if (!G.strikeJets.has(e.strike.id)) {
          const j1 = makeStrikeJetMesh(), j2 = makeStrikeJetMesh();
          R.scene.add(j1, j2);
          G.strikeJets.set(e.strike.id, [j1, j2]);
        }
        if (!fast) {
          AUD.sfxJetPass();
          HUD.banner("PRECISION AIRSTRIKE", "Twin jets inbound — clear the target zone!", 2.5);
          if (e.pid === me.id) radio(RADIO.airstrike);
        }
        break;
      }
      case "slide": if (!fast) {
        slideDust(e.x, e.y, e.z);
        if (e.pid === me.id) { AUD.sfxSlide(); G.slideSide = (me.inp && me.inp.mx >= 0) ? 1 : -1; }
      } break;
      case "mantle": if (!fast && e.pid === me.id) AUD.sfxLand(false); break;
      case "zipStart": if (!fast && e.pid === me.id) AUD.sfxZipline(); break;
      case "zipEnd": break;
      case "stim": if (!fast && e.pid === me.id) { AUD.sfxStim(); HUD.toast("Stim Active · +HP & Full Tac-Sprint", 1.8); } break;
      case "highAlert": if (!fast && e.pid === me.id) { HUD.highAlert(e.side); AUD.sfxHighAlert(); } break;
      case "maskBreak": if (!fast && e.pid === me.id) { AUD.sfxPlateBreak(); HUD.toast("Gas Mask depleted!"); } break;
      case "downed": if (!fast && e.pid === me.id) { closeBuyMenu(); AUD.sfxDown(); HUD.banner("DOWNED", me.selfRev ? "Hold E to Self-Revive!" : "Crawl to cover or teammate!", 3); } break;
      case "revived": if (!fast && (e.pid === me.id || e.by === me.id)) { AUD.sfxHeal(); HUD.banner("REVIVED", e.self ? "Self-Revive complete" : "Back in the fight!", 2.5); } break;
      case "redeploy": if (!fast) { HUD.banner("SQUAD REDEPLOY", "Teammate parachuting back into Zone Nine!", 3); } break;
      case "vehEnter": if (e.pid === me.id && !fast) {
        closeBuyMenu();
        if (!e.seat) { G.yaw = me.veh ? me.veh.yaw : G.yaw; HUD.toast("Driving " + VEHICLES[e.kind].name + (VEHICLES[e.kind].seats > 1 ? " · F switch seat" : "")); }
        else HUD.toast(VEHICLES[e.kind].name + " · " + SEATS[e.kind][e.seat].n + " — fire at will · F switch seat");
      } break;
      case "seat": if (e.pid === me.id && !fast && me.veh) { if (!e.seat) G.yaw = me.veh.yaw; HUD.toast(SEATS[me.veh.kind][e.seat].n + " seat"); AUD.sfxUI("ping"); } break;
      case "boatBeach": if (!fast && listenerDist(e.x, e.y, e.z) < 60 && (!G.lastBeachT || performance.now() - G.lastBeachT > 400)) { G.lastBeachT = performance.now(); AUD.sfxBoatBeach(clamp(e.hard / 15, 0.2, 1)); splash(e.x, e.y + 0.2, e.z); } break;
      case "vehExit": if (e.pid === me.id && !fast) HUD.toast("Exited vehicle"); break;
      case "vehBoom": {
        const vm = G.vehs.get(e.vid);
        if (vm) vm.traverse((o) => { if (o.isMesh && o.material && o.material.color) { o.material = o.material.clone(); o.material.color.setHex(0x1b1a18); } });
        break;
      }
      case "contractStart": {
        const cm = G.contracts.get(e.ctId); if (cm) cm.visible = false;
        if (e.pid === me.id && !fast) {
          AUD.sfxUI("alert");
          HUD.banner(CONTRACTS[e.contract.kind].name.toUpperCase(), "Complete for $" + e.contract.reward, 3);
          const line = RADIO.contractStart && RADIO.contractStart[e.contract.kind];
          if (line) radio(line);
        }
        break;
      }
      case "bountyHunted": if (!fast && e.pid === me.id) { AUD.sfxHighAlert(); HUD.banner("BOUNTY TARGET", "A rival squad is hunting your position", 3.2); radio(RADIO.bountyHunted); } break;
      case "contractStep": if (e.pid === me.id && !fast) { AUD.sfxBuy(); HUD.toast(`Scavenger crate ${e.stage}/${e.total} (+$400)`); } break;
      case "contractDone":
        if (e.pid === me.id || Sim.isAlly(me, playerById(e.pid))) G.contractsDone++;
        if (e.pid === me.id) trackStat("contracts", 1);
        if (e.pid === me.id && !fast) { AUD.sfxBuy(); HUD.banner("CONTRACT COMPLETE", `+$${e.reward}${e.kind === "recon" ? " · Next safe zone revealed!" : ""}`, 3.5); radio(RADIO.contractDone); }
        break;
      case "contractFail": if (e.pid === me.id && !fast) HUD.toast("Contract expired"); break;
      case "pitStart": {
        closeBuyMenu();
        const opp = playerById(e.oppId);
        if (opp && !G.av.has(opp.id)) G.av.set(opp.id, new Avatar(rivalStyle(M.seed ^ 0x777)));
        if (e.pid === me.id) { G.yaw = me.yaw; G.pitch = 0; }
        if (!fast && e.pid === me.id) { AUD.sfxUI("alert"); HUD.banner("THE PIT · 1v1", "Win to redeploy over Zone Nine!", 3.5); radio(RADIO.pitEnter); }
        break;
      }
      case "pitOt": if (!fast && e.pid === me.id) { AUD.sfxUI("alert"); HUD.banner("OVERTIME", "Capture the center ring or eliminate your rival!", 2.5); } break;
      case "pitEnd": if (e.pid === me.id) {
        if (e.won) G.pitWins++;
        if (!fast) {
          if (e.won) { AUD.sfxBuy(); HUD.banner("PIT VICTORY!", "Redeploying over Zone Nine (+$500)", 3.5); radio(RADIO.pitWin); }
          else HUD.banner("ELIMINATED IN THE PIT", "Better luck next drop", 3);
        }
      } break;
      case "teamWipe": if (!fast && e.by === me.id) { AUD.sfxUI("kill"); HUD.banner("TEAM WIPE", "Enemy squad eliminated", 2.5); radio(RADIO.teamWipe); } break;
      case "multiKill": if (!fast && e.pid === me.id && e.count >= 2) {
        const label = e.count === 2 ? "DOUBLE KILL!" : e.count === 3 ? "TRIPLE KILL!" : `${e.count}× MULTI-KILL!`;
        HUD.toast(label, 2.2);
      } break;
      case "fire": if (!fast) onFire(e); break;
      case "shot": if (!fast) onShot(e); break;
      case "hit": onHit(e, fast); break;
      case "kill": onKill(e, fast); break;
      case "chute": if (!fast) { const d = listenerDist(...posOf(e.pid)); if (e.pid === me.id || d < 60) AUD.sfxChute(e.open); } break;
      case "landed": if (!fast) { landingDust(e.x, e.y, e.z); if (e.pid === me.id) { AUD.sfxLand(false); HUD.banner(poiName(e.x, e.z), "Landed", 2.5); } } break;
      case "land": if (!fast && e.pid === me.id) AUD.sfxLand(e.hard); break;
      case "jump": if (!fast && e.pid === me.id && e.plane) { radio("Pilot: Contractor away. Good hunting."); } break;
      case "splash": if (!fast) { splash(e.x, SEA, e.z); } break;
      case "act": if (!fast && e.pid === me.id) { if (e.k === "reload") { AUD.sfxReload(0); const id = me.id; setTimeout(() => G.me && G.me.id === id && G.me.act && G.me.act.k === "reload" && AUD.sfxReload(1), 500); } else if (e.k === "plate") AUD.sfxPickup("plate"); else if (e.k === "stim") AUD.sfxStim(); else AUD.sfxHeal(); } break;
      case "reloaded": if (!fast && e.pid === me.id) AUD.sfxReload(2); break;
      case "plated": if (!fast && e.pid === me.id) AUD.sfxPlate(); break;
      case "healed": if (!fast && e.pid === me.id) AUD.sfxHeal(); break;
      case "swap": if (!fast && e.pid === me.id) AUD.sfxSwap(); break;
      case "dry": if (!fast && e.pid === me.id) AUD.sfxDry(); break;
      case "melee": { const p = playerById(e.pid); if (p) p.meleeT = M.t; if (!fast && p && (e.pid === me.id || listenerDist(p.x, p.y, p.z) < 25)) AUD.sfxMelee(!!e.hit); break; }
      case "throw": if (!fast && e.pid === me.id) AUD.sfxThrow(); break;
      case "grenBounce": if (!fast) { const d = listenerDist(e.x, e.y, e.z); if (d < 45) AUD.sfxGrenadeBounce(d, panOf(e.x, e.z)); } break;
      case "explode": if (!fast) {
        const sc = e.big ? 1.65 : clamp((e.rad || 9) / 9, 0.85, 2.0);
        explosion(e.x, e.y, e.z, sc);
        const d = listenerDist(e.x, e.y, e.z);
        AUD.sfxExplosion(d, panOf(e.x, e.z));
        G.shake = Math.max(G.shake, clamp(1 - d / (e.big ? 75 : 42), 0, 1) * (e.big ? 1.15 : 0.8));
        if (d < 28) G.feel.fov = Math.min(8, G.feel.fov + (1 - d / 28) * 2.8);
      } break;
      case "smoke": if (!fast) AUD.sfxSmokePop(listenerDist(e.x, e.y, e.z), panOf(e.x, e.z)); break;
      case "gasShrink": if (G.mode === "match") { HUD.banner("THE ZONE IS COLLAPSING", `Stage ${e.st + 1} · gas advancing`, 3.5); radio(RADIO.stage[Math.min(e.st, 2)]); AUD.sfxUI("alert"); } break;
      case "gasStage": if (G.mode === "match") { HUD.banner("NEXT ZONE MARKED", "Check your map (M)", 3); AUD.sfxUI("alert"); } break;
      case "worldEvent": {
        if (e.kind === "firesale") {
          if (G.buyOpen) HUD.fillBuyMenu(M, me, doBuy);
          if (!fast) { AUD.sfxEventHorn(); HUD.banner("FIRE SALE ACTIVE", "Buy Station prices slashed + FREE redeploy (55s)!", 4); radio(RADIO.fireSale); }
        } else if (e.kind === "chopper") {
          if (!fast) { AUD.sfxEventHorn(); HUD.banner("SUPPLY CHOPPER INBOUND", "Shoot it down for legendary vault gear!", 4); radio(RADIO.chopperIn); }
        } else if (e.kind === "jailbreak") {
          if (me && (me.st === "chute" || me.st === "ground") && (G.deadT > 0 || G.resultsShown || G.resultsPending || G.watch || G.spec.free)) {
            G.deadT = -1; G.resultsShown = false; G.resultsPending = false;
            if (G.resultsTimer) { clearTimeout(G.resultsTimer); G.resultsTimer = null; }
            show("results", false); show("spec", false); G.watch = null; G.spec.free = false;
            if (!G.touchMode && inGame() && !G.paused && !G.mapOpen && !G.buyOpen) lockPointer();
          }
          if (!fast) {
            AUD.sfxEventHorn();
            HUD.banner("JAILBREAK!", (e.count || 0) > 0 ? `${e.count} eliminated contractor${e.count === 1 ? "" : "s"} redeploying!` : "Eliminated contractors cleared for sky-drop!", 4);
            radio(RADIO.jailbreak);
          }
        }
        break;
      }
      case "worldEventEnd":
        if (e.kind === "firesale") { if (G.buyOpen) HUD.fillBuyMenu(M, me, doBuy); if (!fast) HUD.toast("Fire Sale ended", 2.2); }
        else if (e.kind === "chopper" && !fast) HUD.toast("Supply Chopper departed Zone Nine", 2.4);
        break;
      case "chopperHit": if (e.pid === me.id && !fast) { HUD.hitmarker("armor"); AUD.sfxHit(false, false, true); } break;
      case "chopperDown":
        if (!fast) { AUD.sfxChopperDown(listenerDist(e.x, e.y, e.z), panOf(e.x, e.z)); HUD.banner("CHOPPER DOWN!", "Supply cache dropped at the crash site (+$750)", 3.5); radio(RADIO.chopperDown); }
        if (e.pid === me.id) trackStat("choppers", 1);
        break;
      case "vaultOpen":
        if (!fast) { vaultSparks(e.vault.x, e.vault.y + 1.4, e.vault.z); AUD.sfxVaultOpen(); }
        if (e.pid === me.id) { trackStat("vaults", 1); if (!fast) { HUD.banner("VAULT BREACHED", `${e.vault.name} unlocked · High-tier loot inside!`, 3.5); radio(RADIO.vaultOpen); } }
        break;
      case "vaultLocked": if (e.pid === me.id && !fast) { AUD.sfxDry(); HUD.toast(`${e.vault.name} Locked · Find a Vault Keycard!`, 2.2); } break;
      case "resurgeStart": if (e.pid === me.id && !fast) { G.deadT = performance.now(); HUD.banner("ELIMINATED", `Resurgence countdown (${e.dur || 18}s) while squadmate survives!`, 3.2); } break;
      case "resurgeDone":
        if (e.pid === me.id) {
          G.deadT = -1; G.resultsShown = false; G.resultsPending = false;
          if (G.resultsTimer) { clearTimeout(G.resultsTimer); G.resultsTimer = null; }
          show("results", false); show("spec", false); G.watch = null; G.spec.free = false;
          if (!G.touchMode && inGame() && !G.paused && !G.mapOpen && !G.buyOpen) lockPointer();
          if (!fast) { AUD.sfxUav(); HUD.banner("RESURGENCE REDEPLOY", "Dropping back in with Hornet SMG", 3.2); }
        }
        break;
      case "resurgeEnd": if (!fast) { AUD.sfxEventHorn(); HUD.banner("RESURGENCE DISABLED", "No more automatic redeploys!", 3.5); radio(RADIO.resurgenceOff); } break;
      case "win": if (me.st === "dead" && G.M.mode === "br") {
        const w = playerById(e.pid);
        G.winnerName = w ? w.name : null;
        if (w && Sim.isAlly(w, me)) {
          if (!G.resultsShown && !G.resultsPending) {
            HUD.banner("VICTORY", "Last squad standing!", 4);
            G.resultsPending = true;
            G.resultsTimer = setTimeout(() => showResults(true), 1800);
          }
        } else {
          G.resultsShown = false;
          G.deadT = performance.now() - 1200;
        }
      } break;
    }
  }
  M.events.length = 0;
}
function posOf(id) { const p = playerById(id); return p ? [p.x, p.y, p.z] : [0, 0, 0]; }
function poiName(x, z) { const p = poiAt(x, z); return p ? p.name.toUpperCase() : "ZONE NINE"; }
function onFire(e) {
  const me = G.me, p = playerById(e.pid), Wd = WEAPONS[e.wid]; if (!p || !Wd) return;
  const mine = e.pid === me.id, av = G.av.get(e.pid);
  const d = mine ? 0 : listenerDist(e.x, e.y, e.z);
  AUD.sfxGun(Wd.snd, d, mine ? 0 : panOf(e.x, e.z), mine);
  if (d > 600) return;
  const mz = mine && G.camMode === "fp" && G.vm ? vmMuzzle(_v) : av ? av.muzzleWorld(_v) : _v.set(e.x, e.y, e.z);
  const dx = -Math.sin(p.yaw), dz = -Math.cos(p.yaw);
  muzzle(mz.x, mz.y, mz.z, dx, Math.sin(p.pitch), dz, Wd.cls === "Shotgun" || Wd.cls === "Sniper", d < 40);
  if (Wd.cls !== "Shotgun" && d < 40) shell(mz.x - dx * 0.25, mz.y - 0.05, mz.z - dz * 0.25, Math.cos(p.yaw), -Math.sin(p.yaw), groundAt(W, p.x, p.z, p.y + 0.5));
  if (mine) {
    const heavy = Wd.cls === "Sniper" || Wd.cls === "Shotgun" || Wd.cls === "Revolver", F = G.feel, ads = me.adsT || 0;
    G.kick = Math.min(1, G.kick + (heavy ? 1 : 0.35)); G.shake = Math.max(G.shake, heavy ? 0.32 : 0.12);
    // view punch: a short upward snap + random sideways twitch that springs back (visual only; aim is untouched)
    F.pp += (heavy ? 0.03 : 0.007) * (1 - ads * 0.5); F.py += (Math.random() - 0.5) * (heavy ? 0.016 : 0.006);
    F.fov += heavy ? 3.2 : 0.9; F.vmRoll += (Math.random() - 0.5) * (heavy ? 0.22 : 0.07);
  }
}
function onShot(e) {
  const me = G.me, p = playerById(e.pid), Wd = WEAPONS[e.wid]; if (!p) return;
  const mine = e.pid === me.id, av = G.av.get(e.pid);
  const start = mine && G.camMode === "fp" && G.vm ? vmMuzzle(_v2) : av ? av.muzzleWorld(_v2) : _v2.set(e.ox, e.oy, e.oz);
  const d = listenerDist(e.x, e.y, e.z);
  if ((e.k === 0 || e.k % 3 === 0) && (d < 500 || mine)) tracer(start.x, start.y, start.z, e.x, e.y, e.z, Wd ? Wd.tracer : 0.6);
  if (e.s >= 0 && d < 220) { impact(e.x, e.y, e.z, e.nx, e.ny, e.nz, e.s); if (e.k === 0) AUD.sfxImpact(e.s, d, panOf(e.x, e.z)); }
  // near-miss crack
  if (!mine && (me.st === "ground" || me.st === "pit") && !e.hp) { const ex = me.x - e.ox, ez = me.z - e.oz, lx = e.x - e.ox, lz = e.z - e.oz, l2 = lx * lx + lz * lz; const t = clamp((ex * lx + ez * lz) / Math.max(l2, 1e-3), 0, 1); const cx = e.ox + lx * t - me.x, cz = e.oz + lz * t - me.z; if (cx * cx + cz * cz < 4 && t > 0.05 && t < 0.99) AUD.sfxCrack(); }
}
function onHit(e, fast) {
  const me = G.me;
  if (!fast && e.x != null && e.wid !== "gas" && e.wid !== "fall") {
    bodyHit(e.x, e.y, e.z, e.armor, !!S.blood);
    if (e.broke) armorBreak(e.x, e.y, e.z);
  }
  if (e.by === me.id && e.pid !== me.id && !fast) {
    const hmKind = e.kill ? "kill" : e.down ? "down" : e.broke ? "break" : e.zone === "head" ? "head" : e.armor ? "armor" : "";
    HUD.hitmarker(hmKind);
    AUD.sfxHit(e.zone === "head", e.kill, e.armor);
    if (e.x != null) HUD.dmgNumber(e.x, e.y, e.z, e.dmg, e.zone === "head" ? "h" : e.armor ? "a" : "");
    if (e.broke) { AUD.sfxPlateBreak(); HUD.toast("ARMOR BROKEN", 1.2); }
    if (e.down) {
      AUD.sfxDown();
      const tgt = playerById(e.pid);
      HUD.toast(`DOWNED ${tgt ? tgt.name : "RIVAL"}`, 1.8);
    }
  }
  if (e.pid === me.id && !fast) {
    if (!me.god) G.hurt = Math.min(1, G.hurt + e.dmg / 60);
    if (e.wid !== "gas") {
      const F = G.feel, k = clamp(e.dmg / 40, 0.2, 1);
      F.pp += 0.018 * k; F.py += (Math.random() - 0.5) * 0.04 * k;
      G.shake = Math.max(G.shake, 0.18 + 0.35 * k);
      AUD.sfxHurt(e.armor);
      if (e.by && e.by !== me.id) {
        const a = Math.atan2(e.ax - me.x, e.az - me.z);
        const rel = wrapA(-(a - Math.atan2(-Math.sin(G.yaw), -Math.cos(G.yaw))));
        HUD.damageDir(rel, e.ax, e.az);
      }
    }
    if (e.broke) AUD.sfxPlateBreak();
  }
  const av = G.av.get(e.pid); if (av && !fast) av.flash = 0.6;
}
function onKill(e, fast) {
  const me = G.me, M = G.M, v = playerById(e.pid), k = e.by ? playerById(e.by) : null;
  if (!(v && v.target)) setTimeout(() => aliveCallout(fast), 0);
  if (v && v.target) { if (e.by === me.id && !fast) HUD.feed(`<span class="me">Dilly</span><span class="w">${WEAPONS[e.wid] ? WEAPONS[e.wid].name : e.wid}</span>Target ${v.name}${e.head ? ' <span class="hs">HEADSHOT</span>' : ""}`); return; }
  const wn = e.wid === "gas" ? "gas" : e.wid === "fall" ? "fall" : e.wid === "frag" ? "Frag" : e.wid === "knife" ? "Knife" : e.wid === "vehicle" ? "Roadkill" : e.wid === "airstrike" ? "Airstrike" : WEAPONS[e.wid] ? WEAPONS[e.wid].name : e.wid;
  const nm = (p) => p ? (p.id === me.id ? `<span class="me">Dilly</span>` : p.name) : "";
  if (!fast || e.by === me.id || e.pid === me.id) HUD.feed(k && k !== v ? `${nm(k)}<span class="w">[${wn}]</span>${nm(v)}${e.head ? ' <span class="hs">HEADSHOT</span>' : ""}` : `${nm(v)}<span class="w">[${wn}]</span>`);
  if (e.by === me.id && e.pid !== me.id && !fast) { G.feel.fov -= 2.5; G.shake = Math.max(G.shake, 0.15); }
  if (e.by === me.id && e.pid !== me.id) {
    G.trackedKills++;
    trackStat("kills", 1);
    if (e.head) trackStat("headshots", 1);
    HUD.banner("ELIMINATED", `${v ? v.name : "Contractor"} · +$500`, 2);
    AUD.sfxUI("kill");
    if (Math.random() < 0.4) radio(RADIO.kill[Math.floor(Math.random() * 2)]);
  }
  if (e.pid === me.id) {
    me.killedBy = e.by; me.killWid = e.wid; G.deadT = performance.now(); G.spec.idx = k ? Math.max(0, aliveList().indexOf(k)) : 0;
    if (!(M.resurgeActive && (me.resurgeT || 0) > 0)) {
      HUD.banner("YOU WERE ELIMINATED", k ? "by " + k.name : e.wid === "gas" ? "the gas got you" : "", 3);
    }
  }
}
// radio callouts as the lobby thins out (50-bot matches): 40, 25, 10, 5, 3, then the final two
const ALIVE_CALLS = [40, 25, 10, 5, 3, 2];
function aliveCallout(fast) {
  const M = G.M; if (!M || fast || M.mode !== "br") return;
  const n = M.alive; if (G.lastAliveCall == null) G.lastAliveCall = M.players.length;
  for (const m of ALIVE_CALLS) if (n <= m && G.lastAliveCall > m) {
    G.lastAliveCall = n;
    radio(m === 2 ? "Control: Final two contractors. Make it count." : `Control: ${n} contractors remain in Zone Nine.`);
    if (m <= 10) HUD.toast(`${n} LEFT`, 2);
    break;
  }
}
function aliveList() { return G.M ? G.M.players.filter((p) => p.st !== "dead" && !p.target && !p.pitBot && p !== G.me) : []; }

// ---------------------------------------------------------------------------------------------
// cameras
const _ray = new THREE.Vector3();
function updateCamera(dt) {
  const cam = R.camera, M = G.M, me = G.me;
  let fov = S.fov;
  if (G.mode === "title" || G.mode === "lobby" || !M) {
    const t = performance.now() / 1000 * 0.03;
    cam.position.set(Math.cos(t) * 620 + 60, 210, Math.sin(t) * 620 + 60); cam.lookAt(60, 20, 40);
    G.camYaw = Math.atan2(-(80 - cam.position.x), -(40 - cam.position.z));
    cam.fov = 50; cam.updateProjectionMatrix(); return;
  }
  if (G.freeCam) { const f = G.freeCam; cam.position.set(f.x, f.y, f.z); cam.rotation.set(f.pitch, f.yaw, 0, "YXZ"); G.camYaw = f.yaw; cam.fov = f.fov || S.fov; cam.updateProjectionMatrix(); return; }
  // trauma-style shake: smooth layered noise, strength = trauma^2 (small kicks stay subtle, blasts rock you)
  const tr = Math.min(1.2, G.shake); G.shake = Math.max(0, G.shake - dt * 1.8);
  const tt = performance.now() / 1000, amp = tr * tr;
  const sx = (Math.sin(tt * 37.1) + Math.sin(tt * 23.3 + 1.7) * 0.6) * amp * 0.05, sy = (Math.sin(tt * 41.7 + 0.5) + Math.sin(tt * 19.9 + 2.3) * 0.6) * amp * 0.05;
  const sRoll = (Math.sin(tt * 29.3 + 0.9) + Math.sin(tt * 13.7) * 0.5) * amp * 0.03, sPitch = Math.sin(tt * 33.1 + 1.1) * amp * 0.014;
  feelSprings(dt, me);
  let target = G.watch && G.watch.st !== "dead" ? G.watch : me;
  if (me.st === "dead" && !G.watch) {
    if (G.spec.free) {
      const K = G.keys, sp = (K.ShiftLeft ? 60 : 20) * dt, f = [-Math.sin(G.spec.yaw) * Math.cos(G.spec.pitch), Math.sin(G.spec.pitch), -Math.cos(G.spec.yaw) * Math.cos(G.spec.pitch)];
      const rt = [Math.cos(G.spec.yaw), 0, -Math.sin(G.spec.yaw)]; const mz = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), mx = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0);
      G.spec.x += (f[0] * mz + rt[0] * mx) * sp; G.spec.y += f[1] * mz * sp; G.spec.z += (f[2] * mz + rt[2] * mx) * sp;
      G.spec.y = Math.max(G.spec.y, terrainH(W, G.spec.x, G.spec.z) + 1);
      cam.position.set(G.spec.x, G.spec.y, G.spec.z); cam.rotation.set(G.spec.pitch, G.spec.yaw, 0, "YXZ"); G.camYaw = G.spec.yaw;
      cam.fov = fov; cam.updateProjectionMatrix(); return;
    }
    const L = aliveList();
    if (L.length && performance.now() - G.deadT > 2500) { G.spec.idx = ((G.spec.idx % L.length) + L.length) % L.length; target = L[G.spec.idx]; }
    if (target === me) { // death cam: slow orbit over the body
      const t = performance.now() / 1000 * 0.3; cam.position.set(me.x + Math.cos(t) * 6, me.y + 4, me.z + Math.sin(t) * 6); cam.lookAt(me.x, me.y + 0.5, me.z); G.camYaw = t; cam.fov = fov; cam.updateProjectionMatrix(); return;
    }
    const sp = $("spec"); sp.classList.remove("hidden"); sp.innerHTML = `SPECTATING <b style="color:var(--gold)">${target.name}</b> · ${target.kills} kills · <kbd>←</kbd><kbd>→</kbd> switch · <kbd>F</kbd> free cam · <kbd>Enter</kbd> results`;
  } else $("spec").classList.add("hidden");
  const tY = target === me ? G.yaw : lerpAngle(G.specYaw ?? target.yaw, target.yaw, Math.min(1, dt * 5));
  if (target !== me) G.specYaw = tY;
  const tP = target === me ? G.pitch : -0.15;
  const recY = target.recY || 0, recP = target.recP || 0;
  const cy = tY + recY, cp = tP + recP;
  G.camYaw = cy;
  const wantRoll = target.slideT > 0 ? 0.075 * G.slideSide : (target.st === "veh" && target.veh ? clamp((target.veh.latV || 0) * -0.008, -0.08, 0.08) : 0);
  G.camRoll += (wantRoll - G.camRoll) * Math.min(1, dt * 12);
  if (target.st === "plane" && M.plane) {
    planeCamera(cam, M.plane, G.plane, cy, cp, dt);
  } else if (target.st === "fall" || target.st === "chute") {
    const back = target.st === "fall" ? 6.5 : 9, up = target.st === "fall" ? 2.2 : 3.5, pp = clamp(cp, -1.2, 0.5);
    const fx = -Math.sin(cy) * Math.cos(pp), fy = Math.sin(pp), fz = -Math.cos(cy) * Math.cos(pp);
    cam.position.set(target.x - fx * back, target.y + up - fy * back + 1, target.z - fz * back);
    cam.lookAt(target.x + fx * 4, target.y + 1 + fy * 4 + (target.st === "chute" ? 1 : 0), target.z + fz * 4);
    fov = fov + (target.st === "fall" ? clamp(-target.vy - 40, 0, 30) * 0.4 : 0);
  } else if (target.st === "veh" && target.veh && !(target.seat > 0)) {
    const v = target.veh;
    if (target === me && Math.abs(v.speed) > 1.5 && !(G.mouse.l || G.mouse.r)) G.yaw = lerpAngle(G.yaw, v.yaw, Math.min(1, dt * 3.5));
    const vy = target === me ? G.yaw : v.yaw;
    G.camYaw = vy;
    const back = v.kind === "atv" ? 5.2 : 7.0, up = v.kind === "atv" ? 2.2 : 2.9;
    const fx = -Math.sin(vy), fz = -Math.cos(vy);
    const tx = v.x - fx * back, ty = v.y + up - clamp(cp, -0.5, 0.3) * 3.0, tz = v.z - fz * back;
    const gh = terrainH(W, tx, tz) + 0.8;
    cam.position.set(tx, Math.max(ty, gh), tz);
    cam.lookAt(v.x + fx * 6, v.y + 1.2, v.z + fz * 6);
    cam.rotation.z += G.camRoll;
    fov = S.fov + clamp(Math.abs(v.speed) * 0.45, 0, 14) + (target.inp && target.inp.sprint && v.speed > 5 ? 3 : 0);
  } else {
    const ads = target.adsT || 0, w = Sim.curWeapon(target), zoom = w ? WEAPONS[w.id].zoom : 1;
    let ey = Sim.eyeY(target) + (target.swim ? 0.3 : 0);
    if (target === me) { // smooth crouch/stairs/vaults instead of snapping; landing dips the camera
      const F = G.feel; if (F.followY == null || Math.abs(F.followY - ey) > 1.6) F.followY = ey;
      F.followY += (ey - F.followY) * Math.min(1, dt * 16); ey = F.followY + F.land;
    }
    const fx = -Math.sin(cy) * Math.cos(cp), fy = Math.sin(cp), fz = -Math.cos(cy) * Math.cos(cp), rx = Math.cos(cy), rz = -Math.sin(cy);
    if (G.camMode === "fp" && target === me && target.st !== "down" && target.st !== "zip") {
      cam.position.set(me.x + fx * 0.15, ey, me.z + fz * 0.15);
    } else {
      const gun = target.st === "veh";
      const back = target.st === "down" ? 3.2 : target.st === "zip" ? 3.4 : gun ? lerp(3.6, 1.2, ads) : lerp(2.7, 0.95, ads), right = target.st === "down" ? 0.4 : lerp(0.8, 0.72, ads), up = gun ? lerp(0.75, 0.25, ads) : lerp(0.25, 0.12, ads);
      const px = target.x, py = ey, pz = target.z;
      const test = (sr) => { const tx = px - fx * back + rx * right * sr, ty = py + up - fy * back * 0.9, tz = pz - fz * back + rz * right * sr; const dx = tx - px, dy = ty - py, dz = tz - pz, d = Math.hypot(dx, dy, dz); const h = raycast(W, px, py, pz, dx / d, dy / d, dz / d, d + 0.25); return { dx, dy, dz, k: h ? Math.max(0.12, (h.t - 0.3) / d) : 1 }; };
      let c = test(G.shoulder || 1);
      if (c.k < 0.7) { const o = test(-(G.shoulder || 1)); if (o.k > c.k + 0.15) { c = o; G.shoulder = -(G.shoulder || 1); } }
      const { dx, dy, dz, k } = c;
      cam.position.set(px + dx * k, py + dy * k, pz + dz * k);
    }
    cam.rotation.set(cp, cy, G.camRoll + (target === me ? G.feel.roll : 0), "YXZ");
    const isTacSprinting = target.sprint && (target.tacT || 0) > 0.05 && (target.moveSpd || 0) > 7.5 && target.st === "ground";
    const sprintBoost = target === me ? (isTacSprinting ? 6 : (target.sprint && target.moveSpd > 4.5 ? 3 : 0)) : 0;
    const stimBoost = target === me && (target.stimT || 0) > 0 ? 4 : 0;
    fov = lerp(fov, fov / zoom, ads) + (target.slideT > 0 ? 7 : 0) + (1 - ads) * (sprintBoost + stimBoost);
    if (target === me && G.camMode === "fp" && ads > 0.6 && w && WEAPONS[w.id].scope) fov = S.fov / WEAPONS[w.id].zoom;
  }
  G.baseFov = (G.baseFov ?? cam.fov) + (fov - (G.baseFov ?? cam.fov)) * Math.min(1, dt * 14); cam.fov = G.baseFov;
  // crosshair aim point
  if (target === me && (me.st === "ground" || me.st === "pit" || Sim.isGunner(me))) {
    cam.getWorldDirection(_ray);
    const h = raycast(W, cam.position.x, cam.position.y, cam.position.z, _ray.x, _ray.y, _ray.z, 800);
    let best = h ? h.t : 800;
    for (const q of M.players) { if (q === me || q.st === "dead" || q.st === "plane") continue; const cx = q.x - cam.position.x, cyy = q.y + 1.1 - cam.position.y, cz = q.z - cam.position.z; const t = cx * _ray.x + cyy * _ray.y + cz * _ray.z; if (t < 0 || t > best) continue; const px = cam.position.x + _ray.x * t - q.x, py = cam.position.y + _ray.y * t - q.y - 1.0, pz = cam.position.z + _ray.z * t - q.z; if (px * px + pz * pz < 0.2 && Math.abs(py) < 0.95) best = t; }
    if (M.chopper && !M.chopper.dead) {
      const ch = M.chopper;
      const lx = cam.position.x - ch.x, ly = cam.position.y - (ch.y + 1.0), lz = cam.position.z - ch.z;
      const b = lx * _ray.x + ly * _ray.y + lz * _ray.z, c = lx * lx + ly * ly + lz * lz - 4.2 * 4.2, disc = b * b - c;
      if (disc >= 0) { const t = -b - Math.sqrt(disc); if (t > 0 && t < best) best = t; }
    }
    G.aimHit = { x: cam.position.x + _ray.x * best, y: cam.position.y + _ray.y * best, z: cam.position.z + _ray.z * best };
  } else if (target === me) {
    cam.getWorldDirection(_ray); const h = raycast(W, cam.position.x, cam.position.y, cam.position.z, _ray.x, _ray.y, _ray.z, 2500); G.aimHit = h ? { x: h.x, y: h.y, z: h.z } : null;
  }
  // feel layer, applied after the aim point so it never moves your shots: shake, recoil punch, FOV kick
  const F = G.feel, own = target === me;
  cam.position.x += sx; cam.position.y += sy;
  cam.rotateX(sPitch + (own ? F.pp : 0)); cam.rotateY(own ? F.py : 0); cam.rotateZ(sRoll);
  cam.fov += own ? F.fov : 0; cam.updateProjectionMatrix();
}
// springs for the feel layer (critically damped-ish, frame-rate independent)
function feelSprings(dt, me) {
  const F = G.feel, k = 1 - Math.exp(-dt * 14);
  F.pp -= F.pp * k; F.py -= F.py * k; F.fov -= F.fov * (1 - Math.exp(-dt * 10)); F.vmRoll -= F.vmRoll * (1 - Math.exp(-dt * 9));
  F.pp = Math.min(F.pp, 0.08); F.fov = clamp(F.fov, -6, 8);
  if (!me) return;
  // landing: detect the moment we touch down after a real fall and push the camera down on a spring
  const grounded = (me.st === "ground" || me.st === "pit") && me.onGround;
  if (!grounded && (me.st === "ground" || me.st === "pit" || me.st === "chute" || me.st === "fall")) { F.air = true; F.airVy = Math.min(F.airVy, me.vy); }
  else if (grounded && F.air) {
    const v = -F.airVy; F.air = false; F.airVy = 0;
    if (v > 3.5) { const s = clamp((v - 3.5) / 10, 0.15, 1); F.landV -= 2.4 * s; G.shake = Math.max(G.shake, 0.25 * s); }
  }
  // semi-implicit spring in fixed sub-steps so a long frame can't make it blow up
  for (let h = Math.min(dt, 0.25); h > 1e-6; h -= 0.01) { const d = Math.min(h, 0.01); F.landV += (-F.land * 120 - F.landV * 16) * d; F.land = clamp(F.land + F.landV * d, -0.45, 0.2); }
  // strafe lean
  const tgtRoll = me.st === "ground" && me.onGround ? -(me.inp.mx || 0) * (G.camMode === "fp" ? 0.018 : 0.008) * Math.min(1, me.moveSpd / 4) : 0;
  F.roll += (tgtRoll - F.roll) * Math.min(1, dt * 6);
}
function lerpAngle(a, b, k) { return a + wrapA(b - a) * k; }

// first-person viewmodel
function updateViewmodel(dt) {
  const me = G.me, fp = G.camMode === "fp" && me && (me.st === "ground" || me.st === "pit" || Sim.isGunner(me)) && me.hp > 0 && inGame();
  const w = me ? Sim.curWeapon(me) : null;
  R.vmPass.enabled = fp && !!w;
  if (!fp || !w) return;
  const camo = (w && w.camo) || (me.loadout && me.loadout.camo) || S.loadout.camo || "standard";
  if (G.vmId !== w.id || G.vmCamo !== camo) {
    if (G.vm) R.vmScene.remove(G.vm);
    G.vm = makeGun(w.id, 1, camo);
    R.vmScene.add(G.vm);
    G.vmId = w.id;
    G.vmCamo = camo;
    G.vm.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  }
  const ads = me.adsT, t = performance.now() / 1000, mv = Math.min(1, me.moveSpd / 5), F = G.feel;
  G.kick = Math.max(0, G.kick - dt * 8);
  // weapon sway: the gun lags behind mouse movement a little and settles back (less when aiming)
  const dYaw = wrapA(G.yaw - F.lastYaw), dPit = G.pitch - F.lastPitch; F.lastYaw = G.yaw; F.lastPitch = G.pitch;
  const sk = 1 - ads * 0.8;
  F.swX += (clamp(dYaw * 0.9, -0.05, 0.05) * sk - F.swX) * Math.min(1, dt * 10); F.swY += (clamp(-dPit * 0.9, -0.04, 0.04) * sk - F.swY) * Math.min(1, dt * 10);
  const bob = Math.sin(t * (me.sprint ? 11 : 7)) * 0.012 * mv * (1 - ads), bobx = Math.cos(t * (me.sprint ? 5.5 : 3.5)) * 0.01 * mv * (1 - ads);
  const reload = me.act && me.act.k === "reload" ? Math.sin(me.act.t / me.act.dur * Math.PI) : 0, heal = me.act && me.act.k !== "reload" ? 1 : 0;
  const hg = WEAPONS[w.id].cls === "Sidearm" || WEAPONS[w.id].cls === "Revolver";
  const strafe = (me.inp.mx || 0) * mv * (1 - ads);
  G.vm.position.set(lerp(hg ? 0.1 : 0.14, 0, ads) + bobx - F.swX * 0.6, lerp(hg ? -0.1 : -0.125, hg ? -0.085 : -0.118, ads) + bob - reload * 0.1 - heal * 0.25 - (me.sprint ? 0.04 : 0) + F.land * 0.12 - F.swY * 0.5, lerp(hg ? -0.36 : -0.43, hg ? -0.42 : -0.34, ads) + G.kick * 0.05);
  G.vm.rotation.set(G.kick * 0.12 + reload * 0.5 + (me.sprint ? -0.3 : 0) + F.swY * 2.2 - F.land * 0.25, Math.PI + (me.sprint ? 0.5 : 0) + F.swX * 2.5, reload * 0.4 + (me.slideT > 0 ? -0.25 : 0) - strafe * 0.06 + F.vmRoll);
  R.vmCam.fov = 62 / lerp(1, Math.min(1.4, WEAPONS[w.id].zoom), ads); R.vmCam.updateProjectionMatrix();
  G.vm.visible = !(WEAPONS[w.id].scope && ads > 0.6);
  // arms
  const skin = (me.loadout && me.loadout.skin) || S.loadout.skin || "contractor";
  if (!G.vmArms || G.vmSkin !== skin) {
    if (G.vmArms) R.vmScene.remove(G.vmArms);
    G.vmArms = makeVMArms(getOperatorStyle(skin));
    G.vmSkin = skin;
    R.vmScene.add(G.vmArms);
  }
  G.vmArms.visible = G.vm.visible;
  if (!G.vm.visible) return;
  G.vm.updateMatrixWorld(true);
  const cls = WEAPONS[w.id].cls, hand = cls === "Sidearm" || cls === "Revolver", fore = FORE[cls] || 0.3;
  const m = G.vm.matrixWorld;
  _gfv.set(0, 0, 1).transformDirection(m); _guv.set(0, 1, 0).transformDirection(m); _grv.set(-1, 0, 0).transformDirection(m);
  _wr.set(0, -0.035, -0.075).applyMatrix4(m);
  _er.set((hand ? 0.26 : 0.3) + bobx - ads * 0.1, -0.33 + bob, -0.02);
  _hd.copy(_gfv).multiplyScalar(0.85).addScaledVector(_guv, -0.45).normalize();
  poseVMArm(G.vmArms.userData.r, _er, _wr, _hd, 1);
  const healing = me.act && me.act.k !== "reload";
  G.vmArms.userData.l.visible = !healing && !me.sprint;
  if (G.vmArms.userData.l.visible) {
    if (me.act && me.act.k === "reload") _wl.set(0, -0.14 - reload * 0.1, 0.04).applyMatrix4(m);
    else if (hand) _wl.set(0.035, -0.08, -0.05).applyMatrix4(m);
    else _wl.set(0, -0.045, fore).applyMatrix4(m);
    _el.set((hand ? -0.16 : -0.22) + bobx, -0.36 + bob, hand ? -0.1 : -0.18 - fore * 0.3);
    _hd.copy(_gfv).multiplyScalar(hand ? 0.4 : 0.6).addScaledVector(_grv, hand ? 0.5 : 0.55).addScaledVector(_guv, hand ? -0.6 : -0.2).normalize();
    poseVMArm(G.vmArms.userData.l, _el, _wl, _hd, -1);
  }
}
const _gfv = new THREE.Vector3(), _guv = new THREE.Vector3(), _grv = new THREE.Vector3(), _wr = new THREE.Vector3(), _wl = new THREE.Vector3(), _er = new THREE.Vector3(), _el = new THREE.Vector3(), _hd = new THREE.Vector3();
function vmMuzzle(out) { const m = G.vm.userData.muzzle; out.set(0, 0, m).applyMatrix4(G.vm.matrixWorld); // view space -> world
  out.applyMatrix4(R.camera.matrixWorld); return out; }

// ---------------------------------------------------------------------------------------------
// per-frame view sync
function syncView(dt) {
  const M = G.M, me = G.me, cam = R.camera, t = M.t;
  // plane
  if (M.plane) { const P = M.plane; G.plane.visible = !P.gone; G.plane.position.set(P.x, P.y, P.z); G.plane.rotation.y = Math.atan2(P.dx, P.dz); updatePlaneMesh(G.plane, dt, { jump: P.s > 140, ramp: 1 }); }
  // Buy Station pulsing beacons
  for (let i = 0; i < G.buys.length; i++) {
    const b = G.buys[i].userData.beacon;
    if (b) { const sc = 0.85 + 0.35 * Math.sin(t * 4.5 + i); b.scale.setScalar(sc); }
  }
  // Drivable vehicles + steered front wheels + body drift tilt + damage smoke + boost exhaust
  G.vehSmokeAcc += dt;
  const emitVehFx = G.vehSmokeAcc >= 0.14;
  G.wakeAcc = (G.wakeAcc || 0) + dt; G.wakeEmit = G.wakeAcc >= 0.05; if (G.wakeEmit) G.wakeAcc = 0;
  if (emitVehFx) G.vehSmokeAcc = 0;
  for (const v of M.vehicles) {
    const m = G.vehs.get(v.id); if (!m) continue;
    m.position.set(v.x, v.y, v.z);
    m.rotation.y = v.yaw;
    if (v.water) {
      // wave bob + roll, bow lifts when planing; occupants ride the same bob (v.bobY is display-only)
      const spd = Math.hypot(v.speed, v.latV || 0), ph = t * 1.7 + v.id * 1.3;
      const bob = v.dead ? -0.6 : Math.sin(ph) * 0.09 + Math.sin(ph * 1.9 + 0.7) * 0.04;
      v.bobY = bob; m.position.y = v.y + bob;
      if (m.userData.body) {
        m.userData.body.rotation.x = clamp(v.speed * 0.006, -0.05, 0.13) + Math.sin(ph * 0.8 + 1.1) * 0.025;
        m.userData.body.rotation.z = Math.sin(ph * 0.9) * 0.035 + clamp((v.latV || 0) * -0.03, -0.12, 0.12) + clamp(v.steer * spd * -0.004, -0.1, 0.1);
      }
      if (G.wakeEmit && !v.dead && spd > 1.2 && listenerDist(v.x, v.y, v.z) < 220) boatWake(v.x, v.y, v.z, -Math.sin(v.yaw), -Math.cos(v.yaw), spd, VEHICLES.boat.len);
      if (emitVehFx && !v.dead && v.hp < VEHICLES.boat.hp * 0.5) vehicleDamageSmoke(v.x, v.y + 1.0, v.z, v.hp < VEHICLES.boat.hp * 0.25);
      continue;
    }
    if (m.userData.wheels) for (const wg of m.userData.wheels) wg.rotation.x = -v.wheelRot;
    if (m.userData.frontWheels) for (const fw of m.userData.frontWheels) fw.rotation.y = v.steer * 0.42;
    if (m.userData.body) {
      m.userData.body.rotation.z = clamp((v.latV || 0) * -0.014, -0.14, 0.14);
      m.userData.body.rotation.x = clamp(-v.speed * 0.0012, -0.04, 0.04);
    }
    if (emitVehFx && !v.dead) {
      const S = VEHICLES[v.kind];
      if (v.hp < S.hp * 0.5) vehicleDamageSmoke(v.x, v.y + 0.9, v.z, v.hp < S.hp * 0.25);
      const drv = v.driver ? playerById(v.driver) : null;
      if (drv && drv.inp && drv.inp.sprint && v.speed > 5) {
        const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
        boostExhaust(v.x - fx * (S.len * 0.48), v.y + 0.35, v.z - fz * (S.len * 0.48), fx, fz);
      }
    }
  }
  // Contract tablets
  for (const ct of M.contracts) {
    const m = G.contracts.get(ct.id); if (!m) continue;
    m.visible = !ct.taken;
    if (m.visible) m.rotation.y += dt * 0.9;
  }
  // Loadout Drops + Red Smoke Flares + Recon Cyan Flare
  G.smokeAcc += dt;
  const emitSmoke = G.smokeAcc >= 0.22;
  if (emitSmoke) G.smokeAcc = 0;
  for (const d of M.drops) {
    const m = G.drops.get(d.id);
    if (m) { m.position.set(d.x, d.y, d.z); if (d.landed && m.userData.chute) m.userData.chute.visible = false; }
    if (emitSmoke && !d.opened) redSmoke(d.x, (d.landed ? d.y : d.gy) + 0.9, d.z, 0xe5484d);
  }
  if (emitSmoke && me && me.contract && me.contract.kind === "recon") {
    redSmoke(me.contract.fx, me.contract.fy + 0.8, me.contract.fz, 0x38bdf8);
  }
  // Precision Airstrike twin jets
  const activeStrikes = new Set();
  for (const s of M.strikes) {
    activeStrikes.add(s.id);
    const pair = G.strikeJets.get(s.id);
    if (pair) {
      const yaw = Math.atan2(s.dx, s.dz);
      const rx = s.dz, rz = -s.dx;
      pair.forEach((jet, j) => {
        const prog = (s.t - 2.2 - j * 0.28) * 145;
        jet.position.set(s.tx + s.dx * prog + rx * (j ? 8 : -8), s.ty + 42 + j * 4, s.tz + s.dz * prog + rz * (j ? 8 : -8));
        jet.rotation.y = yaw;
      });
    }
  }
  for (const [id, pair] of G.strikeJets) if (!activeStrikes.has(id)) { for (const m of pair) R.scene.remove(m); G.strikeJets.delete(id); }
  // avatars + stereo footsteps (computed BEFORE hiding local FP avatar so player footsteps always play!)
  G.frame++;
  for (const p of M.players) {
    const av = G.av.get(p.id); if (!av) continue;
    const d = cam.position.distanceTo(_v.set(p.x, p.y, p.z));
    if ((p.st === "ground" || p.st === "pit") && p.onGround && !p.swim && p.slideT <= 0 && d < 42) {
      const acc = (G.stepAcc.get(p.id) || 0) + p.moveSpd * dt;
      const stride = p.sprint ? 1.9 : p.crouch ? 1.1 : 1.5;
      if (acc > stride) {
        G.stepAcc.set(p.id, 0);
        const bx = groundAt(W, p.x, p.z, p.y + 0.2);
        const surf = bx > terrainH(W, p.x, p.z) + 0.05 ? surfaceUnder(p) : surfaceAt(W, p.x, p.z);
        AUD.sfxStep(surf, p === me ? (p.crouch ? 0.1 : 0.22) : 0.38, p === me ? 0 : d, p === me ? 0 : panOf(p.x, p.z));
      } else {
        G.stepAcc.set(p.id, acc);
      }
    }
    const hide = (p === me && G.camMode === "fp" && (me.st === "ground" || me.st === "pit")) || d > 520;
    if (hide) { av.root.visible = false; av.gunHolder.visible = false; continue; }
    const near = d < 90;
    if (p === me) av.hideHead(G.camMode === "tp" && me.adsT > 0.45 && (me.st === "ground" || me.st === "pit") && !G.freeCam && !G.watch);
    if (near || (G.frame + p.id) % 3 === 0) av.update(p, near ? dt : dt * 3, t, near);
  }
  // items: show only nearby
  for (const [id, m] of G.items) { const dx = m.position.x - cam.position.x, dz = m.position.z - cam.position.z; m.visible = dx * dx + dz * dz < 110 * 110; }
  for (const c of G.crates) {
    if (c.userData.open) {
      if (c.userData.glow) c.userData.glow.visible = false;
      if (c.userData.lid.rotation.x > -1.9) c.userData.lid.rotation.x -= dt * 6;
    } else if (c.userData.glow) {
      c.userData.glow.visible = true;
    }
  }
  // Keycard Vault doors & status LEDs
  if (M.vaults && R.vaultDoors) {
    for (const v of M.vaults) {
      const vd = R.vaultDoors.get(v.id);
      if (!vd) continue;
      const targetRot = v.open ? -Math.PI * 0.54 : 0;
      vd.door.rotation.y += (targetRot - vd.door.rotation.y) * Math.min(1, dt * 7);
      const hex = v.open ? 0x4ade80 : 0xff3b30;
      if (vd.statusMat && vd.statusMat.color.getHex() !== hex) {
        vd.statusMat.color.setHex(hex);
        vd.statusMat.emissive.setHex(hex);
      }
    }
  }
  // Armored Supply Chopper 3D mesh & trail
  if (M.chopper && !M.chopper.dead) {
    if (!G.chopperMesh) { G.chopperMesh = makeChopperMesh(); R.scene.add(G.chopperMesh); }
    updateChopperMesh(G.chopperMesh, M.chopper, dt);
    G.chopperTrailAcc += dt;
    if (G.chopperTrailAcc >= 0.12) {
      G.chopperTrailAcc = 0;
      chopperTrail(M.chopper.x, M.chopper.y - 1.2, M.chopper.z, M.chopper.hp < M.chopper.maxHp * 0.5);
    }
  } else if (G.chopperMesh) {
    R.scene.remove(G.chopperMesh);
    G.chopperMesh = null;
  }
  // grenades
  const seen = new Set();
  for (const g of M.proj) { seen.add(g.id); let m = G.gren.get(g.id); if (!m) { m = makeGrenadeMesh(g.k); R.scene.add(m); G.gren.set(g.id, m); } m.position.set(g.x, g.y - 0.08, g.z); m.rotation.x += dt * 8; }
  for (const [id, m] of G.gren) if (!seen.has(id)) { R.scene.remove(m); G.gren.delete(id); }
  for (const s of M.smokes) if (s.t < s.life - 5) smokeCloud(s.x, s.y, s.z, s.t);
}
function surfaceUnder(p) { return surfaceAt(W, p.x, p.z) === SURF.CONCRETE ? SURF.CONCRETE : (p.y > 2.9 && p.y < 3.6 && Math.abs(p.x - 430) < 25 && p.z > 550 ? SURF.WOOD : SURF.CONCRETE); }

// ---------------------------------------------------------------------------------------------
// main loop
function loop(now) {
  requestAnimationFrame(loop);
  const rdt = clamp((now - G.lastFrame) / 1000, 0, 1); let dt = Math.min(0.1, rdt); G.lastFrame = now;
  const t = now / 1000;
  G.pingCd -= dt;
  if (G.mode === "lobby") {
    G.lobbyT -= dt; const M = G.M;
    const n = M.players.length, shown = clamp(Math.floor((20 - G.lobbyT) / 20 * n * 1.4) + 1, 1, n);
    if (shown > (G.lobbyShown || 0)) { const L = $("lobbyList"); for (let i = G.lobbyShown || 0; i < shown; i++) { const p = M.players[i]; const s = document.createElement("span"); s.innerHTML = `<b>›</b>${p.human ? "Dilly (you)" : Sim.isAlly(G.me, p) ? `<span style="color:#7fd0ff">${p.name} (squad)</span>` : p.name}`; L.appendChild(s); } G.lobbyShown = shown; }
    $("lobbyN").textContent = shown + "/" + n; $("lobbyCd").textContent = fmtTime(G.lobbyT);
    AUD.radioUpdate();
    if (G.lobbyT <= 0) deploy();
  }
  if (inGame()) pollGamepadMenu();
  if (inGame() && !G.paused) {
    G.acc += dt * G.timeScale;
    let steps = 0;
    while (G.acc >= DT && steps < 8) {
      if (G.me.st !== "dead") humanInput(DT); else if (G.testInput) humanInput(DT);
      stepSimTick(); G.acc -= DT; steps++;
    }
    if (steps >= 8) G.acc = 0;
    handleEvents(false);
    // death / win flow
    const M = G.M, me = G.me;
    if (M.mode === "br") {
      if (M.over && !G.resultsShown && !G.resultsPending) {
        const won = me.st !== "dead" || !!(M.winner && Sim.isAlly(M.winner, me));
        if (won) {
          HUD.banner("VICTORY", M.squads ? "Last squad standing" : "Last contractor standing", 4);
          G.deadT = performance.now();
          G.resultsPending = true;
          G.resultsTimer = setTimeout(() => showResults(true), 2000);
        }
      }
      if (me.st === "dead" && !G.resultsPending && G.deadT > 0 && performance.now() - G.deadT > 2200 && !G.resultsShown) {
        const waitingResurge = M.resurgence && M.resurgeActive && (me.resurgeT || 0) > 0;
        if (!waitingResurge) {
          const won = !!(M.over && M.winner && Sim.isAlly(M.winner, me));
          showResults(won);
        }
      }
    }
  }
  updateCamera(dt);
  if (G.M && inGame()) {
    syncView(dt); updateViewmodel(dt);
    const me = G.me, g = G.M.gas;
    // Active camera target for HUD & Minimap when spectating
    let hudPlayer = me.st !== "dead" ? me : (G.watch && G.watch.st !== "dead" ? G.watch : null);
    if (!hudPlayer && me.st === "dead" && !G.spec.free) {
      const L = aliveList();
      if (L.length && performance.now() - G.deadT > 2500) hudPlayer = L[((G.spec.idx % L.length) + L.length) % L.length];
    }
    const inGas = !!(me.inGas && me.st !== "plane" && me.st !== "dead" && me.st !== "pit");
    const camInGas = g && me.st !== "pit" && R.camera.position.y < 250 && Math.hypot(R.camera.position.x - g.cx, R.camera.position.z - g.cz) > g.r && (me.st === "dead" || inGas);
    R.grade.uniforms.gas.value += ((camInGas ? 1 : 0) - R.grade.uniforms.gas.value) * Math.min(1, dt * 3);
    $("gastint").style.opacity = inGas ? 1 : 0;
    G.hurt = Math.max(0, G.hurt - dt * 0.9); R.grade.uniforms.hurt.value = G.hurt * 0.8 + (me.st !== "dead" && (me.hp < 30 || me.st === "down") ? 0.25 + Math.sin(t * 5) * 0.08 : 0);
    const ap = hudPlayer || me;
    const sc = (ap.adsT > 0.7 && Sim.curWeapon(ap) && WEAPONS[Sim.curWeapon(ap).id].scope && (ap.st === "ground" || ap.st === "pit" || Sim.isGunner(ap)));
    const rangeDist = sc && G.aimHit ? Math.round(R.camera.position.distanceTo(_v.set(G.aimHit.x, G.aimHit.y, G.aimHit.z))) : null;
    HUD.updateHUD(rdt, G.M, hudPlayer, R.camera, { yaw: G.camYaw || G.yaw, scoped: sc, fp: G.camMode === "fp", rangeDist, steady: !!ap.steady });
    HUD.drawMinimap(G.M, hudPlayer, G.yaw);
    document.body.classList.toggle("in-veh", me.st === "veh");
    if (G.mapOpen) HUD.drawMap(G.M, hudPlayer || me, G.yaw);
    // audio state + live vehicle telemetry
    const intensity = g ? clamp(g.st / 5 + (G.M.t - (me.lastHitT || -99) < 8 || G.M.t - me.lastAtkT < 8 ? 0.3 : 0), 0, 1) : 0.2;
    AUD.musicUpdate(intensity);
    const pd = G.M.plane && !G.M.plane.gone ? R.camera.position.distanceTo(_v.set(G.M.plane.x, G.M.plane.y, G.M.plane.z)) : 1e9;
    const v0 = me.st === "veh" && me.veh ? me.veh : null, v = v0 && !v0.water ? v0 : null;
    let boatSpeed = 0, boatNear = 0;
    if (v0 && v0.water) { boatSpeed = Math.hypot(v0.speed, v0.latV || 0); boatNear = 1; }
    else for (const b of G.M.vehicles) { if (!b.water || b.dead || b.driver == null) continue; const d = listenerDist(b.x, b.y, b.z); const k = clamp(1 - d / 90, 0, 1); if (k > boatNear) { boatNear = k; boatSpeed = Math.hypot(b.speed, b.latV || 0); } }
    const vehSpeed = v ? Math.hypot(v.speed, v.latV || 0) : 0;
    const vehBoost = !!(v && me.inp && me.inp.sprint && v.speed > 5);
    const vehSkid = v && (Math.abs(v.latV || 0) > 2.5 || (me.inp && me.inp.handbrake && Math.abs(v.speed) > 6));
    const low = me.st === "down" ? 1 : (me.st === "ground" || me.st === "pit" || me.st === "veh") && me.hp < 35 && !me.god ? clamp((35 - me.hp) / 30, 0.25, 1) : 0;
    AUD.updateLoops(dt, {
      fall: me.st === "fall", chute: me.st === "chute",
      speed: Math.hypot(me.vx, me.vy, me.vz), alt: me.y,
      gas: inGas ? 1 : camInGas ? 0.6 : (g ? clamp(1 - Math.abs(Math.hypot(me.x - g.cx, me.z - g.cz) - g.r) / 30, 0, 0.5) : 0),
      plane: me.st === "plane" ? 1 : clamp(1 - pd / 700, 0, 1),
      calm: me.st === "ground" && G.M.t - (me.lastHitT || -99) > 15, menu: false,
      low, vehSpeed, vehBoost, vehSkid, boatSpeed, boatNear
    });
    updateFX(dt, R.camera, G.M);
    updateSun(R.camera.position.x, R.camera.position.z);
    trackFps(dt);
  } else {
    // title: demo plane circles the island
    const a = t * 0.05; G.demoPlane.visible = true; G.demoPlane.position.set(Math.cos(a) * 600, 300, Math.sin(a) * 600); G.demoPlane.rotation.y = -a; updatePlaneMesh(G.demoPlane, dt, { ramp: 0, bank: 0.2 });
    updateFX(dt, R.camera, null); updateSun(R.camera.position.x * 0.2, R.camera.position.z * 0.2);
    AUD.updateLoops(dt, { menu: true, gas: 0, plane: 0, speed: 0, alt: 0, low: 0, vehSpeed: 0, vehBoost: false, vehSkid: false });
  }
  updateWorld(dt, R.camera);
  renderFrame();
  renderPreview(dt, t);
}
function trackFps(dt) {
  const F = G.fps; if (F.locked || R.quality !== "high") return;
  F.acc += dt; F.n++;
  if (F.acc >= 1) { const fps = F.n / F.acc; F.acc = 0; F.n = 0; F.low = fps < 40 ? F.low + 1 : 0; if (F.low >= 3) { F.low = 0; setQuality("low"); S.quality = "low"; HUD.toast("Quality: LOW (auto)"); F.locked = true; } }
}

// ---------------------------------------------------------------------------------------------
// test / debug API
window.LZ_R = R;
window.LZ = {
  state() {
    const M = G.M, me = G.me;
    return { mode: G.mode, quality: R.quality, squads: !!(M && M.squads), resurgence: !!(M && M.resurgence), resurgeActive: !!(M && M.resurgeActive), fireSaleT: M ? +(M.fireSaleT || 0).toFixed(1) : 0, weaponsLoaded: Object.keys(A.guns).length, t: M ? +M.t.toFixed(2) : 0, alive: M ? M.alive : 0, over: M ? M.over : false, winner: M && M.winner ? M.winner.name : null, results: !!G.resultsShown,
      me: me ? { st: me.st, x: +me.x.toFixed(1), y: +me.y.toFixed(1), z: +me.z.toFixed(1), hp: +me.hp.toFixed(1), armor: Sim.armor(me), cash: me.cash, mask: +me.mask.toFixed(1), selfRev: !!me.selfRev, perk: me.perk || null, tacT: +(me.tacT || 0).toFixed(2), stimT: +(me.stimT || 0).toFixed(2), stim: me.inv.stim || 0, keycard: me.inv.keycard || 0, resurgeT: +(me.resurgeT || 0).toFixed(1), uavT: +me.uavT.toFixed(1), airstrikes: me.airstrikes, slideT: +me.slideT.toFixed(2), veh: me.veh ? { id: me.veh.id, kind: me.veh.kind, seat: me.seat, spd: +me.veh.speed.toFixed(1), hp: me.veh.hp, x: +me.veh.x.toFixed(1), z: +me.veh.z.toFixed(1) } : null, contract: me.contract ? { kind: me.contract.kind, t: +me.contract.t.toFixed(1) } : null, kills: me.kills, dmg: Math.round(me.dmg), place: me.place, slot: me.inv.slot, w: me.inv.w.map((w) => w && { id: w.id, r: w.r, mag: w.mag }), ammo: { ...me.inv.ammo }, act: me.act && me.act.k, adsT: me.adsT, inGas: !!me.inGas, plates: me.inv.plate } : null,
      pit: M && M.pit ? { active: M.pit.active, countdown: +M.pit.countdown.toFixed(2), t: +M.pit.t.toFixed(1), ot: M.pit.ot, wid: M.pit.wid } : null,
      chopper: M && M.chopper && !M.chopper.dead ? { hp: Math.round(M.chopper.hp), maxHp: M.chopper.maxHp, x: +M.chopper.x.toFixed(1), y: +M.chopper.y.toFixed(1), z: +M.chopper.z.toFixed(1) } : null,
      vaults: M && M.vaults ? M.vaults.map((v) => ({ id: v.id, name: v.name, open: !!v.open })) : [],
      floorWeapons: M ? M.items.filter((it) => it.k === "weapon").length : 0,
      vehicles: M ? M.vehicles.length : 0, buyStations: W && W.buyStations ? W.buyStations.length : 0, ziplines: W && W.ziplines ? W.ziplines.length : 0, contracts: M ? M.contracts.length : 0, drops: M ? M.drops.length : 0, strikes: M ? M.strikes.length : 0,
      gas: M && M.gas ? { st: M.gas.st, ph: M.gas.ph, r: Math.round(M.gas.r), t: +M.gas.t.toFixed(1) } : null, bots: M ? M.players.filter((p) => p.bot).map((p) => ({ n: p.name, st: p.st, m: p.ai && p.ai.mode, k: p.kills, hp: Math.round(p.hp), ally: me ? Sim.isAlly(me, p) : false })) : [] };
  },
  play(o = {}) { initAudioSafe(); newMatch(o); deploy(); return this.state(); },
  trios(o = {}) { G.squads = true; G.resurgence = false; return this.play(Object.assign({ squads: true, resurgence: false }, o)); },
  resurgence(o = {}) { G.squads = true; G.resurgence = true; return this.play(Object.assign({ squads: true, resurgence: true }, o)); },
  event(kind) { if (!G.M) return false; const ok = Sim.triggerWorldEvent(G.M, kind); handleEvents(false); return ok; },
  range() { G.resurgence = false; startRange(); return this.state(); },
  lobby() { startLobby(); },
  title() { toTitle(); },
  advance(sec, fast = true) { if (!G.M) return; simSteps(sec, fast); return this.state(); },
  step(n = 1) { if (!G.M) return; for (let i = 0; i < n; i++) { humanInput(DT); stepSimTick(); } handleEvents(false); return this.state(); },
  jump() { if (G.me) G.me.inp.jump = true; },
  teleport(x, z, y) { const me = G.me; if (!me) return; me.x = x; me.z = z; me.y = y != null ? y : groundAt(W, x, z, terrainH(W, x, z) + 1.2); me.st = "ground"; me.onGround = true; me.vx = me.vy = me.vz = 0; },
  look(yaw, pitch) { G.yaw = yaw; G.pitch = pitch; },
  input(o) { G.testInput = o; },
  give(wid, r = 2) { const me = G.me; const s = me.inv.w[0] ? (me.inv.w[1] ? me.inv.slot % 2 : 1) : 0; me.inv.w[s] = { id: wid, r, mag: WEAPONS[wid].mag }; me.inv.slot = s; me.inv.ammo[WEAPONS[wid].ammo] = AMMO[WEAPONS[wid].ammo].max; return s; },
  kit() { const me = G.me; me.pl = [50, 50, 50]; Object.assign(me.inv, { plate: 5, bandage: 6, medkit: 3, frag: 3, smoke: 2, stim: 2 }); },
  cash(n = 5000) { if (G.me) G.me.cash = n; return G.me && G.me.cash; },
  buy(id) { if (!G.M || !G.me) return null; const r = Sim.buyItem(G.M, G.me, id); handleEvents(false); return r; },
  openBuy(on = true) { if (on) openBuyMenu(); else closeBuyMenu(); },
  driveNearest() { if (!G.M || !G.me) return false; let best = null, bd = 1e9; for (const v of G.M.vehicles) { if (v.dead) continue; const d = Math.hypot(v.x - G.me.x, v.z - G.me.z); if (d < bd) { bd = d; best = v; } } if (!best) return false; G.me.x = best.x; G.me.z = best.z; G.me.y = best.y; G.me.st = "ground"; const ok = Sim.enterVehicle(G.M, G.me, best); handleEvents(false); return ok; },
  // vehicles: list them; board one (id or kind, nearest of that kind) in a given seat (-1 = first free); switch seat
  vehicles() { return G.M ? G.M.vehicles.map((v) => ({ id: v.id, kind: v.kind, x: +v.x.toFixed(1), y: +v.y.toFixed(2), z: +v.z.toFixed(1), yaw: +v.yaw.toFixed(2), spd: +v.speed.toFixed(1), hp: v.hp, dead: v.dead, occ: v.occ ? v.occ.slice() : [v.driver] })) : []; },
  enterVehicle(which, seat = -1) {
    const M = G.M, me = G.me; if (!M || !me) return false;
    let v = typeof which === "number" ? M.vehicles.find((q) => q.id === which) : null;
    if (!v) { let bd = 1e9; for (const q of M.vehicles) { if (q.dead || (which && q.kind !== which)) continue; const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < bd) { bd = d; v = q; } } }
    if (!v) return false;
    if (me.st === "veh") Sim.exitVehicle(M, me);
    me.x = v.x; me.z = v.z; me.y = v.y; me.st = "ground"; me.swim = false;
    const ok = Sim.enterVehicle(M, me, v, seat); handleEvents(false); return ok ? { id: v.id, kind: v.kind, seat: me.seat } : false;
  },
  seat(n = -1) { const M = G.M, me = G.me; if (!M || !me || me.st !== "veh") return false; const ok = Sim.switchSeat(M, me, n); handleEvents(false); return ok ? me.seat : false; },
  exitVehicle() { const ok = G.me && Sim.exitVehicle(G.M, G.me); handleEvents(false); return !!ok; },
  startPit() { if (!G.M || !G.me) return false; const ok = Sim.enterPit(G.M, G.me); handleEvents(false); return ok; },
  strike(x, z) { if (!G.M || !G.me) return false; G.me.airstrikes = Math.max(1, G.me.airstrikes); const tx = x != null ? x : (G.aimHit ? G.aimHit.x : G.me.x); const tz = z != null ? z : (G.aimHit ? G.aimHit.z : G.me.z - 25); const ok = Sim.triggerAirstrike(G.M, G.me, tx, groundAt(W, tx, tz, 999), tz); handleEvents(false); return ok; },
  god(on = true) { if (G.me) G.me.god = on; },
  gasStage(n) { Sim.forceGasStage(G.M, n); handleEvents(false); return this.state().gas; },
  spawnBots(n = 2, dist = 25) { const M = G.M, me = G.me; const out = []; for (let i = 0; i < n; i++) { const a = i / n * 6.28, x = me.x + Math.cos(a) * dist, z = me.z + Math.sin(a) * dist; const p = Sim.addPlayer(M, CALLSIGNS[(i + 5) % CALLSIGNS.length], { bot: true, st: "ground", x, z, y: groundAt(W, x, z, 999) }); p.onGround = true; p.inv.w[0] = { id: "falcon", r: 1, mag: 30 }; p.inv.ammo.heavy = 120; p.ai = { poi: POIS[0], tx: x, tz: z, jumpS: 0, mode: "rotate", think: 0, goal: null, enemy: null, seenT: -99, react: 0, aimY: 0, aimP: 0, errY: 0, errP: 0, trackT: 0, burst: 0, burstCd: 0, strafe: 1, strafeT: 0, crouchT: 0, stuckT: 0, lastX: x, lastZ: z, detT: 0, detA: 0, wanderT: 0, coverT: 0, grenT: 99, rng: mulberry32(i * 7 + 3), stuckN: 0, diff: { ...DIFFICULTY.normal }, heardT: -99, semi: false, lookY: 0 }; G.av.set(p.id, new Avatar(rivalStyle(p.id * 13 + i))); out.push(p.name); } return out; },
  cam(mode) { G.camMode = mode; },
  quality(q) { setQuality(q); },
  watch(name) { G.watch = name ? G.M.players.find((p) => p.name === name) : null; return !!G.watch; },
  toCenter() { const P = G.M.plane; const s = -(P.ax * P.dx + P.az * P.dz) - P.s; if (s > 0) simSteps(s / P.speed, true); return P.s; },
  preset(p) { applyPreset(p); },
  pause(on) { setPause(on); },
  map(on) { toggleMap(on); },
  free(x, y, z, yaw, pitch) { G.freeCam = x == null ? null : { x, y, z, yaw, pitch }; },
  speed(k) { G.timeScale = k; },
  results() { showResults(false); },
  G
};
boot();
