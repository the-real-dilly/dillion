// DILLY NITE - view layer: renderer, bright stylised island (terrain, sea, sky, buildings, props), builds,
// the Brine Storm wall, loot beams and all particle FX. No post-processing: everything is merged / instanced
// so a busy view stays well under ~250 draw calls.
import * as THREE from "three";
import { mergeBufferGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";
import { HALF, SEA, GRID, GRID_H, POIS, RARITIES, HEALS, MATS } from "./data.js?v=20261211164850";
import { terrainH, surfaceAt, poiAt } from "./world.js?v=20261211164850";
import { makeBuildMesh, makeBuildGhost, makeChestMesh, makeLlamaMesh, makeSupplyDropMesh, makeLootMesh } from "./actors.js?v=20261211164850";
import { clamp, lerp, mulberry32 } from "./util.js?v=20261211164850";
import { biomeAt, riverRd } from "./mapgen.js?v=20261211164850";
import { paintGround, buildDetail, updateDetail, buildRoadRibbons } from "./detail.js?v=20261211164850";

if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

// ---- global look --------------------------------------------------------------------------------
// Custom filmic curve (ACES fit + a little saturation) used by every material, and an aerial-perspective fog that
// starts ~40 m out and is mixed in display space so the hex fog colour is exactly the horizon colour of the sky.
const TONE_SAT = 1.08;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  "vec3 CustomToneMapping( vec3 color ) { return color; }",
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    vec3 t = clamp( ( color * ( 2.51 * color + 0.03 ) ) / ( color * ( 2.43 * color + 0.59 ) + 0.14 ), 0.0, 1.0 );
    float l = dot( t, vec3( 0.2126, 0.7152, 0.0722 ) );
    return clamp( mix( vec3( l ), t, ${TONE_SAT.toFixed(3)} ), 0.0, 1.0 );
  }`);
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogD = max( vFogDepth - 90.0, 0.0 );
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogD * fogD );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, linearToOutputTexel( vec4( fogColor, 1.0 ) ).rgb, fogFactor );
#endif`;

export const R = { quality: "high", time: 0, dt: 0.016, shake: 0, stormInside: false, stormDist: 1e9, stormK: 0, info: { calls: 0, triangles: 0 } };

const QUALITY = {
  high: { cell: 5, chunks: 8, shadow: 2048, shadowR: 70, far: 3200, pr: 1.5, decor: 1, aa: true, fog: 0.00017, post: true, grass: { cap: 4400, rad: 36, cell: 0.9 }, treeNear: 165, propFar: 900, clouds: 30 },
  low: { cell: 8, chunks: 6, shadow: 0, shadowR: 60, far: 2400, pr: 1, decor: 0.35, aa: false, fog: 0.00026, post: false, grass: { cap: 1300, rad: 22, cell: 1.35 }, treeNear: 100, propFar: 520, clouds: 16 }
};
const FOG_HEX = 0xb3daff, FOG_STORM = 0x3aa58f;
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

// ---- materials: soft three-band toon ramp shared by every world material (matches the toon characters) ------
let TOON_GRAD = null;
function toonGradient() {
  if (TOON_GRAD) return TOON_GRAD;
  const n = 64, d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const c = (i + 0.5) / n, v = smooth(0.465, 0.495, c) * 0.62 + smooth(0.6, 0.64, c) * 0.38, b = Math.round(v * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = b; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return (TOON_GRAD = t);
}
const WIND = { value: 0 };
const NOT_TOON = new Set(["roughness", "metalness", "envMapIntensity", "flatShading"]);
// o: material params; f: { tint: instanceColor only recolours tint=1 vertices, wind: sway amplitude, rim: rim light }
function toonMat(o = {}, f = {}) {
  const p = { vertexColors: true, gradientMap: toonGradient() };
  for (const k in o) if (!NOT_TOON.has(k)) p[k] = o[k];
  const m = new THREE.MeshToonMaterial(p);
  const rim = f.rim == null ? 0.16 : f.rim;
  if (!f.tint && !f.wind && !rim && !f.up) return m;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    let v = sh.vertexShader, fr = sh.fragmentShader;
    if (f.tint) v = "attribute float tint;\n" + v.replace("#include <color_vertex>", "vColor = color.xyz;\n#ifdef USE_INSTANCING_COLOR\n vColor = mix(color.xyz, color.xyz * instanceColor.xyz, tint);\n#endif");
    if (f.wind) {
      v = "uniform float uWind;\n" + v.replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
        float wph = instanceMatrix[3].x * 0.071 + instanceMatrix[3].z * 0.053;
        #else
        float wph = 0.0;
        #endif
        float wk = max(position.y - ${(f.windBase || 1.5).toFixed(2)}, 0.0) * ${f.wind.toFixed(4)};
        float gust = 0.65 + 0.35 * sin(uWind * 0.37 + wph * 0.5);
        transformed.x += (sin(uWind * 1.7 + wph) * 0.8 + sin(uWind * 3.1 + wph * 2.3 + position.z) * 0.2) * wk * gust;
        transformed.z += (cos(uWind * 1.3 + wph * 1.4) * 0.6 + sin(uWind * 2.7 + position.x) * 0.2) * wk * gust;`);
    }
    if (f.up) fr = fr.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n normal = normalize(vNormal);");
    if (rim) fr = fr.replace("#include <opaque_fragment>", `{ float rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal) , 0.0, 1.0), 3.0); outgoingLight += diffuseColor.rgb * rimF * ${rim.toFixed(3)}; }
      #include <opaque_fragment>`).replace("#include <output_fragment>", `{ float rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal) , 0.0, 1.0), 3.0); outgoingLight += diffuseColor.rgb * rimF * ${rim.toFixed(3)}; }
      #include <output_fragment>`);
    sh.vertexShader = v; sh.fragmentShader = fr;
  };
  m.customProgramCacheKey = () => "dn-toon" + (f.tint ? "t" : "") + (f.up ? "u" : "") + (f.wind ? "w" + f.wind + "_" + (f.windBase || 1.5) : "") + "r" + rim;
  return m;
}
const tintMat = (o) => toonMat(o, { tint: true });
const stdMat = (o) => toonMat(o);

// ---------------------------------------------------------------------------------------------
// renderer / scene / lights
let skyU, waterU, stormU, beamU, padTex, particles = {}, fxState = null;
let worldGroup, dynGroup, fxGroup;
const _v = new THREE.Vector3();

export function createRenderer(canvas, quality = "high") {
  const q = QUALITY[quality] || QUALITY.high; R.quality = QUALITY[quality] ? quality : "high"; R.q = q;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.aa, powerPreference: "high-performance", alpha: false });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = q.shadow > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(FOG_HEX, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, q.far);
  scene.fog = new THREE.FogExp2(FOG_HEX, q.fog);
  // warm afternoon: golden sun, blue sky fill and a green ground bounce (shadowed sides read cool, never black)
  const hemi = new THREE.HemisphereLight(0x86b2ff, 0x5f7c46, 0.66);
  const sun = new THREE.DirectionalLight(0xffefd2, 1.5);
  sun.castShadow = q.shadow > 0;
  if (q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    Object.assign(sun.shadow.camera, { left: -q.shadowR, right: q.shadowR, top: q.shadowR, bottom: -q.shadowR, near: 1, far: 1200 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.08; sun.shadow.radius = 2;
  }
  const el = 46 * Math.PI / 180, az = 220 * Math.PI / 180;
  R.sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
  scene.add(hemi, sun, sun.target);
  Object.assign(R, { renderer, scene, camera, hemi, sun, canvas, fogBase: q.fog, fogCol: C(FOG_HEX), fogColStorm: C(FOG_STORM), sunI: sun.intensity, hemiI: hemi.intensity });
  worldGroup = new THREE.Group(); dynGroup = new THREE.Group(); fxGroup = new THREE.Group();
  scene.add(worldGroup, dynGroup, fxGroup);
  makeSky(); makeClouds(); initFX(); makeEnvMap();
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
  if (POST.rt) sizePost();
}
export function setQuality(level) { // lightweight runtime switch (shadows / pixel ratio / fog / post); terrain & decor resolution is fixed at build time
  const q = QUALITY[level]; if (!q) return;
  const keep = R.q; R.quality = level;
  // geometry-resolution keys stay as built; only the cheap runtime toggles follow the new preset
  R.q = Object.assign({}, keep, { shadow: q.shadow, shadowR: q.shadowR, pr: q.pr, fog: q.fog, post: q.post, far: q.far });
  R.renderer.shadowMap.enabled = q.shadow > 0; R.sun.castShadow = q.shadow > 0;
  if (q.shadow) { R.sun.shadow.mapSize.set(q.shadow, q.shadow); if (R.sun.shadow.map) { R.sun.shadow.map.dispose(); R.sun.shadow.map = null; } }
  R.camera.far = q.far; R.camera.updateProjectionMatrix(); R.fogBase = q.fog; resize();
}

// procedural sky environment (PMREM) so the few glossy (non-toon) parts reflect a bright sky instead of black
function makeEnvMap() {
  try {
    const es = new THREE.Scene(), g = new THREE.SphereGeometry(50, 24, 12), pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(), top = C(0x3d86e6), mid = C(0xa9d4f5), gnd = C(0x6f8a4a);
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 50; if (y > 0) c.copy(mid).lerp(top, Math.pow(y, 0.6)); else c.copy(mid).lerp(gnd, Math.min(1, -y * 3)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sunM = new THREE.Mesh(new THREE.SphereGeometry(6, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.2, 4.6) })); sunM.position.copy(R.sunDir).multiplyScalar(42); es.add(sunM);
    const pm = new THREE.PMREMGenerator(R.renderer); R.envRT = pm.fromScene(es, 0.02); R.scene.environment = R.envRT.texture; pm.dispose(); g.dispose();
  } catch (e) { /* env map is cosmetic */ }
}

// ---------------------------------------------------------------------------------------------
// sky: deep zenith -> soft horizon (= fog colour), sun disc + glow, stylised cel-banded cloud layer near the horizon.
// Drawn at the far plane only where nothing else was rendered.
function makeSky() {
  skyU = { top: { value: C(0x2b6fdc) }, mid: { value: C(0x5fa8f0) }, fogCol: { value: R.fogCol }, sunDir: { value: R.sunDir.clone() }, sunCol: { value: C(0xfff1cf) }, time: { value: 0 }, storm: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    vertexShader: "varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p; gl_Position.z = p.w; }",
    fragmentShader: `uniform vec3 top, mid, fogCol, sunDir, sunCol; uniform float time, storm; varying vec3 vD;` + GLSL_COMMON + `
      void main(){
        vec3 d = normalize(vD); float h = d.y;
        float s = max(dot(d, sunDir), 0.0);
        vec3 c = mix(mid, top, smoothstep(0.04, 0.62, h));
        c = mix(fogCol, c, smoothstep(-0.02, 0.2, h));
        c += sunCol * (pow(s, 5.0) * 0.14 + pow(s, 48.0) * 0.4 + pow(s, 600.0) * 0.9);
        if (h > 0.0) {
          // flat cloud deck seen in perspective: banded cel puffs, lit from the sun side, lavender undersides
          vec2 uv = d.xz / (h + 0.09) * 0.55 + vec2(time * 0.003, time * 0.0012);
          float n = fbm(uv * 1.6) * 0.75 + fbm(uv * 4.2 + 3.7) * 0.25;
          float lowSky = 1.0 - smoothstep(0.08, 0.5, h);
          float th = mix(0.66, 0.58, lowSky);
          float cov = smoothstep(th, th + 0.015, n) * smoothstep(0.0, 0.035, h);
          vec2 so = normalize(sunDir.xz + 1e-4) * 0.05;
          float n2 = fbm((uv - so) * 1.6) * 0.75 + fbm((uv - so) * 4.2 + 3.7) * 0.25;
          float lit = smoothstep(-0.01, 0.01, n - n2 + 0.012);
          vec3 cl = mix(vec3(0.62, 0.68, 0.92), vec3(1.0, 0.98, 0.95), lit);
          cl = mix(cl, vec3(1.0, 1.0, 1.0), smoothstep(th + 0.06, th + 0.07, n) * 0.5);
          cl += sunCol * pow(s, 10.0) * 0.25;
          c = mix(c, cl, cov * 0.96);
          // thin high streaks
        }
        c = mix(c, vec3(0.05, 0.36, 0.3), storm * 0.6);
        gl_FragColor = linearToOutputTexel(vec4(c, 1.0));
        float haze = 1.0 - smoothstep(-0.015, 0.07, h);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(fogCol, 1.0)).rgb, haze);
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
  sky.frustumCulled = false; sky.renderOrder = 100; R.scene.add(sky); R.sky = sky;
}
// big toon-shaded cumulus puffs floating around (and a few over) the island: one instanced draw
function makeClouds() {
  const n = R.q.clouds; if (!n) return;
  const rng = mulberry32(0xc10d5);
  const geo = puff(1, 1, 0, 0, 0, 3, 0.05);
  const cnt = []; let tot = 0;
  for (let i = 0; i < n; i++) { const k = 6 + Math.floor(rng() * 7); cnt.push(k); tot += k; }
  const m = new THREE.InstancedMesh(geo, toonMat({ vertexColors: false, color: 0xffffff, emissive: 0x9fb0dc, emissiveIntensity: 0.62 }, { rim: 0.3 }), tot);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const over = i % 6 === 0, a = rng() * Math.PI * 2, r = over ? 420 + rng() * 250 : 780 + rng() * 900;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = over ? 300 + rng() * 60 : 210 + rng() * 170, S = (over ? 20 : 30) + rng() * 26, ya = rng() * Math.PI;
    for (let k = 0; k < cnt[i]; k++) {
      const t = (k / (cnt[i] - 1) - 0.5) * 2, lx = t * S * 1.4 + (rng() - 0.5) * S * 0.4, lz = (rng() - 0.5) * S * 0.9;
      const s = S * (0.45 + 0.45 * (1 - Math.abs(t)) + rng() * 0.25), ly = s * 0.25 + (1 - Math.abs(t)) * S * 0.15;
      const x = cx + Math.cos(ya) * lx - Math.sin(ya) * lz, z = cz + Math.sin(ya) * lx + Math.cos(ya) * lz;
      _m.compose(_p.set(x, cy + ly, z), _q.setFromAxisAngle(Y_AXIS, rng() * 6), _s.set(s, s * 0.7, s)); m.setMatrixAt(j++, _m);
    }
  }
  m.frustumCulled = false; m.renderOrder = 1; R.clouds = m; R.scene.add(m);
}

// ---- post (high): scene -> MSAA target, soft bloom from the bright parts (sun, glass, beams, FX), vignette ------
const POST = { rt: null };
function postMat(frag, uniforms) {
  return new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: "varying vec2 vUv;\n" + frag });
}
function initPost() {
  const gl2 = R.renderer.capabilities.isWebGL2;
  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: gl2 ? 4 : 0, stencilBuffer: true }); // stencil => 24-bit depth (16-bit z-fights at range)
  // flagged as an XR target so materials write display-encoded colour exactly as they do to the canvas (identical look to low)
  rt.texture.encoding = THREE.sRGBEncoding; rt.isXRRenderTarget = true; rt.texture.generateMipmaps = false;
  const mk = () => { const t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); t.texture.generateMipmaps = false; return t; };
  POST.rt = rt; POST.a = mk(); POST.b = mk(); POST.c = mk(); POST.d = mk();
  POST.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  POST.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); POST.quad.frustumCulled = false; POST.scene = new THREE.Scene(); POST.scene.add(POST.quad);
  POST.bright = postMat(`uniform sampler2D src; uniform vec2 px; void main(){ vec3 c = (texture2D(src, vUv + px * vec2(-1.0, -1.0)).rgb + texture2D(src, vUv + px * vec2(1.0, -1.0)).rgb + texture2D(src, vUv + px * vec2(-1.0, 1.0)).rgb + texture2D(src, vUv + px * vec2(1.0, 1.0)).rgb) * 0.25;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(c * smoothstep(0.86, 0.98, l), 1.0); }`, { src: { value: null }, px: { value: new THREE.Vector2() } });
  POST.down = postMat(`uniform sampler2D src; uniform vec2 px; void main(){ gl_FragColor = vec4((texture2D(src, vUv + px * vec2(-1.0, -1.0)).rgb + texture2D(src, vUv + px * vec2(1.0, -1.0)).rgb + texture2D(src, vUv + px * vec2(-1.0, 1.0)).rgb + texture2D(src, vUv + px * vec2(1.0, 1.0)).rgb) * 0.25, 1.0); }`, { src: { value: null }, px: { value: new THREE.Vector2() } });
  POST.blur = postMat(`uniform sampler2D src; uniform vec2 dir; void main(){ vec3 c = texture2D(src, vUv).rgb * 0.227;
    c += (texture2D(src, vUv + dir * 1.385).rgb + texture2D(src, vUv - dir * 1.385).rgb) * 0.316; c += (texture2D(src, vUv + dir * 3.231).rgb + texture2D(src, vUv - dir * 3.231).rgb) * 0.070; gl_FragColor = vec4(c, 1.0); }`, { src: { value: null }, dir: { value: new THREE.Vector2() } });
  POST.comp = postMat(`uniform sampler2D src, b1, b2; uniform float k1, k2; void main(){ vec3 c = texture2D(src, vUv).rgb;
    vec3 b = texture2D(b1, vUv).rgb * k1 + texture2D(b2, vUv).rgb * k2; c = c + b * (1.0 - c * 0.5);
    vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.32; gl_FragColor = vec4(c, 1.0); }`, { src: { value: null }, b1: { value: null }, b2: { value: null }, k1: { value: 0.5 }, k2: { value: 0.4 } });
  sizePost();
}
function sizePost() {
  const v = R.renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(4, v.x), h = Math.max(4, v.y);
  // allocate the multisampled buffers with a plain RGBA8 format, then flip the encoding flag that makes materials
  // write display-encoded colour (setting it before allocation would give an sRGB renderbuffer that cannot be blitted)
  POST.rt.texture.encoding = THREE.LinearEncoding; POST.rt.setSize(w, h);
  const prev = R.renderer.getRenderTarget(); R.renderer.setRenderTarget(POST.rt); R.renderer.setRenderTarget(prev);
  POST.rt.texture.encoding = THREE.sRGBEncoding;
  POST.a.setSize(w >> 2, h >> 2); POST.b.setSize(w >> 2, h >> 2); POST.c.setSize(w >> 3, h >> 3); POST.d.setSize(w >> 3, h >> 3);
}
function postPass(mat, target) { POST.quad.material = mat; R.renderer.setRenderTarget(target); R.renderer.render(POST.scene, POST.cam); }
function renderPost() {
  const r = R.renderer, A = POST.a, B = POST.b, Cc = POST.c, D = POST.d;
  r.setRenderTarget(POST.rt); r.render(R.scene, R.camera);
  POST.bright.uniforms.src.value = POST.rt.texture; POST.bright.uniforms.px.value.set(1.5 / POST.rt.width, 1.5 / POST.rt.height); postPass(POST.bright, A);
  const bl = POST.blur.uniforms;
  bl.src.value = A.texture; bl.dir.value.set(1 / A.width, 0); postPass(POST.blur, B); bl.src.value = B.texture; bl.dir.value.set(0, 1 / A.height); postPass(POST.blur, A);
  POST.down.uniforms.src.value = A.texture; POST.down.uniforms.px.value.set(0.5 / A.width, 0.5 / A.height); postPass(POST.down, Cc);
  bl.src.value = Cc.texture; bl.dir.value.set(1.5 / Cc.width, 0); postPass(POST.blur, D); bl.src.value = D.texture; bl.dir.value.set(0, 1.5 / Cc.height); postPass(POST.blur, Cc);
  const cu = POST.comp.uniforms; cu.src.value = POST.rt.texture; cu.b1.value = A.texture; cu.b2.value = Cc.texture; postPass(POST.comp, null);
}

// ---------------------------------------------------------------------------------------------
// island scene
let W_ = null, terrainMeshes = [], bakedParts = [];
export function buildIslandScene(W) {
  W_ = W; R.W = W;
  const T = R.buildTimes = {}; let t0 = performance.now();
  const step = (k, f) => { f(W); const t = performance.now(); T[k] = Math.round(t - t0); t0 = t; };
  step("terrain", buildTerrainAndSea);
  step("buildings", buildBuildings);
  step("props", buildProps);
  step("decor", buildDecor);
  step("inter", buildInteractables);
  step("pads", buildLaunchPads);
  step("detail", buildMapDetail);
  initBuilds();
  initCover();
  initStorm();
  R.sun.castShadow = R.q.shadow > 0;
  return R;
}

let DETAIL = null, detailTex = null;
function buildMapDetail(W) {
  DETAIL = buildDetail(W, worldGroup, { hiShadow: R.q.shadow > 0, stdMat, H: (x, z) => terrainH(W, x, z) });
  R.decoTris = DETAIL.decoTris;
  if (R.terrainGrid) DETAIL.roads = buildRoadRibbons(W, worldGroup, { Hm: terrainMeshH, mat: roadMat() });
}
// height of the rendered (LOD0) terrain surface: same triangle split as the chunk index buffers
function terrainMeshH(x, z) {
  const { N, cell, Hs } = R.terrainGrid, fx0 = (x + EXT) / cell, fz0 = (z + EXT) / cell;
  const i = clamp(Math.floor(fx0), 0, N - 2), j = clamp(Math.floor(fz0), 0, N - 2), fx = clamp(fx0 - i, 0, 1), fz = clamp(fz0 - j, 0, 1);
  const a = Hs[j * N + i], b = Hs[j * N + i + 1], d = Hs[(j + 1) * N + i], c = Hs[(j + 1) * N + i + 1];
  return fx + fz <= 1 ? a + (b - a) * fx + (d - a) * fz : c + (d - c) * (1 - fx) + (b - c) * (1 - fz);
}
// asphalt / dirt with anti-aliased markings; lifted a little more with distance so coarser terrain LODs never swallow it
function roadMat() {
  const m = toonMat({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, { rim: 0 });
  m.extensions = { derivatives: true };
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = "attribute vec2 rinfo; varying vec2 vRu; varying vec2 vRi; varying vec3 vRw;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vRu = uv; vRi = rinfo; vRw = transformed;
      { vec3 wc = cameraPosition - transformed; transformed.y += clamp(length(wc) * 0.0035 - 0.4, 0.0, 2.5); }`);
    sh.fragmentShader = "varying vec2 vRu; varying vec2 vRi; varying vec3 vRw;\n" + GLSL_COMMON + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      float u = vRu.x, au = abs(u), v = vRu.y, hw = vRi.x, kind = vRi.y;
      float px = max(fwidth(u), 0.004), pv = max(fwidth(v), 0.004);
      vec3 c;
      if (kind < 0.5) {
        // dirt track: warm packed earth, two darker wheel ruts, a faint grassy crown
        c = vec3(0.50, 0.34, 0.17) * (0.9 + 0.2 * vn(vRw.xz * 0.7));
        float rut = 1.0 - smoothstep(0.25, 0.55, abs(au - hw * 0.5));
        c *= 1.0 - 0.18 * rut;
        c = mix(c, vec3(0.16, 0.36, 0.12), (1.0 - smoothstep(0.15, 0.45, au)) * 0.5 * smoothstep(0.3, 0.7, vn(vRw.xz * 0.5)));
        c = mix(c, c * 0.8, smoothstep(hw - 0.5, hw, au));
      } else {
        // asphalt with speckle, patches and painted lines
        float sp = vn(vRw.xz * 3.1), pt = smoothstep(0.62, 0.66, fbm(vRw.xz * 0.06));
        c = vec3(0.058, 0.064, 0.078) * (0.92 + 0.16 * sp) * (1.0 - 0.12 * pt);
        float mk = 1.0 - smoothstep(0.12, 0.45, px); // markings fade out before they alias
        c = mix(c, vec3(0.2, 0.2, 0.21), smoothstep(hw - 0.35 - px, hw - 0.35, au) * mk); // kerb strip
        float line = 0.0, yel = 0.0;
        if (kind > 1.5 && kind < 2.5) {
          float ew = hw - 0.75; line = smoothstep(0.1 + px, 0.1, abs(au - ew));
          yel = (1.0 - smoothstep(0.08, 0.08 + px, abs(u))) * step(fract(v / 7.0), 0.55);
        } else if (kind > 2.5) {
          line = (1.0 - smoothstep(0.07, 0.07 + px, abs(u))) * step(fract(v / 4.4), 0.5);
        } else {
          line = smoothstep(0.08 + px, 0.08, abs(au - (hw - 0.6))) * 0.8;
        }
        c = mix(c, vec3(0.85, 0.86, 0.84), line * mk);
        c = mix(c, vec3(0.95, 0.72, 0.12), yel * mk);
      }
      diffuseColor.rgb = c;`);
  };
  m.customProgramCacheKey = () => "dn-road1";
  return m;
}
// ---- terrain ----------------------------------------------------------------------------------
// painted look: vertex colours carry the biome palette, aMask = (rock, sand, grass) weights drive the shader detail
// (painterly grass blotches + strokes, rock strata on cliffs, sand ripples); chunked with 2-3 index LODs + skirts.
const PAL = {
  g1: C(0x2f7a3a), g2: C(0x3b883d), g3: C(0x266a3a), g4: C(0x468f40), dry: C(0x7c8f40), forest: C(0x2c6128), needle: C(0x3d5e28), autumnG: C(0x6c8a38), autumnL: C(0xb0742a),
  scrub: C(0xa49752), farm: C(0x67983c), snow: C(0xeef4fa), snowSh: C(0xc6d6ea), pave: C(0x9a9184), gravel: C(0x8a8170), path: C(0xc7ab78),
  sand: C(0xf0dca0), sandWet: C(0xcfb67c), under: C(0xd8c48e), rock1: C(0x9c8c78), rock2: C(0x7b6c5d), rockHi: C(0x8e8a84)
};
const SKIRT = 5;
function buildTerrainAndSea(W) {
  const q = R.q, cell = q.cell, N = Math.round(EXT * 2 / cell) + 1, NC = q.chunks, CH = (N - 1) / NC;
  const Hs = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) Hs[j * N + i] = terrainH(W, i * cell - EXT, j * cell - EXT);
  const tmp = new THREE.Color(), bw = {};
  const cols = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), msk = new Float32Array(N * N * 3);
  const paved = POIS.filter((p) => ["tilted", "retail", "dusty", "tomato", "greasy"].includes(p.id));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = i * cell - EXT, z = j * cell - EXT, h = Hs[k];
    const hl = Hs[j * N + Math.max(0, i - 1)], hr = Hs[j * N + Math.min(N - 1, i + 1)], hd = Hs[Math.max(0, j - 1) * N + i], hu = Hs[Math.min(N - 1, j + 1) * N + i];
    const nx = (hl - hr) / (2 * cell), nz = (hd - hu) / (2 * cell), nl = Math.hypot(nx, 1, nz); nor[k * 3] = nx / nl; nor[k * 3 + 1] = 1 / nl; nor[k * 3 + 2] = nz / nl;
    const slope = 1 - nor[k * 3 + 1];
    const v = fbm2(x * 0.011, z * 0.011), v2 = vnoise(x * 0.045, z * 0.045), v3 = vnoise(x * 0.13 + 7, z * 0.13 - 3);
    // grass: three greens in soft blotches, sun-bleached on the high ground
    tmp.copy(PAL.g1).lerp(PAL.g2, smooth(0.38, 0.72, v)).lerp(PAL.g3, smooth(0.56, 0.86, 1 - v2) * 0.6).lerp(PAL.g4, smooth(0.7, 0.92, v3) * 0.35);
    tmp.lerp(PAL.dry, smooth(26, 48, h) * 0.4);
    biomeAt(x, z, bw);
    if (bw.scrub > 0) tmp.lerp(PAL.scrub, bw.scrub * 0.72);
    if (bw.farm > 0) tmp.lerp(PAL.farm, bw.farm * 0.4);
    if (bw.autumn > 0) { tmp.lerp(PAL.autumnG, bw.autumn * 0.42); tmp.lerp(PAL.autumnL, bw.autumn * smooth(0.55, 0.8, v3) * 0.35); }
    if (bw.forest > 0) tmp.lerp(v2 > 0.55 ? PAL.needle : PAL.forest, bw.forest * 0.62);
    // paved / gravel ground of the towns
    let pav = 0;
    for (const p of paved) {
      const d = Math.hypot(x - p.x, z - p.z); if (d > p.r) continue;
      if (p.id === "tilted" || p.id === "retail") { const w = smooth(p.r * 0.78, p.r * 0.6, d) * 0.75; tmp.lerp(PAL.pave, w); pav = Math.max(pav, w); }
      else if (p.id === "dusty") { const w = smooth(p.r * 0.85, p.r * 0.6, d) * 0.9; tmp.lerp(PAL.gravel, w); pav = Math.max(pav, w); }
      else { const w = smooth(p.r * 0.5, p.r * 0.3, d) * 0.45; tmp.lerp(PAL.path, w); pav = Math.max(pav, w); }
    }
    // rock only on real cliffs / high crags (grass keeps the rolling slopes), snow caps
    let rock = smooth(0.17, 0.3, slope + (v2 - 0.5) * 0.06);
    if (h > 40) rock = Math.max(rock, smooth(0.08, 0.2, slope) * smooth(40, 54, h));
    let snow = 0;
    if (h > 54) { snow = smooth(54, 63, h + (v2 - 0.5) * 6) * (1 - smooth(0.3, 0.55, slope) * 0.85); tmp.lerp(slope > 0.2 ? PAL.snowSh : PAL.snow, snow); }
    // sand beach + seabed (valley floors beside the rivers read as sandy banks)
    let sandT = smooth(3.2, 1.5, h + (v2 - 0.5) * 0.9);
    if (sandT > 0 && h > -0.2) { const rdv = riverRd(W, x, z); if (rdv < 60) sandT *= smooth(7, 2.5, rdv) * 0.9 + (h < 1.9 ? 0.1 : 0); }
    if (h < -0.3) tmp.lerp(PAL.under, smooth(-0.3, -2, h) * 0.9);
    const jit = 0.96 + hash2(i, j) * 0.08;
    cols[k * 3] = tmp.r * jit; cols[k * 3 + 1] = tmp.g * jit; cols[k * 3 + 2] = tmp.b * jit;
    const rk = rock * (1 - snow) * (1 - sandT);
    msk[k * 3] = rk; msk[k * 3 + 1] = sandT; msk[k * 3 + 2] = Math.max(0, (1 - rock) * (1 - sandT) * (1 - snow) * (1 - pav));
  }
  R.terrainGrid = { N, cell, cols, Hs, msk };
  { const sl = Math.hypot(R.sunDir.x, R.sunDir.z) || 1, pg = paintGround(W, EXT, R.quality === "high" ? 2048 : 1024, { shadowOff: [-R.sunDir.x / sl, -R.sunDir.z / sl] }); detailTex = pg.tex; R.paintData = pg; }
  const mat = toonMat({ vertexColors: true }, { rim: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detailTex }; sh.uniforms.dExt = { value: EXT }; sh.uniforms.rockC = { value: PAL.rock1 }; sh.uniforms.rockC2 = { value: PAL.rock2 }; sh.uniforms.sandC = { value: PAL.sand }; sh.uniforms.sandWet = { value: PAL.sandWet }; sh.uniforms.underC = { value: PAL.under };
    sh.vertexShader = "attribute vec3 aMask; varying vec3 vMask; varying vec3 vWP; varying vec3 vWN;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vWP = transformed; vMask = aMask; vWN = normal;");
    sh.fragmentShader = "varying vec3 vMask; varying vec3 vWP; varying vec3 vWN;\nuniform sampler2D detailMap; uniform float dExt; uniform vec3 rockC, rockC2, sandC, sandWet, underC;\n" + GLSL_COMMON + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      vec4 dt = texture2D(detailMap, (vWP.xz + dExt) / (2.0 * dExt));
      vec3 g = diffuseColor.rgb;
      float gr = vMask.z, rk = vMask.x, sd = vMask.y;
      float n1 = fbm(vWP.xz * 0.021), n2 = fbm(vWP.xz * 0.085 + 11.0), n3 = vn(vWP.xz * 0.6);
      // true cliff faces (from the screen-space face normal) always read as layered rock, never smeared grass/sand
      vec3 fN = normalize(cross(dFdx(vWP), dFdy(vWP)));
      float steep = smoothstep(0.8, 0.6, abs(fN.y)) * smoothstep(-0.4, 0.6, vWP.y);
      // rock is coloured here (not in the vertex colours) so grass -> rock edges are crisp and wobbly instead of a 5 m smear
      float rkC = max(smoothstep(0.44, 0.49, rk + (fbm(vWP.xz * 0.09) - 0.5) * 0.5 + (n3 - 0.5) * 0.06), steep);
      vec3 rB = mix(rockC, rockC2, smoothstep(0.3, 0.5, 1.0 - normalize(vWN).y) * 0.6) * (0.92 + 0.16 * vn(vWP.xz * 0.05 + vWP.y * 0.08));
      g = mix(g, rB, rkC);
      rk = rkC; gr *= 1.0 - rkC; sd *= 1.0 - steep;
      // painterly grass: warm / cool blotches, soft brush strokes and a fine clumpy grain
      vec3 warm = g * vec3(1.1, 1.04, 0.82), cool = g * vec3(0.82, 0.94, 1.0);
      g = mix(g, mix(cool, warm, smoothstep(0.32, 0.68, n1)), 0.6 * gr);
      float stroke = vn(vec2(vWP.x * 0.32 + vWP.z * 0.11, vWP.z * 1.1 - vWP.x * 0.18));
      g *= 1.0 + ((stroke - 0.5) * 0.16 + (n3 - 0.5) * 0.1 + (n2 - 0.5) * 0.16) * gr + (n2 - 0.5) * 0.06;
      // rock: horizontal strata with dark crevice lines, cool ledge tops
      if (rk > 0.01) {
        float yy = vWP.y * 0.36 + fbm(vWP.xz * 0.035) * 2.6;
        float layer = floor(yy), f = fract(yy);
        float tone = 0.78 + 0.3 * h21(vec2(layer, 3.1));
        float crev = smoothstep(0.8, 0.95, f) * (0.6 + 0.4 * vn(vWP.xz * 0.4 + layer));
        vec3 rc = g * tone * (1.0 - 0.45 * crev) * (0.9 + 0.2 * vn(vWP.xz * 0.9 + vWP.y * 0.5));
        rc = mix(rc, rc * vec3(0.92, 0.98, 1.1) * 1.12, smoothstep(0.0, 0.12, f) * (1.0 - smoothstep(0.12, 0.2, f)));
        g = mix(g, rc, rk);
      }
      // beach: crisp, wobbly sand line (mask thresholded per pixel), wet sand at the waterline, seabed below
      float sdC = smoothstep(0.47, 0.52, sd + (n2 - 0.5) * 0.45 + (n3 - 0.5) * 0.08);
      vec3 sC = mix(sandWet, sandC, smoothstep(0.25, 0.75, vWP.y)); sC = mix(sC, underC, smoothstep(-0.3, -2.0, vWP.y) * 0.9);
      sC *= 0.96 + 0.08 * vn(vWP.xz * 0.3);
      g = mix(g, sC, sdC * (1.0 - steep)); sd = sdC;
      g *= 1.0 - sd * 0.07 * smoothstep(0.35, 0.9, sin(dot(vWP.xz, vec2(0.85, 0.52)) * 1.9 + n2 * 7.0));
      dt *= 1.0 - steep;
      vec3 gp = g * (1.0 - dt.a) + dt.rgb;
      // town paving: crisp procedural flagstones (2 m) where the ground is neither grass, rock nor sand and not dark asphalt
      float pv = clamp(1.0 - gr - rk - sd, 0.0, 1.0) * smoothstep(0.1, 0.16, dot(gp, vec3(0.2126, 0.7152, 0.0722)));
      if (pv > 0.02) {
        vec2 tp = vWP.xz * 0.4; vec2 ti = floor(tp), tf = fract(tp);
        float grout = 1.0 - smoothstep(0.03, 0.07, min(min(tf.x, 1.0 - tf.x), min(tf.y, 1.0 - tf.y)));
        float tv = 0.86 + 0.18 * h21(ti + 0.37);
        gp = mix(gp, gp * 0.86 * tv * (1.0 - 0.22 * grout), pv);
      }
      diffuseColor.rgb = gp;`);
  };
  mat.customProgramCacheKey = () => "dn-terrain5"; mat.extensions = { derivatives: true };
  const n1 = CH + 1, nv = n1 * n1, ns = 4 * n1;
  const lods = [1, 2]; if (CH % 4 === 0) lods.push(4);
  const lodIdx = lods.map((st) => {
    const out = [];
    for (let j = 0; j < CH; j += st) for (let i = 0; i < CH; i += st) { const a = j * n1 + i, b = a + st, c = a + st * n1 + st, d = a + st * n1; out.push(a, d, b, b, d, c); }
    // skirts (both windings) along the 4 edges, skirt vertex of edge vertex e = nv + edgeSlot
    const edge = (e, ii) => [[ii, 0], [CH, ii], [CH - ii, CH], [0, CH - ii]][e];
    for (let e = 0; e < 4; e++) for (let ii = 0; ii < CH; ii += st) {
      const [i0, j0] = edge(e, ii), [i1, j1] = edge(e, ii + st), a = j0 * n1 + i0, b = j1 * n1 + i1, sa = nv + e * n1 + ii, sb = nv + e * n1 + ii + st;
      out.push(a, b, sb, a, sb, sa, a, sb, b, a, sa, sb);
    }
    return new THREE.BufferAttribute(new Uint32Array(out), 1);
  });
  terrainMeshes = [];
  for (let cj = 0; cj < NC; cj++) for (let ci = 0; ci < NC; ci++) {
    const tot = nv + ns, pos = new Float32Array(tot * 3), cl = new Float32Array(tot * 3), nn = new Float32Array(tot * 3), mk = new Float32Array(tot * 3);
    const put = (v, i, j, dy) => { const gi = ci * CH + i, gj = cj * CH + j, k = gj * N + gi; pos[v * 3] = gi * cell - EXT; pos[v * 3 + 1] = Hs[k] - dy; pos[v * 3 + 2] = gj * cell - EXT; for (let c = 0; c < 3; c++) { cl[v * 3 + c] = cols[k * 3 + c]; nn[v * 3 + c] = nor[k * 3 + c]; mk[v * 3 + c] = msk[k * 3 + c]; } };
    for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) put(j * n1 + i, i, j, 0);
    for (let e = 0; e < 4; e++) for (let ii = 0; ii < n1; ii++) { const [i, j] = [[ii, 0], [CH, ii], [CH - ii, CH], [0, CH - ii]][e]; put(nv + e * n1 + ii, i, j, SKIRT); }
    const attrs = { position: new THREE.BufferAttribute(pos, 3), color: new THREE.BufferAttribute(cl, 3), normal: new THREE.BufferAttribute(nn, 3), aMask: new THREE.BufferAttribute(mk, 3) };
    const meshes = lodIdx.map((ix) => {
      const g = new THREE.BufferGeometry(); g.setIndex(ix); for (const k in attrs) g.setAttribute(k, attrs[k]); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; worldGroup.add(m); return m;
    });
    meshes[0].visible = true;
    const cx = ((ci + 0.5) * CH) * cell - EXT, cz = ((cj + 0.5) * CH) * cell - EXT;
    terrainMeshes.push({ meshes, cx, cz, half: CH * cell * 0.5, lod: 0 });
  }
  // sea: depth texture sampled from the terrain grid (R = (h + 12) / 16)
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) { data[k * 4] = clamp(Math.round((Hs[k] + 12) / 16 * 255), 0, 255); data[k * 4 + 3] = 255; }
  const ht = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); ht.magFilter = ht.minFilter = THREE.LinearFilter; ht.needsUpdate = true;
  waterU = {
    time: { value: 0 }, hmap: { value: ht }, ext: { value: EXT }, shallow: { value: C(0x3fe0cf) }, mid: { value: C(0x12a8d2) }, deep: { value: C(0x0c4fae) }, abyss: { value: C(0x0a3a8c) },
    skyCol: { value: C(0x86c4f2) }, sunDir: { value: R.sunDir.clone() }, sunCol: { value: C(0xfff3d0) }, fogCol: { value: R.fogCol }, fogD: { value: R.fogBase }, camPos: { value: new THREE.Vector3() }, storm: { value: 0 }, farD: { value: R.q.far }
  };
  const wm = new THREE.ShaderMaterial({
    uniforms: waterU, transparent: true, depthWrite: false, fog: false, extensions: { derivatives: true },
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float time, ext, fogD, storm, farD; uniform vec3 shallow, mid, deep, abyss, skyCol, sunDir, sunCol, fogCol, camPos; uniform sampler2D hmap; varying vec3 vW;` + GLSL_COMMON + `
      // each wave octave is faded out by its on-screen frequency (fwidth) -> no moire rings on the far sea
      float PX;
      float aaw(float f){ return 1.0 - smoothstep(0.25, 0.9, f * PX); }
      vec2 waves(vec2 p){
        vec2 g = vec2(0.0);
        g += vec2(0.8, 0.6) * 0.20 * 0.46 * cos(dot(p, vec2(0.8, 0.6)) * 0.20 + time * 0.9) * aaw(0.20);
        g += vec2(-0.5, 0.86) * 0.13 * 0.42 * cos(dot(p, vec2(-0.5, 0.86)) * 0.33 + time * 1.2) * aaw(0.33);
        g += vec2(0.95, -0.3) * 0.07 * 0.9 * cos(dot(p, vec2(0.95, -0.3)) * 0.8 + time * 1.7) * aaw(0.8);
        g += vec2(-0.2, -0.98) * 0.045 * 1.6 * cos(dot(p, vec2(-0.2, -0.98)) * 1.7 + time * 2.3) * aaw(1.7);
        return g * 2.0 * (1.0 - 0.75 * smoothstep(60.0, 600.0, length(camPos - vW)));
      }
      void main(){
        vec2 p = vW.xz; vec3 v = normalize(camPos - vW); float dist = length(camPos - vW);
        PX = length(fwidth(p));
        vec2 g = waves(p); float e = 0.35;
        float r0 = vn(p * 0.9 + time * 0.25), rx = vn((p + vec2(e, 0.0)) * 0.9 + time * 0.25), rz = vn((p + vec2(0.0, e)) * 0.9 + time * 0.25);
        g += vec2(rx - r0, rz - r0) * 0.5 / e * 0.35 * (1.0 - smoothstep(60.0, 260.0, dist)) * aaw(0.9);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec2 huv = (p + ext) / (2.0 * ext);
        float th = texture2D(hmap, clamp(huv, 0.001, 0.999)).r * 16.0 - 12.0; if (huv.x < 0.0 || huv.y < 0.0 || huv.x > 1.0 || huv.y > 1.0) th = -12.0;
        float edg = min(min(huv.x, 1.0 - huv.x), min(huv.y, 1.0 - huv.y));
        float depth = mix(12.0, max(0.0, -th), smoothstep(0.0, 0.08, edg)); // no hard seam at the heightmap border
        vec3 nf = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.55 * smoothstep(40.0, 300.0, dist)));
        float fres = pow(1.0 - max(dot(nf, v), 0.0), 5.0) * 0.38 + 0.02;
        // stylised depth bands (soft-stepped), caustic-ish shimmer in the shallows
        float dq = depth + (vn(p * 0.08) - 0.5) * 0.8;
        vec3 base = mix(shallow, mid, smoothstep(0.6, 1.4, dq)); base = mix(base, deep, smoothstep(3.0, 4.6, dq)); base = mix(base, abyss, smoothstep(8.0, 11.5, dq));
        float cau = smoothstep(0.55, 0.75, vn(p * 0.55 + vec2(time * 0.21, -time * 0.17)) * 0.6 + vn(p * 1.3 - vec2(time * 0.13, time * 0.19)) * 0.4);
        base += vec3(0.25, 0.35, 0.3) * cau * (1.0 - smoothstep(0.4, 2.6, depth)) * (1.0 - smoothstep(40.0, 180.0, dist)) * 0.45;
        vec3 c = mix(base, skyCol, fres * (1.0 - 0.3 * smoothstep(100.0, 600.0, dist)));
        vec3 hv = normalize(sunDir + v); float spec = max(dot(n, hv), 0.0);
        float sunRef = pow(max(dot(reflect(-v, vec3(0.0, 1.0, 0.0)), sunDir), 0.0), 6.0);
        c += sunCol * (smoothstep(0.9965, 0.999, spec) * 1.6 * (0.15 + 0.85 * sunRef) * (1.0 - 0.85 * smoothstep(80.0, 400.0, dist)) + pow(spec, 40.0) * 0.12);
        // sparkles: crisp glints that twinkle
        float sp = step(0.985, vn(p * 2.3 + vec2(time * 0.6, time * 0.4))) * step(0.6, spec) * (1.0 - smoothstep(30.0, 140.0, dist)) * aaw(2.3);
        c += vec3(1.0) * sp * 0.9;
        // shoreline: crisp lapping foam band + a second wave line further out
        float wob = vn(p * 0.35 + time * 0.1) * 0.5;
        float lap = 0.32 + 0.22 * sin(time * 1.1 + vn(p * 0.06) * 9.0) + wob * 0.3;
        float foam = smoothstep(lap + 0.06, lap, depth) * (1.0 - 0.6 * smoothstep(120.0, 500.0, dist));
        float ring = fract(depth * 0.55 - time * 0.16 + vn(p * 0.05) * 1.6);
        float lines = smoothstep(0.9, 0.95, ring) * (1.0 - smoothstep(0.96, 1.0, ring)) * (1.0 - smoothstep(0.5, 3.2, depth)) * smoothstep(0.3, 0.6, vn(p * 0.22 + time * 0.05)) * (1.0 - smoothstep(60.0, 260.0, dist));
        foam = max(foam, lines * 0.85);
        c = mix(c, vec3(0.97, 1.0, 1.0), clamp(foam, 0.0, 1.0) * 0.92);
        c = mix(c, c * vec3(0.5, 0.95, 0.75) + vec3(0.0, 0.06, 0.04), storm * 0.5);
        float a = mix(0.35, 0.96, smoothstep(0.05, 2.6, depth)); a = mix(a, 1.0, smoothstep(3.0, 7.0, depth)); a = max(a, fres); a = max(a, foam * 0.95);
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        gl_FragColor = linearToOutputTexel(gl_FragColor);
        float fd = max(dist - 90.0, 0.0), f = max(1.0 - exp(-fogD * fogD * fd * fd), smoothstep(0.45, 0.96, dist / farD)); // melts into the sky horizon before the far plane
        gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(fogCol, 1.0)).rgb, f); gl_FragColor.a = mix(a, 1.0, f);
      }`
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), wm);
  sea.scale.set(R.q.far * 2.2, 1, R.q.far * 2.2); sea.position.y = SEA; sea.renderOrder = 2; sea.frustumCulled = false; worldGroup.add(sea); R.sea = sea;
}
const _frus = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
function updateFrustum() { const cam = R.camera; cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _frus.setFromProjectionMatrix(_pm); }
// per-frame: terrain chunk LOD + tree / prop instance packing (frustum + distance)
function cullWorld() {
  const cam = R.camera, cp = cam.position;
  updateFrustum();
  for (const t of terrainMeshes) {
    const dx = Math.max(0, Math.abs(cp.x - t.cx) - t.half), dz = Math.max(0, Math.abs(cp.z - t.cz) - t.half), d = Math.hypot(dx, dz, Math.max(0, cp.y - 30) * 0.6);
    const want = d < 160 ? 0 : d < 950 || t.meshes.length < 3 ? 1 : 2, lod = Math.min(want, t.meshes.length - 1);
    for (let i = 0; i < t.meshes.length; i++) t.meshes[i].visible = i === lod;
  }
  // building trim (window frames, awnings, parapets ...) is sub-pixel past ~0.5 km: drop whole 160 m clusters out there
  if (R.trimLOD) for (const m of R.trimLOD) { const b = m.geometry.boundingSphere, dx = cp.x - b.center.x, dy = cp.y - b.center.y, dz = cp.z - b.center.z; m.visible = Math.sqrt(dx * dx + dy * dy + dz * dz) - b.radius < TRIM_LOD; }
  packProps(cp);
}
const TRIM_LOD = 470;

// ---- building textures / materials -------------------------------------------------------------
// light, high-contrast procedural patterns that the per-building vertex colour tints (bricks, clapboard siding,
// concrete panels, corrugated metal, shingles, gravel roof, floor planks) + a stylised glass pane and a sign atlas
const BTEX = {};
function buildingTextures() {
  if (BTEX.brick) return BTEX;
  const rnd = mulberry32(0xb17c);
  const noise = (x, w, h, amt, n) => { for (let i = 0; i < n; i++) { const v = rnd() * 255 | 0; x.fillStyle = `rgba(${v},${v},${v},${amt})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); } };
  const rr = (x, a, b, c, d, r) => { x.beginPath(); if (x.roundRect) x.roundRect(a, b, c, d, r); else x.rect(a, b, c, d); x.fill(); };
  BTEX.brick = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#b9b2a8"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) {
      const o = (r % 2) * 32, v = 222 + (rnd() * 33 | 0); x.fillStyle = `rgb(${v},${v - 8},${v - 14})`; rr(x, c * 64 + o + 3, r * 32 + 3, 58, 26, 4);
      x.fillStyle = "rgba(255,255,255,0.22)"; x.fillRect(c * 64 + o + 6, r * 32 + 4, 50, 3);
    }
    noise(x, w, h, 0.08, 500);
  });
  BTEX.wood = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#f4f1ec"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 6; r++) {
      const y = r * h / 6, g = x.createLinearGradient(0, y, 0, y + h / 6); g.addColorStop(0, "#fbf9f6"); g.addColorStop(0.82, "#e6e1d9"); g.addColorStop(0.83, "#9c9284"); g.addColorStop(1, "#c8c0b4");
      x.fillStyle = g; x.fillRect(0, y, w, h / 6);
    }
    for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(120,95,70,${0.04 + rnd() * 0.05})`; x.fillRect(rnd() * w, rnd() * h, 30 + rnd() * 60, 1.5); }
    for (let i = 0; i < 8; i++) { x.fillStyle = "rgba(90,80,70,0.35)"; x.fillRect(rnd() * w, ((rnd() * 6) | 0) * h / 6 + 2, 2, h / 6 - 8); }
  });
  BTEX.concrete = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#eeeeec"; x.fillRect(0, 0, w, h); noise(x, w, h, 0.07, 1400);
    for (let i = 0; i < 4; i++) { x.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.1})`; x.fillRect(rnd() * w, rnd() * h, 40 + rnd() * 80, 30 + rnd() * 60); }
    x.fillStyle = "rgba(70,72,80,0.35)"; x.fillRect(0, 0, w, 3); x.fillRect(0, 0, 3, h); x.fillRect(0, h / 2, w, 2); x.fillRect(w / 2, 0, 2, h);
    x.fillStyle = "rgba(90,90,100,0.25)"; for (const [a, b] of [[20, 20], [w / 2 + 20, 20], [20, h / 2 + 20], [w / 2 + 20, h / 2 + 20]]) { x.beginPath(); x.arc(a, b, 3, 0, 7); x.fill(); }
  });
  BTEX.metal = canvasTex(256, 128, (x, w, h) => {
    for (let i = 0; i < w; i += 16) { const g = x.createLinearGradient(i, 0, i + 16, 0); g.addColorStop(0, "#c2c8d1"); g.addColorStop(0.35, "#f7f9fc"); g.addColorStop(0.65, "#e2e7ee"); g.addColorStop(1, "#a9b1bc"); x.fillStyle = g; x.fillRect(i, 0, 16, h); }
    noise(x, w, h, 0.06, 300); x.fillStyle = "rgba(60,64,72,0.35)"; x.fillRect(0, h - 3, w, 3);
  });
  BTEX.roof = canvasTex(256, 256, (x, w, h) => { // shingles: rounded tabs in offset rows with a dark gap line
    x.fillStyle = "#8d8a86"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = -1; c < 9; c++) {
      const o = (r % 2) * 16, v = 208 + (rnd() * 40 | 0), y = r * 32;
      x.fillStyle = `rgb(${v},${v},${v})`; rr(x, c * 32 + o + 1, y + 1, 30, 30, [2, 2, 12, 12]);
      x.fillStyle = "rgba(255,255,255,0.25)"; x.fillRect(c * 32 + o + 4, y + 3, 24, 3);
      x.fillStyle = "rgba(0,0,0,0.12)"; x.fillRect(c * 32 + o + 3, y + 24, 26, 5);
    }
  });
  BTEX.flat = canvasTex(256, 256, (x, w, h) => { // gravel / membrane roof
    x.fillStyle = "#d9d9d6"; x.fillRect(0, 0, w, h); noise(x, w, h, 0.18, 2600);
    x.fillStyle = "rgba(60,60,64,0.3)"; for (let i = 0; i < 4; i++) x.fillRect(0, i * 64, w, 2);
  });
  BTEX.floor = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#efe7da"; x.fillRect(0, 0, w, h);
    for (let c = 0; c < 8; c++) { x.fillStyle = `rgba(150,110,70,${0.05 + rnd() * 0.08})`; x.fillRect(c * 32, 0, 32, h); x.fillStyle = "rgba(70,55,40,0.35)"; x.fillRect(c * 32, 0, 2, h); x.fillRect(c * 32, ((rnd() * 4) | 0) * 64, 32, 2); }
    noise(x, w, h, 0.06, 400);
  });
  BTEX.glass = canvasTex(64, 64, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#c4e8ff"); g.addColorStop(0.38, "#5ea6df"); g.addColorStop(1, "#1d4a8a"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = "rgba(255,255,255,0.55)"; x.beginPath(); x.moveTo(8, h); x.lineTo(26, h); x.lineTo(56, 0); x.lineTo(38, 0); x.fill();
    x.fillStyle = "rgba(255,255,255,0.3)"; x.beginPath(); x.moveTo(30, h); x.lineTo(36, h); x.lineTo(64, 6); x.lineTo(64, 0); x.fill();
    x.fillStyle = "#f2f2ee"; x.fillRect(w / 2 - 2, 0, 4, h); x.fillRect(0, h * 0.45 - 2, w, 4);
  }, false);
  return BTEX;
}
// invented shop names for the commercial kinds (sign boards above the doors)
const SHOP_SIGNS = {
  market_hall: "MARKET HALL", plaza_bank: "BRINE BANK", ferry_office: "FERRY TICKETS", plaza_cafe: "CRUNCH CAFE", boathouse_w: "BOATHOUSE", lodge_e: "LAKESIDE LODGE",
  fish_shack: "FISH SHACK", loco_shed: "RUSTBELT RAIL", yard_office: "YARD OFFICE", grocer_hall: "FRESH PICKS", tackle_shop: "HOOK & LINE", strip_store: "MILE MART",
  corner_store: "CORNER STORE", bend_fuel: "CEDAR FUEL", chili_diner: "CHILI DINER", sauce_stand: "HOT SAUCE", bottling_shed: "BOTTLING CO", jar_fry_stand: "FRY STAND",
  junction_diner: "JUNCTION DINER", tire_shop: "TIRE TOWN", roadside_motel: "MOTEL", truck_stop: "TRUCK STOP", harbor_hotel: "HARBOR HOTEL", arcade_hall: "ARCADE",
  fish_market_hall: "FISH MARKET", brine_bakery: "BRINE BAKERY", hollow_hall: "TOWN HALL", maple_cafe: "MAPLE CAFE", bait_hut: "BAIT", mile_bookshop: "BOOKS",
  mile_clinic: "CLINIC", mile_florist: "FLOWERS", mile_gym: "GYM", bend_bait: "BAIT & TACKLE", farm_stand: "FARM STAND", car_wash_bay: "CAR WASH", diner_annex: "DINER",
  pickle_outlet: "PICKLE OUTLET", pickle_pump_shop: "PUMP SHOP", quarry_office: "QUARRY OFFICE", chili_smokehouse: "SMOKEHOUSE", tower_flats: "TOWER FLATS",
  cannery_hall: "CROCK CANNERY", cannery_warehouse: "COLD STORE", cannery_office: "CANNERY OFFICE", brine_lab: "BRINE LAB", boiler_house: "BOILER HOUSE", cannery_canteen: "CANTEEN",
  big_top: "BIG TOP", funhouse: "FUN HOUSE", spook_house: "SPOOK HOUSE", ticket_booth: "TICKETS", bumper_pavilion: "BUMPER CARS", snack_bar: "SNACKS",
  dust_motel: "DUST MOTEL", cactus_cafe: "CACTUS CAFE", dust_stop_shop: "DUST STOP", desert_garage: "GARAGE", sheriff_office: "SHERIFF", trading_post: "TRADING POST",
  observatory_main: "SKYJAR OBSERVATORY", visitor_center: "VISITORS", telescope_annex: "TELESCOPES", star_dorm: "STAR DORM", weather_hut: "WEATHER",
  grand_lodge: "SALTBACK LODGE", ski_cafe: "SKI CAFE", gondola_station: "GONDOLA", bayou_cookhouse: "COOKHOUSE",
  spray_hotel: "SPRAY HOTEL", tiki_bar: "TIKI BAR", lifeguard_tower: "LIFEGUARD", gull_inn: "GULL INN", net_loft: "NET LOFT", cove_cottage_a: "COVE COTTAGE", cove_cottage_b: "COVE COTTAGE"
};
function signAtlasTex(items) { // items: [{text, bg, fg}] -> canvas atlas 4 x N of 512 x 128 cells
  const cw = 512, ch = 128, cols = 4, rows = Math.max(1, Math.ceil(items.length / cols)), c = document.createElement("canvas"); c.width = cw * cols; c.height = ch * rows;
  const g = c.getContext("2d"), uv = [];
  items.forEach((it, i) => {
    const x = (i % cols) * cw, y = ((i / cols) | 0) * ch;
    g.fillStyle = it.bg; g.fillRect(x, y, cw, ch);
    const gr = g.createLinearGradient(0, y, 0, y + ch); gr.addColorStop(0, "rgba(255,255,255,0.22)"); gr.addColorStop(0.5, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(0,0,0,0.18)"); g.fillStyle = gr; g.fillRect(x, y, cw, ch);
    g.strokeStyle = it.fg; g.lineWidth = 6; g.strokeRect(x + 10, y + 10, cw - 20, ch - 20);
    let fs = 70; g.font = `900 ${fs}px "Trebuchet MS", "Arial Black", Arial, sans-serif`; while (g.measureText(it.text).width > cw - 60 && fs > 24) { fs -= 2; g.font = `900 ${fs}px "Trebuchet MS", "Arial Black", Arial, sans-serif`; }
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 10; g.strokeStyle = "rgba(0,0,0,0.35)"; g.strokeText(it.text, x + cw / 2, y + ch / 2 + 4);
    g.fillStyle = it.fg; g.fillText(it.text, x + cw / 2, y + ch / 2 + 2);
    uv.push([x / c.width, 1 - (y + ch) / c.height, cw / c.width, ch / c.height]);
  });
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return { tex: t, uv };
}

const _hsl = {};
function soften(c, k = 0.82) { c.getHSL(_hsl); return c.setHSL(_hsl.h, _hsl.s * k, Math.min(0.92, _hsl.l * 1.02 + 0.02)); }
function buildBuildings(W) {
  const T = buildingTextures();
  const q = R.q;
  // geometry is split into spatial clusters so off-screen towns drop out of both the main and the shadow pass
  // (only the heavy trim layer is clustered; textured shells stay merged to keep draw calls down)
  const CLS = new Map(), CELL = 160, GLASS = new MeshBuilder();
  const CAT = { brick: new MeshBuilder(), wood: new MeshBuilder(), concrete: new MeshBuilder(), metal: new MeshBuilder(), roof: new MeshBuilder(), flat: new MeshBuilder(), floor: new MeshBuilder() };
  const clusterAt = (x, z) => {
    const k = Math.floor(x / CELL) + "," + Math.floor(z / CELL);
    let c = CLS.get(k);
    if (!c) CLS.set(k, c = { cat: CAT, trim: new MeshBuilder(), glass: GLASS });
    return c;
  };
  let trim, glass; const signs = new MeshBuilder();
  const tc = new THREE.Color(), tmpC = new THREE.Color();
  const UVS = 0.42;
  const hipOf = (b) => b && b.floors === 1 && !(b.hangar || /depot|boathouse|noms|red_barn|stable/.test(b.kind)) && b.kind !== "salty_gas" && b.kind !== "tomato_gas";
  for (const bx of W.boxes) {
    if (bx.part === "collider") continue;
    const bld = W.buildings[bx.bldId - 1];
    let key = bx.part === "roof" ? (hipOf(bld) ? "roof" : "flat") : bx.part === "floor" ? "floor" : bx.part === "stair" ? "wood" : bx.surf;
    const cat = (bld ? clusterAt(bld.x, bld.z) : clusterAt((bx.minX + bx.maxX) / 2, (bx.minZ + bx.maxZ) / 2)).cat;
    if (!cat[key]) key = "concrete";
    soften(tc.set(bx.color || "#cbd5e1"));
    if (key === "flat") tc.lerp(C(0xd8d6d0), 0.55);
    const groundSlab = bx.part === "floor" && bld && bx.minY <= bld.y + 0.5;
    cat[key].box(bx.minX, bx.minY, bx.minZ, bx.maxX, bx.maxY, bx.maxZ, tc, UVS, bx.part === "floor" && !groundSlab, bx.part === "wall" ? 0.9 : 0.95, bx.part !== "wall");
  }
  const WHITE = C(0xf7f4ec), STONE = C(0x8d877c), DARK = C(0x2c333c);
  const rng = mulberry32(W.seed ^ 0x51ed);
  const signItems = [], signQuads = [];
  const themeSign = { city: ["#16324f", "#ffd23f"], suburb: ["#7c2d12", "#fff4d6"], retail: ["#b91c1c", "#ffffff"], depot: ["#1f2937", "#fbbf24"], farm: ["#14532d", "#fef3c7"], tomato: ["#991b1b", "#fde68a"], greasy: ["#1e3a8a", "#fde047"], lake: ["#0f4c5c", "#e0f7ff"], harbor: ["#164e63", "#fef3c7"], cannery: ["#14532d", "#fde68a"], alpine: ["#5b2c0e", "#fff1d6"], bayou: ["#3f3f12", "#f5f5c6"], mesa: ["#9a3412", "#fff0cf"], fair: ["#be185d", "#fef08a"], observatory: ["#1e1b4b", "#c7d2fe"], resort: ["#0e7490", "#fff7ed"] };
  for (const b of W.buildings) {
    const cl = clusterAt(b.x, b.z), cat = cl.cat; ({ trim, glass } = cl);
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, floorH = b.h / b.floors, roofY = b.y + b.h;
    const hangar = !!b.hangar || /depot|boathouse|noms|red_barn|stable/.test(b.kind), doorAlongZ = Math.abs(Math.cos(b.yaw)) >= 0.5;
    const accent = C(b.accentColor), wallC = soften(C(b.color)), rc = soften(C(b.roofColor), 0.85);
    const lightWall = wallC.r + wallC.g + wallC.b > 2.2;
    const frameC = lightWall ? rc.clone().lerp(DARK, 0.2) : WHITE.clone();
    // foundation + stone plinth band
    trim.box(x0 - 0.18, b.y - 3.2, z0 - 0.18, x1 + 0.18, b.y + 0.18, z1 + 0.18, STONE.clone().multiplyScalar(0.9), 0.3, false, 0.75, false);
    trim.box(x0 - 0.1, b.y + 0.18, z0 - 0.1, x1 + 0.1, b.y + 0.62, z1 + 0.1, wallC.clone().multiplyScalar(0.55).lerp(STONE, 0.4), 0.3, false, 0.85, false);
    // chunky corner posts + floor belt courses
    const pil = wallC.clone().lerp(WHITE, 0.6), belt = wallC.clone().lerp(accent, 0.3).lerp(WHITE, 0.35);
    for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) trim.box(cx - 0.3, b.y + 0.1, cz - 0.3, cx + 0.3, roofY + 0.05, cz + 0.3, pil, 0.3, false, 0.85);
    for (let fl = 1; fl < b.floors; fl++) { const y = b.y + fl * floorH; trim.box(x0 - 0.16, y - 0.14, z0 - 0.16, x1 + 0.16, y + 0.16, z1 + 0.16, belt, 0.3, false, 0.92, true); }
    const topY = roofY + 0.32;
    if (hipOf(b)) {
      // hip roof with thick eaves, fascia board and ridge cap (no rooftop chest on these)
      const ov = 0.75, hx0 = x0 - ov, hx1 = x1 + ov, hz0 = z0 - ov, hz1 = z1 + ov, rh = Math.min(b.w, b.d) * 0.36, long = b.w >= b.d, a = long ? (b.w - b.d) * 0.5 : (b.d - b.w) * 0.5;
      const ey = topY - 0.05, cx = b.x, cz = b.z, r1 = long ? [cx - a, ey + rh, cz] : [cx, ey + rh, cz - a], r2 = long ? [cx + a, ey + rh, cz] : [cx, ey + rh, cz + a];
      const A = [hx0, ey, hz0], B = [hx1, ey, hz0], Cc = [hx1, ey, hz1], D = [hx0, ey, hz1];
      cat.roof.tri(A, B, r2, rc, 1); cat.roof.tri(A, r2, r1, rc, 1);
      cat.roof.tri(B, Cc, r2, rc, 0.92); cat.roof.tri(Cc, D, r1, rc, 0.9); cat.roof.tri(Cc, r1, r2, rc, 0.9); cat.roof.tri(D, A, r1, rc, 0.95);
      if (long) { cat.roof.tri(B, r2, Cc, rc, 0.92); } else { cat.roof.tri(D, r1, Cc, rc, 0.92); }
      const fas = rc.clone().lerp(WHITE, 0.55);
      trim.box(hx0, ey - 0.32, hz0, hx1, ey + 0.02, hz0 + 0.14, fas, 0.3, false, 1, true); trim.box(hx0, ey - 0.32, hz1 - 0.14, hx1, ey + 0.02, hz1, fas, 0.3, false, 1, true);
      trim.box(hx0, ey - 0.32, hz0, hx0 + 0.14, ey + 0.02, hz1, fas, 0.3, false, 1, true); trim.box(hx1 - 0.14, ey - 0.32, hz0, hx1, ey + 0.02, hz1, fas, 0.3, false, 1, true);
      trim.box(hx0 + 0.1, ey - 0.34, hz0 + 0.1, hx1 - 0.1, ey - 0.26, hz1 - 0.1, rc.clone().multiplyScalar(0.55), 0.3, false, 1, true); // soffit
      const rcap = rc.clone().multiplyScalar(0.7);
      if (long) trim.box(r1[0] - 0.2, r1[1] - 0.12, cz - 0.2, r2[0] + 0.2, r1[1] + 0.14, cz + 0.2, rcap, 0.3, false, 1, true);
      else trim.box(cx - 0.2, r1[1] - 0.12, r1[2] - 0.2, cx + 0.2, r1[1] + 0.14, r2[2] + 0.2, rcap, 0.3, false, 1, true);
      if (/house|home|cottage|cabin|farm|lodge|bend|hut/.test(b.kind)) { const chx = b.x + (long ? a * 0.6 : b.w * 0.2), chz = b.z + (long ? b.d * 0.15 : a * 0.6); trim.box(chx - 0.45, ey, chz - 0.45, chx + 0.45, ey + rh + 0.9, chz + 0.45, C(0xa0523c), 0.4, false, 0.8); trim.box(chx - 0.55, ey + rh + 0.9, chz - 0.55, chx + 0.55, ey + rh + 1.1, chz + 0.55, C(0x6b6560), 0.4, false, 1, true); }
    } else {
      // flat roof: thick parapet with light coping, AC units, vents, hatch
      const pc = rc.clone().lerp(wallC, 0.35), cope = WHITE.clone().lerp(rc, 0.15);
      trim.box(x0 - 0.22, topY - 0.1, z0 - 0.22, x1 + 0.22, topY + 0.6, z0 + 0.12, pc, 0.3, false, 0.9, true); trim.box(x0 - 0.22, topY - 0.1, z1 - 0.12, x1 + 0.22, topY + 0.6, z1 + 0.22, pc, 0.3, false, 0.9, true);
      trim.box(x0 - 0.22, topY - 0.1, z0, x0 + 0.12, topY + 0.6, z1, pc, 0.3, false, 0.9, true); trim.box(x1 - 0.12, topY - 0.1, z0, x1 + 0.22, topY + 0.6, z1, pc, 0.3, false, 0.9, true);
      trim.box(x0 - 0.3, topY + 0.6, z0 - 0.3, x1 + 0.3, topY + 0.74, z0 + 0.18, cope, 0.3, false, 1, true); trim.box(x0 - 0.3, topY + 0.6, z1 - 0.18, x1 + 0.3, topY + 0.74, z1 + 0.3, cope, 0.3, false, 1, true);
      trim.box(x0 - 0.3, topY + 0.6, z0, x0 + 0.18, topY + 0.74, z1, cope, 0.3, false, 1, true); trim.box(x1 - 0.18, topY + 0.6, z0, x1 + 0.3, topY + 0.74, z1, cope, 0.3, false, 1, true);
      const fx = b.x + b.w * 0.26;
      if (hangar) { for (let i = -2; i <= 2; i++) trim.box(x0, topY, b.z + i * b.d * 0.2 - 0.14, x1, topY + 0.3, b.z + i * b.d * 0.2 + 0.14, rc.clone().multiplyScalar(0.75), 0.3, false, 1, true); }
      else {
        const az = b.z - b.d * 0.26;
        trim.box(fx - 0.95, topY, az - 0.7, fx + 0.95, topY + 1.05, az + 0.7, C(0xc9ced6), 0.3, false, 0.8); // AC unit
        trim.box(fx - 0.8, topY + 1.05, az - 0.55, fx + 0.8, topY + 1.12, az + 0.55, C(0x4a525c), 0.3, false, 1, true);
        for (const dz of [-0.3, 0.3]) trim.box(fx + 0.96, topY + 0.25, az + dz - 0.22, fx + 1.0, topY + 0.8, az + dz + 0.22, C(0x5b636d), 0.3, false, 1, true);
        if (b.w > 9) { const f2 = b.x + b.w * 0.05; trim.box(f2 - 0.6, topY, az - 0.5, f2 + 0.6, topY + 0.8, az + 0.5, C(0xbfc5cd), 0.3, false, 0.8); trim.box(f2 - 0.45, topY + 0.8, az - 0.35, f2 + 0.45, topY + 0.86, az + 0.35, C(0x4a525c), 0.3, false, 1, true); }
        trim.box(fx - 0.12, topY, b.z + b.d * 0.12 - 0.12, fx + 0.12, topY + 1.1, b.z + b.d * 0.12 + 0.12, C(0x8a929c), 0.3, false, 0.9); // vent pipe
        trim.box(fx - 0.2, topY + 1.1, b.z + b.d * 0.12 - 0.2, fx + 0.2, topY + 1.25, b.z + b.d * 0.12 + 0.2, C(0x6b737d), 0.3, false, 1, true);
        if (/house|home|salty|farm|apts|lake|pawn|shop|bend|mile/.test(b.kind)) { trim.box(b.x + b.w * 0.3 - 0.42, topY, b.z + b.d * 0.22 - 0.42, b.x + b.w * 0.3 + 0.42, topY + 1.8, b.z + b.d * 0.22 + 0.42, C(0xa0523c), 0.4, false, 0.85); trim.box(b.x + b.w * 0.3 - 0.52, topY + 1.8, b.z + b.d * 0.22 - 0.52, b.x + b.w * 0.3 + 0.52, topY + 1.98, b.z + b.d * 0.22 + 0.52, C(0x6b6560), 0.4, false, 1, true); }
      }
      if (b.kind === "clock_tower") {
        for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const px = b.x + nx * (b.w / 2 + 0.12), pz = b.z + nz * (b.d / 2 + 0.12), yy = roofY - 1.7;
          if (nx === 0) { trim.box(px - 1.2, yy - 1.2, pz - 0.1, px + 1.2, yy + 1.2, pz + 0.1, C(0xfdf6e3), 0.3, false, 1, true); trim.box(px - 0.06, yy, pz + nz * 0.1, px + 0.06, yy + 0.85, pz + nz * 0.15, C(0x1f2937), 0.3, false, 1, true); trim.box(px, yy - 0.06, pz + nz * 0.1, px + 0.6, yy + 0.06, pz + nz * 0.15, C(0x1f2937), 0.3, false, 1, true); }
          else { trim.box(px - 0.1, yy - 1.2, pz - 1.2, px + 0.1, yy + 1.2, pz + 1.2, C(0xfdf6e3), 0.3, false, 1, true); trim.box(px + nx * 0.1, yy, pz - 0.06, px + nx * 0.15, yy + 0.85, pz + 0.06, C(0x1f2937), 0.3, false, 1, true); trim.box(px + nx * 0.1, yy - 0.06, pz, px + nx * 0.15, yy + 0.06, pz + 0.6, C(0x1f2937), 0.3, false, 1, true); }
        }
      }
    }
    // door sides: chunky frame, striped awning, shop sign
    const dw = hangar ? Math.min(b.w * 0.62, 6.2) : Math.min(2.4, Math.min(b.w, b.d) * 0.42), doorTop = hangar ? Math.min(floorH - 0.6, floorH - 0.45) : Math.min(2.7, floorH - 0.45);
    const sides = doorAlongZ ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
    const signTxt = SHOP_SIGNS[b.kind], poi = POIS.find((p) => p.id === b.poiId), sc = themeSign[(poi && poi.theme) || "city"] || themeSign.city;
    let signIdx = -1; if (signTxt) { signIdx = signItems.length; signItems.push({ text: signTxt, bg: sc[0], fg: sc[1] }); }
    for (const [nx, nz] of sides) {
      const px = b.x + nx * b.w / 2, pz = b.z + nz * b.d / 2, ac = accent.clone(), ac2 = accent.clone().lerp(WHITE, 0.75);
      // local frame helpers: u = along the wall, out = outward normal
      const ux = nz !== 0 ? 1 : 0, uz = nz !== 0 ? 0 : 1, ox = nx, oz = nz;
      const bxL = (u0, u1, y0, y1, o0, o1, col, k = 1) => { const ax = px + ux * u0 + ox * o0, az = pz + uz * u0 + oz * o0, bx2 = px + ux * u1 + ox * o1, bz2 = pz + uz * u1 + oz * o1; trim.box(Math.min(ax, bx2), y0, Math.min(az, bz2), Math.max(ax, bx2), y1, Math.max(az, bz2), col, 0.3, false, k, true); };
      const cu = nz !== 0 ? b.x - px : b.z - pz; // centre offset along u (0)
      // frame
      bxL(-dw / 2 - 0.26, -dw / 2 + 0.02, b.y + 0.1, b.y + doorTop + 0.1, -0.05, 0.16, frameC); bxL(dw / 2 - 0.02, dw / 2 + 0.26, b.y + 0.1, b.y + doorTop + 0.1, -0.05, 0.16, frameC);
      bxL(-dw / 2 - 0.3, dw / 2 + 0.3, b.y + doorTop + 0.05, b.y + doorTop + 0.3, -0.05, 0.18, frameC);
      // striped awning: alternating accent / light slats, sloped look via two layers
      const aw0 = -dw / 2 - 0.7, aw1 = dw / 2 + 0.7, n = Math.max(3, Math.round((aw1 - aw0) / 0.55));
      for (let i = 0; i < n; i++) { const u0 = aw0 + (aw1 - aw0) * i / n, u1 = aw0 + (aw1 - aw0) * (i + 1) / n, col = i % 2 ? ac2 : ac; bxL(u0, u1, b.y + doorTop + 0.42, b.y + doorTop + 0.62, 0.1, 1.0, col); bxL(u0, u1, b.y + doorTop + 0.2, b.y + doorTop + 0.44, 1.0, 1.55, col); }
      // sign board above the awning
      if (signIdx >= 0 && !hangar) {
        const sw = Math.min((nz !== 0 ? b.w : b.d) * 0.72, 7.5), sh = Math.min(1.25, sw * 0.26), sy0 = b.y + doorTop + 0.75, ext = 0.22;
        if (sy0 + sh < roofY + 0.2) {
          bxL(-sw / 2 - 0.12, sw / 2 + 0.12, sy0 - 0.12, sy0 + sh + 0.12, 0.0, ext, C(sc[1]).lerp(DARK, 0.15));
          signQuads.push({ idx: signIdx, cx: px + ox * (ext + 0.01), cz: pz + oz * (ext + 0.01), ux: ux * (nz > 0 || nx < 0 ? 1 : -1) * (nz !== 0 ? 1 : 1), uz: uz * (nx < 0 ? 1 : -1), nx: ox, nz: oz, w: sw, y0: sy0, y1: sy0 + sh });
        }
      }
      void cu;
    }
    // windows: frame, sill, header, shutters on homes; glass pane with a sky-reflection texture
    const winH = Math.min(1.55, floorH * 0.44), winW = 1.2, homey = b.surf === "wood" && !hangar;
    const wsides = [[0, 1, b.w, b.x, z1], [0, -1, b.w, b.x, z0], [1, 0, b.d, b.z, x1], [-1, 0, b.d, b.z, x0]];
    for (const [nx, nz, len, mid, plane] of wsides) {
      const hasDoor = doorAlongZ ? nz !== 0 : nx !== 0;
      const n = Math.max(1, Math.floor((len - 2.2) / 3.0)), step = (len - 2.4) / n;
      for (let fl = 0; fl < b.floors; fl++) for (let i = 0; i < n; i++) {
        const t = -len / 2 + 1.2 + (i + 0.5) * step;
        if (fl === 0 && hasDoor && Math.abs(t) < dw / 2 + 1.3) continue;
        if (hangar && fl === 0 && rng() < 0.55) continue;
        const cy = b.y + fl * floorH + floorH * 0.56, gcol = tmpC.setRGB(1, 1, 1).lerp(C(0x9fc6e8), rng() * 0.5).clone();
        const ux = nz !== 0 ? 1 : 0, uz = nz !== 0 ? 0 : 1, cxw = nz !== 0 ? mid + t : plane, czw = nz !== 0 ? plane : mid + t;
        const B2 = (u0, u1, y0, y1, o0, o1, col) => { const ax = cxw + ux * u0 + nx * o0, az = czw + uz * u0 + nz * o0, bx2 = cxw + ux * u1 + nx * o1, bz2 = czw + uz * u1 + nz * o1; trim.box(Math.min(ax, bx2), y0, Math.min(az, bz2), Math.max(ax, bx2), y1, Math.max(az, bz2), col, 0.3, false, 1, true); };
        const hw = winW / 2, hh = winH / 2;
        B2(-hw - 0.14, -hw, cy - hh, cy + hh, -0.02, 0.12, frameC); B2(hw, hw + 0.14, cy - hh, cy + hh, -0.02, 0.12, frameC);
        B2(-hw - 0.14, hw + 0.14, cy + hh, cy + hh + 0.16, -0.02, 0.16, frameC);
        B2(-hw - 0.22, hw + 0.22, cy - hh - 0.16, cy - hh, -0.02, 0.24, frameC.clone().multiplyScalar(0.92)); // sill
        if (homey && fl > 0 || homey && b.floors === 1) { const sh = accent.clone().lerp(wallC, 0.25).multiplyScalar(0.85); B2(-hw - 0.62, -hw - 0.16, cy - hh, cy + hh, 0.0, 0.08, sh); B2(hw + 0.16, hw + 0.62, cy - hh, cy + hh, 0.0, 0.08, sh); }
        const o = 0.07, gx = cxw + nx * o, gz = czw + nz * o, gc = [gcol.r, gcol.g, gcol.b];
        const P0 = [gx - ux * hw, cy - hh, gz - uz * hw], P1 = [gx + ux * hw, cy - hh, gz + uz * hw], P2 = [gx + ux * hw, cy + hh, gz + uz * hw], P3 = [gx - ux * hw, cy + hh, gz - uz * hw];
        const flipU = (nz < 0 || nx > 0);
        glass.quad([P0, P1, P2, P3], [nx, 0, nz], flipU ? [[1, 0], [0, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0], [1, 1], [0, 1]], [gc, gc, gc, gc]);
      }
    }
  }
  const mats = {
    brick: stdMat({ map: T.brick }), wood: stdMat({ map: T.wood }), concrete: stdMat({ map: T.concrete }),
    metal: stdMat({ map: T.metal }), roof: stdMat({ map: T.roof }), flat: stdMat({ map: T.flat }), floor: stdMat({ map: T.floor })
  };
  R.buildingMeshes = []; R.trimLOD = [];
  const trimMat = stdMat({}), glassMat = new THREE.MeshBasicMaterial({ map: T.glass, vertexColors: true });
  for (const k of Object.keys(CAT)) {
    if (CAT[k].empty) continue;
    const m = new THREE.Mesh(CAT[k].geo(), mats[k]); m.castShadow = q.shadow > 0; m.receiveShadow = true; m.matrixAutoUpdate = false; worldGroup.add(m); R.buildingMeshes.push(m);
  }
  for (const c of CLS.values()) {
    if (!c.trim.empty) { const tm = new THREE.Mesh(c.trim.geo(), trimMat); tm.castShadow = q.shadow > 0; tm.receiveShadow = true; tm.matrixAutoUpdate = false; worldGroup.add(tm); R.buildingMeshes.push(tm); R.trimLOD.push(tm); }
  }
  if (!GLASS.empty) { const gm = new THREE.Mesh(GLASS.geo(), glassMat); gm.matrixAutoUpdate = false; worldGroup.add(gm); R.buildingMeshes.push(gm); }
  if (signQuads.length) {
    const { tex, uv } = signAtlasTex(signItems), white = [1, 1, 1];
    for (const s of signQuads) {
      const r = uv[s.idx], hw = s.w / 2, ux = s.nz !== 0 ? s.nz : 0, uz = s.nx !== 0 ? -s.nx : 0; // u = right-hand direction when facing the sign
      const P = (u, y) => [s.cx + ux * u, y, s.cz + uz * u];
      signs.quad([P(-hw, s.y0), P(hw, s.y0), P(hw, s.y1), P(-hw, s.y1)], [s.nx, 0, s.nz], [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0] + r[2], r[1] + r[3]], [r[0], r[1] + r[3]]], [white, white, white, white]);
    }
    const sm = new THREE.Mesh(signs.geo(), new THREE.MeshBasicMaterial({ map: tex, vertexColors: true })); sm.matrixAutoUpdate = false; worldGroup.add(sm); R.buildingMeshes.push(sm);
  }
}

// ---- props (trees, rocks, cars, crates, fences) + decor: instance packing with frustum / distance culling + LOD ----
// Every instanced set keeps its matrices / colours in CPU arrays; packProps() copies only the instances that are in
// view (and within range) into a near mesh (full detail, casts shadows) or a far mesh (impostor-ish low poly).
const PROP = {}; // kind -> Packed (+ list of world props)
const PACKS = [];
class Packed {
  constructor(geoN, geoF, mat, cap, o = {}) {
    this.cap = Math.max(1, cap); this.n = 0; this.nearR = o.nearR || 1e9; this.maxR = o.maxR || 1e9; this.dirty = true;
    this.M = new Float32Array(this.cap * 16); this.Col = new Float32Array(this.cap * 3).fill(1); this.S = new Float32Array(this.cap * 4); this.hid = new Uint8Array(this.cap);
    const mk = (g, cast) => { const m = new THREE.InstancedMesh(g, o.farMat && g === geoF ? o.farMat : mat, this.cap); m.frustumCulled = false; m.count = 0; m.castShadow = !!cast; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, _tc.setRGB(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); worldGroup.add(m); return m; };
    this.near = mk(geoN, o.cast && R.q.shadow > 0); this.far = geoF ? mk(geoF, false) : null;
    // detailed instances outside the shadow frustum go to a non-casting twin so the shadow pass stays small
    this.mid = this.near.castShadow ? mk(geoN, false) : null;
    PACKS.push(this);
  }
  push(m4, col, x, y, z, r) { const i = this.n++; m4.toArray(this.M, i * 16); if (col) col.toArray(this.Col, i * 3); this.S[i * 4] = x; this.S[i * 4 + 1] = y; this.S[i * 4 + 2] = z; this.S[i * 4 + 3] = r; this.dirty = true; return i; }
  setM(i, m4) { m4.toArray(this.M, i * 16); this.dirty = true; }
  pack(cp) {
    const M = this.M, S = this.S, Cc = this.Col, nm = this.near, fm = this.far, nA = nm.instanceMatrix.array, nC = nm.instanceColor.array;
    const fA = fm && fm.instanceMatrix.array, fC = fm && fm.instanceColor.array, nr2 = this.nearR * this.nearR, mr2 = this.maxR * this.maxR, marg = R.q.shadow ? 10 : 0;
    const mm = this.mid, mA = mm && mm.instanceMatrix.array, mC = mm && mm.instanceColor.array, sh = R.shadowC;
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.hid[i]) continue;
      const x = S[i * 4], y = S[i * 4 + 1], z = S[i * 4 + 2], dx = x - cp.x, dy = y - cp.y, dz = z - cp.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > mr2) continue;
      const near = d2 < nr2 || !fm;
      _sph.center.set(x, y, z); _sph.radius = S[i * 4 + 3] + (near ? marg : 0);
      if (!_frus.intersectsSphere(_sph)) continue;
      if (near && mm && sh && Math.abs(x - sh.x) > sh.r + S[i * 4 + 3] || near && mm && sh && Math.abs(z - sh.z) > sh.r + S[i * 4 + 3] || near && mm && sh && !sh.on) { for (let k = 0; k < 16; k++) mA[c * 16 + k] = M[i * 16 + k]; mC[c * 3] = Cc[i * 3]; mC[c * 3 + 1] = Cc[i * 3 + 1]; mC[c * 3 + 2] = Cc[i * 3 + 2]; c++; }
      else if (near) { for (let k = 0; k < 16; k++) nA[a * 16 + k] = M[i * 16 + k]; nC[a * 3] = Cc[i * 3]; nC[a * 3 + 1] = Cc[i * 3 + 1]; nC[a * 3 + 2] = Cc[i * 3 + 2]; a++; }
      else { for (let k = 0; k < 16; k++) fA[b * 16 + k] = M[i * 16 + k]; fC[b * 3] = Cc[i * 3]; fC[b * 3 + 1] = Cc[i * 3 + 1]; fC[b * 3 + 2] = Cc[i * 3 + 2]; b++; }
    }
    nm.count = a; nm.instanceMatrix.needsUpdate = true; nm.instanceColor.needsUpdate = true;
    if (mm) { mm.count = c; mm.instanceMatrix.needsUpdate = true; mm.instanceColor.needsUpdate = true; }
    if (fm) { fm.count = b; fm.instanceMatrix.needsUpdate = true; fm.instanceColor.needsUpdate = true; }
    this.dirty = false;
  }
}
const _lastCam = new THREE.Matrix4();
function packProps(cp) {
  const moved = !_lastCam.equals(R.camera.matrixWorld);
  if (moved) _lastCam.copy(R.camera.matrixWorld);
  for (const p of PACKS) if (moved || p.dirty) p.pack(cp);
}

// round, soft-normal puff (icosphere with radial noise) -> the chunky cartoon canopy / bush / cloud lobe
function puff(r, detail, x, y, z, seed = 1, amt = 0.08, sy = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const ux = p.getX(i), uy = p.getY(i), uz = p.getZ(i), k = 1 + (vnoise(ux * 2.3 + seed * 7.1, uz * 2.3 + uy * 1.7 + seed) - 0.5) * 2 * amt;
    p.setXYZ(i, x + ux * r * k, y + uy * r * k * sy, z + uz * r * k); n.setXYZ(i, ux, uy / sy, uz);
  }
  n.needsUpdate = true; g.normalizeNormals();
  return g;
}
// vertex colour = base colour, darkened towards the bottom / inside of the canopy (cheap baked AO)
function aoColor(g, color, y0, y1, lo = 0.55, hi = 1.08, cx = 0, cz = 0, rIn = 0) {
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let k = lerp(lo, hi, clamp((p.getY(i) - y0) / (y1 - y0 || 1), 0, 1));
    if (rIn) k *= lerp(0.8, 1, clamp(Math.hypot(p.getX(i) - cx, p.getZ(i) - cz) / rIn, 0, 1));
    col[i * 3] = color.r * k; col[i * 3 + 1] = color.g * k; col[i * 3 + 2] = color.b * k;
  }
  return col;
}
class Acc2 extends Acc { // Acc + "already coloured" geometries
  addC(g, cols) { // cols: per-vertex colours of g as given (indexed or not)
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
    const n0 = g.attributes.position.count; if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n0 * 2), 2));
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3)); g.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(n0), 1));
    this.parts.push(g.index ? g.toNonIndexed() : g); return this;
  }
}
function trunkGeo(a, r0, r1, h, col, seg = 7) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 2).translate(0, h / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0.4) { const k = 1.25; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
  g.computeVertexNormals(); a.add(g, col, null, [0.6, 1.0]);
}
// deciduous tree: trunk + branches + 7-9 overlapping puffs (oak greens or maple autumn colours)
function broadleafGeo(far, autumn) {
  const a = new Acc2(), hi = R.quality === "high";
  const bark = C(autumn ? 0x6b4a34 : 0x76512f);
  if (far) {
    a.add(new THREE.CylinderGeometry(0.32, 0.5, 4.2, 5).translate(0, 2.1, 0), bark, null, [0.6, 1]);
    const lobes = [[0, 6.1, 0, 3.4], [1.6, 5.2, 0.9, 2.4], [-1.5, 5.3, -0.8, 2.4]];
    lobes.forEach(([x, y, z, r], i) => { const g = puff(r, 0, x, y, z, i + 3, 0.05); a.addC(g, aoColor(g, autumn ? C([0xe0862e, 0xd0542c, 0xeab03a][i % 3]) : C([0x4f9c3e, 0x438d3a, 0x5daa45][i % 3]), 3.0, 9.0, 0.6, 1.08)); });
    return a.geo();
  }
  trunkGeo(a, 0.42, 0.3, 4.6, bark, 8);
  for (const [ang, tilt, len, y] of [[0.4, 0.75, 2.4, 3.2], [2.5, 0.8, 2.1, 3.6], [4.4, 0.7, 2.2, 3.0]]) {
    const g = new THREE.CylinderGeometry(0.1, 0.2, len, 5).translate(0, len / 2, 0).rotateZ(-tilt).rotateY(ang).translate(0, y, 0); a.add(g, bark, null, [0.7, 1]);
  }
  const greens = autumn ? [0xe58a2c, 0xd45a2a, 0xf0b23c, 0xe07030, 0xc9482a, 0xf3c24a] : [0x4f9c3e, 0x438d3a, 0x5daa45, 0x4a9840, 0x3c8436, 0x66b048];
  const lobes = [[0, 6.3, 0, 3.0], [2.2, 5.5, 0.8, 2.2], [-2.0, 5.6, -0.9, 2.3], [0.6, 5.3, 2.1, 2.1], [-0.7, 5.4, -2.2, 2.1], [1.3, 7.7, -0.4, 2.0], [-1.2, 7.4, 0.8, 1.9], [0.1, 8.9, 0.2, 1.5]];
  if (!hi) lobes.splice(6, 2);
  lobes.forEach(([x, y, z, r], i) => { const g = puff(r, 1, x, y, z, i + 1, 0.07); a.addC(g, aoColor(g, C(greens[i % greens.length]), 3.2, 10.2, 0.5, 1.1, 0, 0, 3.2)); });
  return a.geo();
}
// conifer: tall trunk + 4-5 stacked drooping cones with jagged skirts
function pineGeo(far) {
  const a = new Acc2(), bark = C(0x6e4a2c);
  if (far) {
    a.add(new THREE.CylinderGeometry(0.25, 0.4, 2.2, 5).translate(0, 1.1, 0), bark, null, [0.6, 1]);
    for (const [y, r, h, c] of [[1.6, 3.0, 5.0, 0x2f7440], [5.0, 2.1, 5.6, 0x3c8a4a]]) { const g = new THREE.ConeGeometry(r, h, 6, 1, true).translate(0, y + h / 2, 0); a.addC(g, aoColor(g, C(c), y, y + h, 0.55, 1.08)); }
    return a.geo();
  }
  trunkGeo(a, 0.36, 0.22, 4.0, bark, 7);
  const tiers = [[1.5, 3.1, 3.4, 0x2c6e3e], [3.4, 2.55, 3.1, 0x327a43], [5.2, 2.0, 2.8, 0x3a8748], [6.9, 1.45, 2.5, 0x43944e], [8.4, 0.95, 2.2, 0x4d9f55]];
  tiers.forEach(([y, r, h, c], ti) => {
    const seg = 10, g = new THREE.ConeGeometry(r, h, seg, 2).translate(0, y + h / 2, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i), ang = Math.atan2(pz, px), rr = Math.hypot(px, pz);
      if (Math.abs(py - y) < 0.01 && rr > 0.01) { const sk = Math.round((ang / (Math.PI * 2)) * seg * 2) % 2 ? 0.5 : -0.25; p.setY(i, py - 0.45 + sk * 0.6); p.setX(i, px * 1.06); p.setZ(i, pz * 1.06); } // jagged, drooping hem
      else if (Math.abs(py - (y + h / 2)) < 0.01) { p.setX(i, px * 1.12); p.setZ(i, pz * 1.12); } // convex mid ring
    }
    g.computeVertexNormals();
    // bias normals upward/outward so the toon ramp reads as soft needle mass, not hard facets
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { n.setY(i, n.getY(i) * 0.6 + 0.4); } g.normalizeNormals();
    a.addC(g, aoColor(g, C(c), y - 0.6, y + h, 0.5, 1.1));
  });
  return a.geo();
}
function hayGeo() {
  const a = new Acc();
  a.add(new THREE.CylinderGeometry(0.78, 0.78, 1.7, 14).rotateZ(Math.PI / 2).translate(0, 0.78, 0), 0xe6c055, null, [0.75, 1.08]);
  for (const x of [-0.45, 0.45]) a.add(new THREE.CylinderGeometry(0.8, 0.8, 0.07, 14).rotateZ(Math.PI / 2).translate(x, 0.78, 0), 0xb4852e);
  a.add(new THREE.CylinderGeometry(0.5, 0.5, 1.72, 10).rotateZ(Math.PI / 2).translate(0, 0.78, 0), 0xd4a83e);
  return a.geo();
}
function barrelGeo() {
  const a = new Acc();
  a.add(new THREE.CylinderGeometry(0.46, 0.5, 1.05, 12).translate(0, 0.53, 0), 0xffffff, null, [0.7, 1], true);
  for (const y of [0.18, 0.88]) a.add(new THREE.CylinderGeometry(0.51, 0.51, 0.09, 12).translate(0, y, 0), 0x3b4450);
  a.add(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 12).translate(0, 1.06, 0), 0x2a3038);
  return a.geo();
}
function benchGeo() {
  const a = new Acc();
  for (const z of [-0.15, 0, 0.15]) a.add(new THREE.BoxGeometry(1.8, 0.08, 0.12).translate(0, 0.5, z), 0xb5793c);
  for (const y of [0.72, 0.92]) a.add(new THREE.BoxGeometry(1.8, 0.14, 0.06).translate(0, y, -0.24), 0xa86f36);
  for (const x of [-0.8, 0.8]) { a.add(new THREE.BoxGeometry(0.1, 0.5, 0.5).translate(x, 0.25, 0), 0x2f3a46); a.add(new THREE.BoxGeometry(0.1, 0.55, 0.08).translate(x, 0.75, -0.24), 0x2f3a46); }
  return a.geo();
}
function lampGeo() {
  const a = new Acc();
  a.add(new THREE.CylinderGeometry(0.07, 0.12, 4.4, 8).translate(0, 2.2, 0), 0x2f3a46); a.add(new THREE.BoxGeometry(0.1, 0.1, 0.9).translate(0, 4.4, 0.35), 0x2f3a46);
  a.add(new THREE.BoxGeometry(0.42, 0.16, 0.6).translate(0, 4.36, 0.75), 0x2f3a46); a.add(new THREE.BoxGeometry(0.34, 0.06, 0.5).translate(0, 4.26, 0.75), 0xfff6c8);
  a.add(new THREE.CylinderGeometry(0.17, 0.22, 0.4, 8).translate(0, 0.2, 0), 0x1f2833);
  return a.geo();
}
function rockGeo(far) {
  const a = new Acc();
  a.add(lumpy(new THREE.IcosahedronGeometry(1.35, far ? 0 : 1).translate(0, 0.55, 0), 0.18, 0.8, 3), 0xb0a899, null, [0.55, 1.08]);
  if (!far) {
    a.add(lumpy(new THREE.IcosahedronGeometry(0.8, 1).translate(0.9, 0.2, 0.5), 0.2, 0.8, 7), 0xa39b8c, null, [0.6, 1.05]);
    a.add(lumpy(new THREE.IcosahedronGeometry(0.55, 0).translate(-0.9, 0.1, -0.6), 0.2, 0.8, 11), 0xbab3a4, null, [0.65, 1.05]);
    // mossy cap
    const g = lumpy(new THREE.IcosahedronGeometry(1.0, 1).scale(1.05, 0.35, 1.05).translate(0.05, 1.45, 0), 0.15, 1, 5); a.add(g, 0x6f9a44, null, [0.8, 1.05]);
  }
  return a.geo();
}
function carGeo() {
  const a = new Acc();
  a.add(new THREE.BoxGeometry(1.84, 0.62, 3.95).translate(0, 0.72, 0), 0xffffff, null, [0.75, 1], true);
  a.add(new THREE.BoxGeometry(1.6, 0.58, 2.0).translate(0, 1.3, -0.15), 0xffffff, null, [0.85, 1.02], true);
  a.add(new THREE.BoxGeometry(1.64, 0.4, 1.76).translate(0, 1.31, -0.15), 0x2b4a66); // glass band
  a.add(new THREE.BoxGeometry(1.88, 0.18, 4.0).translate(0, 0.42, 0), 0x2a2f36);
  for (const [x, z] of [[-0.88, -1.25], [0.88, -1.25], [-0.88, 1.25], [0.88, 1.25]]) { a.add(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12).rotateZ(Math.PI / 2).translate(x, 0.4, z), 0x1d2025); a.add(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 8).rotateZ(Math.PI / 2).translate(x, 0.4, z), 0xc9ced6); }
  a.add(new THREE.BoxGeometry(0.42, 0.16, 0.06).translate(-0.58, 0.8, -1.98), 0xfff3b0); a.add(new THREE.BoxGeometry(0.42, 0.16, 0.06).translate(0.58, 0.8, -1.98), 0xfff3b0);
  a.add(new THREE.BoxGeometry(0.42, 0.16, 0.06).translate(-0.58, 0.8, 1.98), 0xd03a2c); a.add(new THREE.BoxGeometry(0.42, 0.16, 0.06).translate(0.58, 0.8, 1.98), 0xd03a2c);
  return a.geo();
}
function crateGeo() {
  const a = new Acc();
  a.add(new THREE.BoxGeometry(1.7, 1.4, 1.7).translate(0, 0.7, 0), 0x5f8a4e, null, [0.75, 1]);
  for (const y of [0.1, 1.3]) a.add(new THREE.BoxGeometry(1.8, 0.2, 1.8).translate(0, y, 0), 0xe6b43a);
  for (const [x, z] of [[-0.82, -0.82], [0.82, -0.82], [-0.82, 0.82], [0.82, 0.82]]) a.add(new THREE.BoxGeometry(0.18, 1.4, 0.18).translate(x, 0.7, z), 0x3f5a36);
  a.add(new THREE.BoxGeometry(0.7, 0.34, 0.04).translate(0, 0.78, 0.87), 0xf5f1e3);
  return a.geo();
}
function fenceGeo() {
  const a = new Acc();
  for (let i = -2; i <= 2; i++) { a.add(new THREE.BoxGeometry(0.22, 1.4, 0.1).translate(i * 0.55, 0.7, 0), 0xf4efe4, null, [0.75, 1]); a.add(new THREE.ConeGeometry(0.155, 0.22, 4).rotateY(Math.PI / 4).scale(1, 1, 0.45).translate(i * 0.55, 1.51, 0), 0xf4efe4); }
  a.add(new THREE.BoxGeometry(2.6, 0.14, 0.08).translate(0, 1.1, 0.09), 0xdcd5c4); a.add(new THREE.BoxGeometry(2.6, 0.14, 0.08).translate(0, 0.42, 0.09), 0xdcd5c4);
  return a.geo();
}
function buildProps(W) {
  const q = R.q, hiS = q.shadow > 0;
  const treeMat = toonMat({}, { wind: 0.012, windBase: 2.5, rim: 0.2 });
  const treeFarMat = toonMat({}, { rim: 0.15 });
  const defs = {
    pine: [pineGeo(false), pineGeo(true), treeMat, q.treeNear, q.far, true, 9],
    oak: [broadleafGeo(false, false), broadleafGeo(true, false), treeMat, q.treeNear, q.far, true, 9],
    maple: [broadleafGeo(false, true), broadleafGeo(true, true), treeMat, q.treeNear, q.far, true, 9],
    boulder: [rockGeo(false), rockGeo(true), stdMat({}), 160, q.propFar * 1.4, true, 2.2],
    haybale: [hayGeo(), null, stdMat({}), 0, q.propFar, true, 1.2],
    barrel: [barrelGeo(), null, tintMat({}), 0, q.propFar * 0.6, true, 0.8],
    bench: [benchGeo(), null, stdMat({}), 0, q.propFar * 0.5, true, 1.1],
    lamp: [lampGeo(), null, stdMat({}), 0, q.propFar * 0.7, true, 2.6],
    car: [carGeo(), null, tintMat({}), 0, q.propFar, true, 2.2],
    crate: [crateGeo(), null, stdMat({}), 0, q.propFar, true, 1.2],
    fence: [fenceGeo(), null, stdMat({}), 0, q.propFar * 0.7, true, 1.5]
  };
  const counts = {}; for (const p of W.props) counts[p.kind] = (counts[p.kind] || 0) + 1;
  for (const kind of Object.keys(defs)) {
    const n = counts[kind] || 0; if (!n) continue; const d = defs[kind];
    const pk = new Packed(d[0], d[1], d[2], n, { nearR: d[3] || 1e9, maxR: d[4], cast: d[5] && hiS, farMat: d[1] && /pine|oak|maple/.test(kind) ? treeFarMat : null });
    pk.list = []; pk.rad = d[6]; PROP[kind] = pk;
  }
  const nTrees = (counts.pine || 0) + (counts.oak || 0) + (counts.maple || 0);
  const sa = new Acc(); sa.add(new THREE.CylinderGeometry(0.34, 0.46, 0.55, 8).translate(0, 0.27, 0), 0x7d4f28, null, [0.7, 1]); sa.add(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 8).translate(0, 0.56, 0), 0xe0b97c);
  const stump = new THREE.InstancedMesh(sa.geo(), stdMat({}), Math.max(1, nTrees)); stump.frustumCulled = false; stump.count = 0; stump.receiveShadow = true; worldGroup.add(stump);
  PROP.stump = { mesh: stump }; PROP.recs = new Map();
  const col = new THREE.Color();
  for (const p of W.props) {
    const e = PROP[p.kind]; if (!e) continue;
    const rec = { idx: -1, hp: p.hp, wob: 0, fall: -1, hidden: !!p.destroyed, yaw: p.yaw != null ? p.yaw : hash2(p.id, 7) * Math.PI * 2, dir: hash2(p.id, 13) * Math.PI * 2, stumpIdx: -1 };
    if (p.kind === "car" || p.kind === "barrel") col.setHSL(hash2(p.id, 3), p.kind === "barrel" ? 0.55 : 0.6, 0.5);
    else if (p.kind === "boulder") { const v = 0.88 + hash2(p.id, 5) * 0.2; col.setRGB(v, v * 0.99, v * 0.96); }
    else if (p.kind === "pine" || p.kind === "oak" || p.kind === "maple") { const v = 0.86 + hash2(p.id, 5) * 0.24, w = hash2(p.id, 6); col.setRGB(v * (0.94 + w * 0.12), v, v * (1.04 - w * 0.12)); }
    else col.setRGB(0.95 + hash2(p.id, 5) * 0.1, 0.95 + hash2(p.id, 6) * 0.1, 0.93 + hash2(p.id, 9) * 0.1);
    _m.identity(); rec.idx = e.push(_m, col, p.x, p.y + (p.h || 2) * 0.45, p.z, e.rad * p.scale);
    e.list.push(p); PROP.recs.set(p, rec);
    setPropMatrix(p, rec, 0);
  }
  PROP.stumpList = [];
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
function setPropMatrix(p, rec, wobAmt) {
  const e = PROP[p.kind]; if (!e) return;
  if (rec.hidden) { e.hid[rec.idx] = 1; e.dirty = true; return; }
  e.hid[rec.idx] = 0;
  _q.setFromAxisAngle(Y_AXIS, rec.yaw);
  let sx = p.scale, sy = p.scale, sz = p.scale;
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
  e.setM(rec.idx, _m);
}
function syncProps(dt) {
  if (!W_ || !PROP.recs) return;
  let stumpDirty = false;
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
    if (!p.destroyed && rec.hidden) { rec.hidden = false; rec.fall = -1; setPropMatrix(p, rec, 0); }
    if (rec.fall >= 0) {
      rec.fall += dt;
      if (rec.fall >= 0.75) { rec.hidden = true; rec.fall = -1; }
      setPropMatrix(p, rec, 0);
    } else if (rec.wob > 0.001) {
      rec.wob = Math.max(0, rec.wob - dt * 2.6);
      setPropMatrix(p, rec, Math.sin(R.time * 38) * rec.wob * rec.wob + 0);
      if (rec.wob === 0) setPropMatrix(p, rec, 0);
    }
  }
  if (stumpDirty) PROP.stump.mesh.instanceMatrix.needsUpdate = true;
}

// ---- decor: bushes (incl. forest undergrowth), flowers, pebbles, palms -------------------------------------
function groundMask(x, z) { // bilinear sample of the terrain (rock, sand, grass) mask + paint alpha
  const T = R.terrainGrid; if (!T) return null;
  const fx = (x + EXT) / T.cell, fz = (z + EXT) / T.cell, i = clamp(Math.floor(fx), 0, T.N - 2), j = clamp(Math.floor(fz), 0, T.N - 2), u = clamp(fx - i, 0, 1), v = clamp(fz - j, 0, 1);
  const k = j * T.N + i, a = (o) => lerp(lerp(T.msk[k * 3 + o], T.msk[(k + 1) * 3 + o], u), lerp(T.msk[(k + T.N) * 3 + o], T.msk[(k + T.N + 1) * 3 + o], u), v);
  const c = (o) => lerp(lerp(T.cols[k * 3 + o], T.cols[(k + 1) * 3 + o], u), lerp(T.cols[(k + T.N) * 3 + o], T.cols[(k + T.N + 1) * 3 + o], u), v);
  let pa = 0; const PD = R.paintData; if (PD && PD.data) { const px = clamp(Math.floor((x + EXT) / (2 * EXT) * PD.size), 0, PD.size - 1), pz = clamp(Math.floor((z + EXT) / (2 * EXT) * PD.size), 0, PD.size - 1); pa = PD.data[(pz * PD.size + px) * 4 + 3] / 255; }
  _gm.rock = a(0); _gm.sand = a(1); _gm.grass = a(2); _gm.paint = pa; _gm.r = c(0); _gm.g = c(1); _gm.b = c(2); return _gm;
}
const _gm = {};
function buildDecor(W) {
  const s = R.q.decor, rng = mulberry32((W.seed ^ 0x9e3779b9) >>> 0), hi = R.quality === "high";
  const bushGeo = (lobes, detail) => { const a = new Acc2(); lobes.forEach(([x, y, z, r, c], i) => { const g = puff(r, detail, x, y, z, i + 2, 0.08, 0.85); a.addC(g, aoColor(g, C(c), 0, 1.6, 0.5, 1.08)); }); return a.geo(); };
  const bush = bushGeo([[0, 0.55, 0, 0.85, 0x3f8f3a], [0.7, 0.42, 0.25, 0.62, 0x4a9a3e], [-0.55, 0.4, -0.3, 0.6, 0x37823a], [0.1, 0.95, -0.1, 0.55, 0x55a444]], hi ? 1 : 0);
  const flower = new Acc();
  for (const [fx, fz, fh] of [[0, 0, 0.34], [0.16, 0.1, 0.27], [-0.12, 0.14, 0.3], [0.05, -0.16, 0.24]]) {
    flower.add(new THREE.CylinderGeometry(0.012, 0.016, fh, 3).translate(fx, fh / 2, fz), 0x3f8a32);
    flower.add(new THREE.CircleGeometry(0.085, 6).rotateX(-Math.PI / 2 + 0.25).translate(fx, fh, fz), 0xffffff, null, null, true);
    flower.add(new THREE.CircleGeometry(0.03, 5).rotateX(-Math.PI / 2 + 0.25).translate(fx, fh + 0.008, fz + 0.002), 0xffd23f);
  }
  const pebble = new Acc();
  pebble.add(lumpy(new THREE.IcosahedronGeometry(0.3, 0).translate(0, 0.08, 0), 0.25, 0.7, 4), 0xaaa294, null, [0.6, 1.05]);
  pebble.add(lumpy(new THREE.IcosahedronGeometry(0.18, 0).translate(0.32, 0.04, 0.12), 0.25, 0.7, 9), 0x9b9386, null, [0.6, 1.05]);
  const palm = new Acc();
  for (let i = 0; i < 5; i++) palm.add(new THREE.CylinderGeometry(0.13 - i * 0.012, 0.17 - i * 0.012, 1.16, 7).translate(0, 0.58, 0).rotateZ(-0.08 * i).translate(i * 0.1, i * 1.1, 0), i % 2 ? 0x9a6a3c : 0x86592f, null, [0.8, 1]);
  const topX = 0.45, topY = 5.45;
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, g = new THREE.BufferGeometry(), L = 3.6, sw = 0.75, c = Math.cos(a), sn = Math.sin(a), px = -sn * sw, pz = c * sw;
    const v = [0, 0, 0, c * L * 0.45 + px * 0.9, 0.5, sn * L * 0.45 + pz * 0.9, c * L * 0.8 + px * 0.5, -0.1, sn * L * 0.8 + pz * 0.5, c * L, -0.9, sn * L, c * L * 0.8 - px * 0.5, -0.1, sn * L * 0.8 - pz * 0.5, c * L * 0.45 - px * 0.9, 0.5, sn * L * 0.45 - pz * 0.9];
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setIndex([0, 1, 5, 1, 2, 5, 2, 4, 5, 2, 3, 4]); g.computeVertexNormals();
    const nn = g.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setY(k, Math.abs(nn.getY(k)) + 0.6); g.normalizeNormals();
    palm.add(g, i % 2 ? 0x3d9e48 : 0x4cb456, new THREE.Matrix4().makeTranslation(topX, topY, 0), [0.6, 1.1]);
  }
  for (let i = 0; i < 3; i++) palm.add(new THREE.SphereGeometry(0.2, 7, 5).translate(topX + Math.cos(i * 2.1) * 0.25, topY - 0.25, Math.sin(i * 2.1) * 0.25), 0x6b4a22);
  const md = hi ? 1 : 0.55;
  const defs = {
    bush: [bush, toonMat({}, { wind: 0.03, windBase: 0.2, rim: 0.2 }), Math.round(900 * s), 230 * md, 1.3],
    flower: [flower.geo(), toonMat({ side: THREE.DoubleSide }, { tint: true, wind: 0.06, windBase: 0.05, rim: 0, up: true }), Math.round(900 * s), 140 * md, 0.5],
    pebble: [pebble.geo(), stdMat({}), Math.round(320 * s), 160 * md, 0.5],
    palm: [palm.geo(), toonMat({ side: THREE.DoubleSide }, { wind: 0.012, windBase: 3.0, up: true }), Math.round(110 * s), 900, 5]
  };
  const placed = {}; for (const k in defs) placed[k] = [];
  const bl = W.buildings, near = (x, z, pad) => { for (const b of bl) if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) return true; return false; };
  const trees = W.props.filter((p) => p.kind === "pine" || p.kind === "oak" || p.kind === "maple");
  const colorFlower = [0xff6f91, 0xffd23f, 0xffffff, 0xb28dff, 0xff9a3c, 0x6ee7f9, 0xff5e5e];
  for (const k of Object.keys(defs)) {
    const want = defs[k][2]; let guard = 0;
    while (placed[k].length < want && guard++ < want * 14) {
      let x, z;
      if (k === "bush" && trees.length && rng() < 0.55) { const t = trees[(rng() * trees.length) | 0], a = rng() * Math.PI * 2, r = (t.r || 1) + 1.6 + rng() * 3.5; x = t.x + Math.cos(a) * r; z = t.z + Math.sin(a) * r; } // undergrowth
      else { const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 660; x = Math.cos(a) * r; z = Math.sin(a) * r; }
      if (near(x, z, 3)) continue;
      const h = terrainH(W, x, z); if (h < 0.3) continue;
      const gm = groundMask(x, z); if (!gm) continue;
      if (k === "palm") { if (gm.sand < 0.5 || h < 0.8 || gm.paint > 0.4) continue; }
      else if (k === "pebble") { if (gm.paint > 0.5 || h < 0.6) continue; }
      else { if (gm.grass < 0.6 || gm.paint > 0.45) continue; }
      if (k === "flower" && rng() > 0.25 + 0.75 * smooth(0.45, 0.75, vnoise(x * 0.025, z * 0.025))) continue; // patches
      placed[k].push([x, h, z, rng()]);
    }
  }
  const col = new THREE.Color();
  for (const k of Object.keys(defs)) {
    const list = placed[k]; if (!list.length) continue;
    const pk = new Packed(defs[k][0], null, defs[k][1], list.length, { maxR: defs[k][3], cast: (k === "palm" || k === "bush") && R.q.shadow > 0 });
    for (let i = 0; i < list.length; i++) {
      const [x, h, z, r] = list[i], sc = k === "bush" ? 0.75 + r * 0.95 : k === "palm" ? 0.9 + r * 0.45 : 0.75 + r * 0.7;
      _m.compose(_p.set(x, h - 0.05, z), _q.setFromAxisAngle(Y_AXIS, r * 40), _s.set(sc, sc, sc));
      if (k === "flower") col.set(colorFlower[(r * 997 | 0) % colorFlower.length]); else { const v = 0.86 + r * 0.26; col.setRGB(v * (0.96 + r * 0.1), v, v * 0.95); }
      pk.push(_m, col, x, h + defs[k][4] * sc * 0.5, z, defs[k][4] * sc);
    }
  }
}

// ---- near ground cover: dense swaying grass clumps + flower sprigs that follow the camera, coloured from the terrain --
const COVER = { mesh: null, fl: null, cx: 1e9, cz: 1e9, cap: 0 };
function initCover() {
  const g = R.q.grass, blades = [], pos = [], nor = [], col = [], tint = [];
  const nb = R.quality === "high" ? 4 : 5;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + hash2(i, 3) * 0.8, rr = 0.05 + hash2(i, 5) * 0.12, bx = Math.cos(a) * rr, bz = Math.sin(a) * rr;
    const hgt = 0.24 + hash2(i, 7) * 0.2, lean = 0.08 + hash2(i, 9) * 0.1, w = 0.04 + hash2(i, 11) * 0.02, ca = Math.cos(a + 1.3), sa = Math.sin(a + 1.3);
    const ox = Math.cos(a) * lean, oz = Math.sin(a) * lean;
    const P = (t, side) => { const bend = t * t; return [bx + ox * bend + ca * w * side * (1 - t), hgt * t, bz + oz * bend + sa * w * side * (1 - t)]; };
    const v = [P(0, -1), P(0, 1), P(0.55, -1), P(0.55, 1), P(1, 0)], k = [0.8, 0.8, 0.92, 0.92, 1.06];
    for (const [ia, ib, ic] of (R.quality === "high" ? [[0, 1, 3], [0, 3, 2], [2, 3, 4]] : [[0, 1, 4]])) for (const ii of [ia, ib, ic]) { pos.push(...v[ii]); nor.push(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25); const kk = k[ii]; col.push(kk * (ii === 4 ? 1.05 : 1), kk, kk * (ii === 4 ? 0.85 : 1)); tint.push(1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); geo.normalizeNormals();
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 1)); geo.computeBoundingSphere();
  COVER.cap = g.cap; COVER.rad = g.rad; COVER.cell = g.cell;
  const m = new THREE.InstancedMesh(geo, toonMat({ side: THREE.DoubleSide }, { tint: true, wind: 0.16, windBase: 0.0, rim: 0, up: true }), COVER.cap); m.frustumCulled = false; m.count = 0; m.setColorAt(0, new THREE.Color(1, 1, 1));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.receiveShadow = true; dynGroup.add(m); COVER.mesh = m; COVER.cx = COVER.cz = 1e9;
  const fa = new Acc();
  for (const [fx, fz, fh] of [[0, 0, 0.3], [0.16, 0.1, 0.24], [-0.12, 0.13, 0.27]]) {
    fa.add(new THREE.CylinderGeometry(0.012, 0.016, fh, 3).translate(fx, fh / 2, fz), 0x3f8a32);
    fa.add(new THREE.CircleGeometry(0.11, 7).rotateX(-Math.PI / 2 + 0.3).translate(fx, fh, fz), 0xffffff, null, null, true);
    fa.add(new THREE.CircleGeometry(0.04, 5).rotateX(-Math.PI / 2 + 0.3).translate(fx, fh + 0.006, fz + 0.002), 0xffd84a);
  }
  const fm = new THREE.InstancedMesh(fa.geo(), toonMat({ side: THREE.DoubleSide }, { tint: true, wind: 0.12, windBase: 0.0, rim: 0, up: true }), Math.max(1, Math.round(COVER.cap * 0.08))); fm.frustumCulled = false; fm.count = 0; fm.setColorAt(0, new THREE.Color(1, 1, 1));
  fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); dynGroup.add(fm); COVER.fl = fm;
}
const FLOWER_COLS = [0xff6f91, 0xffd23f, 0xffffff, 0xb28dff, 0xff9a3c, 0x7ad7ff, 0xff5e5e].map((h) => new THREE.Color(h));
function updateCover() {
  const m = COVER.mesh, fm = COVER.fl, W = W_, cam = R.camera.position; if (!m) return;
  const gy = terrainH(W, cam.x, cam.z);
  if (cam.y - gy > 70) { m.count = 0; fm.count = 0; COVER.cx = 1e9; return; }
  if (Math.hypot(cam.x - COVER.cx, cam.z - COVER.cz) < 3.5 && m.count > 0) return;
  COVER.cx = cam.x; COVER.cz = cam.z;
  const rad = COVER.rad, cell = COVER.cell, x0 = Math.floor((cam.x - rad) / cell), x1 = Math.floor((cam.x + rad) / cell), z0 = Math.floor((cam.z - rad) / cell), z1 = Math.floor((cam.z + rad) / cell);
  const blds = W.buildings.filter((b) => Math.abs(b.x - cam.x) < rad + b.w && Math.abs(b.z - cam.z) < rad + b.d);
  let n = 0, nf = 0; const col = _tc, fcap = fm.instanceMatrix.count;
  for (let gz = z0; gz <= z1 && n < COVER.cap; gz++) for (let gx = x0; gx <= x1 && n < COVER.cap; gx++) {
    const hh = hash2(gx * 7 + 1, gz * 13 + 5); if (hh < 0.12) continue;
    const x = (gx + hash2(gx, gz + 99)) * cell, z = (gz + hash2(gx + 77, gz)) * cell, d = Math.hypot(x - cam.x, z - cam.z); if (d > rad) continue;
    const gm = groundMask(x, z); if (!gm || gm.grass < 0.45 || gm.paint > 0.55) continue;
    let ok = true;
    for (const b of blds) if (Math.abs(x - b.x) < b.w / 2 + 1.0 && Math.abs(z - b.z) < b.d / 2 + 1.0) { ok = false; break; }
    if (!ok) continue;
    const h = terrainH(W, x, z); if (h < 1.2) continue;
    const fade = 1 - smooth(rad * 0.6, rad, d), sc = (0.75 + hh * 0.7) * fade * (0.55 + 0.45 * gm.grass) * (1 - gm.paint * 0.6);
    const isF = nf < fcap && hash2(gx + 3, gz * 5 + 1) < 0.045 * smooth(0.4, 0.7, vnoise(x * 0.06, z * 0.06)) * 2.5;
    _m.compose(_p.set(x, h - 0.03, z), _q.setFromAxisAngle(Y_AXIS, hh * 60), _s.set(sc, sc * (0.8 + hash2(gz, gx) * 0.5), sc));
    if (isF) { fm.setMatrixAt(nf, _m); fm.setColorAt(nf, FLOWER_COLS[(hh * 977 | 0) % FLOWER_COLS.length]); nf++; continue; }
    m.setMatrixAt(n, _m);
    const v = 0.92 + hash2(gx, gz) * 0.16; col.setRGB(gm.r * v * 1.02, gm.g * v, gm.b * v * 0.92); m.setColorAt(n, col); n++;
  }
  m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  fm.count = nf; fm.instanceMatrix.needsUpdate = true; if (fm.instanceColor) fm.instanceColor.needsUpdate = true;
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
  INTER.chests = mkSet([cClosed, cOpen], W.chests.length); INTER.chestSig = -1; INTER.chestCam = new THREE.Matrix4();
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
  // (distance + frustum culled: the chest model is detailed and there are ~200 of them)
  let sig = 0; for (let i = 0; i < W.chests.length; i++) if (W.chests[i].opened) sig += i + 1;
  if (sig !== INTER.chestSig || !INTER.chestCam.equals(R.camera.matrixWorld)) {
    INTER.chestSig = sig; INTER.chestCam.copy(R.camera.matrixWorld); let nc = 0, no = 0; const cr = R.quality === "high" ? 190 : 110;
    for (const c of W.chests) {
      if (Math.abs(c.x - cam.x) > cr || Math.abs(c.z - cam.z) > cr || (c.x - cam.x) ** 2 + (c.y - cam.y) ** 2 + (c.z - cam.z) ** 2 > cr * cr) continue;
      _sph.center.set(c.x, c.y + 0.5, c.z); _sph.radius = 1.5; if (!_frus.intersectsSphere(_sph)) continue;
      if (c.opened) { setInstances(INTER.chests[1], no++, c.x, c.y, c.z, c.yaw); } else { setInstances(INTER.chests[0], nc++, c.x, c.y, c.z, c.yaw); }
    }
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
// wall edit mode of a build (0 solid, 1 door, 2 window, 3 arch; older saves only carry editDoor)
const editModeOf = (bd) => (bd.editMode != null ? bd.editMode | 0 : bd.editDoor ? 1 : 0);
function getBucket(piece, mat, em) {
  const key = piece + "|" + mat + "|" + (em | 0);
  let b = BK.buckets.get(key);
  if (!b) {
    const g = makeBuildMesh(piece, mat, em | 0); g.updateMatrixWorld(true);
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
    const key = bd.piece + "|" + bd.mat + "|" + editModeOf(bd); cnt.set(key, (cnt.get(key) || 0) + 1); list.push(bd);
  }
  for (const [key, n] of cnt) { const [pc, mt, em] = key.split("|"); growBucket(getBucket(pc, mt, +em), n); }
  let puffs = 0;
  for (const bd of list) {
    const bucket = getBucket(bd.piece, bd.mat, editModeOf(bd));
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
// Brine Storm
function initStorm() {
  stormU = { time: { value: 0 }, cx: { value: 0 }, cz: { value: 0 }, r: { value: 1000 }, camPos: { value: new THREE.Vector3() }, col: { value: C(0x23d3a6) }, col2: { value: C(0x0c7f7a) }, fogCol: { value: R.fogCol } };
  const mat = new THREE.ShaderMaterial({
    uniforms: stormU, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float time, cx, cz, r; uniform vec3 camPos, col, col2, fogCol; varying vec3 vW;` + GLSL_COMMON + `
      void main(){
        float ang = atan(vW.z - cz, vW.x - cx), arc = ang * r;
        float y = vW.y;
        float dist = length(camPos - vW), far = smoothstep(120.0, 900.0, dist);
        float n1 = fbm(vec2(arc * 0.014 + time * 0.06, y * 0.009 - time * 0.32));
        float n2 = vn(vec2(arc * 0.07, y * 0.04 - time * 0.9)) * (1.0 - far);
        float streak = smoothstep(0.42, 0.85, n1 * 0.78 + n2 * 0.38 + far * 0.08);
        float band = 0.5 + 0.5 * sin(y * 0.06 - time * 1.0 + n1 * 4.0);
        float top = 1.0 - smoothstep(180.0, 560.0, y);
        float low = exp(-max(y, 0.0) * 0.012);
        vec3 c = mix(col2, col, 0.3 + 0.5 * streak + 0.2 * band) + vec3(0.6, 1.0, 0.9) * low * 0.22;
        float a = (0.3 + 0.3 * streak + 0.2 * low) * (0.62 + 0.38 * top);
        a *= smoothstep(0.0, 14.0, dist) * (0.55 + 0.45 * smoothstep(4.0, 60.0, dist)) * (1.0 - 0.3 * far);
        float f = 1.0 - exp(-pow(dist * 0.00045, 2.0));
        gl_FragColor = linearToOutputTexel(vec4(c, clamp(a, 0.0, 0.85)));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(fogCol, 1.0)).rgb, f * 0.45);

      }`
  });
  const g = new THREE.CylinderGeometry(1, 1, 1, 160, 1, true);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 3; m.visible = false; fxGroup.add(m); R.stormMesh = m;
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
  R.sky.position.copy(cam); skyU.time.value = t; WIND.value = t;
  if (R.clouds) R.clouds.rotation.y = t * 0.0012;
  if (waterU) { waterU.time.value = t; waterU.camPos.value.copy(cam); waterU.farD.value = R.camera.far; }
  if (beamU) { beamU.time.value = t; beamU.camPos.value.copy(cam); }
  if (padTex) padTex.offset.y = -(t * 0.6 % 1);
  if (R.padGlow) R.padGlow.material.opacity = 0.75 + 0.25 * Math.sin(t * 5);
  const k = R.stormK;
  _fogT.copy(R.fogCol).lerp(R.fogColStorm, k * 0.8);
  R.scene.fog.color.copy(_fogT); R.scene.fog.density = R.fogBase * (1 + k * 5);
  R.renderer.setClearColor(_fogT, 1);
  skyU.fogCol.value.copy(_fogT); skyU.storm.value = k;
  if (waterU) { waterU.fogCol.value.copy(_fogT); waterU.fogD.value = R.scene.fog.density; waterU.storm.value = k; }
  if (stormU) stormU.fogCol.value.copy(_fogT);
  R.sun.intensity = R.sunI * (1 - 0.35 * k); R.hemi.intensity = R.hemiI * (1 - 0.1 * k);
  // shadow frustum follows the camera (texel snapped) and widens with altitude; sun placed along its direction
  const s = R.sun, d = R.sunDir;
  if (R.q.shadow) {
    const alt = W_ ? Math.max(0, cam.y - terrainH(W_, cam.x, cam.z)) : 0, sr = clamp(R.q.shadowR + alt * 0.7, R.q.shadowR, 170);
    const sc = s.shadow.camera; if (Math.abs(sc.right - sr) > 4) { sc.left = sc.bottom = -sr; sc.right = sc.top = sr; sc.updateProjectionMatrix(); s.shadow.normalBias = 0.05 + (sr * 2 / R.q.shadow) * 1.2; s.shadow.bias = -0.0004 - sr * 0.000002; }
    s.castShadow = alt < 230;
    // axis-aligned bound of the (rotated) light frustum footprint, used by Packed to pick shadow casters
    const shc = R.shadowC || (R.shadowC = { x: 0, z: 0, r: 0, on: true }), fw = _v.set(0, 0, -1).applyQuaternion(R.camera.quaternion), ah = Math.min(sr * 0.6, 20 + alt * 0.5);
    shc.x = cam.x + fw.x * ah; shc.z = cam.z + fw.z * ah; shc.r = sr * 1.42 + 6; shc.on = s.castShadow;
    const texel = (sc.right * 2) / R.q.shadow, fwd = _v.set(0, 0, -1).applyQuaternion(R.camera.quaternion);
    const ahead = Math.min(sr * 0.6, 20 + alt * 0.5), tx = Math.round((cam.x + fwd.x * ahead) / texel) * texel, tz = Math.round((cam.z + fwd.z * ahead) / texel) * texel;
    s.target.position.set(tx, 0, tz); s.position.set(tx + d.x * 500, d.y * 500, tz + d.z * 500); s.target.updateMatrixWorld(); s.updateMatrixWorld();
  } else { s.position.copy(cam).addScaledVector(d, 400); s.target.position.copy(cam); s.target.updateMatrixWorld(); }
  R.shake = Math.max(0, R.shake - dt * 2.2);
  updateFX(dt);
}

// dynamic world objects. Call once per frame after the sim step.
export function syncWorldProps(M, dt) {
  dt = dt == null ? R.dt : dt;
  if (!W_) return;
  updateFrustum();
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
  if (W_) cullWorld();
  if (R.q.post) {
    if (!POST.rt) initPost();
    R.renderer.info.autoReset = false; R.renderer.info.reset();
    renderPost();
    R.renderer.info.autoReset = true;
  } else R.renderer.render(R.scene, R.camera);
  cp.x -= sx; cp.y -= sy; cp.z -= sz;
  const inf = R.renderer.info.render; R.info.calls = inf.calls; R.info.triangles = inf.triangles;
}

export function disposeWorldScene() {
  const kill = (grp) => { if (!grp) return; grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const m of Array.isArray(o.material) ? o.material : [o.material]) { for (const k of ["map"]) if (m[k]) m[k].dispose(); m.dispose(); } } if (o.dispose && o.isInstancedMesh) o.dispose(); }); while (grp.children.length) grp.remove(grp.children[0]); };
  kill(worldGroup); kill(dynGroup); DETAIL = null; if (detailTex) { detailTex.dispose(); detailTex = null; }
  for (const k in PROP) delete PROP[k];
  PACKS.length = 0; R.terrainGrid = null; R.paintData = null;
  COVER.mesh = null; COVER.fl = null; if (R.stormMesh) fxGroup.remove(R.stormMesh); if (R.nextRing) fxGroup.remove(R.nextRing);
  BK.buckets.clear(); BK.recs.clear(); INTER.chests = INTER.jars = null; beamMesh = null; padTex = null; R.padGlow = null; W_ = null; terrainMeshes = [];
  if (fxState) { fxState.tracers.length = 0; for (const k of ["smoke", "chips", "glow", "star"]) particles[k].n = 0; for (const p of fxState.pulses) { p.active = false; p.ring.visible = p.col.visible = p.sph.visible = false; } }
  for (const k in ghosts) { fxGroup.remove(ghosts[k]); delete ghosts[k]; }
  R.stormMesh = null; R.stormK = 0;
}
