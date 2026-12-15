import * as THREE from "three";

// ============================================================================
// THE HUNT FOR JOHN PORK — Stylized 3D Characters & Live Flopper Projectiles
// Three.js r147 compatible, zero external assets (100% procedural PBR + Canvas)
// Local +Z = forward, feet rest at y = 0, humanoid height ~ 1.85m
// ============================================================================

export const PROTEST_SIGNS = [
  "FREE JOHN PORK!",
  "TIM CHEESE DID IT",
  "JUSTICE 4 FLOPPER",
  "ANSWER THE CALL",
  "WHERE IS PORK?!",
  "CHEDDAR CORP LIES",
  "BRING BACK THE PORK",
  "NO CHEESE NO PEACE",
];

export const PLAYER_OUTFITS = ["street", "noir", "free_pork", "flopper_king"];

const _texCache = new Map();
let _autoSeed = 1;

function seededRand(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvasTexture(cacheKey, w, h, drawFn, repeatX = 1, repeatY = 1) {
  if (cacheKey && _texCache.has(cacheKey)) return _texCache.get(cacheKey);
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
  if (cacheKey) _texCache.set(cacheKey, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures
// ---------------------------------------------------------------------------

function getPigSkinTexture() {
  return makeCanvasTexture("pig_skin", 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#f7b2b6");
    grad.addColorStop(0.5, "#f4a4a8");
    grad.addColorStop(1, "#ea949a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle rosy cheek blush spots
    const blush = (cx, cy, r, alpha) => {
      const rg = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      rg.addColorStop(0, `rgba(235, 108, 128, ${alpha})`);
      rg.addColorStop(1, "rgba(235, 108, 128, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };
    blush(w * 0.32, h * 0.56, 38, 0.28);
    blush(w * 0.68, h * 0.56, 38, 0.28);

    // Subtle warm freckles & skin micro-texture
    const rnd = seededRand(42069);
    for (let i = 0; i < 120; i++) {
      const fx = rnd() * w;
      const fy = rnd() * h;
      const fr = 0.8 + rnd() * 1.9;
      ctx.fillStyle =
        rnd() > 0.45 ? "rgba(195, 105, 110, 0.22)" : "rgba(255, 224, 226, 0.18)";
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getCheeseCoatTexture() {
  return makeCanvasTexture("cheese_coat", 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#e8bf38";
    ctx.fillRect(0, 0, w, h);

    // Subtle fabric weave
    ctx.strokeStyle = "rgba(180, 132, 20, 0.14)";
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Swiss cheese holes!
    const holes = [
      [38, 42, 16],
      [112, 30, 11],
      [196, 54, 20],
      [68, 118, 22],
      [158, 116, 13],
      [226, 144, 15],
      [34, 198, 14],
      [124, 192, 24],
      [204, 218, 12],
      [88, 240, 10],
    ];
    for (const [cx, cy, r] of holes) {
      const rg = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, r * 0.1, cx, cy, r);
      rg.addColorStop(0, "#b88212");
      rg.addColorStop(0.75, "#c9921c");
      rg.addColorStop(1, "#f5d45e");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getTopSecretTexture() {
  return makeCanvasTexture("top_secret_case", 256, 160, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#505964");
    grad.addColorStop(0.5, "#3a414a");
    grad.addColorStop(1, "#292f36");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Corner reinforcements
    ctx.fillStyle = "#1c2026";
    ctx.fillRect(0, 0, 22, 22);
    ctx.fillRect(w - 22, 0, 22, 22);
    ctx.fillRect(0, h - 22, 22, 22);
    ctx.fillRect(w - 22, h - 22, 22, 22);

    // Red stamped box
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.08);
    ctx.strokeStyle = "#e62e3d";
    ctx.lineWidth = 6;
    ctx.strokeRect(-98, -32, 196, 64);
    ctx.fillStyle = "#ff3b4a";
    ctx.font = "900 28px Impact, Arial Black, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TOP SECRET", 0, -4);
    ctx.fillStyle = "#ffd54f";
    ctx.font = "bold 11px monospace";
    ctx.fillText("CHEDDAR CORP // CLASSIFIED", 0, 19);
    ctx.restore();
  });
}

function getPhoneScreenTexture() {
  return makeCanvasTexture("john_pork_phone", 128, 224, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#101b30");
    bg.addColorStop(1, "#1e122b");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Incoming call text
    ctx.fillStyle = "#9ef6ff";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("INCOMING CALL", w / 2, 26);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 18px sans-serif";
    ctx.fillText("JOHN PORK", w / 2, 48);

    // Pig avatar circle
    ctx.fillStyle = "#f4a4a8";
    ctx.beginPath();
    ctx.arc(w / 2, 102, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e2828a";
    ctx.beginPath();
    ctx.ellipse(w / 2, 109, 14, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a161c";
    ctx.beginPath();
    ctx.arc(w / 2 - 5, 109, 2.5, 0, Math.PI * 2);
    ctx.arc(w / 2 + 5, 109, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1b1c24";
    ctx.beginPath();
    ctx.arc(w / 2 - 11, 95, 3, 0, Math.PI * 2);
    ctx.arc(w / 2 + 11, 95, 3, 0, Math.PI * 2);
    ctx.fill();

    // Decline (red) & Accept (green) buttons
    ctx.fillStyle = "#ff3850";
    ctx.beginPath();
    ctx.arc(36, 178, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#22e66b";
    ctx.beginPath();
    ctx.arc(w - 36, 178, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText("✕", 36, 184);
    ctx.fillText("✓", w - 36, 184);
  });
}

function getFlopperScaleTexture() {
  return makeCanvasTexture("flopper_scales", 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#ff5c08");
    grad.addColorStop(0.42, "#ff7b1c");
    grad.addColorStop(0.75, "#ffae2b");
    grad.addColorStop(1, "#ffe066");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Glossy overlapping fish scales
    ctx.lineWidth = 2.2;
    const rows = 10;
    const cols = 10;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r <= rows; r++) {
      for (let c = -1; c <= cols; c++) {
        const cx = (c + (r % 2 === 0 ? 0 : 0.5)) * cw;
        const cy = r * ch;
        ctx.strokeStyle =
          r < 5 ? "rgba(255, 224, 120, 0.36)" : "rgba(255, 130, 20, 0.28)";
        ctx.beginPath();
        ctx.arc(cx, cy, cw * 0.56, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      }
    }

    // Wet specular shimmer band
    const shine = ctx.createLinearGradient(0, h * 0.18, 0, h * 0.42);
    shine.addColorStop(0, "rgba(255,255,255,0)");
    shine.addColorStop(0.5, "rgba(255,250,210,0.28)");
    shine.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = shine;
    ctx.fillRect(0, h * 0.18, w, h * 0.24);
  });
}

function getFreePorkHoodieTexture() {
  return makeCanvasTexture("free_pork_hoodie", 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#ff4aa0";
    ctx.fillRect(0, 0, w, h);

    // Diagonal streetwear stripes
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    for (let i = -h; i < w + h; i += 28) {
      ctx.fillRect(i, 0, 8, h);
    }

    // Center bold merch print
    ctx.fillStyle = "#181020";
    ctx.fillRect(26, 48, w - 52, 146);
    ctx.strokeStyle = "#ffe45e";
    ctx.lineWidth = 6;
    ctx.strokeRect(26, 48, w - 52, 146);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 38px Impact, Arial Black, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FREE", w / 2, 96);
    ctx.fillStyle = "#ff99c8";
    ctx.font = "900 34px Impact, Arial Black, sans-serif";
    ctx.fillText("JOHN PORK", w / 2, 136);

    // Little snout badge
    ctx.fillStyle = "#f4a4a8";
    ctx.beginPath();
    ctx.ellipse(w / 2, 168, 22, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b1018";
    ctx.beginPath();
    ctx.arc(w / 2 - 7, 168, 4, 0, Math.PI * 2);
    ctx.arc(w / 2 + 7, 168, 4, 0, Math.PI * 2);
    ctx.fill();
  });
}

function getNewsCubeTexture() {
  return makeCanvasTexture("pork_news_7", 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#cc192b";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, 34);
    ctx.fillRect(0, h - 34, w, 34);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 50px Impact, Arial Black, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PORK", w / 2, 104);
    ctx.fillStyle = "#ffd93d";
    ctx.font = "900 44px Impact, Arial Black, sans-serif";
    ctx.fillText("NEWS 7", w / 2, 162);
    ctx.fillStyle = "#141414";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText("LIVE • BREAKING", w / 2, h - 11);
  });
}

function getConspiracyChartTexture() {
  return makeCanvasTexture("conspiracy_chart", 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#e6d8b5";
    ctx.fillRect(0, 0, w, h);

    // Red yarn lines everywhere
    ctx.strokeStyle = "#d92229";
    ctx.lineWidth = 3;
    const pts = [
      [40, 40],
      [210, 56],
      [120, 128],
      [50, 210],
      [212, 198],
      [140, 48],
    ];
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        if ((i + j) % 2 === 0) {
          ctx.beginPath();
          ctx.moveTo(pts[i][0], pts[i][1]);
          ctx.lineTo(pts[j][0], pts[j][1]);
          ctx.stroke();
        }
      }
    }

    // Sticky notes & manic labels
    ctx.fillStyle = "#fff176";
    ctx.fillRect(24, 24, 72, 42);
    ctx.fillRect(160, 174, 78, 46);
    ctx.fillStyle = "#1b1b1b";
    ctx.font = "900 18px sans-serif";
    ctx.fillText("PORK??", 28, 50);
    ctx.fillText("CHEESE!", 164, 202);
    ctx.fillStyle = "#b71c1c";
    ctx.font = "900 22px sans-serif";
    ctx.fillText("WAKE UP!", 74, 134);
  });
}

function getPickleTexture() {
  return makeCanvasTexture("dilly_pickle", 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#2f8f38");
    grad.addColorStop(0.5, "#44b54b");
    grad.addColorStop(1, "#2a8433");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Vertical subtle pickle ridges
    ctx.fillStyle = "rgba(20, 82, 28, 0.2)";
    for (let x = 0; x < w; x += 32) {
      ctx.fillRect(x, 0, 8, h);
    }

    // Iconic pickle bumps
    const rnd = seededRand(777);
    for (let i = 0; i < 42; i++) {
      const bx = rnd() * w;
      const by = rnd() * h;
      const br = 4 + rnd() * 6;
      ctx.fillStyle = "#206927";
      ctx.beginPath();
      ctx.arc(bx + 1.5, by + 1.5, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#69db67";
      ctx.beginPath();
      ctx.arc(bx, by, br * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getSigmaStoneTexture() {
  return makeCanvasTexture("sigma_stone", 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#b6bcc4");
    grad.addColorStop(0.5, "#8e949d");
    grad.addColorStop(1, "#696f78");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Chiseled dramatic lighting lines
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(0, 22, w, 18);
    ctx.fillStyle = "rgba(20, 22, 26, 0.22)";
    ctx.fillRect(0, h * 0.56, w, 24);
  });
}

function makeProtestSignTexture(text) {
  const clean = String(text || "FREE JOHN PORK!").trim().toUpperCase();
  return makeCanvasTexture(
    `protest_sign:${clean}`,
    512,
    320,
    (ctx, w, h) => {
      // Warm posterboard
      ctx.fillStyle = "#fff9e8";
      ctx.fillRect(0, 0, w, h);

      // Bold hand-drawn border
      ctx.strokeStyle = "#e6244b";
      ctx.lineWidth = 18;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.strokeStyle = "#1a1a24";
      ctx.lineWidth = 4;
      ctx.strokeRect(28, 28, w - 56, h - 56);

      // Word-wrap into 1-3 punchy lines
      const words = clean.split(/\s+/);
      const lines = [];
      let cur = "";
      for (const word of words) {
        if (!cur) {
          cur = word;
        } else if ((cur + " " + word).length <= 13) {
          cur += " " + word;
        } else {
          lines.push(cur);
          cur = word;
        }
      }
      if (cur) lines.push(cur);

      const fontSize = lines.length === 1 ? 66 : lines.length === 2 ? 60 : 48;
      ctx.font = `900 ${fontSize}px Impact, "Arial Black", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const lineH = fontSize * 1.16;
      const startY = h / 2 - ((lines.length - 1) * lineH) / 2;

      lines.forEach((line, idx) => {
        const y = startY + idx * lineH;
        // Slight marker drop shadow
        ctx.fillStyle = "#ffd54f";
        ctx.fillText(line, w / 2 + 4, y + 4);
        ctx.fillStyle = idx % 2 === 0 ? "#181822" : "#d91644";
        ctx.fillText(line, w / 2, y);
      });
    }
  );
}

// ---------------------------------------------------------------------------
// Material & Geometry Helpers
// ---------------------------------------------------------------------------

function matStd(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.62,
    metalness: opts.metalness !== undefined ? opts.metalness : 0.08,
    map: opts.map || null,
    emissive: opts.emissive !== undefined ? opts.emissive : 0x000000,
    emissiveIntensity: opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0,
    transparent: Boolean(opts.transparent),
    opacity: opts.opacity !== undefined ? opts.opacity : 1,
    side: opts.side !== undefined ? opts.side : THREE.FrontSide,
  });
}

function enableShadows(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return obj;
}

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------------------
// Reusable Accessory & Sub-Model Builders
// ---------------------------------------------------------------------------

function buildStunStarsRing() {
  const ring = new THREE.Group();
  ring.visible = false;
  const starMat = matStd(0xffdf38, {
    roughness: 0.25,
    metalness: 0.55,
    emissive: 0xffaa00,
    emissiveIntensity: 0.55,
  });
  const orbitMat = matStd(0x88f4ff, {
    roughness: 0.2,
    emissive: 0x38d9ff,
    emissiveIntensity: 0.5,
    transparent: true,
    opacity: 0.65,
  });
  addMesh(ring, new THREE.TorusGeometry(0.32, 0.015, 8, 28), orbitMat, 0, 0, 0, Math.PI / 2, 0, 0);

  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), starMat);
    star.position.set(Math.cos(ang) * 0.32, 0.02, Math.sin(ang) * 0.32);
    star.scale.set(1, 1.3, 0.45);
    ring.add(star);
  }
  return ring;
}

function buildFedora(color = 0x22222c, bandColor = 0x6b2fa0) {
  const hat = new THREE.Group();
  const feltMat = matStd(color, { roughness: 0.78 });
  const bandMat = matStd(bandColor, { roughness: 0.45 });
  // Brim
  const brim = addMesh(hat, new THREE.CylinderGeometry(0.32, 0.33, 0.028, 22), feltMat, 0, 0, 0);
  brim.scale.set(0.95, 1, 1.12);
  // Crown
  const crown = addMesh(hat, new THREE.CylinderGeometry(0.17, 0.21, 0.17, 18), feltMat, 0, 0.09, -0.01);
  crown.scale.set(0.96, 1, 1.08);
  // Ribbon band
  const band = addMesh(hat, new THREE.CylinderGeometry(0.203, 0.213, 0.042, 18), bandMat, 0, 0.032, -0.01);
  band.scale.set(0.97, 1, 1.09);
  return hat;
}

function buildPoliceCap(color = 0x162447) {
  const cap = new THREE.Group();
  const navyMat = matStd(color, { roughness: 0.65 });
  const visorMat = matStd(0x111319, { roughness: 0.25, metalness: 0.35 });
  const goldMat = matStd(0xffd23f, { roughness: 0.22, metalness: 0.85 });

  addMesh(cap, new THREE.CylinderGeometry(0.22, 0.19, 0.11, 18), navyMat, 0, 0.06, -0.01);
  const topDisc = addMesh(cap, new THREE.CylinderGeometry(0.23, 0.21, 0.04, 18), navyMat, 0, 0.12, -0.02);
  topDisc.scale.set(1, 1, 1.1);
  // Visor
  const visor = addMesh(cap, new THREE.BoxGeometry(0.28, 0.022, 0.17), visorMat, 0, 0.01, 0.18, 0.14, 0, 0);
  visor.scale.set(1, 1, 1);
  // Gold band & emblem
  addMesh(cap, new THREE.CylinderGeometry(0.196, 0.196, 0.022, 18), goldMat, 0, 0.02, -0.01);
  addMesh(cap, new THREE.OctahedronGeometry(0.036, 0), goldMat, 0, 0.085, 0.19);
  return cap;
}

function buildSunglasses(pixelStyle = false) {
  const g = new THREE.Group();
  const frameMat = matStd(0x101218, { roughness: 0.22, metalness: 0.45 });
  const lensMat = matStd(0x0c111d, {
    roughness: 0.08,
    metalness: 0.88,
    emissive: pixelStyle ? 0x112b3c : 0x050810,
    emissiveIntensity: 0.45,
  });
  const glintMat = matStd(0xffffff, {
    roughness: 0.1,
    emissive: 0xd8f8ff,
    emissiveIntensity: 0.9,
  });

  if (pixelStyle) {
    // Sleek black meme "Deal With It" pixel shades
    addMesh(g, new THREE.BoxGeometry(0.36, 0.035, 0.035), frameMat, 0, 0.035, 0);
    addMesh(g, new THREE.BoxGeometry(0.14, 0.09, 0.036), lensMat, -0.088, 0, 0);
    addMesh(g, new THREE.BoxGeometry(0.14, 0.09, 0.036), lensMat, 0.088, 0, 0);
    // Iconic diagonal pixel glints!
    addMesh(g, new THREE.BoxGeometry(0.026, 0.026, 0.042), glintMat, -0.115, 0.018, 0.004);
    addMesh(g, new THREE.BoxGeometry(0.026, 0.026, 0.042), glintMat, -0.089, -0.008, 0.004);
    addMesh(g, new THREE.BoxGeometry(0.026, 0.026, 0.042), glintMat, 0.06, 0.018, 0.004);
    addMesh(g, new THREE.BoxGeometry(0.026, 0.026, 0.042), glintMat, 0.086, -0.008, 0.004);
    // Side arms
    addMesh(g, new THREE.BoxGeometry(0.025, 0.025, 0.24), frameMat, -0.175, 0.025, -0.12);
    addMesh(g, new THREE.BoxGeometry(0.025, 0.025, 0.24), frameMat, 0.175, 0.025, -0.12);
  } else {
    addMesh(g, new THREE.BoxGeometry(0.32, 0.02, 0.025), frameMat, 0, 0.028, 0);
    addMesh(g, new THREE.BoxGeometry(0.12, 0.075, 0.025), lensMat, -0.078, -0.004, 0);
    addMesh(g, new THREE.BoxGeometry(0.12, 0.075, 0.025), lensMat, 0.078, -0.004, 0);
    addMesh(g, new THREE.BoxGeometry(0.02, 0.02, 0.22), frameMat, -0.155, 0.015, -0.11);
    addMesh(g, new THREE.BoxGeometry(0.02, 0.02, 0.22), frameMat, 0.155, 0.015, -0.11);
  }
  return g;
}

function buildGoldBadge() {
  const mat = matStd(0xffd23f, {
    roughness: 0.18,
    metalness: 0.9,
    emissive: 0x553b00,
    emissiveIntensity: 0.25,
  });
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.016, 6), mat);
  badge.rotation.x = Math.PI / 2;
  return badge;
}

function buildProtestSign(text) {
  const signPivot = new THREE.Group();
  const poleMat = matStd(0x9e7144, { roughness: 0.85 });
  // Wooden pole extending up from hand
  addMesh(signPivot, new THREE.CylinderGeometry(0.022, 0.024, 1.55, 8), poleMat, 0, 0.52, 0);

  const boardTex = makeProtestSignTexture(text);
  const frontMat = matStd(0xffffff, { map: boardTex, roughness: 0.72 });
  const backMat = matStd(0xd8c39e, { roughness: 0.88 });
  const sideMat = matStd(0xc4ae88, { roughness: 0.88 });
  // BoxGeometry face order: +x, -x, +y, -y, +z (front), -z (back)
  const boardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.58, 0.032), [
    sideMat,
    sideMat,
    sideMat,
    sideMat,
    frontMat,
    frontMat, // Visible from both front & back in crowds!
  ]);
  boardMesh.position.set(0, 1.24, 0.02);
  signPivot.add(boardMesh);

  signPivot.userData.boardMesh = boardMesh;
  return signPivot;
}

// ---------------------------------------------------------------------------
// THE FLOPPER & SIR FLOPPER 3D Procedural Model (Shared for NPC, Held, & Projectile!)
// ---------------------------------------------------------------------------

export function makeFlopperMesh(opts = {}) {
  const scale = opts.scale !== undefined ? opts.scale : 1.0;
  const isSir = Boolean(opts.sirFlopper);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const scaleTex = getFlopperScaleTexture();
  const bodyMat = matStd(0xff8424, {
    map: scaleTex,
    roughness: 0.14,
    metalness: 0.1,
    emissive: 0x3b1300,
    emissiveIntensity: 0.18,
  });
  const bellyMat = matStd(0xffd24c, {
    roughness: 0.16,
    metalness: 0.08,
    emissive: 0x422400,
    emissiveIntensity: 0.12,
  });
  const finMat = matStd(0xffc238, {
    roughness: 0.18,
    metalness: 0.12,
    emissive: 0x6b2c00,
    emissiveIntensity: 0.22,
    side: THREE.DoubleSide,
  });
  const eyeWhiteMat = matStd(0xffffff, {
    roughness: 0.08,
    metalness: 0.02,
    emissive: 0x222222,
    emissiveIntensity: 0.15,
  });
  const pupilMat = matStd(0x090b10, { roughness: 0.06, metalness: 0.15 });
  const lipMat = matStd(0xff9b7a, { roughness: 0.25 });
  const mouthInMat = matStd(0x3a0814, { roughness: 0.9 });

  // Chubby glossy oval fish body (length along Z, nose at +Z, tail at -Z)
  const mainBody = addMesh(bodyGroup, new THREE.SphereGeometry(0.36, 22, 18), bodyMat, 0, 0.36, 0.02);
  mainBody.scale.set(0.66, 0.88, 1.38);

  // Golden plump belly highlight
  const belly = addMesh(bodyGroup, new THREE.SphereGeometry(0.31, 18, 14), bellyMat, 0, 0.27, 0.06);
  belly.scale.set(0.58, 0.65, 1.15);

  // Tapered tail peduncle
  const peduncle = addMesh(
    bodyGroup,
    new THREE.ConeGeometry(0.2, 0.38, 14),
    bodyMat,
    0,
    0.36,
    -0.46,
    -Math.PI / 2,
    0,
    0
  );
  peduncle.scale.set(0.68, 1, 0.95);

  // Sculpted dorsal fin on top
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0, 0);
  dorsalShape.quadraticCurveTo(0.18, 0.34, 0.48, 0.22);
  dorsalShape.quadraticCurveTo(0.56, 0.08, 0.44, -0.02);
  dorsalShape.closePath();
  const dorsalGeo = new THREE.ExtrudeGeometry(dorsalShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  const dorsalFin = addMesh(
    bodyGroup,
    dorsalGeo,
    finMat,
    -0.018,
    0.61,
    0.16,
    0,
    Math.PI / 2,
    0
  );

  // Small ventral fin
  addMesh(
    bodyGroup,
    new THREE.ConeGeometry(0.08, 0.18, 6),
    finMat,
    0,
    0.09,
    -0.14,
    -2.3,
    0,
    0
  ).scale.set(0.35, 1, 1);

  // Articulated Side Pectoral Fins (flap furiously!)
  const makePecFin = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.22, 0.3, 0.08);
    const fin = addMesh(
      pivot,
      new THREE.SphereGeometry(0.16, 12, 10),
      finMat,
      side * 0.12,
      -0.02,
      -0.06,
      0.15,
      side * -0.45,
      side * -0.35
    );
    fin.scale.set(1.25, 0.16, 0.72);
    bodyGroup.add(pivot);
    return pivot;
  };
  const leftFinPivot = makePecFin(1);
  const rightFinPivot = makePecFin(-1);

  // Articulated Forked Tail Fin (thrashes side-to-side!)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.36, -0.52);
  bodyGroup.add(tailPivot);

  const upperLobe = addMesh(
    tailPivot,
    new THREE.ConeGeometry(0.16, 0.42, 8),
    finMat,
    0,
    0.14,
    -0.16,
    -Math.PI / 2 + 0.48,
    0,
    0
  );
  upperLobe.scale.set(0.24, 1, 1.05);
  const lowerLobe = addMesh(
    tailPivot,
    new THREE.ConeGeometry(0.15, 0.38, 8),
    finMat,
    0,
    -0.13,
    -0.15,
    -Math.PI / 2 - 0.46,
    0,
    0
  );
  lowerLobe.scale.set(0.24, 1, 1.0);

  // HUGE GOOFY WHITE GOOGLY EYES!
  const leftEye = new THREE.Group();
  leftEye.position.set(0.175, 0.46, 0.32);
  addMesh(leftEye, new THREE.SphereGeometry(0.115, 16, 14), eyeWhiteMat);
  const leftPupil = addMesh(leftEye, new THREE.SphereGeometry(0.055, 12, 10), pupilMat, 0.045, 0.012, 0.082);
  addMesh(leftEye, new THREE.SphereGeometry(0.018, 8, 8), eyeWhiteMat, 0.065, 0.036, 0.118);
  bodyGroup.add(leftEye);

  const rightEye = new THREE.Group();
  rightEye.position.set(-0.175, 0.46, 0.32);
  addMesh(rightEye, new THREE.SphereGeometry(0.115, 16, 14), eyeWhiteMat);
  // Slightly wall-eyed / goofy asymmetry for maximum meme comedy!
  const rightPupil = addMesh(rightEye, new THREE.SphereGeometry(0.055, 12, 10), pupilMat, -0.032, -0.018, 0.088);
  addMesh(rightEye, new THREE.SphereGeometry(0.018, 8, 8), eyeWhiteMat, -0.016, 0.012, 0.122);
  bodyGroup.add(rightEye);

  // Wide Surprised O-Mouth
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, 0.32, 0.49);
  addMesh(mouthGroup, new THREE.TorusGeometry(0.088, 0.034, 10, 20), lipMat);
  addMesh(mouthGroup, new THREE.CircleGeometry(0.082, 16), mouthInMat, 0, 0, -0.01);
  bodyGroup.add(mouthGroup);

  // Cheek gill fins / ridges
  addMesh(bodyGroup, new THREE.TorusGeometry(0.09, 0.014, 6, 12, Math.PI), bodyMat, 0.21, 0.35, 0.2, 0, Math.PI / 2, Math.PI / 2);
  addMesh(bodyGroup, new THREE.TorusGeometry(0.09, 0.014, 6, 12, Math.PI), bodyMat, -0.21, 0.35, 0.2, 0, -Math.PI / 2, -Math.PI / 2);

  let crownGroup = null;
  let haloGroup = null;

  if (isSir) {
    // Sleek black pixel/aviator sunglasses across his googly eyes!
    const shades = buildSunglasses(true);
    shades.position.set(0, 0.47, 0.44);
    shades.scale.set(1.38, 1.35, 1.35);
    bodyGroup.add(shades);

    // Tiny floating golden crown!
    crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.92, 0.12);
    const goldMat = matStd(0xffd740, {
      roughness: 0.18,
      metalness: 0.9,
      emissive: 0xff9f00,
      emissiveIntensity: 0.45,
    });
    const gemMat = matStd(0xff1e56, {
      roughness: 0.1,
      metalness: 0.3,
      emissive: 0xff1e56,
      emissiveIntensity: 0.7,
    });
    addMesh(crownGroup, new THREE.CylinderGeometry(0.14, 0.11, 0.11, 14, 1, true), goldMat, 0, 0, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      addMesh(
        crownGroup,
        new THREE.ConeGeometry(0.042, 0.1, 4),
        goldMat,
        Math.cos(a) * 0.12,
        0.09,
        Math.sin(a) * 0.12
      );
    }
    addMesh(crownGroup, new THREE.OctahedronGeometry(0.036, 0), gemMat, 0, 0.01, 0.135);
    bodyGroup.add(crownGroup);

    // Floating translucent bubble halo!
    haloGroup = new THREE.Group();
    haloGroup.position.set(0, 0.92, 0.12);
    const bubbleMat = matStd(0x88f5ff, {
      roughness: 0.05,
      metalness: 0.2,
      emissive: 0x3be8ff,
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.65,
    });
    addMesh(haloGroup, new THREE.TorusGeometry(0.27, 0.016, 10, 28), bubbleMat, 0, 0.06, 0, Math.PI / 2, 0, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      const r = 0.025 + (i % 2) * 0.016;
      addMesh(haloGroup, new THREE.SphereGeometry(r, 10, 8), bubbleMat, Math.cos(a) * 0.29, 0.06 + (i % 2) * 0.05, Math.sin(a) * 0.29);
    }
    bodyGroup.add(haloGroup);
  }

  root.scale.setScalar(scale);
  enableShadows(root);

  return {
    root,
    parts: {
      bodyGroup,
      headGroup: bodyGroup,
      tailPivot,
      leftFinPivot,
      rightFinPivot,
      leftPupil,
      rightPupil,
      mouth: mouthGroup,
      crownGroup,
      haloGroup,
      dorsalFin,
    },
  };
}

// ---------------------------------------------------------------------------
// Expressive Head Builders (Pig, Mouse, Human, Gigachad, Informant)
// ---------------------------------------------------------------------------

function buildPigHead(opts = {}) {
  const headGroup = new THREE.Group();
  const pigTex = getPigSkinTexture();
  const skinMat = matStd(0xf4a4a8, { map: pigTex, roughness: 0.56, metalness: 0.04 });
  const snoutMat = matStd(0xee9299, { roughness: 0.45, metalness: 0.05 });
  const nostrilMat = matStd(0x3a141a, { roughness: 0.85 });
  const whiteMat = matStd(0xffffff, { roughness: 0.15 });
  const irisMat = matStd(opts.irisColor || 0x5c3a21, { roughness: 0.2 });
  const pupilMat = matStd(0x111216, { roughness: 0.1 });
  const hairMat = matStd(opts.hairColor || 0x3b2416, { roughness: 0.78 });

  // Sculpted head cranium + fuller cheeks
  const cranium = addMesh(headGroup, new THREE.SphereGeometry(0.235, 22, 18), skinMat, 0, 0.16, 0);
  cranium.scale.set(0.96, 1.06, 1.02);
  // Warm cheeks
  addMesh(headGroup, new THREE.SphereGeometry(0.095, 12, 10), skinMat, -0.13, 0.1, 0.12);
  addMesh(headGroup, new THREE.SphereGeometry(0.095, 12, 10), skinMat, 0.13, 0.1, 0.12);

  // Iconic sculpted oval pig snout!
  const snoutGroup = new THREE.Group();
  snoutGroup.position.set(0, 0.115, 0.22);
  const snoutBridge = addMesh(
    snoutGroup,
    new THREE.CylinderGeometry(0.095, 0.115, 0.14, 18),
    snoutMat,
    0,
    0,
    0.01,
    Math.PI / 2,
    0,
    0
  );
  snoutBridge.scale.set(1.22, 1, 0.84);
  const snoutFace = addMesh(snoutGroup, new THREE.SphereGeometry(0.098, 16, 12), snoutMat, 0, 0, 0.068);
  snoutFace.scale.set(1.2, 0.82, 0.36);

  // Two crisp dark oval nostrils
  const nL = addMesh(snoutGroup, new THREE.SphereGeometry(0.025, 10, 8), nostrilMat, -0.044, 0.002, 0.098);
  nL.scale.set(0.85, 1.35, 0.55);
  const nR = addMesh(snoutGroup, new THREE.SphereGeometry(0.025, 10, 8), nostrilMat, 0.044, 0.002, 0.098);
  nR.scale.set(0.85, 1.35, 0.55);
  headGroup.add(snoutGroup);

  // Expressive friendly-yet-mysterious human-like eyes
  for (const side of [-1, 1]) {
    const eyeX = side * 0.092;
    const eyeY = 0.21;
    const eyeZ = 0.196;
    const sclera = addMesh(headGroup, new THREE.SphereGeometry(0.044, 14, 12), whiteMat, eyeX, eyeY, eyeZ);
    sclera.scale.set(1.12, 0.86, 0.65);
    addMesh(headGroup, new THREE.SphereGeometry(0.026, 12, 10), irisMat, eyeX, eyeY, eyeZ + 0.022);
    addMesh(headGroup, new THREE.SphereGeometry(0.015, 10, 8), pupilMat, eyeX, eyeY, eyeZ + 0.036);
    addMesh(headGroup, new THREE.SphereGeometry(0.007, 6, 6), whiteMat, eyeX + 0.008, eyeY + 0.009, eyeZ + 0.044);

    // Expressive eyebrows
    addMesh(
      headGroup,
      new THREE.BoxGeometry(0.088, 0.022, 0.025),
      hairMat,
      eyeX,
      eyeY + 0.056,
      eyeZ + 0.012,
      0,
      0,
      side * -0.09
    );
  }

  // Animated lower jaw / friendly smile
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.03, 0.175);
  const smile = addMesh(jaw, new THREE.BoxGeometry(0.11, 0.022, 0.032), matStd(0xc4606b, { roughness: 0.5 }));
  smile.position.set(0, 0, 0);
  headGroup.add(jaw);

  // Cute floppy/angled pig ears
  const earInnerMat = matStd(0xe37c88, { roughness: 0.65 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.195, 0.305, -0.01);
    ear.rotation.set(0.32, side * 0.25, side * -0.52);
    const earOuter = addMesh(ear, new THREE.ConeGeometry(0.082, 0.19, 6), skinMat, 0, 0.06, 0);
    earOuter.scale.set(0.85, 1, 0.4);
    const earInner = addMesh(ear, new THREE.ConeGeometry(0.055, 0.13, 6), earInnerMat, 0, 0.05, 0.018);
    earInner.scale.set(0.85, 1, 0.25);
    headGroup.add(ear);
  }

  // Crisp brown fade haircut (for John Pork)
  if (opts.fadeHair) {
    const fadeSideMat = matStd(0x4f3524, { roughness: 0.85 });
    // Sculpted textured hair top
    const topHair = addMesh(headGroup, new THREE.BoxGeometry(0.31, 0.11, 0.34), hairMat, 0, 0.39, 0.01);
    topHair.scale.set(1, 1, 1);
    addMesh(headGroup, new THREE.SphereGeometry(0.18, 16, 12), hairMat, 0, 0.37, 0.03).scale.set(0.95, 0.55, 1.02);
    // Clean fade tapered sides & back
    addMesh(headGroup, new THREE.CylinderGeometry(0.228, 0.215, 0.12, 18, 1, false, Math.PI * 0.45, Math.PI * 1.1), fadeSideMat, 0, 0.27, -0.02);
    // Crisp hairline edge
    addMesh(headGroup, new THREE.BoxGeometry(0.26, 0.032, 0.08), hairMat, 0, 0.34, 0.165);
  }

  // Thick noir mustache (for Detective Pig!)
  if (opts.mustache) {
    const stacheMat = matStd(0x2f1d13, { roughness: 0.78 });
    const stache = new THREE.Group();
    stache.position.set(0, 0.055, 0.245);
    const leftSt = addMesh(stache, new THREE.CapsuleGeometry(0.032, 0.09, 6, 10), stacheMat, -0.06, 0, 0, 0, 0, 1.25);
    const rightSt = addMesh(stache, new THREE.CapsuleGeometry(0.032, 0.09, 6, 10), stacheMat, 0.06, 0, 0, 0, 0, -1.25);
    leftSt.scale.set(1, 1, 0.75);
    rightSt.scale.set(1, 1, 0.75);
    headGroup.add(stache);
  }

  return { headGroup, jaw, snout: snoutGroup };
}

function buildMouseHead() {
  const headGroup = new THREE.Group();
  const furMat = matStd(0x8e8780, { roughness: 0.78 });
  const innerEarMat = matStd(0xf2a5b4, { roughness: 0.62 });
  const noseTipMat = matStd(0x161418, { roughness: 0.2, metalness: 0.2 });
  const whiskerMat = matStd(0x222026, { roughness: 0.5 });
  const eyeWhiteMat = matStd(0xfefbe8, { roughness: 0.2 });
  const pupilMat = matStd(0x121016, { roughness: 0.1 });
  const lidMat = matStd(0x6e6761, { roughness: 0.75 });

  // Mouse cranium
  const cranium = addMesh(headGroup, new THREE.SphereGeometry(0.215, 20, 16), furMat, 0, 0.16, -0.02);
  cranium.scale.set(0.95, 0.94, 1.08);

  // Pointed twitchy mouse snout!
  const snoutGroup = new THREE.Group();
  snoutGroup.position.set(0, 0.125, 0.2);
  addMesh(snoutGroup, new THREE.ConeGeometry(0.115, 0.26, 16), furMat, 0, 0, 0.06, Math.PI / 2, 0, 0);
  // Black twitchy nose tip
  addMesh(snoutGroup, new THREE.SphereGeometry(0.038, 12, 10), noseTipMat, 0, 0.008, 0.195);

  // 6 thin whiskers (3 each side!)
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      addMesh(
        snoutGroup,
        new THREE.CylinderGeometry(0.004, 0.003, 0.24, 5),
        whiskerMat,
        side * 0.12,
        -0.01 + i * 0.024,
        0.11,
        0,
        side * (0.28 + i * 0.06),
        Math.PI / 2 + i * 0.16 * side
      );
    }
  }
  headGroup.add(snoutGroup);

  // GIANT ICONIC ROUND MOUSE EARS with pink inner ear!
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.245, 0.34, -0.03);
    ear.rotation.set(0.08, side * -0.22, side * -0.12);
    const outer = addMesh(ear, new THREE.CylinderGeometry(0.165, 0.165, 0.038, 22), furMat, 0, 0, 0, Math.PI / 2, 0, 0);
    outer.scale.set(1, 1, 1);
    addMesh(ear, new THREE.CylinderGeometry(0.118, 0.118, 0.042, 20), innerEarMat, 0, 0, 0.006, Math.PI / 2, 0, 0);
    headGroup.add(ear);
  }

  // Shifty narrowed eyes with suspicious angled lids!
  for (const side of [-1, 1]) {
    const ex = side * 0.084;
    const ey = 0.2;
    const ez = 0.178;
    const eye = addMesh(headGroup, new THREE.SphereGeometry(0.04, 12, 10), eyeWhiteMat, ex, ey, ez);
    eye.scale.set(1.1, 0.72, 0.6);
    addMesh(headGroup, new THREE.SphereGeometry(0.018, 10, 8), pupilMat, ex + side * 0.01, ey - 0.004, ez + 0.02);
    // Shifty heavy eyelid / suspicious angled brow
    addMesh(
      headGroup,
      new THREE.BoxGeometry(0.098, 0.028, 0.045),
      lidMat,
      ex,
      ey + 0.026,
      ez + 0.012,
      0,
      0,
      side * 0.24
    );
  }

  // Sly smirk / talking jaw
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.055, 0.18);
  addMesh(jaw, new THREE.BoxGeometry(0.095, 0.018, 0.04), matStd(0x3a2428, { roughness: 0.7 }));
  headGroup.add(jaw);

  return { headGroup, jaw, snout: snoutGroup };
}

function buildHumanHead(opts = {}) {
  const headGroup = new THREE.Group();
  const skinColor = opts.skinColor !== undefined ? opts.skinColor : 0xf1c29e;
  const hairColor = opts.hairColor !== undefined ? opts.hairColor : 0x2a1d15;
  const skinMat = matStd(skinColor, { roughness: 0.58 });
  const hairMat = matStd(hairColor, { roughness: 0.78 });
  const whiteMat = matStd(0xffffff, { roughness: 0.18 });
  const pupilMat = matStd(0x14161e, { roughness: 0.1 });

  // Stylized head
  const cranium = addMesh(headGroup, new THREE.SphereGeometry(0.21, 20, 16), skinMat, 0, 0.16, 0);
  cranium.scale.set(0.92, 1.08, 0.96);

  // Subtle nose & ears
  addMesh(headGroup, new THREE.ConeGeometry(0.028, 0.072, 8), skinMat, 0, 0.15, 0.205, 0.35, 0, 0);
  addMesh(headGroup, new THREE.SphereGeometry(0.042, 10, 8), skinMat, -0.192, 0.16, 0).scale.set(0.45, 1.15, 0.75);
  addMesh(headGroup, new THREE.SphereGeometry(0.042, 10, 8), skinMat, 0.192, 0.16, 0).scale.set(0.45, 1.15, 0.75);

  // Eyes (normal or wild conspiracy eyes!)
  const wild = Boolean(opts.wildEyes);
  const eyeScale = wild ? 1.48 : 1.0;
  for (const side of [-1, 1]) {
    const ex = side * 0.074;
    const ey = 0.188;
    const ez = 0.178;
    const scl = addMesh(headGroup, new THREE.SphereGeometry(0.036 * eyeScale, 12, 10), whiteMat, ex, ey, ez);
    scl.scale.set(1.0, wild ? 1.15 : 0.85, 0.62);
    const pSize = wild ? 0.012 : 0.02;
    const pOff = wild ? side * 0.008 : 0;
    addMesh(headGroup, new THREE.SphereGeometry(pSize, 10, 8), pupilMat, ex + pOff, ey + (wild ? side * 0.01 : 0), ez + 0.022 * eyeScale);

    // Brows
    addMesh(
      headGroup,
      new THREE.BoxGeometry(0.072, 0.018, 0.022),
      hairMat,
      ex,
      ey + (wild ? 0.068 : 0.048),
      ez + 0.01,
      0,
      0,
      wild ? side * -0.35 : side * -0.06
    );
  }

  // Mouth / talking jaw
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.078, 0.175);
  addMesh(jaw, new THREE.BoxGeometry(0.082, 0.018, 0.024), matStd(0x8e4248, { roughness: 0.6 }));
  headGroup.add(jaw);

  // Hair styles
  const hairStyle = opts.hairStyle || "short";
  if (hairStyle === "short") {
    addMesh(headGroup, new THREE.SphereGeometry(0.218, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat, 0, 0.18, -0.015);
    addMesh(headGroup, new THREE.BoxGeometry(0.28, 0.065, 0.2), hairMat, 0, 0.355, 0.04);
  } else if (hairStyle === "news_swoop") {
    addMesh(headGroup, new THREE.SphereGeometry(0.224, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat, 0, 0.185, -0.02);
    addMesh(headGroup, new THREE.SphereGeometry(0.12, 12, 10), hairMat, -0.06, 0.34, 0.08).scale.set(1.5, 0.65, 1.15);
    addMesh(headGroup, new THREE.BoxGeometry(0.38, 0.24, 0.16), hairMat, 0, 0.12, -0.14);
  } else if (hairStyle === "wild") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addMesh(
        headGroup,
        new THREE.ConeGeometry(0.065, 0.16, 6),
        hairMat,
        Math.cos(a) * 0.16,
        0.29 + (i % 2) * 0.04,
        Math.sin(a) * 0.15,
        Math.sin(a) * 0.4,
        0,
        -Math.cos(a) * 0.4
      );
    }
  } else if (hairStyle === "bob") {
    addMesh(headGroup, new THREE.SphereGeometry(0.23, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat, 0, 0.175, -0.01);
    addMesh(headGroup, new THREE.CylinderGeometry(0.22, 0.24, 0.22, 16, 1, false, Math.PI * 0.22, Math.PI * 1.56), hairMat, 0, 0.12, -0.01);
  } else if (hairStyle === "beanie") {
    const beanieMat = matStd(opts.beanieColor || 0xd93848, { roughness: 0.88 });
    addMesh(headGroup, new THREE.SphereGeometry(0.225, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), beanieMat, 0, 0.19, -0.01);
    addMesh(headGroup, new THREE.TorusGeometry(0.21, 0.036, 8, 22), beanieMat, 0, 0.24, -0.005, Math.PI / 2, 0, 0);
    addMesh(headGroup, new THREE.SphereGeometry(0.052, 10, 8), beanieMat, 0, 0.42, -0.03);
  }

  return { headGroup, jaw };
}

function buildSigmaHead() {
  const headGroup = new THREE.Group();
  const stoneTex = getSigmaStoneTexture();
  const stoneMat = matStd(0x989fa8, { map: stoneTex, roughness: 0.42, metalness: 0.18 });
  const darkStoneMat = matStd(0x4b5058, { roughness: 0.55, metalness: 0.15 });
  const hairMat = matStd(0x282b30, { roughness: 0.45, metalness: 0.25 });

  // Chiseled upper skull & cheekbones
  addMesh(headGroup, new THREE.BoxGeometry(0.32, 0.26, 0.3), stoneMat, 0, 0.24, 0);
  // MONUMENTAL GIGACHAD MEGA-CHIN & JAWLINE!
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.06, 0.04);
  addMesh(jaw, new THREE.BoxGeometry(0.36, 0.16, 0.34), stoneMat, 0, 0, 0);
  // Heroic cleft chin protrusion
  addMesh(jaw, new THREE.BoxGeometry(0.19, 0.13, 0.14), stoneMat, 0, -0.025, 0.15);
  addMesh(jaw, new THREE.BoxGeometry(0.02, 0.09, 0.03), darkStoneMat, 0, -0.03, 0.215);
  // Stoic sculpted stubble mouth
  addMesh(jaw, new THREE.BoxGeometry(0.14, 0.02, 0.03), darkStoneMat, 0, 0.055, 0.165);
  headGroup.add(jaw);

  // Sharp angular brow ridge & stoic deep-set eyes
  addMesh(headGroup, new THREE.BoxGeometry(0.34, 0.05, 0.09), stoneMat, 0, 0.27, 0.14);
  for (const side of [-1, 1]) {
    addMesh(headGroup, new THREE.BoxGeometry(0.075, 0.028, 0.03), darkStoneMat, side * 0.082, 0.225, 0.148);
    addMesh(headGroup, new THREE.SphereGeometry(0.015, 8, 8), matStd(0xdde4ec, { roughness: 0.2 }), side * 0.082, 0.225, 0.158);
  }
  // Strong Roman nose
  addMesh(headGroup, new THREE.BoxGeometry(0.055, 0.11, 0.09), stoneMat, 0, 0.18, 0.165, -0.12, 0, 0);

  // Slicked-back monochrome pompadour hair
  addMesh(headGroup, new THREE.BoxGeometry(0.35, 0.13, 0.36), hairMat, 0, 0.4, -0.01);
  addMesh(headGroup, new THREE.BoxGeometry(0.28, 0.09, 0.16), hairMat, 0, 0.44, 0.11, -0.2, 0, 0);

  return { headGroup, jaw };
}

// ---------------------------------------------------------------------------
// Standard Humanoid Rig Builder
// ---------------------------------------------------------------------------

function buildHumanoidRig(cfg) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const torsoMat = matStd(cfg.torsoColor || 0x2a3548, {
    map: cfg.torsoMap || null,
    roughness: cfg.torsoRoughness !== undefined ? cfg.torsoRoughness : 0.65,
    metalness: cfg.torsoMetalness !== undefined ? cfg.torsoMetalness : 0.08,
  });
  const sleeveMat = matStd(cfg.sleeveColor !== undefined ? cfg.sleeveColor : (cfg.torsoColor || 0x2a3548), {
    map: cfg.sleeveMap || null,
    roughness: cfg.torsoRoughness !== undefined ? cfg.torsoRoughness : 0.65,
    metalness: cfg.torsoMetalness !== undefined ? cfg.torsoMetalness : 0.08,
  });
  const pantsMat = matStd(cfg.pantsColor || 0x252c38, { roughness: 0.78 });
  const shoeMat = matStd(cfg.shoeColor || 0xf4f4f6, { roughness: 0.45 });
  const shoeAccentMat = matStd(cfg.shoeAccentColor || 0x222630, { roughness: 0.5 });
  const handMat = matStd(cfg.handColor || 0xf1c29e, { roughness: 0.6 });

  const shoulderW = cfg.broadShoulders ? 0.33 : 0.27;
  const torsoW = cfg.broadShoulders ? 0.56 : 0.44;
  const torsoD = cfg.puffer ? 0.3 : 0.24;

  // Torso group (centered around y = 1.06)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.06, 0);
  bodyGroup.add(torsoGroup);

  if (cfg.puffer) {
    // Stylized streetwear quilted puffer jacket baffles!
    for (let i = 0; i < 4; i++) {
      const baffle = addMesh(
        torsoGroup,
        new THREE.CapsuleGeometry(0.145, 0.25, 6, 12),
        torsoMat,
        0,
        -0.19 + i * 0.135,
        0,
        0,
        0,
        Math.PI / 2
      );
      baffle.scale.set(0.88, 1, 0.94);
    }
    // Crisp white tee visible down open front!
    addMesh(torsoGroup, new THREE.BoxGeometry(0.16, 0.52, 0.06), matStd(0xfafafa, { roughness: 0.7 }), 0, 0.01, 0.125);
    // Puffer collar
    addMesh(torsoGroup, new THREE.TorusGeometry(0.13, 0.048, 8, 16), torsoMat, 0, 0.28, -0.01, Math.PI / 2, 0, 0);
  } else {
    const core = addMesh(torsoGroup, new THREE.BoxGeometry(torsoW, 0.56, torsoD), torsoMat, 0, 0, 0);
    core.scale.set(1, 1, 1);
  }

  // Optional trench coat skirt & lapels
  if (cfg.trenchCoat) {
    const skirt = addMesh(
      torsoGroup,
      new THREE.CylinderGeometry(torsoW * 0.48, torsoW * 0.64, 0.44, 14),
      torsoMat,
      0,
      -0.44,
      -0.01
    );
    skirt.scale.set(1.06, 1, 0.64);
    // Belt & buckle
    addMesh(torsoGroup, new THREE.BoxGeometry(torsoW + 0.03, 0.055, torsoD + 0.03), matStd(cfg.beltColor || 0x3b2c1d, { roughness: 0.5 }), 0, -0.18, 0);
    addMesh(torsoGroup, new THREE.BoxGeometry(0.075, 0.068, 0.04), matStd(0xe8c448, { roughness: 0.25, metalness: 0.85 }), 0, -0.18, torsoD * 0.5 + 0.012);
    // Shirt V + Tie
    addMesh(torsoGroup, new THREE.BoxGeometry(0.15, 0.26, 0.03), matStd(cfg.shirtColor || 0xf5f5f5, { roughness: 0.7 }), 0, 0.14, torsoD * 0.5 + 0.004);
    if (cfg.tieColor) {
      const tieMat = matStd(cfg.tieColor, { roughness: 0.42 });
      addMesh(torsoGroup, new THREE.BoxGeometry(0.055, 0.24, 0.028), tieMat, 0, 0.11, torsoD * 0.5 + 0.018);
      addMesh(torsoGroup, new THREE.ConeGeometry(0.04, 0.07, 4), tieMat, 0, -0.03, torsoD * 0.5 + 0.018, Math.PI, Math.PI / 4, 0);
    }
    // Popped collar
    addMesh(torsoGroup, new THREE.BoxGeometry(0.32, 0.09, 0.24), torsoMat, 0, 0.29, -0.02);
  } else if (cfg.shirtColor && cfg.tieColor) {
    // Suit / blazer shirt & tie
    addMesh(torsoGroup, new THREE.BoxGeometry(0.14, 0.34, 0.028), matStd(cfg.shirtColor, { roughness: 0.7 }), 0, 0.09, torsoD * 0.5 + 0.004);
    addMesh(torsoGroup, new THREE.BoxGeometry(0.05, 0.28, 0.028), matStd(cfg.tieColor, { roughness: 0.42 }), 0, 0.07, torsoD * 0.5 + 0.016);
  }

  // Optional hoodie hood & kangaroo pocket
  if (cfg.hoodie) {
    const hoodMat = matStd(cfg.hoodColor !== undefined ? cfg.hoodColor : cfg.torsoColor, { roughness: 0.78 });
    addMesh(torsoGroup, new THREE.SphereGeometry(0.17, 12, 10), hoodMat, 0, 0.24, -0.13).scale.set(1.15, 0.72, 0.72);
    addMesh(torsoGroup, new THREE.BoxGeometry(0.28, 0.14, 0.05), hoodMat, 0, -0.15, torsoD * 0.5 + 0.012);
    // Hoodie drawstrings
    const strMat = matStd(0xffffff, { roughness: 0.6 });
    addMesh(torsoGroup, new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), strMat, -0.05, 0.14, torsoD * 0.5 + 0.015);
    addMesh(torsoGroup, new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), strMat, 0.05, 0.14, torsoD * 0.5 + 0.015);
  }

  // Optional Gold Chain (John Pork!)
  if (cfg.goldChain) {
    const goldMat = matStd(0xffd54a, {
      roughness: 0.16,
      metalness: 0.94,
      emissive: 0x5c3e00,
      emissiveIntensity: 0.22,
    });
    const chain = addMesh(torsoGroup, new THREE.TorusGeometry(0.115, 0.016, 8, 22), goldMat, 0, 0.2, 0.14, 0.72, 0, 0);
    chain.scale.set(0.92, 1.25, 1);
    addMesh(torsoGroup, new THREE.OctahedronGeometry(0.036, 0), goldMat, 0, 0.06, 0.165);
  }

  // Optional Police / Detective Gold Badge
  if (cfg.goldBadge) {
    const b = buildGoldBadge();
    b.position.set(0.12, 0.13, torsoD * 0.5 + 0.016);
    torsoGroup.add(b);
  }

  // Optional Donut peeking out of pocket (Detective Pig!)
  if (cfg.pocketDonut) {
    const donut = new THREE.Group();
    donut.position.set(-0.125, 0.13, torsoD * 0.5 + 0.016);
    donut.rotation.z = 0.2;
    addMesh(donut, new THREE.TorusGeometry(0.052, 0.022, 8, 16), matStd(0xd49654, { roughness: 0.7 }));
    addMesh(donut, new THREE.TorusGeometry(0.052, 0.023, 8, 16), matStd(0xff6eb4, { roughness: 0.32 }), 0, 0, 0.006);
    // Tiny sprinkles
    const sprColors = [0xfff059, 0x55e6ff, 0xffffff, 0x6bff7b];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addMesh(
        donut,
        new THREE.BoxGeometry(0.014, 0.007, 0.008),
        matStd(sprColors[i % sprColors.length], { roughness: 0.3 }),
        Math.cos(a) * 0.05,
        Math.sin(a) * 0.05,
        0.028,
        0,
        0,
        a
      );
    }
    // Pocket flap over bottom half of donut
    addMesh(torsoGroup, new THREE.BoxGeometry(0.13, 0.09, 0.025), torsoMat, -0.125, 0.08, torsoD * 0.5 + 0.025);
    torsoGroup.add(donut);
  }

  // Neck
  addMesh(bodyGroup, new THREE.CylinderGeometry(0.068, 0.078, 0.1, 12), handMat, 0, 1.37, 0);

  // Arms (left = +X, right = -X because +Z is forward!)
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * shoulderW, 1.29, 0);
    bodyGroup.add(pivot);

    if (cfg.puffer) {
      addMesh(pivot, new THREE.CapsuleGeometry(0.078, 0.22, 6, 10), sleeveMat, 0, -0.14, 0);
      addMesh(pivot, new THREE.CapsuleGeometry(0.072, 0.2, 6, 10), sleeveMat, 0, -0.35, 0);
    } else {
      addMesh(pivot, new THREE.CapsuleGeometry(0.062, 0.38, 6, 10), sleeveMat, 0, -0.24, 0);
    }
    const hand = addMesh(pivot, new THREE.SphereGeometry(0.06, 10, 8), handMat, 0, -0.49, 0.01);
    return { pivot, hand };
  };

  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);

  // Legs (hips at y = 0.78, shoes touch y = 0!)
  const makeLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.115, 0.78, 0);
    bodyGroup.add(pivot);

    addMesh(pivot, new THREE.CapsuleGeometry(0.078, 0.48, 6, 10), pantsMat, 0, -0.33, 0);
    // Sneaker / shoe (sole rests cleanly at y = -0.78 -> world y = 0)
    const shoe = new THREE.Group();
    shoe.position.set(0, -0.72, 0.045);
    addMesh(shoe, new THREE.BoxGeometry(0.145, 0.11, 0.27), shoeMat, 0, 0.015, 0);
    addMesh(shoe, new THREE.BoxGeometry(0.152, 0.036, 0.282), shoeAccentMat, 0, -0.042, 0);
    if (cfg.highTops) {
      addMesh(shoe, new THREE.BoxGeometry(0.148, 0.065, 0.16), shoeAccentMat, 0, 0.085, -0.035);
    }
    pivot.add(shoe);
    return pivot;
  };

  const leftLegPivot = makeLeg(1);
  const rightLegPivot = makeLeg(-1);

  // Stun spinning stars above head
  const stunRing = buildStunStarsRing();
  stunRing.position.set(0, 1.98, 0);
  bodyGroup.add(stunRing);

  return {
    root,
    parts: {
      bodyGroup,
      torsoGroup,
      headGroup: null,
      jaw: null,
      leftArmPivot: leftArm.pivot,
      rightArmPivot: rightArm.pivot,
      leftHand: leftArm.hand,
      rightHand: rightArm.hand,
      leftLegPivot,
      rightLegPivot,
      tailPivot: null,
      signPivot: null,
      heldFlopper: null,
      phoneScreenMat: null,
      stunRing,
    },
  };
}

// ---------------------------------------------------------------------------
// Playable Detective Swappable Outfits Builder
// ---------------------------------------------------------------------------

function buildPlayerCharacter(opts = {}) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = matStd(0xf0be97, { roughness: 0.56 });
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.06, 0);
  bodyGroup.add(torsoGroup);

  // Neck
  addMesh(bodyGroup, new THREE.CylinderGeometry(0.066, 0.076, 0.1, 12), skinMat, 0, 1.37, 0);

  // Head
  const { headGroup, jaw } = buildHumanHead({
    skinColor: 0xf0be97,
    hairColor: 0x261b14,
    hairStyle: "short",
  });
  headGroup.position.set(0, 1.41, 0);
  bodyGroup.add(headGroup);

  // Headgear mount (swapped per outfit)
  const headAccessoryMount = new THREE.Group();
  headGroup.add(headAccessoryMount);

  // Arm & leg pivots
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(0.27, 1.29, 0);
  bodyGroup.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(-0.27, 1.29, 0);
  bodyGroup.add(rightArmPivot);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(0.115, 0.78, 0);
  bodyGroup.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(-0.115, 0.78, 0);
  bodyGroup.add(rightLegPivot);

  // Outfit dynamic container groups so setOutfit() cleanly swaps clothes without breaking animations
  const torsoOutfitGroup = new THREE.Group();
  torsoGroup.add(torsoOutfitGroup);
  const leftArmOutfitGroup = new THREE.Group();
  leftArmPivot.add(leftArmOutfitGroup);
  const rightArmOutfitGroup = new THREE.Group();
  rightArmPivot.add(rightArmOutfitGroup);
  const leftLegOutfitGroup = new THREE.Group();
  leftLegPivot.add(leftLegOutfitGroup);
  const rightLegOutfitGroup = new THREE.Group();
  rightLegPivot.add(rightLegOutfitGroup);

  // Hands (persistent)
  addMesh(leftArmPivot, new THREE.SphereGeometry(0.058, 10, 8), skinMat, 0, -0.49, 0.01);
  addMesh(rightArmPivot, new THREE.SphereGeometry(0.058, 10, 8), skinMat, 0, -0.49, 0.01);

  // Held wiggling 3D Flopper in right hand (shown when state.holdingFlopper is true!)
  const heldFlopperBuilt = makeFlopperMesh({ scale: 0.46 });
  const heldFlopper = heldFlopperBuilt.root;
  heldFlopper.position.set(0, -0.48, 0.14);
  heldFlopper.rotation.set(0.2, 0.25, -0.15);
  heldFlopper.visible = false;
  heldFlopper.userData.flopperParts = heldFlopperBuilt.parts;
  rightArmPivot.add(heldFlopper);

  // Stun ring
  const stunRing = buildStunStarsRing();
  stunRing.position.set(0, 2.02, 0);
  bodyGroup.add(stunRing);

  const parts = {
    bodyGroup,
    torsoGroup,
    headGroup,
    jaw,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    heldFlopper,
    crownFlopperParts: null,
    stunRing,
  };

  function clearGroup(g) {
    while (g.children.length > 0) g.remove(g.children[0]);
  }

  function applyOutfit(outfitId) {
    const id = PLAYER_OUTFITS.includes(outfitId) ? outfitId : "street";
    clearGroup(torsoOutfitGroup);
    clearGroup(headAccessoryMount);
    clearGroup(leftArmOutfitGroup);
    clearGroup(rightArmOutfitGroup);
    clearGroup(leftLegOutfitGroup);
    clearGroup(rightLegOutfitGroup);
    parts.crownFlopperParts = null;

    let sleeveMat, pantsMat, shoeMat, soleMat;

    if (id === "street") {
      // Navy bomber jacket, grey hoodie, gold detective badge, jeans, sneakers
      const bomberMat = matStd(0x1b2b4a, { roughness: 0.56, metalness: 0.12 });
      const ribMat = matStd(0x121c30, { roughness: 0.72 });
      const hoodieMat = matStd(0x9ca4b0, { roughness: 0.8 });
      sleeveMat = bomberMat;
      pantsMat = matStd(0x283c59, { roughness: 0.82 });
      shoeMat = matStd(0xf5f7fa, { roughness: 0.45 });
      soleMat = matStd(0x1e2e4f, { roughness: 0.5 });

      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.46, 0.54, 0.26), bomberMat, 0, 0.01, 0);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.47, 0.07, 0.27), ribMat, 0, -0.24, 0);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.16, 0.5, 0.04), hoodieMat, 0, 0.01, 0.125);
      // Hoodie hood draped behind neck
      addMesh(torsoOutfitGroup, new THREE.SphereGeometry(0.16, 12, 10), hoodieMat, 0, 0.24, -0.14).scale.set(1.15, 0.7, 0.7);
      // Detective badge
      const badge = buildGoldBadge();
      badge.position.set(0.13, 0.13, 0.145);
      torsoOutfitGroup.add(badge);
    } else if (id === "noir") {
      // Classic tan detective trench coat, dark fedora, crisp shirt & red tie
      const trenchMat = matStd(0xc9a978, { roughness: 0.74 });
      const beltMat = matStd(0x6e4e2a, { roughness: 0.55 });
      const shirtMat = matStd(0xfafafa, { roughness: 0.65 });
      const tieMat = matStd(0xc91e2e, { roughness: 0.4 });
      sleeveMat = trenchMat;
      pantsMat = matStd(0x23242b, { roughness: 0.76 });
      shoeMat = matStd(0x221814, { roughness: 0.35 });
      soleMat = matStd(0x110d0b, { roughness: 0.6 });

      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.46, 0.56, 0.26), trenchMat, 0, 0, 0);
      const skirt = addMesh(torsoOutfitGroup, new THREE.CylinderGeometry(0.22, 0.29, 0.44, 14), trenchMat, 0, -0.44, -0.01);
      skirt.scale.set(1.06, 1, 0.64);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.49, 0.055, 0.29), beltMat, 0, -0.18, 0);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.15, 0.28, 0.03), shirtMat, 0, 0.13, 0.132);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.052, 0.26, 0.03), tieMat, 0, 0.1, 0.145);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.32, 0.09, 0.24), trenchMat, 0, 0.29, -0.02);

      const fedora = buildFedora(0x23242e, 0xc91e2e);
      fedora.position.set(0, 0.34, 0.01);
      fedora.rotation.set(0.08, 0, -0.08);
      headAccessoryMount.add(fedora);
    } else if (id === "free_pork") {
      // Vibrant pink "FREE JOHN PORK" merch hoodie, shades, backwards cap!
      const hoodieTex = getFreePorkHoodieTexture();
      const hoodieFrontMat = matStd(0xffffff, { map: hoodieTex, roughness: 0.72 });
      const pinkMat = matStd(0xff4aa0, { roughness: 0.72 });
      sleeveMat = pinkMat;
      pantsMat = matStd(0x181822, { roughness: 0.76 });
      shoeMat = matStd(0xffffff, { roughness: 0.4 });
      soleMat = matStd(0xff4aa0, { roughness: 0.45 });

      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.56, 0.27), [
        pinkMat,
        pinkMat,
        pinkMat,
        pinkMat,
        hoodieFrontMat,
        pinkMat,
      ]);
      torsoOutfitGroup.add(chest);
      addMesh(torsoOutfitGroup, new THREE.SphereGeometry(0.17, 12, 10), pinkMat, 0, 0.24, -0.14).scale.set(1.15, 0.72, 0.72);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.28, 0.13, 0.045), pinkMat, 0, -0.16, 0.148);

      // Sleek sunglasses
      const shades = buildSunglasses(false);
      shades.position.set(0, 0.19, 0.195);
      headAccessoryMount.add(shades);

      // Backwards pink & white cap!
      const cap = new THREE.Group();
      cap.position.set(0, 0.31, 0);
      addMesh(cap, new THREE.SphereGeometry(0.222, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), pinkMat, 0, 0, 0);
      addMesh(cap, new THREE.BoxGeometry(0.24, 0.024, 0.19), matStd(0xffffff, { roughness: 0.5 }), 0, 0.01, -0.22, -0.06, 0, 0);
      headAccessoryMount.add(cap);
    } else if (id === "flopper_king") {
      // Iridescent gold/orange scale blazer + glowing mini-Flopper crown on head!
      const scaleTex = getFlopperScaleTexture();
      const blazerMat = matStd(0xffaa2b, {
        map: scaleTex,
        roughness: 0.22,
        metalness: 0.58,
        emissive: 0x552200,
        emissiveIntensity: 0.25,
      });
      const lapelMat = matStd(0xffe156, {
        roughness: 0.18,
        metalness: 0.85,
        emissive: 0x442a00,
        emissiveIntensity: 0.22,
      });
      sleeveMat = blazerMat;
      pantsMat = matStd(0x1f1928, { roughness: 0.55, metalness: 0.2 });
      shoeMat = matStd(0xffb82e, { roughness: 0.24, metalness: 0.75 });
      soleMat = matStd(0x1c1522, { roughness: 0.5 });

      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.47, 0.56, 0.26), blazerMat, 0, 0, 0);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.14, 0.38, 0.03), matStd(0x16121f, { roughness: 0.6 }), 0, 0.06, 0.132);
      // Shiny gold blazer lapels
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.065, 0.34, 0.036), lapelMat, -0.09, 0.1, 0.138, 0, 0, -0.18);
      addMesh(torsoOutfitGroup, new THREE.BoxGeometry(0.065, 0.34, 0.036), lapelMat, 0.09, 0.1, 0.138, 0, 0, 0.18);
      // Gold fish medallion
      addMesh(torsoOutfitGroup, new THREE.OctahedronGeometry(0.044, 0), lapelMat, 0, 0.1, 0.155);

      // Glowing Mini-Flopper Crown on head!
      const crownBase = new THREE.Group();
      crownBase.position.set(0, 0.36, 0.01);
      addMesh(crownBase, new THREE.CylinderGeometry(0.16, 0.14, 0.09, 14, 1, true), lapelMat, 0, 0.02, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addMesh(crownBase, new THREE.ConeGeometry(0.038, 0.09, 4), lapelMat, Math.cos(a) * 0.145, 0.1, Math.sin(a) * 0.145);
      }
      const miniFlop = makeFlopperMesh({ scale: 0.36 });
      miniFlop.root.position.set(0, 0.08, 0);
      crownBase.add(miniFlop.root);
      parts.crownFlopperParts = miniFlop.parts;
      headAccessoryMount.add(crownBase);
    }

    // Build sleeves & legs matching outfit
    addMesh(leftArmOutfitGroup, new THREE.CapsuleGeometry(0.064, 0.38, 6, 10), sleeveMat, 0, -0.24, 0);
    addMesh(rightArmOutfitGroup, new THREE.CapsuleGeometry(0.064, 0.38, 6, 10), sleeveMat, 0, -0.24, 0);

    for (const legGrp of [leftLegOutfitGroup, rightLegOutfitGroup]) {
      addMesh(legGrp, new THREE.CapsuleGeometry(0.078, 0.48, 6, 10), pantsMat, 0, -0.33, 0);
      addMesh(legGrp, new THREE.BoxGeometry(0.145, 0.11, 0.27), shoeMat, 0, -0.705, 0.045);
      addMesh(legGrp, new THREE.BoxGeometry(0.152, 0.036, 0.282), soleMat, 0, -0.762, 0.045);
    }

    enableShadows(root);
    root.userData.outfit = id;
  }

  root.userData = {
    kind: "player",
    parts,
    animPhase: 0,
    outfit: "street",
    talking: false,
    setOutfit: applyOutfit,
    setTalking(flag) {
      root.userData.talking = Boolean(flag);
    },
    setSignText() {},
  };

  applyOutfit(opts.outfit || "street");
  return root;
}

// ---------------------------------------------------------------------------
// Dilly Gaming Pickle Mascot (`meme_dilly`)
// ---------------------------------------------------------------------------

function buildDillyPickle() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const pickleTex = getPickleTexture();
  const pickleMat = matStd(0x46b84c, {
    map: pickleTex,
    roughness: 0.36,
    metalness: 0.06,
  });
  const bumpMat = matStd(0x63d665, { roughness: 0.32 });
  const limbMat = matStd(0x2c8734, { roughness: 0.55 });
  const whiteMat = matStd(0xffffff, { roughness: 0.16 });
  const pupilMat = matStd(0x111319, { roughness: 0.1 });
  const limeMat = matStd(0x98ff42, { roughness: 0.4 });

  // Plump iconic green pickle body
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.0, 0);
  bodyGroup.add(torsoGroup);

  const pickleMesh = addMesh(torsoGroup, new THREE.CapsuleGeometry(0.28, 0.72, 12, 20), pickleMat, 0, 0, 0);
  pickleMesh.scale.set(1.0, 1.0, 0.94);

  // Cute 3D pickle warts around the body
  const wartCoords = [
    [0.25, 0.28, 0.08],
    [-0.24, 0.14, 0.12],
    [0.21, -0.22, -0.14],
    [-0.2, -0.15, -0.16],
    [0.12, 0.38, -0.22],
    [-0.14, -0.32, 0.18],
  ];
  for (const [wx, wy, wz] of wartCoords) {
    addMesh(torsoGroup, new THREE.SphereGeometry(0.044, 8, 8), bumpMat, wx, wy, wz);
  }
  // Tiny pickle stem on top!
  addMesh(torsoGroup, new THREE.CylinderGeometry(0.025, 0.04, 0.12, 8), matStd(0x215c25, { roughness: 0.8 }), 0, 0.68, 0, 0, 0, 0.18);

  // Cheerful cartoon face right on upper pickle!
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.18, 0.22);
  bodyGroup.add(headGroup);

  for (const side of [-1, 1]) {
    addMesh(headGroup, new THREE.SphereGeometry(0.072, 14, 12), whiteMat, side * 0.095, 0.08, 0.03).scale.set(0.95, 1.15, 0.65);
    addMesh(headGroup, new THREE.SphereGeometry(0.036, 10, 8), pupilMat, side * 0.092, 0.08, 0.068);
    addMesh(headGroup, new THREE.SphereGeometry(0.013, 6, 6), whiteMat, side * 0.082, 0.1, 0.094);
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.055, 0.055);
  addMesh(jaw, new THREE.TorusGeometry(0.09, 0.02, 8, 16, Math.PI), matStd(0x16381a, { roughness: 0.5 }), 0, 0.02, 0, 0, 0, Math.PI);
  headGroup.add(jaw);

  // Little cartoon arms & white gloves
  const makeArm = (side) => {
    const p = new THREE.Group();
    p.position.set(side * 0.29, 0.96, 0);
    bodyGroup.add(p);
    addMesh(p, new THREE.CapsuleGeometry(0.042, 0.26, 6, 8), limbMat, side * 0.04, -0.15, 0, 0, 0, side * 0.25);
    addMesh(p, new THREE.SphereGeometry(0.068, 10, 8), whiteMat, side * 0.09, -0.31, 0.02);
    return p;
  };
  const leftArmPivot = makeArm(1);
  const rightArmPivot = makeArm(-1);

  // Little cartoon legs & oversized fresh white-and-lime sneakers!
  const makeLeg = (side) => {
    const p = new THREE.Group();
    p.position.set(side * 0.13, 0.42, 0);
    bodyGroup.add(p);
    addMesh(p, new THREE.CapsuleGeometry(0.046, 0.24, 6, 8), limbMat, 0, -0.16, 0);
    addMesh(p, new THREE.BoxGeometry(0.16, 0.11, 0.28), whiteMat, 0, -0.34, 0.05);
    addMesh(p, new THREE.BoxGeometry(0.168, 0.04, 0.292), limeMat, 0, -0.4, 0.05);
    return p;
  };
  const leftLegPivot = makeLeg(1);
  const rightLegPivot = makeLeg(-1);

  const stunRing = buildStunStarsRing();
  stunRing.position.set(0, 1.88, 0);
  bodyGroup.add(stunRing);

  enableShadows(root);

  const parts = {
    bodyGroup,
    torsoGroup,
    headGroup,
    jaw,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    stunRing,
  };

  root.userData = {
    kind: "meme_dilly",
    parts,
    animPhase: 0,
    outfit: "default",
    talking: false,
    setOutfit() {},
    setTalking(flag) {
      root.userData.talking = Boolean(flag);
    },
    setSignText() {},
  };
  return root;
}

// ---------------------------------------------------------------------------
// Main Character Factory: makeCharacter(kind, opts = {})
// ---------------------------------------------------------------------------

const MODEL_ALIASES = {
  reporter_brenda: "reporter",
  conspiracy_dan: "conspiracy",
  informant_ham: "informant",
  sigma: "meme_sigma",
  dilly_pickle: "meme_dilly",
};

export function makeCharacter(kind = "civilian", opts = {}) {
  const rawKind = String(kind || "civilian").toLowerCase();
  const k = MODEL_ALIASES[rawKind] || rawKind;

  // 1) Playable Detective with 4 swappable outfits
  if (k === "player") {
    return buildPlayerCharacter(opts);
  }

  // 2) The Flopper & Sir Flopper!
  if (k === "flopper" || k === "sir_flopper") {
    const isSir = k === "sir_flopper";
    const built = makeFlopperMesh({
      sirFlopper: isSir,
      scale: opts.scale !== undefined ? opts.scale : isSir ? 1.25 : 0.95,
    });
    const stunRing = buildStunStarsRing();
    stunRing.position.set(0, isSir ? 1.32 : 1.0, 0);
    built.parts.bodyGroup.add(stunRing);
    built.parts.stunRing = stunRing;

    built.root.userData = {
      kind: k,
      parts: built.parts,
      animPhase: opts.phase || 0,
      outfit: "default",
      talking: false,
      setOutfit() {},
      setTalking(flag) {
        built.root.userData.talking = Boolean(flag);
      },
      setSignText() {},
    };
    return built.root;
  }

  // 3) Dilly Gaming Pickle Mascot
  if (k === "meme_dilly") {
    return buildDillyPickle();
  }

  // 4) All Humanoid Cast Members
  let built;
  let headRes;

  if (k === "john_pork") {
    // THE STAR! Charcoal/black puffer streetwear jacket over white tee, shiny gold chain,
    // slim jeans, white-and-pink high-top sneakers, glowing smartphone in right hand!
    built = buildHumanoidRig({
      puffer: true,
      torsoColor: 0x1b1e26,
      sleeveColor: 0x1d2029,
      torsoRoughness: 0.42,
      torsoMetalness: 0.15,
      goldChain: true,
      pantsColor: 0x26354d,
      shoeColor: 0xfafafa,
      shoeAccentColor: 0xf48fb1,
      highTops: true,
      handColor: 0xf4a4a8,
    });
    headRes = buildPigHead({ fadeHair: true, hairColor: 0x3b2416, irisColor: 0x5c3a21 });
    headRes.headGroup.position.set(0, 1.42, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;
    built.parts.snout = headRes.snout;

    // Glowing smartphone in John Pork's right hand!
    const phone = new THREE.Group();
    phone.position.set(0.02, -0.49, 0.08);
    phone.rotation.set(-0.65, 0.2, 0);
    addMesh(phone, new THREE.BoxGeometry(0.11, 0.21, 0.018), matStd(0x161820, { roughness: 0.2, metalness: 0.75 }));
    const screenTex = getPhoneScreenTexture();
    const screenMat = matStd(0xffffff, {
      map: screenTex,
      roughness: 0.1,
      emissive: 0x99e8ff,
      emissiveIntensity: 0.65,
    });
    addMesh(phone, new THREE.PlaneGeometry(0.096, 0.188), screenMat, 0, 0, 0.011);
    built.parts.rightArmPivot.add(phone);
    built.parts.phoneScreenMat = screenMat;
  } else if (k === "tim_cheese") {
    // THE SUSPECT! Anthropomorphic bipedal mouse in Swiss-cheese yellow trench coat,
    // tilted dark fedora, purple tie, wagging pink mouse tail, clutching "TOP SECRET" metal briefcase!
    const cheeseTex = getCheeseCoatTexture();
    built = buildHumanoidRig({
      trenchCoat: true,
      torsoColor: 0xf0c942,
      torsoMap: cheeseTex,
      sleeveColor: 0xf0c942,
      sleeveMap: cheeseTex,
      beltColor: 0x614412,
      shirtColor: 0xf7f4e8,
      tieColor: 0x7b2cbf,
      pantsColor: 0x26232b,
      shoeColor: 0x1a171e,
      shoeAccentColor: 0x352f3d,
      handColor: 0x8e8780,
    });
    headRes = buildMouseHead();
    headRes.headGroup.position.set(0, 1.41, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;
    built.parts.snout = headRes.snout;

    // Tilted dark fedora hat with purple band!
    const fedora = buildFedora(0x1d1c26, 0x7b2cbf);
    fedora.position.set(0.02, 0.31, 0.01);
    fedora.rotation.set(0.12, 0.06, -0.18);
    headRes.headGroup.add(fedora);

    // Long curved pink mouse tail wagging behind him!
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.78, -0.16);
    const tailMat = matStd(0xf09fb0, { roughness: 0.52 });
    const tailSegs = [];
    let parentSeg = tailPivot;
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Group();
      if (i > 0) seg.position.set(0, -0.02, -0.14);
      const rad = 0.028 * (1 - i * 0.11);
      addMesh(seg, new THREE.CapsuleGeometry(rad, 0.12, 5, 8), tailMat, 0, -0.01, -0.07, Math.PI / 2 - 0.18 + i * 0.14, 0, 0);
      parentSeg.add(seg);
      tailSegs.push(seg);
      parentSeg = seg;
    }
    built.parts.bodyGroup.add(tailPivot);
    built.parts.tailPivot = tailPivot;
    built.parts.tailSegs = tailSegs;

    // Metal briefcase labeled "TOP SECRET" in right hand!
    const caseGrp = new THREE.Group();
    caseGrp.position.set(-0.04, -0.58, 0.04);
    const steelMat = matStd(0x4f5966, { roughness: 0.28, metalness: 0.78 });
    const labelTex = getTopSecretTexture();
    const labelMat = matStd(0xffffff, { map: labelTex, roughness: 0.35, metalness: 0.45 });
    const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.34, 0.48), [
      labelMat,
      labelMat,
      steelMat,
      steelMat,
      steelMat,
      steelMat,
    ]);
    caseGrp.add(caseMesh);
    // Handle
    addMesh(caseGrp, new THREE.TorusGeometry(0.065, 0.014, 6, 12, Math.PI), matStd(0x1a1d22, { roughness: 0.5 }), 0, 0.17, 0, 0, Math.PI / 2, 0);
    built.parts.rightArmPivot.add(caseGrp);
  } else if (k === "detective_pig") {
    // Pig head with thick noir mustache, PPD cap/fedora, blue trench coat, gold star badge & donut in pocket!
    built = buildHumanoidRig({
      trenchCoat: true,
      torsoColor: 0x223b66,
      sleeveColor: 0x223b66,
      beltColor: 0x16223b,
      shirtColor: 0xdce8f8,
      tieColor: 0x151e33,
      goldBadge: true,
      pocketDonut: true,
      pantsColor: 0x1a263d,
      shoeColor: 0x16161c,
      handColor: 0xf4a4a8,
    });
    headRes = buildPigHead({ mustache: true, hairColor: 0x332016 });
    headRes.headGroup.position.set(0, 1.42, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;
    built.parts.snout = headRes.snout;

    const cap = buildPoliceCap(0x1a2f56);
    cap.position.set(0, 0.34, 0.02);
    headRes.headGroup.add(cap);
  } else if (k === "protest_leader") {
    // Hoodie, megaphone held to mouth, bobbing 3D picket sign!
    built = buildHumanoidRig({
      hoodie: true,
      torsoColor: 0xd92646,
      hoodColor: 0xb81d39,
      pantsColor: 0x222634,
      shoeColor: 0xf7f7f7,
      shoeAccentColor: 0xd92646,
      handColor: 0xe6b48e,
    });
    headRes = buildHumanHead({
      skinColor: 0xe6b48e,
      hairStyle: "beanie",
      beanieColor: 0xffc82c,
    });
    headRes.headGroup.position.set(0, 1.41, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;

    // 3D Megaphone in right hand
    const mega = new THREE.Group();
    mega.position.set(0, -0.46, 0.14);
    mega.rotation.set(Math.PI / 2, 0, 0);
    const whiteMega = matStd(0xfafafa, { roughness: 0.35 });
    const redMega = matStd(0xe8243c, { roughness: 0.38 });
    addMesh(mega, new THREE.CylinderGeometry(0.11, 0.042, 0.28, 16, 1, true), whiteMega, 0, 0.08, 0);
    addMesh(mega, new THREE.TorusGeometry(0.11, 0.016, 8, 16), redMega, 0, 0.22, 0, Math.PI / 2, 0, 0);
    addMesh(mega, new THREE.CylinderGeometry(0.045, 0.04, 0.09, 12), redMega, 0, -0.07, 0);
    addMesh(mega, new THREE.BoxGeometry(0.036, 0.04, 0.12), matStd(0x22242a, { roughness: 0.6 }), 0, -0.03, 0.07);
    built.parts.rightArmPivot.add(mega);
    built.parts.megaphone = mega;

    // Bobbing 3D Picket Sign in left hand!
    const signText = opts.signText || PROTEST_SIGNS[0];
    const signPivot = buildProtestSign(signText);
    signPivot.position.set(0.02, -0.46, 0.06);
    built.parts.leftArmPivot.add(signPivot);
    built.parts.signPivot = signPivot;
  } else if (k === "reporter") {
    // Bright crimson news blazer, stylish hair, holding "PORK NEWS 7" cube microphone!
    built = buildHumanoidRig({
      torsoColor: 0xd92638,
      sleeveColor: 0xd92638,
      shirtColor: 0xffffff,
      tieColor: 0x1c2540,
      pantsColor: 0x20222b,
      shoeColor: 0x18181f,
      handColor: 0xf2c5a2,
    });
    headRes = buildHumanHead({
      skinColor: 0xf2c5a2,
      hairColor: 0x452818,
      hairStyle: "news_swoop",
    });
    headRes.headGroup.position.set(0, 1.41, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;

    // Press lanyard badge
    addMesh(built.parts.torsoGroup, new THREE.BoxGeometry(0.08, 0.11, 0.015), matStd(0xffffff, { roughness: 0.4 }), 0, 0.04, 0.138);
    addMesh(built.parts.torsoGroup, new THREE.BoxGeometry(0.08, 0.028, 0.018), matStd(0xd92638, { roughness: 0.4 }), 0, 0.08, 0.139);

    // "PORK NEWS 7" cube microphone in right hand!
    const mic = new THREE.Group();
    mic.position.set(0, -0.46, 0.08);
    mic.rotation.set(0.55, 0, 0);
    addMesh(mic, new THREE.CylinderGeometry(0.018, 0.016, 0.24, 10), matStd(0x282c34, { roughness: 0.3, metalness: 0.75 }), 0, 0.1, 0);
    addMesh(mic, new THREE.SphereGeometry(0.04, 10, 8), matStd(0x18191e, { roughness: 0.88 }), 0, 0.25, 0);
    const cubeTex = getNewsCubeTexture();
    const cubeMat = matStd(0xffffff, { map: cubeTex, roughness: 0.42 });
    addMesh(mic, new THREE.BoxGeometry(0.12, 0.12, 0.12), cubeMat, 0, 0.18, 0);
    built.parts.rightArmPivot.add(mic);
    built.parts.hasMic = true;
  } else if (k === "informant") {
    // Dark hooded cloak, glowing neon-cyan cyber visor, mysterious trench silhouette!
    built = buildHumanoidRig({
      trenchCoat: true,
      torsoColor: 0x141722,
      sleeveColor: 0x141722,
      beltColor: 0x0a0d14,
      shirtColor: 0x0d1018,
      pantsColor: 0x0f121a,
      shoeColor: 0x0a0c12,
      shoeAccentColor: 0x00f5ff,
      handColor: 0x1c202c,
    });
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.41, 0);
    // Shadowed mysterious face inside deep hood
    addMesh(headGroup, new THREE.SphereGeometry(0.19, 16, 14), matStd(0x0b0d14, { roughness: 0.9 }), 0, 0.16, 0);
    // Deep angular cloak hood
    const hoodMat = matStd(0x171b29, { roughness: 0.78 });
    addMesh(headGroup, new THREE.SphereGeometry(0.255, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.72), hoodMat, 0, 0.19, -0.02);
    addMesh(headGroup, new THREE.ConeGeometry(0.24, 0.24, 8), hoodMat, 0, 0.34, -0.09, -0.55, 0, 0);

    // Glowing neon-cyan cyber visor!
    const visorMat = matStd(0x00f5ff, {
      roughness: 0.1,
      metalness: 0.4,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.6,
    });
    const visor = addMesh(headGroup, new THREE.BoxGeometry(0.28, 0.058, 0.07), visorMat, 0, 0.19, 0.165);
    visor.scale.set(1, 1, 1);

    // Subtle neon collar trim
    addMesh(built.parts.torsoGroup, new THREE.BoxGeometry(0.35, 0.024, 0.25), visorMat, 0, 0.33, -0.01);

    const jaw = new THREE.Group();
    headGroup.add(jaw);
    built.parts.bodyGroup.add(headGroup);
    built.parts.headGroup = headGroup;
    built.parts.jaw = jaw;
  } else if (k === "police") {
    // Porksville PD navy uniform, cap, shiny badge, sunglasses!
    built = buildHumanoidRig({
      torsoColor: 0x1a2d54,
      sleeveColor: 0x1a2d54,
      shirtColor: 0x1a2d54,
      tieColor: 0x0d1528,
      goldBadge: true,
      pantsColor: 0x142240,
      shoeColor: 0x111218,
      handColor: 0xe8b996,
    });
    // Utility belt
    addMesh(built.parts.torsoGroup, new THREE.BoxGeometry(0.47, 0.068, 0.27), matStd(0x12141a, { roughness: 0.45 }), 0, -0.24, 0);
    addMesh(built.parts.torsoGroup, new THREE.BoxGeometry(0.07, 0.072, 0.04), matStd(0xd8dde6, { roughness: 0.2, metalness: 0.85 }), 0, -0.24, 0.13);

    const seed = opts.seed || _autoSeed++;
    const rnd = seededRand(seed * 97);
    const skinTones = [0xf2c49e, 0xd49a6a, 0x8d5524, 0xf4a4a8];
    const skin = skinTones[Math.floor(rnd() * skinTones.length)];
    headRes =
      skin === 0xf4a4a8
        ? buildPigHead({ hairColor: 0x261a14 })
        : buildHumanHead({ skinColor: skin, hairColor: 0x221a14, hairStyle: "short" });
    headRes.headGroup.position.set(0, 1.41, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;

    const cap = buildPoliceCap(0x16274a);
    cap.position.set(0, 0.34, 0.01);
    headRes.headGroup.add(cap);

    const shades = buildSunglasses(false);
    shades.position.set(0, 0.195, 0.205);
    headRes.headGroup.add(shades);
  } else if (k === "conspiracy") {
    // Wild eyes, shiny metallic TINFOIL HAT CONE on head, holding rolled conspiracy chart!
    built = buildHumanoidRig({
      torsoColor: 0x4b5c3e,
      sleeveColor: 0x6b5638,
      shirtColor: 0xe6dcc5,
      pantsColor: 0x3b3830,
      shoeColor: 0x4a3b2c,
      handColor: 0xf1c7a4,
    });
    headRes = buildHumanHead({
      skinColor: 0xf1c7a4,
      hairColor: 0x5c4a38,
      hairStyle: "wild",
      wildEyes: true,
    });
    headRes.headGroup.position.set(0, 1.41, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;

    // SHINY METALLIC TINFOIL HAT CONE!
    const foilMat = matStd(0xe4ecf4, { roughness: 0.16, metalness: 0.94 });
    const foilHat = new THREE.Group();
    foilHat.position.set(0, 0.32, 0);
    addMesh(foilHat, new THREE.ConeGeometry(0.24, 0.42, 9), foilMat, 0, 0.18, 0);
    addMesh(foilHat, new THREE.TorusGeometry(0.225, 0.032, 7, 14), foilMat, 0, 0, 0, Math.PI / 2, 0, 0);
    // Little bent antenna tip!
    addMesh(foilHat, new THREE.CylinderGeometry(0.012, 0.018, 0.12, 6), foilMat, 0.02, 0.41, 0, 0, 0, -0.35);
    headRes.headGroup.add(foilHat);

    // Rolled conspiracy chart held in right hand!
    const chartTex = getConspiracyChartTexture();
    const chartMat = matStd(0xffffff, { map: chartTex, roughness: 0.72 });
    const chart = new THREE.Group();
    chart.position.set(0, -0.46, 0.12);
    chart.rotation.set(0.75, 0.2, 0.25);
    addMesh(chart, new THREE.CylinderGeometry(0.055, 0.055, 0.48, 12), chartMat, 0, 0, 0);
    // Partially unrolled flap showing red-string chart!
    addMesh(chart, new THREE.PlaneGeometry(0.26, 0.38), matStd(0xffffff, { map: chartTex, roughness: 0.72, side: THREE.DoubleSide }), 0.12, 0, 0.04, 0, 0.25, 0);
    built.parts.rightArmPivot.add(chart);
  } else if (k === "meme_sigma") {
    // Chiseled grey-stone mega-chin gigachad suit guy!
    built = buildHumanoidRig({
      broadShoulders: true,
      torsoColor: 0x262930,
      sleeveColor: 0x262930,
      shirtColor: 0xd8dce3,
      tieColor: 0x16181c,
      pantsColor: 0x1c1e24,
      shoeColor: 0x111216,
      handColor: 0x989fa8,
    });
    headRes = buildSigmaHead();
    headRes.headGroup.position.set(0, 1.42, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;
  } else if (k === "cheese_guard") {
    // Cheddar Corp tactical security guard: black suit, Swiss-cheese yellow armor vest, dark shades & earpiece!
    const cheeseTex = getCheeseCoatTexture();
    built = buildHumanoidRig({
      broadShoulders: true,
      torsoColor: 0xf2c12e,
      torsoMap: cheeseTex,
      sleeveColor: 0x181a22,
      pantsColor: 0x161820,
      shoeColor: 0x101218,
      handColor: 0xdca882,
    });
    // Tactical shoulder pads & utility belt
    const armorMat = matStd(0x20242e, { roughness: 0.4, metalness: 0.5 });
    addMesh(built.parts.torsoGroup, new THREE.BoxGeometry(0.62, 0.1, 0.28), armorMat, 0, 0.24, 0);
    addMesh(built.parts.torsoGroup, new THREE.BoxGeometry(0.58, 0.08, 0.28), armorMat, 0, -0.22, 0);
    headRes = buildHumanHead({ skinColor: 0xdca882, hairColor: 0x1c1816, hairStyle: "short" });
    headRes.headGroup.position.set(0, 1.42, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;
    const shades = buildSunglasses(false);
    shades.position.set(0, 0.195, 0.195);
    headRes.headGroup.add(shades);
    // Yellow tactical helmet/cap
    const helm = buildPoliceCap(0xd9a61e);
    helm.position.set(0, 0.34, 0.01);
    headRes.headGroup.add(helm);
  } else if (k === "witness_carl") {
    // Nervous Oink & Dine witness Carl: retro teal bomber jacket, beanie, holding a steaming diner coffee cup!
    built = buildHumanoidRig({
      hoodie: true,
      torsoColor: 0x2c7a7b,
      hoodColor: 0x1d4f52,
      pantsColor: 0x3b352e,
      shoeColor: 0xe6e2d8,
      shoeAccentColor: 0x2c7a7b,
      handColor: 0xf1c29b,
    });
    headRes = buildHumanHead({
      skinColor: 0xf1c29b,
      hairStyle: "beanie",
      beanieColor: 0xc95b2b,
    });
    headRes.headGroup.position.set(0, 1.41, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;
    // Diner coffee cup in right hand!
    const cup = new THREE.Group();
    cup.position.set(0, -0.46, 0.08);
    addMesh(cup, new THREE.CylinderGeometry(0.052, 0.04, 0.14, 12), matStd(0xfafafa, { roughness: 0.35 }), 0, 0.02, 0);
    addMesh(cup, new THREE.CylinderGeometry(0.056, 0.056, 0.022, 12), matStd(0x1f1c1a, { roughness: 0.4 }), 0, 0.095, 0);
    addMesh(cup, new THREE.CylinderGeometry(0.049, 0.045, 0.055, 12), matStd(0xc98c4d, { roughness: 0.8 }), 0, 0.015, 0);
    built.parts.rightArmPivot.add(cup);
  } else {
    // 'civilian' & 'protester' — seeded stylish Porksville residents!
    const seed = opts.seed !== undefined ? opts.seed : _autoSeed++;
    const rnd = seededRand(seed * 1337 + 17);

    const jacketColors = [
      0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d, 0x8338ec,
      0xff006e, 0x3a86ff, 0x52b788, 0xfb8500, 0x6d597a,
    ];
    const pantsColors = [0x263248, 0x1e2028, 0x3d352e, 0x2b3e50, 0x383c47];
    const skinColors = [0xf2c29b, 0xd89d6a, 0x9c6239, 0xf6d3b8, 0x6d4226, 0xf4a4a8];
    const hairColors = [0x1c1614, 0x4a2e19, 0x9c6c32, 0xd9a84e, 0x8a2828, 0x385599];
    const hairStyles = ["short", "bob", "beanie", "news_swoop"];

    const torsoColor = opts.color || jacketColors[Math.floor(rnd() * jacketColors.length)];
    const pantsColor = pantsColors[Math.floor(rnd() * pantsColors.length)];
    const skinColor = skinColors[Math.floor(rnd() * skinColors.length)];
    const hairColor = hairColors[Math.floor(rnd() * hairColors.length)];
    const hairStyle = hairStyles[Math.floor(rnd() * hairStyles.length)];
    const isHoodie = rnd() > 0.45;

    built = buildHumanoidRig({
      hoodie: isHoodie,
      torsoColor,
      hoodColor: torsoColor,
      pantsColor,
      shoeColor: rnd() > 0.5 ? 0xf5f5f7 : 0x23262e,
      shoeAccentColor: torsoColor,
      handColor: skinColor,
    });

    // ~20% of Porksville citizens are stylish pig residents!
    if (skinColor === 0xf4a4a8) {
      headRes = buildPigHead({ fadeHair: rnd() > 0.4, hairColor });
    } else {
      headRes = buildHumanHead({
        skinColor,
        hairColor,
        hairStyle,
        beanieColor: jacketColors[Math.floor(rnd() * jacketColors.length)],
      });
    }
    headRes.headGroup.position.set(0, 1.41, 0);
    built.parts.bodyGroup.add(headRes.headGroup);
    built.parts.headGroup = headRes.headGroup;
    built.parts.jaw = headRes.jaw;

    if (rnd() > 0.72) {
      const shades = buildSunglasses(false);
      shades.position.set(0, 0.195, 0.195);
      headRes.headGroup.add(shades);
    }

    // Protesters carry hilarious CanvasTexture protest signs!
    if (k === "protester") {
      const signText =
        opts.signText || PROTEST_SIGNS[Math.floor(rnd() * PROTEST_SIGNS.length)];
      const signPivot = buildProtestSign(signText);
      signPivot.position.set(0.02, -0.46, 0.06);
      built.parts.leftArmPivot.add(signPivot);
      built.parts.signPivot = signPivot;
    }
  }

  enableShadows(built.root);

  built.root.userData = {
    kind: k,
    parts: built.parts,
    animPhase: opts.phase || Math.random() * Math.PI * 2,
    outfit: "default",
    talking: false,
    setOutfit() {},
    setTalking(flag) {
      built.root.userData.talking = Boolean(flag);
    },
    setSignText(text) {
      const sp = built.parts.signPivot;
      if (!sp || !sp.userData.boardMesh) return;
      const tex = makeProtestSignTexture(text);
      const mats = sp.userData.boardMesh.material;
      if (Array.isArray(mats)) {
        if (mats[4]) {
          mats[4].map = tex;
          mats[4].needsUpdate = true;
        }
        if (mats[5]) {
          mats[5].map = tex;
          mats[5].needsUpdate = true;
        }
      }
    },
  };

  return built.root;
}

// ---------------------------------------------------------------------------
// Character Animation System: animateCharacter(obj, state, dt)
// ---------------------------------------------------------------------------

function lerpAngle(cur, target, t) {
  return cur + (target - cur) * Math.min(1, t);
}

function animateFlopperRig(flopperParts, t, intensity = 1.0, isSir = false) {
  if (!flopperParts) return;
  const speed = 18 * intensity;
  if (flopperParts.tailPivot) {
    flopperParts.tailPivot.rotation.y = Math.sin(t * speed) * 0.62 * intensity;
  }
  if (flopperParts.leftFinPivot) {
    flopperParts.leftFinPivot.rotation.z = Math.sin(t * (speed + 4)) * 0.55;
    flopperParts.leftFinPivot.rotation.y = Math.cos(t * (speed + 2)) * 0.35;
  }
  if (flopperParts.rightFinPivot) {
    flopperParts.rightFinPivot.rotation.z = -Math.sin(t * (speed + 4)) * 0.55;
    flopperParts.rightFinPivot.rotation.y = -Math.cos(t * (speed + 2)) * 0.35;
  }
  if (flopperParts.mouth) {
    const s = 1 + Math.sin(t * 9) * 0.14;
    flopperParts.mouth.scale.set(s, s, 1);
  }
  if (isSir) {
    if (flopperParts.crownGroup) {
      flopperParts.crownGroup.rotation.y = t * 1.4;
      flopperParts.crownGroup.position.y = 0.92 + Math.sin(t * 3.5) * 0.05;
    }
    if (flopperParts.haloGroup) {
      flopperParts.haloGroup.rotation.y = -t * 2.1;
      flopperParts.haloGroup.position.y = 0.92 + Math.cos(t * 3.5) * 0.04;
    }
  }
}

export function animateCharacter(obj, state = {}, dt = 0.016) {
  if (!obj || !obj.userData || !obj.userData.parts) return;
  const step = Math.min(Math.max(dt || 0.016, 0), 0.1);
  const ud = obj.userData;
  const p = ud.parts;
  const kind = ud.kind;
  const st = state || {};

  const moving = Boolean(st.moving || (st.speed && Math.abs(st.speed) > 0.2));
  const sprinting = Boolean(st.sprinting);
  const jumping = Boolean(st.jumping);
  const crouching = Boolean(st.crouching);
  const talking = Boolean(st.talking || ud.talking);
  const fleeing = Boolean(st.fleeing);
  const stunned = Boolean(st.stunned);
  const protesting = Boolean(st.protesting);
  const waving = Boolean(st.waving);
  const holdingFlopper = Boolean(st.holdingFlopper);

  const freq = fleeing ? 14 : sprinting ? 11.5 : moving ? 8.2 : 2.6;
  ud.animPhase = (ud.animPhase || 0) + step * freq;
  const t = ud.animPhase;
  const blend = Math.min(1, step * 14);

  // Stunned spinning stars indicator (works for both fish & humanoids!)
  if (p.stunRing) {
    p.stunRing.visible = stunned;
    if (stunned) {
      p.stunRing.rotation.y += step * 5.2;
      p.stunRing.rotation.z = Math.sin(t * 2.2) * 0.15;
    }
  }

  // ---- Aquatic Flopper & Sir Flopper Animation ----
  if (kind === "flopper" || kind === "sir_flopper") {
    const isSir = kind === "sir_flopper";
    const fishTime = (ud._fishClock = (ud._fishClock || 0) + step);
    const intensity = stunned ? 0.4 : fleeing || moving ? 1.35 : talking ? 1.15 : 1.0;
    animateFlopperRig(p, fishTime, intensity, isSir);

    if (p.bodyGroup) {
      if (isSir) {
        // Sir Flopper levitates mystically while wiggling fins and talking!
        const hoverY = 0.28 + Math.sin(fishTime * 3.2) * 0.12 + (talking ? Math.abs(Math.sin(fishTime * 9)) * 0.06 : 0);
        p.bodyGroup.position.y = lerpAngle(p.bodyGroup.position.y, hoverY, blend);
        p.bodyGroup.rotation.z = Math.sin(fishTime * 4.5) * 0.14;
        p.bodyGroup.rotation.x = Math.cos(fishTime * 3.0) * 0.08 + (talking ? Math.sin(fishTime * 11) * 0.1 : 0);
      } else {
        // Regular Flopper: frantic comedic hopping & flopping on the pavement!
        const hopWave = Math.abs(Math.sin(fishTime * (moving ? 6.5 : 4.2)));
        const flopY = stunned ? 0.04 : Math.pow(hopWave, 1.6) * (moving ? 0.42 : 0.28);
        p.bodyGroup.position.y = lerpAngle(p.bodyGroup.position.y, flopY, blend);
        p.bodyGroup.rotation.z = stunned
          ? Math.PI * 0.45
          : Math.sin(fishTime * 9.5) * 0.65;
        p.bodyGroup.rotation.x = Math.cos(fishTime * 8.2) * 0.25;
      }
    }
    return;
  }

  // ---- Humanoid & Dilly Pickle Animation ----
  const speedRatio = st.speed !== undefined ? Math.min(1.4, Math.abs(st.speed) / 6.5) : moving ? 1.0 : 0;
  const swingAmp = fleeing ? 1.15 : sprinting ? 0.95 : moving ? 0.62 * Math.max(0.45, speedRatio) : 0;

  let targetBodyY = 0;
  let targetBodyPitch = 0;
  let targetBodyRoll = 0;
  let targetBodyYaw = 0;
  let targetHeadPitch = 0;
  let targetHeadYaw = 0;
  let targetHeadRoll = 0;

  let lLegX = 0;
  let rLegX = 0;
  let lArmX = 0;
  let rArmX = 0;
  let lArmZ = 0.08;
  let rArmZ = -0.08;

  if (stunned) {
    // Woozy dazed sway
    targetBodyPitch = 0.12 + Math.sin(t * 1.4) * 0.08;
    targetBodyRoll = Math.sin(t * 1.9) * 0.18;
    targetHeadPitch = 0.28;
    targetHeadYaw = Math.sin(t * 2.6) * 0.35;
    lArmX = 0.25 + Math.sin(t * 2.1) * 0.2;
    rArmX = 0.25 - Math.sin(t * 2.1) * 0.2;
    lArmZ = 0.35;
    rArmZ = -0.35;
  } else if (jumping) {
    targetBodyY = 0.05;
    targetBodyPitch = 0.1;
    lLegX = -0.55;
    rLegX = 0.45;
    lArmX = -0.95;
    rArmX = -0.85;
    lArmZ = 0.32;
    rArmZ = -0.32;
  } else if (moving || fleeing) {
    lLegX = Math.sin(t) * swingAmp;
    rLegX = -Math.sin(t) * swingAmp;
    lArmX = -Math.sin(t) * swingAmp * 0.85;
    rArmX = Math.sin(t) * swingAmp * 0.85;

    const bounce = Math.abs(Math.sin(t)) * (sprinting || fleeing ? 0.09 : 0.05);
    targetBodyY = (crouching ? -0.3 : 0) + bounce;
    targetBodyPitch = crouching ? 0.28 : sprinting ? 0.18 : 0.07;
    targetBodyYaw = Math.sin(t) * 0.08;

    if (fleeing) {
      // Frantic arms waving overhead & panicked head shakes!
      lArmX = -2.35 + Math.sin(t * 1.4) * 0.45;
      rArmX = -2.35 - Math.sin(t * 1.4) * 0.45;
      lArmZ = 0.35;
      rArmZ = -0.35;
      targetHeadYaw = Math.sin(t * 1.8) * 0.42;
    }
  } else {
    // Idle breathing
    targetBodyY = (crouching ? -0.32 : 0) + Math.sin(t * 0.9) * 0.018;
    targetBodyPitch = crouching ? 0.26 : 0;
    lArmX = Math.sin(t * 0.9) * 0.04;
    rArmX = -Math.sin(t * 0.9) * 0.04;
  }

  // Special character props & gestures overlay
  if (!stunned) {
    if (protesting) {
      // Energetic chant bounce + pumping protest sign up and down!
      const chant = Math.sin(t * 2.1);
      targetBodyY += Math.abs(chant) * 0.06;
      lArmX = -1.75 + chant * 0.45;
      lArmZ = 0.15;
      if (p.megaphone) {
        rArmX = -1.35;
        rArmZ = 0.22;
      } else {
        rArmX = -1.1 + Math.cos(t * 2.1) * 0.35;
      }
      targetHeadPitch = -0.08 + chant * 0.12;
    } else if (p.signPivot) {
      // Hold sign proudly upright even when walking/idle
      lArmX = -1.35 + Math.sin(t) * 0.12;
    }

    if (p.megaphone && !protesting && talking) {
      rArmX = -1.38;
      rArmZ = 0.24;
    }

    if (p.hasMic) {
      // Reporter holds "PORK NEWS 7" mic up while speaking
      rArmX = talking ? -1.15 + Math.sin(t * 3.0) * 0.12 : -0.78;
      rArmZ = 0.16;
    }

    if (kind === "john_pork" && !fleeing) {
      // John Pork holds his glowing calling smartphone up smoothly!
      rArmX = talking ? -1.15 + Math.sin(t * 2.2) * 0.1 : -0.82;
      rArmZ = 0.15;
      if (p.phoneScreenMat) {
        p.phoneScreenMat.emissiveIntensity = 0.55 + Math.sin(t * 3.5) * 0.25;
      }
    }

    if (waving) {
      rArmX = -2.55;
      rArmZ = -0.35 + Math.sin(t * 4.2) * 0.45;
    }

    // Talking animation (nodding, gesturing, jaw/mouth chatter)
    if (talking) {
      targetHeadPitch += Math.sin(t * 4.5) * 0.12;
      targetHeadRoll += Math.cos(t * 2.8) * 0.09;
      if (!protesting && !waving && !holdingFlopper) {
        lArmX = lerpAngle(lArmX, -0.65 + Math.sin(t * 3.6) * 0.22, 0.7);
      }
      if (p.jaw) {
        p.jaw.position.y =
          (p.jaw.userData.baseY !== undefined
            ? p.jaw.userData.baseY
            : (p.jaw.userData.baseY = p.jaw.position.y)) -
          Math.abs(Math.sin(t * 6.5)) * 0.022;
      }
    } else if (p.jaw && p.jaw.userData.baseY !== undefined) {
      p.jaw.position.y = lerpAngle(p.jaw.position.y, p.jaw.userData.baseY, blend);
    }

    // Player holding live wiggling 3D Flopper!
    if (p.heldFlopper) {
      p.heldFlopper.visible = holdingFlopper;
      if (holdingFlopper) {
        rArmX = -1.08 + Math.sin(t * 2.4) * 0.08;
        rArmZ = -0.05;
        const holdClock = (ud._holdFlopClock = (ud._holdFlopClock || 0) + step);
        animateFlopperRig(p.heldFlopper.userData.flopperParts, holdClock, 1.35, false);
        p.heldFlopper.rotation.z = -0.15 + Math.sin(holdClock * 16) * 0.22;
      }
    }

    // Flopper King outfit mini-Flopper crown wiggles on head!
    if (p.crownFlopperParts) {
      const crownClock = (ud._crownClock = (ud._crownClock || 0) + step);
      animateFlopperRig(p.crownFlopperParts, crownClock, 0.85, false);
    }
  }

  // Apply smoothed transforms
  if (p.bodyGroup) {
    p.bodyGroup.position.y = lerpAngle(p.bodyGroup.position.y, targetBodyY, blend);
    p.bodyGroup.rotation.x = lerpAngle(p.bodyGroup.rotation.x, targetBodyPitch, blend);
    p.bodyGroup.rotation.z = lerpAngle(p.bodyGroup.rotation.z, targetBodyRoll, blend);
    p.bodyGroup.rotation.y = lerpAngle(p.bodyGroup.rotation.y, targetBodyYaw, blend);
  }
  if (p.headGroup) {
    p.headGroup.rotation.x = lerpAngle(p.headGroup.rotation.x, targetHeadPitch, blend);
    p.headGroup.rotation.y = lerpAngle(p.headGroup.rotation.y, targetHeadYaw, blend);
    p.headGroup.rotation.z = lerpAngle(p.headGroup.rotation.z, targetHeadRoll, blend);
  }
  if (p.leftLegPivot) p.leftLegPivot.rotation.x = lerpAngle(p.leftLegPivot.rotation.x, lLegX, blend);
  if (p.rightLegPivot) p.rightLegPivot.rotation.x = lerpAngle(p.rightLegPivot.rotation.x, rLegX, blend);
  if (p.leftArmPivot) {
    p.leftArmPivot.rotation.x = lerpAngle(p.leftArmPivot.rotation.x, lArmX, blend);
    p.leftArmPivot.rotation.z = lerpAngle(p.leftArmPivot.rotation.z, lArmZ, blend);
  }
  if (p.rightArmPivot) {
    p.rightArmPivot.rotation.x = lerpAngle(p.rightArmPivot.rotation.x, rArmX, blend);
    p.rightArmPivot.rotation.z = lerpAngle(p.rightArmPivot.rotation.z, rArmZ, blend);
  }

  // Tim Cheese's twitchy, shifty pink mouse tail & twitchy snout!
  if (p.tailPivot) {
    const tailClock = (ud._tailClock = (ud._tailClock || 0) + step * (fleeing ? 12 : moving ? 7 : 4.2));
    p.tailPivot.rotation.y = Math.sin(tailClock) * 0.42;
    if (p.tailSegs) {
      for (let i = 1; i < p.tailSegs.length; i++) {
        p.tailSegs[i].rotation.y = Math.sin(tailClock - i * 0.55) * 0.24;
      }
    }
    if (p.snout) {
      p.snout.rotation.z = Math.sin(tailClock * 2.6) * 0.06;
    }
  }
}

// ---------------------------------------------------------------------------
// Throwable Live 3D Flopper Projectile System!
// ---------------------------------------------------------------------------

function spawnSplashBurst(proj, count = 8) {
  const dropGeo = new THREE.SphereGeometry(0.055, 6, 6);
  const dropMat = matStd(0x7ef2ff, {
    roughness: 0.08,
    metalness: 0.15,
    emissive: 0x38d8ff,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.85,
  });

  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const spd = 1.8 + Math.random() * 2.6;
    const m = new THREE.Mesh(dropGeo, dropMat.clone());
    m.position.set(0, 0.06, 0);
    proj.splashGroup.add(m);
    proj.splashes.push({
      mesh: m,
      vx: Math.cos(ang) * spd,
      vy: 2.2 + Math.random() * 2.4,
      vz: Math.sin(ang) * spd,
      life: 0.52 + Math.random() * 0.2,
      age: 0,
    });
  }
}

export function createFlopperProjectile(origin, velocity) {
  const ox = origin && origin.x !== undefined ? origin.x : 0;
  const oy = origin && origin.y !== undefined ? origin.y : 1.3;
  const oz = origin && origin.z !== undefined ? origin.z : 0;

  const vx = velocity && velocity.x !== undefined ? velocity.x : 0;
  const vy = velocity && velocity.y !== undefined ? velocity.y : 4.5;
  const vz = velocity && velocity.z !== undefined ? velocity.z : 14;

  const container = new THREE.Group();
  container.position.set(ox, oy, oz);

  const built = makeFlopperMesh({ scale: 0.62 });
  // Center fish nicely around local origin for comedic mid-air tumbling
  built.parts.bodyGroup.position.set(0, -0.34, 0);
  container.add(built.root);

  const splashGroup = new THREE.Group();
  container.add(splashGroup);

  return {
    mesh: container,
    fishRoot: built.root,
    fishParts: built.parts,
    splashGroup,
    splashes: [],
    pos: new THREE.Vector3(ox, oy, oz),
    vel: new THREE.Vector3(vx, vy, vz),
    age: 0,
    maxAge: 6.0,
    bounces: 0,
    alive: true,
    flopClock: 0,
    spinX: 6.5,
    spinZ: 4.0,
    hitTargets: new Set(),
  };
}

function getTargetPos(target) {
  if (!target) return null;
  if (typeof target.x === "number" && typeof target.z === "number") {
    return {
      x: target.x,
      y: typeof target.y === "number" ? target.y : 0,
      z: target.z,
    };
  }
  if (target.pos) return target.pos;
  if (target.position) return target.position;
  if (target.mesh && target.mesh.position) return target.mesh.position;
  return null;
}

export function updateFlopperProjectiles(list, dt, world, npcs, onHit) {
  if (!Array.isArray(list) || list.length === 0) return;
  const step = Math.min(Math.max(dt || 0.016, 0), 0.1);
  const gravity = 20.0;

  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    if (!p || !p.alive) {
      if (p && p.mesh && p.mesh.parent) p.mesh.parent.remove(p.mesh);
      list.splice(i, 1);
      continue;
    }

    p.age += step;
    p.flopClock += step;

    // Integrate parabolic flight
    p.vel.y -= gravity * step;
    p.pos.x += p.vel.x * step;
    p.pos.y += p.vel.y * step;
    p.pos.z += p.vel.z * step;

    // Resolve horizontal obstacle collisions against Porksville buildings/props
    const inUnderground = p.pos.y < -8;
    if (world && typeof world.resolveCircleCollisions === "function") {
      const prevX = p.pos.x;
      const prevZ = p.pos.z;
      const probe = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      const res = world.resolveCircleCollisions(probe, 0.35, inUnderground);
      const outX = res && typeof res.x === "number" ? res.x : probe.x;
      const outZ = res && typeof res.z === "number" ? res.z : probe.z;
      const dx = outX - prevX;
      const dz = outZ - prevZ;
      if (dx * dx + dz * dz > 1e-6) {
        p.pos.x = outX;
        p.pos.z = outZ;
        // Bounce off wall!
        const len = Math.hypot(dx, dz);
        const nx = dx / len;
        const nz = dz / len;
        const dot = p.vel.x * nx + p.vel.z * nz;
        if (dot < 0) {
          p.vel.x -= 1.65 * dot * nx;
          p.vel.z -= 1.65 * dot * nz;
          spawnSplashBurst(p, 6);
        }
      }
    }

    // Ground bounce & frantic pavement flopping!
    const groundY =
      world && typeof world.getGroundY === "function"
        ? world.getGroundY(p.pos.x, p.pos.z, inUnderground)
        : world && typeof world.getGroundHeight === "function"
        ? world.getGroundHeight(p.pos.x, p.pos.z)
        : 0;
    const minY = groundY + 0.22;

    if (p.pos.y <= minY) {
      p.pos.y = minY;
      if (Math.abs(p.vel.y) > 1.8) {
        p.vel.y = Math.abs(p.vel.y) * 0.52;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
        p.bounces += 1;
        spawnSplashBurst(p, p.bounces === 1 ? 10 : 6);
      } else {
        // Live fish keeps comedically flopping & hopping around on the asphalt!
        p.vel.x *= Math.max(0, 1 - step * 3.5);
        p.vel.z *= Math.max(0, 1 - step * 3.5);
        if (Math.sin(p.flopClock * 11) > 0.88) {
          p.vel.y = 2.6 + Math.random() * 1.4;
          p.vel.x += (Math.random() - 0.5) * 1.8;
          p.vel.z += (Math.random() - 0.5) * 1.8;
          spawnSplashBurst(p, 4);
        } else {
          p.vel.y = 0;
        }
      }
    }

    // Check collisions with NPCs (or chase vehicles / suspects!)
    if (Array.isArray(npcs)) {
      for (let n = 0; n < npcs.length; n++) {
        const npc = npcs[n];
        if (!npc || p.hitTargets.has(npc)) continue;
        const tp = getTargetPos(npc);
        if (!tp) continue;

        const dx = p.pos.x - tp.x;
        const dz = p.pos.z - tp.z;
        const dy = p.pos.y - (tp.y + 1.0);
        const hitRadius = npc.spec && npc.spec.radius ? npc.spec.radius + 0.45 : 1.05;

        if (dx * dx + dz * dz <= hitRadius * hitRadius && Math.abs(dy) <= 1.35) {
          p.hitTargets.add(npc);
          // Stun/distract NPC or slow down chase vehicle!
          if (typeof npc === "object") {
            npc.stunned = true;
            npc.stunTimer = Math.max(npc.stunTimer || 0, 5.0);
          }
          // Comedic slap bounce off target + big water splash!
          p.vel.x = -p.vel.x * 0.38 + (Math.random() - 0.5) * 2.5;
          p.vel.z = -p.vel.z * 0.38 + (Math.random() - 0.5) * 2.5;
          p.vel.y = Math.max(3.2, Math.abs(p.vel.y) * 0.45 + 2.8);
          spawnSplashBurst(p, 12);

          if (typeof onHit === "function") {
            onHit(p, npc);
          }
          break;
        }
      }
    }

    // Sync mesh position, flight tumble, and frantic fish wiggle
    p.mesh.position.copy(p.pos);
    const horizSpeed = Math.hypot(p.vel.x, p.vel.z);
    if (horizSpeed > 1.2 && p.pos.y > minY + 0.1) {
      p.fishRoot.rotation.y = Math.atan2(p.vel.x, p.vel.z);
      p.fishRoot.rotation.x += p.spinX * step;
      p.fishRoot.rotation.z = Math.sin(p.flopClock * 18) * 0.5;
    } else {
      p.fishRoot.rotation.x = lerpAngle(p.fishRoot.rotation.x, 0, step * 8);
      p.fishRoot.rotation.z = Math.sin(p.flopClock * 16) * 0.85;
    }

    animateFlopperRig(p.fishParts, p.flopClock, 1.5, false);

    // Update water splash droplets
    for (let s = p.splashes.length - 1; s >= 0; s--) {
      const d = p.splashes[s];
      d.age += step;
      if (d.age >= d.life) {
        p.splashGroup.remove(d.mesh);
        p.splashes.splice(s, 1);
        continue;
      }
      d.vy -= 14 * step;
      d.mesh.position.x += d.vx * step;
      d.mesh.position.y = Math.max(-0.15, d.mesh.position.y + d.vy * step);
      d.mesh.position.z += d.vz * step;
      const fade = 1 - d.age / d.life;
      d.mesh.scale.setScalar(0.35 + fade * 0.85);
      if (d.mesh.material) d.mesh.material.opacity = fade * 0.85;
    }

    // Fade-shrink out right before despawning
    if (p.age > p.maxAge - 0.5) {
      const rem = Math.max(0.01, (p.maxAge - p.age) / 0.5);
      p.fishRoot.scale.setScalar(0.62 * rem);
    }

    if (p.age >= p.maxAge) {
      p.alive = false;
      if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
      list.splice(i, 1);
    }
  }
}
