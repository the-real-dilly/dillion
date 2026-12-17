// THIN AIR — entry point: boot, game flow, fixed-step loop, events -> audio/HUD/camera, test API.

import { buildMountain } from "./mountain.js?v=20261216133009";
import { createSim, drain } from "./sim.js?v=20261216133009";
import { createFlow, DEFAULT_CFG } from "./flow.js?v=20261216133009";
import { createRender, pickQuality } from "./render.js?v=20261217115000";
import { createCameraRig } from "./camera.js?v=20261217115000";
import { createInput } from "./input.js?v=20261217115000";
import * as look from "./look.js?v=20261217115000";
import * as climbers from "./climbers.js?v=20261217115000";
import * as props from "./props.js?v=20261217115000";
import * as hallucinations from "./hallucinations.js?v=20261217115000";
import * as sky from "./sky.js?v=20261217115000";
import * as fx from "./fx.js?v=20261216133009";
import * as audioMod from "./audio.js?v=20261216133009";
import { createHud } from "./hud.js?v=20261217115000";

const art = { look, climbers, props, hallucinations, sky, fx };

const STEP = 1 / 60;
const qs = new URLSearchParams(location.search);
const boot = document.getElementById("boot");
const bootMsg = (t) => { const e = document.getElementById("bootMsg"); if (e) e.textContent = t; };

const storage = {
  get: (k) => { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { window.localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};

const mobile = qs.has("mobile") || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

async function main() {
  bootMsg("Raising the Brinehorn…");
  await new Promise((r) => setTimeout(r, 30));
  const t0 = performance.now();
  const M = buildMountain();
  const flow = createFlow(storage);
  const S = flow.settings;
  const canvas = document.getElementById("view");
  let quality = pickQuality(qs.get("quality") || S.quality, mobile);
  bootMsg("Pitching tents…");
  await new Promise((r) => setTimeout(r, 0));
  const R = createRender(M, { art, canvas, quality, fov: S.fov, preserveDrawingBuffer: qs.has("shots") });
  const cam = createCameraRig(R.camera, M);
  cam.mode = "orbit";
  cam.firstPerson = !!S.firstPerson;
  cam.setBaseFov(S.fov || 65);
  const hud = createHud(document.body);
  hud.setLayout(mobile);
  const audio = audioMod.createAudio({});
  audio.setVolume(S.volume);
  if (audio.setMusicVolume) audio.setMusicVolume(S.music ?? 0.65);
  const input = createInput(canvas, { onUnlock: () => { if (flow.screen === "climb" && !G.paused && !window.TA_HOLD_RAF) pause(true); } });
  input.sens = S.sens; input.invert = !!S.invert;
  const unlockAudio = () => { audio.start(); };
  window.addEventListener("pointerdown", unlockAudio, { once: false });
  window.addEventListener("keydown", unlockAudio, { once: false });

  const G = {
    sim: null, cfg: { ...DEFAULT_CFG, ...flow.save.lastCfg }, paused: false, slowmo: 0, timeScale: 1,
    phaseSeen: null, phaseT: 0, t: 0, fps: 60, fpsAcc: 0, fpsN: 0, lowFpsT: 0, frames: 0, settingsFrom: "title",
    seed: (qs.get("seed") | 0) || ((Date.now() / 1000) | 0),
  };
  // A static expedition at first light. The pose, breeze and camera still
  // animate, but the simulation clock and the player's save never advance.
  function titleScene() {
    const sim = createSim({ M, section: 4, team: 0, seed: 7, suits: look.SUIT_PRESETS, halluList: hallucinations.HALLUCINATIONS });
    sim.teleport({ x: 123, z: 174 });
    Object.assign(sim.player, { yaw: 1.48, mode: "rest", hypoxia: 0 });
    sim.sun = { elev: 8, dir: [-0.79, 0.365, -0.615] };
    sim.night = 0;
    sim.weather.storm = 0;
    sim.weather.whiteout = 0;
    return sim;
  }
  const scenery = titleScene();
  G.sim = scenery;
  cam.update(0, scenery);
  R.warm(R.camera.position);
  R.update(scenery, 0, 0, { firstPerson: false, dir: cam.dir });

  // ---------------------------------------------------------------- screens
  const sectionsForSetup = () => M.sections.map((s, i) => ({ idx: i, name: s.name, camp: M.camps[i].name, alt: M.camps[i].alt, locked: i > flow.save.unlocked && !qs.has("unlockall") }));
  function showTitle() {
    if (G.sim !== scenery) {
      R.clearActors();
      R.fx.setFlash(null);
      G.sim = scenery;
    }
    flow.go("title");
    audio.stopAll && audio.stopAll();
    hud.hide(); hud.showPlay(false);
    input.showTouch(false);
    cam.mode = "orbit";
    hud.show("title", { best: flow.save.best, summits: flow.save.summits, unlocked: flow.save.unlocked, onAction: (a) => { audio.event("ui", { kind: "click" }); if (a === "play") showSetup(); else if (a === "settings") showSettings("title"); } });
  }
  function showSetup() {
    flow.go("setup");
    hud.hide();
    hud.show("setup", {
      cfg: G.cfg, suits: look.SUIT_PRESETS, sections: sectionsForSetup(),
      onChange: (cfg) => { G.cfg = cfg; audio.event("ui", { kind: "tick" }); },
      onAction: (a, cfg) => { audio.event("ui", { kind: "click" }); if (a === "start") startGame(cfg); else showTitle(); },
    });
  }
  function showSettings(from) {
    G.settingsFrom = from;
    flow.go("settings");
    hud.hide("settings");
    hud.show("settings", {
      settings: flow.settings,
      onChange: (k, v) => applySetting(k, v),
      onAction: () => { hud.hide("settings"); if (G.settingsFrom === "pause") { flow.go("pause"); } else showTitle(); },
    });
  }
  function applySetting(k, v) {
    flow.setSetting(k, v);
    if (k === "sens") input.sens = v;
    if (k === "invert") input.invert = !!v;
    if (k === "fov") cam.setBaseFov(v);
    if (k === "volume") audio.setVolume(v);
    if (k === "music" && audio.setMusicVolume) audio.setMusicVolume(v);
    if (k === "hypoFx" && G.sim) G.sim.fxIntensity = v;
    if (k === "firstPerson") cam.setFirstPerson(!!v);
    if (k === "quality") { quality = pickQuality(v, mobile); R.setQuality(quality); }
  }
  function pause(on) {
    if (flow.screen !== "climb" && flow.screen !== "pause" && flow.screen !== "settings") return;
    G.paused = on;
    if (on) {
      input.unlock();
      flow.go("pause");
      hud.show("pause", { onAction: (a) => {
        audio.event("ui", { kind: "click" });
        if (a === "resume") pause(false);
        else if (a === "settings") showSettings("pause");
        else if (a === "restart") { audio.stopAll && audio.stopAll(); pause(false); R.tracks.clear(); G.sim.startSection(G.sim.section); cam.snapBehind(G.sim.player.yaw); }
        else if (a === "quit") { G.paused = false; hud.hide(); showTitle(); }
      } });
    } else {
      hud.hide("pause"); hud.hide("settings");
      flow.go("climb");
      input.clearEdges();
    }
  }

  function startGame(cfg = {}) {
    G.cfg = { ...DEFAULT_CFG, ...G.cfg, ...cfg };
    flow.setCfg({ team: G.cfg.team, position: G.cfg.position, difficulty: G.cfg.difficulty, suit: G.cfg.suit, section: G.cfg.section });
    audio.stopAll && audio.stopAll();
    R.fx.setFlash(null);
    R.clearActors();
    G.sim = createSim({
      M, section: G.cfg.section | 0, team: G.cfg.team, position: G.cfg.position, difficulty: G.cfg.difficulty,
      seed: cfg.seed ?? G.seed++, suit: G.cfg.suit, suits: look.SUIT_PRESETS, halluList: hallucinations.HALLUCINATIONS,
      hypoFx: flow.settings.hypoFx, autopilot: !!cfg.autopilot,
    });
    G.phaseSeen = "climb"; G.phaseT = 0; G.paused = false;
    hud.hide();
    hud.clearFeed && hud.clearFeed();
    hud.showPlay(true);
    input.showTouch(mobile);
    input.clearEdges();
    cam.mode = "chase";
    cam.snapBehind(G.sim.player.yaw);
    flow.go("climb");
    audio.event("ui", { kind: "start" });
    const sec = M.sections[G.sim.section];
    hud.toast(`${sec.name} — ${sec.blurb}`, "info");
    return G.sim;
  }

  function onPhase(sim) {
    if (sim.phase === G.phaseSeen) return;
    G.phaseSeen = sim.phase; G.phaseT = 0;
    if (sim.phase === "climb") return;
  }
  function phaseScreens(sim, dt) {
    G.phaseT += dt;
    if (sim.phase === "camp" && flow.screen === "climb" && G.phaseT > 1.2) {
      const idx = sim.section;
      flow.unlock(idx + 1);
      flow.go("camp");
      input.unlock();
      const next = M.sections[idx + 1];
      hud.show("camp", {
        camp: M.camps[idx + 1], next, time: sim.stats.sectionTimes[idx] || sim.sectionT, stats: sim.stats,
        team: sim.climbers.map((c) => ({ name: c.name, o2: c.o2, color: c.look.suit })),
        onAction: (a) => {
          audio.event("ui", { kind: "click" });
          if (a === "continue") { audio.stopAll && audio.stopAll(); hud.hide("camp"); hud.clearFeed && hud.clearFeed(); R.tracks.clear(); sim.startSection(idx + 1, true); G.phaseSeen = "climb"; cam.snapBehind(sim.player.yaw); flow.go("climb"); hud.showPlay(true); hud.toast(`${next.name} — ${next.blurb}`, "info"); }
          else { hud.hide(); showTitle(); }
        },
      });
    }
    if (sim.phase === "fell" && flow.screen === "climb" && G.phaseT > 0.25) {
      flow.go("fell");
      input.unlock();
      hud.show("fell", {
        camp: M.camps[sim.section],
        onAction: (a) => {
          audio.event("ui", { kind: "click" });
          if (a === "retry") { audio.stopAll && audio.stopAll(); hud.hide("fell"); R.tracks.clear(); sim.startSection(sim.section, true); G.phaseSeen = "climb"; cam.snapBehind(sim.player.yaw); flow.go("climb"); hud.showPlay(true); }
          else { hud.hide(); showTitle(); }
        },
      });
    }
    if (sim.phase === "summit" && flow.screen === "climb" && G.phaseT > 2.6) {
      flow.go("summit");
      input.unlock();
      flow.recordSummit(sim.stats, G.cfg);
      hud.show("summit", { stats: sim.stats, cfg: G.cfg, best: flow.save.best, sectionNames: M.sections.map((x) => x.name), onAction: (a) => { audio.event("ui", { kind: "click" }); hud.hide(); if (a === "again") showSetup(); else showTitle(); } });
    }
  }

  // ---------------------------------------------------------------- events -> audio / camera / fx / hud
  function handleEvents(sim) {
    const { events, callouts, toasts } = drain(sim);
    const P = sim.player;
    for (const e of events) {
      const isP = e.id === P.id;
      switch (e.type) {
        case "step":
          R.tracks.step(sim.climbers.find(c => c.id === e.id));
          if (isP) audio.event("step", { surface: e.surface });
          if (e.q === "good" && e.x != null) R.puff(e.x, e.y, e.z, 10, 1.8);
          break;
        case "axe":
          if (isP) audio.event("axe", {});
          if (e.x != null) R.puff(e.x, e.y, e.z, 14, 2.4);
          break;
        case "jump":
          if (isP) audio.event("jump", {});
          if (e.x != null) R.puff(e.x, e.y, e.z, 18, 2.2);
          break;
        case "combo":
          if (isP) audio.event("combo", { combo: e.combo });
          break;
        case "recover":
          if (isP) { audio.event("recover", {}); cam.bump(0.16); }
          break;
        case "slip": if (isP) audio.event("slip", {}); break;
        case "fall": {
          audio.event("fall", {});
          R.puff(e.x, e.y, e.z, 45, 3.5);
          cam.startDrama("fall", { x: e.x, y: e.y, z: e.z }, 1.6);
          break;
        }
        case "catch": {
          audio.event("arrest", {});
          R.puff(e.x, e.y, e.z, 32, 2.8);
          cam.startDrama("catch", { x: e.x, y: e.y, z: e.z }, 1.35);
          G.slowmo = 0.28;
          R.fx.setFlash(0xd8f0ff, 0.28, 2.8);
          break;
        }
        case "teamSlide": {
          audio.event("fall", {});
          cam.startDrama("slide", { x: P.x, y: P.y, z: P.z }, 2.4);
          for (const c of sim.climbers) R.puff(c.x, c.y, c.z, 70, 5);
          break;
        }
        case "bridgeCollapse": case "corniceCollapse": R.puff(e.x, e.y, e.z, 80, 4.5); audio.event("avalanche", { dist: 5 }); cam.bump(0.38); break;
        case "ropeTaut": audio.event("ropeTaut", { amount: e.amount }); break;
        case "gustTell": audio.event("gust", { amount: e.amount * 0.4 }); break;
        case "gust": audio.event("gust", { amount: e.amount }); cam.bump(0.22 * e.amount); break;
        case "avalanche": audio.event("avalanche", { dist: e.dist }); if (e.slough) cam.bump(0.28); break;
        case "icefallTell": audio.event("icefall", { pos: e.pos, tell: true }); break;
        case "icefall": audio.event("icefall", { pos: e.pos }); cam.bump(0.32); break;
        case "o2": case "o2swap": case "cache": case "give": audio.event("o2", { on: e.on !== false }); break;
        case "camp": audio.event("camp", {}); break;
        case "summit": audio.event("summit", {}); break;
        case "ping": audio.event("ping", {}); break;
        case "hallucination": audio.event("hallucination", { id: e.id, pos: e.pos, on: e.on, sound: e.sound }); break;
        case "clip": case "reclip": case "unclip": case "fakeClip": case "reveal": if (isP || e.type === "reveal") audio.event("ui", { kind: e.type }); break;
        case "sectionStart": break;
        default: break;
      }
    }
    for (const c of callouts) { if (hud.callout) hud.callout(c); else hud.toast(`${c.name}: ${c.text}`, "info"); }
    for (const t of toasts) hud.toast(t.text, t.kind);
  }

  // ---------------------------------------------------------------- stepping
  function stepOnce(dt) {
    const sim = G.sim;
    G.t += dt;
    if (flow.screen === "climb" && !G.paused) {
      const s = input.sample();
      if (s.pause) { pause(true); return; }
      if (s.view) { cam.setFirstPerson(!cam.firstPerson); flow.setSetting("firstPerson", cam.firstPerson); }
      cam.addLook(s.look.dx, s.look.dy);
      const [mx, mz] = cam.moveFrom(s.ax, s.ay);
      const P = sim.player;
      const pin = { mx, mz, ax: s.ax, ay: s.ay, stepL: s.stepL, stepR: s.stepR, brace: s.brace, sprint: s.sprint, jump: s.jump, haul: s.haul, clip: s.clip, give: s.give, flowSet: s.flowSet, flowDelta: s.flowDelta };
      if (s.flowCycle) pin.flowSet = (P.flowSet + 1) % 5;
      if (pin.flowSet != null || pin.flowDelta) audio.event("o2", { on: true });
      sim.view = cam.view();
      sim.step(dt, pin);
      if (s.ping) { const v = cam.view(); sim.ping(v.pos, v.dir); }
    } else if (sim && flow.screen !== "title" && flow.screen !== "setup" && !(flow.screen === "settings" && G.settingsFrom === "title") && !G.paused) {
      sim.step(dt, {}); // camp / fell / summit: idle animation + rope settling
    } else if (flow.screen === "pause" || G.paused) {
      input.sample();
    }
    if (sim && flow.screen !== "title" && flow.screen !== "setup") {
      handleEvents(sim);
      onPhase(sim);
      phaseScreens(sim, dt);
    }
  }

  function visuals(dt, render = true) {
    const sim = G.sim;
    const playing = flow.screen !== "title" && flow.screen !== "setup" && !(flow.screen === "settings" && G.settingsFrom === "title");
    cam.mode = playing ? "chase" : "orbit";
    if (mobile) input.showTouch(flow.screen === "climb" && !G.paused);
    cam.update(dt, sim, { hypoxia: sim.player.hypoxia, fx: flow.settings.hypoFx, shake: flow.settings.shake !== false });
    R.update(sim, dt, G.t, { firstPerson: playing && cam.firstPerson, dir: cam.dir });
    if (!render) return;
    const hyp = playing ? sim.player.hypoxia * flow.settings.hypoFx : 0;
    const slough = sim.hazards.slough && sim.hazards.slough.phase === "active" && sim.inSloughZone(sim.player) ? 0.45 : 0;
    R.fx.setWhiteout(playing ? Math.max(sim.weather.whiteout || 0, slough) : 0);
    R.render(dt, hyp, Math.sin(G.t * (2 + hyp * 3)) * 0.5 + 0.5);
    if (playing && (flow.screen === "climb" || G.paused)) {
      const h = sim.hudData();
      const pings = [];
      for (const c of sim.climbers) if (c.ping) {
        const p = R.project(c.ping.x, c.ping.y + 1.2, c.ping.z);
        if (p) pings.push({ sx: p.sx, sy: p.sy, kind: c.ping.kind, who: c.name, label: c.ping.kind === "nothing" ? "nothing there?" : c.ping.kind === "spot" ? "here" : c.ping.kind.replace("-hidden", "") });
      }
      h.pings = pings;
      h.showControls = sim.sectionT < 10 && !G.paused && input.lastDevice === "kbm";
      hud.update(h, dt);
    }
    audio.update(dt, R.camera, {
      wind: (sim.weather.wind || 0.2) + (sim.hazards.gust && sim.hazards.gust.phase === "active" ? sim.hazards.gust.str : 0),
      hypoxia: playing ? sim.player.hypoxia : 0,
      breath: sim.player.breath,
      alt: sim.M.altOf(sim.player.y),
      storm: sim.weather.storm,
      stamina: sim.player.stamina,
      speed: sim.player.speed,
      exertion: sim.player.exertion,
      o2Flow: sim.player.o2Flow,
    });
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now(), acc = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    const raw = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (window.TA_HOLD_RAF) return;
    G.fpsAcc += raw; G.fpsN++;
    if (G.fpsAcc >= 1) { G.fps = G.fpsN / G.fpsAcc; G.fpsAcc = 0; G.fpsN = 0; autoQuality(); }
    let dt = raw;
    if (G.slowmo > 0) { G.slowmo -= raw; dt *= 0.38; }
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 5) { stepOnce(STEP); acc -= STEP; n++; }
    if (n >= 5) acc = 0;
    visuals(raw);
    G.frames++;
  }
  function autoQuality() {
    if (flow.settings.quality !== "auto" || flow.screen !== "climb") { G.lowFpsT = 0; return; }
    if (quality === "high" && G.fps < 38) { G.lowFpsT++; if (G.lowFpsT >= 4) { quality = "low"; R.setQuality("low"); hud.toast("Graphics set to Low for smoother play", "info"); } }
    else G.lowFpsT = 0;
  }

  window.addEventListener("resize", () => R.resize());
  document.addEventListener("visibilitychange", () => { if (document.hidden && flow.screen === "climb" && !window.TA_HOLD_RAF) pause(true); });

  // ---------------------------------------------------------------- test API
  const TA = {
    ready: false,
    version: "20261214120000",
    start(o = {}) {
      const cfg = { section: o.section ?? 0, team: o.team ?? 2, difficulty: o.difficulty || "normal", position: o.position || "lead", suit: o.suit ?? 0, seed: o.seed ?? 1, autopilot: !!o.autopilot };
      if (typeof cfg.section === "string") cfg.section = Math.max(0, M.sections.findIndex((s) => s.id === cfg.section));
      startGame(cfg);
      visuals(0);
      return TA.state();
    },
    frame(dt = STEP, n = 1) {
      for (let i = 0; i < n; i++) { stepOnce(dt); visuals(dt, i === n - 1); }
      return TA.state();
    },
    state() {
      const base = G.sim ? G.sim.state() : {};
      return { screen: flow.screen, paused: G.paused, quality, mobile, fps: +G.fps.toFixed(1), render: R.info(), hud: G.sim && flow.screen !== "title" ? G.sim.hudData() : null, ...base };
    },
    teleport(w) { G.sim.teleport(w); cam.snapBehind(G.sim.player.yaw); return TA.state(); },
    teleportS(s) { G.sim.teleportS(s); cam.snapBehind(G.sim.player.yaw); return TA.state(); },
    setO2(v) { G.sim.setO2(v); },
    setHypoxia(v) { G.sim.setHypoxia(v); },
    forceSlip(id) { return G.sim.forceSlip(id); },
    forceHallucination(id, near) {
      G.sim.view = cam.view();
      const h = G.sim.forceHallucination(id) || null;
      if (h && near && !h.ladder && !h.rope) { // test helper: put it in plain view
        const v = cam.view(), d = typeof near === "number" ? near : 16, hl = Math.hypot(v.dir[0], v.dir[2]) || 1;
        const fx2 = v.dir[0] / hl, fz2 = v.dir[2] / hl; // ahead and a little to the right of the line of the rope
        h.x = G.sim.player.x + fx2 * d - fz2 * d * 0.45; h.z = G.sim.player.z + fz2 * d + fx2 * d * 0.45; h.y = M.height(h.x, h.z);
        h.yaw = Math.atan2(G.sim.player.x - h.x, G.sim.player.z - h.z);
      }
      return h;
    },
    ping(at) {
      const v = cam.view();
      if (at && "x" in at) { const dx = at.x - v.pos.x, dy = at.y - v.pos.y, dz = at.z - v.pos.z, l = Math.hypot(dx, dy, dz) || 1; return G.sim.ping(v.pos, [dx / l, dy / l, dz / l]); }
      return G.sim.ping(v.pos, v.dir);
    },
    brace(on) { G.sim.forceBrace = !!on; },
    autopilot(on) { G.sim.autopilotOn = !!on; },
    // extras for tests / tooling
    screen: () => flow.screen,
    showTitle, showSetup, pause,
    completeSection() { G.sim.completeSection(); },
    renderInfo: () => R.info(),
    /** CPU cost per 60 Hz frame (ms): sim step, scene sync (no GPU), and a full rendered frame. */
    profile(n = 120) {
      const t0 = performance.now();
      for (let i = 0; i < n; i++) stepOnce(STEP);
      const t1 = performance.now();
      for (let i = 0; i < n; i++) visuals(STEP, false);
      const t2 = performance.now();
      for (let i = 0; i < 10; i++) visuals(STEP, true);
      const t3 = performance.now();
      return { simMs: +((t1 - t0) / n).toFixed(3), sceneMs: +((t2 - t1) / n).toFixed(3), frameMs: +((t3 - t2) / 10).toFixed(2) };
    },
    setQuality(q) { quality = q; R.setQuality(q); },
    look(dx, dy) { cam.addLook(dx, dy); },
    get sim() { return G.sim; },
    get M() { return M; },
    get R() { return R; },
    get flow() { return flow; },
    clearSave() { flow.reset(); },
  };
  window.TA = TA;

  showTitle();
  if (boot) boot.classList.add("hidden");
  requestAnimationFrame(tick);
  TA.ready = true;
  TA.bootMs = Math.round(performance.now() - t0);
  if (qs.has("autostart")) TA.start({ section: +qs.get("section") || 0, team: qs.has("team") ? +qs.get("team") : 2, difficulty: qs.get("difficulty") || "normal" });
}

main().catch((e) => {
  console.error(e);
  const f = document.getElementById("fatal");
  if (f) { f.classList.remove("hidden"); f.textContent = "THIN AIR could not start: " + (e && e.message ? e.message : e); }
  if (boot) boot.classList.add("hidden");
});
