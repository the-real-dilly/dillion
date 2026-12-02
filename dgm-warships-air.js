// =====================================================================
// DILLY GONE MAD — Playable Warship (DNS Dill Burke PD-42),
// Flyable PH-64D Picklehawk (30mm + Hellbrines + FLIR) & PB-2 Shadow Stealth Bomber (PDAM Bombsight)
// Exposes: window.DGM_WARSHIPS
// =====================================================================
const EK_MOD = await import("./dgm-enemy-models.js" + new URL(import.meta.url).search);

function initWarshipsAir() {
  const C = window.DGM_CORE;
  if (!C || C.__warshipsReady) return;
  C.__warshipsReady = true;

  const {
    THREE, scene, EXP, D, keys, groundH, SEA, dynGlow, emitSmoke, emitSparks, spawnQ,
    addCash, toast, showPrompt, camState, sfxBoom, sfxGun, AU, tone, noiseHit,
    clamp, lerp, wrapA
  } = C;
  const rnd = (a, b) => a + Math.random() * (b - a);

  const EK = EK_MOD.makeEnemyKit(C);

  // -------------------------------------------------------------------
  // 1. TACTICAL OPTICS HUD OVERLAY (Picklehawk FLIR Thermal & PB-2 PDAM Bombsight!)
  // -------------------------------------------------------------------
  const opticHud = document.createElement("div");
  opticHud.id = "dgm-optic-hud";
  opticHud.style.cssText = `
    position:fixed; inset:0; z-index:38; display:none; pointer-events:none;
    font-family:'Courier New',monospace; color:#4ade80;
  `;
  opticHud.innerHTML = `
    <div id="dgm-optic-frame" style="position:absolute;inset:24px;border:2px solid rgba(74,222,128,0.45);border-radius:8px;"></div>
    <div id="dgm-optic-cross" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:150px;height:150px;">
      <svg viewBox="0 0 150 150" width="150" height="150">
        <circle cx="75" cy="75" r="46" fill="none" stroke="#4ade80" stroke-width="1.6" stroke-dasharray="10 6"/>
        <line x1="75" y1="8" x2="75" y2="54" stroke="#4ade80" stroke-width="1.8"/>
        <line x1="75" y1="96" x2="75" y2="142" stroke="#4ade80" stroke-width="1.8"/>
        <line x1="8" y1="75" x2="54" y2="75" stroke="#4ade80" stroke-width="1.8"/>
        <line x1="96" y1="75" x2="142" y2="75" stroke="#4ade80" stroke-width="1.8"/>
        <rect x="65" y="65" width="20" height="20" fill="none" stroke="#facc15" stroke-width="1.5"/>
      </svg>
    </div>
    <div id="dgm-optic-top" style="position:absolute;top:118px;left:50%;transform:translateX(-50%);background:rgba(4,16,8,0.78);border:1px solid #4ade80;padding:4px 14px;border-radius:6px;font-weight:800;font-size:13px;letter-spacing:1.4px;"></div>
    <div id="dgm-optic-bot" style="position:absolute;bottom:130px;left:50%;transform:translateX(-50%);background:rgba(4,16,8,0.82);border:1px solid #4ade80;padding:4px 14px;border-radius:6px;font-weight:700;font-size:12px;letter-spacing:1px;"></div>
  `;
  document.body.appendChild(opticHud);
  const $optTop = opticHud.querySelector("#dgm-optic-top");
  const $optBot = opticHud.querySelector("#dgm-optic-bot");

  // 3D Live PB-2 PDAM Ground Impact Prediction Ring!
  const aimRing = new THREE.Mesh(
    new THREE.RingGeometry(4.2, 5.4, 32),
    new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })
  );
  aimRing.rotation.x = -Math.PI / 2;
  aimRing.visible = false;
  scene.add(aimRing);

  // -------------------------------------------------------------------
  // 2. REGISTER THE 3 PLAYABLE VEHICLES INTO EXP.vehs
  // -------------------------------------------------------------------
  function makePad(col, r) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r * 0.84, r, 32),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08;
    g.add(ring); g.userData.ring = ring;
    return g;
  }

  // A. Playable DNS DILL BURKE (PD-42) Dill Burke BRINEGIS Destroyer!
  const ddgRef = () => (window.DGM_BATTLE && window.DGM_BATTLE.dillyNavy && window.DGM_BATTLE.dillyNavy[0]) || null;
  const initDdg = ddgRef();
  const ddgStartX = initDdg ? initDdg.x : -720, ddgStartZ = initDdg ? initDdg.z : 600, ddgStartH = initDdg ? initDdg.h : 0;
  const destroyerVeh = {
    id: "destroyer", setpiece: true, warship: true, name: "DNS DILL BURKE (PD-42)", icon: "🚢",
    x: ddgStartX, y: 0, z: ddgStartZ, h: ddgStartH, vx: 0, vy: 0, vz: 0, speed: 0, pitch: 0, roll: 0,
    mesh: initDdg ? initDdg.mesh : new THREE.Group(), pad: null,
    home: { x: ddgStartX, y: 0, z: ddgStartZ, h: ddgStartH },
    gunCd: 0, ciwsCd: 0, vlsCd: 0, tomahawks: 16, camMode: 0
  };
  EXP.vehs.destroyer = destroyerVeh;

  // B. Flyable PH-64D PICKLEHAWK ("PICKLEHAWK") at Fort Brinewater Helipad!
  const apMesh = EK.apacheModel();
  const apX = 1230, apZ = -885, apY = Math.max(0.2, groundH(apX, apZ)) + 1.4;
  apMesh.position.set(apX, apY, apZ);
  scene.add(apMesh);
  const apPad = makePad(0x4ade80, 6.2); apPad.position.set(apX, groundH(apX, apZ), apZ); scene.add(apPad);
  const apacheVeh = {
    id: "apache", setpiece: true, aircraft: true, name: "PH-64D PICKLEHAWK", icon: "🚁",
    x: apX, y: apY, z: apZ, h: Math.PI, vx: 0, vy: 0, vz: 0, speed: 0, pitch: 0, roll: 0,
    mesh: apMesh, pad: apPad, home: { x: apX, y: apY, z: apZ, h: Math.PI },
    gunCd: 0, mslCd: 0, hellfires: 16, ammoGun: 600, flir: false
  };
  EXP.vehs.apache = apacheVeh;

  // C. Flyable PB-2 SHADOW STEALTH BOMBER ("STEALTH PICKLE") at Gherkin Field Apron!
  const b2Mesh = EK.b2Model();
  const b2X = 1320, b2Z = -972, b2Y = Math.max(0.2, groundH(b2X, b2Z)) + 1.2;
  b2Mesh.position.set(b2X, b2Y, b2Z);
  scene.add(b2Mesh);
  const b2Pad = makePad(0x38bdf8, 9.5); b2Pad.position.set(b2X, groundH(b2X, b2Z), b2Z); scene.add(b2Pad);
  const b2Veh = {
    id: "b2", setpiece: true, aircraft: true, name: "PB-2 SHADOW STEALTH BOMBER", icon: "🖤",
    x: b2X, y: b2Y, z: b2Z, h: Math.PI, vx: 0, vy: 0, vz: 0, speed: 0, pitch: 0, roll: 0,
    mesh: b2Mesh, pad: b2Pad, home: { x: b2X, y: b2Y, z: b2Z, h: Math.PI },
    bayT: 0, stickLeft: 0, stickStep: 0, bombCd: 0, jdams: 24, bombsight: false
  };
  EXP.vehs.b2 = b2Veh;

  // -------------------------------------------------------------------
  // 3. SHARED PLAYER WARSHIP / PICKLEHAWK / PB-2 MUNITIONS (Shells, CIWS, Hellbrines, Dillahawks, PDAMs!)
  // -------------------------------------------------------------------
  const ORDNANCE = [];
  const ciwsGeo = new THREE.BoxGeometry(0.16, 0.16, 3.0);
  const ciwsMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, toneMapped: false });
  const shellGeo = new THREE.CylinderGeometry(0.24, 0.28, 2.2, 8); shellGeo.rotateX(Math.PI / 2);
  const shellMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, toneMapped: false });
  const mslBodyGeo = new THREE.CylinderGeometry(0.20, 0.24, 3.6, 8); mslBodyGeo.rotateX(Math.PI / 2);
  const mslMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
  const mslTipGeo = new THREE.ConeGeometry(0.24, 0.9, 8); mslTipGeo.rotateX(Math.PI / 2);
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  const goldMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, toneMapped: false });
  const jdamGeo = new THREE.CylinderGeometry(0.32, 0.35, 3.0, 8); jdamGeo.rotateX(Math.PI / 2);
  const jdamMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });

  function getAllTargets() {
    const out = [];
    if (window.__dgmBattleTargets) out.push(...window.__dgmBattleTargets());
    if (window.__dgmIslandTargets) out.push(...window.__dgmIslandTargets());
    if (window.__dgmStoryTargets) out.push(...window.__dgmStoryTargets());
    if (window.DGM_OCTOMATO && window.DGM_OCTOMATO.getTargets) out.push(...window.DGM_OCTOMATO.getTargets());
    if (window.DGM_COMMS && window.DGM_COMMS.targets) {
      for (const t of window.DGM_COMMS.targets) if (!t.dead) out.push(t);
    }
    return out;
  }

  function nearestTarget(sx, sy, sz, maxDist = 1100, preferAir = false) {
    let best = null, bestScore = Infinity;
    for (const t of getAllTargets()) {
      const d = Math.hypot((t.x || 0) - sx, (t.z || 0) - sz);
      if (d > maxDist) continue;
      const isAir = t.kind === "air" || t.kind === "heli";
      const score = d - (preferAir && isAir ? 360 : !preferAir && !isAir ? 120 : 0);
      if (score < bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  function impactExplosion(x, y, z, radius, dmg, power = 1.45) {
    if (window.DGM_MIL && window.DGM_MIL.tr && window.DGM_MIL.tr.fxBoom) window.DGM_MIL.tr.fxBoom(x, y, z, power);
    else sfxBoom(Math.min(1.5, power));
    if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.ring(x, y + 0.5, z, radius * 1.4, 0xff8c32, 0.75);
    if (window.__dgmBattleHitArea) window.__dgmBattleHitArea(x, y, z, radius, dmg);
    if (window.__dgmIslandHitArea) window.__dgmIslandHitArea(x, y, z, radius, dmg);
    if (window.__dgmStoryHitArea) window.__dgmStoryHitArea(x, y, z, radius, dmg);
    if (window.__dgmOctoHitArea) window.__dgmOctoHitArea(x, y, z, radius, dmg);
  }

  // DNS Dill Burke 5-inch Naval Deck Gun!
  function fireNavalGun() {
    if (destroyerVeh.gunCd > 0) return;
    destroyerVeh.gunCd = 0.85;
    const fx = Math.sin(destroyerVeh.h), fz = Math.cos(destroyerVeh.h);
    const sx = destroyerVeh.x + fx * 30, sy = 7.4, sz = destroyerVeh.z + fz * 30;
    const tgt = nearestTarget(sx, sy, sz, 950, false);
    let dx = fx, dy = 0.14, dz = fz;
    if (tgt) {
      const d = Math.hypot(tgt.x - sx, tgt.z - sz) || 1;
      dx = (tgt.x - sx) / d; dz = (tgt.z - sz) / d;
      dy = clamp(((tgt.y || 2) + 3 - sy) / d + d * 0.00055, -0.05, 0.36);
    }
    const L = Math.hypot(dx, dy, dz) || 1;
    const m = new THREE.Mesh(shellGeo, shellMat);
    m.position.set(sx, sy, sz); scene.add(m);
    ORDNANCE.push({ kind: "shell", mesh: m, x: sx, y: sy, z: sz, vx: dx / L * 220, vy: dy / L * 220, vz: dz / L * 220, dmg: 120, radius: 18, life: 5.5 });
    dynGlow.add(sx, sy, sz, 1, 0.75, 0.25, 14, 1);
    emitSmoke(sx, sy, sz, 1.4, 3.6, 1.0, 0.5);
    camState.shake = Math.min(0.6, camState.shake + 0.18);
    if (AU && AU.ctx) noiseHit(AU.ctx.currentTime, 0.34, 0.32, "lowpass", 420, AU.sfx);
  }

  // DNS Dill Burke Brinelanx CIWS 20mm Anti-Air Rotary Stream!
  function fireCIWS() {
    if (destroyerVeh.ciwsCd > 0) return;
    destroyerVeh.ciwsCd = 0.065;
    const fx = Math.sin(destroyerVeh.h), fz = Math.cos(destroyerVeh.h);
    const sx = destroyerVeh.x + fx * 15, sy = 11.4, sz = destroyerVeh.z + fz * 15;
    const tgt = nearestTarget(sx, sy, sz, 680, true);
    let dx = fx, dy = 0.28, dz = fz;
    if (tgt) {
      const d = Math.hypot(tgt.x - sx, (tgt.y || 40) - sy, tgt.z - sz) || 1;
      dx = (tgt.x - sx) / d; dy = ((tgt.y || 40) - sy) / d; dz = (tgt.z - sz) / d;
    }
    const m = new THREE.Mesh(ciwsGeo, ciwsMat);
    m.position.set(sx, sy, sz); scene.add(m);
    const sp = 0.032;
    ORDNANCE.push({ kind: "ciws", mesh: m, x: sx, y: sy, z: sz, vx: (dx + rnd(-sp, sp)) * 340, vy: (dy + rnd(-sp, sp)) * 340, vz: (dz + rnd(-sp, sp)) * 340, dmg: 26, radius: 7, life: 2.2 });
    dynGlow.add(sx, sy, sz, 1, 0.95, 0.55, 5.5, 0.85);
    if (AU && AU.ctx) tone(195 + rnd(-20, 20), AU.ctx.currentTime, 0.055, 0.08, "sawtooth", AU.sfx);
  }

  // DNS Dill Burke Manual VLS Dillahawk Cruise Missile!
  function fireTomahawk() {
    if (destroyerVeh.vlsCd > 0) return;
    if (destroyerVeh.tomahawks <= 0) { toast("⚓ VLS CELLS RELOADING DILLAHAWKS!", "gold"); destroyerVeh.tomahawks = 16; return; }
    destroyerVeh.vlsCd = 1.1;
    destroyerVeh.tomahawks--;
    const fx = Math.sin(destroyerVeh.h), fz = Math.cos(destroyerVeh.h);
    const sx = destroyerVeh.x + fx * 20 + rnd(-2, 2), sy = 8.4, sz = destroyerVeh.z + fz * 20 + rnd(-2, 2);
    const tgt = nearestTarget(sx, sy, sz, 1300, false);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(mslBodyGeo, mslMat));
    const tip = new THREE.Mesh(mslTipGeo, cyanMat); tip.position.z = 2.1; g.add(tip);
    g.position.set(sx, sy, sz); scene.add(g);
    ORDNANCE.push({
      kind: "tomahawk", mesh: g, x: sx, y: sy, z: sz,
      vx: fx * 15, vy: 95, vz: fz * 15, climbT: 0.95,
      target: tgt, tx: tgt ? tgt.x : sx + fx * 380, ty: tgt ? (tgt.y || 3) + 3 : 2, tz: tgt ? tgt.z : sz + fz * 380,
      dmg: 155, radius: 24, life: 13
    });
    emitSmoke(sx, sy, sz, 1.5, 4.2, 1.2, 0.55);
    if (AU && AU.ctx) noiseHit(AU.ctx.currentTime, 0.35, 0.24, "bandpass", 1250, AU.sfx);
    if (window.DGM_COMMS) window.DGM_COMMS.say("DNS DILL BURKE", "VLS Dillahawk away! Tracking hostile surface contact!", "navy", 3.6);
  }

  // Picklehawk PM-230 30mm Chain Gun!
  function fireApacheGun() {
    if (apacheVeh.gunCd > 0) return;
    apacheVeh.gunCd = 0.085;
    const fx = Math.sin(apacheVeh.h), fz = Math.cos(apacheVeh.h);
    const sx = apacheVeh.x + fx * 4.5, sy = apacheVeh.y - 1.1, sz = apacheVeh.z + fz * 4.5;
    const tgt = nearestTarget(sx, sy, sz, 520, false);
    let dx = fx, dy = -0.18, dz = fz;
    if (tgt) {
      const d = Math.hypot(tgt.x - sx, (tgt.y || 1) - sy, tgt.z - sz) || 1;
      dx = (tgt.x - sx) / d; dy = ((tgt.y || 1) + 1.5 - sy) / d; dz = (tgt.z - sz) / d;
    }
    const m = new THREE.Mesh(ciwsGeo, ciwsMat);
    m.position.set(sx, sy, sz); scene.add(m);
    ORDNANCE.push({ kind: "ciws", mesh: m, x: sx, y: sy, z: sz, vx: (dx + rnd(-0.025, 0.025)) * 295, vy: (dy + rnd(-0.02, 0.02)) * 295, vz: (dz + rnd(-0.025, 0.025)) * 295, dmg: 32, radius: 6, life: 2.2 });
    dynGlow.add(sx, sy, sz, 1, 0.82, 0.25, 6.0, 0.85);
    if (Math.random() < 0.45) sfxGun();
  }

  // Picklehawk PGM-114 Hellbrine Homing Missile!
  function fireHellfire() {
    if (apacheVeh.mslCd > 0) return;
    if (apacheVeh.hellfires <= 0) { apacheVeh.hellfires = 16; toast("🚁 PICKLEHAWK HELLBRINE RAILS REARMED!", "gold"); }
    apacheVeh.mslCd = 0.55;
    apacheVeh.hellfires--;
    const fx = Math.sin(apacheVeh.h), fz = Math.cos(apacheVeh.h);
    const rx = Math.cos(apacheVeh.h), rz = -Math.sin(apacheVeh.h);
    const side = apacheVeh.hellfires % 2 === 0 ? -1 : 1;
    const sx = apacheVeh.x + rx * side * 2.6 + fx * 1.2, sy = apacheVeh.y - 0.5, sz = apacheVeh.z + rz * side * 2.6 + fz * 1.2;
    const tgt = nearestTarget(sx, sy, sz, 850, false);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(mslBodyGeo, mslMat));
    const tip = new THREE.Mesh(mslTipGeo, goldMat); tip.position.z = 2.1; g.add(tip);
    g.position.set(sx, sy, sz); scene.add(g);
    ORDNANCE.push({
      kind: "hellfire", mesh: g, x: sx, y: sy, z: sz,
      vx: fx * 140, vy: -10, vz: fz * 140, climbT: 0,
      target: tgt, tx: tgt ? tgt.x : sx + fx * 300, ty: tgt ? (tgt.y || 2) + 2 : groundH(sx + fx * 300, sz + fz * 300), tz: tgt ? tgt.z : sz + fz * 300,
      dmg: 145, radius: 18, life: 9
    });
    if (AU && AU.ctx) noiseHit(AU.ctx.currentTime, 0.28, 0.22, "bandpass", 1500, AU.sfx);
  }

  // PB-2 Shadow 6-Bomb Precision PDAM Carpet Stick!
  function triggerB2BombStick() {
    if (b2Veh.bombCd > 0 || b2Veh.stickLeft > 0) return;
    if (b2Veh.jdams <= 0) { b2Veh.jdams = 24; toast("🖤 PB-2 ROTARY LAUNCHER REARMED (24× PDAM)!", "gold"); }
    b2Veh.stickLeft = Math.min(6, b2Veh.jdams);
    b2Veh.stickStep = 0;
    b2Veh.bayT = 2.6;
    b2Veh.bombCd = 2.4;
    if (window.DGM_COMMS) window.DGM_COMMS.say("SHADOW-1 (PB-2)", "Bomb bay doors open — 6× 2000-lb PDAM stick away!", "gold", 3.8);
  }

  function dropSingleJdam() {
    b2Veh.jdams = Math.max(0, b2Veh.jdams - 1);
    const fx = Math.sin(b2Veh.h), fz = Math.cos(b2Veh.h);
    const m = new THREE.Mesh(jdamGeo, jdamMat);
    const sx = b2Veh.x + rnd(-1.4, 1.4), sy = b2Veh.y - 1.5, sz = b2Veh.z + rnd(-1.4, 1.4);
    m.position.set(sx, sy, sz); scene.add(m);
    ORDNANCE.push({
      kind: "jdam", mesh: m, x: sx, y: sy, z: sz,
      vx: fx * b2Veh.speed * 0.85, vy: -8, vz: fz * b2Veh.speed * 0.85,
      dmg: 175, radius: 26, life: 11
    });
    if (AU && AU.ctx) tone(240, AU.ctx.currentTime, 0.14, 0.08, "triangle", AU.sfx);
  }

  // Keybindings for Optics (C/V), Fire (F/LMB), Special (Space/R) while piloting our 3 vehicles!
  let mouseDown = false;
  window.addEventListener("mousedown", (e) => { if (e.button === 0) mouseDown = true; });
  window.addEventListener("mouseup", (e) => { if (e.button === 0) mouseDown = false; });
  window.addEventListener("keydown", (e) => {
    if (C.mode !== "game" || !EXP.veh) return;
    const v = EXP.veh;
    if (e.code === "KeyC" || e.code === "KeyV") {
      if (v === apacheVeh) {
        apacheVeh.flir = !apacheVeh.flir;
        toast(apacheVeh.flir ? "🟢 PICKLEHAWK FLIR THERMAL OPTICS ENGAGED!" : "🚁 PICKLEHAWK STANDARD GUNSHIP VIEW", "gold");
      } else if (v === b2Veh) {
        b2Veh.bombsight = !b2Veh.bombsight;
        toast(b2Veh.bombsight ? "🎯 PB-2 OVERHEAD PDAM BOMBSIGHT ENGAGED!" : "🖤 PB-2 EXTERNAL STEALTH VIEW", "gold");
      } else if (v === destroyerVeh) {
        destroyerVeh.camMode = (destroyerVeh.camMode + 1) % 2;
      }
    } else if (e.code === "KeyR") {
      if (v === destroyerVeh) fireTomahawk();
      else if (v === apacheVeh) fireHellfire();
      else if (v === b2Veh) triggerB2BombStick();
    }
  });

  // -------------------------------------------------------------------
  // 4. PER-FRAME SIMULATION FOR WARSHIP, PICKLEHAWK, PB-2 & ORDNANCE
  // -------------------------------------------------------------------
  let flirCssOn = false;
  function setFlirCss(on) {
    if (on === flirCssOn) return;
    flirCssOn = on;
    C.canvas.style.filter = on ? "grayscale(1) contrast(1.42) brightness(1.06) sepia(1) hue-rotate(72deg) saturate(2.3)" : "";
  }

  function updateWarshipsAndAir(dt) {
    // Sync DNS Dill Burke position when AI controls it vs when Dilly captains it!
    const dn = ddgRef();
    if (dn) {
      destroyerVeh.mesh = dn.mesh;
      if (EXP.veh === destroyerVeh) {
        dn.playerControlled = true;
      } else {
        dn.playerControlled = false;
        destroyerVeh.x = dn.x; destroyerVeh.z = dn.z; destroyerVeh.h = dn.h;
      }
    }

    // Idle rotor spin on Picklehawk when parked
    if (EXP.veh !== apacheVeh && apMesh.userData.mainRot) {
      apMesh.userData.mainRot.rotation.y += dt * 3.5;
      apMesh.userData.tailRot.rotation.x += dt * 10;
    }

    // Step active weapons cooldowns & PB-2 bomb-bay doors
    destroyerVeh.gunCd = Math.max(0, destroyerVeh.gunCd - dt);
    destroyerVeh.ciwsCd = Math.max(0, destroyerVeh.ciwsCd - dt);
    destroyerVeh.vlsCd = Math.max(0, destroyerVeh.vlsCd - dt);
    apacheVeh.gunCd = Math.max(0, apacheVeh.gunCd - dt);
    apacheVeh.mslCd = Math.max(0, apacheVeh.mslCd - dt);
    b2Veh.bombCd = Math.max(0, b2Veh.bombCd - dt);
    if (b2Veh.bayT > 0) b2Veh.bayT = Math.max(0, b2Veh.bayT - dt);
    const bayOpen = clamp(b2Veh.bayT * 2.2, 0, 1);
    if (b2Mesh.userData.bayL) {
      b2Mesh.userData.bayL.rotation.z = -bayOpen * 1.45;
      b2Mesh.userData.bayR.rotation.z = bayOpen * 1.45;
    }
    if (b2Veh.stickLeft > 0) {
      b2Veh.stickStep -= dt;
      if (b2Veh.stickStep <= 0) {
        dropSingleJdam();
        b2Veh.stickLeft--;
        b2Veh.stickStep = 0.22;
      }
    }

    // Step flying Ordnance (5-inch shells, CIWS, Hellbrines, Dillahawks, PB-2 PDAMs!)
    for (let i = ORDNANCE.length - 1; i >= 0; i--) {
      const o = ORDNANCE[i];
      o.life -= dt;
      if (o.kind === "shell" || o.kind === "jdam") {
        o.vy -= (o.kind === "jdam" ? 28 : 18) * dt;
      } else if (o.kind === "tomahawk" || o.kind === "hellfire") {
        if (o.climbT > 0) {
          o.climbT -= dt;
        } else {
          const tx = o.target && !o.target.dead ? o.target.x : o.tx;
          const ty = o.target && !o.target.dead ? (o.target.y || 2) + 2.5 : o.ty;
          const tz = o.target && !o.target.dead ? o.target.z : o.tz;
          const dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, L = Math.hypot(dx, dy, dz) || 1;
          const spd = o.kind === "tomahawk" ? 185 : 210;
          o.vx = lerp(o.vx, dx / L * spd, Math.min(1, dt * 6));
          o.vy = lerp(o.vy, dy / L * spd, Math.min(1, dt * 6));
          o.vz = lerp(o.vz, dz / L * spd, Math.min(1, dt * 6));
        }
        if (Math.random() < dt * 45) spawnQ(0, o.x, o.y, o.z, 0, 0, 0, 1.4, 2.0, o.kind === "tomahawk" ? 0.65 : 0.96, o.kind === "tomahawk" ? 0.92 : 0.92, 1.0, 0, 0.8);
      }
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      o.mesh.position.set(o.x, o.y, o.z);
      o.mesh.lookAt(o.x + o.vx, o.y + o.vy, o.z + o.vz);

      const gy = Math.max(-0.5, groundH(o.x, o.z));
      let hit = o.life <= 0 || o.y <= gy;
      if (!hit && o.kind === "ciws") {
        if (window.__dgmBattleHitPoint && window.__dgmBattleHitPoint(o.x, o.y, o.z, 5.5, 11, o.dmg)) hit = true;
        if (!hit && window.__dgmIslandHitPoint && window.__dgmIslandHitPoint(o.x, o.y, o.z, 5.5, 11, o.dmg)) hit = true;
        if (!hit && window.__dgmOctoHitPoint && window.__dgmOctoHitPoint(o.x, o.y, o.z, 9, o.dmg)) hit = true;
      } else if (!hit && o.target && !o.target.dead) {
        const d = Math.hypot(o.target.x - o.x, (o.target.y || 2) - o.y, o.target.z - o.z);
        if (d < (o.target.radius || 10) + 6) hit = true;
      }
      if (hit) {
        if (o.kind !== "ciws") impactExplosion(o.x, Math.max(0.5, o.y), o.z, o.radius, o.dmg, o.kind === "jdam" ? 1.85 : 1.45);
        else if (o.life > 0) emitSparks(o.x, o.y, o.z, 8);
        scene.remove(o.mesh);
        ORDNANCE.splice(i, 1);
      }
    }

    const v = EXP.veh;
    const controllingOurs = C.mode === "game" && (v === destroyerVeh || v === apacheVeh || v === b2Veh);
    apMesh.visible = !(controllingOurs && v === apacheVeh && v.flir);
    if (!controllingOurs) {
      opticHud.style.display = "none";
      aimRing.visible = false;
      setFlirCss(false);
      return;
    }

    const fwd = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
    const turn = (keys.a || keys.arrowleft ? 1 : 0) - (keys.d || keys.arrowright ? 1 : 0);
    const up = (keys.shift ? 1 : 0) - (keys.q || keys.control ? 1 : 0);

    // --- 1. DRIVABLE DNS DILL BURKE (PD-42) DESTROYER ---
    if (v === destroyerVeh) {
      opticHud.style.display = "none"; aimRing.visible = false; setFlirCss(false);
      const topSpd = keys.shift ? 42 : 28;
      v.speed = lerp(v.speed, fwd * topSpd, Math.min(1, dt * (fwd ? 1.8 : 1.4)));
      v.h += turn * dt * 0.72 * clamp(Math.abs(v.speed) / 8 + 0.35, 0.35, 1.0) * (v.speed < -1 ? -1 : 1);
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      const nx = v.x + fx * v.speed * dt;
      const nz = Math.max(SEA + 58, v.z + fz * v.speed * dt);
      const tiH = window.DGM_TOMATO_ISLAND && window.DGM_TOMATO_ISLAND.heightAt ? window.DGM_TOMATO_ISLAND.heightAt(nx + fx * 32, nz + fz * 32) : null;
      if (tiH != null && tiH > -0.35) {
        v.speed *= -0.25;
      } else {
        v.x = nx; v.z = nz;
      }
      v.y = Math.sin(C.gameTime * 1.4) * 0.32;
      v.roll = lerp(v.roll, -turn * clamp(v.speed / 28, -1, 1) * 0.08, Math.min(1, dt * 3.5));
      if (dn) {
        dn.x = v.x; dn.z = v.z; dn.h = v.h;
        dn.mesh.position.set(v.x, v.y, v.z);
        dn.mesh.rotation.set(0, v.h, v.roll, "YXZ");
      }
      if (Math.abs(v.speed) > 4 && Math.random() < dt * 28) {
        spawnQ(0, v.x - fx * 44, 0.2, v.z - fz * 44, rnd(-2.5, 2.5), 0.9, rnd(-2.5, 2.5), 1.8, 5.2, 0.94, 0.98, 1.0, 0, 1.5);
      }
      if (mouseDown || keys.f) fireNavalGun();
      if (keys[" "]) fireCIWS();
      D.x = v.x; D.y = 9.5; D.z = v.z; D.h = v.h;
      const dist = v.camMode === 1 ? 115 : 74, hCam = v.camMode === 1 ? 42 : 25;
      C.camOverride = [v.x - fx * dist, hCam, v.z - fz * dist, v.x + fx * 38, 8.5, v.z + fz * 38, 58];
      const kts = Math.round(Math.abs(v.speed) * 1.94);
      showPrompt(`🚢 ${v.name} · ${kts} KTS · VLS DILLAHAWKS ${v.tomahawks} · [WASD] Helm · [F/LMB] 5" Deck Gun · [Space] Brinelanx CIWS · [R] Dillahawk · [C] Cam · [E] Exit`);
      return;
    }

    // --- 2. FLYABLE PH-64D PICKLEHAWK ATTACK HELICOPTER ---
    if (v === apacheVeh) {
      aimRing.visible = false;
      v.h += turn * dt * 1.75;
      v.speed = lerp(v.speed, fwd * 54, Math.min(1, dt * (fwd ? 2.6 : 2.2)));
      const climbRate = (keys.shift ? 24 : 0) - (keys.q || keys.control ? 20 : 0);
      v.vy = lerp(v.vy, climbRate, Math.min(1, dt * 4.5));
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      v.x += fx * v.speed * dt;
      v.z += fz * v.speed * dt;
      const gy = Math.max(0.2, groundH(v.x, v.z)) + 1.4;
      v.y = Math.max(gy, Math.min(240, v.y + v.vy * dt));
      if (v.y <= gy + 0.1 && climbRate <= 0) v.vy = 0;
      v.pitch = lerp(v.pitch, clamp(v.speed / 125, -0.32, 0.36), Math.min(1, dt * 5));
      v.roll = lerp(v.roll, clamp(-turn * 0.48, -0.55, 0.55), Math.min(1, dt * 5));
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.set(v.pitch, v.h, v.roll, "YXZ");
      apMesh.userData.mainRot.rotation.y += dt * 26;
      apMesh.userData.tailRot.rotation.x += dt * 42;
      if (mouseDown || keys.f) fireApacheGun();
      if (keys[" "]) fireHellfire();
      D.x = v.x; D.y = v.y; D.z = v.z; D.h = v.h;
      if (v.flir) {
        setFlirCss(true);
        opticHud.style.display = "block";
        const tgt = nearestTarget(v.x, v.y, v.z, 850, false);
        const lx = tgt ? tgt.x : v.x + fx * 180, ly = tgt ? (tgt.y || 2) + 2 : Math.max(0, v.y - 36), lz = tgt ? tgt.z : v.z + fz * 180;
        C.camOverride = [v.x + fx * 6.8, v.y - 1.0, v.z + fz * 6.8, lx, ly, lz, 38];
        $optTop.textContent = `PH-64D TADS/FLIR · WHOT THERMAL · LOCK: ${tgt ? (tgt.name || tgt.kind || "HOSTILE").toUpperCase() : "SCANNING"}`;
        $optBot.textContent = `ALT ${Math.round(v.y)}m · ${Math.round(Math.abs(v.speed) * 1.94)} KTS · PM-230 30MM [F/LMB] · HELLBRINE ${v.hellfires} [SPACE/R] · [C] EXIT FLIR`;
      } else {
        setFlirCss(false);
        opticHud.style.display = "none";
        C.camOverride = [v.x - fx * 17.5, v.y + 6.2, v.z - fz * 17.5, v.x + fx * 14, v.y + 0.5, v.z + fz * 14, 62];
      }
      showPrompt(`🚁 ${v.name} · ALT ${Math.round(v.y)}m · HELLBRINES ${v.hellfires} · [WASD] Fly · [Shift/Ctrl] Alt+/- · [F/LMB] 30mm · [Space/R] Hellbrine · [C] FLIR · [E] Exit`);
      return;
    }

    // --- 3. FLYABLE PB-2 SHADOW STEALTH BOMBER ---
    if (v === b2Veh) {
      setFlirCss(false);
      // Automatically accelerate into smooth flying-wing cruise once airborne or throttling!
      const gy = Math.max(0.2, groundH(v.x, v.z)) + 1.2;
      const airborne = v.y > gy + 2.5;
      const targetSpd = airborne ? clamp((v.speed || 58) + fwd * 36 * dt, 38, 92) : (fwd > 0 || keys.shift ? 54 : 0);
      v.speed = airborne ? targetSpd : lerp(v.speed, targetSpd, Math.min(1, dt * 1.6));
      v.h += turn * dt * (airborne ? 1.15 : 1.25);
      const climbCmd = (keys.shift ? 28 : 0) - (keys.control || keys.q ? 28 : 0);
      v.vy = lerp(v.vy, climbCmd, Math.min(1, dt * 4.5));
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      v.x += fx * v.speed * dt;
      v.z += fz * v.speed * dt;
      v.y = clamp(v.y + v.vy * dt, gy, 280);
      v.pitch = lerp(v.pitch, clamp(-v.vy * 0.014, -0.35, 0.35), Math.min(1, dt * 4.5));
      v.roll = lerp(v.roll, airborne ? clamp(-turn * 0.56, -0.62, 0.62) : 0, Math.min(1, dt * 4.5));
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.set(v.pitch, v.h, v.roll, "YXZ");
      if (mouseDown || keys.f || keys[" "]) triggerB2BombStick();
      // Predict PDAM ballistic drop point on ground/sea!
      const hAbove = Math.max(2, v.y - Math.max(0, groundH(v.x, v.z)));
      const fallT = (-8 + Math.sqrt(64 + 56 * hAbove)) / 28;
      const impX = v.x + fx * v.speed * 0.85 * fallT;
      const impZ = v.z + fz * v.speed * 0.85 * fallT;
      const impY = Math.max(0.25, groundH(impX, impZ) + 0.35);
      aimRing.visible = airborne && (v.bombsight || v.bayT > 0);
      aimRing.position.set(impX, impY, impZ);
      D.x = v.x; D.y = v.y; D.z = v.z; D.h = v.h;
      if (v.bombsight) {
        opticHud.style.display = "block";
        C.camOverride = [v.x, v.y - 2.2, v.z, impX, impY, impZ, 52];
        $optTop.textContent = `PB-2 SHADOW STEALTH BOMBSIGHT · PDAM IMPACT PREDICTION LOCKED`;
        $optBot.textContent = `ALT ${Math.round(v.y)}m · ${Math.round(v.speed * 1.94)} KTS · JDAMS ${v.jdams} [SPACE/LMB] · [SHIFT/CTRL] ALT+/- · [C] EXT CAM`;
      } else {
        opticHud.style.display = "none";
        C.camOverride = [v.x - fx * 30, v.y + 9.5, v.z - fz * 30, v.x + fx * 18, v.y - 1.0, v.z + fz * 18, 60];
      }
      showPrompt(`🖤 ${v.name} · ALT ${Math.round(v.y)}m · ${Math.round(v.speed * 1.94)} KTS · JDAMS ${v.jdams} · [WASD] Fly · [Shift/Ctrl] Alt+/- · [Space/LMB] 6× PDAMs · [C] Bombsight · [E] Exit`);
    }
  }

  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    updateWarshipsAndAir(dt);
  };

  window.DGM_WARSHIPS = {
    vehs: { destroyer: destroyerVeh, apache: apacheVeh, b2: b2Veh },
    board: (id) => {
      const v = EXP.vehs[id];
      if (!v) return false;
      if (id === "b2" && v.y < 25) { v.x = -40; v.y = 118; v.z = 540; v.h = Math.PI; v.speed = 62; }
      if (id === "apache" && v.y < 15) { v.x = -95; v.y = 38; v.z = 420; v.h = 0; v.speed = 24; }
      C.boardVehicle(id);
      return true;
    },
    fireNavalGun,
    fireCIWS,
    fireTomahawk,
    fireApacheGun,
    fireHellfire,
    dropB2Stick: triggerB2BombStick,
    setFlir: (on) => { apacheVeh.flir = !!on; },
    setBombsight: (on) => { b2Veh.bombsight = !!on; },
    get state() {
      return {
        active: EXP.veh ? EXP.veh.id : null,
        destroyer: { x: Math.round(destroyerVeh.x), z: Math.round(destroyerVeh.z), tomahawks: destroyerVeh.tomahawks },
        apache: { x: Math.round(apacheVeh.x), y: Math.round(apacheVeh.y), z: Math.round(apacheVeh.z), flir: apacheVeh.flir, hellfires: apacheVeh.hellfires },
        b2: { x: Math.round(b2Veh.x), y: Math.round(b2Veh.y), z: Math.round(b2Veh.z), bombsight: b2Veh.bombsight, jdams: b2Veh.jdams, bayOpen: b2Veh.bayT > 0 },
        ordnanceLive: ORDNANCE.length
      };
    }
  };
  console.info("[dgm-warships-air] Playable DNS Dill Burke (PD-42), PH-64D Picklehawk & PB-2 Shadow Stealth Bomber ready!");
}

if (window.DGM_CORE) initWarshipsAir();
else window.addEventListener("dgm-core-ready", initWarshipsAir, { once: true });
