// DILLY MOTORSPORT - AI drivers (no DOM / three.js).
//
// * Racing line: per (track, series) minimum-curvature line found by multi-resolution elastic-band smoothing of
//   lateral offsets inside the usable road width (kerbs partially usable).
// * Speed profile: grip-limited corner speeds (banking, vertical curvature, downforce + tyre load sensitivity),
//   then backward (braking) / forward (traction + power) passes with friction-circle coupling. Profiles are cached
//   per (track, series, pace level), so 20-30 cars share a handful of arrays.
// * Driver: pure-pursuit steering on the line (+ offset chosen by racecraft) with slide correction, speed control
//   on the profile, the same physics inputs as the player (steer / throttle / brake with ABS + TC assists).
// * Racecraft (staggered, ~10 Hz per car): follow / overtake / side-by-side lateral spacing / drafting lines /
//   wreck avoidance / spin recovery / pit stop + caution + formation modes driven by race.js.

import { clamp, lerp, sat, smoothstep, mulberry32, DEG } from "./util.js?v=20261211164850";
import { wrapS, dS, inRange, pitLaneLat, sampleArr } from "./tracks.js?v=20261211164850";
import { SERIES, gearRatios } from "./physics.js?v=20261211164850";

const G = 9.81, RHO = 1.225;

// ---------------------------------------------------------------------------------------------
// racing line
// ---------------------------------------------------------------------------------------------
const _lines = new Map();
export function racingLine(T, series) {
  const key = T.id + ":" + (series === "pace" ? "stock" : series);
  if (_lines.has(key)) return _lines.get(key);
  const sp = SERIES[series] || SERIES.formula;
  const n = T.n;
  const lo = new Float64Array(n), hi = new Float64Array(n);
  const marg = sp.hw + (T.kind === "street" ? 0.75 : 0.55);
  for (let i = 0; i < n; i++) {
    lo[i] = -T.wl[i] - T.kL[i] * 0.55 + marg;
    hi[i] = T.wr[i] + T.kR[i] * 0.55 - marg;
    if (T.kind === "oval") { lo[i] = -T.wl[i] + marg + 0.3; hi[i] = T.wr[i] - marg - 0.6; }
  }
  const lat = new Float64Array(n);
  const X = T.x, Z = T.z, RX = T.rx, RZ = T.rz;
  // multi-resolution elastic band: move each point toward the midpoint of its neighbours at stride k
  const strides = [48, 32, 20, 12, 8, 5, 3, 2, 1];
  for (const k of strides) {
    const iters = k >= 12 ? 60 : 120;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < n; i++) {
        const a = (i - k + n) % n, b = (i + k) % n;
        const px = (X[a] + RX[a] * lat[a] + X[b] + RX[b] * lat[b]) * 0.5;
        const pz = (Z[a] + RZ[a] * lat[a] + Z[b] + RZ[b] * lat[b]) * 0.5;
        const want = (px - X[i]) * RX[i] + (pz - Z[i]) * RZ[i];
        let v = lat[i] + (want - lat[i]) * 0.6;
        if (v < lo[i]) v = lo[i]; else if (v > hi[i]) v = hi[i];
        lat[i] = v;
      }
    }
  }
  // ovals: stock cars run a lane a little up from the bottom; keep the line from hugging the apron edge
  if (T.kind === "oval") {
    for (let i = 0; i < n; i++) lat[i] = lerp(lat[i], -T.wl[i] * 0.35, 0.35);
  }
  const L = { key, n, lat: Float32Array.from(lat), lo: Float32Array.from(lo), hi: Float32Array.from(hi), x: new Float32Array(n), z: new Float32Array(n), kap: new Float32Array(n), segLen: new Float32Array(n) };
  for (let i = 0; i < n; i++) { L.x[i] = X[i] + RX[i] * lat[i]; L.z[i] = Z[i] + RZ[i] * lat[i]; }
  // curvature of the line (signed, left positive) using a 3-sample chord
  const kk = 3;
  for (let i = 0; i < n; i++) {
    const a = (i - kk + n) % n, b = (i + kk) % n;
    const ax = L.x[i] - L.x[a], az = L.z[i] - L.z[a], bx = L.x[b] - L.x[i], bz = L.z[b] - L.z[i];
    const cr = ax * bz - az * bx; // >0 => turning right in this x/z orientation? (checked against T.kappa sign below)
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), lc = Math.hypot(L.x[b] - L.x[a], L.z[b] - L.z[a]);
    L.kap[i] = (2 * cr) / Math.max(1e-6, la * lb * lc);
    const j = (i + 1) % n;
    L.segLen[i] = Math.hypot(L.x[j] - L.x[i], L.z[j] - L.z[i]);
  }
  // align the sign with the track's curvature convention (left positive)
  let dot = 0;
  for (let i = 0; i < n; i++) dot += L.kap[i] * T.kappa[i];
  if (dot < 0) for (let i = 0; i < n; i++) L.kap[i] = -L.kap[i];
  // light smoothing of curvature
  const tmp = Float32Array.from(L.kap);
  for (let i = 0; i < n; i++) L.kap[i] = (tmp[(i - 2 + n) % n] + tmp[(i - 1 + n) % n] * 2 + tmp[i] * 3 + tmp[(i + 1) % n] * 2 + tmp[(i + 2) % n]) / 9;
  _lines.set(key, L);
  return L;
}

// ---------------------------------------------------------------------------------------------
// speed profile
// ---------------------------------------------------------------------------------------------
function torqueCurve(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) if (x <= curve[i][0]) { const a = curve[i - 1], b = curve[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
  return curve[curve.length - 1][1];
}

export function perfModel(series, T, opts = {}) {
  const sp = SERIES[series] || SERIES.formula;
  const gearF = opts.gearFactor ?? 1, powerMult = opts.powerMult ?? 1;
  const ratios = gearRatios(sp, gearF);
  const m = sp.mass + (opts.fuel ?? sp.fuelMax * 0.4);
  const en = sp.engine;
  const drive = (v) => {
    let best = 0;
    for (const r of ratios) {
      let rpm = (v / sp.Rr) * r * 30 / Math.PI;
      if (rpm > en.maxRpm) continue;
      rpm = Math.max(rpm, en.launch);
      const F = en.Tpeak * torqueCurve(en.curve, rpm / en.maxRpm) * powerMult * r * sp.eff / sp.Rr;
      if (F > best) best = F;
    }
    return best;
  };
  return { sp, m, drive, ratios };
}

const _profiles = new Map();
// pace: 0.85..1.0 grip usage; returns Float32Array speed per track sample (m/s)
export function speedProfile(T, series, pace = 1, opts = {}) {
  const pq = Math.round(pace * 200) / 200;
  const key = `${T.id}:${series}:${pq}:${opts.gearFactor ?? 1}:${opts.powerMult ?? 1}`;
  if (_profiles.has(key)) return _profiles.get(key);
  const L = racingLine(T, series);
  const P = perfModel(series, T, opts);
  const sp = P.sp, ty = sp.tyre, ae = sp.aero, m = P.m;
  const n = T.n;
  const gripK = (opts.gripK ?? (series === "formula" ? 0.9 : (T.kind === "oval" ? 0.9 : 0.83))) * pq;
  // vertical curvature (y'' along s), with a wider stencil
  const kv = new Float32Array(n);
  const kk = 6;
  for (let i = 0; i < n; i++) {
    const a = (i - kk + n) % n, b = (i + kk) % n;
    kv[i] = (T.y[b] - 2 * T.y[i] + T.y[a]) / ((kk * T.ds) ** 2);
  }
  const muAt = (v, normalAcc) => {
    const Fz = m * normalAcc / 4;
    const lf = clamp(1 - ty.loadSens * (Fz / ty.Fz0 - 1), 0.62, 1.12);
    return ty.mu * lf * gripK;
  };
  const ClAeff = (v) => { let c = ae.ClA; if (ae.ge) { const u = clamp(v / 85, 0, 1); c *= 1 + ae.ge * u * u; } return c; };
  const latInfo = (i, v) => {
    const k = Math.abs(L.kap[i]);
    const th = T.bank[i] * Math.sign(L.kap[i] || 1);
    const ct = Math.cos(th), st = Math.sin(th);
    const DF = 0.5 * RHO * ClAeff(v) * v * v;
    const normal = G * ct + v * v * k * st + v * v * kv[i] + DF / m;
    const need = v * v * k * ct - G * st;
    const mu = muAt(v, Math.max(0.5, normal));
    return { need: Math.max(0, need), cap: mu * Math.max(0, normal), normal, mu };
  };
  const vmax = new Float32Array(n);
  const vTop = 125;
  for (let i = 0; i < n; i++) {
    let lo = 3, hi = vTop;
    if (latInfo(i, hi).need <= latInfo(i, hi).cap) { vmax[i] = hi; continue; }
    for (let it = 0; it < 22; it++) {
      const mid = (lo + hi) / 2, li = latInfo(i, mid);
      if (li.need <= li.cap) lo = mid; else hi = mid;
    }
    vmax[i] = lo;
  }
  const v = Float32Array.from(vmax);
  const vb = Float32Array.from(vmax); // braking envelope only (what the AI targets: flat out unless it must slow)
  const rr = 0.013;
  const fric = (i, vv) => { const li = latInfo(i, vv); const u = li.cap > 0 ? clamp(li.need / li.cap, 0, 1) : 1; return { li, k: Math.sqrt(Math.max(0, 1 - u * u)) }; };
  for (let pass = 0; pass < 3; pass++) {
    // backward (braking)
    for (let kq = 0; kq < n; kq++) {
      const i = (n - 1 - kq + n * 4) % n, j = (i + 1) % n;
      const vj = v[j];
      const { li, k } = fric(j, vj);
      const drag = 0.5 * RHO * ae.CdA * vj * vj / m;
      const dec = li.mu * li.normal * 0.94 * Math.max(0.04, k) + drag + G * (T.grade[j] || 0) + rr * G;
      const lim = Math.sqrt(vj * vj + 2 * L.segLen[i] * Math.max(0.5, dec));
      if (v[i] > lim) v[i] = lim;
      if (pass === 0) {
        const wj = vb[j], f2 = fric(j, wj);
        const dec2 = f2.li.mu * f2.li.normal * 0.94 * Math.max(0.04, f2.k) + 0.5 * RHO * ae.CdA * wj * wj / m + G * (T.grade[j] || 0) + rr * G;
        const lim2 = Math.sqrt(wj * wj + 2 * L.segLen[i] * Math.max(0.5, dec2));
        if (vb[i] > lim2) vb[i] = lim2;
      }
    }
    // forward (traction / power)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const vi = v[i];
      const { li, k } = fric(i, vi);
      const drag = 0.5 * RHO * ae.CdA * vi * vi;
      const trac = li.mu * li.normal * m * (1 - sp.wf) * 1.05; // rear-driven
      const F = Math.min(P.drive(Math.max(vi, 1)), trac * Math.max(0.08, k));
      const acc = (F - drag) / m - G * (T.grade[i] || 0) - rr * G;
      const lim = Math.sqrt(Math.max(0, vi * vi + 2 * L.segLen[i] * Math.max(acc, -2)));
      if (v[j] > lim) v[j] = Math.max(lim, 1);
    }
  }
  // estimated lap time
  let t = 0;
  for (let i = 0; i < n; i++) t += L.segLen[i] / Math.max(1, (v[i] + v[(i + 1) % n]) / 2);
  // second sweep of the braking envelope (wrap-around)
  for (let kq = 0; kq < n; kq++) {
    const i = (n - 1 - kq + n * 4) % n, j = (i + 1) % n;
    const wj = vb[j], f2 = fric(j, wj);
    const dec2 = f2.li.mu * f2.li.normal * 0.94 * Math.max(0.04, f2.k) + 0.5 * RHO * ae.CdA * wj * wj / m + G * (T.grade[j] || 0) + rr * G;
    const lim2 = Math.sqrt(wj * wj + 2 * L.segLen[i] * Math.max(0.5, dec2));
    if (vb[i] > lim2) vb[i] = lim2;
  }
  for (let i = 0; i < n; i++) vb[i] = Math.min(vb[i], 140);
  const prof = { v, vb, vmax, lapEst: t, key };
  _profiles.set(key, prof);
  return prof;
}

// ---------------------------------------------------------------------------------------------
// driver
// ---------------------------------------------------------------------------------------------
export const DIFFICULTY = {
  rookie: { pace: 0.9, spread: 0.02, aggr: 0.3, mistakes: 1.6 },
  pro: { pace: 0.95, spread: 0.018, aggr: 0.55, mistakes: 1.0 },
  legend: { pace: 0.985, spread: 0.012, aggr: 0.75, mistakes: 0.5 }
};

export function makeDriverAI(car, T, opts = {}) {
  const rnd = mulberry32((opts.seed ?? 1) * 7919 + (car.id | 0) * 104729);
  const diff = DIFFICULTY[opts.difficulty] || DIFFICULTY.pro;
  const skill = opts.skill ?? rnd();
  const pace = clamp(diff.pace + (skill - 0.5) * 2 * diff.spread, 0.82, 1.0);
  const ai = {
    skill, pace, basePace: pace,
    aggr: clamp(diff.aggr + (rnd() - 0.5) * 0.4, 0.05, 1),
    consistency: clamp(0.6 + rnd() * 0.4, 0, 1),
    reaction: 0.12 + rnd() * 0.22 * (1.4 - skill * 0.6),
    mistakes: diff.mistakes,
    rnd, line: racingLine(T, car.series), prof: null,
    offset: 0, offsetT: 0, offRate: 3.0, latT: 0, vCap: 1e9, mode: "race",
    thinkT: rnd() * 0.1, think: 0.1, passSide: 0, passT: 0, followGap: 0,
    stuckT: 0, recoverT: 0, revT: 0, noise: 0, noiseT: 0,
    pitPlan: false, pitBox: null, pitState: null, lane: null,
    target: null, ahead: null, aheadGap: 1e9, sideL: null, sideR: null,
    lastS: 0, wrongWayT: 0, lapPace: 1,
    gripOpt: { gearFactor: car.gearFactor, powerMult: car.powerMult }
  };
  ai.prof = speedProfile(T, car.series, pace, ai.gripOpt);
  car.ai = ai;
  car.assist.abs = true; car.assist.tc = true; car.assist.autoGear = true; car.assist.stability = false; car.assist.steerAssist = false;
  car.tcMargin = 0.86; car.allowRev = false;
  return ai;
}

// small helper: x/z of track coords without the full profile
function pointAt(T, s, lat, out) {
  s = ((s % T.L) + T.L) % T.L;
  const f = s / T.ds, i = Math.floor(f) % T.n, j = (i + 1) % T.n, t = f - Math.floor(f);
  out.x = T.x[i] + (T.x[j] - T.x[i]) * t + (T.rx[i] + (T.rx[j] - T.rx[i]) * t) * lat;
  out.z = T.z[i] + (T.z[j] - T.z[i]) * t + (T.rz[i] + (T.rz[j] - T.rz[i]) * t) * lat;
  return out;
}
const _p = { x: 0, z: 0 };

export function lineLat(L, T, s) { return sampleArr(T, L.lat, s); }
export function profV(prof, T, s) { return sampleArr(T, prof.v, s); }

// usable lateral bounds at s for a car of half-width hw
function bounds(T, s, hw) {
  s = ((s % T.L) + T.L) % T.L;
  const i = Math.floor(s / T.ds) % T.n;
  return [-T.wl[i] - T.kL[i] * 0.4 + hw + 0.3, T.wr[i] + T.kR[i] * 0.4 - hw - 0.3];
}

// ---------------------------------------------------------------------------------------------
// per physics step: produce inputs
// ctx: { T, cars (sorted by s), race (phase, flag, paceCar, ...), dt }
// ---------------------------------------------------------------------------------------------
export function aiDrive(car, ctx, dt) {
  const ai = car.ai, T = ctx.T, sp = car.spec, inp = car.input;
  if (car.retired || car.hidden) { inp.throttle = 0; inp.brake = 1; inp.steer = 0; return; }
  const v = Math.max(0, car.vf || 0);
  ai.thinkT -= dt;
  if (ai.thinkT <= 0) { ai.thinkT += ai.think; think(car, ctx); }

  // --- lateral target
  const Ld = clamp(4.5 + v * 0.3, 6, 42);
  const sT = car.s + Ld;
  ai.offset += clamp(ai.offsetT - ai.offset, -ai.offRate * dt, ai.offRate * dt);
  let latT;
  if (ai.latOverride != null) latT = ai.latOverride(sT);
  else latT = lineLat(ai.line, T, sT) + ai.offset + ai.noise;
  // side-by-side clamps
  const [bl, br] = bounds(T, sT, sp.hw);
  if (ai.minLat != null) latT = Math.max(latT, ai.minLat);
  if (ai.maxLat != null) latT = Math.min(latT, ai.maxLat);
  if (!ai.inPitPath) latT = clamp(latT, bl, br);
  ai.latT = latT;
  pointAt(T, sT, latT, _p);
  const dx = _p.x - car.x, dz = _p.z - car.z;
  const lx = dx * car.fx + dz * car.fz, ly = dx * car.rx + dz * car.rz;
  const d2 = lx * lx + ly * ly;
  let delta = Math.atan(sp.wb * 2 * ly / Math.max(d2, 1));
  // reverse / recovery steering handled by think(); slide correction
  // keep the front tyres near their peak slip angle: travel direction of the front axle +- peak slip
  if (car.speed > 6) {
    const a = sp.wb * (1 - sp.wf);
    const gam = Math.atan2((car.vr || 0) - car.yawRate * a, Math.max(v, 1));
    const pk = sp.tyre.aPk * 1.05;
    delta = clamp(delta, gam - pk, gam + pk);
  }
  const beta = Math.atan2(car.vr || 0, Math.max(Math.abs(car.vf || 0), 1));
  let steer = clamp(delta / sp.maxSteer, -1, 1);

  // --- speed target
  const look = Math.max(0, v * 0.12);
  let vT = sampleArr(T, ai.prof.vb || ai.prof.v, car.s + look + 2) * ai.lapPace;
  // tighter line when offset to the inside / outside of a corner
  const kap = Math.abs(sampleArr(T, ai.line.kap, car.s + look + 6));
  if (kap > 0.002) vT *= clamp(1 - Math.abs(ai.offset) * kap * 0.45, 0.86, 1);
  vT = Math.min(vT, ai.vCap, ai.vMax ?? 1e9);
  if (ai.mode === "pit" || ai.mode === "pitExit") vT = Math.min(vT, ai.pitV ?? vT);
  // --- pedals
  let thr = 0, brk = 0;
  const err = vT - v;
  if (err > 0.6) thr = clamp(0.55 + err * 0.4, 0, 1);
  else if (err > -0.4) thr = clamp(0.35 + err * 0.5, 0, 0.8);
  else { thr = 0; brk = clamp(-err * 0.16 + 0.05, 0, 1); }
  // throttle discipline: back out of it when the rear is stepping out
  if (car.speed > 8) {
    // rear tyres past their peak (normalised combined slip > 1) or the car yawing away -> lift
    const rs = Math.max(car._sMag[2], car._sMag[3]);
    const rLim = sp.stockish ? 0.9 : 1.0;
    if (rs > rLim) thr *= clamp(1 - (rs - rLim) * 2.5, 0, 1);
    const ab = Math.abs(beta), bLim = sp.stockish ? 0.1 : 0.14;
    if (ab > bLim) thr *= clamp(1 - (ab - bLim) * 6, 0, 1);
    // brake stability: trail off the brake when the rear (or the whole car) is past the limit
    if (brk > 0) {
      if (rs > 0.92) brk *= clamp(1 - (rs - 0.92) * 3.5, 0.15, 1);
      if (ab > 0.07) brk *= clamp(1 - (ab - 0.07) * 8, 0.1, 1);
      // squeeze the pedal on progressively (no stab while loaded up laterally)
      const ay = Math.abs(car.ayF || 0), ayMax = 9.81 * sp.tyre.mu * 1.4 + 0.002 * v * v * (sp.aero.ClA || 0);
      const lu = clamp(ay / ayMax, 0, 1);
      brk = Math.min(brk, (ai.brkPrev || 0) + dt * (9 - 6 * lu));
      brk *= 1 - 0.35 * lu * lu;
    }
  }
  ai.brkPrev = brk;
  if (ai.mode === "grid") { thr = 0; brk = 1; }
  if (ai.mode === "launch") {
    // launch: full throttle (TC handles wheelspin) until launchT runs out, then race
    ai.launchT = (ai.launchT ?? 1) - dt;
    if (ai.launchT > 0.6 - ai.reaction * 0.5 && car.speed < 1) { thr = 0.5; brk = 0; }
    else { thr = 1; brk = 0; }
    if (ai.vCap < v + 1.5) { thr = 0.2; brk = ai.vCap < v ? 0.4 : 0; }
    if (ai.launchT <= -0.6) ai.mode = "race";
  }
  if (ai.mode === "parked") { thr = 0; brk = 1; steer = 0; }
  // recovery: reversing out of a wall
  if (ai.revT > 0) {
    // reverse out (auto box: holding the brake at a standstill engages R, then the brake pedal reverses)
    ai.revT -= dt;
    car.allowRev = true;
    inp.throttle = 0; inp.brake = car.gear === -1 ? 0.6 : 1;
    inp.steer = -steer;
    return;
  }
  car.allowRev = false;
  inp.steer = steer;
  inp.throttle = thr;
  inp.brake = brk;
  car.limiter = !!ai.limiter;
  // overtake boost: AI uses it whenever available in a zone
  inp.boost = !!car.boostAvail;
}

// ---------------------------------------------------------------------------------------------
// racecraft (staggered)
// ---------------------------------------------------------------------------------------------
function think(car, ctx) {
  const ai = car.ai, T = ctx.T, sp = car.spec, R = ctx.race;
  const v = Math.max(0, car.vf || 0);
  ai.vCap = 1e9; ai.minLat = null; ai.maxLat = null; ai.limiter = false;
  if (ai.mode === "parked" || ai.mode === "grid") return;
  // consistency noise (random walk on lateral offset + pace)
  ai.noiseT -= ai.think;
  if (ai.noiseT <= 0) {
    ai.noiseT = 1.5 + ai.rnd() * 2.5;
    ai.noiseTarget = (ai.rnd() - 0.5) * 0.5 * (1.2 - ai.consistency) * ai.mistakes;
    ai.lapPace = 1 - ai.rnd() * 0.012 * (1.3 - ai.consistency) * ai.mistakes;
  }
  ai.noise += clamp((ai.noiseTarget || 0) - ai.noise, -0.05, 0.05);

  // ---- neighbours
  const list = ctx.sorted;
  const idx = list.indexOf(car);
  let ahead = null, aheadGap = 1e9;
  ai.aheadSlow = false;
  ai.sideL = null; ai.sideR = null;
  const myLat = car.lat;
  const latNow = lineLat(ai.line, T, car.s) + ai.offset;
  let obstacle = null, obstGap = 1e9;
  const n = list.length;
  const carW = sp.hw * 2;
  for (let k = 1; k < n && idx >= 0; k++) {
    const o = list[(idx + k) % n];
    if (o === car || o.hidden) continue;
    const d = dS(T, car.s, o.s);
    if (d < -12 || d > 130) break;
    const dl = o.lat - myLat;
    const overlapLat = Math.abs(dl) < carW + 0.5;
    const slow = o.retired || (o.speed < 8 && !o.parked) || (o.speed < v * 0.62 && d < 90 && !o.isPace) || Math.abs(Math.atan2(o.vr || 0, Math.max(Math.abs(o.vf || 0), 1))) > 0.6;
    if (d > -sp.hl * 2.2 && d < sp.hl * 2.2) {
      // alongside
      if (dl < 0 && dl > -(carW + 2.5)) ai.sideL = o;
      if (dl > 0 && dl < carW + 2.5) ai.sideR = o;
    }
    if (d > 0 && slow && Math.abs(o.lat - latNow) < carW + 3 && d < obstGap) { obstacle = o; obstGap = d; }
    if (d > 0 && overlapLat && d < aheadGap && !o.isPace) { ahead = o; aheadGap = d; ai.aheadSlow = slow; }
    if (d > 0 && o.isPace && Math.abs(dl) < carW + 1 && d < aheadGap) { ahead = o; aheadGap = d; }
  }
  // also look a little behind for cars alongside (list is sorted ascending; walk backwards)
  for (let k = 1; k < 6 && idx >= 0; k++) {
    const o = list[(((idx - k) % n) + n) % n];
    if (o === car || o.hidden) continue;
    const d = dS(T, car.s, o.s);
    if (d > 0 || d < -sp.hl * 2.2) break;
    const dl = o.lat - myLat;
    if (dl < 0 && dl > -(carW + 2.5)) ai.sideL = o;
    if (dl > 0 && dl < carW + 2.5) ai.sideR = o;
  }
  if (ai.noFollow) { ahead = null; aheadGap = 1e9; } // test hook (drafting measurements)
  ai.ahead = ahead; ai.aheadGap = aheadGap;

  const phase = R ? R.phase : "green";
  const caution = R && (R.flag === "yellow") && R.caution && R.caution.active;

  // ---- special modes
  if (ai.mode === "pit" || ai.mode === "pitExit") { pitDrive(car, ctx); return; }

  // ---- recovery (spun / stuck)
  if (v < 2.5 && phase === "green" && !car.inPit) {
    ai.stuckT += ai.think;
    const hd = headingErr(car, T);
    if (ai.stuckT > 1.2 && (Math.abs(hd) > 1.3 || Math.min(car.q.wallL, car.q.wallR) < sp.hl + 0.6) && ai.revT <= 0 && ai.stuckT < 6) ai.revT = 1.3;
    if (ai.stuckT > 7) { ai.needReset = true; ai.stuckT = 0; }
  } else ai.stuckT = Math.max(0, ai.stuckT - ai.think * 2);
  // wrong way
  if (Math.abs(headingErr(car, T)) > 2.0 && v > 3) { ai.wrongWayT += ai.think; if (ai.wrongWayT > 3) { ai.needReset = true; ai.wrongWayT = 0; } }
  else ai.wrongWayT = 0;

  if (ai.mode === "formation" || ai.mode === "cautionLine") { formation(car, ctx); sideRules(car, ctx); return; }

  // ---- caution (pace car) handled by race.js via cautionLine mode; local yellow: slow a touch & no passing
  const noPass = caution || (R && R.localYellow && R.localYellow(car));

  // ---- obstacle avoidance (wrecks ahead)
  if (obstacle) {
    const [bl, br] = bounds(T, obstacle.s, sp.hw);
    const roomL = obstacle.lat - carW - 0.8 - bl, roomR = br - (obstacle.lat + carW + 0.8);
    const base = lineLat(ai.line, T, car.s + 20);
    if (roomL > 0 || roomR > 0) {
      const tgt = roomR > roomL ? obstacle.lat + carW + 1.4 : obstacle.lat - carW - 1.4;
      ai.offsetT = clamp(tgt - base, -12, 12);
    }
    // slow down proportionally to closeness
    const safeV = 12 + obstGap * 0.45;
    ai.vCap = Math.min(ai.vCap, safeV + (roomL > 0 || roomR > 0 ? 15 : 0));
  }

  // ---- racecraft vs the car ahead
  const isOval = T.kind === "oval";
  // first ~20 s after a (re)start the pack is still accordioning: leave more room and no bump-drafting
  const settle = isOval && R && R.greenAt != null && R.time - R.greenAt < 20;
  const desiredGap = sp.hl * 2 + (isOval ? 1.2 + (1 - ai.aggr) * 3.5 : 2.5 + (1 - ai.aggr) * 4) + v * (isOval ? (settle ? 0.08 : 0.03) : (sp.stockish ? 0.14 : 0.08));
  if (!obstacle) {
    if (ahead && aheadGap < 70 && !ahead.isPace) {
      const dv = v - Math.max(0, ahead.vf || 0); // closing speed
      const baseHere = lineLat(ai.line, T, car.s);
      // tactical decision: pass if closing and allowed
      const wantPass = !noPass && (dv > 0.6 || (aheadGap < desiredGap + 6 && ai.aggr > 0.35)) && aheadGap < (isOval ? 45 : 35);
      if (wantPass) {
        if (!ai.passSide || ai.passT <= 0) {
          const [bl, br] = bounds(T, ahead.s, sp.hw);
          const roomL = ahead.lat - bl, roomR = br - ahead.lat;
          // prefer the inside of the next corner
          let k2 = 0;
          for (let dd = 20; dd <= 160; dd += 20) k2 += sampleArr(T, T.kappa, car.s + dd);
          const inside = k2 > 0 ? -1 : 1;
          let side = roomL > roomR ? -1 : 1;
          if (Math.abs(k2) > 0.01 && (inside < 0 ? roomL : roomR) > carW + 1.2) side = inside;
          if ((side < 0 ? roomL : roomR) < carW + 1.0) side = -side;
          // never pull out into a lane that is already occupied (car alongside / just ahead / closing from behind)
          const laneBusy = (sd) => {
            const tl = ahead.lat + sd * (carW + 1.15);
            for (let k = -6; k <= 8; k++) {
              const o = list[(((idx + k) % n) + n) % n];
              if (!o || o === car || o === ahead || o.hidden) continue;
              const d = dS(T, car.s, o.s);
              if (d < -16 || d > aheadGap + 12) continue;
              if (Math.abs(o.lat - tl) < carW + 0.6) return true;
            }
            return false;
          };
          if (laneBusy(side)) side = -side;
          if ((side < 0 ? roomL : roomR) < carW + 1.0 || laneBusy(side)) side = 0;
          if (side && (side < 0 ? roomL : roomR) >= carW + 1.0) { ai.passSide = side; ai.passT = 3 + ai.rnd() * 2; }
          else ai.passSide = 0;
        }
        ai.passT -= ai.think;
        if (ai.passSide) {
          const tgtLat = ahead.lat + ai.passSide * (carW + 1.15);
          ai.offsetT = clamp(tgtLat - baseHere, -14, 14);
        }
      } else {
        // drafting line on ovals: tuck in behind
        if (isOval && aheadGap < 50) ai.offsetT = clamp(ahead.lat - baseHere, -12, 12) * 0.9;
        else ai.offsetT *= 0.92;
        ai.passSide = 0;
      }
      // never drive into the back of it: speed cap from the gap
      const overlapNow = Math.abs(ahead.lat - car.lat) < carW + 0.35;
      if (overlapNow || !ai.passSide) {
        const bump = isOval && !settle && !noPass && phase === "green" && ai.aggr > 0.6 && dv < 2.5 && aheadGap < desiredGap + 3 && (ahead.ai ? ahead.ai.mode === "race" : true);
        const gapTarget = bump ? sp.hl * 2 + 0.2 : desiredGap;
        // anticipate the car ahead braking (project its speed ~0.5 s ahead)
        const vA = Math.max(0, (ahead.vf || 0) + Math.min(0, ahead.axF || 0) * 0.5);
        const capV = vA + (aheadGap - gapTarget) * (bump ? 0.9 : 0.55);
        ai.vCap = Math.min(ai.vCap, Math.max(capV, aheadGap > gapTarget ? vA * 0.9 : 0));
      }
    } else {
      ai.passSide = 0;
      ai.offsetT *= isOval ? 0.97 : 0.85;
      if (Math.abs(ai.offsetT) < 0.05) ai.offsetT = 0;
    }
  }
  if (ahead && ahead.isPace) {
    const vA = Math.max(0, ahead.vf || 0);
    ai.vCap = Math.min(ai.vCap, vA + (aheadGap - 12) * 0.5);
  }
  if (noPass && ahead && aheadGap < 40 && !ai.aheadSlow && !obstacle) {
    const vA = Math.max(0, ahead.vf || 0);
    ai.vCap = Math.min(ai.vCap, vA + (aheadGap - desiredGap) * 0.4);
  }
  sideRules(car, ctx);
  // limiter in pit zone
  if (T.pit && inRange(T, car.s, T.pit.sLimA, T.pit.sLimB) && car.inPitLane) ai.limiter = true;
}

// keep lateral clearance to cars alongside (never turn into a car)
function sideRules(car, ctx) {
  const ai = car.ai, sp = car.spec;
  const gapW = sp.hw * 2 + 0.75;
  if (ai.sideL) { ai.minLat = ai.sideL.lat + gapW; }
  if (ai.sideR) { ai.maxLat = ai.sideR.lat - gapW; }
  if (ai.minLat != null && ai.maxLat != null && ai.minLat > ai.maxLat) {
    // squeezed: hold the middle and back out
    const mid = (ai.sideL.lat + ai.sideR.lat) / 2;
    ai.minLat = ai.maxLat = mid;
    ai.vCap = Math.min(ai.vCap, Math.max(3, (car.vf || 0) - 2));
  }
  // if the forced clamp is outside the usable road, back off instead of running wide off the track
  const [bl, br] = bounds(ctx.T, car.s + 10, sp.hw);
  if (ai.minLat != null && ai.minLat > br + 0.5) { ai.minLat = br; ai.vCap = Math.min(ai.vCap, (car.vf || 0) - 1.5); }
  if (ai.maxLat != null && ai.maxLat < bl - 0.5) { ai.maxLat = bl; ai.vCap = Math.min(ai.vCap, (car.vf || 0) - 1.5); }
}

function headingErr(car, T) {
  const i = car.q.i ?? 0;
  let d = car.yaw - T.heading[i];
  while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// ---------------------------------------------------------------------------------------------
// formation / caution line: hold a slot behind the pace car (race.js sets ai.slot = {back, lat} and R.paceCar)
// ---------------------------------------------------------------------------------------------
function formation(car, ctx) {
  const ai = car.ai, T = ctx.T, R = ctx.race;
  const pace = R && R.paceCar;
  const slot = ai.slot;
  if (!pace || !slot) { ai.vCap = 25; return; }
  // distance behind the pace car in [0, L): a signed shortest-way distance would wrap for cars more than half a
  // lap back (strung-out field, cars rejoining from the pits) and make them crawl at pace - 8 instead of closing up
  let dBehind = wrapS(T, pace.s - car.s);
  if (dBehind > T.L - 40) dBehind -= T.L; // just ahead of the pace car (pick-up)
  const err = dBehind - slot.back; // >0: we are behind our slot
  const pv = Math.max(0, pace.vf || 0);
  // far-back cars (waved around / rejoining from the pits) close up quicker
  const vWant = pv + clamp(err * 0.45, -8, err > 150 ? 32 : 14);
  ai.vCap = Math.max(0, vWant);
  const base = lineLat(ai.line, T, car.s);
  ai.offsetT = clamp(slot.lat - base, -14, 14);
  ai.offRate = 4;
  // no contact with the car ahead in the line: gap-based cap (cars catching up from far back included)
  if (ai.ahead && !ai.ahead.isPace && !ai.aheadSlow) {
    const vA = Math.max(0, ai.ahead.vf || 0), minGap = car.spec.hl * 2 + 4;
    ai.vCap = Math.min(ai.vCap, Math.max(0, vA + (ai.aheadGap - minGap) * 0.5));
  } else if (ai.ahead && ai.aheadSlow && ai.aheadGap < 60) {
    // stopped / spun car in the line: steer around it at a crawl
    const o = ai.ahead;
    const [bl, br] = bounds(T, o.s, car.spec.hw);
    const w = car.spec.hw * 2 + 1.4;
    const tgt = (br - o.lat) > (o.lat - bl) ? o.lat + w : o.lat - w;
    ai.offsetT = clamp(tgt - base, -14, 14);
    ai.vCap = Math.min(ai.vCap, 8 + ai.aheadGap * 0.35);
  }
}

// ---------------------------------------------------------------------------------------------
// pit lane driving: ai.pitState = "in" (to box) | "out" (box to exit); race.js parks / releases the car
// ---------------------------------------------------------------------------------------------
function pitDrive(car, ctx) {
  const ai = car.ai, T = ctx.T, P = T.pit;
  const box = ai.pitBox;
  const lim = P.limit - 0.6;
  ai.inPitPath = true;
  const inZone = inRange(T, car.s, P.sLimA, P.sLimB);
  ai.limiter = inZone || car.inPitLane;
  const dIn = dS(T, P.sIn, car.s);
  ai.latOverride = (s) => {
    const l = pitLaneLat(T, s, false);
    if (l == null) {
      const base = lineLat(ai.line, T, s);
      const d = dS(T, s, P.sIn);
      if (ai.mode === "pit" && d > 0 && d < 300) {
        const i = Math.floor(wrapS(T, s) / T.ds) % T.n;
        const edge = P.side < 0 ? -(T.wl[i] * 0.55) : T.wr[i] * 0.55;
        return lerp(base, edge, smoothstep(0, 1, 1 - (d - 60) / 240));
      }
      return base;
    }
    if (ai.mode === "pit" && box) {
      const d = dS(T, s, box.s);
      if (d < 45 && d > -8) return lerp(l, box.lat, clamp(1 - (d - 6) / 39, 0, 1));
    }
    return l;
  };
  let vT = 1e9;
  if (ai.mode === "pit") {
    // brake toward pit entry so we cross the limiter line under the limit
    const toLim = inRange(T, car.s, P.sLimA, P.sOut) ? 0 : wrapS(T, P.sLimA - car.s);
    if (toLim > 0) vT = Math.sqrt(lim * lim + 2 * 4.5 * Math.max(0, toLim - 15));
    else vT = lim;
    // the entry road peels off the racing line (often mid-corner on ovals): be near the limit when it starts
    const vIn = lim * 1.15;
    if (!inRange(T, car.s, P.sIn, P.sOut)) vT = Math.min(vT, Math.sqrt(vIn * vIn + 2 * 4.5 * Math.max(0, wrapS(T, P.sIn - car.s) - 10)));
    else if (toLim > 0) vT = Math.min(vT, vIn);
    if (box) {
      const dBox = dS(T, car.s, box.s);
      if (dBox > -3) vT = Math.min(vT, Math.sqrt(Math.max(0, 2 * 4.0 * Math.max(0, dBox - 0.4))) + 0.3);
      if (dBox < 1.2 && dBox > -3 && (car.vf || 0) < 1.0) ai.atBox = true;
    }
  } else {
    vT = inZone || car.inPitLane ? lim : 1e9;
    if (!inRange(T, car.s, P.sIn, P.sOut)) { ai.mode = "race"; ai.inPitPath = false; ai.latOverride = null; ai.limiter = false; }
  }
  ai.pitV = vT;
  ai.vCap = vT;
  void dIn;
  // queueing in the pit lane
  if (ai.ahead && ai.aheadGap < car.spec.hl * 2 + 4) ai.vCap = Math.min(ai.vCap, Math.max(0, (ai.ahead.vf || 0) - 0.5));
}

export function aiEnterPit(car, box) {
  const ai = car.ai;
  ai.mode = "pit"; ai.pitBox = box; ai.atBox = false; ai.inPitPath = true;
}
export function aiLeavePit(car) {
  const ai = car.ai;
  ai.mode = "pitExit"; ai.atBox = false;
}
export function aiResetMode(car) {
  const ai = car.ai;
  ai.mode = "race"; ai.inPitPath = false; ai.latOverride = null; ai.limiter = false; ai.offsetT = 0; ai.offset = 0; ai.offRate = 3;
}
