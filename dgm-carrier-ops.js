// =====================================================================
// DILLY GONE MAD — Carrier Steam Catapult, Tailhook Arresting Wires,
// LSO "Call the Ball" Optical Landing HUD & Orbiting PKC-35 Mid-Air Refueling!
// Exposes: window.DGM_CARRIER_OPS
// =====================================================================
const EK_MOD = await import("./dgm-enemy-models.js" + new URL(import.meta.url).search);

function initCarrierOps() {
  const C = window.DGM_CORE;
  if (!C || C.__carrierOpsReady) return;
  C.__carrierOpsReady = true;

  const {
    THREE, scene, EXP, D, dynGlow, emitSmoke, emitSparks, spawnQ,
    addCash, toast, camState, AU, tone, noiseHit, clamp, lerp, wrapA
  } = C;
  const rnd = (a, b) => a + Math.random() * (b - a);

  const EK = EK_MOD.makeEnemyKit(C);

  // -------------------------------------------------------------------
  // 1. LSO "CALL THE BALL" OPTICAL LANDING HUD + TANKER REFUELLING HUD
  // -------------------------------------------------------------------
  const opsHud = document.createElement("div");
  opsHud.id = "dgm-carrier-ops-hud";
  opsHud.style.cssText = `
    position:fixed; top:132px; right:18px; z-index:41; width:196px; display:none;
    flex-direction:column; gap:6px; padding:10px 12px; border-radius:12px;
    background:rgba(9,14,22,0.92); border:1.5px solid rgba(250,204,21,0.7);
    color:#f8fafc; font-family:'Barlow Condensed',system-ui,sans-serif;
    box-shadow:0 8px 28px rgba(0,0,0,0.55); pointer-events:auto;
  `;
  opsHud.innerHTML = `
    <div id="dgm-ops-title" style="font-weight:800;font-size:12px;letter-spacing:0.9px;color:#facc15;text-align:center;">⚓ LSO OPTICAL LANDING</div>
    <div id="dgm-ols-box" style="position:relative;height:86px;background:#070b12;border:1px solid #334155;border-radius:8px;overflow:hidden;">
      <div style="position:absolute;left:12px;right:12px;top:50%;height:4px;transform:translateY(-50%);background:#22c55e;box-shadow:0 0 10px #22c55e;opacity:0.9;"></div>
      <div style="position:absolute;top:8px;bottom:8px;left:50%;width:2px;transform:translateX(-50%);background:rgba(148,163,184,0.38);"></div>
      <div id="dgm-ols-ball" style="position:absolute;left:50%;top:50%;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#fb923c;box-shadow:0 0 14px #fb923c;border:2px solid #fef08a;"></div>
    </div>
    <div id="dgm-ops-bar-wrap" style="display:none;height:10px;background:#1e293b;border-radius:6px;overflow:hidden;border:1px solid #4ade80;">
      <div id="dgm-ops-bar" style="height:100%;width:0%;background:linear-gradient(90deg,#16a34a,#4ade80);transition:width 0.1s;"></div>
    </div>
    <div id="dgm-ops-info" style="font-size:11.5px;font-weight:700;text-align:center;color:#e2e8f0;letter-spacing:0.4px;"></div>
    <button id="dgm-ops-btn" style="display:none;cursor:pointer;background:#ca8a04;color:#0f172a;border:none;border-radius:8px;padding:5px 8px;font:800 12px inherit;letter-spacing:0.6px;">🔥 LAUNCH CATAPULT [H]</button>
  `;
  document.body.appendChild(opsHud);
  const $opsTitle = opsHud.querySelector("#dgm-ops-title");
  const $olsBox = opsHud.querySelector("#dgm-ols-box");
  const $olsBall = opsHud.querySelector("#dgm-ols-ball");
  const $barWrap = opsHud.querySelector("#dgm-ops-bar-wrap");
  const $bar = opsHud.querySelector("#dgm-ops-bar");
  const $opsInfo = opsHud.querySelector("#dgm-ops-info");
  const $opsBtn = opsHud.querySelector("#dgm-ops-btn");

  // -------------------------------------------------------------------
  // 2. ORBITING PKC-35 STRATOBRINER ("BRINECO-1") OVER PACIFIC & COAST
  // -------------------------------------------------------------------
  const tankerMesh = EK.kc135Model();
  scene.add(tankerMesh);
  const TANKER = {
    mesh: tankerMesh, cx: 140, cz: 540, R: 340, alt: 146,
    ang: 0.4, speed: 44, x: 480, y: 146, z: 540, h: 0,
    refuelT: 0, refuelDoneCd: 0, refuels: 0
  };

  // Visual stretched steel arresting wire mesh shown during carrier trap!
  const wireMat = new THREE.LineBasicMaterial({ color: 0xfef08a });
  const wireGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
  const wireLine = new THREE.Line(wireGeo, wireMat);
  wireLine.visible = false;
  scene.add(wireLine);

  const OPS = {
    hookDown: true,
    catActive: false, catT: 0, catVeh: null, catLaunches: 0,
    trapActive: false, trapT: 0, trapVeh: null, trapWire: 0, trapWireX: 0, traps: 0, lastGrade: "",
    lsoActive: false, tankContact: false
  };

  function isJetVeh(v) {
    return !!(v && (v.mil === "air" || v.id === "b2"));
  }

  function getSpeed(v) {
    if (!v) return 0;
    if (v.vel && typeof v.vel.length === "function") return v.vel.length();
    return Math.abs(v.speed || 0);
  }

  function triggerCatapultLaunch() {
    const cv = window.DGM_SETPIECES && window.DGM_SETPIECES.carrier;
    const v = EXP.veh;
    if (!cv || cv.sunk || !isJetVeh(v)) return false;
    if (Math.hypot(v.x - cv.x, v.z - cv.z) > 135) {
      toast("⚓ TAXI ONTO DNS GHERKIN PCV-69 FLIGHT DECK TO LAUNCH CATAPULT!", "gold");
      return false;
    }
    OPS.catActive = true;
    OPS.catT = 0;
    OPS.catVeh = v;
    OPS.catLaunches++;
    // Align jet cleanly onto Catapult 1 bow launch lane (+X, heading Math.PI/2)
    v.x = cv.x + 16;
    v.y = cv.deckY + (v.id === "f14" ? 1.8 : 1.6);
    v.z = cv.z - 8;
    if (v.q) v.q.setFromEuler(new THREE.Euler(0, Math.PI / 2, 0, "YXZ"));
    else v.h = Math.PI / 2;
    v.onGround = true;
    if (v.throttle != null) v.throttle = 1.0;
    if (v.abOn != null) v.abOn = true;
    if (AU && AU.ctx && AU.sfx) {
      const t = AU.ctx.currentTime;
      noiseHit(t, 1.5, 0.34, "bandpass", 1800, AU.sfx); // pressurized steam catapult hiss!
      tone(95, t, 1.4, 0.20, "sawtooth", AU.sfx);
    }
    toast("🔥⚓ STEAM CATAPULT 1 LAUNCH! SHOOTER SALUTES — HANG ON!!", "gold");
    if (window.DGM_COMMS) window.DGM_COMMS.say("PCV-69 SHOOTER", "Catapult 1 pressurized — SALUTE! Launching Dilly off the bow at 165 knots!", "navy", 4.2);
    return true;
  }
  $opsBtn.onclick = (e) => { e.stopPropagation(); triggerCatapultLaunch(); };

  function interceptTanker() {
    const mil = window.DGM_MIL;
    const v = isJetVeh(EXP.veh) ? EXP.veh : (mil && mil.vehs && mil.vehs.f14);
    if (!v) return false;
    if (EXP.veh !== v) C.boardVehicle(v.id);
    const fx = Math.sin(TANKER.h), fz = Math.cos(TANKER.h);
    const px = TANKER.x - fx * 38, py = TANKER.y - 7.5, pz = TANKER.z - fz * 38;
    if (mil && mil.setAir && v.mil === "air") {
      mil.setAir(v.id, { x: px, y: py, z: pz, h: TANKER.h, speed: TANKER.speed + 2, onGround: false, gear: 0, throttle: 0.55 });
    } else {
      v.x = px; v.y = py; v.z = pz; v.h = TANKER.h; v.speed = TANKER.speed + 2;
    }
    toast("⛽ ON APPROACH TO PKC-35 STRATOBRINER (BRINECO-1) — HOLD BEHIND GREEN BOOM!", "gold");
    if (window.DGM_COMMS) window.DGM_COMMS.say("BRINECO-1 (PKC-35)", "Visual on Dilly! Ease forward into the green director bar for fuel & missile rearm!", "gold", 4.5);
    return true;
  }

  function setupCarrierApproach() {
    const cv = window.DGM_SETPIECES && window.DGM_SETPIECES.carrier;
    const mil = window.DGM_MIL;
    const v = isJetVeh(EXP.veh) ? EXP.veh : (mil && mil.vehs && mil.vehs.f14);
    if (!cv || cv.sunk || !v) return false;
    if (EXP.veh !== v) C.boardVehicle(v.id);
    OPS.hookDown = true;
    const ax = cv.x - 360, ay = cv.deckY + 26, az = cv.z - 4;
    if (mil && mil.setAir && v.mil === "air") {
      mil.setAir(v.id, { x: ax, y: ay, z: az, h: Math.PI / 2, pitch: 0.04, speed: 46, onGround: false, gear: 1, throttle: 0.42 });
    } else {
      v.x = ax; v.y = ay; v.z = az; v.h = Math.PI / 2; v.speed = 46;
    }
    toast("⚓ FINAL APPROACH TO DNS GHERKIN PCV-69 — CALL THE BALL & CATCH WIRE #3!", "gold");
    if (window.DGM_COMMS) window.DGM_COMMS.say("PCV-69 LSO", "Pickle-One, 3/4 mile — call the ball! Tailhook down, keep the meatball centered!", "navy", 4.5);
    return true;
  }

  function rearmJet(v) {
    if (!v) return;
    if (v.id === "f14") { v.ammoGun = 675; v.ammoMsl = 6; v.hp = 230; }
    else if (v.id === "jet") { v.ammoGun = 480; v.ammoMsl = 8; v.hp = 220; }
    else if (v.id === "hog") { v.ammoGun = 1350; v.ammoRkt = 38; v.ammoBomb = 6; v.hp = 320; }
    else if (v.id === "b2") { v.jdams = 24; }
    else { v.ammoGun = 900; v.hp = 250; }
  }

  window.addEventListener("keydown", (e) => {
    if (C.mode !== "game" || !isJetVeh(EXP.veh)) return;
    if (e.code === "KeyH" && !e.repeat) {
      triggerCatapultLaunch();
    } else if (e.code === "KeyT" && !e.repeat) {
      OPS.hookDown = !OPS.hookDown;
      toast(OPS.hookDown ? "⚓ TAILHOOK DOWN — ARMED FOR CARRIER ARRESTING WIRES!" : "⚓ TAILHOOK STOWED", "gold");
    }
  });

  // Add Menu Shortcuts for Carrier Ops & Air-to-Air Refueling!
  (() => {
    const menu = document.getElementById("dgm-exp-menu");
    if (!menu) return;
    const h4 = [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
    const grid = h4 && h4.nextElementSibling;
    if (!grid) return;
    const mk = (txt, fn) => {
      const b = document.createElement("button");
      b.className = "dgm-btn"; b.textContent = txt;
      b.onclick = (e) => { e.stopPropagation(); C.toggleMenu(false); fn(); };
      grid.appendChild(b);
    };
    mk("⚓ Carrier Final Approach (LSO)", () => setupCarrierApproach());
    mk("⛽ Intercept PKC-35 Tanker", () => interceptTanker());
  })();

  // -------------------------------------------------------------------
  // 3. PER-FRAME CARRIER CATAPULT, ARRESTING WIRES & PKC-35 TANKER LOOP
  // -------------------------------------------------------------------
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);

    // 1. Orbit PKC-35 Stratobriner smoothly over the Pacific!
    TANKER.ang += (TANKER.speed / TANKER.R) * dt;
    TANKER.x = TANKER.cx + Math.cos(TANKER.ang) * TANKER.R;
    TANKER.z = TANKER.cz + Math.sin(TANKER.ang) * TANKER.R;
    TANKER.h = Math.atan2(-Math.sin(TANKER.ang), Math.cos(TANKER.ang));
    tankerMesh.position.set(TANKER.x, TANKER.y, TANKER.z);
    tankerMesh.rotation.set(0, TANKER.h, -0.14, "YXZ");
    if (tankerMesh.userData.strobe) tankerMesh.userData.strobe.visible = Math.sin(C.gameTime * 8) > 0.25;
    if (Math.random() < dt * 22) {
      const fx = Math.sin(TANKER.h), fz = Math.cos(TANKER.h), rx = Math.cos(TANKER.h), rz = -Math.sin(TANKER.h);
      for (const s of [-9.5, 9.5]) spawnQ(0, TANKER.x - fx * 12 + rx * s, TANKER.y - 1.0, TANKER.z - fz * 12 + rz * s, 0, 0, 0, 2.0, 1.3, 0.94, 0.96, 1, 0, 0);
    }
    if (TANKER.refuelDoneCd > 0) TANKER.refuelDoneCd = Math.max(0, TANKER.refuelDoneCd - dt);

    const cv = window.DGM_SETPIECES && window.DGM_SETPIECES.carrier;
    const v = EXP.veh;
    const jetActive = C.mode === "game" && isJetVeh(v);

    // 2. Step Active Steam Catapult Stroke!
    if (OPS.catActive && OPS.catVeh) {
      const j = OPS.catVeh;
      OPS.catT += dt;
      const p = clamp(OPS.catT / 1.65, 0, 1);
      const spd = lerp(18, 86, p * p);
      if (cv) {
        j.x = lerp(cv.x + 16, cv.x + 124, p * p);
        j.z = cv.z - 8;
        j.y = cv.deckY + (j.id === "f14" ? 1.8 : 1.6) + (p > 0.85 ? (p - 0.85) * 14 : 0);
      }
      if (j.vel) j.vel.set(spd, p > 0.85 ? 8.5 : 0, 0);
      else j.speed = spd;
      if (j.q) j.q.setFromEuler(new THREE.Euler(p > 0.82 ? -0.14 : 0, Math.PI / 2, 0, "YXZ"));
      else j.h = Math.PI / 2;
      j.onGround = p < 0.88;
      // Billowing pressurized white steam track plumes down Catapult 1!
      if (Math.random() < dt * 60 && cv) {
        spawnQ(0, j.x - rnd(2, 10), cv.deckY + 0.5, j.z + rnd(-1.4, 1.4), rnd(-3, 2), rnd(1.5, 4.5), rnd(-2, 2), 1.9, 3.8, 0.96, 0.98, 1.0, 0, 0.72);
      }
      camState.shake = Math.max(camState.shake, 0.25);
      if (p >= 1) {
        OPS.catActive = false;
        j.onGround = false;
        if (j.gear != null) j.gear = 0;
        OPS.catVeh = null;
      }
    }

    // 3. Step Active Arresting-Wire Trap Deceleration!
    if (OPS.trapActive && OPS.trapVeh && cv) {
      const j = OPS.trapVeh;
      OPS.trapT += dt;
      const p = clamp(OPS.trapT / 1.15, 0, 1);
      if (j.vel) j.vel.multiplyScalar(Math.max(0, 1 - dt * 5.2));
      else j.speed = lerp(j.speed || 0, 0, Math.min(1, dt * 5.2));
      j.y = cv.deckY + (j.id === "f14" ? 1.8 : 1.6);
      j.onGround = true;
      // Draw taut stretched steel arresting cable from deck edge stanchions to tailhook!
      const pos = wireLine.geometry.attributes.position;
      pos.setXYZ(0, OPS.trapWireX, cv.deckY + 0.3, cv.z - 22);
      pos.setXYZ(1, j.x - 5.5, cv.deckY + 0.5, j.z);
      pos.setXYZ(2, OPS.trapWireX, cv.deckY + 0.3, cv.z + 14);
      pos.needsUpdate = true;
      wireLine.visible = true;
      if (p < 0.65 && Math.random() < dt * 36) emitSparks(j.x - 5.5, cv.deckY + 0.4, j.z, 6);
      if (p >= 1) {
        OPS.trapActive = false;
        OPS.trapVeh = null;
        wireLine.visible = false;
        if (j.vel) j.vel.set(0, 0, 0);
        else j.speed = 0;
      }
    } else {
      wireLine.visible = false;
    }

    if (!jetActive) {
      opsHud.style.display = "none";
      OPS.lsoActive = false;
      OPS.tankContact = false;
      return;
    }

    // 4. Check PKC-35 Mid-Air Refueling Proximity!
    const fxT = Math.sin(TANKER.h), fzT = Math.cos(TANKER.h);
    const boomX = TANKER.x - fxT * 26, boomY = TANKER.y - 6.8, boomZ = TANKER.z - fzT * 26;
    const dTanker = Math.hypot(v.x - boomX, v.y - boomY, v.z - boomZ);
    if (dTanker < 85) {
      OPS.tankContact = dTanker < 34;
      OPS.lsoActive = false;
      opsHud.style.display = "flex";
      $opsTitle.textContent = "⛽ PKC-35 BRINECO-1 REFUEL";
      $olsBox.style.display = "none";
      $barWrap.style.display = "block";
      $opsBtn.style.display = "none";
      if (OPS.tankContact && TANKER.refuelDoneCd <= 0) {
        TANKER.refuelT = Math.min(2.4, TANKER.refuelT + dt);
        const pct = Math.round((TANKER.refuelT / 2.4) * 100);
        $bar.style.width = `${pct}%`;
        $opsInfo.textContent = `🟢 BOOM CONTACT! REARMING ${pct}%`;
        dynGlow.add(boomX, boomY, boomZ, 0.25, 1.0, 0.45, 9, 0.9);
        if (TANKER.refuelT >= 2.4) {
          TANKER.refuelT = 0;
          TANKER.refuelDoneCd = 10.0;
          TANKER.refuels++;
          rearmJet(v);
          addCash(750, "MID-AIR REFUEL & REARM");
          toast("⛽🏆 PKC-35 MID-AIR REFUEL COMPLETE! MISSILES & HP 100% REARMED! +$750", "gold");
          if (window.DGM_COMMS) window.DGM_COMMS.say("BRINECO-1 (PKC-35)", "Disconnect! Full tanks and fresh ordnance loaded — give 'em hell, Dilly!", "gold", 4.5);
        }
      } else {
        TANKER.refuelT = Math.max(0, TANKER.refuelT - dt * 0.5);
        $bar.style.width = `${Math.round((TANKER.refuelT / 2.4) * 100)}%`;
        $opsInfo.textContent = `DIST ${Math.round(dTanker)}m · CLOSE TO <34m BEHIND BOOM`;
      }
      return;
    } else {
      OPS.tankContact = false;
    }

    // 5. Check DNS Gherkin PCV-69 Deck Catapult / LSO Optical Landing Meatball & Wire Catch!
    if (cv && !cv.sunk) {
      const spd = getSpeed(v);
      const onDeck = Math.abs(v.x - cv.x) < 120 && Math.abs(v.z - cv.z) < 28 && Math.abs(v.y - cv.deckY) < 4.5;
      if (onDeck && spd < 14 && !OPS.catActive && !OPS.trapActive) {
        OPS.lsoActive = false;
        opsHud.style.display = "flex";
        $opsTitle.textContent = "⚓ DNS GHERKIN · CAT-1";
        $olsBox.style.display = "none";
        $barWrap.style.display = "none";
        $opsBtn.style.display = "block";
        $opsInfo.textContent = "DECK READY · PRESS [H] FOR STEAM CATAPULT!";
        // Gentle deck catapult steam wisps
        if (Math.random() < dt * 10) spawnQ(0, cv.x + rnd(20, 95), cv.deckY + 0.3, cv.z - 8, 0, 1.8, 0, 1.2, 2.2, 0.95, 0.98, 1.0, 0, 0.4);
        return;
      }
      const dCarrier = Math.hypot(v.x - cv.x, v.z - cv.z);
      if (dCarrier < 640 && !OPS.catActive) {
        OPS.lsoActive = true;
        opsHud.style.display = "flex";
        $opsTitle.textContent = "⚓ LSO · CALL THE BALL";
        $olsBox.style.display = "block";
        $barWrap.style.display = "none";
        $opsBtn.style.display = "none";
        // Compute glide-slope error toward Wire #3 at (cv.x - 74, cv.deckY, cv.z - 4)
        const wire3X = cv.x - 74, wire3Z = cv.z - 4;
        const distBack = Math.max(15, wire3X - v.x);
        const idealY = cv.deckY + 2.0 + distBack * Math.tan(0.068); // ~3.9° Navy glideslope!
        const altErr = clamp((v.y - idealY) / 14, -1, 1);
        const latErr = clamp((v.z - wire3Z) / 28, -1, 1);
        $olsBall.style.top = `${50 - altErr * 38}%`;
        $olsBall.style.left = `${50 + latErr * 38}%`;
        $olsBall.style.background = Math.abs(altErr) < 0.28 ? "#fb923c" : altErr < -0.55 ? "#ef4444" : "#facc15";
        const call = Math.abs(altErr) < 0.28 ? "ON GLIDEPATH" : altErr > 0 ? "A LITTLE HIGH" : "POWER! LOW!";
        $opsInfo.textContent = `${call} · ${Math.round(dCarrier)}m · HOOK ${OPS.hookDown ? "DOWN" : "UP"} [T]`;

        // Detect Tailhook Catch Across the 4 Arresting Wires!
        if (!OPS.trapActive && OPS.hookDown && spd > 16 && v.y <= cv.deckY + 3.6 && v.x > cv.x - 112 && v.x < cv.x - 42 && Math.abs(v.z - wire3Z) < 25) {
          const wIdx = clamp(Math.round((v.x - (cv.x - 96)) / 11) + 1, 1, 4);
          OPS.trapActive = true;
          OPS.trapT = 0;
          OPS.trapVeh = v;
          OPS.trapWire = wIdx;
          OPS.trapWireX = cv.x - 96 + (wIdx - 1) * 11;
          OPS.traps++;
          rearmJet(v);
          const grades = {
            3: ["🏆 OK 3-WIRE! TEXTBOOK PICKLE TRAP!", 1500, "Outstanding 3-wire trap, Pickle-One! Deck crew is cheering!"],
            2: ["✅ FAIR 2-WIRE! SOLID HOOK!", 1000, "Fair 2-wire catch! Welcome back aboard DNS Gherkin!"],
            4: ["⚠️ FAIR 4-WIRE — A LITTLE LONG!", 800, "4-wire grab! Thought you were gonna bolter for a second!"],
            1: ["😅 NO-GRADE 1-WIRE — WATCH THE RAMP!", 500, "1-wire! You practically shaved the stern paint off DNS Gherkin!"]
          };
          const [title, cash, msg] = grades[wIdx];
          OPS.lastGrade = title;
          addCash(cash, `CARRIER WIRE #${wIdx} TRAP`);
          toast(`${title} +$${cash}`, "gold");
          if (window.DGM_COMMS) window.DGM_COMMS.say("PCV-69 LSO", msg, "navy", 4.8);
        }
        return;
      }
    }

    OPS.lsoActive = false;
    opsHud.style.display = "none";
  };

  window.DGM_CARRIER_OPS = {
    catLaunch: triggerCatapultLaunch,
    setupApproach: setupCarrierApproach,
    interceptTanker,
    toggleHook: () => { OPS.hookDown = !OPS.hookDown; },
    tanker: TANKER,
    get state() {
      return {
        hookDown: OPS.hookDown,
        catActive: OPS.catActive,
        catLaunches: OPS.catLaunches,
        trapActive: OPS.trapActive,
        traps: OPS.traps,
        lastWire: OPS.trapWire,
        lastGrade: OPS.lastGrade,
        lsoActive: OPS.lsoActive,
        tankContact: OPS.tankContact,
        refuels: TANKER.refuels,
        tankerPos: { x: Math.round(TANKER.x), y: Math.round(TANKER.y), z: Math.round(TANKER.z) }
      };
    }
  };
  console.info("[dgm-carrier-ops] DNS Gherkin Steam Catapult, Tailhook Arresting Wires + LSO Meatball HUD & Orbiting PKC-35 Tanker ready!");
}

if (window.DGM_CORE) initCarrierOps();
else window.addEventListener("dgm-core-ready", initCarrierOps, { once: true });
