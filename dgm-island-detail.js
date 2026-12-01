// =====================================================================
// DILLY GONE MAD — ISLA TOMATOGRAD VISUAL DETAIL PASS
//  Realistic-but-silly dressing for the enemy island, driven by
//  dgm-tomato-island.js (which owns gameplay, heights & invasion logic):
//  - Splat-blended PBR terrain (grass / dirt / rock / sand / paving) with
//    wet-sand band, cliffs & underwater shelf; animated surf + shallows
//  - Panel-built apartment blocks (window grid atlas, lit windows at
//    night, balconies, roof clutter, weathering, abandoned quarter)
//  - Draped asphalt streets, kerbs, markings, lamps, parked cars, fences,
//    tomato-red murals with original slogans, waving tomato flags
//  - Red Vine Power Station extras (cooling towers + steam, transformer
//    yard, pipe racks, fences), naval base cranes / boats / containers,
//    coastal batteries, radar station, air base hangars / tower / lights
//  - Instanced trees, shrubs & rocks with wind sway, gulls, smoke plumes,
//    searchlights, blinking aircraft-warning lights, local colour grade
//  All names are fictional. Textures: CC0 Poly Haven sets (see
//  assets/CREDITS.md) + canvas-generated detail.
// =====================================================================

export function createIslandDetail(K) {
  const { C, group, H, CITY_Y, CENTER } = K;
  const { THREE, scene, camera, renderer, MX, G, merge, addOuterSolid } = C;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const R = mulberry(0x70a7);
  const rr = (a, b) => a + R() * (b - a);
  const pick = (arr) => arr[Math.floor(R() * arr.length) % arr.length];
  const Hs = (x, z) => { const h = H(x, z); return h == null ? -6 : h; };
  const safe = (name, fn) => { try { return fn(); } catch (e) { console.warn("[dgm-island-detail] " + name + " skipped:", e && e.message); return null; } };
  for (const k of ["redLights", "floods", "lamps", "flags", "bobbers", "rockSpots", "edgeLights", "endLights"]) K[k] = K[k] || [];
  const nearGroup = new THREE.Group(); nearGroup.name = "islandNear"; group.add(nearGroup);   // small props, LOD-culled
  const midGroup = new THREE.Group(); midGroup.name = "islandMid"; group.add(midGroup);      // vegetation / rocks
  const nightGroup = new THREE.Group(); nightGroup.name = "islandNight"; group.add(nightGroup); // searchlight beams
  const shaderTime = { value: 0 };
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);

  // -------------------------------------------------------------------
  // 0. OCCUPANCY GRID (so vegetation & props never spawn inside things)
  // -------------------------------------------------------------------
  const OX = 330, OZ = 1040, OC = 2, ONX = 430, ONZ = 380;
  const occ = new Uint8Array(ONX * ONZ);
  function occMark(x0, x1, z0, z1, m = 0) {
    const a0 = clamp(Math.floor((Math.min(x0, x1) - m - OX) / OC), 0, ONX - 1), a1 = clamp(Math.floor((Math.max(x0, x1) + m - OX) / OC), 0, ONX - 1);
    const b0 = clamp(Math.floor((Math.min(z0, z1) - m - OZ) / OC), 0, ONZ - 1), b1 = clamp(Math.floor((Math.max(z0, z1) + m - OZ) / OC), 0, ONZ - 1);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) occ[b * ONX + a] = 1;
  }
  const occAt = (x, z) => { const a = Math.floor((x - OX) / OC), b = Math.floor((z - OZ) / OC); return a < 0 || b < 0 || a >= ONX || b >= ONZ ? 1 : occ[b * ONX + a]; };
  const occCircle = (x, z, r) => occMark(x - r, x + r, z - r, z + r);
  // Existing landmark footprints from dgm-tomato-island.js / dgm-piss-nuke.js
  for (const f of K.footprints || []) occMark(f[0], f[1], f[2], f[3], f[4] || 0);

  // -------------------------------------------------------------------
  // 1. TEXTURES (CC0 photo sets reused from Dilly Strike + 2 island sets)
  // -------------------------------------------------------------------
  const loader = new THREE.TextureLoader();
  const texCache = {};
  function tex(path, srgb = true, cb) {
    if (texCache[path]) return texCache[path];
    const t = loader.load(path, (tt) => { if (cb) cb(tt); });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
    if (srgb) t.encoding = THREE.sRGBEncoding;
    return (texCache[path] = t);
  }
  const DS = "dilly-strike/assets/materials/", IS = "assets/materials/island/";
  const T = {
    grass: tex(IS + "rocky_terrain_02/color.jpg"),
    conc: tex(IS + "dirty_concrete/color.jpg"),
    rock: tex(DS + "rock_surface/color.jpg"),
    sand: tex(DS + "coast_sand/color.jpg"),
    gravel: tex(DS + "gravel_floor/color.jpg"),
    rust: tex(DS + "rusty_metal/color.jpg")
  };
  // Average linear luminance of a loaded texture -> gain so tinted vertex colours keep their brightness
  function autoGain(t, U, target = 0.62) {
    const run = () => {
      try {
        const img = t.image; const cv = document.createElement("canvas"); cv.width = cv.height = 16;
        const cx = cv.getContext("2d"); cx.drawImage(img, 0, 0, 16, 16); const d = cx.getImageData(0, 0, 16, 16).data;
        let s = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 765; s += Math.pow(v, 2.2); }
        U.value = clamp(Math.pow(target, 2.2) / Math.max(0.02, s / 256), 0.6, 6);
      } catch (_) {}
    };
    if (t.image && t.image.width) run(); else { const prev = t.onUpdate; t.onUpdate = () => { if (prev) prev(); run(); t.onUpdate = prev; }; }
  }

  // -------------------------------------------------------------------
  // 2. MATERIALS
  // -------------------------------------------------------------------
  const TRI_VS = `
    { vec4 tw = vec4(transformed, 1.0); vec3 tn = objectNormal;
    #ifdef USE_INSTANCING
      tw = instanceMatrix * tw; tn = mat3(instanceMatrix) * tn;
    #endif
      tw = modelMatrix * tw; vTriP = tw.xyz; vTriN = normalize(mat3(modelMatrix) * tn); }`;
  // Tri-planar photo material (no UVs needed: perfect for merged boxes & instanced rocks)
  function triMat(t, o = {}) {
    const m = new THREE.MeshStandardMaterial({ color: o.color != null ? o.color : 0xffffff, roughness: o.rough != null ? o.rough : 0.9, metalness: o.metal || 0, vertexColors: !!o.vc, side: o.side || THREE.FrontSide });
    const U = { tTri: { value: t }, uTriS: { value: o.scale || 0.3 }, uTriGain: { value: 1.6 }, uGrime: { value: o.grime || 0 }, uGrimeY: { value: CITY_Y } };
    autoGain(t, U.uTriGain, o.target || 0.62);
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = "varying vec3 vTriP; varying vec3 vTriN;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n" + TRI_VS);
      sh.fragmentShader = "uniform sampler2D tTri; uniform float uTriS; uniform float uTriGain; uniform float uGrime; uniform float uGrimeY; varying vec3 vTriP; varying vec3 vTriN;\n" +
        sh.fragmentShader.replace("#include <map_fragment>", `
          vec3 tbw = pow(abs(normalize(vTriN)), vec3(4.0)); tbw /= (tbw.x + tbw.y + tbw.z);
          vec3 ttx = texture2D(tTri, vTriP.zy * uTriS).rgb * tbw.x + texture2D(tTri, vTriP.xz * uTriS).rgb * tbw.y + texture2D(tTri, vTriP.xy * uTriS).rgb * tbw.z;
          diffuseColor.rgb *= ttx * uTriGain;
          float triLum = clamp(dot(ttx, vec3(0.3333)) * uTriGain, 0.0, 2.0);
          if (uGrime > 0.0) {
            float gy = vTriP.y - uGrimeY;
            float streak = 0.5 + 0.5 * sin(vTriP.x * 2.3 + sin(vTriP.z * 1.7) * 3.0) * sin(vTriP.z * 2.9 + vTriP.x * 0.4);
            diffuseColor.rgb *= mix(1.0, mix(0.62, 1.0, smoothstep(0.0, 2.6, gy)) * mix(0.86, 1.0, streak), uGrime);
          }`)
          .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(roughness * (1.22 - triLum * 0.38), 0.04, 1.0);");
    };
    m.customProgramCacheKey = () => "dgmTri" + (o.vc ? "v" : "") + (o.side === THREE.DoubleSide ? "d" : "");
    return m;
  }
  const M = {};
  M.conc = triMat(T.conc, { vc: true, scale: 1 / 3.2, rough: 0.93, grime: 1, target: 0.66 });
  M.concD = triMat(T.conc, { vc: true, scale: 1 / 3.2, rough: 0.93, side: THREE.DoubleSide, target: 0.62 });
  M.metal = triMat(T.rust, { vc: true, scale: 1 / 2.2, rough: 0.62, metal: 0.45, target: 0.6 });
  M.rock = triMat(T.rock, { color: 0xa39b90, scale: 1 / 7.5, rough: 0.92, target: 0.55 });
  M.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x1c2a36, roughness: 0.08, metalness: 0.85, envMapIntensity: 1.4, emissive: 0xffc98a, emissiveIntensity: 0 });
  const asph = C.MAT && C.MAT.asphalt;
  M.asphalt = new THREE.MeshStandardMaterial({ map: asph ? asph.map : T.gravel, normalMap: asph ? asph.normalMap : null, roughnessMap: asph ? asph.roughnessMap : null, roughness: 1, color: 0xd2d0cc });
  if (asph && asph.normalMap) M.asphalt.normalScale = new THREE.Vector2(0.9, 0.9);
  K.mats = M;

  // -------------------------------------------------------------------
  // 3. GEOMETRY ACCUMULATOR
  // -------------------------------------------------------------------
  class Acc {
    constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.v = 0; }
    vert(x, y, z, nx, ny, nz, u, v, col) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(col.r, col.g, col.b); return this.v++; }
    quad(a, b, c, d, n, uv, col) { // a,b,c,d CCW seen from the front (normal n)
      const i0 = this.vert(a[0], a[1], a[2], n[0], n[1], n[2], uv[0], uv[1], col);
      this.vert(b[0], b[1], b[2], n[0], n[1], n[2], uv[2], uv[1], col);
      this.vert(c[0], c[1], c[2], n[0], n[1], n[2], uv[2], uv[3], col);
      this.vert(d[0], d[1], d[2], n[0], n[1], n[2], uv[0], uv[3], col);
      this.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
    geo(normals = false) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
      g.setIndex(this.i); if (normals) g.computeVertexNormals(); g.computeBoundingSphere();
      return g;
    }
  }
  const WHITE = new THREE.Color(1, 1, 1);
  const addStatic = (geo, mat, parent = group, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix(); parent.add(m); return m;
  };
  // part lists merged per material at the end
  const P = { conc: [], concD: [], metal: [], paint: [], concNear: [], metalNear: [], glass: [] };
  const box = (L, x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) => L.push([G.box, MX(x, y, z, rx, ry, rz, w, h, d), col]);
  const cyl = (L, x, y, z, r, h, col, rx = 0, ry = 0, rz = 0, r2) => L.push([G.cyl, MX(x, y, z, rx, ry, rz, r, h, r2 == null ? r : r2), col]);
  // bar between two 3D points (for lattices, pipes, struts)
  const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
  function bar(L, a, b, t, col, round = false) {
    _va.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const len = _va.length(); _va.normalize();
    _q.setFromUnitVectors(_up, _va);
    const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, new THREE.Vector3(t, len, t));
    L.push([round ? G.cyl : G.box, m, col]);
  }

  // -------------------------------------------------------------------
  // 4. TERRAIN — splat-blended PBR mesh (replaces the old flat-colour mesh)
  // -------------------------------------------------------------------
  const TER = { x0: 330, x1: 1190, z0: 1050, z1: 1790 };
  safe("terrain", () => {
    const step = 3.2, nx = Math.round((TER.x1 - TER.x0) / step), nz = Math.round((TER.z1 - TER.z0) / step);
    const geo = new THREE.PlaneGeometry(TER.x1 - TER.x0, TER.z1 - TER.z0, nx, nz); geo.rotateX(-Math.PI / 2);
    geo.translate((TER.x0 + TER.x1) / 2, 0, (TER.z0 + TER.z1) / 2);
    const pos = geo.attributes.position, N = pos.count;
    for (let i = 0; i < N; i++) { const h = H(pos.getX(i), pos.getZ(i)); pos.setY(i, h == null ? -9 : h); }
    geo.computeVertexNormals();
    const nor = geo.attributes.normal, w4 = new Float32Array(N * 4), w2 = new Float32Array(N * 2);
    const city = K.cityFlat || (() => 0);
    for (let i = 0; i < N; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i), slope = 1 - nor.getY(i);
      const n1 = Math.sin(x * 0.043 + Math.cos(z * 0.031) * 2.0) * Math.cos(z * 0.037 - x * 0.012);
      const n2 = Math.sin(x * 0.11 + z * 0.07) * Math.cos(z * 0.13 - x * 0.05);
      let rock = sstep(0.2, 0.42, slope + n2 * 0.05) + sstep(32, 44, y) * 0.6;
      let sand = (1 - sstep(1.2, 3.0 + n1 * 0.8, y)) * (1 - sstep(0.25, 0.4, slope));
      if (y < -0.6) sand = Math.max(sand, 0.8);
      const pave = city(x, z) * (0.62 + 0.38 * sstep(-0.3, 0.4, n1));
      let dirt = clamp(n1 * 0.5 + n2 * 0.25, 0, 1) * 0.6 + sstep(0.12, 0.22, slope) * 0.35;
      let grass = 1;
      // normalise: rock > sand > pave > dirt > grass
      rock = clamp(rock, 0, 1); sand = clamp(sand, 0, 1) * (1 - rock);
      const pv = pave * (1 - rock) * (1 - sand);
      dirt = dirt * (1 - rock) * (1 - sand) * (1 - pv);
      grass = (1 - rock) * (1 - sand) * (1 - pv) - dirt;
      w4.set([Math.max(0, grass), dirt, rock, sand], i * 4);
      w2.set([pv, 0.5 + 0.5 * n1], i * 2);
    }
    // drop deep-water triangles (the ocean covers them; keeps the shelf only)
    { const src = geo.index.array, keep = [];
      for (let i = 0; i < src.length; i += 3) { const a = src[i], b = src[i + 1], c = src[i + 2]; if (Math.max(pos.getY(a), pos.getY(b), pos.getY(c)) > -6.5) keep.push(a, b, c); }
      geo.setIndex(keep); }
    geo.setAttribute("aW", new THREE.BufferAttribute(w4, 4));
    geo.setAttribute("aW2", new THREE.BufferAttribute(w2, 2));
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    const U = { tG: { value: T.grass }, tD: { value: T.gravel }, tR: { value: T.rock }, tS: { value: T.sand }, tP: { value: T.conc } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = "attribute vec4 aW; attribute vec2 aW2; varying vec4 vW; varying vec2 vW2; varying vec3 vTP; varying vec3 vTN;\n" +
        sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vW = aW; vW2 = aW2; vTP = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normalize(mat3(modelMatrix) * objectNormal);");
      sh.fragmentShader = "uniform sampler2D tG; uniform sampler2D tD; uniform sampler2D tR; uniform sampler2D tS; uniform sampler2D tP; varying vec4 vW; varying vec2 vW2; varying vec3 vTP; varying vec3 vTN;\n" +
        sh.fragmentShader.replace("#include <map_fragment>", `
          vec2 wuv = vTP.xz;
          vec3 cg = texture2D(tG, wuv / 26.0).rgb;
          cg = mix(cg, texture2D(tG, wuv / 7.3 + 0.37).rgb, 0.35) * mix(0.8, 1.1, vW2.y) * vec3(0.78, 1.0, 0.62);
          vec3 cd = texture2D(tD, wuv / 4.5).rgb * vec3(1.02, 0.95, 0.86);
          vec3 tbw = pow(abs(normalize(vTN)), vec3(3.0)); tbw /= (tbw.x + tbw.y + tbw.z);
          vec3 cr = texture2D(tR, vTP.zy / 9.0).rgb * tbw.x + texture2D(tR, vTP.xz / 9.0).rgb * tbw.y + texture2D(tR, vTP.xy / 9.0).rgb * tbw.z;
          cr *= vec3(0.86, 0.8, 0.76) * 1.25;
          vec3 cs = texture2D(tS, wuv / 13.0).rgb * vec3(1.08, 1.02, 0.92);
          vec3 cp = mix(texture2D(tP, wuv / 5.0).rgb, texture2D(tP, wuv / 17.0 + 0.5).rgb, 0.5) * vec3(0.72, 0.72, 0.74) * mix(0.85, 1.1, vW2.y);
          vec4 w = max(vW, vec4(0.0)); float wp = max(vW2.x, 0.0);
          float ws = w.x + w.y + w.z + w.w + wp + 1e-4;
          vec3 terr = (cg * w.x + cd * w.y + cr * w.z + cs * w.w + cp * wp) / ws;
          // wet sand band + underwater darkening
          float wet = (1.0 - smoothstep(-0.7, 0.8, vTP.y)) * (w.w + w.y * 0.5) / ws;
          terr *= mix(1.0, 0.58, wet);
          float under = 1.0 - smoothstep(-2.6, -0.9, vTP.y);
          terr = mix(terr, terr * vec3(0.42, 0.62, 0.66), under);
          terr = mix(terr, vec3(0.012, 0.06, 0.09), smoothstep(-2.0, -7.5, vTP.y)); // blend into deep water
          diffuseColor.rgb *= terr;
          float terRough = (0.97 * w.x + 0.95 * w.y + 0.86 * w.z + 0.9 * w.w + 0.88 * wp) / ws;
          terRough = mix(terRough, 0.32, wet);`)
          .replace("#include <roughnessmap_fragment>", "float roughnessFactor = terRough;");
    };
    mat.customProgramCacheKey = () => "dgmIslandTerrain";
    const m = addStatic(geo, mat, group, false);
    m.name = "islandTerrain";
  });

  // -------------------------------------------------------------------
  // 5. SURF FOAM + TURQUOISE SHALLOWS RING (rides the same waves as the ocean)
  // -------------------------------------------------------------------
  let shore = [];
  safe("surf", () => {
    const NA = 540;
    for (let i = 0; i < NA; i++) {
      const a = (i / NA) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      // march outward and keep the outermost point above sea level (handles headlands)
      let last = 120;
      for (let r = 120; r < 470; r += 2) { const h = H(CENTER.x + ca * r, CENTER.z + sa * r); if (h != null && h > -0.95) last = r; }
      let lo = last, hi = last + 2;
      for (let k = 0; k < 6; k++) { const mid = (lo + hi) / 2, h = H(CENTER.x + ca * mid, CENTER.z + sa * mid); if (h != null && h > -0.95) lo = mid; else hi = mid; }
      const x = CENTER.x + ca * lo, z = CENTER.z + sa * lo;
      // local slope just inland -> cliffs get more foam
      const hIn = Hs(x - ca * 6, z - sa * 6), cliff = sstep(2.5, 7, hIn + 0.95);
      shore.push({ x, z, ca, sa, cliff, r: lo });
    }
    const RW = [-3, -0.5, 1.5, 5, 10, 18, 30, 46];
    const pos = [], att = [], idx = [];
    for (let i = 0; i < NA; i++) {
      const s = shore[i];
      for (let j = 0; j < RW.length; j++) {
        pos.push(s.x + s.ca * RW[j], -0.95, s.z + s.sa * RW[j]);
        att.push((RW[j] + 3) / 49, s.cliff, i / NA);
      }
    }
    const NR = RW.length;
    for (let i = 0; i < NA; i++) {
      const n = (i + 1) % NA;
      for (let j = 0; j < NR - 1; j++) {
        const a = i * NR + j, b = i * NR + j + 1, c = n * NR + j, d = n * NR + j + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aS", new THREE.Float32BufferAttribute(att, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    g.computeBoundingSphere();
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.oT = shaderTime;
      sh.vertexShader = "uniform float oT; attribute vec3 aS; varying vec3 vS; varying vec3 vSW;\n" + sh.vertexShader.replace("#include <begin_vertex>", `
        vec3 transformed = vec3(position);
        vec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz;
        float k1 = wp0.z * 0.048 + oT * 1.35; float k2 = wp0.x * 0.032 + wp0.z * 0.024 + oT * 0.95; float k3 = -wp0.x * 0.055 + wp0.z * 0.042 + oT * 1.65;
        transformed.y += (sin(k1) * 0.42 + sin(k2) * 0.26 + sin(k3) * 0.12) + 0.045;
        vS = aS; vSW = wp0;`);
      sh.fragmentShader = "uniform float oT; varying vec3 vS; varying vec3 vSW;\n" + sh.fragmentShader.replace("#include <map_fragment>", `
        float t = vS.x;                       // 0 at inland edge -> 1 far out
        float n = sin(vSW.x * 0.23 + vSW.z * 0.19) * 0.5 + sin(vSW.x * 0.071 - vSW.z * 0.093 + oT * 0.3) * 0.5;
        float bands = sin(t * 46.0 - oT * 2.4 + n * 3.0);
        float rush = smoothstep(0.55, 0.95, bands) * (1.0 - smoothstep(0.08, 0.34 + vS.y * 0.12, t));
        float edge = (1.0 - smoothstep(0.02, 0.085 + vS.y * 0.05, t)) * (0.75 + 0.25 * sin(oT * 1.7 + vS.z * 140.0));
        float foam = clamp(max(edge, rush * (0.7 + vS.y * 0.6)) * (0.85 + 0.15 * n), 0.0, 1.0);
        float shallow = (1.0 - smoothstep(0.0, 1.0, t)) * (1.0 - vS.y * 0.55);
        vec3 shallowCol = vec3(0.10, 0.42, 0.44);
        diffuseColor = vec4(mix(shallowCol, vec3(0.95, 0.97, 0.98), foam), clamp(shallow * 0.42 + foam * 0.85, 0.0, 0.92) * smoothstep(0.0, 0.03, t + 0.01));`);
    };
    mat.customProgramCacheKey = () => "dgmIslandSurf";
    const m = new THREE.Mesh(g, mat); m.renderOrder = 2; m.matrixAutoUpdate = false; m.updateMatrix();
    group.add(m);
  });
  // point on the shoreline closest to an angle (radians, atan2 in world x/z around CENTER)
  function shoreAt(ang) {
    if (!shore.length) return null;
    let a = ang % (Math.PI * 2); if (a < 0) a += Math.PI * 2;
    return shore[Math.round(a / (Math.PI * 2) * shore.length) % shore.length];
  }

  // -------------------------------------------------------------------
  // 6. FACADE ATLAS (8x8 cells; window variants, lit variants, abandoned row,
  //    ground-floor row) + emissive night-window atlas
  // -------------------------------------------------------------------
  const FA = { S: 1024, cs: 128 };
  const facCv = document.createElement("canvas"); facCv.width = facCv.height = FA.S;
  const emiCv = document.createElement("canvas"); emiCv.width = emiCv.height = FA.S;
  function drawFacades(photo) {
    const S = FA.S, cs = FA.cs, x = facCv.getContext("2d"), e = emiCv.getContext("2d"), r = mulberry(4242);
    const rb = (a, b) => a + r() * (b - a);
    x.globalCompositeOperation = "source-over"; x.globalAlpha = 1;
    x.fillStyle = "#ddd9d1"; x.fillRect(0, 0, S, S);
    if (photo) { x.globalCompositeOperation = "multiply"; x.globalAlpha = 0.32; for (let i = 0; i < S; i += 512) for (let j = 0; j < S; j += 512) x.drawImage(photo, i, j, 512, 512); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; }
    else for (let i = 0; i < 9000; i++) { const v = rb(150, 205) | 0; x.fillStyle = `rgba(${v},${v - 3},${v - 8},0.35)`; x.fillRect(rb(0, S), rb(0, S), 2, 2); }
    e.fillStyle = "#000"; e.fillRect(0, 0, S, S);
    const glassGrad = (gx, gy, w, h, lit) => { const g = x.createLinearGradient(gx, gy, gx, gy + h); g.addColorStop(0, lit ? "#8a7a5e" : "#7e95a8"); g.addColorStop(0.45, lit ? "#5b4a36" : "#2c3a48"); g.addColorStop(1, lit ? "#3a2c20" : "#18212b"); return g; };
    const windowAt = (gx, gy, w, h, lit, kind) => {
      x.fillStyle = "#6f6a62"; x.fillRect(gx - 4, gy + h, w + 8, 5);            // concrete sill
      x.fillStyle = kind === 2 ? "#e8e2d4" : "#d9d4c8"; x.fillRect(gx - 2, gy - 2, w + 4, h + 4); // frame
      x.fillStyle = glassGrad(gx, gy, w, h, lit); x.fillRect(gx, gy, w, h);
      if (kind === 1 || (lit && r() < 0.6)) { x.fillStyle = pickR(["rgba(214,186,140,0.75)", "rgba(190,120,110,0.7)", "rgba(220,214,200,0.8)", "rgba(160,170,120,0.7)"]); x.fillRect(gx + 2, gy + 2, w * rb(0.18, 0.34), h - 4); x.fillRect(gx + w - w * rb(0.18, 0.34) - 2, gy + 2, w * 0.3, h - 4); }
      x.fillStyle = "#d9d4c8"; x.fillRect(gx + w / 2 - 1.5, gy, 3, h); x.fillRect(gx, gy + h * 0.32, w, 3); // mullions
      // rust/dirt streak under the sill
      const sg = x.createLinearGradient(0, gy + h + 5, 0, gy + h + 5 + rb(25, 70));
      sg.addColorStop(0, "rgba(60,50,40,0.32)"); sg.addColorStop(1, "rgba(60,50,40,0)"); x.fillStyle = sg;
      x.fillRect(gx + rb(0, w * 0.2), gy + h + 5, rb(4, 10), 70); x.fillRect(gx + w - rb(4, 14), gy + h + 5, rb(3, 8), 60);
      if (lit) {
        const warm = r() < 0.78; const g = e.createLinearGradient(gx, gy, gx, gy + h);
        g.addColorStop(0, warm ? "#ffd28a" : "#9ec4ff"); g.addColorStop(1, warm ? "#ff9f4a" : "#5c86d6");
        e.fillStyle = g; e.fillRect(gx, gy, w, h);
        e.fillStyle = "rgba(0,0,0,0.55)"; e.fillRect(gx + 2, gy + 2, w * 0.22, h - 4); e.fillRect(gx + w * 0.78, gy + 2, w * 0.2, h - 4);
        e.fillStyle = "#000"; e.fillRect(gx + w / 2 - 1.5, gy, 3, h); e.fillRect(gx, gy + h * 0.32, w, 3);
      }
    };
    const pickR = (a) => a[Math.floor(r() * a.length) % a.length];
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const X = col * cs, Y = row * cs;
      // per-cell tone variation + panel joints
      x.fillStyle = `rgba(${r() < 0.5 ? "255,250,240" : "40,36,30"},${rb(0.02, 0.08)})`; x.fillRect(X, Y, cs, cs);
      x.fillStyle = "rgba(30,28,26,0.55)"; x.fillRect(X, Y, cs, 2); x.fillRect(X, Y, 2, cs);
      x.fillStyle = "rgba(255,255,255,0.12)"; x.fillRect(X, Y + 2, cs, 1); x.fillRect(X + 2, Y, 1, cs);
      if (row <= 5) {
        if (col === 7) { /* blank end-wall panel */ }
        else if (col === 6) { // loggia: french door + window
          windowAt(X + 18, Y + 26, 34, 92, false, 0); windowAt(X + 66, Y + 34, 44, 46, r() < 0.3, 0);
        } else windowAt(X + 28, Y + 30, 72, 58, col >= 3, col % 3 === 1 ? 1 : col % 3 === 2 ? 2 : 0);
      } else if (row === 6) { // abandoned / derelict variants
        const gx = X + 28, gy = Y + 30, w = 72, h = 58;
        x.fillStyle = "#6a655c"; x.fillRect(gx - 4, gy + h, w + 8, 5);
        if (col % 3 === 0) { x.fillStyle = "#6b5236"; for (let k = 0; k < 4; k++) { x.fillRect(gx - 3, gy + k * 15, w + 6, 12); } x.fillStyle = "rgba(0,0,0,0.3)"; x.fillRect(gx, gy + 12, w, 3); }
        else { x.fillStyle = "#0c0f12"; x.fillRect(gx, gy, w, h); x.fillStyle = "rgba(170,190,200,0.55)"; x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx + rb(10, 30), gy); x.lineTo(gx, gy + rb(14, 34)); x.fill(); x.beginPath(); x.moveTo(gx + w, gy + h); x.lineTo(gx + w - rb(14, 34), gy + h); x.lineTo(gx + w, gy + h - rb(10, 26)); x.fill(); }
        // soot & ivy
        const sg = x.createLinearGradient(0, gy - 30, 0, gy + 10); sg.addColorStop(0, "rgba(20,18,16,0)"); sg.addColorStop(1, "rgba(20,18,16,0.4)"); x.fillStyle = sg; x.fillRect(gx - 6, gy - 30, w + 12, 40);
        if (col >= 4) for (let k = 0; k < 140; k++) { x.fillStyle = `rgba(${rb(40, 70) | 0},${rb(80, 120) | 0},${rb(30, 50) | 0},0.85)`; const py = Y + cs - Math.pow(r(), 0.6) * cs * rb(0.5, 1); x.beginPath(); x.arc(X + rb(0, cs), py, rb(2, 5), 0, 7); x.fill(); }
      } else { // row 7: ground floor
        if (col === 0 || col === 4) { // entrance
          x.fillStyle = "#5d574e"; x.fillRect(X + 30, Y + 8, 68, 10);
          x.fillStyle = "#3b4048"; x.fillRect(X + 40, Y + 22, 48, 104); x.fillStyle = "#7f97ac"; x.fillRect(X + 46, Y + 28, 16, 50); x.fillRect(X + 66, Y + 28, 16, 50);
          e.fillStyle = "#ffcf8a"; e.fillRect(X + 46, Y + 28, 16, 50); e.fillRect(X + 66, Y + 28, 16, 50); e.fillStyle = "#fff1c8"; e.fillRect(X + 58, Y + 12, 12, 5);
        } else if (col === 1 || col === 5) { // little shop
          x.fillStyle = "#8f1d1d"; x.fillRect(X + 8, Y + 14, cs - 16, 16);
          x.fillStyle = "#f3e7c9"; x.font = "900 13px 'Barlow Condensed', Impact, sans-serif"; x.textAlign = "center"; x.fillText(pickR(["SAUCE", "BREAD", "PASTE", "SEEDS", "KIOSK"]), X + cs / 2, Y + 27);
          windowAt(X + 12, Y + 40, 104, 70, true, 0);
        } else if (col === 2 || col === 6) { windowAt(X + 34, Y + 46, 60, 36, false, 0); }
        else { x.fillStyle = "#4a4640"; for (let k = 0; k < 3; k++) x.fillRect(X + 22 + k * 32, Y + 96, 20, 12); }
        const gg = x.createLinearGradient(0, Y + cs - 40, 0, Y + cs); gg.addColorStop(0, "rgba(30,26,22,0)"); gg.addColorStop(1, "rgba(30,26,22,0.45)"); x.fillStyle = gg; x.fillRect(X, Y + cs - 40, cs, 40);
      }
      // random water stains & spalling
      if (r() < 0.6) { const sx = X + rb(0, cs), g = x.createLinearGradient(0, Y, 0, Y + cs); g.addColorStop(0, "rgba(50,44,36,0.22)"); g.addColorStop(1, "rgba(50,44,36,0)"); x.fillStyle = g; x.fillRect(sx, Y, rb(3, 9), cs); }
      if (r() < 0.25) { x.fillStyle = "rgba(120,112,100,0.5)"; x.beginPath(); x.arc(X + rb(10, cs - 10), Y + rb(10, cs - 10), rb(3, 8), 0, 7); x.fill(); }
    }
  }
  drawFacades(null);
  const facTex = new THREE.CanvasTexture(facCv); facTex.encoding = THREE.sRGBEncoding; facTex.anisotropy = maxAniso;
  const emiTex = new THREE.CanvasTexture(emiCv); emiTex.encoding = THREE.sRGBEncoding;
  { const img = new Image(); img.onload = () => { drawFacades(img); facTex.needsUpdate = true; emiTex.needsUpdate = true; }; img.src = IS + "dirty_concrete/color.jpg"; }
  M.facade = new THREE.MeshStandardMaterial({ map: facTex, emissiveMap: emiTex, emissive: 0xffe2b8, emissiveIntensity: 0, vertexColors: true, roughness: 0.9 });
  M.facade.onBeforeCompile = (sh) => {
    sh.uniforms.uGY = { value: CITY_Y };
    sh.vertexShader = "varying float vFY;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vFY = (modelMatrix * vec4(transformed, 1.0)).y;");
    sh.fragmentShader = "uniform float uGY; varying float vFY;\n" + sh.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb *= mix(0.66, 1.0, smoothstep(0.0, 3.2, vFY - uGY));");
  };
  M.facade.customProgramCacheKey = () => "dgmFacade";

  // cell uv rect: [u0, v0, u1, v1] with a half-texel inset
  const cellUV = (row, col) => { const s = 1 / 8, i = 0.75 / FA.S; return [col * s + i, 1 - (row + 1) * s + i, (col + 1) * s - i, 1 - row * s - i]; };

  // -------------------------------------------------------------------
  // 7. PANEL APARTMENT BLOCKS
  // -------------------------------------------------------------------
  const facAcc = new Acc();
  const TINTS = ["#f1ece2", "#e6e1d8", "#d9dde2", "#ecd9cc", "#e9ddc2", "#dfe3da", "#f0d7cf"];
  const blocks = [];
  const murals = [];
  // shell(): build per-cell facade quads for an axis-aligned box
  function shell(o) {
    const { x, z, w, d, y0 = CITY_Y } = o;
    const h = o.h, floors = Math.max(1, Math.round(h / 2.9)), fh = h / floors;
    const tint = new THREE.Color(o.tint || pick(TINTS)).multiplyScalar(1.3);
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const longX = w >= d;
    // sides: [start, end, normal]
    const sides = [
      [[x1, z0], [x0, z0], [0, 0, -1], w, longX],
      [[x0, z1], [x1, z1], [0, 0, 1], w, longX],
      [[x0, z0], [x0, z1], [-1, 0, 0], d, !longX],
      [[x1, z1], [x1, z0], [1, 0, 0], d, !longX]
    ];
    sides.forEach(([a, b, n, L, isLong], si) => {
      const bays = Math.max(1, Math.round(L / (o.bay || 3.2)));
      const blank = !isLong && o.blankEnds;
      const balCols = isLong && !o.noBalcony ? (si % 2 === 0 ? 3 : 2) : 0;
      for (let f = 0; f < floors; f++) for (let bI = 0; bI < bays; bI++) {
        let row, col;
        if (f === 0 && !o.noGround) { row = 7; col = isLong && bI === Math.floor(bays / 2) ? (R() < 0.5 ? 0 : 4) : pick([1, 2, 3, 5, 6, 7, 2, 6]); if (o.abandoned && (col === 1 || col === 5)) col = 3; }
        else if (o.abandoned && R() < 0.8) { row = 6; col = Math.floor(R() * 8); if (blank && R() < 0.8) col = 4; }
        else if (blank) { row = Math.floor(R() * 6); col = 7; }
        else if (balCols && bI % balCols === 1) { row = Math.floor(R() * 6); col = 6; }
        else { row = Math.floor(R() * 6); const lit = !o.abandoned && R() < (o.lit || 0.36); col = (lit ? 3 : 0) + Math.floor(R() * 3); }
        const u0 = bI / bays, u1 = (bI + 1) / bays, yA = y0 + f * fh, yB = yA + fh;
        const pa = [lerp(a[0], b[0], u0), yA, lerp(a[1], b[1], u0)], pb = [lerp(a[0], b[0], u1), yA, lerp(a[1], b[1], u1)];
        facAcc.quad(pa, pb, [pb[0], yB, pb[2]], [pa[0], yB, pa[2]], n, cellUV(row, col), tint);
        // balconies / loggias on the long faces
        if (col === 6 && row < 6 && f > 0) {
          const cx = (pa[0] + pb[0]) / 2, cz = (pa[2] + pb[2]) / 2, bw2 = L / bays * 0.92, along = Math.abs(n[0]) > 0.5 ? 0 : 1;
          const ox = n[0] * 0.65, oz = n[2] * 0.65, glazed = R() < 0.35;
          const sx = along ? bw2 : 1.3, sz = along ? 1.3 : bw2;
          box(P.conc, cx + ox, yA + 0.08, cz + oz, sx, 0.16, sz, 0xb8b2a8);
          const fx = cx + n[0] * 1.25, fz = cz + n[2] * 1.25;
          box(glazed ? P.glass : P.conc, fx, yA + (glazed ? 1.2 : 0.6), fz, along ? bw2 : 0.08, glazed ? 2.2 : 1.05, along ? 0.08 : bw2, glazed ? 0x9fb4c4 : tint.getHex());
          if (!glazed && R() < 0.3) box(P.metal, fx + n[0] * 0.05, yA + 1.12, fz + n[2] * 0.05, along ? bw2 * 0.8 : 0.04, 0.06, along ? 0.04 : bw2 * 0.8, pick([0xd9d2c0, 0x8aa0b8, 0xc05050])); // laundry line
        }
        if (f === 0 && row === 7 && (col === 0 || col === 4)) { // entrance canopy
          const cx = (pa[0] + pb[0]) / 2 + n[0] * 0.9, cz = (pa[2] + pb[2]) / 2 + n[2] * 0.9;
          box(P.conc, cx, yA + fh - 0.25, cz, Math.abs(n[0]) > 0.5 ? 1.8 : L / bays * 0.9, 0.18, Math.abs(n[0]) > 0.5 ? L / bays * 0.9 : 1.8, 0x9c968c);
        }
      }
    });
    // roof slab + parapet + plinth
    const top = y0 + h;
    box(P.conc, x, top + 0.12, z, w - 0.2, 0.24, d - 0.2, 0x6d6862);
    for (const [px, pz, pw, pd] of [[x, z0, w + 0.3, 0.3], [x, z1, w + 0.3, 0.3], [x0, z, 0.3, d], [x1, z, 0.3, d]]) box(P.conc, px, top + 0.55, pz, pw, 1.1, pd, 0x8b867e);
    box(P.conc, x, y0 + 0.35, z, w + 0.3, 0.7, d + 0.3, 0x76716a);
    if (o.roof !== false) roofClutter(x, z, w, d, top, o);
    if (o.solid !== false) addOuterSolid(x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3, null, y0, top + 1);
    occMark(x0, x1, z0, z1, 2.5);
    const b = { x, z, w, d, h, top, x0, x1, z0, z1, longX, abandoned: !!o.abandoned };
    blocks.push(b);
    return b;
  }
  function roofClutter(x, z, w, d, top, o) {
    const longX = w >= d, L = longX ? w : d;
    const along = (t, off = 0) => longX ? [x + t, z + off] : [x + off, z + t];
    // lift machine rooms
    const nLift = Math.max(1, Math.round(L / 22));
    for (let i = 0; i < nLift; i++) { const [mx, mz] = along((i + 0.5) / nLift * L - L / 2, 0); box(P.conc, mx, top + 1.5, mz, 3.6, 3, 3.6, 0x8a847b); box(P.conc, mx, top + 3.1, mz, 4, 0.25, 4, 0x5f5a54); }
    // water tank on legs
    if (R() < 0.6 || o.tank) {
      const [tx, tz] = along(rr(-L / 3, L / 3), rr(-1.5, 1.5));
      for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(P.metal, tx + lx * 1.2, top + 1.4, tz + lz * 1.2, 0.18, 2.8, 0.18, 0x5a5550);
      cyl(P.metal, tx, top + 4, tz, 1.7, 2.6, pick([0x8c8478, 0x7a8590, 0x9a6a50]));
      cyl(P.metal, tx, top + 5.4, tz, 1.75, 0.2, 0x55504a);
    }
    // TV aerials & a tall mast
    const nA = 2 + Math.floor(R() * 4);
    for (let i = 0; i < nA; i++) {
      const [ax, az] = along(rr(-L / 2.3, L / 2.3), rr(-d / 3, d / 3) * (longX ? 1 : 0) + rr(-w / 3, w / 3) * (longX ? 0 : 1));
      const ah = rr(2.2, 4.5); box(P.metal, ax, top + ah / 2, az, 0.07, ah, 0.07, 0x3d3a36);
      for (let k = 0; k < 3; k++) box(P.metal, ax, top + ah - 0.3 - k * 0.45, az, 1.6 - k * 0.35, 0.05, 0.05, 0x3d3a36, R() * 3);
    }
    if (o.mast) { const [mx, mz] = along(L / 2 - 2.5, 0); box(P.metal, mx, top + 7, mz, 0.3, 14, 0.3, 0xb3261e); K.redLights.push([mx, top + 14.3, mz]); }
    // vent stacks
    for (let i = 0; i < 4; i++) { const [vx, vz] = along(rr(-L / 2.2, L / 2.2), rr(-1, 1) * (Math.min(w, d) / 3)); box(P.conc, vx, top + 0.7, vz, 0.8, 1.4, 0.8, 0x77716a); }
  }

  // Block layout (keeps the 8 original sites, adds an east row; west quarter is abandoned)
  safe("blocks", () => {
    const L = [
      { x: 540, z: 1246, w: 32, d: 14, h: 26, tint: "#e8e2d6", mast: true },
      { x: 540, z: 1277, w: 30, d: 14, h: 32, abandoned: true, tint: "#d8d2c4" },
      { x: 548, z: 1392, w: 36, d: 14, h: 23, abandoned: true, tint: "#cfc9bd", blankEnds: true },
      { x: 734, z: 1244, w: 34, d: 14, h: 32, tint: "#ecd9cc", blankEnds: true, mural: 0 },
      { x: 736, z: 1280, w: 28, d: 14, h: 41, tint: "#d9dde2", mast: true },
      { x: 734, z: 1344, w: 34, d: 14, h: 29, tint: "#e9ddc2", blankEnds: true, mural: 1 },
      { x: 734, z: 1388, w: 30, d: 14, h: 20, tint: "#f1ece2" },
      { x: 635, z: 1244, w: 46, d: 14, h: 20, tint: "#f0d7cf", blankEnds: true, mural: 2 },
      { x: 777, z: 1262, w: 13, d: 32, h: 17, tint: "#dfe3da", blankEnds: true, mural: 3 },
      { x: 777, z: 1350, w: 13, d: 36, h: 26, tint: "#e6e1d8" },
      { x: 777, z: 1396, w: 13, d: 22, h: 14, tint: "#ecd9cc", noBalcony: true }
    ];
    for (const o of L) {
      const b = shell(o);
      if (o.mural != null) murals.push({ b, idx: o.mural });
    }
  });

  // Ministry of Marinara tiers (replaces the old stretched-texture boxes)
  K.ministryShell = (x, z, w, h, d, y0, tint) => shell({ x, z, w, h, d, y0, tint, noBalcony: true, noGround: true, lit: 0.55, roof: false, solid: false, bay: 2.8 });

  // -------------------------------------------------------------------
  // 8. STREETS: draped asphalt, kerbs, markings, airstrip
  // -------------------------------------------------------------------
  const roadAcc = new Acc(), kerbAcc = new Acc();
  const ROADS = [];
  const paintC = (hex) => new THREE.Color(hex);
  function road(x0, z0, x1, z1, w, o = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len, px = -dz, pz = dx;
    const n = Math.max(1, Math.ceil(len / 4)), hw = w / 2, lift = o.lift || 0.07;
    const yAt = (x, z) => Math.max(Hs(x, z), o.minY != null ? o.minY : -99) + lift;
    for (let i = 0; i < n; i++) {
      const t0 = i / n * len, t1 = (i + 1) / n * len;
      const a = [x0 + dx * t0, z0 + dz * t0], b = [x0 + dx * t1, z0 + dz * t1];
      const pA = [a[0] - px * hw, 0, a[1] - pz * hw], pB = [b[0] - px * hw, 0, b[1] - pz * hw], pC = [b[0] + px * hw, 0, b[1] + pz * hw], pD = [a[0] + px * hw, 0, a[1] + pz * hw];
      for (const p of [pA, pB, pC, pD]) p[1] = yAt(p[0], p[2]);
      // world-space UVs (asphalt texture ~9 m tile)
      const i0 = roadAcc.v;
      for (const p of [pA, pB, pC, pD]) roadAcc.vert(p[0], p[1], p[2], 0, 1, 0, p[0] / 9, p[2] / 9, WHITE);
      roadAcc.i.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
      if (!o.noKerb) for (const side of [-1, 1]) { // kerb + sidewalk strip
        const o1 = hw, o2 = hw + (o.walk || 3.2), y = 0.16;
        const q = (k, off) => { const p = k ? b : a; const xx = p[0] + px * off * side, zz = p[1] + pz * off * side; return [xx, yAt(xx, zz) + y, zz]; };
        const A = q(0, o1), B = q(1, o1), Cc = q(1, o2), D = q(0, o2);
        const nn = [0, 1, 0], s0 = kerbAcc.v;
        for (const p of [A, B, Cc, D]) kerbAcc.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], 0, 0, WHITE);
        if (side > 0) kerbAcc.i.push(s0, s0 + 2, s0 + 1, s0, s0 + 3, s0 + 2); else kerbAcc.i.push(s0, s0 + 1, s0 + 2, s0, s0 + 2, s0 + 3);
        // kerb face
        const f0 = kerbAcc.v, A2 = [A[0], A[1] - y, A[2]], B2 = [B[0], B[1] - y, B[2]];
        for (const p of [A2, B2, B, A]) kerbAcc.vert(p[0], p[1], p[2], -px * side, 0, -pz * side, 0, 0, WHITE);
        if (side > 0) kerbAcc.i.push(f0, f0 + 2, f0 + 1, f0, f0 + 3, f0 + 2); else kerbAcc.i.push(f0, f0 + 1, f0 + 2, f0, f0 + 2, f0 + 3);
      }
      // centre dashes (faded yellow) & edge lines
      if (!o.noMarks && i % 2 === 0) {
        const mx = a[0] + dx * 2, mz = a[1] + dz * 2;
        box(P.paint, mx, yAt(mx, mz) + 0.015, mz, 0.2, 0.02, 3, 0xc9a640, Math.atan2(dx, dz));
      }
    }
    if (!o.noMarks) for (const side of [-1, 1]) { const ox = px * (hw - 0.6) * side, oz = pz * (hw - 0.6) * side; for (let i = 0; i < n; i++) { const t0 = i / n * len, t1 = (i + 1) / n * len; const a = [x0 + dx * t0 + ox, z0 + dz * t0 + oz], b = [x0 + dx * t1 + ox, z0 + dz * t1 + oz]; box(P.paint, (a[0] + b[0]) / 2, yAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + 0.01, (a[1] + b[1]) / 2, Math.abs(dx) > 0.5 ? t1 - t0 : 0.18, 0.02, Math.abs(dx) > 0.5 ? 0.18 : t1 - t0, 0xb9b6ae); } }
    ROADS.push({ x0, z0, x1, z1, w });
    const ext = hw + (o.noKerb ? 0.5 : (o.walk || 3.2) + 0.5);
    for (let t = 0; t <= len; t += 2) occCircle(x0 + dx * t, z0 + dz * t, ext);
  }
  safe("streets", () => {
    road(500, 1212, 805, 1212, 14, { minY: CITY_Y });           // Harbour Boulevard
    road(480, 1305, 589, 1305, 14, { minY: CITY_Y });           // Vine Avenue west
    road(681, 1305, 832, 1305, 14, { minY: CITY_Y });           // Vine Avenue east -> power station gate
    road(582, 1219, 582, 1410, 13, { minY: CITY_Y });           // Paste Street
    road(695, 1219, 695, 1410, 13, { minY: CITY_Y });           // Seed Street
    road(582, 1410, 760, 1410, 12, { minY: CITY_Y });           // Ring road south
    road(715, 1410, 715, 1478, 11, { walk: 2 });                // crater ramp road
    road(760, 1219, 760, 1410, 10, { minY: CITY_Y, walk: 2.4 });   // east service street
    road(512, 1212, 512, 1305, 10, { minY: CITY_Y, walk: 2.4 }); // air base access
    // Air base: runway, apron, taxiway
    road(470, 1222, 470, 1418, 34, { minY: CITY_Y, noKerb: true, noMarks: true, lift: 0.08 });
    road(470, 1418, 470, 1428, 22, { minY: CITY_Y, noKerb: true, noMarks: true });
    road(440, 1452, 560, 1452, 52, { minY: CITY_Y, noKerb: true, noMarks: true, lift: 0.06 });
    // runway markings (edge stripes, centreline, thresholds, designators, touchdown bars)
    const ry = CITY_Y + 0.11;
    for (let z = 1240; z <= 1398; z += 14) box(P.paint, 470, ry, z, 0.9, 0.02, 7, 0xe8e6e0);
    for (const sx of [-1, 1]) box(P.paint, 470 + sx * 16, ry, 1320, 0.7, 0.02, 194, 0xe8e6e0);
    for (const zz of [1226, 1414]) for (let k = 0; k < 6; k++) for (const sx of [-1, 1]) box(P.paint, 470 + sx * (3.5 + k * 2.1), ry, zz, 1.2, 0.02, 7, 0xe8e6e0);
    for (const zz of [1252, 1388]) for (const sx of [-1, 1]) for (const k of [0, 1]) box(P.paint, 470 + sx * (5 + k * 2), ry, zz, 1.1, 0.02, 10, 0xe8e6e0);
    // apron guide lines
    for (let x = 452; x <= 548; x += 32) box(P.paint, x, CITY_Y + 0.09, 1452, 0.35, 0.02, 30, 0xd8b340);
    occMark(440, 565, 1418, 1482, 1); occMark(450, 492, 1218, 1430, 2);
  });
  // painted runway designators "18" / "36" (canvas decal)
  safe("runwayNumbers", () => {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128; const x = cv.getContext("2d");
    x.fillStyle = "#fff"; x.font = "900 118px 'Barlow Condensed', Impact, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText("18", 64, 66); x.fillText("36", 192, 66);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding;
    const mat = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.4, roughness: 0.7, color: 0xe8e6e0, polygonOffset: true, polygonOffsetFactor: -3 });
    const g = new THREE.BufferGeometry();
    const P2 = [], U2 = [], I2 = [];
    const quad = (cx, cz, w, l, u0, u1, flip) => { const o = P2.length / 3; const s = flip ? -1 : 1; P2.push(cx - w / 2 * s, CITY_Y + 0.12, cz - l / 2 * s, cx + w / 2 * s, CITY_Y + 0.12, cz - l / 2 * s, cx + w / 2 * s, CITY_Y + 0.12, cz + l / 2 * s, cx - w / 2 * s, CITY_Y + 0.12, cz + l / 2 * s); U2.push(u1, 0, u0, 0, u0, 1, u1, 1); I2.push(o, o + 2, o + 1, o, o + 3, o + 2); };
    quad(470, 1238, 12, 12, 0, 0.5, false); quad(470, 1402, 12, 12, 0.5, 1, true);
    g.setAttribute("position", new THREE.Float32BufferAttribute(P2, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U2, 2)); g.setIndex(I2); g.computeVertexNormals();
    addStatic(g, mat, nearGroup, false);
  });

  // -------------------------------------------------------------------
  // 9. RED VINE POWER STATION EXTRAS
  // -------------------------------------------------------------------
  const PLUMES = []; // {x,y,z, r, h, n, rate, col, a}
  safe("powerStation", () => {
    const cy = CITY_Y;
    // hyperbolic cooling towers
    const prof = []; const TH = 66, Rb = 24, Rw = 15.5, Rt = 17.5;
    for (let i = 0; i <= 16; i++) { const t = i / 16, y = t * TH; const r = t < 0.72 ? lerp(Rb, Rw, Math.pow(t / 0.72, 0.8)) : lerp(Rw, Rt, (t - 0.72) / 0.28); prof.push(new THREE.Vector2(r, y)); }
    const lathe = new THREE.LatheGeometry(prof, 40);
    for (const [tx, tz] of [[928, 1440], [986, 1432]]) {
      P.concD.push([lathe, MX(tx, cy + 4, tz), 0xb7b2a9]);
      // diagonal support legs ring
      for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2, a2 = a + 0.22; bar(P.conc, [tx + Math.cos(a) * (Rb + 1), cy, tz + Math.sin(a) * (Rb + 1)], [tx + Math.cos(a2) * Rb, cy + 4.3, tz + Math.sin(a2) * Rb], 0.6, 0x8d877e); }
      cyl(P.conc, tx, cy + 0.3, tz, Rb + 3, 0.6, 0x6f6a63); // basin rim
      PLUMES.push({ x: tx, y: cy + TH + 4, z: tz, r: 13, h: 120, n: 16, rate: 0.055, g: 0.97, a: 0.55, s0: 22, s1: 60 });
      K.redLights.push([tx + Rt, cy + TH + 4, tz], [tx - Rt, cy + TH + 4, tz]);
      addOuterSolid(tx - Rb, tx + Rb, tz - Rb, tz + Rb, null, cy, cy + TH);
      occCircle(tx, tz, Rb + 5);
    }
    // pipe rack from turbine hall to the towers + big circulating pipes
    for (let x = 845; x <= 1000; x += 12) { box(P.metal, x, cy + 3.5, 1290, 0.5, 7, 0.5, 0x6a6058); box(P.metal, x, cy + 7, 1290, 0.6, 0.4, 5, 0x6a6058); }
    for (const [oz, r, c] of [[-1.6, 0.55, 0x9a8f7c], [0, 0.75, 0x7d8a86], [1.6, 0.45, 0xb2a48a]]) bar(P.metal, [845, cy + 7.8, 1290 + oz], [1000, cy + 7.8, 1290 + oz], r, c, true);
    for (const tx of [928, 986]) { bar(P.metal, [tx - 6, cy + 1.6, 1398], [tx - 6, cy + 1.6, 1418], 1.3, 0x5f6a6c, true); bar(P.metal, [tx + 6, cy + 1.6, 1398], [tx + 6, cy + 1.6, 1416], 1.3, 0x5f6a6c, true); }
    // transformer yard (north of the turbine hall)
    box(P.conc, 878, cy + 0.12, 1236, 58, 0.24, 26, 0x6f6c66);
    for (let i = 0; i < 4; i++) {
      const tx = 856 + i * 14, tz = 1238;
      box(P.metal, tx, cy + 2, tz, 5, 3.6, 3.6, 0x5e6b62);
      for (let f = -2; f <= 2; f++) box(P.metal, tx + f * 0.95, cy + 2, tz + 2.2, 0.12, 3, 0.9, 0x4e5a52);   // radiator fins
      for (const bx of [-1.4, 0, 1.4]) { cyl(P.metal, tx + bx, cy + 4.6, tz - 0.6, 0.22, 1.8, 0x8b5a3c); cyl(P.metal, tx + bx, cy + 5.5, tz - 0.6, 0.32, 0.25, 0x8b5a3c); }
      // gantry
      for (const sx of [-3, 3]) box(P.metal, tx + sx, cy + 6, tz - 3.5, 0.35, 12, 0.35, 0x8a9096);
      box(P.metal, tx, cy + 11.6, tz - 3.5, 6.6, 0.35, 0.35, 0x8a9096);
    }
    occMark(845, 912, 1222, 1250, 2);
    // roof vents on the turbine hall (steam)
    for (const vx of [868, 936]) { cyl(P.metal, vx, cy + 25.6, 1266, 1.4, 3.2, 0x7a736a); PLUMES.push({ x: vx, y: cy + 27.5, z: 1266, r: 2, h: 34, n: 8, rate: 0.12, g: 0.95, a: 0.35, s0: 4, s1: 16 }); }
    // ventilation stack: thin grey exhaust + warning lights
    PLUMES.push({ x: K.CHIMNEY.x, y: cy + 98.5, z: K.CHIMNEY.z, r: 2, h: 70, n: 10, rate: 0.08, g: 0.62, a: 0.28, s0: 5, s1: 24 });
    K.redLights.push([K.CHIMNEY.x, cy + 99.6, K.CHIMNEY.z], [K.CHIMNEY.x + 4.4, cy + 72, K.CHIMNEY.z], [K.CHIMNEY.x - 4.4, cy + 72, K.CHIMNEY.z]);
    // floodlight masts at the apron corners
    for (const [fx, fz] of [[812, 1222], [1000, 1222], [812, 1398], [1000, 1398]]) { box(P.metal, fx, cy + 9, fz, 0.4, 18, 0.4, 0x6f757b); box(P.metal, fx, cy + 18.2, fz, 2.4, 0.9, 0.5, 0x2f3338); K.floods.push([fx, cy + 18.2, fz]); }
  });

  // -------------------------------------------------------------------
  // 10. NAVAL BASE, COASTAL DEFENCES, RADAR STATION, AIR BASE
  // -------------------------------------------------------------------
  const ROT = []; // {obj, axis, speed}
  function portalCrane(px, pz, col) {
    const y = CITY_Y + 0.36, L = P.metal;
    for (const sx of [-3.2, 3.2]) for (const sz of [-3.2, 3.2]) box(L, px + sx, y + 5, pz + sz, 0.6, 10, 0.6, col);
    for (const sz of [-3.2, 3.2]) box(L, px, y + 10.2, pz + sz, 7.4, 0.6, 0.6, col);
    for (const sx of [-3.2, 3.2]) { box(L, px + sx, y + 10.2, pz, 0.6, 0.6, 7.4, col); bar(L, [px + sx, y, pz - 3.2], [px + sx, y + 10, pz + 3.2], 0.25, col); }
    // slewing house + jib (lattice)
    box(L, px, y + 12.2, pz, 4.6, 3.6, 6, 0xd9cdb2); box(L, px, y + 14.2, pz, 4.8, 0.3, 6.2, 0x5a524a);
    box(L, px, y + 12, pz + 4.2, 3.2, 2.6, 2.2, 0x55504a); // counterweight
    const j0 = [px, y + 13, pz - 2.5], j1 = [px, y + 31, pz - 26];
    for (const s of [-0.7, 0.7]) { bar(L, [j0[0] + s, j0[1], j0[2]], [j1[0] + s, j1[1], j1[2]], 0.28, col); bar(L, [j0[0] + s, j0[1] + 1.6, j0[2] + 1], [j1[0] + s, j1[1] + 0.4, j1[2]], 0.2, col); }
    for (let k = 0; k <= 8; k++) { const t = k / 8, p = [lerp(j0[0], j1[0], t), lerp(j0[1], j1[1], t), lerp(j0[2], j1[2], t)]; bar(L, [p[0] - 0.7, p[1], p[2]], [p[0] + 0.7, p[1] + 0.9, p[2] + 0.3], 0.12, col); }
    bar(L, [px, y + 16, pz], [px, y + 14, pz + 4], 0.15, col); bar(L, [px, y + 18.5, pz], j1, 0.06, 0x2c2a28);
    box(L, px, y + 16.8, pz, 0.5, 5, 0.5, col);
    bar(L, j1, [j1[0], y + 4, j1[2]], 0.05, 0x2c2a28); box(L, j1[0], y + 3.6, j1[2], 0.8, 0.5, 0.8, 0xd1a23a);
    K.redLights.push([j1[0], j1[1] + 0.6, j1[2]], [px, y + 19.5, pz]);
  }
  function patrolBoat(x, z, ry, len = 34) {
    const g = new THREE.Group(), L = [];
    L.push([G.box, MX(0, 0.55, 0, 0, 0, 0, 5.6, 2.3, len * 0.82), 0x5d666e]);
    L.push([G.box, MX(0, -0.3, 0, 0, 0, 0, 4.2, 0.8, len * 0.78), 0x7a2a22]);
    L.push([G.box, MX(0, 1.7, 0, 0, 0, 0, 6.2, 0.4, len * 0.82), 0x7a8288]);
    L.push([G.cone, MX(0, 1.2, len * 0.47, Math.PI / 2, 0, 0, 3.1, len * 0.14, 1.4), 0x5d666e]);
    L.push([G.box, MX(0, 3.4, -2, 0, 0, 0, 4.4, 3.2, 9), 0x8a9298]);
    L.push([G.box, MX(0, 5.6, -1, 0, 0, 0, 3.6, 1.4, 5), 0x9aa2a8]);
    L.push([G.box, MX(0, 9, -2, 0, 0, 0, 0.3, 6, 0.3), 0x3a3e42]);
    L.push([G.box, MX(0, 10.5, -2, 0, 0, 0, 2.6, 0.15, 0.15), 0x3a3e42]);
    L.push([G.cyl, MX(0, 2.4, 9, 0, 0, 0, 1.1, 0.9, 1.1), 0x6f777c]);
    L.push([G.box, MX(0, 2.7, 11.2, 0.04, 0, 0, 0.22, 0.22, 4), 0x2f3336]);
    L.push([G.box, MX(0, 1.95, -len * 0.38, 0, 0, 0, 5.5, 0.2, 2), 0x8f1d1d]);
    const m = new THREE.Mesh(merge(L), M.metal); m.castShadow = true; g.add(m);
    g.position.set(x, -1.25, z); g.rotation.y = ry; nearGroup.add(g);
    K.bobbers.push({ g, ph: x * 0.1, y: -1.25 });
    K.flags.push([x - Math.sin(ry) * 14, 6, z - Math.cos(ry) * 14, ry + Math.PI / 2, 2.2]);
    return g;
  }
  safe("navalBase", () => {
    portalCrane(520, 1150, 0xc0532f); portalCrane(775, 1150, 0xd0a030); portalCrane(775, 1112, 0xc0532f);
    for (const px of [520, 775]) {
      for (let z = 1096; z <= 1182; z += 7) for (const sx of [-9.2, 9.2]) { cyl(P.metal, px + sx, CITY_Y + 0.75, z, 0.28, 0.8, 0x2d2b29); box(P.concNear, px + sx * 1.04, CITY_Y - 0.6, z + 3.5, 0.5, 1.6, 2.4, 0x1f1f1f); }
      // containers at pier roots
      const cols = [0x8f3b2a, 0x2f5a4a, 0x3c5470, 0x9a7a30, 0x6c2d2d, 0x546066];
      for (let k = 0; k < 6; k++) { const cx = px + (k % 2 ? 3.4 : -3.4), cz = 1172 - Math.floor(k / 2) * 7, lv = k < 2 && R() < 0.7 ? 2 : 1; for (let l = 0; l < lv; l++) box(P.metal, cx, CITY_Y + 0.36 + 1.3 + l * 2.6, cz, 2.44, 2.6, 6.06, pick(cols)); }
      K.lamps.push([px - 8.5, 1100, 0], [px + 8.5, 1124, Math.PI], [px - 8.5, 1148, 0], [px + 8.5, 1172, Math.PI]);
      K.flags.push([px, CITY_Y + 0.4, 1186, 0, 9]);
    }
    patrolBoat(500, 1128, 0); patrolBoat(797, 1136, Math.PI); patrolBoat(754, 1110, 0, 28);
    // breakwater rubble east of the harbour
    for (let x = 800; x <= 880; x += 3.2) K.rockSpots.push([x + rr(-1, 1), 1088 + Math.sin(x * 0.1) * 2 + rr(-2, 2), rr(2.2, 3.8), true]);
  });
  // coastal gun battery on a cliff top facing out to sea
  function battery(ang) {
    const s = shoreAt(ang); if (!s) return;
    const x = s.x - s.ca * 26, z = s.z - s.sa * 26, y = Hs(x, z), face = Math.atan2(s.ca, s.sa);
    cyl(P.conc, x, y + 0.6, z, 7.5, 2.4, 0x8a857c); cyl(P.conc, x, y + 1.9, z, 6.2, 0.3, 0x6c6760);
    const tur = new THREE.Group(); tur.position.set(x, y + 2, z); tur.rotation.y = face;
    const L = [[G.box, MX(0, 1.2, -0.5, 0, 0, 0, 5, 2.4, 5.6), 0x5f6a5a], [G.box, MX(0, 2.5, -0.8, 0, 0, 0, 4.2, 0.4, 4.6), 0x4f594b], [G.cyl, MX(0, 1.4, 6, Math.PI / 2, 0, 0, 0.32, 9, 0.32), 0x3c423a], [G.cyl, MX(0, 1.4, 10.4, Math.PI / 2, 0, 0, 0.45, 0.8, 0.45), 0x3c423a]];
    tur.add(new THREE.Mesh(merge(L), M.metal)); nearGroup.add(tur);
    ROT.push({ obj: tur, base: face, sweep: 0.5, speed: 0.13 + R() * 0.05 });
    // ammo bunker mound + sandbag ring
    const bx = x - s.ca * 14 + s.sa * 8, bz = z - s.sa * 14 - s.ca * 8, by = Hs(bx, bz);
    box(P.conc, bx, by + 1.2, bz, 7, 2.6, 5, 0x7d786f, face); box(P.conc, bx, by + 0.7, bz + 0.1, 2, 1.3, 5.4, 0x262626, face);
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; box(P.concNear, x + Math.cos(a) * 8.4, y + 0.45, z + Math.sin(a) * 8.4, 1.6, 0.8, 0.9, 0xa08f68, -a); }
    K.flags.push([x + s.sa * 9, y, z - s.ca * 9, face, 7]);
    addOuterSolid(x - 7, x + 7, z - 7, z + 7, null, y, y + 4);
    occCircle(x, z, 16); occCircle(bx, bz, 6);
  }
  function bunker(ang) {
    const s = shoreAt(ang); if (!s) return;
    const x = s.x - s.ca * 14, z = s.z - s.sa * 14, y = Hs(x, z), face = Math.atan2(s.ca, s.sa);
    box(P.conc, x, y + 0.9, z, 8, 3.2, 6, 0x837e75, face); box(P.conc, x, y + 2.6, z, 9, 0.6, 7, 0x6c675f, face);
    box(P.conc, x + s.ca * 3.02, y + 1.6, z + s.sa * 3.02, Math.abs(s.ca) > 0.7 ? 0.1 : 4.5, 0.6, Math.abs(s.ca) > 0.7 ? 4.5 : 0.1, 0x141414, 0);
    occCircle(x, z, 7);
  }
  safe("coastalDefences", () => {
    for (const a of [-0.62, 0.05, 2.45, 3.3]) battery(a);
    for (const a of [-0.3, 1.0, 1.8, 2.95]) bunker(a);
  });
  safe("radarStation", () => {
    const x = 1060, z = 1500, y = Hs(x, z);
    box(P.conc, x, y + 2, z, 18, 4, 10, 0x9a958c); box(P.conc, x, y + 4.2, z, 18.6, 0.4, 10.6, 0x6d6861);
    for (const [dx, dz, r] of [[-14, 8, 6.5], [12, 10, 5]]) {
      const bx = x + dx, bz = z + dz, by = Hs(bx, bz);
      cyl(P.conc, bx, by + 2.5, bz, r * 0.8, 5, 0xbdb8ae);
      P.conc.push([new THREE.IcosahedronGeometry(r, 2), MX(bx, by + 5 + r * 0.6, bz), 0xeeeeea]);
      K.redLights.push([bx, by + 5 + r * 1.6, bz]); occCircle(bx, bz, r + 2);
    }
    occMark(x - 10, x + 10, z - 6, z + 6, 2);
  });
  safe("airBase", () => {
    const cy = CITY_Y;
    // arched hangars facing the runway (open to the north)
    const arch = new THREE.CylinderGeometry(11, 11, 30, 18, 1, true, -Math.PI / 2, Math.PI);
    for (const hx of [452, 486, 520]) {
      P.concD.push([arch, MX(hx, cy, 1462, Math.PI / 2, 0, 0), 0x7c8478]);
      P.conc.push([new THREE.CircleGeometry(11, 18, 0, Math.PI), MX(hx, cy, 1477, 0, Math.PI, 0), 0x6d746a]);
      box(P.conc, hx, cy + 0.1, 1462, 22, 0.2, 30, 0x3c3e40);
      box(P.conc, hx, cy + 5, 1447.5, 21, 10, 0.2, 0x1c1e20);  // dark interior curtain
      occMark(hx - 12, hx + 12, 1446, 1478, 1.5);
      addOuterSolid(hx - 11, hx + 11, 1447, 1477, null, cy, cy + 11);
    }
    // control tower
    const tx = 545, tz = 1432;
    box(P.conc, tx, cy + 7, tz, 6, 14, 6, 0xd8d2c4); box(P.conc, tx, cy + 14.2, tz, 8.4, 0.4, 8.4, 0x6c6760);
    box(P.glass, tx, cy + 15.8, tz, 7.6, 2.8, 7.6, 0x9fb4c4); box(P.conc, tx, cy + 17.4, tz, 8.6, 0.4, 8.6, 0x6c6760);
    box(P.metal, tx + 2, cy + 20, tz + 2, 0.2, 5, 0.2, 0x333333); K.redLights.push([tx + 2, cy + 22.6, tz + 2]);
    addOuterSolid(tx - 3, tx + 3, tz - 3, tz + 3, null, cy, cy + 18); occMark(tx - 5, tx + 5, tz - 5, tz + 5, 1);
    // rotating surveillance radar
    box(P.metal, 560, cy + 6, 1470, 0.6, 12, 0.6, 0x7a7f84);
    const rad = new THREE.Group(); rad.position.set(560, cy + 12.4, 1470);
    rad.add(new THREE.Mesh(merge([[G.box, MX(0, 0.9, 0, 0.2, 0, 0, 7, 1.8, 0.3), 0xd8dadc], [G.box, MX(0, 0, 0, 0, 0, 0, 0.8, 0.8, 0.8), 0x55595c]]), M.metal));
    nearGroup.add(rad); ROT.push({ obj: rad, speed: 1.1 });
    // fuel tanks + windsock
    for (const [fx, fz] of [[436, 1432], [436, 1446]]) { cyl(P.metal, fx, cy + 2.5, fz, 3.2, 5, 0xbfc3c4); occCircle(fx, fz, 4); }
    box(P.metal, 495, cy + 3.5, 1232, 0.15, 7, 0.15, 0xdedede);
    P.metal.push([G.cone, MX(495, cy + 6.8, 1234, Math.PI / 2 - 0.25, 0, 0, 0.55, 3.2, 0.55), 0xe8692a]);
    K.redLights.push([470, cy + 0.6, 1219], [470, cy + 0.6, 1421]);
    // runway edge lights (night glow handled by the light system)
    for (let z = 1226; z <= 1414; z += 15) for (const sx of [-17.5, 17.5]) { box(P.metal, 470 + sx, cy + 0.3, z, 0.25, 0.4, 0.25, 0x4a4a4a); K.edgeLights.push([470 + sx, cy + 0.6, z]); }
    for (const zz of [1220, 1420]) for (let k = -15; k <= 15; k += 3) K.endLights.push([470 + k, cy + 0.5, zz, zz < 1300 ? 1 : 0]);
    K.flags.push([530, cy, 1428, 0, 10]);
  });

  // -------------------------------------------------------------------
  // 11. STREET FURNITURE: lamps, parked cars, fences, flags, murals
  // -------------------------------------------------------------------
  safe("lampsList", () => {
    const along = (x0, z0, x1, z1, off, step) => { const len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len; let s = 1; for (let t = 8; t < len - 4; t += step, s = -s) { const x = x0 + dx * t - dz * off * s, z = z0 + dz * t + dx * off * s; K.lamps.push([x, z, Math.atan2(dz * s, -dx * s)]); } };
    along(500, 1212, 805, 1212, 8.6, 26); along(480, 1305, 589, 1305, 8.6, 26); along(681, 1305, 832, 1305, 8.6, 26);
    along(582, 1219, 582, 1410, 8.1, 26); along(695, 1219, 695, 1410, 8.1, 26); along(582, 1410, 760, 1410, 7.5, 28); along(715, 1414, 715, 1478, 6.5, 22);
    for (const [x, z] of [[452, 1424], [548, 1484], [440, 1480], [812, 1310], [1004, 1310]]) K.lamps.push([x, z, 0]);
  });
  safe("lampMesh", () => {
    const L = [[G.cyl, MX(0, 4, 0, 0, 0, 0, 0.11, 8, 0.11), 0x4b4e52], [G.cyl, MX(0, 0.25, 0, 0, 0, 0, 0.22, 0.5, 0.22), 0x3a3c3f], [G.box, MX(0, 7.9, 0.9, 0, 0, 0, 0.1, 0.1, 1.9), 0x4b4e52], [G.box, MX(0, 7.75, 1.8, 0, 0, 0, 0.42, 0.22, 0.9), 0x2c2e31]];
    const geo = merge(L);
    const im = new THREE.InstancedMesh(geo, M.metal, K.lamps.length);
    const o = new THREE.Object3D();
    K.lampHeads = [];
    K.lamps.forEach(([x, z, ry], i) => {
      const y = Hs(x, z) + 0.15; o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      K.lampHeads.push([x + Math.sin(ry) * 1.8, y + 7.55, z + Math.cos(ry) * 1.8]);
    });
    im.castShadow = true; im.frustumCulled = false; nearGroup.add(im);
  });
  safe("parkedCars", () => {
    // boxy island-made "Volna" saloons & "Kolkhoz" vans (fictional)
    const sedan = merge([[G.box, MX(0, 0.7, 0, 0, 0, 0, 1.75, 0.7, 4.3), null], [G.box, MX(0, 1.3, -0.2, 0, 0, 0, 1.55, 0.6, 2.3), null], [G.box, MX(0, 1.3, -0.2, 0, 0, 0, 1.58, 0.42, 2.0), 0x1a2530],
      ...[[-0.8, 1.35], [0.8, 1.35], [-0.8, -1.35], [0.8, -1.35]].map(([wx, wz]) => [G.cyl, MX(wx, 0.33, wz, 0, 0, Math.PI / 2, 0.33, 0.24, 0.33), 0x141414])]);
    const spots = [];
    const lane = (x0, z0, x1, z1, off, n, rot) => { const len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len; for (let k = 0; k < n; k++) { const t = rr(10, len - 10), x = x0 + dx * t - dz * off, z = z0 + dz * t + dx * off; if (!spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 6)) spots.push([x, z, Math.atan2(dx, dz) + (rot || 0) + rr(-0.04, 0.04)]); } };
    lane(500, 1212, 805, 1212, 5.4, 9); lane(500, 1212, 805, 1212, -5.4, 7); lane(480, 1305, 589, 1305, 5.4, 4); lane(681, 1305, 820, 1305, -5.4, 5);
    lane(582, 1219, 582, 1410, 5.1, 6); lane(695, 1219, 695, 1410, -5.1, 7); lane(582, 1410, 760, 1410, 4.6, 6);
    // courtyard lots
    for (let k = 0; k < 8; k++) spots.push([608 + k * 3.1, 1262, Math.PI / 2 * 0 + rr(-0.05, 0.05)]);
    for (let k = 0; k < 6; k++) spots.push([712 + k * 3.1, 1316, rr(-0.05, 0.05)]);
    const im = new THREE.InstancedMesh(sedan, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 }), spots.length);
    const o = new THREE.Object3D(), col = new THREE.Color();
    const PAL = ["#d8cfb8", "#8fa6b8", "#e9e6de", "#7a2e2e", "#5d6b4a", "#c9b27a", "#4b5a6a", "#a3a8a6", "#b44a2a"];
    spots.forEach(([x, z, ry], i) => { o.position.set(x, Hs(x, z) + 0.02, z); o.rotation.set(0, ry, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, col.set(pick(PAL))); occCircle(x, z, 2.6); });
    im.castShadow = true; im.frustumCulled = false; nearGroup.add(im);
  });
  safe("fences", () => {
    // chain-link (alpha-tested canvas) around the power station, air base & radar
    const cv = document.createElement("canvas"); cv.width = cv.height = 64; const x = cv.getContext("2d");
    x.strokeStyle = "#c9ccce"; x.lineWidth = 3;
    for (let i = -64; i <= 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke(); x.beginPath(); x.moveTo(i + 64, 0); x.lineTo(i, 64); x.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
    const mat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, transparent: false, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5, color: 0x9aa0a4 });
    const acc = new Acc();
    const fence = (pts, h = 3) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 6));
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 1) / n, x0 = lerp(ax, bx, t0), z0 = lerp(az, bz, t0), x1 = lerp(ax, bx, t1), z1 = lerp(az, bz, t1);
          const y0 = Hs(x0, z0), y1 = Hs(x1, z1), nx = -(z1 - z0), nz = x1 - x0, nl = Math.hypot(nx, nz);
          acc.quad([x0, y0, z0], [x1, y1, z1], [x1, y1 + h, z1], [x0, y0 + h, z0], [nx / nl, 0, nz / nl], [lerp(0, len / 2.2, t0), 0, lerp(0, len / 2.2, t1), h / 2.2], WHITE);
          box(P.metalNear, x0, y0 + h / 2 + 0.2, z0, 0.1, h + 0.4, 0.1, 0x6b6f72);
          box(P.metalNear, (x0 + x1) / 2, (y0 + y1) / 2 + h + 0.1, (z0 + z1) / 2, Math.abs(bx - ax) > Math.abs(bz - az) ? (len / n) : 0.06, 0.06, Math.abs(bx - ax) > Math.abs(bz - az) ? 0.06 : (len / n), 0x6b6f72);
        }
      }
    };
    fence([[806, 1297], [806, 1214], [1008, 1214], [1008, 1404], [806, 1404], [806, 1314]]);
    fence([[896, 1404], [896, 1470], [1022, 1470], [1022, 1404]]);
    fence([[436, 1486], [566, 1486], [566, 1440]]);
    fence([[1046, 1490], [1046, 1520], [1080, 1520], [1080, 1490], [1046, 1490]], 2.4);
    // derelict precast concrete fence around the abandoned quarter
    for (let z = 1316; z <= 1402; z += 3.1) { if (Math.abs(z - 1355) < 20) continue; box(P.concNear, 506, CITY_Y + 1.1, z, 0.25, 2.2, 3, R() < 0.12 ? 0x5e5a54 : 0x9a948a, 0, 0, R() < 0.1 ? rr(-0.3, 0.3) : 0); }
    const m = new THREE.Mesh(acc.geo(), mat); m.matrixAutoUpdate = false; m.updateMatrix(); nearGroup.add(m);
  });

  // MURALS (tomato-red propaganda on blank end walls, original slogans)
  safe("murals", () => {
    if (!murals.length) return;
    const W = 512, Hh = 1024, cv = document.createElement("canvas"); cv.width = W * 4; cv.height = Hh;
    const x = cv.getContext("2d"), r = mulberry(99);
    const SLOGANS = [["RIPEN FOR", "THE REPUBLIC!"], ["THE VINE", "PROVIDES"], ["ONE ISLAND", "ONE SAUCE"], ["PICKLES ARE", "A MYTH"]];
    const tomato = (cx, cy, rad, shade = 1) => {
      const g = x.createRadialGradient(cx - rad * 0.35, cy - rad * 0.35, rad * 0.1, cx, cy, rad);
      g.addColorStop(0, `rgb(${255 * shade | 0},${110 * shade | 0},${80 * shade | 0})`); g.addColorStop(0.6, `rgb(${214 * shade | 0},${36 * shade | 0},${30 * shade | 0})`); g.addColorStop(1, `rgb(${120 * shade | 0},${14 * shade | 0},${16 * shade | 0})`);
      x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, rad * 1.08, rad, 0, 0, 7); x.fill();
      x.fillStyle = "#2f7a2c"; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 - Math.PI / 2; x.beginPath(); x.moveTo(cx, cy - rad * 0.88); x.quadraticCurveTo(cx + Math.cos(a) * rad * 0.55, cy - rad * 0.88 + Math.sin(a) * rad * 0.22 - 4, cx + Math.cos(a) * rad * 0.62, cy - rad * 0.86 + Math.sin(a) * rad * 0.3); x.lineTo(cx, cy - rad * 0.8); x.fill(); }
      x.fillStyle = "#1f5a1f"; x.fillRect(cx - rad * 0.06, cy - rad * 1.12, rad * 0.12, rad * 0.3);
    };
    for (let m = 0; m < 4; m++) {
      const X = m * W;
      x.save(); x.beginPath(); x.rect(X, 0, W, Hh); x.clip();
      // background: sunburst in faded reds/creams
      x.fillStyle = m === 3 ? "#e9dcc0" : "#a3161c"; x.fillRect(X, 0, W, Hh);
      for (let k = 0; k < 18; k++) { x.fillStyle = m === 3 ? (k % 2 ? "#dcc9a4" : "#efe3c8") : (k % 2 ? "#b8231f" : "#8e1218"); const a0 = k / 18 * Math.PI * 2, a1 = (k + 1) / 18 * Math.PI * 2; x.beginPath(); x.moveTo(X + W / 2, 430); x.lineTo(X + W / 2 + Math.cos(a0) * 1200, 430 + Math.sin(a0) * 1200); x.lineTo(X + W / 2 + Math.cos(a1) * 1200, 430 + Math.sin(a1) * 1200); x.fill(); }
      if (m === 0) { tomato(X + W / 2, 430, 175); x.fillStyle = "#f2d27a"; for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * 0.5; x.beginPath(); x.arc(X + W / 2 + Math.cos(a) * 225, 430 + Math.sin(a) * 225, 14, 0, 7); x.fill(); } }
      else if (m === 1) { // heroic worker raising a tomato
        x.fillStyle = "#2b1a14"; x.beginPath(); x.moveTo(X + 150, 900); x.lineTo(X + 200, 560); x.lineTo(X + 250, 500); x.lineTo(X + 300, 520); x.lineTo(X + 330, 900); x.fill();
        x.beginPath(); x.arc(X + 262, 470, 42, 0, 7); x.fill(); x.lineWidth = 34; x.strokeStyle = "#2b1a14"; x.beginPath(); x.moveTo(X + 290, 540); x.lineTo(X + 350, 380); x.stroke();
        tomato(X + 360, 320, 70);
      } else if (m === 2) { // tomato flag with vine
        x.fillStyle = "#e8c45a"; x.fillRect(X + 60, 300, 392, 250); x.fillStyle = "#b3121b"; x.fillRect(X + 70, 310, 372, 230); x.fillStyle = "#e8c45a"; x.fillRect(X + 70, 500, 372, 16); tomato(X + 256, 420, 70);
        x.fillStyle = "#3b2a1a"; x.fillRect(X + 52, 280, 10, 560);
      } else { // anti-pickle
        x.fillStyle = "#4d7a2f"; x.beginPath(); x.ellipse(X + W / 2, 420, 70, 190, 0.3, 0, 7); x.fill();
        x.fillStyle = "#6fa040"; for (let k = 0; k < 14; k++) { x.beginPath(); x.arc(X + W / 2 + rr(-40, 40), 420 + rr(-150, 150), 8, 0, 7); x.fill(); }
        x.strokeStyle = "#c01a1a"; x.lineWidth = 34; x.beginPath(); x.arc(X + W / 2, 420, 210, 0, 7); x.stroke(); x.beginPath(); x.moveTo(X + W / 2 - 150, 270); x.lineTo(X + W / 2 + 150, 570); x.stroke();
      }
      // slogan band
      x.fillStyle = m === 3 ? "#b3121b" : "#f2e6c6"; x.fillRect(X, 760, W, 200);
      x.fillStyle = m === 3 ? "#f2e6c6" : "#a3161c"; x.textAlign = "center"; x.font = "900 92px 'Barlow Condensed', Impact, sans-serif";
      x.fillText(SLOGANS[m][0], X + W / 2, 850, W - 30); x.fillText(SLOGANS[m][1], X + W / 2, 940, W - 30);
      // weathering: fade, peeling patches, rain streaks
      x.fillStyle = "rgba(220,214,200,0.16)"; x.fillRect(X, 0, W, Hh);
      for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(${170 + r() * 40 | 0},${165 + r() * 35 | 0},${150 + r() * 30 | 0},${0.5 + r() * 0.4})`; x.beginPath(); x.ellipse(X + r() * W, r() * Hh, 6 + r() * 26, 4 + r() * 16, r() * 3, 0, 7); x.fill(); }
      for (let k = 0; k < 30; k++) { const sx = X + r() * W, g = x.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, "rgba(40,30,25,0.28)"); g.addColorStop(1, "rgba(40,30,25,0)"); x.fillStyle = g; x.fillRect(sx, r() * 200, 2 + r() * 6, Hh); }
      x.restore();
    }
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = maxAniso;
    const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2 });
    const acc = new Acc();
    for (const { b, idx } of murals) {
      const wall = b.longX ? b.d : b.w, mh = Math.min(b.h * 0.82, wall * 2.1), mw = Math.min(wall * 0.86, mh * 0.5), y0 = CITY_Y + b.h * 0.1;
      const u0 = idx / 4 + 0.002, u1 = (idx + 1) / 4 - 0.002;
      if (b.longX) { const xx = (b.x0 > 700 || idx === 2) ? b.x0 - 0.06 : b.x1 + 0.06, s = xx < b.x ? -1 : 1; acc.quad([xx, y0, b.z + s * mw / 2], [xx, y0, b.z - s * mw / 2], [xx, y0 + mh, b.z - s * mw / 2], [xx, y0 + mh, b.z + s * mw / 2], [s, 0, 0], [u0, 0, u1, 1], WHITE); }
      else { const zz = b.z0 - 0.06; acc.quad([b.x + mw / 2, y0, zz], [b.x - mw / 2, y0, zz], [b.x - mw / 2, y0 + mh, zz], [b.x + mw / 2, y0 + mh, zz], [0, 0, -1], [u0, 0, u1, 1], WHITE); }
    }
    addStatic(acc.geo(), mat, group, false);
  });

  // -------------------------------------------------------------------
  // 15. LIGHT POINTS (lamp halos, warning lights, runway lights), SMOKE
  //     PUFFS, SEARCHLIGHTS & GULLS
  // -------------------------------------------------------------------
  const PT_VS = `attribute vec4 aCol; attribute float aSize; uniform float uScale; uniform float uFogD; varying vec4 vCol; varying float vF;
    void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = max(-mv.z, 0.1);
      gl_PointSize = clamp(aSize * uScale / d, 0.0, 480.0); vF = exp(-pow(d * uFogD, 2.0)); vCol = aCol; }`;
  const GLOW_FS = `varying vec4 vCol; varying float vF; void main(){ vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; float c = max(0.0, 1.0 - r);
      float a = c * c * 0.5 + pow(c, 9.0) * 2.2; if (a < 0.004) discard; gl_FragColor = vec4(vCol.rgb * a * vCol.a * mix(0.15, 1.0, vF), 1.0); }`;
  const PUFF_FS = `uniform vec3 uFogC; varying vec4 vCol; varying float vF; void main(){ vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0;
      float lump = 0.82 + 0.18 * sin(p.x * 13.0 + vCol.a * 40.0) * sin(p.y * 11.0 - vCol.a * 23.0);
      float a = (1.0 - smoothstep(0.25, 1.0, r * lump)); if (a < 0.01) discard;
      vec3 col = vCol.rgb * (1.08 - p.y * 0.35); gl_FragColor = vec4(mix(uFogC, col, vF), a * fract(vCol.a * 7.0 + 0.0001) * 1.0); }`;
  class Pts {
    constructor(cap, fs, additive) {
      this.cap = cap; this.n = 0; this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap);
      const g = this.geo = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
      this.U = { uScale: { value: 600 }, uFogD: { value: 0.001 }, uFogC: { value: new THREE.Color() } };
      this.mat = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: PT_VS, fragmentShader: fs, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 6 : 3;
      group.add(this.points);
    }
    add(x, y, z, r, g, b, s, a) { if (this.n >= this.cap) return; const i = this.n++; this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a; this.size[i] = s; }
    flush() { this.geo.setDrawRange(0, this.n); for (const k of ["position", "aCol", "aSize"]) this.geo.attributes[k].needsUpdate = true; }
  }
  const glow = new Pts(900, GLOW_FS, true);
  const puffs = new Pts(420, PUFF_FS, false);
  // searchlight beams
  const beams = [];
  safe("searchlights", () => {
    const cv = document.createElement("canvas"); cv.width = 8; cv.height = 128; const x = cv.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.7, "rgba(255,255,255,0.35)"); g.addColorStop(1, "rgba(255,255,255,0.9)");
    x.fillStyle = g; x.fillRect(0, 0, 8, 128);
    const t = new THREE.CanvasTexture(cv);
    const mat = new THREE.MeshBasicMaterial({ map: t, color: 0xd9e6ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
    const geo = new THREE.CylinderGeometry(6, 0.5, 200, 16, 1, true).translate(0, -110, 0).rotateX(-Math.PI / 2);
    for (const [x0, y0, z0, ph] of [[520, CITY_Y + 2, 1095, 0], [775, CITY_Y + 2, 1095, 2.1], [440, CITY_Y + 2, 1480, 4.2], [1004, CITY_Y + 19, 1222, 1.0]]) {
      const pivot = new THREE.Group(); pivot.position.set(x0, y0, z0);
      const m = new THREE.Mesh(geo, mat); pivot.add(m); nightGroup.add(pivot);
      cyl(P.metal, x0, y0 - 0.8, z0, 0.6, 1.6, 0x3c4044);
      beams.push({ pivot, ph, x: x0, y: y0, z: z0 });
    }
    K.beamMat = mat;
  });
  // gulls
  let gulls = null; const GN = 34, gullState = [];
  safe("gulls", () => {
    const p = [0, 0, 0.35, 0, 0, -0.35, -0.9, 0.05, -0.05, 0, 0, 0.35, 0.9, 0.05, -0.05, 0, 0, -0.35, 0, 0.04, 0.32, 0, -0.06, -0.3, 0, 0.06, -0.3];
    const wing = [0, 0, 1, 0, 1, 0, 0, 0, 0];
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("aWing", new THREE.Float32BufferAttribute(wing, 1)); g.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ color: 0xf2f2ee, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => { sh.uniforms.uT = shaderTime; sh.vertexShader = "uniform float uT; attribute float aWing;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float gph = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 0.9;
      #else
        float gph = 0.0;
      #endif
      transformed.y += aWing * sin(uT * 7.0 + gph) * 0.55;`); };
    mat.customProgramCacheKey = () => "dgmGull";
    gulls = new THREE.InstancedMesh(g, mat, GN); gulls.frustumCulled = false; gulls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < GN; i++) {
      const harbor = i < 22;
      gullState.push({ cx: harbor ? rr(560, 760) : rr(960, 1100), cz: harbor ? rr(1070, 1160) : rr(1250, 1560), r: rr(25, 70), y: rr(14, 42), w: rr(0.25, 0.5) * (R() < 0.5 ? -1 : 1), a: R() * 6.28, bob: R() * 6 });
    }
    nearGroup.add(gulls);
  });

  // -------------------------------------------------------------------
  // 16. ATMOSPHERE: local haze (fog density multiplier), warm/dark grade
  // -------------------------------------------------------------------
  const ATM = { w: 0, mult: 1, warmDay: new THREE.Color(0xc9a283), warmNight: new THREE.Color(0x2a1816), tmp: new THREE.Color(), lights: null, track: [] };
  safe("atmosphere", () => {
    const fog = scene.fog;
    if (fog && !fog.__dgmIsle) {
      let raw = fog.density; fog.__dgmIsle = true;
      Object.defineProperty(fog, "density", { configurable: true, get() { return raw * ATM.mult; }, set(v) { raw = v; } });
    }
    let hemi = null, sun = null; scene.traverse((o) => { if (o.isHemisphereLight && !hemi) hemi = o; if (o.isDirectionalLight && !sun) sun = o; });
    ATM.lights = { hemi, sun };
  });
  // Modulate a light property relative to whatever the core set it to (restorable, never accumulates)
  function modulate(key, obj, prop, fn) {
    if (!obj) return; let s = ATM.track[key]; if (!s) s = ATM.track[key] = { last: null, base: null };
    const cur = obj[prop];
    if (cur && cur.isColor) {
      if (!s.base) { s.base = cur.clone(); s.last = cur.clone(); }
      if (!cur.equals(s.last)) s.base.copy(cur);
      fn(cur.copy(s.base)); s.last.copy(cur);
    } else {
      if (s.base == null || cur !== s.last) s.base = cur;
      obj[prop] = fn(s.base); s.last = obj[prop];
    }
  }

  // -------------------------------------------------------------------
  // 17. PER-FRAME UPDATE
  // -------------------------------------------------------------------
  const _cam = new THREE.Vector3();
  let blinkT = 0;
  function update(dt) {
    const t = C.gameTime || 0; shaderTime.value = t; blinkT += dt;
    camera.getWorldPosition(_cam);
    // distance from camera to the island footprint
    const dx = Math.max(TER.x0 + 60 - _cam.x, 0, _cam.x - (TER.x1 - 60)), dz = Math.max(TER.z0 + 60 - _cam.z, 0, _cam.z - (TER.z1 - 60));
    const dIsle = Math.hypot(dx, dz, Math.max(0, _cam.y - 300) * 0.5);
    nearGroup.visible = dIsle < 520;
    midGroup.visible = dIsle < 1500;
    const TOD = C.TOD || { lamp: 0, win: 0, sunI: 3 };
    const night = clamp((TOD.lamp || 0) / 1.35, 0, 1);
    // facade windows & control tower glass
    M.facade.emissiveIntensity = (TOD.win || 0) * 0.6;
    M.glass.emissiveIntensity = night * 0.6;
    // local haze + grade
    ATM.w = 1 - sstep(250, 1100, dIsle);
    ATM.mult = 1 + ATM.w * (0.45 + 0.25 * night);
    if (ATM.lights) {
      const w = ATM.w;
      modulate("hemiI", ATM.lights.hemi, "intensity", (v) => v * (1 - 0.1 * w));
      modulate("sunC", ATM.lights.sun, "color", (c) => c.lerp(ATM.warmDay, 0.12 * w * (1 - night)));
      modulate("fogC", scene.fog, "color", (c) => c.lerp(night > 0.5 ? ATM.warmNight : ATM.warmDay, (night > 0.5 ? 0.22 : 0.16) * w));
    }
    if (dIsle > 2600) { glow.n = 0; glow.flush(); puffs.n = 0; puffs.flush(); nightGroup.visible = false; return; }
    // point-sprite scale + fog
    const fovR = camera.fov * Math.PI / 180, hPx = renderer.domElement.height || 900;
    const sc = hPx / (2 * Math.tan(fovR / 2)), fd = (scene.fog ? scene.fog.density : 0.001) * 0.75;
    for (const P2 of [glow, puffs]) { P2.U.uScale.value = sc; P2.U.uFogD.value = fd; }
    if (scene.fog) puffs.U.uFogC.value.copy(scene.fog.color);
    glow.n = 0; puffs.n = 0;
    // blinking red aircraft-warning lights (always), lamps & runway lights (night)
    const blink = 0.35 + 0.65 * (Math.sin(blinkT * 3.1) > 0.2 ? 1 : 0.15);
    for (const [x, y, z] of K.redLights) glow.add(x, y, z, 1, 0.12, 0.08, 4.2, blink * (0.45 + 0.55 * night));
    if (night > 0.05) {
      if (K.lampHeads) for (const [x, y, z] of K.lampHeads) glow.add(x, y, z, 1, 0.72, 0.38, 6.5, night * 0.9);
      for (const [x, y, z] of K.edgeLights) glow.add(x, y, z, 1, 0.9, 0.7, 2.6, night);
      for (const [x, y, z, g] of K.endLights) glow.add(x, y, z, g ? 0.25 : 1, g ? 1 : 0.15, g ? 0.35 : 0.12, 2.4, night);
      for (const [x, y, z] of K.floods) glow.add(x, y, z, 0.85, 0.92, 1, 9, night);
    }
    // smoke / steam plumes (stateless: puff age from time)
    const sunI = TOD.sunI != null ? TOD.sunI : 3;
    const lit = 0.1 + 0.9 * clamp(sunI / 3.4, 0, 1);
    for (const p of PLUMES) {
      for (let i = 0; i < p.n; i++) {
        const age = (t * p.rate + i / p.n) % 1, k = i * 12.9898 + p.x;
        const wob = Math.sin(k) * 0.5;
        const x = p.x + age * p.h * 0.55 + Math.sin(t * 0.3 + k) * p.r * 0.3 * age + wob * p.r * 0.4;
        const y = p.y + Math.pow(age, 0.7) * p.h;
        const z = p.z + age * p.h * 0.22 + Math.cos(k) * p.r * 0.3;
        const s = lerp(p.s0, p.s1, Math.pow(age, 0.6));
        const a = p.a * sstep(0, 0.08, age) * (1 - sstep(0.55, 1, age));
        const c = p.g * lit;
        // alpha packed in fract(aCol.a*7) by the shader -> keep integer part as seed
        puffs.add(x, y, z, c, c * 0.985, c * 0.97, s, Math.floor((i * 3.7 + p.x) % 5) + clamp(a, 0.01, 0.99) / 7);
      }
    }
    glow.flush(); puffs.flush();
    // searchlights
    nightGroup.visible = night > 0.35;
    if (nightGroup.visible) {
      if (K.beamMat) K.beamMat.opacity = 0.055 * night;
      for (const b of beams) { b.pivot.rotation.set(-0.42 - 0.12 * Math.sin(t * 0.21 + b.ph), b.ph + t * 0.23 + Math.sin(t * 0.37 + b.ph) * 0.8, 0, "YXZ"); glow.add(b.x, b.y + 0.4, b.z, 0.9, 0.95, 1, 5, night); }
      glow.flush();
    }
    // rotating things, bobbing boats
    for (const r of ROT) { if (r.sweep) r.obj.rotation.y = r.base + Math.sin(t * r.speed) * r.sweep; else r.obj.rotation.y += dt * r.speed; }
    if (nearGroup.visible) {
      for (const b of K.bobbers) { b.g.position.y = b.y + Math.sin(t * 1.3 + b.ph) * 0.12; b.g.rotation.z = Math.sin(t * 0.9 + b.ph) * 0.02; }
      if (gulls) {
        const o = _gObj;
        for (let i = 0; i < GN; i++) {
          const g = gullState[i]; g.a += dt * g.w * 0.6;
          const x = g.cx + Math.cos(g.a) * g.r, z = g.cz + Math.sin(g.a) * g.r, y = g.y + Math.sin(t * 0.6 + g.bob) * 3;
          o.position.set(x, y, z); o.rotation.set(0, -g.a + (g.w > 0 ? Math.PI : 0), Math.sin(t * 0.8 + g.bob) * 0.25 * Math.sign(g.w)); o.scale.setScalar(1.15); o.updateMatrix();
          gulls.setMatrixAt(i, o.matrix);
        }
        gulls.instanceMatrix.needsUpdate = true;
      }
    }
  }
  const _gObj = new THREE.Object3D();

  // Original tomato flag + waving-cloth shader (also used by the capturable square flag)
  function drawTomatoFlag(x, w, h) {
    x.fillStyle = "#b3121b"; x.fillRect(0, 0, w, h);
    x.fillStyle = "#e8c45a"; x.fillRect(0, h * 0.74, w, h * 0.08);
    x.fillStyle = "#1f6a2a"; x.fillRect(0, h * 0.82, w, h * 0.18);
    const cx = w * 0.32, cy = h * 0.4, rad = h * 0.22;
    x.fillStyle = "#e8c45a"; x.beginPath(); x.arc(cx, cy, rad * 1.35, 0, 7); x.fill();
    x.fillStyle = "#c4161c"; x.beginPath(); x.ellipse(cx, cy + rad * 0.05, rad * 1.06, rad, 0, 0, 7); x.fill();
    x.fillStyle = "#2f8a33"; for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k / 5 * Math.PI * 2; x.beginPath(); x.moveTo(cx, cy - rad * 0.7); x.lineTo(cx + Math.cos(a) * rad * 0.7, cy - rad * 0.7 + Math.sin(a) * rad * 0.35); x.lineTo(cx + Math.cos(a + 0.4) * rad * 0.2, cy - rad * 0.7 + Math.sin(a + 0.4) * rad * 0.1); x.fill(); }
  }
  K.drawTomatoFlag = drawTomatoFlag;
  const flagWave = (mat) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = shaderTime;
      sh.vertexShader = "uniform float uT;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        float fu = uv.x; vec3 fwp = (modelMatrix * vec4(position, 1.0)).xyz;
        float fph = fwp.x * 0.21 + fwp.z * 0.17;
        transformed += normal * (sin(uT * 5.2 - fu * 7.0 + fph) * 0.28 + sin(uT * 8.3 - fu * 13.0 + fph) * 0.08) * fu;
        transformed.y -= fu * fu * 0.18;`);
    };
    mat.customProgramCacheKey = () => "dgmFlag";
    return mat;
  };
  K.flagWave = flagWave;

  // Phase 2 (called once dgm-tomato-island.js has placed its own landmarks):
  // vegetation & rocks, flags, then merge every static part list per material.
  let finalized = false;
  function finalize() {
    if (finalized) return; finalized = true;
  // -------------------------------------------------------------------
    // 12. VEGETATION & ROCKS (instanced, wind sway)
    // -------------------------------------------------------------------
    function swayMat(baseMat, amp) {
      baseMat.onBeforeCompile = (sh) => {
        sh.uniforms.uT = shaderTime; sh.uniforms.uAmp = { value: amp };
        sh.vertexShader = "uniform float uT; uniform float uAmp;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float ph = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.07;
          #else
            float ph = 0.0;
          #endif
          float hh = max(position.y, 0.0);
          float sw = (sin(uT * 1.35 + ph) + 0.45 * sin(uT * 3.1 + ph * 1.7) + 0.2 * sin(uT * 6.3 + position.x * 2.0)) * uAmp * hh * hh;
          transformed.x += sw; transformed.z += sw * 0.55;`);
      };
      baseMat.customProgramCacheKey = () => "dgmSway" + amp;
      return baseMat;
    }
    const jitter = (g, a, seed) => { const r = mulberry(seed), p = g.attributes.position, map = new Map(); for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!map.has(k)) map.set(k, [(r() - 0.5) * a, (r() - 0.5) * a, (r() - 0.5) * a]); const j = map.get(k); p.setXYZ(i, p.getX(i) + j[0], p.getY(i) + j[1], p.getZ(i) + j[2]); } g.computeVertexNormals(); return g; };
    const colGeo = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g; };
    const mergeIdx = (list) => { // merge indexed geometries with position/normal/color
      let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), c = new Float32Array(nv * 3), idx = new Uint32Array(ni); let o = 0, oi = 0;
      for (const g of list) { const cnt = g.attributes.position.count; p.set(g.attributes.position.array, o * 3); n.set(g.attributes.normal.array, o * 3); c.set(g.attributes.color.array, o * 3); if (g.index) { for (let i = 0; i < g.index.count; i++) idx[oi + i] = g.index.array[i] + o; oi += g.index.count; } else { for (let i = 0; i < cnt; i++) idx[oi + i] = o + i; oi += cnt; } o += cnt; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.BufferAttribute(n, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g;
    };
    safe("vegetation", () => {
      // Geometries (unit tree ~ 1 m tall scale base; instance scale sets real size)
      const pineG = mergeIdx([
        colGeo(new THREE.CylinderGeometry(0.06, 0.1, 0.5, 6).translate(0, 0.25, 0), 0x4a3526),
        colGeo(jitter(new THREE.ConeGeometry(0.42, 0.5, 8, 2).translate(0, 0.42, 0), 0.06, 1), 0x2f4a2a),
        colGeo(jitter(new THREE.ConeGeometry(0.34, 0.42, 8, 2).translate(0, 0.66, 0), 0.05, 2), 0x355330),
        colGeo(jitter(new THREE.ConeGeometry(0.24, 0.36, 7, 1).translate(0, 0.88, 0), 0.04, 3), 0x3b5d35)
      ]);
      const broadG = mergeIdx([
        colGeo(new THREE.CylinderGeometry(0.045, 0.08, 0.5, 6).translate(0, 0.25, 0), 0x4f3a2a),
        colGeo(jitter(new THREE.IcosahedronGeometry(0.34, 1).scale(1, 0.85, 1).translate(0, 0.62, 0), 0.1, 4), 0x4b6a2e),
        colGeo(jitter(new THREE.IcosahedronGeometry(0.24, 1).translate(0.18, 0.78, 0.08), 0.08, 5), 0x58783a),
        colGeo(jitter(new THREE.IcosahedronGeometry(0.22, 1).translate(-0.16, 0.74, -0.1), 0.08, 6), 0x415f2a)
      ]);
      const shrubG = mergeIdx([colGeo(jitter(new THREE.IcosahedronGeometry(0.5, 1).scale(1, 0.62, 1).translate(0, 0.25, 0), 0.16, 7), 0x55703a), colGeo(jitter(new THREE.IcosahedronGeometry(0.32, 1).translate(0.3, 0.3, 0.1), 0.1, 8), 0x627d40)]);
      const trees = { pine: [], broad: [], shrub: [] };
      const cityZ = K.cityFlat || (() => 0);
      const abandonedAt = (x, z) => x > 495 && x < 580 && z > 1262 && z < 1420;
      const R2 = mulberry(31337);
      for (let z = TER.z0; z < TER.z1; z += 5.5) for (let x = TER.x0; x < TER.x1; x += 5.5) {
        const px = x + (R2() - 0.5) * 5, pz = z + (R2() - 0.5) * 5;
        const h = H(px, pz); if (h == null || h < 1.6) continue;
        if (occAt(px, pz)) continue;
        const s = Math.abs(Hs(px + 2, pz) - Hs(px - 2, pz)) / 4 + Math.abs(Hs(px, pz + 2) - Hs(px, pz - 2)) / 4;
        if (s > 0.85) continue;
        const cz = cityZ(px, pz), ab = abandonedAt(px, pz);
        const n = Math.sin(px * 0.031 + 1.7) * Math.cos(pz * 0.027 - 0.6) + 0.5 * Math.sin(px * 0.09 - pz * 0.07);
        let dens = cz > 0.5 ? 0.05 : 0.18 + 0.32 * clamp(n + 0.3, 0, 1);
        if (ab) dens = 0.5;
        if (h > 28) dens *= 0.4;
        const r = R2();
        if (r > dens) continue;
        if (ab || R2() < 0.38) trees.shrub.push([px, h, pz, rr(1.2, 2.8) * (ab ? 1.3 : 1)]);
        else if ((h > 9 && R2() < 0.7) || R2() < 0.35) trees.pine.push([px, h, pz, rr(7, 14)]);
        else trees.broad.push([px, h, pz, rr(6, 11)]);
        if (trees.pine.length + trees.broad.length > 2200) break;
      }
      // street trees along the boulevards
      for (let x = 520; x <= 790; x += 18) for (const zz of [1199.6, 1224.6]) { if (Math.abs(x - 650) < 34) continue; if (K.lamps.some((l) => Math.hypot(l[0] - x, l[1] - zz) < 4)) continue; trees.broad.push([x + rr(-1, 1), CITY_Y + 0.15, zz, rr(7, 9.5)]); }
      const mk = (geo, list, amp, rough) => {
        if (!list.length) return;
        const mat = swayMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 }), amp);
        const im = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(), c = new THREE.Color();
        list.forEach(([x, y, z, s], i) => { o.position.set(x, y - 0.15, z); o.rotation.set(rr(-0.05, 0.05), rr(0, 6.28), rr(-0.05, 0.05)); o.scale.set(s * rr(0.85, 1.15), s, s * rr(0.85, 1.15)); o.updateMatrix(); im.setMatrixAt(i, o.matrix); c.setHSL(rr(0.2, 0.3), rr(0.25, 0.45), rr(0.42, 0.62)); im.setColorAt(i, c.multiplyScalar(1.9)); });
        im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
        midGroup.add(im); return im;
      };
      mk(pineG, trees.pine, 0.022, 0.92); mk(broadG, trees.broad, 0.03, 0.9);
      const sh = mk(shrubG, trees.shrub, 0.05, 0.95); if (sh) { midGroup.remove(sh); nearGroup.add(sh); }
      K.treeCount = trees.pine.length + trees.broad.length + trees.shrub.length;
    });
    safe("rocks", () => {
      const geos = [0, 1, 2].map((k) => { const g = jitter(new THREE.IcosahedronGeometry(1, 1), 0.55, 50 + k); g.scale(1, 0.62, 1); g.computeVertexNormals(); return g; });
      const lists = [[], [], []];
      // coastal boulders along cliffs & beach ends, scree on steep slopes
      for (const s of shore) {
        if (R() < 0.35 + s.cliff * 0.5) { const t = rr(-6, 10); lists[Math.floor(R() * 3)].push([s.x + s.ca * t, Hs(s.x + s.ca * t, s.z + s.sa * t), s.z + s.sa * t, rr(1.2, 3.6) * (0.6 + s.cliff), R() * 6]); }
        if (s.cliff > 0.5 && R() < 0.12) { const t = rr(8, 26); lists[Math.floor(R() * 3)].push([s.x + s.ca * t, -2, s.z + s.sa * t, rr(3.5, 8), R() * 6]); } // sea stacks
      }
      for (const [x, z, sc, brk] of K.rockSpots) lists[Math.floor(R() * 3)].push([x, brk ? -1.5 : Hs(x, z), z, sc, R() * 6]);
      const R3 = mulberry(777);
      for (let i = 0; i < 2600; i++) {
        const x = rr(TER.x0, TER.x1), z = rr(TER.z0, TER.z1), h = H(x, z); if (h == null || h < 0.5 || occAt(x, z)) continue;
        const s = Math.abs(Hs(x + 2, z) - Hs(x - 2, z)) / 4 + Math.abs(Hs(x, z + 2) - Hs(x, z - 2)) / 4;
        if (s < 0.35 && R3() > 0.04) continue;
        lists[i % 3].push([x, h - 0.3, z, rr(0.8, 2.6) * (s > 0.6 ? 1.6 : 1), R3() * 6]);
      }
      // crater-rim crags (replace the old stacked-box strata)
      for (const [rx, rz, rw, rh, rd] of K.crags || []) {
        const gy = Hs(rx, rz);
        for (let k = 0; k < 5; k++) lists[k % 3].push([rx + rr(-rw, rw) * 0.3, gy + rr(-4, 2), rz + rr(-rd, rd) * 0.3, rr(0.25, 0.42) * (rw + rd) * 0.5, R() * 6, rh * rr(0.18, 0.32)]);
      }
      const o = new THREE.Object3D();
      lists.forEach((L, k) => {
        if (!L.length) return;
        const im = new THREE.InstancedMesh(geos[k], M.rock, L.length);
        L.forEach(([x, y, z, s, ry, sy], i) => { o.position.set(x, y, z); o.rotation.set(rr(-0.3, 0.3), ry, rr(-0.3, 0.3)); o.scale.set(s * rr(0.8, 1.3), sy || s * rr(0.7, 1.1), s * rr(0.8, 1.3)); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
        im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; midGroup.add(im);
      });
    });

    // -------------------------------------------------------------------
    // 13. FLAGS (original tomato flag, vertex-shader wave)
    // -------------------------------------------------------------------
    safe("flags", () => {
      const cv = document.createElement("canvas"); cv.width = 256; cv.height = 160; drawTomatoFlag(cv.getContext("2d"), 256, 160);
      const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding;
      const mat = flagWave(new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.85 }));
      const fg = new THREE.PlaneGeometry(1, 0.62, 10, 4).translate(0.5, -0.31, 0);
      const list = [];
      // poles along Harbour Boulevard + others collected while building
      for (const x of [540, 575, 725, 760]) K.flags.push([x, CITY_Y, 1199.5, 0, 9]);
      for (const [x, y0, z, ry, ph] of K.flags) {
        const y = Math.max(y0, Hs(x, z)), sc = ph > 5 ? 3.6 : 2.0;
        cyl(P.metalNear, x, y + ph / 2, z, 0.09, ph, 0xcfd2d4); cyl(P.metalNear, x, y + ph + 0.1, z, 0.16, 0.2, 0xd4b040);
        list.push([fg, MX(x, y + ph - 0.05, z, 0, ry, 0, sc, sc, sc), null]);
      }
      const g = merge(list); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); nearGroup.add(m);
    });

    // -------------------------------------------------------------------
    // 14. MERGE STATIC PARTS (one mesh per material)
    // -------------------------------------------------------------------
    safe("merge", () => {
      if (facAcc.v) { const m = addStatic(facAcc.geo(), M.facade); m.name = "islandFacades"; }
      if (roadAcc.v) { const m = addStatic(roadAcc.geo(), M.asphalt, group, false); m.name = "islandRoads"; }
      if (kerbAcc.v) addStatic(kerbAcc.geo(), M.conc, group, false);
      if (P.conc.length) addStatic(merge(P.conc), M.conc);
      if (P.concD.length) addStatic(merge(P.concD), M.concD);
      if (P.metal.length) addStatic(merge(P.metal), M.metal);
      if (P.glass.length) addStatic(merge(P.glass), M.glass, group, false);
      if (P.paint.length) addStatic(merge(P.paint), M.paint, group, false);
      if (P.concNear.length) addStatic(merge(P.concNear), M.conc, nearGroup);
      if (P.metalNear.length) addStatic(merge(P.metalNear), M.metal, nearGroup);
    });
  }

  return {
    update, finalize, mats: M, shell, blocks, roads: ROADS, occMark,
    get stats() { return { blocks: blocks.length, trees: K.treeCount || 0, lamps: K.lamps.length, plumes: PLUMES.length, redLights: K.redLights.length, nearVisible: nearGroup.visible, midVisible: midGroup.visible }; }
  };
}
