// Game money is integer dollars. Only open-shop time advances the simulation.
export const DAY = 72;
export const places = [
  ["Rome, NY", 0, 0, 0],
  ["Syracuse, NY", 450, 15, 4],
  ["New York, NY", 2200, 50, 12],
  ["Chicago, IL", 7500, 105, 30],
  ["Austin, TX", 20000, 185, 75],
  ["Los Angeles, CA", 48000, 300, 165],
];
// Name, recipe, unlock cost, counter price and food cost.
export const recipes = [
  ["Dilly Classic", "Ham, Swiss & pickles", 0, 14, 4],
  ["Garden Stack", "Avocado, tomato & greens", 90, 20, 6],
  ["Empire Club", "Turkey, bacon & cheddar", 340, 30, 8],
  ["Italian Stallion", "Salami, provolone & peppers", 1050, 44, 11],
  ["Gold Rush", "Roast beef & truffle aioli", 3800, 69, 16],
];
export const pricing = [
  ["Value", 0.83, 1.35],
  ["Regular", 1, 1],
  ["Premium", 1.32, 0.73],
];
export const store = {
  oven: { name: "Bread oven", base: 65, max: 6, icon: "oven", benefit: "+$3 per sandwich" },
  sign: { name: "Neon sign", base: 80, max: 6, icon: "sign", benefit: "+25% foot traffic" },
  press: { name: "Panini press", base: 105, max: 5, icon: "press", benefit: "20% faster serving" },
  seats: { name: "Booth seating", base: 55, max: 4, icon: "seat", benefit: "+5 sec of patience" },
  cook: { name: "Sandwich artist", base: 120, max: 4, icon: "cook", benefit: "Serves orders for you" },
  host: { name: "Cashier", base: 145, max: 4, icon: "host", benefit: "+$4 in fast-service tips" },
  buyer: { name: "Supplier", base: 190, max: 3, icon: "buyer", benefit: "25% off base food cost" },
};
export const goals = [
  ["Serve 5 customers", 5, "sold", 55],
  ["Hire a sandwich artist", 1, "cook", 75],
  ["Offer 2 sandwiches", 2, "menu", 100],
  ["Open in Syracuse", 2, "cities", 175],
  ["Upgrade your shop 6 times", 6, "shop", 260],
  ["Open in New York City", 3, "cities", 650],
  ["Serve 80 customers", 80, "sold", 850],
  ["Open in Chicago", 4, "cities", 1250],
  ["Unlock the entire menu", 5, "menu", 1600],
  ["Open in Austin", 5, "cities", 2400],
  ["Build a team of 8", 8, "staff", 3200],
  ["Open in Los Angeles", 6, "cities", 6000],
];
// Events rotate to give each shift a different set of incentives.
const events = [
  ["Opening day", "Fast orders earn tips."],
  ["Market day", "30% more customers all day."],
  ["Food festival", "Every sandwich sells for $6 extra."],
  ["Game day", "Lunch rush lasts twice as long."],
  ["Rainy day", "20% less traffic. Customers tip $8 extra."],
];
export const today = (s) => events[s.day === 1 ? 0 : 1 + ((s.day - 2) % 4)];
export const lunch = (s) => s.time >= 24 && s.time < (today(s) === events[3] ? 52 : 38);
export const total = (s, keys) => keys.reduce((sum, k) => sum + s.level[k], 0);
export const employees = (s) => total(s, ["cook", "host", "buyer"]);
export const branchRate = (s) => places.slice(0, s.cities).reduce((n, a) => n + a[3], 0);
export const cookTime = (s) => (s.level.cook ? 4.2 / (s.level.cook * 1.2 ** s.level.press) : 0);
export const prepTime = (s) => 1.45 / 1.2 ** s.level.press;
export const patience = (s) => 17 + 5 * s.level.seats;
export const tipFor = (s, person) =>
  (person.wait < patience(s) * 0.48 ? 2 + 4 * s.level.host : 0) + (today(s) === events[4] ? 8 : 0);
export const price = (s, i) =>
  Math.round(recipes[i][3] * pricing[s.price][1]) + s.level.oven * 3 + (today(s) === events[2] ? 6 : 0);
export const foodCost = (s, i) => Math.ceil(recipes[i][4] * (1 - 0.25 * s.level.buyer));
export const cost = (s, k) => Math.round((store[k].base * (k === "cook" ? 4 : 2.65) ** s.level[k]) / 5) * 5;
export function traffic(s) {
  const boost = today(s) === events[1] ? 1.3 : today(s) === events[4] ? 0.8 : 1;
  return (
    ((1 + 0.25 * s.level.sign) *
      pricing[s.price][2] *
      (0.67 + s.rating * 0.08) *
      boost *
      (lunch(s) ? 1.85 : 1)) /
    3.35
  );
}
export function objective(s) {
  const g = goals[s.goal];
  if (!g) return null;
  const [name, required, k, reward] = g;
  const value = {
    sold: s.sold,
    cook: s.level.cook,
    menu: s.menu,
    cities: s.cities,
    shop: total(s, ["oven", "sign", "press", "seats"]),
    staff: employees(s),
  }[k];
  return { name, required, value: Math.min(required, value), reward, done: value >= required };
}
const ledger = () => ({
  sales: 0,
  ingredients: 0,
  tips: 0,
  branches: 0,
  spent: 0,
  prizes: 0,
  served: 0,
  lost: 0,
});
export const profit = (book) => book.sales + book.branches + book.tips - book.ingredients;
export function fresh() {
  const s = {
    version: 1,
    day: 1,
    time: 0,
    cash: 150,
    rating: 4.5,
    cities: 1,
    price: 1,
    menu: 1,
    goal: 0,
    sold: 0,
    earnings: 0,
    level: Object.fromEntries(Object.keys(store).map((k) => [k, 0])),
    book: ledger(),
    history: [],
    customers: [],
    serial: 0,
    next: 2.7,
    cool: 0,
    auto: 0,
    branchFraction: 0,
    started: false,
    won: false,
    catered: false,
  };
  for (let i = 0; i < 3; i++) arrive(s);
  return s;
}
function arrive(s) {
  const id = ++s.serial;
  const choice = Math.random() < 0.38 ? s.menu - 1 : Math.floor(Math.random() * s.menu);
  s.customers.push({ id, style: (id * 7 + 3) % 23, choice, wait: 0 });
}
export function startDay(s) {
  if (s.time < DAY) return;
  s.history.unshift({ day: s.day, ...s.book });
  s.history.length = Math.min(7, s.history.length);
  s.book = ledger();
  s.day++;
  s.time = 0;
  s.catered = false;
  s.next = 2.7;
  s.cool = 0;
  s.auto = 0;
  s.customers = [];
  arrive(s);
  arrive(s);
  s.started = true;
}
function spend(s, n) {
  if (s.cash < n) return false;
  s.cash -= n;
  s.book.spent += n;
  return true;
}
export function purchase(s, k) {
  if (s.time >= DAY) return false;
  if (k === "menu") {
    if (s.menu === recipes.length || !spend(s, recipes[s.menu][2])) return false;
    s.menu++;
    // The next guest tries the newly launched sandwich.
    if (s.customers.length) s.customers[0].choice = s.menu - 1;
  } else if (k === "city") {
    const place = places[s.cities];
    if (!place || s.sold < place[2] || !spend(s, place[1])) return false;
    s.cities++;
  } else {
    if (!Object.hasOwn(store, k) || s.level[k] >= store[k].max || !spend(s, cost(s, k))) return false;
    s.level[k]++;
  }
  return true;
}
export function claim(s) {
  const goal = objective(s);
  if (!goal?.done) return false;
  s.cash += goal.reward;
  s.book.prizes += goal.reward;
  s.goal++;
  return true;
}
export function serve(s, manual = true) {
  if (s.time >= DAY || !s.customers.length || (manual && s.cool > 0)) return null;
  const person = s.customers.shift();
  s.started = true;
  const fast = person.wait < patience(s) * 0.48;
  const tips = tipFor(s, person);
  const sale = price(s, person.choice),
    food = foodCost(s, person.choice);
  const gain = sale - food + tips;
  s.cash += gain;
  s.sold++;
  s.earnings += gain;
  s.book.sales += sale;
  s.book.ingredients += food;
  s.book.served++;
  s.book.tips += tips;
  s.rating = Math.max(
    1,
    Math.min(5, s.rating + (fast ? 0.04 : person.wait > patience(s) * 0.88 ? -0.025 : 0.01)),
  );
  if (manual) s.cool = prepTime(s);
  return { kind: "sale", id: person.id, gain, tips, manual };
}
// Call in small increments so that burst traffic, timeout and automation have
// the same order at every rendering and simulation speed.
export function tick(s, seconds) {
  const changes = [];
  if (!s.started || s.time >= DAY) return changes;
  let left = Math.min(DAY - s.time, seconds);
  while (left > 0) {
    const dt = Math.min(left, 0.1);
    left -= dt;
    s.time = Math.min(DAY, s.time + dt);
    if (DAY - s.time < 1e-8) s.time = DAY;
    s.cool = Math.max(0, s.cool - dt);
    for (const q of s.customers) q.wait += dt;
    while (s.customers[0]?.wait >= patience(s)) {
      const gone = s.customers.shift();
      s.rating = Math.max(1, s.rating - 0.22);
      s.book.lost++;
      changes.push({ kind: "lost", id: gone.id });
    }
    if (s.next > 0) s.next -= dt;
    if (s.next <= 0 && s.customers.length < 5) {
      arrive(s);
      s.next = (0.85 + Math.random() * 0.3) / traffic(s);
    }
    if (s.level.cook) {
      s.auto = Math.min(1, s.auto + dt / cookTime(s));
      if (s.auto >= 1 && s.customers.length && s.time < DAY) {
        changes.push(serve(s, false));
        s.auto = 0;
      }
    }
    s.branchFraction += dt * branchRate(s);
    const income = Math.floor(s.branchFraction);
    if (income) {
      s.branchFraction -= income;
      s.cash += income;
      s.book.branches += income;
      s.earnings += income;
    }
  }
  s.time = Math.round(s.time * 1e9) / 1e9;
  return changes;
}

export function restore(json) {
  const s = JSON.parse(json);
  const range = (n, a, b) => Number.isFinite(n) && n >= a && n <= b;
  const whole = (n, a = 0, b = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && range(n, a, b);
  const book = (b) => b && Object.keys(ledger()).every((k) => whole(b[k]));
  if (
    !s ||
    s.version !== 1 ||
    !whole(s.day, 1) ||
    !whole(s.menu, 1, recipes.length) ||
    !whole(s.price, 0, 2) ||
    !range(s.time, 0, DAY) ||
    !range(s.rating, 1, 5) ||
    !whole(s.cities, 1, places.length) ||
    !whole(s.goal, 0, goals.length) ||
    !["cash", "serial", "earnings", "sold"].every((k) => whole(s[k])) ||
    !range(s.cool, 0, 2) ||
    !range(s.auto, 0, 1) ||
    !range(s.branchFraction, 0, 1) ||
    !range(s.next, -1, 12) ||
    typeof s.started !== "boolean" ||
    typeof s.catered !== "boolean" ||
    typeof s.won !== "boolean" ||
    !Object.entries(store).every(([k, v]) => whole(s.level?.[k], 0, v.max)) ||
    !book(s.book) ||
    !Array.isArray(s.history) ||
    !s.history.every((b) => book(b) && whole(b.day, 1)) ||
    !Array.isArray(s.customers) ||
    s.customers.length > 5 ||
    !s.customers.every(
      (q) =>
        whole(q.id, 1) &&
        whole(q.style, 0, 22) &&
        whole(q.choice, 0, s.menu - 1) &&
        range(q.wait, 0, patience(s) + 0.1),
    )
  )
    throw Error("Invalid save");
  return s;
}
