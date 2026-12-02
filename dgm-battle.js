// =====================================================================
// DILLY GONE MAD — ENHANCED COMBINED-ARMS INVASION MODE & DILLY'S NAVY
//  - Disables patrolling cops & wanted level automatically during war!
//  - Permanent 3D Naval Station Brine Point ("Dilly's Naval Base") on
//    the west coast (-1260, 365) with docked Dill Burke BRINEGIS Destroyer
//    DNS Dill Burke (PD-42) + 2 Guided-Missile Frigates — callable into
//    battle anytime for a Vertical-Launch Dillahawk Cruise Missile Salvo!
//  - High-Detail Invasion Army: PM-1 Brinebreaker Tanks, TR-90 ERA Tanks
//    (with Shtomato eyes & Turret Toss), 8x8 TBR-82 APCs, Amphibious Water
//    Landing Craft storming Pepino Beach with lowering bow ramps, plus
//    Tomatograd Tk-35 Flankenstein & Tk-57 Phantomato Stealth Fighters!
//  - Enemy Invasion Navy Offshore: Admiral Ketchupov Ski-Jump Carrier,
//    2 Saucepan Guided-Missile Destroyers, & Colossal Tomatograd Octomato-class
//    Ballistic Missile Submarine (Project 94-T) launching SLBMs!
//  - Dramatic Sinking of DNS Gherkin PCV-69 under enemy naval barrage
//    (cleanly refloated when Invasion Mode ends)!
// =====================================================================

const EK_MOD = await import("./dgm-enemy-models.js" + new URL(import.meta.url).search);

function initBattleMode() {
  const C = window.DGM_CORE;
  if (!C || window.__dgmBattleReady) return;
  window.__dgmBattleReady = true;

  const {
    THREE, scene, EXP, D, P, PROJ, W, AU, cops, camState,
    groundH, solidAt, toast, splash, subtitle, addCash, spawnQ, emitSmoke, emitSparks,
    dynGlow, sfxBoom, sfxGun, sfxCrash, noiseHit, tone, removeCop, toggleMenu, avatarOnFoot,
    MX, G, merge, MAP_POIS, WMAP, WMAPCV, clamp, lerp, wrapA
  } = C;

  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const EK = EK_MOD.makeEnemyKit(C); // high-detail enemy force models (dgm-enemy-models.js)
  const rnd = (a, b) => a + Math.random() * (b - a);

  const unitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.30 });
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.62 });
  const radarMat = new THREE.MeshStandardMaterial({ color: 0xb8c4d4, roughness: 0.35, metalness: 0.65 });
  const glowGreen = new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });
  const glowRed = new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false });
  const glowGold = new THREE.MeshBasicMaterial({ color: 0xfacc15, toneMapped: false });
  const glowCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  const glowBurn = new THREE.MeshBasicMaterial({ color: 0xffa63d, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

  function makeBoardTex(txt, sub, bg = "#0f172a", border = "#facc15", fg = "#ffffff", w = 512, h = 192) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = border; ctx.lineWidth = 10; ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = fg;
    ctx.font = `900 ${sub ? 54 : 118}px 'Barlow Condensed', Impact, sans-serif`;
    ctx.fillText(txt, w / 2, sub ? h * 0.38 : h * 0.53, w - 36);
    if (sub) {
      ctx.fillStyle = border;
      ctx.font = "800 32px 'Barlow Condensed', sans-serif";
      ctx.fillText(sub, w / 2, h * 0.74, w - 36);
    }
    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  // -------------------------------------------------------------------
  // 1. HIGH-DETAIL GROUND, AMPHIBIOUS & AIR INVASION UNIT BUILDERS
  // -------------------------------------------------------------------
  function buildBattleTank(side) {
    if (side !== "ally") return EK.tankT90();
    if (EK.real) return EK.real.allyTank(); // realistic allied MBT (dgm-real-models.js)
    const root = new THREE.Group();
    const cHull = 0x2d5e31, cTrim = 0xfacc15, cSkirt = 0x234727, cDark = 0x16191e;
    const hp = [
      [G.box, MX(0, 0.92, 0, 0, 0, 0, 3.65, 0.98, 7.2), cHull],
      [G.box, MX(0, 1.05, 3.35, 0.42, 0, 0, 3.45, 0.56, 1.45), cHull],
      [G.box, MX(0, 1.38, -2.6, 0, 0, 0, 3.1, 0.28, 1.6), 0x1f252c],
      [G.box, MX(0, 1.54, -2.55, 0, 0, 0, 2.8, 0.14, 0.7), cTrim],
      [G.box, MX(-1.86, 0.62, 0, 0, 0, 0, 0.54, 0.88, 7.0), cDark],
      [G.box, MX(1.86, 0.62, 0, 0, 0, 0, 0.54, 0.88, 7.0), cDark],
      [G.box, MX(-1.95, 0.92, 0, 0, 0, 0, 0.18, 0.52, 6.9), cSkirt],
      [G.box, MX(1.95, 0.92, 0, 0, 0, 0, 0.18, 0.52, 6.9), cSkirt]
    ];
    for (let i = 0; i < 7; i++) {
      const wz = -2.6 + i * (5.2 / 6);
      for (const s of [-1, 1]) hp.push([G.cyl, MX(s * 1.88, 0.48, wz, 0, 0, Math.PI / 2, 0.42, 0.42, 0.42), 0x262c34]);
    }
    const hullM = new THREE.Mesh(merge(hp), unitMat);
    hullM.castShadow = true; hullM.receiveShadow = true;
    root.add(hullM);

    const turret = new THREE.Group();
    turret.position.set(0, 1.52, 0.1);
    root.add(turret);
    const tp = [
      // PM-1 Brinebreaker angular composite wedge turret + bustle rack + CITV + .50 cal!
      [G.box, MX(0, 0.46, -0.2, 0, 0, 0, 2.95, 0.84, 3.9), 0x346f38],
      [G.box, MX(-0.82, 0.48, 1.75, 0, -0.32, 0, 1.25, 0.78, 1.15), 0x3b7d40],
      [G.box, MX(0.82, 0.48, 1.75, 0, 0.32, 0, 1.25, 0.78, 1.15), 0x3b7d40],
      [G.box, MX(0, 0.56, -2.55, 0, 0, 0, 2.5, 0.56, 0.95), 0x1e293b],
      [G.box, MX(0, 0.92, -0.4, 0, 0, 0, 1.7, 0.16, 1.4), 0xfacc15],
      [G.cyl, MX(0.7, 1.08, -0.2, 0, 0, 0, 0.38, 0.38, 0.38), 0x264d29],
      [G.cyl, MX(0.7, 1.25, 0.55, Math.PI / 2, 0, 0, 0.05, 1.3, 0.05), 0x111827],
      [G.cyl, MX(0, 0.46, 3.55, Math.PI / 2, 0, 0, 0.13, 5.2, 0.13), 0x2f3742],
      [G.cyl, MX(0, 0.46, 2.75, Math.PI / 2, 0, 0, 0.21, 0.95, 0.21), 0x3b7d40]
    ];
    const turM = new THREE.Mesh(merge(tp), unitMat);
    turM.castShadow = true;
    turret.add(turM);

    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), glowGreen);
    badge.position.set(0, 4.3, 0);
    root.add(badge);
    root.userData = { turret, badge };
    return root;
  }

  function buildBattleAPC() {
    // High-Detail Tomatograd TBR-82 8x8 Amphibious Armored Personnel Carrier
    return EK.apcBTR82();
  }

  function buildLandingCraft() {
    // High-Detail Project 117-T "Salsa" Amphibious Water Landing Craft with hydraulic bow ramp
    return EK.landingCraft();
  }

  function buildTrooper(side) {
    if (side !== "ally") return EK.trooperRu();
    if (EK.real) return EK.real.trooper("ally"); // instanced allied infantry (dgm-real-models.js)
    const root = new THREE.Group();
    const body = new THREE.Mesh(merge([
      [G.box, MX(0, 1.12, 0, 0, 0, 0, 0.56, 0.72, 0.34), 0x16a34a],
      [G.box, MX(0, 1.15, -0.22, 0, 0, 0, 0.42, 0.48, 0.16), 0x14532d],
      [G.sph, MX(0, 1.66, 0, 0, 0, 0, 0.24, 0.25, 0.24), 0xe6b89c],
      [G.sph, MX(0, 1.74, 0, 0, 0, 0, 0.28, 0.2, 0.29), 0x84cc16],
      [G.box, MX(0.28, 1.12, 0.42, 0, 0, 0, 0.1, 0.12, 0.98), 0x18181b]
    ]), unitMat);
    body.castShadow = true;
    root.add(body);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.72, 0.2), new THREE.MeshStandardMaterial({ color: 0x1e3a28 }));
    legL.position.set(-0.15, 0.38, 0); root.add(legL);
    const legR = legL.clone(); legR.position.x = 0.15; root.add(legR);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), glowGreen);
    badge.position.set(0, 2.55, 0);
    root.add(badge);
    root.userData = { legL, legR, badge };
    return root;
  }

  function buildBattleJet(side, variant = "su35") {
    if (side !== "ally") {
      const isBomber = variant === "tu160";
      const j = isBomber ? EK.tu160() : variant === "su57" ? EK.su57() : EK.su35();
      const bd = new THREE.Object3D(); // (no floating marker — the lock-on HUD labels targets)
      bd.position.set(0, isBomber ? 8.2 : 4.4, 0);
      j.add(bd); j.userData.badge = bd;
      return j;
    }
    const j = variant === "f22" ? EK.allyF22() : EK.allyF14();
    const bd = new THREE.Object3D();
    bd.position.set(0, 4.4, 0);
    j.add(bd); j.userData.badge = bd;
    return j;
  }

  // -------------------------------------------------------------------
  // 2. WARSHIP BUILDERS (DILL BURKE, FRIGATE, SAUCEPAN, OCTOMATO-CLASS SUB, ADMIRAL KETCHUPOV!)
  // -------------------------------------------------------------------
  function buildDillyDestroyer(hullNum = "42", isFrigate = false) {
    if (EK.real) return EK.real.allyDestroyer(hullNum, isFrigate, isFrigate ? (hullNum === "18" ? "PICKLE SPEAR" : "BRINE FANG") : "DILL BURKE");
    // Dill Burke-Class BRINEGIS Guided-Missile Destroyer (DNS Dill Burke PD-42) or Guided-Missile Frigate!
    const sc = isFrigate ? 0.68 : 1.0;
    const root = new THREE.Group();
    const parts = [];
    const pb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => parts.push([G.box, MX(x * sc, y * sc, z * sc, rx, ry, rz, w * sc, h * sc, d * sc), col]);
    const pc = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0) => parts.push([G.cyl, MX(x * sc, y * sc, z * sc, rx, ry, rz, r * sc, h * sc, r * sc), col]);

    // Sleek stealth-flared haze-gray destroyer hull + crimson anti-fouling boot + sharp faceted knife-edge warship bow (+Z forward!)
    pb(0, 0.2, -2, 15.8, 3.0, 92, 0x8b1e1e);
    pb(0, 3.2, -2, 17.5, 4.4, 96, 0x677280);
    // Multi-step sharp raked warship bow prow (replaces round cone!)
    const bowSegs = [[48, 14.2, 13.0, 10], [56, 10.6, 9.6, 9], [63, 6.8, 6.0, 8], [69, 3.2, 2.6, 7], [73.5, 1.2, 1.0, 4.5]];
    for (const [bzp, bw, rbw, bd] of bowSegs) {
      pb(0, 3.35 + (bzp - 48) * 0.035, bzp, bw, 4.5 + (bzp - 48) * 0.05, bd, 0x677280);
      pb(0, 0.2, bzp - 1.5, rbw, 3.0, bd, 0x8b1e1e);
      pb(0, 5.75 + (bzp - 48) * 0.04, bzp, bw * 0.9, 0.35, bd, 0x3b4452);
    }
    for (const s of [-1, 1]) pb(s * 5.6, 4.1, 56, 0.65, 1.6, 1.2, 0x18181b); // bow anchor hawsepipes!
    pb(0, 5.6, -2, 16.5, 0.45, 96, 0x3b4452); // main weather deck

    // Forward 5-inch Pk 45 Stealth Deck Gun + Pk 41 VLS Dillahawk Cruise Missile Deck!
    pb(0, 6.8, 36, 3.4, 2.1, 4.2, 0x768291);
    pc(0, 7.1, 41.5, 0.22, 7.2, 0x374151, Math.PI / 2 - 0.14);
    pb(0, 6.0, 24, 9.2, 0.9, 12.5, 0x334155); // Pk 41 VLS Dillahawk launch cells!
    for (const gx of [-3, 0, 3]) for (const gz of [20, 24, 28]) pb(gx, 6.5, gz, 2.2, 0.15, 2.6, 0x475569);

    // Iconic Sloped Dill Burke BRINEGIS Deckhouse + Octagonal SPP-1 Phased-Array Radar Panels + Bridge Glass!
    pb(0, 10.6, 8, 13.6, 9.2, 24, 0x6e7a8a);
    pb(0, 14.2, 19.6, 11.4, 1.9, 0.35, 0x16384d); // panoramic bridge windows
    for (const sx of [-1, 1]) pb(sx * 6.85, 11.2, 13, 0.35, 4.2, 4.2, 0x94a3b8, 0, 0, 0); // BRINEGIS SPP-1 panels!
    // Twin angled stealth exhaust funnels + white Brinelanx CIWS!
    pb(0, 12.8, -7, 8.6, 7.4, 9.5, 0x5c6776, 0, -0.15);
    pb(0, 12.2, -20, 8.2, 6.8, 9.0, 0x5c6776, 0, -0.15);
    pc(0, 16.2, 16.5, 0.9, 2.0, 0xf8fafc); // forward CIWS dome
    // Aft Helicopter Hangar + Flight Deck with golden "H" + SH-60 Seahawk parked!
    pb(0, 8.4, -30, 12.2, 5.2, 14, 0x677280);
    pb(0, 5.9, -43, 14.5, 0.35, 16, 0x262d36);
    pb(0, 6.1, -43, 14.2, 0.1, 0.4, 0xfacc15);
    if (!isFrigate) {
      pb(0, 7.2, -43, 2.2, 1.8, 8.4, 0x475569); // SH-60 Seahawk fuselage
      pb(0, 8.4, -43, 9.2, 0.16, 0.65, 0x1e293b); // Seahawk rotor
    }
    // Tall angled BRINEGIS mast + yardarm!
    pc(0, 21.5, 5, 0.55, 15.5, 0x8a95a3, -0.14);
    pb(0, 22.5, 4.5, 10.5, 0.45, 0.9, 0x9aa4b2);

    const mesh = new THREE.Mesh(merge(parts), unitMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    root.add(mesh);

    const radar = new THREE.Mesh(new THREE.BoxGeometry(5.6 * sc, 0.85 * sc, 0.45 * sc), radarMat);
    radar.position.set(0, 29.2 * sc, 3.8 * sc);
    root.add(radar);

    // Hull number boards ("42" / "18" / "19") on both bow flanks!
    const numMat = new THREE.MeshBasicMaterial({ map: makeBoardTex(hullNum, "", "#475569", "#facc15", "#ffffff", 256, 160), side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(6.2 * sc, 3.6 * sc), numMat);
      b.position.set(s * 8.9 * sc, 3.8 * sc, 38 * sc);
      b.rotation.y = s * Math.PI / 2;
      root.add(b);
    }
    // Gherkin Navy green-gold flag
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.6 * sc, 2.6 * sc), new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }));
    flag.position.set(0, 26.2 * sc, 1.2 * sc);
    root.add(flag);

    root.userData = { radar, flag };
    return root;
  }

  function buildEnemyDestroyer(hullNum = "610") {
    // High-Detail Saucepan-Class Guided-Missile Destroyer (smooth flared hull, twin TK-130, quad Mosquitomato, Kt-27)
    return EK.sovremenny(hullNum);
  }

  function buildTyphoonSub() {
    // High-Detail Project 94-T Octomato-class Ballistic Missile Submarine ("RED OCTOMATO" TMK-28)
    return EK.typhoon();
  }

  function buildEnemyCarrier() {
    // High-Detail Admiral Ketchupov (TCV-063) Ketchupov-Class Ski-Jump Carrier with weathered deck texture
    return EK.ketchupov();
  }

  // -------------------------------------------------------------------
  // 3. PERMANENT 3D LANDMARK: NAVAL STATION BRINE POINT ("DILLY'S NAVAL BASE")
  //    West coast waterfront at x = -1260, z = 365 (with docked Destroyer & 2 Frigates!)
  // -------------------------------------------------------------------
  const NAVAL_BASE = { x: -1260, z: 365 };
  let baseRadar = null;
  {
    const bx = NAVAL_BASE.x, bz = NAVAL_BASE.z;
    const bp = [];
    const pb = (x, y, z, w, h, d, col, ry = 0) => bp.push([G.box, MX(x, y, z, 0, ry, 0, w, h, d), col]);
    const pc = (x, y, z, r, h, col) => bp.push([G.cyl, MX(x, y, z, 0, 0, 0, r, h, r), col]);

    // Waterfront concrete quay apron + 2 long deep-water naval piers extending south into the Pacific!
    pb(bx, 0.9, bz - 18, 175, 2.4, 52, 0x525a66);
    pb(bx, 2.15, bz - 18, 173, 0.15, 50, 0x3b424d);
    for (const px of [bx - 42, bx + 42]) {
      pb(px, 0.8, bz + 82, 22, 3.6, 158, 0x525b68); // heavy weathered concrete naval pier!
      pb(px, 2.66, bz + 82, 20.2, 0.12, 156, 0x424a56); // dark asphalt/concrete pier roadway
      // Crisp narrow yellow safety edge curbs along both sides + tip of each pier!
      for (const s of [-1, 1]) pb(px + s * 10.65, 2.68, bz + 82, 0.85, 0.18, 158, 0xfacc15);
      pb(px, 2.68, bz + 160.6, 22.2, 0.18, 0.9, 0xfacc15);
      // White roadway dashes down the center of the pier
      for (let dz = bz + 12; dz <= bz + 150; dz += 14) pb(px, 2.74, dz, 0.45, 0.06, 6.5, 0xe2e8f0);
      // Rubber fenders & mooring bollards along both pier sides
      for (let fz = bz + 15; fz <= bz + 152; fz += 18) {
        for (const s of [-1, 1]) {
          pb(px + s * 11.4, 1.4, fz, 0.8, 1.8, 2.4, 0x18181b);
          pc(px + s * 9.8, 3.1, fz, 0.45, 0.9, 0xfacc15);
        }
        // Overhead pier floodlight poles with lamp heads
        if ((fz - bz) % 36 < 18) {
          pc(px, 9.5, fz, 0.22, 14, 0x94a3b8);
          pb(px, 16.5, fz, 2.4, 0.45, 0.7, 0xfef08a);
        }
      }
    }
    // Shipyard Steel Gantry Crane on East Pier servicing DNS Dill Burke!
    pb(bx + 42, 10.5, bz + 52, 12, 0.9, 1.4, 0xeab308);
    for (const s of [-1, 1]) pb(bx + 42 + s * 5.4, 6.6, bz + 52, 1.1, 8.2, 1.4, 0xd97706);
    pb(bx + 35, 13.6, bz + 52, 22, 1.1, 1.2, 0xfacc15); // crane boom overhanging PD-42!

    // Naval Command HQ & Radar Tower + Munitions Depot + Green Navy Fuel Tanks + Helipad + Brine Shield Defense!
    pb(bx, 7.2, bz - 24, 34, 10.2, 20, 0x475569);
    pb(bx, 13.8, bz - 24, 18, 4.2, 12, 0x5c6776);
    pb(bx, 14.2, bz - 17.8, 15, 1.8, 0.3, 0x1e4d6b); // command tower windows
    pb(bx - 56, 5.2, bz - 22, 32, 6.2, 18, 0x3f4e3d); // munitions warehouse
    pb(bx + 54, 4.8, bz - 22, 28, 5.6, 16, 0x3b4450); // marine engineering hall
    for (const fx of [bx + 76, bx + 90]) pc(fx, 6.2, bz - 22, 5.2, 8.4, 0x22c55e); // Brine fuel silos
    // Naval Helipad with authentic dark tarmac pad + painted yellow "H" & border!
    pb(bx - 16, 2.25, bz - 4, 18, 0.25, 18, 0x1e293b);
    for (const s of [-1, 1]) {
      pb(bx - 16 + s * 8.4, 2.40, bz - 4, 0.6, 0.08, 17.4, 0xfacc15);
      pb(bx - 16, 2.40, bz - 4 + s * 8.4, 17.4, 0.08, 0.6, 0xfacc15);
      pb(bx - 16 + s * 3.0, 2.41, bz - 4, 1.2, 0.08, 8.2, 0xfacc15); // H uprights
    }
    pb(bx - 16, 2.41, bz - 4, 6.8, 0.08, 1.2, 0xfacc15); // H crossbar
    // Coastal Brine Shield SAM Battery guarding Dilly's Naval Base!
    pb(bx - 76, 3.2, bz + 2, 7.5, 2.4, 7.5, 0x2f5e31);
    pb(bx - 76, 5.6, bz + 2, 4.6, 3.2, 6.2, 0x3b7a3f, 0.2);

    const baseMesh = new THREE.Mesh(merge(bp), unitMat);
    baseMesh.castShadow = true; baseMesh.receiveShadow = true;
    baseMesh.matrixAutoUpdate = false; baseMesh.updateMatrix();
    scene.add(baseMesh);

    baseRadar = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.2, 0.55), radarMat);
    baseRadar.position.set(bx, 18.2, bz - 24);
    scene.add(baseRadar);

    // Illuminated Naval Station Entrance Billboard!
    const gateSign = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 11),
      new THREE.MeshBasicMaterial({
        map: makeBoardTex("⚓ NAVAL STATION BRINE POINT", "DILLY'S NAVY · HOME OF DNS DILL BURKE (PD-42)", "#0b2416", "#facc15", "#4ade80", 768, 192),
        side: THREE.DoubleSide
      })
    );
    gateSign.position.set(bx, 18.5, bz - 4);
    scene.add(gateSign);
    for (const sx of [-20, 20]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 16, 1.1), new THREE.MeshStandardMaterial({ color: 0x334155 }));
      p.position.set(bx + sx, 10, bz - 4);
      scene.add(p);
    }

    // Register walkable deck heights for Naval Station Brine Point quay & both piers!
    const prevDeckH = window.__dgmDeckH;
    window.__dgmDeckH = function (x, z, y) {
      let h = prevDeckH ? prevDeckH(x, z, y) : null;
      if (Math.abs(x - bx) <= 88 && z >= bz - 44 && z <= bz + 8) {
        const qh = 2.25;
        if (h == null || qh > h) h = qh;
      }
      if ((Math.abs(x - (bx - 42)) <= 11.5 || Math.abs(x - (bx + 42)) <= 11.5) && z >= bz + 3 && z <= bz + 162) {
        const ph = 2.75;
        if (h == null || ph > h) h = ph;
      }
      return h;
    };

    // Register Naval Station Brine Point on Big Map POI & Atlas!
    if (Array.isArray(MAP_POIS) && !MAP_POIS.some((p) => p[1] === "Dilly's Naval Base")) {
      MAP_POIS.push(["⚓", "Dilly's Naval Base", bx, bz, "#4ade80"]);
    }
    if (WMAPCV && WMAP) {
      const ctx = WMAPCV.getContext("2d");
      const wx = (x) => (x - WMAP.x0) / WMAP.S * WMAPCV.width;
      const wz = (z) => (z - WMAP.z0) / WMAP.S * WMAPCV.height;
      ctx.save();
      ctx.fillStyle = "#4ade80";
      ctx.fillRect(wx(bx - 60), wz(bz - 30), 14, 18);
      ctx.restore();
    }
  }

  // Permanent Dilly Navy Fleet (Docked at Naval Station Brine Point when at peace, steams to battle when called!)
  const DILLY_NAVY = [
    {
      id: "ddg42", name: "DNS DILL BURKE (PD-42)", kind: "ship", side: "ally",
      homeX: NAVAL_BASE.x + 14, homeZ: NAVAL_BASE.z + 92, homeH: 0,
      battleX: -320, battleZ: 615,
      x: NAVAL_BASE.x + 14, y: 0, z: NAVAL_BASE.z + 92, h: 0,
      mesh: buildDillyDestroyer("42", false), deployed: false, fireCd: 2.0, vlsCd: 0
    },
    {
      id: "ffg18", name: "DNS PICKLE SPEAR (PF-18)", kind: "ship", side: "ally",
      homeX: NAVAL_BASE.x - 16, homeZ: NAVAL_BASE.z + 82, homeH: 0,
      battleX: -435, battleZ: 585,
      x: NAVAL_BASE.x - 16, y: 0, z: NAVAL_BASE.z + 82, h: 0,
      mesh: buildDillyDestroyer("18", true), deployed: false, fireCd: 2.6, vlsCd: 0
    },
    {
      id: "ffg19", name: "DNS BRINE FANG (PF-19)", kind: "ship", side: "ally",
      homeX: NAVAL_BASE.x - 68, homeZ: NAVAL_BASE.z + 82, homeH: 0,
      battleX: -185, battleZ: 575,
      x: NAVAL_BASE.x - 68, y: 0, z: NAVAL_BASE.z + 82, h: 0,
      mesh: buildDillyDestroyer("19", true), deployed: false, fireCd: 3.1, vlsCd: 0
    }
  ];
  for (const dn of DILLY_NAVY) {
    dn.mesh.position.set(dn.x, 0, dn.z);
    scene.add(dn.mesh);
  }

  // -------------------------------------------------------------------
  // 4. BATTLE STATE, WAR HUD BAR & NAVY CALL BUTTONS
  // -------------------------------------------------------------------
  const B = {
    active: false,
    wave: 0,
    phase: "AIR RAID",
    introT: 0,
    introTotal: 6.8,
    kills: 0,
    allyKills: 0,
    waveClearCd: 0,
    prevNoHeat: false,
    navyCalled: false,
    navyCd: 0,
    carrierHp: 100,
    carrierSinking: false,
    carrierSunk: false,
    carrierHitCd: 5.5,
    zone: { x: -40, z: 356, name: "PEPINO BEACH" },
    nightMode: false,
    allies: [],
    enemies: [],
    enemyNavy: [],
    landingCraft: [],
    patriots: [],
    patriotMissiles: [],
    helis: [],
    searchlights: [],
    warTrain: null,
    // campaign (beach): briefing -> 3-minute air raid -> landing -> beachhead -> turning point -> final push -> victory/defeat
    campaign: false, stage: "idle", stageT: 0, briefT: 0, raidT: 0, raidTotal: 180, raidWaveIdx: 0, sirenCd: 0, fleeCd: 0,
    atBeach: false, beachHold: 100, reinfLeft: 3, landedTotal: 0, landedKilled: 0, events: [], endT: 0,
    aaGuns: [], tracers: [], popups: [], clearedCars: [],
    bombs: [],
    shots: [],
    missiles: [],
    turrets: []
  };
  window.__dgmBattleBlips = [];

  const hud = document.createElement("div");
  hud.id = "dgm-battle-hud";
  hud.style.cssText = `
    position:fixed; top:74px; left:50%; transform:translateX(-50%); z-index:42;
    display:none; align-items:center; gap:5px; padding:5px 9px; border-radius:12px; max-width:calc(100vw - 16px);
    background:rgba(10,14,22,0.92); border:1.5px solid rgba(250,204,21,0.65); white-space:nowrap;
    backdrop-filter:blur(8px); color:#f8fafc; font:700 11.5px 'Barlow Condensed', system-ui, sans-serif;
    letter-spacing:0.4px; box-shadow:0 8px 28px rgba(0,0,0,0.48); pointer-events:auto;
  `;
  hud.innerHTML = `
    <span id="dgm-b-wave" style="color:#facc15;font-size:12px;">⚔️ W1</span>
    <span id="dgm-b-phase" style="background:rgba(220,38,38,0.88);color:#fef08a;padding:1px 6px;border-radius:6px;font-size:10.5px;letter-spacing:0.55px;">🚨 AIR RAID</span>
    <span style="color:#94a3b8;font-size:10px;">🚫 NO COPS</span>
    <div style="display:flex;align-items:center;gap:4px;">
      <span style="color:#4ade80;">🟢 DILLY <b id="dgm-b-ac">0</b></span>
      <div style="width:40px;height:7px;background:#1e293b;border-radius:4px;overflow:hidden;"><div id="dgm-b-abar" style="height:100%;width:100%;background:linear-gradient(90deg,#16a34a,#4ade80);transition:width .25s;"></div></div>
    </div>
    <span style="opacity:.55;font-size:10px;">VS</span>
    <div style="display:flex;align-items:center;gap:4px;">
      <div style="width:40px;height:7px;background:#1e293b;border-radius:4px;overflow:hidden;"><div id="dgm-b-ebar" style="height:100%;width:100%;background:linear-gradient(90deg,#ef4444,#f97316);transition:width .25s;"></div></div>
      <span style="color:#f87171;">🔴 INVADERS <b id="dgm-b-ec">0</b></span>
    </div>
    <span id="dgm-b-cvn" style="color:#38bdf8;">⚓ PCV 100%</span>
    <span id="dgm-b-kills" style="color:#fde047;">KILLS 0</span>
    <button id="dgm-b-night" title="Toggle Night Air Raid + Searchlights" style="cursor:pointer;background:#1e293b;color:#fde047;border:1px solid #64748b;border-radius:7px;padding:3px 6px;font:700 10.5px inherit;">🌙</button>
    <button id="dgm-b-storm" title="Toggle Thunderstorm Invasion" style="cursor:pointer;background:#1e293b;color:#7dd3fc;border:1px solid #64748b;border-radius:7px;padding:3px 6px;font:700 10.5px inherit;">⛈️</button>
    <button id="dgm-b-navy" style="cursor:pointer;background:#0369a1;color:#fff;border:1px solid #38bdf8;border-radius:7px;padding:3px 7px;font:700 10.5px inherit;">⚓ Dilly Navy</button>
    <button id="dgm-b-reinf" style="cursor:pointer;background:#15803d;color:#fff;border:1px solid #4ade80;border-radius:7px;padding:3px 7px;font:700 10.5px inherit;">🪂 Reinforce</button>
    <button id="dgm-b-stop" style="cursor:pointer;background:#991b1b;color:#fff;border:1px solid #f87171;border-radius:7px;padding:3px 7px;font:700 10.5px inherit;">✕ End</button>
  `;
  document.body.appendChild(hud);

  const introBar = document.createElement("div");
  introBar.id = "dgm-b-intro-bar";
  introBar.style.cssText = `
    position:fixed; bottom:84px; left:50%; transform:translateX(-50%); z-index:44;
    display:none; align-items:center; gap:12px; padding:8px 18px; border-radius:999px;
    background:rgba(127,29,29,0.9); border:1.5px solid #facc15; color:#fef08a;
    font:800 14px 'Barlow Condensed', Impact, sans-serif; letter-spacing:1.1px;
    box-shadow:0 8px 28px rgba(0,0,0,0.55); cursor:pointer; pointer-events:auto;
  `;
  introBar.innerHTML = `<span id="dgm-b-intro-txt">🚨 AIR RAID ALERT · HEAVY BOMBERS OVERHEAD · INVASION FLEET APPROACHING FROM SEA</span><span style="background:rgba(15,23,42,0.85);color:#fff;padding:2px 8px;border-radius:6px;font-size:11px;">SPACE / CLICK TO SKIP</span>`;
  document.body.appendChild(introBar);

  function skipIntro() {
    if (B.introT > 0) {
      B.introT = 0;
      C.camOverride = null;
      introBar.style.display = "none";
    }
  }
  introBar.onclick = (e) => { e.stopPropagation(); skipIntro(); };
  window.addEventListener("keydown", (e) => {
    if (B.introT > 0 && /^(Space|Escape|KeyW|KeyA|KeyS|KeyD|Arrow)/.test(e.code)) skipIntro();
  });

  const $wave = hud.querySelector("#dgm-b-wave");
  const $phase = hud.querySelector("#dgm-b-phase");
  const $ac = hud.querySelector("#dgm-b-ac");
  const $ec = hud.querySelector("#dgm-b-ec");
  const $abar = hud.querySelector("#dgm-b-abar");
  const $ebar = hud.querySelector("#dgm-b-ebar");
  const $cvn = hud.querySelector("#dgm-b-cvn");
  const $kills = hud.querySelector("#dgm-b-kills");
  const $navyBtn = hud.querySelector("#dgm-b-navy");
  const $nightBtn = hud.querySelector("#dgm-b-night");
  const $stormBtn = hud.querySelector("#dgm-b-storm");
  const $introTxt = introBar.querySelector("#dgm-b-intro-txt");

  $navyBtn.onclick = (e) => { e.stopPropagation(); callDillyNavy(); };
  $nightBtn.onclick = (e) => { e.stopPropagation(); setNightMode(!B.nightMode); };
  $stormBtn.onclick = (e) => {
    e.stopPropagation();
    if (window.DGM_COMMS) window.DGM_COMMS.setStorm(!window.DGM_COMMS.state.stormActive);
  };
  hud.querySelector("#dgm-b-reinf").onclick = (e) => { e.stopPropagation(); spawnAlliedReinforcements(true); };
  hud.querySelector("#dgm-b-stop").onclick = (e) => { e.stopPropagation(); stopBattle(); };

  const pillBtn = document.getElementById("dgm-btn-battle");
  if (pillBtn) {
    pillBtn.onclick = (e) => {
      e.stopPropagation();
      if (B.active) stopBattle(); else startBattle();
    };
  }

  // Add Menu Buttons (Military & Fast Travel -> Dilly's Naval Base + Night/Storm/Urban War Train!)
  (() => {
    const menu = document.getElementById("dgm-exp-menu");
    if (!menu) return;
    const h4Mil = [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
    const gridMil = h4Mil && h4Mil.nextElementSibling;
    if (gridMil) {
      const mk = (txt, fn) => {
        const b = document.createElement("button");
        b.className = "dgm-btn"; b.textContent = txt;
        b.onclick = (e) => { e.stopPropagation(); toggleMenu(false); fn(); };
        gridMil.appendChild(b);
      };
      mk("⚔️ Invasion: Air Raid + Sea + Land", () => { if (B.active) stopBattle(); else startBattle(); });
      mk("🌙 Invasion: Night Air Raid!", () => { if (!B.active) startBattle("beach"); setNightMode(true); });
      mk("🚂 Wave 2: Urban Push + War Train!", () => startUrbanBoss());
      mk("⚓ Call Dilly Navy Strike!", () => callDillyNavy());
      mk("⚓ Fast Travel: Dilly's Naval Base", () => {
        if (EXP.veh) C.exitVehicle(true);
        avatarOnFoot(NAVAL_BASE.x, NAVAL_BASE.z - 6, 0);
        D.y = 2.4; D.vy = 0;
        if (C.worldLoad) C.worldLoad();
        toast("⚓ NAVAL STATION BRINE POINT — DILLY'S NAVY!", "gold");
      });
    }
  })();

  function playAirRaidSiren() {
    if (!AU || !AU.ctx || !AU.sfx) return;
    try {
      const ctx = AU.ctx, now = ctx.currentTime;
      for (const [type, detune, peak] of [["sawtooth", 0, 0.08], ["triangle", 6, 0.07]]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.detune.value = detune;
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(620, now + 1.85);
        osc.frequency.setValueAtTime(620, now + 2.35);
        osc.frequency.linearRampToValueAtTime(250, now + 4.35);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.5);
        g.gain.setValueAtTime(peak, now + 3.4);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 4.5);
        osc.connect(g); g.connect(AU.sfx);
        osc.start(now); osc.stop(now + 4.55);
      }
    } catch (_) { /* ignore audio init states */ }
  }

  function updateHudDom() {
    if (!B.active) {
      hud.style.display = "none";
      introBar.style.display = "none";
      if (pillBtn) { pillBtn.textContent = "⚔️ Invasion Battle"; pillBtn.style.borderColor = ""; }
      return;
    }
    hud.style.display = "flex";
    const aliveA = B.allies.filter((u) => !u.dead).length + B.patriots.length + (B.navyCalled ? DILLY_NAVY.length : 0);
    const pendingCargo = B.landingCraft.filter((l) => !l.dead && !l.unloaded).reduce((s, l) => s + (l.cargo ? l.cargo.length : 0), 0);
    const aliveE = B.enemies.filter((u) => !u.dead).length + B.enemyNavy.filter((s) => !s.dead).length + B.landingCraft.filter((l) => !l.dead).length;
    const totalE = aliveE + pendingCargo;
    $wave.textContent = `⚔️ W${B.wave} · ${B.zone.name}`;
    const approaching = B.landingCraft.some((l) => !l.dead && !l.beached);
    const bombersUp = B.enemies.some((e) => !e.dead && !e.crashing && e.variant === "tu160");
    const STG = { briefing: ["BRIEFING", "📻 BRIEFING", "rgba(30,64,175,0.9)"], raid: ["AIR RAID", "🚨 AIR RAID " + fmtT(B.raidT), "rgba(220,38,38,0.9)"], landing: ["LANDING", "🚤 FLEET LANDING", "rgba(217,119,6,0.9)"], beachhead: ["BEACHHEAD", "⚔️ HOLD THE BEACH", "rgba(185,28,28,0.85)"], turning: ["COUNTERATTACK", "⚓ COUNTERATTACK", "rgba(3,105,161,0.9)"], final: ["FINAL PUSH", "🎯 SINK THE FLAGSHIP", "rgba(124,45,18,0.9)"], victory: ["VICTORY", "🏆 VICTORY", "rgba(21,128,61,0.9)"], defeat: ["DEFEAT", "🏳️ BEACH LOST", "rgba(71,85,105,0.9)"] };
    if (B.campaign && STG[B.stage]) {
      B.phase = STG[B.stage][0]; $phase.textContent = STG[B.stage][1]; $phase.style.background = STG[B.stage][2];
    } else if (bombersUp && approaching) {
      B.phase = "AIR RAID · SEA APPROACH";
      $phase.textContent = "🚨 AIR RAID + SEA";
      $phase.style.background = "rgba(220,38,38,0.9)";
    } else if (approaching) {
      B.phase = "SEA APPROACH";
      $phase.textContent = "🚤 SEA APPROACH";
      $phase.style.background = "rgba(217,119,6,0.9)";
    } else if (bombersUp) {
      B.phase = "BOMBER RAID";
      $phase.textContent = "✈️ BOMBERS OVERHEAD";
      $phase.style.background = "rgba(220,38,38,0.9)";
    } else {
      B.phase = "FULL ASSAULT";
      $phase.textContent = "⚔️ BEACHHEAD BATTLE";
      $phase.style.background = "rgba(185,28,28,0.85)";
    }
    $ac.textContent = String(aliveA);
    $ec.textContent = String(totalE);
    $abar.style.width = `${clamp(aliveA / Math.max(1, B.allies.length + B.patriots.length + 3) * 100, 0, 100)}%`;
    $ebar.style.width = `${clamp(totalE / Math.max(1, 36) * 100, 0, 100)}%`;
    $kills.textContent = `KILLS ${B.kills}`;
    if (B.carrierSunk) { $cvn.textContent = "☠️ PCV SUNK"; $cvn.style.color = "#ef4444"; }
    else if (B.carrierSinking) { $cvn.textContent = "🌊 PCV SINKING"; $cvn.style.color = "#f97316"; }
    else { $cvn.textContent = `⚓ PCV ${Math.max(0, Math.round(B.carrierHp))}%`; $cvn.style.color = B.carrierHp > 50 ? "#38bdf8" : "#facc15"; }
    $navyBtn.textContent = B.navyCd > 0 ? `⚓ Salvo ${Math.ceil(B.navyCd)}s` : (B.navyCalled ? "🚀 Salvo!" : "⚓ Dilly Navy");
    if (pillBtn) { pillBtn.textContent = `⚔️ Invasion W${B.wave} (${totalE} Left)`; pillBtn.style.borderColor = "#ef4444"; }
  }

  function battleBoom(x, y, z, p = 1) {
    if (window.DGM_MIL && window.DGM_MIL.tr && window.DGM_MIL.tr.fxBoom) window.DGM_MIL.tr.fxBoom(x, y, z, p);
    else sfxBoom(Math.min(1.4, p));
  }

  // -------------------------------------------------------------------
  // 5. BRINE SHIELD AIR DEFENSE, SLOW-APPROACHING ENEMY FLEET, LANDING CRAFT & BOMBS
  // -------------------------------------------------------------------
  function spawnPatriotBatteries() {
    for (const p of B.patriots) scene.remove(p.root);
    B.patriots.length = 0;
    const isBeach = B.zone.name === "PEPINO BEACH";
    const coords = isBeach
      ? [
          { x: -182, z: 360, name: "BRINE SHIELD-1 (WEST BEACH)" },
          { x: -34, z: 358, name: "BRINE SHIELD-2 (PEPINO BEACH)" },
          { x: 118, z: 360, name: "BRINE SHIELD-3 (EAST BEACH)" }
        ]
      : [
          { x: 1185, z: -925, name: "BRINE SHIELD-1 (AIRBASE WEST)" },
          { x: 1285, z: -948, name: "BRINE SHIELD-2 (AIRBASE HQ)" },
          { x: 1380, z: -918, name: "BRINE SHIELD-3 (AIRBASE EAST)" }
        ];
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      const gy = Math.max(0.2, groundH(c.x, c.z));
      const { root, launcher, radar } = EK.patriotBattery();
      root.position.set(c.x, gy, c.z);
      scene.add(root);
      B.patriots.push({
        name: c.name, x: c.x, y: gy, z: c.z,
        root, launcher, radar,
        fireCd: 0.35 + i * 0.65 // staggered immediate Brine Shield opening salvo!
      });
    }
  }

  // --- NIGHT AIR RAID COASTAL AA SEARCHLIGHTS (Smooth Volumetric Alpha-Faded Cones!) ---
  const slGradCv = document.createElement("canvas"); slGradCv.width = 16; slGradCv.height = 256;
  const slCtx = slGradCv.getContext("2d");
  const slG = slCtx.createLinearGradient(0, 0, 0, 256);
  slG.addColorStop(0.0, "rgba(254,243,199,0.0)");
  slG.addColorStop(0.35, "rgba(254,243,199,0.08)");
  slG.addColorStop(0.75, "rgba(254,243,199,0.22)");
  slG.addColorStop(1.0, "rgba(255,251,235,0.42)");
  slCtx.fillStyle = slG; slCtx.fillRect(0, 0, 16, 256);
  const slBeamTex = new THREE.CanvasTexture(slGradCv);
  const slBeamGeo = new THREE.CylinderGeometry(11.0, 0.7, 290, 18, 1, true);
  const slBeamMat = new THREE.MeshBasicMaterial({ map: slBeamTex, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const slBaseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4 });

  function spawnSearchlights() {
    for (const sl of B.searchlights) scene.remove(sl.root);
    B.searchlights.length = 0;
    const spots = [[-215, 354], [-90, 352], [45, 352], [168, 354]];
    for (let i = 0; i < spots.length; i++) {
      const [sx, sz] = spots[i], sy = Math.max(0.2, groundH(sx, sz));
      const root = new THREE.Group(); root.position.set(sx, sy, sz);
      root.add(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 1.4, 10), slBaseMat));
      const piv = new THREE.Group(); piv.position.y = 1.1; root.add(piv);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.7, 1.1, 12), new THREE.MeshBasicMaterial({ color: 0xfef9c3, toneMapped: false }));
      piv.add(lamp);
      const beam = new THREE.Mesh(slBeamGeo, slBeamMat);
      beam.position.y = 145;
      piv.add(beam);
      root.visible = B.nightMode;
      scene.add(root);
      B.searchlights.push({ root, piv, x: sx, y: sy, z: sz, phase: i * 1.55 });
    }
  }

  function setNightMode(on) {
    B.nightMode = !!on;
    if (B.searchlights.length === 0 && B.active) spawnSearchlights();
    for (const sl of B.searchlights) sl.root.visible = B.nightMode;
    if (window.DGM && window.DGM.living_set) {
      window.DGM.living_set({ clock: B.nightMode ? 22.8 : 14.5, weather: "clear" });
    }
    if ($nightBtn) $nightBtn.style.background = B.nightMode ? "#4338ca" : "#1e293b";
    if (B.nightMode) {
      toast("🌙🔦 NIGHT AIR RAID ENGAGED! COASTAL AA SEARCHLIGHTS SWEEPING THE SKY!", "gold");
      if (window.DGM_COMMS) window.DGM_COMMS.say("BRINE ACTUAL", "Night raid alert! Light up the coastal searchlights — Brine Shields weapons free!", "gold", 4.5);
    } else {
      toast("☀️ DAYLIGHT BATTLE CONDITIONS RESTORED", "gold");
    }
  }

  // --- ENEMY KT-52 SALSAGATOR ATTACK HELIS & MT-26 BIG BRUSCHETTA TROOP DROP CHOPPER ---
  function spawnEnemyHelis(waveNum = 1) {
    for (const h of B.helis) scene.remove(h.mesh);
    B.helis.length = 0;
    const cx = B.zone.x, cz = B.zone.z;
    // 2x Kt-52 "Salsagator" Coaxial Attack Helicopters strafing the beachhead!
    for (let i = 0; i < 2; i++) {
      const m = EK.ka52();
      const hx = cx + (i ? 155 : -155), hy = 30 + i * 5, hz = cz + 215 + i * 35;
      m.position.set(hx, hy, hz); scene.add(m);
      B.helis.push({
        kind: "heli", variant: "ka52", side: "enemy", name: `KT-52 SALSAGATOR #${i + 1}`,
        mesh: m, x: hx, y: hy, z: hz, h: Math.PI, hp: 190, maxHp: 190, dead: false, crashing: false,
        vy: 0, roll: 0, phase: i * 3.1, orbitAng: i * Math.PI, orbitR: 135, fireCd: 1.8 + i,
        reward: 950, lockLabel: "[ENEMY HELI] KT-52 SALSAGATOR", lockCol: "#ef4444"
      });
    }
    // 1x Mt-26 "Big Bruschetta" Colossal Heavy Troop-Drop Helicopter air-dropping a Rattomato squad!
    const mi = EK.mi26();
    const mx = cx + 24, my = 38, mz = cz + 290;
    mi.position.set(mx, my, mz); scene.add(mi);
    B.helis.push({
      kind: "heli", variant: "mi26", side: "enemy", name: "MT-26 BIG BRUSCHETTA HEAVY TRANSPORT",
      mesh: mi, x: mx, y: my, z: mz, h: Math.PI, hp: 260, maxHp: 260, dead: false, crashing: false,
      vy: 0, roll: 0, phase: 1.2, dropX: cx + rnd(-55, 55), dropZ: cz - 14,
      dropped: false, rampT: 0, hoverT: 0, fireCd: 99,
      reward: 1200, lockLabel: "[ENEMY TRANSPORT] MT-26 BIG BRUSCHETTA", lockCol: "#f97316"
    });
  }

  function damageHeli(h, dmg, byPlayer = false) {
    if (h.dead) return;
    h.hp -= dmg;
    emitSparks(h.x, h.y, h.z, 12);
    if (h.hp > 0) return;
    if (!h.crashing) {
      h.crashing = true; h.vy = -7;
      battleBoom(h.x, h.y, h.z, 1.35);
      if (byPlayer) {
        B.kills++; addCash(h.reward, `${h.name} DOWNED`);
        toast(`🚁💥 ${h.name} SHOT DOWN! +$${h.reward}`, "gold");
      } else B.allyKills++;
      updateHudDom();
      return;
    }
    h.dead = true;
    battleBoom(h.x, Math.max(0.5, h.y), h.z, 1.7);
    scene.remove(h.mesh);
    updateHudDom();
  }

  // --- WAVE 2+ URBAN PUSH & ARMORED TOMATO WAR TRAIN BOSS ("KETCHUP EXPRESS") ---
  function clearWarTrain() {
    if (B.warTrain && B.warTrain.cars) {
      for (const c of B.warTrain.cars) scene.remove(c.mesh);
    }
    B.warTrain = null;
  }

  function spawnWarTrain() {
    clearWarTrain();
    const sp = window.DGM_SETPIECES;
    if (!sp || !sp.sampleRail || !sp.railLen) return;
    const cars = [];
    const specs = [
      { kind: "loco", mesh: EK.warTrainLoco() },
      { kind: "tank", mesh: EK.warTrainCar("tank") },
      { kind: "aa", mesh: EK.warTrainCar("aa") },
      { kind: "tank", mesh: EK.warTrainCar("tank") }
    ];
    // Start the Armored War Train cleanly opposite the civilian freight train on the Brine Rail loop!
    const startS = (((sp.train ? sp.train.s : 0) + sp.railLen * 0.5) % sp.railLen);
    for (let i = 0; i < specs.length; i++) {
      const pt = sp.sampleRail((startS - i * 17.5 + sp.railLen) % sp.railLen);
      specs[i].mesh.position.set(pt.x, pt.y, pt.z);
      specs[i].mesh.rotation.set(0, pt.h, 0, "YXZ");
      scene.add(specs[i].mesh);
      cars.push({ kind: specs[i].kind, mesh: specs[i].mesh, x: pt.x, y: pt.y, z: pt.z, h: pt.h, fireCd: 1.2 + i * 0.6 });
    }
    B.warTrain = {
      name: "TOMATO ARMORED WAR TRAIN (KETCHUP EXPRESS)",
      s: startS, speed: 24, hp: 780, maxHp: 780, dead: false, reward: 5000,
      cars, x: cars[0].x, y: cars[0].y, z: cars[0].z,
      lockLabel: "[BOSS] ARMORED TOMATO WAR TRAIN", lockCol: "#facc15"
    };
    toast("🚂🚨 BOSS ALERT! ARMORED TOMATO WAR TRAIN 'KETCHUP EXPRESS' ROLLING INTO DOWNTOWN!", "red");
    if (window.DGM_COMMS) window.DGM_COMMS.say("KETCHUP COMMAND", "Deploy the Ketchup Express! Armored War Train pushing straight into Downtown Brine City!", "enemy", 5.2);
  }

  function damageWarTrain(dmg, byPlayer = false) {
    const wt = B.warTrain;
    if (!wt || wt.dead) return;
    wt.hp -= dmg;
    emitSparks(wt.x + rnd(-3, 3), wt.y + 3, wt.z + rnd(-3, 3), 16);
    if (wt.hp > 0) return;
    wt.dead = true;
    for (let i = 0; i < wt.cars.length; i++) {
      const c = wt.cars[i];
      battleBoom(c.x, c.y + 2.5, c.z, 2.2);
      if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.ring(c.x, c.y + 2, c.z, 48, 0xff7b29, 1.1);
      c.mesh.rotation.z = (i % 2 ? 1 : -1) * 0.42;
      c.mesh.rotation.x = 0.14;
    }
    if (byPlayer) {
      B.kills++; addCash(wt.reward, "ARMORED WAR TRAIN DERAILED");
      toast(`🚂💥 ARMORED TOMATO WAR TRAIN DESTROYED! +$${wt.reward}`, "gold");
    } else B.allyKills++;
    if (window.DGM_COMMS) window.DGM_COMMS.say("BRINE ACTUAL", "Ketchup Express is derailed and burning! Downtown Brine City is safe!", "gold", 5.0);
    updateHudDom();
  }

  function startUrbanBoss() {
    if (!B.active) startBattle("beach");
    skipIntro();
    B.wave = Math.max(2, B.wave + 1);
    B.zone = { x: -40, z: 268, name: "DOWNTOWN PUSH" };
    // Push enemy armor & troops north past the boardwalk into Downtown Brine City!
    for (let i = 0; i < 4; i++) spawnUnit("enemy", "tank", -120 + i * 55, 295, Math.PI);
    for (let i = 0; i < 3; i++) spawnUnit("enemy", "btr", -95 + i * 70, 310, Math.PI);
    for (let i = 0; i < 8; i++) spawnUnit("enemy", "troop", -130 + i * 28, 285, Math.PI);
    spawnEnemyHelis(B.wave);
    spawnWarTrain();
    updateHudDom();
  }

  const patMslGeo = new THREE.CylinderGeometry(0.18, 0.22, 4.4, 8); patMslGeo.rotateX(Math.PI / 2);
  const patMslMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.25 });
  const patTipGeo = new THREE.ConeGeometry(0.21, 1.0, 8); patTipGeo.rotateX(Math.PI / 2);
  const bombBodyGeo = new THREE.CylinderGeometry(0.32, 0.34, 2.8, 8); bombBodyGeo.rotateX(Math.PI / 2);
  const bombBodyMat = new THREE.MeshStandardMaterial({ color: 0x3f4739, roughness: 0.65, metalness: 0.35 });
  const bombBandGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.4, 8); bombBandGeo.rotateX(Math.PI / 2);

  function launchPatriotMissile(pat, target, targetKind = "air") {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(patMslGeo, patMslMat));
    const tip = new THREE.Mesh(patTipGeo, glowGold); tip.position.z = 2.6; g.add(tip);
    const flare = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.8, 8, 1, true), glowBurn);
    flare.rotation.x = -Math.PI / 2; flare.position.z = -3.4; g.add(flare);
    const sx = pat.x + 1.5, sy = pat.y + 4.8, sz = pat.z + 0.8;
    g.position.set(sx, sy, sz);
    scene.add(g);
    const tx = target.x, ty = target.y || 80, tz = target.z;
    const dx = tx - sx, dy = ty - sy, dz = tz - sz;
    const L = Math.hypot(dx, dy, dz) || 1;
    // Steep Brine Shield hot-launch climb vector before homing!
    B.patriotMissiles.push({
      mesh: g, x: sx, y: sy, z: sz,
      vx: dx / L * 115, vy: Math.max(95, dy / L * 150 + 55), vz: dz / L * 115,
      target, targetKind, boostT: 0.45, life: 9.5
    });
    dynGlow.add(sx, sy + 0.5, sz, 1.0, 0.88, 0.42, 7.5, 0.9);
    emitSmoke(sx, sy - 0.6, sz, 1.1, 3.6, 0.85, 0.45);
    if (AU && AU.ctx && Math.hypot(D.x - sx, D.z - sz) < 520) {
      noiseHit(AU.ctx.currentTime, 0.28, 0.20, "bandpass", 1450, AU.sfx);
    }
  }

  function dropBomberBomb(bomber) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(bombBodyGeo, bombBodyMat));
    const band = new THREE.Mesh(bombBandGeo, glowRed); band.position.z = 0.7; g.add(band);
    const bx = bomber.x + rnd(-1.5, 1.5), by = bomber.y - 2.2, bz = bomber.z + rnd(-1.5, 1.5);
    g.position.set(bx, by, bz);
    scene.add(g);
    B.bombs.push({
      mesh: g, x: bx, y: by, z: bz,
      vx: Math.sin(bomber.h) * bomber.speed * 0.65 + rnd(-3, 3),
      vy: -6,
      vz: Math.cos(bomber.h) * bomber.speed * 0.65 + rnd(-3, 3),
      life: 10
    });
  }

  function restoreUSSGherkin() {
    const cv = window.DGM_SETPIECES && window.DGM_SETPIECES.carrier;
    if (cv && cv.root) {
      cv.root.position.set(cv.x, 0, cv.z);
      cv.root.rotation.set(0, 0, 0);
      cv.sunk = false;
      cv.sinkT = 0;
    }
    B.carrierHp = 100;
    B.carrierSinking = false;
    B.carrierSunk = false;
  }

  function spawnEnemyNavy() {
    for (const s of B.enemyNavy) scene.remove(s.mesh);
    B.enemyNavy.length = 0;

    // Start far offshore (+260m further out in the Pacific) and slowly steam north toward Pepino Beach!
    const specs = [
      {
        id: "ketchupov", name: "ADMIRAL KETCHUPOV (TCV-063)", kind: "carrier",
        x: 245, z: 1055, targetZ: 845, battleH: -Math.PI / 2, h: Math.PI - 0.14,
        hp: 460, reward: 4000, radius: 52,
        mesh: buildEnemyCarrier(),
        lockLabel: "[ENEMY CV] ADMIRAL KETCHUPOV", lockCol: "#ff3b3b"
      },
      {
        id: "typhoon", name: "OCTOMATO-CLASS SUB (TMK-28)", kind: "sub",
        x: -75, z: 1020, targetZ: 815, battleH: -Math.PI * 0.42, h: Math.PI + 0.08,
        hp: 300, reward: 2500, radius: 42,
        mesh: buildTyphoonSub(),
        lockLabel: "[ENEMY SUB] OCTOMATO-CLASS RED OCTOMATO", lockCol: "#f97316"
      },
      {
        id: "ddg610", name: "SAUCEPAN PD-610", kind: "ship",
        x: 72, z: 975, targetZ: 765, battleH: -Math.PI * 0.55, h: Math.PI - 0.06,
        hp: 260, reward: 2000, radius: 34,
        mesh: buildEnemyDestroyer("610"),
        lockLabel: "[ENEMY DDG] SAUCEPAN-610", lockCol: "#ef4444"
      },
      {
        id: "ddg620", name: "SAUCEPAN PD-620", kind: "ship",
        x: 410, z: 1005, targetZ: 795, battleH: -Math.PI * 0.62, h: Math.PI - 0.16,
        hp: 260, reward: 2000, radius: 34,
        mesh: buildEnemyDestroyer("620"),
        lockLabel: "[ENEMY DDG] SAUCEPAN-620", lockCol: "#ef4444"
      }
    ];
    if (EK.real) {
      specs.push(
        { id: "ffg571", name: "TNS PASSATA (571)", kind: "ship", x: -330, z: 990, targetZ: 800, battleH: -Math.PI * 0.45, h: Math.PI + 0.05, hp: 220, reward: 1600, radius: 30, mesh: EK.real.tomatoFrigate("571"), lockLabel: "[ENEMY FFG] TNS PASSATA", lockCol: "#ef4444" },
        { id: "ffg572", name: "TNS POMODORA (572)", kind: "ship", x: 600, z: 1000, targetZ: 820, battleH: -Math.PI * 0.6, h: Math.PI - 0.1, hp: 220, reward: 1600, radius: 30, mesh: EK.real.tomatoFrigate("572"), lockLabel: "[ENEMY FFG] TNS POMODORA", lockCol: "#ef4444" },
        { id: "lpd1", name: "TNS KETCHUP DOCK (998)", kind: "ship", dock: true, x: -150, z: 960, targetZ: 760, battleH: Math.PI, h: Math.PI, hp: 520, reward: 2500, radius: 44, mesh: EK.real.tomatoDockShip("998"), lockLabel: "[ENEMY LPD] TNS KETCHUP DOCK", lockCol: "#f97316" },
        { id: "lpd2", name: "TNS SALSA DOCK (999)", kind: "ship", dock: true, x: 120, z: 975, targetZ: 770, battleH: Math.PI, h: Math.PI, hp: 520, reward: 2500, radius: 44, mesh: EK.real.tomatoDockShip("999"), lockLabel: "[ENEMY LPD] TNS SALSA DOCK", lockCol: "#f97316" }
      );
    }
    // campaign: the fleet appears on the horizon and holds offshore (still visible) until the raid timer ends
    for (const sp of specs) { sp.holdZ = sp.z; if (B.campaign) sp.z += 230; }
    for (const sp of specs) {
      sp.y = 0; sp.dead = false; sp.sinking = false; sp.sinkT = 0; sp.fireCd = rnd(3.2, 6.0); sp.maxHp = sp.hp;
      sp.mesh.position.set(sp.x, 0, sp.z);
      sp.mesh.rotation.set(0, sp.h, 0, "YXZ");
      scene.add(sp.mesh);
      B.enemyNavy.push(sp);
    }
  }

  function spawnLandingCraftWave(waveNum = 1) {
    for (const lc of B.landingCraft) scene.remove(lc.mesh);
    B.landingCraft.length = 0;
    // 6 staggered Project 117-T Salsa Amphibious Landing Craft slowly steaming in from deep water!
    // Each craft carries heavy armor + infantry cargo that storms down the lowered bow ramp on beaching!
    const layout = [
      { x: -168, z: 575, tz: 389, cargo: ["tank", "troop", "troop"] },
      { x: -92, z: 548, tz: 388, cargo: ["btr", "troop", "troop", "troop"] },
      { x: -18, z: 562, tz: 388, cargo: ["tank", "troop", "troop"] },
      { x: 58, z: 552, tz: 388, cargo: ["btr", "troop", "troop", "troop"] },
      { x: -130, z: 662, tz: 391, cargo: ["tank", "btr", "troop", "troop"] },
      { x: 128, z: 648, tz: 390, cargo: ["tank", "btr", "troop", "troop"] }
    ];
    const docks = B.enemyNavy.filter((s) => s.dock && !s.dead && !s.sinking);
    for (let i = 0; i < layout.length; i++) {
      const cfg = layout[i];
      if (docks.length) { const dk = docks[i % docks.length]; cfg.x = dk.x + ((i / docks.length | 0) - 1) * 46 + rnd(-6, 6); cfg.z = dk.z - 105 - (i % 2) * 34; }
      const cargo = cfg.cargo.slice();
      if (waveNum >= 2 && i % 2 === 0) cargo.push("troop");
      const m = buildLandingCraft();
      m.position.set(cfg.x, -0.5, cfg.z);
      m.rotation.set(0, Math.PI, 0, "YXZ"); // facing north (-Z) toward Pepino Beach!
      scene.add(m);
      B.landingCraft.push({
        kind: "lcac", side: "enemy", name: `INVASION LANDING CRAFT #${i + 1}`,
        x: cfg.x, y: -0.5, z: cfg.z, h: Math.PI, targetZ: cfg.tz,
        speed: 10.2 + (i % 3) * 0.7, // slow dramatic approach across the Pacific!
        cargo,
        hp: 680, dead: false, beached: false, rampT: 0, unloaded: false,
        mesh: m, reward: 550,
        lockLabel: "[ENEMY] AMPHIBIOUS LANDING CRAFT", lockCol: "#f97316"
      });
    }
  }

  function launchCruiseMissile(side, sx, sy, sz, tx, ty, tz, dmg = 95, verticalLaunch = false) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 5.4, 8), new THREE.MeshStandardMaterial({ color: side === "ally" ? 0xe0f2fe : 0xfef2f2, roughness: 0.35 }));
    body.rotation.x = Math.PI / 2; g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.4, 8), side === "ally" ? glowCyan : glowRed);
    nose.rotation.x = Math.PI / 2; nose.position.z = 3.2; g.add(nose);
    g.position.set(sx, sy, sz);
    scene.add(g);
    const dx = tx - sx, dy = ty - sy, dz = tz - sz;
    const L = Math.hypot(dx, dy, dz) || 1;
    B.missiles.push({
      side, mesh: g, x: sx, y: sy, z: sz, tx, ty, tz, dmg,
      vx: verticalLaunch ? rnd(-8, 8) : dx / L * 125,
      vy: verticalLaunch ? 95 : dy / L * 125 + 22,
      vz: verticalLaunch ? rnd(-8, 8) : dz / L * 125,
      climbT: verticalLaunch ? 1.1 : 0,
      life: 14.0
    });
    if (AU && AU.ctx) noiseHit(AU.ctx.currentTime, 0.32, 0.22, "bandpass", side === "ally" ? 1300 : 850, AU.sfx);
  }

  function callDillyNavy() {
    if (B.navyCd > 0) {
      toast(`⚓ DILLY NAVY RELOADING VLS DILLAHAWKS (${Math.ceil(B.navyCd)}s)`, "gold");
      return;
    }
    const firstCall = !B.navyCalled;
    B.navyCalled = true;
    B.navyCd = 14.0;
    for (const dn of DILLY_NAVY) dn.deployed = true;

    // Fire an iconic 8-missile Vertical-Launch Dillahawk Cruise Missile Salvo from DNS Dill Burke & Frigates!
    const tgts = B.enemyNavy.filter((s) => !s.dead && !s.sinking)
      .concat(B.landingCraft.filter((l) => !l.dead))
      .concat(B.enemies.filter((e) => !e.dead && e.kind !== "troop"));
    for (let i = 0; i < 8; i++) {
      const ship = DILLY_NAVY[i % DILLY_NAVY.length];
      const tgt = tgts.length ? tgts[i % tgts.length] : { x: B.zone.x + rnd(-45, 45), y: 2, z: B.zone.z + 20 };
      launchCruiseMissile("ally", ship.x + rnd(-3, 3), 8.5, ship.z + 18 + (i % 3) * 4, tgt.x, (tgt.y || 2) + 4, tgt.z, 115, true);
    }

    // Also scramble 2 Allied PK-14D Dillcat Naval Air Wing Escorts!
    if (B.active) {
      for (let i = 0; i < 2; i++) spawnUnit("ally", "air", DILLY_NAVY[0].x + i * 80, DILLY_NAVY[0].z - 40, Math.PI / 2, i ? "f22" : "f14");
    }

    // Deep warship horn + radio message!
    if (AU && AU.ctx) {
      const t = AU.ctx.currentTime;
      tone(110, t, 1.2, 0.16, "sawtooth", AU.sfx);
      tone(146.8, t + 0.08, 1.1, 0.12, "sawtooth", AU.sfx);
    }
    toast("⚓ DILLY'S NAVY RESPONDING! DNS DILL BURKE (PD-42) LAUNCHING DILLAHAWKS!", "gold");
    if (subtitle) {
      subtitle(
        firstCall
          ? `<b>⚓ DNS Dill Burke (PD-42):</b> Copy, Dilly! <b>Dilly's Navy</b> is steaming out of Naval Station Brine Point — <b>8 Dillahawks away!</b>`
          : `<b>⚓ DNS Dill Burke (PD-42):</b> VLS Dillahawk barrage inbound on the Enemy Fleet &amp; Landing Craft!`,
        5.0
      );
    }
    updateHudDom();
  }

  function triggerCarrierDamage(amt = 34) {
    if (B.carrierSunk || B.carrierSinking) return;
    const cv = window.DGM_SETPIECES && window.DGM_SETPIECES.carrier;
    if (!cv || !cv.root) return;
    B.carrierHp = Math.max(0, B.carrierHp - amt);
    const hx = cv.x + rnd(-75, 75), hz = cv.z + rnd(-16, 16);
    battleBoom(hx, cv.deckY + 2, hz, 1.8);
    if (B.carrierHp <= 0) {
      B.carrierSinking = true;
      cv.sunk = true;
      battleBoom(cv.x - 45, cv.deckY + 3, cv.z, 2.5);
      battleBoom(cv.x + 50, cv.deckY + 3, cv.z, 2.5);
      if (window.DGM_MIL && window.DGM_MIL.tr) {
        window.DGM_MIL.tr.ring(cv.x, cv.deckY + 4, cv.z, 130, 0xff7b29, 1.4);
      }
      toast("🌊🚨 MAYDAY! ENEMY NAVY & OCTOMATO-CLASS SUB SANK DNS GHERKIN PCV-69! CALL DILLY'S NAVY!", "red");
      if (subtitle) subtitle(`<b>🚨 DNS Gherkin PCV-69:</b> MAYDAY! MAYDAY! Hit by <b>Tomatograd Octomato-class</b> &amp; <b>Saucepan</b> missiles — we're going down!! Click <b>[⚓ Dilly Navy]</b> for backup!`, 6.5);
    } else {
      toast(`🔥 DNS GHERKIN PCV-69 UNDER ENEMY NAVAL ATTACK! (${Math.round(B.carrierHp)}% HULL)`, "red");
    }
    updateHudDom();
  }

  // -------------------------------------------------------------------
  // 6. SPAWNING LARGE-SCALE COMBINED-ARMS FORCES & AIR RAID WAVES
  // -------------------------------------------------------------------
  function findOpenSpot(cx, cz, rx, rz) {
    for (let k = 0; k < 20; k++) {
      const x = cx + rnd(-rx, rx), z = cz + rnd(-rz, rz);
      if (!solidAt(x, z)) return [x, z];
    }
    return [cx, cz];
  }

  function spawnUnit(side, kind, x, z, h = 0, variant = null, altY = null) {
    const isAir = kind === "air";
    const vKind = variant || (side === "enemy" && isAir ? (Math.random() < 0.45 ? "su57" : "su35") : "f14");
    const isBomber = vKind === "tu160";
    const y = isAir ? (altY != null ? altY : isBomber ? rnd(82, 96) : rnd(64, 92)) : Math.max(-0.85, groundH(x, z));
    const mesh = kind === "tank" ? buildBattleTank(side) : kind === "btr" ? buildBattleAPC() : isAir ? buildBattleJet(side, vKind) : buildTrooper(side);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, h, 0, "YXZ");
    scene.add(mesh);
    const maxHp = kind === "tank" ? 160 : kind === "btr" ? 115 : isBomber ? 520 : isAir ? (side === "ally" ? 280 : vKind === "su57" ? 210 : 180) : 42;
    const label = side === "enemy"
      ? (isBomber ? "[HEAVY BOMBER] TM-16 BLACKJAR" : isAir ? (vKind === "su57" ? "[ENEMY] TK-57 PHANTOMATO STEALTH" : "[ENEMY] TK-35 FLANKENSTEIN") : kind === "tank" ? "[ENEMY] TR-90 POMODORO" : kind === "btr" ? "[ENEMY] TBR-82 8x8 APC" : null)
      : null;
    const u = {
      side, kind, variant: vKind, mesh, x, y, z, h, pitch: 0, roll: 0, vy: 0,
      hp: maxHp, maxHp, dead: false, crashing: false, deadT: 0,
      speed: isBomber ? 42 : isAir ? (vKind === "su57" || vKind === "f22" ? 74 : 64) : kind === "tank" ? 8.8 : kind === "btr" ? 12.2 : 4.8,
      tYaw: 0, fireCd: rnd(0.5, 1.8), bombCd: rnd(1.8, 3.6), bombBurst: 0, bombStep: 0,
      phase: rnd(0, 6.28),
      orbitAng: rnd(0, 6.28), orbitR: isBomber ? rnd(340, 410) : rnd(175, 255),
      cruiseAlt: y, raidRun: isBomber,
      reward: isBomber ? 1500 : isAir ? (vKind === "su57" ? 900 : 700) : kind === "tank" ? 450 : kind === "btr" ? 350 : 120,
      lockLabel: label, lockCol: isBomber ? "#facc15" : vKind === "su57" ? "#f97316" : "#ef4444"
    };
    (side === "ally" ? B.allies : B.enemies).push(u);
    return u;
  }

  function spawnAlliedReinforcements(manual = false) {
    if (!B.active) return;
    const aliveA = B.allies.filter((u) => !u.dead);
    if (manual && aliveA.length >= 26) { toast("🟢 DILLY ARMY ALREADY AT FULL STRENGTH!", "gold"); return; }
    const cx = B.zone.x, cz = B.zone.z - 22;
    const needTanks = Math.min(2, Math.max(manual ? 1 : 0, 4 - aliveA.filter((u) => u.kind === "tank").length));
    for (let i = 0; i < needTanks; i++) {
      const [tx, tz] = findOpenSpot(cx + (i ? 45 : -45), cz, 65, 14);
      spawnUnit("ally", "tank", tx, tz, 0);
    }
    const needTroops = Math.max(0, 12 - aliveA.filter((u) => u.kind === "troop").length);
    for (let i = 0; i < Math.min(6, needTroops || (manual ? 4 : 0)); i++) {
      const [sx, sz] = findOpenSpot(cx, cz + 8, 95, 16);
      spawnUnit("ally", "troop", sx, sz, 0);
    }
    const needAir = Math.min(2, Math.max(0, 5 - aliveA.filter((u) => u.kind === "air").length));
    for (let i = 0; i < needAir; i++) {
      spawnUnit("ally", "air", cx - 180 + i * 320, cz + 80, i ? -Math.PI / 2 : Math.PI / 2, i ? "f22" : "f14", 78 + i * 12);
    }
    if (manual) {
      toast("🪂 DILLY ARMY PM-1 TANKS, TROOPS & AIR CAP REINFORCED!", "gold");
      if (AU && AU.ctx) tone(440, AU.ctx.currentTime, 0.25, 0.14, "triangle", AU.sfx);
    }
  }

  function spawnWave(waveNum) {
    B.wave = waveNum;
    B.waveClearCd = 0;
    for (const arr of [B.allies, B.enemies]) {
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].dead) { scene.remove(arr[i].mesh); arr.splice(i, 1); }
      }
    }
    const cx = B.zone.x, cz = B.zone.z;
    const isBeach = B.zone.name === "PEPINO BEACH";
    const campaign = B.campaign && waveNum === 1 && isBeach;

    // 1. Deploy 3 Live Allied Coastal BS-104 Brine Shield Air Defense Batteries!
    if (B.patriots.length === 0) spawnPatriotBatteries();

    // 2. Decent-Sized Defending Dilly Army (4x PM-1 Brinebreaker Tanks, 14x Troopers, 5x PK-14D/PK-22 Interceptors!)
    const targetAllyTanks = 4 + Math.min(2, waveNum - 1);
    const needAllyTanks = Math.max(0, targetAllyTanks - B.allies.filter((u) => !u.dead && u.kind === "tank").length);
    for (let i = 0; i < needAllyTanks; i++) {
      const ox = (i - (needAllyTanks - 1) / 2) * 62;
      const [tx, tz] = findOpenSpot(cx + ox, cz - (isBeach ? 16 : 56), 16, 6);
      spawnUnit("ally", "tank", tx, tz, 0);
    }
    const targetAllyTroops = 14;
    const needAllyTroops = Math.max(0, targetAllyTroops - B.allies.filter((u) => !u.dead && u.kind === "troop").length);
    for (let i = 0; i < needAllyTroops; i++) {
      const ox = (i - (needAllyTroops - 1) / 2) * 19;
      const [sx, sz] = findOpenSpot(cx + ox, cz - (isBeach ? 4 : 36), 12, 8);
      spawnUnit("ally", "troop", sx, sz, 0);
    }
    const targetAllyAir = 5;
    const needAllyAir = Math.max(0, targetAllyAir - B.allies.filter((u) => !u.dead && u.kind === "air").length);
    for (let i = 0; i < needAllyAir; i++) {
      const v = i % 2 === 1 ? "f22" : "f14";
      const ax = cx + (i - 2) * 85;
      const az = cz - 75 + (i % 2) * 45;
      spawnUnit("ally", "air", ax, az, 0, v, 70 + (i % 3) * 11);
    }

    // 3. OPENING AIR RAID: 3x Colossal Tm-16 "Blackjar" Heavy Strategic Bombers in V-Formation Overhead!
    const nBombers = campaign ? 0 : 3 + Math.min(1, waveNum - 1);
    for (let i = 0; i < nBombers; i++) {
      const sideSlot = i === 0 ? 0 : (i % 2 === 1 ? -1 : 1) * Math.ceil(i / 2);
      const bx = cx + sideSlot * 68;
      const bz = cz + 195 + Math.abs(sideSlot) * 52; // sweeping straight north overhead over Pepino Beach!
      const by = 82 + Math.abs(sideSlot) * 8;
      const b = spawnUnit("enemy", "air", bx, bz, Math.PI, "tu160", by);
      b.orbitAng = Math.PI * 0.5 + sideSlot * 0.36;
      b.bombCd = 1.4 + i * 0.8;
    }

    // 4. Enemy Fighter Escort Wing (3x Tk-35 Flankenstein + 2x Tk-57 Phantomato Stealth Fighters!)
    const escortSpecs = [
      ["su35", -125, 225, 68], ["su57", 125, 225, 76],
      ["su35", -185, 285, 64], ["su57", 185, 280, 82],
      ["su35", 14, 295, 72]
    ];
    for (let i = 0; i < (campaign ? 0 : escortSpecs.length); i++) {
      const [v, ox, oz, oy] = escortSpecs[i];
      spawnUnit("enemy", "air", cx + ox, cz + oz, Math.PI, v, oy);
    }

    // 5. Slow Sea Approach (Pepino Beach) vs Direct Perimeter Assault (Gherkin Field)
    if (isBeach) {
      // Enemy tanks, BTRs & troops arrive organically from the 6 slowly-approaching Amphibious Landing Craft!
      if (!campaign) spawnLandingCraftWave(waveNum);
      if (B.enemyNavy.filter((s) => !s.dead).length === 0) spawnEnemyNavy();
      if (B.searchlights.length === 0) spawnSearchlights();
    } else {
      const nTanks = 4 + Math.min(2, waveNum - 1);
      const nBtrs = 4;
      const nTroops = 14;
      for (let i = 0; i < nTanks; i++) {
        const [tx, tz] = findOpenSpot(cx + (i - (nTanks - 1) / 2) * 46, cz + 55, 18, 8);
        spawnUnit("enemy", "tank", tx, tz, Math.PI);
      }
      for (let i = 0; i < nBtrs; i++) {
        const [bx, bz] = findOpenSpot(cx + (i - (nBtrs - 1) / 2) * 52, cz + 68, 18, 8);
        spawnUnit("enemy", "btr", bx, bz, Math.PI);
      }
      for (let i = 0; i < nTroops; i++) {
        const [sx, sz] = findOpenSpot(cx + (i - (nTroops - 1) / 2) * 14, cz + 40, 16, 8);
        spawnUnit("enemy", "troop", sx, sz, Math.PI);
      }
      if (B.enemyNavy.filter((s) => !s.dead).length === 0) spawnEnemyNavy();
    }
    if (campaign) { startCampaign(); updateHudDom(); return; }
    spawnEnemyHelis(waveNum);
    if (waveNum >= 2) spawnWarTrain();

    playAirRaidSiren();
    const runIntro = waveNum === 1 && isBeach;
    if (runIntro) {
      B.introT = B.introTotal;
      introBar.style.display = "flex";
    }
    toast(`🚨 AIR RAID WAVE ${waveNum} — HEAVY TM-16 BOMBERS, KT-52 & MT-26 HELIS OVERHEAD · INVASION FLEET APPROACHING FROM SEA!`, "red");
    if (window.DGM_COMMS) window.DGM_COMMS.say("BRINE ACTUAL", `Air raid Wave ${waveNum}! Heavy Tm-16 bombers, Kt-52 choppers & 6 landing craft inbound — Brine Shield batteries weapons free!`, "ally", 5.0);
    if (splash && !runIntro) splash(`🚨 AIR RAID · WAVE ${waveNum}`, `TM-16 HEAVY BOMBERS & WAR TRAIN PUSHING INTO DOWNTOWN`, "BRINE SHIELD AIR DEFENSE & PK-14D/PK-22 SQUADRON ENGAGED · COPS OFF", 3.6);
    updateHudDom();
  }

  // -------------------------------------------------------------------
  // 6b. PEPINO BEACH CAMPAIGN: briefing -> ~3-minute air raid (get to the beach defenses!)
  //     -> fleet landing -> beachhead -> turning point -> final push -> victory / defeat.
  //     Story beats are broadcast as "dgm-invasion" events (dgm-invasion-story.js).
  // -------------------------------------------------------------------
  const DEFENSE_PT = { x: -40, z: 344 };
  const fmtT = (t) => { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  // escalating raid waves (seconds after the sirens start)
  const RAID_WAVES = [
    { t: 0, fighters: ["su35", "su35", "su35"], helis: 2, msg: "Fighter sweep inbound — Flankenstein jets and Salsagator gunships!" },
    { t: 30, bombers: 2, fighters: ["su57"], msg: "First Blackjar bombers crossing the coast!" },
    { t: 70, bombers: 3, fighters: ["su35", "su35"], msg: "Second bomber stream, heavier this time!" },
    { t: 110, bombers: 2, fighters: ["su57", "su57"], helis: 2, msg: "Stealth Phantomatoes and more gunships — keep moving!" },
    { t: 148, bombers: 4, fighters: ["su35"], msg: "Final heavy bomber wave! The fleet is getting ready to land!" }
  ];
  const objBox = document.createElement("div");
  objBox.id = "dgm-inv-obj";
  objBox.style.cssText = "position:fixed;top:112px;right:14px;z-index:43;display:none;min-width:250px;max-width:300px;padding:9px 12px;border-radius:12px;background:rgba(8,12,20,0.9);border:1.5px solid rgba(250,204,21,0.7);color:#f8fafc;font:700 13px 'Barlow Condensed',system-ui,sans-serif;letter-spacing:.4px;box-shadow:0 8px 26px rgba(0,0,0,.5);pointer-events:auto;";
  objBox.innerHTML = `<div style="color:#facc15;font-size:11px;letter-spacing:1.2px;">🎯 OBJECTIVE</div><div id="dgm-o-txt" style="font-size:16px;line-height:1.15;margin:2px 0 4px;">Get to the beach defenses</div><div id="dgm-o-timer" style="font:900 22px 'Barlow Condensed',Impact,sans-serif;color:#fca5a5;">Fleet landing in 3:00</div><div id="dgm-o-sub" style="color:#93c5fd;font-size:12px;"></div><div id="dgm-o-bar" style="display:none;height:7px;background:#1e293b;border-radius:4px;overflow:hidden;margin-top:4px;"><div id="dgm-o-fill" style="height:100%;width:100%;background:linear-gradient(90deg,#16a34a,#4ade80);"></div></div><button id="dgm-o-ready" style="display:none;margin-top:6px;width:100%;cursor:pointer;background:#15803d;color:#fff;border:1px solid #4ade80;border-radius:8px;padding:5px 8px;font:800 12.5px 'Barlow Condensed',sans-serif;">✅ Ready — signal the defenses [G]</button>`;
  document.body.appendChild(objBox);
  const $oTxt = objBox.querySelector("#dgm-o-txt"), $oTimer = objBox.querySelector("#dgm-o-timer"), $oSub = objBox.querySelector("#dgm-o-sub"), $oReady = objBox.querySelector("#dgm-o-ready"), $oBar = objBox.querySelector("#dgm-o-bar"), $oFill = objBox.querySelector("#dgm-o-fill");
  $oReady.onclick = (e) => { e.stopPropagation(); signalReady(); };
  window.addEventListener("keydown", (e) => { if (e.code === "KeyG" && B.active && B.campaign && B.stage === "raid" && B.atBeach && !e.repeat) signalReady(); });

  function campaignEvent(name, extra) {
    if (B.events.includes(name)) return;
    B.events.push(name);
    window.dispatchEvent(new CustomEvent("dgm-invasion", { detail: Object.assign({ name, stage: B.stage, raidT: B.raidT, kills: B.kills }, extra || {}) }));
  }
  function setObjective(txt, sub = "") { $oTxt.textContent = txt; $oSub.textContent = sub; }
  function playerPos() { return { x: EXP.veh ? EXP.veh.x : (D.onFoot ? D.x : P.x), z: EXP.veh ? EXP.veh.z : (D.onFoot ? D.z : P.z) }; }

  function startCampaign() {
    B.stage = "briefing"; B.stageT = 0; B.briefT = 30; B.raidT = B.raidTotal; B.raidWaveIdx = 0; B.atBeach = false;
    B.beachHold = 100; B.reinfLeft = 3; B.landedTotal = 0; B.landedKilled = 0; B.events = []; B.endT = 0;
    // coastal flak guns along the promenade
    if (EK.real) for (const [ax, az] of [[-205, 338], [-110, 334], [32, 334], [150, 338]]) {
      const root = EK.real.aaGun(); const gy = Math.max(0.2, groundH(ax, az)); root.position.set(ax, gy, az); scene.add(root);
      B.aaGuns.push({ root, x: ax, y: gy, z: az, cd: rnd(0, 0.5), flakCd: rnd(0.4, 1.2), side: 1 });
    }
    // clear civilian traffic from the coastal districts
    if (Array.isArray(C.traffic)) for (const c of C.traffic) { if (!c.off && Math.hypot(c.x - B.zone.x, c.z - B.zone.z) < 420) { c.off = true; if (c.mesh) c.mesh.visible = false; B.clearedCars.push(c); } }
    objBox.style.display = "block"; $oBar.style.display = "none"; $oReady.style.display = "none";
    setObjective("Get to the beach defenses", "Briefing…"); $oTimer.textContent = `Fleet landing in ${fmtT(B.raidT)}`;
    if (C.setWaypoint) C.setWaypoint(DEFENSE_PT.x, DEFENSE_PT.z);
    campaignEvent("briefing");
    if (!window.DGM_INVASION_STORY) B.briefT = 0.5; // no story module: straight to the raid
  }
  function beginRaid() {
    if (!B.active || !B.campaign || B.stage !== "briefing") return;
    B.stage = "raid"; B.stageT = 0; B.sirenCd = 0;
    C.camOverride = null;
    campaignEvent("raidStart");
    toast("🚨 AIR RAID! GET TO THE BEACH DEFENSES BEFORE THE FLEET LANDS!", "red");
  }
  function signalReady() {
    if (B.stage !== "raid" || !B.atBeach) return;
    B.raidT = Math.min(B.raidT, 6);
    B.raidWaveIdx = RAID_WAVES.length; // skip the remaining scripted waves — the landing is coming now
    campaignEvent("signalReady");
    toast("✅ DEFENSES SIGNALLED READY — LANDING FORCE COMMITTING!", "gold");
  }
  function spawnRaidWave(w, idx) {
    const cx = B.zone.x, cz = B.zone.z;
    const airUp = B.enemies.filter((e) => !e.dead && e.kind === "air").length;
    for (let i = 0; i < (w.bombers || 0); i++) {
      const slot = i === 0 ? 0 : (i % 2 ? -1 : 1) * Math.ceil(i / 2);
      const b = spawnUnit("enemy", "air", cx + slot * 70 + rnd(-30, 30), cz + 900 + Math.abs(slot) * 60, Math.PI, "tu160", 88 + Math.abs(slot) * 8);
      b.egress = true; b.bombCd = 0.8 + i * 0.5;
    }
    (w.fighters || []).forEach((v, i) => { if (airUp + i < 12) spawnUnit("enemy", "air", cx + (i - 1) * 120, cz + 700 + i * 40, Math.PI, v, 70 + i * 6); });
    for (let i = 0; i < (w.helis || 0); i++) {
      const m = EK.ka52(); const hx = cx + (i ? 160 : -160), hy = 32, hz = cz + 420 + i * 40; m.position.set(hx, hy, hz); scene.add(m);
      B.helis.push({ kind: "heli", variant: "ka52", side: "enemy", name: `KT-52 SALSAGATOR #${B.helis.length + 1}`, mesh: m, x: hx, y: hy, z: hz, h: Math.PI, hp: 190, maxHp: 190, dead: false, crashing: false, vy: 0, roll: 0, phase: rnd(0, 6), orbitAng: rnd(0, 6.28), orbitR: 135, fireCd: 2.5 + i, reward: 950, lockLabel: "[ENEMY HELI] KT-52 SALSAGATOR", lockCol: "#ef4444" });
    }
    if (idx < 0) return; // unscripted trickle
    playAirRaidSiren(); B.sirenCd = 15;
    campaignEvent("raidWave" + idx, { wave: idx + 1, msg: w.msg });
    toast(`🚨 RAID WAVE ${idx + 1}: ${w.msg}`, "red");
  }
  function startLanding() {
    B.stage = "landing"; B.stageT = 0;
    for (const e of B.enemies) if (!e.dead && e.egress) e.egress = true; // bombers keep egressing
    spawnLandingCraftWave(1);
    // heavy-lift helicopter with paratroopers follows the hovercraft in
    const mi = EK.mi26(); const mx = B.zone.x + 24, my = 38, mz = B.zone.z + 420; mi.position.set(mx, my, mz); scene.add(mi);
    B.helis.push({ kind: "heli", variant: "mi26", side: "enemy", name: "MT-26 BIG BRUSCHETTA", mesh: mi, x: mx, y: my, z: mz, h: Math.PI, hp: 260, maxHp: 260, dead: false, crashing: false, vy: 0, roll: 0, phase: 1.2, dropX: B.zone.x + rnd(-55, 55), dropZ: B.zone.z - 14, dropped: false, rampT: 0, hoverT: 0, fireCd: 99, reward: 1200, lockLabel: "[ENEMY TRANSPORT] MT-26 BIG BRUSCHETTA", lockCol: "#f97316" });
    $oTimer.textContent = "THE FLEET IS LANDING!"; $oReady.style.display = "none";
    setObjective("Repel the landing!", "Hit the hovercraft before they beach");
    playAirRaidSiren();
    campaignEvent("landing");
  }
  function slapstickImpact(x, y, z) {
    // cartoon blast: brine geyser, pickle confetti, tumbling pedestrians, a comic word in the sky — never gore
    for (let i = 0; i < 16; i++) spawnQ(0, x + rnd(-2, 2), y + 0.6, z + rnd(-2, 2), rnd(-7, 7), rnd(8, 18), rnd(-7, 7), rnd(0.5, 1.1), rnd(1.2, 2.0), rnd(0.3, 0.55), rnd(0.75, 0.95), rnd(0.25, 0.4), 0, 1.2);
    if (C.peds && C.knockPed) for (const pd of C.peds) { const d = Math.hypot(pd.x - x, pd.z - z); if (d < 26 && d > 0.1 && pd.state === "walk") C.knockPed(pd, (pd.x - x) / d * 9, (pd.z - z) / d * 9, 7); }
    if (Math.random() < 0.6) popWord(x, y + 9, z);
  }
  const WORDS = ["KA-BLOOEY!", "SPLORK!", "BONK!", "KER-PICKLE!", "FWOOMP!", "SQUELCH-O!"];
  const wordMats = WORDS.map((w) => new THREE.SpriteMaterial({ map: makeBoardTex(w, null, "rgba(0,0,0,0)", "rgba(0,0,0,0)", "#fde047", 512, 160), transparent: true, depthWrite: false }));
  function popWord(x, y, z) {
    const spr = new THREE.Sprite(wordMats[(Math.random() * WORDS.length) | 0]); spr.position.set(x, y, z); spr.scale.set(16, 5, 1); scene.add(spr);
    B.popups.push({ spr, t: 0 });
  }
  const tracerGeo = new THREE.BoxGeometry(0.16, 0.16, 6);
  const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  function updateAA(dt) {
    const air = B.enemies.filter((e) => !e.dead && !e.crashing && e.kind === "air").concat(B.helis.filter((h) => !h.dead && !h.crashing));
    for (const g of B.aaGuns) {
      let tgt = null, bd = 760;
      for (const a of air) { const d = Math.hypot(a.x - g.x, a.z - g.z); if (d < bd) { bd = d; tgt = a; } }
      const ud = g.root.userData;
      if (!tgt) { if (ud.turret) ud.turret.rotation.y += dt * 0.3; continue; }
      const dx = tgt.x - g.x, dy = (tgt.y || 60) - g.y - 2.5, dz = tgt.z - g.z, hd = Math.hypot(dx, dz);
      if (ud.turret) ud.turret.rotation.y += wrapA(Math.atan2(dx, dz) - ud.turret.rotation.y) * Math.min(1, dt * 5);
      if (ud.guns) ud.guns.rotation.x = -clamp(Math.atan2(dy, hd), 0, 1.4);
      g.cd -= dt;
      if (g.cd <= 0) {
        g.cd = 0.09; g.side = -g.side;
        const L = Math.hypot(dx, dy, dz) || 1, sp = 520;
        const sx = g.x + g.side * 1.5 * Math.cos(ud.turret ? ud.turret.rotation.y : 0), sy = g.y + 2.6, sz = g.z - g.side * 1.5 * Math.sin(ud.turret ? ud.turret.rotation.y : 0);
        let tr = B.tracers.find((t) => t.life <= 0);
        if (!tr) { if (B.tracers.length < 80) { tr = { mesh: new THREE.Mesh(tracerGeo, tracerMat), life: 0 }; scene.add(tr.mesh); B.tracers.push(tr); } }
        if (tr) {
          const sprd = 0.035;
          tr.vx = (dx / L + rnd(-sprd, sprd)) * sp; tr.vy = (dy / L + rnd(-sprd, sprd)) * sp; tr.vz = (dz / L + rnd(-sprd, sprd)) * sp;
          tr.x = sx; tr.y = sy; tr.z = sz; tr.life = Math.min(1.6, L / sp + 0.15); tr.mesh.visible = true;
          tr.mesh.position.set(sx, sy, sz); tr.mesh.lookAt(sx + tr.vx, sy + tr.vy, sz + tr.vz);
        }
        if (Math.random() < 0.25) dynGlow.add(sx, sy, sz, 1.0, 0.75, 0.35, 4, 0.9);
      }
      g.flakCd -= dt;
      if (g.flakCd <= 0) {
        g.flakCd = rnd(0.5, 1.1);
        const fx = tgt.x + rnd(-22, 22), fy = (tgt.y || 60) + rnd(-10, 12), fz = tgt.z + rnd(-22, 22);
        emitSmoke(fx, fy, fz, 1.6, 2.6, 1.2, 0.18);
        dynGlow.add(fx, fy, fz, 1.0, 0.7, 0.3, 14, 0.9);
        if (Math.hypot(fx - tgt.x, fy - (tgt.y || 60), fz - tgt.z) < 16 && Math.random() < 0.1) {
          if (tgt.kind === "heli") damageHeli(tgt, 24, false); else damageUnit(tgt, tgt.variant === "tu160" ? 30 : 22, false);
        }
        if (AU && AU.ctx && Math.hypot(D.x - fx, D.z - fz) < 420 && Math.random() < 0.35) noiseHit(AU.ctx.currentTime, 0.18, 0.12, "lowpass", 300, AU.sfx);
      }
    }
    for (const t of B.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt; t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt; t.mesh.position.set(t.x, t.y, t.z);
      if (t.life <= 0) t.mesh.visible = false;
    }
  }
  function campaignTick(dt) {
    B.stageT += dt;
    // popups drift up and fade
    for (let i = B.popups.length - 1; i >= 0; i--) { const pp = B.popups[i]; pp.t += dt; pp.spr.position.y += dt * 3; pp.spr.material.opacity = Math.max(0, 1 - pp.t / 1.8); if (pp.t > 1.8) { scene.remove(pp.spr); B.popups.splice(i, 1); } }
    if (B.stage === "briefing") {
      B.briefT -= dt;
      if (B.briefT <= 0) beginRaid();
      return;
    }
    if (B.aaGuns.length && B.stage !== "victory" && B.stage !== "defeat") updateAA(dt);
    const pp = playerPos();
    const dDef = Math.hypot(pp.x - DEFENSE_PT.x, pp.z - DEFENSE_PT.z);
    if (B.stage === "raid") {
      B.raidT -= dt;
      const el = B.raidTotal - B.raidT;
      while (B.raidWaveIdx < RAID_WAVES.length && el >= RAID_WAVES[B.raidWaveIdx].t) { spawnRaidWave(RAID_WAVES[B.raidWaveIdx], B.raidWaveIdx); B.raidWaveIdx++; }
      B.sirenCd -= dt; if (B.sirenCd <= 0) { playAirRaidSiren(); B.sirenCd = 15; }
      // keep the sky busy between scripted waves: escalating trickle of raiders
      B.trickleCd = (B.trickleCd || 8) - dt;
      if (B.trickleCd <= 0 && B.raidT > 8) {
        B.trickleCd = 11;
        const want = 3 + Math.floor(el / 40), up = B.enemies.filter((e) => !e.dead && e.kind === "air").length + B.helis.filter((h) => !h.dead).length;
        if (up < want) spawnRaidWave(Math.random() < 0.45 ? { bombers: 1 + (el > 90 ? 1 : 0) } : { fighters: [Math.random() < 0.6 ? "su35" : "su57", "su35"] }, -1);
      }
      B.fleeCd -= dt;
      if (B.fleeCd <= 0 && Array.isArray(C.peds)) { B.fleeCd = 1; for (const pd of C.peds) if (Math.hypot(pd.x - B.zone.x, pd.z - B.zone.z) < 450 && pd.state === "walk") pd.flee = Math.max(pd.flee || 0, 4); }
      const mins = Math.ceil(B.raidT / 60);
      if (B.raidT > 1 && Math.abs(B.raidT - Math.round(B.raidT / 60) * 60) < dt && mins < 3) campaignEvent("raidMinute" + mins, { left: mins });
      if (!B.atBeach && dDef < 60) { B.atBeach = true; campaignEvent("reachedBeach"); toast("🛡️ YOU MADE IT TO THE BEACH DEFENSES!", "gold"); if (C.setWaypoint) C.setWaypoint(null); }
      $oTimer.textContent = `Fleet landing in ${fmtT(B.raidT)}`;
      if (B.atBeach) { setObjective("Man the beach defenses", "Shoot down raiders — or signal ready to start the landing now"); $oReady.style.display = "block"; }
      else setObjective("Get to the beach defenses", `${Math.round(dDef)} m — follow the waypoint`);
      if (B.raidT <= 0) startLanding();
      return;
    }
    if (B.stage === "victory" || B.stage === "defeat") {
      B.endT -= dt;
      if (B.endT <= 0) stopBattle();
      return;
    }
    // ground battle bookkeeping
    const egnd = B.enemies.filter((e) => !e.dead && e.kind !== "air");
    const agnd = B.allies.filter((a) => !a.dead && a.kind !== "air");
    const inBox = (u) => Math.abs(u.x - B.zone.x) < 280 && u.z > B.zone.z - 140 && u.z < B.zone.z + 40;
    const eIn = egnd.filter(inBox).length, aIn = agnd.filter(inBox).length + (B.atBeach || dDef < 120 ? 2 : 0);
    const pressure = eIn - aIn - 3;
    if (B.stage !== "landing" || B.landingCraft.some((l) => l.unloaded)) {
      B.beachHold = clamp(B.beachHold + (pressure > 0 ? -pressure * 0.9 : 1.5) * dt, 0, 100);
      $oBar.style.display = "block"; $oFill.style.width = `${B.beachHold}%`;
      $oFill.style.background = B.beachHold > 50 ? "linear-gradient(90deg,#16a34a,#4ade80)" : B.beachHold > 25 ? "linear-gradient(90deg,#ca8a04,#facc15)" : "linear-gradient(90deg,#b91c1c,#f87171)";
    }
    if (B.beachHold <= 0) { finishCampaign(false); return; }
    const craftPending = B.landingCraft.some((l) => !l.dead && !l.unloaded);
    if (B.stage === "landing" && B.landingCraft.some((l) => l.unloaded)) { B.stage = "beachhead"; B.stageT = 0; setObjective("Hold Pepino Beach!", "Don't let the beach-hold meter run out"); $oTimer.textContent = "BEACHHEAD"; }
    if (B.stage === "landing" && !craftPending && B.landingCraft.every((l) => l.dead || l.unloaded) && B.stageT > 3) { B.stage = "beachhead"; B.stageT = 0; }
    if (B.stage === "beachhead" && ((B.landedTotal >= 6 && B.landedKilled >= B.landedTotal * 0.55 && !craftPending) || B.stageT > 80)) {
      B.stage = "turning"; B.stageT = 0;
      campaignEvent("turningPoint");
      if (!B.navyCalled) { B.navyCd = 0; callDillyNavy(); }
      setObjective("Push them back into the sea!", "Dilly's Navy has joined the fight"); $oTimer.textContent = "COUNTERATTACK";
    }
    if (B.stage === "turning" && ((egnd.length <= 3 && !craftPending) || B.stageT > 55)) {
      B.stage = "final"; B.stageT = 0;
      const cv = B.enemyNavy.find((s) => s.kind === "carrier" && !s.dead);
      if (cv) { cv.targetZ = 700; cv.hp = Math.min(cv.hp, 240); cv.maxHp = cv.maxHp || 460; }
      campaignEvent("finalPush");
      setObjective("Sink the flagship ADMIRAL KETCHUPOV!", "Call Dilly's Navy salvos and finish the landing force"); $oTimer.textContent = "FINAL PUSH";
    }
    if (B.stage === "final") {
      if (B.navyCd <= 0 && B.stageT > 4) callDillyNavy(); // the navy keeps hammering the flagship
      const cv = B.enemyNavy.find((s) => s.kind === "carrier");
      const flagshipDown = !cv || cv.dead || cv.sinking;
      if (flagshipDown) {
        // the rest of the landing force waves a white napkin and surrenders
        for (const e of B.enemies) if (!e.dead && e.kind !== "air") { e.dead = true; e.gone = true; scene.remove(e.mesh); }
        for (const h of B.helis) if (!h.dead) { h.dead = true; scene.remove(h.mesh); }
        finishCampaign(true);
      }
    }
  }
  function finishCampaign(won) {
    if (B.stage === "victory" || B.stage === "defeat") return;
    B.stage = won ? "victory" : "defeat"; B.stageT = 0; B.endT = 22;
    $oReady.style.display = "none"; $oBar.style.display = "none";
    setObjective(won ? "Pepino Beach is safe!" : "Pepino Beach has fallen…", won ? "Victory" : "Defeat"); $oTimer.textContent = won ? "🏆 VICTORY" : "🏳️ DEFEAT";
    if (won) addCash(10000, "PEPINO BEACH DEFENDED");
    campaignEvent(won ? "victory" : "defeat", { kills: B.kills });
  }
  function endCampaign() {
    objBox.style.display = "none";
    for (const c of B.clearedCars) { c.off = false; if (c.mesh) c.mesh.visible = true; }
    B.clearedCars.length = 0;
    if (B.campaign && C.setWaypoint && !B.atBeach) C.setWaypoint(null);
    if (B.campaign && B.stage !== "victory" && B.stage !== "defeat") campaignEvent("aborted");
    B.campaign = false; B.stage = "idle";
  }

  function clearBattleEntities() {
    skipIntro();
    for (const u of B.allies.concat(B.enemies)) scene.remove(u.mesh);
    for (const s of B.enemyNavy) scene.remove(s.mesh);
    for (const lc of B.landingCraft) scene.remove(lc.mesh);
    for (const p of B.patriots) scene.remove(p.root);
    for (const pm of B.patriotMissiles) scene.remove(pm.mesh);
    for (const h of B.helis) scene.remove(h.mesh);
    for (const sl of B.searchlights) scene.remove(sl.root);
    clearWarTrain();
    for (const bm of B.bombs) scene.remove(bm.mesh);
    for (const sh of B.shots) scene.remove(sh.mesh);
    for (const ms of B.missiles) scene.remove(ms.mesh);
    for (const t of B.turrets) scene.remove(t.mesh);
    for (const g of B.aaGuns) scene.remove(g.root);
    for (const t of B.tracers) scene.remove(t.mesh);
    for (const pp of B.popups) scene.remove(pp.spr);
    B.aaGuns.length = 0; B.tracers.length = 0; B.popups.length = 0;
    B.allies.length = 0; B.enemies.length = 0; B.enemyNavy.length = 0;
    B.landingCraft.length = 0; B.patriots.length = 0; B.patriotMissiles.length = 0;
    B.helis.length = 0; B.searchlights.length = 0;
    B.bombs.length = 0; B.shots.length = 0; B.missiles.length = 0; B.turrets.length = 0;
    window.__dgmBattleBlips = [];
    // Dock Dilly's Navy back at Naval Station Brine Point!
    B.navyCalled = false; B.navyCd = 0;
    for (const dn of DILLY_NAVY) {
      if (dn.playerControlled) continue;
      dn.deployed = false; dn.x = dn.homeX; dn.z = dn.homeZ; dn.h = dn.homeH;
      dn.mesh.position.set(dn.x, 0, dn.z); dn.mesh.rotation.set(0, dn.h, 0, "YXZ");
    }
    restoreUSSGherkin();
  }

  function disableCopsNow() {
    W.noHeat = true;
    W.stars = 0; W.heat = 0; W.bust = 0;
    if (Array.isArray(cops) && removeCop) {
      while (cops.length > 0) removeCop(cops[0]);
    }
  }

  function startBattle(zoneChoice) {
    if (window.DGM_TOMATO_ISLAND && window.DGM_TOMATO_ISLAND.state && window.DGM_TOMATO_ISLAND.state.invasionActive) window.DGM_TOMATO_ISLAND.stopInvasion();
    clearBattleEntities();
    B.prevNoHeat = !!W.noHeat;
    disableCopsNow();
    B.active = true;
    B.kills = 0;
    B.allyKills = 0;
    B.carrierHitCd = 6.5;

    const px = EXP.veh ? EXP.veh.x : (D.onFoot ? D.x : P.x);
    const pz = EXP.veh ? EXP.veh.z : (D.onFoot ? D.z : P.z);
    if (zoneChoice === "airbase" || (!zoneChoice && px > 650 && pz < -450)) {
      B.zone = { x: 1280, z: -870, name: "GHERKIN FIELD" };
    } else {
      B.zone = { x: -40, z: 356, name: "PEPINO BEACH" };
    }
    B.campaign = B.zone.name === "PEPINO BEACH" && zoneChoice !== "quick";
    B.stage = B.campaign ? "briefing" : "legacy";
    spawnWave(1);
  }

  function stopBattle() {
    if (!B.active) return;
    B.active = false;
    W.noHeat = B.prevNoHeat;
    endCampaign();
    clearBattleEntities();
    updateHudDom();
    toast("🏳️ INVASION MODE ENDED · DNS GHERKIN REFLOATED · COPS RESTORED", "gold");
  }

  // -------------------------------------------------------------------
  // 7. DAMAGE, TURRET TOSS, SHIP SINKING & MILITARY WEAPON HOOKS
  // -------------------------------------------------------------------
  const shotGeo = new THREE.BoxGeometry(0.18, 0.18, 2.2);
  const shellGeo = new THREE.BoxGeometry(0.32, 0.32, 3.0);

  function fireShot(from, tx, ty, tz, isShell = false) {
    const sx = from.x, sy = from.y + (from.kind === "air" ? -0.8 : from.kind === "troop" ? 1.25 : 2.1), sz = from.z;
    const dx = tx - sx, dy = ty - sy, dz = tz - sz;
    const L = Math.hypot(dx, dy, dz) || 1;
    const spread = isShell ? 0.045 : 0.065;
    const vx = (dx / L + rnd(-spread, spread)) * (isShell ? 150 : 195);
    const vy = (dy / L + rnd(-spread * 0.5, spread * 0.5)) * (isShell ? 150 : 195);
    const vz = (dz / L + rnd(-spread, spread)) * (isShell ? 150 : 195);
    const mat = from.side === "ally" ? (isShell ? glowGold : glowGreen) : glowRed;
    const m = new THREE.Mesh(isShell ? shellGeo : shotGeo, mat);
    m.position.set(sx, sy, sz);
    m.lookAt(sx + vx, sy + vy, sz + vz);
    scene.add(m);
    B.shots.push({
      side: from.side, isShell, mesh: m, x: sx, y: sy, z: sz, vx, vy, vz,
      dmg: isShell ? (from.kind === "air" ? 20 : 40) : 10, life: 2.3
    });
    dynGlow.add(sx, sy, sz, from.side === "ally" ? 0.35 : 1.0, from.side === "ally" ? 1.0 : 0.32, 0.2, isShell ? 5.5 : 2.6, 0.95);
    if (from.mesh && from.mesh.userData && from.mesh.userData.flash) {
      from.mesh.userData.flash.visible = true;
      from.flashT = 0.08;
    }
  }

  function damageShip(s, dmg, byPlayer = false) {
    if (s.dead || s.sinking) return;
    s.hp -= dmg;
    if (s.mesh.userData.setDamage) s.mesh.userData.setDamage(1 - Math.max(0, s.hp) / (s.maxHp || 300));
    emitSparks(s.x + rnd(-8, 8), 8, s.z + rnd(-8, 8), 14);
    if (s.hp > 0) return;
    s.sinking = true; s.sinkT = 0;
    battleBoom(s.x, 8, s.z, 2.2);
    if (window.DGM_MIL && window.DGM_MIL.tr) {
      window.DGM_MIL.tr.ring(s.x, 5, s.z, 95, 0xff8c32, 1.3);
    }
    if (byPlayer) {
      B.kills++;
      addCash(s.reward, s.name + " SUNK");
      toast(`⚓💥 ${s.name} SUNK! +$${s.reward}`, "gold");
    } else {
      B.allyKills++;
      toast(`⚓💥 DILLY'S NAVY SANK ${s.name}!`, "gold");
    }
    updateHudDom();
  }

  function damageUnit(u, dmg, byPlayer = false) {
    if (u.dead) return;
    u.hp -= dmg;
    if (u.mesh && u.mesh.userData && u.mesh.userData.setDamage) u.mesh.userData.setDamage(1 - Math.max(0, u.hp) / (u.maxHp || 100));
    emitSparks(u.x, u.y + 1.2, u.z, u.kind === "troop" ? 4 : 10);
    if (u.hp > 0) return;
    if (u.kind === "air" && !u.crashing) {
      u.crashing = true; u.vy = u.variant === "tu160" ? -8 : -10; u.deadT = 0;
      const isBomber = u.variant === "tu160";
      if (u.side === "enemy" && byPlayer) {
        B.kills++; addCash(u.reward, `${u.variant.toUpperCase()} SHOT DOWN`);
        toast(`✈️💥 ENEMY ${isBomber ? "TM-16 HEAVY BOMBER" : u.variant.toUpperCase()} SHOT DOWN! +$${u.reward}`, "gold");
      } else if (u.side === "enemy" && isBomber) {
        B.allyKills++;
        toast("🛡️💥 AIR DEFENSE SHOT DOWN A TM-16 HEAVY BOMBER!", "gold");
      }
      battleBoom(u.x, u.y, u.z, isBomber ? 2.1 : 1.15);
      if (isBomber && window.DGM_MIL && window.DGM_MIL.tr) {
        window.DGM_MIL.tr.ring(u.x, u.y, u.z, 55, 0xff7b29, 0.9);
      }
      return;
    }
    u.dead = true; u.deadT = 0;
    if (B.campaign && u.side === "enemy" && u.kind !== "air") B.landedKilled++;
    if (u.kind === "tank" && u.mesh.userData && u.mesh.userData.turret) {
      const tur = u.mesh.userData.turret;
      u.mesh.updateMatrixWorld(true);
      const wp = V3(); tur.getWorldPosition(wp);
      tur.parent.remove(tur); tur.position.copy(wp); scene.add(tur);
      B.turrets.push({ mesh: tur, x: wp.x, y: wp.y, z: wp.z, vx: rnd(-4, 4), vy: rnd(18, 26), vz: rnd(-4, 4), t: 0 });
    }
    if (u.kind !== "troop") {
      battleBoom(u.x, u.y + 1.2, u.z, u.variant === "tu160" ? 2.4 : 1.1);
    } else {
      u.mesh.rotation.x = Math.PI / 2;
      u.mesh.position.y = u.y + 0.25;
      if (u.mesh.userData.badge) u.mesh.userData.badge.visible = false;
    }
    if (u.side === "enemy") {
      if (byPlayer) {
        B.kills++; addCash(u.reward, "INVADER DESTROYED");
        if (u.kind !== "troop") toast(`💥 ENEMY ${u.kind.toUpperCase()} DESTROYED! +$${u.reward}`, "gold");
      } else B.allyKills++;
    }
    updateHudDom();
  }

  // Hooks called by dgm-military.js weapons, Warships, Picklehawk/PB-2 & PK-14D AIM-54 radar lock-on!
  window.__dgmBattleTargets = () => {
    if (!B.active) return [];
    const out = [];
    if (B.warTrain && !B.warTrain.dead) out.push(B.warTrain);
    for (const s of B.enemyNavy) if (!s.dead && !s.sinking) out.push(s);
    for (const h of B.helis) if (!h.dead && !h.crashing) out.push(h);
    for (const lc of B.landingCraft) if (!lc.dead) out.push(lc);
    for (const e of B.enemies) if (!e.dead && !e.crashing && e.kind !== "troop") out.push(e);
    return out;
  };
  window.__dgmBattleHitPoint = (x, y, z, rTank, rJet, dmg) => {
    if (window.DGM_COMMS && window.DGM_COMMS.hitTargetsArea(x, y, z, Math.max(2.5, rTank * 0.6), dmg)) return true;
    if (!B.active) return false;
    if (B.warTrain && !B.warTrain.dead) {
      for (const c of B.warTrain.cars) {
        if (Math.hypot(c.x - x, c.z - z) < 9.5 && Math.abs((c.y + 3) - y) < 6) { damageWarTrain(dmg, true); return true; }
      }
    }
    for (const h of B.helis) {
      if (h.dead) continue;
      if (Math.hypot(h.x - x, h.y - y, h.z - z) < rJet + 6) { damageHeli(h, dmg, true); return true; }
    }
    for (const s of B.enemyNavy) {
      if (s.dead || s.sinking) continue;
      if (Math.hypot(s.x - x, s.z - z) < s.radius && Math.abs(8 - y) < 26) { damageShip(s, dmg, true); return true; }
    }
    for (const lc of B.landingCraft) {
      if (lc.dead) continue;
      if (Math.hypot(lc.x - x, lc.z - z) < 12 && Math.abs(lc.y + 2 - y) < 8) { damageUnit(lc, dmg, true); return true; }
    }
    for (const e of B.enemies) {
      if (e.dead) continue;
      if (e.kind === "air") {
        const hitR = e.variant === "tu160" ? rJet + 11 : rJet + 3;
        if (Math.hypot(e.x - x, e.y - y, e.z - z) < hitR) { damageUnit(e, dmg, true); return true; }
      } else {
        const r = e.kind === "troop" ? 2.2 : rTank;
        if (Math.hypot(e.x - x, e.z - z) < r && Math.abs((e.y + 1.2) - y) < 3.0) { damageUnit(e, dmg, true); return true; }
      }
    }
    return false;
  };
  window.__dgmBattleHitArea = (x, y, z, radius, dmg) => {
    if (window.DGM_COMMS) window.DGM_COMMS.hitTargetsArea(x, y, z, radius, dmg * 0.9);
    if (!B.active) return;
    if (B.warTrain && !B.warTrain.dead) {
      if (B.warTrain.cars.some((c) => Math.hypot(c.x - x, c.z - z) < radius + 10)) damageWarTrain(dmg, true);
    }
    for (const h of B.helis) {
      if (h.dead) continue;
      if (Math.hypot(h.x - x, h.y - y, h.z - z) < radius + 11) damageHeli(h, dmg, true);
    }
    for (const s of B.enemyNavy) {
      if (s.dead || s.sinking) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < radius + s.radius) damageShip(s, dmg * 1.15, true);
    }
    for (const lc of B.landingCraft) {
      if (lc.dead) continue;
      if (Math.hypot(lc.x - x, lc.z - z) < radius + 12) damageUnit(lc, dmg, true);
    }
    for (const e of B.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, (e.y + 1) - y, e.z - z);
      const pad = e.variant === "tu160" ? 14 : e.kind === "air" ? 7 : 2.5;
      if (d < radius + pad) damageUnit(e, dmg * clamp(1 - d / (radius + pad + 4), 0.25, 1), true);
    }
  };

  // -------------------------------------------------------------------
  // 8. MAIN PER-FRAME COMBINED-ARMS SIMULATION TICK
  // -------------------------------------------------------------------
  function nearestFoe(u) {
    const list = u.side === "ally" ? B.enemies : B.allies;
    let best = null, bd = Infinity;
    if (u.kind === "air") {
      // Air-to-air engagement priority: Allied interceptors hunt Tm-16 heavy bombers & Tk-35/Tk-57 escorts first!
      let bestScore = Infinity;
      for (const o of list) {
        if (o.dead || o.crashing || o.kind !== "air") continue;
        const d = Math.hypot(o.x - u.x, (o.y - u.y) * 1.2, o.z - u.z);
        if (d > 860) continue;
        const score = d - (u.side === "ally" && o.variant === "tu160" ? 210 : 0);
        if (score < bestScore) { bestScore = score; best = o; }
      }
      if (best) return best;
    }
    for (const o of list) {
      if (o.dead || o.crashing) continue;
      if (u.kind !== "air" && o.kind === "air") continue;
      const d = Math.hypot(o.x - u.x, o.z - u.z);
      if (d < bd) { bd = d; best = o; }
    }
    // Coastal defending tanks, troops & planes also engage approaching Amphibious Landing Craft!
    if (u.side === "ally") {
      const lcRange = u.kind === "air" ? 560 : 230;
      for (const lc of B.landingCraft) {
        if (lc.dead) continue;
        const d = Math.hypot(lc.x - u.x, lc.z - u.z);
        if (d < lcRange && d < bd) { bd = d; best = lc; }
      }
    }
    if (u.side === "enemy" && C.mode === "game" && B.introT <= 0) {
      const px = EXP.veh ? EXP.veh.x : (D.onFoot ? D.x : P.x);
      const py = EXP.veh ? EXP.veh.y : (D.onFoot ? D.y : P.y);
      const pz = EXP.veh ? EXP.veh.z : (D.onFoot ? D.z : P.z);
      const pd = Math.hypot(px - u.x, pz - u.z);
      if (pd < bd && (u.kind === "air" || Math.abs(py - u.y) < 18)) return { x: px, y: py, z: pz, isPlayer: true };
    }
    return best;
  }

  function updateBattle(dt) {
    // Always spin Naval Base & Dilly Navy radars even at peace!
    if (baseRadar) baseRadar.rotation.y += dt * 1.6;
    for (const dn of DILLY_NAVY) {
      if (dn.mesh.userData.radar) dn.mesh.userData.radar.rotation.y += dt * 2.2;
      if (dn.mesh.userData.flag) dn.mesh.userData.flag.rotation.y = Math.sin(C.gameTime * 5.0) * 0.28;
      if (dn.playerControlled) continue;
      if (dn.deployed) {
        // Steam out of Naval Station Brine Point toward the invasion zone!
        const dx = dn.battleX - dn.x, dz = dn.battleZ - dn.z, d = Math.hypot(dx, dz);
        if (d > 14) {
          const wantH = Math.atan2(dx, dz);
          dn.h += wrapA(wantH - dn.h) * Math.min(1, dt * 1.4);
          dn.x += Math.sin(dn.h) * 52 * dt;
          dn.z += Math.cos(dn.h) * 52 * dt;
          if (Math.random() < dt * 22) spawnQ(0, dn.x - Math.sin(dn.h) * 44, 0.2, dn.z - Math.cos(dn.h) * 44, rnd(-2, 2), 0.8, rnd(-2, 2), 1.6, 4.5, 0.92, 0.96, 1, 0, 1.5);
        } else {
          dn.h += wrapA(0.25 - dn.h) * Math.min(1, dt * 1.2); // broadside toward enemy fleet!
        }
        dn.mesh.position.set(dn.x, Math.sin(C.gameTime * 1.4 + dn.homeX) * 0.35, dn.z);
        dn.mesh.rotation.set(0, dn.h, Math.sin(C.gameTime * 1.2) * 0.02, "YXZ");
        dn.fireCd -= dt;
        if (B.active && dn.fireCd <= 0) {
          const foeShip = B.enemyNavy.find((s) => !s.dead && !s.sinking);
          const foeLand = B.enemies.find((e) => !e.dead && e.kind !== "troop");
          const tgt = foeShip || foeLand;
          if (tgt) {
            launchCruiseMissile("ally", dn.x, 8.5, dn.z + 14, tgt.x, (tgt.y || 3) + 3, tgt.z, 65, true);
            dn.fireCd = rnd(4.5, 6.8);
          } else dn.fireCd = 2.0;
        }
      } else {
        dn.mesh.position.y = Math.sin(C.gameTime * 1.3 + dn.homeX) * 0.22;
      }
    }

    if (B.navyCd > 0) B.navyCd = Math.max(0, B.navyCd - dt);
    if (!B.active || (C.mode !== "game" && C.mode !== "trailer")) return;

    // KEEP COPS 100% DISABLED WHILE INVASION MODE IS ACTIVE!
    disableCopsNow();
    if (B.campaign) campaignTick(dt);

    // -----------------------------------------------------------------
    // A. OPENING AIR-RAID & SLOW SEA-APPROACH CAMERA SWEEP (skippable!)
    // -----------------------------------------------------------------
    if (B.introT > 0) {
      B.introT = Math.max(0, B.introT - dt);
      const p = clamp(1 - B.introT / B.introTotal, 0, 1);
      if (p < 0.52) {
        const u1 = p / 0.52;
        C.camOverride = [
          lerp(-18, -52, u1), lerp(10.5, 19, u1), lerp(314, 326, u1),
          lerp(-34, -18, u1), lerp(44, 54, u1), lerp(465, 430, u1), 64
        ];
        if ($introTxt) $introTxt.textContent = "🚨 AIR RAID ALERT · TM-16 HEAVY BOMBERS OVERHEAD · BRINE SHIELD AIR DEFENSE & ALLIED PLANES ENGAGED!";
      } else {
        const u2 = (p - 0.52) / 0.48;
        C.camOverride = [
          lerp(-56, -118, u2), lerp(22, 48, u2), lerp(332, 412, u2),
          lerp(-10, 58, u2), lerp(12, 8, u2), lerp(640, 880, u2), 58
        ];
        if ($introTxt) $introTxt.textContent = "🚤 ENEMY ARMADA & 6 LANDING CRAFT SLOWLY APPROACHING FROM THE PACIFIC — HOLD PEPINO BEACH!";
      }
      if (B.introT <= 0) {
        C.camOverride = null;
        introBar.style.display = "none";
      }
    }

    const blips = [];
    // Add Dilly's Navy blips when deployed!
    if (B.navyCalled) {
      for (const dn of DILLY_NAVY) blips.push({ x: dn.x, z: dn.z, side: "ally", kind: "ship", col: "#38bdf8", r: 6.4, shape: "sq", dead: false });
    }

    // -----------------------------------------------------------------
    // B. LIVE ALLIED BS-104 BRINE SHIELD AIR DEFENSE BATTERIES!
    // -----------------------------------------------------------------
    for (const pat of B.patriots) {
      let threat = null, tKind = "air", bestScore = Infinity;
      // 1st priority: intercept incoming enemy cruise missiles!
      for (const ms of B.missiles) {
        if (ms.side !== "enemy") continue;
        const d = Math.hypot(ms.x - pat.x, ms.z - pat.z);
        if (d < 560 && d - 160 < bestScore) { bestScore = d - 160; threat = ms; tKind = "missile"; }
      }
      // 2nd priority: shoot down overhead Tm-16 Heavy Bombers & Tk-35/Tk-57 fighters!
      if (!threat) {
        for (const e of B.enemies) {
          if (e.dead || e.crashing || e.kind !== "air") continue;
          const d = Math.hypot(e.x - pat.x, e.z - pat.z);
          if (d > 760) continue;
          const score = d - (e.variant === "tu160" ? 180 : 0);
          if (score < bestScore) { bestScore = score; threat = e; tKind = "air"; }
        }
      }
      if (threat) {
        const wantY = Math.atan2(threat.x - pat.x, threat.z - pat.z);
        pat.launcher.rotation.y += wrapA(wantY - pat.launcher.rotation.y) * Math.min(1, dt * 3.8);
        pat.radar.rotation.y += wrapA(wantY - pat.radar.rotation.y) * Math.min(1, dt * 4.5);
        pat.fireCd -= dt;
        if (pat.fireCd <= 0) {
          launchPatriotMissile(pat, threat, tKind);
          pat.fireCd = rnd(2.6, 3.8);
        }
      } else {
        pat.radar.rotation.y += dt * 0.9;
        pat.fireCd = Math.max(0.4, pat.fireCd - dt);
      }
      blips.push({ x: pat.x, z: pat.z, side: "ally", kind: "patriot", col: "#4ade80", r: 5.0, shape: "tri", dead: false });
    }

    // Step Homing BS-104 Brine Shield Air Defense SAM Interceptors!
    for (let i = B.patriotMissiles.length - 1; i >= 0; i--) {
      const pm = B.patriotMissiles[i];
      pm.life -= dt;
      const alive = pm.targetKind === "missile"
        ? B.missiles.includes(pm.target)
        : (pm.target && !pm.target.dead && !pm.target.crashing);
      if (pm.boostT > 0) {
        pm.boostT -= dt;
      } else if (alive) {
        const dx = pm.target.x - pm.x, dy = (pm.target.y || 80) - pm.y, dz = pm.target.z - pm.z;
        const L = Math.hypot(dx, dy, dz) || 1;
        pm.vx = lerp(pm.vx, dx / L * 225, Math.min(1, dt * 7.5));
        pm.vy = lerp(pm.vy, dy / L * 225, Math.min(1, dt * 7.5));
        pm.vz = lerp(pm.vz, dz / L * 225, Math.min(1, dt * 7.5));
      } else if (pm.life > 0.45) {
        pm.life = 0.45; // clean mid-air self-destruct if threat already fell
      }
      pm.x += pm.vx * dt; pm.y += pm.vy * dt; pm.z += pm.vz * dt;
      pm.mesh.position.set(pm.x, pm.y, pm.z);
      pm.mesh.lookAt(pm.x + pm.vx, pm.y + pm.vy, pm.z + pm.vz);
      // Iconic thick white Brine Shield SAM contrail arching into the sky!
      if (Math.random() < dt * 75) {
        spawnQ(0, pm.x, pm.y, pm.z, rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), 2.4, 2.8, 0.96, 0.98, 1.0, 0, 0.72);
      }
      let detonate = pm.life <= 0 || pm.y < 0;
      if (!detonate && alive) {
        const d = Math.hypot(pm.target.x - pm.x, (pm.target.y || 80) - pm.y, pm.target.z - pm.z);
        const prox = pm.targetKind === "missile" ? 16 : (pm.target.variant === "tu160" ? 20 : 12);
        if (d < prox) {
          detonate = true;
          if (pm.targetKind === "missile") {
            const mi = B.missiles.indexOf(pm.target);
            if (mi >= 0) {
              scene.remove(pm.target.mesh);
              B.missiles.splice(mi, 1);
              if (Math.random() < 0.45) toast("🛡️ BRINE SHIELD AIR DEFENSE INTERCEPTED ENEMY CRUISE MISSILE!", "gold");
            }
          } else {
            damageUnit(pm.target, pm.target.variant === "tu160" ? 58 : 72, false);
          }
        }
      }
      if (detonate) {
        battleBoom(pm.x, Math.max(2, pm.y), pm.z, 1.05);
        if (window.DGM_MIL && window.DGM_MIL.tr) {
          window.DGM_MIL.tr.ring(pm.x, Math.max(2, pm.y), pm.z, 26, 0xfef08a, 0.55);
        }
        emitSmoke(pm.x, Math.max(2, pm.y), pm.z, 1.0, 3.2, 0.9, 0.35);
        scene.remove(pm.mesh);
        B.patriotMissiles.splice(i, 1);
      }
    }

    // Animate DNS Gherkin PCV-69 taking Enemy Naval Barrage & Dramatically Sinking!
    const cv = window.DGM_SETPIECES && window.DGM_SETPIECES.carrier;
    if (cv && cv.root) {
      if (!B.carrierSinking && !B.carrierSunk && !(B.campaign && (B.stage === "briefing" || B.stage === "raid")) && B.enemyNavy.some((s) => !s.dead && !s.sinking)) {
        B.carrierHitCd -= dt;
        if (B.carrierHitCd <= 0) {
          B.carrierHitCd = 4.6;
          const shooter = B.enemyNavy.find((s) => !s.dead && !s.sinking && s.kind === "sub") || B.enemyNavy.find((s) => !s.dead && !s.sinking);
          if (shooter) {
            launchCruiseMissile("enemy", shooter.x, 9, shooter.z, cv.x + rnd(-55, 55), cv.deckY + 2, cv.z + rnd(-12, 12), 34, shooter.kind === "sub");
          }
        }
      }
      if (B.carrierSinking && !B.carrierSunk) {
        cv.sinkT = (cv.sinkT || 0) + dt;
        const p = clamp(cv.sinkT / 14.0, 0, 1);
        cv.root.position.y = lerp(0, -16.5, p * p);
        cv.root.rotation.x = lerp(0, 0.26, p);  // dramatic starboard list!
        cv.root.rotation.z = lerp(0, -0.14, p); // dramatic bow-down plunge!
        // Towering black smoke & churning frothy white bubbles as DNS Gherkin sinks!
        if (Math.random() < dt * 22) {
          emitSmoke(cv.x + rnd(-75, 75), Math.max(0.5, cv.deckY + cv.root.position.y), cv.z + rnd(-18, 18), 1.4, 5.2, 1.4, 0.45);
          spawnQ(0, cv.x + rnd(-95, 95), 0.2, cv.z + rnd(-22, 22), rnd(-4, 4), rnd(2, 6), rnd(-4, 4), 2.0, 6.2, 0.94, 0.97, 1, 0, 1.4);
        }
        if (p >= 1) { B.carrierSunk = true; B.carrierSinking = false; updateHudDom(); }
      }
    }

    // -----------------------------------------------------------------
    // C. SLOWLY APPROACHING ENEMY INVASION ARMADA (Steaming in from Deep Pacific!)
    // -----------------------------------------------------------------
    for (const s of B.enemyNavy) {
      if (s.dead) continue;
      if (s.mesh.userData && s.mesh.userData.radar && !s.sinking) s.mesh.userData.radar.rotation.y += dt * 1.9;
      if (s.mesh.userData && s.mesh.userData.flag && !s.sinking) s.mesh.userData.flag.rotation.y = Math.sin(C.gameTime * 5.2 + s.x) * 0.28;
      if (s.kind === "carrier" && !s.sinking && Math.random() < dt * 12) {
        // Classic Ketchupov thick black diesel funnel smoke!
        const f = s.mesh.userData.funnel;
        const wx = s.x + f.x * Math.cos(s.h) + f.z * Math.sin(s.h);
        const wz = s.z - f.x * Math.sin(s.h) + f.z * Math.cos(s.h);
        emitSmoke(wx, f.y, wz, 1.2, 4.8, 1.1, 0.35);
      }
      if (s.sinking) {
        s.sinkT += dt;
        const p = clamp(s.sinkT / 8.0, 0, 1);
        s.mesh.position.y = lerp(0, -18, p * p);
        s.mesh.rotation.z = lerp(0, 0.34, p);
        s.mesh.rotation.x = lerp(0, -0.18, p);
        if (Math.random() < dt * 18) emitSmoke(s.x + rnd(-20, 20), Math.max(0.4, 8 - p * 10), s.z + rnd(-20, 20), 1.2, 4.0, 1.2, 0.4);
        if (p >= 1) { s.dead = true; scene.remove(s.mesh); }
        continue;
      }
      // Slowly steam northward from offshore horizon toward coastal bombardment stations (holding offshore during the raid)!
      const holding = B.campaign && (B.stage === "briefing" || B.stage === "raid");
      const goalZ = holding && s.holdZ != null ? s.holdZ : s.targetZ;
      if (goalZ != null && s.z > goalZ) {
        s.z = Math.max(goalZ, s.z - 11.5 * dt);
        s.mesh.position.z = s.z;
        if (Math.random() < dt * 18) {
          const wakeOff = s.kind === "carrier" ? 72 : s.kind === "sub" ? 54 : 46;
          spawnQ(0, s.x + rnd(-6, 6), 0.25, s.z + wakeOff, rnd(-2.5, 2.5), 0.7, 3.5, 2.4, 6.2, 0.93, 0.97, 1, 0, 1.5);
        }
      } else if (s.battleH != null) {
        s.h += wrapA(s.battleH - s.h) * Math.min(1, dt * 0.45);
        s.mesh.rotation.y = s.h;
      }
      s.mesh.position.y = Math.sin(C.gameTime * 1.1 + s.x * 0.02) * 0.35;
      if (holding) { s.fireCd = Math.max(s.fireCd, 2); blips.push({ x: s.x, z: s.z, side: "enemy", kind: s.kind, col: s.kind === "sub" ? "#f97316" : "#ef4444", r: s.kind === "carrier" ? 7.8 : 6.0, shape: s.kind === "carrier" ? "star" : "sq", dead: false }); continue; }
      s.fireCd -= dt;
      if (s.fireCd <= 0) {
        // Fire anti-ship / shore-bombardment missiles (Octomato-class Sub launches straight up from its 20 SLBM silos!)
        const allyTarget = B.navyCalled ? DILLY_NAVY[0] : (B.allies.find((a) => !a.dead) || { x: B.zone.x, y: 2, z: B.zone.z });
        launchCruiseMissile("enemy", s.x + rnd(-8, 8), s.kind === "sub" ? 5.5 : 10, s.z + rnd(-8, 8), allyTarget.x, (allyTarget.y || 2) + 2, allyTarget.z, 35, s.kind === "sub");
        s.fireCd = rnd(5.8, 8.8);
      }
      blips.push({
        x: s.x, z: s.z, side: "enemy", kind: s.kind,
        col: s.kind === "sub" ? "#f97316" : "#ef4444",
        r: s.kind === "carrier" ? 7.8 : s.kind === "sub" ? 6.8 : 6.0,
        shape: s.kind === "carrier" ? "star" : "sq", dead: false
      });
    }

    // -----------------------------------------------------------------
    // D. 6 SLOWLY APPROACHING AMPHIBIOUS LANDING CRAFT + FULL CARGO UNLOAD!
    // -----------------------------------------------------------------
    for (const lc of B.landingCraft) {
      if (lc.dead) {
        lc.deadT = (lc.deadT || 0) + dt;
        if (lc.mesh.userData.badge) lc.mesh.userData.badge.visible = false;
        lc.mesh.rotation.z = lerp(lc.mesh.rotation.z, 0.24, Math.min(1, dt * 1.5));
        lc.mesh.position.y = lerp(lc.mesh.position.y, -1.65, Math.min(1, dt * 1.2));
        if (lc.deadT < 10 && Math.random() < dt * 10) emitSmoke(lc.x + rnd(-2, 2), Math.max(0.2, lc.mesh.position.y + 1.8), lc.z + rnd(-4, 4), 0.7, 2.5, 0.7, 0.3);
        continue;
      }
      if (lc.mesh.userData.badge) lc.mesh.userData.badge.rotation.y += dt * 2.5;
      if (lc.mesh.userData.fans && !lc.beached) for (const f of lc.mesh.userData.fans) f.rotation.z += dt * 18;
      if (lc.mesh.userData.radar) lc.mesh.userData.radar.rotation.y += dt * 2.0;
      if (!lc.beached) {
        lc.z -= (lc.speed || 10.6) * dt;
        lc.mesh.position.set(lc.x, -0.45 + Math.sin(C.gameTime * 2.4 + lc.x) * 0.25, lc.z);
        if (Math.random() < dt * 22) spawnQ(0, lc.x + rnd(-3.4, 3.4), -0.25, lc.z + 10.5, rnd(-2.2, 2.2), 0.9, 4.2, 1.6, 3.8, 0.94, 0.97, 1, 0, 1.35);
        if (lc.z <= lc.targetZ) {
          lc.beached = true;
          lc.z = lc.targetZ;
        }
      } else {
        // Lower hinged hydraulic assault ramp onto Pepino Beach & storm out full armor + infantry cargo!
        lc.rampT = Math.min(1, lc.rampT + dt * 1.05);
        if (lc.mesh.userData.ramp) lc.mesh.userData.ramp.rotation.x = lc.rampT * 1.48;
        if (!lc.unloaded && lc.rampT > 0.85) {
          const firstBeach = !B.landingCraft.some((o) => o !== lc && o.unloaded);
          lc.unloaded = true;
          const manifest = lc.cargo && lc.cargo.length ? lc.cargo : ["troop", "troop"];
          for (let ci = 0; ci < manifest.length; ci++) {
            const ck = manifest[ci];
            const ox = (ci - (manifest.length - 1) / 2) * (ck === "troop" ? 3.8 : 7.5);
            const oz = (EK.real ? -21 : -11.5) - (ck === "troop" ? rnd(0, 6) : ci * 2.2);
            spawnUnit("enemy", ck, lc.x + ox, lc.z + oz, Math.PI);
          }
          if (B.campaign) B.landedTotal += manifest.length;
          if (firstBeach) { toast("🚤 LANDING CRAFT BEACHED! T-90Ms, BTR-82As & RATTOMATO TROOPS STORMING PEPINO BEACH!", "red"); if (B.campaign) campaignEvent("firstWave"); }
        }
      }
      blips.push({ x: lc.x, z: lc.z, side: "enemy", kind: "lcac", col: "#fb923c", r: 5.2, shape: "sq", dead: false });
    }

    // -----------------------------------------------------------------
    // E. FALLING TM-16 HEAVY BOMBER TAB-500 CARPET BOMBS!
    // -----------------------------------------------------------------
    for (let i = B.bombs.length - 1; i >= 0; i--) {
      const b = B.bombs[i];
      b.life -= dt;
      b.vy -= 26 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);
      b.mesh.lookAt(b.x + b.vx, b.y + b.vy, b.z + b.vz);
      if (Math.random() < dt * 20) spawnQ(0, b.x, b.y, b.z, 0, 0.5, 0, 0.7, 1.1, 0.35, 0.35, 0.38, 0, 0.35);
      const gy = Math.max(0.05, groundH(b.x, b.z));
      if (b.y <= gy || b.life <= 0) {
        battleBoom(b.x, gy + 0.6, b.z, 1.45);
        if (window.DGM_MIL && window.DGM_MIL.tr) {
          window.DGM_MIL.tr.ring(b.x, gy + 0.5, b.z, 26, 0xff8c32, 0.7);
        }
        emitSmoke(b.x, gy + 1.4, b.z, 1.1, 4.0, 1.0, 0.45);
        const raidBomb = B.campaign && B.stage === "raid";
        for (const a of B.allies) {
          if (!a.dead && a.kind !== "air" && Math.hypot(a.x - b.x, a.z - b.z) < (raidBomb ? 8 : 16)) damageUnit(a, raidBomb ? 6 : 32, false);
        }
        if (raidBomb) slapstickImpact(b.x, gy, b.z);
        if (B.introT <= 0 && Math.hypot(D.x - b.x, D.z - b.z) < 130) camState.shake = Math.min(0.65, camState.shake + 0.22);
        scene.remove(b.mesh);
        B.bombs.splice(i, 1);
      }
    }

    // Step Cruise Missiles (Dillahawks, Octomato-class SLBMs, Moskits!)
    for (let i = B.missiles.length - 1; i >= 0; i--) {
      const m = B.missiles[i];
      m.life -= dt;
      if (m.climbT > 0) {
        m.climbT -= dt;
      } else {
        const dx = m.tx - m.x, dy = m.ty - m.y, dz = m.tz - m.z;
        const L = Math.hypot(dx, dy, dz) || 1;
        m.vx = lerp(m.vx, dx / L * 145, Math.min(1, dt * 3.2));
        m.vy = lerp(m.vy, dy / L * 145, Math.min(1, dt * 3.2));
        m.vz = lerp(m.vz, dz / L * 145, Math.min(1, dt * 3.2));
      }
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      m.mesh.position.set(m.x, m.y, m.z);
      m.mesh.lookAt(m.x + m.vx, m.y + m.vy, m.z + m.vz);
      if (Math.random() < dt * 30) {
        spawnQ(0, m.x, m.y, m.z, 0, 0, 0, 1.5, 2.2, m.side === "ally" ? 0.65 : 0.98, m.side === "ally" ? 0.92 : 0.85, m.side === "ally" ? 1.0 : 0.72, 0, 1.0);
      }
      const distT = Math.hypot(m.tx - m.x, m.ty - m.y, m.tz - m.z);
      if (distT < 16 || m.life <= 0 || m.y < -1) {
        if (m.side === "enemy" && cv && Math.hypot(m.x - cv.x, m.z - cv.z) < 135) {
          triggerCarrierDamage(m.dmg);
        } else if (m.side === "ally") {
          for (const s of B.enemyNavy) if (!s.dead && !s.sinking && Math.hypot(s.x - m.x, s.z - m.z) < s.radius + 24) damageShip(s, m.dmg, false);
          for (const lc of B.landingCraft) if (!lc.dead && Math.hypot(lc.x - m.x, lc.z - m.z) < 22) damageUnit(lc, m.dmg, false);
          for (const e of B.enemies) if (!e.dead && Math.hypot(e.x - m.x, e.z - m.z) < 22) damageUnit(e, m.dmg, false);
          battleBoom(m.x, Math.max(1, m.y), m.z, 1.35);
        } else {
          battleBoom(m.x, Math.max(1, m.y), m.z, 0.95);
        }
        scene.remove(m.mesh);
        B.missiles.splice(i, 1);
      }
    }

    // Check Dilly on-foot weapons & Monster Truck/Tank crushing!
    if (Array.isArray(PROJ)) {
      for (const pr of PROJ) {
        if (!pr || pr.dead) continue;
        for (const e of B.enemies) {
          if (e.dead || e.kind === "air") continue;
          if (Math.hypot(e.x - pr.x, e.z - pr.z) < (e.kind === "troop" ? 2.4 : 4.2) && Math.abs((e.y + 1.1) - pr.y) < 2.8) damageUnit(e, 45, true);
        }
      }
    }
    const pv = EXP.veh;
    if (pv && (pv.id === "monster" || pv.id === "tank") && Math.abs(pv.speed || 0) > 5) {
      for (const e of B.enemies) {
        if (e.dead || e.kind === "air") continue;
        if (Math.hypot(e.x - pv.x, e.z - pv.z) < 4.8 && Math.abs(e.y - pv.y) < 3.0) {
          damageUnit(e, 140, true); sfxCrash(14); camState.shake += 0.3;
        }
      }
    }

    // -----------------------------------------------------------------
    // F. STEP GROUND & AIR UNITS (Tm-16 Heavy Bombers, PK-14D/PK-22, Tk-35/Tk-57, Armor & Troops!)
    // -----------------------------------------------------------------
    const allUnits = B.allies.concat(B.enemies);
    for (const u of allUnits) {
      if (u.dead) {
        u.deadT += dt;
        if (!u.gone && u.kind !== "troop" && u.deadT < 8 && Math.random() < dt * 8) emitSmoke(u.x, u.y + 1.4, u.z, 0.5, 1.9, 0.5, 0.25);
        continue;
      }
      blips.push({
        x: u.x, z: u.z, side: u.side, kind: u.kind, dead: false,
        col: u.variant === "tu160" ? "#facc15" : undefined,
        r: u.variant === "tu160" ? 6.8 : undefined,
        shape: u.variant === "tu160" ? "star" : undefined
      });
      if (u.mesh.userData && u.mesh.userData.badge) u.mesh.userData.badge.rotation.y += dt * 2.8;
      if (u.flashT > 0) {
        u.flashT -= dt;
        if (u.flashT <= 0 && u.mesh.userData && u.mesh.userData.flash) u.mesh.userData.flash.visible = false;
      }
      if (u.mesh.userData && u.mesh.userData.burners) {
        const bp = 0.88 + Math.sin(C.gameTime * 34 + u.phase) * 0.16;
        for (const b of u.mesh.userData.burners) b.scale.set(1, 1, bp);
      }
      u.fireCd -= dt;

      if (u.kind === "air") {
        const isBomber = u.variant === "tu160";
        if (u.crashing) {
          u.vy -= (isBomber ? 14 : 18) * dt;
          u.x += Math.sin(u.h) * u.speed * dt; u.z += Math.cos(u.h) * u.speed * dt; u.y += u.vy * dt;
          u.roll += dt * (isBomber ? 1.8 : 4.2);
          u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0.42, u.h, u.roll, "YXZ");
          if (Math.random() < dt * (isBomber ? 44 : 28)) {
            emitSmoke(u.x + rnd(-3, 3), u.y, u.z + rnd(-3, 3), isBomber ? 1.6 : 0.8, isBomber ? 4.8 : 2.2, isBomber ? 1.2 : 0.6, 0.32);
            if (isBomber) emitSparks(u.x, u.y, u.z, 6);
          }
          if (u.y <= Math.max(0.5, groundH(u.x, u.z)) + 2.0) damageUnit(u, 999, false);
          continue;
        }

        if (isBomber) {
          // Colossal Tm-16 "Blackjar" Heavy Strategic Bomber: straight-in V-formation air raid pass, then wide bombing circuit!
          if (u.raidRun) {
            u.h = lerp(u.h, Math.PI, Math.min(1, dt * 2.0));
            u.roll = lerp(u.roll, 0, Math.min(1, dt * 3.0));
            u.x += Math.sin(u.h) * u.speed * dt;
            u.z += Math.cos(u.h) * u.speed * dt;
            u.y = lerp(u.y, u.cruiseAlt, Math.min(1, dt * 1.2));
            if (u.egress && u.z < B.zone.z - 190) {
              if (u.z < B.zone.z - 1500) { u.dead = true; u.gone = true; scene.remove(u.mesh); }
            } else if (u.z < B.zone.z - 190) {
              u.raidRun = false;
              u.orbitAng = Math.atan2(u.z - (B.zone.z + 65), u.x - B.zone.x);
            }
          } else {
            u.orbitAng -= dt * 0.14;
            const tx = B.zone.x + Math.cos(u.orbitAng) * u.orbitR;
            const tz = B.zone.z + Math.sin(u.orbitAng) * u.orbitR + 85;
            const wantH = Math.atan2(tx - u.x, tz - u.z);
            const dh = wrapA(wantH - u.h);
            u.h += clamp(dh, -0.55 * dt, 0.55 * dt);
            u.roll = lerp(u.roll, clamp(-dh * 0.75, -0.28, 0.28), Math.min(1, dt * 3.0));
            u.x += Math.sin(u.h) * u.speed * dt;
            u.z += Math.cos(u.h) * u.speed * dt;
            u.y = lerp(u.y, u.cruiseAlt + Math.sin(u.orbitAng + u.phase) * 6, Math.min(1, dt * 1.1));
          }
          u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.h, u.roll, "YXZ");
          // Thick quad high-altitude jet contrails behind the 4 TK-32 afterburners!
          if (Math.random() < dt * 28) {
            const rx = Math.cos(u.h), rz = -Math.sin(u.h);
            const bx = u.x - Math.sin(u.h) * 14, bz = u.z - Math.cos(u.h) * 14;
            for (const off of [-4.2, 4.2]) {
              spawnQ(0, bx + rx * off, u.y - 1.5, bz + rz * off, 0, 0, 0, 2.2, 1.35, 0.94, 0.96, 1.0, 0, 0);
            }
          }
          // Carpet-bombing sticks of TAB-500 iron bombs when passing over the coast & boardwalk!
          const overTarget = u.z < B.zone.z + 220 && u.z > B.zone.z - 220 && Math.abs(u.x - B.zone.x) < 280;
          if (u.bombBurst > 0) {
            u.bombStep -= dt;
            if (u.bombStep <= 0) {
              dropBomberBomb(u);
              u.bombBurst--;
              u.bombStep = 0.36;
            }
          } else if (overTarget) {
            u.bombCd -= dt;
            if (u.bombCd <= 0) {
              u.bombBurst = 3;
              u.bombStep = 0;
              u.bombCd = rnd(5.2, 6.8);
            }
          }
          continue;
        }

        // Engaged Air Superiority Fighters (Allied PK-14D / PK-22 vs Enemy Tk-35 / Tk-57)!
        const foe = nearestFoe(u);
        let tx, ty, tz;
        if (foe && foe.kind === "air" && Math.hypot(foe.x - u.x, foe.z - u.z) < 560) {
          // Actively bank & intercept opposing bombers & fighters overhead!
          tx = foe.x + Math.sin(foe.h || 0) * 32;
          tz = foe.z + Math.cos(foe.h || 0) * 32;
          ty = clamp((foe.y || 88) + Math.sin(C.gameTime * 1.4 + u.phase) * 8, 56, 138);
        } else {
          u.orbitAng += dt * (u.side === "ally" ? 0.38 : -0.35);
          tx = B.zone.x + Math.cos(u.orbitAng) * u.orbitR;
          tz = B.zone.z + Math.sin(u.orbitAng) * u.orbitR + 80;
          ty = 72 + Math.sin(u.orbitAng * 2 + u.phase) * 16;
        }
        const wantH = Math.atan2(tx - u.x, tz - u.z);
        const dh = wrapA(wantH - u.h);
        u.h += clamp(dh, -1.9 * dt, 1.9 * dt);
        u.roll = lerp(u.roll, clamp(-dh * 1.5, -0.86, 0.86), Math.min(1, dt * 5));
        u.x += Math.sin(u.h) * u.speed * dt; u.z += Math.cos(u.h) * u.speed * dt; u.y = lerp(u.y, ty, Math.min(1, dt * 1.8));
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.h, u.roll, "YXZ");
        if (Math.random() < dt * 18) spawnQ(0, u.x - Math.sin(u.h) * 8, u.y, u.z - Math.cos(u.h) * 8, 0, 0, 0, 1.25, 0.65, 0.92, 0.95, 1, 0, 0);
        if (u.fireCd <= 0) {
          if (foe && Math.hypot(foe.x - u.x, foe.z - u.z) < 420) {
            const aimY = foe.kind === "air" ? foe.y : (foe.y || 0) + 1.5;
            fireShot(u, foe.x, aimY, foe.z, true);
            if (foe.kind === "air") fireShot(u, foe.x + rnd(-2, 2), aimY + rnd(-1, 1), foe.z + rnd(-2, 2), false);
            u.fireCd = foe.kind === "air" ? rnd(0.85, 1.55) : rnd(1.5, 2.5);
          } else u.fireCd = 0.65;
        }
        continue;
      }

      const foe = nearestFoe(u);
      const standOff = u.kind === "tank" ? 54 : u.kind === "btr" ? 42 : 28;
      if (foe) {
        const dx = foe.x - u.x, dz = foe.z - u.z, d = Math.hypot(dx, dz) || 1;
        const wantH = Math.atan2(dx, dz);
        // Keep defending coastal forces on Pepino Beach sand rather than wading out into deep ocean!
        const blockedBySea = u.side === "ally" && foe.kind === "lcac" && u.z > 374;
        if (d > standOff && !blockedBySea) {
          u.h += wrapA(wantH - u.h) * Math.min(1, dt * (u.kind === "troop" ? 6 : 2.5));
          const nx = u.x + Math.sin(u.h) * u.speed * dt, nz = u.z + Math.cos(u.h) * u.speed * dt;
          if (!solidAt(nx, nz) && !(u.side === "ally" && nz > 382)) { u.x = nx; u.z = nz; }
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
        const fireRange = foe.kind === "lcac" ? 220 : 175;
        if (u.fireCd <= 0 && d < fireRange) {
          fireShot(u, foe.x, (foe.y || 0) + (foe.kind === "lcac" ? 1.8 : 1.1), foe.z, u.kind === "tank");
          u.fireCd = u.kind === "tank" ? rnd(2.1, 3.4) : rnd(0.55, 1.35);
          if (u.kind === "tank" && Math.hypot(D.x - u.x, D.z - u.z) < 160 && Math.random() < 0.45) sfxGun();
        }
      }
      u.y = Math.max(-0.85, groundH(u.x, u.z, u.y + 1));
      u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.h, 0, "YXZ");
    }

    // Step flying battle tracer bolts & shells!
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
          const r = t.variant === "tu160" ? 13.0 : t.kind === "air" ? 7.2 : t.kind === "troop" ? 1.8 : 3.6;
          if (Math.hypot(t.x - s.x, (t.y + (t.kind === "air" ? 0 : 1.1)) - s.y, t.z - s.z) < r) {
            damageUnit(t, s.dmg, false); hit = true; break;
          }
        }
      }
      if (!hit && s.side === "ally") {
        for (const lc of B.landingCraft) {
          if (lc.dead) continue;
          if (Math.hypot(lc.x - s.x, lc.z - s.z) < 9.5 && Math.abs((lc.y + 1.8) - s.y) < 5.0) {
            damageUnit(lc, s.dmg * 0.22, false); hit = true; break;
          }
        }
      }
      if (hit) {
        if (s.isShell && s.life > 0) { emitSparks(s.x, s.y + 0.4, s.z, 10); emitSmoke(s.x, s.y + 0.6, s.z, 0.5, 1.8, 0.5, 0.55); }
        scene.remove(s.mesh); B.shots.splice(i, 1);
      }
    }

    // Tossed turrets physics!
    for (let i = B.turrets.length - 1; i >= 0; i--) {
      const t = B.turrets[i];
      t.t += dt; t.vy -= 22 * dt;
      t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt;
      const gy = groundH(t.x, t.z);
      if (t.y < gy + 0.5) { t.y = gy + 0.5; t.vx *= 0.6; t.vz *= 0.6; t.vy = Math.abs(t.vy) * 0.25; }
      t.mesh.position.set(t.x, t.y, t.z);
      t.mesh.rotation.x += dt * 4.5; t.mesh.rotation.z += dt * 3.2;
      if (t.t > 12) { scene.remove(t.mesh); B.turrets.splice(i, 1); }
    }

    // Step Night Air Raid Sweeping Coastal AA Searchlights!
    if (B.nightMode || (B.campaign && C.TOD && C.TOD.lamp > 0.35 && B.searchlights.length)) {
      const skyTgts = B.enemies.filter((e) => !e.dead && e.kind === "air").concat(B.helis.filter((h) => !h.dead));
      for (let i = 0; i < B.searchlights.length; i++) {
        const sl = B.searchlights[i];
        sl.root.visible = true;
        const tgt = skyTgts.length ? skyTgts[i % skyTgts.length] : null;
        if (tgt) {
          const dx = tgt.x - sl.x, dy = Math.max(25, (tgt.y || 80) - sl.y), dz = tgt.z - sl.z;
          const horiz = Math.hypot(dx, dz) || 1;
          const wantY = Math.atan2(dx, dz);
          const wantTilt = clamp(Math.atan2(horiz, dy), 0.15, 1.15);
          sl.piv.rotation.set(wantTilt, wantY, 0, "YXZ");
        } else {
          sl.piv.rotation.set(0.55 + Math.sin(C.gameTime * 0.8 + sl.phase) * 0.25, Math.sin(C.gameTime * 0.45 + sl.phase) * 0.9, 0, "YXZ");
        }
        dynGlow.add(sl.x, sl.y + 1.6, sl.z, 1.0, 0.96, 0.72, 10, 0.85);
      }
    }

    // Step Enemy Kt-52 "Salsagator" Attack Helis & Mt-26 "Big Bruschetta" Heavy Troop-Drop Helicopter!
    for (const h of B.helis) {
      if (h.dead) continue;
      if (h.mesh.userData.badge) h.mesh.userData.badge.rotation.y += dt * 3;
      if (h.mesh.userData.rotTop) { h.mesh.userData.rotTop.rotation.y += dt * 24; h.mesh.userData.rotBot.rotation.y -= dt * 24; }
      if (h.mesh.userData.mainRot) { h.mesh.userData.mainRot.rotation.y += dt * 16; h.mesh.userData.tailRot.rotation.x += dt * 32; }
      if (h.crashing) {
        h.vy -= 16 * dt;
        h.y += h.vy * dt;
        h.h += dt * 6.5;
        h.mesh.position.set(h.x, h.y, h.z);
        h.mesh.rotation.set(0.35, h.h, 0.4, "YXZ");
        if (Math.random() < dt * 26) emitSmoke(h.x, h.y, h.z, 1.0, 3.0, 0.8, 0.35);
        if (h.y <= Math.max(0.5, groundH(h.x, h.z)) + 1.0) damageHeli(h, 999, false);
        continue;
      }
      if (h.variant === "ka52") {
        h.orbitAng += dt * 0.28;
        const tx = B.zone.x + Math.cos(h.orbitAng) * h.orbitR;
        const tz = B.zone.z + Math.sin(h.orbitAng) * 95 + 55;
        const ty = 26 + Math.sin(h.orbitAng * 2 + h.phase) * 6;
        const wantH = Math.atan2(tx - h.x, tz - h.z);
        h.h += wrapA(wantH - h.h) * Math.min(1, dt * 2.4);
        h.x += Math.sin(h.h) * 26 * dt; h.z += Math.cos(h.h) * 26 * dt; h.y = lerp(h.y, ty, Math.min(1, dt * 2));
        h.mesh.position.set(h.x, h.y, h.z);
        h.mesh.rotation.set(0.16, h.h, Math.sin(C.gameTime * 2 + h.phase) * 0.14, "YXZ");
        h.fireCd -= dt;
        if (h.fireCd <= 0) {
          const foe = B.allies.find((a) => !a.dead && a.kind !== "air");
          if (foe && Math.hypot(foe.x - h.x, foe.z - h.z) < 320) {
            fireShot(h, foe.x, foe.y + 1.4, foe.z, true);
            h.fireCd = rnd(1.8, 3.0);
          } else h.fireCd = 0.9;
        }
      } else {
        // Mt-26 "Big Bruschetta" flies in from sea, descends to hover, lowers rear clamshell ramp & drops 5 Rattomato assault troopers!
        if (!h.dropped) {
          const dx = h.dropX - h.x, dz = h.dropZ - h.z, d = Math.hypot(dx, dz);
          if (d > 14) {
            const wantH = Math.atan2(dx, dz);
            h.h += wrapA(wantH - h.h) * Math.min(1, dt * 2.0);
            h.x += Math.sin(h.h) * 24 * dt; h.z += Math.cos(h.h) * 24 * dt;
            h.y = lerp(h.y, 26, Math.min(1, dt * 1.5));
          } else {
            h.y = lerp(h.y, 11.5, Math.min(1, dt * 2.2));
            h.rampT = Math.min(1, h.rampT + dt * 0.9);
            if (h.mesh.userData.ramp) h.mesh.userData.ramp.rotation.x = -h.rampT * 0.72;
            h.hoverT += dt;
            if (h.hoverT > 1.8) {
              h.dropped = true;
              for (let k = 0; k < 5; k++) spawnUnit("enemy", "troop", h.x + rnd(-8, 8), h.z + rnd(-6, 6), Math.PI);
              if (B.campaign) B.landedTotal += 5;
              toast("🚁 MT-26 BIG BRUSCHETTA AIR-DROPPED A RATTOMATO ASSAULT SQUAD BEHIND PEPINO BEACH!", "red");
              if (window.DGM_COMMS) window.DGM_COMMS.say("BRINE ACTUAL", "Enemy Mt-26 Big Bruschetta just dropped paratroopers behind the beach line — light it up!", "ally", 4.2);
            }
          }
        } else {
          h.rampT = Math.max(0, h.rampT - dt * 0.8);
          if (h.mesh.userData.ramp) h.mesh.userData.ramp.rotation.x = -h.rampT * 0.72;
          h.y = lerp(h.y, 44, Math.min(1, dt * 1.2));
          h.h += dt * 0.25;
          h.x += Math.sin(h.h) * 22 * dt; h.z += Math.cos(h.h) * 22 * dt;
        }
        h.mesh.position.set(h.x, h.y, h.z);
        h.mesh.rotation.set(h.dropped ? 0.1 : 0.05, h.h, 0, "YXZ");
      }
      blips.push({ x: h.x, z: h.z, side: "enemy", kind: "heli", col: h.variant === "mi26" ? "#fb923c" : "#ef4444", r: 5.8, shape: "tri", dead: false });
    }

    // Step Armored Tomato War Train Boss ("KETCHUP EXPRESS") rolling along Brine Rail!
    if (B.warTrain && !B.warTrain.dead) {
      const wt = B.warTrain, sp = window.DGM_SETPIECES;
      if (sp && sp.sampleRail && sp.railLen) {
        wt.s = (wt.s + wt.speed * dt) % sp.railLen;
        for (let i = 0; i < wt.cars.length; i++) {
          const c = wt.cars[i];
          const pt = sp.sampleRail((wt.s - i * 17.5 + sp.railLen) % sp.railLen);
          c.x = pt.x; c.y = pt.y; c.z = pt.z; c.h = pt.h;
          c.mesh.position.set(c.x, c.y, c.z);
          c.mesh.rotation.set(0, c.h, 0, "YXZ");
          if (i === 0) {
            wt.x = c.x; wt.y = c.y; wt.z = c.z;
            if (Math.random() < dt * 16) emitSmoke(c.x - Math.sin(c.h) * 3.5, c.y + 6.5, c.z - Math.cos(c.h) * 3.5, 0.9, 3.2, 0.9, 0.32);
          }
          // Aim car tank & ZSU anti-air turrets at nearby Allied units or Dilly!
          c.fireCd -= dt;
          const foe = c.kind === "aa"
            ? B.allies.find((a) => !a.dead && a.kind === "air" && Math.hypot(a.x - c.x, a.z - c.z) < 420)
            : B.allies.find((a) => !a.dead && Math.hypot(a.x - c.x, a.z - c.z) < 280);
          if (foe && c.mesh.userData && c.mesh.userData.turret) {
            const wantY = Math.atan2(foe.x - c.x, foe.z - c.z) - c.h;
            c.mesh.userData.turret.rotation.y += wrapA(wantY - c.mesh.userData.turret.rotation.y) * Math.min(1, dt * 4);
            if (c.fireCd <= 0) {
              fireShot({ side: "enemy", kind: "tank", x: c.x, y: c.y + 2.2, z: c.z }, foe.x, foe.y + 1.5, foe.z, c.kind !== "aa");
              c.fireCd = c.kind === "aa" ? 0.55 : rnd(1.8, 2.8);
            }
          }
        }
        blips.push({ x: wt.x, z: wt.z, side: "enemy", kind: "train", col: "#facc15", r: 7.4, shape: "star", dead: false });
      }
    }

    window.__dgmBattleBlips = blips;

    // Auto-reinforce Dilly Army & CAP fighters if allies drop low, and escalate waves when all enemies + approaching craft fall!
    const aliveA = B.allies.filter((u) => !u.dead).length;
    const aliveAAir = B.allies.filter((u) => !u.dead && u.kind === "air").length;
    const aliveEAir = B.enemies.filter((u) => !u.dead && u.kind === "air").length + B.helis.filter((h) => !h.dead).length;
    const aliveE = B.enemies.filter((u) => !u.dead).length
      + B.helis.filter((h) => !h.dead).length
      + (B.warTrain && !B.warTrain.dead ? 1 : 0)
      + B.enemyNavy.filter((s) => !s.dead).length
      + B.landingCraft.filter((l) => !l.dead && !l.unloaded).length;
    if (((aliveA <= 6 && aliveE > 0) || (aliveAAir <= 1 && aliveEAir >= 2)) && (!B.campaign || (B.reinfLeft > 0 && B.stage !== "victory" && B.stage !== "defeat"))) {
      if (B.campaign && aliveA <= 6) B.reinfLeft--;
      spawnAlliedReinforcements(false);
    }
    if (aliveE === 0 && !B.campaign) {
      if (B.waveClearCd <= 0) {
        B.waveClearCd = 4.2;
        addCash(1500, `INVASION WAVE ${B.wave} CLEARED`);
        toast(`🏆 WAVE ${B.wave} CLEARED! +$1,500 · NEXT ENEMY ARMADA INCOMING!`, "gold");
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
    skipIntro: () => skipIntro(),
    setIntroT: (t) => { B.introT = t; introBar.style.display = t > 0 ? "flex" : "none"; },
    setNightMode: (on) => setNightMode(on),
    startUrbanBoss: () => startUrbanBoss(),
    spawnWarTrain: () => spawnWarTrain(),
    reinforce: () => spawnAlliedReinforcements(true),
    callNavy: () => callDillyNavy(),
    sinkCarrierNow: () => triggerCarrierDamage(120),
    beginRaid: () => beginRaid(),
    signalReady: () => signalReady(),
    setRaidT: (t) => { if (t < B.raidT) B.raidWaveIdx = Math.max(B.raidWaveIdx, RAID_WAVES.filter((w) => w.t <= B.raidTotal - B.raidT + 0.01).length); B.raidT = t; if (B.raidT < 10) B.raidWaveIdx = RAID_WAVES.length; },
    forceBeachHold: (v) => { B.beachHold = v; },
    killAllies: () => { for (const a2 of B.allies) if (!a2.dead && a2.kind !== "air") damageUnit(a2, 99999, false); B.reinfLeft = 0; },
    killLanded: (frac = 1) => { const g = B.enemies.filter((e) => !e.dead && e.kind !== "air"); for (let i = 0; i < Math.ceil(g.length * frac); i++) damageUnit(g[i], 9999, true); },
    sinkShip: (id) => { const s2 = B.enemyNavy.find((q) => q.id === id || q.kind === id); if (s2) damageShip(s2, 99999, true); },
    unloadAll: () => { for (const l of B.landingCraft) if (!l.dead && !l.beached) { l.z = l.targetZ + 0.01; } },
    damageEnemy(idx = 0, dmg = 999) { const e = B.enemies[idx]; if (e) damageUnit(e, dmg, true); },
    navalBase: NAVAL_BASE,
    dillyNavy: DILLY_NAVY,
    get raw() { return B; }, // live battle state for the visual layer (dgm-invasion-epic.js)
    get enemyNavy() { return B.enemyNavy; },
    get landingCraft() { return B.landingCraft; },
    get patriots() { return B.patriots; },
    get helis() { return B.helis; },
    get warTrain() { return B.warTrain; },
    get allies() { return B.allies; },
    get enemies() { return B.enemies; },
    get state() {
      const pendingCargo = B.landingCraft.filter((l) => !l.dead && !l.unloaded).reduce((s, l) => s + (l.cargo ? l.cargo.length : 0), 0);
      return {
        active: B.active,
        wave: B.wave,
        phase: B.phase,
        campaign: B.campaign, stage: B.stage, raidT: +B.raidT.toFixed(1), raidWave: B.raidWaveIdx, atBeach: B.atBeach,
        beachHold: Math.round(B.beachHold), landedTotal: B.landedTotal, landedKilled: B.landedKilled, events: B.events.slice(),
        aaGuns: B.aaGuns.length, tracers: B.tracers.filter((t) => t.life > 0).length, clearedCars: B.clearedCars.length,
        nightMode: B.nightMode,
        searchlights: B.searchlights.filter((s) => s.root.visible).length,
        introActive: B.introT > 0,
        introT: +B.introT.toFixed(2),
        zone: B.zone,
        copsDisabled: B.active && !!W.noHeat && cops.length === 0,
        kills: B.kills,
        allyKills: B.allyKills,
        alliesAlive: B.allies.filter((u) => !u.dead).length,
        alliesTotal: B.allies.filter((u) => !u.dead).length + B.patriots.length + (B.navyCalled ? DILLY_NAVY.length : 0),
        allyAirAlive: B.allies.filter((u) => !u.dead && u.kind === "air").length,
        patriotsCount: B.patriots.length,
        patriotMissiles: B.patriotMissiles.length,
        enemiesAlive: B.enemies.filter((u) => !u.dead).length,
        helisAlive: B.helis.filter((h) => !h.dead).length,
        warTrainAlive: !!(B.warTrain && !B.warTrain.dead),
        warTrainHp: B.warTrain ? Math.max(0, Math.round(B.warTrain.hp)) : 0,
        enemiesTotal: B.enemies.filter((u) => !u.dead).length + B.helis.filter((h) => !h.dead).length + (B.warTrain && !B.warTrain.dead ? 1 : 0) + B.enemyNavy.filter((s) => !s.dead).length + B.landingCraft.filter((l) => !l.dead).length + pendingCargo,
        bombersAlive: B.enemies.filter((e) => !e.dead && !e.crashing && e.variant === "tu160").length,
        su35Alive: B.enemies.filter((e) => !e.dead && !e.crashing && e.variant === "su35").length,
        su57Alive: B.enemies.filter((e) => !e.dead && !e.crashing && e.variant === "su57").length,
        enemyShipsAlive: B.enemyNavy.filter((s) => !s.dead).length,
        landingCraft: B.landingCraft.filter((l) => !l.dead).length,
        beachedCraft: B.landingCraft.filter((l) => !l.dead && l.beached).length,
        unloadedCraft: B.landingCraft.filter((l) => l.unloaded).length,
        bombs: B.bombs.length,
        carrierHp: Math.round(B.carrierHp),
        carrierSinking: B.carrierSinking,
        carrierSunk: B.carrierSunk,
        navyCalled: B.navyCalled,
        missiles: B.missiles.length,
        shots: B.shots.length,
        blips: window.__dgmBattleBlips.length
      };
    }
  };
  console.info("[dgm-battle] Escalated Invasion Mode (Night Raid Searchlights, Kt-52/Mt-26 Helis, Armored War Train Boss, Tm-16 Heavy Bombers & Brine Shield AD) ready!");
}

// story layer: briefing cutscene, named characters, radio beats & epilogue (dgm-invasion-story.js)
import("./dgm-invasion-story.js" + new URL(import.meta.url).search).catch((e) => console.warn("[dgm-battle] story module", e));
// massive-scale visual layer: horizon fleet, landing waves, crowds, air battle, naval gunfire, FX (dgm-invasion-epic.js)
import("./dgm-invasion-epic.js" + new URL(import.meta.url).search).catch((e) => console.warn("[dgm-battle] epic module", e));

if (window.DGM_CORE) initBattleMode();
else window.addEventListener("dgm-core-ready", initBattleMode, { once: true });
