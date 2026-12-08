// DILLY NITE - view layer: renderer, bright stylised island (terrain, sea, sky, buildings, props), builds,
// the Brine Storm wall, loot beams and all particle FX. No post-processing: everything is merged / instanced
// so a busy view stays well under ~250 draw calls.
import * as THREE from "three";
import { mergeBufferGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";
import { HALF, SEA, GRID, GRID_H, POIS, RARITIES, HEALS, MATS } from "./data.js?v=20261208233859";
import { terrainH, surfaceAt, poiAt } from "./world.js?v=20261208233859";
import { makeBuildMesh, makeBuildGhost, makeChestMesh, makeLlamaMesh, makeSupplyDropMesh, makeLootMesh } from "./actors.js?v=20261208233859";
import { clamp, lerp, mulberry32 } from "./util.js?v=20261208233859";
import { biomeAt, riverRd } from "./mapgen.js?v=20261208233859";
import { paintGround, buildDetail, updateDetail } from "./detail.js?v=20261208233859";

if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

export const R = { quality: "high", time: 0, dt: 0.016, shake: 0, stormInside: false, stormDist: 1e9, stormK: 0, info: { calls: 0, triangles: 0 } };

const QUALITY = {
  high: { cell: 5, shadow: 2048, shadowR: 92, far: 3400, pr: 1.5, decor: 1, aa: true, fog: 0.00054 },
  low: { cell: 8, shadow: 0, shadowR: 60, far: 1700, pr: 1, decor: 0.35, aa: false, fog: 0.00072 }
};
const EXT = HALF + 20; // terrain half extent

// ---------------------------------------------------------------------------------------------
// small helpers
const C = (hex) => new THREE.Color(hex);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function hash2(ix, iz) { let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}
const fbm2 = (x, z) => vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 5.2, z * 2.1 - 3.1) * 0.3 + vnoise(x * 4.3 - 9.7, z * 4.3 + 1.3) * 0.15;
const GLSL_COMMON = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += vn(p) * a; p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`;

function canvasTex(w, h, draw, rep = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function bumpCanvasTex(w, h, draw, rep = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.LinearEncoding; t.anisotropy = 4;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------------------------------------
// geometry accumulation (vertex coloured, optional per-vertex tint flag for instance recolouring)
function prepGeo(geo, color, matrix, grade, tint) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const col = new Float32Array(n * 3), p = g.attributes.position;
  let y0 = 1e9, y1 = -1e9;
  if (grade) for (let i = 0; i < n; i++) { y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); }
  for (let i = 0; i < n; i++) {
    const k = grade ? lerp(grade[0], grade[1], (p.getY(i) - y0) / (y1 - y0 || 1)) : 1;
    col[i * 3] = color.r * k; col[i * 3 + 1] = color.g * k; col[i * 3 + 2] = color.b * k;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(n).fill(tint ? 1 : 0), 1));
  return g;
}
class Acc {
  constructor() { this.parts = []; }
  add(geo, color, matrix, grade, tint) { this.parts.push(prepGeo(geo, color instanceof THREE.Color ? color : C(color), matrix, grade, tint)); return this; }
  box(w, h, d, color, x, y, z, tint, grade) { return this.add(new THREE.BoxGeometry(w, h, d), color, new THREE.Matrix4().makeTranslation(x, y, z), grade, tint); }
  geo() { const g = mergeBufferGeometries(this.parts, false); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}
function lumpy(g, amt, sy = 1, seed = 1) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (hash2(Math.round(x * 97 + seed * 31), Math.round(y * 53 + z * 71)) - 0.5) * 2 * amt;
    p.setXYZ(i, x * k, y * k * sy, z * k);
  }
  g.computeVertexNormals(); return g;
}
const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

// indexed mesh builder with world-space UVs for buildings
class MeshBuilder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }
  quad(v, n, uvs, cols) {
    const o = this.pos.length / 3, a = v[0], b = v[1], c = v[2];
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    for (let i = 0; i < 4; i++) { this.pos.push(v[i][0], v[i][1], v[i][2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(uvs[i][0], uvs[i][1]); this.col.push(cols[i][0], cols[i][1], cols[i][2]); }
    if (!flip) this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); else this.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  tri(a, b, c, color, k = 1, uvS = 0.5) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const o = this.pos.length / 3;
    for (const p of [a, b, c]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.uv.push((p[0] + p[2]) * uvS, p[1] * uvS); this.col.push(color.r * k, color.g * k, color.b * k); }
    this.idx.push(o, o + 1, o + 2);
  }
  // axis-aligned box with world-space uvs (uvS tiles per metre). aoLow darkens the bottom of the side faces.
  box(x0, y0, z0, x1, y1, z1, color, uvS = 0.4, bottom = false, aoLow = 0.82, flatCol = false) {
    const hi = [color.r, color.g, color.b], lo = flatCol ? hi : [color.r * aoLow, color.g * aoLow, color.b * aoLow];
    const top = [color.r * 1.06, color.g * 1.06, color.b * 1.06];
    // +X / -X
    for (const [sx, X] of [[1, x1], [-1, x0]]) this.quad([[X, y0, z0], [X, y0, z1], [X, y1, z1], [X, y1, z0]], [sx, 0, 0], [[z0 * uvS, y0 * uvS], [z1 * uvS, y0 * uvS], [z1 * uvS, y1 * uvS], [z0 * uvS, y1 * uvS]], [lo, lo, hi, hi]);
    for (const [sz, Z] of [[1, z1], [-1, z0]]) this.quad([[x0, y0, Z], [x1, y0, Z], [x1, y1, Z], [x0, y1, Z]], [0, 0, sz], [[x0 * uvS, y0 * uvS], [x1 * uvS, y0 * uvS], [x1 * uvS, y1 * uvS], [x0 * uvS, y1 * uvS]], [lo, lo, hi, hi]);
    this.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], [[x0 * uvS, z0 * uvS], [x1 * uvS, z0 * uvS], [x1 * uvS, z1 * uvS], [x0 * uvS, z1 * uvS]], [top, top, top, top]);
    if (bottom) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0 * uvS, z0 * uvS], [x1 * uvS, z0 * uvS], [x1 * uvS, z1 * uvS], [x0 * uvS, z1 * uvS]], [hi, hi, hi, hi]);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.pos.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
  get empty() { return this.pos.length === 0; }
}

// vertex-coloured material that lets instanceColor recolour only vertices flagged with tint=1 (car bodies, flowers)
function tintMat(o) {
  const m = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.85 }, o));
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = "attribute float tint;\n" + sh.vertexShader.replace("#include <color_vertex>", "vColor = color.xyz;\n#ifdef USE_INSTANCING_COLOR\n vColor = mix(color.xyz, color.xyz * instanceColor.xyz, tint);\n#endif");
  };
  m.customProgramCacheKey = () => "dn-tint";
  return m;
}
const stdMat = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.85, metalness: 0 }, o));

// ---------------------------------------------------------------------------------------------
// renderer / scene / lights
let skyU, waterU, stormU, stormCapU, beamU, padTex, cloudMesh = null, particles = {}, fxState = null;
let worldGroup, dynGroup, fxGroup;
const _v = new THREE.Vector3();

export function createRenderer(canvas, quality = "high") {
  const q = QUALITY[quality] || QUALITY.high; R.quality = QUALITY[quality] ? quality : "high"; R.q = q;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.aa, powerPreference: "high-performance", alpha: false });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = q.shadow > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x9bd2f8, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, q.far);
  scene.fog = new THREE.FogExp2(0x9bd2f8, q.fog);
  const hemi = new THREE.HemisphereLight(0x7acaff, 0x4b6c36, 0.88);
  const sun = new THREE.DirectionalLight(0xffe6b3, 2.30);
  sun.castShadow = q.shadow > 0;
  if (q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    Object.assign(sun.shadow.camera, { left: -q.shadowR, right: q.shadowR, top: q.shadowR, bottom: -q.shadowR, near: 1, far: 950 });
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.10;
  }
  const el = 36 * Math.PI / 180, az = 212 * Math.PI / 180;
  R.sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
  scene.add(hemi, sun, sun.target);
  Object.assign(R, { renderer, scene, camera, hemi, sun, canvas, fogBase: q.fog, fogCol: C(0x9bd2f8), fogColStorm: C(0x3e156e) });
  worldGroup = new THREE.Group(); dynGroup = new THREE.Group(); fxGroup = new THREE.Group();
  scene.add(worldGroup, dynGroup, fxGroup);
  makeSky(); initFX(); makeEnvMap();
  window.addEventListener("resize", resize);
  resize();
  return R;
}
export function resize() {
  const { renderer, camera } = R; if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight;
  R.pr = Math.min(window.devicePixelRatio || 1, R.q.pr);
  renderer.setPixelRatio(R.pr); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (particles.uScale) particles.uScale.value = (h * R.pr) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}
export function setQuality(level) { // lightweight runtime switch (shadows / pixel ratio / fog); terrain & decor resolution is fixed at build time
  const q = QUALITY[level]; if (!q) return; R.quality = level; R.q = q;
  R.renderer.shadowMap.enabled = q.shadow > 0; R.sun.castShadow = q.shadow > 0; R.camera.far = q.far; R.camera.updateProjectionMatrix(); R.fogBase = q.fog; resize();
}

// procedural sky environment (PMREM) so metals / glossy parts reflect rich vibrant sky instead of going flat
function makeEnvMap() {
  try {
    const es = new THREE.Scene(), g = new THREE.SphereGeometry(50, 24, 12), pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(), top = C(0x1f6be0), mid = C(0x9ad3ff), gnd = C(0x4b6e35);
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 50; if (y > 0) c.copy(mid).lerp(top, Math.pow(y, 0.55)); else c.copy(mid).lerp(gnd, Math.min(1, -y * 3)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sunM = new THREE.Mesh(new THREE.SphereGeometry(6.5, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 6.9, 5.1) })); sunM.position.copy(R.sunDir).multiplyScalar(42); es.add(sunM);
    const pm = new THREE.PMREMGenerator(R.renderer); R.envRT = pm.fromScene(es, 0.02); R.scene.environment = R.envRT.texture; pm.dispose(); g.dispose();
  } catch (e) { /* env map is cosmetic */ }
}

// ---------------------------------------------------------------------------------------------
// sky: vibrant Chapter 1 royal-azure to sunlit horizon gradient, golden sun corona, sculpted painterly cumulus clouds
function makeSky() {
  skyU = { top: { value: C(0x1556c8) }, mid: { value: C(0x3f9ef5) }, hor: { value: R.fogCol.clone() }, sunDir: { value: R.sunDir.clone() }, sunCol: { value: C(0xffe29c) }, time: { value: 0 }, cloud: { value: 0.58 }, storm: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p; gl_Position.z = p.w; }",
    fragmentShader: `uniform vec3 top, mid, hor, sunDir, sunCol; uniform float time, cloud, storm; varying vec3 vD;` + GLSL_COMMON + `
      void main(){
        vec3 d = normalize(vD); float h = d.y;
        float s = max(dot(d, sunDir), 0.0);
        vec3 warmHor = mix(hor, vec3(0.96, 0.87, 0.72), pow(s, 3.0) * 0.42 * (1.0 - storm));
        vec3 c = mix(warmHor, mix(mid, top, smoothstep(0.08, 0.76, h)), smoothstep(-0.02, 0.28, h));
        // Golden afternoon sun disc + painterly multi-ring halo
        c += sunCol * (smoothstep(0.9991, 0.99975, s) * 5.2 + pow(s, 180.0) * 0.65 + pow(s, 18.0) * 0.28 + pow(s, 4.0) * 0.11) * (1.0 - storm * 0.75);
        if (h > 0.004) {
          vec2 uv = d.xz / (h + 0.16) * 1.05 + vec2(time * 0.005, time * 0.002);
          float n = fbm(uv) * 0.72 + fbm(uv * 2.3 - 3.7) * 0.28;
          float n2 = fbm(uv + sunDir.xz * 0.085);
          float cov = smoothstep(0.49 - cloud * 0.12, 0.72, n) * smoothstep(0.0, 0.12, h);
          float lit = clamp(0.65 + (n - n2) * 3.8 + smoothstep(0.55, 0.85, n) * 0.25, 0.22, 1.15);
          vec3 shadowC = mix(vec3(0.56, 0.68, 0.89), vec3(0.28, 0.14, 0.46), storm);
          vec3 lightC = mix(vec3(1.0, 0.98, 0.94), vec3(0.66, 0.42, 0.88), storm);
          vec3 cc = mix(shadowC, lightC, clamp(lit, 0.0, 1.0)) + sunCol * pow(s, 6.0) * 0.26 * (1.0 - storm);
          c = mix(c, cc, cov * 0.94);
        }
        // Electric purple-indigo storm sky shift
        vec3 stormSky = mix(vec3(0.22, 0.07, 0.38), vec3(0.11, 0.04, 0.24), smoothstep(0.0, 0.7, h));
        c = mix(c, stormSky, storm * 0.68);
        gl_FragColor = vec4(c, 1.0);
        gl_FragColor = linearToOutputTexel(gl_FragColor);
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 28, 16), mat);
  sky.frustumCulled = false; sky.renderOrder = 100; R.scene.add(sky); R.sky = sky;
}

// 3D stylized puffy cumulus clouds drifting above the island & along the distant lobby horizon
function buildClouds(W) {
  const rng = mulberry32((W.seed ^ 0x4c100d) >>> 0);
  const puff = new Acc();
  const puffs = [
    [0, 1.6, 0, 14.2, 0xfffef8], [-12.0, -1.0, 2.2, 10.6, 0xeef6ff], [12.4, -0.8, -1.6, 11.2, 0xf2f8ff],
    [4.6, 6.4, 1.2, 10.2, 0xffffff], [-5.8, 5.6, -2.2, 9.4, 0xfffdf8], [18.5, -2.2, 1.0, 7.6, 0xdceafb], [-18.0, -2.4, -1.2, 7.4, 0xdceafb]
  ];
  for (const [x, y, z, r, col] of puffs) {
    puff.add(lumpy(new THREE.IcosahedronGeometry(r, 2).translate(x, y, z), 0.09, 0.82, x + z), col, null, [0.78, 1.06]);
  }
  const hiN = R.quality === "high" ? 28 : 14;
  const horN = R.quality === "high" ? 12 : 4;
  const n = hiN + horN;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, emissive: 0xd0e8ff, emissiveIntensity: 0.34, fog: true });
  const m = new THREE.InstancedMesh(puff.geo(), mat, n);
  m.frustumCulled = false;
  for (let i = 0; i < hiN; i++) {
    const a = (i / hiN) * Math.PI * 2 + rng() * 0.35;
    const rad = 210 + rng() * 960;
    const sc = 0.95 + rng() * 1.45;
    _m.compose(_p.set(Math.cos(a) * rad, 285 + rng() * 95, Math.sin(a) * rad), _q.setFromAxisAngle(Y_AXIS, rng() * 6.28), _s.set(sc * 1.18, sc * 0.94, sc));
    m.setMatrixAt(i, _m);
  }
  // Distant sunlit cumulus band low on the ocean horizon for scenic depth in the Lobby & coastal vistas
  for (let i = 0; i < horN; i++) {
    const a = (i / horN) * Math.PI * 2 + rng() * 0.25;
    const rad = 820 + rng() * 440;
    const sc = 1.4 + rng() * 1.4;
    _m.compose(_p.set(Math.cos(a) * rad, 158 + rng() * 68, Math.sin(a) * rad), _q.setFromAxisAngle(Y_AXIS, rng() * 6.28), _s.set(sc * 1.45, sc * 0.85, sc));
    m.setMatrixAt(hiN + i, _m);
  }
  m.instanceMatrix.needsUpdate = true;
  worldGroup.add(m);
  cloudMesh = m;
}

// Sculpted misty outer coastal mountain ranges around the ocean horizon (gives Lobby & coastal views dramatic alpine depth!)
function buildHorizonIslands(W) {
  const rng = mulberry32((W.seed ^ 0x77150a) >>> 0);
  const acc = new Acc();
  const count = 20;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const dist = 1090 + rng() * 390;
    const peaks = 2 + (rng() * 3 | 0);
    for (let k = 0; k < peaks; k++) {
      const ang = a + (k - 1) * 0.088;
      const px = Math.cos(ang) * (dist + (rng() - 0.5) * 110), pz = Math.sin(ang) * (dist + (rng() - 0.5) * 110);
      const h = (k === 0 ? 74 : 46) + rng() * 62, r = (k === 0 ? 190 : 140) + rng() * 145;
      const g = new THREE.SphereGeometry(1, 16, 9, 0, Math.PI * 2, 0, Math.PI * 0.54);
      const pos = g.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v), vy = pos.getY(v), vz = pos.getZ(v);
        const ridge = 1 + 0.24 * Math.sin(vx * 3.4 + i * 2.3 + k) * Math.cos(vz * 2.9 - k * 1.4);
        const crest = Math.pow(Math.max(0, vy), 0.72);
        pos.setXYZ(v, px + vx * r * ridge, SEA - 18 + crest * h * ridge, pz + vz * r * ridge);
      }
      g.computeVertexNormals();
      const baseHex = k === 0 ? 0x527fa8 : (k === 1 ? 0x5f8cb5 : 0x6f9cc2);
      acc.add(g, baseHex, null, [0.76, 1.14]);
    }
  }
  const m = new THREE.Mesh(acc.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, metalness: 0, fog: true }));
  m.matrixAutoUpdate = false;
  worldGroup.add(m);
}

// ---------------------------------------------------------------------------------------------
// island scene
let W_ = null, terrainMeshes = [], bakedParts = [];
export function buildIslandScene(W) {
  W_ = W; R.W = W;
  buildTerrainAndSea(W);
  buildClouds(W);
  buildHorizonIslands(W);
  buildBuildings(W);
  buildProps(W);
  buildDecor(W);
  buildInteractables(W);
  buildLaunchPads(W);
  buildMapDetail(W);
  initBuilds();
  initCover();
  initStorm();
  R.sun.castShadow = R.q.shadow > 0;
  // terrain and sea only receive shadows; everything flagged cast in builders
  return R;
}

let DETAIL = null, detailTex = null;
function buildMapDetail(W) {
  DETAIL = buildDetail(W, worldGroup, { hiShadow: R.q.shadow > 0, stdMat, H: (x, z) => terrainH(W, x, z) });
}
// ---- terrain (rich ACES-tuned Chapter 1 Fortnite meadow, forest, autumn, cliff & beach palette) ---
const PAL = {
  forest: C(0x235f2c), needle: C(0x3a5428), autumn1: C(0xc26e22), autumn2: C(0x9e3f1f), scrub: C(0x9f8f47), farm: C(0x6fa134), snow: C(0xdce6f0), pave: C(0x6c737f), gravel: C(0x787266),
  g1: C(0x3b8a2e), g2: C(0x5ca436), g3: C(0x2c6f2c), dry: C(0x889b41), sand: C(0xe2cc90), sandWet: C(0xc2ad72), under: C(0xcab982),
  rock1: C(0x857f74), rock2: C(0x5c574f), dirt: C(0xa37e4e), asphalt: C(0x4b515c), crop1: C(0xc7a33d), crop2: C(0x8ca13a), path: C(0xb49461)
};
function poiPaths() {
  // minimum spanning tree between POIs: soft dirt tracks
  const segs = [], inT = new Set([0]);
  while (inT.size < POIS.length) {
    let best = null, bd = 1e9;
    for (const i of inT) for (let j = 0; j < POIS.length; j++) { if (inT.has(j)) continue; const d = Math.hypot(POIS[i].x - POIS[j].x, POIS[i].z - POIS[j].z); if (d < bd) { bd = d; best = [i, j]; } }
    inT.add(best[1]); segs.push([POIS[best[0]], POIS[best[1]]]);
  }
  return segs;
}
function segDist(px, pz, a, b) { const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t)); }

function buildTerrainAndSea(W) {
  const q = R.q, cell = q.cell, N = Math.round(EXT * 2 / cell) + 1, CH = (N - 1) / 6;
  const Hs = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) Hs[j * N + i] = terrainH(W, i * cell - EXT, j * cell - EXT);
  const tmp = new THREE.Color(), bw = {};
  const cols = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = i * cell - EXT, z = j * cell - EXT, h = Hs[k];
    const hl = Hs[j * N + Math.max(0, i - 1)], hr = Hs[j * N + Math.min(N - 1, i + 1)], hd = Hs[Math.max(0, j - 1) * N + i], hu = Hs[Math.min(N - 1, j + 1) * N + i];
    let nx = (hl - hr) / (2 * cell), nz = (hd - hu) / (2 * cell); const nl = Math.hypot(nx, 1, nz); nor[k * 3] = nx / nl; nor[k * 3 + 1] = 1 / nl; nor[k * 3 + 2] = nz / nl;
    const slope = 1 - nor[k * 3 + 1];
    const v = fbm2(x * 0.011, z * 0.011), v2 = vnoise(x * 0.045, z * 0.045);
    // grass + biomes (forest floor, autumn maple country, dry scrub, farm meadow)
    tmp.copy(PAL.g1).lerp(PAL.g2, smooth(0.32, 0.68, v)).lerp(PAL.g3, smooth(0.52, 0.85, 1 - v2) * 0.6);
    tmp.lerp(PAL.dry, smooth(25, 44, h) * 0.5);
    biomeAt(x, z, bw);
    if (bw.scrub > 0) tmp.lerp(PAL.scrub, bw.scrub * 0.78);
    if (bw.farm > 0) tmp.lerp(PAL.farm, bw.farm * 0.55);
    if (bw.autumn > 0) tmp.lerp(v2 > 0.5 ? PAL.autumn1 : PAL.autumn2, bw.autumn * (0.3 + 0.36 * vnoise(x * 0.03, z * 0.03)));
    if (bw.forest > 0) tmp.lerp(v2 > 0.55 ? PAL.needle : PAL.forest, bw.forest * 0.75);
    // paved / gravel ground of the towns
    for (const p of POIS) {
      if (p.id === "tilted" || p.id === "retail") tmp.lerp(PAL.pave, smooth(p.r * 0.78, p.r * 0.6, Math.hypot(x - p.x, z - p.z)) * 0.78);
      else if (p.id === "dusty") tmp.lerp(PAL.gravel, smooth(p.r * 0.85, p.r * 0.6, Math.hypot(x - p.x, z - p.z)) * 0.9);
      else if (p.id === "tomato" || p.id === "greasy") tmp.lerp(PAL.path, smooth(p.r * 0.5, p.r * 0.3, Math.hypot(x - p.x, z - p.z)) * 0.45);
    }
    // rock on steep ground / high peaks, snow caps
    tmp.lerp(PAL.rock1, smooth(0.065, 0.16, slope + (v2 - 0.5) * 0.045) * 0.95);
    tmp.lerp(PAL.rock2, smooth(0.15, 0.28, slope) * 0.85);
    if (h > 56) tmp.lerp(PAL.snow, smooth(56, 66, h + (v2 - 0.5) * 5) * (1 - smooth(0.2, 0.45, slope) * 0.8));
    // sand beach + seabed (valley floors beside the rivers read as sandy banks)
    let sandT = smooth(3.4, 1.6, h + (v2 - 0.5) * 0.9);
    if (sandT > 0 && h > -0.2) { const rdv = riverRd(W, x, z); if (rdv < 60) sandT *= smooth(7, 2.5, rdv) * 0.9 + (h < 1.9 ? 0.1 : 0); }
    if (sandT > 0) tmp.lerp(h < 0.35 ? PAL.sandWet : PAL.sand, sandT);
    if (h < -0.3) tmp.lerp(PAL.under, smooth(-0.3, -2, h) * 0.9);
    const jit = 0.96 + hash2(i, j) * 0.08;
    cols[k * 3] = tmp.r * jit; cols[k * 3 + 1] = tmp.g * jit; cols[k * 3 + 2] = tmp.b * jit;
  }
  detailTex = paintGround(W, EXT, R.quality === "high" ? 2048 : 1024);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detailTex }; sh.uniforms.dExt = { value: EXT };
    sh.vertexShader = "varying vec3 vWP; varying vec3 vWN;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vWP = transformed; vWN = normal;");
    sh.fragmentShader = "varying vec3 vWP; varying vec3 vWN;\nuniform sampler2D detailMap; uniform float dExt;\n" + GLSL_COMMON + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      vec4 dt = texture2D(detailMap, (vWP.xz + dExt) / (2.0 * dExt));
      // detailMap is premultiplied sRGB canvas texture — unpremultiply and decode to linear!
      vec3 dtUn = dt.a > 0.002 ? clamp(dt.rgb / dt.a, 0.0, 1.0) : vec3(0.0);
      vec3 dtLin = pow(dtUn, vec3(2.2));
      diffuseColor.rgb = mix(diffuseColor.rgb, dtLin, dt.a);
      float broad = fbm(vWP.xz * 0.025);
      float tn = fbm(vWP.xz * 0.075) * 0.55 + vn(vWP.xz * 0.7) * 0.3 + vn(vWP.xz * 2.8) * 0.15;
      // Stylized cliff-rock strata on steep slopes
      float steep = smoothstep(0.14, 0.32, 1.0 - vWN.y);
      float strata = 0.85 + 0.24 * sin(vWP.y * 1.45 + fbm(vWP.xz * 0.12) * 3.2);
      float grassMod = (0.86 + 0.28 * tn) * (0.93 + 0.14 * broad);
      diffuseColor.rgb *= mix(grassMod, strata * (0.88 + 0.24 * tn), steep) * (1.0 - 0.55 * dt.a) + 0.55 * dt.a * (0.92 + 0.16 * tn);`);
  };
  mat.customProgramCacheKey = () => "dn-terrain-v3";
  const n1 = CH + 1, idx = new Uint16Array(CH * CH * 6);
  for (let j = 0, o = 0; j < CH; j++) for (let i = 0; i < CH; i++) { const a = j * n1 + i, b = a + 1, c = a + n1 + 1, d = a + n1; idx.set([a, d, b, b, d, c], o); o += 6; }
  terrainMeshes = [];
  for (let cj = 0; cj < 6; cj++) for (let ci = 0; ci < 6; ci++) {
    const pos = new Float32Array(n1 * n1 * 3), cl = new Float32Array(n1 * n1 * 3), nn = new Float32Array(n1 * n1 * 3);
    for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) {
      const gi = ci * CH + i, gj = cj * CH + j, k = gj * N + gi, v = j * n1 + i;
      pos[v * 3] = gi * cell - EXT; pos[v * 3 + 1] = Hs[k]; pos[v * 3 + 2] = gj * cell - EXT;
      cl[v * 3] = cols[k * 3]; cl[v * 3 + 1] = cols[k * 3 + 1]; cl[v * 3 + 2] = cols[k * 3 + 2];
      nn[v * 3] = nor[k * 3]; nn[v * 3 + 1] = nor[k * 3 + 1]; nn[v * 3 + 2] = nor[k * 3 + 2];
    }
    const g = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(cl, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nn, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; worldGroup.add(m); terrainMeshes.push(m);
  }
  // sea: depth texture sampled from the terrain grid (R = (h + 12) / 16) — clean moire-free stylized Chapter 1 water
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) { data[k * 4] = clamp(Math.round((Hs[k] + 12) / 16 * 255), 0, 255); data[k * 4 + 3] = 255; }
  const ht = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); ht.magFilter = ht.minFilter = THREE.LinearFilter; ht.needsUpdate = true;
  waterU = {
    time: { value: 0 }, hmap: { value: ht }, ext: { value: EXT }, shallow: { value: C(0x36e0d0) }, mid: { value: C(0x138cd4) }, deep: { value: C(0x0b439c) },
    skyCol: { value: C(0x7ac4fa) }, sunDir: { value: R.sunDir.clone() }, sunCol: { value: C(0xffe9b0) }, fogCol: { value: R.fogCol.clone() }, fogD: { value: R.fogBase }, camPos: { value: new THREE.Vector3() }, storm: { value: 0 }
  };
  const wm = new THREE.ShaderMaterial({
    uniforms: waterU, transparent: true, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float time, ext, fogD, storm; uniform vec3 shallow, mid, deep, skyCol, sunDir, sunCol, fogCol, camPos; uniform sampler2D hmap; varying vec3 vW;` + GLSL_COMMON + `
      vec2 waveGrad(vec2 p, float dist){
        // Smooth distance-faded fbm swell gradients (zero concentric moire banding at altitude!)
        float nearK = 1.0 - smoothstep(60.0, 420.0, dist);
        float midK = 1.0 - smoothstep(140.0, 900.0, dist);
        float e = 1.6;
        vec2 p1 = p * 0.045 + vec2(time * 0.14, time * 0.09);
        float a0 = fbm(p1), ax = fbm(p1 + vec2(e * 0.045, 0.0)), az = fbm(p1 + vec2(0.0, e * 0.045));
        vec2 g = vec2(ax - a0, az - a0) * 5.5 * midK;
        if (nearK > 0.01) {
          vec2 p2 = p * 0.28 + vec2(-time * 0.25, time * 0.19);
          float b0 = vn(p2), bx = vn(p2 + vec2(0.18, 0.0)), bz = vn(p2 + vec2(0.0, 0.18));
          g += vec2(bx - b0, bz - b0) * 1.45 * nearK;
        }
        return g;
      }
      void main(){
        vec2 p = vW.xz; vec3 v = normalize(camPos - vW); float dist = length(camPos - vW);
        vec2 g = waveGrad(p, dist);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec2 huv = (p + ext) / (2.0 * ext);
        float th = texture2D(hmap, clamp(huv, 0.001, 0.999)).r * 16.0 - 12.0; if (huv.x < 0.0 || huv.y < 0.0 || huv.x > 1.0 || huv.y > 1.0) th = -12.0;
        float depth = max(0.0, -th);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.2) * 0.68 + 0.05;
        vec3 base = mix(shallow, mid, smoothstep(0.15, 2.4, depth)); base = mix(base, deep, smoothstep(2.4, 9.5, depth));
        vec3 c = mix(base, skyCol, fres * (1.0 - 0.3 * smoothstep(140.0, 800.0, dist)));
        vec3 hv = normalize(sunDir + v);
        c += sunCol * (pow(max(dot(n, hv), 0.0), 220.0) * 2.6 + pow(max(dot(n, hv), 0.0), 28.0) * 0.1) * (1.0 - 0.65 * smoothstep(200.0, 900.0, dist)) * (1.0 - storm * 0.7);
        float foam = (1.0 - smoothstep(0.0, 1.05, depth)) * (0.58 + 0.42 * sin(time * 1.4 + depth * 6.0 + vn(p * 0.25) * 5.0)) * (1.0 - 0.45 * smoothstep(120.0, 520.0, dist));
        float lines = smoothstep(0.84, 0.98, sin(depth * 2.2 - time * 1.15 + vn(p * 0.08) * 4.5)) * (1.0 - smoothstep(0.4, 2.9, depth)) * smoothstep(0.25, 0.75, vn(p * 0.22 + time * 0.05)) * (1.0 - smoothstep(70.0, 280.0, dist));
        foam = max(foam, lines * 0.88);
        float cr = smoothstep(0.66, 0.96, fbm(p * 0.18 + time * 0.16)) * 0.14 * (1.0 - smoothstep(40.0, 260.0, dist));
        c = mix(c, vec3(0.96, 0.99, 1.0), clamp(foam + cr, 0.0, 1.0) * 0.85);
        // Storm tints ocean deep violet-indigo
        c = mix(c, c * vec3(0.58, 0.36, 0.85) + vec3(0.06, 0.02, 0.12), storm * 0.58);
        float a = mix(0.32, 0.98, smoothstep(0.04, 3.0, depth)); a = max(a, fres); a = max(a, foam * 0.92);
        float f = 1.0 - exp(-pow(dist * fogD, 2.0)); c = mix(c, fogCol, f);
        gl_FragColor = vec4(c, mix(a, 1.0, f)); gl_FragColor = linearToOutputTexel(gl_FragColor);
      }`
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), wm);
  sea.scale.set(R.q.far * 2.2, 1, R.q.far * 2.2); sea.position.y = SEA; sea.renderOrder = 2; sea.frustumCulled = false; worldGroup.add(sea); R.sea = sea;
}

// ---- building textures / materials -------------------------------------------------------------
const BTEX = {};
function buildingTextures() {
  if (BTEX.brick) return BTEX;
  const noise = (x, w, h, amt, n) => { for (let i = 0; i < n; i++) { const v = Math.random() * 255 | 0; x.fillStyle = `rgba(${v},${v},${v},${amt})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };
  BTEX.brick = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#b5aea3"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) for (let c = -1; c < 6; c++) {
      const o = (r % 2) * 24, v = 208 + (Math.random() * 42 | 0);
      x.fillStyle = `rgb(${v},${v - 9},${v - 16})`;
      x.fillRect(c * 48 + o + 2, r * 25.6 + 2, 44, 21.6);
      x.fillStyle = "rgba(255,255,255,0.24)"; x.fillRect(c * 48 + o + 2, r * 25.6 + 2, 44, 3);
      x.fillStyle = "rgba(30,18,12,0.26)"; x.fillRect(c * 48 + o + 2, r * 25.6 + 21, 44, 2.8);
    }
    noise(x, w, h, 0.1, 750);
  });
  BTEX.brickBump = bumpCanvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#202020"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) for (let c = -1; c < 6; c++) {
      const o = (r % 2) * 24, v = 212 + ((r * 19 + c * 31) & 23);
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.fillRect(c * 48 + o + 2.5, r * 25.6 + 2.5, 43, 20.6);
    }
    noise(x, w, h, 0.09, 600);
  });
  BTEX.wood = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#efe9e0"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) {
      const y = r * 25.6, gr = x.createLinearGradient(0, y, 0, y + 25.6);
      gr.addColorStop(0, "rgba(255,255,255,0.25)"); gr.addColorStop(0.5, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(40,28,18,0.3)");
      x.fillStyle = gr; x.fillRect(0, y, w, 25.6);
      x.fillStyle = "rgba(45,30,18,0.46)"; x.fillRect(0, y, w, 2.5);
    }
    for (let i = 0; i < 150; i++) { x.fillStyle = `rgba(90,65,45,${0.04 + Math.random() * 0.06})`; x.fillRect(Math.random() * w, Math.random() * h, 24 + Math.random() * 54, 1.5); }
  });
  BTEX.woodBump = bumpCanvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#d8d8d8"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) {
      const y = r * 25.6, gr = x.createLinearGradient(0, y, 0, y + 25.6);
      gr.addColorStop(0, "#1c1c1c"); gr.addColorStop(0.14, "#b8b8b8"); gr.addColorStop(0.92, "#f0f0f0"); gr.addColorStop(1, "#303030");
      x.fillStyle = gr; x.fillRect(0, y, w, 25.6);
    }
    for (let i = 0; i < 120; i++) { x.fillStyle = "rgba(0,0,0,0.1)"; x.fillRect(Math.random() * w, Math.random() * h, 28 + Math.random() * 48, 1.5); }
  });
  BTEX.concrete = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#eceef0"; x.fillRect(0, 0, w, h); noise(x, w, h, 0.09, 1100);
    x.fillStyle = "rgba(55,62,74,0.24)"; x.fillRect(0, 0, w, 3); x.fillRect(0, 0, 3, h); x.fillRect(0, h / 2, w, 2); x.fillRect(w / 2, 0, 2, h);
    x.fillStyle = "rgba(255,255,255,0.26)"; x.fillRect(0, 3, w, 2); x.fillRect(0, h / 2 + 2, w, 1.5);
  });
  BTEX.concreteBump = bumpCanvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#cccccc"; x.fillRect(0, 0, w, h); noise(x, w, h, 0.14, 1400);
    x.fillStyle = "#262626"; x.fillRect(0, 0, w, 3); x.fillRect(0, 0, 3, h); x.fillRect(0, h / 2, w, 2.5); x.fillRect(w / 2, 0, 2.5, h);
  });
  BTEX.metal = canvasTex(128, 64, (x, w, h) => {
    for (let i = 0; i < w; i += 8) { const g = x.createLinearGradient(i, 0, i + 8, 0); g.addColorStop(0, "#f2f5f9"); g.addColorStop(0.45, "#b9c4d2"); g.addColorStop(1, "#f7faff"); x.fillStyle = g; x.fillRect(i, 0, 8, h); }
    noise(x, w, h, 0.06, 200);
  });
  BTEX.metalBump = bumpCanvasTex(128, 64, (x, w, h) => {
    for (let i = 0; i < w; i += 8) { const g = x.createLinearGradient(i, 0, i + 8, 0); g.addColorStop(0, "#f4f4f4"); g.addColorStop(0.5, "#323232"); g.addColorStop(1, "#f4f4f4"); x.fillStyle = g; x.fillRect(i, 0, 8, h); }
  });
  BTEX.roof = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#b5b8c0"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) for (let c = -1; c < 10; c++) {
      const o = (r % 2) * 14, v = 206 + (Math.random() * 38 | 0);
      x.fillStyle = `rgb(${v},${v},${v + 2})`;
      x.beginPath(); x.roundRect ? x.roundRect(c * 28 + o + 1, r * 25.6 + 1, 26, 24, 4) : x.rect(c * 28 + o + 1, r * 25.6 + 1, 26, 24); x.fill();
      x.fillStyle = "rgba(0,0,0,0.24)"; x.fillRect(c * 28 + o + 1, r * 25.6 + 22, 26, 3);
    }
  });
  BTEX.roofBump = bumpCanvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#2a2a2a"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) for (let c = -1; c < 10; c++) {
      const o = (r % 2) * 14, gr = x.createLinearGradient(0, r * 25.6, 0, (r + 1) * 25.6);
      gr.addColorStop(0, "#888"); gr.addColorStop(0.84, "#efefef"); gr.addColorStop(1, "#222");
      x.fillStyle = gr;
      x.fillRect(c * 28 + o + 1.5, r * 25.6 + 1.5, 25, 23);
    }
  });
  BTEX.floor = canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = "#ece6dc"; x.fillRect(0, 0, w, h);
    for (let c = 0; c < 4; c++) { x.fillStyle = "rgba(70,55,40,0.32)"; x.fillRect(c * 32, 0, 2, h); }
    noise(x, w, h, 0.08, 300);
  });
  // Stylized Fortnite reflective 2x2 mullioned window pane texture with warm interior bottom glow & crisp recessed shadow
  BTEX.window = canvasTex(128, 128, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#16355a"); g.addColorStop(0.45, "#286aa4"); g.addColorStop(1, "#10223b");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    // Stylized diagonal sky reflection slashes
    x.fillStyle = "rgba(194, 238, 255, 0.38)";
    x.beginPath(); x.moveTo(14, 0); x.lineTo(54, 0); x.lineTo(0, 74); x.lineTo(0, 32); x.closePath(); x.fill();
    x.fillStyle = "rgba(232, 248, 255, 0.26)";
    x.beginPath(); x.moveTo(76, 0); x.lineTo(100, 0); x.lineTo(20, 128); x.lineTo(0, 128); x.closePath(); x.fill();
    // Warm sunlit interior glow across bottom half
    const wg = x.createLinearGradient(0, h * 0.56, 0, h);
    wg.addColorStop(0, "rgba(255,212,126,0)"); wg.addColorStop(1, "rgba(255,204,112,0.32)");
    x.fillStyle = wg; x.fillRect(0, h * 0.56, w, h * 0.44);
    // Deep recessed outer shadow border + crisp 2x2 muntins
    x.strokeStyle = "rgba(7, 15, 30, 0.68)"; x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10);
    x.fillStyle = "#eef3f8";
    x.fillRect(w / 2 - 4, 0, 8, h); x.fillRect(0, h / 2 - 4, w, 8);
    x.fillStyle = "rgba(15, 23, 42, 0.36)";
    x.fillRect(w / 2 + 4, 0, 2.5, h); x.fillRect(0, h / 2 + 4, w, 2.5);
  }, false);
  return BTEX;
}

function makeAwningMat() {
  const m = stdMat({ roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying vec2 vAwnUv;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vAwnUv = uv;");
    sh.fragmentShader = "varying vec2 vAwnUv;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      float awSt = step(0.5, fract(vAwnUv.x * 2.2));
      float awFold = 0.92 + 0.08 * cos(vAwnUv.x * 13.823);
      diffuseColor.rgb = mix(vec3(0.96, 0.94, 0.89), diffuseColor.rgb, awSt) * awFold;`);
  };
  m.customProgramCacheKey = () => "dn-awning-v1";
  return m;
}

function buildBuildings(W) {
  const T = buildingTextures();
  const q = R.q;
  const cat = { brick: new MeshBuilder(), wood: new MeshBuilder(), concrete: new MeshBuilder(), metal: new MeshBuilder(), roof: new MeshBuilder(), floor: new MeshBuilder() };
  const trim = new MeshBuilder(), glass = new MeshBuilder(), awning = new MeshBuilder();
  const tc = new THREE.Color(), tmpC = new THREE.Color();
  const UVS = 0.42;
  for (const bx of W.boxes) {
    if (bx.part === "collider") continue;
    let key = bx.part === "roof" ? "roof" : bx.part === "floor" ? "floor" : bx.part === "stair" ? "wood" : bx.surf;
    if (!cat[key]) key = "concrete";
    tc.set(bx.color || "#cbd5e1");
    const bld = W.buildings[bx.bldId - 1];
    const groundSlab = bx.part === "floor" && bld && bx.minY <= bld.y + 0.5;
    cat[key].box(bx.minX, bx.minY, bx.minZ, bx.maxX, bx.maxY, bx.maxZ, tc, UVS, bx.part === "floor" && !groundSlab, bx.part === "wall" ? 0.78 : 0.94, bx.part !== "wall");
  }
  const lighten = (hex, k) => tmpC.set(hex).lerp(new THREE.Color(0xffffff), k).clone();
  const darken = (hex, k) => tmpC.set(hex).multiplyScalar(k).clone();
  const WHITE = C(0xf5f2ea), IRON = C(0x232934);
  const rng = mulberry32(W.seed ^ 0x51ed);
  for (const b of W.buildings) {
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, floorH = b.h / b.floors, roofY = b.y + b.h;
    const hangar = !!b.hangar || /depot|boathouse|noms|red_barn|stable/.test(b.kind), doorAlongZ = Math.abs(Math.cos(b.yaw)) >= 0.5;
    // foundation hides terrain slope under the slab
    trim.box(x0 - 0.2, b.y - 3.2, z0 - 0.2, x1 + 0.2, b.y + 0.3, z1 + 0.2, C(0x7c8490), 0.3, false, 0.92, false);
    // plinth band + belt courses + corner pilasters
    const accent = C(b.accentColor), wallC = C(b.color), pil = wallC.clone().lerp(WHITE, 0.55), belt = wallC.clone().lerp(accent, 0.35).lerp(WHITE, 0.25);
    for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) trim.box(cx - 0.25, b.y, cz - 0.25, cx + 0.25, roofY + 0.1, cz + 0.25, pil, 0.3, false, 0.84);
    for (let fl = 1; fl < b.floors; fl++) { const y = b.y + fl * floorH; trim.box(x0 - 0.16, y - 0.12, z0 - 0.16, x1 + 0.16, y + 0.14, z0 + 0.05, belt, 0.3, false, 1, true); trim.box(x0 - 0.16, y - 0.12, z1 - 0.05, x1 + 0.16, y + 0.14, z1 + 0.16, belt, 0.3, false, 1, true); trim.box(x0 - 0.16, y - 0.12, z0, x0 + 0.05, y + 0.14, z1, belt, 0.3, false, 1, true); trim.box(x1 - 0.05, y - 0.12, z0, x1 + 0.16, y + 0.14, z1, belt, 0.3, false, 1, true); }
    // roof: parapet + props, or hip roof with overhanging fascia for single-storey homes
    const rc = C(b.roofColor);
    const topY = roofY + 0.32;
    if (b.floors === 1 && !hangar && b.kind !== "salty_gas" && b.kind !== "tomato_gas") {
      // Crisp overhanging fascia eaves + pitched hip roof + chimney
      const hx0 = x0 - 0.72, hx1 = x1 + 0.72, hz0 = z0 - 0.72, hz1 = z1 + 0.72, rh = Math.min(b.w, b.d) * 0.36, long = b.w >= b.d, a = long ? (b.w - b.d) * 0.5 : (b.d - b.w) * 0.5;
      trim.box(hx0, topY - 0.22, hz0, hx1, topY + 0.04, hz1, WHITE, 0.3, false, 0.9, false);
      const cx = b.x, cz = b.z, r1 = long ? [cx - a, topY + rh, cz] : [cx, topY + rh, cz - a], r2 = long ? [cx + a, topY + rh, cz] : [cx, topY + rh, cz + a];
      const A = [hx0, topY, hz0], B = [hx1, topY, hz0], Cc = [hx1, topY, hz1], D = [hx0, topY, hz1];
      cat.roof.tri(A, B, r2, rc, 1); cat.roof.tri(A, r2, r1, rc, 1);
      cat.roof.tri(B, Cc, r2, rc, 0.94); cat.roof.tri(Cc, D, r1, rc, 0.94); cat.roof.tri(Cc, r1, r2, rc, 0.94); cat.roof.tri(D, A, r1, rc, 0.88);
      if (long) { cat.roof.tri(B, r2, Cc, rc, 0.94); } else { cat.roof.tri(D, r1, Cc, rc, 0.94); }
      // Brick chimney poking through hip roof
      trim.box(b.x + b.w * 0.24 - 0.38, topY + rh * 0.35, b.z - b.d * 0.16 - 0.38, b.x + b.w * 0.24 + 0.38, topY + rh + 0.95, b.z - b.d * 0.16 + 0.38, C(0x9a4a38), 0.4, false, 0.88);
      trim.box(b.x + b.w * 0.24 - 0.46, topY + rh + 0.92, b.z - b.d * 0.16 - 0.46, b.x + b.w * 0.24 + 0.46, topY + rh + 1.12, b.z - b.d * 0.16 + 0.46, C(0x6b7280), 0.3, false, 1, true);
    } else {
      const pc = rc.clone().lerp(WHITE, 0.24);
      // Wide overhanging roof cornice ledge + parapet coping
      trim.box(x0 - 0.32, topY - 0.14, z0 - 0.32, x1 + 0.32, topY + 0.08, z1 + 0.32, pc.clone().multiplyScalar(0.88), 0.3, false, 1, true);
      trim.box(x0 - 0.24, topY, z0 - 0.24, x1 + 0.24, topY + 0.62, z0 + 0.08, pc, 0.3, false, 1, true); trim.box(x0 - 0.24, topY, z1 - 0.08, x1 + 0.24, topY + 0.62, z1 + 0.24, pc, 0.3, false, 1, true);
      trim.box(x0 - 0.24, topY, z0, x0 + 0.08, topY + 0.62, z1, pc, 0.3, false, 1, true); trim.box(x1 - 0.08, topY, z0, x1 + 0.24, topY + 0.62, z1, pc, 0.3, false, 1, true);
      const fx = b.x + b.w * 0.26;
      if (hangar) { for (let i = -2; i <= 2; i++) trim.box(x0, topY, b.z + i * b.d * 0.2 - 0.14, x1, topY + 0.32, b.z + i * b.d * 0.2 + 0.14, darken(b.roofColor, 0.78), 0.3, false, 1, true); }
      else {
        // Rooftop AC units + ducting
        trim.box(fx - 1.0, topY, b.z - b.d * 0.26 - 0.75, fx + 1.0, topY + 1.1, b.z - b.d * 0.26 + 0.75, C(0x9ca5b0), 0.3, false, 0.88);
        trim.box(fx - 0.42, topY + 1.1, b.z - b.d * 0.26 - 0.42, fx + 0.42, topY + 1.28, b.z - b.d * 0.26 + 0.42, C(0x4b5563), 0.3, false, 1, true);
        // Iconic wooden rooftop water tower on tall 3+ floor city towers!
        if (b.floors >= 3 && b.kind !== "clock_tower") {
          const wx = b.x - b.w * 0.25, wz = b.z + b.d * 0.22;
          for (const [lx, lz] of [[-0.65, -0.65], [0.65, -0.65], [-0.65, 0.65], [0.65, 0.65]]) trim.box(wx + lx - 0.1, topY, wz + lz - 0.1, wx + lx + 0.1, topY + 2.1, wz + lz + 0.1, C(0x5b3d22), 0.3, false, 0.9);
          trim.box(wx - 0.95, topY + 2.0, wz - 0.95, wx + 0.95, topY + 4.1, wz + 0.95, C(0x9a6436), 0.4, false, 0.86);
          trim.box(wx - 1.05, topY + 4.1, wz - 1.05, wx + 1.05, topY + 4.45, wz + 1.05, C(0x475569), 0.3, false, 1, true);
        }
        if (/house|home|salty|farm|apts|lake|pawn|shop/.test(b.kind)) trim.box(b.x + b.w * 0.3 - 0.35, topY, b.z + b.d * 0.22 - 0.35, b.x + b.w * 0.3 + 0.35, topY + 1.85, b.z + b.d * 0.22 + 0.35, C(0x9a4a38), 0.4, false, 0.9);
      }
      if (b.kind === "clock_tower") {
        // Pointed slate spire roof on Clock Tower + classic cream clock dials!
        const sh = Math.min(b.w, b.d) * 0.72, pTop = [b.x, topY + 0.6 + sh, b.z];
        const ca = [x0 - 0.4, topY + 0.6, z0 - 0.4], cb = [x1 + 0.4, topY + 0.6, z0 - 0.4], cc = [x1 + 0.4, topY + 0.6, z1 + 0.4], cd = [x0 - 0.4, topY + 0.6, z1 + 0.4];
        cat.roof.tri(ca, cb, pTop, C(0x334155), 1); cat.roof.tri(cb, cc, pTop, C(0x334155), 0.94); cat.roof.tri(cc, cd, pTop, C(0x334155), 0.9); cat.roof.tri(cd, ca, pTop, C(0x334155), 0.95);
        for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const px = b.x + nx * (b.w / 2 + 0.14), pz = b.z + nz * (b.d / 2 + 0.14), yy = roofY - 1.7;
          if (nx === 0) { trim.box(px - 1.35, yy - 1.35, pz - 0.12, px + 1.35, yy + 1.35, pz + 0.12, C(0xfef3c7), 0.3, false, 1, true); trim.box(px - 0.08, yy, pz + nz * 0.12, px + 0.08, yy + 0.95, pz + nz * 0.17, C(0x111827), 0.3, false, 1, true); trim.box(px, yy - 0.08, pz + nz * 0.12, px + 0.68, yy + 0.08, pz + nz * 0.17, C(0x111827), 0.3, false, 1, true); }
          else { trim.box(px - 0.12, yy - 1.35, pz - 1.35, px + 0.12, yy + 1.35, pz + 1.35, C(0xfef3c7), 0.3, false, 1, true); trim.box(px + nx * 0.12, yy, pz - 0.08, px + nx * 0.17, yy + 0.95, pz + 0.08, C(0x111827), 0.3, false, 1, true); trim.box(px + nx * 0.12, yy - 0.08, pz, px + nx * 0.17, yy + 0.08, pz + 0.68, C(0x111827), 0.3, false, 1, true); }
        }
        trim.box(b.x - 0.08, topY + sh, b.z - 0.08, b.x + 0.08, topY + sh + 3.2, b.z + 0.08, C(0xeab308), 0.3, false, 1, true);
      }
    }
    // door sides: sloped striped storefront canvas awning + crisp doorway framing
    const dw = hangar ? Math.min(b.w * 0.62, 6.2) : Math.min(2.4, Math.min(b.w, b.d) * 0.42), doorTop = hangar ? Math.min(floorH - 0.6, floorH - 0.45) : Math.min(2.7, floorH - 0.45);
    const sides = doorAlongZ ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
    for (const [nx, nz] of sides) {
      const px = b.x + nx * b.w / 2, pz = b.z + nz * b.d / 2;
      const ac = [accent.r, accent.g, accent.b], acLo = [accent.r * 0.82, accent.g * 0.82, accent.b * 0.82];
      const halfSpan = dw / 2 + 0.68, yHi = b.y + doorTop + 0.62, yLo = b.y + doorTop + 0.12, valBot = yLo - 0.26, depth = 1.52;
      const uSpan = halfSpan * 2;
      if (nz !== 0) {
        const zIn = pz, zOut = pz + nz * depth, ny = 0.94, nzSlope = nz * 0.34;
        // Sloped striped canopy top + front hanging valance
        awning.quad([[px - halfSpan, yHi, zIn], [px + halfSpan, yHi, zIn], [px + halfSpan, yLo, zOut], [px - halfSpan, yLo, zOut]], [0, ny, nzSlope], [[0, 0], [uSpan, 0], [uSpan, 1], [0, 1]], [ac, ac, ac, ac]);
        awning.quad([[px - halfSpan, valBot, zOut], [px + halfSpan, valBot, zOut], [px + halfSpan, yLo, zOut], [px - halfSpan, yLo, zOut]], [0, 0, nz], [[0, 0], [uSpan, 0], [uSpan, 0.25], [0, 0.25]], [acLo, acLo, ac, ac]);
        // Side triangular fabric end-caps
        trim.tri([px - halfSpan, yHi, zIn], [px - halfSpan, yLo, zIn], [px - halfSpan, yLo, zOut], accent, 0.8);
        trim.tri([px + halfSpan, yHi, zIn], [px + halfSpan, yLo, zOut], [px + halfSpan, yLo, zIn], accent, 0.8);
        trim.box(px - dw / 2 - 0.12, b.y, pz - 0.05, px - dw / 2 + 0.12, b.y + doorTop, pz + 0.05 * nz + (nz > 0 ? 0.22 : -0.22), WHITE, 0.3, false, 1, true);
        trim.box(px + dw / 2 - 0.12, b.y, pz - 0.05, px + dw / 2 + 0.12, b.y + doorTop, pz + 0.05 * nz + (nz > 0 ? 0.22 : -0.22), WHITE, 0.3, false, 1, true);
      } else {
        const xIn = px, xOut = px + nx * depth, ny = 0.94, nxSlope = nx * 0.34;
        awning.quad([[xIn, yHi, b.z - halfSpan], [xIn, yHi, b.z + halfSpan], [xOut, yLo, b.z + halfSpan], [xOut, yLo, b.z - halfSpan]], [nxSlope, ny, 0], [[0, 0], [uSpan, 0], [uSpan, 1], [0, 1]], [ac, ac, ac, ac]);
        awning.quad([[xOut, valBot, b.z - halfSpan], [xOut, valBot, b.z + halfSpan], [xOut, yLo, b.z + halfSpan], [xOut, yLo, b.z - halfSpan]], [nx, 0, 0], [[0, 0], [uSpan, 0], [uSpan, 0.25], [0, 0.25]], [acLo, acLo, ac, ac]);
        trim.tri([xIn, yHi, b.z - halfSpan], [xOut, yLo, b.z - halfSpan], [xIn, yLo, b.z - halfSpan], accent, 0.8);
        trim.tri([xIn, yHi, b.z + halfSpan], [xIn, yLo, b.z + halfSpan], [xOut, yLo, b.z + halfSpan], accent, 0.8);
        trim.box(px - 0.05, b.y, b.z - dw / 2 - 0.12, px + 0.05 * nx + (nx > 0 ? 0.22 : -0.22), b.y + doorTop, b.z - dw / 2 + 0.12, WHITE, 0.3, false, 1, true);
        trim.box(px - 0.05, b.y, b.z + dw / 2 - 0.12, px + 0.05 * nx + (nx > 0 ? 0.22 : -0.22), b.y + doorTop, b.z + dw / 2 + 0.12, WHITE, 0.3, false, 1, true);
      }
    }
    // Stylized windows with crisp frames, protruding sills, shutters (houses) & wrought-iron balconies (city towers)
    const isHouse = /house|home|salty|farm|lake/.test(b.kind);
    const isUrban = b.floors >= 2 && !hangar && !isHouse && b.kind !== "clock_tower";
    const winH = Math.min(1.55, floorH * 0.44), winW = 1.22;
    const wsides = [[0, 1, b.w, b.x, z1], [0, -1, b.w, b.x, z0], [1, 0, b.d, b.z, x1], [-1, 0, b.d, b.z, x0]];
    for (const [nx, nz, len, mid, plane] of wsides) {
      const hasDoor = doorAlongZ ? nz !== 0 : nx !== 0;
      const n = Math.max(1, Math.floor((len - 2.2) / 3.0)), step = (len - 2.4) / n;
      for (let fl = 0; fl < b.floors; fl++) for (let i = 0; i < n; i++) {
        const t = -len / 2 + 1.2 + (i + 0.5) * step;
        if (fl === 0 && hasDoor && Math.abs(t) < dw / 2 + 1.0) continue;
        if (hangar && fl === 0 && rng() < 0.55) continue;
        const cy = b.y + fl * floorH + floorH * 0.56, gcol = tmpC.set(0xdff4ff).lerp(new THREE.Color(0x98ccf0), rng() * 0.45).clone();
        const addBalcony = isUrban && fl >= 1 && (i % 2 === 0);
        if (nz !== 0) {
          const cx = mid + t, zz = plane;
          trim.box(cx - winW / 2 - 0.1, cy - winH / 2 - 0.1, zz + (nz > 0 ? -0.02 : -0.1), cx + winW / 2 + 0.1, cy + winH / 2 + 0.1, zz + (nz > 0 ? 0.1 : 0.02), WHITE, 0.3, false, 1, true);
          // Window sill
          trim.box(cx - winW / 2 - 0.16, cy - winH / 2 - 0.16, zz + (nz > 0 ? -0.02 : -0.2), cx + winW / 2 + 0.16, cy - winH / 2 - 0.05, zz + (nz > 0 ? 0.2 : 0.02), pil, 0.3, false, 1, true);
          if (isHouse) {
            trim.box(cx - winW / 2 - 0.42, cy - winH / 2 - 0.04, zz + (nz > 0 ? 0 : -0.1), cx - winW / 2 - 0.11, cy + winH / 2 + 0.04, zz + (nz > 0 ? 0.1 : 0), accent, 0.3, false, 0.9);
            trim.box(cx + winW / 2 + 0.11, cy - winH / 2 - 0.04, zz + (nz > 0 ? 0 : -0.1), cx + winW / 2 + 0.42, cy + winH / 2 + 0.04, zz + (nz > 0 ? 0.1 : 0), accent, 0.3, false, 0.9);
          } else if (addBalcony) {
            const by = cy - winH / 2 - 0.16, bw = winW * 0.68, z0b = zz + (nz > 0 ? 0.02 : -0.78), z1b = zz + (nz > 0 ? 0.78 : -0.02), zRail = zz + nz * 0.74;
            trim.box(cx - bw, by - 0.09, z0b, cx + bw, by, z1b, IRON, 0.3, false, 1, true);
            trim.box(cx - bw, by + 0.62, zRail - 0.035, cx + bw, by + 0.68, zRail + 0.035, IRON, 0.3, false, 1, true);
            for (const bx of [-bw + 0.04, -bw * 0.35, bw * 0.35, bw - 0.04]) trim.box(cx + bx - 0.025, by, zRail - 0.025, cx + bx + 0.025, by + 0.65, zRail + 0.025, IRON, 0.3, false, 1, true);
          }
          const zq = zz + nz * 0.11; glass.quad([[cx - winW / 2, cy - winH / 2, zq], [cx + winW / 2, cy - winH / 2, zq], [cx + winW / 2, cy + winH / 2, zq], [cx - winW / 2, cy + winH / 2, zq]], [0, 0, nz], [[0, 0], [1, 0], [1, 1], [0, 1]], [[gcol.r, gcol.g, gcol.b], [gcol.r, gcol.g, gcol.b], [gcol.r, gcol.g, gcol.b], [gcol.r, gcol.g, gcol.b]]);
        } else {
          const cz = mid + t, xx = plane;
          trim.box(xx + (nx > 0 ? -0.02 : -0.1), cy - winH / 2 - 0.1, cz - winW / 2 - 0.1, xx + (nx > 0 ? 0.1 : 0.02), cy + winH / 2 + 0.1, cz + winW / 2 + 0.1, WHITE, 0.3, false, 1, true);
          trim.box(xx + (nx > 0 ? -0.02 : -0.2), cy - winH / 2 - 0.16, cz - winW / 2 - 0.16, xx + (nx > 0 ? 0.2 : 0.02), cy - winH / 2 - 0.05, cz + winW / 2 + 0.16, pil, 0.3, false, 1, true);
          if (isHouse) {
            trim.box(xx + (nx > 0 ? 0 : -0.1), cy - winH / 2 - 0.04, cz - winW / 2 - 0.42, xx + (nx > 0 ? 0.1 : 0), cy + winH / 2 + 0.04, cz - winW / 2 - 0.11, accent, 0.3, false, 0.9);
            trim.box(xx + (nx > 0 ? 0 : -0.1), cy - winH / 2 - 0.04, cz + winW / 2 + 0.11, xx + (nx > 0 ? 0.1 : 0), cy + winH / 2 + 0.04, cz + winW / 2 + 0.42, accent, 0.3, false, 0.9);
          } else if (addBalcony) {
            const by = cy - winH / 2 - 0.16, bw = winW * 0.68, x0b = xx + (nx > 0 ? 0.02 : -0.78), x1b = xx + (nx > 0 ? 0.78 : -0.02), xRail = xx + nx * 0.74;
            trim.box(x0b, by - 0.09, cz - bw, x1b, by, cz + bw, IRON, 0.3, false, 1, true);
            trim.box(xRail - 0.035, by + 0.62, cz - bw, xRail + 0.035, by + 0.68, cz + bw, IRON, 0.3, false, 1, true);
            for (const bz of [-bw + 0.04, -bw * 0.35, bw * 0.35, bw - 0.04]) trim.box(xRail - 0.025, by, cz + bz - 0.025, xRail + 0.025, by + 0.65, cz + bz + 0.025, IRON, 0.3, false, 1, true);
          }
          const xq = xx + nx * 0.11; glass.quad([[xq, cy - winH / 2, cz - winW / 2], [xq, cy - winH / 2, cz + winW / 2], [xq, cy + winH / 2, cz + winW / 2], [xq, cy + winH / 2, cz - winW / 2]], [nx, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [[gcol.r, gcol.g, gcol.b], [gcol.r, gcol.g, gcol.b], [gcol.r, gcol.g, gcol.b], [gcol.r, gcol.g, gcol.b]]);
        }
      }
    }
  }
  const mats = {
    brick: stdMat({ map: T.brick, bumpMap: T.brickBump, bumpScale: 0.055, roughness: 0.88 }),
    wood: stdMat({ map: T.wood, bumpMap: T.woodBump, bumpScale: 0.045, roughness: 0.84 }),
    concrete: stdMat({ map: T.concrete, bumpMap: T.concreteBump, bumpScale: 0.035, roughness: 0.92 }),
    metal: stdMat({ map: T.metal, bumpMap: T.metalBump, bumpScale: 0.04, roughness: 0.42, metalness: 0.34 }),
    roof: stdMat({ map: T.roof, bumpMap: T.roofBump, bumpScale: 0.05, roughness: 0.78 }),
    floor: stdMat({ map: T.floor, roughness: 0.88 })
  };
  R.buildingMeshes = [];
  for (const k of Object.keys(cat)) {
    if (cat[k].empty) continue;
    const m = new THREE.Mesh(cat[k].geo(), mats[k]); m.castShadow = q.shadow > 0; m.receiveShadow = true; m.matrixAutoUpdate = false; worldGroup.add(m); R.buildingMeshes.push(m);
  }
  const tm = new THREE.Mesh(trim.geo(), stdMat({ roughness: 0.78 })); tm.castShadow = q.shadow > 0; tm.receiveShadow = true; worldGroup.add(tm); R.buildingMeshes.push(tm);
  if (!awning.empty) {
    const am = new THREE.Mesh(awning.geo(), makeAwningMat()); am.castShadow = q.shadow > 0; am.receiveShadow = true; am.matrixAutoUpdate = false; worldGroup.add(am); R.buildingMeshes.push(am);
  }
  const gm = new THREE.Mesh(glass.geo(), stdMat({ map: T.window, roughness: 0.12, metalness: 0.38, emissive: 0x16385a, emissiveIntensity: 0.44 })); worldGroup.add(gm); R.buildingMeshes.push(gm);
}

// ---- stylized painterly foliage textures, materials & tree builders --------------------------------
const WIND_U = { value: 0 };
const FOLIAGE = {};
function foliageAssets() {
  if (FOLIAGE.barkMat) return FOLIAGE;
  // 1) Stylized furrowed bark diffuse + bump
  FOLIAGE.bark = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#6c4525"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const bx = (i / 26) * w + ((i * 17) % 7) - 3;
      const bw = 5 + (i % 4) * 2.5;
      x.fillStyle = i % 2 ? "#7f5430" : "#5a381d";
      x.fillRect(bx, 0, bw, h);
      x.strokeStyle = "rgba(32, 16, 6, 0.58)"; x.lineWidth = 2.4;
      x.beginPath(); x.moveTo(bx, 0);
      for (let y = 32; y <= h; y += 32) x.lineTo(bx + Math.sin(y * 0.045 + i * 1.9) * 3.5, y);
      x.stroke();
      x.strokeStyle = "rgba(182, 134, 84, 0.25)"; x.lineWidth = 1.4;
      x.beginPath(); x.moveTo(bx + 2.5, 0);
      for (let y = 32; y <= h; y += 32) x.lineTo(bx + 2.5 + Math.sin(y * 0.045 + i * 1.9) * 3.5, y);
      x.stroke();
    }
    for (let k = 0; k < 5; k++) {
      const kx = (k * 53 + 22) % w, ky = (k * 71 + 30) % h;
      x.fillStyle = "rgba(38, 19, 8, 0.45)";
      x.beginPath(); x.ellipse(kx, ky, 7, 13, 0.08, 0, Math.PI * 2); x.fill();
    }
  });
  FOLIAGE.barkBump = bumpCanvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#b0b0b0"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const bx = (i / 26) * w + ((i * 17) % 7) - 3;
      x.fillStyle = i % 2 ? "#e2e2e2" : "#969696"; x.fillRect(bx + 2, 0, 5, h);
      x.strokeStyle = "#181818"; x.lineWidth = 3;
      x.beginPath(); x.moveTo(bx, 0);
      for (let y = 32; y <= h; y += 32) x.lineTo(bx + Math.sin(y * 0.045 + i * 1.9) * 3.5, y);
      x.stroke();
    }
  });
  // 2) Painterly multi-leaf cluster alpha card (neutral white/gray values so vertex color tints Oaks, Maples & Bushes cleanly!)
  FOLIAGE.leaf = canvasTex(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const drawLeaf = (cx, cy, ang, len, wid, shade, hi) => {
      x.save(); x.translate(cx, cy); x.rotate(ang);
      const gr = x.createLinearGradient(0, len * 0.45, 0, -len * 0.55);
      gr.addColorStop(0, `rgb(${shade - 28},${shade - 24},${shade - 30})`);
      gr.addColorStop(0.55, `rgb(${shade},${shade + 3},${shade - 2})`);
      gr.addColorStop(1, `rgb(${hi},${hi},${hi - 4})`);
      x.fillStyle = gr;
      x.beginPath();
      x.moveTo(0, -len * 0.56);
      x.bezierCurveTo(wid * 0.72, -len * 0.24, wid * 0.68, len * 0.3, 0, len * 0.48);
      x.bezierCurveTo(-wid * 0.68, len * 0.3, -wid * 0.72, -len * 0.24, 0, -len * 0.56);
      x.closePath(); x.fill();
      x.strokeStyle = "rgba(42, 48, 38, 0.30)"; x.lineWidth = 2.0; x.stroke();
      // Subtle bright leaf midrib vein
      x.strokeStyle = "rgba(255, 255, 255, 0.32)"; x.lineWidth = 1.6;
      x.beginPath(); x.moveTo(0, len * 0.36); x.lineTo(0, -len * 0.4); x.stroke();
      x.restore();
    };
    // Back shaded rosette (ensures solid dense center [0.34..0.66] with scalloped outer leaf silhouette)
    const back = [
      [128, 128, 0.1, 88, 62], [86, 140, -1.1, 84, 58], [170, 142, 1.15, 84, 58],
      [94, 92, -0.58, 86, 60], [164, 94, 0.62, 86, 60], [128, 174, 3.05, 80, 56],
      [66, 118, -1.52, 74, 50], [190, 118, 1.54, 74, 50], [128, 72, 0.04, 80, 54]
    ];
    for (const [cx, cy, a, l, wd] of back) drawLeaf(cx, cy, a, l, wd, 168, 206);
    // Mid bright overlapping leaves
    const mid = [
      [100, 148, -0.95, 76, 52], [156, 146, 0.92, 76, 52], [82, 108, -0.78, 74, 50],
      [174, 106, 0.82, 74, 50], [128, 152, 2.8, 72, 50], [116, 118, -0.26, 78, 54],
      [144, 116, 0.32, 78, 54], [128, 82, 0.0, 74, 50]
    ];
    for (const [cx, cy, a, l, wd] of mid) drawLeaf(cx, cy, a, l, wd, 214, 246);
    // Sunlit crown-top highlight leaves
    const top = [
      [112, 98, -0.35, 62, 42], [148, 96, 0.38, 62, 42], [128, 124, 0.06, 64, 44], [130, 74, -0.05, 56, 38]
    ];
    for (const [cx, cy, a, l, wd] of top) drawLeaf(cx, cy, a, l, wd, 236, 255);
  }, false);
  FOLIAGE.leaf.wrapS = FOLIAGE.leaf.wrapT = THREE.ClampToEdgeWrapping;
  // 3) Painterly evergreen spruce/pine bough frond (base at bottom y=246 / v=0, pointed tip at top y=10 / v=1)
  FOLIAGE.pine = canvasTex(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const drawNeedleSpray = (bx, by, tx, ty, spread, shade, hi) => {
      const dx = tx - bx, dy = ty - by, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const gr = x.createLinearGradient(bx, by, tx, ty);
      gr.addColorStop(0, `rgb(${shade - 26},${shade - 20},${shade - 26})`);
      gr.addColorStop(0.55, `rgb(${shade},${shade + 6},${shade - 2})`);
      gr.addColorStop(1, `rgb(${hi},${hi},${hi - 6})`);
      x.fillStyle = gr;
      x.beginPath();
      x.moveTo(bx - nx * spread * 0.32, by - ny * spread * 0.32);
      x.lineTo(bx + dx * 0.35 - nx * spread * 0.72, by + dy * 0.35 - ny * spread * 0.72);
      x.lineTo(bx + dx * 0.52 - nx * spread * 0.38, by + dy * 0.52 - ny * spread * 0.38);
      x.lineTo(bx + dx * 0.72 - nx * spread * 0.54, by + dy * 0.72 - ny * spread * 0.54);
      x.lineTo(tx, ty);
      x.lineTo(bx + dx * 0.72 + nx * spread * 0.54, by + dy * 0.72 + ny * spread * 0.54);
      x.lineTo(bx + dx * 0.52 + nx * spread * 0.38, by + dy * 0.52 + ny * spread * 0.38);
      x.lineTo(bx + dx * 0.35 + nx * spread * 0.72, by + dy * 0.35 + ny * spread * 0.72);
      x.lineTo(bx + nx * spread * 0.32, by + ny * spread * 0.32);
      x.closePath(); x.fill();
      x.strokeStyle = "rgba(28, 42, 30, 0.28)"; x.lineWidth = 1.6; x.stroke();
    };
    // Central woody branch stem
    x.strokeStyle = "#6c5742"; x.lineWidth = 9; x.lineCap = "round";
    x.beginPath(); x.moveTo(128, 246); x.lineTo(128, 46); x.stroke();
    // Back dense evergreen needle sprays along both sides of bough
    const rows = [
      [232, 104, 152, 40, 168, 208],
      [196, 98, 114, 38, 182, 224],
      [158, 86, 78, 35, 198, 238],
      [120, 68, 46, 31, 214, 248],
      [84, 48, 24, 26, 228, 255]
    ];
    for (const [ry, wx, ty, sp, sh, hi] of rows) {
      drawNeedleSpray(128, ry, 128 - wx, ty, sp, sh, hi);
      drawNeedleSpray(128, ry, 128 + wx, ty, sp, sh, hi);
    }
    // Overlapping center-ridge sunlit needle fans + sharp spire leader
    drawNeedleSpray(128, 238, 128, 128, 56, 184, 226);
    drawNeedleSpray(128, 184, 128, 68, 48, 206, 242);
    drawNeedleSpray(128, 120, 128, 10, 38, 230, 255);
  }, false);
  FOLIAGE.pine.wrapS = FOLIAGE.pine.wrapT = THREE.ClampToEdgeWrapping;

  FOLIAGE.barkMat = stdMat({ map: FOLIAGE.bark, bumpMap: FOLIAGE.barkBump, bumpScale: 0.055, roughness: 0.92, metalness: 0 });
  const makeFoliageMat = (map, key, swayAmt = 0.065) => {
    const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.40, side: THREE.DoubleSide, vertexColors: true, roughness: 0.84, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWindT = WIND_U;
      sh.vertexShader = "uniform float uWindT;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float _fph = instanceMatrix[3].x * 0.25 + instanceMatrix[3].z * 0.21;
        #else
          float _fph = modelMatrix[3].x * 0.25 + modelMatrix[3].z * 0.21;
        #endif
        float _fh = max(0.0, transformed.y - 1.4);
        float _fsw = sin(uWindT * 1.55 + _fph + transformed.y * 0.35) * _fh * ${swayAmt.toFixed(3)};
        transformed.x += _fsw; transformed.z += _fsw * 0.55;`);
      // Keep spherical outward normals consistent on both sides so leaf cards never go black on backfaces
      sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize( vNormal );\nvec3 geometryNormal = normal;");
    };
    m.customProgramCacheKey = () => key;
    return m;
  };
  FOLIAGE.leafMat = makeFoliageMat(FOLIAGE.leaf, "dn-foliage-leaf-v1", 0.032);
  FOLIAGE.pineMat = makeFoliageMat(FOLIAGE.pine, "dn-foliage-pine-v1", 0.024);
  return FOLIAGE;
}

// Helper: remap sphere UVs into solid center [0.36..0.64] of leaf cluster texture so inner core shares leafMat with 0 holes!
function innerCoreGeo(r, segs, cx, cy, cz, seed, sy = 0.86) {
  const g = lumpy(new THREE.IcosahedronGeometry(r, segs), 0.12, sy, seed);
  g.translate(cx, cy, cz);
  const uv = g.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.36 + uv.getX(i) * 0.28, 0.36 + uv.getY(i) * 0.28);
  return g;
}

// Helper: lean 2-triangle stylized leaf-cluster card with smooth outward spherical canopy normals
function makeLeafCardGeo(px, py, pz, size, normCenter, roll) {
  const nx0 = px - normCenter[0], ny0 = py - normCenter[1], nz0 = pz - normCenter[2];
  const nl = Math.hypot(nx0, ny0, nz0) || 1;
  const dir = new THREE.Vector3(nx0 / nl, ny0 / nl, nz0 / nl);
  const upRef = Math.abs(dir.y) > 0.88 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(upRef, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const rx = right.x * cr + up.x * sr, ry = right.y * cr + up.y * sr, rz = right.z * cr + up.z * sr;
  const ux = -right.x * sr + up.x * cr, uy = -right.y * sr + up.y * cr, uz = -right.z * sr + up.z * cr;
  const hs = size * 0.5;
  const pts = [
    [px - rx * hs - ux * hs, py - ry * hs - uy * hs, pz - rz * hs - uz * hs, 0, 0],
    [px + rx * hs - ux * hs, py + ry * hs - uy * hs, pz + rz * hs - uz * hs, 1, 0],
    [px + rx * hs + ux * hs, py + ry * hs + uy * hs, pz + rz * hs + uz * hs, 1, 1],
    [px - rx * hs + ux * hs, py - ry * hs + uy * hs, pz - rz * hs + uz * hs, 0, 1]
  ];
  const pos = [], nor = [], uvs = [];
  for (const [x, y, z, u, v] of pts) {
    pos.push(x, y, z);
    let snx = x - normCenter[0], sny = (y - normCenter[1]) + 0.65, snz = z - normCenter[2];
    const snl = Math.hypot(snx, sny, snz) || 1;
    nor.push(snx / snl, sny / snl, snz / snl);
    uvs.push(u, v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// Helper: lean 4-triangle V-folded drooping evergreen pine bough frond with smooth outward-upward normals
function makePineBoughGeo(az, yBase, rStart, len, width, droop, lift) {
  const ca = Math.cos(az), sa = Math.sin(az);
  const px = -sa, pz = ca;
  const pos = [], nor = [], uvs = [];
  const vs = [0, 1.0];
  const us = [0, 0.5, 1.0];
  const wScale = [0.85, 0.72];
  for (let j = 0; j < 2; j++) {
    const v = vs[j];
    const r = rStart + len * v;
    const ySpine = yBase + (j === 0 ? lift : -droop);
    const hw = width * 0.5 * wScale[j];
    for (let i = 0; i < 3; i++) {
      const s = i - 1;
      const vDrop = Math.abs(s) * width * (j === 0 ? 0.14 : 0.20);
      pos.push(ca * r + px * s * hw, ySpine - vDrop, sa * r + pz * s * hw);
      let nx = ca * 0.52 + px * s * 0.28, ny = 0.80, nz = sa * 0.52 + pz * s * 0.28;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / nl, ny / nl, nz / nl);
      uvs.push(us[i], v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]);
  return g;
}

// Helper: gnarled trunk with 4 flared root buttresses gripping the earth
function addFlaredTrunk(acc, topR, botR, h, tintCol = 0xe8d5c2) {
  acc.add(new THREE.CylinderGeometry(topR, botR, h, 7).translate(0, h * 0.5, 0), tintCol, null, [0.76, 1.04]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    const rt = new THREE.CylinderGeometry(botR * 0.28, botR * 0.56, 1.25, 5);
    rt.rotateZ(-0.56);
    rt.rotateY(a);
    rt.translate(Math.cos(a) * botR * 0.65, 0.38, Math.sin(a) * botR * 0.65);
    acc.add(rt, tintCol, null, [0.68, 0.96]);
  }
}

// Reusable Pine geometry pair (trunk + tightly overlapping layered 3D bough canopy) used by both island forests and Lobby stage!
let _CACHED_TREES = null;
function treeGeos() {
  if (_CACHED_TREES) return _CACHED_TREES;
  const hi = R.quality === "high";

  // 1) PINE: furrowed bark trunk + flared roots + 7 tightly shingled drooping whorls of lush spruce boughs + crown spire!
  const pineTr = new Acc(), pineCan = new Acc();
  addFlaredTrunk(pineTr, 0.08, 0.42, 6.4, 0xdfccb8);
  const pineTiers = [
    // [yBase, rStart, len, width, droop, lift, count, col]
    [2.15, 0.14, 2.85, 2.45, 1.12, 0.12, hi ? 7 : 5, 0x1e6635],
    [3.05, 0.12, 2.55, 2.25, 1.04, 0.12, hi ? 7 : 5, 0x23723b],
    [3.95, 0.10, 2.25, 2.02, 0.95, 0.11, hi ? 6 : 5, 0x2a8042],
    [4.85, 0.08, 1.92, 1.78, 0.84, 0.10, hi ? 6 : 4, 0x318f49],
    [5.70, 0.06, 1.56, 1.50, 0.70, 0.09, 5, 0x3a9f52],
    [6.50, 0.04, 1.18, 1.18, 0.52, 0.08, 5, 0x45b05b],
    [7.20, 0.02, 0.82, 0.86, 0.32, 0.06, 4, 0x52c064]
  ];
  for (let ti = 0; ti < pineTiers.length; ti++) {
    const [yb, rs, len, wid, drp, lift, cnt, col] = pineTiers[ti];
    for (let k = 0; k < cnt; k++) {
      const az = (k / cnt) * Math.PI * 2 + ti * 0.62 + ((k % 2) * 0.14);
      const jitter = 0.93 + hash2(ti * 17 + k, ti * 7 + 3) * 0.15;
      const g = makePineBoughGeo(az, yb + ((k % 2) - 0.5) * 0.12, rs, len * jitter, wid * jitter, drp * jitter, lift);
      pineCan.add(g, col, null, [0.78, 1.14]);
    }
  }
  // Pointed upright spire fronds finishing the peak cleanly (no bare trunk sticking out!)
  for (let k = 0; k < 4; k++) {
    const az = (k / 4) * Math.PI * 2 + 0.35;
    const g = makePineBoughGeo(az, 7.35, 0.01, 1.45, 0.72, -1.22, 0.02);
    pineCan.add(g, 0x58c668, null, [0.88, 1.18]);
  }
  // Narrow hidden dark-spruce inner stem core (radius 0.42 so boughs completely envelop it!)
  const coreP = new THREE.ConeGeometry(0.42, 4.8, 6, 1).translate(0, 4.7, 0);
  const cpUv = coreP.attributes.uv;
  for (let i = 0; i < cpUv.count; i++) cpUv.setXY(i, 0.45 + cpUv.getX(i) * 0.10, 0.26 + cpUv.getY(i) * 0.42);
  pineCan.add(coreP, 0x164a26, null, [0.72, 1.0]);

  // 2) BROADLEAF BUILDER (Oak emerald & Maple autumn): flared bark trunk + gnarled limbs + lean core + 28 lush leaf cards!
  const buildBroadleaf = (lobes, trunkTint, seed) => {
    const tr = new Acc(), can = new Acc();
    addFlaredTrunk(tr, 0.28, 0.52, 3.65, trunkTint);
    const limbs = [
      [0.62, 3.5, 0.14, 2.1, 0.13, 0.23, -0.68, 0.15],
      [-0.58, 3.35, -0.16, 1.9, 0.12, 0.21, 0.62, -0.2],
      [0.12, 3.45, 0.58, 1.8, 0.11, 0.19, 0.22, 0.64]
    ];
    for (const [lx, ly, lz, ll, rTop, rBot, rz, rx] of limbs) {
      const b = new THREE.CylinderGeometry(rTop, rBot, ll, 5).rotateZ(rz).rotateX(rx).translate(lx, ly, lz);
      tr.add(b, trunkTint, null, [0.82, 1.02]);
    }
    const crownCenter = [0, 5.1, 0];
    const cardPerLobe = hi ? 5 : 3;
    for (let li = 0; li < lobes.length; li++) {
      const [lx, ly, lz, lr, col] = lobes[li];
      const coreCol = C(col).multiplyScalar(0.66);
      can.add(innerCoreGeo(lr * 0.64, 0, lx, ly, lz, seed + li * 7, 0.84), coreCol, null, [0.72, 1.04]);
      for (let ci = 0; ci < cardPerLobe; ci++) {
        const fi = li * 19 + ci + seed;
        const phi = Math.acos(1 - 2 * ((ci + 0.42) / cardPerLobe));
        const theta = ci * 2.39996 + li * 1.37;
        const rad = lr * (0.76 + hash2(fi, 3) * 0.22);
        const cx = lx + Math.sin(phi) * Math.cos(theta) * rad;
        const cy = ly + Math.cos(phi) * rad * 0.84;
        const cz = lz + Math.sin(phi) * Math.sin(theta) * rad;
        const cardSz = lr * (1.02 + hash2(fi, 9) * 0.30);
        const card = makeLeafCardGeo(cx, cy, cz, cardSz, crownCenter, hash2(fi, 11) * Math.PI * 2);
        const hK = clamp((cy - 3.0) / 5.4, 0, 1);
        const cTint = C(col).multiplyScalar(lerp(0.74, 1.18, hK));
        can.add(card, cTint);
      }
    }
    return { trunk: tr.geo(), canopy: can.geo() };
  };

  const oak = buildBroadleaf([
    [0, 5.35, 0, 2.75, 0x459e30], [1.75, 4.55, 0.78, 2.05, 0x56b239], [-1.72, 4.45, -0.72, 2.05, 0x398c2c],
    [0.18, 7.05, 0.12, 1.98, 0x6ac240], [-0.72, 4.78, 1.72, 1.82, 0x4ca736], [0.88, 4.82, -1.62, 1.78, 0x3f952f]
  ], 0xebd7c2, 11);

  const maple = buildBroadleaf([
    [0, 5.3, 0, 2.75, 0xdc6d20], [1.72, 4.45, 0.72, 2.05, 0xc93b1f], [-1.70, 4.35, -0.64, 2.05, 0xee9d2c],
    [0.20, 6.95, 0.10, 1.95, 0xf6b438], [-0.66, 4.68, 1.68, 1.78, 0xbe471b], [0.84, 4.75, -1.58, 1.74, 0xe37d24]
  ], 0xdecbb8, 41);

  const stump = new Acc();
  addFlaredTrunk(stump, 0.36, 0.50, 0.56, 0xdcc5ae);
  stump.add(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 7).translate(0, 0.57, 0), 0xead2a4);

  _CACHED_TREES = { pine: { trunk: pineTr.geo(), canopy: pineCan.geo() }, oak, maple, stump: stump.geo() };
  return _CACHED_TREES;
}

// Exported helper so main.js Lobby stage renders the exact same lush painterly multi-tiered pine trees!
export function makeLobbyPineMesh() {
  const F = foliageAssets();
  const geos = treeGeos().pine;
  const g = new THREE.Group();
  const tr = new THREE.Mesh(geos.trunk, F.barkMat);
  const can = new THREE.Mesh(geos.canopy, F.pineMat);
  tr.castShadow = tr.receiveShadow = true;
  can.castShadow = can.receiveShadow = true;
  g.add(tr, can);
  return g;
}

// ---- props (trees, rocks, cars, crates, fences) as instanced meshes --------------------------------
const PROP = {}; // kind -> { mesh, extra?, list[] }
function hayGeo() {
  const a = new Acc();
  a.add(new THREE.CylinderGeometry(0.78, 0.78, 1.7, 12).rotateZ(Math.PI / 2).translate(0, 0.78, 0), 0xe2bb4a, null, [0.85, 1.08]);
  for (const x of [-0.45, 0.45]) a.add(new THREE.CylinderGeometry(0.8, 0.8, 0.07, 12).rotateZ(Math.PI / 2).translate(x, 0.78, 0), 0xb4852e);
  a.add(new THREE.CylinderGeometry(0.5, 0.5, 1.72, 10).rotateZ(Math.PI / 2).translate(0, 0.78, 0), 0xcfa43a);
  return a.geo();
}
function barrelGeo() {
  const a = new Acc();
  a.add(new THREE.CylinderGeometry(0.46, 0.5, 1.05, 10).translate(0, 0.53, 0), 0xffffff, null, [0.75, 1], true);
  for (const y of [0.18, 0.88]) a.add(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 10).translate(0, y, 0), 0x3b4450);
  a.add(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 10).translate(0, 1.06, 0), 0x2a3038);
  return a.geo();
}
function benchGeo() {
  const a = new Acc();
  a.add(new THREE.BoxGeometry(1.8, 0.1, 0.5).translate(0, 0.5, 0), 0xa9743a); a.add(new THREE.BoxGeometry(1.8, 0.45, 0.08).translate(0, 0.85, -0.22), 0x9a6732);
  for (const x of [-0.8, 0.8]) { a.add(new THREE.BoxGeometry(0.1, 0.5, 0.5).translate(x, 0.25, 0), 0x3b4450); a.add(new THREE.BoxGeometry(0.1, 0.5, 0.08).translate(x, 0.8, -0.22), 0x3b4450); }
  return a.geo();
}
function lampGeo() {
  const a = new Acc();
  a.add(new THREE.CylinderGeometry(0.07, 0.12, 4.4, 6).translate(0, 2.2, 0), 0x3a4350); a.add(new THREE.BoxGeometry(0.1, 0.1, 0.9).translate(0, 4.4, 0.35), 0x3a4350);
  a.add(new THREE.BoxGeometry(0.34, 0.14, 0.5).translate(0, 4.32, 0.75), 0xfff3b0); a.add(new THREE.CylinderGeometry(0.17, 0.2, 0.3, 6).translate(0, 0.15, 0), 0x2a3038);
  return a.geo();
}
function rockGeo() {
  const a = new Acc();
  a.add(lumpy(new THREE.IcosahedronGeometry(1.42, 1).translate(0, 0.58, 0), 0.22, 0.82, 3), 0x918c84, null, [0.6, 1.08]);
  a.add(lumpy(new THREE.IcosahedronGeometry(0.86, 0).translate(0.95, 0.22, 0.52), 0.22, 0.8, 7), 0x827d75, null, [0.62, 1.02]);
  a.add(lumpy(new THREE.IcosahedronGeometry(0.6, 0).translate(-0.92, 0.12, -0.62), 0.2, 0.8, 11), 0x9e9a92, null, [0.68, 1.04]);
  return a.geo();
}
function carGeo() {
  const a = new Acc();
  a.add(new THREE.BoxGeometry(1.8, 0.62, 3.9).translate(0, 0.72, 0), 0xffffff, null, [0.8, 1], true);
  a.add(new THREE.BoxGeometry(1.64, 0.55, 2.0).translate(0, 1.26, -0.15), 0xffffff, null, [0.85, 1], true);
  a.add(new THREE.BoxGeometry(1.5, 0.4, 1.72).translate(0, 1.3, -0.15), 0x3a5a78); // glass band
  for (const [x, z] of [[-0.88, -1.25], [0.88, -1.25], [-0.88, 1.25], [0.88, 1.25]]) a.add(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 10).rotateZ(Math.PI / 2).translate(x, 0.38, z), 0x23262b);
  a.add(new THREE.BoxGeometry(0.4, 0.14, 0.06).translate(-0.55, 0.78, -1.96), 0xfff3b0); a.add(new THREE.BoxGeometry(0.4, 0.14, 0.06).translate(0.55, 0.78, -1.96), 0xfff3b0);
  a.add(new THREE.BoxGeometry(0.4, 0.14, 0.06).translate(-0.55, 0.78, 1.96), 0xc0392b); a.add(new THREE.BoxGeometry(0.4, 0.14, 0.06).translate(0.55, 0.78, 1.96), 0xc0392b);
  a.add(new THREE.BoxGeometry(1.85, 0.12, 0.2).translate(0, 0.38, -1.95), 0x9ca3af);
  return a.geo();
}
function crateGeo() {
  const a = new Acc();
  a.add(new THREE.BoxGeometry(1.7, 1.4, 1.7).translate(0, 0.7, 0), 0x6b8a5a, null, [0.8, 1]);
  for (const y of [0.1, 1.3]) a.add(new THREE.BoxGeometry(1.78, 0.2, 1.78).translate(0, y, 0), 0xe0b13a);
  for (const [x, z] of [[-0.82, -0.82], [0.82, -0.82], [-0.82, 0.82], [0.82, 0.82]]) a.add(new THREE.BoxGeometry(0.16, 1.4, 0.16).translate(x, 0.7, z), 0x4b6340);
  a.add(new THREE.BoxGeometry(0.6, 0.3, 0.04).translate(0, 0.78, 0.86), 0xf5f1e3);
  return a.geo();
}
function fenceGeo() {
  const a = new Acc();
  for (let i = -2; i <= 2; i++) a.add(new THREE.BoxGeometry(0.22, 1.5, 0.12).translate(i * 0.55, 0.75, 0), 0xf0ebe0, null, [0.8, 1]);
  a.add(new THREE.BoxGeometry(2.5, 0.14, 0.1).translate(0, 1.15, 0.1), 0xd6cfbf); a.add(new THREE.BoxGeometry(2.5, 0.14, 0.1).translate(0, 0.45, 0.1), 0xd6cfbf);
  for (const x of [-1.2, 1.2]) a.add(new THREE.BoxGeometry(0.2, 1.7, 0.2).translate(x, 0.85, 0), 0xc9c1ae);
  return a.geo();
}
function buildProps(W) {
  const hiS = R.q.shadow > 0;
  const F = foliageAssets();
  const geos = treeGeos();
  // [geo, mat, optionalExtraGeo, optionalExtraMat]
  const defs = {
    pine: [geos.pine.trunk, F.barkMat, geos.pine.canopy, F.pineMat],
    oak: [geos.oak.trunk, F.barkMat, geos.oak.canopy, F.leafMat],
    maple: [geos.maple.trunk, F.barkMat, geos.maple.canopy, F.leafMat],
    haybale: [hayGeo(), stdMat({ roughness: 0.95 })],
    barrel: [barrelGeo(), tintMat({ roughness: 0.5, metalness: 0.3 })],
    bench: [benchGeo(), stdMat({ roughness: 0.85 })],
    lamp: [lampGeo(), stdMat({ roughness: 0.6, metalness: 0.2 })],
    boulder: [rockGeo(), stdMat({ roughness: 1 })],
    car: [carGeo(), tintMat({ roughness: 0.5, metalness: 0.25 })],
    crate: [crateGeo(), stdMat({ roughness: 0.6, metalness: 0.2 })],
    fence: [fenceGeo(), stdMat({ roughness: 0.8 })]
  };
  const counts = {}; for (const p of W.props) counts[p.kind] = (counts[p.kind] || 0) + 1;
  for (const kind of Object.keys(defs)) {
    const n = counts[kind] || 0; if (!n) continue;
    const d = defs[kind];
    const m = new THREE.InstancedMesh(d[0], d[1], n); m.frustumCulled = false; m.castShadow = hiS; m.receiveShadow = true;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color(1, 1, 1)); worldGroup.add(m);
    let extra = null;
    if (d[2]) {
      extra = new THREE.InstancedMesh(d[2], d[3], n); extra.frustumCulled = false; extra.castShadow = hiS; extra.receiveShadow = true;
      extra.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      extra.setColorAt(0, new THREE.Color(1, 1, 1)); worldGroup.add(extra);
    }
    PROP[kind] = { mesh: m, extra, list: [] };
  }
  const nTrees = (counts.pine || 0) + (counts.oak || 0) + (counts.maple || 0);
  const stump = new THREE.InstancedMesh(geos.stump, F.barkMat, Math.max(1, nTrees)); stump.frustumCulled = false; stump.count = 0; stump.receiveShadow = true; worldGroup.add(stump);
  PROP.stump = { mesh: stump }; PROP.recs = new Map();
  const col = new THREE.Color(), barkCol = new THREE.Color();
  for (const p of W.props) {
    const e = PROP[p.kind]; if (!e) continue;
    const idx = e.list.length; e.list.push(p);
    const rec = { idx, hp: p.hp, wob: 0, fall: -1, hidden: !!p.destroyed, yaw: p.yaw != null ? p.yaw : hash2(p.id, 7) * Math.PI * 2, dir: hash2(p.id, 13) * Math.PI * 2, stumpIdx: -1 };
    PROP.recs.set(p, rec);
    if (e.extra) {
      const bv = 0.90 + hash2(p.id, 4) * 0.16;
      barkCol.setRGB(bv, bv * 0.98, bv * 0.95);
      e.mesh.setColorAt(idx, barkCol);
      if (p.kind === "maple") col.setRGB(0.92 + hash2(p.id, 5) * 0.18, 0.84 + hash2(p.id, 6) * 0.24, 0.82 + hash2(p.id, 9) * 0.18);
      else col.setRGB(0.88 + hash2(p.id, 5) * 0.20, 0.93 + hash2(p.id, 6) * 0.14, 0.86 + hash2(p.id, 9) * 0.16);
      e.extra.setColorAt(idx, col);
    } else {
      if (p.kind === "car" || p.kind === "barrel") col.setHSL(hash2(p.id, 3), p.kind === "barrel" ? 0.5 : 0.62, 0.5);
      else if (p.kind === "boulder") { const v = 0.88 + hash2(p.id, 5) * 0.2; col.setRGB(v, v * 0.99, v * 0.96); }
      else col.setRGB(0.92 + hash2(p.id, 5) * 0.14, 0.95 + hash2(p.id, 6) * 0.1, 0.9 + hash2(p.id, 9) * 0.1);
      e.mesh.setColorAt(idx, col);
    }
    setPropMatrix(p, rec, 0);
  }
  for (const k of Object.keys(PROP)) {
    const e = PROP[k];
    if (e.mesh && e.mesh.instanceColor) e.mesh.instanceColor.needsUpdate = true;
    if (e.mesh) e.mesh.instanceMatrix.needsUpdate = true;
    if (e.extra && e.extra.instanceColor) e.extra.instanceColor.needsUpdate = true;
    if (e.extra) e.extra.instanceMatrix.needsUpdate = true;
  }
  PROP.stumpList = [];
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
function setPropMatrix(p, rec, wobAmt) {
  const e = PROP[p.kind]; if (!e) return;
  if (rec.hidden) {
    _m.makeScale(0, 0, 0);
    e.mesh.setMatrixAt(rec.idx, _m);
    if (e.extra) e.extra.setMatrixAt(rec.idx, _m);
    return;
  }
  _q.setFromAxisAngle(Y_AXIS, rec.yaw);
  let sx = p.scale, sy = p.scale, sz = p.scale;
  if (p.kind === "boulder") { sx *= 1.0; sy *= 1.0; sz *= 1.0; }
  if (p.kind === "fence") { sx = sz = sy = p.scale; }
  if (wobAmt) {
    const ang = wobAmt * 0.075 * (p.kind === "boulder" ? 0.4 : 1), cd = Math.cos(rec.dir), sd = Math.sin(rec.dir);
    _q2.setFromAxisAngle(_p.set(-sd, 0, cd), ang); _q.premultiply(_q2);
    sy *= 1 - Math.abs(wobAmt) * 0.025;
  }
  if (rec.fall >= 0) {
    const t = clamp(rec.fall / 0.75, 0, 1), ang = t * t * 1.5;
    _q2.setFromAxisAngle(_p.set(-Math.sin(rec.dir), 0, Math.cos(rec.dir)), ang); _q.premultiply(_q2);
    const sh = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1; sx *= sh; sy *= sh; sz *= sh;
  }
  _m.compose(_p.set(p.x, p.y - (p.kind === "boulder" ? 0.15 : 0.05), p.z), _q, _s.set(sx, sy, sz));
  e.mesh.setMatrixAt(rec.idx, _m);
  if (e.extra) e.extra.setMatrixAt(rec.idx, _m);
}
function syncProps(dt) {
  if (!W_ || !PROP.recs) return;
  let dirty = false, stumpDirty = false;
  const camP = R.camera.position;
  for (const [p, rec] of PROP.recs) {
    if (p.hp < rec.hp - 0.01 && !rec.hidden) { rec.wob = 1; }
    rec.hp = p.hp;
    if (p.destroyed && !rec.hidden && rec.fall < 0) {
      rec.fall = 0;
      const wood = p.kind === "pine" || p.kind === "oak" || p.kind === "maple";
      if (Math.hypot(p.x - camP.x, p.z - camP.z) < 160) spawnFX("harvest", { x: p.x, y: p.y + (p.h || 2) * 0.55, z: p.z, mat: p.mat, big: true });
      if (wood) { const st = PROP.stump.mesh; const si = st.count; _m.compose(_p.set(p.x, p.y - 0.05, p.z), _q.setFromAxisAngle(Y_AXIS, rec.yaw), _s.set(p.scale, p.scale, p.scale)); st.setMatrixAt(si, _m); st.count = si + 1; rec.stumpIdx = si; stumpDirty = true; }
    }
    if (!p.destroyed && rec.hidden) { rec.hidden = false; rec.fall = -1; dirty = true; setPropMatrix(p, rec, 0); }
    if (rec.fall >= 0) {
      rec.fall += dt;
      if (rec.fall >= 0.75) { rec.hidden = true; rec.fall = -1; }
      setPropMatrix(p, rec, 0); dirty = true;
    } else if (rec.wob > 0.001) {
      rec.wob = Math.max(0, rec.wob - dt * 2.6);
      setPropMatrix(p, rec, Math.sin(R.time * 38) * rec.wob * rec.wob + 0); dirty = true;
      if (rec.wob === 0) setPropMatrix(p, rec, 0);
    }
  }
  if (dirty) for (const k of ["pine", "oak", "maple", "boulder", "car", "crate", "fence", "haybale", "barrel", "bench", "lamp"]) if (PROP[k]) {
    PROP[k].mesh.instanceMatrix.needsUpdate = true;
    if (PROP[k].extra) PROP[k].extra.instanceMatrix.needsUpdate = true;
  }
  if (stumpDirty) PROP.stump.mesh.instanceMatrix.needsUpdate = true;
}

// ---- decor: painterly bushes, grass tufts, wildflowers, pebbles, palms --------------------------------
function buildDecor(W) {
  const s = R.q.decor, rng = mulberry32((W.seed ^ 0x9e3779b9) >>> 0);
  const F = foliageAssets();
  const bush = new Acc();
  bush.add(innerCoreGeo(0.66, 0, 0, 0.50, 0, 2, 0.82), 0x266524, null, [0.70, 1.0]);
  const bCenter = [0, 0.45, 0];
  for (let i = 0; i < 8; i++) {
    const phi = Math.acos(1 - 1.35 * ((i + 0.3) / 8));
    const th = i * 2.39996;
    const rad = 0.72 + (i % 3) * 0.14;
    const cx = Math.sin(phi) * Math.cos(th) * rad;
    const cy = 0.42 + Math.cos(phi) * rad * 0.76;
    const cz = Math.sin(phi) * Math.sin(th) * rad;
    const bCol = C(i % 2 ? 0x4ca83c : 0x3b9232).multiplyScalar(lerp(0.80, 1.15, clamp(cy / 1.15, 0, 1)));
    bush.add(makeLeafCardGeo(cx, cy, cz, 1.04 + (i % 3) * 0.14, bCenter, i * 0.9), bCol);
  }
  const tuft = new Acc();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4, lean = 0.22, g = new THREE.BufferGeometry();
    const bx = Math.cos(a) * 0.04, bz = Math.sin(a) * 0.04, tx = Math.cos(a) * lean, tz = Math.sin(a) * lean, sx = -Math.sin(a) * 0.065, sz = Math.cos(a) * 0.065;
    g.setAttribute("position", new THREE.Float32BufferAttribute([bx - sx, 0, bz - sz, bx + sx, 0, bz + sz, tx, 0.38 + (i % 2) * 0.1, tz], 3)); g.computeVertexNormals();
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    tuft.add(g, 0x529b35, null, [0.82, 1.16]);
  }
  // Lean 10-triangle wildflower daisy (replaces 168-tri sphere cluster!)
  const flower = new Acc();
  flower.add(new THREE.PlaneGeometry(0.032, 0.30).translate(0, 0.15, 0), 0x3f8f32);
  flower.add(new THREE.CircleGeometry(0.14, 6).rotateX(-Math.PI / 2).translate(0, 0.31, 0), 0xffffff, null, null, true);
  flower.add(new THREE.CircleGeometry(0.055, 5).rotateX(-Math.PI / 2).translate(0, 0.32, 0), 0xffd23f);
  const pebble = new Acc();
  pebble.add(lumpy(new THREE.IcosahedronGeometry(0.3, 0).translate(0, 0.08, 0), 0.25, 0.7, 4), 0x918c84, null, [0.7, 1]);
  const palm = new Acc();
  for (let i = 0; i < 4; i++) palm.add(new THREE.CylinderGeometry(0.13 - i * 0.015, 0.17 - i * 0.015, 1.4, 6).translate(0, 0.7, 0).rotateZ(-0.09 * i).translate(i * 0.12, i * 1.35, 0), 0x8f6036, null, [0.8, 1]);
  const topX = 0.42, topY = 5.4;
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, g = new THREE.BufferGeometry(), L = 3.4, sw = 0.7, c = Math.cos(a), sn = Math.sin(a), px = -sn * sw, pz = c * sw;
    const v = [0, 0, 0, c * L * 0.5 + px * 0.9, 0.35, sn * L * 0.5 + pz * 0.9, c * L, -0.7, sn * L, c * L * 0.5 - px * 0.9, 0.35, sn * L * 0.5 - pz * 0.9];
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
    palm.add(g, i % 2 ? 0x35963f : 0x45ab49, new THREE.Matrix4().makeTranslation(topX, topY, 0), [0.72, 1.1]);
  }
  for (let i = 0; i < 3; i++) palm.add(new THREE.SphereGeometry(0.18, 6, 5).translate(topX + Math.cos(i * 2.1) * 0.25, topY - 0.25, Math.sin(i * 2.1) * 0.25), 0x6b4a22);
  const defs = {
    bush: [bush.geo(), F.leafMat, Math.round(520 * s), true],
    tuft: [tuft.geo(), stdMat({ roughness: 1, side: THREE.DoubleSide }), Math.round(2600 * s), false],
    flower: [flower.geo(), tintMat({ roughness: 0.88, side: THREE.DoubleSide }), Math.round(1150 * s), false],
    pebble: [pebble.geo(), stdMat({ roughness: 1 }), Math.round(280 * s), false],
    palm: [palm.geo(), stdMat({ roughness: 0.85, side: THREE.DoubleSide }), Math.round(110 * s), true]
  };
  const placed = {}; for (const k in defs) placed[k] = [];
  const bl = W.buildings, near = (x, z, pad) => { for (const b of bl) if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) return true; return false; };
  const colorFlower = [0xffffff, 0xffd23f, 0xffffff, 0xff6f91, 0xb28dff, 0xffd23f, 0x6ee7f9];
  for (const k of Object.keys(defs)) {
    const want = defs[k][2]; let guard = 0;
    while (placed[k].length < want && guard++ < want * 12) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 650, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (near(x, z, 3)) continue;
      const h = terrainH(W, x, z); if (h < 0.3) continue;
      const surf = surfaceAt(W, x, z);
      if (k === "palm") { if (surf !== "sand" || h < 0.8) continue; }
      else if (k === "pebble") { if (surf === "water" || surf === "asphalt") continue; }
      else if (surf !== "grass") continue;
      if (k === "flower" && rng() > 0.38 + 0.62 * vnoise(x * 0.03, z * 0.03)) continue; // patches
      placed[k].push([x, h, z, rng()]);
    }
  }
  const col = new THREE.Color();
  for (const k of Object.keys(defs)) {
    const list = placed[k]; if (!list.length) continue;
    const m = new THREE.InstancedMesh(defs[k][0], defs[k][1], list.length); m.frustumCulled = false; m.castShadow = defs[k][3] && R.q.shadow > 0 && k !== "bush"; m.receiveShadow = false;
    for (let i = 0; i < list.length; i++) {
      const [x, h, z, r] = list[i], sc = k === "bush" ? 0.85 + r * 0.85 : k === "tuft" ? 0.65 + r * 0.78 : k === "palm" ? 0.9 + r * 0.45 : 0.75 + r * 0.75;
      _m.compose(_p.set(x, h - 0.03, z), _q.setFromAxisAngle(Y_AXIS, r * 40), _s.set(sc, sc * (k === "tuft" ? 0.85 + r * 0.35 : 1), sc)); m.setMatrixAt(i, _m);
      if (k === "flower") col.set(colorFlower[(r * 997 | 0) % colorFlower.length]); else { const v = 0.9 + r * 0.2; col.setRGB(v, v * (k === "bush" ? 1 : 1.03), v * 0.96); }
      m.setColorAt(i, col);
    }
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    worldGroup.add(m);
  }
}

// ---- near ground cover: lush soft meadow grass tufts that sway in the breeze --------------------------
const COVER = { mesh: null, cx: 1e9, cz: 1e9, cap: 0, timeU: WIND_U };
function initCover() {
  const tuft = new Acc();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4, lean = 0.17, g = new THREE.BufferGeometry();
    const bx = Math.cos(a) * 0.04, bz = Math.sin(a) * 0.04, tx = Math.cos(a) * lean, tz = Math.sin(a) * lean, sx = -Math.sin(a) * 0.048, sz = Math.cos(a) * 0.048;
    g.setAttribute("position", new THREE.Float32BufferAttribute([bx - sx, 0, bz - sz, bx + sx, 0, bz + sz, tx, 0.28 + (i % 3) * 0.075, tz], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    tuft.add(g, 0x5ba838, null, [0.82, 1.18]);
  }
  COVER.cap = R.quality === "high" ? 4200 : 1000; COVER.rad = R.quality === "high" ? 36 : 19;
  const gmat = stdMat({ roughness: 0.94, side: THREE.DoubleSide });
  gmat.onBeforeCompile = (sh) => {
    sh.uniforms.uWindT = COVER.timeU;
    sh.vertexShader = "uniform float uWindT;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      float _sw = sin(uWindT * 2.2 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.28) * transformed.y * 0.16;
      transformed.x += _sw; transformed.z += _sw * 0.6;`);
    // Keep upward sky-lit normal even on backfaces (prevents DoubleSide normal flip to black!)
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize( vNormal );\nvec3 geometryNormal = normal;");
  };
  gmat.customProgramCacheKey = () => "dn-grass-wind-v2";
  const m = new THREE.InstancedMesh(tuft.geo(), gmat, COVER.cap); m.frustumCulled = false; m.count = 0; m.setColorAt(0, new THREE.Color(1, 1, 1));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); dynGroup.add(m); COVER.mesh = m; COVER.cx = COVER.cz = 1e9;
}
function updateCover() {
  const m = COVER.mesh, W = W_, cam = R.camera.position; if (!m) return;
  const gy = terrainH(W, cam.x, cam.z);
  if (cam.y - gy > 70) { m.count = 0; COVER.cx = 1e9; return; }
  if (Math.hypot(cam.x - COVER.cx, cam.z - COVER.cz) < 5 && m.count > 0) return;
  COVER.cx = cam.x; COVER.cz = cam.z;
  const rad = COVER.rad, cell = R.quality === "high" ? 1.0 : 1.5, x0 = Math.floor((cam.x - rad) / cell), x1 = Math.floor((cam.x + rad) / cell), z0 = Math.floor((cam.z - rad) / cell), z1 = Math.floor((cam.z + rad) / cell);
  let n = 0; const col = _tc;
  for (let gz = z0; gz <= z1 && n < COVER.cap; gz++) for (let gx = x0; gx <= x1 && n < COVER.cap; gx++) {
    const hh = hash2(gx * 7 + 1, gz * 13 + 5); if (hh < 0.2) continue;
    const x = (gx + hash2(gx, gz + 99)) * cell, z = (gz + hash2(gx + 77, gz)) * cell, d = Math.hypot(x - cam.x, z - cam.z); if (d > rad) continue;
    const h = terrainH(W, x, z); if (h < 3.0 || h > 40) continue;
    const sl = Math.abs(terrainH(W, x + 1.2, z) - h) + Math.abs(terrainH(W, x, z + 1.2) - h); if (sl > 1.0) continue;
    let ok = true;
    for (const p of POIS) { if ((p.id === "tilted" || p.id === "retail" || p.id === "dusty") && Math.hypot(x - p.x, z - p.z) < p.r * 0.7) { ok = false; break; } if (p.id === "fatal" && Math.hypot(x - p.x, z - p.z) < p.r * 0.6) { ok = false; break; } }
    if (!ok) continue;
    for (const b of W.buildings) if (Math.abs(x - b.x) < b.w / 2 + 1.2 && Math.abs(z - b.z) < b.d / 2 + 1.2) { ok = false; break; }
    if (!ok) continue;
    const fade = 1 - smooth(rad * 0.65, rad, d), sc = (0.8 + hh * 0.8) * fade;
    _m.compose(_p.set(x, h - 0.02, z), _q.setFromAxisAngle(Y_AXIS, hh * 60), _s.set(sc, sc, sc)); m.setMatrixAt(n, _m);
    const v = 0.8 + hash2(gx, gz) * 0.4; col.setRGB(v * 0.95, v, v * 0.85); m.setColorAt(n, col); n++;
  }
  m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
}

// ---- beams (additive crossed quads, instanced) -------------------------------------------------------
function makeBeamMaterial() {
  beamU = { time: { value: 0 }, camPos: { value: new THREE.Vector3() } };
  return new THREE.ShaderMaterial({
    uniforms: beamU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `uniform vec3 camPos; varying vec2 vUv; varying vec3 vCol; varying float vD; varying float vPh;
      void main(){ vUv = uv; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vD = length(wp.xyz - camPos); vPh = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
        #ifdef USE_INSTANCING_COLOR
        vCol = instanceColor;
        #else
        vCol = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float time; varying vec2 vUv; varying vec3 vCol; varying float vD; varying float vPh;
      void main(){ float edge = 1.0 - abs(vUv.x * 2.0 - 1.0); float a = pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.7, edge);
        a *= 0.8 + 0.2 * sin(time * 2.4 + vPh + vUv.y * 6.0); a *= 1.0 - smoothstep(380.0, 900.0, vD); a *= smoothstep(0.5, 4.0, vD);
        gl_FragColor = vec4(vCol * a * 1.15, a); gl_FragColor = linearToOutputTexel(gl_FragColor); }`
  });
}
function beamGeo() {
  const pos = [], uv = [], idx = [];
  for (let k = 0; k < 2; k++) { const o = pos.length / 3, c = k ? [0, 0.5] : [0.5, 0]; pos.push(-c[0], 0, -c[1], c[0], 0, c[1], c[0], 1, c[1], -c[0], 1, -c[1]); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
let beamMesh = null, beamCap = 0; const beamList = [];
function pushBeam(x, y, z, w, h, color) { beamList.push(x, y, z, w, h, color.r, color.g, color.b); }
function flushBeams() {
  const n = Math.min(beamList.length / 8, beamCap);
  for (let i = 0; i < n; i++) { const o = i * 8; _m.compose(_p.set(beamList[o], beamList[o + 1], beamList[o + 2]), _q.identity(), _s.set(beamList[o + 3], beamList[o + 4], beamList[o + 3])); beamMesh.setMatrixAt(i, _m); beamMesh.setColorAt(i, _tc.setRGB(beamList[o + 5], beamList[o + 6], beamList[o + 7])); }
  beamMesh.count = n; beamMesh.instanceMatrix.needsUpdate = true; beamMesh.instanceColor.needsUpdate = true; beamList.length = 0;
}
const _tc = new THREE.Color();

// ---- chests, golden jars, supply drops, loot items ------------------------------------------------
function bakeGroup(g) {
  g.updateMatrixWorld(true);
  const byMat = new Map();
  g.traverse((o) => {
    if (!o.isMesh) return;
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo);
  });
  const out = [];
  for (const [mat, list] of byMat) out.push({ geo: mergeBufferGeometries(list, false), mat });
  return out;
}
const INTER = { chests: null, jars: null };
function buildInteractables(W) {
  const hiS = R.q.shadow > 0;
  const mkSet = (variants, cap) => variants.map((parts) => parts.map(({ geo, mat }) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, cap)); m.frustumCulled = false; m.count = 0; m.castShadow = hiS && !mat.transparent && !(mat.blending === THREE.AdditiveBlending); m.receiveShadow = true;
    if (mat.transparent) m.renderOrder = 3; dynGroup.add(m); return m;
  }));
  const chest = makeChestMesh(); chest.userData.setOpened && chest.userData.setOpened(false); const cClosed = bakeGroup(chest);
  chest.userData.setOpened && chest.userData.setOpened(true); const cOpen = bakeGroup(chest);
  INTER.chests = mkSet([cClosed, cOpen], W.chests.length); INTER.chestSig = -1;
  const jar = makeLlamaMesh(); const jParts = bakeGroup(jar);
  INTER.jars = mkSet([jParts], Math.max(1, W.llamas.length)); INTER.jarSig = -1;
  beamCap = 1400;
  beamMesh = new THREE.InstancedMesh(beamGeo(), makeBeamMaterial(), beamCap); beamMesh.frustumCulled = false; beamMesh.renderOrder = 4; beamMesh.count = 0;
  beamMesh.setColorAt(0, new THREE.Color(1, 1, 1)); beamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); dynGroup.add(beamMesh);
  INTER.drops = new Map(); INTER.loot = new Map(); INTER.lootPool = new Map(); INTER.rockets = new Map(); INTER.tAcc = 0; INTER.sparkT = 0;
}
const PADC = new THREE.Color(0x30d8ff), GOLD = new THREE.Color(0xffa820), JARC = new THREE.Color(0xffb02e);
function setInstances(set, i, x, y, z, yaw, sc = 1) { _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(Y_AXIS, yaw), _s.set(sc, sc, sc)); for (const m of set) m.setMatrixAt(i, _m); }
function syncInteractables(M, dt) {
  const W = W_, cam = R.camera.position;
  // chests: closed / opened variants, rebuilt only when the opened set changes
  let sig = 0; for (let i = 0; i < W.chests.length; i++) if (W.chests[i].opened) sig += i + 1;
  if (sig !== INTER.chestSig) {
    INTER.chestSig = sig; let nc = 0, no = 0;
    for (const c of W.chests) { if (c.opened) { setInstances(INTER.chests[1], no++, c.x, c.y, c.z, c.yaw); } else { setInstances(INTER.chests[0], nc++, c.x, c.y, c.z, c.yaw); } }
    for (const m of INTER.chests[0]) { m.count = nc; m.instanceMatrix.needsUpdate = true; } for (const m of INTER.chests[1]) { m.count = no; m.instanceMatrix.needsUpdate = true; }
  }
  for (const c of W.chests) if (!c.opened) pushBeam(c.x, c.y, c.z, 1.5, 7, GOLD);
  for (const p of W.launchPads) pushBeam(p.x, p.y + 0.4, p.z, 2.6, 16, PADC);
  // golden jars (bob + beam)
  const jars = (M && M.llamas && M.llamas.length ? M.llamas : W.llamas); let nj = 0;
  for (const l of jars) {
    if (l.opened || l.dead) continue;
    const t = R.time, bob = Math.sin(t * 2 + l.id) * 0.05; setInstances(INTER.jars[0], nj++, l.x, l.y + 0.08 + bob, l.z, (l.yaw || 0) + Math.sin(t * 0.9 + l.id) * 0.25, 1.15);
    pushBeam(l.x, l.y, l.z, 2.2, 26, JARC);
  }
  for (const m of INTER.jars[0]) { m.count = nj; m.instanceMatrix.needsUpdate = true; }
  // idle sparkles near unopened chests / jars
  INTER.sparkT -= dt;
  if (INTER.sparkT <= 0) {
    INTER.sparkT = 0.09;
    for (const c of W.chests) if (!c.opened && Math.abs(c.x - cam.x) < 38 && Math.abs(c.z - cam.z) < 38 && Math.random() < 0.35) particles.star.emit(c.x + (Math.random() - 0.5) * 0.9, c.y + 0.5 + Math.random() * 0.4, c.z + (Math.random() - 0.5) * 0.9, 0, 0.5 + Math.random() * 0.4, 0, 0.9, 0.22, 0.04, 1, 0.82, 0.3, 1, 0, 0.5);
    for (const l of jars) if (!l.opened && Math.abs(l.x - cam.x) < 60 && Math.abs(l.z - cam.z) < 60) particles.star.emit(l.x + (Math.random() - 0.5), l.y + 0.6 + Math.random() * 1.2, l.z + (Math.random() - 0.5), 0, 0.6, 0, 1.1, 0.3, 0.05, 1, 0.7, 0.9, 1, 0, 0.5);
  }
  // supply drops
  const seen = new Set();
  for (const d of (M && M.supplyDrops) || []) {
    if (d.opened || d.claimed || d.done || d.dead) continue;
    seen.add(d); let mesh = INTER.drops.get(d);
    if (!mesh) { mesh = makeSupplyDropMesh(); dynGroup.add(mesh); INTER.drops.set(d, mesh); }
    const landed = d.landed != null ? d.landed : (d.vy === 0 || d.state === "landed");
    mesh.position.set(d.x, d.y, d.z); mesh.rotation.y = Math.sin(R.time * 0.7 + (d.id || 0)) * (landed ? 0 : 0.15);
    if (mesh.userData.balloon) { mesh.userData.balloon.visible = !landed; mesh.userData.balloon.rotation.z = Math.sin(R.time * 1.4) * 0.05; }
    if (mesh.userData.beacon) mesh.userData.beacon.visible = Math.sin(R.time * 8) > -0.3;
    pushBeam(d.x, d.y, d.z, 3.2, 70, new THREE.Color(0x58c8ff));
    if (!landed && Math.random() < 0.5) particles.smoke.emit(d.x + (Math.random() - 0.5), d.y + 4, d.z + (Math.random() - 0.5), 0, 0.5, 0, 1.6, 0.5, 1.4, 0.95, 0.95, 0.95, 0.35, 0, 0.6);
  }
  for (const [d, mesh] of INTER.drops) if (!seen.has(d)) { dynGroup.remove(mesh); INTER.drops.delete(d); }
  // loot items: instanced beams for all, full meshes for the closest few
  const items = (M && M.items) || [], near = [];
  for (const it of items) {
    if (it.taken || it.picked || it.dead || it.gone || it.removed || it.x == null) continue;
    const dx = it.x - cam.x, dz = it.z - cam.z, d2 = dx * dx + dz * dz; if (d2 > 260 * 260) continue;
    pushBeam(it.x, it.y, it.z, 0.85, 4.2 + (it.rarity || 0) * 0.5, lootColor(it));
    if (d2 < 30 * 30) near.push([d2, it]);
  }
  near.sort((a, b) => a[0] - b[0]);
  const keep = new Set();
  for (let i = 0; i < Math.min(8, near.length); i++) {
    const it = near[i][1]; keep.add(it);
    let rec = INTER.loot.get(it);
    if (!rec) {
      const key = String(it.id || it.weaponId || it.healId || it.mat || it.ammo) + "|" + (it.rarity | 0) + "|" + (it.type || it.kind || "");
      let pool = INTER.lootPool.get(key); if (!pool) INTER.lootPool.set(key, pool = []);
      let mesh = pool.pop(); if (!mesh) { mesh = makeLootMesh(it); mesh.traverse((o) => { o.castShadow = false; }); }
      if (mesh.userData.beam) mesh.userData.beam.visible = false;
      rec = { mesh, key }; INTER.loot.set(it, rec); dynGroup.add(mesh);
    }
    rec.mesh.position.set(it.x, it.y, it.z);
    const ud = rec.mesh.userData; if (ud.spinGroup) { ud.spinGroup.rotation.y += dt * 1.7; ud.spinGroup.position.y = 0.62 + Math.sin(R.time * 2.2 + it.x) * 0.06; }
  }
  for (const [it, rec] of INTER.loot) if (!keep.has(it)) { dynGroup.remove(rec.mesh); INTER.lootPool.get(rec.key).push(rec.mesh); INTER.loot.delete(it); }
  // rockets
  const rseen = new Set();
  for (const r of (M && M.rockets) || []) {
    if (r.dead || r.done) continue;
    rseen.add(r); let mesh = INTER.rockets.get(r);
    if (!mesh) { mesh = rocketMesh(); dynGroup.add(mesh); INTER.rockets.set(r, mesh); }
    const vx = r.vx != null ? r.vx : (r.dx || 0), vy = r.vy != null ? r.vy : (r.dy || 0), vz = r.vz != null ? r.vz : (r.dz || 0), sp = Math.hypot(vx, vy, vz) || 1;
    mesh.position.set(r.x, r.y, r.z); mesh.quaternion.setFromUnitVectors(_p.set(0, 0, -1), _s.set(vx / sp, vy / sp, vz / sp));
    for (let i = 0; i < 2; i++) {
      particles.smoke.emit(r.x - vx / sp * (0.6 + i * 0.5), r.y - vy / sp * (0.6 + i * 0.5), r.z - vz / sp * (0.6 + i * 0.5), (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6 + 0.3, (Math.random() - 0.5) * 0.6, 1.4, 0.35, 1.5, 0.88, 0.88, 0.9, 0.5, 0, 1);
      particles.glow.emit(r.x - vx / sp * 0.5, r.y - vy / sp * 0.5, r.z - vz / sp * 0.5, 0, 0, 0, 0.14, 0.5, 0.15, 1, 0.65, 0.2, 1, 0, 0);
    }
  }
  for (const [r, mesh] of INTER.rockets) if (!rseen.has(r)) { dynGroup.remove(mesh); INTER.rockets.delete(r); }
}
function lootColor(it) {
  const id = it.id || it.weaponId || it.healId || it.mat || it.ammo || "", type = it.type || it.kind;
  if (typeof it.rarity === "number" && RARITIES[it.rarity]) return _tc.set(RARITIES[it.rarity].glow).clone();
  if ((type === "heal" || HEALS[id]) && HEALS[id] && RARITIES[HEALS[id].rarity]) return _tc.set(RARITIES[HEALS[id].rarity].glow).clone();
  if (MATS[id]) return _tc.set(MATS[id].hex).clone();
  return _tc.set(0xfacc15).clone();
}
export function nearestUnopenedChest(x, y, z, maxD = 40) {
  if (!W_) return null; let best = null, bd = maxD * maxD;
  for (const c of W_.chests) { if (c.opened) continue; const d = (c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2; if (d < bd) { bd = d; best = c; } }
  return best ? { chest: best, dist: Math.sqrt(bd) } : null;
}
let _rocketGeoMat = null;
function rocketMesh() {
  if (!_rocketGeoMat) _rocketGeoMat = [new THREE.CylinderGeometry(0.1, 0.1, 0.9, 8).rotateX(Math.PI / 2), new THREE.ConeGeometry(0.1, 0.3, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.6), new THREE.MeshStandardMaterial({ color: 0xd94a3a, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.5 })];
  const g = new THREE.Group(); g.add(new THREE.Mesh(_rocketGeoMat[0], _rocketGeoMat[3]), new THREE.Mesh(_rocketGeoMat[1], _rocketGeoMat[2]));
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.18), _rocketGeoMat[2]); f.position.z = 0.4; f.rotation.z = i * Math.PI / 2; f.position.x = 0; g.add(f); }
  return g;
}

// ---- launch pads ------------------------------------------------------------------------------------
function buildLaunchPads(W) {
  if (!W.launchPads.length) return;
  const base = new Acc(), glow = new Acc();
  const arrowTex = canvasTex(128, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h); x.fillStyle = "#fff"; x.strokeStyle = "#fff";
    for (let i = 0; i < 3; i++) { const y = 20 + i * 36; x.beginPath(); x.moveTo(24, y + 22); x.lineTo(64, y); x.lineTo(104, y + 22); x.lineTo(104, y + 34); x.lineTo(64, y + 12); x.lineTo(24, y + 34); x.closePath(); x.globalAlpha = 0.5 + i * 0.25; x.fill(); }
  }, false);
  arrowTex.wrapT = THREE.RepeatWrapping; padTex = arrowTex;
  for (const p of W.launchPads) {
    base.add(new THREE.CylinderGeometry(2.6, 2.9, 0.4, 20).translate(p.x, p.y + 0.15, p.z), 0x2d4a63);
    base.add(new THREE.CylinderGeometry(2.1, 2.1, 0.12, 20).translate(p.x, p.y + 0.38, p.z), 0xffd23f);
    base.add(new THREE.CylinderGeometry(1.8, 1.8, 0.14, 20).translate(p.x, p.y + 0.4, p.z), 0x1f3a52);
    const g = new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2).translate(p.x, p.y + 0.52, p.z); glow.add(g, 0xffffff);
  }
  const bm = new THREE.Mesh(base.geo(), stdMat({ roughness: 0.6, metalness: 0.2 })); bm.receiveShadow = true; bm.castShadow = R.q.shadow > 0; worldGroup.add(bm);
  const gmat = new THREE.MeshBasicMaterial({ map: arrowTex, vertexColors: true, color: 0x44e6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  const gm = new THREE.Mesh(glow.geo(), gmat); gm.renderOrder = 3; worldGroup.add(gm); R.padGlow = gm;
}

// ---------------------------------------------------------------------------------------------
// builds: instanced per (piece, material, door) pairs; main + trim sub-meshes, per-instance tint + crack attribute
const BK = { buckets: new Map(), recs: new Map(), mats: new Map(), frame: 0 };
function initBuilds() { BK.buckets.clear(); BK.recs.clear(); }
function crackify(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = "attribute float aDmg; varying float vDmg; varying vec3 vLP; varying vec3 vLN;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vDmg = aDmg; vLP = position; vLN = normal;");
    sh.fragmentShader = "varying float vDmg; varying vec3 vLP; varying vec3 vLN;\n" + GLSL_COMMON + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      if (vDmg > 0.03) {
        vec3 an = abs(vLN); vec2 cp = an.x > 0.6 ? vLP.zy : (an.z > 0.6 ? vLP.xy : vLP.xz); cp *= 2.4;
        vec2 ip = floor(cp), fp = fract(cp); float f1 = 9.0, f2 = 9.0, hid = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec2 o = vec2(h21(ip + g + 3.7), h21(ip + g + 11.3)); float d = length(g + o - fp); if (d < f1) { f2 = f1; f1 = d; hid = h21(ip + g); } else if (d < f2) f2 = d; }
        float crack = 1.0 - smoothstep(0.0, 0.075, f2 - f1);
        float gate = step(hid, vDmg * 1.25);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.025, 0.02), crack * gate * 0.92);
        diffuseColor.rgb *= 1.0 - vDmg * 0.22;
      }`);
  };
  mat.customProgramCacheKey = () => "dn-crack";
  return mat;
}
function getBucket(piece, mat, editMode) {
  const em = typeof editMode === "number" ? (editMode | 0) : (editMode ? 1 : 0);
  const key = piece + "|" + mat + "|" + em;
  let b = BK.buckets.get(key);
  if (!b) {
    const g = makeBuildMesh(piece, mat, em); g.updateMatrixWorld(true);
    let mainMat = null; const mainL = [], trimL = [];
    g.traverse((o) => {
      if (!o.isMesh) return; if (!mainMat) mainMat = o.material;
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") geo.deleteAttribute(k);
      (o.material === mainMat ? mainL : trimL).push(geo);
    });
    const mk = (list, m0) => { if (!list.length) return null; const mm = crackify(m0.clone()); return { geo: mergeBufferGeometries(list, false), mat: mm }; };
    const trimMat = (() => { let t = null; g.traverse((o) => { if (o.isMesh && o.material !== mainMat) t = o.material; }); return t || mainMat; })();
    b = { key, piece, parts: [mk(mainL, mainMat), mk(trimL, trimMat)].filter(Boolean), meshes: [], cap: 0, n: 0 };
    BK.buckets.set(key, b);
  }
  return b;
}
function growBucket(b, need) {
  if (b.cap >= need) return; const cap = Math.max(32, b.cap * 2, need);
  for (const m of b.meshes) { dynGroup.remove(m); m.dispose(); }
  b.meshes = b.parts.map((p) => {
    const m = new THREE.InstancedMesh(p.geo, p.mat, cap); m.frustumCulled = false; m.castShadow = R.q.shadow > 0; m.receiveShadow = true; m.count = 0;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.geometry = p.geo.clone(); m.geometry.setAttribute("aDmg", new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage)); dynGroup.add(m); return m;
  });
  b.cap = cap;
}
export function syncBuildMeshes(src, dt) {
  const W = (src && src.W) || src; if (!W || !W.builds) return;
  dt = dt == null ? R.dt : dt; BK.frame++;
  for (const b of BK.buckets.values()) b.n = 0;
  const cnt = new Map(), list = [];
  for (const bd of W.builds.values()) {
    const em = bd.editMode != null ? (bd.editMode | 0) : (bd.editDoor ? 1 : 0);
    const key = bd.piece + "|" + bd.mat + "|" + em; cnt.set(key, (cnt.get(key) || 0) + 1); list.push(bd);
  }
  for (const [key, n] of cnt) { const [pc, mt, em] = key.split("|"); growBucket(getBucket(pc, mt, +em), n); }
  let puffs = 0;
  for (const bd of list) {
    const em = bd.editMode != null ? (bd.editMode | 0) : (bd.editDoor ? 1 : 0);
    const bucket = getBucket(bd.piece, bd.mat, em);
    let rec = BK.recs.get(bd.id);
    if (!rec) { rec = { age: 0, lastHp: bd.hp, damaged: false, flash: 0, grow: clamp(bd.hp / bd.maxHp, 0, 1), seen: 0, piece: bd.piece, mat: bd.mat, x: bd.x, y: bd.y, z: bd.z, ver: bd.version }; BK.recs.set(bd.id, rec); if (puffs++ < 3 && R.camera) spawnFX("buildPuff", { x: bd.x, y: bd.y + 0.2, z: bd.z, mat: bd.mat }); }
    rec.seen = BK.frame; rec.age += dt; rec.x = bd.x; rec.y = bd.y; rec.z = bd.z;
    if (bd.hp < rec.lastHp - 0.01) { rec.damaged = true; rec.flash = 0.2; }
    if (bd.hitT > 0.1) rec.flash = Math.max(rec.flash, bd.hitT);
    rec.lastHp = bd.hp; rec.flash = Math.max(0, rec.flash - dt);
    const hpF = clamp(bd.hp / bd.maxHp, 0, 1), target = rec.damaged ? 1 : hpF;
    rec.grow += (target - rec.grow) * Math.min(1, dt * 6);
    const pop = Math.min(1, rec.age / 0.35), ease = 1 - Math.pow(1 - pop, 3);
    const sy = (0.25 + 0.75 * ease) * (0.84 + 0.16 * rec.grow);
    const i = bucket.n++;
    let sx = 1, sz = 1, sY = sy, yaw = 0, ox = 0;
    if (bd.piece === "wall") yaw = (bd.rot % 2) * Math.PI / 2;
    else if (bd.piece === "ramp") yaw = bd.rot * Math.PI / 2;
    else if (bd.piece === "floor") { sY = 1; const f = 0.9 + 0.1 * ease; sx = sz = f; }
    _m.compose(_p.set(bd.x, bd.y, bd.z), _q.setFromAxisAngle(Y_AXIS, yaw), _s.set(sx, sY, sz));
    // colour tint: growing = blue-white, damaged = darker/reddish, flash = hot
    let r = 1, g = 1, bl = 1;
    const building = !rec.damaged && rec.grow < 0.985;
    if (building) { const k = (1 - rec.grow) * 0.85 + (1 - ease) * 0.3; r = 1 - k * 0.45; g = 1 - k * 0.1; bl = 1 + k * 0.6; }
    if (rec.damaged) { const k = 1 - hpF; r = 1 - k * 0.3; g = 1 - k * 0.5; bl = 1 - k * 0.5; }
    if (rec.flash > 0) { const f = rec.flash / 0.2 * 0.75; r += f; g += f * 0.8; bl += f * 0.5; }
    const dmg = rec.damaged ? clamp((1 - hpF) * 1.2, 0, 1) : 0;
    for (const m of bucket.meshes) { m.setMatrixAt(i, _m); m.setColorAt(i, _tc.setRGB(r, g, bl)); m.geometry.attributes.aDmg.array[i] = dmg; }
  }
  for (const b of BK.buckets.values()) for (const m of b.meshes) { m.count = b.n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.geometry.attributes.aDmg.needsUpdate = true; }
  for (const [id, rec] of BK.recs) if (rec.seen !== BK.frame) {
    BK.recs.delete(id);
    spawnFX("buildBreak", { x: rec.x + (rec.piece === "wall" ? 0 : 0), y: rec.y + (rec.piece === "wall" ? 1.8 : 0.6), z: rec.z, mat: rec.mat, piece: rec.piece });
  }
}

// build ghost preview. slot = computeBuildSlot(...) result or null to hide. valid -> blue, invalid -> red.
const ghosts = {}; let ghostPiece = null;
export function setBuildGhost(piece, slot, valid = true) {
  for (const k in ghosts) ghosts[k].visible = false;
  if (!slot || !piece) { ghostPiece = null; return; }
  let g = ghosts[piece]; if (!g) { g = ghosts[piece] = makeBuildGhost(piece); fxGroup.add(g); g.traverse((o) => { if (o.isMesh || o.isLineSegments) o.renderOrder = 8; }); }
  const rot = slot.rot | 0;
  g.visible = true; g.position.set(slot.x, slot.y, slot.z);
  g.rotation.y = piece === "wall" ? (rot % 2) * Math.PI / 2 : piece === "ramp" ? rot * Math.PI / 2 : 0;
  g.setValid(!!valid); g.userData.fillMat.opacity = 0.28 + 0.1 * Math.sin(R.time * 6); ghostPiece = piece;
}

// ---------------------------------------------------------------------------------------------
// Electric Purple-Violet Fortnite Storm Wall + Swirling Billowing Storm Cloud Ceiling
function initStorm() {
  stormU = { time: { value: 0 }, cx: { value: 0 }, cz: { value: 0 }, r: { value: 1000 }, camPos: { value: new THREE.Vector3() }, col: { value: C(0xc852ff) }, col2: { value: C(0x3a0b7c) }, fogCol: { value: R.fogCol } };
  const mat = new THREE.ShaderMaterial({
    uniforms: stormU, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float time, cx, cz, r; uniform vec3 camPos, col, col2, fogCol; varying vec3 vW;` + GLSL_COMMON + `
      void main(){
        float ang = atan(vW.z - cz, vW.x - cx), arc = ang * r;
        float y = vW.y;
        // Swirling electric violet storm clouds & diagonal downpour streaks
        float n1 = fbm(vec2(arc * 0.015 + time * 0.14, y * 0.011 - time * 0.36));
        float n2 = vn(vec2(arc * 0.068 - time * 0.16, y * 0.042 - time * 1.35));
        float rain = smoothstep(0.54, 0.92, vn(vec2(arc * 0.24 + y * 0.06, y * 0.065 - time * 3.6)));
        float swirl = smoothstep(0.24, 0.86, n1 * 0.68 + n2 * 0.44);
        float band = 0.5 + 0.5 * sin(y * 0.065 - time * 1.15 + n1 * 5.2);
        // Crackling vertical jagged lightning veins inside the storm curtain
        float cell = floor(arc * 0.026);
        float tSlot = floor(time * 2.2 + h21(vec2(cell, 3.1)) * 7.0);
        float boltOn = step(0.76, h21(vec2(cell, tSlot)));
        float pulse = sin(fract(time * 2.2 + h21(vec2(cell, 3.1)) * 7.0) * 3.14159);
        float zig = (vn(vec2(y * 0.085, cell * 1.7 + tSlot)) - 0.5) * 0.48;
        float bx = abs(fract(arc * 0.026) - 0.5 + zig);
        float bolt = smoothstep(0.062, 0.005, bx) * boltOn * pulse * smoothstep(260.0, 12.0, y);
        float boltHalo = smoothstep(0.22, 0.01, bx) * boltOn * pulse * 0.42 * smoothstep(260.0, 12.0, y);
        float dist = length(camPos - vW);
        float top = 1.0 - smoothstep(140.0, 440.0, y);
        float low = exp(-max(y - 4.0, 0.0) * 0.014);
        vec3 magentaGlow = vec3(1.0, 0.45, 1.0);
        vec3 boltCol = vec3(0.98, 0.90, 1.0);
        vec3 c = mix(col2, col, 0.30 + 0.52 * swirl + 0.22 * band);
        c += vec3(0.45, 0.18, 0.72) * rain * 0.36;
        c += magentaGlow * (low * 0.54 + boltHalo * 0.85);
        c = mix(c, boltCol * 1.85, clamp(bolt * 1.2, 0.0, 1.0));
        float a = (0.34 + 0.36 * swirl + 0.14 * rain + 0.28 * low + 0.54 * bolt) * (0.58 + 0.42 * top);
        a *= smoothstep(0.0, 10.0, dist) * (0.62 + 0.38 * smoothstep(4.0, 55.0, dist)) * (1.0 - 0.40 * smoothstep(520.0, 1650.0, dist));
        float f = 1.0 - exp(-pow(dist * 0.00046, 2.0));
        c = mix(c, fogCol * 0.42 + col * 0.58, f * 0.46);
        gl_FragColor = vec4(c, clamp(a, 0.0, 0.92)); gl_FragColor = linearToOutputTexel(gl_FragColor);
      }`
  });
  const g = new THREE.CylinderGeometry(1, 1, 1, 160, 1, true);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 3; m.visible = false; fxGroup.add(m); R.stormMesh = m;

  // Billowing backlit electric-purple overhead storm cloud canopy crowning the storm wall
  stormCapU = { time: { value: 0 }, cx: { value: 0 }, cz: { value: 0 }, r: { value: 1000 }, camPos: { value: new THREE.Vector3() } };
  const capMat = new THREE.ShaderMaterial({
    uniforms: stormCapU, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float time, cx, cz, r; uniform vec3 camPos; varying vec3 vW;` + GLSL_COMMON + `
      void main(){
        vec2 rel = vW.xz - vec2(cx, cz);
        float dR = length(rel);
        // Sculpted billowing storm eye edge (clouds roll slightly inward over the storm curtain)
        float ang = atan(rel.y, rel.x);
        float edgeWave = (fbm(vec2(ang * 3.5 + time * 0.06, dR * 0.006)) - 0.5) * 46.0;
        float eyeMask = smoothstep(r - 36.0 + edgeWave, r + 32.0 + edgeWave, dR);
        if (eyeMask < 0.005) discard;
        vec2 cuv = vW.xz * 0.0062 + vec2(time * 0.022, -time * 0.015);
        float c1 = fbm(cuv);
        float c2 = fbm(cuv * 2.25 - vec2(time * 0.032, time * 0.018));
        float billow = smoothstep(0.26, 0.82, c1 * 0.65 + c2 * 0.45);
        // Bright backlit magenta-pink eye rim + deep indigo thunderhead bellies + pulsing sheet lightning
        float rimGlow = exp(-max(dR - (r - 12.0), 0.0) * 0.011) * (0.65 + 0.35 * c2);
        float flash = pow(max(0.0, sin(time * 3.7 + c1 * 9.0) * sin(time * 1.9 + c2 * 6.0)), 6.0) * 0.65;
        vec3 deepCol = vec3(0.18, 0.06, 0.34);
        vec3 midCol = vec3(0.54, 0.22, 0.78);
        vec3 hiCol = vec3(0.96, 0.52, 1.0);
        vec3 col = mix(deepCol, midCol, billow);
        col = mix(col, hiCol, clamp(rimGlow * 0.78 + smoothstep(0.66, 0.92, c2) * 0.38, 0.0, 1.0));
        col += vec3(0.95, 0.85, 1.0) * flash;
        float dist = length(camPos - vW);
        float farFade = 1.0 - smoothstep(950.0, 2100.0, dist);
        float alpha = eyeMask * (0.48 + 0.44 * billow + 0.16 * rimGlow) * farFade;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
        gl_FragColor = linearToOutputTexel(gl_FragColor);
      }`
  });
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(4200, 4200, 1, 1).rotateX(-Math.PI / 2), capMat);
  cap.frustumCulled = false; cap.renderOrder = 3; cap.visible = false; fxGroup.add(cap); R.stormCap = cap;

  // faint ground ring for the next safe zone
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.995, 1.0, 128).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false, fog: false }));
  ring.visible = false; fxGroup.add(ring); R.nextRing = ring;
}
// storm = M.storm ({cx,cz,r, nx,nz,nr, shrinking, done} - same aliases hud.js accepts). Returns { inside, dist, k } for the HUD tint.
export function updateStormMesh(storm, camPos, dt = 0.016) {
  camPos = camPos || R.camera.position;
  const m = R.stormMesh; if (!m) return { inside: false, dist: 1e9, k: 0 };
  const s = storm || {};
  const cx = s.cx ?? s.x ?? 0, cz = s.cz ?? s.z ?? 0, r = s.r ?? s.rad ?? HALF * 1.45;
  m.visible = r > 1; m.position.set(cx, -60, cz); m.scale.set(r, 760, r);
  m.position.y = -60 + 380;
  stormU.cx.value = cx; stormU.cz.value = cz; stormU.r.value = r; stormU.camPos.value.copy(camPos);
  if (R.stormCap) {
    R.stormCap.visible = r > 1;
    R.stormCap.position.set(cx, 102, cz);
    stormCapU.cx.value = cx; stormCapU.cz.value = cz; stormCapU.r.value = r; stormCapU.camPos.value.copy(camPos);
  }
  const dist = r - Math.hypot(camPos.x - cx, camPos.z - cz), inside = dist < 0;
  R.stormInside = inside; R.stormDist = dist;
  R.stormK += ((inside ? 1 : 0) - R.stormK) * Math.min(1, dt * 3);
  const nr = s.nr ?? s.nextR ?? s.targetR, nx = s.nx ?? s.nextX ?? s.targetX, nz = s.nz ?? s.nextZ ?? s.targetZ;
  const ring = R.nextRing;
  if (nr != null && nr > 1 && nx != null) { ring.visible = true; ring.position.set(nx, 0.0, nz); ring.scale.set(nr, 1, nr); ring.material.opacity = 0; ring.visible = false; } else ring.visible = false;
  return { inside, dist, k: R.stormK };
}

// ---------------------------------------------------------------------------------------------
// per-frame environment: sky / water / shader clocks, shadow follow, storm-tinted fog
const _fogT = new THREE.Color();
export function updateEnvironment(dt = 0.016, camPos) {
  R.dt = dt; R.time += dt;
  const cam = camPos || R.camera.position, t = R.time;
  R.sky.position.copy(cam); skyU.time.value = t;
  if (waterU) { waterU.time.value = t; waterU.camPos.value.copy(cam); }
  if (beamU) { beamU.time.value = t; beamU.camPos.value.copy(cam); }
  if (stormU) stormU.time.value = t;
  if (stormCapU) stormCapU.time.value = t;
  if (COVER.timeU) COVER.timeU.value = t;
  if (cloudMesh) cloudMesh.rotation.y = t * 0.0022;
  if (padTex) padTex.offset.y = -(t * 0.6 % 1);
  if (R.padGlow) R.padGlow.material.opacity = 0.75 + 0.25 * Math.sin(t * 5);
  const k = R.stormK;
  _fogT.copy(R.fogCol).lerp(R.fogColStorm, k * 0.82);
  R.scene.fog.color.copy(_fogT); R.scene.fog.density = R.fogBase * (1 + k * 3.2);
  R.renderer.setClearColor(_fogT, 1);
  skyU.hor.value.copy(_fogT); skyU.storm.value = k;
  if (waterU) { waterU.fogCol.value.copy(_fogT); waterU.fogD.value = R.scene.fog.density; waterU.storm.value = k; }
  if (stormU) stormU.fogCol.value.copy(_fogT);
  R.sun.intensity = 2.30 * (1 - 0.48 * k); R.hemi.intensity = 0.88 * (1 - 0.18 * k);
  // shadow frustum follows the camera (texel snapped); sun placed along its direction
  const s = R.sun, d = R.sunDir;
  if (R.q.shadow) {
    const texel = (R.q.shadowR * 2) / R.q.shadow, fwd = _v.set(0, 0, -1).applyQuaternion(R.camera.quaternion);
    const tx = Math.round((cam.x + fwd.x * 20) / texel) * texel, tz = Math.round((cam.z + fwd.z * 20) / texel) * texel, ty = Math.round(Math.max(0, cam.y - 20) / 4) * 4 * 0;
    s.target.position.set(tx, ty, tz); s.position.set(tx + d.x * 400, ty + d.y * 400, tz + d.z * 400); s.target.updateMatrixWorld(); s.updateMatrixWorld();
  } else { s.position.copy(cam).addScaledVector(d, 400); s.target.position.copy(cam); s.target.updateMatrixWorld(); }
  R.shake = Math.max(0, R.shake - dt * 2.2);
  updateFX(dt);
}

// dynamic world objects. Call once per frame after the sim step.
export function syncWorldProps(M, dt) {
  dt = dt == null ? R.dt : dt;
  if (!W_) return;
  syncProps(dt);
  updateDetail(DETAIL, R.time);
  updateCover();
  syncInteractables(M, dt);
  flushBeams();
}

// ---------------------------------------------------------------------------------------------
// FX: particles, tracers, flashes, pulses
function softTex(kind) {
  return canvasTex(64, 64, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    if (kind === "star") {
      x.translate(32, 32); const g = x.createRadialGradient(0, 0, 0, 0, 0, 30); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,0.45)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(-32, -32, 64, 64);
      x.fillStyle = "rgba(255,255,255,0.95)"; for (let i = 0; i < 2; i++) { x.rotate(i * Math.PI / 2); x.beginPath(); x.moveTo(-30, 0); x.lineTo(0, -3.5); x.lineTo(30, 0); x.lineTo(0, 3.5); x.fill(); }
      return;
    }
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 31);
    if (kind === "hard") { g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.75, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)"); }
    else { g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); }
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }, false);
}
const FIELDS = ["x", "y", "z", "vx", "vy", "vz", "age", "life", "s0", "s1", "r", "g", "b", "a", "grav", "drag"];
class Particles {
  constructor(cap, tex, additive, order, uScale) {
    this.cap = cap; this.n = 0; this.f = {}; for (const k of FIELDS) this.f[k] = new Float32Array(cap);
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale, map: { value: tex } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
      vertexShader: `attribute vec4 aCol; attribute float aSize; uniform float uScale; varying vec4 vCol; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 0.0, 220.0); vCol = aCol; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vCol; void main(){ vec4 t = texture2D(map, gl_PointCoord); float a = t.a * vCol.a; if (a < 0.004) discard; gl_FragColor = vec4(vCol.rgb, a); ${additive ? "gl_FragColor.rgb *= a;" : ""} gl_FragColor = linearToOutputTexel(gl_FragColor); }`
    });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.pts.renderOrder = order; fxGroup.add(this.pts);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag) {
    if (this.n >= this.cap) return; const i = this.n++, f = this.f;
    f.x[i] = x; f.y[i] = y; f.z[i] = z; f.vx[i] = vx; f.vy[i] = vy; f.vz[i] = vz; f.age[i] = 0; f.life[i] = life; f.s0[i] = s0; f.s1[i] = s1; f.r[i] = r; f.g[i] = g; f.b[i] = b; f.a[i] = a; f.grav[i] = grav || 0; f.drag[i] = drag || 0;
  }
  update(dt) {
    const f = this.f;
    for (let i = 0; i < this.n; i++) {
      f.age[i] += dt;
      if (f.age[i] >= f.life[i]) { const l = --this.n; if (i !== l) { for (const k of FIELDS) f[k][i] = f[k][l]; i--; } continue; }
      f.vy[i] -= f.grav[i] * dt; const dr = Math.exp(-f.drag[i] * dt); f.vx[i] *= dr; f.vy[i] *= dr; f.vz[i] *= dr;
      f.x[i] += f.vx[i] * dt; f.y[i] += f.vy[i] * dt; f.z[i] += f.vz[i] * dt;
    }
    for (let i = 0; i < this.n; i++) {
      const k = f.age[i] / f.life[i], fade = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88;
      this.pos[i * 3] = f.x[i]; this.pos[i * 3 + 1] = f.y[i]; this.pos[i * 3 + 2] = f.z[i];
      this.col[i * 4] = f.r[i]; this.col[i * 4 + 1] = f.g[i]; this.col[i * 4 + 2] = f.b[i]; this.col[i * 4 + 3] = f.a[i] * fade;
      this.size[i] = lerp(f.s0[i], f.s1[i], k);
    }
    this.geo.setDrawRange(0, this.n);
    for (const k of ["position", "aCol", "aSize"]) this.geo.attributes[k].needsUpdate = true;
  }
}
function initFX() {
  const uScale = particles.uScale = { value: 800 };
  particles.smoke = new Particles(1400, softTex("soft"), false, 5, uScale);
  particles.chips = new Particles(900, softTex("hard"), false, 6, uScale);
  particles.glow = new Particles(1200, softTex("soft"), true, 7, uScale);
  particles.star = new Particles(500, softTex("star"), true, 7, uScale);
  // tracers: camera-facing streak quads
  const cap = 96; fxState = { tracers: [], trCap: cap, flashes: [], pulses: [], light: new THREE.PointLight(0xffb070, 0, 22, 2), lightT: 0, lightI: 0 };
  fxState.trPos = new Float32Array(cap * 12); fxState.trCol = new Float32Array(cap * 16);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(fxState.trPos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("color", new THREE.BufferAttribute(fxState.trCol, 4).setUsage(THREE.DynamicDrawUsage));
  const ix = []; for (let i = 0; i < cap; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); g.setIndex(ix);
  fxState.trMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); fxState.trMesh.frustumCulled = false; fxState.trMesh.renderOrder = 7; fxGroup.add(fxState.trMesh);
  fxGroup.add(fxState.light);
  // pulses: expanding ring + rising column (elimination, chest open, explosion shock, level-ups)
  const rg = new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), cg = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true).translate(0, 0.5, 0), sg = new THREE.SphereGeometry(1, 18, 12);
  const colTex = canvasTex(8, 64, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.55, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,1)"); x.fillStyle = g; x.fillRect(0, 0, w, h); const g2 = x.createLinearGradient(0, 0, w, 0); }, false);
  for (let i = 0; i < 8; i++) {
    const mk = (geo, map) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, map: map || null, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    const ring = mk(rg), col = mk(cg, colTex), sph = mk(sg); ring.visible = col.visible = sph.visible = false; ring.renderOrder = col.renderOrder = sph.renderOrder = 7; fxGroup.add(ring, col, sph);
    fxState.pulses.push({ ring, col, sph, t: 1, life: 1, active: false, r: 1, h: 1, grow: 1, kind: "" });
  }
  // muzzle flash sprites live in the glow particle system
}
function firePulse(x, y, z, o) {
  const p = fxState.pulses.find((q) => !q.active) || fxState.pulses[0];
  Object.assign(p, { active: true, t: 0, life: o.life || 0.8, r: o.r || 2, h: o.h || 0, sr: o.sr || 0, x, y, z, c: new THREE.Color(o.color || 0xffffff), op: o.op || 0.6 });
  for (const m of [p.ring, p.col, p.sph]) { m.material.color.copy(p.c); m.position.set(x, y, z); }
  p.ring.visible = !!o.r; p.col.visible = !!o.h; p.sph.visible = !!o.sr;
}
function updatePulses(dt) {
  for (const p of fxState.pulses) {
    if (!p.active) continue;
    p.t += dt; const k = p.t / p.life; if (k >= 1) { p.active = false; p.ring.visible = p.col.visible = p.sph.visible = false; continue; }
    const e = 1 - Math.pow(1 - k, 3), fade = 1 - k;
    if (p.ring.visible) { p.ring.scale.setScalar(Math.max(0.05, p.r * e)); p.ring.material.opacity = p.op * fade; p.ring.position.y = p.y + 0.15; }
    if (p.col.visible) { p.col.scale.set(0.35 + 0.5 * (1 - fade), p.h, 0.35 + 0.5 * (1 - fade)); p.col.position.y = p.y + k * 2; p.col.material.opacity = p.op * 0.8 * fade; }
    if (p.sph.visible) { p.sph.scale.setScalar(Math.max(0.05, p.sr * e)); p.sph.material.opacity = p.op * fade * fade * fade; }
  }
}
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const SURF_FX = {
  grass: { c: [0.38, 0.62, 0.22], chips: [0.45, 0.35, 0.2], n: 6 }, dirt: { c: [0.62, 0.5, 0.34], chips: [0.5, 0.38, 0.24], n: 7 }, sand: { c: [0.9, 0.82, 0.58], chips: [0.88, 0.78, 0.52], n: 6 },
  rock: { c: [0.62, 0.6, 0.56], chips: [0.55, 0.53, 0.5], n: 6, spark: true }, asphalt: { c: [0.5, 0.5, 0.52], chips: [0.38, 0.38, 0.4], n: 5, spark: true }, concrete: { c: [0.72, 0.72, 0.72], chips: [0.6, 0.6, 0.6], n: 6, spark: true },
  brick: { c: [0.76, 0.4, 0.3], chips: [0.72, 0.32, 0.22], n: 7, spark: true }, wood: { c: [0.76, 0.58, 0.34], chips: [0.8, 0.6, 0.32], n: 8 }, metal: { c: [0.8, 0.8, 0.84], chips: [0.7, 0.72, 0.78], n: 3, spark: true, sparkN: 10 },
  roof: { c: [0.7, 0.7, 0.7], chips: [0.5, 0.5, 0.5], n: 5, spark: true }, water: { c: [0.85, 0.95, 1], splash: true }, glass: { c: [0.8, 0.95, 1], chips: [0.8, 0.95, 1], n: 6 }, body: { c: [1, 1, 1], soft: true }, shield: { c: [0.4, 0.8, 1], soft: true }
};
export function spawnFX(kind, o = {}) {
  if (!fxState) return;
  const x = o.x || 0, y = o.y || 0, z = o.z || 0, cam = R.camera.position, d2 = (x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2;
  if (d2 > 450 * 450 && kind !== "explosion") return;
  const { smoke, chips, glow, star } = particles;
  switch (kind) {
    case "muzzle": {
      const dx = o.dx || 0, dy = o.dy || 0, dz = o.dz || -1, big = o.big ? 1.6 : 1;
      glow.emit(x + dx * 0.15, y + dy * 0.15, z + dz * 0.15, 0, 0, 0, 0.055, 0.5 * big, 0.2, 1, 0.78, 0.35, 1, 0, 0);
      glow.emit(x + dx * 0.35, y + dy * 0.35, z + dz * 0.35, 0, 0, 0, 0.05, 0.28 * big, 0.1, 1, 0.95, 0.7, 1, 0, 0);
      star.emit(x + dx * 0.3, y + dy * 0.3, z + dz * 0.3, 0, 0, 0, 0.05, 0.9 * big, 0.5, 1, 0.9, 0.55, 0.9, 0, 0);
      for (let i = 0; i < 3; i++) glow.emit(x, y, z, dx * 9 + rnd(3), dy * 9 + rnd(3), dz * 9 + rnd(3), 0.12, 0.07, 0.03, 1, 0.75, 0.3, 1, 0, 2);
      smoke.emit(x + dx * 0.3, y + dy * 0.3, z + dz * 0.3, dx * 1.5 + rnd(0.3), dy * 1.5 + rnd(0.3) + 0.2, dz * 1.5 + rnd(0.3), 0.5, 0.12, 0.45, 0.85, 0.85, 0.85, 0.28, 0, 2);
      if (d2 < 60 * 60) { fxState.lightT = 0.06; fxState.lightI = 3.2; fxState.light.position.set(x + dx, y + dy, z + dz); fxState.light.color.setHex(0xffb870); }
      break;
    }
    case "tracer": {
      if (fxState.tracers.length >= fxState.trCap) fxState.tracers.shift();
      const x1 = o.x1, y1 = o.y1, z1 = o.z1, dx = x1 - x, dy = y1 - y, dz = z1 - z, len = Math.hypot(dx, dy, dz) || 1, speed = o.speed || 520;
      fxState.tracers.push({ x, y, z, dx: dx / len, dy: dy / len, dz: dz / len, len, t: 0, speed, tail: o.tail || 7, c: new THREE.Color(o.color || 0xfff1b8), w: o.w || 0.045 });
      break;
    }
    case "impact": {
      const S = SURF_FX[o.surf] || SURF_FX.dirt, nx = o.nx || 0, ny = o.ny == null ? 1 : o.ny, nz = o.nz || 0;
      if (S.splash) {
        for (let i = 0; i < 9; i++) smoke.emit(x, y + 0.05, z, rnd(1.6), 2.5 + Math.random() * 3, rnd(1.6), 0.6, 0.12, 0.3, 0.9, 0.97, 1, 0.8, 9, 0.5);
        firePulse(x, y, z, { r: 1.4, life: 0.5, color: 0xcff3ff, op: 0.5 });
        break;
      }
      if (S.soft) { for (let i = 0; i < 5; i++) star.emit(x + rnd(0.15), y + rnd(0.15), z + rnd(0.15), rnd(2) + nx, rnd(2) + ny * 1.5, rnd(2) + nz, 0.4, 0.3, 0.05, S.c[0], S.c[1], S.c[2], 1, 0, 3); glow.emit(x, y, z, 0, 0, 0, 0.15, 0.5, 0.2, S.c[0], S.c[1], S.c[2], 0.8, 0, 0); break; }
      for (let i = 0; i < (S.n || 5); i++) chips.emit(x, y, z, nx * 3 + rnd(2.4), ny * 3 + Math.random() * 2.5, nz * 3 + rnd(2.4), 0.5 + Math.random() * 0.3, 0.05 + Math.random() * 0.05, 0.03, S.chips[0], S.chips[1], S.chips[2], 1, 12, 0.5);
      for (let i = 0; i < 3; i++) smoke.emit(x, y, z, nx * 1.2 + rnd(0.7), ny * 1.2 + rnd(0.7) + 0.4, nz * 1.2 + rnd(0.7), 0.7, 0.18, 0.8, S.c[0], S.c[1], S.c[2], 0.45, -0.3, 1.5);
      if (S.spark) for (let i = 0; i < (S.sparkN || 5); i++) glow.emit(x, y, z, nx * 5 + rnd(4), ny * 5 + Math.random() * 4, nz * 5 + rnd(4), 0.25 + Math.random() * 0.15, 0.06, 0.02, 1, 0.8, 0.4, 1, 14, 0.8);
      glow.emit(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, 0, 0, 0, 0.07, 0.35, 0.1, 1, 0.9, 0.6, 0.8, 0, 0);
      break;
    }
    case "harvest": {
      const S = SURF_FX[o.mat] || SURF_FX.wood, big = o.big ? 2.2 : 1, nx = o.nx || 0, ny = o.ny == null ? 0.4 : o.ny, nz = o.nz || 0;
      const n = Math.round(9 * big);
      for (let i = 0; i < n; i++) chips.emit(x, y, z, nx * 2 + rnd(3.2 * big), ny * 2 + 1.5 + Math.random() * 3.5 * big, nz * 2 + rnd(3.2 * big), 0.7 + Math.random() * 0.4, 0.06 + Math.random() * 0.07, 0.04, S.chips[0], S.chips[1], S.chips[2], 1, 13, 0.4);
      for (let i = 0; i < 3 * big; i++) smoke.emit(x, y, z, rnd(1), 0.5 + Math.random(), rnd(1), 0.9, 0.2, 0.8, S.c[0], S.c[1], S.c[2], 0.35, 0, 1.5);
      if (o.mat === "metal") for (let i = 0; i < 8; i++) glow.emit(x, y, z, rnd(5), 1 + Math.random() * 5, rnd(5), 0.35, 0.07, 0.02, 1, 0.8, 0.4, 1, 12, 0.5);
      if (o.mat === "wood" && big > 1) for (let i = 0; i < 10; i++) chips.emit(x + rnd(1.2), y + 1 + Math.random() * 2, z + rnd(1.2), rnd(1.5), -0.5 - Math.random(), rnd(1.5), 1.1, 0.12, 0.1, 0.3 + Math.random() * 0.2, 0.7, 0.25, 1, 2.5, 0.8); // leaves
      if (o.crit) { star.emit(x, y, z, 0, 0.4, 0, 0.35, 1.0, 0.3, 1, 0.85, 0.25, 1, 0, 0); for (let i = 0; i < 4; i++) star.emit(x, y, z, rnd(2), rnd(2) + 1, rnd(2), 0.4, 0.4, 0.05, 1, 0.9, 0.3, 1, 0, 2); }
      break;
    }
    case "explosion": {
      const r = o.r || 6, k = r / 6;
      glow.emit(x, y + 0.5, z, 0, 0, 0, 0.2, 7 * k, 12 * k, 1, 0.85, 0.5, 1, 0, 0);
      for (let i = 0; i < 16; i++) glow.emit(x + rnd(1) * k, y + rnd(0.6) * k + 0.5, z + rnd(1) * k, rnd(5) * k, rnd(4) * k + 1.5, rnd(5) * k, 0.45 + Math.random() * 0.25, 3 * k, 6 * k, 1, 0.5 + Math.random() * 0.2, 0.15, 0.9, -0.5, 2);
      for (let i = 0; i < 20; i++) smoke.emit(x + rnd(1.5) * k, y + 0.5 + Math.random() * k, z + rnd(1.5) * k, rnd(5) * k, 1.5 + Math.random() * 4 * k, rnd(5) * k, 2.2 + Math.random() * 1.4, 2.4 * k, 6 * k, 0.28, 0.27, 0.27, 0.65, -0.6, 1.3);
      for (let i = 0; i < 26; i++) glow.emit(x, y + 0.5, z, rnd(16), 3 + Math.random() * 14, rnd(16), 0.6 + Math.random() * 0.5, 0.18, 0.04, 1, 0.75, 0.3, 1, 14, 0.4);
      for (let i = 0; i < 22; i++) chips.emit(x, y + 0.5, z, rnd(12), 4 + Math.random() * 10, rnd(12), 1.2 + Math.random() * 0.8, 0.14, 0.1, 0.35, 0.3, 0.26, 1, 18, 0.3);
      firePulse(x, y, z, { r: r * 1.6, sr: r * 0.9, life: 0.4, color: 0xff9a40, op: 0.35 });
      fxState.lightT = 0.35; fxState.lightI = 40; fxState.light.position.set(x, y + 2, z); fxState.light.color.setHex(0xffa060);
      if (d2 < 120 * 120) R.shake = Math.max(R.shake, clamp(1 - Math.sqrt(d2) / 120, 0.1, 1));
      break;
    }
    case "eliminate": {
      for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, sp = 0.6 + Math.random() * 1.4; star.emit(x + Math.cos(a) * 0.4, y + Math.random() * 1.6, z + Math.sin(a) * 0.4, Math.cos(a) * sp * 0.5, 1.2 + Math.random() * 3, Math.sin(a) * sp * 0.5, 1.0 + Math.random() * 0.8, 0.5 + Math.random() * 0.4, 0.05, 0.6 + Math.random() * 0.3, 0.9, 1, 1, -0.5, 0.6); }
      for (let i = 0; i < 8; i++) glow.emit(x + rnd(0.4), y + Math.random() * 1.6, z + rnd(0.4), rnd(0.4), 1 + Math.random() * 2, rnd(0.4), 0.9, 0.7, 0.2, 0.5, 0.9, 1, 0.55, 0, 1);
      firePulse(x, y, z, { r: 2.6, h: 14, life: 1.1, color: 0x9fe8ff, op: 0.55 });
      break;
    }
    case "glide": {
      const vx = o.vx || 0, vy = o.vy || 0, vz = o.vz || 0;
      smoke.emit(x + rnd(0.15), y + rnd(0.15), z + rnd(0.15), vx * 0.05, vy * 0.05, vz * 0.05, 1.1, 0.25, 0.9, 1, 1, 1, 0.3, 0, 1.2);
      break;
    }
    case "land": {
      const n = Math.round(14 * (o.power || 1)); const S = SURF_FX[o.surf] || SURF_FX.grass;
      for (let i = 0; i < n; i++) { const a = i / n * 6.283 + Math.random() * 0.3, sp = 2 + Math.random() * 3 * (o.power || 1); smoke.emit(x, y + 0.1, z, Math.cos(a) * sp, 0.3 + Math.random() * 0.6, Math.sin(a) * sp, 0.8 + Math.random() * 0.4, 0.25, 1.0, S.c[0] * 0.95 + 0.05, S.c[1] * 0.95 + 0.05, S.c[2] * 0.95 + 0.05, 0.5, 0, 2.2); }
      break;
    }
    case "chestOpen": case "jarOpen": {
      const jar = kind === "jarOpen";
      for (let i = 0; i < (jar ? 40 : 26); i++) star.emit(x + rnd(0.3), y + 0.5, z + rnd(0.3), rnd(3), 2 + Math.random() * 4, rnd(3), 0.9 + Math.random() * 0.6, 0.5, 0.08, 1, jar ? 0.7 : 0.82, jar ? 0.85 : 0.3, 1, 5, 0.7);
      glow.emit(x, y + 0.6, z, 0, 0, 0, 0.35, 1.5, 3.5, 1, 0.85, 0.4, 0.9, 0, 0);
      firePulse(x, y, z, { r: 2.2, h: 9, life: 0.9, color: jar ? 0xffa6e8 : 0xffd34a, op: 0.6 });
      fxState.lightT = 0.4; fxState.lightI = 6; fxState.light.position.set(x, y + 1.2, z); fxState.light.color.setHex(0xffd070);
      break;
    }
    case "pickup": { for (let i = 0; i < 6; i++) star.emit(x + rnd(0.3), y + 0.3, z + rnd(0.3), rnd(1), 1.2 + Math.random(), rnd(1), 0.6, 0.3, 0.05, o.r == null ? 1 : o.r, o.g == null ? 1 : o.g, o.b == null ? 1 : o.b, 1, 0, 1); break; }
    case "heal": { for (let i = 0; i < 12; i++) star.emit(x + rnd(0.5), y + Math.random() * 1.5, z + rnd(0.5), rnd(0.3), 1.2 + Math.random() * 1.5, rnd(0.3), 0.9, 0.35, 0.05, o.shield ? 0.4 : 0.4, o.shield ? 0.75 : 1, o.shield ? 1 : 0.5, 1, 0, 0.6); break; }
    case "buildPuff": { const S = SURF_FX[o.mat] || SURF_FX.wood; for (let i = 0; i < 5; i++) smoke.emit(x + rnd(1.4), y, z + rnd(1.4), rnd(1.2), 0.4 + Math.random() * 0.5, rnd(1.2), 0.6, 0.3, 0.9, 0.9 * 0.5 + S.c[0] * 0.5, 0.9 * 0.5 + S.c[1] * 0.5, 0.9 * 0.5 + S.c[2] * 0.5, 0.35, 0, 2); glow.emit(x, y + 0.5, z, 0, 0, 0, 0.2, 1.4, 2.6, 0.5, 0.8, 1, 0.35, 0, 0); break; }
    case "buildBreak": {
      const S = SURF_FX[o.mat] || SURF_FX.wood;
      for (let i = 0; i < 22; i++) chips.emit(x + rnd(1.5), y + rnd(1.2), z + rnd(1.5), rnd(4), 1.5 + Math.random() * 4, rnd(4), 0.8 + Math.random() * 0.6, 0.1 + Math.random() * 0.1, 0.06, S.chips[0], S.chips[1], S.chips[2], 1, 13, 0.4);
      for (let i = 0; i < 8; i++) smoke.emit(x + rnd(1.5), y + rnd(1), z + rnd(1.5), rnd(2), 0.6 + Math.random(), rnd(2), 1.1, 0.5, 1.9, S.c[0] * 0.7 + 0.2, S.c[1] * 0.7 + 0.2, S.c[2] * 0.7 + 0.2, 0.45, 0, 1.6);
      if (o.mat === "metal") for (let i = 0; i < 10; i++) glow.emit(x, y, z, rnd(6), 1 + Math.random() * 5, rnd(6), 0.4, 0.07, 0.02, 1, 0.8, 0.4, 1, 12, 0.5);
      break;
    }
    default: break;
  }
}
const _tr = new THREE.Vector3(), _sd = new THREE.Vector3();
function updateFX(dt) {
  if (!fxState) return;
  for (const k of ["smoke", "chips", "glow", "star"]) particles[k].update(dt);
  updatePulses(dt);
  // muzzle/explosion light
  const L = fxState.light; if (fxState.lightT > 0) { fxState.lightT -= dt; L.intensity = fxState.lightI * Math.max(0, fxState.lightT > 0 ? Math.min(1, fxState.lightT / 0.15) : 0); } else L.intensity = 0;
  // tracers
  const cam = R.camera.position, T = fxState.tracers; let n = 0;
  for (let i = T.length - 1; i >= 0; i--) if (T[i].t * T[i].speed > T[i].len + T[i].tail) T.splice(i, 1);
  for (const tr of T) {
    tr.t += dt; const head = Math.min(tr.t * tr.speed, tr.len), tail = Math.max(0, tr.t * tr.speed - tr.tail);
    if (head <= tail) continue;
    const hx = tr.x + tr.dx * head, hy = tr.y + tr.dy * head, hz = tr.z + tr.dz * head, tx = tr.x + tr.dx * tail, ty = tr.y + tr.dy * tail, tz = tr.z + tr.dz * tail;
    _tr.set(hx - cam.x, hy - cam.y, hz - cam.z); _sd.set(tr.dx, tr.dy, tr.dz).cross(_tr).normalize().multiplyScalar(tr.w * (0.6 + 0.4 * Math.min(1, _tr.length() / 20)) + _tr.length() * 0.0009);
    const P = fxState.trPos, Cc = fxState.trCol, o = n * 12, co = n * 16;
    P[o] = tx - _sd.x; P[o + 1] = ty - _sd.y; P[o + 2] = tz - _sd.z; P[o + 3] = tx + _sd.x; P[o + 4] = ty + _sd.y; P[o + 5] = tz + _sd.z;
    P[o + 6] = hx + _sd.x; P[o + 7] = hy + _sd.y; P[o + 8] = hz + _sd.z; P[o + 9] = hx - _sd.x; P[o + 10] = hy - _sd.y; P[o + 11] = hz - _sd.z;
    for (let v = 0; v < 4; v++) { const a = v < 2 ? 0.0 : 1.0; Cc[co + v * 4] = tr.c.r * a; Cc[co + v * 4 + 1] = tr.c.g * a; Cc[co + v * 4 + 2] = tr.c.b * a; Cc[co + v * 4 + 3] = a; }
    n++;
  }
  fxState.trMesh.geometry.setDrawRange(0, n * 6); fxState.trMesh.geometry.attributes.position.needsUpdate = true; fxState.trMesh.geometry.attributes.color.needsUpdate = true;
  fxState.trMesh.visible = n > 0;
}

// ---------------------------------------------------------------------------------------------
export function renderFrame() {
  const cp = R.camera.position;
  let sx = 0, sy = 0, sz = 0;
  if (R.shake > 0.001) { const s = R.shake * 0.12; sx = rnd(s); sy = rnd(s); sz = rnd(s); cp.x += sx; cp.y += sy; cp.z += sz; }
  R.renderer.render(R.scene, R.camera);
  cp.x -= sx; cp.y -= sy; cp.z -= sz;
  const inf = R.renderer.info.render; R.info.calls = inf.calls; R.info.triangles = inf.triangles;
}

export function disposeWorldScene() {
  const kill = (grp) => { if (!grp) return; grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const m of Array.isArray(o.material) ? o.material : [o.material]) { for (const k of ["map"]) if (m[k]) m[k].dispose(); m.dispose(); } } if (o.dispose && o.isInstancedMesh) o.dispose(); }); while (grp.children.length) grp.remove(grp.children[0]); };
  kill(worldGroup); kill(dynGroup); DETAIL = null; cloudMesh = null; if (detailTex) { detailTex.dispose(); detailTex = null; }
  for (const k in PROP) delete PROP[k];
  COVER.mesh = null; if (R.stormMesh) fxGroup.remove(R.stormMesh); if (R.nextRing) fxGroup.remove(R.nextRing);
  BK.buckets.clear(); BK.recs.clear(); INTER.chests = INTER.jars = null; beamMesh = null; padTex = null; R.padGlow = null; W_ = null; terrainMeshes = [];
  if (fxState) { fxState.tracers.length = 0; for (const k of ["smoke", "chips", "glow", "star"]) particles[k].n = 0; for (const p of fxState.pulses) { p.active = false; p.ring.visible = p.col.visible = p.sph.visible = false; } }
  for (const k in ghosts) { fxGroup.remove(ghosts[k]); delete ghosts[k]; }
  R.stormMesh = null; R.stormK = 0;
}
