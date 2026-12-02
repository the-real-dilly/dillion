// =====================================================================
// DILLY GONE MAD — Big Sandbox Setpieces & Vehicles
//  1. Offshore Aircraft Carrier (DNS Gherkin · PCV-69) with walkable/
//     landable flight deck, Island tower, rotating radar, catapult & wires
//  2. Steerable 3D Parachute & Skydiving + Base Jump Launch Pads
//  3. 3 New Drivable Vehicles:
//     - Brine Crusher Monster Truck (crushes traffic!)
//     - Pepino Cross Motocross Dirt Bike (banking, wheelies & jumps!)
//     - Pickle-Sub Mini-Submarine (surface + underwater diving & reefs!)
//  4. Unstoppable 8-Car GTA V Freight Train Loop (Brine Rail)
// =====================================================================

// realistic DNS Gherkin visuals (built around the unchanged deck collision below)
const SC_MOD = await import("./dgm-supercarrier.js" + new URL(import.meta.url).search).catch((e) => { console.warn("[dgm-setpieces] supercarrier module", e); return null; });

function initSetpieces() {
  const C = window.DGM_CORE;
  if (!C || window.__dgmSetpiecesReady) return;
  window.__dgmSetpiecesReady = true;

  const {
    THREE, scene, camera, EXP, keys, D, AVA, traffic, cops, camState, SEA, dillTop,
    groundH, solidAt, collideCircle, toast, showPrompt, addCash, addHeat, spawnQ, emitSmoke, emitSparks,
    dynGlow, knockTraffic, dizzyCop, sfxCrash, noiseHit, tone, avatarOnFoot, avatarPose, syncAvatar,
    toggleMenu, MX, G, merge, WMAP, WMAPCV, MAP_POIS, terrainRaw, clamp, lerp, wrapA
  } = C;

  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const deckMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.18 });
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.68 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.92, metalness: 0.05 });

  function makePad(col, r = 4.6) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.35, r, 32),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    g.add(ring);
    g.userData.ring = ring;
    return g;
  }

  // ===================================================================
  // 1. REALISTIC PICKLEWORTH-CLASS SUPERCARRIER (DNS GHERKIN · PCV-69)
  //    Anchored south of Pepino Beach at x = -260, z = 690, deckY = 14.2
  // ===================================================================
  const CARRIER = { x: -260, z: 690, len: 248, w: 56, deckY: 14.2, radar: null, radar2: null, awacs: null, flag: null, root: null, sunk: false, sinkT: 0 };
  {
    const cx = CARRIER.x, cz = CARRIER.z, dy = CARRIER.deckY;
    const carrierRoot = new THREE.Group();
    carrierRoot.position.set(cx, 0, cz);
    const carrierPivot = new THREE.Group();
    carrierPivot.position.set(-cx, 0, -cz);
    carrierRoot.add(carrierPivot);
    scene.add(carrierRoot);
    CARRIER.root = carrierRoot;
    let scOK = false;
    if (SC_MOD) {
      try {
        const sc = SC_MOD.buildSupercarrier(C, CARRIER, carrierPivot);
        Object.assign(CARRIER, { radar: sc.radar, radar2: sc.radar2, awacs: sc.awacs, flag: sc.flag, visual: sc });
        scOK = true;
      } catch (e) { console.warn("[dgm-setpieces] supercarrier build failed, using legacy model", e); }
    }
    if (!scOK) { // legacy box-model carrier (fallback)
    const parts = [], mParts = [];
    const pb = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0, t = parts) => t.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0, t = parts) => t.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r), col]);
    const ps = (x, y, z, rx, ry, rz, col, t = parts) => t.push([G.sph, MX(x, y, z, 0, 0, 0, rx, ry, rz), col]);

    // --- 1A. SCULPTED FLARED SUPERCARRIER HULL (Waterline crimson boot → flared haze-gray → angled deck sponsons!) ---
    // Lower waterline crimson anti-fouling hull + black boot-top stripe + bulbous underwater bow
    pb(cx - 4, 0.2, cz, 198, 3.6, 30, 0x8b1e1e);
    pb(cx - 4, 2.2, cz, 206, 1.1, 31.6, 0x1e242c); // black waterline boot-top stripe
    ps(cx + 102, -0.4, cz, 16, 2.6, 8.5, 0x8b1e1e); // bulbous bow at waterline
    // Multi-tier flared battleship haze-gray hull (widening cleanly toward hangar & flight deck!)
    pb(cx - 6, 4.8, cz, 214, 4.4, 34, 0x5d6774);
    pb(cx - 4, 8.8, cz, 224, 4.0, 39, 0x677280);
    pb(cx, 11.9, cz, 240, 2.5, 48, 0x4f5966);
    // Tapered flared bow slices (+X) giving authentic sharp destroyer/carrier bow rake!
    const bowSteps = [
      [105, 2.2, 18, 26, 3.5, 0x5d6774], [113, 5.2, 17, 30, 3.8, 0x677280],
      [119, 8.6, 16, 35, 3.8, 0x677280], [122, 11.7, 15, 43, 2.9, 0x4f5966]
    ];
    for (const [bx, by, bl, bw, bh, bc] of bowSteps) {
      parts.push([G.cone, MX(cx + bx, by, cz, 0, 0, -Math.PI / 2, bh, bl * 1.45, bw * 0.52), bc]);
    }
    // Bow hawsepipes & heavy dark naval anchors on port & starboard bow flare
    for (const s of [-1, 1]) {
      pb(cx + 96, 8.8, cz + s * 19.6, 3.4, 2.2, 0.7, 0x1f2937, 0, 0, 0, mParts);
      pb(cx + 96, 7.6, cz + s * 20.0, 1.4, 3.2, 0.9, 0x111827, 0, 0, 0, mParts);
      // Recessed dark hangar bay openings along starboard & port hull sides!
      for (const hx of [cx - 66, cx - 20, cx + 38]) {
        pb(hx, 8.2, cz + s * 19.6, 22, 5.2, 0.5, 0x151b23);
        pb(hx, 10.9, cz + s * 20.1, 23, 0.6, 1.1, 0x3b4452, 0, 0, 0, mParts);
      }
    }
    // Overhanging main flight deck slab + angled port-side (-Z) landing deck sponson!
    pb(cx, 13.55, cz, CARRIER.len, 1.3, 52, 0x242b35);
    pb(cx - 26, 13.55, cz - 26.5, 146, 1.3, 12.5, 0x202730, 0.085); // angled port overhang matching dark non-skid deck!
    pb(cx - 26, 14.22, cz - 32.1, 144, 0.08, 0.45, 0xfacc15, 0.085); // yellow angled deck perimeter curb
    // Steel diagonal sponson support struts under the overhanging flight deck!
    for (let sx = cx - 102; sx <= cx + 96; sx += 18) {
      for (const s of [-1, 1]) {
        pb(sx, 11.4, cz + s * 22.8, 1.1, 3.4, 4.8, 0x454f5c, 0, s * 0.52, 0, mParts);
      }
    }

    // --- 1B. 4 DECK-EDGE AIRCRAFT ELEVATORS, CATWALKS, LIFEBOATS & BRINELANX CIWS ---
    const elevs = [
      [cx + 68, cz + 27.6], [cx + 20, cz + 27.6], [cx - 82, cz + 27.6], [cx - 86, cz - 29.2]
    ];
    for (const [ex, ez] of elevs) {
      pb(ex, dy - 0.12, ez, 21, 0.9, 6.4, 0x2c343f, 0, 0, 0, mParts);
      pb(ex, dy + 0.06, ez, 21.4, 0.14, 0.45, 0xfacc15); // elevator safety curb
      for (const ox of [-9.5, 9.5]) pc(ex + ox, dy - 3.6, ez, 0.45, 7.2, 0x374151, 0, 0, 0, mParts);
    }
    // Catwalk galleries, safety nets & white inflatable life-raft canisters around deck edge!
    for (let lx = cx - 112; lx <= cx + 108; lx += 14) {
      for (const s of [-1, 1]) {
        pb(lx, dy - 1.15, cz + s * 26.8, 12, 0.5, 2.2, 0x4b5563, 0, 0, 0, mParts);
        pc(lx, dy - 0.45, cz + s * 27.4, 0.42, 1.5, 0xf1f5f9, 0, 0, Math.PI / 2); // white life-raft canister
      }
    }
    // 3 Brinelanx CIWS Point-Defense Turrets (white trash-can dome + dark Vulcorn rotary gun) & Sea Swallow launchers
    for (const [wx, wz] of [[cx + 114, cz + 23.5], [cx - 114, cz - 27.5], [cx - 114, cz + 24.5]]) {
      pb(wx, dy - 0.6, wz, 5.2, 1.4, 5.2, 0x475569, 0, 0, 0, mParts);
      pc(wx, dy + 1.0, wz, 0.95, 2.0, 0xe2e8f0);
      ps(wx, dy + 2.05, wz, 0.95, 0.95, 0.95, 0xf8fafc); // iconic white CIWS dome!
      pc(wx + 1.1, dy + 1.1, wz, 0.18, 2.2, 0x1f2937, 0, 0, Math.PI / 2, mParts);
    }
    // Stern Swim-Up Boat Dock & Walkable Boarding Ramp (climb right from the ocean onto DNS Gherkin!)
    pb(cx - 129, 0.0, cz + 14, 10.5, 1.1, 7.5, 0x475569, 0, 0, 0, mParts); // waterline floating boat landing
    pb(cx - 129, 0.6, cz + 14, 10.5, 0.14, 0.35, 0xfacc15);
    // Sloped steel gangway rising from waterline dock (x = cx - 126, y = 0.5) up to stern flight deck (x = cx - 102, y = 14.2)
    pb(cx - 115, 7.1, cz + 14, 28, 0.65, 4.6, 0x525d6b, 0, 0, 0.51, mParts);
    for (const rs of [-2.1, 2.1]) pb(cx - 115, 8.2, cz + 14 + rs, 28, 0.18, 0.18, 0xfacc15, 0, 0, 0.51, mParts);

    // --- 1C. MULTI-TIERED PICKLEWORTH ISLAND SUPERSTRUCTURE (Starboard z = cz + 22.8) ---
    const ix = cx - 32, iz = cz + 22.8;
    // Level 01–04 Armored Island Base + Sloped Radar-Stealth Sides
    pb(ix, dy + 5.2, iz, 34, 10.4, 9.6, 0x677280);
    pb(ix + 16, dy + 4.4, iz, 4.2, 8.8, 7.8, 0x5c6673);
    // Level 05 Flag Bridge + Level 06 Navigation Bridge with wrap-around reflective glass & cantilevered bridge wings
    pb(ix + 2, dy + 12.6, iz, 25, 4.6, 8.8, 0x707b8a);
    pb(ix + 3, dy + 13.0, iz - 4.48, 22, 1.75, 0.25, 0x1e4d6b); // Navigation bridge glass facing deck
    pb(ix + 14.58, dy + 13.0, iz, 0.25, 1.75, 7.2, 0x1e4d6b); // Forward bridge glass looking over bow!
    pb(ix + 2, dy + 11.4, iz - 5.2, 23, 0.55, 1.9, 0x4b5563, 0, 0, 0, mParts); // external bridge catwalk balcony
    // Level 08 Cantilevered Pri-Fly (Primary Flight Control glass greenhouse overhanging flight deck!)
    pb(ix - 3, dy + 17.0, iz - 0.8, 17, 4.2, 8.6, 0x768291);
    pb(ix - 3, dy + 17.4, iz - 5.18, 15.5, 2.0, 0.25, 0x266580); // Pri-Fly panoramic glass!
    pb(ix - 11.58, dy + 17.4, iz - 0.8, 0.25, 2.0, 7.4, 0x266580); // Aft Pri-Fly glass watching landing jets!
    // Exhaust funnel & forward mast house
    pb(ix - 11, dy + 21.8, iz + 0.4, 7.2, 5.8, 6.2, 0x47515e);
    pb(ix + 5, dy + 20.6, iz + 0.3, 6.8, 3.2, 5.4, 0x5d6775);
    // Twin Tall Pickleworth Lattice Radar Masts + Yardarms + 3 White SATCOM Radome Spheres + Whip Antennas!
    pc(ix + 5, dy + 29.5, iz + 0.3, 0.52, 17.5, 0x8a95a3, 0, 0, 0, mParts); // primary forward mast
    pb(ix + 5, dy + 31.5, iz + 0.3, 1.2, 0.48, 11.5, 0x9aa4b2, 0, 0, 0, mParts); // upper yardarm
    pb(ix + 5, dy + 26.2, iz + 0.3, 1.0, 0.42, 8.2, 0x9aa4b2, 0, 0, 0, mParts); // lower yardarm
    pc(ix - 11, dy + 28.5, iz + 0.4, 0.48, 11.5, 0x7c8796, 0, 0, 0, mParts); // aft SPS-49 radar mast
    // White Spherical SATCOM Radomes (iconic Pickleworth island detail!)
    ps(ix + 11.5, dy + 16.4, iz + 0.6, 1.75, 1.75, 1.75, 0xf8fafc);
    ps(ix - 14.5, dy + 16.2, iz + 1.2, 1.45, 1.45, 1.45, 0xf8fafc);
    ps(ix + 5, dy + 23.2, iz - 2.6, 1.15, 1.15, 1.15, 0xf8fafc);
    // Whip comms antennas along starboard island edge
    for (const ax of [ix - 14, ix - 4, ix + 8, ix + 14]) pc(ax, dy + 20.5, iz + 4.4, 0.08, 11.5, 0xcbd5e1, 0.14, 0, 0, mParts);

    // Dual Rotating Radars (Main SPS-48 phased/bar array + Aft SPS-49 open-lattice search dish!)
    const radar = new THREE.Group();
    radar.position.set(ix + 5, dy + 38.4, iz + 0.3);
    radar.add(new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.95, 0.55), metalMat));
    radar.add(new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.5, 1.1), deckMat));
    carrierPivot.add(radar);
    CARRIER.radar = radar;

    const radar2 = new THREE.Group();
    radar2.position.set(ix - 11, dy + 34.4, iz + 0.4);
    const latMat = new THREE.MeshStandardMaterial({ color: 0xb8c4d0, roughness: 0.42, metalness: 0.55 });
    for (const ry of [-1.25, 0, 1.25]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.24, 0.22), latMat); bar.position.y = ry; radar2.add(bar); }
    for (const rx of [-3.2, -1.6, 0, 1.6, 3.2]) { const rib = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.75, 0.24), latMat); rib.position.x = rx; radar2.add(rib); }
    carrierPivot.add(radar2);
    CARRIER.radar2 = radar2;

    // Fluttering Gherkin Navy Ensign Flag atop the mast gaff!
    const fcv = document.createElement("canvas"); fcv.width = 128; fcv.height = 80;
    const fcx = fcv.getContext("2d");
    fcx.fillStyle = "#1d4ed8"; fcx.fillRect(0, 0, 128, 80);
    fcx.fillStyle = "#facc15"; fcx.fillRect(0, 32, 128, 16);
    fcx.fillStyle = "#22c55e"; fcx.beginPath(); fcx.ellipse(64, 40, 26, 12, -0.25, 0, 7); fcx.fill();
    const flagMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 3.2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fcv), side: THREE.DoubleSide })
    );
    flagMesh.position.set(ix + 1.5, dy + 34.6, iz + 0.3);
    carrierPivot.add(flagMesh);
    CARRIER.flag = flagMesh;

    // --- 1D. SLEEK HINGED JET BLAST DEFLECTORS, 4 ARRESTING WIRES, OPTICAL MEATBALL & DECK CLUTTER ---
    for (const [jx, jz] of [[cx + 12, cz - 8], [cx + 22, cz + 6], [cx - 46, cz - 14]]) {
      pb(jx, dy + 0.62, jz, 2.8, 0.26, 6.8, 0x3b4450, 0, 0, 0.48, mParts);
      pb(jx + 0.12, dy + 0.72, jz, 0.14, 0.2, 6.4, 0xfacc15, 0, 0, 0.48); // high-vis chevron lip
      for (const sz of [-2.2, 0, 2.2]) pb(jx + 0.9, dy + 0.42, jz + sz, 1.5, 0.16, 0.22, 0x64748b, 0, 0, -0.58, mParts); // hydraulic struts
    }
    for (let w = 0; w < 4; w++) {
      pb(cx - 96 + w * 11, dy + 0.1, cz - 4, 0.24, 0.16, 36, 0xb4bcc8, 0, 0, 0, mParts);
    }
    // Port-side Optical IFLOLS "Meatball" Landing Lens System!
    pb(cx - 60, dy + 2.3, cz - 27.5, 2.6, 4.0, 1.0, 0x1e293b);
    pb(cx - 60, dy + 2.4, cz - 26.9, 2.2, 0.45, 0.35, 0x22c55e); // green horizontal datum bars
    pb(cx - 60, dy + 2.4, cz - 26.8, 0.55, 0.65, 0.4, 0xf97316); // glowing orange "meatball"

    // --- 1E. PARKED NAVAL AIR WING & DECK SUPPORT VEHICLES (Out of launch & landing lanes!) ---
    // Static E-2C Hawkeye AWACS parked aft-starboard (with rotating dorsal rotodome!)
    const ex0 = cx - 92, ez0 = cz + 17.2;
    pb(ex0, dy + 2.0, ez0, 13.5, 2.1, 2.2, 0xb8c1cc, 0.28);
    pb(ex0 + 0.6, dy + 2.4, ez0, 2.2, 0.26, 15.5, 0xa8b2be, 0.28); // straight AWACS wing
    pb(ex0 - 6.0, dy + 2.8, ez0, 1.6, 0.22, 6.2, 0x9aa4b2, 0.28); // 4-fin tailplane
    for (const tz of [-2.4, -0.8, 0.8, 2.4]) pb(ex0 - 6.0, dy + 3.6, ez0 + tz, 1.4, 1.8, 0.16, 0x475569, 0.28);
    const awacsDome = new THREE.Group();
    awacsDome.position.set(ex0 - 0.5, dy + 4.35, ez0);
    awacsDome.add(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.42, 20), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })));
    awacsDome.add(new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.48, 0.55), new THREE.MeshStandardMaterial({ color: 0x1e293b })));
    carrierPivot.add(awacsDome);
    CARRIER.awacs = awacsDome;
    // 2 Static Folded-Wing Naval Strike Jets parked neatly along the starboard forward apron!
    for (const [px, pz, pyaw] of [[cx + 52, cz + 18.8, -0.55], [cx + 76, cz + 18.5, -0.65]]) {
      pb(px, dy + 1.65, pz, 12.2, 1.35, 2.4, 0x6b7684, pyaw); // fuselage
      pb(px + 2.4, dy + 2.4, pz, 3.4, 0.75, 1.2, 0x1e3a5f, pyaw); // tinted cockpit
      pb(px - 0.8, dy + 1.7, pz, 3.4, 0.22, 8.6, 0x7c8795, pyaw); // inner wing
      for (const s of [-1, 1]) {
        pb(px - 0.8, dy + 3.1, pz + s * 4.4, 3.0, 2.8, 0.22, 0x64707e, pyaw, s * 0.18); // folded wingtips!
        pb(px - 5.2, dy + 2.8, pz + s * 1.15, 2.1, 2.4, 0.16, 0x334155, pyaw); // twin tailfins
      }
    }
    // 2 Yellow MD-3 Deck Tow Tractors + Red/White P-25 Crash Fire Engine + White Ordnance Carts
    for (const [tx, tz] of [[cx - 64, cz + 21.5], [cx + 30, cz + 21.2]]) {
      pb(tx, dy + 0.95, tz, 4.6, 1.4, 2.2, 0xfacc15);
      pb(tx - 0.8, dy + 1.6, tz, 1.8, 0.7, 1.8, 0x1f2937);
    }
    pb(cx + 4, dy + 1.5, cz + 21.4, 8.4, 2.6, 2.9, 0xdc2626); // P-25 Crash Fire Truck
    pb(cx + 4, dy + 1.65, cz + 21.4, 8.5, 0.55, 2.96, 0xf8fafc); // white rescue stripe
    pb(cx + 7.2, dy + 2.0, cz + 21.4, 2.4, 1.2, 2.7, 0x0f172a); // cab windshield
    pb(cx + 2.5, dy + 3.15, cz + 21.4, 1.6, 0.75, 1.2, 0xe2e8f0, 0, 0, 0, mParts); // roof foam cannon

    // --- 1F. ULTRA-CRISP 2048x512 WEATHERED FLIGHT DECK CANVAS TEXTURE ---
    const dcv = document.createElement("canvas");
    dcv.width = 2048; dcv.height = 512;
    const dx = dcv.getContext("2d");
    dx.fillStyle = "#181e26"; dx.fillRect(0, 0, 2048, 512);
    // Fine weathered non-skid asphalt grit + oil patches
    for (let i = 0; i < 6500; i++) {
      dx.fillStyle = i % 2 ? "rgba(255,255,255,0.032)" : "rgba(0,0,0,0.11)";
      dx.fillRect(Math.random() * 2048, Math.random() * 512, 12, 3);
    }
    // Dark heavy rubber tire touchdown skid marks across arresting-wire zone!
    for (let i = 0; i < 55; i++) {
      dx.fillStyle = "rgba(6,8,12,0.28)";
      dx.fillRect(140 + Math.random() * 620, 145 + Math.random() * 170, 90 + Math.random() * 140, 4 + Math.random() * 5);
    }
    // Red-and-white checkered deck-edge foul line & yellow safety perimeter!
    dx.strokeStyle = "#facc15"; dx.lineWidth = 6; dx.strokeRect(20, 20, 2008, 472);
    dx.strokeStyle = "#ef4444"; dx.lineWidth = 7; dx.setLineDash([28, 28]);
    dx.beginPath(); dx.moveTo(40, 430); dx.lineTo(1980, 430); dx.stroke();
    dx.strokeStyle = "#f8fafc"; dx.lineWidth = 5; dx.setLineDash([28, 28]);
    dx.beginPath(); dx.moveTo(68, 430); dx.lineTo(1980, 430); dx.stroke();
    // Main angled recovery landing strip + crisp white dashed centerline + bold edge lines
    dx.strokeStyle = "#f8fafc"; dx.lineWidth = 9; dx.setLineDash([52, 34]);
    dx.beginPath(); dx.moveTo(50, 232); dx.lineTo(1860, 210); dx.stroke();
    dx.strokeStyle = "rgba(248,250,252,0.9)"; dx.lineWidth = 6; dx.setLineDash([]);
    dx.beginPath(); dx.moveTo(50, 108); dx.lineTo(1560, 92); dx.moveTo(50, 356); dx.lineTo(1560, 336); dx.stroke();
    // 4 Arresting-wire white painted touchdown index bars
    dx.fillStyle = "rgba(255,255,255,0.65)";
    for (let w = 0; w < 4; w++) dx.fillRect(220 + w * 92, 118, 10, 224);
    // Twin bow + waist steam catapult shuttle tracks (dark recessed steel slot + yellow caution rails)
    for (const [cx0, cx1, cy0] of [[1120, 1995, 168], [1160, 1995, 294], [620, 1340, 118]]) {
      dx.strokeStyle = "#facc15"; dx.lineWidth = 10;
      dx.beginPath(); dx.moveTo(cx0, cy0); dx.lineTo(cx1, cy0); dx.stroke();
      dx.strokeStyle = "#334155"; dx.lineWidth = 5;
      dx.beginPath(); dx.moveTo(cx0, cy0); dx.lineTo(cx1, cy0); dx.stroke();
    }
    // Giant bold bow hull number "69" with drop shadow + "DNS GHERKIN · PCV-69"
    dx.fillStyle = "#0b0f14"; dx.font = "900 156px 'Barlow Condensed', Impact, sans-serif"; dx.textAlign = "center"; dx.textBaseline = "middle";
    dx.fillText("69", 1848, 232);
    dx.fillStyle = "#f8fafc"; dx.fillText("69", 1842, 226);
    dx.fillStyle = "rgba(250,204,21,0.94)"; dx.font = "800 38px 'Barlow Condensed', sans-serif";
    dx.fillText("DNS GHERKIN · PCV-69", 960, 56);
    const dTex = new THREE.CanvasTexture(dcv);
    dTex.colorSpace = THREE.SRGBColorSpace; dTex.anisotropy = 8;
    const deckPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(CARRIER.len, 52),
      new THREE.MeshStandardMaterial({ map: dTex, roughness: 0.94, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    deckPlane.rotation.x = -Math.PI / 2;
    deckPlane.position.set(cx, dy + 0.04, cz);
    deckPlane.receiveShadow = true;
    carrierPivot.add(deckPlane);

    // Island illuminated "69" billboards (both flight-deck side & sea side + bow hull numbers!)
    const icv = document.createElement("canvas"); icv.width = 256; icv.height = 256;
    const icx = icv.getContext("2d"); icx.fillStyle = "#1e293b"; icx.fillRect(0, 0, 256, 256);
    icx.strokeStyle = "#facc15"; icx.lineWidth = 10; icx.strokeRect(8, 8, 240, 240);
    icx.fillStyle = "#ffffff"; icx.font = "900 164px Impact, sans-serif"; icx.textAlign = "center"; icx.textBaseline = "middle";
    icx.fillText("69", 128, 136);
    const iTex = new THREE.CanvasTexture(icv); iTex.colorSpace = THREE.SRGBColorSpace;
    const iMat = new THREE.MeshBasicMaterial({ map: iTex });
    for (const [sx, sy, sz, ry, sc] of [
      [ix - 8, dy + 8.6, iz - 4.9, Math.PI, 6.4],
      [ix - 8, dy + 8.6, iz + 4.9, 0, 6.4],
      [cx + 82, 8.6, cz - 19.8, Math.PI, 5.4],
      [cx + 82, 8.6, cz + 19.8, 0, 5.4]
    ]) {
      const iSign = new THREE.Mesh(new THREE.PlaneGeometry(sc, sc), iMat);
      iSign.position.set(sx, sy, sz); iSign.rotation.y = ry;
      carrierPivot.add(iSign);
    }

    const m1 = new THREE.Mesh(merge(parts), deckMat); m1.castShadow = true; m1.receiveShadow = true; m1.matrixAutoUpdate = false; m1.updateMatrix(); carrierPivot.add(m1);
    const m2 = new THREE.Mesh(merge(mParts), metalMat); m2.castShadow = true; m2.receiveShadow = true; m2.matrixAutoUpdate = false; m2.updateMatrix(); carrierPivot.add(m2);
    } // end legacy carrier
  }

  // ===================================================================
  // 2. UNSTOPPABLE 8-CAR GTA V FREIGHT TRAIN LOOP (BRINE RAIL)
  // ===================================================================
  const TRAIN_WPS = [
    [740, 312], [1640, 312], [1640, -560], [1775, -620],
    [1775, -1080], [1620, -1580], [765, -1580], [765, -1080], [740, -560]
  ];
  const RAIL = [];
  let RAIL_LEN = 0;
  {
    // Sample smooth closed rail spline at ~14m spacing
    const n = TRAIN_WPS.length;
    for (let i = 0; i < n; i++) {
      const a = TRAIN_WPS[i], b = TRAIN_WPS[(i + 1) % n];
      const segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(2, Math.round(segL / 14));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t);
        const y = Math.max(0.25, terrainRaw(x, z));
        if (RAIL.length) RAIL_LEN += Math.hypot(x - RAIL[RAIL.length - 1].x, z - RAIL[RAIL.length - 1].z);
        RAIL.push({ x, y, z, s: RAIL_LEN });
      }
    }
    RAIL_LEN += Math.hypot(RAIL[0].x - RAIL[RAIL.length - 1].x, RAIL[0].z - RAIL[RAIL.length - 1].z);
    // Smooth rail elevations so the train glides cleanly without terrain bumps
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < RAIL.length; i++) {
        const p = RAIL[(i - 1 + RAIL.length) % RAIL.length], c = RAIL[i], nx = RAIL[(i + 1) % RAIL.length];
        c.y = (p.y + c.y * 2 + nx.y) / 4;
      }
    }
    // Build merged steel rail track + wooden crossties!
    const tieParts = [], steelParts = [];
    for (let i = 0; i < RAIL.length; i++) {
      const a = RAIL[i], b = RAIL[(i + 1) % RAIL.length];
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
      const yaw = Math.atan2(dx, dz), nx = -dz / L, nz = dx / L;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2;
      for (const s of [-0.95, 0.95]) steelParts.push([G.box, MX(mx + nx * s, my + 0.18, mz + nz * s, 0, yaw, 0, 0.14, 0.18, L + 0.2), 0x8b949e]);
      for (let t = 0.2; t < 0.95; t += 0.35) {
        const tx = lerp(a.x, b.x, t), ty = lerp(a.y, b.y, t), tz = lerp(a.z, b.z, t);
        tieParts.push([G.box, MX(tx, ty + 0.06, tz, 0, yaw, 0, 2.8, 0.14, 0.38), 0x5c422c]);
      }
    }
    const mt = new THREE.Mesh(merge(tieParts), deckMat); mt.receiveShadow = true; mt.matrixAutoUpdate = false; mt.updateMatrix(); scene.add(mt);
    const ms = new THREE.Mesh(merge(steelParts), metalMat); ms.receiveShadow = true; ms.matrixAutoUpdate = false; ms.updateMatrix(); scene.add(ms);
  }
  window.__dgmNearRail = function (x, z, pad = 18) {
    if (x < 715 || x > 1800 || z < -1605 || z > 335) return false;
    const p2 = pad * pad;
    for (let i = 0; i < TRAIN_WPS.length; i++) {
      const a = TRAIN_WPS[i], b = TRAIN_WPS[(i + 1) % TRAIN_WPS.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1);
      const px = a[0] + dx * t - x, pz = a[1] + dz * t - z;
      if (px * px + pz * pz < p2) return true;
    }
    return false;
  };
  function sampleRail(dist) {
    let s = ((dist % RAIL_LEN) + RAIL_LEN) % RAIL_LEN;
    let lo = 0, hi = RAIL.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (RAIL[mid].s <= s) lo = mid; else hi = mid - 1; }
    const a = RAIL[lo], b = RAIL[(lo + 1) % RAIL.length];
    const segL = (lo === RAIL.length - 1 ? RAIL_LEN : b.s) - a.s || 1;
    const u = clamp((s - a.s) / segL, 0, 1);
    const x = lerp(a.x, b.x, u), y = lerp(a.y, b.y, u), z = lerp(a.z, b.z, u);
    return { x, y, z, h: Math.atan2(b.x - a.x, b.z - a.z) };
  }
  // Build 8 articulated freight train cars (GP40 Loco + Flatbeds + Container Cars + Tankers)
  function buildTrainCar(kind, idx) {
    const p = [];
    const pb = (x, y, z, w, h, d, col) => p.push([G.box, MX(x, y, z, 0, 0, 0, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, rz = 0) => p.push([G.cyl, MX(x, y, z, rx, 0, rz, r, h, r), col]);
    // Steel bogies & wheels
    pb(0, 0.95, 0, 3.3, 0.45, 16.4, 0x26292e);
    for (const bz of [-5.8, 5.8]) for (const wz of [-1.2, 1.2]) for (const wx of [-1.1, 1.1]) {
      pc(wx, 0.55, bz + wz, 0.46, 0.25, 0x1c1e22, 0, Math.PI / 2);
    }
    if (kind === "loco") {
      pb(0, 2.7, -1.2, 3.1, 3.1, 13.6, 0xeab308); // yellow GP40 diesel hood
      pb(0, 2.8, -1.2, 3.18, 0.65, 13.7, 0x111827); // black racing stripe
      pb(0, 3.55, 4.4, 3.3, 2.5, 3.8, 0xeab308); // high cab
      pb(0, 3.9, 6.34, 2.7, 1.1, 0.14, 0x132a3e); // front windshield
      pb(0, 3.9, 4.4, 3.36, 1.0, 2.4, 0x132a3e); // side cab windows
      pb(-0.75, 2.8, 8.22, 0.42, 0.42, 0.14, 0xfef9c3); // twin glowing front headlights
      pb(0.75, 2.8, 8.22, 0.42, 0.42, 0.14, 0xfef9c3);
      pb(0, 4.95, 4.4, 0.55, 0.35, 0.55, 0xf97316); // roof amber beacon
      pb(0, 1.8, 7.6, 3.2, 1.2, 1.6, 0x1e293b); // cowcatcher plow
      pb(0, 4.45, -2.5, 1.6, 0.55, 4.2, 0x374151); // roof radiator fan bank
      pc(0, 4.75, 1.5, 0.26, 0.9, 0x1f2937); // exhaust stack
    } else if (kind === "flat") {
      pb(0, 1.35, 0, 3.4, 0.4, 16.8, 0x6b4f35); // wooden rideable flatbed deck!
      pb(0, 1.58, -7.8, 3.4, 0.45, 0.4, 0x374151);
      pb(0, 1.58, 7.8, 3.4, 0.45, 0.4, 0x374151);
    } else if (kind === "tank") {
      pc(0, 2.75, 0, 1.48, 14.8, 0xd4d8de, Math.PI / 2);
      pc(0, 2.75, 0, 1.52, 2.4, 0xd97706, Math.PI / 2);
      pb(0, 4.3, 0, 1.4, 0.45, 1.6, 0x374151);
    } else {
      const cols = [0xc0392b, 0x2563eb, 0x16a34a, 0xd97706, 0x7c3aed];
      pb(0, 2.45, 0, 2.95, 2.55, 14.2, cols[idx % cols.length]);
      pb(0, 5.05, 0, 2.95, 2.55, 14.2, cols[(idx + 2) % cols.length]); // double-stack container!
    }
    // Steel front/rear knuckle couplers linking the 8-car consist
    pb(0, 0.92, 8.75, 0.48, 0.36, 1.3, 0x1f2937);
    pb(0, 0.92, -8.75, 0.48, 0.36, 1.3, 0x1f2937);
    const m = new THREE.Mesh(merge(p), deckMat);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    return { kind, mesh: m, x: 0, y: 0, z: 0, h: 0 };
  }
  const TRAIN = {
    s: 120, speed: 25, hornCd: 0,
    cars: ["loco", "flat", "cont", "tank", "flat", "cont", "tank", "cont"].map((k, i) => buildTrainCar(k, i))
  };
  window.__dgmTrainBlips = TRAIN.cars;

  // Build Port of Brine Rail Depot (x = 920, z = 304) + 2 Flashing Railroad Level Crossings!
  const CROSSINGS = [
    { x: 1000, z: 312 },
    { x: 1300, z: 312 }
  ];
  {
    const dp = [], mp2 = [];
    const pb = (x, y, z, w, h, d, col, t = dp) => t.push([G.box, MX(x, y, z, 0, 0, 0, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, rz = 0, t = mp2) => t.push([G.cyl, MX(x, y, z, rx, 0, rz, r, h, r), col]);
    const dx = 850, dz = 319.5;
    // Raised concrete depot boarding platform + yellow tactile safety edge facing track + canopy + benches
    pb(dx, 0.65, dz, 42, 1.3, 6.4, 0x9ca3af);
    pb(dx, 1.32, dz - 2.95, 42, 0.08, 0.55, 0xfacc15); // safety strip facing track at z=312
    pb(dx, 5.2, dz + 0.3, 38, 0.35, 6.2, 0x334155); // gabled steel shelter canopy
    pb(dx, 5.45, dz + 0.3, 38.4, 0.22, 6.6, 0xd97706); // amber depot roof trim
    for (let px = dx - 16; px <= dx + 16; px += 8) pc(px, 3.2, dz + 0.3, 0.22, 4.0, 0x475569);
    for (const bx of [dx - 11, dx, dx + 11]) {
      pb(bx, 1.75, dz + 1.5, 3.2, 0.16, 0.75, 0x7c4a1d);
      pb(bx, 2.25, dz + 1.85, 3.2, 0.5, 0.12, 0x7c4a1d);
    }
    // Brick ticket booth
    pb(dx - 16, 2.65, dz + 1.4, 5.4, 2.7, 3.0, 0x8f3d2e);
    pb(dx - 16, 2.8, dz - 0.14, 3.2, 1.2, 0.12, 0x1e3a5f);
    // Crisp "BRINE RAIL DEPOT" illuminated station fascia sign
    const scv = document.createElement("canvas"); scv.width = 512; scv.height = 96;
    const scx = scv.getContext("2d");
    scx.fillStyle = "#111827"; scx.fillRect(0, 0, 512, 96);
    scx.strokeStyle = "#facc15"; scx.lineWidth = 6; scx.strokeRect(4, 4, 504, 88);
    scx.fillStyle = "#facc15"; scx.font = "900 44px 'Barlow Condensed', Impact, sans-serif";
    scx.textAlign = "center"; scx.textBaseline = "middle";
    scx.fillText("BRINE RAIL DEPOT", 256, 50);
    const sTex = new THREE.CanvasTexture(scv); sTex.colorSpace = THREE.SRGBColorSpace;
    const sMat = new THREE.MeshBasicMaterial({ map: sTex });
    for (const side of [-1, 1]) {
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), sMat);
      sm.position.set(dx, 5.3, dz + 0.3 + side * 3.35);
      if (side < 0) sm.rotation.y = Math.PI;
      scene.add(sm);
    }
    // Railroad level crossings with white X crossbucks & twin red signal housings!
    for (const cr of CROSSINGS) {
      for (const [ox, oz] of [[-7.2, -4.6], [7.2, 4.6]]) {
        const px = cr.x + ox, pz = cr.z + oz;
        pc(px, 2.5, pz, 0.12, 5.0, 0xd1d5db);
        dp.push([G.box, MX(px, 4.1, pz, 0, 0, 0.65, 1.9, 0.26, 0.12), 0xf8fafc]);
        dp.push([G.box, MX(px, 4.1, pz, 0, 0, -0.65, 1.9, 0.26, 0.12), 0xf8fafc]);
        pb(px, 3.1, pz, 1.45, 0.42, 0.24, 0x111827);
      }
    }
    const dm = new THREE.Mesh(merge(dp), deckMat); dm.castShadow = true; dm.receiveShadow = true; dm.matrixAutoUpdate = false; dm.updateMatrix(); scene.add(dm);
    const mm2 = new THREE.Mesh(merge(mp2), metalMat); mm2.castShadow = true; mm2.receiveShadow = true; mm2.matrixAutoUpdate = false; mm2.updateMatrix(); scene.add(mm2);
  }

  // Loud 3-chime Nathan K3LA Diesel Locomotive Air Horn!
  function playTrainHorn() {
    if (TRAIN.hornCd > 0) return;
    TRAIN.hornCd = 1.15;
    if (C.AU && C.AU.ctx) {
      const t = C.AU.ctx.currentTime;
      for (const f of [185, 233.1, 277.2, 370]) tone(f, t, 1.05, 0.16, "sawtooth", C.AU.sfx);
    }
    camState.shake += 0.18;
    const loco = TRAIN.cars[0];
    toast("🚂 HONK HONK!! BRINE RAIL EXPRESS COMING THROUGH!", "gold");
    for (const car of traffic) {
      if (!car.off && Math.hypot(car.x - loco.x, car.z - loco.z) < 55) car.v = Math.max(car.v || 0, 12);
    }
  }
  window.addEventListener("keydown", (e) => {
    if (C.mode !== "game" || EXP.veh !== trainVeh) return;
    const k = e.key.toLowerCase();
    if (k === "h" || k === " ") { e.preventDefault(); playTrainHorn(); }
  });

  // Register the GP40 Freight Train as a drivable vehicle in EXP.vehs ("train")!
  const initLocoPt = sampleRail(TRAIN.s);
  const trainVeh = {
    id: "train", setpiece: true, name: "BRINE RAIL FREIGHT TRAIN", icon: "🚂",
    x: initLocoPt.x, y: initLocoPt.y, z: initLocoPt.z, h: initLocoPt.h,
    vx: 0, vy: 0, vz: 0, speed: TRAIN.speed, mesh: TRAIN.cars[0].mesh, pad: null,
    home: { x: initLocoPt.x, y: initLocoPt.y, z: initLocoPt.z, h: initLocoPt.h }
  };
  EXP.vehs.train = trainVeh;

  function updateTrain(dt) {
    if (TRAIN.hornCd > 0) TRAIN.hornCd = Math.max(0, TRAIN.hornCd - dt);
    const driving = C.mode === "game" && EXP.veh === trainVeh;
    if (driving) {
      const thr = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
      if (thr > 0) TRAIN.speed = clamp(TRAIN.speed + (keys.shift ? 22 : 14) * dt, -22, 49);
      else if (thr < 0) {
        if (TRAIN.speed > 4 && Math.random() < dt * 24) emitSparks(TRAIN.cars[0].x, TRAIN.cars[0].y + 0.5, TRAIN.cars[0].z, 4);
        TRAIN.speed = clamp(TRAIN.speed - 24 * dt, -22, 49);
      } else {
        TRAIN.speed = lerp(TRAIN.speed, TRAIN.speed * 0.995, Math.min(1, dt * 2));
      }
      if (keys.h || keys[" "]) playTrainHorn();
    } else {
      // Smoothly resume 55 MPH GTA V autopilot cruise whenever not driving the locomotive
      TRAIN.speed = lerp(TRAIN.speed, 25, Math.min(1, dt * 0.85));
    }

    TRAIN.s = (TRAIN.s + TRAIN.speed * dt + RAIL_LEN) % RAIL_LEN;
    for (let i = 0; i < TRAIN.cars.length; i++) {
      const c = TRAIN.cars[i];
      const pt = sampleRail(TRAIN.s - i * 18.2);
      c.x = pt.x; c.y = pt.y; c.z = pt.z; c.h = pt.h;
      c.mesh.position.set(pt.x, pt.y, pt.z);
      c.mesh.rotation.set(0, pt.h, 0, "YXZ");
    }
    const loco = TRAIN.cars[0], tail = TRAIN.cars[TRAIN.cars.length - 1];
    trainVeh.x = loco.x; trainVeh.y = loco.y; trainVeh.z = loco.z; trainVeh.h = loco.h; trainVeh.speed = TRAIN.speed;

    // Glowing twin locomotive headlights, diesel exhaust plume & red end-of-train caboose beacon!
    const fx = Math.sin(loco.h), fz = Math.cos(loco.h);
    const tfx = Math.sin(tail.h), tfz = Math.cos(tail.h);
    dynGlow.add(loco.x + fx * 8.4, loco.y + 2.8, loco.z + fz * 8.4, 1.0, 0.95, 0.75, 7.2, 0.95);
    if (Math.floor(C.gameTime * 3) % 2) dynGlow.add(tail.x - tfx * 8.4, tail.y + 2.4, tail.z - tfz * 8.4, 1.0, 0.14, 0.12, 4.2, 0.92);
    if (Math.random() < dt * (8 + Math.abs(TRAIN.speed) * 0.65)) {
      emitSmoke(loco.x + fx * 1.5, loco.y + 5.2, loco.z + fz * 1.5, 0.48, 2.0, 0.45, 0.28);
    }

    // Alternating flashing red railroad crossing lights when train approaches!
    const flash = Math.floor(C.gameTime * 5) % 2;
    for (const cr of CROSSINGS) {
      if (Math.hypot(loco.x - cr.x, loco.z - cr.z) < 165 || Math.hypot(tail.x - cr.x, tail.z - cr.z) < 120) {
        const lx = flash ? -0.45 : 0.45;
        dynGlow.add(cr.x - 7.2 + lx, 3.1, cr.z - 4.6, 1.0, 0.12, 0.1, 3.8, 0.95);
        dynGlow.add(cr.x + 7.2 - lx, 3.1, cr.z + 4.6, 1.0, 0.12, 0.1, 3.8, 0.95);
      }
    }

    // Unstoppable GTA V train smashes any traffic/cop car out of its path!
    if (Math.abs(TRAIN.speed) > 3) {
      const dir = TRAIN.speed >= 0 ? 1 : -1;
      for (const car of traffic.concat(cops)) {
        if (car.off) continue;
        if (Math.hypot(car.x - loco.x, car.z - loco.z) < 7.8 && Math.abs((car.y || 0) - loco.y) < 3.5) {
          if (car.cop) dizzyCop(car, 3.0, 2.0); else knockTraffic(car, 16);
          car.vx = (car.vx || 0) + fx * dir * 26 + rnd(-8, 8);
          car.vz = (car.vz || 0) + fz * dir * 26 + rnd(-8, 8);
          emitSparks(car.x, (car.y || 0) + 1.2, car.z, 16);
          if (driving) {
            sfxCrash(14); camState.shake += 0.35;
            addCash(75, "TRAIN SMASH");
            addHeat(3);
          }
        }
      }
    }

    // Drive camera & HUD prompt when piloting the GP40 locomotive!
    if (driving) {
      D.x = loco.x; D.y = loco.y + 3.2; D.z = loco.z; D.h = loco.h;
      const rx = fz, rz = -fx;
      C.camOverride = [
        loco.x - fx * 16.5 + rx * 5.6, loco.y + 7.6, loco.z - fz * 16.5 + rz * 5.6,
        loco.x + fx * 18, loco.y + 2.8, loco.z + fz * 18, 58
      ];
      const mph = Math.round(Math.abs(TRAIN.speed) * 2.237);
      const gearTag = TRAIN.speed < -0.5 ? "REV" : TRAIN.speed > 42 ? "RUNAWAY!" : "FWD";
      showPrompt(`🚂 BRINE RAIL GP40 · ${mph} MPH (${gearTag}) · [W] Throttle · [S] Brake/Rev · [H/Space] Air Horn · [E] Exit`);
    }

    // Carry Dilly smoothly when standing on a moving flatbed car!
    if (D.onFoot && !EXP.veh && !SKY.active) {
      for (const c of TRAIN.cars) {
        if (c.kind !== "flat") continue;
        const dx = D.x - c.x, dz = D.z - c.z;
        if (Math.hypot(dx, dz) < 8.5 && Math.abs(D.y - (c.y + 1.6)) < 1.2) {
          D.x += Math.sin(c.h) * TRAIN.speed * dt;
          D.z += Math.cos(c.h) * TRAIN.speed * dt;
          break;
        }
      }
    }
  }

  // ===================================================================
  // 3. DECK HEIGHT HOOK (Carrier Flight Deck + Train Flatbeds + Dill Tower Roof)
  // ===================================================================
  window.__dgmDeckH = function (x, z, y) {
    // DNS Gherkin PCV-69 Flight Deck (y = 14.2) + port angled deck overhang (disabled if sunk!)
    const afloat = !CARRIER.sunk && (!CARRIER.root || CARRIER.root.position.y > -2.5);
    if (afloat) {
      const inMainDeck = x >= CARRIER.x - 125 && x <= CARRIER.x + 125 && z >= CARRIER.z - 33 && z <= CARRIER.z + 27.5;
      if (inMainDeck && (y == null || y >= 9.0)) return CARRIER.deckY + (CARRIER.root ? CARRIER.root.position.y : 0);
      // Walkable Stern Swim-Up Boat Dock & Boarding Ramp (x = cx - 134 to cx - 101, z = cz + 10..18)
      if (x >= CARRIER.x - 134.5 && x <= CARRIER.x - 101 && Math.abs(z - (CARRIER.z + 14)) <= 4.2) {
        if (x <= CARRIER.x - 125.5) return 0.65;
        const t = clamp((x - (CARRIER.x - 125.5)) / 24.5, 0, 1);
        return lerp(0.65, CARRIER.deckY, t);
      }
    }
    // Dill Tower Base Jump Roof Pad
    if (dillTop && Math.abs(x - dillTop[0]) < 11 && Math.abs(z - dillTop[2]) < 11) {
      if (y == null || y >= dillTop[1] - 5) return dillTop[1];
    }
    // Moving Freight Train Flatbed Cars (y = c.y + 1.6)
    for (const c of TRAIN.cars) {
      if (c.kind !== "flat") continue;
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < 72) {
        const cs = Math.cos(c.h), sn = Math.sin(c.h);
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (Math.abs(lx) < 2.2 && Math.abs(lz) < 8.5 && (y == null || y >= c.y + 0.6)) return c.y + 1.6;
      }
    }
    return null;
  };

  // ===================================================================
  // 4. STEERABLE 3D PARACHUTE, SKYDIVING & BASE JUMP LAUNCH PADS
  // ===================================================================
  const SKY = { active: false, chute: false, startY: 0, h: 0, roll: 0, pitch: 0, vx: 0, vy: 0, vz: 0, mesh: null };
  {
    // Detailed 7-cell curved ram-air parachute canopy + 8 white suspension lines + backpack harness!
    const g = new THREE.Group();
    const parts = [];
    const cellCols = [0x22c55e, 0xfacc15, 0x38bdf8, 0x22c55e, 0x38bdf8, 0xfacc15, 0x22c55e];
    for (let i = 0; i < 7; i++) {
      const u = (i - 3) / 3; // -1..1
      const cx = u * 2.9, cy = 4.25 - u * u * 0.65, tilt = -u * 0.34;
      parts.push([G.box, MX(cx, cy, 0, 0, 0, tilt, 1.02, 0.42, 2.35), cellCols[i]]);
    }
    // White angled suspension risers from canopy corners down to Dilly's backpack
    for (const [cx, cz] of [[-2.6, 0.85], [-2.6, -0.85], [-1.1, 0.85], [-1.1, -0.85], [1.1, 0.85], [1.1, -0.85], [2.6, 0.85], [2.6, -0.85]]) {
      const tx = cx * 0.14, ty = 0.55, tz = cz * 0.14;
      const topY = 4.1 - (cx / 3) ** 2 * 0.5;
      const dx = cx - tx, dy = topY - ty, dz = cz - tz, L = Math.hypot(dx, dy, dz);
      const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), V3(dx / L, dy / L, dz / L));
      const m = new THREE.Matrix4().compose(V3((cx + tx) / 2, (topY + ty) / 2, (cz + tz) / 2), q, V3(0.035, L, 0.035));
      parts.push([G.cyl, m, 0xf8fafc]);
    }
    // Tactical black parachute backpack container
    parts.push([G.box, MX(0, 0.35, -0.26, 0, 0, 0, 0.42, 0.62, 0.24), 0x1e293b]);
    const canopy = new THREE.Mesh(merge(parts), deckMat);
    canopy.castShadow = true;
    g.add(canopy);
    g.visible = false;
    scene.add(g);
    SKY.mesh = g;
  }
  // Base Jump Launch Pads (Dill Tower Roof + Pepino Peak Observatory Overlook)
  const BASE_PADS = [];
  if (dillTop) BASE_PADS.push({ name: "DILL TOWER ROOF", x: dillTop[0] + 6, y: dillTop[1], z: dillTop[2] + 6, h: 0 });
  BASE_PADS.push({ name: "PEPINO OBSERVATORY", x: -260, y: terrainRaw(-260, -1434) + 0.6, z: -1434, h: 0 });
  for (const bp of BASE_PADS) {
    const pad = makePad(0x38bdf8, 3.2);
    pad.position.set(bp.x, bp.y + 0.05, bp.z);
    scene.add(pad);
    bp.pad = pad;
  }

  function startSkydive(startY, heading) {
    if (startY != null && startY > D.y) D.y = startY;
    SKY.active = true;
    SKY.chute = false;
    SKY.startY = startY || D.y;
    SKY.h = heading != null ? heading : D.h;
    SKY.vx = Math.sin(SKY.h) * 8;
    SKY.vz = Math.cos(SKY.h) * 8;
    SKY.vy = -4;
    SKY.roll = 0; SKY.pitch = 0;
    D.air = true;
    if (AVA && AVA.root) AVA.root.visible = true;
    toast("🪂 SKYDIVING! PRESS [SPACE] TO DEPLOY PARACHUTE", "gold");
  }
  function deployChute() {
    if (!SKY.active || SKY.chute) return;
    SKY.chute = true;
    SKY.vy = Math.max(SKY.vy, -5.5);
    SKY.mesh.visible = true;
    SKY.mesh.scale.set(0.2, 0.2, 0.2);
    if (C.AU && C.AU.ctx) noiseHit(C.AU.ctx.currentTime, 0.28, 0.45, "lowpass", 650, C.AU.sfx);
    toast("🪂 PARACHUTE DEPLOYED! [W/S] DIVE/FLARE · [A/D] STEER", "gold");
  }
  function endSkydive(landedY) {
    const drop = SKY.startY - landedY;
    const hadChute = SKY.chute;
    SKY.active = false; SKY.chute = false;
    SKY.mesh.visible = false;
    C.camOverride = null;
    D.y = landedY; D.vy = 0; D.air = false;
    if (AVA && AVA.root) AVA.root.rotation.set(0, D.h, 0);
    if (drop > 38 && hadChute) {
      addCash(150, "BASE JUMP LANDING");
      toast("🪂 CLEAN PARACHUTE LANDING! +$150", "gold");
    }
  }
  window.__dgmStartSkydive = startSkydive;
  window.__dgmSkydiveActive = () => SKY.active;
  window.addEventListener("keydown", (e) => {
    if (C.mode !== "game" || !SKY.active) return;
    if (e.key === " " && !SKY.chute) { e.preventDefault(); e.stopImmediatePropagation(); deployChute(); }
  }, true);

  function updateSkydive(dt) {
    if (C.mode !== "game") return;
    // Auto-start skydiving if Dilly walks/jumps off a skyscraper or cliff (>12m AGL)
    if (!SKY.active && D.onFoot && !EXP.veh && !EXP.interior) {
      const gh = groundH(D.x, D.z, D.y - 1);
      if (D.y - gh > 12.5 && D.vy < -3) startSkydive(D.y, D.h);
      return;
    }
    if (!SKY.active) return;
    if (!D.onFoot || EXP.veh || EXP.interior) { endSkydive(D.y); return; }

    const fwd = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
    const turn = (keys.a || keys.arrowleft ? 1 : 0) - (keys.d || keys.arrowright ? 1 : 0);
    SKY.h += turn * dt * (SKY.chute ? 1.65 : 2.2);
    D.h = SKY.h;
    const fx = Math.sin(SKY.h), fz = Math.cos(SKY.h);
    if (SKY.chute) {
      const tgtSpd = fwd > 0 ? 18.5 : fwd < 0 ? 5.5 : 11.5;
      const tgtSink = fwd > 0 ? -7.8 : fwd < 0 ? -2.9 : -4.8;
      SKY.vx = lerp(SKY.vx, fx * tgtSpd, Math.min(1, dt * 3.5));
      SKY.vz = lerp(SKY.vz, fz * tgtSpd, Math.min(1, dt * 3.5));
      SKY.vy = lerp(SKY.vy, tgtSink, Math.min(1, dt * 4.5));
      SKY.roll = lerp(SKY.roll, -turn * 0.34, Math.min(1, dt * 5));
      SKY.pitch = lerp(SKY.pitch, fwd * 0.16, Math.min(1, dt * 5));
      SKY.mesh.visible = true;
      SKY.mesh.scale.lerp(V3(1, 1, 1), Math.min(1, dt * 10));
      SKY.mesh.position.set(D.x, D.y + 0.95, D.z);
      SKY.mesh.rotation.set(SKY.pitch, SKY.h, SKY.roll, "YXZ");
    } else {
      const tgtSpd = fwd > 0 ? 24 : fwd < 0 ? 6 : 14;
      SKY.vx = lerp(SKY.vx, fx * tgtSpd, Math.min(1, dt * 2.4));
      SKY.vz = lerp(SKY.vz, fz * tgtSpd, Math.min(1, dt * 2.4));
      SKY.vy = lerp(SKY.vy, fwd > 0 ? -36 : -26, Math.min(1, dt * 1.6));
      SKY.roll = lerp(SKY.roll, -turn * 0.45, Math.min(1, dt * 5));
      SKY.mesh.visible = false;
      if (Math.random() < 0.45) spawnQ(0, D.x + rnd(-1, 1), D.y - 1.5, D.z + rnd(-1, 1), 0, 6, 0, 0.35, 0.35, 0.92, 0.95, 1, 0, 0);
    }
    D.x += SKY.vx * dt; D.y += SKY.vy * dt; D.z += SKY.vz * dt;
    D.vx = SKY.vx; D.vy = SKY.vy; D.vz = SKY.vz;
    const gh = Math.max(-0.5, groundH(D.x, D.z, D.y + 0.5));
    const agl = Math.max(0, Math.round(D.y - gh));
    if (D.y <= gh + 0.15) {
      endSkydive(gh);
      return;
    }
    // Pose Dilly hanging under canopy or arch-skydiving
    if (AVA && AVA.root) {
      avatarPose("walk", C.gameTime, { speed: 0, air: true, k: 1 });
      AVA.root.position.set(D.x, D.y + 0.93, D.z);
      AVA.root.rotation.set(SKY.chute ? SKY.pitch * 0.6 : 1.05, SKY.h, SKY.roll, "YXZ");
    }
    const camD = SKY.chute ? 9.5 : 6.2, camH = SKY.chute ? 4.4 : 2.6;
    C.camOverride = [D.x - fx * camD, D.y + camH, D.z - fz * camD, D.x + fx * 4, D.y + (SKY.chute ? 2.4 : 0.8), D.z + fz * 4, SKY.chute ? 62 : 70];
    showPrompt(SKY.chute
      ? `🪂 PARACHUTE · ALT ${agl}m · [W] Dive · [S] Flare · [A/D] Steer`
      : `🪂 SKYDIVING · ALT ${agl}m · PRESS [SPACE] TO DEPLOY PARACHUTE!`);
  }

  // ===================================================================
  // 5. THREE NEW DRIVABLE VEHICLES (Monster Truck, Dirt Bike, Mini-Sub)
  // ===================================================================

  // --- 5A. BRINE CRUSHER MONSTER TRUCK ---
  function buildMonsterTruck() {
    const root = new THREE.Group(), body = new THREE.Group();
    body.position.y = 1.95; root.add(body);
    const bp = [], mp = [];
    const pb = (x, y, z, w, h, d, col, rx = 0, ry = 0, rz = 0, t = bp) => t.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, rz = 0, t = bp) => t.push([G.cyl, MX(x, y, z, rx, 0, rz, r, h, r), col]);
    // Lifted candy-lime heavy pickup truck body + flared fenders + bed
    pb(0, 0.35, 0, 2.55, 1.05, 5.6, 0x4ade80);
    pb(0, 0.35, 0, 2.62, 0.22, 5.65, 0x111827); // side trim stripe
    pb(0, 1.3, -0.1, 2.35, 1.05, 2.35, 0x4ade80); // cab
    pb(0, 1.32, 1.08, 2.1, 0.78, 0.14, 0x162a3d, -0.25); // windshield
    pb(0, 1.32, -1.28, 2.05, 0.72, 0.12, 0x162a3d); // rear cab window
    pb(0, 0.95, 2.1, 1.15, 0.42, 0.95, 0xd1d5db, 0, 0, 0, mp); // chrome supercharger blower scoop!
    // Chrome rollbar + 4 roof off-road floodlights + twin vertical chrome exhaust stacks
    for (const s of [-1.05, 1.05]) {
      pc(s, 1.5, -1.6, 0.08, 1.5, 0xe5e7eb, 0, 0, mp);
      pc(s * 0.92, 1.85, -1.42, 0.1, 2.2, 0xd1d5db, 0, 0, mp); // vertical exhaust stacks!
    }
    pb(0, 2.2, -1.6, 2.2, 0.12, 0.12, 0xe5e7eb, 0, 0, 0, mp);
    for (const lx of [-0.75, -0.25, 0.25, 0.75]) pc(lx, 2.42, -1.52, 0.18, 0.18, 0xfef08a, Math.PI / 2, 0);
    // Heavy steel chassis rails + blue coilover suspension shocks + axles
    pb(0, -0.55, 0, 1.3, 0.45, 4.6, 0x1f2937, 0, 0, 0, mp);
    for (const s of [-1.15, 1.15]) for (const az of [-1.85, 1.85]) {
      pc(s, -0.65, az, 0.14, 1.35, 0x38bdf8, 0, s * 0.15, mp); // bright blue shock struts
    }
    pb(0, -0.95, 1.85, 3.3, 0.26, 0.26, 0x374151, 0, 0, 0, mp);
    pb(0, -0.95, -1.85, 3.3, 0.26, 0.26, 0x374151, 0, 0, 0, mp);
    // Glowing headlights & taillights
    for (const s of [-0.9, 0.9]) {
      pb(s, 0.48, 2.82, 0.46, 0.3, 0.08, 0xfef9c3);
      pb(s, 0.48, -2.82, 0.46, 0.32, 0.08, 0xef4444);
    }
    body.add(new THREE.Mesh(merge(bp), deckMat));
    body.add(new THREE.Mesh(merge(mp), metalMat));

    // 4 Massive 2.05m Knobby Monster Tires (spinning & steering!)
    const wheelGeo = merge([
      [G.cyl, MX(0, 0, 0, 0, 0, Math.PI / 2, 1.04, 1.12, 1.04), 0x1a1c20],
      [G.cyl, MX(0, 0, 0, 0, 0, Math.PI / 2, 0.56, 1.16, 0.56), 0xfacc15],
      [G.cyl, MX(0, 0, 0, 0, 0, Math.PI / 2, 0.24, 1.2, 0.24), 0x111827]
    ]);
    const wheels = [], steerPivots = [];
    for (const [wx, wz, front] of [[-1.68, 1.85, true], [1.68, 1.85, true], [-1.68, -1.85, false], [1.68, -1.85, false]]) {
      const piv = new THREE.Group(); piv.position.set(wx, 1.04, wz); root.add(piv);
      const wm = new THREE.Mesh(wheelGeo, deckMat); wm.castShadow = true; piv.add(wm);
      wheels.push(wm); if (front) steerPivots.push(piv);
    }
    root.userData = { body, wheels, steerPivots };
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return root;
  }

  // --- 5B. PEPINO CROSS MOTOCROSS DIRT BIKE ---
  function buildDirtBike() {
    const root = new THREE.Group(), lean = new THREE.Group();
    root.add(lean);
    const bp = [], mp = [];
    const pb = (x, y, z, w, h, d, col, rx = 0, ry = 0, rz = 0, t = bp) => t.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, rz = 0, t = bp) => t.push([G.cyl, MX(x, y, z, rx, 0, rz, r, h, r), col]);
    // Motocross frame, orange-lime fairings, high fender, gold inverted forks, engine & exhaust
    pb(0, 0.88, -0.05, 0.36, 0.42, 1.28, 0xf97316); // body plastics
    pb(0, 1.12, -0.22, 0.28, 0.16, 0.92, 0x18181b); // seat
    pb(0, 1.08, 0.32, 0.38, 0.24, 0.48, 0x84cc16, 0.22); // fuel tank shrouds
    pb(0, 1.02, 0.92, 0.22, 0.08, 0.56, 0xf97316, -0.25); // high front motocross fender
    pb(0, 1.04, -0.95, 0.2, 0.08, 0.56, 0x84cc16, 0.35); // high rear tail fender
    pb(0, 0.58, 0.05, 0.32, 0.42, 0.55, 0x4b5563, 0, 0, 0, mp); // engine block
    pc(0.22, 0.72, -0.55, 0.06, 0.95, 0xd1d5db, Math.PI / 2 - 0.18, 0, mp); // side exhaust pipe
    // Gold inverted front forks + wide motocross handlebars + headlight plate
    for (const s of [-0.15, 0.15]) pc(s, 0.86, 0.68, 0.045, 1.05, 0xf59e0b, -0.42, 0, mp);
    pb(0, 1.32, 0.46, 0.88, 0.05, 0.05, 0x1f2937, 0, 0, 0, mp); // handlebars
    pb(0, 1.22, 0.68, 0.28, 0.32, 0.08, 0xfef9c3, -0.35); // number plate / headlight
    lean.add(new THREE.Mesh(merge(bp), deckMat));
    lean.add(new THREE.Mesh(merge(mp), metalMat));
    // Front & rear spoked knobby dirt wheels
    const wg = merge([
      [G.cyl, MX(0, 0, 0, 0, 0, Math.PI / 2, 0.46, 0.2, 0.46), 0x1a1c20],
      [G.cyl, MX(0, 0, 0, 0, 0, Math.PI / 2, 0.3, 0.22, 0.3), 0xd1d5db]
    ]);
    const wF = new THREE.Mesh(wg, deckMat); wF.position.set(0, 0.46, 0.92); lean.add(wF);
    const wR = new THREE.Mesh(wg, deckMat); wR.position.set(0, 0.46, -0.88); lean.add(wR);
    root.userData = { lean, wF, wR };
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return root;
  }

  // --- 5C. PICKLE-SUB MINI-SUBMARINE (Kraken-style Surface + Deep Diver!) ---
  function buildSubmarine() {
    const root = new THREE.Group();
    const bp = [], mp = [];
    const pb = (x, y, z, w, h, d, col, rx = 0, ry = 0, rz = 0, t = bp) => t.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
    const pc = (x, y, z, r, h, col, rx = 0, rz = 0, t = bp) => t.push([G.cyl, MX(x, y, z, rx, 0, rz, r, h, r), col]);
    // Yellow-and-navy pressure hull + conning tower + side ballast skids + dive planes
    pc(0, 0.2, -0.2, 1.18, 4.4, 0xfacc15, Math.PI / 2);
    bp.push([G.sph, MX(0, 0.2, -2.4, 0, 0, 0, 1.14, 1.1, 1.5), 0x1e3a8a]); // aft tailcone
    pc(0, 1.38, -0.1, 0.62, 1.1, 0xdc2626); // red conning hatch tower
    pc(0, 1.98, -0.1, 0.56, 0.16, 0x1e293b, 0, 0, mp);
    for (const s of [-1, 1]) {
      pc(s * 1.15, -0.58, -0.1, 0.34, 4.1, 0x1e3a8a, Math.PI / 2); // twin side ballast pontoons
      pb(s * 1.55, 0.18, 0.3, 0.85, 0.1, 0.65, 0xfacc15); // forward dive planes
      pb(s * 0.95, 0.2, -2.8, 0.72, 0.1, 0.55, 0x1e3a8a); // rear stabilizer fins
      // Dual underwater halogen floodlights mounted beside the nose dome
      pc(s * 0.82, 0.05, 1.95, 0.16, 0.35, 0x1e293b, Math.PI / 2, 0, mp);
      pb(s * 0.82, 0.05, 2.15, 0.24, 0.24, 0.08, 0xe0f2fe);
    }
    pb(0, 0.85, -2.9, 0.12, 1.25, 0.75, 0xdc2626); // dorsal rudder fin
    root.add(new THREE.Mesh(merge(bp), deckMat));
    root.add(new THREE.Mesh(merge(mp), metalMat));
    // Crystal panoramic clear acrylic nose dome!
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.14, 20, 14),
      new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.52, clearcoat: 1 })
    );
    dome.position.set(0, 0.22, 1.95);
    root.add(dome);
    // Spinning rear shrouded propeller
    const prop = new THREE.Group(); prop.position.set(0, 0.2, -3.65);
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.06), metalMat);
      b.rotation.z = k * Math.PI / 2; prop.add(b);
    }
    root.add(prop);
    root.userData = { prop };
    root.traverse((o) => { if (o.isMesh && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
    return root;
  }

  // Register the 3 new vehicles into EXP.vehs so boardVehicle / [E] / Menu work automatically!
  function registerVeh(id, o) {
    if (!o.water && solidAt(o.x, o.z)) {
      for (const [dx, dz] of [[8, 0], [-8, 0], [0, 8], [0, -8], [16, 0], [0, 16]]) {
        if (!solidAt(o.x + dx, o.z + dz)) { o.x += dx; o.z += dz; break; }
      }
    }
    const pad = makePad(o.padCol, o.padR);
    const y = o.y != null ? o.y : groundH(o.x, o.z);
    pad.position.set(o.x, y, o.z);
    if (!o.water) scene.add(pad);
    o.mesh.position.set(o.x, y, o.z);
    o.mesh.rotation.set(0, o.h, 0, "YXZ");
    scene.add(o.mesh);
    const v = {
      id, setpiece: true, name: o.name, icon: o.icon,
      x: o.x, y, z: o.z, h: o.h, vx: 0, vy: 0, vz: 0, speed: 0, pitch: 0, roll: 0,
      mesh: o.mesh, pad: o.water ? null : pad, home: { x: o.x, y, z: o.z, h: o.h }, wheelie: 0, depth: 0
    };
    EXP.vehs[id] = v;
    return v;
  }
  const monster = registerVeh("monster", { name: "BRINE CRUSHER MONSTER", icon: "🚛", x: -195, z: SEA - 12, h: Math.PI / 2, mesh: buildMonsterTruck(), padCol: 0x4ade80, padR: 5.2 });
  const dirtbike = registerVeh("dirtbike", { name: "PEPINO CROSS 450", icon: "🏍️", x: 0, z: -860, h: Math.PI, mesh: buildDirtBike(), padCol: 0xf97316, padR: 3.2 });
  const sub = registerVeh("sub", { name: "PICKLE-SUB MINI-SUB", icon: "🤿", x: 112, y: -0.9, z: SEA + 56, h: 0, mesh: buildSubmarine(), padCol: 0xfacc15, padR: 4.0, water: true });

  // ===================================================================
  // 6. UNDERWATER SEABED, CORAL REEF, SUNKEN SHIPWRECK & TREASURE CHESTS!
  // ===================================================================
  const TREASURES = [];
  const subLight = new THREE.PointLight(0x99f6e4, 0, 52, 1.15);
  sub.mesh.add(subLight);
  subLight.position.set(0, 0.4, 3.4);
  {
    // Sandy turquoise seabed floor + rolling underwater sand ripples (so coral & shipwreck sit on a real ocean floor!)
    const bedGeo = new THREE.PlaneGeometry(1100, 680, 40, 26);
    bedGeo.rotateX(-Math.PI / 2);
    const bp2 = bedGeo.attributes.position;
    for (let i = 0; i < bp2.count; i++) {
      const bx = bp2.getX(i), bz = bp2.getZ(i);
      bp2.setY(i, -14.2 + Math.sin(bx * 0.035) * 0.65 + Math.cos(bz * 0.04) * 0.55);
    }
    bedGeo.computeVertexNormals();
    const seabed = new THREE.Mesh(bedGeo, new THREE.MeshStandardMaterial({ color: 0x3c6b6e, roughness: 0.96, metalness: 0.02 }));
    seabed.position.set(20, 0, SEA + 340);
    seabed.receiveShadow = true;
    seabed.matrixAutoUpdate = false; seabed.updateMatrix();
    scene.add(seabed);

    // Sunlit underside of the ocean surface (visible ONLY when looking up from underwater!)
    const ceilGeo = new THREE.PlaneGeometry(1100, 680);
    ceilGeo.rotateX(Math.PI / 2);
    const seaCeil = new THREE.Mesh(ceilGeo, new THREE.MeshBasicMaterial({ color: 0x0e7490, transparent: true, opacity: 0.72, depthWrite: false }));
    seaCeil.position.set(20, -1.05, SEA + 340);
    seaCeil.matrixAutoUpdate = false; seaCeil.updateMatrix();
    scene.add(seaCeil);

    const reefParts = [];
    const coralCols = [0xf43f5e, 0xf97316, 0xa855f7, 0x06b6d4, 0x22c55e, 0xfacc15];
    for (let i = 0; i < 48; i++) {
      const rx = -140 + ((i * 37) % 380), rz = SEA + 68 + ((i * 29) % 190), ry = -13.6 + (i % 4) * 0.45;
      reefParts.push([G.sph, MX(rx, ry, rz, 0, i, 0, 3.0 + (i % 3), 1.6, 2.6), 0x475569]);
      reefParts.push([G.cone, MX(rx + 0.8, ry + 1.6, rz, 0, i, 0.2, 1.2, 2.8, 1.2), coralCols[i % coralCols.length]]);
      reefParts.push([G.cyl, MX(rx - 1.1, ry + 3.0, rz + 0.6, 0.1, 0, -0.1, 0.18, 6.0, 0.18), 0x16a34a]); // tall kelp stalk
    }
    // Sunken wooden shipwreck hull at (x = 65, y = -12.6, z = SEA + 135) resting cleanly on the seabed!
    const sx = 65, sy = -12.6, sz = SEA + 135;
    reefParts.push([G.box, MX(sx, sy + 1.8, sz, 0.1, 0.4, 0.18, 22, 4.4, 7.8), 0x7c5333]);
    reefParts.push([G.box, MX(sx - 6, sy + 4.2, sz - 1, 0.1, 0.4, 0.18, 6.4, 3.2, 7.0), 0x664226]);
    reefParts.push([G.box, MX(sx + 6, sy + 3.4, sz + 1.2, 0.1, 0.4, 0.18, 6.2, 2.2, 6.8), 0x6b4628]);
    reefParts.push([G.cyl, MX(sx + 2, sy + 6.8, sz, 0.15, 0.4, 0.42, 0.32, 11.5, 0.32), 0x52351e]); // broken mast
    const rm = new THREE.Mesh(merge(reefParts), deckMat); rm.matrixAutoUpdate = false; rm.updateMatrix(); scene.add(rm);

    // 5 Glowing Golden Sunken Treasure Chests collectible with the Pickle-Sub!
    const chestGeo = merge([
      [G.box, MX(0, 0.45, 0, 0, 0, 0, 1.5, 0.9, 1.0), 0x854d0e],
      [G.box, MX(0, 0.95, 0, 0, 0, 0, 1.58, 0.28, 1.08), 0xfacc15]
    ]);
    const coords = [[68, -12.4, SEA + 138], [52, -13.1, SEA + 129], [148, -13.0, SEA + 98], [15, -13.2, SEA + 165], [-75, -13.0, SEA + 120]];
    for (const [tx, ty, tz] of coords) {
      const m = new THREE.Mesh(chestGeo, deckMat);
      m.position.set(tx, ty, tz);
      scene.add(m);
      TREASURES.push({ x: tx, y: ty, z: tz, mesh: m, found: false });
    }
  }

  // ===================================================================
  // 7. UPDATE NEW VEHICLES (Monster Truck, Dirt Bike, Mini-Submarine)
  // ===================================================================
  let underwaterTint = false, savedFog = null;
  const subFog = new THREE.FogExp2(0x074b5e, 0.017);
  function setUnderwaterFx(on) {
    if (on === underwaterTint) return;
    underwaterTint = on;
    subLight.intensity = on ? 11 : 0;
    if (on) {
      savedFog = scene.fog;
      scene.fog = subFog;
      C.canvas.style.filter = "saturate(1.16) brightness(0.92) contrast(1.06)";
    } else {
      if (savedFog !== null) { scene.fog = savedFog; savedFog = null; }
      C.canvas.style.filter = "";
    }
  }
  function updateNewVehicles(dt) {
    // Keep submarine idle bobbing & prop spinning
    if (EXP.veh !== sub) {
      sub.y = -0.95 + Math.sin(C.gameTime * 2.2) * 0.12;
      sub.mesh.position.set(sub.x, sub.y, sub.z);
    }
    if (C.mode !== "game") {
      setUnderwaterFx(false);
      return;
    }
    const v = EXP.veh;
    if (!v || !v.setpiece) {
      setUnderwaterFx(false);
      return;
    }

    const fwd = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
    const turn = (keys.a || keys.arrowleft ? 1 : 0) - (keys.d || keys.arrowright ? 1 : 0);

    if (v === monster) {
      const U = v.mesh.userData;
      const topSpd = keys.shift ? 37 : 29;
      v.speed = lerp(v.speed, fwd * topSpd, Math.min(1, dt * (fwd ? 2.6 : 3.2)));
      const steerAuth = clamp(Math.abs(v.speed) / 4, 0.25, 1) * (v.speed < -0.5 ? -1 : 1);
      v.h += turn * dt * 1.95 * steerAuth;
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      v.vx = fx * v.speed; v.vz = fz * v.speed;
      v.x += v.vx * dt; v.z += v.vz * dt;
      if (collideCircle(v, v.x, v.z, 2.2, 0.2) > 4) { v.speed *= 0.45; sfxCrash(8); }
      const gh = groundH(v.x, v.z, v.y + 1.5);
      if (v.y > gh + 0.08 || v.vy > 0.2) { v.vy -= 22 * dt; v.y += v.vy * dt; if (v.y <= gh) { v.y = gh; v.vy = 0; camState.shake += 0.22; } }
      else {
        const slope = (groundH(v.x + fx * 2, v.z + fz * 2, v.y + 2) - gh) / 2;
        if (keys[" "] && Math.abs(v.speed) > 10) v.vy = 9.5; // hydraulic monster hop!
        v.y = gh; v.pitch = lerp(v.pitch, -Math.atan(clamp(slope, -0.5, 0.5)), Math.min(1, dt * 8));
      }
      v.roll = lerp(v.roll, turn * clamp(v.speed / 24, -1, 1) * 0.14, Math.min(1, dt * 6));
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.set(v.pitch, v.h, v.roll, "YXZ");
      for (const wm of U.wheels) wm.rotation.x += v.speed * dt * 0.95;
      for (const sp of U.steerPivots) sp.rotation.y = lerp(sp.rotation.y, turn * 0.42, Math.min(1, dt * 10));
      U.body.position.y = 1.95 + Math.sin(C.gameTime * 14) * Math.min(0.06, Math.abs(v.speed) * 0.002);
      // CRUSH TRAFFIC & COP CARS!
      if (Math.abs(v.speed) > 6) {
        for (const car of traffic.concat(cops)) {
          if (car.off || car.crushedByMonster) continue;
          if (Math.hypot(car.x - v.x, car.z - v.z) < 4.2 && Math.abs((car.y || 0) - v.y) < 2.8) {
            car.crushedByMonster = true;
            setTimeout(() => { car.crushedByMonster = false; }, 4500);
            if (car.mesh) car.mesh.scale.set(1.12, 0.35, 1.08);
            if (car.cop) dizzyCop(car, 2.5, 1.5); else knockTraffic(car, 10);
            emitSparks(car.x, (car.y || 0) + 0.8, car.z, 16);
            sfxCrash(16); camState.shake += 0.38;
            addCash(100, "MONSTER CRUSH");
            toast("💥 BRINE CRUSHER SQUASHED A CAR! +$100", "gold");
            addHeat(4);
          }
        }
      }
      D.x = v.x; D.y = v.y + 2.4; D.z = v.z; D.h = v.h;
      C.camOverride = [v.x - fx * 11.5, v.y + 5.2, v.z - fz * 11.5, v.x + fx * 4, v.y + 2.2, v.z + fz * 4, 60];
      showPrompt(`🚛 ${v.name} · ${Math.round(Math.abs(v.speed) * 2.237)} MPH · [WASD] Drive/Crush · [Shift] Turbo · [Space] Hop · [E] Exit`);
    } else if (v === dirtbike) {
      const U = v.mesh.userData;
      const wheelieCmd = !!(keys.shift || keys[" "]) && v.speed > 6;
      const topSpd = keys.shift ? 38 : 30;
      v.speed = lerp(v.speed, fwd * topSpd, Math.min(1, dt * (fwd ? 3.8 : 3.4)));
      const steerAuth = clamp(Math.abs(v.speed) / 3.5, 0.3, 1) * (v.speed < -0.5 ? -1 : 1);
      v.h += turn * dt * 2.55 * steerAuth;
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      v.vx = fx * v.speed; v.vz = fz * v.speed;
      v.x += v.vx * dt; v.z += v.vz * dt;
      if (collideCircle(v, v.x, v.z, 0.95, 0.25) > 4) { v.speed *= 0.45; sfxCrash(6); }
      const gh = groundH(v.x, v.z, v.y + 1.2);
      if (v.y > gh + 0.08 || v.vy > 0.2) {
        v.vy -= 20 * dt; v.y += v.vy * dt;
        if (v.y <= gh) { v.y = gh; v.vy = 0; }
      } else {
        const slope = (groundH(v.x + fx * 1.8, v.z + fz * 1.8, v.y + 2) - gh) / 1.8;
        if (keys[" "] && v.speed > 14 && slope > 0.12) v.vy = 11.5; // crest off-road jump!
        v.y = gh;
        v.pitch = lerp(v.pitch, -Math.atan(clamp(slope, -0.55, 0.55)), Math.min(1, dt * 9));
      }
      v.wheelie = lerp(v.wheelie, wheelieCmd ? 0.44 : 0, Math.min(1, dt * 7));
      v.roll = lerp(v.roll, -turn * clamp(v.speed / 20, -1, 1) * 0.42, Math.min(1, dt * 8));
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.set(v.pitch - v.wheelie, v.h, 0, "YXZ");
      U.lean.rotation.z = v.roll;
      U.wF.rotation.x += v.speed * dt * 2.2; U.wR.rotation.x += v.speed * dt * 2.2;
      if (AVA && AVA.root) {
        AVA.root.visible = true;
        avatarPose("seat", C.gameTime, { k: 1 });
        AVA.root.position.set(v.x - fx * 0.26, v.y + 1.05 + v.wheelie * 0.28, v.z - fz * 0.26);
        AVA.root.rotation.set(0.24 - v.wheelie * 0.72, v.h, v.roll * 0.85, "YXZ");
      }
      D.x = v.x; D.y = v.y + 1.2; D.z = v.z; D.h = v.h;
      C.camOverride = [v.x - fx * 6.8, v.y + 2.8, v.z - fz * 6.8, v.x + fx * 5, v.y + 1.3, v.z + fz * 5, 62];
      showPrompt(`🏍️ ${v.name} · ${Math.round(Math.abs(v.speed) * 2.237)} MPH · [WASD] Ride · [Shift/Space] Wheelie & Jump · [E] Exit`);
    } else if (v === sub) {
      const dive = (keys[" "] ? 1 : 0) - (keys.shift || keys.q || keys.control ? 1 : 0);
      v.h += turn * dt * 1.65;
      v.speed = lerp(v.speed, fwd * 18, Math.min(1, dt * 2.5));
      v.vy = lerp(v.vy, dive * 6.5, Math.min(1, dt * 3.5));
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      v.x += fx * v.speed * dt;
      v.z += fz * v.speed * dt;
      v.y = clamp(v.y + v.vy * dt, -13.2, -0.75);
      // Keep submarine in ocean water (south of beach OR in Brine Bay inlet)
      const inBay = Math.abs(v.x + 862) < 46 && v.z > -1200;
      if (!inBay && v.z < SEA + 34) { v.z = SEA + 34; v.speed *= 0.3; }
      v.pitch = lerp(v.pitch, -v.vy * 0.055, Math.min(1, dt * 5));
      v.roll = lerp(v.roll, -turn * 0.18, Math.min(1, dt * 5));
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.set(v.pitch, v.h, v.roll, "YXZ");
      v.mesh.userData.prop.rotation.z += dt * (4 + Math.abs(v.speed) * 1.4);
      // Underwater halogen headlight glow + trailing bubbles + deep-sea turquoise fog!
      dynGlow.add(v.x + fx * 3.5, v.y + 0.1, v.z + fz * 3.5, 0.72, 0.96, 1.0, 9.5, 0.85);
      if (Math.random() < dt * 18) spawnQ(0, v.x - fx * 3.6, v.y + 0.2, v.z - fz * 3.6, rnd(-0.6, 0.6), rnd(1.5, 3.2), rnd(-0.6, 0.6), 1.4, 0.32, 0.85, 0.96, 1, 0, 0);
      setUnderwaterFx(v.y < -2.2);
      // Collect sunken treasure chests underwater!
      for (const tr of TREASURES) {
        if (tr.found) continue;
        dynGlow.add(tr.x, tr.y + 1.0, tr.z, 1.0, 0.86, 0.25, 4.5, 0.85);
        if (Math.hypot(v.x - tr.x, v.y - tr.y, v.z - tr.z) < 5.5) {
          tr.found = true; tr.mesh.visible = false;
          addCash(300, "SUNKEN TREASURE");
          toast("💰 SUNKEN TREASURE CHEST RECOVERED! +$300", "gold");
        }
      }
      D.x = v.x; D.y = v.y; D.z = v.z; D.h = v.h;
      const depthM = Math.max(0, Math.round(-v.y - 0.8));
      C.camOverride = [v.x - fx * 9.5, v.y + 3.2, v.z - fz * 9.5, v.x + fx * 6, v.y + 0.2, v.z + fz * 6, 60];
      showPrompt(`🤿 ${v.name} · DEPTH ${depthM}m · [WASD] Cruise · [Shift/Q] Dive · [Space] Ascend · [E] Surface Exit`);
    }
  }

  // ===================================================================
  // 8. FAST-TRAVEL MENU BUTTONS + WORLD MAP MARKINGS & POIs
  // ===================================================================
  (() => {
    const menu = document.getElementById("dgm-exp-menu");
    if (!menu) return;
    const h4 = [...menu.querySelectorAll("h4")].find((h) => /Military/.test(h.textContent));
    const grid = h4 && h4.nextElementSibling;
    if (!grid) return;
    const mk = (label, fn) => {
      const b = document.createElement("button");
      b.className = "dgm-btn";
      b.textContent = label;
      b.onclick = (e) => { e.stopPropagation(); fn(); toggleMenu(false); };
      grid.appendChild(b);
    };
    const goFoot = (x, y, z, h, label) => {
      if (EXP.veh) C.exitVehicle(true);
      if (EXP.interior && window.DGM_EXP) window.DGM_EXP.exitInterior(true);
      avatarOnFoot(x, z, h);
      D.y = y; D.vy = 0; camState.init = false;
      toast("📍 " + label, "gold");
    };
    mk("⚓ Carrier: DNS Gherkin", () => goFoot(CARRIER.x - 45, CARRIER.deckY, CARRIER.z, Math.PI / 2, "DNS GHERKIN · PCV-69"));
    mk("🚂 Ride Train Flatbed", () => {
      const flat = TRAIN.cars[1];
      if (flat) goFoot(flat.x, flat.y + 1.65, flat.z, flat.h, "RIDING BRINE RAIL FLATBED CAR!");
    });
    mk("🪂 Base Jump: Dill Tower", () => {
      const p = BASE_PADS[0];
      if (p) goFoot(p.x, p.y + 0.2, p.z, 0, "DILL TOWER ROOF — LEAP OFF & PRESS [SPACE]!");
    });
  })();

  if (WMAPCV && WMAP) {
    const ctx = WMAPCV.getContext("2d"), k = WMAP.px / WMAP.S;
    const wx = (x) => (x - WMAP.x0) * k, wz = (z) => (z - WMAP.z0) * k;
    ctx.save();
    // DNS Gherkin PCV-69 silhouette on ocean map
    ctx.fillStyle = "#334155";
    ctx.fillRect(wx(CARRIER.x - 118), wz(CARRIER.z - 26), 236 * k, 52 * k);
    ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(wx(CARRIER.x - 105), wz(CARRIER.z)); ctx.lineTo(wx(CARRIER.x + 105), wz(CARRIER.z)); ctx.stroke();
    // Brine Rail freight track dashed line
    ctx.strokeStyle = "rgba(250,204,21,0.55)"; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.beginPath();
    RAIL.forEach((p, i) => { if (i === 0) ctx.moveTo(wx(p.x), wz(p.z)); else ctx.lineTo(wx(p.x), wz(p.z)); });
    ctx.closePath(); ctx.stroke();
    ctx.restore();
  }
  if (Array.isArray(MAP_POIS)) {
    const addPoi = (ic, label, x, z, col) => { if (!MAP_POIS.some((p) => p[1] === label)) MAP_POIS.push([ic, label, x, z, col]); };
    addPoi("⚓", "DNS Gherkin PCV-69", CARRIER.x, CARRIER.z, "#38bdf8");
    addPoi("🚂", "Brine Rail Depot", 920, 304, "#facc15");
    addPoi("🤿", "Sunken Shipwreck", 65, SEA + 135, "#22d3ee");
  }

  // ===================================================================
  // 9. MAIN PER-FRAME HOOK
  // ===================================================================
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    if (!CARRIER.sunk) {
      if (CARRIER.radar) CARRIER.radar.rotation.y += dt * 1.45;
      if (CARRIER.radar2) CARRIER.radar2.rotation.y -= dt * 0.92;
      if (CARRIER.awacs) CARRIER.awacs.rotation.y += dt * 2.1;
      if (CARRIER.flag) CARRIER.flag.rotation.y = Math.sin(C.gameTime * 5.2) * 0.28;
      // Carrier deck navigation beacons, optical IFLOLS meatball glow & masthead strobes
      dynGlow.add(CARRIER.x - 122, CARRIER.deckY + 1.2, CARRIER.z - 25, 0.2, 1.0, 0.45, 3.8, 0.85);
      dynGlow.add(CARRIER.x + 120, CARRIER.deckY + 1.2, CARRIER.z - 25, 1.0, 0.25, 0.2, 3.8, 0.85);
      const sv = !!CARRIER.visual;
      dynGlow.add(CARRIER.x - 60, CARRIER.deckY + (sv ? 3.0 : 2.4), CARRIER.z + (sv ? -28.7 : -26.5), 1.0, 0.55, 0.12, 4.2, 0.92); // optical meatball glow!
      dynGlow.add(CARRIER.x + (sv ? -16 : -27), CARRIER.deckY + 39.2, CARRIER.z + (sv ? 22.5 : 23.1), 1.0, 0.15, 0.12, 4.8, 0.92);
      dynGlow.add(CARRIER.x - 129, 1.2, CARRIER.z + 14, 0.2, 0.95, 0.55, 4.2, 0.85); // stern swim-up dock beacon!
    }
    for (const bp of BASE_PADS) if (bp.pad && bp.pad.userData.ring) bp.pad.userData.ring.rotation.z += dt * 1.2;
    if (C.mode === "game" || C.mode === "trailer") updateTrain(dt);
    updateSkydive(dt);
    updateNewVehicles(dt);
  };

  window.DGM_SETPIECES = {
    carrier: CARRIER,
    train: TRAIN,
    sampleRail,
    railLen: RAIL_LEN,
    horn: () => playTrainHorn(),
    skydive: {
      start: (y, h) => startSkydive(y, h),
      deploy: () => deployChute(),
      get state() { return { active: SKY.active, chute: SKY.chute, y: +D.y.toFixed(1) }; }
    },
    vehs: { monster, dirtbike, sub, train: trainVeh },
    get state() {
      return {
        carrier: { x: CARRIER.x, z: CARRIER.z, deckY: CARRIER.deckY },
        train: { s: +TRAIN.s.toFixed(1), x: +TRAIN.cars[0].x.toFixed(1), z: +TRAIN.cars[0].z.toFixed(1), cars: TRAIN.cars.length },
        skydive: { active: SKY.active, chute: SKY.chute },
        treasuresFound: TREASURES.filter((t) => t.found).length
      };
    }
  };
  console.info("[dgm-setpieces] DNS Gherkin PCV-69, 3D Parachute/Base Jumps, Monster Truck, Dirt Bike, Pickle-Sub & 8-Car Freight Train ready!");
}

if (window.DGM_CORE) initSetpieces();
else window.addEventListener("dgm-core-ready", initSetpieces, { once: true });
