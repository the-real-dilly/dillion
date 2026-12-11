// Dilly Motorsport - procedural car meshes (Formula Brine open-wheelers + Pickle Cup stock cars).
// Zero assets: geometry, liveries (canvas) and effects are all generated here.
// Group origin = ground centre under the car, +Z forward, +X to the car's right (three.js right-handed).
// updateCarMesh applies the pose: yaw about +Y (0 = +Z), pitch positive = nose UP, roll positive = right side DOWN.
import * as THREE from 'three';
import { mergeBufferGeometries } from '../vendor/jsm/utils/BufferGeometryUtils.js';
import { ATLAS, LIVERIES, drawLivery, getLivery } from './liveries.js?v=20261211164850';

export { LIVERIES };
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q = THREE.Quaternion;
const UP = new V3(0, 1, 0);
const TAU = Math.PI * 2;
const LOD_FAR = 55; // metres: beyond this the single-draw far mesh is shown
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sgnPow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

// ---------------------------------------------------------------- geometry helpers
function prep(g, keep) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
function xf(g, m) { g.applyMatrix4(m); return g; }
function box(w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.applyMatrix4(new M4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z); return g;
}
function sph(r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 14) { const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)); g.scale(sx, sy, sz); g.translate(x, y, z); return g; }
function bar(a, b, w, d) { // box whose long axis runs a->b
  a = new V3(...a); b = new V3(...b); const dir = b.clone().sub(a); const len = dir.length();
  const g = new THREE.BoxGeometry(w, len, d);
  const q = new Q().setFromUnitVectors(UP, dir.normalize());
  g.applyMatrix4(new M4().compose(a.clone().add(b).multiplyScalar(0.5), q, new V3(1, 1, 1))); return g;
}
function cyl(a, b, r, seg = 6) {
  a = new V3(...a); b = new V3(...b); const dir = b.clone().sub(a); const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
  const q = new Q().setFromUnitVectors(UP, dir.normalize());
  g.applyMatrix4(new M4().compose(a.clone().add(b).multiplyScalar(0.5), q, new V3(1, 1, 1))); return g;
}
function tube(pts, r, segs = 20, rad = 6) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p)), false, 'catmullrom', 0.4);
  return new THREE.TubeGeometry(c, segs, r, rad, false);
}
function quad(p0, p1, p2, p3, uv) { // 4 points CCW seen from the visible side
  const g = new THREE.BufferGeometry();
  const P = [p0, p1, p2, p0, p2, p3].flat();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const a = new V3(...p0), b = new V3(...p1), c = new V3(...p2);
  const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  g.setAttribute('normal', new THREE.Float32BufferAttribute([...n.toArray(), ...n.toArray(), ...n.toArray(), ...n.toArray(), ...n.toArray(), ...n.toArray()], 3));
  const u = uv || [[0, 0], [1, 0], [1, 1], [0, 1]];
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u[0], u[1], u[2], u[0], u[2], u[3]].flat(), 2));
  return g;
}
function ringPts(s, n) {
  const pts = []; const e = s.e || 2.4; const ym = (s.yb + s.yt) / 2, hh = (s.yt - s.yb) / 2, cx = s.cx || 0;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU; let x = s.hw * sgnPow(Math.cos(t), 2 / e); const y = hh * sgnPow(Math.sin(t), 2 / e);
    if (s.tp) x *= 1 - s.tp * ((y / hh + 1) / 2);
    pts.push([cx + x, ym + y]);
  }
  return pts;
}
function loft(secs, n = 18, caps = true) {
  const P = [], I = [];
  secs.forEach((s) => ringPts(s, n).forEach(([x, y]) => P.push(x, y, s.z)));
  for (let j = 0; j < secs.length - 1; j++) for (let i = 0; i < n; i++) {
    const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n; I.push(a, c, b, b, c, d);
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  // orient outwards
  const pa = g.attributes.position, na = g.attributes.normal; let acc = 0;
  for (let j = 0; j < secs.length; j++) for (let i = 0; i < n; i++) { const k = j * n + i; const s = secs[j]; acc += na.getX(k) * (pa.getX(k) - (s.cx || 0)) + na.getY(k) * (pa.getY(k) - (s.yb + s.yt) / 2); }
  if (acc < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
  g = prep(g, ['position', 'normal']);
  const out = [g];
  if (caps) [[secs[0], secs[1]], [secs[secs.length - 1], secs[secs.length - 2]]].forEach(([s, nb]) => {
    const dirZ = s.z > nb.z ? 1 : -1; const pts = ringPts(s, n); const cx = s.cx || 0, cy = (s.yb + s.yt) / 2; const pos = [], nor = [];
    for (let i = 0; i < n; i++) {
      let a = pts[i], b = pts[(i + 1) % n]; const cz = (a[0] - cx) * (b[1] - cy) - (a[1] - cy) * (b[0] - cx); if (cz * dirZ < 0) [a, b] = [b, a];
      pos.push(cx, cy, s.z, a[0], a[1], s.z, b[0], b[1], s.z); for (let k = 0; k < 3; k++) nor.push(0, 0, dirZ);
    }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.push(cg);
  });
  return out.length === 1 ? out[0] : mergeBufferGeometries(out);
}
// side profile polygon [[z,y]..] extruded across x in [x0,x1]
function sideProf(pts, x0, x1) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: x1 - x0, bevelEnabled: false, curveSegments: 4 });
  g.applyMatrix4(new M4().makeBasis(new V3(0, 0, 1), new V3(0, 1, 0), new V3(-1, 0, 0))); g.translate(x1, 0, 0); return g;
}
// plan polygon [[x,z]..] extruded upward y0..y1
function planPoly(pts, y0, y1) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false });
  g.applyMatrix4(new M4().makeBasis(new V3(1, 0, 0), new V3(0, 0, -1), new V3(0, 1, 0))); g.translate(0, y0, 0); return g;
}
function foil(chord, thick, camber, span, x0, y, z, tilt = 0) {
  const pts = []; const N = 10;
  for (let i = 0; i <= N; i++) { const s = i / N; const sn = Math.pow(Math.sin(Math.PI * s), 0.62); pts.push(new THREE.Vector2((s - 0.5) * chord, camber * Math.sin(Math.PI * s) + thick * sn)); }
  for (let i = N - 1; i >= 1; i--) { const s = i / N; const sn = Math.pow(Math.sin(Math.PI * s), 0.62); pts.push(new THREE.Vector2((s - 0.5) * chord, camber * Math.sin(Math.PI * s) - thick * 0.35 * sn)); }
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: span, bevelEnabled: false, curveSegments: 2 });
  g.applyMatrix4(new M4().makeBasis(new V3(0, 0, -1), new V3(0, 1, 0), new V3(1, 0, 0)));
  if (tilt) g.applyMatrix4(new M4().makeRotationX(tilt));
  g.translate(x0, y, z); return g;
}

// ---------------------------------------------------------------- UV projection into the livery atlas
function swUV(i) { return [1016 / ATLAS.W, 1 - (352 + i * 20 + 10) / ATLAS.H]; }
function assignUV(geo, cfg) {
  const p = geo.attributes.position.array, nrm = geo.attributes.normal.array, n = p.length / 3; const uv = new Float32Array(n * 2);
  const zr = cfg.zmax - cfg.zmin; const R = ATLAS.RG; const W = ATLAS.W, H = ATLAS.H;
  const setUV = (vi, px, py, r) => { px = clamp(px, r[0] + 1.5, r[0] + r[2] - 1.5); py = clamp(py, r[1] + 1.5, r[1] + r[3] - 1.5); uv[vi * 2] = px / W; uv[vi * 2 + 1] = 1 - py / H; };
  for (let t = 0; t < n; t += 3) {
    let nx = 0, ny = 0, nz = 0;
    for (let k = 0; k < 3; k++) { nx += nrm[(t + k) * 3]; ny += nrm[(t + k) * 3 + 1]; nz += nrm[(t + k) * 3 + 2]; }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    let reg;
    if (ny > 0.5) reg = 'top'; else if (ny < -0.6) reg = 'dark'; else if (Math.abs(nz) > Math.abs(nx) && Math.abs(nz) > 0.5) reg = nz > 0 ? 'front' : 'rear'; else reg = nx > 0 ? 'sideR' : 'sideL';
    for (let k = 0; k < 3; k++) {
      const vi = t + k; const x = p[vi * 3], y = p[vi * 3 + 1], z = p[vi * 3 + 2]; const zf = (z - cfg.zmin) / zr; let r;
      if (reg === 'dark') { const s = swUV(1); uv[vi * 2] = s[0]; uv[vi * 2 + 1] = s[1]; continue; }
      if (reg === 'sideL') { r = R.sideL; setUV(vi, r[0] + zf * r[2], r[1] + (1 - y / cfg.ymax) * r[3], r); }
      else if (reg === 'sideR') { r = R.sideR; setUV(vi, r[0] + (1 - zf) * r[2], r[1] + (1 - y / cfg.ymax) * r[3], r); }
      else if (reg === 'top') { r = R.top; setUV(vi, r[0] + zf * r[2], r[1] + (1 - (x + cfg.xh) / (2 * cfg.xh)) * r[3], r); }
      else if (reg === 'front') { r = R.front; setUV(vi, r[0] + ((x + cfg.xh) / (2 * cfg.xh)) * r[2], r[1] + (1 - y / cfg.ymax) * r[3], r); }
      else { r = R.rear; setUV(vi, r[0] + (1 - (x + cfg.xh) / (2 * cfg.xh)) * r[2], r[1] + (1 - y / cfg.ymax) * r[3], r); }
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function setConstUV(geo, sw) { const n = geo.attributes.position.count; const u = swUV(sw); const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = u[0]; a[i * 2 + 1] = u[1]; } geo.setAttribute('uv', new THREE.BufferAttribute(a, 2)); }

function finishBody(list, cfg) {
  const gs = list.map(({ g, part }) => {
    g = prep(g, ['position', 'normal']); assignUV(g, cfg);
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part || 0), 1)); return g;
  });
  return mergeBufferGeometries(gs);
}
function finishDet(list) {
  const gs = list.map(({ g, col }) => {
    g = prep(g, ['position', 'normal']); const c = new THREE.Color(col); const n = g.attributes.position.count; const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  });
  return mergeBufferGeometries(gs);
}
function finishFar(bodyList, detList, cfg) {
  const gs = [];
  bodyList.forEach(({ g }) => { g = prep(g, ['position', 'normal']); assignUV(g, cfg); gs.push(g); });
  detList.forEach(({ g, sw }) => { g = prep(g, ['position', 'normal']); setConstUV(g, sw); gs.push(g); });
  return mergeBufferGeometries(gs);
}

// ---------------------------------------------------------------- series definitions
const C = { carbon: 0x1b1d21, carbon2: 0x2c3036, metal: 0x8e969e, steel: 0x4c5158, black: 0x0c0d0f, red: 0xc01820, white: 0xe6e9ec, arm: 0x2a2d33, glove: 0x15161a };
const DIMS = {
  formula: { length: 5.7, width: 2.0, height: 1.0, wheelbase: 3.5, wheels: [[-0.78, 1.70, 0.33, 0.15, true], [0.78, 1.70, 0.33, 0.15, true], [-0.76, -1.80, 0.35, 0.20, false], [0.76, -1.80, 0.35, 0.20, false]] },
  stock: { length: 5.3, width: 2.0, height: 1.38, wheelbase: 2.85, wheels: [[-0.81, 1.45, 0.365, 0.19, true], [0.81, 1.45, 0.365, 0.19, true], [-0.81, -1.40, 0.365, 0.19, false], [0.81, -1.40, 0.365, 0.19, false]] },
};

function buildFormula() {
  const B = [], D = [], FB = [], FD = []; const N = 20;
  const body = (g, part = 0, far = true) => { B.push({ g, part }); if (far) FB.push({ g: g.clone(), part }); };
  const det = (g, col) => D.push({ g, col });
  // monocoque + nose
  const tub = [
    { z: 2.55, hw: 0.05, yb: 0.17, yt: 0.25, e: 2.3 }, { z: 2.3, hw: 0.085, yb: 0.15, yt: 0.28 }, { z: 1.95, hw: 0.15, yb: 0.12, yt: 0.34 }, { z: 1.5, hw: 0.25, yb: 0.10, yt: 0.45 },
    { z: 1.1, hw: 0.32, yb: 0.08, yt: 0.55 }, { z: 0.75, hw: 0.36, yb: 0.075, yt: 0.62 }, { z: 0.35, hw: 0.37, yb: 0.07, yt: 0.58, e: 3 }, { z: -0.05, hw: 0.37, yb: 0.07, yt: 0.55, e: 3 },
    { z: -0.35, hw: 0.35, yb: 0.08, yt: 0.66, e: 2.6 }, { z: -0.7, hw: 0.30, yb: 0.09, yt: 0.72 }];
  body(loft(tub, N));
  // engine cover + airbox
  const cover = [
    { z: -0.30, hw: 0.17, yb: 0.55, yt: 0.97, e: 2.4 }, { z: -0.65, hw: 0.23, yb: 0.40, yt: 0.96 }, { z: -1.1, hw: 0.23, yb: 0.28, yt: 0.86 }, { z: -1.6, hw: 0.19, yb: 0.24, yt: 0.66 },
    { z: -2.05, hw: 0.14, yb: 0.24, yt: 0.52 }, { z: -2.45, hw: 0.09, yb: 0.28, yt: 0.44 }];
  body(loft(cover, N));
  // sidepods (both sides)
  [-1, 1].forEach((s) => {
    const sp = [
      { z: 0.78, cx: s * 0.55, hw: 0.17, yb: 0.13, yt: 0.46, e: 3 }, { z: 0.35, cx: s * 0.56, hw: 0.20, yb: 0.10, yt: 0.52, e: 3 }, { z: -0.3, cx: s * 0.56, hw: 0.21, yb: 0.10, yt: 0.50, e: 2.8 },
      { z: -0.9, cx: s * 0.50, hw: 0.19, yb: 0.11, yt: 0.43 }, { z: -1.5, cx: s * 0.40, hw: 0.13, yb: 0.12, yt: 0.31 }, { z: -1.95, cx: s * 0.30, hw: 0.08, yb: 0.14, yt: 0.22 }];
    body(loft(sp, 16), s < 0 ? 0 : 0);
    det(sph(0.15, s * 0.55, 0.29, 0.775, 1, 1.0, 0.04, 12), C.black); // inlet mouth
    // wing halves
    const part = s < 0 ? 1 : 2; const x0 = s < 0 ? -0.97 : 0;
    body(foil(0.26, 0.012, 0.012, 0.97, x0, 0.098, 2.50, 0.0), part);
    body(foil(0.20, 0.010, 0.016, 0.95, x0 + (s < 0 ? 0.01 : 0), 0.17, 2.38, 0.2), part);
    body(foil(0.15, 0.010, 0.014, 0.90, x0 + (s < 0 ? 0.03 : 0), 0.235, 2.29, 0.36), part);
    body(sideProf([[2.62, 0.02], [2.64, 0.12], [2.45, 0.27], [2.20, 0.32], [2.18, 0.2], [2.35, 0.03]], s * 0.97 - 0.012, s * 0.97 + 0.012), part);
    body(sideProf([[2.55, 0.03], [2.52, 0.08], [2.30, 0.14], [2.3, 0.04]], s * 0.80 - 0.006, s * 0.80 + 0.006), part);
    // rear wing halves
    const rx0 = s < 0 ? -0.46 : 0;
    body(foil(0.34, 0.016, 0.02, 0.46, rx0, 0.90, -2.68, 0.12), 3);
    body(foil(0.22, 0.012, 0.02, 0.46, rx0, 1.0, -2.72, 0.42), 3);
    body(foil(0.20, 0.012, 0.012, 0.42, s < 0 ? -0.42 : 0, 0.60, -2.55, 0.15), 3);
    body(sideProf([[-2.38, 0.52], [-2.38, 0.97], [-2.55, 1.08], [-2.98, 1.1], [-2.98, 0.62], [-2.7, 0.52]], s * 0.465 - 0.012, s * 0.465 + 0.012), 3);
    // sidepod floor wing details & mirrors
    det(box(0.14, 0.06, 0.09, s * 0.47, 0.70, 0.55), C.carbon2); det(cyl([s * 0.34, 0.62, 0.48], [s * 0.43, 0.69, 0.54], 0.012), C.carbon);
    det(box(0.12, 0.03, 0.01, s * 0.47, 0.70, 0.595), C.metal);
    // suspension arms
    const hubF = [s * 0.66, 0.34, 1.70], hubR = [s * 0.62, 0.35, -1.80];
    [[[s * 0.30, 0.38, 1.55], [s * 0.30, 0.38, 1.88], [s * 0.625, 0.42, 1.70]], [[s * 0.30, 0.17, 1.50], [s * 0.30, 0.17, 1.92], [s * 0.625, 0.25, 1.70]]].forEach(([a, b, h]) => { det(cyl(a, h, 0.011, 5), C.arm); det(cyl(b, h, 0.011, 5), C.arm); });
    det(cyl([s * 0.625, 0.42, 1.70], [s * 0.17, 0.50, 1.74], 0.013, 5), C.arm); det(cyl([s * 0.28, 0.28, 1.57], [s * 0.625, 0.33, 1.62], 0.009, 5), C.carbon2);
    [[[s * 0.28, 0.34, -1.58], [s * 0.28, 0.34, -2.02], [s * 0.565, 0.42, -1.80]], [[s * 0.28, 0.14, -1.55], [s * 0.28, 0.14, -2.05], [s * 0.565, 0.26, -1.80]]].forEach(([a, b, h]) => { det(cyl(a, h, 0.011, 5), C.arm); det(cyl(b, h, 0.011, 5), C.arm); });
    det(cyl([s * 0.565, 0.42, -1.80], [s * 0.20, 0.52, -1.72], 0.013, 5), C.arm); det(cyl([s * 0.565, 0.32, -1.80], [s * 0.12, 0.30, -1.95], 0.02, 6), C.carbon2);
    // halo
    det(tube([[s * 0.30, 0.58, -0.22], [s * 0.335, 0.68, 0.08], [s * 0.27, 0.80, 0.38], [s * 0.10, 0.865, 0.57], [0, 0.875, 0.6]], 0.021, 18, 6), 0x8a9199);
  });
  det(cyl([0, 0.875, 0.6], [0, 0.58, 0.8], 0.026, 6), 0x8a9199);
  // wing pylons / nose connectors
  det(box(0.05, 0.14, 0.2, 0.0, 0.17, 2.42), C.carbon2); det(box(0.035, 0.2, 0.12, 0, 0.70, -2.6), C.carbon2); det(box(0.5, 0.012, 0.3, 0, 0.72, -2.62), C.carbon2);
  // floor, diffuser
  det(planPoly([[-0.42, 1.55], [0.42, 1.55], [0.82, 0.95], [0.82, -0.8], [0.6, -1.6], [0.5, -2.0], [-0.5, -2.0], [-0.6, -1.6], [-0.82, -0.8], [-0.82, 0.95]], 0.035, 0.065), C.carbon);
  det(sideProf([[-1.7, 0.05], [-2.5, 0.22], [-2.5, 0.05]], -0.36, 0.36), C.carbon);
  [-0.2, 0, 0.2].forEach((x) => det(box(0.012, 0.12, 0.7, x, 0.12, -2.15), C.carbon2));
  // cockpit surround, seat, visor, rear light, exhaust
  det(sph(0.19, 0, 0.56, -0.05, 1, 0.22, 1.5, 14), C.carbon2);
  det(sph(0.15, 0, 0.5, -0.02, 1, 0.6, 1.4, 12), 0x080809);
  det(sph(0.095, 0, 0.675, 0.075, 1.0, 0.5, 0.45, 12), 0x07131a);
  det(sph(0.12, 0, 0.8, -0.298, 1, 1.4, 0.05, 12), C.black); // intake
  det(box(0.05, 0.06, 0.02, 0, 0.36, -2.46), C.red); det(cyl([0.06, 0.3, -2.4], [0.06, 0.33, -2.62], 0.035, 8), C.steel); det(cyl([-0.06, 0.3, -2.4], [-0.06, 0.33, -2.62], 0.035, 8), C.steel);
  // engine fin (livery coloured)
  body(sideProf([[-0.62, 0.93], [-1.2, 0.95], [-2.0, 0.88], [-2.48, 0.74], [-2.48, 0.42], [-1.3, 0.6]], -0.018, 0.018), 0);
  // helmet (painted in livery top/side)
  body(sph(0.155, 0, 0.665, -0.05, 1, 1.02, 1.12, 16), 0);
  // far mesh extras
  const FDt = [];
  DIMS.formula.wheels.forEach(([x, z, r, hw]) => { const g = new THREE.CylinderGeometry(r, r, hw * 2, 10); g.rotateZ(Math.PI / 2); g.translate(x, r, z); FDt.push({ g, sw: 0 }); });
  FDt.push({ g: box(0.9, 0.04, 2.4, 0, 0.05, -0.1), sw: 1 }); FDt.push({ g: box(1.95, 0.05, 0.25, 0, 0.14, 2.4), sw: 1 });
  FDt.push({ g: tube([[-0.3, 0.58, -0.2], [-0.25, 0.8, 0.4], [0, 0.87, 0.6], [0.25, 0.8, 0.4], [0.3, 0.58, -0.2]], 0.025, 8, 4), sw: 2 });
  return {
    body: finishBody(B, ATLAS.cfg.formula), det: finishDet(D), far: finishFar(FB.concat([{ g: foil(0.34, 0.016, 0.02, 0.92, -0.46, 0.9, -2.68, 0.12), part: 3 }, { g: foil(0.26, 0.012, 0.012, 1.94, -0.97, 0.098, 2.50), part: 1 }]), FDt, ATLAS.cfg.formula),
  };
}

function buildStock() {
  const B = [], D = [], G = [], F = [], FB = []; const N = 28;
  const body = (g, part = 0) => { B.push({ g, part }); FB.push({ g: g.clone(), part }); };
  const det = (g, col) => D.push({ g, col });
  // nose / hood
  body(loft([{ z: 2.62, hw: 0.88, yb: 0.26, yt: 0.70, e: 3.6 }, { z: 2.52, hw: 0.95, yb: 0.22, yt: 0.78, e: 3.6 }, { z: 2.2, hw: 0.98, yb: 0.20, yt: 0.85, e: 3.8 }, { z: 1.65, hw: 0.99, yb: 0.20, yt: 0.89, e: 3.8 }, { z: 0.98, hw: 0.99, yb: 0.20, yt: 0.94, e: 3.8 }], N), 1);
  // tail / trunk
  body(loft([{ z: -1.55, hw: 0.99, yb: 0.22, yt: 0.97, e: 3.6 }, { z: -2.25, hw: 0.975, yb: 0.23, yt: 0.985, e: 3.4 }, { z: -2.52, hw: 0.90, yb: 0.26, yt: 0.90, e: 3.2 }, { z: -2.62, hw: 0.82, yb: 0.32, yt: 0.74, e: 3 }], N), 5);
  // doors / flanks
  [-1, 1].forEach((s) => {
    body(loft([{ z: 1.05, cx: s * 0.93, hw: 0.056, yb: 0.22, yt: 0.95, e: 5 }, { z: 0.2, cx: s * 0.93, hw: 0.056, yb: 0.22, yt: 0.95, e: 5 }, { z: -1.62, cx: s * 0.93, hw: 0.056, yb: 0.22, yt: 0.96, e: 5 }], 12), 4);
    det(cyl([s * 0.989, 0.365, 1.45], [s * 0.995, 0.365, 1.45], 0.43, 20), C.black); det(cyl([s * 0.989, 0.365, -1.4], [s * 0.995, 0.365, -1.4], 0.43, 20), C.black);
    // A pillar, C pillar
    body(sideProf([[1.0, 0.94], [0.92, 0.94], [0.38, 1.32], [0.47, 1.34]], s > 0 ? 0.79 : -0.89, s > 0 ? 0.89 : -0.79), 0); body(sideProf([[-1.22, 0.95], [-1.90, 0.95], [-1.34, 1.31], [-1.22, 1.31]], s > 0 ? 0.72 : -0.88, s > 0 ? 0.88 : -0.72), 4);
    // windows
    G.push({ g: quad([s * 0.86, 0.975, s > 0 ? 0.92 : -1.2], [s * 0.86, 0.975, s > 0 ? -1.2 : 0.92], [s * 0.79, 1.285, s > 0 ? -1.2 : 0.47], [s * 0.79, 1.285, s > 0 ? 0.47 : -1.2]), uvs: 'glass' });
    // roll cage side
    det(cyl([s * 0.78, 0.28, -0.40], [s * 0.78, 1.05, -0.40], 0.024), C.steel); det(cyl([s * 0.78, 1.05, -0.40], [s * 0.70, 1.27, -0.40], 0.024), C.steel);
    det(cyl([s * 0.76, 0.35, 0.60], [s * 0.76, 1.05, 0.52], 0.022), C.steel); det(cyl([s * 0.76, 1.05, 0.52], [s * 0.70, 1.27, 0.42], 0.022), C.steel);
    [0.62, 0.8, 1.0].forEach((y) => det(cyl([s * 0.80, y, 0.58], [s * 0.80, y, -0.40], 0.02), C.steel));
    det(cyl([s * 0.70, 1.27, 0.42], [s * 0.70, 1.27, -0.40], 0.022), C.steel);
    det(cyl([s * 0.78, 1.0, -0.4], [s * 0.72, 0.9, -1.5], 0.02), C.steel); det(cyl([s * 0.80, 0.62, 0.58], [s * 0.80, 1.0, -0.40], 0.016), C.steel);
    det(cyl([s * 0.80, 1.0, 0.58], [s * 0.80, 0.62, -0.40], 0.016), C.steel);
    // rear end plates & exhaust
    body(sideProf([[-2.30, 0.98], [-2.62, 0.98], [-2.66, 1.28]], s * 0.95 - 0.015, s * 0.95 + 0.015), 3); det(cyl([s * 0.86, 0.34, -0.2], [s * 0.86, 0.34, -0.6], 0.045, 8), C.metal);
    det(box(0.025, 0.07, 0.07, s * 0.62, 1.28, 0.45), C.black);
  });
  // roof
  body(loft([{ z: 0.44, hw: 0.76, yb: 1.30, yt: 1.355, e: 4 }, { z: 0.12, hw: 0.82, yb: 1.305, yt: 1.37, e: 4 }, { z: -1.0, hw: 0.82, yb: 1.305, yt: 1.37, e: 4 }, { z: -1.30, hw: 0.76, yb: 1.29, yt: 1.34, e: 4 }], 12), 0);
  // windshield, rear glass, net
  G.push({ g: quad([-0.78, 1.29, 0.43], [-0.84, 0.96, 0.99], [0.84, 0.96, 0.99], [0.78, 1.29, 0.43]), uvs: 'glass' });
  G.push({ g: quad([0.74, 1.29, -1.30], [0.84, 0.985, -1.92], [-0.84, 0.985, -1.92], [-0.74, 1.29, -1.30]), uvs: 'glass' });
  G.push({ g: quad([-0.875, 0.985, 0.72], [-0.875, 0.985, -0.30], [-0.8, 1.285, -0.30], [-0.8, 1.285, 0.55]), uvs: 'net' });
  // spoiler blade (part 3), uprights
  body(xf(box(1.9, 0.27, 0.05), new M4().makeRotationX(-0.38).setPosition(0, 1.12, -2.46)), 3);
  det(box(0.06, 0.16, 0.06, 0.55, 1.03, -2.46), C.carbon2); det(box(0.06, 0.16, 0.06, -0.55, 1.03, -2.46), C.carbon2);
  // splitter, valance, hood bits, sunstrip
  det(planPoly([[-0.9, 2.28], [0.9, 2.28], [0.84, 2.69], [-0.84, 2.69]], 0.19, 0.235), C.carbon2);
   det(box(0.5, 0.012, 0.55, 0, 0.872, 1.72), C.black);
  det(box(1.6, 0.05, 0.05, 0, 1.275, 0.45), C.black);
  [[-0.56, 2.05], [0.56, 2.05], [-0.56, 1.3], [0.56, 1.3]].forEach(([x, z]) => det(cyl([x, 0.865, z], [x, 0.885, z], 0.018, 8), C.metal));
  // interior: floor, dash, bulkhead, seat, driver
  det(box(1.7, 0.04, 3.0, 0, 0.26, -0.5), C.black); det(box(1.78, 0.5, 0.06, 0, 0.8, 0.92), 0x101114); det(box(1.7, 0.18, 0.4, 0, 0.9, 0.78), C.carbon2); det(box(1.8, 0.7, 0.06, 0, 0.62, -1.53), C.black);
  det(box(0.5, 0.12, 0.5, -0.35, 0.42, -0.1), C.carbon); det(box(0.5, 0.72, 0.1, -0.35, 0.78, -0.4, -0.15), C.carbon);
  det(box(0.42, 0.5, 0.24, -0.35, 0.82, -0.24), 0xcfd3d8); det(sph(0.14, -0.35, 1.1, -0.17, 1, 1.05, 1.1, 14), 0xe9ecef); det(sph(0.095, -0.35, 1.1, -0.04, 1.0, 0.5, 0.4, 10), 0x07131a);
  det(cyl([-0.35, 0.72, 0.5], [-0.35, 0.85, 0.85], 0.03, 6), C.carbon2); det(box(0.14, 0.2, 0.1, 0.0, 0.88, 0.7), 0x050607);
  // main hoop/front hoop crossbars
  det(cyl([-0.78, 1.05, -0.4], [0.78, 1.05, -0.4], 0.022), C.steel); det(cyl([-0.70, 1.27, -0.4], [0.70, 1.27, -0.4], 0.022), C.steel); det(cyl([-0.70, 1.27, 0.42], [0.70, 1.27, 0.42], 0.022), C.steel);
  det(cyl([-0.8, 0.62, 0.58], [-0.8, 1.0, -0.40], 0.016), C.steel); det(cyl([0, 1.27, 0.42], [-0.7, 1.05, -0.4], 0.016), C.steel); det(cyl([0.78, 0.4, 0.2], [0.78, 0.4, -0.2], 0.016), C.steel);
  // roof flaps
  F.push({ g: box(0.36, 0.012, 0.34, -0.38, 0.004, -0.17), col: 0xdadde1 }, { g: box(0.36, 0.012, 0.34, 0.38, 0.004, -0.17), col: 0xdadde1 });
  // far extras
  const FD = [];
  DIMS.stock.wheels.forEach(([x, z, r, hw]) => { const g = new THREE.CylinderGeometry(r, r, hw * 2, 10); g.rotateZ(Math.PI / 2); g.translate(x, r, z); FD.push({ g, sw: 0 }); });
  FD.push({ g: box(1.66, 0.40, 2.5, 0, 1.12, -0.35), sw: 3 }); FD.push({ g: box(1.9, 0.08, 0.6, 0, 0.16, 2.55), sw: 1 });
  return {
    body: finishBody(B, ATLAS.cfg.stock), det: finishDet(D), glassList: G, flaps: finishDet(F),
    far: finishFar(FB.concat([{ g: box(1.6, 0.07, 2.5, 0, 1.36, -0.35), part: 0 }]), FD, ATLAS.cfg.stock),
  };
}

// ---------------------------------------------------------------- wheels
const wheelCache = new Map();
function wheelGeo(series, front, side, compound) {
  const key = `${series}|${front}|${side}|${compound}`; if (wheelCache.has(key)) return wheelCache.get(key);
  const d = DIMS[series].wheels[front ? 0 : 2]; const R = d[2], hw = d[3]; const parts = []; const SEG = 28;
  const col = (hex) => new THREE.Color(hex);
  const strip = (pts, hex, glow = 0, txt = false) => {
    let g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), SEG); g.rotateZ(-Math.PI / 2); g = prep(g, ['position', 'normal', 'uv']);
    const n = g.attributes.position.count; const c = col(hex); const ca = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(ca, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1));
    const at = new Float32Array(n * 3); if (txt) { const uv = g.attributes.uv; for (let i = 0; i < n; i++) { at[i * 3] = uv.getX(i); at[i * 3 + 1] = 1 - uv.getY(i); at[i * 3 + 2] = 1; } } g.setAttribute('aT', new THREE.BufferAttribute(at, 3)); g.deleteAttribute('uv'); parts.push(g);
  };
  const solid = (g, hex) => { g = prep(g, ['position', 'normal']); const n = g.attributes.position.count; const c = col(hex); const ca = new Float32Array(n * 3); for (let i = 0; i < n; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(ca, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1)); g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); parts.push(g); };
  const T = 0x111214;
  strip([[R - 0.05, -hw], [R - 0.012, -hw + 0.012], [R, -hw + 0.05], [R, hw - 0.05], [R - 0.012, hw - 0.012], [R - 0.05, hw]], 0x16171a);
  strip([[0, -hw], [R - 0.05, -hw]], 0x0e0f11);
  if (series === 'formula') {
    const stripe = { soft: 0xe8322b, medium: 0xf4d21a, hard: 0xf2f2f2 }[compound] || 0xf4d21a;
    strip([[R - 0.05, hw], [R - 0.075, hw]], T); strip([[R - 0.075, hw], [R - 0.125, hw]], stripe); strip([[R - 0.125, hw], [0.2, hw]], T);
    strip([[0.2, hw], [0.17, hw]], 0x24272c); strip([[0.17, hw], [0.1, hw]], 0x2a2c31, 1); strip([[0.1, hw], [0, hw]], 0x9aa1a9);
    solid(box(0.03, 0.012, 0.012, hw + 0.004, 0.14, 0), 0xd6d9dd); solid(box(0.012, 0.025, 0.012, hw + 0.004, 0.0, 0.0).translate(0, 0, 0), 0x9aa1a9);
    solid(new THREE.BoxGeometry(0.012, 0.045, 0.012).translate(hw + 0.003, R - 0.105, 0), 0xfafafa);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; solid(new THREE.BoxGeometry(0.014, 0.018, 0.018).translate(hw + 0.004, Math.cos(a) * 0.185, Math.sin(a) * 0.185), 0x050506); }
  } else {
    strip([[R - 0.05, hw], [0.29, hw]], T); strip([[0.29, hw], [0.225, hw]], T, 0, true); strip([[0.225, hw], [0.2, hw]], T);
    strip([[0.2, hw], [0.19, hw]], 0xb9bfc7); strip([[0.19, hw], [0.13, hw - 0.04]], 0xaeb4bc, 1); strip([[0.13, hw - 0.04], [0, hw - 0.04]], 0x5a5f66);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; solid(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 6).rotateZ(Math.PI / 2).translate(hw - 0.04 + 0.008, Math.cos(a) * 0.085, Math.sin(a) * 0.085), 0x1a1c1f); }
    solid(new THREE.BoxGeometry(0.01, 0.05, 0.02).translate(hw - 0.03, 0.165, 0), 0xf4f4f4);
  }
  let g = mergeBufferGeometries(parts); if (side < 0) g.rotateY(Math.PI);
  wheelCache.set(key, g); return g;
}

// ---------------------------------------------------------------- shared per-series data + materials
const seriesCache = {};
function getSeries(series) {
  if (seriesCache[series]) return seriesCache[series];
  const s = {};
  if (series === 'formula') { Object.assign(s, buildFormula()); }
  else {
    Object.assign(s, buildStock());
    const gl = s.glassList.map(({ g, uvs }) => { g = prep(g, ['position', 'normal']); const n = g.attributes.position.count; const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = uvs === 'net' ? 0.75 : 0.25; a[i * 2 + 1] = 0.5; } g.setAttribute('uv', new THREE.BufferAttribute(a, 2)); return g; });
    s.glass = mergeBufferGeometries(gl);
  }
  s.detMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
  if (series === 'stock') {
    const gc = document.createElement('canvas'); gc.width = 128; gc.height = 64; const x = gc.getContext('2d');
    x.fillStyle = 'rgba(14,24,30,0.62)'; x.fillRect(0, 0, 64, 64); x.clearRect(64, 0, 64, 64); x.fillStyle = 'rgba(14,24,30,0.38)'; x.fillRect(64, 0, 64, 64);
    x.strokeStyle = 'rgba(10,10,10,0.95)'; x.lineWidth = 2; for (let i = 0; i <= 64; i += 8) { x.beginPath(); x.moveTo(64 + i, 0); x.lineTo(64 + i, 64); x.stroke(); x.beginPath(); x.moveTo(64, i); x.lineTo(128, i); x.stroke(); }
    const gt = new THREE.CanvasTexture(gc); gt.encoding = THREE.sRGBEncoding; gt.magFilter = THREE.LinearFilter;
    s.glassMat = new THREE.MeshStandardMaterial({ map: gt, transparent: true, roughness: 0.08, metalness: 0.5, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    s.flapMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 });
  }
  s.farMats = new Map();
  seriesCache[series] = s; return s;
}

const texCache = new Map();
function getTex(series, id, number, name) {
  const key = `${series}|${id}|${number}|${name || ''}`; let e = texCache.get(key);
  if (!e) { const t = new THREE.CanvasTexture(drawLivery(series, id, { number, driverName: name })); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; t.flipY = true; e = { t, refs: 0, key, farMat: null }; texCache.set(key, e); }
  e.refs++; return e;
}

const DMG_VERT_DECL = 'attribute float aPart; uniform float uDmg; uniform float uMode;';
const DMG_VERT = `
{ float d = uDmg;
  if (d > 0.001) {
    float nz = sin(position.x*23.0+position.z*17.0+position.y*5.0)*sin(position.y*19.0+position.z*11.0+position.x*3.0);
    transformed -= normal * smoothstep(0.2,1.0,d) * (uMode>0.5 ? 0.05 : 0.022) * nz;
    if (uMode < 0.5) {
      if (aPart > 0.5 && aPart < 2.5) {
        float bend = smoothstep(0.1,0.5,d); float ax = abs(transformed.x);
        transformed.y -= bend*0.06*ax; transformed.z -= bend*0.14*ax*ax;
        if (aPart < 1.5) { if (d > 0.55) transformed = vec3(0.0,-30.0,0.0); } else { if (d > 0.82) transformed = vec3(0.0,-30.0,0.0); }
      }
      if (aPart > 2.5 && aPart < 3.5) { float t = smoothstep(0.6,0.9,d); transformed.y += t*0.35*transformed.x; transformed.z += t*0.1; if (d > 0.97) transformed = vec3(0.0,-30.0,0.0); }
    } else {
      float cr = smoothstep(0.25,1.0,d);
      if (transformed.z > 1.2) { float k = transformed.z - 1.2; transformed.z -= cr*0.3*k/1.4; transformed.y += cr*0.09*k*sin(transformed.x*4.0); }
      if (aPart > 0.5 && aPart < 1.5) transformed.y += smoothstep(0.55,1.0,d)*0.16*max(transformed.z-0.9,0.0)*0.6;
      if (aPart > 2.5 && aPart < 3.5) { float t = smoothstep(0.55,0.95,d)*1.1; float c = cos(t), s = sin(t); vec2 q = vec2(transformed.z+2.45, transformed.y-0.98); transformed.z = -2.45 + q.x*c - q.y*s; transformed.y = 0.98 + q.x*s + q.y*c; }
      if (aPart > 3.5 && aPart < 4.5) transformed.x -= sign(transformed.x) * smoothstep(0.6,1.0,d) * 0.04 * sin(transformed.z*6.0);
    }
  } }`;
function makeBodyMat(map, series) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: series === 'formula' ? 0.28 : 0.38, metalness: 0.12 });
  const u = { uDmg: { value: 0 }, uMode: { value: series === 'stock' ? 1 : 0 } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDmg = u.uDmg; sh.uniforms.uMode = u.uMode;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + DMG_VERT_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + DMG_VERT);
  };
  m.customProgramCacheKey = () => 'dmsBody'; m.userData.u = u; return m;
}
let txtTex = null;
function getTxtTex() {
  if (txtTex) return txtTex;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 64); x.fillStyle = '#fff';
  x.font = 'bold 54px "Arial Black",Impact,Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  [0.2, 0.7].forEach((u) => { x.save(); x.translate(u * 1024, 34); x.scale(0.5, 1); x.fillText('BRINEGRIP', 0, 0); x.restore(); });
  txtTex = new THREE.CanvasTexture(c); txtTex.anisotropy = 4; return txtTex;
}
function makeWheelMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 }); const u = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = u; sh.uniforms.uTxt = { value: getTxtTex() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow; attribute vec3 aT; varying vec3 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow; vT = aT;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uGlow; varying vec3 vT; uniform sampler2D uTxt;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vT.z > 0.5) { float m = texture2D(uTxt, vT.xy).r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82), m); }').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0,0.30,0.04) * vGlow * uGlow * 2.2;');
  };
  m.customProgramCacheKey = () => 'dmsWheel'; m.userData.u = u; return m;
}

// ---------------------------------------------------------------- cockpit interior (optional)
function buildInterior(series, spec, root) {
  const g = new THREE.Group(); g.name = 'interior'; const isF = series === 'formula';
  const dark = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.6, metalness: 0.3 });
  const accent = new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.colors[1]), roughness: 0.5 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 0.9 });
  const sleeve = new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.colors[0]).multiplyScalar(0.7), roughness: 0.85 });
  const steer = new THREE.Group(); const rot = new THREE.Group(); steer.add(rot); g.add(steer);
  const own = { geos: [], mats: [dark, accent, glove, sleeve], tex: null };
  const A = (geo, mat, p, parent = rot) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); parent.add(m); own.geos.push(geo); return m; };
  let gl = [0, 0], gr = [0, 0];
  if (isF) {
    steer.position.set(0, 0.60, 0.38); steer.rotation.set(-0.5, Math.PI, 0, 'YXZ');
    const sh = new THREE.Shape(); const w = 0.15, h = 0.065, r = 0.03; sh.moveTo(-w + r, -h); sh.lineTo(w - r, -h); sh.quadraticCurveTo(w, -h, w, -h + r); sh.lineTo(w, h - r); sh.quadraticCurveTo(w, h, w - r, h); sh.lineTo(-w + r, h); sh.quadraticCurveTo(-w, h, -w, h - r); sh.lineTo(-w, -h + r); sh.quadraticCurveTo(-w, -h, -w + r, -h);
    A(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 }), dark, [0, 0, -0.015]);
    A(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), dark, [-0.145, -0.01, 0.0]); A(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), dark, [0.145, -0.01, 0.0]);
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; own.tex = tex; own.cv = cv; own.last = '';
    const scr = A(new THREE.PlaneGeometry(0.15, 0.075), new THREE.MeshBasicMaterial({ map: tex }), [0, 0.012, 0.02]); own.mats.push(scr.material);
    [[-0.095, -0.035], [0.095, -0.035], [-0.05, -0.045], [0.05, -0.045]].forEach(([x, y], i) => A(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 8).rotateX(Math.PI / 2), i % 2 ? accent : glove, [x, y, 0.02]));
    gl = [-0.145, -0.02]; gr = [0.145, -0.02];
    own.gloves = [A(new THREE.BoxGeometry(0.075, 0.1, 0.07), glove, [-0.145, -0.02, 0.0]), A(new THREE.BoxGeometry(0.075, 0.1, 0.07), glove, [0.145, -0.02, 0.0])];
    own.shoulder = [new V3(-0.25, 0.47, -0.3), new V3(0.25, 0.47, -0.3)]; own.eye = new V3(0, 0.76, -0.06); own.sa = 1.6;
  } else {
    steer.position.set(-0.35, 0.99, 0.5); steer.rotation.set(-0.95, Math.PI, 0, 'YXZ');
    A(new THREE.TorusGeometry(0.19, 0.019, 8, 28), dark, [0, 0, 0]); A(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12).rotateX(Math.PI / 2), accent, [0, 0, 0.0]);
    [0, 2.1, 4.2].forEach((a) => A(new THREE.CylinderGeometry(0.008, 0.008, 0.19, 5), dark, [Math.cos(a + 1.57) * 0.095, Math.sin(a + 1.57) * 0.095, 0]).rotation.z = a);
    own.gloves = [A(new THREE.BoxGeometry(0.08, 0.09, 0.08), glove, [-0.17, 0.08, 0]), A(new THREE.BoxGeometry(0.08, 0.09, 0.08), glove, [0.17, 0.08, 0])];
    gl = [-0.17, 0.08]; gr = [0.17, 0.08]; own.shoulder = [new V3(-0.55, 0.95, -0.25), new V3(-0.18, 0.95, -0.25)]; own.eye = new V3(-0.35, 1.12, -0.02); own.sa = 2.4;
  }
  own.gpos = [gl, gr]; own.rot = rot; own.steer = steer; own.arms = [];
  for (let i = 0; i < 2; i++) { const geo = new THREE.CylinderGeometry(0.02, 0.026, 1, 8); const m = new THREE.Mesh(geo, sleeve); g.add(m); own.arms.push(m); own.geos.push(geo); }
  g.userData.own = own; return g;
}
function updateInterior(g, car, series) {
  const o = g.userData.own; const a = -(car.steer || 0) * o.sa; o.rot.rotation.z = a; o.steer.updateMatrix();
  const tmp = new V3();
  for (let i = 0; i < 2; i++) {
    const [gx, gy] = o.gpos[i]; const ca = Math.cos(a), sa = Math.sin(a);
    tmp.set(gx * ca - gy * sa, gx * sa + gy * ca, 0).applyMatrix4(o.steer.matrix);
    const sh = o.shoulder[i]; const arm = o.arms[i]; const dir = tmp.clone().sub(sh); const len = dir.length();
    arm.position.copy(sh).add(tmp).multiplyScalar(0.5); arm.scale.set(1, len, 1); arm.quaternion.setFromUnitVectors(UP, dir.normalize());
  }
  if (o.cv) {
    const gear = car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear); const lit = Math.round(clamp((car.rpm || 0) / (car.maxRpm || 13000), 0, 1) * 10);
    const k = gear + lit; if (k !== o.last) {
      o.last = k; const x = o.cv.getContext('2d'); x.fillStyle = '#05080c'; x.fillRect(0, 0, 128, 64);
      for (let i = 0; i < 10; i++) { x.fillStyle = i < lit ? (i < 4 ? '#22e07a' : i < 8 ? '#ff4040' : '#46a8ff') : '#1b232b'; x.fillRect(6 + i * 12, 4, 9, 7); }
      x.fillStyle = '#e8f0f6'; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.fillText(gear, 64, 52); o.tex.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------- public: makeCarMesh / updateCarMesh
export function makeCarMesh(series, liveryId = 0, opts = {}) {
  series = series === 'stock' ? 'stock' : 'formula'; const S = getSeries(series); const spec = getLivery(series, liveryId);
  const number = opts.number != null ? opts.number : spec.number; const te = getTex(series, liveryId, number, opts.driverName);
  const root = new THREE.Group(); root.name = `dmsCar:${series}:${spec.name}`; const lod0 = new THREE.Group(); lod0.name = 'near'; root.add(lod0);
  const bodyMat = makeBodyMat(te.t, series); const body = new THREE.Mesh(S.body, bodyMat); body.castShadow = true; body.frustumCulled = false; lod0.add(body);
  const det = new THREE.Mesh(S.det, S.detMat); det.castShadow = true; det.frustumCulled = false; lod0.add(det);
  [body, det].forEach((m) => { m.matrixAutoUpdate = false; });
  const u = { series, spec, texEntry: te, bodyMat, wheels: [], effects: [], glow: [0, 0, 0, 0], prev: { yaw: 0, damage: 0, x: 0, z: 0, init: false }, flap: 0, wmats: [] };
  const dm = DIMS[series]; const comp = opts.compound || 'medium';
  dm.wheels.forEach(([x, z, r, hw, front], i) => {
    const wm = makeWheelMat(); const pivot = new THREE.Group(); pivot.position.set(x, r, z); const mesh = new THREE.Mesh(wheelGeo(series, front, x < 0 ? -1 : 1, comp), wm); mesh.castShadow = true; mesh.frustumCulled = false;
    pivot.add(mesh); lod0.add(pivot); u.wheels.push({ pivot, mesh, r, x, z, front, mat: wm }); u.wmats.push(wm);
  });
  if (series === 'stock') {
    const gl = new THREE.Mesh(S.glass, S.glassMat); gl.renderOrder = 2; gl.frustumCulled = false; gl.matrixAutoUpdate = false; lod0.add(gl); u.glass = gl;
    const fp = new THREE.Group(); fp.position.set(0, 1.378, -0.38); const fm = new THREE.Mesh(S.flaps, S.flapMat); fm.frustumCulled = false; fp.add(fm); lod0.add(fp); u.flapPivot = fp;
  }
  // far LOD: one draw call, textured with the same livery atlas
  if (!te.farMat) te.farMat = new THREE.MeshStandardMaterial({ map: te.t, roughness: 0.4, metalness: 0.1 });
  const far = new THREE.Mesh(S.far, te.farMat); far.visible = false; far.frustumCulled = false; far.matrixAutoUpdate = false; root.add(far);
  if (opts.cockpit) { const it = buildInterior(series, spec, root); lod0.add(it); u.interior = it; }
  const cam = series === 'formula'
    ? { cockpit: new V3(0, 0.76, 0.11), hood: new V3(0, 0.5, 1.2), chase: new V3(0, 2.2, -7.5), tv: new V3(0, 1.4, -5) }
    : { cockpit: new V3(-0.35, 1.14, 0.08), hood: new V3(0, 1.03, 1.35), chase: new V3(0, 2.8, -8.5), tv: new V3(0, 1.8, -6) };
  Object.assign(u, { lod0, far, body, det, dims: dm, cam, opts: { ...opts }, disposed: false });
  root.userData = { dms: u, series, liveryId, spec, dims: { length: dm.length, width: dm.width, height: dm.height, wheelbase: dm.wheelbase }, cam };
  root.rotation.order = 'YXZ';
  return root;
}

const _v = new V3();
function wheelWorld(root, lx, lz, out) { const yaw = root.rotation.y; const c = Math.cos(yaw), s = Math.sin(yaw); out.x = root.position.x + lx * c + lz * s; out.z = root.position.z - lx * s + lz * c; out.y = root.position.y + 0.02; return out; }
const SURF_DUST = { grass: [0.33, 0.45, 0.2], gravel: [0.55, 0.5, 0.42], apron: [0.5, 0.5, 0.5], kerb: [0.6, 0.6, 0.6] };

export function updateCarMesh(mesh, car, dt = 1 / 60, camDist = 0) {
  const u = mesh.userData.dms; if (!u || u.disposed) return [];
  const series = u.series; const isF = series === 'formula';
  if (car.x !== undefined) { mesh.position.set(car.x, car.y || 0, car.z); mesh.rotation.set(-(car.pitch || 0), car.yaw || 0, -(car.roll || 0)); }
  const far = camDist > LOD_FAR; u.lod0.visible = !far; u.far.visible = far; mesh.visible = !car.hidden;
  const fx = u.effects; fx.length = 0; const spd = car.speed || 0;
  const yawRate = u.prev.init ? ((((car.yaw || 0) - u.prev.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI) / Math.max(dt, 1e-4) : 0;
  const dmg = car.damage || 0;
  if (!far) {
    const brake = car.brake || 0; const stA = car.steerAngle != null ? car.steerAngle : (car.steer || 0) * 0.35;
    const spin = car.wheelSpin || [0, 0, 0, 0], susp = car.susp || [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const w = u.wheels[i]; w.mesh.rotation.x = (spin[i] || 0) % TAU; w.pivot.rotation.y = w.front ? stA * (isF ? 1 : 1) : 0;
      w.pivot.position.y = w.r + clamp(susp[i] || 0, -0.05, 0.12);
      const target = brake > 0.45 ? (brake - 0.45) / 0.55 * clamp(spd / 55, 0, 1) * (w.front ? 1 : 0.75) : 0;
      const g = u.glow[i]; u.glow[i] = g + (target - g) * Math.min(1, (target > g ? 5 : 0.5) * dt); w.mat.userData.u.value = u.glow[i];
    }
    u.bodyMat.userData.u.uDmg.value = dmg; const sh = 1 - 0.28 * dmg; u.bodyMat.color.setRGB(sh, sh, sh);
    if (u.flapPivot) { const want = (Math.abs(yawRate) > 1.6 || Math.abs(car.roll || 0) > 0.3 || car.retired) ? 1 : 0; u.flap += (want - u.flap) * Math.min(1, 8 * dt); u.flapPivot.rotation.x = u.flap * 1.15; }
    if (u.interior) updateInterior(u.interior, car, series);
  }
  // effects (always, even at far LOD)
  const slip = car.slip || [0, 0, 0, 0], surf = car.surface || ['asphalt', 'asphalt', 'asphalt', 'asphalt'];
  const vx = Math.sin(car.yaw || 0) * spd, vz = Math.cos(car.yaw || 0) * spd;
  if (!car.retired || spd > 2) for (let i = 0; i < 4; i++) {
    const w = u.wheels[i]; const sp = surf[i] || 'asphalt'; const sl = slip[i] || 0; wheelWorld(mesh, w.x, w.z, _v);
    if ((sp === 'asphalt' || sp === 'kerb') && sl > 0.45 && spd > 4) {
      const k = clamp((sl - 0.45) / 0.55, 0, 1); fx.push({ type: 'smoke', id: car.id, wheel: i, x: _v.x, y: _v.y, z: _v.z, vx: vx * 0.3, vz: vz * 0.3, intensity: k, dt });
      if (sl > 0.55) fx.push({ type: 'skid', id: car.id, wheel: i, x: _v.x, y: _v.y, z: _v.z, yaw: car.yaw || 0, width: w.front && isF ? 0.28 : 0.34, intensity: k });
    } else if ((sp === 'grass' || sp === 'gravel' || sp === 'apron') && spd > 6) {
      fx.push({ type: sp === 'gravel' ? 'gravel' : 'dust', id: car.id, wheel: i, x: _v.x, y: _v.y, z: _v.z, vx: vx * 0.25, vz: vz * 0.25, color: SURF_DUST[sp], intensity: clamp(spd / 60, 0.2, 1), dt });
    }
  }
  if (dmg > 0.45 || car.retired && dmg > 0.2) {
    const yaw = car.yaw || 0; const lz = isF ? -1.3 : 1.7, ly = isF ? 0.5 : 0.95; const c = Math.cos(yaw), s = Math.sin(yaw);
    fx.push({ type: 'damageSmoke', id: car.id, x: mesh.position.x + lz * s, y: mesh.position.y + ly, z: mesh.position.z + lz * c, vx: vx * 0.5, vz: vz * 0.5, intensity: clamp((dmg - 0.4) / 0.6, 0.1, 1), dt, dark: dmg > 0.8 });
  }
  const dd = dmg - u.prev.damage;
  if (u.prev.init && dd > 0.004 || (dmg > 0.5 && spd > 25 && Math.random() < 0.03)) fx.push({ type: 'spark', id: car.id, x: mesh.position.x, y: mesh.position.y + 0.15, z: mesh.position.z, vx, vz, count: Math.min(30, 6 + (dd * 400) | 0), intensity: clamp(dd * 20, 0.3, 1) });
  const sus = car.susp || [0, 0, 0, 0]; const bottom = isF && spd > 40 && (sus[0] + sus[1] + sus[2] + sus[3]) > 0.22;
  if (bottom && Math.random() < 0.5) fx.push({ type: 'spark', id: car.id, x: mesh.position.x, y: mesh.position.y + 0.04, z: mesh.position.z - Math.cos(car.yaw || 0) * 0.5, vx, vz, count: 4, intensity: 0.4, floor: true });
  u.prev.yaw = car.yaw || 0; u.prev.damage = dmg; u.prev.init = true;
  return fx;
}
export function getEffects(mesh) { const u = mesh.userData.dms; return u ? u.effects : []; }
export function getCameraPoints(mesh) { return mesh.userData.cam; }
export function setCockpitVisible(mesh, on) { const u = mesh.userData.dms; if (!u) return; if (u.interior) u.interior.visible = on; if (u.glass) u.glass.visible = !on; }

export function disposeCarMesh(mesh) {
  const u = mesh.userData && mesh.userData.dms; if (!u || u.disposed) return; u.disposed = true;
  u.bodyMat.dispose(); u.wmats.forEach((m) => m.dispose());
  if (u.interior) { const o = u.interior.userData.own; o.geos.forEach((g) => g.dispose()); o.mats.forEach((m) => m.dispose()); if (o.tex) o.tex.dispose(); }
  const te = u.texEntry; if (te && --te.refs <= 0) { te.t.dispose(); if (te.farMat) te.farMat.dispose(); texCache.delete(te.key); }
  if (mesh.parent) mesh.parent.remove(mesh);
}

// ---------------------------------------------------------------- particle + skid-mark renderer (optional helper)
export function createEffects(scene, o = {}) {
  const NP = o.maxParticles || 1400, NS = o.maxSkids || 2600;
  const pos = new Float32Array(NP * 3), col = new Float32Array(NP * 3), size = new Float32Array(NP), alpha = new Float32Array(NP);
  const vel = new Float32Array(NP * 3), age = new Float32Array(NP).fill(1e9), life = new Float32Array(NP).fill(1), s0 = new Float32Array(NP), s1 = new Float32Array(NP), a0 = new Float32Array(NP), grav = new Float32Array(NP), drag = new Float32Array(NP);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); pg.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); pg.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uH: { value: 720 } },
    vertexShader: 'attribute vec3 aCol; attribute float aSize; attribute float aAlpha; varying vec3 vC; varying float vA; uniform float uH; void main(){ vC=aCol; vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=aSize*uH*0.5*projectionMatrix[1][1]/max(gl_Position.w,0.1); }',
    fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 p=gl_PointCoord-0.5; float d=length(p)*2.0; float a=smoothstep(1.0,0.2,d)*vA; if(a<0.01) discard; gl_FragColor=vec4(vC,a); }',
  });
  const pts = new THREE.Points(pg, pm); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  let head = 0;
  const spawn = (x, y, z, vx, vy, vz, lf, sa, sb, al, r, g, b, gr, dr) => {
    const i = head; head = (head + 1) % NP; pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz; age[i] = 0; life[i] = lf; s0[i] = sa; s1[i] = sb; a0[i] = al; col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; grav[i] = gr; drag[i] = dr;
  };
  // skid ring buffer
  const sp = new Float32Array(NS * 12); const si = new Uint32Array(NS * 6); for (let i = 0; i < NS; i++) { const b = i * 4; si.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], i * 6); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setIndex(new THREE.BufferAttribute(si, 1)); sg.setDrawRange(0, 0);
  const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
  sm.frustumCulled = false; sm.renderOrder = 1; scene.add(sm); let sHead = 0, sCount = 0; const last = new Map(); const seen = new Set(); let acc = {};
  const rnd = () => Math.random() - 0.5;
  function emit(events) {
    for (const e of events) {
      if (e.type === 'smoke') { const n = e.intensity * e.dt * 45 + (Math.random() < (e.intensity * e.dt * 45) % 1 ? 1 : 0); for (let k = 0; k < (n | 0) + (n % 1 > Math.random() ? 1 : 0); k++) spawn(e.x + rnd() * 0.3, e.y + 0.05, e.z + rnd() * 0.3, e.vx + rnd() * 1.2, 0.5 + Math.random() * 0.9, e.vz + rnd() * 1.2, 1.4 + Math.random() * 1.2, 0.4, 1.4 + e.intensity * 0.9, 0.26 * e.intensity + 0.04, 0.86, 0.86, 0.88, -0.1, 1.4); }
      else if (e.type === 'dust' || e.type === 'gravel') { const n = e.intensity * e.dt * 50; for (let k = 0; k < (n | 0) + (n % 1 > Math.random() ? 1 : 0); k++) { const gv = e.type === 'gravel'; spawn(e.x + rnd() * 0.4, e.y + 0.05, e.z + rnd() * 0.4, e.vx + rnd() * 2, (gv ? 1.5 : 0.8) + Math.random(), e.vz + rnd() * 2, gv ? 0.7 : 1.5, gv ? 0.12 : 0.6, gv ? 0.1 : 2.2, gv ? 0.9 : 0.4 * e.intensity, e.color[0], e.color[1], e.color[2], gv ? 9 : -0.2, gv ? 0.5 : 1.5); } }
      else if (e.type === 'damageSmoke') { const n = e.intensity * e.dt * 30; for (let k = 0; k < (n | 0) + (n % 1 > Math.random() ? 1 : 0); k++) { const c = e.dark ? 0.1 : 0.45; spawn(e.x + rnd() * 0.2, e.y, e.z + rnd() * 0.2, e.vx + rnd() * 0.5, 1.2 + Math.random(), e.vz + rnd() * 0.5, 1.6 + Math.random(), 0.3, 1.8, 0.55, c, c, c, 0, 0.8); } }
      else if (e.type === 'spark') { for (let k = 0; k < e.count; k++) spawn(e.x + rnd() * 0.5, e.y, e.z + rnd() * 0.5, e.vx * 0.6 + rnd() * 6, 1 + Math.random() * 3, e.vz * 0.6 + rnd() * 6, 0.25 + Math.random() * 0.35, 0.07, 0.04, 1, 1.0, 0.75 + Math.random() * 0.2, 0.2, 14, 0.2); }
      else if (e.type === 'skid') {
        const key = e.id + ':' + e.wheel; seen.add(key); const l = last.get(key);
        if (l) { const dx = e.x - l.x, dz = e.z - l.z; const d = Math.hypot(dx, dz); if (d > 0.18 && d < 4) { const px = -dz / d * e.width / 2, pz = dx / d * e.width / 2; const o4 = sHead * 12; sp.set([l.x + px, e.y, l.z + pz, l.x - px, e.y, l.z - pz, e.x + px, e.y, e.z + pz, e.x - px, e.y, e.z - pz], o4); sHead = (sHead + 1) % NS; sCount = Math.min(NS, sCount + 1); last.set(key, { x: e.x, z: e.z }); } else if (d >= 4) last.set(key, { x: e.x, z: e.z }); }
        else last.set(key, { x: e.x, z: e.z });
      }
    }
  }
  function update(dt) {
    for (const k of last.keys()) if (!seen.has(k)) last.delete(k); seen.clear();
    for (let i = 0; i < NP; i++) {
      if (age[i] >= life[i]) { alpha[i] = 0; continue; }
      age[i] += dt; const t = age[i] / life[i]; const dr = Math.exp(-drag[i] * dt);
      vel[i * 3] *= dr; vel[i * 3 + 2] *= dr; vel[i * 3 + 1] = vel[i * 3 + 1] * dr - grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] = Math.max(0.02, pos[i * 3 + 1] + vel[i * 3 + 1] * dt); pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      size[i] = s0[i] + (s1[i] - s0[i]) * t; alpha[i] = a0[i] * (1 - t) * Math.min(1, t * 8);
    }
    pg.attributes.position.needsUpdate = pg.attributes.aCol.needsUpdate = pg.attributes.aSize.needsUpdate = pg.attributes.aAlpha.needsUpdate = true;
    sg.attributes.position.needsUpdate = true; sg.setDrawRange(0, sCount * 6);
  }
  return { emit, update, setViewportHeight(h) { pm.uniforms.uH.value = h; }, clearSkids() { sCount = 0; sHead = 0; last.clear(); sg.setDrawRange(0, 0); }, dispose() { scene.remove(pts, sm); pg.dispose(); pm.dispose(); sg.dispose(); sm.material.dispose(); } };
}
