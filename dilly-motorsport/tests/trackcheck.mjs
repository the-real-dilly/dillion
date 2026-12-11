const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { TRACK_DEFS, buildTrack, trackQuery, mapPoints } = await import(WT + "tracks.js");
import fs from "fs";
const out = {};
for (const def of TRACK_DEFS) {
  let T;
  try { T = buildTrack(def); } catch (e) { console.log(def.id, "ERR", e.message); continue; }
  let minR = 1e9, maxBank = 0;
  for (let i = 0; i < T.n; i++) { const k = Math.abs(T.kappa[i]); if (k > 1e-6) minR = Math.min(minR, 1 / k); maxBank = Math.max(maxBank, Math.abs(T.bank[i])); }
  // self-proximity: min distance between samples > 60 m apart along track
  let minSep = 1e9, at = null;
  for (let i = 0; i < T.n; i += 2) for (let j = i + 2; j < T.n; j += 2) {
    const ds = Math.min(Math.abs(i - j), T.n - Math.abs(i - j)) * T.ds;
    if (ds < 150) continue;
    const d = Math.hypot(T.x[i] - T.x[j], T.z[i] - T.z[j]);
    if (d < minSep) { minSep = d; at = [i * T.ds | 0, j * T.ds | 0]; }
  }
  // query timing
  const q = {};
  let t0 = performance.now(), cnt = 0, hint = 0;
  for (let k = 0; k < 200000; k++) { const s = (k * 0.37) % T.L; const i = Math.floor(s / T.ds); const x = T.x[i] + T.rx[i] * 3, z = T.z[i] + T.rz[i] * 3; trackQuery(T, x, z, hint, q); hint = q.s; cnt++; }
  const us = (performance.now() - t0) * 1000 / cnt;
  console.log(def.id.padEnd(11), "L", T.L.toFixed(0), "n", T.n, "closure", T.closureErr.toFixed(2), "auto", T.autoLens.map((a) => a.toFixed(1)).join(","), "minR", minR.toFixed(1), "maxBank", (maxBank * 180 / Math.PI).toFixed(1), "minSep", minSep.toFixed(1), at, "y", T.bbox.y0.toFixed(1), T.bbox.y1.toFixed(1), "bbox", (T.bbox.x1 - T.bbox.x0).toFixed(0), "x", (T.bbox.z1 - T.bbox.z0).toFixed(0), "q us", us.toFixed(3), "boost", T.boostZones.length);
  out[def.id] = { pts: mapPoints(T, 4), wl: Array.from(T.wl).filter((_, i) => i % 2 === 0), pit: T.pit, grid: T.grid.slice(0, 20), L: T.L, kL: Array.from(T.kL).filter((_, i) => i % 2 === 0), kR: Array.from(T.kR).filter((_, i) => i % 2 === 0) };
}
fs.writeFileSync("tracks.json", JSON.stringify(out));
