// DILLY NITE — Stylized 3D models: characters, gliders, pickaxes, Brine Blimp, chests, Golden Jars, builds, loot & gun OBJ loader.
import * as THREE from "three";
import { OBJLoader } from "../vendor/jsm/loaders/OBJLoader.js";
import { MTLLoader } from "../vendor/jsm/loaders/MTLLoader.js";
import { mergeBufferGeometries, mergeVertices } from "../vendor/jsm/utils/BufferGeometryUtils.js";
import { WEAPONS, HEALS, SKINS, PICKAXES, GLIDERS, RARITIES, MATS, GRID, GRID_H } from "./data.js?v=20261211164850";
import { clamp, lerp } from "./util.js?v=20261211164850";

export const ASSETS = {
  guns: {},
  ready: false,
  _promise: null
};

// Shared hand-painted procedural textures for wood / brick / metal build pieces (and loot / chests).
// UVs on build pieces are planar in metres (see planarUV), one texture tile = TILE_U x TILE_V metres.
const BUILD_TEX = {};
const TILE_U = 2.0, TILE_V = 1.8;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function makeBuildTexture(matType) {
  if (BUILD_TEX[matType]) return BUILD_TEX[matType];
  if (typeof document === "undefined") return null;
  const S = 512, c = document.createElement("canvas");
  c.width = S; c.height = S;
  const x = c.getContext("2d");
  if (!x) return null;
  const R = rng(matType === "wood" ? 11 : matType === "brick" ? 23 : 37);
  if (matType === "wood") {
    // 5 horizontal boards with grain, knots, bevelled edges and nail heads
    const n = 5, ph = S / n;
    for (let i = 0; i < n; i++) {
      const y = i * ph, v = (R() - 0.5) * 26;
      x.fillStyle = `rgb(${206 + v}, ${142 + v * 0.8}, ${80 + v * 0.5})`;
      x.fillRect(0, y, S, ph);
      // board butt joint somewhere along the board
      const jx = (0.25 + R() * 0.5) * S;
      for (let g = 0; g < 14; g++) {
        const gy = y + 8 + R() * (ph - 16), a = 0.08 + R() * 0.12;
        x.strokeStyle = `rgba(110, 58, 20, ${a})`; x.lineWidth = 1 + R() * 2.5;
        x.beginPath(); x.moveTo(0, gy);
        for (let k = 1; k <= 8; k++) x.lineTo((k / 8) * S, gy + Math.sin(k * 1.3 + g) * 3);
        x.stroke();
      }
      if (R() < 0.8) {
        const kx = R() * S, ky = y + ph * (0.3 + R() * 0.4);
        x.fillStyle = "rgba(120, 62, 22, 0.55)"; x.beginPath(); x.ellipse(kx, ky, 12, 6, 0, 0, Math.PI * 2); x.fill();
        x.fillStyle = "rgba(90, 45, 15, 0.6)"; x.beginPath(); x.ellipse(kx, ky, 5, 2.5, 0, 0, Math.PI * 2); x.fill();
      }
      x.fillStyle = "rgba(255, 230, 180, 0.35)"; x.fillRect(0, y + 3, S, 4);       // top bevel highlight
      x.fillStyle = "rgba(70, 35, 12, 0.45)"; x.fillRect(0, y + ph - 8, S, 5);      // bottom bevel shade
      x.fillStyle = "#4a2a12"; x.fillRect(0, y, S, 3);                              // gap
      x.fillStyle = "#4a2a12"; x.fillRect(jx, y, 3, ph);
      x.fillStyle = "rgba(255, 230, 180, 0.3)"; x.fillRect(jx + 3, y, 3, ph);
      for (const nx of [18, jx - 14, jx + 16, S - 22]) {
        x.fillStyle = "#3b3b40"; x.beginPath(); x.arc(nx, y + ph * 0.5, 5, 0, Math.PI * 2); x.fill();
        x.fillStyle = "#9aa0a8"; x.beginPath(); x.arc(nx - 1.5, y + ph * 0.5 - 1.5, 2, 0, Math.PI * 2); x.fill();
      }
    }
  } else if (matType === "brick") {
    x.fillStyle = "#cdbfae"; x.fillRect(0, 0, S, S);
    const rows = 9, cols = 4, rh = S / rows, cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * cw * 0.5;
      for (let k = -1; k <= cols; k++) {
        const bx = k * cw + off + 4, by = r * rh + 4, bw = cw - 8, bh = rh - 8, v = (R() - 0.5) * 34;
        x.fillStyle = `rgb(${186 + v}, ${88 + v * 0.6}, ${62 + v * 0.4})`;
        x.beginPath(); x.roundRect ? x.roundRect(bx, by, bw, bh, 6) : x.rect(bx, by, bw, bh); x.fill();
        x.fillStyle = "rgba(255, 210, 180, 0.28)"; x.fillRect(bx + 4, by + 2, bw - 8, 5);
        x.fillStyle = "rgba(80, 30, 20, 0.35)"; x.fillRect(bx + 4, by + bh - 6, bw - 8, 5);
        for (let s = 0; s < 3; s++) { x.fillStyle = `rgba(90, 40, 25, ${0.12 + R() * 0.15})`; x.beginPath(); x.arc(bx + R() * bw, by + R() * bh, 2 + R() * 4, 0, Math.PI * 2); x.fill(); }
      }
    }
  } else {
    // riveted steel panel: border bevel, diagonal brushing, centre plate, rivets
    const g = x.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, "#8b9bb0"); g.addColorStop(1, "#6b7a8e");
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(255,255,255,${0.03 + R() * 0.05})`; x.lineWidth = 1; const o = R() * S * 2 - S; x.beginPath(); x.moveTo(o, 0); x.lineTo(o + S, S); x.stroke(); }
    const half = S / 2;
    for (const [px, py] of [[0, 0], [half, 0], [0, half], [half, half]]) {
      x.fillStyle = "rgba(255,255,255,0.18)"; x.fillRect(px + 8, py + 8, half - 16, 6); x.fillRect(px + 8, py + 8, 6, half - 16);
      x.fillStyle = "rgba(20,30,45,0.35)"; x.fillRect(px + 8, py + half - 14, half - 16, 6); x.fillRect(px + half - 14, py + 8, 6, half - 16);
      x.strokeStyle = "#3d4a5c"; x.lineWidth = 6; x.strokeRect(px + 3, py + 3, half - 6, half - 6);
      for (let i = 0; i < 4; i++) for (const [rx, ry] of [[px + 26 + i * (half - 52) / 3, py + 26], [px + 26 + i * (half - 52) / 3, py + half - 26], [px + 26, py + 26 + i * (half - 52) / 3], [px + half - 26, py + 26 + i * (half - 52) / 3]]) {
        x.fillStyle = "#3d4a5c"; x.beginPath(); x.arc(rx + 1.5, ry + 1.5, 6, 0, Math.PI * 2); x.fill();
        x.fillStyle = "#c8d2de"; x.beginPath(); x.arc(rx, ry, 5, 0, Math.PI * 2); x.fill();
        x.fillStyle = "#ffffff"; x.beginPath(); x.arc(rx - 1.5, ry - 1.5, 1.8, 0, Math.PI * 2); x.fill();
      }
    }
    x.fillStyle = "rgba(250, 204, 21, 0.85)";
    for (let i = 0; i < 6; i++) { x.save(); x.beginPath(); x.rect(0, S - 30, S, 22); x.clip(); x.beginPath(); x.moveTo(i * 96 - 20, S - 8); x.lineTo(i * 96 + 28, S - 8); x.lineTo(i * 96 + 50, S - 30); x.lineTo(i * 96 + 2, S - 30); x.fill(); x.restore(); }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = 4;
  BUILD_TEX[matType] = tex;
  return tex;
}

const MAT_CACHE = {};
function getBuildMaterial(matType) {
  const key = MATS[matType] ? matType : "wood";
  if (MAT_CACHE[key]) return MAT_CACHE[key];
  const map = makeBuildTexture(key);
  const mat = new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : MATS[key].hex,
    map: map || null,
    roughness: key === "metal" ? 0.42 : key === "brick" ? 0.9 : 0.82,
    metalness: key === "metal" ? 0.45 : 0.0
  });
  MAT_CACHE[key] = mat;
  return mat;
}
function getBuildTrimMaterial(matType) {
  const key = "trim_" + (MATS[matType] ? matType : "wood");
  if (MAT_CACHE[key]) return MAT_CACHE[key];
  const color = matType === "metal" ? 0x3f4c5e : matType === "brick" ? 0x8f8578 : 0x7a4a22;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: matType === "metal" ? 0.38 : 0.85, metalness: matType === "metal" ? 0.55 : 0.0 });
  MAT_CACHE[key] = mat;
  return mat;
}
// planar UVs in metres, projected along each triangle's dominant axis (geometry already in piece space)
function planarUV(geo, tu = TILE_U, tv = TILE_V, ou = 0, ov = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    nn.subVectors(c, b).cross(a.clone().sub(b));
    const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? a : k === 1 ? b : c;
      let u, w;
      if (ay >= ax && ay >= az) { u = v.x; w = v.z; } else if (ax >= az) { u = v.z; w = v.y; } else { u = v.x; w = v.y; }
      uv[(i + k) * 2] = u / tu + ou; uv[(i + k) * 2 + 1] = w / tv + ov;
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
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
// Stylised toon kit: stepped-gradient toon shading with a soft rim, inverted-hull outlines and a
// vertex-coloured part builder so every cosmetic collapses into ~1 draw call per material class.
let _toonGrad = null;
function toonGradient() {
  if (_toonGrad) return _toonGrad;
  // 3 crisp bands with cool, slightly violet shade and a warm sunlit band (classic cel look)
  const v = [[40, 40, 66], [40, 40, 66], [84, 82, 104], [124, 120, 112], [124, 120, 112]];
  const data = new Uint8Array(v.length * 4);
  v.forEach((c, i) => data.set([c[0], c[1], c[2], 255], i * 4));
  const t = new THREE.DataTexture(data, v.length, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  _toonGrad = t;
  return t;
}
// Toon material + soft view-dependent rim (keeps silhouettes readable against busy terrain)
function toonMat(opts = {}, rim = 0.32) {
  const m = new THREE.MeshToonMaterial(Object.assign({ gradientMap: toonGradient() }, opts));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = { value: rim };
    sh.fragmentShader = "uniform float uRim;\n" + sh.fragmentShader.replace("#include <output_fragment>", `{
      vec3 vdR = normalize( vViewPosition );
      float rimR = 1.0 - clamp( dot( normal, vdR ), 0.0, 1.0 );
      outgoingLight += diffuseColor.rgb * smoothstep( 0.55, 0.95, rimR ) * uRim;
    }
    #include <output_fragment>`);
  };
  m.customProgramCacheKey = () => "dn-toon-rim-" + rim;
  return m;
}
// Inverted hull outline (BackSide, pushed out along the (skinned) normal, roughly constant on screen)
function outlineMat(width = 0.011, color = 0x3a3a3a, vertexColors = true) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, vertexColors });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOutline = { value: width };
    sh.vertexShader = "uniform float uOutline;\n" + sh.vertexShader.replace("#include <skinning_vertex>", `#include <skinning_vertex>
      {
        #ifdef USE_SKINNING
          vec3 onrm = objectNormal;
        #else
          vec3 onrm = normal;
        #endif
        #ifdef USE_INSTANCING
          vec4 ovp = modelViewMatrix * instanceMatrix * vec4( transformed, 1.0 );
        #else
          vec4 ovp = modelViewMatrix * vec4( transformed, 1.0 );
        #endif
        transformed += normalize( onrm ) * uOutline * clamp( -ovp.z / 6.0, 0.3, 4.0 );
      }`);
  };
  m.customProgramCacheKey = () => "dn-outline-" + width + (vertexColors ? "v" : "");
  return m;
}
const KIT = {};
function kitMats() {
  if (KIT.toon) return KIT;
  KIT.toon = toonMat({ vertexColors: true });
  KIT.unlit = new THREE.MeshBasicMaterial({ vertexColors: true });
  KIT.toonDS = toonMat({ vertexColors: true, side: THREE.DoubleSide });
  KIT.outline = outlineMat(0.011, 0x404040, true);
  KIT.outlineThin = outlineMat(0.007, 0x404040, true);
  return KIT;
}
// Per-colour toon materials (for meshes that render.js bakes/instances and therefore cannot keep vertex colours)
const TOON_COL = new Map();
function toonCol(hex, extra) {
  const key = hex + (extra ? JSON.stringify(extra) : "");
  let m = TOON_COL.get(key);
  if (!m) { m = toonMat(Object.assign({ color: hex }, extra || {})); TOON_COL.set(key, m); }
  return m;
}
let _olStatic = null;
function staticOutline() { return _olStatic || (_olStatic = outlineMat(0.02, 0x2a2520, false)); }

// ---- geometry helpers (all indexed, smooth normals) -----------------------------------------
const _xm = new THREE.Matrix4(), _xq = new THREE.Quaternion(), _xe = new THREE.Euler(), _xp = new THREE.Vector3(), _xs = new THREE.Vector3();
function xf(geo, p, r, s) {
  _xe.set(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0, (r && r[3]) || "XYZ");
  _xq.setFromEuler(_xe);
  if (s == null) _xs.set(1, 1, 1); else if (typeof s === "number") _xs.set(s, s, s); else _xs.set(s[0], s[1], s[2]);
  _xm.compose(_xp.set(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0), _xq, _xs);
  geo.applyMatrix4(_xm);
  return geo;
}
const sph = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
const ell = (rx, ry, rz, w = 12, h = 9) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz);
// front (-Z) half of an ellipsoid: for decals that sit on a surface (eyes, highlights) at half the triangles
const hemi = (rx, ry, rz, w = 8, h = 6) => new THREE.SphereGeometry(1, w, h, Math.PI, Math.PI).scale(rx, ry, rz);
// tapered capsule hanging from y=0 (radius r1) down to y=-len (radius r2)
function limb(r1, r2, len, rs = 10, cs = 3) {
  const pts = [];
  for (let i = 0; i <= cs; i++) { const a = -Math.PI / 2 + (i / cs) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0, Math.cos(a) * r2), -len + Math.sin(a) * r2)); }
  for (let i = 0; i <= cs; i++) { const a = (i / cs) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0, Math.cos(a) * r1), Math.sin(a) * r1)); }
  pts[0].x = 0; pts[pts.length - 1].x = 0;
  return new THREE.LatheGeometry(pts, rs);
}
// lathe from [[radius, y], ...] bottom -> top, optionally squashed in x / z
function lathe(prof, rs = 12, sx = 1, sz = 1) {
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), rs);
  if (sx !== 1 || sz !== 1) g.scale(sx, 1, sz);
  return g;
}
// rounded "squircle" box: a sphere pushed towards a box (k < 1 = boxier), smooth normals
function sbox(w, h, d, k = 0.32, ws = 10, hs = 8) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, Math.sign(x) * Math.pow(Math.abs(x), k) * w * 0.5, Math.sign(y) * Math.pow(Math.abs(y), k) * h * 0.5, Math.sign(z) * Math.pow(Math.abs(z), k) * d * 0.5);
  }
  g.deleteAttribute("normal"); g.deleteAttribute("uv");
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  return m;
}
const tor = (R, t, rs = 6, ts = 16, arc = Math.PI * 2) => new THREE.TorusGeometry(R, t, rs, ts, arc);
const cyl = (rt, rb, h, rs = 10) => new THREE.CylinderGeometry(rt, rb, h, rs);
// a torus arc centred on -Z in the XZ plane (bands, visors, straps that hug a head / torso)
function band(R, t, arc, rs = 4, ts = 12) {
  const g = new THREE.TorusGeometry(R, t, rs, ts, arc);
  g.rotateZ(-arc / 2); g.rotateX(Math.PI / 2); g.rotateY(Math.PI / 2);
  return g;
}
function extrudeShape(pts, depth, bevel = 0.004) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// flat bevelled blade in the YZ plane (u -> -Z forward, v -> +Y, thickness along X).
// points: [u, v] = lineTo, [cu, cv, u, v] = quadratic curve
function bladeShape(pts, thick = 0.04) {
  const sh = new THREE.Shape();
  pts.forEach((q, i) => {
    if (i === 0) sh.moveTo(q[0], q[1]);
    else if (q.length === 4) sh.quadraticCurveTo(q[0], q[1], q[2], q[3]);
    else sh.lineTo(q[0], q[1]);
  });
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick * 0.5, bevelEnabled: true, bevelThickness: thick * 0.25, bevelSize: thick * 0.22, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -thick * 0.25);
  g.rotateY(-Math.PI / 2);
  return g;
}

// Collects coloured parts (optionally rigidly skinned to a bone) and merges them per material class.
class PartBuilder {
  constructor(bind = null, hi = true, boneScale = null) { this.bind = bind; this.hi = hi; this.boneScale = boneScale; this.L = { toon: [], unlit: [] }; }
  add(geo, color, o = {}) {
    if (o.d && !this.hi) { geo.dispose(); return null; } // detail-only part (skipped in the far LOD)
    let g = geo;
    if (o.p || o.r || o.s != null) xf(g, o.p, o.r, o.s);
    if (o.m) g.applyMatrix4(o.m);
    const bi = o.bone != null ? o.bone : -1;
    if (this.boneScale && this.boneScale[bi]) g.scale(this.boneScale[bi], this.boneScale[bi], this.boneScale[bi]);
    if (this.bind && bi >= 0) g.applyMatrix4(this.bind[bi]);
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (!g.index) {
      const n = g.attributes.position.count, idx = new Uint32Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3);
    const pos = g.attributes.position;
    // optional vertical tint (fake occlusion / sheen): o.grad = [bottomMul, topMul, yMin, yMax]
    for (let i = 0; i < n; i++) {
      let k = 1;
      if (o.grad) { const [a, b, y0, y1] = o.grad; k = a + (b - a) * clamp((pos.getY(i) - y0) / (y1 - y0), 0, 1); }
      col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    if (this.bind) {
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = Math.max(0, bi); sw[i * 4] = 1; }
      g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    }
    this.L[o.unlit ? "unlit" : "toon"].push(g);
    return g;
  }
  // mirrored pair helper: fn(sx) returns [geo, color, opts]
  pair(fn) { for (const sx of [-1, 1]) { const r = fn(sx); if (r) this.add(r[0], r[1], r[2]); } }
  build() {
    const out = {};
    for (const k of Object.keys(this.L)) {
      const list = this.L[k];
      out[k] = list.length ? mergeBufferGeometries(list, false) : null;
      for (const g of list) g.dispose();
    }
    return out;
  }
}
function triCount(geo) { return geo ? (geo.index ? geo.index.count : geo.attributes.position.count) / 3 : 0; }
// non-skinned vertex-coloured prop: toon body + inverted-hull outline (+ optional unlit glow part)
function kitMesh(pb, outline = true) {
  const K = kitMats(), parts = pb.build(), g = new THREE.Group();
  if (parts.toon) {
    const body = new THREE.Mesh(parts.toon, K.toon); body.castShadow = true; body.receiveShadow = true; g.add(body);
    if (outline) { const ol = new THREE.Mesh(parts.toon, K.outlineThin); ol.castShadow = false; ol.userData.outline = true; g.add(ol); }
  }
  if (parts.unlit) { const u = new THREE.Mesh(parts.unlit, K.unlit); u.castShadow = false; g.add(u); }
  return g;
}

// ---------------------------------------------------------------------------------------------
// Pickaxe meshes (origin at hand grip, shaft up +Y, blade forward -Z). One toon draw + outline each.
const PROTO = new Map();
function cachedProto(key, make) {
  let p = PROTO.get(key);
  if (!p) { p = make(); PROTO.set(key, p); }
  return p.clone();
}
export function makePickaxeMesh(pickaxeId) {
  const def = PICKAXES.find((p) => p.id === pickaxeId) || PICKAXES[0];
  return cachedProto("pk:" + def.id, () => buildPickaxe(def));
}
function buildPickaxe(def) {
  const P = new PartBuilder(null, true);
  const shaftC = def.id === "reaper" ? 0x8a5a2b : def.shaft;
  // shaft with a leather-wrapped grip and pommel
  P.add(cap(0.025, 0.98, 2, 8), shaftC, { p: [0, 0.33, 0] });
  for (let i = 0; i < 4; i++) P.add(tor(0.029, 0.01, 4, 10), dark(def.accent, 0.9), { p: [0, -0.06 + i * 0.055, 0], r: [Math.PI / 2, 0, 0.3] });
  P.add(sph(0.042, 8, 6), def.accent, { p: [0, -0.2, 0] });
  if (def.id === "pickle_axe") {
    // Brine Smasher: a giant ridged pickle hammer
    P.add(cap(0.115, 0.3, 4, 12), def.head, { p: [0, 0.86, -0.02], r: [Math.PI / 2, 0, 0], grad: [0.85, 1.05, 0.75, 0.98] });
    const bumps = [[0.1, 0.9, -0.12], [-0.1, 0.84, 0.06], [0.08, 0.79, 0.12], [-0.09, 0.93, -0.16], [0.0, 0.97, 0.02], [0.02, 0.75, -0.18], [0.11, 0.86, 0.1], [-0.11, 0.9, -0.03]];
    for (const [x, y, z] of bumps) P.add(sph(0.026, 6, 5), dark(def.head, 0.72), { p: [x, y, z] });
    for (const z of [-0.08, 0.08]) P.add(tor(0.12, 0.018, 4, 14), def.accent, { p: [0, 0.86, z] });
    P.add(sph(0.05, 8, 6), def.accent, { p: [0, 0.86, -0.29], s: [1, 1, 0.5] });
  } else if (def.id === "rainbow") {
    // Prism Mallet: chunky barrel mallet with rainbow bands and star-caps
    P.add(cap(0.11, 0.24, 3, 14), def.head, { p: [0, 0.86, 0], r: [Math.PI / 2, 0, 0] });
    const bands = [0xef4444, 0xf59e0b, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    bands.forEach((c, i) => P.add(tor(0.112, 0.016, 4, 16), c, { p: [0, 0.86, -0.15 + i * 0.06] }));
    for (const z of [-0.24, 0.24]) {
      const star = [];
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.035 : 0.075; star.push([Math.cos(a) * r, Math.sin(a) * r]); }
      P.add(extrudeShape(star, 0.02, 0.004), def.accent, { p: [0, 0.86, z] });
    }
    P.add(sph(0.045, 8, 6), def.accent, { p: [0, 0.98, 0] });
  } else if (def.id === "reaper") {
    // Harvest Hook: a sweeping crescent blade
    P.add(sbox(0.075, 0.12, 0.11, 0.45, 8, 6), def.accent, { p: [0, 0.83, 0] });
    P.add(bladeShape([[0.02, 0.05], [-0.2, 0.12, -0.46, 0.02], [-0.52, -0.16], [-0.36, -0.06, -0.02, -0.04]], 0.026), def.head, { p: [0, 0.86, -0.02] });
    P.add(bladeShape([[-0.05, 0.035], [-0.24, 0.085, -0.44, 0.0], [-0.5, -0.12], [-0.4, -0.04, -0.06, 0.0]], 0.03), 0xffffff, { p: [0, 0.86, -0.02], d: 1 });
    P.add(cone(0.03, 0.12, 6), def.accent, { p: [0, 0.86, 0.1], r: [Math.PI / 2, 0, 0] });
  } else {
    // Standard Issue: hub, curved pick spike forward, flat adze behind
    P.add(sbox(0.075, 0.11, 0.12, 0.45, 8, 6), def.accent, { p: [0, 0.82, 0] });
    P.add(bladeShape([[0.02, 0.045], [-0.16, 0.05, -0.34, -0.06], [-0.4, -0.12], [-0.24, -0.04, 0.02, -0.04]], 0.05), def.head, { p: [0, 0.82, -0.02] });
    P.add(bladeShape([[-0.02, 0.06], [0.14, 0.07], [0.17, 0.09], [0.19, -0.1], [0.16, -0.09], [-0.02, -0.05]], 0.04), def.head, { p: [0, 0.82, 0.02] });
    P.add(bladeShape([[0.155, 0.085], [0.19, 0.1], [0.21, -0.11], [0.175, -0.095]], 0.046), mix(def.head, 0xffffff, 0.5), { p: [0, 0.82, 0.02], d: 1 });
  }
  return kitMesh(P, true);
}

// ---------------------------------------------------------------------------------------------
// Glider meshes (origin at the handlebar, canopy overhead +Y, nose -Z)
export function makeGliderMesh(gliderId) {
  const def = GLIDERS.find((gl) => gl.id === gliderId) || GLIDERS[0];
  return cachedProto("gl:" + def.id, () => buildGlider(def));
}
function buildGlider(def) {
  const P = new PartBuilder(null, true), D = new PartBuilder(null, true);
  // handlebar + grips
  P.add(cap(0.022, 0.5, 2, 8), def.frame, { r: [0, 0, Math.PI / 2] });
  for (const sx of [-1, 1]) P.add(cap(0.03, 0.1, 2, 8), 0x1f2937, { p: [sx * 0.2, 0, 0], r: [0, 0, Math.PI / 2] });
  if (def.style === "umbrella") {
    // Champion Parasol: 8 alternating panels, scalloped tips, golden finial, crook handle
    const R = 1.4, th = 0.42 * Math.PI;
    for (let i = 0; i < 8; i++) {
      const g = new THREE.SphereGeometry(R, 4, 6, (i / 8) * Math.PI * 2, Math.PI / 4, 0, th);
      g.scale(1, 0.55, 1);
      D.add(g, i % 2 ? def.trim : def.canopy, { p: [0, 0.55, 0] });
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      P.add(sph(0.05, 6, 5), 0xfacc15, { p: [-Math.cos(a) * R * Math.sin(th) * 1.0, 0.55 + Math.cos(th) * R * 0.55 - 0.02, Math.sin(a) * R * Math.sin(th)] });
      // ribs under each seam (shaft top -> rim)
      const a2 = (i / 8) * Math.PI * 2, tip = V(-Math.cos(a2) * R * Math.sin(th) * 0.98, 0.55 + Math.cos(th) * R * 0.55 - 0.03, Math.sin(a2) * R * Math.sin(th) * 0.98);
      const top = V(0, 1.2, 0), dir = tip.clone().sub(top), len = dir.length();
      const m = new THREE.Matrix4().compose(top.clone().addScaledVector(dir, 0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()), V(1, 1, 1));
      P.add(cap(0.012, len, 1, 4), def.frame, { m, d: 1 });
    }
    P.add(cap(0.022, 1.1, 2, 8), def.frame, { p: [0, 0.65, 0] });
    P.add(sph(0.07, 8, 6), 0xfacc15, { p: [0, 1.35, 0] });
    P.add(cone(0.035, 0.18, 8), 0xfacc15, { p: [0, 1.48, 0] });
    P.add(tor(0.07, 0.02, 5, 10, Math.PI), 0xfacc15, { p: [0.07, 0.12, 0], r: [0, 0, Math.PI] });
    P.add(sph(0.05, 8, 6), def.trim, { p: [0, 0.38, 0] });
  } else if (def.id === "bus_glider") {
    // Paper Blimp: a mini pickle airship with folded-paper wings
    const env = lathe([[0, -0.75], [0.22, -0.6], [0.36, -0.3], [0.42, 0.05], [0.38, 0.4], [0.24, 0.66], [0, 0.78]], 14);
    P.add(env, def.canopy, { p: [0, 0.95, 0], r: [-Math.PI / 2, 0, 0], grad: [0.8, 1.05, 0.6, 1.3] });
    for (const z of [-0.35, 0, 0.35]) P.add(tor(0.41 - Math.abs(z) * 0.25, 0.018, 4, 18), dark(def.canopy, 0.7), { p: [0, 0.95, z] });
    for (const [x, y, z] of [[0.3, 1.15, -0.2], [-0.28, 1.1, 0.25], [0.0, 1.33, 0.05], [-0.33, 0.9, -0.3], [0.35, 0.85, 0.3]]) P.add(sph(0.045, 6, 5), mix(def.canopy, 0xffffff, 0.25), { p: [x, y, z], d: 1 });
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) P.add(extrudeShape([[0, 0], [0.28, 0.05], [0.3, 0.22], [0.05, 0.12]], 0.02, 0.006), def.trim, { p: [0, 0.95, 0.62], r: [0, -Math.PI / 2, r, "ZYX"] });
    P.add(sbox(0.22, 0.12, 0.42, 0.4, 8, 6), def.trim, { p: [0, 0.5, 0] });
    for (const sx of [-1, 1]) {
      D.add(extrudeShape([[0, 0.45], [1.25, 0.2], [1.5, -0.3], [1.3, -0.5], [0.1, -0.55]], 0.025, 0.008), 0xf8fafc, { p: [sx * 0.3, 0.9, 0.1], r: [Math.PI / 2, sx > 0 ? 0 : Math.PI, sx * 0.14] });
      D.add(extrudeShape([[0.2, 0.2], [1.3, 0.02], [1.34, -0.08], [0.2, 0.1]], 0.035, 0.004), def.trim, { p: [sx * 0.3, 0.9, 0.1], r: [Math.PI / 2, sx > 0 ? 0 : Math.PI, sx * 0.14] });
      P.add(cap(0.014, 0.52, 1, 5), def.frame, { p: [sx * 0.12, 0.27, 0], r: [0, 0, sx * 0.2] });
    }
  } else {
    // Classic Wing: swept delta with trim stripes, keel tube and A-frame
    for (const sx of [-1, 1]) {
      // swept wing with a little dihedral; shape y -> -Z (apex forward)
      const wr = [-Math.PI / 2, 0, sx * 0.13, "ZXY"];
      D.add(extrudeShape([[0, 0.7], [0.5, 0.35], [1.65, -0.45], [1.6, -0.7], [1.0, -0.5], [0.5, -0.55], [0, -0.4]], 0.03, 0.01), def.canopy, { p: [0, 0.74, 0], r: wr, s: [sx, 1, 1] });
      D.add(extrudeShape([[0.12, 0.6], [1.6, -0.5], [1.6, -0.6], [0.12, 0.48]], 0.05, 0.004), def.trim, { p: [0, 0.74, 0], r: wr, s: [sx, 1, 1] });
      P.add(sbox(0.06, 0.24, 0.34, 0.4, 8, 6), def.trim, { p: [sx * 1.64, 0.97, 0.55], r: [0, 0, -sx * 0.1] });
      P.add(cap(0.018, 0.82, 1, 6), def.frame, { p: [sx * 0.19, 0.37, 0], r: [0, 0, -sx * 0.45] });
    }
    P.add(cap(0.03, 1.3, 2, 8), def.frame, { p: [0, 0.74, 0.0], r: [Math.PI / 2, 0, 0] });
    P.add(ell(0.08, 0.07, 0.16, 8, 6), def.trim, { p: [0, 0.74, -0.68] });
    P.add(sbox(0.03, 0.26, 0.3, 0.4, 6, 6), def.canopy, { p: [0, 0.86, 0.6], d: 1 });
  }
  const g = kitMesh(P, true);
  const parts = D.build();
  if (parts.toon) { const m = new THREE.Mesh(parts.toon, kitMats().toonDS); m.castShadow = true; g.add(m); }
  return g;
}

// ---------------------------------------------------------------------------------------------
// Builder's mallet prop for build mode (held in the right fist; internal key stays "blueprint")
function makeBlueprintProp() {
  return cachedProto("blueprint", () => {
    const P = new PartBuilder(null, true);
    P.add(cap(0.022, 0.3, 1, 8), 0xb7793f, { p: [0, 0.1, 0] });                       // wooden handle
    P.add(cyl(0.028, 0.028, 0.06, 8), 0x2f6f4f, { p: [0, -0.02, 0] });                 // green grip wrap
    P.add(sbox(0.17, 0.075, 0.075, 0.3, 6, 6), 0x8a96a8, { p: [0, 0.27, 0] });         // steel head
    P.add(sbox(0.035, 0.09, 0.09, 0.4, 4, 4), 0xfacc15, { p: [0.09, 0.27, 0] });       // yellow striking face
    P.add(sbox(0.035, 0.09, 0.09, 0.4, 4, 4), 0xfacc15, { p: [-0.09, 0.27, 0] });
    return kitMesh(P, true);
  });
}

// Stylised held / ground consumables (shield sip, flask, bandages, med kit, brine juice, keg)
function makeHealProp(healId) {
  return cachedProto("heal:" + healId, () => {
    const H = HEALS[healId] || HEALS.mini;
    const P = new PartBuilder(null, true);
    const col = new THREE.Color(H.color || "#38bdf8").getHex();
    if (healId === "chug") {
      P.add(lathe([[0, -0.17], [0.15, -0.17], [0.18, -0.08], [0.185, 0], [0.18, 0.08], [0.15, 0.17], [0, 0.17]], 14), 0x8a5a2b, {});
      for (const y of [-0.1, 0.1]) P.add(tor(0.182, 0.016, 4, 16), 0xfacc15, { p: [0, y, 0], r: [Math.PI / 2, 0, 0] });
      P.add(ell(0.11, 0.08, 0.02, 10, 8), 0x34d399, { p: [0, 0, -0.18], unlit: 1 });
      P.add(cyl(0.035, 0.04, 0.07, 8), 0xfacc15, { p: [0, 0.2, 0] });
    } else if (healId === "medkit") {
      P.add(sbox(0.32, 0.24, 0.13, 0.3, 10, 8), 0xf8fafc, {});
      P.add(sbox(0.14, 0.045, 0.02, 0.5, 6, 4), 0x22c55e, { p: [0, 0, -0.066], unlit: 1 });
      P.add(sbox(0.045, 0.14, 0.02, 0.5, 4, 6), 0x22c55e, { p: [0, 0, -0.066], unlit: 1 });
      P.add(tor(0.06, 0.014, 4, 10, Math.PI), 0xef4444, { p: [0, 0.12, 0] });
    } else if (healId === "bandage") {
      P.add(cyl(0.085, 0.085, 0.16, 14), 0xf8fafc, { r: [0, 0, Math.PI / 2] });
      P.add(tor(0.086, 0.012, 4, 14), 0xef4444, { r: [0, Math.PI / 2, 0] });
      P.add(sbox(0.08, 0.004, 0.06, 0.5, 4, 4), 0xf1f5f9, { p: [0, -0.07, -0.05], r: [0.5, 0, 0] });
    } else if (healId === "slurp") {
      P.add(lathe([[0, -0.11], [0.09, -0.11], [0.1, -0.05], [0.1, 0.07], [0.08, 0.1], [0, 0.1]], 12), 0x34d399, { unlit: 1 });
      P.add(cyl(0.085, 0.085, 0.045, 12), 0x94a3b8, { p: [0, 0.12, 0] });
      P.add(ell(0.06, 0.03, 0.02, 8, 6), 0xfacc15, { p: [0, 0.0, -0.1] });
    } else {
      const big = healId === "bigpot", r = big ? 0.13 : 0.09;
      P.add(sph(r, 12, 10), col, { unlit: 1 });
      P.add(sph(r * 0.35, 6, 5), 0xffffff, { p: [-r * 0.45, r * 0.45, -r * 0.6], unlit: 1 });
      P.add(cyl(r * 0.36, r * 0.46, r * 0.8, 10), mix(col, 0xffffff, 0.5), { p: [0, r * 1.15, 0] });
      P.add(cyl(r * 0.34, r * 0.3, r * 0.45, 8), 0x92400e, { p: [0, r * 1.65, 0] });
    }
    return kitMesh(P, true);
  });
}

// ---------------------------------------------------------------------------------------------
// Stylised CharacterRig
// One rigidly skinned toon mesh per character (parts are merged and bound to a 12-bone skeleton with
// rounded, overlapping joint ends so nothing gaps when limbs bend) + a shared-geometry outline hull +
// a small unlit face/glow mesh. Geometry is cached per skin & LOD and shared by every rig.
const BONES = ["hips", "spine", "head", "eyes", "armL", "foreL", "armR", "foreR", "legL", "shinL", "legR", "shinR"];
const BI = {}; BONES.forEach((n, i) => (BI[n] = i));
// stylised proportions: big head (HEAD_S scales every head/eyes-bone part about the neck), short sturdy legs
const HIP_Y = 0.89, SH_X = 0.235, SH_Y = 0.41, UPPER = 0.27, GRIP = 0.3, THIGH = 0.4, EYE_Y = 0.205, EYE_Z = -0.142, HEAD_S = 1.2, NECK_Y = 0.48;
function makeBones() {
  const b = {};
  for (const n of BONES) { b[n] = new THREE.Bone(); b[n].name = n; }
  b.hips.position.set(0, HIP_Y, 0);
  b.spine.position.set(0, 0.05, 0); b.hips.add(b.spine);
  b.head.position.set(0, NECK_Y, 0); b.spine.add(b.head);
  b.eyes.position.set(0, EYE_Y * HEAD_S, EYE_Z * HEAD_S); b.head.add(b.eyes);
  for (const [s, sx] of [["L", -1], ["R", 1]]) {
    b["arm" + s].position.set(sx * SH_X, SH_Y, 0); b.spine.add(b["arm" + s]);
    b["fore" + s].position.set(0, -UPPER, 0); b["arm" + s].add(b["fore" + s]);
    b["leg" + s].position.set(sx * 0.1, -0.03, 0); b.hips.add(b["leg" + s]);
    b["shin" + s].position.set(0, -THIGH, 0); b["leg" + s].add(b["shin" + s]);
  }
  return b;
}
let _bind = null;
function bindPose() {
  if (_bind) return _bind;
  const b = makeBones(), root = new THREE.Group();
  root.add(b.hips); root.updateMatrixWorld(true);
  const mats = BONES.map((n) => b[n].matrixWorld.clone());
  _bind = { mats, inverses: mats.map((m) => m.clone().invert()) };
  return _bind;
}

// --- per-skin looks ---------------------------------------------------------------------------
const C_ = (h) => new THREE.Color(h);
const mix = (a, b, t) => C_(a).lerp(C_(b), t).getHex();
const dark = (h, k) => C_(h).multiplyScalar(k).getHex();
const SKIN_LOOK = {
  classic:        { shirt: 0x2f8fb8, sleeve: 0x2f8fb8, fore: "skin", vest: 0x4b4b55, pants: 0x34425a, glove: 0x2b2b30, boot: 0x6b4226, sole: 0x2a211c, pad: 0x3f3f46, belt: 0x3a2a1e, buckle: 0xe8b84a, iris: 0x3b2a1a },
  pickle_trooper: { shirt: 0x3fae5a, sleeve: 0x3fae5a, fore: "skin", vest: 0x1f6f38, pants: 0x4d6b2a, glove: 0x1f2a1f, boot: 0x23272b, sole: 0x111315, pad: 0x1f6f38, belt: 0x5b4024, buckle: 0xd9b54a, iris: 0x1d3a1d },
  raptor:         { shirt: 0x12809e, sleeve: 0x12809e, fore: 0x12809e, vest: null, pants: 0x3a4a5c, glove: 0x6b4a2e, boot: 0x7a4b2a, sole: 0x2a1f18, pad: 0x6b4a2e, belt: 0x4a3423, buckle: 0xd9d9d9, iris: 0x2a1c12 },
  drift:          { shirt: 0x7c3aed, sleeve: 0x7c3aed, fore: 0x7c3aed, vest: null, pants: 0x2e1a5e, glove: 0x1e1b3a, boot: 0xf2f4f8, sole: 0x22d3ee, pad: 0x22d3ee, belt: 0x1e1b3a, buckle: 0x22d3ee, iris: 0x0f172a },
  black_knight:   { shirt: 0x4a5566, sleeve: 0x4a5566, fore: 0xb8c4d2, vest: 0xb8c4d2, pants: 0x3a4250, glove: 0xb8c4d2, boot: 0xa9b5c4, sole: 0x2a2f38, pad: 0xc9d3df, belt: 0x5b3a1e, buckle: 0xe8c34a, iris: 0x0f172a },
  nyx:            { shirt: 0x5b21b6, sleeve: 0x211d2e, fore: "skin", vest: 0x211d2e, pants: 0x232030, glove: 0x1a1724, boot: 0x1d1a26, sole: 0x0d0c12, pad: 0x1d1a28, belt: 0x0f0e14, buckle: 0xd4d8e0, iris: 0x7c3aed, fem: 1 },
  sunny:          { shirt: 0xdc2626, sleeve: 0x1e224e, fore: 0x1e224e, vest: null, pants: 0xdc2626, glove: "skin", boot: 0xdc2626, sole: 0xf8fafc, pad: 0x1e224e, belt: 0xfacc15, buckle: 0xfef08a, iris: 0x0284c7, fem: 1, curvy: 1, shorts: 1 },
  omega:          { shirt: 0xfacc15, sleeve: 0xfacc15, fore: 0x252d3b, vest: 0x252d3b, pants: 0x252d3b, glove: 0x1a1f29, boot: 0xfacc15, sole: 0x1a1f29, pad: 0xfacc15, belt: 0x1a1f29, buckle: 0x38bdf8, iris: 0x0f172a }
};

function buildSkinGeometry(s, hi) {
  const bind = bindPose().mats;
  const P = new PartBuilder(bind, hi, { [BI.head]: HEAD_S, [BI.eyes]: HEAD_S });
  const L = SKIN_LOOK[s.id] || SKIN_LOOK.classic;
  const q = (n) => (hi ? n : Math.max(4, Math.round(n * 0.5)));
  const skin = s.skin, hair = s.hair;
  const col = (v) => (v === "skin" ? skin : v);
  const id = s.id;
  const armoured = id === "black_knight";
  const bulk = armoured ? 1.06 : 1;
  const fem = !!L.fem, curvy = !!L.curvy;

  // ---- pelvis, belt ----
  if (curvy) {
    // contoured hourglass hips & sculpted rounded athletic glutes (+Z rear)
    P.add(ell(0.180, 0.124, 0.130, q(14), q(10)), L.pants, { bone: BI.hips, p: [0, -0.036, 0.020], grad: [0.86, 1.04, -0.14, 0.05] });
    P.pair((sx) => [ell(0.112, 0.118, 0.116, q(14), q(10)), L.pants, { bone: BI.hips, p: [sx * 0.076, -0.048, 0.078], r: [0.18, sx * 0.16, -sx * 0.06], grad: [0.84, 1.04, -0.15, 0.04] }]);
    // snug tilted golden lifeguard waist belt + front clasp
    P.add(tor(0.158, 0.017, 5, q(16)), L.belt, { bone: BI.hips, p: [0, 0.046, 0.018], r: [Math.PI / 2 + 0.12, 0, -0.09], s: [1.16, 1.00, 1] });
    P.add(sbox(0.056, 0.036, 0.020, 0.42, 8, 6), L.buckle, { bone: BI.hips, p: [-0.018, 0.050, -0.140], r: [0.06, 0.14, -0.09], d: 1 });
  } else {
    P.add(ell(0.165 * bulk, 0.125, 0.125, q(10), q(7)), L.pants, { bone: BI.hips, p: [0, -0.03, 0] });
    P.add(tor(0.152, 0.024, 4, q(12)), L.belt, { bone: BI.hips, p: [0, 0.045, 0], r: [Math.PI / 2, 0, 0], s: [1.13 * bulk, 0.84, 1] });
    P.add(sbox(0.07, 0.05, 0.025, 0.4, 8, 6), L.buckle, { bone: BI.hips, p: [0, 0.045, -0.13], d: 1 });
  }

  // ---- torso ----
  // fem / curvy shape options: hourglass pinched waist and tailored shoulders on the same skeleton
  const torsoProf = curvy
    ? [[0, -0.08], [0.154, -0.06], [0.124, 0.01], [0.105, 0.08], [0.118, 0.16], [0.156, 0.25], [0.164, 0.34], [0.140, 0.425], [0.080, 0.48], [0, 0.5]]
    : fem
      ? [[0, -0.07], [0.132, -0.05], [0.14, 0.04], [0.15, 0.15], [0.172, 0.27], [0.172, 0.35], [0.146, 0.425], [0.088, 0.48], [0, 0.5]]
      : [[0, -0.07], [0.138, -0.05], [0.152, 0.04], [0.168, 0.16], [0.188, 0.27], [0.183, 0.35], [0.152, 0.425], [0.09, 0.48], [0, 0.5]];
  P.add(lathe(torsoProf, q(curvy ? 16 : 12), (curvy ? 1.11 : fem ? 1.1 : 1.17) * bulk, 0.74), L.shirt, { bone: BI.spine, grad: [0.84, 1.02, -0.05, 0.32] });
  if (curvy) {
    // smooth sculpted athletic bust contour inside the fitted rashguard (-Z front)
    P.pair((sx) => [ell(0.073, 0.072, 0.070, q(12), q(8)), L.shirt, { bone: BI.spine, p: [sx * 0.058, 0.258, -0.082], r: [0.16, -sx * 0.15, 0], grad: [0.89, 1.04, 0.18, 0.34] }]);
  }
  P.add(limb(curvy ? 0.064 : 0.074, curvy ? 0.072 : 0.08, 0.12, q(8), 1), skin, { bone: BI.spine, p: [0, NECK_Y + 0.07, 0.0] });
  if (L.vest) {
    const vp = fem ? [[0.15, 0.08], [0.158, 0.15], [0.182, 0.27], [0.181, 0.35], [0.156, 0.41]] : [[0.168, 0.08], [0.176, 0.15], [0.198, 0.27], [0.193, 0.35], [0.165, 0.415]];
    if (id === "classic" || id === "pickle_trooper" || fem) {
      // open-front utility vest (shirt shows through the gap) with a turned collar edge
      const g = new THREE.LatheGeometry(vp.map(([r, y]) => new THREE.Vector2(r, y)), q(12), Math.PI + 0.25, Math.PI * 2 - 0.5).scale(fem ? 1.1 : 1.18, 1, 0.8);
      P.add(g, L.vest, { bone: BI.spine });
      P.pair((sx) => [sbox(0.022, 0.3, 0.03, 0.5, 4, 6), dark(L.vest, 0.8), { bone: BI.spine, p: [sx * 0.056, 0.245, -0.152], r: [0.06, -sx * 0.3, 0], d: 1 }]);
    } else P.add(lathe(vp, q(12), 1.18 * bulk, 0.8), L.vest, { bone: BI.spine });
  }

  // ---- arms ----
  for (const [side, sx] of [["L", -1], ["R", 1]]) {
    const arm = BI["arm" + side], fore = BI["fore" + side];
    const shCol = curvy ? L.shirt : L.sleeve;
    const armR = curvy ? 0.056 : 0.066 * bulk, elR = curvy ? 0.047 : 0.057, wrR = curvy ? 0.041 : 0.05;
    P.add(ell((curvy ? 0.062 : 0.083) * bulk, curvy ? 0.062 : 0.078, (curvy ? 0.062 : 0.083), q(8), q(6)), shCol, { bone: arm, p: [sx * (curvy ? 0.002 : 0.008), curvy ? -0.006 : -0.01, 0] });
    P.add(limb(armR, elR, UPPER, q(9), 2), L.sleeve, { bone: arm });
    P.add(limb(elR, wrR, 0.22, q(9), 2), col(L.fore), { bone: fore });
    // glove / wrist cuff + hand + thumb
    P.add(limb(curvy ? 0.048 : 0.062, curvy ? 0.050 : 0.066, 0.045, q(8), 1), curvy ? L.shirt : col(L.glove), { bone: fore, p: [0, -0.18, 0] });
    P.add(sbox(curvy ? 0.094 : 0.114, curvy ? 0.106 : 0.126, curvy ? 0.092 : 0.11, 0.42, q(8), q(6)), col(L.glove), { bone: fore, p: [0, -GRIP, -0.004] });
    P.add(cap(curvy ? 0.022 : 0.027, 0.04, 1, 5), col(L.glove), { bone: fore, p: [-sx * 0.036, -0.27, -0.048], r: [0.7, 0, sx * 0.4], d: 1 });
  }

  // ---- legs ----
  for (const [side, sx] of [["L", -1], ["R", 1]]) {
    const leg = BI["leg" + side], shin = BI["shin" + side];
    if (L.shorts) {
      // fitted athletic shorts + navy hem trim + smooth bare sun-kissed legs + sporty socks & sneakers
      P.add(limb(0.100, 0.082, 0.145, q(14), 2), L.pants, { bone: leg, p: [0, 0.005, 0], grad: [0.88, 1.03, -0.14, 0.02] });
      P.add(tor(0.082, 0.010, 4, q(14)), L.sleeve, { bone: leg, p: [0, -0.142, 0], r: [Math.PI / 2, 0, 0] });
      P.add(limb(0.081, 0.062, THIGH - 0.135, q(14), 2), skin, { bone: leg, p: [0, -0.135, 0], grad: [0.94, 1.03, -0.4, -0.13] });
      P.add(limb(0.062, 0.046, 0.25, q(14), 2), skin, { bone: shin });
      P.add(ell(0.056, 0.095, 0.060, q(10), q(6)), skin, { bone: shin, p: [0, -0.11, 0.014], d: 1 });
      // crisp white crew socks with red/navy athletic stripes
      P.add(limb(0.053, 0.051, 0.09, q(12), 1), 0xf8fafc, { bone: shin, p: [0, -0.23, 0] });
      P.add(tor(0.054, 0.0055, 4, q(12)), L.pants, { bone: shin, p: [0, -0.242, 0], r: [Math.PI / 2, 0, 0], d: 1 });
      P.add(tor(0.053, 0.005, 4, q(12)), L.sleeve, { bone: shin, p: [0, -0.262, 0], r: [Math.PI / 2, 0, 0], d: 1 });
      // sleek crimson & white sporty sneakers
      P.add(sbox(0.122, 0.102, 0.235, 0.38, q(8), q(5)), L.boot, { bone: shin, p: [0, -0.395, -0.048] });
      P.add(ell(0.058, 0.042, 0.066, q(8), q(5)), 0xf8fafc, { bone: shin, p: [0, -0.404, -0.135], d: 1 });
      P.add(sbox(0.072, 0.022, 0.08, 0.5, 6, 4), 0xf8fafc, { bone: shin, p: [0, -0.346, -0.088], r: [0.35, 0, 0], d: 1 });
      P.add(sbox(0.132, 0.044, 0.25, 0.34, q(6), 4), L.sole, { bone: shin, p: [0, -0.438, -0.048] });
    } else {
      P.add(limb(0.09 * bulk, 0.07, THIGH, q(9), 2), L.pants, { bone: leg });
      P.add(limb(0.07, 0.06, 0.31, q(8), 2), L.pants, { bone: shin });
      P.add(sbox(0.105, 0.115, 0.05, 0.4, 6, 4), L.pad, { bone: shin, p: [0, -0.015, -0.064], d: armoured ? 0 : 1 });
      // chunky boot: cuffed shaft + rounded toe box + sole
      P.add(limb(0.074, 0.078, 0.12, q(8), 1), L.boot, { bone: shin, p: [0, -0.245, 0] });
      P.add(sbox(0.14, 0.12, 0.26, 0.36, q(8), q(5)), L.boot, { bone: shin, p: [0, -0.392, -0.052] });
      P.add(sbox(0.15, 0.045, 0.272, 0.3, q(6), 4), L.sole, { bone: shin, p: [0, -0.437, -0.052] });
    }
  }

  // ---- head ----
  const helmetFull = s.helmet === "knight" || s.helmet === "visor";
  const masked = s.helmet === "kitsune";
  const femFace = id === "nyx" || id === "sunny";
  if (!helmetFull) {
    if (id === "pickle_trooper") {
      P.add(ell(0.152, 0.205, 0.148, q(12), q(10)), skin, { bone: BI.head, p: [0, 0.205, 0.004], grad: [0.86, 1.04, 0.0, 0.4] });
      // pickle bumps
      if (hi) {
        const bumps = [[0.13, 0.28, -0.04], [-0.12, 0.31, 0.02], [0.1, 0.12, 0.06], [-0.13, 0.15, -0.05], [0.04, 0.36, 0.1], [-0.06, 0.08, 0.1], [0.14, 0.2, 0.06], [-0.1, 0.25, 0.1], [0.09, 0.08, -0.1], [-0.08, 0.06, -0.1]];
        for (const [x, y, z] of bumps) {
          const n = new THREE.Vector3(x / 0.152, (y - 0.205) / 0.205, z / 0.148).normalize();
          P.add(sph(0.019, 5, 3), dark(skin, 0.78), { bone: BI.head, p: [n.x * 0.15, 0.205 + n.y * 0.2, n.z * 0.146] });
        }
      }
    } else {
      // one smooth lathed head: round cranium, full cheeks, soft chin (no seams in front)
      P.add(lathe(fem ? HEAD_PROF_F : HEAD_PROF, q(masked ? 10 : 16), 1, 0.97), masked ? 0x2a1650 : skin, { bone: BI.head, grad: [0.9, 1.03, 0.04, 0.3] });
      if (!masked) P.pair((sx) => [ell(0.03, 0.045, 0.024, 7, 5), skin, { bone: BI.head, p: [sx * 0.163, 0.19, 0.016], r: [0, 0, -sx * 0.15], d: 1 }]);
    }
    if (!masked && s.helmet !== "mask") {
      // cute nose (subtle unlit nose for Sunny so toon outline never draws a heavy dark ring on her face)
      if (id === "sunny") P.add(ell(0.012, 0.007, 0.005, 7, 4), mix(skin, 0x9a4d2c, 0.22), { bone: BI.head, p: [0, 0.148, -0.159], unlit: 1 });
      else P.add(ell(0.019, 0.015, 0.016, 7, 5), mix(skin, 0xc2410c, 0.1), { bone: BI.head, p: [0, 0.15, -0.162] });
      if (femFace) P.pair((sx) => [ell(0.026, 0.013, 0.003, 7, 4), mix(skin, id === "sunny" ? 0xfb7185 : 0xff5d73, 0.30), { bone: BI.head, p: [sx * 0.098, 0.136, -0.121], r: [0, -sx * 0.72, 0], unlit: 1, d: 1 }]);
      else if (id !== "pickle_trooper") P.pair((sx) => [ell(0.03, 0.017, 0.01, 7, 4), mix(skin, 0xff5d73, 0.42), { bone: BI.head, p: [sx * 0.104, 0.142, -0.118], r: [0, -sx * 0.72, 0], d: 1 }]);
    }
  }

  // ---- face (unlit; eyeballs ride the "eyes" bone so they can blink) ----
  if (!helmetFull && !masked) {
    // big glossy cartoon eyes: white, coloured iris, pupil, two highlights and a lash line (all squash on blink)
    const ES = id === "sunny" ? [0.92, 0.72, 1] : femFace ? [0.91, 0.78, 1] : null;
    for (const sx of [-1, 1]) {
      const ry = -sx * 0.36;
      P.add(hemi(0.043, 0.056, 0.02, q(10), q(6)), 0xfbfaf5, { bone: BI.eyes, p: [sx * 0.064, 0, 0], r: [0, ry, 0], unlit: 1, s: ES });
      P.add(hemi(0.029, 0.037, 0.012, q(8), q(5)), L.iris, { bone: BI.eyes, p: [sx * 0.06, -0.006, -0.0165], r: [0, ry, 0], unlit: 1, s: ES });
      P.add(hemi(0.016, 0.021, 0.008, 6, 4), 0x0b0b10, { bone: BI.eyes, p: [sx * 0.059, -0.007, -0.0232], r: [0, ry, 0], unlit: 1, s: ES });
      P.add(hemi(0.0105, 0.0105, 0.006, 6, 4), 0xffffff, { bone: BI.eyes, p: [sx * 0.06 + 0.011, 0.010, -0.0305], unlit: 1 });
      P.add(hemi(0.0055, 0.0055, 0.004, 5, 3), 0xffffff, { bone: BI.eyes, p: [sx * 0.06 - 0.009, -0.018, -0.0295], unlit: 1, d: 1, s: ES });
      P.add(tor(0.046, 0.0065, 3, q(7), Math.PI * 0.78), 0x1c1414, { bone: BI.eyes, p: [sx * 0.064, 0.004, -0.004], r: [0, ry, Math.PI * 0.11], s: femFace ? [0.92, 0.90, 1] : [1, 1.18, 1], unlit: 1 });
      const browY = id === "pickle_trooper" ? 0.285 : 0.278;
      if (femFace) {
        const browC = id === "sunny" ? 0x8a5b28 : 0x1a1220;
        const bHi = id === "sunny" ? 0.288 : 0.302;
        // thin, softly arched brows
        P.add(sbox(0.034, 0.008, 0.012, 0.55, 5, 3), browC, { bone: BI.head, p: [sx * 0.048, bHi, -0.151], r: [0.18, -sx * 0.26, -sx * 0.2], unlit: 1 });
        P.add(sbox(0.036, 0.008, 0.012, 0.55, 5, 3), browC, { bone: BI.head, p: [sx * 0.086, bHi + 0.004, -0.144], r: [0.18, -sx * 0.5, sx * 0.22], unlit: 1 });
      } else P.add(sbox(0.07, 0.022, 0.014, 0.55, 7, 4), dark(hair, 0.72), { bone: BI.head, p: [sx * 0.066, browY, -0.148], r: [0.18, -sx * 0.34, sx * 0.14], unlit: 1 });
    }
    if (femFace) {
      const liner = id === "sunny" ? 0x241714 : 0x120d18;
      const shadow = id === "sunny" ? 0xf59e8b : 0x7c3aed;
      for (const sx of [-1, 1]) {
        P.add(sbox(0.04, 0.009, 0.012, 0.5, 6, 3), liner, { bone: BI.eyes, p: [sx * 0.112, 0.024, -0.012], r: [0, -sx * 0.55, sx * 0.5], unlit: 1 });
        P.add(sbox(0.03, 0.008, 0.01, 0.5, 5, 3), liner, { bone: BI.eyes, p: [sx * 0.032, 0.052, -0.012], r: [0, -sx * 0.3, -sx * 0.25], unlit: 1, d: 1 });
        P.add(ell(0.03, 0.008, 0.008, 6, 3), shadow, { bone: BI.eyes, p: [sx * 0.07, 0.044, -0.006], r: [0, -sx * 0.36, 0], unlit: 1, d: 1 });
      }
      if (id === "sunny") {
        // glossy coral-rose lips with a warm confident beach smile
        P.add(ell(0.032, 0.011, 0.008, 8, 4), 0xe14968, { bone: BI.head, p: [0, 0.105, -0.147], r: [-0.3, 0, 0], unlit: 1 });
        P.add(ell(0.014, 0.004, 0.005, 6, 3), 0xffa8bc, { bone: BI.head, p: [0.004, 0.101, -0.153], r: [-0.3, 0, 0], unlit: 1, d: 1 });
        P.add(sbox(0.044, 0.0038, 0.008, 0.5, 6, 3), 0x8f1d38, { bone: BI.head, p: [0, 0.109, -0.150], r: [-0.3, 0, 0], unlit: 1 });
      } else {
        P.add(ell(0.028, 0.009, 0.007, 8, 4), 0x6b2a6e, { bone: BI.head, p: [0, 0.106, -0.147], r: [-0.3, 0, 0], unlit: 1 });
        P.add(sbox(0.04, 0.004, 0.008, 0.5, 6, 3), 0x2c0f33, { bone: BI.head, p: [0, 0.111, -0.15], r: [-0.3, 0, 0], unlit: 1 });
      }
    } else if (s.helmet !== "mask") {
      // open grin: dark mouth, tongue and a lip-line for a friendly, readable expression
      const grin = new THREE.SphereGeometry(1, q(10), 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.038, 0.027, 0.01);
      P.add(grin, 0x4a1418, { bone: BI.head, p: [0, 0.112, -0.141], r: [-0.3, 0, 0], unlit: 1 });
      P.add(ell(0.02, 0.008, 0.006, 6, 4), 0xe1576a, { bone: BI.head, p: [0, 0.094, -0.146], r: [-0.3, 0, 0], unlit: 1, d: 1 });
      P.add(sbox(0.054, 0.009, 0.008, 0.5, 6, 3), 0xfff8f0, { bone: BI.head, p: [0, 0.107, -0.148], r: [-0.3, 0, 0], unlit: 1, d: 1 });
    }
  }

  // ---- hair / helmets / masks ----
  if (id === "classic") {
    P.add(ell(0.176, 0.14, 0.175, q(12), q(8)), hair, { bone: BI.head, p: [0, 0.27, 0.035] });
    P.add(ell(0.16, 0.13, 0.12, q(8), q(6)), hair, { bone: BI.head, p: [0, 0.18, 0.075] });
    const tufts = [[-0.085, 0.355, -0.1, -0.55, 0.25, 0.2], [0.0, 0.38, -0.12, -0.7, 0, 0], [0.085, 0.36, -0.1, -0.55, -0.3, -0.25], [0.14, 0.3, -0.06, -0.2, -0.5, -0.6], [-0.14, 0.3, -0.05, -0.2, 0.5, 0.6], [0.04, 0.4, 0.02, -0.3, 0, -0.2]];
    for (const [x, y, z, rx, ry, rz] of tufts) P.add(ell(0.06, 0.05, 0.115, q(6), q(4)), hair, { bone: BI.head, p: [x, y, z], r: [rx, ry, rz] });
    // orange neckerchief
    P.add(tor(0.088, 0.032, 5, q(12)), 0xf97316, { bone: BI.spine, p: [0, 0.47, -0.005], r: [Math.PI / 2 + 0.25, 0, 0], s: [1.1, 1, 0.95] });
    P.add(cone(0.06, 0.09, q(8)), 0xf97316, { bone: BI.spine, p: [0, 0.42, -0.105], r: [-0.3, 0, Math.PI], s: [1, 1, 0.45] });
  } else if (id === "pickle_trooper") {
    // beret + badge
    P.add(ell(0.175, 0.06, 0.175, q(12), q(6)), s.secondary, { bone: BI.head, p: [0.025, 0.385, 0.01], r: [0.1, 0, -0.28] });
    P.add(tor(0.148, 0.02, 4, q(16)), dark(s.secondary, 0.75), { bone: BI.head, p: [0.0, 0.365, 0.005], r: [Math.PI / 2 + 0.1, 0, -0.2] });
    P.add(sbox(0.045, 0.05, 0.02, 0.5, 6, 6), 0xfacc15, { bone: BI.head, p: [-0.075, 0.37, -0.142], r: [-0.2, 0.4, 0] });
    P.add(sph(0.02, 6, 5), dark(s.secondary, 0.8), { bone: BI.head, p: [0.04, 0.44, 0.02], d: 1 });
    // bandolier with brass shells
    P.add(tor(0.205, 0.022, 3, q(16)), 0x6b4a26, { bone: BI.spine, p: [0, 0.24, 0], r: [Math.PI / 2, 0.75, 0], s: [1.08, 1, 0.78] });
    if (hi) for (let i = 0; i < 5; i++) {
      const a = -0.5 + i * 0.25;
      P.add(cyl(0.012, 0.012, 0.042, 5), 0xe5b84a, { bone: BI.spine, p: [Math.sin(a) * 0.17 - 0.0, 0.24 + Math.sin(a) * 0.16, -0.16], r: [0, 0, 0.75] });
    }
    P.add(sbox(0.07, 0.08, 0.045, 0.45, 8, 6), 0x2c5a2e, { bone: BI.spine, p: [-0.09, 0.16, -0.16], d: 1 });
    P.add(sbox(0.07, 0.08, 0.045, 0.45, 8, 6), 0x2c5a2e, { bone: BI.spine, p: [0.09, 0.16, -0.16], d: 1 });
  } else if (id === "raptor") {
    // leather flight cap with ear flaps, goggles up on the forehead, white scarf-mask and collar
    const cap_ = 0x3b2a22;
    P.add(ell(0.178, 0.15, 0.176, q(14), q(10)), cap_, { bone: BI.head, p: [0, 0.255, 0.02] });
    P.pair((sx) => [ell(0.026, 0.068, 0.05, 8, 6), cap_, { bone: BI.head, p: [sx * 0.162, 0.17, 0.03], r: [0, 0, sx * 0.06] }]);
    P.pair((sx) => [sph(0.012, 5, 4), 0xd4a24c, { bone: BI.head, p: [sx * 0.186, 0.17, 0.03], d: 1 }]);
    P.add(band(0.18, 0.016, Math.PI * 1.1, 4, q(14)), 0x2a2a2a, { bone: BI.head, p: [0, 0.29, 0.02], r: [-0.18, 0, 0] });
    for (const sx of [-1, 1]) {
      P.add(cyl(0.042, 0.046, 0.04, q(10)), 0x3a3a3a, { bone: BI.head, p: [sx * 0.06, 0.305, -0.158], r: [Math.PI / 2 - 0.45, 0, 0] });
      P.add(ell(0.032, 0.032, 0.012, 8, 6), 0x7dd3fc, { bone: BI.head, p: [sx * 0.06, 0.312, -0.177], r: [-0.45, 0, 0], unlit: 1 });
    }
    P.add(ell(0.152, 0.088, 0.142, q(12), q(8)), s.secondary, { bone: BI.head, p: [0, 0.105, -0.03] });
    P.add(sph(0.012, 5, 4), dark(s.secondary, 0.85), { bone: BI.head, p: [0, 0.13, -0.17], d: 1 });
    P.add(tor(0.1, 0.045, 6, q(14)), 0xf1f5f9, { bone: BI.spine, p: [0, 0.47, 0.0], r: [Math.PI / 2 + 0.2, 0, 0], s: [1.15, 1, 1] });
    // scarf tails & satchel
    P.add(ell(0.05, 0.12, 0.022, 8, 6), 0xf1f5f9, { bone: BI.spine, p: [0.05, 0.36, 0.15], r: [0.5, 0.1, 0.25] });
    P.add(ell(0.045, 0.1, 0.02, 8, 6), 0xe2e8f0, { bone: BI.spine, p: [-0.02, 0.33, 0.16], r: [0.6, -0.1, -0.15] });
    P.add(tor(0.21, 0.016, 3, q(16)), 0x4a3423, { bone: BI.spine, p: [0, 0.22, 0], r: [Math.PI / 2, -0.8, 0], s: [1.08, 1, 0.76] });
    P.add(sbox(0.19, 0.15, 0.075, 0.35, q(10), q(8)), s.bling, { bone: BI.hips, p: [0.16, -0.02, 0.07], r: [0, -0.5, 0] });
    P.add(sbox(0.2, 0.06, 0.08, 0.35, q(8), 6), dark(s.bling, 0.75), { bone: BI.hips, p: [0.16, 0.045, 0.07], r: [0, -0.5, 0], d: 1 });
    // jacket trim
    P.add(lathe([[0.17, -0.07], [0.172, -0.02]], q(14), 1.18, 0.78), 0xf1f5f9, { bone: BI.spine });
  } else if (id === "drift") {
    // hood with face opening, generic fox mask, ears, cyan tufts, drawstrings, fox-tail charm
    const pri = s.primary, cy = s.secondary;
    const hood = new THREE.SphereGeometry(0.192, q(14), q(10), -Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, Math.PI * 0.82);
    P.add(hood, pri, { bone: BI.head, p: [0, 0.2, 0.012], s: [1, 1.04, 1] });
    P.add(ell(0.152, 0.172, 0.09, q(12), q(10)), 0xf8fafc, { bone: BI.head, p: [0, 0.21, -0.1] });
    P.add(lathe([[0, 0], [0.014, 0.006], [0.032, 0.04], [0.052, 0.1], [0.06, 0.14], [0, 0.15]], q(10), 1, 0.78), 0xf8fafc, { bone: BI.head, p: [0, 0.135, -0.3], r: [Math.PI / 2 - 0.1, 0, 0] });
    P.add(ell(0.017, 0.012, 0.012, 6, 4), 0x18181b, { bone: BI.head, p: [0, 0.137, -0.3], unlit: 1 });
    for (const sx of [-1, 1]) {
      P.add(ell(0.042, 0.011, 0.012, 8, 4), cy, { bone: BI.head, p: [sx * 0.06, 0.215, -0.185], r: [0, -sx * 0.35, sx * 0.28], unlit: 1 });
      P.add(ell(0.035, 0.007, 0.01, 6, 4), cy, { bone: BI.head, p: [sx * 0.095, 0.155, -0.16], r: [0, -sx * 0.6, -sx * 0.4], unlit: 1, d: 1 });
      P.add(ell(0.035, 0.007, 0.01, 6, 4), 0xf472b6, { bone: BI.head, p: [sx * 0.1, 0.135, -0.155], r: [0, -sx * 0.6, -sx * 0.25], unlit: 1, d: 1 });
      P.add(cone(0.065, 0.15, q(8)), pri, { bone: BI.head, p: [sx * 0.1, 0.385, 0.0], r: [0.1, 0, -sx * 0.32], s: [1, 1, 0.6] });
      P.add(cone(0.038, 0.09, 6), cy, { bone: BI.head, p: [sx * 0.098, 0.375, -0.028], r: [0.1, 0, -sx * 0.32], s: [1, 1, 0.4], unlit: 1, d: 1 });
      P.add(ell(0.03, 0.05, 0.03, 6, 5), cy, { bone: BI.head, p: [sx * 0.14, 0.27, -0.11], r: [0.4, 0, sx * 0.5] });
      P.add(cap(0.008, 0.07, 2, 4), 0xe2e8f0, { bone: BI.spine, p: [sx * 0.045, 0.39, -0.15], r: [0.12, 0, 0], d: 1 });
    }
    P.add(sbox(0.012, 0.36, 0.015, 0.5, 4, 6), cy, { bone: BI.spine, p: [0, 0.2, -0.143], r: [0.05, 0, 0], unlit: 1 });
    // neon side stripes on legs & sleeves
    for (const [side, sx] of [["L", -1], ["R", 1]]) {
      P.add(sbox(0.012, 0.34, 0.03, 0.5, 4, 6), cy, { bone: BI["leg" + side], p: [sx * 0.083, -0.2, 0], unlit: 1 });
      P.add(sbox(0.012, 0.2, 0.03, 0.5, 4, 6), cy, { bone: BI["arm" + side], p: [sx * 0.064, -0.13, 0], unlit: 1 });
    }
    // fox tail charm
    P.add(ell(0.065, 0.13, 0.065, q(10), q(8)), mix(pri, 0xffffff, 0.15), { bone: BI.hips, p: [0, -0.05, 0.17], r: [0.9, 0, 0] });
    P.add(ell(0.05, 0.07, 0.05, 8, 6), 0xf8fafc, { bone: BI.hips, p: [0, -0.14, 0.255], r: [1.1, 0, 0] });
  } else if (id === "black_knight") {
    const steel = s.primary, green = s.secondary;
    P.add(ell(0.186, 0.2, 0.188, q(14), q(10)), steel, { bone: BI.head, p: [0, 0.215, 0.0], grad: [0.8, 1.05, 0.0, 0.4] });
    // bevelled face plate with a dark eye-slit (glowing brine-green) and a nose ridge
    P.add(sbox(0.27, 0.25, 0.16, 0.38, q(10), q(8)), mix(steel, 0xffffff, 0.12), { bone: BI.head, p: [0, 0.165, -0.085], r: [-0.06, 0, 0] });
    P.add(sbox(0.24, 0.045, 0.06, 0.4, q(10), 6), 0x18202b, { bone: BI.head, p: [0, 0.225, -0.152] });
    P.add(sbox(0.2, 0.016, 0.03, 0.5, 8, 4), 0x4ade80, { bone: BI.head, p: [0, 0.226, -0.178], unlit: 1 });
    P.add(sbox(0.035, 0.17, 0.05, 0.5, 6, 6), dark(steel, 0.9), { bone: BI.head, p: [0, 0.13, -0.17], r: [-0.06, 0, 0] });
    if (hi) for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) P.add(sph(0.011, 4, 3), 0x18202b, { bone: BI.head, p: [sx * (0.06 + i * 0.022), 0.115 + i * 0.012, -0.165 + i * 0.008] });
    P.add(band(0.19, 0.014, Math.PI * 1.9, 4, q(16)), green, { bone: BI.head, p: [0, 0.07, 0.0], d: 1 });
    // ridge + plume
    P.add(sbox(0.03, 0.06, 0.3, 0.5, 6, 6), dark(steel, 0.9), { bone: BI.head, p: [0, 0.39, 0.0], r: [0.1, 0, 0] });
    const plume = [[0.43, -0.08, 0.055, -0.4], [0.46, 0.0, 0.06, 0], [0.44, 0.08, 0.058, 0.45], [0.39, 0.15, 0.052, 0.9], [0.31, 0.2, 0.045, 1.3]];
    for (const [y, z, r, rx] of plume) P.add(ell(r * 0.7, r, r * 1.6, q(6), q(4)), green, { bone: BI.head, p: [0, y, z], r: [rx, 0, 0] });
    // pauldrons, tabard, shield
    for (const [side, sx] of [["L", -1], ["R", 1]]) {
      P.add(ell(0.115, 0.085, 0.115, q(9), q(5)), steel, { bone: BI["arm" + side], p: [sx * 0.02, 0.0, 0], r: [0, 0, sx * 0.3] });
      P.add(tor(0.1, 0.016, 3, q(12)), green, { bone: BI["arm" + side], p: [sx * 0.03, -0.035, 0], r: [Math.PI / 2, 0, sx * 0.3], d: 1 });
      P.add(sbox(0.11, 0.1, 0.06, 0.4, 8, 6), steel, { bone: BI["shin" + side], p: [0, -0.01, -0.06] });
    }
    P.add(sbox(0.2, 0.34, 0.025, 0.4, 8, 8), green, { bone: BI.hips, p: [0, -0.15, -0.125], r: [0.06, 0, 0] });
    P.add(sbox(0.22, 0.3, 0.025, 0.4, 8, 8), green, { bone: BI.hips, p: [0, -0.13, 0.12], r: [-0.06, 0, 0], d: 1 });
    P.add(sbox(0.15, 0.17, 0.02, 0.45, 8, 8), 0xe8c34a, { bone: BI.spine, p: [0, 0.27, -0.165], d: 1 });
    P.add(ell(0.06, 0.035, 0.012, 8, 6), 0x166534, { bone: BI.spine, p: [0, 0.27, -0.177], r: [0, 0, 0.6], d: 1 });
    P.add(ell(0.21, 0.24, 0.035, q(10), q(6)), s.bling, { bone: BI.spine, p: [0, 0.25, 0.185] });
    P.add(tor(0.21, 0.022, 4, q(16)), steel, { bone: BI.spine, p: [0, 0.25, 0.185], s: [1, 1.14, 1] });
    P.add(sph(0.05, 8, 6), 0xe8c34a, { bone: BI.spine, p: [0, 0.25, 0.215], s: [1, 1, 0.6], d: 1 });
  } else if (id === "nyx") {
    const blk = hair, vio = 0x7c3aed, ink = 0x14121c, sil = L.buckle;
    // hair: dark cap, long back mass, blunt bangs, face-framing locks and a high ponytail with violet tips
    // crown: a shell that follows the skull (hairline high at the front, down to the nape), a side part and wispy strands
    const cs = [0.176, 0.2, 0.174];
    P.add(new THREE.SphereGeometry(1, q(16), q(8), 0, Math.PI * 2, 0, Math.PI * 0.3).scale(...cs), blk, { bone: BI.head, p: [0, 0.2, 0.012] });
    // sides + back of the head; the front is left open for the face and fringe
    P.add(new THREE.SphereGeometry(1, q(16), q(10), Math.PI * 1.5 + 0.95, Math.PI * 2 - 1.9, Math.PI * 0.28, Math.PI * 0.42).scale(...cs), blk, { bone: BI.head, p: [0, 0.2, 0.012] });
    P.add(ell(0.17, 0.12, 0.09, q(10), q(6)), blk, { bone: BI.head, p: [0, 0.16, 0.1] });
    P.add(sbox(0.012, 0.012, 0.15, 0.5, 4, 4), 0x2a2036, { bone: BI.head, p: [0.035, 0.376, -0.02], r: [-0.2, 0, 0], d: 1 });
    // fringe: separate tapered strands swept off a side part
    const strands = [[-0.13, 0.318, -0.092, 0.55, 0.05], [-0.105, 0.33, -0.113, 0.4, 0.04], [-0.075, 0.338, -0.128, 0.25, 0.046], [-0.042, 0.342, -0.136, 0.12, 0.04], [-0.008, 0.344, -0.14, 0.02, 0.048], [0.026, 0.342, -0.139, -0.08, 0.04], [0.06, 0.34, -0.134, -0.18, 0.046], [0.094, 0.334, -0.123, -0.3, 0.04], [0.124, 0.322, -0.106, -0.45, 0.046], [0.145, 0.305, -0.082, -0.6, 0.04]];
    P.add(ell(0.15, 0.05, 0.075, q(10), q(5)), blk, { bone: BI.head, p: [0, 0.345, -0.085], r: [0.2, 0, 0] });
    for (const [x, y, z, rz, len] of strands) P.add(ell(0.0135, len, 0.011, 5, 4), blk, { bone: BI.head, p: [x, y + 0.012 - len * 0.2, z], r: [0.2, x * 1.4, rz] });
    for (const sx of [-1, 1]) {
      P.add(ell(0.026, 0.12, 0.034, q(7), q(5)), blk, { bone: BI.head, p: [sx * 0.164, 0.14, -0.04], r: [0, 0, sx * 0.04] });
      P.add(ell(0.024, 0.05, 0.028, q(6), 4), vio, { bone: BI.head, p: [sx * 0.166, 0.04, -0.036], r: [0, 0, sx * 0.04] });
      P.add(ell(0.01, 0.075, 0.016, 5, 4), vio, { bone: BI.head, p: [sx * 0.156, 0.19, -0.1], r: [0.1, 0, sx * 0.05], d: 1 });
      P.add(tor(0.024, 0.0045, 4, q(10)), sil, { bone: BI.head, p: [sx * 0.172, 0.095, 0.0], r: [0, Math.PI / 2, 0] });
    }
    // high ponytail: tie at the crown, hangs behind the neck to about the shoulder blades, violet tips
    P.add(tor(0.052, 0.015, 4, q(10)), vio, { bone: BI.head, p: [0, 0.36, 0.125], r: [Math.PI / 2 - 0.9, 0, 0] });
    const tail = [[0.36, 0.14, 0.07, 0.09, -0.6, blk], [0.29, 0.2, 0.085, 0.1, -0.35, blk], [0.19, 0.235, 0.09, 0.11, -0.12, blk], [0.07, 0.245, 0.088, 0.11, 0.0, blk], [-0.04, 0.245, 0.082, 0.1, 0.0, mix(blk, vio, 0.4)], [-0.14, 0.245, 0.074, 0.09, 0.0, vio], [-0.235, 0.245, 0.06, 0.075, 0.0, vio]];
    for (const [y, z, rx, ry, rot, c] of tail) P.add(ell(rx * 0.78, ry, rx * 0.6, q(8), q(6)), c, { bone: BI.head, p: [0, y, z], r: [rot, 0, 0] });
    P.add(cone(0.05, 0.1, q(7)), vio, { bone: BI.head, p: [0, -0.32, 0.245], r: [Math.PI, 0, 0], s: [0.9, 1, 0.8] });
    // choker + pickle charm
    P.add(tor(0.082, 0.014, 4, q(14)), ink, { bone: BI.spine, p: [0, NECK_Y + 0.03, 0.0], r: [Math.PI / 2, 0, 0] });
    P.add(cap(0.011, 0.024, 2, 6), sil, { bone: BI.spine, p: [0, NECK_Y + 0.0, -0.088], r: [0.15, 0, 0] });
    if (hi) for (let i = 0; i < 3; i++) P.add(sph(0.0035, 3, 3), ink, { bone: BI.spine, p: [(i - 1) * 0.006, NECK_Y - 0.002 + (i - 1) * 0.006, -0.1], d: 1 });
    // jacket: collar, zip, studs, purple back stripe and emblem
    P.add(tor(0.092, 0.02, 4, q(12)), ink, { bone: BI.spine, p: [0, 0.455, 0.0], r: [Math.PI / 2 + 0.15, 0, 0], s: [1.05, 1, 1] });
    P.pair((sx) => [sbox(0.05, 0.075, 0.016, 0.5, 6, 4), ink, { bone: BI.spine, p: [sx * 0.05, 0.42, -0.125], r: [0.4, -sx * 0.45, sx * 0.3], d: 1 }]);
    P.pair((sx) => [sbox(0.012, 0.3, 0.018, 0.5, 4, 6), sil, { bone: BI.spine, p: [sx * 0.074, 0.245, -0.145], r: [0.08, -sx * 0.32, 0], d: 1 }]);
    P.pair((sx) => [sbox(0.07, 0.014, 0.016, 0.5, 6, 3), sil, { bone: BI.spine, p: [sx * 0.11, 0.16, -0.152], r: [0, -sx * 0.4, 0], d: 1 }]);
    for (const [side, sx] of [["L", -1], ["R", 1]]) {
      P.add(sbox(0.012, 0.16, 0.014, 0.5, 4, 5), sil, { bone: BI["arm" + side], p: [sx * 0.058, -0.14, -0.03], r: [0, 0, 0], d: 1 });
      if (hi) for (let i = 0; i < 3; i++) P.add(cone(0.012, 0.022, 4), sil, { bone: BI["arm" + side], p: [sx * 0.04, 0.03, -0.02 + i * 0.03], r: [0, 0, -sx * Math.PI / 2] });
      // purple cuff stripe, fingerless gloves (skin fingers), silver stud on the knuckles
      P.add(tor(0.058, 0.007, 4, q(10)), vio, { bone: BI["fore" + side], p: [0, -0.19, 0], r: [Math.PI / 2, 0, 0], d: 1 });
      P.add(sbox(0.108, 0.04, 0.104, 0.42, q(8), 4), skin, { bone: BI["fore" + side], p: [0, -GRIP - 0.055, -0.004] });
      P.add(sph(0.008, 4, 3), sil, { bone: BI["fore" + side], p: [0, -GRIP - 0.02, -0.062], d: 1 });
    }
    P.add(tor(0.176, 0.02, 4, q(14)), ink, { bone: BI.spine, p: [0, 0.075, 0], r: [Math.PI / 2, 0, 0], s: [1.04, 0.8, 1] });
    P.add(sbox(0.024, 0.2, 0.016, 0.5, 4, 5), vio, { bone: BI.spine, p: [0, 0.25, 0.126], d: 1 });
    P.add(ell(0.014, 0.034, 0.01, 6, 4), sil, { bone: BI.spine, p: [0, 0.3, 0.136], r: [0, 0, 0.5], d: 1 });
    // cargo pants: thigh pockets with silver zips, a studded belt with a chain, platform boots with buckles
    P.add(sbox(0.2, 0.025, 0.145, 0.4, q(8), 4), 0x2b2540, { bone: BI.hips, p: [0, 0.045, 0.0], d: 1 });
    for (const [side, sx] of [["L", -1], ["R", 1]]) {
      P.add(sbox(0.034, 0.12, 0.1, 0.4, 6, 5), dark(L.pants, 1.5), { bone: BI["leg" + side], p: [sx * 0.082, -0.2, -0.015], d: 1 });
      P.add(sbox(0.036, 0.012, 0.09, 0.5, 4, 3), sil, { bone: BI["leg" + side], p: [sx * 0.086, -0.15, -0.015], d: 1 });
      P.add(tor(0.075, 0.011, 4, q(10)), vio, { bone: BI["shin" + side], p: [0, -0.17, 0], r: [Math.PI / 2, 0, 0], d: 1 });
      P.add(sbox(0.16, 0.05, 0.285, 0.34, q(8), 4), 0x0d0c12, { bone: BI["shin" + side], p: [0, -0.452, -0.052] });
      for (let i = 0; i < 2; i++) P.add(sbox(0.15, 0.016, 0.03, 0.5, 6, 3), sil, { bone: BI["shin" + side], p: [0, -0.205 + i * 0.045, -0.062 - 0.012], d: 1 });
      P.add(sbox(0.03, 0.028, 0.02, 0.5, 5, 3), sil, { bone: BI["shin" + side], p: [0, -0.3, -0.125], d: 1 });
    }
    P.add(sbox(0.03, 0.03, 0.01, 0.5, 4, 3), sil, { bone: BI.hips, p: [0, 0.045, -0.13], d: 1 });
  } else if (id === "sunny") {
    const bld = hair, hiB = 0xfde68a, red = L.shirt, nav = L.sleeve, gld = L.belt, wht = 0xf8fafc;
    // sun-bleached blonde crown shell + sides/back leaving forehead open for swept bangs & lifeguard visor
    const cs = [0.176, 0.2, 0.174];
    P.add(new THREE.SphereGeometry(1, q(16), q(8), 0, Math.PI * 2, 0, Math.PI * 0.3).scale(...cs), bld, { bone: BI.head, p: [0, 0.2, 0.012] });
    P.add(new THREE.SphereGeometry(1, q(16), q(10), Math.PI * 1.5 + 0.95, Math.PI * 2 - 1.9, Math.PI * 0.28, Math.PI * 0.42).scale(...cs), bld, { bone: BI.head, p: [0, 0.2, 0.012] });
    P.add(ell(0.168, 0.12, 0.09, q(10), q(6)), bld, { bone: BI.head, p: [0, 0.16, 0.1] });
    // swept golden side-part fringe peeking under the visor
    const bangs = [[-0.125, 0.312, -0.096, 0.52, 0.046], [-0.09, 0.326, -0.12, 0.36, 0.042], [-0.045, 0.334, -0.136, 0.22, 0.044], [0.005, 0.336, -0.141, 0.08, 0.044], [0.055, 0.332, -0.136, -0.12, 0.042], [0.10, 0.322, -0.12, -0.32, 0.044], [0.132, 0.305, -0.095, -0.5, 0.042]];
    for (const [x, y, z, rz, len] of bangs) P.add(ell(0.016, len, 0.012, 5, 4), x > 0 ? hiB : bld, { bone: BI.head, p: [x, y + 0.006 - len * 0.22, z], r: [0.18, x * 1.4, rz] });
    // soft wavy face-framing golden tendrils + gold hoop earrings
    for (const sx of [-1, 1]) {
      P.add(ell(0.026, 0.115, 0.032, q(7), q(5)), bld, { bone: BI.head, p: [sx * 0.162, 0.145, -0.042], r: [0.04, 0, sx * 0.06] });
      P.add(ell(0.022, 0.055, 0.024, q(6), 4), hiB, { bone: BI.head, p: [sx * 0.158, 0.042, -0.048], r: [0.08, 0, -sx * 0.1] });
      P.add(tor(0.026, 0.005, 4, q(10)), gld, { bone: BI.head, p: [sx * 0.172, 0.096, 0.002], r: [0, Math.PI / 2, 0] });
    }
    // sporty white & crimson beach-patrol sun visor (snug full wrap — zero loose ends!)
    P.add(tor(0.172, 0.016, 5, q(18)), wht, { bone: BI.head, p: [0, 0.318, 0.008], r: [Math.PI / 2 - 0.12, 0, 0] });
    P.add(tor(0.173, 0.0055, 4, q(16)), red, { bone: BI.head, p: [0, 0.330, 0.006], r: [Math.PI / 2 - 0.12, 0, 0], d: 1 });
    P.add(ell(0.142, 0.011, 0.095, q(14), 4), wht, { bone: BI.head, p: [0, 0.312, -0.165], r: [0.22, 0, 0] });
    P.add(ell(0.138, 0.008, 0.090, q(12), 4), red, { bone: BI.head, p: [0, 0.307, -0.164], r: [0.22, 0, 0], d: 1 });
    // smooth bouncy golden-blonde high ponytail (lathed volume ending above the back lifeguard emblem!)
    P.add(tor(0.052, 0.016, 4, q(12)), red, { bone: BI.head, p: [0, 0.358, 0.125], r: [Math.PI / 2 - 0.85, 0, 0] });
    const ptProf = [[0, -0.34], [0.032, -0.27], [0.062, -0.18], [0.082, -0.07], [0.084, 0.04], [0.066, 0.13], [0.038, 0.18], [0, 0.195]];
    P.add(lathe(ptProf, q(12), 0.92, 0.78), bld, { bone: BI.head, p: [0, 0.20, 0.225], r: [-0.28, 0, 0], grad: [1.08, 0.92, -0.15, 0.38] });
    P.add(ell(0.064, 0.078, 0.062, q(10), q(8)), bld, { bone: BI.head, p: [0, 0.348, 0.155], r: [-0.6, 0, 0] });
    P.add(ell(0.048, 0.10, 0.044, q(8), q(6)), hiB, { bone: BI.head, p: [0.016, 0.13, 0.258], r: [-0.14, 0, -0.12], d: 1 });
    // fitted rashguard navy collar, short front zip & gold lifeguard whistle lanyard (-Z front)
    P.add(tor(0.082, 0.016, 4, q(14)), nav, { bone: BI.spine, p: [0, NECK_Y - 0.008, 0.0], r: [Math.PI / 2 + 0.12, 0, 0], s: [1.06, 0.94, 1] });
    P.add(sbox(0.014, 0.12, 0.014, 0.5, 4, 4), wht, { bone: BI.spine, p: [0, 0.39, -0.122], r: [-0.28, 0, 0], d: 1 });
    P.add(tor(0.085, 0.006, 4, q(12)), nav, { bone: BI.spine, p: [0, 0.43, -0.028], r: [Math.PI / 2 + 0.65, 0, 0], s: [0.96, 1.35, 1], d: 1 });
    P.add(cyl(0.011, 0.011, 0.034, 6), gld, { bone: BI.spine, p: [0, 0.34, -0.146], r: [0.25, 0, 0.35], d: 1 });
    P.add(sph(0.013, 6, 5), gld, { bone: BI.spine, p: [-0.008, 0.328, -0.152], d: 1 });
    // sleek navy hourglass side-contour panels & sleeve trim accents
    for (const [side, sx] of [["L", -1], ["R", 1]]) {
      P.add(tor(0.059, 0.008, 4, q(10)), wht, { bone: BI["arm" + side], p: [0, -0.04, 0], r: [Math.PI / 2, 0, 0], d: 1 });
      P.add(tor(0.052, 0.007, 4, q(10)), gld, { bone: BI["fore" + side], p: [0, -0.155, 0], r: [Math.PI / 2, 0, 0], d: 1 });
    }
    // iconic crisp white coastal rescue buoy emblem between shoulder blades (+Z back, zero bulky backpack!)
    P.add(tor(0.058, 0.017, 5, q(14)), wht, { bone: BI.spine, p: [0, 0.29, 0.126], r: [-0.06, 0, 0] });
    for (const a of [0.785, 2.356, 3.927, 5.498]) {
      P.add(sbox(0.022, 0.036, 0.024, 0.4, 4, 4), nav, { bone: BI.spine, p: [Math.cos(a) * 0.058, 0.29 + Math.sin(a) * 0.058, 0.132], r: [0, 0, a - Math.PI / 2], d: 1 });
    }
    P.add(sbox(0.056, 0.018, 0.014, 0.45, 4, 4), wht, { bone: BI.spine, p: [0, 0.29, 0.126], d: 1 });
    P.add(sbox(0.018, 0.056, 0.014, 0.45, 4, 4), wht, { bone: BI.spine, p: [0, 0.29, 0.126], d: 1 });
    // red beach-patrol rescue hip pouch clipped to the tilted golden belt on right hip
    P.add(sbox(0.052, 0.095, 0.096, 0.38, 6, 5), dark(red, 0.92), { bone: BI.hips, p: [0.188, -0.004, 0.032], r: [0.06, -0.22, -0.10] });
    P.add(sbox(0.056, 0.014, 0.088, 0.5, 4, 3), gld, { bone: BI.hips, p: [0.192, 0.022, 0.032], r: [0.06, -0.22, -0.10], d: 1 });
  } else if (id === "omega") {
    const yel = s.primary, blk = s.secondary, glow = s.bling;
    P.add(ell(0.19, 0.198, 0.19, q(14), q(10)), yel, { bone: BI.head, p: [0, 0.205, 0.004], grad: [0.85, 1.05, 0.0, 0.4] });
    P.add(ell(0.158, 0.095, 0.1, q(14), q(8)), 0x161b26, { bone: BI.head, p: [0, 0.195, -0.105] });
    P.add(band(0.168, 0.009, Math.PI * 0.55, 4, q(12)), glow, { bone: BI.head, p: [0, 0.2, -0.012], s: [1.0, 1, 1.1], unlit: 1 });
    P.add(ell(0.01, 0.06, 0.16, 6, 8), blk, { bone: BI.head, p: [0, 0.39, 0.02], r: [0.15, 0, 0] });
    for (const sx of [-1, 1]) {
      P.add(cyl(0.055, 0.06, 0.05, q(12)), blk, { bone: BI.head, p: [sx * 0.185, 0.2, 0.01], r: [0, 0, Math.PI / 2] });
      P.add(tor(0.04, 0.008, 4, q(12)), glow, { bone: BI.head, p: [sx * 0.212, 0.2, 0.01], r: [0, Math.PI / 2, 0], unlit: 1 });
    }
    // side panels, glowing bolt emblem, forearm strips, power pack
    P.add(lathe([[0.17, 0.05], [0.18, 0.15], [0.2, 0.27], [0.194, 0.35], [0.162, 0.42]], q(14), 0.9, 0.86), blk, { bone: BI.spine, p: [0, 0, 0.01] });
    P.add(extrudeShape([[0.0, 0.07], [0.04, 0.07], [0.012, 0.01], [0.045, 0.01], [-0.02, -0.08], [0.0, -0.015], [-0.035, -0.015]], 0.012, 0), glow, { bone: BI.spine, p: [0.0, 0.27, -0.168], unlit: 1 });
    for (const [side, sx] of [["L", -1], ["R", 1]]) {
      P.add(sbox(0.016, 0.14, 0.03, 0.5, 4, 6), glow, { bone: BI["fore" + side], p: [sx * 0.052, -0.1, 0], unlit: 1 });
      P.add(sbox(0.012, 0.3, 0.03, 0.5, 4, 6), glow, { bone: BI["leg" + side], p: [sx * 0.085, -0.2, 0], unlit: 1, d: 1 });
    }
    P.add(sbox(0.26, 0.32, 0.12, 0.35, q(10), q(8)), blk, { bone: BI.spine, p: [0, 0.26, 0.165] });
    for (const y of [0.18, 0.27, 0.36]) P.add(tor(0.055, 0.012, 3, q(10)), glow, { bone: BI.spine, p: [0, y, 0.228], unlit: 1 });
    P.add(cyl(0.02, 0.02, 0.12, 6), blk, { bone: BI.spine, p: [0.09, 0.47, 0.17], d: 1 });
    P.add(sph(0.022, 6, 5), glow, { bone: BI.spine, p: [0.09, 0.535, 0.17], unlit: 1, d: 1 });
  }

  // ---- back packs & pouches for the "soldier" skins ----
  if (id === "classic" || id === "pickle_trooper") {
    const bl = s.bling;
    P.add(sbox(0.28, 0.33, 0.14, 0.38, q(8), q(6)), bl, { bone: BI.spine, p: [0, 0.255, 0.17] });
    P.add(sbox(0.29, 0.1, 0.155, 0.38, q(8), 4), dark(bl, 0.78), { bone: BI.spine, p: [0, 0.39, 0.175] });
    P.add(sbox(0.16, 0.12, 0.05, 0.4, 8, 6), dark(bl, 0.85), { bone: BI.spine, p: [0, 0.2, 0.245], d: 1 });
    P.add(cap(0.055, 0.26, 1, q(8)), id === "classic" ? 0x8a6a3a : 0x3f6212, { bone: BI.spine, p: [0, 0.07, 0.17], r: [0, 0, Math.PI / 2] });
    P.add(sbox(0.075, 0.085, 0.045, 0.42, 8, 6), dark(L.vest || s.primary, 0.85), { bone: BI.hips, p: [0.135, -0.01, -0.07], r: [0, 0.6, 0], d: 1 });
    P.add(sbox(0.075, 0.085, 0.045, 0.42, 8, 6), dark(L.vest || s.primary, 0.85), { bone: BI.hips, p: [-0.135, -0.01, -0.07], r: [0, -0.6, 0], d: 1 });
    if (id === "classic") {
      P.add(sbox(0.07, 0.08, 0.04, 0.42, 8, 6), 0x5a5a64, { bone: BI.spine, p: [-0.12, 0.17, -0.15], r: [0, 0.45, 0], d: 1 });
      P.add(sbox(0.07, 0.08, 0.04, 0.42, 8, 6), 0x5a5a64, { bone: BI.spine, p: [0.12, 0.17, -0.15], r: [0, -0.45, 0], d: 1 });
    }
  } else if (id === "drift") {
    P.add(sbox(0.2, 0.22, 0.09, 0.4, q(10), q(8)), s.bling, { bone: BI.spine, p: [0, 0.27, 0.15] });
    P.add(sbox(0.12, 0.012, 0.02, 0.5, 4, 4), s.secondary, { bone: BI.spine, p: [0, 0.3, 0.197], unlit: 1, d: 1 });
  }
  const g = P.build();
  for (const k of ["toon", "unlit"]) if (g[k]) { g[k].boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.45); }
  return g;
}
const cap = (r, len, cs = 3, rs = 8) => new THREE.CapsuleGeometry(r, len, cs, rs);
// head profile (radius, y) from chin to crown, in head-bone units before HEAD_S
const HEAD_PROF = [[0, 0.035], [0.062, 0.04], [0.108, 0.062], [0.14, 0.1], [0.159, 0.15], [0.167, 0.205], [0.163, 0.256], [0.146, 0.306], [0.113, 0.348], [0.063, 0.376], [0, 0.384]];
// softer jaw / chin for the fem shape option
const HEAD_PROF_F = [[0, 0.04], [0.05, 0.044], [0.092, 0.064], [0.128, 0.1], [0.152, 0.15], [0.165, 0.205], [0.163, 0.256], [0.146, 0.306], [0.113, 0.348], [0.063, 0.376], [0, 0.384]];
const cone = (r, h, rs = 8) => new THREE.ConeGeometry(r, h, rs);
const SKIN_GEO = new Map();
function skinGeometry(id, hi) {
  const key = id + (hi ? "|hi" : "|lo");
  let g = SKIN_GEO.get(key);
  if (!g) { const s = SKINS.find((k) => k.id === id) || SKINS[0]; g = buildSkinGeometry(s, hi); SKIN_GEO.set(key, g); }
  return g;
}
export function rigStats(id = "classic") {
  const hi = skinGeometry(id, true), lo = skinGeometry(id, false);
  return { hiToon: triCount(hi.toon), hiUnlit: triCount(hi.unlit), loToon: triCount(lo.toon), loUnlit: triCount(lo.unlit) };
}

// --- tiny pose helpers --------------------------------------------------------------------
const _pu = new THREE.Vector3(), _pw = new THREE.Vector3(), _px = new THREE.Vector3(), _py = new THREE.Vector3(), _pz = new THREE.Vector3(), _pm = new THREE.Matrix4();
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _t3 = new THREE.Vector3(), _t4 = new THREE.Vector3();
const _hint = new THREE.Vector3(), _mq = new THREE.Quaternion(), _mq2 = new THREE.Quaternion();
// orient a two-bone limb so the upper segment points along u and the lower along w (parent space)
// leg = true: knee bends backwards (+Z side), arm: elbow bends forwards (-Z side)
function setLimbDirs(upper, lower, u, w, leg, hint) {
  _pu.copy(u).normalize(); _pw.copy(w).normalize();
  let dot = clamp(_pu.dot(_pw), -1, 1);
  let bend = Math.acos(dot);
  _pz.copy(_pw).addScaledVector(_pu, -dot);
  if (_pz.lengthSq() < 1e-6) {
    _hint.copy(hint || (leg ? _t4.set(0, 0, 1) : _t4.set(0, 0, -1)));
    _pz.copy(_hint).addScaledVector(_pu, -_hint.dot(_pu));
    if (_pz.lengthSq() < 1e-6) _pz.set(leg ? 0 : 1, 0, leg ? 1 : 0);
    bend = 0;
  }
  _pz.normalize();
  if (!leg) _pz.negate();
  _py.copy(_pu).negate();
  _px.crossVectors(_py, _pz).normalize();
  _pz.crossVectors(_px, _py);
  _pm.makeBasis(_px, _py, _pz);
  upper.quaternion.setFromRotationMatrix(_pm);
  lower.rotation.set(leg ? -bend : bend, 0, 0);
}
// analytic two-bone IK: put the grip of `lower` (at -len2 on its Y) on target T (parent space of upper)
function ikLimb(upper, lower, T, pole, len1, len2, leg = false) {
  const S = upper.position;
  _t1.copy(T).sub(S);
  let d = _t1.length();
  const dmax = len1 + len2 - 0.002, dmin = Math.abs(len1 - len2) + 0.01;
  d = clamp(d, dmin, dmax);
  _t1.normalize();
  const cosA = clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -1, 1), a = Math.acos(cosA);
  _t2.copy(pole).addScaledVector(_t1, -pole.dot(_t1));
  if (_t2.lengthSq() < 1e-6) _t2.set(0, -1, 0).addScaledVector(_t1, _t1.y);
  _t2.normalize();
  _t3.copy(_t1).multiplyScalar(Math.cos(a)).addScaledVector(_t2, Math.sin(a)); // upper dir
  const E = _t4.copy(S).addScaledVector(_t3, len1);
  const W = _t2.copy(S).addScaledVector(_t1, d).sub(E); // lower dir
  setLimbDirs(upper, lower, _t3, W, leg);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const POSE_BONES = ["hips", "spine", "head", "armL", "foreL", "armR", "foreR", "legL", "shinL", "legR", "shinR"];

export class CharacterRig {
  constructor(skinId = "classic", pickaxeId = "default", gliderId = "og_glider") {
    const K = kitMats();
    this.root = new THREE.Group();
    this.root.rotation.order = "YXZ";
    this.group = this.root;
    this.skinId = null; this.pickaxeId = null; this.gliderId = null;

    const b = (this.b = makeBones());
    this.root.add(b.hips);
    this.root.updateMatrixWorld(true);
    const bp = bindPose();
    this.skeleton = new THREE.Skeleton(BONES.map((n) => b[n]), bp.inverses);
    // compatibility aliases (older code paths poke these)
    this.bodyPivot = b.hips; this.torsoGroup = b.spine; this.headGroup = b.head;
    this.leftArm = b.armL; this.rightArm = b.armR; this.leftLeg = b.legL; this.rightLeg = b.legR;

    const ident = new THREE.Matrix4();
    const mk = (mat) => { const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat); m.bind(this.skeleton, ident); this.root.add(m); return m; };
    this.body = mk(K.toon); this.body.castShadow = true; this.body.receiveShadow = true;
    this.outline = mk(K.outline); this.outline.castShadow = false;
    this.face = mk(K.unlit); this.face.castShadow = false;
    this._camDist = 10;
    this.body.onBeforeRender = (r, sc, cam) => {
      const e = this.root.matrixWorld.elements;
      const dx = cam.matrixWorld.elements[12] - e[12], dy = cam.matrixWorld.elements[13] - e[13], dz = cam.matrixWorld.elements[14] - e[14];
      this._camDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    };
    this._lodHi = true;

    // sockets
    this.handMount = new THREE.Group(); // in the right fist; +Y points out of the fist (forward when the forearm hangs)
    this.handMount.position.set(0, -GRIP, -0.004);
    this.handMount.rotation.set(-Math.PI / 2, 0, 0);
    b.foreR.add(this.handMount);
    this.gunSocket = new THREE.Group(); // weapons live here (torso space), hands are IK'd onto grip & foregrip
    b.spine.add(this.gunSocket);
    this.gliderMount = new THREE.Group();
    this.gliderMount.position.set(0, 1.95, 0);
    this.gliderMount.visible = false;
    this.root.add(this.gliderMount);

    this.pickaxeMesh = null; this.gliderMesh = null;
    this.blueprintMesh = makeBlueprintProp(); this.blueprintMesh.visible = false;
    this.handMount.add(this.blueprintMesh);
    this.activeItemKey = null; this.activeItemMesh = null; this.activeItemWasFallback = false; this.heldKind = "pickaxe";

    // animation state
    this._runPhase = 0; this._ads = 0; this._crouch = 0; this._air = 0; this._dive = 0; this._slide = 0; this._tac = 0;
    this._emoteTime = 0; this._lastEmote = null; this._deadT = 0;
    this._blinkT = 2 + Math.random() * 3; this._blink = 0;
    this._placeT = 0; this._lastBuilds = null; this._swing = 0;
    this._prevQ = POSE_BONES.map(() => new THREE.Quaternion());
    this._prevHip = new THREE.Vector3(0, HIP_Y, 0);
    this._sockQ = new THREE.Quaternion(); this._sockP = new THREE.Vector3();
    this._first = true;

    this.setCosmetics(skinId, pickaxeId, gliderId);
  }

  setCosmetics(skinId = "classic", pickaxeId = "default", gliderId = "og_glider") {
    const skinDef = SKINS.find((s) => s.id === skinId) || SKINS[0];
    const pkDef = PICKAXES.find((p) => p.id === pickaxeId) || PICKAXES[0];
    const glDef = GLIDERS.find((g) => g.id === gliderId) || GLIDERS[0];
    if (this.skinId !== skinDef.id) { this.skinId = skinDef.id; this._applyLod(true, true); }
    if (this.pickaxeId !== pkDef.id || !this.pickaxeMesh) {
      this.pickaxeId = pkDef.id;
      if (this.pickaxeMesh) this.handMount.remove(this.pickaxeMesh);
      this.pickaxeMesh = makePickaxeMesh(pkDef.id);
      this.handMount.add(this.pickaxeMesh);
      this.pickaxeMesh.visible = !this.activeItemKey || this.activeItemKey === "pickaxe";
    }
    if (this.gliderId !== glDef.id || !this.gliderMesh) {
      this.gliderId = glDef.id;
      if (this.gliderMesh) this.gliderMount.remove(this.gliderMesh);
      this.gliderMesh = makeGliderMesh(glDef.id);
      this.gliderMount.add(this.gliderMesh);
    }
  }

  _applyLod(hi, force) {
    if (!force && hi === this._lodHi) return;
    this._lodHi = hi;
    const g = skinGeometry(this.skinId, hi);
    this.body.geometry = g.toon;
    this.outline.geometry = g.toon;
    this.face.geometry = g.unlit || new THREE.BufferGeometry();
    this.face.visible = !!g.unlit;
  }
  _lod() {
    const d = this._camDist;
    if (this._lodHi && d > 78) this._applyLod(false);
    else if (!this._lodHi && d < 70) this._applyLod(true);
    this.outline.visible = d < 48;
    const f = this.skinId && skinGeometry(this.skinId, this._lodHi).unlit;
    this.face.visible = !!f && d < 120;
    // tiny held items / gliders do not need outlines far away
    const ol = d < 36;
    if (this._olState !== ol) {
      this._olState = ol;
      for (const m of [this.pickaxeMesh, this.gliderMesh, this.blueprintMesh]) if (m) m.traverse((o) => { if (o.userData.outline) o.visible = ol; });
    }
  }

  _syncHeldItem(curItem, buildMode) {
    let key = "pickaxe", kind = "pickaxe", id = null;
    if (buildMode || (curItem && (curItem.type === "build" || curItem.kind === "build"))) { key = "blueprint"; kind = "blueprint"; }
    else if (curItem && typeof curItem === "object") {
      const cid = curItem.id || curItem.weaponId || curItem.healId;
      if (curItem.type === "weapon" || curItem.kind === "weapon" || (cid && WEAPONS[cid])) { key = "weapon:" + cid; kind = "weapon"; id = cid; }
      else if (curItem.type === "heal" || curItem.kind === "heal" || (cid && HEALS[cid])) { key = "heal:" + cid; kind = "heal"; id = cid; }
    } else if (typeof curItem === "string") {
      if (WEAPONS[curItem]) { key = "weapon:" + curItem; kind = "weapon"; id = curItem; }
      else if (HEALS[curItem]) { key = "heal:" + curItem; kind = "heal"; id = curItem; }
    }
    const needUpgrade = kind === "weapon" && this.activeItemWasFallback && id && ASSETS.guns[id];
    if (key === this.activeItemKey && !needUpgrade) return kind;
    this.activeItemKey = key; this.activeItemWasFallback = false;
    if (this.activeItemMesh) { this.activeItemMesh.parent && this.activeItemMesh.parent.remove(this.activeItemMesh); this.activeItemMesh = null; }
    if (this.pickaxeMesh) this.pickaxeMesh.visible = kind === "pickaxe";
    this.blueprintMesh.visible = kind === "blueprint";
    if (kind === "weapon" && id) {
      const m = makeHeldWeaponMesh(id, 1.0);
      m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.activeItemMesh = m; this.activeItemWasFallback = !!m.userData.isFallback;
      this.gunSocket.add(m);
    } else if (kind === "heal" && id) {
      const m = makeHealProp(id);
      m.position.set(0, 0.02, -0.02);
      m.rotation.set(Math.PI / 2, 0, 0);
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

  _rest() {
    const b = this.b;
    b.hips.position.set(0, HIP_Y, 0);
    for (const n of POSE_BONES) b[n].rotation.set(0, 0, 0);
    b.eyes.scale.set(1, 1, 1);
    this.handMount.rotation.set(-Math.PI / 2, 0, 0);
  }

  update(p, curItem, dt = 0.016, t = 0) {
    if (!p) return;
    const step = clamp(dt || 0.016, 0, 0.1);
    const st = p.state || p.st || "ground";
    if (st === "bus" || st === "plane") { this.root.visible = false; return; }
    this._lod();
    const b = this.b;
    // keep the previous pose for smoothing
    for (let i = 0; i < POSE_BONES.length; i++) this._prevQ[i].copy(b[POSE_BONES[i]].quaternion);
    this._prevHip.copy(b.hips.position);
    this._sockQ.copy(this.gunSocket.quaternion); this._sockP.copy(this.gunSocket.position);
    this._rest();
    this.root.position.set(p.x || 0, p.y || 0, p.z || 0);
    this.root.rotation.set(0, p.yaw || 0, 0);
    let rate = 16;

    // blink
    this._blinkT -= step;
    if (this._blinkT <= 0) { this._blink = 0.13; this._blinkT = 2.2 + Math.random() * 3.5; }
    if (this._blink > 0) { this._blink -= step; b.eyes.scale.y = 0.12; }

    if (st === "dead" || p.alive === false) {
      if (p.hideDead) { this.root.visible = false; return; }
      this.root.visible = true;
      this.gliderMount.visible = false; this.handMount.visible = false; this.gunSocket.visible = false;
      this._deadT += step;
      this._poseDead(this._deadT);
      this._finish(step, 40);
      return;
    }
    this._deadT = 0;
    this.root.visible = true;

    const buildMode = !!(p.buildMode || p.building);
    const heldKind = (this.heldKind = this._syncHeldItem(curItem, buildMode));
    const isFall = st === "fall" || st === "skydive";
    const isGlide = st === "glide" || st === "gliding";
    this.gliderMount.visible = isGlide;
    this.handMount.visible = !isFall && !isGlide;
    this.gunSocket.visible = !isFall && !isGlide;
    const pitch = clamp(p.pitch || 0, -1.2, 1.2);

    if (isFall) {
      const vy = p.vy || 0;
      this._dive = lerp(this._dive, clamp((-vy - 30) / 10, 0, 1), Math.min(1, step * 4));
      this._poseSkydive(t, this._dive);
      this._finish(step, 7);
      return;
    }
    this._dive = 0;
    if (isGlide) {
      this._poseGlide(t, p);
      this._finish(step, 8);
      return;
    }

    // --- grounded / jumping ---
    const spd = p.speed != null ? p.speed : Math.hypot(p.vx || 0, p.vz || 0);
    const onGround = p.onGround !== undefined ? !!p.onGround : true;
    this._crouch = lerp(this._crouch, p.crouch || p.crouching ? 1 : 0, Math.min(1, step * 12));
    this._ads = lerp(this._ads, p.ads ? 1 : clamp(p.adsT || 0, 0, 1), Math.min(1, step * 14));
    const sliding = !!p.sliding, mantling = (p.mantleT || 0) > 0;
    const mantleK = mantling ? 1 - clamp((p.mantleT || 0) / (p.mantleDur || 0.32), 0, 1) : 0; // 0 -> 1 over the vault
    this._air = lerp(this._air, onGround || sliding || mantling ? 0 : 1, Math.min(1, step * (onGround ? 14 : 8)));
    this._slide = lerp(this._slide, sliding ? 1 : 0, Math.min(1, step * 16));
    this._tac = lerp(this._tac, p.tacSprint && !sliding ? 1 : 0, Math.min(1, step * 10));

    const emoteId = typeof p.emote === "string" ? p.emote : p.emote && p.emote.id ? p.emote.id : null;
    if (emoteId && onGround && spd < 0.8) {
      if (this._lastEmote !== emoteId) { this._lastEmote = emoteId; this._emoteTime = 0; }
      this._emoteTime += step;
      const et = p.emoteT != null && p.emoteT > 0 && p.emoteElapsed != null ? p.emoteElapsed : this._emoteTime;
      this.handMount.visible = false; this.gunSocket.visible = false;
      this._animateEmote(emoteId, et);
      this._finish(step, 14);
      return;
    }
    this._lastEmote = null; this._emoteTime = 0;

    // locomotion in the character's own frame (forward = -Z)
    const yaw = p.yaw || 0, vx = p.vx || 0, vz = p.vz || 0;
    const fwd = -(vx * Math.sin(yaw) + vz * Math.cos(yaw));
    const side = vx * Math.cos(yaw) - vz * Math.sin(yaw);
    const moving = spd > 0.35 && onGround && !sliding && !mantling;
    const sprint = !!p.sprint && spd > 5.5;
    const back = fwd < -0.3 && Math.abs(fwd) > Math.abs(side) * 0.7;
    const runAmp = moving ? clamp(spd / 6.2, 0.25, 1.1) : 0;
    if (moving) this._runPhase += step * (2.1 * spd + 2.5) * (back ? -1 : 1) * (this._crouch > 0.5 ? 1.25 : 1);
    this._runAmp = lerp(this._runAmp || 0, runAmp, Math.min(1, step * 10));
    const a = this._runAmp, ph = this._runPhase, s = Math.sin(ph), c = Math.cos(ph);
    // hips yaw towards strafe direction (legs run that way, upper body keeps facing)
    let moveYaw = 0;
    if (moving && Math.abs(side) > 0.4) moveYaw = clamp(Math.atan2(-side, Math.abs(fwd) + 0.001) * (back ? -1 : 1), -0.85, 0.85);
    this._moveYaw = lerp(this._moveYaw || 0, moveYaw, Math.min(1, step * 8));

    const cr = this._crouch;
    const landK = p.landT != null && t - p.landT >= 0 && t - p.landT < 0.32 ? Math.sin(((t - p.landT) / 0.32) * Math.PI) : 0;
    const lean = -(0.07 * a + (sprint ? 0.2 : 0)) * (back ? -0.5 : 1);
    b.hips.position.y = HIP_Y - cr * 0.255 - landK * 0.1 + (moving ? (Math.abs(c) * 0.05 - 0.025) * a : Math.sin(t * 2.2) * 0.005);
    b.hips.rotation.set(lean * 0.5, this._moveYaw - s * 0.1 * a, 0);
    b.spine.rotation.set(lean * 0.7 - cr * 0.28 - landK * 0.1 + Math.sin(t * 2.2) * 0.012, -this._moveYaw + s * 0.16 * a, 0);
    b.head.rotation.set(0, -s * 0.12 * a, 0);

    // legs
    const swingL = s * (0.72 + (sprint ? 0.2 : 0)) * a, swingR = -swingL;
    const kneeL = 0.18 * a + (0.95 + (sprint ? 0.35 : 0)) * a * Math.max(0, c);
    const kneeR = 0.18 * a + (0.95 + (sprint ? 0.35 : 0)) * a * Math.max(0, -c);
    const cTh = cr * 1.05, cKn = cr * 1.75;
    b.legL.rotation.set(swingL * (1 - cr * 0.4) + cTh - lean * 0.5, 0, -0.05 - cr * 0.12);
    b.legR.rotation.set(swingR * (1 - cr * 0.4) + cTh - 0.1 * cr - lean * 0.5, 0, 0.05 + cr * 0.12);
    b.shinL.rotation.x = -(kneeL + cKn + landK * 0.4);
    b.shinR.rotation.x = -(kneeR + cKn - 0.15 * cr + landK * 0.4);
    // idle life: slow weight shift (feet stay planted) and an occasional glance around
    const idle = clamp(1 - a * 3, 0, 1) * (1 - cr * 0.6);
    if (idle > 0.01) {
      const sd = this._seed || (this._seed = 1 + Math.random() * 20), ws = Math.sin(t * 0.9 + sd) * idle;
      b.hips.position.x += ws * 0.018; b.hips.rotation.z += ws * 0.045;
      b.legL.rotation.z -= ws * 0.045; b.legR.rotation.z -= ws * 0.045;
      b.spine.rotation.z -= ws * 0.06;
      const glance = sstep(0.55, 0.9, Math.sin(t * 0.43 + sd * 2)) - sstep(0.55, 0.9, -Math.sin(t * 0.43 + sd * 2));
      b.head.rotation.y += glance * 0.32 * idle; b.head.rotation.z += ws * 0.05;
      b.head.rotation.x += Math.sin(t * 0.31 + sd) * 0.04 * idle;
    }
    if (this._air > 0.01) {
      const up = (p.vy || 0) > 0 ? 1 : 0.55, k = this._air;
      b.legL.rotation.x = lerp(b.legL.rotation.x, 0.95 * up, k); b.shinL.rotation.x = lerp(b.shinL.rotation.x, -1.35 * up, k);
      b.legR.rotation.x = lerp(b.legR.rotation.x, -0.15, k); b.shinR.rotation.x = lerp(b.shinR.rotation.x, -0.55, k);
    }

    // power-slide: low and leaning back, lead leg out straight along the ground, trailing leg tucked under
    const sk = this._slide;
    if (sk > 0.01) {
      b.hips.position.y = lerp(b.hips.position.y, HIP_Y - 0.5, sk);
      b.hips.rotation.x = lerp(b.hips.rotation.x, 0.42, sk);
      b.hips.rotation.y = lerp(b.hips.rotation.y, 0.22, sk);
      b.spine.rotation.x = lerp(b.spine.rotation.x, -0.3, sk);
      b.spine.rotation.y = lerp(b.spine.rotation.y, -0.18, sk);
      b.legL.rotation.set(lerp(b.legL.rotation.x, 1.05, sk), 0, lerp(b.legL.rotation.z, -0.12, sk));
      b.shinL.rotation.x = lerp(b.shinL.rotation.x, -0.12, sk);
      b.legR.rotation.set(lerp(b.legR.rotation.x, -0.05, sk), 0, lerp(b.legR.rotation.z, 0.28, sk));
      b.shinR.rotation.x = lerp(b.shinR.rotation.x, -1.75, sk);
      b.head.rotation.x -= 0.12 * sk;
    }
    // ledge mantle: torso pitches over the lip, knees tuck then push through
    if (mantling) {
      const up = Math.sin(mantleK * Math.PI);
      b.spine.rotation.x -= 0.35 * up;
      b.legL.rotation.x = 1.0 - mantleK * 0.7; b.shinL.rotation.x = -1.4 + mantleK * 1.1;
      b.legR.rotation.x = 0.2 + up * 0.5; b.shinR.rotation.x = -0.9 - up * 0.4;
    }

    // upper body by held item
    this.handMount.visible = heldKind !== "weapon";
    const armSwL = -s * 0.55 * a, armSwR = s * 0.55 * a;
    // hurt flinch
    const hurtK = p.hurtT != null && t - p.hurtT >= 0 && t - p.hurtT < 0.22 ? Math.sin(((t - p.hurtT) / 0.22) * Math.PI) : 0;
    b.spine.rotation.x += hurtK * 0.12;

    // building: count placements for a little "tap" gesture
    if (p.buildsPlaced != null) {
      if (this._lastBuilds != null && p.buildsPlaced > this._lastBuilds) this._placeT = 0.28;
      this._lastBuilds = p.buildsPlaced;
    }
    this._placeT = Math.max(0, this._placeT - step);

    let swingPhase = 0;
    if (p.swingT > 0) swingPhase = clamp(1 - p.swingT / 0.38, 0, 1);
    else if (p.harvestT > 0) swingPhase = clamp(1 - p.harvestT / 0.38, 0, 1);

    if (heldKind === "weapon") {
      rate = 22;
      this._poseGun(p, pitch, t, a, s);
    } else {
      b.head.rotation.x = pitch * 0.55;
      b.spine.rotation.x += pitch * 0.15;
      if (heldKind === "blueprint") {
        const tap = this._placeT > 0 ? Math.sin((this._placeT / 0.28) * Math.PI) : 0;
        this.b.spine.updateMatrix();
        ikLimb(b.armR, b.foreR, V(0.11, 0.24 + pitch * 0.08 + tap * 0.04, -0.3 - tap * 0.14), V(0.6, -1, 0.3), UPPER, GRIP);
        ikLimb(b.armL, b.foreL, V(-0.1, 0.25 + Math.sin(t * 6) * 0.012, -0.3), V(-0.6, -1, 0.3), UPPER, GRIP);
        this.handMount.rotation.set(-Math.PI / 2 + 0.9, 0.2, 0);
      } else if (heldKind === "heal") {
        this._poseHeal(p, t, armSwL, a);
      } else if (swingPhase > 0) {
        rate = 30;
        this._poseSwing(swingPhase);
      } else {
        // pickaxe rests on the right shoulder; free arm swings
        const bob = Math.sin(t * 2.2) * 0.006 + armSwR * 0.03;
        ikLimb(b.armR, b.foreR, V(0.2, 0.25 + bob, -0.17), V(1, -0.7, 0.5), UPPER, GRIP);
        this._mountSpine(V(0.32, 0.78, 0.55), V(0.05, 0.55, -0.8));
        b.armL.rotation.set(armSwL + 0.06, 0, -0.13 - a * 0.05);
        b.foreL.rotation.x = 0.3 + a * 0.9;
      }
    }
    if (mantling && heldKind !== "weapon") {
      // both hands plant on the ledge and push the body up
      const push = lerp(1.5, 0.45, mantleK);
      b.armL.rotation.set(push, 0, -0.28); b.foreL.rotation.x = 0.25;
      if (heldKind !== "pickaxe" || !swingPhase) { b.armR.rotation.set(push, 0, 0.28); b.foreR.rotation.x = 0.25; }
    } else if (sk > 0.3 && heldKind !== "weapon") {
      b.armL.rotation.z = lerp(b.armL.rotation.z, -1.0, sk); b.armL.rotation.x = lerp(b.armL.rotation.x, 0.6, sk); // balance hand
    }
    if (this._air > 0.01 && heldKind !== "weapon") {
      const k = this._air;
      b.armL.rotation.z = lerp(b.armL.rotation.z, -0.75, k);
      b.armL.rotation.x = lerp(b.armL.rotation.x, 0.5, k);
      if (heldKind === "pickaxe" && !swingPhase) { b.armR.rotation.z = lerp(b.armR.rotation.z, 0.6, k); }
    }
    this._finish(step, rate);
  }

  // orient the right-hand socket in spine space: +Y along `up`, -Z towards `fwd` (a free "wrist")
  _mountSpine(up, fwd) {
    const b = this.b;
    _py.copy(up).normalize();
    _pz.copy(fwd).addScaledVector(_py, -fwd.dot(_py)).normalize().negate();
    _px.crossVectors(_py, _pz).normalize();
    _pm.makeBasis(_px, _py, _pz);
    _mq.setFromRotationMatrix(_pm);
    _mq2.copy(b.armR.quaternion).multiply(b.foreR.quaternion).invert();
    this.handMount.quaternion.copy(_mq2).multiply(_mq);
  }

  _poseGun(p, pitch, t, a, s) {
    const b = this.b, ads = this._ads, item = this.activeItemMesh;
    const muz = item && item.userData.muzzle ? item.userData.muzzle : 0.5;
    const pistol = muz < 0.4;
    // shoulder the weapon: right shoulder back, upper body follows pitch
    const twist = lerp(0.32, 0.4, ads);
    b.spine.rotation.y += twist;
    b.spine.rotation.x += pitch * 0.25;
    b.head.rotation.set(pitch * 0.55 - pitch * 0.25, -twist + 0.05 * ads, -0.08 * ads);
    if (this._crouch < 0.5) { b.legL.rotation.x += 0.12 * (1 - a); b.legR.rotation.x -= 0.1 * (1 - a); b.shinR.rotation.x -= 0.1 * (1 - a); }
    const sock = this.gunSocket;
    const rec = clamp(p.recoil || 0, 0, 1);
    const hipP = pistol ? V(0.05, 0.34, -0.42) : V(0.11, 0.27, -0.3);
    const adsP = pistol ? V(0.02, 0.5, -0.46) : V(0.07, 0.5, -0.3);
    sock.position.copy(hipP).lerp(adsP, ads);
    sock.position.z += rec * 0.06;
    sock.position.y += Math.sin(t * 2.2) * 0.004 + a * Math.abs(s) * 0.01;
    // aim straight down the character's yaw at the camera pitch (compensate spine pose)
    let rx = pitch * 0.75 + rec * 0.22, rz = 0, ry = -twist;
    const act = p.act;
    let reloadK = 0, rr = 0;
    if (act && (act.k === "reload" || act.kind === "reload") && act.dur > 0) {
      rr = clamp(act.t / act.dur, 0, 1);
      reloadK = sstep(0, 0.12, rr) * (1 - sstep(0.85, 1, rr));
      rx -= 0.45 * reloadK; rz += 0.55 * reloadK;
      sock.position.y -= 0.06 * reloadK; sock.position.x -= 0.05 * reloadK;
    }
    // tactical sprint: the weapon drops to a low carry angled across the chest (snaps back on ADS / firing)
    const tk = this._tac * (1 - ads) * (p.lastShotT != null && t - p.lastShotT < 0.35 ? 0 : 1) * (1 - reloadK);
    if (tk > 0.01) {
      sock.position.lerp(V(0.02, 0.16, -0.26), tk);
      rx = lerp(rx, -0.5, tk); ry = lerp(ry, -twist + 0.8, tk); rz = lerp(rz, 0.3, tk);
      b.spine.rotation.y -= twist * 0.45 * tk;
    }
    sock.rotation.set(rx, ry, rz, "YXZ");
    sock.updateMatrix();
    // right hand on the grip, left hand on the foregrip (or busy reloading)
    const grip = V(0, -0.02, 0.02).applyMatrix4(sock.matrix);
    const fore = (pistol ? V(-0.02, -0.06, 0.02) : V(0, -0.035, -Math.min(0.34, muz * 0.5))).applyMatrix4(sock.matrix);
    if (reloadK > 0) {
      const magP = V(0, -0.14, -Math.min(0.18, muz * 0.3)).applyMatrix4(sock.matrix);
      const pouch = V(-0.14, 0.02, -0.12);
      const k1 = sstep(0.12, 0.3, rr) * (1 - sstep(0.32, 0.45, rr)); // grab mag
      const k2 = sstep(0.32, 0.45, rr) * (1 - sstep(0.5, 0.62, rr)); // to pouch
      const k3 = sstep(0.5, 0.62, rr) * (1 - sstep(0.72, 0.85, rr)); // slam new mag
      fore.lerp(magP, clamp(k1 + k3, 0, 1)).lerp(pouch, k2);
    }
    ikLimb(b.armR, b.foreR, grip, V(0.9, -0.8, 0.4), UPPER, GRIP);
    ikLimb(b.armL, b.foreL, fore, V(-0.8, -1, 0.1), UPPER, GRIP);
  }

  _poseHeal(p, t, armSwL, a) {
    const b = this.b, act = p.act;
    const using = !!(p.healing || (act && act.k === "heal"));
    const id = act ? act.kind : null;
    if (!using) {
      b.armR.rotation.set(0.25, 0, 0.12); b.foreR.rotation.x = 1.25;
      b.armL.rotation.set(armSwL + 0.06, 0, -0.13); b.foreL.rotation.x = 0.3 + a * 0.9;
      return;
    }
    const k = act && act.dur ? clamp(act.t / act.dur, 0, 1) : 0.5;
    if (id === "bandage" || id === "medkit") {
      const w = Math.sin(t * 9);
      ikLimb(b.armR, b.foreR, V(0.06 + w * 0.05, 0.2 + Math.cos(t * 9) * 0.04, -0.28), V(0.7, -1, 0.2), UPPER, GRIP);
      ikLimb(b.armL, b.foreL, V(-0.08 - w * 0.04, 0.17, -0.26), V(-0.7, -1, 0.2), UPPER, GRIP);
      b.head.rotation.x -= 0.35;
    } else {
      const drink = sstep(0.05, 0.25, k) * (1 - sstep(0.9, 1, k));
      const T = V(0.14, 0.3, -0.32).lerp(V(0.02, 0.6, -0.2), drink);
      ikLimb(b.armR, b.foreR, T, V(1, -0.6, 0.2), UPPER, GRIP);
      this.handMount.rotation.x = -Math.PI / 2 - 0.2 - drink * 1.2 - Math.sin(t * 8) * 0.06 * drink;
      b.head.rotation.x += 0.45 * drink;
      b.armL.rotation.set(0.1, 0, -0.18); b.foreL.rotation.x = 0.35;
    }
  }

  _poseSwing(u) {
    // keyframed chop: wind-up (0-.3), strike (.3-.55), follow through (.55-1)
    const b = this.b;
    const k1 = sstep(0, 0.3, u), k2 = sstep(0.3, 0.55, u), k3 = sstep(0.55, 1, u);
    const armX = lerp(lerp(0.4, 3.15, k1), 0.55, k2) - 0.25 * k3 * (1 - k3) * 4;
    const foreX = lerp(lerp(0.9, 1.45, k1), 0.25, k2) + 0.35 * k3;
    const wrist = lerp(lerp(-0.3, -1.05, k1), 0.45, k2) - 0.4 * k3;
    const twist = lerp(lerp(0, -0.4, k1), 0.5, k2) - 0.3 * k3;
    b.spine.rotation.y += twist;
    b.spine.rotation.x += lerp(lerp(0, 0.12, k1), -0.18, k2) + 0.1 * k3;
    b.hips.rotation.y -= twist * 0.3;
    b.armR.rotation.set(armX, 0, lerp(0.35, 0.12, k2));
    b.foreR.rotation.x = foreX;
    this.handMount.rotation.x = -Math.PI / 2 + wrist;
    b.armL.rotation.set(lerp(lerp(0.3, 0.9, k1), 0.2, k2), 0, -0.35);
    b.foreL.rotation.x = lerp(1.2, 0.6, k2);
    b.legL.rotation.x += 0.18; b.legR.rotation.x -= 0.15;
    b.shinR.rotation.x -= 0.15;
  }

  _poseSkydive(t, dive) {
    const b = this.b;
    const fl = Math.sin(t * 13) * 0.06, fl2 = Math.sin(t * 9.5 + 1) * 0.05;
    b.hips.position.y = 0.95;
    b.hips.rotation.set(lerp(-1.32, -1.72, dive), 0, Math.sin(t * 2.4) * 0.07);
    b.spine.rotation.set(lerp(0.18, 0.05, dive), 0, 0);
    b.head.rotation.set(lerp(0.85, 1.05, dive), 0, 0);
    for (const [s, sx] of [["L", -1], ["R", 1]]) {
      const u = V(sx, 0.3 + fl * sx, -0.12).lerp(V(sx * 0.3, -1, 0.32), dive);
      const w = V(sx * 0.15, 1, -0.35).lerp(V(sx * 0.15, -1, 0.35), dive);
      setLimbDirs(b["arm" + s], b["fore" + s], u, w, false);
      const lu = V(sx * 0.38, -1, 0.1 + fl2).lerp(V(sx * 0.06, -1, 0.05), dive);
      const lw = V(sx * 0.15, -0.35, 1).lerp(V(sx * 0.04, -1, 0.12), dive);
      setLimbDirs(b["leg" + s], b["shin" + s], lu, lw, true);
    }
  }

  _poseGlide(t, p) {
    const b = this.b, sw = Math.sin(t * 2.3), sw2 = Math.sin(t * 3.1 + 0.6);
    b.hips.position.y = 0.97;
    b.hips.rotation.set(0.1, 0, sw * 0.05);
    b.spine.rotation.set(-0.05, 0, 0);
    b.head.rotation.set(-0.15 + (p.pitch || 0) * 0.2, 0, 0);
    this.gliderMount.rotation.set(0.04, 0, -sw * 0.06);
    b.legL.rotation.set(0.15 + sw2 * 0.12, 0, -0.06); b.shinL.rotation.x = -0.35 - sw2 * 0.1;
    b.legR.rotation.set(-0.05 - sw2 * 0.12, 0, 0.06); b.shinR.rotation.x = -0.55 + sw2 * 0.1;
    // hands IK'd onto the handlebar
    this.root.updateMatrixWorld(true);
    for (const [s, sx] of [["L", -1], ["R", 1]]) {
      const w = this.gliderMount.localToWorld(V(sx * 0.2, 0, 0));
      b.spine.worldToLocal(w);
      ikLimb(b["arm" + s], b["fore" + s], w, V(sx, -0.2, 0.6), UPPER, GRIP);
    }
  }

  _poseDead(dt) {
    const b = this.b, k = sstep(0, 0.55, dt), bounce = Math.sin(clamp((dt - 0.5) / 0.25, 0, 1) * Math.PI) * 0.06;
    b.hips.position.y = lerp(HIP_Y, 0.2, k) + bounce;
    b.hips.rotation.set(lerp(0, 1.42, k), 0, 0.1 * k);
    b.spine.rotation.set(-0.1 * k, 0, 0);
    b.head.rotation.set(-0.3 * k, 0.4 * k, 0);
    b.armL.rotation.set(0.3 * k, 0, -1.25 * k); b.foreL.rotation.x = 0.6 * k;
    b.armR.rotation.set(0.2 * k, 0, 1.1 * k); b.foreR.rotation.x = 0.9 * k;
    b.legL.rotation.set(0.25 * k, 0, -0.25 * k); b.shinL.rotation.x = -0.3 * k;
    b.legR.rotation.set(0.6 * k, 0, 0.2 * k); b.shinR.rotation.x = -0.9 * k;
    b.eyes.scale.y = lerp(1, 0.1, k);
  }

  _animateEmote(id, et) {
    const b = this.b, PI = Math.PI;
    if (id === "floss") {
      // Pickle Wiggle: palms pressed together overhead (a pickle!) while the body ripples in an S-curve
      const w = et * 7.5, s = Math.sin(w), s2 = Math.sin(w - 0.9), s3 = Math.sin(w - 1.8);
      b.hips.position.set(s * 0.07, HIP_Y - 0.06 - Math.abs(Math.cos(w)) * 0.04, 0);
      b.hips.rotation.set(0, 0, -s * 0.18);
      b.spine.rotation.set(0, s3 * 0.1, s2 * 0.32);
      b.head.rotation.set(0.05, 0, -s3 * 0.25);
      this.b.spine.updateMatrix();
      ikLimb(b.armL, b.foreL, V(-0.03 - s3 * 0.05, 0.98, -0.06), V(-1, 0.1, 0.2), UPPER, GRIP);
      ikLimb(b.armR, b.foreR, V(0.03 - s3 * 0.05, 0.98, -0.06), V(1, 0.1, 0.2), UPPER, GRIP);
      b.legL.rotation.set(0.22, 0, -0.1 + s * 0.1); b.shinL.rotation.x = -0.4 - Math.max(0, s) * 0.3;
      b.legR.rotation.set(0.22, 0, 0.1 + s * 0.1); b.shinR.rotation.x = -0.4 - Math.max(0, -s) * 0.3;
    } else if (id === "take_l") {
      // Victory Lap: high-knee jog while turning a full lap on the spot, fists pumping in a V
      const beat = et * 8.5, sB = Math.sin(beat);
      const hop = Math.abs(sB) * 0.07;
      b.hips.position.set(0, HIP_Y + hop - 0.02, 0);
      b.hips.rotation.set(-0.06, (et / 5) * PI * 2, sB * 0.05);
      b.spine.rotation.set(0.12, -sB * 0.1, 0);
      b.head.rotation.set(-0.3, sB * 0.15, 0);
      const pump = Math.sin(beat * 2) * 0.12;
      b.armL.rotation.set(0.2, 0, -2.55 - pump); b.foreL.rotation.x = 0.5 + pump;
      b.armR.rotation.set(0.2, 0, 2.55 + pump); b.foreR.rotation.x = 0.5 + pump;
      b.legL.rotation.set(Math.max(0, sB) * 1.25, 0, -0.04); b.shinL.rotation.x = -Math.max(0, sB) * 1.6 - 0.1;
      b.legR.rotation.set(Math.max(0, -sB) * 1.25, 0, 0.04); b.shinR.rotation.x = -Math.max(0, -sB) * 1.6 - 0.1;
    } else if (id === "wave") {
      // GG Wave: hand on hip, big friendly wave, little bounce
      const w = Math.sin(et * 11);
      b.hips.position.set(0, HIP_Y + Math.abs(Math.sin(et * 5)) * 0.02, 0);
      b.hips.rotation.set(0, 0, 0.06);
      b.spine.rotation.set(-0.05, -0.1, -0.08);
      b.head.rotation.set(-0.08, 0.1 + Math.sin(et * 3) * 0.08, 0.14);
      b.armR.rotation.set(0.15, -0.3, 2.45); b.foreR.rotation.set(0.4 + w * 0.5, 0, 0);
      this.b.spine.updateMatrix();
      ikLimb(b.armL, b.foreL, V(-0.2, 0.0, -0.02), V(-1, 0.1, 0.5), UPPER, GRIP);
      b.legL.rotation.set(0.05, 0, -0.06); b.legR.rotation.set(-0.05, 0, 0.12); b.shinR.rotation.x = -0.18;
    } else {
      // Dilly Shuffle: side-step heel taps, swaying hips, alternating elbow pumps
      const g = et * 6.4, sw = Math.sin(g), bounce = Math.abs(Math.cos(g));
      b.hips.position.set(sw * 0.1, HIP_Y - 0.05 + bounce * 0.05, 0);
      b.hips.rotation.set(0, sw * 0.25, -sw * 0.08);
      b.spine.rotation.set(0.06, -sw * 0.35, sw * 0.08);
      b.head.rotation.set(Math.sin(g * 2) * 0.12, sw * 0.2, -sw * 0.06);
      const e = Math.sin(g * 2);
      b.armL.rotation.set(0.55 + e * 0.45, 0, -0.35); b.foreL.rotation.x = 1.5 - e * 0.3;
      b.armR.rotation.set(0.55 - e * 0.45, 0, 0.35); b.foreR.rotation.x = 1.5 + e * 0.3;
      b.legL.rotation.set(0.15 + Math.max(0, sw) * 0.45, 0, -0.12 - Math.max(0, sw) * 0.2); b.shinL.rotation.x = -0.3 - Math.max(0, sw) * 0.7;
      b.legR.rotation.set(0.15 + Math.max(0, -sw) * 0.45, 0, 0.12 + Math.max(0, -sw) * 0.2); b.shinR.rotation.x = -0.3 - Math.max(0, -sw) * 0.7;
    }
  }

  // smooth the freshly computed pose against the previous frame (state changes never snap)
  _finish(step, rate) {
    const b = this.b;
    if (this._first) { this._first = false; return; }
    const k = 1 - Math.exp(-step * rate);
    for (let i = 0; i < POSE_BONES.length; i++) {
      const q = b[POSE_BONES[i]].quaternion;
      _mq.copy(q); q.copy(this._prevQ[i]).slerp(_mq, k);
    }
    b.hips.position.lerpVectors(this._prevHip, b.hips.position, k);
    if (this.gunSocket.visible) {
      _mq.copy(this.gunSocket.quaternion); this.gunSocket.quaternion.copy(this._sockQ).slerp(_mq, Math.min(1, k * 1.5));
      this.gunSocket.position.lerpVectors(this._sockP, this.gunSocket.position, Math.min(1, k * 1.5));
    }
  }

  dispose() {
    if (this.root.parent) this.root.parent.remove(this.root);
    this.skeleton.dispose && this.skeleton.dispose();
  }
}

// ---------------------------------------------------------------------------------------------
// Brine Blimp (local -Z = front nose, +Y = up; matches yaw convention (-sin, -cos))
// A chunky pickle airship: bumpy ridged envelope, yellow gondola with lit windows, bevelled fins,
// twin pusher props and DILLY NITE livery. (Exported under the contract name makeBattleBusMesh.)
function makeLiveryTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 256;
  const x = c.getContext("2d");
  x.clearRect(0, 0, 1024, 256);
  x.font = "900 150px Impact, 'Arial Black', sans-serif";
  x.textAlign = "center"; x.textBaseline = "middle";
  x.lineJoin = "round";
  x.lineWidth = 34; x.strokeStyle = "#0f3d1c"; x.strokeText("DILLY NITE", 512, 136);
  x.lineWidth = 16; x.strokeStyle = "#fff7d1"; x.strokeText("DILLY NITE", 512, 136);
  x.fillStyle = "#fcd34d"; x.fillText("DILLY NITE", 512, 136);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function envR(z) {
  const f = clamp((z + 8.6) / 17.2, 0, 1);
  return 2.95 * Math.pow(Math.sin(Math.PI * clamp(f * 0.98 + 0.01, 0, 1)), 0.62) * (1 + 0.06 * Math.sin(f * Math.PI * 2 - 1.2));
}
export function makeBattleBusMesh() {
  const g = new THREE.Group();
  g.rotation.order = "YXZ";
  const P = new PartBuilder(null, true);
  const pickle = 0x5aa832, ridge = 0x3b7f22, wart = 0x7cc24a, yel = 0xfacc15, darkM = 0x334155, win = 0xbae6fd, fin = 0x1f6b35;
  // envelope: lathe pickle along Z (slightly fatter at the back), scaled a touch flatter
  const prof = [];
  for (let i = 0; i <= 16; i++) {
    const f = i / 16, y = -8.6 + f * 17.2;
    const r = 2.95 * Math.pow(Math.sin(Math.PI * clamp(f * 0.98 + 0.01, 0, 1)), 0.62) * (1 + 0.06 * Math.sin(f * Math.PI * 2 - 1.2));
    prof.push([Math.max(0.0, r), y]);
  }
  prof[0][0] = 0; prof[16][0] = 0;
  P.add(lathe(prof, 26, 1, 0.92), pickle, { p: [0, 3.2, 0], r: [Math.PI / 2, 0, 0], grad: [0.82, 1.06, 0.6, 6.0] });
  for (let i = -3; i <= 3; i++) {
    const zz = i * 2.15, f = (zz + 8.6) / 17.2;
    const r = 2.95 * Math.pow(Math.sin(Math.PI * clamp(f * 0.98 + 0.01, 0, 1)), 0.62) * (1 + 0.06 * Math.sin(f * Math.PI * 2 - 1.2));
    P.add(tor(r * 1.005, 0.09, 5, 30), ridge, { p: [0, 3.2, zz], s: [1, 0.92, 1] });
  }
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2, zz = (rnd() * 2 - 1) * 7.2, f = (zz + 8.6) / 17.2;
    const r = 2.95 * Math.pow(Math.sin(Math.PI * clamp(f * 0.98 + 0.01, 0, 1)), 0.62) * (1 + 0.06 * Math.sin(f * Math.PI * 2 - 1.2));
    if (Math.abs(Math.cos(a)) > 0.86 && Math.abs(zz) < 5) continue; // keep the livery clear
    P.add(ell(0.26, 0.26, 0.36, 7, 5), wart, { p: [Math.cos(a) * r * 0.98, 3.2 + Math.sin(a) * r * 0.9, zz] });
  }
  // gondola
  P.add(sbox(2.2, 1.35, 5.4, 0.28, 16, 10), yel, { p: [0, -0.35, -0.4] });
  P.add(sbox(2.24, 0.5, 4.4, 0.3, 14, 6), win, { p: [0, -0.15, -0.35], unlit: 1 });
  P.add(ell(0.95, 0.62, 0.8, 12, 8), 0x7dd3fc, { p: [0, -0.2, -2.95] });
  P.add(sbox(2.4, 0.18, 5.7, 0.3, 14, 6), darkM, { p: [0, -1.08, -0.4] });
  for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) P.add(sbox(0.06, 0.52, 0.12, 0.5, 4, 4), 0xa16207, { p: [sx * 1.13, -0.15, -2.2 + i * 0.95] });
  for (const [cx, cz] of [[-0.8, -2.4], [0.8, -2.4], [-0.8, 1.6], [0.8, 1.6]]) {
    const a = V(cx, 0.3, cz), b = V(cx * 1.9, 1.6, cz), dir = b.clone().sub(a), len = dir.length();
    P.add(cap(0.06, len, 1, 6), 0x475569, { m: new THREE.Matrix4().compose(a.clone().addScaledVector(dir, 0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()), V(1, 1, 1)) });
  }
  // tail fins (bevelled) + yellow tips
  const finShape = [[-1.4, 1.0], [1.2, 0.5], [2.3, 0.6], [2.5, 3.1], [1.1, 3.1]];
  for (const rz of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    P.add(extrudeShape(finShape, 0.16, 0.06), fin, { p: [0, 3.2, 6.4], r: [0, -Math.PI / 2, rz, "ZYX"] });
    P.add(sbox(0.26, 0.3, 1.5, 0.4, 6, 6), yel, { m: new THREE.Matrix4().makeTranslation(0, 3.2, 8.2).multiply(new THREE.Matrix4().makeRotationZ(rz)).multiply(new THREE.Matrix4().makeTranslation(0, 3.15, 0)) });
  }
  // nose cap + stern ring
  P.add(sph(0.55, 10, 8), ridge, { p: [0, 3.2, -8.35], s: [1, 1, 0.6] });
  P.add(tor(0.8, 0.14, 6, 18), yel, { p: [0, 3.2, 8.15] });
  // engine pods
  for (const sx of [-1, 1]) {
    P.add(sbox(0.9, 0.2, 0.42, 0.4, 6, 4), darkM, { p: [sx * 1.45, -0.25, 1.0] });
    P.add(lathe([[0, -0.6], [0.24, -0.5], [0.32, -0.1], [0.3, 0.35], [0.18, 0.55], [0, 0.6]], 12), darkM, { p: [sx * 1.95, -0.25, 1.05], r: [Math.PI / 2, 0, 0] });
    P.add(tor(0.33, 0.05, 4, 14), yel, { p: [sx * 1.95, -0.25, 0.85] });
  }
  const body = kitMesh(P, true);
  body.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  g.add(body);

  // Livery on both sides
  const tex = makeLiveryTexture();
  if (tex) {
    const liveryMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 2.3, 12, 4), liveryMat);
      // wrap the decal onto the envelope surface
      const pp = plane.geometry.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const zw = -0.3 - sx * pp.getX(i), dy = (3.6 + pp.getY(i) - 3.2) / 0.92, R = envR(zw);
        pp.setZ(i, Math.sqrt(Math.max(0.01, R * R - dy * dy)) + 0.06 - 3.0);
      }
      plane.geometry.computeVertexNormals();
      plane.position.set(sx * 3.0, 3.6, -0.3);
      plane.rotation.y = sx * Math.PI / 2;
      g.add(plane);
    }
  }
  // spinning propellers (rear of the pods)
  const propellers = [];
  const PP = new PartBuilder(null, true);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    PP.add(ell(0.13, 0.78, 0.04, 6, 6), yel, { p: [Math.sin(a) * 0.72, Math.cos(a) * 0.72, 0], r: [0.3, 0, -a, "ZYX"] });
  }
  PP.add(sph(0.16, 8, 6), 0xef4444, { s: [1, 1, 1.4] });
  const propProto = kitMesh(PP, false);
  for (const sx of [-1, 1]) {
    const prop = propProto.clone();
    prop.position.set(sx * 1.95, -0.25, 1.7);
    g.add(prop);
    propellers.push(prop);
  }
  // warm thruster glow at the stern
  const thrusterFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 2.0, 12).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.55, depthWrite: false })
  );
  thrusterFlame.position.set(0, 3.2, 9.3);
  g.add(thrusterFlame);
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  g.userData = { propellers, thrusterFlame, time: 0 };
  return g;
}

export function updateBattleBusMesh(mesh, bus, dt = 0.016) {
  if (!mesh) return;
  const ud = mesh.userData || {};
  const step = clamp(dt || 0.016, 0, 0.1);
  ud.time = (ud.time || 0) + step;
  const t = ud.time;
  if (bus) {
    if (bus.active === false || bus.visible === false) { mesh.visible = false; return; }
    mesh.visible = true;
    const bob = Math.sin(t * 1.9) * 0.45;
    mesh.position.set(bus.x || 0, (bus.y || 180) + bob, bus.z || 0);
    const fx = bus.vx != null ? bus.vx : bus.dx;
    const fz = bus.vz != null ? bus.vz : bus.dz;
    if (fx != null && fz != null && Math.hypot(fx, fz) > 0.01) mesh.rotation.y = Math.atan2(-fx, -fz);
    else if (typeof bus.yaw === "number") mesh.rotation.y = bus.yaw;
    mesh.rotation.z = Math.sin(t * 1.3) * 0.04;
    mesh.rotation.x = Math.sin(t * 0.9) * 0.025;
  }
  if (ud.propellers) for (const p of ud.propellers) p.rotation.z += step * 24;
  if (ud.thrusterFlame) {
    const pulse = 0.85 + Math.sin(t * 28) * 0.22;
    ud.thrusterFlame.scale.set(0.9 + Math.sin(t * 20) * 0.1, 0.9 + Math.cos(t * 23) * 0.1, pulse);
  }
}

// ---------------------------------------------------------------------------------------------
// Chest, Golden Jar & Supply Drop meshes
// Chests and jars are baked + instanced by render.js (per material, uv kept, vertex colours dropped),
// so they use per-colour toon materials + a shared static outline material.
function boxUV(geo, tu, tv) { return planarUV(geo, tu, tv); }
let _chestWood = null;
function chestWoodMat() {
  if (_chestWood) return _chestWood;
  const tex = makeBuildTexture("wood");
  _chestWood = toonMat({ color: 0xd08a52, map: tex || null });
  return _chestWood;
}
export function makeChestMesh() {
  const g = new THREE.Group();
  const wood = chestWoodMat(), gold = toonCol(0xfbbf24, { emissive: 0x8a5a00, emissiveIntensity: 0.35 }), dark = toonCol(0x3b2414), ol = staticOutline();
  const add = (geo, mat, parent = g, outline = false) => {
    const m = new THREE.Mesh(geo, mat); parent.add(m);
    if (outline) parent.add(new THREE.Mesh(geo, ol));
    return m;
  };
  // body
  const base = boxUV(sbox(1.12, 0.56, 0.74, 0.16, 16, 10).translate(0, 0.28, 0), 0.9, 0.62);
  add(base, wood, g, true);
  for (const sx of [-0.4, 0.4]) add(sbox(0.12, 0.6, 0.78, 0.25, 8, 8).translate(sx, 0.28, 0), gold);
  add(sbox(1.17, 0.09, 0.79, 0.25, 12, 4).translate(0, 0.53, 0), gold);
  add(sbox(1.17, 0.07, 0.79, 0.25, 12, 4).translate(0, 0.035, 0), gold);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(sph(0.06, 6, 5).translate(sx * 0.56, 0.07, sz * 0.37), gold);
  // hinged lid (pivot at the rear top edge, +Z)
  const lid = new THREE.Group();
  lid.position.set(0, 0.56, 0.37);
  g.add(lid);
  const dome = new THREE.CylinderGeometry(0.37, 0.37, 1.12, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
  dome.scale(1, 0.7, 1.0);
  dome.translate(0, 0.02, -0.37);
  add(boxUV(dome, 0.9, 0.62), wood, lid, true);
  for (const sx of [-0.4, 0.4]) add(new THREE.TorusGeometry(0.375, 0.05, 6, 12, Math.PI).rotateY(Math.PI / 2).scale(1, 0.7, 1).translate(sx, 0.02, -0.37), gold, lid);
  add(sbox(0.22, 0.26, 0.08, 0.35, 8, 8).translate(0, 0.0, -0.76), gold, lid);
  add(ell(0.035, 0.05, 0.02, 6, 5).translate(0, 0.01, -0.805), dark, lid);
  add(sph(0.05, 8, 6).translate(0, 0.27, -0.37), gold, lid);
  // treasure glint inside (visible when opened) + warm aura
  const inner = add(sbox(1.0, 0.1, 0.6, 0.3, 8, 4).translate(0, 0.5, 0), toonCol(0xfde68a, { emissive: 0xf59e0b, emissiveIntensity: 0.8 }));
  inner.visible = false;
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.set(0, 0.58, 0);
  g.add(glow);
  g.traverse((o) => { if (o.isMesh && o !== glow) { o.castShadow = o.material !== ol; o.receiveShadow = true; } });
  g.userData = {
    lid, glow,
    setOpened(opened) { lid.rotation.x = opened ? 1.65 : 0; glow.visible = !opened; inner.visible = !!opened; }
  };
  return g;
}

// Golden Jar: a fat golden jar of lucky pickles, ridged lid, label, glow (exported as makeLlamaMesh)
let _jarLabel = null;
function jarLabelTex() {
  if (_jarLabel || typeof document === "undefined") return _jarLabel;
  const c = document.createElement("canvas"); c.width = 512; c.height = 128;
  const x = c.getContext("2d");
  x.fillStyle = "#14532d"; x.fillRect(0, 0, 512, 128);
  x.fillStyle = "#fef3c7"; x.fillRect(0, 10, 512, 108);
  for (const cx of [128, 384]) {
    x.fillStyle = "#16a34a"; x.beginPath(); x.ellipse(cx, 64, 58, 30, -0.35, 0, Math.PI * 2); x.fill();
    x.strokeStyle = "#14532d"; x.lineWidth = 6; x.stroke();
    x.fillStyle = "#4ade80"; for (const [dx, dy] of [[-20, -6], [8, -14], [26, 2], [-4, 10]]) { x.beginPath(); x.arc(cx + dx, 64 + dy, 6, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = "#facc15"; x.font = "900 34px 'Arial Black', Impact, sans-serif"; x.textAlign = "center";
  }
  x.fillStyle = "#b45309"; x.font = "900 40px 'Arial Black', Impact, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("DILL", 256, 66);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = THREE.RepeatWrapping;
  _jarLabel = t;
  return t;
}
export function makeLlamaMesh() {
  const g = new THREE.Group();
  const gold = toonCol(0xf5b301, { emissive: 0x7c4a03, emissiveIntensity: 0.3 });
  const glass = toonCol(0xffb020, { emissive: 0xd97706, emissiveIntensity: 0.28 });
  const lidM = toonCol(0xffd23f, { emissive: 0x854d0e, emissiveIntensity: 0.25 });
  const shine = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const ol = staticOutline();
  const jar = new THREE.Group();
  g.add(jar);
  const add = (geo, mat, outline = false) => { const m = new THREE.Mesh(geo, mat); jar.add(m); if (outline) jar.add(new THREE.Mesh(geo, ol)); return m; };
  const body = add(new THREE.LatheGeometry([[0, 0.05], [0.6, 0.05], [0.72, 0.18], [0.78, 0.6], [0.78, 1.25], [0.7, 1.6], [0.55, 1.78], [0.5, 1.86], [0, 1.86]].map(([r, y]) => new THREE.Vector2(r, y)), 20), glass, true);
  body.onBeforeRender = () => { const t = performance.now() * 0.001; jar.rotation.z = Math.sin(t * 2.2) * 0.07; jar.rotation.x = Math.cos(t * 1.7) * 0.05; };
  add(new THREE.CylinderGeometry(0.66, 0.7, 0.12, 20).translate(0, 0.06, 0), gold);
  // ridged lid + knob
  add(new THREE.LatheGeometry([[0, 1.86], [0.56, 1.86], [0.6, 1.92], [0.6, 2.1], [0.55, 2.16], [0, 2.18]].map(([r, y]) => new THREE.Vector2(r, y)), 20), lidM, true);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; add(sbox(0.05, 0.2, 0.05, 0.5, 4, 4).translate(Math.cos(a) * 0.6, 2.01, Math.sin(a) * 0.6), gold); }
  add(sph(0.16, 10, 8).scale(1, 0.8, 1).translate(0, 2.25, 0), gold, true);
  // label band
  const lab = new THREE.CylinderGeometry(0.795, 0.795, 0.52, 20, 1, true).translate(0, 0.92, 0);
  add(lab, toonMat({ color: 0xffffff, map: jarLabelTex() }));
  // glass glints
  add(ell(0.05, 0.34, 0.02, 6, 6).translate(-0.42, 1.35, -0.6).rotateY(0.1), shine);
  add(ell(0.035, 0.12, 0.015, 6, 5).translate(-0.27, 1.55, -0.68), shine);
  // golden glow inside + light column
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  inner.position.y = 1.0;
  jar.add(inner);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.5, 2.2, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  glow.position.y = 3.4;
  g.add(glow);
  g.traverse((o) => { if (o.isMesh && o !== glow && o !== inner) { o.castShadow = o.material !== ol && o.material !== shine; o.receiveShadow = true; } });
  g.userData = { glow, jar, wobble(t) { jar.rotation.z = Math.sin(t * 2.2) * 0.07; jar.rotation.x = Math.cos(t * 1.7) * 0.05; } };
  return g;
}

export function makeSupplyDropMesh() {
  const g = new THREE.Group();
  // crate
  const C = new PartBuilder(null, true);
  C.add(sbox(1.5, 1.4, 1.5, 0.22, 16, 12), 0x2563eb, { p: [0, 0.72, 0] });
  for (const y of [0.12, 1.32]) C.add(sbox(1.62, 0.2, 1.62, 0.3, 16, 6), 0xfacc15, { p: [0, y, 0] });
  for (const [x, z, ry] of [[0, -0.76, 0], [0, 0.76, 0], [-0.76, 0, Math.PI / 2], [0.76, 0, Math.PI / 2]]) {
    C.add(sbox(0.16, 1.1, 0.06, 0.4, 6, 8), 0xfacc15, { p: [x, 0.72, z], r: [0, ry, 0.0] });
    C.add(sbox(0.5, 0.5, 0.04, 0.3, 8, 8), 0xdbeafe, { p: [x * 1.01, 0.72, z * 1.01], r: [0, ry, Math.PI / 4], d: 1 });
    C.add(sbox(0.3, 0.3, 0.05, 0.3, 8, 8), 0x2563eb, { p: [x * 1.02, 0.72, z * 1.02], r: [0, ry, Math.PI / 4], d: 1 });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) C.add(sph(0.07, 6, 5), 0x1e293b, { p: [sx * 0.74, 1.42, sz * 0.74] });
  const crate = kitMesh(C, true);
  g.add(crate);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
  beacon.position.y = 1.56;
  g.add(beacon);
  // balloon: 10 alternating gores + cords + basket ring
  const B = new PartBuilder(null, true);
  for (let i = 0; i < 10; i++) {
    const s = new THREE.SphereGeometry(1.85, 3, 12, (i / 10) * Math.PI * 2, Math.PI / 5);
    B.add(s, i % 2 ? 0x2563eb : 0xfacc15, { p: [0, 5.6, 0], s: [1, 1.18, 1] });
  }
  B.add(tor(0.62, 0.08, 6, 16), 0x1e293b, { p: [0, 3.65, 0], r: [Math.PI / 2, 0, 0] });
  for (const [cx, cz] of [[-0.68, -0.68], [0.68, -0.68], [-0.68, 0.68], [0.68, 0.68]]) {
    const a = V(cx, 1.45, cz), b = V(cx * 0.62, 3.65, cz * 0.62), dir = b.clone().sub(a), len = dir.length();
    B.add(cap(0.025, len, 1, 4), 0xe2e8f0, { m: new THREE.Matrix4().compose(a.clone().addScaledVector(dir, 0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()), V(1, 1, 1)) });
  }
  const balloon = kitMesh(B, true);
  g.add(balloon);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.45, 22, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.y = 11;
  g.add(beam);
  g.traverse((o) => { if (o.isMesh && o !== beam && !o.userData.outline) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { balloon, beam, beacon };
  return g;
}

// ---------------------------------------------------------------------------------------------
// Player-Built Fortifications: Wall (edit mode 0 solid, 1 door, 2 window, 3 arch), Floor, Ramp, Cone
// render.js bakes these into instanced buckets: the FIRST mesh's material is the "main" bucket and
// every other mesh is merged into the trim bucket, so only two materials are used per piece.
// `editMode` also accepts the legacy boolean (true = door). Openings match world.js buildWallBoxes.
export function makeBuildMesh(piece = "wall", matType = "wood", editMode = 0) {
  const em = typeof editMode === "boolean" ? (editMode ? 1 : 0) : (((editMode | 0) % 4) + 4) % 4;
  const g = new THREE.Group();
  const mainMat = getBuildMaterial(matType);
  const trimMat = getBuildTrimMaterial(matType);
  const W = GRID, H = GRID_H, T = 0.22;
  const wood = matType === "wood", brick = matType === "brick", metal = matType === "metal";
  const addGeo = (geo, m, uvs = true) => {
    const gg = uvs ? planarUV(geo) : geo;
    const mesh = new THREE.Mesh(gg, m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const addBox = (w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    xf(geo, [x, y, z], [rx, ry, rz]);
    return addGeo(geo, m);
  };
  // main surfaces first (bucket 0)
  if (piece === "wall") {
    if (em === 1) {
      // doorway (1.4 x 2.4 m opening)
      const doorW = 1.4, doorH = 2.4, sideW = (W - doorW) * 0.5, topH = H - doorH;
      addBox(sideW, H, T, mainMat, -(doorW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(sideW, H, T, mainMat, +(doorW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(doorW, topH, T, mainMat, 0, doorH + topH * 0.5, 0);
      addBox(0.16, doorH, T + 0.1, trimMat, -doorW * 0.5, doorH * 0.5, 0);
      addBox(0.16, doorH, T + 0.1, trimMat, +doorW * 0.5, doorH * 0.5, 0);
      addBox(doorW + 0.3, 0.18, T + 0.12, trimMat, 0, doorH, 0);
    } else if (em === 2) {
      // shoot-through window (1.36 x 1.12 m, sill at 1.12 m) with a chunky frame and a ledge
      const winW = 1.36, winB = 1.12, winT = 2.24, sideW = (W - winW) * 0.5, topH = H - winT;
      addBox(sideW, H, T, mainMat, -(winW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(sideW, H, T, mainMat, +(winW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(winW, winB, T, mainMat, 0, winB * 0.5, 0);
      addBox(winW, topH, T, mainMat, 0, winT + topH * 0.5, 0);
      const wh = winT - winB;
      addBox(0.16, wh + 0.16, T + 0.1, trimMat, -winW * 0.5, (winB + winT) * 0.5, 0);
      addBox(0.16, wh + 0.16, T + 0.1, trimMat, +winW * 0.5, (winB + winT) * 0.5, 0);
      addBox(winW + 0.36, 0.16, T + 0.26, trimMat, 0, winB, 0);
      addBox(winW + 0.3, 0.18, T + 0.12, trimMat, 0, winT, 0);
    } else if (em === 3) {
      // wide archway (2.56 x 2.62 m) with angled corner braces
      const archW = 2.56, archH = 2.62, sideW = (W - archW) * 0.5, topH = H - archH;
      addBox(sideW, H, T, mainMat, -(archW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(sideW, H, T, mainMat, +(archW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(archW, topH, T, mainMat, 0, archH + topH * 0.5, 0);
      addBox(0.16, archH, T + 0.1, trimMat, -archW * 0.5, archH * 0.5, 0);
      addBox(0.16, archH, T + 0.1, trimMat, +archW * 0.5, archH * 0.5, 0);
      addBox(archW + 0.3, 0.18, T + 0.12, trimMat, 0, archH, 0);
      for (const sx of [-1, 1]) addBox(0.72, 0.16, T + 0.08, trimMat, sx * (archW * 0.5 - 0.25), archH - 0.25, 0, 0, 0, -sx * Math.PI * 0.25);
    } else if (wood) {
      // individual boards with a slight stagger so the planks read in silhouette
      const n = 5, bh = H / n;
      for (let i = 0; i < n; i++) addBox(W - 0.06, bh, T - (i % 2) * 0.04, mainMat, (i % 2 ? 0.02 : -0.02), bh * (i + 0.5), (i % 2) * 0.02);
    } else {
      addBox(W, H, T, mainMat, 0, H * 0.5, 0);
    }
    if (em === 0) {
      if (wood) {
        // Z-brace
        const dl = Math.hypot(W - 0.5, H - 0.9), ang = Math.atan2(H - 0.9, W - 0.5);
        for (const sz of [-1, 1]) {
          addBox(dl, 0.2, 0.07, trimMat, 0, H * 0.5, sz * (T * 0.5 + 0.035), 0, 0, ang);
          addBox(W - 0.3, 0.2, 0.07, trimMat, 0, 0.55, sz * (T * 0.5 + 0.035));
          addBox(W - 0.3, 0.2, 0.07, trimMat, 0, H - 0.55, sz * (T * 0.5 + 0.035));
        }
      } else if (brick) {
        // stone quoins + capstone
        for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) addBox(0.42 - (i % 2) * 0.14, 0.42, T + 0.08, trimMat, sx * (W * 0.5 - 0.21 + (i % 2) * 0.07), 0.3 + i * 0.95, 0);
        addBox(W + 0.06, 0.2, T + 0.14, trimMat, 0, H - 0.1, 0);
      } else {
        // raised ribs + kick plate
        for (const x of [-W / 6, W / 6]) addBox(0.16, H - 0.3, T + 0.1, trimMat, x, H * 0.5, 0);
        addBox(W - 0.3, 0.3, T + 0.08, trimMat, 0, 0.3, 0);
      }
    }
    addBox(0.18, H, T + 0.08, trimMat, -W * 0.5 + 0.09, H * 0.5, 0);
    addBox(0.18, H, T + 0.08, trimMat, +W * 0.5 - 0.09, H * 0.5, 0);
    addBox(W, 0.16, T + 0.08, trimMat, 0, 0.08, 0);
    addBox(W, 0.16, T + 0.08, trimMat, 0, H - 0.08, 0);
  } else if (piece === "floor") {
    if (wood) {
      const n = 6, bw = W / n;
      for (let i = 0; i < n; i++) addBox(bw, T - (i % 2) * 0.03, W - 0.1, mainMat, -W * 0.5 + bw * (i + 0.5), -(i % 2) * 0.015, 0);
    } else addBox(W, T, W, mainMat, 0, 0, 0);
    addBox(W, T + 0.06, 0.2, trimMat, 0, 0, -W * 0.5 + 0.1);
    addBox(W, T + 0.06, 0.2, trimMat, 0, 0, +W * 0.5 - 0.1);
    addBox(0.2, T + 0.06, W, trimMat, -W * 0.5 + 0.1, 0, 0);
    addBox(0.2, T + 0.06, W, trimMat, +W * 0.5 - 0.1, 0, 0);
    if (metal) for (const x of [-W / 6, W / 6]) addBox(0.14, T + 0.04, W - 0.3, trimMat, x, 0, 0);
  } else if (piece === "ramp") {
    // climbs from y = 0 at local +Z (+W/2) up to y = H at local -Z (-W/2)
    const slopeLen = Math.hypot(W, H), slopeAng = Math.atan2(H, W);
    addBox(W - 0.12, 0.2, slopeLen, mainMat, 0, H * 0.5, 0, slopeAng, 0, 0);
    const steps = 7, treadD = W / steps, treadH = H / steps;
    for (let i = 0; i < steps; i++) {
      const f = (i + 0.5) / steps;
      addBox(W - 0.2, treadH * 0.5, treadD * 0.95, wood ? mainMat : trimMat, 0, f * H + 0.02, W * 0.5 - f * W);
    }
    for (const sx of [-W * 0.5 + 0.1, W * 0.5 - 0.1]) addBox(0.18, 0.34, slopeLen, trimMat, sx, H * 0.5 + 0.06, 0, slopeAng, 0, 0);
  } else {
    // cone: 4-sided roof with ridge caps
    const coneH = H * 0.86, rad = W / Math.SQRT2;
    const cone_ = new THREE.ConeGeometry(rad, coneH, 4, 1);
    cone_.rotateY(Math.PI / 4); cone_.translate(0, coneH * 0.5, 0);
    addGeo(cone_, mainMat);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2, cx = Math.cos(a) * rad * 0.5, cz = Math.sin(a) * rad * 0.5;
      const len = Math.hypot(rad, coneH);
      const geo = new THREE.BoxGeometry(0.16, len, 0.16);
      const m = new THREE.Matrix4().compose(V(cx, coneH * 0.5, cz), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(-Math.cos(a) * rad, coneH, -Math.sin(a) * rad).normalize()), V(1, 1, 1));
      geo.applyMatrix4(m);
      addGeo(geo, trimMat);
    }
    addBox(W, 0.18, 0.18, trimMat, 0, 0.09, -W * 0.5 + 0.09);
    addBox(W, 0.18, 0.18, trimMat, 0, 0.09, +W * 0.5 - 0.09);
    addBox(0.18, 0.18, W, trimMat, -W * 0.5 + 0.09, 0.09, 0);
    addBox(0.18, 0.18, W, trimMat, +W * 0.5 - 0.09, 0.09, 0);
  }
  g.userData.piece = piece;
  g.userData.matType = matType;
  g.userData.editMode = em;
  g.userData.editDoor = em === 1;
  return g;
}

export function makeBuildGhost(piece = "wall") {
  const g = new THREE.Group();
  const W = GRID, H = GRID_H, T = 0.22;
  const fillMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.9 });
  let geo, posY = 0, rotX = 0, rotY = 0;
  if (piece === "wall") { geo = new THREE.BoxGeometry(W, H, T); posY = H * 0.5; }
  else if (piece === "floor") { geo = new THREE.BoxGeometry(W, T, W); posY = 0; }
  else if (piece === "ramp") { geo = new THREE.BoxGeometry(W, 0.24, Math.hypot(W, H)); posY = H * 0.5; rotX = Math.atan2(H, W); }
  else { const coneH = H * 0.86; geo = new THREE.ConeGeometry(W / Math.SQRT2, coneH, 4); posY = coneH * 0.5; rotY = Math.PI / 4; }
  const mesh = new THREE.Mesh(geo, fillMat);
  mesh.position.y = posY; mesh.rotation.set(rotX, rotY, 0);
  g.add(mesh);
  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
  wire.position.copy(mesh.position); wire.rotation.copy(mesh.rotation);
  g.add(wire);
  const setValid = (ok) => { fillMat.color.setHex(ok ? 0x38bdf8 : 0xef4444); edgeMat.color.setHex(ok ? 0xbae6fd : 0xfca5a5); };
  g.setValid = setValid;
  g.userData = { fillMat, edgeMat, setValid, piece };
  return g;
}

// ---------------------------------------------------------------------------------------------
// Ground loot pickup mesh: rarity beam + ring + floating item
function lootMatBundle(mKey) {
  return cachedProto("lootmat:" + mKey, () => {
    const g = new THREE.Group();
    const mm = getBuildMaterial(mKey);
    if (mKey === "wood") {
      for (let i = 0; i < 4; i++) {
        const geo = planarUV(xf(new THREE.BoxGeometry(0.62, 0.075, 0.13), [0, -0.1 + Math.floor(i / 2) * 0.085, (i % 2 ? 0.07 : -0.07)], [0, (i - 1.5) * 0.06, 0]), 0.8, 0.5);
        g.add(new THREE.Mesh(geo, mm));
      }
      const R = new PartBuilder(null, true);
      for (const x of [-0.18, 0.18]) R.add(tor(0.135, 0.016, 4, 12), 0xc8a062, { p: [x, -0.06, 0], r: [0, Math.PI / 2, 0], s: [1, 0.85, 1.1] });
      g.add(kitMesh(R, false));
    } else if (mKey === "brick") {
      for (const [x, y, z] of [[-0.12, -0.06, 0], [0.12, -0.06, 0], [0, 0.07, 0]]) g.add(new THREE.Mesh(planarUV(xf(new THREE.BoxGeometry(0.23, 0.12, 0.16), [x, y, z]), 0.5, 0.45), mm));
    } else {
      const R = new PartBuilder(null, true);
      for (const [x, y] of [[-0.11, -0.06], [0.11, -0.06], [0, 0.06]]) R.add(sbox(0.2, 0.1, 0.36, 0.3, 8, 6), 0x9fb0c4, { p: [x, y, 0] });
      R.add(sbox(0.06, 0.02, 0.1, 0.5, 4, 4), 0x38bdf8, { p: [0, 0.115, 0], unlit: 1 });
      g.add(kitMesh(R, true));
    }
    return g;
  });
}
function lootAmmoBox(hex) {
  return cachedProto("ammo:" + hex, () => {
    const R = new PartBuilder(null, true);
    R.add(sbox(0.38, 0.22, 0.26, 0.3, 10, 8), 0x4d6b2a, {});
    R.add(sbox(0.4, 0.07, 0.28, 0.4, 10, 4), hex, { p: [0, 0.02, 0] });
    R.add(sbox(0.12, 0.03, 0.06, 0.5, 6, 4), 0x2a2a2a, { p: [0, 0.125, 0] });
    for (let i = 0; i < 3; i++) R.add(cap(0.025, 0.06, 2, 6), 0xe5b84a, { p: [-0.09 + i * 0.09, 0.16, 0.06], r: [0.3, 0, 0] });
    return kitMesh(R, true);
  });
}
export function makeLootMesh(item = {}) {
  const g = new THREE.Group();
  const id = item.id || item.weaponId || item.healId || item.mat || item.ammo || "";
  const type = item.type || item.kind || (WEAPONS[id] ? "weapon" : HEALS[id] ? "heal" : MATS[id] ? "mat" : "ammo");
  let glowHex = 0x9ca3af;
  if (typeof item.rarity === "number" && RARITIES[item.rarity]) glowHex = RARITIES[item.rarity].glow;
  else if (type === "heal" && HEALS[id]) { const r = RARITIES[HEALS[id].rarity]; glowHex = r ? r.glow : 0x38bdf8; }
  else if (type === "mat" && MATS[id]) glowHex = MATS[id].hex;
  else if (type === "ammo") glowHex = 0xfacc15;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.24, 3.2, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: glowHex, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.y = 1.6;
  g.add(beam);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.5, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: glowHex, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  ring.position.y = 0.04;
  g.add(ring);
  const spinGroup = new THREE.Group();
  spinGroup.position.y = 0.62;
  g.add(spinGroup);
  if (type === "weapon" && WEAPONS[id]) {
    const wm = makeHeldWeaponMesh(id, 1.35);
    wm.position.set(0, 0, 0.22); wm.rotation.set(0.15, 0, 0.22);
    spinGroup.add(wm);
  } else if (type === "heal" && HEALS[id]) {
    const hm = makeHealProp(id); hm.scale.setScalar(1.35); spinGroup.add(hm);
  } else if (type === "mat") {
    spinGroup.add(lootMatBundle(MATS[id] ? id : "wood"));
  } else {
    const A = AMMO_COL[item.ammo || id] || glowHex;
    spinGroup.add(lootAmmoBox(A));
  }
  g.userData = { spinGroup, beam, ring, item, glowHex };
  return g;
}
const AMMO_COL = { light: 0xfacc15, medium: 0xfb923c, heavy: 0xef4444, shells: 0xf43f5e, rockets: 0xa855f7 };
