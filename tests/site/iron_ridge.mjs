// node --test tests/site/iron_ridge.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { create, tick, clear, target, hold, models, limit } from "../../iron-ridge/battle.mjs";
const idle = { speed: 0, turn: 0, look: 0, fire: false };
function step(f, frames, controls = idle) {
  for (let i = 0; i < frames; i++) tick(f, controls, 1 / 60);
}
function duel(angle, wall = false) {
  const f = create(0, 0, 71);
  const [t, , , e] = f.units;
  f.units = [t, e];
  Object.assign(t, { x: 0, z: 18 });
  Object.assign(e, { x: 0, z: 0, yaw: angle, reload: 99 });
  if (wall) f.cover.push({ x: 0, z: 10, w: 3, d: 1 });
  step(f, 16, { ...idle, fire: true });
  assert.equal(f.shots, 1);
  return f;
}
test("cover blocks sight and rounds, armor facing changes damage", () => {
  const f = duel(0, true);
  assert.equal(f.damage, 0);
  assert.equal(clear(f, ...f.units), false);
  assert.equal(target(f, f.units[0]), null);
  assert.ok(f.events.some((e) => e.type === "impact"));
  const front = duel(Math.PI),
    side = duel(Math.PI * 0.5),
    rear = duel(0);
  assert.ok(front.damage < side.damage && side.damage < rear.damage);
  assert.equal(rear.hits, 1);
});
test("contested ridge freezes the clock, then capture wins", () => {
  const f = create(0, 0, 60);
  const [p, , , e] = f.units;
  f.units = [p, e];
  p.z = 5;
  e.z = -5;
  e.reload = 90;
  f.cap = hold - 1;
  step(f, 100);
  assert.ok(f.contested);
  assert.equal(f.cap, hold - 1);
  e.z = -91;
  step(f, 68);
  assert.equal(f.result, "Victory");
});
test("both platoons can win by elimination", () => {
  for (const team of [1, -1]) {
    const f = create();
    for (const t of f.units) if (t.team === team) t.hp = 0;
    step(f, 1);
    assert.equal(f.result, team === 1 ? "Defeat" : "Victory");
  }
});
test("all six tank and map combinations finish a full battle", () => {
  for (const map of [0, 1])
    for (let i = 0; i < models.length; i++) {
      const f = create(i, map, 42);
      while (!f.result && f.time < limit + 1) {
        const p = f.units[0],
          lock = target(f, p);
        step(f, 6, { ...idle, lock, speed: p.z > 8 ? 1 : 0, fire: !!lock });
        f.events.length = 0;
      }
      assert.ok(f.result);
      assert.ok(f.hits > 0);
      assert.ok(f.units.every((u) => Number.isFinite(u.x) && Number.isFinite(u.z) && u.hp >= 0));
      console.log(map, models[i].name, f.result, Math.round(f.time), f.damage);
    }
});
