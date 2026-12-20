// All distances in metres. North is -Z. The host owns the simulation in co-op.
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
export const roads = [-96, -48, 0, 48, 96];
export const nodes = [
  { name: "Court Street", x: -5, z: 64, volts: [2, 4, 7, 9], target: 11 },
  { name: "Erie Canal", x: -72, z: -43, volts: [3, 6, 8, 11, 14], target: 17 },
  { name: "Fort Stanwix", x: 53, z: 1, volts: [3, 5, 8, 10, 12, 15], target: 23 },
];
export const lift = { name: "Griffiss lift", x: 91, z: -90 };
export const core = { name: "Dilly AI core", x: 0, z: -277 };
export const blocks = [],
  walls = [],
  shelters = [],
  bunker = [],
  barricades = [];
function wall(x, z, w, d, h = 4, group = walls) {
  let a = { x, z, w, d, h };
  group.push(a);
  return a;
}
for (let x of [-72, -24, 24, 72])
  for (let z of [-72, -24, 24, 72]) {
    if (
      (x === -24 && z === 24) ||
      (x === 24 && z === -24) ||
      (x === -72 && z === -72) ||
      (x === 72 && z === 72)
    ) {
      shelters.push({ x, z });
      for (let k of [-1, 1]) wall(x + 8 * k, z, 1, 14);
      wall(x, z - 7, 17, 1);
      continue;
    }
    if ((x === 72 && z === -24) || (x === -72 && z === 72)) continue;
    for (let k of [-1, 1]) {
      let b = wall(x + k * 8.2, z, 15.9, 31, 7 + 3 * ((blocks.length * 7 + 5) % 4));
      blocks.push(b);
    }
  }
for (let k of [-1, 1]) {
  wall(9 * k, -251, 1, 60, 5, bunker);
  for (let z of [-241, -252, -263, -273]) {
    wall(k * 5.8, z, 4.4, 3, 3.7, bunker);
  }
}
wall(0, -281, 19, 1, 5, bunker);
wall(0, -221, 19, 1, 5, bunker);
for (let [x, z, w, d] of [
  [-2, 22, 10, 1.3],
  [21, -46, 1.3, 10],
  [-46, -19, 10, 1.3],
  [-24, 50, 1.3, 10],
  [50, -72, 10, 1.3],
  [74, 2, 1.3, 10],
  [-74, -94, 1.3, 10],
])
  wall(x, z, w, d, 1.4, barricades);
export const underground = (p) => p.z < -150;
export function shelter(p) {
  return shelters.find((s) => Math.abs(s.x - p.x) < 7.5 && Math.abs(s.z - p.z) < 7);
}
export function blocked(g, x, z, r = 0.45, inner = false) {
  if (!inner && (Math.abs(x) > 108 || Math.abs(z) > 108)) return true;
  const hit = (w) => Math.abs(x - w.x) < w.w / 2 + r && Math.abs(z - w.z) < w.d / 2 + r;
  if (inner)
    return (
      distance({ x, z }, core) < 1.52 + r || bunker.some(hit) || Math.abs(x) > 9 || z < -281 || z > -221
    );
  return (
    walls.some(hit) ||
    (g.blocked && barricades.some(hit)) ||
    [...nodes, lift].some((n) => Math.abs(x - n.x) < r + 0.55 && Math.abs(z - n.z) < r + 0.45)
  );
}
function move(g, p, x, z, r) {
  const inner = underground(p);
  function clear(a, b) {
    if (blocked(g, a, b, r, inner)) return false;
    if (inner || p.id === undefined) return true;
    return !g.cars.some((car, i) => {
      if (i === p.car) return false;
      const dx = a - car.x,
        dz = b - car.z,
        s = Math.sin(car.yaw),
        c = Math.cos(car.yaw);
      return Math.abs(dx * c + dz * s) < 1 + r && Math.abs(dx * s - dz * c) < 2.28 + r;
    });
  }
  if (clear(p.x + x, p.z)) p.x += x;
  if (clear(p.x, p.z + z)) p.z += z;
}
function visible(a, b) {
  const steps = Math.ceil(distance(a, b) / 1.6),
    boxes = underground(a) ? bunker : walls;
  for (let i = 1; i < steps; i++) {
    let x = a.x + ((b.x - a.x) * i) / steps,
      z = a.z + ((b.z - a.z) * i) / steps;
    if (boxes.some((w) => Math.abs(x - w.x) < w.w / 2 && Math.abs(z - w.z) < w.d / 2)) return false;
  }
  return true;
}
export function player(id = 0) {
  return {
    id,
    x: id * 1.1,
    z: 88,
    yaw: 0,
    hp: 100,
    cold: 0,
    shield: 7,
    car: -1,
    light: false,
    speed: 0,
    noise: 0,
    inside: false,
    damage: 0,
  };
}
const patrols = [
  [
    [0, 18],
    [0, 48],
    [48, 48],
    [48, 0],
    [0, 0],
  ],
  [
    [-48, -48],
    [-96, -48],
    [-96, 0],
    [-48, 0],
  ],
  [
    [96, -48],
    [48, -48],
    [48, -96],
    [96, -96],
  ],
  [
    [-48, 96],
    [-48, 48],
    [0, 48],
    [0, 96],
  ],
  [
    [48, 0],
    [48, 48],
    [0, 48],
    [0, 0],
  ],
  [
    [-48, -48],
    [0, -48],
    [0, 0],
    [-48, 0],
  ],
  [
    [0, -269],
    [0, -237],
  ],
];
export function newGame() {
  return {
    time: 0,
    players: { 0: player() },
    nodes: [false, false, false],
    drives: 0,
    meters: 0,
    hides: 0,
    blocked: false,
    search: false,
    ending: null,
    radio: "",
    until: 0,
    cars: [
      [4, 76, 0],
      [-52, 34, 0],
      [72, 52, Math.PI / 2],
      [-32, -52, -Math.PI / 2],
      [52, -30, 0],
      [-94, -68, Math.PI],
      [18, -92, Math.PI / 2],
    ].map(([x, z, yaw]) => ({ x, z, yaw })),
    enemies: patrols.map(([[x, z]], i) => ({
      x,
      z,
      yaw: 0,
      goal: 1,
      ground: i > 2,
      stun: 0,
      target: -1,
      memory: 0,
    })),
  };
}
export function objective(g, p) {
  if (underground(p)) return core;
  return nodes.filter((_, i) => !g.nodes[i]).sort((a, b) => distance(p, a) - distance(p, b))[0] || lift;
}
export function nearby(g, p) {
  if (p.car >= 0) return { text: "Exit vehicle", type: "exit" };
  if (distance(p, core) < 4) return { text: "Access core", type: "core" };
  let i = nodes.findIndex((n, j) => !g.nodes[j] && distance(n, p) < 4);
  if (i >= 0) return { text: "Connect relay", type: "relay", i };
  if (distance(p, lift) < 4)
    return g.nodes.every(Boolean)
      ? { text: "Descend to Griffiss", type: "lift" }
      : { text: "Lift offline", type: "locked" };
  i = g.cars.findIndex(
    (c, j) => distance(c, p) < 4 && !Object.values(g.players).some((o) => o.car === j),
  );
  if (i >= 0) return { text: "Drive SUV", type: "drive", i };
}
function say(g, msg) {
  g.radio = msg;
  g.until = g.time + 5;
}
export function remove(g, id) {
  delete g.players[id];
}
export function act(g, id, type, value) {
  const p = g.players[id];
  if (!p || g.ending) return;
  if (p.hp <= 0) {
    if (type === "retry" && (!p.respawn || p.respawn <= g.time)) {
      let place = underground(p) ? { x: 0, z: -225 } : nodes.find((_, i) => g.nodes[i]);
      Object.assign(p, player(id));
      delete p.respawn;
      if (place) {
        p.x = place.x;
        p.z = place.z + 2;
      }
    }
    return;
  }
  if (type === "pulse" && p.cold <= 0) {
    p.cold = 18;
    for (let e of g.enemies)
      if (distance(p, e) < 27) {
        e.stun = 8;
        e.target = -1;
        e.memory = 0;
      }
    return;
  }
  if (type === "light") {
    p.light = !p.light;
    return;
  }
  const a = nearby(g, p);
  if (!a || type !== a.type) return;
  if (type === "relay") {
    let n = nodes[a.i];
    if (!Number.isInteger(value) || value < 1 || value >= 2 ** n.volts.length) return;
    if (n.volts.reduce((s, v, k) => s + ((value >> k) & 1) * v, 0) !== n.target) return;
    g.nodes[a.i] = true;
    for (let q of Object.values(g.players)) {
      q.hp = q.hp > 0 ? 100 : 0;
      q.cold = 0;
      q.shield = 6;
    }
    say(
      g,
      g.nodes.every(Boolean)
        ? "Grid online. Reach the Griffiss lift."
        : n.name + " online. Pulse recharged.",
    );
  } else if (type === "drive") {
    Object.assign(p, g.cars[a.i]);
    p.car = a.i;
    p.speed = 0;
    g.drives++;
  } else if (type === "exit") {
    for (let offset of [1, -1]) {
      let x = p.x + 2 * offset * Math.cos(p.yaw),
        z = p.z + 2 * offset * Math.sin(p.yaw);
      if (!blocked(g, x, z)) {
        p.x = x;
        p.z = z;
        p.car = -1;
        p.speed = 0;
        return;
      }
    }
    say(g, "Doors blocked. Move the SUV before exiting.");
  } else if (type === "lift") {
    Object.assign(p, { x: 0, z: -225, yaw: 0, hp: 100, cold: 0, shield: 5 });
    say(g, "Griffiss • Level 09. Follow the red conduit.");
  } else if (type === "core" && ["cut", "merge"].includes(value) && g.nodes.every(Boolean)) {
    g.ending = value;
  }
}
export const weather = (g) => 0.5 - 0.5 * Math.cos(g.time * 0.067);
function advance(g, p, input, dt) {
  if (p.hp <= 0) {
    if (p.respawn && p.respawn <= g.time) act(g, p.id, "retry");
    return;
  }
  const drive = p.car >= 0;
  let { f = 0, s = 0, look = p.yaw, run = false } = input || {};
  f = clamp(f, -1, 1);
  s = clamp(s, -1, 1);
  if (drive) {
    p.speed = clamp(p.speed + (f * 14 - p.speed * (f ? 0.48 : 2.8)) * dt, -9, 21);
    p.yaw += clamp(p.speed / 3, -1, 1) * s * dt * 1.83;
    let { x, z } = p;
    move(g, p, Math.sin(p.yaw) * p.speed * dt, -Math.cos(p.yaw) * p.speed * dt, 1.22);
    let m = Math.hypot(x - p.x, z - p.z);
    if (m < Math.abs(p.speed) * dt * 0.3) p.speed *= 0.22;
    g.meters += m;
    Object.assign(g.cars[p.car], { x: p.x, z: p.z, yaw: p.yaw });
    p.noise = 16;
  } else {
    p.yaw = look;
    let pace = run ? 8.8 : 5.2,
      amount = (pace * dt) / Math.max(1, Math.hypot(f, s));
    let sn = Math.sin(p.yaw),
      cs = Math.cos(p.yaw);
    move(g, p, (f * sn + s * cs) * amount, (s * sn - f * cs) * amount, 0.42);
    p.speed = Math.min(1, Math.hypot(f, s)) * pace;
    p.noise = (p.speed > 6 ? 7 : 0) + (p.light ? 6 : 0);
  }
  const home = !!shelter(p);
  if (home && !p.inside && !drive) g.hides++;
  p.inside = home;
  if (home && !drive) p.hp = Math.min(100, p.hp + dt * 8);
  for (let key of ["cold", "shield", "damage"]) p[key] = Math.max(0, p[key] - dt);
}
// Route ground hunters around walls via a coarse, cached navigation grid.
// Path data stays on the host and never enters a network snapshot.
const routes = new WeakMap();
function pathStep(g, e, goal) {
  let route = routes.get(e);
  const cell = (x, z) => Math.round(x / 4) + 27 + (Math.round(z / 4) + 27) * 55;
  const point = (i) => ({ x: ((i % 55) - 27) * 4, z: (Math.floor(i / 55) - 27) * 4 });
  const end = cell(goal.x, goal.z);
  if (!route || route.end !== end || route.until < g.time || g.blocked !== route.blocked) {
    const start = cell(e.x, e.z),
      queue = [start],
      prev = new Map([[start, null]]);
    for (let i = 0; i < queue.length && !prev.has(end); i++) {
      const current = queue[i],
        a = point(current);
      for (let step of [-55, 55, 1, -1]) {
        const next = current + step;
        if (prev.has(next) || next < 0 || next >= 55 * 55) continue;
        const b = point(next);
        if (
          Math.abs(a.x - b.x) > 4 ||
          blocked(g, b.x, b.z, 0.5) ||
          blocked(g, (a.x + b.x) / 2, (a.z + b.z) / 2, 0.5)
        )
          continue;
        prev.set(next, current);
        queue.push(next);
      }
    }
    const path = [];
    if (prev.has(end)) for (let at = end; at !== start; at = prev.get(at)) path.push(point(at));
    route = { end, blocked: g.blocked, until: g.time + 3, path };
    routes.set(e, route);
  }
  while (route.path.length && distance(e, route.path.at(-1)) < 0.95) route.path.pop();
  return route.path.at(-1) || goal;
}
function hunt(g, e, i, dt) {
  if (e.stun > 0) {
    e.stun = Math.max(0, e.stun - dt);
    return;
  }
  let prey,
    range = Infinity;
  for (const p of Object.values(g.players)) {
    if (p.hp <= 0 || p.shield > 0 || underground(p) !== underground(e)) continue;
    if (p.inside && (!g.search || !e.ground)) continue;
    let d = distance(p, e);
    let reach = (e.ground ? 17 : 23) + p.noise + (p.id === e.target ? 7 : 0) - weather(g) * 5;
    if (d < range && d < reach && visible(p, e)) {
      prey = p;
      range = d;
    }
  }
  const path = patrols[i];
  let [x, z] = path[e.goal];
  if (prey) {
    e.target = prey.id;
    e.memory = 3.5;
    e.tx = prey.x;
    e.tz = prey.z;
    if (range < (e.ground ? 2.9 : 7.5)) {
      prey.hp = Math.max(0, prey.hp - dt * (e.ground ? 17 : 9) * (prey.car >= 0 ? 0.42 : 1));
      prey.damage = 0.36;
      if (!prey.hp) {
        prey.car = -1;
        if (Object.keys(g.players).length > 1) prey.respawn = g.time + 6;
      }
    }
  } else {
    e.target = -1;
    e.memory = Math.max(0, e.memory - dt);
  }
  if (e.memory > 0) {
    x = e.tx;
    z = e.tz;
  } else if (i >= 3 && i <= 5 && g.search) {
    let p = Object.values(g.players).find((p) => p.inside);
    if (p) {
      let h = shelter(p);
      if (!shelter(e) && !visible(e, p)) {
        x = h.x;
        z = h.z + 10;
      } else {
        x = p.x;
        z = p.z;
      }
    }
  }
  let goal = { x, z },
    d = distance(e, goal);
  if (d < 1.3) {
    if (!e.memory) e.goal = (e.goal + 1) % path.length;
    return;
  }
  if (e.ground && !underground(e) && !prey && (!visible(e, goal) || g.blocked)) {
    goal = pathStep(g, e, goal);
    x = goal.x;
    z = goal.z;
    d = distance(e, goal);
  }
  let speed = prey ? (e.ground ? 6 : 7) : e.memory ? 4.1 : 2.75;
  e.yaw = bearing(e, goal);
  let dx = ((x - e.x) / d) * speed * dt,
    dz = ((z - e.z) / d) * speed * dt;
  if (e.ground) {
    move(g, e, dx, dz, 0.38);
  } else {
    e.x += dx;
    e.z += dz;
  }
}
export function tick(g, inputs, dt) {
  if (g.ending) return;
  g.time += dt;
  for (let p of Object.values(g.players)) advance(g, p, inputs[p.id], dt);
  // Never deploy a barricade underneath a moving player or a parked SUV.
  if (
    !g.blocked &&
    (g.drives >= 2 || g.meters >= 80) &&
    ![...Object.values(g.players), ...g.cars, ...g.enemies].some((p) =>
      barricades.some((b) => Math.abs(p.x - b.x) < b.w / 2 + 1.6 && Math.abs(p.z - b.z) < b.d / 2 + 1.6),
    )
  ) {
    g.blocked = true;
    say(g, "Dilly learned your driving routes. Roadblocks deployed.");
  }
  if (!g.search && g.hides >= 2) {
    g.search = true;
    say(g, "Dilly noticed the shelters. Hunters can now search inside.");
  }
  g.enemies.forEach((e, i) => hunt(g, e, i, dt));
}
