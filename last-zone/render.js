// DILLION: LAST ZONE - view layer: renderer, post-processing, sky, terrain, water and the static island.
import * as THREE from "three";
import { EffectComposer } from "../vendor/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "../vendor/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "../vendor/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "../vendor/jsm/postprocessing/UnrealBloomPass.js";
import { FXAAShader } from "../vendor/jsm/shaders/FXAAShader.js";
import { Pass, FullScreenQuad } from "../vendor/jsm/postprocessing/Pass.js";
import { mergeBufferGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";
import { HALF, CELL, N, SURF, terrainH, surfaceAt, POIS, groundAt, roadQuery, MH, MH_SHOPS } from "./world.js";
import { clamp, lerp, smooth, mulberry32, makeNoise, segDist } from "./util.js";

if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
const lin = (hex) => new THREE.Color(hex); // Color() converts sRGB hex to linear when legacyMode is off
export const R = { quality: "high", vaultDoors: new Map() };

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: "high-performance" });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const HDR = renderer.capabilities.isWebGL2 || renderer.extensions.has("EXT_color_buffer_half_float") ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.2, 4200);
  scene.fog = new THREE.FogExp2(0x9aa0a0, 0.0012);
  // stencilBuffer forces a 24-bit depth renderbuffer (16-bit z-fights across a 2 km island)
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: HDR, stencilBuffer: true }));
  const renderPass = new RenderPass(scene, camera);
  const vmScene = new THREE.Scene(), vmCam = new THREE.PerspectiveCamera(55, 1, 0.02, 10);
  const vmPass = new RenderPass(vmScene, vmCam); vmPass.clear = false; vmPass.clearDepth = true; vmPass.enabled = false;
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.45, 0.9);
  const ao = new AOPass(scene, camera, HDR);
  const grade = new ShaderPass(GRADE);
  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(ao); composer.addPass(renderPass); composer.addPass(vmPass); composer.addPass(bloom); composer.addPass(grade); composer.addPass(fxaa);
  Object.assign(R, { renderer, scene, camera, composer, renderPass, ao, bloom, grade, fxaa, vmScene, vmCam, vmPass, HDR, pr: 1 });
  // lights
  const hemi = new THREE.HemisphereLight(0xbcc8d6, 0x4a4436, 0.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 900 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.4; scene.add(sun, sun.target);
  const vmLight = new THREE.DirectionalLight(0xffffff, 2.0); vmLight.position.set(1, 2, 1); vmScene.add(vmLight, new THREE.HemisphereLight(0xc8d0d8, 0x403830, 0.8));
  R.hemi = hemi; R.sun = sun; R.vmLight = vmLight;
  makeSky();
  window.addEventListener("resize", resize);
  setQuality("high");
  return R;
}

// one scene render into an HDR target with depth, then depth-only ambient occlusion (contact shading in creases,
// wall bases, under props) composited in a single full-screen pass. High quality only.
class AOPass extends Pass {
  constructor(scene, camera, HDR) {
    super(); this.needsSwap = false; this.scene = scene; this.camera = camera;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: HDR, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.u = { tColor: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2(1, 1) }, near: { value: 0.2 }, far: { value: 4200 }, projScale: { value: 500 }, amt: { value: 0.85 }, rad: { value: 0.7 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        uniform sampler2D tColor, tDepth; uniform vec2 res; uniform float near, far, projScale, amt, rad; varying vec2 vUv;
        float lin(float d){ return near * far / (far - d * (far - near)); }
        float h12(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 col = texture2D(tColor, vUv).rgb; float d = texture2D(tDepth, vUv).x;
          if (d < 1.0 && amt > 0.0) {
            float z = lin(d);
            if (z < 160.0) {
              float rpx = clamp(rad * projScale / z, 2.5, 48.0), occ = 0.0, rot = h12(vUv * res) * 6.283;
              for (int i = 0; i < 12; i++) { float fi = float(i) + 0.5, a = fi * 2.39996 + rot, rr = sqrt(fi / 12.0) * rpx;
                float zs = lin(texture2D(tDepth, vUv + vec2(cos(a), sin(a)) * rr / res).x), dz = z - zs;
                occ += smoothstep(0.03, 0.35, dz) * (1.0 - smoothstep(rad * 2.5, rad * 5.0, dz)); }
              col *= 1.0 - amt * clamp(occ / 12.0 * 1.4, 0.0, 0.8) * (1.0 - smoothstep(90.0, 160.0, z));
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }` }));
  }
  setSize(w, h) { this.rt.setSize(w, h); this.u.res.value.set(w, h); }
  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera; this.u.near.value = cam.near; this.u.far.value = cam.far;
    this.u.projScale.value = this.u.res.value.y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, cam);
    this.u.tColor.value = this.rt.texture; this.u.tDepth.value = this.rt.depthTexture;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer); this.quad.render(renderer);
  }
}

export const GRADE = {
  uniforms: {
    tDiffuse: { value: null }, exposure: { value: 1 }, sat: { value: 0.84 }, contrast: { value: 0.3 }, vig: { value: 0.42 }, grain: { value: 0.04 }, time: { value: 0 },
    res: { value: new THREE.Vector2(1, 1) }, warm: { value: new THREE.Vector3(1.0, 0.8, 0.58) }, cool: { value: new THREE.Vector3(0.22, 0.38, 0.46) }, lift: { value: 0.012 },
    gas: { value: 0 }, hurt: { value: 0 }, desat: { value: 0 }, scope: { value: 0 }, split: { value: 1 }
  },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float exposure, sat, contrast, vig, grain, time, lift, gas, hurt, desat, scope, split; uniform vec2 res; uniform vec3 warm, cool;
    varying vec2 vUv;
    vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c){
      const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      c *= exposure / 0.6; c = I * c; c = RRTAndODTFit(c); c = O * c; return clamp(c, 0.0, 1.0);
    }
    vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5; float r2 = dot(d, d);
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = toSRGB(aces(c));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float sh = 1.0 - smoothstep(0.0, 0.5, l), hi = smoothstep(0.45, 1.0, l);
      c += ((cool - vec3(0.4)) * 0.18 * sh + (warm - vec3(0.65)) * 0.14 * hi) * split;
      c = mix(vec3(l), c, sat * (1.0 - desat));
      c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
      c += lift;
      // gas: toxic rust haze
      vec3 gcol = vec3(0.78, 0.42, 0.16);
      c = mix(c, c * 0.55 + gcol * 0.45 * (0.6 + l), gas * 0.75);
      c *= 1.0 - (vig + gas * 0.35) * smoothstep(0.12, 0.62, r2 * 1.6);
      // damage: desaturate + red edge
      c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))), hurt * 0.5);
      c += vec3(0.45, 0.02, 0.0) * hurt * smoothstep(0.08, 0.5, r2 * 1.8);
      c += (hash(vUv * res + fract(time) * 91.7) - 0.5) * grain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`
};

export function resize() {
  const { renderer, composer, camera, fxaa, grade, vmCam } = R;
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(R.pr); composer.setPixelRatio(R.pr);
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix(); vmCam.aspect = w / h; vmCam.updateProjectionMatrix();
  const W = Math.floor(w * R.pr), H = Math.floor(h * R.pr);
  fxaa.material.uniforms.resolution.value.set(1 / W, 1 / H); grade.uniforms.res.value.set(W, H);
}
export function setQuality(level) {
  R.quality = level; const hi = level === "high";
  R.pr = hi ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 1) * 0.75;
  R.bloom.enabled = hi; R.ao.enabled = hi; R.renderPass.enabled = !hi; R.grade.uniforms.grain.value = hi ? 0.03 : 0.02;
  R.sun.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024);
  if (R.sun.shadow.map) { R.sun.shadow.map.dispose(); R.sun.shadow.map = null; }
  if (R.treeMeshes) for (const m of R.treeMeshes) m.castShadow = hi;
  R.scene.fog.density = R.fogBase ? R.fogBase * (hi ? 1 : 1.25) : R.scene.fog.density;
  resize();
}

// ---------------------------------------------------------------------------------------------
// sky
const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, cloud: { value: 0.5 }, cloudCol: { value: new THREE.Color() }, cloudDark: { value: new THREE.Color() }, time: { value: 0 }, haze: { value: new THREE.Color() } };
function makeSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform vec3 top, mid, bot, sunCol, sunDir, cloudCol, cloudDark, haze; uniform float cloud, time; varying vec3 vD;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += vn(p) * a; p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD); float h = d.y;
        vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h, 0.0, 1.0), 0.5)) : mix(mid, bot, pow(clamp(-h * 3.0, 0.0, 1.0), 0.6));
        vec3 sd = normalize(sunDir); float s = max(dot(d, sd), 0.0);
        c += sunCol * (smoothstep(0.9993, 0.9997, s) * 8.0 + pow(s, 60.0) * 1.0 + pow(s, 8.0) * 0.35 + pow(s, 2.5) * 0.12);
        if (h > 0.0 && cloud > 0.0) {
          vec2 uv = d.xz / (h + 0.1) * 1.4 + vec2(time * 0.003, time * 0.001);
          float n = fbm(uv) * 0.7 + fbm(uv * 3.3 + 3.0) * 0.3;
          float cov = smoothstep(0.66 - cloud * 0.36, 0.95, n) * smoothstep(0.0, 0.1, h);
          float lit = 0.4 + 0.6 * pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sd.x, 0.0, sd.z))), 0.0), 2.0);
          vec3 cc = mix(cloudDark, cloudCol, lit * (0.5 + 0.5 * n)) + sunCol * pow(s, 6.0) * 0.4;
          c = mix(c, cc, cov * 0.9);
        }
        c = mix(c, haze, exp(-max(h, 0.0) * 14.0) * 0.55 * step(-0.02, h));
        gl_FragColor = vec4(c, 1.0);
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3600, 32, 16), mat); sky.frustumCulled = false; sky.renderOrder = -10;
  R.scene.add(sky); R.sky = sky;
  R.envScene = new THREE.Scene(); R.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  R.envGround = new THREE.Mesh(new THREE.CircleGeometry(48, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3a30 })); R.envGround.position.y = -3; R.envScene.add(R.envGround);
  R.pmrem = new THREE.PMREMGenerator(R.renderer);
}
function updateEnv() { try { const rt = R.pmrem.fromScene(R.envScene, 0.03); if (R.envRT) R.envRT.dispose(); R.envRT = rt; R.scene.environment = rt.texture; if (R.vmScene) R.vmScene.environment = rt.texture; } catch (e) { /* ignore */ } }
export const PRESETS = {
  daylight: { sunEl: 48, sunAz: 205, sunCol: [1.0, 0.95, 0.86], sunI: 2.5, hemiSky: 0xb4ccea, hemiGround: 0x6a6450, hemiI: 0.62, top: 0x2f68b4, mid: 0xaecbe6, bot: 0x6d7472, fog: 0xb9c8d6, fogD: 0.00045, cloud: 0.4, cloudCol: 0xffffff, cloudDark: 0x9aa6b4, exp: 0.95, water: 0x24586a, sat: 1.02, split: 0.35, contrast: 0.22, vig: 0.3 },
  golden: { sunEl: 17, sunAz: 300, sunCol: [1.0, 0.74, 0.5], sunI: 2.2, hemiSky: 0x9fb2c8, hemiGround: 0x5a5040, hemiI: 0.5, top: 0x3f6589, mid: 0xd4b08a, bot: 0x5f6466, fog: 0xa49c8e, fogD: 0.0006, cloud: 0.45, cloudCol: 0xf0d2b4, cloudDark: 0x6c6670, exp: 0.92, water: 0x2a4a56, sat: 0.92, split: 0.8, contrast: 0.28, vig: 0.38 },
  overcast: { sunEl: 38, sunAz: 60, sunCol: [0.86, 0.88, 0.9], sunI: 1.25, hemiSky: 0xb7c0c6, hemiGround: 0x4c4a44, hemiI: 0.7, top: 0x6b7680, mid: 0xa7adaf, bot: 0x6a6f70, fog: 0x9da3a5, fogD: 0.00095, cloud: 1.0, cloudCol: 0xc4c8ca, cloudDark: 0x6d7378, exp: 1.08, water: 0x34474d, sat: 0.82, split: 0.9, contrast: 0.3, vig: 0.4 }
};
export function applyPreset(name) {
  const P = PRESETS[name] || PRESETS.daylight; R.preset = name;
  const el = P.sunEl * Math.PI / 180, az = P.sunAz * Math.PI / 180;
  R.sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
  skyU.sunDir.value.copy(R.sunDir); skyU.sunCol.value.setRGB(...P.sunCol).multiplyScalar(1.4);
  skyU.top.value.set(P.top); skyU.mid.value.set(P.mid); skyU.bot.value.set(P.bot); skyU.cloud.value = P.cloud; skyU.cloudCol.value.set(P.cloudCol); skyU.cloudDark.value.set(P.cloudDark);
  R.sun.color.setRGB(...P.sunCol); R.sun.intensity = P.sunI; R.hemi.color.set(P.hemiSky); R.hemi.groundColor.set(P.hemiGround); R.hemi.intensity = P.hemiI;
  R.scene.fog.color.set(P.fog); R.fogBase = P.fogD; R.scene.fog.density = P.fogD * (R.quality === "high" ? 1 : 1.25);
  const gu = R.grade.uniforms; gu.exposure.value = P.exp; gu.sat.value = P.sat; gu.split.value = P.split; gu.contrast.value = P.contrast; gu.vig.value = P.vig; skyU.haze.value.set(P.fog);
  if (R.waterU) { R.waterU.deep.value.set(P.water); R.waterU.sunDir.value.copy(R.sunDir); R.waterU.sunCol.value.setRGB(...P.sunCol); R.waterU.skyCol.value.set(P.mid).lerp(new THREE.Color(P.top), 0.55); R.waterU.fogCol.value.set(P.fog); }
  R.vmLight.color.setRGB(...P.sunCol);
  R.envGround.material.color.set(P.hemiGround); updateEnv();
}
export function updateSun(x, z) {
  const s = R.sun, d = R.sunDir;
  const frustum = s.shadow.camera.right || 70;
  const mapSize = (s.shadow && s.shadow.mapSize && s.shadow.mapSize.x) || 2048;
  const texel = (frustum * 2) / mapSize;
  const hl = Math.hypot(d.z, d.x) || 1;
  const rx = d.z / hl, rz = -d.x / hl;
  const ux = d.y * rz, uy = d.z * rx - d.x * rz, uz = -d.y * rx;
  const u = Math.round((x * rx + z * rz) / texel) * texel;
  const v = Math.round((x * ux + z * uz) / texel) * texel;
  const w = x * d.x + z * d.z;
  const px = rx * u + ux * v + d.x * w;
  const py = uy * v + d.y * w;
  const pz = rz * u + uz * v + d.z * w;
  const k = py / (d.y || 1);
  const tx = px - d.x * k, tz = pz - d.z * k;
  s.position.set(tx + d.x * 400, d.y * 400, tz + d.z * 400);
  s.target.position.set(tx, 0, tz);
  s.updateMatrixWorld();
  s.target.updateMatrixWorld();
}

// ---------------------------------------------------------------------------------------------
// procedural textures
export function canvasTex(w, h, draw, srgb = true, rep = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.encoding = THREE.sRGBEncoding; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4; return t;
}
function noise(x, w, h, base, amt, n, sz = 2, seed = 1) {
  const r = mulberry32(seed); x.fillStyle = base; x.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = Math.floor(r() * 255); x.fillStyle = `rgba(${v},${v},${v},${amt})`; const s = sz * (0.5 + r()); x.fillRect(r() * w, r() * h, s, s); }
}
const TX = {};
function makeTextures() {
  TX.ground = canvasTex(256, 256, (x, w, h) => { noise(x, w, h, "#d8d8d8", 0.12, 9000, 3, 3); noise2(x, w, h); });
  function noise2(x, w, h) { const r = mulberry32(9); for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(40,40,30,${0.05 + r() * 0.07})`; x.beginPath(); x.arc(r() * w, r() * h, 3 + r() * 12, 0, 7); x.fill(); } }
  TX.plaster = canvasTex(256, 256, (x, w, h) => { noise(x, w, h, "#e6e1d6", 0.08, 6000, 2, 4); x.fillStyle = "rgba(60,50,40,0.18)"; x.fillRect(0, h - 18, w, 18); for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(70,60,50,${0.03 + Math.random() * 0.05})`; x.fillRect(Math.random() * w, Math.random() * h * 0.8, 4 + Math.random() * 30, 40 + Math.random() * 120); } });
  TX.brick = canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#7a6a5e"; x.fillRect(0, 0, w, h); const r = mulberry32(5); for (let j = 0; j < 16; j++) for (let i = 0; i < 8; i++) { const v = 150 + r() * 60; x.fillStyle = `rgb(${v},${v * 0.62},${v * 0.48})`; x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14); } });
  TX.wood = canvasTex(256, 256, (x, w, h) => { const r = mulberry32(6); for (let i = 0; i < 16; i++) { const v = 150 + r() * 50; x.fillStyle = `rgb(${v},${v * 0.8},${v * 0.62})`; x.fillRect(i * 16, 0, 16, h); x.fillStyle = "rgba(30,20,10,0.5)"; x.fillRect(i * 16, 0, 1.5, h); } noise(x, 0, 0, "#000", 0, 0); for (let k = 0; k < 2500; k++) { x.fillStyle = `rgba(40,25,10,${r() * 0.12})`; x.fillRect(r() * w, r() * h, 1, 6 + r() * 20); } });
  TX.metal = canvasTex(256, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 32, 0); g.addColorStop(0, "#cfd2d0"); g.addColorStop(0.5, "#8f9492"); g.addColorStop(1, "#cfd2d0"); x.fillStyle = g; for (let i = 0; i < 8; i++) { x.save(); x.translate(i * 32, 0); x.fillRect(0, 0, 32, h); x.restore(); } const r = mulberry32(7); for (let k = 0; k < 60; k++) { x.fillStyle = `rgba(110,60,30,${r() * 0.18})`; x.fillRect(r() * w, r() * h, 2 + r() * 8, 10 + r() * 60); } });
  TX.concrete = canvasTex(256, 256, (x, w, h) => { noise(x, w, h, "#aeaca6", 0.1, 7000, 2, 8); x.strokeStyle = "rgba(60,60,60,0.35)"; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2); x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke(); const r = mulberry32(10); for (let k = 0; k < 20; k++) { x.fillStyle = `rgba(50,45,40,${0.03 + r() * 0.06})`; x.fillRect(r() * w, r() * h, 6 + r() * 30, 30 + r() * 90); } });
  TX.tower = canvasTex(256, 256, (x, w, h) => { // 2x2 bays of curtain wall with blinds and reflections
    const r = mulberry32(21); x.fillStyle = "#b9b7b0"; x.fillRect(0, 0, w, h);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const X = i * 128, Y = j * 128; const g = x.createLinearGradient(X, Y + 16, X + 40, Y + 120); g.addColorStop(0, "#6f8798"); g.addColorStop(0.5, "#3d5262"); g.addColorStop(1, "#1f2b35"); x.fillStyle = g; x.fillRect(X + 8, Y + 14, 112, 98);
      const bl = r() * 0.7; x.fillStyle = "rgba(205,200,185,0.85)"; x.fillRect(X + 8, Y + 14, 112, 98 * bl * (r() < 0.5 ? 1 : 0.3));
      x.fillStyle = "rgba(255,255,255,0.10)"; x.beginPath(); x.moveTo(X + 8, Y + 112); x.lineTo(X + 70, Y + 14); x.lineTo(X + 100, Y + 14); x.lineTo(X + 38, Y + 112); x.fill();
      x.fillStyle = "#33383d"; x.fillRect(X + 62, Y + 14, 4, 98); x.fillRect(X + 8, Y + 60, 112, 3);
      x.fillStyle = "#8d8a83"; x.fillRect(X, Y + 112, 128, 16);
    } });
  TX.glass = canvasTex(128, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#41505c"); g.addColorStop(1, "#1d252c"); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = "#2c2f31"; x.fillRect(0, 0, 6, h); x.fillRect(0, 0, w, 6); });
  TX.roof = canvasTex(256, 256, (x, w, h) => { noise(x, w, h, "#77736c", 0.12, 8000, 2, 12); x.strokeStyle = "rgba(40,40,40,0.4)"; for (let i = 0; i < 4; i++) { x.strokeRect(i * 64 + 4, 4, 56, 120); } });
  TX.tiles = canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#6a3b2c"; x.fillRect(0, 0, w, h); for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const v = 0.75 + Math.random() * 0.3; x.fillStyle = `rgb(${130 * v},${70 * v},${50 * v})`; x.fillRect(i * 16 + (j % 2) * 8, j * 16, 15, 13); x.fillStyle = "rgba(0,0,0,0.3)"; x.fillRect(i * 16 + (j % 2) * 8, j * 16 + 13, 15, 3); } });
  TX.road = canvasTex(128, 512, (x, w, h) => { noise(x, w, h, "#55524d", 0.15, 9000, 2, 13); const r = mulberry32(131);
    for (const cx of [0.27, 0.73]) { const g = x.createLinearGradient((cx - 0.12) * w, 0, (cx + 0.12) * w, 0); g.addColorStop(0, "rgba(20,20,22,0)"); g.addColorStop(0.5, "rgba(20,20,22,0.22)"); g.addColorStop(1, "rgba(20,20,22,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    for (let k = 0; k < 7; k++) { const pw = 20 + r() * 50, ph = 20 + r() * 90; x.fillStyle = `rgba(${r() < 0.5 ? "35,35,37" : "88,84,78"},${0.35 + r() * 0.3})`; x.fillRect(r() * (w - pw), r() * h, pw, ph); }
    x.strokeStyle = "rgba(18,18,18,0.75)"; x.lineWidth = 1.2; for (let k = 0; k < 9; k++) { let px = r() * w, py = r() * h; x.beginPath(); x.moveTo(px, py); for (let i = 0; i < 9; i++) { px += (r() - 0.5) * 22; py += 4 + r() * 12; x.lineTo(px, py); } x.stroke(); }
    for (let j = 0; j < h; j += 128) { x.fillStyle = "rgba(222,206,150,0.85)"; x.fillRect(w / 2 - 2.5, j, 5, 64); }
    x.fillStyle = "rgba(232,232,228,0.75)"; for (let j = 0; j < h; j += 4) { if (r() < 0.06) continue; x.fillRect(5, j, 4, 4); x.fillRect(w - 9, j, 4, 4); }
    x.fillStyle = "rgba(90,80,62,0.35)"; for (let k = 0; k < 220; k++) { const ex = r() < 0.5 ? r() * 6 : w - r() * 6; x.fillRect(ex, r() * h, 2 + r() * 3, 2 + r() * 4); } });
  TX.runway = canvasTex(256, 512, (x, w, h) => { noise(x, w, h, "#4a4844", 0.12, 9000, 2, 14); x.fillStyle = "rgba(235,235,230,0.85)"; for (let j = 0; j < h; j += 64) x.fillRect(w / 2 - 3, j, 6, 36); x.fillRect(6, 0, 5, h); x.fillRect(w - 11, 0, 5, h); });
  TX.crate = canvasTex(128, 128, (x, w, h) => { x.fillStyle = "#4d5233"; x.fillRect(0, 0, w, h); x.strokeStyle = "#2b2e1c"; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6); x.fillStyle = "#ff7a45"; x.fillRect(0, 54, w, 20); x.fillStyle = "#1a1a12"; x.font = "bold 16px sans-serif"; x.fillText("Z-9", 46, 70); });
  TX.container = canvasTex(256, 64, (x, w, h) => { const g = x.createLinearGradient(0, 0, 12, 0); g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, "#b8b8b8"); g.addColorStop(1, "#ffffff"); for (let i = 0; i < w; i += 12) { x.fillStyle = g; x.save(); x.translate(i, 0); x.fillRect(0, 0, 12, h); x.restore(); } x.fillStyle = "rgba(90,50,20,0.25)"; for (let k = 0; k < 30; k++) x.fillRect(Math.random() * w, Math.random() * h, 3, 10); });
  TX.field = [canvasTex(64, 64, (x, w, h) => { x.fillStyle = "#a89656"; x.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 8) { x.fillStyle = "#c2ad66"; x.fillRect(i, 0, 5, h); } }), canvasTex(64, 64, (x, w, h) => { x.fillStyle = "#4f5a2c"; x.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 8) { x.fillStyle = "#6c7a38"; x.fillRect(i, 0, 5, h); } }), canvasTex(64, 64, (x, w, h) => { x.fillStyle = "#5a4636"; x.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 8) { x.fillStyle = "#6e5845"; x.fillRect(i, 0, 4, h); } })];
  // facade windows atlas (2x2): blinds, curtains, dark reflective, shopfront with shelves
  TX.win = canvasTex(256, 256, (x, w, h) => { const r = mulberry32(41);
    const glass = (X, Y, W2, H2) => { const g = x.createLinearGradient(X, Y, X + W2 * 0.4, Y + H2); g.addColorStop(0, "#7a8e9a"); g.addColorStop(0.45, "#33454f"); g.addColorStop(1, "#1a242a"); x.fillStyle = g; x.fillRect(X, Y, W2, H2); x.fillStyle = "rgba(255,255,255,0.12)"; x.beginPath(); x.moveTo(X, Y + H2 * 0.8); x.lineTo(X + W2 * 0.55, Y); x.lineTo(X + W2 * 0.8, Y); x.lineTo(X + W2 * 0.2, Y + H2); x.lineTo(X, Y + H2); x.fill(); };
    const frame = (X, Y) => { x.fillStyle = "#e4ddd0"; x.fillRect(X, Y, 128, 128); x.fillStyle = "#3a3630"; x.fillRect(X + 10, Y + 8, 108, 112); };
    frame(0, 0); glass(14, 12, 100, 104); for (let k = 0; k < 13; k++) { x.fillStyle = k % 2 ? "rgba(214,206,186,0.95)" : "rgba(190,182,160,0.95)"; x.fillRect(14, 12 + k * 4, 100, 4); } x.fillStyle = "#e4ddd0"; x.fillRect(62, 12, 4, 104);
    frame(128, 0); glass(142, 12, 100, 104); x.fillStyle = "#8a3a2e"; x.fillRect(142, 12, 30, 104); x.fillRect(212, 12, 30, 104); x.fillStyle = "rgba(0,0,0,0.25)"; for (let k = 0; k < 6; k++) { x.fillRect(146 + k * 4, 12, 1.5, 104); x.fillRect(216 + k * 4, 12, 1.5, 104); } x.fillStyle = "#e4ddd0"; x.fillRect(190, 12, 4, 104);
    frame(0, 128); glass(14, 140, 100, 104); x.fillStyle = "rgba(255,220,160,0.18)"; if (r() < 2) x.fillRect(20, 150, 40, 60); x.fillStyle = "#e4ddd0"; x.fillRect(14, 186, 100, 4);
    x.fillStyle = "#2a2a28"; x.fillRect(128, 128, 128, 128); glass(132, 132, 120, 120);
    for (let k = 0; k < 3; k++) { x.fillStyle = "rgba(60,48,36,0.9)"; x.fillRect(136, 160 + k * 30, 46, 4); x.fillRect(204, 160 + k * 30, 44, 4); for (let i = 0; i < 9; i++) { x.fillStyle = ["#c84a2a", "#e8c84a", "#4a8a4a", "#3a5a9a", "#d8d0c0"][Math.floor(r() * 5)]; x.fillRect(138 + i * 5, 148 + k * 30, 4, 12); x.fillRect(206 + i * 4.6, 148 + k * 30, 3.5, 12); } }
    x.fillStyle = "#1c2226"; x.fillRect(184, 150, 22, 102); x.fillStyle = "#6a6a66"; x.fillRect(184, 132, 2, 120); x.fillRect(206, 132, 2, 120); x.fillRect(128, 128, 128, 4); });
  TX.paver = canvasTex(256, 256, (x, w, h) => { noise(x, w, h, "#b4b0a6", 0.08, 5000, 2, 44); const r = mulberry32(45); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const v = 0.9 + r() * 0.16; x.fillStyle = `rgba(${Math.floor(170 * v)},${Math.floor(166 * v)},${Math.floor(156 * v)},0.55)`; x.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); } x.strokeStyle = "rgba(70,66,60,0.55)"; x.lineWidth = 1.5; for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32, h); x.stroke(); x.beginPath(); x.moveTo(0, i * 32); x.lineTo(w, i * 32); x.stroke(); } for (let k = 0; k < 14; k++) { x.fillStyle = `rgba(40,36,30,${0.05 + r() * 0.08})`; x.beginPath(); x.arc(r() * w, r() * h, 4 + r() * 14, 0, 7); x.fill(); } });
  TX.smoke = canvasTex(64, 64, (x, w, h) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.5, "rgba(255,255,255,0.5)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h); }, false, false);
}
export { TX };

// ---------------------------------------------------------------------------------------------
// geometry accumulator (non-indexed)
export class Acc {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  tri(a, b, c, n, col, ua, ub, uc) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.n.push(...n); this.c.push(col.r, col.g, col.b); } this.u.push(...ua, ...ub, ...uc); }
  quad(a, b, c, d, n, col, ua, ub, uc, ud) { this.tri(a, b, c, n, col, ua, ub, uc); this.tri(a, c, d, n, col, ua, uc, ud); }
  // world-UV box; top faces may go to another accumulator
  box(x0, x1, y0, y1, z0, z1, col, us = 4, top = this, faces = 63, vs = us) {
    const U = (a, b) => [a / us, b / vs];
    if (faces & 1) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, U(-z1, y0), U(-z0, y0), U(-z0, y1), U(-z1, y1));
    if (faces & 2) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, U(z0, y0), U(z1, y0), U(z1, y1), U(z0, y1));
    if (faces & 4) top.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, U(x0, -z1), U(x1, -z1), U(x1, -z0), U(x0, -z0));
    if (faces & 8) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, U(x0, z0), U(x1, z0), U(x1, z1), U(x0, z1));
    if (faces & 16) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, U(x0, y0), U(x1, y0), U(x1, y1), U(x0, y1));
    if (faces & 32) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, U(-x1, y0), U(-x0, y0), U(-x0, y1), U(-x1, y1));
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere(); return g;
  }
  get empty() { return this.p.length === 0; }
}
function addMesh(geo, mat, cast = true, recv = true, parent = R.scene) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; m.matrixAutoUpdate = false; m.updateMatrix(); parent.add(m); return m; }
const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o));

// ---------------------------------------------------------------------------------------------
// static island
export function buildIsland(W) {
  makeTextures();
  const scene = R.scene; R.W = W;
  buildTerrain(W);
  buildWater(W);
  buildRoads(W);
  buildFields(W);
  buildBuildings(W);
  buildProps(W);
  buildNature(W);
  buildSpecials(W);
  buildDetails(W);
  buildDress(W);
  buildDistrict(W);
  makeCover(W);
}

const SCOL = {
  [SURF.WATER]: 0x8d8264, [SURF.SAND]: 0xc6b38c, [SURF.GRASS]: 0x67703f, [SURF.ROCK]: 0x85817a, [SURF.FARM]: 0x6f5b45, [SURF.ROAD]: 0x6a6660, [SURF.CONCRETE]: 0x8f8d86, [SURF.DIRT]: 0x7a6a52
};
function buildTerrain(W) {
  const CH = 50, nC = (N - 1) / CH, mat = std({ map: TX.ground, vertexColors: true, roughness: 0.95 });
  // ground shader: tiling breakup + world-space detail. tmask = (grass, slope, sand):
  // bare-dirt and dry patches on grass, layered rock strata on steep slopes, wet dark sand at the waterline.
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = "attribute vec3 tmask; varying vec3 vTM; varying vec3 vWP;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vTM = tmask; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "varying vec3 vTM; varying vec3 vWP;\n float th21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\n float tvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(th21(i), th21(i + vec2(1, 0)), f.x), mix(th21(i + vec2(0, 1)), th21(i + vec2(1, 1)), f.x), f.y); }\n" + sh.fragmentShader
      .replace("#include <map_fragment>", `
      vec4 t1 = texture2D(map, vUv); vec4 t2 = texture2D(map, vUv * 0.071 + 0.31); vec4 t3 = texture2D(map, vUv * 3.7);
      vec3 tex = t1.rgb * (0.55 + t2.rgb * 0.6) * (0.8 + t3.rgb * 0.25);
      float n1 = tvn(vWP.xz * 0.035), n2 = tvn(vWP.xz * 0.16 + 7.3), n3 = tvn(vWP.xz * 0.9 - 3.1);
      vec3 base = vColor; float g = vTM.x;
      base *= mix(1.0, 0.84 + 0.32 * n2, g);
      base = mix(base, base * vec3(1.22, 1.1, 0.72), g * smoothstep(0.58, 0.78, n1) * 0.55);
      float dirt = g * smoothstep(0.7, 0.84, n1 * 0.5 + n2 * 0.32 + n3 * 0.18);
      base = mix(base, vec3(0.13, 0.095, 0.06) * (0.8 + 0.45 * n3), dirt * 0.85);
      float rk = smoothstep(0.42, 0.72, vTM.y + (n2 - 0.5) * 0.3);
      float strata = 0.72 + 0.38 * sin(vWP.y * 1.9 + n2 * 5.0 + n3 * 1.5);
      base = mix(base, vec3(0.19, 0.18, 0.16) * strata * (0.85 + 0.3 * n3), rk);
      float wet = vTM.z * (1.0 - smoothstep(0.15, 1.5, vWP.y));
      base *= 1.0 - wet * 0.42;
      diffuseColor.rgb *= base * tex;`)
      .replace("#include <color_fragment>", "")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.42, wet) * (1.0 - rk * 0.12);");
  };
  mat.customProgramCacheKey = () => "terrain2";
  const col = new THREE.Color(), tmp = new THREE.Color();
  const r = mulberry32(77), nzT = makeNoise(4242);
  const vcol = new Float32Array(N * N * 3), tmk = new Float32Array(N * N * 3);
  const farm = POIS.find((p) => p.id === "farm"), yards = W.buildings.filter((b) => b.enter && b.type === "house");
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = i * CELL - HALF, z = j * CELL - HALF, h = W.H[k], s = W.S[k];
    col.set(SCOL[s] || SCOL[SURF.GRASS]);
    if (s === SURF.GRASS) {
      const v = Math.sin(x * 0.013 + Math.cos(z * 0.011) * 2) * 0.5 + 0.5; tmp.set(0x4f5a2f); col.lerp(tmp, v * 0.45); tmp.set(0x8a8450); col.lerp(tmp, clamp((h - 30) / 40, 0, 0.35));
      // mud around the farm yard, worn yards round village houses
      const fd = Math.hypot(x - farm.x, z - farm.z); if (fd < 190) { const m = (1 - smooth(60, 190, fd)) * smooth(0.45, 0.7, nzT.fbm(x * 0.03, z * 0.03, 3)); tmp.set(0x5a4a34); col.lerp(tmp, m * 0.75); }
      for (const b of yards) { const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1); if (dx < 9 && dz < 9) { tmp.set(0x6a5c42); col.lerp(tmp, (1 - Math.max(dx, dz) / 9) * 0.35); break; } }
    }
    if (s === SURF.SAND) { tmp.set(0x9c8f6c); col.lerp(tmp, clamp((1.4 - h) / 3, 0, 1) * 0.6); tmp.set(0xd2c29a); col.lerp(tmp, smooth(0.55, 0.8, nzT.vn(x * 0.05, z * 0.05)) * 0.3); }
    if (s === SURF.WATER) { tmp.set(0x5c5844); col.lerp(tmp, clamp(-h / 12, 0, 1)); }
    if (s === SURF.ROCK) { tmp.set(0x6d6860); col.lerp(tmp, nzT.vn(x * 0.07, z * 0.07) * 0.5); }
    // painted road cells along country roads are verge, not tarmac (the asphalt is its own ribbon); the airfield keeps its tarmac
    const airf = x > -565 && x < -475 && z > -225 && z < 465; if (s === SURF.ROAD && !airf) { tmp.set(0x6f6450); col.lerp(tmp, 0.75); tmp.set(0x5d6638); col.lerp(tmp, nzT.vn(x * 0.09, z * 0.09) * 0.45); }
    // neighbour smoothing of surface edges
    const ii = Math.min(N - 2, i), jj = Math.min(N - 2, j);
    if (W.S[jj * N + ii + 1] !== s || W.S[(jj + 1) * N + ii] !== s) { const s2 = W.S[jj * N + ii + 1] !== s ? W.S[jj * N + ii + 1] : W.S[(jj + 1) * N + ii]; tmp.set(SCOL[s2] || SCOL[SURF.GRASS]); col.lerp(tmp, 0.35); }
    const vv = 0.92 + r() * 0.12; vcol[k * 3] = col.r * vv; vcol[k * 3 + 1] = col.g * vv; vcol[k * 3 + 2] = col.b * vv;
    const a = W.H[j * N + Math.max(0, i - 1)], b = W.H[j * N + Math.min(N - 1, i + 1)], c = W.H[Math.max(0, j - 1) * N + i], d = W.H[Math.min(N - 1, j + 1) * N + i];
    tmk[k * 3] = s === SURF.GRASS ? 1 : s === SURF.FARM ? 0.4 : s === SURF.ROAD && !airf ? 0.5 : 0; tmk[k * 3 + 1] = s === SURF.ROAD || s === SURF.CONCRETE || s === SURF.FARM ? 0 : clamp(Math.hypot(b - a, d - c) / (2 * CELL), 0, 1.2); tmk[k * 3 + 2] = s === SURF.SAND || s === SURF.WATER ? 1 : 0;
  }
  R.tcol = vcol;
  R.terrain = [];
  for (let cj = 0; cj < nC; cj++) for (let ci = 0; ci < nC; ci++) {
    const n1 = CH + 1, pos = new Float32Array(n1 * n1 * 3), cl = new Float32Array(n1 * n1 * 3), uv = new Float32Array(n1 * n1 * 2), tm = new Float32Array(n1 * n1 * 3);
    for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) {
      const gi = ci * CH + i, gj = cj * CH + j, k = gj * N + gi, v = j * n1 + i;
      pos[v * 3] = gi * CELL - HALF; pos[v * 3 + 1] = W.H[k]; pos[v * 3 + 2] = gj * CELL - HALF;
      cl[v * 3] = vcol[k * 3]; cl[v * 3 + 1] = vcol[k * 3 + 1]; cl[v * 3 + 2] = vcol[k * 3 + 2];
      tm[v * 3] = tmk[k * 3]; tm[v * 3 + 1] = tmk[k * 3 + 1]; tm[v * 3 + 2] = tmk[k * 3 + 2];
      uv[v * 2] = pos[v * 3] / 7; uv[v * 2 + 1] = pos[v * 3 + 2] / 7;
    }
    const idx = [];
    for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) { const a = j * n1 + i, b = a + 1, c = a + n1 + 1, d = a + n1; idx.push(a, c, b, a, d, c); }
    const g = new THREE.BufferGeometry(); g.setIndex(idx);
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(cl, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setAttribute("tmask", new THREE.BufferAttribute(tm, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    let minH = 1e9; for (let q = 1; q < pos.length; q += 3) minH = Math.min(minH, pos[q]);
    if (minH > -25 || true) R.terrain.push(addMesh(g, mat, false, true));
  }
  // sea floor skirt far out
  const sf = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), std({ color: 0x3b4038 })); sf.position.y = -32; R.scene.add(sf);
}

function buildWater(W) {
  // terrain height texture for shoreline foam / depth tint
  const S = 256, data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = i / (S - 1) * 2 * HALF - HALF, z = j / (S - 1) * 2 * HALF - HALF; const h = terrainH(W, x, z); const v = clamp(Math.round((h + 30) / 40 * 255), 0, 255); const k = (j * S + i) * 4; data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = 255; }
  const ht = new THREE.DataTexture(data, S, S, THREE.RGBAFormat); ht.magFilter = THREE.LinearFilter; ht.minFilter = THREE.LinearFilter; ht.needsUpdate = true;
  const U = R.waterU = { time: { value: 0 }, deep: { value: new THREE.Color(0x2a4a56) }, shallow: { value: new THREE.Color(0x4f7d78) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, skyCol: { value: new THREE.Color(0xaab) }, fogCol: { value: new THREE.Color() }, fogD: { value: 0.0012 }, hmap: { value: ht }, camPos: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float time, fogD; uniform vec3 deep, shallow, sunDir, sunCol, skyCol, fogCol, camPos; uniform sampler2D hmap; varying vec3 vW;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      float wav(vec2 p){ return vn(p * 0.09 + vec2(time * 0.05, time * 0.03)) * 0.6 + vn(p * 0.23 - vec2(time * 0.08, -time * 0.06)) * 0.3 + vn(p * 0.7 + vec2(time * 0.2, time * 0.1)) * 0.1; }
      void main(){
        vec2 p = vW.xz; float e = 0.6;
        float hx = wav(p + vec2(e, 0.0)) - wav(p - vec2(e, 0.0)), hz = wav(p + vec2(0.0, e)) - wav(p - vec2(0.0, e));
        vec3 n = normalize(vec3(-hx * 2.2, 1.0, -hz * 2.2));
        vec3 v = normalize(camPos - vW); float dist = length(camPos - vW);
        vec2 huv = (vW.xz + 1000.0) / 2000.0; float th = -30.0 + texture2D(hmap, huv).r * 40.0;
        if (huv.x < 0.0 || huv.y < 0.0 || huv.x > 1.0 || huv.y > 1.0) th = -30.0;
        float depth = max(0.0, -th);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.85 + 0.05;
        vec3 base = mix(shallow, deep, smoothstep(0.5, 9.0, depth));
        vec3 c = mix(base, skyCol * 0.9, fres);
        vec3 hv = normalize(sunDir + v); c += sunCol * pow(max(dot(n, hv), 0.0), 220.0) * 3.0;
        float foam = (1.0 - smoothstep(0.0, 1.2, depth)) * (0.55 + 0.45 * sin(time * 1.4 + depth * 6.0 + vn(p * 0.4) * 6.0));
        // incoming surf lines: thin bands parallel to the shore, broken up by noise, fading with depth and distance
        float surf = smoothstep(0.78, 0.98, sin(depth * 2.6 - time * 1.1 + vn(p * 0.08) * 5.0)) * (1.0 - smoothstep(0.4, 3.8, depth)) * smoothstep(0.25, 0.7, vn(p * 0.35 + time * 0.05)) * (1.0 - smoothstep(150.0, 400.0, dist));
        foam = max(foam, surf * 0.9);
        c = mix(c, vec3(0.85, 0.86, 0.84), clamp(foam, 0.0, 1.0) * 0.55);
        float a = mix(0.45, 0.94, smoothstep(0.0, 3.5, depth)); a = max(a, fres);
        float f = 1.0 - exp(-pow(dist * fogD, 2.0)); c = mix(c, fogCol, f);
        gl_FragColor = vec4(c, mix(a, 1.0, f));
      }`
  });
  const g = new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.renderOrder = 2; R.scene.add(m); R.water = m;
}

function ribbon(acc, pts, w, col, yoff, uScale) {
  let vAcc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
    const pa = i > 0 ? pts[i - 1] : a, pb = i < pts.length - 2 ? pts[i + 2] : b;
    const na = [-(b[2] - pa[2]), b[0] - pa[0]], nb = [-(pb[2] - a[2]), pb[0] - a[0]]; const la = Math.hypot(...na) || 1, lb = Math.hypot(...nb) || 1;
    const hw = w / 2;
    const A0 = [a[0] + na[0] / la * hw, a[1] + yoff, a[2] + na[1] / la * hw], A1 = [a[0] - na[0] / la * hw, a[1] + yoff, a[2] - na[1] / la * hw];
    const B0 = [b[0] + nb[0] / lb * hw, b[1] + yoff, b[2] + nb[1] / lb * hw], B1 = [b[0] - nb[0] / lb * hw, b[1] + yoff, b[2] - nb[1] / lb * hw];
    const v0 = vAcc / uScale, v1 = (vAcc + l) / uScale; vAcc += l;
    acc.quad(A1, A0, B0, B1, [0, 1, 0], col, [1, v0], [0, v0], [0, v1], [1, v1]);
  }
}
function buildRoads(W) {
  const acc = new Acc(), col = lin(0xffffff);
  for (const rd of W.roads) {
    let pts = rd.pts;
    if (rd.city) { // subdivide straight city streets
      const [a, b] = rd.pts, n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 10); pts = [];
      for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(a[0], b[0], t), z = lerp(a[2], b[2], t); pts.push([x, Math.max(terrainH(W, x, z), 3.9), z]); }
    } else pts = pts.map((p) => [p[0], Math.max(terrainH(W, p[0], p[2]), p[1] - 0.2), p[2]]);
    ribbon(acc, pts, rd.w, col, 0.05, rd.w * 6.4);
  }
  const m = std({ map: TX.road, roughness: 0.85, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  addMesh(acc.geo(), m, false, true);
  // runway
  const rw = W.special.runway; const ra = new Acc(); const pts = [];
  for (let z = rw.z0; z <= rw.z1; z += 10) pts.push([rw.x, terrainH(W, rw.x, z) + 0.02, z]);
  ribbon(ra, pts, rw.w, lin(0xffffff), 0.05, 80);
  addMesh(ra.geo(), std({ map: TX.runway, vertexColors: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false, true);
}
function buildFields(W) {
  const accs = [new Acc(), new Acc(), new Acc()];
  for (const f of W.fields) {
    const a = accs[f.kind], col = lin(0xffffff);
    for (let z = f.z0; z < f.z1; z += 5) for (let x = f.x0; x < f.x1; x += 5) {
      const x1 = Math.min(x + 5, f.x1), z1 = Math.min(z + 5, f.z1), y = (xx, zz) => terrainH(W, xx, zz) + 0.07;
      a.quad([x, y(x, z1), z1], [x1, y(x1, z1), z1], [x1, y(x1, z), z], [x, y(x, z), z], [0, 1, 0], col, [x / 3, z1 / 3], [x1 / 3, z1 / 3], [x1 / 3, z / 3], [x / 3, z / 3]);
    }
  }
  accs.forEach((a, i) => { if (!a.empty) { const g = a.geo(); g.computeVertexNormals(); addMesh(g, std({ map: TX.field[i], vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), false, true); } });
}

const STYLE_TEX = { plaster: "plaster", stucco: "plaster", brick: "brick", wood: "wood", barn: "wood", metal: "metal", concrete: "concrete", bunker: "concrete", wall: "concrete", tower: "tower", glass: "glass" };
function buildBuildings(W) {
  const accs = {}; const A = (k) => accs[k] || (accs[k] = new Acc());
  const roofAcc = A("roof"), tileAcc = A("tiles");
  const white = lin(0xc9c5bc), tmp = new THREE.Color();
  for (const b of W.boxes) {
    if (b.tree || b.rock || b.car || b.mast || b.prop || b.noray || b.pit) continue;
    const bld = b.b >= 0 ? W.buildings[b.b] : null;
    let style = b.st2 || (bld ? bld.style : null) || (b.s === 9 ? "metal" : b.s === 8 ? "wood" : "concrete");
    if (bld && bld.solid && !b.st2) style = bld.style === "tower" ? "tower" : bld.style;
    if (b.deck || b.rail) style = "wood";
    if (b.floor) style = "concrete";
    const tex = STYLE_TEX[style] || "concrete";
    const col = bld && bld.col != null ? new THREE.Color(bld.col) : white.clone();
    if (tex === "tower" || tex === "glass" || tex === "metal") col.lerp(white, 0.4);
    const acc = A(tex);
    const us = tex === "tower" ? 7.2 : tex === "glass" ? 2.6 : tex === "brick" ? 1.6 : 4;
    if (b.kerb) { A("curb").box(b.x0, b.x1, b.y0, b.y1, b.z0, b.z1, lin(0xbab6ac), 8, A("sidewalk"), 63); continue; }
    if (b.floor) { acc.box(b.x0, b.x1, b.y0, b.y1, b.z0, b.z1, col, 4, A("floor"), 63); continue; }
    if (b.roof) { roofAcc.box(b.x0, b.x1, b.y0, b.y1, b.z0, b.z1, lin(0xa8a49c), 4, roofAcc); continue; }
    acc.box(b.x0, b.x1, b.y0, b.y1, b.z0, b.z1, col, us, roofAcc, 63);
  }
  // rooftop clutter on solid blocks: parapet, plant room, AC units
  { const r = mulberry32(99), pc = lin(0x8a877f), ac = lin(0x9fa3a3);
    for (const bld of W.buildings) {
      if (!bld.solid || bld.h < 6) continue; const y = bld.y + bld.h, x0 = bld.x0, x1 = bld.x1, z0 = bld.z0, z1 = bld.z1, t = 0.35;
      const a = A("concrete"); a.box(x0, x1, y, y + 1, z0, z0 + t, pc, 4, roofAcc); a.box(x0, x1, y, y + 1, z1 - t, z1, pc, 4, roofAcc); a.box(x0, x0 + t, y, y + 1, z0, z1, pc, 4, roofAcc); a.box(x1 - t, x1, y, y + 1, z0, z1, pc, 4, roofAcc);
      if (bld.h > 15) { const w = Math.min(6, (x1 - x0) * 0.35), d = Math.min(5, (z1 - z0) * 0.35), cx = (x0 + x1) / 2 + (r() - 0.5) * 3, cz = (z0 + z1) / 2 + (r() - 0.5) * 3; a.box(cx - w / 2, cx + w / 2, y, y + 3, cz - d / 2, cz + d / 2, pc, 4, roofAcc); }
      const n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) { const cx = lerp(x0 + 2, x1 - 2, r()), cz = lerp(z0 + 2, z1 - 2, r()); A("metal").box(cx - 0.8, cx + 0.8, y, y + 1.2, cz - 0.6, cz + 0.6, ac, 1, roofAcc); }
    } }
  // pitched / arched roofs
  for (const bld of W.buildings) {
    if (bld.roof !== "pitch" && bld.roof !== "arch") continue;
    const y = bld.y + bld.h + 0.25, w = bld.x1 - bld.x0, d = bld.z1 - bld.z0, alongX = w > d, o = 0.5;
    const x0 = bld.x0 - o, x1 = bld.x1 + o, z0 = bld.z0 - o, z1 = bld.z1 + o;
    const acc = bld.style === "barn" ? A("tilesBarn") : tileAcc, col = bld.style === "barn" ? lin(0x8a8f86) : lin(0xffffff), wallAcc = A(STYLE_TEX[bld.style] || "plaster"), wcol = lin(bld.col || 0xffffff);
    if (bld.roof === "pitch") {
      const rh = Math.min(w, d) * 0.38, trim = A("trim"), dk = lin(0x34302c), span = alongX ? (z1 - z0) / 2 : (x1 - x0) / 2;
      // ridge cap, gutters along both eaves, chimney (houses only)
      if (alongX) { const zm = (z0 + z1) / 2; trim.box(x0, x1, y + rh - 0.05, y + rh + 0.12, zm - 0.14, zm + 0.14, dk, 1); for (const zz of [z0, z1]) trim.box(x0, x1, y - 0.16, y + 0.02, zz - 0.09, zz + 0.09, lin(0x5a5650), 1); }
      else { const xm = (x0 + x1) / 2; trim.box(xm - 0.14, xm + 0.14, y + rh - 0.05, y + rh + 0.12, z0, z1, dk, 1); for (const xx of [x0, x1]) trim.box(xx - 0.09, xx + 0.09, y - 0.16, y + 0.02, z0, z1, lin(0x5a5650), 1); }
      if (bld.style !== "barn") { const cr = mulberry32(bld.i * 31 + 7), u = 0.2 + cr() * 0.6, o2 = 0.35 + cr() * 0.3, cx = alongX ? lerp(x0 + 1, x1 - 1, u) : (x0 + x1) / 2 + (cr() < 0.5 ? -1 : 1) * span * o2, cz = alongX ? (z0 + z1) / 2 + (cr() < 0.5 ? -1 : 1) * span * o2 : lerp(z0 + 1, z1 - 1, u), yb = y + rh * (1 - o2) - 0.3, yt = y + rh + 0.9;
        const ch = A("brick"); ch.box(cx - 0.35, cx + 0.35, yb, yt, cz - 0.35, cz + 0.35, lin(0xc8a898), 1.6, ch); trim.box(cx - 0.42, cx + 0.42, yt, yt + 0.1, cz - 0.42, cz + 0.42, lin(0x6a6460), 1); trim.box(cx - 0.12, cx + 0.12, yt + 0.1, yt + 0.35, cz - 0.12, cz + 0.12, lin(0x3a3634), 1); }
      if (alongX) {
        const zm = (z0 + z1) / 2;
        acc.quad([x0, y, z1], [x1, y, z1], [x1, y + rh, zm], [x0, y + rh, zm], [0, 0.7, 0.7], col, [x0 / 3, 0], [x1 / 3, 0], [x1 / 3, rh / 2], [x0 / 3, rh / 2]);
        acc.quad([x1, y, z0], [x0, y, z0], [x0, y + rh, zm], [x1, y + rh, zm], [0, 0.7, -0.7], col, [x1 / 3, 0], [x0 / 3, 0], [x0 / 3, rh / 2], [x1 / 3, rh / 2]);
        wallAcc.tri([bld.x0, y, z0 + o], [bld.x0, y, z1 - o], [bld.x0, y + rh - 0.3, zm], [-1, 0, 0], wcol, [0, 0], [d / 4, 0], [d / 8, rh / 4]);
        wallAcc.tri([bld.x1, y, z1 - o], [bld.x1, y, z0 + o], [bld.x1, y + rh - 0.3, zm], [1, 0, 0], wcol, [0, 0], [d / 4, 0], [d / 8, rh / 4]);
      } else {
        const xm = (x0 + x1) / 2;
        acc.quad([x1, y, z1], [x1, y, z0], [xm, y + rh, z0], [xm, y + rh, z1], [0.7, 0.7, 0], col, [z1 / 3, 0], [z0 / 3, 0], [z0 / 3, rh / 2], [z1 / 3, rh / 2]);
        acc.quad([x0, y, z0], [x0, y, z1], [xm, y + rh, z1], [xm, y + rh, z0], [-0.7, 0.7, 0], col, [z0 / 3, 0], [z1 / 3, 0], [z1 / 3, rh / 2], [z0 / 3, rh / 2]);
        wallAcc.tri([x1 - o, y, bld.z0], [x0 + o, y, bld.z0], [xm, y + rh - 0.3, bld.z0], [0, 0, -1], wcol, [0, 0], [w / 4, 0], [w / 8, rh / 4]);
        wallAcc.tri([x0 + o, y, bld.z1], [x1 - o, y, bld.z1], [xm, y + rh - 0.3, bld.z1], [0, 0, 1], wcol, [0, 0], [w / 4, 0], [w / 8, rh / 4]);
      }
    } else { // arch (hangar): curved metal roof along x
      const ma = A("metal"), seg = 10, rr = (z1 - z0) / 2, zm = (z0 + z1) / 2, c2 = lin(0x9aa098);
      for (let i = 0; i < seg; i++) { const a0 = i / seg * Math.PI, a1 = (i + 1) / seg * Math.PI; const za = zm - Math.cos(a0) * rr, ya = y + Math.sin(a0) * rr * 0.35, zb = zm - Math.cos(a1) * rr, yb = y + Math.sin(a1) * rr * 0.35; ma.quad([x0, ya, za], [x0, yb, zb], [x1, yb, zb], [x1, ya, za], [0, 1, 0], c2, [za / 4, 0], [zb / 4, 0], [zb / 4, w / 4], [za / 4, w / 4]); }
      // gable ends (the arch used to leave the ends open) + ribs along the curve
      const gc = lin(bld.col || 0x6d7569).lerp(white, 0.4);
      for (const [xx, nx] of [[bld.x0, -1], [bld.x1, 1]]) for (let i = 0; i < seg; i++) { const a0 = i / seg * Math.PI, a1 = (i + 1) / seg * Math.PI, za = zm - Math.cos(a0) * (rr - o), ya = y + Math.sin(a0) * rr * 0.35, zb = zm - Math.cos(a1) * (rr - o), yb = y + Math.sin(a1) * rr * 0.35; const t = nx < 0 ? [[xx, y - 0.25, zm], [xx, ya, za], [xx, yb, zb]] : [[xx, y - 0.25, zm], [xx, yb, zb], [xx, ya, za]]; ma.tri(t[0], t[1], t[2], [nx, 0, 0], gc, [t[0][2] / 4, t[0][1] / 4], [t[1][2] / 4, t[1][1] / 4], [t[2][2] / 4, t[2][1] / 4]); }
      for (let k = 1; k < 6; k++) { const xx = lerp(x0, x1, k / 6); for (let i = 0; i < seg; i++) { const a0 = i / seg * Math.PI, a1 = (i + 1) / seg * Math.PI, za = zm - Math.cos(a0) * rr, ya = y + Math.sin(a0) * rr * 0.35 + 0.04, zb = zm - Math.cos(a1) * rr, yb = y + Math.sin(a1) * rr * 0.35 + 0.04; ma.quad([xx - 0.12, ya, za], [xx - 0.12, yb, zb], [xx + 0.12, yb, zb], [xx + 0.12, ya, za], [0, 1, 0], lin(0x6a706a), [0, 0], [0, 1], [1, 1], [1, 0]); } }
    }
  }
  // cornice band round flat-roofed houses and shops (hides the bare roof slab edge)
  for (const bld of W.buildings) {
    if (!bld.enter || bld.roof !== "flat" || ["hangar", "warehouse", "lobby", "kiosk"].includes(bld.type)) continue;
    const t = A("trim"), c = lin(bld.col || 0xc9c5bc).multiplyScalar(0.72), y0 = bld.y + bld.h - 0.28, y1 = bld.y + bld.h + 0.38, o = 0.36, i = 0.12;
    t.box(bld.x0 - o, bld.x1 + o, y0, y1, bld.z0 - o, bld.z0 - i, c, 1); t.box(bld.x0 - o, bld.x1 + o, y0, y1, bld.z1 + i, bld.z1 + o, c, 1);
    t.box(bld.x0 - o, bld.x0 - i, y0, y1, bld.z0 - i, bld.z1 + i, c, 1); t.box(bld.x1 + i, bld.x1 + o, y0, y1, bld.z0 - i, bld.z1 + i, c, 1);
  }
  const mats = {
    plaster: std({ map: TX.plaster, vertexColors: true }), brick: std({ map: TX.brick, vertexColors: true }), wood: std({ map: TX.wood, vertexColors: true }),
    metal: std({ map: TX.metal, vertexColors: true, roughness: 0.6, metalness: 0.3 }), concrete: std({ map: TX.concrete, vertexColors: true }),
    tower: std({ map: TX.tower, vertexColors: true, roughness: 0.35, metalness: 0.25, envMapIntensity: 1 }), glass: std({ map: TX.glass, vertexColors: true, roughness: 0.2, metalness: 0.4 }),
    roof: std({ map: TX.roof, vertexColors: true }), sidewalk: std({ map: TX.paver, vertexColors: true, roughness: 0.9 }), curb: std({ map: TX.concrete, vertexColors: true }), tiles: std({ map: TX.tiles, vertexColors: true, side: THREE.DoubleSide }), tilesBarn: std({ map: TX.metal, vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3 }), floor: std({ map: TX.concrete, vertexColors: true }), trim: std({ vertexColors: true, roughness: 0.7, metalness: 0.2 })
  };
  for (const k in accs) { if (accs[k].empty) continue; if (k !== "roof" && k !== "floor" && k !== "tiles" && k !== "tilesBarn" && k !== "sidewalk") bakeGroundAO(W, accs[k]); const g = accs[k].geo(); if (k === "tiles" || k === "tilesBarn") g.computeVertexNormals(); addMesh(g, mats[k] || mats.concrete, true, true); }
}
// baked contact shading: darken vertices near the ground (wall bases, prop feet) - cheap AO that also works at ?q=low
function bakeGroundAO(W, acc, k0 = 0.6, span = 2.6) {
  const p = acc.p, c = acc.c;
  for (let i = 0; i < p.length; i += 3) {
    const h = p[i + 1] - Math.max(terrainH(W, p[i], p[i + 2]), 0);
    const t = clamp(h / span, 0, 1), f = k0 + (1 - k0) * t * t * (3 - 2 * t);
    c[i] *= f; c[i + 1] *= f; c[i + 2] *= f;
  }
}

function buildProps(W) {
  const accs = {}; const A = (k) => accs[k] || (accs[k] = new Acc());
  const c = (h) => lin(h);
  for (const p of W.props) {
    const { x, y, z } = p, rot = p.rot || 0, sw = Math.abs(Math.sin(rot)) > 0.5;
    const bx = (dx0, dx1, y0, y1, dz0, dz1, col, k = "wood") => { if (sw) A(k).box(x + dz0, x + dz1, y + y0, y + y1, z + dx0, z + dx1, col, 1); else A(k).box(x + dx0, x + dx1, y + y0, y + y1, z + dz0, z + dz1, col, 1); };
    switch (p.kind) {
      case "table": bx(-0.9, 0.9, 0.72, 0.8, -0.5, 0.5, c(0x7a5a3a)); for (const [a, b] of [[-0.8, -0.4], [0.8, -0.4], [-0.8, 0.4], [0.8, 0.4]]) bx(a - 0.04, a + 0.04, 0, 0.72, b - 0.04, b + 0.04, c(0x5a3f28));
        for (const [a, b] of [[-0.45, -0.75], [0.45, 0.75]]) { const cx = a, cz = b; bx(cx - 0.21, cx + 0.21, 0.42, 0.47, cz - 0.21, cz + 0.21, c(0x6a4a30)); bx(cx - 0.21, cx + 0.21, 0.47, 0.92, cz + (b > 0 ? 0.17 : -0.21), cz + (b > 0 ? 0.21 : -0.17), c(0x6a4a30)); for (const [e, f] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) bx(cx + e - 0.02, cx + e + 0.02, 0, 0.42, cz + f - 0.02, cz + f + 0.02, c(0x4a3220)); }
        break;
      case "shelf": bx(-0.5, 0.5, 0, 1.9, -0.45, 0.45, c(0x6b5a46)); for (let k = 0; k < 4; k++) bx(-0.48, 0.48, 0.3 + k * 0.45, 0.42 + k * 0.45, -0.5, 0.5, c(k % 2 ? 0x8a7a4a : 0x4a5a6a), "plain"); break;
      case "bed": bx(-1, 1, 0, 0.45, -0.5, 0.5, c(0x5b5f4a), "plain"); bx(-1, -0.6, 0.45, 0.6, -0.45, 0.45, c(0xd8d2c0), "plain"); break;
      case "sofa": bx(-1, 1, 0, 0.45, -0.45, 0.45, c(0x4a5560), "plain"); bx(-1, 1, 0.45, 0.9, 0.3, 0.45, c(0x4a5560), "plain"); break;
      case "crates": bx(-0.5, 0.5, 0, 1, -0.5, 0.5, c(0x8a7048)); bx(-0.35, 0.35, 1, 1.5, -0.35, 0.35, c(0x7a6040)); break;
      case "counter": bx(-1.0, 1.0, 0, 0.9, -0.38, 0.38, c(0xc8c0ae), "plain"); bx(-1.03, 1.03, 0.9, 0.95, -0.41, 0.41, c(0x4a4a4a), "plain"); bx(0.2, 0.7, 0.93, 0.96, -0.25, 0.2, c(0x9aa0a4), "plain"); for (let k = 0; k < 3; k++) bx(-0.95 + k * 0.66, -0.35 + k * 0.66, 0.15, 0.8, 0.38, 0.39, c(0xb0a894), "plain"); break;
      case "desk": bx(-1.4, 1.4, 0, 1.1, -0.5, 0.5, c(0x3a3f44), "plain"); break;
      case "chair": bx(-0.22, 0.22, 0.42, 0.47, -0.22, 0.22, c(0x6a4a30)); bx(-0.22, 0.22, 0.47, 0.95, 0.18, 0.22, c(0x6a4a30)); for (const [a, b] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) bx(a - 0.025, a + 0.025, 0, 0.42, b - 0.025, b + 0.025, c(0x4a3220)); break;
      case "fridge": bx(-0.38, 0.38, 0, 1.8, -0.35, 0.35, c(0xd9d9d2), "plain"); bx(-0.36, 0.36, 1.15, 1.17, 0.35, 0.37, c(0x8a8a84), "plain"); bx(0.28, 0.31, 1.25, 1.6, 0.35, 0.4, c(0x9a9a94), "plain"); break;
      case "tv": bx(-0.6, 0.6, 0, 0.5, -0.22, 0.22, c(0x3a2c22)); bx(-0.5, 0.5, 0.55, 1.15, -0.03, 0.03, c(0x121212), "plain"); bx(-0.06, 0.06, 0.5, 0.56, -0.06, 0.06, c(0x222222), "plain"); break;
      case "lamp": bx(-0.15, 0.15, 0, 0.04, -0.15, 0.15, c(0x2a2a2a), "plain"); bx(-0.02, 0.02, 0.04, 1.45, -0.02, 0.02, c(0x2a2a2a), "plain"); bx(-0.18, 0.18, 1.45, 1.7, -0.18, 0.18, c(0xe6dcc0), "plain"); break;
      case "bookcase": bx(-0.45, 0.45, 0, 1.85, -0.18, 0.18, c(0x5a4030)); for (let k = 0; k < 4; k++) for (let b = 0; b < 6; b++) { const v = [0x7a2e22, 0x2e4a6a, 0x6a6a2e, 0xc8b88a, 0x3a5a3a, 0x8a5a2a][(b + k) % 6]; bx(-0.42 + b * 0.14, -0.31 + b * 0.14, 0.12 + k * 0.45, 0.42 + k * 0.45 - (b % 3) * 0.04, -0.15, 0.17, c(v), "plain"); } break;
      case "rug": bx(-1.1, 1.1, 0.0, 0.015, -0.75, 0.75, c([0x7a3a2a, 0x3a4a6a, 0x6a5a3a][Math.floor(Math.abs(x * 7 + z)) % 3]), "plain"); break;
      case "barrels": for (const [a, b, h] of [[-0.35, -0.3, 0], [0.35, -0.25, 0], [0, 0.35, 0]]) { const col = [0x3a5a3a, 0x8a3a2a, 0x2e4a6a][Math.floor(Math.abs(x + z + a * 9)) % 3]; barrelAt(A("barrel"), x + a * Math.cos(rot) - b * Math.sin(rot), y, z + a * Math.sin(rot) + b * Math.cos(rot), c(col)); } break;
      case "pallet": for (let k = 0; k < 5; k++) bx(-0.6, 0.6, 0.1, 0.14, -0.6 + k * 0.28, -0.5 + k * 0.28, c(0xa88a62)); for (const a of [-0.55, 0, 0.55]) bx(a - 0.05, a + 0.05, 0, 0.1, -0.6, 0.6, c(0x8a6e4a)); break;
      case "dumpster": bx(-0.9, 0.9, 0.15, 1.25, -0.6, 0.6, c(0x2f5a3a), "plain"); bx(-0.95, 0.95, 1.25, 1.33, -0.65, 0.6, c(0x1e3a26), "plain"); for (const a of [-0.75, 0.75]) bx(a - 0.06, a + 0.06, 0, 0.15, -0.5, 0.5, c(0x222222), "plain"); break;
      case "bench": bx(-0.9, 0.9, 0.42, 0.47, -0.22, 0.22, c(0x8a6a4a)); bx(-0.9, 0.9, 0.6, 0.85, 0.2, 0.25, c(0x8a6a4a)); for (const a of [-0.8, 0.8]) bx(a - 0.04, a + 0.04, 0, 0.42, -0.2, 0.2, c(0x2a2a2a), "plain"); break;
      case "hay": { const a = A("hay"); a.box(x - 0.8, x + 0.8, y, y + 1.4, z - 0.8, z + 0.8, c(0xc8b26a), 1); break; }
      case "sandbags": for (let l = 0; l < 3; l++) { const n = l % 2 ? 6 : 7, w = 4 / 7, y0 = l * 0.36; for (let k = 0; k < n; k++) { const x0 = -2 + (l % 2 ? w / 2 : 0) + k * w, v = 0.88 + ((k * 7 + l * 3) % 5) * 0.05; bx(x0 + 0.02, x0 + w - 0.02, y0, y0 + 0.36, -0.48 + l * 0.04, 0.48 - l * 0.04, c(0x8a7d5c).multiplyScalar(v), "plain"); bx(x0 + 0.06, x0 + w - 0.06, y0 + 0.36, y0 + 0.38, -0.4 + l * 0.04, 0.4 - l * 0.04, c(0x7a6e50), "plain"); } } break;
      case "tank": { const g = new THREE.CylinderGeometry(3, 3, 6, 16).translate(x, y + 3, z); addMesh(g, std({ color: 0xc8c8c0, roughness: 0.5, metalness: 0.4 })); break; }
      case "silo": { const g = mergeBufferGeometries([new THREE.CylinderGeometry(2.6, 2.6, 14, 18).translate(x, y + 7, z), new THREE.SphereGeometry(2.6, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, y + 14, z)]); addMesh(g, std({ color: 0xb8bcb6, map: TX.metal, roughness: 0.55, metalness: 0.35 })); break; }
      case "truck": { const tr = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 5.5), std({ color: 0xc89a2a })); body.position.y = 1.6; const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 1.8), std({ color: 0xd6a830 })); cab.position.set(0, 2.9, 1.8); const bed = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 3.4), std({ color: 0x6a6258 })); bed.position.set(0, 3.0, -0.9); tr.add(body, cab, bed); for (const [a, b] of [[-1.2, 1.7], [1.2, 1.7], [-1.2, -1.7], [1.2, -1.7]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.5, 12).rotateZ(Math.PI / 2), std({ color: 0x1e1e1e })); w.position.set(a, 0.7, b); tr.add(w); } tr.position.set(x, y, z); tr.rotation.y = rot; tr.traverse((o) => { o.castShadow = o.receiveShadow = true; }); R.scene.add(tr); break; }
    }
  }
  const mats = { wood: std({ map: TX.wood, vertexColors: true }), plain: std({ vertexColors: true, roughness: 0.85 }), hay: std({ vertexColors: true, map: TX.field[0], roughness: 1 }), barrel: std({ vertexColors: true, map: TX.metal, roughness: 0.55, metalness: 0.3 }) };
  for (const k in accs) { bakeGroundAO(W, accs[k], 0.55, 0.9); const g = accs[k].geo(); addMesh(g, mats[k], true, true); }
}

// faceted barrel (14 sides) into an accumulator
function barrelAt(acc, x, y, z, col) {
  const n = 14, rr = 0.29, h = 0.9;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1), nm = [(c0 + c1) / 2, 0, (s0 + s1) / 2];
    acc.quad([x + c0 * rr, y, z + s0 * rr], [x + c0 * rr, y + h, z + s0 * rr], [x + c1 * rr, y + h, z + s1 * rr], [x + c1 * rr, y, z + s1 * rr], nm, col, [i / n * 2, 0], [i / n * 2, 1], [(i + 1) / n * 2, 1], [(i + 1) / n * 2, 0]);
    acc.tri([x, y + h, z], [x + c0 * rr, y + h, z + s0 * rr], [x + c1 * rr, y + h, z + s1 * rr], [0, 1, 0], col, [0.5, 0.5], [0.5 + c0 * 0.3, 0.5 + s0 * 0.3], [0.5 + c1 * 0.3, 0.5 + s1 * 0.3]);
  }
}

// position-hashed displacement keeps shared vertices of non-indexed geometry welded (no cracks)
const phash = (x, y, z) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return v - Math.floor(v); };
function lumpy(g, amt, sy = 1) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (phash(x, y, z) - 0.5) * 2 * amt; p.setXYZ(i, x * k, y * k * sy, z * k); } return g; }
// vertical gradient on vertex colours: fake crown self-shadowing (dark underside, lit top)
function gradeY(g, lo, hi) { const p = g.attributes.position, c = g.attributes.color; let y0 = 1e9, y1 = -1e9; for (let i = 0; i < p.count; i++) { y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); } for (let i = 0; i < p.count; i++) { const t = (p.getY(i) - y0) / (y1 - y0 || 1), k = lo + (hi - lo) * t; c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); } return g; }
const ni = (g) => (g.index ? g.toNonIndexed() : g);
function mergeCol(parts) { return mergeBufferGeometries(parts.map((g) => { g = ni(g); if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; })); }
function tierCone(rad, h, y, seg, col, droop) {
  const g = ni(new THREE.ConeGeometry(rad, h, seg, 2, true)); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), yy = p.getY(i), z = p.getZ(i); if (yy < -h / 2 + 0.01) { const a = Math.atan2(z, x), w = Math.cos(a * seg / 2) * 0.5 + 0.5, k = 0.8 + 0.2 * w; p.setXYZ(i, x * k, yy - droop * w, z * k); } else if (yy < h / 4) { const k = 1 + (phash(x, yy, z) - 0.5) * 0.12; p.setXYZ(i, x * k, yy, z * k); } }
  g.translate(0, y, 0); colorize(g, col); return g;
}
function crown(rad, x, y, z, col, det, seed, sy = 0.85) { const g = lumpy(ni(new THREE.IcosahedronGeometry(rad, det)), 0.16, sy); g.translate(x, y, z); return colorize(g, col); }
function trunk(r0, r1, h, seg, col, y = 0) { return colorize(ni(new THREE.CylinderGeometry(r1, r0, h, seg, 1, true)).translate(0, y + h / 2, 0), col); }
function treeGeos() {
  const pineN = mergeCol([trunk(0.3, 0.12, 4.2, 6, 0x4a3828), ...[[2.5, 3.0, 2.6], [2.15, 2.8, 3.9], [1.8, 2.6, 5.2], [1.4, 2.4, 6.4], [0.95, 2.2, 7.6]].map(([r, h, y], i) => gradeY(tierCone(r, h, y, 10, [0x2b3a22, 0x2f3f25, 0x334428, 0x37482b, 0x3c4e2f][i], 0.35), 0.62, 1.12))]);
  const pineF = mergeCol([trunk(0.3, 0.15, 3.2, 4, 0x4a3828), tierCone(2.3, 4.6, 4.0, 6, 0x2e3e24, 0), tierCone(1.4, 3.6, 6.6, 6, 0x37482b, 0)]);
  const spruceN = mergeCol([trunk(0.26, 0.1, 5, 6, 0x3e3024), ...[0, 1, 2, 3, 4, 5, 6].map((i) => gradeY(tierCone(1.9 - i * 0.24, 2.0, 2.2 + i * 1.15, 9, i % 2 ? 0x22331f : 0x26381f, 0.45), 0.6, 1.08))]);
  const spruceF = mergeCol([trunk(0.26, 0.12, 2.6, 4, 0x3e3024), tierCone(1.9, 8.4, 6.0, 6, 0x24351f, 0)]);
  const broadN = gradeY(mergeCol([trunk(0.32, 0.16, 3.8, 7, 0x4e3d2c), colorize(ni(new THREE.CylinderGeometry(0.06, 0.11, 1.9, 5)).rotateZ(0.8).translate(0.75, 3.4, 0), 0x4e3d2c), colorize(ni(new THREE.CylinderGeometry(0.05, 0.1, 1.6, 5)).rotateZ(-0.7).rotateY(2).translate(-0.4, 3.2, -0.5), 0x4e3d2c),
    crown(1.9, 0, 4.7, 0, 0x4b5a2e, 1, 1), crown(1.55, 1.3, 5.3, 0.5, 0x55663a, 1, 2), crown(1.45, -1.1, 5.0, -0.7, 0x465428, 1, 3), crown(1.25, 0.2, 6.1, -0.2, 0x5a6a3a, 1, 4), crown(1.15, -0.4, 4.3, 1.2, 0x42502a, 1, 5), crown(1.0, 0.9, 4.1, -1.1, 0x4a5a2c, 1, 6), crown(0.9, -1.3, 5.9, 0.6, 0x55663a, 1, 7)]), 0.55, 1.15);
  const broadF = mergeCol([trunk(0.3, 0.18, 3.8, 4, 0x4e3d2c), crown(2.0, 0.2, 4.9, 0, 0x4b5a2e, 0, 1), crown(1.4, -0.6, 5.9, 0.3, 0x55663a, 0, 2)]);
  const birchTrunk = () => { const g = ni(new THREE.CylinderGeometry(0.13, 0.26, 7.2, 6, 6, true)).translate(0, 3.6, 0); colorize(g, 0xd8d4c8); const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { if (phash(Math.round(p.getY(i) * 2), 0, Math.round(Math.atan2(p.getZ(i), p.getX(i)) * 2)) < 0.3) c.setXYZ(i, 0.05, 0.05, 0.045); } return g; };
  const birchN = mergeCol([birchTrunk(), ...[[1.2, 0.2, 6.2, 0.1], [1.0, 0.8, 5.4, -0.5], [0.95, -0.7, 5.6, 0.4], [0.85, 0.1, 7.2, -0.2], [0.8, -0.3, 4.8, -0.6]].map(([r, x, y, z], i) => gradeY(crown(r, x, y, z, [0x6a7a3a, 0x748540, 0x627236, 0x7a8a44, 0x5e6e34][i], 1, i + 10, 1.25), 0.6, 1.15))]);
  const birchF = mergeCol([trunk(0.24, 0.14, 6, 4, 0xd0ccc0), crown(1.3, 0, 6.0, 0, 0x6a7a3a, 0, 11, 1.3)]);
  return [[pineN, pineF], [spruceN, spruceF], [broadN, broadF], [birchN, birchF]];
}
function rockGeo(seed) {
  const g = ni(new THREE.IcosahedronGeometry(1, 1)), p = g.attributes.position, r = mulberry32(seed), a = r() * 3, b = r() * 3, k2 = 0.5 + r() * 0.5;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 0.78 + 0.3 * phash(x * 3 + a, y * 3, z * 3 + b) + 0.12 * Math.sin(x * 2.3 + a) * Math.cos(z * 2.1 + b); y = y < -0.2 ? -0.2 - (y + 0.2) * 0.3 : y; p.setXYZ(i, x * k, y * k * (0.7 + k2 * 0.3), z * k * (0.85 + k2 * 0.25)); }
  g.computeVertexNormals(); colorize(g, 0xffffff);
  const n = g.attributes.normal, c = g.attributes.color;
  for (let i = 0; i < p.count; i += 3) { const ny = (n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) / 3, mx = p.getX(i) + p.getX(i + 1), mz = p.getZ(i) + p.getZ(i + 1); const lich = ny > 0.6 && phash(Math.round(mx * 2), 1, Math.round(mz * 2)) < 0.18; const v = 0.8 + phash(i, 3, seed) * 0.3; for (let j = 0; j < 3; j++) c.setXYZ(i + j, lich ? 0.78 * v : v, lich ? 0.8 * v : v, lich ? 0.6 * v : v * 0.96); }
  return g;
}
function buildNature(W) {
  const r = mulberry32(55);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler(), cc = new THREE.Color();
  // trees: 4 species (pine, spruce, broadleaf, birch), each with a near (detailed) and far (cheap) InstancedMesh.
  // updateChunks() moves instances between the two as the camera travels.
  const geos = treeGeos(), mat = std({ vertexColors: true, roughness: 0.95, flatShading: true });
  const spec = geos.map(() => ({ m: [], c: [], pos: [] }));
  for (const t of W.trees) {
    const h = r(), sp = t.kind === 0 ? (h < 0.62 ? 0 : 1) : (h < 0.66 ? 2 : 3);
    e.set((r() - 0.5) * 0.08, t.rot, (r() - 0.5) * 0.08); q.setFromEuler(e); s.setScalar(t.s); s.y *= 0.9 + r() * 0.3; p.set(t.x, t.y - 0.2, t.z); m4.compose(p, q, s);
    const S = spec[sp]; S.m.push(...m4.elements); S.pos.push(t.x, t.z);
    cc.setHSL(0.2 + r() * 0.06, 0.25 + r() * 0.2, 0.75 + r() * 0.35); if (sp === 3) cc.setHSL(0.16 + r() * 0.05, 0.3 + r() * 0.2, 0.85 + r() * 0.25); S.c.push(cc.r, cc.g, cc.b);
  }
  R.treeMeshes = []; R.treeLod = { key: "", species: [] };
  spec.forEach((S, k) => {
    const n = S.pos.length / 2; if (!n) return;
    const near = new THREE.InstancedMesh(geos[k][0], mat, n), far = new THREE.InstancedMesh(geos[k][1], mat, n);
    near.setColorAt(0, cc); far.setColorAt(0, cc); near.count = 0; far.count = n;
    const M = new Float32Array(S.m), C = new Float32Array(S.c); far.instanceMatrix.array.set(M); far.instanceColor.array.set(C);
    near.castShadow = true; near.receiveShadow = true; far.receiveShadow = true; far.castShadow = false;
    R.scene.add(near, far); R.treeMeshes.push(near);
    R.treeLod.species.push({ n, m: M, c: C, pos: new Float32Array(S.pos), near, far });
  });
  // palms
  const parts = [];
  for (let i = 0; i < 6; i++) { const y0 = i * 1.2, bend = i * i * 0.025; parts.push(colorize(new THREE.CylinderGeometry(0.17 - i * 0.012, 0.2 - i * 0.012, 1.25, 6).translate(bend, y0 + 0.6, 0), i % 2 ? 0x7a6650 : 0x6e5a46).toNonIndexed()); }
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2, leaf = new THREE.BufferGeometry(); const pts = [];
    const L = 3.6, seg = 4; for (let sgm = 0; sgm < seg; sgm++) { const t0 = sgm / seg, t1 = (sgm + 1) / seg; const w0 = Math.sin(t0 * Math.PI) * 0.55 + 0.05, w1 = Math.sin(t1 * Math.PI) * 0.55 + 0.05; const y0 = -t0 * t0 * 1.8, y1 = -t1 * t1 * 1.8; pts.push(t0 * L, y0, -w0, t1 * L, y1, -w1, t1 * L, y1, w1, t0 * L, y0, -w0, t1 * L, y1, w1, t0 * L, y0, w0); }
    leaf.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); leaf.computeVertexNormals(); leaf.rotateY(a).translate(0.9, 7.2, 0);
    parts.push(colorize(leaf, k % 2 ? 0x56632f : 0x4a5a2a));
  }
  for (let k = 0; k < 3; k++) parts.push(colorize(ni(new THREE.IcosahedronGeometry(0.16, 0)).translate(0.75 + Math.cos(k * 2.1) * 0.25, 7.0, Math.sin(k * 2.1) * 0.25), 0x5a4a2a));
  const palmG = mergeCol(parts);
  const pm = new THREE.InstancedMesh(palmG, std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), W.palms.length);
  W.palms.forEach(([x, z, y], i) => { e.set(0, r() * 6.28, 0); q.setFromEuler(e); s.setScalar(0.85 + r() * 0.35); p.set(x, (y != null ? y : terrainH(W, x, z)) - 0.1, z); m4.compose(p, q, s); pm.setMatrixAt(i, m4); });
  pm.castShadow = true; R.scene.add(pm); R.treeMeshes.push(pm);
  // rocks: 3 shapes with lichen-tinted tops, big ones ringed by a few small (visual) stones
  const rmat = std({ vertexColors: true, roughness: 0.95, flatShading: true }), rl = [[], [], []];
  W.rocks.forEach((t, i) => {
    e.set(r(), t.rot, r() * 0.4); q.setFromEuler(e); s.set(t.s, t.s * (0.6 + r() * 0.5), t.s * (0.8 + r() * 0.4)); p.set(t.x, t.y + t.s * 0.2, t.z); m4.compose(p, q, s);
    cc.setHSL(0.1, 0.07, 0.36 + r() * 0.16); rl[i % 3].push([m4.clone(), cc.clone()]);
    if (t.s > 1.1) for (let k = 0; k < 3; k++) { const a = r() * 6.28, d = t.s * (0.9 + r() * 0.8), sc = 0.18 + r() * 0.25, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; e.set(r(), r() * 6, r()); q.setFromEuler(e); s.set(sc, sc * 0.7, sc); p.set(x, terrainH(W, x, z) - sc * 0.15, z); m4.compose(p, q, s); rl[(i + k + 1) % 3].push([m4.clone(), cc.clone()]); }
  });
  rl.forEach((L, k) => { const rm = new THREE.InstancedMesh(rockGeo(31 + k * 7), rmat, L.length); L.forEach(([m, c], i) => { rm.setMatrixAt(i, m); rm.setColorAt(i, c); }); rm.castShadow = true; rm.receiveShadow = true; R.scene.add(rm); });
  // bushes: lumpy three-ball shrubs, scattered plus denser along forest edges
  const bushG = gradeY(mergeCol([crown(0.75, 0, 0.5, 0, 0x55603a, 1, 1, 0.75), crown(0.55, 0.55, 0.38, 0.25, 0x4f5a34, 1, 2, 0.8), crown(0.52, -0.5, 0.34, -0.3, 0x5a663e, 1, 3, 0.8), crown(0.45, 0.1, 0.85, -0.35, 0x606c40, 1, 4, 0.8), crown(0.42, -0.2, 0.3, 0.55, 0x4a5530, 1, 5, 0.8)].map((g) => lumpy(g, 0.12))), 0.45, 1.2);
  const fz = makeNoise(0x1a5d9e), bushes = [];
  for (let k = 0; k < 4200; k++) { const x = r.range(-900, 900), z = r.range(-900, 900); if (surfaceAt(W, x, z) !== SURF.GRASS) continue; if (k >= 2500 && fz.fbm(x * 0.006 + 40, z * 0.006 - 11, 3) < 0.46) continue; const y = terrainH(W, x, z); if (groundAt(W, x, z, y + 6) > y + 0.05 || roadQuery(W, x, z, 5)) continue; bushes.push([x, y, z]); }
  const bushF = gradeY(mergeCol([crown(0.85, 0, 0.42, 0, 0x55603a, 0, 1, 0.7)]), 0.55, 1.1), bmat = std({ vertexColors: true, flatShading: true, roughness: 1 });
  { const n = bushes.length, M = new Float32Array(n * 16), C = new Float32Array(n * 3), P = new Float32Array(n * 2);
    bushes.forEach(([x, y, z], i) => { e.set(0, r() * 6, 0); q.setFromEuler(e); s.setScalar(0.55 + r() * 0.9); s.y *= 0.8 + r() * 0.5; p.set(x, y - 0.12, z); m4.compose(p, q, s); M.set(m4.elements, i * 16); cc.setHSL(0.18 + r() * 0.08, 0.3, 0.6 + r() * 0.4); C[i * 3] = cc.r; C[i * 3 + 1] = cc.g; C[i * 3 + 2] = cc.b; P[i * 2] = x; P[i * 2 + 1] = z; });
    const near = new THREE.InstancedMesh(bushG, bmat, n), far = new THREE.InstancedMesh(bushF, bmat, n); near.setColorAt(0, cc); far.setColorAt(0, cc); near.count = 0; far.count = 0;
    near.castShadow = true; near.receiveShadow = far.receiveShadow = true; R.scene.add(near, far); R.treeMeshes.push(near);
    R.treeLod.species.push({ n, m: M, c: C, pos: P, near, far, nearD: 90 }); }
  // fallen logs + stumps (collision boxes come from world.js dressWorld)
  const D = W.dress; if (!D) return;
  const logG = (() => { const g = ni(new THREE.CylinderGeometry(1, 1, 1, 8, 1, false)).rotateZ(Math.PI / 2); colorize(g, 0x4a3a2a); const n = g.attributes.normal, c = g.attributes.color, pp = g.attributes.position; for (let i = 0; i < pp.count; i++) { if (Math.abs(n.getX(i)) > 0.9) c.setXYZ(i, 0.42, 0.3, 0.17); else { const v = 0.7 + phash(Math.round(pp.getX(i) * 4), pp.getY(i), pp.getZ(i)) * 0.5; c.setXYZ(i, c.getX(i) * v, c.getY(i) * v, c.getZ(i) * v); } } return g; })();
  const stumpG = (() => { const parts = [colorize(ni(new THREE.CylinderGeometry(0.85, 1, 1, 8, 1, false)).translate(0, 0.5, 0), 0x4a3a2a)]; for (let k = 0; k < 4; k++) parts.push(colorize(ni(new THREE.ConeGeometry(0.3, 1.1, 4)).rotateZ(Math.PI / 2 + 0.35).translate(0.95, 0.12, 0).rotateY(k * 1.6 + 0.3), 0x43352a)); const g = mergeCol(parts); const n = g.attributes.normal, c = g.attributes.color; for (let i = 0; i < n.count; i++) if (n.getY(i) > 0.9) c.setXYZ(i, 0.46, 0.34, 0.2); return g; })();
  const wmat = std({ vertexColors: true, roughness: 0.95 });
  const lm = new THREE.InstancedMesh(logG, wmat, Math.max(1, D.logs.length));
  D.logs.forEach((l, i) => { e.set(0, l.rot, 0); q.setFromEuler(e); s.set(l.L, l.rad, l.rad); p.set(l.x, l.y + l.rad * 0.75, l.z); m4.compose(p, q, s); lm.setMatrixAt(i, m4); cc.setHSL(0.08, 0.15, 0.75 + r() * 0.3); lm.setColorAt(i, cc); });
  lm.count = D.logs.length; lm.castShadow = lm.receiveShadow = true; R.scene.add(lm);
  const sm = new THREE.InstancedMesh(stumpG, wmat, Math.max(1, D.stumps.length));
  D.stumps.forEach((t, i) => { e.set(0, t.rot, 0); q.setFromEuler(e); s.set(t.rad, t.h, t.rad); p.set(t.x, t.y - 0.05, t.z); m4.compose(p, q, s); sm.setMatrixAt(i, m4); cc.setHSL(0.08, 0.15, 0.75 + r() * 0.3); sm.setColorAt(i, cc); });
  sm.count = D.stumps.length; sm.castShadow = sm.receiveShadow = true; R.scene.add(sm);
}
export function colorize(g, hex) {
  const c = lin(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3)); if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); return g;
}

function buildSpecials(W) {
  const S = W.special, scene = R.scene;
  // LOS PEPINOS hillside sign
  if (S.sign) {
    const legM = std({ color: 0x5a5a56, metalness: 0.4, roughness: 0.6 });
    for (const L of S.sign) {
      const tex = canvasTex(128, 160, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = "#f2efe6"; x.font = "bold 150px Anton, Impact, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(L.ch, w / 2, h / 2 + 8); }, true, false);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(11, 14), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }));
      m.position.set(L.x, L.y + 9, L.z); m.rotation.x = -0.18; m.castShadow = true; scene.add(m);
      for (const dx of [-3, 3]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 9, 0.3), legM); leg.position.set(L.x + dx, L.y + 4.5, L.z - 1.5); scene.add(leg); }
    }
  }
  // pier + Ferris wheel
  if (S.pier) {
    const P = S.pier, wood = std({ map: TX.wood, color: 0xb59a78 });
    const pyl = []; for (let z = P.z0; z < P.z1; z += 8) for (const dx of [-6, 6]) pyl.push(new THREE.CylinderGeometry(0.3, 0.3, 14, 6).translate(P.x + dx, P.y - 7, z));
    for (let z = 684; z < 740; z += 8) for (const dx of [-20, -10, 10, 20]) pyl.push(new THREE.CylinderGeometry(0.3, 0.3, 14, 6).translate(P.x + dx, P.y - 7, z));
    addMesh(mergeBufferGeometries(pyl), std({ color: 0x4a3a2c }), true, true);
    const F = S.ferris, g = new THREE.Group(); g.position.set(F.x, F.y + F.r + 2, F.z); g.rotation.y = Math.PI / 2;
    const metal = std({ color: 0xe8e2d6, metalness: 0.5, roughness: 0.4 });
    const wheel = new THREE.Group();
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(F.r, 0.25, 6, 48), metal), new THREE.Mesh(new THREE.TorusGeometry(F.r * 0.96, 0.15, 6, 48).translate(0, 0, 1.2), metal));
    const spokes = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; spokes.push(new THREE.BoxGeometry(0.12, F.r, 0.12).translate(0, F.r / 2, 0).rotateZ(a)); }
    wheel.add(new THREE.Mesh(mergeBufferGeometries(spokes), metal));
    const cabCols = [0xff7a45, 0xffd166, 0x5f8a8b, 0xc8553d];
    R.ferrisCabs = [];
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.4), std({ color: cabCols[i % 4] })); cab.position.set(Math.cos(a) * F.r, Math.sin(a) * F.r, 0.6); wheel.add(cab); R.ferrisCabs.push(cab); }
    g.add(wheel); R.ferris = wheel;
    const legs = []; for (const s of [-1, 1]) for (const zz of [-1.6, 2.8]) legs.push(new THREE.BoxGeometry(0.5, F.r + 3, 0.5).translate(0, -(F.r + 3) / 2, 0).rotateZ(s * 0.35).translate(0, 0, zz));
    g.add(new THREE.Mesh(mergeBufferGeometries(legs), metal));
    g.traverse((o) => { o.castShadow = true; }); scene.add(g);
  }
  // containers
  if (S.containers) {
    const g = new THREE.BoxGeometry(1, 1, 1); const im = new THREE.InstancedMesh(g, std({ map: TX.container, roughness: 0.7, metalness: 0.2 }), S.containers.length);
    const m4 = new THREE.Matrix4(), cc = new THREE.Color();
    S.containers.forEach((c, i) => { m4.makeScale(c.w, 2.6, c.d); m4.setPosition(c.x, c.y + 1.3, c.z); im.setMatrixAt(i, m4); im.setColorAt(i, cc.set(c.col)); });
    im.castShadow = im.receiveShadow = true; scene.add(im);
  }
  // cranes
  if (S.cranes) for (const c of S.cranes) {
    const m = std({ color: 0xc9a227, metalness: 0.3, roughness: 0.6 }), parts = [];
    for (const [a, b] of [[-5.25, -5.25], [-5.25, 5.25], [5.25, -5.25], [5.25, 5.25]]) parts.push(new THREE.BoxGeometry(1.5, 31, 1.5).translate(c.x + a, 3 + 15.5, c.z + b));
    parts.push(new THREE.BoxGeometry(14, 2, 12).translate(c.x, 34, c.z), new THREE.BoxGeometry(60, 1.6, 2).translate(c.x - 10, 36, c.z), new THREE.BoxGeometry(4, 3, 3).translate(c.x + 14, 36, c.z));
    addMesh(mergeBufferGeometries(parts), m, true, true);
  }
  // radio masts (lattice)
  if (S.masts) for (const ms of S.masts) {
    const pts = [], h = ms.h, segs = 12;
    for (let i = 0; i < segs; i++) { const y0 = i / segs * h, y1 = (i + 1) / segs * h, w0 = 2.4 * (1 - i / segs * 0.75), w1 = 2.4 * (1 - (i + 1) / segs * 0.75); const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) { const [a, b] = cs[k], [c2, d] = cs[(k + 1) % 4]; pts.push(a * w0, y0, b * w0, a * w1, y1, b * w1, a * w0, y0, b * w0, c2 * w1, y1, d * w1, a * w1, y1, b * w1, c2 * w1, y1, d * w1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8b2a8 })); l.position.set(ms.x, ms.y, ms.z); scene.add(l);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.1) })); lamp.position.set(ms.x, ms.y + h, ms.z); scene.add(lamp);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.3, 16).rotateX(Math.PI / 2), std({ color: 0xdedad2 })); dish.position.set(ms.x + 1, ms.y + h * 0.7, ms.z); scene.add(dish);
  }
  // compound watchtowers
  if (S.watch) for (const w of S.watch) {
    const g = new THREE.Group(); const wood = std({ map: TX.wood, color: 0x8a7a62 });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.6, 4).rotateY(Math.PI / 4), std({ color: 0x4a4a40 })); roof.position.y = 10.2; g.add(roof);
    for (const [a, b] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 9.4, 0.2), wood); p.position.set(a, 4.7, b); g.add(p); }
    for (const sz of [-1.94, 1.94]) { const r = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 0.12), wood); r.position.set(0, 7.8, sz); g.add(r); }
    for (const sx of [-1.94, 1.94]) {
      const open = (w.x < 0 && sx > 0) || (w.x > 0 && sx < 0);
      if (open) { for (const sz of [-1.39, 1.39]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1, 1.1), wood); r.position.set(sx, 7.8, sz); g.add(r); } }
      else { const r = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1, 3.76), wood); r.position.set(sx, 7.8, 0); g.add(r); }
    }
    g.position.set(w.x, w.y, w.z); g.traverse((o) => { o.castShadow = true; }); scene.add(g);
  }
  // street lights
  if (W.lights.length) {
    const a = new Acc(), pc = new THREE.Color(0.06, 0.065, 0.07), lc = new THREE.Color(1.6, 1.55, 1.35);
    a.box(-0.22, 0.22, 0, 0.5, -0.22, 0.22, pc, 1); cyl(a, 0.13, 0.07, 0.5, 7.4, 8, pc);
    a.box(-1.7, 0.02, 7.2, 7.3, -0.05, 0.05, pc, 1); a.box(-0.6, 0.02, 6.7, 7.2, -0.03, 0.03, pc, 1);
    a.box(-2.15, -1.45, 7.05, 7.35, -0.22, 0.22, pc, 1); a.box(-2.08, -1.52, 7.0, 7.05, -0.17, 0.17, lc, 1);
    const im = new THREE.InstancedMesh(a.geo(), std({ vertexColors: true, metalness: 0.5, roughness: 0.5 }), W.lights.length); const m4 = new THREE.Matrix4();
    W.lights.forEach(([x, z], i) => { m4.makeTranslation(x, groundAt(W, x, z, 999), z); im.setMatrixAt(i, m4); }); im.castShadow = true; scene.add(im);
  }
  // compound flag mast with Dillion Group banner
  { const P = POIS.find((p) => p.id === "compound"); const y = terrainH(W, P.x + 6, P.z + 8); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 12, 6), std({ color: 0x9a9a92, metalness: 0.6 })); pole.position.set(P.x + 6, y + 6, P.z + 8); scene.add(pole);
    const ft = canvasTex(256, 128, (x, w, h) => { x.fillStyle = "#2d3424"; x.fillRect(0, 0, w, h); x.fillStyle = "#ff7a45"; x.fillRect(0, h - 18, w, 18); x.fillStyle = "#ffd166"; x.font = "bold 44px Anton, Impact, sans-serif"; x.textAlign = "center"; x.fillText("DILLION", w / 2, 58); x.font = "bold 20px sans-serif"; x.fillStyle = "#e8e4d8"; x.fillText("GROUP · ZONE NINE", w / 2, 88); }, true, false);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8, 8, 1), std({ map: ft, side: THREE.DoubleSide })); flag.position.set(P.x + 6 + 1.85, y + 11, P.z + 8); scene.add(flag); R.flag = flag; }
  // tactical zipline ascenders
  R.zipPulleys = [];
  if (W.ziplines && W.ziplines.length) {
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ad, metalness: 0.85, roughness: 0.25 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c3238, metalness: 0.72, roughness: 0.35 });
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.3, roughness: 0.45 });
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0x16181a, metalness: 0.25, roughness: 0.6 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.65, roughness: 0.3 });
    const beaconBaseMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beaconTopMat = new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const lampCyan = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.8, roughness: 0.2 });
    const lampAmber = new THREE.MeshStandardMaterial({ color: 0xffb52e, emissive: 0xffb52e, emissiveIntensity: 1.8, roughness: 0.2 });
    const wheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12);
    const ringGeo = new THREE.RingGeometry(0.52, 0.68, 24).rotateX(-Math.PI / 2);
    const up = new THREE.Vector3(0, 1, 0);
    const zipBuckets = new Map();
    for (const z of W.ziplines) {
      const grp = new THREE.Group();
      const dx = z.x1 - z.x0, dz = z.z1 - z.z0, hlen = Math.hypot(dx, dz);
      const dirX = hlen > 0.05 ? dx / hlen : 0, dirZ = hlen > 0.05 ? dz / hlen : 1;
      const yaw = Math.atan2(dirX, dirZ);
      // yellow/black safety pylon base at (x0, y0, z0)
      const base = new THREE.Group();
      base.position.set(z.x0, z.y0, z.z0); base.rotation.y = yaw;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.95), steelMat); pad.position.y = 0.07; base.add(pad);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.24), pylonMat); post.position.y = 0.85; base.add(post);
      for (const hy of [0.42, 0.95, 1.38]) { const band = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.14, 0.27), hazardMat); band.position.y = hy; base.add(band); }
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.42), steelMat); head.position.set(0, 1.62, 0.08); base.add(head);
      const baseWheel = new THREE.Mesh(wheelGeo, wheelMat); baseWheel.rotation.z = Math.PI / 2; baseWheel.position.set(0, 1.54, 0.18); base.add(baseWheel);
      const baseLamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), lampCyan); baseLamp.position.set(0, 1.78, 0.08); base.add(baseLamp);
      const baseRing = new THREE.Mesh(ringGeo, beaconBaseMat); baseRing.position.y = 0.04; base.add(baseRing);
      grp.add(base);
      // top pulley bracket at (x1, y1, z1)
      const top = new THREE.Group();
      top.position.set(z.x1, z.y1, z.z1); top.rotation.y = yaw;
      const stanchion = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.22, 0.18), steelMat); stanchion.position.set(0, 1.11, 0.58); top.add(stanchion);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.82), pylonMat); arm.position.set(0, 2.14, 0.26); top.add(arm);
      const clampBlk = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.28), hazardMat); clampBlk.position.set(0, 2.02, 0); top.add(clampBlk);
      const topWheel = new THREE.Mesh(wheelGeo, wheelMat); topWheel.rotation.z = Math.PI / 2; topWheel.position.set(0, 1.98, 0); top.add(topWheel);
      const topLamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), lampAmber); topLamp.position.set(0, 2.28, 0.1); top.add(topLamp);
      const topRing = new THREE.Mesh(ringGeo, beaconTopMat); topRing.position.y = 0.04; top.add(topRing);
      grp.add(top);
      // industrial steel ascender cable spanning base pulley to top pulley
      const pA = new THREE.Vector3(z.x0 + dirX * 0.14, z.y0 + 1.54, z.z0 + dirZ * 0.14);
      const pB = new THREE.Vector3(z.x1, z.y1 + 1.98, z.z1);
      const cVec = pB.clone().sub(pA), cLen = cVec.length();
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, cLen, 6), cableMat);
      cable.position.copy(pA).addScaledVector(cVec, 0.5);
      cable.quaternion.setFromUnitVectors(up, cVec.normalize());
      grp.add(cable);
      grp.traverse((o) => { if (o.isMesh && o !== baseRing && o !== topRing) o.castShadow = true; });
      // bake the static parts (pylon, bands, bracket, lamps, cable) into shared per-material buckets; only the
      // animated wheels + beacon rings stay as their own meshes (~11 fewer draw calls per zipline)
      grp.updateMatrixWorld(true);
      const stat = []; grp.traverse((o) => { if (o.isMesh && o !== baseWheel && o !== topWheel && o !== baseRing && o !== topRing) stat.push(o); });
      for (const o of stat) { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k); (zipBuckets.get(o.material) || zipBuckets.set(o.material, []).get(o.material)).push(g); o.parent.remove(o); }
      scene.add(grp);
      R.zipPulleys.push({ baseWheel, topWheel, baseRing, topRing, phase: z.id * 1.1 });
    }
    for (const [mat, list] of zipBuckets) { const m = new THREE.Mesh(mergeBufferGeometries(list), mat); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); }
  }
  // Keycard Vaults (armored concrete bunker + animated steel door + locking wheel + keypad + status light)
  R.vaultDoors = new Map();
  if (W.vaults && W.vaults.length) {
    const wallMat = std({ map: TX.concrete, color: 0x6f736e, roughness: 0.9 });
    const floorMat = std({ map: TX.concrete, color: 0x4b4f4d, roughness: 0.85 });
    const trimMat = std({ map: TX.metal, color: 0x262b30, metalness: 0.65, roughness: 0.4 });
    const steelMat = std({ map: TX.metal, color: 0x4b535c, metalness: 0.78, roughness: 0.32 });
    const wheelMat = std({ color: 0x9aa4ad, metalness: 0.85, roughness: 0.25 });
    const brassMat = std({ color: 0xd99b26, metalness: 0.75, roughness: 0.3 });
    const keypadMat = std({ color: 0x16191d, metalness: 0.4, roughness: 0.5 });
    const screenMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const addBoxMesh = (w, h, d, x, y, z, mat, parent, cast = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    for (const v of W.vaults) {
      const group = new THREE.Group();
      group.position.set(v.x, v.y, v.z);
      group.rotation.y = v.yaw || 0;
      // bunker structure matching static colliders (4.4m x 3.8m x 3.2m)
      addBoxMesh(4.4, 0.82, 3.8, 0, -0.39, 0, floorMat, group, false);
      addBoxMesh(4.4, 3.8, 0.4, 0, 1.1, -1.7, wallMat, group);
      addBoxMesh(0.4, 3.8, 3.8, -2.0, 1.1, 0, wallMat, group);
      addBoxMesh(0.4, 3.8, 3.8, 2.0, 1.1, 0, wallMat, group);
      addBoxMesh(0.9, 3.8, 0.4, -1.75, 1.1, 1.7, wallMat, group);
      addBoxMesh(0.9, 3.8, 0.4, 1.75, 1.1, 1.7, wallMat, group);
      addBoxMesh(2.6, 0.5, 0.4, 0, 2.75, 1.7, wallMat, group);
      addBoxMesh(4.7, 0.3, 4.1, 0, 3.1, 0, wallMat, group);
      // metallic trim & doorway frame
      addBoxMesh(4.78, 0.14, 4.18, 0, 3.18, 0, trimMat, group);
      addBoxMesh(0.14, 2.55, 0.46, -1.32, 1.25, 1.7, trimMat, group);
      addBoxMesh(0.14, 2.55, 0.46, 1.32, 1.25, 1.7, trimMat, group);
      addBoxMesh(2.8, 0.16, 0.46, 0, 2.54, 1.7, trimMat, group);
      addBoxMesh(1.9, 0.12, 0.08, 0, 2.78, 1.92, brassMat, group);
      addBoxMesh(1.6, 0.06, 0.2, 0, 2.92, 0, lampMat, group, false);
      // animated steel vault door hinged at left jamb (-1.3, 1.25, 1.72)
      const doorGeo = new THREE.BoxGeometry(2.6, 2.5, 0.24);
      doorGeo.translate(1.3, 0, 0);
      const door = new THREE.Mesh(doorGeo, steelMat);
      door.position.set(-1.3, 1.25, 1.72);
      door.castShadow = door.receiveShadow = true;
      addBoxMesh(2.44, 0.12, 0.06, 1.3, 0.88, 0.13, trimMat, door);
      addBoxMesh(2.44, 0.12, 0.06, 1.3, -0.88, 0.13, trimMat, door);
      for (const hy of [-0.75, 0.75]) {
        const hMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.32, 10), trimMat);
        hMesh.position.set(0, hy, 0.12);
        door.add(hMesh);
      }
      for (const by of [-0.6, 0, 0.6]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 10).rotateZ(Math.PI / 2), wheelMat);
        bolt.position.set(2.58, by, 0);
        door.add(bolt);
      }
      // circular locking wheel + spokes
      const wheel = new THREE.Group();
      wheel.position.set(1.3, 0, 0.2);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 24), wheelMat);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 12).rotateX(Math.PI / 2), brassMat);
      wheel.add(rim, hub);
      for (let k = 0; k < 4; k++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.82, 0.04), wheelMat);
        spoke.rotation.z = k * Math.PI / 4;
        wheel.add(spoke);
      }
      door.add(wheel);
      group.add(door);
      // keypad terminal on right jamb + glowing status light (red #ff3b30 -> emerald #4ade80 when open)
      const statusMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff3b30, emissiveIntensity: 2.2, roughness: 0.25 });
      addBoxMesh(0.28, 0.42, 0.12, 1.72, 1.35, 1.94, keypadMat, group);
      addBoxMesh(0.18, 0.2, 0.02, 1.72, 1.31, 2.0, screenMat, group, false);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), statusMat);
      led.position.set(1.72, 1.68, 1.96);
      group.add(led);
      const headerLed = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.1), statusMat);
      headerLed.position.set(0, 2.56, 1.95);
      group.add(headerLed);
      scene.add(group);
      R.vaultDoors.set(v.id, { group, door, statusMat, yaw: v.yaw || 0 });
    }
  }
  // range targets backdrop (berm)
  if (S.range) { const b = new THREE.Mesh(new THREE.BoxGeometry(60, 6, 4), std({ color: 0x6a5f4a })); b.position.set(S.range.x, terrainH(W, S.range.x, S.range.z - 235) + 3, S.range.z - 235); scene.add(b); }
}

// ---------------------------------------------------------------------------------------------
// detail pass: window frames + glass, door frames, fences, utility poles + wires, road decals, grass
function buildDetails(W) {
  const frame = new Acc(), glass = new Acc(), white = lin(0xd8d2c4), dark = lin(0x3a3632), glassC = lin(0xffffff);
  for (const b of W.buildings) {
    if (!b.enter) continue;
    const sides = { n: [b.x0, b.z0, 1, 0, 0, -1], s: [b.x0, b.z1, 1, 0, 0, 1], w: [b.x0, b.z0, 0, 1, -1, 0], e: [b.x1, b.z0, 0, 1, 1, 0] };
    const fc = b.style === "metal" || b.style === "bunker" ? dark : b.style === "glass" ? dark : white;
    for (const k of ["n", "s", "e", "w"]) {
      const ops = b[k + "Ops"]; if (!ops) continue; const [sx, sz, dx, dz, nx, nz] = sides[k];
      for (const o of ops) {
        if (o.w > 6) continue; // hangar/warehouse doors stay open frames
        const u0 = o.u - o.w / 2, u1 = o.u + o.w / 2, y0 = b.y + o.y0, y1 = b.y + Math.min(o.y1, b.h - 0.05), t = 0.07, out = 0.16;
        const P = (u, off) => [sx + dx * u + nx * off, sz + dz * u + nz * off];
        const fb = (ua, ub, ya, yb) => { const [ax, az] = P(ua, -out), [bx2, bz2] = P(ub, out); frame.box(Math.min(ax, bx2), Math.max(ax, bx2), ya, yb, Math.min(az, bz2), Math.max(az, bz2), fc, 1); };
        fb(u0 - t, u0, y0, y1 + t); fb(u1, u1 + t, y0, y1 + t); fb(u0 - t, u1 + t, y1, y1 + t);
        if (o.win) { fb(u0 - t, u1 + t, y0 - t, y0); fb(o.u - 0.025, o.u + 0.025, y0, y1); // sill + mullion
          const [ax, az] = P(u0, 0), [bx2, bz2] = P(u1, 0); if (dx) glass.quad([ax, y0, az], [bx2, y0, bz2], [bx2, y1, bz2], [ax, y1, az], [nx, 0, nz], glassC, [0, 0], [1, 0], [1, 1], [0, 1]); else glass.quad([ax, y0, az], [bx2, y0, bz2], [bx2, y1, bz2], [ax, y1, az], [nx, 0, nz], glassC, [0, 0], [1, 0], [1, 1], [0, 1]); }
      }
    }
  }
  if (!frame.empty) addMesh(frame.geo(), std({ vertexColors: true, roughness: 0.7 }), true, true);
  if (!glass.empty) { const m = new THREE.MeshStandardMaterial({ color: 0x5f7684, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.4 }); const mesh = addMesh(glass.geo(), m, false, false); mesh.renderOrder = 1; }
  // fences
  const fz = new Acc(), wood = lin(0x9a8a70), wire = lin(0x6a6a62);
  for (const f of W.fences) {
    const edges = [["n", f.x0, f.z0, f.x1, f.z0], ["s", f.x0, f.z1, f.x1, f.z1], ["w", f.x0, f.z0, f.x0, f.z1], ["e", f.x1, f.z0, f.x1, f.z1]];
    for (const [k, ax, az, bx2, bz2] of edges) {
      const L = Math.hypot(bx2 - ax, bz2 - az), n = Math.ceil(L / 2.2), col = f.kind === "picket" ? wood : wire;
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = lerp(ax, bx2, t), z = lerp(az, bz2, t);
        if (k === f.gap && Math.hypot(x - f.gx, z - f.gz) < 2.4) continue;
        const y = terrainH(W, x, z); fz.box(x - 0.05, x + 0.05, y - 0.2, y + (f.kind === "picket" ? 1.05 : 1.25), z - 0.05, z + 0.05, col, 1);
        if (i < n) { const x2 = lerp(ax, bx2, (i + 1) / n), z2 = lerp(az, bz2, (i + 1) / n); if (k === f.gap && Math.hypot((x + x2) / 2 - f.gx, (z + z2) / 2 - f.gz) < 2.4) continue; const y2 = terrainH(W, x2, z2);
          for (const hh of f.kind === "picket" ? [0.35, 0.8] : [0.5, 0.85, 1.15]) { const th = f.kind === "picket" ? 0.04 : 0.012; fz.quad([x, y + hh - th, z], [x2, y2 + hh - th, z2], [x2, y2 + hh + th, z2], [x, y + hh + th, z], [0, 0, 1], col, [0, 0], [1, 0], [1, 1], [0, 1]); }
          if (f.kind === "picket") for (let q = 1; q < 6; q++) { const px = lerp(x, x2, q / 6), pz = lerp(z, z2, q / 6), py = lerp(y, y2, q / 6); fz.box(px - 0.035, px + 0.035, py, py + 0.95, pz - 0.015, pz + 0.015, col, 1); } }
      }
    }
  }
  if (!fz.empty) addMesh(fz.geo(), std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), true, true);
  // utility poles + sagging wires
  const pa = new Acc(), pc = lin(0x5a4a3a), wires = [];
  for (const line of W.poles) {
    line.forEach(([x, y, z], i) => { pa.box(x - 0.12, x + 0.12, y - 0.3, y + 9, z - 0.12, z + 0.12, pc, 1); pa.box(x - 0.9, x + 0.9, y + 8.4, y + 8.55, z - 0.07, z + 0.07, pc, 1);
      if (i > 0) { const [x0, y0, z0] = line[i - 1]; for (const off of [-0.7, 0, 0.7]) for (let k = 0; k < 8; k++) { const t0 = k / 8, t1 = (k + 1) / 8, sag = (t) => -Math.sin(t * Math.PI) * 0.9; wires.push(lerp(x0, x, t0) + off, lerp(y0, y, t0) + 8.6 + sag(t0), lerp(z0, z, t0), lerp(x0, x, t1) + off, lerp(y0, y, t1) + 8.6 + sag(t1), lerp(z0, z, t1)); } } });
  }
  if (!pa.empty) addMesh(pa.geo(), std({ vertexColors: true, map: TX.wood, roughness: 0.9 }), true, true);
  if (wires.length) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(wires, 3)); R.scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1c1c1c }))); }
  // road decals (cracks, patches, oil)
  const dtex = canvasTex(256, 256, (x, w, h) => { x.clearRect(0, 0, w, h); const r = mulberry32(31);
    // 0: crack
    x.strokeStyle = "rgba(20,20,20,0.8)"; x.lineWidth = 2; x.beginPath(); let px = 10, py = 64; x.moveTo(px, py); for (let i = 0; i < 14; i++) { px += 8; py += (r() - 0.5) * 18; x.lineTo(px, py); } x.stroke();
    // 1: patch
    x.fillStyle = "rgba(30,30,32,0.55)"; x.fillRect(140, 20, 100, 90);
    // 2: oil
    const g = x.createRadialGradient(64, 192, 4, 64, 192, 56); g.addColorStop(0, "rgba(10,10,12,0.7)"); g.addColorStop(1, "rgba(10,10,12,0)"); x.fillStyle = g; x.fillRect(0, 128, 128, 128);
    // 3: dirt
    for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(90,75,55,${r() * 0.3})`; x.beginPath(); x.arc(192 + (r() - 0.5) * 100, 192 + (r() - 0.5) * 100, 2 + r() * 6, 0, 7); x.fill(); } }, true, false);
  const da = new Acc(), dc = lin(0xffffff);
  for (const d of W.decals) {
    const y = Math.max(terrainH(W, d.x, d.z), 0) + 0.1 + (W.lpStreets && d.x > 285 && d.x < 595 && d.z > 285 && d.z < 565 ? 0 : 0), ca = Math.cos(d.rot) * d.s, sa = Math.sin(d.rot) * d.s, u0 = (d.t % 2) * 0.5, v0 = d.t < 2 ? 0.5 : 0;
    da.quad([d.x - ca - sa, y, d.z - sa + ca], [d.x + ca - sa, y, d.z + sa + ca], [d.x + ca + sa, y, d.z + sa - ca], [d.x - ca + sa, y, d.z - sa - ca], [0, 1, 0], dc, [u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v0 + 0.5], [u0, v0 + 0.5]);
  }
  if (!da.empty) { const m = std({ map: dtex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexColors: true }); const mesh = addMesh(da.geo(), m, false, true); mesh.renderOrder = 1; }
  // THE PIT — 1v1 Second-Chance Gulag Arena visuals
  if (W.pit) {
    const pt = W.pit, grp = new THREE.Group();
    const fl = new THREE.Mesh(new THREE.BoxGeometry(pt.hw * 2 + 2, 2, pt.hd * 2 + 2), std({ map: TX.concrete, color: 0x7c7a72, roughness: 0.92 }));
    fl.position.set(pt.x, pt.y - 1, pt.z); fl.receiveShadow = true; grp.add(fl);
    const wMat = std({ map: TX.concrete, color: 0x646660, roughness: 0.88 });
    const cMat = std({ map: TX.concrete, color: 0x867e6d, roughness: 0.85 });
    const trimMat = new THREE.MeshBasicMaterial({ color: 0xff7a45 });
    for (const w of pt.walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0, w.y1 - w.y0, w.z1 - w.z0), w.kind === "perim" ? wMat : cMat);
      m.position.set((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, (w.z0 + w.z1) / 2);
      m.castShadow = m.receiveShadow = true; grp.add(m);
      if (w.kind !== "perim") {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0 + 0.04, 0.12, w.z1 - w.z0 + 0.04), trimMat);
        cap.position.set((w.x0 + w.x1) / 2, w.y1 + 0.05, (w.z0 + w.z1) / 2); grp.add(cap);
      }
    }
    // central overtime capture ring + stadium floodlight strips
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.9, 3.4, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd166, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    ring.position.set(pt.x, pt.y + 0.06, pt.z); grp.add(ring);
    const poleMat = std({ color: 0x26282a, metalness: 0.6 }), lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.2, 1.8) });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 10, 6), poleMat);
      p.position.set(pt.x + sx * (pt.hw - 0.5), pt.y + 5, pt.z + sz * (pt.hd - 0.5)); grp.add(p);
      const l = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.4), lampMat);
      l.position.set(pt.x + sx * (pt.hw - 1.2), pt.y + 9.8, pt.z + sz * (pt.hd - 1.2)); l.lookAt(pt.x, pt.y, pt.z); grp.add(l);
    }
    R.scene.add(grp);
  }
}
// ---------------------------------------------------------------------------------------------
// Mason Heights detail: window glass, sills + mullions, shop/roof signs (one atlas), ceiling light panels,
// roof tanks + AC, plank-bridge ropes, scaffolding, the tower crane, square furniture and the jar sculpture.
// Walls, slabs and stairs are boxes and already live in the island meshes; this adds 4 draw calls.
function buildDistrict(W) {
  const D = W.district; if (!D) return;
  const det = new Acc(), gl = new Acc(), lt = new Acc(), sg = new Acc(), C = (h) => lin(h), up = [0, 1, 0];
  const glassC = lin(0xffffff), N = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
  // windows
  for (const g of D.glass) {
    const alongX = g.az === g.bz;
    if (g.pane) gl.quad([g.ax, g.y0, g.az], [g.bx, g.y0, g.bz], [g.bx, g.y1, g.bz], [g.ax, g.y1, g.az], alongX ? [0, 0, 1] : [1, 0, 0], glassC, [0, 0], [1, 0], [1, 1], [0, 1]);
    const fc = C(g.sill ? 0xd8d2c4 : 0x2e3338);
    if (g.sill) { if (alongX) det.box(g.ax - 0.12, g.bx + 0.12, g.y0 - 0.07, g.y0, g.az - 0.28, g.az + 0.28, fc, 1); else det.box(g.ax - 0.28, g.ax + 0.28, g.y0 - 0.07, g.y0, g.az - 0.12, g.bz + 0.12, fc, 1); }
    if (g.pane) { const mx = (g.ax + g.bx) / 2, mz = (g.az + g.bz) / 2; if (alongX) det.box(mx - 0.035, mx + 0.035, g.y0, g.y1, g.az - 0.05, g.az + 0.05, fc, 1); else det.box(g.ax - 0.05, g.ax + 0.05, g.y0, g.y1, mz - 0.035, mz + 0.035, fc, 1); }
  }
  // signs: backing board (detail) + atlas quad
  const names = MH_SHOPS, atlas = canvasTex(1024, 1024, (x, w, h) => {
    const bgs = ["#2d3a2e", "#5a2a22", "#1f3446", "#3a3530", "#6a4a1e", "#24403a"];
    for (let i = 0; i < names.length; i++) {
      const cx = (i % 2) * 512, cy = Math.floor(i / 2) * 64, big = i >= 12;
      x.fillStyle = i === 12 ? "#1c1f22" : i === 14 ? "#d8b030" : bgs[i % bgs.length]; x.fillRect(cx, cy, 512, 64);
      x.strokeStyle = i === 14 ? "#1c1f22" : "rgba(240,230,200,0.6)"; x.lineWidth = 3; x.strokeRect(cx + 4, cy + 4, 504, 56);
      x.fillStyle = i === 12 ? "#ff7a45" : i === 14 ? "#1c1f22" : "#f2ead6"; x.textAlign = "center"; x.textBaseline = "middle";
      x.font = (big ? "bold 40px " : "bold 34px ") + "Anton, Impact, sans-serif"; x.fillText(names[i], cx + 256, cy + 34, 480);
    }
  }, true, false);
  for (const s of D.signs) {
    const [nx, nz] = N[s.side], tx = -nz, tz = nx, hw = s.w / 2, o = s.roof ? 0.35 : 0.2, x = s.x + nx * o, z = s.z + nz * o, y0 = s.y - s.h, y1 = s.y;
    const bx0 = x - tx * hw + nx * -0.08, bx1 = x + tx * hw + nx * 0.02, bz0 = z - tz * hw + nz * -0.08, bz1 = z + tz * hw + nz * 0.02;
    det.box(Math.min(bx0, bx1) - 0.05, Math.max(bx0, bx1) + 0.05, y0 - 0.06, y1 + 0.06, Math.min(bz0, bz1) - 0.05, Math.max(bz0, bz1) + 0.05, C(0x2a2826), 1);
    if (s.roof) for (const k of [-0.7, 0.7]) { const px = x + tx * hw * k, pz = z + tz * hw * k; det.box(px - 0.08, px + 0.08, y0 - 2.7, y0, pz - 0.08, pz + 0.08, C(0x3a3836), 1); }
    const fx = x + nx * 0.1, fz = z + nz * 0.1, i = s.name, u0 = (i % 2) * 0.5, v1 = 1 - Math.floor(i / 2) / 16, v0 = v1 - 1 / 16;
    const a = [fx - tx * hw, y0, fz - tz * hw], b = [fx + tx * hw, y0, fz + tz * hw], c2 = [fx + tx * hw, y1, fz + tz * hw], d = [fx - tx * hw, y1, fz - tz * hw];
    // quad must face outward (+n): order so that the text reads left-to-right from outside
    sg.quad(b, a, d, c2, [nx, 0, nz], glassC, [u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v1], [u0, v1]);
    if (s.roof) sg.quad(a, b, c2, d, [-nx, 0, -nz], lin(0x666666), [u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v1], [u0, v1]);
    if (s.awn) { const ay = y0 - 0.15, dep = 1.3, aw = Math.min(hw + 0.6, 4.2), cols = [0xb8442a, 0x2a6a5a, 0xd8a030, 0x2e4a6a]; for (let k = 0; k < 8; k++) { const t0 = -aw + k * aw / 4, t1 = t0 + aw / 4, p = (t) => [x + tx * t, z + tz * t], [ax, az] = p(t0), [bx2, bz2] = p(t1); det.quad([ax, ay, az], [bx2, ay, bz2], [bx2 + nx * dep, ay - 0.6, bz2 + nz * dep], [ax + nx * dep, ay - 0.6, az + nz * dep], [nx * 0.4, 0.9, nz * 0.4], C(cols[(s.name + (k % 2) * 2) % 4]), [0, 0], [1, 0], [1, 1], [0, 1]); det.quad([ax + nx * dep, ay - 0.6, az + nz * dep], [bx2 + nx * dep, ay - 0.6, bz2 + nz * dep], [bx2, ay, bz2], [ax, ay, az], [-nx * 0.4, -0.9, -nz * 0.4], C(0x5a4a3a), [0, 0], [1, 0], [1, 1], [0, 1]); } }
  }
  // ceiling light panels (offices, garage, bulkheads)
  const lc = new THREE.Color(1, 1, 1);
  for (const L of D.lights) lt.quad([L.x - L.w / 2, L.y, L.z + L.d / 2], [L.x + L.w / 2, L.y, L.z + L.d / 2], [L.x + L.w / 2, L.y, L.z - L.d / 2], [L.x - L.w / 2, L.y, L.z - L.d / 2], [0, -1, 0], lc, [0, 0], [1, 0], [1, 1], [0, 1]);
  // roof water tanks on legs + AC units
  for (const t of D.tanks) { for (const [a, b] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) det.box(t.x + a - 0.08, t.x + a + 0.08, t.y, t.y + 1.6, t.z + b - 0.08, t.z + b + 0.08, C(0x3a3632), 1); const st = det.p.length; cyl(det, 1.3, 1.3, 1.6, 3.9, 12, C(0x7a5a3e)); cyl(det, 1.35, 0.15, 3.9, 4.5, 12, C(0x4a4440)); xform(det, st, t.x, t.y, t.z); }
  for (const a of D.ac) { det.box(a.x - 0.8, a.x + 0.8, a.y, a.y + 1.15, a.z - 0.6, a.z + 0.6, C(0xa8aca8), 1); const st = det.p.length; cyl(det, 0.42, 0.42, 1.15, 1.2, 10, C(0x3a3c3e)); xform(det, st, a.x, a.y, a.z); }
  // plank bridges: posts + rope rails; skybridge: roof frame
  for (const br of D.bridges) {
    if (br.kind === "plank") { for (const s of [-1, 1]) { const z = br.z + s * (br.w / 2 + 0.05); for (let x = br.x0 + 0.4; x <= br.x1 - 0.3; x += 2.4) det.box(x - 0.05, x + 0.05, br.y - 0.15, br.y + 1.0, z - 0.05, z + 0.05, C(0x6a5034), 1); det.box(br.x0 + 0.4, br.x1 - 0.4, br.y + 0.92, br.y + 0.97, z - 0.025, z + 0.025, C(0xb8a070), 1); }
      for (let x = br.x0 + 0.3; x < br.x1 - 0.2; x += 0.5) det.box(x, x + 0.04, br.y - 0.15, br.y + 0.005, br.z - br.w / 2, br.z + br.w / 2, C(0x4a3a28), 1); }
    else { for (const s of [-1, 1]) for (let x = br.x0 + 0.5; x <= br.x1 - 0.4; x += 2.6) det.box(x - 0.06, x + 0.06, br.y, br.y + 2.6, br.z + s * br.w / 2 - 0.06, br.z + s * br.w / 2 + 0.06, C(0x30363c), 1); det.box(br.x0 + 0.4, br.x1 - 0.4, br.y + 2.6, br.y + 2.72, br.z - br.w / 2 - 0.1, br.z + br.w / 2 + 0.1, C(0x30363c), 1);
      gl.quad([br.x0 + 0.4, br.y + 1.05, br.z - br.w / 2], [br.x1 - 0.4, br.y + 1.05, br.z - br.w / 2], [br.x1 - 0.4, br.y + 2.6, br.z - br.w / 2], [br.x0 + 0.4, br.y + 2.6, br.z - br.w / 2], [0, 0, 1], glassC, [0, 0], [1, 0], [1, 1], [0, 1]);
      gl.quad([br.x0 + 0.4, br.y + 1.05, br.z + br.w / 2], [br.x1 - 0.4, br.y + 1.05, br.z + br.w / 2], [br.x1 - 0.4, br.y + 2.6, br.z + br.w / 2], [br.x0 + 0.4, br.y + 2.6, br.z + br.w / 2], [0, 0, 1], glassC, [0, 0], [1, 0], [1, 1], [0, 1]); }
  }
  // scaffolding (south face of the building site)
  const sc = C(0x8a8e90), sy = C(0xd0a028);
  for (const s of D.scaffold) {
    for (let x = s.x0; x <= s.x1 + 0.01; x += (s.x1 - s.x0) / Math.round((s.x1 - s.x0) / 2.4)) for (const z of [s.z + 0.1, s.z + 1.38]) det.box(x - 0.045, x + 0.045, s.y0 - 0.1, s.y1, z - 0.045, z + 0.045, sc, 1);
    for (let k = 1; k <= s.n; k++) { const y = s.y0 + k * MH.FH; for (const hh of [0.5, 1.0]) det.box(s.x0, s.x1, y + hh - 0.035, y + hh + 0.035, s.z + 1.38 - 0.04, s.z + 1.38 + 0.04, sc, 1); det.box(s.x0, s.x1, y, y + 0.18, s.z + 1.39, s.z + 1.43, sy, 1); }
    for (let k = 0; k < s.n; k++) { const y = s.y0 + k * MH.FH, st = det.p.length, L = Math.hypot(MH.FH, 2.4); det.box(-0.03, 0.03, 0, L, -0.03, 0.03, sc, 1); xform(det, st, 0, 0, 0, 0, 0); const a = Math.atan2(2.4, MH.FH), x0 = s.x0 + (k % 3) * 4.8 + 1; for (let i = st; i < det.p.length; i += 3) { const yy = det.p[i + 1], xx = det.p[i]; det.p[i] = x0 + xx * Math.cos(a) + yy * Math.sin(a); det.p[i + 1] = y + yy * Math.cos(a) - xx * Math.sin(a); det.p[i + 2] += s.z + 1.45; } }
  }
  // tower crane: lattice mast, jib + counter-jib, cab, counterweights, trolley + hook
  if (D.crane) {
    const k = D.crane, y = k.y, yc = C(0xd8a020), dk = C(0x2a2a2a), hm = 1.0;
    for (const [a, b] of [[-hm, -hm], [hm, -hm], [-hm, hm], [hm, hm]]) det.box(k.x + a - 0.12, k.x + a + 0.12, y, y + k.h, k.z + b - 0.12, k.z + b + 0.12, yc, 1);
    for (let yy = y + 2; yy < y + k.h; yy += 2.2) { det.box(k.x - hm, k.x + hm, yy, yy + 0.1, k.z - hm - 0.05, k.z - hm + 0.05, yc, 1); det.box(k.x - hm, k.x + hm, yy, yy + 0.1, k.z + hm - 0.05, k.z + hm + 0.05, yc, 1); det.box(k.x - hm - 0.05, k.x - hm + 0.05, yy + 1.1, yy + 1.2, k.z - hm, k.z + hm, yc, 1); det.box(k.x + hm - 0.05, k.x + hm + 0.05, yy + 1.1, yy + 1.2, k.z - hm, k.z + hm, yc, 1); }
    const jy = y + k.h, x0 = k.x - k.jib, x1 = k.x + k.cj;
    det.box(k.x - 1.6, k.x + 1.6, jy, jy + 0.5, k.z - 1.6, k.z + 1.6, yc, 1);
    det.box(k.x + 0.2, k.x + 2.4, jy + 0.5, jy + 2.6, k.z + 1.1, k.z + 2.6, C(0xe8e4d8), 1);
    for (const s of [-0.7, 0.7]) det.box(x0, x1, jy + 0.5, jy + 0.68, k.z + s - 0.09, k.z + s + 0.09, yc, 1);
    det.box(x0 + 2, k.x, jy + 2.1, jy + 2.25, k.z - 0.08, k.z + 0.08, yc, 1);
    for (let xx = x0 + 1; xx < x1; xx += 1.8) det.box(xx - 0.06, xx + 0.06, jy + 0.68, jy + (xx < k.x ? 2.1 - (k.x - xx) / k.jib * 1.5 : 1.4), k.z - 0.7, k.z + 0.7, yc, 1);
    det.box(k.x - 0.15, k.x + 0.15, jy, jy + 6, k.z - 0.15, k.z + 0.15, yc, 1);
    det.box(x1 - 3.2, x1 - 0.3, jy - 1.4, jy + 0.5, k.z - 1.0, k.z + 1.0, C(0x8a8a84), 1);
    const tx = k.x - k.jib * 0.55; det.box(tx - 0.5, tx + 0.5, jy + 0.2, jy + 0.5, k.z - 0.6, k.z + 0.6, dk, 1); det.box(tx - 0.02, tx + 0.02, jy - 16, jy + 0.2, k.z - 0.02, k.z + 0.02, dk, 1); det.box(tx - 0.35, tx + 0.35, jy - 16.8, jy - 16, k.z - 0.25, k.z + 0.25, C(0xc84a2a), 1);
    lt.box(k.x - 0.25, k.x + 0.25, jy + 6, jy + 6.4, k.z - 0.25, k.z + 0.25, lin(0xff3020), 1);
  }
  // square: planters, the jar sculpture, parking-deck stripes
  for (const p of D.planters || []) { det.box(p.x - 1.1, p.x + 1.1, p.y - 0.3, p.y + 0.9, p.z - 1.1, p.z + 1.1, C(0x9a958a), 1); det.box(p.x - 0.95, p.x + 0.95, p.y + 0.9, p.y + 0.95, p.z - 0.95, p.z + 0.95, C(0x3a3020), 1); const st = det.p.length; det.box(-0.7, 0.7, 0.9, 2.2, -0.7, 0.7, C(0x4a6a32), 1); xform(det, st, p.x, p.y, p.z, 0.785); }
  if (D.jar) { const j = D.jar; det.box(j.x - 2.4, j.x + 2.4, j.y - 0.5, j.y + 0.9, j.z - 2.4, j.z + 2.4, C(0x8a8478), 1); det.box(j.x - 2.55, j.x + 2.55, j.y + 0.9, j.y + 1.0, j.z - 2.55, j.z + 2.55, C(0x6a665e), 1);
    let st = det.p.length; cyl(det, 1.05, 1.05, 1.0, 4.4, 14, C(0x5f8a3a)); cyl(det, 1.05, 0.6, 4.4, 4.9, 14, C(0x5f8a3a)); xform(det, st, j.x + 0.2, j.y, j.z, 0, 0.1);
    st = det.p.length; cyl(det, 1.55, 1.55, 4.9, 5.4, 18, C(0xb8902a)); xform(det, st, j.x, j.y, j.z);
    st = gl.p.length; cyl(gl, 1.5, 1.5, 1.0, 4.9, 18, glassC, false); xform(gl, st, j.x, j.y, j.z); }
  for (const s of D.stripes) det.box(s.x - 0.06, s.x + 0.06, s.y + 0.005, s.y + 0.02, s.z0, s.z1, C(0xe8e4d8), 1);
  for (const r of D.ramps || []) { const n = 6; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, z = lerp(r.z0, r.z1, t), yy = r.y + (r.up > 0 ? t : 1 - t) * MH.FH + 0.03; det.box((r.x0 + r.x1) / 2 - 0.4, (r.x0 + r.x1) / 2 + 0.4, yy, yy + 0.02, z - 0.06, z + 0.06, C(0xe0c040), 1); } }
  // meshes
  bakeGroundAO(W, det, 0.6, 0.8);
  addMesh(det.geo(), std({ vertexColors: true, roughness: 0.75, metalness: 0.15 }), true, true);
  const gm = new THREE.MeshStandardMaterial({ color: 0x6f8794, roughness: 0.06, metalness: 0.55, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5 });
  addMesh(gl.geo(), gm, false, false).renderOrder = 1;
  addMesh(sg.geo(), std({ map: atlas, vertexColors: true, roughness: 0.6, emissive: 0x222222, emissiveMap: atlas }), false, true);
  addMesh(lt.geo(), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.42, 1.25), vertexColors: true, side: THREE.DoubleSide }), false, false);
}
// ---------------------------------------------------------------------------------------------
// set dressing: street furniture, signage, cars, military/industrial props, footpaths, road shoulders,
// puddles and ground markings. Small props are merged per 128 m chunk and hidden past a distance
// (updateChunks), so they cost nothing from the drop plane; the rest is a handful of merged meshes.
class ChunkSet {
  constructor(mat, maxD, cast = true, cs = 128) { this.mat = mat; this.maxD = maxD; this.cast = cast; this.cs = cs; this.map = new Map(); this.meshes = []; }
  at(x, z) { const k = Math.floor(x / this.cs) + "," + Math.floor(z / this.cs); let a = this.map.get(k); if (!a) this.map.set(k, (a = new Acc())); return a; }
  build(W, ao = true) { for (const a of this.map.values()) { if (a.empty) continue; if (ao) bakeGroundAO(W, a, 0.6, 0.8); this.meshes.push(addMesh(a.geo(), this.mat, this.cast, true)); } (R.chunkSets || (R.chunkSets = [])).push(this); }
}
// transform the vertices appended to acc since `start`: tilt about X, then rotate about Y, then translate
function xform(acc, start, x, y, z, rot = 0, tilt = 0) {
  const p = acc.p, n = acc.n, c = Math.cos(rot), s = Math.sin(rot), ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let i = start; i < p.length; i += 3) for (const A of [p, n]) {
    let X = A[i], Y = A[i + 1], Z = A[i + 2]; const y2 = Y * ct - Z * st, z2 = Y * st + Z * ct; Y = y2; Z = z2;
    const x3 = X * c + Z * s, z3 = -X * s + Z * c; A[i] = x3; A[i + 1] = Y; A[i + 2] = z3;
    if (A === p) { A[i] += x; A[i + 1] += y; A[i + 2] += z; }
  }
}
function cyl(acc, r0, r1, y0, y1, seg, col, cap = true) {
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1), nm = [(c0 + c1) / 2, 0, (s0 + s1) / 2];
    acc.quad([c1 * r0, y0, s1 * r0], [c0 * r0, y0, s0 * r0], [c0 * r1, y1, s0 * r1], [c1 * r1, y1, s1 * r1], nm, col, [i / seg, 0], [(i + 1) / seg, 0], [(i + 1) / seg, 1], [i / seg, 1]);
    if (cap) acc.tri([0, y1, 0], [c1 * r1, y1, s1 * r1], [c0 * r1, y1, s0 * r1], [0, 1, 0], col, [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]);
  }
}
// extruded profile along local z (len), profile = [[halfWidth, y], ...] bottom to top
function prism(acc, prof, len, col) {
  const z0 = -len / 2, z1 = len / 2;
  for (let i = 0; i < prof.length - 1; i++) {
    const [w0, y0] = prof[i], [w1, y1] = prof[i + 1], dy = y1 - y0, dw = w1 - w0, l = Math.hypot(dy, dw) || 1;
    acc.quad([w0, y0, z1], [w0, y0, z0], [w1, y1, z0], [w1, y1, z1], [dy / l, -dw / l, 0], col, [0, y0], [len, y0], [len, y1], [0, y1]);
    acc.quad([-w0, y0, z0], [-w0, y0, z1], [-w1, y1, z1], [-w1, y1, z0], [-dy / l, -dw / l, 0], col, [0, y0], [len, y0], [len, y1], [0, y1]);
  }
  const top = prof[prof.length - 1]; acc.quad([-top[0], top[1], z1], [top[0], top[1], z1], [top[0], top[1], z0], [-top[0], top[1], z0], [0, 1, 0], col, [0, 0], [1, 0], [1, 1], [0, 1]);
  for (const [zz, nz] of [[z1, 1], [z0, -1]]) for (let i = 0; i < prof.length - 1; i++) { const [w0, y0] = prof[i], [w1, y1] = prof[i + 1]; const q = [[-w0, y0, zz], [w0, y0, zz], [w1, y1, zz], [-w1, y1, zz]]; if (nz < 0) q.reverse(); acc.quad(q[0], q[1], q[2], q[3], [0, 0, nz], col, [0, 0], [1, 0], [1, 1], [0, 1]); }
}

const SHOP_NAMES = ["PICKLE & PINT", "BRINE BAKERY", "RELISH RECORDS", "DILL'S DINER", "SOUR SUDS LAUNDRY", "GHERKIN GARAGE", "PEPINO PHARMACY", "VINEGAR VIDEO", "CUKE CAFE", "JARHEAD SURPLUS", "CARAWAY HARDWARE", "ZONE 9 MART", "SALT & SODA", "CRUNCH TIME GYM", "THE BRINERY", "FEED & SEED", "SPEAR & SPICE", "CAPER TACKLE", "DILLWORKS", "MUSTARD SEED BOOKS", "CANNERY CAFE", "LOS PEPINOS POST", "DELI VERDE", "SUNNY BRINE MOTEL", "SNIP & SPRIG", "FERMENT & FRIENDS", "GREEN JAR GROCER", "RALLY SPORTS", "COOL CUKE A/C", "HOT BRINE TACOS", "THE CRISPER", "BUMPER CROP TOYS"];
const SIGN_STY = [["#1f3a2a", "#f2e6c4"], ["#7a2222", "#ffe7b0"], ["#e8dcc0", "#2a2a24"], ["#23324a", "#ffd166"], ["#ff7a45", "#1a1a12"], ["#2d2d2a", "#9fe0a0"], ["#f2efe6", "#a0281e"], ["#5a3a6a", "#f4e8ff"]];
// sign atlas: 4 x 16 cells of 256 x 64. 0-31 shop fronts, 32-59 road signs, 60-63 runway designators
function signAtlas(roadSigns) {
  const t = canvasTex(1024, 1024, (x) => {
    x.clearRect(0, 0, 1024, 1024); x.textAlign = "center"; x.textBaseline = "middle";
    const cell = (i) => [(i % 4) * 256, Math.floor(i / 4) * 64];
    const fit = (txt, max, px, font) => { let s = px; x.font = `bold ${s}px ${font}`; while (x.measureText(txt).width > max && s > 10) { s -= 2; x.font = `bold ${s}px ${font}`; } };
    SHOP_NAMES.forEach((nm, i) => { const [X, Y] = cell(i), [bg, fg] = SIGN_STY[i % SIGN_STY.length]; x.fillStyle = bg; x.fillRect(X, Y, 256, 64); x.strokeStyle = fg; x.globalAlpha = 0.5; x.lineWidth = 3; x.strokeRect(X + 5, Y + 5, 246, 54); x.globalAlpha = 1; x.fillStyle = fg; fit(nm, 226, 34, "Anton, Impact, 'Arial Narrow', sans-serif"); x.fillText(nm, X + 128, Y + 34); });
    roadSigns.slice(0, 28).forEach((s, i) => { const [X, Y] = cell(32 + i); x.fillStyle = "#1e5a36"; x.fillRect(X, Y, 256, 64); x.strokeStyle = "#e8eee8"; x.lineWidth = 3; x.strokeRect(X + 4, Y + 4, 248, 56); x.fillStyle = "#f4f6f0"; fit(s.name.toUpperCase(), 170, 28, "'Barlow Condensed', 'Arial Narrow', sans-serif"); x.textAlign = "left"; x.fillText(s.name.toUpperCase(), X + 14, Y + 34); x.textAlign = "right"; x.font = "bold 26px 'Barlow Condensed', 'Arial Narrow', sans-serif"; x.fillText(s.km, X + 242, Y + 34); x.textAlign = "center"; });
    ["36", "18"].forEach((n, i) => { const [X, Y] = cell(60 + i); x.fillStyle = "rgba(235,235,228,0.92)"; x.font = "bold 70px 'Arial Narrow', sans-serif"; x.save(); x.translate(X + 128, Y + 32); x.scale(1, 0.85); x.fillText(n, 0, 4); x.restore(); });
  }, true, false);
  t.anisotropy = 8; return t;
}
const cellUV = (i) => { const c = i % 4, rw = Math.floor(i / 4); return [c / 4 + 0.002, 1 - (rw + 1) / 16 + 0.002, (c + 1) / 4 - 0.002, 1 - rw / 16 - 0.002]; };
// vertical quad facing (nx,nz), centred at (x,z), spanning [y0,y1], width w, mapped to atlas cell
function signQuad(acc, x, z, nx, nz, w, y0, y1, cell, col = lin(0xffffff)) {
  const tx = nz, tz = -nx, hw = w / 2, [u0, v0, u1, v1] = Array.isArray(cell) ? cell : cellUV(cell);
  acc.quad([x - tx * hw, y0, z - tz * hw], [x + tx * hw, y0, z + tz * hw], [x + tx * hw, y1, z + tz * hw], [x - tx * hw, y1, z - tz * hw], [nx, 0, nz], col, [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
}
// material whose instance colour only applies where the `tint` vertex attribute is 1 (car paint vs glass/tyres)
function tintMat(o) { const m = std(o); m.onBeforeCompile = (sh) => { sh.vertexShader = "attribute float tint;\n" + sh.vertexShader.replace("#include <color_vertex>", "vColor = color;\n#ifdef USE_INSTANCING_COLOR\n vColor = mix(color, color * instanceColor, tint);\n#endif"); }; m.customProgramCacheKey = () => "tint"; return m; }
function accToTintGeo(acc, tintFn) { const g = acc.geo(), n = acc.p.length / 3, t = new Float32Array(n); for (let i = 0; i < n; i++) t[i] = tintFn(acc.c[i * 3], acc.c[i * 3 + 1], acc.c[i * 3 + 2]); g.setAttribute("tint", new THREE.BufferAttribute(t, 1)); return g; }
function carGeo() {
  const a = new Acc(), paint = lin(0xffffff), glass = new THREE.Color(0.02, 0.025, 0.03), dark = new THREE.Color(0.03, 0.03, 0.03), chrome = new THREE.Color(0.35, 0.35, 0.34), head = new THREE.Color(0.9, 0.88, 0.8), tail = new THREE.Color(0.5, 0.03, 0.02);
  a.box(-0.93, 0.93, 0.34, 0.92, -2.2, 2.2, paint, 1);                       // lower body
  a.box(-0.9, 0.9, 0.92, 0.98, -2.15, -1.05, paint, 1); a.box(-0.9, 0.9, 0.92, 0.98, 0.9, 2.1, paint, 1); // hood / boot lids
  // greenhouse: tapered cabin, glass sides, painted roof
  const b0 = [-0.88, 0.97, -1.15], b1 = [0.88, 0.97, -1.15], b2 = [0.88, 0.97, 0.95], b3 = [-0.88, 0.97, 0.95], t0 = [-0.74, 1.48, -0.82], t1 = [0.74, 1.48, -0.82], t2 = [0.74, 1.48, 0.5], t3 = [-0.74, 1.48, 0.5];
  a.quad(b1, b0, t0, t1, [0, 0.6, -0.8], glass, [0, 0], [1, 0], [1, 1], [0, 1]); a.quad(b3, b2, t2, t3, [0, 0.55, 0.83], glass, [0, 0], [1, 0], [1, 1], [0, 1]);
  a.quad(b0, b3, t3, t0, [-0.96, 0.27, 0], glass, [0, 0], [1, 0], [1, 1], [0, 1]); a.quad(b2, b1, t1, t2, [0.96, 0.27, 0], glass, [0, 0], [1, 0], [1, 1], [0, 1]);
  a.quad(t3, t2, t1, t0, [0, 1, 0], paint, [0, 0], [1, 0], [1, 1], [0, 1]);
  a.box(-0.95, 0.95, 0.28, 0.55, -2.32, -2.18, dark, 1); a.box(-0.95, 0.95, 0.28, 0.55, 2.18, 2.32, dark, 1); // bumpers
  a.box(-0.94, 0.94, 0.52, 0.58, -0.9, 0.9, dark, 1);                         // side trim
  a.box(-0.8, -0.45, 0.68, 0.84, -2.23, -2.19, head, 1); a.box(0.45, 0.8, 0.68, 0.84, -2.23, -2.19, head, 1);
  a.box(-0.85, -0.5, 0.7, 0.84, 2.19, 2.23, tail, 1); a.box(0.5, 0.85, 0.7, 0.84, 2.19, 2.23, tail, 1);
  a.box(-0.3, 0.3, 0.6, 0.7, -2.22, -2.2, chrome, 1);
  for (const [sx, sz] of [[-1, -1.35], [1, -1.35], [-1, 1.35], [1, 1.35]]) a.box(sx > 0 ? 0.9 : -0.94, sx > 0 ? 0.94 : -0.9, 0.36, 0.86, sz - 0.48, sz + 0.48, dark, 1); // wheel arches
  return accToTintGeo(a, (r, g, b) => (r > 0.99 && g > 0.99 && b > 0.99 ? 1 : 0));
}
function wheelsGeo() {
  const a = new Acc(), tyre = new THREE.Color(0.03, 0.03, 0.03), rim = new THREE.Color(0.4, 0.4, 0.38);
  for (const [sx, sz] of [[-0.82, -1.35], [0.82, -1.35], [-0.82, 1.35], [0.82, 1.35]]) {
    let st = a.p.length; cyl(a, 0.34, 0.34, -0.11, 0.11, 10, tyre); // axis y -> rotate onto x
    for (let i = st; i < a.p.length; i += 3) { const y = a.p[i + 1], x = a.p[i]; a.p[i] = y; a.p[i + 1] = -x; const ny = a.n[i + 1], nx = a.n[i]; a.n[i] = ny; a.n[i + 1] = -nx; }
    for (let i = st; i < a.p.length; i += 3) { a.p[i] += sx; a.p[i + 1] += 0.34; a.p[i + 2] += sz; }
    st = a.p.length; a.box(-0.115, 0.115, -0.2, 0.2, -0.2, 0.2, rim, 1); for (let i = st; i < a.p.length; i += 3) { a.p[i] += sx; a.p[i + 1] += 0.34; a.p[i + 2] += sz; }
  }
  return a.geo();
}

function buildDress(W) {
  const D = W.dress; if (!D) return;
  const r = mulberry32(4711);
  const plain = new ChunkSet(std({ vertexColors: true, roughness: 0.82 }), 230), metal = new ChunkSet(std({ vertexColors: true, roughness: 0.42, metalness: 0.45 }), 230), rough = new ChunkSet(std({ vertexColors: true, map: TX.concrete, roughness: 0.95 }), 260);
  const C = (h) => lin(h);
  // porch steps
  for (const st of D.steps) { const col = st.wood ? C(0x8a7458) : C(0xb4ada0); for (const [x0, x1, y0, y1, z0, z1] of st.list) rough.at(x0, z0).box(x0, x1, y0, y1, z0, z1, col, 2); }
  // AC units: casing, grille facing away from the wall, condensate pipe
  for (const u of D.ac) { const a = metal.at(u.x0, u.z0); a.box(u.x0, u.x1, u.y0, u.y1, u.z0, u.z1, C(0xc8c8c0), 1); const g = 0.02, k = u.side; const gx0 = k === "w" ? u.x0 - g : k === "e" ? u.x1 : u.x0 + 0.08, gx1 = k === "w" ? u.x0 : k === "e" ? u.x1 + g : u.x1 - 0.08, gz0 = k === "n" ? u.z0 - g : k === "s" ? u.z1 : u.z0 + 0.08, gz1 = k === "n" ? u.z0 : k === "s" ? u.z1 + g : u.z1 - 0.08; a.box(gx0, gx1, u.y0 + 0.08, u.y1 - 0.08, gz0, gz1, C(0x3a3c3c), 1); const cx = (u.x0 + u.x1) / 2, cz = (u.z0 + u.z1) / 2; a.box(cx - 0.02, cx + 0.02, u.y0 - 1.2, u.y0, cz - 0.02, cz + 0.02, C(0x6a6a66), 1); }
  // litter bins (solid), hydrants, bollards, cones
  for (const b of D.bins) { const a = metal.at(b.x, b.z), st = a.p.length; cyl(a, 0.27, 0.3, 0, 0.88, 8, C(0x2f4a36)); cyl(a, 0.31, 0.29, 0.88, 0.98, 8, C(0x1e2a22)); xform(a, st, b.x, b.y, b.z); }
  for (const h of D.hydrants) { const a = metal.at(h.x, h.z), st = a.p.length; cyl(a, 0.16, 0.16, 0, 0.08, 6, C(0x8a1a12)); cyl(a, 0.12, 0.11, 0.08, 0.62, 6, C(0xb8261a)); cyl(a, 0.13, 0.05, 0.62, 0.74, 6, C(0xb8261a)); a.box(-0.2, 0.2, 0.42, 0.5, -0.05, 0.05, C(0xd8d4c8), 1); xform(a, st, h.x, h.y, h.z, r() * 3); }
  for (const b of D.bollards) { const a = metal.at(b.x, b.z), st = a.p.length; cyl(a, 0.17, 0.15, 0, 0.5, 8, C(0x262626)); cyl(a, 0.15, 0.2, 0.5, 0.6, 8, C(0xc8a227)); xform(a, st, b.x, b.y, b.z); }
  for (const c of D.cones) { const a = plain.at(c.x, c.z), st = a.p.length; a.box(-0.22, 0.22, 0, 0.04, -0.22, 0.22, C(0x1a1a1a), 1); cyl(a, 0.16, 0.1, 0.04, 0.3, 6, C(0xff6a20), false); cyl(a, 0.1, 0.07, 0.3, 0.42, 6, C(0xeeeeea), false); cyl(a, 0.07, 0.02, 0.42, 0.62, 6, C(0xff6a20)); xform(a, st, c.x, c.y, c.z, c.rot); }
  // mailboxes (post + box + flag)
  for (const m of D.mail) { const a = plain.at(m.x, m.z), st = a.p.length; a.box(-0.05, 0.05, -0.1, 1.05, -0.05, 0.05, C(0x6a5a44), 1); a.box(-0.17, 0.17, 1.05, 1.32, -0.26, 0.26, C(m.col), 1); a.box(0.17, 0.19, 1.15, 1.45, 0.05, 0.1, C(0xc8281e), 1); xform(a, st, m.x, m.y, m.z, m.rot); }
  // jersey barriers
  const jersey = [[0.3, 0], [0.3, 0.08], [0.15, 0.3], [0.1, 0.82]];
  for (const b of D.barriers) { const a = rough.at(b.x, b.z), st = a.p.length; prism(a, jersey, 2.95, C(b.col)); xform(a, st, b.x, b.y, b.z, b.rot + Math.PI / 2); }
  // palletised cargo stacks: pallet base, crates/sacks, optional shrink-wrap
  for (const k of D.stacks || []) {
    const a = plain.at(k.x, k.z), x0 = k.x - k.hx, x1 = k.x + k.hx, z0 = k.z - k.hz, z1 = k.z + k.hz, pc = C(0xa88a62);
    a.box(x0, x1, k.y, k.y + 0.14, z0, z1, pc, 1);
    const layers = k.h > 2 ? 2 : 1, lh = (k.h - 0.14) / layers;
    for (let l = 0; l < layers; l++) { const y0 = k.y + 0.14 + l * lh; if (k.wrap) a.box(x0 + 0.02, x1 - 0.02, y0, y0 + lh, z0 + 0.02, z1 - 0.02, C(0xb8c0c4), 1); else { const n = Math.round((x1 - x0) / 0.65); for (let i = 0; i < n; i++) { const cx0 = x0 + i * (x1 - x0) / n, cx1 = cx0 + (x1 - x0) / n; a.box(cx0 + 0.03, cx1 - 0.03, y0, y0 + lh - 0.02, z0 + 0.03, z1 - 0.03, C(k.col).multiplyScalar(0.85 + ((i + l) % 3) * 0.1), 1); a.box(cx0 + 0.02, cx1 - 0.02, y0 + lh * 0.45, y0 + lh * 0.55, z0 + 0.02, z1 - 0.02, C(0x2a2a24), 1); } } }
  }
  // beach parasols + towels
  for (const pz of D.parasols || []) { const a = plain.at(pz.x, pz.z), st = a.p.length; cyl(a, 0.03, 0.03, -0.3, 2.3, 5, C(0xe8e4dc)); for (let i = 0; i < 8; i++) { const a0 = i / 8 * Math.PI * 2, a1 = (i + 1) / 8 * Math.PI * 2, R1 = 1.3; const cc2 = i % 2 ? C(pz.col) : C(0xf4f0e6); a.tri([0, 2.45, 0], [Math.cos(a1) * R1, 2.05, Math.sin(a1) * R1], [Math.cos(a0) * R1, 2.05, Math.sin(a0) * R1], [0, 1, 0], cc2, [0, 0], [1, 0], [0, 1]); a.tri([0, 2.44, 0], [Math.cos(a0) * R1, 2.04, Math.sin(a0) * R1], [Math.cos(a1) * R1, 2.04, Math.sin(a1) * R1], [0, -1, 0], cc2.clone().multiplyScalar(0.7), [0, 0], [1, 0], [0, 1]); } xform(a, st, 0, 0, 0, 0, pz.tilt); xform(a, st, pz.x, pz.y, pz.z, pz.rot); const s2 = a.p.length; a.box(-0.4, 0.4, 0.01, 0.03, 0.2, 1.9, C(pz.col).lerp(lin(0xffffff), 0.4), 1); xform(a, s2, pz.x, pz.y, pz.z, pz.rot + 0.4); }
  // floodlight masts
  for (const m of D.masts) { const a = metal.at(m.x, m.z), st = a.p.length; cyl(a, 0.2, 0.1, 0, m.h, 6, C(0x8a8c88)); a.box(-1.1, 1.1, m.h - 0.1, m.h + 0.05, -0.08, 0.08, C(0x4a4c4a), 1); for (const lx of [-0.8, -0.27, 0.27, 0.8]) { a.box(lx - 0.22, lx + 0.22, m.h - 0.6, m.h - 0.1, -0.2, 0.12, C(0x3a3c3c), 1); a.box(lx - 0.18, lx + 0.18, m.h - 0.56, m.h - 0.14, -0.23, -0.2, C(0xf4f0dc), 1); } xform(a, st, m.x, m.y, m.z, m.rot); }
  // windsock
  if (W.special.windsock) { const ws = W.special.windsock, a = plain.at(ws.x, ws.z), st = a.p.length; cyl(a, 0.08, 0.06, 0, 6.5, 6, C(0xd8d4c8)); for (let i = 0; i < 5; i++) { const s0 = a.p.length; cyl(a, 0.42 - i * 0.06, 0.36 - i * 0.06, i * 0.5, (i + 1) * 0.5, 8, C(i % 2 ? 0xeeeeea : 0xff6a20), false); xform(a, s0, 0, 0, 0, 0, Math.PI / 2 - 0.25); for (let k = s0; k < a.p.length; k += 3) a.p[k + 1] += 6.3; } xform(a, st, ws.x, ws.y, ws.z, 2.2); }
  // road signs on twin posts (+ face quads in the sign atlas)
  const signs = new Acc(), atlas = signAtlas(D.roadSigns);
  D.roadSigns.slice(0, 28).forEach((s, i) => { const nx = -Math.sin(s.rot), nz = -Math.cos(s.rot), tx = -nz, tz = nx, a = metal.at(s.x, s.z); for (const o of [-1.1, 1.1]) { const st = a.p.length; cyl(a, 0.05, 0.05, -0.3, 3.0, 5, C(0x9a9c98)); xform(a, st, s.x + tx * o, s.y, s.z + tz * o); } const st = a.p.length; a.box(-1.55, 1.55, 2.12, 3.02, -0.03, 0.03, C(0x1e3a26), 1); xform(a, st, s.x, s.y, s.z, Math.atan2(-tz, tx)); signQuad(signs, s.x + nx * 0.04, s.z + nz * 0.04, nx, nz, 3.05, s.y + 2.14, s.y + 3.0, 32 + i); });
  // shop signs + awnings
  const aw = new Acc(), frame = plain;
  for (const s of D.shopSigns) {
    const b = W.buildings[s.b], tx = -s.oz, tz = s.ox, base = 0.13, x = s.x + s.ox * base, z = s.z + s.oz * base, w = s.w, y0 = s.y, y1 = s.y + 0.78;
    const st = frame.at(x, z).p.length, fa = frame.at(x, z); fa.box(-w / 2 - 0.08, w / 2 + 0.08, y0 - 0.08, y1 + 0.08, 0, 0.12, C(0x2a2a26), 1); xform(fa, st, x, 0, z, Math.atan2(s.ox, s.oz));
    signQuad(signs, x + s.ox * 0.125, z + s.oz * 0.125, s.ox, s.oz, w, y0, y1, s.name % SHOP_NAMES.length);
    if (s.awning) { const yb = b.y + 2.6, ye = b.y + 2.2, dep = 1.35, hw = s.aw / 2, v0 = s.ac / 4, v1 = (s.ac + 1) / 4, P = (u, o, yy) => [x + tx * u + s.ox * o, yy, z + tz * u + s.oz * o];
      aw.quad(P(-hw, 0, yb), P(hw, 0, yb), P(hw, dep, ye), P(-hw, dep, ye), [s.ox * 0.3, 0.95, s.oz * 0.3], lin(0xffffff), [0, v0], [s.aw / 1.2, v0], [s.aw / 1.2, v1], [0, v1]);
      aw.quad(P(-hw, dep, ye), P(hw, dep, ye), P(hw, dep, ye - 0.28), P(-hw, dep, ye - 0.28), [s.ox, 0, s.oz], lin(0xdddddd), [0, v0], [s.aw / 1.2, v0], [s.aw / 1.2, v1], [0, v1]);
      for (const u of [-hw, hw]) { const a = metal.at(x, z), st2 = a.p.length; a.box(-0.02, 0.02, -0.02, 0.02, 0, dep, C(0x2a2a2a), 1); xform(a, st2, 0, 0, 0, 0, Math.atan2(yb - ye, dep)); xform(a, st2, x + tx * u, yb, z + tz * u, Math.atan2(s.ox, s.oz)); } }
  }
  // facades of solid (non-enterable) town blocks: shopfront + sign on the ground floor, framed windows above, some balconies
  const fac = new Acc(), fr = mulberry32(99173), WIN = [[0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1], [0, 0, 0.5, 0.5]];
  for (const b of W.buildings) {
    if (!b.solid || b.lobby != null || b.style !== "stucco") continue;
    const nf = Math.max(0, Math.floor((b.h - 3.8) / 3.2)), sill = lin(b.col || 0xd8c6a5).multiplyScalar(0.8), balc = fr() < 0.4;
    for (const [nx, nz, L] of [[0, -1, b.x1 - b.x0], [0, 1, b.x1 - b.x0], [-1, 0, b.z1 - b.z0], [1, 0, b.z1 - b.z0]]) {
      const cx = nx ? (nx < 0 ? b.x0 : b.x1) : (b.x0 + b.x1) / 2, cz = nz ? (nz < 0 ? b.z0 : b.z1) : (b.z0 + b.z1) / 2, tx = nz, tz = -nx, gy = Math.max(b.y + 0.3, terrainH(W, cx + nx * 1.5, cz + nz * 1.5));
      const at = (u, o) => [cx + tx * u + nx * o, cz + tz * u + nz * o];
      const ob = (u0, u1, o0, o1, y0, y1, col) => { const [ax, az] = at(u0, o0), [bx2, bz2] = at(u1, o1); plain.at(ax, az).box(Math.min(ax, bx2), Math.max(ax, bx2), y0, y1, Math.min(az, bz2), Math.max(az, bz2), col, 1); };
      if (gy > b.y + b.h - 4) continue;
      const sw = Math.min(L * 0.7, 9), [fx, fz] = at(0, 0.04);
      signQuad(fac, fx, fz, nx, nz, sw, gy + 0.05, gy + 2.9, [0.5, 0, 1, 0.5]); ob(-sw / 2 - 0.12, sw / 2 + 0.12, 0, 0.1, gy + 2.9, gy + 3.05, lin(0x2a2a28));
      const gw = Math.min(L * 0.6, 7), [gx, gz] = at(0, 0.17); ob(-gw / 2 - 0.08, gw / 2 + 0.08, 0, 0.14, gy + 3.1, gy + 3.95, lin(0x2a2a26)); signQuad(signs, gx, gz, nx, nz, gw, gy + 3.18, gy + 3.87, Math.floor(fr() * SHOP_NAMES.length));
      const nW = Math.max(1, Math.floor(L / 3.2));
      for (let f = 0; f < nf; f++) { const yb = gy + 4.5 + f * 3.2; if (yb + 1.7 > b.y + b.h) break;
        for (let q = 0; q < nW; q++) { const u = (q + 0.5) * L / nW - L / 2, [wx, wz] = at(u, 0.04); signQuad(fac, wx, wz, nx, nz, 1.3, yb, yb + 1.6, WIN[Math.floor(fr() * 3)]); ob(u - 0.78, u + 0.78, 0, 0.14, yb - 0.1, yb, sill); ob(u - 0.78, u + 0.78, 0, 0.08, yb + 1.6, yb + 1.7, sill);
          if (balc && f > 0 && nz && q % 2 === 0) { const c = lin(0x3a3c3c); ob(u - 1.2, u + 1.2, 0, 1.0, yb - 0.25, yb - 0.1, lin(0x9a968c)); ob(u - 1.2, u + 1.2, 0.95, 1.0, yb - 0.1, yb + 0.9, c); ob(u - 1.2, u - 1.15, 0, 1.0, yb + 0.85, yb + 0.9, c); ob(u + 1.15, u + 1.2, 0, 1.0, yb + 0.85, yb + 0.9, c); for (let k = 0; k <= 8; k++) { const uu = u - 1.18 + k * 0.295; ob(uu - 0.015, uu + 0.015, 0.96, 0.99, yb - 0.1, yb + 0.88, c); } } } }
    }
  }
  if (!fac.empty) addMesh(fac.geo(), std({ map: TX.win, roughness: 0.25, metalness: 0.25, envMapIntensity: 1.2 }), false, true);
  // runway edge lights + threshold bars
  if (W.special.runway) { const rw = W.special.runway; for (let z = rw.z0 + 5; z <= rw.z1 - 5; z += 30) for (const sd of [-1, 1]) { const x = rw.x + sd * (rw.w / 2 + 1.2), y = terrainH(W, x, z), a = metal.at(x, z); a.box(x - 0.08, x + 0.08, y, y + 0.35, z - 0.08, z + 0.08, C(0x3a3c3a), 1); a.box(x - 0.13, x + 0.13, y + 0.35, y + 0.5, z - 0.13, z + 0.13, C(z < rw.z0 + 60 || z > rw.z1 - 60 ? 0xe84a2a : 0xf4e8c0), 1); } }
  // runway designators (in the same atlas)
  if (W.special.runway) { const rw = W.special.runway; for (const [zz, cell, sg] of [[rw.z0 + 62, 61, -1], [rw.z1 - 62, 60, 1]]) { const y = terrainH(W, rw.x, zz) + 0.09, [u0, v0, u1, v1] = cellUV(cell), h = 9 * sg; signs.quad([rw.x - h, y, zz + h], [rw.x + h, y, zz + h], [rw.x + h, y, zz - h], [rw.x - h, y, zz - h], [0, 1, 0], lin(0xffffff), [u0, v0], [u1, v0], [u1, v1], [u0, v1]); } }
  if (!signs.empty) addMesh(signs.geo(), std({ map: atlas, roughness: 0.6, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), false, true);
  if (!aw.empty) { TX.awning = TX.awning || canvasTex(64, 256, (x, w, h) => { const cs = [["#a8322a", "#efe6d2"], ["#1f5a3a", "#efe6d2"], ["#244a7a", "#f2f0e8"], ["#d88a2a", "#f4ecd8"]]; cs.forEach(([a, b], i) => { for (let k = 0; k < 8; k++) { x.fillStyle = k % 2 ? b : a; x.fillRect(k * 8, i * 64, 8, 64); } x.fillStyle = "rgba(0,0,0,0.12)"; x.fillRect(0, i * 64 + 56, w, 8); }); }); addMesh(aw.geo(), std({ map: TX.awning, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), true, true); }
  // cars: Los Pepinos parked cars + roadside wrecks, one instanced body (paint via instance colour) + wheels
  const cars = (W.special.cars || []).map((c) => ({ x: c.x, y: 4.0, z: c.z, rot: c.rot, col: c.col, wreck: false })).concat(D.wrecks.map((w) => ({ x: w.x, y: w.y - 0.12, z: w.z, rot: w.rot, col: w.col, wreck: true, rust: w.rust, tilt: w.tilt })));
  if (cars.length) {
    const body = new THREE.InstancedMesh(carGeo(), tintMat({ vertexColors: true, roughness: 0.38, metalness: 0.45, side: THREE.DoubleSide }), cars.length), wh = new THREE.InstancedMesh(wheelsGeo(), std({ vertexColors: true, roughness: 0.8 }), cars.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), cc = new THREE.Color(), rust = new THREE.Color(0x5a3a22), one = new THREE.Vector3(1, 1, 1);
    cars.forEach((c, i) => { e.set(c.tilt || 0, c.rot, (c.tilt || 0) * 0.7); q.setFromEuler(e); m4.compose(new THREE.Vector3(c.x, c.y, c.z), q, one); body.setMatrixAt(i, m4); cc.set(c.col); if (c.wreck) cc.lerp(rust, c.rust); body.setColorAt(i, cc); m4.compose(new THREE.Vector3(c.x, c.y - (c.wreck ? 0.12 : 0), c.z), q, one); wh.setMatrixAt(i, m4); });
    body.castShadow = body.receiveShadow = true; wh.castShadow = true; R.scene.add(body, wh);
  }
  // footpaths, farm ruts and gravel road shoulders share one soft-edged dirt material
  const dirt = new Acc(), dc = lin(0xffffff), gr = lin(0xd8d2c4);
  for (const pth of D.paths) {
    const pts = pth.pts.map(([x, z]) => [x, terrainH(W, x, z), z]);
    if (pth.ruts) { for (const o of [-0.8, 0.8]) { const off = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, x = p[0] - dz / l * o, z = p[2] + dx / l * o; return [x, terrainH(W, x, z), z]; }); ribbon(dirt, off, 0.75, dc, 0.06, 3); } }
    else ribbon(dirt, pts, pth.w, dc, 0.06, 3);
  }
  for (const rd of W.roads) { if (rd.city) continue; const pts = rd.pts.map((p) => [p[0], Math.max(terrainH(W, p[0], p[2]), p[1] - 0.2), p[2]]); ribbon(dirt, pts, rd.w + 3.2, gr, 0.035, 6); }
  TX.dirtEdge = canvasTex(64, 128, (x, w, h) => { const rr = mulberry32(61); x.clearRect(0, 0, w, h); for (let i = 0; i < 1600; i++) { const u = rr(), e = Math.min(u, 1 - u) * 2, a = Math.min(1, e * 2.6) * (0.35 + rr() * 0.6); if (rr() > Math.min(1, e * 3)) continue; const v = 70 + rr() * 60; x.fillStyle = `rgba(${v + 20},${v + 8},${v - 10},${a})`; x.fillRect(u * w - 1, rr() * h, 2 + rr() * 3, 2 + rr() * 3); } const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, "rgba(96,82,60,0)"); g.addColorStop(0.25, "rgba(96,82,60,0.55)"); g.addColorStop(0.5, "rgba(104,90,66,0.7)"); g.addColorStop(0.75, "rgba(96,82,60,0.55)"); g.addColorStop(1, "rgba(96,82,60,0)"); x.globalCompositeOperation = "destination-over"; x.fillStyle = g; x.fillRect(0, 0, w, h); }, true, true);
  if (!dirt.empty) { const m = addMesh(dirt.geo(), std({ map: TX.dirtEdge, vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), false, true); m.renderOrder = 1; }
  // puddles on country roads and farm tracks (glossy, reflect the sky)
  const pud = new Acc();
  const puddle = (x, z, s, rot) => { const y = Math.max(terrainH(W, x, z), 0) + 0.075, ca = Math.cos(rot), sa = Math.sin(rot), sb = s * (0.55 + r() * 0.4); const P = (u, v) => [x + ca * s * u - sa * sb * v, y, z + sa * s * u + ca * sb * v]; pud.quad(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1), [0, 1, 0], lin(0xffffff), [0, 1], [1, 1], [1, 0], [0, 0]); };
  for (const rd of W.roads) { if (rd.city) continue; for (let i = 6; i < rd.pts.length - 6; i += 9) { if (r() > 0.22) continue; const p = rd.pts[i], q2 = rd.pts[i + 1], dx = q2[0] - p[0], dz = q2[2] - p[2], l = Math.hypot(dx, dz) || 1, o = (r() < 0.5 ? -1 : 1) * (1.6 + r() * 1.6); puddle(p[0] - dz / l * o, p[2] + dx / l * o, 0.7 + r() * 1.3, Math.atan2(dz, dx)); } }
  for (const pth of D.paths) for (let i = 2; i < pth.pts.length - 2; i += 5) if (r() < 0.25) puddle(pth.pts[i][0], pth.pts[i][1], 0.5 + r() * 0.9, r() * 3);
  TX.puddle = canvasTex(128, 128, (x, w, h) => { x.fillStyle = "#000"; x.fillRect(0, 0, w, h); const rr = mulberry32(19); for (let k = 0; k < 7; k++) { const cx = 64 + (rr() - 0.5) * 40, cy = 64 + (rr() - 0.5) * 40, rad = 14 + rr() * 22, g = x.createRadialGradient(cx, cy, rad * 0.35, cx, cy, rad); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.fill(); } }, false, false);
  if (!pud.empty) { const m = addMesh(pud.geo(), std({ color: 0x252b2e, alphaMap: TX.puddle, transparent: true, depthWrite: false, roughness: 0.04, metalness: 0.0, envMapIntensity: 1.6, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), false, true); m.renderOrder = 1; }
  // ground markings: zebra crossings, stop lines, runway threshold / touchdown / edge stripes, apron taxi lines, quay edge
  const mk = new Acc(), wht = lin(0xe8e6de), yel = lin(0xe0b030);
  const rect = (x0, x1, z0, z1, col, y) => { const yy = y != null ? y : Math.max(terrainH(W, (x0 + x1) / 2, (z0 + z1) / 2), 0) + 0.085; mk.quad([x0, yy, z1], [x1, yy, z1], [x1, yy, z0], [x0, yy, z0], [0, 1, 0], col, [x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]); };
  if (W.lpStreets) { const { AX, SZ } = W.lpStreets, Y = 4.13; for (const x of AX) for (const z of SZ) { for (let k = -4; k <= 4; k++) { rect(x + k * 1.0 - 0.3, x + k * 1.0 + 0.3, z - 8.2, z - 5.8, wht, Y); rect(x + k * 1.0 - 0.3, x + k * 1.0 + 0.3, z + 5.8, z + 8.2, wht, Y); rect(x - 8.2, x - 5.8, z + k * 1.0 - 0.3, z + k * 1.0 + 0.3, wht, Y); rect(x + 5.8, x + 8.2, z + k * 1.0 - 0.3, z + k * 1.0 + 0.3, wht, Y); } rect(x - 4.8, x, z - 9.0, z - 8.6, wht, Y); rect(x, x + 4.8, z + 8.6, z + 9.0, wht, Y); } }
  if (W.special.runway) { const rw = W.special.runway; for (const [zEnd, dir] of [[rw.z0, 1], [rw.z1, -1]]) { const z0 = zEnd + dir * 8; for (let k = 0; k < 6; k++) for (const sd of [-1, 1]) { const x = rw.x + sd * (3.2 + k * 2.6); rect(x - 0.9, x + 0.9, Math.min(z0, z0 + dir * 30), Math.max(z0, z0 + dir * 30), wht); } for (let k = 0; k < 3; k++) { const zz = zEnd + dir * (150 + k * 70); for (const sd of [-1, 1]) for (const o of [4, 7.5]) { const x = rw.x + sd * o; rect(x - 1.1, x + 1.1, Math.min(zz, zz + dir * 22), Math.max(zz, zz + dir * 22), wht); } } const za = zEnd + dir * 300; for (const sd of [-1, 1]) { const x = rw.x + sd * 6.5; rect(x - 2.2, x + 2.2, Math.min(za, za + dir * 45), Math.max(za, za + dir * 45), wht); } } for (let z = -170; z < 460; z += 40) rect(-498, -483, z - 0.25, z + 0.25, yel); rect(-483, -482.5, -170, 440, yel); rect(-482.5, -470, 120.75, 121.25, yel); }
  for (let z = -355; z <= -142; z += 1) { if (Math.floor(z / 3) % 2) continue; rect(697.2, 698.2, z, z + 1, yel); }
  TX.worn = TX.worn || canvasTex(128, 128, (x, w, h) => { const rr = mulberry32(83); x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${rr() * 0.9})`; x.fillRect(rr() * w, rr() * h, 1 + rr() * 4, 1 + rr() * 3); } }, false, true);
  if (!mk.empty) { const m = addMesh(mk.geo(), std({ vertexColors: true, alphaMap: TX.worn, transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), false, true); m.renderOrder = 1; }
  // field fences: post and rail, open towards the farmyard
  { const P = POIS.find((p) => p.id === "farm"), fa = new Acc(), wc = lin(0x7a6650);
    for (const f of W.fields) { const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2, gap = Math.abs(P.x - cx) > Math.abs(P.z - cz) ? (P.x < cx ? "w" : "e") : (P.z < cz ? "n" : "s"); const m = 1.2, X0 = f.x0 - m, X1 = f.x1 + m, Z0 = f.z0 - m, Z1 = f.z1 + m;
      for (const [k, ax, az, bx, bz] of [["n", X0, Z0, X1, Z0], ["s", X0, Z1, X1, Z1], ["w", X0, Z0, X0, Z1], ["e", X1, Z0, X1, Z1]]) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 3);
        for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(ax, bx, t), z = lerp(az, bz, t); if ((k === gap && Math.abs(t - 0.5) < 0.09) || roadQuery(W, x, z, 6) || W.buildings.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1)) continue; const y = terrainH(W, x, z); if (y < 1) continue; fa.box(x - 0.07, x + 0.07, y - 0.2, y + 1.15, z - 0.07, z + 0.07, wc, 1);
          if (i < n) { const t2 = (i + 1) / n, x2 = lerp(ax, bx, t2), z2 = lerp(az, bz, t2); if ((k === gap && Math.abs(t2 - 0.5) < 0.09) || roadQuery(W, x2, z2, 6)) continue; const y2 = terrainH(W, x2, z2); for (const hh of [0.55, 1.0]) { const dx = (k === "n" || k === "s") ? 0 : 0.03, dz = dx ? 0 : 0.03; fa.quad([x - dx, y + hh - 0.06, z - dz], [x2 - dx, y2 + hh - 0.06, z2 - dz], [x2 - dx, y2 + hh + 0.06, z2 - dz], [x - dx, y + hh + 0.06, z - dz], [dz ? 0 : -1, 0, dz ? -1 : 0], wc, [0, 0], [1, 0], [1, 1], [0, 1]); } } } } }
    if (!fa.empty) addMesh(fa.geo(), std({ vertexColors: true, map: TX.wood, roughness: 0.9, side: THREE.DoubleSide }), true, true); }
  // razor wire coils on the compound walls (line helix)
  if (W.special.compoundWall) { const cw = W.special.compoundWall, L = [], top = cw.y + cw.h + 0.25;
    const run = (ax, az, bx, bz) => { const len = Math.hypot(bx - ax, bz - az), n = Math.floor(len / 0.12), tx = (bx - ax) / len, tz = (bz - az) / len; let prev = null; for (let i = 0; i <= n; i++) { const t = i * 0.12, a = t * 9, x = ax + tx * t - tz * Math.cos(a) * 0.22, z = az + tz * t + tx * Math.cos(a) * 0.22, y = top + Math.sin(a) * 0.22; if (prev) L.push(...prev, x, y, z); prev = [x, y, z]; } };
    const { x, z, R: Rr } = cw; const gates = [[x, z - Rr, 1], [x - Rr + Rr * 0.6, z + Rr, 1], [x - Rr, z, 0], [x + Rr, z - Rr + Rr * 1.3, 0]];
    for (const [ax, az, bx, bz, gi] of [[x - Rr, z - Rr, x + Rr, z - Rr, 0], [x - Rr, z + Rr, x + Rr, z + Rr, 1], [x - Rr, z - Rr, x - Rr, z + Rr, 2], [x + Rr, z - Rr, x + Rr, z + Rr, 3]]) { const g = gates[gi]; if (g[2]) { run(ax, az, g[0] - 4.2, bz); run(g[0] + 4.2, az, bx, bz); } else { run(ax, az, bx, g[1] - 4.2); run(ax, g[1] + 4.2, bx, bz); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(L, 3)); R.scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9a9c98 }))); }
  plain.build(W); metal.build(W); rough.build(W);
}

// ---------------------------------------------------------------------------------------------
// ground cover: grass tufts, crops, wildflowers, leafy plants and pebbles, generated per 16 m world tile
// (deterministic, cached) and packed into one InstancedMesh per layer around the camera. A vertex-shader
// fade shrinks instances to nothing towards the edge of the ring, so the ring never pops; wind sways tips.
// High: 5 layers (~5 draw calls, no shadow casting). Low: thin grass + crops only.
const GU = { time: { value: 0 } };
// `tint` attribute: 1 = take the instance colour (blades, petals), 0 = keep vertex colour (flower stems)
function coverMat(fade, wind, o = {}) {
  const m = std(Object.assign({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.92 }, o));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = GU.time; sh.uniforms.uFade = fade;
    if (!o.flatShading) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n normal = normalize(vNormal);"); // both faces lit like the ground
    sh.vertexShader = "uniform float uTime; uniform vec2 uFade; attribute float tint;\n" + sh.vertexShader
      .replace("#include <color_vertex>", "vColor = color;\n#ifdef USE_INSTANCING_COLOR\n vColor = mix(color, color * instanceColor, tint);\n#endif")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 iO = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float iD = distance(iO, cameraPosition);
        transformed *= 1.0 - smoothstep(uFade.x, uFade.y, iD);
        float wy = transformed.y * transformed.y * ${wind.toFixed(3)};
        transformed.x += sin(uTime * 1.9 + iO.x * 0.31 + iO.z * 0.17) * wy; transformed.z += cos(uTime * 1.5 + iO.z * 0.27) * wy * 0.7;`);
  };
  m.customProgramCacheKey = () => "cover" + wind;
  return m;
}
// geometry builders (non-indexed, with color + tint attributes, up-facing normals so blades light like the ground)
function coverGeo(P, C, T) {
  const g = new THREE.BufferGeometry(), n = P.length / 3, N2 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) N2[i * 3 + 1] = 1;
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N2, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setAttribute("tint", new THREE.Float32BufferAttribute(T || new Array(n).fill(1), 1));
  g.computeBoundingSphere(); return g;
}
function tuftGeo(blades, segs, seed, hMin = 0.2, hMax = 0.42) {
  const r = mulberry32(seed), P = [], C = [];
  for (let k = 0; k < blades; k++) {
    const a = r() * Math.PI, bx = (r() - 0.5) * 0.2, bz = (r() - 0.5) * 0.2, h = hMin + r() * (hMax - hMin), w = 0.022 + r() * 0.02;
    const lean = 0.08 + r() * 0.22, la = r() * 6.28, ca = Math.cos(a), sa = Math.sin(a), lx = Math.cos(la) * lean, lz = Math.sin(la) * lean;
    const pt = (t, side) => { const ww = w * (1 - t) * side, bend = t * t; return [bx + ca * ww + lx * bend, h * t, bz + sa * ww + lz * bend]; };
    const shade = (t) => 0.5 + t * 0.48;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs, A = pt(t0, -1), B = pt(t0, 1), Cc = pt(t1, 1), Dd = pt(t1, -1), c0 = shade(t0), c1 = shade(t1);
      if (s === segs - 1) { const T = pt(1, 0); P.push(...A, ...B, ...T); C.push(c0, c0, c0, c0, c0, c0, c1, c1, c1); }
      else { P.push(...A, ...B, ...Cc, ...A, ...Cc, ...Dd); C.push(c0, c0, c0, c0, c0, c0, c1, c1, c1, c0, c0, c0, c1, c1, c1, c1, c1, c1); }
    }
  }
  return coverGeo(P, C);
}
function flowerGeo() {
  const r = mulberry32(17), P = [], C = [], T = [];
  for (let k = 0; k < 4; k++) {
    const x = (r() - 0.5) * 0.3, z = (r() - 0.5) * 0.3, h = 0.22 + r() * 0.2, w = 0.012;
    P.push(x - w, 0, z, x + w, 0, z, x, h, z); C.push(0.1, 0.16, 0.05, 0.1, 0.16, 0.05, 0.16, 0.24, 0.08); T.push(0, 0, 0);
    const s = 0.045 + r() * 0.03, rot = r() * 3;
    for (let q = 0; q < 2; q++) { const a = rot + q * Math.PI / 2, ca = Math.cos(a) * s, sa = Math.sin(a) * s; P.push(x - ca, h, z - sa, x + sa * 0.3, h + s * 0.5, z - ca * 0.3, x + ca, h, z + sa, x - ca, h, z - sa, x + ca, h, z + sa, x - sa * 0.3, h + s * 0.5, z + ca * 0.3); for (let i = 0; i < 6; i++) { C.push(1, 1, 1); T.push(1); } }
  }
  return coverGeo(P, C, T);
}
function plantGeo() {
  const r = mulberry32(23), P = [], C = [];
  const n = 8;
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 + r() * 0.4, L = 0.28 + r() * 0.26, up = 0.12 + r() * 0.22, w = 0.07 + r() * 0.05, ca = Math.cos(a), sa = Math.sin(a);
    const base = [0, 0.02, 0], mid = [ca * L * 0.5, up, sa * L * 0.5], tip = [ca * L, up * 0.55, sa * L], l = [mid[0] - sa * w, mid[1], mid[2] + ca * w], rr = [mid[0] + sa * w, mid[1], mid[2] - ca * w];
    P.push(...base, ...l, ...mid, ...base, ...mid, ...rr, ...l, ...tip, ...mid, ...mid, ...tip, ...rr);
    const c0 = 0.45, c1 = 0.85, c2 = 1.0; C.push(c0, c0, c0, c1, c1, c1, c2, c2, c2, c0, c0, c0, c2, c2, c2, c1, c1, c1, c1, c1, c1, c2, c2, c2, c2, c2, c2, c2, c2, c2, c2, c2, c2, c1, c1, c1);
  }
  return coverGeo(P, C);
}
function pebbleGeo() {
  const g = new THREE.IcosahedronGeometry(0.16, 0), p = g.attributes.position, P = [], C = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = Math.sin(x * 91 + y * 47 + z * 13) * 0.25 + 1; P.push(x * h, Math.max(-0.02, y * 0.55 * h), z * h * 0.85); C.push(1, 1, 1); }
  const out = coverGeo(P, C); out.deleteAttribute("normal"); out.computeVertexNormals(); return out;
}

const COVER_T = 16;
function makeCover(W) {
  const fade = (a) => ({ value: new THREE.Vector2(a * 0.6, a * 0.97) });
  const L = (name, geo, geoLo, max, rad, radLo, inner, outerFrac, wind, o) => { const f = fade(rad); const im = new THREE.InstancedMesh(geo, coverMat(f, wind, o), max); im.frustumCulled = false; im.receiveShadow = true; im.count = 0; im.setColorAt(0, new THREE.Color()); R.scene.add(im); return { name, geo, geoLo, max, rad, radLo, inner, outerFrac, fade: f, im }; };
  const grassHi = tuftGeo(7, 2, 5), grassLo = tuftGeo(4, 1, 6), cropG = tuftGeo(6, 2, 8, 0.55, 0.95);
  const layers = [
    L("g", grassHi, grassLo, 22000, 56, 32, 26, 0.5, 0.38),
    L("c", cropG, tuftGeo(3, 1, 9, 0.55, 0.95), 9000, 80, 40, 40, 0.55, 0.12),
    L("f", flowerGeo(), null, 3500, 46, 0, 46, 1, 0.45),
    L("p", plantGeo(), null, 3000, 60, 0, 30, 0.6, 0.08),
    L("s", pebbleGeo(), null, 2500, 40, 0, 40, 1, 0, { side: THREE.FrontSide, flatShading: true })
  ];
  // footpath lookup (no grass on the trodden line)
  const PH = new Map();
  for (const p of (W.dress && W.dress.paths) || []) for (let i = 0; i < p.pts.length - 1; i++) { const [ax, az] = p.pts[i], k = Math.floor(ax / 16) + "," + Math.floor(az / 16); if (!PH.has(k)) PH.set(k, []); PH.get(k).push([p, i]); }
  const onPath = (x, z) => { const i0 = Math.floor(x / 16), j0 = Math.floor(z / 16); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const Lp = PH.get(i + "," + j); if (Lp) for (const [p, k] of Lp) { const a = p.pts[k], b = p.pts[k + 1]; if (segDist(x, z, a[0], a[1], b[0], b[1]) < p.w * (p.ruts ? 0.62 : 0.5)) return true; } } return false; };
  R.cover = { W, layers, cache: new Map(), key: "", nz: makeNoise(911), fz: makeNoise(0x1a5d9e), onPath, crops: W.fields.filter((f) => f.kind < 2) };
}
// one tile of candidates per layer: { m: Float32Array(n*16), c: Float32Array(n*3), n }. Pre-shuffled, so "first k" = thinned set
function coverTile(ti, tj) {
  const C = R.cover, W = C.W, nz = C.nz, r = mulberry32((ti * 73856093) ^ (tj * 19349663) ^ 0x5bd1e995);
  const out = {}; const bufs = { g: [], c: [], f: [], p: [], s: [] };
  const x0 = ti * COVER_T, z0 = tj * COVER_T, tc = R.tcol;
  const ok = (x, z, y) => y > 0.75 && groundAt(W, x, z, y + 6) <= y + 0.05 && !C.onPath(x, z);
  const push = (k, x, y, z, rot, sx, sy, cr, cg, cb) => bufs[k].push(x, y, z, rot, sx, sy, cr, cg, cb);
  const tcol = (x, z) => { const i = clamp(Math.round((x + HALF) / CELL), 0, N - 1), j = clamp(Math.round((z + HALF) / CELL), 0, N - 1), k = (j * N + i) * 3; return [tc[k], tc[k + 1], tc[k + 2]]; };
  // grass, dune grass, reeds
  for (let q = 0; q < 560; q++) {
    const x = x0 + r() * COVER_T, z = z0 + r() * COVER_T, s = surfaceAt(W, x, z), pr = r();
    let acc = 0, kind = 0;
    const patch = nz.fbm(x * 0.06, z * 0.06, 2);
    if (s === SURF.GRASS) acc = 0.35 + patch * 0.75; else if (s === SURF.FARM) acc = 0.18; else if (s === SURF.DIRT) acc = 0.2; else if (s === SURF.ROCK) acc = 0.1; else if (s === SURF.SAND) { kind = 1; acc = 0.06 + smooth(0.55, 0.75, patch) * 0.35; } else if (s === SURF.ROAD) { const q = x > -565 && x < -475 && z > -225 && z < 465 ? null : roadQuery(W, x, z, 9); acc = q && q.d > 4.3 ? 0.45 : 0.01; }
    if (pr > acc) continue;
    const y = terrainH(W, x, z); if (!ok(x, z, y)) continue;
    if (kind === 1 && y < 1.0) continue;
    const reed = kind === 1 && y < 1.9 && patch > 0.6, rot = r() * 6.283, sc = 0.65 + r() * 0.55;
    const [tr, tg, tb] = tcol(x, z), v = 0.8 + r() * 0.45, dry = smooth(0.5, 0.85, nz.vn(x * 0.11, z * 0.11)) * 0.5;
    if (kind === 1) push("g", x, y - 0.02, z, rot, sc * (reed ? 1.1 : 0.9), sc * (reed ? 2.8 : 1.5), 0.36 * v, 0.33 * v, 0.17 * v);
    else push("g", x, y - 0.03, z, rot, sc, sc * (0.75 + r() * 0.5), (tr * 0.82 + dry * 0.1) * v, (tg * 0.92 + dry * 0.05) * v, tb * 0.62 * v);
  }
  // crops in rows (wheat / green crop fields)
  for (const f of C.crops) {
    if (f.x1 < x0 || f.x0 > x0 + COVER_T || f.z1 < z0 || f.z0 > z0 + COVER_T) continue;
    for (let x = Math.ceil(Math.max(x0, f.x0 + 0.8) / 1.5) * 1.5; x < Math.min(x0 + COVER_T, f.x1 - 0.8); x += 1.5) for (let z = Math.max(z0, f.z0 + 0.8) + r() * 0.3; z < Math.min(z0 + COVER_T, f.z1 - 0.8); z += 0.62) {
      const y = terrainH(W, x, z); if (groundAt(W, x, z, y + 6) > y + 0.05) continue;
      const v = 0.85 + r() * 0.3, sc = 0.85 + r() * 0.35;
      if (f.kind === 0) push("c", x + (r() - 0.5) * 0.25, y, z, r() * 6.28, sc, sc * (0.9 + r() * 0.3), 0.62 * v, 0.5 * v, 0.2 * v);
      else push("c", x + (r() - 0.5) * 0.2, y, z, r() * 6.28, sc * 1.2, sc * 0.6, 0.16 * v, 0.26 * v, 0.07 * v);
    }
  }
  // wildflowers: meadow patches of one colour + a few strays
  const FL = [[0.9, 0.72, 0.1], [0.85, 0.85, 0.9], [0.5, 0.3, 0.75], [0.85, 0.25, 0.15], [0.35, 0.45, 0.9], [0.95, 0.5, 0.65]];
  for (let q = 0; q < 70; q++) {
    const x = x0 + r() * COVER_T, z = z0 + r() * COVER_T; if (surfaceAt(W, x, z) !== SURF.GRASS) continue;
    const m = nz.fbm(x * 0.045 + 50, z * 0.045 - 20, 2); if (m < 0.6 && r() > 0.05) continue;
    const y = terrainH(W, x, z); if (!ok(x, z, y)) continue;
    const c = FL[Math.floor(nz.vn(x * 0.02 + 9, z * 0.02) * 60) % FL.length], v = 0.5 + r() * 0.3, sc = 0.8 + r() * 0.6;
    push("f", x, y - 0.02, z, r() * 6.28, sc, sc, c[0] * v, c[1] * v, c[2] * v);
  }
  // leafy plants / ferns, more under the woods
  for (let q = 0; q < 26; q++) {
    const x = x0 + r() * COVER_T, z = z0 + r() * COVER_T, s = surfaceAt(W, x, z); if (s !== SURF.GRASS && s !== SURF.DIRT) continue;
    const wood = C.fz.fbm(x * 0.006 + 40, z * 0.006 - 11, 3); if (r() > 0.18 + smooth(0.45, 0.6, wood) * 0.7) continue;
    const y = terrainH(W, x, z); if (!ok(x, z, y)) continue;
    const v = 0.6 + r() * 0.45, sc = 0.5 + r() * 0.6, fern = r() < 0.5;
    push("p", x, y - 0.02, z, r() * 6.28, sc, sc * (fern ? 1.7 : 0.9), (fern ? 0.07 : 0.1) * v, (fern ? 0.13 : 0.13) * v, (fern ? 0.035 : 0.04) * v);
  }
  // pebbles on rock, dirt, sand and track edges
  for (let q = 0; q < 24; q++) {
    const x = x0 + r() * COVER_T, z = z0 + r() * COVER_T, s = surfaceAt(W, x, z);
    const acc = s === SURF.ROCK ? 0.9 : s === SURF.DIRT ? 0.5 : s === SURF.SAND ? 0.12 : s === SURF.FARM ? 0.15 : s === SURF.GRASS ? 0.05 : 0;
    if (r() > acc) continue; const y = terrainH(W, x, z); if (y < 0.3 || groundAt(W, x, z, y + 6) > y + 0.05) continue;
    const v = 0.16 + r() * 0.14, sc = 0.5 + r() * 1.4;
    push("s", x, y, z, r() * 6.28, sc, sc, v * 1.05, v, v * 0.92);
  }
  for (const k in bufs) {
    const b = bufs[k], n = b.length / 9, m = new Float32Array(n * 16), c = new Float32Array(n * 3);
    // shuffle so any prefix is an even thinning
    const idx = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    for (let o = 0; o < n; o++) {
      const i = idx[o] * 9, cs = Math.cos(b[i + 3]), sn = Math.sin(b[i + 3]), sx = b[i + 4], sy = b[i + 5], e = o * 16;
      m[e] = cs * sx; m[e + 2] = -sn * sx; m[e + 5] = sy; m[e + 8] = sn * sx; m[e + 10] = cs * sx; m[e + 12] = b[i]; m[e + 13] = b[i + 1]; m[e + 14] = b[i + 2]; m[e + 15] = 1;
      c[o * 3] = b[i + 6]; c[o * 3 + 1] = b[i + 7]; c[o * 3 + 2] = b[i + 8];
    }
    out[k] = { m, c, n };
  }
  return out;
}
function updateCover(cam) {
  const C = R.cover; if (!C) return;
  if (cam.position.y > 115) {
    if (C.key !== "high") {
      for (const Ly of C.layers) { Ly.im.count = 0; Ly.im.visible = false; }
      C.key = "high";
    }
    return;
  }
  const hi = R.quality === "high", px = cam.position.x, pz = cam.position.z;
  const high = cam.position.y - Math.max(terrainH(C.W, px, pz), 0) > 140;
  const ci = Math.floor(px / 8), cj = Math.floor(pz / 8), key = ci + "," + cj + (hi ? "h" : "l") + (high ? "x" : "");
  if (key === C.key) return;
  // tiles needed by the widest layer, nearest first; generate a few per frame so walking/driving never hitches
  let maxR = 0; for (const Ly of C.layers) maxR = Math.max(maxR, hi ? Ly.rad : Ly.radLo);
  const nT = Math.ceil(maxR / COVER_T) + 1, ti0 = Math.floor(px / COVER_T), tj0 = Math.floor(pz / COVER_T), list = [];
  for (let dj = -nT; dj <= nT; dj++) for (let di = -nT; di <= nT; di++) { const ti = ti0 + di, tj = tj0 + dj, d = Math.hypot((ti + 0.5) * COVER_T - px, (tj + 0.5) * COVER_T - pz); if (d - COVER_T * 0.71 <= maxR) list.push([d, ti, tj]); }
  list.sort((a, b) => a[0] - b[0]);
  let budget = high ? 0 : 6, complete = true;
  for (const t of list) { const tk = t[1] + "," + t[2]; t[3] = C.cache.get(tk); if (!t[3]) { if (budget-- > 0) { t[3] = coverTile(t[1], t[2]); C.cache.set(tk, t[3]); if (C.cache.size > 900) C.cache.delete(C.cache.keys().next().value); } else complete = false; } }
  C.key = complete ? key : "";
  for (const Ly of C.layers) {
    const rad = hi ? Ly.rad : Ly.radLo, im = Ly.im;
    if (!rad || high) { im.count = 0; im.visible = false; continue; }
    im.visible = true; const g = hi || !Ly.geoLo ? Ly.geo : Ly.geoLo; if (im.geometry !== g) im.geometry = g;
    Ly.fade.value.set(rad * 0.6, rad * 0.97);
    const M = im.instanceMatrix.array, Cc = im.instanceColor.array; let k = 0;
    for (const [d, , , T] of list) {
      if (!T || d - COVER_T * 0.71 > rad) continue;
      const D = T[Ly.name]; let n = Math.floor(D.n * (d < Ly.inner ? 1 : Ly.outerFrac) * (hi ? 1 : 0.4));
      n = Math.min(n, Ly.max - k); if (n <= 0) continue;
      M.set(D.m.subarray(0, n * 16), k * 16); Cc.set(D.c.subarray(0, n * 3), k * 3); k += n;
    }
    im.count = k; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  }
}

// distance-culled chunk sets (small static props) and tree LOD
function updateChunks(cam) {
  const p = cam.position;
  const hi = R.quality === "high"; for (const S of R.chunkSets || []) { const md = hi ? S.maxD : S.maxD * 0.5; for (const m of S.meshes) { const s = m.geometry.boundingSphere; m.visible = s.center.distanceTo(p) - s.radius < md; m.castShadow = hi && S.cast; } }
  const T = R.treeLod; if (!T) return;
  const k = Math.floor(p.x / 20) + "," + Math.floor(p.z / 20) + R.quality; if (k === T.key) return; T.key = k;
  const nd = R.quality === "high" ? 170 : 110;
  for (const sp of T.species) {
    const nd2 = (sp.nearD ? Math.min(nd, sp.nearD) : nd) ** 2;
    const nm = sp.near.instanceMatrix.array, fm = sp.far.instanceMatrix.array, nc = sp.near.instanceColor.array, fc = sp.far.instanceColor.array;
    let a = 0, b = 0;
    for (let i = 0; i < sp.n; i++) {
      const dx = sp.pos[i * 2] - p.x, dz = sp.pos[i * 2 + 1] - p.z;
      if (dx * dx + dz * dz < nd2) { nm.set(sp.m.subarray(i * 16, i * 16 + 16), a * 16); nc.set(sp.c.subarray(i * 3, i * 3 + 3), a * 3); a++; }
      else { fm.set(sp.m.subarray(i * 16, i * 16 + 16), b * 16); fc.set(sp.c.subarray(i * 3, i * 3 + 3), b * 3); b++; }
    }
    sp.near.count = a; sp.far.count = b;
    for (const im of [sp.near, sp.far]) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
  }
}

let wT = 0;
export function updateWorld(dt, cam) {
  updateCover(cam); updateChunks(cam);
  wT += dt; GU.time.value = wT;
  if (R.waterU) { R.waterU.time.value = wT; R.waterU.camPos.value.copy(cam.position); R.waterU.fogD.value = R.scene.fog.density; }
  skyU.time.value = wT;
  if (R.sky) R.sky.position.copy(cam.position);
  if (R.ferris) { R.ferris.rotation.z = wT * 0.06; for (const c of R.ferrisCabs) c.rotation.z = -R.ferris.rotation.z; }
  if (R.flag) { const p = R.flag.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 1.8 - wT * 4) * 0.12 * (x + 1.8)); } p.needsUpdate = true; }
  if (R.zipPulleys) {
    for (const zp of R.zipPulleys) {
      zp.baseWheel.rotation.x += dt * 1.5;
      zp.topWheel.rotation.x += dt * 1.5;
      const pulse = 0.92 + 0.14 * Math.sin(wT * 3.2 + zp.phase);
      zp.baseRing.scale.setScalar(pulse);
      zp.topRing.scale.setScalar(pulse);
    }
  }
  R.grade.uniforms.time.value = wT;
}
export function renderFrame() { R.composer.render(); }
