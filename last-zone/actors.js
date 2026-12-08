// DILLION: LAST ZONE - characters (Quaternius mannequin, CC0), guns (Quaternius gun pack, CC0), plane, parachutes, loot.
import * as THREE from "three";
import { GLTFLoader } from "../vendor/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "../vendor/jsm/loaders/OBJLoader.js";
import { MTLLoader } from "../vendor/jsm/loaders/MTLLoader.js";
import { clone as skClone } from "../vendor/jsm/utils/SkeletonUtils.js";
import { mergeBufferGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";
import { WEAPONS, RARITY, AMMO, ITEMS, VEHICLES, OPERATOR_SKINS, WEAPON_CAMOS } from "./data.js";
import { R, TX, colorize } from "./render.js";
import { clamp, lerp, wrapA } from "./util.js";

export const A = { gltf: null, clips: {}, guns: {}, ready: false };

export async function loadAssets(onProgress) {
  const gl = new GLTFLoader();
  const prog = { glb: 0, guns: 0 };
  const report = () => onProgress && onProgress(prog.glb * 0.75 + prog.guns * 0.25);
  const gltf = await gl.loadAsync("assets/characters/mannequin.glb", (e) => { if (e.total) { prog.glb = e.loaded / e.total; report(); } });
  A.gltf = gltf; for (const c of gltf.animations) A.clips[c.name] = c;
  prog.glb = 1; report();
  const ids = Object.keys(WEAPONS); let n = 0;
  await Promise.all(ids.map(async (wid) => {
    const W = WEAPONS[wid];
    const mtl = await new MTLLoader().setPath("assets/guns/").loadAsync(W.model + ".mtl"); mtl.preload();
    const obj = await new OBJLoader().setMaterials(mtl).setPath("assets/guns/").loadAsync(W.model + ".obj");
    obj.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      const conv = ms.map((m) => { const nm = (m.name || "").toLowerCase(); const c = m.color ? m.color.clone() : new THREE.Color(0x333333); c.multiplyScalar(nm.includes("wood") ? 2.2 : 1.7); return new THREE.MeshStandardMaterial({ color: c, roughness: nm.includes("wood") ? 0.7 : 0.38, metalness: nm.includes("metal") || nm.includes("black") ? 0.55 : 0.2, name: m.name }); });
      o.material = Array.isArray(o.material) ? conv : conv[0]; o.castShadow = true;
    });
    const box = new THREE.Box3().setFromObject(obj);
    A.guns[wid] = { obj, box, len: box.max.x - box.min.x };
    prog.guns = ++n / ids.length; report();
  }));
  A.ready = true;
}
export function getOperatorStyle(skinId) {
  const sk = OPERATOR_SKINS && OPERATOR_SKINS[skinId];
  return sk && sk.style ? { ...STYLES.dilly, ...sk.style } : STYLES.dilly;
}
function isOpticMat(m) {
  if (!m) return true;
  if (m.transparent === true || (m.opacity != null && m.opacity < 1)) return true;
  const nm = (m.name || "").toLowerCase();
  if (nm.includes("glass") || nm.includes("lens") || nm.includes("optic") || nm.includes("scope")) return true;
  if (m.color && m.color.b > m.color.r * 1.8 && m.color.b > m.color.g * 1.3 && m.color.r < 0.05) return true;
  return false;
}
export function applyWeaponCamo(gun, camoId) {
  if (!gun) return gun;
  const camo = camoId && camoId !== "standard" && WEAPON_CAMOS ? WEAPON_CAMOS[camoId] : null;
  const cloned = new Map();
  gun.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (!o.userData._origMat) o.userData._origMat = o.material;
    if (!camo) {
      o.material = o.userData._origMat;
      return;
    }
    const base = o.userData._origMat;
    const arr = Array.isArray(base);
    const ms = arr ? base : [base];
    const next = ms.map((m) => {
      if (isOpticMat(m)) return m;
      if (cloned.has(m)) return cloned.get(m);
      const cm = m.clone();
      const nm = (cm.name || "").toLowerCase();
      if (camo.tint != null) {
        const tc = new THREE.Color(camo.tint);
        const lum = nm.includes("black2") || nm.includes("maindark") ? 0.38
          : (nm.includes("black") || (nm.includes("main") && !nm.includes("light"))) ? 0.65
          : nm.includes("light") ? 0.96
          : 0.78;
        cm.color.copy(tc).multiplyScalar(lum);
      }
      if (camo.metalness != null) cm.metalness = camo.metalness;
      if (camo.roughness != null) cm.roughness = camo.roughness;
      if (camo.emissive != null) {
        cm.emissive = new THREE.Color(camo.emissive);
        cm.emissiveIntensity = camo.emissiveIntensity != null ? camo.emissiveIntensity : 0.45;
      }
      cloned.set(m, cm);
      return cm;
    });
    o.material = arr ? next : next[0];
  });
  return gun;
}
// gun holder: +Z forward, grip at origin
export function makeGun(wid, scale = 1, camoId = "standard") {
  const G = A.guns[wid], W = WEAPONS[wid];
  const holder = new THREE.Group(), inner = G.obj.clone();
  inner.rotation.y = Math.PI / 2; // the pack's barrels point down -X
  const s = W.scale * scale; inner.scale.setScalar(s);
  // grip ~22% in from the back for handguns, ~32% for long guns
  const gripX = G.box.max.x - G.len * (W.cls === "Sidearm" || W.cls === "Revolver" ? 0.22 : W.cls === "Assault rifle" && W.model.startsWith("Bullpup") ? 0.45 : 0.32);
  inner.position.set(0, -0.05 * scale, gripX * s);
  holder.add(inner);
  holder.userData.muzzle = (gripX - G.box.min.x) * s; holder.userData.wid = wid;
  if (camoId && camoId !== "standard") applyWeaponCamo(holder, camoId);
  return holder;
}

// ---------------------------------------------------------------------------------------------
// character styles (Dilly + rival contractors)
export const STYLES = {
  dilly: { top: 0x9a8866, legs: 0x46494b, boots: 0x3a3026, skin: 0x9a7055, glove: 0x34312c, helmet: 0x7c7a5c, vest: 0x7d6e4f, pack: 0x5f5643, joint: 0x3a3833, headset: true, hat: "helmet", face: "bare", packType: "hydro", patch: 0xff7a45, belt: 0x4a4436, knee: 0x2a2a26 },
  rivals: [
    { top: 0x55603e, legs: 0x4a5236, boots: 0x22201c, skin: 0x8f6a52, glove: 0x2a2a26, helmet: 0x4d5636, vest: 0x5f6a45, pack: 0x3e4430 },
    { top: 0x2c2f33, legs: 0x26282b, boots: 0x161616, skin: 0xa77d61, glove: 0x1b1b1b, helmet: 0x1f2124, vest: 0x34383c, pack: 0x2b2d30 },
    { top: 0x8a7a5a, legs: 0x7a6c50, boots: 0x3a2f24, skin: 0x6f4f3d, glove: 0x3a3226, helmet: 0x9a8a66, vest: 0x8f7e5a, pack: 0x6e6046 },
    { top: 0x4a5560, legs: 0x3b444c, boots: 0x1d1f22, skin: 0xc29a7c, glove: 0x23272b, helmet: 0x3c4650, vest: 0x56626e, pack: 0x404a54 },
    { top: 0x6b4a3a, legs: 0x4f4a42, boots: 0x231d18, skin: 0x9a7058, glove: 0x2c2620, helmet: 0x5a4f40, vest: 0x6a5a44, pack: 0x4c4234 },
    { top: 0x5e6b6b, legs: 0x4f5650, boots: 0x22251f, skin: 0xb0866a, glove: 0x2a2e2a, helmet: 0x56605a, vest: 0x6a756a, pack: 0x4c5450, cap: true }
  ],
  target: { top: 0xd8d4c8, legs: 0xc8c2b4, boots: 0x6a6460, skin: 0xd8d4c8, glove: 0xb8b2a4, helmet: 0xc0503a, vest: 0xc0503a, pack: 0x8a8478, joint: 0x8a8478, hat: "helmet", face: "bare", packType: "none" },
  ally: { top: 0x3b5872, legs: 0x2f3b46, boots: 0x1e2022, skin: 0xb0866a, glove: 0x23272b, helmet: 0x2a455d, vest: 0x385064, pack: 0x2a3b49, joint: 0x2a3038, headset: true, hat: "helmet", face: "goggles", packType: "assault", patch: 0x38bdf8, belt: 0x2b3036, knee: 0x1e2226 }
};

const BONES = ["DEF-head", "DEF-spine001", "DEF-spine002", "DEF-spine003", "DEF-hips", "DEF-handR", "DEF-handL", "DEF-upper_armR", "DEF-forearmR", "DEF-upper_armL", "DEF-forearmL", "DEF-f_middle01R", "DEF-f_middle01L", "DEF-thighR", "DEF-thighL", "DEF-shinR", "DEF-shinL", "DEF-neck"];
const UPPER = new Set(["DEF-spine001", "DEF-spine002", "DEF-spine003", "DEF-neck", "DEF-head"]);
const isUpper = (n) => UPPER.has(n) || /shoulder|upper_arm|forearm|hand|thumb|f_index|f_middle|f_ring|f_pinky/.test(n);
const clipCache = {};
function partClip(name, part) {
  const key = name + ":" + part; if (clipCache[key]) return clipCache[key];
  const c = A.clips[name]; if (!c) return null;
  const tracks = c.tracks.filter((t) => { const bone = t.name.split(".").slice(0, -1).join("."); const up = isUpper(bone); return part === "upper" ? up : !up; });
  return (clipCache[key] = new THREE.AnimationClip(name + "_" + part, c.duration, tracks));
}
const LOWER = ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Crouch_Idle_Loop", "Crouch_Fwd_Loop", "Jump_Loop", "Swim_Idle_Loop", "Swim_Fwd_Loop", "Death01"];
const UPPERS = ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Crouch_Idle_Loop", "Crouch_Fwd_Loop", "Jump_Loop", "Swim_Idle_Loop", "Swim_Fwd_Loop", "Death01", "Pistol_Idle_Loop", "Pistol_Aim_Neutral", "Pistol_Reload", "Pistol_Shoot", "Interact", "Punch_Jab", "Hit_Chest"];
const ONESHOT = new Set(["Death01", "Pistol_Reload", "Pistol_Shoot", "Interact", "Punch_Jab", "Hit_Chest"]);

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4();
function rotBoneWorld(bone, axis, ang) {
  // rotate a bone about a world-space axis, keeping its parent
  bone.parent.getWorldQuaternion(_q2);
  _q.setFromAxisAngle(axis, ang);
  const inv = _q2.clone().invert();
  bone.quaternion.premultiply(inv.multiply(_q).multiply(_q2));
}

// left-hand reach along the gun (metres forward of the grip) per class
export const FORE = { Sidearm: 0, Revolver: 0, SMG: 0.2, "Assault rifle": 0.3, LMG: 0.34, Shotgun: 0.36, DMR: 0.38, Sniper: 0.42 };
const _f = new THREE.Vector3(), _af = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Vector3(), _gf = new THREE.Vector3(), _gu = new THREE.Vector3(), _gr = new THREE.Vector3();
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _dir = new THREE.Vector3(), _pole = new THREE.Vector3();
const _A = new THREE.Vector3(), _E = new THREE.Vector3(), _H = new THREE.Vector3(), _n = new THREE.Vector3(), _pp = new THREE.Vector3(), _tg = new THREE.Vector3(), _cur = new THREE.Vector3(), _want = new THREE.Vector3();
const _B = new THREE.Vector3(), _qd = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _pqi = new THREE.Quaternion();
// rotate `bone` (world-space swing) so the vector bone->childPos points along `dir`
function aimBone(bone, childPos, dir) {
  bone.getWorldPosition(_B); _cur.subVectors(childPos, _B); if (_cur.lengthSq() < 1e-10) return; _cur.normalize();
  _qd.setFromUnitVectors(_cur, dir);
  bone.parent.getWorldQuaternion(_pq); _pqi.copy(_pq).invert();
  bone.quaternion.premultiply(_pqi.multiply(_qd).multiply(_pq));
  bone.updateMatrixWorld(true);
}
// analytic two-bone IK (shoulder-elbow-wrist) with a pole direction, then orient the hand
function solveArm(upper, fore, hand, finger, target, pole, handDir) {
  upper.getWorldPosition(_A); fore.getWorldPosition(_E); hand.getWorldPosition(_H);
  const l1 = _A.distanceTo(_E), l2 = _E.distanceTo(_H);
  _n.subVectors(target, _A); let d = _n.length(); if (d < 1e-4) return; _n.divideScalar(d);
  d = clamp(d, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
  const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _pp.copy(pole).addScaledVector(_n, -pole.dot(_n)); if (_pp.lengthSq() < 1e-8) _pp.set(0, -1, 0); _pp.normalize();
  _want.copy(_n).multiplyScalar(l1 * ca).addScaledVector(_pp, l1 * sa).add(_A); // elbow
  _tg.copy(_want).sub(_A).normalize(); aimBone(upper, _E, _tg);
  fore.getWorldPosition(_E); hand.getWorldPosition(_H);
  _tg.copy(_n).multiplyScalar(d).add(_A).sub(_E).normalize(); aimBone(fore, _H, _tg);
  if (finger && handDir) { finger.getWorldPosition(_tg); aimBone(hand, _tg, handDir); }
}

// ---------------------------------------------------------------------------------------------
// tactical kit (procedural, CC0-free: no external assets). Shared materials per colour + map.
const KIT = {};
function kitTex(kind) {
  if (KIT["t_" + kind]) return KIT["t_" + kind];
  const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
  x.fillStyle = "#c8c8c8"; x.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 600; i++) { const v = 150 + Math.random() * 90; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(Math.random() * 64, Math.random() * 64, 1, 1); }
  if (kind === "molle") { x.fillStyle = "rgba(40,40,40,0.55)"; for (let y = 6; y < 64; y += 12) x.fillRect(0, y, 64, 4); x.fillStyle = "rgba(255,255,255,0.15)"; for (let y = 6; y < 64; y += 12) x.fillRect(0, y, 64, 1); }
  else { x.strokeStyle = "rgba(60,60,60,0.35)"; for (let i = 0; i < 64; i += 4) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.repeat.set(2, 2);
  return (KIT["t_" + kind] = t);
}
function kitMat(color, rough, map) {
  const k = color + "/" + rough + "/" + map; if (KIT[k]) return KIT[k];
  return (KIT[k] = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: map === "metal" ? 0.5 : 0, map: map === "plain" || map === "metal" ? null : kitTex(map), envMapIntensity: 0.6 }));
}
function buildKit(gear, st) {
  const kc = st.vest, pc = st.pack, dark = 0x1c1c1c;
  // head
  if (st.hat === "cap") { gear(new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.72, 1.08), st.helmet, "DEF-head", 0, 1.72, -0.005); gear(new THREE.BoxGeometry(0.15, 0.012, 0.09), st.helmet, "DEF-head", 0, 1.715, 0.135, -0.15); }
  else if (st.hat === "boonie") { gear(new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.8, 1.05), st.helmet, "DEF-head", 0, 1.715, 0); gear(new THREE.CylinderGeometry(0.21, 0.22, 0.012, 16), st.helmet, "DEF-head", 0, 1.72, 0); }
  else {
    gear(new THREE.SphereGeometry(0.152, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1.02, 0.9, 1.1), st.helmet, "DEF-head", 0, 1.69, -0.005, 0, 0, 0, 0.75, "plain");
    gear(new THREE.TorusGeometry(0.152, 0.008, 6, 24, Math.PI * 2).rotateX(Math.PI / 2).scale(1.02, 1, 1.1), st.helmet, "DEF-head", 0, 1.69, -0.005, 0, 0, 0, 0.8, "plain");
    for (const sx of [-1, 1]) gear(new THREE.BoxGeometry(0.012, 0.03, 0.14), dark, "DEF-head", sx * 0.152, 1.705, 0.0, 0, 0, 0, 0.5, "plain"); // rails
    gear(new THREE.BoxGeometry(0.07, 0.045, 0.02), dark, "DEF-head", 0, 1.735, 0.155, -0.3, 0, 0, 0.4, "plain"); // NVG shroud
    gear(new THREE.BoxGeometry(0.07, 0.04, 0.05), 0x5a5a52, "DEF-head", 0, 1.815, -0.08, 0.5, 0, 0, 0.7); // counterweight pouch
  }
  if (st.headset || st.hat === "helmet") for (const sx of [-1, 1]) gear(new THREE.CylinderGeometry(0.048, 0.05, 0.045, 12).rotateZ(Math.PI / 2), 0x2a2a28, "DEF-head", sx * 0.142, 1.635, 0.0, 0, 0, 0, 0.6, "plain");
  if (st.face === "shades") gear(new THREE.BoxGeometry(0.13, 0.03, 0.02), 0x111111, "DEF-head", 0, 1.665, 0.12, 0, 0, 0, 0.15, "plain");
  if (st.face === "goggles") { gear(new THREE.BoxGeometry(0.15, 0.045, 0.03), 0x2a2a2a, "DEF-head", 0, 1.66, 0.115, 0, 0, 0, 0.3, "plain"); gear(new THREE.BoxGeometry(0.13, 0.03, 0.01), 0x6a5a30, "DEF-head", 0, 1.66, 0.132, 0, 0, 0, 0.1, "metal"); }
  // plate carrier: plates, shoulder straps, cummerbund, pouches
  gear(new THREE.BoxGeometry(0.31, 0.33, 0.05), kc, "DEF-spine003", 0, 1.285, 0.125, 0, 0, 0, 0.9, "molle");
  gear(new THREE.BoxGeometry(0.31, 0.35, 0.05), kc, "DEF-spine003", 0, 1.3, -0.145, 0, 0, 0, 0.9, "molle");
  for (const sx of [-1, 1]) { gear(new THREE.BoxGeometry(0.065, 0.025, 0.29), kc, "DEF-spine003", sx * 0.105, 1.462, -0.01); gear(new THREE.BoxGeometry(0.05, 0.17, 0.25), kc, "DEF-spine003", sx * 0.165, 1.2, -0.01, 0, 0, 0, 0.9, "molle"); }
  for (const px of [-0.085, 0, 0.085]) { gear(new THREE.BoxGeometry(0.072, 0.115, 0.05), pc, "DEF-spine003", px, 1.165, 0.17); gear(new THREE.BoxGeometry(0.074, 0.03, 0.054), pc, "DEF-spine003", px, 1.225, 0.172); }
  gear(new THREE.BoxGeometry(0.19, 0.07, 0.03), pc, "DEF-spine003", 0, 1.355, 0.163);
  gear(new THREE.BoxGeometry(0.05, 0.12, 0.06), dark, "DEF-spine003", 0.19, 1.24, -0.06, 0, 0, 0, 0.6, "plain"); // radio
  gear(new THREE.CylinderGeometry(0.005, 0.005, 0.32, 5), dark, "DEF-spine003", 0.2, 1.45, -0.08, 0.15, 0, -0.1, 0.5, "plain"); // antenna
  if (st.patch) gear(new THREE.BoxGeometry(0.012, 0.05, 0.065), st.patch, "DEF-upper_armL", 0.215, 1.405, 0.0, 0, 0, 0, 0.7, "plain");
  // belt, holster, knee pads, boot cuffs
  gear(new THREE.CylinderGeometry(0.158, 0.158, 0.055, 18, 1, true).scale(1, 1, 0.82), st.belt || 0x2b2b28, "DEF-hips", 0, 0.975, -0.02, 0, 0, 0, 0.9, "molle");
  for (const sx of [-1, 1]) gear(new THREE.BoxGeometry(0.06, 0.09, 0.08), pc, "DEF-hips", sx * 0.15, 0.95, -0.07);
  gear(new THREE.BoxGeometry(0.06, 0.16, 0.09), dark, "DEF-thighR", -0.155, 0.8, 0.02, 0, 0, 0, 0.6, "plain");
  for (const sx of [-1, 1]) {
    const leg = sx < 0 ? "R" : "L";
    gear(new THREE.SphereGeometry(0.058, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1.15, 0.6), st.knee || dark, "DEF-shin" + leg, sx * 0.089, 0.535, 0.055, 0, 0, 0, 0.6, "plain");
    gear(new THREE.CylinderGeometry(0.058, 0.062, 0.09, 12), st.boots, "DEF-shin" + leg, sx * 0.089, 0.165, -0.01, 0, 0, 0, 0.7, "plain");
  }
  // pack variants
  if (st.packType === "assault") { gear(new THREE.BoxGeometry(0.28, 0.36, 0.14), pc, "DEF-spine003", 0, 1.25, -0.235); gear(new THREE.BoxGeometry(0.22, 0.12, 0.05), pc, "DEF-spine003", 0, 1.16, -0.32); }
  else if (st.packType === "hydro") gear(new THREE.BoxGeometry(0.2, 0.3, 0.06), pc, "DEF-spine003", 0, 1.28, -0.2);
}
const RIVAL_CAMO = [
  { name: "woodland", top: 0x4b5236, cA: 0x2f3322, cB: 0x6b6040, cC: 0x1d1d18, camo: 1 },
  { name: "desert", top: 0xb09a72, cA: 0x8a7452, cB: 0xcdbb94, cC: 0x6f5c40, camo: 1 },
  { name: "urban", top: 0x6f7378, cA: 0x4a4d52, cB: 0x9a9ea2, cC: 0x2e3034, camo: 2 },
  { name: "multi", top: 0x8a8064, cA: 0x5f6a44, cB: 0xb3a37e, cC: 0x4a3b2c, camo: 1 },
  { name: "black", top: 0x26282b, camo: 0 }, { name: "ranger", top: 0x4a5038, camo: 0 }, { name: "digital-wood", top: 0x55603e, cA: 0x3a4028, cB: 0x7a7350, cC: 0x23251a, camo: 2 }
];
const KIT_COL = [0x8a7656, 0x4c5238, 0x232325, 0x5a5e60, 0xa89272, 0x6b5e44];
const SKINS = [0x8d5a3b, 0xc69076, 0xe0b89a, 0x6b4430, 0xa8735a, 0x4a2f22, 0xd2a07c, 0xb98563];
// a varied rival contractor from a seed
export function rivalStyle(seed) {
  let a = (seed * 2654435761) >>> 0; const r = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (L) => L[Math.floor(r() * L.length)];
  const cam = pick(RIVAL_CAMO), pants = r() < 0.6 ? cam : pick(RIVAL_CAMO), kit = pick(KIT_COL), skin = pick(SKINS);
  const face = r() < 0.3 ? "balaclava" : r() < 0.55 ? "shades" : r() < 0.75 ? "goggles" : "bare";
  const hat = r() < 0.72 ? "helmet" : r() < 0.6 ? "cap" : "boonie";
  return { top: cam.top, camo: cam.camo, camoA: cam.cA, camoB: cam.cB, camoC: cam.cC, legs: pants.top, boots: r() < 0.5 ? 0x2a2620 : 0x6b5a44, skin: face === "balaclava" ? 0x1e1f1d : skin, glove: r() < 0.6 ? 0x1f1f1f : kit,
    helmet: hat === "helmet" ? (r() < 0.5 ? kit : cam.top) : cam.top, vest: kit, pack: r() < 0.5 ? kit : cam.cA || kit, joint: 0x2a2a28, hat, face, packType: pick(["assault", "hydro", "none"]), belt: kit, seed: r() * 10, knee: r() < 0.5 ? 0x222222 : kit };
}

export class Avatar {
  constructor(style, opts = {}) {
    const st = this.style = style;
    const root = this.root = new THREE.Group(); root.rotation.order = "YXZ";
    const model = this.model = skClone(A.gltf.scene);
    model.rotation.y = Math.PI; root.add(model);
    const uni = { cTop: { value: new THREE.Color(st.top) }, cLegs: { value: new THREE.Color(st.legs) }, cBoots: { value: new THREE.Color(st.boots) }, cSkin: { value: new THREE.Color(st.skin) }, cGlove: { value: new THREE.Color(st.glove) }, uFlash: { value: 0 }, uHide: { value: 0 }, uCamo: { value: st.camo || 0 }, cA: { value: new THREE.Color(st.camoA || st.top) }, cB: { value: new THREE.Color(st.camoB || st.top) }, cC: { value: new THREE.Color(st.camoC || st.top) }, uSeed: { value: st.seed || 0 } };
    this.uni = uni;
    model.traverse((o) => {
      if (o.isSkinnedMesh || o.isMesh) {
        o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
        const isJoint = o.material && o.material.name === "M_Joints";
        const m = new THREE.MeshStandardMaterial({ color: isJoint ? (st.joint || 0x2e2d2a) : 0xffffff, roughness: 0.85, metalness: 0, envMapIntensity: 0.55 });
        if (!isJoint) m.onBeforeCompile = (sh) => {
          Object.assign(sh.uniforms, uni);
          sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vBP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvBP = position;");
          sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vBP; uniform vec3 cTop, cLegs, cBoots, cSkin, cGlove, cA, cB, cC; uniform float uFlash, uHide, uCamo, uSeed;
              float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
              float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
                return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
              vec3 camo(vec3 base, vec3 p){
                if (uCamo < 0.5) return base;
                p += uSeed;
                if (uCamo > 1.5) p = floor(p * 34.0) / 34.0; // digital
                float a = n3(p * 6.0) * 0.65 + n3(p * 13.0) * 0.35, b = n3(p * 9.0 + 11.0) * 0.6 + n3(p * 19.0 + 3.0) * 0.4, c = n3(p * 15.0 + 27.0);
                vec3 col = base; col = mix(col, cA, smoothstep(0.52, 0.56, a)); col = mix(col, cB, smoothstep(0.6, 0.64, b)); col = mix(col, cC, smoothstep(0.7, 0.73, c)); return col;
              }`)
            .replace("#include <color_fragment>", `#include <color_fragment>
              float ax = abs(vBP.x); vec3 zc = cTop;
              if (uHide > 0.5 && vBP.y > 1.47 && ax < 0.2) discard;
              zc = camo(cTop, vBP);
              if (vBP.y < 0.99) zc = camo(cLegs, vBP + vec3(3.1));
              if (vBP.y > 0.93 && vBP.y < 1.0 && ax < 0.24) zc = cBoots * 1.4;
              if (vBP.y < 0.15) zc = cBoots;
              if (vBP.y > 1.5 && ax < 0.16) zc = cSkin;
              if (ax > 0.7) zc = cGlove;
              float fab = 0.9 + 0.1 * sin(vBP.y * 260.0) * sin(vBP.x * 240.0 + vBP.z * 240.0) - 0.06 * smoothstep(0.2, 0.0, abs(fract(vBP.y * 9.0) - 0.5)) * step(vBP.y, 1.45) * step(0.15, vBP.y);
              diffuseColor.rgb = zc * fab + vec3(1.0, 0.2, 0.1) * uFlash;`);
        };
        o.material = m;
      }
    });
    this.bones = {}; model.traverse((o) => { if (o.isBone && BONES.includes(o.name)) this.bones[o.name] = o; });
    // gear in bind pose
    model.updateMatrixWorld(true);
    const gear = (geo, color, bone, x, y, z, rx = 0, ry = 0, rz = 0, rough = 0.85, map = "cordura") => {
      const mesh = new THREE.Mesh(geo, kitMat(color, rough, map));
      mesh.castShadow = true;
      const b = this.bones[bone]; b.updateMatrixWorld(true);
      const world = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
      // model-space -> bone local (model itself has rotation PI at the root, so use model-relative matrices)
      const boneM = new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(b.matrixWorld);
      const local = boneM.invert().multiply(world);
      local.decompose(mesh.position, mesh.quaternion, mesh.scale);
      b.add(mesh); if (bone === "DEF-head") this.headGear.push(mesh); return mesh;
    };
    this.headGear = [];
    buildKit(gear, st);
    // animation
    const mixer = this.mixer = new THREE.AnimationMixer(model);
    this.act = { lower: {}, upper: {} };
    for (const n of LOWER) { const c = partClip(n, "lower"); if (c) { const a = mixer.clipAction(c); a.weight = 0; this.act.lower[n] = a; } }
    for (const n of UPPERS) { const c = partClip(n, "upper"); if (c) { const a = mixer.clipAction(c); a.weight = 0; this.act.upper[n] = a; } }
    for (const L of [this.act.lower, this.act.upper]) for (const n in L) if (ONESHOT.has(n)) { L[n].setLoop(THREE.LoopOnce); L[n].clampWhenFinished = true; }
    this.w = { lower: {}, upper: {} }; this.cur = { lower: null, upper: null };
    this.setLayer("lower", "Idle_Loop", 0); this.setLayer("upper", "Idle_Loop", 0);
    // gun + chute
    const scn = this.scn = opts.scene || R.scene;
    this.gun = null; this.gunId = null; this.gunHolder = new THREE.Group(); scn.add(this.gunHolder);
    this.chute = makeChute(); this.chute.visible = false; root.add(this.chute);
    this.legYaw = 0; this.tilt = 0; this.dead = false; this.flash = 0;
    scn.add(root);
  }
  setLayer(layer, name, fade = 0.2, restart = false) {
    if (this.cur[layer] === name && !restart) return;
    const L = this.act[layer], a = L[name]; if (!a) return;
    this.cur[layer] = name; this.fade = this.fade || {}; this.fade[layer] = fade;
    if (restart || !a.isRunning()) { a.reset(); a.play(); }
    if (fade <= 0) for (const n in L) { L[n].weight = n === name ? 1 : 0; if (n !== name) L[n].stop(); }
  }
  blend(dt) {
    for (const layer of ["lower", "upper"]) {
      const L = this.act[layer], cur = this.cur[layer], f = this.fade[layer] || 0.2, k = f <= 0 ? 1 : Math.min(1, dt / f);
      for (const n in L) {
        const a = L[n]; const target = n === cur ? 1 : 0;
        if (a.weight === target && (target === 0 ? !a.isRunning() : true)) continue;
        a.weight += (target - a.weight) * k; a.setEffectiveWeight(a.weight);
        if (target === 0 && a.weight < 0.02) { a.weight = 0; a.stop(); }
      }
    }
  }
  setGun(wid, camoId = "standard") {
    if (wid === this.gunId && camoId === this.camoId) return;
    if (this.gun) this.gunHolder.remove(this.gun);
    this.gunId = wid; this.camoId = camoId;
    this.gun = wid ? makeGun(wid, 1, camoId) : null;
    if (this.gun) this.gunHolder.add(this.gun);
  }
  // p: sim player; view: { dt, t, aimYaw, aimPitch, local:boolean }
  update(p, dt, t, near = true) {
    const root = this.root;
    const inVeh = p.st === "veh";
    const gunner = inVeh && p.veh && p.seat > 0;
    // seated: visible in open vehicles (ATV, convertible, boat); SUV passengers lean out of the windows
    const openVeh = inVeh && p.veh && (!!(VEHICLES[p.veh.kind] && VEHICLES[p.veh.kind].open) || gunner);
    root.visible = p.st !== "plane" && (!inVeh || openVeh);
    const ground = p.st === "ground" || p.st === "pit";
    this.gunHolder.visible = root.visible && !!this.gun && (ground || gunner);
    if (!root.visible) return;
    const yaw = openVeh && p.veh && !gunner ? p.veh.yaw : p.yaw;
    if (openVeh && p.veh) {
      // the sim puts every occupant at their seat (x/z) with y = seat hip height
      root.position.set(p.x, p.y + (p.veh.bobY || 0), p.z);
    } else {
      root.position.set(p.x, p.y, p.z);
    }
    // facing: body faces the aim yaw
    root.rotation.set(0, yaw, 0);
    this.chute.visible = p.st === "chute";
    let lower = "Idle_Loop", upper = null, timeScale = 1;
    const sp = p.moveSpd || Math.hypot(p.vx, p.vz);
    const w = p.inv && p.inv.slot < 2 ? p.inv.w[p.inv.slot] : null;
    this.setGun(w ? w.id : null, (w && w.camo) || (p.loadout && p.loadout.camo) || "standard");
    if (p.st === "dead") {
      if (!this.dead) { this.dead = true; this.setLayer("lower", "Death01", 0.15, true); this.setLayer("upper", "Death01", 0.15, true); }
    } else {
      if (this.dead) { this.dead = false; }
      if (p.st === "fall") { lower = sp > 20 ? "Swim_Fwd_Loop" : "Swim_Idle_Loop"; upper = lower; }
      else if (p.st === "chute") { lower = "Jump_Loop"; upper = "Idle_Loop"; }
      else if (p.st === "zip") { lower = "Jump_Loop"; upper = "Idle_Loop"; }
      else if (openVeh) { lower = "Crouch_Idle_Loop"; upper = gunner && w ? null : "Crouch_Idle_Loop"; }
      else if (p.st === "down") { lower = sp > 0.3 ? "Crouch_Fwd_Loop" : "Crouch_Idle_Loop"; upper = lower; }
      else if (p.swim) { lower = sp > 0.5 ? "Swim_Fwd_Loop" : "Swim_Idle_Loop"; upper = lower; }
      else if (!p.onGround) lower = "Jump_Loop";
      else if (p.slideT > 0) lower = "Crouch_Fwd_Loop";
      else if (p.crouch) lower = sp > 0.6 ? "Crouch_Fwd_Loop" : "Crouch_Idle_Loop";
      else if (sp > 6) lower = "Sprint_Loop";
      else if (sp > 3.2) lower = "Jog_Fwd_Loop";
      else if (sp > 0.4) lower = "Walk_Loop";
      // upper body
      if (!upper) {
        const act = p.act ? p.act.k : null;
        if (act === "reload") upper = "Pistol_Reload";
        else if (gunner) upper = "Pistol_Aim_Neutral";
        else if (act === "plate" || act === "bandage" || act === "medkit") upper = "Interact";
        else if (t - (p.meleeT || -9) < 0.5) upper = "Punch_Jab";
        else if (w && p.sprint) upper = lower;
        else if (w && (p.adsT > 0.2 || t - p.lastShotT < 1.5)) upper = "Pistol_Aim_Neutral";
        else if (w) upper = "Pistol_Idle_Loop";
        else upper = lower;
      }
      this.setLayer("lower", lower, 0.18); this.setLayer("upper", upper, upper === "Pistol_Reload" || upper === "Interact" ? 0.12 : 0.15, false);
      // backwards walking plays the walk in reverse
      const back = p.inp && p.inp.mz < -0.2 && ground;
      for (const n of ["Walk_Loop", "Jog_Fwd_Loop", "Crouch_Fwd_Loop"]) { const a = this.act.lower[n]; if (a) a.timeScale = back ? -1 : 1; const u = this.act.upper[n]; if (u) u.timeScale = back ? -1 : 1; }
      const rl = this.act.upper.Pistol_Reload; if (rl && p.act && p.act.k === "reload") rl.timeScale = 1.66 / Math.max(0.5, p.act.dur);
    }
    // freefall / slide / downed body tilt
    const tiltT = p.st === "fall" ? -1.25 : p.st === "down" ? -0.45 : p.slideT > 0 ? 0.38 : 0;
    this.tilt += (tiltT - this.tilt) * Math.min(1, dt * (p.slideT > 0 ? 10 : 4)); this.model.rotation.x = 0;
    root.rotation.x = this.tilt;
    if (near) { this.blend(dt); this.mixer.update(dt); } else { this.blend(dt * 4); this.mixer.update(dt); }
    if (p.st === "dead") { this.gunHolder.visible = false; return; }
    // leg yaw toward the movement direction (strafing), upper body counter-rotates to keep aiming
    let legT = 0;
    if (ground && sp > 0.5 && !p.swim) {
      const mv = Math.atan2(-p.vx, -p.vz); let d = wrapA(mv - yaw);
      if (Math.abs(d) > Math.PI / 2) d = wrapA(d - Math.PI);
      legT = clamp(d, -1.1, 1.1);
    }
    this.legYaw += (legT - this.legYaw) * Math.min(1, dt * 8);
    const B = this.bones;
    if (near && B["DEF-hips"] && B["DEF-spine001"]) {
      if (Math.abs(this.legYaw) > 0.01) { rotBoneWorld(B["DEF-hips"], _up, this.legYaw); rotBoneWorld(B["DEF-spine001"], _up, -this.legYaw); }
      // aim pitch bends the upper spine
      if (ground && w) {
        const rx = Math.cos(yaw), rz = -Math.sin(yaw); _v.set(rx, 0, rz);
        const pitch = clamp(p.pitch + (p.recP || 0), -1.1, 1.1);
        rotBoneWorld(B["DEF-spine002"], _v, pitch * 0.45); rotBoneWorld(B["DEF-spine003"], _v, pitch * 0.4);
        // two-handed long guns: square the shoulders a little to the aim
        if (WEAPONS[w.id].cls !== "Sidearm" && WEAPONS[w.id].cls !== "Revolver" && upper !== "Pistol_Reload") rotBoneWorld(B["DEF-spine003"], _up, -0.18);
      }
    }
    // zipline pose: upright hanging posture with raised arms gripping overhead cable
    if (p.st === "zip" && B["DEF-upper_armR"] && B["DEF-upper_armL"] && B["DEF-spine003"]) {
      root.updateMatrixWorld(true);
      _f.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      _r.set(Math.cos(yaw), 0, -Math.sin(yaw));
      B["DEF-spine003"].getWorldPosition(_c);
      _dir.copy(_up).multiplyScalar(0.9).addScaledVector(_f, 0.4).normalize();
      _t1.copy(_c).addScaledVector(_up, 0.62).addScaledVector(_f, 0.14).addScaledVector(_r, 0.08);
      _pole.copy(_f).multiplyScalar(0.8).addScaledVector(_r, 0.5).addScaledVector(_up, -0.2);
      solveArm(B["DEF-upper_armR"], B["DEF-forearmR"], B["DEF-handR"], B["DEF-f_middle01R"], _t1, _pole, _dir);
      _t2.copy(_c).addScaledVector(_up, 0.60).addScaledVector(_f, 0.18).addScaledVector(_r, -0.08);
      _pole.copy(_f).multiplyScalar(0.8).addScaledVector(_r, -0.5).addScaledVector(_up, -0.2);
      solveArm(B["DEF-upper_armL"], B["DEF-forearmL"], B["DEF-handL"], B["DEF-f_middle01L"], _t2, _pole, _dir);
    }
    // weapon hold: the gun is posed from the chest by stance, then both arms reach it with two-bone IK
    if (this.gun && ground) this.holdGun(p, w, upper, yaw, t, dt, near);
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 4); this.uni.uFlash.value = this.flash * 0.6; }
  }
  holdGun(p, w, upper, yaw, t, dt, near) {
    const W = WEAPONS[w.id], B = this.bones, cls = W.cls, hand = cls === "Sidearm" || cls === "Revolver";
    const ads = p.adsT || 0, act = p.act ? p.act.k : null, recent = t - p.lastShotT < 1.6;
    // stance -> pose (offsets in the aim frame: right, up, forward; pitch/yaw offsets)
    let T;
    if (p.sprint && !act) T = hand ? [0.2, -0.22, 0.12, -1.25, 0.1, 0] : [0.04, 0.0, 0.26, -0.55, 0.95, 1];
    else if (act === "plate" || act === "bandage" || act === "medkit") T = hand ? [0.2, -0.22, 0.12, -1.25, 0.1, 0] : [0.1, -0.08, 0.2, -0.9, 0.7, 0];
    else if (act === "reload") T = hand ? [0.08, 0.02, 0.32, -0.45, 0.25, 1] : [0.1, -0.02, 0.3, -0.55, 0.45, 1];
    else if (ads > 0.5) T = hand ? [0.03, 0.22, 0.5, 0, 0, 1] : [0.06, 0.2, 0.26, 0, 0, 1];
    else if (upper === "Pistol_Aim_Neutral" || recent) T = hand ? [0.07, 0.14, 0.45, 0, 0, 1] : [0.15, 0.1, 0.3, 0, 0, 1];
    else T = hand ? [0.1, -0.08, 0.36, -0.75, 0.15, 1] : [0.12, -0.03, 0.3, -0.55, 0.4, 1];
    const G = this.gp || (this.gp = T.slice()); const k = Math.min(1, dt * 12);
    for (let i = 0; i < 6; i++) G[i] += (T[i] - G[i]) * k;
    const aimP = clamp(p.pitch + (p.recP || 0), -1.2, 1.2), aimY = yaw + (p.recY || 0);
    const py = aimP + G[3], yy = aimY + G[4], cp = Math.cos(py);
    _f.set(-Math.sin(yy) * cp, Math.sin(py), -Math.cos(yy) * cp);
    // frame from the aim direction (not the offset pose) so the gun swings about the shoulder
    const cpa = Math.cos(aimP); _af.set(-Math.sin(aimY) * cpa, Math.sin(aimP), -Math.cos(aimY) * cpa);
    _r.set(Math.cos(aimY), 0, -Math.sin(aimY)); _u.crossVectors(_r, _af).normalize();
    B["DEF-spine003"].getWorldPosition(_c);
    this.gunHolder.position.copy(_c).addScaledVector(_r, G[0]).addScaledVector(_u, G[1]).addScaledVector(_af, G[2]);
    _v2.copy(this.gunHolder.position).add(_f); this.gunHolder.lookAt(_v2);
    this.gunHolder.updateMatrixWorld(true);
    if (!near || upper === "Punch_Jab" || !B["DEF-upper_armR"]) return;
    // IK targets in gun space: right wrist behind/below the grip, left on the fore-end (or support grip for handguns)
    const gm = this.gunHolder.matrixWorld;
    _gf.set(0, 0, 1).transformDirection(gm); _gu.set(0, 1, 0).transformDirection(gm); _gr.set(-1, 0, 0).transformDirection(gm);
    const fore = FORE[cls] != null ? FORE[cls] : 0.3;
    _t1.set(0, -0.06, -0.07).applyMatrix4(gm);
    _dir.copy(_gf).multiplyScalar(0.55).addScaledVector(_gu, -0.8).normalize();
    _pole.copy(_u).multiplyScalar(-1).addScaledVector(_r, 0.7).addScaledVector(_af, -0.3);
    solveArm(B["DEF-upper_armR"], B["DEF-forearmR"], B["DEF-handR"], B["DEF-f_middle01R"], _t1, _pole, _dir);
    if (G[5] > 0.5 && act !== "plate" && act !== "bandage" && act !== "medkit") {
      if (act === "reload") { const ph = Math.sin(p.act.t / p.act.dur * Math.PI); _t2.set(0.0, -0.12 - ph * 0.12, hand ? -0.02 : 0.06).applyMatrix4(gm); }
      else if (hand) _t2.set(0.035, -0.08, -0.05).applyMatrix4(gm);
      else _t2.set(0.0, -0.06, fore).applyMatrix4(gm);
      _dir.copy(_gf).multiplyScalar(hand ? 0.4 : 0.6).addScaledVector(_gr, hand ? 0.5 : 0.55).addScaledVector(_gu, hand ? -0.6 : -0.2).normalize();
      _pole.copy(_u).multiplyScalar(-1).addScaledVector(_r, -0.6).addScaledVector(_af, -0.2);
      solveArm(B["DEF-upper_armL"], B["DEF-forearmL"], B["DEF-handL"], B["DEF-f_middle01L"], _t2, _pole, _dir);
    }
  }
  hideHead(on) { if (this._hh === on) return; this._hh = on; this.uni.uHide.value = on ? 1 : 0; for (const m of this.headGear) m.visible = !on; }
  muzzleWorld(out) {
    if (!this.gun) return this.root.getWorldPosition(out).setY(this.root.position.y + 1.4);
    out.set(0, 0, this.gun.userData.muzzle).applyMatrix4(this.gunHolder.matrixWorld); return out;
  }
  dispose() { this.scn.remove(this.root); this.scn.remove(this.gunHolder); this.mixer.stopAllAction(); }
}

// ---------------------------------------------------------------------------------------------
// first-person arms: sleeves + gloved hands that reach the viewmodel's grip and fore-end
export function makeVMArms(style) {
  const sleeve = new THREE.MeshStandardMaterial({ color: style.top, roughness: 0.9 }), glove = new THREE.MeshStandardMaterial({ color: style.glove, roughness: 0.7 }), cuff = new THREE.MeshStandardMaterial({ color: style.vest, roughness: 0.85 });
  const arm = () => {
    const g = new THREE.Group();
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1, 10).translate(0, 0.5, 0), sleeve);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.04, 10).translate(0, 0.02, 0), cuff);
    const hand = new THREE.Group();
    hand.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.085, 0.04).translate(0, 0.045, 0), glove));
    const fing = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.05, 0.034).translate(0, 0.02, 0), glove); fing.position.set(0, 0.085, 0.012); fing.rotation.x = 0.9; hand.add(fing);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.05, 0.022).translate(0, 0.025, 0), glove); thumb.position.set(0.035, 0.03, 0.01); thumb.rotation.z = -0.6; hand.add(thumb);
    g.add(fore, c, hand); g.userData = { fore, cuff: c, hand }; return g;
  };
  const grp = new THREE.Group(); grp.userData.r = arm(); grp.userData.l = arm(); grp.add(grp.userData.r, grp.userData.l);
  grp.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return grp;
}
const _y = new THREE.Vector3(0, 1, 0), _qa = new THREE.Quaternion();
// place one arm: elbow -> wrist sleeve, hand oriented along handDir
export function poseVMArm(arm, elbow, wrist, handDir, side) {
  const { fore, cuff, hand } = arm.userData;
  _cur.subVectors(wrist, elbow); const L = _cur.length(); _cur.normalize();
  _qa.setFromUnitVectors(_y, _cur);
  fore.position.copy(elbow); fore.quaternion.copy(_qa); fore.scale.set(1, L, 1);
  cuff.position.copy(wrist).addScaledVector(_cur, -0.045); cuff.quaternion.copy(_qa);
  hand.position.copy(wrist); hand.quaternion.setFromUnitVectors(_y, handDir); hand.scale.x = side;
}

// ---------------------------------------------------------------------------------------------
let chuteGeo = null, chuteMat = null;
function makeChute() {
  if (!chuteGeo) {
    const g = new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, 0.95).toNonIndexed();
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), a = new THREE.Color(0xff7a45), b = new THREE.Color(0x4f5a3a);
    for (let i = 0; i < pos.count; i += 3) { const ang = Math.atan2(pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2), pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)); const k = Math.floor((ang + Math.PI) / (Math.PI * 2) * 18) % 2; const c = k ? a : b; for (let j = 0; j < 3; j++) { col[(i + j) * 3] = c.r; col[(i + j) * 3 + 1] = c.g; col[(i + j) * 3 + 2] = c.b; } }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.scale(3.8, 1.5, 2.4); chuteGeo = g;
    chuteMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
  }
  const grp = new THREE.Group();
  const can = new THREE.Mesh(chuteGeo, chuteMat); can.position.y = 5.2; can.castShadow = true; grp.add(can);
  const pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push(Math.cos(a) * 3.6, 5.2 + Math.sin(0.95) * 0.3, Math.sin(a) * 2.3, Math.cos(a) * 0.15, 1.5, Math.sin(a) * 0.1); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  grp.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a2a26 })));
  return grp;
}

// ---------------------------------------------------------------------------------------------
// transport plane (procedural): fictional "Dillion Group / Zone Nine" heavy-lift transport.
// High wing, four turboprops with six-blade props, upswept tail with a rear cargo ramp, warm-lit cargo bay.
// Local frame: +Z = nose, +Y = up, +X = pilot's left (red nav light). Units: metres.
// makePlaneMesh() returns a Group (ramp closed, gear down, props still, lights off = parked look);
// updatePlaneMesh(g, dt, opts) animates it in flight; planeCamera() is the riding follow camera.
const PL = { atlas: null, disc: null, glow: null, geo: null, hullMat: null, inMat: null, discMat: null };
const PAS = 2048; // atlas size (px)
const PRG = { // atlas regions [x0, y0, x1, y1] in canvas px
  fus: [0, 0, 2048, 768], wing: [0, 784, 2048, 1184], fin: [0, 1200, 1024, 1840], stab: [1040, 1200, 2048, 1480], nac: [1040, 1500, 2048, 1840],
  dark: [8, 1868, 248, 2040], ramp: [264, 1864, 760, 2044], blade: [776, 1864, 1016, 2044], orange: [790, 1866, 1000, 1880], belly: [1032, 1864, 1880, 2044],
  red: [1892, 1868, 1932, 1900], green: [1942, 1868, 1982, 1900], white: [1992, 1868, 2032, 1900],
};
const FZ0 = -24.2, FZ1 = 17.2, FW = 2.5, FH = 2.4, RZ0 = -17.5, RZ1 = -8, SEN = 3.4, NR = 32, CUTK0 = 13, CUTK1 = 19; // cut quads k in [13, 19)
const RAMP_HINGE = [0, -2.3, RZ1], RAMP_OPEN = -0.34;
const ENG = [6.6, 12.6, -6.6, -12.6];
const wingY = (x) => 2.75 + Math.abs(x) * 0.035;
const prng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pUV = (r, u, v) => [(r[0] + u * (r[2] - r[0])) / PAS, 1 - (r[1] + v * (r[3] - r[1])) / PAS]; // u,v in 0..1, v = 0 at the region's top
const pAt = (r) => pUV(r, 0.5, 0.5);

// fuselage cross-section at station z -> half width, top y, bottom y
function fusSec(z) {
  if (z > 10) {
    const t = Math.min(1, (z - 10) / (FZ1 - 10)), yc = -0.5;
    const fw = Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.2))), ft = Math.sqrt(Math.max(0, 1 - Math.pow(t, 1.45))), fb = Math.sqrt(Math.max(0, 1 - Math.pow(t, 3.2)));
    return { w: FW * fw, top: yc + (FH - yc) * ft, bot: yc - (FH + yc) * fb };
  }
  if (z >= RZ1) return { w: FW, top: FH, bot: -FH };
  const t = (RZ1 - z) / (RZ1 - FZ0), tr = (RZ1 - RZ0) / (RZ1 - FZ0);
  const bot = t < tr ? -FH + (FH - 0.4) * (t / tr) : -0.4 + 2.0 * Math.pow((t - tr) / (1 - tr), 1.3);
  return { w: FW * (1 - 0.78 * Math.pow(t, 1.6)), top: FH + 0.12 * Math.sin(Math.PI * t) - 0.1 * t, bot };
}
// point on the (super-elliptic) section; th = 0 top, PI/2 = +x side, PI = belly
function fusPt(sec, th, k = 1) {
  const mid = (sec.top + sec.bot) / 2, p = 2 / SEN, sn = Math.sin(th), cs = Math.cos(th);
  const hy = cs >= 0 ? sec.top - mid : mid - sec.bot;
  return [sec.w * k * Math.sign(sn) * Math.pow(Math.abs(sn), p), mid + Math.sign(cs) * Math.pow(Math.abs(cs), p) * hy * k];
}
function fusStations() {
  const zs = [];
  for (let i = 0; i <= 12; i++) zs.push(10 + (FZ1 - 10) * Math.cos(i / 12 * Math.PI / 2));
  for (let i = 1; i <= 18; i++) zs.push(10 - i);
  for (let i = 1; i <= 10; i++) zs.push(RZ1 + (RZ0 - RZ1) * i / 10);
  for (let i = 1; i <= 8; i++) zs.push(RZ0 + (FZ0 - RZ0) * i / 8);
  return zs;
}
const inCut = (z0, z1, k) => k >= CUTK0 && k < CUTK1 && Math.max(z0, z1) <= RZ1 + 1e-6 && Math.min(z0, z1) >= RZ0 - 1e-6;

// tiny geometry builder: positions + uv (or baked colour), winding fixed against an outward hint
class PGB {
  constructor(col = false) { this.p = []; this.u = []; this.c = []; this.i = []; this.col = col; }
  v(x, y, z, uv, c) { this.p.push(x, y, z); if (this.col) this.c.push(c[0], c[1], c[2]); else this.u.push(uv[0], uv[1]); return this.p.length / 3 - 1; }
  tri(a, b, c, h) {
    const P = this.p; if (h) {
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const hv = typeof h === "function" ? h((ax + P[b * 3] + P[c * 3]) / 3, (ay + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (az + P[b * 3 + 2] + P[c * 3 + 2]) / 3) : h;
      if (nx * hv[0] + ny * hv[1] + nz * hv[2] < 0) { this.i.push(a, c, b); return; }
    }
    this.i.push(a, b, c);
  }
  quad(a, b, c, d, h) { this.tri(a, b, c, h); this.tri(b, d, c, h); }
  // append a three.js geometry; uvf(u, v, x, y, z, vertexIndex) -> [U, V] or colf(x, y, z) -> rgb
  add(geo, f) {
    const pos = geo.attributes.position, uv = geo.attributes.uv, base = this.p.length / 3;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      if (this.col) this.v(x, y, z, null, f(x, y, z)); else this.v(x, y, z, f(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0, x, y, z, k));
    }
    if (geo.index) for (let k = 0; k < geo.index.count; k++) this.i.push(base + geo.index.getX(k)); else for (let k = 0; k < pos.count; k++) this.i.push(base + k);
    geo.dispose(); return this;
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    if (this.col) g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); else g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i); if (!this.col) g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
const inRect = (r) => (u, v) => pUV(r, u, 1 - v);
const solid = (r) => { const uv = pAt(r); return () => uv; };
const naca = (f) => 5 * (0.2969 * Math.sqrt(f) - 0.126 * f - 0.3516 * f * f + 0.2843 * f * f * f - 0.1036 * f * f * f * f);
// lofted lifting surface. st: [{p:[x,y,z] leading edge, c: chord (along -z), t: thickness ratio}], ax: thickness axis (0 = x, 1 = y)
function pLoft(gb, st, ax, uvf, caps = [true, true], NP = 10) {
  const rows = { 1: [], [-1]: [] };
  for (const side of [1, -1]) {
    st.forEach((s, i) => {
      const row = [];
      for (let j = 0; j <= NP; j++) {
        const f = (1 - Math.cos(j / NP * Math.PI)) / 2, off = naca(f) * s.t * s.c * (side > 0 ? 1 : 0.8);
        const q = [s.p[0], s.p[1], s.p[2] - f * s.c]; q[ax] += off * side;
        row.push(gb.v(q[0], q[1], q[2], uvf(i / (st.length - 1), f, side, q)));
      }
      rows[side].push(row);
    });
    const h = [0, 0, 0]; h[ax] = side;
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < NP; j++) gb.quad(rows[side][i][j], rows[side][i][j + 1], rows[side][i + 1][j], rows[side][i + 1][j + 1], h);
  }
  const cap = (i, i2) => { const h = [0, 1, 2].map((a) => st[i].p[a] - st[i2].p[a]); h[2] = 0; for (let j = 0; j < NP; j++) gb.quad(rows[1][i][j], rows[1][i][j + 1], rows[-1][i][j], rows[-1][i][j + 1], h); };
  if (caps[0]) cap(0, 1); if (caps[1]) cap(st.length - 1, st.length - 2);
}

// ---- livery atlas (canvas): sand/grey splinter camo, graphite belly, tournament-orange stripes, Zone Nine markings
function planeAtlas() {
  const cv = document.createElement("canvas"); cv.width = cv.height = PAS; const x = cv.getContext("2d"), rnd = prng(9091);
  x.fillStyle = "#3c3f43"; x.fillRect(0, 0, PAS, PAS); // no transparent gutters (mip bleed)
  const SAND = "#c2b08a", GREY = "#8f9282", OLIVE = "#737868", GRAPH = "#45484d", ORANGE = "#ff7a1f", INK = "#1c1e21";
  const clip = (r, fn) => { x.save(); x.beginPath(); x.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); x.clip(); fn(); x.restore(); };
  const camo = (r, sc = 1) => {
    x.fillStyle = SAND; x.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
    const area = (r[2] - r[0]) * (r[3] - r[1]), n = Math.round(area / (9000 * sc * sc));
    for (let i = 0; i < n; i++) {
      const cx = r[0] + rnd() * (r[2] - r[0]), cy = r[1] + rnd() * (r[3] - r[1]), rad = (30 + rnd() * 70) * sc, m = 5 + Math.floor(rnd() * 3), a0 = rnd() * 6.28;
      x.fillStyle = rnd() < 0.55 ? GREY : OLIVE; x.beginPath();
      for (let k = 0; k < m; k++) { const a = a0 + k / m * 6.28 + (rnd() - 0.5) * 0.5, rr = rad * (0.45 + rnd() * 0.8); x.lineTo(cx + Math.cos(a) * rr * 1.6, cy + Math.sin(a) * rr * 0.8); }
      x.closePath(); x.fill();
    }
  };
  const grime = (r, n, a = 0.05) => { for (let i = 0; i < n; i++) { const gx = r[0] + rnd() * (r[2] - r[0]), gy = r[1] + rnd() * (r[3] - r[1]); x.fillStyle = rnd() < 0.6 ? `rgba(20,20,18,${a * rnd()})` : `rgba(255,250,235,${a * 0.8 * rnd()})`; x.fillRect(gx, gy, 6 + rnd() * 90, 1 + rnd() * 2); } };
  const panels = (r, dx, dy, a = 0.22, rv = true) => {
    x.strokeStyle = `rgba(18,18,16,${a})`; x.lineWidth = 1.5; x.beginPath();
    if (dx) for (let px = r[0] + dx; px < r[2]; px += dx) { x.moveTo(px, r[1]); x.lineTo(px, r[3]); }
    if (dy) for (let py = r[1] + dy; py < r[3]; py += dy) { x.moveTo(r[0], py); x.lineTo(r[2], py); }
    x.stroke();
    if (rv && dx) { x.fillStyle = "rgba(255,252,240,0.18)"; for (let px = r[0] + dx; px < r[2]; px += dx) for (let py = r[1] + 2; py < r[3]; py += 7) x.fillRect(px + 3, py, 1.5, 1.5); }
  };
  // fuselage: canvas x <- station z (nose at left), canvas y <- angle th (0 top, PI/2 = +x side, PI belly)
  const F = PRG.fus, FX = (z) => (FZ1 - z) / (FZ1 - FZ0) * PAS, FY = (th) => F[1] + th / (Math.PI * 2) * (F[3] - F[1]);
  const both = (fn) => { fn(false); fn(true); }; // right side / mirrored left side
  const rectTh = (z0, z1, th0, th1, mir) => { const a = mir ? Math.PI * 2 - th1 : th0, b = mir ? Math.PI * 2 - th0 : th1; return [FX(z1), FY(a), FX(z0) - FX(z1), FY(b) - FY(a)]; };
  const side = (z, th, fn) => { for (const mir of [false, true]) { x.save(); x.translate(FX(z), FY(mir ? Math.PI * 2 - th : th)); if (mir) x.rotate(Math.PI); fn(); x.restore(); } };
  clip(F, () => {
    camo(F);
    x.fillStyle = GRAPH; x.fillRect(0, FY(Math.PI - 1.16), PAS, FY(Math.PI + 1.16) - FY(Math.PI - 1.16));
    x.fillStyle = GRAPH; x.fillRect(0, 0, FX(15.7), F[3]); // radome
    both((m) => { // cheat line: graphite pinstripe + orange band, running into the tail chevron
      x.fillStyle = ORANGE; x.fillRect(...rectTh(-20.5, 15.2, 1.83, 1.98, m));
      x.fillStyle = INK; x.fillRect(...rectTh(-20.5, 15.2, 1.76, 1.79, m));
    });
    for (const zz of [-18.7, -19.6]) { x.fillStyle = zz < -19 ? INK : ORANGE; x.fillRect(FX(zz + 0.55), F[1], FX(zz) - FX(zz + 0.55), F[3] - F[1]); }
    // prop danger band
    both((m) => { x.fillStyle = "#b8261c"; x.fillRect(...rectTh(8.02, 8.3, 0.95, 2.05, m)); });
    panels(F, PAS / 41.4, (F[3] - F[1]) / 28, 0.2);
    grime(F, 900, 0.06);
    x.fillStyle = GRAPH; x.fillRect(FX(-22.9), 0, PAS - FX(-22.9), F[3]); // tail cone cap (no panel lines: they moire end-on)
    // walkway on the spine
    x.strokeStyle = "rgba(25,25,22,0.55)"; x.setLineDash([10, 6]); x.lineWidth = 2; x.beginPath(); for (const th of [0.22, Math.PI * 2 - 0.22]) { x.moveTo(FX(7.5), FY(th)); x.lineTo(FX(-6), FY(th)); } x.stroke(); x.setLineDash([]);
    // door outlines + hatches
    const outline = (z0, z1, th0, th1, m, fill) => { const r = rectTh(z0, z1, th0, th1, m); if (fill) { x.fillStyle = fill; x.fillRect(...r); } x.strokeStyle = "rgba(12,12,12,0.85)"; x.lineWidth = 2.5; x.strokeRect(...r); };
    both((m) => {
      outline(-7.4, -5.8, 1.12, 1.95, m); outline(8.6, 9.7, 1.05, 1.95, m); // paratroop door / crew door
      const w = rectTh(9.0, 9.4, 1.18, 1.36, m); x.fillStyle = "#16202a"; x.fillRect(...w);
      const hd = rectTh(-6.9, -6.6, 1.5, 1.56, m); x.fillStyle = "#e8e2d2"; x.fillRect(...hd);
      for (let z = -4.6; z <= 7.4; z += 1.3) { const [cx, cy] = [FX(z), FY(m ? Math.PI * 2 - 1.24 : 1.24)]; x.fillStyle = "#3b3f40"; x.beginPath(); x.arc(cx, cy, 10.5, 0, 7); x.fill(); x.fillStyle = "#121a22"; x.beginPath(); x.arc(cx, cy, 8, 0, 7); x.fill(); x.fillStyle = "rgba(190,215,235,0.35)"; x.beginPath(); x.arc(cx - 2.5, cy - 2.5, 3, 0, 7); x.fill(); }
      outline(-14.3, -12.9, 1.0, 1.55, m); // rear service hatch
    });
    outline(4.4, 5.6, -0.22, 0.22, false); outline(4.4, 5.6, Math.PI * 2 - 0.22, Math.PI * 2, false); // escape hatch (wraps the seam)
    // cockpit glazing
    const glass = (z0, z1, th0, th1) => { for (const m of [false, true]) { const r = rectTh(z0, z1, th0, th1, m); const gr = x.createLinearGradient(r[0], r[1], r[0] + r[2], r[1] + r[3]); gr.addColorStop(0, "#0e161e"); gr.addColorStop(0.55, "#1d2c3a"); gr.addColorStop(1, "#0b1117"); x.fillStyle = gr; x.fillRect(...r); x.strokeStyle = "#202224"; x.lineWidth = 4; x.strokeRect(...r); x.strokeStyle = "rgba(220,235,255,0.22)"; x.lineWidth = 3; x.beginPath(); x.moveTo(r[0] + r[2] * 0.2, r[1] + r[3]); x.lineTo(r[0] + r[2] * 0.7, r[1]); x.stroke(); } };
    glass(13.0, 14.35, 0.0, 0.36); glass(13.0, 14.35, 0.36, 0.72); glass(11.75, 12.95, 0.72, 1.18); glass(10.75, 11.65, 0.78, 1.12); glass(12.05, 12.9, 0.36, 0.66);
    // markings
    const txt = (s, px, col, stroke, font = "900") => () => { x.font = `${font} ${px}px Arial, Helvetica, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; if (stroke) { x.lineWidth = px / 6; x.strokeStyle = stroke; x.strokeText(s, 0, 0); } x.fillStyle = col; x.fillText(s, 0, 0); };
    side(1.4, 1.58, txt("DILLION GROUP", 34, INK, null));
    side(-12.4, 1.52, txt("ZONE NINE", 38, ORANGE, INK));
    side(11.0, 1.62, txt("Z9-01", 22, INK, null));
    side(-3.0, 2.25, txt("CARGO · JUMP OPS", 14, "#d9d4c6", null, "700"));
    side(-8.75, 1.55, () => emblem(x, 22));
  });
  // wing (top view): canvas x <- span x (-22.5..22.5), canvas y <- chord fraction (LE at top)
  const Wr = PRG.wing, WX = (s) => Wr[0] + (s + 22.5) / 45 * (Wr[2] - Wr[0]), WY = (f) => Wr[1] + f * (Wr[3] - Wr[1]);
  clip(Wr, () => {
    camo(Wr, 0.9);
    x.fillStyle = GRAPH; x.fillRect(Wr[0], WY(0), Wr[2] - Wr[0], WY(0.075) - WY(0)); // de-icing boot
    for (const s of [-1, 1]) { const a = WX(21.3 * s), b = WX(22.5 * s); x.fillStyle = ORANGE; x.fillRect(Math.min(a, b), Wr[1], Math.abs(b - a), Wr[3] - Wr[1]); x.fillStyle = INK; x.fillRect(Math.min(a, b) + (s > 0 ? 0 : Math.abs(b - a) - 4), Wr[1], 4, Wr[3] - Wr[1]); }
    for (const e of ENG) { const cx = WX(e); const gr = x.createLinearGradient(0, WY(0.3), 0, WY(1)); gr.addColorStop(0, "rgba(25,22,20,0)"); gr.addColorStop(1, "rgba(25,22,20,0.55)"); x.fillStyle = gr; x.fillRect(cx - 26, WY(0.3), 52, WY(1) - WY(0.3)); }
    panels(Wr, 2048 / 45 * 1.5, 0, 0.16);
    x.strokeStyle = "rgba(15,15,14,0.7)"; x.lineWidth = 2.5; x.beginPath();
    for (const s of [-1, 1]) {
      x.moveTo(WX(2.6 * s), WY(0.71)); x.lineTo(WX(14.5 * s), WY(0.71)); for (const q of [2.6, 8.6, 14.5]) { x.moveTo(WX(q * s), WY(0.71)); x.lineTo(WX(q * s), WY(1)); }
      x.moveTo(WX(14.8 * s), WY(0.74)); x.lineTo(WX(21.1 * s), WY(0.74)); x.moveTo(WX(14.8 * s), WY(0.74)); x.lineTo(WX(14.8 * s), WY(1)); x.moveTo(WX(21.1 * s), WY(0.74)); x.lineTo(WX(21.1 * s), WY(1));
      x.moveTo(WX(2.6 * s), WY(0.22)); x.lineTo(WX(22 * s), WY(0.22)); x.moveTo(WX(2.6 * s), WY(0.6)); x.lineTo(WX(22 * s), WY(0.6));
    }
    x.stroke();
    x.font = "700 13px Arial"; x.fillStyle = INK; x.textAlign = "center"; for (const s of [-1, 1]) x.fillText("NO STEP", WX(16 * s), WY(0.45));
    grime(Wr, 500, 0.06);
  });
  // fin (side view, readable on both sides): canvas x <- chord-wise (front at left), canvas y <- height (tip at top)
  const Fi = PRG.fin;
  clip(Fi, () => {
    x.fillStyle = GRAPH; x.fillRect(Fi[0], Fi[1], Fi[2] - Fi[0], Fi[3] - Fi[1]);
    const H = Fi[3] - Fi[1], Wd = Fi[2] - Fi[0];
    x.fillStyle = ORANGE; x.fillRect(Fi[0], Fi[1], Wd, H * 0.13);
    x.beginPath(); x.moveTo(Fi[0], Fi[1] + H * 0.62); x.lineTo(Fi[2], Fi[1] + H * 0.3); x.lineTo(Fi[2], Fi[1] + H * 0.4); x.lineTo(Fi[0], Fi[1] + H * 0.72); x.closePath(); x.fill();
    x.fillStyle = INK; x.fillRect(Fi[0], Fi[1] + H * 0.13, Wd, 5);
    panels(Fi, Wd / 10, H / 9, 0.18);
    x.strokeStyle = "rgba(10,10,10,0.8)"; x.lineWidth = 3; x.beginPath(); x.moveTo(Fi[0] + Wd * 0.66, Fi[3]); x.lineTo(Fi[0] + Wd * 0.83, Fi[1] + H * 0.14); x.stroke(); // rudder hinge line
    x.save(); x.translate(Fi[0] + Wd * 0.6, Fi[1] + H * 0.48); x.font = "900 92px Arial, Helvetica, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#f1ece0"; x.fillText("Z9-01", 0, 0); x.restore();
    x.save(); x.translate(Fi[0] + Wd * 0.48, Fi[1] + H * 0.74); emblem(x, 58); x.restore();
    x.save(); x.translate(Fi[0] + Wd * 0.47, Fi[1] + H * 0.87); x.font = "700 22px Arial"; x.textAlign = "center"; x.fillStyle = "#cfcabb"; x.fillText("DILLION GROUP · LAST ZONE OPS", 0, 0); x.restore();
    grime(Fi, 300, 0.07);
  });
  // stabiliser (top view)
  const St = PRG.stab;
  clip(St, () => {
    x.fillStyle = GRAPH; x.fillRect(St[0], St[1], St[2] - St[0], St[3] - St[1]);
    const SX = (s) => St[0] + (s + 8.2) / 16.4 * (St[2] - St[0]), SY = (f) => St[1] + f * (St[3] - St[1]);
    x.fillStyle = ORANGE; x.fillRect(St[0], St[1], SX(-7.2) - St[0], St[3] - St[1]); x.fillRect(SX(7.2), St[1], St[2] - SX(7.2), St[3] - St[1]);
    x.strokeStyle = "rgba(8,8,8,0.8)"; x.lineWidth = 2.5; x.beginPath(); x.moveTo(St[0], SY(0.68)); x.lineTo(St[2], SY(0.68)); x.moveTo(SX(0.6), SY(0.68)); x.lineTo(SX(0.6), St[3]); x.moveTo(SX(-0.6), SY(0.68)); x.lineTo(SX(-0.6), St[3]); x.stroke();
    panels(St, 64, 0, 0.18); grime(St, 150, 0.07);
  });
  // nacelles (u around, v along: front at top)
  const Na = PRG.nac;
  clip(Na, () => {
    camo(Na, 0.6);
    const H = Na[3] - Na[1]; x.fillStyle = INK; x.fillRect(Na[0], Na[1], Na[2] - Na[0], H * 0.05);
    const gr = x.createLinearGradient(0, Na[1] + H * 0.7, 0, Na[3]); gr.addColorStop(0, "rgba(20,18,16,0)"); gr.addColorStop(1, "rgba(20,18,16,0.85)"); x.fillStyle = gr; x.fillRect(Na[0], Na[1] + H * 0.7, Na[2] - Na[0], H * 0.3);
    x.strokeStyle = "rgba(12,12,12,0.6)"; x.lineWidth = 2; x.beginPath(); for (const f of [0.18, 0.42, 0.66]) { x.moveTo(Na[0], Na[1] + H * f); x.lineTo(Na[2], Na[1] + H * f); } for (let k = 1; k < 4; k++) { const px = Na[0] + (Na[2] - Na[0]) * k / 4; x.moveTo(px, Na[1] + H * 0.18); x.lineTo(px, Na[1] + H * 0.66); } x.stroke();
    grime(Na, 250, 0.07);
  });
  // misc swatches
  const sw = (r, c) => { x.fillStyle = c; x.fillRect(r[0] - 6, r[1] - 4, r[2] - r[0] + 12, r[3] - r[1] + 8); };
  sw(PRG.dark, "#25272a"); sw(PRG.belly, GRAPH); clip(PRG.belly, () => { panels(PRG.belly, 48, 30, 0.25); grime(PRG.belly, 200, 0.06); });
  sw(PRG.red, "#ff3020"); sw(PRG.green, "#30ff60"); sw(PRG.white, "#ffffff");
  const B = PRG.blade; x.fillStyle = "#1f2123"; x.fillRect(B[0], B[1], B[2] - B[0], B[3] - B[1]); x.fillStyle = ORANGE; x.fillRect(B[0], B[1], B[2] - B[0], 18); x.fillStyle = "#f2efe6"; x.fillRect(B[0], B[1] + 18, B[2] - B[0], 5);
  const Rp = PRG.ramp; // ramp floor: ribbed treadplate, hazard edges, tie-down rails
  x.fillStyle = "#3a3c3e"; x.fillRect(Rp[0], Rp[1], Rp[2] - Rp[0], Rp[3] - Rp[1]);
  for (let py = Rp[1]; py < Rp[3]; py += 6) { x.fillStyle = "rgba(0,0,0,0.25)"; x.fillRect(Rp[0], py, Rp[2] - Rp[0], 2); }
  x.fillStyle = "#77797a"; for (const f of [0.3, 0.7]) x.fillRect(Rp[0] + (Rp[2] - Rp[0]) * f - 4, Rp[1], 8, Rp[3] - Rp[1]);
  for (const ex of [Rp[0], Rp[2] - 26]) for (let py = Rp[1]; py < Rp[3]; py += 24) { x.fillStyle = "#e2b21c"; x.fillRect(ex, py, 26, 12); x.fillStyle = "#141414"; x.fillRect(ex, py + 12, 26, 12); }
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = R.renderer ? Math.min(8, R.renderer.capabilities.getMaxAnisotropy()) : 4;
  return t;
}
// fictional Zone Nine emblem: graphite disc, broken orange "zone" ring, white Z9 monogram
function emblem(x, r) {
  x.fillStyle = "#26292c"; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
  x.strokeStyle = "#ff7a1f"; x.lineWidth = r * 0.16; for (let k = 0; k < 3; k++) { x.beginPath(); x.arc(0, 0, r * 0.82, k * 2.094 + 0.25, k * 2.094 + 1.85); x.stroke(); }
  x.fillStyle = "#f1ece0"; x.font = `900 ${Math.round(r * 0.9)}px Arial, Helvetica, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("Z9", 0, r * 0.05);
}
function planeDiscTex() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d"), m = 128;
  const g = x.createRadialGradient(m, m, 14, m, m, 127);
  g.addColorStop(0, "rgba(40,40,42,0)"); g.addColorStop(0.14, "rgba(40,40,42,0.32)"); g.addColorStop(0.75, "rgba(55,56,58,0.22)"); g.addColorStop(0.86, "rgba(255,130,40,0.35)"); g.addColorStop(0.93, "rgba(255,240,220,0.22)"); g.addColorStop(1, "rgba(60,60,60,0)");
  x.fillStyle = g; x.beginPath(); x.arc(m, m, 127, 0, 7); x.fill();
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; x.save(); x.translate(m, m); x.rotate(a); const gg = x.createLinearGradient(0, 0, 0, -120); gg.addColorStop(0, "rgba(25,25,25,0.0)"); gg.addColorStop(0.4, "rgba(25,25,25,0.12)"); gg.addColorStop(1, "rgba(25,25,25,0.0)"); x.fillStyle = gg; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 120, -Math.PI / 2 - 0.22, -Math.PI / 2 + 0.05); x.closePath(); x.fill(); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
}
function planeGlowTex() {
  const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.18, "rgba(255,255,255,0.85)"); g.addColorStop(0.45, "rgba(255,255,255,0.18)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

// ---- geometry (built once, shared by every plane instance)
function planeGeometry() {
  const zs = fusStations(), hull = new PGB(), dth = Math.PI * 2 / NR;
  const fusUV = (z, th) => pUV(PRG.fus, (FZ1 - z) / (FZ1 - FZ0), th / (Math.PI * 2));
  // fuselage shell (belly cut open where the ramp sits)
  const ring = [];
  for (const z of zs) { const s = fusSec(z), r = []; for (let k = 0; k <= NR; k++) { const th = k * dth, [px, py] = fusPt(s, th); r.push(hull.v(px, py, z, fusUV(z, th))); } ring.push(r); }
  const outH = (cx, cy, cz) => { const s = fusSec(cz); return [cx, cy - (s.top + s.bot) / 2, 0]; };
  for (let i = 0; i < zs.length - 1; i++) for (let k = 0; k < NR; k++) { if (inCut(zs[i], zs[i + 1], k)) continue; hull.quad(ring[i][k], ring[i][k + 1], ring[i + 1][k], ring[i + 1][k + 1], outH); }
  { const s = fusSec(FZ0), c = hull.v(0, (s.top + s.bot) / 2, FZ0 - 0.05, pAt(PRG.dark)), L = ring[ring.length - 1]; for (let k = 0; k < NR; k++) hull.tri(L[k], L[k + 1], c, [0, 0, -1]); }
  // wing: taper, slight sweep, dihedral; root buried in a dorsal fairing
  const wst = []; for (const s of [-22.5, -18, -13.5, -9, -4.5, 0, 4.5, 9, 13.5, 18, 22.5]) { const a = Math.abs(s) / 22.5; wst.push({ p: [s, wingY(s), 4.6 - 0.7 * a], c: 5.2 - 2.6 * a, t: 0.15 - 0.04 * a }); }
  pLoft(hull, wst, 1, (sf, f) => pUV(PRG.wing, sf, f));
  // horizontal stabilisers + fin + dorsal fillet
  const sst = []; for (const s of [-8.2, -4.1, 0, 4.1, 8.2]) { const a = Math.abs(s) / 8.2; sst.push({ p: [s, 2.45 + a * 0.12, -19.6 - 2.4 * a], c: 4.4 - 2.2 * a, t: 0.1 }); }
  pLoft(hull, sst, 1, (sf, f) => pUV(PRG.stab, sf, f));
  const fst = []; for (const y of [2.2, 4.3, 6.4, 8.5, 10.6]) { const a = (y - 2.2) / 8.4; fst.push({ p: [0, y, -16.8 - 3.8 * a], c: 7.4 - 3.8 * a, t: 0.12 }); }
  pLoft(hull, fst, 0, (sf, f, sd, q) => { const zf = (-16.8 - q[2]) / 7.4; return pUV(PRG.fin, sd > 0 ? zf : 1 - zf, 1 - (q[1] - 2.2) / 8.4); }, [false, true]);
  pLoft(hull, [{ p: [0, 2.0, -9.5], c: 7.4, t: 0.09 }, { p: [0, 3.0, -15.8], c: 1.4, t: 0.3 }], 0, () => pAt(PRG.dark), [false, true], 6);
  // fairings: wing root, landing-gear sponsons
  hull.add(new THREE.SphereGeometry(1, 20, 10).scale(1.9, 0.62, 5.6).translate(0, 2.62, 2.0), inRect(PRG.nac));
  for (const sx of [-1, 1]) hull.add(new THREE.SphereGeometry(1, 16, 10).scale(0.95, 0.9, 5.4).translate(sx * 2.25, -1.55, 0.8), inRect(PRG.belly));
  // engine nacelles, spinners, intakes, exhaust stubs
  const nacProf = [[0.05, -2.3], [0.35, -2.0], [0.62, -0.8], [0.84, 1.2], [0.86, 4.6], [0.78, 7.0], [0.64, 7.85], [0.52, 8.0]].map(([r, y]) => new THREE.Vector2(r, y));
  const spin = [[0.001, 9.35], [0.2, 9.15], [0.38, 8.75], [0.5, 8.3], [0.52, 8.05]].map(([r, y]) => new THREE.Vector2(r, y)).reverse();
  for (const ex of ENG) {
    const ny = wingY(ex) - 0.55, out = Math.sign(ex);
    hull.add(new THREE.LatheGeometry(nacProf, 18).rotateX(Math.PI / 2).translate(ex, ny, 0), inRect(PRG.nac));
    hull.add(new THREE.LatheGeometry(spin, 14).rotateX(Math.PI / 2).translate(ex, ny, 0), solid(PRG.orange));
    hull.add(new THREE.BoxGeometry(0.55, 0.4, 1.6).translate(ex, ny - 0.78, 6.4), solid(PRG.dark));
    hull.add(new THREE.CylinderGeometry(0.2, 0.17, 1.1, 8, 1, true).rotateX(Math.PI / 2).translate(ex + out * 0.62, ny + 0.38, -0.4), solid(PRG.dark));
  }
  // antennas, probes, nav-light lenses, tail-cone light
  const dk = solid(PRG.dark);
  hull.add(new THREE.BoxGeometry(0.06, 0.55, 0.45).translate(0, 0.27, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.35)).translate(0, 2.42, 7.2), dk);
  hull.add(new THREE.BoxGeometry(0.06, 0.45, 0.4).translate(0, 0.22, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.35)).translate(0, 2.55, -5.5), dk);
  hull.add(new THREE.BoxGeometry(0.06, 0.5, 0.4).translate(0, -0.25, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(0.35)).translate(0, -2.35, 5.0), dk);
  for (const sx of [-1, 1]) hull.add(new THREE.CylinderGeometry(0.035, 0.05, 1.1, 5).rotateX(Math.PI / 2).translate(sx * 1.05, 0.4, 15.6), dk);
  hull.add(new THREE.SphereGeometry(0.16, 8, 6).translate(22.55, wingY(22.5) + 0.05, 2.7), solid(PRG.red));
  hull.add(new THREE.SphereGeometry(0.16, 8, 6).translate(-22.55, wingY(22.5) + 0.05, 2.7), solid(PRG.green));
  hull.add(new THREE.SphereGeometry(0.14, 8, 6).translate(0, 10.72, -22.6), solid(PRG.white));
  hull.add(new THREE.SphereGeometry(0.16, 8, 6).scale(1, 0.6, 1).translate(0, 2.56, -2.5), solid(PRG.red));
  hull.add(new THREE.SphereGeometry(0.16, 8, 6).scale(1, 0.6, 1).translate(0, -2.42, 3.5), solid(PRG.red));
  const body = hull.build();

  // cargo ramp: the cut-out belly patch (outer skin keeps the livery), inner tread surface, edge faces. Pivot-local (hinge at origin).
  const rb = new PGB(), cz = zs.filter((z) => z <= RZ1 + 1e-6 && z >= RZ0 - 1e-6), [hx, hy, hz] = RAMP_HINGE;
  const ro = [], ri = [];
  cz.forEach((z, i) => { const s = fusSec(z), o = [], n = []; for (let k = CUTK0; k <= CUTK1; k++) { const th = k * dth, [px, py] = fusPt(s, th), [qx, qy] = fusPt(s, th, 0.92); o.push(rb.v(px - hx, py - hy, z - hz, fusUV(z, th))); n.push(rb.v(qx - hx, qy - hy, z - hz, pUV(PRG.ramp, (k - CUTK0) / (CUTK1 - CUTK0), i / (cz.length - 1)))); } ro.push(o); ri.push(n); });
  const rmid = (cx, cy, cz2) => { const s = fusSec(cz2 + hz); return [cx, cy + hy - (s.top + s.bot) / 2, 0]; };
  for (let i = 0; i < cz.length - 1; i++) for (let k = 0; k < CUTK1 - CUTK0; k++) { rb.quad(ro[i][k], ro[i][k + 1], ro[i + 1][k], ro[i + 1][k + 1], rmid); rb.quad(ri[i][k], ri[i][k + 1], ri[i + 1][k], ri[i + 1][k + 1], (a, b, c) => { const h = rmid(a, b, c); return [-h[0], -h[1], 0]; }); }
  const edge = (A, B, h) => { for (let j = 0; j < A.length - 1; j++) rb.quad(A[j], A[j + 1], B[j], B[j + 1], h); };
  const dkuv = pAt(PRG.dark), dup = (ids) => ids.map((id) => rb.v(rb.p[id * 3], rb.p[id * 3 + 1], rb.p[id * 3 + 2], dkuv));
  edge(dup(ro[0]), dup(ri[0]), [0, 0, 1]); edge(dup(ro[ro.length - 1]), dup(ri[ri.length - 1]), [0, 0, -1]);
  edge(dup(ro.map((r) => r[0])), dup(ri.map((r) => r[0])), [1, 0, 0]); edge(dup(ro.map((r) => r[r.length - 1])), dup(ri.map((r) => r[r.length - 1])), [-1, 0, 0]);
  const ramp = rb.build();

  // landing gear (shown on the parked plane)
  const gb = new PGB(), tire = solid(PRG.dark);
  for (const sx of [-1, 1]) for (const wz of [-0.6, 2.2]) { gb.add(new THREE.CylinderGeometry(0.62, 0.62, 0.42, 16).rotateZ(Math.PI / 2).translate(sx * 2.35, -2.78, wz), tire); gb.add(new THREE.BoxGeometry(0.16, 1.4, 0.16).translate(sx * 2.1, -2.1, wz), tire); }
  for (const sx of [-1, 1]) gb.add(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 14).rotateZ(Math.PI / 2).translate(sx * 0.26, -2.95, 12.0), tire);
  gb.add(new THREE.BoxGeometry(0.14, 1.1, 0.14).translate(0, -2.45, 12.0), tire);
  const gear = gb.build();

  // six-blade scimitar prop (one rotor; instanced as a mesh per engine)
  const pb = new PGB();
  for (let b = 0; b < 6; b++) {
    const bg = new THREE.BoxGeometry(0.36, 2.0, 0.07, 1, 6, 1).translate(0, 1.4, 0), p = bg.attributes.position, rot = b / 6 * Math.PI * 2;
    for (let k = 0; k < p.count; k++) {
      let px = p.getX(k), py = p.getY(k), pz = p.getZ(k); const f = (py - 0.4) / 2.0;
      px *= (1 - 0.5 * f) * (f < 0.08 ? 0.6 : 1); px += 0.28 * f * f; const tw = 0.95 - 0.75 * f, c = Math.cos(tw), s = Math.sin(tw); [px, pz] = [px * c - pz * s, px * s + pz * c];
      p.setXYZ(k, px * Math.cos(rot) - py * Math.sin(rot), px * Math.sin(rot) + py * Math.cos(rot), pz);
    }
    pb.add(bg, (u, v) => pUV(PRG.blade, u, 1 - v));
  }
  const blades = pb.build();

  // cargo bay interior: vertex colours with baked warm lamp light (MeshBasic, so it reads as lit from any angle)
  const ib = new PGB(true), lamps = [-15, -11, -7, -3, 1, 5], warm = [1.0, 0.8, 0.56];
  const bake = (hex, glow = 1) => { const a = new THREE.Color(hex); return (px, py, pz) => { let L = 0.3; for (const lz of lamps) { const d2 = px * px * 0.5 + (py - 1.85) * (py - 1.85) * 0.6 + (pz - lz) * (pz - lz); L += 1.6 / (1 + 0.25 * d2); } const day = pz < RZ1 ? Math.min(1, (RZ1 - pz) / 9) * 0.45 * (py < 0 ? 1 : 0.5) : 0; return [a.r * (L * warm[0] * glow + day * 0.85), a.g * (L * warm[1] * glow + day * 0.92), a.b * (L * warm[2] * glow + day)]; }; };
  const iz = [9.5]; for (const z of zs) if (z < 9.5 && z > RZ0 + 0.05) iz.push(z); iz.push(RZ0 + 0.1);
  const shellA = bake(0xa9a488), shellB = bake(0x8e8a72), irings = [];
  iz.forEach((z, i) => { const s = fusSec(z), r = []; for (let k = 0; k <= NR; k++) { const [px, py] = fusPt(s, k * dth, 0.93); r.push(ib.v(px, py, z, null, (i % 2 ? shellA : shellB)(px, py, z))); } irings.push(r); });
  for (let i = 0; i < iz.length - 1; i++) for (let k = 0; k < NR; k++) { if (inCut(iz[i], iz[i + 1], k)) continue; ib.quad(irings[i][k], irings[i][k + 1], irings[i + 1][k], irings[i + 1][k + 1]); }
  // bulkheads (front, rear of the tail cavity)
  const cap = (z, col) => { const s = fusSec(z), m = (s.top + s.bot) / 2, c = ib.v(0, m, z, null, col(0, m, z)); const r = []; for (let k = 0; k <= NR; k++) { const [px, py] = fusPt(s, k * dth, 0.93); r.push(ib.v(px, py, z, null, col(px, py, z))); } for (let k = 0; k < NR; k++) ib.tri(r[k], r[k + 1], c); };
  cap(9.5, bake(0x4a4a44)); cap(RZ0 + 0.1, bake(0x55544a));
  // sills: close the gap between outer skin and inner lining around the ramp opening
  const sill = bake(0x2c2c2a), ext = (z, k, sc) => { const [px, py] = fusPt(fusSec(z), k * dth, sc); return [px, py, z]; };
  for (const k of [CUTK0, CUTK1]) for (let i = 0; i < cz.length - 1; i++) { const a = ext(cz[i], k, 1), b = ext(cz[i + 1], k, 1), c = ext(cz[i], k, 0.93), d = ext(cz[i + 1], k, 0.93); const ids = [a, b, c, d].map((q) => ib.v(q[0], q[1], q[2], null, sill(...q))); ib.quad(ids[0], ids[1], ids[2], ids[3]); }
  for (const z of [RZ1, RZ0]) for (let k = CUTK0; k < CUTK1; k++) { const ids = [ext(z, k, 1), ext(z, k + 1, 1), ext(z, k, 0.93), ext(z, k + 1, 0.93)].map((q) => ib.v(q[0], q[1], q[2], null, sill(...q))); ib.quad(ids[0], ids[1], ids[2], ids[3]); }
  const box = (w, h, d, px, py, pz, hex, glow) => ib.add(new THREE.BoxGeometry(w, h, d).translate(px, py, pz), bake(hex, glow));
  box(3.0, 0.3, 17.5, 0, -2.2, 0.75, 0x3c3d3e);
  for (const rx of [-1.0, 1.0]) box(0.14, 0.06, 17.5, rx, -2.03, 0.75, 0x9a9c9e);
  for (const sx of [-1, 1]) {
    box(0.55, 0.08, 15, sx * 1.9, -1.35, 0.5, 0xd0531c); box(0.06, 0.9, 15, sx * 2.18, -0.75, 0.5, 0xc24a17);
    for (let z = -6.5; z <= 7.5; z += 1.75) box(0.06, 0.7, 0.06, sx * 1.75, -1.7, z, 0x2a2a2a);
    box(0.05, 0.05, 25, sx * 0.75, 1.95, -3.5, 0x1d1d1d);
  }
  for (const [cx, czz, h] of [[0, 6.5, 1.3], [0, 4.6, 1.1], [0.2, 2.8, 0.9]]) { box(1.9, h, 1.6, cx, -2.05 + h / 2, czz, 0x5d6347); box(1.96, 0.08, 0.12, cx, -2.05 + h * 0.6, czz, 0xd8a23a); box(0.12, 0.08, 1.66, cx, -2.05 + h + 0.02, czz, 0xd8a23a); }
  for (const lz of lamps) ib.add(new THREE.BoxGeometry(0.5, 0.06, 1.1).translate(0, 2.05, lz), () => [2.6, 2.0, 1.35]);
  const interior = ib.build();
  // jump light housings (lit separately, per plane) on both walls at the ramp hinge + one over the opening
  const jb = new PGB(true), jc = () => [1, 1, 1];
  for (const sx of [-1, 1]) jb.add(new THREE.BoxGeometry(0.12, 0.42, 0.42).translate(sx * 2.08, 0.4, RZ1 - 0.6), jc);
  jb.add(new THREE.BoxGeometry(1.3, 0.16, 0.12).translate(0, -0.6, RZ0 - 0.05), jc); // under the tail edge, visible from behind
  const jump = jb.build();
  return { body, ramp, gear, blades, interior, jump, disc: new THREE.CircleGeometry(2.45, 40) };
}

const PL_NAV = [[22.6, 3.6, 2.7], [-22.6, 3.6, 2.7], [0, 10.75, -22.6], [0, 2.05, -24.35], [0, 2.62, -2.5], [0, -2.5, 3.5], [0, -0.62, RZ0 - 0.2], [22.6, 3.6, 1.9], [-22.6, 3.6, 1.9]];
export function makePlaneMesh() {
  if (!PL.geo) {
    PL.geo = planeGeometry(); PL.atlas = planeAtlas(); PL.disc = planeDiscTex(); PL.glow = planeGlowTex();
    PL.hullMat = new THREE.MeshStandardMaterial({ map: PL.atlas, roughness: 0.72, metalness: 0.06 });
    PL.inMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    PL.spillGeo = new THREE.PlaneGeometry(4.2, 3.2).rotateY(Math.PI).translate(0, -1.7, RZ0 - 0.4);
    PL.spillMat = new THREE.MeshBasicMaterial({ map: PL.glow, color: new THREE.Color(1.0, 0.62, 0.3).multiplyScalar(0.45), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    PL.discMat = new THREE.MeshBasicMaterial({ map: PL.disc, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.9 });
  }
  const G = PL.geo, g = new THREE.Group(); g.rotation.order = "YXZ";
  const body = new THREE.Mesh(G.body, PL.hullMat); body.castShadow = true; body.receiveShadow = false; g.add(body); // no self-shadowing: it only produced acne
  g.add(new THREE.Mesh(G.interior, PL.inMat));
  const jumpMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.18, 0.12) }); g.add(new THREE.Mesh(G.jump, jumpMat));
  const pivot = new THREE.Group(); pivot.position.set(...RAMP_HINGE); const ramp = new THREE.Mesh(G.ramp, PL.hullMat); ramp.castShadow = true; pivot.add(ramp); g.add(pivot);
  const spill = new THREE.Mesh(PL.spillGeo, PL.spillMat); spill.renderOrder = 3; spill.visible = false; g.add(spill); // warm light spilling out of the open bay
  const gear = new THREE.Mesh(G.gear, PL.hullMat); gear.castShadow = true; g.add(gear);
  g.props = [];
  for (const ex of ENG) {
    const pr = new THREE.Group(); pr.position.set(ex, wingY(ex) - 0.55, 8.12); pr.rotation.z = Math.abs(ex) * 0.37;
    const bl = new THREE.Mesh(G.blades, PL.hullMat); bl.castShadow = true; const dc = new THREE.Mesh(G.disc, PL.discMat); dc.position.z = 0.02; dc.visible = false; dc.renderOrder = 2;
    pr.add(bl, dc); pr.userData = { blades: bl, disc: dc }; g.add(pr); g.props.push(pr);
  }
  // nav / anti-collision / jump-light glows: one Points draw, colours animated
  const npos = []; for (const p of PL_NAV) npos.push(p[0], p[1], p[2]);
  const ng = new THREE.BufferGeometry(); ng.setAttribute("position", new THREE.Float32BufferAttribute(npos, 3)); ng.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(PL_NAV.length * 3), 3));
  const nav = new THREE.Points(ng, new THREE.PointsMaterial({ size: 2.6, map: PL.glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  nav.frustumCulled = false; nav.renderOrder = 3; g.add(nav);
  Object.assign(g.userData, { time: Math.random() * 50, spin: 0, ramp: 0, rampPivot: pivot, gear, spill, jumpMat, nav, trail: null, roll: 0, pitchW: 0, bob: 0 });
  return g;
}

// ---- per-frame animation. opts: { jump: bool (green light), ramp: 0..1 target, spin: rad/s, bank: rad, gear: bool, trails: bool }
const _pv = new THREE.Vector3(), _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _ps = new THREE.Vector3(), _pd = new THREE.Vector3();
const TR_SI = 0.05, TR_N = 46;
const TR_KIND = { tip: { life: 0.85, w0: 0.1, w1: 0.8, a: 0.16, c: [1, 1, 1], drift: [0.5, -0.7, 0] }, exh: { life: 0.9, w0: 0.35, w1: 2.6, a: 0.09, c: [0.42, 0.42, 0.4], drift: [0.25, 0.6, 0] } };
function planeTrail(g) {
  const em = [{ p: [22.7, wingY(22.5), 1.4], k: TR_KIND.tip, sx: 1 }, { p: [-22.7, wingY(22.5), 1.4], k: TR_KIND.tip, sx: -1 }];
  for (const ex of ENG) em.push({ p: [ex + Math.sign(ex) * 0.62, wingY(ex) - 0.17, -0.95], k: TR_KIND.exh, sx: Math.sign(ex) });
  const NV = em.length * TR_N * 2, geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NV * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(NV * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const idx = []; for (let e = 0; e < em.length; e++) for (let i = 0; i < TR_N - 1; i++) { const b = (e * TR_N + i) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.matrixAutoUpdate = false;
  for (const e of em) { e.s = []; e.acc = 0; }
  return { mesh, em };
}
export function updatePlaneMesh(g, dt, o = {}) {
  const ud = g.userData; dt = Math.min(Math.max(dt, 0), 0.1); ud.time += dt; const t = ud.time;
  // flight wobble: slow bank/pitch drift + light turbulence + bob
  const roll = (o.bank || 0) + 0.03 * Math.sin(t * 0.41) + 0.012 * Math.sin(t * 1.73 + 1.3) + 0.005 * Math.sin(t * 4.1 + 0.4);
  const pitch = 0.011 * Math.sin(t * 0.53 + 2.0) + 0.004 * Math.sin(t * 2.3) + 0.002 * Math.sin(t * 6.1);
  const bob = 0.4 * Math.sin(t * 0.61) + 0.14 * Math.sin(t * 1.93 + 0.7) + 0.05 * Math.sin(t * 5.3);
  g.rotation.order = "YXZ"; g.rotation.x = pitch; g.rotation.z = roll; g.position.y += bob;
  ud.roll = roll; ud.pitchW = pitch; ud.bob = bob;
  // props: real blades when slow, blurred discs at speed
  const sp = o.spin ?? 42; ud.spin += (sp - ud.spin) * Math.min(1, dt * 0.9);
  const blur = clamp((ud.spin - 10) / 10, 0, 1); PL.discMat.opacity = 0.9 * blur;
  for (const pr of g.props) { pr.rotation.z += dt * ud.spin; pr.userData.blades.visible = blur < 1; pr.userData.disc.visible = blur > 0; }
  // ramp
  const rt = o.ramp ?? 1; ud.ramp += clamp(rt - ud.ramp, -dt * 0.4, dt * 0.4); const re = ud.ramp * ud.ramp * (3 - 2 * ud.ramp);
  ud.rampPivot.rotation.x = RAMP_OPEN * re + Math.sin(t * 2.7) * 0.004 * re;
  ud.gear.visible = !!o.gear; ud.spill.visible = ud.ramp > 0.25;
  // jump light + nav lights
  const ok = !!o.jump; ud.jumpMat.color.setRGB(ok ? 0.25 : 2.6, ok ? 2.4 : 0.16, ok ? 0.55 : 0.1);
  const col = ud.nav.geometry.attributes.color, a = col.array, ph = t % 1.3, strobe = ph < 0.05 || (ph > 0.15 && ph < 0.2) ? 1 : 0, bcn = (t * 1.1) % 1 < 0.14 ? 1 : 0, bcn2 = (t * 1.1 + 0.5) % 1 < 0.14 ? 1 : 0;
  const L = [[1.0, 0.12, 0.08], [0.1, 1.0, 0.25], [strobe * 1.6, strobe * 1.6, strobe * 1.6], [0.3, 0.3, 0.28], [bcn * 1.3, bcn * 0.12, 0], [bcn2 * 1.3, bcn2 * 0.12, 0], ok ? [0.15, 1.0, 0.3] : [1.0, 0.1, 0.05], [strobe, strobe, strobe], [strobe, strobe, strobe]];
  for (let i = 0; i < L.length; i++) { a[i * 3] = L[i][0]; a[i * 3 + 1] = L[i][1]; a[i * 3 + 2] = L[i][2]; } col.needsUpdate = true;
  // wingtip vortices + faint exhaust smoke (world-space ribbons)
  if (o.trails === false || !g.parent) { if (ud.trail) ud.trail.mesh.visible = false; return; }
  if (!ud.trail) { ud.trail = planeTrail(g); }
  const T = ud.trail; if (T.mesh.parent !== g.parent) g.parent.add(T.mesh);
  T.mesh.visible = g.visible; if (!g.visible) return;
  g.updateMatrixWorld(true);
  const hi = R.quality === "high", cam = R.camera, pos = T.mesh.geometry.attributes.position.array, cl = T.mesh.geometry.attributes.color.array;
  T.em.forEach((e, ei) => {
    const K = e.k, on = hi || K === TR_KIND.tip;
    _pv.set(e.p[0], e.p[1], e.p[2]).applyMatrix4(g.matrixWorld);
    if (e.s.length && _pv.distanceToSquared(_pa.set(e.s[0][0], e.s[0][1], e.s[0][2])) > 80 * 80) e.s.length = 0; // teleported
    for (const s of e.s) { s[0] += s[3] * dt; s[1] += s[4] * dt; s[2] += s[5] * dt; s[6] += dt; }
    while (e.s.length && e.s[e.s.length - 1][6] > K.life) e.s.pop();
    e.acc += dt; if (e.acc >= TR_SI) { e.acc = 0; _pd.set(K.drift[0] * e.sx + (Math.random() - 0.5) * 0.3, K.drift[1] + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3).applyQuaternion(g.quaternion); e.s.unshift([_pv.x, _pv.y, _pv.z, _pd.x, _pd.y, _pd.z, 0]); if (e.s.length > TR_N - 1) e.s.pop(); }
    const base = ei * TR_N;
    for (let i = 0; i < TR_N; i++) {
      const s = i === 0 ? null : e.s[Math.min(i - 1, e.s.length - 1)], valid = i === 0 || i - 1 < e.s.length;
      const px = s ? s[0] : _pv.x, py = s ? s[1] : _pv.y, pz = s ? s[2] : _pv.z, age = s ? s[6] / K.life : 0;
      const n1 = i === 0 ? null : (i - 2 >= 0 ? e.s[Math.min(i - 2, e.s.length - 1)] : null), n2 = e.s[Math.min(i, e.s.length - 1)];
      if (n1) _pa.set(n1[0], n1[1], n1[2]); else _pa.copy(_pv); if (n2) _pb.set(n2[0], n2[1], n2[2]); else _pb.set(px, py, pz - 1);
      _ps.subVectors(_pa, _pb); _pd.set(px - cam.position.x, py - cam.position.y, pz - cam.position.z); _ps.cross(_pd); const ln = _ps.length() || 1;
      const w = (K.w0 + (K.w1 - K.w0) * age) * 0.5 / ln; _ps.multiplyScalar(w);
      const v = (base + i) * 2;
      pos[v * 3] = px + _ps.x; pos[v * 3 + 1] = py + _ps.y; pos[v * 3 + 2] = pz + _ps.z; pos[v * 3 + 3] = px - _ps.x; pos[v * 3 + 4] = py - _ps.y; pos[v * 3 + 5] = pz - _ps.z;
      const al = on && valid && e.s.length > 1 ? K.a * Math.pow(1 - Math.min(1, age), 1.6) * Math.min(1, i / 3) : 0;
      for (let j = 0; j < 2; j++) { const c = (v + j) * 4; cl[c] = K.c[0]; cl[c + 1] = K.c[1]; cl[c + 2] = K.c[2]; cl[c + 3] = al; }
    }
  });
  T.mesh.geometry.attributes.position.needsUpdate = true; T.mesh.geometry.attributes.color.needsUpdate = true;
}

// ---- riding camera: orbit behind/around the plane (mouse look), gentle sway with the airframe, sees the open ramp + island
export function planeCamera(cam, P, g, yaw, pitch, dt) {
  const ud = g.userData, t = ud.time || 0, D = 40;
  const e = clamp(-0.08 - pitch * 0.95, -0.3, 1.3), ce = Math.cos(e);
  const swx = Math.sin(t * 0.29) * 1.3 + Math.sin(t * 0.83 + 1) * 0.4, swy = Math.sin(t * 0.43 + 1) * 0.7;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  cam.position.set(P.x + fx * ce * D + fz * swx, P.y + (ud.bob || 0) * 0.7 - 3.5 + Math.sin(e) * D + swy, P.z + fz * ce * D - fx * swx);
  cam.up.set(0, 1, 0);
  cam.lookAt(P.x - fx * 6, P.y - 5 - Math.max(0, e - 0.1) * 10 + (ud.bob || 0) * 0.5, P.z - fz * 6);
  cam.rotateZ(-(ud.roll || 0) * 0.4);
}

// ---------------------------------------------------------------------------------------------
// loot meshes
const smallGeo = {}, smallMat = {};
function small(kind) {
  if (smallGeo[kind]) return [smallGeo[kind], smallMat[kind]];
  let g, m;
  if (kind === "plate") { g = new THREE.BoxGeometry(0.32, 0.04, 0.42).translate(0, 0.03, 0); m = new THREE.MeshStandardMaterial({ color: 0x4f6a7a, roughness: 0.5, metalness: 0.3 }); }
  else if (kind === "bandage") { g = new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10).rotateZ(Math.PI / 2).translate(0, 0.07, 0); m = new THREE.MeshStandardMaterial({ color: 0xe8e4da }); }
  else if (kind === "medkit") { g = new THREE.BoxGeometry(0.36, 0.18, 0.26).translate(0, 0.09, 0); m = new THREE.MeshStandardMaterial({ map: TX.medkit || (TX.medkit = medTex()), roughness: 0.6 }); }
  else if (kind === "frag") { g = new THREE.SphereGeometry(0.07, 10, 8).scale(1, 1.3, 1).translate(0, 0.09, 0); m = new THREE.MeshStandardMaterial({ color: 0x4f5a32, roughness: 0.5 }); }
  else if (kind === "smoke") { g = new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10).translate(0, 0.1, 0); m = new THREE.MeshStandardMaterial({ color: 0x9aa4a8, roughness: 0.5 }); }
  else if (kind === "cash") { g = new THREE.BoxGeometry(0.28, 0.07, 0.14).translate(0, 0.04, 0); m = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.65, emissive: 0x0b2a14 }); }
  else if (kind === "gasmask") { g = new THREE.SphereGeometry(0.12, 10, 8).scale(1, 0.9, 1.15).translate(0, 0.12, 0); m = new THREE.MeshStandardMaterial({ color: 0x22333b, roughness: 0.4, metalness: 0.4, emissive: 0x0a2536 }); }
  else if (kind === "selfrev") { g = new THREE.CylinderGeometry(0.05, 0.05, 0.28, 10).rotateZ(Math.PI / 2).translate(0, 0.06, 0); m = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.4, emissive: 0x3b2c00 }); }
  else if (kind === "pickle") { g = new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.07, 0.22, 4, 10).rotateZ(1.3).translate(0, 0.1, 0) : new THREE.SphereGeometry(0.1, 10, 8); m = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.25, emissive: 0x6a4a00 }); }
  else if (kind === "stim") {
    const barrel = new THREE.CylinderGeometry(0.03, 0.03, 0.24, 12).rotateZ(Math.PI / 2).translate(0, 0.055, 0);
    const grip = new THREE.CylinderGeometry(0.036, 0.036, 0.11, 12).rotateZ(Math.PI / 2).translate(-0.04, 0.055, 0);
    const tip = new THREE.CylinderGeometry(0.011, 0.025, 0.06, 10).rotateZ(-Math.PI / 2).translate(0.145, 0.055, 0);
    g = mergeBufferGeometries([barrel, grip, tip], true);
    m = [
      new THREE.MeshStandardMaterial({ color: 0xd8dee6, metalness: 0.72, roughness: 0.28 }),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.42, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0x84cc16, emissive: 0x4ade80, emissiveIntensity: 1.4, roughness: 0.25 })
    ];
  }
  else if (kind === "keycard") {
    const card = new THREE.BoxGeometry(0.28, 0.024, 0.18).translate(0, 0.032, 0);
    const stripe = new THREE.BoxGeometry(0.282, 0.008, 0.038).translate(0, 0.043, -0.045);
    const chip = new THREE.BoxGeometry(0.055, 0.008, 0.045).translate(-0.075, 0.043, 0.025);
    g = mergeBufferGeometries([card, stripe, chip], true);
    m = [
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.65, emissive: 0x78350f, emissiveIntensity: 0.45 }),
      new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.35, metalness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.2, metalness: 0.85, emissive: 0x854d0e, emissiveIntensity: 0.6 })
    ];
  }
  else { g = new THREE.BoxGeometry(0.26, 0.16, 0.16).translate(0, 0.08, 0); m = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.6 }); }
  smallGeo[kind] = g; smallMat[kind] = m; return [g, m];
}
function medTex() { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); x.fillStyle = "#c33a2e"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#f2efe6"; x.fillRect(26, 12, 12, 40); x.fillRect(12, 26, 40, 12); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; }
const ammoMats = {};
let ringGeo = null; const ringMats = {};
export function makeItemMesh(it) {
  const g = new THREE.Group();
  if (it.k === "weapon") { const gun = makeGun(it.w, 1.0, it.camo || "standard"); gun.rotation.set(0, 0, Math.PI / 2); gun.position.y = 0.06; const holder = new THREE.Group(); holder.add(gun); holder.rotation.y = (it.id * 1.7) % 6.28; g.add(holder); }
  else if (it.k === "ammo") { const [geo] = small("ammo"); const m = ammoMats[it.a] || (ammoMats[it.a] = new THREE.MeshStandardMaterial({ color: new THREE.Color(AMMO[it.a].col).multiplyScalar(0.7), roughness: 0.6 })); const a = new THREE.Mesh(geo, m); const b = new THREE.Mesh(geo, m); b.position.set(0.05, 0.16, 0.02); b.rotation.y = 0.4; g.add(a, b); }
  else { const [geo, m] = small(it.k); const mesh = new THREE.Mesh(geo, m); g.add(mesh); }
  // rarity / type glow ring
  const col = it.k === "weapon" ? RARITY[it.r || 0].col : it.k === "ammo" ? AMMO[it.a].col : ITEMS[it.k] ? ITEMS[it.k].col : (it.k === "keycard" ? "#fbbf24" : "#ffffff");
  if (!ringGeo) ringGeo = new THREE.RingGeometry(0.35, 0.5, 24).rotateX(-Math.PI / 2);
  const rm = ringMats[col] || (ringMats[col] = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.6), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  const ring = new THREE.Mesh(ringGeo, rm); ring.position.y = 0.03; g.add(ring);
  if (it.k === "weapon" && (it.r || 0) >= 3) { const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 3, 8, 1, true).translate(0, 1.5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.4), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })); g.add(beam); }
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  g.position.set(it.x, it.y + 0.1, it.z);
  return g;
}
let crateGeo = null, crateMat = null, lidGeo = null, crateGlowGeo = null, crateGlowMat = null;
export function makeCrateMesh(c) {
  if (!crateGeo) {
    crateGeo = new THREE.BoxGeometry(1.1, 0.6, 0.7).translate(0, 0.3, 0);
    lidGeo = new THREE.BoxGeometry(1.14, 0.1, 0.74).translate(0, 0.05, 0.37);
    crateMat = new THREE.MeshStandardMaterial({ map: TX.crate, roughness: 0.7, metalness: 0.2 });
    crateGlowGeo = mergeBufferGeometries([
      new THREE.RingGeometry(0.62, 0.82, 24).rotateX(-Math.PI / 2).translate(0, 0.035, 0).toNonIndexed(),
      new THREE.BoxGeometry(0.86, 0.045, 0.03).translate(0, 0.57, 0.36).toNonIndexed()
    ]);
    crateGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  }
  const g = new THREE.Group(); const b = new THREE.Mesh(crateGeo, crateMat); b.castShadow = b.receiveShadow = true; g.add(b);
  const lid = new THREE.Mesh(lidGeo, crateMat); lid.position.set(0, 0.6, -0.37); lid.castShadow = true; g.add(lid); g.userData.lid = lid;
  const glow = new THREE.Mesh(crateGlowGeo, crateGlowMat); glow.visible = !c.open; g.add(glow); g.userData.glow = glow;
  g.position.set(c.x, c.y, c.z); g.rotation.y = (c.id * 2.3) % 6.28;
  return g;
}
export function makeGrenadeMesh(k) { const [geo, m] = small(k); const mesh = new THREE.Mesh(geo, m); return mesh; }

// ---------------------------------------------------------------------------------------------
// Warzone 3D props: Drivable Vehicles, Buy Stations, Contract Tablets, Loadout Drops, Strike Jets
export function makeVehicleMesh(kind) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.85, metalness: 0.2 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x8c9094, roughness: 0.35, metalness: 0.75 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x5c7c92, roughness: 0.12, metalness: 0.6, transparent: true, opacity: 0.62 });
  const head = new THREE.MeshBasicMaterial({ color: 0xfff4c8 });
  const tail = new THREE.MeshBasicMaterial({ color: 0xe53935 });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rx) m.rotation.x = rx; body.add(m); return m; };
  const wheels = [], frontWheels = [];
  const addWheel = (x, y, z, r, w, front = false) => {
    const wg = new THREE.Group();
    wg.rotation.order = "YXZ";
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2), dark);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 10).rotateZ(Math.PI / 2), rim);
    wg.add(tire, hub); wg.position.set(x, y, z); g.add(wg); wheels.push(wg);
    if (front) frontWheels.push(wg);
  };
  if (kind === "atv") {
    const bodyM = new THREE.MeshStandardMaterial({ color: 0x8f7a54, roughness: 0.55, metalness: 0.25 });
    add(new THREE.BoxGeometry(1.15, 0.44, 2.05), bodyM, 0, 0.62, 0);
    add(new THREE.BoxGeometry(0.6, 0.22, 0.88), dark, 0, 0.92, 0.2);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6).rotateZ(Math.PI / 2), dark, 0, 1.08, -0.58);
    for (const sx of [-0.62, 0.62]) for (const sz of [-0.72, 0.72]) addWheel(sx, 0.34, sz, 0.34, 0.28, sz < 0);
    for (const sx of [-0.36, 0.36]) add(new THREE.BoxGeometry(0.18, 0.1, 0.06), head, sx, 0.74, -1.03);
  } else if (kind === "dilly") {
    // Dilly's iconic red convertible (Los Pepinos crossover!)
    const paint = new THREE.MeshStandardMaterial({ color: 0xd12626, roughness: 0.28, metalness: 0.55 });
    const leather = new THREE.MeshStandardMaterial({ color: 0xc29c6b, roughness: 0.8 });
    add(new THREE.BoxGeometry(1.92, 0.58, 4.35), paint, 0, 0.64, 0);
    add(new THREE.BoxGeometry(1.62, 0.16, 1.55), dark, 0, 0.88, 0.15); // dark cabin floor
    for (const sx of [-0.4, 0.4]) add(new THREE.BoxGeometry(0.56, 0.52, 0.16), leather, sx, 1.06, 0.58, -0.15); // bucket seatbacks
    add(new THREE.BoxGeometry(1.74, 0.48, 0.08), glass, 0, 1.14, -0.68, 0.45);
    add(new THREE.BoxGeometry(1.72, 0.08, 0.34), paint, 0, 1.04, 1.98); // spoiler
    for (const sx of [-0.94, 0.94]) for (const sz of [-1.36, 1.36]) addWheel(sx, 0.36, sz, 0.36, 0.28, sz < 0);
    for (const sx of [-0.68, 0.68]) {
      add(new THREE.BoxGeometry(0.32, 0.14, 0.08), head, sx, 0.68, -2.18);
      add(new THREE.BoxGeometry(0.36, 0.14, 0.08), tail, sx, 0.72, 2.18);
    }
  } else if (kind === "boat") {
    // small fictional harbor patrol skiff: V hull with a pointed bow, deck, helm console, windscreen, outboard, rails
    const hullM = new THREE.MeshStandardMaterial({ color: 0x30475e, roughness: 0.5, metalness: 0.2 });
    const deckM = new THREE.MeshStandardMaterial({ color: 0x7d786b, roughness: 0.9 });
    const trimM = new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.45, metalness: 0.15 });
    const hull = new THREE.BoxGeometry(2.3, 1.0, 6.4, 2, 2, 8), hp = hull.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
      const bow = Math.max(0, (-z - 1.0) / 2.2);           // 0 aft .. 1 at the stem
      x *= 1 - 0.92 * Math.pow(bow, 1.4);                    // taper to a point
      if (y < 0) x *= 0.32;                                   // V bottom (keel)
      if (y < 0) y += bow * 0.45;                             // bow rises out of the water
      if (y > 0) y += bow * 0.22;                             // sheer line
      hp.setXYZ(i, x, y, z);
    }
    hull.computeVertexNormals();
    add(hull, hullM, 0, 0.35, 0);
    add(new THREE.BoxGeometry(1.8, 0.06, 4.0), deckM, 0, 0.88, 1.05); // aft deck
    add(new THREE.BoxGeometry(0.9, 0.8, 0.7), trimM, 0, 1.3, -0.45); // helm console
    add(new THREE.BoxGeometry(1.1, 0.45, 0.06), glass, 0, 1.88, -0.78, -0.35); // windscreen
    add(new THREE.BoxGeometry(0.38, 0.8, 0.38), new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.4, metalness: 0.3 }), 0, 0.75, 3.32); // outboard motor
    const rail = new THREE.TorusGeometry(0.95, 0.035, 4, 18, Math.PI).rotateX(-Math.PI / 2).scale(1, 1, 1.6);
    add(rail, rim, 0, 1.25, -1.2); // bow rail
    const nav = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
    add(new THREE.BoxGeometry(0.12, 0.12, 0.12), nav, 0, 1.68, -0.42); // mast light
  } else {
    // Tactical 4x4 SUV
    const bodyM = new THREE.MeshStandardMaterial({ color: 0x4b533b, roughness: 0.65, metalness: 0.25 });
    add(new THREE.BoxGeometry(2.06, 0.74, 4.45), bodyM, 0, 0.78, 0);
    add(new THREE.BoxGeometry(1.88, 0.72, 2.35), bodyM, 0, 1.48, 0.28);
    add(new THREE.BoxGeometry(1.92, 0.56, 2.15), glass, 0, 1.46, 0.26);
    add(new THREE.BoxGeometry(1.7, 0.1, 2.0), dark, 0, 1.88, 0.28); // roof rack
    add(new THREE.BoxGeometry(2.08, 0.24, 0.22), dark, 0, 0.64, -2.26); // bullbar
    for (const sx of [-1.02, 1.02]) for (const sz of [-1.42, 1.42]) addWheel(sx, 0.44, sz, 0.44, 0.34, sz < 0);
    for (const sx of [-0.72, 0.72]) {
      add(new THREE.BoxGeometry(0.3, 0.16, 0.08), head, sx, 0.86, -2.24);
      add(new THREE.BoxGeometry(0.28, 0.18, 0.08), tail, sx, 0.9, 2.24);
    }
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.wheels = wheels;
  g.userData.frontWheels = frontWheels;
  g.userData.body = body;
  return g;
}

export function makeBuyStationMesh(bs) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.15, 0.8), new THREE.MeshStandardMaterial({ color: 0x263122, roughness: 0.55, metalness: 0.4 }));
  base.position.y = 0.575; base.castShadow = base.receiveShadow = true; g.add(base);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.48, 0.08), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
  screen.position.set(0, 1.12, 0.34); screen.rotation.x = -0.35; g.add(screen);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0x333834, metalness: 0.6 }));
  pole.position.set(0.48, 1.8, -0.25); g.add(pole);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
  beacon.position.set(0.48, 2.95, -0.25); g.add(beacon);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  ring.position.y = 0.05; g.add(ring);
  g.position.set(bs.x, bs.y, bs.z);
  g.userData.beacon = beacon;
  return g;
}

export function makeContractMesh(ct) {
  const col = ct.kind === "bounty" ? 0xffd166 : ct.kind === "scavenger" ? 0xfb923c : 0x38bdf8;
  const g = new THREE.Group();
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.45), new THREE.MeshStandardMaterial({ color: 0x2a2d24, roughness: 0.7 }));
  stand.position.y = 0.375; stand.castShadow = true; g.add(stand);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.32), new THREE.MeshBasicMaterial({ color: col }));
  tab.position.set(0, 0.8, 0); tab.rotation.x = 0.25; g.add(tab);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 3.8, 8, 1, true).translate(0, 1.9, 0), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(beam);
  g.position.set(ct.x, ct.y, ct.z);
  return g;
}

export function makeLoadoutDropMesh(d) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.1), new THREE.MeshStandardMaterial({ color: 0x384232, roughness: 0.5, metalness: 0.45 }));
  box.position.y = 0.55; box.castShadow = box.receiveShadow = true; g.add(box);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.16, 1.14), new THREE.MeshBasicMaterial({ color: 0xffb52e }));
  stripe.position.y = 0.6; g.add(stripe);
  const chute = makeChute(); chute.position.y = 0.8; g.add(chute);
  g.userData.chute = chute;
  g.position.set(d.x, d.y, d.z);
  return g;
}

export function makeStrikeJetMesh() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.4, metalness: 0.65 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xff9440 });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(new THREE.ConeGeometry(0.7, 9.5, 8).rotateX(Math.PI / 2), mat, 0, 0, 0);
  add(new THREE.BoxGeometry(10.5, 0.16, 2.4), mat, 0, 0, -0.5);
  add(new THREE.BoxGeometry(0.18, 2.1, 1.6), mat, -0.7, 0.9, -3.5);
  add(new THREE.BoxGeometry(0.18, 2.1, 1.6), mat, 0.7, 0.9, -3.5);
  add(new THREE.SphereGeometry(0.48, 8, 6), glow, 0, 0, -4.8);
  return g;
}

export function makeChopperMesh() {
  const g = new THREE.Group();
  g.rotation.order = "YXZ";
  const olive = new THREE.MeshStandardMaterial({ color: 0x4b533b, roughness: 0.72, metalness: 0.18 });
  const charcoal = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.62, metalness: 0.42 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.45, metalness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2a3b47, roughness: 0.12, metalness: 0.65, transparent: true, opacity: 0.72 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x5c6644, roughness: 0.65, metalness: 0.2 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xffb52e, roughness: 0.4, metalness: 0.2 });
  const tipMat = new THREE.MeshBasicMaterial({ color: 0xff7a45 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xffb52e, emissive: 0xffa000, emissiveIntensity: 2.4, roughness: 0.2 });
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = g) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    if (rx || ry || rz) o.rotation.set(rx, ry, rz);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  // armored fuselage + dorsal spine + nose cone
  add(new THREE.BoxGeometry(2.1, 1.85, 5.2), olive, 0, 0.25, 0);
  add(new THREE.BoxGeometry(1.45, 0.65, 4.1), charcoal, 0, 1.35, -0.35);
  add(new THREE.BoxGeometry(2.2, 0.35, 4.8), charcoal, 0, -0.58, 0);
  add(new THREE.CylinderGeometry(0.5, 1.05, 1.75, 8).rotateX(Math.PI / 2), olive, 0, -0.08, 3.25);
  // tapered cockpit windshield
  add(new THREE.BoxGeometry(1.75, 0.92, 1.75), glass, 0, 0.65, 2.35, 0.42, 0, 0);
  add(new THREE.BoxGeometry(1.88, 0.18, 1.85), charcoal, 0, 0.25, 2.55, 0.18, 0, 0);
  // twin turbine engine pods
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.4, 0.45, 2.7, 10).rotateX(Math.PI / 2), charcoal, sx * 1.12, 1.32, -0.45);
    add(new THREE.CylinderGeometry(0.32, 0.36, 0.22, 10).rotateX(Math.PI / 2), darkMetal, sx * 1.12, 1.32, 0.92);
    add(new THREE.CylinderGeometry(0.28, 0.34, 0.45, 10).rotateX(Math.PI / 2), darkMetal, sx * 1.12, 1.32, -1.9);
  }
  // stub pylons + landing skids
  add(new THREE.BoxGeometry(4.4, 0.16, 0.9), olive, 0, 0.25, 0.3);
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.06, 0.06, 4.7, 8).rotateX(Math.PI / 2), darkMetal, sx * 1.15, -1.35, 0.1);
    for (const sz of [-1.2, 1.2]) {
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.85, 6), darkMetal, sx * 0.98, -0.98, sz, 0, 0, sx * 0.35);
    }
  }
  // tail boom + stabilizer fins + vertical fin
  add(new THREE.CylinderGeometry(0.24, 0.48, 5.4, 8).rotateX(Math.PI / 2), olive, 0, 0.55, -5.0);
  add(new THREE.BoxGeometry(2.6, 0.1, 0.68), charcoal, 0, 0.62, -6.5);
  add(new THREE.BoxGeometry(0.16, 1.85, 1.1), olive, 0, 1.35, -7.35, -0.26, 0, 0);
  // 4-blade main rotor
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.98, 0);
  add(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 10), darkMetal, 0, -0.2, 0, 0, 0, 0, mainRotor);
  add(new THREE.CylinderGeometry(0.34, 0.34, 0.2, 12), charcoal, 0, 0.05, 0, 0, 0, 0, mainRotor);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = i * Math.PI / 2;
    add(new THREE.BoxGeometry(0.26, 0.045, 4.4), darkMetal, 0, 0.08, 2.35, 0, 0, 0.06, arm);
    add(new THREE.BoxGeometry(0.27, 0.05, 0.45), tipMat, 0, 0.08, 4.35, 0, 0, 0.06, arm);
    mainRotor.add(arm);
  }
  g.add(mainRotor);
  // spinning tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(-0.28, 1.75, -7.55);
  add(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 8).rotateZ(Math.PI / 2), darkMetal, 0.05, 0, 0, 0, 0, 0, tailRotor);
  add(new THREE.BoxGeometry(0.04, 1.65, 0.15), darkMetal, 0, 0, 0, 0, 0, 0, tailRotor);
  add(new THREE.BoxGeometry(0.04, 0.15, 1.65), darkMetal, 0, 0, 0, 0, 0, 0, tailRotor);
  g.add(tailRotor);
  // underside cargo crate sling + blinking amber transponder beacon
  const sling = new THREE.Group();
  for (const [cx, cz] of [[-0.65, -0.65], [0.65, -0.65], [-0.65, 0.65], [0.65, 0.65]]) {
    const pA = new THREE.Vector3(cx * 0.75, -0.62, cz * 0.75);
    const pB = new THREE.Vector3(cx, -2.55, cz);
    const vec = pB.clone().sub(pA);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, vec.length(), 5), darkMetal);
    cable.position.copy(pA).addScaledVector(vec, 0.5);
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec.normalize());
    sling.add(cable);
  }
  add(new THREE.BoxGeometry(1.65, 1.15, 1.65), crateMat, 0, -3.12, 0, 0, 0, 0, sling);
  add(new THREE.BoxGeometry(1.7, 0.18, 1.7), amber, 0, -3.12, 0, 0, 0, 0, sling);
  add(new THREE.SphereGeometry(0.2, 10, 8), beaconMat, 0, -3.76, 0, 0, 0, 0, sling);
  add(new THREE.SphereGeometry(0.16, 10, 8), beaconMat, 0, 2.28, -7.55, 0, 0, 0, g);
  g.add(sling);
  Object.assign(g.userData, { mainRotor, tailRotor, beaconMat, time: 0 });
  return g;
}

export function updateChopperMesh(mesh, ch, dt) {
  if (!mesh) return;
  const ud = mesh.userData;
  const step = Math.min(Math.max(dt || 0, 0), 0.1);
  ud.time = (ud.time || 0) + step;
  const t = ud.time;
  const dead = !!(ch && (ch.dead || (ch.hp != null && ch.hp <= 0)));
  const damaged = !!(ch && ch.maxHp && ch.hp / ch.maxHp < 0.5);
  if (ch && typeof ch.x === "number" && typeof ch.y === "number" && typeof ch.z === "number") {
    const bob = dead ? 0 : Math.sin(t * 2.1) * 0.22;
    mesh.position.set(ch.x, ch.y + bob, ch.z);
  }
  if (dead) {
    mesh.rotation.y += step * 4.5;
    mesh.rotation.x = 0.25 + Math.sin(t * 5) * 0.15;
    mesh.rotation.z = 0.35 * Math.cos(t * 4);
  } else {
    if (ch) {
      if (ch.vx != null && ch.vz != null && Math.hypot(ch.vx, ch.vz) > 0.2) mesh.rotation.y = Math.atan2(ch.vx, ch.vz);
      else if (ch.dx != null && ch.dz != null) mesh.rotation.y = Math.atan2(ch.dx, ch.dz);
      else if (typeof ch.yaw === "number") mesh.rotation.y = ch.yaw;
    }
    const moving = ch && ch.vx != null && ch.vz != null && Math.hypot(ch.vx, ch.vz) > 1.0;
    mesh.rotation.x = (moving ? 0.12 : 0.03) + Math.sin(t * 1.7) * 0.025;
    mesh.rotation.z = (ch && ch.bank ? ch.bank : 0) + Math.sin(t * 1.1) * 0.035;
  }
  if (ud.mainRotor) ud.mainRotor.rotation.y += step * (dead ? 9 : 26);
  if (ud.tailRotor) ud.tailRotor.rotation.x += step * (dead ? 14 : 38);
  if (ud.beaconMat) {
    const rate = damaged ? 4.8 : 2.2;
    const on = (t * rate) % 1 < 0.32;
    const hex = damaged ? (on ? 0xff3b30 : 0x55120e) : (on ? 0xffc83d : 0x5c3a0a);
    ud.beaconMat.color.setHex(hex);
    if (ud.beaconMat.emissive) {
      ud.beaconMat.emissive.setHex(damaged ? 0xff3b30 : 0xffa000);
      ud.beaconMat.emissiveIntensity = on ? 2.8 : 0.25;
    }
  }
}
