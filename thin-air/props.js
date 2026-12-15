// THIN AIR - props.js : low-poly colourful mountain props, all procedural, vertex-coloured, flat shaded.
//
// API (contract): makeProp(kind, opts) -> Object3D. Kinds:
//   'tent' 'pennants' 'o2-cache' 'ladder'(opts.len) 'anchor' 'fixed-rope'(opts.points) 'summit-cairn' 'camp-lamp'
//   'crate' 'stove' 'flagpole' 'rock' 'serac'
// Extras: 'camp' (opts.tents, opts.seed, opts.lit): an assembled camp: tents, lamp, crates, stove, o2-cache, pennant lines.
//         PROP_KINDS list.  Many props have obj.userData.update(dt, t) (flutter / flicker / steam); call it each frame.
//         obj.userData.footprint = approximate radius in metres.
// Conventions: props sit with their origin on the ground (y=0). Tent / stove / crate / cache face +Z (door side).
//   'ladder' lies flat along the local Z axis, centred on the origin (length opts.len, default 4 m, width 0.6 m), at y~0.1.
//   'fixed-rope' takes opts.points = array of [x,y,z] / Vector3 in prop-local space; sag between points opts.sag (0.12).
//   opts.color overrides the main colour of tent / crate; opts.lit lights tent door + glow; opts.seed seeds rocks / seracs.
import * as THREE from 'three';
import { GeoBuilder, vcMaterial, PALETTE, shadeHex, rng } from './look.js?v=20261215223905';

export const PROP_KINDS = ['tent', 'pennants', 'o2-cache', 'ladder', 'anchor', 'fixed-rope', 'summit-cairn', 'camp-lamp', 'crate', 'stove', 'flagpole', 'rock', 'serac', 'camp'];

const BRIGHTS = [PALETTE.orange, PALETTE.magenta, PALETTE.teal, PALETTE.sunflower, PALETTE.lime, PALETTE.cobalt, PALETTE.coral, PALETTE.violet];
const STEEL = 0xaab6c8, INK = 0x1a2236;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// -------------------------------------------------------------------------------------------------- shared helpers
const FLUTTER = { value: 0 };
export function setPropWindTime(t) { FLUTTER.value = t; }
let _clothMat = null;
export function clothMaterial() {
  if (!_clothMat) {
    _clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: THREE.DoubleSide });
    _clothMat.onBeforeCompile = (sh) => {
      sh.uniforms.uFl = FLUTTER;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aFl; uniform float uFl;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float w = sin(uFl*5.0 + position.x*3.1 + position.y*2.0 + position.z*1.3);
          transformed.z += w * 0.09 * aFl; transformed.x += w * 0.03 * aFl; transformed.y += cos(uFl*4.0 + position.x*2.0) * 0.02 * aFl;`);
    };
    _clothMat.customProgramCacheKey = () => 'ta-cloth';
  }
  return _clothMat;
}
let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,236,190,0.85)'); gr.addColorStop(0.2, 'rgba(255,196,110,0.32)'); gr.addColorStop(0.6, 'rgba(255,170,70,0.08)'); gr.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c); _glowTex.encoding = THREE.sRGBEncoding; return _glowTex;
}
export function glowSprite(size = 3, color = 0xffc27a, opacity = 0.9) {
  const m = new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity });
  const s = new THREE.Sprite(m); s.scale.set(size, size, 1); s.renderOrder = 4; return s;
}
const basic = (color) => new THREE.MeshBasicMaterial({ color });

// Cloth/pennant geometry with aFl (flutter weight 0 at the attached edge).
function clothGeo(parts) { // parts: [{pos:[...9], col:hex, fl:[a,b,c]}]
  const P = [], C = [], F = [], col = new THREE.Color();
  for (const t of parts) {
    for (let i = 0; i < 3; i++) { P.push(t.pos[i * 3], t.pos[i * 3 + 1], t.pos[i * 3 + 2]); col.set(Array.isArray(t.col) ? t.col[i] : t.col); C.push(col.r, col.g, col.b); F.push(t.fl[i]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aFl', new THREE.Float32BufferAttribute(F, 1));
  g.computeVertexNormals(); return g;
}
function flagCloth(w, h, sx, sy, colorFn) { // flag hanging out in +X from x=0
  const parts = [];
  for (let i = 0; i < sx; i++) for (let j = 0; j < sy; j++) {
    const x0 = (i / sx) * w, x1 = ((i + 1) / sx) * w, y0 = -(j / sy) * h, y1 = -((j + 1) / sy) * h;
    const c = colorFn((i + 0.5) / sx, (j + 0.5) / sy);
    parts.push({ pos: [x0, y0, 0, x1, y0, 0, x0, y1, 0], col: c, fl: [i / sx, (i + 1) / sx, i / sx] });
    parts.push({ pos: [x1, y0, 0, x1, y1, 0, x0, y1, 0], col: c, fl: [(i + 1) / sx, (i + 1) / sx, i / sx] });
  }
  return clothGeo(parts);
}
function jitter(g, amt, seed) {
  const pos = g.attributes.position; const r = (k) => { const s = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453; return s - Math.floor(s) - 0.5; };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); const key = Math.round(x * 997) + Math.round(y * 463) * 7 + Math.round(z * 211) * 13;
    pos.setXYZ(i, x + r(key) * amt, y + r(key + 17) * amt, z + r(key + 31) * amt);
  }
  g.computeVertexNormals();
}
function snowRockColor(rock, seedBase = 0, snowK = 0.55) {
  return (n, a, f) => {
    const h = Math.sin((f + seedBase) * 91.7) * 0.5 + 0.5;
    if (n.y > snowK) return h > 0.5 ? 0xf4f9ff : 0xe3efff;
    if (n.y > snowK - 0.18) return 0x9db8e8;
    return shadeHex(rock, 0.8 + h * 0.4);
  };
}
function group(kind) { const g = new THREE.Group(); g.name = 'prop-' + kind; g.userData.kind = kind; return g; }
function addUpdate(g, fn) { const prev = g.userData.update; g.userData.update = (dt, t) => { if (prev) prev(dt, t); fn(dt, t); }; }

// -------------------------------------------------------------------------------------------------- builders
function tent(o) {
  const g = group('tent');
  const seed = o.seed != null ? o.seed : (o.variant != null ? o.variant : 0);
  const lit = !!(o.lit || o.glow);
  const main = o.color != null ? o.color : BRIGHTS[(seed | 0) % BRIGHTS.length];
  const alt = shadeHex(main, 0.72), b = new GeoBuilder();
  for (let i = 0; i < 8; i++) {
    b.add(new THREE.SphereGeometry(1, 1, 3, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI / 2), i % 2 ? alt : main, 0, 0, 0, 0, 0, 0, 1.55, 1.15, 1.1);
  }
  b.add(new THREE.CylinderGeometry(1, 1, 0.06, 10), shadeHex(main, 0.5), 0, 0.03, 0, 0, 0, 0, 1.55, 1, 1.1);            // footprint skirt
  b.cyl(shadeHex(main, 0.55), 0, 0.5, 1.05, 0.5, 0.5, 0.75, 8, Math.PI / 2, 0, 0); // door vestibule tunnel
  b.cone(0xfff1d6, 0, 1.2, 0, 0.08, 0.12, 5);                    // apex cap
  b.cone(STEEL, 1.7, 0.2, 1.4, 0.04, 0.4, 4, 0.0, 0, 0.0);       // stakes
  b.cone(STEEL, -1.7, 0.2, 1.4, 0.04, 0.4, 4); b.cone(STEEL, 1.7, 0.2, -1.4, 0.04, 0.4, 4); b.cone(STEEL, -1.7, 0.2, -1.4, 0.04, 0.4, 4);
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) b.tube(0xd8ff5a, new THREE.Vector3(sx * 0.85, 0.85, sz * 0.5), new THREE.Vector3(sx * 2.1, 0.05, sz * 1.8), 0.012, 4);
  const body = new THREE.Mesh(b.build(), vcMaterial()); body.castShadow = true; body.receiveShadow = true; g.add(body);
  const door = new THREE.Mesh(new THREE.CircleGeometry(0.42, 10), new THREE.MeshBasicMaterial({ color: lit ? 0xffe3a0 : 0x1c2742 }));
  door.position.set(0, 0.5, 1.431); g.add(door);
  g.userData.door = door; g.userData.footprint = 2.2;
  if (lit) { const gl = glowSprite(2.6, 0xffc27a, 0.7); gl.position.set(0, 0.5, 1.6); g.add(gl); g.userData.glow = gl; addUpdate(g, (dt, t) => { gl.material.opacity = 0.65 + Math.sin(t * 7.3 + (seed | 0)) * 0.06; }); }
  if (o.pennants) { const p = makeProp('pennants', { len: 3.2, seed }); p.position.set(-1.6, 0, -1.2); p.rotation.y = 0.4; g.add(p); g.userData.update = p.userData.update; }
  return g;
}

function pennants(o) {
  const g = group('pennants');
  let a = null, bPt = null;
  if (o.a && o.b) {
    a = new THREE.Vector3(...o.a);
    bPt = new THREE.Vector3(...o.b);
  }
  const len = a && bPt ? Math.max(2, a.distanceTo(bPt)) : (o.len || 6);
  const cnt = o.count || Math.max(3, Math.min(34, Math.round(len / 0.62)));
  const h = o.pole != null ? o.pole : 2.5, sag = o.sag != null ? o.sag : Math.min(0.85, len * 0.045);
  const inner = new THREE.Group();
  const b = new GeoBuilder();
  if (h > 0.05) {
    b.cyl(STEEL, -len / 2, h / 2, 0, 0.035, 0.045, h, 5); b.cyl(STEEL, len / 2, h / 2, 0, 0.035, 0.045, h, 5);
    b.sphere(PALETTE.sunflower, -len / 2, h + 0.03, 0, 0.06, 5, 4); b.sphere(PALETTE.sunflower, len / 2, h + 0.03, 0, 0.06, 5, 4);
  }
  const R = rng((o.seed | 0) + 7); const parts = []; let prev = null;
  const dy = a && bPt ? (bPt.y - a.y) : 0;
  const yAt = (u) => h - 0.08 + dy * (u - 0.5) - sag * 4 * u * (1 - u);
  for (let i = 0; i <= 14; i++) { const u = i / 14; const p = new THREE.Vector3(-len / 2 + u * len, yAt(u), 0); if (prev) b.tube(0xfff1d6, prev, p, 0.014, 4); prev = p; }
  for (let i = 0; i < cnt; i++) {
    const u = (i + 0.5) / cnt, x = -len / 2 + u * len, y = yAt(u), w = Math.min(0.45, (len / cnt) * 0.78), hh = 0.44 + R() * 0.14;
    const c = BRIGHTS[(i + ((o.seed | 0) % 3)) % BRIGHTS.length];
    parts.push({ pos: [x - w / 2, y, 0, x + w / 2, y, 0, x, y - hh, 0], col: c, fl: [0, 0, 1] });
  }
  const polesMesh = new THREE.Mesh(b.build(), vcMaterial()); polesMesh.castShadow = true; inner.add(polesMesh);
  const clothMesh = new THREE.Mesh(clothGeo(parts), clothMaterial()); clothMesh.castShadow = true; inner.add(clothMesh);
  if (a && bPt) {
    inner.position.set((a.x + bPt.x) * 0.5, (a.y + bPt.y) * 0.5, (a.z + bPt.z) * 0.5);
    inner.rotation.y = Math.atan2(-(bPt.z - a.z), bPt.x - a.x);
  }
  g.add(inner);
  g.userData.noBatch = true;
  addUpdate(g, (dt, t) => { FLUTTER.value = t; });
  g.userData.footprint = len / 2;
  return g;
}

function bottle(b, x, y, z, hgt = 0.62, col = 0x14d6c8) {
  b.cyl(col, x, y + hgt / 2, z, 0.085, 0.09, hgt, 7);
  b.ell(col, x, y + hgt, z, 0.085, 0.06, 0.085);
  b.cyl(STEEL, x, y + hgt + 0.07, z, 0.03, 0.035, 0.07, 5);
  b.box(PALETTE.sunflower, x, y + hgt * 0.62, z, 0.2, 0.05, 0.2);
  b.box(INK, x + 0.04, y + hgt + 0.13, z, 0.1, 0.03, 0.03);
}
function o2cache(o) {
  const g = group('o2-cache'); const b = new GeoBuilder();
  b.box(0xc79a5b, 0, 0.05, 0, 1.2, 0.1, 0.8);
  const pos = [[-0.3, -0.18], [0.0, -0.18], [0.3, -0.18], [-0.15, 0.15], [0.15, 0.15]];
  for (const [x, z] of pos) bottle(b, x, 0.1, z);
  b.box(0xe6208f, 0, 0.6, 0.38, 1.0, 0.2, 0.04);                    // banner
  b.box(PALETTE.sunflower, 0, 0.6, 0.402, 0.5, 0.08, 0.01);
  b.cyl(STEEL, -0.55, 0.65, 0.35, 0.025, 0.025, 1.3, 5);             // marker pole
  b.cyl(STEEL, 0.55, 0.65, 0.35, 0.025, 0.025, 1.3, 5);
  b.box(PALETTE.orange, 0, 0.12, 0.0, 1.3, 0.06, 0.06, 0, 0.0, 0);
  const m = new THREE.Mesh(b.build(), vcMaterial()); m.castShadow = true; m.receiveShadow = true; g.add(m); g.userData.footprint = 0.9;
  const cl = new THREE.Mesh(flagCloth(0.5, 0.3, 4, 2, (u, v) => (v < 0.5 ? 0xff6a1f : 0xffd21f)), clothMaterial()); cl.position.set(-0.55, 1.3, 0.35); g.add(cl);
  g.userData.noBatch = true;
  addUpdate(g, (dt, t) => { FLUTTER.value = t; });
  return g;
}

function ladder(o) {
  const g = group('ladder'); const len = o.len || 4, w = 0.62, b = new GeoBuilder();
  b.box(PALETTE.sunflower, -w / 2, 0.12, 0, 0.07, 0.09, len); b.box(PALETTE.sunflower, w / 2, 0.12, 0, 0.07, 0.09, len);
  b.box(shadeHex(PALETTE.sunflower, 0.7), -w / 2, 0.12, 0, 0.075, 0.03, len * 0.96); b.box(shadeHex(PALETTE.sunflower, 0.7), w / 2, 0.12, 0, 0.075, 0.03, len * 0.96);
  const n = Math.max(2, Math.floor(len / 0.32));
  for (let i = 0; i <= n; i++) { const z = -len / 2 + 0.1 + (i / n) * (len - 0.2); b.cyl(STEEL, 0, 0.14, z, 0.022, 0.022, w + 0.04, 5, 0, 0, Math.PI / 2); }
  for (const s of [-1, 1]) { b.cone(PALETTE.orange, -w / 2 - 0.1, 0.05, s * (len / 2 - 0.1), 0.035, 0.34, 4, 0, 0, 0.5); b.cone(PALETTE.orange, w / 2 + 0.1, 0.05, s * (len / 2 - 0.1), 0.035, 0.34, 4, 0, 0, -0.5);
    b.box(PALETTE.magenta, 0, 0.17, s * (len / 2 - 0.02), w + 0.1, 0.02, 0.05); }       // lashings
  const m = new THREE.Mesh(b.build(), vcMaterial()); m.castShadow = true; m.receiveShadow = true; g.add(m); g.userData.footprint = len / 2; g.userData.len = len;
  return g;
}

function anchor(o) {
  const g = group('anchor'); const b = new GeoBuilder();
  b.cyl(PALETTE.orange, 0, 0.12, 0, 0.022, 0.016, 0.7, 5, 0.0, 0, 0.0);
  b.add(new THREE.TorusGeometry(0.075, 0.018, 4, 8), STEEL, 0, 0.5, 0, 0, 0, 0);
  b.box(PALETTE.magenta, 0.0, 0.43, 0.05, 0.05, 0.05, 0.2);
  b.tube(PALETTE.magenta, new THREE.Vector3(0, 0.45, 0.04), new THREE.Vector3(0.08, 0.3, 0.3), 0.018);
  b.cone(0xffd21f, 0, 0.66, 0, 0.06, 0.1, 5);
  const m = new THREE.Mesh(b.build(), vcMaterial()); m.rotation.x = -0.25; m.castShadow = true; g.add(m); g.userData.footprint = 0.3;
  return g;
}

function fixedRope(o) {
  const g = group('fixed-rope');
  let pts = (o.points && o.points.length >= 2 ? o.points : [[0, 0, 0], [0, 2.6, -2.2], [0.3, 5.2, -4.6]]).map((p) => (p.isVector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])));
  const dense = pts.length > 8;
  const sag = o.sag != null ? o.sag : (dense ? 0.0 : 0.12);
  const aug = [];
  for (let i = 0; i < pts.length; i++) {
    aug.push(pts[i]);
    if (sag > 0.001 && i < pts.length - 1) aug.push(pts[i].clone().lerp(pts[i + 1], 0.5).add(new THREE.Vector3(0, -sag, 0)));
  }
  const curve = new THREE.CatmullRomCurve3(aug, false, 'catmullrom', 0.35);
  const segs = Math.max(10, Math.min(200, dense ? pts.length * 2 : pts.length * 8));
  const b = new GeoBuilder();
  b.add(new THREE.TubeGeometry(curve, segs, 0.032, 5, false), (n, a, f) => (((f >> 3) & 1) ? 0xffd21f : 0x2ad8ff));
  // Only add stakes on sparse points (or every 18 m on dense routes, since render.js places real anchors)
  const stride = dense ? 9 : 1;
  for (let i = 0; i < pts.length; i += stride) {
    const p = pts[i];
    b.cyl(PALETTE.orange, p.x, p.y, p.z, 0.022, 0.016, 0.55, 5, 0.3, 0, 0);
    b.sphere(STEEL, p.x, p.y + 0.12, p.z, 0.055, 5, 4);
    b.box(PALETTE.magenta, p.x + 0.06, p.y + 0.2, p.z, 0.1, 0.05, 0.02);
  }
  const m = new THREE.Mesh(b.build(), vcMaterial()); m.castShadow = true; g.add(m); g.userData.points = pts; g.userData.curve = curve;
  g.userData.footprint = pts[0].distanceTo(pts[pts.length - 1]) / 2;
  return g;
}

function cairn(o) {
  const g = group('summit-cairn'); const b = new GeoBuilder(); const R = rng((o.seed | 0) + 3);
  const cols = [0x56637f, 0x3a4660, 0x4a5670, 0x6a7896];
  let y = 0;
  for (let i = 0; i < 6; i++) {
    const r = 0.95 - i * 0.14, hh = 0.2 + R() * 0.06;
    const geo = new THREE.CylinderGeometry(r * 0.88, r, hh, 7, 1); jitter(geo, 0.08, i + 1);
    b.add(geo, (n, a, f) => (n.y > 0.6 ? 0xeaf3ff : cols[(f + i) % cols.length]), (R() - 0.5) * 0.12, y + hh / 2, (R() - 0.5) * 0.12, 0, R() * 3, 0);
    y += hh * 0.95;
  }
  b.sphere(PALETTE.sunflower, 0, y + 0.07, 0, 0.12, 6, 4);
  b.cyl(STEEL, 0, y + 0.8, 0, 0.03, 0.04, 1.6, 5);
  const m = new THREE.Mesh(b.build(), vcMaterial()); m.castShadow = true; m.receiveShadow = true; g.add(m);
  const p = pennants({ len: 2.6, count: 7, pole: 0.0, sag: 0.12, seed: o.seed });
  p.position.set(0, y + 1.5, 0); p.rotation.y = 0.5; g.add(p); g.userData.noBatch = true; g.userData.update = p.userData.update; g.userData.footprint = 1.2; g.userData.height = y + 1.6;
  return g;
}

function campLamp(o) {
  const g = group('camp-lamp'); const b = new GeoBuilder();
  b.cyl(STEEL, 0, 0.9, 0, 0.025, 0.03, 1.8, 5);
  b.cone(STEEL, 0, 0.1, 0, 0.1, 0.3, 4, Math.PI);
  b.box(PALETTE.orange, 0, 1.58, 0, 0.26, 0.04, 0.26); b.box(PALETTE.orange, 0, 1.9, 0, 0.26, 0.04, 0.26);
  b.cone(PALETTE.orange, 0, 1.98, 0, 0.2, 0.14, 4, 0, Math.PI / 4);
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) b.box(PALETTE.orange, x * 0.11, 1.74, z * 0.11, 0.03, 0.34, 0.03);
  b.tube(PALETTE.sunflower, new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(0.9, 0.0, 0.7), 0.01, 3);
  const lampMesh = new THREE.Mesh(b.build(), vcMaterial());
  lampMesh.castShadow = true; lampMesh.receiveShadow = true;
  g.add(lampMesh);
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.3, 0.17), basic(0xfff0b8)); core.position.y = 1.74; g.add(core);
  const gl = glowSprite(2.4, 0xffc27a, 0.75); gl.position.y = 1.74; g.add(gl);
  if (o.light) { const L = new THREE.PointLight(0xffc27a, 1.6, 14, 1.6); L.position.y = 1.74; g.add(L); g.userData.light = L; }
  addUpdate(g, (dt, t) => { const f = 0.9 + Math.sin(t * 9.1) * 0.05 + Math.sin(t * 3.7) * 0.05; gl.material.opacity = 0.75 * f; if (g.userData.light) g.userData.light.intensity = 1.6 * f; });
  g.userData.footprint = 0.4; g.userData.noBatch = true; return g;
}

function crate(o) {
  const g = group('crate'); const c = o.color != null ? o.color : PALETTE.teal, b = new GeoBuilder();
  b.box(c, 0, 0.28, 0, 0.9, 0.56, 0.62); b.box(shadeHex(c, 0.78), 0, 0.58, 0, 0.96, 0.06, 0.68);
  b.box(PALETTE.sunflower, 0, 0.3, 0.315, 0.9, 0.1, 0.01); b.box(PALETTE.sunflower, 0.46, 0.3, 0, 0.01, 0.1, 0.62);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(STEEL, sx * 0.46, 0.28, sz * 0.32, 0.06, 0.6, 0.06);
  b.tube(0xff5a36, new THREE.Vector3(-0.2, 0.62, 0), new THREE.Vector3(0.2, 0.62, 0), 0.025, 5);
  const mesh = new THREE.Mesh(b.build(), vcMaterial());
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh); g.userData.footprint = 0.6; return g;
}

function stove(o) {
  const g = group('stove'); const b = new GeoBuilder();
  b.cyl(INK, 0, 0.04, 0, 0.22, 0.24, 0.08, 8); b.cyl(STEEL, 0, 0.12, 0, 0.1, 0.12, 0.1, 6);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; b.box(STEEL, Math.cos(a) * 0.12, 0.2, Math.sin(a) * 0.12, 0.2, 0.025, 0.025, 0, -a, 0); }
  b.cyl(PALETTE.teal, 0, 0.35, 0, 0.17, 0.15, 0.24, 8); b.cyl(shadeHex(PALETTE.teal, 0.7), 0, 0.485, 0, 0.17, 0.17, 0.04, 8);
  b.sphere(PALETTE.sunflower, 0, 0.53, 0, 0.035, 5, 4);
  b.tube(INK, new THREE.Vector3(0.17, 0.38, 0), new THREE.Vector3(0.36, 0.34, 0), 0.015, 4);
  b.cone(PALETTE.coral, 0.4, 0.07, 0.15, 0.07, 0.16, 6); // gas canister
  const mesh = new THREE.Mesh(b.build(), vcMaterial());
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh);
  const fl = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.1, 6), basic(0x6fb7ff)); fl.position.y = 0.2; g.add(fl);
  const steam = []; for (let i = 0; i < 4; i++) { const s = glowSprite(0.35, 0xffffff, 0.0); s.material.blending = THREE.NormalBlending; g.add(s); steam.push(s); }
  addUpdate(g, (dt, t) => {
    fl.scale.setScalar(0.85 + Math.sin(t * 30) * 0.15);
    steam.forEach((s, i) => { const k = ((t * 0.45 + i / 4) % 1); s.position.set(Math.sin(k * 6 + i) * 0.06, 0.55 + k * 0.7, 0); s.scale.setScalar(0.2 + k * 0.5); s.material.opacity = (1 - k) * 0.38; });
  });
  g.userData.footprint = 0.4; g.userData.noBatch = true; return g;
}

function flagpole(o) {
  const g = group('flagpole'); const h = o.height || 4.2, b = new GeoBuilder();
  b.cyl(0x7e8aa6, 0, 0.05, 0, 0.5, 0.6, 0.1, 7);
  b.cyl(STEEL, 0, h / 2, 0, 0.03, 0.045, h, 6);
  b.sphere(PALETTE.dilly, 0, h + 0.06, 0, 0.08, 6, 5);
  for (let i = 0; i < 3; i++) b.tube(PALETTE.sunflower, new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(Math.cos(i * 2.1) * 0.9, 0, Math.sin(i * 2.1) * 0.9), 0.012, 3);
  const poleMesh = new THREE.Mesh(b.build(), vcMaterial());
  poleMesh.castShadow = true; poleMesh.receiveShadow = true;
  g.add(poleMesh);
  const w = 1.7, hh = 1.0;
  const cloth = new THREE.Mesh(flagCloth(w, hh, 8, 4, (u, v) => {
    const diag = u * 0.9 + v * 0.6; // brand colours: amber field, sky-blue diagonal band, navy tail edge
    if (Math.abs(diag - 0.62) < 0.13) return PALETTE.sky;
    if (u > 0.9) return 0x14264f;
    return PALETTE.dilly;
  }), clothMaterial());
  cloth.position.set(0.03, h - 0.08, 0); cloth.castShadow = true; g.add(cloth);
  addUpdate(g, (dt, t) => { FLUTTER.value = t; });
  g.userData.footprint = 1; g.userData.height = h; g.userData.noBatch = true; return g;
}

function rock(o) {
  const g = group('rock'); const size = o.size || 1.2, seed = o.seed | 0;
  const geo = new THREE.IcosahedronGeometry(size, 1); geo.scale(1, 0.75, 0.9); jitter(geo, size * 0.35, seed + 3);
  const b = new GeoBuilder(); b.add(geo, snowRockColor(0x3a4660, seed), 0, size * 0.45, 0, 0, seed * 1.7, 0);
  const mesh = new THREE.Mesh(b.build(), vcMaterial());
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh); g.userData.footprint = size; return g;
}

let _seracMat = null;
export function seracMaterial() {
  if (!_seracMat) {
    _seracMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.16, metalness: 0.14 });
    _seracMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.2);
        totalEmissiveRadiance += vec3(0.18, 0.58, 0.92) * sRim * 0.45;`);
    };
    _seracMat.customProgramCacheKey = () => 'ta-serac-ice';
  }
  return _seracMat;
}

function serac(o) {
  const g = group('serac'); const size = o.size || 3, seed = o.seed | 0, R = rng(seed + 11), b = new GeoBuilder();
  const n = 3 + Math.floor(R() * 2);
  const lean = o.overhang ? 0.34 : 0;
  for (let i = 0; i < n; i++) {
    const h = size * (0.75 + R() * 0.85), r = size * (0.28 + R() * 0.2);
    const geo = new THREE.CylinderGeometry(r * (o.overhang ? 0.92 : 0.7), r, h, 5 + (i % 2), 3); jitter(geo, r * 0.28, seed + i);
    const tilt = lean + (R() - 0.5) * 0.4;
    b.add(geo, (nv, a, f) => (nv.y > 0.68 ? 0xf2fbff : [0x7fe3ff, 0x58d0f5, 0xa9f0ff, 0x38b2e2][(f + i) % 4]), (i - n / 2) * r * 1.05 + (R() - 0.5) * r, h / 2 - 0.1, (R() - 0.5) * r + (o.overhang ? size * 0.12 : 0), tilt, R() * 3, (R() - 0.5) * 0.35);
  }
  if (o.overhang) {
    const cap = new THREE.DodecahedronGeometry(size * 0.46, 0); cap.scale(1.25, 0.55, 0.95); jitter(cap, size * 0.1, seed + 41);
    b.add(cap, (nv) => (nv.y > 0.5 ? 0xf4fbff : 0x6ad9ff), 0, size * 1.1, size * 0.32, 0.22, 0, 0);
  }
  const mesh = new THREE.Mesh(b.build(), seracMaterial());
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh); g.userData.footprint = size; return g;
}

function camp(o) {
  const g = group('camp'); const n = o.tents != null ? o.tents : 3, R = rng((o.seed | 0) + 5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4, r = n > 1 ? 4.2 : 0;
    const t = makeProp('tent', { seed: (o.seed | 0) + i * 3 + 1, lit: o.lit, color: BRIGHTS[(((o.seed | 0) + i * 3)) % BRIGHTS.length] });
    t.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); t.rotation.y = Math.atan2(-Math.cos(a), Math.sin(a)) + Math.PI * 0.0 + (R() - 0.5) * 0.4; g.add(t);
  }
  const lamp = makeProp('camp-lamp', { light: o.light }); lamp.position.set(0.2, 0, 0.2); g.add(lamp);
  const st = makeProp('stove'); st.position.set(-1.2, 0, 0.8); g.add(st);
  const c1 = makeProp('crate', { color: PALETTE.orange }); c1.position.set(1.3, 0, 1.0); c1.rotation.y = 0.4; g.add(c1);
  const c2 = makeProp('crate', { color: PALETTE.magenta }); c2.position.set(1.9, 0, 0.3); c2.rotation.y = -0.2; g.add(c2);
  const oc = makeProp('o2-cache'); oc.position.set(0.2, 0, -1.6); oc.rotation.y = 0.2; g.add(oc);
  const pn = makeProp('pennants', { len: 7, seed: o.seed }); pn.position.set(0, 0, -4.6); g.add(pn);
  g.userData.footprint = 8; g.userData.noBatch = true;
  g.userData.update = (dt, t) => { g.traverse((c) => { if (c !== g && c.userData.update && c.userData.update !== g.userData.update && c.parent === g) c.userData.update(dt, t); }); };
  return g;
}

const BUILD = { tent, pennants, 'o2-cache': o2cache, ladder, anchor, 'fixed-rope': fixedRope, 'summit-cairn': cairn, 'camp-lamp': campLamp, crate, stove, flagpole, rock, serac, camp };

export function makeProp(kind, opts = {}) {
  const f = BUILD[kind]; if (!f) throw new Error('unknown prop kind: ' + kind);
  const g = f(opts); g.userData.kind = kind; return g;
}

// disposes the geometry / own materials of a prop (shared materials are kept)
export function disposeProp(obj) {
  obj.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material && c.material !== vcMaterial() && c.material !== clothMaterial() && c.material !== seracMaterial() && c.material.dispose) c.material.dispose(); });
  if (obj.parent) obj.parent.remove(obj);
}
