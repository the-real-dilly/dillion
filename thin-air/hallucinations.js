// THIN AIR - hallucinations.js : original, charming, slightly surreal low-poly visions that only the player sees.
//
// API (contract): HALLUCINATIONS[] = { id, kind:'gag'|'trap'|'lure'|'voice', minHypoxia, scale, sound, desc }
//                 makeHallucination(id, opts) -> Object3D with userData.update(dt, t, viewerPos)
// Every hallucination is drawn with a "ghost" material: soft edge fade (fresnel), a faint scan shimmer, a tiny vertex wobble.
// Gags and voices additionally dissolve as the viewer walks up to them. Traps / lures use a near-invisible tell: the same
// shimmer at ~12% strength, so they look exactly like the real props at a glance.
// Extras: obj.userData.fade (0..1, set by core to fade a vision in/out), obj.userData.id/kind/meta, HALLUCINATION_BY_ID,
//         disposeHallucination(obj), ghostify(obj, amount) (turn any prop group into a ghost; amount 1 = obvious, 0.12 = tell).
// opts: { seed, scale, len (fake-ladder), points (fake-fixed-rope), look (phantom-teammate suit look), pos hint ignored }
// 'sound' values (audio.js plays them spatially at the hallucination's position): phone, piano, beat, hum, voices, radio,
//         arcade, jingle, bell, chime, null.
import * as THREE from 'three';
import { GeoBuilder, vcMaterial, PALETTE, shadeHex, rng, presetLook } from './look.js?v=20261216133009';
import { makeProp, glowSprite, clothMaterial } from './props.js?v=20261216133009';
import { makeClimber, updateClimber } from './climbers.js?v=20261216133009';

export const HALLUCINATIONS = [
  { id: 'pickle-lounge', kind: 'gag', minHypoxia: 0.18, scale: 1.0, sound: 'chime', desc: 'A giant pickle lounging in a deckchair under a beach umbrella, sipping cocoa.' },
  { id: 'phone-box', kind: 'gag', minHypoxia: 0.22, scale: 1.0, sound: 'phone', desc: 'A ringing red phone box, standing in the snow as if nothing is odd.' },
  { id: 'hotdog-cart', kind: 'gag', minHypoxia: 0.28, scale: 1.0, sound: 'jingle', desc: 'A steaming hot-dog cart with no vendor in sight.' },
  { id: 'flamingo-float', kind: 'gag', minHypoxia: 0.18, scale: 1.0, sound: null, desc: 'An inflatable flamingo pool float, bobbing on a sea of snow.' },
  { id: 'grand-piano', kind: 'gag', minHypoxia: 0.34, scale: 1.0, sound: 'piano', desc: 'A grand piano playing itself, very seriously.' },
  { id: 'knitting-granny', kind: 'gag', minHypoxia: 0.30, scale: 1.0, sound: 'hum', desc: 'A granny knitting in a rocking chair who waves at you as you pass.' },
  { id: 'vending-air', kind: 'gag', minHypoxia: 0.32, scale: 1.0, sound: 'chime', desc: 'A vending machine selling nothing but tins of AIR.' },
  { id: 'arcade-cabinet', kind: 'gag', minHypoxia: 0.36, scale: 1.0, sound: 'arcade', desc: 'A glowing arcade cabinet with a game that has no end.' },
  { id: 'snowman-dj', kind: 'gag', minHypoxia: 0.40, scale: 1.0, sound: 'beat', desc: 'A snowman DJ booth with a very good light show.' },
  { id: 'penguin-waiter', kind: 'gag', minHypoxia: 0.24, scale: 1.0, sound: null, desc: 'A penguin waiter with a tray of cocoa, standing perfectly at attention.' },
  { id: 'snow-lighthouse', kind: 'gag', minHypoxia: 0.38, scale: 1.0, sound: 'bell', desc: 'A striped lighthouse, miles from any sea, sweeping its beam over the drifts.' },
  { id: 'picnic-blanket', kind: 'gag', minHypoxia: 0.20, scale: 1.0, sound: null, desc: 'A sunlit picnic blanket with a basket, laid out and waiting.' },
  { id: 'goldfish-bowl', kind: 'gag', minHypoxia: 0.28, scale: 1.0, sound: 'chime', desc: 'A goldfish bowl floating at head height, its fish quite unbothered.' },
  { id: 'camel', kind: 'gag', minHypoxia: 0.34, scale: 1.0, sound: null, desc: 'A camel in a woolly scarf, politely chewing.' },
  { id: 'front-door', kind: 'gag', minHypoxia: 0.42, scale: 1.0, sound: 'hum', desc: 'A front door standing alone, ajar, with warm light behind it.' },
  { id: 'duck-bathtub', kind: 'gag', minHypoxia: 0.36, scale: 1.0, sound: null, desc: 'A giant rubber duck in a claw-foot bathtub, bubbling gently.' },
  { id: 'tethered-balloon', kind: 'gag', minHypoxia: 0.44, scale: 1.0, sound: null, desc: 'A striped hot-air balloon tied to a rock, waiting for passengers.' },
  { id: 'whisper-wisp', kind: 'voice', minHypoxia: 0.30, scale: 1.0, sound: 'voices', desc: 'A drifting wisp of glitter that whispers your name.' },
  { id: 'lost-radio', kind: 'voice', minHypoxia: 0.34, scale: 1.0, sound: 'radio', desc: 'A small orange radio crackling with a voice calling you by name.' },
  { id: 'fake-ladder', kind: 'trap', minHypoxia: 0.18, scale: 1.0, sound: null, desc: 'A ladder bridging a crevasse that is not really there.' },
  { id: 'fake-fixed-rope', kind: 'trap', minHypoxia: 0.26, scale: 1.0, sound: null, desc: 'A fixed rope up the wall that leads nowhere.' },
  { id: 'fake-o2-cache', kind: 'lure', minHypoxia: 0.28, scale: 1.0, sound: null, desc: 'A cache of oxygen bottles, flags flying, that is not quite there.' },
  { id: 'phantom-teammate', kind: 'lure', minHypoxia: 0.32, scale: 1.0, sound: null, desc: 'A teammate waving from a ledge off-route; the real ones are behind you.' },
  { id: 'false-summit-flag', kind: 'trap', minHypoxia: 0.42, scale: 1.0, sound: 'chime', desc: 'A summit flag on a ridge that is not the summit.' },
  { id: 'fake-tent-lights', kind: 'lure', minHypoxia: 0.34, scale: 1.0, sound: null, desc: 'Camp tents glowing warmly in a place where no camp stands.' }
];
export const HALLUCINATION_BY_ID = Object.fromEntries(HALLUCINATIONS.map((h) => [h.id, h]));

const TAU = Math.PI * 2;
const STEEL = 0xaab6c8, INK = 0x1a2236, WHITE = 0xf4f9ff;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const GT = { value: 0 };

// ------------------------------------------------------------------------------------------------ ghost material
function ghostFrom(mat, amt) {
  const m = mat.clone(); const orig = mat.onBeforeCompile; const baseKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  m.transparent = true; m.depthWrite = true;
  const U = { uAmt: { value: amt }, uFade: { value: 1 } };
  m.userData.ghostU = U;
  m.onBeforeCompile = (sh, r) => {
    if (orig) orig.call(m, sh, r);
    sh.uniforms.uGT = GT; sh.uniforms.uAmt = U.uAmt; sh.uniforms.uFade = U.uFade;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uGT; uniform float uAmt; varying vec3 vGw;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.x += sin(uGT*1.7 + position.y*4.0) * 0.016 * uAmt; transformed.z += cos(uGT*1.3 + position.y*3.1 + position.x) * 0.016 * uAmt;
        vGw = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGT; uniform float uAmt; uniform float uFade; varying vec3 vGw;')
      .replace('#include <output_fragment>', `#include <output_fragment>
        float gRim = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float gSh = sin(vGw.y*22.0 - uGT*2.6 + vGw.x*1.5) * 0.5 + 0.5;
        gl_FragColor.rgb += (vec3(0.04,0.10,0.22) * gSh + vec3(0.10,0.24,0.46) * gRim) * uAmt * 0.7;
        gl_FragColor.a *= uFade * mix(1.0, 0.35 + 0.65*(1.0 - smoothstep(0.35, 1.0, gRim)), clamp(uAmt, 0.0, 1.0)) * mix(1.0, 0.82 + 0.18*gSh, uAmt);`);
  };
  m.customProgramCacheKey = () => 'ta-ghost-' + baseKey;
  return m;
}

export function ghostify(root, amt = 1) {
  const mats = root.userData.ghostMats || (root.userData.ghostMats = []);
  const fades = root.userData.fadeMats || (root.userData.fadeMats = []);
  root.traverse((c) => {
    if (!c.isMesh && !c.isPoints && !c.isSprite) return;
    const base = c.material;
    if (!base) return;
    if (c.isSprite || c.userData.userMat) {
      base.transparent = true;
      fades.push({ mat: base, baseOp: base.opacity != null ? base.opacity : 1 });
      return;
    }
    if (base === vcMaterial() || base === clothMaterial() || (base && base.isMeshStandardMaterial)) {
      const g = ghostFrom(base, amt); c.material = g; mats.push(g);
    }
  });
  return root;
}

// ------------------------------------------------------------------------------------------------ small helpers
const mesh = (b) => new THREE.Mesh(b.build(), vcMaterial());
function glass(geo, color = 0xbfe8ff, opacity = 0.28) {
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.1, metalness: 0.2, depthWrite: false, flatShading: true }));
  m.userData.userMat = true; return m;
}
function basicMesh(geo, color, opacity = 1, additive = false) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !additive }));
  m.userData.userMat = true; return m;
}
const GLYPHS = { A: ['010', '101', '111', '101', '101'], I: ['111', '010', '010', '010', '111'], R: ['110', '101', '110', '101', '101'] };
function pixelText(b, text, cx, cy, z, px, color) {
  const w = text.length * 4 - 1; let x0 = cx - (w * px) / 2;
  for (const ch of text) {
    const gl = GLYPHS[ch]; if (gl) for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (gl[r][c] === '1') b.box(color, x0 + c * px + px / 2, cy + (2 - r) * px, z, px * 0.95, px * 0.95, px * 0.4);
    x0 += 4 * px;
  }
}
function puffs(g, n, size, x, y, z, rise = 0.7, color = 0xffffff, op = 0.4) {
  const arr = []; for (let i = 0; i < n; i++) { const s = glowSprite(size, color, 0); s.material.blending = THREE.NormalBlending; s.userData.userMat = true; s.position.set(x, y, z); g.add(s); arr.push(s); }
  return (t, speed = 0.4) => arr.forEach((s, i) => { const k = ((t * speed + i / n) % 1); s.position.set(x + Math.sin(k * 6 + i * 2) * 0.07 * size * 3, y + k * rise, z); s.scale.setScalar(size * (0.5 + k)); s.material.opacity = (1 - k) * op * Math.min(1, k * 6); });
}
function node(name, kind) { const g = new THREE.Group(); g.name = 'hall-' + name; return g; }
const stripe = (i, a, b) => (i % 2 ? a : b);

// ------------------------------------------------------------------------------------------------ builders (one per id)
const BUILD = {};

BUILD['pickle-lounge'] = () => {
  const g = node(); const b = new GeoBuilder();
  // deckchair
  const wood = 0xc98d4f;
  for (const s of [-1, 1]) { b.box(wood, s * 0.42, 0.45, 0.0, 0.06, 0.06, 1.5, -0.45); b.box(wood, s * 0.42, 0.28, 0.45, 0.06, 0.6, 0.06, 0, 0, 0.0); b.box(wood, s * 0.42, 0.35, -0.55, 0.06, 0.7, 0.06, 0.4); }
  for (let i = 0; i < 9; i++) { const t = i / 8; b.box(stripe(i, 0x14c8b4, WHITE), 0, 0.2 + t * 0.62, 0.55 - t * 1.0, 0.8, 0.045, 0.14, -0.45); }
  // pickle
  const pg = new THREE.Group(); pg.position.set(0, 0.7, -0.1); pg.rotation.x = -0.45;
  const pb = new GeoBuilder();
  pb.cyl(0x5ab53b, 0, 0.55, 0, 0.3, 0.3, 0.9, 8); pb.ell(0x5ab53b, 0, 1.0, 0, 0.3, 0.2, 0.3); pb.ell(0x4aa030, 0, 0.1, 0, 0.3, 0.2, 0.3);
  for (let i = 0; i < 14; i++) { const a = i * 2.4, y = 0.2 + (i % 7) * 0.12; pb.sphere(0x3f8f28, Math.sin(a) * 0.29, y + 0.1, Math.cos(a) * 0.29 - 0.0, 0.04, 4, 3); }
  pb.box(INK, 0, 0.85, 0.28, 0.5, 0.11, 0.05); pb.box(0x7ae0ff, -0.12, 0.85, 0.3, 0.17, 0.08, 0.02); pb.box(0x7ae0ff, 0.12, 0.85, 0.3, 0.17, 0.08, 0.02); // shades
  pb.box(0x2d6b1c, 0, 0.7, 0.3, 0.2, 0.04, 0.04);  // smile
  pb.cyl(0x5ab53b, -0.34, 0.55, 0.12, 0.05, 0.05, 0.5, 5, 0.9, 0, 0.3); pb.cyl(0x5ab53b, 0.34, 0.55, 0.12, 0.05, 0.05, 0.5, 5, 0.9, 0, -0.3);
  pb.cyl(0x5ab53b, -0.1, -0.05, 0, 0.07, 0.07, 0.5, 5, 0, 0, 0.1); pb.cyl(0x5ab53b, 0.1, -0.05, 0, 0.07, 0.07, 0.5, 5, 0, 0, -0.1);
  pb.cyl(0xff6f61, 0.3, 0.42, 0.45, 0.07, 0.06, 0.12, 6);  // mug in hand
  pg.add(mesh(pb)); g.add(pg); g.add(mesh(b));
  // umbrella
  const ub = new GeoBuilder(); ub.cyl(STEEL, 0.9, 1.15, -0.4, 0.025, 0.025, 2.3, 5, 0, 0, -0.06);
  for (let i = 0; i < 8; i++) ub.add(new THREE.ConeGeometry(1.15, 0.45, 1, 1, true, (i * TAU) / 8, TAU / 8), stripe(i, 0xff4a5a, WHITE), 0.82, 2.25, -0.4);
  ub.sphere(PALETTE.sunflower, 0.82, 2.5, -0.4, 0.06, 4, 3); g.add(mesh(ub));
  const up = puffs(g, 3, 0.3, 0.3, 1.25, 0.28, 0.5);
  g.userData.update = (dt, t) => { pg.rotation.x = -0.45 + Math.sin(t * 0.8) * 0.03; up(t); };
  return g;
};

BUILD['phone-box'] = () => {
  const g = node(); const b = new GeoBuilder(), red = 0xe5242f;
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) b.box(red, x, 1.15, z, 0.1, 2.3, 0.1);
  b.box(red, 0, 0.1, 0, 1.0, 0.2, 1.0); b.box(red, 0, 2.3, 0, 1.08, 0.14, 1.08); b.box(shadeHex(red, 0.8), 0, 2.45, 0, 0.9, 0.16, 0.9); b.box(WHITE, 0, 2.2, 0.55, 0.7, 0.14, 0.02);
  b.box(red, 0, 0.55, 0.45, 0.9, 0.1, 0.06); b.box(red, 0, 1.0, 0.45, 0.9, 0.06, 0.06); b.box(red, 0, 1.45, 0.45, 0.9, 0.06, 0.06); b.box(red, 0, 1.9, 0.45, 0.9, 0.06, 0.06);
  for (const s of [-1, 1]) { b.box(red, s * 0.45, 0.55, 0, 0.06, 0.1, 0.9); b.box(red, 0, 0.55, -0.45 * s, 0.9, 0.1, 0.06); }
  b.box(0xfff0b8, 0, 1.6, -0.4, 0.8, 1.2, 0.04);                       // warm back wall light
  b.box(INK, 0, 1.05, -0.3, 0.3, 0.45, 0.12); b.cyl(0xffd21f, 0, 1.18, -0.3, 0.07, 0.07, 0.12, 6, Math.PI / 2); // phone body + dial
  const hand = new GeoBuilder(); hand.box(INK, 0, 0, 0, 0.1, 0.34, 0.08); hand.sphere(INK, 0, 0.19, 0, 0.07, 5, 4); hand.sphere(INK, 0, -0.19, 0, 0.07, 5, 4);
  const hm = mesh(hand); hm.position.set(-0.17, 1.35, -0.28); g.add(hm);
  g.add(mesh(b));
  const gl = glowSprite(2.4, 0xffe3a0, 0.4); gl.position.set(0, 1.4, 0.2); gl.userData.userMat = true; g.add(gl);
  g.userData.update = (dt, t) => { const ring = Math.sin(t * 1.3) > 0.2; g.rotation.z = ring ? Math.sin(t * 60) * 0.008 : 0; hm.rotation.z = ring ? Math.sin(t * 50) * 0.08 : 0; gl.material.opacity = ring ? 0.6 + Math.sin(t * 20) * 0.2 : 0.35; };
  return g;
};

BUILD['hotdog-cart'] = () => {
  const g = node(); const b = new GeoBuilder();
  b.box(0xffd21f, 0, 0.85, 0, 1.6, 0.8, 0.9); b.box(0xe5242f, 0, 0.42, 0, 1.64, 0.1, 0.94); b.box(0xffe9a0, 0, 1.28, 0, 1.64, 0.08, 0.94);
  b.box(0xc79a5b, 0, 1.31, 0.1, 1.2, 0.08, 0.5);
  for (let i = 0; i < 5; i++) { b.cyl(0xe86a3a, -0.4 + i * 0.2, 1.4, 0.1, 0.05, 0.05, 0.4, 5, 0, 0, Math.PI / 2 * 0 + 1.57); b.cyl(0xf2c58a, -0.4 + i * 0.2, 1.36, 0.1, 0.06, 0.06, 0.36, 5, 0, 0, 1.57); }
  for (const s of [-1, 1]) { b.cyl(INK, s * 0.55, 0.3, 0.5, 0.3, 0.3, 0.12, 8, 0, 0, 1.57); b.cyl(STEEL, s * 0.55, 0.3, 0.5, 0.1, 0.1, 0.14, 6, 0, 0, 1.57); }
  b.tube(STEEL, V3(-0.8, 0.7, 0), V3(-1.4, 0.55, 0), 0.025);               // handle
  b.tube(STEEL, V3(-1.4, 0.55, 0), V3(-1.4, 0.2, 0), 0.025);
  b.cyl(STEEL, -0.7, 1.8, -0.3, 0.07, 0.07, 0.7, 6); b.cyl(0xe5242f, 0.0, 1.35, -0.38, 0.16, 0.16, 0.2, 7);  // chimney & pot
  b.cyl(STEEL, 0.75, 1.75, -0.35, 0.03, 0.03, 1.0, 5);
  for (let i = 0; i < 8; i++) b.add(new THREE.ConeGeometry(1.1, 0.4, 1, 1, true, (i * TAU) / 8, TAU / 8), stripe(i, 0xe5242f, WHITE), 0.1, 2.3, 0.05);
  g.add(mesh(b));
  const up = puffs(g, 5, 0.4, -0.7, 2.1, -0.3, 1.0), up2 = puffs(g, 3, 0.35, 0.0, 1.5, -0.38, 0.9);
  g.userData.update = (dt, t) => { up(t, 0.35); up2(t, 0.5); };
  return g;
};

BUILD['flamingo-float'] = () => {
  const g = node(); const b = new GeoBuilder(), pink = 0xff6fa5;
  b.add(new THREE.TorusGeometry(0.75, 0.28, 6, 10), pink, 0, 0.3, 0, Math.PI / 2, 0, 0, 1, 1, 0.9);
  b.ell(0xff8fbd, 0, 0.3, 0.1, 0.5, 0.25, 0.55);
  const nk = [V3(0, 0.45, -0.55), V3(0, 0.9, -0.7), V3(0, 1.35, -0.62), V3(0, 1.7, -0.5), V3(0, 1.85, -0.32)];
  for (let i = 0; i < nk.length - 1; i++) b.tube(pink, nk[i], nk[i + 1], 0.12 - i * 0.012, 6);
  b.sphere(pink, 0, 1.88, -0.3, 0.17, 6, 5); b.cone(PALETTE.orange, 0, 1.82, -0.1, 0.07, 0.34, 5, Math.PI / 2 + 0.3); b.box(INK, 0, 1.82, -0.15, 0.1, 0.05, 0.04);
  b.sphere(WHITE, 0.1, 1.93, -0.3, 0.04, 4, 3); b.sphere(WHITE, -0.1, 1.93, -0.3, 0.04, 4, 3); b.sphere(INK, 0.115, 1.93, -0.27, 0.02, 3, 3); b.sphere(INK, -0.115, 1.93, -0.27, 0.02, 3, 3);
  b.tube(shadeHex(pink, 0.8), V3(0.55, 0.45, 0.4), V3(0.9, 0.55, 0.75), 0.05); b.tube(shadeHex(pink, 0.8), V3(-0.55, 0.45, 0.4), V3(-0.9, 0.55, 0.75), 0.05);
  g.add(mesh(b));
  g.userData.update = (dt, t) => { g.position.y = Math.sin(t * 1.2) * 0.04; g.rotation.z = Math.sin(t * 0.9) * 0.03; };
  return g;
};

BUILD['grand-piano'] = () => {
  const g = node(); const b = new GeoBuilder(), blk = 0x1b1e2c;
  b.add(new THREE.CylinderGeometry(1, 1, 0.3, 8, 1), blk, 0.2, 1.0, 0.8, 0, 0, 0, 0.7, 1, 1.2);  // body (rounded)
  b.box(blk, 0.0, 1.0, -0.2, 1.4, 0.3, 1.6);
  b.box(shadeHex(blk, 1.6), -0.3, 1.5, 0.4, 1.5, 0.05, 1.8, 0.0, 0, 0.8); // propped lid
  b.cyl(STEEL, 0.55, 1.35, 0.4, 0.02, 0.02, 0.6, 4);
  for (const [x, z] of [[-0.55, 0.1], [0.55, 0.1], [0.0, 1.45]]) b.cyl(shadeHex(blk, 1.5), x, 0.42, z, 0.06, 0.08, 0.85, 5);
  b.box(blk, 0, 1.2, -1.0, 1.5, 0.2, 0.3);
  b.box(0xf6f1e4, 0, 1.18, -1.1, 1.4, 0.06, 0.4);                   // keyboard base
  b.box(0x8a3bd6, 0, 0.85, -1.4, 0.7, 0.12, 0.45); b.box(0xc79a5b, -0.25, 0.4, -1.55, 0.06, 0.8, 0.06); b.box(0xc79a5b, 0.25, 0.4, -1.55, 0.06, 0.8, 0.06); b.box(0xc79a5b, 0, 0.8, -1.4, 0.8, 0.1, 0.5);
  for (let i = 0; i < 6; i++) b.box(blk, -0.55 + i * 0.22, 1.24, -1.18, 0.1, 0.05, 0.22);
  g.add(mesh(b));
  const keys = []; for (let i = 0; i < 7; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.38), vcMaterial()); k.userData.userMat = false; const c = new Float32Array(24 * 3).fill(0.9); k.geometry = k.geometry.toNonIndexed(); k.geometry.deleteAttribute('uv'); k.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(k.geometry.attributes.position.count * 3).fill(0.95), 3)); k.position.set(-0.6 + i * 0.2, 1.22, -1.1); g.add(k); keys.push(k); }
  const notes = puffs(g, 4, 0.22, 0.3, 1.9, 0.2, 1.2, 0xffd21f, 0.7);
  g.userData.update = (dt, t) => { keys.forEach((k, i) => { k.position.y = 1.22 - Math.max(0, Math.sin(t * 5.3 + i * 1.7 * Math.sin(i + 1))) * 0.025; }); notes(t, 0.5); };
  return g;
};

BUILD['knitting-granny'] = () => {
  const g = node(); const b = new GeoBuilder(); const wood = 0xb8793e;
  for (const s of [-1, 1]) { b.add(new THREE.TorusGeometry(0.75, 0.035, 4, 10, Math.PI * 0.55), wood, s * 0.38, 0.28, 0, 0, Math.PI / 2, Math.PI * 0.725, 1, 1, 1); b.box(wood, s * 0.38, 0.55, 0.0, 0.05, 0.05, 0.7); b.box(wood, s * 0.38, 0.95, 0.38, 0.05, 0.7, 0.05, -0.2); b.box(wood, s * 0.38, 0.65, -0.3, 0.05, 0.35, 0.05); }
  b.box(0xe6208f, 0, 0.58, 0, 0.8, 0.1, 0.72); b.box(0xe6208f, 0, 1.0, 0.4, 0.8, 0.7, 0.08, -0.2); b.box(wood, 0, 0.78, 0.38, 0.8, 0.05, 0.05);
  // granny
  b.ell(0x7a4ff0, 0, 0.95, 0.05, 0.3, 0.38, 0.28); b.ell(0xfff1d6, 0, 0.65, -0.05, 0.3, 0.1, 0.3); b.cyl(0x5a3bb0, 0, 0.62, -0.25, 0.3, 0.3, 0.1, 6, 0.0);
  b.ell(0xffd9bd, 0, 1.42, 0.02, 0.18, 0.2, 0.18); b.sphere(0xf4f4f8, 0, 1.64, 0.1, 0.12, 6, 4); b.ell(0xf4f4f8, 0, 1.5, 0.12, 0.2, 0.17, 0.12);
  b.box(INK, -0.07, 1.44, -0.16, 0.1, 0.07, 0.02); b.box(INK, 0.07, 1.44, -0.16, 0.1, 0.07, 0.02); b.box(0xffb7c4, 0, 1.36, -0.17, 0.04, 0.02, 0.02);
  b.sphere(0xff6f61, 0.0, 0.7, -0.45, 0.14, 6, 5); b.cyl(STEEL, 0.1, 0.9, -0.36, 0.015, 0.015, 0.5, 4, 0.5, 0, 0.5); b.cyl(STEEL, -0.1, 0.9, -0.36, 0.015, 0.015, 0.5, 4, 0.5, 0, -0.5);
  b.add(new THREE.TorusKnotGeometry(0.08, 0.03, 20, 4), 0xff6f61, 0.0, 0.3, -0.55);
  const rock = new THREE.Group(); rock.add(mesh(b)); rock.rotation.y = Math.PI; g.add(rock);
  const arm = new GeoBuilder(); arm.cyl(0x7a4ff0, 0, -0.18, 0, 0.065, 0.06, 0.4, 5); arm.sphere(0xffd9bd, 0, -0.42, 0, 0.07, 5, 4);
  const am = mesh(arm); am.position.set(-0.3, 1.15, -0.05); rock.add(am);
  g.userData.update = (dt, t) => { rock.rotation.x = Math.sin(t * 1.4) * 0.1;  const w = Math.max(0, Math.sin(t * 0.5)); am.rotation.z = -0.4 - w * (1.2 + Math.sin(t * 8) * 0.25); am.rotation.x = 0; };
  return g;
};

BUILD['vending-air'] = () => {
  const g = node(); const b = new GeoBuilder();
  b.box(0x2754e8, 0, 1.1, 0, 1.1, 2.2, 0.8); b.box(shadeHex(0x2754e8, 0.7), 0, 2.2, 0, 1.2, 0.1, 0.9);
  b.box(0xf4f9ff, -0.14, 1.3, 0.405, 0.78, 1.3, 0.02);                       // pale glass backing
  const cols = [0x14c8b4, 0xffd21f, 0xe6208f, 0xff6a1f, 0x9ae62b];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { b.cyl(cols[(r + c) % 5], -0.4 + c * 0.2, 0.85 + r * 0.32, 0.42, 0.07, 0.07, 0.2, 6); b.box(WHITE, -0.4 + c * 0.2, 0.85 + r * 0.32, 0.49, 0.06, 0.07, 0.01); }
  b.box(0x10162a, 0.45, 1.2, 0.41, 0.2, 0.9, 0.04);                          // keypad panel
  for (let i = 0; i < 6; i++) b.box(i % 2 ? 0xffd21f : 0xff6a1f, 0.45, 0.95 + i * 0.1, 0.44, 0.1, 0.05, 0.02);
  b.box(INK, 0.45, 0.65, 0.42, 0.14, 0.03, 0.04);
  b.box(INK, -0.1, 0.4, 0.4, 0.8, 0.2, 0.06);                                 // tray
  b.box(0x10162a, 0, 1.95, 0.41, 0.95, 0.3, 0.04); pixelText(b, 'AIR', 0, 1.82, 0.45, 0.065, 0xffd21f);
  g.add(mesh(b));
  const gl = glowSprite(2.6, 0xaee3ff, 0.35); gl.position.set(0, 1.3, 0.6); gl.userData.userMat = true; g.add(gl);
  g.userData.update = (dt, t) => { gl.material.opacity = 0.4 + Math.sin(t * 6) * 0.05 + (Math.sin(t * 0.7) > 0.95 ? 0.2 : 0); };
  return g;
};

BUILD['arcade-cabinet'] = () => {
  const g = node(); const b = new GeoBuilder(), c = 0x7a4ff0;
  b.box(c, 0, 0.8, 0, 0.9, 1.6, 0.7); b.box(shadeHex(c, 0.7), 0, 1.7, -0.05, 0.9, 0.5, 0.6); b.box(shadeHex(c, 1.2), 0, 0.85, 0.45, 0.9, 0.3, 0.3, -0.3);
  b.box(INK, 0, 1.12, 0.38, 0.75, 0.55, 0.08, -0.25);
  b.cyl(STEEL, -0.2, 0.98, 0.6, 0.015, 0.015, 0.2, 4); b.sphere(0xe5242f, -0.2, 1.1, 0.6, 0.05, 5, 4);
  for (const [x, col] of [[0.05, 0xffd21f], [0.2, 0x14c8b4], [0.35, 0xe6208f]]) b.cyl(col, x, 0.99, 0.6, 0.04, 0.04, 0.03, 6);
  b.box(0xffd21f, 0, 1.78, 0.26, 0.8, 0.28, 0.03);
  b.box(0xe5242f, 0.45, 0.8, 0, 0.04, 1.4, 0.4); b.box(0x14c8b4, -0.45, 0.8, 0, 0.04, 1.4, 0.4);
  g.add(mesh(b));
  const scr = basicMesh(new THREE.PlaneGeometry(0.68, 0.48), 0x33ddff); scr.position.set(0, 1.15, 0.425); scr.rotation.x = -0.25; g.add(scr);
  const gl = glowSprite(2.4, 0x66e6ff, 0.4); gl.position.set(0, 1.2, 0.8); gl.userData.userMat = true; g.add(gl);
  g.userData.update = (dt, t) => { const h = (t * 0.3) % 1; scr.material.color.setHSL(h, 0.9, 0.55); gl.material.color.setHSL(h, 0.9, 0.6); gl.material.opacity = 0.45 + Math.sin(t * 12) * 0.08; };
  return g;
};

BUILD['snowman-dj'] = () => {
  const g = node(); const b = new GeoBuilder();
  b.sphere(WHITE, 0, 0.55, -0.3, 0.55, 8, 6); b.sphere(WHITE, 0, 1.3, -0.3, 0.4, 8, 6); b.sphere(WHITE, 0, 1.85, -0.3, 0.29, 8, 6);
  b.cone(PALETTE.orange, 0, 1.85, 0.1, 0.05, 0.3, 5, Math.PI / 2); b.sphere(INK, -0.1, 1.92, -0.04, 0.03, 4, 3); b.sphere(INK, 0.1, 1.92, -0.04, 0.03, 4, 3);
  for (let i = 0; i < 4; i++) b.sphere(INK, 0, 1.45 - i * 0.14, 0.09, 0.03, 4, 3);
  b.add(new THREE.TorusGeometry(0.3, 0.03, 4, 8, Math.PI), 0xe6208f, 0, 1.97, -0.3, 0, 0, 0); b.cyl(0xe6208f, -0.3, 1.9, -0.3, 0.09, 0.09, 0.08, 6, 0, 0, 1.57); b.cyl(0xe6208f, 0.3, 1.9, -0.3, 0.09, 0.09, 0.08, 6, 0, 0, 1.57);
  b.add(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 8), PALETTE.sunflower, 0, 1.58, -0.3, 0, 0, 0, 1, 1, 1);           // scarf
  b.tube(0x6b4a2a, V3(-0.3, 1.3, -0.3), V3(-0.75, 1.55, -0.3), 0.03); b.tube(0x6b4a2a, V3(0.3, 1.3, -0.3), V3(0.75, 1.55, -0.3), 0.03);
  b.box(0x1b1e2c, 0, 0.62, 0.45, 2.0, 0.12, 0.9); b.box(0x2a2f48, 0, 0.3, 0.45, 1.9, 0.6, 0.8);
  for (const s of [-1, 1]) { b.cyl(0x10162a, s * 0.5, 0.7, 0.45, 0.28, 0.28, 0.04, 10); b.cyl(PALETTE.sunflower, s * 0.5, 0.73, 0.45, 0.04, 0.04, 0.03, 5); }
  for (const s of [-1, 1]) { b.box(0x1b1e2c, s * 1.5, 0.6, 0.2, 0.7, 1.2, 0.6); b.cyl(0x3a4a7c, s * 1.5, 0.85, 0.52, 0.22, 0.22, 0.05, 8, Math.PI / 2); b.cyl(0x3a4a7c, s * 1.5, 0.4, 0.52, 0.16, 0.16, 0.05, 8, Math.PI / 2); }
  b.tube(STEEL, V3(-1.2, 0, -0.6), V3(-1.2, 2.4, -0.6), 0.03); b.tube(STEEL, V3(1.2, 0, -0.6), V3(1.2, 2.4, -0.6), 0.03); b.tube(STEEL, V3(-1.2, 2.4, -0.6), V3(1.2, 2.4, -0.6), 0.03);
  g.add(mesh(b));
  const spots = []; for (let i = 0; i < 4; i++) { const s = basicMesh(new THREE.SphereGeometry(0.09, 6, 5), 0xffffff); s.position.set(-0.9 + i * 0.6, 2.35, -0.55); g.add(s); spots.push(s); }
  const beams = []; for (let i = 0; i < 3; i++) { const cone = basicMesh(new THREE.ConeGeometry(0.5, 3, 8, 1, true), 0xffffff, 0.12, true); cone.position.set(-0.6 + i * 0.6, 1.5, -0.2); g.add(cone); beams.push(cone); }
  g.userData.update = (dt, t) => { spots.forEach((s, i) => s.material.color.setHSL((t * 0.5 + i * 0.25) % 1, 1, 0.6)); beams.forEach((c, i) => { c.material.color.setHSL((t * 0.5 + i * 0.33) % 1, 1, 0.6); c.rotation.z = Math.sin(t * 2 + i * 2) * 0.5; c.rotation.x = Math.cos(t * 1.7 + i) * 0.3; }); g.position.y = Math.max(0, Math.sin(t * 8.4)) * 0.01; };
  return g;
};

BUILD['penguin-waiter'] = () => {
  const g = node(); const b = new GeoBuilder();
  b.ell(0x1b1e2c, 0, 0.62, 0, 0.32, 0.55, 0.28); b.ell(WHITE, 0, 0.58, 0.07, 0.24, 0.45, 0.22); b.sphere(0x1b1e2c, 0, 1.28, 0.0, 0.2, 7, 5);
  b.cone(PALETTE.orange, 0, 1.25, 0.2, 0.06, 0.18, 4, Math.PI / 2); b.sphere(WHITE, -0.07, 1.33, 0.14, 0.045, 4, 3); b.sphere(WHITE, 0.07, 1.33, 0.14, 0.045, 4, 3); b.sphere(INK, 0.07, 1.33, 0.17, 0.02, 3, 3); b.sphere(INK, -0.07, 1.33, 0.17, 0.02, 3, 3);
  b.box(0xe6208f, 0, 1.08, 0.18, 0.2, 0.07, 0.03); b.box(0xe6208f, 0.0, 1.08, 0.2, 0.05, 0.05, 0.03);
  for (const s of [-1, 1]) { b.box(PALETTE.orange, s * 0.12, 0.04, 0.12, 0.14, 0.05, 0.22); b.ell(0x1b1e2c, s * 0.34, 0.75, 0, 0.06, 0.28, 0.1, 0); }
  b.cyl(STEEL, 0.4, 0.98, 0.3, 0.3, 0.3, 0.03, 10); b.cyl(0xff6f61, 0.3, 1.08, 0.3, 0.06, 0.05, 0.1, 6); b.cyl(0x14c8b4, 0.5, 1.08, 0.35, 0.06, 0.05, 0.1, 6); b.cyl(0xffd21f, 0.42, 1.08, 0.2, 0.06, 0.05, 0.1, 6);
  b.cyl(0x1b1e2c, 0, 1.46, 0, 0.0, 0.0, 0.0, 3);
  g.add(mesh(b));
  const up = puffs(g, 3, 0.22, 0.4, 1.12, 0.3, 0.4);
  g.userData.update = (dt, t) => { g.rotation.z = Math.sin(t * 1.5) * 0.015; g.position.y = Math.abs(Math.sin(t * 1.5)) * 0.01; up(t, 0.3); };
  return g;
};

BUILD['snow-lighthouse'] = () => {
  const g = node(); const b = new GeoBuilder(); let y = 0.9;
  for (let i = 0; i < 6; i++) { const r0 = 0.9 - i * 0.09, r1 = 0.9 - (i + 1) * 0.09; b.cyl(stripe(i, 0xe5242f, WHITE), 0, y + 0.5, 0, r1, r0, 1.0, 10); y += 1.0; }
  b.cyl(INK, 0, 0.45, 0, 1.15, 1.3, 0.9, 8); b.cyl(0x3a4660, 0, 0.12, 0, 1.6, 1.8, 0.25, 8);
  b.cyl(0x10162a, 0, y + 0.1, 0, 0.85, 0.85, 0.12, 10); b.cyl(STEEL, 0, y + 0.35, 0, 0.84, 0.84, 0.06, 10);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; b.box(STEEL, Math.cos(a) * 0.82, y + 0.28, Math.sin(a) * 0.82, 0.04, 0.35, 0.04); }
  b.cyl(0xe5242f, 0, y + 1.08, 0, 0.4, 0.55, 0.8, 8, 0, 0, 0); b.cone(0xe5242f, 0, y + 1.7, 0, 0.7, 0.6, 8); b.sphere(PALETTE.sunflower, 0, y + 2.05, 0, 0.1, 5, 4);
  b.box(0x1b1e2c, 0, 0.9, 0.9, 0.35, 0.6, 0.05);
  g.add(mesh(b));
  const lamp = basicMesh(new THREE.CylinderGeometry(0.42, 0.42, 0.75, 10), 0xfff0b0); lamp.position.y = y + 0.72; g.add(lamp);
  const beamGeo = new THREE.ConeGeometry(1.2, 14, 12, 1, true); beamGeo.translate(0, -7, 0); beamGeo.rotateZ(Math.PI / 2);
  const beam = basicMesh(beamGeo, 0xfff0b0, 0.16, true); beam.position.y = y + 0.72; g.add(beam);
  g.userData.update = (dt, t) => { beam.rotation.y = t * 0.9; };
  g.userData.height = y + 2.1;
  return g;
};

BUILD['picnic-blanket'] = () => {
  const g = node(); const b = new GeoBuilder();
  for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) b.box((i + j) % 2 ? 0xff6f61 : WHITE, -1.2 + i * 0.4 + 0.2, 0.02, -1.4 + j * 0.4 + 0.2, 0.4, 0.03, 0.4);
  b.box(0xc79a5b, -0.4, 0.2, -0.3, 0.7, 0.3, 0.5); b.add(new THREE.TorusGeometry(0.28, 0.03, 4, 8, Math.PI), 0x8a5a2b, -0.4, 0.35, -0.3, 0, 0, 0); b.box(0xe6208f, -0.4, 0.37, -0.3, 0.72, 0.04, 0.52, 0, 0, 0.0);
  for (let i = 0; i < 3; i++) { b.box(0xf2c58a, 0.4 + i * 0.05, 0.06 + i * 0.05, 0.3, 0.28, 0.05, 0.22); b.box(0x7fbf3f, 0.4 + i * 0.05, 0.085 + i * 0.05, 0.3, 0.26, 0.012, 0.2); }
  b.sphere(0xe5242f, 0.7, 0.12, -0.5, 0.08, 6, 4); b.cyl(0x14c8b4, 0.2, 0.18, -0.6, 0.07, 0.07, 0.3, 6); b.cyl(PALETTE.sunflower, 0.2, 0.35, -0.6, 0.06, 0.06, 0.04, 6);
  b.cyl(0x7ae0ff, -0.9, 0.1, 0.5, 0.07, 0.06, 0.16, 6); b.cyl(0xff6a1f, -0.7, 0.1, 0.65, 0.07, 0.06, 0.16, 6);
  g.add(mesh(b));
  const sun = basicMesh(new THREE.CircleGeometry(2.1, 14), 0xffd470, 0.16, false); sun.rotation.x = -Math.PI / 2; sun.position.y = 0.04; g.add(sun);
  g.userData.update = (dt, t) => { sun.material.opacity = 0.15 + Math.sin(t * 0.8) * 0.03; };
  return g;
};

BUILD['goldfish-bowl'] = () => {
  const g = node(); const R = 0.55;
  const bowl = glass(new THREE.SphereGeometry(R, 12, 8), 0xcfeeff, 0.22); const water = glass(new THREE.SphereGeometry(R * 0.86, 10, 7), 0x6fd6ff, 0.28);
  const b = new GeoBuilder(); for (let i = 0; i < 7; i++) b.sphere([0xff6f61, 0xffd21f, 0x14c8b4, 0xe6208f][i % 4], Math.cos(i * 2.2) * 0.25, -R * 0.78, Math.sin(i * 2.2) * 0.25, 0.05, 4, 3);
  b.cone(0x2fbf6a, -0.2, -0.3, 0.1, 0.07, 0.4, 4); b.cone(0x1f9f50, -0.28, -0.35, 0.05, 0.05, 0.3, 4);
  const fish = new GeoBuilder(); fish.ell(0xff7a1f, 0, 0, 0, 0.07, 0.09, 0.15); fish.cone(0xff9a3f, 0, 0, 0.16, 0.08, 0.14, 4, Math.PI / 2); fish.cone(0xff9a3f, 0, 0.09, 0.0, 0.04, 0.1, 3); fish.sphere(WHITE, 0.05, 0.02, -0.1, 0.025, 4, 3);
  const fm = mesh(fish); g.add(bowl, water, mesh(b), fm);
  g.position.y = 1.7;
  g.userData.base = 1.7;
  g.userData.update = (dt, t) => { g.position.y = 1.7 + Math.sin(t * 1.1) * 0.06; const a = t * 1.3; fm.position.set(Math.cos(a) * 0.3, Math.sin(t * 0.7) * 0.1, Math.sin(a) * 0.3); fm.rotation.y = -a; };
  return g;
};

BUILD['camel'] = () => {
  const g = node(); const b = new GeoBuilder(), tan = 0xd9a85b, dk = 0xb8843f;
  b.ell(tan, 0, 1.45, 0, 0.55, 0.6, 1.05); b.ell(dk, 0, 2.0, -0.3, 0.3, 0.42, 0.3); b.ell(dk, 0, 2.0, 0.4, 0.3, 0.4, 0.3);
  b.box(0xe6208f, 0, 1.78, 0.1, 1.2, 0.05, 1.3); b.box(0xffd21f, 0, 1.8, 0.1, 1.22, 0.06, 0.2); b.box(0x14c8b4, 0, 1.8, 0.5, 1.22, 0.06, 0.15);
  for (const [x, z] of [[-0.3, -0.7], [0.3, -0.7], [-0.3, 0.7], [0.3, 0.7]]) { b.cyl(tan, x, 0.95, z, 0.14, 0.11, 0.9, 6); b.cyl(tan, x, 0.35, z, 0.1, 0.08, 0.7, 6); b.cyl(INK, x, 0.04, z, 0.13, 0.13, 0.08, 6); }
  const neck = [V3(0, 1.7, -0.8), V3(0, 2.2, -1.1), V3(0, 2.7, -1.2), V3(0, 3.0, -1.1)];
  for (let i = 0; i < 3; i++) b.tube(tan, neck[i], neck[i + 1], 0.2 - i * 0.03, 6);
  b.ell(tan, 0, 3.05, -1.3, 0.2, 0.2, 0.34); b.ell(0xe8c07e, 0, 2.97, -1.58, 0.14, 0.11, 0.17);
  b.cone(dk, -0.14, 3.28, -1.15, 0.06, 0.18, 4); b.cone(dk, 0.14, 3.28, -1.15, 0.06, 0.18, 4);
  b.sphere(INK, -0.15, 3.1, -1.4, 0.04, 4, 3); b.sphere(INK, 0.15, 3.1, -1.4, 0.04, 4, 3);
  b.add(new THREE.CylinderGeometry(0.21, 0.23, 0.15, 7), 0x2754e8, 0, 2.4, -1.12, 0.3, 0, 0);
  b.tube(0x2754e8, V3(0.1, 2.35, -1.0), V3(0.3, 1.8, -1.0), 0.07);
  b.tube(tan, V3(0, 1.8, 0.95), V3(0, 1.2, 1.25), 0.05); b.sphere(dk, 0, 1.1, 1.28, 0.1, 5, 4);
  g.add(mesh(b)); g.rotation.y = Math.PI;
  g.userData.update = (dt, t) => { g.rotation.z = Math.sin(t * 0.9) * 0.01; };
  return g;
};

BUILD['front-door'] = () => {
  const g = node(); const b = new GeoBuilder(), wood = 0x3fa3a3, trim = 0xf4f9ff;
  b.box(trim, -0.55, 1.1, 0, 0.12, 2.3, 0.2); b.box(trim, 0.55, 1.1, 0, 0.12, 2.3, 0.2); b.box(trim, 0, 2.3, 0, 1.3, 0.14, 0.2); b.box(0x8a5a2b, 0, 0.04, 0.1, 1.2, 0.08, 0.5);
  b.box(0xe6208f, 0, 0.09, 0.45, 0.7, 0.02, 0.35);
  b.box(0xffd21f, 0, 2.5, 0.0, 0.3, 0.2, 0.06);
  g.add(mesh(b));
  const warm = basicMesh(new THREE.PlaneGeometry(1.0, 2.2), 0xffd790); warm.position.set(0, 1.15, -0.05); g.add(warm);
  
  const hinge = new THREE.Group(); hinge.position.set(-0.5, 0, 0.02);
  const d = new GeoBuilder(); d.box(wood, 0.5, 1.1, 0, 1.0, 2.2, 0.08); d.box(shadeHex(wood, 0.8), 0.5, 1.5, 0.045, 0.7, 0.8, 0.02); d.box(shadeHex(wood, 0.8), 0.5, 0.55, 0.045, 0.7, 0.6, 0.02); d.sphere(PALETTE.sunflower, 0.85, 1.1, 0.08, 0.05, 5, 4); d.box(PALETTE.sunflower, 0.5, 1.75, 0.07, 0.2, 0.12, 0.02);
  hinge.add(mesh(d)); hinge.rotation.y = 1.05; g.add(hinge);
  const gl = glowSprite(3.0, 0xffcf80, 0.45); gl.position.set(0, 1.2, 0.5); gl.userData.userMat = true; g.add(gl);
  g.userData.update = (dt, t) => { hinge.rotation.y = 1.05 + Math.sin(t * 0.7) * 0.06; gl.material.opacity = 0.42 + Math.sin(t * 3) * 0.04; };
  return g;
};

BUILD['duck-bathtub'] = () => {
  const g = node(); const b = new GeoBuilder();
  b.add(new THREE.CylinderGeometry(0.7, 0.55, 0.7, 10, 1), WHITE, 0, 0.7, 0, 0, 0, 0, 1.0, 1, 1.9);
  b.add(new THREE.CylinderGeometry(0.62, 0.5, 0.05, 10), 0x9fe8ff, 0, 1.0, 0, 0, 0, 0, 1.0, 1, 1.85);
  for (const [x, z] of [[-0.45, -0.9], [0.45, -0.9], [-0.45, 0.9], [0.45, 0.9]]) { b.sphere(PALETTE.sunflower, x, 0.2, z, 0.17, 5, 4); b.cyl(PALETTE.sunflower, x, 0.34, z, 0.05, 0.05, 0.2, 4); }
  b.cyl(STEEL, 0, 1.35, -1.25, 0.05, 0.05, 0.6, 5); b.tube(STEEL, V3(0, 1.62, -1.25), V3(0, 1.55, -0.9), 0.04);
  g.add(mesh(b));
  const d = new GeoBuilder(); d.ell(0xffd21f, 0, 0.35, 0, 0.5, 0.4, 0.6); d.sphere(0xffd21f, 0, 0.9, 0.3, 0.32, 8, 6); d.ell(PALETTE.orange, 0, 0.84, 0.62, 0.15, 0.06, 0.2); d.cone(0xffd21f, 0, 0.6, -0.55, 0.15, 0.4, 4, -Math.PI / 2 - 0.3);
  d.sphere(INK, -0.14, 0.98, 0.55, 0.05, 4, 3); d.sphere(INK, 0.14, 0.98, 0.55, 0.05, 4, 3); d.ell(shadeHex(0xffd21f, 0.85), 0.5, 0.4, 0.0, 0.1, 0.25, 0.3); d.ell(shadeHex(0xffd21f, 0.85), -0.5, 0.4, 0.0, 0.1, 0.25, 0.3);
  const dm = mesh(d); dm.position.set(0, 1.0, 0.1); dm.scale.setScalar(0.95); g.add(dm);
  const bub = []; for (let i = 0; i < 6; i++) { const m = glass(new THREE.SphereGeometry(0.14, 6, 5), 0xffffff, 0.4); g.add(m); bub.push(m); }
  g.userData.update = (dt, t) => { dm.position.y = 1.0 + Math.sin(t * 1.6) * 0.05; dm.rotation.z = Math.sin(t * 1.1) * 0.05; bub.forEach((m, i) => { const k = (t * 0.25 + i / 6) % 1; m.position.set(Math.sin(i * 2.4) * 0.6, 1.05 + k * 1.2, Math.cos(i * 1.7) * 1.0); m.scale.setScalar(0.5 + k); m.material.opacity = (1 - k) * 0.4; }); };
  return g;
};

BUILD['tethered-balloon'] = () => {
  const g = node(); const bal = new THREE.Group();
  const bb = new GeoBuilder();
  for (let i = 0; i < 10; i++) bb.add(new THREE.SphereGeometry(1.5, 1, 6, (i * TAU) / 10, TAU / 10, 0, Math.PI * 0.82), [0xe5242f, 0xffd21f, 0x14c8b4, 0xe6208f, 0x2754e8][i % 5], 0, 1.9, 0, 0, 0, 0, 1, 1.15, 1);
  bb.cyl(0xffd21f, 0, 0.18, 0, 0.35, 0.28, 0.2, 8); bb.box(0xc79a5b, 0, -0.6, 0, 0.7, 0.5, 0.7); bb.box(0x8a5a2b, 0, -0.33, 0, 0.75, 0.05, 0.75);
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) bb.tube(0xfff1d6, V3(x * 0.34, -0.35, z * 0.34), V3(x * 0.28, 0.1, z * 0.28), 0.015, 3);
  bal.add(mesh(bb)); bal.position.set(0, 3.0, 0); g.add(bal);
  const rb = new GeoBuilder(); rb.add(new THREE.IcosahedronGeometry(0.9, 0), (n) => (n.y > 0.5 ? 0xeaf3ff : 0x56637f), 2.0, 0.45, 0.5); rb.cyl(0xff6a1f, 2.0, 1.1, 0.5, 0.04, 0.04, 0.3, 4); g.add(mesh(rb));
  const tb = new GeoBuilder(); tb.tube(0xffd21f, V3(0, 0, 0), V3(0, 1, 0), 0.02, 4); const tm = mesh(tb); g.add(tm);
  g.userData.update = (dt, t) => {
    bal.position.y = 3.0 + Math.sin(t * 0.8) * 0.12; bal.position.x = Math.sin(t * 0.5) * 0.15; bal.rotation.z = Math.sin(t * 0.5) * 0.03; bal.rotation.y = t * 0.1;
    const from = V3(2.0, 1.25, 0.5), to = V3(bal.position.x, bal.position.y - 0.9, 0), d = to.clone().sub(from); tm.position.copy(from); tm.scale.set(1, d.length(), 1); tm.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
  };
  return g;
};

BUILD['whisper-wisp'] = () => {
  const g = node(); const core = basicMesh(new THREE.IcosahedronGeometry(0.22, 1), 0xbfeaff, 0.85, true); g.add(core);
  const orbs = []; for (let i = 0; i < 5; i++) { const o = basicMesh(new THREE.OctahedronGeometry(0.07, 0), [0xff9ad8, 0x9affd8, 0xffe38a, 0x9ac0ff, 0xffffff][i], 0.9, true); g.add(o); orbs.push(o); }
  const gl = glowSprite(2.2, 0xbfd8ff, 0.5); gl.userData.userMat = true; g.add(gl);
  g.position.y = 1.5;
  g.userData.update = (dt, t) => { g.position.y = 1.5 + Math.sin(t * 1.2) * 0.2; core.rotation.y = t; core.scale.setScalar(1 + Math.sin(t * 4) * 0.08); orbs.forEach((o, i) => { const a = t * (0.9 + i * 0.2) + i * 1.3; o.position.set(Math.cos(a) * 0.5, Math.sin(a * 1.3) * 0.25, Math.sin(a) * 0.5); o.rotation.x = a; }); gl.material.opacity = 0.45 + Math.sin(t * 2.5) * 0.1; };
  return g;
};

BUILD['lost-radio'] = () => {
  const g = node(); const b = new GeoBuilder();
  b.add(new THREE.IcosahedronGeometry(0.55, 0), (n) => (n.y > 0.5 ? 0xeaf3ff : 0x56637f), 0, 0.2, 0);
  b.box(0xff6a1f, 0, 0.78, 0, 0.5, 0.3, 0.2); b.box(0x10162a, -0.1, 0.78, 0.101, 0.2, 0.17, 0.01); b.cyl(PALETTE.sunflower, 0.14, 0.82, 0.11, 0.05, 0.05, 0.02, 6, Math.PI / 2); b.cyl(PALETTE.lime, 0.14, 0.73, 0.11, 0.04, 0.04, 0.02, 6, Math.PI / 2);
  b.tube(STEEL, V3(0.2, 0.93, 0), V3(0.4, 1.4, 0.0), 0.012, 4); b.sphere(0xe5242f, 0.4, 1.42, 0, 0.03, 4, 3);
  g.add(mesh(b));
  const gl = glowSprite(1.6, 0xffb36b, 0.4); gl.position.set(0, 0.8, 0.2); gl.userData.userMat = true; g.add(gl);
  g.userData.update = (dt, t) => { gl.material.opacity = 0.3 + Math.abs(Math.sin(t * 13) * Math.sin(t * 3.1)) * 0.4; };
  return g;
};

// ---- gameplay lures and traps: the REAL prop, ghosted at a near-invisible strength
BUILD['fake-ladder'] = (o) => makeProp('ladder', { len: o.len || 4 });
BUILD['fake-fixed-rope'] = (o) => makeProp('fixed-rope', { points: o.points });
BUILD['fake-o2-cache'] = () => makeProp('o2-cache');
BUILD['false-summit-flag'] = () => {
  const g = new THREE.Group(); const c = makeProp('summit-cairn', { seed: 4 }); const f = makeProp('flagpole', {}); f.position.set(1.8, 0, 0.4); g.add(c, f);
  g.userData.update = (dt, t) => { c.userData.update && c.userData.update(dt, t); f.userData.update && f.userData.update(dt, t); }; return g;
};
BUILD['fake-tent-lights'] = (o) => makeProp('camp', { tents: 3, lit: true, seed: (o.seed | 0) + 2 });
BUILD['phantom-teammate'] = (o) => {
  const g = new THREE.Group(); const i = (o.seed | 0) % 12;
  const c = makeClimber(o.look || presetLook(3 + i), {}); c.userData.placed = false; g.add(c);
  const st = { mode: 'walk', speed: 0, stepPhase: 0, emote: 'wave', hypoxia: 0.2, stamina: 0.9, slope: 0, breath: 0 };
  let br = 0;
  g.userData.update = (dt, t, viewer) => {
    br = (br + dt * 0.4) % 1; st.breath = br;
    if (viewer) { const wp = new THREE.Vector3(); g.getWorldPosition(wp); const yaw = Math.atan2(-(viewer.x - wp.x), -(viewer.z - wp.z)); c.rotation.y = yaw - g.rotation.y; }
    updateClimber(c, st, dt, 10);
  };
  g.userData.climber = c; g.userData.update(0.016, 0);
  return g;
};

const TELL = { 'fake-ladder': 0.12, 'fake-fixed-rope': 0.12, 'fake-o2-cache': 0.12, 'phantom-teammate': 0.12, 'false-summit-flag': 0.12, 'fake-tent-lights': 0.12 };
const ID_ALIAS = {
  'pickle-deckchair': 'pickle-lounge',
  'self-piano': 'grand-piano',
  'air-vending': 'vending-air',
  'floating-goldfish': 'goldfish-bowl',
  'lonely-door': 'front-door',
  'voices-calling': 'whisper-wisp',
};

export function makeHallucination(id, opts = {}) {
  const realId = ID_ALIAS[id] || id;
  const meta = HALLUCINATION_BY_ID[realId]; if (!meta || !BUILD[realId]) throw new Error('unknown hallucination: ' + id);
  const inner = BUILD[realId](opts);
  const root = new THREE.Group(); root.name = 'hallucination-' + realId; root.add(inner);
  const amt = TELL[realId] != null ? TELL[realId] : 1;
  ghostify(root, amt);
  const sc = meta.scale * (opts.scale || 1); root.scale.setScalar(sc);
  const u = root.userData; u.id = realId; u.kind = meta.kind; u.meta = meta; u.fade = 1; u.alpha = 1; u.isHallucination = true; u.ghost = amt; u._t = Math.random() * 20;
  const innerUpdate = inner.userData.update; const wp = new THREE.Vector3();
  u.update = (dt, t, viewerPos) => {
    GT.value = t != null ? t : (u._t += dt);
    if (innerUpdate) innerUpdate(dt, t != null ? t : u._t, viewerPos);
    let near = 1;
    if (viewerPos && (meta.kind === 'gag' || meta.kind === 'voice')) { root.getWorldPosition(wp); const d = Math.hypot(viewerPos.x - wp.x, viewerPos.z - wp.z); near = THREE.MathUtils.smoothstep(d, 1.8, 5.5); near = 0.25 + 0.75 * near; }
    const baseFade = u.alpha != null ? u.alpha : u.fade;
    const f = baseFade * near;
    for (const m of u.ghostMats) { m.userData.ghostU.uFade.value = f; }
    if (u.fadeMats) for (const fm of u.fadeMats) { fm.mat.opacity = fm.baseOp * f; }
    root.visible = f > 0.01;
  };
  return root;
}

export function disposeHallucination(obj) {
  obj.traverse((c) => {
    if (c.userData && c.userData.skel) c.userData.skel.dispose();
    if (c.geometry && !(c.userData && c.userData.sharedGeo)) c.geometry.dispose();
    if (c.material && !(c.userData && c.userData.sharedMat) && c.material.dispose && c.material !== vcMaterial() && c.material !== clothMaterial()) c.material.dispose();
  });
  if (obj.parent) obj.parent.remove(obj);
}
