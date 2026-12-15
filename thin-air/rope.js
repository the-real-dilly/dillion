// THIN AIR — the team rope. Position-based dynamics with intermediate nodes.
// DOM-free. Climber tie-in nodes are kinematic (pinned to the harness); intermediate nodes are
// light particles with gravity, inequality distance constraints (ropes don't push), ground
// collision and damping. The gameplay layer bounds climber separation (constrainTeam), so the
// rope can never be asked to stretch more than ROPE.MAX_STRETCH: no explosions.

import { clamp } from "./util.js?v=20261215172834";

export const ROPE = {
  SEG: 8, // metres of rope between two climbers (7-9 m)
  SUB: 4, // sub-segments per climber segment (3 intermediate nodes)
  ITER: 16,
  DAMP: 0.965,
  GRAV: 9.8,
  R: 0.06, // rope radius for ground collision
  HARNESS: 0.95, // tie-in height above the feet
  MAX_STRETCH: 0.15, // fraction of SEG allowed during a shock (dynamic rope stretch)
};

/** Create a rope through `n` climbers in order (index 0 = lead). Returns null for n < 2. */
export function createRope(n, seg = ROPE.SEG, sub = ROPE.SUB) {
  if (n < 2) return null;
  const count = (n - 1) * sub + 1;
  const r = {
    n, seg, sub, count,
    segments: n - 1,
    rest: seg / sub,
    points: new Float32Array(count * 3),
    prev: new Float32Array(count * 3),
    inv: new Float32Array(count), // inverse mass, 0 = pinned
    tension: new Float32Array(n - 1), // 0..1 per climber segment (render + HUD)
    length: new Float32Array(n - 1), // current path length per segment
    shock: new Float32Array(n - 1), // transient tension spikes (arrest jerks), decays
    nodeTension: new Float32Array(count - 1),
    maxStretch: 0,
    energy: 0,
    resets: 0,
  };
  for (let i = 0; i < count; i++) r.inv[i] = i % sub === 0 ? 0 : 1;
  return r;
}

/** Lay the rope straight between climbers (on spawn / teleport). */
export function resetRope(r, climbers, ground) {
  if (!r) return;
  for (let s = 0; s < r.segments; s++) {
    const a = climbers[s], b = climbers[s + 1];
    for (let k = 0; k <= r.sub; k++) {
      const i = s * r.sub + k;
      const t = k / r.sub;
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      let y = a.y + (b.y - a.y) * t + ROPE.HARNESS;
      if (ground) y = Math.max(y, ground(x, z) + ROPE.R);
      r.points[i * 3] = x; r.points[i * 3 + 1] = y; r.points[i * 3 + 2] = z;
    }
  }
  r.prev.set(r.points);
  r.tension.fill(0);
  r.shock.fill(0);
}

/**
 * Advance the rope. `climbers` in rope order; `ground(x,z)` returns the floor height (crevasses
 * already subtracted). Returns nothing; updates r.points / r.tension.
 */
export function stepRope(r, climbers, dt, ground) {
  if (!r) return;
  const P = r.points, Q = r.prev, inv = r.inv, sub = r.sub, rest = r.rest;
  const g = ROPE.GRAV * dt * dt;
  // pin climber nodes to harnesses
  for (let c = 0; c < r.n; c++) {
    const i = c * sub, cl = climbers[c];
    const hy = cl.y + (cl.mode === "down" || cl.mode === "fall" ? 0.4 : ROPE.HARNESS);
    Q[i * 3] = P[i * 3]; Q[i * 3 + 1] = P[i * 3 + 1]; Q[i * 3 + 2] = P[i * 3 + 2];
    P[i * 3] = cl.x; P[i * 3 + 1] = hy; P[i * 3 + 2] = cl.z;
  }
  // integrate free nodes (verlet)
  let energy = 0;
  const vmax = 25 * dt;
  for (let i = 0; i < r.count; i++) {
    if (inv[i] === 0) continue;
    const o = i * 3;
    let vx = (P[o] - Q[o]) * ROPE.DAMP, vy = (P[o + 1] - Q[o + 1]) * ROPE.DAMP, vz = (P[o + 2] - Q[o + 2]) * ROPE.DAMP;
    const vm = Math.hypot(vx, vy, vz);
    if (vm > vmax) { const k = vmax / vm; vx *= k; vy *= k; vz *= k; }
    energy += (vx * vx + vy * vy + vz * vz) / (dt * dt);
    Q[o] = P[o]; Q[o + 1] = P[o + 1]; Q[o + 2] = P[o + 2];
    P[o] += vx; P[o + 1] += vy - g; P[o + 2] += vz;
  }
  r.energy = 0.5 * 0.4 * energy; // ~0.4 kg per node

  // guard: a node far from its segment chord is reset (teleports, NaN)
  for (let s = 0; s < r.segments; s++) {
    const a = s * sub, b = a + sub;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
    const chord = Math.hypot(bx - ax, by - ay, bz - az);
    let bad = false;
    for (let k = 1; k < sub; k++) {
      const o = (a + k) * 3;
      const x = P[o], y = P[o + 1], z = P[o + 2];
      if (!Number.isFinite(x + y + z)) { bad = true; break; }
      const t = k / sub;
      const d = Math.hypot(x - (ax + (bx - ax) * t), y - (ay + (by - ay) * t), z - (az + (bz - az) * t));
      if (d > r.seg * 1.5 + chord) { bad = true; break; }
    }
    if (bad) {
      r.resets++;
      for (let k = 1; k < sub; k++) {
        const o = (a + k) * 3, t = k / sub;
        P[o] = Q[o] = ax + (bx - ax) * t; P[o + 1] = Q[o + 1] = ay + (by - ay) * t; P[o + 2] = Q[o + 2] = az + (bz - az) * t;
      }
    }
  }

  // constraints
  const N = r.count;
  for (let it = 0; it < ROPE.ITER; it++) {
    const fwd = (it & 1) === 0;
    for (let q = 0; q < N - 1; q++) {
      const i = fwd ? q : N - 2 - q, j = i + 1;
      const wi = inv[i], wj = inv[j], w = wi + wj;
      if (w === 0) continue;
      const oi = i * 3, oj = j * 3;
      const dx = P[oj] - P[oi], dy = P[oj + 1] - P[oi + 1], dz = P[oj + 2] - P[oi + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d <= rest || d < 1e-6) continue; // slack: ropes don't push
      const k = (d - rest) / (d * w);
      P[oi] += dx * k * wi; P[oi + 1] += dy * k * wi; P[oi + 2] += dz * k * wi;
      P[oj] -= dx * k * wj; P[oj + 1] -= dy * k * wj; P[oj + 2] -= dz * k * wj;
    }
    if (ground && (it === ROPE.ITER - 1 || (it & 3) === 3)) {
      for (let i = 0; i < N; i++) {
        if (inv[i] === 0) continue;
        const o = i * 3;
        const gy = ground(P[o], P[o + 2]) + ROPE.R;
        if (P[o + 1] < gy && gy - P[o + 1] > 1.0) {
          // deep penetration into a step (crevasse wall): it's a wall, not a floor — slide back sideways
          const gq = ground(Q[o], Q[o + 2]) + ROPE.R;
          if (gq < gy - 1.0 && P[o + 1] >= gq - 0.05) { P[o] = Q[o]; P[o + 2] = Q[o + 2]; continue; }
        }
        if (P[o + 1] < gy) {
          P[o + 1] = gy;
          // friction: kill horizontal velocity of resting nodes
          Q[o] = P[o] * 0.5 + Q[o] * 0.5;
          Q[o + 2] = P[o + 2] * 0.5 + Q[o + 2] * 0.5;
          if (Q[o + 1] < gy) Q[o + 1] = gy;
        }
      }
    }
  }

  // tension per climber segment from path length vs rest length
  let maxS = 0;
  for (let s = 0; s < r.segments; s++) {
    let L = 0;
    for (let k = 0; k < sub; k++) {
      const i = s * sub + k, o = i * 3, p = o + 3;
      const l = Math.hypot(P[p] - P[o], P[p + 1] - P[o + 1], P[p + 2] - P[o + 2]);
      r.nodeTension[i] = clamp((l - rest * 0.97) / (rest * 0.05));
      L += l;
    }
    r.length[s] = L;
    const stretch = L / r.seg - 1;
    if (stretch > maxS) maxS = stretch;
    r.shock[s] = Math.max(0, r.shock[s] - dt * 1.6);
    const base = clamp((L - r.seg * 0.93) / (r.seg * 0.07));
    r.tension[s] = clamp(Math.max(base, r.shock[s]));
  }
  r.maxStretch = Math.max(r.maxStretch * 0.999, maxS);
  r.curStretch = maxS;
}

/** Per-climber tension at the tie-in (max of adjacent segments). */
export function climberTension(r, idx) {
  if (!r) return 0;
  let t = 0;
  if (idx > 0) t = Math.max(t, r.tension[idx - 1]);
  if (idx < r.segments) t = Math.max(t, r.tension[idx]);
  return t;
}

/**
 * Gameplay-level team constraint: keeps consecutive climbers within `maxLen` (straight-line).
 * `weightOf(c)` returns 0 (anchored) .. 1 (free). Positions are corrected in XZ (and Y for
 * airborne/crevasse cases); callers re-snap grounded climbers to terrain afterwards.
 * Returns an array of per-segment overshoot (m) before correction.
 */
export function constrainTeam(climbers, maxLenFn, weightOf, iters = 3) {
  const n = climbers.length;
  const over = new Array(Math.max(0, n - 1)).fill(0);
  for (let it = 0; it < iters; it++) {
    for (let s = 0; s < n - 1; s++) {
      const a = climbers[s], b = climbers[s + 1];
      const maxLen = maxLenFn(s);
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d <= maxLen || d < 1e-6) continue;
      if (it === 0) over[s] = d - maxLen;
      let wa = weightOf(a, b, s), wb = weightOf(b, a, s);
      if (wa + wb === 0) { wa = wb = 0.5; }
      const k = (d - maxLen) / (d * (wa + wb));
      a.x += dx * k * wa; a.z += dz * k * wa;
      b.x -= dx * k * wb; b.z -= dz * k * wb;
      if (!a.grounded) a.y += dy * k * wa;
      if (!b.grounded) b.y -= dy * k * wb;
    }
  }
  return over;
}
