import { dt, ground, clamp, dist, limit, kits, materials, event, focus, drone } from "./world.mjs?v=1";
const ease = (x, y, s) => x + (y - x) * Math.min(1, dt * s);
export const inside = (c, x, z, r = 0) =>
  c.hp > 0 && Math.abs(c.x - x) < c.w + r && Math.abs(c.z - z) < c.d + r;
export function visible(w, a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  for (const c of w.cover) {
    if (!c.hp) continue;
    const ax = (c.x - c.w - a.x) / (dx || 1e-9),
      bx = (c.x + c.w - a.x) / (dx || 1e-9);
    const az = (c.z - c.d - a.z) / (dz || 1e-9),
      bz = (c.z + c.d - a.z) / (dz || 1e-9);
    const start = Math.max(0, Math.min(ax, bx), Math.min(az, bz));
    if (
      start < Math.min(1, Math.max(ax, bx), Math.max(az, bz)) &&
      a.y + 1.4 + (b.y - a.y) * start < ground(c.x, c.z) + c.h
    )
      return false;
  }
  return true;
}
// Integrate only the controlled actor for both prediction and authoritative ticks.
export function integrate(w, a, c) {
  if (!a.hp) return;
  const air = a.kind === "drone",
    car = a.kind === "truck",
    s = w.sky,
    kit = kits[a.kit];
  const run = c.fast && a.stamina > 3;
  a.yaw += c.turn * dt * (air ? 1.92 : car ? (1.28 * a.axle) / 100 : 2.42);
  const sin = Math.sin(a.yaw),
    cos = Math.cos(a.yaw);
  if (air) {
    const thrust = c.fast ? 38 : 23;
    a.vx = ease(a.vx, (sin * c.move + cos * c.slide * 0.7) * thrust + s.wind * 0.28, 5);
    a.vz = ease(a.vz, (-cos * c.move + sin * c.slide * 0.7) * thrust, 5);
    a.vy = ease(a.vy, c.lift * 13, 7);
    a.speed = Math.hypot(a.vx, a.vz);
    a.x = clamp(a.x + dt * a.vx, -limit, limit);
    a.z = clamp(a.z + dt * a.vz, -limit, limit);
    a.y = clamp(a.y + dt * a.vy, ground(a.x, a.z) + 0.85, ground(a.x, a.z) + 62);
    a.roll = ease(a.roll, -c.turn * 0.39 - c.slide * 0.25, 6);
    a.pitch = ease(a.pitch, -0.16 + 0.32 * c.lift - 0.06 * c.move, 6);
    a.charge = Math.max(0, a.charge - dt * (0.73 + a.speed * 0.036));
    return;
  }
  let stride = 0;
  if (car) {
    a.speed = ease(a.speed, a.fuel > 0 ? c.move * 20 * (0.2 + 0.008 * a.drive) * (1 - 0.28 * s.storm) : 0, 2);
    a.fuel = Math.max(0, a.fuel - dt * Math.abs(a.speed) * 0.064);
  } else {
    const amount = Math.max(1, Math.hypot(c.move, c.slide)),
      effort = run && (c.move || c.slide);
    const factor =
      (1 - kit.weight * 0.009) * (0.38 + a.legs * 0.0062) * (1 - a.fatigue * 0.003) * (1 + s.temp * 0.006);
    a.speed = ease(a.speed, (c.move / amount) * (run ? 8 : 4.6) * factor, 10);
    stride = (c.slide / amount) * 4.1 * factor;
    a.stamina = clamp(a.stamina + dt * (effort ? -(12 + kit.weight * 0.31) : 10), 0, 100);
    a.fatigue = clamp(a.fatigue + dt * (effort ? 2 : -0.6), 0, 100);
    a.pitch = clamp(a.pitch + c.look * dt * 1.6, -1.15, 1.15);
  }
  const x = clamp(a.x + dt * (sin * a.speed + cos * stride), -limit, limit);
  const z = clamp(a.z + dt * (-cos * a.speed + sin * stride), -limit, limit);
  if (!w.cover.some((b) => inside(b, x, z, car ? 1.45 : 0.46))) {
    a.x = x;
    a.z = z;
  } else a.speed = 0;
  a.stride += Math.hypot(a.speed, stride) * dt;
  const g = ground(a.x, a.z);
  if (car) {
    const h = (f, r) => ground(a.x + sin * f + cos * r, a.z - cos * f + sin * r);
    a.vy += dt * ((g - a.y) * 86 - a.vy * 12);
    a.y += a.vy * dt;
    a.pitch = ease(a.pitch, (h(2, 0) - h(-2, 0)) * 0.25, 9);
    a.roll = ease(a.roll, (h(0, 1) - h(0, -1)) * 0.5 - 0.005 * c.turn * a.speed, 8);
  } else a.y = g;
}
export function hurt(w, a, damage, loc = "body", owner) {
  if (a.hp <= 0) return;
  const car = a.kind === "truck";
  const part = car ? (loc === "legs" ? "axle" : "drive") : loc;
  a[part] = Math.max(0, a[part] - damage);
  a.hp = Math.max(0, a.hp - damage * (loc === "body" ? 1 : 0.65));
  if (!car) {
    a.bleed = Math.min(2, a.bleed + damage * 0.018);
    a.stress = 1;
    a.morale = Math.max(0, (a.morale ?? 1) - 0.18);
  }
  if (!a.hp) {
    event(w, "wreck", a);
    if (owner && a.side === -1) owner.xp += 15;
  }
}
export function recover(a) {
  if (!a.hp) return;
  if (a.bleed) a.hp = Math.max(0, a.hp - a.bleed * dt);
  a.cool = Math.max(0, a.cool - dt);
  a.kick *= 0.89;
  if (a.reload > 0 && (a.reload = Math.max(0, a.reload - dt)) === 0) a.ammo = kits[a.kit].mag;
}
export function shoot(w, a, yaw = a.yaw, pitch = a.pitch) {
  if (!a.hp || a.cool > 0 || a.reload > 0) return;
  const kit = kits[a.kit];
  if (a.ammo === 0) {
    a.reload = kit.reload;
    return;
  }
  a.ammo--;
  a.cool = kit.rate * (a.leader === undefined ? 1 : 3);
  a.kick = 0.032 * (2 - a.arms * 0.01);
  w.shots.push({
    side: a.side,
    id: a.id,
    x: a.x,
    y: a.y + 1.34,
    z: a.z,
    vx: Math.sin(yaw) * 58 * Math.cos(pitch),
    vz: -Math.cos(yaw) * 58 * Math.cos(pitch),
    vy: Math.sin(pitch) * 58,
    life: 1.8,
    power: kit.power,
  });
  event(w, "pulse", a);
}
export function projectiles(w, actors) {
  for (let i = w.shots.length - 1; i >= 0; i--) {
    const b = w.shots[i];
    b.life -= dt;
    b.vy -= dt * 5;
    b.vx += w.sky.wind * dt * 0.65;
    b.x += dt * b.vx;
    b.z += dt * b.vz;
    b.y += dt * b.vy;
    const block = w.cover.find((c) => inside(c, b.x, b.z) && b.y < ground(c.x, c.z) + c.h);
    if (block) {
      block.hp = Math.max(0, block.hp - b.power * materials[block.mat].absorb);
      event(w, block.hp ? "spark" : "wreck", b);
      b.life = 0;
    } else if (b.y <= ground(b.x, b.z)) b.life = 0;
    else
      for (const a of actors) {
        if (!a.hp || !a.side || a.side === b.side || a.car) continue;
        const dy = b.y - a.y,
          car = a.kind === "truck";
        if (dy < -0.1 || dy > (car ? 3 : 2.05) || dist(b, a) > (car ? 2.55 : 0.78)) continue;
        hurt(w, a, b.power, dy < 0.77 ? "legs" : dy > 1.53 ? "arms" : "body", w.players[b.id]);
        event(w, "spark", b);
        b.life = 0;
        break;
      }
    if (b.life <= 0) w.shots.splice(i, 1);
  }
}
export function operate(w, p, c) {
  if (!p.hp || p.wait) return;
  const pilot = focus(w, p);
  if (c.action === "switch" && w.mode === "campaign" && !p.car) {
    if (p.drone) p.drone = null;
    else if (w.teams[0].stock >= 2) {
      w.teams[0].stock -= 2;
      p.drone = drone(p.id + "-d", p.x, p.z);
      p.drone.yaw = p.yaw;
    }
    return;
  }
  if (p.drone) {
    const a = p.drone;
    integrate(w, a, c);
    const hit = w.units.find(
      (u) =>
        u.kind === "truck" &&
        u.side < 0 &&
        u.hp &&
        Math.abs(a.z - u.z) < 3.7 &&
        Math.abs(a.x - u.x) < 2.55 &&
        a.y < u.y + 3.7,
    );
    const block = w.cover.find((o) => inside(o, a.x, a.z) && a.y < ground(o.x, o.z) + o.h);
    if (!a.charge || block || hit) {
      if (hit) {
        hurt(w, hit, 110, "body", p);
        p.hits++;
        w.teams[0].score += 5;
      } else {
        p.losses++;
        if (block) block.hp = Math.max(0, block.hp - 60);
      }
      event(w, hit ? "hit" : "lost", a);
      p.wait = 1.55;
      a.hp = 0;
    }
    return;
  }
  if (c.action === "use") {
    if (p.car) {
      pilot.driver = null;
      p.car = null;
      p.x = clamp(p.x + 3, -limit, limit);
      p.y = ground(p.x, p.z);
    } else {
      const car = w.units.find(
        (u) => u.kind === "truck" && u.side === 1 && u.hp && !u.driver && dist(p, u) < 7,
      );
      if (car) {
        p.car = car.id;
        car.driver = p.id;
      }
    }
    return;
  }
  if (c.action === "repair") {
    const u = w.units.find(
      (a) => a.kind === "truck" && a.side === 1 && dist(p, a) < 8 && (a.hp < 100 || a.fuel < 99),
    );
    if (u && w.teams[0].stock >= 4) {
      w.teams[0].stock -= 4;
      u.drive = u.axle = u.hp = u.fuel = 100;
      event(w, "service", u);
    }
  }
  if (p.car) {
    if (!pilot.hp) {
      p.car = null;
      pilot.driver = null;
      return;
    }
    integrate(w, pilot, c);
    p.x = pilot.x;
    p.z = pilot.z;
    p.y = pilot.y;
    return;
  }
  if (c.action === "heal" && p.hp < 100 && p.meds > 0) {
    p.meds--;
    p.bleed = 0;
    for (const k of ["hp", "body", "legs", "arms"]) p[k] = Math.min(100, p[k] + 55);
    event(w, "heal", p);
  }
  if (c.action === "reload" && !p.reload && p.ammo < kits[p.kit].mag) p.reload = kits[p.kit].reload;
  integrate(w, p, c);
  if (c.fire) shoot(w, p, p.yaw, p.pitch + p.kick);
}
