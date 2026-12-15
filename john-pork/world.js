import * as THREE from "three";

// ============================================================================
// THE HUNT FOR JOHN PORK — 3D Open-World City & Environment Module (world.js)
// Procedural PBR textures, 6 distinct handcrafted locations, day/night & weather,
// underground tunnels, dynamic mission waypoint, clue props & Golden Floppers.
// ============================================================================

const CITY_HALF = 200;
const UNDERGROUND_Y = -22;

// Helper to mark sRGB textures safely in Three.js r147-r152+
function markSRGB(tex) {
  if ("sRGBEncoding" in THREE) {
    tex.encoding = THREE.sRGBEncoding;
  } else if ("SRGBColorSpace" in THREE) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { canvas: c, ctx: c.getContext("2d") };
}

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ============================================================================
// PROCEDURAL PBR CANVAS TEXTURES (Zero external image dependencies)
// ============================================================================

function createAsphaltRoadTexture(repeatX = 1, repeatY = 12) {
  const { canvas, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = "#262a32";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain
  const rand = seededRand(101);
  for (let i = 0; i < 9000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 30 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear tracks
  ctx.fillStyle = "rgba(12, 14, 18, 0.28)";
  ctx.fillRect(108, 0, 74, 512);
  ctx.fillRect(330, 0, 74, 512);

  // Edge solid white lines
  ctx.fillStyle = "#e6ebf2";
  ctx.fillRect(24, 0, 8, 512);
  ctx.fillRect(480, 0, 8, 512);

  // Double yellow center lines
  ctx.fillStyle = "#f4c22e";
  ctx.fillRect(244, 0, 9, 512);
  ctx.fillRect(259, 0, 9, 512);

  // Dashed lane lines on each side
  ctx.fillStyle = "rgba(235, 240, 248, 0.85)";
  for (let y = 20; y < 512; y += 128) {
    ctx.fillRect(136, y, 6, 62);
    ctx.fillRect(370, y, 6, 62);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return markSRGB(tex);
}

function createPlainAsphaltTexture(repeat = 8) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#262a32";
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(202);
  for (let i = 0; i < 4500; i++) {
    const v = 28 + Math.floor(rand() * 32);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  return markSRGB(tex);
}

function createCrosswalkTexture() {
  const { canvas, ctx } = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);
  ctx.fillStyle = "rgba(244, 246, 250, 0.92)";
  const stripes = 7;
  const sw = 256 / (stripes * 2);
  for (let i = 0; i < stripes; i++) {
    ctx.fillRect(i * sw * 2 + sw * 0.35, 10, sw * 1.15, 108);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return markSRGB(tex);
}

function createSidewalkTexture(repeatX = 16, repeatY = 16) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#9aa0a8";
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(303);
  for (let i = 0; i < 2400; i++) {
    const v = 138 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }

  // Tile seams
  ctx.strokeStyle = "rgba(62, 66, 74, 0.55)";
  ctx.lineWidth = 3;
  for (let p = 0; p <= 256; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(256, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return markSRGB(tex);
}

function createGrassTexture(repeat = 18) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#3f7d44";
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(404);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const g = 96 + Math.floor(rand() * 58);
    const r = Math.floor(g * 0.52);
    const b = Math.floor(g * 0.45);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x, y, 2, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return markSRGB(tex);
}

function createGlassFacadeTextures(baseHex, accentHex, seed = 1) {
  const { canvas: diffC, ctx: dCtx } = makeCanvas(512, 512);
  const { canvas: emisC, ctx: eCtx } = makeCanvas(512, 512);

  dCtx.fillStyle = baseHex;
  dCtx.fillRect(0, 0, 512, 512);
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, 512, 512);

  const rand = seededRand(seed * 97 + 13);
  const cols = 8;
  const rows = 12;
  const cw = 512 / cols;
  const ch = 512 / rows;

  const litColors = ["#ffe5a3", "#ffd180", "#9be7ff", "#ffd6f5", "#ffffff", accentHex];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw + 5;
      const y = r * ch + 5;
      const w = cw - 10;
      const h = ch - 10;

      // Reflective glass gradient in daytime
      const grad = dCtx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, "#4c6c8e");
      grad.addColorStop(0.55, "#2b425c");
      grad.addColorStop(1, "#1b2838");
      dCtx.fillStyle = grad;
      dCtx.fillRect(x, y, w, h);

      // Subtle diagonal glass highlight
      dCtx.fillStyle = "rgba(255,255,255,0.12)";
      dCtx.fillRect(x + 2, y + 2, w - 4, h * 0.25);

      // Lit windows for emissive map
      if (rand() < 0.58) {
        const col = litColors[Math.floor(rand() * litColors.length)];
        const alpha = 0.55 + rand() * 0.45;
        eCtx.fillStyle = col;
        eCtx.globalAlpha = alpha;
        eCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
        eCtx.globalAlpha = 1;

        // Slight warm interior tint on diffuse too
        dCtx.fillStyle = col;
        dCtx.globalAlpha = 0.22;
        dCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
        dCtx.globalAlpha = 1;
      }
    }
  }

  // Mullions & floor slabs
  dCtx.fillStyle = baseHex;
  for (let r = 0; r < rows; r++) {
    dCtx.fillRect(0, r * ch, 512, 4);
  }

  const map = markSRGB(new THREE.CanvasTexture(diffC));
  const emissiveMap = markSRGB(new THREE.CanvasTexture(emisC));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return { map, emissiveMap };
}

function createBrickTexture(baseColor = "#7a3b2e", mortarColor = "#4e4944", repeatX = 4, repeatY = 2) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = mortarColor;
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(baseColor.charCodeAt(1) * 53);
  const rows = 12;
  const cols = 6;
  const bh = 256 / rows;
  const bw = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const shade = 0.85 + rand() * 0.28;
      ctx.fillStyle = baseColor;
      ctx.fillRect(c * bw + offset + 2, r * bh + 2, bw - 4, bh - 4);
      ctx.fillStyle = shade > 1 ? `rgba(255,255,255,${(shade - 1) * 0.35})` : `rgba(0,0,0,${(1 - shade) * 0.45})`;
      ctx.fillRect(c * bw + offset + 2, r * bh + 2, bw - 4, bh - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return markSRGB(tex);
}

function createCorrugatedTexture(baseHex = "#4f5966", repeatX = 6, repeatY = 2) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(x, 0, 5, 256);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(x + 8, 0, 6, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return markSRGB(tex);
}

function createUndergroundConcreteTexture(repeatX = 10, repeatY = 10) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#2b323b";
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(707);
  for (let i = 0; i < 3200; i++) {
    const v = 32 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${v},${v + 5},${v + 9})`;
    ctx.fillRect(rand() * 256, rand() * 256, 3, 3);
  }
  // Damp streaks
  for (let i = 0; i < 16; i++) {
    const x = rand() * 256;
    ctx.fillStyle = "rgba(10, 26, 32, 0.25)";
    ctx.fillRect(x, 0, 6 + rand() * 14, 256);
  }
  ctx.strokeStyle = "rgba(12, 16, 20, 0.65)";
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return markSRGB(tex);
}

function createMarbleTileTexture(repeat = 5) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#f4ece4";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#e3d3c8";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillRect(128, 128, 128, 128);
  // Gold inlay veins
  ctx.strokeStyle = "rgba(214, 173, 96, 0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 124, 124);
  ctx.strokeRect(130, 130, 124, 124);
  ctx.strokeRect(130, 2, 124, 124);
  ctx.strokeRect(2, 130, 124, 124);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return markSRGB(tex);
}

function createCheeseTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#f6b922";
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(888);
  for (let i = 0; i < 28; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 6 + rand() * 16;
    ctx.fillStyle = "#c97d0c";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#df9a14";
    ctx.beginPath();
    ctx.arc(x - r * 0.18, y - r * 0.18, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return markSRGB(tex);
}

function createCrimeTapeTexture() {
  const { canvas, ctx } = makeCanvas(512, 64);
  ctx.fillStyle = "#facc15";
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = "#111827";
  for (let x = -32; x < 544; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 18, 0);
    ctx.lineTo(x + 4, 64);
    ctx.lineTo(x - 14, 64);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = "#facc15";
  ctx.fillRect(0, 14, 512, 36);
  ctx.fillStyle = "#111827";
  ctx.font = "900 22px Impact, Arial Black, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("POLICE LINE — DO NOT CROSS — PPD", 256, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return markSRGB(tex);
}

function createSignTexture(title, opts = {}) {
  const {
    w = 512,
    h = 256,
    bg = "#0b0f1c",
    border = "#ff3ea5",
    color = "#ffffff",
    glow = "#ff3ea5",
    subtitle = "",
    subColor = "#6ef7ff",
    fontSize = 54,
    graffiti = false,
    striped = false,
  } = opts;

  const { canvas, ctx } = makeCanvas(w, h);

  if (graffiti) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(10, 14, 22, 0.35)";
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }

  if (striped) {
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    for (let x = -h; x < w + h; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 16, 0);
      ctx.lineTo(x - 24, h);
      ctx.lineTo(x - 40, h);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (!graffiti && border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 10;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 18;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.shadowBlur = 0;
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${graffiti ? "italic " : ""}900 ${fontSize}px Impact, "Arial Black", sans-serif`;
  ctx.shadowColor = glow;
  ctx.shadowBlur = graffiti ? 14 : 24;
  ctx.fillStyle = color;

  const lines = title.split("\n");
  const lineH = fontSize * 1.12;
  const startY = subtitle ? h * 0.42 - ((lines.length - 1) * lineH) / 2 : h * 0.5 - ((lines.length - 1) * lineH) / 2;

  lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, startY + i * lineH, w - 40);
  });

  if (subtitle) {
    ctx.shadowColor = subColor;
    ctx.shadowBlur = 14;
    ctx.fillStyle = subColor;
    ctx.font = `700 ${Math.round(fontSize * 0.44)}px "Trebuchet MS", Arial, sans-serif`;
    ctx.fillText(subtitle, w / 2, h * 0.78, w - 44);
  }

  if (graffiti) {
    // Paint drips
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    const rand = seededRand(title.length * 41);
    for (let i = 0; i < 14; i++) {
      const dx = 40 + rand() * (w - 80);
      const dy = h * 0.52 + rand() * 35;
      ctx.fillRect(dx, dy, 4, 14 + rand() * 38);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return markSRGB(tex);
}

function createCorkboardTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  ctx.fillStyle = "#8d633b";
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = "#4b321b";
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 242);

  // Pinned notes
  const notes = [
    { x: 55, y: 40, w: 96, h: 72, bg: "#fff5cc", text: "JOHN PORK\nMISSING?" },
    { x: 210, y: 34, w: 108, h: 76, bg: "#ffd9ec", text: "ALGORITHM\nSPIRE NW" },
    { x: 365, y: 44, w: 98, h: 70, bg: "#d9f7ff", text: "SIR FLOPPER\nSEWER -22" },
    { x: 115, y: 148, w: 110, h: 66, bg: "#fff0b3", text: "CHEDDAR\nPAYOFFS" },
    { x: 300, y: 146, w: 120, h: 68, bg: "#e8ffe0", text: "10B VIEWS\nLIVE STREAM" },
  ];

  // Red conspiracy strings
  ctx.strokeStyle = "#ef233c";
  ctx.lineWidth = 3;
  const pairs = [[0, 1], [1, 2], [0, 3], [3, 1], [1, 4], [2, 4]];
  for (const [a, b] of pairs) {
    ctx.beginPath();
    ctx.moveTo(notes[a].x + notes[a].w / 2, notes[a].y + 12);
    ctx.lineTo(notes[b].x + notes[b].w / 2, notes[b].y + 12);
    ctx.stroke();
  }

  for (const n of notes) {
    ctx.fillStyle = n.bg;
    ctx.fillRect(n.x, n.y, n.w, n.h);
    ctx.fillStyle = "#ef233c";
    ctx.beginPath();
    ctx.arc(n.x + n.w / 2, n.y + 8, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 13px Arial, sans-serif";
    ctx.textAlign = "center";
    const ls = n.text.split("\n");
    ls.forEach((l, i) => ctx.fillText(l, n.x + n.w / 2, n.y + 32 + i * 18));
  }

  return markSRGB(new THREE.CanvasTexture(canvas));
}

function createAlgorithmScreenTexture() {
  const { canvas, ctx } = makeCanvas(1024, 512);
  const grad = ctx.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, "#100626");
  grad.addColorStop(0.5, "#1b0838");
  grad.addColorStop(1, "#061b33");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Cyber grid
  ctx.strokeStyle = "rgba(0, 245, 255, 0.14)";
  ctx.lineWidth = 2;
  for (let x = 0; x < 1024; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y < 512; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  // Rising viral graph
  ctx.strokeStyle = "#ff2eb6";
  ctx.lineWidth = 8;
  ctx.shadowColor = "#ff2eb6";
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.moveTo(60, 440);
  ctx.bezierCurveTo(280, 425, 520, 360, 960, 110);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Headline
  ctx.textAlign = "center";
  ctx.font = "900 88px Impact, 'Arial Black', sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#00f5ff";
  ctx.shadowBlur = 28;
  ctx.fillText("10,000,000,000 VIEWS", 512, 185);

  ctx.font = "800 34px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#ff5cd6";
  ctx.shadowColor = "#ff2eb6";
  ctx.shadowBlur = 16;
  ctx.fillText("JOHN PORK GLOBAL ALGORITHM ENGINE — LIVE", 512, 265);

  ctx.font = "700 26px monospace";
  ctx.fillStyle = "#5ffbf1";
  ctx.fillText("ENGAGEMENT: 999.9%   |   CALLS ANSWERED: ∞   |   STATUS: VIRAL", 512, 345);

  ctx.strokeStyle = "#00f5ff";
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 996, 484);

  return markSRGB(new THREE.CanvasTexture(canvas));
}

function createWaterNormalishTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#19b5c9";
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(555);
  for (let i = 0; i < 65; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 10 + rand() * 28;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, "rgba(170, 250, 255, 0.36)");
    g.addColorStop(1, "rgba(25, 181, 201, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return markSRGB(tex);
}

// ============================================================================
// SKY DOME SHADER (Smooth day / sunset / night / noir + sun/moon + stars)
// ============================================================================

function createSkyDome() {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x1f5ca8) },
    uMidColor: { value: new THREE.Color(0x69a7df) },
    uHorizonColor: { value: new THREE.Color(0xf6c99b) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1c9) },
    uNightFactor: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.24, 0.85, h));

        // Sun / Moon disc + halo
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 12.0) * 0.35;
        float disc = smoothstep(0.9965, 0.9992, sunDot);
        col += uSunColor * (halo + disc * 1.4);

        // Twinkling night stars
        if (uNightFactor > 0.05 && d.y > 0.08) {
          vec3 cell = floor(d * 190.0);
          float star = hash(cell);
          if (star > 0.992) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + star * 60.0);
            col += vec3(0.85, 0.92, 1.0) * uNightFactor * twinkle * smoothstep(0.08, 0.3, d.y);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(360, 28, 18), mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

// ============================================================================
// MAIN WORLD FACTORY
// ============================================================================

export function createWorld(scene, renderer) {
  const group = new THREE.Group();
  group.name = "PorksvilleWorld";
  scene.add(group);

  const colliders = [];
  const landmarks = [];
  const streetLights = [];
  const beacons = [];

  // Track dynamic materials & animated objects
  const windowEmissiveMats = [];
  const neonEmissiveMats = [];
  const animatedWaterTextures = [];
  const bobbingProtestSigns = [];
  const leapingFloppers = [];
  const rotatingObjects = [];
  const pulsingMeshes = [];
  const labGateLaserMeshes = [];
  const labGateLights = [];
  let labUnlocked = false;

  // Helpers
  function addCollider(minX, maxX, minZ, maxZ, minY = 0, maxY = 12, extra = {}) {
    colliders.push({
      minX: Math.min(minX, maxX),
      maxX: Math.max(minX, maxX),
      minZ: Math.min(minZ, maxZ),
      maxZ: Math.max(minZ, maxZ),
      minY,
      maxY,
      solid: true,
      ...extra,
    });
  }

  function addBoxCollider(cx, cz, w, d, minY = 0, maxY = 12, extra = {}) {
    addCollider(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, minY, maxY, extra);
  }

  function addLandmark(id, name, x, y, z, color = "#ff4db8", radius = 14, underground = false) {
    landmarks.push({ id, name, x, y, z, color, radius, underground });
  }

  function addNeonSign(parent, text, w, h, pos, rotY = 0, opts = {}) {
    const tex = createSignTexture(text, opts);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: opts.emissiveIntensity ?? 1.15,
      roughness: 0.35,
      metalness: 0.1,
      transparent: !!opts.graffiti,
      side: opts.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
    neonEmissiveMats.push({ mat, base: opts.emissiveIntensity ?? 1.15 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.y = rotY;
    parent.add(mesh);
    return mesh;
  }

  // ==========================================================================
  // 1. SKY, FOG & LIGHTING RIG
  // ==========================================================================
  const sky = createSkyDome();
  group.add(sky.mesh);

  const fog = new THREE.FogExp2(0x9dc6e8, 0.0022);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(0xbbe0ff, 0x454a54, 0.85);
  group.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(0xdce8ff, 0.25);
  group.add(ambientLight);

  const sunLight = new THREE.DirectionalLight(0xfff4dd, 1.35);
  sunLight.position.set(70, 110, 55);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 340;
  const sc = 115;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  group.add(sunLight);
  group.add(sunLight.target);

  // ==========================================================================
  // 2. SHARED PROCEDURAL TEXTURES & MATERIALS
  // ==========================================================================
  const texRoadNS = createAsphaltRoadTexture(1, 20);
  const texRoadEW = createAsphaltRoadTexture(1, 20);
  const texPlainAsphalt = createPlainAsphaltTexture(10);
  const texCrosswalk = createCrosswalkTexture();
  const texSidewalk = createSidewalkTexture(30, 30);
  const texGrass = createGrassTexture(22);
  const texBrickRed = createBrickTexture("#7b3a30", "#4b4642", 4, 2);
  const texBrickDark = createBrickTexture("#3f3c46", "#25242c", 4, 2);
  const texCorrugated = createCorrugatedTexture("#4b5563", 8, 2);
  const texUGConcrete = createUndergroundConcreteTexture(10, 10);
  const texMarble = createMarbleTileTexture(6);
  const texCheese = createCheeseTexture();
  const texWater = createWaterNormalishTexture();
  animatedWaterTextures.push(texWater);

  const glassPalettes = [
    createGlassFacadeTextures("#1f2937", "#ff4db8", 1),
    createGlassFacadeTextures("#1e3a5f", "#38bdf8", 2),
    createGlassFacadeTextures("#2b2340", "#c084fc", 3),
    createGlassFacadeTextures("#24333d", "#fbbf24", 4),
  ];

  const glassMats = glassPalettes.map((p) => {
    const m = new THREE.MeshStandardMaterial({
      map: p.map,
      emissiveMap: p.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.55,
    });
    windowEmissiveMats.push(m);
    return m;
  });

  const roadMat = new THREE.MeshStandardMaterial({
    map: texRoadNS,
    roughness: 0.78,
    metalness: 0.08,
  });
  const plainRoadMat = new THREE.MeshStandardMaterial({
    map: texPlainAsphalt,
    roughness: 0.76,
    metalness: 0.08,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: texSidewalk,
    roughness: 0.85,
    metalness: 0.05,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    map: texGrass,
    roughness: 0.92,
    metalness: 0.0,
  });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c9, roughness: 0.85 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.42, metalness: 0.72 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffc933,
    roughness: 0.22,
    metalness: 0.88,
    emissive: 0x553300,
    emissiveIntensity: 0.25,
  });
  const glassPaneMat = new THREE.MeshStandardMaterial({
    color: 0x99e0ff,
    roughness: 0.1,
    metalness: 0.25,
    transparent: true,
    opacity: 0.34,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    map: texWater,
    color: 0x27d7e8,
    emissive: 0x0b5e73,
    emissiveIntensity: 0.35,
    roughness: 0.12,
    metalness: 0.25,
    transparent: true,
    opacity: 0.86,
  });

  // ==========================================================================
  // 3. BASE TERRAIN, PAVED ROAD GRID, SIDEWALKS, CROSSWALKS & ROUNDABOUT
  // ==========================================================================
  const groundGroup = new THREE.Group();
  group.add(groundGroup);

  // Outer terrain base (400 x 400 city + distant rim skirt)
  const baseGround = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), grassMat);
  baseGround.rotation.x = -Math.PI / 2;
  baseGround.position.y = -0.06;
  baseGround.receiveShadow = true;
  groundGroup.add(baseGround);

  // Urban downtown concrete apron covering inner city blocks [-158, 158]
  const urbanApron = new THREE.Mesh(new THREE.PlaneGeometry(316, 316), sidewalkMat);
  urbanApron.rotation.x = -Math.PI / 2;
  urbanApron.position.y = -0.02;
  urbanApron.receiveShadow = true;
  groundGroup.add(urbanApron);

  // Road helper: creates crisp asphalt strip with yellow double-center & dashed lines
  function addRoadStrip(x, z, length, width, axis = "z") {
    const tex = createAsphaltRoadTexture(1, Math.max(1, Math.round(length / 18)));
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      metalness: 0.08,
    });
    const geo = new THREE.PlaneGeometry(width, length);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    if (axis === "x") mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, 0.015, z);
    mesh.receiveShadow = true;
    groundGroup.add(mesh);
    return mesh;
  }

  // Main North-South Avenues: x = -68, x = 68, x = -150, x = 150
  addRoadStrip(-68, 0, 314, 14, "z");
  addRoadStrip(68, 0, 314, 14, "z");
  addRoadStrip(-150, 0, 314, 14, "z");
  addRoadStrip(150, 0, 314, 14, "z");

  // Main Central Avenue x = 0 (splits around Central Roundabout & John Pork Penthouse!)
  addRoadStrip(0, 84, 134, 14, "z");     // South leg: z = 17..151
  addRoadStrip(0, -109, 84, 14, "z");    // North leg: z = -151..-67
  // Twin VIP Penthouse bypass boulevards at x = -20 and x = +20 (z = -68..-14)
  addRoadStrip(-20, -41, 56, 8.5, "z");
  addRoadStrip(20, -41, 56, 8.5, "z");

  // Main East-West Boulevards: z = 0 (split around roundabout), z = -68, z = 68, z = -150, z = 150
  addRoadStrip(-84, 0, 134, 14, "x");
  addRoadStrip(84, 0, 134, 14, "x");
  addRoadStrip(0, -68, 314, 14, "x");
  addRoadStrip(0, 68, 314, 14, "x");
  addRoadStrip(0, -150, 314, 14, "x");
  addRoadStrip(0, 150, 314, 14, "x");

  // Clean intersection patches (plain asphalt so lines don't fight at crossroads)
  const intersections = [
    [-68, 0], [68, 0], [-150, 0], [150, 0],
    [0, -68], [-68, -68], [68, -68], [-150, -68], [150, -68],
    [0, 68], [-68, 68], [68, 68], [-150, 68], [150, 68],
    [0, -150], [-68, -150], [68, -150], [-150, -150], [150, -150],
    [0, 150], [-68, 150], [68, 150], [-150, 150], [150, 150],
    [-20, -68], [20, -68],
  ];
  const interGeo = new THREE.PlaneGeometry(14.4, 14.4);
  const interInst = new THREE.InstancedMesh(interGeo, plainRoadMat, intersections.length);
  interInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  intersections.forEach(([ix, iz], i) => {
    dummy.position.set(ix, 0.022, iz);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    interInst.setMatrixAt(i, dummy.matrix);
  });
  groundGroup.add(interInst);

  // Crosswalks around major downtown intersections (instanced for 1 draw call!)
  const cwMat = new THREE.MeshStandardMaterial({
    map: texCrosswalk,
    transparent: true,
    roughness: 0.8,
    depthWrite: false,
  });
  const cwGeo = new THREE.PlaneGeometry(12.2, 3.2);
  const cwPositions = [];
  const mainCrosses = [
    [-68, 0], [68, 0], [0, -68], [0, 68], [-68, -68], [68, -68], [-68, 68], [68, 68],
  ];
  for (const [cx, cz] of mainCrosses) {
    cwPositions.push([cx, cz - 9, 0]);
    cwPositions.push([cx, cz + 9, 0]);
    cwPositions.push([cx - 9, cz, Math.PI / 2]);
    cwPositions.push([cx + 9, cz, Math.PI / 2]);
  }
  // Crosswalks entering the Central Fountain Roundabout
  cwPositions.push([0, 20, 0], [-20, 0, Math.PI / 2], [20, 0, Math.PI / 2]);

  const cwInst = new THREE.InstancedMesh(cwGeo, cwMat, cwPositions.length);
  cwPositions.forEach(([cx, cz, rz], i) => {
    dummy.position.set(cx, 0.028, cz);
    dummy.rotation.set(-Math.PI / 2, 0, rz);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cwInst.setMatrixAt(i, dummy.matrix);
  });
  groundGroup.add(cwInst);

  // Central Roundabout tarmac ring around Golden Pig Fountain Plaza (r = 10..18)
  const roundaboutMesh = new THREE.Mesh(new THREE.RingGeometry(9.8, 18.4, 48), plainRoadMat);
  roundaboutMesh.rotation.x = -Math.PI / 2;
  roundaboutMesh.position.y = 0.024;
  roundaboutMesh.receiveShadow = true;
  groundGroup.add(roundaboutMesh);

  // Roundabout dashed guide circle
  const guideRing = new THREE.Mesh(
    new THREE.RingGeometry(13.9, 14.25, 48),
    new THREE.MeshBasicMaterial({ color: 0xf4c22e })
  );
  guideRing.rotation.x = -Math.PI / 2;
  guideRing.position.y = 0.03;
  groundGroup.add(guideRing);

  // Outer perimeter city barrier curb walls (visual framing at ±185)
  const boundaryMat = new THREE.MeshStandardMaterial({ color: 0x454e5e, roughness: 0.85 });
  const outerCurbs = [
    [0, -184, 370, 2.2],
    [0, 184, 370, 2.2],
    [-184, 0, 2.2, 370],
    [184, 0, 2.2, 370],
  ];
  for (const [cx, cz, w, d] of outerCurbs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), boundaryMat);
    wall.position.set(cx, 0.7, cz);
    wall.receiveShadow = true;
    groundGroup.add(wall);
  }

  // ==========================================================================
  // 4. LOCATION 1A: PORKSVILLE GOLDEN PIG FOUNTAIN PLAZA (0, 0, 0)
  // ==========================================================================
  const fountainGroup = new THREE.Group();
  group.add(fountainGroup);
  addLandmark("fountain", "Golden Pig Fountain Plaza", 0, 0, 0, "#ffd700", 16);

  // Circular raised plaza island
  const plazaBase = new THREE.Mesh(
    new THREE.CylinderGeometry(10.0, 10.3, 0.24, 36),
    new THREE.MeshStandardMaterial({ map: texMarble, roughness: 0.55 })
  );
  plazaBase.position.y = 0.12;
  plazaBase.receiveShadow = true;
  fountainGroup.add(plazaBase);

  // Lower marble fountain rim & basin
  const marbleStoneMat = new THREE.MeshStandardMaterial({ color: 0xeae4dc, roughness: 0.4 });
  const basinRim = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.42, 12, 32), marbleStoneMat);
  basinRim.rotation.x = Math.PI / 2;
  basinRim.position.y = 0.65;
  basinRim.castShadow = true;
  basinRim.receiveShadow = true;
  fountainGroup.add(basinRim);

  const basinWall = new THREE.Mesh(new THREE.CylinderGeometry(4.45, 4.65, 0.65, 32), marbleStoneMat);
  basinWall.position.y = 0.4;
  basinWall.castShadow = true;
  basinWall.receiveShadow = true;
  fountainGroup.add(basinWall);

  // Sparkling turquoise fountain water
  const fountainWater = new THREE.Mesh(new THREE.CircleGeometry(4.15, 28), waterMat);
  fountainWater.rotation.x = -Math.PI / 2;
  fountainWater.position.y = 0.72;
  fountainGroup.add(fountainWater);

  // Pedestal & upper tier
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.55, 2.2, 20), marbleStoneMat);
  pedestal.position.y = 1.6;
  pedestal.castShadow = true;
  fountainGroup.add(pedestal);

  const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.0, 0.55, 24), marbleStoneMat);
  upperBowl.position.y = 2.65;
  upperBowl.castShadow = true;
  fountainGroup.add(upperBowl);

  // Golden Pig Statue atop the fountain!
  const pigStatue = new THREE.Group();
  pigStatue.position.y = 3.25;
  const pigTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.78, 1.55, 18), goldMat);
  pigTorso.position.y = 0.75;
  pigTorso.castShadow = true;
  pigStatue.add(pigTorso);
  const pigHead = new THREE.Mesh(new THREE.SphereGeometry(0.74, 20, 16), goldMat);
  pigHead.position.y = 2.0;
  pigHead.castShadow = true;
  pigStatue.add(pigHead);
  const pigSnout = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.42, 16), goldMat);
  pigSnout.rotation.x = Math.PI / 2;
  pigSnout.position.set(0, 1.9, 0.68);
  pigStatue.add(pigSnout);
  // Ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 8), goldMat);
    ear.position.set(sx * 0.48, 2.58, 0.08);
    ear.rotation.z = -sx * 0.38;
    pigStatue.add(ear);
  }
  // Golden shades & crown
  const shadesMat = new THREE.MeshStandardMaterial({ color: 0x111118, roughness: 0.1, metalness: 0.9 });
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.2), shadesMat);
  shades.position.set(0, 2.15, 0.62);
  pigStatue.add(shades);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 0.32, 8), goldMat);
  crown.position.set(0, 2.8, 0);
  pigStatue.add(crown);
  fountainGroup.add(pigStatue);
  rotatingObjects.push({ obj: pigStatue, speed: 0.22 });

  // Animated water jet spray ring (Points)
  const jetCount = 90;
  const jetPos = new Float32Array(jetCount * 3);
  const jetPhase = new Float32Array(jetCount);
  for (let i = 0; i < jetCount; i++) {
    jetPhase[i] = Math.random();
  }
  const jetGeo = new THREE.BufferGeometry();
  jetGeo.setAttribute("position", new THREE.BufferAttribute(jetPos, 3));
  const jetPoints = new THREE.Points(
    jetGeo,
    new THREE.PointsMaterial({
      color: 0xb8f6ff,
      size: 0.28,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  fountainGroup.add(jetPoints);

  const fountainLight = new THREE.PointLight(0xffd27d, 1.4, 24, 2);
  fountainLight.position.set(0, 5.2, 0);
  fountainGroup.add(fountainLight);

  // Compact collider for fountain basin (leaves plaza walkable and roundabout wide open)
  addBoxCollider(0, 0, 8.6, 8.6, 0, 6);

  // ==========================================================================
  // 5. LOCATION 1B: JOHN PORK'S STREET-LEVEL VIP PENTHOUSE SUITE (0, 0, -34)
  // ==========================================================================
  const penthouseGroup = new THREE.Group();
  group.add(penthouseGroup);
  addLandmark("penthouse", "John Pork's VIP Penthouse Suite", 0, 0, -34, "#ff3ea5", 15);

  // Red carpet walkway from fountain roundabout to doorway (z = -19..-27)
  const carpetMat = new THREE.MeshStandardMaterial({ color: 0xc81d4e, roughness: 0.85 });
  const carpet = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.05, 10.5), carpetMat);
  carpet.position.set(0, 0.03, -22.5);
  carpet.receiveShadow = true;
  penthouseGroup.add(carpet);

  // Gold velvet rope stanchions flanking the red carpet
  for (const sx of [-2.8, 2.8]) {
    for (const sz of [-20.5, -24.5]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.05, 10), goldMat);
      post.position.set(sx, 0.52, sz);
      penthouseGroup.add(post);
    }
  }

  // Walk-in Marble Interior Floor (x: [-11, 11], z: [-44, -27])
  const suiteFloor = new THREE.Mesh(
    new THREE.BoxGeometry(22, 0.12, 17.4),
    new THREE.MeshStandardMaterial({ map: texMarble, roughness: 0.3, metalness: 0.1 })
  );
  suiteFloor.position.set(0, 0.04, -35.5);
  suiteFloor.receiveShadow = true;
  penthouseGroup.add(suiteFloor);

  // Suite ceiling slab (separates open VIP suite from upper skyscraper)
  const suiteCeiling = new THREE.Mesh(
    new THREE.BoxGeometry(22.4, 0.6, 17.8),
    new THREE.MeshStandardMaterial({ color: 0x1e2432, roughness: 0.5, metalness: 0.3 })
  );
  suiteCeiling.position.set(0, 6.4, -35.5);
  suiteCeiling.castShadow = true;
  penthouseGroup.add(suiteCeiling);

  // Ground-floor glass walls & structural pillars leaving wide open doorway x ∈ [-3.5, 3.5], z = -27
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e2230, roughness: 0.35, metalness: 0.7 });
  // Front-left & front-right glass wall panels
  for (const [fx, fw] of [[-7.25, 7.5], [7.25, 7.5]]) {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(fw, 6.0, 0.25), glassPaneMat);
    glass.position.set(fx, 3.1, -27.0);
    penthouseGroup.add(glass);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.35, 0.45), frameMat);
    mullion.position.set(fx, 0.2, -27.0);
    penthouseGroup.add(mullion);
  }
  // Doorway header & neon trim
  const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.4, 0.6), frameMat);
  doorHeader.position.set(0, 5.5, -27.0);
  penthouseGroup.add(doorHeader);

  // Side glass walls & solid back marble/accent wall
  for (const sx of [-11, 11]) {
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.2, 17.2), glassPaneMat);
    sideGlass.position.set(sx, 3.1, -35.5);
    penthouseGroup.add(sideGlass);
    for (const pz of [-27, -35.5, -44]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.75, 6.4, 0.75), frameMat);
      col.position.set(sx, 3.2, pz);
      col.castShadow = true;
      penthouseGroup.add(col);
    }
  }
  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(22.2, 6.4, 0.6),
    new THREE.MeshStandardMaterial({ color: 0x2a1f36, roughness: 0.55 })
  );
  backWall.position.set(0, 3.2, -44.0);
  backWall.receiveShadow = true;
  penthouseGroup.add(backWall);

  // VIP Penthouse Marquee Sign above doorway
  addNeonSign(penthouseGroup, "JOHN PORK VIP SUITE", 8.6, 1.8, [0, 5.55, -26.55], 0, {
    bg: "#160822",
    border: "#ff3ea5",
    color: "#fff5fa",
    glow: "#ff3ea5",
    fontSize: 44,
    w: 512,
    h: 128,
  });

  // Interior Storytelling Props!
  // 1) Plush magenta velvet couch against north wall
  const velvetMat = new THREE.MeshStandardMaterial({ color: 0xb9226b, roughness: 0.85 });
  const couchBase = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.75, 2.0), velvetMat);
  couchBase.position.set(0, 0.42, -40.8);
  couchBase.castShadow = true;
  penthouseGroup.add(couchBase);
  const couchBack = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.35, 0.55), velvetMat);
  couchBack.position.set(0, 1.05, -41.6);
  penthouseGroup.add(couchBack);
  for (const sx of [-2.9, 2.9]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 2.0), velvetMat);
    arm.position.set(sx, 0.65, -40.8);
    penthouseGroup.add(arm);
  }

  // 2) Coffee table + Spilled Boba Cup!
  const tableTop = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.14, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x202634, roughness: 0.2, metalness: 0.5 })
  );
  tableTop.position.set(0, 0.62, -37.8);
  penthouseGroup.add(tableTop);
  const bobaPuddle = new THREE.Mesh(
    new THREE.CircleGeometry(0.52, 16),
    new THREE.MeshStandardMaterial({ color: 0xc28e5c, roughness: 0.15, metalness: 0.1 })
  );
  bobaPuddle.rotation.x = -Math.PI / 2;
  bobaPuddle.position.set(0.55, 0.71, -37.7);
  penthouseGroup.add(bobaPuddle);
  const bobaCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.09, 0.34, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff0dd, transparent: true, opacity: 0.85 })
  );
  bobaCup.position.set(0.25, 0.79, -37.8);
  bobaCup.rotation.z = Math.PI * 0.46;
  penthouseGroup.add(bobaCup);

  // 3) Knocked-over Ring Light Tripod!
  const tripodGroup = new THREE.Group();
  tripodGroup.position.set(-4.6, 0.16, -34.2);
  tripodGroup.rotation.set(Math.PI * 0.47, 0.55, 0.2);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.2, 8), darkMetalMat);
  pole.position.y = 1.1;
  tripodGroup.add(pole);
  const ringLightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffcce8,
    emissiveIntensity: 1.6,
  });
  const ringLight = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 10, 24), ringLightMat);
  ringLight.position.y = 2.45;
  tripodGroup.add(ringLight);
  penthouseGroup.add(tripodGroup);

  // 4) Glowing Executive Streaming Desk at (6.2, 0, -37)
  const desk = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.9, 1.6),
    new THREE.MeshStandardMaterial({ color: 0x1a1e2a, roughness: 0.3, metalness: 0.5 })
  );
  desk.position.set(6.4, 0.48, -37.5);
  desk.castShadow = true;
  penthouseGroup.add(desk);
  const monMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00c8ff,
    emissiveIntensity: 1.3,
  });
  for (const mx of [5.6, 7.1]) {
    const mon = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.78, 0.08), monMat);
    mon.position.set(mx, 1.42, -37.9);
    mon.rotation.y = mx < 6.4 ? 0.18 : -0.18;
    penthouseGroup.add(mon);
  }

  // 5) Empty Flopper Fishbowl on Marble Pedestal at (-6.8, 0, -38.5)
  const bowlPed = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 1.15, 16), marbleStoneMat);
  bowlPed.position.set(-6.8, 0.6, -38.5);
  penthouseGroup.add(bowlPed);
  const emptyBowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 18, 14),
    new THREE.MeshStandardMaterial({
      color: 0xd8f8ff,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.42,
    })
  );
  emptyBowl.position.set(-6.8, 1.55, -38.5);
  penthouseGroup.add(emptyBowl);

  // Interior warm pink-gold VIP lighting
  const suiteLight = new THREE.PointLight(0xffb8dc, 1.6, 26, 2);
  suiteLight.position.set(0, 5.2, -35.5);
  penthouseGroup.add(suiteLight);

  // Upper Sleek Glass Skyscraper Tower rising above the Penthouse Suite (y = 6.7..52)
  const jpTowerBody = new THREE.Mesh(new THREE.BoxGeometry(20.6, 45, 16.4), glassMats[0]);
  jpTowerBody.position.set(0, 29.2, -35.5);
  jpTowerBody.castShadow = true;
  jpTowerBody.receiveShadow = true;
  penthouseGroup.add(jpTowerBody);

  // Neon magenta architectural crown & spire antenna
  const crownGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff3ea5,
    emissive: 0xff2e9a,
    emissiveIntensity: 1.5,
  });
  neonEmissiveMats.push({ mat: crownGlowMat, base: 1.5 });
  const towerCrown = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.9, 17.2), crownGlowMat);
  towerCrown.position.set(0, 51.8, -35.5);
  penthouseGroup.add(towerCrown);

  const jpSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.75, 16, 10), darkMetalMat);
  jpSpire.position.set(0, 60.2, -35.5);
  penthouseGroup.add(jpSpire);

  const jpBeaconBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.75, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xff2a7a })
  );
  jpBeaconBall.position.set(0, 68.5, -35.5);
  penthouseGroup.add(jpBeaconBall);
  pulsingMeshes.push({ mesh: jpBeaconBall, speed: 3.5, minS: 0.75, maxS: 1.35 });
  beacons.push({ id: "penthouse_spire", mesh: jpBeaconBall, color: 0xff2a7a, pos: new THREE.Vector3(0, 68.5, -35.5) });

  // Giant Hero Billboard: "JOHN PORK IS CALLING" on the South Face!
  addNeonSign(penthouseGroup, "JOHN PORK\nIS CALLING", 17.5, 9.0, [0, 17.5, -27.1], 0, {
    bg: "#160726",
    border: "#ff3ea5",
    color: "#ffffff",
    glow: "#ff3ea5",
    subtitle: "ANSWER THE CALL • PORKSVILLE VIP",
    subColor: "#ffd84d",
    fontSize: 64,
    striped: true,
    emissiveIntensity: 1.3,
  });

  // Penthouse Wall Colliders (leaving open doorway x ∈ [-3.5, 3.5], z = -27!)
  addCollider(-11.3, -3.5, -27.7, -26.5, 0, 52);
  addCollider(3.5, 11.3, -27.7, -26.5, 0, 52);
  addCollider(-11.5, -10.4, -44.5, -26.5, 0, 52);
  addCollider(10.4, 11.5, -44.5, -26.5, 0, 52);
  addCollider(-11.5, 11.5, -44.6, -43.4, 0, 52);

  // ==========================================================================
  // 6. LOCATION 1C: PORKSVILLE POLICE DEPARTMENT (PPD) (-42, 0, -28)
  // ==========================================================================
  const ppdGroup = new THREE.Group();
  group.add(ppdGroup);
  addLandmark("ppd", "Porksville Police Department (PPD)", -42, 0, -28, "#3b82f6", 15);

  const ppdStoneMat = new THREE.MeshStandardMaterial({ color: 0xbfc7d4, roughness: 0.75 });
  const ppdTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e3a6e, roughness: 0.45, metalness: 0.25 });

  const ppdMain = new THREE.Mesh(new THREE.BoxGeometry(19, 12.5, 13), ppdStoneMat);
  ppdMain.position.set(-42, 6.25, -31.5);
  ppdMain.castShadow = true;
  ppdMain.receiveShadow = true;
  ppdGroup.add(ppdMain);

  // Blue precinct cornice & dark glass windows
  const ppdCornice = new THREE.Mesh(new THREE.BoxGeometry(20, 1.3, 14), ppdTrimMat);
  ppdCornice.position.set(-42, 12.7, -31.5);
  ppdGroup.add(ppdCornice);

  const ppdWindows = new THREE.Mesh(new THREE.BoxGeometry(16.5, 6.2, 13.3), glassMats[1]);
  ppdWindows.position.set(-42, 7.6, -31.5);
  ppdGroup.add(ppdWindows);

  // Front entrance steps & portico at z = -25..-23 (leaving (-36, 0, -22) clear for Detective Pig!)
  const ppdSteps = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.55, 2.0), concreteMat);
  ppdSteps.position.set(-42, 0.275, -24.0);
  ppdSteps.receiveShadow = true;
  ppdGroup.add(ppdSteps);

  const ppdDoor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.6, 0.4), darkMetalMat);
  ppdDoor.position.set(-42, 2.1, -24.9);
  ppdGroup.add(ppdDoor);

  // Twin glowing blue precinct globe lamps
  const blueGlobeMat = new THREE.MeshStandardMaterial({
    color: 0x60b5ff,
    emissive: 0x1d8cff,
    emissiveIntensity: 2.0,
  });
  neonEmissiveMats.push({ mat: blueGlobeMat, base: 2.0 });
  for (const lx of [-45.4, -38.6]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.8, 10), darkMetalMat);
    post.position.set(lx, 1.4, -23.0);
    ppdGroup.add(post);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), blueGlobeMat);
    globe.position.set(lx, 3.0, -23.0);
    ppdGroup.add(globe);
  }

  const ppdLight = new THREE.PointLight(0x3b9eff, 1.6, 26, 2);
  ppdLight.position.set(-42, 4.5, -22.0);
  ppdGroup.add(ppdLight);

  // Neon "PORKSVILLE P.D." sign
  addNeonSign(ppdGroup, "PORKSVILLE P.D.", 12.6, 2.5, [-42, 11.3, -24.85], 0, {
    bg: "#07142e",
    border: "#38bdf8",
    color: "#e0f4ff",
    glow: "#0ea5e9",
    subtitle: "DETECTIVE BUREAU • PRECINCT 01",
    subColor: "#facc15",
    fontSize: 52,
    w: 512,
    h: 160,
  });

  // Yellow/black crime-scene tape stretched near front-west corner!
  const crimeTapeTex = createCrimeTapeTexture();
  const crimeTapeMat = new THREE.MeshBasicMaterial({ map: crimeTapeTex, side: THREE.DoubleSide });
  const tapeStanchions = [[-51.5, -23.5], [-54.5, -26.5], [-53.5, -33.0]];
  for (const [tx, tz] of tapeStanchions) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.1, 8), darkMetalMat);
    st.position.set(tx, 0.55, tz);
    ppdGroup.add(st);
  }
  for (let i = 0; i < tapeStanchions.length - 1; i++) {
    const [x1, z1] = tapeStanchions[i];
    const [x2, z2] = tapeStanchions[i + 1];
    const len = Math.hypot(x2 - x1, z2 - z1);
    const tape = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.18), crimeTapeMat);
    tape.position.set((x1 + x2) / 2, 0.92, (z1 + z2) / 2);
    tape.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    ppdGroup.add(tape);
  }

  addBoxCollider(-42, -31.5, 19.4, 13.4, 0, 13);

  // ==========================================================================
  // 7. LOCATION 1D: OINK & DINE RESTAURANT (42, 0, -18) + BACK ALLEY (52, 0, -28)
  // ==========================================================================
  const dinerGroup = new THREE.Group();
  group.add(dinerGroup);
  addLandmark("diner", "Oink & Dine Restaurant", 42, 0, -18, "#fb7185", 13);
  addLandmark("alley", "Oink & Dine Back Alley", 52, 0, -28, "#f59e0b", 10);

  const dinerMat = new THREE.MeshStandardMaterial({ color: 0xf7e8d8, roughness: 0.65 });
  const dinerRedMat = new THREE.MeshStandardMaterial({ color: 0xd92638, roughness: 0.45 });
  const dinerBody = new THREE.Mesh(new THREE.BoxGeometry(14.5, 6.8, 10), dinerMat);
  dinerBody.position.set(40.5, 3.4, -19.5);
  dinerBody.castShadow = true;
  dinerBody.receiveShadow = true;
  dinerGroup.add(dinerBody);

  // Striped retro awning wrapping south side
  const awningSouth = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.85, 2.2), dinerRedMat);
  awningSouth.position.set(40.5, 3.7, -13.8);
  awningSouth.rotation.x = 0.25;
  awningSouth.castShadow = true;
  dinerGroup.add(awningSouth);

  const dinerGlowWin = new THREE.Mesh(
    new THREE.BoxGeometry(12.6, 2.2, 10.2),
    new THREE.MeshStandardMaterial({
      color: 0xffe4b5,
      emissive: 0xffb347,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    })
  );
  dinerGlowWin.position.set(40.5, 2.0, -19.5);
  dinerGroup.add(dinerGlowWin);

  // Neon rooftop "OINK & DINE" sign
  addNeonSign(dinerGroup, "OINK & DINE", 11.0, 2.8, [40.5, 8.2, -15.0], 0, {
    bg: "#26080e",
    border: "#fb7185",
    color: "#fff2cc",
    glow: "#ff4d6d",
    subtitle: "24H BACON • BOBA • BURGERS",
    subColor: "#fde047",
    fontSize: 56,
    w: 512,
    h: 160,
    doubleSided: true,
  });

  // Outdoor patio tables with red umbrellas along south frontage (leaving (34, 0, -12) clear!)
  for (const tx of [38, 42.5, 46.5]) {
    const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.1, 14), concreteMat);
    tbl.position.set(tx, 0.85, -13.0);
    dinerGroup.add(tbl);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8), darkMetalMat);
    pole.position.set(tx, 1.25, -13.0);
    dinerGroup.add(pole);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.65, 10), dinerRedMat);
    umb.position.set(tx, 2.65, -13.0);
    umb.castShadow = true;
    dinerGroup.add(umb);
  }

  addBoxCollider(40.5, -19.5, 14.8, 10.4, 0, 7);

  // Neighboring gritty brick tenement building to frame the Shadowy Back Alley at (52, 0, -28)
  const tenementMat = new THREE.MeshStandardMaterial({ map: texBrickRed, roughness: 0.85 });
  const tenement = new THREE.Mesh(new THREE.BoxGeometry(14, 15, 11), tenementMat);
  tenement.position.set(41, 7.5, -39);
  tenement.castShadow = true;
  tenement.receiveShadow = true;
  dinerGroup.add(tenement);
  addBoxCollider(41, -39, 14.4, 11.4, 0, 15);

  // East shadowy alley brick wall + green dumpster + crates (keeping (52, 0, -28) wide open!)
  const alleyWall = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 5.5, 18),
    new THREE.MeshStandardMaterial({ map: texBrickDark, roughness: 0.9 })
  );
  alleyWall.position.set(56.5, 2.75, -29);
  alleyWall.castShadow = true;
  dinerGroup.add(alleyWall);
  addBoxCollider(56.5, -29, 1.2, 18.2, 0, 5.5);

  const dumpsterMat = new THREE.MeshStandardMaterial({ color: 0x1f5c3a, roughness: 0.7, metalness: 0.25 });
  const dumpster = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.5, 3.2), dumpsterMat);
  dumpster.position.set(54.8, 0.75, -34.2);
  dumpster.castShadow = true;
  dinerGroup.add(dumpster);
  addBoxCollider(54.8, -34.2, 2.3, 3.3, 0, 1.6);

  // Alley flickering amber neon bulb
  const alleyLampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffb347 })
  );
  alleyLampBulb.position.set(48.3, 4.6, -24.5);
  dinerGroup.add(alleyLampBulb);
  pulsingMeshes.push({ mesh: alleyLampBulb, speed: 9.0, minS: 0.85, maxS: 1.15 });

  // ==========================================================================
  // 8. LOCATION 1E: PORK PLAZA SHOPPING MALL (-48, 0, 44)
  // Open-air Neon Concourse + Vaulted Glass Atrium + Spooky SW Loading Bay (-54, 0, 54)!
  // ==========================================================================
  const mallGroup = new THREE.Group();
  group.add(mallGroup);
  addLandmark("mall", "Pork Plaza Shopping Mall", -48, 0, 44, "#c084fc", 17);

  const mallBaseMat = new THREE.MeshStandardMaterial({ color: 0xe2dde8, roughness: 0.65 });
  // West Mall Storefront Wing (x ∈ [-57, -49], z ∈ [43.5, 50.5]) — leaves (-52, 40) & (-54, 54) wide open!
  const mallWest = new THREE.Mesh(new THREE.BoxGeometry(8.0, 9.5, 7.0), mallBaseMat);
  mallWest.position.set(-53, 4.75, 47);
  mallWest.castShadow = true;
  mallWest.receiveShadow = true;
  mallGroup.add(mallWest);
  const mallWestWin = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.0, 5.2), glassMats[2]);
  mallWestWin.position.set(-53, 2.5, 47);
  mallGroup.add(mallWestWin);
  addBoxCollider(-53, 47, 8.2, 7.2, 0, 10);

  // East Mall Storefront Wing (x ∈ [-36.5, -29.5], z ∈ [38, 53]) — leaves (-40, 48) & (-44, 36) wide open!
  const mallEast = new THREE.Mesh(new THREE.BoxGeometry(7.0, 10.0, 15.0), mallBaseMat);
  mallEast.position.set(-33, 5.0, 45.5);
  mallEast.castShadow = true;
  mallEast.receiveShadow = true;
  mallGroup.add(mallEast);
  const mallEastWin = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.2, 12.2), glassMats[2]);
  mallEastWin.position.set(-33, 2.6, 45.5);
  mallGroup.add(mallEastWin);
  addBoxCollider(-33, 45.5, 7.2, 15.2, 0, 10.5);

  // Polished Mall Concourse Floor Tile across open courtyard
  const mallPlazaFloor = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.08, 22),
    new THREE.MeshStandardMaterial({ map: texMarble, roughness: 0.45 })
  );
  mallPlazaFloor.position.set(-45, 0.02, 45);
  mallPlazaFloor.receiveShadow = true;
  mallGroup.add(mallPlazaFloor);

  // Vaulted Translucent Glass Atrium Roof Arch spanning HIGH overhead (walk right underneath!)
  const atriumGeo = new THREE.CylinderGeometry(7.2, 7.2, 14.0, 20, 1, false, 0, Math.PI);
  const atrium = new THREE.Mesh(atriumGeo, glassPaneMat);
  atrium.rotation.z = Math.PI / 2;
  atrium.rotation.y = Math.PI / 2;
  atrium.position.set(-44, 9.6, 45.5);
  mallGroup.add(atrium);

  addNeonSign(mallGroup, "PORK PLAZA MALL", 13.0, 2.8, [-44, 11.4, 38.4], Math.PI, {
    bg: "#1b0b2e",
    border: "#d946ef",
    color: "#ffffff",
    glow: "#e879f9",
    subtitle: "DRIP & SNOUT • FLOPPER FRESH • TECH",
    subColor: "#38bdf8",
    fontSize: 50,
    w: 512,
    h: 160,
    doubleSided: true,
  });
  addNeonSign(mallGroup, "DRIP & SNOUT", 9.6, 2.2, [-36.6, 7.6, 45.5], -Math.PI / 2, {
    bg: "#1b0b2e",
    border: "#38bdf8",
    color: "#ffffff",
    glow: "#38bdf8",
    fontSize: 50,
    w: 512,
    h: 128,
  });

  // Spooky South-West Loading Bay & Service Alley right around (-54, 0, 54) for Mission 11!
  const bayWall = new THREE.Mesh(
    new THREE.BoxGeometry(12, 4.2, 1.0),
    new THREE.MeshStandardMaterial({ map: texBrickDark, roughness: 0.9 })
  );
  bayWall.position.set(-44, 2.1, 56.5);
  bayWall.castShadow = true;
  mallGroup.add(bayWall);
  addBoxCollider(-44, 56.5, 12.2, 1.2, 0, 4.2);

  // Roll-up loading bay shutter on south face of West Mall Wing (facing (-54, 0, 54)!)
  const bayShutter = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 3.8, 0.3),
    new THREE.MeshStandardMaterial({ map: texCorrugated, roughness: 0.6, metalness: 0.5 })
  );
  bayShutter.position.set(-53.5, 2.0, 50.6);
  mallGroup.add(bayShutter);

  const crateMat = new THREE.MeshStandardMaterial({ color: 0x9b6f42, roughness: 0.85 });
  for (const [cx, cz] of [[-56.8, 52.0], [-56.8, 55.6], [-49.8, 55.2]]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), crateMat);
    crate.position.set(cx, 0.65, cz);
    crate.castShadow = true;
    mallGroup.add(crate);
  }
  const spookyBayBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xc084fc })
  );
  spookyBayBulb.position.set(-53.5, 4.4, 51.0);
  mallGroup.add(spookyBayBulb);
  pulsingMeshes.push({ mesh: spookyBayBulb, speed: 7.5, minS: 0.75, maxS: 1.2 });

  // ==========================================================================
  // 9. LOCATION 1F: SIZZLE GAS STATION (46, 0, 46)
  // ==========================================================================
  const gasGroup = new THREE.Group();
  group.add(gasGroup);
  addLandmark("gas", "Sizzle Gas Station", 46, 0, 46, "#fb923c", 15);

  const sizzleRed = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4 });
  const sizzleWhite = new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.5 });

  // Convenience shop ("SIZZLE MART") shifted east to x ∈ [52, 58] so (49, 1.05, 50) & (42, 0, 42) are wide open!
  const shopMesh = new THREE.Mesh(new THREE.BoxGeometry(6.0, 5.2, 13.0), sizzleWhite);
  shopMesh.position.set(55, 2.6, 46);
  shopMesh.castShadow = true;
  shopMesh.receiveShadow = true;
  gasGroup.add(shopMesh);
  const shopTrim = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.9, 13.3), sizzleRed);
  shopTrim.position.set(55, 5.1, 46);
  gasGroup.add(shopTrim);
  const shopGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 3.0, 9.2),
    new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: 0xffd28a, emissiveIntensity: 0.75 })
  );
  shopGlass.position.set(51.9, 1.8, 46);
  gasGroup.add(shopGlass);
  addBoxCollider(55, 46, 6.2, 13.2, 0, 5.5);

  // Illuminated Gas Canopy at (41, 0, 46) — drive-through friendly!
  const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(13.0, 1.1, 15.0), sizzleRed);
  canopyRoof.position.set(41, 5.6, 46);
  canopyRoof.castShadow = true;
  gasGroup.add(canopyRoof);
  const canopyUnderGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(12.0, 14.0),
    new THREE.MeshBasicMaterial({ color: 0xfff8e6 })
  );
  canopyUnderGlow.rotation.x = Math.PI / 2;
  canopyUnderGlow.position.set(41, 5.02, 46);
  gasGroup.add(canopyUnderGlow);

  addNeonSign(gasGroup, "SIZZLE GAS", 9.6, 1.5, [41, 5.65, 38.42], Math.PI, {
    bg: "#8f111c",
    border: "#facc15",
    color: "#fff7cc",
    glow: "#f97316",
    fontSize: 52,
    w: 512,
    h: 112,
  });
  addNeonSign(gasGroup, "SIZZLE GAS", 9.6, 1.5, [34.42, 5.65, 46], -Math.PI / 2, {
    bg: "#8f111c",
    border: "#facc15",
    color: "#fff7cc",
    glow: "#f97316",
    fontSize: 52,
    w: 512,
    h: 112,
  });

  // 2 slim fuel pump islands at x = 37.5 (leaves (42, 0, 42) and (49, 1.05, 50) completely clear!)
  for (const pz of [42.5, 49.5]) {
    const island = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 1.3), concreteMat);
    island.position.set(37.5, 0.12, pz);
    gasGroup.add(island);
    for (const px of [36.4, 38.6]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.9, 0.72), sizzleRed);
      pump.position.set(px, 1.05, pz);
      pump.castShadow = true;
      gasGroup.add(pump);
    }
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.2, 0.55), sizzleWhite);
    col.position.set(37.5, 2.6, pz);
    gasGroup.add(col);
    addBoxCollider(37.5, pz, 3.6, 1.4, 0, 5.2);
  }

  // Price pylon near street corner
  const pylonPole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 7.5, 10), darkMetalMat);
  pylonPole.position.set(30.5, 3.75, 36.5);
  gasGroup.add(pylonPole);
  addNeonSign(gasGroup, "SIZZLE\n$3.99", 3.4, 3.2, [30.5, 6.2, 36.5], -Math.PI / 4, {
    bg: "#180b0b",
    border: "#f97316",
    color: "#fde047",
    glow: "#f97316",
    fontSize: 56,
    w: 256,
    h: 256,
    doubleSided: true,
  });

  // ==========================================================================
  // 10. DOWNTOWN SKYSCRAPERS & NEON BILLBOARDS (Instanced + Hero Billboards)
  // ==========================================================================
  const skylineSpecs = [
    // Inner downtown towers (avoiding all landmarks, NPCs & roads!)
    { x: -42, z: -50, w: 18, d: 14, h: 42, matIdx: 1 },
    { x: -29, z: -50, w: 10, d: 13, h: 32, matIdx: 2 },
    { x: 40, z: -52, w: 18, d: 11, h: 46, matIdx: 0 },
    { x: -46, z: 18, w: 16, d: 12, h: 36, matIdx: 3 },
    { x: -27, z: 18, w: 12, d: 11, h: 44, matIdx: 1 },
    { x: -20, z: 46, w: 11, d: 14, h: 30, matIdx: 0 },
    { x: 42, z: 19, w: 18, d: 13, h: 38, matIdx: 2 },
    // North downtown skyline (z ∈ [-136, -84])
    { x: -44, z: -96, w: 20, d: 18, h: 48, matIdx: 1 },
    { x: -18, z: -96, w: 16, d: 18, h: 54, matIdx: 0 },
    { x: 20, z: -96, w: 18, d: 18, h: 52, matIdx: 2 },
    { x: 46, z: -96, w: 18, d: 16, h: 40, matIdx: 3 },
    { x: -44, z: -124, w: 22, d: 18, h: 36, matIdx: 3 },
    { x: -18, z: -124, w: 16, d: 16, h: 44, matIdx: 2 },
    { x: 22, z: -124, w: 18, d: 18, h: 46, matIdx: 1 },
    { x: 46, z: -124, w: 18, d: 18, h: 34, matIdx: 0 },
    // NE corporate district (x ∈ [84, 134], z ∈ [-134, -84])
    { x: 96, z: -96, w: 18, d: 18, h: 42, matIdx: 3 },
    { x: 124, z: -96, w: 18, d: 18, h: 36, matIdx: 1 },
    { x: 96, z: -124, w: 20, d: 18, h: 48, matIdx: 0 },
    { x: 124, z: -124, w: 18, d: 18, h: 38, matIdx: 2 },
    // South downtown mid-rises (z ∈ [84, 134], x ∈ [-54, 54])
    { x: -44, z: 96, w: 18, d: 18, h: 28, matIdx: 2 },
    { x: -20, z: 96, w: 16, d: 16, h: 34, matIdx: 1 },
    { x: 20, z: 96, w: 16, d: 16, h: 32, matIdx: 3 },
    { x: 44, z: 96, w: 18, d: 18, h: 26, matIdx: 0 },
    { x: -44, z: 124, w: 20, d: 18, h: 24, matIdx: 0 },
    { x: -20, z: 124, w: 16, d: 16, h: 30, matIdx: 3 },
    { x: 20, z: 124, w: 18, d: 18, h: 28, matIdx: 1 },
    { x: 44, z: 124, w: 18, d: 18, h: 22, matIdx: 2 },
    // East mid-rises south of Protest Zone (x ∈ [88, 132], z ∈ [16, 52])
    { x: 96, z: 26, w: 18, d: 16, h: 26, matIdx: 1 },
    { x: 124, z: 26, w: 18, d: 16, h: 32, matIdx: 0 },
    { x: 96, z: 48, w: 18, d: 14, h: 22, matIdx: 3 },
    { x: 124, z: 48, w: 18, d: 14, h: 24, matIdx: 2 },
    // West mid-rises north of Flopper Pond (x ∈ [-134, -84], z ∈ [-52, -16])
    { x: -96, z: -26, w: 18, d: 16, h: 26, matIdx: 2 },
    { x: -124, z: -26, w: 18, d: 16, h: 24, matIdx: 3 },
    { x: -96, z: -48, w: 18, d: 14, h: 30, matIdx: 1 },
    { x: -124, z: -48, w: 18, d: 14, h: 28, matIdx: 0 },
  ];

  // Bucket skyscrapers by material index -> only 4 InstancedMesh draw calls for 35 towers!
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  for (let m = 0; m < glassMats.length; m++) {
    const subset = skylineSpecs.filter((s) => s.matIdx === m);
    if (!subset.length) continue;
    const inst = new THREE.InstancedMesh(unitBox, glassMats[m], subset.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    subset.forEach((b, idx) => {
      dummy.position.set(b.x, b.h / 2, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      addBoxCollider(b.x, b.z, b.w + 0.4, b.d + 0.4, 0, b.h);
    });
    group.add(inst);
  }

  // Rooftop mechanical boxes & spire antennas on tall towers (instanced!)
  const spireTowers = skylineSpecs.filter((b) => b.h >= 36);
  const spireInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.12, 0.4, 1, 6),
    darkMetalMat,
    spireTowers.length
  );
  spireTowers.forEach((b, i) => {
    const sh = 7 + (i % 4) * 2.5;
    dummy.position.set(b.x, b.h + sh / 2, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, sh, 1);
    dummy.updateMatrix();
    spireInst.setMatrixAt(i, dummy.matrix);
  });
  group.add(spireInst);

  // Iconic Downtown Neon Billboards!
  addNeonSign(group, "FLOPPER FRESH", 14.5, 5.2, [-42, 22, -42.7], 0, {
    bg: "#05262e",
    border: "#22d3ee",
    color: "#ffffff",
    glow: "#06b6d4",
    subtitle: "100% ORGANIC AQUATIC VIBES",
    subColor: "#fde047",
    fontSize: 56,
  });
  addNeonSign(group, "CHEDDAR CORP", 15.0, 5.4, [40, 24, -46.2], 0, {
    bg: "#1f1402",
    border: "#facc15",
    color: "#fde047",
    glow: "#f59e0b",
    subtitle: "WE OWN THE DAIRY • WE OWN THE FEED",
    subColor: "#ffffff",
    fontSize: 56,
  });
  addNeonSign(group, "FREE JOHN PORK", 12.0, 4.6, [-27, 21, 12.2], Math.PI, {
    bg: "#1d0626",
    border: "#ff3ea5",
    color: "#ffffff",
    glow: "#ff3ea5",
    subtitle: "RALLY EAST SIDE • BRING SIGNS",
    subColor: "#5ffbf1",
    fontSize: 54,
  });

  // ==========================================================================
  // 11. LOCATION 2: FREE JOHN PORK PROTEST ZONE (92, 0, -36)
  // ==========================================================================
  const protestGroup = new THREE.Group();
  group.add(protestGroup);
  addLandmark("protest", "Free John Pork Protest Zone", 92, 0, -36, "#ff2e9a", 18);

  // Paved plaza floor
  const protestFloor = new THREE.Mesh(
    new THREE.BoxGeometry(36, 0.1, 34),
    new THREE.MeshStandardMaterial({ color: 0x89919c, roughness: 0.85 })
  );
  protestFloor.position.set(96, 0.03, -36);
  protestFloor.receiveShadow = true;
  protestGroup.add(protestFloor);

  // Giant "FREE JOHN PORK" Banner Arch at (84, 0, -36)
  for (const az of [-44.5, -27.5]) {
    const truss = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9.2, 0.9), darkMetalMat);
    truss.position.set(84, 4.6, az);
    truss.castShadow = true;
    protestGroup.add(truss);
    addBoxCollider(84, az, 1.1, 1.1, 0, 9.2);
  }
  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 18.2), darkMetalMat);
  archBeam.position.set(84, 9.1, -36);
  protestGroup.add(archBeam);

  addNeonSign(protestGroup, "FREE JOHN PORK!", 14.0, 3.2, [83.4, 7.3, -36], -Math.PI / 2, {
    bg: "#1d0626",
    border: "#facc15",
    color: "#ffffff",
    glow: "#ff3ea5",
    subtitle: "JUSTICE FOR PORKSVILLE'S HERO",
    subColor: "#5ffbf1",
    fontSize: 58,
    doubleSided: true,
  });

  // Wooden Stage Podium at (107.5, 0, -36) with speakers & microphone (leaves (102, 0, -36) clear!)
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 });
  const stageDeck = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.9, 12.0), woodMat);
  stageDeck.position.set(107.5, 0.45, -36);
  stageDeck.castShadow = true;
  stageDeck.receiveShadow = true;
  protestGroup.add(stageDeck);

  // Stage front steps
  const stageStep = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 5.0), woodMat);
  stageStep.position.set(103.7, 0.225, -36);
  protestGroup.add(stageStep);

  // Lectern & Microphone on stage
  const lectern = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.25, 1.1), darkMetalMat);
  lectern.position.set(106.0, 1.5, -36);
  protestGroup.add(lectern);
  const micStand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), goldMat);
  micStand.position.set(105.8, 2.35, -36);
  protestGroup.add(micStand);

  // Twin Speaker Stacks flanking stage
  for (const sz of [-41.2, -30.8]) {
    const spk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.2, 1.8), darkMetalMat);
    spk.position.set(107.0, 2.5, sz);
    spk.castShadow = true;
    protestGroup.add(spk);
  }

  // Stage Backdrop Banner
  addNeonSign(protestGroup, "WHERE IS\nJOHN PORK?", 10.5, 4.0, [107.2, 3.6, -36], -Math.PI / 2, {
    bg: "#12091c",
    border: "#ff3ea5",
    color: "#fde047",
    glow: "#ff3ea5",
    fontSize: 64,
    doubleSided: true,
  });

  // Protest Tents (3 colorful pop-up canopies)
  const tentColors = [0xff4db8, 0x38bdf8, 0xfacc15];
  const tentCoords = [[90, -48], [104, -48], [96, -23]];
  tentCoords.forEach(([tx, tz], idx) => {
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(3.4, 1.4, 4),
      new THREE.MeshStandardMaterial({ color: tentColors[idx], roughness: 0.7 })
    );
    canopy.position.set(tx, 3.4, tz);
    canopy.rotation.y = Math.PI / 4;
    canopy.castShadow = true;
    protestGroup.add(canopy);
    for (const [px, pz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), darkMetalMat);
      leg.position.set(tx + px, 1.4, tz + pz);
      protestGroup.add(leg);
    }
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 1.1), concreteMat);
    table.position.set(tx, 0.45, tz);
    protestGroup.add(table);
    addBoxCollider(tx, tz, 2.8, 1.3, 0, 1.0);
  });

  // Yellow/Black Police Barricades framing plaza (InstancedMesh!)
  const barMat = new THREE.MeshStandardMaterial({ map: crimeTapeTex, roughness: 0.6 });
  const barricades = [
    [80, -48, Math.PI / 2], [80, -43, Math.PI / 2], [80, -29, Math.PI / 2], [80, -24, Math.PI / 2],
    [85, -52, 0], [110, -52, 0], [85, -20, 0], [110, -20, 0],
    [113, -44, Math.PI / 2], [113, -36, Math.PI / 2], [113, -28, Math.PI / 2],
  ];
  const barInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.6, 1.1, 0.45), barMat, barricades.length);
  barInst.castShadow = true;
  barricades.forEach(([bx, bz, ry], i) => {
    dummy.position.set(bx, 0.55, bz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    barInst.setMatrixAt(i, dummy.matrix);
    const w = ry === 0 ? 3.8 : 0.7;
    const d = ry === 0 ? 0.7 : 3.8;
    addBoxCollider(bx, bz, w, d, 0, 1.2);
  });
  protestGroup.add(barInst);

  // Animated Bobbing Protest Signs scattered around the plaza!
  const signTexts = ["FREE JOHN!", "CALL BACK!", "STOP TIM\nCHEESE!", "JUSTICE\n4 PORK!"];
  const signTexList = signTexts.map((t, i) =>
    createSignTexture(t, {
      w: 256,
      h: 192,
      bg: i % 2 === 0 ? "#fffbeb" : "#fdf2f8",
      border: i % 2 === 0 ? "#ef4444" : "#d946ef",
      color: "#111827",
      glow: "#facc15",
      fontSize: 44,
    })
  );
  const protestSignCoords = [
    [88, -40], [91, -43], [94, -39], [89, -32], [93, -30],
    [97, -33], [96, -42], [90, -36], [95, -28], [98, -39],
  ];
  protestSignCoords.forEach(([sx, sz], i) => {
    const holder = new THREE.Group();
    holder.position.set(sx, 0, sz);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 6), woodMat);
    stick.position.y = 1.15;
    holder.add(stick);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 1.05, 0.08),
      new THREE.MeshStandardMaterial({ map: signTexList[i % signTexList.length], roughness: 0.7 })
    );
    board.position.y = 2.35;
    board.rotation.y = (i * 0.7) - 1.2;
    holder.add(board);
    protestGroup.add(holder);
    bobbingProtestSigns.push({ obj: holder, phase: i * 0.9, baseRot: board.rotation.y });
  });

  // ==========================================================================
  // 12. LOCATION 3: RESIDENTIAL SUBURBS & FLOPPER POND PARK (-98, 0, 38)
  // ==========================================================================
  const suburbGroup = new THREE.Group();
  group.add(suburbGroup);
  addLandmark("suburbs", "Residential Suburbs", -98, 0, 38, "#4ade80", 22);
  addLandmark("pond", "Flopper Pond Park", -106, 0, 28, "#22d3ee", 16);

  // Lush park lawn covering (-138..-78, 10..58) and residential yards (-138..-78, 78..138)
  const parkLawn = new THREE.Mesh(new THREE.PlaneGeometry(60, 48), grassMat);
  parkLawn.rotation.x = -Math.PI / 2;
  parkLawn.position.set(-108, 0.01, 34);
  parkLawn.receiveShadow = true;
  suburbGroup.add(parkLawn);

  const suburbLawn = new THREE.Mesh(new THREE.PlaneGeometry(62, 62), grassMat);
  suburbLawn.rotation.x = -Math.PI / 2;
  suburbLawn.position.set(-109, 0.01, 109);
  suburbLawn.receiveShadow = true;
  suburbGroup.add(suburbLawn);

  // Flopper Pond at (-106, 0, 28), radius ~13.8m
  const pondRing = new THREE.Mesh(
    new THREE.RingGeometry(13.2, 15.0, 40),
    new THREE.MeshStandardMaterial({ color: 0x9c8b75, roughness: 0.92 })
  );
  pondRing.rotation.x = -Math.PI / 2;
  pondRing.position.set(-106, 0.03, 28);
  suburbGroup.add(pondRing);

  const pondWater = new THREE.Mesh(new THREE.CircleGeometry(13.8, 36), waterMat);
  pondWater.rotation.x = -Math.PI / 2;
  pondWater.position.set(-106, 0.06, 28);
  suburbGroup.add(pondWater);

  // Wooden Fishing Dock extending from east shore into Flopper Pond
  const dockDeck = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.24, 3.6), woodMat);
  dockDeck.position.set(-96.2, 0.16, 28);
  dockDeck.castShadow = true;
  dockDeck.receiveShadow = true;
  suburbGroup.add(dockDeck);
  for (const dx of [-100.6, -96.2, -91.8]) {
    for (const dz of [26.4, 29.6]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.15, 8), woodMat);
      post.position.set(dx, 0.45, dz);
      suburbGroup.add(post);
    }
  }

  // Smooth decorative pond rocks (InstancedMesh = 1 draw call!)
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x767c85, roughness: 0.88 });
  const rockCoords = [];
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2;
    if (Math.abs(ang) < 0.32 || Math.abs(ang - Math.PI * 2) < 0.32) continue; // keep dock clear
    rockCoords.push([-106 + Math.cos(ang) * 14.1, 28 + Math.sin(ang) * 14.1, 0.75 + (i % 3) * 0.25]);
  }
  const rockInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.8, 0), rockMat, rockCoords.length);
  rockCoords.forEach(([rx, rz, rs], i) => {
    dummy.position.set(rx, 0.32, rz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(rs * 1.2, rs * 0.65, rs);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  });
  suburbGroup.add(rockInst);

  // Park benches around Flopper Pond (Instanced!)
  const benchCoords = [[-90, 20, -0.6], [-90, 36, 0.6], [-106, 44.5, 0]];
  const benchSeatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.14, 0.75), woodMat, benchCoords.length);
  const benchBackInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.55, 0.12), woodMat, benchCoords.length);
  benchCoords.forEach(([bx, bz, ry], i) => {
    dummy.position.set(bx, 0.52, bz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    benchSeatInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(bx, 0.88, bz);
    dummy.updateMatrix();
    benchBackInst.setMatrixAt(i, dummy.matrix);
  });
  suburbGroup.add(benchSeatInst, benchBackInst);

  // Leaping Animated 3D Floppers inside Flopper Pond!
  function buildFishMesh(colorHex, scale = 1.0, emissiveHex = 0x000000) {
    const fish = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: emissiveHex,
      emissiveIntensity: emissiveHex ? 0.55 : 0.1,
      roughness: 0.22,
      metalness: 0.45,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), bodyMat);
    body.scale.set(1.65, 0.85, 0.62);
    fish.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.55, 5), bodyMat);
    tail.rotation.z = -Math.PI / 2;
    tail.position.x = -0.82;
    fish.add(tail);
    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 4), bodyMat);
    dorsal.position.set(0.05, 0.42, 0);
    dorsal.rotation.z = -0.35;
    fish.add(dorsal);
    fish.scale.setScalar(scale);
    return fish;
  }

  const flopperPalette = [0xff6b6b, 0x38bdf8, 0xfacc15, 0xf472b6, 0x34d399, 0xfb923c];
  for (let i = 0; i < 6; i++) {
    const f = buildFishMesh(flopperPalette[i], 0.95);
    const ang = (i / 6) * Math.PI * 2 + 0.4;
    const rad = 4.2 + (i % 3) * 2.8;
    const bx = -106 + Math.cos(ang) * rad;
    const bz = 28 + Math.sin(ang) * rad;
    f.position.set(bx, -0.5, bz);
    suburbGroup.add(f);
    leapingFloppers.push({
      mesh: f,
      cx: bx,
      cz: bz,
      dir: ang + Math.PI / 2,
      phase: i * 1.15,
      period: 3.4 + (i % 3) * 0.7,
    });
  }

  // Colorful Suburban Houses with pitched roofs, porches & white picket fences (Instanced = 6 draw calls!)
  const houseSpecs = [
    { x: -88, z: 51, color: 0xfef08a, roof: 0x9a3412, rot: Math.PI },
    { x: -110, z: 52, color: 0xbae6fd, roof: 0x334155, rot: Math.PI },
    { x: -129, z: 50, color: 0xfecdd3, roof: 0x7f1d1d, rot: Math.PI },
    { x: -88, z: 88, color: 0xbbf7d0, roof: 0x3f6212, rot: Math.PI },
    { x: -110, z: 88, color: 0xfed7aa, roof: 0x7c2d12, rot: Math.PI },
    { x: -130, z: 88, color: 0xe9d5ff, roof: 0x4c1d95, rot: Math.PI },
    { x: -88, z: 120, color: 0xfde68a, roof: 0x1e3a8a, rot: 0 },
    { x: -110, z: 120, color: 0xa7f3d0, roof: 0x713f12, rot: 0 },
    { x: -130, z: 120, color: 0xfbcfe8, roof: 0x374151, rot: 0 },
  ];

  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xfff5cc,
    emissive: 0xffcc66,
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });
  windowEmissiveMats.push(warmWinMat);

  const picketMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const houseWallInstMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const houseRoofInstMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });

  const hCount = houseSpecs.length;
  const hBodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(10.5, 5.2, 8.8), houseWallInstMat, hCount);
  hBodyInst.castShadow = true;
  hBodyInst.receiveShadow = true;
  const hRoofInst = new THREE.InstancedMesh(new THREE.ConeGeometry(7.8, 3.6, 4), houseRoofInstMat, hCount);
  hRoofInst.castShadow = true;
  const hPorchInst = new THREE.InstancedMesh(new THREE.BoxGeometry(4.8, 0.3, 2.2), woodMat, hCount);
  const hDoorInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 2.6, 0.2), houseRoofInstMat, hCount);
  const hWinInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1.5, 0.2), warmWinMat, hCount * 2);
  const hFenceInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.95, 0.16), picketMat, hCount * 2);

  const tmpCol = new THREE.Color();
  houseSpecs.forEach((h, i) => {
    const dir = h.rot === 0 ? 1 : -1;

    dummy.position.set(h.x, 2.6, h.z);
    dummy.rotation.set(0, h.rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    hBodyInst.setMatrixAt(i, dummy.matrix);
    hBodyInst.setColorAt(i, tmpCol.setHex(h.color));

    dummy.position.set(h.x, 7.0, h.z);
    dummy.rotation.set(0, h.rot + Math.PI / 4, 0);
    dummy.updateMatrix();
    hRoofInst.setMatrixAt(i, dummy.matrix);
    hRoofInst.setColorAt(i, tmpCol.setHex(h.roof));

    dummy.position.set(h.x, 0.15, h.z + dir * 5.2);
    dummy.rotation.set(0, h.rot, 0);
    dummy.updateMatrix();
    hPorchInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(h.x, 1.45, h.z + dir * 4.42);
    dummy.updateMatrix();
    hDoorInst.setMatrixAt(i, dummy.matrix);
    hDoorInst.setColorAt(i, tmpCol.setHex(h.roof));

    [-3.2, 3.2].forEach((wx, j) => {
      dummy.position.set(h.x + wx, 2.8, h.z + dir * 4.42);
      dummy.updateMatrix();
      hWinInst.setMatrixAt(i * 2 + j, dummy.matrix);
    });

    [-5.8, 5.8].forEach((fx, j) => {
      dummy.position.set(h.x + fx, 0.48, h.z + dir * 5.6);
      dummy.updateMatrix();
      hFenceInst.setMatrixAt(i * 2 + j, dummy.matrix);
    });

    addBoxCollider(h.x, h.z, 11.0, 9.4, 0, 8);
  });
  suburbGroup.add(hBodyInst, hRoofInst, hPorchInst, hDoorInst, hWinInst, hFenceInst);

  // ==========================================================================
  // 13. LOCATION 4: TIM CHEESE'S HIDEOUT — CHEDDAR CORP WAREHOUSE (112, 0, 102)
  // ==========================================================================
  const warehouseGroup = new THREE.Group();
  group.add(warehouseGroup);
  addLandmark("warehouse", "Cheddar Corp Warehouse (Tim Cheese's Hideout)", 112, 0, 102, "#facc15", 20);

  const whBrickMat = new THREE.MeshStandardMaterial({ map: texBrickRed, roughness: 0.88 });
  const whMetalMat = new THREE.MeshStandardMaterial({ map: texCorrugated, roughness: 0.6, metalness: 0.35 });

  // Industrial concrete floor slab (x ∈ [96, 128], z ∈ [92, 118])
  const whFloor = new THREE.Mesh(
    new THREE.BoxGeometry(32, 0.14, 26),
    new THREE.MeshStandardMaterial({ color: 0x454a52, roughness: 0.85 })
  );
  whFloor.position.set(112, 0.05, 105);
  whFloor.receiveShadow = true;
  warehouseGroup.add(whFloor);

  // Warehouse Walls leaving OPEN Roll-Up Garage Door at x ∈ [106, 118], z = 92!
  const whWallSpecs = [
    [101, 5.5, 92, 10, 11, 1.0, whBrickMat],     // North-left
    [123, 5.5, 92, 10, 11, 1.0, whBrickMat],     // North-right
    [112, 8.6, 92, 12.2, 4.8, 1.0, whMetalMat],  // Header over garage door
    [96, 5.5, 105, 1.0, 11, 26.5, whBrickMat],   // West wall
    [128, 5.5, 105, 1.0, 11, 26.5, whBrickMat],  // East wall
    [112, 5.5, 118, 32.5, 11, 1.0, whBrickMat],  // South back wall
  ];
  for (const [x, y, z, w, h, d, mat] of whWallSpecs) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    warehouseGroup.add(m);
  }
  // Roof
  const whRoof = new THREE.Mesh(new THREE.BoxGeometry(33.2, 0.9, 27.2), whMetalMat);
  whRoof.position.set(112, 11.3, 105);
  whRoof.castShadow = true;
  warehouseGroup.add(whRoof);

  // Partially rolled-up shutter strip & hazard trim at garage door (y = 5.4..6.2)
  const shutterLip = new THREE.Mesh(new THREE.BoxGeometry(12.0, 1.0, 0.4), whMetalMat);
  shutterLip.position.set(112, 5.8, 92.2);
  warehouseGroup.add(shutterLip);
  const hazardTrim = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.35, 1.15), barMat);
  hazardTrim.position.set(112, 6.25, 92);
  warehouseGroup.add(hazardTrim);

  // Giant Glowing Yellow "CHEDDAR CORP" Rooftop Billboard!
  addNeonSign(warehouseGroup, "CHEDDAR CORP", 22.0, 5.8, [112, 15.2, 92.2], Math.PI, {
    bg: "#1c1200",
    border: "#facc15",
    color: "#fde047",
    glow: "#f59e0b",
    subtitle: "AUTHORIZED RODENTS ONLY • SECTOR 9",
    subColor: "#ffffff",
    fontSize: 66,
    striped: true,
    doubleSided: true,
    emissiveIntensity: 1.35,
  });

  // Chain-Link Perimeter Fence around [84..136, 82..130] with open 16m gate at x ∈ [104, 120], z = 82
  const fenceMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.5,
    metalness: 0.7,
    transparent: true,
    opacity: 0.65,
  });
  const fenceSegs = [
    [94, 82, 20, 0.3],     // North-left
    [128, 82, 16, 0.3],    // North-right
    [84, 106, 0.3, 48],    // West
    [136, 106, 0.3, 48],   // East
    [110, 130, 52, 0.3],   // South
  ];
  for (const [fx, fz, fw, fd] of fenceSegs) {
    const fm = new THREE.Mesh(new THREE.BoxGeometry(fw, 3.4, fd), fenceMat);
    fm.position.set(fx, 1.7, fz);
    warehouseGroup.add(fm);
    addBoxCollider(fx, fz, fw + 0.5, fd + 0.5, 0, 3.5);
  }

  // Warehouse Wall Colliders (open garage door x ∈ [106, 118], z = 92!)
  addCollider(95.5, 106.0, 91.3, 92.7, 0, 11.5);
  addCollider(118.0, 128.5, 91.3, 92.7, 0, 11.5);
  addCollider(95.4, 96.7, 91.3, 118.6, 0, 11.5);
  addCollider(127.3, 128.6, 91.3, 118.6, 0, 11.5);
  addCollider(95.4, 128.6, 117.3, 118.6, 0, 11.5);

  // Warehouse Lit Interior: Evidence Desks, Monitors, Corkboard, Crates & Giant Cheese Wheels!
  const whLight = new THREE.PointLight(0xffcb6b, 2.0, 34, 2);
  whLight.position.set(112, 8.6, 105);
  warehouseGroup.add(whLight);

  // Conspiracy Corkboard on the south back wall
  const corkMat = new THREE.MeshStandardMaterial({
    map: createCorkboardTexture(),
    emissive: 0x332211,
    emissiveIntensity: 0.25,
    roughness: 0.85,
  });
  const corkboard = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 4.2), corkMat);
  corkboard.position.set(112, 3.8, 117.3);
  corkboard.rotation.y = Math.PI;
  warehouseGroup.add(corkboard);

  // Evidence Desk + Glowing Monitors near back wall
  const evDesk = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.95, 1.8), darkMetalMat);
  evDesk.position.set(112, 0.5, 114.2);
  warehouseGroup.add(evDesk);
  const greenMonMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 1.35,
  });
  for (const mx of [110.2, 112.0, 113.8]) {
    const mon = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 0.12), greenMonMat);
    mon.position.set(mx, 1.45, 114.4);
    warehouseGroup.add(mon);
  }

  // Stacks of GIANT Swiss Cheese Wheels (InstancedMesh!)
  const cheeseMat = new THREE.MeshStandardMaterial({ map: texCheese, roughness: 0.65 });
  const cheeseCoords = [
    [101.5, 0.75, 100], [101.5, 2.25, 100], [101.5, 3.75, 100],
    [105.2, 0.75, 103], [105.2, 2.25, 103],
    [101.0, 0.75, 107], [101.0, 2.25, 107],
    [122.5, 0.75, 101], [122.5, 2.25, 101], [122.5, 3.75, 101],
    [122.0, 0.75, 108], [122.0, 2.25, 108],
  ];
  const cheeseInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(1.65, 1.65, 1.45, 20),
    cheeseMat,
    cheeseCoords.length
  );
  cheeseInst.castShadow = true;
  cheeseCoords.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, i * 0.6, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cheeseInst.setMatrixAt(i, dummy.matrix);
  });
  warehouseGroup.add(cheeseInst);

  // Shipping Crates
  const whCrates = [
    [100.5, 0.9, 113], [102.6, 0.9, 113], [101.5, 2.7, 113],
    [123.5, 0.9, 113], [121.3, 0.9, 113], [122.4, 2.7, 113],
  ];
  const whCrateInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), crateMat, whCrates.length);
  whCrates.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, (i % 3) * 0.12, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    whCrateInst.setMatrixAt(i, dummy.matrix);
  });
  warehouseGroup.add(whCrateInst);

  // ==========================================================================
  // 14. LOCATION 5: THE PORK UNDERGROUND (Street Entrance (18,0,36) + Hall y=-22)
  // ==========================================================================
  const ugGroup = new THREE.Group();
  group.add(ugGroup);
  addLandmark("sewer", "Pork Underground Sewer Entrance", 18, 0, 36, "#06b6d4", 10);
  addLandmark("underground", "The Pork Underground", 0, UNDERGROUND_Y, 0, "#00f5d4", 38, true);
  addLandmark("aquarium", "Sir Flopper's Aquarium Shrine", 0, UNDERGROUND_Y, -26, "#22d3ee", 12, true);
  addLandmark("informant", "Underground Informant Nook", -16, UNDERGROUND_Y, -14, "#4ade80", 9, true);
  addLandmark("underground_exit", "Underground Exit Ladder", 0, UNDERGROUND_Y, 26, "#facc15", 8, true);

  // --- Street-Level Glowing Sewer Hatch & Tunnel Entrance at (18, 0, 36) ---
  const hatchRim = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.34, 12, 24), darkMetalMat);
  hatchRim.rotation.x = Math.PI / 2;
  hatchRim.position.set(18, 0.16, 36);
  ugGroup.add(hatchRim);

  const hatchGlowMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff });
  const hatchPortal = new THREE.Mesh(new THREE.CircleGeometry(1.95, 24), hatchGlowMat);
  hatchPortal.rotation.x = -Math.PI / 2;
  hatchPortal.position.set(18, 0.08, 36);
  ugGroup.add(hatchPortal);

  // Pulsing cyan shaft beam + floating downward arrow beacon
  const sewerShaftMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const sewerShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 7.5, 20, 1, true), sewerShaftMat);
  sewerShaft.position.set(18, 3.75, 36);
  ugGroup.add(sewerShaft);

  const arrowBeacon = new THREE.Mesh(
    new THREE.ConeGeometry(0.95, 1.8, 4),
    new THREE.MeshBasicMaterial({ color: 0x38f8ff })
  );
  arrowBeacon.rotation.x = Math.PI;
  arrowBeacon.position.set(18, 5.2, 36);
  ugGroup.add(arrowBeacon);
  pulsingMeshes.push({ mesh: arrowBeacon, speed: 3.0, minS: 0.85, maxS: 1.25, bobY: 5.2, bobAmp: 0.65 });
  beacons.push({ id: "sewer_entrance", mesh: arrowBeacon, color: 0x00f5ff, pos: new THREE.Vector3(18, 5.2, 36) });

  // Graffiti sign wall next to the sewer hatch (offset cleanly so hatch is 100% open)
  const sewerSignWall = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.2, 0.6), new THREE.MeshStandardMaterial({ map: texUGConcrete }));
  sewerSignWall.position.set(18, 1.6, 31.8);
  sewerSignWall.castShadow = true;
  ugGroup.add(sewerSignWall);
  addBoxCollider(18, 31.8, 6.0, 0.9, 0, 3.2);

  addNeonSign(ugGroup, "PORK\nUNDERGROUND", 5.4, 2.7, [18, 1.65, 32.16], 0, {
    color: "#38f8ff",
    glow: "#00ffaa",
    fontSize: 48,
    graffiti: true,
    w: 512,
    h: 256,
  });

  // --- Full Underground Walkable Concrete Tunnel Hall at y = -22 (x:[-46,46], z:[-46,46]) ---
  const ugFloorMat = new THREE.MeshStandardMaterial({ map: texUGConcrete, roughness: 0.72, metalness: 0.12 });
  const ugWallMat = new THREE.MeshStandardMaterial({ map: texUGConcrete, roughness: 0.88 });

  const ugFloor = new THREE.Mesh(new THREE.BoxGeometry(92, 0.6, 92), ugFloorMat);
  ugFloor.position.set(0, UNDERGROUND_Y - 0.3, 0);
  ugFloor.receiveShadow = true;
  ugGroup.add(ugFloor);

  // Underground Ceiling
  const ugCeiling = new THREE.Mesh(new THREE.BoxGeometry(92, 0.8, 92), ugWallMat);
  ugCeiling.position.set(0, UNDERGROUND_Y + 9.4, 0);
  ugGroup.add(ugCeiling);

  // Perimeter Underground Walls + Colliders (underground: true)
  const ugPerimeter = [
    [0, -45.5, 92, 1.2],
    [0, 45.5, 92, 1.2],
    [-45.5, 0, 1.2, 92],
    [45.5, 0, 1.2, 92],
  ];
  for (const [ux, uz, uw, ud] of ugPerimeter) {
    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(uw, 10, ud), ugWallMat);
    wMesh.position.set(ux, UNDERGROUND_Y + 4.8, uz);
    ugGroup.add(wMesh);
    addBoxCollider(ux, uz, uw + 0.6, ud + 0.6, UNDERGROUND_Y, UNDERGROUND_Y + 10, { underground: true });
  }

  // Vaulted Arched Ceiling Ribs (Instanced!) running every 10m along Z
  const ribZList = [-35, -25, -15, -5, 5, 15, 25, 35];
  const archRibGeo = new THREE.TorusGeometry(24, 0.85, 8, 22, Math.PI);
  const archInst = new THREE.InstancedMesh(archRibGeo, darkMetalMat, ribZList.length);
  ribZList.forEach((rz, i) => {
    dummy.position.set(0, UNDERGROUND_Y + 2.5, rz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1.82, 0.28, 1);
    dummy.updateMatrix();
    archInst.setMatrixAt(i, dummy.matrix);
  });
  ugGroup.add(archInst);

  // Structural Tunnel Pillars lining the grand hall (x = ±24)
  const ugPillarCoords = [
    [-24, -28], [24, -28], [-24, -10], [24, -10], [-24, 8], [24, 8], [-24, 24], [24, 24],
  ];
  const ugPillarInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 9.5, 2.2), ugWallMat, ugPillarCoords.length);
  ugPillarCoords.forEach(([px, pz], i) => {
    dummy.position.set(px, UNDERGROUND_Y + 4.75, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ugPillarInst.setMatrixAt(i, dummy.matrix);
    addBoxCollider(px, pz, 2.5, 2.5, UNDERGROUND_Y, UNDERGROUND_Y + 9.5, { underground: true });
  });
  ugGroup.add(ugPillarInst);

  // Glowing Neon Green & Cyan Industrial Pipes along the tunnel walls!
  const pipeCyanMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.4,
  });
  const pipeGreenMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x16a34a,
    emissiveIntensity: 1.4,
  });
  neonEmissiveMats.push({ mat: pipeCyanMat, base: 1.4 }, { mat: pipeGreenMat, base: 1.4 });
  for (const px of [-44.4, 44.4]) {
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 88, 10), pipeCyanMat);
    p1.rotation.x = Math.PI / 2;
    p1.position.set(px, UNDERGROUND_Y + 5.8, 0);
    ugGroup.add(p1);
    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 88, 10), pipeGreenMat);
    p2.rotation.x = Math.PI / 2;
    p2.position.set(px, UNDERGROUND_Y + 4.6, 0);
    ugGroup.add(p2);
  }

  // Reflective underground puddles
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x124e5e,
    roughness: 0.08,
    metalness: 0.65,
    transparent: true,
    opacity: 0.72,
  });
  for (const [px, pz, r] of [[-7, 4, 3.6], [10, -8, 4.2], [-4, 16, 3.0], [14, 14, 3.4]]) {
    const pud = new THREE.Mesh(new THREE.CircleGeometry(r, 18), puddleMat);
    pud.rotation.x = -Math.PI / 2;
    pud.position.set(px, UNDERGROUND_Y + 0.04, pz);
    ugGroup.add(pud);
  }

  // Graffiti Murals on the underground walls!
  addNeonSign(ugGroup, "THE CHEESE\nIS A LIE", 12.0, 4.8, [-44.6, UNDERGROUND_Y + 3.4, 4], Math.PI / 2, {
    color: "#fde047",
    glow: "#f59e0b",
    fontSize: 64,
    graffiti: true,
  });
  addNeonSign(ugGroup, "TRUST THE\nFLOPPER", 12.0, 4.8, [44.6, UNDERGROUND_Y + 3.4, -4], -Math.PI / 2, {
    color: "#38f8ff",
    glow: "#00f5ff",
    fontSize: 64,
    graffiti: true,
  });
  addNeonSign(ugGroup, "JOHN PORK LIVES", 11.0, 3.2, [44.6, UNDERGROUND_Y + 3.2, 18], -Math.PI / 2, {
    color: "#ff5cd6",
    glow: "#ff2eb6",
    fontSize: 56,
    graffiti: true,
  });

  // --- Sir Flopper's Illuminated Aquarium Shrine at (0, -22, -26) ---
  // Tank centered at z = -31.5 so viewing area right at (0, -22, -26) and (0, -22, -24) is wide open!
  const shrineBase = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 1.3, 5.6),
    new THREE.MeshStandardMaterial({ color: 0x152533, roughness: 0.35, metalness: 0.45 })
  );
  shrineBase.position.set(0, UNDERGROUND_Y + 0.65, -31.5);
  ugGroup.add(shrineBase);
  addBoxCollider(0, -31.5, 11.8, 5.8, UNDERGROUND_Y, UNDERGROUND_Y + 7, { underground: true });

  // Glowing Aquarium Water Volume & Glass Tank
  const tankWater = new THREE.Mesh(
    new THREE.BoxGeometry(10.6, 4.6, 4.6),
    new THREE.MeshStandardMaterial({
      color: 0x0fd8ee,
      emissive: 0x078aa6,
      emissiveIntensity: 0.9,
      roughness: 0.1,
      transparent: true,
      opacity: 0.46,
    })
  );
  tankWater.position.set(0, UNDERGROUND_Y + 3.6, -31.5);
  ugGroup.add(tankWater);

  const tankCap = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.7, 5.6), darkMetalMat);
  tankCap.position.set(0, UNDERGROUND_Y + 6.2, -31.5);
  ugGroup.add(tankCap);

  // Sir Flopper majestic glowing 3D fish swimming inside the tank!
  const sirFlopper = buildFishMesh(0xffd23f, 2.35, 0xffaa00);
  sirFlopper.position.set(0, UNDERGROUND_Y + 3.7, -31.5);
  ugGroup.add(sirFlopper);

  // Rising Aquarium Bubbles (Points)
  const bubCount = 70;
  const bubPos = new Float32Array(bubCount * 3);
  const bubSeed = new Float32Array(bubCount);
  for (let i = 0; i < bubCount; i++) {
    bubPos[i * 3] = (Math.random() - 0.5) * 9.5;
    bubPos[i * 3 + 1] = UNDERGROUND_Y + 1.5 + Math.random() * 4.2;
    bubPos[i * 3 + 2] = -31.5 + (Math.random() - 0.5) * 3.8;
    bubSeed[i] = 0.6 + Math.random() * 1.1;
  }
  const bubGeo = new THREE.BufferGeometry();
  bubGeo.setAttribute("position", new THREE.BufferAttribute(bubPos, 3));
  const bubblePoints = new THREE.Points(
    bubGeo,
    new THREE.PointsMaterial({
      color: 0xbffcff,
      size: 0.24,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  ugGroup.add(bubblePoints);

  addNeonSign(ugGroup, "SHRINE OF SIR FLOPPER", 9.6, 1.4, [0, UNDERGROUND_Y + 7.2, -29.0], 0, {
    bg: "#041b24",
    border: "#22d3ee",
    color: "#ffffff",
    glow: "#00f5ff",
    fontSize: 44,
    w: 512,
    h: 96,
  });

  // Turquoise Aquarium Spotlight & Underground Ambient PointLights
  const aquariumLight = new THREE.PointLight(0x00f0ff, 2.8, 38, 2);
  aquariumLight.position.set(0, UNDERGROUND_Y + 6.0, -26.5);
  ugGroup.add(aquariumLight);

  const ugCenterLight = new THREE.PointLight(0x38f8a8, 1.7, 36, 2);
  ugCenterLight.position.set(-14, UNDERGROUND_Y + 6.5, -10);
  ugGroup.add(ugCenterLight);

  const ugExitLight = new THREE.PointLight(0xfacc15, 2.0, 36, 2);
  ugExitLight.position.set(8, UNDERGROUND_Y + 5.5, 30);
  ugGroup.add(ugExitLight);

  // --- Underground Informant Nook at (-16, -22, -14) ---
  const nookDesk = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 1.4), darkMetalMat);
  nookDesk.position.set(-19.2, UNDERGROUND_Y + 0.45, -16.8);
  nookDesk.rotation.y = 0.4;
  ugGroup.add(nookDesk);
  const nookScreen = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.14), greenMonMat);
  nookScreen.position.set(-19.2, UNDERGROUND_Y + 1.35, -16.8);
  nookScreen.rotation.y = 0.4;
  ugGroup.add(nookScreen);

  // --- Glowing Exit Ladder / Portals at (0, -22, 26) AND (18, -22, 36) ---
  const ladderMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.5 });
  const exitCoords = [[0, 26], [18, 36]];
  const exitRingMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
  const exitBeamMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const railInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 9.2, 8), ladderMat, exitCoords.length * 2);
  const rungInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), ladderMat, exitCoords.length * 14);
  let railIdx = 0;
  let rungIdx = 0;

  for (const [ex, ez] of exitCoords) {
    const exitRing = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.3, 28), exitRingMat);
    exitRing.rotation.x = -Math.PI / 2;
    exitRing.position.set(ex, UNDERGROUND_Y + 0.06, ez);
    ugGroup.add(exitRing);

    const exitBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 9.0, 20, 1, true), exitBeamMat);
    exitBeam.position.set(ex, UNDERGROUND_Y + 4.5, ez);
    ugGroup.add(exitBeam);

    for (const lx of [-0.45, 0.45]) {
      dummy.position.set(ex + lx, UNDERGROUND_Y + 4.6, ez + 1.9);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      railInst.setMatrixAt(railIdx++, dummy.matrix);
    }
    for (let r = 0; r < 14; r++) {
      dummy.position.set(ex, UNDERGROUND_Y + 0.6 + r * 0.65, ez + 1.9);
      dummy.rotation.set(0, 0, Math.PI / 2);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rungInst.setMatrixAt(rungIdx++, dummy.matrix);
    }
    addNeonSign(ugGroup, "EXIT TO STREET", 5.2, 1.3, [ex, UNDERGROUND_Y + 3.8, ez + 2.1], Math.PI, {
      bg: "#1f1904",
      border: "#facc15",
      color: "#fde047",
      glow: "#facc15",
      fontSize: 44,
      w: 512,
      h: 112,
    });
  }
  ugGroup.add(railInst, rungInst);

  // ==========================================================================
  // 15. LOCATION 6: SECRET BROADCAST SPIRE & ALGORITHM LAB (-118, 0, -112)
  // ==========================================================================
  const labGroup = new THREE.Group();
  group.add(labGroup);
  addLandmark("lab", "Secret Broadcast Spire & Algorithm Lab", -118, 0, -112, "#ff2eb6", 24);

  const obsidianMat = new THREE.MeshStandardMaterial({ color: 0x1a1d28, roughness: 0.45, metalness: 0.6 });
  const cliffRockMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3d, roughness: 0.9 });
  const magentaNeonMat = new THREE.MeshStandardMaterial({
    color: 0xff3ec9,
    emissive: 0xff1db5,
    emissiveIntensity: 1.8,
  });
  const cyanNeonMat = new THREE.MeshStandardMaterial({
    color: 0x38f8ff,
    emissive: 0x00e5ff,
    emissiveIntensity: 1.8,
  });
  neonEmissiveMats.push({ mat: magentaNeonMat, base: 1.8 }, { mat: cyanNeonMat, base: 1.8 });

  // Compound dark titanium floor plaza (y = 0, matching world ground cleanly!)
  const labPlaza = new THREE.Mesh(new THREE.BoxGeometry(38, 0.14, 46), obsidianMat);
  labPlaza.position.set(-118, 0.05, -114);
  labPlaza.receiveShadow = true;
  labGroup.add(labPlaza);

  // Dramatic Cliffside Obsidian Rock Formations framing west, north, and east perimeter
  const cliffRocks = [
    [-139, -114, 6, 15, 44],
    [-118, -139, 46, 17, 7],
    [-97, -116, 6, 13, 40],
  ];
  for (const [rx, rz, rw, rh, rd] of cliffRocks) {
    const cr = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), cliffRockMat);
    cr.position.set(rx, rh / 2, rz);
    cr.castShadow = true;
    cr.receiveShadow = true;
    labGroup.add(cr);
  }

  // High-Security Compound Perimeter Walls (leaving 10m Security Laser Gate at x ∈ [-123, -113], z = -92)
  const labCompoundWalls = [
    [-129.5, -92, 13, 6.2, 1.2],
    [-106.5, -92, 13, 6.2, 1.2],
    [-136, -114, 1.2, 6.5, 45],
    [-100, -114, 1.2, 6.5, 45],
    [-118, -136, 37, 7.0, 1.2],
  ];
  for (const [wx, wz, ww, wh, wd] of labCompoundWalls) {
    const wm = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), obsidianMat);
    wm.position.set(wx, wh / 2, wz);
    wm.castShadow = true;
    labGroup.add(wm);
    addBoxCollider(wx, wz, ww + 0.4, wd + 0.4, 0, wh);
  }

  // Neon magenta perimeter stripe on front compound wall
  const wallNeonLeft = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.28, 1.4), magentaNeonMat);
  wallNeonLeft.position.set(-129.5, 5.4, -92);
  labGroup.add(wallNeonLeft);
  const wallNeonRight = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.28, 1.4), magentaNeonMat);
  wallNeonRight.position.set(-106.5, 5.4, -92);
  labGroup.add(wallNeonRight);

  // --- Security Laser Gate at x ∈ [-123, -113], z = -92 (Toggleable via setLabUnlocked!) ---
  const gatePylonMat = new THREE.MeshStandardMaterial({ color: 0x262b3a, roughness: 0.3, metalness: 0.8 });
  for (const gx of [-123, -113]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7.2, 1.6), gatePylonMat);
    pylon.position.set(gx, 3.6, -92);
    pylon.castShadow = true;
    labGroup.add(pylon);
    const statusOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff1e42 })
    );
    statusOrb.position.set(gx, 7.5, -92);
    labGroup.add(statusOrb);
    labGateLights.push(statusOrb);
  }
  const gateHeader = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.1, 1.4), gatePylonMat);
  gateHeader.position.set(-118, 6.8, -92);
  labGroup.add(gateHeader);

  addNeonSign(labGroup, "ALGORITHM LAB — RESTRICTED", 10.6, 1.5, [-118, 7.8, -91.2], 0, {
    bg: "#18041c",
    border: "#ff2eb6",
    color: "#ffffff",
    glow: "#ff2eb6",
    fontSize: 40,
    w: 512,
    h: 96,
  });

  // 5 Glowing Red/Magenta Laser Beams across the doorway
  const laserMat = new THREE.MeshBasicMaterial({
    color: 0xff1755,
    transparent: true,
    opacity: 0.9,
  });
  for (let i = 0; i < 5; i++) {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 9.6, 8), laserMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.set(-118, 0.85 + i * 1.1, -92);
    labGroup.add(beam);
    labGateLaserMeshes.push(beam);
  }
  // Laser forcefield translucent shimmer sheet
  const laserSheet = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 5.8),
    new THREE.MeshBasicMaterial({
      color: 0xff1a66,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  laserSheet.position.set(-118, 3.2, -92);
  labGroup.add(laserSheet);
  labGateLaserMeshes.push(laserSheet);

  // Security Gate Collider (toggled via setLabUnlocked(true)!)
  addCollider(-123, -113, -92.8, -91.2, 0, 6.5, { isLabGate: true, solid: true });

  // --- Open High-Tech Interior Algorithm Server Chamber (-130..-106, -123..-98) ---
  const chamberRoof = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.8, 25.6), obsidianMat);
  chamberRoof.position.set(-118, 10.6, -110.5);
  chamberRoof.castShadow = true;
  labGroup.add(chamberRoof);

  // Chamber glass side walls & solid back screen wall (completely open on south entrance z = -98!)
  for (const sx of [-130, -106]) {
    const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.4, 10.4, 25), glassPaneMat);
    sideW.position.set(sx, 5.2, -110.5);
    labGroup.add(sideW);
    addBoxCollider(sx, -110.5, 0.8, 25.4, 0, 10.5);
  }
  const chamberBack = new THREE.Mesh(new THREE.BoxGeometry(24.4, 10.4, 0.8), obsidianMat);
  chamberBack.position.set(-118, 5.2, -123);
  labGroup.add(chamberBack);
  addBoxCollider(-118, -123, 24.6, 1.2, 0, 10.5);

  // Glowing Ceiling Light Strips
  for (const lx of [-124, -118, -112]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 22.0), cyanNeonMat);
    strip.position.set(lx, 10.1, -110.5);
    labGroup.add(strip);
  }

  // Giant "10,000,000,000 VIEWS" Algorithm Display Wall on North Back Wall!
  const algoTex = createAlgorithmScreenTexture();
  const algoScreenMat = new THREE.MeshStandardMaterial({
    map: algoTex,
    emissiveMap: algoTex,
    emissive: 0xffffff,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  neonEmissiveMats.push({ mat: algoScreenMat, base: 1.25 });
  const algoScreen = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 8.2), algoScreenMat);
  algoScreen.position.set(-118, 5.2, -122.45);
  labGroup.add(algoScreen);

  // Rows of Glowing Server Racks along west & east interior walls (InstancedMesh!)
  const rackCoords = [];
  for (let i = 0; i < 6; i++) {
    const rz = -119 + i * 3.4;
    rackCoords.push([-128.4, rz], [-107.6, rz]);
  }
  const rackInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 5.8, 2.2), glassMats[2], rackCoords.length);
  rackCoords.forEach(([rx, rz], i) => {
    dummy.position.set(rx, 2.9, rz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rackInst.setMatrixAt(i, dummy.matrix);
  });
  labGroup.add(rackInst);

  // VIP Lounge Couch behind John Pork (-118, 0, -118) so he stands dramatically in front of it!
  const vipCouch = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.85, 2.0), velvetMat);
  vipCouch.position.set(-118, 0.45, -120.4);
  labGroup.add(vipCouch);
  const vipCouchBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.5, 0.55), velvetMat);
  vipCouchBack.position.set(-118, 1.1, -121.3);
  labGroup.add(vipCouchBack);
  const vipTable = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.48, 1.2), cyanNeonMat);
  vipTable.position.set(-118, 0.3, -115.2);
  labGroup.add(vipTable);

  const labLight = new THREE.PointLight(0xff4de8, 2.4, 40, 2);
  labLight.position.set(-118, 8.2, -112);
  labGroup.add(labLight);

  // --- Towering Neon-Magenta & Cyan Broadcast Spire (-118, 0, -129) ---
  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 6.2, 48, 8), obsidianMat);
  spireBase.position.set(-118, 24, -129);
  spireBase.castShadow = true;
  labGroup.add(spireBase);

  const spireUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 2.4, 38, 8), obsidianMat);
  spireUpper.position.set(-118, 67, -129);
  labGroup.add(spireUpper);

  // Glowing vertical magenta & cyan energy conduits up the spire
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const cond = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 76, 0.45),
      i % 2 === 0 ? magentaNeonMat : cyanNeonMat
    );
    cond.position.set(-118 + Math.cos(ang) * 3.4, 38, -129 + Math.sin(ang) * 3.4);
    labGroup.add(cond);
  }

  // Rotating Holographic Rings & Parabolic Broadcast Dish!
  const dishPivot = new THREE.Group();
  dishPivot.position.set(-118, 52, -129);
  const dishBowl = new THREE.Mesh(
    new THREE.SphereGeometry(5.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.75, side: THREE.DoubleSide })
  );
  dishBowl.rotation.x = Math.PI * 0.65;
  dishBowl.position.z = 3.2;
  dishPivot.add(dishBowl);
  const dishRing = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.28, 10, 32), cyanNeonMat);
  dishRing.rotation.x = Math.PI / 2;
  dishPivot.add(dishRing);
  labGroup.add(dishPivot);
  rotatingObjects.push({ obj: dishPivot, speed: 0.65 });

  // Towering Pulsing Sky Beam shooting straight into the heavens!
  const skyBeamMat = new THREE.MeshBasicMaterial({
    color: 0xff33cc,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const skyBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.8, 190, 16, 1, true), skyBeamMat);
  skyBeam.position.set(-118, 155, -129);
  labGroup.add(skyBeam);
  pulsingMeshes.push({ mesh: skyBeam, speed: 2.2, minS: 0.85, maxS: 1.22, xzOnly: true });
  beacons.push({ id: "broadcast_spire", mesh: skyBeam, color: 0xff33cc, pos: new THREE.Vector3(-118, 86, -129) });

  // ==========================================================================
  // 16. CITY-WIDE INSTANCED STREETLIGHTS & TREES (High Visual Density, 4 Draw Calls!)
  // ==========================================================================
  const lampCoords = [];
  for (const x of [-58, -10, 10, 58, 78, -78]) {
    for (let z = -132; z <= 132; z += 44) {
      if (Math.abs(x) === 10 && z >= -50 && z <= 22) continue; // keep fountain & penthouse front clear
      if (Math.abs(z) === 68 || Math.abs(z) === 0) continue;
      lampCoords.push([x, z]);
    }
  }
  const poleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.12, 0.18, 7.6, 8),
    darkMetalMat,
    lampCoords.length
  );
  const streetBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff4d6,
    emissive: 0xffcf70,
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  const bulbInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.42, 10, 8),
    streetBulbMat,
    lampCoords.length
  );

  lampCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 3.8, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 7.75, lz);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    streetLights.push({ x: lx, y: 7.75, z: lz });
  });
  group.add(poleInst);
  group.add(bulbInst);

  // Instanced City & Park Trees (Trunks + Stylized Layered Foliage = 2 draw calls!)
  const treeCoords = [];
  // Flopper Pond Park perimeter trees
  const parkTrees = [
    [-124, 16], [-132, 24], [-132, 36], [-122, 42], [-86, 16], [-84, 28], [-86, 40],
    [-98, 15], [-115, 14], [-134, 15], [-82, 46],
    // Suburb yard trees
    [-79, 84], [-99, 86], [-120, 86], [-138, 92], [-79, 114], [-99, 118], [-120, 118], [-138, 126],
    // Boulevard accent trees
    [-58, -14], [-58, 14], [58, 14], [58, -48], [80, -14], [116, -16], [132, -36], [134, -50],
    // Outer greenbelt ring around perimeter road ±166
    [-168, -130], [-168, -70], [-168, -10], [-168, 50], [-168, 110],
    [168, -130], [168, -70], [168, -10], [168, 50], [168, 110],
    [-120, -168], [-50, -168], [30, -168], [100, -168],
    [-120, 168], [-50, 168], [30, 168], [100, 168],
  ];
  parkTrees.forEach((p) => treeCoords.push(p));

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f8f4e, roughness: 0.8 });
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 7), trunkMat, treeCoords.length);
  const leafInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2.35, 1), leafMat, treeCoords.length);
  leafInst.castShadow = true;

  const treeRand = seededRand(909);
  treeCoords.forEach(([tx, tz], i) => {
    const s = 0.85 + treeRand() * 0.45;
    dummy.position.set(tx, 1.6 * s, tz);
    dummy.rotation.set(0, treeRand() * Math.PI, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 4.3 * s, tz);
    dummy.scale.set(s * 1.05, s * 1.15, s * 1.05);
    dummy.updateMatrix();
    leafInst.setMatrixAt(i, dummy.matrix);
  });
  group.add(trunkInst);
  group.add(leafInst);

  // ==========================================================================
  // 17. WEATHER SYSTEM: 3D FALLING RAIN STREAKS + MOOD LIGHTING
  // ==========================================================================
  const rainCount = 1200;
  const rainPositions = new Float32Array(rainCount * 6);
  const rainOffsets = new Float32Array(rainCount * 3);
  const rainRand = seededRand(1337);
  const rainSpread = 75;
  const rainHeight = 46;

  for (let i = 0; i < rainCount; i++) {
    rainOffsets[i * 3] = (rainRand() - 0.5) * rainSpread;
    rainOffsets[i * 3 + 1] = rainRand() * rainHeight;
    rainOffsets[i * 3 + 2] = (rainRand() - 0.5) * rainSpread;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xaad8ff,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  group.add(rainLines);

  // ==========================================================================
  // 18. DYNAMIC MISSION WAYPOINT PILLAR (Golden Beacon + Rotating Ring)
  // ==========================================================================
  const waypointGroup = new THREE.Group();
  waypointGroup.visible = false;
  group.add(waypointGroup);

  const wpPillarMat = new THREE.MeshBasicMaterial({
    color: 0xffd23f,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wpPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.65, 72, 20, 1, true), wpPillarMat);
  wpPillar.position.y = 36;
  waypointGroup.add(wpPillar);

  const wpCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 72, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfff6b8,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  wpCore.position.y = 36;
  waypointGroup.add(wpCore);

  const wpRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.0, 0.16, 10, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd700 })
  );
  wpRing.rotation.x = Math.PI / 2;
  wpRing.position.y = 0.25;
  waypointGroup.add(wpRing);

  const wpDiamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.9, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe45e })
  );
  wpDiamond.position.y = 4.6;
  waypointGroup.add(wpDiamond);

  function setWaypoint(pos) {
    if (!pos) {
      waypointGroup.visible = false;
      return;
    }
    const px = Array.isArray(pos) ? pos[0] : (pos.x ?? 0);
    const py = Array.isArray(pos) ? (pos[1] ?? 0) : (pos.y ?? 0);
    const pz = Array.isArray(pos) ? pos[2] : (pos.z ?? 0);

    waypointGroup.position.set(px, py, pz);
    const isUG = py < -5;
    const scaleY = isUG ? 0.11 : 1.0;
    wpPillar.scale.set(1, scaleY, 1);
    wpPillar.position.y = 36 * scaleY;
    wpCore.scale.set(1, scaleY, 1);
    wpCore.position.y = 36 * scaleY;
    wpDiamond.position.y = isUG ? 3.2 : 4.8;
    waypointGroup.visible = true;
  }

  // ==========================================================================
  // 19. DYNAMIC CLUE MARKERS & GOLDEN FLOPPER COLLECTIBLES
  // ==========================================================================
  const clueRoot = new THREE.Group();
  group.add(clueRoot);
  let activeClueMarkers = [];
  const clueMap = new Map();

  const flopperRoot = new THREE.Group();
  group.add(flopperRoot);
  let activeFlopperPickups = [];
  const flopperMap = new Map();

  function extractPos(item) {
    if (item.pos) {
      if (Array.isArray(item.pos)) return { x: item.pos[0], y: item.pos[1] ?? 0, z: item.pos[2] };
      return { x: item.pos.x ?? 0, y: item.pos.y ?? 0, z: item.pos.z ?? 0 };
    }
    return { x: item.x ?? 0, y: item.y ?? 0, z: item.z ?? 0 };
  }

  function buildCluePropMesh(clue) {
    const tag = `${clue.type || ""} ${clue.prop || ""} ${clue.id || ""} ${clue.title || ""} ${clue.name || ""}`.toLowerCase();
    const g = new THREE.Group();

    if (tag.includes("ring") || tag.includes("light")) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.07, 10, 22),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff77cc, emissiveIntensity: 1.6 })
      );
      ring.position.y = 0.5;
      g.add(ring);
    } else if (tag.includes("bowl") || tag.includes("fish")) {
      const bowl = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x7df9ff, emissive: 0x06b6d4, emissiveIntensity: 0.7, transparent: true, opacity: 0.72 })
      );
      bowl.position.y = 0.42;
      g.add(bowl);
    } else if (tag.includes("phone") || tag.includes("call") || tag.includes("cell")) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.68, 0.08), darkMetalMat);
      body.position.y = 0.45;
      const scr = new THREE.Mesh(
        new THREE.PlaneGeometry(0.32, 0.56),
        new THREE.MeshBasicMaterial({ color: 0x38f8ff })
      );
      scr.position.set(0, 0.45, 0.045);
      g.add(body, scr);
    } else if (tag.includes("ledger") || tag.includes("file") || tag.includes("dossier") || tag.includes("note") || tag.includes("receipt")) {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.14, 0.72),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.45 })
      );
      book.position.y = 0.35;
      book.rotation.x = 0.3;
      g.add(book);
    } else if (tag.includes("server") || tag.includes("terminal") || tag.includes("laptop") || tag.includes("drive") || tag.includes("usb")) {
      const term = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.48, 0.48),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0xff2eb6, emissiveIntensity: 0.8 })
      );
      term.position.y = 0.45;
      g.add(term);
    } else if (tag.includes("cheese")) {
      const wedge = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 12, 1, false, 0, Math.PI * 0.6), cheeseMat);
      wedge.position.y = 0.38;
      g.add(wedge);
    } else {
      // Glowing Detective Evidence Orb / Magnifier Crystal
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({ color: 0x5ffbf1, emissive: 0x00e5ff, emissiveIntensity: 1.4, roughness: 0.15 })
      );
      crystal.position.y = 0.5;
      g.add(crystal);
    }

    return g;
  }

  function clearGroupChildren(targetGroup) {
    while (targetGroup.children.length > 0) {
      targetGroup.remove(targetGroup.children[0]);
    }
  }

  function setClueCollected(id, collected = true) {
    const entry = clueMap.get(id);
    if (entry) {
      entry.collected = collected;
      entry.group.visible = !collected;
    }
  }

  function spawnClueMarkers(clues = []) {
    clearGroupChildren(clueRoot);
    activeClueMarkers = [];
    clueMap.clear();

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38f8ff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38f8ff,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    clues.forEach((clue, idx) => {
      const id = clue.id ?? `clue_${idx}`;
      const p = extractPos(clue);
      const isUG = !!clue.underground || p.y < -5;
      const floorY = isUG ? UNDERGROUND_Y : getGroundY(p.x, p.z, false);
      const hoverY = Math.max(0.75, p.y - floorY);

      const markerGroup = new THREE.Group();
      markerGroup.position.set(p.x, floorY, p.z);

      const propMesh = buildCluePropMesh(clue);
      propMesh.position.y = hoverY;
      markerGroup.add(propMesh);

      const halo = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.85, 24), haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.08;
      markerGroup.add(halo);

      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 4.2, 14, 1, true), beamMat);
      beam.position.y = 2.1;
      markerGroup.add(beam);

      const collected = !!clue.collected;
      markerGroup.visible = !collected;
      clueRoot.add(markerGroup);

      const entry = { id, clue, group: markerGroup, prop: propMesh, halo, hoverY, collected, phase: idx * 0.8 };
      activeClueMarkers.push(entry);
      clueMap.set(id, entry);
    });

    return {
      markers: activeClueMarkers,
      map: clueMap,
      setCollected: setClueCollected,
      dispose() {
        clearGroupChildren(clueRoot);
        activeClueMarkers = [];
        clueMap.clear();
      },
    };
  }

  function setFlopperCollected(id, collected = true) {
    const entry = flopperMap.get(id);
    if (entry) {
      entry.collected = collected;
      entry.group.visible = !collected;
    }
  }

  function spawnFlopperPickups(floppers = []) {
    clearGroupChildren(flopperRoot);
    activeFlopperPickups = [];
    flopperMap.clear();

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd700,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });

    floppers.forEach((fl, idx) => {
      const id = fl.id ?? `flopper_${idx}`;
      const p = extractPos(fl);
      const isUG = !!fl.underground || p.y < -5;
      const floorY = isUG ? UNDERGROUND_Y : getGroundY(p.x, p.z, false);
      const hoverY = Math.max(1.1, p.y - floorY);

      const pickupGroup = new THREE.Group();
      pickupGroup.position.set(p.x, floorY, p.z);

      const fish = buildFishMesh(0xffd23f, 1.05, 0xff9f00);
      fish.position.y = hoverY;
      pickupGroup.add(fish);

      const auraRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 8, 24), ringMat);
      auraRing.position.y = hoverY;
      pickupGroup.add(auraRing);

      const groundRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 20), ringMat);
      groundRing.rotation.x = -Math.PI / 2;
      groundRing.position.y = 0.08;
      pickupGroup.add(groundRing);

      const collected = !!fl.collected;
      pickupGroup.visible = !collected;
      flopperRoot.add(pickupGroup);

      const entry = { id, flopper: fl, group: pickupGroup, fish, auraRing, hoverY, collected, phase: idx * 1.1 };
      activeFlopperPickups.push(entry);
      flopperMap.set(id, entry);
    });

    return {
      pickups: activeFlopperPickups,
      map: flopperMap,
      setCollected: setFlopperCollected,
      dispose() {
        clearGroupChildren(flopperRoot);
        activeFlopperPickups = [];
        flopperMap.clear();
      },
    };
  }

  // ==========================================================================
  // 20. TIME OF DAY & WEATHER CONTROLLER
  // ==========================================================================
  let currentHour = 15.5;
  let weatherMode = "clear"; // 'clear' | 'rain' | 'noir'
  let inUndergroundMode = false;

  const cTop = new THREE.Color();
  const cMid = new THREE.Color();
  const cHor = new THREE.Color();
  const cFog = new THREE.Color();
  const cSun = new THREE.Color();

  function applyAtmosphere() {
    const h = ((currentHour % 24) + 24) % 24;

    // Sun angle: sunrise 6, noon 12, sunset 18
    const sunAngle = ((h - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunZ = 0.35;

    const isNight = sunY < -0.05;
    const dayFactor = THREE.MathUtils.clamp((sunY + 0.15) / 0.55, 0, 1);
    const sunsetFactor = Math.exp(-Math.pow((sunY - 0.08) / 0.22, 2));
    const nightFactor = 1.0 - dayFactor;

    // Base sky palette by hour
    const dayTop = new THREE.Color(0x1f62b8);
    const dayMid = new THREE.Color(0x6fb3eb);
    const dayHor = new THREE.Color(0xcce6fa);

    const duskTop = new THREE.Color(0x2d1e57);
    const duskMid = new THREE.Color(0xc2497a);
    const duskHor = new THREE.Color(0xff9c5b);

    const nightTop = new THREE.Color(0x050918);
    const nightMid = new THREE.Color(0x0c1733);
    const nightHor = new THREE.Color(0x1b2447);

    cTop.copy(nightTop).lerp(dayTop, dayFactor).lerp(duskTop, sunsetFactor * 0.72);
    cMid.copy(nightMid).lerp(dayMid, dayFactor).lerp(duskMid, sunsetFactor * 0.8);
    cHor.copy(nightHor).lerp(dayHor, dayFactor).lerp(duskHor, sunsetFactor * 0.88);
    cFog.copy(cHor).lerp(cMid, 0.28);

    // Weather overrides
    let fogDensity = 0.0021;
    let sunIntensity = THREE.MathUtils.lerp(0.45, 1.45, dayFactor);
    let hemiIntensity = THREE.MathUtils.lerp(0.36, 0.92, dayFactor);

    if (weatherMode === "rain") {
      cTop.lerp(new THREE.Color(0x1d2736), 0.72);
      cMid.lerp(new THREE.Color(0x3a495c), 0.72);
      cHor.lerp(new THREE.Color(0x526175), 0.75);
      cFog.setHex(0x3b4859).lerp(new THREE.Color(0x141c28), nightFactor * 0.7);
      fogDensity = 0.0046;
      sunIntensity *= 0.45;
      hemiIntensity *= 0.72;
      rainLines.visible = !inUndergroundMode;
      rainMat.opacity = 0.52;
      plainRoadMat.roughness = 0.32;
      roadMat.roughness = 0.34;
    } else if (weatherMode === "noir") {
      cTop.setHex(0x050712);
      cMid.setHex(0x0d1226);
      cHor.setHex(0x1d1633);
      cFog.setHex(0x101122);
      fogDensity = 0.0058;
      sunIntensity = 0.58;
      hemiIntensity = 0.34;
      rainLines.visible = !inUndergroundMode;
      rainMat.opacity = 0.26;
      plainRoadMat.roughness = 0.28;
      roadMat.roughness = 0.3;
    } else {
      rainLines.visible = false;
      plainRoadMat.roughness = 0.76;
      roadMat.roughness = 0.78;
    }

    // Underground atmosphere override
    if (inUndergroundMode) {
      fog.color.setHex(0x051018);
      fog.density = 0.016;
      sunLight.intensity = 0.08;
      hemiLight.intensity = 0.28;
      ambientLight.intensity = 0.42;
      sky.mesh.visible = false;
    } else {
      fog.color.copy(cFog);
      fog.density = fogDensity;
      sky.mesh.visible = true;
      sunLight.intensity = sunIntensity;
      hemiLight.intensity = hemiIntensity;
      ambientLight.intensity = THREE.MathUtils.lerp(0.28, 0.2, dayFactor);
    }

    // Update sky dome uniforms
    sky.uniforms.uTopColor.value.copy(cTop);
    sky.uniforms.uMidColor.value.copy(cMid);
    sky.uniforms.uHorizonColor.value.copy(cHor);
    sky.uniforms.uNightFactor.value = weatherMode === "noir" ? 0.95 : nightFactor;

    const dirX = isNight ? -sunX : sunX;
    const dirY = Math.max(0.18, Math.abs(sunY));
    sky.uniforms.uSunDir.value.set(dirX, dirY, sunZ).normalize();

    if (weatherMode === "noir") {
      cSun.setHex(0x9cb8ff);
    } else if (isNight) {
      cSun.setHex(0xbad4ff);
    } else {
      cSun.setHex(0xfff4d6).lerp(new THREE.Color(0xff9248), sunsetFactor * 0.7);
    }
    sky.uniforms.uSunColor.value.copy(cSun);
    sunLight.color.copy(cSun);

    // Hemisphere bounce colors
    hemiLight.color.copy(cMid).lerp(new THREE.Color(0xffffff), 0.35);
    hemiLight.groundColor.setHex(nightFactor > 0.5 || weatherMode === "noir" ? 0x161a26 : 0x4b515c);

    // Building windows, streetlights & neon emissives ramp smoothly at dusk/night/noir!
    const glowBoost = weatherMode === "noir" ? 1.0 : Math.max(nightFactor, sunsetFactor * 0.55);
    const winEmissive = THREE.MathUtils.lerp(0.18, 1.05, glowBoost);
    for (const wm of windowEmissiveMats) {
      wm.emissiveIntensity = winEmissive;
    }
    streetBulbMat.emissiveIntensity = THREE.MathUtils.lerp(0.25, 2.2, glowBoost);

    const neonMult = THREE.MathUtils.lerp(0.85, 1.45, glowBoost);
    for (const item of neonEmissiveMats) {
      item.mat.emissiveIntensity = item.base * neonMult;
    }
  }

  function setTimeOfDay(hour) {
    if (typeof hour === "number" && Number.isFinite(hour)) {
      currentHour = ((hour % 24) + 24) % 24;
      applyAtmosphere();
    }
  }

  function setWeather(mode) {
    if (mode === "clear" || mode === "rain" || mode === "noir") {
      weatherMode = mode;
      applyAtmosphere();
    }
  }

  function setLabUnlocked(on) {
    labUnlocked = !!on;
    for (const c of colliders) {
      if (c.isLabGate) c.solid = !labUnlocked;
    }
    for (const lm of labGateLaserMeshes) {
      lm.visible = !labUnlocked;
    }
    for (const orb of labGateLights) {
      orb.material.color.setHex(labUnlocked ? 0x22ff88 : 0xff1e42);
    }
  }

  // ==========================================================================
  // 21. GROUND HEIGHT & FAST CIRCLE-VS-AABB COLLISION SOLVER
  // ==========================================================================
  function getGroundY(x, z, inUnderground = false) {
    if (inUnderground) return UNDERGROUND_Y;

    // Protest Zone stage podium at x ∈ [104.4, 110.6], z ∈ [-42, -30]
    if (x >= 104.4 && x <= 110.6 && z >= -42 && z <= -30) {
      return 0.9;
    }
    if (x >= 103.0 && x < 104.4 && z >= -38.5 && z <= -33.5) {
      return 0.45;
    }

    // Flopper Pond dock at x ∈ [-101, -91.4], z ∈ [26.2, 29.8]
    if (x >= -101 && x <= -91.4 && z >= 26.2 && z <= 29.8) {
      return 0.28;
    }

    // Inside Flopper Pond wading shallow water
    const dPond = Math.hypot(x - -106, z - 28);
    if (dPond < 13.4) {
      return -0.25;
    }

    // Fountain plaza circular island
    const dFountain = Math.hypot(x, z);
    if (dFountain < 10.0) {
      return 0.22;
    }

    return 0;
  }

  function solveCircleAgainstColliders(pos, radius, inUnderground) {
    let collided = false;
    const r = Math.max(0.1, radius);
    const ug = !!inUnderground;
    const py = typeof pos.y === "number" ? pos.y : (ug ? UNDERGROUND_Y : 0);

    // 2 solver passes prevent corner snagging between adjacent walls
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (!c.solid) continue;
        if (!!c.underground !== ug) continue;
        if (py >= c.maxY - 0.1 || py + 2.0 <= c.minY) continue;

        const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < r * r) {
          collided = true;
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = r - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            // Center strictly inside AABB: push along shallowest exit face
            const penLeft = Math.abs(pos.x - c.minX);
            const penRight = Math.abs(c.maxX - pos.x);
            const penTop = Math.abs(pos.z - c.minZ);
            const penBot = Math.abs(c.maxZ - pos.z);
            const minPen = Math.min(penLeft, penRight, penTop, penBot);
            if (minPen === penLeft) pos.x = c.minX - r;
            else if (minPen === penRight) pos.x = c.maxX + r;
            else if (minPen === penTop) pos.z = c.minZ - r;
            else pos.z = c.maxZ + r;
          }
        }
      }
    }

    // Clamp cleanly within world / underground outer bounds
    const limit = ug ? 44.5 - r : 182.0 - r;
    if (pos.x < -limit) { pos.x = -limit; collided = true; }
    if (pos.x > limit) { pos.x = limit; collided = true; }
    if (pos.z < -limit) { pos.z = -limit; collided = true; }
    if (pos.z > limit) { pos.z = limit; collided = true; }

    return collided;
  }

  // Supports BOTH (pos, radius, inUnderground) AND (x, z, radius, inUnderground)!
  function resolveCircleCollisions(posOrX, radiusOrZ = 0.6, inUndergroundOrRadius = false, maybeUnderground = false) {
    if (typeof posOrX === "number") {
      const tmp = { x: posOrX, z: radiusOrZ, y: maybeUnderground ? UNDERGROUND_Y : 0 };
      const r = typeof inUndergroundOrRadius === "number" ? inUndergroundOrRadius : 0.6;
      const hit = solveCircleAgainstColliders(tmp, r, !!maybeUnderground);
      return { x: tmp.x, z: tmp.z, hit, collided: hit };
    }
    if (!posOrX) return { x: 0, z: 0, hit: false, collided: false };
    const r = typeof radiusOrZ === "number" ? radiusOrZ : 0.6;
    const hit = solveCircleAgainstColliders(posOrX, r, !!inUndergroundOrRadius);
    return { x: posOrX.x, z: posOrX.z, hit, collided: hit };
  }

  // ==========================================================================
  // 22. PER-FRAME WORLD ANIMATION & SHADOW TRACKING
  // ==========================================================================
  let elapsedFallback = 0;

  function update(dt = 0.016, t = null, state = null) {
    const safeDt = Math.min(Math.max(dt || 0.016, 0.001), 0.1);
    elapsedFallback += safeDt;
    const time = typeof t === "number" ? t : elapsedFallback;

    // Optional state sync (underground mode, continuous slow day/night, shadow follow)
    const nextUG = !!(state && state.inUnderground);
    let atmDirty = false;
    if (nextUG !== inUndergroundMode) {
      inUndergroundMode = nextUG;
      atmDirty = true;
    }

    if (state && typeof state.timeOfDay === "number") {
      if (Math.abs(state.timeOfDay - currentHour) > 0.001) {
        currentHour = ((state.timeOfDay % 24) + 24) % 24;
        atmDirty = true;
      }
    } else if (!state || !state.pauseTime) {
      // Gentle continuous day/night progression (~12 min per 24h cycle)
      currentHour = (currentHour + safeDt * 0.022) % 24;
      atmDirty = true;
    }

    if (atmDirty) {
      applyAtmosphere();
    }
    sky.uniforms.uTime.value = time;

    // Keep DirectionalLight shadow frustum centered near player (quantized to prevent shimmer)
    const focus = (state && (state.playerPos || state.focusPos || state.cameraPos)) || null;
    const fx = focus ? Math.round((focus.x ?? 0) / 4) * 4 : 0;
    const fz = focus ? Math.round((focus.z ?? 0) / 4) * 4 : 0;
    const sunDir = sky.uniforms.uSunDir.value;
    sunLight.position.set(fx + sunDir.x * 130, sunDir.y * 130, fz + sunDir.z * 130);
    sunLight.target.position.set(fx, 0, fz);
    sunLight.target.updateMatrixWorld();

    // Animate shimmering water textures
    for (const wt of animatedWaterTextures) {
      wt.offset.x = (time * 0.045) % 1;
      wt.offset.y = (time * 0.032) % 1;
    }

    // Animate Fountain Water Jets
    const jArr = jetGeo.attributes.position.array;
    for (let i = 0; i < jetCount; i++) {
      const p = (jetPhase[i] + time * 0.58) % 1;
      const ang = (i / jetCount) * Math.PI * 2 * 6;
      const rad = 0.5 + p * 3.4;
      const y = 0.8 + Math.sin(p * Math.PI) * 3.1;
      jArr[i * 3] = Math.cos(ang) * rad;
      jArr[i * 3 + 1] = y;
      jArr[i * 3 + 2] = Math.sin(ang) * rad;
    }
    jetGeo.attributes.position.needsUpdate = true;

    // Animate Rotating Objects (Golden Pig Statue, Broadcast Spire Dish)
    for (const item of rotatingObjects) {
      item.obj.rotation.y = time * item.speed;
    }

    // Animate Pulsing Beacons & Alley Lights
    for (const item of pulsingMeshes) {
      const s = item.minS + (item.maxS - item.minS) * (0.5 + 0.5 * Math.sin(time * item.speed));
      if (item.xzOnly) item.mesh.scale.set(s, 1, s);
      else item.mesh.scale.setScalar(s);
      if (item.bobY !== undefined) {
        item.mesh.position.y = item.bobY + Math.sin(time * item.speed) * item.bobAmp;
      }
    }

    // Animate Protest Signs bobbing & waving
    for (const ps of bobbingProtestSigns) {
      ps.obj.position.y = Math.max(0, Math.sin(time * 4.2 + ps.phase)) * 0.32;
      ps.obj.rotation.z = Math.sin(time * 2.8 + ps.phase) * 0.09;
    }

    // Animate Leaping 3D Floppers in Flopper Pond!
    for (const fl of leapingFloppers) {
      const cyc = ((time + fl.phase) % fl.period) / fl.period;
      if (cyc < 0.42) {
        const u = cyc / 0.42; // 0..1 parabolic leap
        const arcY = Math.sin(u * Math.PI) * 2.6 - 0.25;
        const travel = (u - 0.5) * 3.8;
        fl.mesh.visible = true;
        fl.mesh.position.set(
          fl.cx + Math.cos(fl.dir) * travel,
          arcY,
          fl.cz + Math.sin(fl.dir) * travel
        );
        fl.mesh.rotation.y = -fl.dir;
        fl.mesh.rotation.z = Math.cos(u * Math.PI) * 0.85;
      } else {
        fl.mesh.visible = false;
      }
    }

    // Animate Sir Flopper swimming in the Underground Aquarium + Rising Bubbles!
    sirFlopper.position.x = Math.sin(time * 0.75) * 3.4;
    sirFlopper.position.y = UNDERGROUND_Y + 3.6 + Math.sin(time * 1.4) * 0.55;
    sirFlopper.position.z = -31.5 + Math.cos(time * 0.75) * 0.9;
    sirFlopper.rotation.y = Math.cos(time * 0.75) >= 0 ? 0 : Math.PI;
    sirFlopper.rotation.z = Math.sin(time * 5.0) * 0.08;

    const bArr = bubGeo.attributes.position.array;
    for (let i = 0; i < bubCount; i++) {
      bArr[i * 3 + 1] += safeDt * bubSeed[i] * 1.35;
      if (bArr[i * 3 + 1] > UNDERGROUND_Y + 5.7) {
        bArr[i * 3 + 1] = UNDERGROUND_Y + 1.4;
      }
    }
    bubGeo.attributes.position.needsUpdate = true;

    // Animate Dynamic Mission Waypoint
    if (waypointGroup.visible) {
      wpRing.rotation.z = time * 1.8;
      const pulse = 0.88 + 0.22 * Math.sin(time * 4.0);
      wpRing.scale.setScalar(pulse);
      wpDiamond.rotation.y = time * 2.4;
      wpDiamond.position.y = (waypointGroup.position.y < -5 ? 3.2 : 4.8) + Math.sin(time * 3.4) * 0.45;
    }

    // Animate Clue Markers
    for (const c of activeClueMarkers) {
      if (c.collected) continue;
      c.prop.rotation.y = time * 1.6 + c.phase;
      c.prop.position.y = c.hoverY + Math.sin(time * 2.8 + c.phase) * 0.16;
      const hs = 0.92 + 0.14 * Math.sin(time * 3.5 + c.phase);
      c.halo.scale.setScalar(hs);
    }

    // Animate Golden Flopper Collectibles (spinning & flopping!)
    for (const f of activeFlopperPickups) {
      if (f.collected) continue;
      f.fish.rotation.y = time * 2.4 + f.phase;
      f.fish.rotation.z = Math.sin(time * 8.5 + f.phase) * 0.24;
      f.fish.position.y = f.hoverY + Math.sin(time * 3.0 + f.phase) * 0.22;
      f.auraRing.rotation.y = -time * 1.8 + f.phase;
      f.auraRing.rotation.x = Math.sin(time * 1.4 + f.phase) * 0.35;
    }

    // Animate 3D Rain Streaks centered around player/focus!
    if (rainLines.visible) {
      const rcx = focus ? (focus.x ?? 0) : 0;
      const rcz = focus ? (focus.z ?? 0) : 0;
      const rArr = rainGeo.attributes.position.array;
      const fallSpeed = weatherMode === "noir" ? 26 : 38;
      const streakLen = weatherMode === "noir" ? 0.95 : 1.55;

      for (let i = 0; i < rainCount; i++) {
        let ry = rainOffsets[i * 3 + 1] - safeDt * fallSpeed;
        if (ry < 0) ry += rainHeight;
        rainOffsets[i * 3 + 1] = ry;

        const rx = rcx + rainOffsets[i * 3];
        const rz = rcz + rainOffsets[i * 3 + 2];
        const idx = i * 6;
        rArr[idx] = rx;
        rArr[idx + 1] = ry + streakLen;
        rArr[idx + 2] = rz;
        rArr[idx + 3] = rx - 0.14;
        rArr[idx + 4] = ry;
        rArr[idx + 5] = rz - 0.1;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
  }

  // Initialize default golden-afternoon lighting & sky
  applyAtmosphere();

  return {
    group,
    colliders,
    landmarks,
    streetLights,
    beacons,
    update,
    setTimeOfDay,
    setWeather,
    setLabUnlocked,
    setWaypoint,
    spawnClueMarkers,
    spawnFlopperPickups,
    setClueCollected,
    setFlopperCollected,
    getGroundY,
    getGroundHeight: getGroundY,
    resolveCircleCollisions,
  };
}
