// All distances are game units. The same definitions run in the worker and the host.
export const dt = 1 / 60,
  limit = 205,
  version = 1;
export const clamp = (x, a, b) => Math.max(a, Math.min(x, b)),
  dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const angle = (a, b) => Math.atan2(b.x - a.x, a.z - b.z),
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const road = (z) => 6 * Math.sin(z * 0.027);
export function ground(x, z) {
  const bank = Math.max(0, Math.abs(x - road(z)) - 11);
  return (
    1.9 * Math.sin(0.034 * z) +
    0.45 * Math.cos(0.057 * x) +
    bank * (0.045 + 0.038 * Math.sin(0.065 * z + 0.018 * x)) +
    Math.min(6, bank * 0.16) * Math.sin(0.054 * x)
  );
}
export const factions = [
  { name: "Vale Union", base: 162, side: 1 },
  { name: "Orin Compact", base: -162, side: -1 },
];
export const kits = [
  { name: "Scout", weight: 9, meds: 1, mag: 16, power: 22, rate: 0.18, reload: 1.6 },
  { name: "Support", weight: 24, meds: 3, mag: 28, power: 31, rate: 0.26, reload: 2.3 },
];
export const materials = { timber: { hp: 62, absorb: 0.7 }, stone: { hp: 260, absorb: 0.32 } };
export const axes = ["turn", "move", "lift", "slide", "look"],
  buttons = ["fast", "fire"],
  actions = ["switch", "use", "heal", "reload", "repair"];
export const zero = { turn: 0, move: 0, lift: 0, slide: 0, look: 0, fast: false, fire: false };
export function input(data) {
  if (!data || typeof data !== "object") throw Error("Invalid command");
  let c = { ...zero };
  for (const k of axes)
    if (k in data) {
      if (!Number.isFinite(data[k]) || Math.abs(data[k]) > 1) throw Error("Invalid axis");
      c[k] = data[k];
    }
  for (const k of buttons) c[k] = data[k] === true;
  if (actions.includes(data.action)) c.action = data.action;
  if (Number.isInteger(data.order) && data.order >= 0 && data.order < 3) c.order = data.order;
  return c;
}
export function weather(t, seed) {
  const cycle = t * 0.01745 + 0.69,
    storm = clamp(0.43 + 0.52 * Math.sin(t * 0.044 + seed * 0.1), 0, 1),
    light = clamp(0.15 + 1.12 * Math.sin(cycle), 0.09, 1);
  return {
    light,
    storm,
    wind: Math.sin(t * 0.19 + seed) * (1 + storm * 4),
    temp: Math.round(-12 + 10 * light - 7 * storm),
    hour: ((cycle / Math.PI) * 12 + 6) % 24,
    visibility: 48 + light * 90 - storm * 31,
  };
}
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function actor(id, kind, side, x, z) {
  return {
    id,
    kind,
    side,
    x,
    z,
    y: ground(x, z),
    yaw: side === -1 ? Math.PI : 0,
    speed: 0,
    roll: 0,
    pitch: 0,
    stride: 0,
    hp: 100,
    arms: 100,
    legs: 100,
    body: 100,
    kit: 0,
    meds: 1,
    stamina: 100,
    fatigue: 0,
    bleed: 0,
    ammo: 16,
    reload: 0,
    cool: 0,
    kick: 0,
  };
}
export function truck(id, side, z, role = "supply") {
  const x = road(z) + side * 2.5;
  return {
    ...actor(id, "truck", side, x, z),
    fuel: 100,
    drive: 100,
    axle: 100,
    cargo: 12,
    role,
    driver: null,
    vy: 0,
  };
}
export function drone(id, x, z) {
  return {
    ...actor(id, "drone", 1, x, z),
    y: ground(x, z) + 13,
    speed: 8,
    vy: 0,
    vx: 0,
    vz: -8,
    charge: 100,
  };
}
export function world(mode = "campaign", seed = 2) {
  const arcade = mode === "run",
    rand = random(seed);
  const posts = ["Beacon", "Relay", "Forge"].map((name, i) => ({
    name,
    x: road(112 * (1 - i)),
    z: 112 * (1 - i),
    control: 1 - i,
    side: 1 - i,
    stock: 12,
    hold: 0,
  }));
  const cover = [];
  for (const p of posts)
    for (let i = 0; i < 8; i++) {
      let x = p.x + (i % 2 ? 1 : -1) * (17 + rand() * 32),
        z = p.z + (i >> 1) * 15 - 22,
        mat = i % 3 ? "timber" : "stone";
      cover.push({ x, z, w: 3 + rand() * 3, d: 4, h: 4 + rand() * 4, mat, hp: materials[mat].hp });
    }
  const units = [];
  if (!arcade) {
    for (const { side, base } of factions) {
      for (let i = 0; i < 7; i++) {
        const a = actor("s" + side + ":" + i, "infantry", side, ((i % 3) - 1) * 5, side * (48 + i * 8));
        Object.assign(a, {
          squad: i % 2,
          leader: i < 2,
          trait: rand(),
          morale: 0.76,
          stress: 0,
          memory: null,
          goal: null,
        });
        units.push(a);
      }
      units.push(truck("supply" + side, side, base));
    }
    units.push({ ...truck("rover", 1, 148, "rover"), x: 5, cargo: 0 });
    for (let i = 0; i < 5; i++)
      units.push({
        ...actor("v" + i, "civilian", 0, -60 + rand() * 12, rand() * 180 - 90),
        trait: rand(),
        morale: 1,
        stress: 0,
      });
  }
  for (let i = 0; i < (arcade ? 7 : 3); i++)
    units.push(truck("column" + i, -1, (arcade ? 49 : -25) - i * 23, "column"));
  return {
    version,
    mode,
    seed,
    frame: 0,
    t: 0,
    sky: weather(0, seed),
    units,
    posts,
    cover,
    players: {},
    shots: [],
    events: [],
    serial: 0,
    teams: factions.map((f) => ({ ...f, stock: 35, order: 1, override: 0, score: 0 })),
    trust: 50,
    mission: "",
    result: "",
  };
}
export function addPlayer(w, id, kit = 0, xp = 0) {
  const a = actor(id, "infantry", 1, 0, 148),
    spec = kits[kit];
  const p = Object.assign(a, {
    kit,
    ammo: spec.mag,
    meds: spec.meds,
    xp,
    hits: 0,
    losses: 0,
    wait: 0,
    drone: drone(id + "-d", road(138), 138),
    car: null,
    seq: 0,
  });
  w.players[id] = p;
  return p;
}
export const focus = (w, p) => p.drone || w.units.find((u) => u.id === p.car) || p;
export function event(w, type, a, detail = "") {
  w.events.push({ id: ++w.serial, type, t: w.t, x: a.x, z: a.z, y: a.y || 0, detail });
  if (w.events.length > 36) w.events.shift();
}
// Bound the catch-up work after a stalled tab or host.
export function clock(step) {
  let debt = 0;
  return (seconds) => {
    debt += clamp(seconds, 0, 0.25);
    while (debt + 1e-9 >= dt) {
      step();
      debt -= dt;
    }
  };
}
