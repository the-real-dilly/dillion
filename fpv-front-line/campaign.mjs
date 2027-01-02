import { assignment } from "./tasks.mjs?v=1";
import {
  angle,
  wrap,
  dt,
  dist,
  clamp,
  zero,
  weather,
  road,
  ground,
  focus,
  drone,
  actor,
  event,
  addPlayer,
  truck,
} from "./world.mjs?v=1";
import { operate, integrate, projectiles, recover, shoot, visible } from "./physics.mjs?v=1";

function sense(w, a, actors) {
  let nearest = null,
    radius = w.sky.visibility * (0.68 + a.trait * 0.34);
  for (const other of actors) {
    if (!other.hp || !other.side || other.side === a.side || other.car) continue;
    const d = dist(a, other);
    if (d >= radius || (d > 14 && Math.abs(wrap(angle(a, other) - a.yaw)) > 1.57) || !visible(w, a, other))
      continue;
    nearest = other;
    radius = d;
  }
  const noise = w.events.findLast(
    (e) =>
      w.t - e.t < 1.25 &&
      ["wreck", "pulse", "hit"].includes(e.type) &&
      dist(e, a) < (e.type === "pulse" ? 27 : 57) * (1 - 0.45 * w.sky.storm),
  );
  const source = nearest || noise;
  if (source) {
    a.memory = { x: source.x, z: source.z, t: w.t, source: nearest ? "sight" : "sound" };
    a.stress = clamp(a.stress + 0.06, 0, 1);
  } else if (a.memory && w.t - a.memory.t > 8) a.memory = null;
  return nearest;
}
function steer(a, b, speed) {
  const diff = wrap(angle(a, b) - a.yaw);
  return { ...zero, move: Math.abs(diff) < 1.15 ? speed : 0, turn: clamp(diff * 3, -1, 1) };
}
// Priority selector. Utility is evaluated within the movement branch only.
function decide(w, a, actors) {
  const enemy = sense(w, a, actors);
  if (!a.side) {
    const flee = a.memory && dist(a, a.memory) < 45;
    a.state = flee ? "evacuating" : "walking";
    return steer(
      a,
      flee
        ? { x: a.x * 2 - a.memory.x, z: a.z * 2 - a.memory.z }
        : { x: -69, z: 100 * Math.sin(w.t * 0.06 + a.trait * 17) },
      flee ? 0.96 : 0.38,
    );
  }
  const team = w.teams.find((t) => t.side === a.side);
  const cap = w.units.find((u) => u.side === a.side && u.leader && u.squad === a.squad && u.hp);
  const post = w.posts[team.order];
  const retreat = a.hp < 22 || a.fatigue > 85 || a.morale + 0.3 * a.trait < a.stress * 0.58;
  if (retreat) {
    a.state = "recovering";
    return steer(a, { x: 0, z: team.base }, 0.9);
  }
  if (enemy) {
    a.state = "engaged";
    const control = steer(a, enemy, dist(a, enemy) > 22 ? 0.65 : 0);
    if (Math.abs(wrap(angle(a, enemy) - a.yaw)) < 0.24) {
      const err = Math.sin(w.t * 4 + a.trait * 18) * (0.065 + a.stress * 0.045);
      shoot(w, a, a.yaw + err, Math.atan2(enemy.y - a.y, dist(a, enemy)) + 0.016);
    }
    return control;
  }
  const choices = [{ point: post, value: team.override > w.t ? 3 : 0.65, label: "securing" }];
  if (cap && cap !== a && dist(a, cap) > 9) choices.push({ point: cap, value: 4, label: "regrouping" });
  if (a.memory)
    choices.push({ point: a.memory, value: a.trait + (0.5 - a.stress * 0.4), label: "searching" });
  const goal = choices.sort((a, b) => b.value - a.value)[0];
  a.state = goal.label;
  return steer(a, goal.point, dist(a, goal.point) > 3 + a.trait * 6 ? 0.93 : 0);
}
function plan(w, team) {
  const held = w.posts.filter((p) => p.side === team.side);
  team.stock = Math.min(99, team.stock + (team.side === 1 && w.trust < 30 ? 0 : 1) + held.length);
  for (const p of held) {
    p.stock = Math.max(0, p.stock - 1);
    team.score += p.stock > 0 ? 1 : 0.25;
  }
  if (team.side === 1 && w.job && w.t >= team.override) team.order = w.job.sector;
  else if (w.t >= team.override) {
    const candidates = w.posts.map((p, i) => ({
      i,
      value:
        (p.side === team.side ? 0 : 1) +
        (0.5 - Math.abs(p.control) * 0.5) +
        p.z * team.side * 0.002 +
        (p.stock === 0 ? 0.22 : 0),
    }));
    team.order = candidates.sort((a, b) => b.value - a.value)[0].i;
  }
  const hauler = w.units.find((a) => a.id === "supply" + team.side);
  if (hauler && !hauler.hp && !hauler.driver && team.stock >= 10) {
    Object.assign(hauler, truck(hauler.id, team.side, team.base));
    team.stock -= 10;
  }
  const casualties = w.units.filter((a) => a.kind === "infantry" && a.side === team.side && !a.hp);
  if (casualties.length && team.stock >= 7) {
    const u = casualties[0];
    Object.assign(u, actor(u.id, u.kind, u.side, 0, team.base), {
      memory: null,
      morale: 0.65,
      stress: 0.15,
      control: zero,
    });
    team.stock -= 7;
  }
}
function logistics(w, u) {
  if (!u.hp || u.driver || u.role === "rover") return;
  if (u.role === "column") {
    u.speed = (w.mode === "run" ? 5 : 3.7) * (1 - w.sky.storm * 0.32) * u.drive * 0.01;
    u.z += dt * u.speed;
    if (u.z > 185) u.z = -185;
    u.x = road(u.z) - 2.5;
    u.yaw = Math.PI - Math.atan(0.162 * Math.cos(0.027 * u.z));
    u.stride += dt * u.speed;
    u.y = ground(u.x, u.z);
    return;
  }
  const team = w.teams.find((t) => t.side === u.side);
  const urgent = w.posts
    .filter((p) => p.side === u.side && p.stock <= 5)
    .sort((a, b) => a.stock - b.stock)[0];
  const target = u.cargo ? urgent || w.posts[team.order] : { x: 0, z: team.base };
  if (dist(u, target) < 9) {
    if (u.cargo) {
      target.stock = Math.min(40, target.stock + u.cargo);
      u.cargo = 0;
      if (target.side === u.side) team.score += 3;
      event(w, "delivery", u, target.name);
    } else if (team.stock >= 5) {
      team.stock -= 5;
      u.cargo = 10;
      u.fuel = 100;
      u.drive = u.axle = 100;
    }
  }
  integrate(w, u, steer(u, target, 0.57));
}
function control(w, actors) {
  for (const p of w.posts) {
    let balance = 0;
    for (const a of actors)
      if (a.hp && a.side && !a.car && a.role !== "column" && dist(a, p) < 18) balance += a.side;
    const change = clamp(balance, -2, 2) * 0.06 * dt * (p.stock ? 1 : 0.62);
    p.control = clamp(p.control + change, -1, 1);
    if (p.side * p.control <= 0) p.side = 0;
    if (Math.abs(p.control) >= 0.99 && p.side !== Math.sign(p.control)) {
      p.side = Math.sign(p.control);
      if (p.side === 1) for (const user of Object.values(w.players)) if (dist(user, p) < 20) user.xp += 20;
      event(w, "secured", p, p.name);
    }
  }
}
function advancePlayer(w, p, c) {
  if (p.wait) {
    p.wait = Math.max(0, p.wait - dt);
    if (!p.wait) {
      if (!p.hp) {
        const prev = { ...p };
        const revived = addPlayer(w, p.id, p.kit, p.xp);
        Object.assign(revived, { seq: prev.seq, hits: prev.hits, losses: prev.losses });
      } else if (w.mode === "run") p.drone = drone(p.id + "-d", road(138), 138);
      else if (w.teams[0].stock >= 2) {
        p.drone = drone(p.id + "-d", p.x, p.z);
        w.teams[0].stock -= 2;
      } else p.drone = null;
    }
    return;
  }
  recover(p);
  if (!p.hp) {
    if (p.car) focus(w, p).driver = null;
    p.wait = 4;
    p.losses++;
    p.drone = null;
    p.car = null;
    return;
  }
  if (w.mode === "campaign" && Number.isInteger(c.order)) {
    w.teams[0].order = c.order;
    w.teams[0].override = w.t + 45;
  }
  operate(w, p, c);
}
export function step(w, commands = {}) {
  if (w.result) return;
  w.frame++;
  w.t = w.frame * dt;
  w.sky = weather(w.t, w.seed);
  for (const p of Object.values(w.players)) advancePlayer(w, p, commands[p.id] || zero);
  if (w.mode === "run") {
    for (const u of w.units) logistics(w, u);
    const remaining = w.units.filter((u) => u.hp).length;
    w.mission = "Disable the column · " + (7 - remaining) + " / 7";
    if (!remaining) w.result = "Column stopped";
    else if (w.t >= 120) w.result = "Time expired";
    return;
  }
  const players = Object.values(w.players);
  const actors = [...w.units, ...players];
  if (w.frame % 300 === 0) w.teams.forEach((t) => plan(w, t));
  for (const [i, a] of w.units.entries()) {
    if (!a.hp) continue;
    if (a.kind === "truck") {
      logistics(w, a);
      continue;
    }
    recover(a);
    a.stress = Math.max(0, a.stress - dt * 0.23);
    const nearby = players.some((p) => dist(focus(w, p), a) < 75);
    const rate = nearby ? 8 : 30;
    if (!a.control || (w.frame + i) % rate === 0) a.control = decide(w, a, actors);
    integrate(w, a, a.control);
    if (!a.side) {
      if (w.frame % 60 === 0) w.trust = clamp(w.trust + (a.state === "evacuating" ? -1 : 0.12), 0, 100);
      continue;
    }
    const depot = w.posts.find((p) => p.side === a.side && p.stock > 0 && dist(p, a) < 18);
    if (depot) {
      a.morale = clamp(a.morale + dt * 0.06, 0, 1);
      a.bleed = 0;
      a.hp = Math.min(100, a.hp + dt * 2);
    }
    if (a.state === "recovering" && Math.abs(a.z - 162 * a.side) < 8) {
      a.hp = 100;
      a.morale = 1;
      a.bleed = a.fatigue = 0;
    }
  }
  projectiles(w, actors);
  control(w, actors);
  assignment(w, players);
  const objective = w.posts[w.teams[0].order];
  w.mission = (objective.side === 1 ? (objective.stock ? "Defend " : "Supply ") : "Secure ") + objective.name;
  for (const team of w.teams) {
    if (team.score >= 180 || w.posts.every((p) => p.side === team.side)) {
      w.result = team.name + " victory";
      break;
    }
  }
}
export function disconnect(w, id) {
  const p = w.players[id];
  if (p?.car) focus(w, p).driver = null;
  delete w.players[id];
}
// The host only exposes contacts reported by observers, radar or nearby civilians.
export function snapshot(w, id) {
  const p = w.players[id],
    origin = focus(w, p);
  const observers = [origin, ...w.units.filter((u) => u.side === 1 && u.hp && u.kind === "infantry")];
  const relays = w.posts.filter((x) => x.side === 1 && x.stock > 0);
  const reports = w.trust >= 60 ? w.units.filter((a) => !a.side) : [];
  const cells = new Map();
  const key = (x, z) => Math.floor(x / 48) + ":" + Math.floor(z / 48);
  for (const a of w.units) {
    const k = key(a.x, a.z);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(a);
  }
  const candidates = new Set();
  for (const src of observers.concat(relays, reports)) {
    const span = src === origin ? 4 : 2;
    for (let x = -span; x <= span; x++)
      for (let z = -span; z <= span; z++) {
        const set = cells.get(key(src.x + 48 * x, src.z + 48 * z));
        if (set) for (const a of set) candidates.add(a);
      }
  }
  const seen = (a) =>
    w.mode === "run" ||
    (candidates.has(a) &&
      (observers.some(
        (o) => dist(o, a) < (o === origin ? w.sky.visibility * 1.65 : 58) && visible(w, o, a),
      ) ||
        relays.some((r) => dist(a, r) < 63) ||
        reports.some((r) => dist(r, a) < 28)));
  const units = w.units
    .filter((a) => a.side === 1 || seen(a))
    .map(({ control, memory, goal, ...publicData }) => publicData);
  const shots = w.shots.filter((a) => dist(a, origin) < 95);
  const events = w.events.filter(
    (e) =>
      w.t - e.t < 2.2 &&
      (dist(e, origin) < 85 || e.type === "secured" || e.type === "delivery" || e.type === "completed"),
  );
  return {
    ...w,
    units,
    shots,
    events,
    teams: [w.teams[0], { name: w.teams[1].name, score: w.teams[1].score }],
    players: w.players,
  };
}
