// =====================================================================
// DILLY GONE MAD — TOMATO ISLAND ("ISLA TOMATOGRAD"), CHERNOBYL-STYLE
// TOMATOBYL REACTOR #4 & PLAYABLE AMPHIBIOUS ISLAND INVASION MODE
//  - Permanent 3D fortified city-island out across the Pacific Ocean
//    (center x=760, z=1420), clearly visible in the distance from
//    Pepino Beach, Pepino Pier & USS Gherkin CVN-69!
//  - Walkable, swimmable, drivable & flyable island terrain hooked into
//    groundH (__dgmDeckH), Big Map (WMAPCV), Minimap & POIs.
//  - Tomatograd City: North Invasion Beachhead, Harbor Piers & Cranes,
//    Red Ketchup Square w/ Golden Tomato Statue, 88m Ministry of
//    Marinara Stalinist Skyscraper, 8 Soviet-Tomato Brutalist Apartment
//    Blocks, Pripyat-inspired Ferris Wheel, Island Airstrip & Billboards.
//  - Tomatobyl Nuclear Power Plant (Chernobyl Unit 3 & Unit 4):
//    96m Iconic Red-and-White Striped VT-2 Chimney Stack, Long Turbine
//    Hall, Breached Unit 4 Sarcophagus w/ Open Graphite Core & 190m
//    Blue-Cyan Cherenkov Ionization Sky Beam, Unfinished Unit 5 Cooling
//    Tower, "3.6 Roentgen" Dosimeter Billboard, Live Geiger Counter HUD
//    + Audio Crackle & Destructible Reactor #4 Super-Meltdown!
//  - Southern Volcanic Crater plateau (x=785, z=1565, y=12) hosting the
//    Tomato Piss Nuke Plant (dgm-piss-nuke.js)!
//  - Playable "Invade Tomato Island!" 4-Sector Amphibious Assault Mode!
// Exposes: window.DGM_TOMATO_ISLAND
// =====================================================================

const EK_MOD = await import("./dgm-enemy-models.js" + new URL(import.meta.url).search);

function initTomatoIsland() {
  const C = window.DGM_CORE;
  if (!C || window.__dgmTomatoIslandReady) return;
  window.__dgmTomatoIslandReady = true;

  const {
    THREE, scene, EXP, D, P, W, cops, removeCop, camState, AU, SEA,
    groundH, toast, splash, subtitle, addCash, spawnQ, emitSmoke, emitSparks,
    dynGlow, sfxBoom, noiseHit, tone, boardVehicle, exitVehicle, toggleMenu,
    placePlayer, avatarOnFoot, startGame, worldLoad,
    MX, G, merge, MAP_POIS, WMAP, WMAPCV, addOuterSolid, setWaypoint, clamp, lerp, wrapA
  } = C;

  const EK = EK_MOD.makeEnemyKit(C);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // -------------------------------------------------------------------
  // 1. ISLAND GEOMETRY CONTRACT & DETERMINISTIC TERRAIN HEIGHTFIELD
  // -------------------------------------------------------------------
  const CENTER = { x: 760, z: 1420 };
  const BEACH = { x: 650, z: 1152, y: 2.2 };
  const SQUARE = { x: 635, z: 1305, y: 5.2 };
  const REACTOR = { x: 944, z: 1324, y: 5.2 };
  const CHIMNEY = { x: 888, z: 1320, y: 5.2 };
  const PLANT = { x: 785, z: 1565, y: 14.0 };
  const AIRSTRIP = { x: 470, z: 1320, y: 5.2 };
  const CITY_Y = 5.2;

  function islandMaskDist(x, z) {
    const nx = (x - CENTER.x) / 365;
    const nz = (z - CENTER.z) / 315;
    const ang = Math.atan2(nz, nx);
    // Organic volcanic island coastline with a clean northern invasion bay!
    const wobble = 0.055 * Math.sin(ang * 3 + 0.7) + 0.032 * Math.cos(ang * 5 - 0.35);
    const northBay = (z < 1200 && Math.abs(x - 650) < 130) ? 0.065 * (1 - Math.abs(x - 650) / 130) : 0;
    return Math.hypot(nx, nz) - wobble + northBay;
  }

  function islandHeight(x, z) {
    if (x < 330 || x > 1190 || z < 1055 || z > 1785) return null;
    const d = islandMaskDist(x, z);
    if (d >= 1.12) return null;

    // Smooth underwater shelf -> beach -> flat concrete city plateau (y = 2.6)
    let h = lerp(CITY_Y, -4.4, sstep(0.84, 1.09, d));

    // Extra-smooth sandy North Invasion Beachhead ramp (x=540..765, z=1105..1185)
    if (x > 515 && x < 790 && z > 1090 && z < 1205) {
      const bx = 1 - sstep(95, 138, Math.abs(x - 650));
      const beachSlope = lerp(-3.6, CITY_Y, sstep(1105, 1184, z));
      h = lerp(h, beachSlope, bx * 0.85);
    }

    // Southern Volcanic Crater Plateau hosting the Tomato Piss Nuke Plant (x=685..885, z=1475..1655, y=12.0)
    const pdx = Math.max(688 - x, 0, x - 882);
    const pdz = Math.max(1478 - z, 0, z - 1652);
    const pd = Math.hypot(pdx, pdz);
    if (pd < 68) {
      const u = 1 - sstep(0, 68, pd);
      h = lerp(h, PLANT.y, u);
    }

    // Smooth drivable canyon ramp from Tomatograd South (z=1412, y=2.6) up to Piss Nuke Crater (z=1482, y=12.0)
    if (x > 640 && x < 795 && z > 1405 && z < 1490) {
      const rx = 1 - sstep(35, 72, Math.abs(x - 715));
      const rampH = lerp(CITY_Y, PLANT.y, sstep(1412, 1482, z));
      h = lerp(h, rampH, rx * 0.92);
    }

    // Sculpted Volcanic Crater Rim Cliffs wrapping West, South & East of the Piss Nuke bowl!
    const rimPeaks = [
      [565, 1525, 86, 26], [608, 1618, 82, 31],
      [698, 1678, 84, 34], [790, 1692, 92, 36], [888, 1672, 84, 34],
      [965, 1598, 82, 30], [992, 1505, 76, 24]
    ];
    for (const [rx, rz, rr, rh] of rimPeaks) {
      const dd = Math.hypot(x - rx, z - rz);
      if (dd < rr) {
        const k = 1 - dd / rr;
        // Keep crater floor & city flat
        const floorCut = pd < 8 ? 0 : sstep(4, 36, pd);
        const cityCut = sstep(1405, 1465, z);
        h += rh * k * k * (3 - 2 * k) * floorCut * cityCut;
      }
    }

    // Gentle natural volcanic roughness away from flat city/airstrip/crater pads
    const inFlatCity = x > 445 && x < 1030 && z > 1190 && z < 1425;
    if (!inFlatCity && pd > 18 && d < 0.94) {
      h += (Math.sin(x * 0.045) * Math.cos(z * 0.042) + Math.sin((x + z) * 0.025)) * 0.85 * (1 - sstep(0.75, 0.94, d));
    }
    return h;
  }

  function districtAt(x, z) {
    if (islandHeight(x, z) == null) return null;
    if (Math.hypot(x - PLANT.x, z - PLANT.z) < 125) return "Tomato Piss Nuke Crater";
    if (Math.hypot(x - 915, z - 1315) < 125) return "Tomatobyl NPP (Reactor #4)";
    if (z < 1195) return "Tomatograd Beachhead";
    if (x < 515 && z < 1440) return "Tomato Island Airstrip";
    return "Tomatograd (Tomato City)";
  }

  // Hook Tomato Island height cleanly into groundH via window.__dgmDeckH chain!
  const prevDeckH = window.__dgmDeckH;
  window.__dgmDeckH = function (x, z, y) {
    let best = prevDeckH ? prevDeckH(x, z, y) : null;
    const ih = islandHeight(x, z);
    if (ih != null && (best == null || ih > best)) best = ih;
    // Harbor concrete piers (x=520 and x=775, z=1092..1185, y=2.6)
    if (z >= 1092 && z <= 1185 && (Math.abs(x - 520) <= 9.5 || Math.abs(x - 775) <= 9.5)) {
      if (y == null || y >= 0.4) best = Math.max(best == null ? -99 : best, CITY_Y + 0.15);
    }
    return best;
  };

  // -------------------------------------------------------------------
  // 2. CANVAS TEXTURES & BILLBOARD HELPER
  // -------------------------------------------------------------------
  const islandGroup = new THREE.Group();
  scene.add(islandGroup);

  function makeSignTex(lines, bg = "#1c0a0a", border = "#ef4444", w = 768, h = 256) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = border;
    for (let x = -40; x < w + 40; x += 38) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 19, 0); ctx.lineTo(x + 6, 16); ctx.lineTo(x - 13, 16); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, h - 16); ctx.lineTo(x + 19, h - 16); ctx.lineTo(x + 6, h); ctx.lineTo(x - 13, h); ctx.fill();
    }
    ctx.strokeStyle = border; ctx.lineWidth = 7; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const step = (h - 48) / lines.length;
    lines.forEach(([txt, col, sz], i) => {
      ctx.fillStyle = col;
      ctx.font = `900 ${sz}px 'Barlow Condensed', Impact, sans-serif`;
      ctx.fillText(txt, w / 2, 28 + step * (i + 0.5), w - 48);
    });
    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  function makeSovietFacadeTex(baseCol = "#7a7d82", accentCol = "#991b1b") {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 512;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = baseCol; ctx.fillRect(0, 0, 256, 512);
    // Precast brutalist panel joints
    ctx.strokeStyle = "rgba(18,22,28,0.45)"; ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); }
    for (let x = 0; x < 256; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); }
    // Crimson Soviet trim bands
    ctx.fillStyle = accentCol; ctx.fillRect(0, 0, 256, 18); ctx.fillRect(0, 240, 256, 10);
    // Apartment windows (some warm amber, some crimson, some dark)
    for (let r = 0; r < 14; r++) {
      for (let c = 0; c < 6; c++) {
        const wx = 14 + c * 40, wy = 28 + r * 34;
        const hash = ((r * 37 + c * 73) % 11);
        ctx.fillStyle = hash < 3 ? "#f59e0b" : hash === 4 ? "#ef4444" : hash === 5 ? "#93c5fd" : "#1e293b";
        ctx.fillRect(wx, wy, 24, 18);
        ctx.strokeStyle = "#334155"; ctx.lineWidth = 2; ctx.strokeRect(wx, wy, 24, 18);
      }
    }
    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    return tx;
  }

  function makeChernobylChimneyTex() {
    const cv = document.createElement("canvas"); cv.width = 128; cv.height = 512;
    const ctx = cv.getContext("2d");
    const bands = 10;
    const bh = 512 / bands;
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#dc2626" : "#e5e7eb";
      ctx.fillRect(0, i * bh, 128, bh + 1);
      // Weathered soot streaking
      ctx.fillStyle = "rgba(24,24,27,0.16)";
      ctx.fillRect(0, i * bh, 128, 7);
    }
    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  // -------------------------------------------------------------------
  // 3. SCULPTED 3D VOLCANIC ISLAND TERRAIN MESH + COASTAL SURF RING
  // -------------------------------------------------------------------
  {
    const W2 = 840, D2 = 720, segX = 72, segZ = 64;
    const geo = new THREE.PlaneGeometry(W2, D2, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + CENTER.x;
      const wz = pos.getZ(i) + CENTER.z;
      const ih = islandHeight(wx, wz);
      const y = ih != null ? ih : -5.6;
      pos.setY(i, y);

      const inCity = wx > 448 && wx < 1030 && wz > 1188 && wz < 1422 && y > 3.6 && y < 7.5;
      const inBeach = wz < 1192 && wx > 515 && wx < 795 && y > -2.5 && y < 4.9;
      if (y < -1.1) cTmp.setHex(0x1e4d5e);             // underwater coastal shelf
      else if (inBeach || y < 1.8) cTmp.setHex(0xc4b08a); // golden-gray invasion beach sand
      else if (inCity) cTmp.setHex(0x4b515c);          // dark Soviet concrete/asphalt city pad
      else if (y > 24) cTmp.setHex(0x6b4536);          // high volcanic red-basalt cliffs
      else if (y > 12.5) cTmp.setHex(0x524b47);        // volcanic crater floor & ash
      else cTmp.setHex(0x5a634b);                      // scrubby radioactive coastal turf
      cols[i * 3] = cTmp.r; cols[i * 3 + 1] = cTmp.g; cols[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.translate(CENTER.x, 0, CENTER.z);
    geo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.92, metalness: 0.04
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.matrixAutoUpdate = false; terrainMesh.updateMatrix();
    islandGroup.add(terrainMesh);

    // Animated white shoreline surf ring hugging the island coast!
    const surfPts = [];
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      // Binary-search shoreline radius where islandHeight ≈ -0.65
      let lo = 180, hi = 415;
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) * 0.5;
        const h = islandHeight(CENTER.x + Math.cos(a) * mid, CENTER.z + Math.sin(a) * mid);
        if (h != null && h > -0.65) lo = mid; else hi = mid;
      }
      surfPts.push([CENTER.x + Math.cos(a) * (lo + 3), CENTER.z + Math.sin(a) * (lo + 3)]);
    }
    const outerPts = surfPts.map(([px, pz]) => {
      const dx = px - CENTER.x, dz = pz - CENTER.z, L = Math.hypot(dx, dz) || 1;
      return [px + dx / L * 10, pz + dz / L * 10];
    });
    const surfVerts = [], surfIdx = [];
    for (let i = 0; i < surfPts.length; i++) {
      surfVerts.push(surfPts[i][0], -0.45, surfPts[i][1]);
      surfVerts.push(outerPts[i][0], -0.62, outerPts[i][1]);
      const ni = (i + 1) % surfPts.length;
      const a = i * 2, b = i * 2 + 1, c = ni * 2, d = ni * 2 + 1;
      surfIdx.push(a, b, c, b, d, c);
    }
    const surfGeo = new THREE.BufferGeometry();
    surfGeo.setAttribute("position", new THREE.Float32BufferAttribute(surfVerts, 3));
    surfGeo.setIndex(surfIdx);
    const surfMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
    const surfMesh = new THREE.Mesh(surfGeo, surfMat);
    islandGroup.add(surfMesh);
    islandGroup.userData.surfMat = surfMat;
  }

  // -------------------------------------------------------------------
  // 4. TOMATOGRAD CITY (HARBOR, STREETS, MINISTRY TOWER, APARTMENTS,
  //    PRIPYAT-STYLE FERRIS WHEEL, AIRSTRIP & PROPAGANDA BILLBOARDS)
  // -------------------------------------------------------------------
  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.18 });
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.62 });
  const redGlowMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b, toneMapped: false });
  const goldGlowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, toneMapped: false });
  const cherenkovGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  const facadeTexA = makeSovietFacadeTex("#787d85", "#991b1b");
  const facadeTexB = makeSovietFacadeTex("#8c8378", "#b91c1c");
  const facadeMatA = new THREE.MeshStandardMaterial({ map: facadeTexA, roughness: 0.8 });
  const facadeMatB = new THREE.MeshStandardMaterial({ map: facadeTexB, roughness: 0.82 });

  const cityBeacons = [];
  let pripyatWheel = null;
  let pickleFlagPole = null, pickleFlagMesh = null;

  {
    const parts = [];
    const mParts = [];
    const pb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => parts.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0) => parts.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r), col]);
    const ps = (x, y, z, rx, ry, rz, col) => parts.push([G.sph, MX(x, y, z, 0, 0, 0, rx, ry, rz), col]);
    const mb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => mParts.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);

    const cy = CITY_Y;

    // A. Paved Asphalt Street Grid, Airstrip & Red Ketchup Square
    pb(650, cy + 0.04, 1212, 300, 0.14, 18, 0x262b33); // North Harbor Blvd
    pb(650, cy + 0.04, 1305, 340, 0.14, 18, 0x262b33); // Central Lenin-Tomato Ave -> Reactor Causeway
    pb(582, cy + 0.04, 1305, 16, 0.14, 210, 0x262b33); // West Blvd
    pb(695, cy + 0.04, 1305, 16, 0.14, 210, 0x262b33); // East Blvd
    // Red Ketchup Square cobblestone plaza
    pb(SQUARE.x, cy + 0.08, SQUARE.z, 92, 0.18, 78, 0x7f1d1d);
    pb(SQUARE.x, cy + 0.15, SQUARE.z, 76, 0.12, 62, 0x991b1b);
    // Road yellow center dashes
    for (let x = 515; x <= 815; x += 22) {
      pb(x, cy + 0.12, 1212, 9, 0.04, 0.5, 0xfacc15);
      if (x < 590 || x > 685) pb(x, cy + 0.12, 1305, 9, 0.04, 0.5, 0xfacc15);
    }

    // Island Airstrip & Helipad (x=470, z=1225..1420)
    pb(AIRSTRIP.x, cy + 0.06, AIRSTRIP.z, 34, 0.16, 195, 0x1f242c);
    for (let z = 1236; z <= 1406; z += 18) pb(AIRSTRIP.x, cy + 0.15, z, 1.4, 0.04, 9, 0xf8fafc);
    for (const sx of [-11, -5, 5, 11]) {
      pb(AIRSTRIP.x + sx, cy + 0.15, 1228, 2.2, 0.04, 10, 0xfacc15);
      pb(AIRSTRIP.x + sx, cy + 0.15, 1412, 2.2, 0.04, 10, 0xfacc15);
    }
    // Helipad "H" at south end of apron
    pc(470, cy + 0.14, 1205, 13, 0.14, 0x334155);
    pb(465, cy + 0.22, 1205, 2.0, 0.05, 12, 0xfacc15);
    pb(475, cy + 0.22, 1205, 2.0, 0.05, 12, 0xfacc15);
    pb(470, cy + 0.22, 1205, 10, 0.05, 2.0, 0xfacc15);

    // B. North Invasion Harbor Piers, Gantry Cranes & Beachhead Defenses
    for (const px of [520, 775]) {
      pb(px, cy - 3.6, 1138, 18, 7.6, 92, 0x475569);
      pb(px, cy + 0.16, 1138, 19, 0.4, 93, 0x64748b);
      for (let z = 1098; z <= 1178; z += 18) pc(px, cy + 0.85, z, 0.6, 1.1, 0xfacc15);
      // Crimson Soviet Harbor Gantry Crane
      mb(px - 6.5, cy + 12, 1132, 1.2, 24, 1.2, 0xb91c1c);
      mb(px + 6.5, cy + 12, 1132, 1.2, 24, 1.2, 0xb91c1c);
      mb(px, cy + 24, 1132, 16, 2.0, 4.2, 0xdc2626);
      mb(px, cy + 25.5, 1118, 2.2, 2.0, 34, 0xef4444);
      mb(px, cy + 19, 1106, 0.35, 12, 0.35, 0xfacc15);
      cityBeacons.push([px, cy + 27.5, 1132, 1, 0.22, 0.15]);
    }
    // Beachhead Czech Anti-Tank Hedgehogs & Sandbag Emplacements (z=1168)
    for (let x = 562; x <= 740; x += 28) {
      if (Math.abs(x - 650) < 26) continue; // open center landing lane for Dilly tanks!
      mb(x, cy - 0.1, 1168, 2.8, 0.35, 0.35, 0x334155, 0.4, 0.7, 0.5);
      mb(x, cy - 0.1, 1168, 2.8, 0.35, 0.35, 0x334155, -0.5, -0.6, 0.8);
      mb(x, cy - 0.1, 1168, 2.8, 0.35, 0.35, 0x334155, 1.1, 0.3, -0.7);
    }
    // Two Reinforced Coastal Concrete Pillbox Bunkers guarding the beach
    for (const bx of [578, 722]) {
      pb(bx, cy + 2.4, 1182, 16, 4.8, 12, 0x52525b);
      pb(bx, cy + 5.1, 1182, 18, 0.9, 14, 0x3f3f46);
      pb(bx, cy + 3.2, 1175.8, 9, 1.2, 0.8, 0x09090b); // firing slit
      addOuterSolid(bx - 8.5, bx + 8.5, 1175.5, 1188.5, null, cy, cy + 6);
    }

    // C. HEROIC GOLDEN TOMATO STATUE in Red Ketchup Square (x=635, z=1305)
    pb(SQUARE.x, cy + 2.2, SQUARE.z, 13, 4.4, 13, 0x450a0a);
    pb(SQUARE.x, cy + 5.6, SQUARE.z, 9.5, 3.2, 9.5, 0x7f1d1d);
    pb(SQUARE.x, cy + 7.6, SQUARE.z, 10.5, 0.8, 10.5, 0xfacc15);
    ps(SQUARE.x, cy + 12.6, SQUARE.z, 5.4, 4.4, 5.4, 0xdc2626); // giant monumental Tomato!
    pc(SQUARE.x, cy + 17.2, SQUARE.z, 1.1, 2.4, 0x16a34a);      // green stem crown
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      pb(SQUARE.x + Math.cos(a) * 2.4, cy + 16.9, SQUARE.z + Math.sin(a) * 2.4, 3.2, 0.45, 1.1, 0x22c55e, -a, 0, 0.25);
    }
    addOuterSolid(SQUARE.x - 6.8, SQUARE.x + 6.8, SQUARE.z - 6.8, SQUARE.z + 6.8, null, cy, cy + 18);

    // Capturable Victory Flagpole right beside the Tomato Statue!
    pickleFlagPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.34, 24, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3 })
    );
    pickleFlagPole.position.set(SQUARE.x + 14, cy + 12, SQUARE.z - 10);
    islandGroup.add(pickleFlagPole);
    const tomatoFlagTex = makeSignTex([["🍅 TOMATO", "#fde047", 66], ["REPUBLIC", "#ffffff", 48]], "#991b1b", "#facc15", 256, 160);
    const pickleFlagTex = makeSignTex([["🥒 DILLY", "#fde047", 68], ["LIBERATED!", "#ffffff", 44]], "#14532d", "#4ade80", 256, 160);
    pickleFlagMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 4.4),
      new THREE.MeshBasicMaterial({ map: tomatoFlagTex, side: THREE.DoubleSide })
    );
    pickleFlagMesh.position.set(SQUARE.x + 17.7, cy + 21.2, SQUARE.z - 10);
    pickleFlagMesh.userData = { tomatoFlagTex, pickleFlagTex };
    islandGroup.add(pickleFlagMesh);

    // D. MINISTRY OF MARINARA — 88m STALINIST-GOTHIC SKYSCRAPER (x=635, z=1378)!
    const mx = 635, mz = 1378;
    // Wide colonnaded palace podium
    pb(mx, cy + 11, mz, 56, 22, 34, 0x6b2c2c);
    pb(mx, cy + 22.8, mz, 58, 1.6, 36, 0xd6d3d1);
    for (let kx = -22; kx <= 22; kx += 8.8) pb(mx + kx, cy + 11, mz - 17.4, 1.8, 21, 1.8, 0xe7e5e4);
    // Stepped Wedding-Cake Central Tower Tiers
    const mTower1 = new THREE.Mesh(new THREE.BoxGeometry(34, 34, 26), facadeMatB);
    mTower1.position.set(mx, cy + 39, mz); mTower1.castShadow = true; islandGroup.add(mTower1);
    pb(mx, cy + 56.8, mz, 36, 1.8, 28, 0xb91c1c);
    const mTower2 = new THREE.Mesh(new THREE.BoxGeometry(22, 20, 18), facadeMatA);
    mTower2.position.set(mx, cy + 67, mz); mTower2.castShadow = true; islandGroup.add(mTower2);
    pb(mx, cy + 77.8, mz, 24, 1.6, 20, 0x991b1b);
    // Corner gothic pinnacles
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pb(mx + sx * 16, cy + 62, mz + sz * 12, 3.6, 12, 3.6, 0xd6d3d1);
      pc(mx + sx * 16, cy + 71, mz + sz * 12, 1.4, 6, 0xb91c1c);
    }
    // Tall spire + glowing crimson Soviet-Tomato Star at y = cy + 94!
    pc(mx, cy + 84, mz, 4.2, 11, 0xe7e5e4);
    pc(mx, cy + 93, mz, 1.2, 14, 0xfacc15);
    const starMesh = new THREE.Mesh(new THREE.OctahedronGeometry(3.4, 0), redGlowMat);
    starMesh.position.set(mx, cy + 101.5, mz);
    islandGroup.add(starMesh);
    cityBeacons.push([mx, cy + 101.5, mz, 1.0, 0.16, 0.14]);
    addOuterSolid(mx - 28.5, mx + 28.5, mz - 17.5, mz + 17.5, null, cy, cy + 90);

    // E. 8 BRUTALIST SOVIET-TOMATO APARTMENT BLOCKS ("KHRUSHCHYOVKAS")
    const blocks = [
      { x: 540, z: 1246, w: 32, h: 28, d: 18, mat: facadeMatA },
      { x: 540, z: 1296, w: 30, h: 36, d: 18, mat: facadeMatB },
      { x: 548, z: 1392, w: 36, h: 26, d: 18, mat: facadeMatA },
      { x: 734, z: 1244, w: 34, h: 32, d: 18, mat: facadeMatB },
      { x: 736, z: 1280, w: 28, h: 42, d: 18, mat: facadeMatA },
      { x: 738, z: 1344, w: 34, h: 30, d: 18, mat: facadeMatB },
      { x: 734, z: 1388, w: 30, h: 24, d: 16, mat: facadeMatA },
      { x: 635, z: 1244, w: 46, h: 22, d: 16, mat: facadeMatB }
    ];
    for (const b of blocks) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), b.mat);
      mesh.position.set(b.x, cy + b.h * 0.5, b.z);
      mesh.castShadow = true; mesh.receiveShadow = true;
      islandGroup.add(mesh);
      // Parapet, rooftop HVAC & crimson warning light
      pb(b.x, cy + b.h + 0.6, b.z, b.w + 0.8, 1.2, b.d + 0.8, 0x3f3f46);
      pb(b.x - b.w * 0.2, cy + b.h + 2.2, b.z, 5.5, 2.6, 4.5, 0x52525b);
      cityBeacons.push([b.x + b.w * 0.35, cy + b.h + 2.2, b.z, 1.0, 0.25, 0.18]);
      addOuterSolid(b.x - b.w * 0.52, b.x + b.w * 0.52, b.z - b.d * 0.52, b.z + b.d * 0.52, null, cy, cy + b.h);
    }

    // F. PRIPYAT-INSPIRED ABANDONED TOMATO FERRIS WHEEL (x=526, z=1352)
    const fx = 526, fz = 1352, fR = 15, fHubY = cy + 19;
    const fBase = new THREE.Group();
    fBase.position.set(fx, fHubY, fz);
    islandGroup.add(fBase);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      mb(fx + sx * 5.2, cy + 9.5, fz + sz * 2.2, 0.65, 20, 0.65, 0x6b7280, sz * 0.08, 0, sx * 0.28);
    }
    pripyatWheel = new THREE.Group();
    fBase.add(pripyatWheel);
    const wParts = [];
    for (const side of [-0.9, 0.9]) {
      const tr = new THREE.TorusGeometry(fR, 0.25, 6, 42); tr.translate(0, 0, side); wParts.push([tr, null, 0x9ca3af]);
      const tr2 = new THREE.TorusGeometry(fR * 0.52, 0.16, 6, 28); tr2.translate(0, 0, side); wParts.push([tr2, null, 0x9ca3af]);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        wParts.push([G.box, MX(Math.cos(a) * fR * 0.5, Math.sin(a) * fR * 0.5, side, 0, 0, a, fR, 0.16, 0.16), 0x71717a]);
      }
    }
    pripyatWheel.add(new THREE.Mesh(merge(wParts), metalMat));
    const gondMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.65, metalness: 0.2 });
    const gondGeo = new THREE.BoxGeometry(2.0, 1.7, 1.8);
    const gonds = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const g = new THREE.Mesh(gondGeo, gondMat);
      g.position.set(Math.cos(a) * fR, Math.sin(a) * fR - 0.9, 0);
      pripyatWheel.add(g); gonds.push(g);
    }
    pripyatWheel.userData.gonds = gonds;

    // G. GIANT ILLUMINATED TOMATOGRAD PROPAGANDA BILLBOARDS!
    const harborSign = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 16),
      new THREE.MeshBasicMaterial({
        map: makeSignTex([
          ["🍅 TOMATOGRAD · TOMATO ISLAND", "#fde047", 54],
          ["GLORY TO SUPREME PASTE · NO PICKLES ALLOWED!", "#ffffff", 34]
        ], "#2a0707", "#ef4444"),
        side: THREE.DoubleSide
      })
    );
    harborSign.position.set(650, cy + 16, 1196);
    harborSign.rotation.y = Math.PI; // facing North across the ocean toward Los Pepinos!
    islandGroup.add(harborSign);
    for (const sx of [-24, 24]) mb(650 + sx, cy + 8, 1196, 1.2, 16, 1.2, 0x334155);

    const sqSign = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 12),
      new THREE.MeshBasicMaterial({
        map: makeSignTex([
          ["🍅 MINISTRY OF MARINARA", "#fde047", 52],
          ["OUR 5TH-GEN FIGHTERS NEVER MISS!", "#fca5a5", 34]
        ], "#1c0909", "#facc15"),
        side: THREE.DoubleSide
      })
    );
    sqSign.position.set(635, cy + 28, 1360);
    sqSign.rotation.y = Math.PI;
    islandGroup.add(sqSign);

    const cityMesh = new THREE.Mesh(merge(parts), solidMat);
    cityMesh.castShadow = true; cityMesh.receiveShadow = true;
    cityMesh.matrixAutoUpdate = false; cityMesh.updateMatrix();
    islandGroup.add(cityMesh);

    const cityMetal = new THREE.Mesh(merge(mParts), metalMat);
    cityMetal.castShadow = true;
    cityMetal.matrixAutoUpdate = false; cityMetal.updateMatrix();
    islandGroup.add(cityMetal);
  }

  // -------------------------------------------------------------------
  // 5. TOMATOBYL NUCLEAR POWER PLANT — CHERNOBYL UNIT 3 & UNIT 4!!
  //    - Iconic 96m Red-and-White Striped VT-2 Ventilation Chimney Stack
  //    - Long Soviet Turbine Hall + "3.6 ROENTGEN" Dosimeter Billboard
  //    - Breached Unit 4 Sarcophagus w/ Glowing Graphite Core & 190m
  //      Blue-Cyan Cherenkov Ionization Sky Beam + Roof Graphite Debris
  //    - Unfinished Unit 5 Cooling Tower w/ Soviet Yellow Tower Crane
  //    - Destructible Super-Meltdown + Live Geiger Counter HUD & Audio!
  // -------------------------------------------------------------------
  const chernobylGroup = new THREE.Group();
  islandGroup.add(chernobylGroup);

  const REACTOR_STATE = {
    hp: 260,
    maxHp: 260,
    melted: false,
    hitCd: 0,
    roentgen: 3.6,
    geigerCd: 0
  };
  let cherenkovBeam = null, cherenkovBeamMat = null;
  let coreMesh = null, sarcRoofDamage = null;

  {
    const cy = CITY_Y;
    const parts = [];
    const mParts = [];
    const pb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => parts.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0) => parts.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r), col]);
    const mb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => mParts.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);

    // Reinforced Concrete Plant Apron & Perimeter Fence
    pb(905, cy + 0.14, 1315, 195, 0.3, 165, 0x3b4048);

    // A. LONG SOVIET TURBINE HALL (Fronting the ocean at z=1266!)
    pb(902, cy + 11.5, 1266, 134, 23, 28, 0xb8bec6); // iconic pale weathered Soviet concrete!
    pb(902, cy + 23.4, 1266, 136, 1.2, 30, 0x525a66);
    // Steel-blue horizontal ribbon clerestory windows along the entire Turbine Hall
    pb(902, cy + 17.5, 1251.7, 126, 4.2, 0.8, 0x3b6e8c);
    pb(902, cy + 10.5, 1251.7, 126, 3.2, 0.8, 0x2c4b62);
    // Vertical structural concrete pilasters
    for (let x = 840; x <= 964; x += 15.5) pb(x, cy + 11.5, 1251.4, 1.8, 22.8, 1.4, 0x949ba6);
    addOuterSolid(834, 970, 1251, 1281, null, cy, cy + 25);

    // B. UNIT 3 INTACT REACTOR BUILDING (West of VT-2 Stack, x=848, z=1322)
    pb(848, cy + 18, 1322, 42, 36, 42, 0x9ca3af);
    pb(848, cy + 37, 1322, 44, 2.2, 44, 0x4b5563);
    pb(848, cy + 28, 1300.6, 32, 6, 1.0, 0x374151); // ventilation louver grilles
    pb(848, cy + 14, 1300.6, 34, 4, 1.0, 0x991b1b); // Soviet red stripe trim
    addOuterSolid(826, 870, 1300, 1344, null, cy, cy + 38);

    // C. CENTRAL DEAERATOR & VT-2 RED-AND-WHITE STRIPED CHIMNEY STACK (x=888, z=1320, 96m TALL!)
    pb(888, cy + 17, 1320, 26, 34, 34, 0x868d98);
    // Iconic tapered red-and-white striped VT-2 Ventilation Chimney rising to y = cy + 96m!!
    const stackGeo = new THREE.CylinderGeometry(3.3, 5.2, 66, 20);
    const stackMat = new THREE.MeshStandardMaterial({ map: makeChernobylChimneyTex(), roughness: 0.65, metalness: 0.18 });
    const stackMesh = new THREE.Mesh(stackGeo, stackMat);
    stackMesh.position.set(CHIMNEY.x, cy + 65, CHIMNEY.z);
    stackMesh.castShadow = true;
    chernobylGroup.add(stackMesh);
    // Steel external lattice cage & maintenance ring galleries wrapping the VT-2 chimney!
    for (const ry of [44, 58, 72, 86]) {
      const r = lerp(5.4, 3.9, (ry - 34) / 62);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.32, 6, 18), metalMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(CHIMNEY.x, cy + ry, CHIMNEY.z);
      chernobylGroup.add(ring);
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      mb(CHIMNEY.x + Math.cos(a) * 4.8, cy + 63, CHIMNEY.z + Math.sin(a) * 4.8, 0.55, 62, 0.55, 0x475569);
    }
    // Bright crimson aviation warning strobes atop VT-2 Chimney (visible across the ocean!)
    const capStrobe = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), redGlowMat);
    capStrobe.position.set(CHIMNEY.x, cy + 99, CHIMNEY.z);
    chernobylGroup.add(capStrobe);
    cityBeacons.push([CHIMNEY.x, cy + 99, CHIMNEY.z, 1.0, 0.16, 0.14]);

    // D. UNIT 4 BREACHED RBMK-1000 REACTOR HALL & SARCOPHAGUS ("OBJECT SHELTER") (x=944, z=1324)
    const rx = REACTOR.x, rz = REACTOR.z;
    // Iconic stepped concrete Sarcophagus buttress walls ("Cascade Wall" silhouette!)
    pb(rx, cy + 12, rz, 56, 24, 52, 0x646a73);
    pb(rx - 4, cy + 28, rz, 46, 12, 44, 0x525861);
    // Stepped external blast buttresses along the north & east walls
    for (let bx = -22; bx <= 22; bx += 8.8) {
      pb(rx + bx, cy + 10, rz - 28, 3.2, 20, 6, 0x737a84, 0, -0.22, 0);
      pb(rx + bx, cy + 18, rz + 27, 3.6, 32, 5, 0x5d646e);
    }
    // Mammoth Steel Roof Support Girders ("Mammoth Beam") framing the jagged blown-open crater!
    for (const sx of [-18, -10, 10, 18]) mb(rx + sx, cy + 35.2, rz, 2.4, 3.2, 46, 0x3f4650);
    for (const sz of [-17, 17]) mb(rx, cy + 35.6, rz + sz, 48, 2.8, 3.2, 0x334155);
    // Jagged blasted roof panels peeled back around the Unit 4 explosion hole!
    mb(rx - 15, cy + 37.5, rz - 8, 12, 1.2, 16, 0x27272a, 0.25, 0.15, 0.42);
    mb(rx + 16, cy + 37.2, rz + 9, 13, 1.2, 15, 0x27272a, -0.2, -0.18, -0.38);
    addOuterSolid(rx - 29, rx + 29, rz - 27, rz + 27, null, cy, cy + 38);

    // EXPOSED GLOWING RBMK-1000 GRAPHITE CORE & MOLTEN URANIUM CHANNELS inside the crater!
    const coreGroup = new THREE.Group();
    coreGroup.position.set(rx, cy + 34.4, rz);
    coreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 13.0, 2.4, 20),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false })
    );
    coreGroup.add(coreMesh);
    // Tilted "Elena" Upper Biological Shield lid blown sideways inside the core (iconic Chernobyl detail!)
    const elenaLid = new THREE.Mesh(
      new THREE.CylinderGeometry(8.2, 8.2, 1.8, 18),
      new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7, metalness: 0.5 })
    );
    elenaLid.position.set(3.2, 3.6, -1.5);
    elenaLid.rotation.set(0.95, 0.4, 0.35);
    coreGroup.add(elenaLid);
    // Glowing graphite control rods & molten orange-cyan embers
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const rad = 3.5 + (k % 3) * 2.8;
      const rod = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 3.2 + (k % 3), 0.9),
        k % 2 === 0 ? cherenkovGlowMat : new THREE.MeshBasicMaterial({ color: 0xf97316, toneMapped: false })
      );
      rod.position.set(Math.cos(a) * rad, 1.4, Math.sin(a) * rad);
      rod.rotation.set(rnd(-0.3, 0.3), 0, rnd(-0.3, 0.3));
      coreGroup.add(rod);
    }
    chernobylGroup.add(coreGroup);

    // Scattered glowing black-and-amber graphite debris blocks on the Turbine Hall roof ("NOT THERE!")
    for (const [gx, gz] of [[922, 1274], [935, 1270], [948, 1276], [958, 1268], [916, 1264]]) {
      const gb = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 1.3, 1.8),
        new THREE.MeshStandardMaterial({ color: 0x18181b, emissive: 0x38bdf8, emissiveIntensity: 0.9, roughness: 0.85 })
      );
      gb.position.set(gx, cy + 24.4, gz);
      gb.rotation.y = (gx * 0.7) % 3;
      chernobylGroup.add(gb);
    }

    // 190m VERTICAL BLUE-CYAN CHERENKOV IONIZATION SKY BEAM (soft alpha-faded cylinder!)
    const beamCv = document.createElement("canvas"); beamCv.width = 64; beamCv.height = 256;
    const bctx = beamCv.getContext("2d");
    const bg = bctx.createLinearGradient(0, 256, 0, 0);
    bg.addColorStop(0.0, "rgba(56,189,248,0.85)");
    bg.addColorStop(0.28, "rgba(34,211,238,0.48)");
    bg.addColorStop(0.7, "rgba(96,165,250,0.16)");
    bg.addColorStop(1.0, "rgba(96,165,250,0.0)");
    bctx.fillStyle = bg; bctx.fillRect(0, 0, 64, 256);
    const beamTex = new THREE.CanvasTexture(beamCv);
    cherenkovBeamMat = new THREE.MeshBasicMaterial({
      map: beamTex, transparent: true, opacity: 0.72, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    });
    cherenkovBeam = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 9.5, 195, 18, 1, true), cherenkovBeamMat);
    cherenkovBeam.position.set(rx, cy + 132, rz);
    chernobylGroup.add(cherenkovBeam);

    // Extra molten meltdown ruins group (revealed when player blows Unit 4 wide open!)
    sarcRoofDamage = new THREE.Group();
    sarcRoofDamage.visible = false;
    const meltGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 16, 4, 20),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, toneMapped: false })
    );
    meltGlow.position.set(rx, cy + 35.5, rz);
    sarcRoofDamage.add(meltGlow);
    chernobylGroup.add(sarcRoofDamage);

    // E. UNFINISHED UNIT 5 COOLING TOWER + SOVIET YELLOW TOWER CRANE (x=1016, z=1386)
    const tx = 1016, tz = 1386;
    pc(tx, cy + 9, tz, 20, 18, 0x7c7570);
    pc(tx, cy + 25, tz, 16.5, 16, 0x991b1b);
    pc(tx, cy + 38, tz, 15.2, 10, 0x6b7280); // half-built raw concrete rim!
    // Yellow Soviet construction tower crane rising out of the unfinished cooling tower!
    mb(tx + 12, cy + 28, tz, 1.8, 56, 1.8, 0xeab308);
    mb(tx - 2, cy + 54, tz, 34, 2.2, 2.2, 0xfacc15);
    mb(tx - 15, cy + 44, tz, 0.3, 18, 0.3, 0x94a3b8);
    cityBeacons.push([tx + 12, cy + 57, tz, 1.0, 0.8, 0.15]);

    // F. RADIOACTIVE COOLING CANAL & HIGH-VOLTAGE PYLONS (seated cleanly inside the plant apron!)
    pb(944, cy + 0.5, 1228, 56, 1.0, 26, 0x475569);
    const pond = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 20),
      new THREE.MeshStandardMaterial({ color: 0x0e7490, emissive: 0x06b6d4, emissiveIntensity: 0.45, roughness: 0.18 })
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(944, cy + 1.05, 1228);
    chernobylGroup.add(pond);
    // 3 High-Voltage Lattice Transmission Towers linking Tomatobyl -> Tomatograd
    for (const px of [792, 818, 845]) {
      mb(px, cy + 14, 1232, 2.4, 28, 2.4, 0x64748b);
      mb(px, cy + 22, 1232, 11, 0.9, 1.1, 0x94a3b8);
      mb(px, cy + 15, 1232, 14, 0.9, 1.1, 0x94a3b8);
    }

    // G. GIANT "3.6 ROENTGEN" CHERNOBYL DOSIMETER BILLBOARD on North Turbine Wall!
    const chernSign = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 18),
      new THREE.MeshBasicMaterial({
        map: makeSignTex([
          ["☢️ TOMATOBYL NPP · CHERNOBYL UNIT 4", "#38bdf8", 48],
          ["3.6 ROENTGEN — NOT GREAT, NOT TERRIBLE", "#fde047", 44],
          ["THERE IS NO GRAPHITE ON THE ROOF (DO NOT CHECK)", "#f87171", 29]
        ], "#07131f", "#38bdf8"),
        side: THREE.DoubleSide
      })
    );
    chernSign.position.set(905, cy + 14, 1249.5);
    chernSign.rotation.y = Math.PI;
    chernobylGroup.add(chernSign);

    const chMesh = new THREE.Mesh(merge(parts), solidMat);
    chMesh.castShadow = true; chMesh.receiveShadow = true;
    chMesh.matrixAutoUpdate = false; chMesh.updateMatrix();
    chernobylGroup.add(chMesh);

    const chMetal = new THREE.Mesh(merge(mParts), metalMat);
    chMetal.castShadow = true;
    chMetal.matrixAutoUpdate = false; chMetal.updateMatrix();
    chernobylGroup.add(chMetal);
  }

  // Paint Tomato Island richly onto Big Map & Minimap (WMAPCV) + Register POIs!
  if (WMAPCV && WMAP) {
    const ctx = WMAPCV.getContext("2d");
    const k = WMAP.px / WMAP.S;
    const wx = (x) => (x - WMAP.x0) * k;
    const wz = (z) => (z - WMAP.z0) * k;
    ctx.save();
    // Island terrain pixels
    const step = 10;
    for (let x = 350; x <= 1160; x += step) {
      for (let z = 1070; z <= 1760; z += step) {
        const h = islandHeight(x, z);
        if (h == null || h < -0.7) continue;
        const isBeach = z < 1192 && x > 515 && x < 795 && h < 4.9;
        const isCity = x > 450 && x < 1030 && z > 1190 && z < 1422 && h < 7.5;
        ctx.fillStyle = isBeach ? "#d6c193" : isCity ? "#525866" : h > 18 ? "#784c3c" : h > 12 ? "#665b52" : "#5e6a4e";
        ctx.fillRect(wx(x) - 1, wz(z) - 1, step * k + 1.6, step * k + 1.6);
      }
    }
    // Tomatograd crimson blocks & avenues
    ctx.fillStyle = "#262b33";
    ctx.fillRect(wx(453), wz(1222), 34 * k, 195 * k); // airstrip
    ctx.fillRect(wx(500), wz(1204), 300 * k, 16 * k);
    ctx.fillRect(wx(500), wz(1297), 340 * k, 16 * k);
    ctx.fillStyle = "#991b1b";
    ctx.fillRect(wx(590), wz(1268), 90 * k, 74 * k); // Red Ketchup Square
    // Tomatobyl Chernobyl NPP block & cyan radiation aura
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(wx(835), wz(1252), 134 * k, 28 * k);
    ctx.fillStyle = "rgba(56,189,248,0.48)";
    ctx.beginPath(); ctx.arc(wx(REACTOR.x), wz(REACTOR.z), 28 * k, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.stroke();
    // Southern Piss Nuke Plant glow
    ctx.fillStyle = "rgba(234,179,8,0.42)";
    ctx.beginPath(); ctx.arc(wx(PLANT.x), wz(PLANT.z), 44 * k, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2; ctx.stroke();
    // Harbor piers
    ctx.fillStyle = "#64748b";
    ctx.fillRect(wx(511), wz(1092), 18 * k, 92 * k);
    ctx.fillRect(wx(766), wz(1092), 18 * k, 92 * k);
    ctx.restore();
  }
  if (Array.isArray(MAP_POIS)) {
    const addPoi = (ic, lbl, x, z, col) => { if (!MAP_POIS.some((p) => p[1] === lbl)) MAP_POIS.push([ic, lbl, x, z, col]); };
    addPoi("🍅", "Tomatograd (Tomato City)", SQUARE.x, SQUARE.z, "#ef4444");
    addPoi("☢️", "Tomatobyl Reactor #4 (Chernobyl)", REACTOR.x, REACTOR.z, "#38bdf8");
    addPoi("🏖️", "Tomato Island Beachhead", BEACH.x, BEACH.z, "#facc15");
  }

  // -------------------------------------------------------------------
  // 6. GEIGER COUNTER HUD + CHERNOBYL UNIT 4 SUPER-MELTDOWN
  // -------------------------------------------------------------------
  const geigerHud = document.createElement("div");
  geigerHud.id = "dgm-geiger-hud";
  geigerHud.style.cssText = `
    position:fixed; top:132px; right:18px; z-index:41; display:none;
    padding:7px 12px; border-radius:10px; background:rgba(5,16,28,0.92);
    border:1.5px solid #38bdf8; color:#e0f2fe; font-family:'Barlow Condensed',monospace;
    box-shadow:0 8px 24px rgba(0,0,0,0.55); pointer-events:none; min-width:225px;
  `;
  geigerHud.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;font-size:11px;letter-spacing:1.2px;color:#7dd3fc;font-weight:800;">
      <span>☢️ TOMATOBYL DOSIMETER</span><span id="dgm-g-stat" style="color:#4ade80;">NOMINAL</span>
    </div>
    <div id="dgm-g-val" style="font-size:22px;font-weight:900;color:#fde047;letter-spacing:1px;line-height:1.15;">3.6 ROENTGEN</div>
    <div id="dgm-g-sub" style="font-size:11px;color:#94a3b8;font-family:system-ui,sans-serif;">Not great, not terrible.</div>
  `;
  document.body.appendChild(geigerHud);
  const $gStat = geigerHud.querySelector("#dgm-g-stat");
  const $gVal = geigerHud.querySelector("#dgm-g-val");
  const $gSub = geigerHud.querySelector("#dgm-g-sub");

  function playGeigerClick() {
    if (!AU || !AU.ctx || AU.ctx.state !== "running") return;
    try { noiseHit(AU.ctx.currentTime, 0.014, 0.09, "highpass", 2800, AU.sfx); } catch (_) {}
  }

  function damageChernobylReactor(dmg = 45) {
    if (REACTOR_STATE.melted || REACTOR_STATE.hitCd > 0) return;
    REACTOR_STATE.hitCd = 0.22;
    REACTOR_STATE.hp = Math.max(0, REACTOR_STATE.hp - dmg);
    emitSparks(REACTOR.x, CITY_Y + 35, REACTOR.z, 18);
    if (REACTOR_STATE.hp > 0) {
      if (REACTOR_STATE.hp < REACTOR_STATE.maxHp * 0.55) {
        toast(`☢️ UNIT 4 SARCOPHAGUS CRACKING! (${Math.round(REACTOR_STATE.hp)} HP)`, "gold");
      }
      return;
    }
    // CHERNOBYL UNIT 4 SUPER-MELTDOWN!
    REACTOR_STATE.melted = true;
    if (sarcRoofDamage) sarcRoofDamage.visible = true;
    if (cherenkovBeam) cherenkovBeam.scale.set(2.2, 1.45, 2.2);
    if (cherenkovBeamMat) cherenkovBeamMat.opacity = 0.96;
    if (window.DGM_MIL && window.DGM_MIL.tr) {
      window.DGM_MIL.tr.boom(REACTOR.x, CITY_Y + 36, REACTOR.z, 2.5);
      window.DGM_MIL.tr.ring(REACTOR.x, CITY_Y + 38, REACTOR.z, 170, 0x38bdf8, 1.8);
    } else sfxBoom(1.5);
    camState.shake = Math.min(2.2, camState.shake + 1.4);
    for (let i = 0; i < 42; i++) {
      spawnQ(0, REACTOR.x + rnd(-16, 16), CITY_Y + 36, REACTOR.z + rnd(-16, 16), rnd(-14, 14), rnd(18, 46), rnd(-14, 14), 4.5, 11.0, 0.22, 0.85, 1.0, -0.5, 3.0);
    }
    addCash(5000, "TOMATOBYL REACTOR #4 MELTDOWN");
    toast("☢️💥 TOMATOBYL UNIT 4 SUPER-MELTDOWN!! 15,000 ROENTGEN!! +$5,000", "gold");
    if (window.DGM_COMMS) {
      window.DGM_COMMS.say("BRINE ACTUAL", "3.6 Roentgen my pickle!! Tomatobyl Reactor #4 just went full Cherenkov supernova! +$5,000!", "gold", 5.5);
    }
    if (splash) splash("15,000 ROENTGEN!", "CHERNOBYL REACTOR #4 MELTDOWN · +$5,000", "", 2.6);
    checkSectorCompletion();
  }

  // -------------------------------------------------------------------
  // 7. PLAYABLE "INVADE TOMATO ISLAND!" 4-SECTOR AMPHIBIOUS ASSAULT MODE
  // -------------------------------------------------------------------
  const INV = {
    active: false,
    prevNoHeat: false,
    liberated: false,
    sectors: [
      { id: "beach", name: "BEACH", x: 650, z: 1175, done: false },
      { id: "city", name: "CITY", x: 635, z: 1305, done: false },
      { id: "reactor", name: "CHERNOBYL", x: 944, z: 1324, done: false },
      { id: "nuke", name: "PISS NUKE", x: 785, z: 1565, done: false }
    ],
    allies: [],
    enemies: [],
    craft: [],
    shots: [],
    kills: 0
  };
  window.__dgmIslandBlips = [];

  // Top-Center Live Island Invasion HUD (compact & cleanly centered at 1280px+)
  const invHud = document.createElement("div");
  invHud.id = "dgm-island-hud";
  invHud.style.cssText = `
    position:fixed; top:66px; left:50%; transform:translateX(-50%); z-index:43; display:none;
    align-items:center; justify-content:center; flex-wrap:wrap; gap:6px; padding:5px 10px;
    border-radius:12px; max-width:calc(100vw - 24px);
    background:rgba(16,8,12,0.92); border:1.5px solid #ef4444; backdrop-filter:blur(8px);
    color:#f8fafc; font:700 11.5px 'Barlow Condensed',system-ui,sans-serif; letter-spacing:0.5px;
    box-shadow:0 8px 24px rgba(0,0,0,0.55); pointer-events:auto;
  `;
  invHud.innerHTML = `
    <span style="color:#f87171;font-size:12.5px;font-weight:900;">🍅 TOMATO ISLAND</span>
    <span id="dgm-inv-sec" style="display:flex;gap:4px;"></span>
    <span id="dgm-inv-cnt" style="color:#fde047;">0 HOSTILES</span>
    <button id="dgm-inv-tank" style="cursor:pointer;background:#14532d;color:#86efac;border:1px solid #4ade80;border-radius:6px;padding:2px 6px;font:700 10.5px inherit;">🪖 Tank</button>
    <button id="dgm-inv-ap" style="cursor:pointer;background:#14532d;color:#86efac;border:1px solid #4ade80;border-radius:6px;padding:2px 6px;font:700 10.5px inherit;">🚁 Apache</button>
    <button id="dgm-inv-f14" style="cursor:pointer;background:#1e3a8a;color:#93c5fd;border:1px solid #60a5fa;border-radius:6px;padding:2px 6px;font:700 10.5px inherit;">🛩️ F-14D</button>
    <button id="dgm-inv-b2" style="cursor:pointer;background:#312e81;color:#c7d2fe;border:1px solid #818cf8;border-radius:6px;padding:2px 6px;font:700 10.5px inherit;">🖤 B-2</button>
    <button id="dgm-inv-ddg" style="cursor:pointer;background:#0c4a6e;color:#7dd3fc;border:1px solid #38bdf8;border-radius:6px;padding:2px 6px;font:700 10.5px inherit;">🚢 DDG-42</button>
    <button id="dgm-inv-end" style="cursor:pointer;background:#991b1b;color:#fff;border:1px solid #f87171;border-radius:6px;padding:2px 7px;font:700 10.5px inherit;">✕ End</button>
  `;
  document.body.appendChild(invHud);
  const $invSec = invHud.querySelector("#dgm-inv-sec");
  const $invCnt = invHud.querySelector("#dgm-inv-cnt");

  function buildFriendlyTank() {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.72, metalness: 0.25 });
    const d = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.35, 6.8), m); hull.position.y = 1.05; g.add(hull);
    for (const sx of [-1.75, 1.75]) { const tr = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.1, 6.4), d); tr.position.set(sx, 0.58, 0); g.add(tr); }
    const tur = new THREE.Group(); tur.position.set(0, 2.05, -0.2);
    tur.add(new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.95, 3.6), m));
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.8, 8), d);
    bar.rotation.x = Math.PI / 2; bar.position.set(0, 0.1, 3.2); tur.add(bar);
    g.add(tur);
    g.userData = { turret: tur };
    return g;
  }

  function buildTroopMesh(side) {
    const g = new THREE.Group();
    const isAlly = side === "ally";
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.95, 0.34), new THREE.MeshStandardMaterial({ color: isAlly ? 0x16a34a : 0x991b1b, roughness: 0.8 }));
    body.position.y = 0.95; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshStandardMaterial({ color: isAlly ? 0x4ade80 : 0xef4444 }));
    head.position.y = 1.65; g.add(head);
    return g;
  }

  function spawnInvUnit(side, kind, x, z, sectorId, h = 0) {
    let mesh;
    if (kind === "tank") mesh = side === "ally" ? buildFriendlyTank() : EK.tankT90();
    else if (kind === "btr") mesh = EK.apcBTR82();
    else if (kind === "heli") mesh = EK.ka52();
    else if (kind === "air") mesh = side === "ally" ? EK.allyF14() : EK.su57();
    else mesh = side === "ally" ? buildTroopMesh(side) : EK.trooperRu();
    const y = kind === "air" ? rnd(120, 175) : kind === "heli" ? rnd(42, 68) : (islandHeight(x, z) ?? CITY_Y);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, h, 0, "YXZ");
    scene.add(mesh);
    const u = {
      side, kind, sectorId, mesh, x, y, z, h,
      hp: kind === "tank" ? 110 : kind === "btr" ? 75 : kind === "air" ? 95 : kind === "heli" ? 120 : 28,
      maxHp: kind === "tank" ? 110 : kind === "btr" ? 75 : kind === "air" ? 95 : kind === "heli" ? 120 : 28,
      dead: false, fireCd: rnd(1.0, 2.8), ang: rnd(0, 6.28),
      lockLabel: side === "enemy" ? `[TOMATO ${kind.toUpperCase()}] ${sectorId.toUpperCase()}` : null,
      lockCol: "#ef4444"
    };
    (side === "ally" ? INV.allies : INV.enemies).push(u);
    return u;
  }

  function clearInvasion() {
    for (const u of INV.allies.concat(INV.enemies)) scene.remove(u.mesh);
    for (const c of INV.craft) scene.remove(c.mesh);
    for (const s of INV.shots) scene.remove(s.mesh);
    INV.allies.length = 0; INV.enemies.length = 0; INV.craft.length = 0; INV.shots.length = 0;
    window.__dgmIslandBlips = [];
  }

  function updateInvHud() {
    if (!INV.active) { invHud.style.display = "none"; return; }
    invHud.style.display = "flex";
    $invSec.innerHTML = INV.sectors.map((s) =>
      `<span style="padding:2px 7px;border-radius:6px;font-size:11px;background:${s.done ? "#14532d" : "#450a0a"};color:${s.done ? "#4ade80" : "#fca5a5"};border:1px solid ${s.done ? "#4ade80" : "#ef4444"};">${s.done ? "✓" : "•"} ${s.name}</span>`
    ).join("");
    const aliveE = INV.enemies.filter((e) => !e.dead).length;
    $invCnt.textContent = INV.liberated ? "🏆 LIBERATED!" : `${aliveE} DEFENDERS · ${INV.kills} KILLS`;
  }

  function checkSectorCompletion() {
    if (!INV.active || INV.liberated) return;
    // Sector 1: Beachhead defenders cleared
    const beachAlive = INV.enemies.filter((e) => !e.dead && e.sectorId === "beach").length;
    if (!INV.sectors[0].done && beachAlive === 0) {
      INV.sectors[0].done = true;
      addCash(2500, "TOMATO BEACHHEAD SECURED");
      toast("🏖️ SECTOR 1 SECURED: TOMATOGRAD BEACHHEAD CAPTURED! +$2,500", "gold");
      if (window.DGM_COMMS) window.DGM_COMMS.say("BRINE ACTUAL", "Beachhead is ours! Armor rolling down Lenin-Tomato Ave into Downtown Tomatograd!", "ally", 4.5);
    }
    // Sector 2: Tomatograd Downtown defenders cleared -> Raise Dilly Pickle Flag!
    const cityAlive = INV.enemies.filter((e) => !e.dead && e.sectorId === "city").length;
    if (!INV.sectors[1].done && cityAlive === 0) {
      INV.sectors[1].done = true;
      if (pickleFlagMesh) {
        pickleFlagMesh.material.map = pickleFlagMesh.userData.pickleFlagTex;
        pickleFlagMesh.material.needsUpdate = true;
      }
      addCash(3500, "TOMATOGRAD LIBERATED");
      toast("🥒 SECTOR 2 SECURED: DILLY FLAG RAISED OVER RED KETCHUP SQUARE! +$3,500", "gold");
      if (window.DGM_COMMS) window.DGM_COMMS.say("BRINE ACTUAL", "Red Ketchup Square captured — Pickle Flag flying over the Ministry of Marinara!", "gold", 4.8);
    }
    // Sector 3: Tomatobyl Reactor #4 defenders cleared OR Unit 4 Meltdown triggered!
    const reacAlive = INV.enemies.filter((e) => !e.dead && e.sectorId === "reactor").length;
    if (!INV.sectors[2].done && (reacAlive === 0 || REACTOR_STATE.melted)) {
      INV.sectors[2].done = true;
      addCash(4000, "TOMATOBYL REACTOR #4 SECURED");
      toast("☢️ SECTOR 3 SECURED: TOMATOBYL CHERNOBYL REACTOR #4 NEUTRALIZED! +$4,000", "gold");
    }
    // Sector 4: Tomato Piss Nuke Plant destroyed OR Crater defenders wiped!
    const storyDestroyed = window.DGM_STORY && window.DGM_STORY.state && window.DGM_STORY.state.plantDestroyed;
    const nukeAlive = INV.enemies.filter((e) => !e.dead && e.sectorId === "nuke").length;
    if (!INV.sectors[3].done && (storyDestroyed || nukeAlive === 0)) {
      INV.sectors[3].done = true;
      addCash(4000, "PISS NUKE CRATER CAPTURED");
      toast("☢️ SECTOR 4 SECURED: TOMATO PISS NUKE CRATER NEUTRALIZED! +$4,000", "gold");
    }

    if (INV.sectors.every((s) => s.done)) {
      INV.liberated = true;
      addCash(20000, "TOMATO ISLAND LIBERATED");
      if (splash) splash("🏆 TOMATO ISLAND LIBERATED!", "TOMATOGRAD · TOMATOBYL REACTOR #4 · PISS NUKE CONQUERED!", "+$20,000 SUPREME CONQUEROR BONUS!", 5.0);
      toast("🏆 VICTORY!! TOMATO ISLAND BELONGS TO THE PICKLE REPUBLIC! +$20,000", "gold");
      if (window.DGM_COMMS) window.DGM_COMMS.say("ADMIRAL BRINE", "Tomato Island has fallen! From Red Ketchup Square to Chernobyl Reactor #4 — total Pickle supremacy! +$20,000!", "gold", 6.0);
    }
    updateInvHud();
  }

  function deployOnIsland(mode = "tank") {
    if (C.mode !== "game") startGame();
    if (mode === "foot") {
      if (EXP.veh) exitVehicle(true);
      avatarOnFoot(BEACH.x, BEACH.z + 8, 0);
      D.y = groundH(BEACH.x, BEACH.z + 8);
      camState.init = false;
      toast("🏖️ LANDED ON TOMATO ISLAND BEACHHEAD!", "gold");
    } else if (mode === "tank" && window.DGM_MIL && window.DGM_MIL.vehs && window.DGM_MIL.vehs.tank) {
      const t = window.DGM_MIL.vehs.tank;
      t.x = 650; t.z = 1170; t.y = groundH(650, 1170); t.h = 0; t.speed = 0; t.ammo = 40;
      boardVehicle("tank");
      toast("🪖 BRINEBREAKER MBT DEPLOYED ON TOMATO BEACHHEAD!", "gold");
    } else if (mode === "apache" && window.DGM_WARSHIPS && window.DGM_WARSHIPS.vehs.apache) {
      const a = window.DGM_WARSHIPS.vehs.apache;
      a.x = 635; a.y = 48; a.z = 1040; a.h = 0; a.speed = 24;
      boardVehicle("apache");
      toast("🚁 AH-64D PICKLE APACHE INBOUND ON TOMATOGRAD!", "gold");
    } else if (mode === "f14" && window.DGM_MIL && window.DGM_MIL.vehs && window.DGM_MIL.vehs.f14) {
      const f = window.DGM_MIL.vehs.f14;
      f.x = 520; f.y = 145; f.z = 820; f.h = 0.22; f.onGround = false; f.gear = 0; f.gearT = 0; f.vel.set(22, 0, 92); f.ammoMsl = 8; f.ammoGun = 900;
      boardVehicle("f14");
      toast("🛩️ F-14D TOMCAT LINED UP ON TOMATO ISLAND!", "gold");
    } else if (mode === "b2" && window.DGM_WARSHIPS && window.DGM_WARSHIPS.vehs.b2) {
      const b = window.DGM_WARSHIPS.vehs.b2;
      b.x = 760; b.y = 165; b.z = 920; b.h = 0; b.speed = 86; b.bombs = 18;
      boardVehicle("b2");
      toast("🖤 B-2 SPIRIT STEALTH BOMBER ON BOMBING RUN OVER TOMATO ISLAND!", "gold");
    } else if (mode === "destroyer" && window.DGM_WARSHIPS && window.DGM_WARSHIPS.vehs.destroyer) {
      const d = window.DGM_WARSHIPS.vehs.destroyer;
      d.x = 640; d.z = 995; d.h = 0.1; d.speed = 8;
      boardVehicle("destroyer");
      toast("🚢 USS DILL BURKE ON SHORE-BOMBARDMENT STATION OFF TOMATO ISLAND!", "gold");
    }
    worldLoad();
  }

  function startInvasion(deployMode = "tank") {
    if (C.mode !== "game") startGame();
    if (window.DGM_BATTLE && window.DGM_BATTLE.state && window.DGM_BATTLE.state.active) window.DGM_BATTLE.stop();
    clearInvasion();
    INV.prevNoHeat = !!W.noHeat;
    W.noHeat = true; W.stars = 0; W.heat = 0;
    if (Array.isArray(cops) && removeCop) { while (cops.length > 0) removeCop(cops[0]); }

    INV.active = true;
    INV.liberated = false;
    INV.kills = 0;
    REACTOR_STATE.hp = REACTOR_STATE.maxHp;
    REACTOR_STATE.melted = false;
    if (sarcRoofDamage) sarcRoofDamage.visible = false;
    if (cherenkovBeam) cherenkovBeam.scale.set(1, 1, 1);
    if (cherenkovBeamMat) cherenkovBeamMat.opacity = 0.72;
    if (pickleFlagMesh) {
      pickleFlagMesh.material.map = pickleFlagMesh.userData.tomatoFlagTex;
      pickleFlagMesh.material.needsUpdate = true;
    }
    for (const s of INV.sectors) s.done = false;

    // 3 Dilly Amphibious Landing Craft storming onto Tomato Island's North Beach!
    for (let i = 0; i < 3; i++) {
      const lx = 595 + i * 55;
      const lm = EK.landingCraft();
      lm.position.set(lx, -0.45, 1045 + i * 16);
      lm.rotation.set(0, 0, 0, "YXZ"); // facing South (+Z) onto Tomato Beach!
      scene.add(lm);
      INV.craft.push({ mesh: lm, x: lx, z: 1045 + i * 16, tz: 1134, unloaded: false });
    }

    // Dilly Vanguard already establishing the beachhead + friendly air cover!
    spawnInvUnit("ally", "tank", 622, 1172, "beach", 0.1);
    spawnInvUnit("ally", "tank", 682, 1172, "beach", -0.1);
    for (let i = 0; i < 5; i++) spawnInvUnit("ally", "troop", 605 + i * 24, 1184, "beach", 0);
    spawnInvUnit("ally", "air", 540, 1240, "city", 0.4);
    spawnInvUnit("ally", "air", 820, 1340, "reactor", -0.5);

    // Sector 1 — Beachhead Defenders
    spawnInvUnit("enemy", "tank", 595, 1208, "beach", Math.PI);
    spawnInvUnit("enemy", "btr", 712, 1208, "beach", Math.PI);
    for (let i = 0; i < 4; i++) spawnInvUnit("enemy", "troop", 585 + i * 42, 1196, "beach", Math.PI);

    // Sector 2 — Tomatograd Downtown Garrison (Red Ketchup Square)
    spawnInvUnit("enemy", "tank", 608, 1292, "city", Math.PI);
    spawnInvUnit("enemy", "tank", 672, 1318, "city", Math.PI);
    spawnInvUnit("enemy", "btr", 582, 1335, "city", Math.PI);
    spawnInvUnit("enemy", "btr", 695, 1272, "city", Math.PI);
    for (let i = 0; i < 5; i++) spawnInvUnit("enemy", "troop", 600 + i * 18, 1308, "city", Math.PI);

    // Sector 3 — Tomatobyl Chernobyl Reactor #4 Garrison
    spawnInvUnit("enemy", "tank", 860, 1236, "reactor", Math.PI);
    spawnInvUnit("enemy", "btr", 955, 1234, "reactor", Math.PI);
    spawnInvUnit("enemy", "heli", 925, 1330, "reactor", Math.PI);
    for (let i = 0; i < 3; i++) spawnInvUnit("enemy", "troop", 885 + i * 28, 1244, "reactor", Math.PI);

    // Sector 4 — Tomato Piss Nuke Crater Defenders + 5th-Gen Su-57 Patrol!
    spawnInvUnit("enemy", "tank", 745, 1515, "nuke", Math.PI);
    spawnInvUnit("enemy", "btr", 825, 1525, "nuke", Math.PI);
    spawnInvUnit("enemy", "air", 785, 1550, "nuke", Math.PI);

    setWaypoint(SQUARE.x, SQUARE.z);
    deployOnIsland(deployMode);
    updateInvHud();
    if (splash) splash("INVADE TOMATO ISLAND!", "CAPTURE TOMATOGRAD · BREACH REACTOR #4 · DESTROY PISS NUKE", "", 2.6);
    if (window.DGM_COMMS) window.DGM_COMMS.say("ADMIRAL BRINE", "All units, storm Tomato Island! Capture Tomatograd, crack Chernobyl Reactor #4, and vaporize the Piss Nuke Plant!", "gold", 5.5);
  }

  function stopInvasion() {
    if (!INV.active) return;
    INV.active = false;
    W.noHeat = INV.prevNoHeat;
    clearInvasion();
    updateInvHud();
    toast("🏳️ TOMATO ISLAND INVASION ENDED", "gold");
  }

  function damageInvUnit(u, dmg) {
    if (u.dead) return;
    u.hp -= dmg;
    emitSparks(u.x, u.y + 1.5, u.z, 8);
    if (u.hp > 0) return;
    u.dead = true;
    scene.remove(u.mesh);
    if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.boom(u.x, u.y + 1.5, u.z, u.kind === "troop" ? 0.55 : 1.15);
    else sfxBoom(0.8);
    if (u.side === "enemy") {
      INV.kills++;
      const rew = u.kind === "air" || u.kind === "heli" ? 900 : u.kind === "tank" ? 500 : u.kind === "btr" ? 350 : 120;
      addCash(rew, `TOMATO ${u.kind.toUpperCase()} DESTROYED`);
      checkSectorCompletion();
    }
  }

  // Expose live combat targeting & hit hooks for F-14D, Tank, Apache, B-2, Destroyer & Battle!
  window.__dgmIslandTargets = () => {
    const out = [];
    if (!REACTOR_STATE.melted) {
      out.push({
        x: REACTOR.x, y: CITY_Y + 28, z: REACTOR.z, dead: false, kind: "structure",
        lockLabel: "[REACTOR] TOMATOBYL UNIT 4 (CHERNOBYL)", lockCol: "#38bdf8"
      });
    }
    for (const e of INV.enemies) if (!e.dead) out.push(e);
    return out;
  };

  window.__dgmIslandHitPoint = (x, y, z, rTank, rJet, dmg) => {
    if (!REACTOR_STATE.melted && Math.hypot(x - REACTOR.x, z - REACTOR.z) < 32 && y >= CITY_Y && y <= CITY_Y + 46) {
      damageChernobylReactor(dmg);
      return true;
    }
    for (const e of INV.enemies) {
      if (e.dead) continue;
      const rad = e.kind === "air" || e.kind === "heli" ? rJet + 7 : e.kind === "troop" ? rTank + 1.5 : rTank + 3.5;
      if (Math.hypot(e.x - x, e.z - z) < rad && Math.abs((e.y + 1.5) - y) < (e.kind === "air" || e.kind === "heli" ? 12 : 6)) {
        damageInvUnit(e, dmg);
        return true;
      }
    }
    return false;
  };

  window.__dgmIslandHitArea = (x, y, z, radius, dmg) => {
    if (!REACTOR_STATE.melted && Math.hypot(x - REACTOR.x, z - REACTOR.z) < radius + 34 && Math.abs((CITY_Y + 24) - y) < radius + 30) {
      damageChernobylReactor(dmg);
    }
    for (const e of INV.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.y - y, e.z - z);
      if (d < radius + 7) damageInvUnit(e, dmg * (1 - d / (radius + 14)));
    }
  };

  // Wire Island HUD buttons
  invHud.querySelector("#dgm-inv-tank").onclick = (e) => { e.stopPropagation(); deployOnIsland("tank"); };
  invHud.querySelector("#dgm-inv-ap").onclick = (e) => { e.stopPropagation(); deployOnIsland("apache"); };
  invHud.querySelector("#dgm-inv-f14").onclick = (e) => { e.stopPropagation(); deployOnIsland("f14"); };
  invHud.querySelector("#dgm-inv-b2").onclick = (e) => { e.stopPropagation(); deployOnIsland("b2"); };
  invHud.querySelector("#dgm-inv-ddg").onclick = (e) => { e.stopPropagation(); deployOnIsland("destroyer"); };
  invHud.querySelector("#dgm-inv-end").onclick = (e) => { e.stopPropagation(); stopInvasion(); };

  // Add Tomato Island & Invasion buttons cleanly to Explore Menu -> Military section!
  (() => {
    const menu = document.getElementById("dgm-exp-menu");
    if (!menu) return;
    const h4 = [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
    const grid = h4 && h4.nextElementSibling;
    if (!grid) return;
    const mk = (txt, fn, bg) => {
      const b = document.createElement("button");
      b.className = "dgm-btn"; b.textContent = txt;
      if (bg) { b.style.background = bg; b.style.borderColor = "#f87171"; }
      b.onclick = (e) => { e.stopPropagation(); toggleMenu(false); fn(); };
      grid.appendChild(b);
    };
    mk("🍅 Invade Tomato Island!", () => startInvasion("tank"), "rgba(153,27,27,0.55)");
    mk("☢️ Visit Tomatobyl Reactor #4", () => {
      if (C.mode !== "game") startGame();
      if (EXP.veh) exitVehicle(true);
      avatarOnFoot(880, 1236, 0.35);
      D.y = groundH(880, 1236);
      camState.init = false;
      worldLoad();
      toast("☢️ TOMATOBYL CHERNOBYL NPP · 3.6 ROENTGEN — NOT GREAT, NOT TERRIBLE", "gold");
    });
    mk("🏖️ Visit Tomatograd City", () => deployOnIsland("foot"));
  })();

  // -------------------------------------------------------------------
  // 8. PER-FRAME ANIMATION, GEIGER COUNTER & INVASION AI LOOP
  // -------------------------------------------------------------------
  const shotGeo = new THREE.BoxGeometry(0.22, 0.22, 2.4);
  const allyShotMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });
  const enemyShotMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, toneMapped: false });

  function updateTomatoIsland(dt) {
    const t = C.gameTime || 0;
    // Animate Pripyat Ferris Wheel creaking slowly + surf foam pulse + Cherenkov beam flicker
    if (pripyatWheel) {
      pripyatWheel.rotation.z += dt * 0.08;
      for (const g of pripyatWheel.userData.gonds) g.rotation.z = -pripyatWheel.rotation.z;
    }
    if (islandGroup.userData.surfMat) {
      islandGroup.userData.surfMat.opacity = 0.34 + 0.14 * Math.sin(t * 2.1);
    }
    if (cherenkovBeamMat) {
      const baseOp = REACTOR_STATE.melted ? 0.94 : 0.66;
      cherenkovBeamMat.opacity = baseOp + Math.sin(t * 7.5) * 0.08;
    }
    if (REACTOR_STATE.hitCd > 0) REACTOR_STATE.hitCd = Math.max(0, REACTOR_STATE.hitCd - dt);

    // Rising blue-white ionizing steam from Unit 4 open reactor core!
    if (Math.random() < dt * (REACTOR_STATE.melted ? 22 : 9)) {
      spawnQ(0, REACTOR.x + rnd(-8, 8), CITY_Y + 36, REACTOR.z + rnd(-8, 8), rnd(-2, 2), rnd(9, 18), rnd(-2, 2), 3.4, 8.2, 0.36, 0.86, 1.0, -0.7, 2.6);
    }
    // Dynamic glow beacons (skyline red star, VT-2 chimney strobe, Cherenkov core!)
    for (const [bx, by, bz, r, g, b] of cityBeacons) {
      dynGlow.add(bx, by, bz, r, g, b, 5.2, 0.85);
    }
    dynGlow.add(REACTOR.x, CITY_Y + 38, REACTOR.z, 0.22, 0.82, 1.0, REACTOR_STATE.melted ? 24 : 14, 0.95);

    // Live Geiger Counter HUD & Audio whenever player is near Tomatobyl Chernobyl Reactor #4!
    const pv = EXP.veh;
    const px = pv ? pv.x : (D.onFoot ? D.x : P.x);
    const py = pv ? pv.y : (D.onFoot ? D.y : P.y);
    const pz = pv ? pv.z : (D.onFoot ? D.z : P.z);
    const distR = Math.hypot(px - REACTOR.x, pz - REACTOR.z);
    if (C.mode === "game" && !window.__dgmStoryTrailerActive && distR < 260) {
      geigerHud.style.display = "block";
      const prox = clamp(1 - distR / 260, 0, 1);
      const roent = REACTOR_STATE.melted ? 15000 : distR < 52 ? (3.6 + prox * 1240) : (0.4 + prox * 3.5);
      REACTOR_STATE.roentgen = roent;
      if (REACTOR_STATE.melted || roent > 50) {
        $gVal.textContent = `${Math.round(roent).toLocaleString()} ROENTGEN!!`;
        $gVal.style.color = "#ef4444";
        $gStat.textContent = "CORE EXPOSED"; $gStat.style.color = "#ef4444";
        $gSub.textContent = REACTOR_STATE.melted ? "Unit 4 Meltdown! Definitely terrible!" : "High radiation over exposed graphite core!";
      } else {
        $gVal.textContent = `${Math.min(3.6, roent).toFixed(1)} ROENTGEN`;
        $gVal.style.color = "#fde047";
        $gStat.textContent = roent >= 3.2 ? "MAXED AT 3.6" : "ELEVATED"; $gStat.style.color = "#facc15";
        $gSub.textContent = "Not great, not terrible.";
      }
      REACTOR_STATE.geigerCd -= dt;
      if (REACTOR_STATE.geigerCd <= 0) {
        playGeigerClick();
        REACTOR_STATE.geigerCd = REACTOR_STATE.melted ? rnd(0.03, 0.08) : lerp(0.45, 0.06, prox);
      }
    } else {
      geigerHud.style.display = "none";
    }

    // Step Playable "Invade Tomato Island!" Combat & Landing Craft
    if (!INV.active) return;

    // 1. Landing craft steam South onto Tomato Beach and deploy reinforcements!
    for (const lc of INV.craft) {
      if (!lc.unloaded) {
        lc.z = Math.min(lc.tz, lc.z + 18 * dt);
        lc.mesh.position.set(lc.x, -0.45 + Math.sin(t * 2.5 + lc.x) * 0.14, lc.z);
        if (Math.random() < dt * 10) spawnQ(0, lc.x, 0.2, lc.z - 14, rnd(-1, 1), 0.6, -4, 1.8, 3.2, 0.9, 0.96, 1, 0, 1.0);
        if (lc.z >= lc.tz - 0.5) {
          lc.unloaded = true;
          spawnInvUnit("ally", "tank", lc.x, lc.z + 24, "city", 0);
          spawnInvUnit("ally", "troop", lc.x - 6, lc.z + 20, "city", 0);
          spawnInvUnit("ally", "troop", lc.x + 6, lc.z + 20, "city", 0);
          toast("🚤 DILLY LANDING CRAFT BEACHED ON TOMATO ISLAND — REINFORCEMENTS STORMING ASHORE!", "gold");
        }
      }
    }

    // 2. Step Ally & Enemy AI units (advance toward active enemy targets & exchange cannon/tracer fire!)
    const allUnits = INV.allies.concat(INV.enemies);
    for (const u of allUnits) {
      if (u.dead) continue;
      const foes = u.side === "ally" ? INV.enemies : INV.allies;
      let nearest = null, bestD = 9999;
      for (const f of foes) {
        if (f.dead) continue;
        const d = Math.hypot(f.x - u.x, f.z - u.z);
        if (d < bestD) { bestD = d; nearest = f; }
      }
      if (u.kind === "air" || u.kind === "heli") {
        u.ang += dt * (u.kind === "air" ? 0.42 : 0.65);
        const rad = u.kind === "air" ? 210 : 88;
        const cx = u.sectorId === "reactor" ? REACTOR.x : u.sectorId === "nuke" ? PLANT.x : SQUARE.x;
        const cz = u.sectorId === "reactor" ? REACTOR.z : u.sectorId === "nuke" ? PLANT.z : SQUARE.z;
        const nx = cx + Math.cos(u.ang) * rad, nz = cz + Math.sin(u.ang) * rad;
        u.h = Math.atan2(nx - u.x, nz - u.z);
        u.x = lerp(u.x, nx, Math.min(1, dt * 2.5));
        u.z = lerp(u.z, nz, Math.min(1, dt * 2.5));
        u.mesh.position.set(u.x, u.y, u.z);
        u.mesh.rotation.set(0, u.h, u.kind === "air" ? -0.35 : 0.12, "YXZ");
        if (u.mesh.userData && u.mesh.userData.rotors) {
          for (const r of u.mesh.userData.rotors) r.rotation.y += dt * 18;
        }
      } else if (nearest) {
        const dx = nearest.x - u.x, dz = nearest.z - u.z;
        const wantH = Math.atan2(dx, dz);
        u.h += wrapA(wantH - u.h) * Math.min(1, dt * 3.5);
        const stopD = u.kind === "troop" ? 36 : 58;
        if (bestD > stopD) {
          const spd = u.kind === "troop" ? 5.2 : 9.0;
          const nx = u.x + Math.sin(u.h) * spd * dt;
          const nz = u.z + Math.cos(u.h) * spd * dt;
          const nh = islandHeight(nx, nz);
          if (nh != null && nh > 0.4 && nh < 18) { u.x = nx; u.z = nz; u.y = nh; }
        }
        u.mesh.position.set(u.x, u.y, u.z);
        u.mesh.rotation.set(0, u.h, 0, "YXZ");
      }

      // Exchange visible tracer & shell fire!
      u.fireCd -= dt;
      if (nearest && bestD < 260 && u.fireCd <= 0) {
        u.fireCd = u.kind === "troop" ? rnd(0.9, 1.8) : rnd(1.8, 3.2);
        const sm = new THREE.Mesh(shotGeo, u.side === "ally" ? allyShotMat : enemyShotMat);
        const sy = u.y + (u.kind === "air" ? -1 : 2.1);
        sm.position.set(u.x, sy, u.z);
        const dx = nearest.x - u.x, dy = (nearest.y + 1.5) - sy, dz = nearest.z - u.z;
        const L = Math.hypot(dx, dy, dz) || 1;
        const spd = 165;
        sm.lookAt(nearest.x, nearest.y + 1.5, nearest.z);
        scene.add(sm);
        INV.shots.push({
          mesh: sm, side: u.side, x: u.x, y: sy, z: u.z,
          vx: dx / L * spd, vy: dy / L * spd, vz: dz / L * spd,
          dmg: u.kind === "tank" ? 26 : u.kind === "air" ? 22 : 10, life: 2.2
        });
      }
    }

    // 3. Step live tracers
    for (let i = INV.shots.length - 1; i >= 0; i--) {
      const s = INV.shots[i];
      s.life -= dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.mesh.position.set(s.x, s.y, s.z);
      let hit = false;
      const foes = s.side === "ally" ? INV.enemies : INV.allies;
      for (const f of foes) {
        if (f.dead) continue;
        if (Math.hypot(f.x - s.x, f.z - s.z) < 4.5 && Math.abs((f.y + 1.4) - s.y) < 4.5) {
          damageInvUnit(f, s.dmg);
          hit = true;
          break;
        }
      }
      if (hit || s.life <= 0) { scene.remove(s.mesh); INV.shots.splice(i, 1); }
    }

    // 4. Sync Minimap & Big Map blips + sector state!
    const blips = [];
    for (const s of INV.sectors) if (!s.done) blips.push({ x: s.x, z: s.z, col: "#facc15", r: 6.4, pulse: true, shape: "star" });
    for (const u of INV.allies) if (!u.dead) blips.push({ x: u.x, z: u.z, side: "ally", col: "#22c55e", r: u.kind === "air" ? 5.6 : 4.2, shape: u.kind === "tank" ? "sq" : "star" });
    for (const u of INV.enemies) if (!u.dead) blips.push({ x: u.x, z: u.z, side: "enemy", col: "#ef4444", r: u.kind === "air" ? 5.8 : 4.5, pulse: u.kind !== "troop", shape: u.kind === "tank" ? "sq" : "star" });
    window.__dgmIslandBlips = blips;
    checkSectorCompletion();
    updateInvHud();
  }

  // Chain cleanly onto __dgmUpdateExp!
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    updateTomatoIsland(dt);
  };

  window.DGM_TOMATO_ISLAND = {
    center: CENTER,
    beach: BEACH,
    square: SQUARE,
    reactor: REACTOR,
    chimney: CHIMNEY,
    plant: PLANT,
    airstrip: AIRSTRIP,
    heightAt: islandHeight,
    districtAt,
    startInvasion,
    stopInvasion,
    deployOnIsland,
    damageReactor: damageChernobylReactor,
    get state() {
      return {
        invasionActive: INV.active,
        liberated: INV.liberated,
        sectorsDone: INV.sectors.filter((s) => s.done).length,
        alliesAlive: INV.allies.filter((u) => !u.dead).length,
        enemiesAlive: INV.enemies.filter((u) => !u.dead).length,
        kills: INV.kills,
        reactorHp: Math.round(REACTOR_STATE.hp),
        reactorMelted: REACTOR_STATE.melted,
        roentgen: +REACTOR_STATE.roentgen.toFixed(1)
      };
    }
  };

  console.info("[dgm-tomato-island] Isla Tomatograd (Tomato City), Tomatobyl Chernobyl Reactor #4 & Island Invasion Mode ready!");
}

if (window.DGM_CORE) initTomatoIsland();
else window.addEventListener("dgm-core-ready", initTomatoIsland, { once: true });
