// DILLY NITE - render-side map detail: painted ground texture (roads, fields, plazas, rails), landmark / bridge /
// pylon geometry merged into a handful of meshes, street-sign atlas, pickle billboard, spinning turbine blades.
// Everything is built once from the world data (W.roads, W.deco, W.signs ...) and costs ~6 extra draw calls.
import * as THREE from "three";
import { mergeBufferGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";
import { clamp, lerp } from "./util.js?v=20261210164520";
import { SEA } from "./data.js?v=20261210164520";

const _c = new THREE.Color();
const T = (x = 0, y = 0, z = 0, ry = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s));
const hash = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

class Part {
  constructor() { this.g = []; this.base = new THREE.Matrix4(); this.stack = []; }
  push(m) { this.stack.push(this.base); this.base = this.base.clone().multiply(m); return this; }
  pop() { this.base = this.stack.pop(); return this; }
  add(geo, color, m) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m ? this.base.clone().multiply(m) : this.base);
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    _c.set(color); const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3)); this.g.push(g); return this;
  }
  box(w, h, d, color, x, y, z, ry = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, T(x, y, z, ry)); }
  cyl(rt, rb, h, seg, color, x, y, z) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, T(x, y, z)); }
  strut(ax, ay, az, bx, by, bz, t, color) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz); if (L < 1e-4) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dx / L, dy / L, dz / L));
    return this.add(new THREE.BoxGeometry(t, t, L), color, new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new THREE.Vector3(1, 1, 1)));
  }
  geo() { if (!this.g.length) return null; const g = mergeBufferGeometries(this.g, false); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}

// ---------------------------------------------------------------------------------------------
// ground paint: one canvas covering the island, sampled in the terrain shader (alpha-blended over the vertex colours)
export function paintGround(W, ext, size, opts = {}) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), S = size / (ext * 2), px = (x) => (x + ext) * S, pz = (z) => (z + ext) * S;
  g.lineCap = "round"; g.lineJoin = "round";
  const poly = (pts, w, style, dash) => {
    g.beginPath(); g.setLineDash(dash || []); g.lineWidth = w * S; g.strokeStyle = style;
    for (let i = 0; i < pts.length; i++) i ? g.lineTo(px(pts[i][0]), pz(pts[i][1])) : g.moveTo(px(pts[i][0]), pz(pts[i][1]));
    g.stroke(); g.setLineDash([]);
  };
  const rot = (x, z, yaw, fn) => { g.save(); g.translate(px(x), pz(z)); g.rotate(yaw); fn(); g.restore(); };
  // farm fields: crop colour + furrow lines
  const CROP = { wheat: ["#dcc25a", "#bfa545"], green: ["#7fc24a", "#5ea03a"], plow: ["#9a7048", "#7d5a38"], sunflower: ["#e8c63a", "#6f9a2c"], pumpkin: ["#d98a3a", "#8cae45"], lavender: ["#a98ad6", "#7fa04a"] };
  for (const f of W.fields || []) {
    const [a, b] = CROP[f.crop] || CROP.green, ew = f.ew * S, ed = f.ed * S;
    rot(f.x, f.z, 0, () => {
      g.globalAlpha = 0.92; g.fillStyle = "#6e8f3a"; g.fillRect(-ew / 2 - 1.2 * S, -ed / 2 - 1.2 * S, ew + 2.4 * S, ed + 2.4 * S);
      g.fillStyle = a; g.fillRect(-ew / 2, -ed / 2, ew, ed);
      g.strokeStyle = b; g.lineWidth = Math.max(1, 0.55 * S);
      g.beginPath(); const step = 2.1 * S;
      if (f.yaw) { for (let x = -ew / 2 + step / 2; x < ew / 2; x += step) { g.moveTo(x, -ed / 2); g.lineTo(x, ed / 2); } } else { for (let y = -ed / 2 + step / 2; y < ed / 2; y += step) { g.moveTo(-ew / 2, y); g.lineTo(ew / 2, y); } }
      g.stroke(); g.globalAlpha = 1;
    });
  }
  for (const p of W.paint || []) {
    if (p.t === "disc") { g.globalAlpha = p.a == null ? 1 : p.a; g.fillStyle = p.c; g.beginPath(); g.arc(px(p.x), pz(p.z), p.r * S, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
    else if (p.t === "plaza") {
      const r = p.r * S, cx = px(p.x), cz = pz(p.z);
      g.save(); g.beginPath(); g.arc(cx, cz, r, 0, Math.PI * 2); g.clip();
      g.fillStyle = "#a39a8c"; g.fillRect(cx - r, cz - r, r * 2, r * 2);
      g.strokeStyle = "rgba(90,96,108,0.0)"; g.lineWidth = Math.max(1, 0.14 * S); g.beginPath();
      const st = 4 * S; for (let x = cx - r; x < cx + r; x += st) { g.moveTo(x, cz - r); g.lineTo(x, cz + r); } for (let y = cz - r; y < cz + r; y += st) { g.moveTo(cx - r, y); g.lineTo(cx + r, y); }
      g.stroke(); g.restore();
      g.strokeStyle = "#8a909a"; g.lineWidth = 1.2 * S; g.beginPath(); g.arc(cx, cz, r, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = "#d8dce2"; g.lineWidth = 0.7 * S; g.beginPath(); g.arc(cx, cz, r * 0.24, 0, Math.PI * 2); g.stroke();
    } else if (p.t === "rail") {
      const dx = p.x1 - p.x0, dz = p.z1 - p.z0, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L;
      g.lineCap = "butt"; g.strokeStyle = "#6b5a46"; g.setLineDash([0.5 * S, 0.9 * S]); g.beginPath(); // sleepers (short dashes, wide stroke)
      g.lineWidth = 2.6 * S; g.moveTo(px(p.x0), pz(p.z0)); g.lineTo(px(p.x1), pz(p.z1)); g.stroke(); g.setLineDash([]); g.lineCap = "round";
      g.strokeStyle = "#a8a29a"; g.lineWidth = 0.9 * S; g.beginPath(); g.moveTo(px(p.x0), pz(p.z0)); g.lineTo(px(p.x1), pz(p.z1)); g.stroke();
      g.strokeStyle = "#3d3a36"; g.lineWidth = 0.22 * S;
      for (const o of [-0.72, 0.72]) { g.beginPath(); g.moveTo(px(p.x0 + nx * o), pz(p.z0 + nz * o)); g.lineTo(px(p.x1 + nx * o), pz(p.z1 + nz * o)); g.stroke(); }
    }
  }
  // roads: shoulder, surface, markings (bridge spans are left to the bridge mesh)
  const onBridge = (x, z) => { for (const b of W.bridges || []) { const hl = b.len / 2 + 1, hw = b.w / 2 + 1; if (Math.abs(x - b.x) < (b.alongX ? hl : hw) && Math.abs(z - b.z) < (b.alongX ? hw : hl)) return true; } return false; };
  const roads = W.roads || [];
  const runs = (r) => { const out = []; let cur = []; for (const p of r.pts) { if (onBridge(p[0], p[1])) { if (cur.length > 1) out.push(cur); cur = []; } else cur.push(p); } if (cur.length > 1) out.push(cur); return out; };
  const order = roads.slice().sort((a, b) => (a.w - b.w));
  for (const r of order) for (const pts of runs(r)) poly(pts, r.w + (r.type === "asphalt" ? 1.6 : 1.2), r.type === "asphalt" ? "rgba(150,150,146,0.9)" : "rgba(168,138,92,0.55)");
  for (const r of order) for (const pts of runs(r)) poly(pts, r.w, r.type === "asphalt" ? "#4a4f57" : "#b8955d");
  for (const r of order) for (const pts of runs(r)) {
    if (r.type === "asphalt" && r.highway) {
      poly(pts, 0.3, "#e9d24a", [3 * S, 3 * S].map((v) => v)); // centre dashes
      for (const o of [-1, 1]) { const off = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [p[0] + (-dz / l) * (r.w / 2 - 0.5) * o, p[1] + (dx / l) * (r.w / 2 - 0.5) * o]; }); poly(off, 0.22, "rgba(240,240,236,0.85)"); }
    } else if (r.type !== "asphalt") {
      for (const o of [-0.9, 0.9]) { const off = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [p[0] + (-dz / l) * o, p[1] + (dx / l) * o]; }); poly(off, 0.55, "rgba(110,86,52,0.38)"); }
    } else if (r.ring) poly(pts, 0.25, "rgba(235,235,230,0.7)", [2.2 * S, 2.2 * S]);
  }
  // soft contact darkening: blurred footprints around buildings, canopy-shade splats under trees / boulders
  // (nudged away from the sun so low quality, which has no shadow maps, still reads trees as standing on the ground)
  const so = opts.shadowOff || [0, 0];
  g.fillStyle = "rgba(24,34,22,0.11)";
  for (const b of W.buildings || []) for (const e of [3.4, 2.2, 1.0]) { const w = b.w + e, d = b.d + e; g.fillRect(px(b.x - w / 2 + so[0] * 1.2), pz(b.z - d / 2 + so[1] * 1.2), w * S, d * S); }
  for (const p of W.props || []) {
    const tree = p.kind === "pine" || p.kind === "oak" || p.kind === "maple"; if (!tree && p.kind !== "boulder") continue;
    const r = (p.kind === "boulder" ? 2.0 : p.kind === "pine" ? 3.3 : 4.4) * p.scale, off = tree ? 1.6 * p.scale : 0.5, cx = px(p.x + so[0] * off), cz = pz(p.z + so[1] * off), rr = r * S;
    const gr = g.createRadialGradient(cx, cz, 0, cx, cz, rr); gr.addColorStop(0, "rgba(16,40,14,0.46)"); gr.addColorStop(0.55, "rgba(16,40,14,0.28)"); gr.addColorStop(1, "rgba(16,40,14,0)");
    g.fillStyle = gr; g.fillRect(cx - rr, cz - rr, rr * 2, rr * 2);
  }
  const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.flipY = false; tex.premultiplyAlpha = true; tex.anisotropy = 8; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  let data = null; try { data = g.getImageData(0, 0, size, size).data; } catch (e) { data = null; }
  return { tex, data, size };
}

// ---------------------------------------------------------------------------------------------
// street-sign atlas (256 x 64 cells, 4 x 16) + the pickle billboard artwork
function signAtlas(texts) {
  const cw = 256, ch = 64, cols = 4, rows = 16, c = document.createElement("canvas"); c.width = cw * cols; c.height = ch * rows;
  const g = c.getContext("2d"); const map = new Map();
  let i = 0;
  for (const t of texts) {
    if (map.has(t.text) || i >= cols * rows) continue; const col = i % cols, row = (i / cols) | 0, x = col * cw, y = row * ch; map.set(t.text, [x / c.width, y / c.height, cw / c.width, ch / c.height]); i++;
    g.fillStyle = t.big ? "#14532d" : "#1f6f4a"; g.fillRect(x, y, cw, ch);
    g.strokeStyle = "#f8fafc"; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, cw - 6, ch - 6);
    g.fillStyle = "#f8fafc"; g.textAlign = "center"; g.textBaseline = "middle";
    let fs = t.big ? 30 : 25; g.font = `800 ${fs}px "Trebuchet MS", Arial, sans-serif`; while (g.measureText(t.text).width > cw - 20 && fs > 12) { fs--; g.font = `800 ${fs}px "Trebuchet MS", Arial, sans-serif`; }
    g.fillText(t.text, x + cw / 2, y + ch / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8; tex.flipY = false;
  return { tex, map };
}
function billboardTex() {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 424; const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 0, 424); gr.addColorStop(0, "#38bdf8"); gr.addColorStop(1, "#bae6fd"); g.fillStyle = gr; g.fillRect(0, 0, 1024, 424);
  g.fillStyle = "rgba(255,255,255,0.8)"; for (const [x, y, r] of [[150, 90, 50], [210, 80, 38], [800, 60, 46], [860, 70, 34]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  // pickle jar mascot
  const jx = 190, jy = 214; g.save(); g.translate(jx, jy);
  g.fillStyle = "#e0f2fe"; g.strokeStyle = "#0f3d2e"; g.lineWidth = 7; g.beginPath(); g.roundRect ? g.roundRect(-92, -120, 184, 250, 36) : g.rect(-92, -120, 184, 250); g.fill(); g.stroke();
  g.fillStyle = "#4ade80"; g.beginPath(); g.roundRect ? g.roundRect(-72, -100, 144, 214, 30) : g.rect(-72, -100, 144, 214); g.fill();
  g.fillStyle = "#15803d"; g.fillRect(-100, -142, 200, 30); g.strokeRect(-100, -142, 200, 30);
  g.fillStyle = "#f8fafc"; g.beginPath(); g.arc(-26, -26, 20, 0, 7); g.arc(26, -26, 20, 0, 7); g.fill(); g.fillStyle = "#111827"; g.beginPath(); g.arc(-22, -24, 9, 0, 7); g.arc(30, -24, 9, 0, 7); g.fill();
  g.strokeStyle = "#111827"; g.lineWidth = 6; g.beginPath(); g.arc(2, 14, 34, 0.15, Math.PI - 0.15); g.stroke();
  g.fillStyle = "#bbf7d0"; for (const [x, y, r] of [[-48, 70, 8], [-30, 92, 5], [46, 60, 7], [36, 94, 4]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.restore();
  g.fillStyle = "#14532d"; g.textAlign = "left"; g.font = "900 96px 'Trebuchet MS', Arial, sans-serif"; g.fillText("DILLY BRINE", 340, 190);
  g.fillStyle = "#0f172a"; g.font = "800 50px 'Trebuchet MS', Arial, sans-serif"; g.fillText("Crunch louder. Brine time!", 342, 262);
  g.fillStyle = "#facc15"; g.fillRect(340, 296, 560, 14); g.fillStyle = "#15803d"; g.font = "700 34px 'Trebuchet MS', Arial, sans-serif"; g.fillText("Fryer Junction · Pepper Ridge · Harvest Flats", 342, 360);
  const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8; return tex;
}

// ---------------------------------------------------------------------------------------------
// deco geometry
const WOOD = "#8a5a2e", DWOOD = "#5b3a1e", STEEL = "#9aa3ad", DSTEEL = "#5b6470", WHITE = "#f1f5f9", RED = "#dc2626";
function pylon(P, o) {
  const h = o.hgt || 17;
  P.push(T(o.x, o.y, o.z, o.yaw || 0));
  const lg = (sx, sz) => [sx * 1.25, 0, sz * 1.25, sx * 0.4, h - 1.5, sz * 0.4];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const l = lg(sx, sz); P.strut(l[0], l[1], l[2], l[3], l[4], l[5], 0.16, DSTEEL); }
  for (const lv of [0.0, 0.33, 0.66]) { const y0 = 1 + lv * (h - 4), y1 = 1 + (lv + 0.33) * (h - 4), k0 = 1.25 - 0.85 * (y0 / h), k1 = 1.25 - 0.85 * (y1 / h);
    P.strut(-k0, y0, -k0, k1, y1, -k1, 0.09, STEEL); P.strut(k0, y0, -k0, -k1, y1, -k1, 0.09, STEEL); P.strut(-k0, y0, k0, k1, y1, k1, 0.09, STEEL); P.strut(k0, y0, k0, -k1, y1, k1, 0.09, STEEL); }
  P.box(7.6, 0.2, 0.3, DSTEEL, 0, h - 2.4, 0); P.box(5.4, 0.2, 0.3, DSTEEL, 0, h - 4.8 + 0.2, 0); P.box(0.3, 2.6, 0.3, DSTEEL, 0, h - 0.9, 0);
  for (const sx of [-3.3, 3.3]) P.box(0.22, 0.55, 0.22, "#d8e6e0", sx, h - 2.9, 0);
  P.box(0.22, 0.55, 0.22, "#d8e6e0", 0, h - 0.2, 0);
  P.pop();
}
function radio(P, o) {
  const h = o.hgt || 58; P.push(T(o.x, o.y, o.z));
  const R0 = 2.5, R1 = 0.5, leg = (a) => [Math.cos(a), Math.sin(a)];
  const legs = [0, 2.094, 4.189].map(leg), seg = 8;
  for (let s = 0; s < seg; s++) {
    const y0 = (s / seg) * h, y1 = ((s + 1) / seg) * h, k0 = lerp(R0, R1, s / seg), k1 = lerp(R0, R1, (s + 1) / seg), col = s % 2 ? WHITE : RED;
    for (let i = 0; i < 3; i++) { const a = legs[i], b = legs[(i + 1) % 3]; P.strut(a[0] * k0, y0, a[1] * k0, a[0] * k1, y1, a[1] * k1, 0.22, col); P.strut(a[0] * k0, y0, a[1] * k0, b[0] * k1, y1, b[1] * k1, 0.09, STEEL); P.strut(a[0] * k1, y1, a[1] * k1, b[0] * k1, y1, b[1] * k1, 0.1, STEEL); }
  }
  P.cyl(0.08, 0.08, 7, 5, STEEL, 0, h + 3, 0); P.add(new THREE.SphereGeometry(0.34, 8, 6), "#ff3b30", T(0, h + 6.8, 0));
  for (const [y, a] of [[h * 0.6, 0.6], [h * 0.8, 2.5]]) P.add(new THREE.CylinderGeometry(1.1, 1.1, 0.25, 10).rotateX(Math.PI / 2), WHITE, T(Math.cos(a) * 1.4, y, Math.sin(a) * 1.4, -a + Math.PI / 2));
  P.box(5, 0.5, 5, DSTEEL, 0, 0.25, 0); P.pop();
}
function turbineTower(P, o) {
  const h = o.hgt || 44; P.push(T(o.x, o.y, o.z));
  P.add(new THREE.CylinderGeometry(0.75, 1.5, h, 12), "#eef2f6", T(0, h / 2, 0));
  P.box(2.6, 2.4, 5.2, "#e5eaf0", 0, h + 0.4, 0.2); P.add(new THREE.SphereGeometry(1.0, 10, 8), "#dc2626", T(0, h + 0.4, 2.9)); P.box(3.4, 0.5, 3.4, "#aeb7c2", 0, 0.25, 0); P.pop();
}
function tent(P, o) {
  P.push(T(o.x, o.y, o.z, o.yaw || 0));
  const w = 1.6, d = 1.45, h = 2.0, g = new THREE.BufferGeometry();
  const v = [[-w, 0, -d], [w, 0, -d], [0, h, -d], [-w, 0, d], [w, 0, d], [0, h, d]];
  const tris = [[0, 2, 1], [3, 4, 5], [0, 1, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 4]];
  const pos = []; for (const t of tris) for (const i of t) pos.push(...v[i]);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  P.add(g, o.color || "#f59e0b"); P.box(0.8, 1.2, 0.05, "#1f2937", 0, 0.62, d + 0.02); P.strut(0, h, d, 0, h + 0.4, d + 0.3, 0.06, WOOD); P.pop();
}
function firepit(P, o) {
  P.push(T(o.x, o.y, o.z));
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; P.add(new THREE.IcosahedronGeometry(0.22, 0), "#8b8680", T(Math.cos(a) * 0.8, 0.14, Math.sin(a) * 0.8)); }
  P.box(1.3, 0.14, 0.14, DWOOD, 0, 0.12, 0, 0.5); P.box(1.3, 0.14, 0.14, DWOOD, 0, 0.12, 0, -0.5); P.add(new THREE.ConeGeometry(0.34, 0.8, 6), "#ff9a1f", T(0, 0.45, 0)); P.add(new THREE.ConeGeometry(0.2, 0.55, 6), "#ffd23f", T(0, 0.5, 0)); P.pop();
}
function canopy(P, o) {
  P.push(T(o.x, o.y, o.z)); const w = o.w, d = o.d, h = o.hgt;
  P.box(w + 0.8, 0.5, d + 0.8, "#f8fafc", 0, h + 0.25, 0); P.box(w + 0.9, 0.22, d + 0.9, "#16a34a", 0, h - 0.02, 0); P.box(w + 0.9, 0.12, 0.12, "#facc15", 0, h - 0.2, (d + 0.9) / 2);
  P.box(w - 0.4, 0.06, d - 0.4, "#fff7c2", 0, h - 0.18, 0);
  for (const [x, z] of [[-w / 2 + 0.7, -d / 2 + 0.7], [w / 2 - 0.7, -d / 2 + 0.7], [-w / 2 + 0.7, d / 2 - 0.7], [w / 2 - 0.7, d / 2 - 0.7]]) P.box(0.6, h, 0.6, "#e2e8f0", x, h / 2, z);
  P.pop();
}
function pump(P, o) { P.push(T(o.x, o.y, o.z)); P.box(0.75, 1.55, 0.55, "#dc2626", 0, 0.78, 0); P.box(0.6, 0.45, 0.06, "#0f172a", 0, 1.1, 0.3); P.box(0.85, 0.12, 0.65, "#f8fafc", 0, 1.6, 0); P.box(0.1, 0.9, 0.1, "#111827", 0.45, 0.8, 0.3); P.pop(); }
function pricesign(P, o) { P.push(T(o.x, o.y, o.z)); P.cyl(0.18, 0.2, o.hgt, 6, "#cbd5e1", 0, o.hgt / 2, 0); P.box(3.0, 2.4, 0.3, "#15803d", 0, o.hgt + 0.4, 0); P.box(2.5, 0.7, 0.34, "#facc15", 0, o.hgt + 1.0, 0); P.box(2.5, 0.7, 0.34, "#f8fafc", 0, o.hgt - 0.1, 0); P.pop(); }
function silo(P, o) {
  P.push(T(o.x, o.y, o.z)); P.cyl(o.r, o.r, o.hgt, 14, o.color || "#cbd5e1", 0, o.hgt / 2, 0);
  for (let i = 1; i < 5; i++) P.cyl(o.r + 0.06, o.r + 0.06, 0.12, 14, "#94a3b8", 0, i * o.hgt / 5, 0);
  P.add(new THREE.SphereGeometry(o.r, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), "#7f1d1d", T(0, o.hgt, 0)); P.box(0.7, o.hgt, 0.2, "#64748b", o.r + 0.1, o.hgt / 2, 0); P.pop();
}
function flag(P, o) { P.push(T(o.x, o.y, o.z)); P.cyl(0.07, 0.09, o.hgt, 5, "#d1d5db", 0, o.hgt / 2, 0); P.box(1.5, 0.9, 0.05, "#dc2626", 0.75, o.hgt - 0.6, 0); P.pop(); }
function portal(P, o) {
  P.push(T(o.x, o.y, o.z, o.yaw || 0));
  P.box(0.5, 3.2, 0.5, WOOD, -2, 1.6, 0); P.box(0.5, 3.2, 0.5, WOOD, 2, 1.6, 0); P.box(5.0, 0.55, 0.6, WOOD, 0, 3.3, 0); P.box(0.4, 0.4, 0.3, DWOOD, -1.4, 2.9, 0.1, 0.8); P.box(0.4, 0.4, 0.3, DWOOD, 1.4, 2.9, 0.1, 0.8);
  P.box(3.6, 3.0, 0.1, "#0b0b0e", 0, 1.5, -0.2);
  P.box(0.15, 0.1, 6, "#6b7280", -0.5, 0.08, 3.2); P.box(0.15, 0.1, 6, "#6b7280", 0.5, 0.08, 3.2);
  for (let i = 0; i < 6; i++) P.box(1.6, 0.08, 0.18, DWOOD, 0, 0.04, 0.8 + i * 1.0);
  P.box(1.3, 0.7, 0.9, "#57534e", 0, 0.55, 5.0); P.box(1.2, 0.18, 0.8, "#7c6a4a", 0, 0.98, 5.0); P.cyl(0.2, 0.2, 0.1, 8, DSTEEL, 0.5, 0.28, 5.55); P.pop();
}
function pier(P, o) {
  const x = o.x, y = o.y, z0 = o.z0, z1 = o.z1;
  for (let z = z0 + 1; z < z1; z += 3.5) for (const sx of [-1.35, 1.35]) P.box(0.32, y + 2.6, 0.32, DWOOD, x + sx, (y - 2.6) / 2, z);
  for (const sx of [-4.6, 4.6]) for (const z of [z1 - 5.6, z1 - 0.4]) P.box(0.32, y + 2.6, 0.32, DWOOD, x + sx, (y - 2.6) / 2, z);
  for (const sx of [-1.45, 1.45]) { P.box(0.1, 0.1, z1 - z0 - 6, "#c9a374", x + sx, y + 1.0, (z0 + z1 - 6) / 2 - 0.2); for (let z = z0 + 0.5; z < z1 - 6; z += 3) P.box(0.12, 1.0, 0.12, "#a07a4a", x + sx, y + 0.5, z); }
  P.box(0.4, 1.8, 0.4, DWOOD, x - 4.8, y + 0.9, z1 - 0.2); P.box(0.4, 1.8, 0.4, DWOOD, x + 4.8, y + 0.9, z1 - 0.2); P.box(0.3, 0.3, 0.3, "#fde68a", x - 4.8, y + 1.9, z1 - 0.2); P.box(0.3, 0.3, 0.3, "#fde68a", x + 4.8, y + 1.9, z1 - 0.2);
}
function boat(P, o) {
  P.push(T(o.x, o.y, o.z, o.yaw || 0));
  P.box(1.7, 0.55, 3.6, "#b45309", 0, 0.1, 0); P.box(1.2, 0.1, 3.0, "#78350f", 0, 0.4, 0); P.box(0.12, 0.3, 3.6, "#d97706", 0.85, 0.5, 0); P.box(0.12, 0.3, 3.6, "#d97706", -0.85, 0.5, 0);
  P.box(1.7, 0.3, 0.12, "#d97706", 0, 0.5, 1.8); P.box(1.7, 0.3, 0.12, "#d97706", 0, 0.5, -1.8); P.add(new THREE.ConeGeometry(0.85, 1.2, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4), "#b45309", T(0, 0.12, 2.3)); P.box(1.2, 0.08, 0.35, "#92400e", 0, 0.5, 0.3);
  P.strut(0.4, 0.5, -0.4, 1.7, 1.0, -1.7, 0.08, WOOD); P.pop();
}
function gazebo(P, o) {
  P.push(T(o.x, o.y, o.z)); P.add(new THREE.CylinderGeometry(3.4, 3.4, 0.35, 8), "#d6d3d1", T(0, 0.17, 0));
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.39; P.box(0.22, 3.0, 0.22, "#f8fafc", Math.cos(a) * 3.0, 1.85, Math.sin(a) * 3.0); }
  P.add(new THREE.ConeGeometry(4.1, 1.8, 8), "#b91c1c", T(0, 4.55, 0)); P.cyl(0.07, 0.07, 1.1, 5, "#cbd5e1", 0, 5.8, 0); P.pop();
}
function fountain(P, o) {
  P.push(T(o.x, o.y, o.z)); P.cyl(3.4, 3.6, 1.0, 14, "#cbd5e1", 0, 0.5, 0); P.cyl(3.0, 3.0, 0.12, 14, "#38bdf8", 0, 0.98, 0);
  P.cyl(0.4, 0.55, 2.2, 8, "#e2e8f0", 0, 1.9, 0); P.cyl(1.5, 0.6, 0.35, 10, "#e2e8f0", 0, 2.7, 0); P.cyl(1.3, 1.3, 0.1, 10, "#7dd3fc", 0, 2.88, 0); P.add(new THREE.ConeGeometry(0.28, 1.3, 6), "#bae6fd", T(0, 3.5, 0)); P.pop();
}
function conveyor(P, o) {
  P.push(T(o.x, o.y, o.z, o.yaw || 0)); P.strut(0, 0.8, -9, 0, 7.5, 9, 0.7, "#eab308"); P.strut(-0.7, 1.2, -8.5, -0.7, 7.5, 8.8, 0.15, DSTEEL); P.strut(0.7, 1.2, -8.5, 0.7, 7.5, 8.8, 0.15, DSTEEL);
  for (const z of [-8, -3, 2, 7]) { const y = lerp(0.8, 7.5, (z + 9) / 18); P.box(0.2, y, 0.2, DSTEEL, -0.9, y / 2, z); P.box(0.2, y, 0.2, DSTEEL, 0.9, y / 2, z); }
  P.add(new THREE.ConeGeometry(2.6, 3, 9), "#908b83", T(0, 1.5, 11)); P.box(3, 2, 3, "#a8a29e", 0, 1.0, -11); P.pop();
}
function billboardFrame(P, o) {
  P.push(T(o.x, o.y, o.z, o.yaw || 0)); const w = o.w, hh = o.hh, hgt = o.hgt;
  for (const x of [-w * 0.36, w * 0.36]) P.box(0.7, hgt + hh * 0.5, 0.7, "#475569", x, (hgt + hh * 0.5) / 2, -0.5);
  P.box(w + 0.8, 0.5, 0.6, "#334155", 0, hgt - 0.3, -0.25); P.box(w + 0.8, 0.5, 0.6, "#334155", 0, hgt + hh + 0.3, -0.25);
  P.box(0.5, hh + 1.0, 0.6, "#334155", -w / 2 - 0.2, hgt + hh / 2, -0.25); P.box(0.5, hh + 1.0, 0.6, "#334155", w / 2 + 0.2, hgt + hh / 2, -0.25);
  P.box(w, hh, 0.2, "#e2e8f0", 0, hgt + hh / 2, -0.55); // back
  P.box(w + 1, 0.12, 1.6, "#64748b", 0, hgt - 0.6, 0.3); for (const x of [-w * 0.3, 0, w * 0.3]) P.box(0.3, 0.3, 0.3, "#fde68a", x, hgt + hh + 0.8, 0.5);
  P.pop();
}
// ---------------------------------------------------------------------------------------------
// second-wave place decoration (places.js): fair rides, factory plant, mesa tower, observatory domes, alpine roofs,
// bayou cypress + boardwalks, resort palms / slide, harbour docks. All merge into the single deco mesh.
const flipGeo = (g) => { // reverse the winding (and normals) so a concave dish is visible from inside
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const a = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = a; const b = n[i + 3 + k]; n[i + 3 + k] = -n[i + 6 + k]; n[i + 6 + k] = -b; }
  for (let i = 0; i < n.length; i++) n[i] = -n[i];
  return g;
};
// triangles oriented away from an interior point (no need to think about winding when building prisms / cones)
function orientedTris(tris, inner) {
  const pos = [];
  for (const t of tris) {
    let [a, b, c] = t; const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, cx = (a[0] + b[0] + c[0]) / 3 - inner[0], cy = (a[1] + b[1] + c[1]) / 3 - inner[1], cz = (a[2] + b[2] + c[2]) / 3 - inner[2];
    if (nx * cx + ny * cy + nz * cz < 0) { const q = b; b = c; c = q; }
    pos.push(...a, ...b, ...c);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function prism(P, w, d, h, color, x, y, z) { // gable roof, ridge along the longer side
  const hx = w / 2, hz = d / 2, long = w >= d;
  const A = [-hx, 0, -hz], B = [hx, 0, -hz], C = [hx, 0, hz], D = [-hx, 0, hz], R1 = long ? [-hx, h, 0] : [0, h, -hz], R2 = long ? [hx, h, 0] : [0, h, hz];
  const tris = long ? [[A, B, R2], [A, R2, R1], [C, D, R1], [C, R1, R2], [A, R1, D], [B, C, R2]] : [[A, D, R2], [A, R2, R1], [B, C, R2], [B, R2, R1], [A, B, R1], [D, C, R2]];
  P.add(orientedTris(tris, [0, h * 0.3, 0]), color, T(x, y, z));
}
function gableRoof(P, o) {
  P.push(T(o.x, o.y, o.z)); prism(P, o.w, o.d, o.hgt, o.color || "#7f1d1d", 0, 0, 0);
  if (o.snow) prism(P, o.w + 0.2, o.d + 0.2, o.hgt + 0.1, "#f3f7fb", 0, 0.28, 0);
  P.pop();
}
function coneStripes(P, r, h, n, c1, c2, x, y, z) {
  const tris = [], apex = [0, h, 0];
  for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU; P.add(orientedTris([[[Math.cos(a0) * r, 0, Math.sin(a0) * r], [Math.cos(a1) * r, 0, Math.sin(a1) * r], apex]], [0, h * 0.2, 0]), i % 2 ? c1 : c2, T(x, y, z)); }
  void tris;
}
const TAU = Math.PI * 2;
function ferris(P, o) {
  const r = o.r || 13, hy = r + 2.2, N = 20, col = ["#ef4444", "#facc15", "#38bdf8", "#4ade80", "#f472b6", "#fb923c"];
  P.push(T(o.x, o.y, o.z, o.yaw || 0));
  for (const sz of [-1.5, 1.5]) {
    for (let i = 0; i < N; i++) { const a0 = i / N * TAU, a1 = (i + 1) / N * TAU; P.strut(Math.cos(a0) * r, hy + Math.sin(a0) * r, sz, Math.cos(a1) * r, hy + Math.sin(a1) * r, sz, 0.28, i % 2 ? "#f8fafc" : "#dc2626"); }
    for (let i = 0; i < N; i += 2) { const a = i / N * TAU; P.strut(0, hy, sz, Math.cos(a) * r, hy + Math.sin(a) * r, sz, 0.14, "#cbd5e1"); }
    P.strut(-r * 0.62, 0, sz * 1.9, 0, hy, sz, 0.42, "#64748b"); P.strut(r * 0.62, 0, sz * 1.9, 0, hy, sz, 0.42, "#64748b");
  }
  P.add(new THREE.CylinderGeometry(0.9, 0.9, 4.2, 10).rotateX(Math.PI / 2), "#334155", T(0, hy, 0));
  for (let i = 0; i < N; i += 2) { const a = i / N * TAU, gx = Math.cos(a) * r, gy = hy + Math.sin(a) * r; P.strut(gx, gy, -1.5, gx, gy, 1.5, 0.12, "#94a3b8"); P.box(1.7, 1.25, 1.9, col[(i / 2) % col.length], gx, gy - 0.95, 0); P.box(1.9, 0.14, 2.1, "#334155", gx, gy - 0.28, 0); }
  P.box(5, 0.5, 6, "#475569", 0, 0.25, 0); P.pop();
}
function carousel(P, o) {
  const r = o.r || 6.6; P.push(T(o.x, o.y, o.z));
  P.cyl(r, r + 0.1, 0.5, 14, "#d6d3d1", 0, 0.25, 0); P.cyl(0.55, 0.55, 5.2, 8, "#f8fafc", 0, 3.0, 0);
  P.cyl(r + 0.5, r + 0.5, 0.4, 14, "#be123c", 0, 5.2, 0); coneStripes(P, r + 0.9, 2.3, 14, "#fef3c7", "#dc2626", 0, 5.4, 0);
  P.cyl(0.14, 0.14, 1.4, 5, "#facc15", 0, 8.4, 0);
  const hc = ["#f8fafc", "#fbbf24", "#f472b6", "#38bdf8"];
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, x = Math.cos(a) * r * 0.68, z = Math.sin(a) * r * 0.68; P.cyl(0.08, 0.08, 4.3, 4, "#facc15", x, 2.9, z); P.box(0.55, 0.7, 1.4, hc[i % 4], x, 1.5 + (i % 2) * 0.5, z, -a); P.box(0.35, 0.5, 0.35, hc[i % 4], x + Math.cos(a + 1.57) * 0.0, 2.2 + (i % 2) * 0.5, z, -a); }
  P.pop();
}
function bigtop(P, o) {
  P.push(T(o.x, o.y, o.z)); const r = o.r || 11.5, h = o.hgt || 7.5;
  P.cyl(r, r, 1.3, 16, "#be123c", 0, 0.65, 0); coneStripes(P, r, h, 16, "#f8fafc", "#dc2626", 0, 1.2, 0);
  P.cyl(0.12, 0.12, 2.6, 5, "#cbd5e1", 0, 1.2 + h + 1.3, 0); P.box(1.6, 0.9, 0.06, "#facc15", 0.8, 1.2 + h + 2.2, 0); P.pop();
}
function dome(P, o) {
  const r = o.r; P.push(T(o.x, o.y, o.z));
  P.cyl(r + 0.35, r + 0.35, 0.9, 16, "#475569", 0, 0.35, 0);
  P.add(new THREE.SphereGeometry(r, 14, 6, 0, TAU, 0, Math.PI / 2), o.color || "#f8fafc", T(0, 0.8, 0));
  P.box(r * 0.34, r * 0.95, 0.5, "#0f172a", 0, 0.8 + r * 0.62, r * 0.9 - 0.15);
  P.box(r * 0.42, 0.25, 0.7, "#94a3b8", 0, 0.8 + r * 0.08, r * 1.0 - 0.2); P.pop();
}
function dish(P, o) {
  const r = o.r || 8; P.push(T(o.x, o.y, o.z, o.yaw || 0));
  P.cyl(0.9, 1.3, 3.5, 8, "#64748b", 0, 1.75, 0); P.box(2.6, 0.7, 2.6, "#475569", 0, 3.8, 0);
  const cap = new THREE.SphereGeometry(r * 1.25, 22, 6, 0, TAU, 0, 0.86).toNonIndexed(); cap.computeVertexNormals();
  const g = new THREE.Matrix4().compose(new THREE.Vector3(0, 4.6 + r * 1.25, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI - 0.7, 0, 0)), new THREE.Vector3(1, 1, 1));
  P.add(cap, "#f1f5f9", g); P.add(flipGeo(cap.clone()), "#cbd5e1", g);
  P.strut(0, 5.4, 0, 0, 5.4 + r * 0.8, r * 0.38, 0.22, "#94a3b8"); P.box(0.7, 0.7, 0.7, "#ef4444", 0, 5.4 + r * 0.82, r * 0.4); P.pop();
}
function stack(P, o) {
  const h = o.hgt || 34, r = o.r || 1.7; P.push(T(o.x, o.y, o.z)); const n = 6;
  for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; P.add(new THREE.CylinderGeometry(lerp(r * 1.5, r, t1), lerp(r * 1.5, r, t0), h / n + 0.02, 12), i % 2 ? "#f8fafc" : "#dc2626", T(0, (t0 + t1) * h / 2, 0)); }
  P.cyl(r * 1.1, r * 1.1, 0.5, 12, "#1f2937", 0, h + 0.1, 0); P.cyl(r * 2.2, r * 2.2, 1.2, 12, "#78716c", 0, 0.6, 0);
  for (let i = 0; i < 3; i++) P.add(new THREE.SphereGeometry(1.2 + i * 0.5, 7, 5), "#e5e7eb", T(0.8 * i, h + 2 + i * 2.2, 0.5 * i)); P.pop();
}
function vat(P, o) {
  const r = o.r, h = o.hgt; P.push(T(o.x, o.y, o.z));
  P.cyl(r, r, h, 10, "#a8b4bd", 0, h / 2, 0); for (const f of [0.45]) P.cyl(r + 0.1, r + 0.1, 0.2, 10, "#64748b", 0, h * f, 0);
  P.cyl(r + 0.2, r + 0.2, 0.4, 10, "#475569", 0, h, 0); P.cyl(r - 0.3, r - 0.3, 0.18, 10, o.color || "#4ade80", 0, h + 0.1, 0);
  P.box(0.5, h, 0.12, "#334155", r + 0.1, h / 2, 0); P.cyl(0.25, 0.25, 2.2, 6, "#e2e8f0", -r * 0.5, h + 1.2, r * 0.3); P.pop();
}
function giantjar(P, o) {
  const h = o.hgt || 11, r = h * 0.3; P.push(T(o.x, o.y, o.z, o.yaw || 0));
  P.add(new THREE.CylinderGeometry(r, r * 1.04, h * 0.7, 16), "#b6e3cf", T(0, h * 0.35, 0)); P.cyl(r * 0.68, r, h * 0.12, 16, "#b6e3cf", 0, h * 0.76, 0);
  P.cyl(r * 0.7, r * 0.7, h * 0.07, 16, "#15803d", 0, h * 0.84, 0);
  P.add(new THREE.CylinderGeometry(r * 1.06, r * 1.06, h * 0.26, 16), "#fb923c", T(0, h * 0.33, 0)); P.add(new THREE.CylinderGeometry(r * 1.08, r * 1.08, h * 0.04, 16), "#fef3c7", T(0, h * 0.2, 0)); P.add(new THREE.CylinderGeometry(r * 1.08, r * 1.08, h * 0.04, 16), "#fef3c7", T(0, h * 0.46, 0));
  const pk = new THREE.CapsuleGeometry(r * 0.42, h * 0.38, 4, 10);
  P.add(pk, "#4f9a2a", new THREE.Matrix4().compose(new THREE.Vector3(r * 0.1, h * 0.92, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.28)), new THREE.Vector3(1, 1, 1)));
  for (let i = 0; i < 7; i++) P.add(new THREE.SphereGeometry(0.22, 5, 4), "#2f6b17", T(r * 0.1 + Math.sin(i * 2.1) * r * 0.36, h * 0.82 + i * 0.5, Math.cos(i * 2.1) * r * 0.36)); P.pop();
}
function skilift(P, o) {
  const pts = o.pts; let prev = o.base ? [o.base[0], o.base[2], o.base[1]] : null; const hgt = 9;
  pts.forEach(([x, z, y], i) => {
    P.push(T(x, y, z)); P.box(0.5, hgt, 0.5, "#64748b", 0, hgt / 2, 0); P.box(3.4, 0.3, 0.3, "#475569", 0, hgt - 0.3, 0); P.box(0.7, 0.7, 0.7, "#334155", 0, hgt - 0.1, 0); P.pop();
    const cur = [x, y + hgt - 0.3, z];
    if (prev) for (const s of [-1.5, 1.5]) { P.strut(prev[0] + s, prev[1], prev[2], cur[0] + s, cur[1], cur[2], 0.07, "#1f2937"); }
    if (prev && i > 0) { const m = [(prev[0] + cur[0]) / 2, (prev[1] + cur[1]) / 2 - 1.8, (prev[2] + cur[2]) / 2]; P.strut(m[0] - 1.5, m[1] + 1.7, m[2], m[0] - 1.5, m[1] + 0.2, m[2], 0.06, "#1f2937"); P.box(1.0, 0.6, 1.2, i % 2 ? "#ef4444" : "#facc15", m[0] - 1.5, m[1], m[2]); }
    prev = cur;
  });
}
function cypress(P, o) {
  const s = o.s || 1; P.push(T(o.x, o.y, o.z, o.yaw || 0, s));
  P.add(new THREE.CylinderGeometry(0.34, 0.95, 6.4, 6), "#6b5238", T(0, 3.1, 0)); for (let i = 0; i < 2; i++) { const a = i * 3.1; P.add(new THREE.ConeGeometry(0.28, 1.0, 4), "#6b5238", T(Math.cos(a) * 1.3, 0.4, Math.sin(a) * 1.3)); }
  P.add(new THREE.SphereGeometry(2.9, 6, 4).scale(1, 0.5, 1), "#456b3a", T(0, 6.5, 0)); P.add(new THREE.SphereGeometry(1.9, 5, 4).scale(1, 0.55, 1), "#56793f", T(0.6, 7.6, -0.4));
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.3; P.box(0.09, 1.7 + (i % 2) * 0.6, 0.09, "#a3b072", Math.cos(a) * 2.5, 5.3, Math.sin(a) * 2.5); } P.pop();
}
function cactus(P, o) {
  const s = o.s || 1; P.push(T(o.x, o.y, o.z, o.yaw || 0, s)); const G1 = "#4f8f45";
  P.add(new THREE.CylinderGeometry(0.32, 0.38, 3.4, 5), G1, T(0, 1.7, 0));
  P.box(1.0, 0.45, 0.45, G1, 0.55, 1.6, 0); P.box(0.4, 1.3, 0.4, G1, 1.0, 2.2, 0); P.box(0.9, 0.4, 0.4, G1, -0.45, 2.0, 0); P.box(0.36, 1.0, 0.36, G1, -0.9, 2.5, 0); P.pop();
}
function wtower(P, o) {
  const h = o.hgt || 17, r = o.r || 5; P.push(T(o.x, o.y, o.z));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.strut(sx * 3.6, 0, sz * 3.6, sx * 2.9, h, sz * 2.9, 0.34, "#6b4a2a");
  for (const lv of [0.3, 0.6, 0.9]) { const k = 3.6 - 0.7 * lv, y = h * lv; P.strut(-k, y, -k, k, y, -k, 0.16, "#8a5a2e"); P.strut(-k, y, k, k, y, k, 0.16, "#8a5a2e"); P.strut(-k, y, -k, -k, y, k, 0.16, "#8a5a2e"); P.strut(k, y, -k, k, y, k, 0.16, "#8a5a2e"); }
  P.strut(-3.6, 0, -3.6, 2.6, h * 0.6, -2.6, 0.12, "#8a5a2e"); P.strut(3.6, 0, 3.6, -2.6, h * 0.6, 2.6, 0.12, "#8a5a2e");
  P.cyl(r, r, 4.8, 14, "#b45f3a", 0, h + 2.4, 0); for (const f of [0.2, 0.5, 0.8]) P.cyl(r + 0.1, r + 0.1, 0.18, 14, "#3f2a1a", 0, h + 4.8 * f, 0);
  P.add(new THREE.ConeGeometry(r + 0.5, 2.2, 14), "#7c2d12", T(0, h + 5.9, 0)); P.box(0.3, h + 4.8, 0.3, "#6b4a2a", r + 0.2, (h + 4.8) / 2, 0); P.pop();
}
function windmill(P, o) {
  const h = o.hgt || 13; P.push(T(o.x, o.y, o.z));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.strut(sx * 1.8, 0, sz * 1.8, sx * 0.5, h, sz * 0.5, 0.2, "#a8a29e");
  for (const lv of [0.25, 0.5, 0.75]) { const k = 1.8 - 1.3 * lv, y = h * lv; P.strut(-k, y, -k, k, y, k, 0.1, "#94a3b8"); P.strut(k, y, -k, -k, y, k, 0.1, "#94a3b8"); }
  P.box(1.2, 1.1, 2.4, "#78716c", 0, h + 0.3, 0); P.cyl(0.35, 0.35, 0.6, 6, "#64748b", 0, h + 0.3, 1.5);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; P.strut(Math.cos(a) * 0.3, h + 0.3 + Math.sin(a) * 0.3, 1.8, Math.cos(a) * 3.1, h + 0.3 + Math.sin(a) * 3.1, 1.8, 0.28, i % 2 ? "#e2e8f0" : "#b45f3a"); }
  P.strut(0, h + 0.3, -1.2, 0, h + 0.8, -4.2, 0.1, "#6b7280"); P.box(0.1, 1.5, 2.2, "#dc2626", 0, h + 0.9, -3.4); P.pop();
}
function dock(P, o) { // straight pier along one axis, any length; local z runs along the deck
  const dx = o.x1 - o.x0, dz = o.z1 - o.z0, L = Math.hypot(dx, dz), w = o.w || 3, y = o.y, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
  P.push(T(cx, 0, cz, Math.abs(dx) > Math.abs(dz) ? Math.PI / 2 : 0));
  P.box(w, 0.3, L, "#a07a4a", 0, y - 0.15, 0); P.box(w * 0.5, 0.05, L, "#8a6636", 0, y + 0.01, 0);
  for (let z = -L / 2 + 1; z <= L / 2; z += 5) for (const s of [-1, 1]) { P.box(0.34, y + 3.2, 0.34, DWOOD, s * (w / 2 - 0.2), (y - 3.2) / 2, z); if (z < L / 2 - 4) P.box(0.3, 1.1, 0.3, WOOD, s * (w / 2 - 0.05), y + 0.55, z); }
  for (const s of [-1, 1]) P.box(0.1, 0.1, L, "#c9a374", s * (w / 2 - 0.05), y + 1.05, 0);
  P.pop();
}
function boardwalk(P, o) {
  const dx = o.x1 - o.x0, dz = o.z1 - o.z0, L = Math.hypot(dx, dz), w = o.w || 2.6, y = o.y, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
  P.push(T(cx, 0, cz, Math.abs(dx) > Math.abs(dz) ? Math.PI / 2 : 0));
  P.box(w, 0.22, L, "#a98558", 0, y - 0.11, 0); P.box(w * 0.5, 0.05, L, "#98744a", 0, y + 0.01, 0);
  for (let z = -L / 2 + 0.8; z <= L / 2; z += 8) for (const s of [-1, 1]) P.box(0.26, y + 2.4, 0.26, DWOOD, s * (w / 2 - 0.15), (y - 2.4) / 2, z);
  if (o.rail) { for (const s of [-1, 1]) { P.box(0.07, 0.08, L, "#c9a374", s * (w / 2 - 0.05), y + 0.9, 0); for (let z = -L / 2 + 0.8; z <= L / 2; z += 6) P.box(0.18, 0.9, 0.18, WOOD, s * (w / 2 - 0.05), y + 0.45, z); } }
  P.pop();
}
function crane(P, o) {
  P.push(T(o.x, o.y, o.z, o.yaw || 0)); const h = o.hgt || 9;
  P.box(2.6, 0.6, 2.6, "#475569", 0, 0.3, 0); for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.strut(sx * 1.1, 0.5, sz * 1.1, sx * 0.5, h, sz * 0.5, 0.2, "#f59e0b");
  P.box(1.6, 1.4, 1.6, "#f59e0b", 0, h + 0.7, 0); P.strut(0, h + 1.2, 0, 0, h + 0.4, 7.5, 0.4, "#f59e0b"); P.strut(0, h + 1.0, 0, 0, h + 2.6, -2.6, 0.3, "#475569");
  P.strut(0, h + 0.5, 7.2, 0, 1.6, 7.2, 0.05, "#111827"); P.box(0.9, 0.5, 0.9, "#ef4444", 0, 1.4, 7.2); P.pop();
}
function beacon(P, o) {
  const r = o.r || 3; P.push(T(o.x, o.y, o.z));
  P.cyl(r + 0.7, r + 0.7, 0.35, 12, "#1f2937", 0, 0.17, 0); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; P.box(0.12, 0.8, 0.12, "#1f2937", Math.cos(a) * (r + 0.55), 0.7, Math.sin(a) * (r + 0.55)); }
  P.cyl(r * 0.62, r * 0.62, 2.3, 10, "#fff4b8", 0, 1.5, 0); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.7; P.box(0.14, 2.3, 0.14, "#1f2937", Math.cos(a) * r * 0.62, 1.5, Math.sin(a) * r * 0.62); }
  P.add(new THREE.ConeGeometry(r * 0.85, 1.8, 10), "#b91c1c", T(0, 3.55, 0)); P.cyl(0.07, 0.07, 1.2, 4, "#cbd5e1", 0, 4.9, 0); P.pop();
}
function palm(P, o) {
  const s = o.s || 1; P.push(T(o.x, o.y, o.z, o.yaw || 0, s)); const lean = 0.35;
  for (let i = 0; i < 3; i++) P.strut(lean * i * 0.5, i * 2.0, 0, lean * (i + 1) * 0.5, (i + 1) * 2.0, 0, 0.5 - i * 0.09, "#8a6a47");
  const tx = lean * 1.5, ty = 6.0;
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; P.strut(tx, ty, 0, tx + Math.cos(a) * 4.0, ty - 1.6, Math.sin(a) * 4.0, 0.34, i % 2 ? "#3f9a4a" : "#2f8a3e"); }
  P.box(0.6, 0.6, 0.6, "#6b4a2a", tx, ty - 0.4, 0); P.pop();
}
function umbrella(P, o) { P.push(T(o.x, o.y, o.z)); P.cyl(0.05, 0.05, 2.6, 4, "#e2e8f0", 0, 1.3, 0); P.add(new THREE.ConeGeometry(1.7, 0.7, 8), o.color || "#ef4444", T(0, 2.75, 0)); P.pop(); }
function slide(P, o) {
  const h = o.hgt || 14; P.push(T(o.x, o.y, o.z)); const cols = ["#38bdf8", "#f472b6", "#facc15"];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.strut(sx * 2.8, 0, sz * 2.8, sx * 2.4, h, sz * 2.4, 0.34, "#e2e8f0");
  for (const lv of [0.35, 0.7]) P.box(5.8 - lv, 0.2, 5.8 - lv, "#cbd5e1", 0, h * lv, 0);
  P.box(6.2, 0.35, 6.2, "#f1f5f9", 0, h, 0); P.add(new THREE.ConeGeometry(4.0, 1.6, 4).rotateY(Math.PI / 4), "#0ea5e9", T(0, h + 1.2, 0));
  const n = 28; let px = 4.6, py = h - 0.6, pz = 0;
  for (let i = 1; i <= n; i++) { const t = i / n, a = t * TAU * 2.2, r = 5.6 + t * 1.2, x = Math.cos(a) * r, z = Math.sin(a) * r, y = h - 0.6 - t * (h - 1.2); P.strut(px, py, pz, x, y, z, 1.25, cols[i % 3]); px = x; py = y; pz = z; }
  P.pop();
}
function arch(P, o) {
  const w = o.w || 14, h = o.hgt || 7.5; P.push(T(o.x, o.y, o.z, o.yaw || 0));
  for (const s of [-1, 1]) { P.box(1.0, h, 1.0, "#fde68a", s * w / 2, h / 2, 0); P.box(1.5, 0.6, 1.5, "#dc2626", s * w / 2, 0.3, 0); P.add(new THREE.SphereGeometry(0.7, 8, 6), "#dc2626", T(s * w / 2, h + 0.5, 0)); }
  P.box(w + 1.4, 1.8, 0.7, "#dc2626", 0, h + 0.2, 0); P.box(w + 1.5, 0.3, 0.8, "#fde68a", 0, h + 1.2, 0); P.box(w - 1, 0.9, 0.8, "#facc15", 0, h + 0.1, 0.05);
  for (let i = 0; i < 5; i++) P.add(new THREE.SphereGeometry(0.26, 5, 3), "#fff7c2", T(-w / 2 + 0.5 + i * (w - 1) / 4, h - 0.9, 0.45)); P.pop();
}
function coaster(P, o) {
  const L = o.len || 44; P.push(T(o.x, o.y, o.z, o.yaw || 0)); const n = Math.round(L / 2.4), hy = (t) => 1.6 + 11 * Math.abs(Math.sin(t * Math.PI * 1.5)) * (t < 0.67 ? 1 : 0.8);
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = -L / 2 + t * L, y = hy(t);
    if (prev) for (const s of [-0.7, 0.7]) P.strut(s, prev[0], prev[1], s, y, z, 0.22, "#dc2626");
    if (i % 2 === 0) { P.box(0.3, y, 0.3, "#f8fafc", -0.9, y / 2, z); P.box(0.3, y, 0.3, "#f8fafc", 0.9, y / 2, z); P.box(1.9, 0.2, 0.25, "#475569", 0, y * 0.5, z); P.box(1.9, 0.2, 0.3, "#334155", 0, y - 0.2, z); }
    prev = [y, z];
  }
  for (let k = 0; k < 3; k++) { const t = 0.18 - k * 0.04, z = -L / 2 + t * L; P.box(1.5, 0.7, 1.7, ["#facc15", "#38bdf8", "#4ade80"][k], 0, hy(t) + 0.6, z); }
  P.pop();
}
function gantry(P, o) {
  const L = o.len || 24, h = o.hgt || 6; P.push(T(o.x, o.y, o.z, o.yaw || 0));
  P.box(1.7, 0.35, L, "#475569", 0, h, 0); P.box(0.2, 0.7, L, "#94a3b8", -0.8, h + 0.4, 0); P.box(0.2, 0.7, L, "#94a3b8", 0.8, h + 0.4, 0);
  for (let z = -L / 2 + 1; z <= L / 2; z += 5) { P.box(0.3, h, 0.3, "#64748b", -0.8, h / 2, z); P.box(0.3, h, 0.3, "#64748b", 0.8, h / 2, z); P.box(1.9, 0.2, 0.2, "#64748b", 0, h * 0.55, z); }
  for (let z = -L / 2 + 1.2; z < L / 2; z += 4.4) P.box(0.4, 0.4, 1.1, "#5fa83a", 0, h + 0.55, z);
  P.pop();
}
function tallsign(P, o) {
  const w = o.w || 11; P.push(T(o.x, o.y, o.z)); P.box(w * 0.8, 0.5, 0.5, "#475569", 0, 0.25, 0);
  P.add(new THREE.CylinderGeometry(2.6, 2.6, 0.5, 18).rotateX(Math.PI / 2), o.color || "#fde047", T(0, 3.2, 0));
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; P.strut(Math.cos(a) * 3.1, 3.2 + Math.sin(a) * 3.1, 0, Math.cos(a) * 4.5, 3.2 + Math.sin(a) * 4.5, 0, 0.5, "#f97316"); }
  P.strut(-2, 0.4, 0, -1.2, 1.0, 0, 0.3, "#475569"); P.strut(2, 0.4, 0, 1.2, 1.0, 0, 0.3, "#475569"); P.pop();
}
const DECO = { pylon, radio, turbine: turbineTower, tent, firepit, canopy, pump, pricesign, silo, flag, portal, pier, boat, gazebo, fountain, conveyor, billboard: billboardFrame,
  gable: gableRoof, ferris, carousel, bigtop, dome, dish, stack, vat, giantjar, skilift, cypress, cactus, wtower, windmill, dock, boardwalk, crane, beacon, palm, umbrella, slide, arch, coaster, gantry, tallsign };

function bridges(P, W) {
  for (const b of W.bridges || []) {
    const hl = b.len / 2, hw = b.w / 2, y = b.y;
    P.push(T(b.x, 0, b.z, b.alongX ? Math.PI / 2 : 0));
    // local: bridge runs along z with half-length hl
    P.box(b.w - 0.5, 0.05, b.len - 0.2, "#4a4f57", 0, y + 0.03, 0);
    P.box(0.12, 0.02, b.len - 1, "#e9d24a", 0, y + 0.07, 0);
    for (const sx of [-1, 1]) {
      P.box(0.16, 0.16, b.len, "#c9a374", sx * (hw - 0.15), y + 1.1, 0); P.box(0.14, 0.14, b.len, "#a07a4a", sx * (hw - 0.15), y + 0.55, 0);
      for (let z = -hl + 0.4; z <= hl - 0.3; z += 3) P.box(0.2, 1.1, 0.2, "#7a5632", sx * (hw - 0.15), y + 0.55, z);
    }
    const n = Math.max(2, Math.round(b.len / 9));
    for (let i = 1; i < n; i++) { const z = -hl + (b.len * i) / n; for (const sx of [-1, 1]) P.box(0.7, y + 3.2, 0.7, "#6b6256", sx * (hw - 0.8), (y - 3.2) / 2, z); P.box(b.w, 0.4, 0.5, "#6b6256", 0, y - 0.65, z); }
    P.pop();
  }
}
function wires(P, W) {
  for (const w of W.wires || []) {
    const L = Math.hypot(w[3] - w[0], w[5] - w[2]), sag = Math.min(2.6, L * 0.035), n = 5; let px = w[0], py = w[1], pz = w[2];
    for (let i = 1; i <= n; i++) { const t = i / n, x = lerp(w[0], w[3], t), z = lerp(w[2], w[5], t), y = lerp(w[1], w[4], t) - sag * 4 * t * (1 - t); P.strut(px, py, pz, x, y, z, 0.07, "#1f2937"); px = x; py = y; pz = z; }
  }
}

// ---------------------------------------------------------------------------------------------
export function buildDetail(W, group, opts) {
  const { hiShadow, stdMat } = opts;
  const out = { blades: null, bladeData: [] };
  const P = new Part();
  const kst = {};
  for (const d of W.deco || []) { const f = DECO[d.k]; if (f) { const n0 = P.g.length; let t0 = 0; for (let i = 0; i < n0; i++) t0 += 0; f(P, d); let t = 0; for (let i = n0; i < P.g.length; i++) t += P.g[i].attributes.position.count / 3; kst[d.k] = (kst[d.k] || 0) + t; } }
  out.decoTris = kst;
  bridges(P, W); wires(P, W);
  // sign posts
  const sgn = W.signs || [];
  for (const s of sgn) {
    const n = [Math.sin(s.yaw), Math.cos(s.yaw)], t = [n[1], -n[0]], y0 = 0, gy = (W._groundY ? W._groundY(s.x, s.z) : opts.H(s.x, s.z));
    P.push(T(s.x, gy, s.z, s.yaw)); const h = s.big ? 2.8 : 2.4;
    P.box(0.14, h, 0.14, "#64748b", -s.w * 0.36, h / 2, -0.08); P.box(0.14, h, 0.14, "#64748b", s.w * 0.36, h / 2, -0.08);
    P.box(s.w + 0.18, s.h + 0.18, 0.08, "#e2e8f0", 0, h + s.h / 2 - 0.2, -0.05); P.pop();
  }
  const geo = P.geo();
  if (geo) { const m = new THREE.Mesh(geo, stdMat({ roughness: 0.75, metalness: 0.1 })); m.castShadow = hiShadow; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); out.deco = m; }
  // sign faces (atlas)
  if (sgn.length) {
    const { tex, map } = signAtlas(sgn), pos = [], uv = [], idx = [];
    for (const s of sgn) {
      const gy = opts.H(s.x, s.z), h = s.big ? 2.8 : 2.4, cx = s.x, cz = s.z, nx = Math.sin(s.yaw), nz = Math.cos(s.yaw), tx = nz, tz = -nx;
      const r = map.get(s.text); if (!r) continue; const o = pos.length / 3, y0 = gy + h - 0.2, y1 = y0 + s.h, hw = s.w / 2;
      const px = cx + nx * 0.02, pz = cz + nz * 0.02;
      // left/right in sign-local x: right vector = (cos yaw, -sin yaw) for a sign whose normal is (sin yaw, cos yaw)
      pos.push(px - tx * hw, y0, pz - tz * hw, px + tx * hw, y0, pz + tz * hw, px + tx * hw, y1, pz + tz * hw, px - tx * hw, y1, pz - tz * hw);
      uv.push(r[0], r[1] + r[3], r[0] + r[2], r[1] + r[3], r[0] + r[2], r[1], r[0], r[1]);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0, emissive: 0x0a2418, emissiveIntensity: 0.25 })); m.receiveShadow = true; group.add(m); out.signs = m;
  }
  // billboards
  const bb = (W.deco || []).filter((d) => d.k === "billboard");
  if (bb.length) {
    const pos = [], uv = [], idx = [];
    for (const d of bb) {
      const nx = Math.sin(d.yaw), nz = Math.cos(d.yaw), tx = nz, tz = -nx, o = pos.length / 3, y0 = d.y + d.hgt, y1 = y0 + d.hh, hw = d.w / 2, px = d.x + nx * 0.1, pz = d.z + nz * 0.1;
      pos.push(px - tx * hw, y0, pz - tz * hw, px + tx * hw, y0, pz + tz * hw, px + tx * hw, y1, pz + tz * hw, px - tx * hw, y1, pz - tz * hw); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: billboardTex(), roughness: 0.7, emissive: 0x223344, emissiveIntensity: 0.2 })); m.receiveShadow = true; group.add(m); out.billboard = m;
  }
  // turbine blades (instanced, spun every frame)
  const tb = (W.deco || []).filter((d) => d.k === "turbine");
  if (tb.length) {
    const bp = new Part();
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; bp.push(new THREE.Matrix4().makeRotationZ(a)); bp.add(new THREE.BoxGeometry(0.9, 21, 0.28), "#f4f6f8", T(0, 11.2, 0)); bp.add(new THREE.BoxGeometry(0.5, 7, 0.3), "#e2e8f0", T(0.4, 18, 0)); bp.pop(); }
    bp.add(new THREE.SphereGeometry(1.15, 10, 8), "#dc2626", T(0, 0, 0));
    const inst = new THREE.InstancedMesh(bp.geo(), stdMat({ roughness: 0.6 }), tb.length); inst.frustumCulled = false; inst.castShadow = hiShadow; inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(inst); out.blades = inst; out.bladeData = tb.map((d, i) => ({ x: d.x, y: d.y + d.hgt + 0.4, z: d.z, ph: d.ph || i, yaw: 0.9 }));
  }
  return out;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qz = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3(), _ax = new THREE.Vector3(0, 1, 0), _az = new THREE.Vector3(0, 0, 1);
export function updateDetail(D, t) {
  if (!D || !D.blades) return;
  D.bladeData.forEach((b, i) => {
    _q.setFromAxisAngle(_ax, b.yaw); _qz.setFromAxisAngle(_az, t * 0.9 + b.ph); _q.multiply(_qz);
    _p.set(b.x + Math.sin(b.yaw) * 3.0, b.y, b.z + Math.cos(b.yaw) * 3.0); _m.compose(_p, _q, _s); D.blades.setMatrixAt(i, _m);
  });
  D.blades.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------------------------
// road ribbons: crisp near-field road surfaces draped on the terrain mesh (the painted ground keeps the far view and
// the soft shoulders). Markings are drawn in the shader from (across, along) metres. One merged mesh, no shadows.
export function buildRoadRibbons(W, group, opts) {
  const { Hm, mat } = opts, roads = W.roads || [];
  const onBridge = (x, z) => { for (const b of W.bridges || []) { const hl = b.len / 2 + 0.5, hw = b.w / 2 + 1; if (Math.abs(x - b.x) < (b.alongX ? hl : hw) && Math.abs(z - b.z) < (b.alongX ? hw : hl)) return true; } return false; };
  // split into ~240 m cells so off-screen stretches are frustum culled
  const CELLS = new Map(), CS = 240;
  const cellOf = (x, z) => { const k = Math.floor(x / CS) + "," + Math.floor(z / CS); let c = CELLS.get(k); if (!c) CELLS.set(k, c = { pos: [], nor: [], uv: [], inf: [], col: [], idx: [] }); return c; };
  const ACR = [-1, -0.5, 0, 0.5, 1], NA = ACR.length;
  const order = roads.slice().sort((a, b) => (a.highway ? 1 : 0) - (b.highway ? 1 : 0) || a.w - b.w);
  order.forEach((r, rank) => {
    const kind = r.type !== "asphalt" ? 0 : r.highway ? 2 : r.ring ? 3 : 1, hw = r.w / 2, lift = 0.06 + rank * 0.0015;
    const P = [];
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 1.6));
      for (let k = 0; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    if (r.pts.length) P.push(r.pts[r.pts.length - 1]);
    if (P.length < 2) return;
    // cross sections (null on bridges)
    let along = 0; const X = [];
    for (let i = 0; i < P.length; i++) {
      const p = P[i], a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)];
      if (i > 0) along += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]);
      if (onBridge(p[0], p[1])) { X.push(null); continue; }
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      X.push(ACR.map((t) => { const x = p[0] - dz * hw * t, z = p[1] + dx * hw * t; return [x, Hm(x, z) + lift, z, hw * t, along]; }));
    }
    for (let i = 1; i < X.length; i++) {
      const A = X[i - 1], B = X[i]; if (!A || !B) continue;
      const c = cellOf((A[2][0] + B[2][0]) / 2, (A[2][2] + B[2][2]) / 2), base = c.pos.length / 3;
      for (const S of [A, B]) for (const v of S) { c.pos.push(v[0], v[1], v[2]); c.nor.push(0, 1, 0); c.uv.push(v[3], v[4]); c.inf.push(hw, kind); c.col.push(1, 1, 1); }
      for (let k = 0; k < NA - 1; k++) { const p0 = base + k, p1 = base + k + 1, q0 = base + NA + k, q1 = base + NA + k + 1; c.idx.push(p0, p1, q0, p1, q1, q0); }
    }
  });
  const out = [];
  for (const c of CELLS.values()) {
    if (!c.idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(c.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(c.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(c.uv, 2)); g.setAttribute("rinfo", new THREE.Float32BufferAttribute(c.inf, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(c.col, 3));
    g.setIndex(c.pos.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(c.idx, 1) : new THREE.Uint16BufferAttribute(c.idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); out.push(m);
  }
  return out;
}
