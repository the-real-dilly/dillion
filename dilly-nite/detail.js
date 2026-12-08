// DILLY NITE - render-side map detail: painted ground texture (roads, fields, plazas, rails), landmark / bridge /
// pylon geometry merged into a handful of meshes, street-sign atlas, pickle billboard, spinning turbine blades.
// Everything is built once from the world data (W.roads, W.deco, W.signs ...) and costs ~6 extra draw calls.
import * as THREE from "three";
import { mergeBufferGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";
import { clamp, lerp } from "./util.js?v=20261208233859";
import { SEA } from "./data.js?v=20261208233859";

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
export function paintGround(W, ext, size) {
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
      // Soft concrete base underlay (crisp 3D tiled plaza slab sits directly above)
      const r = p.r * S, cx = px(p.x), cz = pz(p.z);
      g.fillStyle = "#9da3ac"; g.beginPath(); g.arc(cx, cz, r + 0.8 * S, 0, Math.PI * 2); g.fill();
    } else if (p.t === "rail") {
      const dx = p.x1 - p.x0, dz = p.z1 - p.z0, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L;
      g.lineCap = "butt"; g.strokeStyle = "#6b5a46"; g.setLineDash([0.5 * S, 0.9 * S]); g.beginPath(); // sleepers (short dashes, wide stroke)
      g.lineWidth = 2.6 * S; g.moveTo(px(p.x0), pz(p.z0)); g.lineTo(px(p.x1), pz(p.z1)); g.stroke(); g.setLineDash([]); g.lineCap = "round";
      g.strokeStyle = "#a8a29a"; g.lineWidth = 0.9 * S; g.beginPath(); g.moveTo(px(p.x0), pz(p.z0)); g.lineTo(px(p.x1), pz(p.z1)); g.stroke();
      g.strokeStyle = "#3d3a36"; g.lineWidth = 0.22 * S;
      for (const o of [-0.72, 0.72]) { g.beginPath(); g.moveTo(px(p.x0 + nx * o), pz(p.z0 + nz * o)); g.lineTo(px(p.x1 + nx * o), pz(p.z1 + nz * o)); g.stroke(); }
    }
  }
  // roads: subtle terrain-blended verge under 3D asphalt ribbons; dirt tracks stay painted cleanly on terrain
  const onBridge = (x, z) => { for (const b of W.bridges || []) { const hl = b.len / 2 + 1, hw = b.w / 2 + 1; if (Math.abs(x - b.x) < (b.alongX ? hl : hw) && Math.abs(z - b.z) < (b.alongX ? hw : hl)) return true; } return false; };
  const roads = W.roads || [];
  const runs = (r) => { const out = []; let cur = []; for (const p of r.pts) { if (onBridge(p[0], p[1])) { if (cur.length > 1) out.push(cur); cur = []; } else cur.push(p); } if (cur.length > 1) out.push(cur); return out; };
  const order = roads.slice().sort((a, b) => (a.w - b.w));
  for (const r of order) for (const pts of runs(r)) {
    if (r.type === "asphalt") {
      // Narrow subtle concrete/gravel shoulder underlay directly beneath the 3D asphalt ribbon
      poly(pts, r.w + 0.9, "rgba(116,120,126,0.62)");
    } else {
      poly(pts, r.w + 1.2, "rgba(168,138,92,0.52)");
      poly(pts, r.w, "#b5925b");
      for (const o of [-0.9, 0.9]) {
        const off = pts.map((p, i) => {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
          return [p[0] + (-dz / l) * o, p[1] + (dx / l) * o];
        });
        poly(off, 0.52, "rgba(110,86,52,0.36)");
      }
    }
  }
  const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.flipY = false; tex.premultiplyAlpha = true; tex.anisotropy = 8; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  return tex;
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
const DECO = { pylon, radio, turbine: turbineTower, tent, firepit, canopy, pump, pricesign, silo, flag, portal, pier, boat, gazebo, fountain, conveyor, billboard: billboardFrame };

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
// Crisp tiled 3D roads, raised concrete curbs, tiled town plazas, crosswalks & street clutter
function makeRoadTextures() {
  const mk = (w, h, draw, srgb = true) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    return t;
  };
  const asphaltColor = mk(512, 512, (g, w, h) => {
    g.fillStyle = "#4b4d50"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(28, 28, 30, 0.24)";
    for (const lx of [0.22, 0.36, 0.64, 0.78]) g.fillRect(lx * w - 16, 0, 32, h);
    for (let i = 0; i < 6500; i++) {
      const x = hash(i, 11) * w, y = hash(i, 29) * h;
      const v = 54 + ((hash(i, 47) * 44) | 0);
      g.fillStyle = `rgb(${v + 1},${v},${v - 1})`;
      g.fillRect(x, y, 2, 2);
    }
    g.strokeStyle = "rgba(22, 22, 24, 0.38)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w * 0.14, 0); g.lineTo(w * 0.16, h * 0.45); g.lineTo(w * 0.13, h); g.stroke();
    g.beginPath(); g.moveTo(w * 0.84, 0); g.lineTo(w * 0.81, h * 0.62); g.lineTo(w * 0.85, h); g.stroke();
    g.fillStyle = "rgba(244, 246, 248, 0.90)";
    g.fillRect(w * 0.055, 0, 10, h);
    g.fillRect(w * 0.945 - 10, 0, 10, h);
    g.fillStyle = "#f4cf3e";
    g.fillRect(w * 0.5 - 8, h * 0.08, 16, h * 0.36);
    g.fillRect(w * 0.5 - 8, h * 0.58, 16, h * 0.36);
    const gl = g.createLinearGradient(0, 0, w * 0.055, 0);
    gl.addColorStop(0, "rgba(18,18,22,0.45)"); gl.addColorStop(1, "rgba(18,18,22,0)");
    g.fillStyle = gl; g.fillRect(0, 0, w * 0.055, h);
    const gr = g.createLinearGradient(w, 0, w * 0.945, 0);
    gr.addColorStop(0, "rgba(18,18,22,0.45)"); gr.addColorStop(1, "rgba(18,18,22,0)");
    g.fillStyle = gr; g.fillRect(w * 0.945, 0, w * 0.055, h);
  }, true);

  const asphaltBump = mk(256, 256, (g, w, h) => {
    g.fillStyle = "#808080"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) {
      const v = 90 + ((hash(i, 71) * 80) | 0);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(hash(i, 13) * w, hash(i, 37) * h, 2, 2);
    }
  }, false);

  const plazaColor = mk(512, 512, (g, w, h) => {
    g.fillStyle = "#aeb3b9"; g.fillRect(0, 0, w, h);
    const n = 4, st = w / n;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const hv = hash(c * 17 + r * 53, 9);
      const base = 166 + ((hv * 20) | 0);
      const warm = ((hash(c * 31, r * 19) - 0.5) * 10) | 0;
      g.fillStyle = `rgb(${base + 5 + warm},${base + 3 + ((warm * 0.5) | 0)},${base - 1 - ((warm * 0.5) | 0)})`;
      g.fillRect(c * st + 3, r * st + 3, st - 6, st - 6);
      g.fillStyle = "rgba(255,252,244,0.22)";
      g.fillRect(c * st + 3, r * st + 3, st - 6, 3);
      g.fillRect(c * st + 3, r * st + 3, 3, st - 6);
      g.fillStyle = "rgba(38,44,54,0.24)";
      g.fillRect(c * st + 3, (r + 1) * st - 6, st - 6, 3);
      g.fillRect((c + 1) * st - 6, r * st + 3, 3, st - 6);
    }
    for (let i = 0; i < 3600; i++) {
      const v = 115 + ((hash(i, 91) * 90) | 0);
      g.fillStyle = `rgba(${v + 4},${v + 2},${v},0.22)`;
      g.fillRect(hash(i, 17) * w, hash(i, 41) * h, 2, 2);
    }
    g.fillStyle = "#69717c";
    for (let i = 0; i < n; i++) {
      g.fillRect(i * st, 0, 3, h);
      g.fillRect(0, i * st, w, 3);
    }
  }, true);

  const plazaBump = mk(256, 256, (g, w, h) => {
    g.fillStyle = "#b0b0b0"; g.fillRect(0, 0, w, h);
    const n = 4, st = w / n;
    for (let i = 0; i < 1800; i++) {
      const v = 150 + ((hash(i, 61) * 45) | 0);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(hash(i, 5) * w, hash(i, 23) * h, 2, 2);
    }
    g.fillStyle = "#303030";
    for (let i = 0; i < n; i++) { g.fillRect(i * st, 0, 2, h); g.fillRect(0, i * st, w, 2); }
  }, false);

  return { asphaltColor, asphaltBump, plazaColor, plazaBump };
}

function addHydrant(P, x, y, z, yaw) {
  P.push(T(x, y, z, yaw));
  P.cyl(0.20, 0.24, 0.14, 8, "#b91c1c", 0, 0.07, 0);
  P.cyl(0.15, 0.17, 0.62, 8, "#dc2626", 0, 0.42, 0);
  P.cyl(0.19, 0.19, 0.08, 8, "#ef4444", 0, 0.72, 0);
  P.add(new THREE.SphereGeometry(0.15, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), "#dc2626", T(0, 0.74, 0));
  P.cyl(0.05, 0.05, 0.1, 6, "#e2e8f0", 0, 0.90, 0);
  P.box(0.42, 0.12, 0.12, "#cbd5e1", 0, 0.55, 0);
  P.box(0.12, 0.14, 0.18, "#cbd5e1", 0, 0.52, 0.14);
  P.pop();
}
function addTrashCan(P, x, y, z, yaw) {
  P.push(T(x, y, z, yaw));
  P.cyl(0.28, 0.24, 0.84, 10, "#475569", 0, 0.42, 0);
  P.cyl(0.30, 0.30, 0.07, 10, "#94a3b8", 0, 0.84, 0);
  P.cyl(0.29, 0.29, 0.05, 10, "#334155", 0, 0.22, 0);
  P.cyl(0.29, 0.29, 0.05, 10, "#334155", 0, 0.58, 0);
  P.cyl(0.22, 0.22, 0.04, 10, "#1e293b", 0, 0.88, 0);
  P.pop();
}
function addStormDrain(P, x, y, z, yaw) {
  P.push(T(x, y + 0.02, z, yaw));
  P.box(0.95, 0.04, 0.58, "#1e293b", 0, 0, 0);
  for (let i = -3; i <= 3; i++) P.box(0.06, 0.055, 0.48, "#64748b", i * 0.12, 0.01, 0);
  P.pop();
}

function buildRoadsAndPlazas(W, P, group, opts) {
  const H = opts.H;
  const tex = makeRoadTextures();
  const plazas = (W.paint || []).filter((p) => p.t === "plaza");
  const onBridge = (x, z) => {
    for (const b of W.bridges || []) {
      const hl = b.len / 2 + 1.2, hw = b.w / 2 + 1.2;
      if (Math.abs(x - b.x) < (b.alongX ? hl : hw) && Math.abs(z - b.z) < (b.alongX ? hw : hl)) return true;
    }
    return false;
  };
  const inPlaza = (x, z, pad = 2) => plazas.some((pl) => Math.hypot(x - pl.x, z - pl.z) < pl.r + pad);
  const nearBuilding = (x, z, pad = 2.0) => (W.buildings || []).some((b) => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad);

  // 1. Crisp 3D Tiled Concrete Plaza Slabs
  if (plazas.length) {
    const pos = [], uv = [], idx = [];
    for (const pl of plazas) {
      const rings = 14, segs = 48;
      const baseV = pos.length / 3;
      const cy = H(pl.x, pl.z) + 0.025;
      pos.push(pl.x, cy, pl.z);
      uv.push(pl.x / 6.0, pl.z / 6.0);
      for (let r = 1; r <= rings; r++) {
        const rad = (r / rings) * pl.r;
        for (let s = 0; s < segs; s++) {
          const a = (s / segs) * Math.PI * 2;
          const x = pl.x + Math.cos(a) * rad, z = pl.z + Math.sin(a) * rad;
          const y = H(x, z) + (r === rings ? 0.004 : 0.025);
          pos.push(x, y, z);
          uv.push(x / 6.0, z / 6.0);
        }
      }
      for (let s = 0; s < segs; s++) {
        const s1 = (s + 1) % segs;
        idx.push(baseV, baseV + 1 + s1, baseV + 1 + s);
      }
      for (let r = 1; r < rings; r++) {
        const row0 = baseV + 1 + (r - 1) * segs;
        const row1 = baseV + 1 + r * segs;
        for (let s = 0; s < segs; s++) {
          const s1 = (s + 1) % segs;
          idx.push(row0 + s, row0 + s1, row1 + s1, row0 + s, row1 + s1, row1 + s);
        }
      }
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
        const am = (a0 + a1) * 0.5;
        const cx = pl.x + Math.cos(am) * (pl.r + 0.25), cz = pl.z + Math.sin(am) * (pl.r + 0.25);
        const segLen = (2 * Math.PI * pl.r) / segs + 0.14;
        P.box(0.55, 0.18, segLen, "#b0b6be", cx, H(cx, cz) + 0.05, cz, -am);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const pm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      map: tex.plazaColor, bumpMap: tex.plazaBump, bumpScale: 0.035,
      roughness: 0.9, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    }));
    pm.receiveShadow = true; pm.matrixAutoUpdate = false;
    group.add(pm);
  }

  // 2. Crisp 3D Asphalt Road Ribbons + Seamless Continuous Beveled Concrete Curbs + Zebra Crosswalks + Street Clutter
  const rPos = [], rUv = [], rIdx = [];
  const cPos = [], cIdx = [];
  const xPos = [], xIdx = [];
  const clutterUsed = [];
  const canPlaceClutter = (x, z) => {
    if (nearBuilding(x, z, 1.9)) return false;
    for (const q of clutterUsed) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < 14 * 14) return false;
    clutterUsed.push([x, z]);
    return true;
  };
  const pushCrosswalk = (cx, cz, dx, dz, roadW) => {
    const nx = -dz, nz = dx;
    const stripes = Math.max(4, Math.floor((roadW - 1.0) / 0.95));
    const sw = 0.44, sl = 2.4;
    for (let k = 0; k < stripes; k++) {
      const t = ((k + 0.5) / stripes - 0.5) * (roadW - 1.1);
      const sx = cx + nx * t, sz = cz + nz * t;
      const ax = sx - nx * (sw * 0.5) - dx * (sl * 0.5), az = sz - nz * (sw * 0.5) - dz * (sl * 0.5);
      const bx = sx + nx * (sw * 0.5) - dx * (sl * 0.5), bz = sz + nz * (sw * 0.5) - dz * (sl * 0.5);
      const cx2 = sx + nx * (sw * 0.5) + dx * (sl * 0.5), cz2 = sz + nz * (sw * 0.5) + dz * (sl * 0.5);
      const dx2 = sx - nx * (sw * 0.5) + dx * (sl * 0.5), dz2 = sz - nz * (sw * 0.5) + dz * (sl * 0.5);
      const o = xPos.length / 3;
      xPos.push(ax, H(ax, az) + 0.068, az, bx, H(bx, bz) + 0.068, bz, cx2, H(cx2, cz2) + 0.068, cz2, dx2, H(dx2, dz2) + 0.068, dz2);
      xIdx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  };
  const pushCurbStrip = (samples, side) => {
    if (samples.length < 2) return;
    const base = cPos.length / 3;
    for (const s of samples) {
      const [px, pz, nx, nz, hw] = s;
      // 4 cross-section profile points (ordered left-to-right for side=+1, mirrored for side=-1 so winding stays +Y!)
      const offs = side > 0
        ? [[hw - 0.02, 0.03], [hw + 0.06, 0.165], [hw + 0.46, 0.165], [hw + 0.52, 0.02]]
        : [[-hw - 0.52, 0.02], [-hw - 0.46, 0.165], [-hw - 0.06, 0.165], [-hw + 0.02, 0.03]];
      for (const [d, dy] of offs) {
        const x = px + nx * d, z = pz + nz * d;
        cPos.push(x, H(x, z) + dy, z);
      }
    }
    for (let i = 0; i < samples.length - 1; i++) {
      const a = base + i * 4, b = base + (i + 1) * 4;
      for (let k = 0; k < 3; k++) {
        cIdx.push(a + k, a + k + 1, b + k + 1, a + k, b + k + 1, b + k);
      }
    }
  };

  const asphaltRoads = (W.roads || []).filter((r) => r.type === "asphalt");
  let clutterSeq = 0;
  for (const r of asphaltRoads) {
    const runs = []; let cur = [];
    for (const pt of r.pts) {
      if (onBridge(pt[0], pt[1])) { if (cur.length > 1) runs.push(cur); cur = []; }
      else cur.push(pt);
    }
    if (cur.length > 1) runs.push(cur);

    const hw = r.w * 0.5;
    const yBoost = r.highway ? 0.054 : r.ring ? 0.048 : 0.042;
    for (const raw of runs) {
      const pts = [raw[0]];
      for (let i = 1; i < raw.length; i++) {
        const a = raw[i - 1], b = raw[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(seg / 4.5));
        for (let k = 1; k <= steps; k++) pts.push([lerp(a[0], b[0], k / steps), lerp(a[1], b[1], k / steps)]);
      }
      if (pts.length < 2) continue;

      const baseV = rPos.length / 3;
      let arc = 0;
      let prevInPl = inPlaza(pts[0][0], pts[0][1], 0);
      const curbL = [], curbR = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (i > 0) arc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
        const pa = pts[Math.max(0, i - 1)], pb = pts[Math.min(pts.length - 1, i + 1)];
        let dx = pb[0] - pa[0], dz = pb[1] - pa[1];
        const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const nx = -dz, nz = dx;

        const lx = p[0] - nx * hw, lz = p[1] - nz * hw;
        const rx = p[0] + nx * hw, rz = p[1] + nz * hw;
        const yl = H(lx, lz) + yBoost;
        const yc = H(p[0], p[1]) + yBoost + 0.018;
        const yr = H(rx, rz) + yBoost;
        const v = arc / 8.0;

        rPos.push(lx, yl, lz, p[0], yc, p[1], rx, yr, rz);
        rUv.push(0, v, 0.5, v, 1, v);

        const curInPl = inPlaza(p[0], p[1], 10);
        if (curInPl !== prevInPl && i > 1 && i < pts.length - 1) {
          pushCrosswalk(p[0], p[1], dx, dz, r.w);
        }
        prevInPl = curInPl;

        const wantCurb = curInPl && (r.ring || r.highway);
        const okL = wantCurb && !nearBuilding(p[0] - nx * (hw + 0.28), p[1] - nz * (hw + 0.28), 0.45);
        const okR = wantCurb && !nearBuilding(p[0] + nx * (hw + 0.28), p[1] + nz * (hw + 0.28), 0.45);
        if (okL) curbL.push([p[0], p[1], nx, nz, hw]); else { pushCurbStrip(curbL, -1); curbL.length = 0; }
        if (okR) curbR.push([p[0], p[1], nx, nz, hw]); else { pushCurbStrip(curbR, 1); curbR.length = 0; }

        if (i > 0 && wantCurb && i % 4 === 2 && inPlaza(p[0], p[1], 2)) {
          const prev = pts[i - 1];
          const mx = (prev[0] + p[0]) * 0.5, mz = (prev[1] + p[1]) * 0.5;
          const yaw = Math.atan2(dx, dz);
          const side = (clutterSeq % 2 === 0) ? 1 : -1;
          const px = mx + nx * side * (hw + 0.62), pz = mz + nz * side * (hw + 0.62);
          if (canPlaceClutter(px, pz)) {
            const kind = clutterSeq % 3;
            if (kind === 0) addHydrant(P, px, H(px, pz) + 0.04, pz, yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2));
            else if (kind === 1) addTrashCan(P, px, H(px, pz) + 0.04, pz, yaw);
            else {
              const dxG = mx + nx * side * (hw - 0.35), dzG = mz + nz * side * (hw - 0.35);
              addStormDrain(P, dxG, H(dxG, dzG) + yBoost, dzG, yaw + Math.PI / 2);
            }
          }
          clutterSeq++;
        }
      }
      pushCurbStrip(curbL, -1);
      pushCurbStrip(curbR, 1);
      for (let i = 0; i < pts.length - 1; i++) {
        const o0 = baseV + i * 3, o1 = baseV + (i + 1) * 3;
        rIdx.push(o0, o0 + 1, o1 + 1, o0, o1 + 1, o1);
        rIdx.push(o0 + 1, o0 + 2, o1 + 2, o0 + 1, o1 + 2, o1 + 1);
      }
    }
  }

  if (rPos.length) {
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.Float32BufferAttribute(rPos, 3));
    rg.setAttribute("uv", new THREE.Float32BufferAttribute(rUv, 2));
    rg.setIndex(rIdx);
    rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({
      map: tex.asphaltColor, bumpMap: tex.asphaltBump, bumpScale: 0.04,
      roughness: 0.88, metalness: 0.03, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
    rm.receiveShadow = true; rm.matrixAutoUpdate = false;
    group.add(rm);
  }
  if (cPos.length) {
    const cg = new THREE.BufferGeometry();
    cg.setAttribute("position", new THREE.Float32BufferAttribute(cPos, 3));
    cg.setIndex(cIdx);
    cg.computeVertexNormals();
    const cm = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({
      color: 0xc2c6cc, roughness: 0.88, metalness: 0.02
    }));
    cm.receiveShadow = true; cm.matrixAutoUpdate = false;
    group.add(cm);
  }
  if (xPos.length) {
    const xg = new THREE.BufferGeometry();
    xg.setAttribute("position", new THREE.Float32BufferAttribute(xPos, 3));
    xg.setIndex(xIdx);
    xg.computeVertexNormals();
    const xm = new THREE.Mesh(xg, new THREE.MeshStandardMaterial({
      color: 0xf4f6f8, roughness: 0.82, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
    }));
    xm.receiveShadow = true; xm.matrixAutoUpdate = false;
    group.add(xm);
  }
}

// ---------------------------------------------------------------------------------------------
export function buildDetail(W, group, opts) {
  const { hiShadow, stdMat } = opts;
  const out = { blades: null, bladeData: [] };
  const P = new Part();
  buildRoadsAndPlazas(W, P, group, opts);
  for (const d of W.deco || []) { const f = DECO[d.k]; if (f) f(P, d); }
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
