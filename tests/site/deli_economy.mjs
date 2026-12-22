// Run with Node 22+ from the repository root.
import assert from "node:assert/strict";
import * as shop from "../../deli-tycoon/business.js";
let seed = 2027;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const fresh = shop.fresh();
shop.tick(fresh, 42);
assert.equal(fresh.time, 0);
assert.equal(shop.purchase(fresh, "city"), false);
assert.equal(shop.claim(fresh), false);
assert.equal(shop.serve(fresh).gain, 12);
assert.equal(shop.serve(fresh), null);
shop.tick(fresh, 24);
assert(shop.lunch(fresh));
assert(fresh.book.lost > 0);
assert.throws(() => shop.restore(JSON.stringify({ ...fresh, cash: -1 })));
for (const manual of [true, false]) {
  const s = shop.fresh();
  const buys = [
    "oven",
    "sign",
    "menu",
    "city",
    "press",
    "cook",
    "menu",
    "sign",
    "sign",
    "city",
    "cook",
    "menu",
    "host",
    "sign",
    "buyer",
    "city",
    "menu",
    "press",
    "sign",
    "city",
    "host",
    "host",
    "buyer",
    "city",
  ];
  assert(shop.purchase(s, "cook"));
  shop.serve(s);
  for (let day = 1; day <= 25; day++) {
    const initial = day === 1 ? 150 : s.cash;
    shop.claim(s);
    for (let i = 0; i < 360; i++) {
      if (manual) shop.serve(s);
      if (buys.length && shop.purchase(s, buys[0])) buys.shift();
      shop.claim(s);
      shop.tick(s, 0.2);
    }
    assert.equal(s.time, shop.DAY);
    assert.equal(s.cash, initial + shop.profit(s.book) + s.book.prizes - s.book.spent);
    assert.deepEqual(shop.restore(JSON.stringify(s)), s);
    assert.equal(shop.serve(s), null);
    if (s.cities === 6 && s.goal === shop.goals.length) break;
    shop.startDay(s);
  }
  assert.equal(s.cities, 6);
  assert.equal(s.goal, shop.goals.length);
  assert(s.earnings > 0);
  console.log(manual ? "Active" : "Automatic", "completed every goal on day", s.day);
}
