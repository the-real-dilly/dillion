// DILLION: LAST ZONE - DOM HUD, minimap, tactical map, Buy Station, progression & Warzone widgets.
import * as THREE from "three";
import * as DATA from "./data.js";
import { WEAPONS, RARITY, AMMO, ITEMS, PLATE_HP, GAS_STAGES, GASMASK_DUR, BUY_ITEMS, VEHICLES, CONTRACTS, SEATS, OPERATOR_SKINS, WEAPON_CAMOS, CHALLENGES } from "./data.js";
import { HALF, POIS, terrainH, surfaceAt, SURF, raycast } from "./world.js";
import * as Sim from "./sim.js";
import { curWeapon, currentSpread, bestInteract, armor, isAlly, isGunner } from "./sim.js";
import { fmtTime, clamp, wrapA } from "./util.js";

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const DEFAULT_PERKS = {
  quickfix: { id: "quickfix", name: "Quick Fix", short: "QUICK FIX", col: "#4ade80", desc: "Faster HP regen & +25 HP on elimination" },
  doubletime: { id: "doubletime", name: "Double Time", short: "DOUBLE TIME", col: "#38bdf8", desc: "2× Tac-Sprint stamina & faster crouch speed" },
  ghost: { id: "ghost", name: "Ghost", short: "GHOST", col: "#a78bfa", desc: "Hidden from UAV sweeps while moving" },
  highalert: { id: "highalert", name: "High Alert", short: "HIGH ALERT", col: "#fbbf24", desc: "Peripheral edge flash when aimed at by rivals" }
};
const getPerks = () => DATA.PERKS || DEFAULT_PERKS;
const getSkins = () => DATA.OPERATOR_SKINS || OPERATOR_SKINS || {};
const getCamos = () => DATA.WEAPON_CAMOS || WEAPON_CAMOS || {};
const getChallenges = () => DATA.CHALLENGES || CHALLENGES || [];

const RANKS = [
  [1, "Recruit"],
  [3, "Operative"],
  [6, "Contractor"],
  [10, "Specialist"],
  [15, "Mercenary"],
  [20, "Enforcer"],
  [27, "Vanguard"],
  [35, "Apex Contractor"],
  [45, "Zone Nine Legend"]
];

export const H = {
  pings: [],
  feed: [],
  subT: 0,
  bannerT: 0,
  toastT: 0,
  hitT: 0,
  dirs: [],
  nums: [],
  highAlert: { left: 0, right: 0, back: 0 },
  _lastSlotsHtml: "",
  _lastFeedHtml: "",
  _lastSquadHtml: "",
  _lastAmmoHtml: "",
  _lastPromptHtml: "",
  _lastCompassHtml: "",
  _lastDownHtml: "",
  _lastAirHtml: "",
  _lastInvHtml: "",
  _lastVehHint: "",
  _lastPingHtml: "",
  _lastPingCount: -1,
  _lastInvT: 0,
  _lastWorldEventMode: "none",
  _lastWorldEventTxt: "",
  _lastChopperPct: "",
  _lastResurgeShow: false,
  _lastResurgeActive: null,
  _lastResurgeTimer: "",
  _lastYaw: 0,
  _lastM: null,
  _lastMe: null
};
let mapBase = null;

export function getRankInfo(xp = 0) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  let floor = 0;
  let need = 500;
  while (total >= floor + need && level < 100) {
    floor += need;
    level++;
    need = 500 + (level - 1) * 150;
  }
  const curXp = total - floor;
  const pct = clamp((curXp / need) * 100, 0, 100);
  let title = RANKS[0][1];
  for (const [minLvl, name] of RANKS) if (level >= minLvl) title = name;
  return {
    level,
    lvl: level,
    title,
    rank: title,
    xp: total,
    curXp,
    into: curXp,
    nextXp: need,
    need,
    nextTotalXp: floor + need,
    pct,
    progress: pct,
    label: `LVL ${level} · ${title.toUpperCase()}`
  };
}

export function updateOperatorStats(stats = {}) {
  const s = stats || {};
  const r = getRankInfo(s.xp || 0);
  const rankEl = $("opRank"); if (rankEl) rankEl.textContent = r.label;
  const fillEl = $("opXpFill"); if (fillEl) fillEl.style.width = r.pct.toFixed(1) + "%";
  const txtEl = $("opXpTxt"); if (txtEl) txtEl.textContent = `${r.curXp} / ${r.nextXp} XP`;
  const wEl = $("opWins"); if (wEl) wEl.textContent = String(s.wins || 0);
  const bEl = $("opBest"); if (bEl) bEl.textContent = s.best ? "#" + s.best : "—";
  const kEl = $("opKills"); if (kEl) kEl.textContent = String(s.kills || 0);
  const pEl = $("opPickles"); if (pEl) pEl.textContent = String(s.pickles || 0);
}

export function renderWeaponStats(el, wid) {
  if (!el || !WEAPONS[wid]) return;
  const w = WEAPONS[wid];
  const dmgRaw = Math.round(w.dmg * (w.pellets || 1));
  const dmgPct = clamp(Math.round((w.dmg * (w.pellets ? w.pellets * 0.65 : 1)) / 110 * 100), 12, 100);
  const rpmPct = clamp(Math.round(w.rpm / 920 * 100), 8, 100);
  const rngPct = clamp(Math.round(w.r1 / 250 * 100), 10, 100);
  const ctlPct = clamp(Math.round(100 - (w.rec[0] * 11 + w.hip * 5)), 15, 96);
  const rows = [
    ["Damage", dmgPct, dmgRaw],
    ["Fire Rate", rpmPct, w.rpm],
    ["Range", rngPct, w.r1 + "m"],
    ["Control", ctlPct, ctlPct]
  ];
  el.innerHTML = rows.map(([lbl, pct, val]) =>
    `<div class="wstat-row"><span>${lbl}</span><div class="wstat-bar"><i style="width:${pct}%"></i></div><span class="wstat-val">${val}</span></div>`
  ).join("") + `<div class="wstat-meta">${w.cls} · Mag ${w.mag} · ${AMMO[w.ammo]?.name || w.ammo}</div>`;
}

export function isSkinUnlocked(skin, S = {}) {
  if (!skin) return false;
  const s = S || {};
  const lvl = getRankInfo(s.xp || 0).level;
  if (skin.minLevel != null && skin.minLevel > 0 && lvl >= skin.minLevel) return true;
  if (skin.minWins && (s.wins || 0) >= skin.minWins) return true;
  if ((skin.minLevel == null || skin.minLevel <= 0) && !skin.minWins) return lvl >= 1;
  return false;
}

export function isCamoUnlocked(camo, S = {}) {
  if (!camo) return false;
  const s = S || {};
  const lvl = getRankInfo(s.xp || 0).level;
  const hasAlt = !!(camo.minKills || camo.minWins || camo.minPickles);
  if (camo.minLevel != null && camo.minLevel > 0 && lvl >= camo.minLevel) return true;
  if (camo.minKills && (s.kills || 0) >= camo.minKills) return true;
  if (camo.minWins && (s.wins || 0) >= camo.minWins) return true;
  if (camo.minPickles && (s.pickles || 0) >= camo.minPickles) return true;
  if ((camo.minLevel == null || camo.minLevel <= 0) && !hasAlt) return lvl >= 1;
  return false;
}

export function renderArmoryCosmetics(S = {}, draft = null) {
  const s = S || {};
  const d = draft || s.loadout || {};
  const skinsRaw = getSkins();
  const camosRaw = getCamos();
  const skinEntries = Array.isArray(skinsRaw) ? skinsRaw.map((v, i) => [v.id || String(i), v]) : Object.entries(skinsRaw);
  const camoEntries = Array.isArray(camosRaw) ? camosRaw.map((v, i) => [v.id || String(i), v]) : Object.entries(camosRaw);

  const skinsEl = $("ldSkins");
  if (skinsEl) {
    const firstUnlockedSkin = skinEntries.find(([, v]) => isSkinUnlocked(v, s))?.[0] || skinEntries[0]?.[0] || "";
    const curSkin = d.skin && skinEntries.some(([k]) => k === d.skin) ? d.skin : firstUnlockedSkin;
    skinsEl.innerHTML = skinEntries.map(([key, skin]) => {
      const id = skin.id || key;
      const unlocked = isSkinUnlocked(skin, s);
      const on = unlocked && id === curSkin;
      const lockBadge = unlocked ? "" : `<span class="ldLock">🔒 ${esc(skin.unlockLabel || "Locked")}</span>`;
      return `<button type="button" class="ldChoice${on ? " on" : ""}${unlocked ? "" : " locked"}" data-skin="${esc(id)}"${unlocked ? "" : ' disabled data-locked="1"'} aria-pressed="${on ? "true" : "false"}">`
        + `<span class="ldHead"><span class="swatch" style="background:${esc(skin.swatch || "#888")}"></span><b>${esc(skin.name || id)}</b>${lockBadge}</span>`
        + `<small>${esc(skin.desc || "")}</small></button>`;
    }).join("");
  }

  const camosEl = $("ldCamos");
  if (camosEl) {
    const firstUnlockedCamo = camoEntries.find(([, v]) => isCamoUnlocked(v, s))?.[0] || camoEntries[0]?.[0] || "";
    const curCamo = d.camo && camoEntries.some(([k]) => k === d.camo) ? d.camo : firstUnlockedCamo;
    camosEl.innerHTML = camoEntries.map(([key, camo]) => {
      const id = camo.id || key;
      const unlocked = isCamoUnlocked(camo, s);
      const on = unlocked && id === curCamo;
      const lockBadge = unlocked ? "" : `<span class="ldLock">🔒 ${esc(camo.unlockLabel || "Locked")}</span>`;
      return `<button type="button" class="ldChoice${on ? " on" : ""}${unlocked ? "" : " locked"}" data-camo="${esc(id)}"${unlocked ? "" : ' disabled data-locked="1"'} aria-pressed="${on ? "true" : "false"}">`
        + `<span class="ldHead"><span class="swatch" style="background:${esc(camo.swatch || "#888")}"></span><b>${esc(camo.name || id)}</b>${lockBadge}</span>`
        + `<small>${esc(camo.desc || "")}</small></button>`;
    }).join("");
  }
}

export function renderChallenges(S = {}) {
  const listEl = $("chalList");
  const doneEl = $("chalDone");
  const list = Array.isArray(getChallenges()) ? getChallenges() : [];
  const s = S || {};
  const completed = Array.isArray(s.challenges)
    ? new Set(s.challenges)
    : s.challenges && typeof s.challenges === "object"
      ? new Set(Object.keys(s.challenges).filter((k) => s.challenges[k]))
      : new Set();

  let doneCount = 0;
  const html = list.map((ch) => {
    const goal = Math.max(1, Number(ch.goal) || 1);
    const raw = Math.max(0, Number(s[ch.stat]) || 0);
    const done = completed.has(ch.id) || raw >= goal;
    if (done) doneCount++;
    const cur = done ? goal : Math.min(raw, goal);
    const pct = clamp((cur / goal) * 100, 0, 100);
    const xp = Number(ch.xp) || 0;
    return `<div class="chalItem${done ? " done" : ""}" data-chal="${esc(ch.id)}">`
      + `<div class="chalTop"><span class="chalName">${esc(ch.name || ch.id)}</span>`
      + `<span class="chalXp${done ? " done" : ""}">${done ? `COMPLETE · +${xp} XP` : `+${xp} XP`}</span></div>`
      + `<div class="chalDesc">${esc(ch.desc || "")}</div>`
      + `<div class="chalProg"><div class="chalBar"><i style="width:${pct.toFixed(1)}%"></i></div><span class="chalCount">${cur} / ${goal}</span></div>`
      + `</div>`;
  }).join("");

  if (doneEl) doneEl.textContent = `${doneCount} / ${list.length} COMPLETE`;
  if (listEl) listEl.innerHTML = html || `<div class="chalItem"><div class="chalDesc">No tactical challenges available.</div></div>`;
}

export function initHUD(W) {
  H.W = W;
  H._lastSlotsHtml = "";
  H._lastFeedHtml = "";
  H._lastSquadHtml = "";
  H._lastAmmoHtml = "";
  H._lastPromptHtml = "";
  H._lastCompassHtml = "";
  H._lastDownHtml = "";
  H._lastAirHtml = "";
  H._lastInvHtml = "";
  H._lastVehHint = "";
  H._lastPingHtml = "";
  H._lastPingCount = -1;
  H._lastInvT = 0;
  H._lastWorldEventMode = "none";
  H._lastWorldEventTxt = "";
  H._lastChopperPct = "";
  H._lastResurgeShow = false;
  H._lastResurgeActive = null;
  H._lastResurgeTimer = "";

  const weh = $("worldEventHud"); if (weh) weh.classList.add("hidden");
  const rh = $("resurgeHud"); if (rh) rh.classList.add("hidden");

  // map base image
  const S = 1024, c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d");
  const img = x.createImageData(S, S), d = img.data;
  const SC = { 0: [52, 74, 86], 1: [176, 162, 124], 2: [86, 100, 60], 3: [120, 116, 108], 4: [128, 108, 78], 5: [70, 68, 64], 6: [128, 126, 120], 7: [110, 92, 70] };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const wx = i / S * 2 * HALF - HALF, wz = j / S * 2 * HALF - HALF, h = terrainH(W, wx, wz), s = surfaceAt(W, wx, wz);
    let col = SC[s] || SC[2];
    if (s === SURF.WATER || h < 0) { const k = clamp(-h / 25, 0, 1); col = [38 - 18 * k, 64 - 26 * k, 74 - 22 * k]; }
    const hx = terrainH(W, wx + 3, wz) - terrainH(W, wx - 3, wz), hz = terrainH(W, wx, wz + 3) - terrainH(W, wx, wz - 3);
    const shade = h > 0 ? clamp(1 + (-hx - hz) * 0.08, 0.7, 1.3) : 1;
    const contour = h > 2 && Math.abs((h % 10) - 0) < 0.5 ? 0.88 : 1;
    const k = (j * S + i) * 4; d[k] = col[0] * shade * contour; d[k + 1] = col[1] * shade * contour; d[k + 2] = col[2] * shade * contour; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const tx = (v) => (v + HALF) / (2 * HALF) * S;
  x.strokeStyle = "#3d3b37"; x.lineWidth = 3; x.lineCap = "round";
  for (const rd of W.roads) { x.beginPath(); rd.pts.forEach((p, i) => (i ? x.lineTo(tx(p[0]), tx(p[2])) : x.moveTo(tx(p[0]), tx(p[2])))); x.stroke(); }
  x.fillStyle = "#c9c1ae";
  for (const b of W.buildings) x.fillRect(tx(b.x0), tx(b.z0), Math.max(1.5, tx(b.x1) - tx(b.x0)), Math.max(1.5, tx(b.z1) - tx(b.z0)));
  if (W.special.containers) { for (const ct of W.special.containers) { x.fillStyle = "#8a6a4a"; x.fillRect(tx(ct.x - ct.w / 2), tx(ct.z - ct.d / 2), tx(ct.x + ct.w / 2) - tx(ct.x - ct.w / 2), tx(ct.z + ct.d / 2) - tx(ct.z - ct.d / 2)); } }
  // grid
  x.strokeStyle = "rgba(255,255,255,0.07)"; x.lineWidth = 1;
  for (let g = -HALF; g <= HALF; g += 250) { x.beginPath(); x.moveTo(tx(g), 0); x.lineTo(tx(g), S); x.stroke(); x.beginPath(); x.moveTo(0, tx(g)); x.lineTo(S, tx(g)); x.stroke(); }
  mapBase = c;
  // compass strip
  const strip = $("compassStrip"); let html = "";
  const dirs = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
  for (let k = -360; k <= 720; k += 15) { const a = ((k % 360) + 360) % 360; html += dirs[a] != null ? `<span class="${a % 90 === 0 ? "c" : ""}" style="left:${(k + 360) * 4}px">${dirs[a]}</span>` : `<i style="left:${(k + 360) * 4}px"></i>`; }
  if (strip) strip.innerHTML = html + `<div id="compassMarks"></div>`;

  // Initialize operator stats card from saved localStorage if present
  try {
    const saved = JSON.parse(localStorage.getItem("dillion:lastzone") || "null");
    updateOperatorStats(saved || {});
    renderArmoryCosmetics(saved || {}, (saved && saved.loadout) || {});
    renderChallenges(saved || {});
  } catch (e) { updateOperatorStats({}); }

  // Initialize loadout weapon stat bars & reactive listeners cleanly
  const primSel = $("ldPrimary"), secSel = $("ldSecondary");
  const primStats = $("ldPrimStats"), secStats = $("ldSecStats");
  if (primSel && primStats) {
    if (!primStats.children.length) renderWeaponStats(primStats, primSel.value || "falcon");
    primSel.addEventListener("change", () => renderWeaponStats(primStats, primSel.value));
  }
  if (secSel && secStats) {
    if (!secStats.children.length) renderWeaponStats(secStats, secSel.value || "viper");
    secSel.addEventListener("change", () => renderWeaponStats(secStats, secSel.value));
  }
  const clrBtn = $("bClearPings");
  if (clrBtn) clrBtn.addEventListener("click", () => clearPings());
}

// world <-> map
const toMap = (v, S) => (v + HALF) / (2 * HALF) * S;

function pingStyle(p) {
  if (p && p.kind === "danger") return { col: "#ff4d4f", tag: "!", cls: "danger" };
  if (p && p.kind === "loot") return { col: p.col || "#38bdf8", tag: "◆", cls: "loot" };
  return { col: "#ffd166", tag: "", cls: "gold" };
}

export function drawWarzoneOverlay(x, M, me, w2m, k, S, fullMap) {
  const inBounds = (px, pz) => px > -20 && pz > -20 && px < S + 20 && pz < S + 20;
  // Buy Stations (green $)
  if (M.W && M.W.buyStations) {
    x.font = fullMap ? "700 13px sans-serif" : "700 11px sans-serif";
    x.textAlign = "center"; x.textBaseline = "middle";
    for (const bs of M.W.buyStations) {
      const [px, pz] = w2m(bs.x, bs.z); if (!inBounds(px, pz)) continue;
      const r = fullMap ? 9 : 7;
      x.fillStyle = "rgba(12,28,16,0.88)"; x.strokeStyle = "#4ade80"; x.lineWidth = 1.6;
      x.beginPath(); x.arc(px, pz, r, 0, Math.PI * 2); x.fill(); x.stroke();
      x.fillStyle = "#4ade80"; x.fillText("$", px, pz + 0.5);
    }
  }
  // Tactical Vaults (amber V locked / emerald V open)
  if (M.vaults) {
    x.save();
    x.font = fullMap ? "700 12px sans-serif" : "700 10px sans-serif";
    x.textAlign = "center"; x.textBaseline = "middle";
    for (const v of M.vaults) {
      if (!v) continue;
      const [px, pz] = w2m(v.x, v.z); if (!inBounds(px, pz)) continue;
      const isOpen = !!(v.open || v.opened || v.unlocked);
      const col = isOpen ? "#4ade80" : "#f59e0b";
      const r = fullMap ? 9 : 7;
      x.fillStyle = "rgba(16,14,10,0.9)";
      x.strokeStyle = col;
      x.lineWidth = fullMap ? 2 : 1.5;
      x.beginPath();
      x.moveTo(px, pz - r);
      x.lineTo(px + r, pz);
      x.lineTo(px, pz + r);
      x.lineTo(px - r, pz);
      x.closePath();
      x.fill();
      x.stroke();
      x.fillStyle = col;
      x.fillText("V", px, pz + 0.5);
    }
    x.restore();
  }
  // Ziplines (cyan triangles ▲)
  const zips = (M.W && M.W.ziplines) || [];
  for (const z of zips) {
    const pts = [];
    if (z.x0 != null && z.z0 != null) {
      pts.push([z.x0, z.z0]);
      if (z.x1 != null && z.z1 != null && Math.hypot(z.x1 - z.x0, z.z1 - z.z0) > 2) pts.push([z.x1, z.z1]);
    } else if (z.x != null && z.z != null) {
      pts.push([z.x, z.z]);
      if (z.tx != null && z.tz != null && Math.hypot(z.tx - z.x, z.tz - z.z) > 2) pts.push([z.tx, z.tz]);
    } else if (z.ax != null && z.az != null) {
      pts.push([z.ax, z.az]);
      if (z.bx != null && z.bz != null && Math.hypot(z.bx - z.ax, z.bz - z.az) > 2) pts.push([z.bx, z.bz]);
    } else if (z.bot && z.top) {
      pts.push([z.bot.x, z.bot.z], [z.top.x, z.top.z]);
    }
    if (!pts.length) continue;
    if (pts.length === 2) {
      const [p0x, p0z] = w2m(pts[0][0], pts[0][1]), [p1x, p1z] = w2m(pts[1][0], pts[1][1]);
      if (inBounds(p0x, p0z) || inBounds(p1x, p1z)) {
        x.save(); x.strokeStyle = "rgba(56,189,248,0.65)"; x.lineWidth = fullMap ? 1.8 : 1.2; x.setLineDash([4, 3]);
        x.beginPath(); x.moveTo(p0x, p0z); x.lineTo(p1x, p1z); x.stroke(); x.restore();
      }
    }
    const r = fullMap ? 6.5 : 5;
    for (const [wx, wz] of pts) {
      const [px, pz] = w2m(wx, wz); if (!inBounds(px, pz)) continue;
      x.fillStyle = "#38bdf8"; x.strokeStyle = "#000"; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(px, pz - r); x.lineTo(px + r * 0.88, pz + r * 0.75); x.lineTo(px - r * 0.88, pz + r * 0.75); x.closePath();
      x.fill(); x.stroke();
    }
  }
  // Contracts (untaken)
  if (M.contracts) {
    for (const ct of M.contracts) {
      if (ct.taken) continue;
      const [px, pz] = w2m(ct.x, ct.z); if (!inBounds(px, pz)) continue;
      const col = ct.kind === "bounty" ? "#ffd166" : ct.kind === "scavenger" ? "#fb923c" : "#38bdf8";
      const r = fullMap ? 6 : 4.5;
      x.fillStyle = col; x.strokeStyle = "#000"; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(px, pz - r); x.lineTo(px + r, pz); x.lineTo(px, pz + r); x.lineTo(px - r, pz); x.closePath(); x.fill(); x.stroke();
    }
  }
  // Drivable vehicles
  if (M.vehicles) {
    for (const v of M.vehicles) {
      if (v.dead) continue;
      const [px, pz] = w2m(v.x, v.z); if (!inBounds(px, pz)) continue;
      x.save(); x.translate(px, pz); x.rotate(-v.yaw);
      x.fillStyle = v.kind === "dilly" ? "#ef4444" : v.water ? "#5ec8f0" : "#d6d0bd";
      x.strokeStyle = "#000"; x.lineWidth = 1;
      const w = fullMap ? 7 : 5, h = fullMap ? 11 : 8;
      if (v.water) { x.beginPath(); x.moveTo(0, -h * 0.65); x.lineTo(w / 2, -h * 0.1); x.lineTo(w / 2, h / 2); x.lineTo(-w / 2, h / 2); x.lineTo(-w / 2, -h * 0.1); x.closePath(); x.fill(); x.stroke(); } // pointed bow
      else { x.fillRect(-w / 2, -h / 2, w, h); x.strokeRect(-w / 2, -h / 2, w, h); }
      x.restore();
    }
  }
  // Loadout drops
  if (M.drops) {
    for (const d of M.drops) {
      if (d.opened) continue;
      const [px, pz] = w2m(d.x, d.z); if (!inBounds(px, pz)) continue;
      const r = fullMap ? 8 : 6;
      x.fillStyle = "#ffb52e"; x.strokeStyle = "#b91c1c"; x.lineWidth = 2;
      x.fillRect(px - r / 2, pz - r / 2, r, r); x.strokeRect(px - r / 2, pz - r / 2, r, r);
    }
  }
  // Active Contract objective marker
  if (me && me.contract) {
    const c = me.contract;
    if (c.kind === "bounty") {
      const tgt = M.players.find((q) => q.id === c.targetId && q.st !== "dead");
      if (tgt) {
        const [px, pz] = w2m(tgt.x, tgt.z);
        x.save(); x.strokeStyle = "#ffd166"; x.fillStyle = "rgba(255,209,102,0.18)"; x.lineWidth = 2; x.setLineDash([5, 4]);
        x.beginPath(); x.arc(px, pz, Math.max(12, 34 * k), 0, Math.PI * 2); x.fill(); x.stroke(); x.restore();
      }
    } else if (c.kind === "scavenger") {
      const cr = M.crates[c.crates[c.stage]];
      if (cr && !cr.open) {
        const [px, pz] = w2m(cr.x, cr.z);
        x.save(); x.strokeStyle = "#fb923c"; x.lineWidth = 2.2;
        x.beginPath(); x.arc(px, pz, fullMap ? 12 : 9, 0, Math.PI * 2); x.stroke(); x.restore();
      }
    } else if (c.kind === "recon") {
      const [px, pz] = w2m(c.fx, c.fz);
      x.save(); x.strokeStyle = "#38bdf8"; x.fillStyle = "rgba(56,189,248,0.22)"; x.lineWidth = 2;
      x.beginPath(); x.arc(px, pz, Math.max(10, 7 * k), 0, Math.PI * 2); x.fill(); x.stroke(); x.restore();
    }
  }
  // Trios squadmates
  if (M.squads && me) {
    for (const q of M.players) {
      if (!isAlly(me, q) || q.st === "dead") continue;
      const [px, pz] = w2m(q.x, q.z); if (!inBounds(px, pz)) continue;
      x.fillStyle = q.st === "down" ? "#ef4444" : "#7fd0ff"; x.strokeStyle = "#000"; x.lineWidth = 1.5;
      x.beginPath(); x.arc(px, pz, fullMap ? 7 : 5, 0, Math.PI * 2); x.fill(); x.stroke();
      if (fullMap) { x.fillStyle = "#7fd0ff"; x.font = "700 12px sans-serif"; x.textAlign = "center"; x.fillText(q.name, px, pz - 12); }
    }
  }
  // Live UAV Sweep enemy blips (skip Ghost perk enemies moving faster than 1.0 m/s)
  if (me && me.uavT > 0) {
    const pulse = 0.65 + 0.35 * Math.sin(M.t * 8);
    for (const q of M.players) {
      if (q === me || isAlly(me, q) || q.st === "dead" || q.st === "plane" || q.target || q.pitBot) continue;
      const spd = q.moveSpd != null ? q.moveSpd : Math.hypot(q.vx || 0, q.vz || 0);
      if (q.perk === "ghost" && spd > 1.0) continue;
      const [px, pz] = w2m(q.x, q.z); if (!inBounds(px, pz)) continue;
      x.fillStyle = `rgba(255,59,59,${pulse})`; x.strokeStyle = "#fff"; x.lineWidth = 1;
      x.beginPath(); x.arc(px, pz, fullMap ? 6 : 4.5, 0, Math.PI * 2); x.fill(); x.stroke();
    }
  }
  // Armored Supply Chopper (pulsing #ff9f1c crosshair H + rotor blades + HP mini bar)
  const ch = M.chopper;
  if (ch && ch.active !== false && !ch.dead && (ch.hp == null || ch.hp > 0) && ch.x != null && ch.z != null) {
    const [px, pz] = w2m(ch.x, ch.z);
    if (inBounds(px, pz)) {
      const tNow = M.t || 0;
      const pulse = 0.65 + 0.35 * Math.sin(tNow * 8);
      const r = fullMap ? 10 : 7.5;
      const hp = ch.hp != null ? ch.hp : 100;
      const maxHp = ch.maxHp != null ? ch.maxHp : (ch.hpMax || 100);
      const frac = clamp(hp / Math.max(1, maxHp), 0, 1);
      x.save();
      x.save();
      x.translate(px, pz);
      x.rotate(tNow * 10);
      x.strokeStyle = `rgba(255,159,28,${(0.45 + 0.45 * pulse).toFixed(2)})`;
      x.lineWidth = fullMap ? 2 : 1.4;
      const br = r * 1.45;
      x.beginPath();
      x.moveTo(-br, 0); x.lineTo(br, 0);
      x.moveTo(0, -br); x.lineTo(0, br);
      x.stroke();
      x.restore();
      x.fillStyle = "rgba(18,12,8,0.92)";
      x.strokeStyle = `rgba(255,159,28,${(0.7 + 0.3 * pulse).toFixed(2)})`;
      x.lineWidth = fullMap ? 2 : 1.6;
      x.beginPath(); x.arc(px, pz, r, 0, Math.PI * 2); x.fill(); x.stroke();
      x.fillStyle = "#ff9f1c";
      x.font = fullMap ? "700 12px sans-serif" : "700 10px sans-serif";
      x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText("H", px, pz + 0.5);
      const bw = fullMap ? 28 : 20, bh = fullMap ? 4 : 3;
      x.fillStyle = "rgba(0,0,0,0.85)";
      x.fillRect(px - bw / 2 - 1, pz + r + 2, bw + 2, bh + 2);
      x.fillStyle = "#ff9f1c";
      x.fillRect(px - bw / 2, pz + r + 3, bw * frac, bh);
      x.restore();
    }
  }
}

export function drawMinimap(M, me, yaw) {
  const c = $("miniC"); if (!c) return;
  const x = c.getContext("2d"), S = c.width;
  const inPit = !!(me && me.st === "pit" && M.W.pit);
  const zoom = inPit ? 24 : me && me.st === "veh" ? 3.5 : me && (me.st === "ground" || me.st === "down") ? 5.2 : 2.2;
  const span = 2 * HALF / zoom;
  const cx = inPit ? M.W.pit.x : (me ? me.x : 0), cz = inPit ? M.W.pit.z : (me ? me.z : 0);
  x.save(); x.fillStyle = inPit ? "#1c1f18" : "#14170f"; x.fillRect(0, 0, S, S);
  const w2m = (wx, wz) => [(wx - cx) / span * S + S / 2, (wz - cz) / span * S + S / 2];
  if (inPit) {
    const pit = M.W.pit, k = S / span;
    const pw = pit.w || pit.hw * 2, pd = pit.d || pit.hd * 2;
    const [ax, az] = w2m(pit.x - pw / 2, pit.z - pd / 2);
    x.fillStyle = "#2d3126"; x.strokeStyle = "#ff7a45"; x.lineWidth = 2;
    x.fillRect(ax, az, pw * k, pd * k); x.strokeRect(ax, az, pw * k, pd * k);
    if (pit.walls) {
      x.fillStyle = "#555c47";
      for (const w of pit.walls) {
        if (w.kind === "perim") continue;
        const [wx, wz] = w2m(w.x0, w.z0);
        x.fillRect(wx, wz, Math.max(2, (w.x1 - w.x0) * k), Math.max(2, (w.z1 - w.z0) * k));
      }
    }
    const [ox, oz] = w2m(pit.x, pit.z);
    x.strokeStyle = "#ffd166"; x.beginPath(); x.arc(ox, oz, 3.4 * k, 0, Math.PI * 2); x.stroke();
    if (M.pit) {
      const opp = M.players.find((q) => q.id === M.pit.botId && q.st === "pit");
      const oppVisible = opp && ((M.t - (opp.fireT ?? -99) < 0.9) || M.pit.ot);
      if (oppVisible) {
        const [ex, ez] = w2m(opp.x, opp.z);
        x.fillStyle = "#e5484d"; x.beginPath(); x.arc(ex, ez, 5, 0, Math.PI * 2); x.fill();
      }
    }
    const [mx, mz] = w2m(me.x, me.z);
    x.translate(mx, mz); x.rotate(-yaw); x.fillStyle = "#ffd166"; x.strokeStyle = "#000"; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(0, -8); x.lineTo(5, 6); x.lineTo(0, 3); x.lineTo(-5, 6); x.closePath(); x.fill(); x.stroke();
    x.restore();
    x.fillStyle = "#ff7a45"; x.font = "bold 14px sans-serif"; x.textAlign = "center"; x.fillText("THE PIT", S / 2, 16);
    return;
  }
  // north-up minimap centred on the player
  const sx = toMap(cx, mapBase.width) - mapBase.width / zoom / 2, sz = toMap(cz, mapBase.width) - mapBase.width / zoom / 2;
  x.drawImage(mapBase, sx, sz, mapBase.width / zoom, mapBase.width / zoom, 0, 0, S, S);
  drawZones(x, M, w2m, S / span, me);
  drawWarzoneOverlay(x, M, me, w2m, S / span, S, false);
  // UAV sweep line
  if (me && me.uavT > 0) {
    const a = (M.t * 2.4) % (Math.PI * 2);
    x.save(); x.strokeStyle = "rgba(74,222,128,0.55)"; x.lineWidth = 2;
    x.beginPath(); x.moveTo(S / 2, S / 2); x.lineTo(S / 2 + Math.cos(a) * S * 0.7, S / 2 + Math.sin(a) * S * 0.7); x.stroke(); x.restore();
  }
  // plane path
  if (M.plane && !M.plane.gone) { const P = M.plane; const [ax, az] = w2m(P.ax, P.az), [bx, bz] = w2m(P.ax + P.dx * P.len, P.az + P.dz * P.len); x.setLineDash([6, 5]); x.strokeStyle = "rgba(255,209,102,.8)"; x.lineWidth = 2; x.beginPath(); x.moveTo(ax, az); x.lineTo(bx, bz); x.stroke(); x.setLineDash([]); const [px, pz] = w2m(P.x, P.z); x.fillStyle = "#ffd166"; x.beginPath(); x.arc(px, pz, 4, 0, 7); x.fill(); }
  // pings
  for (const p of H.pings) {
    const [px, pz] = w2m(p.x, p.z);
    if (px < -12 || pz < -12 || px > S + 12 || pz > S + 12) continue;
    const st = pingStyle(p);
    x.fillStyle = st.col; x.strokeStyle = "#000"; x.lineWidth = 1.2;
    x.beginPath(); x.moveTo(px, pz); x.lineTo(px - 5, pz - 10); x.lineTo(px + 5, pz - 10); x.closePath();
    x.fill(); x.stroke();
  }
  // recent gunfire (red dots, like a sound radar; suppressed guns hidden beyond 24m)
  for (const s of M.sounds) {
    if (me && s.pid === me.id) continue;
    if (me && (s.loud ?? 1) < 0.6 && Math.hypot(s.x - me.x, s.z - me.z) > 24) continue;
    const age = M.t - s.t; if (age > 1.5) continue;
    const [px, pz] = w2m(s.x, s.z); if (px < 0 || pz < 0 || px > S || pz > S) continue;
    x.fillStyle = `rgba(229,72,77,${1 - age / 1.5})`; x.beginPath(); x.arc(px, pz, 4, 0, 7); x.fill();
  }
  // player arrow
  if (me) { x.translate(S / 2, S / 2); x.rotate(-yaw); x.fillStyle = "#ffd166"; x.strokeStyle = "#000"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 7); x.lineTo(0, 4); x.lineTo(-6, 7); x.closePath(); x.fill(); x.stroke(); }
  x.restore();
  // north tick
  x.fillStyle = "#ff7a45"; x.font = "bold 18px sans-serif"; x.textAlign = "center"; x.fillText("N", S / 2, 18);
}

function drawZones(x, M, w2m, k, me) {
  const g = M.gas; if (!g) return;
  const [cx, cz] = w2m(g.cx, g.cz);
  // gas outside the circle
  x.save(); x.fillStyle = "rgba(210,102,42,0.28)"; x.beginPath(); x.rect(-4000, -4000, 9000, 9000); x.arc(cx, cz, g.r * k, 0, Math.PI * 2, true); x.fill("evenodd");
  x.strokeStyle = "#ff7a45"; x.lineWidth = 2; x.beginPath(); x.arc(cx, cz, g.r * k, 0, 7); x.stroke();
  if (g.ph !== "done" && g.nr > 0) {
    const [nx, nz] = w2m(g.nx, g.nz);
    x.strokeStyle = "#fff"; x.lineWidth = 2; x.beginPath(); x.arc(nx, nz, g.nr * k, 0, 7); x.stroke();
    // Recon bonus: highlight future next zone in golden dashed ring!
    if (me && me.reconStage >= g.st) {
      x.strokeStyle = "#ffd166"; x.lineWidth = 2; x.setLineDash([6, 4]);
      x.beginPath(); x.arc(nx, nz, Math.max(8, g.nr * 0.65 * k), 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
    }
  }
  x.restore();
}

export function drawMap(M, me, yaw) {
  const c = $("mapC"); if (!c) return;
  const x = c.getContext("2d"), S = c.width;
  x.drawImage(mapBase, 0, 0, S, S);
  const w2m = (wx, wz) => [toMap(wx, S), toMap(wz, S)];
  const k = S / (2 * HALF);
  drawZones(x, M, w2m, k, me);
  drawWarzoneOverlay(x, M, me, w2m, k, S, true);
  x.font = "600 15px 'Barlow Condensed', sans-serif"; x.textAlign = "center"; x.textBaseline = "alphabetic";
  for (const p of POIS) { const [px, pz] = w2m(p.x, p.z); x.fillStyle = "rgba(0,0,0,.55)"; const t = p.name.toUpperCase(); const w = x.measureText(t).width + 10; x.fillRect(px - w / 2, pz - 26, w, 18); x.fillStyle = p.tier >= 4 ? "#ffb52e" : p.tier >= 3 ? "#ff7a45" : "#e8e2d2"; x.fillText(t, px, pz - 12); }
  if (M.plane && !M.plane.gone) { const P = M.plane; const [ax, az] = w2m(P.ax, P.az), [bx, bz] = w2m(P.ax + P.dx * P.len, P.az + P.dz * P.len); x.setLineDash([10, 8]); x.strokeStyle = "rgba(255,209,102,.9)"; x.lineWidth = 3; x.beginPath(); x.moveTo(ax, az); x.lineTo(bx, bz); x.stroke(); x.setLineDash([]); const [px, pz] = w2m(P.x, P.z); x.fillStyle = "#ffd166"; x.beginPath(); x.arc(px, pz, 7, 0, 7); x.fill(); }
  for (const p of H.pings) {
    const [px, pz] = w2m(p.x, p.z);
    const st = pingStyle(p);
    x.fillStyle = st.col; x.strokeStyle = "#000"; x.lineWidth = 1.6;
    x.beginPath(); x.moveTo(px, pz); x.lineTo(px - 8, pz - 16); x.lineTo(px + 8, pz - 16); x.closePath();
    x.fill(); x.stroke();
    if (st.tag) {
      x.fillStyle = st.col; x.font = "700 12px sans-serif"; x.textAlign = "center"; x.textBaseline = "bottom";
      x.fillText(st.tag, px, pz - 18);
    }
  }
  if (me && me.st !== "pit") { const [px, pz] = w2m(me.x, me.z); x.save(); x.translate(px, pz); x.rotate(-yaw); x.fillStyle = "#ffd166"; x.strokeStyle = "#000"; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -12); x.lineTo(8, 9); x.lineTo(0, 5); x.lineTo(-8, 9); x.closePath(); x.fill(); x.stroke(); x.restore(); }
  // scale bar
  x.fillStyle = "#e8e2d2"; x.fillRect(20, S - 30, S * 250 / (2 * HALF), 3); x.font = "600 14px sans-serif"; x.textAlign = "left"; x.textBaseline = "alphabetic"; x.fillText("250 m", 20, S - 36);
}
export function mapToWorld(px, pz, rect) { return [(px - rect.left) / rect.width * 2 * HALF - HALF, (pz - rect.top) / rect.height * 2 * HALF - HALF]; }

export function clearPings() {
  H.pings = [];
  H._lastPingCount = 0;
  H._lastPingHtml = "";
  const pl = $("pingLayer");
  if (pl) pl.innerHTML = "";
  if (H._lastM && $("mapov") && !$("mapov").classList.contains("hidden")) {
    drawMap(H._lastM, H._lastMe, H._lastYaw);
  }
}

// ---------------------------------------------------------------------------------------------
export function feed(html, cls = "") {
  const f = $("feed"); if (!f) return;
  const d = document.createElement("div"); d.innerHTML = html; if (cls) d.className = cls; f.prepend(d);
  while (f.children.length > 6) f.lastChild.remove();
  H._lastFeedHtml = f.innerHTML;
  setTimeout(() => { d.style.transition = "opacity .5s"; d.style.opacity = "0"; setTimeout(() => { d.remove(); if ($("feed")) H._lastFeedHtml = $("feed").innerHTML; }, 600); }, 7000);
}
export function banner(big, small = "", dur = 3) { $("bannerBig").textContent = big; $("bannerSmall").textContent = small; $("banner").style.opacity = 1; H.bannerT = dur; }
export function subtitle(html, dur = 4) { if (H.noSubs) return; const s = $("sub"); s.innerHTML = html; s.style.opacity = 1; H.subT = dur; }
export function toast(t, dur = 2.2) { const e = $("toast"); e.textContent = t; e.style.opacity = 1; H.toastT = dur; }
export function hitmarker(kind) {
  const h = $("hitm"); if (!h) return;
  const cls = (kind === "armor" || kind === "break" || kind === "down" || kind === "head" || kind === "kill") ? kind : "";
  h.className = "";
  if (cls === "break") void h.offsetWidth; // replay shatter pulse
  if (cls) h.className = cls;
  h.style.opacity = 1;
  const sc = (cls === "kill" || cls === "down") ? 1.35 : cls === "break" ? 1.25 : 1;
  h.style.transform = `translate(-50%,-50%) scale(${sc})`;
  H.hitT = cls === "kill" ? 0.42 : (cls === "break" || cls === "down") ? 0.34 : 0.22;
}
export function damageDir(ang, srcX = null, srcZ = null) {
  const cont = $("dmgdir"); if (!cont) return;
  const d = document.createElement("div");
  const yawAtSpawn = H._lastYaw || 0;
  d.style.transform = `rotate(${ang}rad)`;
  cont.appendChild(d);
  H.dirs.push({ el: d, ang, srcX, srcZ, yawAtSpawn, t: 0 });
  while (H.dirs.length > 12) {
    const old = H.dirs.shift();
    if (old && old.el) old.el.remove();
  }
}
export function highAlert(side) {
  if (side !== "left" && side !== "right" && side !== "back") return;
  H.highAlert[side] = 0.9;
  const el = $(side === "left" ? "highAlertL" : side === "right" ? "highAlertR" : "highAlertB");
  if (el) { el.classList.add("on"); el.style.opacity = 1; }
}
export function dmgNumber(x, y, z, dmg, cls) { if (H.nums.length > 24) { const o = H.nums.shift(); o.el.remove(); } const el = document.createElement("span"); el.textContent = Math.round(dmg); if (cls) el.className = cls; $("nums").appendChild(el); H.nums.push({ el, x, y, z, t: 0, dx: (Math.random() - 0.5) * 30 }); }

const relAngle = (camYaw, ang) => wrapA(-(ang - Math.atan2(-Math.sin(camYaw), -Math.cos(camYaw))));

const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
export function updateHUD(dt, M, me, cam, view) {
  H._lastM = M; H._lastMe = me;
  const camYaw = view && view.yaw != null ? view.yaw : H._lastYaw;
  H._lastYaw = camYaw;

  // timers
  if (H.subT > 0) { H.subT -= dt; if (H.subT <= 0) $("sub").style.opacity = 0; }
  if (H.bannerT > 0) { H.bannerT -= dt; if (H.bannerT <= 0) $("banner").style.opacity = 0; }
  if (H.toastT > 0) { H.toastT -= dt; if (H.toastT <= 0) $("toast").style.opacity = 0; }
  if (H.hitT > 0) { H.hitT -= dt; if (H.hitT <= 0) $("hitm").style.opacity = 0; }

  // High Alert peripheral edge timers (0.9s flash)
  for (const [side, id] of [["left", "highAlertL"], ["right", "highAlertR"], ["back", "highAlertB"]]) {
    const el = $(id); if (!el) continue;
    if (H.highAlert[side] > 0) {
      H.highAlert[side] = Math.max(0, H.highAlert[side] - dt);
      const k = clamp(H.highAlert[side] / 0.9, 0, 1);
      el.style.opacity = k <= 0 ? 0 : (k < 0.35 ? k / 0.35 : 0.72 + 0.28 * Math.sin(H.highAlert[side] * 18));
      if (H.highAlert[side] <= 0) { el.classList.remove("on"); el.style.opacity = 0; }
    }
  }

  // Dynamic directional damage arcs relative to current player yaw (removed after 1.4s)
  for (let i = H.dirs.length - 1; i >= 0; i--) {
    const d = H.dirs[i];
    d.t += dt;
    if (d.t >= 1.4) { d.el.remove(); H.dirs.splice(i, 1); continue; }
    let rot = d.ang;
    if (d.srcX != null && d.srcZ != null && me) {
      const ang = Math.atan2(d.srcX - me.x, d.srcZ - me.z);
      rot = relAngle(camYaw, ang);
    } else {
      rot = wrapA(d.ang + (camYaw - d.yawAtSpawn));
    }
    d.el.style.transform = `rotate(${rot}rad)`;
    d.el.style.opacity = d.t > 0.7 ? clamp(1 - (d.t - 0.7) / 0.7, 0, 1) : 1;
  }

  // damage numbers
  const W = window.innerWidth, Hh = window.innerHeight;
  for (let i = H.nums.length - 1; i >= 0; i--) {
    const n = H.nums[i]; n.t += dt; if (n.t > 0.9) { n.el.remove(); H.nums.splice(i, 1); continue; }
    _v.set(n.x, n.y + n.t * 0.8, n.z).project(cam); if (_v.z > 1) { n.el.style.display = "none"; continue; }
    n.el.style.display = ""; n.el.style.left = ((_v.x * 0.5 + 0.5) * W + n.dx * n.t) + "px"; n.el.style.top = ((-_v.y * 0.5 + 0.5) * Hh) + "px"; n.el.style.opacity = 1 - Math.max(0, n.t - 0.5) / 0.4;
  }

  // Pings: auto-expire after 22s, cap max 3, color-coded 3D tags
  for (let i = H.pings.length - 1; i >= 0; i--) {
    const p = H.pings[i];
    p._age = (p._age || 0) + dt;
    if (p._age >= 22) H.pings.splice(i, 1);
  }
  while (H.pings.length > 3) H.pings.shift();
  const pl = $("pingLayer");
  if (pl) {
    if (H.pings.length === 0) {
      if (H._lastPingCount !== 0) {
        pl.innerHTML = "";
        H._lastPingHtml = "";
        H._lastPingCount = 0;
      }
    } else {
      let ph = "";
      for (const p of H.pings) {
        _v.set(p.x, (p.y != null ? p.y : 0) + 2, p.z).project(cam);
        if (_v.z > 1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) continue;
        const d = me ? Math.round(Math.hypot(p.x - me.x, p.z - me.z)) : 0;
        const st = pingStyle(p);
        ph += `<span class="ping-${st.cls}" style="left:${Math.round((_v.x * 0.5 + 0.5) * W)}px;top:${Math.round((-_v.y * 0.5 + 0.5) * Hh)}px;color:${st.col}">${st.tag ? st.tag + " " : ""}${d} m</span>`;
      }
      if (ph !== H._lastPingHtml || H.pings.length !== H._lastPingCount) {
        pl.innerHTML = ph;
        H._lastPingHtml = ph;
        H._lastPingCount = H.pings.length;
      }
    }
  }

  // Keep cached feed string synced without forcing DOM churn
  const feedEl = $("feed");
  if (feedEl && feedEl.children.length === 0 && H._lastFeedHtml !== "") H._lastFeedHtml = "";

  if (!M) {
    if (H._lastWorldEventMode !== "none") {
      const weh = $("worldEventHud"); if (weh) weh.classList.add("hidden");
      H._lastWorldEventMode = "none"; H._lastWorldEventTxt = ""; H._lastChopperPct = "";
    }
    if (H._lastResurgeShow) {
      const rh = $("resurgeHud"); if (rh) rh.classList.add("hidden");
      H._lastResurgeShow = false; H._lastResurgeActive = null; H._lastResurgeTimer = "";
    }
    return;
  }

  // World Event Banner (#worldEventHud): prioritize live Supply Chopper HP bar, else Fire Sale timer
  const weh = $("worldEventHud");
  if (weh) {
    const chp = M.chopper;
    const chLive = !!(chp && chp.active !== false && !chp.dead && (chp.hp == null || chp.hp > 0));
    if (chLive) {
      const hp = chp.hp != null ? chp.hp : 100;
      const maxHp = chp.maxHp != null ? chp.maxHp : (chp.hpMax || 100);
      const pct = clamp((hp / Math.max(1, maxHp)) * 100, 0, 100);
      const pctStr = pct.toFixed(1) + "%";
      const txt = M.fireSaleT > 0
        ? `SUPPLY CHOPPER · ${Math.round(pct)}% · FIRE SALE ${Math.ceil(M.fireSaleT)}s`
        : `SUPPLY CHOPPER · ${Math.round(pct)}% HP`;
      if (H._lastWorldEventMode !== "chopper") {
        weh.classList.remove("hidden", "firesale");
        weh.classList.add("chopper");
        const bar = $("chopperHpBar"); if (bar) bar.classList.remove("hidden");
        H._lastWorldEventMode = "chopper";
      }
      if (txt !== H._lastWorldEventTxt) {
        const wt = $("worldEventTxt"); if (wt) wt.textContent = txt;
        H._lastWorldEventTxt = txt;
      }
      if (pctStr !== H._lastChopperPct) {
        const fill = $("chopperHpFill"); if (fill) fill.style.width = pctStr;
        H._lastChopperPct = pctStr;
      }
    } else if (M.fireSaleT > 0) {
      const txt = `FIRE SALE · ${Math.ceil(M.fireSaleT)}s · UP TO FREE REDEPLOYS`;
      if (H._lastWorldEventMode !== "firesale") {
        weh.classList.remove("hidden", "chopper");
        weh.classList.add("firesale");
        const bar = $("chopperHpBar"); if (bar) bar.classList.add("hidden");
        H._lastWorldEventMode = "firesale";
      }
      if (txt !== H._lastWorldEventTxt) {
        const wt = $("worldEventTxt"); if (wt) wt.textContent = txt;
        H._lastWorldEventTxt = txt;
      }
    } else if (H._lastWorldEventMode !== "none") {
      weh.classList.add("hidden");
      weh.classList.remove("chopper", "firesale");
      const bar = $("chopperHpBar"); if (bar) bar.classList.add("hidden");
      H._lastWorldEventMode = "none";
      H._lastWorldEventTxt = "";
      H._lastChopperPct = "";
    }
  }

  // Resurgence Status HUD (#resurgeHud): show in M.resurgence matches, including dead redeploy countdown
  const rh = $("resurgeHud");
  if (rh) {
    if (M.resurgence) {
      const active = !!M.resurgeActive;
      const localHuman = (M.players && (M.players.find((q) => q.human) || M.players[0])) || null;
      const deadCounter = (me && me.st === "dead" && me.resurgeT > 0)
        ? me
        : (localHuman && localHuman.st === "dead" && localHuman.resurgeT > 0 ? localHuman : null);
      const timerTxt = deadCounter ? `REDEPLOY IN ${Math.ceil(deadCounter.resurgeT)}s · TEAMMATE ALIVE` : "";
      if (!H._lastResurgeShow) {
        rh.classList.remove("hidden");
        H._lastResurgeShow = true;
      }
      if (H._lastResurgeActive !== active) {
        rh.classList.toggle("active", active);
        rh.classList.toggle("closed", !active);
        const rs = $("resurgeState");
        if (rs) rs.textContent = active ? "RESURGENCE ACTIVE" : "RESURGENCE DISABLED";
        H._lastResurgeActive = active;
      }
      if (timerTxt !== H._lastResurgeTimer) {
        const rt = $("resurgeTimer");
        if (rt) {
          rt.textContent = timerTxt;
          rt.classList.toggle("hidden", !timerTxt);
        }
        rh.classList.toggle("counting", !!timerTxt);
        H._lastResurgeTimer = timerTxt;
      }
    } else if (H._lastResurgeShow) {
      rh.classList.add("hidden");
      rh.classList.remove("active", "closed", "counting");
      const rt = $("resurgeTimer"); if (rt) { rt.textContent = ""; rt.classList.add("hidden"); }
      H._lastResurgeShow = false;
      H._lastResurgeActive = null;
      H._lastResurgeTimer = "";
    }
  }

  $("hAlive").textContent = M.alive; $("hKills").textContent = me ? me.kills : 0;
  // gas box
  const g = M.gas;
  if (g) {
    const totalStages = M.resurgence && DATA.RESURGENCE_GAS ? DATA.RESURGENCE_GAS.length : GAS_STAGES.length;
    $("gasbox").classList.remove("hidden");
    $("gasK").textContent = g.ph === "wait" ? `Stage ${g.st + 1}/${totalStages} · zone closes in` : g.ph === "shrink" ? `Stage ${g.st + 1}/${totalStages} · gas advancing` : "Final zone";
    $("gasV").textContent = g.ph === "done" ? "—" : fmtTime(g.t);
    $("gasBar").style.width = (g.ph === "done" ? 100 : (1 - g.t / g.dur) * 100) + "%";
  } else $("gasbox").classList.add("hidden");
  if (!me) {
    for (const id of ["vehHud", "downHud", "pitHud", "contractHud", "maskBox", "air", "actbar", "prompt", "scope"]) $(id).classList.add("hidden");
    return;
  }
  // cash + tactical gear badges
  $("cashPill").textContent = "$" + (me.cash || 0);
  const mb = $("maskBox");
  if (me.mask > 0.05) {
    mb.classList.remove("hidden");
    $("maskTxt").textContent = `GAS MASK · ${Math.ceil(me.mask)}s`;
    $("maskBar").style.width = clamp(me.mask / GASMASK_DUR * 100, 0, 100) + "%";
  } else mb.classList.add("hidden");
  const ub = $("uavBadge");
  if (me.uavT > 0.05) { ub.classList.remove("hidden"); ub.textContent = `UAV ${Math.ceil(me.uavT)}s`; } else ub.classList.add("hidden");
  const sb = $("strikeBadge");
  if ((me.airstrikes || 0) > 0) { sb.classList.remove("hidden"); sb.textContent = `[J] AIRSTRIKE ×${me.airstrikes}`; } else sb.classList.add("hidden");
  $("selfRevBadge").classList.toggle("hidden", !me.selfRev);

  // active contract HUD
  const ch = $("contractHud");
  if (me.contract) {
    const c = me.contract;
    ch.classList.remove("hidden");
    $("cKind").textContent = CONTRACTS[c.kind].name;
    $("cTime").textContent = fmtTime(c.t);
    let pct = clamp(c.t / c.dur * 100, 0, 100);
    if (c.kind === "bounty") {
      const tgt = M.players.find((q) => q.id === c.targetId);
      const dist = tgt ? Math.round(Math.hypot(tgt.x - me.x, tgt.z - me.z)) : 0;
      $("cVal").textContent = `Eliminate ${c.targetName}`;
      $("cSub").textContent = `${dist} m away · Reward $${c.reward}`;
    } else if (c.kind === "scavenger") {
      const cr = M.crates[c.crates[c.stage]];
      const dist = cr ? Math.round(Math.hypot(cr.x - me.x, cr.z - me.z)) : 0;
      $("cVal").textContent = `Crate ${c.stage + 1} / ${c.crates.length}`;
      $("cSub").textContent = `${dist} m · Reward $${c.reward}`;
      pct = (c.stage / c.crates.length) * 100;
    } else {
      const dist = Math.round(Math.hypot(c.fx - me.x, c.fz - me.z));
      $("cVal").textContent = c.cap > 0 ? `Uploading ${Math.round(c.cap * 100)}%` : `Secure Uplink (${dist} m)`;
      $("cSub").textContent = `Reveals next safe zone · $${c.reward}`;
      pct = c.cap * 100;
    }
    $("cBar").style.width = pct + "%";
  } else ch.classList.add("hidden");

  // Trios squad HUD (cached DOM string)
  const sq = $("squadHud");
  if (M.squads) {
    const mates = M.players.filter((q) => isAlly(me, q));
    sq.classList.toggle("hidden", !mates.length);
    const sqHtml = mates.map((m) => {
      const cls = m.st === "dead" ? "dead" : m.st === "down" ? "down" : "";
      const tag = m.st === "dead" ? "KIA · BUY BACK" : m.st === "down" ? `DOWN ${Math.ceil(m.downHp)}%` : m.st === "chute" || m.st === "fall" ? "DROPPING" : `${Math.round(Math.hypot(m.x - me.x, m.z - me.z))}m`;
      const hpW = m.st === "dead" ? 0 : m.st === "down" ? Math.round(clamp(m.downHp, 0, 100)) : Math.round(clamp(m.hp, 0, 100));
      const plW = m.st === "dead" ? 0 : Math.round(clamp(armor(m) / 150 * 100, 0, 100));
      return `<div class="sqRow ${cls}"><div class="sqTop"><span>${m.name}</span><span style="color:${m.st === "down" ? "#ff6b6b" : "#7fd0ff"}">${tag}</span></div><div class="sqBars"><i class="sHp"><b style="width:${hpW}%"></b></i><i class="sPl"><b style="width:${plW}%"></b></i></div></div>`;
    }).join("");
    if (sqHtml !== H._lastSquadHtml) { sq.innerHTML = sqHtml; H._lastSquadHtml = sqHtml; }
  } else sq.classList.add("hidden");

  // Vehicle HUD
  const vh = $("vehHud");
  if (me.st === "veh" && me.veh) {
    const v = me.veh;
    vh.classList.remove("hidden");
    const seatN = SEATS[v.kind] && SEATS[v.kind][me.seat] ? SEATS[v.kind][me.seat].n : "Driver";
    const vTxt = VEHICLES[v.kind].name + " · " + seatN;
    if ($("vName").textContent !== vTxt) $("vName").textContent = vTxt;
    const hint = me.seat > 0
      ? `<kbd>E</kbd> Exit · <kbd>F</kbd> Switch seat · <kbd>LMB</kbd> Fire${SEATS[v.kind][me.seat].noAds ? "" : " · <kbd>RMB</kbd> Aim"}`
      : `<kbd>E</kbd> Exit · <kbd>F</kbd>/<kbd>1-${v.occ ? v.occ.length : 1}</kbd> Seat · <kbd>Shift</kbd> Boost · <kbd>Space</kbd> ${v.water ? "Brake" : "Handbrake/Drift"} · <kbd>H</kbd> Horn`;
    if (hint !== H._lastVehHint) { const el = document.querySelector("#vehHud .vHint"); if (el) el.innerHTML = hint; H._lastVehHint = hint; }
    $("vSpd").textContent = Math.round(Math.abs(v.speed) * 3.6);
    const hpPct = clamp(v.hp / v.maxHp * 100, 0, 100);
    const bar = $("vHp"); bar.style.width = hpPct + "%";
    bar.style.background = hpPct > 55 ? "#4ade80" : hpPct > 25 ? "#ffd166" : "#e5484d";
  } else vh.classList.add("hidden");

  // Downed (DBNO) HUD
  const dh = $("downHud");
  if (me.st === "down") {
    dh.classList.remove("hidden");
    $("dBar").style.width = clamp(me.downHp, 0, 100) + "%";
    const dHtml = me.selfRev
      ? (me.revT > 0.05 ? `Self-reviving… <b>${Math.round(me.revT / 3.2 * 100)}%</b>` : `<kbd>Hold E</kbd> Use Self-Revive Kit`)
      : `Bleed-out · Crawl to a squadmate to be revived`;
    if (dHtml !== H._lastDownHtml) { $("dHint").innerHTML = dHtml; H._lastDownHtml = dHtml; }
  } else dh.classList.add("hidden");

  // THE PIT 1v1 HUD
  const phud = $("pitHud");
  if (M.pit && me.st === "pit") {
    phud.classList.remove("hidden");
    const opp = M.players.find((q) => q.id === M.pit.botId);
    if (M.pit.countdown > 0) {
      $("pitTit").textContent = `THE PIT · ${Math.ceil(M.pit.countdown)}`;
      $("pitSub").textContent = `1v1 vs ${opp ? opp.name : "Rival"} · ${WEAPONS[M.pit.wid].name}`;
      $("pitBar").style.width = (1 - M.pit.countdown / 3) * 100 + "%";
    } else if (M.pit.ot) {
      $("pitTit").textContent = `OVERTIME · CAPTURE CENTER RING`;
      $("pitSub").textContent = `Eliminate ${opp ? opp.name : "rival"} or hold the flag · ${fmtTime(Math.max(0, M.pit.dur - M.pit.t))}`;
      $("pitBar").style.width = (M.pit.cap * 100) + "%";
    } else {
      $("pitTit").textContent = `THE PIT · 1v1 SECOND CHANCE`;
      $("pitSub").textContent = `vs ${opp ? opp.name : "Rival"} · ${fmtTime(Math.max(0, M.pit.dur - M.pit.t))}`;
      $("pitBar").style.width = clamp(M.pit.t / 20 * 100, 0, 100) + "%";
    }
  } else phud.classList.add("hidden");

  // vitals
  const pls = document.querySelectorAll("#vitals .plates b"); pls.forEach((b, i) => { b.style.width = (me.pl[i] / PLATE_HP * 100) + "%"; });
  const hpb = document.querySelector("#vitals .hp b"), hpe = document.querySelector("#vitals .hp em"); hpb.style.width = Math.max(0, me.hp) + "%"; hpe.style.width = Math.max(0, me.hp) + "%"; $("hpN").textContent = Math.max(0, Math.ceil(me.hp));
  const inv = me.inv; $("iPlate").textContent = inv.plate; $("iBand").textContent = inv.bandage; $("iMed").textContent = inv.medkit; $("iFrag").textContent = inv.frag; $("iSmoke").textContent = inv.smoke;
  const kStim = $("kStim"); if (kStim) kStim.textContent = inv.stim || 0;
  const iKey = $("iKeycard");
  if (iKey) {
    const kn = inv.keycard || 0;
    iKey.textContent = kn;
    if (iKey.parentElement) iKey.parentElement.style.color = kn > 0 ? "#f59e0b" : "";
  }

  // Tac-Sprint stamina bar & active Perk badge
  const tb = $("tacBar");
  if (tb) {
    let frac = 1;
    if (me.tacStam != null) frac = me.tacMax ? me.tacStam / me.tacMax : (me.tacStam > 1 ? me.tacStam / 100 : me.tacStam);
    else if (me.tac != null) frac = me.tacMax ? me.tac / me.tacMax : (me.tac > 1 ? me.tac / 100 : me.tac);
    else if (me.tacT != null) frac = clamp(me.tacT / (me.perk === "doubletime" ? 6 : 3), 0, 1);
    else if (me.stamina != null) frac = me.stamina > 1 ? me.stamina / 100 : me.stamina;
    frac = clamp(frac, 0, 1);
    tb.style.width = (frac * 100).toFixed(1) + "%";
    const tacActive = !!(me.tacActive || me.tacSprinting || (me.sprint && frac < 0.99 && me.moveSpd > 7.5));
    tb.classList.toggle("active", tacActive);
    tb.classList.toggle("low", !tacActive && frac < 0.25);
  }
  const pb = $("perkBadge");
  if (pb) {
    if (me.perk) {
      const pk = getPerks()[me.perk];
      pb.textContent = pk ? (pk.short || pk.name) : String(me.perk).toUpperCase();
      pb.style.borderLeftColor = pk && pk.col ? pk.col : "var(--gold)";
      pb.style.color = pk && pk.col ? pk.col : "var(--gold)";
      pb.classList.remove("hidden");
    } else pb.classList.add("hidden");
  }

  // weapon (cached DOM strings)
  const w = curWeapon(me);
  if (w) {
    const Wd = WEAPONS[w.id], R = RARITY[w.r];
    $("wName").textContent = Wd.name;
    $("wRar").textContent = R.name + " · " + Wd.cls;
    $("wRar").style.color = R.col;
    const res = M.infAmmo ? "∞" : inv.ammo[Wd.ammo];
    const ammoHtml = `${w.mag}<small>/ ${res}</small>`;
    if (ammoHtml !== H._lastAmmoHtml) { $("wAmmo").innerHTML = ammoHtml; H._lastAmmoHtml = ammoHtml; }
    $("wAmmo").classList.toggle("low", w.mag <= Math.ceil(Wd.mag * 0.25));
  } else {
    $("wName").textContent = inv.slot === 2 ? "Combat knife" : "Unarmed";
    $("wRar").textContent = inv.slot === 2 ? "Melee" : "Find a weapon";
    $("wRar").style.color = "#a9a58f";
    if (H._lastAmmoHtml !== "–") { $("wAmmo").innerHTML = "–"; H._lastAmmoHtml = "–"; }
    $("wAmmo").classList.remove("low");
  }
  const slotsHtml = [0, 1, 2].map((s) => {
    const ww = s < 2 ? inv.w[s] : null;
    const nm = s === 2 ? "Knife" : ww ? WEAPONS[ww.id].name : "Empty";
    return `<div class="${inv.slot === s ? "on" : ""}" style="${ww ? "border-top:2px solid " + RARITY[ww.r].col : ""}">${s + 1} ${nm}</div>`;
  }).join("");
  if (slotsHtml !== H._lastSlotsHtml) {
    $("wSlots").innerHTML = slotsHtml;
    H._lastSlotsHtml = slotsHtml;
  }

  // crosshair spread & scope optics
  const ground = (me.st === "ground" || me.st === "pit" || isGunner(me)) && me.hp > 0;
  const showCross = ground && !view.scoped && !(view.fp && me.adsT > 0.6);
  $("cross").style.display = showCross ? "" : "none";
  if (showCross) {
    const sp = w ? currentSpread(me) : 1.5; const px = Math.tan(sp * Math.PI / 180) / Math.tan(cam.fov * Math.PI / 360) * Hh / 2;
    const gap = clamp(px, 3, 120);
    const cr = $("cross"); cr.querySelector(".t").style.top = (-gap - 9) + "px"; cr.querySelector(".b").style.top = gap + "px"; cr.querySelector(".l").style.left = (-gap - 9) + "px"; cr.querySelector(".r").style.left = gap + "px";
    cr.style.opacity = me.adsT > 0.5 ? 0.55 : 1;
  }
  $("scope").classList.toggle("hidden", !view.scoped);
  if (view.scoped) {
    const sr = $("scopeRange");
    if (sr) {
      let dist = view.range;
      if (dist == null) {
        cam.getWorldDirection(_dir);
        const rh = raycast(M.W, cam.position.x, cam.position.y, cam.position.z, _dir.x, _dir.y, _dir.z, 800);
        let best = rh ? rh.t : 800;
        for (const q of M.players) {
          if (q === me || q.st === "dead" || q.st === "plane") continue;
          const cx = q.x - cam.position.x, cy = q.y + 1.1 - cam.position.y, cz = q.z - cam.position.z;
          const t = cx * _dir.x + cy * _dir.y + cz * _dir.z;
          if (t < 0 || t > best) continue;
          const px = cam.position.x + _dir.x * t - q.x, py = cam.position.y + _dir.y * t - q.y - 1.0, pz = cam.position.z + _dir.z * t - q.z;
          if (px * px + pz * pz < 0.25 && Math.abs(py) < 1.0) best = t;
        }
        dist = best < 799 ? best : null;
      }
      sr.textContent = dist != null ? Math.round(dist) + " m" : "-- m";
    }
    const ss = $("scopeSteady");
    if (ss) {
      const isSteady = !!(me.steady || (me.steadyT > 0) || view.steady);
      ss.classList.toggle("on", isSteady);
      if (isSteady) {
        const rem = me.steadyT > 0 ? ` (${me.steadyT.toFixed(1)}s)` : "";
        ss.textContent = `STEADY AIM${rem}`;
      } else if (me.steadyCd > 0) {
        ss.textContent = `RECOVERING (${Math.ceil(me.steadyCd)}s)`;
      } else {
        ss.textContent = "[SHIFT] STEADY";
      }
    }
  }

  // interaction prompt (supports both { k: ... } and legacy { item, drop, ... } shapes)
  const b = me.st === "ground" && me.hp > 0 ? bestInteract(M, me) : null, pr = $("prompt");
  if (b) {
    let t;
    if (b.k === "revive" || b.revive) {
      const rv = b.p || b.revive;
      t = `<kbd>Hold E</kbd> Revive <span style="color:#7fd0ff">${rv.name}</span> ${rv.revT > 0.05 ? `(${Math.round(rv.revT / 3 * 100)}%)` : ""}`;
    } else if (b.k === "zipline" || b.zipline) {
      const z = b.z || b.zipline || {};
      const dir = b.dir != null ? b.dir : 1;
      const lbl = z.label ? ` · <span style="color:#38bdf8">${z.label}</span>` : "";
      t = `<kbd>E</kbd> Ride Zipline (${dir > 0 ? "UP" : "DOWN"})${lbl}`;
    } else if (b.k === "loadout" || b.k === "drop" || b.drop) {
      t = `<kbd>E</kbd> Claim <span style="color:#ffb52e">Custom Loadout Drop</span>`;
    } else if (b.k === "buy" || b.buy) {
      const bs = b.buy || b.bs;
      t = `<kbd>E</kbd> Open <span style="color:#4ade80">Buy Station</span> · ${bs.name || bs.poi || ""}`;
    } else if (b.k === "contract" || b.contract) {
      const ct = b.contract || b.ct;
      t = `<kbd>E</kbd> Accept <span style="color:#ffd166">${CONTRACTS[ct.kind].name}</span> ($${CONTRACTS[ct.kind].reward})`;
    } else if (b.k === "veh" || b.veh) {
      const v = b.veh || b.v;
      const drv = v.occ ? v.occ[0] == null : !v.driver;
      t = `<kbd>E</kbd> ${drv ? "Drive" : "Ride in"} <span style="color:#ff7a45">${VEHICLES[v.kind].name}</span>`;
    } else if (b.k === "vault" || b.vault) {
      const v = b.vault || b.v;
      const vName = (v && v.name) ? v.name : "Vault";
      const hasKey = !!(me.inv && (me.inv.keycard || 0) > 0);
      t = hasKey
        ? `<kbd>Press E</kbd> · Breach <span style="color:#f59e0b">${esc(vName)}</span> (Keycard)`
        : `<span style="color:#f87171">Locked · Need Vault Keycard</span>`;
    } else if (b.k === "crate" || b.crate) {
      t = `<kbd>E</kbd> Open supply crate`;
    } else {
      const it = b.it || b.item;
      if (it && it.k === "weapon") {
        const Wd = WEAPONS[it.w], R = RARITY[it.r || 0];
        const cw = curWeapon(me);
        let diffHtml = "";
        if (cw && WEAPONS[cw.id]) {
          const cWd = WEAPONS[cw.id], cR = RARITY[cw.r || 0];
          const diff = Math.round(Wd.dmg * R.dmg - cWd.dmg * cR.dmg);
          if (diff > 0) diffHtml = `<span class="wdiff" style="color:#4ade80">▲ +${diff}</span>`;
          else if (diff < 0) diffHtml = `<span class="wdiff" style="color:#ef4444">▼ ${diff}</span>`;
          else diffHtml = `<span class="wdiff" style="color:var(--dim)">= 0</span>`;
        }
        t = `<kbd>E</kbd> ${Wd.name} <span class="r" style="color:${R.col}">${R.name}</span><span class="wcls">${Wd.cls}</span>${diffHtml}`;
      } else if (it && it.k === "ammo") t = `${AMMO[it.a].name} ×${it.n}`;
      else if (it && it.k === "cash") t = `<span style="color:#4ade80">$${it.n} Cash</span>`;
      else if (it) t = `${ITEMS[it.k]?.name || it.k}${it.n > 1 ? " ×" + it.n : ""}`;
    }
    if (t) {
      if (t !== H._lastPromptHtml) { pr.innerHTML = t; H._lastPromptHtml = t; }
      pr.classList.remove("hidden");
    } else pr.classList.add("hidden");
  } else pr.classList.add("hidden");

  // action bar
  const ab = $("actbar");
  if (me.act) {
    ab.classList.remove("hidden");
    $("actName").textContent = { reload: "Reloading", plate: "Armour plate", bandage: "Bandaging", medkit: "Med kit", stim: "Stim shot", revive: "Reviving", selfrev: "Self-reviving" }[me.act.k] || String(me.act.k).toUpperCase();
    $("actFill").style.width = (me.act.t / me.act.dur * 100) + "%";
  } else ab.classList.add("hidden");

  // air
  const air = $("air");
  if (me.st === "plane" || me.st === "fall" || me.st === "chute") {
    air.classList.remove("hidden");
    const alt = Math.max(0, Math.round(me.y - Math.max(0, terrainH(H.W, me.x, me.z))));
    $("airAlt").textContent = me.st === "plane" ? "TRANSPORT" : alt + " m";
    const airHtml = me.st === "plane" ? (M.plane.s > 140 ? "<kbd>Space</kbd> Jump · <kbd>M</kbd> map" : "Ramp opening…") : me.st === "fall" ? `<kbd>W</kbd> dive · <kbd>Shift</kbd> full dive · <kbd>Space</kbd> parachute · ${Math.round(Math.hypot(me.vx, me.vy, me.vz) * 3.6)} km/h` : "<kbd>W</kbd>/<kbd>S</kbd> glide · <kbd>Space</kbd> cut chute";
    if (airHtml !== H._lastAirHtml) { $("airHint").innerHTML = airHtml; H._lastAirHtml = airHtml; }
  } else air.classList.add("hidden");

  // compass
  const deg = ((-yawDeg(view.yaw)) % 360 + 360) % 360;
  $("compassStrip").style.transform = `translateX(${-((deg + 360) * 4) + $("compass").clientWidth / 2}px)`;
  $("compassDeg").textContent = Math.round(deg);
  let mk = "";
  for (const p of H.pings) {
    const st = pingStyle(p);
    const a = Math.round((Math.atan2(p.x - me.x, -(p.z - me.z)) * 180 / Math.PI + 360) % 360);
    for (const off of [0, 360, -360]) mk += `<b class="mk" style="left:${(a + off + 360) * 4}px;background:${st.col}"></b>`;
  }
  if (g) {
    const a = Math.round((Math.atan2(g.nx - me.x, -(g.nz - me.z)) * 180 / Math.PI + 360) % 360);
    for (const off of [0, 360, -360]) mk += `<b class="mk" style="left:${(a + off + 360) * 4}px;background:#fff"></b>`;
  }
  if (me.contract) {
    let tx = null, tz = null, col = "#ffd166";
    if (me.contract.kind === "bounty") { const tgt = M.players.find((q) => q.id === me.contract.targetId); if (tgt) { tx = tgt.x; tz = tgt.z; } }
    else if (me.contract.kind === "scavenger") { const cr = M.crates[me.contract.crates[me.contract.stage]]; if (cr) { tx = cr.x; tz = cr.z; col = "#fb923c"; } }
    else if (me.contract.kind === "recon") { tx = me.contract.fx; tz = me.contract.fz; col = "#38bdf8"; }
    if (tx != null) {
      const a = Math.round((Math.atan2(tx - me.x, -(tz - me.z)) * 180 / Math.PI + 360) % 360);
      for (const off of [0, 360, -360]) mk += `<b class="mk" style="left:${(a + off + 360) * 4}px;background:${col}"></b>`;
    }
  }
  const cm = $("compassMarks");
  if (cm && mk !== H._lastCompassHtml) { cm.innerHTML = mk; H._lastCompassHtml = mk; }

  // live-refresh #inventory while open
  const invEl = $("inventory");
  if (invEl && !invEl.classList.contains("hidden")) {
    H._lastInvT = (H._lastInvT || 0) + dt;
    if (H._lastInvT >= 0.2) {
      H._lastInvT = 0;
      fillInventory(me);
    }
  } else {
    H._lastInvT = 1;
  }
}
const yawDeg = (y) => y * 180 / Math.PI;

export function fillBuyMenu(M, me, onBuy, msg) {
  if (!me) return;
  $("buyCash").textContent = "$" + (me.cash || 0);
  if (msg != null) $("buyMsg").textContent = msg;
  const bm = $("buymenu");
  if (bm) bm.classList.toggle("fireSaleOn", !!(M && M.fireSaleT > 0));
  const squadsOn = !!(M && M.squads);
  const hasDeadAlly = squadsOn && M.players.some((q) => q !== me && isAlly(me, q) && q.st === "dead");
  const list = $("buyList");
  list.innerHTML = "";
  BUY_ITEMS.forEach((bi, idx) => {
    if (bi.squadOnly && !squadsOn) return;
    const btn = document.createElement("button");
    btn.className = "bItem";
    const cost = typeof Sim.effectiveBuyCost === "function" ? Sim.effectiveBuyCost(M, bi) : bi.cost;
    const discounted = cost < bi.cost;
    let statusTag = "";
    let extraDesc = "";
    if (bi.id === "plates" && me.inv.plate >= ITEMS.plate.max) statusTag = "MAXED";
    else if (bi.id === "gasmask" && me.mask >= GASMASK_DUR - 0.5) statusTag = "MAXED";
    else if (bi.id === "selfrev" && me.selfRev) statusTag = "OWNED";
    else if (bi.id === "buyback" && !hasDeadAlly) extraDesc = " (no eliminated squadmate)";
    const blocked = (me.cash || 0) < cost || !!statusTag || (bi.id === "buyback" && !hasDeadAlly);
    btn.disabled = blocked;
    const tags = [];
    if (statusTag) tags.push(`<span class="bTag">${statusTag}</span>`);
    if (discounted) tags.push(`<span class="bTag fireSale">FIRE SALE</span>`);
    const origHtml = discounted ? `<s class="origCost">$${bi.cost}</s>` : "";
    const costHtml = cost <= 0 ? `<span class="cost free">$0 FREE</span>` : `<span class="cost">$${cost}</span>`;
    btn.innerHTML = `<span><kbd>${bi.key || idx + 1}</kbd> ${bi.name}<small>${bi.desc}${extraDesc}</small></span><span class="costWrap">${tags.join("")}${origHtml}${costHtml}</span>`;
    btn.onclick = () => { if (onBuy) onBuy(bi.id); };
    list.appendChild(btn);
  });
}

export function renderBuyMenu(M, me, onBuy, msg) {
  return fillBuyMenu(M, me, onBuy, msg);
}

export function fillInventory(me) {
  if (!me) return;
  const inv = me.inv; const cells = [];
  const perks = getPerks();
  const perkName = me.perk ? (perks[me.perk]?.name || me.perk) : "None";
  for (let s = 0; s < 2; s++) { const w = inv.w[s]; cells.push(w ? `<div class="cell" style="border-left-color:${RARITY[w.r].col}">Slot ${s + 1} · <span style="color:${RARITY[w.r].col}">${RARITY[w.r].name}</span><b>${WEAPONS[w.id].name}</b>${WEAPONS[w.id].cls} · ${w.mag}/${WEAPONS[w.id].mag} · ${AMMO[WEAPONS[w.id].ammo].name}</div>` : `<div class="cell">Slot ${s + 1}<b>Empty</b>&nbsp;</div>`); }
  for (const a in AMMO) cells.push(`<div class="cell" style="border-left-color:${AMMO[a].col}">${AMMO[a].name}<b>${inv.ammo[a]} / ${AMMO[a].max}</b></div>`);
  cells.push(`<div class="cell" style="border-left-color:#4ade80">Cash &amp; Killstreaks<b>$${me.cash || 0}</b>Airstrikes: ${me.airstrikes || 0} · UAV: ${me.uavT > 0 ? Math.ceil(me.uavT) + "s" : "—"}</div>`);
  cells.push(`<div class="cell" style="border-left-color:#7fd0ff">Tactical Gear &amp; Perk<b>${me.mask > 0 ? Math.ceil(me.mask) + "s Gas Mask" : "No Gas Mask"}</b>Self-Revive: ${me.selfRev ? "Equipped" : "None"} · Perk: ${perkName} · Keycards: ${inv.keycard || 0}</div>`);
  cells.push(`<div class="cell" style="border-left-color:#7fd0ff">Armour plates (carried)<b>${inv.plate} / ${ITEMS.plate.max}</b>Equipped: ${me.pl.filter((v) => v > 0).length} / 3</div>`);
  cells.push(`<div class="cell" style="border-left-color:#ff6b6b">Medical &amp; Throwables<b>${inv.bandage} band · ${inv.medkit} med · ${inv.stim || 0} stim · ${inv.frag} frag · ${inv.smoke} smoke</b></div>`);
  if (inv.pickle) cells.push(`<div class="cell" style="border-left-color:#ffd166">Golden pickle<b>${inv.pickle}</b>Someone at head office has a sense of humour.</div>`);
  const html = cells.join("");
  if (html !== H._lastInvHtml) {
    $("invGrid").innerHTML = html;
    H._lastInvHtml = html;
  }
}

