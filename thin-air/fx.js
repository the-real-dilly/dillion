// THIN AIR - fx.js : hypoxia post-processing (ONE fullscreen pass) and a single-draw snow / spindrift / puff particle system.
//
// API (contract): createFX(renderer, scene, camera) -> { render(dt), setHypoxia(h, pulse), setWhiteout(w), setFlash(c), resize(w,h) }
//                 createSnow(scene) -> { update(dt, wind, camPos, intensity) }
//   setHypoxia(h 0..1, pulse 0..1)  h drives tunnel vignette, edge warp + wobble, chromatic split, desaturation, double vision (>0.55);
//                                   pulse is the heartbeat throb (core sends it timed with the audio heartbeat; 1 = beat peak).
//   setWhiteout(w 0..1)             spindrift fog with drifting streaks.
//   setFlash(c)                     c = hex colour (flash 1.0 at once, decays in ~0.6 s) or { color, amount, decay }.
// Extras:
//   fx.setMobile(bool)       cheap mode: render target scaled to 0.7, no MSAA, single colour tap, no double vision / chroma.
//   fx.setIntensity(k)       accessibility scale 0..1 for ALL hypoxia visuals (0 = off).     fx.setReducedMotion(bool) kills wobble / warp / pulse / flash flicker.
//   fx.setPixelRatioScale(k) extra render-target scale.                                         fx.active  true when the pass is running (else the scene renders straight to the screen)
//   fx.dispose()
//   snow.burst(pos, count, power, color)  puff of snow (falls, slides, impacts, falling ice). snow.points (Points), snow.dispose().
// Colour pipeline: when the pass is active the scene renders into a half-float target (linear, un-tonemapped) and the pass applies the
//   renderer's tone mapping and output encoding itself (tonemapping_fragment / encodings_fragment), so the image matches the direct path.
// Cost: 5 texture taps + a little maths per pixel (3 taps in mobile mode); no extra passes. When nothing is active the pass is skipped entirely.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const FX_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FX_FS = `
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uTime, uH, uPulse, uWhite, uMobile, uMotion;
uniform vec4 uFlash;
varying vec2 vUv;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 uv = vUv;
  vec2 p = uv - 0.5; p.x *= uRes.x / uRes.y;           // aspect-correct centre coords
  float r = length(p);
  float h = uH;
  // ---- edge warp + wobble (UV space)
  vec2 duv = vec2(0.0);
  if (h > 0.001) {
    float edge = smoothstep(0.18, 0.85, r);
    vec2 dir = p / max(r, 1e-4);
    duv -= dir * edge * edge * h * 0.045 * uMotion;                                    // barrel pull toward centre
    duv += vec2(sin(uv.y * 9.0 + uTime * 1.7), cos(uv.x * 8.0 + uTime * 1.3)) * (0.0035 * h + 0.006 * h * h) * (0.3 + edge) * uMotion;
    duv += -(uv - 0.5) * uPulse * 0.012 * h * uMotion;                                  // heartbeat breathing zoom
  }
  vec2 suv = uv + duv;
  // ---- chromatic split (radial) + sample
  vec3 col;
  if (uMobile > 0.5 || h < 0.02) {
    col = texture2D(tScene, suv).rgb;
  } else {
    float ca = (0.0015 + 0.011 * h) * (0.25 + r * r * 2.2);
    vec2 d = (uv - 0.5) * ca;
    col = vec3(texture2D(tScene, suv + d).r, texture2D(tScene, suv).g, texture2D(tScene, suv - d).b);
    // ---- double vision at high levels
    float dv = smoothstep(0.55, 1.0, h);
    if (dv > 0.001) {
      vec2 off = vec2(0.012 + 0.014 * dv, 0.002) * (0.6 + 0.4 * sin(uTime * 0.8)) * dv;
      col = mix(col, texture2D(tScene, suv + off).rgb, 0.32 * dv);
    }
  }
  // ---- desaturation + cool tint
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  float sat = 1.0 - h * 0.72 - uPulse * 0.08 * h;
  col = mix(vec3(l), col, sat);
  col *= mix(vec3(1.0), vec3(0.88, 0.95, 1.08), h * 0.6);
  // ---- tunnel vignette (closes in with hypoxia), pulses with the heartbeat
  float inner = mix(1.25, 0.34, pow(h, 1.1)) * (1.0 - 0.09 * uPulse * h * uMotion);
  float outer = inner + mix(0.45, 0.32, h);
  float vig = smoothstep(inner, outer, r + 0.0);
  float breathe = 0.5 + 0.5 * sin(uTime * 0.9);
  vig = clamp(vig + h * 0.12 * (0.5 + breathe * 0.5 * uMotion), 0.0, 1.0) * clamp(h * 6.0, 0.0, 1.0);
  col = mix(col, vec3(0.01, 0.018, 0.05), vig * 0.94);
  col *= 1.0 + uPulse * 0.1 * h * uMotion * (1.0 - vig);                                // beat throb
  // ---- whiteout / spindrift (atmospheric blowing streaks, edge-weighted so climbers stay crisp)
  if (uWhite > 0.001) {
    vec2 q = uv * vec2(3.2, 5.2) + vec2(-uTime * 1.9, uTime * 0.22);
    float n = vnoise(q * 1.6) * 0.55 + vnoise(q * 3.7 + 7.0) * 0.3 + vnoise(vec2(q.x * 0.5, q.y * 9.0) + uTime * 0.8) * 0.25;
    float streak = smoothstep(0.32, 0.92, n);
    vec3 fogc = vec3(0.95, 1.02, 1.15) * (0.88 + 0.12 * streak);
    float edgeW = 0.28 + 0.72 * smoothstep(0.18, 0.92, r);
    float k = clamp(uWhite * (0.20 + 0.36 * streak) * edgeW, 0.0, 0.36);
    col = mix(col, fogc, k);
  }
  // ---- flash
  col = mix(col, uFlash.rgb, uFlash.a);
  // ---- grain at high hypoxia (hides banding in the dark vignette)
  col += (hash12(uv * uRes + fract(uTime) * 91.0) - 0.5) * (0.012 + 0.02 * h);
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

export function createFX(renderer, scene, camera) {
  const st = { h: 0, pulse: 0, white: 0, flashAmt: 0, flashColor: new THREE.Color(1, 1, 1), flashDecay: 1.7, intensity: 1, reduced: false, mobile: false, prs: 1, time: 0 };
  const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  let rtType = THREE.UnsignedByteType;
  try {
    if (renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))) {
      rtType = THREE.HalfFloatType;
    }
  } catch (e) { rtType = THREE.UnsignedByteType; }
  let isSoftGL = false;
  try {
    const gl = renderer.getContext();
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const rName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    isSoftGL = /swiftshader|llvmpipe|software|mesa offscreen/i.test(rName);
  } catch (e) { isSoftGL = false; }
  let rt = null;
  function makeRT() {
    if (rt) rt.dispose();
    const scale = (st.mobile ? 0.7 : 1) * st.prs;
    const w = Math.max(2, Math.floor(size.x * scale)), hh = Math.max(2, Math.floor(size.y * scale));
    rt = new THREE.WebGLRenderTarget(w, hh, { type: rtType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: true, samples: (st.mobile || isSoftGL || !renderer.capabilities.isWebGL2) ? 0 : 4 });
    rt.texture.generateMipmaps = false;
    mat.uniforms.tScene.value = rt.texture;
  }
  const mat = new THREE.ShaderMaterial({
    vertexShader: FX_VS, fragmentShader: FX_FS, depthTest: false, depthWrite: false,
    uniforms: { tScene: { value: null }, uRes: { value: new THREE.Vector2(size.x, size.y) }, uTime: { value: 0 }, uH: { value: 0 }, uPulse: { value: 0 }, uWhite: { value: 0 }, uMobile: { value: 0 }, uMotion: { value: 1 }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) } }
  });
  const quad = new THREE.Mesh(new THREE.BufferGeometry(), mat); // fullscreen triangle
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  quad.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  quad.frustumCulled = false;
  const fxScene = new THREE.Scene(); fxScene.add(quad);
  const fxCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  makeRT();

  const fx = {
    active: false,
    render(dt) {
      st.time += dt || 0.016;
      if (st.flashAmt > 0) st.flashAmt = Math.max(0, st.flashAmt - (dt || 0.016) * st.flashDecay);
      const k = st.intensity, h = clamp(st.h, 0, 1) * k, motion = st.reduced ? 0.0 : 1.0;
      const flash = st.flashAmt * (st.reduced ? 0.35 : 1);
      const need = h > 0.003 || st.white > 0.003 || flash > 0.003;
      fx.active = need;
      if (!need) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      const u = mat.uniforms;
      u.uTime.value = st.time; u.uH.value = h; u.uPulse.value = clamp(st.pulse, 0, 1) * k; u.uWhite.value = st.white; u.uMobile.value = st.mobile ? 1 : 0;
      u.uMotion.value = motion; u.uFlash.value.set(st.flashColor.r, st.flashColor.g, st.flashColor.b, flash);
      const prevAuto = renderer.autoClear;
      const prevTM = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(rt); renderer.clear(true, true, true); renderer.render(scene, camera);
      renderer.toneMapping = prevTM;
      renderer.setRenderTarget(null); renderer.autoClear = true; renderer.render(fxScene, fxCam); renderer.autoClear = prevAuto;
    },
    setHypoxia(h, pulse) { st.h = h || 0; st.pulse = pulse || 0; },
    setWhiteout(w) { st.white = clamp(w || 0, 0, 1); },
    setFlash(c, amount, decay) {
      if (c == null) { st.flashAmt = 0; return; }
      if (typeof c === 'object' && !c.isColor) { st.flashColor.set(c.color != null ? c.color : 0xffffff); st.flashAmt = c.amount != null ? c.amount : 1; if (c.decay) st.flashDecay = c.decay; }
      else { st.flashColor.set(c); st.flashAmt = amount != null ? amount : 1; st.flashDecay = decay || 2.2; }
    },
    resize(w, h) {
      renderer.getDrawingBufferSize(size);
      if (!size.x || !size.y) { const pr = renderer.getPixelRatio(); size.set(Math.floor(w * pr), Math.floor(h * pr)); }
      mat.uniforms.uRes.value.copy(size); makeRT();
    },
    setMobile(b) { if (st.mobile !== !!b) { st.mobile = !!b; makeRT(); } },
    setIntensity(k) { st.intensity = clamp(k, 0, 1); },
    setReducedMotion(b) { st.reduced = !!b; },
    setPixelRatioScale(k) { st.prs = clamp(k, 0.4, 1); makeRT(); },
    state: st,
    dispose() { rt.dispose(); mat.dispose(); quad.geometry.dispose(); }
  };
  return fx;
}

// ------------------------------------------------------------------------------------------------ snow / spindrift / puffs
const SNOW_VS = `
attribute vec4 aSeed;      // x,y,z in 0..1, w kind/size seed
attribute vec4 aBurst;     // xyz origin, w t0  (kind 1 particles)
attribute vec4 aVel;       // xyz velocity, w life
uniform float uTime, uScale, uInt, uSize;
uniform vec3 uCam, uWind;
varying float vA; varying vec3 vC;
attribute vec3 aCol;
void main(){
  vec3 pos; float size; float alpha;
  if (aBurst.w > 0.0) {
    float age = uTime - aBurst.w; float life = aVel.w;
    if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; return; }
    float k = age / life;
    pos = aBurst.xyz + aVel.xyz * age * (1.0 - 0.45 * k) + vec3(0.0, -2.2 * age * age * 0.5, 0.0) + uWind * 0.08 * age;
    size = (0.5 + 1.4 * k) * (0.6 + aSeed.w); alpha = (1.0 - k) * (1.0 - k) * 0.9; vC = aCol;
  } else {
    float vis = step(aSeed.w, uInt);                       // particles are switched on by intensity
    float drift = step(0.7, aSeed.x);                      // 30% are low, fast spindrift
    float fall = mix(1.5 + aSeed.y * 1.8, 0.5, drift);
    vec3 v = vec3(uWind.x * mix(0.18, 0.9, drift), -fall, uWind.z * mix(0.18, 0.9, drift));
    vec3 box = vec3(60.0, mix(34.0, 5.0, drift), 60.0);
    vec3 base = aSeed.xyz * box;
    vec3 rel = base + v * uTime - uCam;
    rel = mod(rel, box) - box * 0.5;
    pos = uCam + rel; if (drift > 0.5) pos.y = uCam.y - 1.4 + aSeed.z * 5.0 + sin(uTime*0.7 + aSeed.x*30.0)*0.4;
    float edge = 1.0 - smoothstep(0.35, 0.5, length(rel.xz) / 60.0);
    size = mix(0.5, 0.9, aSeed.y) * (1.0 + drift * 1.1); alpha = vis * edge * mix(0.8, 0.28, drift); vC = vec3(0.93, 0.97, 1.0);
  }
  vec4 mv = viewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * uSize * uScale / max(0.3, -mv.z), 0.0, 48.0);
  vA = alpha;
}`;
const SNOW_FS = `varying float vA; varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; float a = (1.0 - r) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`;

export function createSnow(scene, opts = {}) {
  const NF = opts.count || 1800, NB = 256, N = NF + NB;
  const seed = new Float32Array(N * 4), burst = new Float32Array(N * 4), vel = new Float32Array(N * 4), col = new Float32Array(N * 3), pos = new Float32Array(N * 3);
  let s = 99991; const rnd = () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) % 100000) / 100000; };
  for (let i = 0; i < NF; i++) { seed[i * 4] = rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd(); seed[i * 4 + 3] = i / NF; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 1; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4)); g.setAttribute('aBurst', new THREE.BufferAttribute(burst, 4)); g.setAttribute('aVel', new THREE.BufferAttribute(vel, 4)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  const U = { uTime: { value: 0 }, uScale: { value: 600 }, uInt: { value: 0.5 }, uSize: { value: 0.055 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() } };
  const m = new THREE.ShaderMaterial({ vertexShader: SNOW_VS, fragmentShader: SNOW_FS, uniforms: U, transparent: true, depthWrite: false, fog: false });
  const points = new THREE.Points(g, m); points.frustumCulled = false; points.renderOrder = 5; points.name = 'snow'; scene.add(points);
  const sz = new THREE.Vector2();
  points.onBeforeRender = (renderer, sc, camera) => { renderer.getDrawingBufferSize(sz); U.uScale.value = sz.y * 0.5 * camera.projectionMatrix.elements[5]; };
  let time = 0, next = 0; const tc = new THREE.Color();
  return {
    points,
    update(dt, wind, camPos, intensity = 0.5) {
      time += dt; U.uTime.value = time; U.uInt.value = clamp(intensity, 0, 1);
      if (wind != null) {
        if (typeof wind === 'number') U.uWind.value.set(wind, 0, wind * 0.3);
        else if (Array.isArray(wind)) {
          const sp = 6 + clamp(intensity, 0, 1) * 18;
          U.uWind.value.set((wind[0] || 0) * sp, 0, (wind[1] || 0) * sp);
        } else U.uWind.value.set(wind.x || 0, wind.y || 0, wind.z || 0);
      }
      if (camPos) U.uCam.value.copy(camPos);
    },
    burst(p, count = 24, power = 1, color = 0xffffff) {
      tc.set(color);
      for (let k = 0; k < count; k++) {
        const i = NF + next; next = (next + 1) % NB;
        const a = rnd() * Math.PI * 2, up = 0.4 + rnd() * 1.4, sp = (0.8 + rnd() * 2.6) * power;
        burst[i * 4] = p.x + (rnd() - 0.5) * 0.4; burst[i * 4 + 1] = p.y + rnd() * 0.3; burst[i * 4 + 2] = p.z + (rnd() - 0.5) * 0.4; burst[i * 4 + 3] = time + 0.0001;
        vel[i * 4] = Math.cos(a) * sp; vel[i * 4 + 1] = up * power; vel[i * 4 + 2] = Math.sin(a) * sp; vel[i * 4 + 3] = 0.9 + rnd() * 0.9;
        seed[i * 4 + 3] = rnd(); col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b;
      }
      g.attributes.aBurst.needsUpdate = true; g.attributes.aVel.needsUpdate = true; g.attributes.aSeed.needsUpdate = true; g.attributes.aCol.needsUpdate = true;
    },
    dispose() { scene.remove(points); g.dispose(); m.dispose(); }
  };
}
