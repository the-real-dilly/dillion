import * as THREE from "three";

// ============================================================================
// THE HUNT FOR JOHN PORK — Drivable 3D Vehicles & Chase AI
// Three.js r147 compatible, zero external assets (100% procedural PBR + Canvas)
// Local +Z = front of vehicle, wheels rest at y = 0
// Forward vector = (sin(yaw), 0, cos(yaw)); steer > 0 turns LEFT (+yaw)
// ============================================================================

export const VEHICLE_SPECS = {
  cruiser: {
    name: "PPD Patrol Cruiser",
    maxSpeed: 29,
    reverseSpeed: 10,
    accel: 22,
    brakeDecel: 34,
    turnRate: 2.55,
    boostMult: 1.32,
    color: 0x161d2e,
    radius: 2.05,
    length: 4.5,
    width: 2.0,
  },
  hamborghini: {
    name: "Ham-Borghini Coupe",
    maxSpeed: 40,
    reverseSpeed: 12,
    accel: 32,
    brakeDecel: 42,
    turnRate: 2.85,
    boostMult: 1.38,
    color: 0xff369b,
    radius: 2.05,
    length: 4.65,
    width: 2.15,
  },
  cheddar_van: {
    name: "Cheddar Corp Getaway Van",
    maxSpeed: 24,
    reverseSpeed: 9,
    accel: 16,
    brakeDecel: 28,
    turnRate: 2.15,
    boostMult: 1.25,
    color: 0xf2c12e,
    radius: 2.25,
    length: 5.0,
    width: 2.16,
  },
  taxi: {
    name: "Porksville Cab",
    maxSpeed: 27,
    reverseSpeed: 10,
    accel: 20,
    brakeDecel: 32,
    turnRate: 2.5,
    boostMult: 1.28,
    color: 0xffc815,
    radius: 2.0,
    length: 4.45,
    width: 1.98,
  },
  floppermobile: {
    name: "The Floppermobile",
    maxSpeed: 33,
    reverseSpeed: 11,
    accel: 26,
    brakeDecel: 36,
    turnRate: 2.8,
    boostMult: 1.38,
    color: 0xff7b1c,
    radius: 2.1,
    length: 4.75,
    width: 2.08,
  },
};

const _texCache = new Map();

function makeCanvasTexture(key, w, h, drawFn, repeatX = 1, repeatY = 1) {
  if (key && _texCache.has(key)) return _texCache.get(key);
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  if ("encoding" in tex && THREE.sRGBEncoding !== undefined) {
    tex.encoding = THREE.sRGBEncoding;
  }
  tex.needsUpdate = true;
  if (key) _texCache.set(key, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// Vehicle Procedural Canvas Textures
// ---------------------------------------------------------------------------

function getPoliceDoorTexture() {
  return makeCanvasTexture("ppd_door", 512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#f4f6fa";
    ctx.fillRect(0, 0, w, h);

    // Classic PPD navy stripe
    ctx.fillStyle = "#162447";
    ctx.fillRect(0, h * 0.62, w, h * 0.16);
    ctx.fillStyle = "#ffd23f";
    ctx.fillRect(0, h * 0.59, w, 6);
    ctx.fillRect(0, h * 0.78, w, 6);

    // Gold 6-point sheriff/PPD badge star
    ctx.save();
    ctx.translate(105, 102);
    ctx.fillStyle = "#ffd23f";
    ctx.strokeStyle = "#b88412";
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = i % 2 === 0 ? 44 : 22;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#162447";
    ctx.font = "900 18px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PPD", 0, 1);
    ctx.restore();

    ctx.fillStyle = "#14203d";
    ctx.font = "900 44px Impact, Arial Black, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("PORKSVILLE PD", 168, 98);
    ctx.fillStyle = "#3a4d75";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText("PROTECT • SERVE • FIND JOHN", 170, 134);
  });
}

function getCheddarVanTexture() {
  return makeCanvasTexture("cheddar_van_side", 512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#f8d044");
    grad.addColorStop(1, "#e0a91c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Swiss-cheese spots!
    const holes = [
      [58, 52, 26],
      [152, 34, 16],
      [446, 56, 30],
      [82, 194, 24],
      [392, 198, 22],
      [464, 154, 17],
      [28, 134, 14],
    ];
    for (const [cx, cy, r] of holes) {
      const rg = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, 2, cx, cy, r);
      rg.addColorStop(0, "#b57a0d");
      rg.addColorStop(0.78, "#cc8f16");
      rg.addColorStop(1, "#ffe06e");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Banner logo
    ctx.fillStyle = "#2b1c3b";
    ctx.fillRect(108, 66, 296, 118);
    ctx.strokeStyle = "#fff1a8";
    ctx.lineWidth = 6;
    ctx.strokeRect(114, 72, 284, 106);

    ctx.fillStyle = "#ffd644";
    ctx.font = "900 42px Impact, Arial Black, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CHEDDAR CORP", w / 2, 122);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText("100% LEGIT DAIRY LOGISTICS", w / 2, 158);
  });
}

function getTaxiSideTexture() {
  return makeCanvasTexture("taxi_checker", 512, 128, (ctx, w, h) => {
    ctx.fillStyle = "#ffc815";
    ctx.fillRect(0, 0, w, h);

    // Iconic black & white checkered taxi stripe!
    const sq = 24;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < Math.ceil(w / sq); col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? "#141418" : "#ffffff";
        ctx.fillRect(col * sq, 44 + row * sq, sq, sq);
      }
    }

    // Center badge
    ctx.fillStyle = "#141418";
    ctx.fillRect(174, 24, 164, 80);
    ctx.strokeStyle = "#ffc815";
    ctx.lineWidth = 4;
    ctx.strokeRect(178, 28, 156, 72);
    ctx.fillStyle = "#ffc815";
    ctx.font = "900 32px Impact, Arial Black, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PORK CAB", w / 2, 64);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText("24/7 • UNIT #42", w / 2, 88);
  });
}

function getTaxiRoofSignTexture() {
  return makeCanvasTexture("taxi_roof_sign", 256, 96, (ctx, w, h) => {
    ctx.fillStyle = "#ffea70";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#151518";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = "#141418";
    ctx.font = "900 58px Impact, Arial Black, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TAXI", w / 2, h / 2 + 2);
  });
}

function getFlopperCarTexture() {
  return makeCanvasTexture("floppermobile_scales", 512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#ff5500");
    grad.addColorStop(0.5, "#ff7b1c");
    grad.addColorStop(0.85, "#ffc233");
    grad.addColorStop(1, "#ffe575");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Shimmering fish scales
    ctx.lineWidth = 3;
    const rows = 8;
    const cols = 16;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r <= rows; r++) {
      for (let c = -1; c <= cols; c++) {
        const cx = (c + (r % 2 === 0 ? 0 : 0.5)) * cw;
        const cy = r * ch;
        ctx.strokeStyle = "rgba(255, 240, 160, 0.35)";
        ctx.beginPath();
        ctx.arc(cx, cy, cw * 0.56, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Material & Part Builders
// ---------------------------------------------------------------------------

function matStd(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.42,
    metalness: opts.metalness !== undefined ? opts.metalness : 0.25,
    map: opts.map || null,
    emissive: opts.emissive !== undefined ? opts.emissive : 0x000000,
    emissiveIntensity: opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0,
    transparent: Boolean(opts.transparent),
    opacity: opts.opacity !== undefined ? opts.opacity : 1,
    side: opts.side !== undefined ? opts.side : THREE.FrontSide,
  });
}

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function buildWheel(radius = 0.38, width = 0.28, rimColor = 0xdce4ee) {
  const pivot = new THREE.Group();
  const spinMesh = new THREE.Group();
  pivot.add(spinMesh);

  const tireMat = matStd(0x181a20, { roughness: 0.85, metalness: 0.08 });
  const rimMat = matStd(rimColor, { roughness: 0.22, metalness: 0.85 });
  const hubMat = matStd(0x282d38, { roughness: 0.35, metalness: 0.65 });

  // Outer rubber tire
  addMesh(spinMesh, new THREE.CylinderGeometry(radius, radius, width, 20), tireMat, 0, 0, 0, 0, 0, Math.PI / 2);
  // Alloy wheel rim
  addMesh(spinMesh, new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.015, 16), rimMat, 0, 0, 0, 0, 0, Math.PI / 2);
  // Visible spinning spokes so wheel rotation reads crisply!
  addMesh(spinMesh, new THREE.BoxGeometry(width + 0.028, radius * 1.12, 0.055), hubMat);
  addMesh(spinMesh, new THREE.BoxGeometry(width + 0.028, 0.055, radius * 1.12), hubMat);
  addMesh(spinMesh, new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.036, 10), rimMat, 0, 0, 0, 0, 0, Math.PI / 2);

  return { pivot, spinMesh, radius };
}

function addLightPair(bodyGroup, xSpan, yPos, zFront, zRear, headColor = 0xfff6d6) {
  const headlightMat = matStd(headColor, {
    roughness: 0.12,
    metalness: 0.2,
    emissive: headColor,
    emissiveIntensity: 0.85,
  });
  const taillightMat = matStd(0xff1e2d, {
    roughness: 0.18,
    metalness: 0.2,
    emissive: 0xff1122,
    emissiveIntensity: 0.65,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: headColor,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const headlightCones = [];

  for (const side of [-1, 1]) {
    // Front headlights
    addMesh(bodyGroup, new THREE.BoxGeometry(0.32, 0.15, 0.08), headlightMat, side * xSpan, yPos, zFront);
    // Volumetric night headlight glow cone
    const cone = addMesh(
      bodyGroup,
      new THREE.ConeGeometry(0.95, 5.8, 12, 1, true),
      beamMat,
      side * xSpan,
      yPos - 0.16,
      zFront + 2.95,
      -Math.PI / 2 + 0.06,
      0,
      0
    );
    cone.castShadow = false;
    cone.receiveShadow = false;
    headlightCones.push(cone);

    // Rear taillights
    addMesh(bodyGroup, new THREE.BoxGeometry(0.36, 0.14, 0.08), taillightMat, side * xSpan, yPos + 0.04, zRear);
  }

  return {
    headlightMats: [headlightMat],
    taillightMats: [taillightMat],
    headlightCones,
  };
}

// ---------------------------------------------------------------------------
// Vehicle Mesh Builders
// ---------------------------------------------------------------------------

function buildVehicleModel(kind, spec) {
  const mesh = new THREE.Group();
  const bodyGroup = new THREE.Group();
  mesh.add(bodyGroup);

  const glassMat = matStd(0x1a283d, {
    roughness: 0.08,
    metalness: 0.85,
    transparent: true,
    opacity: 0.84,
  });
  const darkTrimMat = matStd(0x1b1e26, { roughness: 0.65, metalness: 0.35 });
  const chromeMat = matStd(0xdde6f0, { roughness: 0.14, metalness: 0.92 });

  let wheelRadius = 0.38;
  let wheelWidth = 0.28;
  let wheelX = 0.96;
  let wheelZFront = 1.38;
  let wheelZRear = -1.36;
  let rimColor = 0xdce4ee;

  let lightbar = null;
  let headlightMats = [];
  let taillightMats = [];
  let headlightCones = [];
  let underglowMat = null;
  let flopperFins = null;

  if (kind === "cruiser") {
    // PPD Patrol Cruiser: iconic black & white squad car + flashing red/blue roof lightbar!
    const blackPaint = matStd(0x151b2b, { roughness: 0.26, metalness: 0.45 });
    const whitePaint = matStd(0xf5f7fb, { roughness: 0.28, metalness: 0.25 });
    const doorTex = getPoliceDoorTexture();
    const doorMat = matStd(0xffffff, { map: doorTex, roughness: 0.32, metalness: 0.2 });

    // Lower black front/rear chassis
    addMesh(bodyGroup, new THREE.BoxGeometry(1.94, 0.56, 4.44), blackPaint, 0, 0.62, 0);
    // Crisp white center doors section with PPD crest!
    const doorBlock = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.55, 1.98), [
      doorMat,
      doorMat,
      whitePaint,
      blackPaint,
      blackPaint,
      blackPaint,
    ]);
    doorBlock.position.set(0, 0.625, -0.05);
    bodyGroup.add(doorBlock);

    // Sculpted hood & trunk decks
    addMesh(bodyGroup, new THREE.BoxGeometry(1.86, 0.16, 1.35), blackPaint, 0, 0.94, 1.46, 0.06, 0, 0);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.86, 0.16, 1.05), blackPaint, 0, 0.94, -1.62, -0.04, 0, 0);

    // White police roof & greenhouse cabin
    addMesh(bodyGroup, new THREE.BoxGeometry(1.72, 0.54, 1.95), glassMat, 0, 1.18, -0.15);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.76, 0.09, 1.88), whitePaint, 0, 1.47, -0.15);
    // Sloped windshield & rear glass
    addMesh(bodyGroup, new THREE.BoxGeometry(1.66, 0.56, 0.12), glassMat, 0, 1.16, 0.86, -0.45, 0, 0);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.66, 0.52, 0.12), glassMat, 0, 1.16, -1.14, 0.42, 0, 0);

    // Heavy-duty front police push bull-bar!
    addMesh(bodyGroup, new THREE.BoxGeometry(1.3, 0.08, 0.09), darkTrimMat, 0, 0.58, 2.34);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.2, 0.08, 0.09), darkTrimMat, 0, 0.84, 2.32);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.11, 0.44, 0.14), darkTrimMat, -0.42, 0.71, 2.31);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.11, 0.44, 0.14), darkTrimMat, 0.42, 0.71, 2.31);

    // Front grille & bumpers
    addMesh(bodyGroup, new THREE.BoxGeometry(1.98, 0.2, 0.18), darkTrimMat, 0, 0.42, 2.22);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.98, 0.2, 0.18), darkTrimMat, 0, 0.42, -2.22);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.9, 0.24, 0.08), darkTrimMat, 0, 0.68, 2.22);

    // Emergency Roof Lightbar (Flashing Red & Blue!)
    const lbGroup = new THREE.Group();
    lbGroup.position.set(0, 1.56, -0.02);
    addMesh(lbGroup, new THREE.BoxGeometry(1.26, 0.08, 0.24), darkTrimMat, 0, 0, 0);
    addMesh(lbGroup, new THREE.BoxGeometry(0.28, 0.14, 0.22), whitePaint, 0, 0.08, 0);

    const redMat = matStd(0xff2238, {
      roughness: 0.1,
      emissive: 0xff1128,
      emissiveIntensity: 2.2,
    });
    const blueMat = matStd(0x1f7aff, {
      roughness: 0.1,
      emissive: 0x0f6bff,
      emissiveIntensity: 2.2,
    });
    addMesh(lbGroup, new THREE.BoxGeometry(0.46, 0.15, 0.22), redMat, 0.37, 0.09, 0);
    addMesh(lbGroup, new THREE.BoxGeometry(0.46, 0.15, 0.22), blueMat, -0.37, 0.09, 0);

    const redHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff2238,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const blueHaloMat = new THREE.MeshBasicMaterial({
      color: 0x2288ff,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const redHalo = addMesh(lbGroup, new THREE.SphereGeometry(0.36, 10, 8), redHaloMat, 0.37, 0.12, 0);
    const blueHalo = addMesh(lbGroup, new THREE.SphereGeometry(0.36, 10, 8), blueHaloMat, -0.37, 0.12, 0);
    redHalo.castShadow = false;
    blueHalo.castShadow = false;
    bodyGroup.add(lbGroup);

    lightbar = { redMat, blueMat, redHalo, blueHalo, phase: 0 };

    const lights = addLightPair(bodyGroup, 0.68, 0.68, 2.24, -2.24, 0xeef8ff);
    headlightMats = lights.headlightMats;
    taillightMats = lights.taillightMats;
    headlightCones = lights.headlightCones;
  } else if (kind === "hamborghini") {
    // Ham-Borghini Coupe: sleek metallic pink/magenta wedge supercar + rear GT spoiler + neon underglow!
    wheelRadius = 0.36;
    wheelWidth = 0.32;
    wheelX = 1.02;
    wheelZFront = 1.42;
    wheelZRear = -1.38;
    rimColor = 0xffd75e;

    const pinkMeta = matStd(0xff369b, { roughness: 0.18, metalness: 0.72 });
    const carbonMat = matStd(0x181920, { roughness: 0.36, metalness: 0.55 });

    // Low aerodynamic wedge chassis
    addMesh(bodyGroup, new THREE.BoxGeometry(2.08, 0.42, 4.58), pinkMeta, 0, 0.48, 0);
    // Aggressive sloped nose cone
    addMesh(bodyGroup, new THREE.BoxGeometry(1.96, 0.24, 1.55), pinkMeta, 0, 0.66, 1.48, 0.18, 0, 0);
    // Muscular rear engine haunches & glass louvers
    addMesh(bodyGroup, new THREE.BoxGeometry(2.06, 0.34, 1.5), pinkMeta, 0, 0.74, -1.42, -0.06, 0, 0);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.18, 0.12, 1.12), carbonMat, 0, 0.92, -1.35, -0.08, 0, 0);

    // Swept teardrop fighter-jet canopy!
    const cabin = addMesh(bodyGroup, new THREE.BoxGeometry(1.56, 0.4, 1.65), glassMat, 0, 0.94, 0.08);
    cabin.scale.set(1, 1, 1);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.52, 0.08, 1.3), pinkMeta, 0, 1.14, -0.02);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.5, 0.44, 0.12), glassMat, 0, 0.92, 0.98, -0.78, 0, 0);

    // Side air intakes
    addMesh(bodyGroup, new THREE.BoxGeometry(0.16, 0.26, 0.92), carbonMat, 1.04, 0.54, -0.52);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.16, 0.26, 0.92), carbonMat, -1.04, 0.54, -0.52);

    // Front splitter & rear diffuser with quad exhausts
    addMesh(bodyGroup, new THREE.BoxGeometry(2.14, 0.07, 0.45), carbonMat, 0, 0.24, 2.22);
    addMesh(bodyGroup, new THREE.BoxGeometry(2.0, 0.18, 0.22), carbonMat, 0, 0.32, -2.26);
    for (const ex of [-0.48, -0.24, 0.24, 0.48]) {
      addMesh(bodyGroup, new THREE.CylinderGeometry(0.06, 0.06, 0.18, 10), chromeMat, ex, 0.34, -2.35, Math.PI / 2, 0, 0);
    }

    // Towering Carbon GT Rear Wing Spoiler!
    addMesh(bodyGroup, new THREE.BoxGeometry(0.08, 0.46, 0.26), carbonMat, -0.68, 1.04, -2.02, -0.14, 0, 0);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.08, 0.46, 0.26), carbonMat, 0.68, 1.04, -2.02, -0.14, 0, 0);
    addMesh(bodyGroup, new THREE.BoxGeometry(2.14, 0.07, 0.38), carbonMat, 0, 1.28, -2.1, 0.08, 0, 0);
    // Pink endplates
    addMesh(bodyGroup, new THREE.BoxGeometry(0.05, 0.26, 0.46), pinkMeta, -1.07, 1.26, -2.1);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.05, 0.26, 0.46), pinkMeta, 1.07, 1.26, -2.1);

    // Glowing Hot-Pink Neon Underglow!
    underglowMat = new THREE.MeshBasicMaterial({
      color: 0xff2ec4,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const underglow = addMesh(bodyGroup, new THREE.PlaneGeometry(2.35, 4.4), underglowMat, 0, 0.07, 0, -Math.PI / 2, 0, 0);
    underglow.castShadow = false;
    underglow.receiveShadow = false;

    const lights = addLightPair(bodyGroup, 0.72, 0.54, 2.28, -2.3, 0xdff8ff);
    headlightMats = lights.headlightMats;
    taillightMats = lights.taillightMats;
    headlightCones = lights.headlightCones;
  } else if (kind === "cheddar_van") {
    // Cheddar Corp Getaway Van: boxy cheese-yellow van with Swiss-cheese spots & roof rack!
    wheelRadius = 0.42;
    wheelWidth = 0.3;
    wheelX = 1.02;
    wheelZFront = 1.56;
    wheelZRear = -1.5;
    rimColor = 0xc5ccd6;

    const yellowMat = matStd(0xf2c12e, { roughness: 0.42, metalness: 0.14 });
    const sideTex = getCheddarVanTexture();
    const sideMat = matStd(0xffffff, { map: sideTex, roughness: 0.44, metalness: 0.12 });

    // Main boxy cargo van hull with Swiss-cheese livery on both sides!
    const vanBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.48, 4.86), [
      sideMat,
      sideMat,
      yellowMat,
      darkTrimMat,
      yellowMat,
      yellowMat,
    ]);
    vanBody.position.set(0, 1.18, -0.05);
    bodyGroup.add(vanBody);

    // Recessed nose hood & windshield
    addMesh(bodyGroup, new THREE.BoxGeometry(2.04, 0.62, 0.52), yellowMat, 0, 0.74, 2.38);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.88, 0.64, 0.12), glassMat, 0, 1.46, 2.34, -0.22, 0, 0);
    // Side cab windows
    addMesh(bodyGroup, new THREE.BoxGeometry(2.14, 0.56, 0.92), glassMat, 0, 1.46, 1.62);
    // Rear double cargo door seam & handles
    addMesh(bodyGroup, new THREE.BoxGeometry(0.05, 1.32, 0.04), darkTrimMat, 0, 1.18, -2.49);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.14, 0.06, 0.06), darkTrimMat, -0.18, 1.15, -2.5);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.14, 0.06, 0.06), darkTrimMat, 0.18, 1.15, -2.5);

    // Heavy black bumpers & grille
    addMesh(bodyGroup, new THREE.BoxGeometry(2.16, 0.24, 0.22), darkTrimMat, 0, 0.44, 2.62);
    addMesh(bodyGroup, new THREE.BoxGeometry(2.16, 0.24, 0.22), darkTrimMat, 0, 0.44, -2.52);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.1, 0.3, 0.08), darkTrimMat, 0, 0.78, 2.64);

    // Steel Roof Rack + Suspicious Strapped Cheddar Crates!
    const rackMat = matStd(0x2a2e38, { roughness: 0.4, metalness: 0.72 });
    addMesh(bodyGroup, new THREE.BoxGeometry(1.9, 0.06, 3.1), rackMat, 0, 1.98, -0.45);
    for (const side of [-0.92, 0.92]) {
      addMesh(bodyGroup, new THREE.BoxGeometry(0.06, 0.16, 3.12), rackMat, side, 2.04, -0.45);
    }
    // Suspicious cheese crates on roof rack!
    const crateMat = matStd(0xc98a3b, { roughness: 0.75 });
    addMesh(bodyGroup, new THREE.BoxGeometry(0.82, 0.42, 0.88), crateMat, -0.32, 2.2, -0.95);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.72, 0.34, 0.76), matStd(0x3a4352, { roughness: 0.45, metalness: 0.5 }), 0.4, 2.16, -0.15);

    const lights = addLightPair(bodyGroup, 0.74, 0.76, 2.66, -2.52, 0xfff0c2);
    headlightMats = lights.headlightMats;
    taillightMats = lights.taillightMats;
    headlightCones = lights.headlightCones;
  } else if (kind === "taxi") {
    // Porksville Cab: classic yellow taxi with glowing roof "TAXI" light & checker stripe!
    const taxiYellow = matStd(0xffc815, { roughness: 0.32, metalness: 0.22 });
    const sideTex = getTaxiSideTexture();
    const sideMat = matStd(0xffffff, { map: sideTex, roughness: 0.34, metalness: 0.18 });

    // Lower sedan body with checkered side livery
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 4.38), [
      sideMat,
      sideMat,
      taxiYellow,
      darkTrimMat,
      taxiYellow,
      taxiYellow,
    ]);
    lowerBody.position.set(0, 0.62, 0);
    bodyGroup.add(lowerBody);

    // Hood & trunk
    addMesh(bodyGroup, new THREE.BoxGeometry(1.86, 0.16, 1.28), taxiYellow, 0, 0.94, 1.46, 0.05, 0, 0);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.86, 0.16, 1.04), taxiYellow, 0, 0.94, -1.58, -0.03, 0, 0);

    // Classic yellow taxi cabin & windows
    addMesh(bodyGroup, new THREE.BoxGeometry(1.7, 0.54, 1.92), glassMat, 0, 1.18, -0.1);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.74, 0.09, 1.84), taxiYellow, 0, 1.47, -0.1);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.64, 0.56, 0.12), glassMat, 0, 1.16, 0.88, -0.44, 0, 0);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.64, 0.52, 0.12), glassMat, 0, 1.16, -1.08, 0.42, 0, 0);

    // Chrome bumpers & grille
    addMesh(bodyGroup, new THREE.BoxGeometry(1.98, 0.18, 0.18), chromeMat, 0, 0.42, 2.2);
    addMesh(bodyGroup, new THREE.BoxGeometry(1.98, 0.18, 0.18), chromeMat, 0, 0.42, -2.2);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.95, 0.24, 0.08), darkTrimMat, 0, 0.68, 2.2);

    // Glowing Roof "TAXI" Light Sign!
    const signTex = getTaxiRoofSignTexture();
    const signFaceMat = matStd(0xffffff, {
      map: signTex,
      roughness: 0.2,
      emissive: 0xffe45e,
      emissiveIntensity: 0.95,
    });
    const signSideMat = matStd(0xffdc40, {
      roughness: 0.25,
      emissive: 0xffc820,
      emissiveIntensity: 0.6,
    });
    const taxiSign = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.28), [
      signSideMat,
      signSideMat,
      signSideMat,
      darkTrimMat,
      signFaceMat,
      signFaceMat,
    ]);
    taxiSign.position.set(0, 1.62, 0.02);
    bodyGroup.add(taxiSign);

    const lights = addLightPair(bodyGroup, 0.68, 0.68, 2.22, -2.22, 0xfff5cc);
    headlightMats = lights.headlightMats;
    taillightMats = lights.taillightMats;
    headlightCones = lights.headlightCones;
  } else {
    // THE FLOPPERMOBILE: hilarious glowing orange fish-shaped convertible
    // with sculpted tail-fin spoiler, googly-eye headlights & flapping side fins!
    wheelRadius = 0.37;
    wheelWidth = 0.3;
    wheelX = 0.98;
    wheelZFront = 1.42;
    wheelZRear = -1.36;
    rimColor = 0xffdf4f;

    const scaleTex = getFlopperCarTexture();
    const fishHullMat = matStd(0xff7b1c, {
      map: scaleTex,
      roughness: 0.16,
      metalness: 0.22,
      emissive: 0x451500,
      emissiveIntensity: 0.28,
    });
    const goldFinMat = matStd(0xffc83d, {
      roughness: 0.18,
      metalness: 0.35,
      emissive: 0x6b3200,
      emissiveIntensity: 0.28,
      side: THREE.DoubleSide,
    });
    const interiorMat = matStd(0x1f283d, { roughness: 0.72 });
    const seatMat = matStd(0xffe066, { roughness: 0.55 });

    // Sculpted chubby orange fish convertible hull!
    const hull = addMesh(bodyGroup, new THREE.SphereGeometry(1.12, 24, 18), fishHullMat, 0, 0.72, 0.08);
    hull.scale.set(0.92, 0.52, 2.12);

    // Lower rocker sill
    addMesh(bodyGroup, new THREE.BoxGeometry(1.76, 0.32, 3.6), fishHullMat, 0, 0.44, 0.05);

    // Open-top convertible cockpit recess with golden bucket seats & steering wheel!
    addMesh(bodyGroup, new THREE.BoxGeometry(1.38, 0.26, 1.56), interiorMat, 0, 0.96, -0.1);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.46, 0.54, 0.24), seatMat, -0.34, 1.16, -0.58, -0.18, 0, 0);
    addMesh(bodyGroup, new THREE.BoxGeometry(0.46, 0.54, 0.24), seatMat, 0.34, 1.16, -0.58, -0.18, 0, 0);
    // Steering wheel
    addMesh(bodyGroup, new THREE.TorusGeometry(0.17, 0.028, 8, 16), darkTrimMat, 0.32, 1.15, 0.46, -0.5, 0, 0);

    // Curved bubble roadster windshield!
    const windMat = matStd(0x7beeff, {
      roughness: 0.06,
      metalness: 0.4,
      emissive: 0x0b4c5e,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.62,
    });
    addMesh(bodyGroup, new THREE.BoxGeometry(1.48, 0.38, 0.09), windMat, 0, 1.24, 0.78, -0.68, 0, 0);

    // Open fish O-mouth front grille!
    addMesh(bodyGroup, new THREE.TorusGeometry(0.32, 0.09, 10, 20), matStd(0xffa07a, { roughness: 0.25 }), 0, 0.62, 2.34);
    addMesh(bodyGroup, new THREE.CircleGeometry(0.29, 16), matStd(0x280610, { roughness: 0.85 }), 0, 0.62, 2.32);

    // HUGE PROTRUDING GOOGLY-EYE HEADLIGHTS!
    const eyeWhiteMat = matStd(0xffffff, {
      roughness: 0.08,
      emissive: 0xfff8dc,
      emissiveIntensity: 0.95,
    });
    const pupilMat = matStd(0x0b0c12, { roughness: 0.1 });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff5c0,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.68, 1.04, 1.94);
      addMesh(eyeGroup, new THREE.SphereGeometry(0.26, 16, 14), eyeWhiteMat);
      addMesh(eyeGroup, new THREE.SphereGeometry(0.115, 12, 10), pupilMat, side * 0.04, side * 0.02, 0.21);
      bodyGroup.add(eyeGroup);

      const cone = addMesh(
        bodyGroup,
        new THREE.ConeGeometry(0.98, 6.0, 12, 1, true),
        beamMat,
        side * 0.68,
        0.88,
        4.95,
        -Math.PI / 2 + 0.06,
        0,
        0
      );
      cone.castShadow = false;
      cone.receiveShadow = false;
      headlightCones.push(cone);
    }
    headlightMats = [eyeWhiteMat];

    // Glowing rear taillights
    const tailMat = matStd(0xff2a3c, {
      roughness: 0.15,
      emissive: 0xff1122,
      emissiveIntensity: 0.75,
    });
    addMesh(bodyGroup, new THREE.SphereGeometry(0.14, 10, 8), tailMat, -0.58, 0.74, -2.14);
    addMesh(bodyGroup, new THREE.SphereGeometry(0.14, 10, 8), tailMat, 0.58, 0.74, -2.14);
    taillightMats = [tailMat];

    // Sculpted Dorsal Fin on hood!
    const dorsalShape = new THREE.Shape();
    dorsalShape.moveTo(0, 0);
    dorsalShape.quadraticCurveTo(0.28, 0.44, 0.72, 0.24);
    dorsalShape.lineTo(0.62, 0);
    dorsalShape.closePath();
    const dorsalGeo = new THREE.ExtrudeGeometry(dorsalShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    addMesh(bodyGroup, dorsalGeo, goldFinMat, -0.03, 1.12, 1.56, 0, Math.PI / 2, 0);

    // Sculpted Sweeping Rear Tail-Fin Spoiler (wiggles slightly at speed!)
    const tailFinPivot = new THREE.Group();
    tailFinPivot.position.set(0, 0.88, -2.15);
    const upperTail = addMesh(tailFinPivot, new THREE.ConeGeometry(0.32, 1.05, 8), goldFinMat, 0, 0.42, -0.38, -Math.PI / 2 + 0.62, 0, 0);
    upperTail.scale.set(0.22, 1, 1.1);
    const lowerTail = addMesh(tailFinPivot, new THREE.ConeGeometry(0.26, 0.75, 8), goldFinMat, 0, -0.18, -0.32, -Math.PI / 2 - 0.5, 0, 0);
    lowerTail.scale.set(0.22, 1, 1.0);
    bodyGroup.add(tailFinPivot);

    // Articulated Flapping Side Pectoral Fins!
    const makeSideFin = (side) => {
      const p = new THREE.Group();
      p.position.set(side * 1.0, 0.72, 0.28);
      const fin = addMesh(
        p,
        new THREE.SphereGeometry(0.42, 12, 10),
        goldFinMat,
        side * 0.32,
        0,
        -0.14,
        0.1,
        side * -0.45,
        side * -0.2
      );
      fin.scale.set(1.25, 0.14, 0.62);
      bodyGroup.add(p);
      return p;
    };
    const leftFin = makeSideFin(1);
    const rightFin = makeSideFin(-1);
    flopperFins = { leftFin, rightFin, tailFinPivot, phase: 0 };

    // Subtle warm golden aquatic underglow!
    underglowMat = new THREE.MeshBasicMaterial({
      color: 0xffaa22,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ug = addMesh(bodyGroup, new THREE.PlaneGeometry(2.2, 4.1), underglowMat, 0, 0.08, 0, -Math.PI / 2, 0, 0);
    ug.castShadow = false;
    ug.receiveShadow = false;
  }

  // Build 4 Spinning / Front-Steering Wheels!
  const wheelCoords = [
    { x: wheelX, z: wheelZFront, isFront: true },
    { x: -wheelX, z: wheelZFront, isFront: true },
    { x: wheelX, z: wheelZRear, isFront: false },
    { x: -wheelX, z: wheelZRear, isFront: false },
  ];
  const wheels = [];
  for (const wc of wheelCoords) {
    const w = buildWheel(wheelRadius, wheelWidth, rimColor);
    w.pivot.position.set(wc.x, wheelRadius, wc.z);
    mesh.add(w.pivot);
    wheels.push({
      pivot: w.pivot,
      spinMesh: w.spinMesh,
      radius: wheelRadius,
      isFront: wc.isFront,
    });
  }

  // Enable shadow casting & receiving across all solid body/wheel meshes (not translucent cones/halos)
  mesh.traverse((child) => {
    if (child.isMesh) {
      const isEffect = child.material && child.material.depthWrite === false;
      child.castShadow = !isEffect;
      child.receiveShadow = !isEffect;
    }
  });

  return {
    mesh,
    bodyGroup,
    wheels,
    lightbar,
    headlightMats,
    taillightMats,
    headlightCones,
    underglowMat,
    flopperFins,
  };
}

// ---------------------------------------------------------------------------
// Vehicle Factory: createVehicle(kind, x, z, yaw)
// ---------------------------------------------------------------------------

export function createVehicle(kind = "cruiser", x = 0, z = 0, yaw = 0) {
  const k = VEHICLE_SPECS[kind] ? kind : "cruiser";
  const spec = VEHICLE_SPECS[k];
  const built = buildVehicleModel(k, spec);

  built.mesh.position.set(x, 0, z);
  built.mesh.rotation.y = yaw;

  return {
    kind: k,
    name: spec.name,
    mesh: built.mesh,
    bodyGroup: built.bodyGroup,
    x,
    y: 0,
    z,
    yaw,
    speed: 0,
    steer: 0,
    vx: 0,
    vz: 0,
    wheels: built.wheels,
    lightbar: built.lightbar,
    headlightMats: built.headlightMats,
    taillightMats: built.taillightMats,
    headlightCones: built.headlightCones,
    underglowMat: built.underglowMat,
    flopperFins: built.flopperFins,
    sirenOn: k === "cruiser",
    driver: null,
    spec,
    isChaseTarget: false,
    stunTimer: 0,
    ramSlowTimer: 0,
    chaseWaypointIdx: 0,
    _stuckTimer: 0,
    _unstuckTimer: 0,
    _prevSirenInput: false,
  };
}

// ---------------------------------------------------------------------------
// Arcade Driving Physics & Visual Updater: stepVehicle(v, input, dt, world, isNight)
// ---------------------------------------------------------------------------

function clamp(val, lo, hi) {
  return Math.max(lo, Math.min(hi, val));
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function stepVehicle(v, input = {}, dt = 0.016, world = null, isNight = false) {
  if (!v) return;
  const step = clamp(dt || 0.016, 0, 0.1);
  const spec = v.spec || VEHICLE_SPECS[v.kind] || VEHICLE_SPECS.cruiser;
  const inp = input || {};

  // Parse controls flexibly (supports numeric throttle/brake/steer or booleans)
  let throttle = typeof inp.throttle === "number" ? clamp(inp.throttle, -1, 1) : inp.throttle ? 1 : 0;
  let brake = typeof inp.brake === "number" ? clamp(inp.brake, 0, 1) : inp.brake ? 1 : 0;
  const rawSteer = typeof inp.steer === "number" ? clamp(inp.steer, -1, 1) : 0;
  const handbrake = Boolean(inp.handbrake);
  const boost = Boolean(inp.boost) && throttle > 0.1 && !handbrake;

  // Siren toggle support (rising edge on boolean `inp.siren` or `inp.sirenToggle`)
  const sirenKey = Boolean(inp.siren || inp.sirenToggle);
  if (sirenKey && !v._prevSirenInput) {
    v.sirenOn = !v.sirenOn;
  }
  v._prevSirenInput = sirenKey;

  // Decay stun / ram slow timers
  if (v.stunTimer > 0) v.stunTimer = Math.max(0, v.stunTimer - step);
  if (v.ramSlowTimer > 0) v.ramSlowTimer = Math.max(0, v.ramSlowTimer - step);

  // Smooth steering angle response
  const steerLerp = clamp(step * 10, 0, 1);
  v.steer += (rawSteer - v.steer) * steerLerp;

  // Compute target acceleration / braking / boost
  const boostMult = boost ? spec.boostMult || 1.32 : 1.0;
  const slowFactor = v.stunTimer > 0 ? 0.38 : v.ramSlowTimer > 0 ? 0.55 : 1.0;
  const maxFwd = spec.maxSpeed * boostMult * slowFactor;
  const maxRev = (spec.reverseSpeed || 10) * slowFactor;

  let accel = 0;
  const isBrakingVisual = brake > 0.1 || handbrake || (throttle < -0.1 && v.speed > 1.0);

  if (handbrake) {
    // Tight arcade drift handbrake
    const hbDecel = spec.brakeDecel * 0.95;
    if (Math.abs(v.speed) <= hbDecel * step) v.speed = 0;
    else v.speed -= Math.sign(v.speed) * hbDecel * step;
  } else if (brake > 0.05) {
    if (v.speed > 0.6) {
      accel = -spec.brakeDecel * brake;
    } else {
      // Smoothly reverse when holding brake at low/zero speed
      accel = -spec.accel * 0.72 * brake;
    }
  } else if (throttle > 0.05) {
    accel = spec.accel * (boost ? 1.55 : 1.0) * throttle;
  } else if (throttle < -0.05) {
    if (v.speed > 0.6) {
      accel = spec.brakeDecel * throttle; // Braking from forward motion
    } else {
      accel = spec.accel * 0.72 * throttle; // Reversing
    }
  } else {
    // Natural rolling coast friction
    const drag = Math.abs(v.speed) > 0.2 ? 6.5 : 14.0;
    if (Math.abs(v.speed) <= drag * step) v.speed = 0;
    else v.speed -= Math.sign(v.speed) * drag * step;
  }

  v.speed = clamp(v.speed + accel * step, -maxRev, maxFwd);

  // Crisp arcade yaw turning (scales smoothly with speed so you don't spin in place!)
  const absSpd = Math.abs(v.speed);
  if (absSpd > 0.15) {
    const speedFactor = clamp(absSpd / 6.5, 0.25, 1.0);
    const highSpeedStability = clamp(1.08 - absSpd / (spec.maxSpeed * 2.6), 0.62, 1.0);
    const driftBonus = handbrake ? 1.42 : 1.0;
    const reverseSign = v.speed >= 0 ? 1 : -1;
    v.yaw = wrapAngle(
      v.yaw + v.steer * spec.turnRate * speedFactor * highSpeedStability * driftBonus * reverseSign * step
    );
  }

  // Forward direction vector (+Z forward -> fx = sin(yaw), fz = cos(yaw))
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);

  // Subtle arcade lateral grip + handbrake drift slide!
  const targetVx = fx * v.speed;
  const targetVz = fz * v.speed;
  const grip = handbrake ? 3.2 : 9.5;
  const gripAlpha = clamp(step * grip, 0, 1);
  v.vx += (targetVx - v.vx) * gripAlpha;
  v.vz += (targetVz - v.vz) * gripAlpha;

  let nextX = v.x + v.vx * step;
  let nextZ = v.z + v.vz * step;

  // Smooth wall/obstacle collision sliding via world.resolveCircleCollisions so cars NEVER get wedged!
  if (world && typeof world.resolveCircleCollisions === "function") {
    const rad = spec.radius || 2.05;
    const probe = { x: nextX, y: v.y || 0, z: nextZ };
    const res = world.resolveCircleCollisions(probe, rad, false);
    const outX = res && typeof res.x === "number" ? res.x : probe.x;
    const outZ = res && typeof res.z === "number" ? res.z : probe.z;
    const pushX = outX - nextX;
    const pushZ = outZ - nextZ;
    const pushLen = Math.hypot(pushX, pushZ);
    if (pushLen > 1e-4) {
      nextX = outX;
      nextZ = outZ;
      // Project velocity onto wall tangent for buttery-smooth wall sliding!
      const nx = pushX / pushLen;
      const nz = pushZ / pushLen;
      const vn = v.vx * nx + v.vz * nz;
      if (vn < 0) {
        v.vx -= vn * nx * 1.15;
        v.vz -= vn * nz * 1.15;
        // Retain tangential sliding speed along car's heading so player glides past curbs!
        const slideSpeed = v.vx * fx + v.vz * fz;
        v.speed = slideSpeed * 0.85;
        // Gently deflect yaw slightly away from wall so you never nose-lock straight into a building!
        const cross = fx * nz - fz * nx;
        v.yaw = wrapAngle(v.yaw + Math.sign(cross || 1) * Math.min(0.18, pushLen * 0.45));
      }
    }
  }

  v.x = nextX;
  v.z = nextZ;
  v.y =
    world && typeof world.getGroundY === "function"
      ? world.getGroundY(v.x, v.z, false)
      : world && typeof world.getGroundHeight === "function"
      ? world.getGroundHeight(v.x, v.z)
      : 0;

  // Update Three.js transform
  v.mesh.position.set(v.x, v.y, v.z);
  v.mesh.rotation.y = v.yaw;

  // Juicy arcade suspension pitch (squat on accel, dive on brake) & body roll on turns!
  if (v.bodyGroup) {
    const targetPitch = clamp(-accel * 0.0022 + (boost ? -0.035 : 0), -0.06, 0.065);
    const targetRoll = clamp(v.steer * (v.speed / spec.maxSpeed) * (handbrake ? 0.12 : 0.075), -0.14, 0.14);
    const suspLerp = clamp(step * 10, 0, 1);
    v.bodyGroup.rotation.x += (targetPitch - v.bodyGroup.rotation.x) * suspLerp;
    v.bodyGroup.rotation.z += (targetRoll - v.bodyGroup.rotation.z) * suspLerp;
  }

  // Front wheel steering visual + 4-wheel spin!
  if (Array.isArray(v.wheels)) {
    const frontSteerAngle = v.steer * 0.46;
    for (let i = 0; i < v.wheels.length; i++) {
      const w = v.wheels[i];
      if (w.isFront && w.pivot) {
        w.pivot.rotation.y = frontSteerAngle;
      }
      if (w.spinMesh) {
        w.spinMesh.rotation.x += (v.speed * step) / (w.radius || 0.38);
      }
    }
  }

  // Flashing Police Roof Lightbar!
  if (v.lightbar) {
    const lb = v.lightbar;
    if (v.sirenOn) {
      lb.phase = (lb.phase || 0) + step * 14;
      const redActive = Math.sin(lb.phase) >= 0;
      const pulse = 0.55 + 0.45 * Math.abs(Math.sin(lb.phase * 2));
      lb.redMat.emissiveIntensity = redActive ? 3.2 * pulse : 0.15;
      lb.blueMat.emissiveIntensity = !redActive ? 3.2 * pulse : 0.15;
      if (lb.redHalo) {
        lb.redHalo.visible = redActive;
        lb.redHalo.scale.setScalar(0.9 + pulse * 0.4);
      }
      if (lb.blueHalo) {
        lb.blueHalo.visible = !redActive;
        lb.blueHalo.scale.setScalar(0.9 + pulse * 0.4);
      }
    } else {
      lb.redMat.emissiveIntensity = 0.18;
      lb.blueMat.emissiveIntensity = 0.18;
      if (lb.redHalo) lb.redHalo.visible = false;
      if (lb.blueHalo) lb.blueHalo.visible = false;
    }
  }

  // Headlights auto-brighten at night & brake lights flare when braking!
  const headEmissive = isNight ? 2.4 : 0.75;
  const coneOpacity = isNight ? 0.22 : 0.045;
  if (Array.isArray(v.headlightMats)) {
    for (const m of v.headlightMats) m.emissiveIntensity = headEmissive;
  }
  if (Array.isArray(v.headlightCones)) {
    for (const cone of v.headlightCones) {
      cone.visible = isNight || Math.abs(v.speed) > 0.5;
      if (cone.material) cone.material.opacity = coneOpacity;
    }
  }
  if (Array.isArray(v.taillightMats)) {
    const tailEmissive = isBrakingVisual ? 3.0 : isNight ? 1.15 : 0.45;
    for (const m of v.taillightMats) m.emissiveIntensity = tailEmissive;
  }

  // Neon underglow glows brighter at night & pulses on boost!
  if (v.underglowMat) {
    v.underglowMat.opacity = (isNight ? 0.68 : 0.35) + (boost ? 0.25 : 0);
  }

  // The Floppermobile: flapping side pectoral fins & wiggling tail spoiler!
  if (v.flopperFins) {
    const f = v.flopperFins;
    const flapSpeed = 5.5 + Math.abs(v.speed) * 0.75 + (boost ? 10 : 0);
    f.phase = (f.phase || 0) + step * flapSpeed;
    const amp = 0.22 + clamp(Math.abs(v.speed) / spec.maxSpeed, 0, 1) * 0.42;
    if (f.leftFin) f.leftFin.rotation.z = Math.sin(f.phase) * amp;
    if (f.rightFin) f.rightFin.rotation.z = -Math.sin(f.phase) * amp;
    if (f.tailFinPivot) {
      f.tailFinPivot.rotation.y = Math.sin(f.phase * 0.9) * (amp * 0.65) - v.steer * 0.25;
    }
  }
}

// ---------------------------------------------------------------------------
// AI Chase Path-Following Driver for Mission 7 ("Porksville Chase")
// ---------------------------------------------------------------------------

function readWaypoint(wp) {
  if (!wp) return { x: 0, z: 0 };
  if (Array.isArray(wp)) return { x: wp[0] || 0, z: wp[1] || 0 };
  return { x: wp.x || 0, z: wp.z || 0 };
}

export function stepChaseVehicle(v, waypoints, dt = 0.016, world = null, isNight = false) {
  if (!v) return;
  const step = clamp(dt || 0.016, 0, 0.1);
  v.isChaseTarget = true;

  if (!Array.isArray(waypoints) || waypoints.length === 0) {
    stepVehicle(v, { throttle: 0.4, steer: 0 }, step, world, isNight);
    return;
  }

  // Pick nearest/current waypoint and advance cleanly around Porksville loop
  let idx = ((v.chaseWaypointIdx || 0) % waypoints.length + waypoints.length) % waypoints.length;
  let target = readWaypoint(waypoints[idx]);
  let dx = target.x - v.x;
  let dz = target.z - v.z;
  let dist = Math.hypot(dx, dz);

  // Advance waypoint when close enough so pathing stays silky-smooth around corners
  if (dist < 10.5) {
    idx = (idx + 1) % waypoints.length;
    v.chaseWaypointIdx = idx;
    target = readWaypoint(waypoints[idx]);
    dx = target.x - v.x;
    dz = target.z - v.z;
    dist = Math.hypot(dx, dz);
  }

  // Desired heading & angular error
  const desiredYaw = Math.atan2(dx, dz);
  let yawErr = wrapAngle(desiredYaw - v.yaw);

  // Comedic swerve when hit by a thrown Flopper!
  if (v.stunTimer > 0) {
    yawErr += Math.sin(v.stunTimer * 12) * 0.55;
  }

  // Unstuck detector: if blocked/rammed into a wall for > 1.2s, briefly reverse & turn out!
  if (Math.abs(v.speed) < 1.2 && v.stunTimer <= 0) {
    v._stuckTimer = (v._stuckTimer || 0) + step;
    if (v._stuckTimer > 1.2) {
      v._unstuckTimer = 0.85;
      v._stuckTimer = 0;
    }
  } else {
    v._stuckTimer = Math.max(0, (v._stuckTimer || 0) - step * 2);
  }

  let aiInput;
  if (v._unstuckTimer > 0) {
    v._unstuckTimer = Math.max(0, v._unstuckTimer - step);
    aiInput = {
      throttle: -0.75,
      brake: 0,
      steer: yawErr >= 0 ? -0.9 : 0.9,
      handbrake: false,
      boost: false,
    };
  } else {
    const steerCmd = clamp(yawErr * 1.45, -1, 1);
    const turnSharpness = Math.abs(yawErr);
    const spec = v.spec || VEHICLE_SPECS.cheddar_van;

    // Exciting, catchable chase target speed (~72% of maxSpeed, slower in sharp corners or when stunned/rammed!)
    let targetSpeed = spec.maxSpeed * 0.74;
    if (turnSharpness > 0.75) targetSpeed *= 0.55;
    else if (turnSharpness > 0.38) targetSpeed *= 0.78;
    if (v.stunTimer > 0) targetSpeed *= 0.34;
    else if (v.ramSlowTimer > 0) targetSpeed *= 0.52;

    let throttleCmd = 0;
    let brakeCmd = 0;
    if (v.speed < targetSpeed - 0.8) {
      throttleCmd = clamp((targetSpeed - v.speed) / 6.5, 0.25, 0.95);
    } else if (v.speed > targetSpeed + 2.2) {
      brakeCmd = clamp((v.speed - targetSpeed) / 10, 0.15, 0.75);
    }

    aiInput = {
      throttle: throttleCmd,
      brake: brakeCmd,
      steer: steerCmd,
      handbrake: turnSharpness > 1.35 && v.speed > 12,
      boost: false,
    };
  }

  stepVehicle(v, aiInput, step, world, isNight);
}
