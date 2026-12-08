// DILLY NITE — HUD, cached island minimap/full map, floating damage numbers, locker & summary modals.
import {
  HALF, SEA, POIS, WEAPONS, HEALS, RARITIES, AMMO_CAPS,
  MATS, MAT_LIST, BUILD_PIECES, SKINS, PICKAXES, GLIDERS, EMOTES, STORM_PHASES
} from "./data.js?v=20261208233859";
import { clamp, lerp, wrapA, fmtTime } from "./util.js?v=20261208233859";
import { terrainH, surfaceAt, poiAt } from "./world.js?v=20261208233859";

const LAKE_C = POIS.find((p) => p.id === "lootlake") || { x: 0, z: 0 };
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const hexCss = (n) => "#" + (Number(n || 0) >>> 0).toString(16).padStart(6, "0");

const H = {
  actions: {},
  mapCanvas: null,
  mapWorld: null,
  dmgNums: [],
  dmgDirs: [],
  killFeed: [],
  toastT: 0,
  bannerT: 0,
  hitT: 0,
  lastHotbarHtml: "",
  lastAmmoHtml: "",
  lastPromptHtml: "",
  lastCompassMarks: "",
  lastNow: performance.now(),
  bound: false
};

// ---------------------------------------------------------------------------------------------
// 3D -> 2D screen projection (uses Three.js PerspectiveCamera matrices directly)
function projectToScreen(x, y, z, cam, vw, vh) {
  if (!cam || !cam.matrixWorldInverse || !cam.projectionMatrix) return null;
  const v = cam.matrixWorldInverse.elements;
  const vx = v[0] * x + v[4] * y + v[8] * z + v[12];
  const vy = v[1] * x + v[5] * y + v[9] * z + v[13];
  const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
  const vw0 = v[3] * x + v[7] * y + v[11] * z + v[15];
  if (vz >= -0.08) return null;
  const p = cam.projectionMatrix.elements;
  const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw0;
  const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw0;
  const cz = p[2] * vx + p[6] * vy + p[10] * vz + p[14] * vw0;
  const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw0;
  if (cw <= 0.0001) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  if (ndcZ < -1 || ndcZ > 1) return null;
  return {
    sx: (ndcX * 0.5 + 0.5) * vw,
    sy: (-ndcY * 0.5 + 0.5) * vh,
    visible: ndcX >= -1.08 && ndcX <= 1.08 && ndcY >= -1.08 && ndcY <= 1.08
  };
}

// ---------------------------------------------------------------------------------------------
// Offscreen island terrain bitmap cache (rebuilt once per match / world instance)
function surfaceRGB(surf, h, wx, wz) {
  const s = typeof surf === "string" ? surf.toLowerCase() : surf;
  // Ocean water
  if (s === "water" || s === "ocean" || s === 0 || h <= SEA + 0.05) {
    const depth = clamp(-h / 26, 0, 1);
    return [24 - 10 * depth, 114 - 38 * depth, 186 - 44 * depth];
  }
  // Glassmere Lake shallow bright aqua-blue
  const lakeD = Math.hypot(wx - LAKE_C.x, wz - LAKE_C.z);
  if (s === "lake" || (lakeD < 108 && h <= 4.4)) {
    const k = clamp((h - 1.0) / 3.5, 0, 1);
    return [46 + 18 * k, 158 + 20 * k, 224 - 12 * k];
  }
  // Sand / coast
  if (s === "sand" || s === "beach" || s === 1 || h < 2.8) {
    return [219, 198, 134];
  }
  // Roads / urban pavement
  if (s === "road" || s === "asphalt" || s === "concrete" || s === "city" || s === 5 || s === 6) {
    return [108, 116, 128];
  }
  // Farm / dirt (Harvest Flats / Rustbelt Yard)
  if (s === "farm" || s === "dirt" || s === "soil" || s === 4) {
    return [176, 146, 84];
  }
  // Rock / cliff
  if (s === "rock" || s === "cliff" || s === "stone" || s === 3) {
    return [136, 138, 132];
  }
  // Lush grass (brighter on hills)
  const elev = clamp((h - 10) / 38, 0, 1);
  return [
    Math.round(lerp(72, 108, elev)),
    Math.round(lerp(164, 192, elev)),
    Math.round(lerp(62, 74, elev))
  ];
}

export function ensureMapCache(W) {
  if (!W) return H.mapCanvas;
  if (H.mapCanvas && H.mapWorld === W) return H.mapCanvas;

  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(S, S);
  const data = img.data;

  for (let j = 0; j < S; j++) {
    const wz = (j / S) * 2 * HALF - HALF;
    for (let i = 0; i < S; i++) {
      const wx = (i / S) * 2 * HALF - HALF;
      const h = terrainH(W, wx, wz);
      const surf = surfaceAt ? surfaceAt(W, wx, wz) : null;
      const rgb = surfaceRGB(surf, h, wx, wz);

      let shade = 1;
      let contour = 1;
      if (h > SEA + 0.05) {
        const hx = terrainH(W, wx + 4, wz) - terrainH(W, wx - 4, wz);
        const hz = terrainH(W, wx, wz + 4) - terrainH(W, wx, wz - 4);
        shade = clamp(1 + (-hx - hz) * 0.055, 0.72, 1.24);
        // Subtle topographic contour lines every 12m
        if (h > 4 && Math.abs(((h % 12) + 12) % 12) < 0.55) contour = 0.91;
      }
      // Crisp bright shoreline foam ring
      const shore = h > -0.8 && h < 0.75 ? 1.14 : 1;

      const idx = (j * S + i) * 4;
      data[idx]     = clamp(Math.round(rgb[0] * shade * contour * shore), 0, 255);
      data[idx + 1] = clamp(Math.round(rgb[1] * shade * contour * shore), 0, 255);
      data[idx + 2] = clamp(Math.round(rgb[2] * shade * contour * shore), 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tx = (v) => ((v + HALF) / (2 * HALF)) * S;

  // Roads (support { pts: [[x,y,z] | [x,z] | {x,z}] } or array of points)
  if (Array.isArray(W.roads)) {
    ctx.save();
    ctx.strokeStyle = "#525866";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const rd of W.roads) {
      const pts = Array.isArray(rd) ? rd : rd && Array.isArray(rd.pts) ? rd.pts : null;
      if (!pts || pts.length < 2) continue;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const px = Array.isArray(p) ? p[0] : p.x;
        const pz = Array.isArray(p) ? (p.length >= 3 ? p[2] : p[1]) : p.z;
        if (idx === 0) ctx.moveTo(tx(px), tx(pz));
        else ctx.lineTo(tx(px), tx(pz));
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  // Buildings / POI roofs
  const buildings = Array.isArray(W.buildings) ? W.buildings : (Array.isArray(W.structures) ? W.structures : []);
  if (buildings.length) {
    ctx.save();
    for (const b of buildings) {
      if (!b) continue;
      let x0, z0, x1, z1;
      if (b.minX != null && b.maxX != null) {
        x0 = b.minX; x1 = b.maxX; z0 = b.minZ; z1 = b.maxZ;
      } else if (b.x0 != null && b.x1 != null) {
        x0 = b.x0; x1 = b.x1; z0 = b.z0; z1 = b.z1;
      } else if (b.x != null && b.z != null) {
        const hw = (b.w ?? b.hw * 2 ?? 10) * 0.5;
        const hd = (b.d ?? b.hd * 2 ?? 10) * 0.5;
        x0 = b.x - hw; x1 = b.x + hw; z0 = b.z - hd; z1 = b.z + hd;
      } else continue;
      const rx = tx(x0), rz = tx(z0);
      const rw = Math.max(2.2, tx(x1) - rx);
      const rh = Math.max(2.2, tx(z1) - rz);
      ctx.fillStyle = b.roofColor || "#d6d3d1";
      ctx.fillRect(rx, rz, rw, rh);
      ctx.strokeStyle = "rgba(15, 23, 42, 0.65)";
      ctx.lineWidth = 0.7;
      ctx.strokeRect(rx, rz, rw, rh);
    }
    ctx.restore();
  }

  // Map grid overlay (A-J, 1-10 style subtle lines)
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1;
  const cells = 10;
  for (let i = 1; i < cells; i++) {
    const p = (i / cells) * S;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }
  ctx.restore();

  H.mapCanvas = c;
  H.mapWorld = W;
  return c;
}

export function invalidateMapCache() {
  H.mapCanvas = null;
  H.mapWorld = null;
}

// ---------------------------------------------------------------------------------------------
// Normalization helpers for Sim state
function getWorld(M) {
  return (M && (M.W || M.world)) || H.mapWorld || null;
}

function getStorm(M) {
  const s = M && M.storm;
  if (!s) return null;
  const cx = s.cx ?? s.x ?? 0;
  const cz = s.cz ?? s.z ?? 0;
  const r = s.r ?? s.rad ?? HALF * 1.45;
  const nx = s.nx ?? s.nextX ?? s.targetX ?? cx;
  const nz = s.nz ?? s.nextZ ?? s.targetZ ?? cz;
  const nr = s.nr ?? s.nextR ?? s.targetR ?? r;
  const phaseIdx = s.phase ?? s.st ?? s.idx ?? 0;
  const shrinking = s.shrinking != null ? !!s.shrinking : (s.state === "shrink" || s.ph === "shrink");
  const done = s.done || s.state === "done" || s.ph === "done";
  const timeLeft = s.t ?? s.timer ?? s.rem ?? 0;
  const dps = s.dps ?? (STORM_PHASES[phaseIdx] ? STORM_PHASES[phaseIdx].dps : 1);
  return { cx, cz, r, nx, nz, nr, phaseIdx, shrinking, done, timeLeft, dps };
}

function getBus(M) {
  const b = M && M.bus;
  if (!b) return null;
  const active = b.active != null ? !!b.active : !b.gone;
  // Support start/end endpoints (ax/az -> bx/bz or start/end)
  const ax = b.ax ?? b.x0 ?? (b.start ? b.start.x : null);
  const az = b.az ?? b.z0 ?? (b.start ? b.start.z : null);
  const bx = b.bx ?? b.x1 ?? (b.end ? b.end.x : null);
  const bz = b.bz ?? b.z1 ?? (b.end ? b.end.z : null);
  return {
    active,
    x: b.x ?? 0,
    y: b.y ?? 200,
    z: b.z ?? 0,
    dx: b.dx ?? (ax != null && bx != null ? bx - ax : 1),
    dz: b.dz ?? (az != null && bz != null ? bz - az : 0),
    ax, az, bx, bz,
    canJump: b.canJump != null ? !!b.canJump : active
  };
}

function getPlayerSlots(me) {
  // Always returns 6-element array: index 0 = Pickaxe, indices 1..5 = 5 inventory slots
  const out = [{ kind: "pickaxe", id: "pickaxe", name: "Pickaxe" }, null, null, null, null, null];
  if (!me) return { slots: out, activeSlot: 0 };
  const raw = Array.isArray(me.slots) ? me.slots : (me.inv && Array.isArray(me.inv.slots) ? me.inv.slots : null);
  const active = me.slot ?? (me.inv ? me.inv.slot : 0) ?? 0;
  if (raw) {
    const hasPickaxeAt0 = raw.length >= 6 && (
      raw[0] == null || raw[0].kind === "pickaxe" || raw[0].type === "pickaxe" || raw[0].id === "pickaxe"
    );
    if (hasPickaxeAt0) {
      for (let i = 1; i < 6; i++) out[i] = raw[i] || null;
      return { slots: out, activeSlot: clamp(active, 0, 5) };
    } else {
      for (let i = 0; i < 5; i++) out[i + 1] = raw[i] || null;
      return { slots: out, activeSlot: clamp(active, 0, 5) };
    }
  }
  return { slots: out, activeSlot: clamp(active, 0, 5) };
}

function getSlotMeta(item) {
  if (!item) return null;
  if (item.kind === "pickaxe" || item.type === "pickaxe" || item.id === "pickaxe") {
    return { kind: "pickaxe", label: "PICKAXE", sub: "∞", color: "#38bdf8", name: "Harvesting Tool" };
  }
  const w = WEAPONS[item.id];
  if (w) {
    const rarIdx = clamp(item.rarity ?? item.r ?? w.minRar ?? 0, 0, RARITIES.length - 1);
    const rar = RARITIES[rarIdx];
    const shortName = w.id === "ar" ? "AR"
      : w.id === "burst" ? "BURST"
      : w.id === "pump" ? "PUMP"
      : w.id === "tac" ? "TAC"
      : w.id === "smg" ? "SMG"
      : w.id === "pistol" ? "PISTOL"
      : w.id === "bolt" ? "SNIPER"
      : w.id === "rpg" ? "RPG"
      : w.name.slice(0, 7).toUpperCase();
    return {
      kind: "weapon",
      id: w.id,
      name: w.name,
      label: shortName,
      sub: `${item.mag ?? w.mag}`,
      color: rar.color,
      rarity: rar,
      weapon: w,
      mag: item.mag ?? w.mag
    };
  }
  const h = HEALS[item.id];
  if (h) {
    const rarIdx = clamp(item.rarity ?? item.r ?? h.rarity ?? 0, 0, RARITIES.length - 1);
    const rar = RARITIES[rarIdx];
    const cnt = item.count ?? item.qty ?? item.n ?? 1;
    return {
      kind: "heal",
      id: h.id,
      name: h.name,
      label: (h.short || h.name).toUpperCase(),
      sub: `×${cnt}`,
      color: rar.color,
      rarity: rar,
      heal: h,
      count: cnt
    };
  }
  return { kind: "other", label: String(item.id || "ITEM").toUpperCase().slice(0, 7), sub: "", color: "#9ca3af", name: String(item.id || "Item") };
}

function getAliveCount(M) {
  if (!M) return 0;
  if (typeof M.alive === "number") return M.alive;
  if (Array.isArray(M.players)) {
    let n = 0;
    for (const p of M.players) if (p && p.st !== "dead" && p.alive !== false) n++;
    return n;
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------
// initHUD(actions)
export function initHUD(actions = {}) {
  H.actions = actions || {};
  H.lastHotbarHtml = "";
  H.lastAmmoHtml = "";
  H.lastPromptHtml = "";
  H.lastCompassMarks = "";
  H.dmgNums = [];
  H.killFeed = [];
  H.toastT = 0;
  H.bannerT = 0;
  H.hitT = 0;

  // Build compass tick strip once
  const strip = $("compassStrip");
  if (strip && !strip.dataset.built) {
    const dirs = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
    let html = "";
    for (let deg = -360; deg <= 720; deg += 15) {
      const a = ((deg % 360) + 360) % 360;
      const left = (deg + 360) * 4;
      if (dirs[a] != null) {
        html += `<span class="${a % 90 === 0 ? "cardinal" : ""}" style="left:${left}px">${dirs[a]}</span>`;
      } else {
        html += `<i style="left:${left}px"></i>`;
      }
    }
    strip.innerHTML = html + `<div id="compassMarks"></div>`;
    strip.dataset.built = "1";
  }

  if (!H.bound) {
    H.bound = true;

    // Interactive click on full map to drop a waypoint pin
    const fullMap = $("fullMap");
    if (fullMap) {
      fullMap.addEventListener("click", (e) => {
        const pt = mapClickToWorld(e.clientX, e.clientY, fullMap);
        if (pt && typeof H.actions.onMapPin === "function") H.actions.onMapPin(pt.x, pt.z);
      });
      fullMap.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        if (typeof H.actions.onClearPin === "function") H.actions.onClearPin();
      });
    }
    const bClearPing = $("bClearPing");
    if (bClearPing) bClearPing.addEventListener("click", () => {
      if (typeof H.actions.onClearPin === "function") H.actions.onClearPin();
    });
    const bMapClose = $("bMapClose");
    if (bMapClose) bMapClose.addEventListener("click", () => {
      if (typeof H.actions.onToggleMap === "function") H.actions.onToggleMap(false);
    });

    // Clickable build bar pieces (great on touch / mouse)
    const buildBar = $("buildBar");
    if (buildBar) {
      buildBar.addEventListener("click", (e) => {
        const btn = e.target.closest(".bPiece");
        if (btn && btn.dataset.piece && typeof H.actions.onSelectPiece === "function") {
          H.actions.onSelectPiece(btn.dataset.piece);
        }
      });
    }

    // Clickable material tiles
    document.querySelectorAll(".matTile[data-mat]").forEach((tile) => {
      tile.addEventListener("click", () => {
        if (typeof H.actions.onSelectMat === "function") H.actions.onSelectMat(tile.dataset.mat);
      });
    });

    // Clickable hotbar slots
    const hotbar = $("hotbar");
    if (hotbar) {
      hotbar.addEventListener("click", (e) => {
        const slotEl = e.target.closest(".hSlot");
        if (slotEl && slotEl.dataset.slot != null && typeof H.actions.onSelectSlot === "function") {
          H.actions.onSelectSlot(Number(slotEl.dataset.slot));
        }
      });
    }
  }

  resetHUD();
}

export function resetHUD() {
  H.dmgNums = [];
  H.dmgDirs = [];
  H.killFeed = [];
  H.toastT = 0;
  H.bannerT = 0;
  H.hitT = 0;
  H.lastHotbarHtml = "";
  H.lastAmmoHtml = "";
  H.lastPromptHtml = "";
  const kf = $("killFeed"); if (kf) kf.innerHTML = "";
  const dl = $("dmgLayer"); if (dl) dl.innerHTML = "";
  const dr = $("dmgDirRing"); if (dr) dr.innerHTML = "";
  const sb = $("staminaBar"); if (sb) sb.classList.add("full");
  const wr = $("weakReticle"); if (wr) wr.classList.add("hidden");
  const bp = $("busPrompt"); if (bp) bp.classList.add("hidden");
  const pr = $("prompt"); if (pr) pr.classList.add("hidden");
  const aw = $("actWrap"); if (aw) aw.classList.add("hidden");
  const sc = $("scopeOverlay"); if (sc) sc.classList.add("hidden");
  const st = $("stormTint"); if (st) st.style.opacity = "0";
  const ht = $("hurtTint"); if (ht) ht.style.opacity = "0";
  const bn = $("banner"); if (bn) bn.style.opacity = "0";
  const ts = $("toast"); if (ts) ts.style.opacity = "0";
}

export function mapClickToWorld(clientX, clientY, canvas) {
  if (!canvas) return null;
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const nx = clamp((clientX - r.left) / r.width, 0, 1);
  const nz = clamp((clientY - r.top) / r.height, 0, 1);
  return {
    x: nx * 2 * HALF - HALF,
    z: nz * 2 * HALF - HALF
  };
}

// ---------------------------------------------------------------------------------------------
// updateWinsBadge(saved)
export function updateWinsBadge(saved = {}) {
  const wb = $("winsBadge");
  if (!wb) return;
  const wins = Number(saved.wins || 0);
  const kills = Number(saved.kills || 0);
  const best = saved.bestPlace ? `#${saved.bestPlace}` : "—";
  wb.classList.toggle("has-win", wins >= 1);
  const top = wb.querySelector(".wbTop");
  const sub = wb.querySelector(".wbSub");
  if (top) top.textContent = `${wins} WIN${wins === 1 ? "" : "S"}`;
  if (sub) {
    sub.textContent = wins >= 1
      ? `Champion Parasol Unlocked · ${kills} Elims · Best ${best}`
      : `Win 1 match for the Champion Parasol · ${kills} Elims`;
  }
}

// ---------------------------------------------------------------------------------------------
// Floating Damage Numbers, Directional Damage Arcs, Kill Feed, Hitmarker, Toast & Banner
export function pushDamageDir(ax, az) {
  const ring = $("dmgDirRing");
  if (!ring || !Number.isFinite(ax) || !Number.isFinite(az)) return;
  const el = document.createElement("div");
  el.className = "dmgArc";
  el.innerHTML = `<svg viewBox="0 0 152 152" width="152" height="152" aria-hidden="true">`
    + `<path d="M51 14 A66 66 0 0 1 101 14" fill="none" stroke="#ff384c" stroke-width="6.5" stroke-linecap="round"/>`
    + `<polygon points="76,3 70,13 82,13" fill="#fff"/>`
    + `</svg>`;
  ring.appendChild(el);
  H.dmgDirs.push({ el, ax, az, t: 0, dur: 1.15 });
  while (H.dmgDirs.length > 4) {
    const old = H.dmgDirs.shift();
    if (old && old.el && old.el.parentNode) old.el.parentNode.removeChild(old.el);
  }
}

export function pushDamageNumber(x, y, z, amt, kind = "hp") {
  const dl = $("dmgLayer");
  if (!dl) return;
  const el = document.createElement("div");
  const cls = kind === "shield" ? "shield" : kind === "crit" || kind === "head" ? "crit" : kind === "weak" ? "weak" : kind === "storm" ? "storm" : "";
  el.className = "dmgNum" + (cls ? " " + cls : "");
  const val = Math.max(1, Math.round(Number(amt) || 0));
  el.textContent = kind === "weak" ? `${val}!` : String(val);
  dl.appendChild(el);
  H.dmgNums.push({
    el,
    x: x + (Math.random() - 0.5) * 0.45,
    y: y + 0.25,
    z: z + (Math.random() - 0.5) * 0.45,
    vy: kind === "crit" || kind === "weak" ? 1.9 : 1.45,
    t: 0,
    dur: 0.95
  });
  // Cap simultaneous floating numbers
  while (H.dmgNums.length > 24) {
    const old = H.dmgNums.shift();
    if (old && old.el && old.el.parentNode) old.el.parentNode.removeChild(old.el);
  }
}

export function flashHitMarker(kind = "hp") {
  const hm = $("hitMarker");
  if (!hm) return;
  H.hitT = kind === "elim" ? 0.34 : 0.2;
  hm.classList.remove("shield", "crit", "elim");
  if (kind === "shield") hm.classList.add("shield");
  else if (kind === "crit" || kind === "head") hm.classList.add("crit");
  else if (kind === "elim") hm.classList.add("elim");
  hm.style.opacity = "1";
}

export function pushKillFeed(html) {
  const kf = $("killFeed");
  if (!kf || !html) return;
  const row = document.createElement("div");
  const lower = String(html).toLowerCase();
  const cls = lower.includes("pilot") || lower.includes("blimp") ? "bus"
    : lower.includes("dilly") || lower.includes("you ") ? "me"
    : "elim";
  row.className = `kfRow ${cls}`;
  row.innerHTML = html;
  kf.appendChild(row);
  H.killFeed.push({ el: row, t: 8.5 });
  while (H.killFeed.length > 6) {
    const old = H.killFeed.shift();
    if (old && old.el && old.el.parentNode) old.el.parentNode.removeChild(old.el);
  }
}

export function toast(msg, dur = 2.4) {
  const el = $("toast");
  if (!el) return;
  el.textContent = String(msg ?? "");
  el.style.opacity = "1";
  H.toastT = Math.max(0.4, Number(dur) || 2.4);
}

export function banner(title, sub = "", dur = 3.2, style = "") {
  const wrap = $("banner");
  if (!wrap) return;
  const tEl = $("bannerTitle");
  const sEl = $("bannerSub");
  if (tEl) tEl.textContent = String(title ?? "");
  if (sEl) sEl.textContent = String(sub ?? "");
  wrap.classList.remove("storm", "victory");
  if (style === "storm") wrap.classList.add("storm");
  else if (style === "victory") wrap.classList.add("victory");
  wrap.style.opacity = "1";
  H.bannerT = Math.max(0.5, Number(dur) || 3.2);
}

// ---------------------------------------------------------------------------------------------
// updateHUD(M, me, cam, opts)
export function updateHUD(M, me, cam, opts = {}) {
  const now = performance.now();
  const dt = opts.dt != null ? opts.dt : clamp((now - H.lastNow) / 1000, 0, 0.1);
  H.lastNow = now;

  // Timers: toast, banner, hitmarker, kill feed
  if (H.toastT > 0) {
    H.toastT -= dt;
    if (H.toastT <= 0) { const ts = $("toast"); if (ts) ts.style.opacity = "0"; }
  }
  if (H.bannerT > 0) {
    H.bannerT -= dt;
    if (H.bannerT <= 0) { const bn = $("banner"); if (bn) bn.style.opacity = "0"; }
  }
  if (H.hitT > 0) {
    H.hitT -= dt;
    if (H.hitT <= 0) { const hm = $("hitMarker"); if (hm) hm.style.opacity = "0"; }
  }
  for (let i = H.killFeed.length - 1; i >= 0; i--) {
    H.killFeed[i].t -= dt;
    if (H.killFeed[i].t <= 0) {
      const item = H.killFeed.splice(i, 1)[0];
      if (item.el && item.el.parentNode) item.el.parentNode.removeChild(item.el);
    } else if (H.killFeed[i].t < 0.8) {
      H.killFeed[i].el.style.opacity = String(clamp(H.killFeed[i].t / 0.8, 0, 1));
    }
  }

  // Floating 3D-projected damage numbers
  const vw = window.innerWidth, vh = window.innerHeight;
  for (let i = H.dmgNums.length - 1; i >= 0; i--) {
    const n = H.dmgNums[i];
    n.t += dt;
    n.y += n.vy * dt;
    n.vy *= 0.94;
    if (n.t >= n.dur) {
      if (n.el && n.el.parentNode) n.el.parentNode.removeChild(n.el);
      H.dmgNums.splice(i, 1);
      continue;
    }
    const proj = projectToScreen(n.x, n.y, n.z, cam, vw, vh);
    if (!proj || !proj.visible) {
      n.el.style.opacity = "0";
    } else {
      n.el.style.left = proj.sx.toFixed(1) + "px";
      n.el.style.top = proj.sy.toFixed(1) + "px";
      const fade = n.t > n.dur * 0.65 ? clamp(1 - (n.t - n.dur * 0.65) / (n.dur * 0.35), 0, 1) : 1;
      n.el.style.opacity = fade.toFixed(2);
    }
  }

  if (!M) return;
  const W = getWorld(M);
  const alive = getAliveCount(M);
  const elims = me ? (me.elims ?? me.kills ?? 0) : 0;

  const aliveEl = $("aliveVal"); if (aliveEl) aliveEl.textContent = String(alive);
  const elimsEl = $("elimsVal"); if (elimsEl) elimsEl.textContent = String(elims);

  // Storm timer & phase
  const storm = getStorm(M);
  const spEl = $("stormPhase");
  const stEl = $("stormTimer");
  const sbEl = $("mmStormBox");
  if (storm) {
    if (spEl) {
      spEl.textContent = storm.done
        ? "FINAL STORM"
        : storm.shrinking
          ? `STORM ${storm.phaseIdx + 1} CLOSING`
          : `STORM ${storm.phaseIdx + 1}`;
    }
    if (stEl) stEl.textContent = storm.done ? "0:00" : fmtTime(storm.timeLeft);
    if (sbEl) sbEl.classList.toggle("shrinking", !!storm.shrinking);
  }

  // POI label inside minimap
  const poiEl = $("poiLabel");
  if (poiEl && me) {
    if (me.st === "bus") {
      poiEl.textContent = "Brine Blimp";
    } else if (W && typeof poiAt === "function") {
      const p = poiAt(me.x, me.z);
      poiEl.textContent = p ? (p.name || String(p)) : "The Island";
    }
  }

  // Bus / Skydive / Glider top prompt
  const busEl = $("busPrompt");
  if (busEl && me) {
    if (me.st === "bus") {
      const bus = getBus(M);
      const thanked = !!(me.thankedBus || me.thanked);
      busEl.textContent = bus && !bus.canJump
        ? (thanked ? "WAITING TO ENTER ISLAND AIRSPACE…" : "[B] SALUTE THE PILOT · PREPARING DROP…")
        : (thanked ? "[SPACE] JUMP FROM THE BLIMP · [M] MAP" : "[SPACE] JUMP FROM THE BLIMP · [B] SALUTE THE PILOT");
      busEl.classList.remove("hidden");
    } else if (me.st === "fall") {
      const gnd = W ? Math.max(SEA, terrainH(W, me.x, me.z)) : 0;
      const alt = Math.max(0, Math.round(me.y - gnd));
      busEl.textContent = `SKYDIVING · ${alt}m · [SPACE] DEPLOY GLIDER · [W] DIVE`;
      busEl.classList.remove("hidden");
    } else if (me.st === "glide") {
      const gnd = W ? Math.max(SEA, terrainH(W, me.x, me.z)) : 0;
      const alt = Math.max(0, Math.round(me.y - gnd));
      busEl.textContent = `GLIDING · ${alt}m · [WASD] STEER · [SPACE] DIVE`;
      busEl.classList.remove("hidden");
    } else {
      busEl.classList.add("hidden");
    }
  }

  // Compass strip & direction markers (Safe Zone + Ping)
  const yaw = opts.yaw != null ? opts.yaw : (me ? me.yaw : 0);
  const compEl = $("compass");
  const stripEl = $("compassStrip");
  if (compEl && stripEl) {
    const deg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
    stripEl.style.transform = `translateX(${-((deg + 360) * 4) + compEl.clientWidth / 2}px)`;
    const degEl = $("compassDeg");
    if (degEl) degEl.textContent = String(Math.round(deg));

    let mkHtml = "";
    if (me && storm) {
      const a = Math.round(((Math.atan2(storm.nx - me.x, -(storm.nz - me.z)) * 180) / Math.PI + 360) % 360);
      for (const off of [-360, 0, 360]) {
        mkHtml += `<b class="cmk" style="left:${(a + off + 360) * 4}px;background:#ffffff"></b>`;
      }
    }
    if (me && opts.ping) {
      const a = Math.round(((Math.atan2(opts.ping.x - me.x, -(opts.ping.z - me.z)) * 180) / Math.PI + 360) % 360);
      for (const off of [-360, 0, 360]) {
        mkHtml += `<b class="cmk" style="left:${(a + off + 360) * 4}px;background:#ffe234"></b>`;
      }
    }
    const marksEl = $("compassMarks");
    if (marksEl && mkHtml !== H.lastCompassMarks) {
      marksEl.innerHTML = mkHtml;
      H.lastCompassMarks = mkHtml;
    }
  }

  if (!me) return;

  // Vitals: Tactical Stamina, Shield & HP
  const hp = clamp(me.hp ?? 100, 0, 100);
  const shield = clamp(me.shield ?? me.sh ?? 0, 0, 100);
  const stamina = clamp(me.stamina ?? 100, 0, 100);
  const stamBar = $("staminaBar");
  const stamFill = $("staminaFill");
  if (stamBar && stamFill) {
    const showStam = me.st === "ground" && (stamina < 99.5 || !!me.tacSprint);
    stamBar.classList.toggle("full", !showStam);
    stamBar.classList.toggle("active", !!me.tacSprint);
    stamBar.classList.toggle("low", stamina < 25);
    stamFill.style.width = stamina.toFixed(1) + "%";
  }
  const shFill = $("shieldFill");
  const shTxt = $("shieldTxt");
  const hpFill = $("hpFill");
  const hpTxt = $("hpTxt");
  if (shFill) shFill.style.width = shield.toFixed(1) + "%";
  if (shTxt) shTxt.textContent = `${Math.ceil(shield)} / 100`;
  if (hpFill) {
    hpFill.style.width = hp.toFixed(1) + "%";
    hpFill.classList.toggle("low", hp <= 30);
  }
  if (hpTxt) hpTxt.textContent = `${Math.ceil(hp)} / 100`;

  // Directional Damage Indicator Ring around crosshair
  if (H.dmgDirs.length) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    for (let i = H.dmgDirs.length - 1; i >= 0; i--) {
      const d = H.dmgDirs[i];
      d.t += dt;
      if (d.t >= d.dur) {
        if (d.el && d.el.parentNode) d.el.parentNode.removeChild(d.el);
        H.dmgDirs.splice(i, 1);
        continue;
      }
      const dx = d.ax - me.x, dz = d.az - me.z;
      const fwd = dx * fx + dz * fz;
      const rgt = dx * rx + dz * rz;
      const ang = Math.atan2(rgt, fwd) * (180 / Math.PI);
      const alpha = clamp(1 - d.t / d.dur, 0, 1);
      d.el.style.transform = `rotate(${ang.toFixed(1)}deg)`;
      d.el.style.opacity = Math.pow(alpha, 0.7).toFixed(2);
    }
  }

  // Storm & hurt vignettes
  const inStorm = !!(me.inStorm && me.st !== "bus" && me.st !== "dead");
  const stTint = $("stormTint");
  if (stTint) stTint.style.opacity = inStorm ? "1" : "0";
  const htTint = $("hurtTint");
  if (htTint) htTint.style.opacity = String(clamp(opts.hurt || 0, 0, 0.9));

  // Action progress bar (healing, reloading, opening chest/drop)
  const act = me.act || me.action || null;
  const actWrap = $("actWrap");
  if (actWrap) {
    if (act && act.dur > 0) {
      actWrap.classList.remove("hidden");
      const actLbl = $("actLbl");
      const actFill = $("actFill");
      const kind = act.label || act.kind || act.k || "ACTION";
      const pretty = {
        reload: "RELOADING",
        mini: "SIPPING SHIELD",
        bigpot: "DRINKING SHIELD FLASK",
        bandage: "APPLYING BANDAGE",
        medkit: "USING MED KIT",
        slurp: "DRINKING BRINE JUICE",
        chug: "DRINKING BIG DILL KEG",
        chest: "OPENING CHEST",
        llama: "CRACKING GOLDEN JAR",
        drop: "CLAIMING SUPPLY DROP",
        heal: "HEALING"
      }[String(kind).toLowerCase()] || String(kind).toUpperCase();
      const rem = Math.max(0, act.dur - (act.t ?? 0));
      if (actLbl) actLbl.textContent = `${pretty} (${rem.toFixed(1)}s)`;
      if (actFill) actFill.style.width = clamp(((act.t ?? 0) / act.dur) * 100, 0, 100).toFixed(1) + "%";
    } else {
      actWrap.classList.add("hidden");
    }
  }

  // Interact prompt
  const promptEl = $("prompt");
  if (promptEl) {
    const pHtml = opts.promptHtml || "";
    if (pHtml && me.st === "ground") {
      if (pHtml !== H.lastPromptHtml) {
        promptEl.innerHTML = pHtml;
        H.lastPromptHtml = pHtml;
      }
      promptEl.classList.remove("hidden");
    } else {
      promptEl.classList.add("hidden");
    }
  }

  // Materials counters & active highlight
  const mats = me.mats || { wood: 0, brick: 0, metal: 0 };
  const activeMat = me.mat || me.buildMat || "wood";
  const mw = $("matWood"); if (mw) mw.textContent = String(Math.floor(mats.wood || 0));
  const mb = $("matBrick"); if (mb) mb.textContent = String(Math.floor(mats.brick || 0));
  const mm = $("matMetal"); if (mm) mm.textContent = String(Math.floor(mats.metal || 0));
  document.querySelectorAll(".matTile[data-mat]").forEach((el) => {
    el.classList.toggle("active", el.dataset.mat === activeMat);
  });

  // Build bar piece highlight & edit hint
  const inBuild = !!me.buildMode;
  const activePiece = me.buildPiece || me.piece || "wall";
  document.querySelectorAll("#buildBar .bPiece").forEach((el) => {
    el.classList.toggle("active", inBuild && el.dataset.piece === activePiece);
  });
  const eh = $("editHint");
  if (eh) {
    if (inBuild) {
      const mName = (MATS[activeMat] && MATS[activeMat].name) || activeMat;
      eh.textContent = `BUILD MODE (${mName.toUpperCase()}) · [LMB] PLACE · [RMB] MAT · [R] ROTATE · [G] EDIT · [Q] EXIT`;
    } else {
      eh.textContent = "[Q] BUILD · [G] EDIT WALL · [T] EMOTE · [M] MAP";
    }
  }

  // Hotbar 6 slots + ammo readout (Fortnite radial rarity-burst tiles + crisp weapon/item silhouettes)
  const { slots, activeSlot } = getPlayerSlots(me);
  const ammoBag = me.ammo || (me.inv && me.inv.ammo) || {};
  let hbHtml = "";
  for (let i = 0; i < 6; i++) {
    const meta = getSlotMeta(slots[i]);
    const isAct = !inBuild && activeSlot === i;
    const bgTint = meta
      ? `background:radial-gradient(circle at 50% 42%, ${meta.color}cc 0%, ${meta.color}55 56%, rgba(8,22,58,0.96) 100%);border-color:${isAct ? "#ffffff" : meta.color};`
      : "";
    const iconSvg = meta ? slotIconSvg(meta) : "";
    hbHtml += `<div class="hSlot${isAct ? " active" : ""}${meta ? " filled" : ""}" data-slot="${i}" style="${bgTint}">`
      + `<span class="hsKey">${i + 1}</span>`
      + (meta
        ? `${iconSvg}<span class="hsLabel">${esc(meta.label)}</span><span class="hsSub">${esc(meta.sub)}</span>`
        : `<span class="hsLabel" style="opacity:0.28">—</span>`)
      + `</div>`;
  }
  const hbEl = $("hotbar");
  if (hbEl && hbHtml !== H.lastHotbarHtml) {
    hbEl.innerHTML = hbHtml;
    H.lastHotbarHtml = hbHtml;
  }

  const activeMeta = inBuild ? null : getSlotMeta(slots[activeSlot]);
  let ammoHtml = "";
  if (inBuild) {
    const mInfo = MATS[activeMat] || MATS.wood;
    const pieceObj = BUILD_PIECES.find((p) => p.id === activePiece) || BUILD_PIECES[0];
    ammoHtml = `<span class="arName" style="color:${mInfo.color}">${esc(mInfo.name)} ${esc(pieceObj.name)}</span>`
      + `<span class="arMag">${Math.floor(mats[activeMat] || 0)}</span>`
      + `<span class="arRes">/ 10 cost</span>`;
  } else if (activeMeta && activeMeta.kind === "weapon") {
    const w = activeMeta.weapon;
    const res = ammoBag[w.ammo] ?? 0;
    const low = activeMeta.mag <= Math.max(1, Math.ceil(w.mag * 0.25));
    ammoHtml = `<span class="arName" style="color:${activeMeta.color}">${esc(activeMeta.name)}</span>`
      + `<span class="arMag${low ? " low" : ""}">${activeMeta.mag}</span>`
      + `<span class="arRes">/ ${res}</span>`;
  } else if (activeMeta && activeMeta.kind === "heal") {
    ammoHtml = `<span class="arName" style="color:${activeMeta.color}">${esc(activeMeta.name)}</span>`
      + `<span class="arMag">×${activeMeta.count}</span>`
      + `<span class="arRes">[LMB] USE</span>`;
  } else {
    ammoHtml = `<span class="arName" style="color:#38bdf8">Harvesting Tool</span>`
      + `<span class="arRes">[LMB] HARVEST MATS</span>`;
  }
  const arEl = $("ammoReserve");
  if (arEl && ammoHtml !== H.lastAmmoHtml) {
    arEl.innerHTML = ammoHtml;
    H.lastAmmoHtml = ammoHtml;
  }

  // Bolt Sniper Scope & Dynamic Crosshair (with First-Shot Accuracy lock highlight)
  const scoped = !!opts.scoped;
  const scEl = $("scopeOverlay");
  if (scEl) scEl.classList.toggle("hidden", !scoped);

  const chEl = $("crosshair");
  if (chEl) {
    const showCross = me.st === "ground" && !scoped;
    chEl.style.display = showCross ? "" : "none";
    if (showCross) {
      const fsa = !inBuild && !!(opts.fsa != null ? opts.fsa : me.fsaReady);
      chEl.classList.toggle("fsa", fsa);
      const bloom = opts.bloom ?? me.bloom ?? 0.018;
      const gap = fsa ? 3.5 : clamp(5 + bloom * 340, 4, 48);
      const ct = chEl.querySelector(".ct");
      const cb = chEl.querySelector(".cb");
      const cl = chEl.querySelector(".cl");
      const cr = chEl.querySelector(".cr");
      if (ct) ct.style.top = (-gap - 9) + "px";
      if (cb) cb.style.top = gap + "px";
      if (cl) cl.style.left = (-gap - 9) + "px";
      if (cr) cr.style.left = gap + "px";
      chEl.style.opacity = inBuild ? "0.45" : "1";
    }
  }

  // Harvesting Weak Point bullseye reticle
  const wrEl = $("weakReticle");
  if (wrEl) {
    const wp = opts.weakPoint || me.weakPoint;
    if (wp && wp.active !== false && me.st === "ground" && !inBuild && activeSlot === 0) {
      const proj = projectToScreen(wp.x, wp.y, wp.z, cam, vw, vh);
      if (proj && proj.visible) {
        wrEl.style.left = proj.sx.toFixed(1) + "px";
        wrEl.style.top = proj.sy.toFixed(1) + "px";
        wrEl.classList.remove("hidden");
      } else {
        wrEl.classList.add("hidden");
      }
    } else {
      wrEl.classList.add("hidden");
    }
  }
}

// Crisp Fortnite-style inline SVG silhouettes for hotbar weapons, pickaxe & heals
const SLOT_ICONS = {
  pickaxe: `<path d="M10 30 L26 14" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><path d="M18 7 C25 7 32 10 35 16 L30 18 C27 14 23 12 18 12 Z" fill="#fff"/><path d="M16 11 L21 6 L24 9 L19 14 Z" fill="#38bdf8"/>`,
  ar: `<path d="M4 22 L10 17 L13 17 L15 14 L29 14 L30 16 L39 16 L39 18.5 L30 18.5 L28 21 L24 21 L25.5 28 L22 28.5 L20.5 21 L15 21 L13 26 L10 26 L11.5 21 L5 24 Z" fill="#fff"/><rect x="17" y="11.5" width="7" height="2" rx="0.8" fill="#dbeafe"/>`,
  burst: `<path d="M4 22 L10 15 L28 15 L31 17 L39 17 L39 19.5 L30 19.5 L27 22 L16 22 L15 28 L12 28 L12.5 22 L5 24 Z" fill="#fff"/><path d="M14 15 L17 11 L26 11 L27 15 Z" fill="#dbeafe"/>`,
  pump: `<path d="M4 23 L11 18 L39 16 L39 18.5 L26 19.5 L26 21.5 L16 21.5 L12 25 L5 26 Z" fill="#fff"/><rect x="20" y="19.5" width="9" height="3" rx="1" fill="#fde047"/>`,
  tac: `<path d="M4 22 L11 16 L34 15 L39 16 L39 19 L33 19.5 L29 22 L15 22 L12 26 L5 25.5 Z" fill="#fff"/><rect x="13" y="13" width="17" height="2.4" rx="1" fill="#f87171"/>`,
  smg: `<path d="M9 17 L28 16 L37 16.5 L37 19 L29 19.5 L27 21 L23 21 L24 29 L20.8 29 L19.8 21 L15 21 L13.5 26 L10.5 26 L11.5 20.5 L8 20 Z" fill="#fff"/>`,
  pistol: `<path d="M9 15 L26 15 L26 16.2 L38 16.2 L38 19 L26 19 L25 20.5 L17 20.5 L15 28 L11 28 L12.5 20.5 L9 19.5 Z" fill="#fff"/>`,
  bolt: `<path d="M3 22 L11 17 L26 17 L27 18 L41 18 L41 19.8 L27 19.8 L25 21.5 L15 21.5 L12 25.5 L4 25 Z" fill="#fff"/><rect x="14" y="12.2" width="13" height="3.2" rx="1.4" fill="#bae6fd"/><rect x="18" y="15.2" width="2" height="2" fill="#fff"/><rect x="23" y="15.2" width="2" height="2" fill="#fff"/>`,
  rpg: `<rect x="6" y="15" width="24" height="6.5" rx="2" fill="#fff"/><path d="M30 14.2 L40 18.2 L30 22.2 Z" fill="#facc15"/><path d="M13 21.5 L11 27 L14.5 27 L16 21.5 Z" fill="#dbeafe"/><rect x="4" y="14" width="3" height="8.5" rx="1" fill="#dbeafe"/>`,
  mini: `<rect x="18" y="8" width="8" height="3.2" rx="1" fill="#e0f2fe"/><path d="M17 11.2 L27 11.2 L29 15 L29 27 C29 29 27.5 30 25.5 30 L18.5 30 C16.5 30 15 29 15 27 L15 15 Z" fill="#38bdf8" stroke="#fff" stroke-width="1.6"/><path d="M17 20 L27 20 L27 27 L17 27 Z" fill="#bae6fd" opacity="0.55"/>`,
  bigpot: `<rect x="18" y="7" width="8" height="3.5" rx="1" fill="#fde68a"/><circle cx="22" cy="21" r="9.5" fill="#0ea5e9" stroke="#fff" stroke-width="1.8"/><path d="M15 21 A7 7 0 0 0 29 21 Z" fill="#7dd3fc" opacity="0.6"/>`,
  bandage: `<rect x="12" y="11" width="20" height="17" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.4"/><rect x="20" y="14.5" width="4" height="10" rx="1" fill="#ef4444"/><rect x="17" y="17.5" width="10" height="4" rx="1" fill="#ef4444"/>`,
  medkit: `<path d="M17 11 L17 8.5 C17 7.5 18 7 19 7 L25 7 C26 7 27 7.5 27 8.5 L27 11" fill="none" stroke="#fff" stroke-width="2"/><rect x="10" y="11" width="24" height="18" rx="3.5" fill="#22c55e" stroke="#fff" stroke-width="1.6"/><rect x="20" y="15" width="4" height="10" rx="1" fill="#fff"/><rect x="17" y="18" width="10" height="4" rx="1" fill="#fff"/>`,
  slurp: `<rect x="17" y="7" width="10" height="3.2" rx="1" fill="#e2e8f0"/><rect x="14" y="10.5" width="16" height="19" rx="3.5" fill="#34d399" stroke="#fff" stroke-width="1.6"/><rect x="16" y="16" width="12" height="11" rx="2" fill="#38bdf8" opacity="0.7"/>`,
  chug: `<rect x="13" y="8" width="18" height="22" rx="4" fill="#eab308" stroke="#fff" stroke-width="1.8"/><line x1="13" y1="14" x2="31" y2="14" stroke="#fff" stroke-width="1.6"/><line x1="13" y1="24" x2="31" y2="24" stroke="#fff" stroke-width="1.6"/><circle cx="22" cy="19" r="3" fill="#38bdf8"/>`
};
function slotIconSvg(meta) {
  const key = meta.kind === "pickaxe" ? "pickaxe" : (meta.id || "");
  const body = SLOT_ICONS[key] || `<circle cx="22" cy="19" r="6" fill="#fff"/>`;
  return `<svg class="hsIcon" viewBox="0 0 44 34" aria-hidden="true">${body}</svg>`;
}

// ---------------------------------------------------------------------------------------------
// Map Overlay Helpers (shared between Minimap & Full Map)
function drawStormOverlay(ctx, S, storm, w2m, scalePxPerWorld, fullMap) {
  if (!storm) return;
  const [sx, sz] = w2m(storm.cx, storm.cz);
  const sr = Math.max(0, storm.r * scalePxPerWorld);

  // Iconic Fortnite electric purple Storm mask outside the storm circle (even-odd fill rule!)
  ctx.save();
  ctx.fillStyle = "rgba(139, 46, 224, 0.44)";
  ctx.beginPath();
  ctx.rect(0, 0, S, S);
  if (sr > 0.5) ctx.arc(sx, sz, sr, 0, Math.PI * 2, true);
  ctx.fill("evenodd");

  // Bright electric violet-magenta Storm border
  if (sr > 0.5) {
    ctx.strokeStyle = "#e879f9";
    ctx.lineWidth = fullMap ? 2.8 : 2.0;
    ctx.beginPath();
    ctx.arc(sx, sz, sr, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Next Safe Zone white circle
  const [nx, nz] = w2m(storm.nx, storm.nz);
  const nr = Math.max(0, storm.nr * scalePxPerWorld);
  if (nr > 0.5) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = fullMap ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.arc(nx, nz, nr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBusOverlay(ctx, bus, w2m, fullMap) {
  if (!bus) return;
  ctx.save();
  // Dashed Brine Blimp flight path
  if (bus.ax != null && bus.az != null && bus.bx != null && bus.bz != null) {
    const [x0, z0] = w2m(bus.ax, bus.az);
    const [x1, z1] = w2m(bus.bx, bus.bz);
    ctx.strokeStyle = "rgba(254, 240, 138, 0.85)";
    ctx.lineWidth = fullMap ? 2.6 : 1.6;
    ctx.setLineDash(fullMap ? [10, 7] : [5, 4]);
    ctx.beginPath();
    ctx.moveTo(x0, z0);
    ctx.lineTo(x1, z1);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Bus icon while active
  if (bus.active) {
    const [px, pz] = w2m(bus.x, bus.z);
    const ang = Math.atan2(bus.dx, -bus.dz);
    ctx.translate(px, pz);
    ctx.rotate(ang);
    const bw = fullMap ? 10 : 6;
    const bh = fullMap ? 18 : 11;
    ctx.fillStyle = "#38bdf8";
    ctx.strokeStyle = "#081533";
    ctx.lineWidth = fullMap ? 2 : 1.2;
    ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
    ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(0, 0, fullMap ? 3.5 : 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDropsAndPin(ctx, M, w2m, ping, fullMap) {
  // Supply Drops (blue crate icon with yellow ring)
  const drops = (M && (M.supplyDrops || M.drops)) || [];
  for (const d of drops) {
    if (!d || d.opened || d.claimed) continue;
    const [px, pz] = w2m(d.x, d.z);
    const r = fullMap ? 6 : 4;
    ctx.save();
    ctx.fillStyle = "#38bdf8";
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = fullMap ? 2 : 1.4;
    ctx.fillRect(px - r, pz - r, r * 2, r * 2);
    ctx.strokeRect(px - r, pz - r, r * 2, r * 2);
    ctx.restore();
  }

  // Click-to-Mark pin
  if (ping && ping.x != null && ping.z != null) {
    const [px, pz] = w2m(ping.x, ping.z);
    ctx.save();
    ctx.fillStyle = "#ffe234";
    ctx.strokeStyle = "#081533";
    ctx.lineWidth = 2;
    const r = fullMap ? 7 : 4.5;
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.lineTo(px - r * 0.8, pz - r * 1.9);
    ctx.arc(px, pz - r * 2.1, r * 0.85, Math.PI * 0.85, Math.PI * 0.15, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawPlayerArrow(ctx, x, z, yaw, fullMap) {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(-yaw);
  const sz = fullMap ? 10 : 7;
  // Soft sight cone
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, sz * 2.5, -Math.PI * 0.72, -Math.PI * 0.28);
  ctx.closePath();
  ctx.fill();
  // Crisp white/yellow arrow
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#081533";
  ctx.lineWidth = fullMap ? 2.2 : 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -sz);
  ctx.lineTo(sz * 0.68, sz * 0.72);
  ctx.lineTo(0, sz * 0.34);
  ctx.lineTo(-sz * 0.68, sz * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// drawMinimap(M, me, yaw)
export function drawMinimap(M, me, yaw = 0, ping = null) {
  const c = $("minimap");
  if (!c || !M) return;
  const W = getWorld(M);
  const base = ensureMapCache(W);
  const ctx = c.getContext("2d");
  const S = c.width;

  const zoom = !me || me.st === "bus" ? 1.55 : (me.st === "fall" || me.st === "glide") ? 2.4 : 4.2;
  const span = (2 * HALF) / zoom;
  const cx = me ? me.x : 0;
  const cz = me ? me.z : 0;
  const scale = S / span;
  const w2m = (wx, wz) => [(wx - cx) * scale + S / 2, (wz - cz) * scale + S / 2];

  ctx.save();
  ctx.fillStyle = "#0c3b6e";
  ctx.fillRect(0, 0, S, S);

  if (base) {
    const srcSpan = base.width / zoom;
    const sx = ((cx + HALF) / (2 * HALF)) * base.width - srcSpan / 2;
    const sz = ((cz + HALF) / (2 * HALF)) * base.height - srcSpan / 2;
    ctx.drawImage(base, sx, sz, srcSpan, srcSpan, 0, 0, S, S);
  }

  // Storm & Safe Zone
  const storm = getStorm(M);
  drawStormOverlay(ctx, S, storm, w2m, scale, false);

  // Dashed guide line from player to safe zone center if outside safe zone
  if (me && storm && Math.hypot(me.x - storm.nx, me.z - storm.nz) > storm.nr) {
    const [px, pz] = w2m(me.x, me.z);
    const [nx, nz] = w2m(storm.nx, storm.nz);
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.lineTo(nx, nz);
    ctx.stroke();
    ctx.restore();
  }

  // Brine Blimp route & icon
  drawBusOverlay(ctx, getBus(M), w2m, false);

  // Supply Drops & Ping
  drawDropsAndPin(ctx, M, w2m, ping, false);

  // Player arrow (centered)
  if (me && me.st !== "dead") {
    drawPlayerArrow(ctx, S / 2, S / 2, yaw, false);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// drawFullMap(M, me, yaw, ping)
export function drawFullMap(M, me, yaw = 0, ping = null) {
  const c = $("fullMap");
  if (!c || !M) return;
  const W = getWorld(M);
  const base = ensureMapCache(W);
  const ctx = c.getContext("2d");
  const S = c.width;
  const scale = S / (2 * HALF);
  const w2m = (wx, wz) => [(wx + HALF) * scale, (wz + HALF) * scale];

  ctx.save();
  ctx.fillStyle = "#0c3b6e";
  ctx.fillRect(0, 0, S, S);

  if (base) {
    ctx.drawImage(base, 0, 0, S, S);
  }

  // Storm & Safe Zone
  const storm = getStorm(M);
  drawStormOverlay(ctx, S, storm, w2m, scale, true);

  // Dashed guide line to safe zone if player is outside next safe zone
  if (me && me.st !== "dead" && storm && Math.hypot(me.x - storm.nx, me.z - storm.nz) > storm.nr) {
    const [px, pz] = w2m(me.x, me.z);
    const [nx, nz] = w2m(storm.nx, storm.nz);
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.lineTo(nx, nz);
    ctx.stroke();
    ctx.restore();
  }

  // Brine Blimp dashed flight path + icon
  drawBusOverlay(ctx, getBus(M), w2m, true);

  // Supply Drops & Click-to-Mark pin
  drawDropsAndPin(ctx, M, w2m, ping, true);

  // All 9 POI labels
  ctx.save();
  ctx.font = '800 17px "Barlow Condensed", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const poi of POIS) {
    const [px, pz] = w2m(poi.x, poi.z);
    const label = poi.name.toUpperCase();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = "rgba(5, 12, 33, 0.92)";
    ctx.strokeText(label, px, pz);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, px, pz);
  }
  ctx.restore();

  // Player marker
  if (me && me.st !== "dead") {
    const [px, pz] = w2m(me.x, me.z);
    drawPlayerArrow(ctx, px, pz, yaw, true);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// renderLockerModal(saved, hasWin, onSelect)
export function renderLockerModal(saved = {}, hasWin = false, onSelect = null) {
  const loadout = (saved && saved.loadout) || saved || {};

  const renderGroup = (containerId, list, category, selectedId, getColor, getMeta) => {
    const el = $(containerId);
    if (!el) return;
    el.innerHTML = list.map((item) => {
      const locked = !!(item.requiresWin && !hasWin);
      const selected = !locked && item.id === selectedId;
      const rar = RARITIES[clamp(item.rarity ?? 0, 0, RARITIES.length - 1)];
      const swatch = getColor(item);
      const lockHtml = locked ? `<span class="lkLockTag">🔒 WIN 1 MATCH TO UNLOCK</span>` : "";
      return `<button type="button" class="lkCard${selected ? " selected" : ""}${locked ? " locked" : ""}"`
        + ` data-cat="${esc(category)}" data-id="${esc(item.id)}"`
        + ` style="border-left-color:${rar.color}"${locked ? " disabled" : ""}>`
        + `<div class="lkCardTop"><span class="lkSwatch" style="background:${swatch}"></span>`
        + `<span class="lkName">${esc(item.name)}</span></div>`
        + `<span class="lkMeta" style="color:${rar.color}">${esc(getMeta(item, rar))}</span>`
        + lockHtml
        + `</button>`;
    }).join("");

    el.querySelectorAll(".lkCard").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        const cat = btn.dataset.cat;
        const id = btn.dataset.id;
        el.querySelectorAll(".lkCard").forEach((b) => b.classList.toggle("selected", b === btn));
        if (typeof onSelect === "function") onSelect(cat, id);
      });
    });
  };

  renderGroup("lkSkins", SKINS, "skin", loadout.skin || "classic",
    (s) => `linear-gradient(135deg, ${hexCss(s.primary)}, ${hexCss(s.secondary)})`,
    (s, r) => `${r.name} Outfit`);

  renderGroup("lkPickaxes", PICKAXES, "pickaxe", loadout.pickaxe || "default",
    (p) => `linear-gradient(135deg, ${hexCss(p.head)}, ${hexCss(p.accent)})`,
    (p, r) => `${r.name} Pickaxe`);

  renderGroup("lkGliders", GLIDERS, "glider", loadout.glider || "og_glider",
    (g) => `linear-gradient(135deg, ${hexCss(g.canopy)}, ${hexCss(g.trim)})`,
    (g, r) => g.style === "umbrella" ? `${r.name} Umbrella` : `${r.name} Glider`);

  renderGroup("lkEmotes", EMOTES, "emote", loadout.emote || "default_dance",
    () => `linear-gradient(135deg, #38bdf8, #facc15)`,
    (e) => `Emote · ${e.dur.toFixed(1)}s`);
}

// ---------------------------------------------------------------------------------------------
// showSummaryModal(me, M, won)
export function showSummaryModal(me, M, won) {
  const modal = $("summaryModal");
  if (!modal) return;
  const titleEl = $("sumTitle");
  const subEl = $("sumSub");
  const statsEl = $("sumStats");
  const unlockEl = $("sumUnlock");

  const total = (M && (M.total || (M.players && M.players.length))) || 40;
  const place = won ? 1 : (me && (me.place || me.placement)) || Math.max(2, getAliveCount(M) + 1);
  const elims = (me && (me.elims ?? me.kills)) || 0;
  const dmg = Math.round((me && (me.dmg ?? me.damage)) || 0);
  const builds = (me && (me.buildsPlaced ?? me.builds)) || 0;
  const harvested = Math.round((me && (me.harvested ?? me.matsHarvested)) || 0);
  const survived = (M && M.t) || 0;

  if (titleEl) {
    titleEl.textContent = won ? "LAST DILL STANDING!" : `#${place} ELIMINATED`;
    titleEl.classList.toggle("loss", !won);
  }
  if (subEl) {
    if (won) {
      subEl.textContent = `CHAMPION OF THE ISLAND · OUTLASTED ${Math.max(0, total - 1)} PLAYERS`;
    } else {
      const killer = me && me.eliminatedBy ? `ELIMINATED BY ${String(me.eliminatedBy).toUpperCase()}` : `PLACED #${place} OF ${total}`;
      subEl.textContent = killer;
    }
  }
  if (statsEl) {
    const cards = [
      ["Placement", `#${place}/${total}`],
      ["Eliminations", String(elims)],
      ["Damage Dealt", String(dmg)],
      ["Time Survived", fmtTime(survived)],
      ["Builds Placed", String(builds)],
      ["Mats Harvested", String(harvested)]
    ];
    statsEl.innerHTML = cards.map(([lbl, val]) =>
      `<div class="sumStat"><b>${esc(val)}</b><span>${esc(lbl)}</span></div>`
    ).join("");
  }
  if (unlockEl) {
    if (won) {
      unlockEl.textContent = "☂ CHAMPION PARASOL UNLOCKED IN YOUR LOCKER!";
      unlockEl.classList.remove("hidden");
    } else {
      unlockEl.classList.add("hidden");
    }
  }
  modal.classList.remove("hidden");
}
