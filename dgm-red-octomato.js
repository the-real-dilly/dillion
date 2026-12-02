// =====================================================================
// DILLY GONE MAD — Storyline #2 + Dedicated 24s Cinematic Trailer:
// "CHASE OF THE RED OCTOMATO" (Naval, Sonar Buoy & Submarine Warfare!)
// Exposes: window.DGM_OCTOMATO
// =====================================================================
const EK_MOD = await import("./dgm-enemy-models.js" + new URL(import.meta.url).search);

function initRedOctomato() {
  const C = window.DGM_CORE;
  if (!C || C.__octomatoReady) return;
  C.__octomatoReady = true;

  const {
    THREE, scene, EXP, D, P, W, dynGlow, emitSmoke, emitSparks, spawnQ,
    addCash, toast, subtitle, splash, sfxBoom, AU, tone, noiseHit,
    clamp, lerp
  } = C;
  const rnd = (a, b) => a + Math.random() * (b - a);

  const EK = EK_MOD.makeEnemyKit(C);

  // -------------------------------------------------------------------
  // 1. BRIEFING MODAL, STORY HUD & 2.39:1 CINEMATIC TRAILER OVERLAY
  // -------------------------------------------------------------------
  const modal = document.createElement("div");
  modal.id = "dgm-octo-modal";
  modal.style.cssText = `
    position:fixed; inset:0; z-index:980; display:none; align-items:center; justify-content:center;
    background:rgba(4,10,18,0.82); backdrop-filter:blur(10px); font-family:'Barlow Condensed',system-ui,sans-serif;
  `;
  modal.innerHTML = `
    <div style="width:520px;max-width:92vw;background:linear-gradient(160deg,#0b1929,#0f2438);border:2px solid #38bdf8;border-radius:18px;padding:22px 24px;color:#f8fafc;box-shadow:0 24px 64px rgba(0,0,0,0.72);">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="background:#0284c7;color:#fff;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:800;letter-spacing:1.2px;">STORYLINE #2 · NAVAL WARFARE</span>
        <button id="dgm-octo-close" style="cursor:pointer;background:transparent;border:none;color:#94a3b8;font-size:20px;font-weight:800;">✕</button>
      </div>
      <h2 style="margin:10px 0 6px;font-size:32px;letter-spacing:1px;color:#7dd3fc;">🌊 CHASE OF THE RED OCTOMATO</h2>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.4;color:#cbd5e1;font-family:system-ui,sans-serif;">
        <b>Admiral Brine's Intel:</b> The Tomato Navy's rogue ballistic-missile super-sub, <b>TMK-28 "RED OCTOMATO"</b>, is prowling beneath the Pacific off Naval Station Brine Point.<br><br>
        1. Sortie in <b>DNS Dill Burke (PD-42)</b>, <b>PH-64D Picklehawk</b>, or <b>PK-14D Dillcat</b>.<br>
        2. Drop <b>3 Sonar Buoys</b> (<i>"Ping! Ping! PING!"</i>) to flush the Red Octomato to the surface.<br>
        3. Dodge torpedoes &amp; SLBMs, sink the super-sub, and finish off <b>Admiral Ketchupov (TCV-063)</b> for <b>+$25,000</b>!
      </p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button id="dgm-octo-play" style="flex:1;cursor:pointer;background:linear-gradient(90deg,#0284c7,#38bdf8);color:#082f49;border:none;border-radius:10px;padding:11px 16px;font:900 16px inherit;letter-spacing:0.8px;">🚢 PLAY MISSION</button>
        <button id="dgm-octo-tr" style="flex:1;cursor:pointer;background:linear-gradient(90deg,#ca8a04,#facc15);color:#1c1917;border:none;border-radius:10px;padding:11px 16px;font:900 16px inherit;letter-spacing:0.8px;">🎬 WATCH TRAILER (24s)</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const hud = document.createElement("div");
  hud.id = "dgm-octo-hud";
  hud.style.cssText = `
    position:fixed; top:74px; left:50%; transform:translateX(-50%); z-index:42; display:none;
    align-items:center; gap:10px; padding:7px 14px; border-radius:12px;
    background:rgba(7,18,30,0.92); border:1.5px solid #38bdf8; color:#f8fafc;
    font:700 13px 'Barlow Condensed',system-ui,sans-serif; letter-spacing:0.6px; pointer-events:auto;
  `;
  hud.innerHTML = `
    <span style="color:#38bdf8;font-weight:900;">🌊 RED OCTOMATO</span>
    <span id="dgm-octo-obj" style="color:#fef08a;">ACT 1 · DEPLOY SONAR BUOYS (0/3)</span>
    <button id="dgm-octo-buoy" style="cursor:pointer;background:#0284c7;color:#fff;border:1px solid #7dd3fc;border-radius:7px;padding:3px 9px;font:700 11.5px inherit;">📡 Drop Buoy [G]</button>
    <button id="dgm-octo-ship" style="cursor:pointer;background:#1e3a5f;color:#7dd3fc;border:1px solid #38bdf8;border-radius:7px;padding:3px 8px;font:700 11px inherit;">🚢 PD-42</button>
    <button id="dgm-octo-heli" style="cursor:pointer;background:#14532d;color:#86efac;border:1px solid #4ade80;border-radius:7px;padding:3px 8px;font:700 11px inherit;">🚁 Picklehawk</button>
    <button id="dgm-octo-end" style="cursor:pointer;background:#991b1b;color:#fff;border:1px solid #f87171;border-radius:7px;padding:3px 8px;font:700 11px inherit;">✕ Exit</button>
  `;
  document.body.appendChild(hud);
  const $obj = hud.querySelector("#dgm-octo-obj");

  const trOverlay = document.createElement("div");
  trOverlay.id = "dgm-octo-trailer";
  trOverlay.style.cssText = `position:fixed;inset:0;z-index:970;display:none;pointer-events:none;font-family:'Barlow Condensed',Impact,sans-serif;`;
  trOverlay.innerHTML = `
    <div style="position:absolute;top:0;left:0;right:0;height:66px;background:#000;"></div>
    <div style="position:absolute;bottom:0;left:0;right:0;height:78px;background:#000;display:flex;align-items:center;justify-content:space-between;padding:0 26px;">
      <span id="dgm-octo-tr-sub" style="color:#7dd3fc;font-size:18px;font-weight:800;letter-spacing:1.2px;"></span>
      <button id="dgm-octo-tr-skip" style="pointer-events:auto;cursor:pointer;background:#1e293b;color:#f8fafc;border:1px solid #38bdf8;border-radius:8px;padding:6px 14px;font:800 13px inherit;">SKIP TRAILER [ESC]</button>
    </div>
    <div id="dgm-octo-tr-card" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;text-shadow:0 6px 28px rgba(0,0,0,0.92);">
      <div id="dgm-octo-tr-t1" style="font-size:52px;font-weight:900;letter-spacing:3px;color:#f8fafc;"></div>
      <div id="dgm-octo-tr-t2" style="font-size:21px;font-weight:700;letter-spacing:2.4px;color:#facc15;margin-top:6px;"></div>
    </div>
  `;
  document.body.appendChild(trOverlay);
  const $trSub = trOverlay.querySelector("#dgm-octo-tr-sub");
  const $trT1 = trOverlay.querySelector("#dgm-octo-tr-t1");
  const $trT2 = trOverlay.querySelector("#dgm-octo-tr-t2");

  // -------------------------------------------------------------------
  // 2. MISSION & TRAILER STATE + 3D ENTITIES
  // -------------------------------------------------------------------
  const S = {
    active: false, act: 0,
    zones: [], buoys: [],
    sub: null, carrier: null, escort: null, helis: [],
    torps: [], missiles: [],
    trailer: false, trT: 0, trDur: 24.0, trActors: null, savedClock: 14.5
  };

  function playSonarPing() {
    if (!AU || !AU.ctx || !AU.sfx) return;
    try {
      const t = AU.ctx.currentTime;
      tone(1380, t, 0.55, 0.14, "sine", AU.sfx);
      tone(1386, t + 0.04, 0.50, 0.08, "sine", AU.sfx);
    } catch (_) {}
  }

  function fxBoom(x, y, z, p = 1.6) {
    if (window.DGM_MIL && window.DGM_MIL.tr && window.DGM_MIL.tr.fxBoom) window.DGM_MIL.tr.fxBoom(x, y, z, p);
    else sfxBoom(Math.min(1.5, p));
    if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.ring(x, y + 0.5, z, 36 * p, 0xff7b29, 0.9);
  }

  function clearMission() {
    for (const z of S.zones) scene.remove(z.mesh);
    for (const b of S.buoys) scene.remove(b.mesh);
    if (S.sub) scene.remove(S.sub.mesh);
    if (S.carrier) scene.remove(S.carrier.mesh);
    if (S.escort) scene.remove(S.escort.mesh);
    for (const h of S.helis) scene.remove(h.mesh);
    for (const tp of S.torps) scene.remove(tp.mesh);
    for (const ms of S.missiles) scene.remove(ms.mesh);
    S.zones.length = 0; S.buoys.length = 0; S.helis.length = 0; S.torps.length = 0; S.missiles.length = 0;
    S.sub = null; S.carrier = null; S.escort = null;
  }

  function buildSonarBuoy(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.8, 12), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
    body.position.y = 0.8; g.add(body);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x334155 }));
    ant.position.y = 3.2; g.add(ant);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false }));
    led.position.y = 4.6; g.add(led);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.8, 2.8, 32),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.25; g.add(ring);
    g.position.set(x, 0, z);
    scene.add(g);
    return { mesh: g, ring, x, z, pulseT: 0 };
  }

  function spawnZoneMarker(x, z) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(18, 22, 36),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.45, z);
    scene.add(ring);
    return { mesh: ring, x, z, done: false };
  }

  function updateMissionHud() {
    if (!S.active) { hud.style.display = "none"; return; }
    hud.style.display = "flex";
    const doneB = S.zones.filter((z) => z.done).length;
    if (S.act === 1) $obj.textContent = `ACT 1–2 · DROP SONAR BUOYS (${doneB}/3) · SAIL/FLY TO CYAN RINGS & PRESS [G]`;
    else if (S.act === 3 && S.sub) $obj.textContent = `ACT 3 · SINK TMK-28 "RED OCTOMATO" OCTOMATO-CLASS SUB (${Math.max(0, Math.round(S.sub.hp))} HP)`;
    else if (S.act === 4 && S.carrier) $obj.textContent = `ACT 4 · SINK ADMIRAL KETCHUPOV TCV-063 (${Math.max(0, Math.round(S.carrier.hp))} HP)`;
    else $obj.textContent = "🏆 MISSION COMPLETE · GRAND ADMIRAL OF THE BRINE!";
  }

  function surfaceRedOctomato() {
    S.act = 3;
    const subMesh = EK.typhoon();
    subMesh.position.set(-490, -14, 920);
    subMesh.rotation.set(0, Math.PI * 0.62, 0, "YXZ");
    scene.add(subMesh);
    S.sub = {
      id: "red_octomato", name: 'TMK-28 "RED OCTOMATO"', kind: "sub",
      mesh: subMesh, x: -490, y: -14, z: 920, h: Math.PI * 0.62,
      hp: 360, maxHp: 360, radius: 44, dead: false, sinking: false, sinkT: 0,
      surfaceT: 0, torpCd: 3.5, slbmCd: 5.5
    };
    // Escort Kt-52 Naval Helicopter!
    const hm = EK.ka52();
    hm.position.set(-440, 32, 950); scene.add(hm);
    S.helis.push({ kind: "heli", name: "RED OCTOMATO KT-52 ESCORT", mesh: hm, x: -440, y: 32, z: 950, h: 0, hp: 160, dead: false, ang: 0 });
    playSonarPing();
    toast('🚨 SONAR LOCK! TMK-28 "RED OCTOMATO" SURFACING OFF BRINE BAY! DODGE TORPEDOES & SINK IT!', "red");
    if (window.DGM_COMMS) window.DGM_COMMS.say("SONAR STATION", 'Contact bearing 215! TMK-28 "RED OCTOMATO" blowing ballast — surfacing right in front of DNS Dill Burke!', "navy", 5.2);
    updateMissionHud();
  }

  function spawnAdmiralKetchupov() {
    S.act = 4;
    const cvMesh = EK.ketchupov();
    cvMesh.position.set(-220, 0, 1080);
    cvMesh.rotation.set(0, -Math.PI * 0.45, 0, "YXZ");
    scene.add(cvMesh);
    S.carrier = {
      id: "octo_cv", name: "ADMIRAL KETCHUPOV (TCV-063)", kind: "carrier",
      mesh: cvMesh, x: -220, y: 0, z: 1080, h: -Math.PI * 0.45,
      hp: 440, maxHp: 440, radius: 54, dead: false, sinking: false, sinkT: 0, fireCd: 4.0
    };
    const ddMesh = EK.sovremenny("618");
    ddMesh.position.set(-360, 0, 1020);
    ddMesh.rotation.set(0, -Math.PI * 0.5, 0, "YXZ");
    scene.add(ddMesh);
    S.escort = {
      id: "octo_ddg", name: "SAUCEPAN PD-618", kind: "ship",
      mesh: ddMesh, x: -360, y: 0, z: 1020, h: -Math.PI * 0.5,
      hp: 220, maxHp: 220, radius: 34, dead: false, sinking: false, sinkT: 0, fireCd: 4.8
    };
    toast("🚨 ACT 4: ADMIRAL KETCHUPOV (TCV-063) & SAUCEPAN ESCORT INBOUND — SINK THE FLAGSHIP!", "red");
    if (window.DGM_COMMS) window.DGM_COMMS.say("KETCHUP COMMAND", "They sank the Red Octomato! Admiral Ketchupov, full steam ahead — avenge our marinara!", "enemy", 5.0);
    updateMissionHud();
  }

  function dropSonarBuoy(forceNext = false) {
    if (!S.active || S.act !== 1) return false;
    const px = EXP.veh ? EXP.veh.x : (D.onFoot ? D.x : P.x);
    const pz = EXP.veh ? EXP.veh.z : (D.onFoot ? D.z : P.z);
    let targetZone = S.zones.find((z) => !z.done && Math.hypot(z.x - px, z.z - pz) < 130);
    if (!targetZone && forceNext) targetZone = S.zones.find((z) => !z.done);
    if (!targetZone) {
      toast("📡 GET CLOSER TO A CYAN SONAR SEARCH RING TO DROP A BUOY!", "gold");
      return false;
    }
    targetZone.done = true;
    targetZone.mesh.visible = false;
    S.buoys.push(buildSonarBuoy(targetZone.x, targetZone.z));
    playSonarPing();
    const doneCount = S.zones.filter((z) => z.done).length;
    toast(`📡 SONAR BUOY #${doneCount}/3 DEPLOYED — "PING! PING! PING!"`, "gold");
    if (window.DGM_COMMS) window.DGM_COMMS.say("DNS DILL BURKE", `Sonar Buoy ${doneCount} wet! Picking up heavy propeller cavitation & faint marinara bubbling!`, "navy", 4.0);
    if (doneCount >= 3) surfaceRedOctomato();
    updateMissionHud();
    return true;
  }

  function startMission() {
    modal.style.display = "none";
    stopTrailer();
    if (window.DGM_BATTLE && window.DGM_BATTLE.state.active) window.DGM_BATTLE.stop();
    clearMission();
    S.active = true;
    S.act = 1;
    W.noHeat = true; W.stars = 0; W.heat = 0;
    // Place 3 cyan ocean sonar search zones off Naval Station Brine Point!
    for (const [zx, zz] of [[-620, 740], [-540, 825], [-470, 885]]) S.zones.push(spawnZoneMarker(zx, zz));
    // Put Dilly right at the helm of DNS Dill Burke (PD-42) ready to hunt!
    if (window.DGM_WARSHIPS && window.DGM_WARSHIPS.vehs.destroyer) {
      const ddg = window.DGM_WARSHIPS.vehs.destroyer;
      ddg.x = -690; ddg.z = 650; ddg.h = 0.45; ddg.speed = 18;
      C.boardVehicle("destroyer");
    }
    updateMissionHud();
    if (window.DGM_COMMS) window.DGM_COMMS.say("ADMIRAL BRINE", "Chase of the Red Octomato is live! Sail or fly to the 3 cyan search rings and press [G] to drop Sonar Buoys!", "gold", 5.5);
    toast("🌊 CHASE OF THE RED OCTOMATO — DROP 3 SONAR BUOYS [G] TO FLUSH THE OCTOMATO-CLASS SUB!", "gold");
  }

  function stopMission() {
    if (!S.active) return;
    S.active = false; S.act = 0;
    clearMission();
    hud.style.display = "none";
    toast("🏳️ CHASE OF THE RED OCTOMATO ENDED", "gold");
  }

  function damageOctoEntity(ent, dmg) {
    if (!ent || ent.dead || ent.sinking) return;
    ent.hp -= dmg;
    emitSparks(ent.x + rnd(-8, 8), Math.max(4, ent.y + 6), ent.z + rnd(-8, 8), 16);
    if (ent.hp > 0) { updateMissionHud(); return; }
    ent.sinking = true; ent.sinkT = 0;
    fxBoom(ent.x, Math.max(4, ent.y + 6), ent.z, 2.4);
    if (ent === S.sub) {
      addCash(5000, "RED OCTOMATO SUNK");
      toast('💥🌊 TMK-28 "RED OCTOMATO" SUNK! +$5,000 — ADMIRAL KETCHUPOV APPROACHING!', "gold");
      spawnAdmiralKetchupov();
    } else if (ent === S.carrier) {
      S.act = 5;
      addCash(25000, "HUNT FOR RED OCTOMATO VICTORY");
      if (splash) splash("🏆 GRAND ADMIRAL OF THE BRINE!", "RED OCTOMATO & ADMIRAL KETCHUPOV SUNK · +$25,000", "DILLY'S NAVY RULES THE PACIFIC!", 4.5);
      if (window.DGM_COMMS) window.DGM_COMMS.say("ADMIRAL BRINE", "Textbook naval victory! Both the Red Octomato and Admiral Ketchupov are fish food! +$25,000!", "gold", 5.5);
    } else if (ent === S.escort) {
      addCash(2500, "SAUCEPAN ESCORT SUNK");
      toast("⚓💥 SAUCEPAN PD-618 SUNK! +$2,500", "gold");
    } else {
      ent.dead = true; scene.remove(ent.mesh);
    }
    updateMissionHud();
  }

  // Expose weapon hooks so Destroyer, Picklehawk, PB-2, PK-14D, PK-22, HOG-7 all damage Red Octomato targets!
  window.__dgmOctoHitPoint = (x, y, z, r, dmg) => {
    if (!S.active) return false;
    for (const ent of [S.sub, S.carrier, S.escort]) {
      if (ent && !ent.dead && !ent.sinking && Math.hypot(ent.x - x, ent.z - z) < ent.radius + r && Math.abs(6 - y) < 26) {
        damageOctoEntity(ent, dmg); return true;
      }
    }
    for (const h of S.helis) {
      if (!h.dead && Math.hypot(h.x - x, h.y - y, h.z - z) < r + 8) { damageOctoEntity(h, dmg); return true; }
    }
    return false;
  };
  window.__dgmOctoHitArea = (x, y, z, r, dmg) => {
    if (!S.active) return;
    for (const ent of [S.sub, S.carrier, S.escort]) {
      if (ent && !ent.dead && !ent.sinking && Math.hypot(ent.x - x, ent.z - z) < ent.radius + r) damageOctoEntity(ent, dmg);
    }
    for (const h of S.helis) {
      if (!h.dead && Math.hypot(h.x - x, h.y - y, h.z - z) < r + 10) damageOctoEntity(h, dmg);
    }
  };

  // -------------------------------------------------------------------
  // 3. DEDICATED 24-SECOND CINEMATIC STORY TRAILER ("CHASE OF THE RED OCTOMATO")
  // -------------------------------------------------------------------
  function clearTrailerActors() {
    if (!S.trActors) return;
    for (const m of S.trActors.all) scene.remove(m);
    S.trActors = null;
  }

  function startTrailer() {
    modal.style.display = "none";
    if (window.DGM_STORY && window.DGM_STORY.state && window.DGM_STORY.state.trailer) window.DGM_STORY.stopTrailer();
    clearTrailerActors();
    S.trailer = true;
    S.trT = 0;
    if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 19.35, weather: "clear" });
    for (const id of ["dgm-exp-bar", "dgm-battle-hud", "dgm-octo-hud", "dgm-exp-prompt", "help"]) {
      const el = document.getElementById(id); if (el) el.style.display = "none";
    }
    trOverlay.style.display = "block";

    // Build dedicated trailer actors cleanly in Brine Bay!
    const all = [];
    const addM = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.set(0, ry, 0, "YXZ"); scene.add(m); all.push(m); return m; };
    const subM = addM(EK.typhoon(), -520, -10, 880, Math.PI * 0.65);
    const cvM = addM(EK.ketchupov(), -240, 0, 1020, -Math.PI * 0.45);
    const ddM = addM(EK.sovremenny("618"), -365, 0, 965, -Math.PI * 0.5);
    const apM = addM(EK.apacheModel(), -540, 28, 820, 0.3);
    const f14M = addM(EK.allyF14(), -470, 42, 850, 0.8);
    const buoy1 = buildSonarBuoy(-565, 815); all.push(buoy1.mesh);
    const buoy2 = buildSonarBuoy(-485, 845); all.push(buoy2.mesh);
    const slbms = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 5.2, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a, toneMapped: false }));
      m.position.set(-520 + (i - 1.5) * 6, -50, 880); scene.add(m); all.push(m); slbms.push(m);
    }
    S.trActors = { all, subM, cvM, ddM, apM, f14M, buoy1, buoy2, slbms };
    playSonarPing();
  }

  function stopTrailer() {
    if (!S.trailer) return;
    S.trailer = false;
    clearTrailerActors();
    trOverlay.style.display = "none";
    C.camOverride = null;
    const bar = document.getElementById("dgm-exp-bar"); if (bar) bar.style.display = "flex";
    if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 14.5, weather: "clear" });
  }

  function applyTrailerPose(t) {
    const A = S.trActors;
    if (!A) return;
    A.apM.userData.mainRot.rotation.y = t * 26;
    A.apM.userData.tailRot.rotation.x = t * 42;
    for (const b of [A.buoy1, A.buoy2]) {
      const p = (t * 0.9) % 1;
      b.ring.scale.setScalar(1 + p * 8);
      b.ring.material.opacity = (1 - p) * 0.85;
    }
    if (t < 5.0) {
      // Shot 1: DNS Dill Burke steaming out of Naval Station Brine Point!
      const u = t / 5.0;
      const dn = window.DGM_BATTLE && window.DGM_BATTLE.dillyNavy && window.DGM_BATTLE.dillyNavy[0];
      const dx = dn ? dn.x : -720, dz = dn ? dn.z : 600;
      C.camOverride = [dx + lerp(68, 42, u), lerp(18, 12, u), dz + lerp(76, 36, u), dx, 8, dz + 10, 50];
      $trT1.textContent = "SOMETHING IS LURKING"; $trT2.textContent = "BENEATH BRINE BAY...";
      $trSub.textContent = "NAVAL STATION BRINE POINT · DILLY'S NAVY ON HIGH ALERT";
    } else if (t < 10.0) {
      // Shot 2: Sonar Buoys pinging as TMK-28 Red Octomato breaches!
      const u = (t - 5.0) / 5.0;
      A.subM.position.y = lerp(-9.5, 0.3, Math.min(1, u * 1.2));
      if (Math.random() < 0.45) spawnQ(0, -520 + rnd(-22, 22), 0.3, 880 + rnd(-10, 10), rnd(-3, 3), rnd(1.5, 4), rnd(-3, 3), 1.8, 5.2, 0.94, 0.98, 1, 0, 1.3);
      C.camOverride = [lerp(-605, -578, u), lerp(16, 12, u), lerp(788, 822, u), -520, 4, 880, 50];
      $trT1.textContent = "PING. PING. PING."; $trT2.textContent = 'TMK-28 "RED OCTOMATO" SURFACING';
      $trSub.textContent = "SONAR BUOYS DEPLOYED · BALLISTIC MARINARA SUB DETECTED";
    } else if (t < 15.0) {
      // Shot 3: Red Octomato launching vertical SLBMs as Picklehawk & PK-14D swoop past!
      const u = (t - 10.0) / 5.0;
      A.subM.position.y = 0.2;
      A.apM.position.set(lerp(-590, -490, u), 24 + Math.sin(u * 3) * 3, lerp(805, 865, u));
      A.apM.rotation.set(0.14, 1.05, -0.22, "YXZ");
      A.f14M.position.set(lerp(-420, -580, u), 34, lerp(920, 820, u));
      A.f14M.rotation.set(0, -2.2, 0.45, "YXZ");
      A.slbms.forEach((m, i) => {
        const lu = clamp(u * 1.5 - i * 0.2, 0, 1);
        m.position.set(-520 + (i - 1.5) * 6, 4 + lu * 125, 880);
        if (lu > 0.05 && lu < 0.95) spawnQ(0, m.position.x, m.position.y - 3, m.position.z, 0, -2, 0, 1.4, 2.4, 1, 0.82, 0.55, 0, 0.9);
      });
      C.camOverride = [-452, lerp(22, 34, u), 812, -520, lerp(16, 36, u), 880, 54];
      $trT1.textContent = "20 BALLISTIC MISSILES"; $trT2.textContent = "VS. PICKLEHAWK · PK-14D · DNS DILL BURKE";
      $trSub.textContent = "RED OCTOMATO SLBM HATCHES OPEN — INTERCEPTORS SCRAMBLING!";
    } else if (t < 20.0) {
      // Shot 4: Admiral Ketchupov & Saucepan steaming under Dillahawk assault!
      const u = (t - 15.0) / 5.0;
      A.cvM.position.set(-240, 0, 1020);
      A.cvM.rotation.set(0, -Math.PI * 0.45, 0, "YXZ");
      C.camOverride = [lerp(-430, -355, u), lerp(28, 36, u), lerp(890, 935, u), -265, 12, 1005, 52];
      $trT1.textContent = "SURFACE. STRIKE. SINK."; $trT2.textContent = "FINISH ADMIRAL KETCHUPOV (TCV-063)";
      $trSub.textContent = "DNS DILL BURKE VLS DILLAHAWK BARRAGE INBOUND!";
    } else {
      // Shot 5: Listing fiery Admiral Ketchupov + Hero Blockbuster Title Card!
      const u = (t - 20.0) / 4.0;
      A.cvM.position.set(-240, lerp(0, -5.5, u), 1020);
      A.cvM.rotation.set(lerp(0, 0.22, u), -Math.PI * 0.45, lerp(0, -0.12, u), "YXZ");
      if (Math.random() < 0.6) emitSmoke(-240 + rnd(-45, 45), 14, 1020 + rnd(-15, 15), 1.6, 5.4, 1.5, 0.45);
      C.camOverride = [-350, 26, 920, -240, 10, 1020, 48];
      $trT1.textContent = "CHASE OF THE RED OCTOMATO"; $trT2.textContent = "STORYLINE #2 · PLAY NOW IN DILLY GONE MAD";
      $trSub.textContent = "AVAILABLE NOW — CLICK STORY #2 IN THE MILITARY MENU";
    }
  }

  // Bind UI & Keys
  modal.querySelector("#dgm-octo-close").onclick = () => { modal.style.display = "none"; };
  modal.querySelector("#dgm-octo-play").onclick = () => startMission();
  modal.querySelector("#dgm-octo-tr").onclick = () => startTrailer();
  hud.querySelector("#dgm-octo-buoy").onclick = () => dropSonarBuoy(false);
  hud.querySelector("#dgm-octo-ship").onclick = () => window.DGM_WARSHIPS && window.DGM_WARSHIPS.board("destroyer");
  hud.querySelector("#dgm-octo-heli").onclick = () => window.DGM_WARSHIPS && window.DGM_WARSHIPS.board("apache");
  hud.querySelector("#dgm-octo-end").onclick = () => stopMission();
  trOverlay.querySelector("#dgm-octo-tr-skip").onclick = () => stopTrailer();

  window.addEventListener("keydown", (e) => {
    if (S.trailer && e.code === "Escape") { e.preventDefault(); stopTrailer(); return; }
    if (S.active && S.act === 1 && e.code === "KeyG" && !e.repeat) dropSonarBuoy(false);
  });

  // Add Military Menu entries for Story #2 & Trailer!
  (() => {
    const menu = document.getElementById("dgm-exp-menu");
    if (!menu) return;
    const h4 = [...menu.querySelectorAll("h4")].find((h) => /Customs|Missions/.test(h.textContent)) || [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
    const grid = h4 && h4.nextElementSibling;
    if (!grid) return;
    const mk = (txt, col, fn) => {
      const b = document.createElement("button");
      b.className = "dgm-btn"; b.textContent = txt;
      b.style.borderColor = col; b.style.color = col;
      b.onclick = (e) => { e.stopPropagation(); C.toggleMenu(false); fn(); };
      grid.appendChild(b);
    };
    mk("🌊 Story #2: Chase of the Red Octomato", "#7dd3fc", () => { modal.style.display = "flex"; });
    mk("🎬 Trailer: Red Octomato (24s)", "#fde047", () => startTrailer());
  })();

  // -------------------------------------------------------------------
  // 4. PER-FRAME STORY & TRAILER LOOP
  // -------------------------------------------------------------------
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);

    if (S.trailer) {
      S.trT += dt;
      applyTrailerPose(S.trT);
      if (S.trT >= S.trDur) stopTrailer();
      return;
    }
    if (!S.active || C.mode !== "game") return;

    // Pulse deployed sonar buoys & animate cyan search zone markers!
    const px = EXP.veh ? EXP.veh.x : (D.onFoot ? D.x : P.x);
    const pz = EXP.veh ? EXP.veh.z : (D.onFoot ? D.z : P.z);
    for (const z of S.zones) {
      if (z.done) continue;
      z.mesh.scale.setScalar(1 + Math.sin(C.gameTime * 3) * 0.08);
      if (Math.hypot(z.x - px, z.z - pz) < 42) dropSonarBuoy(false); // auto-drop when sailing/flying right through zone!
    }
    for (const b of S.buoys) {
      b.pulseT = (b.pulseT + dt * 0.75) % 1;
      b.ring.scale.setScalar(1 + b.pulseT * 12);
      b.ring.material.opacity = (1 - b.pulseT) * 0.85;
    }

    // Step Red Octomato Octomato-class Sub surfacing, firing torpedoes/SLBMs, or sinking!
    if (S.sub && !S.sub.dead) {
      const sub = S.sub;
      if (sub.sinking) {
        sub.sinkT += dt;
        const p = clamp(sub.sinkT / 8, 0, 1);
        sub.mesh.position.y = lerp(0, -18, p * p);
        sub.mesh.rotation.z = lerp(0, 0.35, p);
        if (Math.random() < dt * 16) emitSmoke(sub.x + rnd(-16, 16), 2, sub.z + rnd(-16, 16), 1.4, 4.5, 1.3, 0.4);
        if (p >= 1) { sub.dead = true; scene.remove(sub.mesh); }
      } else {
        if (sub.y < 0.2) {
          sub.y = Math.min(0.2, sub.y + 5.2 * dt);
          sub.mesh.position.y = sub.y;
          if (Math.random() < dt * 28) spawnQ(0, sub.x + rnd(-26, 26), 0.3, sub.z + rnd(-10, 10), rnd(-3, 3), rnd(1.5, 4), rnd(-3, 3), 2.0, 5.5, 0.94, 0.98, 1, 0, 1.4);
        }
        // Fire wake-trailing heavy torpedoes across the waves toward Dilly!
        sub.torpCd -= dt;
        if (sub.torpCd <= 0 && sub.y >= 0) {
          sub.torpCd = 4.6;
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 5.2, 8), new THREE.MeshBasicMaterial({ color: 0xf97316, toneMapped: false }));
          m.rotation.x = Math.PI / 2;
          m.position.set(sub.x, 0.3, sub.z); scene.add(m);
          const dx = px - sub.x, dz = pz - sub.z, L = Math.hypot(dx, dz) || 1;
          S.torps.push({ mesh: m, x: sub.x, z: sub.z, vx: dx / L * 46, vz: dz / L * 46, life: 11 });
        }
      }
    }

    // Step Torpedoes skimming ocean with frothy white wakes!
    for (let i = S.torps.length - 1; i >= 0; i--) {
      const tp = S.torps[i];
      tp.life -= dt;
      tp.x += tp.vx * dt; tp.z += tp.vz * dt;
      tp.mesh.position.set(tp.x, 0.35, tp.z);
      tp.mesh.lookAt(tp.x + tp.vx, 0.35, tp.z + tp.vz);
      if (Math.random() < dt * 32) spawnQ(0, tp.x, 0.2, tp.z, 0, 0.5, 0, 1.2, 2.6, 0.95, 0.98, 1, 0, 1.0);
      if (Math.hypot(tp.x - px, tp.z - pz) < 16 || tp.life <= 0) {
        if (tp.life > 0) fxBoom(tp.x, 1.5, tp.z, 1.35);
        scene.remove(tp.mesh); S.torps.splice(i, 1);
      }
    }

    // Step Admiral Ketchupov & Saucepan Escort sinking / funnel smoke
    for (const sh of [S.carrier, S.escort]) {
      if (!sh || sh.dead) continue;
      if (sh.sinking) {
        sh.sinkT += dt;
        const p = clamp(sh.sinkT / 10, 0, 1);
        sh.mesh.position.y = lerp(0, -18, p * p);
        sh.mesh.rotation.z = lerp(0, 0.30, p);
        if (Math.random() < dt * 18) emitSmoke(sh.x + rnd(-25, 25), Math.max(0.5, 10 - p * 12), sh.z + rnd(-15, 15), 1.5, 5.0, 1.4, 0.42);
        if (p >= 1) { sh.dead = true; scene.remove(sh.mesh); }
      } else if (sh.kind === "carrier" && Math.random() < dt * 10) {
        emitSmoke(sh.x + 12, 24, sh.z, 1.2, 4.4, 1.1, 0.35);
      }
    }

    // Step escort Kt-52 helicopter
    for (const h of S.helis) {
      if (h.dead) continue;
      h.ang += dt * 0.42;
      h.x = -490 + Math.cos(h.ang) * 95;
      h.z = 920 + Math.sin(h.ang) * 95;
      h.h = Math.atan2(-Math.sin(h.ang), Math.cos(h.ang));
      h.mesh.position.set(h.x, h.y, h.z);
      h.mesh.rotation.set(0.12, h.h, -0.2, "YXZ");
      if (h.mesh.userData.rotTop) { h.mesh.userData.rotTop.rotation.y += dt * 24; h.mesh.userData.rotBot.rotation.y -= dt * 24; }
    }
  };

  window.DGM_OCTOMATO = {
    openBriefing: () => { modal.style.display = "flex"; },
    start: () => startMission(),
    stop: () => stopMission(),
    dropBuoy: (forceNext = false) => dropSonarBuoy(forceNext),
    startTrailer: () => startTrailer(),
    seekTrailer: (t) => { if (!S.trailer) startTrailer(); S.trT = clamp(t, 0, S.trDur); applyTrailerPose(S.trT); },
    stopTrailer: () => stopTrailer(),
    getTargets: () => [S.sub, S.carrier, S.escort, ...S.helis].filter((x) => x && !x.dead && !x.sinking),
    damageSub: (dmg = 999) => damageOctoEntity(S.sub, dmg),
    damageCarrier: (dmg = 999) => damageOctoEntity(S.carrier, dmg),
    get state() {
      return {
        active: S.active,
        act: S.act,
        buoysDeployed: S.buoys.length,
        subAlive: !!(S.sub && !S.sub.dead && !S.sub.sinking),
        subHp: S.sub ? Math.max(0, Math.round(S.sub.hp)) : 0,
        carrierAlive: !!(S.carrier && !S.carrier.dead && !S.carrier.sinking),
        carrierHp: S.carrier ? Math.max(0, Math.round(S.carrier.hp)) : 0,
        trailer: S.trailer,
        trT: +S.trT.toFixed(2)
      };
    }
  };
  console.info('[dgm-red-octomato] Storyline #2 + 24s Trailer "Chase of the Red Octomato" ready!');
}

if (window.DGM_CORE) initRedOctomato();
else window.addEventListener("dgm-core-ready", initRedOctomato, { once: true });
