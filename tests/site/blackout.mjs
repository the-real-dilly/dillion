// Run with Node 22+ via node --test tests/site/blackout.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  newGame,
  tick,
  act,
  nearby,
  nodes,
  lift,
  player,
  objective,
  distance,
  bearing,
  shelters,
  remove,
} from "../../blackout/world.js";

function walk(g, x, z) {
  const p = g.players[0],
    to = { x, z };
  for (let n = 0; n < 1000 && distance(to, p) > 0.24; n++) {
    if (!p.cold && g.enemies.some((e) => distance(e, p) < 11)) act(g, 0, "pulse");
    tick(g, { 0: { look: bearing(p, to), f: 1, run: true } }, 1 / 30);
    assert.ok(p.hp > 0);
  }
  assert.ok(distance(to, p) < 0.3, "Couldn't reach " + JSON.stringify(to) + " from " + [p.x, p.z]);
}
for (let ending of ["cut", "merge"])
  test("Full run on foot to " + ending, () => {
    const g = newGame(),
      p = g.players[0];
    act(g, 0, "core", ending);
    assert.equal(g.ending, null);
    assert.equal(objective(g, p), nodes[0]);
    walk(g, 0, 64);
    walk(g, -3, 64);
    assert.equal(nearby(g, p).type, "relay");
    act(g, 0, "relay", 1);
    assert.equal(g.nodes[0], false);
    act(g, 0, "relay", 9);
    assert.equal(g.nodes[0], true);
    walk(g, 0, 48);
    walk(g, 48, 48);
    walk(g, 48, 1);
    walk(g, 51, 1);
    act(g, 0, "relay", 36);
    assert.equal(g.nodes[2], true);
    walk(g, 48, 0);
    walk(g, 0, 0);
    walk(g, 0, -48);
    walk(g, -72, -48);
    walk(g, -72, -45);
    act(g, 0, "relay", 17);
    assert.equal(g.nodes[1], true);
    assert.equal(objective(g, p), lift);
    walk(g, -72, -48);
    walk(g, -48, -48);
    walk(g, -48, -96);
    walk(g, 91, -96);
    walk(g, 91, -92);
    act(g, 0, "lift");
    assert.equal(p.z, -225);
    walk(g, 0, -274);
    act(g, 0, "core", ending);
    assert.equal(g.ending, ending);
  });
test("Driving triggers roadblocks and EMP stuns nearby enemies", () => {
  const g = newGame(),
    p = g.players[0];
  Object.assign(p, { x: 3, z: 78 });
  act(g, 0, "drive");
  assert.equal(p.car, 0);
  for (let i = 0; i < 210; i++) tick(g, { 0: { f: 1 } }, 1 / 30);
  assert.ok(g.meters > 80);
  assert.equal(g.blocked, true);
  act(g, 0, "exit");
  assert.equal(p.car, -1);
  Object.assign(g.enemies[1], { x: p.x, z: p.z });
  act(g, 0, "pulse");
  assert.equal(g.enemies[1].stun, 8);
  assert.equal(p.cold, 18);
});
test("Repeated use of shelters changes the patrol response", () => {
  const g = newGame(),
    p = g.players[0],
    s = shelters[1];
  Object.assign(p, { x: s.x, z: s.z + 8, shield: 0, hp: 84 });
  walk(g, s.x, s.z);
  walk(g, s.x, s.z + 8);
  assert.equal(g.search, false);
  walk(g, s.x, s.z);
  assert.equal(g.search, true);
  const e = g.enemies[3];
  Object.assign(e, { x: s.x, z: s.z + 9, stun: 0 });
  tick(g, {}, 0.016);
  assert.equal(e.target, 0);
});
test("Co-op validates proximity and shares restored relays", () => {
  const g = newGame();
  g.players[1] = player(1);
  act(g, 1, "relay", 9);
  assert.equal(g.nodes[0], false);
  Object.assign(g.players[0], { x: -5, z: 66 });
  act(g, 0, "relay", 9);
  assert.equal(g.nodes[0], true);
  assert.notEqual(objective(g, g.players[1]), nodes[0]);
  remove(g, 1);
  assert.equal(Object.keys(g.players).length, 1);
});
