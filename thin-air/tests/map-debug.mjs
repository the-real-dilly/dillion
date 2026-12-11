// Debug: render a shaded top-down map of the Brinehorn with the route, camps and features.
import { buildMountain, altOf } from "../mountain.js";
import { writePNG } from "./png.mjs";
const out = process.argv[2] || "/tmp/ta-map.png";
const t0 = Date.now();
const M = buildMountain();
console.log("gen ms", Date.now() - t0, "route length", M.routeLength.toFixed(0));
for (const S of M.sections) {
  let maxG = 0, steep = 0, kick = 0;
  for (const p of M.route) if (p.s >= S.s0 && p.s < S.s1) { const g = Math.atan(p.grade) * 57.3; maxG = Math.max(maxG, g); }
  console.log(S.idx, S.id, "len", (S.s1 - S.s0).toFixed(0), "alt", S.alt0, "->", S.alt1, "maxGrade", maxG.toFixed(0));
}
// slope histogram along the route (actual terrain)
const hist = { walk: 0, kick: 0, front: 0 };
let maxErr = 0;
for (const p of M.route) {
  const h = M.height(p.x, p.z); maxErr = Math.max(maxErr, Math.abs(h - p.y));
  const g = Math.atan(Math.abs(M.gradeAlong(p.x, p.z, p.tx, p.tz, 1.5))) * 57.3;
  if (g < 35) hist.walk += 2; else if (g < 60) hist.kick += 2; else hist.front += 2;
}
console.log("route terrain vs design max err", maxErr.toFixed(2), "metres by gait", hist);
const { x0, z0, cell, nx, nz } = M.grid;
const S = 1; const W = Math.floor(nx / S), H = Math.floor(nz / S);
const rgb = Buffer.alloc(W * H * 3);
const pal = [[235, 240, 248], [150, 200, 235], [90, 85, 95], [20, 30, 60], [255, 255, 200]];
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const id = (j * S) * nx + i * S;
  const h = M.H[id];
  const hx = M.hAt(i * S + 1, j * S) - M.hAt(i * S - 1, j * S), hz = M.hAt(i * S, j * S + 1) - M.hAt(i * S, j * S - 1);
  const shade = Math.max(0.25, Math.min(1.2, 0.8 + (-hx * 0.6 - hz * 0.4) / (2 * cell) * 0.6));
  const c = pal[M.S[id]];
  const band = (Math.floor(h / 25) % 2) ? 0.93 : 1;
  const under = h < -120 ? 0.5 : 1;
  const o = (j * W + i) * 3;
  rgb[o] = Math.min(255, c[0] * shade * band * under); rgb[o + 1] = Math.min(255, c[1] * shade * band * under); rgb[o + 2] = Math.min(255, c[2] * shade * band * under);
}
const put = (x, z, r, g, b, rad = 1) => { const i = Math.round((x - x0) / cell / S), j = Math.round((z - z0) / cell / S); for (let a = -rad; a <= rad; a++) for (let c = -rad; c <= rad; c++) { const ii = i + a, jj = j + c; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const o = (jj * W + ii) * 3; rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b; } };
const secCol = [[255, 80, 80], [255, 160, 0], [60, 200, 60], [40, 160, 255], [200, 80, 255]];
for (const p of M.route) put(p.x, p.z, ...secCol[p.sec], 0);
for (const c of M.crevasses) for (let t = -c.len / 2; t <= c.len / 2; t += 2) put(c.x + c.ax * t, c.z + c.az * t, c.hidden ? 255 : 0, c.hidden ? 0 : 0, c.hidden ? 255 : 0, 0);
for (const c of M.camps) put(c.x, c.z, 255, 255, 0, 3);
for (const a of M.anchors) put(a.x, a.z, 255, 0, 0, 1);
for (const s of M.seracs) put(s.x, s.z, 0, 255, 255, 1);
writePNG(out, W, H, rgb);
// zoomed crop around the route (x -120..200, z -40..1250) at 1px/1m
const zx0 = -140, zz0 = -30, ZW = 340, ZH = 1240, sc = 1;
const zr = Buffer.alloc(ZW * ZH * 3);
for (let j = 0; j < ZH; j++) for (let i = 0; i < ZW; i++) {
  const x = zx0 + i, z = zz0 + j; const h = M.height(x, z); const n = M.normal(x, z, 1.5);
  const sid = M.surfaceId(x, z); const c = pal[sid];
  const shade = Math.max(0.2, Math.min(1.25, 0.55 + n[1] * 0.3 + (-n[0] * 0.5 - n[2] * 0.4)));
  const band = (Math.floor(h / 10) % 2) ? 0.9 : 1;
  const o = (j * ZW + i) * 3; zr[o] = Math.min(255, c[0] * shade * band); zr[o + 1] = Math.min(255, c[1] * shade * band); zr[o + 2] = Math.min(255, c[2] * shade * band);
}
const zput = (x, z, r, g, b) => { const i = Math.round(x - zx0), j = Math.round(z - zz0); if (i < 0 || j < 0 || i >= ZW || j >= ZH) return; const o = (j * ZW + i) * 3; zr[o] = r; zr[o + 1] = g; zr[o + 2] = b; };
for (const p of M.route) zput(p.x, p.z, ...secCol[p.sec]);
for (const c of M.camps) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) zput(c.x + a, c.z + b, 255, 255, 0);
for (const a of M.anchors) zput(a.x, a.z, 255, 0, 0);
writePNG(out.replace(".png", "-zoom.png"), ZW, ZH, zr);
console.log("wrote", out);
