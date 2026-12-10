// DILLION: LAST ZONE - people: procedural faces, hair, headgear, clothing shader and merged tactical kit.
// Everything here is original, procedural geometry / canvas art (no external assets, no real insignia).
// Coordinates are glTF model space of the Quaternius CC0 mannequin in its T-pose bind: +z is the front, y up, arms along +-x at y~1.44.
import * as THREE from "three";
import { mergeBufferGeometries } from "../vendor/jsm/utils/BufferGeometryUtils.js";

const C = (hex) => new THREE.Color(hex);
const mix = (a, b, t) => a + (b - a) * t;
const clampn = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clampn((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mkRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hexStr = (h) => "#" + (h >>> 0).toString(16).padStart(6, "0");
function shade(hex, f, add = 0) { const r = clampn(((hex >> 16) & 255) * f + add, 0, 255), g = clampn(((hex >> 8) & 255) * f + add, 0, 255), b = clampn((hex & 255) * f + add, 0, 255); return [r, g, b]; }
const rgb = (a, al = 1) => `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${al})`;

// surface kinds (per-vertex attribute aKind, drives the fabric shader)
export const K = { PLAIN: 0, CAMO_T: 1, CAMO_L: 2, GLOSS: 3, SKIN: 4, HAIR: 5, KNIT: 6, MOLLE: 7, RUBBER: 8, METAL: 9, LEATHER: 10 };

// ---------------------------------------------------------------------------------------------
// style resolution: fills in face / hair / fit defaults deterministically from the colours
const HAIR_COLS = [0x15110e, 0x241912, 0x3d2a1a, 0x5e4228, 0x8a6a3c, 0x6b3418, 0x7d7a74, 0x1b1714];
const EYE_COLS = [0x3b2a1c, 0x4f3520, 0x35607f, 0x466a3a, 0x68727a, 0x2c2218];
export function resolveStyle(st) {
  if (st._r) return st._r;
  const hs = ((st.top | 0) * 31 + (st.skin | 0) * 17 + (st.vest | 0) * 7 + Math.floor((st.seed || 0) * 1000)) >>> 0;
  const r = mkRng(hs ^ 0x9e3779b9);
  const pick = (L) => L[Math.floor(r() * L.length)];
  const sc = C(st.skin), lum = 0.2126 * sc.r + 0.7152 * sc.g + 0.0722 * sc.b;
  const blank = st.face === "blank";
  const masked = !blank && (st.face === "balaclava" || lum < 0.025);
  const out = {
    blank, masked, gear: st.face === "shades" || st.face === "goggles" ? st.face : null,
    hat: st.hat || "helmet",
    hair: st.hair || pick(["buzz", "crop", "crop", "short", "buzz"]),
    hairCol: st.hairCol != null ? st.hairCol : pick(HAIR_COLS),
    beard: st.beard || pick(["none", "stubble", "stubble", "short", "none"]),
    eye: st.eye != null ? st.eye : pick(EYE_COLS),
    shape: st.shape != null ? st.shape : Math.floor(r() * 6),
    rolled: st.rolled != null ? st.rolled : r() < 0.3,
    pocket: st.pocket != null ? st.pocket : r() < 0.7,
    browT: 0.7 + r() * 0.6,
  };
  st._r = out; return out;
}

// ---------------------------------------------------------------------------------------------
// geometry helpers (all return BufferGeometry in part-local space)
const BBC = {};
export function bbox(w, h, d, r = 0.006) {
  const bk = w + "|" + h + "|" + d + "|" + r; if (BBC[bk]) return BBC[bk].clone();
  const hw = w / 2, hh = h / 2, hd = d / 2, half = [hw, hh, hd];
  r = Math.min(r, hw * 0.98, hh * 0.98, hd * 0.98);
  const lite = Math.max(w, h, d) < 0.075 || (w * h * d) < 0.00012, sg = lite ? 2 : 3, g = new THREE.BoxGeometry(w, h, d, sg, sg, sg), p = g.attributes.position, n = g.attributes.normal;
  const v = [0, 0, 0], inn = [0, 0, 0], df = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    v[0] = p.getX(i); v[1] = p.getY(i); v[2] = p.getZ(i);
    let l2 = 0;
    for (let a = 0; a < 3; a++) {
      const lim = half[a] - r; let c = v[a];
      if (sg === 3 && Math.abs(c) < half[a] * 0.99) c = Math.sign(c) * lim;
      inn[a] = clampn(c, -lim, lim); df[a] = c - inn[a]; l2 += df[a] * df[a];
    }
    const l = Math.sqrt(l2);
    if (l > 1e-9) { for (let a = 0; a < 3; a++) { df[a] /= l; v[a] = inn[a] + df[a] * r; } p.setXYZ(i, v[0], v[1], v[2]); n.setXYZ(i, df[0], df[1], df[2]); }
  }
  g.deleteAttribute("uv"); BBC[bk] = g; return g.clone();
}
function taperTop(g, sx, sz, y0 = 0) { const p = g.attributes.position; g.computeBoundingBox(); const b = g.boundingBox, H = b.max.y - b.min.y; for (let i = 0; i < p.count; i++) { const t = clampn((p.getY(i) - b.min.y) / H, 0, 1); p.setX(i, p.getX(i) * mix(1, sx, t)); p.setZ(i, p.getZ(i) * mix(1, sz, t)); } return g; }
const ell = (rx, ry, rz, ws = 10, hs = 8) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz);
const cylX = (r0, r1, len, seg = 12) => new THREE.CylinderGeometry(r0, r1, len, seg).rotateZ(Math.PI / 2);
const _qy = new THREE.Quaternion(), _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vd = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
// thin rod between two model-space points (geometry already positioned in model space)
function rod(a, b, r0, r1 = r0, seg = 5) {
  _va.set(a[0], a[1], a[2]); _vb.set(b[0], b[1], b[2]); _vd.subVectors(_vb, _va); const L = _vd.length(); _vd.normalize();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1); _qy.setFromUnitVectors(_Y, _vd);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _qy, new THREE.Vector3(1, 1, 1)));
  return g;
}

// ---------------------------------------------------------------------------------------------
// head: lofted from rings (crown -> chin) with brow ridge, cheekbones, chin, lips; ears and nose are added as kit parts
const HEAD_TOP = 1.815, HEAD_H = 0.24, HW = 0.0825, HF = 0.098, HB = 0.103;
const SHAPES = (() => { const L = []; for (const jaw of [0.64, 0.72, 0.8]) for (const brow of [0.7, 1.25]) L.push({ jaw, brow, jawA: jaw > 0.75 ? 0.05 : 0.02 }); return L; })();
const gs = (a, b, sa, sb, phi, v) => Math.exp(-(((phi - a) / sa) ** 2 + ((v - b) / sb) ** 2) * 0.5);
const _hp = [0, 0, 0];
function headP(phi, v, S, o = _hp) {
  const t = Math.min(1, v / 0.27), dome = Math.pow(Math.sin(t * Math.PI / 2), 0.6);
  const jw = sm(0.56, 0.93, v);
  let cl = 1; if (v > 0.925) { const q = (v - 0.925) / 0.075; cl = Math.sqrt(Math.max(0, 1 - q * q)); }
  const rx = HW * dome * mix(1, S.jaw, jw) * cl, rf = HF * dome * (1 - 0.1 * jw) * cl, rb = HB * dome * (1 - 0.3 * sm(0.45, 0.93, v)) * cl;
  const sn = Math.sin(phi), cs = Math.cos(phi);
  let x = rx * sn, z = (cs >= 0 ? rf : rb) * cs;
  z += S.brow * 0.0065 * (gs(0.28, 0.385, 0.45, 0.028, phi, v) + gs(-0.28, 0.385, 0.45, 0.028, phi, v));
  z -= 0.0045 * (gs(0.32, 0.455, 0.2, 0.034, phi, v) + gs(-0.32, 0.455, 0.2, 0.034, phi, v));
  z += 0.006 * gs(0, 0.9, 0.3, 0.032, phi, v) + 0.0032 * gs(0, 0.735, 0.22, 0.02, phi, v) - 0.0018 * gs(0, 0.795, 0.15, 0.014, phi, v);
  x *= 1 + 0.05 * (gs(0.95, 0.56, 0.35, 0.06, phi, v) + gs(-0.95, 0.56, 0.35, 0.06, phi, v)) + S.jawA * (gs(1.75, 0.72, 0.3, 0.08, phi, v) + gs(-1.75, 0.72, 0.3, 0.08, phi, v));
  o[0] = x; o[1] = HEAD_TOP - HEAD_H * v; o[2] = z; return o;
}
const _pa = [0, 0, 0], _pb = [0, 0, 0], _pc = [0, 0, 0], _pd = [0, 0, 0];
function headN(phi, v, S, out) {
  const vv = clampn(v, 0.006, 0.994), e = 0.012, ev = 0.008;
  headP(phi + e, vv, S, _pa); headP(phi - e, vv, S, _pb); headP(phi, Math.min(1, vv + ev), S, _pc); headP(phi, Math.max(0, vv - ev), S, _pd);
  const ax = _pa[0] - _pb[0], ay = _pa[1] - _pb[1], az = _pa[2] - _pb[2], bx = _pc[0] - _pd[0], by = _pc[1] - _pd[1], bz = _pc[2] - _pd[2];
  let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const l = Math.hypot(nx, ny, nz) || 1;
  out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; return out;
}
const RAW = {}; // raw (model space) geometry cache
function headGeo(si) {
  const key = "head" + si; if (RAW[key]) return RAW[key];
  const S = SHAPES[si % SHAPES.length], NU = 36, NV = 26, pos = [], nor = [], uv = [], idx = [], n = [0, 0, 0], p = [0, 0, 0];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const phi = -Math.PI + 2 * Math.PI * i / NU, v = j / NV; headP(phi, v, S, p); pos.push(p[0], p[1], p[2]);
    headN(phi, v, S, n); nor.push(n[0], n[1], n[2]); uv.push(i / NU, 1 - v);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return (RAW[key] = g);
}
function tab(T, a) { a = Math.abs(a); for (let i = 1; i < T.length; i++) if (a <= T[i][0]) { const t = (a - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); return mix(T[i - 1][1], T[i][1], t); } return T[T.length - 1][1]; }
// offset surface of the head between v0(phi) and v1(phi): hair, helmets, caps, straps
const SHC = {};
function shell(S, o) {
  if (o.key) { const k = o.key + "@" + S.jaw + "/" + S.brow; if (!SHC[k]) SHC[k] = shell0(S, o); return SHC[k]; }
  return shell0(S, o);
}
function shell0(S, o) {
  const nu = o.nu || 36, nv = o.nv || 8, pos = [], nor = [], idx = [], p = [0, 0, 0], n = [0, 0, 0], skip = o.skip;
  for (let i = 0; i <= nu; i++) {
    const phi = -Math.PI + 2 * Math.PI * i / nu, v0 = o.v0 ? o.v0(phi) : 0, v1 = o.v1(phi);
    for (let j = 0; j <= nv; j++) {
      const v = mix(v0, v1, j / nv); headP(phi, v, S, p); headN(phi, v, S, n);
      const off = typeof o.off === "function" ? o.off(phi, v, j / nv) : o.off;
      pos.push(p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off); nor.push(n[0], n[1], n[2]);
    }
  }
  for (let i = 0; i < nu; i++) {
    if (skip && skip(-Math.PI + 2 * Math.PI * (i + 0.5) / nu)) continue;
    for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1; if (o.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (o.flip) for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
// peaked cap visor (flat arc plate) and wide brim helpers
function visorGeo(S, y, drop) {
  const n = 14, pos = [], idx = [], p = [0, 0, 0], vv = (HEAD_TOP - y) / HEAD_H;
  for (let i = 0; i <= n; i++) {
    const phi = -0.98 + 1.96 * i / n; headP(phi, vv, S, p); const L = 0.066 * Math.sqrt(Math.max(0, 1 - (phi / 1.08) ** 2)) + 0.003, s = Math.sin(phi), c = Math.cos(phi), ix = p[0] * 1.14, iz = p[2] * 1.14 + 0.004;
    pos.push(ix, y, iz, ix + s * L * 0.9, y - drop * (L / 0.08), iz + c * L, ix, y - 0.005, iz, ix + s * L * 0.9, y - 0.005 - drop * (L / 0.08), iz + c * L);
  }
  for (let i = 0; i < n; i++) { const a = i * 4, b = a + 4; idx.push(a, a + 1, b, b, a + 1, b + 1); idx.push(a + 2, b + 2, a + 3, b + 2, b + 3, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------------------------------------
// face texture (canvas): skin mottling, eyes, brows, lips, stubble / beard, hair line, or a knit balaclava with an eye opening
const FACE = {};
const FW = 384, FH = 192, SXP = FW / (2 * Math.PI);
const faceKey = (o) => [o.skin, o.masked ? 1 : 0, o.blank ? 1 : 0, o.beard, o.hair, o.hairCol, o.eye, Math.round(o.browT * 3)].join("|");
const FQ = []; let fqBusy = false;
function fqPump() {
  const t0 = performance.now();
  while (FQ.length && performance.now() - t0 < 6) { const [o, cb] = FQ.shift(); try { cb(faceTexture(o)); } catch (e) { /* ignore */ } }
  if (FQ.length) setTimeout(fqPump, 0); else fqBusy = false;
}
// painting a face costs a few ms: spread it across frames (the head shows its plain skin colour until the face is ready)
export function faceTextureSoon(o, cb) {
  const k = faceKey(o); if (FACE[k]) return FACE[k];
  const pk = "p" + o.skin; let ph = FACE[pk];
  if (!ph) { const c = document.createElement("canvas"); c.width = c.height = 4; const g = c.getContext("2d"); g.fillStyle = hexStr(o.skin); g.fillRect(0, 0, 4, 4); ph = FACE[pk] = mkTex(c); }
  FQ.push([o, cb]); if (!fqBusy) { fqBusy = true; setTimeout(fqPump, 0); }
  return ph;
}
export function faceTexture(o) {
  const key = faceKey(o);
  if (FACE[key]) return FACE[key];
  const c = document.createElement("canvas"); c.width = FW; c.height = FH; const g = c.getContext("2d");
  const r = mkRng(((o.skin | 0) ^ (o.hairCol | 0) * 7) >>> 0), skin = o.skin, X = (phi) => (phi + Math.PI) / (2 * Math.PI) * FW, Y = (v) => v * FH;
  g.fillStyle = hexStr(skin); g.fillRect(0, 0, FW, FH);
  if (o.blank) { return (FACE[key] = mkTex(c)); }
  const hair = o.hairCol;
  if (!o.masked) {
    // soft tonal variation: warm cheeks / nose, lighter forehead, darker jaw underside
    for (const [ph, v, rr, col, a] of [[0.75, 0.58, 26, [214, 90, 70], 0.16], [-0.75, 0.58, 26, [214, 90, 70], 0.16], [0, 0.6, 14, [220, 100, 80], 0.14], [0.42, 0.66, 18, [60, 30, 20], 0.16], [-0.42, 0.66, 18, [60, 30, 20], 0.16], [0.28, 0.35, 16, [255, 240, 225], 0.1], [-0.28, 0.35, 16, [255, 240, 225], 0.1], [0.12, 0.52, 9, [50, 25, 18], 0.18], [-0.12, 0.52, 9, [50, 25, 18], 0.18], [0, 0.3, 40, [255, 235, 215], 0.07], [0, 0.97, 60, [30, 15, 10], 0.18], [1.6, 0.5, 20, [120, 50, 40], 0.12], [-1.6, 0.5, 20, [120, 50, 40], 0.12]]) {
      const gr = g.createRadialGradient(X(ph), Y(v), 0, X(ph), Y(v), rr); gr.addColorStop(0, rgb(col, a)); gr.addColorStop(1, rgb(col, 0)); g.fillStyle = gr; g.fillRect(X(ph) - rr, Y(v) - rr, rr * 2, rr * 2);
    }
    for (let i = 0; i < 140; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,230,210,0.05)" : "rgba(60,30,20,0.06)"; g.beginPath(); g.arc(r() * FW, r() * FH, 3 + r() * 9, 0, 7); g.fill(); }
  } else {
    // knit fabric: rows of V stitches
    const base = shade(skin, 1.0), lo = shade(skin, 0.62), hi = shade(skin, 1.55, 6);
    g.fillStyle = rgb(base); g.fillRect(0, 0, FW, FH);
    const tc = document.createElement("canvas"); tc.width = 6; tc.height = 6; const tg = tc.getContext("2d");
    for (const [y, off] of [[0, 0], [3, 1.5]]) for (let k = -1; k < 3; k++) { const x = off + k * 3; tg.strokeStyle = rgb(hi, 0.55); tg.beginPath(); tg.moveTo(x, y); tg.lineTo(x + 1.5, y + 2.2); tg.stroke(); tg.strokeStyle = rgb(lo, 0.7); tg.beginPath(); tg.moveTo(x + 1.5, y + 2.2); tg.lineTo(x + 3, y); tg.stroke(); }
    g.fillStyle = g.createPattern(tc, "repeat"); g.fillRect(0, 0, FW, FH);
    // eye opening (rounded slot), skin inside
    const sk = o.openSkin || 0xa07458;
    g.save(); g.beginPath(); g.moveTo(X(-0.62), Y(0.455)); g.bezierCurveTo(X(-0.55), Y(0.385), X(0.55), Y(0.385), X(0.62), Y(0.455)); g.bezierCurveTo(X(0.55), Y(0.52), X(-0.55), Y(0.52), X(-0.62), Y(0.455)); g.closePath();
    g.lineWidth = 5; g.strokeStyle = rgb(lo, 0.95); g.stroke(); g.fillStyle = hexStr(sk); g.fill(); g.clip();
    const sg = g.createLinearGradient(0, Y(0.38), 0, Y(0.53)); sg.addColorStop(0, "rgba(20,10,5,0.45)"); sg.addColorStop(0.5, "rgba(0,0,0,0)"); sg.addColorStop(1, "rgba(20,10,5,0.2)"); g.fillStyle = sg; g.fillRect(0, Y(0.38), FW, Y(0.15));
    g.restore();
  }
  const skinBase = o.masked ? (o.openSkin || 0xa07458) : skin;
  // eyes
  for (const sg of [-1, 1]) {
    const cx = X(sg * 0.31), cy = Y(0.455), ew = 9.6, eh = 3.8;
    if (!o.masked) { // socket shade and lid crease
      const gr = g.createRadialGradient(cx, cy, 2, cx, cy, 24); gr.addColorStop(0, "rgba(70,35,25,0.42)"); gr.addColorStop(1, "rgba(70,35,25,0)"); g.fillStyle = gr; g.fillRect(cx - 25, cy - 25, 50, 50);
      g.strokeStyle = rgb(shade(skinBase, 0.7), 0.55); g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx - ew, cy - 3); g.quadraticCurveTo(cx, cy - eh * 2.4, cx + ew, cy - 2.5); g.stroke();
    }
    g.save(); g.beginPath(); g.moveTo(cx - ew, cy + 0.5); g.quadraticCurveTo(cx, cy - eh * 1.75, cx + ew, cy - 0.5); g.quadraticCurveTo(cx, cy + eh * 1.35, cx - ew, cy + 0.5); g.closePath(); g.clip();
    g.fillStyle = "#e6e0d6"; g.fillRect(cx - ew, cy - eh * 2, ew * 2, eh * 4);
    g.fillStyle = "rgba(120,60,50,0.25)"; g.fillRect(cx - ew, cy - eh * 2, 3, eh * 4); g.fillRect(cx + ew - 3, cy - eh * 2, 3, eh * 4);
    const ix = cx + sg * -0.6, ir = 4.3; const ig = g.createRadialGradient(ix, cy, 0.5, ix, cy, ir); const ec = shade(o.eye, 1.5, 12);
    ig.addColorStop(0, rgb(shade(o.eye, 0.5))); ig.addColorStop(0.55, rgb(ec)); ig.addColorStop(1, rgb(shade(o.eye, 0.35)));
    g.fillStyle = ig; g.beginPath(); g.arc(ix, cy + 0.2, ir, 0, 7); g.fill();
    g.fillStyle = "#0b0907"; g.beginPath(); g.arc(ix, cy + 0.2, 1.9, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,0.9)"; g.beginPath(); g.arc(ix - 1.6, cy - 1.5, 1.1, 0, 7); g.fill();
    const lg = g.createLinearGradient(0, cy - eh * 1.4, 0, cy); lg.addColorStop(0, "rgba(30,15,10,0.65)"); lg.addColorStop(1, "rgba(30,15,10,0)"); g.fillStyle = lg; g.fillRect(cx - ew, cy - eh * 1.8, ew * 2, eh * 1.8);
    g.restore();
    g.strokeStyle = "rgba(20,12,8,0.92)"; g.lineWidth = 1.7; g.beginPath(); g.moveTo(cx - ew - 0.5, cy + 0.6); g.quadraticCurveTo(cx, cy - eh * 1.75, cx + ew + 0.5, cy - 0.6); g.stroke();
    g.strokeStyle = rgb(shade(skinBase, 0.62), 0.5); g.lineWidth = 0.9; g.beginPath(); g.moveTo(cx - ew + 2, cy + 1.2); g.quadraticCurveTo(cx, cy + eh * 1.45, cx + ew - 2, cy + 0.6); g.stroke();
    // brows
    if (!o.masked) {
      const by = Y(0.392) - 1, bt = 3.0 * o.browT, bc = shade(hair, 1.0, 6), ix = cx - sg * 13, ox = cx + sg * 17; // inner / outer ends
      g.fillStyle = rgb(bc, 0.9); g.beginPath();
      g.moveTo(ix, by + 3); g.quadraticCurveTo(cx - sg * 1, by - 3.5 - bt * 0.5, ox, by + 3.5); g.lineTo(ox, by + 3.5 + bt * 0.5); g.quadraticCurveTo(cx - sg * 1, by - 1 + bt * 0.6, ix, by + 3 + bt); g.closePath(); g.fill();
      for (let k = 0; k < 34; k++) { const t = r(); g.strokeStyle = rgb(shade(hair, 0.8 + r() * 0.5), 0.55); g.lineWidth = 0.7; const bx = mix(ix, ox, t), byy = by + 3 - Math.sin(t * Math.PI) * 4 + r() * bt; g.beginPath(); g.moveTo(bx, byy + 1); g.lineTo(bx + sg * 2, byy - 1.4); g.stroke(); }
    }
  }
  if (!o.masked) {
    // nose shadows (the 3D nose sits on top), nostril underside
    g.fillStyle = "rgba(60,30,22,0.22)"; g.beginPath(); g.ellipse(X(0), Y(0.645), 10, 4, 0, 0, 7); g.fill();
    g.fillStyle = "rgba(25,12,8,0.5)"; for (const sg of [-1, 1]) { g.beginPath(); g.ellipse(X(sg * 0.075), Y(0.628), 2.4, 1.5, sg * 0.4, 0, 7); g.fill(); }
    for (const sg of [-1, 1]) { g.strokeStyle = "rgba(80,40,30,0.2)"; g.lineWidth = 2; g.beginPath(); g.moveTo(X(sg * 0.12), Y(0.5)); g.quadraticCurveTo(X(sg * 0.2), Y(0.58), X(sg * 0.15), Y(0.63)); g.stroke(); }
    // mouth
    const lipC = [mix(skinBase >> 16 & 255, 150, 0.45), mix(skinBase >> 8 & 255, 70, 0.5), mix(skinBase & 255, 70, 0.5)], mx = X(0), my = Y(0.742), mw = 17;
    g.fillStyle = rgb(lipC, 0.75); g.beginPath(); g.moveTo(mx - mw, my); g.quadraticCurveTo(mx - mw * 0.4, my - 6, mx - 2.5, my - 5); g.quadraticCurveTo(mx, my - 3.5, mx + 2.5, my - 5); g.quadraticCurveTo(mx + mw * 0.4, my - 6, mx + mw, my); g.quadraticCurveTo(mx, my + 1, mx - mw, my); g.fill();
    g.fillStyle = rgb(lipC.map((x) => x * 1.08), 0.7); g.beginPath(); g.moveTo(mx - mw + 1, my); g.quadraticCurveTo(mx, my + 1.5, mx + mw - 1, my); g.quadraticCurveTo(mx + mw * 0.5, my + 8, mx, my + 8.5); g.quadraticCurveTo(mx - mw * 0.5, my + 8, mx - mw + 1, my); g.fill();
    g.strokeStyle = "rgba(35,15,12,0.85)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(mx - mw - 1.5, my - 1); g.quadraticCurveTo(mx - mw * 0.5, my + 1.3, mx, my + 1); g.quadraticCurveTo(mx + mw * 0.5, my + 1.3, mx + mw + 1.5, my - 1); g.stroke();
    g.fillStyle = "rgba(40,20,15,0.18)"; g.beginPath(); g.ellipse(mx, my + 13, 9, 2.4, 0, 0, 7); g.fill();
    g.fillStyle = "rgba(255,240,230,0.08)"; g.beginPath(); g.ellipse(mx, my + 6, 7, 1.6, 0, 0, 7); g.fill();
  }
  // per-pixel pass: hair line / scalp stubble, beard and stubble (per-column / per-row terms precomputed)
  if (!o.masked && (o.hair !== "bald" || o.beard !== "none")) {
    const id = g.getImageData(0, 0, FW, FH), d = id.data, hc = [(hair >> 16) & 255, (hair >> 8) & 255, hair & 255];
    const HL = [[0, 0.285], [0.6, 0.30], [1.0, 0.355], [1.35, 0.45], [1.6, 0.55], [2.0, 0.7], [2.6, 0.82], [3.2, 0.9]];
    const hairDense = o.hair === "bald" ? 0 : o.hair === "buzz" ? 0.88 : 0.97, hairTint = o.hair === "buzz" ? 0.55 : 0.8, rr = mkRng(hair ^ 0x5bd1e995), bt = o.beard;
    const apx = new Float32Array(FW), hlx = new Float32Array(FW), jawx = new Float32Array(FW), mhx = new Float32Array(FW), chk1 = new Float32Array(FW), chk2 = new Float32Array(FW), gtx = new Float32Array(FW), mox = new Float32Array(FW);
    for (let x = 0; x < FW; x++) { const ap = Math.abs(x / FW * 2 * Math.PI - Math.PI); apx[x] = ap; hlx[x] = tab(HL, ap); const fall = 1 - sm(1.95, 2.3, ap); jawx[x] = fall; mhx[x] = Math.exp(-((ap / 0.2) ** 2)); chk1[x] = sm(0.55, 1.0, ap) * fall; chk2[x] = sm(0.45, 0.9, ap) * fall; gtx[x] = ap < 0.5 ? 1 : 0; mox[x] = ap < 0.32 ? 1 : 0; }
    const vJaw = new Float32Array(FH), vMh = new Float32Array(FH), vC1 = new Float32Array(FH), vC2 = new Float32Array(FH);
    for (let y = 0; y < FH; y++) { const v = y / FH; vJaw[y] = sm(0.6, 0.68, v); vMh[y] = Math.exp(-(((v - 0.745) / 0.026) ** 2)); vC1[y] = sm(0.5, 0.58, v); vC2[y] = sm(0.48, 0.58, v); }
    const yTop = hairDense > 0 ? FH : 0, yBeard = bt !== "none" ? Math.floor(0.46 * FH) : FH;
    for (let y = 0; y < FH; y++) {
      const v = y / FH; if (!(hairDense > 0) && y < yBeard) continue;
      for (let x = 0; x < FW; x++) {
        const i = (y * FW + x) * 4; let dens = 0, tint = 0;
        if (hairDense > 0) { const hl = hlx[x]; if (v < hl + 0.012) { const m = sm(hl + 0.012, hl - 0.03, v); dens = m * hairDense; tint = m * hairTint; } }
        if (bt !== "none" && y >= yBeard) {
          let b = 0; const jaw = vJaw[y] * jawx[x], mh = vMh[y] * mhx[x];
          if (bt === "stubble") b = 0.38 * jaw * (1 - 0.9 * mh);
          else if (bt === "short") b = (0.8 * jaw + 0.5 * vC1[y] * chk1[x]) * (1 - 0.95 * mh);
          else if (bt === "goatee") b = (v > 0.79 && gtx[x] ? 0.85 * sm(0.79, 0.83, v) : 0) + (Math.abs(v - 0.7) < 0.035 && mox[x] ? 0.7 * (1 - 0.9 * mh) : 0) + 0.18 * jaw;
          else if (bt === "full") b = (0.95 * jaw + 0.55 * vC2[y] * chk2[x]) * (1 - 0.9 * mh);
          if (b > dens) { dens = b; tint = Math.max(tint, b * 0.4); }
        }
        if (dens <= 0.01) continue;
        if (tint > 0) { d[i] += (hc[0] * 0.8 - d[i]) * tint; d[i + 1] += (hc[1] * 0.8 - d[i + 1]) * tint; d[i + 2] += (hc[2] * 0.8 - d[i + 2]) * tint; }
        if (rr() < dens) { const a = 0.45 + rr() * 0.5, f = 0.7 + rr() * 0.6; d[i] += (hc[0] * f - d[i]) * a; d[i + 1] += (hc[1] * f - d[i + 1]) * a; d[i + 2] += (hc[2] * f - d[i + 2]) * a; }
      }
    }
    g.putImageData(id, 0, 0);
  }
  return (FACE[key] = mkTex(c));
}
function mkTex(c) { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping; return t; }

// ---------------------------------------------------------------------------------------------
// mannequin prep (once): drop the stock head (replaced by the sculpted one) and slim the inflated arms / neck in bind space
export function prepMannequin(scene) {
  if (scene.userData.__lzPeople) return; scene.userData.__lzPeople = true;
  const done = new Set();
  scene.traverse((o) => {
    if (!o.isSkinnedMesh || done.has(o.geometry)) return; done.add(o.geometry);
    const g = o.geometry, p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, names = o.skeleton.bones.map((b) => b.name);
    const head = new Uint8Array(p.count);
    for (let i = 0; i < p.count; i++) {
      let bi = 0, bw = -1; const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)], is = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
      for (let k = 0; k < 4; k++) if (ws[k] > bw) { bw = ws[k]; bi = is[k]; }
      if (names[bi] === "DEF-head") head[i] = 1;
    }
    if (g.index) {
      const src = g.index.array, out = [];
      for (let t = 0; t < src.length; t += 3) { if (head[src[t]] && head[src[t + 1]] && head[src[t + 2]]) continue; out.push(src[t], src[t + 1], src[t + 2]); }
      g.setIndex(out);
    }
    // slim arms (radial about the arm axis) and neck
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const ax = Math.abs(x);
      if (ax > 0.1 && y > 1.3 && y < 1.57 && ax < 0.9) {
        const f = ax < 0.2 ? mix(0.95, 0.72, sm(0.1, 0.22, ax)) : ax < 0.46 ? mix(0.72, 0.78, sm(0.22, 0.46, ax)) : ax < 0.72 ? mix(0.78, 0.84, sm(0.46, 0.72, ax)) : mix(0.84, 1.0, sm(0.72, 0.8, ax));
        y = 1.441 + (y - 1.441) * f; z = -0.066 + (z + 0.066) * f;
      }
      if (y > 1.49 && ax < 0.13) { const f = mix(1, 0.7, sm(1.49, 1.53, y) * (1 - sm(0.07, 0.13, ax))); x *= f; z = -0.011 + (z + 0.011) * f; }
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true; g.computeBoundingSphere();
  });
}

// ---------------------------------------------------------------------------------------------
// shaders. One shared snippet zones the body by bind-pose position and paints fabric; the kit and head reuse the camo / skin code.
const GL_COMMON = /* glsl */`
uniform vec3 cTop, cLegs, cBoots, cSkin, cGlove, cJoint, cBelt, cA, cB, cC; uniform float uFlash, uHide, uCamo, uSeed, uRolled;
float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 camo(vec3 base, vec3 p){
  if (uCamo < 0.5) return base;
  p += vec3(uSeed * 1.7, uSeed * 0.9, uSeed * 2.3);
  vec3 col = base;
  if (uCamo > 1.5) {
    vec3 q1 = floor(p * 52.0), q2 = floor(p * 21.0 + 5.0);
    float a = n3(q2 * 0.5), b = n3(q1 * 0.38 + 7.0), c = n3(q1 * 0.7 + 3.0);
    col = mix(col * 1.1, cA * 1.15, step(0.5, a)); col = mix(col, cB * 0.7, step(0.6, b) * step(0.38, a)); col = mix(col, cC * 0.5, step(0.8, c));
    return col * (0.95 + 0.1 * n3(p * 90.0));
  }
  vec3 w = p + 0.06 * vec3(n3(p * 8.0));
  float a = n3(w * 11.0) * 0.62 + n3(w * 23.0) * 0.38, b = n3(w * 8.0 + 11.0) * 0.58 + n3(w * 27.0 + 3.0) * 0.42, c = n3(w * 15.0 + 27.0) * 0.6 + n3(w * 41.0) * 0.4;
  col = mix(col * 1.08, cA * 1.18, smoothstep(0.5, 0.53, a)); col = mix(col, cB * 0.68, smoothstep(0.56, 0.59, b)); col = mix(col, cC * 0.45, smoothstep(0.64, 0.67, c));
  return col * (0.94 + 0.12 * n3(p * 95.0));
}
float cloth(vec3 p, vec3 n, float fine){
  vec3 an = abs(n); vec2 q = (an.y > max(an.x, an.z) ? p.xz : (an.x > an.z ? p.zy : p.xy)) * 210.0;
  vec2 f = abs(fract(q) - 0.5);
  float gap = smoothstep(0.34, 0.5, max(f.x, f.y));
  return 1.0 - 0.14 * gap * fine + (n3(vec3(q * 0.35, 3.0)) - 0.5) * 0.1 * fine + (n3(p * 46.0) - 0.5) * 0.07;
}
`;
const GL_LIGHT = /* glsl */`
float rimk = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
reflectedLight.indirectDiffuse += sk * diffuseColor.rgb * (vec3(0.07, 0.03, 0.02) + rimk * vec3(0.16, 0.07, 0.045));
reflectedLight.indirectDiffuse += (1.0 - sk) * diffuseColor.rgb * rimk * 0.05;
`;
// body: zones by bind-pose position
const GL_BODY = /* glsl */`
vec3 P = vBP; float ax = abs(P.x); vec3 N = normalize(vON);
float px = length(fwidth(P)); float fine = 1.0 - smoothstep(0.0012, 0.0036, px);
if (uHide > 0.5 && P.y > 1.47 && ax < 0.2) discard;
vec3 top = (P.y > 0.95 && !(ax > 0.735 && P.y > 1.3)) ? camo(cTop, P) : cTop, legs = P.y < 1.0 ? camo(cLegs, P + vec3(3.1)) : cLegs;
vec3 zc = top; float sk = 0.0, seam = 0.0, kind = 0.0; // kind: 0 cloth 1 skin 2 glove 3 boot
if (P.y < 0.99) {
  zc = legs;
  float kn = smoothstep(0.455, 0.465, P.y) * (1.0 - smoothstep(0.615, 0.625, P.y)) * step(0.0, N.z);
  zc *= 1.0 - 0.1 * kn;
  seam += (1.0 - smoothstep(0.0, 0.0024, abs(P.y - 0.46))) * step(0.0, N.z) + (1.0 - smoothstep(0.0, 0.0024, abs(P.y - 0.625))) * step(0.0, N.z);
  seam += (1.0 - smoothstep(0.0, 0.003, abs(ax - 0.168))) * step(0.3, P.y) * 0.8;
  seam += (1.0 - smoothstep(0.0, 0.0025, ax - 0.018)) * step(0.55, P.y) * step(P.y, 0.9) * 0.6;
  float dust = smoothstep(0.42, 0.05, P.y) * n3(P * 24.0);
  zc = mix(zc, zc * 0.7 + vec3(0.07, 0.06, 0.04), dust * 0.5);
  if (P.y > 0.93 && ax < 0.24) { zc = cBelt * (0.9 + 0.2 * step(0.5, fract(P.y / 0.025))); seam *= 0.0; }
}
if (P.y >= 0.99) seam += (1.0 - smoothstep(0.0, 0.0022, abs(P.y - 1.002)));
if (P.y > 1.0) {
  // shirt: collar, sleeve seams, elbow patches, cuffs, rolled sleeves
  float collarTop = mix(1.527, 1.557, smoothstep(0.0, -0.05, P.z));
  if (P.y > 1.49 && ax < 0.13) {
    seam += (1.0 - smoothstep(0.0, 0.003, abs(P.y - (collarTop - 0.004))));
    if (P.y > collarTop) { zc = cSkin; sk = 1.0; kind = 1.0; }
  }
  if (P.y > 1.3 && ax > 0.17) {
    seam += (1.0 - smoothstep(0.0, 0.0028, abs(ax - 0.205)));
    float epad = smoothstep(0.405, 0.415, ax) * (1.0 - smoothstep(0.515, 0.525, ax)) * step(P.z, -0.075);
    zc *= 1.0 - 0.1 * epad;
    seam += (1.0 - smoothstep(0.0, 0.0024, abs(ax - 0.41))) * step(P.z, -0.075) * 0.7 + (1.0 - smoothstep(0.0, 0.0024, abs(ax - 0.52))) * step(P.z, -0.075) * 0.7;
    float cuffA = smoothstep(0.686, 0.69, ax) * (1.0 - smoothstep(0.73, 0.735, ax));
    zc = mix(zc, cTop * 0.5, cuffA); seam += (1.0 - smoothstep(0.0, 0.0022, abs(ax - 0.686))) * 0.8;
    if (uRolled > 0.5) {
      float skinA = smoothstep(0.545, 0.55, ax); float band = smoothstep(0.495, 0.5, ax) * (1.0 - smoothstep(0.545, 0.55, ax));
      zc = mix(zc, top * 1.12, band); seam += (1.0 - smoothstep(0.0, 0.002, abs(ax - 0.498))) + (1.0 - smoothstep(0.0, 0.002, abs(ax - 0.548))) * 0.8;
      zc = mix(zc, cSkin, skinA); sk = skinA;
    }
    if (ax > 0.735) { zc = cGlove; sk = 0.0; kind = 2.0; }
    if (ax > 0.735 && ax < 0.79) { zc = cGlove * 0.78; seam += (1.0 - smoothstep(0.0, 0.002, abs(ax - 0.79))) * 0.9; }
    if (ax > 0.79 && ax < 0.86 && P.y > 1.43) { zc *= 1.0 - 0.1 * smoothstep(0.0, 0.01, abs(fract(P.z * 70.0 + 0.5) - 0.5) - 0.3); }
  }
}
if (P.y < 0.2) { zc = cBoots; kind = 3.0; sk = 0.0;
  zc *= (0.78 + 0.34 * n3(P * vec3(40.0, 90.0, 40.0))) * 0.7;
  seam += (1.0 - smoothstep(0.0, 0.0025, abs(P.y - 0.195)));
  if (P.z > 0.12 && P.y < 0.1) { zc *= 0.82; seam += (1.0 - smoothstep(0.0, 0.0022, abs(P.z - 0.125))) * 0.8; }
  if (P.z < -0.04 && P.y < 0.15) zc *= 0.8;
}
if (kind == 0.0 || kind == 1.0) { float cl = cloth(P, N, fine); if (kind == 0.0) zc *= cl; else zc *= 0.97 + 0.06 * n3(P * 120.0); }
if (kind == 2.0) zc *= (0.92 + 0.16 * n3(P * 150.0)) * 0.62;
zc *= 1.0 - 0.42 * clamp(seam, 0.0, 1.0);
#ifdef IS_JOINT
zc *= 0.82;
#endif
diffuseColor.rgb = zc + vec3(1.0, 0.2, 0.1) * uFlash;
`;
const GL_KIT = /* glsl */`
vec3 P = vBP; vec3 N = normalize(vBN); int kd = int(vKd + 0.5);
float px = length(fwidth(P)); float fine = 1.0 - smoothstep(0.0012, 0.0036, px);
vec3 col = vColor; float sk = 0.0;
if (kd == 1) col = camo(cTop, P) * vColor.r * cloth(P, N, fine);
else if (kd == 2) col = camo(cLegs, P + vec3(3.1)) * vColor.r * cloth(P, N, fine);
else if (kd == 0) col *= cloth(P, N, fine);
else if (kd == 7) { float row = fract(P.y / 0.025); col *= cloth(P, N, fine) * mix(0.78, 1.05, step(row, 0.6)) * (1.0 - 0.14 * step(0.93, fract(P.x / 0.0125 + P.z / 0.0125))); }
else if (kd == 6) { vec2 q = vec2(P.x + P.z, P.y) / 0.0045; float st = abs(fract(q.x) - 0.5); float pat = fract(q.y + st * 0.9); col *= mix(1.0, 0.66 + 0.5 * smoothstep(0.15, 0.85, pat), fine) * (0.96 + 0.08 * n3(P * 80.0)); }
else if (kd == 8) { col *= 0.78 + 0.3 * step(0.5, fract((P.z + P.x * 0.5) / 0.016)) * fine + 0.1 * n3(P * 60.0); }
else if (kd == 5) { col *= 0.72 + 0.5 * n3(vec3(P.x, P.y * 0.4, P.z) * 160.0) ; col *= 0.85 + 0.3 * n3(P * 30.0); }
else if (kd == 4) { sk = 1.0; col *= 0.96 + 0.08 * n3(P * 90.0); }
else if (kd == 10) { col *= 0.8 + 0.3 * n3(P * 110.0); }
diffuseColor.rgb = col + vec3(1.0, 0.2, 0.1) * uFlash;
`;
function inject(sh, uni, mode) {
  Object.assign(sh.uniforms, uni);
  let vs = sh.vertexShader, fs = sh.fragmentShader;
  if (mode === "body") {
    vs = vs.replace("#include <common>", "#include <common>\nvarying vec3 vBP; varying vec3 vON;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvBP = position; vON = normal;");
    fs = fs.replace("#include <common>", "#include <common>\nvarying vec3 vBP; varying vec3 vON;\n" + GL_COMMON).replace("#include <color_fragment>", "#include <color_fragment>\n" + GL_BODY)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = kind == 1.0 ? 0.6 : kind == 3.0 ? 0.7 : kind == 2.0 ? 0.82 : 0.97;")
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + GL_LIGHT);
  } else if (mode === "kit") {
    vs = vs.replace("#include <common>", "#include <common>\nattribute float aKind; varying vec3 vBP; varying vec3 vBN; varying float vKd;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvBP = position; vBN = normal; vKd = aKind;");
    fs = fs.replace("#include <common>", "#include <common>\nvarying vec3 vBP; varying vec3 vBN; varying float vKd;\n" + GL_COMMON).replace("#include <color_fragment>", "#include <color_fragment>\n" + GL_KIT)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nint kr = int(vKd + 0.5); roughnessFactor = kr == 3 ? 0.18 : kr == 4 ? 0.6 : kr == 9 ? 0.42 : kr == 10 ? 0.75 : kr == 5 ? 0.62 : 0.97;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = kr == 9 ? 0.6 : 0.0;")
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + GL_LIGHT);
  } else { // head
    fs = fs.replace("#include <common>", "#include <common>\nuniform float uFlash;").replace("#include <map_fragment>", "#include <map_fragment>\nfloat sk = 1.0; diffuseColor.rgb += vec3(1.0, 0.2, 0.1) * uFlash;")
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + GL_LIGHT);
  }
  sh.vertexShader = vs; sh.fragmentShader = fs;
}
function onBody(sh) { inject(sh, this.userData.uni, "body"); }
function onKit(sh) { inject(sh, this.userData.uni, "kit"); }
function onHead(sh) { inject(sh, this.userData.uni, "head"); }
export function makeUniforms(st) {
  const R = resolveStyle(st);
  return { cTop: { value: C(st.top) }, cLegs: { value: C(st.legs) }, cBoots: { value: C(st.boots) }, cSkin: { value: C(st.skin) }, cGlove: { value: C(st.glove) }, cJoint: { value: C(st.joint || 0x2e2d2a) }, cBelt: { value: C(st.belt || 0x2b2b28) }, cA: { value: C(st.camoA || st.top) }, cB: { value: C(st.camoB || st.top) }, cC: { value: C(st.camoC || st.top) },
    uFlash: { value: 0 }, uHide: { value: 0 }, uCamo: { value: st.camo || 0 }, uSeed: { value: st.seed || 0 }, uRolled: { value: R.rolled ? 1 : 0 } };
}
export function bodyMaterial(uni, isJoint) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, metalness: 0, envMapIntensity: 0.28 });
  m.userData.uni = uni; m.onBeforeCompile = onBody; m.customProgramCacheKey = () => "lzbody"; if (isJoint) m.defines = { IS_JOINT: 1 };
  return m;
}
export function kitMaterial(uni) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, metalness: 0, vertexColors: true, envMapIntensity: 0.3 });
  m.userData.uni = uni; m.onBeforeCompile = onKit; m.customProgramCacheKey = () => "lzkit";
  return m;
}
function headMaterial(uni, map) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.62, metalness: 0, envMapIntensity: 0.4 });
  m.userData.uni = uni; m.onBeforeCompile = onHead; m.customProgramCacheKey = () => "lzhead";
  return m;
}

// ---------------------------------------------------------------------------------------------
// the person: head, hair, headgear, carrier, pouches, pack, belt, boots ... merged per bone (one draw call per bone)
export function buildPerson(model, bones, st, uni, opts = {}) {
  const R = resolveStyle(st), out = { meshes: [], headMeshes: [], materials: [], geos: [] };
  const S = SHAPES[R.shape % SHAPES.length];
  const kmat = kitMaterial(uni); out.materials.push(kmat);
  model.updateMatrixWorld(true);
  // rigid parts are skinned 100% to one bone of the avatar's own skeleton, so a whole kit is one draw call (head parts: a second one)
  let body = null; model.traverse((o) => { if (!body && o.isSkinnedMesh) body = o; });
  const skel = body.skeleton, bIndex = {}; skel.bones.forEach((b, i) => { bIndex[b.name] = i; });
  const groups = { main: [], head: [] };
  const _e = new THREE.Euler(), _qq = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1), _pm = new THREE.Matrix4(), _pp = new THREE.Vector3();
  const put = (geo, color, kind, bone, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    _pm.compose(_pp.set(x, y, z), _qq.setFromEuler(_e.set(rx, ry, rz)), _one); g.applyMatrix4(_pm);
    const n = g.attributes.position.count, bi = bIndex[bone];
    const c = Array.isArray(color) ? color : (color.isColor ? [color.r, color.g, color.b] : (() => { const cc = C(color); return [cc.r, cc.g, cc.b]; })());
    const col = new Float32Array(n * 3), kd = new Float32Array(n), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; kd[i] = kind; si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("aKind", new THREE.BufferAttribute(kd, 1));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
    groups[bone === "DEF-head" || bone === "DEF-neck" ? "head" : "main"].push(g);
  };
  // camo-aware colour: pieces of camo fabric store a brightness multiplier
  const WHITE = [1, 1, 1], shadeF = (f) => [f, f, f];
  const skinC = C(st.skin), kc = st.vest, pc = st.pack, dark = 0x1c1c1c;
  const camoTop = st.camo > 0, helmCamo = st.helmet === st.top && camoTop;
  // ---- head (own material, shared geometry, skinned to the head bone)
  const headBone = "DEF-head";
  {
    const key = "hskin" + R.shape; let g = RAW[key];
    if (!g) {
      g = headGeo(R.shape).clone(); const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = bIndex[headBone]; sw[i * 4] = 1; }
      g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4)); RAW[key] = g;
    }
    let hm = null; const fo = { skin: st.skin, masked: R.masked, blank: R.blank, beard: R.beard, hair: R.hair, hairCol: R.hairCol, eye: R.eye, browT: R.browT, openSkin: R.masked ? 0xa07458 : 0 };
    const tex = faceTextureSoon(fo, (t) => { if (hm && !out.disposed) { hm.map = t; } });
    hm = headMaterial(uni, tex); out.materials.push(hm);
    const mesh = new THREE.SkinnedMesh(g, hm); mesh.castShadow = true; mesh.frustumCulled = false; mesh.bindMode = body.bindMode; body.parent.add(mesh); mesh.bind(skel, body.bindMatrix); out.meshes.push(mesh); out.headMeshes.push(mesh);
  }
  const skinKit = [skinC.r, skinC.g, skinC.b];
  if (!R.blank) {
    // nose (skin, or the knit when masked), ears
    const nk = R.masked ? K.KNIT : K.SKIN, nc = R.masked ? skinKit : [skinC.r * 0.95, skinC.g * 0.92, skinC.b * 0.9];
    put(ell(0.0062, 0.0255, 0.0085, 8, 6), nc, nk, headBone, 0, 1.693, 0.0995, -0.42);
    put(ell(0.0082, 0.0068, 0.0082, 8, 6), nc, nk, headBone, 0, 1.674, 0.1085);
    for (const sx of [-1, 1]) put(ell(0.0052, 0.0062, 0.0062, 6, 5), nc, nk, headBone, sx * 0.0085, 1.6695, 0.1035);
    if (!R.masked) for (const sx of [-1, 1]) {
      put(ell(0.0075, 0.031, 0.0215, 8, 6), [skinC.r * 0.98, skinC.g * 0.86, skinC.b * 0.84], K.SKIN, headBone, sx * 0.083, 1.7, -0.004, 0, 0, sx * 0.12);
      put(ell(0.004, 0.019, 0.012, 6, 5), [skinC.r * 0.55, skinC.g * 0.3, skinC.b * 0.28], K.SKIN, headBone, sx * 0.0845, 1.7, 0.002);
    }
  }
  // ---- hair (shell) when not under a helmet / hat that covers it
  const hat = R.hat, helmet = hat === "helmet";
  if (!R.blank && !R.masked && R.hair !== "bald" && R.hair !== "buzz" && !helmet && hat !== "beanie") {
    const hc = C(R.hairCol), rr = mkRng(R.hairCol ^ 0x33);
    const HL = [[0, 0.285], [0.6, 0.30], [1.0, 0.355], [1.35, 0.45], [1.6, 0.54], [2.0, 0.68], [2.6, 0.8], [3.2, 0.86]];
    const big = R.hair === "short";
    const g = shell(S, { key: "hair"+(big?1:0), v1: (phi) => tab(HL, phi) - 0.005, off: (phi, v, t) => (big ? 0.0105 : 0.0065) + 0.002 * Math.sin(phi * 9 + v * 40) * t + (big && Math.abs(phi) < 0.9 && v < 0.2 ? 0.006 * (1 - v / 0.2) : 0), nu: 40, nv: 9 });
    put(g, [hc.r, hc.g, hc.b], K.HAIR, headBone);
  }
  // ---- headgear
  const hatCol = st.helmet, hatKind = helmCamo ? K.CAMO_T : K.PLAIN, hatC = helmCamo ? shadeF(1) : null;
  const hcol = (hex) => { const c = C(hex); return [c.r, c.g, c.b]; };
  if (helmet) {
    const E = [[0, 0.285], [0.9, 0.295], [1.3, 0.3], [1.85, 0.335], [2.4, 0.5], [3.2, 0.62]];
    const sc = hatC || hcol(hatCol);
    put(shell(S, { key: "k2", v1: (p) => tab(E, p), off: 0.0155, nu: 40, nv: 11 }), sc, hatKind, headBone);
    put(shell(S, { key: "k3", v0: (p) => tab(E, p) - 0.02, v1: (p) => tab(E, p), off: (p, v, t) => 0.0155 + 0.005 * Math.sin(t * Math.PI * 0.9), nu: 44, nv: 3 }), hcol(0x242622), K.PLAIN, headBone); // rim band
    put(shell(S, { key: "k4", v1: (p) => tab(E, p) + 0.012, off: 0.006, flip: true, nu: 24, nv: 6 }), hcol(0x1e1e1c), K.PLAIN, headBone); // liner
    put(shell(S, { key: "k5", v0: (p) => 0.135, v1: (p) => 0.165, off: 0.0185, nu: 40, nv: 2, skip: (p) => Math.abs(p) > 2.7 }), hcol(0x2b2d2a), K.PLAIN, headBone); // elastic cover band
    for (const sx of [-1, 1]) {
      put(bbox(0.012, 0.03, 0.115, 0.004), hcol(0x222426), K.METAL, headBone, sx * 0.0995, 1.745, 0.0);
      for (const z of [-0.035, 0.0, 0.035]) put(bbox(0.016, 0.006, 0.01, 0.002), hcol(0x3a3d40), K.METAL, headBone, sx * 0.101, 1.762, z);
    }
    put(bbox(0.044, 0.022, 0.016, 0.007), hcol(0x25272a), K.METAL, headBone, 0, 1.79, 0.093, -0.55); // NVG mount
    put(bbox(0.078, 0.052, 0.048, 0.014), hcol(st.pack), K.PLAIN, headBone, 0, 1.752, -0.122, 0.35); // counterweight pouch
    // chin strap
    for (const sx of [-1, 1]) {
      put(rod([sx * 0.098, 1.725, 0.025], [sx * 0.082, 1.64, 0.03], 0.0042, 0.0042, 4), hcol(0x1c1c1b), K.PLAIN, headBone);
      put(rod([sx * 0.082, 1.64, 0.03], [sx * 0.05, 1.588, 0.065], 0.0042, 0.0042, 4), hcol(0x1c1c1b), K.PLAIN, headBone);
    }
    put(bbox(0.05, 0.012, 0.03, 0.005), hcol(0x25272a), K.PLAIN, headBone, 0, 1.58, 0.07);
    if (st.patch) put(bbox(0.012, 0.012, 0.05, 0.004), st.patch, K.PLAIN, headBone, 0, 1.808, -0.01); // identifying stripe
  } else if (hat === "cap") {
    const E = [[0, 0.3], [1.0, 0.33], [2.2, 0.4], [3.2, 0.44]], sc = hatC || hcol(hatCol);
    put(shell(S, { key: "k6", v1: (p) => tab(E, p), off: 0.0125, nu: 40, nv: 11 }), sc, hatKind, headBone);
    put(shell(S, { key: "k7", v1: (p) => tab(E, p) + 0.012, off: 0.005, flip: true, nu: 24, nv: 5 }), hcol(0x1e1e1c), K.PLAIN, headBone);
    put(bbox(0.02, 0.012, 0.02, 0.005), sc, hatKind, headBone, 0, 1.828, 0.0, 0.0);
    put(visorGeo(S, HEAD_TOP - 0.3 * HEAD_H + 0.003, 0.026), hcol(hatCol).map((x) => x * 0.72), K.PLAIN, headBone);
    put(shell(S, { key: "k8", v0: (p) => tab(E, p) - 0.03, v1: (p) => tab(E, p), off: 0.0135, nu: 40, nv: 2, skip: (p) => Math.abs(p) < 1.1 }), hcol(0x25262a), K.PLAIN, headBone);
  } else if (hat === "boonie") {
    const sc = hatC || hcol(hatCol);
    const prof = [new THREE.Vector2(0.0, 0.058), new THREE.Vector2(0.06, 0.054), new THREE.Vector2(0.092, 0.036), new THREE.Vector2(0.104, 0.0), new THREE.Vector2(0.14, -0.006), new THREE.Vector2(0.168, -0.022), new THREE.Vector2(0.17, -0.027), new THREE.Vector2(0.14, -0.012), new THREE.Vector2(0.101, -0.006)];
    const lg = new THREE.LatheGeometry(prof, 24).scale(1.0, 1, 1.18);
    put(lg, sc, hatKind, headBone, 0, 1.742, 0.0);
    for (let k = 0; k < 3; k++) put(bbox(0.012, 0.01, 0.006, 0.002), hcol(0x25271f), K.PLAIN, headBone, -0.03 + k * 0.03, 1.755, 0.121);
    put(new THREE.TorusGeometry(0.103, 0.0045, 4, 24).rotateX(Math.PI / 2).scale(1, 1, 1.18), hcol(0x25271f), K.PLAIN, headBone, 0, 1.76, 0);
  } else if (hat === "beanie") {
    const E = [[0, 0.44], [1.2, 0.46], [2.2, 0.5], [3.2, 0.52]], sc = hcol(hatCol);
    put(shell(S, { key: "k10", v1: (p) => tab(E, p), off: 0.012, nu: 40, nv: 12 }), sc, K.KNIT, headBone);
    put(shell(S, { key: "k11", v0: (p) => tab(E, p) - 0.08, v1: (p) => tab(E, p), off: 0.0165, nu: 40, nv: 3 }), [sc[0] * 0.85, sc[1] * 0.85, sc[2] * 0.85], K.KNIT, headBone);
    put(shell(S, { key: "k12", v1: (p) => tab(E, p) + 0.012, off: 0.005, flip: true, nu: 24, nv: 5 }), hcol(0x1e1e1c), K.PLAIN, headBone);
  }
  // headset (comms) cups + boom mic
  if (st.headset || helmet) {
    for (const sx of [-1, 1]) {
      put(cylX(0.036, 0.04, 0.026, 14), hcol(0x2a2a28), K.PLAIN, headBone, sx * 0.1, 1.694, -0.004);
      put(cylX(0.026, 0.026, 0.012, 12), hcol(0x3d4043), K.METAL, headBone, sx * 0.114, 1.694, -0.004);
      put(new THREE.TorusGeometry(0.033, 0.008, 6, 16).rotateY(Math.PI / 2), hcol(0x1d1d1c), K.RUBBER, headBone, sx * 0.087, 1.694, -0.004);
    }
    put(rod([-0.1, 1.682, 0.02], [-0.088, 1.652, 0.07], 0.0028, 0.0028, 4), hcol(0x1c1c1b), K.PLAIN, headBone);
    put(rod([-0.088, 1.652, 0.07], [-0.04, 1.638, 0.108], 0.0028, 0.0028, 4), hcol(0x1c1c1b), K.PLAIN, headBone);
    put(ell(0.007, 0.006, 0.01, 6, 5), hcol(0x111111), K.GLOSS, headBone, -0.037, 1.637, 0.11);
  }
  // eye gear
  if (R.gear === "shades") {
    for (const sx of [-1, 1]) {
      put(bbox(0.052, 0.032, 0.008, 0.007), hcol(0x0d0f12), K.GLOSS, headBone, sx * 0.031, 1.707, 0.1045, 0, sx * -0.18);
      put(bbox(0.011, 0.034, 0.03, 0.004), hcol(0x0d0f12), K.GLOSS, headBone, sx * 0.0745, 1.707, 0.088, 0, sx * -0.7);
      put(rod([sx * 0.079, 1.714, 0.078], [sx * 0.085, 1.712, 0.0], 0.0028, 0.0028, 4), hcol(0x15161a), K.PLAIN, headBone);
    }
    put(bbox(0.016, 0.007, 0.007, 0.002), hcol(0x15161a), K.PLAIN, headBone, 0, 1.716, 0.1075);
  } else if (R.gear === "goggles") {
    put(bbox(0.148, 0.05, 0.024, 0.012), hcol(0x25282b), K.RUBBER, headBone, 0, 1.706, 0.097);
    for (const sx of [-1, 1]) {
      put(bbox(0.056, 0.034, 0.008, 0.008), hcol(0x3a3220), K.GLOSS, headBone, sx * 0.033, 1.706, 0.111, 0, sx * -0.12);
      put(bbox(0.02, 0.05, 0.03, 0.01), hcol(0x25282b), K.RUBBER, headBone, sx * 0.082, 1.706, 0.075, 0, sx * -0.9);
    }
    put(shell(S, { key: "k13", v0: () => 0.425, v1: () => 0.495, off: 0.011, nu: 40, nv: 2, skip: (p) => Math.abs(p) > 1.1 && Math.abs(p) < 2.0 }), hcol(0x2e3236), K.PLAIN, headBone);
  }
  // ---- torso: collar, plate carrier, pouches, radio, pack
  const T = "DEF-spine003", N = "DEF-neck";
  put(new THREE.TorusGeometry(0.073, 0.0105, 6, 18, Math.PI * 1.55).rotateX(Math.PI / 2).rotateY(-(Math.PI / 2 + Math.PI * 0.225)), shadeF(1), K.CAMO_T, N, 0, 1.522, -0.011);
  const KC = hcol(kc), PC = hcol(pc), kb = (f) => [KC[0] * f, KC[1] * f, KC[2] * f];
  put(bbox(0.3, 0.31, 0.032, 0.01), KC, K.MOLLE, T, 0, 1.29, 0.12);
  put(bbox(0.3, 0.33, 0.032, 0.01), KC, K.MOLLE, T, 0, 1.30, -0.14);
  put(bbox(0.2, 0.17, 0.006, 0.003), kb(0.72), K.PLAIN, T, 0, 1.33, 0.138); // front plate reveal
  put(bbox(0.2, 0.01, 0.008, 0.003), kb(0.55), K.PLAIN, T, 0, 1.425, 0.138);
  for (const sx of [-1, 1]) {
    put(bbox(0.046, 0.016, 0.28, 0.006), KC, K.PLAIN, T, sx * 0.105, 1.466, -0.01);
    put(bbox(0.034, 0.014, 0.18, 0.005), kb(0.7), K.PLAIN, T, sx * 0.105, 1.478, 0.0);
    put(bbox(0.04, 0.15, 0.25, 0.008), KC, K.MOLLE, T, sx * 0.158, 1.2, -0.01);
    put(bbox(0.02, 0.06, 0.012, 0.004), hcol(0x222222), K.PLAIN, T, sx * 0.14, 1.37, 0.14, 0, 0, sx * 0.4); // shoulder buckle tab
  }
  const pouchC = hcol(pc), pdk = [pouchC[0] * 0.85, pouchC[1] * 0.85, pouchC[2] * 0.85];
  for (const px of [-0.066, 0, 0.066]) { // three small mag pouches, tops open with magazines showing
    put(bbox(0.05, 0.075, 0.03, 0.006), pouchC, K.PLAIN, T, px, 1.185, 0.152);
    put(bbox(0.052, 0.014, 0.032, 0.004), pdk, K.PLAIN, T, px, 1.222, 0.154); // flap lip
    put(bbox(0.036, 0.04, 0.018, 0.004), hcol(0x26292b), K.RUBBER, T, px, 1.238, 0.15); // magazine top
    put(bbox(0.03, 0.006, 0.014, 0.002), hcol(0x7d7f78), K.METAL, T, px, 1.26, 0.15); // round / feed lip
    put(bbox(0.006, 0.03, 0.003, 0.001), hcol(0x222222), K.PLAIN, T, px, 1.182, 0.169);
  }
  put(bbox(0.17, 0.05, 0.022, 0.006), PC, K.PLAIN, T, 0, 1.34, 0.152);
  put(bbox(0.14, 0.004, 0.005, 0.0015), hcol(0x1d1d1d), K.PLAIN, T, 0, 1.35, 0.165);
  put(bbox(0.052, 0.125, 0.064, 0.012), hcol(0x1e2022), K.PLAIN, T, 0.2, 1.24, -0.06); // radio
  put(bbox(0.02, 0.02, 0.02, 0.006), hcol(0x3b3e40), K.METAL, T, 0.2, 1.31, -0.06);
  put(rod([0.2, 1.3, -0.075], [0.215, 1.62, -0.1], 0.0055, 0.0028, 5), hcol(0x1a1a1a), K.PLAIN, T);
  put(bbox(0.1, 0.018, 0.024, 0.007), kb(0.8), K.PLAIN, T, 0, 1.485, -0.168); // grab handle
  if (st.patch) {
    put(bbox(0.066, 0.011, 0.05, 0.004), hcol(0x1e201a), K.PLAIN, "DEF-upper_armL", 0.3, 1.516, -0.065);
    put(bbox(0.052, 0.006, 0.036, 0.0025), hcol(st.patch).map((x) => x * 0.8), K.PLAIN, "DEF-upper_armL", 0.3, 1.523, -0.065);
    put(bbox(0.04, 0.005, 0.05, 0.002), st.patch, K.PLAIN, T, 0, 1.4, 0.164); // chest tag
  }
  if (R.pocket) for (const [bn, sx] of [["DEF-upper_armR", -1], ["DEF-upper_armL", 1]]) {
    if (bn === "DEF-upper_armL" && st.patch) continue;
    put(bbox(0.062, 0.012, 0.05, 0.004), shadeF(0.95), K.CAMO_T, bn, sx * 0.3, 1.513, -0.065);
    put(bbox(0.066, 0.014, 0.022, 0.004), shadeF(0.85), K.CAMO_T, bn, sx * 0.3, 1.518, -0.083);
  }
  // pack
  if (st.packType === "assault") {
    put(taperTop(bbox(0.28, 0.35, 0.13, 0.03), 0.86, 0.9), PC, K.PLAIN, T, 0, 1.255, -0.238);
    put(bbox(0.27, 0.11, 0.15, 0.03), [PC[0] * 0.92, PC[1] * 0.92, PC[2] * 0.92], K.PLAIN, T, 0, 1.4, -0.236);
    put(bbox(0.22, 0.17, 0.016, 0.005), PC, K.MOLLE, T, 0, 1.23, -0.312);
    for (const sx of [-1, 1]) {
      put(bbox(0.058, 0.17, 0.1, 0.02), [PC[0] * 0.88, PC[1] * 0.88, PC[2] * 0.88], K.PLAIN, T, sx * 0.158, 1.19, -0.232);
      put(bbox(0.026, 0.3, 0.008, 0.003), hcol(0x1c1c1c), K.PLAIN, T, sx * 0.07, 1.26, -0.31);
      put(bbox(0.02, 0.024, 0.012, 0.004), hcol(0x3a3d40), K.METAL, T, sx * 0.07, 1.33, -0.316);
    }
    put(new THREE.CylinderGeometry(0.044, 0.044, 0.25, 10).rotateZ(Math.PI / 2), hcol(0x34362c), K.PLAIN, T, 0, 1.075, -0.265);
    put(bbox(0.01, 0.05, 0.016, 0.003), hcol(0x1c1c1c), K.PLAIN, T, -0.07, 1.075, -0.265);
  } else if (st.packType === "hydro") {
    put(taperTop(bbox(0.2, 0.3, 0.07, 0.022), 0.88, 0.9), PC, K.PLAIN, T, 0, 1.275, -0.2);
    put(bbox(0.16, 0.16, 0.012, 0.004), PC, K.MOLLE, T, 0, 1.25, -0.242);
    put(bbox(0.05, 0.016, 0.03, 0.006), hcol(0x24272a), K.PLAIN, T, 0, 1.438, -0.2);
    put(bbox(0.02, 0.2, 0.006, 0.002), hcol(0x1c1c1c), K.PLAIN, T, -0.06, 1.28, -0.241);
    put(bbox(0.02, 0.2, 0.006, 0.002), hcol(0x1c1c1c), K.PLAIN, T, 0.06, 1.28, -0.241);
    put(rod([0.07, 1.44, -0.2], [0.09, 1.5, -0.12], 0.0042, 0.0042, 4), hcol(0x25272a), K.RUBBER, T);
    put(rod([0.09, 1.5, -0.12], [0.1, 1.5, 0.06], 0.0042, 0.0042, 4), hcol(0x25272a), K.RUBBER, T);
    put(rod([0.1, 1.5, 0.06], [0.085, 1.405, 0.14], 0.0042, 0.0042, 4), hcol(0x25272a), K.RUBBER, T);
    put(bbox(0.012, 0.016, 0.02, 0.004), hcol(0x3a3d40), K.METAL, T, 0.085, 1.395, 0.146);
  }
  // ---- belt, holster, hip pouches
  const H = "DEF-hips", belt = hcol(st.belt || 0x2b2b28);
  put(new THREE.TorusGeometry(0.152, 0.022, 6, 28).rotateX(Math.PI / 2).scale(1, 0.85, 0.84), belt, K.MOLLE, H, 0, 0.975, -0.02);
  put(bbox(0.048, 0.034, 0.012, 0.004), hcol(0x55585a), K.METAL, H, 0, 0.975, 0.112);
  for (const sx of [-1, 1]) {
    put(bbox(0.06, 0.09, 0.08, 0.012), PC, K.PLAIN, H, sx * 0.15, 0.935, -0.07);
    put(bbox(0.064, 0.026, 0.084, 0.01), [PC[0] * 0.9, PC[1] * 0.9, PC[2] * 0.9], K.PLAIN, H, sx * 0.15, 0.973, -0.07);
  }
  put(bbox(0.05, 0.16, 0.09, 0.012), hcol(0x1c1c1c), K.LEATHER, "DEF-thighR", -0.182, 0.85, 0.02);
  put(bbox(0.056, 0.028, 0.1, 0.01), hcol(0x25252a), K.LEATHER, "DEF-thighR", -0.182, 0.93, 0.02);
  put(bbox(0.03, 0.12, 0.06, 0.008), hcol(0x1c1c1c), K.PLAIN, H, -0.158, 0.925, 0.03);
  // ---- legs: cargo pockets, knee pads, boots
  for (const sx of [-1, 1]) {
    const leg = sx < 0 ? "R" : "L", th = "DEF-thigh" + leg, sh = "DEF-shin" + leg, ft = "DEF-foot" + leg, to = "DEF-toe" + leg;
    const py = sx < 0 ? -0.09 : 0; // the right thigh carries the holster higher up, so its pocket sits lower
    put(bbox(0.034, 0.14, 0.115, 0.01), shadeF(0.96), K.CAMO_L, th, sx * 0.178, 0.7 + py, 0.0);
    put(bbox(0.038, 0.034, 0.12, 0.01), shadeF(0.86), K.CAMO_L, th, sx * 0.178, 0.78 + py, 0.0);
    put(bbox(0.012, 0.012, 0.01, 0.003), hcol(0x2a2a26), K.PLAIN, th, sx * 0.199, 0.76 + py, 0.0);
    put(bbox(0.092, 0.1, 0.034, 0.014), hcol(st.knee || dark), K.RUBBER, sh, sx * 0.089, 0.535, 0.06);
    put(bbox(0.1, 0.014, 0.012, 0.005), hcol(st.knee || dark), K.PLAIN, sh, sx * 0.089, 0.598, 0.045);
    put(bbox(0.1, 0.014, 0.012, 0.005), hcol(st.knee || dark), K.PLAIN, sh, sx * 0.089, 0.47, 0.045);
    // boots: cuff ring, tongue + laces, soles
    put(new THREE.TorusGeometry(0.0505, 0.0115, 6, 18).rotateX(Math.PI / 2).scale(1, 1, 1.08), hcol(st.boots), K.LEATHER, sh, sx * 0.089, 0.196, -0.012);
    put(bbox(0.05, 0.11, 0.014, 0.005), hcol(st.boots).map((x) => x * 1.12), K.LEATHER, sh, sx * 0.089, 0.135, 0.044, -0.1);
    for (let k = 0; k < 4; k++) put(bbox(0.056, 0.006, 0.006, 0.002), hcol(0x8a8576), K.PLAIN, sh, sx * 0.089, 0.1 + k * 0.026, 0.053, -0.1);
    put(bbox(0.104, 0.024, 0.15, 0.008), hcol(0x181716), K.RUBBER, ft, sx * 0.089, 0.012, 0.0);
    put(bbox(0.1, 0.022, 0.1, 0.008), hcol(0x181716), K.RUBBER, to, sx * 0.089, 0.011, 0.165);
    put(bbox(0.092, 0.034, 0.036, 0.008), hcol(0x181716), K.RUBBER, ft, sx * 0.089, 0.022, -0.086);
  }
  // ---- gloves: knuckle guards and wrist straps
  for (const sx of [-1, 1]) {
    const hb = sx < 0 ? "DEF-handR" : "DEF-handL", gc = hcol(st.glove);
    put(bbox(0.056, 0.014, 0.078, 0.006), gc.map((x) => x * 0.72), K.RUBBER, hb, sx * 0.812, 1.465, -0.07);
    put(bbox(0.018, 0.012, 0.074, 0.004), gc.map((x) => x * 1.2), K.LEATHER, hb, sx * 0.79, 1.468, -0.07);
    put(bbox(0.02, 0.012, 0.05, 0.004), gc.map((x) => x * 0.9), K.PLAIN, hb, sx * 0.776, 1.472, -0.07);
  }
  // merge: one skinned mesh for the body kit, one for the head kit
  for (const k of ["main", "head"]) {
    if (!groups[k].length) continue;
    const merged = mergeBufferGeometries(groups[k], false); if (!merged) continue; for (const g of groups[k]) g.dispose();
    const mesh = new THREE.SkinnedMesh(merged, kmat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.bindMode = body.bindMode;
    body.parent.add(mesh); mesh.bind(skel, body.bindMatrix); out.meshes.push(mesh); out.geos.push(merged); if (k === "head") out.headMeshes.push(mesh);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// first-person arms: sleeve (with seams / camo), rolled sleeve option, cuff, gloved hand with knuckle guard and curled fingers
export function makeVMArmsMeshes(style) {
  const R = resolveStyle(style), uni = makeUniforms(style), mat = kitMaterial(uni);
  const mk = (geo, color, kind, ysc = 1) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (ysc !== 1) g.scale(1, ysc, 1);
    const n = g.attributes.position.count, col = new Float32Array(n * 3), kd = new Float32Array(n), c = Array.isArray(color) ? color : (() => { const cc = C(color); return [cc.r, cc.g, cc.b]; })();
    for (let i = 0; i < n; i++) { col.set(c, i * 3); kd[i] = kind; }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("aKind", new THREE.BufferAttribute(kd, 1)); return g;
  };
  const sc = C(style.skin), SK = [sc.r, sc.g, sc.b], gl = C(style.glove), GL = [gl.r, gl.g, gl.b], vc = C(style.vest), VC = [vc.r, vc.g, vc.b];
  const arm = (side) => {
    const g = new THREE.Group();
    const pr = []; // lathe profile of the sleeve: elbow (y 0) to wrist (y 1)
    if (R.rolled) pr.push(new THREE.Vector2(0.041, 0), new THREE.Vector2(0.04, 0.2), new THREE.Vector2(0.038, 0.42), new THREE.Vector2(0.0445, 0.46), new THREE.Vector2(0.0455, 0.52), new THREE.Vector2(0.034, 0.56), new THREE.Vector2(0.03, 1));
    else pr.push(new THREE.Vector2(0.041, 0), new THREE.Vector2(0.0405, 0.15), new THREE.Vector2(0.036, 0.5), new THREE.Vector2(0.032, 0.9), new THREE.Vector2(0.03, 1));
    const lg = new THREE.LatheGeometry(pr, 14);
    // sleeve geometry: camo / skin split for rolled sleeves
    const parts = [];
    if (R.rolled) {
      const lo = new THREE.LatheGeometry(pr.slice(0, 6), 14), hi = new THREE.LatheGeometry(pr.slice(5), 14);
      parts.push(mk(lo, [1, 1, 1], K.CAMO_T, 0.28), mk(hi, SK, K.SKIN, 0.28));
    } else parts.push(mk(lg, [1, 1, 1], K.CAMO_T, 0.28));
    const fore = new THREE.Mesh(mergeBufferGeometries(parts), mat);
    const cuffG = mk(new THREE.CylinderGeometry(0.0385, 0.0385, 0.04, 14).translate(0, 0.02, 0), [vc.r * 0.7, vc.g * 0.7, vc.b * 0.7], K.PLAIN);
    const cuff = new THREE.Mesh(cuffG, mat);
    const hand = new THREE.Group(), hp = [];
    const mkp = (geo, color, kind, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)); const gg = geo.clone().applyMatrix4(m); hp.push(mk(gg, color, kind)); };
    mkp(bbox(0.07, 0.085, 0.042, 0.012), GL, K.LEATHER, 0, 0.045, 0);
    mkp(bbox(0.056, 0.02, 0.014, 0.005), GL.map((x) => x * 0.7), K.RUBBER, 0, 0.075, -0.024);
    mkp(bbox(0.074, 0.02, 0.046, 0.008), GL.map((x) => x * 0.8), K.PLAIN, 0, 0.005, 0);
    for (let k = 0; k < 4; k++) {
      const fx = -0.027 + k * 0.018;
      mkp(bbox(0.016, 0.044, 0.016, 0.006), GL, K.LEATHER, fx, 0.1, 0.018, 0.95);
      mkp(bbox(0.0155, 0.034, 0.0155, 0.006), GL, K.LEATHER, fx, 0.112, 0.056, 2.0);
    }
    mkp(bbox(0.022, 0.05, 0.022, 0.008), GL, K.LEATHER, 0.036, 0.03, 0.012, 0, 0, -0.6);
    const hmesh = new THREE.Mesh(mergeBufferGeometries(hp), mat); hand.add(hmesh);
    g.add(fore, cuff, hand); g.userData = { fore, cuff, hand }; return g;
  };
  const grp = new THREE.Group(); grp.userData.r = arm(1); grp.userData.l = arm(-1); grp.add(grp.userData.r, grp.userData.l);
  grp.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
  grp.userData.uni = uni; grp.userData.foreLen = 0.28; return grp;
}
