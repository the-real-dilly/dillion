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
import { vcMaterial } from './look.js?v=20261210164520';
import { mergeBufferGeometries } from '../vendor/jsm/utils/BufferGeometryUtils.js';

export const POSE_MODES = ['walk', 'climb', 'ladder', 'fall', 'arrest', 'brace', 'down', 'rest', 'summit', 'emote'];

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------------------------------------------------- skeleton
// name, parent, rest world position
const BONE_DEF = [
  ['root', null, 0, 0, 0],
  ['hips', 'root', 0, 0.95, 0],
  ['spine', 'hips', 0, 1.0, 0],
  ['head', 'spine', 0, 1.5, 0],
  ['shL', 'spine', -0.34, 1.42, 0], ['elL', 'shL', -0.34, 1.10, 0], ['haL', 'elL', -0.34, 0.80, 0], ['axL', 'haL', -0.34, 0.80, 0],
  ['shR', 'spine', 0.34, 1.42, 0], ['elR', 'shR', 0.34, 1.10, 0], ['haR', 'elR', 0.34, 0.80, 0], ['axR', 'haR', 0.34, 0.80, 0],
  ['thL', 'hips', -0.14, 0.95, 0], ['knL', 'thL', -0.14, 0.5, 0], ['anL', 'knL', -0.14, 0.13, 0],
  ['thR', 'hips', 0.14, 0.95, 0], ['knR', 'thR', 0.14, 0.5, 0], ['anR', 'knR', 0.14, 0.13, 0]
];
const BI = {}; BONE_DEF.forEach((b, i) => { BI[b[0]] = i; });
const HIP_Y = 0.95;
const L_THIGH = 0.45, L_SHIN = 0.37, ANKLE_H = 0.13;

// ---------------------------------------------------------------------------------------------------------- geometry
const UNIT_SPH = new THREE.SphereGeometry(1, 7, 5);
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
    ell(bone, color, x, y, z, rx, ry, rz) { api.add(UNIT_SPH, bone, color, x, y, z, 0, 0, 0, rx, ry, rz); },
    box(bone, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) { api.add(new THREE.BoxGeometry(w, h, d), bone, color, x, y, z, rx, ry, rz); },
    cyl(bone, color, x, y, z, rt, rb, h, seg = 6, rx = 0, ry = 0, rz = 0) { api.add(new THREE.CylinderGeometry(rt, rb, h, seg, 1), bone, color, x, y, z, rx, ry, rz); },
    cone(bone, color, x, y, z, r, h, seg, rx = 0, ry = 0, rz = 0) { api.add(new THREE.ConeGeometry(r, h, seg, 1), bone, color, x, y, z, rx, ry, rz); },
    tube(bone, color, p0, p1, r, seg = 5) {
      const d = new THREE.Vector3().subVectors(p1, p0); const len = d.length(); d.normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(_UP, d); const e = new THREE.Euler().setFromQuaternion(q);
      const m = p0.clone().add(p1).multiplyScalar(0.5);
      api.cyl(bone, color, m.x, m.y, m.z, r, r, len, seg, e.x, e.y, e.z);
    },
    build() { const g = mergeBufferGeometries(list, false); list.forEach((x) => x.dispose()); return g; }
  };
  return api;
}

const LENS = [0x7af0ff, 0xffb347, 0xff7ad9, 0xa6ff7a];

function buildBody(look) {
  const b = Builder(true);
  const suit = look.suit, acc = look.accent, hel = look.helmet, pk = look.pack, pat = look.pattern | 0;
  const ink = 0x1a2236, steel = 0xb9c4d8, sole = 0x232b3d;
  const suitD = shade(suit, 0.86), suitL = shade(suit, 1.07);
  const yoke = pat === 2 ? acc : suit;
  const harness = lum(acc) > 0.35 && lum(suit) < 0.7 ? acc : (lum(suit) > 0.6 ? 0x1a2236 : 0xffd21f);

  // pelvis + torso baffles
  b.ell('hips', suitD, 0, 0.99, 0, 0.29, 0.13, 0.22);
  b.ell('spine', pat === 1 ? acc : suit, 0, 1.13, 0, 0.30, 0.115, 0.225);
  b.ell('spine', suitL, 0, 1.28, 0, 0.315, 0.115, 0.23);
  b.ell('spine', yoke, 0, 1.42, 0, 0.30, 0.11, 0.215);
  b.ell('spine', acc, 0, 1.53, 0, 0.165, 0.065, 0.15);          // collar
  if (pat === 3) { // side stripes
    b.box('spine', acc, -0.305, 1.28, 0, 0.035, 0.42, 0.14); b.box('spine', acc, 0.305, 1.28, 0, 0.035, 0.42, 0.14);
  }
  // harness: belt, leg loops, tie-in
  b.add(new THREE.CylinderGeometry(1, 1, 0.07, 8), 'hips', harness, 0, 1.03, 0, 0, 0, 0, 0.31, 1, 0.235); // belt
  b.box('hips', harness, 0, 0.87, -0.2, 0.52, 0.05, 0.05);
  b.box('hips', steel, 0, 1.03, -0.255, 0.1, 0.1, 0.035);        // tie-in ring/carabiner
  b.box('hips', 0xff5a36, 0, 1.03, -0.28, 0.03, 0.04, 0.03);      // rope knot
  // shoulder straps
  b.box('spine', shade(pk, 0.8), -0.15, 1.34, -0.2, 0.06, 0.32, 0.03, -0.12);
  b.box('spine', shade(pk, 0.8), 0.15, 1.34, -0.2, 0.06, 0.32, 0.03, -0.12);

  // arms
  for (const [s, side] of [[-1, 'L'], [1, 'R']]) {
    const x = 0.35 * s;
    b.ell('sh' + side, yoke, x, 1.43, 0, 0.17, 0.14, 0.16);
    b.ell('sh' + side, pat === 1 ? suit : suitL, x, 1.29, 0, 0.145, 0.115, 0.14);
    b.ell('sh' + side, suitD, x, 1.16, 0, 0.14, 0.11, 0.135);
    b.ell('el' + side, suitL, x, 1.02, 0, 0.13, 0.11, 0.128);
    b.ell('el' + side, suit, x, 0.9, 0, 0.125, 0.105, 0.122);
    b.box('ha' + side, acc, x, 0.75, -0.01, 0.17, 0.16, 0.19);
    b.box('ha' + side, shade(acc, 0.8), x, 0.69, -0.08, 0.12, 0.08, 0.1);
    if (pat === 3) b.box('sh' + side, acc, x + 0.14 * s, 1.2, 0, 0.03, 0.3, 0.07);
    // ice axe (bound to the axe bone so it can be re-aimed in the hand)
    const ab = 'ax' + side, ay = 0.8;
    b.cyl(ab, 0xff8a1f, x, ay + 0.04, 0, 0.024, 0.024, 0.78, 5);
    b.box(ab, steel, x, ay + 0.44, 0, 0.065, 0.065, 0.13);
    b.cone(ab, steel, x, ay + 0.44, -0.18, 0.045, 0.26, 5, -Math.PI / 2);
    b.box(ab, steel, x, ay + 0.44, 0.11, 0.035, 0.08, 0.1);
    b.cone(ab, steel, x, ay - 0.4, 0, 0.026, 0.14, 5, Math.PI);
    b.box(ab, ink, x, ay + 0.17, 0, 0.06, 0.13, 0.06); // grip
  }

  // legs + boots + crampons
  for (const [s, side] of [[-1, 'L'], [1, 'R']]) {
    const x = 0.15 * s;
    b.ell('th' + side, suitL, x, 0.84, 0, 0.18, 0.14, 0.175);
    b.ell('th' + side, suit, x, 0.69, 0, 0.175, 0.13, 0.17);
    b.ell('kn' + side, pat === 1 ? acc : suitD, x, 0.51, -0.01, 0.155, 0.11, 0.155);
    b.ell('kn' + side, suit, x, 0.385, 0, 0.15, 0.115, 0.15);
    b.ell('kn' + side, acc, x, 0.255, 0, 0.14, 0.11, 0.145);      // gaiter
    if (pat === 3) b.box('th' + side, acc, x + 0.17 * s, 0.77, 0, 0.03, 0.32, 0.08);
    b.box('an' + side, ink, x, 0.075, -0.08, 0.2, 0.16, 0.4);
    b.box('an' + side, shade(acc, 0.75), x, 0.17, -0.0, 0.19, 0.06, 0.16);
    b.box('an' + side, sole, x, 0.012, -0.08, 0.215, 0.03, 0.42);
    // crampon: steel plate + spikes
    b.box('an' + side, steel, x, -0.012, -0.08, 0.17, 0.015, 0.34);
    for (const zz of [-0.2, -0.08, 0.04]) for (const xx of [-0.065, 0.065]) b.cone('an' + side, steel, x + xx, -0.045, zz, 0.02, 0.065, 4, Math.PI);
    b.cone('an' + side, steel, x - 0.035, -0.01, -0.31, 0.02, 0.09, 4, -Math.PI / 2);
    b.cone('an' + side, steel, x + 0.035, -0.01, -0.31, 0.02, 0.09, 4, -Math.PI / 2);
  }

  // backpack + O2 bottle + mat
  b.box('spine', pk, 0, 1.26, 0.33, 0.42, 0.44, 0.22);
  b.box('spine', shade(pk, 1.12), 0, 1.51, 0.33, 0.44, 0.09, 0.24);
  b.box('spine', shade(pk, 0.78), 0, 1.15, 0.45, 0.34, 0.18, 0.03);
  b.cyl('spine', acc, 0, 0.98, 0.37, 0.085, 0.085, 0.46, 6, 0, 0, Math.PI / 2);   // rolled mat
  b.cyl('spine', 0x14d6c8, 0.29, 1.2, 0.34, 0.075, 0.075, 0.52, 7);                // O2 bottle
  b.ell('spine', 0x14d6c8, 0.29, 1.46, 0.34, 0.075, 0.05, 0.075);
  b.box('spine', steel, 0.29, 1.52, 0.34, 0.06, 0.05, 0.06);                         // valve
  b.box('spine', 0xffd21f, 0.29, 1.0, 0.34, 0.09, 0.03, 0.09);                       // band
  b.tube('spine', ink, new THREE.Vector3(0.29, 1.54, 0.3), new THREE.Vector3(0.2, 1.56, 0.1), 0.017);
  b.tube('spine', ink, new THREE.Vector3(0.2, 1.56, 0.1), new THREE.Vector3(0.17, 1.52, -0.08), 0.017);

  // head: balaclava, helmet, goggles, mask, hose, lamp
  b.ell('head', 0x232b45, 0, 1.68, 0.0, 0.17, 0.18, 0.175);
  b.add(new THREE.SphereGeometry(1, 8, 4, 0, TAU, 0, Math.PI * 0.55), 'head', hel, 0, 1.69, 0.005, 0, 0, 0, 0.215, 0.19, 0.225);
  b.box('head', shade(hel, 0.8), 0, 1.77, -0.19, 0.19, 0.025, 0.1, 0.25);                // brim
  b.box('head', 0xfff3b0, 0, 1.8, -0.2, 0.08, 0.05, 0.035);                             // headlamp
  b.cyl('head', ink, 0, 1.69, 0, 0.185, 0.185, 0.065, 8);                                    // goggle strap
  const lens = LENS[pat % 4];
  b.box('head', lens, 0, 1.69, -0.175, 0.3, 0.1, 0.05);                                  // lens
  b.box('head', ink, 0, 1.69, -0.2, 0.32, 0.12, 0.02);
  b.ell('head', 0x2f3a58, 0, 1.6, -0.14, 0.115, 0.085, 0.105);                              // O2 mask
  b.cyl('head', acc, 0, 1.595, -0.23, 0.045, 0.045, 0.05, 6, Math.PI / 2);                     // mask valve
  b.tube('head', ink, new THREE.Vector3(0.11, 1.6, -0.13), new THREE.Vector3(0.2, 1.5, -0.08), 0.02);
  return b.build();
}

function buildFar(look) {
  const b = Builder(false);
  const suit = look.suit, acc = look.accent, hel = look.helmet, pk = look.pack;
  b.ell(0, suit, 0, 1.22, 0, 0.32, 0.4, 0.23);
  b.ell(0, shade(suit, 0.85), 0, 0.98, 0, 0.29, 0.14, 0.22);
  b.cyl(0, suit, -0.14, 0.5, 0, 0.14, 0.12, 0.9, 5);
  b.cyl(0, suit, 0.14, 0.5, 0, 0.14, 0.12, 0.9, 5);
  b.box(0, 0x1a2236, -0.14, 0.08, -0.06, 0.17, 0.16, 0.36);
  b.box(0, 0x1a2236, 0.14, 0.08, -0.06, 0.17, 0.16, 0.36);
  b.cyl(0, suit, -0.4, 1.15, 0, 0.1, 0.09, 0.62, 5);
  b.cyl(0, suit, 0.4, 1.15, 0, 0.1, 0.09, 0.62, 5);
  b.box(0, pk, 0, 1.3, 0.33, 0.44, 0.55, 0.24);
  b.ell(0, 0x232b45, 0, 1.66, 0, 0.15, 0.16, 0.155);
  b.add(new THREE.SphereGeometry(1, 6, 3, 0, TAU, 0, Math.PI * 0.55), 0, hel, 0, 1.675, 0, 0, 0, 0, 0.19, 0.17, 0.2);
  b.box(0, LENS[look.pattern % 4], 0, 1.675, -0.16, 0.27, 0.08, 0.04);
  b.box(0, acc, 0, 1.5, -0.2, 0.3, 0.1, 0.08);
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
  const skin = new THREE.SkinnedMesh(geo, mat); skin.name = 'climberBody'; skin.frustumCulled = false;
  skin.add(bones.root); skin.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(boneArr); skin.bind(skel, new THREE.Matrix4());
  sg.add(skin);

  const farGeo = buildFar(look);
  const far = new THREE.Mesh(farGeo, mat); far.name = 'climberFar'; far.visible = false; far.frustumCulled = false; sg.add(far);

  // breath puffs
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_PUFF * 3), 3));
  pg.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(N_PUFF), 1));
  pg.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(N_PUFF), 1));
  const puffs = new THREE.Points(pg, puffMat()); puffs.frustumCulled = false; puffs.renderOrder = 3; rg.add(puffs);

  // headlamp beam
  const beam = new THREE.Mesh((beamMat(), _beamGeo), _beamMat); beam.position.set(0, 1.775 - 1.5, -0.2); beam.rotation.x = -0.12; beam.visible = false; beam.frustumCulled = false; beam.renderOrder = 2;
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
  return obj.userData.bones.hips.localToWorld(out.set(0, 0.08, -0.26));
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
const slopeRad = (s) => { s = s || 0; return s > 1.7 ? s * Math.PI / 180 : s; };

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
  const tired = (1 - stam) * 0.6 + hyp * 0.5;
  const br = st.breath != null ? st.breath : (t * (0.35 + hyp * 0.5)) % 1;
  const brs = Math.sin(br * TAU) * (0.018 + hyp * 0.03 + (1 - stam) * 0.025);
  const ph = ud.phase;
  const rope = clamp(st.ropeTension || 0, 0, 1);
  const emote = st.emote;

  // ---- defaults: relaxed stance
  p.tLZ = -0.05; p.tRZ = 0.05; p.eL = 0.35; p.eR = 0.35; p.aLZ = -0.12; p.aRZ = 0.12;
  p.xL = -0.25; p.xR = -0.25;
  p.hdX = 0.0;

  if (mode === 'walk' || mode === 'emote' || mode === 'rest' || mode === 'summit' || mode === 'brace' || mode === 'down') {
    // handled below; walk falls through here
  }

  if (mode === 'walk' || (mode === 'emote' && !emote)) {
    const amp = clamp(sp / 1.6, 0, 1.25);
    const kick = sstep(0.35, 0.8, sl) * (sp > 0.1 ? 1 : 0); // kick-stepping up steep snow
    const s = Math.sin(ph), c = Math.cos(ph);
    const A = lerp(0.52, 0.8, kick) * amp;
    p.tLX = s * A + kick * 0.25 * amp * Math.max(0, c) + 0.04;
    p.tRX = -s * A + kick * 0.25 * amp * Math.max(0, -c) + 0.04;
    p.kL = -(0.1 + (0.75 + kick * 0.5) * Math.max(0, c) * amp);
    p.kR = -(0.1 + (0.75 + kick * 0.5) * Math.max(0, -c) * amp);
    // foot: swing leg toes up, kick-step snaps toes forward
    p.fL = Math.max(0, c) * 0.25 * amp + kick * Math.max(0, s) * 0.35;
    p.fR = Math.max(0, -c) * 0.25 * amp + kick * Math.max(0, -s) * 0.35;
    p.tLZ += -0.02 * amp; p.tRZ += 0.02 * amp;
    p.hipsRZ = s * 0.05 * amp; p.hipsRY = s * 0.1 * amp;
    p.spX = -(0.06 + 0.26 * sstep(0.05, 0.9, sl) * (sp > 0.05 ? 1 : 0.5)) + tired * -0.25 + brs - rope * -0.12;
    p.spY = -s * 0.12 * amp; p.spZ = -s * 0.04 * amp + Math.sin(t * 1.3) * hyp * 0.06;
    p.hdX = -p.spX * 0.7 - tired * 0.18; p.hdY = Math.sin(t * 0.5) * 0.25 * (1 - amp);
    p.aLX = -s * 0.5 * amp * lerp(1, 0.4, kick) + 0.05; p.aRX = 0.5 * Math.max(0, s) * amp * 0.2 + 0.3 - 0.2 * amp; // right arm carries the axe
    p.aLX = -s * 0.5 * amp + 0.05;
    p.aRX = 0.38 + s * 0.12 * amp;
    p.eL = 0.35 + 0.3 * amp; p.eR = 0.75;
    p.xL = -0.3; p.xR = -0.55 + s * 0.1 * amp;
    p.hipsY = groundHip(p.tLX, p.kL, p.tRX, p.kR) - Math.abs(s) * 0.012 * amp;
    if (st.slipping) {
      const f = Math.sin(t * 17);
      p.aLX = 1.4 + f * 0.7; p.aRX = 1.4 - f * 0.7; p.aLZ = -0.9; p.aRZ = 0.9; p.eL = 0.5; p.eR = 0.5;
      p.spX += 0.2; p.spZ += f * 0.12; p.tLX += f * 0.3; p.tRX -= f * 0.3; p.xL = -0.2; p.xR = -0.2;
      p.hipsY = groundHip(p.tLX, p.kL, p.tRX, p.kR);
    }
    if (mode === 'walk' && sp < 0.15 && st.mode !== 'emote') { // idle sway
      p.hipsRZ += Math.sin(t * 0.9) * 0.03; p.hipsY += brs;
    }
  } else if (mode === 'climb') {
    const s = Math.sin(ph), c = Math.cos(ph);
    const amp = clamp(Math.max(sp / 1.1, 0.0), 0, 1.2);
    const lift = (x) => Math.max(0, x);
    // front-pointing: knees bent, toes in; steps alternate with stepPhase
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
    if (st.slipping) { const f = Math.sin(t * 16); p.tLX += f * 0.35; p.tRX -= f * 0.35; p.hipsRZ += f * 0.1; p.spX += 0.12; }
  } else if (mode === 'ladder') {
    const s = Math.sin(ph), c = Math.cos(ph);
    const wob = Math.sin(t * 3.1) * (0.12 + hyp * 0.18) + (st.slipping ? Math.sin(t * 14) * 0.25 : 0);
    p.aLZ = -(1.15 + wob * 0.5); p.aRZ = 1.15 - wob * 0.5; p.aLX = 0.15; p.aRX = 0.15; p.eL = 0.25; p.eR = 0.25;
    p.xL = 0.05 + wob * 0.2; p.xR = 0.05 - wob * 0.2;
    const amp = clamp(sp / 0.8, 0, 1);
    p.tLX = 0.25 + s * 0.3 * amp; p.tRX = 0.25 - s * 0.3 * amp;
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
    // arms reach toward the snow (body-front), axe pick dug in beside the shoulder
    p.aLX = 1.95 + dig; p.aRX = 1.95 - dig; p.aLZ = -0.38; p.aRZ = 0.38; p.eL = 0.5; p.eR = 0.5;
    p.xL = -1.05; p.xR = -1.05;
    p.spX = 0.2 + Math.sin(t * 6) * 0.03; p.hdX = 0.65; // head up so the goggles face forward
    p.tLX = -0.1 + Math.sin(t * 9) * 0.08; p.tRX = -0.1 - Math.sin(t * 9) * 0.08; p.tLZ = -0.14; p.tRZ = 0.14;
    p.kL = -0.2; p.kR = -0.25; p.fL = 0.9; p.fR = 0.9; p.hipsY = 0;
  } else if (mode === 'brace') {
    // low squat leaning away from the rope pull, axes planted in front
    const shake = Math.sin(t * 22) * 0.015 * (0.5 + rope);
    p.tLX = 1.0; p.tRX = 0.9; p.kL = -1.55; p.kR = -1.45; p.tLZ = -0.28; p.tRZ = 0.28; p.fL = 0.25; p.fR = 0.25;
    p.hipsY = groundHip(1.0, -1.55, 0.9, -1.45) + shake;
    p.spX = 0.22 + rope * 0.18; p.hdX = 0.05; p.hdY = 0;
    p.aLX = 1.25; p.aRX = 1.25; p.aLZ = -0.2; p.aRZ = 0.2; p.eL = 0.35; p.eR = 0.35;
    p.xL = -0.35; p.xR = -0.35; p.hipsRX = 0; p.spZ = shake * 2;
  } else if (mode === 'down') {
    // exhausted kneeling slump
    p.hipsY = -0.43; p.tLX = 0.15; p.tRX = 0.15; p.kL = -1.45; p.kR = -1.45; p.tLZ = -0.2; p.tRZ = 0.2; p.fL = 0.5; p.fR = 0.5;
    p.spX = -0.55 + brs * 2; p.hdX = 0.45; p.aLX = 0.35; p.aRX = 0.35; p.eL = 0.25; p.eR = 0.25; p.aLZ = -0.25; p.aRZ = 0.25;
    p.xL = -0.2; p.xR = -0.2; p.hdZ = Math.sin(t * 0.8) * 0.1;
  } else if (mode === 'rest') {
    p.hipsY = -0.74; p.tLX = 1.8; p.tRX = 1.8; p.kL = -1.55; p.kR = -1.55; p.tLZ = -0.3; p.tRZ = 0.3; p.fL = 0.6; p.fR = 0.6;
    p.spX = 0.18 + brs * 1.5; p.hdX = -0.05 + Math.sin(t * 0.4) * 0.1; p.hdY = Math.sin(t * 0.3) * 0.3;
    p.aLX = 1.15; p.aRX = 1.15; p.eL = 1.0; p.eR = 1.0; p.aLZ = -0.2; p.aRZ = 0.2; p.xL = -0.3; p.xR = -0.3;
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
