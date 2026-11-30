// =====================================================================
// DILLY GONE MAD — INVASION BATTLE MODE (DILLY ARMY vs. ENEMY INVADERS)
//  - Full-scale sandbox war across Los Pepinos (Beachfront / Airbase)
//  - 🟢 Allied Dilly Army: Brinebreaker Tanks, Pickle Troopers & Jet Wingmen
//  - 🔴 Enemy Invaders: T-72B Turret-Toss Tanks, BTR Trucks, Troopers & MiG-21s
//  - Integrates with F-14D Tomcat AIM-54 lock-on, all military weapons,
//    on-foot weapons, Monster Truck crushing, HUD Battle Bar & live Radar!
// =====================================================================

function initBattleMode() {
  const C = window.DGM_CORE;
  if (!C || window.__dgmBattleReady) return;
  window.__dgmBattleReady = true;

  const {
    THREE, scene, EXP, D, P, PROJ, camState,
    groundH, solidAt, toast, splash, addCash, spawnQ, emitSmoke, emitSparks,
    dynGlow, sfxBoom, sfxGun, sfxCrash, tone, toggleMenu, MX, G, merge, clamp, lerp, wrapA
  } = C;

  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  const unitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.28 });
  const glowGreen = new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });
  const glowRed = new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false });
  const glowGold = new THREE.MeshBasicMaterial({ color: 0xfacc15, toneMapped: false });

  // -------------------------------------------------------------------
  // UNIT MESH BUILDERS (Distinct Ally Green/Gold vs Enemy Red/Olive!)
  // -------------------------------------------------------------------
  function buildBattleTank(side) {
    const ally = side === "ally";
    const root = new THREE.Group();
    const cHull = ally ? 0x2f6b2f : 0x4a4f38;
    const cTrim = ally ? 0xfacc15 : 0xdc2626;
    const cDark = 0x1f2429;
    const hp = [
      [G.box, MX(0, 0.95, 0, 0, 0, 0, 3.5, 1.05, 6.8), cHull],
      [G.box, MX(0, 1.05, 3.2, 0.35, 0, 0, 3.3, 0.55, 1.2), cHull], // glacis
      [G.box, MX(-1.82, 0.62, 0, 0, 0, 0, 0.55, 0.92, 6.6), cDark], // left track
      [G.box, MX(1.82, 0.62, 0, 0, 0, 0, 0.55, 0.92, 6.6), cDark], // right track
      [G.box, MX(0, 1.52, -2.5, 0, 0, 0, 2.8, 0.25, 1.4), cTrim] // faction stripe
    ];
    const hullM = new THREE.Mesh(merge(hp), unitMat);
    hullM.castShadow = true; hullM.receiveShadow = true;
    root.add(hullM);

    const turret = new THREE.Group();
    turret.position.set(0, 1.55, 0.1);
    root.add(turret);
    const tp = ally
      ? [
          [G.box, MX(0, 0.48, -0.1, 0, 0, 0, 2.7, 0.85, 3.6), 0x3b8132], // modern angular Abrams/Brinebreaker turret
          [G.box, MX(0, 0.92, -0.4, 0, 0, 0, 1.6, 0.22, 1.6), 0xfacc15],
          [G.cyl, MX(0, 0.48, 3.4, Math.PI / 2, 0, 0, 0.14, 4.8, 0.14), 0x374151]
        ]
      : [
          [G.sph, MX(0, 0.42, 0, 0, 0, 0, 1.48, 0.72, 1.65), 0x454d34], // Soviet dome T-72 turret!
          [G.box, MX(0, 0.82, -0.2, 0, 0, 0, 0.9, 0.22, 0.9), 0xdc2626], // red star hatch
          [G.cyl, MX(0, 0.45, 3.2, Math.PI / 2, 0, 0, 0.13, 4.6, 0.13), 0x2d3238]
        ];
    const turM = new THREE.Mesh(merge(tp), unitMat);
    turM.castShadow = true;
    turret.add(turM);

    // Overhead faction diamond marker (visible from both ground & F-14 cockpit!)
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), ally ? glowGreen : glowRed);
    badge.position.set(0, 4.2, 0);
    root.add(badge);
    root.userData = { turret, badge };
    return root;
  }

  function buildBattleBTR() {
    const root = new THREE.Group();
    const p = [
      [G.box, MX(0, 1.18, 0, 0, 0, 0, 2.75, 1.35, 6.4), 0x524c38],
      [G.box, MX(0, 1.35, 2.8, -0.35, 0, 0, 2.55, 0.95, 1.4), 0x524c38],
      [G.box, MX(0, 1.88, 0.2, 0, 0, 0, 2.82, 0.24, 5.2), 0xdc2626], // enemy red band
      [G.cyl, MX(0, 2.15, 0.6, 0, 0, 0, 0.72, 0.65, 0.72), 0x3b4132],
      [G.cyl, MX(0, 2.25, 2.2, Math.PI / 2, 0, 0, 0.09, 2.6, 0.09), 0x1f2937]
    ];
    for (const wz of [-2.1, 0, 2.1]) for (const wx of [-1.45, 1.45]) {
      p.push([G.cyl, MX(wx, 0.58, wz, 0, 0, Math.PI / 2, 0.56, 0.36, 0.56), 0x17191c]);
    }
    const m = new THREE.Mesh(merge(p), unitMat);
    m.castShadow = true; m.receiveShadow = true;
    root.add(m);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), glowRed);
    badge.position.set(0, 3.8, 0);
    root.add(badge);
    root.userData = { badge };
    return root;
  }

  function buildTrooper(side) {
    const ally = side === "ally";
    const root = new THREE.Group();
    const torsoCol = ally ? 0x22c55e : 0x991b1b;
    const helmCol = ally ? 0x84cc16 : 0x27272a;
    const legCol = ally ? 0x1e3a28 : 0x2b2424;
    const body = new THREE.Mesh(merge([
      [G.box, MX(0, 1.12, 0, 0, 0, 0, 0.56, 0.72, 0.34), torsoCol],
      [G.sph, MX(0, 1.66, 0, 0, 0, 0, 0.24, 0.25, 0.24), 0xe6b89c],
      [G.sph, MX(0, 1.74, 0, 0, 0, 0, 0.28, 0.2, 0.29), helmCol], // combat helmet
      [G.box, MX(0.28, 1.12, 0.42, 0, 0, 0, 0.1, 0.12, 0.95), 0x18181b] // assault rifle
    ]), unitMat);
    body.castShadow = true;
    root.add(body);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.72, 0.2), new THREE.MeshStandardMaterial({ color: legCol }));
    legL.position.set(-0.15, 0.38, 0); root.add(legL);
    const legR = legL.clone(); legR.position.x = 0.15; root.add(legR);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), ally ? glowGreen : glowRed);
    badge.position.set(0, 2.55, 0);
    root.add(badge);
    root.userData = { legL, legR, badge };
    return root;
  }

  function buildBattleJet(side) {
    const ally = side === "ally";
    const root = new THREE.Group();
    const cMain = ally ? 0x8896a4 : 0xa3abb4;
    const cAcc = ally ? 0x22c55e : 0xdc2626;
    const p = [
      [G.cyl, MX(0, 0, 0, Math.PI / 2, 0, 0, 0.82, 12.2, 0.82), cMain],
      [G.cone, MX(0, 0, 7.6, Math.PI / 2, 0, 0, 0.82, 3.2, 0.82), ally ? 0x1e293b : 0x2c6e3b],
      [G.sph, MX(0, 0.65, 3.2, 0, 0, 0, 0.56, 0.55, 1.9), 0x16384d],
      // Swept fighter wings
      [G.box, MX(-4.4, 0, -0.8, 0, -0.35, 0, 8.2, 0.18, 2.6), cMain],
      [G.box, MX(4.4, 0, -0.8, 0, 0.35, 0, 8.2, 0.18, 2.6), cMain],
      [G.box, MX(-5.4, 0.12, -1.2, 0, -0.35, 0, 2.2, 0.08, 1.4), cAcc],
      [G.box, MX(5.4, 0.12, -1.2, 0, 0.35, 0, 2.2, 0.08, 1.4), cAcc],
      // Tailfins
      [G.box, MX(ally ? -1.1 : 0, 1.45, -4.8, -0.25, 0, 0, 0.16, 2.6, 2.2), cAcc]
    ];
    if (ally) p.push([G.box, MX(1.1, 1.45, -4.8, -0.25, 0, 0, 0.16, 2.6, 2.2), cAcc]);
    const m = new THREE.Mesh(merge(p), unitMat);
    m.castShadow = true;
    root.add(m);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), ally ? glowGreen : glowRed);
    badge.position.set(0, 4.2, 0);
    root.add(badge);
    root.userData = { badge };
    return root;
  }

  // -------------------------------------------------------------------
  // BATTLE STATE & LIVE TOP WAR-BAR HUD
  // -------------------------------------------------------------------
  const B = {
    active: false,
    wave: 0,
    kills: 0,
    allyKills: 0,
    waveClearCd: 0,
    zone: { x: -30, z: 270, name: "PEPINO BEACHFRONT" },
    allies: [],
    enemies: [],
    shots: [],
    turrets: []
  };
  window.__dgmBattleBlips = [];

  const hud = document.createElement("div");
  hud.id = "dgm-battle-hud";
  hud.style.cssText = `
    position:fixed; top:56px; left:50%; transform:translateX(-50%); z-index:42;
    display:none; align-items:center; gap:12px; padding:7px 14px; border-radius:14px;
    background:rgba(10,14,22,0.88); border:1.5px solid rgba(250,204,21,0.55); white-space:nowrap;
    backdrop-filter:blur(8px); color:#f8fafc; font:700 12px 'Barlow Condensed', system-ui, sans-serif;
    letter-spacing:0.6px; box-shadow:0 8px 28px rgba(0,0,0,0.45); pointer-events:auto;
  `;
  hud.innerHTML = `
    <span id="dgm-b-wave" style="color:#facc15;font-size:13.5px;">⚔️ WAVE 1</span>
    <div style="display:flex;align-items:center;gap:6px;">
      <span style="color:#4ade80;">🟢 DILLY <b id="dgm-b-ac">0</b></span>
      <div style="width:82px;height:8px;background:#1e293b;border-radius:5px;overflow:hidden;"><div id="dgm-b-abar" style="height:100%;width:100%;background:linear-gradient(90deg,#16a34a,#4ade80);transition:width .25s;"></div></div>
    </div>
    <span style="opacity:.55;">VS</span>
    <div style="display:flex;align-items:center;gap:6px;">
      <div style="width:82px;height:8px;background:#1e293b;border-radius:5px;overflow:hidden;"><div id="dgm-b-ebar" style="height:100%;width:100%;background:linear-gradient(90deg,#ef4444,#f97316);transition:width .25s;"></div></div>
      <span style="color:#f87171;">🔴 INVADERS <b id="dgm-b-ec">0</b></span>
    </div>
    <span id="dgm-b-kills" style="color:#fde047;">KILLS 0</span>
    <button id="dgm-b-reinf" style="cursor:pointer;background:#15803d;color:#fff;border:1px solid #4ade80;border-radius:8px;padding:3px 9px;font:700 11px inherit;">🪂 Reinforce</button>
    <button id="dgm-b-stop" style="cursor:pointer;background:#991b1b;color:#fff;border:1px solid #f87171;border-radius:8px;padding:3px 9px;font:700 11px inherit;">✕ End</button>
  `;
  document.body.appendChild(hud);

  const $wave = hud.querySelector("#dgm-b-wave");
  const $ac = hud.querySelector("#dgm-b-ac");
  const $ec = hud.querySelector("#dgm-b-ec");
  const $abar = hud.querySelector("#dgm-b-abar");
  const $ebar = hud.querySelector("#dgm-b-ebar");
  const $kills = hud.querySelector("#dgm-b-kills");
  hud.querySelector("#dgm-b-reinf").onclick = (e) => { e.stopPropagation(); spawnAlliedReinforcements(true); };
  hud.querySelector("#dgm-b-stop").onclick = (e) => { e.stopPropagation(); stopBattle(); };

  const pillBtn = document.getElementById("dgm-btn-battle");
  if (pillBtn) {
    pillBtn.onclick = (e) => {
      e.stopPropagation();
      if (B.active) stopBattle(); else startBattle();
    };
  }
  // Also add quick Battle Mode button inside the Military menu grid!
  (() => {
    const menu = document.getElementById("dgm-exp-menu");
    if (!menu) return;
    const h4 = [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
    const grid = h4 && h4.nextElementSibling;
    if (!grid) return;
    const b = document.createElement("button");
    b.className = "dgm-btn";
    b.textContent = "⚔️ Invasion: Dilly vs Enemy";
    b.onclick = (e) => { e.stopPropagation(); if (B.active) stopBattle(); else startBattle(); toggleMenu(false); };
    grid.appendChild(b);
  })();

  function updateHudDom() {
    if (!B.active) {
      hud.style.display = "none";
      if (pillBtn) { pillBtn.textContent = "⚔️ Invasion Battle"; pillBtn.style.borderColor = ""; }
      return;
    }
    hud.style.display = "flex";
    const aliveA = B.allies.filter((u) => !u.dead).length;
    const aliveE = B.enemies.filter((u) => !u.dead).length;
    $wave.textContent = `⚔️ WAVE ${B.wave} · ${B.zone.name}`;
    $ac.textContent = String(aliveA);
    $ec.textContent = String(aliveE);
    $abar.style.width = `${clamp(aliveA / Math.max(1, B.allies.length) * 100, 0, 100)}%`;
    $ebar.style.width = `${clamp(aliveE / Math.max(1, B.enemies.length) * 100, 0, 100)}%`;
    $kills.textContent = `KILLS ${B.kills}`;
    if (pillBtn) { pillBtn.textContent = `⚔️ Battle W${B.wave} (${aliveE} Left)`; pillBtn.style.borderColor = "#ef4444"; }
  }

  // -------------------------------------------------------------------
  // SPAWNING UNITS & WAVES
  // -------------------------------------------------------------------
  function findOpenSpot(cx, cz, rx, rz) {
    for (let k = 0; k < 20; k++) {
      const x = cx + rnd(-rx, rx), z = cz + rnd(-rz, rz);
      if (!solidAt(x, z)) return [x, z];
    }
    return [cx, cz];
  }

  function spawnUnit(side, kind, x, z, h = 0) {
    const isAir = kind === "air";
    const y = isAir ? rnd(78, 118) : Math.max(-0.85, groundH(x, z));
    const mesh = kind === "tank" ? buildBattleTank(side) : kind === "btr" ? buildBattleBTR() : kind === "air" ? buildBattleJet(side) : buildTrooper(side);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, h, 0, "YXZ");
    scene.add(mesh);
    const maxHp = kind === "tank" ? 130 : kind === "btr" ? 85 : kind === "air" ? 90 : 36;
    const u = {
      side, kind, mesh, x, y, z, h, pitch: 0, roll: 0, vy: 0,
      hp: maxHp, maxHp, dead: false, crashing: false, deadT: 0,
      speed: kind === "air" ? 56 : kind === "tank" ? 8.5 : kind === "btr" ? 11.5 : 4.4,
      tYaw: 0, fireCd: rnd(0.8, 2.2), phase: rnd(0, 6.28),
      orbitAng: rnd(0, 6.28), orbitR: rnd(145, 215),
      reward: kind === "air" ? 600 : kind === "tank" ? 400 : kind === "btr" ? 300 : 120
    };
    (side === "ally" ? B.allies : B.enemies).push(u);
    return u;
  }

  function spawnAlliedReinforcements(manual = false) {
    if (!B.active) return;
    const aliveA = B.allies.filter((u) => !u.dead);
    if (manual && aliveA.length >= 16) { toast("🟢 DILLY ARMY ALREADY AT FULL STRENGTH!", "gold"); return; }
    const cx = B.zone.x, cz = B.zone.z - 55;
    if (aliveA.filter((u) => u.kind === "tank").length < 3) {
      const [tx, tz] = findOpenSpot(cx, cz, 75, 22);
      spawnUnit("ally", "tank", tx, tz, 0);
    }
    const needTroops = Math.max(0, 6 - aliveA.filter((u) => u.kind === "troop").length);
    for (let i = 0; i < Math.min(4, needTroops || (manual ? 3 : 0)); i++) {
      const [sx, sz] = findOpenSpot(cx, cz + 14, 70, 24);
      spawnUnit("ally", "troop", sx, sz, 0);
    }
    if (aliveA.filter((u) => u.kind === "air").length < 2) {
      spawnUnit("ally", "air", cx - 160, cz + 120, Math.PI / 2);
    }
    if (manual) {
      toast("🪂 DILLY ARMY REINFORCEMENTS DEPLOYED!", "gold");
      if (C.AU && C.AU.ctx) tone(440, C.AU.ctx.currentTime, 0.25, 0.14, "triangle", C.AU.sfx);
    }
  }

  function spawnWave(waveNum) {
    B.wave = waveNum;
    B.waveClearCd = 0;
    // Clear dead meshes from prior wave
    for (const arr of [B.allies, B.enemies]) {
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].dead) { scene.remove(arr[i].mesh); arr.splice(i, 1); }
      }
    }
    const cx = B.zone.x, cz = B.zone.z;
    const isBeach = B.zone.name === "PEPINO BEACH";
    // Ensure strong Dilly Army allied force holding the beachfront boulevard / northern line!
    const needAllyTanks = Math.max(0, 2 + Math.min(2, Math.floor(waveNum / 2)) - B.allies.filter((u) => !u.dead && u.kind === "tank").length);
    for (let i = 0; i < needAllyTanks; i++) {
      const [tx, tz] = findOpenSpot(cx + (i - 0.5) * 44, cz - (isBeach ? 14 : 52), 20, 6);
      spawnUnit("ally", "tank", tx, tz, 0);
    }
    const needAllyTroops = Math.max(0, 6 - B.allies.filter((u) => !u.dead && u.kind === "troop").length);
    for (let i = 0; i < needAllyTroops; i++) {
      const [sx, sz] = findOpenSpot(cx + (i - 2.5) * 16, cz - (isBeach ? 6 : 36), 14, 6);
      spawnUnit("ally", "troop", sx, sz, 0);
    }
    const needAllyAir = Math.max(0, 2 - B.allies.filter((u) => !u.dead && u.kind === "air").length);
    for (let i = 0; i < needAllyAir; i++) {
      spawnUnit("ally", "air", cx - 180 + i * 320, cz + 40, i ? -Math.PI / 2 : Math.PI / 2);
    }

    // Spawn Enemy Invasion Force storming in across Pepino Beach sand & skies!
    const nTanks = 2 + Math.min(3, waveNum - 1);
    const nBtrs = 1 + Math.min(2, Math.floor(waveNum / 2));
    const nTroops = 6 + Math.min(6, (waveNum - 1) * 2);
    const nJets = 2 + Math.min(2, Math.floor((waveNum - 1) / 2));
    for (let i = 0; i < nTanks; i++) {
      const [tx, tz] = findOpenSpot(cx + (i - (nTanks - 1) / 2) * 46, cz + (isBeach ? 22 : 48), 18, 6);
      spawnUnit("enemy", "tank", tx, tz, Math.PI);
    }
    for (let i = 0; i < nBtrs; i++) {
      const [bx, bz] = findOpenSpot(cx + (i - 0.5) * 62, cz + (isBeach ? 25 : 56), 18, 6);
      spawnUnit("enemy", "btr", bx, bz, Math.PI);
    }
    for (let i = 0; i < nTroops; i++) {
      const [sx, sz] = findOpenSpot(cx + (i - nTroops / 2) * 14, cz + (isBeach ? 14 : 34), 16, 6);
      spawnUnit("enemy", "troop", sx, sz, Math.PI);
    }
    for (let i = 0; i < nJets; i++) {
      spawnUnit("enemy", "air", cx + 190 - i * 340, cz + 140, Math.PI);
    }

    toast(`⚔️ INVASION WAVE ${waveNum} — DILLY ARMY VS. ENEMY FORCES AT ${B.zone.name}!`, "red");
    if (splash) splash(`INVASION WAVE ${waveNum}`, `DILLY ARMY VS. ENEMY INVADERS · ${B.zone.name}`, "DEFEND LOS PEPINOS — FIGHT ON FOOT, IN TANKS OR F-14 TOMCAT!", 2.8);
    if (C.AU && C.AU.ctx) {
      const t = C.AU.ctx.currentTime;
      tone(290, t, 0.35, 0.16, "sawtooth", C.AU.sfx);
      tone(410, t + 0.35, 0.45, 0.16, "sawtooth", C.AU.sfx);
    }
    updateHudDom();
  }

  function clearBattleEntities() {
    for (const u of B.allies.concat(B.enemies)) scene.remove(u.mesh);
    for (const s of B.shots) scene.remove(s.mesh);
    for (const t of B.turrets) scene.remove(t.mesh);
    B.allies.length = 0; B.enemies.length = 0; B.shots.length = 0; B.turrets.length = 0;
    window.__dgmBattleBlips = [];
  }

  function startBattle(zoneChoice) {
    clearBattleEntities();
    B.active = true;
    B.kills = 0;
    B.allyKills = 0;
    // Choose closest major battleground so the action starts right around the player!
    const px = EXP.veh ? EXP.veh.x : (D.onFoot ? D.x : P.x);
    const pz = EXP.veh ? EXP.veh.z : (D.onFoot ? D.z : P.z);
    if (zoneChoice === "airbase" || (!zoneChoice && px > 650 && pz < -450)) {
      B.zone = { x: 1280, z: -870, name: "GHERKIN FIELD" };
    } else {
      B.zone = { x: -40, z: 356, name: "PEPINO BEACH" };
    }
    spawnWave(1);
  }

  function stopBattle() {
    if (!B.active) return;
    B.active = false;
    clearBattleEntities();
    updateHudDom();
    toast("🏳️ INVASION BATTLE MODE ENDED", "gold");
  }

  // -------------------------------------------------------------------
  // DAMAGE, EXPLOSIONS & TRACER COMBAT PROJECTILES
  // -------------------------------------------------------------------
  const shotGeo = new THREE.BoxGeometry(0.18, 0.18, 2.2);
  const shellGeo = new THREE.BoxGeometry(0.32, 0.32, 3.0);

  function fireShot(from, tx, ty, tz, isShell = false) {
    const sx = from.x, sy = from.y + (from.kind === "air" ? -0.8 : from.kind === "troop" ? 1.25 : 2.0), sz = from.z;
    const dx = tx - sx, dy = ty - sy, dz = tz - sz;
    const L = Math.hypot(dx, dy, dz) || 1;
    const spread = isShell ? 0.045 : 0.065;
    const vx = (dx / L + rnd(-spread, spread)) * (isShell ? 145 : 190);
    const vy = (dy / L + rnd(-spread * 0.5, spread * 0.5)) * (isShell ? 145 : 190);
    const vz = (dz / L + rnd(-spread, spread)) * (isShell ? 145 : 190);
    const mat = from.side === "ally" ? (isShell ? glowGold : glowGreen) : glowRed;
    const m = new THREE.Mesh(isShell ? shellGeo : shotGeo, mat);
    m.position.set(sx, sy, sz);
    m.lookAt(sx + vx, sy + vy, sz + vz);
    scene.add(m);
    B.shots.push({
      side: from.side, isShell, mesh: m, x: sx, y: sy, z: sz, vx, vy, vz,
      dmg: isShell ? 38 : 9, life: 2.2
    });
    dynGlow.add(sx, sy, sz, from.side === "ally" ? 0.35 : 1.0, from.side === "ally" ? 1.0 : 0.32, 0.2, isShell ? 5.5 : 2.6, 0.95);
  }

  function damageUnit(u, dmg, byPlayer = false) {
    if (u.dead) return;
    u.hp -= dmg;
    emitSparks(u.x, u.y + 1.2, u.z, u.kind === "troop" ? 4 : 10);
    if (u.hp > 0) return;
    if (u.kind === "air" && !u.crashing) {
      u.crashing = true; u.vy = -10; u.deadT = 0;
      if (u.side === "enemy" && byPlayer) { B.kills++; addCash(u.reward, "INVADER JET DOWN"); toast(`✈️ ENEMY JET SHOT DOWN! +$${u.reward}`, "gold"); }
      if (window.DGM_MIL) window.DGM_MIL.boom(u.x, u.y, u.z, 1.05);
      else sfxBoom(0.8);
      return;
    }
    u.dead = true; u.deadT = 0;
    if (u.kind === "tank" && u.mesh.userData && u.mesh.userData.turret) {
      // Classic turret toss explosion on tank kill!
      const tur = u.mesh.userData.turret;
      u.mesh.updateMatrixWorld(true);
      const wp = V3(); tur.getWorldPosition(wp);
      tur.parent.remove(tur); tur.position.copy(wp); scene.add(tur);
      B.turrets.push({ mesh: tur, x: wp.x, y: wp.y, z: wp.z, vx: rnd(-4, 4), vy: rnd(17, 25), vz: rnd(-4, 4), t: 0 });
    }
    if (u.kind !== "troop") {
      if (window.DGM_MIL) window.DGM_MIL.boom(u.x, u.y + 1.2, u.z, 1.1);
      else { sfxBoom(0.85); emitSmoke(u.x, u.y + 1.4, u.z, 0.8, 3.0, 0.8, 0.9); }
    } else {
      u.mesh.rotation.x = Math.PI / 2;
      u.mesh.position.y = u.y + 0.25;
      if (u.mesh.userData.badge) u.mesh.userData.badge.visible = false;
    }
    if (u.side === "enemy") {
      if (byPlayer) {
        B.kills++;
        addCash(u.reward, "INVADER DESTROYED");
        if (u.kind !== "troop") toast(`💥 ENEMY ${u.kind.toUpperCase()} DESTROYED! +$${u.reward}`, "gold");
      } else {
        B.allyKills++;
      }
    }
    updateHudDom();
  }

  // Hooks called directly by dgm-military.js weapons & radar lock-on!
  window.__dgmBattleTargets = () => B.active ? B.enemies.filter((e) => !e.dead && !e.crashing && e.kind !== "troop") : [];
  window.__dgmBattleHitPoint = (x, y, z, rTank, rJet, dmg) => {
    if (!B.active) return false;
    for (const e of B.enemies) {
      if (e.dead) continue;
      if (e.kind === "air") {
        if (Math.hypot(e.x - x, e.y - y, e.z - z) < rJet + 2) { damageUnit(e, dmg, true); return true; }
      } else {
        const r = e.kind === "troop" ? 2.2 : rTank;
        if (Math.hypot(e.x - x, e.z - z) < r && Math.abs((e.y + 1.2) - y) < 3.0) { damageUnit(e, dmg, true); return true; }
      }
    }
    return false;
  };
  window.__dgmBattleHitArea = (x, y, z, radius, dmg) => {
    if (!B.active) return;
    for (const e of B.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, (e.y + 1) - y, e.z - z);
      if (d < radius + (e.kind === "air" ? 6 : 2)) damageUnit(e, dmg * clamp(1 - d / (radius + 6), 0.25, 1), true);
    }
  };

  // -------------------------------------------------------------------
  // MAIN AI BATTLE SIMULATION TICK
  // -------------------------------------------------------------------
  function nearestFoe(u) {
    const list = u.side === "ally" ? B.enemies : B.allies;
    let best = null, bd = Infinity;
    for (const o of list) {
      if (o.dead) continue;
      if (u.kind !== "air" && o.kind === "air") continue;
      const d = Math.hypot(o.x - u.x, o.z - u.z);
      if (d < bd) { bd = d; best = o; }
    }
    // Enemies also consider fighting the player if nearby!
    if (u.side === "enemy" && C.mode === "game") {
      const px = EXP.veh ? EXP.veh.x : (D.onFoot ? D.x : P.x);
      const py = EXP.veh ? EXP.veh.y : (D.onFoot ? D.y : P.y);
      const pz = EXP.veh ? EXP.veh.z : (D.onFoot ? D.z : P.z);
      const pd = Math.hypot(px - u.x, pz - u.z);
      if (pd < bd && (u.kind === "air" || Math.abs(py - u.y) < 18)) return { x: px, y: py, z: pz, isPlayer: true };
    }
    return best;
  }

  function updateBattle(dt) {
    if (!B.active || (C.mode !== "game" && C.mode !== "trailer")) return;
    const allUnits = B.allies.concat(B.enemies);
    const blips = [];

    // Check Dilly on-foot weapon projectiles & vehicle crushing against enemy battle units!
    if (Array.isArray(PROJ)) {
      for (const pr of PROJ) {
        if (!pr || pr.dead) continue;
        for (const e of B.enemies) {
          if (e.dead || e.kind === "air") continue;
          if (Math.hypot(e.x - pr.x, e.z - pr.z) < (e.kind === "troop" ? 2.4 : 4.2) && Math.abs((e.y + 1.1) - pr.y) < 2.8) {
            damageUnit(e, 45, true);
          }
        }
      }
    }
    const pv = EXP.veh;
    if (pv && (pv.id === "monster" || pv.id === "tank") && Math.abs(pv.speed || 0) > 5) {
      for (const e of B.enemies) {
        if (e.dead || e.kind === "air") continue;
        if (Math.hypot(e.x - pv.x, e.z - pv.z) < 4.8 && Math.abs(e.y - pv.y) < 3.0) {
          damageUnit(e, 140, true);
          sfxCrash(14); camState.shake += 0.3;
        }
      }
    }

    for (const u of allUnits) {
      if (u.dead) {
        u.deadT += dt;
        if (u.kind !== "troop" && u.deadT < 8 && Math.random() < dt * 8) emitSmoke(u.x, u.y + 1.4, u.z, 0.5, 1.9, 0.5, 0.25);
        continue;
      }
      blips.push({ x: u.x, z: u.z, side: u.side, kind: u.kind, dead: false });
      if (u.mesh.userData && u.mesh.userData.badge) u.mesh.userData.badge.rotation.y += dt * 2.8;
      u.fireCd -= dt;

      if (u.kind === "air") {
        if (u.crashing) {
          u.vy -= 18 * dt;
          u.x += Math.sin(u.h) * u.speed * dt;
          u.z += Math.cos(u.h) * u.speed * dt;
          u.y += u.vy * dt;
          u.roll += dt * 4.2;
          u.mesh.position.set(u.x, u.y, u.z);
          u.mesh.rotation.set(0.45, u.h, u.roll, "YXZ");
          if (Math.random() < dt * 28) emitSmoke(u.x, u.y, u.z, 0.8, 2.2, 0.6, 0.3);
          if (u.y <= groundH(u.x, u.z) + 1.5) damageUnit(u, 999, false);
          continue;
        }
        u.orbitAng += dt * (u.side === "ally" ? 0.34 : -0.32);
        const tx = B.zone.x + Math.cos(u.orbitAng) * u.orbitR;
        const tz = B.zone.z + Math.sin(u.orbitAng) * u.orbitR;
        const ty = 82 + Math.sin(u.orbitAng * 2 + u.phase) * 18;
        const wantH = Math.atan2(tx - u.x, tz - u.z);
        const dh = wrapA(wantH - u.h);
        u.h += clamp(dh, -1.6 * dt, 1.6 * dt);
        u.roll = lerp(u.roll, clamp(-dh * 1.4, -0.75, 0.75), Math.min(1, dt * 5));
        u.x += Math.sin(u.h) * u.speed * dt;
        u.z += Math.cos(u.h) * u.speed * dt;
        u.y = lerp(u.y, ty, Math.min(1, dt * 1.4));
        u.mesh.position.set(u.x, u.y, u.z);
        u.mesh.rotation.set(0, u.h, u.roll, "YXZ");
        // Contrails + dogfight / air-to-ground fire!
        if (Math.random() < dt * 14) spawnQ(0, u.x - Math.sin(u.h) * 6, u.y, u.z - Math.cos(u.h) * 6, 0, 0, 0, 1.1, 0.55, 0.92, 0.95, 1, 0, 0);
        if (u.fireCd <= 0) {
          const foe = nearestFoe(u);
          if (foe && Math.hypot(foe.x - u.x, foe.z - u.z) < 340) {
            fireShot(u, foe.x, (foe.y || 0) + 1.2, foe.z, true);
            u.fireCd = rnd(1.5, 2.8);
          } else u.fireCd = 0.8;
        }
        continue;
      }

      // Ground combat AI (Tanks, BTRs, Troopers!)
      const foe = nearestFoe(u);
      const standOff = u.kind === "tank" ? 54 : u.kind === "btr" ? 42 : 28;
      if (foe) {
        const dx = foe.x - u.x, dz = foe.z - u.z, d = Math.hypot(dx, dz) || 1;
        const wantH = Math.atan2(dx, dz);
        if (d > standOff) {
          u.h += wrapA(wantH - u.h) * Math.min(1, dt * (u.kind === "troop" ? 6 : 2.5));
          const nx = u.x + Math.sin(u.h) * u.speed * dt, nz = u.z + Math.cos(u.h) * u.speed * dt;
          if (!solidAt(nx, nz)) { u.x = nx; u.z = nz; }
          if (u.kind === "troop" && u.mesh.userData.legL) {
            u.phase += dt * 11;
            u.mesh.userData.legL.rotation.x = Math.sin(u.phase) * 0.55;
            u.mesh.userData.legR.rotation.x = -Math.sin(u.phase) * 0.55;
          }
        } else if (u.kind === "troop" && u.mesh.userData.legL) {
          u.h += wrapA(wantH - u.h) * Math.min(1, dt * 8);
          u.mesh.userData.legL.rotation.x = 0; u.mesh.userData.legR.rotation.x = 0;
        }
        if (u.kind === "tank" && u.mesh.userData.turret) {
          u.tYaw += wrapA((wantH - u.h) - u.tYaw) * Math.min(1, dt * 3.8);
          u.mesh.userData.turret.rotation.y = u.tYaw;
        }
        if (u.fireCd <= 0 && d < 165) {
          fireShot(u, foe.x, (foe.y || 0) + 1.1, foe.z, u.kind === "tank");
          if (u.kind === "tank") {
            u.fireCd = rnd(2.2, 3.6);
            if (Math.hypot(D.x - u.x, D.z - u.z) < 160 && Math.random() < 0.45) sfxGun();
          } else {
            u.fireCd = rnd(0.55, 1.35);
          }
        }
      }
      u.y = Math.max(-0.85, groundH(u.x, u.z, u.y + 1));
      u.mesh.position.set(u.x, u.y, u.z);
      u.mesh.rotation.set(0, u.h, 0, "YXZ");
    }

    // Step flying battle tracer bolts & cannon shells!
    for (let i = B.shots.length - 1; i >= 0; i--) {
      const s = B.shots[i];
      s.life -= dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.mesh.position.set(s.x, s.y, s.z);
      let hit = s.life <= 0 || s.y <= groundH(s.x, s.z);
      if (!hit) {
        const tgts = s.side === "ally" ? B.enemies : B.allies;
        for (const t of tgts) {
          if (t.dead) continue;
          const r = t.kind === "air" ? 6.5 : t.kind === "troop" ? 1.8 : 3.6;
          if (Math.hypot(t.x - s.x, (t.y + (t.kind === "air" ? 0 : 1.1)) - s.y, t.z - s.z) < r) {
            damageUnit(t, s.dmg, false);
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        if (s.isShell && s.life > 0) {
          emitSparks(s.x, s.y + 0.4, s.z, 10);
          emitSmoke(s.x, s.y + 0.6, s.z, 0.5, 1.8, 0.5, 0.55);
        }
        scene.remove(s.mesh);
        B.shots.splice(i, 1);
      }
    }

    // Tossed turrets physics!
    for (let i = B.turrets.length - 1; i >= 0; i--) {
      const t = B.turrets[i];
      t.t += dt;
      t.vy -= 22 * dt;
      t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt;
      const gy = groundH(t.x, t.z);
      if (t.y < gy + 0.5) { t.y = gy + 0.5; t.vx *= 0.6; t.vz *= 0.6; t.vy = Math.abs(t.vy) * 0.25; }
      t.mesh.position.set(t.x, t.y, t.z);
      t.mesh.rotation.x += dt * 4.5; t.mesh.rotation.z += dt * 3.2;
      if (t.t > 12) { scene.remove(t.mesh); B.turrets.splice(i, 1); }
    }

    window.__dgmBattleBlips = blips;

    // Auto-reinforce Dilly Army if allies drop low, and escalate waves when all enemies fall!
    const aliveA = B.allies.filter((u) => !u.dead).length;
    const aliveE = B.enemies.filter((u) => !u.dead).length;
    if (aliveA <= 2 && aliveE > 0) spawnAlliedReinforcements(false);
    if (aliveE === 0) {
      if (B.waveClearCd <= 0) {
        B.waveClearCd = 4.2;
        addCash(1000, `INVASION WAVE ${B.wave} CLEARED`);
        toast(`🏆 WAVE ${B.wave} CLEARED! +$1,000 · NEXT ENEMY WAVE INCOMING!`, "gold");
      } else {
        B.waveClearCd -= dt;
        if (B.waveClearCd <= 0) spawnWave(B.wave + 1);
      }
    }
    updateHudDom();
  }

  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    updateBattle(dt);
  };

  window.DGM_BATTLE = {
    start: (zone) => startBattle(zone),
    stop: () => stopBattle(),
    reinforce: () => spawnAlliedReinforcements(true),
    damageEnemy(idx = 0, dmg = 999) { const e = B.enemies[idx]; if (e) damageUnit(e, dmg, true); },
    get state() {
      return {
        active: B.active,
        wave: B.wave,
        zone: B.zone,
        kills: B.kills,
        allyKills: B.allyKills,
        alliesAlive: B.allies.filter((u) => !u.dead).length,
        enemiesAlive: B.enemies.filter((u) => !u.dead).length,
        shots: B.shots.length,
        blips: window.__dgmBattleBlips.length
      };
    }
  };
  console.info("[dgm-battle] Invasion Battle Mode (Dilly Army vs. Enemy Forces) ready!");
}

if (window.DGM_CORE) initBattleMode();
else window.addEventListener("dgm-core-ready", initBattleMode, { once: true });
