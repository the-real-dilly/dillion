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
uniform float uTime, uStars, uSunAmt, uDawn, uStorm, uAlt, uCloudMapReady;
uniform sampler2D uCloudMap;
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
  // Rotate the panorama with the solar azimuth. The texture supplies cloud
  // detail, while the simulated sun, elevation and storm control the light.
  float az = atan(d.x, -d.z) - atan(uSun.x, -uSun.z);
  float lat = asin(clamp(h, -1.0, 1.0));
  vec2 uv = vec2(0.525 + az * 0.159155 + 0.003*sin(uTime * 0.031), 0.5 + lat * 0.31831);
  vec3 sky = texture2D(uCloudMap, uv).rgb;
  float cloud = smoothstep(0.15,0.92,sky.r);
  float sunset = 1.0 - smoothstep(0.32,0.66,uSun.y);
  float height = clamp((uAlt-5100.0)/3440.0, 0.0, 1.0);
  vec3 high = vec3(0.055,0.20,0.44) * (1.0 - height*0.67);
  vec3 dusk = mix(high, vec3(0.96,0.22,0.039), sunset*pow(sd,18.0));
  vec3 cloudCol = mix(vec3(0.94,1.09,1.23),vec3(1.06,0.33,0.085),sunset*sd*sd);
  vec3 skyLit = mix(dusk * sky.b, cloudCol, cloud*cloud*0.62);
  skyLit = mix(skyLit, uH, 1.0 - smoothstep(-0.05,0.14,h));
  col = mix(col, skyLit, uCloudMapReady * (0.95*uSunAmt + 0.025) * (1.0 - uStorm));
  col += vec3(0.018,0.033,0.07) * cloud * (1.0-uSunAmt) * uCloudMapReady;
  float disc = smoothstep(0.99977, 0.99987, sd);
  float glare = pow(sd, 680.0)*1.9 + pow(sd, 82.0)*0.85 + pow(sd, 9.0)*0.18;
  vec3 sunlight = mix(uSunCol, vec3(1.0,0.42,0.12), sunset);
  col += (vec3(1.0,0.91,0.62)*disc*11.0 + sunlight*glare) * uSunAmt;
  // stars: cells on the direction sphere, twinkle, a few big ones, faint band
  vec3 sp = d * 110.0;
  vec3 cell = floor(sp); vec3 f = fract(sp) - 0.5;
  float rnd = hash(cell);
  float star = step(0.985 - uStars*0.01, rnd) * smoothstep(0.42, 0.0, length(f));
  float tw = 0.65 + 0.35*sin(uTime*(1.5+rnd*4.0) + rnd*40.0);
  vec3 sp2 = d * 38.0; vec3 c2 = floor(sp2); float r2 = hash(c2+7.0);
  float big = step(0.992, r2) * smoothstep(0.35, 0.0, length(fract(sp2)-0.5));
  float band2 = smoothstep(0.35, 0.0, abs(dot(d, normalize(vec3(0.3,0.5,0.8)))));
  float starMask = smoothstep(-0.05, 0.25, h) * uStars * (1.0 - cloud * 0.65 * uCloudMapReady) * (1.0 - uStorm*0.9);
  vec3 starCol = mix(vec3(0.75,0.85,1.0), vec3(1.0,0.9,0.7), hash(cell+3.0));
  col += starCol * (star*tw*0.9 + big*1.3) * starMask * (1.0 - clamp(sd*sd*1.5,0.0,0.9));
  col += vec3(0.05,0.07,0.14) * band2 * uStars * smoothstep(0.0,0.4,h) * (0.55 + 0.45*sin(d.x*23.0+d.z*17.0)*sin(d.y*29.0+d.x*11.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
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
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

const PEAK_VS = `
varying vec3 vW;
attribute float aHaze;
varying float vHaze;
void main(){
  vec4 wp = modelMatrix * vec4(position,1.0);
  vW = wp.xyz;
  vHaze = aHaze;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const PEAK_FS = `
uniform vec3 uSun, uSunCol, uHaze, uAmb;
varying vec3 vW;
varying float vHaze;
void main(){
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  float l = max(dot(n,uSun), 0.0);
  float snow = smoothstep(0.27, 0.78, n.y);
  vec3 col = mix(vec3(0.095,0.124,0.19), vec3(0.86,0.92,1.0), snow);
  col *= uAmb * 0.38 + uSunCol * l * 1.6;
  float haze = clamp(vHaze + (1.0 - smoothstep(20.0, 820.0, vW.y)) * 0.42, 0.0, 1.0);
  float backlight = pow(max(0.0, dot(normalize(vW - cameraPosition), uSun)), 11.0);
  vec3 air = uHaze + uSunCol * backlight * vec3(0.65,0.29,0.11);
  gl_FragColor = vec4(mix(col, air, haze), 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

// Two continuous ridgelines. Subdivide each skyline with periodic midpoint
// displacement, then sweep its spurs toward the cloud deck in a single mesh.
function buildPeaks() {
  const vertices = [], haze = [], indices = [];
  let seed = 1234567;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  const N = 768, rows = 7;
  for (let layer = 0; layer < 2; layer++) {
    const base = vertices.length / 3;
    const crest = new Float32Array(N);
    const distance = layer ? 5100 : 3050;
    for (let i = 0; i < N; i += 32) crest[i] = 0.17 + rand() * 0.24;
    for (let half = 16; half >= 1; half /= 2) {
      for (let i = half; i < N; i += 2 * half) {
        crest[i] = (crest[i-half] + crest[(i+half)%N]) / 2 + (rand()-0.5) * 0.018 * Math.pow(half, 0.83);
      }
    }
    for (let i = 0; i < N; i++) {
      const slope = 0.22 + 0.05 * Math.sin(i * 0.32) + rand() * 0.023;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const a = Math.PI * 2 * (i + (rand() - 0.5) * t * 0.64) / N;
        const r = distance * (1.0 - slope * t + (rand() - 0.5) * 0.029);
        const y = distance * (crest[i] * (1 - t) - t * 0.055 + (rand()-0.5)*0.016);
        const k = vertices.length / 3;
        vertices.push(Math.cos(a) * r, y, Math.sin(a) * r);
        haze.push(0.16 + layer * 0.28 + t * 0.22);
        if (j < rows) {
          const next = base + ((i + 1) % N) * (rows + 1) + j;
          indices.push(k, next, k+1, k+1, next, next+1);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('aHaze', new THREE.Float32BufferAttribute(haze, 1));
  g.setIndex(indices);
  return g;
}

export function createSky(scene, renderer, opts = {}) {
  const sunAz = opts.sunAzimuth != null ? opts.sunAzimuth : 2.4;
  const baseFog = opts.fogDensity != null ? opts.fogDensity : 0.00055;
  let cloudY = opts.cloudLevel != null ? opts.cloudLevel : -92;
  const state = {
    sunDir: new THREE.Vector3(), sunColor: new THREE.Color(), sunIntensity: 1, skyColor: new THREE.Color(), groundColor: new THREE.Color(),
    fogColor: new THREE.Color(), horizon: new THREE.Color(), zenith: new THREE.Color(), starAmt: 0, time: 0.6, alt: 5100, storm: 0
  };
  const root = new THREE.Group(); root.name = 'sky'; scene.add(root);

  // ---- dome
  const loaded = { value: 0 };
  const clouds = new THREE.TextureLoader().load(new URL('./assets/cirrus.webp', import.meta.url).href,
    () => { loaded.value = 1; });
  clouds.wrapS = THREE.RepeatWrapping;
  const domeU = {
    uCloudMap: { value: clouds }, uCloudMapReady: loaded,
    uH: { value: new THREE.Color() }, uZ: { value: new THREE.Color() }, uSun: { value: state.sunDir }, uSunCol: { value: new THREE.Color(0xffc088) },
    uWarm: { value: WARM }, uMag: { value: MAGENTA }, uTime: { value: 0 }, uStars: { value: 0 }, uSunAmt: { value: 1 }, uDawn: { value: 0 }, uStorm: { value: 0 }, uAlt: { value: 5100 }
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 18), new THREE.ShaderMaterial({ vertexShader: DOME_VS, fragmentShader: DOME_FS, uniforms: domeU, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }));
  dome.frustumCulled = false; dome.renderOrder = -1000; root.add(dome);

  // ---- cloud sea (faceted)
  const cloudU = {
    uTime: { value: 0 }, uWind: { value: 1 }, uAmp: { value: 135 }, uScale: { value: 0.00075 }, uCam: { value: new THREE.Vector3() },
    uSun: { value: state.sunDir }, uSunCol: { value: new THREE.Color() }, uLit: { value: new THREE.Color(0xdfe6ff) }, uShade: { value: new THREE.Color(0x2a3a7c) },
    uHaze: { value: new THREE.Color() }, uFog: { value: 0.00009 }, uStorm: { value: 0 }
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
    const alt = p.alt != null ? p.alt : 5100;
    // Support both normalized art time (0..1) and sim clock seconds (0..86400) + sunElev/night
    let tt = state.time;
    if (p.sunElev != null || p.night != null) {
      const n = p.night != null ? clamp(p.night, 0, 1) : sstep(4, -7, p.sunElev);
      const dayBoost = p.sunElev != null ? clamp(p.sunElev / 38, 0, 1) * 0.38 : 0.25;
      // Preserve signature alpine deep-cobalt sky (0.58..0.92 in daylight, 0.08..0.22 at summit midnight)
      tt = clamp(lerp(0.58 + dayBoost, 0.08, n), 0, 1);
    } else if (p.time != null) {
      tt = p.time > 1.5 ? clamp(0.65, 0, 1) : clamp(p.time, 0, 1);
    }
    const storm = clamp(p.storm != null ? p.storm : weather.storm, 0, 1), wind = p.wind != null ? p.wind : weather.wind;
    const a = clamp((alt - 5100) / 3440, 0, 1);
    state.time = tt; state.alt = alt; state.storm = storm;
    const cam = p.camPos;
    if (cam) { root.position.set(cam.x, 0, cam.z); dome.position.set(0, cam.y, 0); }
    // sky colours
    stops(H_STOPS, tt, state.horizon); stops(Z_STOPS, tt, state.zenith);
    state.zenith.multiplyScalar(lerp(1, 0.42, a)); state.horizon.multiplyScalar(lerp(1.08, 0.80, a));
    state.horizon.lerp(_c.copy(STORM_H).multiplyScalar(lerp(1.0, 0.55, 1 - tt)), storm * 0.82);
    state.zenith.lerp(_c.copy(STORM_Z).multiplyScalar(lerp(0.5, 1, tt)), storm * 0.78);
    // sun: use sim sunDir when provided (clamped gently for dramatic alpine low-sun feel), else art sun
    let elev;
    if (p.sunDir && p.sunDir.length >= 3) {
      state.sunDir.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
      elev = Math.asin(clamp(state.sunDir.y, -1, 1));
    } else {
      elev = tt < 0.3 ? lerp(-0.35, 0.0, tt / 0.3) : lerp(0.0, 0.17, (tt - 0.3) / 0.7);
      state.sunDir.set(Math.sin(sunAz) * Math.cos(elev), Math.sin(elev), -Math.cos(sunAz) * Math.cos(elev)).normalize();
    }
    const sunUp = sstep(-0.12, 0.05, elev);
    const lowSun = 1.0 - sstep(0.08, 0.55, elev);
    state.sunColor.setRGB(1.0, lerp(0.88, 0.66, lowSun), lerp(0.76, 0.42, lowSun));
    state.sunIntensity = (0.18 + 1.9 * sunUp) * (1 - storm * 0.65);
    const moon = (1 - sunUp) * 0.38;
    state.skyColor.copy(state.horizon).lerp(new THREE.Color(0x9ac0ff), 0.48 + 0.1 * tt).multiplyScalar(0.85 + moon);
    state.groundColor.copy(_c2.setRGB(0.28, 0.34, 0.62)).lerp(state.horizon, 0.38);
    state.starAmt = clamp((0.22 + 0.92 * a + (1 - tt) * 0.95) * (1 - storm * 0.9), 0, 1);
    state.horizon.lerp(_c.setRGB(0.44, 0.63, 0.93), sunUp * (1 - storm*0.48) * 0.84);
    state.horizon.lerp(_c.setRGB(0.79, 0.46, 0.32), lowSun * sunUp * (1 - storm) * 0.55);
    state.starAmt *= 1 - sunUp * 0.94;
    state.fogColor.copy(state.horizon);
    // dome uniforms
    domeU.uH.value.copy(state.horizon); domeU.uZ.value.copy(state.zenith); domeU.uSunCol.value.copy(state.sunColor);
    domeU.uTime.value = time; domeU.uStars.value = state.starAmt; domeU.uSunAmt.value = sunUp * (1 - storm * 0.85);
    domeU.uDawn.value = clamp((0.45 + 0.55 * lowSun) * sstep(0.32, 0.85, tt) * (1 - storm * 0.8), 0, 1);
    domeU.uStorm.value = storm; domeU.uAlt.value = alt;
    // clouds
    cloudU.uTime.value = time; cloudU.uWind.value = 1.2 + wind * 1.4; cloudU.uAmp.value = 135 + storm * 85;
    if (cam) { cloudU.uCam.value.copy(cam); }
    cloudU.uSunCol.value.copy(state.sunColor);
    cloudU.uLit.value.setRGB(0.94, 0.96, 1.0).lerp(state.sunColor, 0.32 * sunUp * (0.4 + 0.6 * lowSun)).multiplyScalar(0.22 + 0.82 * sunUp * (1 - storm * 0.28));
    cloudU.uShade.value.copy(state.horizon).lerp(_c.setRGB(0.22, 0.30, 0.64), 0.5).multiplyScalar(0.76);
    cloudU.uHaze.value.copy(state.horizon); cloudU.uStorm.value = storm;
    cloudU.uFog.value = 0.00008 + storm * 0.00012;
    // snap the cloud grid to whole cells so the facets stay put while the camera moves
    cloud.position.set(cam ? Math.round(cam.x / cell) * cell - root.position.x : 0, cloudY, cam ? Math.round(cam.z / cell) * cell - root.position.z : 0);
    peakU.uSunCol.value.copy(state.sunColor).multiplyScalar(sunUp); peakU.uHaze.value.copy(state.horizon);
    peakU.uAmb.value.copy(state.horizon).lerp(_c.setRGB(0.45, 0.56, 0.96), 0.62).multiplyScalar(0.27 + sunUp * 0.82);
    peaks.position.y = cloudY - 35; peaks.position.x = 0; peaks.position.z = 0;
    // fog
    fog.color.copy(state.fogColor);
    if (fog.isFogExp2) fog.density = baseFog + storm * 0.0035 + (1 - a) * 0.00008;
    else { fog.near = lerp(180, 22, storm); fog.far = lerp(2600, 300, storm); }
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
    clouds.dispose();
    root.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); });
    scene.remove(root);
  }
  update(0, { alt: 5100, time: 0.65 });
  return { update, setWeather, state, horizon: state.horizon, sunDir: state.sunDir, addLights, setCloudLevel(y) { cloudY = y; }, dispose, root, dome, clouds: cloud, peaks };
}
