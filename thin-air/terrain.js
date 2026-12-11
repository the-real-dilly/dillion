// THIN AIR — terrain mesh: low-poly faceted chunks with LOD + skirts.
// Vertex attributes: position, normal (flat per face), color (placeholder shading),
// aSurf (float surface id: 0 snow, 1 ice, 2 rock, 3 crevasse, 4 cornice), aSlope (0..1 = slope/90deg).
// The material is swappable: INTEGRATION: look.makeTerrainMaterial (reads aSurf/aSlope).

import * as THREE from "three";
import { hash2 } from "./util.js?v=20261211164850";

const CH = 64; // cells per chunk side
const LODS = [1, 2, 4, 8];
const SURF_RGB = [
  [0.9, 0.93, 0.98], // snow
  [0.58, 0.78, 0.93], // ice
  [0.36, 0.35, 0.4], // rock
  [0.86, 0.91, 0.98], // crevasse cells: drawn as snow; render.js cuts the exact slot with a stencil hole
  [0.97, 0.98, 1.0], // cornice
];

export function createTerrain(M, scene, opts = {}) {
  const { x0, z0, cell, nx, nz } = M.grid;
  const ncx = Math.ceil((nx - 1) / CH), ncz = Math.ceil((nz - 1) / CH);
  let material = opts.material || new THREE.MeshLambertMaterial({ vertexColors: true });
  const group = new THREE.Group();
  group.name = "terrain";
  scene.add(group);
  const chunks = [];
  for (let cz = 0; cz < ncz; cz++) for (let cx = 0; cx < ncx; cx++) {
    const i0 = cx * CH, j0 = cz * CH;
    const i1 = Math.min(nx - 1, i0 + CH), j1 = Math.min(nz - 1, j0 + CH);
    chunks.push({ cx, cz, i0, j0, i1, j1, center: [x0 + ((i0 + i1) / 2) * cell, z0 + ((j0 + j1) / 2) * cell], geos: [], mesh: null, lod: -1 });
  }
  let quality = opts.quality || "high";
  const lodDist = () => (quality === "low" ? [200, 420, 900] : [330, 700, 1400]);
  const queue = [];
  let builtThisFrame = 0;
  const stats = { tris: 0, chunksVisible: 0, built: 0 };

  function buildGeo(ch, step) {
    const H = M.H, S = M.S;
    const ci = Math.ceil((ch.i1 - ch.i0) / step), cj = Math.ceil((ch.j1 - ch.j0) / step);
    const tris = ci * cj * 2;
    const skirtTris = (ci + cj) * 2 * 2;
    const nv = (tris + skirtTris) * 3;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    const surf = new Float32Array(nv), slp = new Float32Array(nv);
    let v = 0;
    const I = (i) => Math.min(ch.i1, ch.i0 + i * step), J = (j) => Math.min(ch.j1, ch.j0 + j * step);
    const h = (i, j) => H[j * nx + i];
    const sf = (i, j) => S[j * nx + i];
    const tri = (ax, ay, az, bx, by, bz, cx2, cy, cz2, s, jitter) => {
      // flat normal
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx2 - ax, wy = cy - ay, wz = cz2 - az;
      let nxx = uy * wz - uz * wy, nyy = uz * wx - ux * wz, nzz = ux * wy - uy * wx;
      const L = Math.hypot(nxx, nyy, nzz) || 1;
      nxx /= L; nyy /= L; nzz /= L;
      if (nyy < 0) { nxx = -nxx; nyy = -nyy; nzz = -nzz; }
      const slope = Math.acos(Math.min(1, Math.max(-1, nyy))) / (Math.PI / 2);
      const c = SURF_RGB[s] || SURF_RGB[0];
      let k = 0.94 + jitter * 0.1;
      if (s === 0) k *= 1 - Math.max(0, slope - 0.35) * 0.35; // steep snow a touch greyer
      const yAvg = (ay + by + cy) / 3;
      const low = yAvg < -60 ? 0.85 : 1;
      for (const [px, py, pz] of [[ax, ay, az], [bx, by, bz], [cx2, cy, cz2]]) {
        pos[v * 3] = px; pos[v * 3 + 1] = py; pos[v * 3 + 2] = pz;
        nor[v * 3] = nxx; nor[v * 3 + 1] = nyy; nor[v * 3 + 2] = nzz;
        col[v * 3] = c[0] * k * low; col[v * 3 + 1] = c[1] * k * low; col[v * 3 + 2] = c[2] * k * (low < 1 ? 0.95 : 1);
        surf[v] = s; slp[v] = slope;
        v++;
      }
    };
    for (let j = 0; j < cj; j++) for (let i = 0; i < ci; i++) {
      const ia = I(i), ib = I(i + 1), ja = J(j), jb = J(j + 1);
      const xa = x0 + ia * cell, xb = x0 + ib * cell, za = z0 + ja * cell, zb = z0 + jb * cell;
      const h00 = h(ia, ja), h10 = h(ib, ja), h01 = h(ia, jb), h11 = h(ib, jb);
      // dominant surface of the quad: prefer the "interesting" ones (rock/ice/cornice) when present
      const s00 = sf(ia, ja), s10 = sf(ib, ja), s01 = sf(ia, jb), s11 = sf(ib, jb);
      const sA = Math.max(s00, s10, s11) === 4 ? 4 : majority(s00, s10, s11);
      const sB = Math.max(s00, s01, s11) === 4 ? 4 : majority(s00, s01, s11);
      const jit = hash2(ia, ja, 3);
      // diagonal (0,0)-(1,1): matches M.height()
      tri(xa, h00, za, xb, h11, zb, xb, h10, za, sA, jit);
      tri(xa, h00, za, xa, h01, zb, xb, h11, zb, sB, hash2(ia, ja, 4));
    }
    // skirts (hide LOD cracks)
    const drop = 6 * step + 4;
    const edge = (pts) => {
      for (let k = 0; k < pts.length - 1; k++) {
        const [ia, ja] = pts[k], [ib, jb] = pts[k + 1];
        const xa = x0 + ia * cell, za = z0 + ja * cell, xb = x0 + ib * cell, zb = z0 + jb * cell;
        const ha = h(ia, ja), hb = h(ib, jb);
        const s = sf(ia, ja) === 0 ? 0 : 2;
        tri(xa, ha, za, xb, hb, zb, xb, hb - drop, zb, s, 0.3);
        tri(xa, ha, za, xb, hb - drop, zb, xa, ha - drop, za, s, 0.3);
      }
    };
    const top = [], bot = [], lef = [], rig = [];
    for (let i = 0; i <= ci; i++) { top.push([I(i), ch.j0]); bot.push([I(i), ch.j1]); }
    for (let j = 0; j <= cj; j++) { lef.push([ch.i0, J(j)]); rig.push([ch.i1, J(j)]); }
    edge(top); edge(bot); edge(lef); edge(rig);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor.subarray(0, v * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(col.subarray(0, v * 3), 3));
    g.setAttribute("aSurf", new THREE.BufferAttribute(surf.subarray(0, v), 1));
    g.setAttribute("aSlope", new THREE.BufferAttribute(slp.subarray(0, v), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    g.userData.tris = v / 3;
    stats.built++;
    return g;
  }

  function ensureMesh(ch, lod) {
    if (!ch.geos[lod]) {
      ch.geos[lod] = buildGeo(ch, LODS[lod]);
    }
    if (!ch.mesh) {
      ch.mesh = new THREE.Mesh(ch.geos[lod], material);
      ch.mesh.matrixAutoUpdate = false;
      ch.mesh.receiveShadow = true;
      ch.mesh.renderOrder = -8; // before the crevasse stencil masks (render.js)
      group.add(ch.mesh);
    } else ch.mesh.geometry = ch.geos[lod];
    ch.lod = lod;
    ch.mesh.castShadow = lod <= 1;
  }

  /** Choose LODs around the camera; builds at most `budget` new geometries per call. */
  function update(camPos, budget = 3) {
    const D = lodDist();
    builtThisFrame = 0;
    stats.tris = 0; stats.chunksVisible = 0;
    for (const ch of chunks) {
      const d = Math.hypot(ch.center[0] - camPos.x, ch.center[1] - camPos.z) - CH * cell * 0.5;
      const want = d < D[0] ? 0 : d < D[1] ? 1 : d < D[2] ? 2 : 3;
      if (ch.lod !== want) {
        if (ch.geos[want] || builtThisFrame < budget || ch.lod < 0) {
          if (!ch.geos[want]) builtThisFrame++;
          ensureMesh(ch, want);
        }
      }
      if (ch.mesh) { stats.tris += ch.mesh.geometry.userData.tris; stats.chunksVisible++; }
      // free the detailed LODs of chunks that are far away again (memory on mobile)
      if (want >= 2 && ch.lod >= 2) for (let k = 0; k < 2; k++) if (ch.geos[k]) { ch.geos[k].dispose(); ch.geos[k] = null; stats.freed = (stats.freed || 0) + 1; }
    }
  }

  /** Build everything at the coarse LODs (and fine around a point) up front. */
  function warm(camPos) {
    for (const ch of chunks) ensureMesh(ch, 3);
    update(camPos, 999);
  }

  return {
    group, chunks, stats,
    update, warm,
    get material() { return material; },
    setMaterial(m) { material = m; for (const ch of chunks) if (ch.mesh) ch.mesh.material = m; },
    setQuality(q) { quality = q; },
    dispose() { for (const ch of chunks) for (const g of ch.geos) g && g.dispose(); scene.remove(group); },
  };
}

function majority(a, b, c) {
  if (a === b || a === c) return a;
  if (b === c) return b;
  return Math.max(a, b, c) === 2 ? 2 : Math.max(a, b, c);
}
