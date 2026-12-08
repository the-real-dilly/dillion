// DILLY NITE — Stylized 3D models: characters, gliders, pickaxes, Brine Blimp, chests, Golden Jars, builds, loot & gun OBJ loader.
import * as THREE from "three";
import { OBJLoader } from "../vendor/jsm/loaders/OBJLoader.js";
import { MTLLoader } from "../vendor/jsm/loaders/MTLLoader.js";
import { WEAPONS, HEALS, SKINS, PICKAXES, GLIDERS, RARITIES, MATS, GRID, GRID_H } from "./data.js";
import { clamp, lerp } from "./util.js";

export const ASSETS = {
  guns: {},
  ready: false,
  _promise: null
};

// Shared procedural textures for wood / brick / metal build pieces
const BUILD_TEX = {};
function makeBuildTexture(matType) {
  if (BUILD_TEX[matType]) return BUILD_TEX[matType];
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  if (matType === "wood") {
    ctx.fillStyle = "#c88a4b";
    ctx.fillRect(0, 0, 256, 256);
    const planks = 6;
    const ph = 256 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const shade = (i % 2 === 0 ? 8 : -10) + ((i * 19) % 13 - 6);
      ctx.fillStyle = `rgb(${200 + shade}, ${138 + Math.round(shade * 0.7)}, ${75 + Math.round(shade * 0.5)})`;
      ctx.fillRect(0, y + 2, 256, ph - 4);
      // Wood grain streaks
      ctx.fillStyle = "rgba(85, 45, 16, 0.16)";
      for (let g = 0; g < 6; g++) {
        ctx.fillRect(0, y + 6 + g * 6, 256, 2);
      }
      // Plank seam
      ctx.fillStyle = "rgba(55, 28, 10, 0.7)";
      ctx.fillRect(0, y, 256, 3);
      // Nail heads
      ctx.fillStyle = "#3f2e21";
      ctx.fillRect(14, y + ph * 0.45, 5, 5);
      ctx.fillRect(236, y + ph * 0.45, 5, 5);
    }
  } else if (matType === "brick") {
    ctx.fillStyle = "#d6c8b8"; // mortar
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
        const v = ((r * 31 + col * 17) & 15) - 7;
        ctx.fillStyle = `rgb(${180 + v * 2}, ${84 + v}, ${60 + v})`;
        ctx.fillRect(bx + 3, by + 3, cw - 6, rh - 6);
        ctx.fillStyle = "rgba(255,220,200,0.14)";
        ctx.fillRect(bx + 3, by + 3, cw - 6, 4);
      }
    }
  } else {
    // Metal riveted steel sheet
    ctx.fillStyle = "#6b7b8e";
    ctx.fillRect(0, 0, 256, 256);
    // Horizontal ribs
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(0, y, 256, 5);
      ctx.fillStyle = "rgba(15,23,42,0.28)";
      ctx.fillRect(0, y + 14, 256, 4);
    }
    // Panel border
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 248);
    // Rivets
    ctx.fillStyle = "#cbd5e1";
    for (let i = 20; i <= 236; i += 36) {
      for (const p of [[i, 16], [i, 240], [16, i], [240, i]]) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  BUILD_TEX[matType] = tex;
  return tex;
}

const MAT_CACHE = {};
function getBuildMaterial(matType) {
  const key = MATS[matType] ? matType : "wood";
  if (MAT_CACHE[key]) return MAT_CACHE[key];
  const def = MATS[key];
  const map = makeBuildTexture(key);
  const mat = new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : def.hex,
    map: map || null,
    roughness: key === "metal" ? 0.35 : key === "brick" ? 0.85 : 0.78,
    metalness: key === "metal" ? 0.65 : 0.06
  });
  MAT_CACHE[key] = mat;
  return mat;
}

function getBuildTrimMaterial(matType) {
  const key = "trim_" + (MATS[matType] ? matType : "wood");
  if (MAT_CACHE[key]) return MAT_CACHE[key];
  const color = matType === "metal" ? 0x334155 : matType === "brick" ? 0x7c3424 : 0x8b5a2b;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: matType === "metal" ? 0.4 : 0.82,
    metalness: matType === "metal" ? 0.6 : 0.05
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

    const priMat = new THREE.MeshStandardMaterial({ color: s.primary, roughness: 0.62, metalness: 0.12 });
    const secMat = new THREE.MeshStandardMaterial({ color: s.secondary, roughness: 0.48, metalness: 0.25 });
    const skinMat = new THREE.MeshStandardMaterial({ color: s.skin, roughness: 0.68, metalness: 0.04 });
    const hairMat = new THREE.MeshStandardMaterial({ color: s.hair, roughness: 0.72 });
    const blingMat = new THREE.MeshStandardMaterial({ color: s.bling, roughness: 0.46, metalness: 0.28 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.15 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.65 });
    const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyePupil = new THREE.MeshBasicMaterial({ color: 0x0f172a });

    // --- Torso (heroic V-tapered stylized proportions) ---
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.25), priMat);
    chest.position.set(0, 0.26, 0);
    this.torsoVisual.add(chest);

    // Tactical vest + chest trim
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.34, 0.285), secMat);
    vest.position.set(0, 0.3, 0);
    this.torsoVisual.add(vest);

    // Belt + buckle
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.28), bootMat);
    belt.position.set(0, 0.04, 0);
    this.torsoVisual.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.04), secMat);
    buckle.position.set(0, 0.04, -0.145);
    this.torsoVisual.add(buckle);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.11, 8), skinMat);
    neck.position.set(0, 0.54, 0);
    this.torsoVisual.add(neck);

    // --- Back-Bling (+Z back) ---
    if (s.id === "black_knight") {
      // Brine Knight shield back-bling
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.06), bootMat);
      shield.position.set(0, 0.28, 0.18);
      this.torsoVisual.add(shield);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.072), blingMat);
      crest.position.set(0, 0.28, 0.185);
      this.torsoVisual.add(crest);
    } else if (s.id === "omega") {
      // Glowing cyber core pack
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.14), bootMat);
      pack.position.set(0, 0.29, 0.19);
      this.torsoVisual.add(pack);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.085, 0),
        new THREE.MeshStandardMaterial({ color: s.secondary, emissive: s.secondary, emissiveIntensity: 0.9, roughness: 0.2 })
      );
      core.position.set(0, 0.3, 0.27);
      this.torsoVisual.add(core);
    } else {
      // Rucksack / back-bling
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.16), blingMat);
      pack.position.set(0, 0.28, 0.2);
      this.torsoVisual.add(pack);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.175), secMat);
      flap.position.set(0, 0.42, 0.2);
      this.torsoVisual.add(flap);
      const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.32, 8).rotateZ(Math.PI / 2), priMat);
      bedroll.position.set(0, 0.08, 0.22);
      this.torsoVisual.add(bedroll);
    }

    // --- Head (-Z face) ---
    const headBase = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.29, 0.27), skinMat);
    headBase.position.set(0, 0.16, 0);
    this.headVisual.add(headBase);

    // Expressive eyes on -Z face (covered by full helmets/visors)
    if (s.helmet !== "knight" && s.helmet !== "visor" && s.helmet !== "kitsune") {
      for (const sx of [-0.06, 0.06]) {
        const ew = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.042, 0.015), eyeWhite);
        ew.position.set(sx, 0.18, -0.136);
        this.headVisual.add(ew);
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.028, 0.018), eyePupil);
        ep.position.set(sx, 0.18, -0.14);
        this.headVisual.add(ep);
      }
    }

    // Skin-specific Helmet / Hair / Mask details
    if (s.helmet === "beret") {
      // Pickle Trooper: tilted beret + cool shades
      const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.085, 12), secMat);
      beret.position.set(0.03, 0.32, 0.01);
      beret.rotation.z = -0.22;
      this.headVisual.add(beret);
      const shades = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.04), bootMat);
      shades.position.set(0, 0.19, -0.14);
      this.headVisual.add(shades);
    } else if (s.helmet === "mask") {
      // Sky Courier: bright balaclava + aviator goggles + headset
      const bala = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.305, 0.285), secMat);
      bala.position.set(0, 0.16, 0);
      this.headVisual.add(bala);
      const gogFrame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.085, 0.06), bootMat);
      gogFrame.position.set(0, 0.2, -0.14);
      this.headVisual.add(gogFrame);
      const lensMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.7, roughness: 0.15 });
      for (const sx of [-0.06, 0.06]) {
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10).rotateX(Math.PI / 2), lensMat);
        lens.position.set(sx, 0.2, -0.165);
        this.headVisual.add(lens);
      }
      for (const sx of [-0.16, 0.16]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 10).rotateZ(Math.PI / 2), bootMat);
        cup.position.set(sx, 0.17, 0);
        this.headVisual.add(cup);
      }
    } else if (s.helmet === "kitsune") {
      // Neon Runner: white fox mask with pointed ears and a hood, glowing slit eyes in the skin's accent colour
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.31, 0.28), priMat);
      hood.position.set(0, 0.17, 0.02);
      this.headVisual.add(hood);
      const maskWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
      const mask = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.27, 0.07), maskWhite);
      mask.position.set(0, 0.16, -0.13);
      this.headVisual.add(mask);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.14, 4).rotateX(-Math.PI / 2), maskWhite);
      snout.position.set(0, 0.11, -0.19);
      this.headVisual.add(snout);
      const glowEye = new THREE.MeshBasicMaterial({ color: s.secondary });
      for (const sx of [-0.065, 0.065]) {
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.02), glowEye);
        slit.position.set(sx, 0.19, -0.168);
        slit.rotation.z = sx > 0 ? 0.22 : -0.22;
        this.headVisual.add(slit);
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 4), maskWhite);
        ear.position.set(sx * 1.4, 0.38, -0.06);
        ear.rotation.z = sx > 0 ? -0.18 : 0.18;
        this.headVisual.add(ear);
      }
    } else if (s.helmet === "knight") {
      // Brine Knight: great helm with a glowing green visor slit
      const helm = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.33, 0.31), priMat);
      helm.position.set(0, 0.17, 0);
      this.headVisual.add(helm);
      const visorGlow = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.036, 0.03), visorGlow);
      slit.position.set(0, 0.19, -0.155);
      this.headVisual.add(slit);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.34), secMat);
      crest.position.set(0, 0.35, 0);
      this.headVisual.add(crest);
    } else if (s.helmet === "visor") {
      // Voltline: sleek cyber helmet with a glowing neon visor in the skin's bling colour
      const helm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.3), priMat);
      helm.position.set(0, 0.17, 0);
      this.headVisual.add(helm);
      const neon = new THREE.MeshBasicMaterial({ color: s.bling });
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.04), neon);
      visor.position.set(0, 0.19, -0.145);
      this.headVisual.add(visor);
      for (const sx of [-0.14, 0.14]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.12), secMat);
        fin.position.set(sx, 0.28, -0.02);
        fin.rotation.z = sx > 0 ? -0.25 : 0.25;
        this.headVisual.add(fin);
      }
    } else {
      // Dilly Classic: messy hair + tactical headband
      const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.11, 0.295), hairMat);
      hairTop.position.set(0, 0.32, 0.01);
      this.headVisual.add(hairTop);
      const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.18, 0.08), hairMat);
      hairBack.position.set(0, 0.21, 0.12);
      this.headVisual.add(hairBack);
      const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.08), hairMat);
      fringe.position.set(0.02, 0.31, -0.13);
      fringe.rotation.z = -0.12;
      this.headVisual.add(fringe);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.042, 0.285), secMat);
      band.position.set(0, 0.265, 0);
      this.headVisual.add(band);
    }

    // --- Arms (left & right with shoulder pads, sleeves & gloves) ---
    for (const [grp, sx] of [[this.leftArmVisual, -1], [this.rightArmVisual, 1]]) {
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.18), secMat);
      pauldron.position.set(sx * 0.01, -0.02, 0);
      grp.add(pauldron);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.26, 0.13), priMat);
      upper.position.set(0, -0.17, 0);
      grp.add(upper);
      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.24, 0.115), skinMat);
      fore.position.set(0, -0.39, 0);
      grp.add(fore);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), gloveMat);
      hand.position.set(0, -0.53, 0);
      grp.add(hand);
    }

    // --- Legs (trousers, knee pads & chunky combat boots) ---
    const pantsMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(s.primary).multiplyScalar(0.75),
      roughness: 0.78
    });
    for (const grp of [this.leftLegVisual, this.rightLegVisual]) {
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.42, 0.185), pantsMat);
      thigh.position.set(0, -0.22, 0);
      grp.add(thigh);
      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), secMat);
      knee.position.set(0, -0.42, -0.09);
      grp.add(knee);
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.34, 0.165), pantsMat);
      shin.position.set(0, -0.57, 0);
      grp.add(shin);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.18, 0.25), bootMat);
      boot.position.set(0, -0.79, -0.035);
      grp.add(boot);
    }

    this.root.traverse((o) => {
      if (o.isMesh) {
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

    // Crouch hip compression + run stride
    const baseHipY = 0.88 - this._crouch * 0.28;
    const moving = spd > 0.25 && onGround;
    if (moving) {
      this._runPhase += step * clamp(spd * 1.45, 4, 15);
    }

    const runAmp = moving ? clamp(spd / 7.5, 0.2, 1.0) : 0;
    const stride = Math.sin(this._runPhase) * 0.78 * runAmp;
    const bob = moving ? Math.abs(Math.cos(this._runPhase)) * 0.065 * runAmp : Math.sin(t * 2.5) * 0.015;

    this.bodyPivot.position.set(0, baseHipY + bob, 0);
    this.bodyPivot.rotation.set(this._crouch * 0.22 + (moving ? 0.08 * runAmp : 0), 0, 0);

    // Legs animation
    if (!onGround) {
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
    this.headGroup.rotation.x = pitch * 0.65;

    // Pickaxe swing animation detection
    let swingPhase = 0;
    if (p.swingT > 0) {
      swingPhase = clamp(1 - p.swingT / 0.38, 0, 1);
    } else if (p.harvestT > 0) {
      swingPhase = clamp(1 - p.harvestT / 0.38, 0, 1);
    } else if (p.lastSwingT != null && t - p.lastSwingT >= 0 && t - p.lastSwingT < 0.38) {
      swingPhase = (t - p.lastSwingT) / 0.38;
    }

    if (heldKind === "weapon") {
      // Weapon ready / ADS aim
      const aimX = Math.PI * 0.48 + pitch * 0.82;
      const recoil = clamp((p.recoil || 0) * 2.2, 0, 0.45);
      this.torsoGroup.rotation.y = lerp(0.14, 0.28, this._ads);
      this.rightArm.rotation.set(aimX + recoil, -0.12 - this._ads * 0.08, 0.06);
      // Left arm reaches across toward foregrip
      this.leftArm.rotation.set(aimX - 0.08 + recoil * 0.6, 0.48 + this._ads * 0.14, -0.18);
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
      // Pickaxe: swing chop arc or run swing
      if (swingPhase > 0) {
        const arc = Math.sin(swingPhase * Math.PI);
        this.torsoGroup.rotation.y = lerp(-0.35, 0.52, swingPhase);
        this.rightArm.rotation.set(2.35 - swingPhase * 2.6, -0.35 * arc, 0.45 - swingPhase * 0.85);
        this.leftArm.rotation.set(0.55 - arc * 0.7, 0.25, -0.25);
      } else {
        this.rightArm.rotation.set(0.42 - stride * 0.65, -0.1, 0.14);
        this.leftArm.rotation.set(stride * 0.75, 0, -0.1);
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
// Brine Blimp (local -Z = front nose, +Y = up; matches yaw convention (-sin, -cos))
// A pickle-shaped airship with a gondola, tail fins, side propellers and DILLY NITE livery.
// (Exported under the contract name makeBattleBusMesh.)
function makeLiveryTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const x = c.getContext("2d");
  x.clearRect(0, 0, 512, 128);
  x.font = "900 76px Impact, 'Arial Black', sans-serif";
  x.textAlign = "center"; x.textBaseline = "middle";
  x.lineWidth = 10; x.strokeStyle = "#14532d";
  x.strokeText("DILLY NITE", 256, 66);
  x.fillStyle = "#fde047";
  x.fillText("DILLY NITE", 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export function makeBattleBusMesh() {
  const g = new THREE.Group();
  g.rotation.order = "YXZ";

  const pickleMat = new THREE.MeshStandardMaterial({ color: 0x4d9a2a, roughness: 0.6, metalness: 0.05 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x2f6f1c, roughness: 0.65 });
  const wartMat = new THREE.MeshStandardMaterial({ color: 0x6fb83a, roughness: 0.7 });
  const gondolaMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.2 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.5 });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.4 });
  const finMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.55 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5 });

  // Envelope: elongated ellipsoid, 17m long (Z), 5.6m wide
  const env = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), pickleMat);
  env.scale.set(2.8, 2.8, 8.5);
  env.position.set(0, 3.2, 0);
  g.add(env);

  // Dark-green rings around the envelope, like pickle ridges
  for (let i = -3; i <= 3; i++) {
    const zz = i * 2.0;
    const k = Math.sqrt(Math.max(0.02, 1 - (zz / 8.5) * (zz / 8.5)));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8 * k + 0.02, 0.07, 6, 28), stripeMat);
    ring.position.set(0, 3.2, zz);
    g.add(ring);
  }

  // Warty bumps
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 34; i++) {
    const a = rnd() * Math.PI * 2;
    const zz = (rnd() * 2 - 1) * 7.0;
    const k = Math.sqrt(Math.max(0.02, 1 - (zz / 8.5) * (zz / 8.5)));
    const wart = new THREE.Mesh(new THREE.SphereGeometry(0.2 + rnd() * 0.12, 6, 5), wartMat);
    wart.position.set(Math.cos(a) * 2.8 * k, 3.2 + Math.sin(a) * 2.8 * k, zz);
    g.add(wart);
  }

  // Livery on both sides
  const tex = makeLiveryTexture();
  if (tex) {
    const liveryMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), liveryMat);
      plane.position.set(sx * 2.86, 3.5, -0.2);
      plane.rotation.y = sx * Math.PI / 2;
      g.add(plane);
    }
  }

  // Gondola
  const gondola = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.3, 5.2), gondolaMat);
  gondola.position.set(0, -0.35, -0.4);
  g.add(gondola);
  const gNose = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 0.9), windowMat);
  gNose.position.set(0, -0.2, -3.2);
  g.add(gNose);
  for (const sx of [-1.02, 1.02]) {
    for (let i = 0; i < 4; i++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.8), windowMat);
      win.position.set(sx, -0.1, -1.9 + i * 1.15);
      g.add(win);
    }
  }
  const skid = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 5.6), darkMetal);
  skid.position.set(0, -1.08, -0.4);
  g.add(skid);

  // Gondola struts up to the envelope
  for (const [cx, cz] of [[-0.8, -2.4], [0.8, -2.4], [-0.8, 1.6], [0.8, 1.6]]) {
    const a = new THREE.Vector3(cx, 0.3, cz);
    const b = new THREE.Vector3(cx * 1.9, 1.6, cz);
    const dir = b.clone().sub(a);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, dir.length(), 6), cableMat);
    strut.position.copy(a).addScaledVector(dir, 0.5);
    strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(strut);
  }

  // Cross-shaped tail fins (+Z)
  for (const rot of [0, Math.PI / 2]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.2, 2.8), finMat);
    fin.position.set(0, 3.2, 7.4);
    fin.rotation.z = rot;
    g.add(fin);
  }

  // Side propellers on pylons
  const propellers = [];
  for (const sx of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.4), darkMetal);
    pylon.position.set(sx * 1.45, -0.25, 1.0);
    g.add(pylon);
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.9, 10).rotateX(Math.PI / 2), darkMetal);
    pod.position.set(sx * 1.9, -0.25, 1.0);
    g.add(pod);
    const prop = new THREE.Group();
    prop.position.set(sx * 1.9, -0.25, 0.5);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.05), gondolaMat);
      blade.rotation.z = (i / 3) * Math.PI * 2;
      blade.position.set(0, 0, 0);
      const holder = new THREE.Group();
      holder.rotation.z = (i / 3) * Math.PI * 2;
      blade.rotation.z = 0;
      blade.position.y = 0.75;
      holder.add(blade);
      prop.add(holder);
    }
    g.add(prop);
    propellers.push(prop);
  }

  // Warm glow at the stern
  const thrusterFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 1.8, 8).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.55 })
  );
  thrusterFlame.position.set(0, 3.2, 10.6);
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
    if (bus.active === false || bus.visible === false) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    const bob = Math.sin(t * 1.9) * 0.45;
    mesh.position.set(bus.x || 0, (bus.y || 180) + bob, bus.z || 0);

    // Local nose is -Z, matching yaw convention (-sin(yaw), -cos(yaw))
    const fx = bus.vx != null ? bus.vx : bus.dx;
    const fz = bus.vz != null ? bus.vz : bus.dz;
    if (fx != null && fz != null && Math.hypot(fx, fz) > 0.01) {
      mesh.rotation.y = Math.atan2(-fx, -fz);
    } else if (typeof bus.yaw === "number") {
      mesh.rotation.y = bus.yaw;
    }
    mesh.rotation.z = Math.sin(t * 1.3) * 0.04;
    mesh.rotation.x = Math.sin(t * 0.9) * 0.025;
  }

  if (ud.propellers) {
    for (const p of ud.propellers) p.rotation.z += step * 24;
  }
  if (ud.thrusterFlame) {
    const pulse = 0.85 + Math.sin(t * 28) * 0.22;
    ud.thrusterFlame.scale.set(0.9 + Math.sin(t * 20) * 0.1, 0.9 + Math.cos(t * 23) * 0.1, pulse);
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
// Player-Built Fortifications: Wall (solid or door-edited), Floor, Ramp, Cone
export function makeBuildMesh(piece = "wall", matType = "wood", editDoor = false) {
  const g = new THREE.Group();
  const mainMat = getBuildMaterial(matType);
  const trimMat = getBuildTrimMaterial(matType);
  const W = GRID;
  const H = GRID_H;
  const T = 0.22;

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
    if (editDoor) {
      // Clear central doorway opening: 1.3m wide x 2.45m tall
      const doorW = 1.32;
      const doorH = 2.45;
      const sideW = (W - doorW) * 0.5;
      const topH = H - doorH;

      // Left & right solid wall sections
      addBox(sideW, H, T, mainMat, -(doorW * 0.5 + sideW * 0.5), H * 0.5, 0);
      addBox(sideW, H, T, mainMat, +(doorW * 0.5 + sideW * 0.5), H * 0.5, 0);
      // Top header lintel over doorway
      addBox(doorW, topH, T, mainMat, 0, doorH + topH * 0.5, 0);

      // Doorway frame posts & lintel trim
      addBox(0.14, doorH, T + 0.08, trimMat, -doorW * 0.5, doorH * 0.5, 0);
      addBox(0.14, doorH, T + 0.08, trimMat, +doorW * 0.5, doorH * 0.5, 0);
      addBox(doorW + 0.14, 0.14, T + 0.08, trimMat, 0, doorH, 0);
    } else {
      // Solid full wall panel
      addBox(W, H, T, mainMat, 0, H * 0.5, 0);
      // Stylized cross-brace for wood, horizontal cap trim for brick/metal
      if (matType === "wood") {
        const diagLen = Math.hypot(W - 0.4, H - 0.4);
        const ang = Math.atan2(H - 0.4, W - 0.4);
        addBox(diagLen, 0.14, T + 0.06, trimMat, 0, H * 0.5, 0, 0, 0, ang);
      } else {
        addBox(W, 0.16, T + 0.06, trimMat, 0, H * 0.5, 0);
      }
    }
    // Outer frame posts & top/bottom rails
    addBox(0.16, H, T + 0.06, trimMat, -W * 0.5 + 0.08, H * 0.5, 0);
    addBox(0.16, H, T + 0.06, trimMat, +W * 0.5 - 0.08, H * 0.5, 0);
    addBox(W, 0.14, T + 0.06, trimMat, 0, 0.07, 0);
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
  g.userData.editDoor = !!editDoor;
  return g;
}

export function makeBuildGhost(piece = "wall") {
  const g = new THREE.Group();
  const W = GRID;
  const H = GRID_H;
  const T = 0.22;

  const fillMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.9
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
  g.add(mesh);

  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
  wire.position.copy(mesh.position);
  wire.rotation.copy(mesh.rotation);
  g.add(wire);

  const setValid = (ok) => {
    fillMat.color.setHex(ok ? 0x38bdf8 : 0xef4444);
    edgeMat.color.setHex(ok ? 0xbae6fd : 0xfca5a5);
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
