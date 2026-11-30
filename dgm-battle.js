// =====================================================================
// DILLY GONE MAD — ENHANCED COMBINED-ARMS INVASION MODE & DILLY'S NAVY
//  - Disables patrolling cops & wanted level automatically during war!
//  - Permanent 3D Naval Station Brine Point ("Dilly's Naval Base") on
//    the west coast (-1260, 365) with docked Arleigh Burke AEGIS Destroyer
//    USS Dill Burke (DDG-42) + 2 Guided-Missile Frigates — callable into
//    battle anytime for a Vertical-Launch Tomahawk Cruise Missile Salvo!
//  - High-Detail Invasion Army: M1A2 Brinebreaker Tanks, T-90M ERA Tanks
//    (with Shtora eyes & Turret Toss), 8x8 BTR-82A APCs, Amphibious Water
//    Landing Craft storming Pepino Beach with lowering bow ramps, plus
//    Russian Su-35S Flanker-E & Su-57 Felon Stealth Fighters!
//  - Enemy Invasion Navy Offshore: Admiral Ketchupov Ski-Jump Carrier,
//    2 Sovremenny Guided-Missile Destroyers, & Colossal Russian Typhoon
//    Ballistic Missile Submarine (Project 941 Akula) launching SLBMs!
//  - Dramatic Sinking of USS Gherkin CVN-69 under enemy naval barrage
//    (cleanly refloated when Invasion Mode ends)!
// =====================================================================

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
    const ally = side === "ally";
    const root = new THREE.Group();
    const cHull = ally ? 0x2d5e31 : 0x3d4734;
    const cTrim = ally ? 0xfacc15 : 0xdc2626;
    const cSkirt = ally ? 0x234727 : 0x323a2b;
    const cDark = 0x16191e;
    const hp = [
      // Lower & upper sloped armored hull + glacis plate
      [G.box, MX(0, 0.92, 0, 0, 0, 0, 3.65, 0.98, 7.2), cHull],
      [G.box, MX(0, 1.05, 3.35, 0.42, 0, 0, 3.45, 0.56, 1.45), cHull],
      [G.box, MX(0, 1.38, -2.6, 0, 0, 0, 3.1, 0.28, 1.6), 0x1f252c], // rear engine louvers
      [G.box, MX(0, 1.54, -2.55, 0, 0, 0, 2.8, 0.14, 0.7), cTrim],   // faction recognition panel
      // Armored side skirts & continuous tracks
      [G.box, MX(-1.86, 0.62, 0, 0, 0, 0, 0.54, 0.88, 7.0), cDark],
      [G.box, MX(1.86, 0.62, 0, 0, 0, 0, 0.54, 0.88, 7.0), cDark],
      [G.box, MX(-1.95, 0.92, 0, 0, 0, 0, 0.18, 0.52, 6.9), cSkirt],
      [G.box, MX(1.95, 0.92, 0, 0, 0, 0, 0.18, 0.52, 6.9), cSkirt]
    ];
    // Detailed road wheels (7 on M1A2 Abrams, 5 large Soviet road wheels on T-90M!)
    const nW = ally ? 7 : 5;
    for (let i = 0; i < nW; i++) {
      const wz = -2.6 + i * (5.2 / (nW - 1));
      for (const s of [-1, 1]) hp.push([G.cyl, MX(s * 1.88, 0.48, wz, 0, 0, Math.PI / 2, 0.42, 0.42, 0.42), 0x262c34]);
    }
    if (!ally) {
      // T-90M Contact-5/Relikt ERA explosive reactive armor bricks on glacis & skirts + twin rear fuel drums + snorkel!
      for (let bx = -1.2; bx <= 1.2; bx += 0.6) hp.push([G.box, MX(bx, 1.22, 3.45, 0.42, 0, 0, 0.48, 0.22, 0.42), 0x4d5940]);
      for (const s of [-0.95, 0.95]) hp.push([G.cyl, MX(s, 1.24, -3.85, 0, 0, Math.PI / 2, 0.34, 1.15, 0.34), 0x4a3f32]);
      hp.push([G.cyl, MX(0, 0.92, -3.9, 0, 0, Math.PI / 2, 0.15, 2.8, 0.15), 0x5c422c]); // unditching log
    }
    const hullM = new THREE.Mesh(merge(hp), unitMat);
    hullM.castShadow = true; hullM.receiveShadow = true;
    root.add(hullM);

    const turret = new THREE.Group();
    turret.position.set(0, 1.52, 0.1);
    root.add(turret);
    const tp = ally
      ? [
          // M1A2 Abrams angular composite wedge turret + bustle rack + CITV + .50 cal!
          [G.box, MX(0, 0.46, -0.2, 0, 0, 0, 2.95, 0.84, 3.9), 0x346f38],
          [G.box, MX(-0.82, 0.48, 1.75, 0, -0.32, 0, 1.25, 0.78, 1.15), 0x3b7d40], // left cheek wedge
          [G.box, MX(0.82, 0.48, 1.75, 0, 0.32, 0, 1.25, 0.78, 1.15), 0x3b7d40],   // right cheek wedge
          [G.box, MX(0, 0.56, -2.55, 0, 0, 0, 2.5, 0.56, 0.95), 0x1e293b],         // turret bustle rack
          [G.box, MX(0, 0.92, -0.4, 0, 0, 0, 1.7, 0.16, 1.4), 0xfacc15],           // golden Dilly deck marking
          [G.cyl, MX(0.7, 1.08, -0.2, 0, 0, 0, 0.38, 0.38, 0.38), 0x264d29],       // commander CITV cupola
          [G.cyl, MX(0.7, 1.25, 0.55, Math.PI / 2, 0, 0, 0.05, 1.3, 0.05), 0x111827], // .50 cal MG
          [G.cyl, MX(0, 0.46, 3.55, Math.PI / 2, 0, 0, 0.13, 5.2, 0.13), 0x2f3742],   // 120mm smoothbore
          [G.cyl, MX(0, 0.46, 2.75, Math.PI / 2, 0, 0, 0.21, 0.95, 0.21), 0x3b7d40]   // bore evacuator
        ]
      : [
          // T-90M "Proryv" cast dome turret with Relikt ERA arrowhead wedges & glowing red Shtora IR eyes!
          [G.sph, MX(0, 0.42, 0, 0, 0, 0, 1.56, 0.74, 1.75), 0x434d35],
          [G.box, MX(-1.05, 0.46, 1.15, 0, -0.45, 0, 1.25, 0.52, 0.48), 0x4f5a3e], // ERA wedge L
          [G.box, MX(1.05, 0.46, 1.15, 0, 0.45, 0, 1.25, 0.52, 0.48), 0x4f5a3e],   // ERA wedge R
          [G.box, MX(0, 0.84, -0.15, 0, 0, 0, 1.0, 0.22, 1.0), 0xdc2626],          // red invasion emblem
          [G.box, MX(0, 0.48, -1.75, 0, 0, 0, 1.7, 0.46, 0.8), 0x2e3526],          // rear ammo bustle
          [G.cyl, MX(0, 0.46, 3.45, Math.PI / 2, 0, 0, 0.13, 5.0, 0.13), 0x2b3139],// 125mm barrel
          [G.cyl, MX(0, 0.46, 2.75, Math.PI / 2, 0, 0, 0.19, 0.85, 0.19), 0x4a543c]
        ];
    const turM = new THREE.Mesh(merge(tp), unitMat);
    turM.castShadow = true;
    turret.add(turM);
    if (!ally) {
      // Iconic glowing crimson T-90 "Shtora" IR dazzler eyes flanking the main gun!
      for (const sx of [-0.58, 0.58]) {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.25), glowRed);
        eye.position.set(sx, 0.52, 1.52);
        turret.add(eye);
      }
    }

    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), ally ? glowGreen : glowRed);
    badge.position.set(0, 4.3, 0);
    root.add(badge);
    root.userData = { turret, badge };
    return root;
  }

  function buildBattleAPC() {
    // Detailed Russian BTR-82A 8x8 Amphibious Armored Personnel Carrier!
    const root = new THREE.Group();
    const p = [
      // Boat-shaped sloped amphibious hull
      [G.box, MX(0, 1.15, 0, 0, 0, 0, 2.85, 1.25, 7.4), 0x464f39],
      [G.box, MX(0, 1.48, 3.4, -0.45, 0, 0, 2.65, 0.82, 1.55), 0x464f39],   // sloped boat bow
      [G.box, MX(0, 0.96, 3.85, 0.38, 0, 0, 2.55, 0.65, 0.85), 0x373f2d],   // lower bow keel
      [G.box, MX(0, 1.62, 3.82, -0.65, 0, 0, 2.45, 0.14, 0.72), 0xdc2626],  // amphibious water-trim vane!
      [G.box, MX(0, 1.82, 0.1, 0, 0, 0, 2.9, 0.22, 5.8), 0xdc2626],         // red invasion stripe
      // Armored driver visors & side firing ports
      [G.box, MX(0, 1.56, 2.85, -0.35, 0, 0, 1.9, 0.34, 0.16), 0x0f172a],
      // Roof BPPU 30mm autocannon turret + coax spotlight + whip antenna
      [G.cyl, MX(0, 2.18, 0.65, 0, 0, 0, 0.85, 0.68, 0.85), 0x363d2d],
      [G.cyl, MX(0, 2.28, 2.45, Math.PI / 2, 0, 0, 0.08, 3.1, 0.08), 0x1f2937],
      [G.cyl, MX(-0.95, 2.95, -1.8, 0, 0, 0, 0.03, 2.4, 0.03), 0x18181b]
    ];
    // 8 chunky off-road rubber wheels (4 per side!) with olive steel hubs
    for (const wz of [-2.55, -0.85, 0.85, 2.55]) {
      for (const wx of [-1.52, 1.52]) {
        p.push([G.cyl, MX(wx, 0.56, wz, 0, 0, Math.PI / 2, 0.56, 0.38, 0.56), 0x15181c]);
        p.push([G.cyl, MX(wx * 1.04, 0.56, wz, 0, 0, Math.PI / 2, 0.28, 0.40, 0.28), 0x464f39]);
      }
    }
    const m = new THREE.Mesh(merge(p), unitMat);
    m.castShadow = true; m.receiveShadow = true;
    root.add(m);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), glowRed);
    badge.position.set(0, 3.9, 0);
    root.add(badge);
    root.userData = { badge };
    return root;
  }

  function buildLandingCraft() {
    // Project 11770 "Serna" / LCAC Amphibious Water Landing Craft with lowering hydraulic assault ramp!
    const root = new THREE.Group();
    const p = [
      // Wide pontoon assault hull + dark crimson waterline skirt
      [G.box, MX(0, 0.65, 0, 0, 0, 0, 7.6, 1.35, 19.5), 0x3b424d],
      [G.box, MX(0, 0.1, 0, 0, 0, 0, 7.9, 0.65, 20.0), 0x7f1d1d],
      // Left & right armored cargo bay bulwarks + red invasion stripes
      [G.box, MX(-3.45, 2.0, -0.5, 0, 0, 0, 0.72, 1.7, 17.5), 0x47515e],
      [G.box, MX(3.45, 2.0, -0.5, 0, 0, 0, 0.72, 1.7, 17.5), 0x47515e],
      [G.box, MX(-3.84, 2.0, 1.2, 0, 0, 0, 0.08, 0.45, 12.0), 0xdc2626],
      [G.box, MX(3.84, 2.0, 1.2, 0, 0, 0, 0.08, 0.45, 12.0), 0xdc2626],
      // Cargo well deck non-skid floor
      [G.box, MX(0, 1.36, 0.5, 0, 0, 0, 6.2, 0.16, 16.5), 0x1e242c],
      // Starboard armored bridge wheelhouse + dark windows + twin stern propulsion shrouds
      [G.box, MX(2.1, 3.45, -6.2, 0, 0, 0, 3.1, 2.6, 5.2), 0x4b5563],
      [G.box, MX(2.1, 3.85, -3.55, 0, 0, 0, 2.6, 0.85, 0.18), 0x0f2537],
      [G.cyl, MX(2.1, 5.8, -6.5, 0, 0, 0, 0.14, 2.5, 0.14), 0x94a3b8],
      [G.cyl, MX(-2.2, 2.5, -9.2, Math.PI / 2, 0, 0, 1.35, 1.8, 1.35), 0x262d36],
      [G.cyl, MX(2.2, 2.5, -9.2, Math.PI / 2, 0, 0, 1.35, 1.8, 1.35), 0x262d36]
    ];
    const hull = new THREE.Mesh(merge(p), unitMat);
    hull.castShadow = true; hull.receiveShadow = true;
    root.add(hull);

    // Animated Hinged Hydraulic Bow Assault Ramp (rotates forward onto Pepino Beach sand!)
    const ramp = new THREE.Group();
    ramp.position.set(0, 1.35, 9.75);
    const rm = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.2, 0.35), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.5 }));
    rm.position.set(0, 1.55, 0);
    ramp.add(rm);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.4, 0.42), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    stripe.position.set(0, 2.75, 0);
    ramp.add(stripe);
    root.add(ramp);

    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), glowRed);
    badge.position.set(0, 7.6, 0);
    root.add(badge);
    root.userData = { ramp, badge };
    return root;
  }

  function buildTrooper(side) {
    const ally = side === "ally";
    const root = new THREE.Group();
    const torsoCol = ally ? 0x16a34a : 0x991b1b;
    const helmCol = ally ? 0x84cc16 : 0x27272a;
    const legCol = ally ? 0x1e3a28 : 0x2b2424;
    const body = new THREE.Mesh(merge([
      [G.box, MX(0, 1.12, 0, 0, 0, 0, 0.56, 0.72, 0.34), torsoCol],
      [G.box, MX(0, 1.15, -0.22, 0, 0, 0, 0.42, 0.48, 0.16), ally ? 0x14532d : 0x3f3f46], // tactical pack
      [G.sph, MX(0, 1.66, 0, 0, 0, 0, 0.24, 0.25, 0.24), 0xe6b89c],
      [G.sph, MX(0, 1.74, 0, 0, 0, 0, 0.28, 0.2, 0.29), helmCol],
      [G.box, MX(0.28, 1.12, 0.42, 0, 0, 0, 0.1, 0.12, 0.98), 0x18181b]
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

  function buildBattleJet(side, variant = "su35") {
    const ally = side === "ally";
    const root = new THREE.Group();
    let p;
    if (ally) {
      // Allied Dilly Navy F-14D / F/A-18 Twin-Tail Wingman!
      p = [
        [G.box, MX(0, 0, -0.5, 0, 0, 0, 2.6, 0.92, 12.6), 0x8d99a6],
        [G.cone, MX(0, 0.02, 8.2, Math.PI / 2, 0, 0, 0.9, 4.6, 0.72), 0x1e293b],
        [G.sph, MX(0, 0.65, 3.4, 0, 0, 0, 0.6, 0.58, 2.3), 0x1e4d6b],
        [G.box, MX(-4.8, 0.1, -0.8, 0, -0.35, 0, 8.4, 0.18, 2.5), 0x9aa6b2],
        [G.box, MX(4.8, 0.1, -0.8, 0, 0.35, 0, 8.4, 0.18, 2.5), 0x9aa6b2],
        [G.box, MX(-5.4, 0.2, -1.0, 0, -0.35, 0, 2.4, 0.08, 0.8), 0x22c55e],
        [G.box, MX(5.4, 0.2, -1.0, 0, 0.35, 0, 2.4, 0.08, 0.8), 0x22c55e],
        [G.box, MX(-1.35, 1.45, -5.2, -0.25, 0, -0.14, 0.16, 2.6, 2.1), 0x1e293b],
        [G.box, MX(1.35, 1.45, -5.2, -0.25, 0, 0.14, 0.16, 2.6, 2.1), 0x1e293b],
        [G.box, MX(-1.45, 2.5, -5.4, -0.25, 0, -0.14, 0.18, 0.45, 1.8), 0xfacc15],
        [G.box, MX(1.45, 2.5, -5.4, -0.25, 0, 0.14, 0.18, 0.45, 1.8), 0xfacc15]
      ];
    } else if (variant === "su57") {
      // ENEMY Su-57 "FELON" 5th-Gen Stealth Fighter (Wide diamond fuselage, dark charcoal/crimson splinter, canted V-tails!)
      p = [
        [G.box, MX(0, 0, -0.5, 0, 0, 0, 3.6, 0.85, 14.2), 0x262c36],
        [G.cone, MX(0, -0.02, 9.2, Math.PI / 2, 0, 0, 1.35, 5.4, 0.78), 0x3b4452],
        [G.sph, MX(0, 0.52, 4.4, 0, 0, 0, 0.76, 0.62, 2.8), 0xd97706], // gold stealth canopy!
        // Wide stealth diamond main wings + crimson splinter accents
        [G.box, MX(-4.8, 0.0, -0.6, 0, -0.38, 0, 7.6, 0.2, 4.8), 0x333c48],
        [G.box, MX(4.8, 0.0, -0.6, 0, 0.38, 0, 7.6, 0.2, 4.8), 0x333c48],
        [G.box, MX(-5.4, 0.14, -0.4, 0, -0.38, 0, 2.8, 0.08, 2.2), 0xdc2626],
        [G.box, MX(5.4, 0.14, -0.4, 0, 0.38, 0, 2.8, 0.08, 2.2), 0xdc2626],
        // Wide-spaced twin thrust-vectoring nacelles + outward canted V-tails!
        [G.box, MX(-1.55, -0.35, -2.5, 0, 0, 0, 1.15, 0.9, 9.2), 0x1c2129],
        [G.box, MX(1.55, -0.35, -2.5, 0, 0, 0, 1.15, 0.9, 9.2), 0x1c2129],
        [G.box, MX(-2.3, 1.45, -6.1, -0.28, 0, 0.38, 0.18, 2.8, 2.4), 0x262c36],
        [G.box, MX(2.3, 1.45, -6.1, -0.28, 0, -0.38, 0.18, 2.8, 2.4), 0x262c36],
        [G.box, MX(-2.65, 2.35, -6.3, -0.28, 0, 0.38, 0.22, 0.55, 1.1), 0xdc2626],
        [G.box, MX(2.65, 2.35, -6.3, -0.28, 0, -0.38, 0.22, 0.55, 1.1), 0xdc2626]
      ];
    } else {
      // ENEMY Su-35S "FLANKER-E" (Iconic long drooping Flanker nose, Russian blue-gray camo, twin splayed fins, R-77 pylons!)
      p = [
        [G.cyl, MX(0, 0.05, 0.4, Math.PI / 2, 0, 0, 0.96, 13.8, 0.96), 0x5d768e],
        [G.cone, MX(0, -0.08, 9.6, Math.PI / 2 + 0.06, 0, 0, 0.94, 5.2, 0.94), 0x7b93aa], // drooping Flanker radome!
        [G.sph, MX(0, 0.82, 4.6, 0, 0, 0, 0.66, 0.62, 2.4), 0x163246],
        // Wide LERX strakes + swept Flanker wings + red star markings + R-77 underwing missiles!
        [G.box, MX(-4.8, 0.05, -0.8, 0, -0.42, 0, 8.6, 0.2, 3.2), 0x6b859e],
        [G.box, MX(4.8, 0.05, -0.8, 0, 0.42, 0, 8.6, 0.2, 3.2), 0x6b859e],
        [G.box, MX(-5.8, 0.18, -1.4, 0, -0.42, 0, 2.0, 0.08, 1.4), 0xdc2626],
        [G.box, MX(5.8, 0.18, -1.4, 0, 0.42, 0, 2.0, 0.08, 1.4), 0xdc2626],
        [G.cyl, MX(-4.6, -0.35, -0.6, Math.PI / 2, 0, 0, 0.12, 3.4, 0.12), 0xf8fafc], // R-77 missile L
        [G.cyl, MX(4.6, -0.35, -0.6, Math.PI / 2, 0, 0, 0.12, 3.4, 0.12), 0xf8fafc],  // R-77 missile R
        // Twin under-belly intakes & twin long tailbooms + twin tall Flanker fins!
        [G.box, MX(-1.35, -0.45, -2.2, 0, 0, 0, 1.05, 0.88, 9.6), 0x455a6e],
        [G.box, MX(1.35, -0.45, -2.2, 0, 0, 0, 1.05, 0.88, 9.6), 0x455a6e],
        [G.box, MX(-1.55, 1.75, -5.6, -0.22, 0, 0.08, 0.18, 3.2, 2.4), 0x5d768e],
        [G.box, MX(1.55, 1.75, -5.6, -0.22, 0, -0.08, 0.18, 3.2, 2.4), 0x5d768e],
        [G.box, MX(-1.58, 2.2, -5.8, -0.22, 0, 0.08, 0.22, 0.75, 0.85), 0xdc2626],
        [G.box, MX(1.58, 2.2, -5.8, -0.22, 0, -0.08, 0.22, 0.75, 0.85), 0xdc2626],
        [G.cyl, MX(0, 0.05, -7.8, Math.PI / 2, 0, 0, 0.35, 3.6, 0.35), 0x455a6e] // signature Flanker tail stinger!
      ];
    }
    const m = new THREE.Mesh(merge(p), unitMat);
    m.castShadow = true;
    root.add(m);
    // Twin glowing afterburner cones!
    for (const sx of [-1.25, 1.25]) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.42, 4.2, 8, 1, true), glowBurn);
      fl.rotation.x = -Math.PI / 2;
      fl.position.set(sx, -0.25, -8.8);
      root.add(fl);
    }
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), ally ? glowGreen : glowRed);
    badge.position.set(0, 4.4, 0);
    root.add(badge);
    root.userData = { badge };
    return root;
  }

  // -------------------------------------------------------------------
  // 2. WARSHIP BUILDERS (ARLEIGH BURKE, FRIGATE, SOVREMENNY, TYPHOON SUB, ADMIRAL KETCHUPOV!)
  // -------------------------------------------------------------------
  function buildDillyDestroyer(hullNum = "42", isFrigate = false) {
    // Arleigh Burke-Class AEGIS Guided-Missile Destroyer (USS Dill Burke DDG-42) or Guided-Missile Frigate!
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

    // Forward 5-inch Mk 45 Stealth Deck Gun + Mk 41 VLS Tomahawk Cruise Missile Deck!
    pb(0, 6.8, 36, 3.4, 2.1, 4.2, 0x768291);
    pc(0, 7.1, 41.5, 0.22, 7.2, 0x374151, Math.PI / 2 - 0.14);
    pb(0, 6.0, 24, 9.2, 0.9, 12.5, 0x334155); // Mk 41 VLS Tomahawk launch cells!
    for (const gx of [-3, 0, 3]) for (const gz of [20, 24, 28]) pb(gx, 6.5, gz, 2.2, 0.15, 2.6, 0x475569);

    // Iconic Sloped Arleigh Burke AEGIS Deckhouse + Octagonal SPY-1 Phased-Array Radar Panels + Bridge Glass!
    pb(0, 10.6, 8, 13.6, 9.2, 24, 0x6e7a8a);
    pb(0, 14.2, 19.6, 11.4, 1.9, 0.35, 0x16384d); // panoramic bridge windows
    for (const sx of [-1, 1]) pb(sx * 6.85, 11.2, 13, 0.35, 4.2, 4.2, 0x94a3b8, 0, 0, 0); // AEGIS SPY-1 panels!
    // Twin angled stealth exhaust funnels + white Phalanx CIWS!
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
    // Tall angled AEGIS mast + yardarm!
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
    // Russian Sovremenny-Class Guided-Missile Destroyer (quad Moskit launchers, twin 130mm turrets, red hull boards!)
    const root = new THREE.Group();
    const parts = [];
    const pb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => parts.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0) => parts.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r), col]);

    pb(0, 0.2, -2, 15.2, 3.0, 92, 0x7f1d1d);
    pb(0, 3.1, -2, 16.8, 4.2, 96, 0x454e59);
    // Sharp faceted Russian destroyer bow prow (replaces round cone!)
    const bowSegs = [[48, 13.6, 12.2, 10], [56, 10.0, 8.8, 9], [63, 6.2, 5.4, 8], [69, 2.8, 2.2, 7], [73.5, 1.1, 0.9, 4.5]];
    for (const [bzp, bw, rbw, bd] of bowSegs) {
      pb(0, 3.25 + (bzp - 48) * 0.035, bzp, bw, 4.3 + (bzp - 48) * 0.05, bd, 0x454e59);
      pb(0, 0.2, bzp - 1.5, rbw, 3.0, bd, 0x7f1d1d);
      pb(0, 5.55 + (bzp - 48) * 0.04, bzp, bw * 0.88, 0.35, bd, 0x5c2424);
    }
    pb(0, 5.4, -2, 15.6, 0.45, 96, 0x5c2424); // classic Soviet rust-red weather deck!

    // Twin 130mm turrets (bow & stern) + Iconic Quad Angled P-270 "Moskit" Anti-Ship Missile Canisters!
    for (const tz of [36, -38]) {
      pb(0, 6.7, tz, 3.8, 2.1, 4.4, 0x525c69);
      for (const sx of [-0.45, 0.45]) pc(sx, 7.1, tz + (tz > 0 ? 4.8 : -4.8), 0.16, 6.2, 0x262d36, Math.PI / 2);
    }
    for (const s of [-1, 1]) {
      for (let t = 0; t < 4; t++) {
        pc(s * (6.2 + (t % 2) * 1.1), 8.2 + Math.floor(t / 2) * 1.2, 19, 0.58, 9.4, 0x991b1b, Math.PI / 2 - 0.34);
      }
    }
    // Stepped Soviet bridge superstructure + massive funnel + pyramid radar tower
    pb(0, 10.6, 6, 12.6, 9.2, 26, 0x4b5563);
    pb(0, 14.0, 19.1, 10.6, 1.8, 0.35, 0x0f172a);
    pb(0, 13.8, -12, 8.4, 9.2, 12, 0x3b4450);
    pb(0, 18.8, -12, 8.6, 1.8, 12.2, 0x18181b); // soot-black funnel cap
    pb(0, 21.5, 4, 3.6, 14.5, 3.6, 0x525c69);

    const mesh = new THREE.Mesh(merge(parts), unitMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    root.add(mesh);

    const radar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.6, 0.55), radarMat);
    radar.position.set(0, 29.5, 4);
    root.add(radar);

    const numMat = new THREE.MeshBasicMaterial({ map: makeBoardTex(hullNum, "", "#1e293b", "#ef4444", "#ffffff", 256, 160), side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.8), numMat);
      b.position.set(s * 8.6, 3.6, 36);
      b.rotation.y = s * Math.PI / 2;
      root.add(b);
    }
    root.userData = { radar };
    return root;
  }

  function buildTyphoonSub() {
    // COLOSSAL RUSSIAN TYPHOON-CLASS BALLISTIC MISSILE SUBMARINE ("RED OCTOMATO" — Project 941 Akula!)
    // Iconic 136m x 24m broad-beam twin-hull profile, 20 vertical SLBM missile hatches forward of aft conning tower!
    const root = new THREE.Group();
    const parts = [];
    const pb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => parts.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0) => parts.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r), col]);
    const ps = (x, y, z, rx, ry, rz, col) => parts.push([G.sph, MX(x, y, z, 0, 0, 0, rx, ry, rz), col]);

    // Massive broad twin-pressure-hull casing (dark anechoic charcoal + crimson underwater waterline!)
    pb(0, 1.6, 0, 23.5, 4.8, 108, 0x1d2229);
    pb(0, -1.1, 0, 24.4, 2.2, 114, 0x7f1d1d);
    ps(0, 0.8, 55, 11.8, 4.6, 22, 0x1d2229);  // massive rounded Typhoon bow!
    ps(0, -1.0, 56, 12.1, 2.4, 21, 0x7f1d1d);
    ps(0, 0.6, -54, 11.2, 4.2, 20, 0x1d2229); // tapered stern
    // Retractable bow hydroplanes & towering aft vertical rudder fin
    for (const s of [-1, 1]) pb(s * 14.5, 0.6, 48, 7.5, 0.55, 3.8, 0x262d36);
    pb(0, 4.8, -68, 1.1, 11.5, 8.2, 0x1f252d);
    pb(0, 4.8, -71, 1.2, 2.2, 2.2, 0xdc2626);

    // 20 ICONIC VERTICAL SLBM BALLISTIC MISSILE SILO HATCHES (2 rows of 10 forward of the sail — 2 open & armed!!)
    for (const sx of [-4.6, 4.6]) {
      for (let i = 0; i < 10; i++) {
        const hz = 42 - i * 6.4;
        pc(sx, 4.25, hz, 2.35, 0.72, 0x2c343f);
        if ((i === 2 && sx < 0) || (i === 4 && sx > 0)) {
          // Open vertical ballistic missile launch silo with red hatch flipped up & SLBM warhead peeking out!
          pc(sx, 4.55, hz, 1.65, 0.35, 0x0f172a);
          pb(sx + (sx < 0 ? -2.2 : 2.2), 6.2, hz, 0.45, 3.6, 3.6, 0xdc2626);
          pc(sx, 6.2, hz, 0.95, 3.4, 0xf8fafc);
          parts.push([G.cone, MX(sx, 8.8, hz, 0, 0, 0, 0.95, 2.2, 0.95), 0xf97316]);
        } else {
          pc(sx, 4.68, hz, 1.85, 0.25, i % 3 === 0 ? 0xdc2626 : 0x3b4452); // red hazard silo lids!
        }
      }
    }
    // Iconic AFT-MOUNTED Typhoon Conning Tower / Sail with periscopes & white/red Russian markings!
    pb(0, 8.8, -28, 6.4, 10.5, 24.5, 0x242a33);
    ps(0, 8.8, -16, 3.2, 5.2, 4.2, 0x242a33);
    pb(0, 12.6, -15.6, 5.2, 1.3, 0.3, 0x0f172a); // bridge lookout glass
    pb(0, 11.8, -28, 6.65, 0.75, 22, 0xdc2626);  // crimson stripe on sail!
    for (const mz of [-22, -25, -29]) pc(0, 16.5, mz, 0.22, 5.8, 0x94a3b8); // periscopes & comms masts

    const mesh = new THREE.Mesh(merge(parts), unitMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    root.add(mesh);

    const signMat = new THREE.MeshBasicMaterial({ map: makeBoardTex("TYPHOON · TK-208", "RED OCTOMATO", "#18181b", "#ef4444", "#fde047", 512, 160), side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 4.2), signMat);
      b.position.set(s * 3.35, 8.8, -28);
      b.rotation.y = s * Math.PI / 2;
      root.add(b);
    }
    return root;
  }

  function buildEnemyCarrier() {
    // Russian Kuznetsov-Class Ski-Jump Aircraft Carrier ("ADMIRAL KETCHUPOV · CV-063")!
    const root = new THREE.Group();
    const parts = [];
    const pb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => parts.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0) => parts.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r), col]);

    // Dark Soviet-navy charcoal hull + crimson waterline boot + flared flight deck
    pb(0, 0.2, 0, 28, 3.6, 186, 0x7f1d1d);
    pb(0, 5.4, 0, 34, 7.2, 198, 0x3b4450);
    pb(0, 11.2, 0, 44, 4.4, 214, 0x2f3742);
    pb(0, 13.8, -8, 48, 1.3, 188, 0x1c222a); // main dark flight deck
    pb(-12, 13.8, -24, 14, 1.3, 128, 0x1c222a, 0.08); // angled port landing deck
    // Crisp white & yellow Kuznetsov launch-lane deck markings!
    for (const sx of [-19, 12]) pb(sx, 14.52, -10, 0.75, 0.1, 172, 0xf8fafc);
    for (let dz = -75; dz <= 65; dz += 18) pb(-4, 14.52, dz, 0.85, 0.1, 9.5, 0xfacc15);

    // ICONIC 14° UPSWEPT RUSSIAN BOW SKI-JUMP RAMP (+Z bow)!!
    pb(0, 15.9, 98, 34, 1.5, 36, 0x262d36, 0, -0.22);
    for (const sx of [-10, 6]) pb(sx, 16.85, 98, 1.1, 0.14, 34, 0xfacc15, 0, -0.22); // dual launch tracks on ski jump!
    for (const sx of [-16.6, 16.6]) pb(sx, 16.9, 98, 0.65, 0.2, 35, 0xdc2626, 0, -0.22); // red ski-jump edge rails
    pb(0, 12.2, 98, 30, 6.2, 30, 0x3b4450);

    // Tall Heavy Kuznetsov Starboard Island Superstructure (x = +19) with Phased-Array Radars & Diesel Funnel!
    pb(18.5, 22.8, -6, 9.5, 17.5, 36, 0x454e5c);
    pb(18.5, 32.8, -14, 7.8, 7.5, 11, 0x27272a); // smoky diesel funnel!
    pb(13.6, 26.5, -2, 0.35, 2.4, 20, 0x0f172a); // bridge glass
    pb(18.5, 34.5, 5, 4.8, 12, 4.8, 0x525c69);   // phased-array radar tower
    pc(18.5, 44, 5, 0.45, 9, 0x94a3b8);

    // 3 Crisp Russian Su-35 / Su-57 Silhouettes parked on Admiral Ketchupov's flight deck!
    for (const [jx, jz] of [[-12, 22], [-14, -12], [-10, -48]]) {
      pb(jx, 15.3, jz, 2.8, 1.15, 14, 0x7a96b2, 0.25);
      pb(jx, 15.3, jz, 12.5, 0.24, 3.8, 0x5d7894, 0.25);
      pb(jx - 1.3, 16.6, jz - 4.8, 0.22, 2.6, 2.4, 0xdc2626, 0.25);
      pb(jx + 1.3, 16.6, jz - 4.8, 0.22, 2.6, 2.4, 0xdc2626, 0.25);
    }

    const mesh = new THREE.Mesh(merge(parts), unitMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    root.add(mesh);

    const radar = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.2, 0.6), radarMat);
    radar.position.set(18.5, 48.5, 5);
    root.add(radar);

    const boardMat = new THREE.MeshBasicMaterial({ map: makeBoardTex("063", "ADMIRAL KETCHUPOV", "#18181b", "#ef4444", "#ffffff", 512, 192), side: THREE.DoubleSide });
    for (const [bx, by, bz, ry] of [[13.5, 21, -6, -Math.PI / 2], [23.6, 21, -6, Math.PI / 2]]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(16, 6.2), boardMat);
      s.position.set(bx, by, bz); s.rotation.y = ry;
      root.add(s);
    }
    root.userData = { radar, funnel: V3(18.5, 36.8, -14) };
    return root;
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
    // Shipyard Steel Gantry Crane on East Pier servicing USS Dill Burke!
    pb(bx + 42, 10.5, bz + 52, 12, 0.9, 1.4, 0xeab308);
    for (const s of [-1, 1]) pb(bx + 42 + s * 5.4, 6.6, bz + 52, 1.1, 8.2, 1.4, 0xd97706);
    pb(bx + 35, 13.6, bz + 52, 22, 1.1, 1.2, 0xfacc15); // crane boom overhanging DDG-42!

    // Naval Command HQ & Radar Tower + Munitions Depot + Green Navy Fuel Tanks + Helipad + Patriot Defense!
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
    // Coastal Patriot SAM Battery guarding Dilly's Naval Base!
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
        map: makeBoardTex("⚓ NAVAL STATION BRINE POINT", "DILLY'S NAVY · HOME OF USS DILL BURKE (DDG-42)", "#0b2416", "#facc15", "#4ade80", 768, 192),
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
      id: "ddg42", name: "USS DILL BURKE (DDG-42)", kind: "ship", side: "ally",
      homeX: NAVAL_BASE.x + 14, homeZ: NAVAL_BASE.z + 92, homeH: 0,
      battleX: -320, battleZ: 615,
      x: NAVAL_BASE.x + 14, y: 0, z: NAVAL_BASE.z + 92, h: 0,
      mesh: buildDillyDestroyer("42", false), deployed: false, fireCd: 2.0, vlsCd: 0
    },
    {
      id: "ffg18", name: "USS PICKLE SPEAR (FFG-18)", kind: "ship", side: "ally",
      homeX: NAVAL_BASE.x - 16, homeZ: NAVAL_BASE.z + 82, homeH: 0,
      battleX: -435, battleZ: 585,
      x: NAVAL_BASE.x - 16, y: 0, z: NAVAL_BASE.z + 82, h: 0,
      mesh: buildDillyDestroyer("18", true), deployed: false, fireCd: 2.6, vlsCd: 0
    },
    {
      id: "ffg19", name: "USS BRINE FANG (FFG-19)", kind: "ship", side: "ally",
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
    kills: 0,
    allyKills: 0,
    waveClearCd: 0,
    prevNoHeat: false,
    navyCalled: false,
    navyCd: 0,
    carrierHp: 100,
    carrierSinking: false,
    carrierSunk: false,
    carrierHitCd: 2.5,
    zone: { x: -40, z: 356, name: "PEPINO BEACH" },
    allies: [],
    enemies: [],
    enemyNavy: [],
    landingCraft: [],
    shots: [],
    missiles: [],
    turrets: []
  };
  window.__dgmBattleBlips = [];

  const hud = document.createElement("div");
  hud.id = "dgm-battle-hud";
  hud.style.cssText = `
    position:fixed; top:74px; left:50%; transform:translateX(-50%); z-index:42;
    display:none; align-items:center; gap:9px; padding:6px 13px; border-radius:14px;
    background:rgba(10,14,22,0.92); border:1.5px solid rgba(250,204,21,0.6); white-space:nowrap;
    backdrop-filter:blur(8px); color:#f8fafc; font:700 12px 'Barlow Condensed', system-ui, sans-serif;
    letter-spacing:0.6px; box-shadow:0 8px 28px rgba(0,0,0,0.48); pointer-events:auto;
  `;
  hud.innerHTML = `
    <span id="dgm-b-wave" style="color:#facc15;font-size:13.5px;">⚔️ WAVE 1</span>
    <span style="color:#94a3b8;font-size:11px;">🚫 COPS OFF</span>
    <div style="display:flex;align-items:center;gap:5px;">
      <span style="color:#4ade80;">🟢 DILLY <b id="dgm-b-ac">0</b></span>
      <div style="width:66px;height:8px;background:#1e293b;border-radius:5px;overflow:hidden;"><div id="dgm-b-abar" style="height:100%;width:100%;background:linear-gradient(90deg,#16a34a,#4ade80);transition:width .25s;"></div></div>
    </div>
    <span style="opacity:.55;">VS</span>
    <div style="display:flex;align-items:center;gap:5px;">
      <div style="width:66px;height:8px;background:#1e293b;border-radius:5px;overflow:hidden;"><div id="dgm-b-ebar" style="height:100%;width:100%;background:linear-gradient(90deg,#ef4444,#f97316);transition:width .25s;"></div></div>
      <span style="color:#f87171;">🔴 INVADERS <b id="dgm-b-ec">0</b></span>
    </div>
    <span id="dgm-b-cvn" style="color:#38bdf8;">⚓ CVN-69 100%</span>
    <span id="dgm-b-kills" style="color:#fde047;">KILLS 0</span>
    <button id="dgm-b-navy" style="cursor:pointer;background:#0369a1;color:#fff;border:1px solid #38bdf8;border-radius:8px;padding:3px 9px;font:700 11px inherit;">⚓ Call Dilly Navy</button>
    <button id="dgm-b-reinf" style="cursor:pointer;background:#15803d;color:#fff;border:1px solid #4ade80;border-radius:8px;padding:3px 9px;font:700 11px inherit;">🪂 Reinforce</button>
    <button id="dgm-b-stop" style="cursor:pointer;background:#991b1b;color:#fff;border:1px solid #f87171;border-radius:8px;padding:3px 9px;font:700 11px inherit;">✕ End</button>
  `;
  document.body.appendChild(hud);

  const $wave = hud.querySelector("#dgm-b-wave");
  const $ac = hud.querySelector("#dgm-b-ac");
  const $ec = hud.querySelector("#dgm-b-ec");
  const $abar = hud.querySelector("#dgm-b-abar");
  const $ebar = hud.querySelector("#dgm-b-ebar");
  const $cvn = hud.querySelector("#dgm-b-cvn");
  const $kills = hud.querySelector("#dgm-b-kills");
  const $navyBtn = hud.querySelector("#dgm-b-navy");

  $navyBtn.onclick = (e) => { e.stopPropagation(); callDillyNavy(); };
  hud.querySelector("#dgm-b-reinf").onclick = (e) => { e.stopPropagation(); spawnAlliedReinforcements(true); };
  hud.querySelector("#dgm-b-stop").onclick = (e) => { e.stopPropagation(); stopBattle(); };

  const pillBtn = document.getElementById("dgm-btn-battle");
  if (pillBtn) {
    pillBtn.onclick = (e) => {
      e.stopPropagation();
      if (B.active) stopBattle(); else startBattle();
    };
  }

  // Add Menu Buttons (Military & Fast Travel -> Dilly's Naval Base + Call Dilly Navy!)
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
      mk("⚔️ Invasion: Land + Sea + Air", () => { if (B.active) stopBattle(); else startBattle(); });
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

  function updateHudDom() {
    if (!B.active) {
      hud.style.display = "none";
      if (pillBtn) { pillBtn.textContent = "⚔️ Invasion Battle"; pillBtn.style.borderColor = ""; }
      return;
    }
    hud.style.display = "flex";
    const aliveA = B.allies.filter((u) => !u.dead).length + (B.navyCalled ? DILLY_NAVY.length : 0);
    const aliveE = B.enemies.filter((u) => !u.dead).length + B.enemyNavy.filter((s) => !s.dead).length;
    $wave.textContent = `⚔️ W${B.wave} · ${B.zone.name}`;
    $ac.textContent = String(aliveA);
    $ec.textContent = String(aliveE);
    $abar.style.width = `${clamp(aliveA / Math.max(1, B.allies.length + 3) * 100, 0, 100)}%`;
    $ebar.style.width = `${clamp(aliveE / Math.max(1, B.enemies.length + B.enemyNavy.length) * 100, 0, 100)}%`;
    $kills.textContent = `KILLS ${B.kills}`;
    if (B.carrierSunk) { $cvn.textContent = "☠️ CVN-69 SUNK"; $cvn.style.color = "#ef4444"; }
    else if (B.carrierSinking) { $cvn.textContent = "🌊 CVN-69 SINKING!"; $cvn.style.color = "#f97316"; }
    else { $cvn.textContent = `⚓ CVN-69 ${Math.max(0, Math.round(B.carrierHp))}%`; $cvn.style.color = B.carrierHp > 50 ? "#38bdf8" : "#facc15"; }
    $navyBtn.textContent = B.navyCd > 0 ? `⚓ Salvo ${Math.ceil(B.navyCd)}s` : (B.navyCalled ? "🚀 Navy Salvo!" : "⚓ Call Dilly Navy");
    if (pillBtn) { pillBtn.textContent = `⚔️ Invasion W${B.wave} (${aliveE} Left)`; pillBtn.style.borderColor = "#ef4444"; }
  }

  // -------------------------------------------------------------------
  // 5. ENEMY INVASION FLEET, LANDING CRAFT & DILLY NAVY COUNTER-ATTACK
  // -------------------------------------------------------------------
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

    const specs = [
      {
        id: "ketchupov", name: "ADMIRAL KETCHUPOV (CV-063)", kind: "carrier",
        x: 240, z: 865, h: -Math.PI / 2, hp: 420, reward: 4000, radius: 52,
        mesh: buildEnemyCarrier(),
        lockLabel: "[ENEMY CV] ADMIRAL KETCHUPOV", lockCol: "#ff3b3b"
      },
      {
        id: "typhoon", name: "TYPHOON SUB (TK-208)", kind: "sub",
        x: -75, z: 845, h: -Math.PI * 0.42, hp: 280, reward: 2500, radius: 42,
        mesh: buildTyphoonSub(),
        lockLabel: "[ENEMY SUB] TYPHOON RED OCTOMATO", lockCol: "#f97316"
      },
      {
        id: "ddg610", name: "SOVREMENNY DDG-610", kind: "ship",
        x: 70, z: 795, h: -Math.PI * 0.55, hp: 240, reward: 2000, radius: 34,
        mesh: buildEnemyDestroyer("610"),
        lockLabel: "[ENEMY DDG] SOVREMENNY-610", lockCol: "#ef4444"
      },
      {
        id: "ddg620", name: "SOVREMENNY DDG-620", kind: "ship",
        x: 415, z: 815, h: -Math.PI * 0.62, hp: 240, reward: 2000, radius: 34,
        mesh: buildEnemyDestroyer("620"),
        lockLabel: "[ENEMY DDG] SOVREMENNY-620", lockCol: "#ef4444"
      }
    ];
    for (const sp of specs) {
      sp.y = 0; sp.dead = false; sp.sinking = false; sp.sinkT = 0; sp.fireCd = rnd(2.2, 4.5);
      sp.mesh.position.set(sp.x, 0, sp.z);
      sp.mesh.rotation.set(0, sp.h, 0, "YXZ");
      scene.add(sp.mesh);
      B.enemyNavy.push(sp);
    }
  }

  function spawnLandingCraftWave() {
    for (const lc of B.landingCraft) scene.remove(lc.mesh);
    B.landingCraft.length = 0;
    for (const [lx, lz] of [[-95, 458], [-20, 468], [55, 452]]) {
      const m = buildLandingCraft();
      m.position.set(lx, -0.5, lz);
      m.rotation.set(0, Math.PI, 0, "YXZ"); // facing north (-Z) toward Pepino Beach!
      scene.add(m);
      B.landingCraft.push({
        kind: "lcac", side: "enemy", name: "INVASION LANDING CRAFT",
        x: lx, y: -0.5, z: lz, h: Math.PI, targetZ: 388,
        hp: 130, dead: false, beached: false, rampT: 0, unloaded: false,
        mesh: m, reward: 500,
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
      toast(`⚓ DILLY NAVY RELOADING VLS TOMAHAWKS (${Math.ceil(B.navyCd)}s)`, "gold");
      return;
    }
    const firstCall = !B.navyCalled;
    B.navyCalled = true;
    B.navyCd = 14.0;
    for (const dn of DILLY_NAVY) dn.deployed = true;

    // Fire an iconic 8-missile Vertical-Launch Tomahawk Cruise Missile Salvo from USS Dill Burke & Frigates!
    const tgts = B.enemyNavy.filter((s) => !s.dead && !s.sinking).concat(B.enemies.filter((e) => !e.dead && e.kind !== "troop"));
    for (let i = 0; i < 8; i++) {
      const ship = DILLY_NAVY[i % DILLY_NAVY.length];
      const tgt = tgts.length ? tgts[i % tgts.length] : { x: B.zone.x + rnd(-45, 45), y: 2, z: B.zone.z + 20 };
      launchCruiseMissile("ally", ship.x + rnd(-3, 3), 8.5, ship.z + 18 + (i % 3) * 4, tgt.x, (tgt.y || 2) + 4, tgt.z, 115, true);
    }

    // Also scramble 2 Allied F-14D Tomcat Naval Air Wing Escorts!
    if (B.active) {
      for (let i = 0; i < 2; i++) spawnUnit("ally", "air", DILLY_NAVY[0].x + i * 80, DILLY_NAVY[0].z - 40, Math.PI / 2, "f14");
    }

    // Deep warship horn + radio message!
    if (AU && AU.ctx) {
      const t = AU.ctx.currentTime;
      tone(110, t, 1.2, 0.16, "sawtooth", AU.sfx);
      tone(146.8, t + 0.08, 1.1, 0.12, "sawtooth", AU.sfx);
    }
    toast("⚓ DILLY'S NAVY RESPONDING! USS DILL BURKE (DDG-42) LAUNCHING TOMAHAWKS!", "gold");
    if (subtitle) {
      subtitle(
        firstCall
          ? `<b>⚓ USS Dill Burke (DDG-42):</b> Copy, Dilly! <b>Dilly's Navy</b> is steaming out of Naval Station Brine Point — <b>8 Tomahawks away!</b>`
          : `<b>⚓ USS Dill Burke (DDG-42):</b> VLS Tomahawk barrage inbound on the Enemy Fleet &amp; Beachhead!`,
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
    if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.boom(hx, cv.deckY + 2, hz, 1.8);
    else sfxBoom(1.1);
    if (B.carrierHp <= 0) {
      B.carrierSinking = true;
      cv.sunk = true;
      if (window.DGM_MIL && window.DGM_MIL.tr) {
        window.DGM_MIL.tr.boom(cv.x - 45, cv.deckY + 3, cv.z, 2.5);
        window.DGM_MIL.tr.boom(cv.x + 50, cv.deckY + 3, cv.z, 2.5);
        window.DGM_MIL.tr.ring(cv.x, cv.deckY + 4, cv.z, 130, 0xff7b29, 1.4);
      }
      toast("🌊🚨 MAYDAY! ENEMY NAVY & TYPHOON SUB SANK USS GHERKIN CVN-69! CALL DILLY'S NAVY!", "red");
      if (subtitle) subtitle(`<b>🚨 USS Gherkin CVN-69:</b> MAYDAY! MAYDAY! Hit by <b>Russian Typhoon</b> &amp; <b>Sovremenny</b> missiles — we're going down!! Click <b>[⚓ Call Dilly Navy]</b> for backup!`, 6.5);
    } else {
      toast(`🔥 USS GHERKIN CVN-69 UNDER ENEMY NAVAL ATTACK! (${Math.round(B.carrierHp)}% HULL)`, "red");
    }
    updateHudDom();
  }

  // -------------------------------------------------------------------
  // 6. SPAWNING UNITS & WAVES
  // -------------------------------------------------------------------
  function findOpenSpot(cx, cz, rx, rz) {
    for (let k = 0; k < 20; k++) {
      const x = cx + rnd(-rx, rx), z = cz + rnd(-rz, rz);
      if (!solidAt(x, z)) return [x, z];
    }
    return [cx, cz];
  }

  function spawnUnit(side, kind, x, z, h = 0, variant = null) {
    const isAir = kind === "air";
    const y = isAir ? rnd(54, 78) : Math.max(-0.85, groundH(x, z));
    const vKind = variant || (side === "enemy" && isAir ? (Math.random() < 0.45 ? "su57" : "su35") : "f14");
    const mesh = kind === "tank" ? buildBattleTank(side) : kind === "btr" ? buildBattleAPC() : isAir ? buildBattleJet(side, vKind) : buildTrooper(side);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, h, 0, "YXZ");
    scene.add(mesh);
    const maxHp = kind === "tank" ? 140 : kind === "btr" ? 95 : isAir ? (vKind === "su57" ? 115 : 95) : 36;
    const label = side === "enemy"
      ? (isAir ? (vKind === "su57" ? "[ENEMY] SU-57 FELON STEALTH" : "[ENEMY] SU-35S FLANKER-E") : kind === "tank" ? "[ENEMY] T-90M PRORYV" : kind === "btr" ? "[ENEMY] BTR-82A 8x8 APC" : null)
      : null;
    const u = {
      side, kind, variant: vKind, mesh, x, y, z, h, pitch: 0, roll: 0, vy: 0,
      hp: maxHp, maxHp, dead: false, crashing: false, deadT: 0,
      speed: isAir ? (vKind === "su57" ? 72 : 62) : kind === "tank" ? 8.8 : kind === "btr" ? 12.2 : 4.6,
      tYaw: 0, fireCd: rnd(0.8, 2.2), phase: rnd(0, 6.28),
      orbitAng: rnd(0, 6.28), orbitR: rnd(165, 240),
      reward: isAir ? (vKind === "su57" ? 900 : 700) : kind === "tank" ? 450 : kind === "btr" ? 350 : 120,
      lockLabel: label, lockCol: vKind === "su57" ? "#f97316" : "#ef4444"
    };
    (side === "ally" ? B.allies : B.enemies).push(u);
    return u;
  }

  function spawnAlliedReinforcements(manual = false) {
    if (!B.active) return;
    const aliveA = B.allies.filter((u) => !u.dead);
    if (manual && aliveA.length >= 16) { toast("🟢 DILLY ARMY ALREADY AT FULL STRENGTH!", "gold"); return; }
    const cx = B.zone.x, cz = B.zone.z - 20;
    if (aliveA.filter((u) => u.kind === "tank").length < 3) {
      const [tx, tz] = findOpenSpot(cx, cz, 75, 16);
      spawnUnit("ally", "tank", tx, tz, 0);
    }
    const needTroops = Math.max(0, 6 - aliveA.filter((u) => u.kind === "troop").length);
    for (let i = 0; i < Math.min(4, needTroops || (manual ? 3 : 0)); i++) {
      const [sx, sz] = findOpenSpot(cx, cz + 10, 70, 16);
      spawnUnit("ally", "troop", sx, sz, 0);
    }
    if (aliveA.filter((u) => u.kind === "air").length < 2) {
      spawnUnit("ally", "air", cx - 160, cz + 120, Math.PI / 2, "f14");
    }
    if (manual) {
      toast("🪂 DILLY ARMY M1A2 TANKS & TROOPS REINFORCED!", "gold");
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
    // Allied M1A2 Brinebreaker Tanks, Troopers & Wingmen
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
      spawnUnit("ally", "air", cx - 180 + i * 320, cz + 40, i ? -Math.PI / 2 : Math.PI / 2, "f14");
    }

    // Enemy Invasion Force: T-90M Tanks, 8x8 BTR-82A APCs, Amphibious Landing Craft, Su-35S & Su-57 Fighters!
    const nTanks = 2 + Math.min(3, waveNum - 1);
    const nBtrs = 2 + Math.min(2, Math.floor(waveNum / 2));
    const nTroops = 6 + Math.min(6, (waveNum - 1) * 2);
    for (let i = 0; i < nTanks; i++) {
      const [tx, tz] = findOpenSpot(cx + (i - (nTanks - 1) / 2) * 46, cz + (isBeach ? 22 : 48), 18, 6);
      spawnUnit("enemy", "tank", tx, tz, Math.PI);
    }
    for (let i = 0; i < nBtrs; i++) {
      const [bx, bz] = findOpenSpot(cx + (i - 0.5) * 58, cz + (isBeach ? 25 : 56), 18, 6);
      spawnUnit("enemy", "btr", bx, bz, Math.PI);
    }
    for (let i = 0; i < nTroops; i++) {
      const [sx, sz] = findOpenSpot(cx + (i - nTroops / 2) * 14, cz + (isBeach ? 14 : 34), 16, 6);
      spawnUnit("enemy", "troop", sx, sz, Math.PI);
    }
    // Always guarantee BOTH Su-35S Flanker-E AND Su-57 Felon Stealth Fighters in the skies!
    spawnUnit("enemy", "air", cx - 180, cz + 170, Math.PI, "su35");
    spawnUnit("enemy", "air", cx + 195, cz + 185, Math.PI, "su57");
    if (waveNum >= 2) spawnUnit("enemy", "air", cx + 40, cz + 230, Math.PI, "su35");

    if (isBeach) spawnLandingCraftWave();
    if (B.enemyNavy.filter((s) => !s.dead).length === 0) spawnEnemyNavy();

    toast(`⚔️ INVASION WAVE ${waveNum} — COPS DISABLED · ENEMY FLEET, TYPHOON SUB, SU-35 & SU-57 INBOUND!`, "red");
    if (splash) splash(`INVASION WAVE ${waveNum}`, `ENEMY FLEET, TYPHOON SUB, SU-35S & SU-57 AT ${B.zone.name}`, "COPS DISABLED · CLICK [⚓ CALL DILLY NAVY] FOR TOMAHAWK STRIKE!", 3.2);
    if (AU && AU.ctx) {
      const t = AU.ctx.currentTime;
      tone(290, t, 0.35, 0.16, "sawtooth", AU.sfx);
      tone(410, t + 0.35, 0.45, 0.16, "sawtooth", AU.sfx);
    }
    updateHudDom();
  }

  function clearBattleEntities() {
    for (const u of B.allies.concat(B.enemies)) scene.remove(u.mesh);
    for (const s of B.enemyNavy) scene.remove(s.mesh);
    for (const lc of B.landingCraft) scene.remove(lc.mesh);
    for (const sh of B.shots) scene.remove(sh.mesh);
    for (const ms of B.missiles) scene.remove(ms.mesh);
    for (const t of B.turrets) scene.remove(t.mesh);
    B.allies.length = 0; B.enemies.length = 0; B.enemyNavy.length = 0;
    B.landingCraft.length = 0; B.shots.length = 0; B.missiles.length = 0; B.turrets.length = 0;
    window.__dgmBattleBlips = [];
    // Dock Dilly's Navy back at Naval Station Brine Point!
    B.navyCalled = false; B.navyCd = 0;
    for (const dn of DILLY_NAVY) {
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
    clearBattleEntities();
    B.prevNoHeat = !!W.noHeat;
    disableCopsNow();
    B.active = true;
    B.kills = 0;
    B.allyKills = 0;
    B.carrierHitCd = 3.2;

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
    W.noHeat = B.prevNoHeat;
    clearBattleEntities();
    updateHudDom();
    toast("🏳️ INVASION MODE ENDED · USS GHERKIN REFLOATED · COPS RESTORED", "gold");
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
      dmg: isShell ? 40 : 10, life: 2.3
    });
    dynGlow.add(sx, sy, sz, from.side === "ally" ? 0.35 : 1.0, from.side === "ally" ? 1.0 : 0.32, 0.2, isShell ? 5.5 : 2.6, 0.95);
  }

  function damageShip(s, dmg, byPlayer = false) {
    if (s.dead || s.sinking) return;
    s.hp -= dmg;
    emitSparks(s.x + rnd(-8, 8), 8, s.z + rnd(-8, 8), 14);
    if (s.hp > 0) return;
    s.sinking = true; s.sinkT = 0;
    if (window.DGM_MIL && window.DGM_MIL.tr) {
      window.DGM_MIL.tr.boom(s.x, 8, s.z, 2.2);
      window.DGM_MIL.tr.ring(s.x, 5, s.z, 95, 0xff8c32, 1.3);
    } else sfxBoom(1.2);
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
    emitSparks(u.x, u.y + 1.2, u.z, u.kind === "troop" ? 4 : 10);
    if (u.hp > 0) return;
    if (u.kind === "air" && !u.crashing) {
      u.crashing = true; u.vy = -10; u.deadT = 0;
      if (u.side === "enemy" && byPlayer) {
        B.kills++; addCash(u.reward, `${u.variant.toUpperCase()} SHOT DOWN`);
        toast(`✈️ ENEMY ${u.variant.toUpperCase()} SHOT DOWN! +$${u.reward}`, "gold");
      }
      if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.boom(u.x, u.y, u.z, 1.15);
      else sfxBoom(0.85);
      return;
    }
    u.dead = true; u.deadT = 0;
    if (u.kind === "tank" && u.mesh.userData && u.mesh.userData.turret) {
      const tur = u.mesh.userData.turret;
      u.mesh.updateMatrixWorld(true);
      const wp = V3(); tur.getWorldPosition(wp);
      tur.parent.remove(tur); tur.position.copy(wp); scene.add(tur);
      B.turrets.push({ mesh: tur, x: wp.x, y: wp.y, z: wp.z, vx: rnd(-4, 4), vy: rnd(18, 26), vz: rnd(-4, 4), t: 0 });
    }
    if (u.kind !== "troop") {
      if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.boom(u.x, u.y + 1.2, u.z, 1.1);
      else sfxBoom(0.85);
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

  // Hooks called by dgm-military.js weapons & F-14D AIM-54 radar lock-on!
  window.__dgmBattleTargets = () => {
    if (!B.active) return [];
    const out = [];
    for (const s of B.enemyNavy) if (!s.dead && !s.sinking) out.push(s);
    for (const lc of B.landingCraft) if (!lc.dead) out.push(lc);
    for (const e of B.enemies) if (!e.dead && !e.crashing && e.kind !== "troop") out.push(e);
    return out;
  };
  window.__dgmBattleHitPoint = (x, y, z, rTank, rJet, dmg) => {
    if (!B.active) return false;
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
        if (Math.hypot(e.x - x, e.y - y, e.z - z) < rJet + 3) { damageUnit(e, dmg, true); return true; }
      } else {
        const r = e.kind === "troop" ? 2.2 : rTank;
        if (Math.hypot(e.x - x, e.z - z) < r && Math.abs((e.y + 1.2) - y) < 3.0) { damageUnit(e, dmg, true); return true; }
      }
    }
    return false;
  };
  window.__dgmBattleHitArea = (x, y, z, radius, dmg) => {
    if (!B.active) return;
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
      if (d < radius + (e.kind === "air" ? 7 : 2.5)) damageUnit(e, dmg * clamp(1 - d / (radius + 8), 0.25, 1), true);
    }
  };

  // -------------------------------------------------------------------
  // 8. MAIN PER-FRAME COMBINED-ARMS SIMULATION TICK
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
    // Always spin Naval Base & Dilly Navy radars even at peace!
    if (baseRadar) baseRadar.rotation.y += dt * 1.6;
    for (const dn of DILLY_NAVY) {
      if (dn.mesh.userData.radar) dn.mesh.userData.radar.rotation.y += dt * 2.2;
      if (dn.mesh.userData.flag) dn.mesh.userData.flag.rotation.y = Math.sin(C.gameTime * 5.0) * 0.28;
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

    const blips = [];
    // Add Dilly's Navy blips when deployed!
    if (B.navyCalled) {
      for (const dn of DILLY_NAVY) blips.push({ x: dn.x, z: dn.z, side: "ally", kind: "ship", col: "#38bdf8", r: 6.4, shape: "sq", dead: false });
    }

    // Animate USS Gherkin CVN-69 taking Enemy Naval Barrage & Dramatically Sinking!
    const cv = window.DGM_SETPIECES && window.DGM_SETPIECES.carrier;
    if (cv && cv.root) {
      if (!B.carrierSinking && !B.carrierSunk && B.enemyNavy.some((s) => !s.dead && !s.sinking)) {
        B.carrierHitCd -= dt;
        if (B.carrierHitCd <= 0) {
          B.carrierHitCd = 4.2;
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
        // Towering black smoke & churning frothy white bubbles as USS Gherkin sinks!
        if (Math.random() < dt * 22) {
          emitSmoke(cv.x + rnd(-75, 75), Math.max(0.5, cv.deckY + cv.root.position.y), cv.z + rnd(-18, 18), 1.4, 5.2, 1.4, 0.45);
          spawnQ(0, cv.x + rnd(-95, 95), 0.2, cv.z + rnd(-22, 22), rnd(-4, 4), rnd(2, 6), rnd(-4, 4), 2.0, 6.2, 0.94, 0.97, 1, 0, 1.4);
        }
        if (p >= 1) { B.carrierSunk = true; B.carrierSinking = false; updateHudDom(); }
      }
    }

    // Update Enemy Navy Fleet (Admiral Ketchupov, Typhoon Sub, 2 Sovremenny Destroyers!)
    for (const s of B.enemyNavy) {
      if (s.dead) continue;
      if (s.mesh.userData && s.mesh.userData.radar && !s.sinking) s.mesh.userData.radar.rotation.y += dt * 1.9;
      if (s.kind === "carrier" && !s.sinking && Math.random() < dt * 12) {
        // Classic Kuznetsov thick black diesel funnel smoke!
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
      s.mesh.position.y = Math.sin(C.gameTime * 1.1 + s.x * 0.02) * 0.35;
      s.fireCd -= dt;
      if (s.fireCd <= 0) {
        // Fire anti-ship / shore-bombardment missiles (Typhoon Sub launches straight up from its 20 SLBM silos!)
        const allyTarget = B.navyCalled ? DILLY_NAVY[0] : (B.allies.find((a) => !a.dead) || { x: B.zone.x, y: 2, z: B.zone.z });
        launchCruiseMissile("enemy", s.x + rnd(-8, 8), s.kind === "sub" ? 5.5 : 10, s.z + rnd(-8, 8), allyTarget.x, (allyTarget.y || 2) + 2, allyTarget.z, 35, s.kind === "sub");
        s.fireCd = rnd(5.5, 8.5);
      }
      blips.push({
        x: s.x, z: s.z, side: "enemy", kind: s.kind,
        col: s.kind === "sub" ? "#f97316" : "#ef4444",
        r: s.kind === "carrier" ? 7.8 : s.kind === "sub" ? 6.8 : 6.0,
        shape: s.kind === "carrier" ? "star" : "sq", dead: false
      });
    }

    // Update Amphibious Water Landing Craft storming onto Pepino Beach!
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
      if (!lc.beached) {
        lc.z -= 18 * dt;
        lc.mesh.position.set(lc.x, -0.45 + Math.sin(C.gameTime * 2.4 + lc.x) * 0.25, lc.z);
        if (Math.random() < dt * 20) spawnQ(0, lc.x + rnd(-3, 3), -0.3, lc.z + 10, rnd(-2, 2), 0.8, 4, 1.4, 3.2, 0.94, 0.97, 1, 0, 1.2);
        if (lc.z <= lc.targetZ) {
          lc.beached = true;
          lc.z = lc.targetZ;
        }
      } else {
        // Lower hinged hydraulic assault ramp onto the wet sand & unload enemy reinforcements!
        lc.rampT = Math.min(1, lc.rampT + dt * 1.1);
        if (lc.mesh.userData.ramp) lc.mesh.userData.ramp.rotation.x = lc.rampT * 1.48;
        if (!lc.unloaded && lc.rampT > 0.85) {
          lc.unloaded = true;
          spawnUnit("enemy", "troop", lc.x - 3, lc.z - 12, Math.PI);
          spawnUnit("enemy", "troop", lc.x + 3, lc.z - 12, Math.PI);
        }
      }
      blips.push({ x: lc.x, z: lc.z, side: "enemy", kind: "lcac", col: "#fb923c", r: 5.2, shape: "sq", dead: false });
    }

    // Step Cruise Missiles (Tomahawks, Typhoon SLBMs, Moskits!)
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
          for (const e of B.enemies) if (!e.dead && Math.hypot(e.x - m.x, e.z - m.z) < 22) damageUnit(e, m.dmg, false);
          if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.boom(m.x, Math.max(1, m.y), m.z, 1.35);
        } else {
          if (window.DGM_MIL && window.DGM_MIL.tr) window.DGM_MIL.tr.boom(m.x, Math.max(1, m.y), m.z, 0.95);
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

    // Step Ground & Air Battle Units (M1A2, T-90M, BTR-82A, Troopers, Su-35S, Su-57, F-14D!)
    const allUnits = B.allies.concat(B.enemies);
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
          u.x += Math.sin(u.h) * u.speed * dt; u.z += Math.cos(u.h) * u.speed * dt; u.y += u.vy * dt;
          u.roll += dt * 4.2;
          u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0.45, u.h, u.roll, "YXZ");
          if (Math.random() < dt * 28) emitSmoke(u.x, u.y, u.z, 0.8, 2.2, 0.6, 0.3);
          if (u.y <= groundH(u.x, u.z) + 1.5) damageUnit(u, 999, false);
          continue;
        }
        u.orbitAng += dt * (u.side === "ally" ? 0.36 : -0.34);
        const tx = B.zone.x + Math.cos(u.orbitAng) * u.orbitR;
        const tz = B.zone.z + Math.sin(u.orbitAng) * u.orbitR + 65;
        const ty = 58 + Math.sin(u.orbitAng * 2 + u.phase) * 14;
        const wantH = Math.atan2(tx - u.x, tz - u.z);
        const dh = wrapA(wantH - u.h);
        u.h += clamp(dh, -1.7 * dt, 1.7 * dt);
        u.roll = lerp(u.roll, clamp(-dh * 1.4, -0.78, 0.78), Math.min(1, dt * 5));
        u.x += Math.sin(u.h) * u.speed * dt; u.z += Math.cos(u.h) * u.speed * dt; u.y = lerp(u.y, ty, Math.min(1, dt * 1.4));
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.h, u.roll, "YXZ");
        if (Math.random() < dt * 14) spawnQ(0, u.x - Math.sin(u.h) * 8, u.y, u.z - Math.cos(u.h) * 8, 0, 0, 0, 1.1, 0.55, 0.92, 0.95, 1, 0, 0);
        if (u.fireCd <= 0) {
          const foe = nearestFoe(u);
          if (foe && Math.hypot(foe.x - u.x, foe.z - u.z) < 380) {
            fireShot(u, foe.x, (foe.y || 0) + 1.2, foe.z, true);
            u.fireCd = rnd(1.4, 2.5);
          } else u.fireCd = 0.8;
        }
        continue;
      }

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
        if (u.fireCd <= 0 && d < 175) {
          fireShot(u, foe.x, (foe.y || 0) + 1.1, foe.z, u.kind === "tank");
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
          const r = t.kind === "air" ? 6.5 : t.kind === "troop" ? 1.8 : 3.6;
          if (Math.hypot(t.x - s.x, (t.y + (t.kind === "air" ? 0 : 1.1)) - s.y, t.z - s.z) < r) {
            damageUnit(t, s.dmg, false); hit = true; break;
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

    window.__dgmBattleBlips = blips;

    // Auto-reinforce Dilly Army if allies drop low, and escalate waves when all enemies fall!
    const aliveA = B.allies.filter((u) => !u.dead).length;
    const aliveE = B.enemies.filter((u) => !u.dead).length + B.enemyNavy.filter((s) => !s.dead).length;
    if (aliveA <= 2 && aliveE > 0) spawnAlliedReinforcements(false);
    if (aliveE === 0) {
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
    reinforce: () => spawnAlliedReinforcements(true),
    callNavy: () => callDillyNavy(),
    sinkCarrierNow: () => triggerCarrierDamage(120),
    damageEnemy(idx = 0, dmg = 999) { const e = B.enemies[idx]; if (e) damageUnit(e, dmg, true); },
    navalBase: NAVAL_BASE,
    dillyNavy: DILLY_NAVY,
    get enemyNavy() { return B.enemyNavy; },
    get landingCraft() { return B.landingCraft; },
    get state() {
      return {
        active: B.active,
        wave: B.wave,
        zone: B.zone,
        copsDisabled: B.active && !!W.noHeat && cops.length === 0,
        kills: B.kills,
        allyKills: B.allyKills,
        alliesAlive: B.allies.filter((u) => !u.dead).length,
        enemiesAlive: B.enemies.filter((u) => !u.dead).length,
        enemyShipsAlive: B.enemyNavy.filter((s) => !s.dead).length,
        landingCraft: B.landingCraft.filter((l) => !l.dead).length,
        su35Alive: B.enemies.filter((e) => !e.dead && e.variant === "su35").length,
        su57Alive: B.enemies.filter((e) => !e.dead && e.variant === "su57").length,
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
  console.info("[dgm-battle] Enhanced Invasion Mode (No Cops, T-90M, BTR-82A, Landing Craft, Su-35/Su-57, Enemy Navy + Typhoon Sub, Sinking CVN-69 & Dilly's Naval Base) ready!");
}

if (window.DGM_CORE) initBattleMode();
else window.addEventListener("dgm-core-ready", initBattleMode, { once: true });
