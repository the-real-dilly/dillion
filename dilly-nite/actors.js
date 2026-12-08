// DILLY NITE — Stylized 3D models: characters, gliders, pickaxes, Brine Blimp, chests, Golden Jars, builds, loot & gun OBJ loader.
import * as THREE from "three";
import { OBJLoader } from "../vendor/jsm/loaders/OBJLoader.js";
import { MTLLoader } from "../vendor/jsm/loaders/MTLLoader.js";
import { WEAPONS, HEALS, SKINS, PICKAXES, GLIDERS, RARITIES, MATS, GRID, GRID_H } from "./data.js?v=20261208233859";
import { clamp, lerp } from "./util.js?v=20261208233859";

export const ASSETS = {
  guns: {},
  ready: false,
  _promise: null
};

// Stylized dual-tone Fresnel rim-light helper (cool cyan shadow rim + warm golden sunlit edge for crisp Fortnite pop)
function applyStylizedRim(mat, rimHex = 0x7dd3fc, strength = 0.36, power = 2.4) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  const rc = new THREE.Color(rimHex);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRimCol = { value: rc };
    sh.uniforms.uRimStr = { value: strength };
    sh.uniforms.uRimPow = { value: power };
    sh.fragmentShader =
      "uniform vec3 uRimCol; uniform float uRimStr; uniform float uRimPow;\n" +
      sh.fragmentShader.replace(
        "#include <dithering_fragment>",
        `vec3 _rn = normalize(vNormal);
         float _fnRim = pow(1.0 - max(dot(_rn, normalize(vViewPosition)), 0.0), uRimPow);
         vec3 _rimTint = mix(uRimCol, vec3(1.0, 0.88, 0.62), smoothstep(0.15, 0.85, _rn.y) * 0.45);
         gl_FragColor.rgb += _rimTint * (_fnRim * uRimStr);
         #include <dithering_fragment>`
      );
  };
  mat.customProgramCacheKey = () => "dn-rim2";
  return mat;
}

let _SHADOW_BLOB_TEX = null;
function makeShadowBlobTex() {
  if (_SHADOW_BLOB_TEX) return _SHADOW_BLOB_TEX;
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const x = c.getContext("2d");
  if (!x) return null;
  const g = x.createRadialGradient(32, 32, 4, 32, 32, 31);
  g.addColorStop(0, "rgba(8, 14, 24, 0.78)");
  g.addColorStop(0.55, "rgba(10, 18, 30, 0.42)");
  g.addColorStop(1, "rgba(10, 18, 30, 0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  _SHADOW_BLOB_TEX = new THREE.CanvasTexture(c);
  return _SHADOW_BLOB_TEX;
}

// Shared procedural textures & matching bump maps for wood / brick / metal build pieces
const BUILD_TEX = {};
const BUILD_BUMP = {};
function makeBuildTexture(matType) {
  if (BUILD_TEX[matType]) return BUILD_TEX[matType];
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  if (matType === "wood") {
    // Rich hand-painted Chapter 1 honey-cedar planks with bevels, grain, knots & nail studs
    ctx.fillStyle = "#b5763a";
    ctx.fillRect(0, 0, 256, 256);
    const planks = 6;
    const ph = 256 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const shade = (i % 2 === 0 ? 10 : -11) + ((i * 23) % 15 - 7);
      const r = 194 + shade, g = 132 + Math.round(shade * 0.72), b = 70 + Math.round(shade * 0.45);
      const gr = ctx.createLinearGradient(0, y, 0, y + ph);
      gr.addColorStop(0, `rgb(${Math.min(255, r + 18)}, ${Math.min(255, g + 14)}, ${Math.min(255, b + 8)})`);
      gr.addColorStop(0.18, `rgb(${r}, ${g}, ${b})`);
      gr.addColorStop(0.84, `rgb(${Math.max(0, r - 14)}, ${Math.max(0, g - 12)}, ${Math.max(0, b - 8)})`);
      gr.addColorStop(1, `rgb(${Math.max(0, r - 38)}, ${Math.max(0, g - 28)}, ${Math.max(0, b - 18)})`);
      ctx.fillStyle = gr;
      ctx.fillRect(0, y + 2, 256, ph - 3);
      // Stylized wavy grain strokes
      ctx.strokeStyle = "rgba(82, 42, 14, 0.22)";
      ctx.lineWidth = 1.6;
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        const gy = y + 7 + k * 7;
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(80, gy + ((i + k) % 2 ? 3 : -3), 175, gy + ((i + k) % 2 ? -3 : 3), 256, gy);
        ctx.stroke();
      }
      // Subtle wood knot
      const kx = 48 + ((i * 73) % 160);
      ctx.fillStyle = "rgba(74, 38, 14, 0.34)";
      ctx.beginPath();
      ctx.ellipse(kx, y + ph * 0.52, 10, 4.5, 0.1, 0, Math.PI * 2);
      ctx.fill();
      // Deep chamfered plank seam + top highlight
      ctx.fillStyle = "rgba(44, 21, 7, 0.82)";
      ctx.fillRect(0, y, 256, 3);
      ctx.fillStyle = "rgba(255, 224, 178, 0.24)";
      ctx.fillRect(0, y + 3, 256, 1.5);
      // Nail heads
      ctx.fillStyle = "#32261d";
      for (const nx of [14, 240]) {
        ctx.beginPath(); ctx.arc(nx, y + ph * 0.48, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.fillRect(nx - 1, y + ph * 0.48 - 2, 2, 1);
        ctx.fillStyle = "#32261d";
      }
    }
  } else if (matType === "brick") {
    // Stylized sculpted terracotta/clay masonry with recessed mortar & beveled stone highlights
    ctx.fillStyle = "#cfc3b4";
    ctx.fillRect(0, 0, 256, 256);
    const rows = 8;
    const cols = 4;
    const rh = 256 / rows;
    const cw = 256 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * cw + off;
        const by = r * rh;
        const v = ((r * 37 + col * 19) & 15) - 7;
        const warm = ((r + col) % 3 === 0) ? 14 : 0;
        const R = 178 + v * 2 + warm, G = 86 + v + Math.round(warm * 0.4), B = 64 + v;
        ctx.fillStyle = `rgb(${R}, ${G}, ${B})`;
        ctx.fillRect(bx + 3, by + 3, cw - 6, rh - 6);
        // Beveled top light & bottom shadow
        ctx.fillStyle = "rgba(255, 228, 200, 0.28)";
        ctx.fillRect(bx + 3, by + 3, cw - 6, 4);
        ctx.fillStyle = "rgba(55, 20, 14, 0.34)";
        ctx.fillRect(bx + 3, by + rh - 6, cw - 6, 3);
        ctx.fillRect(bx + cw - 5, by + 3, 2, rh - 6);
      }
    }
  } else {
    // Stylized blue-steel riveted fortification sheets with diagonal tread & metallic shine
    const baseG = ctx.createLinearGradient(0, 0, 256, 256);
    baseG.addColorStop(0, "#7f92a8");
    baseG.addColorStop(0.5, "#65778c");
    baseG.addColorStop(1, "#55667a");
    ctx.fillStyle = baseG;
    ctx.fillRect(0, 0, 256, 256);
    // Corrugated horizontal ribs
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = "rgba(226, 240, 255, 0.22)";
      ctx.fillRect(0, y + 2, 256, 5);
      ctx.fillStyle = "rgba(15, 23, 42, 0.34)";
      ctx.fillRect(0, y + 14, 256, 4);
    }
    // Diagonal seam cross
    ctx.strokeStyle = "rgba(30, 41, 59, 0.35)";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.stroke();
    // Heavy bolted frame border
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 246);
    ctx.strokeStyle = "rgba(203, 213, 225, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(11, 11, 234, 234);
    // Gleaming rivets
    for (let i = 22; i <= 234; i += 35) {
      for (const p of [[i, 16], [i, 240], [16, i], [240, i]]) {
        ctx.fillStyle = "#1e293b";
        ctx.beginPath(); ctx.arc(p[0] + 1, p[1] + 1, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#dbeafe";
        ctx.beginPath(); ctx.arc(p[0], p[1], 3.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.encoding = THREE.sRGBEncoding;
  BUILD_TEX[matType] = tex;
  return tex;
}

function makeBuildBumpTexture(matType) {
  if (BUILD_BUMP[matType]) return BUILD_BUMP[matType];
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  if (matType === "wood") {
    ctx.fillStyle = "#1a1a1a"; ctx.fillRect(0, 0, 256, 256);
    const planks = 6, ph = 256 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const gr = ctx.createLinearGradient(0, y, 0, y + ph);
      gr.addColorStop(0, "#141414"); gr.addColorStop(0.10, "#dcdcdc"); gr.addColorStop(0.88, "#c8c8c8"); gr.addColorStop(1, "#181818");
      ctx.fillStyle = gr; ctx.fillRect(0, y + 2, 256, ph - 3);
      ctx.strokeStyle = "rgba(0,0,0,0.22)"; ctx.lineWidth = 1.6;
      for (let k = 0; k < 5; k++) {
        ctx.beginPath(); const gy = y + 7 + k * 7; ctx.moveTo(0, gy);
        ctx.bezierCurveTo(80, gy + ((i + k) % 2 ? 3 : -3), 175, gy + ((i + k) % 2 ? -3 : 3), 256, gy); ctx.stroke();
      }
      ctx.fillStyle = "#ffffff";
      for (const nx of [14, 240]) { ctx.beginPath(); ctx.arc(nx, y + ph * 0.48, 3.2, 0, Math.PI * 2); ctx.fill(); }
    }
  } else if (matType === "brick") {
    ctx.fillStyle = "#1c1c1c"; ctx.fillRect(0, 0, 256, 256);
    const rows = 8, cols = 4, rh = 256 / rows, cw = 256 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * cw + off, by = r * rh, v = 212 + ((r * 29 + col * 17) & 27);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(bx + 3.5, by + 3.5, cw - 7, rh - 7);
      }
    }
  } else {
    ctx.fillStyle = "#888888"; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = "#d8d8d8"; ctx.fillRect(0, y + 2, 256, 7);
      ctx.fillStyle = "#484848"; ctx.fillRect(0, y + 14, 256, 5);
    }
    ctx.strokeStyle = "#303030"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.stroke();
    ctx.strokeStyle = "#cccccc"; ctx.lineWidth = 10; ctx.strokeRect(5, 5, 246, 246);
    ctx.fillStyle = "#ffffff";
    for (let i = 22; i <= 234; i += 35) for (const p of [[i, 16], [i, 240], [16, i], [240, i]]) { ctx.beginPath(); ctx.arc(p[0], p[1], 3.8, 0, Math.PI * 2); ctx.fill(); }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4; tex.encoding = THREE.LinearEncoding;
  BUILD_BUMP[matType] = tex;
  return tex;
}

const MAT_CACHE = {};
function getBuildMaterial(matType) {
  const key = MATS[matType] ? matType : "wood";
  if (MAT_CACHE[key]) return MAT_CACHE[key];
  const def = MATS[key];
  const map = makeBuildTexture(key);
  const bumpMap = makeBuildBumpTexture(key);
  const mat = new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : def.hex,
    map: map || null,
    bumpMap: bumpMap || null,
    bumpScale: key === "brick" ? 0.055 : key === "metal" ? 0.045 : 0.042,
    roughness: key === "metal" ? 0.30 : key === "brick" ? 0.84 : 0.76,
    metalness: key === "metal" ? 0.68 : 0.05
  });
  MAT_CACHE[key] = mat;
  return mat;
}

function getBuildTrimMaterial(matType) {
  const key = "trim_" + (MATS[matType] ? matType : "wood");
  if (MAT_CACHE[key]) return MAT_CACHE[key];
  const color = matType === "metal" ? 0x3b4a5e : matType === "brick" ? 0x853b2a : 0x7c4c22;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: matType === "metal" ? 0.36 : 0.8,
    metalness: matType === "metal" ? 0.62 : 0.05
  });
  MAT_CACHE[key] = mat;
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Gun OBJ + MTL Loader (graceful offline/headless fallback)
export async function loadGunModels() {
  if (ASSETS.ready) return ASSETS;
  if (ASSETS._promise) return ASSETS._promise;

  ASSETS._promise = (async () => {
    const weapons = Object.values(WEAPONS).filter((w) => !!w.model);
    await Promise.all(
      weapons.map(async (W) => {
        try {
          const mtlLoader = new MTLLoader().setPath("assets/guns/");
          const mtl = await mtlLoader.loadAsync(`${W.model}.mtl`);
          mtl.preload();
          const objLoader = new OBJLoader().setMaterials(mtl).setPath("assets/guns/");
          const obj = await objLoader.loadAsync(`${W.model}.obj`);
          obj.traverse((o) => {
            if (!o.isMesh) return;
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            const conv = ms.map((m) => {
              const nm = ((m && m.name) || "").toLowerCase();
              const c = m && m.color ? m.color.clone() : new THREE.Color(0x3a4048);
              c.multiplyScalar(nm.includes("wood") ? 2.15 : 1.75);
              return new THREE.MeshStandardMaterial({
                color: c,
                roughness: nm.includes("wood") ? 0.68 : 0.4,
                metalness: nm.includes("metal") || nm.includes("black") ? 0.52 : 0.18,
                name: (m && m.name) || ""
              });
            });
            o.material = Array.isArray(o.material) ? conv : conv[0];
            o.castShadow = true;
          });
          const box = new THREE.Box3().setFromObject(obj);
          ASSETS.guns[W.id] = {
            obj,
            box,
            len: Math.max(0.1, box.max.x - box.min.x)
          };
        } catch (_) {
          // Graceful fallback so offline/headless environments never reject
        }
      })
    );
    ASSETS.ready = true;
    return ASSETS;
  })();

  return ASSETS._promise;
}

// Procedural stylized RPG tube mesh (barrel along -Z, grip at origin)
export function makeRpgMesh() {
  const g = new THREE.Group();
  const olive = new THREE.MeshStandardMaterial({ color: 0x4d5d3b, roughness: 0.52, metalness: 0.35 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.42, metalness: 0.62 });
  const hazard = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.2 });
  const warheadMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.25 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.35, metalness: 0.3 });

  // Main launch tube along Z
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.96, 12).rotateX(Math.PI / 2), olive);
  tube.position.set(0, 0.08, -0.14);
  g.add(tube);

  // Rear flared exhaust bell (+Z)
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.105, 0.2, 12).rotateX(Math.PI / 2), darkMetal);
  bell.position.set(0, 0.08, 0.42);
  g.add(bell);

  // Yellow-gold warning band
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.08, 12).rotateX(Math.PI / 2), hazard);
  band.position.set(0, 0.08, -0.42);
  g.add(band);

  // Front muzzle collar (-Z)
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.07, 12).rotateX(Math.PI / 2), darkMetal);
  collar.position.set(0, 0.08, -0.62);
  g.add(collar);

  // Protruding stylized cartoon rocket warhead!
  const warheadBody = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.16, 12).rotateX(Math.PI / 2), warheadMat);
  warheadBody.position.set(0, 0.08, -0.72);
  g.add(warheadBody);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 12).rotateX(-Math.PI / 2), tipMat);
  nose.position.set(0, 0.08, -0.89);
  g.add(nose);

  // Grip & front support handle
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.06), darkMetal);
  grip.position.set(0, -0.02, 0.02);
  grip.rotation.x = 0.22;
  g.add(grip);

  const foreGrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.045), darkMetal);
  foreGrip.position.set(0, -0.01, -0.32);
  g.add(foreGrip);

  // Top flip sight
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.06), darkMetal);
  sight.position.set(0.05, 0.16, -0.45);
  g.add(sight);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.muzzle = 0.96;
  g.userData.wid = "rpg";
  return g;
}

// Procedural fallback gun (barrel along -Z, grip at origin) used if OBJ hasn't loaded yet
function makeFallbackGun(wid) {
  const W = WEAPONS[wid] || WEAPONS.ar;
  const g = new THREE.Group();
  const bodyColor = wid === "bolt" ? 0x334155 : wid === "pump" ? 0x475569 : wid === "pistol" ? 0x1e293b : 0x3f4752;
  const accentColor = wid === "pump" || wid === "tac" ? 0x92400e : wid === "smg" ? 0x38bdf8 : 0x1e293b;
  const bodyM = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.42, metalness: 0.55 });
  const accM = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.62, metalness: 0.25 });

  const isPistol = W.cls === "Pistol";
  const isSniper = W.cls === "Sniper";
  const isShotgun = W.cls === "Shotgun";
  const len = isPistol ? 0.34 : isSniper ? 0.96 : isShotgun ? 0.78 : 0.68;

  const rec = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, len * 0.55), bodyM);
  rec.position.set(0, 0.06, -len * 0.22);
  g.add(rec);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, len * 0.52, 8).rotateX(Math.PI / 2), bodyM);
  barrel.position.set(0, 0.075, -len * 0.62);
  g.add(barrel);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.05), accM);
  grip.position.set(0, -0.02, 0.0);
  grip.rotation.x = 0.25;
  g.add(grip);

  if (!isPistol) {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.09, 0.22), accM);
    stock.position.set(0, 0.04, 0.14);
    g.add(stock);
  }
  if (W.cls === "AR" || W.cls === "SMG") {
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.15, 0.055), bodyM);
    mag.position.set(0, -0.04, -0.18);
    mag.rotation.x = -0.18;
    g.add(mag);
  }
  if (isSniper) {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.26, 10).rotateX(Math.PI / 2), bodyM);
    scope.position.set(0, 0.135, -0.18);
    g.add(scope);
  }

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.muzzle = len * 0.88;
  g.userData.wid = wid;
  g.userData.isFallback = true;
  return g;
}

// Create held weapon mesh (local -Z forward, grip at origin)
function makeHeldWeaponMesh(wid, scale = 1) {
  if (wid === "rpg") {
    const r = makeRpgMesh();
    r.scale.setScalar(scale);
    return r;
  }
  const W = WEAPONS[wid];
  const G = ASSETS.guns[wid];
  if (!W || !G) return makeFallbackGun(wid);

  const holder = new THREE.Group();
  const inner = G.obj.clone();
  // Quaternius gun pack barrels point along -X; rotating -PI/2 around Y points them along -Z (character forward)
  inner.rotation.y = -Math.PI / 2;
  const s = (W.scale || 0.17) * scale;
  inner.scale.setScalar(s);

  const gripFrac = W.cls === "Pistol" ? 0.22 : 0.32;
  const gripX = G.box.max.x - G.len * gripFrac;
  // Rotating (x, y, 0) by -PI/2 around Y maps x -> +z, so offset z = -gripX * s aligns grip to z=0
  inner.position.set(0, -0.02 * scale, -gripX * s);
  holder.add(inner);

  holder.userData.muzzle = Math.max(0.28, (gripX - G.box.min.x) * s);
  holder.userData.wid = wid;
  return holder;
}

// ---------------------------------------------------------------------------------------------
// Pickaxe meshes (origin at hand grip, blade at top +Y pointing forward -Z)
export function makePickaxeMesh(pickaxeId) {
  const def = PICKAXES.find((p) => p.id === pickaxeId) || PICKAXES[0];
  const g = new THREE.Group();
  const shaftMat = new THREE.MeshStandardMaterial({ color: def.shaft, roughness: 0.55, metalness: 0.35 });
  const headMat = new THREE.MeshStandardMaterial({ color: def.head, roughness: 0.35, metalness: 0.55 });
  const accMat = new THREE.MeshStandardMaterial({ color: def.accent, roughness: 0.32, metalness: 0.35, emissive: def.accent, emissiveIntensity: 0.22 });

  // Shaft extending from below hand up to head
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.05, 8), shaftMat);
  shaft.position.set(0, 0.34, 0);
  g.add(shaft);

  // Grip wrap
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.22, 8), accMat);
  wrap.position.set(0, 0.04, 0);
  g.add(wrap);

  if (def.id === "pickle_axe") {
    // Brine Smasher: stylized giant ridged glowing pickle warhammer!
    const pickle = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 6, 12).rotateX(Math.PI / 2), headMat);
    pickle.position.set(0, 0.86, 0);
    g.add(pickle);
    for (const [bx, by, bz] of [[0.09, 0.9, -0.1], [-0.09, 0.84, 0.08], [0.07, 0.78, 0.14], [-0.08, 0.92, -0.14], [0, 0.96, 0]]) {
      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), headMat);
      bump.position.set(bx, by, bz);
      g.add(bump);
    }
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 6, 14), accMat);
    strap.position.set(0, 0.86, 0);
    g.add(strap);
  } else if (def.id === "rainbow") {
    // Prism Mallet: chunky barrel mallet head with rainbow bands
    const mhead = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.34, 12).rotateZ(Math.PI / 2), headMat);
    mhead.position.set(0, 0.86, 0);
    g.add(mhead);
    const bandColors = [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    for (let i = 0; i < bandColors.length; i++) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.108, 0.108, 0.04, 12).rotateZ(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: bandColors[i], roughness: 0.45 })
      );
      band.position.set(-0.14 + i * 0.07, 0.86, 0);
      g.add(band);
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), accMat);
    cap.position.set(0, 0.95, 0);
    g.add(cap);
  } else if (def.id === "reaper") {
    // Harvest Hook: sweeping curved silver blade
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.1), accMat);
    collar.position.set(0, 0.86, 0);
    g.add(collar);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.11, 0.36), headMat);
    blade1.position.set(0, 0.86, -0.18);
    blade1.rotation.x = 0.16;
    g.add(blade1);
    const blade2 = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.32, 4).rotateX(-Math.PI * 0.62), headMat);
    blade2.scale.set(0.35, 1, 1);
    blade2.position.set(0, 0.78, -0.44);
    g.add(blade2);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 4).rotateX(Math.PI / 2), accMat);
    spike.position.set(0, 0.87, 0.12);
    g.add(spike);
  } else {
    // Standard Issue pickaxe
    const hub = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.12), accMat);
    hub.position.set(0, 0.85, 0);
    g.add(hub);
    const frontPick = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.32), headMat);
    frontPick.position.set(0, 0.83, -0.18);
    frontPick.rotation.x = 0.22;
    g.add(frontPick);
    const frontTip = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.14, 4).rotateX(-Math.PI * 0.42), headMat);
    frontTip.position.set(0, 0.78, -0.37);
    g.add(frontTip);
    const backAxe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.13, 0.2), headMat);
    backAxe.position.set(0, 0.85, 0.15);
    backAxe.rotation.x = -0.15;
    g.add(backAxe);
  }

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------------------------------------
// Glider meshes (origin at hand handlebar grip, canopy overhead +Y, facing -Z)
export function makeGliderMesh(gliderId) {
  const def = GLIDERS.find((gl) => gl.id === gliderId) || GLIDERS[0];
  const g = new THREE.Group();
  const canopyMat = new THREE.MeshStandardMaterial({
    color: def.canopy,
    roughness: def.style === "umbrella" ? 0.25 : 0.55,
    metalness: def.style === "umbrella" ? 0.62 : 0.12,
    side: THREE.DoubleSide
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: def.trim,
    roughness: 0.38,
    metalness: 0.35,
    emissive: def.trim,
    emissiveIntensity: 0.15
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: def.frame, roughness: 0.45, metalness: 0.65 });

  if (def.style === "umbrella") {
    // Champion Parasol: metallic octagonal canopy + chrome shaft & curved handle
    const dome = new THREE.Mesh(new THREE.ConeGeometry(1.38, 0.52, 8, 1, true), canopyMat);
    dome.position.set(0, 0.92, 0);
    g.add(dome);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.035, 6, 8).rotateX(Math.PI / 2), trimMat);
    rim.rotation.y = Math.PI / 8;
    rim.position.set(0, 0.67, 0);
    g.add(rim);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 8), frameMat);
    spire.position.set(0, 1.28, 0);
    g.add(spire);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 8), frameMat);
    pole.position.set(0, 0.52, 0);
    g.add(pole);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.05), trimMat);
    handle.position.set(0, 0, 0);
    g.add(handle);
  } else if (def.id === "bus_glider") {
    // Paper Blimp: folded paper pickle-blimp with paper wings & a mini balloon!
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), canopyMat);
    hull.scale.set(0.8, 0.62, 1.5);
    hull.position.set(0, 0.72, 0);
    g.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.11, 1.48), trimMat);
    stripe.position.set(0, 0.68, 0);
    g.add(stripe);
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 0.95), canopyMat);
      wing.position.set(sx * 0.95, 0.82, 0.08);
      wing.rotation.z = sx * -0.14;
      wing.rotation.y = sx * 0.2;
      g.add(wing);
      const wingTip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.85), trimMat);
      wingTip.position.set(sx * 1.56, 0.73, 0.18);
      wingTip.rotation.z = sx * -0.14;
      g.add(wingTip);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 6), frameMat);
      strut.position.set(sx * 0.24, 0.34, 0);
      g.add(strut);
    }
    const miniBalloon = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), trimMat);
    miniBalloon.position.set(0, 1.42, 0);
    g.add(miniBalloon);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.72, 8).rotateZ(Math.PI / 2), frameMat);
    bar.position.set(0, 0, 0);
    g.add(bar);
  } else {
    // Classic swept-wing glider
    const center = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 1.25), frameMat);
    center.position.set(0, 0.72, 0);
    g.add(center);

    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.07, 1.05), canopyMat);
      wing.position.set(sx * 0.92, 0.76, 0.12);
      wing.rotation.y = sx * 0.26;
      wing.rotation.z = sx * -0.12;
      g.add(wing);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.082, 0.18), trimMat);
      stripe.position.set(sx * 0.92, 0.76, -0.18);
      stripe.rotation.y = sx * 0.26;
      stripe.rotation.z = sx * -0.12;
      g.add(stripe);

      // Diagonal hang-bar struts down to hands
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 6), frameMat);
      strut.position.set(sx * 0.32, 0.36, 0);
      strut.rotation.z = sx * 0.16;
      g.add(strut);
    }

    // Rear tail stabilizer
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.38), trimMat);
    tail.position.set(0, 0.8, 0.76);
    g.add(tail);

    // Handlebar grip
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.78, 8).rotateZ(Math.PI / 2), frameMat);
    bar.position.set(0, 0, 0);
    g.add(bar);
  }

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------------------------------------
// Blueprint + Pencil prop for Build Mode
function makeBlueprintProp() {
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.012, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.35 })
  );
  sheet.position.set(-0.08, 0.04, -0.18);
  sheet.rotation.x = 0.38;
  g.add(sheet);

  const grid = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.015, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd, wireframe: true })
  );
  grid.position.copy(sheet.position);
  grid.rotation.copy(sheet.rotation);
  g.add(grid);

  const pencil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 })
  );
  pencil.position.set(0.08, 0.09, -0.16);
  pencil.rotation.set(0.45, -0.3, 0);
  g.add(pencil);
  return g;
}

// Stylized held consumable mesh (potion / bandage / medkit / chug)
function makeHealProp(healId) {
  const H = HEALS[healId] || HEALS.mini;
  const g = new THREE.Group();
  const col = new THREE.Color(H.color || "#38bdf8");
  const mainMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.28, roughness: 0.25, metalness: 0.1 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });

  if (healId === "chug") {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.34, 12), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.35, roughness: 0.22 }));
    g.add(barrel);
    for (const y of [-0.11, 0.11]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 6, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.3 }));
      hoop.position.y = y;
      g.add(hoop);
    }
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 8), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.3 }));
    lid.position.y = 0.19;
    g.add(lid);
  } else if (healId === "medkit") {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.13), whiteMat);
    g.add(box);
    const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.142), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 }));
    const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.142), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 }));
    g.add(bar1, bar2);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 10, Math.PI), redMat);
    handle.position.y = 0.12;
    g.add(handle);
  } else if (healId === "bandage") {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 12).rotateZ(Math.PI / 2), whiteMat);
    g.add(roll);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.04, 12).rotateZ(Math.PI / 2), redMat);
    g.add(stripe);
  } else if (healId === "slurp") {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.22, 10), mainMat);
    g.add(jar);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 10), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 }));
    lid.position.y = 0.13;
    g.add(lid);
  } else if (healId === "bigpot") {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), mainMat);
    g.add(bulb);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.1, 10), mainMat);
    neck.position.y = 0.14;
    g.add(neck);
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.05, 8), capMat);
    cork.position.y = 0.2;
    g.add(cork);
  } else {
    // Mini shield potion
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), mainMat);
    g.add(bulb);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.045, 0.08, 8), mainMat);
    neck.position.y = 0.1;
    g.add(neck);
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.045, 8), capMat);
    cork.position.y = 0.15;
    g.add(cork);
  }
  return g;
}

// ---------------------------------------------------------------------------------------------
// Stylized CharacterRig
export class CharacterRig {
  constructor(skinId = "classic", pickaxeId = "default", gliderId = "og_glider") {
    this.root = new THREE.Group();
    this.root.rotation.order = "YXZ";
    this.group = this.root; // alias

    this.skinId = null;
    this.pickaxeId = null;
    this.gliderId = null;

    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.set(0, 0.88, 0);
    this.root.add(this.bodyPivot);

    // Build articulated skeleton hierarchy
    this.torsoGroup = new THREE.Group();
    this.bodyPivot.add(this.torsoGroup);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.56, 0);
    this.torsoGroup.add(this.headGroup);

    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.29, 0.45, 0);
    this.torsoGroup.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.29, 0.45, 0);
    this.torsoGroup.add(this.rightArm);

    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.12, 0, 0);
    this.bodyPivot.add(this.leftLeg);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.12, 0, 0);
    this.bodyPivot.add(this.rightLeg);

    // Mounts for cosmetics & active item
    this.torsoVisual = new THREE.Group();
    this.torsoGroup.add(this.torsoVisual);
    this.headVisual = new THREE.Group();
    this.headGroup.add(this.headVisual);
    this.leftArmVisual = new THREE.Group();
    this.leftArm.add(this.leftArmVisual);
    this.rightArmVisual = new THREE.Group();
    this.rightArm.add(this.rightArmVisual);
    this.leftLegVisual = new THREE.Group();
    this.leftLeg.add(this.leftLegVisual);
    this.rightLegVisual = new THREE.Group();
    this.rightLeg.add(this.rightLegVisual);

    // Right-hand active item socket
    this.handMount = new THREE.Group();
    this.handMount.position.set(0, -0.52, -0.05);
    this.rightArm.add(this.handMount);

    // Overhead glider socket
    this.gliderMount = new THREE.Group();
    this.gliderMount.position.set(0, 2.04, 0);
    this.gliderMount.visible = false;
    this.root.add(this.gliderMount);

    // Soft radial ground contact shadow disc (grounds characters on concrete, grass & glowing lobby pad!)
    const sbTex = makeShadowBlobTex();
    this.shadowBlob = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: sbTex,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4
      })
    );
    this.shadowBlob.position.set(0, 0.068, 0);
    this.shadowBlob.renderOrder = 4;
    this.shadowBlob.castShadow = false;
    this.shadowBlob.receiveShadow = false;
    this.root.add(this.shadowBlob);

    // Cached held props
    this.pickaxeMesh = null;
    this.gliderMesh = null;
    this.blueprintMesh = makeBlueprintProp();
    this.blueprintMesh.visible = false;
    this.handMount.add(this.blueprintMesh);

    this.activeItemKey = null;
    this.activeItemMesh = null;
    this.activeItemWasFallback = false;

    // Animation state
    this._runPhase = 0;
    this._ads = 0;
    this._crouch = 0;
    this._tiltX = 0;
    this._emoteTime = 0;
    this._lastEmote = null;
    this._swingAmt = 0;

    this.setCosmetics(skinId, pickaxeId, gliderId);
  }

  _clearGroup(grp) {
    while (grp.children.length > 0) {
      grp.remove(grp.children[0]);
    }
  }

  setCosmetics(skinId = "classic", pickaxeId = "default", gliderId = "og_glider") {
    const skinDef = SKINS.find((s) => s.id === skinId) || SKINS[0];
    const pkDef = PICKAXES.find((p) => p.id === pickaxeId) || PICKAXES[0];
    const glDef = GLIDERS.find((g) => g.id === gliderId) || GLIDERS[0];

    if (this.skinId !== skinDef.id) {
      this.skinId = skinDef.id;
      this._buildSkinMeshes(skinDef);
    }

    if (this.pickaxeId !== pkDef.id || !this.pickaxeMesh) {
      this.pickaxeId = pkDef.id;
      if (this.pickaxeMesh) this.handMount.remove(this.pickaxeMesh);
      this.pickaxeMesh = makePickaxeMesh(pkDef.id);
      // Angle pickaxe naturally in right hand
      this.pickaxeMesh.rotation.set(-0.35, 0, 0);
      this.handMount.add(this.pickaxeMesh);
      if (this.activeItemKey && this.activeItemKey !== "pickaxe") {
        this.pickaxeMesh.visible = false;
      }
    }

    if (this.gliderId !== glDef.id || !this.gliderMesh) {
      this.gliderId = glDef.id;
      this._clearGroup(this.gliderMount);
      this.gliderMesh = makeGliderMesh(glDef.id);
      this.gliderMount.add(this.gliderMesh);
    }
  }

  _buildSkinMeshes(s) {
    this._clearGroup(this.torsoVisual);
    this._clearGroup(this.headVisual);
    this._clearGroup(this.leftArmVisual);
    this._clearGroup(this.rightArmVisual);
    this._clearGroup(this.leftLegVisual);
    this._clearGroup(this.rightLegVisual);

    const rim = (m, str = 0.36) => applyStylizedRim(m, 0x8ad8ff, str, 2.35);
    const priMat = rim(new THREE.MeshStandardMaterial({ color: s.primary, roughness: 0.54, metalness: 0.1 }));
    const secMat = rim(new THREE.MeshStandardMaterial({ color: s.secondary, roughness: 0.42, metalness: 0.24 }));
    const skinMat = rim(new THREE.MeshStandardMaterial({ color: s.skin, roughness: 0.58, metalness: 0.03 }), 0.28);
    const hairMat = rim(new THREE.MeshStandardMaterial({ color: s.hair, roughness: 0.62, metalness: 0.05 }), 0.26);
    const hairHiMat = rim(new THREE.MeshStandardMaterial({ color: new THREE.Color(s.hair).multiplyScalar(1.24), roughness: 0.54 }), 0.28);
    const blingMat = rim(new THREE.MeshStandardMaterial({ color: s.bling, roughness: 0.42, metalness: 0.28 }));
    const bootMat = rim(new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.58, metalness: 0.18 }), 0.28);
    const soleMat = rim(new THREE.MeshStandardMaterial({ color: 0x11161e, roughness: 0.8 }), 0.15);
    const leatherMat = rim(new THREE.MeshStandardMaterial({ color: 0x4b3624, roughness: 0.7, metalness: 0.08 }), 0.22);
    const metalMat = rim(new THREE.MeshStandardMaterial({ color: 0xa6b5c8, roughness: 0.26, metalness: 0.76 }), 0.38);
    const gloveMat = rim(new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.56 }), 0.24);
    const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xfafcff });
    const eyeIris = new THREE.MeshBasicMaterial({ color: s.id === "pickle_trooper" ? 0x15803d : 0x2563eb });
    const eyePupil = new THREE.MeshBasicMaterial({ color: 0x090e1c });
    const lashMat = new THREE.MeshBasicMaterial({ color: 0x1e1410 });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0x5c2d20 });

    // --- Sculpted Athletic V-Taper Torso ---
    const upperTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.19, 0.34, 14), priMat);
    upperTorso.scale.set(1.06, 1, 0.64);
    upperTorso.position.set(0, 0.35, 0);
    this.torsoVisual.add(upperTorso);

    const lowerTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.22, 14), priMat);
    lowerTorso.scale.set(1.02, 1, 0.64);
    lowerTorso.position.set(0, 0.12, 0);
    this.torsoVisual.add(lowerTorso);

    // Sculpted shoulders & collar
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.032, 8, 16).rotateX(Math.PI / 2), secMat);
    collar.position.set(0, 0.51, 0);
    this.torsoVisual.add(collar);

    // Contoured tactical vest / chest rig with dual shoulder harness straps & buckled ammo pouches
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.256, 0.205, 0.29, 14), secMat);
    vest.scale.set(1.06, 1, 0.69);
    vest.position.set(0, 0.34, 0);
    this.torsoVisual.add(vest);

    // Dual vertical shoulder harness straps + metallic chest clips
    for (const sx of [-0.125, 0.125]) {
      const hStrap = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.34, 0.33), bootMat);
      hStrap.position.set(sx, 0.36, 0);
      hStrap.rotation.z = sx * -0.45;
      this.torsoVisual.add(hStrap);
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.036, 0.025), metalMat);
      clasp.position.set(sx * 0.94, 0.42, -0.17);
      this.torsoVisual.add(clasp);
    }

    // Diagonal tactical bandolier & 3 contoured chest pouches with metallic snaps (-Z front)
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.43, 0.32), leatherMat);
    strap.position.set(0, 0.3, 0);
    strap.rotation.z = -0.52;
    this.torsoVisual.add(strap);
    for (const sx of [-0.11, 0, 0.11]) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.105, 0.064), leatherMat);
      pouch.position.set(sx, 0.225, -0.175);
      this.torsoVisual.add(pouch);
      const flapP = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.036, 0.07), bootMat);
      flapP.position.set(sx, 0.264, -0.178);
      this.torsoVisual.add(flapP);
      const snap = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.015), metalMat);
      snap.position.set(sx, 0.244, -0.212);
      this.torsoVisual.add(snap);
    }

    // Utility belt + metallic buckle + hip canteen
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.088, 14), bootMat);
    belt.scale.set(1.05, 1, 0.69);
    belt.position.set(0, 0.04, 0);
    this.torsoVisual.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.078, 0.048), metalMat);
    buckle.position.set(0, 0.04, -0.156);
    this.torsoVisual.add(buckle);
    const hipBag = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.115, 0.105), leatherMat);
    hipBag.position.set(0.225, 0.03, 0.02);
    this.torsoVisual.add(hipBag);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.12, 10), skinMat);
    neck.position.set(0, 0.54, 0);
    this.torsoVisual.add(neck);

    // --- Detailed Back-Bling (+Z back) ---
    if (s.id === "black_knight") {
      // Sculpted medieval heater shield with gold rim & glowing emblem
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.14, 0.46, 6), bootMat);
      shield.scale.set(1, 1, 0.24);
      shield.position.set(0, 0.3, 0.19);
      this.torsoVisual.add(shield);
      const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.1, 0.34, 6), blingMat);
      crest.scale.set(1, 1, 0.3);
      crest.position.set(0, 0.3, 0.205);
      this.torsoVisual.add(crest);
      const boss = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), metalMat);
      boss.position.set(0, 0.31, 0.24);
      this.torsoVisual.add(boss);
    } else if (s.id === "omega") {
      // Sleek cyber thruster core pack
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.13), bootMat);
      pack.position.set(0, 0.31, 0.19);
      this.torsoVisual.add(pack);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.09, 0),
        new THREE.MeshStandardMaterial({ color: s.bling, emissive: s.bling, emissiveIntensity: 1.15, roughness: 0.18 })
      );
      core.position.set(0, 0.32, 0.27);
      this.torsoVisual.add(core);
      for (const sx of [-0.14, 0.14]) {
        const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.14), secMat);
        winglet.position.set(sx, 0.34, 0.21);
        winglet.rotation.z = sx * -0.9;
        this.torsoVisual.add(winglet);
      }
    } else {
      // Contoured tactical field rucksack with rolled sleeping bag & radio antenna
      const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.16, 6, 12), blingMat);
      pack.scale.set(1.08, 1, 0.65);
      pack.position.set(0, 0.31, 0.2);
      this.torsoVisual.add(pack);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, 0.08), secMat);
      pocket.position.set(0, 0.23, 0.27);
      this.torsoVisual.add(pocket);
      const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 10), secMat);
      flap.scale.set(1.06, 1, 0.68);
      flap.position.set(0, 0.43, 0.2);
      this.torsoVisual.add(flap);
      const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.32, 10).rotateZ(Math.PI / 2), leatherMat);
      bedroll.position.set(0, 0.11, 0.23);
      this.torsoVisual.add(bedroll);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.34, 6), metalMat);
      ant.position.set(0.12, 0.56, 0.21);
      ant.rotation.z = -0.14;
      this.torsoVisual.add(ant);
    }

    // --- Sculpted Stylized Head (-Z face) ---
    const isPickle = s.id === "pickle_trooper";
    if (isPickle) {
      // Iconic sculpted Pickle Hero head (bumpy rounded pickle with expressive eyes, grin & tactical helmet + goggles!)
      const pHead = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.16, 8, 16), skinMat);
      pHead.position.set(0, 0.21, 0);
      this.headVisual.add(pHead);
      const bumpMat = rim(new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.58 }));
      for (const [bx, by, bz] of [[-0.12, 0.14, -0.05], [0.12, 0.18, -0.04], [-0.11, 0.26, 0.06], [0.11, 0.11, 0.07], [0, 0.24, 0.13]]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), bumpMat);
        b.position.set(bx, by, bz);
        this.headVisual.add(b);
      }
      // Expressive eyes + grin
      for (const sx of [-0.055, 0.055]) {
        const ew = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), eyeWhite);
        ew.scale.set(0.95, 1.15, 0.55);
        ew.position.set(sx, 0.22, -0.128);
        this.headVisual.add(ew);
        const ep = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), eyePupil);
        ep.position.set(sx, 0.22, -0.145);
        this.headVisual.add(ep);
        const gl = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 6), glintMat);
        gl.position.set(sx - 0.008, 0.232, -0.156);
        this.headVisual.add(gl);
        const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.045, 4, 8).rotateZ(Math.PI / 2), hairMat);
        brow.position.set(sx, 0.27, -0.135);
        brow.rotation.z = sx > 0 ? 0.14 : -0.14;
        this.headVisual.add(brow);
      }
      const grin = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.014, 6, 12, Math.PI), eyeWhite);
      grin.rotation.z = Math.PI;
      grin.position.set(0, 0.145, -0.132);
      this.headVisual.add(grin);
      // Tactical military helmet + pushed-up goggles
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.168, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54), secMat);
      helm.position.set(0, 0.26, 0.005);
      this.headVisual.add(helm);
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 6, 18).rotateX(Math.PI / 2), bootMat);
      brim.position.set(0, 0.275, 0.005);
      this.headVisual.add(brim);
      const lensMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.75, roughness: 0.15, emissive: 0x0284c7, emissiveIntensity: 0.25 });
      for (const sx of [-0.056, 0.056]) {
        const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.036, 12).rotateX(Math.PI / 2), bootMat);
        frame.position.set(sx, 0.33, -0.14);
        frame.rotation.x = -0.35;
        this.headVisual.add(frame);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 12).rotateX(Math.PI / 2), lensMat);
        lens.position.copy(frame.position);
        lens.rotation.copy(frame.rotation);
        this.headVisual.add(lens);
      }
    } else {
      // Smooth sculpted stylized humanoid head (rounded cranium + heroic sculpted jaw + rounded chin + ears + nose)
      const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.152, 18, 14), skinMat);
      cranium.scale.set(0.96, 1.06, 0.98);
      cranium.position.set(0, 0.192, 0);
      this.headVisual.add(cranium);
      const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.096, 0.115, 14), skinMat);
      jaw.scale.set(0.98, 1, 0.95);
      jaw.position.set(0, 0.105, -0.012);
      this.headVisual.add(jaw);
      const chin = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 8), skinMat);
      chin.scale.set(0.98, 0.62, 0.94);
      chin.position.set(0, 0.052, -0.018);
      this.headVisual.add(chin);

      if (s.helmet !== "knight" && s.helmet !== "visor" && s.helmet !== "kitsune" && s.helmet !== "mask") {
        // Ears, sculpted nose, sleek confident stylized eyes, angled brows, warm hero smirk
        for (const sx of [-0.144, 0.144]) {
          const ear = new THREE.Mesh(new THREE.SphereGeometry(0.030, 8, 6), skinMat);
          ear.scale.set(0.55, 1.15, 0.8);
          ear.position.set(sx, 0.172, 0.01);
          this.headVisual.add(ear);
        }
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.020, 0.048, 8).rotateX(-Math.PI * 0.42), skinMat);
        nose.position.set(0, 0.156, -0.146);
        this.headVisual.add(nose);
        for (const sx of [-0.049, 0.049]) {
          const ew = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 8), eyeWhite);
          ew.scale.set(1.18, 0.72, 0.38);
          ew.position.set(sx, 0.192, -0.138);
          this.headVisual.add(ew);
          const lash = new THREE.Mesh(new THREE.CapsuleGeometry(0.0042, 0.036, 3, 6).rotateZ(Math.PI / 2), lashMat);
          lash.position.set(sx, 0.207, -0.145);
          lash.rotation.z = sx > 0 ? 0.08 : -0.08;
          this.headVisual.add(lash);
          const ei = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 10, 8), eyeIris);
          ei.scale.set(1, 0.92, 0.44);
          ei.position.set(sx, 0.191, -0.145);
          this.headVisual.add(ei);
          const ep = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), eyePupil);
          ep.position.set(sx, 0.191, -0.150);
          this.headVisual.add(ep);
          const gl1 = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 6, 6), glintMat);
          gl1.position.set(sx - 0.005, 0.197, -0.153);
          this.headVisual.add(gl1);
          // Confident sculpted eyebrows seated low over the eyes
          const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0088, 0.042, 4, 8).rotateZ(Math.PI / 2), hairMat);
          brow.position.set(sx, 0.223, -0.140);
          brow.rotation.z = sx > 0 ? 0.14 : -0.14;
          this.headVisual.add(brow);
        }
        // Crisp warm curved hero smirk clearly seated on the jaw surface
        const smile = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.0058, 6, 12, Math.PI * 0.68), mouthMat);
        smile.position.set(0.004, 0.126, -0.127);
        smile.rotation.set(0.18, 0, Math.PI * 1.18);
        this.headVisual.add(smile);
      }

      // Skin-specific sculpted Helmet / Hair / Mask
      if (s.helmet === "mask") {
        // Sky Courier: sculpted balaclava + aviator goggles + flight headset
        const bala = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 14), secMat);
        bala.scale.set(0.96, 1.09, 1.0);
        bala.position.set(0, 0.185, 0);
        this.headVisual.add(bala);
        const maskJaw = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.13, 12), secMat);
        maskJaw.position.set(0, 0.09, -0.005);
        this.headVisual.add(maskJaw);
        const gogStrap = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.024, 6, 18).rotateX(Math.PI / 2), bootMat);
        gogStrap.position.set(0, 0.205, 0);
        this.headVisual.add(gogStrap);
        const lensMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.8, roughness: 0.12, emissive: 0x0ea5e9, emissiveIntensity: 0.25 });
        for (const sx of [-0.056, 0.056]) {
          const rimG = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.045, 14).rotateX(Math.PI / 2), bootMat);
          rimG.position.set(sx, 0.205, -0.145);
          this.headVisual.add(rimG);
          const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.05, 14).rotateX(Math.PI / 2), lensMat);
          lens.position.set(sx, 0.205, -0.148);
          this.headVisual.add(lens);
        }
        for (const sx of [-0.165, 0.165]) {
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12).rotateZ(Math.PI / 2), bootMat);
          cup.position.set(sx, 0.18, 0);
          this.headVisual.add(cup);
        }
      } else if (s.helmet === "kitsune") {
        // Neon Runner: sculpted hood + faceted white fox mask with glowing neon eyes & tall ears
        const hood = new THREE.Mesh(new THREE.SphereGeometry(0.172, 16, 12), priMat);
        hood.scale.set(1.02, 1.08, 1.05);
        hood.position.set(0, 0.19, 0.015);
        this.headVisual.add(hood);
        const maskWhite = rim(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.1 }));
        const mask = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), maskWhite);
        mask.scale.set(0.96, 1.04, 0.55);
        mask.position.set(0, 0.18, -0.11);
        this.headVisual.add(mask);
        const snout = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.15, 5).rotateX(-Math.PI / 2), maskWhite);
        snout.position.set(0, 0.13, -0.19);
        this.headVisual.add(snout);
        const glowEye = new THREE.MeshBasicMaterial({ color: s.secondary });
        for (const sx of [-0.058, 0.058]) {
          const slit = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.022, 0.02), glowEye);
          slit.position.set(sx, 0.205, -0.175);
          slit.rotation.z = sx > 0 ? 0.24 : -0.24;
          this.headVisual.add(slit);
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 5), maskWhite);
          ear.position.set(sx * 1.55, 0.37, -0.05);
          ear.rotation.z = sx > 0 ? -0.2 : 0.2;
          this.headVisual.add(ear);
          const earIn = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.11, 4), glowEye);
          earIn.position.set(sx * 1.55, 0.355, -0.075);
          earIn.rotation.z = sx > 0 ? -0.2 : 0.2;
          this.headVisual.add(earIn);
        }
      } else if (s.helmet === "knight") {
        // Brine Knight: contoured steel great-helm with glowing green visor slit & crest
        const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.155, 0.32, 12), priMat);
        helm.position.set(0, 0.19, 0);
        this.headVisual.add(helm);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), priMat);
        dome.position.set(0, 0.34, 0);
        this.headVisual.add(dome);
        const visorGlow = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.032, 0.04), visorGlow);
        slit.position.set(0, 0.21, -0.145);
        this.headVisual.add(slit);
        const crest = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.34), secMat);
        crest.position.set(0, 0.42, 0.01);
        this.headVisual.add(crest);
      } else if (s.helmet === "visor") {
        // Voltline: sleek futuristic contoured cyber-helmet with neon visor & side fins
        const helm = new THREE.Mesh(new THREE.SphereGeometry(0.168, 16, 14), priMat);
        helm.scale.set(0.96, 1.08, 1.02);
        helm.position.set(0, 0.195, 0);
        this.headVisual.add(helm);
        const neon = new THREE.MeshBasicMaterial({ color: s.bling });
        const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.056, 16, 1, true, Math.PI * 0.68, Math.PI * 0.64), neon);
        visor.position.set(0, 0.2, 0);
        this.headVisual.add(visor);
        for (const sx of [-0.155, 0.155]) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.17, 0.13), secMat);
          fin.position.set(sx, 0.29, 0.01);
          fin.rotation.z = sx > 0 ? -0.26 : 0.26;
          this.headVisual.add(fin);
        }
      } else {
        // Dilly Classic: crisp swept hero hair above a snug royal-blue knotted bandana (zero forehead/eye clipping)
        const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.158, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.44), hairMat);
        hairCap.scale.set(0.98, 1.05, 1.02);
        hairCap.position.set(0, 0.214, 0.008);
        this.headVisual.add(hairCap);
        // Back-of-head hair strictly in +Z rear hemisphere (phi in [0.10*PI, 0.90*PI])
        const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.154, 14, 10, Math.PI * 0.10, Math.PI * 0.80, Math.PI * 0.24, Math.PI * 0.56), hairMat);
        hairBack.scale.set(0.96, 1.05, 1.0);
        hairBack.position.set(0, 0.186, 0.014);
        this.headVisual.add(hairBack);
        // Subtle temple sideburns tucked cleanly beside the ears
        for (const sx of [-0.138, 0.138]) {
          const burn = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.068, 0.044), hairMat);
          burn.position.set(sx, 0.212, -0.018);
          this.headVisual.add(burn);
        }
        // Cohesive sculpted swept hero hair crest blended seamlessly into hairCap
        const waveMain = new THREE.Mesh(new THREE.SphereGeometry(0.124, 14, 10), hairMat);
        waveMain.scale.set(1.16, 0.62, 1.10);
        waveMain.position.set(0.016, 0.324, -0.010);
        waveMain.rotation.set(0.18, -0.14, -0.18);
        this.headVisual.add(waveMain);
        const waveFront = new THREE.Mesh(new THREE.CapsuleGeometry(0.050, 0.115, 6, 10), hairHiMat);
        waveFront.scale.set(1.0, 1.0, 0.84);
        waveFront.position.set(0.026, 0.320, -0.068);
        waveFront.rotation.set(0.42, -0.18, -1.24);
        this.headVisual.add(waveFront);
        const waveSide = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.105, 6, 10), hairMat);
        waveSide.position.set(-0.066, 0.304, -0.032);
        waveSide.rotation.set(0.26, 0.20, 1.15);
        this.headVisual.add(waveSide);
        const waveTip = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.105, 8), hairHiMat);
        waveTip.scale.set(1.0, 1, 0.68);
        waveTip.position.set(0.092, 0.352, -0.042);
        waveTip.rotation.set(0.18, 0.10, -0.92);
        this.headVisual.add(waveTip);
        // Snug royal-blue tactical bandana + sculpted knot + flowing side tails
        const bandMat = s.id === "classic" ? rim(new THREE.MeshStandardMaterial({ color: 0x257df2, roughness: 0.46, metalness: 0.12 })) : secMat;
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.021, 8, 20).rotateX(Math.PI / 2), bandMat);
        band.scale.set(0.98, 1, 1.01);
        band.position.set(0, 0.254, 0.002);
        this.headVisual.add(band);
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), bandMat);
        knot.position.set(-0.140, 0.250, 0.062);
        this.headVisual.add(knot);
        for (const [oy, rz, len] of [[0.0, 0.65, 0.145], [-0.022, 0.96, 0.125]]) {
          const tail = new THREE.Mesh(new THREE.ConeGeometry(0.020, len, 4), bandMat);
          tail.scale.set(1.15, 1, 0.32);
          tail.position.set(-0.178, 0.222 + oy, 0.090);
          tail.rotation.set(0.28 + Math.PI, 0.3, rz);
          this.headVisual.add(tail);
        }
      }
    }

    // --- Sculpted Athletic Arms (snugly seated deltoid pads, tapered sleeves/forearms, elbows, wrist cuffs, fingerless gloves) ---
    for (const [grp, sx] of [[this.leftArmVisual, -1], [this.rightArmVisual, 1]]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.094, 12, 10), secMat);
      pauldron.scale.set(0.95, 0.92, 0.96);
      pauldron.position.set(sx * -0.02, -0.02, 0);
      grp.add(pauldron);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.075, 0.25, 10), priMat);
      upper.position.set(0, -0.15, 0);
      grp.add(upper);
      const sleeveCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.080, 0.080, 0.045, 10), secMat);
      sleeveCuff.position.set(0, -0.265, 0);
      grp.add(sleeveCuff);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.059, 0.21, 10), skinMat);
      fore.position.set(0, -0.38, 0);
      grp.add(fore);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.064, 0.065, 10), bootMat);
      cuff.position.set(0, -0.465, 0);
      grp.add(cuff);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), gloveMat);
      hand.scale.set(0.92, 1.08, 0.88);
      hand.position.set(0, -0.525, 0);
      grp.add(hand);
      // Fingerless glove thumb & knuckle guard
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.032, 4, 6), gloveMat);
      thumb.position.set(-sx * 0.048, -0.515, -0.024);
      thumb.rotation.set(0.35, 0, sx * 0.45);
      grp.add(thumb);
    }

    // --- Sculpted Legs (fuller athletic cargo trousers, thigh holster, wrapped knee plates, armored combat boots) ---
    const pantsMat = rim(new THREE.MeshStandardMaterial({
      color: new THREE.Color(s.primary).multiplyScalar(0.76),
      roughness: 0.72
    }));
    for (const [grp, isRight] of [[this.leftLegVisual, false], [this.rightLegVisual, true]]) {
      const hip = new THREE.Mesh(new THREE.SphereGeometry(0.106, 10, 8), pantsMat);
      hip.position.set(0, -0.02, 0);
      grp.add(hip);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.086, 0.4, 10), pantsMat);
      thigh.position.set(0, -0.21, 0);
      grp.add(thigh);
      if (isRight) {
        // Right-thigh tactical strap & side holster pouch
        const tStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.100, 0.095, 0.055, 10), bootMat);
        tStrap.position.set(0, -0.19, 0);
        grp.add(tStrap);
        const holster = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.085), leatherMat);
        holster.position.set(0.102, -0.21, -0.01);
        grp.add(holster);
      }
      const kneeStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.089, 0.087, 0.08, 10), bootMat);
      kneeStrap.position.set(0, -0.42, 0);
      grp.add(kneeStrap);
      const kneePlate = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.032, 4, 8), secMat);
      kneePlate.scale.set(1.15, 1.0, 0.55);
      kneePlate.position.set(0, -0.42, -0.078);
      grp.add(kneePlate);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.072, 0.34, 10), pantsMat);
      shin.position.set(0, -0.58, 0);
      grp.add(shin);
      const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.082, 0.16, 10), bootMat);
      bootShaft.position.set(0, -0.74, 0);
      grp.add(bootShaft);
      const bootFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.125, 6, 10).rotateX(Math.PI / 2), bootMat);
      bootFoot.scale.set(1.08, 0.84, 1.0);
      bootFoot.position.set(0, -0.815, -0.048);
      grp.add(bootFoot);
      // Heavy treaded boot sole
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.036, 0.265), soleMat);
      sole.position.set(0, -0.862, -0.045);
      grp.add(sole);
    }

    this.root.traverse((o) => {
      if (o.isMesh && o !== this.shadowBlob) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  _syncHeldItem(curItem, buildMode) {
    let key = "pickaxe";
    let kind = "pickaxe";
    let id = null;

    if (buildMode || (curItem && (curItem.type === "build" || curItem.kind === "build"))) {
      key = "blueprint";
      kind = "blueprint";
    } else if (curItem && typeof curItem === "object") {
      const cid = curItem.id || curItem.weaponId || curItem.healId;
      if (curItem.type === "weapon" || curItem.kind === "weapon" || (cid && WEAPONS[cid])) {
        key = "weapon:" + cid;
        kind = "weapon";
        id = cid;
      } else if (curItem.type === "heal" || curItem.kind === "heal" || (cid && HEALS[cid])) {
        key = "heal:" + cid;
        kind = "heal";
        id = cid;
      }
    } else if (typeof curItem === "string") {
      if (WEAPONS[curItem]) {
        key = "weapon:" + curItem;
        kind = "weapon";
        id = curItem;
      } else if (HEALS[curItem]) {
        key = "heal:" + curItem;
        kind = "heal";
        id = curItem;
      }
    }

    // Upgrade fallback weapon automatically once OBJ models finish loading
    const needUpgrade =
      kind === "weapon" &&
      this.activeItemWasFallback &&
      id &&
      ASSETS.guns[id];

    if (key === this.activeItemKey && !needUpgrade) return kind;

    this.activeItemKey = key;
    this.activeItemWasFallback = false;

    if (this.activeItemMesh) {
      this.handMount.remove(this.activeItemMesh);
      this.activeItemMesh = null;
    }

    if (this.pickaxeMesh) this.pickaxeMesh.visible = kind === "pickaxe";
    this.blueprintMesh.visible = kind === "blueprint";

    if (kind === "weapon" && id) {
      const m = makeHeldWeaponMesh(id, 1.0);
      // Hand hangs down (-Y) when arm rotation.x = 0; when arm aims forward (rotation.x = +PI/2),
      // local -Y points along -Z! So rotating gun +PI/2 around X aligns gun's -Z barrel along hand's -Y->-Z!
      m.rotation.set(Math.PI / 2, 0, 0);
      m.position.set(0, -0.05, 0.02);
      this.activeItemMesh = m;
      this.activeItemWasFallback = !!m.userData.isFallback;
      this.handMount.add(m);
    } else if (kind === "heal" && id) {
      const m = makeHealProp(id);
      m.position.set(0, -0.08, -0.06);
      this.activeItemMesh = m;
      this.handMount.add(m);
    }
    return kind;
  }

  muzzleWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    if (this.activeItemMesh && this.activeItemMesh.userData.muzzle) {
      out.set(0, 0, -this.activeItemMesh.userData.muzzle).applyMatrix4(this.activeItemMesh.matrixWorld);
      return out;
    }
    this.root.getWorldPosition(out);
    out.y += 1.42;
    return out;
  }

  update(p, curItem, dt = 0.016, t = 0) {
    if (!p) return;
    const step = clamp(dt || 0.016, 0, 0.1);
    const st = p.state || p.st || "ground";

    // Hidden while riding the Brine Blimp
    if (st === "bus" || st === "plane") {
      this.root.visible = false;
      return;
    }

    // Eliminated
    if (st === "dead" || p.alive === false) {
      if (p.hideDead) {
        this.root.visible = false;
        return;
      }
      this.root.visible = true;
      this.gliderMount.visible = false;
      if (this.shadowBlob) this.shadowBlob.visible = false;
      this.root.position.set(p.x || 0, p.y || 0, p.z || 0);
      this.root.rotation.set(0, p.yaw || 0, 0);
      this.bodyPivot.rotation.x = lerp(this.bodyPivot.rotation.x, Math.PI * 0.48, Math.min(1, step * 8));
      this.bodyPivot.position.y = lerp(this.bodyPivot.position.y, 0.2, Math.min(1, step * 8));
      return;
    }

    this.root.visible = true;
    this.root.position.set(p.x || 0, p.y || 0, p.z || 0);
    this.root.rotation.set(0, p.yaw || 0, 0);

    const buildMode = !!(p.buildMode || p.building);
    const heldKind = this._syncHeldItem(curItem, buildMode);

    const isFall = st === "fall" || st === "skydive";
    const isGlide = st === "glide" || st === "gliding";
    this.gliderMount.visible = isGlide;
    this.handMount.visible = !isFall && !isGlide;

    // Reset base transforms softly
    this.torsoGroup.position.set(0, 0, 0);
    this.torsoGroup.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);

    if (isFall) {
      if (this.shadowBlob) this.shadowBlob.visible = false;
      // Skydiving sprawl
      this._tiltX = lerp(this._tiltX, -1.28, Math.min(1, step * 8));
      this.bodyPivot.position.set(0, 0.95, 0);
      this.bodyPivot.rotation.set(this._tiltX, 0, Math.sin(t * 2.8) * 0.08);

      const flutter = Math.sin(t * 16) * 0.1;
      this.leftArm.rotation.set(-0.35 + flutter, 0, -1.22);
      this.rightArm.rotation.set(-0.35 - flutter, 0, 1.22);
      this.leftLeg.rotation.set(0.35 + Math.sin(t * 11) * 0.12, 0, -0.25);
      this.rightLeg.rotation.set(0.35 - Math.sin(t * 11) * 0.12, 0, 0.25);
      this.headGroup.rotation.x = 0.85;
      return;
    }

    if (isGlide) {
      if (this.shadowBlob) this.shadowBlob.visible = false;
      // Hanging beneath overhead glider canopy!
      this._tiltX = lerp(this._tiltX, 0.14, Math.min(1, step * 6));
      const sway = Math.sin(t * 2.4) * 0.12;
      this.bodyPivot.position.set(0, 0.92, 0);
      this.bodyPivot.rotation.set(this._tiltX, 0, sway * 0.5);

      // Arms straight up gripping glider handlebar
      this.leftArm.rotation.set(Math.PI * 0.96, 0, -0.18);
      this.rightArm.rotation.set(Math.PI * 0.96, 0, 0.18);
      this.leftLeg.rotation.set(-0.22 + sway * 0.8, 0, -0.06);
      this.rightLeg.rotation.set(-0.32 - sway * 0.8, 0, 0.06);
      this.gliderMount.rotation.set(0.06, 0, -sway * 0.7);
      return;
    }

    // Grounded / Airborne movement
    this._tiltX = lerp(this._tiltX, 0, Math.min(1, step * 10));
    const spd = p.speed != null ? p.speed : (p.moveSpd != null ? p.moveSpd : Math.hypot(p.vx || 0, p.vz || 0));
    const onGround = p.onGround !== undefined ? !!p.onGround : true;
    const crouchTarget = p.crouch || p.crouching ? 1 : 0;
    this._crouch = lerp(this._crouch, crouchTarget, Math.min(1, step * 12));
    const adsTarget = p.ads ? 1 : clamp(p.adsT || 0, 0, 1);
    this._ads = lerp(this._ads, adsTarget, Math.min(1, step * 14));
    if (this.shadowBlob) {
      this.shadowBlob.visible = onGround;
      if (onGround) {
        const sl = !!p.sliding;
        this.shadowBlob.scale.set(sl ? 1.12 : 1.0, 1.0, sl ? 1.48 : 1.0);
        this.shadowBlob.material.opacity = p.lobby ? 0.52 : 0.42;
      }
    }

    // Check active Emote (only when grounded & essentially stationary)
    const emoteId = typeof p.emote === "string" ? p.emote : (p.emote && p.emote.id ? p.emote.id : null);
    if (emoteId && onGround && spd < 0.8) {
      if (this._lastEmote !== emoteId) {
        this._lastEmote = emoteId;
        this._emoteTime = 0;
      }
      this._emoteTime += step;
      const et = p.emoteT != null && p.emoteT > 0 && p.emoteElapsed != null ? p.emoteElapsed : this._emoteTime;
      this.handMount.visible = false;
      this._animateEmote(emoteId, et);
      return;
    }
    this._lastEmote = null;
    this._emoteTime = 0;

    // Crouch hip compression + slide / mantle / run stride
    const sliding = !!p.sliding;
    const mantling = (p.mantleT || 0) > 0;
    const tacSprint = !!p.tacSprint && !sliding && !mantling;
    const baseHipY = sliding ? 0.44 : (0.88 - this._crouch * 0.28);
    const moving = spd > 0.25 && onGround && !sliding && !mantling;
    if (moving) {
      this._runPhase += step * clamp(spd * (tacSprint ? 1.62 : 1.45), 4, 17);
    }

    const runAmp = moving ? clamp(spd / (tacSprint ? 8.2 : 7.5), 0.2, 1.12) : 0;
    const stride = Math.sin(this._runPhase) * (tacSprint ? 0.92 : 0.78) * runAmp;
    const bob = sliding ? 0
      : mantling ? Math.sin((1 - clamp((p.mantleT || 0) / (p.mantleDur || 0.32), 0, 1)) * Math.PI) * 0.14
      : moving ? Math.abs(Math.cos(this._runPhase)) * (tacSprint ? 0.085 : 0.065) * runAmp
      : Math.sin(t * 2.5) * 0.015;

    this.bodyPivot.position.set(0, baseHipY + bob, sliding ? -0.06 : 0);
    // Rig faces -Z: +rotX leans torso BACK (power-slide) and swings legs FORWARD; -rotX leans torso FORWARD
    const leanX = sliding ? 0.58
      : mantling ? -0.32
      : (moving && tacSprint ? -0.18 : this._crouch * 0.22 + (moving ? -0.08 * runAmp : 0));
    this.bodyPivot.rotation.set(leanX, sliding ? 0.14 : 0, sliding ? 0.08 : 0);

    // Legs animation
    if (sliding) {
      // Dynamic power-slide: lead left leg extended straight ahead along the ground, trail right leg tucked underneath
      this.leftLeg.rotation.set(1.22, -0.06, -0.08);
      this.rightLeg.rotation.set(-0.78, 0.12, 0.18);
    } else if (mantling) {
      // Vaulting knee tuck over ledge
      const mp = 1 - clamp((p.mantleT || 0) / (p.mantleDur || 0.32), 0, 1);
      this.leftLeg.rotation.set(0.85 - mp * 0.6, 0, -0.08);
      this.rightLeg.rotation.set(-0.35 + mp * 0.7, 0, 0.08);
    } else if (!onGround) {
      // Mid-air heroic jump pose
      this.leftLeg.rotation.set(0.45, 0, -0.06);
      this.rightLeg.rotation.set(-0.35, 0, 0.06);
    } else if (this._crouch > 0.5) {
      this.leftLeg.rotation.set(stride * 0.65 - 0.35, 0, -0.08);
      this.rightLeg.rotation.set(-stride * 0.65 - 0.35, 0, 0.08);
    } else {
      this.leftLeg.rotation.set(stride, 0, 0);
      this.rightLeg.rotation.set(-stride, 0, 0);
    }

    // Upper body & arm poses by held item
    const pitch = clamp(p.pitch || 0, -1.1, 1.1);
    this.headGroup.rotation.x = sliding ? clamp(pitch * 0.5 - 0.36, -0.65, 0.35) : pitch * 0.65;

    // Pickaxe swing animation detection
    let swingPhase = 0;
    if (p.swingT > 0) {
      swingPhase = clamp(1 - p.swingT / 0.38, 0, 1);
    } else if (p.harvestT > 0) {
      swingPhase = clamp(1 - p.harvestT / 0.38, 0, 1);
    } else if (p.lastSwingT != null && t - p.lastSwingT >= 0 && t - p.lastSwingT < 0.38) {
      swingPhase = (t - p.lastSwingT) / 0.38;
    }

    if (mantling) {
      // Both hands push off the ledge during mantle vault
      const mp = 1 - clamp((p.mantleT || 0) / (p.mantleDur || 0.32), 0, 1);
      const push = lerp(1.55, 0.45, mp);
      this.rightArm.rotation.set(push, -0.18, 0.22);
      this.leftArm.rotation.set(push, 0.18, -0.22);
    } else if (heldKind === "weapon") {
      // Weapon ready / ADS aim / tactical sprint cross-chest carry
      const recentlyShot = p.lastShotT != null && t - p.lastShotT < 0.32;
      if (tacSprint && this._ads < 0.2 && !recentlyShot) {
        this.torsoGroup.rotation.y = 0.22 + Math.sin(this._runPhase) * 0.12;
        this.rightArm.rotation.set(0.75 + stride * 0.28, -0.45, 0.25);
        this.leftArm.rotation.set(0.85 - stride * 0.28, 0.58, -0.2);
      } else {
        const aimX = Math.PI * 0.48 + pitch * 0.82 - (sliding ? 0.48 : 0);
        const recoil = clamp((p.recoil || 0) * 2.2, 0, 0.45);
        this.torsoGroup.rotation.y = lerp(0.14, 0.28, this._ads);
        this.rightArm.rotation.set(aimX + recoil, -0.12 - this._ads * 0.08, 0.06);
        // Left arm reaches across toward foregrip
        this.leftArm.rotation.set(aimX - 0.08 + recoil * 0.6, 0.48 + this._ads * 0.14, -0.18);
      }
    } else if (heldKind === "blueprint") {
      // Holding glowing cyan blueprint in build mode
      this.rightArm.rotation.set(1.05 + Math.sin(t * 7) * 0.08, -0.25, 0.1);
      this.leftArm.rotation.set(1.02, 0.35, -0.15);
    } else if (heldKind === "heal") {
      // Drinking / healing pose
      const usingHeal = !!(p.healing || p.healT > 0 || (p.act && p.act.k === "heal"));
      if (usingHeal) {
        this.rightArm.rotation.set(1.75 + Math.sin(t * 8) * 0.12, -0.35, 0.2);
        this.leftArm.rotation.set(1.2, 0.4, -0.2);
      } else {
        this.rightArm.rotation.set(0.65 - stride * 0.3, -0.15, 0.08);
        this.leftArm.rotation.set(-stride * 0.55, 0, -0.08);
      }
    } else {
      // Pickaxe: swing chop arc, confident lobby stance, or run swing
      if (swingPhase > 0) {
        const arc = Math.sin(swingPhase * Math.PI);
        this.torsoGroup.rotation.y = lerp(-0.35, 0.52, swingPhase);
        this.rightArm.rotation.set(2.35 - swingPhase * 2.6, -0.35 * arc, 0.45 - swingPhase * 0.85);
        this.leftArm.rotation.set(0.55 - arc * 0.7, 0.25, -0.25);
      } else if (p.lobby) {
        // Confident heroic Fortnite lobby stance (angled torso, relaxed arms, pickaxe angled cleanly outward from side)
        const breath = Math.sin(t * 2.1);
        this.bodyPivot.position.y = 0.89 + breath * 0.012;
        this.torsoGroup.rotation.set(0.02, -0.18, 0.02);
        this.headGroup.rotation.set(-0.03, 0.22 + Math.sin(t * 0.7) * 0.06, -0.02);
        this.leftLeg.rotation.set(-0.07, 0.14, -0.1);
        this.rightLeg.rotation.set(0.06, -0.12, 0.09);
        this.leftArm.rotation.set(0.16 + breath * 0.02, 0.14, -0.22);
        this.rightArm.rotation.set(0.18 - breath * 0.02, -0.14, 0.24);
        if (this.pickaxeMesh) this.pickaxeMesh.rotation.set(0.58, 0.12, -0.52);
      } else {
        if (this.pickaxeMesh) this.pickaxeMesh.rotation.set(-0.35, 0, 0);
        this.rightArm.rotation.set(0.35 - stride * 0.65, -0.12, 0.18);
        this.leftArm.rotation.set(stride * 0.75, 0, -0.12);
      }
    }
  }

  _animateEmote(id, et) {
    // Original simple emotes (ids are contract identifiers; see data.js EMOTES for display names)
    if (id === "floss") {
      // Pickle Wiggle: whole body wobbles side to side like a jar of pickles, arms dangling & swaying
      const s = Math.sin(et * 8.0);
      const c = Math.cos(et * 8.0);
      this.bodyPivot.position.set(s * 0.1, 0.86 + Math.abs(c) * 0.025, 0);
      this.bodyPivot.rotation.set(0, s * 0.22, -s * 0.16);
      this.torsoGroup.rotation.set(0, -s * 0.22, s * 0.1);
      this.leftArm.rotation.set(0.25, 0, -0.35 - s * 0.55);
      this.rightArm.rotation.set(0.25, 0, 0.35 - s * 0.55);
      this.leftLeg.rotation.set(0, 0, s * 0.1 - 0.06);
      this.rightLeg.rotation.set(0, 0, s * 0.1 + 0.06);
      this.headGroup.rotation.set(0, s * 0.2, -s * 0.12);
    } else if (id === "take_l") {
      // Victory Lap: jog on the spot with both arms thrown high in a V
      const beat = et * 8.0;
      const stepL = Math.max(0, Math.sin(beat));
      const stepR = Math.max(0, -Math.sin(beat));
      const hop = Math.abs(Math.sin(beat)) * 0.12;
      this.bodyPivot.position.set(0, 0.88 + hop, 0);
      this.bodyPivot.rotation.set(-0.06, 0, Math.sin(beat) * 0.05);
      this.leftArm.rotation.set(Math.PI * 0.92, 0, -0.55 - Math.sin(beat * 0.5) * 0.12);
      this.rightArm.rotation.set(Math.PI * 0.92, 0, 0.55 + Math.sin(beat * 0.5) * 0.12);
      this.leftLeg.rotation.set(stepL * 0.9 - 0.1, 0, -0.06);
      this.rightLeg.rotation.set(stepR * 0.9 - 0.1, 0, 0.06);
      this.headGroup.rotation.set(-0.22, Math.sin(beat * 0.5) * 0.12, 0);
    } else if (id === "wave") {
      // GG Wave: friendly wave with the right hand raised high
      this.bodyPivot.position.set(0, 0.88 + Math.sin(et * 4) * 0.02, 0);
      this.bodyPivot.rotation.set(0, 0, 0.05);
      this.rightArm.rotation.set(2.65, 0, 0.35 + Math.sin(et * 12) * 0.42);
      this.leftArm.rotation.set(0.1, 0, -0.22);
      this.leftLeg.rotation.set(0, 0, -0.05);
      this.rightLeg.rotation.set(0, 0, 0.05);
      this.headGroup.rotation.set(-0.06, Math.sin(et * 3) * 0.1, 0.12);
    } else {
      // Dilly Shuffle: relaxed side-to-side foot shuffle with pumping elbows
      const gt = et * 6.0;
      const sway = Math.sin(gt);
      const bounce = Math.abs(Math.sin(gt)) * 0.06;
      this.bodyPivot.position.set(sway * 0.16, 0.86 + bounce, 0);
      this.bodyPivot.rotation.set(0.05, sway * 0.18, -sway * 0.07);
      this.torsoGroup.rotation.y = sway * 0.14;
      this.leftArm.rotation.set(1.0 + Math.sin(gt * 2) * 0.35, 0.2, -0.3);
      this.rightArm.rotation.set(1.0 - Math.sin(gt * 2) * 0.35, -0.2, 0.3);
      this.leftLeg.rotation.set(0.08, 0, -0.1 + Math.max(0, sway) * 0.28);
      this.rightLeg.rotation.set(0.08, 0, 0.1 - Math.max(0, -sway) * 0.28);
      this.headGroup.rotation.set(Math.sin(gt * 2) * 0.08, -sway * 0.14, sway * 0.06);
    }
  }

  dispose() {
    if (this.root.parent) {
      this.root.parent.remove(this.root);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Stylized Flying Battle Bus (local -Z = front nose, +Y = up; matches yaw convention (-sin, -cos))
// Iconic royal-blue school bus suspended beneath a giant striped hot-air balloon with blue plasma burner!
function makeLiveryTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const x = c.getContext("2d");
  x.clearRect(0, 0, 512, 128);
  x.fillStyle = "rgba(15, 36, 92, 0.85)";
  x.fillRect(16, 16, 480, 96);
  x.strokeStyle = "#facc15";
  x.lineWidth = 7;
  x.strokeRect(20, 20, 472, 88);
  x.font = "900 72px Impact, 'Arial Black', sans-serif";
  x.textAlign = "center"; x.textBaseline = "middle";
  x.lineWidth = 10; x.strokeStyle = "#0b1938";
  x.strokeText("DILLY NITE", 256, 67);
  x.fillStyle = "#fde047";
  x.fillText("DILLY NITE", 256, 67);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = 4;
  return tex;
}

function makeBalloonTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 512;
  const x = c.getContext("2d");
  const cols = ["#1d4ed8", "#2563eb", "#0ea5e9", "#facc15", "#1d4ed8", "#38bdf8", "#16a34a", "#facc15"];
  const sw = 1024 / cols.length;
  for (let i = 0; i < cols.length; i++) {
    x.fillStyle = cols[i];
    x.fillRect(i * sw, 0, sw + 1, 512);
    x.fillStyle = "rgba(10, 20, 48, 0.22)";
    x.fillRect(i * sw, 0, 6, 512);
  }
  // Bold horizontal royal-navy belly band with golden borders and crisp non-overlapping lettering
  x.fillStyle = "#0b2052";
  x.fillRect(0, 212, 1024, 88);
  x.fillStyle = "#fde047";
  x.fillRect(0, 200, 1024, 14);
  x.fillRect(0, 298, 1024, 14);
  x.font = "900 48px Impact, 'Arial Black', sans-serif";
  x.textAlign = "center"; x.textBaseline = "middle";
  x.lineWidth = 6; x.strokeStyle = "#06112c";
  for (const cx of [171, 512, 853]) {
    x.strokeText("DILLY NITE", cx, 258);
    x.fillStyle = "#ffffff";
    x.fillText("DILLY NITE", cx, 258);
    x.fillStyle = "#fde047";
    x.fillText("★", (cx + 170.5) % 1024, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function makeBattleBusMesh() {
  const g = new THREE.Group();
  g.rotation.order = "YXZ";

  const busBlue = new THREE.MeshStandardMaterial({ color: 0x1d54c8, roughness: 0.42, metalness: 0.25 });
  const busTrim = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5, metalness: 0.3 });
  const stripeYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.36, metalness: 0.22 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.22, metalness: 0.85 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.58 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88, metalness: 0.05 });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0x38bdf8, emissiveIntensity: 0.85, roughness: 0.15, metalness: 0.3 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.35 });

  // --- Royal-Blue Battle Bus Hull (11.5m long along Z, nose at -Z) ---
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.55, 9.6), busBlue);
  chassis.position.set(0, 0.3, 0.6);
  g.add(chassis);

  // Rounded bus roof crown
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.62, 9.5, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), busBlue);
  roof.scale.set(1, 0.38, 1);
  roof.position.set(0, 1.56, 0.6);
  g.add(roof);

  // Front engine hood (-Z nose) + chrome grill + windshield + headlights
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.75, 1.55, 2.3), busBlue);
  hood.position.set(0, -0.18, -5.2);
  g.add(hood);
  const grill = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.0, 0.16), chromeMat);
  grill.position.set(0, -0.25, -6.36);
  g.add(grill);
  for (let i = -3; i <= 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.2), darkMetal);
    slat.position.set(0, -0.25 + i * 0.13, -6.38);
    g.add(slat);
  }
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.36, 0.45), chromeMat);
  frontBumper.position.set(0, -0.82, -6.45);
  g.add(frontBumper);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.36, 0.4), chromeMat);
  rearBumper.position.set(0, -0.82, 5.5);
  g.add(rearBumper);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.05, 0.16), windowMat);
  windshield.position.set(0, 0.92, -4.22);
  windshield.rotation.x = -0.18;
  g.add(windshield);
  for (const sx of [-1.05, 1.05]) {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12).rotateX(Math.PI / 2), headMat);
    hl.position.set(sx, -0.26, -6.36);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 10).rotateX(Math.PI / 2), tailMat);
    tl.position.set(sx, -0.15, 5.45);
    g.add(tl);
  }

  // Yellow side racing stripes + glowing side windows + rear door windows
  for (const sx of [-1.62, 1.62]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 9.65), stripeYellow);
    st.position.set(sx, -0.18, 0.6);
    g.add(st);
    for (let i = 0; i < 6; i++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 1.15), windowMat);
      win.position.set(sx, 0.72, -3.1 + i * 1.48);
      g.add(win);
    }
  }
  for (const sx of [-0.65, 0.65]) {
    const rwin = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.9, 0.08), windowMat);
    rwin.position.set(sx, 0.72, 5.42);
    g.add(rwin);
  }

  // Side livery plaques
  const livTex = makeLiveryTexture();
  if (livTex) {
    const liveryMat = new THREE.MeshBasicMaterial({ map: livTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.35), liveryMat);
      plane.position.set(sx * 1.69, -0.22, 0.6);
      plane.rotation.y = sx * Math.PI / 2;
      g.add(plane);
    }
  }

  // Chunky bus tires + yellow hubcaps
  for (const [wx, wz] of [[-1.62, -4.2], [1.62, -4.2], [-1.62, 3.2], [1.62, 3.2]]) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.52, 16).rotateZ(Math.PI / 2), tireMat);
    tire.position.set(wx, -0.95, wz);
    g.add(tire);
    const rimW = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.56, 12).rotateZ(Math.PI / 2), stripeYellow);
    rimW.position.set(wx, -0.95, wz);
    g.add(rimW);
  }

  // Roof party speakers + spinning neon party beacon + heavy burner rack
  const rack = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.3, 6.2), darkMetal);
  rack.position.set(0, 2.08, 0.5);
  g.add(rack);
  for (const [sx, sz] of [[-1.1, -1.8], [1.1, -1.8], [-1.1, 2.4], [1.1, 2.4]]) {
    const spk = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 0.65), darkMetal);
    spk.position.set(sx, 2.52, sz);
    g.add(spk);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.12, 12).rotateZ(Math.PI / 2), stripeYellow);
    cone.position.set(sx + Math.sign(sx) * 0.34, 2.52, sz);
    g.add(cone);
  }
  const beacon = new THREE.Group();
  beacon.position.set(0, 2.38, -3.4);
  beacon.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.36, 12), new THREE.MeshBasicMaterial({ color: 0x38bdf8 })),
    new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0x7dd3fc }))
  );
  g.add(beacon);

  // Rear turbo jet thruster + glowing blue exhaust plume (+Z stern)
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.86, 1.4, 14).rotateX(Math.PI / 2), darkMetal);
  nozzle.position.set(0, 0.25, 5.95);
  g.add(nozzle);
  const thrusterFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.75, 4.2, 12).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  thrusterFlame.position.set(0, 0.25, 8.6);
  g.add(thrusterFlame);
  const thrusterCore = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 2.6, 10).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  thrusterCore.position.set(0, 0.25, 7.8);
  g.add(thrusterCore);

  // --- Giant Vibrant Hot-Air Balloon suspended above the Battle Bus! ---
  const bTex = makeBalloonTexture();
  const balloonMat = new THREE.MeshStandardMaterial({
    color: bTex ? 0xffffff : 0x2563eb,
    map: bTex || null,
    roughness: 0.52,
    metalness: 0.08
  });
  const balloonGroup = new THREE.Group();
  balloonGroup.position.set(0, 11.4, 0.5);
  g.add(balloonGroup);

  const orb = new THREE.Mesh(new THREE.SphereGeometry(5.6, 24, 18), balloonMat);
  orb.scale.set(1.0, 1.14, 1.0);
  balloonGroup.add(orb);
  // Tapered balloon skirt/throat descending toward burner
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 1.55, 3.6, 20, 1, true), busTrim);
  skirt.material.side = THREE.DoubleSide;
  skirt.position.set(0, -5.6, 0);
  balloonGroup.add(skirt);
  const throatRing = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.14, 8, 24).rotateX(Math.PI / 2), chromeMat);
  throatRing.position.set(0, -7.35, 0);
  balloonGroup.add(throatRing);

  // Roaring Blue Plasma Burner Flame shooting up into the balloon!
  const burnerMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const burnerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.4, 12), burnerMat);
  burnerFlame.position.set(0, 4.1, 0.5);
  g.add(burnerFlame);
  const burnerCore = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 2.2, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  burnerCore.position.set(0, 3.7, 0.5);
  g.add(burnerCore);

  // Steel suspension cables connecting bus roof rack to balloon equator
  for (const [cx, cz] of [[-1.3, -2.1], [1.3, -2.1], [-1.3, 3.1], [1.3, 3.1]]) {
    const a = new THREE.Vector3(cx, 2.2, cz);
    const b = new THREE.Vector3(cx * 3.1, 9.2, 0.5 + (cz - 0.5) * 1.45);
    const dir = b.clone().sub(a);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, dir.length(), 6), cableMat);
    cable.position.copy(a).addScaledVector(dir, 0.5);
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(cable);
  }

  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  g.userData = { propellers: [beacon], thrusterFlame, thrusterCore, burnerFlame, burnerCore, balloonGroup, time: 0 };
  return g;
}

export function updateBattleBusMesh(mesh, bus, dt = 0.016) {
  if (!mesh) return;
  const ud = mesh.userData || {};
  const step = clamp(dt || 0.016, 0, 0.1);
  ud.time = (ud.time || 0) + step;
  const t = ud.time;

  if (bus) {
    if (bus.active === false || bus.visible === false) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    const bob = Math.sin(t * 1.7) * 0.55;
    mesh.position.set(bus.x || 0, (bus.y || 180) + bob, bus.z || 0);

    // Local nose is -Z, matching yaw convention (-sin(yaw), -cos(yaw))
    const fx = bus.vx != null ? bus.vx : bus.dx;
    const fz = bus.vz != null ? bus.vz : bus.dz;
    if (fx != null && fz != null && Math.hypot(fx, fz) > 0.01) {
      mesh.rotation.y = Math.atan2(-fx, -fz);
    } else if (typeof bus.yaw === "number") {
      mesh.rotation.y = bus.yaw;
    }
    mesh.rotation.z = Math.sin(t * 1.1) * 0.045;
    mesh.rotation.x = Math.sin(t * 0.8) * 0.025;
  }

  if (ud.propellers) {
    for (const p of ud.propellers) p.rotation.y += step * 8;
  }
  if (ud.balloonGroup) {
    ud.balloonGroup.rotation.z = Math.sin(t * 1.1 - 0.5) * 0.035;
  }
  if (ud.thrusterFlame) {
    const pulse = 0.85 + Math.sin(t * 28) * 0.22;
    ud.thrusterFlame.scale.set(0.92 + Math.sin(t * 20) * 0.1, 0.92 + Math.cos(t * 23) * 0.1, pulse);
    if (ud.thrusterCore) ud.thrusterCore.scale.setScalar(0.9 + Math.sin(t * 32) * 0.12);
  }
  if (ud.burnerFlame) {
    const bp = 0.82 + Math.sin(t * 24) * 0.25;
    ud.burnerFlame.scale.set(0.92 + Math.cos(t * 19) * 0.08, bp, 0.92 + Math.sin(t * 19) * 0.08);
    if (ud.burnerCore) ud.burnerCore.scale.set(0.9, bp * 0.95, 0.9);
  }
}

// ---------------------------------------------------------------------------------------------
// Chest, Golden Jar & Supply Drop meshes
export function makeChestMesh() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65, metalness: 0.08 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.32,
    roughness: 0.26,
    metalness: 0.72
  });

  // Chest base
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.56, 0.74), woodMat);
  base.position.set(0, 0.28, 0);
  g.add(base);

  // Gold straps on base
  for (const sx of [-0.4, 0.4]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.58, 0.78), goldMat);
    strap.position.set(sx, 0.28, 0);
    g.add(strap);
  }
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.09, 0.78), goldMat);
  rim.position.set(0, 0.54, 0);
  g.add(rim);

  // Hinged lid pivoted at rear top edge (+Z)
  const lid = new THREE.Group();
  lid.position.set(0, 0.56, 0.36);
  const lidMain = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.28, 0.76), woodMat);
  lidMain.position.set(0, 0.14, -0.36);
  lid.add(lidMain);
  const lidTop = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 1.12, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), goldMat);
  lidTop.position.set(0, 0.24, -0.36);
  lid.add(lidTop);
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.08), goldMat);
  clasp.position.set(0, 0.04, -0.75);
  lid.add(clasp);
  g.add(lid);

  // Warm golden aura glow
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.92, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  glow.position.set(0, 0.58, 0);
  g.add(glow);

  g.traverse((o) => { if (o.isMesh && o !== glow) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = {
    lid,
    glow,
    setOpened(opened) {
      lid.rotation.x = opened ? 1.55 : 0;
      glow.visible = !opened;
    }
  };
  return g;
}

// Golden Jar: large glowing gold jar with a lid and a gentle wobble (exported as makeLlamaMesh for the contract)
export function makeLlamaMesh() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.65 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.9 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.7 });
  const label = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.6 });
  const dark = new THREE.MeshBasicMaterial({ color: 0x14532d });

  // Wobbling jar assembly (pivot at the base so it rocks in place)
  const jar = new THREE.Group();
  g.add(jar);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.62, 1.55, 16), glass);
  body.position.y = 0.88;
  // Self-driven wobble so any renderer gets the animation for free
  body.onBeforeRender = () => {
    const t = performance.now() * 0.001;
    jar.rotation.z = Math.sin(t * 2.2) * 0.07;
    jar.rotation.x = Math.cos(t * 1.7) * 0.05;
  };
  jar.add(body);
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.72, 0.28, 16), glass);
  shoulder.position.y = 1.78;
  jar.add(shoulder);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.2, 16), gold);
  neck.position.y = 1.99;
  jar.add(neck);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.14, 16), gold);
  base.position.y = 0.07;
  jar.add(base);

  // Lid with a knob
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.5, 0.18, 16), lidMat);
  lid.position.y = 2.18;
  jar.add(lid);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), lidMat);
  knob.position.y = 2.34;
  jar.add(knob);

  // Label band with a pickle emblem on the -Z face
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.735, 0.735, 0.5, 16, 1, true), label);
  band.position.y = 0.92;
  jar.add(band);
  const pick = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.26, 4, 8), new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.5 }));
  pick.rotation.z = Math.PI / 2.6;
  pick.position.set(0, 0.92, -0.74);
  jar.add(pick);
  for (const sx of [-0.1, 0.1]) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), dark);
    dot.position.set(sx, 0.95, -0.84);
    jar.add(dot);
  }

  // Golden glowing contents + light column
  const inner = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  inner.position.y = 1.0;
  jar.add(inner);

  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.7, 3.0, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  glow.position.y = 1.5;
  g.add(glow);

  g.traverse((o) => { if (o.isMesh && o !== glow && o !== inner) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { glow, jar, wobble(t) { jar.rotation.z = Math.sin(t * 2.2) * 0.07; jar.rotation.x = Math.cos(t * 1.7) * 0.05; } };
  return g;
}

export function makeSupplyDropMesh() {
  const g = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.42, metalness: 0.38 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.36, metalness: 0.45 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  // Heavy reinforced steel-blue crate
  const crate = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.45, 1.55), crateMat);
  crate.position.set(0, 0.725, 0);
  g.add(crate);

  // Yellow bumper frames
  for (const y of [0.12, 1.34]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.18, 1.64), trimMat);
    band.position.y = y;
    g.add(band);
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), beaconMat);
  beacon.position.y = 1.56;
  g.add(beacon);

  // Overhead yellow & blue supply balloon
  const balloon = new THREE.Group();
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(1.85, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.48 })
  );
  orb.scale.set(1, 1.18, 1);
  orb.position.y = 5.4;
  balloon.add(orb);

  const bStripe = new THREE.Mesh(
    new THREE.CylinderGeometry(1.88, 1.88, 0.65, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.48, side: THREE.DoubleSide })
  );
  bStripe.position.y = 5.4;
  balloon.add(bStripe);

  const cordMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
  for (const [cx, cz] of [[-0.68, -0.68], [0.68, -0.68], [-0.68, 0.68], [0.68, 0.68]]) {
    const pA = new THREE.Vector3(cx, 1.45, cz);
    const pB = new THREE.Vector3(cx * 1.4, 3.9, cz * 1.4);
    const dir = pB.clone().sub(pA);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, dir.length(), 5), cordMat);
    cord.position.copy(pA).addScaledVector(dir, 0.5);
    cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    balloon.add(cord);
  }
  g.add(balloon);

  // Tall cyan landing beam
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.45, 22, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.y = 11;
  g.add(beam);

  g.traverse((o) => { if (o.isMesh && o !== beam) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { balloon, beam, beacon };
  return g;
}

// ---------------------------------------------------------------------------------------------
// Player-Built Fortifications: Wall (0=Solid, 1=Door, 2=Window, 3=Arch), Floor, Ramp, Cone
export function makeBuildMesh(piece = "wall", matType = "wood", editMode = 0) {
  const g = new THREE.Group();
  const mainMat = getBuildMaterial(matType);
  const trimMat = getBuildTrimMaterial(matType);
  const W = GRID;
  const H = GRID_H;
  const T = 0.22;
  const em = typeof editMode === "boolean" ? (editMode ? 1 : 0) : (((editMode | 0) % 4) + 4) % 4;

  const addBox = (w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  if (piece === "wall") {
    if (em === 1) {
      // Mode 1: Clear central doorway opening (1.40m wide x 2.40m tall)
      const doorW = 1.40;
      const doorH = 2.40;
      const sideW = (W - doorW) * 0.5;
      const topH = H - doorH;

      addBox(sideW, H, T, mainMat, -(doorW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(sideW, H, T, mainMat, +(doorW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(doorW, topH, T, mainMat, 0, doorH + topH * 0.5, 0);

      // Doorway frame posts & lintel trim
      addBox(0.14, doorH, T + 0.08, trimMat, -doorW * 0.5, doorH * 0.5, 0);
      addBox(0.14, doorH, T + 0.08, trimMat, +doorW * 0.5, doorH * 0.5, 0);
      addBox(doorW + 0.14, 0.14, T + 0.08, trimMat, 0, doorH, 0);
      // Side bottom rails (leaving doorway threshold clean)
      addBox(sideW, 0.14, T + 0.06, trimMat, -(doorW * 0.5 + sideW * 0.5), 0.07, 0);
      addBox(sideW, 0.14, T + 0.06, trimMat, +(doorW * 0.5 + sideW * 0.5), 0.07, 0);
    } else if (em === 2) {
      // Mode 2: Shoot-through central window (1.36m wide x 1.12m tall, sill at +1.12m)
      const winW = 1.36;
      const winBot = 1.12;
      const winTop = 2.24;
      const sideW = (W - winW) * 0.5;
      const topH = H - winTop;

      // Left, right, lower sill & top header panels
      addBox(sideW, H, T, mainMat, -(winW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(sideW, H, T, mainMat, +(winW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(winW, winBot, T, mainMat, 0, winBot * 0.5, 0);
      addBox(winW, topH, T, mainMat, 0, winTop + topH * 0.5, 0);

      // Sculpted 4-sided window frame + projecting windowsill ledge
      const winH = winTop - winBot;
      addBox(0.13, winH + 0.14, T + 0.09, trimMat, -winW * 0.5, (winBot + winTop) * 0.5, 0);
      addBox(0.13, winH + 0.14, T + 0.09, trimMat, +winW * 0.5, (winBot + winTop) * 0.5, 0);
      addBox(winW + 0.22, 0.14, T + 0.16, trimMat, 0, winBot, 0);
      addBox(winW + 0.16, 0.13, T + 0.09, trimMat, 0, winTop, 0);
      addBox(W, 0.14, T + 0.06, trimMat, 0, 0.07, 0);
    } else if (em === 3) {
      // Mode 3: Wide open archway (2.56m wide x 2.62m tall)
      const archW = 2.56;
      const archH = 2.62;
      const sideW = (W - archW) * 0.5;
      const topH = H - archH;

      // Outer support columns & upper arch lintel
      addBox(sideW, H, T, mainMat, -(archW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(sideW, H, T, mainMat, +(archW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(archW, topH, T, mainMat, 0, archH + topH * 0.5, 0);

      // Inner arch jambs, top beam & angled corner arch corbels
      addBox(0.15, archH, T + 0.08, trimMat, -archW * 0.5, archH * 0.5, 0);
      addBox(0.15, archH, T + 0.08, trimMat, +archW * 0.5, archH * 0.5, 0);
      addBox(archW + 0.16, 0.15, T + 0.09, trimMat, 0, archH, 0);
      addBox(0.68, 0.15, T + 0.07, trimMat, -archW * 0.5 + 0.24, archH - 0.24, 0, 0, 0, Math.PI * 0.25);
      addBox(0.68, 0.15, T + 0.07, trimMat, +archW * 0.5 - 0.24, archH - 0.24, 0, 0, 0, -Math.PI * 0.25);
      addBox(sideW, 0.14, T + 0.06, trimMat, -(archW * 0.5 + sideW * 0.5), 0.07, 0);
      addBox(sideW, 0.14, T + 0.06, trimMat, +(archW * 0.5 + sideW * 0.5), 0.07, 0);
    } else {
      // Mode 0: Solid full wall panel
      addBox(W, H, T, mainMat, 0, H * 0.5, 0);
      // Stylized cross-brace for wood, horizontal cap trim for brick/metal
      if (matType === "wood") {
        const diagLen = Math.hypot(W - 0.4, H - 0.4);
        const ang = Math.atan2(H - 0.4, W - 0.4);
        addBox(diagLen, 0.14, T + 0.06, trimMat, 0, H * 0.5, 0, 0, 0, ang);
      } else {
        addBox(W, 0.16, T + 0.06, trimMat, 0, H * 0.5, 0);
      }
      addBox(W, 0.14, T + 0.06, trimMat, 0, 0.07, 0);
    }
    // Outer frame posts & top rail
    addBox(0.16, H, T + 0.06, trimMat, -W * 0.5 + 0.08, H * 0.5, 0);
    addBox(0.16, H, T + 0.06, trimMat, +W * 0.5 - 0.08, H * 0.5, 0);
    addBox(W, 0.14, T + 0.06, trimMat, 0, H - 0.07, 0);
  } else if (piece === "floor") {
    addBox(W, T, W, mainMat, 0, 0, 0);
    // Border trim joists
    addBox(W, T + 0.04, 0.18, trimMat, 0, 0, -W * 0.5 + 0.09);
    addBox(W, T + 0.04, 0.18, trimMat, 0, 0, +W * 0.5 - 0.09);
    addBox(0.18, T + 0.04, W, trimMat, -W * 0.5 + 0.09, 0, 0);
    addBox(0.18, T + 0.04, W, trimMat, +W * 0.5 - 0.09, 0, 0);
  } else if (piece === "ramp") {
    // Climbs from y = 0 at local +Z (+W/2) UP to y = H at local -Z (-W/2)
    const slopeLen = Math.hypot(W, H);
    const slopeAng = Math.atan2(H, W);

    // Solid sloped deck base
    addBox(W - 0.1, 0.18, slopeLen, mainMat, 0, H * 0.5, 0, slopeAng, 0, 0);

    // Crisp individual stair treads along the slope
    const steps = 7;
    const treadD = W / steps;
    const treadH = H / steps;
    for (let i = 0; i < steps; i++) {
      const f = (i + 0.5) / steps;
      const sy = f * H;
      const sz = W * 0.5 - f * W;
      addBox(W - 0.14, treadH * 0.55, treadD * 1.05, mainMat, 0, sy, sz);
    }

    // Side stringer rails
    for (const sx of [-W * 0.5 + 0.09, W * 0.5 - 0.09]) {
      addBox(0.16, 0.3, slopeLen, trimMat, sx, H * 0.5 + 0.06, 0, slopeAng, 0, 0);
    }
  } else {
    // Cone (4-sided pyramid roof matching GRID x GRID base)
    const coneH = H * 0.86;
    const rad = W / Math.SQRT2;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, coneH, 4), mainMat);
    cone.rotation.y = Math.PI / 4;
    cone.position.y = coneH * 0.5;
    cone.castShadow = true;
    cone.receiveShadow = true;
    g.add(cone);

    // Rim curb around pyramid base
    addBox(W, 0.16, 0.16, trimMat, 0, 0.08, -W * 0.5 + 0.08);
    addBox(W, 0.16, 0.16, trimMat, 0, 0.08, +W * 0.5 - 0.08);
    addBox(0.16, 0.16, W, trimMat, -W * 0.5 + 0.08, 0.08, 0);
    addBox(0.16, 0.16, W, trimMat, +W * 0.5 - 0.08, 0.08, 0);
  }

  g.userData.piece = piece;
  g.userData.matType = matType;
  g.userData.editMode = em;
  g.userData.editDoor = em === 1;
  return g;
}

export function makeBuildGhost(piece = "wall") {
  const g = new THREE.Group();
  const W = GRID;
  const H = GRID_H;
  const T = 0.22;

  const uniforms = {
    uColor: { value: new THREE.Color(0x0c7ce8) },
    uEdge: { value: new THREE.Color(0x9be7ff) },
    uOpacity: { value: 0.44 },
    uTime: { value: 0 }
  };
  const fillMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor, uEdge; uniform float uOpacity, uTime;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        // Classic 3x3 Fortnite blueprint hologram: crisp tiles + luminous halo + fine CRT scanlines + rising pulse + corner brackets
        vec2 f3 = fract(vUv * 3.0);
        vec2 edge3 = min(f3, 1.0 - f3);
        float dGrid = min(edge3.x, edge3.y);
        float grid = 1.0 - smoothstep(0.016, 0.042, dGrid);
        float gridHalo = (1.0 - smoothstep(0.02, 0.12, dGrid)) * 0.24;
        float bx = min(vUv.x, 1.0 - vUv.x), by = min(vUv.y, 1.0 - vUv.y);
        float border = max(1.0 - smoothstep(0.015, 0.038, bx), 1.0 - smoothstep(0.015, 0.038, by));
        float corner = (1.0 - smoothstep(0.0, 0.14, max(bx, by))) * (1.0 - smoothstep(0.018, 0.055, min(bx, by)));
        float fineScan = 0.86 + 0.14 * sin(vUv.y * 76.0 - uTime * 6.5);
        float sweepY = fract(uTime * 0.42);
        float pulse = exp(-abs(vUv.y - sweepY) * 16.0) * 0.55;
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.7);
        float bright = clamp(grid * 0.78 + gridHalo + border * 1.0 + corner * 0.9 + pulse * 0.65 + fres * 0.42, 0.0, 1.35);
        vec3 col = mix(uColor, uEdge * 1.25, clamp(bright, 0.0, 1.0)) + uEdge * (corner * 0.45 + pulse * 0.25);
        float a = clamp((uOpacity * 0.88 + grid * 0.40 + gridHalo * 0.5 + border * 0.58 + corner * 0.45 + pulse * 0.26 + fres * 0.20) * fineScan, 0.0, 0.94);
        gl_FragColor = vec4(col, a);
        gl_FragColor = linearToOutputTexel(gl_FragColor);
      }`
  });
  // Keep fillMat.opacity getter/setter compatible with render.js setBuildGhost animation
  Object.defineProperty(fillMat, "opacity", {
    get() { return uniforms.uOpacity.value; },
    set(v) { uniforms.uOpacity.value = v; }
  });

  const edgeMat = new THREE.LineBasicMaterial({
    color: 0xb8f0ff,
    transparent: true,
    opacity: 0.95
  });

  let geo;
  let posY = 0;
  let rotX = 0;
  let rotY = 0;

  if (piece === "wall") {
    geo = new THREE.BoxGeometry(W, H, T);
    posY = H * 0.5;
  } else if (piece === "floor") {
    geo = new THREE.BoxGeometry(W, T, W);
    posY = 0;
  } else if (piece === "ramp") {
    const slopeLen = Math.hypot(W, H);
    geo = new THREE.BoxGeometry(W, 0.24, slopeLen);
    posY = H * 0.5;
    rotX = Math.atan2(H, W);
  } else {
    const coneH = H * 0.86;
    geo = new THREE.ConeGeometry(W / Math.SQRT2, coneH, 4);
    posY = coneH * 0.5;
    rotY = Math.PI / 4;
  }

  const mesh = new THREE.Mesh(geo, fillMat);
  mesh.position.y = posY;
  mesh.rotation.set(rotX, rotY, 0);
  mesh.onBeforeRender = () => { uniforms.uTime.value = performance.now() * 0.001; };
  g.add(mesh);

  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
  wire.position.copy(mesh.position);
  wire.rotation.copy(mesh.rotation);
  g.add(wire);

  const setValid = (ok) => {
    uniforms.uColor.value.setHex(ok ? 0x0c7ce8 : 0xdc2626);
    uniforms.uEdge.value.setHex(ok ? 0x9be7ff : 0xfecaca);
    edgeMat.color.setHex(ok ? 0xb8f0ff : 0xfca5a5);
  };

  g.setValid = setValid;
  g.userData = { fillMat, edgeMat, setValid, piece };
  return g;
}

// ---------------------------------------------------------------------------------------------
// Ground Loot Pickup Mesh with Vertical Glowing Rarity Beam!
export function makeLootMesh(item = {}) {
  const g = new THREE.Group();
  const id = item.id || item.weaponId || item.healId || item.mat || item.ammo || "";
  const type =
    item.type ||
    item.kind ||
    (WEAPONS[id] ? "weapon" : HEALS[id] ? "heal" : MATS[id] ? "mat" : "ammo");

  // Determine glow color from rarity or item type
  let glowHex = 0x9ca3af;
  if (typeof item.rarity === "number" && RARITIES[item.rarity]) {
    glowHex = RARITIES[item.rarity].glow;
  } else if (type === "heal" && HEALS[id]) {
    const r = RARITIES[HEALS[id].rarity];
    glowHex = r ? r.glow : 0x38bdf8;
  } else if (type === "mat" && MATS[id]) {
    glowHex = MATS[id].hex;
  } else if (type === "ammo") {
    glowHex = 0xfacc15;
  }

  // Vertical glowing rarity light beam
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.24, 3.2, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: glowHex,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  beam.position.y = 1.6;
  g.add(beam);

  // Glowing ground ring pad
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.5, 18).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: glowHex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  ring.position.y = 0.04;
  g.add(ring);

  // Floating spinning item visual
  const spinGroup = new THREE.Group();
  spinGroup.position.y = 0.62;
  g.add(spinGroup);

  if (type === "weapon" && WEAPONS[id]) {
    const wm = makeHeldWeaponMesh(id, 1.35);
    wm.position.set(0, 0, 0.22);
    wm.rotation.set(0.15, 0, 0.22);
    spinGroup.add(wm);
  } else if (type === "heal" && HEALS[id]) {
    const hm = makeHealProp(id);
    hm.scale.setScalar(1.35);
    spinGroup.add(hm);
  } else if (type === "mat") {
    const mKey = MATS[id] ? id : "wood";
    const mm = getBuildMaterial(mKey);
    if (mKey === "wood") {
      for (let i = 0; i < 3; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.09, 0.22), mm);
        plank.position.set(0, -0.1 + i * 0.1, (i % 2) * 0.06);
        plank.rotation.y = i * 0.28;
        spinGroup.add(plank);
      }
    } else if (mKey === "brick") {
      for (let i = 0; i < 3; i++) {
        const brick = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.2), mm);
        brick.position.set((i - 1) * 0.14, i === 2 ? 0.14 : 0, 0);
        spinGroup.add(brick);
      }
    } else {
      const ingot = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.26), mm);
      spinGroup.add(ingot);
    }
  } else {
    // Ammo crate pickup
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.24, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.65, metalness: 0.2 })
    );
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.07, 0.28),
      new THREE.MeshStandardMaterial({ color: glowHex, roughness: 0.4 })
    );
    spinGroup.add(crate, band);
  }

  g.userData = { spinGroup, beam, ring, item, glowHex };
  return g;
}
