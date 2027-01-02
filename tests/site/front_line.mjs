import test from "node:test";
import assert from "node:assert/strict";
import {
  addPlayer,
  clock,
  world,
  weather,
  ground,
  input,
  dt,
  zero,
  actor,
} from "../../fpv-front-line/world.mjs";
import {
  operate,
  integrate,
  projectiles,
  recover,
  shoot,
  hurt,
  visible,
} from "../../fpv-front-line/physics.mjs";
test("clock, deterministic layout, weather and validation", () => {
  for (const fps of [30, 60, 144]) {
    let i = 0;
    const step = clock(() => i++);
    for (let n = 0; n < fps; n++) step(1 / fps);
    assert.equal(i, 60);
  }
  assert.deepEqual(world(), world());
  assert.notDeepEqual(weather(0, 2), weather(90, 2));
  assert.throws(() => input({ turn: 9 }));
  assert.throws(() => input({ lift: NaN }));
  assert.deepEqual(input({ xp: 500 }), zero);
});
test("drone impact and loadouts, stamina, treatment", () => {
  const w = world(),
    p = addPlayer(w, "a"),
    q = addPlayer(w, "b", 1);
  const target = w.units.find((u) => u.role === "column");
  Object.assign(p.drone, { x: target.x, z: target.z, y: target.y + 1 });
  operate(w, p, zero);
  assert.equal(target.hp, 0);
  assert.equal(p.hits, 1);
  p.wait = 0;
  p.drone = q.drone = null;
  for (let i = 0; i < 150; i++) for (const a of [p, q]) operate(w, a, { ...zero, move: 1, fast: true });
  assert.ok(q.z > p.z && q.stamina < p.stamina && q.fatigue > 0);
  hurt(w, p, 23, "legs");
  assert.ok(p.bleed && p.legs < 100);
  operate(w, p, { ...zero, action: "heal" });
  assert.equal(p.bleed, 0);
  assert.equal(p.meds, 0);
});
test("drive, component wear and service consume resources", () => {
  const w = world(),
    p = addPlayer(w, "a");
  p.drone = null;
  operate(w, p, { ...zero, action: "use" });
  assert.equal(p.car, "rover");
  const u = w.units.find((u) => u.id === p.car);
  for (let i = 0; i < 60; i++) operate(w, p, { ...zero, move: 1 });
  assert.ok(u.fuel < 100 && u.z < 148 && u.pitch !== 0 && u.vy !== 0);
  hurt(w, u, 35, "legs");
  assert.equal(u.axle, 65);
  operate(w, p, { ...zero, action: "repair" });
  assert.equal(u.axle, 100);
  assert.equal(w.teams[0].stock, 31);
});
test("pulse recoil, reload and persistent breakable cover", () => {
  let w = world(),
    a = actor("test", "infantry", 1, 0, 0),
    b = actor("test2", "infantry", -1, 0, -6);
  w.cover = [{ x: 0, z: -3, w: 2, d: 1, h: 4, hp: 10, mat: "timber" }];
  assert.ok(!visible(w, a, b));
  shoot(w, a);
  assert.ok(a.kick > 0);
  for (let i = 0; i < 20; i++) projectiles(w, [a, b]);
  assert.ok(visible(w, a, b));
  assert.equal(b.hp, 100);
  a.cool = 0;
  shoot(w, a);
  for (let i = 0; i < 20; i++) projectiles(w, [a, b]);
  assert.ok(b.hp < 100);
  a.reload = 0.1;
  for (let i = 0; i < 8; i++) recover(a);
  assert.equal(a.ammo, 16);
});
import { step, snapshot } from "../../fpv-front-line/campaign.mjs";
test("unobserved contacts withheld and a stocked relay can report them", () => {
  const w = world(),
    u = addPlayer(w, "p");
  u.drone = null;
  w.units = w.units.filter((a) => a.side < 0);
  const a = w.units[0];
  a.x = 0;
  a.z = -64;
  assert.ok(!snapshot(w, "p").units.some((k) => k.id === a.id));
  w.posts[2].side = 1;
  assert.ok(snapshot(w, "p").units.some((k) => k.id === a.id));
});
test("squad orders, production, deliveries, NPC choices and continuity", () => {
  const w = world();
  addPlayer(w, "p");
  step(w, { p: { ...zero, order: 2 } });
  assert.equal(w.teams[0].order, 2);
  for (let i = 0; i < 1700; i++) step(w);
  assert.ok(w.units.find((a) => a.leader).state);
  assert.ok(w.units.some((a) => a.memory));
  assert.ok(w.teams[0].score > 0);
  assert.ok(w.posts[1].stock > 12);
  assert.ok(w.units.find((u) => u.id === "supply1").z < 150);
  const restored = JSON.parse(JSON.stringify(w));
  step(w);
  step(restored);
  assert.deepEqual(w, restored);
});
test("column run ends and freezes on timeout or last hit", () => {
  const w = world("run");
  const p = addPlayer(w, "p");
  for (let i = 0; i < 7300; i++) step(w);
  assert.equal(w.t, 120);
  assert.equal(w.result, "Time expired");
  const g = world("run");
  addPlayer(g, "p");
  for (const a of g.units) a.hp = 0;
  step(g);
  assert.equal(g.result, "Column stopped");
});
import { assignment, council } from "../../fpv-front-line/tasks.mjs";
test("a depleted post generates relief work and changes council relations on delivery", () => {
  const w = world(),
    p = addPlayer(w, "p");
  w.posts[0].stock = 1;
  w.trust = 56;
  assignment(w, [p]);
  assert.equal(w.job.type, "relief");
  assert.equal(council(w), "Neutral");
  w.posts[0].stock = 10;
  assignment(w, [p]);
  assert.equal(council(w), "Cooperating");
  assert.equal(p.xp, 10);
  assert.equal(w.job, null);
});
