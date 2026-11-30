// =====================================================================
// DILLY GONE MAD — "TOP DILL: OPERATION PISS NUKE" STORYLINE & TRAILER
//  - Top Gun: Maverick parody storyline to destroy the Tomato People's
//    "Piss Nuke Plant" deep inside Coffin Canyon Volcanic Crater!
//  - Permanent 3D Landmark: Tomato Piss Nuke Plant (glowing neon-yellow
//    cooling towers, bubbling urine lagoons, billboards, armored reactor
//    exhaust vent, sculpted canyon walls & 6 crimson Tomato-SAM sites!)
//  - Air Defense: Live homing SA-3 "Tomato-SAM" batteries (stay under
//    55m AGL in Coffin Canyon or pop [X] Flares to spoof incoming SAMs!)
//  - Comedy Bosses: "FAITH-GENERATION FIGHTERS" (Su-57 "Amen-Felon" with
//    giant glowing golden halos, stained-glass canopies, "FAITH-GEN ·
//    100% PRAYERS" banners & impossible mid-air "Prayer Cobra Flips"!)
//  - Dedicated Standalone 34-Second In-Engine 3D Storyline Trailer!
// =====================================================================

function initPissNukeStory() {
  const C = window.DGM_CORE;
  if (!C || window.__dgmStoryReady) return;
  window.__dgmStoryReady = true;

  const {
    THREE, scene, camera, EXP, D, P, PROJ, camState, AU,
    groundH, terrainRaw, toast, splash, subtitle, addCash, spawnQ, emitSmoke, emitSparks,
    dynGlow, sfxBoom, sfxGun, noiseHit, tone, audioInit,
    boardVehicle, toggleMenu, startGame, showTitle, worldLoad,
    MX, G, merge, MAP_POIS, WMAP, WMAPCV, setWaypoint, clamp, lerp, wrapA
  } = C;

  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // -------------------------------------------------------------------
  // 1. PERMANENT 3D LANDMARK: TOMATO PEOPLE'S PISS NUKE PLANT & CANYON
  //    Nestled in NW volcanic crater bowl at x = -1240, z = -1480, y = 24
  // -------------------------------------------------------------------
  const PLANT = { x: -1240, z: -1480, y: 24.0 };
  const VENT = { x: PLANT.x, y: PLANT.y + 13.5, z: PLANT.z };

  // Winding Coffin Canyon low-level approach waypoints (south -> crater!)
  const CANYON_WPS = [
    { x: -1065, y: 34, z: -830, label: "WP-1 · CANYON MOUTH" },
    { x: -1120, y: 40, z: -1010, label: "WP-2 · BRINE NARROWS" },
    { x: -1175, y: 43, z: -1165, label: "WP-3 · KETCHUP BEND" },
    { x: -1238, y: 44, z: -1305, label: "WP-4 · COFFIN STRAIGHT" },
    { x: -1240, y: 66, z: -1405, label: "WP-5 · POP-UP RIDGE!" }
  ];

  // 6 Crimson SA-3 "TOMATO-SAM" Air Defense positions perched on canyon ridges & crater rim!
  const SAM_POS = [
    { x: -1005, z: -935, name: "TOMATO-SAM ALPHA" },
    { x: -1245, z: -1095, name: "TOMATO-SAM BRAVO" },
    { x: -1105, z: -1280, name: "TOMATO-SAM CHARLIE" },
    { x: -1375, z: -1395, name: "TOMATO-SAM DELTA" },
    { x: -1105, z: -1535, name: "TOMATO-SAM ECHO" },
    { x: -1330, z: -1615, name: "TOMATO-SAM FOXTROT" }
  ];

  const plantGroup = new THREE.Group();
  scene.add(plantGroup);

  const unitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.22 });
  const pissGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, toneMapped: false });
  const pissLiquidMat = new THREE.MeshStandardMaterial({
    color: 0xeab308, emissive: 0xca8a04, emissiveIntensity: 0.85, roughness: 0.16, metalness: 0.12
  });
  const samRedGlow = new THREE.MeshBasicMaterial({ color: 0xff2b2b, toneMapped: false });
  const haloGoldMat = new THREE.MeshBasicMaterial({ color: 0xfde047, toneMapped: false });

  function makeSignTex(lines, bg = "#1c0a0a", border = "#facc15", w = 768, h = 256) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // Hazard diagonal stripes along top & bottom edge
    ctx.fillStyle = border;
    for (let x = -40; x < w + 40; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 20, 0); ctx.lineTo(x + 6, 18); ctx.lineTo(x - 14, 18); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, h - 18); ctx.lineTo(x + 20, h - 18); ctx.lineTo(x + 6, h); ctx.lineTo(x - 14, h); ctx.fill();
    }
    ctx.strokeStyle = border; ctx.lineWidth = 8; ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const step = (h - 56) / lines.length;
    lines.forEach(([txt, col, sz], i) => {
      ctx.fillStyle = col; ctx.font = `900 ${sz}px 'Barlow Condensed', Impact, sans-serif`;
      ctx.fillText(txt, w / 2, 34 + step * (i + 0.5), w - 56);
    });
    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  // Build the permanent Tomato Piss Nuke Plant + Dramatic Stratified Canyon Cliffs!
  let ventHatch = null, ventCoreGlow = null, ventBeacon = null;
  const coolingTops = [];
  const plantRuins = new THREE.Group();
  plantRuins.visible = false;
  scene.add(plantRuins);

  {
    const px = PLANT.x, py = PLANT.y, pz = PLANT.z;
    const parts = [];
    const pb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => parts.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0) => parts.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r), col]);
    const ps = (x, y, z, rx, ry, rz, col) => parts.push([G.sph, MX(x, y, z, 0, 0, 0, rx, ry, rz), col]);

    // Reinforced dark concrete crater foundation slab + yellow/red perimeter walls
    pb(px, py - 0.6, pz, 178, 2.2, 168, 0x4b4e54);
    pb(px, py + 0.55, pz, 174, 0.25, 164, 0x353942);
    for (const s of [-1, 1]) {
      pb(px, py + 2.8, pz + s * 81, 174, 4.6, 2.4, 0x991b1b);
      pb(px + s * 86, py + 2.8, pz, 2.4, 4.6, 164, 0x991b1b);
    }

    // 2 COLOSSAL HYPERBOLIC NUCLEAR COOLING TOWERS (Tomato Red & Hazard Yellow!)
    const towerCoords = [[px - 52, pz - 32], [px + 54, pz - 28]];
    for (const [tx, tz] of towerCoords) {
      const rings = [
        [0, 20.5, 12, 0x52525b],
        [12, 16.5, 14, 0xb91c1c],
        [26, 13.8, 13, 0xeab308],
        [39, 14.5, 13, 0xb91c1c],
        [50, 16.4, 8, 0x3f3f46]
      ];
      for (const [ry, r, h, col] of rings) {
        pc(tx, py + ry + h * 0.5, tz, r, h, col);
      }
      // Glowing radioactive neon-yellow urine vapor mouth at top of each cooling tower!
      const mouth = new THREE.Mesh(new THREE.CylinderGeometry(14.8, 13.8, 1.4, 18), pissLiquidMat);
      mouth.position.set(tx, py + 57.5, tz);
      plantGroup.add(mouth);
      coolingTops.push(V3(tx, py + 58.5, tz));
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), samRedGlow);
        b.position.set(tx + Math.cos(a) * 16.2, py + 58.5, tz + Math.sin(a) * 16.2);
        plantGroup.add(b);
      }
    }

    // CENTRAL ARMORED REACTOR BUNKER & 3-METER THERMAL PISS EXHAUST VENT (The Maverick Target!)
    pb(px, py + 5.8, pz, 44, 11.6, 44, 0x525d6b);
    pb(px, py + 11.9, pz, 34, 1.4, 34, 0xb91c1c);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pb(px + sx * 22, py + 5.2, pz + sz * 22, 8.5, 10.4, 8.5, 0x3f4754);
      pb(px + sx * 19, py + 12.2, pz + sz * 19, 3.2, 2.2, 3.2, 0xfacc15);
    }
    pc(px, py + 13.2, pz, 8.2, 3.8, 0x27272a);
    pc(px, py + 15.2, pz, 8.6, 0.7, 0xfacc15);

    ventCoreGlow = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 2.2, 18), pissGlowMat);
    ventCoreGlow.position.set(px, py + 14.3, pz);
    plantGroup.add(ventCoreGlow);
    ventHatch = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.2, 0.85, 12),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5, metalness: 0.45 })
    );
    ventHatch.position.set(px, py + 15.45, pz);
    plantGroup.add(ventHatch);

    ventBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 5.2, 165, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    ventBeacon.position.set(px, py + 95, pz);
    ventBeacon.visible = false;
    scene.add(ventBeacon);

    // 2 BUBBLING GOLDEN-YELLOW "URINE ENRICHMENT" COOLANT LAGOONS + PIPELINES!
    for (const [lx, lz] of [[px - 44, pz + 44], [px + 44, pz + 44]]) {
      pb(lx, py + 1.2, lz, 42, 2.4, 34, 0x3f4754);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(37, 29), pissLiquidMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(lx, py + 2.46, lz);
      plantGroup.add(pool);
      pb((lx + px) / 2, py + 5.8, (lz + pz) / 2, 2.2, 2.2, 34, 0xeab308, lx < px ? -0.78 : 0.78);
    }
    for (const [dx, dz] of [[px - 56, pz + 8], [px + 58, pz + 8]]) {
      ps(dx, py + 7.5, dz, 12, 9.5, 12, 0xdc2626);
      pc(dx, py + 16.5, dz, 2.2, 3.2, 0x22c55e);
    }
    pb(px, py + 4.5, pz + 56, 32, 9, 14, 0x7f1d1d);

    // GIANT ILLUMINATED INDUSTRIAL BILLBOARDS (Crisp, unclipped, positioned cleanly on gantry!)
    const sign1 = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 18),
      new THREE.MeshBasicMaterial({
        map: makeSignTex([
          ["☢️ TOMATO PISS NUKE PLANT", "#fde047", 54],
          ["URANIUM-PEE 235 · ENRICHMENT SECTOR", "#ffffff", 32],
          ["0 DAYS SINCE GOLDEN ACCIDENT", "#f87171", 34]
        ]),
        side: THREE.DoubleSide
      })
    );
    sign1.position.set(px, py + 15.5, pz + 72);
    plantGroup.add(sign1);
    for (const sx of [-22, 22]) pb(px + sx, py + 7.5, pz + 72, 1.4, 15, 1.4, 0x27272a);

    const sign2 = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 16),
      new THREE.MeshBasicMaterial({
        map: makeSignTex([
          ["🍅 TOMATO PEOPLE ONLY", "#fca5a5", 50],
          ["PROTECTED BY FAITH-GEN FIGHTERS", "#fde047", 34]
        ], "#260808", "#ef4444"),
        side: THREE.DoubleSide
      })
    );
    sign2.position.set(px, py + 17, pz - 66);
    sign2.rotation.y = Math.PI;
    plantGroup.add(sign2);

    // Layered Stratified Red-Rock Canyon Mesa Cliffs flanking Coffin Canyon!
    const rockDefs = [
      [-992, -830, 62, 58, 72], [-1152, -860, 58, 56, 72],
      [-1020, -1020, 64, 68, 78], [-1220, -1045, 64, 72, 78],
      [-1088, -1200, 62, 74, 78], [-1298, -1215, 64, 78, 80],
      [-1122, -1355, 62, 80, 74], [-1362, -1345, 66, 84, 76],
      [-1425, -1485, 74, 92, 108], [-1055, -1495, 74, 90, 108],
      [-1240, -1668, 130, 96, 76]
    ];
    const strataCols = [0x8c5b42, 0xa06a4d, 0x7a4e3a, 0x946247];
    for (const [rx, rz, rw, rh, rd] of rockDefs) {
      const gy = terrainRaw(rx, rz);
      const yaw = (rx * 0.013 + rz * 0.007) % 1.2;
      // 4 terraced red-rock mesa strata tiers (authentic Grand Canyon / Maverick rock walls!)
      for (let tier = 0; tier < 4; tier++) {
        const s = 1 - tier * 0.19;
        const th = rh * 0.28;
        pb(rx + (tier % 2 ? 3 : -3), gy + tier * (rh * 0.22) + th * 0.4, rz, rw * s, th, rd * s, strataCols[tier], yaw + tier * 0.14);
      }
    }

    const staticMesh = new THREE.Mesh(merge(parts), unitMat);
    staticMesh.castShadow = true; staticMesh.receiveShadow = true;
    staticMesh.matrixAutoUpdate = false; staticMesh.updateMatrix();
    plantGroup.add(staticMesh);

    const scorch = new THREE.Mesh(
      new THREE.CircleGeometry(36, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x18181b })
    );
    scorch.position.set(px, py + 12.8, pz);
    plantRuins.add(scorch);
    const glowPool = new THREE.Mesh(
      new THREE.CircleGeometry(18, 20).rotateX(-Math.PI / 2),
      pissGlowMat
    );
    glowPool.position.set(px, py + 13.0, pz);
    plantRuins.add(glowPool);
  }

  // Register Piss Nuke Plant POI on Big Map & Atlas!
  if (Array.isArray(MAP_POIS) && !MAP_POIS.some((p) => p[1] === "Tomato Piss Nuke Plant")) {
    MAP_POIS.push(["☢️", "Tomato Piss Nuke Plant", PLANT.x, PLANT.z, "#facc15"]);
  }
  if (WMAPCV && WMAP) {
    const ctx = WMAPCV.getContext("2d");
    const wx = (x) => (x - WMAP.x0) / WMAP.S * WMAPCV.width;
    const wz = (z) => (z - WMAP.z0) / WMAP.S * WMAPCV.height;
    ctx.save();
    ctx.fillStyle = "rgba(234,179,8,0.34)";
    ctx.beginPath(); ctx.arc(wx(PLANT.x), wz(PLANT.z), 16, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.restore();
  }

  // -------------------------------------------------------------------
  // 2. 6 PERCHED CRIMSON "TOMATO-SAM" AIR DEFENSE BATTERIES (SA-3)
  // -------------------------------------------------------------------
  const SAMS = [];
  function buildSamBattery(info) {
    const root = new THREE.Group();
    const gy = terrainRaw(info.x, info.z);
    root.position.set(info.x, gy, info.z);
    // Concrete pad + crimson armored turret pedestal
    const base = new THREE.Mesh(merge([
      [G.cyl, MX(0, 0.7, 0, 0, 0, 0, 7.2, 1.4, 7.2), 0x3f3f46],
      [G.box, MX(0, 2.3, 0, 0, 0, 0, 5.2, 2.2, 5.2), 0x991b1b],
      [G.box, MX(0, 3.6, 0, 0, 0, 0, 5.4, 0.35, 5.4), 0xfacc15]
    ]), unitMat);
    base.castShadow = true; base.receiveShadow = true;
    root.add(base);

    // Rotating quad-tube SA-3 launcher rack!
    const launcher = new THREE.Group();
    launcher.position.set(0, 4.1, 0);
    const lp = [];
    for (const sx of [-1.2, 1.2]) for (const sy of [0.3, 1.35]) {
      lp.push([G.cyl, MX(sx, sy + 0.6, 0, 0.68, 0, 0, 0.42, 6.2, 0.42), 0xf1f5f9]);
      lp.push([G.cone, MX(sx, sy + 3.0, 2.05, 0.68, 0, 0, 0.45, 1.4, 0.45), 0xdc2626]);
    }
    launcher.add(new THREE.Mesh(merge(lp), unitMat));
    root.add(launcher);

    // Spinning crimson radar dish beside launcher
    const radar = new THREE.Group();
    radar.position.set(4.5, 4.2, 0);
    radar.add(new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.6, 0.35), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4, metalness: 0.5 })));
    root.add(radar);

    // Glowing red radar lock beacon
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 6), samRedGlow);
    beacon.position.set(0, 7.8, 0);
    root.add(beacon);

    scene.add(root);
    return {
      x: info.x, y: gy + 3.0, z: info.z, name: info.name,
      mesh: root, launcher, radar, beacon,
      hp: 80, dead: false, fireCd: rnd(1.5, 3.5),
      lockLabel: `[SAM] ${info.name}`, lockCol: "#ff3b3b"
    };
  }
  for (const sp of SAM_POS) SAMS.push(buildSamBattery(sp));

  // -------------------------------------------------------------------
  // 3. "FAITH-GENERATION FIGHTERS" (Su-57 "AMEN-FELON" — COMEDY BOSSES!)
  //    Sleek crimson stealth Su-57 + GIANT GLOWING GOLDEN HALO RING +
  //    stained-glass cathedral canopy + floating "FAITH-GEN · 100% PRAYERS"
  //    banner + impossible mid-air "PRAYER COBRA FLIP" maneuver!!
  // -------------------------------------------------------------------
  function buildFaithGenFighter(callsign, tagline) {
    const root = new THREE.Group();
    const af = new THREE.Group();
    root.add(af);

    const p = [
      // Wide blended Su-57 stealth lifting fuselage (dark crimson-charcoal)
      [G.box, MX(0, 0, 0, 0, 0, 0, 3.4, 0.92, 13.8), 0x450a0a],
      [G.cone, MX(0, 0.02, 9.2, Math.PI / 2, 0, 0, 1.35, 5.2, 0.85), 0x7f1d1d], // chined stealth nose
      // Twin under-fuselage stealth engine nacelles + gold trim
      [G.box, MX(-1.35, -0.35, -2.0, 0, 0, 0, 1.15, 0.95, 9.2), 0x2b0a0a],
      [G.box, MX(1.35, -0.35, -2.0, 0, 0, 0, 1.15, 0.95, 9.2), 0x2b0a0a],
      [G.cyl, MX(-1.35, -0.35, -7.0, Math.PI / 2, 0, 0, 0.56, 1.4, 0.56), 0x1f2937],
      [G.cyl, MX(1.35, -0.35, -7.0, Math.PI / 2, 0, 0, 0.56, 1.4, 0.56), 0x1f2937],
      // Broad trapezoidal Su-57 stealth main wings + gold leading edges!
      [G.box, MX(-4.8, 0.0, -0.8, 0, -0.38, 0, 7.6, 0.22, 4.6), 0x7f1d1d],
      [G.box, MX(4.8, 0.0, -0.8, 0, 0.38, 0, 7.6, 0.22, 4.6), 0x7f1d1d],
      [G.box, MX(-5.4, 0.14, -0.3, 0, -0.38, 0, 6.2, 0.08, 0.75), 0xfacc15], // gold faith stripe
      [G.box, MX(5.4, 0.14, -0.3, 0, 0.38, 0, 6.2, 0.08, 0.75), 0xfacc15],
      // Horizontal stealth stabilators
      [G.box, MX(-3.2, -0.05, -6.2, 0, -0.42, 0, 3.4, 0.16, 2.2), 0x450a0a],
      [G.box, MX(3.2, -0.05, -6.2, 0, 0.42, 0, 3.4, 0.16, 2.2), 0x450a0a],
      // Twin outward-canted Su-57 V-tails in Tomato Crimson & Gold!
      [G.box, MX(-2.2, 1.55, -5.8, -0.28, 0, 0.34, 0.18, 2.9, 2.6), 0x991b1b],
      [G.box, MX(2.2, 1.55, -5.8, -0.28, 0, -0.34, 0.18, 2.9, 2.6), 0x991b1b],
      [G.box, MX(-2.55, 2.65, -6.2, -0.28, 0, 0.34, 0.22, 0.55, 2.1), 0xfacc15],
      [G.box, MX(2.55, 2.65, -6.2, -0.28, 0, -0.34, 0.22, 0.55, 2.1), 0xfacc15]
    ];
    const body = new THREE.Mesh(merge(p), unitMat);
    body.castShadow = true;
    af.add(body);

    // Luminous Stained-Glass Cathedral Canopy!
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 })
    );
    canopy.scale.set(0.95, 0.92, 3.4);
    canopy.position.set(0, 0.42, 4.2);
    af.add(canopy);

    // Twin Divine Golden Thrust-Vectoring Afterburner Plumes!
    const burners = [];
    for (const sx of [-1.35, 1.35]) {
      const b = new THREE.Mesh(
        new THREE.ConeGeometry(0.55, 5.2, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      b.rotation.x = -Math.PI / 2;
      b.position.set(sx, -0.35, -10.2);
      af.add(b);
      burners.push(b);
    }

    // GIANT FLOATING GLOWING GOLDEN HALO RING ABOVE THE STEALTH FUSELAGE!! (Unmistakably FAITH-GEN!)
    const halo = new THREE.Group();
    halo.position.set(0, 4.6, 0.6);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.28, 10, 28), haloGoldMat);
    haloRing.rotation.x = Math.PI / 2;
    halo.add(haloRing);
    const haloGlow = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 3.6, 24),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    haloGlow.rotation.x = -Math.PI / 2;
    halo.add(haloGlow);
    af.add(halo);

    // Giant hilarious floating 3D sky-tag sprite right above the halo so nobody misses the joke!
    const tagTex = makeSignTex([
      [`✝️ FAITH-GEN FIGHTER · ${callsign}`, "#fde047", 48],
      [tagline, "#ffffff", 34]
    ], "rgba(69,10,10,0.9)", "#facc15", 768, 168);
    const tagSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthTest: false }));
    tagSprite.scale.set(17.5, 3.85, 1);
    tagSprite.position.set(0, 8.2, 0);
    root.add(tagSprite);

    root.userData = { af, halo, burners, tagSprite };
    return root;
  }

  // Holographic Canyon Run Waypoint Rings (visible in Story Act 2!)
  const wpRings = CANYON_WPS.map((wp, i) => {
    const g = new THREE.Group();
    g.position.set(wp.x, wp.y, wp.z);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(22, 1.0, 10, 28),
      new THREE.MeshBasicMaterial({ color: i === CANYON_WPS.length - 1 ? 0xfacc15 : 0x38bdf8, transparent: true, opacity: 0.72, toneMapped: false })
    );
    g.add(ring);
    g.visible = false;
    scene.add(g);
    return g;
  });

  // -------------------------------------------------------------------
  // 4. STORYLINE STATE, BRIEFING MODAL, WAR HUD & CINEMA TRAILER OVERLAY
  // -------------------------------------------------------------------
  const S = {
    active: false,
    act: 0, // 1=Launch, 2=Canyon Run, 3=Destroy Plant, 4=Faith-Gen Ambush, 5=Return to Carrier
    timer: 135,
    wpIdx: 0,
    reactorHp: 2, // 2 "Miracle" hits (Hit 1 = Crack Hatch, Hit 2 = Vaporize Piss Nuke Core!)
    reactorHitCd: 0,
    plantDestroyed: false,
    samsDestroyed: 0,
    faithKilled: 0,
    aboveRadarT: 0,
    samWarnCd: 0,
    radioT: 0,
    faithJets: [],
    samsFired: [],
    mushrooms: []
  };
  window.__dgmStoryBlips = [];

  // Pre-Mission Top Gun: Maverick Tactical Briefing Modal
  const briefModal = document.createElement("div");
  briefModal.id = "dgm-story-brief";
  briefModal.style.cssText = `
    position:fixed; inset:0; z-index:210; display:none; align-items:center; justify-content:center;
    background:rgba(4,8,15,0.82); backdrop-filter:blur(8px); padding:18px;
  `;
  briefModal.innerHTML = `
    <div style="max-width:680px;width:100%;background:linear-gradient(160deg,#111827,#0b0f19);border:2px solid #facc15;border-radius:16px;padding:22px 26px;color:#f8fafc;box-shadow:0 24px 70px rgba(0,0,0,0.75);font-family:'Barlow Condensed',system-ui,sans-serif;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="background:#991b1b;color:#fde047;padding:3px 10px;border-radius:6px;font:800 12px inherit;letter-spacing:1.5px;">TOP SECRET · TOP DILL BRIEFING</span>
        <button id="dgm-sb-close" style="cursor:pointer;background:transparent;border:1px solid #475569;color:#cbd5e1;border-radius:8px;padding:3px 10px;font:700 13px inherit;">✕ Close</button>
      </div>
      <h2 style="margin:4px 0 6px;font-size:32px;letter-spacing:1px;color:#fde047;">☢️ OPERATION: PISS NUKE</h2>
      <p style="margin:0 0 12px;font-size:16px;line-height:1.4;color:#e2e8f0;font-family:system-ui,sans-serif;">
        The <b>Tomato People</b> built an underground <b>Piss Nuke Plant</b> inside Coffin Canyon. Their ridge is bristling with <b>Tomato-SAM Air Defense</b> — and intel confirms they deployed <b>"FAITH-GENERATION" FIGHTERS</b> (powered 100% by thoughts, prayers &amp; blessed ketchup).
      </p>
      <div style="background:#060a12;border:1px solid #334155;border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:14.5px;line-height:1.55;color:#cbd5e1;">
        <div><b style="color:#38bdf8;">ACT 1 · CATAPULT LAUNCH:</b> Launch your <b>F-14D Tomcat</b> off <b>USS Gherkin CVN-69</b> (<kbd>W</kbd>+<kbd>Shift</kbd>).</div>
        <div><b style="color:#4ade80;">ACT 2 · COFFIN CANYON RUN:</b> Thread 5 canyon rings <b>below 55m AGL</b> so <b>Tomato-SAMs</b> can't lock on! Use <kbd>X</kbd> Flares if a SAM fires.</div>
        <div><b style="color:#facc15;">ACT 3 · TWO MIRACLES:</b> Dive into the crater and put <b>2 hits</b> (<kbd>R</kbd> AIM-54 / <kbd>LMB</kbd> Vulcan) straight into the glowing <b>Piss Reactor Vent</b>!</div>
        <div><b style="color:#f87171;">ACT 4 · FAITH-GEN AMBUSH:</b> Shoot down the two halo'd <b>Su-57 "AMEN-FELON" Faith-Generation Fighters</b> &amp; fly home to USS Gherkin for <b>+$10,000</b>!</div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button id="dgm-sb-play" style="flex:1;min-width:190px;cursor:pointer;background:linear-gradient(90deg,#eab308,#f59e0b);color:#090d16;border:none;border-radius:10px;padding:11px 16px;font:900 17px inherit;letter-spacing:0.8px;">🚀 LAUNCH MISSION (F-14D)</button>
        <button id="dgm-sb-trailer" style="flex:1;min-width:190px;cursor:pointer;background:#991b1b;color:#fde047;border:1.5px solid #facc15;border-radius:10px;padding:11px 16px;font:900 17px inherit;letter-spacing:0.8px;">🎬 WATCH STORY TRAILER</button>
      </div>
    </div>
  `;
  document.body.appendChild(briefModal);

  // Live Top-Center Mission Objective HUD Bar
  const storyHud = document.createElement("div");
  storyHud.id = "dgm-story-hud";
  storyHud.style.cssText = `
    position:fixed; top:56px; left:50%; transform:translateX(-50%); z-index:43;
    display:none; align-items:center; gap:12px; padding:7px 14px; border-radius:14px; white-space:nowrap;
    background:rgba(10,14,22,0.9); border:1.5px solid #facc15; backdrop-filter:blur(8px);
    color:#f8fafc; font:700 12.5px 'Barlow Condensed', system-ui, sans-serif; letter-spacing:0.6px;
    box-shadow:0 8px 28px rgba(0,0,0,0.5); pointer-events:auto;
  `;
  storyHud.innerHTML = `
    <span id="dgm-s-act" style="color:#fde047;font-size:14px;">☢️ ACT 1/5</span>
    <span id="dgm-s-obj" style="color:#e2e8f0;">LAUNCH F-14D FROM USS GHERKIN</span>
    <span id="dgm-s-alt" style="color:#4ade80;">RADAR SAFE</span>
    <span id="dgm-s-tmr" style="color:#38bdf8;">⏱ 02:15</span>
    <button id="dgm-s-trl" style="cursor:pointer;background:#1e3a8a;color:#fde047;border:1px solid #60a5fa;border-radius:8px;padding:3px 9px;font:700 11px inherit;">🎬 Trailer</button>
    <button id="dgm-s-end" style="cursor:pointer;background:#991b1b;color:#fff;border:1px solid #f87171;border-radius:8px;padding:3px 9px;font:700 11px inherit;">✕ Abort</button>
  `;
  document.body.appendChild(storyHud);

  const $sAct = storyHud.querySelector("#dgm-s-act");
  const $sObj = storyHud.querySelector("#dgm-s-obj");
  const $sAlt = storyHud.querySelector("#dgm-s-alt");
  const $sTmr = storyHud.querySelector("#dgm-s-tmr");

  // Standalone Cinema Letterbox Overlay for the Dedicated Storyline Trailer!
  const trlUI = document.createElement("div");
  trlUI.id = "dgm-story-trailer-ui";
  trlUI.style.cssText = `
    position:fixed; inset:0; z-index:220; display:none; pointer-events:none;
    font-family:'Barlow Condensed', Impact, system-ui, sans-serif;
  `;
  trlUI.innerHTML = `
    <div style="position:absolute;top:0;left:0;right:0;height:10.5%;background:#000;display:flex;align-items:center;justify-content:space-between;padding:0 24px;pointer-events:auto;">
      <span style="color:#facc15;font-size:15px;letter-spacing:2.4px;font-weight:800;">☢️ DILLY GONE MAD · STORYLINE TRAILER</span>
      <div style="display:flex;gap:10px;align-items:center;">
        <span id="dgm-st-clock" style="color:#94a3b8;font-size:13px;letter-spacing:1.4px;">00:00 / 00:34</span>
        <button id="dgm-st-play" style="cursor:pointer;background:#eab308;color:#090d16;border:none;border-radius:7px;padding:5px 12px;font:900 13px inherit;letter-spacing:0.8px;">🚀 PLAY MISSION</button>
        <button id="dgm-st-skip" style="cursor:pointer;background:rgba(255,255,255,0.12);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:7px;padding:5px 12px;font:800 13px inherit;">SKIP [ESC]</button>
      </div>
    </div>
    <div id="dgm-st-center" style="position:absolute;top:12.5%;left:50%;transform:translateX(-50%);text-align:center;width:92%;max-width:960px;text-shadow:0 4px 22px rgba(0,0,0,0.98),0 0 12px rgba(0,0,0,0.95);">
      <div id="dgm-st-eyebrow" style="color:#fde047;font-size:16px;letter-spacing:4px;font-weight:800;margin-bottom:3px;"></div>
      <div id="dgm-st-title" style="color:#ffffff;font-size:clamp(28px,4.2vw,48px);letter-spacing:2px;font-weight:900;line-height:1.04;"></div>
      <div id="dgm-st-sub" style="color:#fef08a;font-size:clamp(14px,1.8vw,20px);letter-spacing:1.2px;font-weight:700;margin-top:4px;"></div>
    </div>
    <div id="dgm-st-endcard" style="position:absolute;inset:10.5% 0;display:none;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle,rgba(15,23,42,0.45),rgba(0,0,0,0.78));pointer-events:auto;">
      <div style="color:#f87171;font-size:17px;letter-spacing:5px;font-weight:800;">IN LOS PEPINOS NOW</div>
      <div style="color:#fde047;font-size:clamp(34px,4.8vw,58px);letter-spacing:2.5px;font-weight:900;white-space:nowrap;text-shadow:0 6px 32px rgba(234,179,8,0.55);">TOP DILL: OPERATION PISS NUKE</div>
      <div style="color:#e2e8f0;font-size:19px;letter-spacing:1.4px;margin:6px 0 22px;">CAN YOU SURVIVE THE TOMATO SAMs &amp; FAITH-GENERATION FIGHTERS?</div>
      <div style="display:flex;gap:14px;">
        <button id="dgm-st-end-play" style="cursor:pointer;background:linear-gradient(90deg,#eab308,#f97316);color:#090d16;border:none;border-radius:10px;padding:12px 26px;font:900 19px inherit;letter-spacing:1px;">🚀 PLAY STORYLINE NOW</button>
        <button id="dgm-st-end-replay" style="cursor:pointer;background:#1e293b;color:#fde047;border:1.5px solid #facc15;border-radius:10px;padding:12px 22px;font:800 18px inherit;">↻ REPLAY TRAILER</button>
        <button id="dgm-st-end-exit" style="cursor:pointer;background:rgba(255,255,255,0.1);color:#f8fafc;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:12px 20px;font:800 18px inherit;">✕ EXIT</button>
      </div>
    </div>
    <div style="position:absolute;bottom:0;left:0;right:0;height:10.5%;background:#000;display:flex;align-items:center;justify-content:center;padding:0 28px;">
      <div id="dgm-st-radio" style="color:#f8fafc;font:700 clamp(15px,1.8vw,20px)/1.25 system-ui,sans-serif;text-align:center;"></div>
    </div>
  `;
  document.body.appendChild(trlUI);

  const $stClock = trlUI.querySelector("#dgm-st-clock");
  const $stEye = trlUI.querySelector("#dgm-st-eyebrow");
  const $stTitle = trlUI.querySelector("#dgm-st-title");
  const $stSub = trlUI.querySelector("#dgm-st-sub");
  const $stRadio = trlUI.querySelector("#dgm-st-radio");
  const $stEnd = trlUI.querySelector("#dgm-st-endcard");

  // -------------------------------------------------------------------
  // 5. NUCLEAR PISS MUSHROOM CLOUD & EXPLOSION FX
  // -------------------------------------------------------------------
  function spawnPissMushroom(x, y, z, scale = 1.0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const stemMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92, toneMapped: false });
    const capMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.95, toneMapped: false });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0.92, toneMapped: false });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false });

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(6.5 * scale, 10.5 * scale, 40 * scale, 14), stemMat);
    stem.position.y = 20 * scale;
    g.add(stem);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(26 * scale, 18, 12), capMat);
    cap.scale.set(1.42, 0.72, 1.42);
    cap.position.y = 44 * scale;
    g.add(cap);
    const capTop = new THREE.Mesh(new THREE.SphereGeometry(18 * scale, 16, 10), coreMat);
    capTop.scale.set(1.25, 0.65, 1.25);
    capTop.position.y = 51 * scale;
    g.add(capTop);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(19 * scale, 3.8 * scale, 10, 24), stemMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 24 * scale;
    g.add(collar);
    const shock = new THREE.Mesh(new THREE.RingGeometry(10 * scale, 18 * scale, 32), ringMat);
    shock.rotation.x = -Math.PI / 2;
    shock.position.y = 6 * scale;
    g.add(shock);

    scene.add(g);
    S.mushrooms.push({ g, scale, stem, cap, capTop, collar, shock, stemMat, capMat, coreMat, ringMat, t: 0, maxT: 14.0 });
    if (window.DGM_MIL && window.DGM_MIL.tr) {
      window.DGM_MIL.tr.boom(x, y + 6, z, 2.4);
      window.DGM_MIL.tr.ring(x, y + 8, z, 150 * scale, 0xfef08a, 1.6);
    } else sfxBoom(1.4);
    camState.shake = Math.min(2.2, camState.shake + 1.5);
  }

  // -------------------------------------------------------------------
  // 6. STORYLINE GAMEPLAY LOGIC (5 ACTS + SAMs + FAITH-GEN FIGHTERS)
  // -------------------------------------------------------------------
  function clearDynamicStoryEntities() {
    for (const f of S.faithJets) scene.remove(f.mesh);
    for (const m of S.samsFired) scene.remove(m.mesh);
    for (const mu of S.mushrooms) scene.remove(mu.g);
    S.faithJets.length = 0; S.samsFired.length = 0; S.mushrooms.length = 0;
    for (const r of wpRings) r.visible = false;
    ventBeacon.visible = false;
    window.__dgmStoryBlips = [];
  }

  function resetPlantVisuals() {
    S.reactorHp = 2;
    S.plantDestroyed = false;
    S.samsDestroyed = 0;
    if (ventHatch) { ventHatch.visible = true; ventHatch.rotation.set(0, 0, 0); ventHatch.position.set(PLANT.x, PLANT.y + 15.45, PLANT.z); }
    if (ventCoreGlow) ventCoreGlow.visible = true;
    plantRuins.visible = false;
    for (const sm of SAMS) {
      sm.dead = false; sm.hp = 80; sm.fireCd = rnd(1.5, 3.5);
      sm.mesh.visible = true; sm.beacon.visible = true;
    }
  }

  function spawnFaithGenSquad() {
    for (const f of S.faithJets) scene.remove(f.mesh);
    S.faithJets.length = 0;
    const specs = [
      { callsign: "AMEN-1", tagline: "100% THOUGHTS & PRAYERS", x: PLANT.x - 190, y: 185, z: PLANT.z - 220, h: 0.4 },
      { callsign: "BLESSED-2", tagline: "POWERED BY BLESSED KETCHUP", x: PLANT.x + 210, y: 205, z: PLANT.z - 190, h: -0.4 }
    ];
    for (const sp of specs) {
      const m = buildFaithGenFighter(sp.callsign, sp.tagline);
      m.position.set(sp.x, sp.y, sp.z);
      scene.add(m);
      S.faithJets.push({
        callsign: sp.callsign, tagline: sp.tagline,
        mesh: m, x: sp.x, y: sp.y, z: sp.z, h: sp.h, pitch: 0, roll: 0, vy: 0,
        speed: 82, hp: 110, dead: false, crashing: false, deadT: 0,
        cobraT: 0, cobraCd: sp.callsign === "AMEN-1" ? 3.5 : 8.5,
        fireCd: rnd(3.2, 5.2),
        lockLabel: `[FAITH-GEN] ${sp.callsign} · 100% PRAYERS`,
        lockCol: "#facc15"
      });
    }
    subtitle(`<b>Rooster-Brine:</b> WAIT — intel said they had <b>FIFTH-generation</b> fighters?!`, 4.2);
    setTimeout(() => {
      if (S.active && S.act === 4) {
        subtitle(`<b>Admiral Dill:</b> Negative! Those are <b>FAITH-GENERATION FIGHTERS</b> — powered 100% by <b>Tomato Thoughts, Prayers &amp; Delusion!</b>`, 5.4);
      }
    }, 3600);
    toast(`✝️ AMBUSHED BY 2 FAITH-GENERATION FIGHTERS!`, "red");
    if (splash) splash("FAITH-GENERATION FIGHTERS!", "SU-57 'AMEN-1' & 'BLESSED-2' · POWERED BY PRAYERS", "SHOOT BOTH FAITH-GEN JETS DOWN WITH [R] AIM-54 & [LMB] VULCAN!", 3.2);
    if (AU && AU.ctx) {
      // Hilarious angelic choir triad chord!
      const t = AU.ctx.currentTime;
      for (const freq of [392, 493.88, 587.33, 783.99]) tone(freq, t, 1.4, 0.08, "triangle", AU.sfx);
    }
  }

  function fireSamFrom(sm, tx, ty, tz) {
    const m = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.6, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
    body.rotation.x = Math.PI / 2; m.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.2, 8), samRedGlow);
    nose.rotation.x = Math.PI / 2; nose.position.z = 2.8; m.add(nose);
    const sx = sm.x, sy = sm.y + 3.2, sz = sm.z;
    m.position.set(sx, sy, sz);
    scene.add(m);
    const dx = tx - sx, dy = ty - sy, dz = tz - sz;
    const L = Math.hypot(dx, dy, dz) || 1;
    S.samsFired.push({
      mesh: m, x: sx, y: sy, z: sz,
      vx: dx / L * 125, vy: Math.max(25, dy / L * 125), vz: dz / L * 125,
      spoofed: false, life: 7.5, src: sm.name
    });
    if (AU && AU.ctx) noiseHit(AU.ctx.currentTime, 0.4, 0.25, "bandpass", 1100, AU.sfx);
  }

  function damageReactor(dmg = 60) {
    if (S.plantDestroyed || S.reactorHitCd > 0) return;
    if (dmg < 15) return;
    S.reactorHitCd = 0.25;
    S.reactorHp--;
    if (S.reactorHp > 0) {
      // MIRACLE #1 — Armored hatch blown clean off!
      if (ventHatch) ventHatch.visible = false;
      if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.boom(VENT.x, VENT.y + 2, VENT.z, 1.5);
      else sfxBoom(1.1);
      toast("🎯 MIRACLE #1! ARMORED PISS HATCH CRACKED — HIT IT AGAIN!", "gold");
      subtitle(`<b>Rooster-Brine:</b> MIRACLE NUMBER ONE!! The armored hatch is wide open — put ONE MORE straight down the <b>Piss Shaft!</b>`, 4.4);
      addCash(1500, "REACTOR HATCH BREACHED");
    } else {
      // MIRACLE #2 — COLOSSAL GOLDEN NUCLEAR PISS MUSHROOM CLOUD!
      S.plantDestroyed = true;
      if (ventHatch) ventHatch.visible = false;
      if (ventCoreGlow) ventCoreGlow.visible = false;
      ventBeacon.visible = false;
      plantRuins.visible = true;
      spawnPissMushroom(VENT.x, PLANT.y + 12, VENT.z, 1.35);
      addCash(4000, "TOMATO PISS NUKE PLANT DESTROYED");
      toast("☢️ BULLSEYE!! TOMATO PISS NUKE PLANT VAPORIZED! +$4,000", "gold");
      if (S.active && S.act <= 3) {
        S.act = 4;
        for (const r of wpRings) r.visible = false;
        spawnFaithGenSquad();
      }
      updateStoryHud();
    }
  }

  function damageSam(sm, dmg) {
    if (sm.dead) return;
    sm.hp -= dmg;
    emitSparks(sm.x, sm.y + 2, sm.z, 10);
    if (sm.hp > 0) return;
    sm.dead = true; sm.beacon.visible = false; sm.mesh.visible = false;
    S.samsDestroyed++;
    if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.boom(sm.x, sm.y + 2, sm.z, 1.15);
    else sfxBoom(0.9);
    addCash(350, sm.name + " DESTROYED");
    toast(`💥 ${sm.name} DESTROYED! +$350`, "gold");
  }

  function damageFaithJet(fj, dmg) {
    if (fj.dead || fj.crashing) return;
    fj.hp -= dmg;
    emitSparks(fj.x, fj.y, fj.z, 14);
    if (fj.hp > 0) return;
    fj.crashing = true; fj.vy = -12; fj.deadT = 0;
    S.faithKilled++;
    if (window.DGM_MIL && window.DGM_MIL.tr) {
      window.DGM_MIL.tr.boom(fj.x, fj.y, fj.z, 1.3);
      window.DGM_MIL.tr.pop(fj.x, fj.y + 6, fj.z, `FAITH-GEN DOWN! PRAYERS EXPIRED! +$1,500`, "#fde047");
    }
    addCash(1500, `FAITH-GEN ${fj.callsign} SPLASHED`);
    toast(`✝️💥 ${fj.callsign} SPLASHED! THOUGHTS & PRAYERS EXPIRED! +$1,500`, "gold");
    subtitle(`<b>Dilly:</b> <b>${fj.callsign}</b> SPLASHED! Guess his <b>Thoughts and Prayers</b> just expired!!`, 4.0);
  }

  // Expose live combat & radar hooks to dgm-military.js!
  window.__dgmStoryTargets = () => {
    const out = [];
    if (S.active && !S.plantDestroyed) {
      out.push({
        x: VENT.x, y: VENT.y + 3, z: VENT.z, dead: false, crashing: false, isReactor: true,
        lockLabel: S.reactorHp === 2 ? "[TARGET] PISS REACTOR HATCH (2 HITS)" : "[TARGET] EXPOSED PISS CORE! (FINISH!)",
        lockCol: "#facc15"
      });
    }
    for (const f of S.faithJets) if (!f.dead && !f.crashing) out.push(f);
    if (S.active && S.act >= 2 && S.act <= 4) {
      for (const sm of SAMS) if (!sm.dead) out.push(sm);
    }
    return out;
  };

  window.__dgmStoryHitPoint = (x, y, z, rTank, rJet, dmg) => {
    for (const f of S.faithJets) {
      if (f.dead || f.crashing) continue;
      if (Math.hypot(f.x - x, f.y - y, f.z - z) < rJet + 7) { damageFaithJet(f, dmg); return true; }
    }
    if (!S.plantDestroyed && Math.hypot(VENT.x - x, VENT.z - z) < 22 && Math.abs(VENT.y - y) < 20) {
      damageReactor(dmg);
      return true;
    }
    for (const sm of SAMS) {
      if (sm.dead) continue;
      if (Math.hypot(sm.x - x, sm.z - z) < rTank + 5 && Math.abs(sm.y - y) < 8) { damageSam(sm, dmg); return true; }
    }
    return false;
  };

  window.__dgmStoryHitArea = (x, y, z, radius, dmg) => {
    for (const f of S.faithJets) {
      if (f.dead || f.crashing) continue;
      if (Math.hypot(f.x - x, f.y - y, f.z - z) < radius + 12) damageFaithJet(f, dmg);
    }
    if (!S.plantDestroyed && Math.hypot(VENT.x - x, VENT.z - z) < radius + 24 && Math.abs(VENT.y - y) < radius + 22) {
      damageReactor(dmg);
    }
    for (const sm of SAMS) {
      if (sm.dead) continue;
      if (Math.hypot(sm.x - x, sm.z - z) < radius + 8 && Math.abs(sm.y - y) < radius + 8) damageSam(sm, dmg);
    }
  };

  window.__dgmOnFlares = (v) => {
    let spoofed = 0;
    for (const m of S.samsFired) {
      if (!m.spoofed && Math.hypot(m.x - v.x, m.y - v.y, m.z - v.z) < 420) {
        m.spoofed = true;
        m.vx += rnd(-70, 70); m.vy += rnd(-45, 55); m.vz += rnd(-70, 70);
        spoofed++;
      }
    }
    if (spoofed > 0) toast(`✨ FLARES SPOOFED ${spoofed} TOMATO-SAM${spoofed > 1 ? "S" : ""}!`, "gold");
  };

  function startStoryMission() {
    stopStoryTrailer(false);
    briefModal.style.display = "none";
    if (C.mode !== "game") startGame();
    clearDynamicStoryEntities();
    resetPlantVisuals();

    S.active = true;
    S.act = 1;
    S.timer = 150;
    S.wpIdx = 0;
    S.faithKilled = 0;
    S.aboveRadarT = 0;
    S.samWarnCd = 0;

    // Reset F-14D Tomcat cleanly on USS Gherkin CVN-69 & put Dilly right in the cockpit!
    if (window.DGM_MIL) {
      window.DGM_MIL.reset("f14");
      const f14 = window.DGM_MIL.vehs.f14;
      f14.ammoMsl = 8; f14.ammoGun = 900; f14.flares = 90; f14.hp = 260;
      boardVehicle("f14");
    }
    setWaypoint(CANYON_WPS[0].x, CANYON_WPS[0].z);
    for (const r of wpRings) r.visible = true;
    ventBeacon.visible = true;
    worldLoad();

    if (splash) splash("TOP DILL: OPERATION PISS NUKE", "ACT 1 · STEAM CATAPULT LAUNCH FROM USS GHERKIN CVN-69", "HOLD [W] + [SHIFT] FOR CATAPULT LAUNCH — HEAD NORTH TO COFFIN CANYON!", 3.6);
    subtitle(`<b>Admiral Dill:</b> Dilly, launch your <b>F-14D Tomcat</b> off USS Gherkin! Head NW to <b>Coffin Canyon</b> and vaporize the <b>Tomato People's Piss Nuke Plant!</b>`, 5.5);
    updateStoryHud();
  }

  function stopStoryMission(showMsg = true) {
    if (!S.active) return;
    S.active = false; S.act = 0;
    clearDynamicStoryEntities();
    updateStoryHud();
    if (showMsg) toast("☢️ OPERATION PISS NUKE ABORTED", "gold");
  }

  function updateStoryHud() {
    if (!S.active) { storyHud.style.display = "none"; return; }
    storyHud.style.display = "flex";
    const mins = Math.floor(Math.max(0, S.timer) / 60);
    const secs = Math.floor(Math.max(0, S.timer) % 60);
    $sTmr.textContent = `⏱ ${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

    if (S.act === 1) {
      $sAct.textContent = "☢️ ACT 1/5 · CARRIER LAUNCH";
      $sObj.textContent = "CATAPULT LAUNCH F-14D [W]+[SHIFT] → COFFIN CANYON";
      $sAlt.textContent = "CVN-69 READY"; $sAlt.style.color = "#4ade80";
    } else if (S.act === 2) {
      $sAct.textContent = `☢️ ACT 2/5 · COFFIN CANYON (${S.wpIdx}/${CANYON_WPS.length})`;
      $sObj.textContent = `FLY LOW (<55m AGL) · ${CANYON_WPS[Math.min(S.wpIdx, CANYON_WPS.length - 1)].label}`;
    } else if (S.act === 3) {
      $sAct.textContent = "☢️ ACT 3/5 · MIRACLE DIVE!";
      $sObj.textContent = S.reactorHp === 2 ? "DESTROY PISS REACTOR VENT [R] AIM-54 (2 HITS LEFT)" : "CORE EXPOSED! 1 FINAL HIT TO VAPORIZE PLANT!";
    } else if (S.act === 4) {
      const aliveF = S.faithJets.filter((f) => !f.dead && !f.crashing).length;
      $sAct.textContent = `✝️ ACT 4/5 · FAITH-GEN AMBUSH`;
      $sObj.textContent = `SHOOT DOWN FAITH-GENERATION FIGHTERS (${aliveF} LEFT)`;
    } else if (S.act === 5) {
      $sAct.textContent = "⚓ ACT 5/5 · RTB USS GHERKIN";
      $sObj.textContent = "FLY BACK TO USS GHERKIN CVN-69 FOR VICTORY!";
      $sAlt.textContent = "SKIES CLEAR"; $sAlt.style.color = "#4ade80";
    }
  }

  function updateStoryGameplay(dt) {
    // Animate permanent cooling tower glowing yellow steam & rotating SAM radar dishes!
    for (const sm of SAMS) {
      if (!sm.dead) sm.radar.rotation.y += dt * 2.4;
    }
    if (!S.plantDestroyed && Math.random() < dt * 10) {
      for (const ct of coolingTops) {
        spawnQ(0, ct.x + rnd(-5, 5), ct.y, ct.z + rnd(-5, 5), rnd(-2, 2), rnd(9, 16), rnd(-2, 2), 3.2, 8.5, 0.96, 0.88, 0.24, -1.2, 2.5);
      }
    } else if (S.plantDestroyed && Math.random() < dt * 14) {
      spawnQ(0, PLANT.x + rnd(-18, 18), PLANT.y + 15, PLANT.z + rnd(-18, 18), rnd(-3, 3), rnd(10, 22), rnd(-3, 3), 4.0, 12.0, 0.85, 0.78, 0.16, -0.8, 3.0);
    }

    if (S.reactorHitCd > 0) S.reactorHitCd = Math.max(0, S.reactorHitCd - dt);

    // Update Nuclear Piss Mushroom Clouds!
    for (let i = S.mushrooms.length - 1; i >= 0; i--) {
      const mu = S.mushrooms[i];
      mu.t += dt;
      const p = mu.t / mu.maxT;
      const sc = mu.scale || 1;
      const grow = Math.min(1.55, 0.45 + mu.t * 0.42);
      mu.stem.scale.set(1 + p * 0.35, grow, 1 + p * 0.35);
      mu.stem.position.y = 20 * sc * grow;
      mu.cap.position.y = 43 * sc * grow;
      mu.cap.scale.set(1.42 * (0.68 + p * 0.9), 0.72 * (0.68 + p * 0.75), 1.42 * (0.68 + p * 0.9));
      if (mu.capTop) {
        mu.capTop.position.y = 52 * sc * grow;
        mu.capTop.scale.set(1.25 * (0.68 + p * 0.85), 0.65 * (0.68 + p * 0.7), 1.25 * (0.68 + p * 0.85));
      }
      mu.collar.position.y = 26 * sc * grow;
      mu.collar.scale.setScalar(0.85 + p * 1.4);
      mu.shock.scale.setScalar(1 + mu.t * 4.5);
      const a = clamp(1 - Math.max(0, p - 0.55) / 0.45, 0, 1);
      mu.stemMat.opacity = a * 0.9; mu.capMat.opacity = a * 0.94;
      if (mu.coreMat) mu.coreMat.opacity = a * 0.92;
      mu.ringMat.opacity = clamp(1 - mu.t * 0.55, 0, 0.85);
      if (mu.t >= mu.maxT) { scene.remove(mu.g); S.mushrooms.splice(i, 1); }
    }

    if (!S.active || C.mode !== "game" || TRL.active) return;

    S.timer = Math.max(0, S.timer - dt);
    S.samWarnCd = Math.max(0, S.samWarnCd - dt);
    const pv = EXP.veh;
    const px = pv ? pv.x : (D.onFoot ? D.x : P.x);
    const py = pv ? pv.y : (D.onFoot ? D.y : P.y);
    const pz = pv ? pv.z : (D.onFoot ? D.z : P.z);
    const agl = Math.max(0, py - terrainRaw(px, pz));

    // Animate canyon waypoint rings & beacon
    for (let i = 0; i < wpRings.length; i++) {
      wpRings[i].visible = (S.act === 2 && i >= S.wpIdx);
      wpRings[i].rotation.z += dt * (i === S.wpIdx ? 2.2 : 0.7);
      wpRings[i].scale.setScalar(i === S.wpIdx ? 1.15 + Math.sin(C.gameTime * 6) * 0.08 : 0.9);
    }
    ventBeacon.visible = !S.plantDestroyed && S.act <= 3;

    // Act transitions!
    if (S.act === 1) {
      if (pv && pv.mil === "air" && !pv.onGround && py > 24) {
        S.act = 2;
        toast("✈️ AIRBORNE! DIVE LOW INTO COFFIN CANYON (NW)!", "gold");
        subtitle(`<b>Rooster-Brine:</b> Clean catapult shot! Turn NW to <b>Coffin Canyon</b> — drop below <b>55 meters</b> or the Tomato-SAMs will light us up!`, 4.8);
      }
    } else if (S.act === 2) {
      const wp = CANYON_WPS[S.wpIdx];
      if (wp && Math.hypot(px - wp.x, pz - wp.z) < 95) {
        S.wpIdx++;
        if (AU && AU.ctx) tone(780, AU.ctx.currentTime, 0.18, 0.14, "triangle", AU.sfx);
        if (S.wpIdx >= CANYON_WPS.length) {
          S.act = 3;
          setWaypoint(PLANT.x, PLANT.z);
          toast("⛰️ POP-UP CLIMB! ROLL INVERTED & HIT THE PISS REACTOR VENT!", "gold");
          subtitle(`<b>Rooster-Brine:</b> RIDGE CLEAR!! Roll inverted into the bowl — put <b>2 HITS</b> (<kbd>R</kbd> AIM-54 / <kbd>LMB</kbd> Gun) straight down the <b>Piss Reactor Vent!</b>`, 5.2);
        } else {
          setWaypoint(CANYON_WPS[S.wpIdx].x, CANYON_WPS[S.wpIdx].z);
          toast(`✅ ${wp.label} CLEARED! STAY LOW!`, "gold");
        }
      }
      // Check if player jumped straight to the crater plant without every ring
      if (Math.hypot(px - PLANT.x, pz - PLANT.z) < 280) {
        S.act = 3;
        setWaypoint(PLANT.x, PLANT.z);
      }
    }

    // Tomato-SAM Air Defense Radar & Live Homing Missile Fire (Acts 2, 3, 4)!
    if (S.act >= 2 && S.act <= 4) {
      const distPlant = Math.hypot(px - PLANT.x, pz - PLANT.z);
      const inSamZone = distPlant < 880 || (px < -820 && pz < -720);
      const exposed = inSamZone && agl > 55 && py > 45;
      if (exposed) {
        $sAlt.textContent = `🔴 SAM LOCK! (${Math.round(agl)}m) [X] FLARES`;
        $sAlt.style.color = "#ef4444";
      } else {
        $sAlt.textContent = `🟢 UNDER RADAR (${Math.round(agl)}m)`;
        $sAlt.style.color = "#4ade80";
      }
      for (const sm of SAMS) {
        if (sm.dead) continue;
        const d = Math.hypot(px - sm.x, pz - sm.z);
        sm.launcher.rotation.y = Math.atan2(px - sm.x, pz - sm.z);
        sm.fireCd -= dt;
        if (exposed && d < 640 && sm.fireCd <= 0) {
          fireSamFrom(sm, px, py, pz);
          sm.fireCd = rnd(5.5, 8.5);
          if (S.samWarnCd <= 0) {
            S.samWarnCd = 4.5;
            toast(`🚨 ${sm.name} LAUNCH! POP FLARES [X] OR DROP LOW!`, "red");
            if (AU && AU.ctx) tone(1150, AU.ctx.currentTime, 0.25, 0.14, "sawtooth", AU.sfx);
          }
        }
      }
    }

    // Step flying Tomato-SAM missiles!
    for (let i = S.samsFired.length - 1; i >= 0; i--) {
      const m = S.samsFired[i];
      m.life -= dt;
      if (!m.spoofed) {
        const dx = px - m.x, dy = py - m.y, dz = pz - m.z;
        const L = Math.hypot(dx, dy, dz) || 1;
        m.vx = lerp(m.vx, dx / L * 140, Math.min(1, dt * 2.4));
        m.vy = lerp(m.vy, dy / L * 140, Math.min(1, dt * 2.4));
        m.vz = lerp(m.vz, dz / L * 140, Math.min(1, dt * 2.4));
      } else {
        m.vy -= 18 * dt;
      }
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      m.mesh.position.set(m.x, m.y, m.z);
      m.mesh.lookAt(m.x + m.vx, m.y + m.vy, m.z + m.vz);
      if (Math.random() < dt * 28) spawnQ(0, m.x, m.y, m.z, 0, 0, 0, 1.4, 1.8, 0.96, 0.96, 0.96, 0, 1.2);
      const hitPlayer = !m.spoofed && Math.hypot(m.x - px, m.y - py, m.z - pz) < 9.5;
      if (hitPlayer) {
        if (pv && pv.hp != null) pv.hp = Math.max(20, pv.hp - 22);
        camState.shake += 0.9;
        toast("💥 GRAZED BY TOMATO-SAM! POP FLARES [X]!", "red");
        if (window.DGM_MIL) window.DGM_MIL.boom(m.x, m.y, m.z, 0.7);
        scene.remove(m.mesh); S.samsFired.splice(i, 1);
      } else if (m.life <= 0 || m.y < terrainRaw(m.x, m.z)) {
        if (window.DGM_MIL) window.DGM_MIL.boom(m.x, m.y, m.z, 0.55);
        scene.remove(m.mesh); S.samsFired.splice(i, 1);
      }
    }

    // Update FAITH-GENERATION FIGHTERS (Act 4 Dogfight + Signature "PRAYER COBRA FLIP"!)
    if (S.act === 4) {
      let aliveF = 0;
      for (const f of S.faithJets) {
        if (f.dead) continue;
        if (f.mesh.userData.halo) f.mesh.userData.halo.rotation.y += dt * 3.8;
        if (f.crashing) {
          f.deadT += dt; f.vy -= 18 * dt;
          f.x += Math.sin(f.h) * f.speed * 0.7 * dt; f.z += Math.cos(f.h) * f.speed * 0.7 * dt; f.y += f.vy * dt;
          f.roll += dt * 4.5;
          f.mesh.position.set(f.x, f.y, f.z); f.mesh.rotation.set(0.45, f.h, f.roll, "YXZ");
          if (Math.random() < dt * 26) emitSmoke(f.x, f.y, f.z, 1.2, 3.0, 0.9, 0.4);
          if (f.y <= terrainRaw(f.x, f.z) + 2 || f.deadT > 5) {
            f.dead = true; scene.remove(f.mesh);
            if (window.DGM_MIL) window.DGM_MIL.boom(f.x, f.y, f.z, 1.4);
          }
          continue;
        }
        aliveF++;
        f.cobraCd -= dt;
        if (f.cobraCd <= 0 && f.cobraT <= 0) {
          // INITIATE HILARIOUS MID-AIR "PRAYER COBRA FLIP"!!
          f.cobraT = 2.4;
          f.cobraCd = rnd(10, 15);
          const quip = f.callsign === "AMEN-1"
            ? `<b>✝️ ${f.callsign}:</b> <i>"JESUS TAKE THE STICK!! INITIATING HOLY PRAYER COBRA FLIP!!"</i>`
            : `<b>✝️ ${f.callsign}:</b> <i>"OUR STEALTH IS 40 LAYERS OF THOUGHTS &amp; PRAYERS! WATCH THIS MIRACLE BACKFLIP!!"</i>`;
          subtitle(quip, 4.0);
          toast(`✝️ ${f.callsign} PULLED A PRAYER COBRA FLIP!!`, "gold");
          if (AU && AU.ctx) tone(587.33, AU.ctx.currentTime, 0.55, 0.1, "triangle", AU.sfx);
        }
        if (f.cobraT > 0) {
          f.cobraT -= dt;
          const p = 1 - f.cobraT / 2.4;
          f.pitch = p * Math.PI * 2; // full vertical 360° Cobra backflip in mid-air!
          f.x += Math.sin(f.h) * 22 * dt; f.z += Math.cos(f.h) * 22 * dt;
          if (Math.random() < dt * 24) spawnQ(1, f.x + rnd(-2, 2), f.y + 4, f.z + rnd(-2, 2), rnd(-4, 4), rnd(2, 6), rnd(-4, 4), 1.4, 0.9, 1, 0.92, 0.35, 0, 0);
        } else {
          f.pitch = lerp(f.pitch, 0, Math.min(1, dt * 4));
          const tx = px + Math.cos(C.gameTime * 0.55 + (f.callsign === "AMEN-1" ? 0 : Math.PI)) * 185;
          const tz = pz + Math.sin(C.gameTime * 0.55 + (f.callsign === "AMEN-1" ? 0 : Math.PI)) * 185;
          const ty = clamp(py + 22 + Math.sin(C.gameTime * 1.1) * 25, terrainRaw(f.x, f.z) + 65, 290);
          const wantH = Math.atan2(tx - f.x, tz - f.z);
          const dh = wrapA(wantH - f.h);
          f.h += clamp(dh, -1.8 * dt, 1.8 * dt);
          f.roll = lerp(f.roll, clamp(-dh * 1.6, -0.85, 0.85), Math.min(1, dt * 5));
          f.x += Math.sin(f.h) * f.speed * dt;
          f.z += Math.cos(f.h) * f.speed * dt;
          f.y = lerp(f.y, ty, Math.min(1, dt * 1.5));
        }
        f.mesh.position.set(f.x, f.y, f.z);
        f.mesh.rotation.set(f.pitch, f.h, f.roll, "YXZ");
        // Golden choir contrails!
        if (Math.random() < dt * 16) spawnQ(0, f.x - Math.sin(f.h) * 8, f.y, f.z - Math.cos(f.h) * 8, 0, 0, 0, 1.3, 0.7, 1, 0.92, 0.45, 0, 0);
      }
      if (aliveF === 0) {
        S.act = 5;
        setWaypoint(-260, 690); // USS Gherkin CVN-69!
        toast("🏆 BOTH FAITH-GENERATION FIGHTERS DOWN! RETURN TO USS GHERKIN!", "gold");
        subtitle(`<b>Admiral Dill:</b> BOTH <b>FAITH-GENERATION FIGHTERS</b> ARE SPLASHED!! Bring that Tomcat home to <b>USS Gherkin CVN-69!</b>`, 5.2);
      }
    }

    // Act 5 — Return triumphant to USS Gherkin CVN-69!
    if (S.act === 5) {
      if (Math.hypot(px + 260, pz - 690) < 260) {
        S.active = false; S.act = 0;
        clearDynamicStoryEntities();
        addCash(10000, "OPERATION PISS NUKE COMPLETE");
        if (splash) splash("MISSION ACCOMPLISHED!", "TOP DILL: PISS NUKE PLANT & FAITH-GEN SQUADRON DESTROYED!", "+$10,000 HERO BONUS · WELCOME HOME TO USS GHERKIN CVN-69!", 4.5);
        toast("🏆 TOP DILL HERO BONUS: +$10,000!", "gold");
        subtitle(`<b>Rooster-Brine:</b> Talk to me, Dilly! Not a drop of tomato piss left in Coffin Canyon!`, 5.0);
        updateStoryHud();
        return;
      }
    }

    // Publish live Story Blips to HUD Minimap & Big Map!
    const blips = [];
    if (!S.plantDestroyed) blips.push({ x: PLANT.x, z: PLANT.z, col: "#facc15", r: 7.2, pulse: true, shape: "star" });
    if (S.act === 2 && CANYON_WPS[S.wpIdx]) blips.push({ x: CANYON_WPS[S.wpIdx].x, z: CANYON_WPS[S.wpIdx].z, col: "#38bdf8", r: 6.2, pulse: true, shape: "sq" });
    for (const sm of SAMS) if (!sm.dead) blips.push({ x: sm.x, z: sm.z, col: "#ef4444", r: 4.4, pulse: false, shape: "sq" });
    for (const f of S.faithJets) if (!f.dead) blips.push({ x: f.x, z: f.z, col: "#fde047", r: 6.8, pulse: true, shape: "star" });
    if (S.act === 5) blips.push({ x: -260, z: 690, col: "#4ade80", r: 7.5, pulse: true, shape: "star" });
    window.__dgmStoryBlips = blips;
    updateStoryHud();
  }

  // -------------------------------------------------------------------
  // 7. DEDICATED 34-SECOND IN-ENGINE 3D STORYLINE TRAILER ("TOP DILL")
  // -------------------------------------------------------------------
  const TRL = {
    active: false,
    t: 0,
    dur: 34.0,
    sceneIdx: -1,
    wasTitle: false,
    milSnap: null,
    props: { faith1: null, faith2: null, samMissile: null, msl1: null, msl2: null },
    boomDone: false,
    audioStep: -1
  };

  function ensureTrailerProps() {
    if (!TRL.props.faith1) {
      TRL.props.faith1 = buildFaithGenFighter("AMEN-1", "100% THOUGHTS & PRAYERS");
      TRL.props.faith2 = buildFaithGenFighter("BLESSED-2", "POWERED BY BLESSED KETCHUP");
      scene.add(TRL.props.faith1); scene.add(TRL.props.faith2);
      const mkMsl = (col) => {
        const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 4.4, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
        b.rotation.x = Math.PI / 2; g.add(b);
        const n = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.2, 8), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
        n.rotation.x = Math.PI / 2; n.position.z = 2.6; g.add(n);
        scene.add(g); return g;
      };
      TRL.props.samMissile = mkMsl(0xff3b3b);
      TRL.props.msl1 = mkMsl(0xfacc15);
      TRL.props.msl2 = mkMsl(0xfacc15);
    }
  }
  function hideTrailerProps() {
    for (const k of Object.keys(TRL.props)) if (TRL.props[k]) TRL.props[k].visible = false;
  }

  // Synthesized Top Gun-style "Danger-Brine" synth anthem + choir stinger!
  function triggerTrailerAudioBeat(t) {
    if (!AU || !AU.ctx || AU.ctx.state !== "running") return;
    const step = Math.floor(t * 2);
    if (step === TRL.audioStep) return;
    TRL.audioStep = step;
    const now = AU.ctx.currentTime;
    // Driving 80s Top Gun anthem bass pulse (A2 - G2 - F2 - G2)
    const bass = [110, 110, 110, 98, 87.3, 87.3, 98, 110];
    if (t < 31.5) tone(bass[step % bass.length], now, 0.32, 0.08, "sawtooth", AU.sfx);
    // Heroic synth-guitar bell melody cues
    const lead = [440, 0, 523.25, 493.88, 392, 0, 440, 0, 659.25, 587.33, 523.25, 493.88];
    const n = lead[step % lead.length];
    if (n && t < 22.0) tone(n, now, 0.36, 0.06, "triangle", AU.sfx);
    // Angelic cathedral choir chord right when FAITH-GENERATION FIGHTERS appear (22.5s)!
    if (step === 45 || step === 51) {
      for (const f of [392, 493.88, 587.33, 783.99]) tone(f, now, 1.8, 0.075, "triangle", AU.sfx);
    }
  }

  function setTrailerFocus(x, z) {
    P.x = x; P.z = z; D.x = x; D.z = z;
    worldLoad();
  }

  function startStoryTrailer() {
    briefModal.style.display = "none";
    ensureTrailerProps();
    hideTrailerProps();
    TRL.wasTitle = C.mode === "title";
    TRL.posSnap = { px: P.x, pz: P.z, dx: D.x, dz: D.z };
    TRL.active = true;
    TRL.t = 0;
    TRL.sceneIdx = -1;
    TRL.boomDone = false;
    TRL.audioStep = -1;
    window.__dgmStoryTrailerActive = true;

    // Hide ALL standard UI & title screen instantly (zero CSS fade-out ghosts on frame 0!)
    for (const id of ["title", "help"]) { const el = document.getElementById(id); if (el) el.classList.add(id === "title" ? "hidden" : "off"); }
    for (const id of ["hud", "sub", "toast"]) { const el = document.getElementById(id); if (el) { el.classList.remove("on"); el.style.display = "none"; } }
    for (const id of ["dgm-exp-bar", "dgm-battle-hud", "dgm-story-hud", "dgm-exp-prompt", "help"]) {
      const el = document.getElementById(id); if (el) el.style.display = "none";
    }
    trlUI.style.display = "block";
    $stEnd.style.display = "none";

    if (window.DGM_MIL && window.DGM_MIL.tr) TRL.milSnap = window.DGM_MIL.tr.snap();
    resetPlantVisuals();
    if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 15.2, weather: "clear" });
    if (audioInit) audioInit();
    stepStoryTrailer(0.01);
  }

  function stopStoryTrailer(restoreTitle = true) {
    if (!TRL.active) return;
    TRL.active = false;
    window.__dgmStoryTrailerActive = false;
    hideTrailerProps();
    trlUI.style.display = "none";
    C.camOverride = null;
    if (TRL.posSnap) {
      P.x = TRL.posSnap.px; P.z = TRL.posSnap.pz; D.x = TRL.posSnap.dx; D.z = TRL.posSnap.dz;
      TRL.posSnap = null;
      worldLoad();
    }
    if (window.DGM_MIL && window.DGM_MIL.tr && TRL.milSnap) {
      window.DGM_MIL.tr.restore(TRL.milSnap, true);
      TRL.milSnap = null;
    }
    for (const id of ["hud", "sub", "toast", "help"]) { const el = document.getElementById(id); if (el) el.style.display = ""; }
    const expBar = document.getElementById("dgm-exp-bar");
    if (expBar) expBar.style.display = "flex";
    if (restoreTitle) {
      if (TRL.wasTitle && showTitle) showTitle();
      else {
        const hudEl = document.getElementById("hud");
        if (hudEl) hudEl.classList.add("on");
      }
    }
    updateStoryHud();
  }

  function stepStoryTrailer(dt) {
    if (!TRL.active) return;
    // Keep normal HUD / pills / subtitles cleanly hidden on every trailer frame
    for (const id of ["dgm-exp-bar", "dgm-story-hud", "dgm-exp-prompt"]) {
      const el = document.getElementById(id); if (el && el.style.display !== "none") el.style.display = "none";
    }
    const subEl = document.getElementById("sub"); if (subEl) subEl.classList.remove("on");
    const hudEl = document.getElementById("hud"); if (hudEl) hudEl.classList.remove("on");

    TRL.t = Math.min(TRL.dur, TRL.t + dt);
    const t = TRL.t;
    $stClock.textContent = `00:${String(Math.floor(t)).padStart(2, "0")} / 00:34`;
    triggerTrailerAudioBeat(t);

    const mil = window.DGM_MIL && window.DGM_MIL.tr;
    const f1 = TRL.props.faith1, f2 = TRL.props.faith2;
    const smMsl = TRL.props.samMissile, m1 = TRL.props.msl1, m2 = TRL.props.msl2;

    if (t < 5.5) {
      // SCENE 1: USS Gherkin CVN-69 Golden-Afternoon Steam Catapult Launch!
      const u = t / 5.5;
      if (TRL.sceneIdx !== 0) {
        TRL.sceneIdx = 0; hideTrailerProps();
        setTrailerFocus(-260, 690);
        if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 15.6, weather: "clear" });
      }
      const fx = lerp(-335, -135, u * u);
      const fy = u < 0.72 ? 14.2 : lerp(14.2, 34, (u - 0.72) / 0.28);
      const pitch = u < 0.7 ? 0 : lerp(0, -0.24, (u - 0.7) / 0.3);
      if (mil) mil.air("f14", fx, fy, 686, Math.PI / 2, pitch, 0, { throttle: 1, abOn: true, gear: u < 0.8 ? 1 : 0, gearT: u < 0.8 ? 1 : 0, sweepT: 0 }, dt);
      C.camOverride = [lerp(-285, -160, u), lerp(19, 26, u), lerp(652, 646, u), fx + 12, fy + 2, 686, 48];
      $stEye.textContent = "DILLY GONE MAD · STORYLINE TRAILER";
      $stTitle.textContent = "TOP DILL: OPERATION PISS NUKE";
      $stSub.textContent = "LAUNCH FROM USS GHERKIN CVN-69";
      $stRadio.innerHTML = `<span style="color:#fde047;">ADMIRAL DILL:</span> "Your mission is impossible, Dilly. The Tomato People built a Piss Nuke Plant."`;
      if (u > 0.1 && Math.random() < dt * 20) spawnQ(0, fx - 12, 14.5, 686 + rnd(-2, 2), -14, 2, rnd(-2, 2), 1.6, 2.4, 0.96, 0.96, 0.98, 0, 1.5);
    } else if (t < 11.5) {
      // SCENE 2: Sweeping Aerial Reveal of the Tomato People's Piss Nuke Plant!
      const u = (t - 5.5) / 6.0;
      if (TRL.sceneIdx !== 1) {
        TRL.sceneIdx = 1; hideTrailerProps(); resetPlantVisuals();
        setTrailerFocus(PLANT.x, PLANT.z);
        if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 15.0, weather: "clear" });
      }
      const ang = lerp(-0.48, 0.48, u);
      const cx = PLANT.x + Math.sin(ang) * 158;
      const cz = PLANT.z + Math.cos(ang) * 158;
      C.camOverride = [cx, PLANT.y + lerp(66, 52, u), cz, PLANT.x, PLANT.y + 18, PLANT.z + 10, 52];
      $stEye.textContent = "COFFIN CANYON · VOLCANIC CRATER";
      $stTitle.textContent = "THE TOMATO PISS NUKE PLANT";
      $stSub.textContent = "URANIUM-PEE 235 · 0 DAYS SINCE GOLDEN ACCIDENT";
      $stRadio.innerHTML = `<span style="color:#f87171;">INTEL BRIEFING:</span> "Two cooling towers. Bubbling urine lagoons. One 3-meter thermal exhaust vent."`;
    } else if (t < 17.5) {
      // SCENE 3: Razor-Low Coffin Canyon Run & Tomato-SAM Air Defense Launch!
      const u = (t - 11.5) / 6.0;
      if (TRL.sceneIdx !== 2) {
        TRL.sceneIdx = 2; hideTrailerProps();
        setTrailerFocus(-1180, -1180);
        if (smMsl) smMsl.visible = true;
      }
      const fx = lerp(-1115, -1230, u) + Math.sin(u * Math.PI * 2) * 18;
      const fz = lerp(-960, -1355, u);
      const fy = terrainRaw(fx, fz) + 26 + Math.sin(u * Math.PI) * 8;
      const roll = Math.cos(u * Math.PI * 2) * 0.58;
      if (mil) mil.air("f14", fx, fy, fz, Math.PI + 0.18, -0.04, roll, { throttle: 1, abOn: true, gear: 0, gearT: 0, sweepT: 0.92 }, dt);
      if (smMsl) {
        const sp = SAMS[1];
        const sx = lerp(sp.x, fx + 20, u), sy = lerp(sp.y + 5, fy + 14, u), sz = lerp(sp.z, fz + 12, u);
        smMsl.position.set(sx, sy, sz); smMsl.lookAt(fx + 20, fy + 14, fz + 12);
        spawnQ(0, sx, sy, sz, 0, 0, 0, 1.8, 2.5, 0.98, 0.98, 0.98, 0, 1.2);
      }
      if (u > 0.42 && Math.random() < dt * 28) {
        spawnQ(1, fx + rnd(-3, 3), fy - 1, fz + 10, rnd(-14, 14), -6, 12, 1.9, 1.5, 1, 0.88, 0.4, 5, 0.8);
      }
      C.camOverride = [fx + 24, fy + 10, fz - 30, fx, fy + 2, fz, 54];
      $stEye.textContent = "BELOW RADAR · ALT 26M";
      $stTitle.textContent = "DODGE TOMATO AIR DEFENSE";
      $stSub.textContent = "6 SA-3 TOMATO-SAM BATTERIES LINING COFFIN CANYON";
      $stRadio.innerHTML = `<span style="color:#38bdf8;">ROOSTER-BRINE:</span> "TOMATO-SAM LAUNCH ON THE RIDGE!! POPPING FLARES — STAY BELOW THE CANYON WALLS!!"`;
    } else if (t < 22.5) {
      // SCENE 4: The Miracle Dive & Colossal Golden Nuclear Piss Detonation!
      const u = (t - 17.5) / 5.0;
      if (TRL.sceneIdx !== 3) {
        TRL.sceneIdx = 3; hideTrailerProps();
        setTrailerFocus(PLANT.x, PLANT.z);
        if (m1 && m2) { m1.visible = true; m2.visible = true; }
      }
      const fy = u < 0.45 ? lerp(115, 58, u / 0.45) : lerp(58, 150, (u - 0.45) / 0.55);
      const fz = lerp(PLANT.z + 110, PLANT.z - 150, u);
      const pitch = u < 0.45 ? 0.55 : -0.68;
      if (mil) mil.air("f14", PLANT.x, fy, fz, Math.PI, pitch, u < 0.45 ? Math.PI : 0, { throttle: 1, abOn: true, gear: 0, gearT: 0, sweepT: 0.78 }, dt);
      if (u < 0.48 && m1 && m2) {
        const mu = u / 0.48;
        m1.position.set(PLANT.x - 1.5, lerp(92, VENT.y, mu), lerp(PLANT.z + 70, VENT.z, mu)); m1.lookAt(VENT.x, VENT.y, VENT.z);
        m2.position.set(PLANT.x + 1.5, lerp(98, VENT.y, mu), lerp(PLANT.z + 82, VENT.z, mu)); m2.lookAt(VENT.x, VENT.y, VENT.z);
      } else {
        if (m1) m1.visible = false; if (m2) m2.visible = false;
        if (!TRL.boomDone) {
          TRL.boomDone = true;
          if (ventHatch) ventHatch.visible = false;
          plantRuins.visible = true;
          spawnPissMushroom(VENT.x, PLANT.y + 12, VENT.z, 1.35);
        }
      }
      C.camOverride = [PLANT.x + 118, PLANT.y + lerp(68, 84, u), PLANT.z + 108, PLANT.x, PLANT.y + 44, PLANT.z, 54];
      $stEye.textContent = "TWO MIRACLES · DIRECT HIT";
      $stTitle.textContent = u < 0.48 ? "THE MIRACLE DIVE" : "ZERO PISS LEFT.";
      $stSub.textContent = u < 0.48 ? "LOCKED ONTO THE 3-METER THERMAL PISS VENT" : "THERMONUCLEAR GOLDEN MELTDOWN!";
      $stRadio.innerHTML = u < 0.48
        ? `<span style="color:#fde047;">DILLY:</span> "Fox Two! Sending TWO AIM-54s straight down the Tomato Piss Shaft!"`
        : `<span style="color:#fde047;">ROOSTER-BRINE:</span> "BULLSEYE!! THE PISS NUKE PLANT IS GONE — PULL UP, PULL UP!!"`;
    } else if (t < 30.0) {
      // SCENE 5: THE COMEDY CLIMAX — "FAITH-GENERATION FIGHTERS" PULLING A PRAYER COBRA FLIP!!
      const u = (t - 22.5) / 7.5;
      if (TRL.sceneIdx !== 4) {
        TRL.sceneIdx = 4; hideTrailerProps();
        setTrailerFocus(PLANT.x, PLANT.z);
        if (f1 && f2) { f1.visible = true; f2.visible = true; }
      }
      const bx = PLANT.x + 20, by = PLANT.y + 165, bz = PLANT.z - 80;
      if (mil) mil.air("f14", bx - 28, by - 12, bz + lerp(48, -14, u), Math.PI, -0.08, 0.22, { throttle: 1, abOn: true, gear: 0, gearT: 0, sweepT: 0.95 }, dt);
      // Faith-Gen Fighter #1 ("AMEN-1") pulls a dramatic slow-mo PRAYER COBRA FLIP with gleaming golden halo!
      const cobraAng = u > 0.28 ? clamp((u - 0.28) / 0.52, 0, 1) * Math.PI * 1.45 : 0;
      if (f1) {
        f1.position.set(bx - 4, by - 4 + Math.sin(u * Math.PI) * 3, bz - 4);
        f1.rotation.set(cobraAng, Math.PI * 0.26, -0.2, "YXZ");
        if (f1.userData.halo) f1.userData.halo.rotation.y += dt * 5.0;
        spawnQ(1, f1.position.x + rnd(-2, 2), f1.position.y + 4.8, f1.position.z + rnd(-2, 2), rnd(-3, 3), 2, rnd(-3, 3), 1.4, 0.85, 1, 0.92, 0.3, 0, 0);
      }
      if (f2) {
        f2.position.set(bx + 21, by - 1, bz - 16);
        f2.rotation.set(-0.08, Math.PI * 0.16, 0.28, "YXZ");
        if (f2.userData.halo) f2.userData.halo.rotation.y += dt * 4.5;
      }
      // Look slightly upward so BOTH halo'd Faith-Gen jets & tags sit cleanly in the lower 60% below the title!
      const oAng = lerp(-0.35, 0.32, u);
      C.camOverride = [bx + 8 + Math.sin(oAng) * 44, by + 6, bz - 6 + Math.cos(oAng) * 44, bx + 8, by + 6, bz - 10, 48];
      if (u < 0.36) {
        $stEye.textContent = "NEW THREAT DETECTED";
        $stTitle.textContent = `"WAIT... FIFTH-GENERATION FIGHTERS?!"`;
        $stSub.textContent = "";
        $stRadio.innerHTML = `<span style="color:#38bdf8;">ROOSTER-BRINE:</span> "Wait — did Intel say the Tomato People have <b>FIFTH-Generation</b> stealth fighters?!"`;
      } else {
        $stEye.textContent = "✝️ SU-57 'AMEN-FELON' · HOLY COBRA FLIP";
        $stTitle.textContent = `"NO. FAITH-GENERATION FIGHTERS."`;
        $stSub.textContent = "POWERED 100% BY TOMATO THOUGHTS, PRAYERS & BLESSED KETCHUP";
        $stRadio.innerHTML = `<span style="color:#fde047;">ADMIRAL DILL:</span> "Negative! <b>FAITH-GENERATION FIGHTERS!</b> He just did a <b>PRAYER COBRA FLIP</b> — he's literally running on pure vibes!"`;
      }
    } else {
      // SCENE 6: Finale Poster End Card over USS Gherkin CVN-69!
      if (TRL.sceneIdx !== 5) {
        TRL.sceneIdx = 5; hideTrailerProps();
        setTrailerFocus(-260, 690);
        if (window.DGM && window.DGM.living_set) window.DGM.living_set({ clock: 15.8, weather: "clear" });
        if (mil) mil.air("f14", -255, 42, 650, Math.PI * 0.25, -0.12, 0.42, { throttle: 1, abOn: true, gear: 0, gearT: 0, sweepT: 0.9 }, dt);
      }
      C.camOverride = [-190, 38, 608, -260, 22, 686, 48];
      $stEye.textContent = ""; $stTitle.textContent = ""; $stSub.textContent = "";
      $stRadio.innerHTML = "";
      $stEnd.style.display = "flex";
    }
  }

  // -------------------------------------------------------------------
  // 8. WIRE BUTTONS (Title Screen, HUD Pill, Menu, Briefing & Trailer)
  // -------------------------------------------------------------------
  briefModal.querySelector("#dgm-sb-close").onclick = () => { briefModal.style.display = "none"; };
  briefModal.querySelector("#dgm-sb-play").onclick = () => startStoryMission();
  briefModal.querySelector("#dgm-sb-trailer").onclick = () => startStoryTrailer();
  storyHud.querySelector("#dgm-s-trl").onclick = (e) => { e.stopPropagation(); startStoryTrailer(); };
  storyHud.querySelector("#dgm-s-end").onclick = (e) => { e.stopPropagation(); stopStoryMission(true); };
  trlUI.querySelector("#dgm-st-play").onclick = () => startStoryMission();
  trlUI.querySelector("#dgm-st-skip").onclick = () => stopStoryTrailer(true);
  trlUI.querySelector("#dgm-st-end-play").onclick = () => startStoryMission();
  trlUI.querySelector("#dgm-st-end-replay").onclick = () => startStoryTrailer();
  trlUI.querySelector("#dgm-st-end-exit").onclick = () => stopStoryTrailer(true);

  const titleBtn = document.getElementById("storyTrailerBtn");
  if (titleBtn) titleBtn.onclick = () => startStoryTrailer();

  const hudStoryBtn = document.getElementById("dgm-btn-story");
  if (hudStoryBtn) {
    hudStoryBtn.onclick = (e) => {
      e.stopPropagation();
      if (S.active) briefModal.style.display = briefModal.style.display === "flex" ? "none" : "flex";
      else briefModal.style.display = "flex";
    };
  }

  // Add quick buttons inside Vehicles & Interiors -> Military menu!
  (() => {
    const menu = document.getElementById("dgm-exp-menu");
    if (!menu) return;
    const h4 = [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
    const grid = h4 && h4.nextElementSibling;
    if (!grid) return;
    const mk = (txt, fn) => {
      const b = document.createElement("button");
      b.className = "dgm-btn"; b.textContent = txt;
      b.onclick = (e) => { e.stopPropagation(); toggleMenu(false); fn(); };
      grid.appendChild(b);
    };
    mk("☢️ Story: Destroy Piss Nuke Plant", () => { briefModal.style.display = "flex"; });
    mk("🎬 Trailer: Top Dill (Piss Nuke)", () => startStoryTrailer());
  })();

  window.addEventListener("keydown", (e) => {
    if (TRL.active && (e.key === "Escape" || e.key === " ")) {
      e.preventDefault();
      stopStoryTrailer(true);
    } else if (briefModal.style.display === "flex" && e.key === "Escape") {
      briefModal.style.display = "none";
    }
  });

  if (location.hash === "#piss-trailer") setTimeout(() => startStoryTrailer(), 350);
  window.addEventListener("hashchange", () => { if (location.hash === "#piss-trailer" && !TRL.active) startStoryTrailer(); });

  // Chain cleanly onto __dgmUpdateExp!
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    if (TRL.active) stepStoryTrailer(dt);
    updateStoryGameplay(dt);
  };

  window.DGM_STORY = {
    openBriefing: () => { briefModal.style.display = "flex"; },
    start: () => startStoryMission(),
    stop: () => stopStoryMission(true),
    startTrailer: () => startStoryTrailer(),
    stopTrailer: () => stopStoryTrailer(true),
    seekTrailer: (sec) => { if (!TRL.active) startStoryTrailer(); TRL.t = clamp(sec, 0, TRL.dur); stepStoryTrailer(0.001); },
    hitReactor: (dmg = 80) => damageReactor(dmg),
    spawnFaithGen: () => { S.act = 4; spawnFaithGenSquad(); updateStoryHud(); },
    fireTestSam: () => { const pv = EXP.veh || D; fireSamFrom(SAMS[1], pv.x, (pv.y || 20) + 10, pv.z); },
    plant: PLANT,
    vent: VENT,
    canyonWps: CANYON_WPS,
    get state() {
      return {
        active: S.active,
        act: S.act,
        reactorHp: S.reactorHp,
        plantDestroyed: S.plantDestroyed,
        samsAlive: SAMS.filter((s) => !s.dead).length,
        samsFired: S.samsFired.length,
        faithAlive: S.faithJets.filter((f) => !f.dead && !f.crashing).length,
        faithKilled: S.faithKilled,
        trailerActive: TRL.active,
        trailerT: +TRL.t.toFixed(2),
        blips: window.__dgmStoryBlips.length
      };
    }
  };
  console.info("[dgm-piss-nuke] TOP DILL: Operation Piss Nuke Storyline, Tomato-SAMs, Faith-Generation Fighters & Dedicated Trailer ready!");
}

if (window.DGM_CORE) initPissNukeStory();
else window.addEventListener("dgm-core-ready", initPissNukeStory, { once: true });
