// =====================================================================
// DILLY GONE MAD — GTA V Regional Landmarks & High-Detail Map Dressing
// Adds handcrafted landmarks across every district of Los Pepinos:
//  1. Pepino Beach & Boardwalk (Vespucci Lifeguard Towers, Umbrellas,
//     Volleyball Courts, Muscle Beach Gym, Pier Entrance Arch & Booths)
//  2. Pepino Peak Observatory (Galileo-style Rotunda Domes & Obelisk)
//  3. Vinewood-style Broadcast Towers with Pulsing Beacons
//  4. RON-style Desert Wind Turbine Farm (10 Animated Rotating Turbines)
//  5. Port of Brine Giant Container Cargo Ships (2x 96m Freighters)
//  6. Brine Bay Yacht Marina (Floating Piers & Bobbing Sailboats) +
//     Red-White Striped Coastal Lighthouse
//  7. Overhead Green Interstate Freeway Gantry Signs
//  8. Matching World Map & Minimap Markings + POIs
// =====================================================================

function initWorldDetail() {
  const C = window.DGM_CORE;
  if (!C || window.__dgmWorldDetailReady) return;
  window.__dgmWorldDetailReady = true;

  const { THREE, scene, MX, G, merge, SEA, terrainRaw, addOuterSolid, dynGlow, WMAP, WMAPCV, MAP_POIS } = C;
  const gY = (x, z) => terrainRaw(x, z);

  const staticParts = [];
  const matDetail = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.14 });
  const matMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.65 });
  const metalParts = [];

  const box = (x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0, target = staticParts) => {
    target.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
  };
  const cyl = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0, target = staticParts) => {
    target.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r), col]);
  };
  const cone = (x, y, z, r, h, col, rx = 0, ry = 0, rz = 0, target = staticParts) => {
    target.push([G.cone, MX(x, y, z, rx, ry, rz, r, h, r), col]);
  };
  const sph = (x, y, z, sx, sy, sz, col, target = staticParts) => {
    target.push([G.sph, MX(x, y, z, 0, 0, 0, sx, sy, sz), col]);
  };

  function makeSignTex(title, sub, bg = "#0f5132", border = "#f8fafc", textCol = "#ffffff") {
    const cv = document.createElement("canvas");
    cv.width = 512; cv.height = 160;
    const x = cv.getContext("2d");
    x.fillStyle = bg; x.fillRect(0, 0, 512, 160);
    x.strokeStyle = border; x.lineWidth = 8; x.strokeRect(10, 10, 492, 140);
    x.fillStyle = textCol; x.textAlign = "center"; x.textBaseline = "middle";
    x.font = "900 44px 'Barlow Condensed', Impact, sans-serif";
    x.fillText(title, 256, sub ? 62 : 82);
    if (sub) {
      x.font = "700 26px 'Barlow Condensed', sans-serif";
      x.fillStyle = "#fde047";
      x.fillText(sub, 256, 114);
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ===================================================================
  // 1. PEPINO BEACH, BOARDWALK & PEPINO PIER (GTA V Vespucci Beach!)
  // ===================================================================
  const beachY = (x, z) => -0.35 - Math.max(0, z - SEA) / 90 * 1.6 + Math.sin(x * 0.05) * 0.08;
  // 6 iconic blue-and-white Lifeguard Towers along Pepino Beach
  const lifeguardXs = [-275, -170, -65, 45, 228, 316];
  for (const lx of lifeguardXs) {
    const lz = SEA + 18, ly = beachY(lx, lz);
    // 4 wooden stilt legs + cross braces
    for (const ox of [-1.45, 1.45]) for (const oz of [-1.45, 1.45]) {
      box(lx + ox, ly + 1.45, lz + oz, 0.22, 3.1, 0.22, 0x7c5838);
    }
    // Elevated wooden deck + safety rails
    box(lx, ly + 2.95, lz, 4.1, 0.22, 4.1, 0x9c744e);
    box(lx, ly + 3.85, lz + 1.95, 4.1, 0.12, 0.12, 0xf8fafc);
    for (const ox of [-1.95, 0, 1.95]) box(lx + ox, ly + 3.45, lz + 1.95, 0.12, 0.9, 0.12, 0xf8fafc);
    // Lifeguard hut body (white + Baywatch sky blue roof & trim) + panoramic glass
    box(lx, ly + 4.25, lz - 0.35, 3.0, 2.4, 2.5, 0xf4f6f8);
    box(lx, ly + 3.45, lz - 0.35, 3.08, 0.55, 2.58, 0x2563eb);
    box(lx, ly + 4.55, lz + 0.92, 2.5, 1.0, 0.08, 0x163147); // front lookout window
    box(lx, ly + 5.6, lz - 0.25, 3.7, 0.32, 3.3, 0x1d4ed8, 0, 0.12); // slanted blue roof
    // Angled wooden access ramp facing land
    box(lx, ly + 1.5, lz - 2.9, 1.4, 0.18, 3.8, 0x8f6844, 0, 0.68);
    // Red rescue buoy & leaning colorful surfboard!
    box(lx + 1.8, ly + 3.85, lz + 0.8, 0.22, 0.72, 0.14, 0xef4444);
    box(lx - 1.95, ly + 1.15, lz + 0.5, 0.12, 2.25, 0.56, lx > 0 ? 0xfacc15 : 0xec4899, 0.2, 0, -0.22);
    addOuterSolid(lx - 2.0, lx + 2.0, lz - 2.0, lz + 2.0);
  }
  // 28 colorful striped beach umbrellas, reclining sun loungers & beach towels
  const umbCols = [0xef4444, 0x06b6d4, 0xfacc15, 0xec4899, 0x22c55e, 0xf97316, 0x8b5cf6];
  for (let i = 0; i < 28; i++) {
    const ux = -315 + i * 23.5 + ((i * 19) % 9) - 4;
    if (Math.abs(ux - 150) < 18) continue; // keep clear of Pepino Pier entrance!
    const uz = SEA + 8.5 + ((i * 7) % 14), uy = beachY(ux, uz);
    const col = umbCols[i % umbCols.length];
    cyl(ux, uy + 1.15, uz, 0.05, 2.35, 0xe5e7eb, 0, 0, 0.08);
    cone(ux + 0.08, uy + 2.35, uz, 1.75, 0.62, col, 0, 0, 0.08);
    // Twin loungers / towels beside the umbrella
    box(ux + 1.25, uy + 0.22, uz + 0.4, 0.85, 0.2, 2.05, 0xf8fafc, 0.18);
    box(ux + 1.25, uy + 0.34, uz + 0.4, 0.72, 0.06, 1.85, umbCols[(i + 2) % umbCols.length], 0.18);
    box(ux - 1.15, uy + 0.12, uz + 0.5, 0.92, 0.05, 1.9, umbCols[(i + 4) % umbCols.length], -0.14);
  }
  // 3 Sand Volleyball Courts (Vespucci Beach classic!)
  for (const vx of [-220, -10, 270]) {
    const vz = SEA + 14, vy = beachY(vx, vz);
    for (const sx of [-4.5, 4.5]) cyl(vx + sx, vy + 1.35, vz, 0.09, 2.75, 0xe5e7eb);
    box(vx, vy + 2.15, vz, 9.0, 0.95, 0.06, 0xf8fafc); // white net
    box(vx, vy + 0.05, vz - 7.5, 9.4, 0.06, 0.14, 0xfef3c7);
    box(vx, vy + 0.05, vz + 7.5, 9.4, 0.06, 0.14, 0xfef3c7);
  }
  // Muscle Beach Outdoor Gym on the Boardwalk (x = -125, z = SEA - 6)
  {
    const gx = -125, gz = SEA - 6.2, gy = 0.22;
    box(gx, gy + 0.06, gz, 18, 0.12, 7.5, 0x2f3540); // rubberized gym mat
    // Overhead steel pull-up rig
    for (const ox of [-6, -2, 2, 6]) for (const oz of [-2.4, 2.4]) cyl(gx + ox, gy + 1.65, gz + oz, 0.08, 3.3, 0xd97706, 0, 0, 0, metalParts);
    box(gx, gy + 3.25, gz - 2.4, 12.2, 0.12, 0.12, 0xd97706, 0, 0, 0, metalParts);
    box(gx, gy + 3.25, gz + 2.4, 12.2, 0.12, 0.12, 0xd97706, 0, 0, 0, metalParts);
    for (const ox of [-6, -2, 2, 6]) box(gx + ox, gy + 3.25, gz, 0.12, 0.12, 4.9, 0xd97706, 0, 0, 0, metalParts);
    // 3 bench press stations + barbells
    for (const ox of [-4, 0, 4]) {
      box(gx + ox, gy + 0.55, gz, 0.55, 0.14, 1.85, 0x1e293b);
      cyl(gx + ox, gy + 1.15, gz - 0.55, 0.04, 1.9, 0xd1d5db, 0, 0, Math.PI / 2, metalParts);
      for (const s of [-0.85, 0.85]) cyl(gx + ox + s, gy + 1.15, gz - 0.55, 0.26, 0.12, 0x111827, 0, 0, Math.PI / 2, metalParts);
    }
  }
  // Pepino Pier Entrance Arch ("PEPINO PIER") + 4 Striped Boardwalk Booths!
  {
    const px = 150, pz0 = SEA + 2;
    for (const s of [-5.4, 5.4]) {
      box(px + s, 4.2, pz0, 0.65, 8.2, 0.65, 0x0f766e, 0, 0, 0, metalParts);
      sph(px + s, 8.5, pz0, 0.45, 0.45, 0.45, 0xfacc15);
    }
    box(px, 7.2, pz0, 11.6, 2.3, 0.48, 0x1e293b);
    const pierSignMat = new THREE.MeshBasicMaterial({ map: makeSignTex("PEPINO PIER", "ARCADE · RIDES · BOARDWALK", "#be185d", "#fde047", "#ffffff"), side: THREE.DoubleSide });
    const pierSign = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 2.0), pierSignMat);
    pierSign.position.set(px, 7.2, pz0 - 0.28);
    scene.add(pierSign);
    const pierSignBack = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 2.0), pierSignMat);
    pierSignBack.position.set(px, 7.2, pz0 + 0.28);
    pierSignBack.rotation.y = Math.PI;
    scene.add(pierSignBack);
    // 4 boardwalk stalls along the west & east edge of Pepino Pier (keeping center 6.8m clear for driving!)
    const booths = [
      [px - 4.4, SEA + 28, 0xef4444, 0xfef3c7],
      [px + 4.4, SEA + 54, 0x06b6d4, 0xf8fafc],
      [px - 4.4, SEA + 84, 0xf59e0b, 0x1e293b],
      [px + 4.4, SEA + 114, 0x8b5cf6, 0xfde047]
    ];
    for (const [bx, bz, c1, c2] of booths) {
      box(bx, 1.8, bz, 2.6, 3.1, 6.2, c2);
      box(bx, 3.5, bz, 3.2, 0.55, 6.8, c1);
      box(bx + (bx < px ? 1.35 : -1.35), 1.4, bz, 0.45, 0.14, 5.6, 0x92400e); // serving counter
    }
  }

  // ===================================================================
  // 2. PEPINO PEAK OBSERVATORY (GTA V Galileo Observatory!)
  // ===================================================================
  const OBS = { x: -260, z: -1460 };
  {
    const ox = OBS.x, oz = OBS.z, oy = gY(ox, oz);
    // Broad leveled concrete stone foundation terrace + balustrade walls
    box(ox, oy - 3.5, oz + 4, 62, 8.2, 48, 0xc8c2b4);
    box(ox, oy + 0.75, oz + 27.2, 62, 1.15, 0.65, 0xded9cc); // overlook parapet railing
    // Main Art-Deco white rotunda hall + side gallery wings
    box(ox, oy + 6.2, oz - 4, 48, 11.2, 16, 0xf2efe6);
    box(ox, oy + 12.1, oz - 4, 49.4, 0.9, 17.2, 0xd4cec0); // cornice
    for (let k = -20; k <= 20; k += 5) box(ox + k, oy + 6.2, oz + 4.2, 1.0, 10.6, 0.8, 0xe5e0d4); // classical pilasters
    // Grand central observatory rotunda drum & copper-tinted dome (cleanly nested to prevent rim z-fighting)
    cyl(ox, oy + 13.6, oz - 4, 10.4, 5.2, 0xf5f2ea);
    cyl(ox, oy + 16.3, oz - 4, 10.7, 0.55, 0xd8d2c4); // cornice ring
    sph(ox, oy + 16.5, oz - 4, 9.5, 8.2, 9.5, 0x467970); // oxidized-copper observatory dome
    box(ox, oy + 20.8, oz - 2.2, 1.8, 5.8, 6.2, 0x26423d, 0, -0.35); // telescope slit shutter
    // Twin side telescope domes (east & west wings)
    for (const s of [-20, 20]) {
      cyl(ox + s, oy + 12.6, oz - 4, 5.5, 3.6, 0xf5f2ea);
      cyl(ox + s, oy + 14.5, oz - 4, 5.7, 0.4, 0xd8d2c4);
      sph(ox + s, oy + 14.6, oz - 4, 5.0, 4.4, 5.0, 0x4f847b);
    }
    // Galileo-style Astronomer's Obelisk monument in the circular courtyard!
    cyl(ox, oy + 1.0, oz + 14, 6.5, 0.6, 0xd8d3c6);
    box(ox, oy + 2.1, oz + 14, 3.4, 2.0, 3.4, 0xe6e1d5);
    cone(ox, oy + 9.2, oz + 14, 1.4, 13.5, 0xf4f1ea);
    sph(ox, oy + 16.2, oz + 14, 0.75, 0.75, 0.75, 0xd97706, metalParts); // bronze armillary sphere atop obelisk
    addOuterSolid(ox - 25, ox + 25, oz - 13, oz + 5);
    addOuterSolid(ox - 2.2, ox + 2.2, oz + 11.8, oz + 16.2);
  }

  // ===================================================================
  // 3. VINEWOOD / CHILIAD BROADCAST TOWERS (Pulsing Red Beacons!)
  // ===================================================================
  const beacons = [];
  for (const [bx, bz, bh] of [[290, -1520, 68], [-470, -1380, 56]]) {
    const by = gY(bx, bz);
    box(bx, by + 2.2, bz - 7.5, 9.5, 4.4, 6.5, 0xd6d2c8); // transmitter equipment bunker
    for (let seg = 0; seg < 6; seg++) {
      const y0 = by + seg * (bh / 6), w = (1 - seg * 0.13) * 4.4;
      const col = seg % 2 ? 0xf8fafc : 0xdc2626;
      for (const sx of [-w / 2, w / 2]) for (const sz of [-w / 2, w / 2]) {
        box(bx + sx, y0 + bh / 12, bz + sz, 0.34, bh / 6, 0.34, col, 0, 0, 0, metalParts);
      }
      box(bx, y0 + bh / 6, bz, w + 0.3, 0.28, w + 0.3, col, 0, 0, 0, metalParts);
    }
    cyl(bx, by + bh + 6, bz, 0.16, 12, 0xdc2626, 0, 0, 0, metalParts); // top needle mast
    // Microwave relay dish drums
    cyl(bx + 1.8, by + bh * 0.62, bz, 1.35, 0.7, 0xf1f5f9, Math.PI / 2);
    cyl(bx - 1.6, by + bh * 0.78, bz + 1.2, 1.15, 0.6, 0xf1f5f9, Math.PI / 2, 0.8);
    beacons.push([bx, by + bh + 12.2, bz]);
    addOuterSolid(bx - 3, bx + 3, bz - 3, bz + 3);
  }

  // ===================================================================
  // 4. RON-STYLE GRAND SENORA WIND TURBINE FARM (10 Animated Turbines!)
  // ===================================================================
  const turbines = [];
  const turbineCoords = [
    [820, -1210], [895, -1255], [970, -1220], [1035, -1275],
    [835, -1380], [920, -1415], [1010, -1395],
    [855, -1545], [955, -1580], [1045, -1535]
  ];
  const rotorParts = [];
  rotorParts.push([G.sph, MX(0, 0, 0.6, 0, 0, 0, 1.25, 1.25, 1.7), 0xf8fafc]);
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI * 2;
    const m = new THREE.Matrix4().makeRotationZ(a).multiply(MX(0, 8.2, 0.55, 0, 0.14, 0, 0.92, 16.4, 0.24));
    rotorParts.push([G.box, m, 0xf8fafc]);
    const mTip = new THREE.Matrix4().makeRotationZ(a).multiply(MX(0, 15.0, 0.55, 0, 0.14, 0, 0.62, 2.8, 0.22));
    rotorParts.push([G.box, mTip, 0xdc2626]); // aviation red blade tips!
  }
  const rotorGeo = merge(rotorParts);
  const rotorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15 });
  for (let i = 0; i < turbineCoords.length; i++) {
    const [wx, wz] = turbineCoords[i], wy = gY(wx, wz), H = 44 + (i % 3) * 4;
    cyl(wx, wy + 0.6, wz, 2.6, 1.2, 0x9ca3af); // concrete foundation pad
    cyl(wx, wy + H / 2, wz, 1.15, H, 0xf4f6f8); // tall tapered white tower
    box(wx, wy + H + 0.6, wz - 0.8, 2.2, 2.1, 5.2, 0xeef2f6); // generator nacelle
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.set(wx, wy + H + 0.6, wz + 2.0);
    rotor.rotation.z = i * 0.9;
    rotor.castShadow = true;
    scene.add(rotor);
    turbines.push({ rotor, spd: 1.35 + (i % 4) * 0.18 });
    beacons.push([wx, wy + H + 2.1, wz - 2.5]);
    addOuterSolid(wx - 2.2, wx + 2.2, wz - 2.2, wz + 2.2);
  }

  // ===================================================================
  // 5. PORT OF BRINE GIANT CONTAINER CARGO SHIPS (2x 96m Freighters!)
  // ===================================================================
  const shipCols = [0xc0392b, 0x2563eb, 0x16a34a, 0xd97706, 0x7c3aed, 0x0891b2, 0xea580c, 0x475569];
  for (const [sx, sz, hullCol] of [[960, 372, 0x1e293b], [1325, 372, 0x1f3a52]]) {
    const sy = -0.95;
    // Massive steel hull (94m long × 18m beam) + red anti-fouling lower boot + tapered bow
    box(sx, sy + 1.8, sz, 86, 3.6, 18.2, 0x991b1b); // red waterline hull
    box(sx, sy + 6.1, sz, 90, 5.4, 18.8, hullCol); // main dark hull
    cone(sx + 49, sy + 4.8, sz, 9.6, 15, hullCol, 0, 0, -Math.PI / 2); // pointed bow prow
    box(sx, sy + 8.95, sz, 88, 0.35, 18.2, 0x64748b); // main steel deck
    box(sx - 44, sy + 9.4, sz, 6, 1.2, 17.6, 0x334155); // stern bulwark
    // Towering 5-deck white aft bridge superstructure + bridge wings + radar mast + funnel!
    const bx = sx - 32;
    box(bx, sy + 16.5, sz, 11.5, 15.2, 16.6, 0xf4f6f8);
    box(bx + 1.0, sy + 23.0, sz, 6.2, 2.8, 22.8, 0xf8fafc); // wide bridge wings!
    box(bx + 4.2, sy + 23.1, sz, 0.25, 1.45, 21.8, 0x0f2537); // wrap-around bridge windows
    box(bx - 3.2, sy + 26.8, sz, 4.6, 6.2, 3.4, 0xdc2626); // bright red ship funnel
    box(bx - 3.2, sy + 29.8, sz, 4.8, 1.1, 3.6, 0x111827); // black funnel cap
    cyl(bx + 1.5, sy + 28.5, sz, 0.24, 9.5, 0xe2e8f0, 0, 0, 0, metalParts); // radar mast
    box(bx + 1.5, sy + 32.0, sz, 0.3, 0.35, 6.4, 0xe2e8f0, 0, 0, 0, metalParts); // radar crossbar
    // Stacked colorful shipping containers filling the entire cargo deck (5 bays × 4 wide × 3 high!)
    for (let bay = 0; bay < 5; bay++) {
      const cx = sx - 16 + bay * 12.6;
      for (let col = 0; col < 4; col++) {
        const cz = sz - 6.0 + col * 4.0;
        const tiers = 2 + ((bay + col + (sx > 1100 ? 1 : 0)) % 2);
        for (let t = 0; t < tiers; t++) {
          box(cx, sy + 10.45 + t * 2.65, cz, 11.8, 2.55, 3.55, shipCols[(bay * 3 + col * 5 + t) % shipCols.length]);
        }
      }
    }
    addOuterSolid(sx - 46, sx + 54, sz - 10, sz + 10);
  }

  // ===================================================================
  // 6. BRINE BAY YACHT MARINA & RED-WHITE STRIPED COASTAL LIGHTHOUSE
  // ===================================================================
  const marinaBoats = [];
  {
    // Main wooden dock along the calm Brine Bay east shore (x = -828, z = 115..255)
    const mx = -822, mz0 = 115, mz1 = 255, mlen = mz1 - mz0;
    box(mx, 0.25, (mz0 + mz1) / 2, 4.6, 0.45, mlen, 0x8f6b47);
    for (let z = mz0; z <= mz1; z += 14) {
      cyl(mx - 2.1, -0.8, z, 0.22, 3.8, 0x5c432b);
      cyl(mx + 2.1, -0.8, z, 0.22, 3.8, 0x5c432b);
    }
    // 6 finger piers + 6 gently bobbing moored sailboats & cabin cruisers!
    const boatGeoParts = [
      [G.box, MX(0, 0.45, 0, 0, 0, 0, 2.8, 1.0, 8.6), 0xf8fafc],
      [G.cone, MX(0, 0.45, 5.2, Math.PI / 2, 0, 0, 1.45, 2.2, 0.9), 0xf8fafc],
      [G.box, MX(0, 0.95, 0, 0, 0, 0, 2.86, 0.18, 8.5), 0x1d4ed8],
      [G.box, MX(0, 1.35, -0.8, 0, 0, 0, 2.1, 0.85, 3.6), 0xf1f5f9],
      [G.box, MX(0, 1.45, 1.05, -0.35, 0, 0, 1.85, 0.55, 0.14), 0x172554],
      [G.cyl, MX(0, 4.8, 0.5, 0, 0, 0, 0.08, 7.6, 0.08), 0xd1d5db], // tall sailboat mast
      [G.box, MX(0, 4.6, -1.0, 0, 0, 0, 0.08, 5.4, 2.8), 0xfef9c3] // furled/rigged sail
    ];
    const boatGeo = merge(boatGeoParts);
    const boatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 });
    for (let i = 0; i < 6; i++) {
      const fz = mz0 + 12 + i * 22;
      box(mx - 8.2, 0.22, fz, 12.2, 0.36, 2.2, 0x8a6642); // finger pier
      cyl(mx - 14.0, -0.7, fz, 0.2, 3.8, 0x5c432b);
      const b = new THREE.Mesh(boatGeo, boatMat);
      b.position.set(mx - 8.5, -0.68, fz + 4.4);
      b.rotation.y = -Math.PI / 2;
      b.castShadow = true;
      scene.add(b);
      marinaBoats.push({ m: b, ph: i * 1.15 });
    }
    // Red-and-White Striped Coastal Lighthouse on Brine Bay headland (x = -790, z = 344)
    const lx = -792, lz = 342, ly = Math.max(0.5, gY(lx, lz));
    box(lx, ly + 0.6, lz, 12, 1.6, 12, 0x8b867d); // stone seawall terrace
    box(lx + 7.2, ly + 2.3, lz - 1.5, 7.2, 4.0, 5.6, 0xf4f1ea); // keeper's cottage
    box(lx + 7.2, ly + 4.6, lz - 1.5, 7.8, 0.7, 6.2, 0xb91c1c); // red cottage roof
    for (let s = 0; s < 6; s++) {
      cyl(lx, ly + 2.8 + s * 3.8, lz, 2.9 - s * 0.24, 3.85, s % 2 ? 0xdc2626 : 0xf8fafc);
    }
    cyl(lx, ly + 24.4, lz, 2.1, 0.55, 0x1e293b, 0, 0, 0, metalParts); // gallery deck
    cyl(lx, ly + 26.2, lz, 1.35, 3.1, 0xfef08a); // glowing glass lantern room
    cone(lx, ly + 29.0, lz, 1.85, 2.8, 0xb91c1c); // conical red lighthouse cap
    beacons.push([lx, ly + 26.4, lz, true]); // golden rotating lighthouse beacon!
    addOuterSolid(lx - 4, lx + 11, lz - 5, lz + 5);
  }

  // ===================================================================
  // 7. GTA V OVERHEAD GREEN INTERSTATE FREEWAY GANTRY SIGNS
  // ===================================================================
  const gantries = [
    { x: -320, z: -700, axis: "x", title: "DOWNTOWN · LOS PEPINOS", sub: "EXIT 14  ·  PEPINO PIER  ↓" },
    { x: 340, z: -700, axis: "x", title: "GHERKIN FIELD · FORT BRINEWATER", sub: "SALT FLATS TUNNEL  →" },
    { x: 700, z: -380, axis: "z", title: "PORT OF BRINE · CARGO TERMINAL", sub: "CONTAINER WAY · DOCKS  ↓" },
    { x: -700, z: -260, axis: "z", title: "CUCUMBER HEIGHTS · BRINE BAY", sub: "DILL BRIDGE · MARINA  ←" },
    { x: 510, z: 336, axis: "x", title: "PEPINO BEACH · VESPUCCI", sub: "BOARDWALK · PIER  ←" },
    { x: 960, z: -1100, axis: "x", title: "FORT BRINEWATER · ROUTE 68", sub: "GHERKIN FIELD  ↓  WIND FARM  ↑" }
  ];
  for (const g of gantries) {
    const gy = Math.max(0, gY(g.x, g.z)) + (Math.abs(g.z - 336) < 10 && Math.abs(g.x) > 400 ? 7.5 : 0);
    const ry = g.axis === "x" ? Math.PI / 2 : 0;
    const span = 25.5, h = 9.4;
    const ox = g.axis === "x" ? 0 : span / 2, oz = g.axis === "x" ? span / 2 : 0;
    // Left & right steel truss legs + overhead horizontal beam
    cyl(g.x - ox, gy + h / 2, g.z - oz, 0.34, h, 0x94a3b8, 0, 0, 0, metalParts);
    cyl(g.x + ox, gy + h / 2, g.z + oz, 0.34, h, 0x94a3b8, 0, 0, 0, metalParts);
    box(g.x, gy + h, g.z, span + 1.0, 0.72, 0.72, 0x94a3b8, ry, 0, 0, metalParts);
    // Double-sided iconic emerald green interstate highway sign!
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(14.5, 4.1),
      new THREE.MeshBasicMaterial({ map: makeSignTex(g.title, g.sub, "#0b6641", "#f8fafc", "#ffffff"), side: THREE.DoubleSide })
    );
    signMesh.position.set(g.x, gy + h + 0.1, g.z);
    signMesh.rotation.y = ry;
    scene.add(signMesh);
  }

  // Merge all static landmark geometry into just 2 ultra-fast meshes!
  if (staticParts.length) {
    const m = new THREE.Mesh(merge(staticParts), matDetail);
    m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    scene.add(m);
  }
  if (metalParts.length) {
    const m = new THREE.Mesh(merge(metalParts), matMetal);
    m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    scene.add(m);
  }

  // ===================================================================
  // 8. PAINT NEW LANDMARKS ONTO WORLD MAP & MINIMAP + REGISTER POIs
  // ===================================================================
  if (WMAPCV && WMAP) {
    const ctx = WMAPCV.getContext("2d");
    const k = WMAP.px / WMAP.S;
    const wx = (x) => (x - WMAP.x0) * k, wz = (z) => (z - WMAP.z0) * k;
    ctx.save();
    // Pepino Peak Observatory rotunda icon
    ctx.fillStyle = "#e8e4da";
    ctx.beginPath(); ctx.arc(wx(OBS.x), wz(OBS.z), 16 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#4d7c74";
    ctx.beginPath(); ctx.arc(wx(OBS.x), wz(OBS.z), 9 * k, 0, Math.PI * 2); ctx.fill();
    // Port of Brine 2 giant cargo ships
    for (const sx of [960, 1325]) {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(wx(sx - 46), wz(372 - 9), 94 * k, 18 * k);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(wx(sx - 38), wz(372 - 7), 14 * k, 14 * k);
    }
    // Brine Bay Yacht Marina piers & Lighthouse
    ctx.fillStyle = "#a07a52";
    ctx.fillRect(wx(-824), wz(115), 5 * k, 140 * k);
    for (let i = 0; i < 6; i++) ctx.fillRect(wx(-836), wz(126 + i * 22), 14 * k, 3 * k);
    ctx.fillStyle = "#dc2626";
    ctx.beginPath(); ctx.arc(wx(-792), wz(342), 7 * k, 0, Math.PI * 2); ctx.fill();
    // Wind farm dots
    ctx.fillStyle = "#f8fafc";
    for (const [tx, tz] of turbineCoords) {
      ctx.beginPath(); ctx.arc(wx(tx), wz(tz), 4 * k, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  if (Array.isArray(MAP_POIS)) {
    const addPoi = (ic, label, x, z, col) => { if (!MAP_POIS.some((p) => p[1] === label)) MAP_POIS.push([ic, label, x, z, col]); };
    addPoi("🔭", "Pepino Observatory", OBS.x, OBS.z, "#5eead4");
    addPoi("⚡", "Wind Turbine Farm", 920, -1415, "#f8fafc");
    addPoi("🚢", "Cargo Terminal", 1140, 360, "#f59e0b");
    addPoi("⛵", "Brine Bay Marina", -825, 185, "#38bdf8");
    addPoi("🗼", "Brine Lighthouse", -792, 342, "#ef4444");
  }

  // ===================================================================
  // LIVE ANIMATIONS (Rotating Wind Turbines, Bobbing Marina Boats, Beacons)
  // ===================================================================
  let animT = 0;
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    animT += dt;
    for (const tb of turbines) tb.rotor.rotation.z -= dt * tb.spd;
    for (const mb of marinaBoats) {
      mb.m.position.y = -0.68 + Math.sin(animT * 1.8 + mb.ph) * 0.14;
      mb.m.rotation.z = Math.sin(animT * 1.4 + mb.ph) * 0.04;
    }
    for (let i = 0; i < beacons.length; i++) {
      const [bx, by, bz, isLight] = beacons[i];
      if (isLight) {
        const pulse = 0.55 + 0.45 * Math.sin(animT * 2.2);
        dynGlow.add(bx, by, bz, 1.0, 0.92, 0.55, 8.5 * pulse, 0.9);
      } else if (Math.sin(animT * 3.4 + i) > 0.2) {
        dynGlow.add(bx, by, bz, 1.0, 0.12, 0.1, 3.8, 0.95);
      }
    }
  };

  window.DGM_WORLD_DETAIL = {
    landmarks: {
      observatory: OBS,
      lifeguards: lifeguardXs.length,
      turbines: turbines.length,
      marinaBoats: marinaBoats.length,
      gantries: gantries.length
    }
  };
  console.info("[dgm-world-detail] GTA V landmarks built: Pepino Beach/Pier, Observatory, Wind Farm, Cargo Ships, Brine Marina/Lighthouse & Freeway Gantries");
}

if (window.DGM_CORE) initWorldDetail();
else window.addEventListener("dgm-core-ready", initWorldDetail, { once: true });
