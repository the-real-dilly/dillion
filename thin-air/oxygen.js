// THIN AIR — oxygen and hypoxia. DOM-free.
//
// Tank: c.o2 0..1 (one bottle). Regulator: c.flowSet 0..4 (keys 1-4 / wheel); c.o2Flow = flowSet/4.
// Hypoxia (0..1) is a function of altitude, flow, exertion and time spent high.
// At high hypoxia the HUD gauge lies: c.o2Shown drifts away from the true c.o2.

import { clamp, lerp, smoothstep } from "./util.js?v=20261216133009";

export const O2 = {
  RATE: 0.0019, // tank fraction per second per flow step (tuned for brisk 11-15 min climb)
  FLOW_BENEFIT: 520, // displayed metres of "effective altitude" removed per flow step
  HYP_START: 5300, // effective altitude where hypoxia begins (upper Icefall reaches ~0.22)
  HYP_SPAN: 2500, // ... and reaches 1
  UP: 0.11, // hypoxia rise rate /s
  DOWN: 0.095, // hypoxia recovery rate /s (crisp response when turning up O2)
  LIE_FROM: 0.52, // hypoxia above which the gauge starts to lie
  SWAP_TIME: 1.25, // seconds to swap a bottle
  MAX_SPARES: 3,
};

export function initOxygen(c, o2 = 1, flowSet = 0, spares = 1) {
  c.o2 = o2;
  c.flowSet = flowSet;
  c.o2Flow = flowSet / 4;
  c.o2Shown = o2;
  c.bottles = spares;
  c.hypoxia = 0;
  c.timeHigh = 0;
  c.o2Used = 0;
  c._lie = { off: 0, vel: 0, stuck: 0, stuckVal: 0, seed: (c.id * 7919 + 13) % 1000 };
  c.swapT = 0;
}

/** Steady-state hypoxia target for given conditions. */
export function hypoxiaTarget(alt, flowSet, o2, exertion, timeHigh, diffMul = 1) {
  const benefit = o2 > 0 ? flowSet * O2.FLOW_BENEFIT : 0;
  const altEff = alt - benefit;
  const base = clamp((altEff - O2.HYP_START) / O2.HYP_SPAN);
  const shaped = base * (0.78 + 0.3 * exertion) + timeHigh * 0.1 * smoothstep(0.1, 0.4, base);
  return clamp(shaped * diffMul);
}

/**
 * Advance one climber's oxygen. ctx: { alt, dt, diff:{hyp, o2}, rng, onEvent(type,data) }.
 * Returns true when the tank ran dry this step.
 */
export function stepOxygen(c, dt, ctx) {
  const diff = ctx.diff;
  // bottle swap in progress
  if (c.swapT > 0) {
    c.swapT -= dt;
    if (c.swapT <= 0) {
      c.o2 = 1;
      c.bottles = Math.max(0, c.bottles - 1);
      ctx.onEvent && ctx.onEvent("o2swap", { id: c.id });
    }
  }
  const flow = c.o2 > 0 ? c.flowSet : 0;
  c.o2Flow = c.flowSet / 4;
  let dry = false;
  if (flow > 0 && c.swapT <= 0) {
    const use = flow * O2.RATE * (0.7 + 0.6 * c.exertion) * diff.o2 * dt;
    c.o2 = Math.max(0, c.o2 - use);
    c.o2Used += use;
    if (c.o2 <= 0) {
      dry = true;
      if (c.bottles > 0) c.swapT = O2.SWAP_TIME;
    }
  }
  // effective altitude & time spent high
  const altEff = ctx.alt - (c.o2 > 0 ? c.flowSet * O2.FLOW_BENEFIT : 0);
  if (altEff > 7300) c.timeHigh = Math.min(1, c.timeHigh + dt / 600);
  else c.timeHigh = Math.max(0, c.timeHigh - dt / 900);
  const target = hypoxiaTarget(ctx.alt, c.flowSet, c.o2, c.exertion, c.timeHigh, diff.hyp);
  if (c.hypoxiaLock != null) c.hypoxia = c.hypoxiaLock;
  else if (target > c.hypoxia) c.hypoxia = Math.min(target, c.hypoxia + O2.UP * dt);
  else c.hypoxia = Math.max(target, c.hypoxia - O2.DOWN * dt);

  // the lying gauge
  const L = c._lie;
  const amt = clamp((c.hypoxia - O2.LIE_FROM) / (1 - O2.LIE_FROM));
  if (amt <= 0) {
    L.off *= Math.exp(-dt * 2);
    L.stuck = 0;
  } else {
    const r = ctx.rng;
    // mean-reverting drift biased high: "you have more than you think"
    const bias = 0.28 * amt;
    L.vel += ((bias - L.off) * 0.25 + (r.next() - 0.5) * 0.9 * amt) * dt;
    L.vel *= Math.exp(-dt * 0.8);
    L.off = clamp(L.off + L.vel * dt, -0.2, 0.45);
    if (L.stuck > 0) L.stuck -= dt;
    else if (r.chance(dt * 0.05 * amt)) { L.stuck = 5 + r.next() * 7; L.stuckVal = clamp(c.o2 + L.off); }
  }
  c.o2Shown = L.stuck > 0 ? L.stuckVal : clamp(c.o2 + L.off * amt);
  return dry;
}

export function setFlow(c, v) {
  c.flowSet = clamp(Math.round(v), 0, 4);
  c.o2Flow = c.flowSet / 4;
}
