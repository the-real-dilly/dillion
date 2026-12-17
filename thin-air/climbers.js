// THIN AIR - climbers.js : chunky down-suit climbers, fully procedural.
//
// API (contract): makeClimber(look, opts{local, lod}), updateClimber(obj, state, dt, camDist), disposeClimber(obj)
// Near LOD  : ONE SkinnedMesh (body + gear + both ice axes, vertex colours) + 1 breath-puff Points + 1 headlamp cone
//             = 3 draw calls, ~2.4k triangles.   Far LOD: ONE static merged mesh (~200 tris) = 1 draw call.
// opts.lod  : 'auto' (default; switches on camDist, near < 55 m < far), 'near', 'far'.
// Extras    : climberTieIn(obj, outVec3)  world position of the harness tie-in (rope end point)
//             setClimberLamp(obj, on)     headlamp beam (also read from state.lamp each update)
//             POSE_MODES                  list of modes handled
//             obj.userData.placed         set false to stop updateClimber from setting position / yaw itself
// Notes     : the model faces -Z (yaw 0 = facing -Z); obj origin is at the feet. state.slope may be radians or degrees.
//             For 'arrest' the body lies face-down with the head toward the facing direction (yaw should face uphill).
//             Hand/foot IK targets (state.hands/feet) are not used; poses come from axe phases and stepPhase.
import * as THREE from 'three';
import { vcMaterial } from './look.js?v=20261217115000';
import { mergeBufferGeometries } from '../vendor/jsm/utils/BufferGeometryUtils.js';

export const POSE_MODES = ['walk', 'climb', 'ladder', 'fall', 'arrest', 'brace', 'down', 'rest', 'summit', 'emote'];

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------------------------------------------------- skeleton
// name, parent, rest world position — athletic alpine mountaineer proportions (1.82 m tall)
const BONE_DEF = [
  ['root', null, 0, 0, 0],
  ['hips', 'root', 0, 0.95, 0],
  ['spine', 'hips', 0, 1.02, 0],
  ['head', 'spine', 0, 1.52, 0],
  ['shL', 'spine', -0.245, 1.43, 0], ['elL', 'shL', -0.255, 1.13, 0.01], ['haL', 'elL', -0.255, 0.85, -0.02], ['axL', 'haL', -0.255, 0.85, -0.02],
  ['shR', 'spine', 0.245, 1.43, 0], ['elR', 'shR', 0.255, 1.13, 0.01], ['haR', 'elR', 0.255, 0.85, -0.02], ['axR', 'haR', 0.255, 0.85, -0.02],
  ['thL', 'hips', -0.115, 0.95, 0], ['knL', 'thL', -0.115, 0.50, 0], ['anL', 'knL', -0.115, 0.13, 0],
  ['thR', 'hips', 0.115, 0.95, 0], ['knR', 'thR', 0.115, 0.50, 0], ['anR', 'knR', 0.115, 0.13, 0]
];
const BI = {}; BONE_DEF.forEach((b, i) => { BI[b[0]] = i; });
const HIP_Y = 0.95;
const L_THIGH = 0.45, L_SHIN = 0.37, ANKLE_H = 0.13;

// ---------------------------------------------------------------------------------------------------------- geometry
const UNIT_SPH = new THREE.SphereGeometry(1, 10, 7);
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _E = new THREE.Euler(), _V = new THREE.Vector3(), _S = new THREE.Vector3(), _C = new THREE.Color();
const _UP = new THREE.Vector3(0, 1, 0);

function shade(hex, k) { _C.set(hex); _C.multiplyScalar(k); return _C.getHex(); }
function lum(hex) { _C.set(hex); return _C.r * 0.3 + _C.g * 0.59 + _C.b * 0.11; }

function Builder(skinned) {
  const list = [];
  const api = {
    list,
    add(geo, bone, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.deleteAttribute('uv');
      _M.compose(_V.set(x, y, z), _Q.setFromEuler(_E.set(rx, ry, rz)), _S.set(sx, sy, sz));
      g.applyMatrix4(_M);
      if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.position.count;
      const c = new Float32Array(n * 3); _C.set(color);
      for (let i = 0; i < n; i++) { c[i * 3] = _C.r; c[i * 3 + 1] = _C.g; c[i * 3 + 2] = _C.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      if (skinned) {
        const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); const bi = typeof bone === 'string' ? BI[bone] : bone;
        for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
        g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
        g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      }
      list.push(g);
    },
    ell(bone, color, x, y, z, rx, ry, rz, rotX = 0, rotY = 0, rotZ = 0) {
      api.add(UNIT_SPH, bone, color, x, y, z, rotX, rotY, rotZ, rx, ry, rz);
    },
    box(bone, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
      api.add(new THREE.BoxGeometry(w, h, d), bone, color, x, y, z, rx, ry, rz);
    },
    cyl(bone, color, x, y, z, rt, rb, h, seg = 8, rx = 0, ry = 0, rz = 0, sx = 1, sz = 1) {
      api.add(new THREE.CylinderGeometry(rt, rb, h, seg, 1), bone, color, x, y, z, rx, ry, rz, sx, 1, sz);
    },
    cone(bone, color, x, y, z, r, h, seg = 6, rx = 0, ry = 0, rz = 0) {
      api.add(new THREE.ConeGeometry(r, h, seg, 1), bone, color, x, y, z, rx, ry, rz);
    },
    tube(bone, color, p0, p1, r, seg = 6) {
      const d = new THREE.Vector3().subVectors(p1, p0); const len = d.length();
      if (len < 1e-4) return;
      d.normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(_UP, d); const e = new THREE.Euler().setFromQuaternion(q);
      const m = p0.clone().add(p1).multiplyScalar(0.5);
      api.cyl(bone, color, m.x, m.y, m.z, r, r, len, seg, e.x, e.y, e.z);
    },
    build() { const g = mergeBufferGeometries(list, false); list.forEach((x) => x.dispose()); return g; }
  };
  return api;
}

const LENS = [0x58ecff, 0xffb838, 0xff6bd6, 0x8dff70];

function buildBody(look) {
  const b = Builder(true);
  const suit = look.suit, acc = look.accent, hel = look.helmet, pk = look.pack, pat = look.pattern | 0;
  const ink = 0x182134, charcoal = 0x263147, steel = 0xcbd6e8, steelD = 0x7b89a2, sole = 0x1c2333, hiVis = 0xedf6ff;
  const suitD = shade(suit, 0.84), suitL = shade(suit, 1.08), suitM = shade(suit, 0.94);
  const accD = shade(acc, 0.78), pkD = shade(pk, 0.76), pkL = shade(pk, 1.14);
  const yoke = pat === 2 ? acc : charcoal; // Himalayan ballistic-nylon shoulder yoke
  const harness = lum(acc) > 0.35 && lum(suit) < 0.7 ? acc : (lum(suit) > 0.6 ? 0x1b2438 : 0xffcf26);

  // ---------------- PELVIS & ATHLETIC V-TAPERED 8,000m DOWN JACKET ----------------
  // Sculpted pelvis / seat reinforcement
  b.cyl('hips', suitD, 0, 0.96, 0, 0.20, 0.215, 0.17, 10, 0, 0, 0, 1.0, 0.76);
  b.ell('hips', charcoal, 0, 0.92, 0.04, 0.19, 0.095, 0.14); // Cordura seat panel
  // V-tapered baffled jacket torso (sleek athletic chest narrowing to waist)
  b.cyl('spine', pat === 1 ? acc : suitM, 0, 1.09, 0, 0.215, 0.195, 0.15, 10, 0, 0, 0, 1.0, 0.78);
  b.cyl('spine', suitL, 0, 1.23, -0.005, 0.24, 0.215, 0.15, 10, 0, 0, 0, 1.0, 0.77);
  b.cyl('spine', suit, 0, 1.36, -0.005, 0.255, 0.238, 0.135, 10, 0, 0, 0, 1.0, 0.75);
  // Subtle quilted baffle seams (gives authentic expedition down-parka texture without Michelin-man bulk)
  b.cyl('spine', suitD, 0, 1.16, -0.003, 0.218, 0.218, 0.018, 10, 0, 0, 0, 1.0, 0.78);
  b.cyl('spine', suitD, 0, 1.30, -0.005, 0.242, 0.242, 0.018, 10, 0, 0, 0, 1.0, 0.77);
  // Reinforced dark Cordura shoulder yoke & upper chest cap
  b.ell('spine', yoke, 0, 1.44, 0.0, 0.25, 0.085, 0.185);
  // Front storm-flap zipper & chest zip pocket
  b.box('spine', ink, 0, 1.26, -0.178, 0.036, 0.42, 0.025);
  b.box('spine', acc, -0.105, 1.31, -0.174, 0.085, 0.018, 0.02);
  b.box('spine', hiVis, 0.105, 1.31, -0.174, 0.07, 0.014, 0.018); // reflective chest badge
  if (pat === 3) {
    b.box('spine', acc, -0.235, 1.25, 0, 0.028, 0.36, 0.11);
    b.box('spine', acc, 0.235, 1.25, 0, 0.028, 0.36, 0.11);
  }
  // Sculpted storm collar + folded expedition down hood tucked behind the neck
  b.cyl('spine', accD, 0, 1.505, -0.01, 0.125, 0.145, 0.095, 10, 0.08, 0, 0, 1.0, 0.94);
  b.ell('spine', suitL, 0, 1.50, 0.115, 0.145, 0.075, 0.085, -0.35, 0, 0); // folded storm hood
  b.ell('spine', charcoal, 0, 1.52, 0.125, 0.12, 0.035, 0.06, -0.35, 0, 0); // hood brim trim

  // ---------------- TECHNICAL CLIMBING HARNESS + GEAR LOOPS ----------------
  b.cyl('hips', harness, 0, 1.02, 0, 0.215, 0.215, 0.062, 10, 0, 0, 0, 1.03, 0.80); // padded waistbelt
  b.cyl('hips', ink, 0, 1.02, 0, 0.222, 0.222, 0.024, 10, 0, 0, 0, 1.03, 0.80); // webbing cinch
  b.box('hips', steel, 0, 1.02, -0.185, 0.06, 0.075, 0.025); // forged belay buckle
  b.cyl('hips', 0xff5a36, 0, 1.02, -0.205, 0.024, 0.024, 0.035, 6, Math.PI / 2); // figure-8 rope tie-in knot
  // Side gear loops with hanging carabiners & quickdraws (visible from behind & side!)
  for (const s of [-1, 1]) {
    b.tube('hips', ink, new THREE.Vector3(0.21 * s, 1.00, -0.06), new THREE.Vector3(0.23 * s, 0.94, 0.02), 0.01, 5);
    b.tube('hips', ink, new THREE.Vector3(0.23 * s, 0.94, 0.02), new THREE.Vector3(0.19 * s, 1.00, 0.09), 0.01, 5);
    // Metallic carabiners + colorful quickdraw dogbones
    b.box('hips', steel, 0.225 * s, 0.91, -0.01, 0.018, 0.06, 0.035, 0, 0, 0.18 * s);
    b.box('hips', s < 0 ? 0xffd21f : 0x38e2ff, 0.225 * s, 0.86, 0.03, 0.018, 0.065, 0.024, 0.1, 0, 0.12 * s);
    b.box('hips', steelD, 0.21 * s, 0.90, 0.06, 0.016, 0.052, 0.03, -0.1, 0, 0.15 * s);
  }
  // Pack shoulder harness straps + sternum buckle + left-shoulder expedition radio
  for (const s of [-1, 1]) {
    b.box('spine', charcoal, 0.135 * s, 1.32, -0.165, 0.048, 0.30, 0.026, -0.10, 0, 0.04 * s);
    b.box('spine', acc, 0.135 * s, 1.35, -0.18, 0.028, 0.14, 0.012, -0.10, 0, 0.04 * s);
  }
  b.box('spine', ink, 0, 1.34, -0.185, 0.24, 0.024, 0.018); // sternum strap
  b.box('spine', steel, 0, 1.34, -0.194, 0.036, 0.032, 0.016); // sternum buckle
  // Expedition walkie-talkie radio + whip antenna on left shoulder (iconic alpine look!)
  b.box('spine', ink, -0.18, 1.45, 0.03, 0.05, 0.10, 0.038, 0, 0, 0.12);
  b.box('spine', 0xff6e1a, -0.18, 1.47, 0.01, 0.026, 0.02, 0.012); // PTT mic LED
  b.cyl('spine', charcoal, -0.195, 1.61, 0.04, 0.005, 0.008, 0.24, 5, -0.08, 0, 0.14); // radio whip antenna

  // ---------------- SLEEK ARTICULATED ARMS + GLOVES + CURVED ICE TOOLS ----------------
  for (const [s, side] of [[-1, 'L'], [1, 'R']]) {
    const sx = 0.245 * s, ex = 0.255 * s;
    // Shoulder cap (Cordura yoke)
    b.ell('sh' + side, yoke, sx, 1.425, 0, 0.095, 0.09, 0.092);
    // Upper arm tapered baffled sleeve
    b.cyl('sh' + side, pat === 1 ? suit : suitL, sx + 0.005 * s, 1.28, 0.005, 0.082, 0.072, 0.26, 8, 0.03, 0, -0.03 * s);
    b.cyl('sh' + side, suitD, sx + 0.006 * s, 1.28, 0.005, 0.084, 0.084, 0.016, 8);
    // Reinforced elbow pad + tapered forearm + hi-vis cuff stripe
    b.ell('el' + side, charcoal, ex, 1.135, 0.015, 0.072, 0.068, 0.072);
    b.cyl('el' + side, suit, ex, 0.99, -0.005, 0.072, 0.056, 0.26, 8, -0.08, 0, 0);
    b.cyl('el' + side, hiVis, ex, 0.91, -0.015, 0.061, 0.060, 0.022, 8, -0.08, 0, 0); // reflective cuff band
    if (pat === 3) b.box('sh' + side, acc, sx + 0.082 * s, 1.27, 0, 0.018, 0.24, 0.042);

    // Sculpted articulated insulated climbing glove (cuff + palm + thumb)
    b.cyl('ha' + side, charcoal, ex, 0.855, -0.02, 0.064, 0.058, 0.075, 8); // gauntlet cuff
    b.ell('ha' + side, acc, ex, 0.79, -0.03, 0.052, 0.064, 0.062); // insulated palm
    b.ell('ha' + side, charcoal, ex - 0.038 * s, 0.79, -0.055, 0.024, 0.036, 0.03); // thumb grip

    // Curved technical mountaineering ice tool (ergonomic bent shaft, forged serrated pick, hammer, pommel)
    const ab = 'ax' + side, ay = 0.805, az = -0.04;
    // Lower grip & ergonomic trigger pommel
    b.cyl(ab, ink, ex, ay - 0.04, az, 0.022, 0.020, 0.22, 6);
    b.box(ab, acc, ex, ay - 0.14, az - 0.022, 0.032, 0.028, 0.05); // finger rest pommel
    b.cone(ab, steel, ex, ay - 0.21, az, 0.018, 0.11, 5, Math.PI); // steel spike
    // Curved anodized shaft (two angled segments for classic technical ice-tool curve)
    b.tube(ab, 0xff7b1c, new THREE.Vector3(ex, ay + 0.06, az), new THREE.Vector3(ex, ay + 0.28, az - 0.045), 0.018, 6);
    b.tube(ab, 0xff7b1c, new THREE.Vector3(ex, ay + 0.28, az - 0.045), new THREE.Vector3(ex, ay + 0.44, az - 0.025), 0.019, 6);
    // Forged steel head + curved pick + rear adze/hammer
    b.box(ab, steelD, ex, ay + 0.45, az - 0.025, 0.032, 0.052, 0.105);
    b.tube(ab, steel, new THREE.Vector3(ex, ay + 0.455, az - 0.06), new THREE.Vector3(ex, ay + 0.425, az - 0.21), 0.016, 5);
    b.cone(ab, steel, ex, ay + 0.405, az - 0.255, 0.018, 0.09, 4, -Math.PI / 2 - 0.35); // sharp downturned pick tip
    b.box(ab, steel, ex, ay + 0.455, az + 0.065, 0.045, 0.024, 0.075, 0.18); // rear adze
  }

  // ---------------- ATHLETIC LEGS + HARNESS LEG LOOPS + DOUBLE BOOTS + CRAMPONS ----------------
  for (const [s, side] of [[-1, 'L'], [1, 'R']]) {
    const x = 0.115 * s;
    // Upper thigh + articulated harness leg loop (moves cleanly with each leg!)
    b.cyl('th' + side, suitL, x, 0.74, 0, 0.106, 0.088, 0.40, 8, 0, 0, 0, 0.96, 1.0);
    b.cyl('th' + side, suitD, x, 0.75, 0, 0.102, 0.102, 0.016, 8); // baffle seam
    b.cyl('th' + side, harness, x, 0.82, 0, 0.112, 0.110, 0.042, 8); // harness leg loop
    if (pat === 3) b.box('th' + side, acc, x + 0.098 * s, 0.73, 0, 0.018, 0.30, 0.05);
    // Reinforced dark Cordura knee pad + tapered lower leg + technical alpine gaiter
    b.ell('kn' + side, charcoal, x, 0.505, -0.018, 0.086, 0.082, 0.092);
    b.cyl('kn' + side, suit, x, 0.37, 0, 0.086, 0.074, 0.23, 8);
    b.cyl('kn' + side, charcoal, x, 0.22, 0, 0.082, 0.078, 0.14, 8); // expedition crampon-guard gaiter
    b.cyl('kn' + side, hiVis, x, 0.275, 0, 0.084, 0.084, 0.018, 8); // hi-vis ankle strip
    // Sculpted 8,000m insulated double boot (rounded toe, heel welt, contrasting midsole)
    b.box('an' + side, ink, x, 0.082, -0.035, 0.132, 0.125, 0.22); // main boot shell
    b.ell('an' + side, ink, x, 0.07, -0.155, 0.066, 0.058, 0.095); // rounded insulated toe cap
    b.box('an' + side, acc, x, 0.135, -0.025, 0.138, 0.036, 0.14); // boot cuff strap
    b.box('an' + side, 0xff8a1f, x, 0.028, -0.07, 0.14, 0.022, 0.31); // high-contrast vibram midsole
    b.box('an' + side, sole, x, 0.008, -0.07, 0.146, 0.022, 0.32); // lugged outsole
    // 12-point steel alpine crampons
    b.box('an' + side, steel, x, -0.010, -0.075, 0.118, 0.012, 0.28);
    for (const zz of [-0.175, -0.07, 0.035]) for (const xx of [-0.048, 0.048]) {
      b.cone('an' + side, steel, x + xx, -0.042, zz, 0.014, 0.056, 4, Math.PI);
    }
    b.cone('an' + side, steel, x - 0.028, -0.005, -0.255, 0.015, 0.078, 4, -Math.PI / 2);
    b.cone('an' + side, steel, x + 0.028, -0.005, -0.255, 0.015, 0.078, 4, -Math.PI / 2);
  }

  // ---------------- CONTOURED EXPEDITION MOUNTAINEERING RUCKSACK ----------------
  // Tapered main pack body hugging the back (wider at shoulders, sleek at waist, angled contour)
  b.cyl('spine', pk, 0, 1.27, 0.235, 0.185, 0.155, 0.44, 8, 0.06, 0, 0, 1.05, 0.62);
  b.box('spine', pkD, 0, 1.18, 0.325, 0.25, 0.22, 0.04, 0.08); // rear crampon pocket
  // Floating top brain lid with dual cinch straps & top haul loop
  b.ell('spine', pkL, 0, 1.50, 0.23, 0.20, 0.068, 0.135, 0.12, 0, 0);
  b.box('spine', ink, -0.095, 1.37, 0.345, 0.022, 0.24, 0.014, 0.08); // left compression strap
  b.box('spine', ink, 0.095, 1.37, 0.345, 0.022, 0.24, 0.014, 0.08);  // right compression strap
  b.box('spine', steel, -0.095, 1.31, 0.352, 0.032, 0.028, 0.016);     // buckle L
  b.box('spine', steel, 0.095, 1.31, 0.352, 0.032, 0.028, 0.016);      // buckle R
  b.box('spine', hiVis, 0, 1.485, 0.345, 0.14, 0.02, 0.014, 0.12);     // reflective safety bar on lid
  b.tube('spine', acc, new THREE.Vector3(-0.07, 1.54, 0.23), new THREE.Vector3(0.07, 1.54, 0.23), 0.014, 5); // haul loop
  // Crossed bungee lashings on pack back
  b.tube('spine', acc, new THREE.Vector3(-0.09, 1.24, 0.352), new THREE.Vector3(0.09, 1.12, 0.348), 0.008, 4);
  b.tube('spine', acc, new THREE.Vector3(0.09, 1.24, 0.352), new THREE.Vector3(-0.09, 1.12, 0.348), 0.008, 4);
  // Neatly strapped sleeping pad roll beneath pack
  b.cyl('spine', acc, 0, 1.02, 0.265, 0.062, 0.062, 0.34, 8, 0, 0, Math.PI / 2);
  b.cyl('spine', ink, -0.095, 1.02, 0.265, 0.066, 0.066, 0.022, 8, 0, 0, Math.PI / 2);
  b.cyl('spine', ink, 0.095, 1.02, 0.265, 0.066, 0.066, 0.022, 8, 0, 0, Math.PI / 2);
  // Side-mounted high-altitude O2 cylinder + brass regulator + pressure gauge + braided hose
  b.cyl('spine', 0x12d8ca, 0.215, 1.26, 0.25, 0.058, 0.058, 0.42, 10);
  b.ell('spine', 0x12d8ca, 0.215, 1.47, 0.25, 0.058, 0.044, 0.058);
  b.cyl('spine', 0xffd21f, 0.215, 1.12, 0.25, 0.062, 0.062, 0.036, 10); // safety stripe
  b.cyl('spine', ink, 0.215, 1.34, 0.25, 0.063, 0.063, 0.024, 10); // retention strap
  b.cyl('spine', steel, 0.215, 1.525, 0.25, 0.024, 0.026, 0.055, 6); // valve neck
  b.box('spine', 0xe5b842, 0.215, 1.555, 0.24, 0.048, 0.034, 0.042); // brass regulator
  b.tube('spine', ink, new THREE.Vector3(0.215, 1.56, 0.22), new THREE.Vector3(0.17, 1.57, 0.08), 0.013, 5);
  b.tube('spine', ink, new THREE.Vector3(0.17, 1.57, 0.08), new THREE.Vector3(0.135, 1.53, -0.08), 0.013, 5);

  // ---------------- SCULPTED HEAD, RIBBED ALPINE HELMET, WRAP GOGGLES & O2 MASK ----------------
  // Insulated balaclava
  b.ell('head', 0x202940, 0, 1.665, -0.005, 0.132, 0.148, 0.142);
  // Sleek contoured alpine climbing helmet with top crest rib & rear dial
  b.add(new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI * 0.56), 'head', hel, 0, 1.685, 0.004, 0, 0, 0, 0.168, 0.155, 0.184);
  b.box('head', shade(hel, 0.86), 0, 1.815, 0.005, 0.044, 0.03, 0.22); // sleek central helmet ridge
  b.box('head', shade(hel, 0.78), 0, 1.735, -0.162, 0.145, 0.02, 0.068, 0.22); // subtle visor peak
  b.box('head', hiVis, 0, 1.69, 0.176, 0.065, 0.022, 0.016); // rear helmet reflective sticker
  b.cyl('head', ink, 0, 1.64, 0.16, 0.026, 0.026, 0.022, 6, Math.PI / 2); // helmet fit dial
  // Dual-lens LED headlamp housing + glowing warm lens
  b.box('head', ink, 0, 1.765, -0.168, 0.082, 0.046, 0.042);
  b.box('head', 0xfff6be, 0, 1.765, -0.188, 0.062, 0.028, 0.014);
  // Elastic goggle strap wrapping helmet
  b.cyl('head', ink, 0, 1.685, 0.002, 0.164, 0.164, 0.044, 12, 0, 0, 0, 1.0, 1.08);
  // Curved 3-panel wrap-around mirrored alpine ski goggles
  const lens = LENS[pat % 4];
  const lensD = shade(lens, 0.82);
  b.box('head', ink, 0, 1.682, -0.144, 0.175, 0.092, 0.032);
  b.box('head', lens, 0, 1.682, -0.156, 0.155, 0.068, 0.022);
  b.box('head', ink, -0.105, 1.682, -0.116, 0.082, 0.086, 0.028, 0, 0.56, 0);
  b.box('head', lensD, -0.108, 1.682, -0.125, 0.07, 0.064, 0.02, 0, 0.56, 0);
  b.box('head', ink, 0.105, 1.682, -0.116, 0.082, 0.086, 0.028, 0, -0.56, 0);
  b.box('head', lensD, 0.108, 1.682, -0.125, 0.07, 0.064, 0.02, 0, -0.56, 0);
  // Sculpted high-altitude O2 mask + valve + ribbed hose
  b.ell('head', 0x2c3854, 0, 1.595, -0.125, 0.084, 0.068, 0.088);
  b.cyl('head', acc, 0, 1.59, -0.20, 0.036, 0.036, 0.04, 8, Math.PI / 2);
  b.cyl('head', steel, 0, 1.59, -0.218, 0.022, 0.022, 0.014, 8, Math.PI / 2);
  b.tube('head', ink, new THREE.Vector3(0.075, 1.59, -0.12), new THREE.Vector3(0.14, 1.52, -0.08), 0.015, 5);
  return b.build();
}

function buildFar(look) {
  const b = Builder(false);
  const suit = look.suit, acc = look.accent, hel = look.helmet, pk = look.pack;
  b.cyl(0, suit, 0, 1.24, 0, 0.24, 0.19, 0.44, 7, 0, 0, 0, 1.0, 0.78);
  b.ell(0, 0x263147, 0, 1.44, 0, 0.24, 0.08, 0.18);
  b.cyl(0, shade(suit, 0.85), 0, 0.96, 0, 0.20, 0.20, 0.16, 7, 0, 0, 0, 1.0, 0.78);
  b.cyl(0, suit, -0.115, 0.50, 0, 0.095, 0.075, 0.82, 6);
  b.cyl(0, suit, 0.115, 0.50, 0, 0.095, 0.075, 0.82, 6);
  b.box(0, 0x182134, -0.115, 0.07, -0.06, 0.13, 0.14, 0.30);
  b.box(0, 0x182134, 0.115, 0.07, -0.06, 0.13, 0.14, 0.30);
  b.cyl(0, suit, -0.255, 1.14, 0, 0.072, 0.058, 0.56, 6);
  b.cyl(0, suit, 0.255, 1.14, 0, 0.072, 0.058, 0.56, 6);
  b.cyl(0, pk, 0, 1.28, 0.23, 0.18, 0.15, 0.46, 7, 0.06, 0, 0, 1.05, 0.62);
  b.cyl(0, 0x12d8ca, 0.21, 1.27, 0.24, 0.055, 0.055, 0.40, 6);
  b.ell(0, 0x202940, 0, 1.665, 0, 0.13, 0.145, 0.14);
  b.add(new THREE.SphereGeometry(1, 8, 4, 0, TAU, 0, Math.PI * 0.56), 0, hel, 0, 1.685, 0, 0, 0, 0, 0.165, 0.15, 0.18);
  b.box(0, LENS[(look.pattern | 0) % 4], 0, 1.68, -0.15, 0.22, 0.07, 0.04);
  b.box(0, acc, 0, 1.02, 0.26, 0.32, 0.10, 0.10);
  return b.build();
}

// ---------------------------------------------------------------------------------------------------------- shared FX materials
let _puffMat = null, _beamMat = null, _beamGeo = null;
function puffMat() {
  if (!_puffMat) {
    _puffMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 420 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; varying float vA; uniform float uScale;
        void main(){ vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=aSize*uScale/max(0.5,-mv.z); }`,
      fragmentShader: `varying float vA; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d)*2.0; float a=smoothstep(1.0,0.2,r)*vA; if(a<0.01) discard; gl_FragColor=vec4(0.93,0.97,1.0,a); }`
    });
  }
  return _puffMat;
}
function beamMat() {
  if (!_beamMat) {
    _beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vT = clamp(-position.z/7.0,0.0,1.0); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ float f=abs(dot(normalize(vN),vV)); float a=(1.0-vT)*(1.0-vT)*0.28*smoothstep(0.0,0.7,f); gl_FragColor=vec4(1.0,0.95,0.75,a); }`
    });
    _beamGeo = new THREE.ConeGeometry(1.5, 7, 14, 1, true); _beamGeo.translate(0, -3.5, 0); _beamGeo.rotateX(Math.PI / 2);
    // after rotateX(+90deg): apex at origin, opens toward -Z
  }
  return _beamMat;
}

// ---------------------------------------------------------------------------------------------------------- construction
const CH = ['hipsY', 'hipsRX', 'hipsRY', 'hipsRZ', 'spX', 'spY', 'spZ', 'hdX', 'hdY', 'hdZ',
  'aLX', 'aLY', 'aLZ', 'eL', 'xL', 'aRX', 'aRY', 'aRZ', 'eR', 'xR',
  'tLX', 'tLZ', 'kL', 'fL', 'tRX', 'tRZ', 'kR', 'fR', 'gRX', 'gRY', 'gRZ', 'gY'];
const N_PUFF = 8;

export function makeClimber(look, opts = {}) {
  look = look || { suit: 0xff6a1f, accent: 0x1b2a5c, helmet: 0xffffff, pack: 0x14c8b4, pattern: 0 };
  const obj = new THREE.Group(); obj.name = 'climber';
  const rg = new THREE.Group(); rg.position.y = HIP_Y; obj.add(rg);
  const sg = new THREE.Group(); sg.position.y = -HIP_Y; rg.add(sg);

  const mat = vcMaterial();
  // bones
  const bones = {}; const boneArr = [];
  const world = {};
  for (const [n, par, x, y, z] of BONE_DEF) {
    const bn = new THREE.Bone(); bn.name = n; world[n] = [x, y, z];
    if (par) { const pw = world[par]; bn.position.set(x - pw[0], y - pw[1], z - pw[2]); bones[par].add(bn); }
    bones[n] = bn; boneArr.push(bn);
  }
  const geo = buildBody(look);
  const skin = new THREE.SkinnedMesh(geo, mat); skin.name = 'climberBody'; skin.frustumCulled = false; skin.castShadow = true; skin.receiveShadow = true;
  skin.add(bones.root); skin.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(boneArr); skin.bind(skel, new THREE.Matrix4());
  sg.add(skin);

  const farGeo = buildFar(look);
  const far = new THREE.Mesh(farGeo, mat); far.name = 'climberFar'; far.visible = false; far.frustumCulled = false; far.castShadow = true; sg.add(far);

  // breath puffs
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_PUFF * 3), 3));
  pg.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(N_PUFF), 1));
  pg.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(N_PUFF), 1));
  const puffs = new THREE.Points(pg, puffMat()); puffs.frustumCulled = false; puffs.renderOrder = 3; puffs.userData.sharedMat = true; rg.add(puffs);

  // headlamp beam
  const beam = new THREE.Mesh((beamMat(), _beamGeo), _beamMat); beam.position.set(0, 1.765 - 1.52, -0.19); beam.rotation.x = -0.12; beam.visible = false; beam.frustumCulled = false; beam.renderOrder = 2; beam.userData.sharedGeo = true; beam.userData.sharedMat = true;
  bones.head.add(beam);

  const ud = obj.userData;
  Object.assign(ud, {
    isClimber: true, local: !!opts.local, lodMode: opts.lod || 'auto', lod: 'near', placed: true,
    rg, sg, skin, far, bones, puffs, beam, pose: {}, from: null, blendT: 1, lastMode: null,
    phase: 0, t: Math.random() * 100, tumble: 0, breathPrev: 0, breathT: Math.random() * 3,
    pf: { age: new Float32Array(N_PUFF).fill(9), vx: new Float32Array(N_PUFF), vy: new Float32Array(N_PUFF), vz: new Float32Array(N_PUFF), next: 0 },
    lamp: false, geos: [geo, farGeo, pg], skel
  });
  for (const k of CH) ud.pose[k] = 0;
  applyLod(obj, ud.lodMode === 'far' ? 'far' : 'near');
  updateClimber(obj, { mode: 'walk', speed: 0, grounded: true }, 0.016, 5);
  return obj;
}

function applyLod(obj, lod) {
  const u = obj.userData; u.lod = lod;
  u.skin.visible = lod === 'near'; u.far.visible = lod === 'far';
  u.puffs.visible = lod === 'near'; u.beam.visible = lod === 'near' && u.lamp;
}

export function setClimberLamp(obj, on) { const u = obj.userData; u.lamp = !!on; u.beam.visible = u.lod === 'near' && u.lamp; }

export function climberTieIn(obj, out) {
  out = out || new THREE.Vector3();
  obj.updateMatrixWorld(true);
  return obj.userData.bones.hips.localToWorld(out.set(0, 0.07, -0.205));
}

export function disposeClimber(obj) {
  const u = obj.userData; if (!u || !u.geos) return;
  for (const g of u.geos) g.dispose();
  if (u.skel) u.skel.dispose();
  u.geos = null;
  if (obj.parent) obj.parent.remove(obj);
}

// ---------------------------------------------------------------------------------------------------------- posing
function groundHip(tL, kL, tR, kR) {
  const h = (t, k) => L_THIGH * Math.cos(t) + L_SHIN * Math.cos(t + k) + ANKLE_H;
  return Math.max(h(tL, kL), h(tR, kR)) - HIP_Y;
}
// Core always passes slope in degrees (0..90)
const slopeRad = (s) => (s || 0) * Math.PI / 180;

function axeOf(a) { // 0 idle, 0..1 swing phase, 2 planted -> {mode:'idle'|'swing'|'plant', u}
  if (a >= 1.5) return { m: 2, u: 1 };
  if (a > 0.001 && a <= 1) return { m: 1, u: a };
  return { m: 0, u: 0 };
}

// writes the target pose for 'state' into p (already zeroed)
function computePose(p, st, ud, t) {
  const mode = POSE_MODES.includes(st.mode) ? st.mode : 'walk';
  const sp = Math.max(0, st.speed || 0);
  const hyp = clamp(st.hypoxia || 0, 0, 1), stam = st.stamina == null ? 1 : clamp(st.stamina, 0, 1);
  const sl = slopeRad(st.slope);
  const tired = (1 - stam) * 0.55 + hyp * 0.45;
  const br = st.breath != null ? st.breath : (t * (0.35 + hyp * 0.5)) % 1;
  const brs = Math.sin(br * TAU) * (0.018 + hyp * 0.03 + (1 - stam) * 0.025);
  const ph = ud.phase;
  const rope = clamp(st.ropeTension || 0, 0, 1);
  const emote = st.emote;

  // ---- defaults: relaxed stance
  p.tLZ = -0.05; p.tRZ = 0.05; p.eL = 0.35; p.eR = 0.35; p.aLZ = -0.12; p.aRZ = 0.12;
  p.xL = -0.25; p.xR = -0.25;
  p.hdX = 0.0;

  if (mode === 'walk' || (mode === 'emote' && !emote)) {
    if (st.grounded === false && st.jump) {
      // athletic alpine vault / leap over crevasse or snow bridge
      p.tLX = 0.85; p.kL = -0.95; p.fL = 0.35;
      p.tRX = -0.45; p.kR = -0.75; p.fR = -0.2;
      p.spX = -0.28; p.hdX = 0.22;
      p.aLX = 1.15; p.aRX = 1.45; p.aLZ = -0.35; p.aRZ = 0.35; p.eL = 0.55; p.eR = 0.55;
      p.xL = -0.35; p.xR = -0.35;
      p.hipsY = 0.08;
    } else {
      const amp = clamp(sp / 2.6, 0, 1.35);
      const kick = sstep(0.35, 0.8, sl) * (sp > 0.1 ? 1 : 0);
      const s = Math.sin(ph), c = Math.cos(ph);
      const A = lerp(0.56, 0.82, kick) * amp;
      p.tLX = s * A + kick * 0.25 * amp * Math.max(0, c) + 0.04;
      p.tRX = -s * A + kick * 0.25 * amp * Math.max(0, -c) + 0.04;
      p.kL = -(0.1 + (0.78 + kick * 0.45) * Math.max(0, c) * amp);
      p.kR = -(0.1 + (0.78 + kick * 0.45) * Math.max(0, -c) * amp);
      p.fL = Math.max(0, c) * 0.25 * amp + kick * Math.max(0, s) * 0.35;
      p.fR = Math.max(0, -c) * 0.25 * amp + kick * Math.max(0, -s) * 0.35;
      p.tLZ += -0.02 * amp; p.tRZ += 0.02 * amp;
      p.hipsRZ = s * 0.055 * amp; p.hipsRY = s * 0.11 * amp;
      p.spX = -(0.06 + 0.28 * sstep(0.08, 0.9, sl) * (sp > 0.05 ? 1 : 0.45)) - (sp > 3.8 ? 0.14 : 0) + tired * -0.22 + brs - rope * -0.12;
      p.spY = -s * 0.13 * amp; p.spZ = -s * 0.04 * amp + Math.sin(t * 1.3) * hyp * 0.06;
      p.hdX = -p.spX * 0.7 - tired * 0.15; p.hdY = Math.sin(t * 0.5) * 0.25 * (1 - Math.min(1, amp));
      p.aLX = -s * 0.58 * amp + 0.06;
      p.aRX = 0.38 + s * 0.18 * amp;
      p.eL = 0.35 + 0.35 * amp; p.eR = 0.72;
      p.xL = -0.3; p.xR = -0.55 + s * 0.1 * amp;
      p.hipsY = groundHip(p.tLX, p.kL, p.tRX, p.kR) - Math.abs(s) * 0.014 * amp;
      if (st.slipping) {
        const f = Math.sin(t * 17);
        p.aLX = 1.4 + f * 0.7; p.aRX = 1.4 - f * 0.7; p.aLZ = -0.9; p.aRZ = 0.9; p.eL = 0.5; p.eR = 0.5;
        p.spX += 0.2; p.spZ += f * 0.12; p.tLX += f * 0.3; p.tRX -= f * 0.3; p.xL = -0.2; p.xR = -0.2;
        p.hipsY = groundHip(p.tLX, p.kL, p.tRX, p.kR);
      }
      if (mode === 'walk' && sp < 0.15 && st.mode !== 'emote') {
        p.hipsRZ += Math.sin(t * 0.9) * 0.03; p.hipsY += brs;
      }
    }
  } else if (mode === 'climb') {
    const s = Math.sin(ph), c = Math.cos(ph);
    const amp = clamp(Math.max(sp / 1.4, 0.25), 0, 1.25);
    const lift = (x) => Math.max(0, x);
    if (st.gait === 'kick') {
      // steep snow kick-stepping: forward lean, high rhythmic knee drives, axes planting at shoulder height
      p.tLX = 0.35 + lift(s) * 0.72 * amp; p.tRX = 0.35 + lift(-s) * 0.72 * amp;
      p.kL = -(0.55 + lift(s) * 0.65 * amp); p.kR = -(0.55 + lift(-s) * 0.65 * amp);
      p.tLZ = -0.14; p.tRZ = 0.14;
      p.fL = 0.42 + lift(s) * 0.25; p.fR = 0.42 + lift(-s) * 0.25;
      p.hipsY = groundHip(p.tLX, p.kL, p.tRX, p.kR) + 0.02;
      p.hipsRZ = s * 0.07 * amp; p.spY = -s * 0.12 * amp;
      p.spX = -0.36 + brs - tired * 0.1; p.hdX = 0.32;
      const aL = axeOf(st.axeL || 0), aR = axeOf(st.axeR || 0);
      p.aLX = aL.m === 2 ? 1.55 : 0.95; p.eL = aL.m === 2 ? 0.45 : 0.75; p.aLZ = -0.22; p.xL = -0.45;
      p.aRX = aR.m === 2 ? 1.55 : 0.95; p.eR = aR.m === 2 ? 0.45 : 0.75; p.aRZ = 0.22; p.xR = -0.45;
    } else {
      // vertical front-pointing: high overhead ice-axe swings
      p.tLX = 0.45 + lift(s) * 0.75 * amp; p.tRX = 0.45 + lift(-s) * 0.75 * amp;
      p.kL = -(0.75 + lift(s) * 0.6 * amp); p.kR = -(0.75 + lift(-s) * 0.6 * amp);
      p.tLZ = -0.2; p.tRZ = 0.2;
      p.fL = 0.55 + lift(s) * 0.2; p.fR = 0.55 + lift(-s) * 0.2;
      p.hipsY = groundHip(0.45, -0.75, 0.45, -0.75) + 0.02 + Math.abs(s) * 0.03 * amp;
      p.hipsRX = 0; p.hipsRZ = s * 0.06 * amp;
      p.spX = -0.14 + brs - tired * 0.12 + rope * 0.1; p.hdX = 0.45 + tired * -0.2;
      p.spY = s * 0.08 * amp;
      for (const sd of ['L', 'R']) {
        const a = axeOf(st['axe' + sd] || 0); const sgn = sd === 'L' ? -1 : 1;
        let ax = 2.55, el = 0.35, psi = -0.1, z = 0.22 * sgn;
        if (a.m === 2) { ax = 2.85 + (sd === 'L' ? 0 : 0.08); el = 0.22; psi = -0.05; z = 0.18 * sgn; }
        else if (a.m === 1) {
          const u = a.u;
          if (u < 0.5) { const k = ease(u / 0.5); ax = lerp(2.6, 2.2, k); el = lerp(0.35, 1.7, k); psi = lerp(-0.1, 0.9, k); }
          else { const k = ease((u - 0.5) / 0.5); ax = lerp(2.2, 2.85, k); el = lerp(1.7, 0.25, k); psi = lerp(0.9, -0.5, k); }
        } else { ax = 1.8; el = 1.0; psi = -0.2; z = 0.3 * sgn; }
        if (sd === 'L') { p.aLX = ax; p.eL = el; p.xL = psi; p.aLZ = z; } else { p.aRX = ax; p.eR = el; p.xR = psi; p.aRZ = z; }
      }
    }
    if (st.slipping) { const f = Math.sin(t * 16); p.tLX += f * 0.35; p.tRX -= f * 0.35; p.hipsRZ += f * 0.1; p.spX += 0.12; }
  } else if (mode === 'ladder') {
    const s = Math.sin(ph), c = Math.cos(ph);
    const wob = Math.sin(t * 3.1) * (0.12 + hyp * 0.18) + (st.slipping ? Math.sin(t * 14) * 0.25 : 0);
    p.aLZ = -(1.15 + wob * 0.5); p.aRZ = 1.15 - wob * 0.5; p.aLX = 0.15; p.aRX = 0.15; p.eL = 0.25; p.eR = 0.25;
    p.xL = 0.05 + wob * 0.2; p.xR = 0.05 - wob * 0.2;
    const amp = clamp(sp / 1.2, 0, 1.1);
    p.tLX = 0.25 + s * 0.35 * amp; p.tRX = 0.25 - s * 0.35 * amp;
    p.kL = -(0.5 + Math.max(0, c) * 0.5 * amp); p.kR = -(0.5 + Math.max(0, -c) * 0.5 * amp);
    p.tLZ = -0.1; p.tRZ = 0.1; p.fL = 0.0; p.fR = 0.0;
    p.hipsY = groundHip(p.tLX, p.kL, p.tRX, p.kR);
    p.spZ = wob * 0.6; p.hipsRZ = -wob * 0.3; p.spX = -0.12 + brs; p.hdX = 0.15 - tired * 0.2; p.hdZ = -wob * 0.3;
  } else if (mode === 'fall') {
    const f = t * 11;
    p.aLX = 1.9 + Math.sin(f) * 1.0; p.aRX = 1.9 + Math.sin(f + 2.1) * 1.0;
    p.aLZ = -1.0 + Math.sin(f * 0.7) * 0.3; p.aRZ = 1.0 + Math.sin(f * 0.8 + 1) * 0.3;
    p.eL = 0.7; p.eR = 0.7; p.xL = Math.sin(f) * 0.8; p.xR = Math.sin(f + 2) * 0.8;
    p.tLX = 0.6 + Math.sin(f * 0.9) * 0.6; p.tRX = 0.6 + Math.sin(f * 0.9 + 3) * 0.6;
    p.tLZ = -0.3; p.tRZ = 0.3; p.kL = -0.8; p.kR = -0.8; p.fL = 0.3; p.fR = 0.3;
    p.spX = -0.3; p.hdX = 0.2; p.hipsY = 0;
    p.gRX = ud.tumble * 1.0; p.gRZ = Math.sin(ud.tumble * 0.35) * 0.9; p.gRY = ud.tumble * 0.15;
  } else if (mode === 'arrest') {
    const dig = Math.sin(t * 13) * 0.07;
    p.gRX = -Math.PI / 2 + Math.min(sl, 1.3) * 0.92; p.gY = -0.66; p.gRZ = 0;
    p.aLX = 1.95 + dig; p.aRX = 1.95 - dig; p.aLZ = -0.38; p.aRZ = 0.38; p.eL = 0.5; p.eR = 0.5;
    p.xL = -1.05; p.xR = -1.05;
    p.spX = 0.2 + Math.sin(t * 6) * 0.03; p.hdX = 0.65;
    p.tLX = -0.1 + Math.sin(t * 9) * 0.08; p.tRX = -0.1 - Math.sin(t * 9) * 0.08; p.tLZ = -0.14; p.tRZ = 0.14;
    p.kL = -0.2; p.kR = -0.25; p.fL = 0.9; p.fR = 0.9; p.hipsY = 0;
  } else if (mode === 'brace') {
    const shake = Math.sin(t * 22) * 0.015 * (0.5 + rope);
    p.tLX = 1.0; p.tRX = 0.9; p.kL = -1.55; p.kR = -1.45; p.tLZ = -0.28; p.tRZ = 0.28; p.fL = 0.25; p.fR = 0.25;
    p.hipsY = groundHip(1.0, -1.55, 0.9, -1.45) + shake;
    p.spX = 0.22 + rope * 0.18; p.hdX = 0.05; p.hdY = 0;
    p.aLX = 1.25; p.aRX = 1.25; p.aLZ = -0.2; p.aRZ = 0.2; p.eL = 0.35; p.eR = 0.35;
    p.xL = -0.35; p.xR = -0.35; p.hipsRX = 0; p.spZ = shake * 2;
  } else if (mode === 'down') {
    const dk = st.down && st.down.kind;
    if (dk === 'hang' || dk === 'clip') {
      // dangling on the rope, scrambling upward
      const sc = Math.sin(t * 7);
      p.hipsY = -0.1; p.spX = 0.18; p.hdX = 0.55;
      p.aLX = 2.45 + sc * 0.3; p.aRX = 2.45 - sc * 0.3; p.aLZ = -0.22; p.aRZ = 0.22; p.eL = 0.45; p.eR = 0.45;
      p.tLX = 0.25 + sc * 0.35; p.tRX = 0.25 - sc * 0.35; p.kL = -0.55; p.kR = -0.55;
    } else if (dk === 'knock') {
      // knocked flat in snow, pushing back up
      p.gRX = -1.25; p.gY = -0.6;
      p.aLX = 1.3; p.aRX = 1.3; p.eL = 0.5; p.eR = 0.5; p.aLZ = -0.45; p.aRZ = 0.45;
      p.tLX = 0.15; p.tRX = -0.1; p.kL = -0.4; p.kR = -0.35; p.hdX = 0.45;
    } else {
      // exhausted kneeling slump
      p.hipsY = -0.43; p.tLX = 0.15; p.tRX = 0.15; p.kL = -1.45; p.kR = -1.45; p.tLZ = -0.2; p.tRZ = 0.2; p.fL = 0.5; p.fR = 0.5;
      p.spX = -0.55 + brs * 2; p.hdX = 0.45; p.aLX = 0.35; p.aRX = 0.35; p.eL = 0.25; p.eR = 0.25; p.aLZ = -0.25; p.aRZ = 0.25;
      p.xL = -0.2; p.xR = -0.2; p.hdZ = Math.sin(t * 0.8) * 0.1;
    }
  } else if (mode === 'rest') {
    // Catch breath on both feet, weight on the downhill boot. Keep the harness
    // at rope height so the tie-in doesn't float when the player stops.
    p.tLX = 0.24; p.tRX = -0.04; p.kL = -0.28; p.kR = -0.10;
    p.tLZ = -0.145; p.tRZ = 0.12;
    p.hipsY = groundHip(p.tLX, p.kL, p.tRX, p.kR);
    p.hipsRZ = Math.sin(t * 0.86) * 0.023;
    p.spX = -0.12 + brs * 1.7 - tired * 0.16;
    p.hdX = 0.13 + Math.sin(t * 0.47) * 0.075; p.hdY = Math.sin(t * 0.58) * 0.35;
    p.aLX = -0.15; p.aRX = 0.13; p.eL = 0.29; p.eR = 0.5;
    p.aLZ = -0.19; p.aRZ = 0.18; p.xL = -0.38; p.xR = -0.52;
    if (emote === 'wave') { p.aRX = 2.9; p.aRZ = 0.3; p.eR = 0.5 + Math.sin(t * 9) * 0.45; p.xR = 0.1; }
  } else if (mode === 'summit') {
    const hop = Math.abs(Math.sin(t * 4.5));
    p.tLX = 0.15; p.tRX = 0.15; p.kL = -0.3 - hop * 0.3; p.kR = -0.3 - hop * 0.3; p.tLZ = -0.2; p.tRZ = 0.2;
    p.hipsY = groundHip(0.15, -0.3, 0.15, -0.3) + hop * 0.12;
    p.aLX = 2.75 + Math.sin(t * 4.5) * 0.12; p.aRX = 2.75 - Math.sin(t * 4.5) * 0.12; p.aLZ = -0.5; p.aRZ = 0.5; p.eL = 0.15; p.eR = 0.15;
    p.xL = -0.0; p.xR = 0.0; p.spX = 0.1; p.hdX = 0.4; p.spZ = Math.sin(t * 2.25) * 0.05;
  }

  // ---- emote overlay (walk/emote/rest/summit when roughly stationary)
  if (emote && (mode === 'emote' || mode === 'walk' || mode === 'rest' || mode === 'summit') && sp < 0.6) {
    if (emote === 'wave') {
      p.aRX = 2.85; p.aRZ = 0.35; p.eR = 0.45 + Math.sin(t * 9) * 0.5; p.xR = 0.15; p.hdZ = 0.1; p.hdX = 0.1;
    } else if (emote === 'point') {
      p.aRX = 1.7; p.aRZ = 0.1; p.eR = 0.08; p.xR = -1.5; p.hdY = -0.35; p.spY = -0.25 + (p.spY || 0); p.aLX = 0.3; p.eL = 1.1; p.aLZ = -0.5;
    } else if (emote === 'shrug') {
      const sh = Math.sin(t * 5) * 0.08;
      p.aLX = 0.5; p.aRX = 0.5; p.aLZ = -0.65; p.aRZ = 0.65; p.eL = 1.3; p.eR = 1.3; p.xL = 0.3; p.xR = 0.3; p.hdZ = 0.2; p.spZ = 0.06 + sh;
      p.hipsY = (p.hipsY || 0) + Math.abs(sh) * 0.1;
    } else if (emote === 'summit') {
      const hop = Math.abs(Math.sin(t * 4.5));
      p.aLX = 2.75; p.aRX = 2.75; p.aLZ = -0.5; p.aRZ = 0.5; p.eL = 0.15; p.eR = 0.15; p.xL = 0; p.xR = 0; p.hdX = 0.4;
      p.hipsY = (p.hipsY || 0) + hop * 0.1;
    }
  }
  // exhaustion head droop + slow sway for high hypoxia (visible to others)
  if (hyp > 0.5 && mode !== 'fall' && mode !== 'arrest') { p.hdZ = (p.hdZ || 0) + Math.sin(t * 0.9) * (hyp - 0.5) * 0.3; }
}

function frameFor(obj, st, dt) {
  const u = obj.userData;
  const mode = POSE_MODES.includes(st.mode) ? st.mode : 'walk';
  u.t += dt;
  const sp = Math.max(0, st.speed || 0);
  if (st.stepPhase != null) u.phase = st.stepPhase * TAU; else u.phase += dt * clamp(sp, 0, 3) * 3.4;
  if (mode === 'fall') u.tumble += dt * (5 + Math.min(sp, 25) * 0.25); else if (u.lastMode === 'fall') u.tumble = 0;
  const target = {}; for (const k of CH) target[k] = 0;
  computePose(target, st, u, u.t);
  // cross-fade on mode change
  if (u.lastMode !== mode) {
    u.from = {}; for (const k of CH) u.from[k] = u.pose[k];
    if (u.lastMode === 'fall') { for (const k of ['gRX', 'gRY', 'gRZ']) { const a = u.from[k]; u.from[k] = a - Math.round(a / TAU) * TAU; } }
    u.blendT = 0; u.lastMode = mode;
  }
  const dur = mode === 'fall' ? 0.15 : 0.28;
  if (u.blendT < 1) u.blendT = Math.min(1, u.blendT + dt / dur);
  const k = ease(u.blendT);
  for (const c of CH) u.pose[c] = u.blendT < 1 && u.from ? lerp(u.from[c], target[c], k) : target[c];
  return mode;
}

const _tmpV = new THREE.Vector3();
export function updateClimber(obj, st, dt, camDist = 10) {
  const u = obj.userData; if (!u.isClimber || !u.geos) return;
  if (st.lamp !== undefined && !!st.lamp !== u.lamp) setClimberLamp(obj, st.lamp);
  if (u.placed && st.x !== undefined) {
    obj.position.set(st.x, st.y, st.z);
    obj.rotation.y = st.yaw || 0;
  }
  // LOD
  if (u.lodMode === 'auto') {
    if (u.lod === 'near' && camDist > 62) applyLod(obj, 'far');
    else if (u.lod === 'far' && camDist < 52) applyLod(obj, 'near');
  }
  dt = Math.min(dt, 0.1);
  frameFor(obj, st, dt);
  const p = u.pose, b = u.bones;
  u.rg.position.y = HIP_Y + p.gY;
  u.rg.rotation.set(p.gRX, p.gRY, p.gRZ);
  if (u.lod === 'far') { // far LOD: no bone work; just lean from the pose
    u.sg.rotation.x = p.spX * 0.5;
    return;
  }
  b.hips.position.y = BONE_DEF[1][3] + p.hipsY;
  b.hips.rotation.set(p.hipsRX, p.hipsRY, p.hipsRZ);
  b.spine.rotation.set(p.spX, p.spY, p.spZ);
  b.head.rotation.set(p.hdX, p.hdY, p.hdZ);
  const body = p.hipsRX + p.spX;
  b.shL.rotation.set(p.aLX, p.aLY, p.aLZ); b.elL.rotation.x = p.eL; b.axL.rotation.x = p.xL - (body + p.aLX + p.eL);
  b.shR.rotation.set(p.aRX, p.aRY, p.aRZ); b.elR.rotation.x = p.eR; b.axR.rotation.x = p.xR - (body + p.aRX + p.eR);
  b.thL.rotation.set(p.tLX, 0, p.tLZ); b.knL.rotation.x = p.kL; b.anL.rotation.x = p.fL - (p.hipsRX + p.tLX + p.kL);
  b.thR.rotation.set(p.tRX, 0, p.tRZ); b.knR.rotation.x = p.kR; b.anR.rotation.x = p.fR - (p.hipsRX + p.tRX + p.kR);
  updatePuffs(obj, st, dt, camDist);
}

function updatePuffs(obj, st, dt, camDist) {
  const u = obj.userData, f = u.pf, g = u.puffs.geometry;
  if (camDist > 45) { u.puffs.visible = false; return; } u.puffs.visible = true;
  const hyp = st.hypoxia || 0;
  let br = st.breath;
  if (br == null) { u.breathT += dt * (0.4 + hyp * 0.6 + Math.min(st.speed || 0, 3) * 0.1); br = u.breathT % 1; }
  if (u.breathPrev < 0.5 && br >= 0.5 && st.mode !== 'fall') {
    const i = f.next; f.next = (f.next + 1) % N_PUFF;
    f.age[i] = 0; f.vx[i] = (Math.random() - 0.5) * 0.15; f.vy[i] = 0.1 + Math.random() * 0.1; f.vz[i] = -0.35 - Math.random() * 0.2;
  }
  u.breathPrev = br;
  const pos = g.attributes.position.array, sz = g.attributes.aSize.array, al = g.attributes.aAlpha.array;
  const px = 0, py = 1.585 - HIP_Y + 0.0, pz = -0.2;
  for (let i = 0; i < N_PUFF; i++) {
    f.age[i] += dt; const a = f.age[i], life = 1.1;
    if (a > life) { al[i] = 0; sz[i] = 0; continue; }
    const k = a / life;
    pos[i * 3] = px + f.vx[i] * a; pos[i * 3 + 1] = py + f.vy[i] * a + a * a * 0.05; pos[i * 3 + 2] = pz + f.vz[i] * a * (1 - 0.4 * k);
    sz[i] = 0.07 + k * 0.28; al[i] = (1 - k) * (1 - k) * 0.55 * (0.5 + hyp * 0.5 + 0.3);
  }
  g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true;
}

// ---------------------------------------------------------------------------------------------------------- climbing rope
// High-visibility dynamic alpine rope: instanced segments that shift colour from safety coral (slack) ->
// sunflower gold (taut) -> hot crimson-white (shock load) and subtly thicken under tension.
export function makeRope(opts = {}) {
  const n = opts.maxSegments || 48;
  const g = new THREE.CylinderGeometry(0.036, 0.036, 1, 6, 1, true);
  g.translate(0, 0.5, 0);
  g.rotateX(Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05, emissive: 0x220810, emissiveIntensity: 0.35 });
  const mesh = new THREE.InstancedMesh(g, m, n);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.userData.tmp = {
    o: new THREE.Object3D(),
    c: new THREE.Color(),
    slack: new THREE.Color(opts.color != null ? opts.color : 0xff5a36),
    mid: new THREE.Color(0xffd23a),
    taut: new THREE.Color(0xff2e63),
  };
  return mesh;
}

export function updateRope(obj, points, count, tension, nodeTension) {
  const T = obj.userData.tmp;
  if (!T || !points || count < 2) return;
  const segs = Math.min(count - 1, obj.instanceMatrix.count);
  const perSeg = tension && tension.length ? (count - 1) / tension.length : 1;
  for (let i = 0; i < segs; i++) {
    const ax = points[i * 3], ay = points[i * 3 + 1], az = points[i * 3 + 2];
    const bx = points[i * 3 + 3], by = points[i * 3 + 4], bz = points[i * 3 + 5];
    const L = Math.hypot(bx - ax, by - ay, bz - az) || 0.001;
    const tSeg = tension ? tension[Math.min(tension.length - 1, Math.floor(i / perSeg))] : 0;
    const tNode = nodeTension && i < nodeTension.length ? nodeTension[i] : tSeg;
    const t = clamp(Math.max(tSeg, tNode * 0.85), 0, 1);
    const rad = 1.0 + t * 0.16;
    T.o.position.set(ax, ay, az);
    T.o.lookAt(bx, by, bz);
    T.o.scale.set(rad, rad, L);
    T.o.updateMatrix();
    obj.setMatrixAt(i, T.o.matrix);
    if (t < 0.6) T.c.copy(T.slack).lerp(T.mid, t / 0.6);
    else T.c.copy(T.mid).lerp(T.taut, (t - 0.6) / 0.4);
    obj.setColorAt(i, T.c);
  }
  obj.count = segs;
  obj.instanceMatrix.needsUpdate = true;
  if (obj.instanceColor) obj.instanceColor.needsUpdate = true;
}
