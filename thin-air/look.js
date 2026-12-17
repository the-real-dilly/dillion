// THIN AIR - look.js : palette, suit presets and terrain / snow / rock / ice materials.
//
// API (contract): PALETTE, SUIT_PRESETS[], makeSnowMaterial(), makeRockMaterial(), makeIceMaterial(),
//                 makeTerrainMaterial()
// Extras:         SURF (surface-id numbers used by the aSurf vertex attribute),
//                 presetLook(i) -> climber `look` object for a preset (wraps around),
//                 lookFromPreset(preset), vcMaterial() shared vertex-colour lit material (used by props / climbers),
//                 setSparkleTime(t) optional (materials animate sparkle from a shared uniform).
// aSurf: 0 snow, 1 ice, 2 rock, 3 crevasse, 4 cornice.  aSlope: 0..1 (0 flat, 1 vertical) or radians; both are handled.
import * as THREE from 'three';
// Art modules assume sRGB output and non-legacy colour management (same as Dilly Nite); set early so every Color is linearised.
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

export const PALETTE = {
  skyHorizon: 0x0b1d4a, skyZenith: 0x02040f, skyLow: 0x1a3b86, sunWarm: 0xffb468, sunRim: 0xff8a4c,
  snow: 0xf4f9ff, snowShadow: 0x8fb0e6, snowDeep: 0x6f8fd0,
  ice: 0x6fe6ff, iceDeep: 0x1aa6d6,
  rock: 0x3a4660, rockDark: 0x232c40, rockLight: 0x56637f,
  orange: 0xff6a1f, magenta: 0xe6208f, teal: 0x14c8b4, sunflower: 0xffd21f, lime: 0x9ae62b, cobalt: 0x2754e8,
  coral: 0xff6f61, violet: 0x7a4ff0, white: 0xffffff, ink: 0x10162a, steel: 0x9aa7bd, rope: 0xff5a36,
  dilly: 0xf5b82e, sky: 0x7dd3fc, navy: 0x14264f
};

// 14 original suit combos with fictional climbers and one-line personalities (used by AI callouts).
export const SUIT_PRESETS = [
  { id: 'ember',   name: 'Marrow Quill',   suit: 0xff6a1f, accent: 0x1b2a5c, helmet: 0xfff1d6, pack: 0x14c8b4, pattern: 1, personality: 'Dry-witted pacer who counts every step out loud and apologises to the rope.' },
  { id: 'berry',   name: 'Tamsin Vesper',  suit: 0xe6208f, accent: 0xffd21f, helmet: 0x2754e8, pack: 0x1b2a5c, pattern: 0, personality: 'Relentlessly cheerful; narrates the view like a nature documentary.' },
  { id: 'lagoon',  name: 'Oddvar Plume',   suit: 0x14c8b4, accent: 0xff6a1f, helmet: 0xffffff, pack: 0xe6208f, pattern: 2, personality: 'Gentle giant who hums sea shanties and shares his snacks at the worst moments.' },
  { id: 'sunny',   name: 'Pia Kettlewick', suit: 0xffd21f, accent: 0x7a4ff0, helmet: 0x1b2a5c, pack: 0xff6f61, pattern: 3, personality: 'Over-prepared, carries three spare gloves and a strong opinion about knots.' },
  { id: 'lime',    name: 'Bram Okonkwo-Reyes', suit: 0x9ae62b, accent: 0x1b2a5c, helmet: 0xff6a1f, pack: 0x2754e8, pattern: 1, personality: 'Calm veteran of many ridges; speaks rarely, and always at the right time.' },
  { id: 'cobalt',  name: 'Suvi Marchetti', suit: 0x2754e8, accent: 0xffd21f, helmet: 0xffffff, pack: 0xff6a1f, pattern: 2, personality: 'Competitive and fast; races the weather and loses gracefully.' },
  { id: 'coral',   name: 'Dov Hallibut',   suit: 0xff6f61, accent: 0x14c8b4, helmet: 0x232c40, pack: 0xffd21f, pattern: 0, personality: 'Worrier with a heart of gold; double-checks every carabiner twice.' },
  { id: 'violet',  name: 'Nell Orrery',    suit: 0x7a4ff0, accent: 0x9ae62b, helmet: 0xffd21f, pack: 0xe6208f, pattern: 3, personality: 'Stargazer who names the constellations and gets distracted by them.' },
  { id: 'citrus',  name: 'Kofi Thistledown', suit: 0xffa21f, accent: 0x14c8b4, helmet: 0x7a4ff0, pack: 0x1b2a5c, pattern: 1, personality: 'Storyteller; every ledge reminds him of a long, unlikely tale.' },
  { id: 'glacier', name: 'Ilse Brandywine', suit: 0x6fe6ff, accent: 0xe6208f, helmet: 0x1b2a5c, pack: 0xff6f61, pattern: 2, personality: 'Quiet and precise; speaks in weather reports and tiny jokes.' },
  { id: 'plum',    name: 'Rafe Lumsden',   suit: 0xb0267a, accent: 0xfff1d6, helmet: 0x14c8b4, pack: 0x9ae62b, pattern: 0, personality: 'Lovable show-off; practises his summit pose at every camp.' },
  { id: 'mint',    name: 'Yara Pennywhistle', suit: 0x3fe0a0, accent: 0xff6a1f, helmet: 0xe6208f, pack: 0x2754e8, pattern: 3, personality: 'Tireless optimist who insists the next ridge is the last one.' },
  { id: 'saffron', name: 'Hob Tarragon',   suit: 0xf2b600, accent: 0xe6208f, helmet: 0x2754e8, pack: 0x14c8b4, pattern: 1, personality: 'Grumbler by habit, softie by nature; mutters, then carries your pack.' },
  { id: 'storm',   name: 'Wren Calloway',  suit: 0x3a4a8c, accent: 0xff6a1f, helmet: 0xffd21f, pack: 0xff6f61, pattern: 2, personality: 'Dreamer who sketches the peaks at every rest and loses the pencil.' }
];

// Attach .look object so both flat consumers (hud.js) and nested consumers (sim.js) work seamlessly.
for (const p of SUIT_PRESETS) {
  p.look = { suit: p.suit, accent: p.accent, helmet: p.helmet, pack: p.pack, pattern: p.pattern };
}

export function lookFromPreset(p) {
  return { suit: p.suit, accent: p.accent, helmet: p.helmet, pack: p.pack, pattern: p.pattern };
}
export function presetLook(i) { return lookFromPreset(SUIT_PRESETS[((i % SUIT_PRESETS.length) + SUIT_PRESETS.length) % SUIT_PRESETS.length]); }

export const SURF = { snow: 0, ice: 1, rock: 2, crevasse: 3, cornice: 4 };

const shared = { time: { value: 0 } };
export function setSparkleTime(t) { shared.time.value = t; }

let _vc = null;
// Shared flat-shaded vertex-colour material (props, climbers, hallucinations).
export function vcMaterial() {
  if (!_vc) {
    _vc = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.60, metalness: 0.08 });
    // crisp alpine rim light so colourful suits, helmets, gear & ice tools pop cleanly against snow and sky
    _vc.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float taRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
        totalEmissiveRadiance += vec3(0.38, 0.64, 1.0) * taRim * 0.34;`);
    };
    _vc.customProgramCacheKey = () => 'ta-vc-rim';
  }
  return _vc;
}

const GLSL_HASH = `
float taHash(vec3 p){ p = fract(p*0.3183099+vec3(.1,.2,.3)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
`;

// Keep data maps linear. The shader uses neutral values while the images load
// (and on a failed request), so boot never waits on optional surface detail.
let detail;
function terrainDetail() {
  if (detail) return detail;
  const ready = { value: new THREE.Vector2() };
  const load = (file, channel) => {
    const map = new THREE.TextureLoader().load(new URL('./assets/' + file, import.meta.url).href,
      () => { ready.value[channel] = 1; });
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 2;
    return { value: map };
  };
  detail = { uDrift: load('spindrift.webp', 'x'), uStone: load('slate.webp', 'y'), uDetail: ready };
  return detail;
}

function patchTerrain(mat, mode, contacts) {
  // mode: 'terrain' (blend by aSurf/aSlope), 'snow', 'rock', 'ice'
  const maps = terrainDetail();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, maps);
    if (contacts) sh.uniforms.uBoots = { value: contacts };
    sh.uniforms.uTaTime = shared.time;
    sh.uniforms.uSnow = { value: new THREE.Color(PALETTE.snow) };
    sh.uniforms.uSnowSh = { value: new THREE.Color(PALETTE.snowShadow) };
    sh.uniforms.uRockLo = { value: new THREE.Color(PALETTE.rockDark) };
    sh.uniforms.uRockHi = { value: new THREE.Color(PALETTE.rockLight) };
    sh.uniforms.uIce = { value: new THREE.Color(PALETTE.ice) };
    sh.uniforms.uIceDeep = { value: new THREE.Color(PALETTE.iceDeep) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurf;\nattribute float aSlope;\nvarying float vSurf;\nvarying float vSlope;\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurf = aSurf; vSlope = aSlope; vWp = (modelMatrix * vec4(position,1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${contacts ? 'uniform vec3 uBoots[4];' : ''}
        uniform sampler2D uDrift, uStone; uniform vec2 uDetail;
        uniform float uTaTime; uniform vec3 uSnow, uSnowSh, uRockLo, uRockHi, uIce, uIceDeep;
        varying float vSurf; varying float vSlope; varying vec3 vWp;
        ${GLSL_HASH}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float slope = vSlope > 1.6 ? vSlope/90.0 : (vSlope > 1.0 ? vSlope/1.5708 : vSlope);
        slope = clamp(slope, 0.0, 1.0);
        float isIce = step(0.5, vSurf) * (1.0 - step(1.5, vSurf));
        float isRock = step(1.5, vSurf) * (1.0 - step(2.5, vSurf));
        float isCrev = step(2.5, vSurf) * (1.0 - step(3.5, vSurf));
        float isCorn = step(3.5, vSurf);
        // Two scales of wind ripples. Shear the projection up cliff faces and
        // warp it with the broad drifts to break up tiling on the glacier.
        vec2 p = mat2(0.8,0.6,-0.6,0.8)*vWp.xz + vWp.y * vec2(.21,-.34);
        vec3 bank = (texture2D(uDrift, p / 56.0).rgb - 0.5) * uDetail.x;
        vec3 snow = (texture2D(uDrift, p / 8.4 + bank.z * 0.09).rgb - 0.5) * uDetail.x;
        vec2 cliff = vec2(vWp.x - vWp.z * 0.63, vWp.y + vWp.z * 0.23);
        float strata = (texture2D(uStone, cliff / 26.0).r - 0.38) * uDetail.y;
        float frost = (texture2D(uStone, p / 3.0).r - 0.38) * uDetail.y;
        float ridge = bank.z * 0.56 + snow.z * 0.46 + frost * 0.26;
        float shade = smoothstep(0.12, 0.88, slope) * 0.54 + 0.28 - ridge * 0.79;
        vec3 snowC = mix(uSnow, uSnowSh, clamp(shade, 0.0, 1.0));
        snowC *= clamp(0.79 + ridge * 0.43 + snow.g * 0.39, 0.38, 1.24);
        vec3 rockC = mix(uRockLo, uRockHi, smoothstep(-.22, .24, strata + frost * 0.32));
        rockC *= 0.55 + 1.7 * max(-0.22, strata);
        // Snow clings to shelves and veins in exposed slate.
        rockC = mix(rockC, snowC, 1.0 - smoothstep(0.42, 0.53, slope - strata * 0.62 - ridge * 0.22));
        vec3 iceC = mix(uIce, uIceDeep, clamp(0.48 + strata * 1.45 - ridge, 0.0, 1.0));
        iceC = mix(iceC, snowC, smoothstep(0.07, 0.43, ridge - strata * 0.45));
        vec3 col = snowC;
        ${mode === 'terrain' ? `
        float rockMix = smoothstep(0.49, 0.70, slope - strata * 0.54 - ridge * 0.18);
        col = mix(snowC, rockC, rockMix);
        col = mix(col, iceC, isIce * 0.92);
        col = mix(col, rockC, isRock);
        // Crevasse stencil cells: stay crisp snow with a subtle icy lip hint (no dark 4 m grid box)
        col = mix(col, mix(snowC, iceC, 0.22), isCrev);
        col = mix(col, snowC * 1.2, isCorn);` : mode === 'rock' ? 'col = rockC;' : mode === 'ice' ? 'col = iceC;' : 'col = snowC;'}
        ${contacts ? `
        float occlusion = 0.0;
        for (int i = 0; i < 4; i++) {
          vec3 delta = vWp - uBoots[i];
          float r2 = dot(delta, delta);
          occlusion = max(occlusion, 0.22*(1.0-smoothstep(0.0, 0.57, r2)) + 0.53*(1.0-smoothstep(0.0, 0.15, r2)));
        }
        col *= 1.0 - occlusion * vec3(1.0,0.94,0.79);` : ''}
        diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float rIce = step(0.5, vSurf) * (1.0 - step(1.5, vSurf));
        float rRock = step(1.5, vSurf) * (1.0 - step(2.5, vSurf));
        roughnessFactor = mix(0.84, 0.96, rRock);
        roughnessFactor = mix(roughnessFactor, 0.16, rIce);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 ridges = mat2(0.8,-0.6,0.6,0.8) * (snow.rg * 0.49 + bank.rg * 0.22);
        normal = normalize(normal + mat3(viewMatrix) * vec3(ridges.x, 0.0, ridges.y));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Sub-pixel grains fade with distance. Only individual crystals flash.
        vec2 grain = p * 36.0;
        float crystal = taHash(vec3(floor(grain),1.0));
        float sp = 1.0 - smoothstep(0.03, 0.29, length(fract(grain) - 0.5));
        float glint = sp * smoothstep(0.94, 1.0, crystal) * (1.0 - isRock) * (1.0 - isCrev)
          * (1.0 - smoothstep(4.0, 15.0, length(vViewPosition))) * (0.5 + 0.5*sin(uTaTime * 2.1 + crystal * 817.0));
        float tRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += vec3(0.92, 0.98, 1.0) * glint * 0.72;
        totalEmissiveRadiance += vec3(0.14, 0.48, 0.78) * tRim * isIce * 0.42;`)
      .replace('#include <output_fragment>', `#include <output_fragment>
        // luminous alpine blue shadows on snow, glassy sheen on ice (pre-tonemap & pre-fog!)
        float lum = dot(gl_FragColor.rgb, vec3(0.333));
        float shd = (1.0 - smoothstep(0.08, 0.58, lum)) * smoothstep(0.008, 0.06, lum);
        gl_FragColor.rgb += vec3(-0.012, 0.016, 0.09) * shd * (1.0 - isRock);
        gl_FragColor.rgb += vec3(0.012, 0.045, 0.075) * isIce * smoothstep(0.01, 0.12, lum);`);
  };
  mat.customProgramCacheKey = () => 'ta-terrain-' + mode + (contacts ? '-contact' : '');
  return mat;
}

export function makeTerrainMaterial(contacts) {
  return patchTerrain(new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.84, metalness: 0.0, side: THREE.DoubleSide }), 'terrain', contacts);
}
export function makeSnowMaterial() {
  return patchTerrain(new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.85, metalness: 0.0 }), 'snow');
}
export function makeRockMaterial() {
  return patchTerrain(new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.95, metalness: 0.0 }), 'rock');
}
export function makeIceMaterial() {
  return patchTerrain(new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.18, metalness: 0.1, transparent: false }), 'ice');
}

// ------------------------------------------------------------------------------------------------------------------
// GeoBuilder: tiny vertex-colour geometry builder used by props / hallucinations (merges everything into ONE geometry).
// b.add(geo,color,x,y,z,rx,ry,rz,sx,sy,sz) / b.ell / b.box / b.cyl / b.cone / b.tube(color,p0,p1,r) / b.build()
import { mergeBufferGeometries } from '../vendor/jsm/utils/BufferGeometryUtils.js';
const _gm = new THREE.Matrix4(), _gq = new THREE.Quaternion(), _ge = new THREE.Euler(), _gv = new THREE.Vector3(), _gs = new THREE.Vector3(), _gc = new THREE.Color();
const _UNIT_SPH = new THREE.SphereGeometry(1, 8, 6);
export function shadeHex(hex, k) { _gc.set(hex); _gc.multiplyScalar(k); return _gc.getHex(); }
export class GeoBuilder {
  constructor() { this.list = []; }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    _gm.compose(_gv.set(x, y, z), _gq.setFromEuler(_ge.set(rx, ry, rz)), _gs.set(sx, sy, sz));
    g.applyMatrix4(_gm);
    const n = g.attributes.position.count; const c = new Float32Array(n * 3);
    if (typeof color === 'function') { // per-triangle colour callback(normal) -> hex
      const nr = g.attributes.normal;
      const nv = new THREE.Vector3();
      for (let i = 0; i < n; i += 3) {
        nv.set(nr.getX(i), nr.getY(i), nr.getZ(i));
        // use geometric face normal (flat)
        const a = new THREE.Vector3().fromBufferAttribute(g.attributes.position, i), bb = new THREE.Vector3().fromBufferAttribute(g.attributes.position, i + 1), cc = new THREE.Vector3().fromBufferAttribute(g.attributes.position, i + 2);
        nv.copy(bb).sub(a).cross(cc.sub(a)).normalize();
        _gc.set(color(nv, a, i / 3));
        for (let k = 0; k < 3; k++) { c[(i + k) * 3] = _gc.r; c[(i + k) * 3 + 1] = _gc.g; c[(i + k) * 3 + 2] = _gc.b; }
      }
    } else {
      _gc.set(color);
      for (let i = 0; i < n; i++) { c[i * 3] = _gc.r; c[i * 3 + 1] = _gc.g; c[i * 3 + 2] = _gc.b; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.list.push(g); return this;
  }
  ell(color, x, y, z, rx, ry, rz, rotY = 0) { return this.add(_UNIT_SPH, color, x, y, z, 0, rotY, 0, rx, ry, rz); }
  sphere(color, x, y, z, r, ws = 8, hs = 6) { return this.add(new THREE.SphereGeometry(r, ws, hs), color, x, y, z); }
  box(color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  cyl(color, x, y, z, rt, rb, h, seg = 8, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg, 1), color, x, y, z, rx, ry, rz); }
  cone(color, x, y, z, r, h, seg = 6, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.ConeGeometry(r, h, seg, 1), color, x, y, z, rx, ry, rz); }
  tube(color, p0, p1, r = 0.02, seg = 5) {
    p0 = new THREE.Vector3().fromArray(p0.toArray ? p0.toArray() : p0); p1 = new THREE.Vector3().fromArray(p1.toArray ? p1.toArray() : p1);
    const d = p1.clone().sub(p0); const len = d.length(); if (len < 1e-5) return this; d.normalize();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
    const m = p0.clone().add(p1).multiplyScalar(0.5);
    return this.cyl(color, m.x, m.y, m.z, r, r, len, seg, e.x, e.y, e.z);
  }
  build() { const g = mergeBufferGeometries(this.list, false); this.list.forEach((x) => x.dispose()); this.list = []; g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}
export function vcMesh(builder, name) { const m = new THREE.Mesh(builder.build(), vcMaterial()); if (name) m.name = name; return m; }

// seeded RNG for repeatable props
export function rng(seed = 1) { let s = (seed | 0) || 1; return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) % 100000) / 100000; }; }
