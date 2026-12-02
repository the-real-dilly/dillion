// =====================================================================
// DILLY GONE MAD — INVASION MODE: MASSIVE-SCALE VISUAL LAYER
//  A combined-arms "set dressing" layer that runs on top of the gameplay
//  units in dgm-battle.js (it never changes the campaign rules):
//   - horizon fleet of instanced low-LOD ships (escorts, dock ships,
//     oilers, cruisers) + a far impostor band, naval gunfire both ways
//   - staggered landing-craft waves, hundreds of instanced infantry with
//     flip-book stride animation, armoured columns rolling off the craft
//   - bomber streams with contrails, fighter sweeps & dogfights, heli
//     swarms, paradrops, AA tracers and flak
//   - beach defences: trench line, sandbags, hedgehogs, wire, pillboxes,
//     extra AA and coastal guns
//   - FX: pooled billboard particles (fireballs, smoke columns, battlefield
//     haze, smoke screens, water plumes, wakes), debris, scorch decals,
//     craters, fire reflections on the water, volumetric searchlights,
//     ship damage states (fires, listing, sinking with bubbles & foam),
//     camera shake and near-miss audio
//  Tone: slapstick-safe — no gore; troops tumble, flee or surrender.
//  Budget: low / medium / high, auto-scaled from measured frame time.
//  Exposes window.DGM_EPIC (stats, setQuality, quality).
// =====================================================================
import { makeRealKit } from "./dgm-real-models.js";

function initEpic() {
  const C = window.DGM_CORE, BT = window.DGM_BATTLE;
  if (!C || !BT || window.DGM_EPIC) return;
  const { THREE, scene } = C;
  const R = makeRealKit(C), K = R.lib, M = R.M;
  const PI = Math.PI, HP = PI / 2, TAU = PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const wrapA = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };
  const lin = (hex) => { const c = new THREE.Color(hex); return [Math.pow(c.r, 2.2), Math.pow(c.g, 2.2), Math.pow(c.b, 2.2)]; };

  // ---------------------------------------------------------------- geography (Pepino Beach)
  const BEACH = { x0: -270, x1: 190, road: 336, trench: 352, sand: 358, shore: 372, surf: 384, land: 389 };
  const WIND = { x: 2.2, z: -1.1 };
  const seaY = (x, z) => (C.oceanSurfaceY ? C.oceanSurfaceY(x, z) : -0.9);
  const gH = (x, z) => C.groundH(x, z);
  const isWater = (x, z) => z > BEACH.shore - 2 && gH(x, z) < seaY(x, z) + 0.15;

  // ---------------------------------------------------------------- quality / budgets
  const BUDGET = {
    low: { ships: 10, far: 1, lc: 10, inf: 150, ally: 70, tanks: 8, bombers: 6, fighters: 8, helis: 6, para: 12, tracers: 160, smoke: 800, fire: 400, decals: 70, craters: 30, debris: 90, shells: 10, fires: 8, beams: 4, rate: 0.5, shadows: false },
    medium: { ships: 18, far: 1, lc: 20, inf: 270, ally: 120, tanks: 16, bombers: 9, fighters: 14, helis: 10, para: 20, tracers: 280, smoke: 1500, fire: 700, decals: 120, craters: 60, debris: 170, shells: 18, fires: 14, beams: 8, rate: 0.75, shadows: false },
    high: { ships: 26, far: 1, lc: 30, inf: 420, ally: 180, tanks: 24, bombers: 12, fighters: 20, helis: 14, para: 28, tracers: 420, smoke: 2400, fire: 1100, decals: 170, craters: 90, debris: 260, shells: 28, fires: 20, beams: 10, rate: 1, shadows: true }
  };
  const CAP = BUDGET.high;
  const QS = { level: "high", locked: false, ema: 16, lowT: 0, highT: 0, last: 0, frameMs: 0 };
  { const qp = new URLSearchParams(location.search).get("epic"); if (BUDGET[qp]) { QS.level = qp; QS.locked = true; } else if (window.DGM && DGM.q === "low") QS.level = "low"; }
  let BG = BUDGET[QS.level];
  function setQuality(l, lock = true) { if (!BUDGET[l]) return; QS.level = l; QS.locked = !!lock; BG = BUDGET[l]; applyShadows(); }
  // frame-time probe (real presented frames, not simulation ticks)
  (function probe(t) { if (QS.last) { const d = t - QS.last; if (d < 500) { QS.frameMs = d; QS.ema = lerp(QS.ema, d, 0.06); } } QS.last = t; requestAnimationFrame(probe); })(0);
  function autoQuality(dt) {
    if (QS.locked || !document.hasFocus || document.hidden) return;
    const order = ["low", "medium", "high"], i = order.indexOf(QS.level);
    if (QS.ema > 38) { QS.lowT += dt; QS.highT = 0; if (QS.lowT > 3 && i > 0) { setQuality(order[i - 1], false); QS.lowT = 0; } }
    else if (QS.ema < 21) { QS.highT += dt; QS.lowT = 0; if (QS.highT > 8 && i < 2) { setQuality(order[i + 1], false); QS.highT = 0; } }
    else { QS.lowT = 0; QS.highT = 0; }
  }

  // ---------------------------------------------------------------- shared textures (2×2 atlas: puff, ring, scorch, glow)
  const ATLAS = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 256; const x = cv.getContext("2d");
    const tile = (i, fn) => { x.save(); x.translate((i % 2) * 128, (i >> 1) * 128); x.beginPath(); x.rect(0, 0, 128, 128); x.clip(); fn(); x.restore(); };
    tile(0, () => { for (let k = 0; k < 26; k++) { const px = 64 + rnd(-22, 22), py = 64 + rnd(-22, 22), r = rnd(18, 36); const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, "rgba(255,255,255,0.32)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } const g = x.createRadialGradient(64, 64, 10, 64, 64, 62); g.addColorStop(0, "rgba(255,255,255,0.35)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
    tile(1, () => { for (let k = 0; k < 300; k++) { const a = Math.random() * TAU, r = rnd(40, 60); x.fillStyle = `rgba(255,255,255,${rnd(0.15, 0.6)})`; x.beginPath(); x.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, rnd(2, 6), 0, 7); x.fill(); } });
    tile(2, () => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, "rgba(10,9,8,0.95)"); g.addColorStop(0.55, "rgba(25,22,18,0.7)"); g.addColorStop(1, "rgba(40,34,26,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); for (let k = 0; k < 14; k++) { const a = Math.random() * TAU; x.strokeStyle = "rgba(15,13,11,0.5)"; x.lineWidth = rnd(2, 5); x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + Math.cos(a) * rnd(40, 62), 64 + Math.sin(a) * rnd(40, 62)); x.stroke(); } });
    tile(3, () => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 63); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
    const t = new THREE.CanvasTexture(cv); t.generateMipmaps = true; return t;
  })();

  // ---------------------------------------------------------------- pooled billboard particle system (instanced, one draw call each)
  const VS = `
    attribute vec4 off; attribute vec4 col; attribute vec3 rs;
    varying vec4 vC; varying vec2 vUv;
    #include <fog_pars_vertex>
    void main() {
      vC = col; vUv = (uv + vec2(mod(rs.z, 2.0), 1.0 - floor(rs.z / 2.0))) * 0.5;
      float c = cos(rs.x), s = sin(rs.x);
      vec2 p = vec2(position.x * rs.y, position.y);
      p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) * off.w;
      #ifdef FLAT
        vec4 mvPosition = modelViewMatrix * vec4(off.xyz + vec3(p.x, 0.0, p.y), 1.0);
      #else
        vec4 mvPosition = modelViewMatrix * vec4(off.xyz, 1.0); mvPosition.xy += p;
      #endif
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`;
  const FS = `
    uniform sampler2D map; varying vec4 vC; varying vec2 vUv;
    #include <fog_pars_fragment>
    void main() {
      vec4 t = texture2D(map, vUv);
      gl_FragColor = vec4(vC.rgb * t.rgb, vC.a * t.a);
      if (gl_FragColor.a < 0.004) discard;
      #ifdef ADD
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float ff = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float ff = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor.a *= 1.0 - ff;
        #endif
      #else
        #include <fog_fragment>
      #endif
      #include <tonemapping_fragment>
    }`;
  function BB(cap, add, flat, order = 0) {
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1); g.index = base.index; g.setAttribute("position", base.attributes.position); g.setAttribute("uv", base.attributes.uv);
    const off = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), rs = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    for (const a of [off, col, rs]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("off", off); g.setAttribute("col", col); g.setAttribute("rs", rs); g.instanceCount = 0;
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]); u.map.value = ATLAS;
    const defines = {}; if (add) defines.ADD = 1; if (flat) defines.FLAT = 1;
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, defines, transparent: true, depthWrite: false, fog: true, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = order;
    const N = cap, F = (n) => new Float32Array(n);
    const P = { px: F(N), py: F(N), pz: F(N), vx: F(N), vy: F(N), vz: F(N), age: F(N), life: F(N), s0: F(N), s1: F(N), r0: F(N), g0: F(N), b0: F(N), r1: F(N), g1: F(N), b1: F(N), a0: F(N), rot: F(N), rv: F(N), grav: F(N), drag: F(N), asp: F(N), tile: F(N), fin: F(N), wind: F(N), floor: F(N) };
    const S = { mesh, P, n: 0, cap, budget: cap, off, col, rs };
    S.spawn = (o) => {
      if (S.n >= Math.min(S.cap, S.budget)) return -1;
      const i = S.n++;
      P.px[i] = o.x; P.py[i] = o.y; P.pz[i] = o.z; P.vx[i] = o.vx || 0; P.vy[i] = o.vy || 0; P.vz[i] = o.vz || 0;
      P.age[i] = 0; P.life[i] = o.life || 1; P.s0[i] = o.s0 || 1; P.s1[i] = o.s1 ?? P.s0[i];
      const c0 = o.c0 || [1, 1, 1], c1 = o.c1 || c0; P.r0[i] = c0[0]; P.g0[i] = c0[1]; P.b0[i] = c0[2]; P.r1[i] = c1[0]; P.g1[i] = c1[1]; P.b1[i] = c1[2];
      P.a0[i] = o.a ?? 1; P.rot[i] = o.rot ?? Math.random() * TAU; P.rv[i] = o.rv ?? rnd(-0.4, 0.4); P.grav[i] = o.grav || 0; P.drag[i] = o.drag || 0; P.asp[i] = o.asp || 1; P.tile[i] = o.tile || 0; P.fin[i] = o.fin ?? 0.08; P.wind[i] = o.wind ?? 0; P.floor[i] = o.floor ?? -1e9;
      return i;
    };
    S.kill = (i) => { const j = --S.n; if (i !== j) for (const k in P) P[k][i] = P[k][j]; };
    S.update = (dt) => {
      const o = off.array, c = col.array, r = rs.array;
      for (let i = 0; i < S.n; i++) {
        P.age[i] += dt; if (P.age[i] >= P.life[i]) { S.kill(i); i--; continue; }
        const dr = P.drag[i] ? Math.exp(-P.drag[i] * dt) : 1;
        P.vx[i] = (P.vx[i] + WIND.x * P.wind[i] * dt) * dr; P.vz[i] = (P.vz[i] + WIND.z * P.wind[i] * dt) * dr; P.vy[i] = (P.vy[i] - P.grav[i] * dt) * dr;
        P.px[i] += P.vx[i] * dt; P.py[i] += P.vy[i] * dt; P.pz[i] += P.vz[i] * dt; if (P.py[i] < P.floor[i]) { P.py[i] = P.floor[i]; P.vy[i] = 0; }
        P.rot[i] += P.rv[i] * dt;
      }
      for (let i = 0; i < S.n; i++) {
        const k = P.age[i] / P.life[i], fi = P.fin[i] > 0 ? Math.min(1, k / P.fin[i]) : 1;
        o[i * 4] = P.px[i]; o[i * 4 + 1] = P.py[i]; o[i * 4 + 2] = P.pz[i]; o[i * 4 + 3] = P.s0[i] + (P.s1[i] - P.s0[i]) * Math.sqrt(k);
        c[i * 4] = P.r0[i] + (P.r1[i] - P.r0[i]) * k; c[i * 4 + 1] = P.g0[i] + (P.g1[i] - P.g0[i]) * k; c[i * 4 + 2] = P.b0[i] + (P.b1[i] - P.b0[i]) * k; c[i * 4 + 3] = P.a0[i] * fi * (1 - k * k);
        r[i * 3] = P.rot[i]; r[i * 3 + 1] = P.asp[i]; r[i * 3 + 2] = P.tile[i];
      }
      g.instanceCount = S.n;
      for (const a of [off, col, rs]) { a.needsUpdate = true; a.updateRange.count = S.n * a.itemSize; }
    };
    S.clear = () => { S.n = 0; g.instanceCount = 0; };
    return S;
  }
  const SMOKE = BB(CAP.smoke, false, false, 3), FIRE = BB(CAP.fire, true, false, 5), DECAL = BB(700, false, true, 1), SCORCH = BB(CAP.decals, false, true, 1), GLOWF = BB(260, true, true, 2);
  // DECAL: short-lived water foam / wakes / rotor wash; SCORCH: long-lived ground scorch & oil slicks

  // ---------------------------------------------------------------- instanced unit pools (matrix-packed every frame, CPU frustum culling)
  const frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, "YXZ"), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
  let camX = 0, camY = 0, camZ = 0;
  function Pool(geo, mat, cap, opt = {}) {
    const im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.frustumCulled = false; im.castShadow = !!opt.shadow; im.receiveShadow = !!opt.recv;
    if (opt.color) { im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    geo.computeBoundingSphere(); const rad = (geo.boundingSphere ? geo.boundingSphere.radius : 5) * (opt.radScale || 1);
    const P = { im, cap, rad, shadowable: !!opt.shadow, n: 0 };
    P.begin = () => { P.n = 0; };
    P.add = (x, y, z, yaw = 0, pitch = 0, roll = 0, sc = 1, col = null, sy = sc) => {
      if (P.n >= cap) return false;
      _sph.center.set(x, y, z); _sph.radius = P.rad * Math.max(sc, sy);
      if (!frustum.intersectsSphere(_sph)) return false;
      _p.set(x, y, z); _q.setFromEuler(_e.set(pitch, yaw, roll, "YXZ")); _s.set(sc, sy, sc);
      im.setMatrixAt(P.n, _m.compose(_p, _q, _s)); if (col && im.instanceColor) im.setColorAt(P.n, col);
      P.n++; return true;
    };
    P.end = () => { im.count = P.n; im.instanceMatrix.needsUpdate = true; im.instanceMatrix.updateRange.count = P.n * 16; if (im.instanceColor) { im.instanceColor.needsUpdate = true; im.instanceColor.updateRange.count = P.n * 3; } };
    return P;
  }
  const POOLS = [];
  const pool = (...a) => { const p = Pool(...a); POOLS.push(p); return p; };
  function applyShadows() { for (const p of POOLS) p.im.castShadow = p.shadowable && BG.shadows; }

  // ---------------------------------------------------------------- unit geometry (single merged, vertex-coloured, low-poly)
  const lowSph = new THREE.SphereGeometry(1, 7, 5), hemi = new THREE.SphereGeometry(1, 8, 4, 0, TAU, 0, HP), cyl6 = new THREE.CylinderGeometry(1, 1, 1, 6), boxG = new THREE.BoxGeometry(1, 1, 1);
  const MX = K.MX;
  function geoOf(fn, mat = "paint") { const B = K.Builder().use(mat); fn(B); const all = []; for (const k in B.buckets) all.push(...B.buckets[k].base, ...B.buckets[k].hi); const g = K.mergeParts(all); K.boxUV(g, K.UVS[mat] || 0.25); return g; }
  const bx = (B, x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) => B.geo(boxG, MX(x, y, z, rx, ry, rz, w, h, d), c);
  const cy = (B, x0, y0, z0, x1, y1, z1, r, c) => B.geo(cyl6, K.oriM((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, r, Math.hypot(x1 - x0, y1 - y0, z1 - z0), r), c);
  // infantry: 0 stride A, 1 stride B, 2 hands up (surrender), 3 kneeling aim
  function trooperGeo(side, pose) {
    const E = side === "enemy";
    const uni = E ? 0x8b5a46 : 0x5b6a3a, vest = E ? 0x6b4436 : 0x7d7252, helm = E ? 0xa83232 : 0x4f5d32, skin = 0xd6a98a, boot = 0x1d1b19;
    return geoOf((B) => {
      const k = pose === 3 ? -0.38 : 0;
      bx(B, 0, 1.2 + k, 0, 0.44, 0.55, 0.26, uni); bx(B, 0, 1.24 + k, 0.02, 0.47, 0.38, 0.31, vest); bx(B, 0, 1.27 + k, -0.22, 0.32, 0.4, 0.18, vest); bx(B, 0, 0.95 + k, 0, 0.38, 0.14, 0.24, uni);
      B.geo(lowSph, MX(0, 1.6 + k, 0.01, 0, 0, 0, 0.11, 0.125, 0.115), skin); B.geo(hemi, MX(0, 1.64 + k, 0, 0, 0, 0, 0.15, 0.12, 0.16), helm);
      if (pose === 3) { // kneel: right knee down, left foot forward
        cy(B, -0.11, 0.57, 0, -0.11, 0.5, 0.45, 0.085, uni); cy(B, -0.11, 0.5, 0.45, -0.11, 0.05, 0.45, 0.075, uni); bx(B, -0.11, 0.05, 0.52, 0.12, 0.1, 0.26, boot);
        cy(B, 0.11, 0.57, 0, 0.11, 0.12, 0.25, 0.085, uni); cy(B, 0.11, 0.12, 0.25, 0.11, 0.08, -0.3, 0.075, uni); bx(B, 0.11, 0.08, -0.4, 0.12, 0.12, 0.22, boot);
      } else {
        const a = pose === 0 ? 0.42 : pose === 1 ? -0.42 : 0.05;
        for (const [s, ang] of [[-1, a], [1, -a]]) { const fx = s * 0.11, kz = Math.sin(ang) * 0.48, ky = 0.93 - Math.cos(ang) * 0.48; cy(B, fx, 0.93, 0, fx, ky, kz, 0.085, uni); const fz = kz + Math.sin(ang * 0.4) * 0.42, fy = ky - 0.42; cy(B, fx, ky, kz, fx, Math.max(0.06, fy), fz, 0.075, uni); bx(B, fx, 0.06, fz + 0.06, 0.12, 0.11, 0.26, boot); }
      }
      if (pose === 2) { // hands up (+ white napkin flag for the Tomato troops)
        for (const s of [-1, 1]) { cy(B, s * 0.24, 1.42, 0, s * 0.33, 1.78, 0.04, 0.06, uni); cy(B, s * 0.33, 1.78, 0.04, s * 0.32, 2.05, 0.06, 0.055, uni); B.geo(lowSph, MX(s * 0.32, 2.1, 0.06, 0, 0, 0, 0.06, 0.06, 0.06), skin); }
        if (E) { cy(B, 0.32, 2.0, 0.06, 0.36, 2.75, 0.06, 0.018, 0x6b4a2a); bx(B, 0.55, 2.6, 0.06, 0.38, 0.26, 0.02, 0xf4f4f0); }
      } else {
        const rk = k;
        cy(B, -0.24, 1.42 + rk, 0, -0.18, 1.16 + rk, 0.28, 0.06, uni); cy(B, -0.18, 1.16 + rk, 0.28, 0.02, 1.2 + rk, 0.5, 0.055, uni);
        cy(B, 0.24, 1.42 + rk, 0, 0.2, 1.18 + rk, 0.18, 0.06, uni); cy(B, 0.2, 1.18 + rk, 0.18, 0.08, 1.18 + rk, 0.3, 0.055, uni);
        bx(B, 0.06, 1.24 + rk, 0.42, 0.06, 0.1, 0.86, 0x1d1f21); bx(B, 0.06, 1.12 + rk, 0.36, 0.05, 0.16, 0.08, 0x1d1f21);
      }
    }, "armor");
  }
  function tankGeo(side) {
    const E = side === "enemy", c1 = E ? 0x7a6b4c : 0x5d6a40, c2 = E ? 0x5e5238 : 0x4b5634, tr = 0x232425;
    return geoOf((B) => {
      bx(B, 0, 1.05, 0, 3.4, 0.9, 7.0, c1); bx(B, 0, 1.1, 3.6, 3.3, 0.6, 0.9, c1, 0.45); bx(B, 0, 1.5, -2.6, 3.2, 0.25, 1.7, c2);
      for (const s of [-1, 1]) { bx(B, s * 1.75, 0.6, 0, 0.6, 0.9, 7.2, tr); bx(B, s * 1.82, 1.15, 0, 0.12, 0.45, 7.0, c2); for (let i = 0; i < 6; i++) B.geo(cyl6, MX(s * 1.75, 0.5, -2.7 + i * 1.08, 0, 0, HP, 0.42, 0.62, 0.42), 0x2e3030); }
      bx(B, 0, 1.9, -0.2, 2.6, 0.75, 3.2, c1); bx(B, 0, 1.92, 1.5, 2.2, 0.62, 0.8, c1, 0, 0, 0); if (E) for (let i = 0; i < 6; i++) bx(B, -1.1 + (i % 3) * 1.1, 2.35, 0.6 + (i > 2 ? 0.6 : 0), 0.8, 0.12, 0.5, 0x8a7a55, 0.3);
      B.geo(cyl6, MX(0, 1.95, 4.1, HP, 0, 0, 0.12, 4.6, 0.12), 0x2b2d2a); B.geo(cyl6, MX(0, 1.95, 2.4, HP, 0, 0, 0.2, 1.0, 0.2), c2);
      B.geo(cyl6, MX(0.7, 2.45, -0.6, 0, 0, 0, 0.32, 0.3, 0.32), c2);
    }, "armor");
  }
  function lcuGeo() { // landing craft utility, ramp at +Z
    return geoOf((B) => {
      bx(B, 0, 0.4, 0, 6.8, 1.6, 20, 0x6c7178); for (const s of [-1, 1]) bx(B, s * 3.25, 1.8, -0.5, 0.3, 1.6, 18, 0x7a8087);
      bx(B, 0, 1.25, 0.5, 5.9, 0.12, 17, 0x4a4f55); bx(B, 0, 1.9, 10.1, 6.4, 2.6, 0.3, 0x80868d, 0.22);
      bx(B, 2.2, 2.6, -8.2, 2.0, 2.4, 2.8, 0x8a9097); bx(B, 2.2, 3.4, -6.8, 1.8, 0.6, 0.1, 0x16202a); bx(B, -2.6, 2.0, -9.2, 1.0, 1.0, 1.0, 0x5a5f66);
      bx(B, 0, -0.35, 0, 6.6, 0.3, 20.2, 0x6e2a22); B.geo(cyl6, MX(2.2, 4.4, -8.8, 0, 0, 0, 0.06, 1.8, 0.06), 0x222222);
    }, "hull");
  }
  function hoverGeo() { // air-cushion landing craft
    return geoOf((B) => {
      bx(B, 0, 0.7, 0, 13.5, 1.6, 24, 0x2a2c30); bx(B, 0, 1.7, 0, 12.4, 0.5, 23, 0x6f767e);
      for (const s of [-1, 1]) { bx(B, s * 5.4, 3.0, -1, 1.6, 2.2, 18, 0x7b838b); B.geo(new THREE.TorusGeometry(1, 0.18, 5, 14), MX(s * 3.1, 4.6, -10.2, 0, 0, 0, 2.6, 2.6, 3.4), 0x63696f); bx(B, s * 3.1, 4.6, -10.0, 0.2, 4.6, 0.35, 0x2c2f33); B.geo(cyl6, MX(s * 3.1, 7.8, -11.2, 0, 0, 0, 0.12, 1.2, 0.12), 0x2c2f33); }
      bx(B, 4.9, 5.2, 6, 1.5, 1.4, 2.6, 0x8a929a); bx(B, 4.9, 5.4, 7.3, 1.3, 0.5, 0.05, 0x16202a); bx(B, 0, 2.0, 11.6, 6.5, 0.4, 2.2, 0x55595e, 0.3);
    }, "hull");
  }
  function shipGeo(kind) {
    const TG = 0x8794a1, TL = 0x96a2ae, DK = 0x5b5f63;
    return geoOf((B) => {
      const spec = { dd: [150, 17, 5.2, 7.4], ff: [120, 14, 4.6, 6.6], lpd: [190, 30, 7, 12.5], ao: [200, 28, 9, 9], cg: [172, 18, 6, 8.2] }[kind];
      const [L, Bm, T, D] = spec;
      const H = K.shipHull({ L, B: Bm, T, D, N: 14, sheer: 2, hull: TG, boot: 0x7a2620, deck: DK, entry: 1.6, bowStart: 0.55, rake: 0.5 });
      B.geo(H.geo, null, null);
      if (kind === "dd" || kind === "cg") {
        bx(B, 0, D + 3.2, 10, Bm * 0.7, 6.5, 26, TL); bx(B, 0, D + 7.8, 14, Bm * 0.5, 3.5, 9, TL); bx(B, 0, D + 3, -22, Bm * 0.6, 4.4, 14, TL);
        bx(B, 0, D + 8.5, -2, 3.2, 8, 5, 0x3b3e42); B.geo(cyl6, MX(0, D + 15, 12, 0, 0, 0, 0.5, 14, 0.5), 0x5c636c); bx(B, 0, D + 18, 12, 0.6, 0.6, 7, 0x5c636c);
        bx(B, 0, D + 1.2, L * 0.33, 3.4, 2.2, 4.4, TL); B.geo(cyl6, MX(0, D + 1.5, L * 0.33 + 4.5, HP, 0, 0, 0.22, 5, 0.22), 0x3c4249);
        if (kind === "cg") { bx(B, 0, D + 1.4, -L * 0.33, 3.6, 2.4, 4.6, TL); bx(B, 0, D + 6, -10, Bm * 0.6, 8, 10, TL); }
      } else if (kind === "ff") {
        bx(B, 0, D + 2.8, 6, Bm * 0.7, 5.6, 22, TL); bx(B, 0, D + 6.8, 8, Bm * 0.5, 2.8, 8, TL); bx(B, 0, D + 6, -6, 3, 5, 4.5, 0x3b3e42); B.geo(cyl6, MX(0, D + 12, 8, 0, 0, 0, 0.45, 12, 0.45), 0x5c636c); bx(B, 0, D + 1, L * 0.32, 2.8, 2, 3.8, TL);
      } else if (kind === "lpd") {
        bx(B, 0, D + 5, 30, Bm * 0.85, 10, 50, TL); bx(B, 0, D + 12, 34, Bm * 0.6, 4, 20, TL); for (const s of [-1, 1]) B.geo(cyl6, MX(s * 6, D + 22, 32, 0, 0, 0, 0.9, 16, 0.9), 0x6f7a85);
        bx(B, 0, D + 0.15, -45, Bm * 0.9, 0.3, 80, 0x4a4e52); bx(B, 0, D - 3, -L / 2 + 1, Bm * 0.7, 5, 0.5, 0x1d2024);
      } else { // oiler / supply ship
        bx(B, 0, D + 6, -L * 0.38, Bm * 0.85, 12, 26, TL); bx(B, 0, D + 13, -L * 0.38, Bm * 0.6, 3, 16, 0xe5e7eb); bx(B, 0, D + 4, -L * 0.42 - 6, 5, 8, 5, 0x3b3e42);
        for (let i = 0; i < 4; i++) { const z = -30 + i * 26; for (const s of [-1, 1]) B.geo(cyl6, MX(s * 6, D + 6, z, 0, 0, 0, 0.5, 12, 0.5), 0x9aa3ac); bx(B, 0, D + 12, z, 13, 0.6, 0.6, 0x9aa3ac); }
        bx(B, 0, D + 3, L * 0.38, Bm * 0.6, 6, 14, TL);
      }
    }, "hull");
  }
  function bomberGeo() {
    return geoOf((B) => {
      const W = 0xe8ebee, G2 = 0xb8c0c8;
      B.loft([K.ell(26, 0.2, 0.2, 0, 10), K.ell(22, 1.6, 1.5, 0, 10), K.ell(10, 2.6, 2.2, 0.2, 10), K.ell(-12, 2.4, 2.1, 0.3, 10), K.ell(-24, 1.0, 1.3, 0.8, 10), K.ell(-27, 0.2, 0.6, 1.2, 10)], W);
      for (const s of [-1, 1]) {
        B.geo(boxG, MX(s * 13, -0.2, -4, 0, s * 0.62, 0, 22, 0.5, 5.5), W); B.geo(boxG, MX(s * 4.2, -0.6, 3, 0, 0, 0, 4, 1.2, 14), G2);
        for (const o of [1.2, 3.6]) B.geo(cyl6, MX(s * o, -1.8, -6, HP, 0, 0, 0.9, 7, 0.9), G2);
        B.geo(boxG, MX(s * 4.5, 1.0, -24, 0, s * 0.5, 0, 8, 0.35, 3.5), W);
      }
      B.geo(boxG, MX(0, 5, -22, 0, 0, 0, 0.5, 8, 5), W);
    }, "air");
  }
  function heliGeo(side) {
    const E = side === "enemy", c = E ? 0x5d6440 : 0x4a5a3a;
    return geoOf((B) => {
      B.loft([K.ell(6.5, 0.3, 0.5, 1.4, 10), K.ell(5.2, 1.0, 1.1, 1.5, 10), K.ell(1.5, 1.35, 1.45, 1.7, 10), K.ell(-2.5, 1.0, 1.15, 1.9, 10), K.ell(-4.2, 0.4, 0.55, 2.3, 10)], c);
      B.geo(cyl6, MX(0, 2.4, -8, HP, 0, 0, 0.28, 8.5, 0.28), c); B.geo(boxG, MX(0, 3.4, -12, 0, 0, 0, 0.2, 2.6, 1.6), c);
      B.geo(boxG, MX(0, 1.4, -0.5, 0, 0, 0, 5.4, 0.2, 1.1), c); for (const s of [-1, 1]) B.geo(cyl6, MX(s * 2.4, 1.1, 0, HP, 0, 0, 0.18, 1.8, 0.18), 0x2b2d2a);
      B.geo(boxG, MX(0, 1.9, 5.1, 0.35, 0, 0, 1.4, 0.8, 1.2), 0x16202a); B.geo(cyl6, MX(0, 3.3, 0, 0, 0, 0, 0.32, 0.9, 0.32), 0x2a2d30);
      for (const s of [-1, 1]) B.geo(boxG, MX(s * 0.9, 0.2, 0.5, 0, 0, 0, 0.12, 0.12, 4.5), 0x2b2d2a);
    }, "camo");
  }
  function transportGeo() {
    return geoOf((B) => {
      const c = 0x7c8780;
      B.loft([K.ell(15, 0.3, 0.4, 0.2, 10), K.ell(13, 1.8, 1.9, 0.2, 10), K.ell(4, 2.3, 2.4, 0, 10), K.ell(-8, 2.2, 2.3, 0.3, 10), K.ell(-14, 0.9, 1.2, 1.6, 10), K.ell(-16, 0.3, 0.5, 2.4, 10)], c);
      B.geo(boxG, MX(0, 2.3, 1, 0, 0, 0, 40, 0.5, 4.4), c); for (const o of [-13, -6.5, 6.5, 13]) { B.geo(cyl6, MX(o, 1.5, 2.5, HP, 0, 0, 0.75, 5, 0.75), 0x5c6560); B.geo(boxG, MX(o, 1.5, 5.1, 0, 0, 0, 3.6, 0.1, 0.25), 0x222); }
      B.geo(boxG, MX(0, 5, -13.5, 0, 0, 0, 0.4, 6, 3.6), c); B.geo(boxG, MX(0, 2.3, -14, 0, 0, 0, 13, 0.3, 3), c);
    }, "air");
  }
  const chuteGeo = geoOf((B) => { B.geo(hemi, MX(0, 5.2, 0, 0, 0, 0, 3.6, 2.2, 3.6), 0xe7e2cf); for (const [x, z] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) cy(B, x, 5.2, z, 0, 2.0, 0, 0.02, 0x333333); }, "paint");
  const debrisGeo = new THREE.BoxGeometry(1, 0.5, 0.8);
  const craterGeo = (() => { const pts = []; for (let i = 0; i <= 8; i++) { const r = i / 8; pts.push(new THREE.Vector2(r, r < 0.6 ? 0.03 + r * 0.1 : r < 0.8 ? 0.12 + (r - 0.6) * 1.3 : Math.max(0, 0.38 - (r - 0.8) * 1.9))); } const g = new THREE.LatheGeometry(pts, 12); const n = g.attributes.position.count, cA = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = Math.hypot(g.attributes.position.getX(i), g.attributes.position.getZ(i)); const v = r < 0.55 ? 0.11 : r < 0.85 ? 0.32 : 0.45; cA[i * 3] = v * 1.15; cA[i * 3 + 1] = v; cA[i * 3 + 2] = v * 0.78; } g.setAttribute("color", new THREE.BufferAttribute(cA, 3)); return g; })();
  const rotorGeo = new THREE.CircleGeometry(1, 16).rotateX(-HP);

  // ---------------------------------------------------------------- pools
  const SH = true;
  const INF = { enemy: [0, 1, 2, 3].map((p) => pool(trooperGeo("enemy", p), M.armor, CAP.inf + CAP.para, { shadow: SH })), ally: [0, 1, 2, 3].map((p) => pool(trooperGeo("ally", p), M.armor, CAP.ally + 40, { shadow: SH })) };
  const TANK = { enemy: pool(tankGeo("enemy"), M.armor, CAP.tanks, { shadow: SH, color: true }), ally: pool(tankGeo("ally"), M.armor, 12, { shadow: SH, color: true }) };
  const LCU = pool(lcuGeo(), M.hull, CAP.lc, { shadow: SH, color: true }), LCAC = pool(hoverGeo(), M.hull, CAP.lc, { shadow: SH, color: true });
  const SHIPK = ["dd", "ff", "lpd", "ao", "cg"]; const SHIP = {}; for (const k of SHIPK) SHIP[k] = pool(shipGeo(k), M.hull, CAP.ships + 8, { color: true });
  const BOMB = pool(bomberGeo(), M.air, CAP.bombers + 4), TRANS = pool(transportGeo(), M.air, 6);
  const flo = R.fighterLo("flanker"), alo = R.fighterLo("hornet");
  const FIGHT = { enemy: pool(flo.geo, flo.mat, CAP.fighters), ally: pool(alo.geo, alo.mat, CAP.fighters) };
  const HELI = { enemy: pool(heliGeo("enemy"), M.camo, CAP.helis), ally: pool(heliGeo("ally"), M.camo, 6) };
  const ROTOR = pool(rotorGeo, M.blur, CAP.helis + 6);
  const CHUTE = pool(chuteGeo, M.paint, CAP.para + 8);
  const DEBRIS = pool(debrisGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), CAP.debris, { color: true });
  const CRATER = pool(craterGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), CAP.craters, { recv: true });
  const TRACER = pool(new THREE.BoxGeometry(0.2, 0.2, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), CAP.tracers, { color: true, radScale: 30 });
  // volumetric searchlight beams (instanced cone with a soft-edge additive shader)
  const BEAM = (() => {
    const geo = new THREE.CylinderGeometry(1, 0.06, 1, 20, 1, true).translate(0, 0.5, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { inten: { value: 0.24 } }]), fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV;
        #include <fog_pars_vertex>
        void main(){ vY = position.y; vec4 wp = vec4(position,1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp; vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          #else
            vN = normalize(normalMatrix * normal);
          #endif
          vec4 mvPosition = modelViewMatrix * wp; vV = -mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float inten; varying float vY; varying vec3 vN; varying vec3 vV;
        #include <fog_pars_fragment>
        void main(){ float rim = abs(dot(normalize(vN), normalize(vV))); float a = inten * pow(1.0 - vY, 1.6) * pow(rim, 2.2) * smoothstep(0.0, 0.04, vY);
          #ifdef USE_FOG
            #ifdef FOG_EXP2
              a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * 0.5);
            #endif
          #endif
          gl_FragColor = vec4(vec3(1.0, 0.96, 0.84) * a, a); }`
    });
    return pool(geo, mat, 16, { radScale: 400 });
  })();
  BEAM.im.renderOrder = 4;

  // ---------------------------------------------------------------- static beach defences (merged, added only during the battle)
  const DEF = new THREE.Group(); DEF.name = "epic-defences";
  const AAPOS = [], GUNPOS = [], BEAMPOS = [];
  (() => {
    const Bd = K.Builder();
    const sand = 0xb59a6a, bag = 0x9c8a62, bag2 = 0x857552, wood = 0x6b5638, conc = 0x9a9a92, steel = 0x3c3a36;
    // trench line: dark trench floor, plank revetments, double sandbag parapet facing the sea (zig-zag)
    for (let x = BEACH.x0; x < BEACH.x1; x += 12) {
      const z = BEACH.trench + ((x / 12) % 2 ? 1.2 : -1.2), y = Math.max(0.2, gH(x, z));
      Bd.use("paint"); bx(Bd, x + 6, y + 0.02, z, 12.2, 0.06, 2.0, 0x3a3228);
      Bd.use("tile"); for (let k = 0; k < 6; k++) { bx(Bd, x + 1 + k * 2, y + 0.35, z + 1.3, 1.9, 0.45, 0.9, k % 2 ? bag : bag2, 0, rnd(-0.08, 0.08)); bx(Bd, x + 2 + k * 2, y + 0.75, z + 1.25, 1.8, 0.4, 0.85, k % 2 ? bag2 : bag); }
      Bd.use("paint"); bx(Bd, x + 6, y + 0.25, z - 1.05, 12, 0.5, 0.12, wood);
    }
    // sandbag gun pits & bunkers
    for (const x of [-235, -150, -60, 30, 120]) {
      const z = BEACH.trench - 5, y = Math.max(0.2, gH(x, z));
      Bd.use("paint"); Bd.prism([[x - 4, z - 3], [x + 4, z - 3], [x + 5, z + 2.5], [x - 5, z + 2.5]], y, 2.4, conc, 0.85, 0.8); bx(Bd, x, y + 1.6, z + 2.2, 6, 0.35, 0.3, 0x111111);
      GUNPOS.push([x, y + 2.4, z]);
    }
    for (const x of [-195, -105, -15, 75, 160]) { const z = BEACH.sand - 4, y = Math.max(0.2, gH(x, z)); Bd.use("tile"); for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; bx(Bd, x + Math.cos(a) * 4, y + 0.45, z + Math.sin(a) * 4, 2.0, 0.9, 1.0, k % 2 ? bag : bag2, 0, -a); } AAPOS.push([x, y + 0.2, z]); }
    // Czech hedgehogs in the surf + barbed wire on stakes along the sand
    Bd.use("steel");
    for (let x = BEACH.x0 + 8; x < BEACH.x1; x += rnd(14, 22)) { const z = rnd(BEACH.shore - 2, BEACH.surf + 4), y = Math.max(seaY(x, z) - 0.6, gH(x, z)), ry = rnd(0, PI); // Czech hedgehog: three crossed girders, low and rusty
      for (const [a, b] of [[0.62, 0], [-0.62, 0], [0, 0.62]]) bx(Bd, x, y + 0.75, z, 0.22, 0.22, 2.2, 0x5a3b26, a, ry + (b ? HP : 0), b); }
    for (let x = BEACH.x0; x < BEACH.x1; x += 4) { const z = BEACH.sand + 3 + Math.sin(x * 0.3) * 0.6, y = Math.max(0.2, gH(x, z)); bx(Bd, x, y + 0.6, z, 0.08, 1.2, 0.08, wood); bx(Bd, x + 2, y + 0.55, z, 4.1, 0.03, 0.03, 0x555555, 0, 0, 0.15); bx(Bd, x + 2, y + 0.95, z, 4.1, 0.03, 0.03, 0x555555, 0, 0, -0.12); }
    // searchlight towers
    for (const x of [-250, -170, -95, -20, 55, 130, 185, -130, 95, -55]) { const z = BEACH.road + 9, y = Math.max(0.2, gH(x, z)); Bd.use("steel"); bx(Bd, x, y + 1.5, z, 0.3, 3, 0.3, steel); bx(Bd, x, y + 3.1, z, 1.4, 0.9, 1.4, 0x2d3338); BEAMPOS.push([x, y + 3.6, z]); }
    Bd.build(DEF, 700);
    DEF.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  })();
  const AAG = pool(geoOf((B) => { bx(B, 0, 0.5, 0, 2.6, 1.0, 2.6, 0x56603e); bx(B, 0, 1.4, 0, 1.6, 0.9, 1.8, 0x5e6a44); for (const s of [-1, 1]) B.geo(cyl6, MX(s * 0.45, 1.6, 1.9, HP, 0, 0, 0.08, 3, 0.08), 0x1f2328); }, "armor"), M.armor, 12);
  const GUNG = pool(geoOf((B) => { bx(B, 0, 0.4, 0, 2.4, 0.8, 3.2, 0x55603f); B.geo(cyl6, MX(0, 1.0, 3.2, HP - 0.25, 0, 0, 0.18, 6, 0.18), 0x2b2e2a); bx(B, 0, 1.0, 0.4, 2.0, 1.2, 0.2, 0x55603f); }, "armor"), M.armor, 8);

  // ---------------------------------------------------------------- world state
  const W = {
    active: false, t: 0, frame: 0, stage: "idle", stageT: 0, lastStage: "",
    ships: [], craft: [], troops: [], allies: [], tanks: [], planes: [], helis: [], paras: [], shells: [], tracers: [], debris: [], craters: [], fires: [], decals: [],
    nextWave: 0, waveN: 0, bomberCd: 0, sweepCd: 0, heliCd: 0, paraDone: false, alliedFleet: false, smokeScreenT: 0, hazeCd: 0, audioCd: 0, flareCd: 0,
    counts: {}
  };
  const R2 = (x, z) => (x - camX) * (x - camX) + (z - camZ) * (z - camZ);
  const COLS = { smokeDk: lin(0x3a3633), smoke: lin(0x6e6a66), smokeLt: lin(0xb9b4ac), dust: lin(0xa88d64), white: lin(0xf2f4f6), fire0: [3.2, 1.5, 0.45], fire1: [1.1, 0.25, 0.05], flash: [4, 3.2, 2.2], tracerE: new THREE.Color(1.6, 0.35, 0.2), tracerA: new THREE.Color(1.6, 1.15, 0.45), flak: lin(0x26221f), steam: lin(0xe6e8ea) };
  const wreckCol = new THREE.Color(0.35, 0.33, 0.31), whiteCol = new THREE.Color(1, 1, 1);

  // ---------------------------------------------------------------- FX recipes
  const rate = () => BG.rate;
  function shake(x, y, z, p) {
    const d = Math.hypot(x - camX, y - camY, z - camZ);
    if (d < 220 && C.camState) C.camState.shake = Math.min(1.4, C.camState.shake + p * 0.7 * (1 - d / 220));
    // distance-delayed rumble / near-miss crack
    const AU = C.AU; if (!AU || !AU.ctx || !AU.sfx || W.audioCd > 0 || d > 900) return;
    W.audioCd = 0.12;
    try {
      const ctx = AU.ctx, t0 = ctx.currentTime + d / 343, len = 0.5 + p * 0.6;
      const src = ctx.createBufferSource(); src.buffer = AU.noise || (() => { const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), a = b.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; return (AU.noise = b); })();
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = d < 120 ? 900 : 260 - Math.min(180, d * 0.15);
      const g = ctx.createGain(); const v = Math.min(0.5, p * 0.55 * (1 - d / 950)); g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + len);
      src.connect(f); f.connect(g); g.connect(AU.sfx); src.start(t0); src.stop(t0 + len + 0.05);
    } catch (e) { /* audio optional */ }
  }
  function whistle(eta) { // incoming-shell whistle for near misses
    const AU = C.AU; if (!AU || !AU.ctx || !AU.sfx) return;
    try { const ctx = AU.ctx, t0 = ctx.currentTime + Math.max(0, eta - 0.9), o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.setValueAtTime(1500, t0); o.frequency.exponentialRampToValueAtTime(380, t0 + 0.9); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.92); o.connect(g); g.connect(AU.sfx); o.start(t0); o.stop(t0 + 0.95); } catch (e) { /* optional */ }
  }
  function flash(x, y, z, s, life = 0.14) { FIRE.spawn({ x, y, z, s0: s, s1: s * 1.4, life, c0: COLS.flash, c1: COLS.fire0, a: 1, tile: 3, fin: 0 }); }
  function puff(x, y, z, o = {}) { return SMOKE.spawn(Object.assign({ x, y, z, vx: rnd(-1, 1), vy: rnd(1, 3), vz: rnd(-1, 1), s0: 3, s1: 9, life: 5, c0: COLS.smoke, a: 0.7, wind: 0.6, drag: 0.4, tile: 0 }, o)); }
  function scorch(x, z, s) { const y = gH(x, z) + 0.06; SCORCH.spawn({ x, y, z, s0: s, s1: s * 1.05, life: 90, c0: [1, 1, 1], a: 0.85, tile: 2, rv: 0, fin: 0.002 }); }
  function crater(x, z, s) { if (W.craters.length >= BG.craters) W.craters.shift(); W.craters.push({ x, y: gH(x, z) - 0.05, z, s, rot: Math.random() * TAU }); }
  function debris(x, y, z, n, p, col = null) {
    for (let i = 0; i < n && W.debris.length < BG.debris; i++) { const a = Math.random() * TAU, v = rnd(6, 16) * p; W.debris.push({ x, y: y + 0.5, z, vx: Math.cos(a) * v, vy: rnd(8, 20) * p, vz: Math.sin(a) * v, rx: Math.random() * 6, ry: Math.random() * 6, wr: rnd(-8, 8), s: rnd(0.25, 0.9) * Math.min(1.6, p), life: rnd(2.5, 4.5), col: col || new THREE.Color().setScalar(rnd(0.12, 0.35)) }); }
  }
  function boom(x, y, z, p = 1, kind = null) {
    const water = kind ? kind === "water" : (y < 3 && isWater(x, z));
    const r = rate();
    if (kind === "air") {
      flash(x, y, z, 6 * p, 0.12); for (let i = 0; i < 3 + 4 * r; i++) puff(x + rnd(-2, 2), y + rnd(-2, 2), z + rnd(-2, 2), { c0: COLS.flak, s0: 2 * p, s1: 7 * p, life: rnd(3, 6), a: 0.85, vy: rnd(-0.5, 0.5) });
      return;
    }
    if (water) {
      const sy = seaY(x, z);
      flash(x, sy + 1, z, 5 * p, 0.1);
      for (let i = 0; i < (8 + 14 * r) * Math.min(1.5, p); i++) { const a = Math.random() * TAU, rr = rnd(0, 2.5) * p; SMOKE.spawn({ x: x + Math.cos(a) * rr, y: sy + 0.5, z: z + Math.sin(a) * rr, vx: Math.cos(a) * rnd(0.5, 3), vy: rnd(14, 34) * Math.sqrt(p), vz: Math.sin(a) * rnd(0.5, 3), grav: 24, drag: 0.25, s0: rnd(2, 3.5) * p, s1: rnd(5, 9) * p, life: rnd(2.2, 3.6), c0: COLS.white, c1: COLS.smokeLt, a: 0.9, tile: 0, floor: sy - 1 }); }
      for (let i = 0; i < 4 * r + 2; i++) SMOKE.spawn({ x: x + rnd(-3, 3), y: sy + rnd(2, 6), z: z + rnd(-3, 3), vx: rnd(-2, 2), vy: rnd(1, 3), vz: rnd(-2, 2), s0: 6 * p, s1: 16 * p, life: rnd(4, 6), c0: COLS.white, a: 0.35, wind: 1, tile: 0 });
      DECAL.spawn({ x, y: sy + 0.25, z, s0: 3 * p, s1: 26 * p, life: 5, c0: COLS.white, a: 0.75, tile: 1, rv: 0, fin: 0.02 });
      shake(x, y, z, p * 0.8);
      return;
    }
    // ground / ship fireball
    flash(x, y + 1.5, z, 9 * p, 0.16);
    for (let i = 0; i < (5 + 8 * r) * Math.min(1.6, p); i++) FIRE.spawn({ x: x + rnd(-1.5, 1.5) * p, y: y + rnd(0.5, 2.5) * p, z: z + rnd(-1.5, 1.5) * p, vx: rnd(-4, 4) * p, vy: rnd(3, 9) * p, vz: rnd(-4, 4) * p, drag: 1.8, s0: rnd(2.5, 4.5) * p, s1: rnd(6, 10) * p, life: rnd(0.5, 1.0), c0: COLS.fire0, c1: COLS.fire1, a: 0.95, tile: 0, fin: 0.05 });
    for (let i = 0; i < (6 + 10 * r) * Math.min(1.6, p); i++) puff(x + rnd(-2, 2) * p, y + rnd(1, 4) * p, z + rnd(-2, 2) * p, { vx: rnd(-3, 3) * p, vy: rnd(3, 8) * p, vz: rnd(-3, 3) * p, drag: 0.9, s0: rnd(3, 5) * p, s1: rnd(10, 18) * p, life: rnd(4, 8), c0: COLS.smokeDk, c1: COLS.smoke, a: 0.8, wind: 0.8 });
    if (y < 4) for (let i = 0; i < 4 + 6 * r; i++) { const a = Math.random() * TAU; puff(x, gH(x, z) + 0.5, z, { vx: Math.cos(a) * rnd(6, 12) * p, vy: rnd(0.5, 2), vz: Math.sin(a) * rnd(6, 12) * p, drag: 2.2, s0: 2 * p, s1: 8 * p, life: rnd(2, 3.5), c0: COLS.dust, a: 0.6 }); }
    debris(x, y, z, Math.round((3 + 6 * r) * Math.min(1.5, p)), p);
    if (y < 4 && p > 0.5) { scorch(x + rnd(-1, 1), z + rnd(-1, 1), 5 * p + rnd(0, 3)); if (p > 0.8) crater(x, z, 2.2 * p + rnd(0, 1)); }
    if (C.dynGlow) C.dynGlow.add(x, y + 3, z, 1, 0.6, 0.25, 22 * p, 1);
    knockAround(x, z, 10 + 8 * p);
    shake(x, y, z, p);
  }
  // persistent fire + smoke column (burning wrecks, ships, city blocks)
  function addFire(x, y, z, size = 1, life = 30, follow = null) {
    if (W.fires.length >= BG.fires) { let j = 0; for (let i = 1; i < W.fires.length; i++) if (W.fires[i].life - W.fires[i].t < W.fires[j].life - W.fires[j].t) j = i; W.fires.splice(j, 1); }
    const f = { x, y, z, size, life, t: 0, cd: 0, follow, ox: 0, oy: 0, oz: 0, nearWater: z > BEACH.shore - 12 || isWater(x, z) };
    if (follow) { f.ox = x; f.oy = y; f.oz = z; }
    W.fires.push(f); return f;
  }
  const _fv = new THREE.Vector3();
  function updateFires(dt) {
    const r = rate();
    for (let i = W.fires.length - 1; i >= 0; i--) {
      const f = W.fires[i]; f.t += dt;
      if (f.follow) { if (!f.follow.parent) { W.fires.splice(i, 1); continue; } _fv.set(f.ox, f.oy, f.oz); f.follow.localToWorld(_fv); f.x = _fv.x; f.y = _fv.y; f.z = _fv.z; if (f.y < seaY(f.x, f.z) - 0.5) { W.fires.splice(i, 1); continue; } }
      if (f.t > f.life) { W.fires.splice(i, 1); continue; }
      const k = Math.min(1, (f.life - f.t) / 6) * Math.min(1, f.t / 1.5);
      f.cd -= dt;
      if (f.cd <= 0) {
        f.cd = 0.09 / r;
        const far = R2(f.x, f.z) > 900 * 900;
        FIRE.spawn({ x: f.x + rnd(-1, 1) * f.size, y: f.y + rnd(0, 1) * f.size, z: f.z + rnd(-1, 1) * f.size, vx: rnd(-0.6, 0.6), vy: rnd(2, 4) * f.size, vz: rnd(-0.6, 0.6), s0: 2.4 * f.size, s1: 3.4 * f.size, life: rnd(0.5, 0.9), c0: COLS.fire0, c1: COLS.fire1, a: 0.9 * k, tile: 0, fin: 0.1 });
        f.sc = (f.sc || 0) + 1;
        if (f.sc % 3 === 0 && (!far || Math.random() < 0.5)) puff(f.x, f.y + 1.5 * f.size, f.z, { vx: rnd(-0.5, 0.5), vy: rnd(3, 6) * Math.sqrt(f.size), vz: rnd(-0.5, 0.5), s0: 2.5 * f.size, s1: 14 * f.size, life: rnd(8, 14), c0: COLS.smokeDk, c1: COLS.smoke, a: 0.75 * k, wind: 1.0, drag: 0.15 });
        if (f.nearWater && Math.random() < 0.6) { // flickering fire reflection on the water, stretched toward the camera
          const sy = seaY(f.x, f.z + 6) + 0.2, ang = Math.atan2(camX - f.x, camZ - f.z);
          GLOWF.spawn({ x: f.x + Math.sin(ang) * 6 * f.size, y: Math.max(sy, -0.7), z: f.z + Math.cos(ang) * 6 * f.size, s0: 3.5 * f.size, s1: 4 * f.size, asp: 0.35, rot: -ang, rv: 0, life: 0.35, c0: [1.6, 0.6, 0.15], a: 0.55 * k, tile: 3, fin: 0.3 });
        }
      }
    }
    // a handful of nearest fires cast light (dynGlow is a glow-sprite light pool)
    if (C.dynGlow && W.fires.length) { const list = W.fires.slice().sort((a, b) => R2(a.x, a.z) - R2(b.x, b.z)); for (let i = 0; i < Math.min(6, list.length); i++) { const f = list[i]; C.dynGlow.add(f.x, f.y + 2 * f.size, f.z, 1, 0.5, 0.15, 14 * f.size, 0.6 + Math.random() * 0.3); } }
  }
  function tracer(x, y, z, tx, ty, tz, ally, sp = 420, spread = 0.03) {
    if (W.tracers.length >= BG.tracers) return;
    const dx = tx - x, dy = ty - y, dz = tz - z, L = Math.hypot(dx, dy, dz) || 1;
    W.tracers.push({ x, y, z, vx: (dx / L + rnd(-spread, spread)) * sp, vy: (dy / L + rnd(-spread, spread)) * sp, vz: (dz / L + rnd(-spread, spread)) * sp, life: Math.min(2.2, L / sp + 0.1), ally });
  }
  // tumble any epic troops near an explosion (slapstick: they bounce, get up dizzy, then flee or surrender)
  function knockAround(x, z, rad) {
    for (const t of W.troops) { if (t.st >= 2) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < rad) tumble(t, (t.x - x) / (d || 1), (t.z - z) / (d || 1), 1 - d / rad); }
    for (const t of W.allies) { if (t.st === 2) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < rad * 0.8) tumble(t, (t.x - x) / (d || 1), (t.z - z) / (d || 1), 1 - d / rad); }
  }
  function tumble(t, nx, nz, k) { t.st = 2; t.tt = 0; t.tl = rnd(1.0, 1.6); t.vx = nx * (4 + 6 * k); t.vz = nz * (4 + 6 * k); t.vy = 4 + 5 * k; t.spin = rnd(5, 9) * (Math.random() < 0.5 ? -1 : 1); }

  // ---------------------------------------------------------------- spawners
  function spawnFleet() {
    W.ships.length = 0;
    const n = BG.ships; let i = 0;
    const kinds = ["dd", "dd", "ff", "lpd", "ao", "cg", "ff", "dd", "lpd", "ao"];
    // screen of escorts on an arc + transport/logistics columns behind the real fleet
    for (; i < n; i++) {
      const ring = i % 3; let a = -1.1 + (i / Math.max(1, n - 1)) * 2.2 + rnd(-0.04, 0.04); const R0 = 560 + ring * 160 + rnd(-30, 30);
      if (ring < 2 && Math.abs(a) < 0.42) a = Math.sign(a || 1) * (0.42 + Math.abs(a) * 0.5); // keep the centre clear for the gameplay fleet
      const kind = kinds[i % kinds.length];
      const x = 130 + Math.sin(a) * R0 * 1.4, z = 800 + Math.cos(a) * R0 * 0.48;
      W.ships.push({ kind, side: "enemy", x, z: z + 260, hz: z, h: PI + rnd(-0.08, 0.08), y: 0, hp: kind === "lpd" || kind === "ao" ? 3 : 2, dmg: 0, list: 0, sink: 0, gunCd: rnd(4, 14), fires: 0, ph: Math.random() * 6, dead: false, smokeCd: rnd(0, 3) });
    }
    // far impostor band: one static merged mesh of tiny silhouettes on the horizon
    if (!W.far) {
      const g = geoOf((B) => { for (let k = 0; k < 52; k++) { const x = rnd(-1500, 1700), z = rnd(1350, 1650), L = rnd(60, 190), h = rnd(4, 9); bx(B, x, h * 0.4, z, L * 0.14, h, L, 0x8f9aa5); bx(B, x, h * 1.2, z + rnd(-L * 0.25, L * 0.2), L * 0.09, h * 1.2, L * 0.25, 0x9aa5ae); if (Math.random() < 0.5) bx(B, x, h * 2.4, z, 0.6, h * 1.6, 0.6, 0x7b8590); } }, "hull");
      W.far = new THREE.Mesh(g, M.hull); W.far.frustumCulled = false;
    }
    scene.add(W.far);
  }
  function alliedFleetArrives() {
    if (W.alliedFleet) return; W.alliedFleet = true;
    const kinds = ["cg", "dd", "dd", "ff", "dd", "ff"];
    for (let i = 0; i < Math.min(6, 3 + Math.round(BG.ships / 8)); i++) W.ships.push({ kind: kinds[i], side: "ally", x: -1500 - i * 140, z: 560 + i * 55, hx: -720 + i * 95, hz: 560 + i * 55, h: HP, y: 0, hp: 3, dmg: 0, list: 0, sink: 0, gunCd: rnd(2, 6), ph: Math.random() * 6, dead: false, smokeCd: 0 });
  }
  function dockPoints() {
    const pts = [];
    for (const s of BT.enemyNavy) if (!s.dead && !s.sinking && (s.dock || s.kind === "carrier")) pts.push([s.x, s.z - 60]);
    for (const s of W.ships) if (!s.dead && s.side === "enemy" && s.kind === "lpd") pts.push([s.x, s.z - 80]);
    if (!pts.length) pts.push([-120, 820], [140, 840]);
    return pts;
  }
  function launchWave() {
    W.waveN++;
    const docks = dockPoints(), want = Math.min(BG.lc - W.craft.filter((c) => !c.dead).length, 4 + Math.round(BG.lc / 6));
    for (let i = 0; i < want; i++) {
      const d = docks[i % docks.length], hover = Math.random() < 0.45;
      const tx = clamp(lerp(BEACH.x0 + 20, BEACH.x1 - 20, (i + 0.5) / want) + rnd(-18, 18), BEACH.x0 + 10, BEACH.x1 - 10);
      W.craft.push({ hover, x: d[0] + rnd(-40, 40), z: d[1] + rnd(-20, 30) + i * 6, y: -0.6, h: PI, tx, tz: hover ? BEACH.shore + 2 : BEACH.land - 2 + rnd(-2, 2), sp: hover ? rnd(16, 20) : rnd(8, 10), st: 0, t: 0, hp: 2, dead: false, sinkT: 0, cargo: hover ? 1 : 2, wakeCd: 0, delay: i * rnd(0.6, 1.6) });
    }
  }
  function spawnSquad(x, z, n, tank) {
    for (let i = 0; i < n && W.troops.length < BG.inf; i++) {
      const gx = x + rnd(-3.5, 3.5), gz = z + rnd(-2, 3);
      W.troops.push({ x: gx, z: gz, y: 0, h: PI, st: 0, tt: 0, tl: 0, ph: Math.random() * 6, sp: rnd(2.6, 4.2), goalX: clamp(gx + rnd(-25, 25), BEACH.x0, BEACH.x1), goalZ: rnd(BEACH.sand + 1, BEACH.shore - 1), cover: rnd(2, 6), fireCd: rnd(1, 4), vx: 0, vy: 0, vz: 0, spin: 0, roll: 0, life: 0 });
    }
    if (tank && W.tanks.filter((t) => t.side === "enemy").length < BG.tanks) W.tanks.push({ side: "enemy", x, z: z + 4, h: PI, sp: 4, st: 0, hp: 3, fireCd: rnd(3, 6), goalZ: BEACH.road + rnd(-2, 4), turnX: x + (Math.random() < 0.5 ? -1 : 1) * rnd(30, 80), dead: false, t: 0, burn: null });
  }
  function spawnAllies() {
    W.allies.length = 0;
    for (let i = 0; i < BG.ally; i++) {
      const x = lerp(BEACH.x0 + 4, BEACH.x1 - 4, (i + Math.random() * 0.6) / BG.ally), trench = Math.random() < 0.7;
      const z = trench ? BEACH.trench + rnd(-0.8, 0.6) : BEACH.road + rnd(2, 8);
      W.allies.push({ x, z, hx: x, hz: z, h: 0 + rnd(-0.3, 0.3), st: trench ? 3 : 0, base: trench ? 3 : 0, tt: 0, tl: 0, ph: Math.random() * 6, fireCd: rnd(0.5, 3), vx: 0, vy: 0, vz: 0, y: 0, spin: 0, roll: 0 });
    }
    W.tanks = W.tanks.filter((t) => t.side !== "ally");
    for (let i = 0; i < Math.min(6, 2 + BG.tanks / 6); i++) W.tanks.push({ side: "ally", x: lerp(BEACH.x0 + 40, BEACH.x1 - 40, i / 5), z: BEACH.road - 1, h: 0, sp: 0, st: 3, hp: 99, fireCd: rnd(2, 5), dead: false, t: 0 });
  }
  function spawnBombers() {
    const n = Math.min(3, BG.bombers - W.planes.filter((p) => p.kind === "bomber" && !p.dead).length); if (n <= 0) return;
    const x0 = rnd(-350, 250), alt = rnd(260, 330);
    for (let i = 0; i < n; i++) { const off = i === 0 ? 0 : (i % 2 ? -1 : 1); W.planes.push({ kind: "bomber", side: "enemy", x: x0 + off * 60, y: alt - Math.abs(off) * 8, z: 1900 + Math.abs(off) * 70, h: PI + rnd(-0.05, 0.05), pitch: 0, roll: 0, sp: 120, hp: 2, dead: false, crash: false, trailCd: 0, bombCd: rnd(1, 2), egress: false, t: 0 }); }
  }
  function spawnSweep(side, n) {
    for (let i = 0; i < n && W.planes.filter((p) => p.kind === "fighter" && p.side === side && !p.dead).length < BG.fighters / 2; i++) {
      const E = side === "enemy";
      W.planes.push({ kind: "fighter", side, x: E ? rnd(-400, 400) : rnd(-1400, -1100), y: rnd(120, 220), z: E ? rnd(1500, 1700) : rnd(200, 500), h: E ? PI : HP, pitch: 0, roll: 0, sp: rnd(105, 125), hp: 1, dead: false, crash: false, tgt: null, fireCd: rnd(0.5, 2), trailCd: 0, t: 0, jink: rnd(0, 6) });
    }
  }
  function spawnHelis(n, side = "enemy") {
    for (let i = 0; i < n && W.helis.filter((h) => !h.dead && h.side === side).length < (side === "enemy" ? BG.helis : 4); i++) {
      const E = side === "enemy";
      W.helis.push({ side, x: E ? rnd(-260, 200) : rnd(-500, -400), y: rnd(28, 50), z: E ? rnd(1000, 1200) : rnd(200, 260), h: E ? PI : 0, sp: rnd(30, 40), st: 0, t: 0, hp: 1, dead: false, crash: false, orb: rnd(0, 6), fireCd: rnd(1, 3), rot: 0, vy: 0, spin: 0 });
    }
  }
  function spawnParadrop() {
    for (let k = 0; k < 2; k++) W.planes.push({ kind: "transport", side: "enemy", x: rnd(-220, 120), y: 180, z: 1500 + k * 120, h: PI, pitch: 0, roll: 0, sp: 90, hp: 9, dead: false, crash: false, dropN: Math.round(BG.para / 2), dropCd: 0, trailCd: 0, t: 0 });
  }

  // ---------------------------------------------------------------- per-frame simulation
  function fireNaval(s, ally) {
    if (W.shells.length >= BG.shells) return;
    const L = { dd: 70, ff: 55, cg: 80, lpd: 90, ao: 90, carrier: 110, sub: 60 }[s.kind] || 60, fwd = 0.32;
    const sx = s.x + Math.sin(s.h) * L * fwd, sz = s.z + Math.cos(s.h) * L * fwd, sy = 9;
    flash(sx, sy, sz, 14, 0.16); puff(sx, sy, sz, { s0: 6, s1: 22, life: 6, c0: COLS.smokeLt, a: 0.5, vy: 1, wind: 1 });
    if (C.dynGlow) C.dynGlow.add(sx, sy, sz, 1, 0.7, 0.4, 40, 1);
    let tx, tz, ty = 0, kind = null;
    if (!ally) {
      const r = Math.random();
      if (r < 0.45) { tx = rnd(BEACH.x0, BEACH.x1); tz = rnd(BEACH.shore - 4, BEACH.surf + 70); kind = "water"; }
      else if (r < 0.8) { tx = rnd(BEACH.x0, BEACH.x1); tz = rnd(BEACH.road - 8, BEACH.sand + 6); }
      else { tx = rnd(-320, 260); tz = rnd(120, BEACH.road - 10); }
      ty = kind ? seaY(tx, tz) : Math.max(0.2, gH(tx, tz));
    } else {
      const foes = W.ships.filter((q) => q.side === "enemy" && !q.dead).concat(BT.enemyNavy.filter((q) => !q.dead && !q.sinking));
      const f = foes.length ? pick(foes) : null; if (!f) return;
      const hit = Math.random() < 0.2;
      tx = f.x + (hit ? rnd(-10, 10) : rnd(-60, 60)); tz = f.z + (hit ? rnd(-30, 30) : rnd(-60, 60)); ty = hit ? 6 : seaY(tx, tz); kind = hit ? "ship" : "water";
      s._hitTarget = hit ? f : null;
    }
    const d = Math.hypot(tx - sx, tz - sz), T = d / 380 + 0.6;
    const sh = { x0: sx, y0: sy, z0: sz, x1: tx, y1: ty, z1: tz, T, t: 0, apex: d * 0.16, kind, ally, target: ally ? s._hitTarget : null, p: s.kind === "cg" || s.kind === "dd" ? 1.3 : 1.0 };
    W.shells.push(sh);
    const pp = playerPos(); if (!ally && Math.hypot(tx - pp.x, tz - pp.z) < 90) whistle(T);
  }
  function fireCoastal(gx, gy, gz) {
    if (W.shells.length >= BG.shells) return;
    const foes = W.ships.filter((q) => q.side === "enemy" && !q.dead).concat(BT.enemyNavy.filter((q) => !q.dead && !q.sinking));
    if (!foes.length) return;
    const f = pick(foes), hit = Math.random() < 0.15;
    flash(gx, gy + 1, gz + 3, 7, 0.12); puff(gx, gy + 1, gz + 4, { s0: 3, s1: 12, life: 4, c0: COLS.smokeLt, a: 0.5 });
    const tx = f.x + (hit ? rnd(-8, 8) : rnd(-70, 70)), tz = f.z + (hit ? rnd(-25, 25) : rnd(-70, 70)), d = Math.hypot(tx - gx, tz - gz);
    W.shells.push({ x0: gx, y0: gy + 1, z0: gz + 3, x1: tx, y1: hit ? 6 : seaY(tx, tz), z1: tz, T: d / 420 + 0.5, t: 0, apex: d * 0.12, kind: hit ? "ship" : "water", ally: true, target: hit ? f : null, p: 1.1 });
    shake(gx, gy, gz, 0.15);
  }
  function hitShip(f, p) {
    if (!f) return;
    if (f.mesh) { // real gameplay ship: visual damage only (fires follow the hull)
      if (!f._epicFires) f._epicFires = 0;
      if (f._epicFires < 3 && f.mesh.parent) { const loc = new THREE.Vector3(rnd(-8, 8), 10, rnd(-40, 40)); addFire(loc.x, loc.y, loc.z, 1.4, 60, f.mesh); f._epicFires++; }
      return;
    }
    f.dmg++; if (f.dmg >= f.hp && !f.dead && f.sink === 0) { f.sink = 0.001; }
    f.fires++;
  }
  function playerPos() { const EXP = C.EXP, D = C.D, P = C.P; return { x: EXP && EXP.veh ? EXP.veh.x : (D.onFoot ? D.x : P.x), z: EXP && EXP.veh ? EXP.veh.z : (D.onFoot ? D.z : P.z) }; }

  function simShips(dt) {
    const st = W.stage, retreat = st === "victory";
    for (const s of W.ships) {
      if (s.dead) continue;
      const far = R2(s.x, s.z) > 1100 * 1100 && (W.frame & 3) !== 0; // distant ships update every 4th frame
      const ddt = far ? 0 : dt; if (far) { s.acc = (s.acc || 0) + dt; continue; } const step = ddt + (s.acc || 0); s.acc = 0;
      if (s.sink > 0) {
        s.sink += step / 14; s.y = -s.sink * s.sink * 22; s.list = lerp(s.list, 0.35, step * 0.3);
        if (Math.random() < step * 10) SMOKE.spawn({ x: s.x + rnd(-30, 30), y: seaY(s.x, s.z) + 0.3, z: s.z + rnd(-50, 50), vy: rnd(1, 3), s0: 2, s1: 5, life: 2, c0: COLS.white, a: 0.7, tile: 0 });
        if (Math.random() < step * 2) DECAL.spawn({ x: s.x + rnd(-20, 20), y: seaY(s.x, s.z) + 0.25, z: s.z + rnd(-40, 40), s0: 10, s1: 34, life: 9, c0: COLS.white, a: 0.6, tile: 1, rv: 0 });
        if (Math.random() < step * 0.6) boom(s.x + rnd(-20, 20), 4, s.z + rnd(-40, 40), 1.2, "ship");
        if (s.sink >= 1) { s.dead = true; SCORCH.spawn({ x: s.x, y: seaY(s.x, s.z) + 0.22, z: s.z, s0: 40, s1: 70, life: 60, c0: [0.05, 0.05, 0.06], a: 0.55, tile: 2, rv: 0 }); }
        continue;
      }
      // station keeping / approach / retreat
      if (s.side === "enemy") { const goal = retreat ? s.hz + 900 : (W.stage === "raid" || W.stage === "briefing") ? s.hz : s.hz - 60; const dz = goal - s.z; if (Math.abs(dz) > 3) { s.z += Math.sign(dz) * Math.min(Math.abs(dz), (retreat ? 9 : 6) * step); s.h = lerp(s.h, dz > 0 ? 0 : PI, step * 0.3); s.moving = true; } else s.moving = false; }
      else { const dx = s.hx - s.x; if (Math.abs(dx) > 4) { s.x += Math.sign(dx) * Math.min(Math.abs(dx), 16 * step); s.moving = true; } else { s.moving = false; s.h = lerp(s.h, HP + 0.5, step * 0.2); } }
      s.list = lerp(s.list, Math.min(0.09, s.dmg * 0.035), step * 0.5);
      s.y = Math.sin(W.t * 1.1 + s.ph) * 0.35;
      // smoke columns from damage, black funnel smoke, wakes
      s.smokeCd -= step;
      if (s.smokeCd <= 0) {
        s.smokeCd = s.fires > 0 ? 0.25 / rate() : 1.2;
        if (s.fires > 0) { const L = 50; for (let k = 0; k < Math.min(3, s.fires); k++) { const o = (k - 1) * L * 0.4, fx = s.x + Math.sin(s.h) * o, fz = s.z + Math.cos(s.h) * o; FIRE.spawn({ x: fx, y: 9, z: fz, vy: 3, s0: 6, s1: 8, life: 0.7, c0: COLS.fire0, c1: COLS.fire1, a: 0.9, tile: 0 }); puff(fx, 12, fz, { vy: rnd(4, 7), s0: 8, s1: 34, life: 16, c0: COLS.smokeDk, c1: COLS.smoke, a: 0.75, wind: 1.2, drag: 0.1 }); } }
        else if (Math.random() < 0.4) puff(s.x, 20, s.z, { vy: 2, s0: 4, s1: 16, life: 10, c0: COLS.smoke, a: 0.35, wind: 1 });
      }
      if (s.moving && Math.random() < step * 6 * rate()) DECAL.spawn({ x: s.x - Math.sin(s.h) * 60, y: seaY(s.x, s.z) + 0.2, z: s.z - Math.cos(s.h) * 60, vx: -Math.sin(s.h) * 2, vz: -Math.cos(s.h) * 2, s0: 12, s1: 40, asp: 0.55, rot: -s.h, rv: 0, life: 14, c0: COLS.white, a: 0.5, tile: 0 });
      // naval gunfire
      s.gunCd -= step;
      const shooting = s.side === "enemy" ? (st === "raid" && W.stageT > 25) || st === "landing" || st === "beachhead" || st === "turning" || st === "final" || st === "legacy" : (st === "turning" || st === "final");
      if (shooting && s.gunCd <= 0) { s.gunCd = rnd(6, 14) / Math.max(0.5, rate()); if (s.kind !== "ao") fireNaval(s, s.side === "ally"); }
    }
  }
  function simShells(dt) {
    for (let i = W.shells.length - 1; i >= 0; i--) {
      const sh = W.shells[i]; sh.t += dt; const u = Math.min(1, sh.t / sh.T);
      const x = lerp(sh.x0, sh.x1, u), z = lerp(sh.z0, sh.z1, u), y = lerp(sh.y0, sh.y1, u) + Math.sin(u * PI) * sh.apex;
      sh.x = x; sh.y = y; sh.z = z; sh.vx = (sh.x1 - sh.x0) / sh.T; sh.vz = (sh.z1 - sh.z0) / sh.T; sh.vy = (sh.y1 - sh.y0) / sh.T + Math.cos(u * PI) * PI * sh.apex / sh.T;
      if (u >= 1) {
        W.shells.splice(i, 1);
        if (sh.kind === "ship") { boom(sh.x1, sh.y1, sh.z1, 1.4 * sh.p, "ship"); hitShip(sh.target, sh.p); }
        else boom(sh.x1, sh.y1, sh.z1, sh.p, sh.kind);
        if (!sh.ally && !sh.kind && Math.random() < 0.18 && sh.z1 < BEACH.road - 10) addFire(sh.x1, Math.max(0.3, gH(sh.x1, sh.z1)) + 1, sh.z1, rnd(1.2, 2.4), rnd(30, 60));
      }
    }
  }
  function simCraft(dt) {
    for (let i = W.craft.length - 1; i >= 0; i--) {
      const c = W.craft[i]; c.t += dt;
      if (c.delay > 0) { c.delay -= dt; continue; }
      if (c.dead) { c.sinkT += dt; c.y = -0.6 - c.sinkT * 0.9; c.roll = lerp(c.roll || 0, 0.5, dt * 0.4); if (Math.random() < dt * 8) SMOKE.spawn({ x: c.x + rnd(-4, 4), y: seaY(c.x, c.z) + 0.2, z: c.z + rnd(-8, 8), vy: 2, s0: 1, s1: 3, life: 1.6, c0: COLS.white, a: 0.8 }); if (c.sinkT > 9) W.craft.splice(i, 1); continue; }
      const sy = seaY(c.x, c.z);
      if (c.st === 0) { // run in
        const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
        const wantH = Math.atan2(dx, dz); c.h += wrapA(wantH - c.h) * Math.min(1, dt * 0.8);
        const v = Math.min(c.sp, d * 0.6 + 2); c.x += Math.sin(c.h) * v * dt; c.z += Math.cos(c.h) * v * dt;
        c.y = c.hover ? Math.max(sy, gH(c.x, c.z)) + 0.4 : sy - 0.4;
        if (d < 3) { c.st = 1; c.t = 0; }
        // allied fire: splashes walk onto the craft; occasionally a hit
        if (W.stage !== "victory" && W.stage !== "defeat" && c.z < 700 && Math.random() < dt * 0.35 * rate()) boom(c.x + rnd(-25, 25), sy, c.z + rnd(-30, 30), rnd(0.5, 0.9), "water");
        if (c.z < 640 && c.z > BEACH.surf + 30 && Math.random() < dt * 0.025) { boom(c.x, sy + 2, c.z, 1.1, "ship"); c.hp--; if (c.hp <= 0) { c.dead = true; addFire(c.x, sy + 2, c.z, 1, 8); } }
      } else if (c.st === 1) { // beached: ramp down, troops & tanks out
        c.y = c.hover ? Math.max(sy, gH(c.x, c.z)) + (c.t < 1 ? 0.4 : 0.1) : sy - 0.4;
        if (c.t > 1.2 && c.cargo > 0) { c.cargo--; const bxp = c.x + Math.sin(c.h) * 11, bzp = c.z + Math.cos(c.h) * 11; spawnSquad(bxp, Math.min(bzp, BEACH.surf + 2), c.hover ? 14 : 11, !c.hover && Math.random() < 0.6); c.t = 0.6; }
        if (c.cargo <= 0 && c.t > 4) { c.st = 2; c.t = 0; }
      } else { // retract & return
        c.h += wrapA(0 - c.h) * Math.min(1, dt * 0.5); const v = Math.min(c.sp, 2 + c.t * 2); c.x += Math.sin(c.h) * v * dt; c.z += Math.cos(c.h) * v * dt;
        c.y = c.hover ? Math.max(sy, gH(c.x, c.z)) + 0.4 : sy - 0.4; if (c.z > 950) { W.craft.splice(i, 1); continue; }
      }
      // wake + bow spray / hover skirt spray
      c.wakeCd -= dt;
      if (c.wakeCd <= 0 && c.st !== 1) { c.wakeCd = 0.14 / rate(); DECAL.spawn({ x: c.x - Math.sin(c.h) * 10, y: sy + 0.22, z: c.z - Math.cos(c.h) * 10, vx: -Math.sin(c.h) * 1.5, vz: -Math.cos(c.h) * 1.5, s0: 6, s1: 22, asp: 0.6, rot: -c.h, rv: 0, life: 7, c0: COLS.white, a: 0.55, tile: 0 }); if (c.hover) SMOKE.spawn({ x: c.x + rnd(-6, 6), y: sy + 0.5, z: c.z + rnd(-10, 10), vy: rnd(1, 3), vx: rnd(-2, 2), s0: 3, s1: 8, life: 1.5, c0: COLS.white, a: 0.4 }); else SMOKE.spawn({ x: c.x + Math.sin(c.h) * 10, y: sy + 0.6, z: c.z + Math.cos(c.h) * 10, vy: rnd(1, 3), s0: 1.5, s1: 4, life: 1.0, c0: COLS.white, a: 0.5 }); }
    }
  }
  function simTroops(dt) {
    const st = W.stage, surrender = st === "victory", win = st === "defeat";
    const pressure = (st === "beachhead" || st === "turning" || st === "final" || st === "legacy") ? 1 : st === "landing" ? 0.7 : 0.4;
    for (let i = W.troops.length - 1; i >= 0; i--) {
      const t = W.troops[i]; t.life += dt;
      if (surrender && t.st < 2) { t.st = 5; t.tt = 0; }
      if (t.st === 0) { // advance toward the goal on the sand, then go to cover & shoot
        const dx = t.goalX - t.x, dz = (win ? BEACH.road - 6 : t.goalZ) - t.z, d = Math.hypot(dx, dz);
        if (d > 1.2) { t.h = Math.atan2(dx, dz); const v = t.sp * (gH(t.x, t.z) < seaY(t.x, t.z) ? 0.55 : 1); t.x += dx / d * v * dt; t.z += dz / d * v * dt; }
        else { t.st = 1; t.tt = 0; t.tl = t.cover; }
        if (!win && Math.random() < dt * 0.025 * pressure * (t.z < BEACH.surf ? 1.4 : 0.6)) tumble(t, rnd(-0.3, 0.3), 1, 0.5);
      } else if (t.st === 1) { // in cover: fire at the trench line, then bound forward a bit
        t.tt += dt; t.fireCd -= dt; t.h = PI + rnd(-0.05, 0.05);
        if (t.fireCd <= 0) { t.fireCd = rnd(1.5, 4); if (R2(t.x, t.z) < 700 * 700) tracer(t.x, t.y + 1.3, t.z, t.x + rnd(-15, 15), 1.2, BEACH.trench - 1, false, 300, 0.02); }
        if (t.tt > t.tl) { t.st = 0; t.goalX = clamp(t.x + rnd(-10, 10), BEACH.x0, BEACH.x1); t.goalZ = clamp(t.z - rnd(1, 4), BEACH.sand + 1, BEACH.surf); t.cover = rnd(3, 7); }
        if (!win && Math.random() < dt * 0.03 * pressure) tumble(t, rnd(-0.3, 0.3), 1, 0.4);
      } else if (t.st === 2) { // tumbling (slapstick ragdoll-free bounce)
        t.tt += dt; t.vy -= 22 * dt; t.x += t.vx * dt; t.z += t.vz * dt; t.y += t.vy * dt; t.roll += t.spin * dt;
        const g = Math.max(gH(t.x, t.z), seaY(t.x, t.z) - 0.6); if (t.y <= g) { t.y = g; t.vy = Math.abs(t.vy) * 0.3; t.vx *= 0.6; t.vz *= 0.6; }
        if (t.tt > t.tl) { t.roll = 0; t.y = 0; t.tt = 0; t.st = Math.random() < 0.5 ? 4 : 5; if (Math.random() < 0.25) { FIRE.spawn({ x: t.x, y: Math.max(gH(t.x, t.z), 0) + 2.1, z: t.z, s0: 0.8, s1: 1.2, life: 1.2, c0: [2.2, 2.0, 0.6], a: 0.9, tile: 3, rv: 6 }); } }
      } else if (t.st === 4) { // flee back into the sea, comically fast
        t.h = 0; t.z += 6.5 * dt; t.x += Math.sin(t.ph + W.t * 3) * dt; t.tt += dt;
        if (t.z > BEACH.land + 6 || t.tt > 12) { SMOKE.spawn({ x: t.x, y: seaY(t.x, t.z) + 0.3, z: t.z, vy: 1, s0: 1, s1: 3, life: 1, c0: COLS.white, a: 0.7 }); W.troops.splice(i, 1); continue; }
      } else if (t.st === 5) { // surrender: hands up, shuffle toward the allied line, then marched off
        t.tt += dt; if (t.tt < 6) { t.h = 0 + PI; const dz = (BEACH.sand - 2) - t.z; if (Math.abs(dz) > 1) t.z += Math.sign(dz) * 1.2 * dt; } else if (t.tt > 14 + (t.ph % 6)) { W.troops.splice(i, 1); continue; }
      }
      const gy = t.st === 2 ? t.y : Math.max(gH(t.x, t.z), seaY(t.x, t.z) - 0.9);
      if (t.st !== 2) t.y = gy;
    }
  }
  function simAllies(dt) {
    const st = W.stage, lose = st === "defeat", won = st === "victory";
    const foes = W.troops;
    for (const a of W.allies) {
      if (a.st === 2) { a.tt += dt; a.vy -= 22 * dt; a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.vy * dt; a.roll += a.spin * dt; const g = gH(a.x, a.z); if (a.y <= g) { a.y = g; a.vy = Math.abs(a.vy) * 0.3; a.vx *= 0.5; a.vz *= 0.5; } if (a.tt > a.tl) { a.st = 6; a.roll = 0; a.tt = 0; } continue; }
      if (lose) { a.st = 0; a.h = PI; a.z -= 5.5 * dt; a.x += Math.sin(a.ph + W.t) * dt; a.y = gH(a.x, a.z); continue; }
      if (a.st === 6) { const dx = a.hx - a.x, dz = a.hz - a.z, d = Math.hypot(dx, dz); if (d > 0.6) { a.h = Math.atan2(dx, dz); a.x += dx / d * 3.5 * dt; a.z += dz / d * 3.5 * dt; } else { a.st = a.base; } a.y = gH(a.x, a.z); continue; }
      a.y = gH(a.x, a.z);
      if (won) { a.h = 0; a.y += Math.abs(Math.sin(W.t * 7 + a.ph)) * 0.4; continue; }
      a.fireCd -= dt;
      if (a.fireCd <= 0) {
        a.fireCd = rnd(0.8, 2.6);
        let tx = a.x + rnd(-20, 20), tz = BEACH.land + rnd(0, 60), ty = 1;
        if (foes.length) { const f = foes[(Math.random() * foes.length) | 0]; if (f.st <= 1) { tx = f.x; tz = f.z; ty = f.y + 1; } }
        a.h = Math.atan2(tx - a.x, tz - a.z);
        if (R2(a.x, a.z) < 800 * 800 && W.stage !== "raid" && W.stage !== "briefing") tracer(a.x, a.y + (a.st === 3 ? 0.9 : 1.3), a.z, tx, ty, tz, true, 340, 0.015);
      }
    }
  }
  function simTanks(dt) {
    const st = W.stage;
    for (let i = W.tanks.length - 1; i >= 0; i--) {
      const k = W.tanks[i]; k.t += dt;
      if (k.dead) { if (k.t > 45) W.tanks.splice(i, 1); continue; }
      if (k.side === "enemy") {
        if (st === "victory") { k.dead = true; k.t = 20; for (let q = 0; q < 3; q++) spawnSurrender(k.x + rnd(-2, 2), k.z + rnd(-2, 2)); continue; }
        if (k.st === 0) { // roll off the ramp up the beach
          const dz = k.goalZ - k.z; k.h = PI; if (Math.abs(dz) > 1) k.z += Math.sign(dz) * k.sp * dt; else k.st = 1;
          if (Math.random() < dt * 4) puff(k.x + rnd(-2, 2), gH(k.x, k.z) + 0.5, k.z + 4, { c0: COLS.dust, s0: 1.5, s1: 5, life: 2, a: 0.5, vy: 0.5 });
        } else { const dx = k.turnX - k.x; if (Math.abs(dx) > 2) { k.h = lerp(k.h, dx > 0 ? HP : -HP, dt * 0.8); k.x += Math.sign(dx) * k.sp * 0.8 * dt; } else k.h = lerp(k.h, PI, dt); }
        k.fireCd -= dt;
        if (k.fireCd <= 0 && st !== "defeat") { k.fireCd = rnd(4, 7); const fx = k.x + Math.sin(k.h) * 5, fz = k.z + Math.cos(k.h) * 5; flash(fx, 2.5, fz, 4, 0.1); puff(fx, 2.5, fz, { s0: 2, s1: 7, life: 3, a: 0.5, c0: COLS.smokeLt }); const tx = k.x + rnd(-30, 30), tz = BEACH.trench + rnd(-12, 6); W.shells.push({ x0: fx, y0: 2.5, z0: fz, x1: tx, y1: Math.max(0.3, gH(tx, tz)), z1: tz, T: 0.35, t: 0, apex: 1, kind: null, ally: false, p: 0.7 }); }
        if (st !== "defeat" && Math.random() < dt * 0.02 * (st === "turning" || st === "final" ? 3 : 1)) { k.hp--; boom(k.x, 2, k.z, 0.9); if (k.hp <= 0) { k.dead = true; k.t = 0; k.burn = addFire(k.x, 2.2, k.z, 1.3, 40); for (let q = 0; q < 3; q++) spawnSurrender(k.x + rnd(-3, 3), k.z + rnd(-3, 3)); } }
      } else {
        k.fireCd -= dt; const foes = W.tanks.filter((q) => q.side === "enemy" && !q.dead);
        const tgt = foes.length ? foes[0] : null; const want = tgt ? Math.atan2(tgt.x - k.x, tgt.z - k.z) : 0; k.h += wrapA(want - k.h) * Math.min(1, dt * 1.5);
        if (k.fireCd <= 0 && (tgt || W.craft.length) && st !== "raid" && st !== "briefing" && st !== "victory") { k.fireCd = rnd(3, 6); const fx = k.x + Math.sin(k.h) * 5, fz = k.z + Math.cos(k.h) * 5; flash(fx, 2.5, fz, 4, 0.1); puff(fx, 2.5, fz, { s0: 2, s1: 7, life: 3, a: 0.5, c0: COLS.smokeLt }); tracer(fx, 2.4, fz, tgt ? tgt.x : k.x + rnd(-20, 20), 1.5, tgt ? tgt.z : BEACH.land + rnd(10, 60), true, 600, 0.004); }
      }
    }
  }
  function spawnSurrender(x, z) { if (W.troops.length < BG.inf + BG.para) W.troops.push({ x, z, y: gH(x, z), h: 0, st: 5, tt: 0, tl: 0, ph: Math.random() * 6, sp: 2, goalX: x, goalZ: z, cover: 0, fireCd: 9, vx: 0, vy: 0, vz: 0, spin: 0, roll: 0, life: 0 }); }
  function nearestAir(side, x, y, z, maxD) { let b = null, bd = maxD * maxD; for (const p of W.planes) { if (p.dead || p.crash || p.side === side || p.kind === "transport" && side === "enemy") continue; const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = p; } } return b; }
  function simPlanes(dt) {
    const st = W.stage;
    for (let i = W.planes.length - 1; i >= 0; i--) {
      const p = W.planes[i]; p.t += dt;
      if (p.dead) { W.planes.splice(i, 1); continue; }
      if (p.crash) { // spiral down trailing smoke, splash or boom
        p.vy = (p.vy || 0) - 18 * dt; p.y += p.vy * dt; p.h += dt * 1.6; p.roll += dt * 3; p.pitch = lerp(p.pitch, -0.7, dt);
        p.x += Math.sin(p.h) * p.sp * 0.7 * dt; p.z += Math.cos(p.h) * p.sp * 0.7 * dt;
        if (Math.random() < dt * 30) puff(p.x, p.y, p.z, { vy: 0, s0: 2, s1: 9, life: 6, c0: COLS.smokeDk, a: 0.75 });
        if (Math.random() < dt * 20) FIRE.spawn({ x: p.x, y: p.y, z: p.z, s0: 3, s1: 4, life: 0.3, c0: COLS.fire0, c1: COLS.fire1, a: 0.9 });
        const g = Math.max(gH(p.x, p.z), seaY(p.x, p.z));
        if (p.y <= g + 1) { boom(p.x, g + 0.5, p.z, p.kind === "bomber" ? 2 : 1.3); if (g > 0.1 && !isWater(p.x, p.z)) addFire(p.x, g + 1, p.z, 1.6, 25); p.dead = true; }
        continue;
      }
      if (p.kind === "bomber" || p.kind === "transport") {
        const turnOut = p.egress || st === "victory" || (p.kind === "bomber" && p.z < -650) || (p.kind === "transport" && p.dropN <= 0 && p.z < 250);
        if (turnOut) { p.egress = true; p.h += wrapA(0.05 - p.h) * Math.min(1, dt * 0.35); p.roll = lerp(p.roll, wrapA(0.05 - p.h) * 0.6, dt * 2); } else p.roll = lerp(p.roll, 0, dt);
        p.x += Math.sin(p.h) * p.sp * dt; p.z += Math.cos(p.h) * p.sp * dt;
        if (p.egress && p.z > 2200) { p.dead = true; continue; }
        p.trailCd -= dt;
        if (p.kind === "bomber" && p.trailCd <= 0 && p.y > 200) { p.trailCd = 0.11 / rate(); for (const s of [-1, 1]) { const ox = Math.cos(p.h) * s * 9, oz = -Math.sin(p.h) * s * 9; SMOKE.spawn({ x: p.x + ox - Math.sin(p.h) * 14, y: p.y - 1.5, z: p.z + oz - Math.cos(p.h) * 14, s0: 1.5, s1: 9, life: rnd(8, 11), c0: COLS.white, a: 0.55, wind: 0.6, drag: 0.1, fin: 0.02 }); } }
        if (p.kind === "bomber" && !p.egress && p.z < BEACH.road + 30 && p.z > -500) { p.bombCd -= dt; if (p.bombCd <= 0) { p.bombCd = rnd(0.35, 0.7); const T = Math.sqrt(2 * p.y / 9.8) * 0.5; const bx2 = p.x + Math.sin(p.h) * p.sp * T, bz2 = p.z + Math.cos(p.h) * p.sp * T; if (bz2 < BEACH.road - 4) W.shells.push({ x0: p.x, y0: p.y - 3, z0: p.z, x1: bx2, y1: Math.max(0.3, gH(bx2, bz2)), z1: bz2, T, t: 0, apex: 0, kind: null, ally: false, p: 1.4 }); } }
        if (p.kind === "transport" && p.dropN > 0 && p.z < BEACH.surf + 40 && p.z > BEACH.road - 20) { p.dropCd -= dt; if (p.dropCd <= 0) { p.dropCd = 0.45; p.dropN--; W.paras.push({ x: p.x + rnd(-3, 3), y: p.y - 4, z: p.z, vx: Math.sin(p.h) * 12, vz: Math.cos(p.h) * 12, open: 0, sw: Math.random() * 6 }); } }
        p.trailCd = Math.min(p.trailCd, 1);
        continue;
      }
      // fighters: pursue nearest enemy aircraft (dogfight), sweep toward the beach if none
      if (!p.tgt || p.tgt.dead || p.tgt.crash) p.tgt = nearestAir(p.side, p.x, p.y, p.z, 1600);
      let tx, ty, tz;
      const leaving = (st === "victory" && p.side === "enemy") || (st === "defeat" && p.side === "ally");
      if (leaving) { tx = p.x; ty = 400; tz = p.side === "enemy" ? 3000 : -3000; }
      else if (p.tgt) { tx = p.tgt.x + Math.sin(p.tgt.h) * 40; ty = p.tgt.y; tz = p.tgt.z + Math.cos(p.tgt.h) * 40; }
      else { tx = -40 + Math.sin(W.t * 0.2 + p.jink) * 300; ty = 160 + Math.sin(W.t * 0.3 + p.jink) * 40; tz = 520 + Math.cos(W.t * 0.17 + p.jink) * 260; }
      // keep inside the arena
      if (!leaving) { tx = clamp(tx, -900, 900); tz = clamp(tz, -200, 1500); ty = clamp(ty, 70, 420); }
      const wantH = Math.atan2(tx - p.x, tz - p.z), dh = wrapA(wantH - p.h), turn = clamp(dh, -1, 1) * 0.9;
      p.h += turn * dt; p.roll = lerp(p.roll, -turn * 1.1, dt * 3); const dist = Math.hypot(tx - p.x, tz - p.z);
      p.pitch = lerp(p.pitch, clamp(Math.atan2(ty - p.y, dist), -0.5, 0.5), dt * 2);
      p.x += Math.sin(p.h) * Math.cos(p.pitch) * p.sp * dt; p.z += Math.cos(p.h) * Math.cos(p.pitch) * p.sp * dt; p.y += Math.sin(p.pitch) * p.sp * dt;
      if (leaving && Math.abs(p.z) > 2500) { p.dead = true; continue; }
      p.fireCd -= dt;
      if (p.tgt && p.fireCd <= 0 && !leaving) {
        const dx = p.tgt.x - p.x, dy = p.tgt.y - p.y, dz = p.tgt.z - p.z, d = Math.hypot(dx, dy, dz), fw = (Math.sin(p.h) * dx + Math.cos(p.h) * dz) / (d || 1);
        if (d < 500 && fw > 0.85) { p.fireCd = rnd(0.9, 1.8); for (let k = 0; k < 4; k++) tracer(p.x + Math.sin(p.h) * 9, p.y, p.z + Math.cos(p.h) * 9, p.tgt.x + rnd(-6, 6), p.tgt.y + rnd(-3, 3), p.tgt.z + rnd(-6, 6), p.side === "ally", 700, 0.012); if (Math.random() < (p.side === "ally" ? 0.22 : 0.12)) downPlane(p.tgt); }
        else p.fireCd = 0.3;
      }
    }
    // AA guns & flak at epic aircraft and the gameplay raiders
    if (W.stage !== "victory" && W.stage !== "defeat") for (let g = 0; g < AAPOS.length; g++) {
      const [gx, gy, gz] = AAPOS[g]; const tgt = nearestAir("ally", gx, gy, gz, 1100); if (!tgt) continue;
      W.aaCd[g] -= dt;
      W.aaYaw[g] = Math.atan2(tgt.x - gx, tgt.z - gz);
      if (W.aaCd[g] <= 0) { W.aaCd[g] = 0.11; tracer(gx, gy + 1.8, gz, tgt.x + rnd(-15, 15), tgt.y + rnd(-10, 10), tgt.z + rnd(-15, 15), true, 520, 0.03); if (Math.random() < 0.06) boom(tgt.x + rnd(-25, 25), tgt.y + rnd(-12, 12), tgt.z + rnd(-25, 25), 1, "air"); if (Math.random() < 0.004) downPlane(tgt); }
    }
  }
  function downPlane(p) { if (!p || p.crash || p.dead) return; p.crash = true; p.vy = 0; boom(p.x, p.y, p.z, 0.8, "air"); if (p.kind === "fighter" && Math.random() < 0.9) W.paras.push({ x: p.x, y: p.y + 2, z: p.z, vx: 0, vz: 0, open: 0, sw: Math.random() * 6, pilot: true }); }
  function simHelis(dt) {
    const st = W.stage;
    for (let i = W.helis.length - 1; i >= 0; i--) {
      const h = W.helis[i]; h.t += dt; h.rot += dt * 28;
      if (h.dead) { W.helis.splice(i, 1); continue; }
      if (h.crash) { h.vy -= 12 * dt; h.y += h.vy * dt; h.spin += dt * 8; h.h += h.spin * dt; if (Math.random() < dt * 25) puff(h.x, h.y, h.z, { c0: COLS.smokeDk, s0: 1.5, s1: 6, life: 4, a: 0.7 }); const g = Math.max(gH(h.x, h.z), seaY(h.x, h.z)); if (h.y <= g + 1) { boom(h.x, g + 0.5, h.z, 1.1); h.dead = true; } continue; }
      const E = h.side === "enemy";
      let tx, tz, ty;
      if ((st === "victory" && E) || (st === "defeat" && !E)) { tx = h.x; tz = E ? 2000 : -800; ty = 60; if (Math.abs(h.z - tz) < 50) { h.dead = true; continue; } }
      else { h.orb += dt * 0.25; tx = -40 + Math.cos(h.orb + i) * 180; tz = (E ? BEACH.land + 70 : BEACH.road + 30) + Math.sin(h.orb * 1.3 + i) * 40; ty = 26 + Math.sin(h.orb * 2 + i) * 6; }
      const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz), wantH = Math.atan2(dx, dz); h.h += wrapA(wantH - h.h) * Math.min(1, dt * 1.6);
      const v = Math.min(h.sp, d * 0.5 + 6); h.x += Math.sin(h.h) * v * dt; h.z += Math.cos(h.h) * v * dt; h.y = lerp(h.y, ty, dt * 0.8);
      h.pitch = lerp(h.pitch || 0, clamp(v / 60, 0, 0.25), dt * 2);
      h.fireCd -= dt;
      if (h.fireCd <= 0 && st !== "victory" && st !== "defeat") { h.fireCd = rnd(1.5, 3.5); const tgx = E ? rnd(BEACH.x0, BEACH.x1) : h.x + rnd(-30, 30), tgz = E ? BEACH.trench + rnd(-6, 6) : BEACH.land + rnd(0, 50); for (let k = 0; k < 5; k++) tracer(h.x, h.y - 1, h.z, tgx + rnd(-4, 4), 0.5, tgz + rnd(-4, 4), !E, 450, 0.02); if (E && Math.random() < 0.35) W.shells.push({ x0: h.x, y0: h.y - 1, z0: h.z, x1: tgx, y1: Math.max(0.3, gH(tgx, tgz)), z1: tgz, T: 0.9, t: 0, apex: 0, kind: null, ally: false, p: 0.6 }); }
      if (h.y < 60 && Math.random() < dt * 3) DECAL.spawn({ x: h.x, y: Math.max(seaY(h.x, h.z), gH(h.x, h.z)) + 0.2, z: h.z, s0: 4, s1: 18, life: 1.8, c0: h.z > BEACH.shore ? COLS.white : COLS.dust, a: 0.35, tile: 1, rv: 1 });
      if (E && st !== "victory" && Math.random() < dt * 0.012) { h.crash = true; h.vy = 0; h.spin = 2; boom(h.x, h.y, h.z, 0.7, "air"); }
    }
  }
  function simParas(dt) {
    for (let i = W.paras.length - 1; i >= 0; i--) {
      const q = W.paras[i]; q.open = Math.min(1, q.open + dt * 1.2);
      const vy = q.open > 0.6 ? -5.5 : -18; q.y += vy * dt; q.vx *= Math.exp(-dt * 1.5); q.vz *= Math.exp(-dt * 1.5);
      q.x += (q.vx + WIND.x * 0.8) * dt; q.z += (q.vz + WIND.z * 0.8) * dt; q.sw += dt;
      const g = Math.max(gH(q.x, q.z), seaY(q.x, q.z) - 0.5);
      if (q.y <= g) { W.paras.splice(i, 1); if (q.pilot) { if (isWater(q.x, q.z)) SMOKE.spawn({ x: q.x, y: g + 0.3, z: q.z, vy: 2, s0: 1, s1: 3, life: 1.2, c0: COLS.white, a: 0.8 }); } else if (W.troops.length < BG.inf + BG.para) W.troops.push({ x: q.x, z: q.z, y: g, h: PI, st: W.stage === "victory" ? 5 : 0, tt: 0, tl: 0, ph: Math.random() * 6, sp: rnd(2.6, 3.8), goalX: q.x + rnd(-15, 15), goalZ: clamp(q.z - rnd(0, 6), BEACH.sand + 1, BEACH.shore), cover: rnd(2, 6), fireCd: rnd(1, 4), vx: 0, vy: 0, vz: 0, spin: 0, roll: 0, life: 0 }); }
    }
  }
  function simDebris(dt) {
    for (let i = W.debris.length - 1; i >= 0; i--) {
      const d = W.debris[i]; d.life -= dt; if (d.life <= 0) { W.debris.splice(i, 1); continue; }
      d.vy -= 24 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.wr * dt; d.ry += d.wr * 0.7 * dt;
      const g = Math.max(gH(d.x, d.z), seaY(d.x, d.z) - 0.8); if (d.y < g) { d.y = g; d.vy = Math.abs(d.vy) * 0.25; d.vx *= 0.5; d.vz *= 0.5; d.wr *= 0.5; }
      if (Math.random() < dt * 6 && d.life > 1.5) SMOKE.spawn({ x: d.x, y: d.y, z: d.z, s0: 0.6, s1: 2.2, life: 1.2, c0: COLS.smokeDk, a: 0.5 });
    }
  }
  function simTracers(dt) {
    for (let i = W.tracers.length - 1; i >= 0; i--) { const t = W.tracers[i]; t.life -= dt; if (t.life <= 0) { W.tracers.splice(i, 1); continue; } t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt; }
  }
  // searchlights + parachute flares at night, battlefield haze, smoke screens
  function simAtmosphere(dt) {
    const night = (C.TOD && C.TOD.lamp != null ? C.TOD.lamp : 0) > 0.3 || (BT.raw && BT.raw.nightMode);
    W.night = night;
    W.hazeCd -= dt;
    if (W.hazeCd <= 0) { W.hazeCd = 1.6 / rate(); const x = rnd(BEACH.x0 - 100, BEACH.x1 + 100), z = rnd(BEACH.road - 60, BEACH.land + 120); SMOKE.spawn({ x, y: rnd(6, 18), z, vx: WIND.x * 0.5, vz: WIND.z * 0.5, s0: rnd(60, 90), s1: rnd(140, 200), life: rnd(30, 45), c0: night ? lin(0x3a4250) : lin(0xb7ada0), a: night ? 0.12 : 0.1, tile: 0, rv: rnd(-0.03, 0.03), fin: 0.3 }); }
    if (W.smokeScreenT > 0) { W.smokeScreenT -= dt; if (Math.random() < dt * 6 * rate()) { const x = rnd(BEACH.x0 - 150, BEACH.x1 + 150), z = rnd(520, 640); SMOKE.spawn({ x, y: rnd(3, 10), z, vx: rnd(-1, 1), vy: rnd(0.3, 1.2), vz: rnd(-1, 1), s0: rnd(14, 22), s1: rnd(45, 70), life: rnd(35, 50), c0: lin(0xdcdcd6), c1: lin(0xbdbdb5), a: 0.55, wind: 0.5, drag: 0.2, fin: 0.1 }); } }
    if (night) {
      W.flareCd -= dt;
      if (W.flareCd <= 0 && W.stage !== "idle" && W.stage !== "briefing") { W.flareCd = rnd(3, 6) / rate(); const x = rnd(BEACH.x0, BEACH.x1), z = rnd(BEACH.shore, 600); FIRE.spawn({ x, y: rnd(140, 200), z, vy: -4, s0: 6, s1: 5, life: 22, c0: [3.5, 3.2, 2.4], c1: [2.5, 1.6, 0.8], a: 1, tile: 3, rv: 0, fin: 0.02, wind: 0.3 }); W.flares.push({ x, y: 170, z, t: 0 }); }
      for (let i = W.flares.length - 1; i >= 0; i--) { const f = W.flares[i]; f.t += dt; f.y -= 4 * dt; f.x += WIND.x * 0.3 * dt; if (f.t > 22) { W.flares.splice(i, 1); continue; } if (C.dynGlow) C.dynGlow.add(f.x, f.y, f.z, 1, 0.9, 0.7, 60, 0.7); }
    }
  }

  // ---------------------------------------------------------------- director: what the layer does in each campaign stage
  function director(dt) {
    const st = W.stage;
    if (st !== W.lastStage) { onStage(st, W.lastStage); W.lastStage = st; W.stageT = 0; }
    W.stageT += dt;
    if (st === "briefing" || st === "idle") return;
    const combat = st === "landing" || st === "beachhead" || st === "turning" || st === "final" || st === "legacy";
    // air
    W.bomberCd -= dt; if (W.bomberCd <= 0 && (st === "raid" || combat)) { W.bomberCd = st === "raid" ? rnd(16, 24) : rnd(30, 45); spawnBombers(); }
    W.sweepCd -= dt; if (W.sweepCd <= 0 && st !== "victory" && st !== "defeat") { W.sweepCd = rnd(10, 16); spawnSweep("enemy", 2 + (Math.random() < 0.5 ? 2 : 0)); spawnSweep("ally", st === "turning" || st === "final" ? 4 : 2); }
    W.heliCd -= dt; if (W.heliCd <= 0 && combat) { W.heliCd = rnd(20, 30); spawnHelis(3 + Math.round(BG.helis / 5)); if (st === "turning" || st === "final") spawnHelis(2, "ally"); }
    if (st === "landing" && !W.paraDone && W.stageT > 8) { W.paraDone = true; spawnParadrop(); }
    // landing waves (staggered)
    if (combat && st !== "final") { W.nextWave -= dt; if (W.nextWave <= 0) { W.nextWave = st === "landing" ? 14 : 20; launchWave(); } }
    if ((st === "turning" || st === "final") && !W.alliedFleet) alliedFleetArrives();
    // coastal guns
    if (st !== "victory" && st !== "defeat") for (let g = 0; g < GUNPOS.length; g++) { W.gunCd[g] -= dt; if (W.gunCd[g] <= 0) { W.gunCd[g] = rnd(7, 13) / rate(); if (st !== "raid" || W.stageT > 40) fireCoastal(...GUNPOS[g]); } }
    // the gameplay enemy ships also get damage-state dressing (fires, listing, bubbles when sinking)
    for (const s of BT.enemyNavy) {
      if (s.dead || !s.mesh) continue;
      const dmg = 1 - Math.max(0, s.hp) / (s.maxHp || 300);
      if (!s.sinking) { const side = (s.x % 2) > 0 ? 1 : -1; s.mesh.rotation.z = lerp(s.mesh.rotation.z, side * dmg * 0.07, dt * 0.4); if (dmg > 0.3 && (s._epicFires || 0) < Math.ceil(dmg * 3)) { s._epicFires = (s._epicFires || 0) + 1; addFire(rnd(-6, 6), 10, rnd(-35, 35), 1.4 + dmg, 300, s.mesh); } }
      else { if (Math.random() < dt * 14) SMOKE.spawn({ x: s.x + rnd(-25, 25), y: seaY(s.x, s.z) + 0.3, z: s.z + rnd(-40, 40), vy: rnd(1, 3), s0: 1.5, s1: 5, life: 2, c0: COLS.white, a: 0.75 }); if (Math.random() < dt * 2.5) DECAL.spawn({ x: s.x + rnd(-20, 20), y: seaY(s.x, s.z) + 0.25, z: s.z + rnd(-40, 40), s0: 12, s1: 40, life: 10, c0: COLS.white, a: 0.6, tile: 1, rv: 0 }); if (!s._epicSinkFx) { s._epicSinkFx = 1; SCORCH.spawn({ x: s.x, y: seaY(s.x, s.z) + 0.22, z: s.z, s0: 50, s1: 90, life: 80, c0: [0.04, 0.04, 0.05], a: 0.5, tile: 2, rv: 0 }); for (let k = 0; k < 4; k++) boom(s.x + rnd(-30, 30), 6, s.z + rnd(-40, 40), 1.5, "ship"); } }
    }
    // allied fleet impostors can sink a few enemy escorts during the counterattack
    if (st === "final" && Math.random() < dt * 0.05) { const e = W.ships.filter((q) => q.side === "enemy" && !q.dead && q.sink === 0); if (e.length) { const q = pick(e); q.fires += 2; q.dmg = q.hp; q.sink = 0.001; } }
  }
  function onStage(st, prev) {
    if (st === "raid" || st === "legacy") { W.bomberCd = 3; W.sweepCd = 6; }
    if (st === "landing") { W.nextWave = 2; W.smokeScreenT = 40; W.heliCd = 6; for (let i = 0; i < 40; i++) SMOKE.spawn({ x: rnd(BEACH.x0 - 150, BEACH.x1 + 150), y: rnd(3, 10), z: rnd(520, 640), vy: 0.5, s0: 20, s1: 60, life: rnd(35, 50), c0: lin(0xdcdcd6), a: 0.5, wind: 0.5, fin: 0.1 }); }
    if (st === "victory") { for (const t of W.troops) if (t.st < 2) { t.st = 5; t.tt = 0; } }
    if (st === "turning") alliedFleetArrives();
    void prev;
  }

  // ---------------------------------------------------------------- render packing
  const tmpC = new THREE.Color();
  function pack() {
    const cam = C.camera; cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(_pm);
    for (const p of POOLS) p.begin();
    let shipN = 0;
    for (const s of W.ships) { if (s.dead || (s.side === "enemy" && ++shipN > BG.ships)) continue; tmpC.setRGB(s.side === "ally" ? 0.92 : 1, s.side === "ally" ? 0.98 : 0.97, s.side === "ally" ? 1.06 : 0.95); if (s.fires > 0) tmpC.multiplyScalar(Math.max(0.6, 1 - s.fires * 0.1)); SHIP[s.kind].add(s.x, s.y, s.z, s.h, s.sink > 0 ? -0.05 * s.sink : 0, s.list, 1, tmpC); }
    for (const c of W.craft) { if (c.delay > 0) continue; (c.hover ? LCAC : LCU).add(c.x, c.y, c.z, c.h, 0, c.roll || 0, 1, c.dead ? wreckCol : whiteCol); }
    const stride = (t) => ((W.t * (t.sp || 3) * 1.6 + t.ph) % 2) < 1 ? 0 : 1;
    for (const t of W.troops) {
      const pose = t.st === 0 || t.st === 4 ? stride(t) : t.st === 1 ? 3 : t.st === 5 ? 2 : 0;
      INF.enemy[pose].add(t.x, t.y, t.z, t.h, t.st === 2 ? t.roll : 0, t.st === 2 ? t.roll * 0.4 : 0);
    }
    for (const a of W.allies) {
      const pose = a.st === 3 ? 3 : a.st === 2 ? 0 : (a.st === 0 && W.stage === "defeat") || a.st === 6 ? (((W.t * 5 + a.ph) % 2) < 1 ? 0 : 1) : 0;
      INF.ally[W.stage === "victory" && a.st !== 2 ? 2 : pose].add(a.x, a.y, a.z, a.h, a.st === 2 ? a.roll : 0, 0);
    }
    for (const q of W.paras) { if (q.open > 0.3) CHUTE.add(q.x, q.y, q.z, q.sw, Math.sin(q.sw * 1.3) * 0.12, Math.sin(q.sw) * 0.12, Math.min(1, q.open)); if (!q.pilot) INF.enemy[2].add(q.x, q.y - 0.4, q.z, q.sw, 0, 0); else INF.ally[2].add(q.x, q.y - 0.4, q.z, q.sw, 0, 0); }
    for (const k of W.tanks) TANK[k.side].add(k.x, Math.max(0.2, gH(k.x, k.z)), k.z, k.h, 0, 0, 1, k.dead ? wreckCol : whiteCol);
    for (const p of W.planes) {
      if (p.kind === "bomber") BOMB.add(p.x, p.y, p.z, p.h, -p.pitch, p.roll);
      else if (p.kind === "transport") TRANS.add(p.x, p.y, p.z, p.h, 0, p.roll);
      else FIGHT[p.side].add(p.x, p.y, p.z, p.h, -p.pitch, p.roll);
    }
    for (const h of W.helis) { HELI[h.side].add(h.x, h.y, h.z, h.h, h.pitch || 0, 0); ROTOR.add(h.x, h.y + 3.6, h.z, h.rot, h.pitch || 0, 0, 7.5); }
    for (const d of W.debris) DEBRIS.add(d.x, d.y, d.z, d.ry, d.rx, 0, d.s, d.col);
    for (const c of W.craters) CRATER.add(c.x, c.y, c.z, c.rot, 0, 0, c.s, null, c.s * 0.9);
    // tracers: stretched along velocity
    for (const t of W.tracers) {
      const sp = Math.hypot(t.vx, t.vy, t.vz) || 1; _sph.center.set(t.x, t.y, t.z); _sph.radius = 10; if (!frustum.intersectsSphere(_sph)) continue;
      _p.set(t.x, t.y, t.z); _q.setFromUnitVectors(ZUP, _v3.set(t.vx / sp, t.vy / sp, t.vz / sp)); _s.set(1, 1, Math.min(14, sp * 0.022));
      if (TRACER.n < TRACER.cap) { TRACER.im.setMatrixAt(TRACER.n, _m.compose(_p, _q, _s)); TRACER.im.setColorAt(TRACER.n, t.ally ? COLS.tracerA : COLS.tracerE); TRACER.n++; }
    }
    for (const sh of W.shells) { if (sh.x == null) continue; const sp = Math.hypot(sh.vx, sh.vy, sh.vz) || 1; _p.set(sh.x, sh.y, sh.z); _q.setFromUnitVectors(ZUP, _v3.set(sh.vx / sp, sh.vy / sp, sh.vz / sp)); _s.set(2, 2, 8); if (TRACER.n < TRACER.cap) { TRACER.im.setMatrixAt(TRACER.n, _m.compose(_p, _q, _s)); TRACER.im.setColorAt(TRACER.n, sh.ally ? COLS.tracerA : COLS.tracerE); TRACER.n++; } }
    // static AA & coastal guns (turrets track targets)
    for (let g = 0; g < AAPOS.length; g++) AAG.add(AAPOS[g][0], AAPOS[g][1], AAPOS[g][2], W.aaYaw[g] || 0, 0, 0);
    for (const gp of GUNPOS) GUNG.add(gp[0], gp[1] - 2.2, gp[2], 0, 0, 0);
    // searchlights at night
    if (W.night) for (let b = 0; b < Math.min(BG.beams, BEAMPOS.length); b++) {
      const [x, y, z] = BEAMPOS[b], a = W.t * 0.25 + b * 1.7, el = 0.35 + Math.sin(W.t * 0.31 + b) * 0.25;
      _p.set(x, y, z); _v3.set(Math.sin(Math.sin(a) * 0.9) * Math.cos(el + 0.6), Math.sin(el + 0.6), Math.cos(Math.sin(a) * 0.9) * Math.cos(el + 0.6)).normalize(); _q.setFromUnitVectors(YUP, _v3); _s.set(9, 520, 9);
      if (BEAM.n < BEAM.cap) { BEAM.im.setMatrixAt(BEAM.n++, _m.compose(_p, _q, _s)); }
      if (C.dynGlow) C.dynGlow.add(x, y, z, 1, 0.95, 0.8, 5, 1);
    }
    for (const p of POOLS) p.end();
  }
  const ZUP = new THREE.Vector3(0, 0, 1), YUP = new THREE.Vector3(0, 1, 0), _v3 = new THREE.Vector3();
  W.aaCd = AAPOS.map(() => rnd(0, 1)); W.aaYaw = AAPOS.map(() => 0); W.gunCd = GUNPOS.map(() => rnd(2, 8)); W.flares = [];

  // ---------------------------------------------------------------- lifecycle
  const GROUP = [SMOKE.mesh, FIRE.mesh, DECAL.mesh, SCORCH.mesh, GLOWF.mesh, DEF, ...POOLS.map((p) => p.im)];
  function activate() {
    W.active = true; W.t = 0; W.lastStage = ""; W.paraDone = false; W.alliedFleet = false; W.waveN = 0; W.nextWave = 999;
    for (const o of GROUP) scene.add(o);
    spawnFleet(); spawnAllies(); applyShadows();
  }
  function deactivate() {
    W.active = false;
    for (const o of GROUP) scene.remove(o);
    if (W.far) scene.remove(W.far);
    for (const k of ["ships", "craft", "troops", "allies", "tanks", "planes", "helis", "paras", "shells", "tracers", "debris", "craters", "fires", "decals", "flares"]) W[k].length = 0;
    SMOKE.clear(); FIRE.clear(); DECAL.clear(); SCORCH.clear(); GLOWF.clear();
    for (const s of BT.enemyNavy || []) { s._epicFires = 0; s._epicSinkFx = 0; }
  }
  // better explosions for every gameplay blast during the battle (wraps the shared military FX hook)
  function hookBooms() {
    const tr = window.DGM_MIL && window.DGM_MIL.tr; if (!tr || tr.__epicHooked || !tr.fxBoom) return !!(tr && tr.__epicHooked);
    const orig = tr.fxBoom; tr.__epicHooked = true;
    tr.fxBoom = function (x, y, z, p) { const r = orig.apply(this, arguments); try { if (W.active && Math.hypot(x - (-40), z - 420) < 1400) boom(x, y, z, Math.min(2.2, (p || 1) * 0.9)); } catch (e) { /* visual only */ } return r; };
    return true;
  }
  let hooked = false, errOnce = false;
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    const t0 = performance.now();
    try { tick(dt); if (W.active) QS.tickMs = lerp(QS.tickMs || 0, performance.now() - t0, 0.05); } catch (e) { if (!errOnce) { errOnce = true; console.warn("[dgm-invasion-epic]", e); } }
  };
  function tick(dt) {
    const B = BT.raw; if (!B) return;
    const want = B.active && B.zone && B.zone.name === "PEPINO BEACH" && B.stage !== "idle";
    if (want && !W.active) activate(); else if (!want && W.active) deactivate();
    if (!W.active) return;
    if (!hooked) hooked = hookBooms();
    dt = Math.min(dt, 0.1);
    W.t += dt; W.frame++; W.stage = B.stage === "legacy" ? "legacy" : B.stage; W.audioCd -= dt;
    const cam = C.camera; camX = cam.position.x; camY = cam.position.y; camZ = cam.position.z;
    autoQuality(dt);
    SMOKE.budget = BG.smoke; FIRE.budget = BG.fire; SCORCH.budget = BG.decals; DECAL.budget = 250 + BG.decals * 2;
    director(dt);
    simShips(dt); simShells(dt); simCraft(dt); simTroops(dt); simAllies(dt); simTanks(dt); simPlanes(dt); simHelis(dt); simParas(dt); simDebris(dt); simTracers(dt); simAtmosphere(dt); updateFires(dt);
    // keep crowds within the active budget after a quality drop
    if (W.troops.length > BG.inf + BG.para) W.troops.splice(0, Math.min(8, W.troops.length - BG.inf - BG.para));
    if (W.allies.length > BG.ally) W.allies.length = BG.ally;
    SMOKE.update(dt); FIRE.update(dt); DECAL.update(dt); SCORCH.update(dt); GLOWF.update(dt);
    pack();
  }

  window.DGM_EPIC = {
    get quality() { return QS.level; }, get locked() { return QS.locked; },
    setQuality, auto() { QS.locked = false; },
    boom: (x, y, z, p, kind) => boom(x, y, z, p, kind),
    visible(on) { for (const o of GROUP) o.visible = !!on; if (W.far) W.far.visible = !!on; }, // perf A/B toggle
    stats() {
      const al = (a) => a.filter((q) => !q.dead).length;
      return {
        quality: QS.level, locked: QS.locked, frameMsEMA: +QS.ema.toFixed(1), layerTickMs: +(QS.tickMs || 0).toFixed(2), active: W.active, stage: W.stage,
        ships: al(W.ships), shipsEnemy: W.ships.filter((s) => !s.dead && s.side === "enemy").length, shipsAlly: W.ships.filter((s) => !s.dead && s.side === "ally").length, farImpostors: W.far && W.far.parent ? 52 : 0,
        landingCraft: W.craft.filter((c) => !c.dead && !(c.delay > 0)).length, waves: W.waveN,
        infantryEnemy: W.troops.length, infantryAlly: W.allies.length, surrendering: W.troops.filter((t) => t.st === 5).length, paratroopers: W.paras.length,
        tanks: W.tanks.filter((t) => !t.dead).length, wrecks: W.tanks.filter((t) => t.dead).length,
        bombers: W.planes.filter((p) => p.kind === "bomber" && !p.dead).length, fighters: W.planes.filter((p) => p.kind === "fighter" && !p.dead).length, transports: W.planes.filter((p) => p.kind === "transport").length, helis: al(W.helis),
        tracers: W.tracers.length, shells: W.shells.length, smoke: SMOKE.n, fire: FIRE.n, decals: DECAL.n + SCORCH.n, scorch: SCORCH.n, glows: GLOWF.n, debris: W.debris.length, craters: W.craters.length, fires: W.fires.length,
        drawPools: POOLS.filter((p) => p.im.count > 0).length
      };
    },
    _W: W
  };
  console.info("[dgm-invasion-epic] massive invasion layer ready (quality " + QS.level + ")");
}

(function boot() {
  if (window.DGM_CORE && window.DGM_BATTLE) { initEpic(); return; }
  const t = setInterval(() => { if (window.DGM_CORE && window.DGM_BATTLE) { clearInterval(t); initEpic(); } }, 150);
})();
