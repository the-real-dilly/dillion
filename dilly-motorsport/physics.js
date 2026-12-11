// DILLY MOTORSPORT - vehicle physics (pure math, no DOM / three.js).
//
// Each car is a rigid body that rides on the (banked / elevated) track surface:
//  * planar dynamics in the local tangent plane of the track (3D velocity, yaw about the surface normal),
//    gravity in world space, so banking and crests/compressions change the normal load naturally;
//  * normal load per wheel from the ground reaction + aero downforce + filtered longitudinal/lateral weight
//    transfer (roll-stiffness split), suspension compression for visuals;
//  * tyres: similarity-method combined slip on a Pacejka-like curve, load sensitivity, temperature + wear;
//  * implicit wheel-spin integration (stable at 240 Hz even with very stiff tyres), engine torque curve, gearbox
//    with shift time, rev limiter, engine braking, clutch-slip launch, brakes with bias + lock-up;
//  * aero drag/downforce, formula ground effect, dirty air and slipstream (draft) with pack amplification;
//  * car-car (oriented boxes, impulses + friction, bump-draft friendly) and wall collisions with damage.
// Fixed 120 Hz step (DT) with SUBSTEPS substeps.
//
// Car state fields used by the CONTRACT (see CONTRACT.md) are kept up to date every step.

import { clamp, lerp, sat, approach, smoothstep, DEG } from "./util.js?v=20261211164850";
import { trackQuery, groundNear, wrapS, dS, inRange, S_KERB, S_GRASS, S_GRAVEL } from "./tracks.js?v=20261211164850";

export const DT = 1 / 120;
export const SUBSTEPS = 2;
const G = 9.81, RHO = 1.225;

// ---------------------------------------------------------------------------------------------
// series specs
// ---------------------------------------------------------------------------------------------
export const SERIES = {
  formula: {
    id: "formula", name: "Formula Brine",
    mass: 760, fuelMax: 100, wb: 3.6, wf: 0.45, cgH: 0.30, tf: 1.60, tr: 1.55, Iz: 1100,
    Rf: 0.33, Rr: 0.34, wheelI: 1.0,
    tyre: { mu: 1.80, rearGrip: 1.05, kPk: 0.09, aPk: 0.10, slide: 0.74, loadSens: 0.085, Fz0: 3000, tInit: 82, tOpt: 100, tWin: 60, heat: 0.05, cool: 0.017, wear: 5.0e-8 },
    aero: { CdA: 1.22, ClA: 3.8, bal: 0.41, ge: 0.25, dirty: 0.32, dirtyRange: 34, draft: 0.18, draftRange: 55, push: 0.02, pack: 0.15, boostDrag: 0.16, boostClA: 0.06 },
    engine: { Tpeak: 620, maxRpm: 12500, idle: 4200, launch: 9000, Ie: 0.06, brake: 0.11, curve: [[0, 0.45], [0.3, 0.62], [0.5, 0.8], [0.65, 0.92], [0.8, 1.0], [0.92, 0.97], [1.0, 0.9], [1.1, 0.5]] },
    eff: 0.92, gearsKmh: [106, 140, 170, 200, 230, 262, 296, 338], shiftTime: 0.04, revCut: 120,
    brakeF: 4500, brakeR: 2700, maxSteer: 0.30, rollF: 0.6, rollGain: 0.0022, pitchGain: 0.0016,
    hl: 2.7, hw: 0.98, fuelRate: 0.034, suspK: 180000, travel: 0.035, laTau: 0.05
  },
  stock: {
    stockish: true, dmgK: 0.55, id: "stock", name: "Pickle Cup",
    mass: 1500, fuelMax: 60, wb: 2.79, wf: 0.52, cgH: 0.42, tf: 1.62, tr: 1.62, Iz: 3000,
    Rf: 0.34, Rr: 0.34, wheelI: 1.5,
    tyre: { mu: 1.24, rearGrip: 1.04, kPk: 0.10, aPk: 0.12, slide: 0.80, loadSens: 0.075, Fz0: 4000, tInit: 55, tOpt: 92, tWin: 70, heat: 0.034, cool: 0.02, wear: 3.2e-8 },
    aero: { CdA: 0.95, ClA: 1.45, bal: 0.40, ge: 0, dirty: 0.14, dirtyRange: 26, draft: 0.27, draftRange: 75, push: 0.12, pack: 0.3, boostDrag: 0, boostClA: 0 },
    engine: { Tpeak: 640, maxRpm: 9300, idle: 1800, launch: 4800, Ie: 0.15, brake: 0.22, curve: [[0, 0.5], [0.3, 0.72], [0.5, 0.9], [0.7, 1.0], [0.85, 0.97], [1.0, 0.86], [1.1, 0.45]] },
    eff: 0.9, gearsKmh: [140, 205, 268, 330], shiftTime: 0.14, revCut: 150,
    brakeF: 3000, brakeR: 1350, maxSteer: 0.40, rollF: 0.6, rollGain: 0.0075, pitchGain: 0.0032,
    hl: 2.55, hw: 1.0, fuelRate: 0.045, suspK: 90000, travel: 0.07, laTau: 0.09
  }
};
// pace car shares the stock chassis, a bit more power and no draft benefit
SERIES.pace = Object.assign({}, SERIES.stock, { id: "pace", name: "Pace Car", aero: Object.assign({}, SERIES.stock.aero, { draft: 0, push: 0 }) });

// surfaces: asphalt kerb grass gravel apron
const SURF_GRIP = [1.0, 0.93, 0.58, 0.5, 0.97];
const SURF_RR = [0.012, 0.02, 0.06, 0.1, 0.013];
// extra speed-dependent drag (per m/s) so gravel beds bite hard at speed but cars can crawl out
const SURF_RRV = [0, 0, 0.0025, 0.009, 0];
const SURF_SHAKE = [0, 0.012, 0.008, 0.016, 0.001];
// walls: none concrete safer tyres armco fence
const WALL_E = [0.2, 0.25, 0.1, 0.12, 0.3, 0.2];
const WALL_DMG = [1, 1, 0.55, 0.4, 0.8, 0.7];

const WHEEL_NAMES = ["FL", "FR", "RL", "RR"];
export { WHEEL_NAMES };

function torqueCurve(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (x <= curve[i][0]) {
      const a = curve[i - 1], b = curve[i];
      return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
    }
  }
  return curve[curve.length - 1][1];
}

// overall gear ratios (incl. final drive) from the speed at max rpm in each gear, scaled by a track gearing factor
export function gearRatios(spec, factor = 1) {
  const wMax = spec.engine.maxRpm * Math.PI / 30;
  return spec.gearsKmh.map((k) => (wMax * spec.Rr) / (k * factor / 3.6));
}

// ---------------------------------------------------------------------------------------------
// car creation / placement
// ---------------------------------------------------------------------------------------------
let _uid = 1;
export function makeCar(series, o = {}) {
  const spec = SERIES[series] || SERIES.formula;
  const car = {
    // ---- CONTRACT: pose
    id: o.id ?? _uid++, series, liveryId: o.liveryId ?? 0,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0,
    // ---- CONTRACT: motion
    speed: 0, rpm: spec.engine.idle, maxRpm: spec.engine.maxRpm, gear: 1, throttle: 0, brake: 0, steer: 0, steerAngle: 0,
    // ---- CONTRACT: wheels (FL, FR, RL, RR)
    wheelSpin: [0, 0, 0, 0], susp: [0, 0, 0, 0], slip: [0, 0, 0, 0], surface: ["asphalt", "asphalt", "asphalt", "asphalt"],
    // ---- CONTRACT: race status
    damage: 0, boost: false, drafting: 0, inPit: false, retired: false,
    driverName: o.driverName || "Driver", number: o.number ?? 0,
    // ---- extra public-ish fields
    isPlayer: !!o.isPlayer, isPace: series === "pace", team: o.team || null,
    s: 0, lat: 0, lap: 0, onTrack: true, offTrack: 0, kph: 0,
    fuel: spec.fuelMax * 0.6, fuelMax: spec.fuelMax,
    tyreWear: [0, 0, 0, 0], tyreTemp: [spec.tyre.tInit, spec.tyre.tInit, spec.tyre.tInit, spec.tyre.tInit],
    brakeTemp: [200, 200, 200, 200],
    limiter: false, dirty: 0, push: 0, boostAvail: false, boostEnergy: 1,
    // ---- internals
    spec, ratios: gearRatios(spec, o.gearFactor ?? 1), gearFactor: o.gearFactor ?? 1, powerMult: o.powerMult ?? 1,
    vx: 0, vy: 0, vz: 0, yawRate: 0, fx: 0, fy: 0, fz: 1, rx: -1, ry: 0, rz: 0, nx: 0, ny: 1, nz: 0,
    omega: [0, 0, 0, 0], load: [0, 0, 0, 0], axRaw: 0, _fy: [0, 0, 0, 0], _sMag: [0, 0, 0, 0], _fmax: [1e4, 1e4, 1e4, 1e4], revHoldT: 0, allowRev: true, tcMargin: 0.97, Nf: spec.mass * G, axF: 0, ayF: 0, axL: 0, ayL: 0,
    bodyPitch: 0, bodyRoll: 0, bpv: 0, brv: 0, airborne: false, airT: 0,
    shiftT: 0, nextGear: 1, revLimitOn: false, clutchSlip: 0, absK: [1, 1, 1, 1], tcK: 1,
    slipPow: [0, 0, 0, 0], q: {}, wq: {}, contactT: 0, lastHit: 0, hitImpulse: 0, kerbT: 0,
    frozen: false, parked: false, ghost: false, hidden: false, noCollide: false,
    input: { steer: 0, throttle: 0, brake: 0, handbrake: 0, shiftUp: false, shiftDown: false, boost: false, limiter: false },
    assist: { abs: true, tc: true, autoGear: true, stability: false, steerAssist: false, autoLimiter: true },
    analog: false, dist: 0, topSpeed: 0, events: null
  };
  return car;
}

// place a car on track coords (s, lat) facing the driving direction, with speed v (m/s)
export function placeCar(car, T, s, lat, v = 0, headingOff = 0) {
  s = wrapS(T, s);
  const f = s / T.ds, i = Math.floor(f) % T.n, j = (i + 1) % T.n, t = f - Math.floor(f);
  const cx = lerp(T.x[i], T.x[j], t), cz = lerp(T.z[i], T.z[j], t);
  let tx = lerp(T.tx[i], T.tx[j], t), tz = lerp(T.tz[i], T.tz[j], t);
  const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
  car.x = cx - tz * lat; car.z = cz + tx * lat;
  trackQuery(T, car.x, car.z, s, car.q);
  car.y = car.q.h;
  car.yaw = Math.atan2(tx, tz) + headingOff;
  car.s = car.q.s; car.lat = car.q.lat;
  frame(car);
  car.vx = car.fx * v; car.vy = car.fy * v; car.vz = car.fz * v;
  car.yawRate = 0;
  const sp = car.spec;
  for (let w = 0; w < 4; w++) car.omega[w] = v / (w < 2 ? sp.Rf : sp.Rr);
  car.speed = v;
  car.axF = car.ayF = 0; car.axRaw = 0; car.bodyPitch = car.bodyRoll = 0; car.bpv = car.brv = 0;
  car.airborne = false; car.Nf = sp.mass * G * car.ny;
  car.shiftT = 0;
  if (v > 1) {
    // pick a sensible gear for the speed
    car.gear = 1;
    for (let g = 1; g <= car.ratios.length; g++) {
      const rpm = (v / sp.Rr) * car.ratios[g - 1] * 30 / Math.PI;
      if (rpm < sp.engine.maxRpm * 0.88) { car.gear = g; break; }
      car.gear = g;
    }
  } else car.gear = 1;
  car.nextGear = car.gear;
  car.rpm = Math.max(sp.engine.idle, (v / sp.Rr) * car.ratios[Math.max(0, car.gear - 1)] * 30 / Math.PI);
  updatePose(car);
  return car;
}

// orthonormal frame from yaw + ground normal in car.q
function frame(car) {
  const q = car.q;
  const nx = q.nx, ny = q.ny, nz = q.nz;
  let fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), fy = 0;
  const d = fx * nx + fz * nz;
  fx -= nx * d; fy = -ny * d; fz -= nz * d;
  const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
  car.fx = fx; car.fy = fy; car.fz = fz;
  car.nx = nx; car.ny = ny; car.nz = nz;
  // right = f x n
  car.rx = fy * nz - fz * ny; car.ry = fz * nx - fx * nz; car.rz = fx * ny - fy * nx;
}

function updatePose(car) {
  // three.js Euler YXZ: rotation.set(pitch, yaw, roll); positive pitch = nose down, positive roll = right side down
  const fy = clamp(car.fy, -0.99, 0.99);
  const pitchS = -Math.asin(fy);
  const cp = Math.cos(pitchS) || 1;
  const leftY = -car.ry;
  const rollS = Math.asin(clamp(leftY / cp, -0.99, 0.99));
  car.pitch = pitchS + car.bodyPitch;
  car.roll = rollS + car.bodyRoll;
}

// ---------------------------------------------------------------------------------------------
// controls -> applied throttle / brake / steering angle (assists live here)
// ---------------------------------------------------------------------------------------------
function applyControls(car, W, h) {
  const sp = car.spec, inp = car.input, as = car.assist;
  const v = Math.max(0, car.vf || 0);
  // steering
  let st = clamp(inp.steer, -1, 1);
  let maxA = sp.maxSteer;
  if (as.steerAssist) {
    // speed-sensitive: full input ~ the grip-limited turning angle at this speed (+ peak slip angle)
    const df = 0.5 * RHO * sp.aero.ClA * v * v;
    const ayMax = sp.tyre.mu * 0.92 * (G + df / (sp.mass + car.fuel));
    const geo = Math.atan(sp.wb * ayMax / Math.max(v * v, 1));
    maxA = Math.min(sp.maxSteer, geo + sp.tyre.aPk * 1.15);
  }
  let delta = st * maxA;
  if (as.steerAssist && v > 7) {
    // optimal-slip limiter: never steer the fronts past their peak slip angle (relative to their travel direction)
    const a = sp.wb * (1 - sp.wf);
    const gam = Math.atan2((car.vr || 0) - car.yawRate * a, Math.max(v, 1));
    const pk = sp.tyre.aPk * 1.1;
    const k = clamp((v - 7) / 8, 0, 1);
    delta = lerp(delta, clamp(delta, gam - pk, gam + pk), k);
  }
  if (as.stability && v > 6) {
    // counter-steer toward the direction of travel when the rear steps out
    const beta = Math.atan2(car.vr || 0, Math.max(v, 1));
    if (Math.abs(beta) > 0.035) delta += clamp((beta - Math.sign(beta) * 0.035) * 0.85, -0.25, 0.25);
  }
  // damage pulls the steering slightly
  delta += car.damage * 0.012 * ((car.id % 2) ? 1 : -1);
  car.steerAngle = clamp(delta, -sp.maxSteer * 1.4, sp.maxSteer * 1.4);
  car.steer = st;

  let thr = sat(inp.throttle), brk = sat(inp.brake);
  const vAbs = Math.abs(car.vf || 0);
  // automatic reverse: hold the brake at a standstill to engage R; in R the brake pedal drives backwards and
  // the throttle pedal brakes / returns to first gear
  if (as.autoGear) {
    if (car.gear === -1 && car.shiftT <= 0) { const t2 = thr; thr = brk; brk = t2; if (car.allowRev === false) { brk = 1; thr = 0; } }
    else if (car.allowRev !== false && car.gear === 1 && car.shiftT <= 0 && vAbs < 0.7 && inp.brake > 0.3 && inp.throttle < 0.05) car.revHoldT = (car.revHoldT || 0) + h;
    else car.revHoldT = 0;
  }
  // pit limiter
  const lim = W.T.pit ? W.T.pit.limit : 22;
  if (car.limiter) {
    const vt = lim - 0.4;
    const k = sat((vt - v) * 0.6 + 0.2);
    thr = Math.min(thr, k);
    if (v > lim + 1.5 && brk < 0.25) brk = 0.25;
  }
  // stability assist: trim throttle when sliding
  if (as.stability && v > 6) {
    const beta = Math.abs(Math.atan2(car.vr || 0, Math.max(v, 1)));
    if (beta > 0.12) thr *= clamp(1 - (beta - 0.12) * 4, 0.35, 1);
  }
  if (car.fuel <= 0) thr = 0;
  car.throttle = thr;
  car.brake = brk;

  // gears
  if (car.shiftT > 0) {
    car.shiftT -= h;
    if (car.shiftT <= 0) { car.shiftT = 0; car.gear = car.nextGear; }
  } else {
    const nG = car.ratios.length;
    let want = car.gear;
    if (as.autoGear) {
      const rpmUp = sp.engine.maxRpm * (sp.id === "formula" ? 0.965 : 0.955);
      if (car.gear >= 1) {
        if (car.rpm > rpmUp && car.gear < nG && thr > 0.15 && car.clutchSlip <= 0) want = car.gear + 1;
        else if (car.gear > 1) {
          const rLow = (Math.max(v, 0) / sp.Rr) * car.ratios[car.gear - 2] * 30 / Math.PI;
          const frac = car.rpm / sp.engine.maxRpm;
          const downAt = brk > 0.1 ? 0.7 : thr > 0.6 ? 0.66 : 0.52;
          if (frac < downAt && rLow < sp.engine.maxRpm * 0.86) want = car.gear - 1;
        }
        if (car.gear === 1 && (car.revHoldT || 0) > 0.35) want = -1;
      } else if (car.gear === -1 && (inp.throttle > 0.1 || car.allowRev === false) && (car.vf || 0) > -1.0) want = 1;
      else if (car.gear === 0) want = 1;
    }
    if (inp.shiftUp) { want = car.gear === -1 ? 1 : Math.min(nG, car.gear + 1); inp.shiftUp = false; }
    if (inp.shiftDown) { want = car.gear <= 1 ? (vAbs < 2 && car.allowRev !== false ? -1 : 1) : car.gear - 1; inp.shiftDown = false; }
    if (want !== car.gear) {
      if (want > car.gear) { if (W.events) W.events.push({ type: "gearUp", car }); }
      else if (W.events) W.events.push({ type: "gearDown", car });
      car.nextGear = want;
      car.shiftT = (want === -1 || car.gear === -1) ? 0.25 : sp.shiftTime;
      car.revHoldT = 0;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// one physics substep for one car
// ---------------------------------------------------------------------------------------------
const wq = {};
function stepCar(car, W, h) {
  const T = W.T, sp = car.spec, ty = sp.tyre, ae = sp.aero, en = sp.engine;
  const q = car.q;
  trackQuery(T, car.x, car.z, car.s, q);
  car.s = q.s; car.lat = q.lat;
  frame(car);
  const m = sp.mass + car.fuel;

  // ---- ground contact: snap + remove velocity into the surface, derive the normal force
  const gap = car.y - q.h;
  let vn = car.vx * car.nx + car.vy * car.ny + car.vz * car.nz;
  if (!car.airborne) {
    if (gap > 0.06 || (vn > 1.2 && gap > -0.01)) { car.airborne = true; car.airT = 0; }
  }
  let Nimp = 0;
  if (car.airborne) {
    car.airT += h;
    if (gap <= 0) {
      car.airborne = false;
      car.y = q.h;
      if (vn < 0) {
        Nimp = -vn * m / h;
        car.vx -= car.nx * vn; car.vy -= car.ny * vn; car.vz -= car.nz * vn;
        if (vn < -6) addDamage(car, W, (-vn - 6) * 0.03, "landing");
      }
    }
  } else {
    car.y = q.h;
    if (vn < 0) Nimp = -vn * m / h;
    car.vx -= car.nx * vn; car.vy -= car.ny * vn; car.vz -= car.nz * vn;
    if (vn > 0) Nimp = -vn * m / h; // ground falling away (crest) - lighter
  }
  const vf = car.vx * car.fx + car.vy * car.fy + car.vz * car.fz;
  const vr = car.vx * car.rx + car.vy * car.ry + car.vz * car.rz;
  car.vf = vf; car.vr = vr;
  const vPlane = Math.hypot(vf, vr);
  // filtered normal force (includes gravity normal component, downforce and surface curvature)
  const Nraw = car.airborne ? 0 : Math.max(0, Nimp);
  car.Nf += (Nraw - car.Nf) * Math.min(1, h / 0.02);

  applyControls(car, W, h);

  // ---- aero
  const dmg = car.damage;
  const drR = clamp(ae.draft * car.draftEff + ae.push * car.push, 0, 0.6);
  let CdA = ae.CdA * (1 - drR) * (1 + 0.28 * dmg);
  let ClA = ae.ClA * (1 - ae.dirty * car.dirty) * (1 - 0.38 * dmg);
  if (ae.ge) { const u = clamp(vPlane / 85, 0, 1); ClA *= 1 + ae.ge * u * u; }
  if (car.boost && sp.id === "formula") { CdA *= 1 - ae.boostDrag; ClA *= 1 - ae.boostClA; }
  const q2 = 0.5 * RHO * vPlane * vPlane;
  const drag = q2 * CdA, DF = car.airborne ? 0 : q2 * ClA;

  // ---- loads
  const a = sp.wb * (1 - sp.wf), b = sp.wb * sp.wf; // CG to front / rear axle
  const N = car.Nf;
  const Nd = Math.min(DF, N), Nm = Math.max(0, N - DF) + Math.max(0, DF - N) * 0;
  const longT = m * car.axF * sp.cgH / sp.wb;
  let Ff = Nm * sp.wf + Nd * ae.bal - longT;
  let Fr = Nm * (1 - sp.wf) + Nd * (1 - ae.bal) + longT;
  if (Ff < 0) { Fr += Ff; Ff = 0; } if (Fr < 0) { Ff += Fr; Fr = 0; }
  const latT = m * car.ayF * sp.cgH;
  const dF = latT * sp.rollF / sp.tf, dR = latT * (1 - sp.rollF) / sp.tr;
  const L = car.load;
  L[0] = Ff / 2 + dF; L[1] = Ff / 2 - dF; L[2] = Fr / 2 + dR; L[3] = Fr / 2 - dR;
  for (let w = 0; w < 4; w++) if (L[w] < 0) { const o = w ^ 1; L[o] += L[w]; L[w] = 0; if (L[o] < 0) L[o] = 0; }

  // ---- drivetrain
  const gear = car.gear;
  const shifting = car.shiftT > 0;
  const ratio = gear === -1 ? -car.ratios[0] * 1.1 : gear >= 1 ? car.ratios[gear - 1] : 0;
  const wRear = (car.omega[2] + car.omega[3]) * 0.5;
  const wheelRpm = Math.abs(wRear * ratio) * 30 / Math.PI;
  let engRpm = car.rpm, Tdrive = 0, Ieng = 0;
  const thr = car.throttle;
  // traction control acts on throttle
  let thrEff = thr;
  if (car.assist.tc) thrEff *= car.tcK;
  const pMul = car.powerMult * (1 - Math.max(0, dmg - 0.45) * 0.6);
  if (ratio !== 0 && !shifting) {
    const slipZone = Math.abs(gear) === 1 && wheelRpm < en.launch;
    if (slipZone) {
      // clutch slips: engine held near a launch rpm proportional to throttle
      const target = Math.max(wheelRpm, en.idle + (en.launch - en.idle) * thr);
      engRpm = approach(engRpm, target, 30000, h);
      const tq = en.Tpeak * torqueCurve(en.curve, engRpm / en.maxRpm) * thrEff * pMul;
      // light clutch drag even off-throttle so the car creeps / engine brakes a little
      Tdrive = (tq - (thrEff < 0.05 ? en.Tpeak * 0.04 * Math.sign(wRear * ratio) : 0)) * ratio * sp.eff;
      car.clutchSlip = 1 - wheelRpm / Math.max(1, target);
    } else {
      engRpm = wheelRpm;
      if (engRpm > en.maxRpm) car.revLimitOn = true;
      else if (engRpm < en.maxRpm - sp.revCut) car.revLimitOn = false;
      const frac = engRpm / en.maxRpm;
      let tq = en.Tpeak * torqueCurve(en.curve, frac);
      tq = car.revLimitOn ? 0 : tq * thrEff * pMul;
      const eb = en.Tpeak * en.brake * clamp(frac, 0.15, 1.1) * (1 - thrEff);
      Tdrive = (tq - eb) * ratio * sp.eff * Math.sign(1);
      if (gear === -1) Tdrive = (tq - eb * Math.sign(-wRear)) * ratio * sp.eff;
      Ieng = en.Ie * ratio * ratio * 0.5;
      car.clutchSlip = 0;
    }
  } else {
    // neutral / shifting: engine free revs toward throttle target (rev-matched on engagement)
    const target = en.idle + (en.maxRpm * 0.85 - en.idle) * thr;
    engRpm = approach(engRpm, shifting ? engRpm : target, shifting ? 0 : 9000, h);
    if (shifting) {
      const nr = car.nextGear >= 1 ? car.ratios[car.nextGear - 1] : car.nextGear === -1 ? car.ratios[0] : 0;
      if (nr) engRpm = approach(engRpm, Math.abs(wRear * nr) * 30 / Math.PI, 60000, h);
    }
  }
  car.rpm = clamp(engRpm, en.idle * 0.9, en.maxRpm * 1.04);
  // traction control, feed-forward part: never ask the rear tyres for more than they can transmit
  if (car.assist.tc && Tdrive > 0 && !car.airborne) {
    // remaining longitudinal capacity of the rear tyres given the lateral force they carried last substep
    const fm = car._fmax, fy = car._fy;
    const capT = (Math.sqrt(Math.max(0, fm[2] * fm[2] * car.tcMargin - fy[2] * fy[2])) + Math.sqrt(Math.max(0, fm[3] * fm[3] * car.tcMargin - fy[3] * fy[3]))) * sp.Rr * 1.02;
    if (Tdrive > capT) Tdrive = Math.max(capT, 0);
  }
  // overrun (engine braking) limiter: keep the rears from locking on lift-off / downshifts
  if (Tdrive < 0 && (car.assist.tc || car.assist.abs) && !car.airborne) {
    const fm = car._fmax, fy = car._fy;
    const capT = (Math.sqrt(Math.max(0, fm[2] * fm[2] * 0.8 - fy[2] * fy[2])) + Math.sqrt(Math.max(0, fm[3] * fm[3] * 0.8 - fy[3] * fy[3]))) * sp.Rr * 0.6;
    if (-Tdrive > capT) Tdrive = -capT;
  }

  // ---- tyres
  let Fxs = 0, Frs = 0, Mz = 0;
  const yr = car.yawRate;
  const brakeIn = car.brake;
  const hb = car.input.handbrake ? 1 : 0;
  let maxRearSlip = 0;
  const tempMuF = (w) => {
    const d = (car.tyreTemp[w] - ty.tOpt) / ty.tWin;
    return clamp(1 - 0.12 * d * d, 0.84, 1);
  };
  for (let w = 0; w < 4; w++) {
    const front = w < 2;
    const lx = front ? a : -b;
    const ly = (w & 1 ? 1 : -1) * (front ? sp.tf : sp.tr) * 0.5;
    const R = front ? sp.Rf : sp.Rr;
    // ground under this wheel (surface, kerb bumps)
    const offF = lx, offR = ly;
    const dAlong = offF * (car.fx * q.tx + car.fz * q.tz) + offR * (car.rx * q.tx + car.rz * q.tz);
    const dLat = offF * (car.fx * q.rx + car.fz * q.rz) + offR * (car.rx * q.rx + car.rz * q.rz);
    groundNear(T, q, dAlong, q.lat + dLat, wq);
    const surf = wq.surf;
    car.surface[w] = wq.surface;
    car._surfIdx = car._surfIdx || [0, 0, 0, 0];
    car._surfIdx[w] = surf;
    // wheel-plane velocity
    const vfw = vf + yr * ly, vrw = vr - yr * lx;
    const del = front ? car.steerAngle : 0;
    const cs = Math.cos(del), sn = Math.sin(del);
    const vxw = vfw * cs + vrw * sn, vyw = -vfw * sn + vrw * cs;
    const Fz = car.airborne ? 0 : L[w];
    const om = car.omega[w];
    const vxa = Math.abs(vxw);
    const kap = (om * R - vxw) / Math.max(vxa, 2.0);
    const tanA = vyw / Math.max(vxa, 3.0);
    const sx = kap / ty.kPk, sy = tanA / ty.aPk;
    const sMag = Math.hypot(sx, sy);
    const loadF = clamp(1 - ty.loadSens * (Fz / ty.Fz0 - 1), 0.62, 1.12);
    const wearF = 1 - 0.1 * car.tyreWear[w] - Math.max(0, car.tyreWear[w] - 0.72) * 0.9;
    const mu = ty.mu * (front ? 1 : ty.rearGrip) * SURF_GRIP[surf] * loadF * tempMuF(w) * wearF;
    const Fmax = mu * Fz;
    let shp;
    if (sMag <= 1) shp = sMag * (2 - sMag);
    else shp = 1 - (1 - ty.slide) * (1 - Math.exp(-(sMag - 1) * 1.6));
    let Fx = 0, Fy = 0;
    if (sMag > 1e-6) { const F = Fmax * shp; Fx = F * sx / sMag; Fy = -F * sy / sMag; }
    // longitudinal slip stiffness for the implicit wheel update
    const kLin = Fmax * 2 / ty.kPk * Math.max(0.12, 1 - sMag);
    // wheel torques
    let Td = 0, I = sp.wheelI;
    if (!front) { Td = Tdrive * 0.5; I += Ieng; }
    // brakes (bias by torque capacity); ABS modulates per wheel
    let Tb = brakeIn * (front ? sp.brakeF : sp.brakeR);
    if (!front && hb) Tb = Math.max(Tb, sp.brakeR * 1.6);
    if (car.assist.abs) {
      const ak = front ? 1.05 : 0.8, as = front ? 1.06 : 0.9;
      if (vxa > 2 && (kap < -ty.kPk * ak || (car._sMag[w] > as && kap < -0.01))) car.absK[w] = Math.max(0.2, car.absK[w] - h * 14);
      else car.absK[w] = Math.min(1, car.absK[w] + h * 7);
      Tb *= car.absK[w];
    }
    const vEff = Math.max(vxa, 2.0);
    const denom = 1 + h * kLin * R * R / (I * vEff);
    // semi-implicit wheel update that also anticipates the car's own speed change this substep, and the
    // SAME end-of-step tyre force is applied to the car (keeps wheel + chassis consistent, no lag force)
    const dvPred = car.axRaw * h * cs;
    let omN = om + h * (Td - Fx * R + R * kLin * dvPred / vEff) / I / denom;
    const bw = h * Tb / I / denom;
    if (omN > 0) omN = Math.max(0, omN - bw); else omN = Math.min(0, omN + bw);
    if (Fz <= 0) { omN = om + h * Td / I; if (Tb > 0) omN = approach(omN, 0, Tb / I, h); }
    omN = clamp(omN, -200, 400);
    if (Fz > 0) {
      Fx = Fx + kLin * (R * (omN - om) - dvPred) / vEff;
      const lim = Math.sqrt(Math.max(0, Fmax * Fmax - Fy * Fy));
      Fx = clamp(Fx, -lim, lim);
    }
    car.omega[w] = omN;
    car.wheelSpin[w] = (car.wheelSpin[w] + car.omega[w] * h) % 6283.185307179586;
    // rolling resistance & surface drag
    const rr = (SURF_RR[surf] + SURF_RRV[surf] * Math.abs(vxw)) * Fz * Math.tanh(vxw / 1.0);
    const Fxt = Fx - rr;
    // car-frame forces
    const Ffw = Fxt * cs - Fy * sn, Frw = Fxt * sn + Fy * cs;
    Fxs += Ffw; Frs += Frw; car._fy[w] = Fy; car._fmax[w] = Fmax; car._sMag[w] = sMag;
    Mz += -lx * Frw + ly * Ffw;
    car.slip[w] = clamp(Math.max(sMag - 0.75, 0) * 0.7 + (Math.abs(kap) > 0.3 ? 0.3 : 0), 0, 1);
    car.slipPow[w] += (Math.abs(Fx * (om * R - vxw)) + Math.abs(Fy * vyw)) * h;
    if (!front) maxRearSlip = Math.max(maxRearSlip, kap);
    // suspension compression relative to static (visual), plus kerb bump
    const stat = sp.mass * G * (front ? sp.wf : 1 - sp.wf) * 0.5;
    car.susp[w] = clamp((Fz - stat) / sp.suspK, -sp.travel, sp.travel) + (wq.h - q.h - (dLat * q.slope));
  }
  // traction control: proportional throttle cut on rear wheelspin
  if (car.assist.tc) {
    const over = maxRearSlip - ty.kPk * 1.35;
    car.tcK = over > 0 ? Math.max(0.3, car.tcK - over * h * 25) : Math.min(1, car.tcK + h * 3);
  } else car.tcK = 1;

  // ---- sum forces (world)
  const invV = vPlane > 0.05 ? 1 / vPlane : 0;
  // drag along -velocity (in-plane)
  const dfx = -drag * vf * invV, drx = -drag * vr * invV;
  let Fwx = (Fxs + dfx) * car.fx + (Frs + drx) * car.rx - DF * car.nx;
  let Fwy = (Fxs + dfx) * car.fy + (Frs + drx) * car.ry - DF * car.ny - m * G;
  let Fwz = (Fxs + dfx) * car.fz + (Frs + drx) * car.rz - DF * car.nz;
  if (car.frozen) { Fwx = 0; Fwz = 0; Fwy = -m * G; }
  car.vx += Fwx / m * h; car.vy += Fwy / m * h; car.vz += Fwz / m * h;
  // yaw (about the surface normal)
  let Mz2 = Mz;
  // light yaw damping for stability at very low speed
  Mz2 -= yr * sp.Iz * (vPlane < 3 ? 3 : 0.0);
  car.yawRate += Mz2 / sp.Iz * h;
  if (car.frozen) { car.yawRate = 0; car.vx = car.vz = 0; car.vy = Math.min(car.vy, 0); for (let w = 0; w < 4; w++) car.omega[w] = 0; }
  // rotate heading about the normal: f' = f cos + (n x f) sin  (n x f = -r)
  const ang = car.yawRate * h;
  if (ang !== 0) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const fx = car.fx * c - car.rx * s, fz = car.fz * c - car.rz * s;
    car.yaw = Math.atan2(fx, fz);
  }
  // integrate position
  car.x += car.vx * h; car.y += car.vy * h; car.z += car.vz * h;
  // filtered in-plane accelerations for weight transfer (exclude gravity normal part)
  const axInst = (Fxs + dfx) / m + (-G * car.fy), ayInst = (Frs + drx) / m + (-G * car.ry);
  car.axRaw = car.frozen ? 0 : axInst;
  const k = Math.min(1, h / sp.laTau);
  car.axF += (axInst - car.axF) * k;
  car.ayF += (ayInst - car.ayF) * k;

  // ---- walls
  wallCollide(car, W);
}

// ---------------------------------------------------------------------------------------------
// walls
// ---------------------------------------------------------------------------------------------
const CORN = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
function wallCollide(car, W) {
  const q = car.q, sp = car.spec;
  // quick reject
  const ext = sp.hl + 0.3;
  if (q.wallL > ext && q.wallR > ext) return;
  // car axes in track frame
  const fT = car.fx * q.tx + car.fz * q.tz, fR = car.fx * q.rx + car.fz * q.rz;
  const rT = car.rx * q.tx + car.rz * q.tz, rR = car.rx * q.rx + car.rz * q.rz;
  void fT; void rT;
  const m = sp.mass + car.fuel;
  for (let side = -1; side <= 1; side += 2) {
    // deepest corner toward this side
    let best = -1e9, bx = 0, by = 0;
    for (const [cf, cr] of CORN) {
      const lf = cf * sp.hl, lr = cr * sp.hw;
      const latC = lf * fR + lr * rR; // lateral offset of the corner relative to car centre
      const pen = side < 0 ? (q.wallLatL - (q.lat + latC)) : ((q.lat + latC) - q.wallLatR);
      if (pen > best) { best = pen; bx = lf; by = lr; }
    }
    if (best <= 0) continue;
    // normal pushing the car away from the wall (in world xz)
    const nxw = -side * q.rx, nzw = -side * q.rz;
    // corner offset in world
    const ox = bx * car.fx + by * car.rx, oz = bx * car.fz + by * car.rz;
    // velocity of the corner (yaw rate about ~vertical): v + w * (oz, -ox)
    const vcx = car.vx + car.yawRate * oz, vcz = car.vz - car.yawRate * ox;
    const vn = vcx * nxw + vcz * nzw;
    // positional correction
    car.x += nxw * best; car.z += nzw * best;
    const wt = side < 0 ? q.wallTL : q.wallTR;
    if (vn < 0) {
      const e = WALL_E[wt] ?? 0.2;
      const cA = nxw * oz - nzw * ox; // torque arm
      const kk = 1 / m + cA * cA / sp.Iz;
      const J = -(1 + e) * vn / kk;
      car.vx += J * nxw / m; car.vz += J * nzw / m;
      car.yawRate += J * cA / sp.Iz * 0.8;
      // friction (scrape)
      let tx = vcx - vn * nxw, tz = vcz - vn * nzw;
      const tl = Math.hypot(tx, tz);
      if (tl > 0.01) {
        tx /= tl; tz /= tl;
        const cT = tx * oz - tz * ox;
        const kt = 1 / m + cT * cT / sp.Iz;
        const Jt = Math.min(0.35 * J, tl / kt);
        car.vx -= Jt * tx / m; car.vz -= Jt * tz / m;
        car.yawRate -= Jt * cT / sp.Iz * 0.6;
      }
      const dv = J / m;
      if (dv > 3.5) addDamage(car, W, (dv - 3.5) * 0.022 * (WALL_DMG[wt] ?? 1), "wall");
      car.lastHit = W.time; car.hitImpulse = Math.max(car.hitImpulse, dv);
      if (W.events && dv > 1.0) W.events.push({ type: "collision", car, other: null, wall: true, impulse: dv, x: car.x, y: car.y, z: car.z });
      // spin the wheels down a bit
      for (let w = 0; w < 4; w++) car.omega[w] *= 0.995;
    }
  }
}

export function addDamage(car, W, d, why) {
  if (d <= 0 || car.isPace) return;
  const mult = (W && W.damageMult != null ? W.damageMult : 1) * (car.spec.dmgK ?? 1);
  car.damage = clamp(car.damage + d * mult, 0, 1);
  if (car.damage >= 1 && !car.retired && W && W.allowRetire !== false) {
    car.retired = true; car.retireWhy = why;
    if (W.events) W.events.push({ type: "retired", car, why });
  }
}

// ---------------------------------------------------------------------------------------------
// car-car collisions (2D oriented boxes in xz)
// ---------------------------------------------------------------------------------------------
function collidePair(A, B, W) {
  const dx = B.x - A.x, dz = B.z - A.z;
  const rA = Math.hypot(A.spec.hl, A.spec.hw), rB = Math.hypot(B.spec.hl, B.spec.hw);
  if (dx * dx + dz * dz > (rA + rB) * (rA + rB)) return;
  if (Math.abs(B.y - A.y) > 2.2) return;
  const fa = [Math.sin(A.yaw), Math.cos(A.yaw)], ra = [-fa[1], fa[0]];
  const fb = [Math.sin(B.yaw), Math.cos(B.yaw)], rb = [-fb[1], fb[0]];
  const axes = [fa, ra, fb, rb];
  let minO = 1e9, nX = 0, nZ = 0, fromA = true;
  for (let k = 0; k < 4; k++) {
    const u = axes[k];
    const pa = Math.abs(A.spec.hl * (fa[0] * u[0] + fa[1] * u[1])) + Math.abs(A.spec.hw * (ra[0] * u[0] + ra[1] * u[1]));
    const pb = Math.abs(B.spec.hl * (fb[0] * u[0] + fb[1] * u[1])) + Math.abs(B.spec.hw * (rb[0] * u[0] + rb[1] * u[1]));
    const d = dx * u[0] + dz * u[1];
    const o = pa + pb - Math.abs(d);
    if (o <= 0) return;
    if (o < minO) { minO = o; const sg = d >= 0 ? 1 : -1; nX = u[0] * sg; nZ = u[1] * sg; fromA = k < 2; }
  }
  // contact point: the deepest corner of the "other" box along n
  let cx = 0, cz = 0;
  if (fromA) { // n is A's face normal -> deepest corner of B (most toward A, min along n)
    let best = 1e9;
    for (const [cf, cr] of CORN) {
      const px = B.x + fb[0] * cf * B.spec.hl + rb[0] * cr * B.spec.hw, pz = B.z + fb[1] * cf * B.spec.hl + rb[1] * cr * B.spec.hw;
      const pr = px * nX + pz * nZ; if (pr < best) { best = pr; cx = px; cz = pz; }
    }
  } else {
    let best = -1e9;
    for (const [cf, cr] of CORN) {
      const px = A.x + fa[0] * cf * A.spec.hl + ra[0] * cr * A.spec.hw, pz = A.z + fa[1] * cf * A.spec.hl + ra[1] * cr * A.spec.hw;
      const pr = px * nX + pz * nZ; if (pr > best) { best = pr; cx = px; cz = pz; }
    }
  }
  const mA = A.spec.mass + A.fuel, mB = B.spec.mass + B.fuel;
  const iA = A.isPace || A.parked ? 0 : 1 / mA, iB = B.isPace || B.parked ? 0 : 1 / mB;
  const IA = A.spec.Iz, IB = B.spec.Iz;
  // positional correction
  const tot = iA + iB || 1;
  const corr = Math.max(0, minO - 0.005);
  A.x -= nX * corr * iA / tot; A.z -= nZ * corr * iA / tot;
  B.x += nX * corr * iB / tot; B.z += nZ * corr * iB / tot;
  const oax = cx - A.x, oaz = cz - A.z, obx = cx - B.x, obz = cz - B.z;
  const vax = A.vx + A.yawRate * oaz, vaz = A.vz - A.yawRate * oax;
  const vbx = B.vx + B.yawRate * obz, vbz = B.vz - B.yawRate * obx;
  const rvx = vbx - vax, rvz = vbz - vaz;
  const vn = rvx * nX + rvz * nZ;
  if (vn >= 0) return;
  // bump-draft: nose-to-tail along the cars' axes with small offset -> push through the CG (little yaw upset)
  const along = Math.abs(nX * fa[0] + nZ * fa[1]) > 0.85 && Math.abs(fa[0] * fb[0] + fa[1] * fb[1]) > 0.96;
  let yawK = 1;
  if (along) {
    const offA = Math.abs((cx - A.x) * ra[0] + (cz - A.z) * ra[1]);
    const offB = Math.abs((cx - B.x) * rb[0] + (cz - B.z) * rb[1]);
    const off = Math.min(offA, offB);
    yawK = off < 0.45 ? 0.08 : off < 0.8 ? 0.35 : 1;
  }
  let cA = (nX * oaz - nZ * oax) * yawK, cB = (nX * obz - nZ * obx) * yawK;
  if (!iA) cA = 0; if (!iB) cB = 0;
  const kk = iA + iB + cA * cA / IA * (iA ? 1 : 0) + cB * cB / IB * (iB ? 1 : 0);
  const e = along ? 0.05 : 0.18;
  const J = -(1 + e) * vn / kk;
  A.vx -= J * nX * iA; A.vz -= J * nZ * iA; B.vx += J * nX * iB; B.vz += J * nZ * iB;
  if (iA) A.yawRate -= J * cA / IA * 0.7;
  if (iB) B.yawRate += J * cB / IB * 0.7;
  // friction
  let tx = rvx - vn * nX, tz = rvz - vn * nZ;
  const tl = Math.hypot(tx, tz);
  if (tl > 0.02) {
    tx /= tl; tz /= tl;
    const kt = iA + iB;
    const Jt = Math.min(0.25 * J, tl / (kt || 1));
    A.vx += Jt * tx * iA; A.vz += Jt * tz * iA; B.vx -= Jt * tx * iB; B.vz -= Jt * tz * iB;
  }
  const dvA = J * iA, dvB = J * iB;
  const thr = along ? 4.5 : 2.2;
  // AI-vs-AI rubbing is forgiven a little more (keeps fields intact; the player's own hits count in full)
  const aiK = A.isPlayer || B.isPlayer ? 1 : (W.aiDamageK ?? 0.5);
  if (dvA > thr) addDamage(A, W, (dvA - thr) * 0.03 * aiK, "contact");
  if (dvB > thr) addDamage(B, W, (dvB - thr) * 0.03 * aiK, "contact");
  A.lastHit = B.lastHit = W.time;
  A.hitImpulse = Math.max(A.hitImpulse, dvA); B.hitImpulse = Math.max(B.hitImpulse, dvB);
  A.lastContact = B; B.lastContact = A;
  if (W.events && J / Math.min(mA, mB) > 0.6) W.events.push({ type: "collision", car: A, other: B, impulse: J / Math.min(mA, mB), x: cx, y: (A.y + B.y) / 2, z: cz, bump: along && yawK < 0.5 });
  if (W.stats) { W.stats.contacts++; if (!along || yawK >= 0.5) W.stats.hardContacts += J / Math.min(mA, mB) > 3 ? 1 : 0; }
}

// ---------------------------------------------------------------------------------------------
// draft / dirty air / push (once per DT)
// ---------------------------------------------------------------------------------------------
function computeAero(W) {
  const T = W.T, list = W._sorted;
  list.length = 0;
  for (const c of W.cars) if (!c.hidden && !c.retired && !c.inPitLane) list.push(c);
  list.sort((p, q) => p.s - q.s);
  const n = list.length;
  for (const c of list) { c._draftRaw = 0; c.dirty = 0; c.push = 0; }
  for (let ii = 0; ii < n; ii++) {
    const c = list[ii], ae = c.spec.aero;
    const range = ae.draftRange, drange = ae.dirtyRange;
    for (let k = 1; k < n; k++) {
      const o = list[(ii + k) % n];
      const d = dS(T, c.s, o.s);
      if (d <= 0) continue;
      if (d > range) break;
      const dl = Math.abs(o.lat - c.lat);
      const latF = clamp(1 - (dl - 0.7) / 1.7, 0, 1);
      if (latF <= 0) continue;
      const f = d < 3 ? 0 : Math.pow(clamp(1 - (d - 5) / (range - 5), 0, 1), 1.15);
      if (f * latF > c._draftRaw) { c._draftRaw = f * latF; c._draftAhead = o; }
      if (d < drange) {
        const fd = (1 - d / drange) * clamp(1 - (dl - 1.0) / 2.2, 0, 1);
        if (fd > c.dirty) c.dirty = fd;
      }
      if (d < 10 && latF > 0.5) o.push = Math.max(o.push, (1 - d / 10) * latF);
    }
  }
  // pack amplification from the front of each line backward: a car in a long line gets a bit more
  for (let ii = n - 1; ii >= 0; ii--) {
    const c = list[ii];
    const spdK = smoothstep(16, 30, c.speed || 0);
    c._draftRaw *= spdK;
    c.dirty *= spdK;
    c.push *= spdK;
    let eff = c._draftRaw;
    if (eff > 0 && c._draftAhead) eff *= 1 + c.spec.aero.pack * clamp(c._draftAhead.drafting || 0, 0, 1);
    c.draftEff = clamp(eff, 0, 1.4);
    c.drafting = clamp(c._draftRaw, 0, 1);
  }
  for (const c of W.cars) if (c.hidden || c.retired || c.inPitLane) { c.draftEff = 0; c.drafting = 0; c.dirty = 0; c.push = 0; }
}

function collideAll(W) {
  const T = W.T, list = W._sorted;
  const n = list.length;
  for (let ii = 0; ii < n; ii++) {
    const A = list[ii];
    if (A.noCollide || A.ghost) continue;
    for (let k = 1; k < n; k++) {
      const B = list[(ii + k) % n];
      const d = dS(T, A.s, B.s);
      if (d < 0 || d > 9) break;
      if (B.noCollide || B.ghost) continue;
      collidePair(A, B, W);
    }
  }
  // cars in the pit lane only collide among themselves (simple O(n^2) on the few there)
  // (pit lane: cars ghost through each other - the AI queues, and it keeps busy stops fair)
}

// ---------------------------------------------------------------------------------------------
// world step: W = { T, cars, time, events, fuelMult, tyreMult, damageMult }
// ---------------------------------------------------------------------------------------------
export function createWorld(T, opts = {}) {
  return { T, cars: [], time: 0, events: [], fuelMult: opts.fuelMult ?? 1, tyreMult: opts.tyreMult ?? 1, damageMult: opts.damageMult ?? 1, allowRetire: true, _sorted: [], stats: { contacts: 0, hardContacts: 0 } };
}

export function stepWorld(W, dt = DT) {
  const h = dt / SUBSTEPS;
  computeAero(W);
  for (const c of W.cars) {
    if (c.hidden) continue;
    if (c.parked) { holdParked(c, W); continue; }
    for (let k = 0; k < SUBSTEPS; k++) stepCar(c, W, h);
  }
  collideAll(W);
  for (const c of W.cars) {
    if (c.hidden) continue;
    postStep(c, W, dt);
  }
  W.time += dt;
}

function holdParked(c, W) {
  trackQuery(W.T, c.x, c.z, c.s, c.q);
  c.s = c.q.s; c.lat = c.q.lat; c.y = c.q.h;
  frame(c);
  c.vx = c.vy = c.vz = 0; c.yawRate = 0; c.speed = 0; c.vf = c.vr = 0;
  for (let w = 0; w < 4; w++) { c.omega[w] = 0; c.slip[w] = 0; }
  c.throttle = 0; c.brake = 1;
  const en = c.spec.engine;
  c.rpm = approach(c.rpm, en.idle + (en.maxRpm * 0.5 - en.idle) * sat(c.input.throttle), 8000, DT);
}

function postStep(c, W, dt) {
  const sp = c.spec, ty = sp.tyre;
  const vPlane = Math.hypot(c.vf || 0, c.vr || 0);
  c.speed = vPlane;
  c.kph = vPlane * 3.6;
  if (vPlane > c.topSpeed) c.topSpeed = vPlane;
  c.dist += vPlane * dt;
  c.onTrack = c.q.onTrack;
  c.inPitLane = !!c.q.inPit;
  // tyre temperature + wear from accumulated slip energy
  const vcool = 1 + vPlane / 30;
  for (let w = 0; w < 4; w++) {
    const P = c.slipPow[w] / dt; // W
    c.slipPow[w] = 0;
    // heating ~ sqrt(slip power), Newtonian cooling toward ambient (faster at speed)
    c.tyreTemp[w] += (Math.sqrt(P) * ty.heat - (c.tyreTemp[w] - 25) * ty.cool * vcool) * dt;
    c.tyreTemp[w] = clamp(c.tyreTemp[w], 20, 160);
    c.tyreWear[w] = clamp(c.tyreWear[w] + P * ty.wear * (W.tyreMult ?? 1) * dt, 0, 1);
    c.brakeTemp[w] += (c.brake * vPlane * 2.2 - (c.brakeTemp[w] - 120) * 0.08) * dt;
  }
  // fuel
  if (!c.isPace) c.fuel = Math.max(0, c.fuel - sp.fuelRate * (0.08 + 0.92 * c.throttle) * (c.rpm / sp.engine.maxRpm) * (W.fuelMult ?? 1) * dt);
  // body pitch / roll (visual): spring-damper toward accel-driven targets
  const rollT = -c.ayF * sp.rollGain, pitchT = -c.axF * sp.pitchGain;
  const kS = 260, kD = 22;
  c.brv += ((rollT - c.bodyRoll) * kS - c.brv * kD) * dt; c.bodyRoll += c.brv * dt;
  c.bpv += ((pitchT - c.bodyPitch) * kS - c.bpv * kD) * dt; c.bodyPitch += c.bpv * dt;
  c.bodyRoll = clamp(c.bodyRoll, -0.12, 0.12); c.bodyPitch = clamp(c.bodyPitch, -0.08, 0.08);
  updatePose(c);
  // kerb event (audio)
  if (W.events && vPlane > 12) {
    let onKerb = false;
    for (let w = 0; w < 4; w++) if (c._surfIdx && c._surfIdx[w] === S_KERB) onKerb = true;
    if (onKerb && !c._wasKerb) W.events.push({ type: "kerb", car: c, speed: vPlane });
    c._wasKerb = onKerb;
  }
  c.hitImpulse *= 0.9;
  // overtake boost energy recharge (formula)
  if (!c.boost) c.boostEnergy = Math.min(1, c.boostEnergy + dt * 0.02);
}

// reset a car to the track (recovery): centre-ish of the road at s, facing forward, stopped
export function resetToTrack(c, W, s, lat = 0) {
  placeCar(c, W.T, s, lat, 0);
  c.airborne = false;
  c.yawRate = 0;
}

// handy helpers for the HUD / tests
export function carForwardSpeed(c) { return c.vf || 0; }
export function driftAngle(c) { return Math.atan2(c.vr || 0, Math.max(Math.abs(c.vf || 0), 0.5)); }
export { SURF_GRIP };
