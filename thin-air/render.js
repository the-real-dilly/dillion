// THIN AIR — renderer: scene, lights, terrain, static features, crevasse slots, dynamic actors.
// Art modules are passed in (`art` = { look, climbers, props, hallucinations, sky, fx }) so the
// placeholders and the art helper's modules are interchangeable. See `// INTEGRATION:` marks.

import * as THREE from "three";
import { createTerrain } from "./terrain.js?v=20261216133009";
import { clamp, lerp } from "./util.js?v=20261216133009";
import { mergeBufferGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";

const QUALITY = {
  high: { pixelRatio: 1.5, shadow: 2048, aa: true, lod: "high", cull: 700, snow: true },
  low: { pixelRatio: 1, shadow: 0, aa: false, lod: "low", cull: 380, snow: true },
};

export function pickQuality(setting, mobile) {
  if (setting === "high" || setting === "low") return setting;
  return mobile ? "low" : "high";
}

// A fixed pool of boot impressions. Sample the actual slope under each foot
// so the prints follow the glacier without modifying collision or route data.
function createTracks(scene, M) {
  const canvas = document.createElement("canvas");
  canvas.width = 48; canvas.height = 96;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#435572";
  for (let y = 8; y <= 88; y += 8) {
    if (y === 56) continue;
    const inset = y === 8 || y === 88 ? 11 : y < 44 ? 4 : 8;
    ctx.fillRect(inset, y, 48 - inset * 2, 6);
  }
  const mat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, opacity: 0.38,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const capacity = 96;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.19, 0.39), mat, capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const stamp = new THREE.Object3D(), normal = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  let cursor = 0;
  function step(c) {
    if (!c || !c.grounded || c.mode === "ladder" || c.surface !== "snow") return;
    const side = c.stepPhase < 0.5 ? -0.13 : 0.13;
    const x = c.x + Math.cos(c.yaw) * side, z = c.z - Math.sin(c.yaw) * side;
    const h = M.height(x, z);
    if (Math.abs(h - c.y) > 0.35) return;
    normal.set(M.height(x-0.1,z) - M.height(x+0.1,z), 0.2, M.height(x,z-0.1) - M.height(x,z+0.1)).normalize();
    stamp.position.set(x, h + 0.012, z);
    stamp.quaternion.setFromUnitVectors(up, normal);
    stamp.rotateZ(c.yaw);
    stamp.updateMatrix();
    mesh.setMatrixAt(cursor, stamp.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    cursor = (cursor + 1) % capacity;
    mesh.count = Math.min(mesh.count + 1, capacity);
  }
  return { step, clear() { mesh.count = cursor = 0; } };
}

export function createRender(M, opts) {
  const art = opts.art;
  let qName = opts.quality || "high";
  let Q = QUALITY[qName];
  const canvas = opts.canvas;
  if (THREE.ColorManagement && "legacyMode" in THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, stencil: true, powerPreference: "high-performance", preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = Q.shadow > 0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1d4a);
  scene.fog = new THREE.Fog(0x9cc4ec, 300, 2800);
  const camera = new THREE.PerspectiveCamera(opts.fov || 65, window.innerWidth / window.innerHeight, 0.15, 18000);
  camera.position.set(0, 20, 30);
  scene.add(camera);

  // ---------------------------------------------------------------- lights (PBR alpine 3-point rig)
  const hemi = new THREE.HemisphereLight(0xd6e8ff, 0x35486e, 0.62);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.48);
  sun.castShadow = Q.shadow > 0;
  const setShadow = () => {
    sun.castShadow = Q.shadow > 0;
    sun.shadow.mapSize.set(Q.shadow || 512, Q.shadow || 512);
    const sc = sun.shadow.camera;
    sc.left = -52; sc.right = 52; sc.top = 52; sc.bottom = -52; sc.near = 1; sc.far = 420;
    sc.updateProjectionMatrix();
    sun.shadow.bias = -0.001; sun.shadow.normalBias = 0.18;
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  };
  setShadow();
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0x88c8ff, 0.36);
  scene.add(rim, rim.target);
  const headlamp = new THREE.SpotLight(0xfff1d0, 0, 62, 0.58, 0.55, 1.15);
  scene.add(headlamp, headlamp.target);

  // ---------------------------------------------------------------- sky / fx / snow (art)
  const sky = art.sky.createSky(scene, renderer);
  const fx = art.fx.createFX(renderer, scene, camera);
  if (fx.setMobile) fx.setMobile(qName === "low");
  const snow = art.fx.createSnow(scene);

  // ---------------------------------------------------------------- terrain
  const contacts = Array.from({ length: 4 }, () => new THREE.Vector3());
  const terrain = createTerrain(M, scene, { material: art.look.makeTerrainMaterial(contacts), quality: Q.lod });
  const tracks = createTracks(scene, M);

  // ---------------------------------------------------------------- static features
  const world = new THREE.Group(); world.name = "features"; scene.add(world);
  const cullables = [];
  const animatedProps = [];
  const statics = []; // merged into a few batched meshes after the world is built
  const addAt = (obj, x, y, z, yaw = 0, batch = true) => {
    obj.position.set(x, y, z); obj.rotation.y = yaw; world.add(obj);
    let hasAnim = !!(obj.userData && obj.userData.update);
    obj.traverse((c) => { if (c.userData && c.userData.update) hasAnim = true; });
    if (hasAnim) animatedProps.push(obj);
    if (batch && !hasAnim && !(obj.userData && obj.userData.noBatch)) statics.push(obj);
    else cullables.push(obj);
    return obj;
  };
  const P = art.props;
  for (const L of M.ladders) {
    const o = P.makeProp("ladder", { len: L.len + 0.6 });
    o.position.set((L.a[0] + L.b[0]) / 2, (L.a[1] + L.b[1]) / 2, (L.a[2] + L.b[2]) / 2);
    o.lookAt(L.b[0], L.b[1], L.b[2]);
    world.add(o); statics.push(o);
  }
  for (const fr of M.fixedRopes) world.add(P.makeProp("fixed-rope", { points: fr.points }));
  for (const a of M.anchors) addAt(P.makeProp("anchor"), a.x, M.height(a.x, a.z), a.z);
  const cacheObjs = new Map();
  for (const c of M.caches) cacheObjs.set(c.id, addAt(P.makeProp("o2-cache"), c.x, c.y, c.z, Math.random() * 6, false));
  for (const s of M.seracs) addAt(P.makeProp("serac", { size: s.size, overhang: !!s.overhang, seed: Math.round((s.x + s.z) * 13) }), s.x, s.y - 1, s.z, s.yaw || 0);
  M.campProps.forEach((list, ci) => {
    list.forEach((pr, k) => {
      let o;
      if (pr.kind === "pennants") o = P.makeProp("pennants", { a: [0, 0, 0], b: [pr.x2 - pr.x, M.height(pr.x2, pr.z2) - pr.y, pr.z2 - pr.z], seed: ci * 17 + k });
      else if (pr.kind === "tent") o = P.makeProp("tent", { variant: (ci * 3 + k) % 5, glow: k % 2 === 0, seed: ci * 13 + k });
      else if (pr.kind === "camp-lamp") o = P.makeProp("camp-lamp", { light: false });
      else o = P.makeProp(pr.kind, { seed: ci * 19 + k });
      addAt(o, pr.x, pr.y, pr.z, pr.yaw || 0);
    });
  });
  // one warm point light per camp (cheap), only near the camera
  const campLights = M.camps.slice(0, 5).map((c) => { const l = new THREE.PointLight(0xffb870, 0, 28, 1.5); l.position.set(c.x, c.y + 2.4, c.z); scene.add(l); return l; });

  // route wands (bamboo marker poles) — readable line through whiteout
  {
    const n = Math.floor(M.routeLength / 22);
    const pole = new THREE.CylinderGeometry(0.028, 0.028, 1.65, 5); pole.translate(0, 0.82, 0);
    const flag = new THREE.PlaneGeometry(0.34, 0.22); flag.translate(0.18, 1.48, 0);
    const poles = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0xc9a66b, roughness: 0.78 }), n * 2);
    const flags = new THREE.InstancedMesh(flag, new THREE.MeshStandardMaterial({ color: 0xff6e1a, emissive: 0x3a1200, roughness: 0.55, side: THREE.DoubleSide }), n * 2);
    const o = new THREE.Object3D();
    let k = 0;
    for (let i = 1; i < n; i++) {
      const p = M.routeAt(i * 22);
      if (M.crevasseAt(p.x, p.z, true, 2)) continue;
      for (const side of [-1, 1]) {
        const off = (p.w || 3) * 0.5 + 1.3;
        const x = p.x + p.rx * off * side, z = p.z + p.rz * off * side;
        if (M.crevasseAt(x, z, true, 1)) continue;
        o.position.set(x, M.height(x, z) - 0.1, z); o.rotation.set(0, i, 0.05 * side); o.updateMatrix();
        poles.setMatrixAt(k, o.matrix); flags.setMatrixAt(k, o.matrix); k++;
      }
    }
    poles.count = k; flags.count = k;
    world.add(poles, flags);
  }

  // cornice overhang lip (white slab hanging past the crest)
  for (const cn of M.cornices) {
    const pts = cn.points;
    const pos = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const quad = (p0, p1, p2, p3) => pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
      const ua = [a.lip[0], a.lip[1] + 0.2, a.lip[2]], ub = [b.lip[0], b.lip[1] + 0.2, b.lip[2]];
      const da = [a.lip[0], a.lip[1] - 1.4, a.lip[2]], db = [b.lip[0], b.lip[1] - 1.4, b.lip[2]];
      quad(a.crest, b.crest, ub, ua);
      quad(ua, ub, db, da);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide, flatShading: true }));
    m.receiveShadow = true;
    world.add(m); statics.push(m);
  }

  // ---------------------------------------------------------------- crevasse slots (stencil holes)
  // Terrain stays at surface level; a stencil mask marks the visible footprint, then the slot interior
  // (walls + floor) is drawn there ignoring the terrain's depth. Actors inside the slot draw after it.
  const maskMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const inMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, depthTest: false, depthWrite: true, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.KeepStencilOp, fog: true });
  function buildCrevasse(cv) {
    const La = cv.len, Wd = cv.width, D = cv.depth;
    const ax = cv.ax, az = cv.az, bx = -az, bz = ax; // long axis, across axis
    const nA = Math.max(2, Math.ceil(La / 2)), nB = 2;
    const P2 = (a, b, dy = 0) => { const x = cv.x + ax * a + bx * b, z = cv.z + az * a + bz * b; return [x, M.height(x, z) + dy, z]; };
    // mask: footprint grid
    const mpos = [];
    for (let i = 0; i < nA; i++) for (let j = 0; j < nB; j++) {
      const a0 = -La / 2 + (i / nA) * La, a1 = -La / 2 + ((i + 1) / nA) * La;
      const b0 = -Wd / 2 + (j / nB) * Wd, b1 = -Wd / 2 + ((j + 1) / nB) * Wd;
      const p00 = P2(a0, b0, 0.04), p10 = P2(a1, b0, 0.04), p01 = P2(a0, b1, 0.04), p11 = P2(a1, b1, 0.04);
      mpos.push(...p00, ...p11, ...p10, ...p00, ...p01, ...p11);
    }
    const mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.Float32BufferAttribute(mpos, 3));
    // interior: crisp glacial blue rim descending into deep sapphire-indigo abyss
    const ipos = [], icol = [];
    const top = new THREE.Color(0x5ab4eb), mid = new THREE.Color(0x155296), bot = new THREE.Color(0x040b1e);
    const tmpC = new THREE.Color();
    const push = (p, c, j = 1) => { ipos.push(...p); tmpC.copy(c).multiplyScalar(j); icol.push(tmpC.r, tmpC.g, tmpC.b); };
    // floor
    for (let i = 0; i < nA; i++) {
      const a0 = -La / 2 + (i / nA) * La, a1 = -La / 2 + ((i + 1) / nA) * La;
      const q = [[a0, -Wd / 2], [a1, -Wd / 2], [a1, Wd / 2], [a0, Wd / 2]].map(([a, b]) => { const p = P2(a, b); p[1] -= D; return p; });
      for (const k of [0, 1, 2, 0, 2, 3]) push(q[k], bot);
    }
    const wall = (pts, sideBias = 1) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const j = sideBias * (0.9 + ((i * 7) % 5) * 0.045);
        const am = [a[0], a[1] - D * 0.32, a[2]], bm = [b[0], b[1] - D * 0.32, b[2]];
        const ad = [a[0], a[1] - D, a[2]], bd = [b[0], b[1] - D, b[2]];
        push(a, top, j); push(b, top, j); push(bm, mid, j); push(a, top, j); push(bm, mid, j); push(am, mid, j);
        push(am, mid, j); push(bm, mid, j); push(bd, bot, j); push(am, mid, j); push(bd, bot, j); push(ad, bot, j);
      }
    };
    const edgeA = (b) => { const r = []; for (let i = 0; i <= nA; i++) r.push(P2(-La / 2 + (i / nA) * La, b, 0.02)); return r; };
    wall(edgeA(-Wd / 2), 1.06); wall(edgeA(Wd / 2), 0.84);
    wall([P2(-La / 2, -Wd / 2, 0.02), P2(-La / 2, Wd / 2, 0.02)], 0.94); wall([P2(La / 2, -Wd / 2, 0.02), P2(La / 2, Wd / 2, 0.02)], 0.94);
    const ig = new THREE.BufferGeometry();
    ig.setAttribute("position", new THREE.Float32BufferAttribute(ipos, 3));
    ig.setAttribute("color", new THREE.Float32BufferAttribute(icol, 3));
    return { mask: mg, inner: ig };
  }
  function crevMeshes(G, key = "") {
    const g = new THREE.Group();
    const mask = new THREE.Mesh(G.mask, maskMat); mask.renderOrder = -5;
    const inner = new THREE.Mesh(G.inner, inMat); inner.renderOrder = -4;
    g.add(mask, inner);
    g.name = "crevasses" + key;
    world.add(g);
    return g;
  }
  {
    const tiles = new Map();
    for (const cv of M.crevasses) if (!cv.hidden) {
      const k = Math.floor(cv.x / 400) + "," + Math.floor(cv.z / 400);
      if (!tiles.has(k)) tiles.set(k, []);
      tiles.get(k).push(buildCrevasse(cv));
    }
    for (const [k, list] of tiles) crevMeshes({ mask: mergeBufferGeometries(list.map((x) => x.mask)), inner: mergeBufferGeometries(list.map((x) => x.inner)) }, k);
  }
  // hidden crevasses: a subtle icy sag line (observant players can spot it), wands when revealed
  const sagMat = new THREE.MeshBasicMaterial({ color: 0x628ec2, transparent: true, opacity: 0.14, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const hiddenObjs = new Map();
  for (const cv of M.crevasses) if (cv.hidden) {
    const len = cv.len, w = cv.width * 0.8, n = Math.ceil(len / 2);
    const pos = [];
    const Pp = (a, b) => { const x = cv.x + cv.ax * a - cv.az * b, z = cv.z + cv.az * a + cv.ax * b; return [x, M.height(x, z) + 0.03, z]; };
    for (let i = 0; i < n; i++) {
      const a0 = -len / 2 + (i / n) * len, a1 = -len / 2 + ((i + 1) / n) * len;
      const q = [Pp(a0, -w / 2), Pp(a1, -w / 2), Pp(a1, w / 2), Pp(a0, w / 2)];
      for (const k of [0, 2, 1, 0, 3, 2]) pos.push(...q[k]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const sag = new THREE.Mesh(g, sagMat); world.add(sag);
    hiddenObjs.set(cv.id, { sag, wands: null, hole: null });
  }
  function revealWands(cv) {
    const g = new THREE.Group();
    const pm = new THREE.MeshStandardMaterial({ color: 0xc9a66b, roughness: 0.8 }), fm = new THREE.MeshBasicMaterial({ color: 0xff2a6a, side: THREE.DoubleSide });
    for (const a of [-3, 3]) for (const side of [-1, 1]) {
      const b = side * (cv.width / 2 + 0.6);
      const x = cv.x + cv.ax * a - cv.az * b, z = cv.z + cv.az * a + cv.ax * b;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 4), pm); p.position.set(x, M.height(x, z) + 0.85, z);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), fm); f.position.set(x + 0.2, M.height(x, z) + 1.55, z);
      g.add(p, f);
    }
    world.add(g);
    return g;
  }

  // ---------------------------------------------------------------- static batching (draw calls)
  // Opaque static props are merged per material + custom shader key + 300 m tile.
  // Animated / cloth-flutter / transparent / light-bearing objects stay separate.
  function batchStatics(list) {
    const buckets = new Map();
    const keep = [];
    const wp = new THREE.Vector3();
    for (const root of list) {
      let ok = true;
      root.traverse((o) => {
        if (o.isLight || o.isInstancedMesh || o.isPoints || o.isLine || o.isSkinnedMesh || o.isSprite) ok = false;
        if (o.geometry && o.geometry.attributes && o.geometry.attributes.aFl) ok = false;
        if (o.material && (Array.isArray(o.material) || o.material.transparent || o.material.isShaderMaterial)) ok = false;
        if (o.userData && (o.userData.noBatch || o.userData.update)) ok = false;
      });
      if (!ok) { keep.push(root); continue; }
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        o.getWorldPosition(wp);
        const ck = typeof m.customProgramCacheKey === "function" ? m.customProgramCacheKey() : "";
        const key = [
          m.type, m.color ? m.color.getHexString() : "", m.emissive ? m.emissive.getHexString() : "",
          m.roughness ?? "", m.metalness ?? "", ck,
          m.side, m.vertexColors ? 1 : 0, m.flatShading ? 1 : 0, o.castShadow ? 1 : 0,
          Math.floor(wp.x / 300), Math.floor(wp.z / 300),
        ].join(":");
        let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && !(name === "color" && m.vertexColors)) g.deleteAttribute(name);
        if (!g.attributes.normal) g.computeVertexNormals();
        g.applyMatrix4(o.matrixWorld);
        if (!buckets.has(key)) buckets.set(key, { mat: m, cast: o.castShadow, geos: [] });
        buckets.get(key).geos.push(g);
      });
      root.parent && root.parent.remove(root);
    }
    let n = 0;
    for (const b of buckets.values()) {
      const merged = mergeBufferGeometries(b.geos);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, b.mat);
      mesh.castShadow = b.cast; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      world.add(mesh); n++;
    }
    for (const k of keep) cullables.push(k);
    return n;
  }
  const batchedMeshes = batchStatics(statics);

  // ---------------------------------------------------------------- dynamic: climbers, rope, hallucinations, pings, ice, puffs
  const climberObjs = new Map();
  let ropeObj = null;
  const halluObjs = new Map();
  const pingObjs = new Map();
  const iceObjs = new Map();
  const shadowGeo = new THREE.CircleGeometry(1, 24); shadowGeo.rotateX(-Math.PI / 2);
  const warnRingGeo = new THREE.RingGeometry(0.84, 1.0, 28); warnRingGeo.rotateX(-Math.PI / 2);
  const chunkGeo = new THREE.DodecahedronGeometry(1, 0);
  const iceMat = new THREE.MeshStandardMaterial({ color: 0x9fe6ff, roughness: 0.16, metalness: 0.12, flatShading: true });
  // snow puffs: one Points pool with soft radial powder sprite
  const puffTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(16, 16, 1, 16, 16, 15);
    gr.addColorStop(0, "rgba(255,255,255,0.95)");
    gr.addColorStop(0.45, "rgba(240,249,255,0.55)");
    gr.addColorStop(1, "rgba(240,249,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    const t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  })();
  const PUFF_N = 900;
  const puffPos = new Float32Array(PUFF_N * 3), puffVel = new Float32Array(PUFF_N * 3), puffLife = new Float32Array(PUFF_N);
  const puffGeo = new THREE.BufferGeometry(); puffGeo.setAttribute("position", new THREE.BufferAttribute(puffPos, 3));
  const puffMat = new THREE.PointsMaterial({ color: 0xf4fbff, map: puffTex, size: 0.78, transparent: true, opacity: 0.82, alphaTest: 0.02, depthWrite: false, sizeAttenuation: true });
  const puffs = new THREE.Points(puffGeo, puffMat); puffs.frustumCulled = false; scene.add(puffs);
  let puffHead = 0;
  for (let i = 0; i < PUFF_N; i++) puffPos[i * 3 + 1] = -99999;
  const burstV = new THREE.Vector3();
  function puff(x, y, z, n = 60, power = 4) {
    for (let k = 0; k < n; k++) {
      const i = puffHead; puffHead = (puffHead + 1) % PUFF_N;
      puffPos[i * 3] = x + (Math.random() - 0.5) * 1.2; puffPos[i * 3 + 1] = y + Math.random() * 0.8; puffPos[i * 3 + 2] = z + (Math.random() - 0.5) * 1.2;
      const a = Math.random() * Math.PI * 2, r = Math.random() * power;
      puffVel[i * 3] = Math.cos(a) * r; puffVel[i * 3 + 1] = Math.random() * power * 0.85; puffVel[i * 3 + 2] = Math.sin(a) * r;
      puffLife[i] = 1.0 + Math.random() * 1.2;
    }
    if (snow.burst) snow.burst(burstV.set(x, y + 0.3, z), Math.min(28, Math.max(4, Math.ceil(n * 0.45))));
  }
  function stepPuffs(dt) {
    for (let i = 0; i < PUFF_N; i++) {
      if (puffLife[i] <= 0) continue;
      puffLife[i] -= dt;
      if (puffLife[i] <= 0) { puffPos[i * 3 + 1] = -99999; continue; }
      puffVel[i * 3] *= 0.96; puffVel[i * 3 + 2] *= 0.96; puffVel[i * 3 + 1] = puffVel[i * 3 + 1] * 0.95 - 1.5 * dt;
      puffPos[i * 3] += puffVel[i * 3] * dt; puffPos[i * 3 + 1] += puffVel[i * 3 + 1] * dt; puffPos[i * 3 + 2] += puffVel[i * 3 + 2] * dt;
    }
    puffGeo.attributes.position.needsUpdate = true;
  }

  function syncClimbers(sim) {
    const seen = new Set();
    for (const c of sim.climbers) {
      seen.add(c.id);
      let o = climberObjs.get(c.id);
      if (!o) {
        o = art.climbers.makeClimber(c.look, { local: c.isLocal, lod: 0 });
        scene.add(o); climberObjs.set(c.id, o);
      }
    }
    for (const [id, o] of climberObjs) if (!seen.has(id)) { scene.remove(o); art.climbers.disposeClimber(o); climberObjs.delete(id); }
    if (sim.rope && sim.rope.count > 1) {
      if (!ropeObj || ropeObj.userData.forCount !== sim.rope.count) {
        if (ropeObj) { scene.remove(ropeObj); ropeObj.geometry && ropeObj.geometry.dispose(); ropeObj.material && ropeObj.material.dispose(); }
        ropeObj = art.climbers.makeRope({ maxSegments: sim.rope.count, color: 0xff5a36 });
        ropeObj.userData.forCount = sim.rope.count;
        scene.add(ropeObj);
      }
    } else if (ropeObj) { scene.remove(ropeObj); ropeObj.geometry && ropeObj.geometry.dispose(); ropeObj.material && ropeObj.material.dispose(); ropeObj = null; }
  }

  function disposeHallu(o) {
    if (art.hallucinations.disposeHallucination) {
      art.hallucinations.disposeHallucination(o);
      if (o.parent) o.parent.remove(o);
      return;
    }
    scene.remove(o);
    o.traverse((x) => {
      if (x.geometry && !(x.userData && x.userData.sharedGeo)) x.geometry.dispose();
      if (x.material && !(x.userData && x.userData.sharedMat)) (Array.isArray(x.material) ? x.material : [x.material]).forEach((m) => m && m.dispose && m.dispose());
    });
  }

  function syncHallucinations(sim, dt, t) {
    const D = sim.local.director;
    const seen = new Set();
    for (const h of D.active) {
      seen.add(h.uid);
      let o = halluObjs.get(h.uid);
      if (!o) {
        const o2 = {};
        if (h.ladder) o2.len = h.ladder.len + 0.6;
        if (h.rope) o2.points = h.rope.points.map((p) => [p[0] - h.x, p[1] - h.y, p[2] - h.z]);
        o2.scale = h.scale || 1;
        o = art.hallucinations.makeHallucination(h.id, o2);
        if (h.ladder) {
          const L = h.ladder;
          const wrap = new THREE.Group(); wrap.add(o);
          o.position.set(0, 0, 0);
          wrap.position.set((L.a[0] + L.b[0]) / 2, (L.a[1] + L.b[1]) / 2, (L.a[2] + L.b[2]) / 2);
          wrap.lookAt(L.b[0], L.b[1], L.b[2]);
          wrap.userData = o.userData; wrap.userData.fixed = true;
          o = wrap;
        }
        scene.add(o); halluObjs.set(h.uid, o);
      }
      if (!o.userData.fixed) { o.position.set(h.x, h.y, h.z); o.rotation.y = h.yaw || 0; }
      o.userData.alpha = h.alpha;
      o.visible = h.alpha > 0.01;
      if (o.userData.update) o.userData.update(dt, t, camera.position);
    }
    for (const [uid, o] of halluObjs) if (!seen.has(uid)) { disposeHallu(o); halluObjs.delete(uid); }
  }

  function syncPings(sim) {
    const live = new Set();
    for (const c of sim.climbers) {
      if (!c.ping) continue;
      const key = c.id + ":" + c.ping.t;
      live.add(key);
      if (!pingObjs.has(key)) {
        const g = new THREE.Group();
        const col = c.ping.kind === "nothing" ? 0xc878ff : 0xffd23a;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72, depthWrite: false }));
        beam.position.y = 3;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 24), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.1;
        g.add(beam, ring);
        g.position.set(c.ping.x, c.ping.y, c.ping.z);
        g.userData = { ring, t0: performance.now() };
        scene.add(g); pingObjs.set(key, g);
      }
    }
    for (const [k, g] of pingObjs) {
      if (!live.has(k)) { scene.remove(g); g.traverse((x) => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); pingObjs.delete(k); continue; }
      const a = ((performance.now() - g.userData.t0) / 1000) % 1;
      g.userData.ring.scale.setScalar(1 + a * 1.5);
      g.userData.ring.material.opacity = 0.9 * (1 - a);
    }
  }

  function syncIce(sim) {
    const live = new Set();
    for (const s of sim.hazards.ice) {
      live.add(s);
      let o = iceObjs.get(s);
      if (!o) {
        const sh = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ color: 0x051428, transparent: true, opacity: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
        const ring = new THREE.Mesh(warnRingGeo, new THREE.MeshBasicMaterial({ color: 0xff5a36, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
        const ch = new THREE.Mesh(chunkGeo, iceMat); ch.castShadow = true;
        o = { sh, ring, ch, puffed: false };
        scene.add(sh, ring, ch); iceObjs.set(s, o);
      }
      const k = s.done ? 1 : 1 - s.tLeft / s.tell;
      const hy = M.height(s.x, s.z);
      o.sh.position.set(s.x, hy + 0.06, s.z);
      o.sh.scale.setScalar(s.r * (0.45 + 0.55 * k));
      o.sh.material.opacity = s.done ? Math.max(0, 0.45 - (s.after || 0)) : 0.16 + 0.48 * k;
      o.ring.position.set(s.x, hy + 0.09, s.z);
      o.ring.scale.setScalar(s.r);
      o.ring.material.opacity = s.done ? 0 : 0.35 + 0.55 * k;
      // chunk falls during the last 0.9 s of the tell
      const fallT = s.done ? 0 : Math.min(0.9, s.tLeft);
      o.ch.visible = !s.done && s.tLeft < 0.9;
      o.ch.position.set(s.x, hy + 1 + fallT * fallT * 60, s.z);
      o.ch.rotation.set(fallT * 5, fallT * 3, 0);
      o.ch.scale.setScalar(s.r * 0.58);
      if (s.done && !o.puffed) { o.puffed = true; puff(s.x, hy, s.z, 90, 6); }
    }
    for (const [s, o] of iceObjs) if (!live.has(s)) { scene.remove(o.sh, o.ring, o.ch); o.sh.material.dispose(); o.ring.material.dispose(); iceObjs.delete(s); }
  }

  function syncCrevasses(sim) {
    for (const [id, H] of hiddenObjs) {
      const st = sim.crevState.get(id);
      if (!st) continue;
      const cv = M.crevasses.find((c) => c.id === id);
      if (st.revealed && !H.wands) H.wands = revealWands(cv);
      if (st.collapsed && !H.hole) { H.hole = crevMeshes(buildCrevasse(cv), id); H.sag.visible = false; }
    }
  }

  // ---------------------------------------------------------------- per-frame update
  let frameN = 0;
  const sunDir = new THREE.Vector3();
  function update(sim, dt, t, view) {
    frameN++;
    const PL = sim.player;
    const night = sim.night || 0;
    const storm = sim.weather.storm || 0;
    const wo = sim.weather.whiteout || 0;
    const alt = M.altOf(PL.y);

    if (art.look.setSparkleTime) art.look.setSparkleTime(t);
    if (art.props.setPropWindTime) art.props.setPropWindTime(t);

    // Ground the whole rope team even on phones with shadow maps disabled.
    for (let i = 0; i < contacts.length; i++) {
      const c = sim.climbers[i];
      if (c) contacts[i].set(c.x, c.y, c.z);
      else contacts[i].set(0, -2000, 0);
    }
    syncClimbers(sim);
    // climbers
    for (const c of sim.climbers) {
      const o = climberObjs.get(c.id);
      const d = Math.hypot(c.x - camera.position.x, c.y - camera.position.y, c.z - camera.position.z);
      o.visible = !(view.firstPerson && c.isLocal);
      c.lamp = night > 0.12;
      art.climbers.updateClimber(o, c, dt, d);
    }
    if (ropeObj) art.climbers.updateRope(ropeObj, sim.rope.points, sim.rope.count, sim.rope.tension, sim.rope.nodeTension);
    syncHallucinations(sim, dt, t);
    syncPings(sim);
    syncIce(sim);
    syncCrevasses(sim);
    for (const k of sim.caches) { const o = cacheObjs.get(k.id); if (o) o.visible = !k.taken; }
    // animated camp props (flickering lamps, simmering stoves, fluttering pennants/flags)
    for (const p of animatedProps) {
      const dx = p.position.x - camera.position.x, dz = p.position.z - camera.position.z;
      if (dx * dx + dz * dz < 260 * 260 && p.userData && p.userData.update) p.userData.update(dt, t);
    }
    stepPuffs(dt);

    // sun / alpine rim light / hemisphere / fog
    sunDir.set(sim.sun.dir[0], sim.sun.dir[1], sim.sun.dir[2]).normalize();
    const sunUp = clamp(sim.sun.elev / 12, 0, 1);
    sun.intensity = lerp(0.07, 1.26, sunUp) * (1 - storm * 0.5);
    sun.color.setRGB(1, lerp(0.49, 0.90, sunUp), lerp(0.28, 0.75, sunUp));
    sun.position.set(PL.x + sunDir.x * 160, PL.y + Math.max(0.18, sunDir.y) * 160, PL.z + sunDir.z * 160);
    sun.target.position.set(PL.x, PL.y, PL.z);
    // cool alpine rim light opposite sun for crisp faceted silhouettes
    rim.intensity = lerp(0.14, 0.36, sunUp) * (1 - storm * 0.4);
    rim.position.set(PL.x - sunDir.x * 120, PL.y + 70, PL.z - sunDir.z * 120);
    rim.target.position.set(PL.x, PL.y, PL.z);

    hemi.intensity = lerp(0.54, 0.26, night) + storm * 0.12;
    hemi.color.setRGB(lerp(0.52, 0.20, night), lerp(0.72, 0.34, night), lerp(1.0, 0.58, night));
    hemi.groundColor.setRGB(lerp(0.24, 0.06, night), lerp(0.31, 0.08, night), lerp(0.45, 0.16, night));

    // headlamp at night (player)
    headlamp.intensity = night > 0.12 ? 2.1 * clamp((night - 0.12) / 0.3) : 0;
    headlamp.visible = headlamp.intensity > 0;
    if (headlamp.visible) {
      headlamp.position.set(PL.x, PL.y + 1.75, PL.z);
      const dir = view.dir || [-Math.sin(PL.yaw), -0.2, -Math.cos(PL.yaw)];
      const hl = Math.hypot(dir[0], dir[2]) || 1;
      const tx = PL.x + (dir[0] / hl) * 16, tz = PL.z + (dir[2] / hl) * 16;
      headlamp.target.position.set(tx, M.height(tx, tz) + 0.5, tz);
    }
    for (const [i, l] of campLights.entries()) {
      const c = M.camps[i];
      const dd = Math.hypot(c.x - camera.position.x, c.z - camera.position.z);
      l.intensity = dd < 160 ? (0.45 + night * 2.2) : 0;
      l.visible = l.intensity > 0;
    }
    // sky (art) + fog colour from the sky horizon
    sky.update(dt, { alt, time: sim.clock, storm, wind: sim.weather.wind, camPos: camera.position, night, sunElev: sim.sun.elev, sunDir: [sunDir.x, sunDir.y, sunDir.z], whiteout: wo });
    const horizon = sky.horizon || new THREE.Color(0x9cc4ec);
    scene.fog.color.copy(horizon).lerp(new THREE.Color(0xdbe7f5), Math.max(storm * 0.28, wo * 0.65));
    const far = lerp(3200, 1150, storm) * lerp(1, 0.18, wo) * (qName === "low" ? 0.76 : 1);
    scene.fog.far = Math.max(125, far);
    scene.fog.near = Math.min(scene.fog.far * 0.35, lerp(340, 28, Math.max(storm * 0.5, wo * 0.85)));
    scene.background.copy(horizon);
    // snow (always a subtle ambient alpine spindrift)
    const gust = sim.hazards.gust && sim.hazards.gust.phase === "active" ? sim.hazards.gust.str : 0;
    const slough = sim.hazards.slough && sim.hazards.slough.phase === "active" && sim.inSloughZone(PL) ? 1 : 0;
    const windDir = sim.hazards.gust ? sim.hazards.gust.dir : [0.8, 0.3];
    snow.update(dt, windDir, camera.position, clamp(0.16 + storm * 0.8 + gust * 0.65 + slough + wo * 0.55));
    // terrain LOD + feature culling
    terrain.update(camera.position, 2);
    if (frameN % 15 === 1) {
      const R2 = Q.cull * Q.cull;
      for (const o of cullables) {
        const dx = o.position.x - camera.position.x, dz = o.position.z - camera.position.z;
        o.visible = dx * dx + dz * dz < R2;
      }
    }
  }

  function render(dt, hyp, pulse) {
    renderer.info.reset();
    fx.setHypoxia(hyp, pulse);
    fx.render(dt);
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    fx.resize && fx.resize(w, h);
  }

  function setQuality(name) {
    qName = name; Q = QUALITY[name];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pixelRatio));
    renderer.shadowMap.enabled = Q.shadow > 0;
    setShadow();
    terrain.setQuality(Q.lod);
    if (fx.setMobile) fx.setMobile(qName === "low");
    scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) m.needsUpdate = true; } });
    resize();
  }

  const proj = new THREE.Vector3();
  function project(x, y, z) {
    proj.set(x, y, z).project(camera);
    if (proj.z > 1) return null;
    return { sx: (proj.x * 0.5 + 0.5) * window.innerWidth, sy: (-proj.y * 0.5 + 0.5) * window.innerHeight, behind: proj.z > 1 };
  }

  return {
    renderer, scene, camera, terrain, sky, fx, snow, world, batchedMeshes,
    update, render, resize, setQuality, project, puff, tracks,
    get quality() { return qName; },
    warm(pos) { terrain.warm(pos); },
    info() { const i = renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, terrainTris: terrain.stats.tris }; },
    clearActors() {
      tracks.clear();
      // per-sim crevasse state (wands on revealed bridges, collapsed bridges)
      for (const H of hiddenObjs.values()) {
        if (H.wands) { world.remove(H.wands); H.wands = null; }
        if (H.hole) { world.remove(H.hole); H.hole = null; }
        H.sag.visible = true;
      }
      const disp = (o) => o.traverse((x) => {
        if (x.geometry && !(x.userData && x.userData.sharedGeo)) x.geometry.dispose();
        if (x.material && !(x.userData && x.userData.sharedMat)) (Array.isArray(x.material) ? x.material : [x.material]).forEach((m) => m && m.dispose && m.dispose());
      });
      for (const o of climberObjs.values()) { scene.remove(o); art.climbers.disposeClimber(o); }
      climberObjs.clear();
      for (const o of halluObjs.values()) disposeHallu(o);
      halluObjs.clear();
      for (const o of pingObjs.values()) { scene.remove(o); disp(o); }
      pingObjs.clear();
      for (const o of iceObjs.values()) { scene.remove(o.sh, o.ring, o.ch); o.sh.material.dispose(); o.ring.material.dispose(); }
      iceObjs.clear();
      if (ropeObj) { scene.remove(ropeObj); ropeObj.geometry && ropeObj.geometry.dispose(); ropeObj.material && ropeObj.material.dispose(); ropeObj = null; }
    },
    setFov(f) { camera.fov = f; camera.updateProjectionMatrix(); },
  };
}
