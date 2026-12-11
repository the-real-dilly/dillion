// THIN AIR - sky.js : deep dark-blue sky, stars, low warm sun, faceted sea of clouds far below, distant low-poly peaks, matching fog.
//
// API (contract): createSky(scene, renderer, opts?) -> { update(dt, {alt, time, storm, wind, camPos}), setWeather(w) }
//   alt   : game altitude in metres (5100 base camp .. 8540 summit). Higher = darker zenith + more stars.
//   time  : 0..1 night -> dawn (0 = deep night, ~0.55 = the dark-blue dusk look, 1 = dawn with a warm horizon).
//   storm : 0..1 (greys the sky, thickens fog and cloud);  wind: m/s, speeds up cloud drift;  camPos: THREE.Vector3 (dome follows it).
//   setWeather(w): number (storm 0..1) or { storm, wind }.
// Extras:
//   sky.state   { sunDir:Vector3, sunColor:Color, sunIntensity, skyColor (hemi sky), groundColor (hemi ground), fogColor:Color, horizon:Color, zenith:Color, starAmt }
//               refreshed every update so core lights can follow it.   sky.sunDir is a shortcut to the same vector.
//   sky.addLights(scene?) adds a DirectionalLight + HemisphereLight that follow sky.state (optional; core may use its own lights).
//   sky.setCloudLevel(y)  world-y of the cloud-sea top (default -380 => ~4720 m).   sky.dispose()
//   opts: { cloudLevel, sunAzimuth (rad, default 2.4), fogDensity (base FogExp2 density, default 0.00055), peaks (bool) }
// Fog: if scene.fog is FogExp2 or Fog it is reused, otherwise a FogExp2 is created; its colour is always the sky horizon colour.
// Draw calls: 3 (dome, clouds, peaks).
import * as THREE from 'three';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// colour stops over time: night, deep-blue dusk (the spec colour), dawn
const H_STOPS = [new THREE.Color(0x060d28), new THREE.Color(0x0b1d4a), new THREE.Color(0x35569f)];
const Z_STOPS = [new THREE.Color(0x010206), new THREE.Color(0x03050f), new THREE.Color(0x0c1f55)];
const STORM_H = new THREE.Color(0x3a4666), STORM_Z = new THREE.Color(0x1b2338);
const WARM = new THREE.Color(0xff8a4c), MAGENTA = new THREE.Color(0xd23f8f);

function stops(arr, t, out) { // 3-stop piecewise (0, .55, 1)
  if (t < 0.55) return out.copy(arr[0]).lerp(arr[1], clamp(t / 0.55, 0, 1));
  return out.copy(arr[1]).lerp(arr[2], clamp((t - 0.55) / 0.45, 0, 1));
}

const DOME_VS = `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;   // always at the far plane, so the dome radius never matters
}`;
const DOME_FS = `
varying vec3 vDir;
uniform vec3 uH, uZ, uSun, uSunCol, uWarm, uMag;
uniform float uTime, uStars, uSunAmt, uDawn, uStorm, uAlt;
float hash(vec3 p){ p = fract(p*0.3183099+vec3(.1,.2,.3)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.42);
  vec3 col = mix(uH, uZ, t);
  // below the horizon: fade slightly darker (hidden by the cloud sea most of the time)
  col = mix(col, uH*0.85, smoothstep(0.0, -0.5, h));
  float sd = max(dot(d, normalize(uSun)), 0.0);
  // warm dawn band hugging the horizon around the sun, magenta higher up
  float band = exp(-abs(h) * 9.0) * pow(sd, 2.0) * uDawn;
  col += uWarm * band * 0.85 + uMag * exp(-abs(h-0.12)*7.0) * pow(sd, 3.0) * uDawn * 0.5;
  // sun disc + glare
  float disc = smoothstep(0.99935, 0.99965, sd) * uSunAmt;
  float glare = (pow(sd, 48.0)*0.7 + pow(sd, 8.0)*0.22 + pow(sd, 2.0)*0.05) * uSunAmt;
  col += uSunCol * (disc*2.2 + glare);
  // stars: cells on the direction sphere, twinkle, a few big ones, faint band
  vec3 sp = d * 110.0;
  vec3 cell = floor(sp); vec3 f = fract(sp) - 0.5;
  float rnd = hash(cell);
  float star = step(0.985 - uStars*0.01, rnd) * smoothstep(0.42, 0.0, length(f));
  float tw = 0.65 + 0.35*sin(uTime*(1.5+rnd*4.0) + rnd*40.0);
  vec3 sp2 = d * 38.0; vec3 c2 = floor(sp2); float r2 = hash(c2+7.0);
  float big = step(0.992, r2) * smoothstep(0.35, 0.0, length(fract(sp2)-0.5));
  float band2 = smoothstep(0.35, 0.0, abs(dot(d, normalize(vec3(0.3,0.5,0.8)))));
  float starMask = smoothstep(-0.05, 0.25, h) * uStars * (1.0 - uStorm*0.9);
  vec3 starCol = mix(vec3(0.75,0.85,1.0), vec3(1.0,0.9,0.7), hash(cell+3.0));
  col += starCol * (star*tw*0.9 + big*1.3) * starMask * (1.0 - clamp(sd*sd*1.5,0.0,0.9));
  col += vec3(0.05,0.07,0.14) * band2 * uStars * smoothstep(0.0,0.4,h) * (0.55 + 0.45*sin(d.x*23.0+d.z*17.0)*sin(d.y*29.0+d.x*11.0));
  gl_FragColor = vec4(col, 1.0);
}`;

// shared GLSL value-noise
const NOISE = `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec2(7.1,3.3); a*=0.5; } return s; }
`;

const CLOUD_VS = `
uniform float uTime, uWind, uAmp, uScale;
uniform vec3 uCam;
varying vec3 vW; varying float vH;
${NOISE}
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 q = wp.xz * uScale + vec2(uTime*0.012*uWind, uTime*0.006*uWind);
  float n = fbm(q) * 0.75 + 0.25*fbm(q*3.1 + 11.0);
  float lump = smoothstep(0.25, 0.85, n);
  wp.y += lump * uAmp - uAmp*0.25;
  vH = lump;
  vW = wp.xyz;
  vec4 p = projectionMatrix * viewMatrix * wp; p.z = min(p.z, p.w*0.99999); gl_Position = p;
}`;
const CLOUD_FS = `
uniform vec3 uSun, uSunCol, uLit, uShade, uHaze, uCam;
uniform float uFog, uStorm;
varying vec3 vW; varying float vH;
void main(){
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  if (n.y < 0.0) n = -n;
  vec3 sd = normalize(uSun);
  float facing = clamp(dot(normalize(n.xz + 1e-4), normalize(sd.xz)) * 0.5 + 0.5, 0.0, 1.0);
  float l = clamp(0.25 + vH*0.45 + facing*0.4*(1.0 - n.y*0.6) + dot(n, sd)*0.25, 0.0, 1.0);
  vec3 col = mix(uShade, uLit, l);
  col = mix(col, uSunCol, pow(facing, 3.0) * (0.15 + 0.35*vH) * clamp(sd.y*6.0+0.4, 0.0, 1.0));
  col = mix(col, vec3(dot(col, vec3(0.33))) * vec3(0.8,0.85,0.95), uStorm*0.6);
  float dist = length(vW - uCam);
  float f = 1.0 - exp(-dist * uFog);
  col = mix(col, uHaze, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

const PEAK_VS = `
varying vec3 vW; attribute float aDist; varying float vD; attribute vec3 color; varying vec3 vC;
void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz; vD = aDist; vC = color; vec4 p = projectionMatrix * viewMatrix * wp; p.z = min(p.z, p.w*0.99999); gl_Position = p; }`;
const PEAK_FS = `
uniform vec3 uSun, uSunCol, uHaze, uAmb;
varying vec3 vW; varying float vD; varying vec3 vC;
void main(){
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (n.y < -0.2 && dot(n, normalize(vW)) > 0.0) n = -n;
  float l = clamp(dot(n, normalize(uSun)), 0.0, 1.0);
  vec3 col = vC * (uAmb + uSunCol * l * 0.9);
  float rim = pow(clamp(1.0 - abs(n.y), 0.0, 1.0), 2.0) * 0.12; col += uSunCol * rim;
  col = mix(col, uHaze, clamp(vD, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

function buildPeaks(R) {
  const P = [], C = [], D = [];
  let s = 1234567;
  const rnd = () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) % 100000) / 100000; };
  const rock = new THREE.Color(0x5a6aa6), snow = new THREE.Color(0xf2f6ff), tmp = new THREE.Color();
  const N = 34;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + rnd() * 0.18, dist = 14000 + rnd() * 20000, hgt = 700 + rnd() * 2300, w = hgt * (0.9 + rnd() * 0.6);
    const cx = Math.cos(a) * dist, cz = Math.sin(a) * dist, seg = 6 + Math.floor(rnd() * 2);
    const ring = []; const top = new THREE.Vector3(cx + (rnd() - 0.5) * w * 0.2, hgt, cz + (rnd() - 0.5) * w * 0.2);
    const mid = [];
    for (let k = 0; k < seg; k++) {
      const b = (k / seg) * Math.PI * 2 + rnd() * 0.3, r = w * (0.8 + rnd() * 0.5);
      ring.push(new THREE.Vector3(cx + Math.cos(b) * r, -60, cz + Math.sin(b) * r));
      const r2 = r * 0.55;
      mid.push(new THREE.Vector3(cx + Math.cos(b + 0.2) * r2, hgt * (0.45 + rnd() * 0.2), cz + Math.sin(b + 0.2) * r2));
    }
    const hz = clamp((dist - 14000) / 20000, 0, 1);
    const push = (p, col, hh) => { P.push(p.x, p.y, p.z); C.push(col.r, col.g, col.b); D.push(0.55 + hz * 0.4); };
    const colFor = (y) => { tmp.copy(rock).lerp(snow, sstep(0.45 * hgt, 0.75 * hgt, y)); return tmp.clone(); };
    for (let k = 0; k < seg; k++) {
      const k2 = (k + 1) % seg;
      const tri = (a1, b1, c1) => { for (const p of [a1, b1, c1]) push(p, colFor(p.y)); };
      tri(ring[k], ring[k2], mid[k2]); tri(ring[k], mid[k2], mid[k]);
      tri(mid[k], mid[k2], top);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aDist', new THREE.Float32BufferAttribute(D, 1));
  return g;
}

export function createSky(scene, renderer, opts = {}) {
  const sunAz = opts.sunAzimuth != null ? opts.sunAzimuth : 2.4;
  const baseFog = opts.fogDensity != null ? opts.fogDensity : 0.00055;
  let cloudY = opts.cloudLevel != null ? opts.cloudLevel : -380;
  const state = {
    sunDir: new THREE.Vector3(), sunColor: new THREE.Color(), sunIntensity: 1, skyColor: new THREE.Color(), groundColor: new THREE.Color(),
    fogColor: new THREE.Color(), horizon: new THREE.Color(), zenith: new THREE.Color(), starAmt: 0, time: 0.6, alt: 5100, storm: 0
  };
  const root = new THREE.Group(); root.name = 'sky'; scene.add(root);

  // ---- dome
  const domeU = {
    uH: { value: new THREE.Color() }, uZ: { value: new THREE.Color() }, uSun: { value: state.sunDir }, uSunCol: { value: new THREE.Color(0xffc088) },
    uWarm: { value: WARM }, uMag: { value: MAGENTA }, uTime: { value: 0 }, uStars: { value: 0 }, uSunAmt: { value: 1 }, uDawn: { value: 0 }, uStorm: { value: 0 }, uAlt: { value: 5100 }
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 18), new THREE.ShaderMaterial({ vertexShader: DOME_VS, fragmentShader: DOME_FS, uniforms: domeU, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }));
  dome.frustumCulled = false; dome.renderOrder = -1000; root.add(dome);

  // ---- cloud sea (faceted)
  const cloudU = {
    uTime: { value: 0 }, uWind: { value: 1 }, uAmp: { value: 240 }, uScale: { value: 0.0007 }, uCam: { value: new THREE.Vector3() },
    uSun: { value: state.sunDir }, uSunCol: { value: new THREE.Color() }, uLit: { value: new THREE.Color(0xdfe6ff) }, uShade: { value: new THREE.Color(0x2a3a7c) },
    uHaze: { value: new THREE.Color() }, uFog: { value: 0.00012 }, uStorm: { value: 0 }
  };
  const cell = 200;
  const cg = (() => { // polar grid: fine facets near the camera, huge distance
    const RINGS = 84, SECT = 96, R0 = 40, R1 = 42000, P = [], I = [];
    for (let k = 0; k <= RINGS; k++) { const r = R0 * Math.pow(R1 / R0, k / RINGS); for (let j = 0; j < SECT; j++) { const a = ((j + (k % 2) * 0.5) / SECT) * Math.PI * 2; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
    for (let k = 0; k < RINGS; k++) for (let j = 0; j < SECT; j++) { const a = k * SECT + j, b = k * SECT + ((j + 1) % SECT), c = (k + 1) * SECT + j, d = (k + 1) * SECT + ((j + 1) % SECT); I.push(a, c, b, b, c, d); }
    P.push(0, 0, 0); const ctr = P.length / 3 - 1; for (let j = 0; j < SECT; j++) I.push(ctr, j, (j + 1) % SECT);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
  })();
  const cloud = new THREE.Mesh(cg, new THREE.ShaderMaterial({ vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS, uniforms: cloudU, extensions: { derivatives: true }, fog: false, side: THREE.DoubleSide }));
  cloud.frustumCulled = false; cloud.renderOrder = -900; root.add(cloud);

  // ---- distant peaks
  const peakU = { uSun: { value: state.sunDir }, uSunCol: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uAmb: { value: new THREE.Color(0.3, 0.36, 0.6) } };
  const peaks = new THREE.Mesh(buildPeaks(), new THREE.ShaderMaterial({ vertexShader: PEAK_VS, fragmentShader: PEAK_FS, uniforms: peakU, side: THREE.DoubleSide, extensions: { derivatives: true }, fog: false }));
  peaks.frustumCulled = false; peaks.renderOrder = -800; peaks.visible = opts.peaks !== false; root.add(peaks);

  // ---- fog
  let fog = scene.fog;
  if (!fog) { fog = new THREE.FogExp2(0x0b1d4a, baseFog); scene.fog = fog; }
  let weather = { storm: 0, wind: 6 };
  const _c = new THREE.Color(), _c2 = new THREE.Color();
  let lights = null, time = 0;

  function setWeather(w) {
    if (typeof w === 'number') weather.storm = clamp(w, 0, 1);
    else if (w) { if (w.storm != null) weather.storm = clamp(w.storm, 0, 1); if (w.wind != null) weather.wind = w.wind; }
  }

  function update(dt, p = {}) {
    time += dt;
    const alt = p.alt != null ? p.alt : 5100, tt = p.time != null ? clamp(p.time, 0, 1) : state.time;
    const storm = clamp(p.storm != null ? p.storm : weather.storm, 0, 1), wind = p.wind != null ? p.wind : weather.wind;
    const a = clamp((alt - 5100) / 3440, 0, 1);
    state.time = tt; state.alt = alt; state.storm = storm;
    const cam = p.camPos;
    if (cam) { root.position.set(cam.x, 0, cam.z); dome.position.set(0, cam.y, 0); }
    // sky colours
    stops(H_STOPS, tt, state.horizon); stops(Z_STOPS, tt, state.zenith);
    state.zenith.multiplyScalar(lerp(1, 0.45, a)); state.horizon.multiplyScalar(lerp(1.05, 0.82, a));
    state.horizon.lerp(_c.copy(STORM_H).multiplyScalar(lerp(1.0, 0.55, 1 - tt)), storm * 0.85);
    state.zenith.lerp(_c.copy(STORM_Z).multiplyScalar(lerp(0.5, 1, tt)), storm * 0.8);
    // sun: low and warm, below the horizon at deep night
    const elev = tt < 0.3 ? lerp(-0.35, 0.0, tt / 0.3) : lerp(0.0, 0.17, (tt - 0.3) / 0.7);
    state.sunDir.set(Math.sin(sunAz) * Math.cos(elev), Math.sin(elev), -Math.cos(sunAz) * Math.cos(elev)).normalize();
    const sunUp = sstep(-0.1, 0.03, elev);
    state.sunColor.setRGB(1.0, lerp(0.62, 0.78, tt), lerp(0.36, 0.55, tt));
    state.sunIntensity = (0.15 + 1.9 * sunUp) * (1 - storm * 0.7);
    const moon = (1 - sunUp) * 0.35;
    state.skyColor.copy(state.horizon).lerp(new THREE.Color(0x8fb0ff), 0.45 + 0.1 * tt).multiplyScalar(0.8 + moon);
    state.groundColor.copy(_c2.setRGB(0.28, 0.32, 0.58)).lerp(state.horizon, 0.4);
    state.starAmt = clamp((0.2 + 0.95 * a + (1 - tt) * 0.9) * (1 - storm), 0, 1);
    state.fogColor.copy(state.horizon);
    // dome uniforms
    domeU.uH.value.copy(state.horizon); domeU.uZ.value.copy(state.zenith); domeU.uSunCol.value.copy(state.sunColor);
    domeU.uTime.value = time; domeU.uStars.value = state.starAmt; domeU.uSunAmt.value = sunUp * (1 - storm * 0.9);
    domeU.uDawn.value = sstep(0.4, 1.0, tt) * (1 - storm * 0.8); domeU.uStorm.value = storm; domeU.uAlt.value = alt;
    // clouds
    cloudU.uTime.value = time; cloudU.uWind.value = 1 + wind * 0.15; cloudU.uAmp.value = 240 + storm * 120;
    if (cam) { cloudU.uCam.value.copy(cam); }
    cloudU.uSunCol.value.copy(state.sunColor);
    cloudU.uLit.value.setRGB(0.92, 0.93, 1.0).lerp(state.sunColor, 0.3 * sunUp).multiplyScalar(0.18 + 0.82 * sunUp * (1 - storm * 0.3));
    cloudU.uShade.value.copy(state.horizon).lerp(_c.setRGB(0.22, 0.28, 0.6), 0.5).multiplyScalar(0.7);
    cloudU.uHaze.value.copy(state.horizon); cloudU.uStorm.value = storm;
    cloudU.uFog.value = 0.00009 + storm * 0.00012;
    // snap the cloud grid to whole cells so the facets stay put while the camera moves
    cloud.position.set(cam ? Math.round(cam.x / cell) * cell - root.position.x : 0, cloudY, cam ? Math.round(cam.z / cell) * cell - root.position.z : 0);
    peakU.uSunCol.value.copy(state.sunColor).multiplyScalar(sunUp); peakU.uHaze.value.copy(state.horizon);
    peakU.uAmb.value.copy(state.horizon).lerp(_c.setRGB(0.45, 0.55, 0.95), 0.6).multiplyScalar(1.5 + tt * 0.6);
    peaks.position.y = cloudY - 20; peaks.position.x = 0; peaks.position.z = 0;
    // fog
    fog.color.copy(state.fogColor);
    if (fog.isFogExp2) fog.density = baseFog + storm * 0.0035 + (1 - a) * 0.00008;
    else { fog.near = lerp(150, 20, storm); fog.far = lerp(2400, 260, storm); }
    // lights
    if (lights) {
      lights.sun.color.copy(state.sunColor); lights.sun.intensity = state.sunIntensity;
      lights.sun.position.copy(state.sunDir).multiplyScalar(200).add(cam || _c2.set(0, 0, 0)); lights.sun.target.position.copy(cam || _c2.set(0, 0, 0));
      lights.hemi.color.copy(state.skyColor); lights.hemi.groundColor.copy(state.groundColor); lights.hemi.intensity = 0.9 + moon;
    }
    if (renderer && renderer.setClearColor) renderer.setClearColor(state.horizon, 1);
  }

  function addLights(target = scene) {
    if (lights) return lights;
    const sun = new THREE.DirectionalLight(0xffc088, 2); const hemi = new THREE.HemisphereLight(0x9cc0ff, 0x5a6aa8, 0.9);
    target.add(sun, sun.target, hemi); lights = { sun, hemi }; return lights;
  }
  function dispose() {
    root.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); });
    scene.remove(root);
  }
  update(0, { alt: 5100, time: 0.6 });
  return { update, setWeather, state, sunDir: state.sunDir, addLights, setCloudLevel(y) { cloudY = y; }, dispose, root, dome, clouds: cloud, peaks };
}
