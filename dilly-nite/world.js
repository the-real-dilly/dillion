// DILLY NITE — island terrain, enterable POI buildings, harvestable props,
// chests, Golden Jars, floor loot, launch pads, dynamic grid building & spatial collision/raycast.

import { GRID, GRID_H, HALF, SEA, POIS, MATS, WEAPONS, HEALS, RARITIES, AMMO_CAPS } from "./data.js?v=20261210164520";
import { clamp, lerp, mulberry32, rayBox, raySphere, dist2D } from "./util.js?v=20261210164520";
import {
  featureAdd, padsApply, bayouCarve, coveMask, riverCarve, riverRd, buildRiverField, occInit, occRect, occCircle, occTest, OCC, roadKindAt, genRoads, genBridges, rasterRoads, genMapDetail
} from "./mapgen.js?v=20261210164520";

const CELL = 16;
const NOISE_N = 128;
const STEP_UP_GROUND = 0.92;
const STEP_UP_COLLIDE = 0.65;
const WALL_THICK = 0.24;

// Keep references to data imports available for world loot tier hints
const LAKE = POIS.find((p) => p.id === "lootlake");
const _WORLD_DATA_CHECK = { WEAPONS, HEALS, RARITIES, AMMO_CAPS };

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function makeNoiseTable(rng) {
  const tbl = new Float32Array(NOISE_N * NOISE_N);
  for (let i = 0; i < tbl.length; i++) tbl[i] = rng() * 2 - 1;
  return tbl;
}

function sampleNoise(tbl, x, z, scale) {
  const fx = x / scale;
  const fz = z / scale;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const sx = tx * tx * (3 - 2 * tx);
  const sz = tz * tz * (3 - 2 * tz);
  const x0 = ((ix % NOISE_N) + NOISE_N) % NOISE_N;
  const z0 = ((iz % NOISE_N) + NOISE_N) % NOISE_N;
  const x1 = (x0 + 1) % NOISE_N;
  const z1 = (z0 + 1) % NOISE_N;
  const n00 = tbl[z0 * NOISE_N + x0];
  const n10 = tbl[z0 * NOISE_N + x1];
  const n01 = tbl[z1 * NOISE_N + x0];
  const n11 = tbl[z1 * NOISE_N + x1];
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sz;
}

function gridKey(cx, cz) {
  return (cx + 2048) * 4096 + (cz + 2048);
}

function insertGrid(map, minX, minZ, maxX, maxZ, item) {
  const x0 = Math.floor(minX / CELL);
  const x1 = Math.floor(maxX / CELL);
  const z0 = Math.floor(minZ / CELL);
  const z1 = Math.floor(maxZ / CELL);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cz = z0; cz <= z1; cz++) {
      const k = gridKey(cx, cz);
      let arr = map.get(k);
      if (!arr) { arr = []; map.set(k, arr); }
      arr.push(item);
    }
  }
}

function removeGrid(map, minX, minZ, maxX, maxZ, item) {
  const x0 = Math.floor(minX / CELL);
  const x1 = Math.floor(maxX / CELL);
  const z0 = Math.floor(minZ / CELL);
  const z1 = Math.floor(maxZ / CELL);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cz = z0; cz <= z1; cz++) {
      const k = gridKey(cx, cz);
      const arr = map.get(k);
      if (!arr) continue;
      const idx = arr.indexOf(item);
      if (idx !== -1) arr.splice(idx, 1);
    }
  }
}

function queryGrid(map, minX, minZ, maxX, maxZ, out, seen) {
  out.length = 0;
  seen.clear();
  const x0 = Math.floor(minX / CELL);
  const x1 = Math.floor(maxX / CELL);
  const z0 = Math.floor(minZ / CELL);
  const z1 = Math.floor(maxZ / CELL);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cz = z0; cz <= z1; cz++) {
      const arr = map.get(gridKey(cx, cz));
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        if (!seen.has(it)) { seen.add(it); out.push(it); }
      }
    }
  }
  return out;
}

const _qArr = [];
const _qSeen = new Set();

// ---------------------------------------------------------------------------
// Terrain & POI queries
// ---------------------------------------------------------------------------

export function terrainH(W, x, z) {
  const tbl = W._noise;
  // Rolling hills (3 octaves of smooth value noise)
  const n1 = sampleNoise(tbl, x + W._ox1, z + W._oz1, 210);
  const n2 = sampleNoise(tbl, x + W._ox2, z + W._oz2, 85);
  const n3 = sampleNoise(tbl, x + W._ox3, z + W._oz3, 36);
  let h = 19.5 + n1 * 12.5 + n2 * 5.2 + n3 * 1.4;

  // Gentle scenic ridges in outer hills
  const ridge = Math.max(0, 1 - Math.abs(n1) * 1.5);
  h += ridge * 4.0;

  // Named mountains, ridges and rolling hills (mapgen.js)
  h += featureAdd(x, z);

  // Flatten pads gently around each non-lake POI
  for (let i = 0; i < POIS.length; i++) {
    const poi = POIS[i];
    if (poi.id === "lootlake") continue;
    const rOut = poi.r * 1.18, pdx = x - poi.x, pdz = z - poi.z;
    if (pdx * pdx + pdz * pdz < rOut * rOut) {
      const d = Math.sqrt(pdx * pdx + pdz * pdz);
      const rIn = poi.r * (poi.core || 0.62);
      const t = smoothstep(rIn, rOut, d);
      h = lerp(poi.baseH, h, t);
    }
  }
  // Gherkin Bayou pools (before the pads, so every stilt-house islet stays dry)
  h = bayouCarve(x, z, h);
  // Landmark pads + the stepped quarry pit
  h = padsApply(W, x, z, h);

  // Carved turquoise lake basin at the lake POI with a raised central islet (y ~ 4.5)
  const ld = dist2D(x, z, LAKE.x, LAKE.z);
  if (ld < 128) {
    const lw = sampleNoise(tbl, x + 71, z - 53, 42) * 7.5;
    const ldEff = ld + lw;
    if (ldEff < 118) {
      // Basin drops smoothly to ~ -2.2m depth inside r < 82
      const shoreT = smoothstep(76, 115, ldEff);
      const basinH = lerp(-2.2, h, shoreT);
      // Raised central islet with flat top at y ~ 4.5
      if (ld < 34) {
        const islT = smoothstep(18, 32, ld);
        h = lerp(4.5, basinH, islT);
      } else {
        h = basinH;
      }
    }
  }

  // Two rivers leave the crater lake for the sea: carved valley, flood plain, banks
  h = riverCarve(W, x, z, h);

  // Island coastline: wide sandy beaches on some sectors, sheer cliffs on others
  const r = Math.hypot(x, z);
  const coastWob = sampleNoise(tbl, x - 37, z + 91, 140) * 22;
  const rEff = r + coastWob;
  if (rEff > 520) {
    const cl = smoothstep(0.05, 0.4, sampleNoise(tbl, (x / r) * 150 + 211, (z / r) * 150 - 77, 95)) * (1 - coveMask(x, z));
    // beach profile: drop to a sandy shelf, then ease into the water
    let hb = lerp(h, 2.6, smoothstep(555, 590, rEff));
    hb = lerp(hb, SEA - 0.15, smoothstep(590, 628, rEff));
    if (cl > 0.01) {
      const hc = lerp(h, SEA - 6, smoothstep(597, 607, rEff));
      h = lerp(hb, hc, cl);
    } else h = hb;
    if (rEff > 628) h = lerp(h, SEA - 11.5, smoothstep(628, 710, rEff));
  }

  return h;
}

export function poiAt(x, z) {
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < POIS.length; i++) {
    const poi = POIS[i];
    const d = dist2D(x, z, poi.x, poi.z);
    if (d <= poi.r && d < bestD) {
      bestD = d;
      best = poi;
    }
  }
  return best;
}

export function surfaceAt(W, x, z) {
  const h = terrainH(W, x, z);
  const rk = roadKindAt(W, x, z);
  if (rk === 1) return "asphalt";
  if (rk === 2 && h > SEA + 0.05) return "dirt";
  if (h < SEA + 0.05) return "water";
  const poi = poiAt(x, z);
  if (poi) {
    const d = dist2D(x, z, poi.x, poi.z);
    if (poi.id === "lootlake" && d < 24) return "grass";
    if ((poi.id === "tilted" || poi.id === "retail") && d < poi.r * 0.72) {
      return "asphalt";
    }
    if ((poi.id === "fatal" || poi.id === "dusty") && d < poi.r * 0.75) return "dirt";
  }
  if (h < SEA + 2.4) return "sand";
  if (h > 32) return "rock";
  return "grass";
}

// ---------------------------------------------------------------------------
// Dynamic Build geometry helpers
// ---------------------------------------------------------------------------

export function buildKey(gx, gy, gz, piece, rot = 0) {
  let r = ((rot | 0) % 4 + 4) % 4;
  if (piece === "wall") {
    if (r === 2) { gz += 1; r = 0; }
    else if (r === 3) { gx += 1; r = 1; }
    return `${gx},${gy},${gz},wall,${r}`;
  }
  return `${gx},${gy},${gz},${piece},0`;
}

export const EDIT_NAMES = ["Solid", "Door", "Window", "Arch"];

function buildWallBoxes(b, out, modeOverride = null) {
  out.length = 0;
  const ht = WALL_THICK * 0.5;
  const y0 = b.y;
  const y1 = b.y + GRID_H;
  const mode = modeOverride != null ? modeOverride : b.editMode != null ? b.editMode : (b.editDoor ? 1 : 0);
  if (b.rot % 2 === 0) {
    // Runs along X at fixed Z = gz * GRID
    const x0 = b.gx * GRID;
    const x1 = x0 + GRID;
    const z0 = b.z - ht;
    const z1 = b.z + ht;
    const cx = (x0 + x1) * 0.5;
    if (mode === 0) {
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
    } else if (mode === 1) {
      // Central 1.4m wide x 2.4m tall walk-through doorway
      const dHalf = 0.7, dTop = y0 + 2.4;
      out.push({ minX: x0, maxX: cx - dHalf, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
      out.push({ minX: cx + dHalf, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
      out.push({ minX: cx - dHalf, maxX: cx + dHalf, minY: dTop, maxY: y1, minZ: z0, maxZ: z1 });
    } else if (mode === 2) {
      // Shoot-through central window opening (1.36m wide x 1.12m tall, sill at +1.12m)
      const wHalf = 0.68, wBot = y0 + 1.12, wTop = y0 + 2.24;
      out.push({ minX: x0, maxX: cx - wHalf, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
      out.push({ minX: cx + wHalf, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
      out.push({ minX: cx - wHalf, maxX: cx + wHalf, minY: y0, maxY: wBot, minZ: z0, maxZ: z1 });
      out.push({ minX: cx - wHalf, maxX: cx + wHalf, minY: wTop, maxY: y1, minZ: z0, maxZ: z1 });
    } else {
      // Wide open walk-through archway (2.56m wide x 2.62m tall)
      const aHalf = 1.28, aTop = y0 + 2.62;
      out.push({ minX: x0, maxX: cx - aHalf, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
      out.push({ minX: cx + aHalf, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
      out.push({ minX: cx - aHalf, maxX: cx + aHalf, minY: aTop, maxY: y1, minZ: z0, maxZ: z1 });
    }
  } else {
    // Runs along Z at fixed X = gx * GRID
    const z0 = b.gz * GRID;
    const z1 = z0 + GRID;
    const x0 = b.x - ht;
    const x1 = b.x + ht;
    const cz = (z0 + z1) * 0.5;
    if (mode === 0) {
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
    } else if (mode === 1) {
      const dHalf = 0.7, dTop = y0 + 2.4;
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: cz - dHalf });
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: cz + dHalf, maxZ: z1 });
      out.push({ minX: x0, maxX: x1, minY: dTop, maxY: y1, minZ: cz - dHalf, maxZ: cz + dHalf });
    } else if (mode === 2) {
      const wHalf = 0.68, wBot = y0 + 1.12, wTop = y0 + 2.24;
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: cz - wHalf });
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: cz + wHalf, maxZ: z1 });
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: wBot, minZ: cz - wHalf, maxZ: cz + wHalf });
      out.push({ minX: x0, maxX: x1, minY: wTop, maxY: y1, minZ: cz - wHalf, maxZ: cz + wHalf });
    } else {
      const aHalf = 1.28, aTop = y0 + 2.62;
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: cz - aHalf });
      out.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: cz + aHalf, maxZ: z1 });
      out.push({ minX: x0, maxX: x1, minY: aTop, maxY: y1, minZ: cz - aHalf, maxZ: cz + aHalf });
    }
  }
  return out;
}

function rampHeightAt(b, x, z) {
  const x0 = b.gx * GRID;
  const z0 = b.gz * GRID;
  const u = clamp((x - x0) / GRID, 0, 1);
  const v = clamp((z - z0) / GRID, 0, 1);
  let t = 0;
  // rot 0: slopes up toward -Z; 1: toward -X; 2: toward +Z; 3: toward +X
  if (b.rot === 0) t = 1 - v;
  else if (b.rot === 1) t = 1 - u;
  else if (b.rot === 2) t = v;
  else t = u;
  return b.y + t * GRID_H + 0.12;
}

function coneHeightAt(b, x, z) {
  const dx = Math.abs((x - b.x) / (GRID * 0.5));
  const dz = Math.abs((z - b.z) / (GRID * 0.5));
  const f = Math.max(0, 1 - Math.max(dx, dz));
  return b.y + f * (GRID_H * 0.55) + 0.1;
}

function buildBounds(b) {
  if (b.piece === "wall") {
    if (b.rot % 2 === 0) {
      return {
        minX: b.gx * GRID, maxX: (b.gx + 1) * GRID,
        minZ: b.z - WALL_THICK, maxZ: b.z + WALL_THICK
      };
    }
    return {
      minX: b.x - WALL_THICK, maxX: b.x + WALL_THICK,
      minZ: b.gz * GRID, maxZ: (b.gz + 1) * GRID
    };
  }
  return {
    minX: b.gx * GRID, maxX: (b.gx + 1) * GRID,
    minZ: b.gz * GRID, maxZ: (b.gz + 1) * GRID
  };
}

export function computeBuildSlot(p, piece = "wall", rot = 0, gyOff = 0) {
  const yaw = p.yaw || 0;
  const pitch = p.pitch || 0;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);

  // Facing quadrant: 0=-Z, 1=-X, 2=+Z, 3=+X
  const facingRot = (((Math.round(yaw / (Math.PI / 2))) % 4) + 4) % 4;
  const finalRot = (((facingRot + (rot | 0)) % 4) + 4) % 4;

  // Vertical snapping aligned to GRID_H with generous step-up so ramps start cleanly at feet
  let gy = Math.floor((p.y + 0.65) / GRID_H) + (gyOff | 0);
  if (pitch > 0.48) gy += 1;
  else if (pitch < -0.68 && piece === "floor") gy = Math.floor((p.y + 0.25) / GRID_H) + (gyOff | 0);

  let gx, gz, x, y, z, outRot = finalRot;
  y = gy * GRID_H;

  if (piece === "wall") {
    if (finalRot % 2 === 0) {
      // Runs along X at fixed Z edge
      const tx = p.x + fx * 2.8;
      gx = Math.floor(tx / GRID);
      gz = Math.round((p.z + fz * 2.4) / GRID);
      outRot = 0;
      x = (gx + 0.5) * GRID;
      z = gz * GRID;
    } else {
      // Runs along Z at fixed X edge
      const tz = p.z + fz * 2.8;
      gz = Math.floor(tz / GRID);
      gx = Math.round((p.x + fx * 2.4) / GRID);
      outRot = 1;
      x = gx * GRID;
      z = (gz + 0.5) * GRID;
    }
  } else {
    let dist = 3.0;
    if (piece === "floor") dist = pitch < -0.5 ? 1.4 : 2.8;
    else if (piece === "ramp") dist = 3.0;
    else if (piece === "cone") dist = 2.8;
    const tx = p.x + fx * dist;
    const tz = p.z + fz * dist;
    gx = Math.floor(tx / GRID);
    gz = Math.floor(tz / GRID);
    x = (gx + 0.5) * GRID;
    z = (gz + 0.5) * GRID;
    if (piece === "floor" || piece === "cone") outRot = 0;
  }

  const key = buildKey(gx, gy, gz, piece, outRot);
  return { gx, gy, gz, piece, rot: outRot, x, y, z, key };
}

export function placeBuild(W, p, piece = "wall", rot = 0, slotOverride = null) {
  const slot = slotOverride || computeBuildSlot(p, piece, rot);
  if (W.builds.has(slot.key)) return null;
  if (Math.abs(slot.x) > HALF - 12 || Math.abs(slot.z) > HALF - 12) return null;
  if (slot.y < SEA - 4 || slot.y > 200) return null;

  const matId = MATS[p.mat] ? p.mat : "wood";
  const spec = MATS[matId];
  const b = {
    id: W._bid++,
    key: slot.key,
    piece: slot.piece,
    mat: matId,
    gx: slot.gx,
    gy: slot.gy,
    gz: slot.gz,
    rot: slot.rot,
    x: slot.x,
    y: slot.y,
    z: slot.z,
    hp: spec.startHp,
    maxHp: spec.hp,
    buildRate: spec.buildRate,
    ownerId: p.id,
    editMode: 0,
    editDoor: false,
    version: 1,
    hitT: 0
  };
  W.builds.set(b.key, b);
  const bb = buildBounds(b);
  insertGrid(W._buildGrid, bb.minX - 0.5, bb.minZ - 0.5, bb.maxX + 0.5, bb.maxZ + 0.5, b);
  W.version++;
  return b;
}

export function damageBuild(W, b, dmg) {
  if (!b || b.hp <= 0) return false;
  b.hp -= dmg;
  b.hitT = 0.16;
  if (b.hp <= 0) {
    b.hp = 0;
    W.builds.delete(b.key);
    const bb = buildBounds(b);
    removeGrid(W._buildGrid, bb.minX - 0.5, bb.minZ - 0.5, bb.maxX + 0.5, bb.maxZ + 0.5, b);
    W.version++;
    return true;
  }
  return false;
}

export function editBuildWall(W, b, mode = null) {
  if (!b || b.piece !== "wall" || b.hp <= 0) return false;
  const cur = b.editMode != null ? b.editMode : (b.editDoor ? 1 : 0);
  b.editMode = mode != null ? (((mode | 0) % 4) + 4) % 4 : (cur + 1) % 4;
  b.editDoor = b.editMode === 1;
  b.version++;
  W.version++;
  return true;
}

// ---------------------------------------------------------------------------
// Ground height, Collision & Raycasting
// ---------------------------------------------------------------------------

export function groundAt(W, x, z, py = 1e6) {
  let best = terrainH(W, x, z);
  const maxReach = py + STEP_UP_GROUND;

  // Building box colliders
  const boxes = queryGrid(W._boxGrid, x - 0.5, z - 0.5, x + 0.5, z + 0.5, _qArr, _qSeen);
  for (let i = 0; i < boxes.length; i++) {
    const bx = boxes[i];
    if (x >= bx.minX - 0.04 && x <= bx.maxX + 0.04 && z >= bx.minZ - 0.04 && z <= bx.maxZ + 0.04) {
      if (bx.maxY <= maxReach && bx.maxY > best) {
        best = bx.maxY;
      }
    }
  }

  // Dynamic builds (floors, ramps, cones, wall tops)
  const builds = queryGrid(W._buildGrid, x - 0.5, z - 0.5, x + 0.5, z + 0.5, _qArr, _qSeen);
  for (let i = 0; i < builds.length; i++) {
    const b = builds[i];
    if (b.hp <= 0) continue;
    const x0 = b.gx * GRID;
    const x1 = x0 + GRID;
    const z0 = b.gz * GRID;
    const z1 = z0 + GRID;

    if (b.piece === "floor") {
      if (x >= x0 - 0.04 && x <= x1 + 0.04 && z >= z0 - 0.04 && z <= z1 + 0.04) {
        const top = b.y + 0.2;
        if (top <= maxReach && top > best) best = top;
      }
    } else if (b.piece === "ramp") {
      if (x >= x0 - 0.08 && x <= x1 + 0.08 && z >= z0 - 0.08 && z <= z1 + 0.08) {
        const ry = rampHeightAt(b, x, z);
        if (ry <= py + 1.15 && ry > best) best = ry;
      }
    } else if (b.piece === "cone") {
      if (x >= x0 - 0.04 && x <= x1 + 0.04 && z >= z0 - 0.04 && z <= z1 + 0.04) {
        const cy = coneHeightAt(b, x, z);
        if (cy <= py + 1.0 && cy > best) best = cy;
      }
    } else if (b.piece === "wall") {
      const bb = buildBounds(b);
      if (x >= bb.minX && x <= bb.maxX && z >= bb.minZ && z <= bb.maxZ) {
        const top = b.y + GRID_H;
        if (top <= maxReach && top > best) best = top;
      }
    }
  }

  return best;
}

function pushOutBoxXZ(pos, rad, minX, maxX, minZ, maxZ) {
  const cx = clamp(pos.x, minX, maxX);
  const cz = clamp(pos.z, minZ, maxZ);
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rad * rad) return false;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    const push = rad - d;
    pos.x += (dx / d) * push;
    pos.z += (dz / d) * push;
  } else {
    // Center is inside box: push out along nearest edge
    const dl = pos.x - minX;
    const dr = maxX - pos.x;
    const dt = pos.z - minZ;
    const db = maxZ - pos.z;
    const m = Math.min(dl, dr, dt, db);
    if (m === dl) pos.x = minX - rad;
    else if (m === dr) pos.x = maxX + rad;
    else if (m === dt) pos.z = minZ - rad;
    else pos.z = maxZ + rad;
  }
  return true;
}

const _wallBoxes = [];

export function collideWorld(W, pos, rad = 0.38, h = 1.8) {
  let hit = false;
  for (let iter = 0; iter < 2; iter++) {
    const py0 = pos.y;
    const py1 = pos.y + h;

    // 1. Building box colliders
    const boxes = queryGrid(W._boxGrid, pos.x - rad - 1, pos.z - rad - 1, pos.x + rad + 1, pos.z + rad + 1, _qArr, _qSeen);
    for (let i = 0; i < boxes.length; i++) {
      const bx = boxes[i];
      if (bx.maxY <= py0 + STEP_UP_COLLIDE || bx.minY >= py1 - 0.05) continue;
      if (pushOutBoxXZ(pos, rad, bx.minX, bx.maxX, bx.minZ, bx.maxZ)) hit = true;
    }

    // 2. Living harvestable props
    const props = queryGrid(W._propGrid, pos.x - rad - 2.5, pos.z - rad - 2.5, pos.x + rad + 2.5, pos.z + rad + 2.5, _qArr, _qSeen);
    for (let i = 0; i < props.length; i++) {
      const pr = props[i];
      if (pr.destroyed) continue;
      if (py0 >= pr.y + pr.h - 0.1 || py1 <= pr.y + 0.1) continue;
      const dx = pos.x - pr.x;
      const dz = pos.z - pr.z;
      const minD = rad + pr.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2) || 0.001;
        const push = minD - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
        hit = true;
      }
    }

    // 3. Dynamic builds (walls honoring editDoor doorway gap, floors)
    const builds = queryGrid(W._buildGrid, pos.x - rad - 1, pos.z - rad - 1, pos.x + rad + 1, pos.z + rad + 1, _qArr, _qSeen);
    for (let i = 0; i < builds.length; i++) {
      const b = builds[i];
      if (b.hp <= 0) continue;
      if (b.piece === "wall") {
        buildWallBoxes(b, _wallBoxes);
        for (let j = 0; j < _wallBoxes.length; j++) {
          const wb = _wallBoxes[j];
          if (wb.maxY <= py0 + STEP_UP_COLLIDE || wb.minY >= py1 - 0.05) continue;
          if (pushOutBoxXZ(pos, rad, wb.minX, wb.maxX, wb.minZ, wb.maxZ)) hit = true;
        }
      } else if (b.piece === "floor") {
        const minY = b.y;
        const maxY = b.y + 0.2;
        if (maxY <= py0 + STEP_UP_COLLIDE || minY >= py1 - 0.05) continue;
        if (pushOutBoxXZ(pos, rad, b.gx * GRID, (b.gx + 1) * GRID, b.gz * GRID, (b.gz + 1) * GRID)) hit = true;
      }
      // Ramps & cones are smoothly walkable via groundAt without horizontal snagging
    }
  }
  return hit;
}

function rayRamp(ox, oy, oz, dx, dy, dz, b, maxT) {
  // Plane for ramp: y - b.y = t(x,z) * GRID_H
  const x0 = b.gx * GRID;
  const x1 = x0 + GRID;
  const z0 = b.gz * GRID;
  const z1 = z0 + GRID;
  const s = GRID_H / GRID;
  let nx = 0, ny = 1, nz = 0, dPlane = 0;
  if (b.rot === 0) {
    // y = b.y + GRID_H - s*(z - z0)  =>  y + s*z = b.y + GRID_H + s*z0
    nz = s; dPlane = b.y + GRID_H + s * z0;
  } else if (b.rot === 1) {
    // y = b.y + GRID_H - s*(x - x0)  =>  y + s*x = b.y + GRID_H + s*x0
    nx = s; dPlane = b.y + GRID_H + s * x0;
  } else if (b.rot === 2) {
    // y = b.y + s*(z - z0)  =>  y - s*z = b.y - s*z0
    nz = -s; dPlane = b.y - s * z0;
  } else {
    // y = b.y + s*(x - x0)  =>  y - s*x = b.y - s*x0
    nx = -s; dPlane = b.y - s * x0;
  }
  const denom = nx * dx + ny * dy + nz * dz;
  if (Math.abs(denom) < 1e-6) return null;
  const t = (dPlane - (nx * ox + ny * oy + nz * oz)) / denom;
  if (t < 0 || t > maxT) return null;
  const hx = ox + dx * t;
  const hz = oz + dz * t;
  if (hx < x0 - 0.02 || hx > x1 + 0.02 || hz < z0 - 0.02 || hz > z1 + 0.02) return null;
  const nLen = Math.hypot(nx, ny, nz);
  const flip = denom > 0 ? -1 : 1;
  return { t, nx: (nx / nLen) * flip, ny: (ny / nLen) * flip, nz: (nz / nLen) * flip };
}

function rayCone(ox, oy, oz, dx, dy, dz, b, maxT) {
  const half = GRID * 0.5;
  const peak = GRID_H * 0.55;
  const x0 = b.gx * GRID, x1 = x0 + GRID;
  const z0 = b.gz * GRID, z1 = z0 + GRID;
  // Quick AABB reject
  const aabb = { minX: x0, maxX: x1, minY: b.y, maxY: b.y + peak + 0.1, minZ: z0, maxZ: z1 };
  const rough = rayBox(ox, oy, oz, dx, dy, dz, aabb, maxT);
  if (!rough) return null;
  // 4 sloped pyramid faces
  const s = peak / half;
  const faces = [
    { nx: 0, ny: 1, nz: s,  d: b.y + peak + s * b.z, test: (hx, hz) => (hz - b.z) >= Math.abs(hx - b.x) - 0.02 },
    { nx: 0, ny: 1, nz: -s, d: b.y + peak - s * b.z, test: (hx, hz) => (b.z - hz) >= Math.abs(hx - b.x) - 0.02 },
    { nx: s, ny: 1, nz: 0,  d: b.y + peak + s * b.x, test: (hx, hz) => (hx - b.x) >= Math.abs(hz - b.z) - 0.02 },
    { nx: -s, ny: 1, nz: 0, d: b.y + peak - s * b.x, test: (hx, hz) => (b.x - hx) >= Math.abs(hz - b.z) - 0.02 }
  ];
  let best = null;
  for (let i = 0; i < 4; i++) {
    const f = faces[i];
    const denom = f.nx * dx + f.ny * dy + f.nz * dz;
    if (Math.abs(denom) < 1e-6) continue;
    const t = (f.d - (f.nx * ox + f.ny * oy + f.nz * oz)) / denom;
    if (t < 0 || t > (best ? best.t : maxT)) continue;
    const hx = ox + dx * t;
    const hz = oz + dz * t;
    if (hx < x0 - 0.02 || hx > x1 + 0.02 || hz < z0 - 0.02 || hz > z1 + 0.02) continue;
    if (!f.test(hx, hz)) continue;
    const nLen = Math.hypot(f.nx, f.ny, f.nz);
    const flip = denom > 0 ? -1 : 1;
    best = { t, nx: (f.nx / nLen) * flip, ny: (f.ny / nLen) * flip, nz: (f.nz / nLen) * flip };
  }
  return best;
}

function collectAlongRay(map, ox, oz, dx, dz, maxD, out, seen) {
  out.length = 0;
  seen.clear();
  const hLen = Math.hypot(dx, dz);
  if (hLen < 1e-6) {
    const arr = map.get(gridKey(Math.floor(ox / CELL), Math.floor(oz / CELL)));
    if (arr) for (let i = 0; i < arr.length; i++) out.push(arr[i]);
    return out;
  }
  const ex = ox + dx * maxD;
  const ez = oz + dz * maxD;
  // Walk cells along 2D ray with simple DDA
  let cx = Math.floor(ox / CELL);
  let cz = Math.floor(oz / CELL);
  const endCx = Math.floor(ex / CELL);
  const endCz = Math.floor(ez / CELL);
  const stepX = dx >= 0 ? 1 : -1;
  const stepZ = dz >= 0 ? 1 : -1;
  const tDeltaX = Math.abs(dx) > 1e-8 ? Math.abs(CELL / dx) : 1e9;
  const tDeltaZ = Math.abs(dz) > 1e-8 ? Math.abs(CELL / dz) : 1e9;
  const nextX = stepX > 0 ? (cx + 1) * CELL : cx * CELL;
  const nextZ = stepZ > 0 ? (cz + 1) * CELL : cz * CELL;
  let tMaxX = Math.abs(dx) > 1e-8 ? (nextX - ox) / dx : 1e9;
  let tMaxZ = Math.abs(dz) > 1e-8 ? (nextZ - oz) / dz : 1e9;

  const maxSteps = Math.ceil((maxD / CELL) * 2.5) + 4;
  for (let s = 0; s < maxSteps; s++) {
    const arr = map.get(gridKey(cx, cz));
    if (arr) {
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        if (!seen.has(it)) { seen.add(it); out.push(it); }
      }
    }
    if (cx === endCx && cz === endCz) break;
    if (tMaxX < tMaxZ) {
      if (tMaxX > maxD) break;
      tMaxX += tDeltaX;
      cx += stepX;
    } else {
      if (tMaxZ > maxD) break;
      tMaxZ += tDeltaZ;
      cz += stepZ;
    }
  }
  return out;
}

const _rayArr = [];
const _raySeen = new Set();

export function raycastWorld(W, ox, oy, oz, dx, dy, dz, maxD = 300, opts = {}) {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-8) return null;
  dx /= len; dy /= len; dz /= len;

  let best = null;
  let bestD = maxD;
  const onlyBuilds = !!opts.onlyBuilds;

  // 1. Dynamic Builds
  if (!opts.ignoreBuilds && W.builds.size > 0) {
    const builds = collectAlongRay(W._buildGrid, ox, oz, dx, dz, bestD, _rayArr, _raySeen);
    for (let i = 0; i < builds.length; i++) {
      const b = builds[i];
      if (b.hp <= 0) continue;
      if (b.piece === "wall") {
        // opts.solidWalls: treat edited walls as whole panels (edit / repair targeting through a door or window)
        buildWallBoxes(b, _wallBoxes, opts.solidWalls ? 0 : null);
        for (let j = 0; j < _wallBoxes.length; j++) {
          const hit = rayBox(ox, oy, oz, dx, dy, dz, _wallBoxes[j], bestD);
          if (hit && hit.t < bestD) {
            bestD = hit.t;
            best = {
              dist: hit.t, x: ox + dx * hit.t, y: oy + dy * hit.t, z: oz + dz * hit.t,
              nx: hit.nx, ny: hit.ny, nz: hit.nz, kind: "build", build: b
            };
          }
        }
      } else if (b.piece === "floor") {
        const fb = {
          minX: b.gx * GRID, maxX: (b.gx + 1) * GRID,
          minY: b.y, maxY: b.y + 0.22,
          minZ: b.gz * GRID, maxZ: (b.gz + 1) * GRID
        };
        const hit = rayBox(ox, oy, oz, dx, dy, dz, fb, bestD);
        if (hit && hit.t < bestD) {
          bestD = hit.t;
          best = {
            dist: hit.t, x: ox + dx * hit.t, y: oy + dy * hit.t, z: oz + dz * hit.t,
            nx: hit.nx, ny: hit.ny, nz: hit.nz, kind: "build", build: b
          };
        }
      } else if (b.piece === "ramp") {
        const hit = rayRamp(ox, oy, oz, dx, dy, dz, b, bestD);
        if (hit && hit.t < bestD) {
          bestD = hit.t;
          best = {
            dist: hit.t, x: ox + dx * hit.t, y: oy + dy * hit.t, z: oz + dz * hit.t,
            nx: hit.nx, ny: hit.ny, nz: hit.nz, kind: "build", build: b
          };
        }
      } else if (b.piece === "cone") {
        const hit = rayCone(ox, oy, oz, dx, dy, dz, b, bestD);
        if (hit && hit.t < bestD) {
          bestD = hit.t;
          best = {
            dist: hit.t, x: ox + dx * hit.t, y: oy + dy * hit.t, z: oz + dz * hit.t,
            nx: hit.nx, ny: hit.ny, nz: hit.nz, kind: "build", build: b
          };
        }
      }
    }
  }

  if (onlyBuilds) return best;

  // 2. Building boxes
  if (!opts.ignoreBoxes) {
    const boxes = collectAlongRay(W._boxGrid, ox, oz, dx, dz, bestD, _rayArr, _raySeen);
    for (let i = 0; i < boxes.length; i++) {
      const bx = boxes[i];
      const hit = rayBox(ox, oy, oz, dx, dy, dz, bx, bestD);
      if (hit && hit.t < bestD) {
        bestD = hit.t;
        best = {
          dist: hit.t, x: ox + dx * hit.t, y: oy + dy * hit.t, z: oz + dz * hit.t,
          nx: hit.nx, ny: hit.ny, nz: hit.nz, kind: "box", box: bx
        };
      }
    }
  }

  // 3. Harvestable props
  if (!opts.ignoreProps) {
    const props = collectAlongRay(W._propGrid, ox, oz, dx, dz, bestD, _rayArr, _raySeen);
    for (let i = 0; i < props.length; i++) {
      const pr = props[i];
      if (pr.destroyed) continue;
      const pb = {
        minX: pr.x - pr.r, maxX: pr.x + pr.r,
        minY: pr.y, maxY: pr.y + pr.h,
        minZ: pr.z - pr.r, maxZ: pr.z + pr.r
      };
      const hit = rayBox(ox, oy, oz, dx, dy, dz, pb, bestD);
      if (hit && hit.t < bestD) {
        bestD = hit.t;
        best = {
          dist: hit.t, x: ox + dx * hit.t, y: oy + dy * hit.t, z: oz + dz * hit.t,
          nx: hit.nx, ny: hit.ny, nz: hit.nz, kind: "prop", prop: pr
        };
      }
      // Also test tree foliage crown sphere for responsive wood harvesting / shot blocking
      if (pr.kind === "pine" || pr.kind === "oak") {
        const cy = pr.y + pr.h * 0.72;
        const cr = pr.r * 2.4;
        const st = raySphere(ox, oy, oz, dx, dy, dz, pr.x, cy, pr.z, cr, bestD);
        if (st !== null && st < bestD) {
          bestD = st;
          const hx = ox + dx * st, hy = oy + dy * st, hz = oz + dz * st;
          const nl = Math.hypot(hx - pr.x, hy - cy, hz - pr.z) || 1;
          best = {
            dist: st, x: hx, y: hy, z: hz,
            nx: (hx - pr.x) / nl, ny: (hy - cy) / nl, nz: (hz - pr.z) / nl,
            kind: "prop", prop: pr
          };
        }
      }
    }
  }

  // 4. Terrain raymarch + binary refinement
  if (!opts.ignoreTerrain) {
    let prevT = 0;
    let prevAbove = oy - terrainH(W, ox, oz);
    if (prevAbove <= 0) {
      return { dist: 0, x: ox, y: oy, z: oz, nx: 0, ny: 1, nz: 0, kind: "terrain" };
    }
    let t = 0;
    while (t < bestD) {
      const step = t < 18 ? 0.65 : t < 75 ? 1.5 : 3.2;
      t = Math.min(bestD, t + step);
      const px = ox + dx * t;
      const py = oy + dy * t;
      const pz = oz + dz * t;
      const th = terrainH(W, px, pz);
      if (py <= th) {
        let lo = prevT;
        let hi = t;
        for (let k = 0; k < 6; k++) {
          const mid = (lo + hi) * 0.5;
          const mx = ox + dx * mid;
          const my = oy + dy * mid;
          const mz = oz + dz * mid;
          if (my <= terrainH(W, mx, mz)) hi = mid;
          else lo = mid;
        }
        const ht = hi;
        if (ht < bestD) {
          bestD = ht;
          const hx = ox + dx * ht;
          const hy = oy + dy * ht;
          const hz = oz + dz * ht;
          const eps = 0.6;
          const hx1 = terrainH(W, hx + eps, hz) - terrainH(W, hx - eps, hz);
          const hz1 = terrainH(W, hx, hz + eps) - terrainH(W, hx, hz - eps);
          const nl = Math.hypot(-hx1, 2 * eps, -hz1) || 1;
          best = {
            dist: ht, x: hx, y: hy, z: hz,
            nx: -hx1 / nl, ny: (2 * eps) / nl, nz: -hz1 / nl,
            kind: "terrain"
          };
        }
        break;
      }
      prevT = t;
    }
  }

  return best;
}

// ---------------------------------------------------------------------------
// World Building (Enterable POI Buildings, Props, Chests, Golden Jars, Loot, Pads)
// ---------------------------------------------------------------------------

function addBox(W, minX, minY, minZ, maxX, maxY, maxZ, surf, bldId, extra = null) {
  if (maxX <= minX || maxY <= minY || maxZ <= minZ) return null;
  const bx = {
    minX, maxX, minY, maxY, minZ, maxZ,
    x: (minX + maxX) * 0.5,
    y: minY,
    z: (minZ + maxZ) * 0.5,
    hw: (maxX - minX) * 0.5,
    hh: (maxY - minY) * 0.5,
    hd: (maxZ - minZ) * 0.5,
    h: maxY - minY,
    surf,
    bldId
  };
  if (extra) Object.assign(bx, extra);
  W.boxes.push(bx);
  insertGrid(W._boxGrid, minX, minZ, maxX, maxZ, bx);
  return bx;
}

// Build an enterable axis-aligned multi-story building with front & back doorways,
// floor slabs, interior stairways for multi-story floors, and roof!
function addBuilding(W, spec) {
  const {
    poiId, kind, x, z, w, d, floors = 1,
    color = "#cbd5e1", roofColor = "#475569", accentColor = "#38bdf8",
    yaw = 0, surf = "concrete", floorH = GRID_H, doorW = 2.4, openHangar = false
  } = spec;

  const baseY = spec.y != null ? spec.y : terrainH(W, x, z);
  const totalH = floors * floorH;
  const id = W.buildings.length + 1;
  const bld = {
    id, poiId, kind, x, y: baseY, z, w, d, h: totalH, floors,
    color, roofColor, accentColor, yaw, chests: spec.chests, lm: !!spec.lm, hangar: !!openHangar
  };
  W.buildings.push(bld);

  const hw = w * 0.5;
  const hd = d * 0.5;
  const x0 = x - hw, x1 = x + hw;
  const z0 = z - hd, z1 = z + hd;
  const wt = 0.34; // wall thickness
  const slabT = 0.24;
  const doorH = Math.min(openHangar ? floorH - 0.6 : 2.7, floorH - 0.45);
  const dw = openHangar ? Math.min(w * 0.62, 6.2) : Math.min(doorW, Math.min(w, d) * 0.42);
  const doorAlongZ = Math.abs(Math.cos(yaw)) >= 0.5; // yaw 0 or PI -> doors on north/south (Z) walls

  // Helper to emit a wall with an optional central doorway
  const emitWallX = (wz, yBot, yTop, hasDoor) => {
    const wz0 = wz - wt * 0.5;
    const wz1 = wz + wt * 0.5;
    if (!hasDoor) {
      addBox(W, x0, yBot, wz0, x1, yTop, wz1, surf, id, { part: "wall", color });
      return;
    }
    const leftX1 = x - dw * 0.5;
    const rightX0 = x + dw * 0.5;
    addBox(W, x0, yBot, wz0, leftX1, yTop, wz1, surf, id, { part: "wall", color });
    addBox(W, rightX0, yBot, wz0, x1, yTop, wz1, surf, id, { part: "wall", color });
    if (yBot + doorH < yTop - 0.1) {
      addBox(W, leftX1, yBot + doorH, wz0, rightX0, yTop, wz1, surf, id, { part: "wall", color: accentColor });
    }
  };

  const emitWallZ = (wx, yBot, yTop, hasDoor) => {
    const wx0 = wx - wt * 0.5;
    const wx1 = wx + wt * 0.5;
    if (!hasDoor) {
      addBox(W, wx0, yBot, z0, wx1, yTop, z1, surf, id, { part: "wall", color });
      return;
    }
    const backZ1 = z - dw * 0.5;
    const frontZ0 = z + dw * 0.5;
    addBox(W, wx0, yBot, z0, wx1, yTop, backZ1, surf, id, { part: "wall", color });
    addBox(W, wx0, yBot, frontZ0, wx1, yTop, z1, surf, id, { part: "wall", color });
    if (yBot + doorH < yTop - 0.1) {
      addBox(W, wx0, yBot + doorH, backZ1, wx1, yTop, frontZ0, surf, id, { part: "wall", color: accentColor });
    }
  };

  // Stairwell footprint tucked cleanly along interior right side (clear of central doorways!)
  const stairW = 1.9;
  const stairRun = Math.min(4.2, d - 2.6);
  // 3+ storeys: consecutive flights use two side-by-side lanes (a stacked switchback in one lane
  // leaves no headroom, so the lower flight could not be walked).
  const stX0 = x1 - wt - stairW * (floors > 2 ? 2 : 1) - 0.15;
  const stX1 = x1 - wt - 0.15;
  const stZ0 = z - stairRun * 0.5;
  const stZ1 = z + stairRun * 0.5;

  for (let fl = 0; fl < floors; fl++) {
    const yBot = baseY + fl * floorH;
    const yTop = yBot + floorH;

    // Floor slab
    if (fl === 0) {
      // Ground floor slab covers whole interior
      addBox(W, x0, baseY - 0.15, z0, x1, baseY + slabT, z1, surf, id, { part: "floor", color: "#94a3b8" });
    } else {
      // Upper floor slab with open stairwell cutout along right side so players walk right up!
      // Left main deck
      addBox(W, x0 + wt * 0.5, yBot, z0 + wt * 0.5, stX0, yBot + slabT, z1 - wt * 0.5, surf, id, { part: "floor", color: "#94a3b8" });
      // Strip behind stairwell (north of stair)
      if (stZ0 > z0 + wt) {
        addBox(W, stX0, yBot, z0 + wt * 0.5, x1 - wt * 0.5, yBot + slabT, stZ0 - 0.25, surf, id, { part: "floor", color: "#94a3b8" });
      }
      // Strip in front of stairwell (south of stair)
      if (stZ1 < z1 - wt) {
        addBox(W, stX0, yBot, stZ1 + 0.25, x1 - wt * 0.5, yBot + slabT, z1 - wt * 0.5, surf, id, { part: "floor", color: "#94a3b8" });
      }
    }

    // Perimeter walls (ground floor has front & back doorways!)
    const groundDoors = fl === 0;
    emitWallX(z0 + wt * 0.5, yBot, yTop, groundDoors && doorAlongZ);
    emitWallX(z1 - wt * 0.5, yBot, yTop, groundDoors && doorAlongZ);
    emitWallZ(x0 + wt * 0.5, yBot, yTop, groundDoors && !doorAlongZ);
    emitWallZ(x1 - wt * 0.5, yBot, yTop, groundDoors && !doorAlongZ);

    // Interior stair steps connecting floor fl -> fl + 1
    if (fl < floors - 1 && stX0 > x0 + 2.2) {
      const steps = 9;
      const stepRise = floorH / steps; // 0.40m <= STEP_UP_COLLIDE (0.65m) -> smoothly walkable!
      const stepDepth = stairRun / steps;
      const goNegZ = fl % 2 === 0; // alternate flight direction per story
      for (let s = 0; s < steps; s++) {
        const sy1 = yBot + (s + 1) * stepRise;
        const sy0 = Math.max(yBot, sy1 - 0.35);
        const szA = goNegZ ? (stZ1 - (s + 1) * stepDepth) : (stZ0 + s * stepDepth);
        const szB = szA + stepDepth + 0.04;
        const lx0 = floors > 2 && fl % 2 === 1 ? stX0 : stX1 - stairW;
        addBox(W, lx0, sy0, szA, lx0 + stairW, sy1, szB, "wood", id, { part: "stair", color: "#a16207" });
      }
    }
  }

  // Roof slab (with slight parapet overhang)
  const roofY = baseY + totalH;
  addBox(W, x0 - 0.2, roofY, z0 - 0.2, x1 + 0.2, roofY + 0.32, z1 + 0.2, "roof", id, { part: "roof", color: roofColor });

  return bld;
}

function insideAnyBuilding(W, x, z, pad = 2.0) {
  for (let i = 0; i < W.buildings.length; i++) {
    const b = W.buildings[i];
    if (
      x >= b.x - b.w * 0.5 - pad && x <= b.x + b.w * 0.5 + pad &&
      z >= b.z - b.d * 0.5 - pad && z <= b.z + b.d * 0.5 + pad
    ) return true;
  }
  return false;
}

function addProp(W, rng, kind, mat, x, z, hp, yieldAmt, r, h, scale) {
  const y = terrainH(W, x, z);
  if (y < SEA + 0.3) return null;
  const a = rng() * Math.PI * 2;
  const pr = {
    id: W.props.length + 1,
    kind,
    mat,
    x, y, z,
    r: r * scale,
    h: h * scale,
    hp,
    maxHp: hp,
    yield: yieldAmt,
    destroyed: false,
    weakOff: {
      x: Math.cos(a) * (r * scale + 0.14),
      y: clamp(1.25, 0.7, h * scale * 0.65),
      z: Math.sin(a) * (r * scale + 0.14)
    },
    scale,
    hitT: 0
  };
  W.props.push(pr);
  insertGrid(W._propGrid, pr.x - pr.r - 1.5, pr.z - pr.r - 1.5, pr.x + pr.r + 1.5, pr.z + pr.r + 1.5, pr);
  return pr;
}

function addChest(W, poiId, x, y, z, yaw = 0) {
  const ch = {
    id: W.chests.length + 1,
    poiId,
    x, y, z,
    yaw,
    opened: false
  };
  W.chests.push(ch);
  return ch;
}

function addLootSpot(W, x, y, z, tier = 0) {
  W.lootSpots.push({ x, y, z, tier });
}

export function buildWorld(seed = 101) {
  const s = (seed >>> 0) || 101;
  const rng = mulberry32(s);

  const W = {
    seed: s,
    _noise: makeNoiseTable(rng),
    _ox1: rng() * 900,
    _oz1: rng() * 900,
    _ox2: rng() * 900,
    _oz2: rng() * 900,
    _ox3: rng() * 900,
    _oz3: rng() * 900,
    buildings: [],
    boxes: [],
    props: [],
    chests: [],
    llamas: [],
    lootSpots: [],
    launchPads: [],
    builds: new Map(),
    version: 1,
    _bid: 1,
    _pads: [],
    _quarry: null,
    roads: [], bridges: [], signs: [], rivers: [], deco: [], wires: [], paint: [], fields: [], landmarks: [],
    _boxGrid: new Map(),
    _propGrid: new Map(),
    _buildGrid: new Map()
  };

  buildRiverField(W);
  occInit(W);
  const rng2 = mulberry32((s ^ 0x5bd1e995) >>> 0);

  // -------------------------------------------------------------------------
  // 1. Build enterable buildings across ALL 9 POIs
  // -------------------------------------------------------------------------
  const poiById = Object.fromEntries(POIS.map((p) => [p.id, p]));

  // Highbrine Plaza — waterfront-style plaza: open paved square, market hall to the north,
  // mid-rises on three sides, bank & ferry office on the corners.
  {
    const p = poiById.tilted;
    const specs = [
      { kind: "market_hall",  dx: 0,   dz: -38, w: 26, d: 12, floors: 1, floorH: 4.8, color: "#fde68a", roofColor: "#0f766e", accentColor: "#14b8a6", yaw: 0, surf: "concrete", openHangar: true },
      { kind: "midrise_west", dx: -42, dz: 6,   w: 13, d: 13, floors: 3, color: "#64748b", roofColor: "#334155", accentColor: "#38bdf8", yaw: Math.PI / 2, surf: "concrete" },
      { kind: "midrise_east", dx: 42,  dz: -2,  w: 13, d: 13, floors: 4, color: "#d97706", roofColor: "#475569", accentColor: "#fef08a", yaw: Math.PI / 2, surf: "brick" },
      { kind: "midrise_south", dx: 6,  dz: 46,  w: 16, d: 12, floors: 3, color: "#94a3b8", roofColor: "#1e293b", accentColor: "#22c55e", yaw: 0, surf: "concrete" },
      { kind: "plaza_bank",   dx: -36, dz: -30, w: 10, d: 10, floors: 2, color: "#b4533c", roofColor: "#3f3f46", accentColor: "#facc15", yaw: 0, surf: "brick" },
      { kind: "ferry_office", dx: 36,  dz: -34, w: 10, d: 9,  floors: 2, color: "#e2e8f0", roofColor: "#1d4ed8", accentColor: "#38bdf8", yaw: 0, surf: "concrete" },
      { kind: "plaza_cafe",   dx: -26, dz: 36,  w: 9,  d: 8,  floors: 1, color: "#fb923c", roofColor: "#7c2d12", accentColor: "#fde047", yaw: 0, surf: "wood" }
    ];
    for (const sp of specs) {
      addBuilding(W, { poiId: p.id, x: p.x + sp.dx, z: p.z + sp.dz, ...sp });
    }
  }

  // Maple Hollow — suburban neighborhood ringing a central green
  {
    const p = poiById.pleasant;
    const houses = [
      { kind: "house_brick",  dx: -32, dz: -26, w: 11, d: 10, floors: 2, color: "#b91c1c", roofColor: "#451a03", accentColor: "#fef3c7", yaw: 0, surf: "brick" },
      { kind: "house_blue",   dx: 0,   dz: -34, w: 11, d: 10, floors: 2, color: "#3b82f6", roofColor: "#1e3a8a", accentColor: "#e2e8f0", yaw: 0, surf: "wood" },
      { kind: "house_yellow", dx: 32,  dz: -24, w: 10, d: 10, floors: 2, color: "#eab308", roofColor: "#713f12", accentColor: "#fef9c3", yaw: Math.PI / 2, surf: "wood" },
      { kind: "house_white",  dx: -34, dz: 24,  w: 11, d: 10, floors: 2, color: "#e2e8f0", roofColor: "#334155", accentColor: "#38bdf8", yaw: Math.PI / 2, surf: "wood" },
      { kind: "house_modern", dx: 4,   dz: 34,  w: 12, d: 10, floors: 2, color: "#94a3b8", roofColor: "#1e293b", accentColor: "#22c55e", yaw: 0, surf: "concrete" },
      { kind: "house_tan",    dx: 34,  dz: 22,  w: 10, d: 10, floors: 2, color: "#d6b88d", roofColor: "#78350f", accentColor: "#f59e0b", yaw: 0, surf: "wood" }
    ];
    for (const sp of houses) {
      addBuilding(W, { poiId: p.id, x: p.x + sp.dx, z: p.z + sp.dz, ...sp });
    }
  }

  // Glassmere Lake — lighthouse on the central islet, boathouse, lodge & fish shack on the shore
  {
    const p = poiById.lootlake;
    addBuilding(W, {
      poiId: p.id, kind: "lighthouse", x: p.x, z: p.z, y: 4.5, w: 7, d: 7, floors: 4,
      color: "#f8fafc", roofColor: "#b91c1c", accentColor: "#ef4444", yaw: 0, surf: "concrete"
    });
    addBuilding(W, {
      poiId: p.id, kind: "boathouse_w", x: p.x - 102, z: p.z - 6, w: 12, d: 14, floors: 1,
      color: "#64748b", roofColor: "#334155", accentColor: "#38bdf8", yaw: Math.PI / 2, surf: "metal", openHangar: true
    });
    addBuilding(W, {
      poiId: p.id, kind: "lodge_e", x: p.x + 104, z: p.z + 8, w: 12, d: 14, floors: 2,
      color: "#92400e", roofColor: "#475569", accentColor: "#f97316", yaw: Math.PI / 2, surf: "wood"
    });
    addBuilding(W, {
      poiId: p.id, kind: "fish_shack", x: p.x + 8, z: p.z + 100, w: 9, d: 8, floors: 1,
      color: "#0e7490", roofColor: "#164e63", accentColor: "#67e8f9", yaw: 0, surf: "wood"
    });
  }

  // Rustbelt Yard — rail yard: shipping containers in rows, locomotive shed, yard office, water tower
  {
    const p = poiById.dusty;
    const yard = [
      { kind: "container_a", dx: -34, dz: -22, w: 12, d: 5, color: "#b91c1c", accentColor: "#fca5a5", yaw: 0 },
      { kind: "container_b", dx: -18, dz: -22, w: 12, d: 5, color: "#1d4ed8", accentColor: "#93c5fd", yaw: 0 },
      { kind: "container_c", dx: -2,  dz: -22, w: 12, d: 5, color: "#15803d", accentColor: "#86efac", yaw: 0 },
      { kind: "container_d", dx: -34, dz: -10, w: 12, d: 5, color: "#d97706", accentColor: "#fde68a", yaw: 0 },
      { kind: "container_e", dx: -10, dz: -10, w: 5,  d: 12, color: "#64748b", accentColor: "#cbd5e1", yaw: Math.PI / 2 },
      { kind: "container_f", dx: 2,   dz: -10, w: 5,  d: 12, color: "#7c3aed", accentColor: "#c4b5fd", yaw: Math.PI / 2 }
    ];
    for (const sp of yard) {
      addBuilding(W, {
        poiId: p.id, kind: sp.kind, x: p.x + sp.dx, z: p.z + sp.dz, w: sp.w, d: sp.d, floors: 1, floorH: 3.2,
        color: sp.color, roofColor: "#475569", accentColor: sp.accentColor, yaw: sp.yaw, surf: "metal", openHangar: true
      });
    }
    addBuilding(W, { poiId: p.id, kind: "loco_shed", x: p.x - 14, z: p.z + 26, w: 22, d: 10, floors: 1, floorH: 5.0, color: "#78716c", roofColor: "#292524", accentColor: "#f59e0b", yaw: 0, surf: "metal", openHangar: true });
    addBuilding(W, { poiId: p.id, kind: "yard_office", x: p.x + 30, z: p.z - 8, w: 12, d: 10, floors: 2, color: "#a16207", roofColor: "#451a03", accentColor: "#fde68a", yaw: Math.PI / 2, surf: "wood" });
    addBuilding(W, { poiId: p.id, kind: "water_tower", x: p.x + 28, z: p.z + 24, w: 7, d: 7, floors: 5, color: "#0f766e", roofColor: "#134e4a", accentColor: "#5eead4", yaw: 0, surf: "metal" });
  }

  // Market Mile — pedestrian street: shops along the north side, homes & a corner store to the south
  {
    const p = poiById.retail;
    const mile = [
      { kind: "grocer_hall",  dx: -26, dz: -24, w: 16, d: 12, floors: 1, floorH: 4.4, color: "#f8fafc", roofColor: "#16a34a", accentColor: "#22c55e", yaw: 0, surf: "concrete", openHangar: true },
      { kind: "tackle_shop",  dx: -2,  dz: -24, w: 14, d: 12, floors: 2, color: "#d97706", roofColor: "#78350f", accentColor: "#38bdf8", yaw: 0, surf: "brick" },
      { kind: "strip_store",  dx: 24,  dz: -24, w: 14, d: 10, floors: 2, color: "#94a3b8", roofColor: "#334155", accentColor: "#f43f5e", yaw: 0, surf: "concrete" },
      { kind: "mile_home1",   dx: -30, dz: 20,  w: 10, d: 10, floors: 2, color: "#60a5fa", roofColor: "#1e3a8a", accentColor: "#e2e8f0", yaw: 0, surf: "wood" },
      { kind: "mile_home2",   dx: -6,  dz: 22,  w: 10, d: 10, floors: 2, color: "#f87171", roofColor: "#7f1d1d", accentColor: "#fef2f2", yaw: 0, surf: "brick" },
      { kind: "mile_home3",   dx: 18,  dz: 20,  w: 10, d: 10, floors: 2, color: "#fde047", roofColor: "#713f12", accentColor: "#fef9c3", yaw: 0, surf: "wood" },
      { kind: "corner_store", dx: 40,  dz: 8,   w: 9,  d: 9,  floors: 1, color: "#c4b5fd", roofColor: "#4c1d95", accentColor: "#a78bfa", yaw: Math.PI / 2, surf: "concrete" }
    ];
    for (const sp of mile) {
      addBuilding(W, { poiId: p.id, x: p.x + sp.dx, z: p.z + sp.dz, ...sp });
    }
  }

  // Cedar Bend — 5 homes curved around a bend in the road plus a roadside fuel stop
  {
    const p = poiById.salty;
    const bendHomes = [
      { kind: "bend_blue",  dx: -26, dz: -14, w: 11, d: 10, floors: 2, color: "#2563eb", roofColor: "#1e293b", accentColor: "#93c5fd", yaw: 0, surf: "wood" },
      { kind: "bend_brick", dx: 4,   dz: -26, w: 11, d: 10, floors: 2, color: "#b4533c", roofColor: "#451a03", accentColor: "#fde68a", yaw: 0, surf: "brick" },
      { kind: "bend_white", dx: 30,  dz: -6,  w: 10, d: 10, floors: 2, color: "#f1f5f9", roofColor: "#475569", accentColor: "#38bdf8", yaw: Math.PI / 2, surf: "wood" },
      { kind: "bend_tan",   dx: -24, dz: 20,  w: 10, d: 10, floors: 2, color: "#d6b88d", roofColor: "#78350f", accentColor: "#f59e0b", yaw: Math.PI / 2, surf: "wood" },
      { kind: "bend_fuel",  dx: 14,  dz: 28,  w: 12, d: 9,  floors: 1, color: "#e2e8f0", roofColor: "#dc2626", accentColor: "#ef4444", yaw: 0, surf: "concrete" }
    ];
    for (const sp of bendHomes) {
      addBuilding(W, { poiId: p.id, x: p.x + sp.dx, z: p.z + sp.dz, ...sp });
    }
  }

  // Harvest Flats — big barn, farmhouse, stables & grain shed
  {
    const p = poiById.fatal;
    const farmBlds = [
      { kind: "red_barn",  dx: -16, dz: -12, w: 14, d: 18, floors: 2, color: "#b91c1c", roofColor: "#450a0a", accentColor: "#f8fafc", yaw: 0, surf: "wood", openHangar: true },
      { kind: "farmhouse", dx: 22,  dz: -10, w: 11, d: 10, floors: 2, color: "#f8fafc", roofColor: "#334155", accentColor: "#22c55e", yaw: 0, surf: "wood" },
      { kind: "stable_s",  dx: -14, dz: 24,  w: 12, d: 9,  floors: 1, color: "#92400e", roofColor: "#451a03", accentColor: "#d97706", yaw: 0, surf: "wood", openHangar: true },
      { kind: "silo_shed", dx: 20,  dz: 22,  w: 10, d: 10, floors: 1, color: "#a16207", roofColor: "#64748b", accentColor: "#facc15", yaw: Math.PI / 2, surf: "metal" }
    ];
    for (const sp of farmBlds) {
      addBuilding(W, { poiId: p.id, x: p.x + sp.dx, z: p.z + sp.dz, ...sp });
    }
  }

  // Pepper Ridge — hilltop chili diner, sauce stand, bottling shed & lookout hut
  {
    const p = poiById.tomato;
    const ridgeBlds = [
      { kind: "chili_diner",  dx: 0,   dz: -10, w: 15, d: 11, floors: 2, color: "#dc2626", roofColor: "#166534", accentColor: "#fde047", yaw: 0, surf: "wood" },
      { kind: "sauce_stand",  dx: -26, dz: 12,  w: 8,  d: 7,  floors: 1, floorH: 3.8, color: "#f97316", roofColor: "#991b1b", accentColor: "#fef08a", yaw: 0, surf: "wood", openHangar: true },
      { kind: "bottling_shed", dx: 24, dz: 14,  w: 12, d: 10, floors: 1, color: "#a8a29e", roofColor: "#44403c", accentColor: "#ef4444", yaw: Math.PI / 2, surf: "metal" },
      { kind: "lookout_hut",  dx: -2,  dz: 34,  w: 8,  d: 8,  floors: 3, color: "#7c2d12", roofColor: "#14532d", accentColor: "#facc15", yaw: 0, surf: "wood" }
    ];
    for (const sp of ridgeBlds) {
      addBuilding(W, { poiId: p.id, x: p.x + sp.dx, z: p.z + sp.dz, ...sp });
    }
  }

  // Fryer Junction — crossroads: jar-shaped pickle-fry stand, diner, tire shop, motel & truck stop
  {
    const p = poiById.greasy;
    const juncBlds = [
      { kind: "jar_fry_stand", dx: -16, dz: -16, w: 9,  d: 9,  floors: 2, color: "#86efac", roofColor: "#166534", accentColor: "#facc15", yaw: 0, surf: "concrete" },
      { kind: "junction_diner", dx: 18, dz: -16, w: 14, d: 10, floors: 2, color: "#f97316", roofColor: "#1d4ed8", accentColor: "#fde047", yaw: 0, surf: "concrete" },
      { kind: "tire_shop",     dx: -20, dz: 18,  w: 12, d: 10, floors: 1, color: "#78716c", roofColor: "#292524", accentColor: "#22c55e", yaw: 0, surf: "metal", openHangar: true },
      { kind: "roadside_motel", dx: 22, dz: 24,  w: 16, d: 10, floors: 2, color: "#fca5a5", roofColor: "#7f1d1d", accentColor: "#fef2f2", yaw: 0, surf: "brick" },
      { kind: "truck_stop",    dx: 0,   dz: -42, w: 14, d: 9,  floors: 1, color: "#cbd5e1", roofColor: "#334155", accentColor: "#38bdf8", yaw: 0, surf: "concrete" }
    ];
    for (const sp of juncBlds) {
      addBuilding(W, { poiId: p.id, x: p.x + sp.dx, z: p.z + sp.dz, ...sp });
    }
  }

  // -------------------------------------------------------------------------
  // 1b. Map detail: extra town buildings, landmarks, road network + bridges + signs, forests, props
  // -------------------------------------------------------------------------
  for (const b of W.buildings) occRect(W, b.x - b.w / 2 - 2.5, b.z - b.d / 2 - 2.5, b.x + b.w / 2 + 2.5, b.z + b.d / 2 + 2.5, OCC.BLD);
  const propTooClose = (x, z, minD) => {
    const nearby = queryGrid(W._propGrid, x - minD, z - minD, x + minD, z + minD, _qArr, _qSeen);
    for (let i = 0; i < nearby.length; i++) {
      if (dist2D(x, z, nearby[i].x, nearby[i].z) < minD) return true;
    }
    return false;
  };
  const ctx = {
    rng: rng2,
    H: (x, z) => terrainH(W, x, z),
    addBuilding: (spec) => { const b = addBuilding(W, spec); occRect(W, b.x - b.w / 2 - 2.5, b.z - b.d / 2 - 2.5, b.x + b.w / 2 + 2.5, b.z + b.d / 2 + 2.5, OCC.BLD); return b; },
    addBox: (minX, minY, minZ, maxX, maxY, maxZ, surf, bldId, extra) => addBox(W, minX, minY, minZ, maxX, maxY, maxZ, surf, bldId, extra),
    addProp: (kind, mat, x, z, hp, yieldAmt, r, h, scale, yaw) => {
      const pr = addProp(W, rng2, kind, mat, x, z, hp, yieldAmt, r, h, scale);
      if (pr && yaw != null) pr.yaw = yaw;
      return pr;
    },
    tooClose: propTooClose,
    addChest: (poiId, x, y, z, yaw) => addChest(W, poiId, x, y, z, yaw),
    addLoot: (x, y, z, tier) => addLootSpot(W, x, y, z, tier),
    poiById
  };
  const padRel = [
    ["tilted", -62, 16],   // Highbrine Plaza west steps
    ["pleasant", -58, -6], // Maple Hollow west lane
    ["lootlake", 0, 16],   // Glassmere islet yard
    ["dusty", 6, 14],      // Rustbelt Yard track apron
    ["retail", 0, -6],     // Market Mile street
    ["salty", -4, 0],      // Cedar Bend road bend
    ["fatal", 0, 8],       // Harvest Flats farmyard
    ["greasy", 0, 2]       // Fryer Junction crossroads
  ];
  for (const [id, dx, dz] of padRel) occCircle(W, poiById[id].x + dx, poiById[id].z + dz, 5, OCC.DECO);
  genMapDetail(W, ctx);

  // -------------------------------------------------------------------------
  // 2. Golden Treasure Chests & Building Floor Loot Spots
  // -------------------------------------------------------------------------
  for (let i = 0; i < W.buildings.length; i++) {
    const b = W.buildings[i];
    const flH = b.h / b.floors;
    const innerX = Math.max(1.2, b.w * 0.5 - 2.6);
    const innerZ = Math.max(1.2, b.d * 0.5 - 2.2);
    const mode = b.chests === 0 ? 0 : b.chests === 1 ? 1 : 2;

    // 1 chest on ground floor (tucked cleanly inside left/back corner away from stairs)
    if (mode >= 1) addChest(W, b.poiId, b.x - innerX * 0.65, b.y + 0.25, b.z - innerZ * 0.55, b.yaw);

    // Upper floor chests inside multi-story buildings
    for (let fl = 1; fl < b.floors; fl++) {
      const fy = b.y + fl * flH + 0.25;
      if (mode === 2) addChest(W, b.poiId, b.x - innerX * 0.6, fy, b.z + (fl % 2 === 0 ? -1 : 1) * innerZ * 0.45, b.yaw + Math.PI * 0.5);
      addLootSpot(W, b.x - innerX * 0.15, fy, b.z, 1);
      addLootSpot(W, b.x - innerX * 0.55, fy, b.z - innerZ * 0.3, 1);
    }

    // Rooftop chest on select taller / landmark buildings
    if (mode === 2 && (b.floors >= 2 || b.kind.startsWith("depot"))) {
      addChest(W, b.poiId, b.x - innerX * 0.35, b.y + b.h + 0.34, b.z, rng() * Math.PI * 2);
    }

    // Ground floor loot spots (3-4 per building)
    addLootSpot(W, b.x, b.y + 0.25, b.z, 1);
    addLootSpot(W, b.x - innerX * 0.45, b.y + 0.25, b.z + innerZ * 0.55, 1);
    if (mode >= 1) addLootSpot(W, b.x + innerX * 0.2, b.y + 0.25, b.z - innerZ * 0.5, 1);
    if (b.floors >= 2 && mode >= 1) {
      addLootSpot(W, b.x + innerX * 0.25, b.y + b.h + 0.34, b.z + innerZ * 0.25, 2);
    }
  }

  // Outdoor landmark chests near POIs & scenic hillsides
  const clearSpot = (x, z, pad) => !insideAnyBuilding(W, x, z, pad) && !occTest(W, x, z, 2.2, OCC.ALL) && riverRd(W, x, z) > 6;
  for (let i = 0; i < POIS.length; i++) {
    const poi = POIS[i];
    let placed = 0;
    for (let tries = 0; tries < 60 && placed < 2; tries++) {
      const a = rng() * Math.PI * 2;
      const dist = poi.id === "lootlake" ? (10 + rng() * 6) : (poi.r * (0.45 + rng() * 0.45));
      const cx = poi.x + Math.cos(a) * dist;
      const cz = poi.z + Math.sin(a) * dist;
      if (!clearSpot(cx, cz, 2.2)) continue;
      const cy = terrainH(W, cx, cz);
      if (cy < SEA + 0.5) continue;
      addChest(W, poi.id, cx, cy, cz, rng() * Math.PI * 2);
      placed++;
    }
  }

  // Additional outdoor floor loot spots across POIs & hills
  for (let tries = 0; tries < 1500 && W.lootSpots.length < 380; tries++) {
    let lx, lz, tier = 0;
    if (tries % 3 !== 0) {
      const poi = POIS[tries % POIS.length];
      const a = rng() * Math.PI * 2;
      const dist = poi.id === "lootlake" ? (7 + rng() * 10) : (poi.r * (0.2 + rng() * 0.8));
      lx = poi.x + Math.cos(a) * dist;
      lz = poi.z + Math.sin(a) * dist;
      tier = 1;
    } else {
      const a = rng() * Math.PI * 2;
      const dist = 60 + rng() * 480;
      lx = Math.cos(a) * dist;
      lz = Math.sin(a) * dist;
      tier = 0;
    }
    if (!clearSpot(lx, lz, 2.0)) continue;
    const ly = terrainH(W, lx, lz);
    if (ly < SEA + 0.6) continue;
    addLootSpot(W, lx, ly, lz, tier);
  }

  // -------------------------------------------------------------------------
  // 4. Golden Jars (3) — stored in W.llamas for contract compatibility
  // -------------------------------------------------------------------------
  for (let tries = 0; tries < 400 && W.llamas.length < 3; tries++) {
    const a = rng() * Math.PI * 2;
    const r = 110 + rng() * 410;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (insideAnyBuilding(W, x, z, 5.0) || occTest(W, x, z, 3, OCC.ALL) || riverRd(W, x, z) < 8) continue;
    const y = terrainH(W, x, z);
    if (y < SEA + 2.0) continue;
    if (W.llamas.some((l) => dist2D(x, z, l.x, l.z) < 180)) continue;
    W.llamas.push({
      id: W.llamas.length + 1,
      x, y, z,
      yaw: rng() * Math.PI * 2,
      opened: false
    });
  }

  // -------------------------------------------------------------------------
  // 5. Launch Pads (8)
  // -------------------------------------------------------------------------
  const padSpots = padRel.map(([id, dx, dz]) => [poiById[id].x + dx, poiById[id].z + dz]);
  for (let i = 0; i < padSpots.length; i++) {
    let [px, pz] = padSpots[i];
    // Nudge slightly if touching a building
    if (insideAnyBuilding(W, px, pz, 3.0)) { px += 8; pz += 8; }
    const py = terrainH(W, px, pz);
    W.launchPads.push({ id: i + 1, x: px, y: py, z: pz });
  }

  return W;
}

export const _unusedCheck = _WORLD_DATA_CHECK;
