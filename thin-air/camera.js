// THIN AIR — camera rig: over-the-shoulder chase that frames the rope team, dramatic shots on
// falls / catches / team slides, optional first person, and a slow orbit for the title screen.

import { clamp, lerp, damp, wrapAngle } from "./util.js?v=20261210164520";

export function createCameraRig(camera, M) {
  const R = {
    yaw: 0, pitch: -0.34, dist: 8,
    mode: "chase", // chase | first | orbit | drama
    firstPerson: false,
    lastLook: -10,
    t: 0,
    shake: 0,
    drama: null, // { t, dur, focus:{x,y,z}, kind }
    pos: { x: 0, y: 0, z: 0 }, look: { x: 0, y: 0, z: 0 },
    dir: [0, 0, -1],
    sway: 0,
    orbitA: 0,
  };
  let init = false;

  R.addLook = (dx, dy) => {
    R.yaw -= dx;
    R.pitch = clamp(R.pitch - dy, -1.25, R.firstPerson ? 1.2 : 0.55);
    R.lastLook = R.t;
  };
  R.snapBehind = (yaw) => { R.yaw = yaw; R.pitch = -0.34; init = false; };
  R.startDrama = (kind, focus, dur = 2.6) => { R.drama = { kind, t: 0, dur, focus: { ...focus } }; R.shake = Math.max(R.shake, kind === "slide" ? 0.6 : 0.35); };
  R.bump = (a) => { R.shake = Math.max(R.shake, a); };
  R.setFirstPerson = (on) => { R.firstPerson = !!on; R.pitch = on ? 0.12 : -0.34; R.lastLook = R.t; };

  /** Move intent (world xz) from camera-relative stick axes. */
  R.moveFrom = (ax, ay) => {
    const s = Math.sin(R.yaw), c = Math.cos(R.yaw);
    // forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw)
    return [-s * ay + c * ax, -c * ay - s * ax];
  };

  function groundClamp(x, y, z, pad = 1.1) {
    const g = M.height(x, z) + pad;
    return y < g ? g : y;
  }

  R.update = (dt, sim, opts = {}) => {
    R.t += dt;
    const P = sim ? sim.player : null;
    const hyp = (opts.hypoxia || 0) * (opts.fx ?? 1);
    if (R.mode === "orbit" || !P) {
      // title orbit around the upper mountain
      R.orbitA += dt * 0.03;
      const c = M.camps[2];
      const cx = c.x, cz = c.z, r = 520;
      R.pos = { x: cx + Math.sin(R.orbitA) * r, y: c.y + 190, z: cz + Math.cos(R.orbitA) * r };
      R.pos.y = groundClamp(R.pos.x, R.pos.y, R.pos.z, 40);
      R.look = { x: 0, y: M.camps[5].y - 120, z: M.camps[5].z };
      apply();
      return;
    }
    const head = { x: P.x, y: P.y + 1.55, z: P.z };
    const fp = R.firstPerson && !R.drama && sim.phase === "climb";
    // auto-follow: drift behind the walking direction when the player isn't steering the camera
    if (!fp && R.t - R.lastLook > 1.6 && P.speed > 0.4 && P.mode !== "fall") {
      const target = Math.atan2(-(P.vx || 0), -(P.vz || 0));
      if (Math.hypot(P.vx || 0, P.vz || 0) > 0.3) R.yaw += wrapAngle(target - R.yaw) * Math.min(1, dt * 0.9);
    }
    if (!init) { init = true; R.pos = { x: head.x + Math.sin(R.yaw) * R.dist, y: head.y + 2.5, z: head.z + Math.cos(R.yaw) * R.dist }; }
    // team framing: pull back to fit the spread of the rope team
    let spread = 0, cx = 0, cy = 0, cz = 0, n = 0;
    for (const c of sim.climbers) { cx += c.x; cy += c.y; cz += c.z; n++; spread = Math.max(spread, Math.hypot(c.x - P.x, c.y - P.y, c.z - P.z)); }
    cx /= n; cy /= n; cz /= n;
    const wantDist = clamp(7 + spread * 0.3, 7, 13) * (P.mode === "ladder" ? 1.15 : 1);
    R.dist = damp(R.dist, wantDist, 2, dt);
    let look = { x: lerp(head.x, cx, 0.25), y: lerp(head.y, cy + 1.2, 0.2) + 0.3, z: lerp(head.z, cz, 0.25) };
    let yaw = R.yaw, pitch = R.pitch, dist = R.dist;
    const D = R.drama;
    if (D) {
      D.t += dt;
      const k = Math.sin(clamp(D.t / D.dur) * Math.PI); // ease in/out
      const f = D.focus;
      look = { x: lerp(look.x, (f.x + P.x) / 2, k * 0.8), y: lerp(look.y, (f.y + P.y) / 2 + 0.5, k * 0.8), z: lerp(look.z, (f.z + P.z) / 2, k * 0.8) };
      dist = lerp(dist, dist * (D.kind === "slide" ? 2.1 : 1.55), k);
      pitch = lerp(pitch, D.kind === "slide" ? -0.5 : -0.32, k);
      yaw = yaw + k * 0.55 * Math.sin(D.t * 0.6);
      if (D.t >= D.dur) R.drama = null;
    }
    // hypoxia sway (scaled by the accessibility setting)
    R.sway = Math.sin(R.t * 0.7) * 0.05 * hyp + Math.sin(R.t * 1.9) * 0.015 * hyp;
    let px, py, pz, lx, ly, lz;
    if (fp) {
      const yw = yaw + R.sway * 0.6;
      const cp = Math.cos(pitch);
      px = head.x - Math.sin(yw) * 0.2; py = head.y + 0.18; pz = head.z - Math.cos(yw) * 0.2;
      lx = px - Math.sin(yw) * cp * 10; ly = py + Math.sin(pitch) * 10; lz = pz - Math.cos(yw) * cp * 10;
      R.pos = { x: px, y: py, z: pz };
    } else {
      const cp = Math.cos(pitch);
      // shoulder offset to the right
      const sx = Math.cos(yaw) * 0.9, sz = -Math.sin(yaw) * 0.9;
      let tx = look.x + Math.sin(yaw) * cp * dist + sx;
      let tz = look.z + Math.cos(yaw) * cp * dist + sz;
      let ty = look.y - Math.sin(pitch) * dist + 0.6;
      // terrain collision: keep above the slope along the boom
      for (let k = 1; k <= 4; k++) {
        const f = k / 4;
        const bx = lerp(look.x, tx, f), bz = lerp(look.z, tz, f), by = lerp(look.y, ty, f);
        const g = M.height(bx, bz) + 0.9;
        if (by < g) ty += (g - by) / f;
      }
      ty = groundClamp(tx, ty, tz, 1.2);
      const kk = 1 - Math.exp(-dt * (D ? 3 : 7));
      R.pos = { x: lerp(R.pos.x, tx, kk), y: lerp(R.pos.y, ty, kk), z: lerp(R.pos.z, tz, kk) };
      R.pos.y = groundClamp(R.pos.x, R.pos.y, R.pos.z, 0.8);
      lx = look.x; ly = look.y; lz = look.z;
    }
    // shake
    R.shake = Math.max(0, R.shake - dt * 0.9);
    const s = R.shake * R.shake;
    R.look = { x: lx + (Math.random() - 0.5) * s, y: ly + (Math.random() - 0.5) * s, z: lz + (Math.random() - 0.5) * s };
    apply(R.sway);
  };

  function apply(roll = 0) {
    camera.position.set(R.pos.x, R.pos.y, R.pos.z);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(R.look.x, R.look.y, R.look.z);
    const dx = R.look.x - R.pos.x, dy = R.look.y - R.pos.y, dz = R.look.z - R.pos.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    R.dir = [dx / l, dy / l, dz / l];
  }

  /** The view the sim uses for hallucination framing and ping rays. */
  R.view = () => ({ pos: { x: R.pos.x, y: R.pos.y, z: R.pos.z }, dir: R.dir });
  return R;
}
