// =====================================================================
// DILLY GONE MAD — "REDEMPTION: FOR LOS PEPINOS"
// 56-SECOND HYBRID LIVE-ACTION CGI + REAL-TIME 3D GAMEPLAY TRAILER
//  - Dramatic Hollywood narrative arc: Dilly gives up a life of crime
//    in Los Pepinos, turns in his cherry-red convertible keys to
//    Admiral Brine, suits up on DNS Gherkin PCV-69, and leads the
//    assault on Tomato Island's Red Vine Power Station & Tomato Nuke Works
//    to save the city he loves!
//  - Seamlessly intercuts 6 photorealistic 16:9 Live-Action + CGI IMAX
//    cinema frames (with Ken Burns anamorphic drift, 35mm film grain,
//    lens flare sweeps & cinema flash-cuts) with LIVE real-time 3D
//    Three.js in-engine gameplay scenes!
//  - Custom Web Audio API Hollywood trailer score (solitary D-minor
//    piano -> Zimmer BWAAAM brass drops -> taiko war drums -> heroic
//    orchestral finale) + optional dramatic Web Speech narration!
// Exposes: window.DGM_REDEMPTION_TRAILER
// =====================================================================

function initRedemptionTrailer() {
  const C = window.DGM_CORE;
  if (!C || window.__dgmRedemptionTrailerReady) return;
  window.__dgmRedemptionTrailerReady = true;

  const {
    EXP, D, P, AU, tone, noiseHit, audioInit,
    showTitle, startGame, toggleMenu, worldLoad, spawnQ, clamp, lerp
  } = C;

  const qs = new URL(import.meta.url).search || "";
  const SHOTS = {
    s1: `img/redemption-trailer/shot1_outlaw.jpg${qs}`,
    s2: `img/redemption-trailer/shot2_island_omen.jpg${qs}`,
    s3: `img/redemption-trailer/shot3_turn_in.jpg${qs}`,
    s4: `img/redemption-trailer/shot4_flight_deck.jpg${qs}`,
    s5: `img/redemption-trailer/shot5_cockpit_dive.jpg${qs}`,
    s6: `img/redemption-trailer/shot6_chernobyl_climax.jpg${qs}`
  };
  // Preload all 6 Live-Action CGI frames smoothly in the background
  Object.values(SHOTS).forEach((src) => { const im = new Image(); im.src = src; });

  // -------------------------------------------------------------------
  // 1. CINEMA 2.39:1 IMAX OVERLAY + LIVE-ACTION KEN BURNS STAGE
  // -------------------------------------------------------------------
  const styleEl = document.createElement("style");
  styleEl.textContent = `
    #dgm-redemp-wrap { position:fixed; inset:0; z-index:240; display:none; overflow:hidden; pointer-events:none; font-family:'Barlow Condensed',Impact,system-ui,sans-serif; }
    #dgm-redemp-stage { position:absolute; inset:0; background:#000; opacity:0; transition:opacity 0.28s ease; overflow:hidden; }
    #dgm-redemp-stage.on { opacity:1; }
    #dgm-redemp-img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:50% 26%; transform-origin:50% 34%; will-change:transform; filter:contrast(1.06) saturate(1.05); }
    #dgm-redemp-vignette { position:absolute; inset:0; background:radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(0,0,0,0.68) 100%); pointer-events:none; }
    #dgm-redemp-flare { position:absolute; left:-30%; top:34%; width:160%; height:4px; background:linear-gradient(90deg,transparent 0%,rgba(56,189,248,0.0) 20%,rgba(125,211,252,0.55) 50%,rgba(250,204,21,0.35) 62%,transparent 85%); filter:blur(6px); opacity:0; mix-blend-mode:screen; pointer-events:none; }
    #dgm-redemp-flash { position:absolute; inset:0; background:#000; opacity:0; pointer-events:none; transition:opacity 0.14s ease-out; z-index:4; }
    .dgm-rt-bar { position:absolute; left:0; right:0; background:#000; z-index:6; display:flex; align-items:center; justify-content:space-between; padding:0 26px; pointer-events:auto; }
    #dgm-rt-top { top:0; height:10.5%; border-bottom:1px solid rgba(255,255,255,0.08); }
    #dgm-rt-bot { bottom:0; height:12%; border-top:1px solid rgba(255,255,255,0.08); flex-direction:column; justify-content:center; gap:7px; padding:6px 28px; }
    #dgm-rt-badge { position:absolute; top:13%; left:26px; z-index:7; display:inline-flex; align-items:center; gap:7px; padding:4px 11px; border-radius:6px; background:rgba(8,12,20,0.78); border:1px solid rgba(250,204,21,0.45); color:#fde047; font-size:12.5px; letter-spacing:2.2px; font-weight:800; backdrop-filter:blur(6px); }
    #dgm-rt-dot { width:8px; height:8px; border-radius:50%; background:#ef4444; box-shadow:0 0 10px #ef4444; }
    #dgm-rt-center { position:absolute; left:50%; bottom:16.5%; transform:translateX(-50%); z-index:7; text-align:center; width:92%; max-width:980px; text-shadow:0 6px 26px rgba(0,0,0,0.96), 0 0 14px rgba(0,0,0,0.9); }
    #dgm-rt-title { color:#ffffff; font-size:clamp(28px,4.4vw,54px); font-weight:900; letter-spacing:3.2px; line-height:1.03; text-transform:uppercase; }
    #dgm-rt-sub { color:#fde047; font-size:clamp(14px,1.7vw,20px); font-weight:700; letter-spacing:2.4px; margin-top:5px; text-transform:uppercase; }
    #dgm-rt-vo { color:#f1f5f9; font:600 clamp(14px,1.6vw,19px)/1.25 system-ui,-apple-system,sans-serif; text-align:center; text-shadow:0 2px 10px rgba(0,0,0,0.95); }
    #dgm-rt-progwrap { width:100%; max-width:740px; height:5px; background:rgba(255,255,255,0.16); border-radius:999px; cursor:pointer; overflow:hidden; position:relative; }
    #dgm-rt-prog { height:100%; width:0%; background:linear-gradient(90deg,#ef4444,#f59e0b,#facc15); border-radius:999px; }
    #dgm-rt-end { position:absolute; inset:10.5% 0 12% 0; z-index:8; display:none; flex-direction:column; align-items:center; justify-content:center; background:radial-gradient(circle,rgba(10,14,24,0.38),rgba(0,0,0,0.82)); pointer-events:auto; text-align:center; padding:18px; }
  `;
  document.head.appendChild(styleEl);

  const wrap = document.createElement("div");
  wrap.id = "dgm-redemp-wrap";
  wrap.innerHTML = `
    <div id="dgm-redemp-stage">
      <img id="dgm-redemp-img" alt="Dilly Gone Mad Redemption Live-Action CGI" />
      <div id="dgm-redemp-flare"></div>
      <div id="dgm-redemp-vignette"></div>
    </div>
    <div id="dgm-redemp-flash"></div>
    <div id="dgm-rt-top" class="dgm-rt-bar">
      <div style="display:flex;align-items:center;gap:12px;">
        <span style="color:#f87171;font-size:15px;letter-spacing:2.8px;font-weight:900;">🎬 DILLY GONE MAD · REDEMPTION</span>
        <span style="color:#94a3b8;font-size:12px;letter-spacing:1.8px;">LIVE-ACTION CGI + IN-ENGINE GAMEPLAY</span>
      </div>
      <div style="display:flex;align-items:center;gap:10px;">
        <span id="dgm-rt-clock" style="color:#cbd5e1;font-size:13px;letter-spacing:1.5px;">00:00 / 00:56</span>
        <button id="dgm-rt-voice" style="cursor:pointer;background:rgba(255,255,255,0.1);color:#fde047;border:1px solid rgba(250,204,21,0.45);border-radius:7px;padding:5px 10px;font:800 12px inherit;">🔊 VOICE ON</button>
        <button id="dgm-rt-invade" style="cursor:pointer;background:linear-gradient(90deg,#dc2626,#eab308);color:#090d16;border:none;border-radius:7px;padding:5px 12px;font:900 13px inherit;letter-spacing:0.8px;">🍅 INVADE ISLAND</button>
        <button id="dgm-rt-skip" style="cursor:pointer;background:rgba(255,255,255,0.12);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:7px;padding:5px 12px;font:800 13px inherit;">SKIP [ESC]</button>
      </div>
    </div>
    <div id="dgm-rt-badge"><span id="dgm-rt-dot"></span><span id="dgm-rt-badge-txt">LIVE-ACTION</span></div>
    <div id="dgm-rt-center">
      <div id="dgm-rt-title"></div>
      <div id="dgm-rt-sub"></div>
    </div>
    <div id="dgm-rt-end">
      <div style="color:#f87171;font-size:16px;letter-spacing:6px;font-weight:800;margin-bottom:4px;">DILLY GONE MAD</div>
      <div style="color:#ffffff;font-size:clamp(44px,6.8vw,82px);letter-spacing:7px;font-weight:900;line-height:0.96;text-shadow:0 8px 36px rgba(239,68,68,0.55),0 0 18px rgba(0,0,0,0.9);">REDEMPTION</div>
      <div style="color:#fde047;font-size:clamp(16px,2vw,23px);letter-spacing:3.2px;font-weight:800;margin:10px 0 24px;">HE GAVE UP CRIME TO SAVE THE CITY HE LOVES.</div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;">
        <button id="dgm-rt-end-inv" style="cursor:pointer;background:linear-gradient(90deg,#dc2626,#f97316);color:#fff;border:none;border-radius:10px;padding:12px 24px;font:900 18px inherit;letter-spacing:1px;box-shadow:0 8px 26px rgba(220,38,38,0.45);">🍅 INVADE TOMATO ISLAND</button>
        <button id="dgm-rt-end-nuke" style="cursor:pointer;background:linear-gradient(90deg,#f97316,#dc2626);color:#090d16;border:none;border-radius:10px;padding:12px 22px;font:900 18px inherit;letter-spacing:1px;">☢️ OPERATION RED GIANT</button>
        <button id="dgm-rt-end-replay" style="cursor:pointer;background:#1e293b;color:#fde047;border:1.5px solid #facc15;border-radius:10px;padding:12px 20px;font:800 17px inherit;">↻ REPLAY</button>
        <button id="dgm-rt-end-exit" style="cursor:pointer;background:rgba(255,255,255,0.1);color:#f8fafc;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:12px 18px;font:800 17px inherit;">✕ EXIT</button>
      </div>
    </div>
    <div id="dgm-rt-bot" class="dgm-rt-bar">
      <div id="dgm-rt-vo"></div>
      <div id="dgm-rt-progwrap" title="Click to seek trailer"><div id="dgm-rt-prog"></div></div>
    </div>
  `;
  document.body.appendChild(wrap);

  const $stage = wrap.querySelector("#dgm-redemp-stage");
  const $img = wrap.querySelector("#dgm-redemp-img");
  const $flare = wrap.querySelector("#dgm-redemp-flare");
  const $flash = wrap.querySelector("#dgm-redemp-flash");
  const $clock = wrap.querySelector("#dgm-rt-clock");
  const $badge = wrap.querySelector("#dgm-rt-badge");
  const $dot = wrap.querySelector("#dgm-rt-dot");
  const $badgeTxt = wrap.querySelector("#dgm-rt-badge-txt");
  const $title = wrap.querySelector("#dgm-rt-title");
  const $sub = wrap.querySelector("#dgm-rt-sub");
  const $vo = wrap.querySelector("#dgm-rt-vo");
  const $progWrap = wrap.querySelector("#dgm-rt-progwrap");
  const $prog = wrap.querySelector("#dgm-rt-prog");
  const $end = wrap.querySelector("#dgm-rt-end");
  const $voiceBtn = wrap.querySelector("#dgm-rt-voice");

  // -------------------------------------------------------------------
  // 2. DRAMATIC HOLLYWOOD SCORE + VOICEOVER ENGINE
  // -------------------------------------------------------------------
  const T = {
    active: false,
    t: 0,
    dur: 56.0,
    sceneIdx: -1,
    audioStep: -1,
    wasTitle: false,
    posSnap: null,
    milSnap: null,
    voiceOn: true,
    climaxBoomed: false,
    flashT: 0
  };

  function speakLine(text, rate = 0.94, pitch = 0.85) {
    if (!T.voiceOn || typeof speechSynthesis === "undefined") return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate; u.pitch = pitch; u.volume = 0.88;
      speechSynthesis.speak(u);
    } catch (_) {}
  }

  function triggerCinemaFlash(color = "#000", dur = 0.22) {
    $flash.style.background = color;
    $flash.style.opacity = "0.92";
    T.flashT = dur;
  }

  function playBwaaam() {
    if (!AU || !AU.ctx || AU.ctx.state !== "running") return;
    const now = AU.ctx.currentTime;
    try {
      for (const f of [55.0, 55.4, 82.41, 110.0]) tone(f, now, 2.1, 0.085, "sawtooth", AU.sfx);
      noiseHit(now, 0.55, 0.16, "lowpass", 280, AU.sfx);
    } catch (_) {}
  }

  function stepTrailerScore(t) {
    if (!AU || !AU.ctx || AU.ctx.state !== "running") return;
    const step = Math.floor(t * 2);
    if (step === T.audioStep) return;
    T.audioStep = step;
    const now = AU.ctx.currentTime;
    try {
      if (t < 12.5) {
        // Act I-II: Solitary emotional D-minor piano ostinato (D4 - F4 - A4 - Bb4 - A4 - G4 - F4 - E4)
        const notes = [293.66, 0, 349.23, 0, 440.0, 0, 466.16, 440.0, 392.0, 0, 349.23, 0, 329.63, 0, 293.66, 0];
        const f = notes[step % notes.length];
        if (f) tone(f, now, 0.85, 0.065, "triangle", AU.sfx);
        if (step % 8 === 0) tone(73.42, now, 2.2, 0.055, "sine", AU.sfx); // deep D2 pedal
      } else if (t < 26.0) {
        // Act III-IV: Dark tension pulse + Geiger ticks + emotional strings
        const bass = [73.42, 73.42, 65.41, 65.41, 58.27, 58.27, 65.41, 73.42];
        if (step % 2 === 0) tone(bass[Math.floor(step / 2) % bass.length], now, 0.72, 0.075, "sawtooth", AU.sfx);
        if (t < 19.0 && Math.random() < 0.7) noiseHit(now, 0.015, 0.07, "highpass", 2800, AU.sfx);
        if (step === 25 || step === 40) playBwaaam();
      } else if (t < 46.0) {
        // Act V-VII: Epic driving taiko war drums + heroic brass crescendo!
        noiseHit(now, 0.14, 0.14, "lowpass", 180, AU.sfx); // pounding taiko hit every 0.5s
        const brass = [146.83, 146.83, 174.61, 196.0, 220.0, 220.0, 196.0, 174.61];
        tone(brass[step % brass.length], now, 0.42, 0.075, "sawtooth", AU.sfx);
        if (t > 36.5) {
          // Rapid high-stakes double-time snare + riser
          noiseHit(now + 0.25, 0.08, 0.11, "bandpass", 900, AU.sfx);
          tone(440 + (t - 36.5) * 28, now, 0.3, 0.035, "triangle", AU.sfx);
        }
        if (step === 52 || step === 73 || step === 82) playBwaaam();
      } else if (t < 53.5) {
        // Act VIII: Triumphant warm D-major heroic resolution chord!
        if (step === 92 || step === 100) {
          for (const f of [146.83, 220.0, 293.66, 369.99, 440.0]) tone(f, now, 3.2, 0.055, "triangle", AU.sfx);
        }
      }
    } catch (_) {}
  }

  // -------------------------------------------------------------------
  // 3. SCENE DIRECTOR (10 HYBRID LIVE-ACTION CGI + LIVE 3D GAMEPLAY CUTS!)
  // -------------------------------------------------------------------
  const HIDE_IDS = [
    "dgm-exp-bar", "dgm-battle-hud", "dgm-story-hud", "dgm-exp-prompt",
    "dgm-radio-box", "dgm-island-hud", "dgm-geiger-hud", "dgm-army-bar",
    "dgm-mil-hud", "dgm-carrier-hud", "dgm-octo-hud", "help"
  ];

  function showLiveAction(src, scale0, scale1, tx0, tx1, ty0, ty1, u, flarePeak = 0) {
    if ($img.dataset.src !== src) { $img.src = src; $img.dataset.src = src; }
    $stage.classList.add("on");
    const sc = lerp(scale0, scale1, u);
    const tx = lerp(tx0, tx1, u);
    const ty = lerp(ty0, ty1, u);
    $img.style.transform = `scale(${sc.toFixed(4)}) translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%)`;
    if (flarePeak > 0) {
      $flare.style.opacity = String((Math.sin(u * Math.PI) * flarePeak).toFixed(3));
      $flare.style.transform = `translateX(${lerp(-18, 18, u).toFixed(1)}%)`;
    } else {
      $flare.style.opacity = "0";
    }
  }

  function showGameplay() {
    $stage.classList.remove("on");
    $flare.style.opacity = "0";
  }

  function setFocus(x, z) {
    P.x = x; P.z = z; D.x = x; D.z = z;
    worldLoad();
  }

  function hideOverlays() {
    for (const id of ["title", "help"]) { const el = document.getElementById(id); if (el) el.classList.add(id === "title" ? "hidden" : "off"); }
    for (const id of ["hud", "sub", "toast"]) { const el = document.getElementById(id); if (el) { el.classList.remove("on"); el.style.display = "none"; } }
    const sp = document.getElementById("splash"); if (sp) sp.className = "";
    for (const id of HIDE_IDS) { const el = document.getElementById(id); if (el && el.style.display !== "none") el.style.display = "none"; }
  }

  function startRedemptionTrailer() {
    if (window.DGM_STORY && window.DGM_STORY.state && window.DGM_STORY.state.trailerActive) window.DGM_STORY.stopTrailer();
    if (window.DGM_OCTOMATO && window.DGM_OCTOMATO.state && window.DGM_OCTOMATO.state.trailerActive) window.DGM_OCTOMATO.stopTrailer();
    if (window.DGM_TOMATO_ISLAND && window.DGM_TOMATO_ISLAND.state && window.DGM_TOMATO_ISLAND.state.invasionActive) window.DGM_TOMATO_ISLAND.stopInvasion();
    if (EXP.veh && C.exitVehicle) C.exitVehicle(true);
    if (window.DGM_MIL && window.DGM_MIL.army && window.DGM_MIL.army.clear) window.DGM_MIL.army.clear();

    T.wasTitle = C.mode === "title";
    T.posSnap = { px: P.x, pz: P.z, dx: D.x, dz: D.z };
    T.active = true;
    T.t = 0;
    T.sceneIdx = -1;
    T.audioStep = -1;
    T.climaxBoomed = false;
    window.__dgmStoryTrailerActive = true; // cleanly pauses ambient HUD / Surplus Army / Geiger

    if (window.DGM_MIL && window.DGM_MIL.tr) T.milSnap = window.DGM_MIL.tr.snap();
    hideOverlays();
    wrap.style.display = "block";
    $end.style.display = "none";
    if (audioInit) audioInit();
    stepRedemptionTrailer(0.01);
  }

  function stopRedemptionTrailer(restoreTitle = true) {
    if (!T.active) return;
    T.active = false;
    window.__dgmStoryTrailerActive = false;
    if (typeof speechSynthesis !== "undefined") { try { speechSynthesis.cancel(); } catch (_) {} }
    wrap.style.display = "none";
    $stage.classList.remove("on");
    C.camOverride = null;
    if (T.posSnap) {
      P.x = T.posSnap.px; P.z = T.posSnap.pz; D.x = T.posSnap.dx; D.z = T.posSnap.dz;
      T.posSnap = null;
      worldLoad();
    }
    if (window.DGM_MIL && window.DGM_MIL.tr && T.milSnap) {
      window.DGM_MIL.tr.restore(T.milSnap, true);
      T.milSnap = null;
    }
    for (const id of ["hud", "sub", "toast", "help"]) { const el = document.getElementById(id); if (el) el.style.display = ""; }
    const expBar = document.getElementById("dgm-exp-bar");
    if (expBar) expBar.style.display = "flex";
    if (restoreTitle) {
      if (T.wasTitle && showTitle) showTitle();
      else {
        const hudEl = document.getElementById("hud");
        if (hudEl) hudEl.classList.add("on");
      }
    }
  }

  function enterScene(idx, badge, isLiveAction, title, sub, voHtml, spokenText, flashCol = "#000") {
    T.sceneIdx = idx;
    triggerCinemaFlash(flashCol, flashCol === "#fff" ? 0.28 : 0.18);
    $badge.style.display = title === "" && idx === 9 ? "none" : "inline-flex";
    $badgeTxt.textContent = badge;
    $dot.style.background = isLiveAction ? "#ef4444" : "#22c55e";
    $dot.style.boxShadow = isLiveAction ? "0 0 10px #ef4444" : "0 0 10px #22c55e";
    $title.textContent = title;
    $sub.textContent = sub;
    $vo.innerHTML = voHtml;
    if (spokenText) speakLine(spokenText);
  }

  function stepRedemptionTrailer(dt) {
    if (!T.active) return;
    hideOverlays();

    if (T.flashT > 0) {
      T.flashT = Math.max(0, T.flashT - dt);
      $flash.style.opacity = String((T.flashT / 0.25).toFixed(3));
    } else if ($flash.style.opacity !== "0") {
      $flash.style.opacity = "0";
    }

    T.t = Math.min(T.dur, T.t + dt);
    const t = T.t;
    $clock.textContent = `00:${String(Math.floor(t)).padStart(2, "0")} / 00:56`;
    $prog.style.width = `${(t / T.dur * 100).toFixed(2)}%`;
    stepTrailerScore(t);

    const mil = window.DGM_MIL && window.DGM_MIL.tr;

    if (t < 6.5) {
      // SCENE 1 [LIVE-ACTION CGI]: Rain-slicked outlaw Dilly & his cherry-red convertible in sunset Los Pepinos
      const u = t / 6.5;
      if (T.sceneIdx !== 0) {
        enterScene(0, "LIVE-ACTION · LOS PEPINOS", true,
          "FIVE STARS. ZERO REGRETS.",
          "EVERY COP IN LOS PEPINOS KNEW HIS NAME",
          `<span style="color:#fde047;">DILLY (V.O.):</span> "They called me a menace. Pie-slinging outlaw of Los Pepinos..."`,
          "They called me a menace. Five-star fugitive. Outlaw of Los Pepinos."
        );
      }
      showLiveAction(SHOTS.s1, 1.03, 1.13, -1.2, 1.2, 0.5, -0.5, u, 0.55);
    } else if (t < 12.5) {
      // SCENE 2 [LIVE IN-ENGINE 3D GAMEPLAY]: Sunset sweep across Los Pepinos & Pepino Pier Ferris Wheel!
      const u = (t - 6.5) / 6.0;
      if (T.sceneIdx !== 1) {
        setFocus(60, 310);
        if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 17.6, weather: "clear" });
        enterScene(1, "IN-ENGINE 3D GAMEPLAY · LOS PEPINOS", false,
          "HE BROKE EVERY LAW IN THIS CITY.",
          "BUT LOS PEPINOS WAS STILL HOME",
          `<span style="color:#fde047;">DILLY (V.O.):</span> "Maybe I ran every red light... stole every spotlight... but this city is MY home."`,
          "Maybe I broke every law on the books. But Los Pepinos is still my home."
        );
      }
      showGameplay();
      // Sweeping golden sunset cinema crane from Pepino Pier looking back across golden boardwalk & downtown skyline!
      const cx = lerp(115, 22, u), cy = lerp(18, 42, u), cz = lerp(495, 385, u);
      C.camOverride = [cx, cy, cz, lerp(110, -25, u), lerp(20, 26, u), lerp(280, -140, u), 48];
    } else if (t < 19.0) {
      // SCENE 3 [LIVE-ACTION + CGI]: Stunned beachgoers on Pepino Boardwalk watching Tomato Island & the Red Vine glow beam!
      const u = (t - 12.5) / 6.5;
      if (T.sceneIdx !== 2) {
        enterScene(2, "LIVE-ACTION + CGI · PEPINO BEACH", true,
          "UNTIL TOMATO ISLAND CAME TO BURN IT DOWN.",
          "A LEAKY POWER STATION · THE RED GIANT · AN INVASION FLEET",
          `<span style="color:#f87171;">EMERGENCY BROADCAST:</span> "Hostile warships inbound from Tomato Island — radiation spiking at the Red Vine Power Station..."`,
          "Until Tomato Island came to burn it down."
        );
      }
      showLiveAction(SHOTS.s2, 1.02, 1.15, 0, 0, 1.5, -1.5, u, 0.85);
    } else if (t < 26.0) {
      // SCENE 4 [LIVE-ACTION]: Pouring rain at Naval Base — Dilly gives up crime & hands his keys to Admiral Brine!
      const u = (t - 19.0) / 7.0;
      if (T.sceneIdx !== 3) {
        enterScene(3, "LIVE-ACTION · NAVAL STATION BRINE POINT", true,
          "NO MORE HEISTS. NO MORE RUNNING.",
          "THE DAY DILLY GAVE UP CRIME",
          `<span style="color:#38bdf8;">ADMIRAL BRINE:</span> "Five stars on your record, kid. Why turn yourself in?" &nbsp; <span style="color:#fde047;">DILLY:</span> "Keep the keys. Give me a jet."`,
          "Five stars on your record, kid. Why come in now? Keep the keys, Admiral. Give me a jet."
        );
      }
      showLiveAction(SHOTS.s3, 1.04, 1.16, 1.0, -0.8, 0.4, -0.4, u, 0.45);
    } else if (t < 31.5) {
      // SCENE 5 [LIVE-ACTION + CGI]: DNS Gherkin PCV-69 Flight Deck — Dilly suits up in front of PK-14D afterburners!
      const u = (t - 26.0) / 5.5;
      if (T.sceneIdx !== 4) {
        enterScene(4, "LIVE-ACTION + CGI · DNS GHERKIN PCV-69", true,
          "ONE OUTLAW. ONE LAST MISSION.",
          "FOR EVERY STREET, EVERY PIER, EVERY PICKLE",
          `<span style="color:#fde047;">DILLY:</span> "If anybody's gonna tear up Los Pepinos, it's me. Nobody touches my city."`,
          "One outlaw. One last mission. Nobody touches Los Pepinos."
        );
      }
      showLiveAction(SHOTS.s4, 1.02, 1.14, 0, 0, 1.2, -1.2, u, 0.72);
    } else if (t < 36.5) {
      // SCENE 6 [LIVE IN-ENGINE 3D GAMEPLAY]: Screaming low over Tomato Island, Tomatograd & the Red Vine Power Station!
      const u = (t - 31.5) / 5.0;
      if (T.sceneIdx !== 5) {
        setFocus(740, 1320);
        if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 15.2, weather: "clear" });
        enterScene(5, "IN-ENGINE 3D GAMEPLAY · TOMATO ISLAND", false,
          "STORM TOMATOGRAD.",
          "BREACH RED VINE BLOCK 2 · STOP THE RED GIANT",
          `<span style="color:#4ade80;">BRINE ACTUAL (RADIO):</span> "All units weapons free! Dilly's Dillcat is screaming straight through Tomatograd's flak!"`,
          "Storm Tomato Island. Breach Reactor four."
        );
      }
      showGameplay();
      const fx = lerp(555, 815, u);
      const fz = lerp(1115, 1465, u);
      const fy = 46 + Math.sin(u * Math.PI) * 14;
      if (mil) mil.air("f14", fx, fy, fz, 0.62, -0.05, Math.sin(u * Math.PI * 2) * 0.42, { throttle: 1, abOn: true, gear: 0, gearT: 0, sweepT: 0.92 }, dt);
      if (Math.random() < dt * 24) spawnQ(1, fx + (Math.random() - 0.5) * 3, fy - 1, fz - 8, (Math.random() - 0.5) * 10, -4, -10, 1.8, 1.4, 1, 0.85, 0.35, 5, 0.8);
      C.camOverride = [fx - 34, fy + 16, fz - 38, lerp(695, 885, u), 34, lerp(1305, 1445, u), 54];
    } else if (t < 41.0) {
      // SCENE 7 [LIVE-ACTION + CGI]: High-G PK-14D Cockpit Dive with Cherenkov Beam & HUD glowing on Dilly's brow!
      const u = (t - 36.5) / 4.5;
      if (T.sceneIdx !== 6) {
        enterScene(6, "LIVE-ACTION + CGI · HIGH-G COCKPIT DIVE", true,
          "MAXIMUM ZEST? NOT TODAY.",
          "LOCKED ONTO THE REACTOR CORE",
          `<span style="color:#fde047;">DILLY:</span> "Fox Two! Putting it straight down the reactor shaft... THIS IS FOR LOS PEPINOS!!"`,
          "This is for Los Pepinos!", "#000"
        );
      }
      showLiveAction(SHOTS.s5, 1.03, 1.18, 0, 0, 0, 0, u, 0.95);
    } else if (t < 45.5) {
      // SCENE 8 [LIVE-ACTION + CGI CLIMAX]: PK-14D pulling up in flares as the power station & Nuke Works erupt behind!
      const u = (t - 41.0) / 4.5;
      if (T.sceneIdx !== 7) {
        enterScene(7, "LIVE-ACTION + CGI · TOTAL MELTDOWN", true,
          "FOR THE CITY HE LOVES.",
          "RED VINE BLOCK 2 & THE RED GIANT OBLITERATED",
          `<span style="color:#38bdf8;">ADMIRAL BRINE:</span> "BULLSEYE!! Both reactors just went critical — you actually did it, kid!!"`,
          "Direct hit! Both reactors are gone!", "#fff"
        );
      }
      showLiveAction(SHOTS.s6, 1.15, 1.02, -1.5, 0.5, -1.0, 0.5, u, 1.0);
    } else if (t < 50.5) {
      // SCENE 9 [LIVE IN-ENGINE 3D GAMEPLAY FINALE]: Real 3D Mushroom Cloud + Glow Beam + PK-14D Climb!
      const u = (t - 45.5) / 5.0;
      if (T.sceneIdx !== 8) {
        setFocus(785, 1465);
        if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 17.2, weather: "clear" });
        if (!T.climaxBoomed) {
          T.climaxBoomed = true;
          if (window.DGM_STORY && window.DGM_STORY.hitReactor) {
            window.DGM_STORY.hitReactor(80);
            window.DGM_STORY.hitReactor(80);
          }
          if (window.DGM_TOMATO_ISLAND && window.DGM_TOMATO_ISLAND.damageReactor) {
            window.DGM_TOMATO_ISLAND.damageReactor(300);
          }
        }
        enterScene(8, "IN-ENGINE 3D GAMEPLAY · HERO OF LOS PEPINOS", false,
          "OUTLAW NO MORE.",
          "ISLA TOMATOGRAD FALLEN · LOS PEPINOS SAVED",
          `<span style="color:#fde047;">DILLY:</span> "Sunset still looks good from up here. Tell the cops... I'm coming home."`,
          "Outlaw no more. Sunset still looks good from up here.", "#fff"
        );
      }
      showGameplay();
      const fx = lerp(740, 560, u), fy = lerp(88, 138, u), fz = lerp(1420, 1080, u);
      if (mil) mil.air("f14", fx, fy, fz, Math.PI - 0.35, -0.22, -0.32, { throttle: 1, abOn: true, gear: 0, gearT: 0, sweepT: 0.72 }, dt);
      C.camOverride = [lerp(620, 520, u), lerp(112, 146, u), lerp(1080, 975, u), 815, 48, 1455, 56];
    } else {
      // SCENE 10 [IMAX TITLE END CARD OVER LIVE GOLDEN-HOUR LOS PEPINOS!]
      const u = (t - 50.5) / 5.5;
      if (T.sceneIdx !== 9) {
        setFocus(0, 260);
        if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 17.8, weather: "clear" });
        enterScene(9, "PLAY FREE NOW", false, "", "", `<span style="color:#fde047;">DILLY GONE MAD: REDEMPTION</span> — Play Free in Your Browser`, "");
      }
      showGameplay();
      $end.style.display = "flex";
      const ang = lerp(-0.22, 0.22, u);
      C.camOverride = [Math.sin(ang) * 140, 48 + u * 8, 430, 0, 28, -90, 48];
    }
  }

  // -------------------------------------------------------------------
  // 4. WIRE BUTTONS (Title Screen, Explore Menu, Scrubber, End Card & Keys)
  // -------------------------------------------------------------------
  wrap.querySelector("#dgm-rt-skip").onclick = () => stopRedemptionTrailer(true);
  wrap.querySelector("#dgm-rt-end-exit").onclick = () => stopRedemptionTrailer(true);
  wrap.querySelector("#dgm-rt-end-replay").onclick = () => startRedemptionTrailer();
  wrap.querySelector("#dgm-rt-invade").onclick = () => {
    stopRedemptionTrailer(false);
    if (C.mode !== "game") startGame();
    if (window.DGM_TOMATO_ISLAND) window.DGM_TOMATO_ISLAND.startInvasion("tank");
  };
  wrap.querySelector("#dgm-rt-end-inv").onclick = wrap.querySelector("#dgm-rt-invade").onclick;
  wrap.querySelector("#dgm-rt-end-nuke").onclick = () => {
    stopRedemptionTrailer(false);
    if (window.DGM_STORY) window.DGM_STORY.start();
  };
  $voiceBtn.onclick = () => {
    T.voiceOn = !T.voiceOn;
    $voiceBtn.textContent = T.voiceOn ? "🔊 VOICE ON" : "🔇 VOICE OFF";
    if (!T.voiceOn && typeof speechSynthesis !== "undefined") { try { speechSynthesis.cancel(); } catch (_) {} }
  };
  $progWrap.onclick = (e) => {
    const r = $progWrap.getBoundingClientRect();
    const frac = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1);
    T.t = frac * T.dur;
    T.sceneIdx = -1;
    $end.style.display = "none";
    stepRedemptionTrailer(0.001);
  };

  const titleBtn = document.getElementById("redemptionTrailerBtn");
  if (titleBtn) titleBtn.onclick = () => startRedemptionTrailer();

  // Add prominent button to Explore Menu -> Military section!
  (() => {
    const menu = document.getElementById("dgm-exp-menu");
    if (!menu) return;
    const h4 = [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
    const grid = h4 && h4.nextElementSibling;
    if (!grid) return;
    const b = document.createElement("button");
    b.className = "dgm-btn";
    b.textContent = "🎬 Trailer: Redemption (Live-Action CGI)";
    b.style.background = "linear-gradient(90deg,rgba(153,27,27,0.65),rgba(161,98,7,0.55))";
    b.style.borderColor = "#facc15";
    b.onclick = (e) => { e.stopPropagation(); toggleMenu(false); startRedemptionTrailer(); };
    grid.prepend(b);
  })();

  window.addEventListener("keydown", (e) => {
    if (T.active && (e.key === "Escape" || e.key === " ")) {
      e.preventDefault();
      stopRedemptionTrailer(true);
    }
  });

  if (location.hash === "#redemption-trailer") setTimeout(() => startRedemptionTrailer(), 400);
  window.addEventListener("hashchange", () => { if (location.hash === "#redemption-trailer" && !T.active) startRedemptionTrailer(); });

  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    if (T.active) stepRedemptionTrailer(dt);
  };

  window.DGM_REDEMPTION_TRAILER = {
    start: () => startRedemptionTrailer(),
    stop: (restore = true) => stopRedemptionTrailer(restore),
    seek: (sec) => {
      if (!T.active) startRedemptionTrailer();
      T.t = clamp(sec, 0, T.dur);
      T.sceneIdx = -1;
      $end.style.display = "none";
      stepRedemptionTrailer(0.001);
    },
    get state() {
      return { active: T.active, t: +T.t.toFixed(2), dur: T.dur, sceneIdx: T.sceneIdx };
    }
  };

  console.info("[dgm-redemption-trailer] 'DILLY GONE MAD: REDEMPTION' Live-Action CGI + Gameplay Trailer ready!");
}

if (window.DGM_CORE) initRedemptionTrailer();
else window.addEventListener("dgm-core-ready", initRedemptionTrailer, { once: true });
