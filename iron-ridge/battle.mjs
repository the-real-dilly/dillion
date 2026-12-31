export const models = [
  { name: "Vanguard", role: "Medium", hp: 460, speed: 17, turn: 1.32, reload: 2.7, power: 105, armor: 0.77 },
  { name: "Kestrel", role: "Scout", hp: 340, speed: 23, turn: 1.74, reload: 1.85, power: 77, armor: 0.89 },
  { name: "Bastion", role: "Heavy", hp: 620, speed: 12, turn: 0.95, reload: 4, power: 156, armor: 0.68 },
];
export const maps = ["Copper Pass", "Frost Basin"];
export const edge = 110,
  zone = 17,
  hold = 22,
  limit = 180;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
export const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
export const height = (x, z) => 0.62 * Math.sin(x * 0.054) * Math.cos(z * 0.071) + 0.38 * Math.sin(z * 0.095);
export function rng(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
function layout(map) {
  const list =
    map === 0
      ? [
          [-29, 13, 12, 13, 8, 0],
          [34, 14, 16, 11, 7, 1],
          [11, 36, 10, 7, 5, 2],
          [-51, 47, 17, 11, 10, 0],
          [49, 65, 22, 13, 8, 1],
          [-16, 63, 9, 8, 4, 2],
          [78, 23, 12, 25, 9, 0],
          [-80, 6, 12, 10, 8, 1],
          [-86, 72, 9, 10, 6, 2],
          [85, 83, 9, 9, 7, 2],
        ]
      : [
          [-20, 24, 14, 12, 7, 1],
          [23, 6, 9, 20, 9, 0],
          [8, 55, 10, 7, 6, 2],
          [-63, 16, 16, 15, 10, 2],
          [49, 38, 21, 14, 9, 0],
          [-52, 67, 27, 9, 9, 1],
          [85, 22, 9, 12, 5, 2],
          [73, 74, 12, 14, 8, 0],
          [-87, 54, 13, 8, 6, 2],
        ];
  return list.flatMap(([x, z, w, d, h, kind]) =>
    [1, -1].map((s) => ({ x: x * s, z: z * s, w: w / 2, d: d / 2, h, kind })),
  );
}
// Segment against an axis-aligned piece of cover, returning the entry fraction.
function intersect(x, z, dx, dz, b, pad) {
  const a = (b.x - b.w - pad - x) / (dx || 1e-9),
    c = (b.x + b.w + pad - x) / (dx || 1e-9);
  const e = (b.z - b.d - pad - z) / (dz || 1e-9),
    f = (b.z + b.d + pad - z) / (dz || 1e-9);
  const entry = Math.max(0, Math.min(a, c), Math.min(e, f));
  return entry <= Math.min(1, Math.max(a, c), Math.max(e, f)) ? entry : Infinity;
}
export function clear(field, a, b, pad = 0) {
  return !field.cover.some((o) => intersect(a.x, a.z, b.x - a.x, b.z - a.z, o, pad) <= 1);
}
function pushOut(t, b) {
  const x = t.x - b.x,
    z = t.z - b.z;
  const px = b.w + 2.5 - Math.abs(x),
    pz = b.d + 2.5 - Math.abs(z);
  if (px > 0 && pz > 0) {
    if (px < pz) t.x += Math.sign(x || 1) * px;
    else t.z += Math.sign(z || 1) * pz;
  }
}
// A visibility graph routes the platoons around cover toward the radio tower.
function paths(field) {
  const nodes = [{ x: 0, z: 0, cost: 0 }];
  for (const b of field.cover)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const p = { x: b.x + sx * (b.w + 4), z: b.z + sz * (b.d + 4), cost: Infinity };
        if (clear(field, p, p, 3)) nodes.push(p);
      }
  const left = new Set(nodes);
  while (left.size) {
    let p;
    for (const n of left) if (!p || n.cost < p.cost) p = n;
    left.delete(p);
    if (!Number.isFinite(p.cost)) break;
    for (const n of left) {
      const cost = p.cost + distance(p, n);
      if (cost < n.cost && clear(field, p, n, 2.8)) n.cost = cost;
    }
  }
  return nodes;
}
export function create(model = 0, map = 0, seed = Date.now()) {
  const f = {
    map,
    random: rng(seed),
    cover: layout(map),
    units: [],
    shells: [],
    events: [],
    time: 0,
    cap: 0,
    control: 0,
    result: "",
    damage: 0,
    kills: 0,
    shots: 0,
    hits: 0,
  };
  f.routes = paths(f);
  for (let i = 0; i < 6; i++) {
    const team = i < 3 ? 1 : -1,
      slot = i % 3,
      type = [model, 1, 2, 0, 2, 1][i],
      spec = models[type];
    const x = team * [0, -35, 36][slot],
      z = team * [87, 78, 82][slot],
      yaw = team === 1 ? 0 : Math.PI;
    f.units.push({
      x,
      z,
      team,
      type,
      spec,
      hp: spec.hp,
      id: i,
      yaw,
      aim: yaw,
      v: 0,
      reload: i ? 3 + f.random() * 4 : 0,
      routeTime: 0,
      repair: true,
      shot: 0,
      flash: 0,
      track: 0,
    });
  }
  return f;
}
export function target(f, t, cone = Math.PI) {
  let best = null,
    score = Infinity;
  for (const u of f.units) {
    if (u.team === t.team || u.hp <= 0) continue;
    const angle = Math.abs(delta(bearing(t, u) - t.aim)),
      d = distance(t, u);
    if (angle > cone || !clear(f, t, u)) continue;
    const rank = d + angle * (t.id === 0 ? 96 : 13);
    if (rank < score) {
      best = u;
      score = rank;
    }
  }
  return best;
}
function nextPoint(f, t) {
  let best = null,
    score = Infinity;
  for (const n of f.routes) {
    const cost = distance(t, n) + n.cost;
    if (cost < score && clear(f, t, n, 2.45)) {
      best = n;
      score = cost;
    }
  }
  return best || f.routes[0];
}
function bot(f, t, dt) {
  const foe = target(f, t);
  const d = Math.hypot(t.x, t.z);
  if ((t.routeTime -= dt) < 0 || !t.waypoint || distance(t, t.waypoint) < 2) {
    t.waypoint = nextPoint(f, t);
    t.routeTime = 0.75;
  }
  const desired = d < 14 ? { x: Math.cos(t.id * 2.4) * 10, z: Math.sin(t.id * 2.4) * 10 } : t.waypoint;
  const angle = delta(bearing(t, desired) - t.yaw);
  const turn = clamp(angle * 2.4, -1, 1);
  const speed = distance(t, desired) > 2 && Math.abs(angle) < 1.25 ? (foe ? 0.44 : 0.66) : 0;
  const wanted = foe ? bearing(t, foe) : t.yaw;
  t.aim += clamp(delta(wanted - t.aim), -dt * 1.29, dt * 1.29);
  if (foe && Math.abs(delta(t.aim - wanted)) < 0.055 && t.reload <= 0) {
    const miss = (f.random() - 0.5) * (0.07 + distance(t, foe) * 0.00016);
    fire(f, t, t.aim + miss);
  }
  return { turn, speed };
}
function fire(f, t, yaw) {
  t.reload = t.spec.reload * (t.id ? 1.35 + f.random() * 0.45 : 1);
  t.shot = 0.28;
  const dx = Math.sin(yaw),
    dz = -Math.cos(yaw);
  f.shells.push({ owner: t, x: t.x, z: t.z, dx, dz, life: 1.85 });
  if (!t.id) f.shots++;
  f.events.push({ type: "fire", x: t.x + dx * 5.3, z: t.z + dz * 5.3, unit: t });
}
function hit(f, s, t) {
  const owner = s.owner,
    front = Math.cos(bearing(t, owner) - t.yaw);
  const side = front > 0.55 ? "Front" : front < -0.5 ? "Rear" : "Side";
  const amount = Math.min(
    t.hp,
    Math.round(
      owner.spec.power *
        (side === "Front" ? t.spec.armor : side === "Rear" ? 1.32 : 1) *
        (owner.id ? 0.86 : 1),
    ),
  );
  t.hp -= amount;
  t.flash = 0.24;
  if (!owner.id) {
    f.damage += amount;
    f.hits++;
    if (!t.hp) f.kills++;
  }
  f.events.push({ type: t.hp ? "hit" : "wreck", x: t.x, z: t.z, unit: t, owner, amount, side });
}
function shells(f, dt) {
  for (let i = f.shells.length - 1; i >= 0; i--) {
    const s = f.shells[i],
      len = dt * 138;
    let entry = Infinity,
      victim = null;
    for (const b of f.cover) entry = Math.min(entry, intersect(s.x, s.z, s.dx * len, s.dz * len, b, 0));
    for (const t of f.units) {
      if (t.team === s.owner.team || !t.hp) continue;
      const x = t.x - s.x,
        z = t.z - s.z,
        across = x * s.dz - z * s.dx,
        along = x * s.dx + z * s.dz;
      if (Math.abs(across) > 2.55 || along < 0) continue;
      const u = Math.max(0, along - Math.sqrt(2.55 ** 2 - across ** 2)) / len;
      if (u <= 1 && u < entry) {
        victim = t;
        entry = u;
      }
    }
    s.x += s.dx * len * Math.min(1, entry);
    s.z += s.dz * len * Math.min(1, entry);
    s.life -= dt;
    if (entry <= 1 || s.life <= 0 || Math.max(Math.abs(s.x), Math.abs(s.z)) > edge + 3) {
      if (victim) hit(f, s, victim);
      else f.events.push({ type: "impact", x: s.x, z: s.z });
      f.shells.splice(i, 1);
    }
  }
}
export function tick(f, c, dt) {
  if (f.result) return;
  f.time += dt;
  for (const t of f.units) {
    if (!t.hp) continue;
    t.reload = Math.max(0, t.reload - dt);
    t.shot = Math.max(0, t.shot - dt);
    t.flash = Math.max(0, t.flash - dt);
    const { turn, speed } = t.id ? bot(f, t, dt) : c;
    t.yaw += turn * t.spec.turn * dt * (t.v < -0.5 ? -1 : 1);
    t.v += (speed * t.spec.speed * (speed < 0 ? 0.68 : 1) - t.v) * Math.min(1, dt * (speed ? 3.6 : 6));
    t.x += Math.sin(t.yaw) * t.v * dt;
    t.z -= Math.cos(t.yaw) * t.v * dt;
    t.track += t.v * dt;
    if (!t.id) {
      t.aim += c.look * dt;
      if (c.lock?.hp) t.aim += clamp(delta(bearing(t, c.lock) - t.aim), -dt * 3.4, dt * 3.4);
      if (c.fire && t.reload <= 0) fire(f, t, t.aim);
    }
  }
  for (const t of f.units) {
    for (const u of f.units) {
      if (t.id >= u.id || !u.hp || !t.hp) continue;
      const d = distance(t, u);
      if (d >= 5) continue;
      const nx = d ? (u.x - t.x) / d : 1,
        nz = d ? (u.z - t.z) / d : 0,
        p = (5 - d) / 2;
      t.x -= nx * p;
      t.z -= nz * p;
      u.x += nx * p;
      u.z += nz * p;
    }
    for (const b of f.cover) pushOut(t, b);
    t.x = clamp(t.x, -edge, edge);
    t.z = clamp(t.z, -edge, edge);
  }
  shells(f, dt);
  const living = f.units.filter((t) => t.hp > 0),
    inside = living.filter((t) => Math.hypot(t.x, t.z) < zone);
  const has = (group, team) => group.some((t) => t.team === team);
  f.control = Number(has(inside, 1)) - Number(has(inside, -1));
  f.contested = inside.length > 0 && !f.control;
  if (f.control) f.cap += f.control * dt * (f.cap * f.control < 0 ? 2 : 1);
  else if (!f.contested) f.cap -= Math.sign(f.cap) * Math.min(Math.abs(f.cap), dt * 0.38);
  if (!has(living, -1) || f.cap >= hold) f.result = "Victory";
  else if (!has(living, 1) || f.cap <= -hold) f.result = "Defeat";
  else if (f.time >= limit) {
    const balance = Math.sign(f.cap) || Math.sign(living.reduce((v, t) => v + t.hp * t.team, 0));
    f.result = balance > 0 ? "Victory" : balance < 0 ? "Defeat" : "Draw";
  }
}
