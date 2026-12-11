// THIN AIR — core placeholders for everything the art helper ships (look, climbers, props,
// hallucinations, sky, fx, audio). Same function names and signatures as the contract, so
// integration is a matter of swapping imports in main.js / render.js (see `// INTEGRATION:` marks).
// Deliberately simple: readable low-poly shapes, no textures, no external assets.

import * as THREE from "three";
import { PLACEHOLDER_HALLUCINATIONS } from "./hallucinate.js?v=20261210164520";
import { PLACEHOLDER_SUITS } from "./sim.js?v=20261210164520";

const mat = (color, o = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...o });
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const cyl = (r1, r2, h, m, seg = 7) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m);
const sph = (r, m, seg = 8) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(4, seg - 2)), m);
const cone = (r, h, m, seg = 8) => new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

// ================================================================ look
export const look = {
  PALETTE: { snow: 0xeef3fb, ice: 0x9fd0f0, rock: 0x5a5866, sky: 0x0b1d4a, dilly: 0x6cc04a, warn: 0xffb020, bad: 0xff4a3d },
  SUIT_PRESETS: PLACEHOLDER_SUITS,
  makeSnowMaterial: () => mat(0xeef3fb),
  makeRockMaterial: () => mat(0x5a5866),
  makeIceMaterial: () => mat(0x9fd0f0),
  makeTerrainMaterial: () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
};

// ================================================================ climbers (+ rope)
function limb(len, w, m) {
  const g = new THREE.Group();
  const b = box(w, len, w, m);
  b.position.y = -len / 2;
  g.add(b);
  return g;
}
export const climbers = {
  makeClimber(lk, opts = {}) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const suit = mat(lk.suit), accent = mat(lk.accent), helmetM = mat(lk.helmet), pack = mat(lk.pack);
    const dark = mat(0x1a1c22), skin = mat(0x2a2d36);
    const hips = new THREE.Group(); hips.position.y = 0.95; body.add(hips);
    const torso = at(box(0.5, 0.62, 0.32, suit), 0, 0.33, 0); hips.add(torso);
    const band = at(box(0.52, 0.12, 0.34, accent), 0, 0.12, 0); hips.add(band);
    const packM = at(box(0.42, 0.5, 0.22, pack), 0, 0.36, 0.26); hips.add(packM);
    const bottle = at(cyl(0.07, 0.07, 0.46, mat(0xff8a1f)), 0.13, 0.4, 0.4); hips.add(bottle);
    const head = new THREE.Group(); head.position.y = 0.78; hips.add(head);
    head.add(at(sph(0.15, skin), 0, 0.08, 0));
    const helmet = at(new THREE.Mesh(new THREE.SphereGeometry(0.175, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), helmetM), 0, 0.1, 0);
    head.add(helmet);
    head.add(at(box(0.27, 0.08, 0.08, mat(0x10131a, { emissive: 0x203050 })), 0, 0.08, -0.13)); // goggles
    head.add(at(box(0.14, 0.1, 0.08, dark), 0, -0.02, -0.14)); // mask
    const lamp = at(sph(0.04, new THREE.MeshBasicMaterial({ color: 0xfff1c0 }), 5), 0, 0.2, -0.16); head.add(lamp);
    const armL = limb(0.6, 0.13, suit), armR = limb(0.6, 0.13, suit);
    armL.position.set(-0.32, 0.6, 0); armR.position.set(0.32, 0.6, 0); hips.add(armL, armR);
    const legL = limb(0.9, 0.16, suit), legR = limb(0.9, 0.16, suit);
    legL.position.set(-0.13, 0, 0); legR.position.set(0.13, 0, 0); hips.add(legL, legR);
    for (const lg of [legL, legR]) lg.add(at(box(0.18, 0.12, 0.3, dark), 0, -0.9, -0.05));
    const axe = () => {
      const g = new THREE.Group();
      g.add(at(box(0.04, 0.55, 0.04, mat(0x30343e)), 0, -0.27, 0));
      g.add(at(box(0.04, 0.06, 0.28, mat(0xc8d0dc)), 0, -0.55, -0.05));
      return g;
    };
    const axL = axe(), axR = axe();
    axL.position.y = -0.58; axR.position.y = -0.58;
    armL.add(axL); armR.add(axR);
    root.userData = { body, hips, head, armL, armR, legL, legR, axL, axR, lamp, local: !!opts.local, t: Math.random() * 10 };
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    return root;
  },
  updateClimber(obj, s, dt, camDist = 10) {
    const u = obj.userData;
    u.t += dt;
    obj.position.set(s.x, s.y, s.z);
    obj.rotation.set(0, s.yaw, 0);
    const b = u.body, H = u.hips;
    b.rotation.set(0, 0, 0); b.position.set(0, 0, 0);
    H.position.y = 0.95; H.rotation.set(0, 0, 0);
    u.head.rotation.set(0, 0, 0);
    const ph = s.stepPhase * Math.PI * 2;
    let aL = 0, aR = 0, lL = 0, lR = 0, lean = 0, aLz = 0.15, aRz = -0.15;
    switch (s.mode) {
      case "walk": {
        const k = Math.min(1, s.speed / 1.2);
        lL = Math.sin(ph) * 0.55 * k; lR = -lL; aL = -lL * 0.7; aR = -lR * 0.7; lean = 0.12 * k;
        H.position.y = 0.95 + Math.abs(Math.cos(ph)) * 0.04 * k;
        break;
      }
      case "climb": {
        lean = s.gait === "front" ? -0.08 : 0.35;
        const up = s.gait === "front";
        aL = s.axeL === 2 ? (up ? 2.7 : 1.0) : s.axeL > 0 ? (up ? 2.0 + s.axeL * 0.9 : 0.5) : 0.6;
        aR = s.axeR === 2 ? (up ? 2.7 : 1.0) : s.axeR > 0 ? (up ? 2.0 + s.axeR * 0.9 : 0.5) : 0.6;
        lL = Math.sin(ph) * 0.4 + (up ? 0.3 : 0.5); lR = -Math.sin(ph) * 0.4 + (up ? 0.3 : 0.5);
        H.position.z = up ? 0.25 : 0;
        break;
      }
      case "ladder": lL = Math.sin(ph) * 0.3; lR = -lL; aLz = 0.9; aRz = -0.9; lean = 0.05; break;
      case "brace": case "arrest":
        lean = 1.15; H.position.y = 0.55; aL = 1.4; aR = 1.2; lL = 1.2; lR = 0.9;
        if (s.mode === "arrest") { b.rotation.x = -0.25; }
        break;
      case "down": b.rotation.x = 1.35; b.position.y = 0.2; aL = 2.6; aR = 2.3; lL = 0.2; lR = -0.1; break;
      case "fall": {
        const t = u.t * 7;
        b.rotation.set(Math.sin(t) * 1.4 + 0.8, 0, Math.cos(t * 0.7) * 0.9);
        b.position.y = 0.4; aL = 2.5 + Math.sin(t * 1.3); aR = 2.2 - Math.sin(t); lL = Math.sin(t) * 0.8; lR = -lL;
        break;
      }
      case "rest": lean = 0.55; aL = 0.6; aR = 0.6; H.position.y = 0.88; break;
      case "summit": aL = 3.0 + Math.sin(u.t * 3) * 0.2; aR = 3.0 - Math.sin(u.t * 3) * 0.2; aLz = 0.5; aRz = -0.5; break;
      default: break;
    }
    if (s.emote === "wave") { aR = 2.8; aRz = -0.6 + Math.sin(u.t * 8) * 0.4; }
    if (s.emote === "point") { aR = 1.6; }
    H.rotation.x = -lean;
    u.armL.rotation.set(aL, 0, aLz); u.armR.rotation.set(aR, 0, aRz);
    u.legL.rotation.set(lL, 0, 0); u.legR.rotation.set(lR, 0, 0);
    // breath bob
    u.head.rotation.x = Math.sin(s.breath * Math.PI * 2) * 0.05;
    u.lamp.visible = true;
  },
  disposeClimber(obj) {
    obj.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  },
  // rope: instanced thin cylinders, coloured by tension
  makeRope(opts = {}) {
    const n = opts.maxSegments || 48;
    const g = new THREE.CylinderGeometry(0.035, 0.035, 1, 5, 1, true);
    g.translate(0, 0.5, 0);
    g.rotateX(Math.PI / 2);
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(g, m, n);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.count = 0;
    mesh.userData.tmp = { o: new THREE.Object3D(), c: new THREE.Color(), slack: new THREE.Color(opts.color ?? 0xff3d7f), taut: new THREE.Color(0xfff27a) };
    return mesh;
  },
  updateRope(obj, points, count, tension, nodeTension) {
    const T = obj.userData.tmp;
    const segs = Math.min(count - 1, obj.instanceMatrix.count);
    const perSeg = tension && tension.length ? (count - 1) / tension.length : 1;
    for (let i = 0; i < segs; i++) {
      const ax = points[i * 3], ay = points[i * 3 + 1], az = points[i * 3 + 2];
      const bx = points[i * 3 + 3], by = points[i * 3 + 4], bz = points[i * 3 + 5];
      const L = Math.hypot(bx - ax, by - ay, bz - az) || 0.001;
      T.o.position.set(ax, ay, az);
      T.o.lookAt(bx, by, bz);
      T.o.scale.set(1, 1, L);
      T.o.updateMatrix();
      obj.setMatrixAt(i, T.o.matrix);
      const t = tension ? tension[Math.min(tension.length - 1, Math.floor(i / perSeg))] : 0;
      T.c.copy(T.slack).lerp(T.taut, Math.min(1, t));
      obj.setColorAt(i, T.c);
    }
    obj.count = segs;
    obj.instanceMatrix.needsUpdate = true;
    if (obj.instanceColor) obj.instanceColor.needsUpdate = true;
  },
};

// ================================================================ props
function ladderMesh(len) {
  const g = new THREE.Group();
  const m = mat(0xc9ced6);
  const yel = mat(0xffd23a);
  g.add(at(box(0.05, 0.05, len, m), -0.24, 0, 0), at(box(0.05, 0.05, len, m), 0.24, 0, 0));
  const n = Math.max(2, Math.floor(len / 0.35));
  for (let i = 0; i <= n; i++) g.add(at(box(0.5, 0.035, 0.035, i % 4 === 0 ? yel : m), 0, 0, -len / 2 + (i / n) * len));
  return g;
}
export const props = {
  makeProp(kind, o = {}) {
    const g = new THREE.Group();
    switch (kind) {
      case "tent": {
        const cols = [0xff6a2b, 0xffc928, 0x2fb7ff, 0x29d17a, 0xe83b8c];
        const c = cols[(o.variant ?? Math.floor(Math.random() * cols.length)) % cols.length];
        const t = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.5, 4, 1), mat(c));
        t.rotation.y = Math.PI / 4; t.position.y = 0.75; t.scale.z = 1.4;
        g.add(t);
        g.add(at(box(0.5, 0.8, 0.05, mat(0x1d2230)), 0, 0.42, -1.5));
        if (o.glow) g.add(at(new THREE.PointLight(0xffb060, 1.2, 9, 2), 0, 1, 0));
        break;
      }
      case "o2-cache": {
        g.add(at(box(0.9, 0.4, 0.6, mat(0x2a3446)), 0, 0.2, 0));
        for (let i = 0; i < 3; i++) { const b = cyl(0.09, 0.09, 0.6, mat(0xff8a1f)); b.rotation.z = Math.PI / 2; b.position.set(0, 0.5 + i * 0.01, -0.18 + i * 0.18); g.add(b); }
        g.add(at(box(0.08, 1.2, 0.08, mat(0xffd23a)), 0.5, 0.6, 0));
        g.add(at(box(0.4, 0.25, 0.02, mat(0xff8a1f, { emissive: 0x442200 })), 0.72, 1.05, 0));
        break;
      }
      case "ladder": { const L = ladderMesh(o.len || 5); L.position.y = 0.05; g.add(L); break; }
      case "anchor": {
        g.add(at(cyl(0.05, 0.05, 0.5, mat(0xb0b8c4)), 0, 0.2, 0));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 5, 10), mat(0xff3d3d, { emissive: 0x330000 }));
        ring.position.y = 0.45; g.add(ring);
        break;
      }
      case "fixed-rope": {
        const pts = (o.points || []).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
        if (pts.length > 1) {
          const curve = new THREE.CatmullRomCurve3(pts);
          g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 2, 0.03, 4, false), mat(o.color ?? 0x2ad0ff, { emissive: 0x06283a })));
        }
        break;
      }
      case "summit-cairn": {
        for (let i = 0; i < 5; i++) g.add(at(box(1 - i * 0.16, 0.35, 1 - i * 0.16, mat(0x6a6672)), 0, 0.17 + i * 0.33, 0));
        break;
      }
      case "flagpole": {
        g.add(at(cyl(0.04, 0.05, 3.2, mat(0xd8dde6)), 0, 1.6, 0));
        const f = at(box(1.3, 0.75, 0.03, mat(0x6cc04a, { emissive: 0x112a08 })), 0.68, 2.75, 0);
        g.add(f); g.userData.flag = f;
        g.add(at(box(1.3, 0.18, 0.035, mat(0xffd23a)), 0.68, 2.5, 0));
        break;
      }
      case "camp-lamp": {
        g.add(at(cyl(0.03, 0.03, 1.4, mat(0x333844)), 0, 0.7, 0));
        g.add(at(sph(0.12, new THREE.MeshBasicMaterial({ color: 0xffd08a })), 0, 1.45, 0));
        if (o.light !== false) g.add(at(new THREE.PointLight(0xffc070, 1.4, 14, 2), 0, 1.5, 0));
        break;
      }
      case "crate": g.add(at(box(0.9, 0.7, 0.9, mat(0x9a6a3a)), 0, 0.35, 0)); break;
      case "stove": g.add(at(cyl(0.16, 0.18, 0.22, mat(0x8a8f9a)), 0, 0.11, 0), at(cyl(0.14, 0.14, 0.2, mat(0x3a7bd5)), 0, 0.32, 0)); break;
      case "pennants": {
        const a = new THREE.Vector3(...(o.a || [0, 0, 0])), b = new THREE.Vector3(...(o.b || [6, 0, 0]));
        const n = 18, cols = [0xff5a36, 0xffd23a, 0x6cc04a, 0x2fb7ff, 0xe83b8c];
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          const p = a.clone().lerp(b, t); p.y += 2.4 - Math.sin(t * Math.PI) * 0.6;
          const f = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 3), mat(cols[i % cols.length]));
          f.rotation.x = Math.PI; f.position.copy(p); g.add(f);
        }
        g.add(at(cyl(0.03, 0.03, 2.6, mat(0x555a66)), a.x, a.y + 1.3, a.z), at(cyl(0.03, 0.03, 2.6, mat(0x555a66)), b.x, b.y + 1.3, b.z));
        break;
      }
      case "rock": g.add(at(new THREE.Mesh(new THREE.DodecahedronGeometry(o.size || 1, 0), mat(0x5a5866)), 0, (o.size || 1) * 0.5, 0)); break;
      case "serac": {
        const s = o.size || 8;
        const m = mat(0xbfe3f7, { transparent: true, opacity: 0.96 });
        const a = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.6, 0), m);
        a.scale.set(1, 1.4, 0.8); a.position.y = s * 0.5; g.add(a);
        if (o.overhang) { const c = new THREE.Mesh(new THREE.BoxGeometry(s * 1.1, s * 0.35, s * 0.9), m); c.position.set(0, s * 1.05, s * 0.35); c.rotation.x = 0.15; g.add(c); }
        break;
      }
      default: g.add(box(0.5, 0.5, 0.5, mat(0xff00ff)));
    }
    g.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } });
    return g;
  },
};

// ================================================================ hallucinations
function tmat(color, emissive = 0x000000) {
  return new THREE.MeshLambertMaterial({ color, emissive, transparent: true, opacity: 1, flatShading: true });
}
export const hallucinations = {
  HALLUCINATIONS: PLACEHOLDER_HALLUCINATIONS,
  makeHallucination(id, o = {}) {
    const g = new THREE.Group();
    const M = (c, e) => tmat(c, e);
    switch (id) {
      case "pickle-deckchair": {
        const chair = new THREE.Group();
        chair.add(at(box(1.2, 0.08, 1.6, M(0x2fb7ff)), 0, 0.45, 0));
        const back = at(box(1.2, 1.2, 0.08, M(0x2fb7ff)), 0, 0.95, 0.75); back.rotation.x = -0.5; chair.add(back);
        g.add(chair);
        const pk = cyl(0.42, 0.42, 1.7, M(0x5aa83a), 9); pk.rotation.x = 1.1; pk.position.set(0, 1.1, 0.2); g.add(pk);
        g.add(at(sph(0.42, M(0x5aa83a)), 0, 1.6, 0.55));
        g.add(at(cyl(0.1, 0.1, 0.18, M(0xffffff)), 0.6, 1.0, -0.2));
        g.add(at(cyl(0.03, 0.03, 2.6, M(0xdddddd)), -0.9, 1.3, 0));
        g.add(at(cone(1.4, 0.6, M(0xff5a36), 8), -0.9, 2.7, 0));
        break;
      }
      case "phone-box": g.add(at(box(1, 2.5, 1, M(0xd8241f)), 0, 1.25, 0), at(box(0.8, 1.2, 1.02, M(0xfff6c8, 0x806a20)), 0, 1.5, 0)); break;
      case "hotdog-cart": g.add(at(box(1.8, 0.9, 1, M(0xf2f2f2)), 0, 0.9, 0), at(cyl(0.3, 0.3, 0.1, M(0x222222)), 0.6, 0.3, 0.55), at(cyl(0.3, 0.3, 0.1, M(0x222222)), -0.6, 0.3, 0.55), at(cone(1.3, 0.5, M(0xffd23a)), 0, 2.5, 0), at(cyl(0.03, 0.03, 1.4, M(0x888888)), 0, 1.8, 0), at(sph(0.25, M(0xffffff)), 0.3, 1.6, 0)); break;
      case "flamingo-float": { const t = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.3, 6, 12), M(0xff8ab8)); t.rotation.x = Math.PI / 2; t.position.y = 0.3; g.add(t, at(cyl(0.12, 0.12, 1.3, M(0xff8ab8)), 0.75, 0.9, 0), at(sph(0.22, M(0xff8ab8)), 0.75, 1.6, -0.1), at(cone(0.08, 0.25, M(0x222222)), 0.75, 1.55, -0.35)); break; }
      case "self-piano": g.add(at(box(1.6, 0.4, 2, M(0x111111)), 0, 1, 0), at(box(1.6, 0.08, 0.4, M(0xffffff)), 0, 0.95, -1.1), at(box(0.1, 0.9, 0.1, M(0x111111)), 0.7, 0.45, 0.8), at(box(0.1, 0.9, 0.1, M(0x111111)), -0.7, 0.45, 0.8), at(box(0.1, 0.9, 0.1, M(0x111111)), 0, 0.45, -0.8)); break;
      case "knitting-granny": g.add(at(box(0.9, 0.1, 0.9, M(0x8a5a2b)), 0, 0.5, 0), at(box(0.9, 1, 0.1, M(0x8a5a2b)), 0, 1, 0.45), at(cyl(0.3, 0.35, 0.8, M(0x8d5cff)), 0, 0.95, 0.1), at(sph(0.2, M(0xf1c9a5)), 0, 1.55, 0.1), at(sph(0.16, M(0xdddddd)), 0, 1.68, 0.18), at(sph(0.12, M(0xff5a36)), 0.15, 0.95, -0.25)); break;
      case "air-vending": g.add(at(box(1.1, 2, 0.8, M(0x1f6fe0)), 0, 1, 0), at(box(0.8, 1.1, 0.05, M(0xdff6ff, 0x3a6a8a)), 0, 1.25, -0.42), at(box(0.3, 0.1, 0.05, M(0xffd23a, 0x553300)), 0, 0.4, -0.42)); break;
      case "arcade-cabinet": g.add(at(box(0.8, 1.9, 0.8, M(0x2a1a4a)), 0, 0.95, 0), at(box(0.62, 0.5, 0.05, M(0xff3dbb, 0xaa1a7a)), 0, 1.45, -0.42), at(box(0.7, 0.12, 0.3, M(0x111111)), 0, 1.0, -0.5)); break;
      case "snowman-dj": g.add(at(sph(0.55, M(0xffffff)), 0, 0.55, 0.6), at(sph(0.4, M(0xffffff)), 0, 1.3, 0.6), at(sph(0.28, M(0xffffff)), 0, 1.85, 0.6), at(box(1.6, 0.9, 0.7, M(0x222222)), 0, 0.45, -0.3)); for (let i = 0; i < 4; i++) g.add(at(box(0.25, 0.25, 0.25, M([0xff3d3d, 0x3dff7a, 0x3daaff, 0xffd23a][i], [0x881111, 0x118833, 0x114488, 0x886600][i])), -0.6 + i * 0.4, 1.1, -0.3)); break;
      case "penguin-waiter": g.add(at(cyl(0.35, 0.4, 1.1, M(0x111111)), 0, 0.55, 0), at(box(0.4, 0.8, 0.1, M(0xffffff)), 0, 0.55, -0.32), at(sph(0.28, M(0x111111)), 0, 1.25, 0), at(cone(0.08, 0.25, M(0xffa020)), 0, 1.22, -0.3), at(cyl(0.4, 0.4, 0.04, M(0xc0c0c0)), 0.55, 1.0, -0.1)); break;
      case "snow-lighthouse": for (let i = 0; i < 5; i++) g.add(at(cyl(0.9 - i * 0.08, 0.95 - i * 0.08, 1.2, M(i % 2 ? 0xffffff : 0xd8241f), 10), 0, 0.6 + i * 1.2, 0)); g.add(at(sph(0.5, M(0xfff6a0, 0xffd040)), 0, 6.5, 0)); break;
      case "picnic-blanket": { const b = box(2.4, 0.04, 2.4, M(0xe83b3b)); b.position.y = 0.03; g.add(b); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) g.add(at(box(0.6, 0.05, 0.6, M(0xffffff)), -0.9 + i * 0.6, 0.04, -0.9 + j * 0.6)); g.add(at(box(0.6, 0.4, 0.4, M(0xb07a3a)), 0.6, 0.25, 0.5)); break; }
      case "floating-goldfish": g.add(at(sph(0.6, tmat(0xbfe8ff)), 0, 1.8, 0), at(sph(0.18, M(0xff8a1f)), 0, 1.75, 0), at(cone(0.12, 0.2, M(0xff8a1f)), 0.22, 1.75, 0)); g.children[0].material.opacity = 0.5; break;
      case "camel": g.add(at(box(1.8, 0.8, 0.7, M(0xc9a26a)), 0, 1.5, 0), at(sph(0.4, M(0xc9a26a)), -0.3, 2.0, 0), at(sph(0.4, M(0xc9a26a)), 0.4, 2.0, 0), at(box(0.25, 1.1, 0.25, M(0xc9a26a)), 1.0, 2.0, 0), at(box(0.5, 0.3, 0.3, M(0xc9a26a)), 1.25, 2.55, 0)); for (const [x, z] of [[0.7, 0.25], [0.7, -0.25], [-0.7, 0.25], [-0.7, -0.25]]) g.add(at(box(0.18, 1.1, 0.18, M(0xb08a55)), x, 0.55, z)); break;
      case "lonely-door": g.add(at(box(1.2, 2.3, 0.15, M(0x6a3a1a)), 0, 1.15, 0), at(box(0.9, 2.0, 0.05, M(0xffc870, 0xff9a30)), 0.0, 1.05, 0.06), at(box(0.85, 2.0, 0.08, M(0x2a5a9a)), -0.5, 1.05, -0.4)); g.children[2].rotation.y = 1.1; break;
      case "phantom-teammate": case "fake-tent-lights": case "false-summit-flag": case "fake-o2-cache": case "fake-ladder": case "fake-fixed-rope": case "voices-calling":
      default: {
        if (id === "phantom-teammate") {
          const c = climbers.makeClimber({ suit: 0xff6a2b, accent: 0x1e2f6b, helmet: 0xffffff, pack: 0x333333 }, {});
          c.userData.phantom = true;
          g.add(c);
          g.userData.climber = c;
        } else if (id === "fake-tent-lights") {
          const t1 = props.makeProp("tent", { variant: 0 }), t2 = props.makeProp("tent", { variant: 2 });
          t2.position.set(3, 0, 1.5);
          g.add(t1, t2, at(sph(0.5, M(0xffc870, 0xffa040)), 0, 1.2, 0), at(sph(0.5, M(0xffc870, 0xffa040)), 3, 1.2, 1.5));
        } else if (id === "false-summit-flag") g.add(props.makeProp("flagpole"));
        else if (id === "fake-o2-cache") g.add(props.makeProp("o2-cache"));
        else if (id === "fake-ladder") { const L = ladderMesh(o.len || 5); L.position.y = 0.05; g.add(L); }
        else if (id === "fake-fixed-rope") g.add(props.makeProp("fixed-rope", { points: o.points || [], color: 0x2ad0ff }));
        else if (id !== "voices-calling") g.add(at(sph(0.6, M(0xff00ff, 0x550055)), 0, 1, 0));
      }
    }
    // shimmer: soft opacity breathing and a gentle wobble at the edges of vision
    const mats = [];
    g.traverse((x) => { if (x.isMesh) { const m = x.material.clone(); m.transparent = true; m.depthWrite = true; x.material = m; mats.push(m); x.castShadow = false; } });
    g.userData.mats = mats;
    g.userData.alpha = 1;
    g.userData.update = (dt, t, viewer) => {
      const a = g.userData.alpha;
      const sh = 0.82 + 0.18 * Math.sin(t * 5.1 + g.id);
      for (const m of mats) { m.opacity = Math.max(0, a * sh); m.visible = a > 0.01; }
      g.rotation.z = Math.sin(t * 1.3 + g.id) * 0.02;
      const s = 1 + Math.sin(t * 2.3 + g.id) * 0.015;
      g.scale.setScalar((o.scale || 1) * s);
      if (g.userData.climber) { const c = g.userData.climber; climbers.updateClimber(c, { x: 0, y: 0, z: 0, yaw: 0, mode: "summit", stepPhase: 0, speed: 0, breath: (t * 0.3) % 1, emote: "wave", axeL: 0, axeR: 0 }, dt); }
    };
    return g;
  },
};

// ================================================================ sky (gradient dome, stars, sun, cloud sea, distant peaks)
export const sky = {
  createSky(scene, renderer) {
    const uni = {
      uTop: { value: new THREE.Color(0x0b1d4a) }, uHorizon: { value: new THREE.Color(0x7aa6d8) }, uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.3) },
      uSunCol: { value: new THREE.Color(0xfff0d0) }, uStars: { value: 0 }, uNight: { value: 0 },
    };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 24, 14), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: uni,
      vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }",
      fragmentShader: `uniform vec3 uTop,uHorizon,uSunDir,uSunCol; uniform float uStars,uNight; varying vec3 vD;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
        void main(){ vec3 d = normalize(vD); float y = max(d.y, -0.2);
          vec3 c = mix(uHorizon, uTop, pow(clamp(y,0.,1.), 0.55));
          float s = max(dot(d, normalize(uSunDir)), 0.);
          c += uSunCol * (pow(s, 600.) * 2.5 + pow(s, 12.) * 0.25) * (1. - uNight*0.9);
          vec3 q = floor(d * 260.); float st = step(0.9965, h(q)) * uStars * smoothstep(0.0, 0.25, y);
          c += vec3(st) * (0.6 + 0.4*h(q+1.));
          gl_FragColor = vec4(c, 1.); }`,
    }));
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    scene.add(dome);
    // cloud sea
    const cloudU = { uTime: { value: 0 }, uCol: { value: new THREE.Color(0xffffff) }, uShade: { value: new THREE.Color(0x9fb3cf) }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } };
    const clouds = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000, 1, 1), new THREE.ShaderMaterial({
      uniforms: cloudU, fog: true, transparent: false,
      vertexShader: "varying vec2 vW; varying float vDist; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xz; vec4 mv = viewMatrix*w; vDist = -mv.z; gl_Position = projectionMatrix*mv; }",
      fragmentShader: `uniform float uTime; uniform vec3 uCol,uShade,fogColor; uniform float fogNear,fogFar; varying vec2 vW; varying float vDist;
        float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 p = vW*0.004 + vec2(uTime*0.004, uTime*0.002);
          float v = n(p)*0.55 + n(p*2.3)*0.3 + n(p*5.1)*0.15;
          vec3 c = mix(uShade, uCol, smoothstep(0.25, 0.8, v));
          float f = smoothstep(fogNear, fogFar, vDist);
          gl_FragColor = vec4(mix(c, fogColor, f*0.85), 1.); }`,
    }));
    clouds.rotation.x = -Math.PI / 2;
    clouds.position.y = -150;
    scene.add(clouds);
    // distant peaks
    const peaks = new THREE.Group();
    const pm = new THREE.MeshLambertMaterial({ color: 0xdfe8f5, flatShading: true });
    const rng = (k) => Math.abs(Math.sin(k * 91.7) * 4375.85) % 1;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rng(i) * 0.2;
      const r = 3200 + rng(i + 3) * 2800;
      const h = 500 + rng(i + 7) * 900;
      const c = new THREE.Mesh(new THREE.ConeGeometry(h * (0.9 + rng(i + 9) * 0.6), h, 5 + (i % 3)), pm);
      c.position.set(Math.sin(a) * r, -200 + h / 2, Math.cos(a) * r);
      c.rotation.y = rng(i + 11) * 3;
      peaks.add(c);
    }
    scene.add(peaks);
    const api = {
      dome, clouds, peaks, weather: {},
      update(dt, w) {
        const night = w.night ?? 0;
        const altK = Math.min(1, Math.max(0, (w.alt - 5100) / 3440));
        const storm = w.storm ?? 0;
        const dayTop = new THREE.Color(0x1f4fa0).lerp(new THREE.Color(0x0a1a44), altK);
        const dayHor = new THREE.Color(0x9cc4ec).lerp(new THREE.Color(0x6a9bd4), altK);
        const nightTop = new THREE.Color(0x02040c), nightHor = new THREE.Color(0x101a34);
        const dawn = Math.max(0, 1 - Math.abs((w.sunElev ?? 30) - 2) / 10);
        uni.uTop.value.copy(dayTop).lerp(nightTop, night);
        uni.uHorizon.value.copy(dayHor).lerp(nightHor, night).lerp(new THREE.Color(0xffa070), dawn * 0.55);
        const grey = new THREE.Color(0xc8d2de);
        uni.uTop.value.lerp(grey, storm * 0.5); uni.uHorizon.value.lerp(grey, storm * 0.6);
        uni.uStars.value = Math.min(1, night + altK * 0.25) * (1 - storm);
        uni.uNight.value = night;
        if (w.sunDir) uni.uSunDir.value.set(w.sunDir[0], w.sunDir[1], w.sunDir[2]);
        dome.position.copy(w.camPos);
        cloudU.uTime.value += dt;
        cloudU.uCol.value.setRGB(1, 1, 1).lerp(new THREE.Color(0x26324a), night * 0.85).lerp(new THREE.Color(0xffc8a0), dawn * 0.3);
        cloudU.uShade.value.setRGB(0.62, 0.7, 0.81).lerp(new THREE.Color(0x0c1426), night * 0.9);
        if (scene.fog) {
          cloudU.fogColor.value.copy(scene.fog.color);
          cloudU.fogNear.value = scene.fog.near; cloudU.fogFar.value = scene.fog.far * 1.6;
        }
        pm.color.setRGB(0.87, 0.91, 0.96).lerp(new THREE.Color(0x1a2238), night * 0.85);
        api.horizon = uni.uHorizon.value;
      },
      setWeather(wt) { api.weather = wt; },
    };
    return api;
  },
};

// ================================================================ fx (DOM overlays: vignette, hypoxia pulse, whiteout, flash)
export const fx = {
  createFX(renderer, scene, camera) {
    const root = document.createElement("div");
    root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2";
    const vig = document.createElement("div");
    vig.style.cssText = "position:absolute;inset:0;transition:none";
    const white = document.createElement("div");
    white.style.cssText = "position:absolute;inset:0;background:radial-gradient(ellipse at center, rgba(235,242,252,0.55), rgba(235,242,252,0.95));opacity:0";
    const flash = document.createElement("div");
    flash.style.cssText = "position:absolute;inset:0;background:#fff;opacity:0";
    root.append(white, vig, flash);
    document.body.appendChild(root);
    let hyp = 0, pulse = 0, fl = 0, flCol = "#fff", t = 0, ww = 0;
    return {
      root,
      render(dt) {
        t += dt;
        const beat = Math.pow(Math.max(0, Math.sin(t * (2.2 + hyp * 2))), 12) * hyp;
        const r = 75 - hyp * 38 - beat * 8;
        vig.style.background = `radial-gradient(ellipse at center, rgba(0,0,0,0) ${r * 0.6}%, rgba(20,8,40,${0.05 + hyp * 0.5}) ${r}%, rgba(8,4,20,${0.22 + hyp * 0.55}) 100%)`;
        white.style.opacity = String(ww);
        fl = Math.max(0, fl - dt * 2.5);
        flash.style.opacity = String(fl);
        flash.style.background = flCol;
        renderer.render(scene, camera);
      },
      setHypoxia(h, p = 0) { hyp = Math.min(1, Math.max(0, h)); pulse = p; },
      setWhiteout(w) { ww = Math.min(0.92, Math.max(0, w)); },
      setFlash(c) { fl = 0.6; flCol = typeof c === "number" ? "#" + c.toString(16).padStart(6, "0") : c || "#fff"; },
      resize() {},
      dispose() { root.remove(); },
    };
  },
  createSnow(scene) {
    const N = 1400;
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) p[i] = (Math.random() - 0.5) * 60;
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    const m = new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.8, depthWrite: false });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    scene.add(pts);
    return {
      points: pts,
      update(dt, wind, camPos, intensity) {
        m.opacity = Math.min(0.95, 0.15 + intensity * 0.8);
        pts.visible = intensity > 0.02;
        const wx = (wind?.[0] ?? 1) * (2 + intensity * 14), wz = (wind?.[1] ?? 0) * (2 + intensity * 14);
        for (let i = 0; i < N; i++) {
          let x = p[i * 3] + wx * dt, y = p[i * 3 + 1] - (1.2 + intensity * 2) * dt, z = p[i * 3 + 2] + wz * dt;
          if (x < -30) x += 60; else if (x > 30) x -= 60;
          if (z < -30) z += 60; else if (z > 30) z -= 60;
          if (y < -20) y += 40;
          p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
        }
        pts.position.set(camPos.x, camPos.y, camPos.z);
        g.attributes.position.needsUpdate = true;
      },
    };
  },
};

// ================================================================ audio (procedural WebAudio, minimal)
export const audio = {
  createAudio(opts = {}) {
    let ctx = opts.context || null, master = null, windG = null, windF = null, breathG = null, started = false, muted = false, vol = 0.8;
    let lp = null;
    const noiseBuf = () => {
      const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = b.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6 + (Math.random() * 2 - 1) * 0.05; }
      return b;
    };
    const blip = (f, dur = 0.12, type = "sine", g = 0.2, f2 = null) => {
      if (!started || muted) return;
      const o = ctx.createOscillator(), e = ctx.createGain();
      o.type = type; o.frequency.value = f;
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, ctx.currentTime + dur);
      e.gain.setValueAtTime(g, ctx.currentTime);
      e.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      o.connect(e); e.connect(lp); o.start(); o.stop(ctx.currentTime + dur + 0.02);
    };
    const thud = (g = 0.3, f = 900, dur = 0.15) => {
      if (!started || muted) return;
      const s = ctx.createBufferSource(); s.buffer = api._nb;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = 1.2;
      const e = ctx.createGain(); e.gain.setValueAtTime(g, ctx.currentTime); e.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      s.connect(bp); bp.connect(e); e.connect(lp); s.start(); s.stop(ctx.currentTime + dur + 0.05);
    };
    const api = {
      start() {
        if (started) return;
        try {
          ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
          if (ctx.state === "suspended") ctx.resume();
          master = ctx.createGain(); master.gain.value = vol;
          lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 18000;
          lp.connect(master); master.connect(ctx.destination);
          api._nb = noiseBuf();
          const w = ctx.createBufferSource(); w.buffer = api._nb; w.loop = true;
          windF = ctx.createBiquadFilter(); windF.type = "bandpass"; windF.frequency.value = 400; windF.Q.value = 0.6;
          windG = ctx.createGain(); windG.gain.value = 0.05;
          w.connect(windF); windF.connect(windG); windG.connect(lp); w.start();
          const br = ctx.createBufferSource(); br.buffer = api._nb; br.loop = true;
          const bf = ctx.createBiquadFilter(); bf.type = "bandpass"; bf.frequency.value = 1400; bf.Q.value = 0.8;
          breathG = ctx.createGain(); breathG.gain.value = 0;
          br.connect(bf); bf.connect(breathG); breathG.connect(lp); br.start();
          started = true;
        } catch (e) { started = false; }
      },
      update(dt, listener, world = {}) {
        if (!started) return;
        const t = ctx.currentTime;
        windG.gain.setTargetAtTime(0.03 + (world.wind ?? 0.2) * 0.22, t, 0.3);
        windF.frequency.setTargetAtTime(300 + (world.wind ?? 0.2) * 700, t, 0.5);
        const b = world.breath ?? 0;
        breathG.gain.setTargetAtTime(Math.pow(Math.max(0, Math.sin(b * Math.PI * 2)), 3) * (0.02 + (world.hypoxia ?? 0) * 0.06), t, 0.05);
        lp.frequency.setTargetAtTime(18000 - (world.hypoxia ?? 0) * 15000, t, 0.4);
      },
      event(name, d = {}) {
        switch (name) {
          case "step": thud(0.05, d.surface === "ice" ? 2400 : 700, 0.07); break;
          case "axe": thud(0.25, 1800, 0.1); break;
          case "slip": blip(300, 0.25, "sawtooth", 0.08, 120); break;
          case "fall": blip(700, 0.5, "triangle", 0.12, 200); break;
          case "arrest": thud(0.35, 300, 0.4); break;
          case "ropeTaut": blip(160, 0.18, "square", 0.06); break;
          case "gust": thud(0.25, 300, 1.2); break;
          case "avalanche": thud(0.3, 120, 2.0); break;
          case "icefall": thud(0.4, 200, 0.6); blip(1200, 0.08, "square", 0.05); break;
          case "o2": blip(d.on ? 900 : 300, 0.2, "sine", 0.08); break;
          case "camp": blip(523, 0.2, "triangle", 0.12); setTimeout(() => blip(659, 0.2, "triangle", 0.12), 150); setTimeout(() => blip(784, 0.35, "triangle", 0.12), 300); break;
          case "summit": [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.45, "triangle", 0.14), i * 180)); break;
          case "ping": blip(1320, 0.12, "sine", 0.1, 1760); break;
          case "hallucination": if (d.on) blip(200 + Math.random() * 600, 0.6, "sine", 0.03, 150); break;
          case "ui": blip(880, 0.05, "square", 0.04); break;
          default: break;
        }
      },
      mute(b) { muted = !!b; if (master) master.gain.value = muted ? 0 : vol; },
      setVolume(v) { vol = v; if (master && !muted) master.gain.value = v; },
      get started() { return started; },
    };
    return api;
  },
};
