// THIN AIR — the hallucination director. DOM-free.
// Local to the viewer: never shared state, never read by the AI. One director per local player.
// A seeded, per-section director spawns gags/traps/lures/voices; frequency and boldness scale
// with hypoxia. Instances spawn mid-distance in view (sometimes in impossible places), shimmer,
// and fade if you walk up to them or stare too long. PING (Q) asks the team: the AI answers
// "Where? There's nothing there." for a hallucination.

import { clamp, lerp, smoothstep, makeRng, hashStr, yawOf, len2 } from "./util.js?v=20261215172834";

// Placeholder list with the same shape as the art module's HALLUCINATIONS.
// INTEGRATION: hallucinations.HALLUCINATIONS (art) replaces this list (createDirector({list})).
export const PLACEHOLDER_HALLUCINATIONS = [
  { id: "pickle-deckchair", kind: "gag", minHypoxia: 0.18, scale: 1.6, sound: "beach", desc: "A giant pickle lounging in a deckchair under a beach umbrella, cocoa in hand." },
  { id: "phone-box", kind: "gag", minHypoxia: 0.22, scale: 1.2, sound: "phone", desc: "A red phone box, ringing." },
  { id: "hotdog-cart", kind: "gag", minHypoxia: 0.24, scale: 1.1, sound: "sizzle", desc: "A steaming hot-dog cart with no vendor." },
  { id: "flamingo-float", kind: "gag", minHypoxia: 0.2, scale: 1.4, sound: "squeak", desc: "An inflatable flamingo pool float." },
  { id: "self-piano", kind: "gag", minHypoxia: 0.34, scale: 1.2, sound: "piano", desc: "A grand piano playing itself." },
  { id: "knitting-granny", kind: "gag", minHypoxia: 0.36, scale: 1.0, sound: "humming", desc: "A granny knitting in a rocking chair. She waves." },
  { id: "air-vending", kind: "gag", minHypoxia: 0.26, scale: 1.1, sound: "hum", desc: "A vending machine selling AIR." },
  { id: "arcade-cabinet", kind: "gag", minHypoxia: 0.32, scale: 1.1, sound: "arcade", desc: "A glowing arcade cabinet." },
  { id: "snowman-dj", kind: "gag", minHypoxia: 0.42, scale: 1.3, sound: "dj", desc: "A snowman DJ booth with lights." },
  { id: "penguin-waiter", kind: "gag", minHypoxia: 0.26, scale: 1.0, sound: "clink", desc: "A penguin waiter with a tray." },
  { id: "snow-lighthouse", kind: "gag", minHypoxia: 0.46, scale: 3.0, sound: "horn", desc: "A lighthouse standing in the snow." },
  { id: "picnic-blanket", kind: "gag", minHypoxia: 0.22, scale: 1.2, sound: "birds", desc: "A sunlit picnic blanket." },
  { id: "floating-goldfish", kind: "gag", minHypoxia: 0.38, scale: 0.9, sound: "bubble", desc: "A goldfish bowl floating at head height." },
  { id: "camel", kind: "gag", minHypoxia: 0.42, scale: 1.4, sound: "grunt", desc: "A camel, unbothered." },
  { id: "lonely-door", kind: "gag", minHypoxia: 0.42, scale: 1.2, sound: "creak", desc: "A front door standing alone, ajar, warm light behind it." },
  { id: "voices-calling", kind: "voice", minHypoxia: 0.3, scale: 1, sound: "voices", desc: "Distant voices calling your name." },
  { id: "phantom-teammate", kind: "lure", minHypoxia: 0.28, scale: 1, sound: "shout", desc: "A teammate waving from a ledge off-route." },
  { id: "fake-ladder", kind: "trap", minHypoxia: 0.18, scale: 1, sound: "creak", desc: "A ladder over a crevasse. It isn't there." },
  { id: "fake-fixed-rope", kind: "trap", minHypoxia: 0.24, scale: 1, sound: null, desc: "A fixed rope. Your clip closes on nothing." },
  { id: "fake-o2-cache", kind: "trap", minHypoxia: 0.26, scale: 1, sound: null, desc: "An O2 cache. It's empty — it was never there." },
  { id: "false-summit-flag", kind: "trap", minHypoxia: 0.4, scale: 1.4, sound: "flap", desc: "A summit flag on a cornice that isn't the summit." },
  { id: "fake-tent-lights", kind: "lure", minHypoxia: 0.32, scale: 1, sound: "voices", desc: "Warm tent lights off-route." },
];

/** Map an entry to its gameplay behaviour (works with art ids too, by keyword). */
export function trapKind(e) {
  const id = (e.id || "").toLowerCase();
  if (e.trap) return e.trap;
  if (e.kind === "voice") return "voice";
  if (id.includes("ladder")) return "ladder";
  if (id.includes("rope")) return "rope";
  if (id.includes("cache") || id.includes("o2")) return "cache";
  if (id.includes("flag") || id.includes("summit")) return "flag";
  if (id.includes("tent") || id.includes("camp")) return "tents";
  if (id.includes("teammate") || id.includes("phantom") || id.includes("mate")) return "mate";
  if (e.kind === "trap" || e.kind === "lure") return "mate";
  return null; // pure gag
}

export function createDirector({ list = PLACEHOLDER_HALLUCINATIONS, seed = 1, M }) {
  const D = {
    list, M, seed,
    active: [],
    rng: makeRng(seed),
    section: 0,
    nextT: 14,
    t: 0,
    uid: 1,
    stats: { spawned: 0, spotted: 0, fooled: 0 },
    /** Fake ladders (local only) the climber controller may step on. */
    ladders: [],
    ropes: [],
    caches: [],
    voice: null,
    log: [],
  };

  D.reset = (section) => {
    D.section = section;
    D.rng = makeRng((seed ^ hashStr("sec" + section)) >>> 0);
    D.active.length = 0;
    D.ladders.length = 0; D.ropes.length = 0; D.caches.length = 0;
    D.nextT = 10 + D.rng.next() * 10;
    D.t = 0;
    D.voice = null;
  };

  const eligible = (h, ctx) =>
    D.list.filter((e) => {
      if (e.minHypoxia > h + 1e-6) return false;
      const k = trapKind(e);
      if (k === "ladder") return D.section === 0 && findCrevasseForLadder(ctx) != null;
      if (k === "rope") return D.section >= 1;
      if (k === "cache") return D.section >= 1;
      if (k === "flag") return D.section >= 3;
      if (k === "tents") return D.section >= 2 && ctx.night > 0.35;
      if (k === "mate") return D.section >= 1;
      return true;
    });

  function findCrevasseForLadder(ctx) {
    const v = ctx.viewer;
    let best = null, bd = 1e9;
    for (const cv of M.crevasses) {
      if (cv.hidden || cv.ladder) continue;
      const d = len2(cv.x - v.x, cv.z - v.z);
      if (d < 14 || d > 70) continue;
      const ang = Math.abs(angleTo(ctx, cv.x, cv.z));
      if (ang > 0.9) continue;
      if (d < bd) { bd = d; best = cv; }
    }
    return best;
  }
  function angleTo(ctx, x, z) {
    const v = ctx.viewPos || ctx.viewer;
    const want = Math.atan2(x - v.x, z - v.z);
    const have = Math.atan2(ctx.viewDir[0], ctx.viewDir[2]);
    let a = want - have;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function place(e, ctx, h) {
    const r = D.rng, v = ctx.viewer;
    const k = trapKind(e);
    const inst = {
      uid: D.uid++, id: e.id, kind: e.kind, trap: k, entry: e,
      x: 0, y: 0, z: 0, yaw: 0, scale: e.scale || 1,
      born: D.t, life: lerp(22, 45, r.next()), alpha: 0, fading: false, gone: false,
      impossible: false, spotted: false, fooled: false, stareT: 0, minDist: 1e9,
    };
    const fwd = Math.atan2(ctx.viewDir[0], ctx.viewDir[2]);
    const q = M.routeQuery(v.x, v.z, v.routeS);
    const rp = M.routeAt(q.s);
    if (k === "ladder") {
      const cv = findCrevasseForLadder(ctx);
      if (!cv) return null;
      // span across the crevasse at the point nearest the viewer
      const a = clamp((v.x - cv.x) * cv.ax + (v.z - cv.z) * cv.az, -cv.len / 2 + 2, cv.len / 2 - 2);
      const cx = cv.x + cv.ax * a, cz = cv.z + cv.az * a;
      const half = cv.width / 2 + 0.9;
      const ex = -cv.az, ez = cv.ax;
      const A = [cx - ex * half, 0, cz - ez * half], B = [cx + ex * half, 0, cz + ez * half];
      A[1] = M.height(A[0], A[2]) + 0.15; B[1] = M.height(B[0], B[2]) + 0.15;
      inst.x = cx; inst.z = cz; inst.y = (A[1] + B[1]) / 2;
      inst.ladder = { kind: "ladder", id: "fake-" + inst.uid, a: A, b: B, len: Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), crevasse: cv.id, real: false, uid: inst.uid };
      inst.yaw = Math.atan2(ex, ez);
      inst.life = 60;
      D.ladders.push(inst.ladder);
    } else if (k === "rope") {
      const s0 = q.s + 10 + r.next() * 14;
      const p = M.routeAt(s0);
      const side = r.sign();
      const off = 3.5 + r.next() * 3;
      const pts = [];
      for (let kk = 0; kk <= 8; kk++) {
        const pp = M.routeAt(s0 + kk * 2);
        const x = pp.x + pp.rx * off * side, z = pp.z + pp.rz * off * side;
        pts.push([x, M.height(x, z) + 0.4, z]);
      }
      inst.x = pts[0][0]; inst.y = pts[0][1]; inst.z = pts[0][2];
      inst.rope = { kind: "fixed-rope", id: "fake-" + inst.uid, points: pts, real: false, uid: inst.uid };
      inst.life = 50;
      D.ropes.push(inst.rope);
    } else if (k === "cache") {
      const p = M.routeAt(q.s + 14 + r.next() * 18);
      const side = r.sign();
      const off = 5 + r.next() * 9;
      inst.x = p.x + p.rx * off * side; inst.z = p.z + p.rz * off * side;
      inst.y = M.height(inst.x, inst.z);
      inst.life = 55;
      D.caches.push(inst);
    } else if (k === "mate" || k === "tents" || k === "flag") {
      const p = M.routeAt(q.s + 25 + r.next() * 35);
      let side = r.sign(), off = 20 + r.next() * 30;
      if (k === "flag" && D.section === 4) { side = 1; off = 9 + r.next() * 5; } // out on the cornice side
      inst.x = p.x + p.rx * off * side; inst.z = p.z + p.rz * off * side;
      inst.y = M.height(inst.x, inst.z);
      if (k === "flag" && D.section === 4) inst.y = Math.max(inst.y, p.y + 2);
      inst.yaw = Math.atan2(v.x - inst.x, v.z - inst.z);
      inst.life = 45;
    } else if (k === "voice") {
      const ang = fwd + Math.PI + (r.next() - 0.5) * 1.5;
      inst.x = v.x + Math.sin(ang) * 30; inst.z = v.z + Math.cos(ang) * 30; inst.y = v.y + 3;
      inst.life = 7;
      D.voice = inst;
    } else {
      // gag: mid-distance, in view
      const ang = fwd + (r.next() - 0.5) * lerp(0.9, 1.4, h);
      const dist = lerp(24, 70, r.next());
      inst.x = v.x + Math.sin(ang) * dist; inst.z = v.z + Math.cos(ang) * dist;
      inst.y = M.height(inst.x, inst.z);
      inst.yaw = Math.atan2(v.x - inst.x, v.z - inst.z) + (r.next() - 0.5) * 0.8;
      if (r.chance(0.12 + 0.5 * h)) {
        inst.impossible = true;
        inst.y += 5 + r.next() * 16 * h;
        inst.tilt = (r.next() - 0.5) * 0.8;
      }
    }
    return inst;
  }

  function spawn(e, ctx, h) {
    const inst = place(e, ctx, h);
    if (!inst) return null;
    D.active.push(inst);
    D.stats.spawned++;
    D.log.push({ t: D.t, id: inst.id, trap: inst.trap });
    ctx.onEvent && ctx.onEvent("hallucination", { id: inst.id, uid: inst.uid, pos: [inst.x, inst.y, inst.z], on: true, sound: inst.entry.sound, kind: inst.kind });
    return inst;
  }

  function remove(inst, ctx) {
    inst.gone = true;
    D.ladders = D.ladders.filter((L) => L.uid !== inst.uid);
    D.ropes = D.ropes.filter((R) => R.uid !== inst.uid);
    D.caches = D.caches.filter((C) => C.uid !== inst.uid);
    if (D.voice === inst) D.voice = null;
    ctx.onEvent && ctx.onEvent("hallucination", { id: inst.id, uid: inst.uid, pos: [inst.x, inst.y, inst.z], on: false });
  }

  D.fooled = (inst, ctx, msg) => {
    if (!inst || inst.fooled) return;
    inst.fooled = true;
    D.stats.fooled++;
    inst.fading = true;
    if (msg && ctx.toast) ctx.toast(msg, "halluc");
  };

  /**
   * ctx: { t, dt, viewer (local climber), viewPos [camera xyz as {x,y,z}], viewDir [x,y,z] unit,
   *        hypoxia, night, onEvent(type,data), toast(text,kind) }
   */
  D.update = (dt, ctx) => {
    D.t += dt;
    const v = ctx.viewer;
    const h = ctx.hypoxia;
    // spawn
    if (h >= 0.17 && v.mode !== "fall" && v.mode !== "down") {
      D.nextT -= dt;
      const maxN = 1 + Math.floor(h * 2.8);
      const live = D.active.filter((a) => !a.gone && !a.fading).length;
      if (D.nextT <= 0 && live < maxN) {
        const pool = eligible(h, ctx);
        const e = D.rng.weighted(pool, (x) => {
          const k = trapKind(x);
          if (k === null) return 1.0;
          if (k === "voice") return 0.55;
          if (k === "ladder") return 2.4;
          if (k === "flag") return D.section === 4 ? 1.7 : 0.5;
          return 0.95;
        });
        if (e) spawn(e, ctx, h);
        const mean = lerp(34, 9, smoothstep(0.17, 0.85, h));
        D.nextT = mean * (0.6 + D.rng.next() * 0.8);
      }
    }
    // update instances
    const vp = ctx.viewPos || v;
    const vd = ctx.viewDir;
    for (const a of D.active) {
      if (a.gone) continue;
      const age = D.t - a.born;
      const d = Math.hypot(a.x - v.x, a.z - v.z);
      a.minDist = Math.min(a.minDist, d);
      // stare detection
      const tx = a.x - vp.x, ty = a.y + 1.2 - vp.y, tz = a.z - vp.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const cos = (tx * vd[0] + ty * vd[1] + tz * vd[2]) / tl;
      if (cos > Math.cos(0.1) && a.trap !== "voice") a.stareT += dt; else a.stareT = Math.max(0, a.stareT - dt * 0.5);
      const approach = a.trap === null ? 11 : a.trap === "ladder" || a.trap === "rope" ? 0 : 7;
      if (!a.fading) {
        if (age > a.life) a.fading = true;
        if (a.trap === null && a.stareT > 2.8) a.fading = true;
        if (approach > 0 && d < approach) {
          a.fading = true;
          if (a.trap === "mate") D.fooled(a, ctx, "The waving figure dissolves into spindrift.");
          if (a.trap === "tents") D.fooled(a, ctx, "The tent lights blink out. There was never a camp here.");
          if (a.trap === "flag") D.fooled(a, ctx, "No flag. No summit. Just a cornice and a long way down.");
        }
      }
      a.alpha = a.fading ? Math.max(0, a.alpha - dt / 1.1) : Math.min(1, a.alpha + dt / 1.6);
      a.shimmer = 0.5 + 0.5 * Math.sin(D.t * 5.3 + a.uid);
      if (a.fading && a.alpha <= 0) remove(a, ctx);
    }
    D.active = D.active.filter((a) => !a.gone);
  };

  /** Force a hallucination by id (test API / debug). */
  D.force = (id, ctx) => {
    const e = D.list.find((x) => x.id === id) || D.list.find((x) => trapKind(x) === id) || D.list[0];
    const inst = spawn(e, ctx, Math.max(0.5, ctx.hypoxia));
    if (!inst) {
      // traps that need context fall back to a gag at the same spot
      return spawn(D.list.find((x) => trapKind(x) === null) || D.list[0], ctx, 0.6);
    }
    return inst;
  };

  /** Ping cone query: nearest visible hallucination within `cone` radians of the ray. */
  D.pingQuery = (origin, dir, cone = 0.12) => {
    let best = null, bc = Math.cos(cone);
    for (const a of D.active) {
      if (a.gone || a.alpha < 0.15 || a.trap === "voice") continue;
      const tx = a.x - origin.x, ty = a.y + 1.2 * a.scale - origin.y, tz = a.z - origin.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const sizeCone = Math.atan2(2.2 * a.scale, tl);
      const cos = (tx * dir[0] + ty * dir[1] + tz * dir[2]) / tl;
      const ang = Math.acos(clamp(cos, -1, 1));
      if (ang < cone + sizeCone && cos > bc - 0.2) {
        if (!best || ang < best.ang) best = { inst: a, ang, dist: tl };
      }
    }
    if (best) { best.inst._d = best.dist; best.inst._ang = best.ang; }
    return best ? best.inst : null;
  };

  D.spot = (inst) => {
    if (!inst || inst.spotted) return;
    inst.spotted = true;
    D.stats.spotted++;
    inst.fading = true;
  };

  D.nearFakeRope = (x, z, r = 2.5) => {
    for (const R of D.ropes) for (const p of R.points) if (Math.hypot(p[0] - x, p[2] - z) < r) return D.active.find((a) => a.uid === R.uid);
    return null;
  };
  D.nearFakeCache = (x, z, r = 2.6) => D.caches.find((c) => !c.gone && Math.hypot(c.x - x, c.z - z) < r) || null;
  D.instForLadder = (L) => D.active.find((a) => a.ladder === L) || null;

  return D;
}
