import { catering, bonus } from "./catering.js?v=1";
import {
  tipFor,
  DAY,
  places,
  recipes,
  pricing,
  store,
  goals,
  branchRate,
  employees,
  cookTime,
  prepTime,
  patience,
  price,
  foodCost,
  traffic,
  cost,
  objective,
  today,
  lunch,
  profit,
  fresh,
  startDay,
  purchase,
  serve,
  tick,
  restore,
  claim,
} from "./business.js?v=1";
import { scene } from "./scene.js?v=1";
import { art } from "./art.js?v=1";
import { icon } from "./icons.js?v=1";

const $ = (s) => document.querySelector(s);
const modal = $("#modal"),
  world = scene($("#floor"));
const KEY = "dilly-deli-tycoon-v1";
const money = (n) => (n < 0 ? "−$" + (-n).toLocaleString("en-US") : "$" + n.toLocaleString("en-US"));
const assets = new Map();
function image(name) {
  if (!assets.has(name)) assets.set(name, art(name));
  return assets.get(name);
}
const pic = (k) => `<img alt="" src="${image(k)}">`;
const write = (id, text) => {
  const el = $(id);
  if (el.textContent !== String(text)) el.textContent = text;
};
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
document.querySelectorAll("[data-sprite]").forEach((el) => (el.src = image(el.dataset.sprite)));
let s = fresh(),
  speed = 1,
  sound = true,
  tab = "shop",
  audio,
  dialog = "",
  messageTimer,
  renderKey = "",
  goalKey = "",
  saved = true;
try {
  const json = localStorage.getItem(KEY);
  if (json) s = restore(json);
  sound = localStorage.getItem(KEY + "-audio") !== "off";
} catch {
  saved = false;
  $("#saved").textContent = "Save unavailable";
}
function save() {
  if (!saved) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    localStorage.setItem(KEY + "-audio", sound ? "on" : "off");
  } catch {
    saved = false;
    $("#saved").textContent = "Save unavailable";
  }
}
function chime(...freqs) {
  if (!sound || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume().catch(() => {});
    freqs.forEach((hz, i) => {
      const o = audio.createOscillator(),
        g = audio.createGain(),
        t = audio.currentTime + 0.074 * i;
      o.type = "triangle";
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.139, t + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.29);
      o.connect(g);
      g.connect(audio.destination);
      o.start(t);
      o.stop(t + 0.31);
    });
  } catch {
    sound = false;
    updateSound();
  }
}
function updateSound() {
  $("#sound").setAttribute("aria-pressed", String(sound));
  $("#sound").innerHTML = icon(sound ? "sound" : "mute");
}
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (el.textContent = ""), 2350);
}
const buy = (k, amount, label) =>
  `<button class="buy" data-buy="${k}" aria-label="${label} for ${money(amount)}" data-cost="${amount}">${money(amount)} ${icon("plus")}</button>`;
const badge = (text) => `<span class="badge">${text}</span>`;
function row(imageKey, name, detail, action, b = "") {
  return `<article>${pic(imageKey)}<div><h3>${name} ${b}</h3><p>${detail}</p></div>${action}</article>`;
}
function item(k) {
  const entry = store[k],
    lv = s.level[k];
  let benefit = entry.benefit;
  if (k === "cook")
    benefit = lv ? `1 automatic sale every ${cookTime(s).toFixed(1)}s` : "Auto-serves customers";
  const level = tab === "shop" ? "Lv. " + lv : "× " + lv;
  return row(
    entry.icon,
    entry.name,
    benefit,
    lv === entry.max ? badge("Max") : buy(k, cost(s, k), entry.name),
    badge(level),
  );
}
function panel() {
  const title = { shop: "Shop upgrades", staff: "Your team", menu: "Sandwich menu", cities: "Franchises" }[tab];
  const detail = {
    shop: "",
    staff: employees(s) + " hired",
    menu: s.menu + " / " + recipes.length,
    cities: s.cities + " / " + places.length,
  }[tab];
  let html = `<div class="heading"><h2>${title}</h2><span>${detail}</span></div>`;
  if (tab === "shop") html += ["oven", "sign", "press", "seats"].map(item).join("");
  if (tab === "staff") {
    html += ["cook", "host", "buyer"].map(item).join("");
    html += `<p class="tip">Hiring is a one-time cost. Staff work while the shop is open. You can still serve orders yourself.</p>`;
  }
  if (tab === "menu") {
    html += `<div class="prices">${pricing.map(([name], i) => `<button data-price="${i}" aria-pressed="${i === s.price}">${name}</button>`).join("")}</div>
   <p class="tip">${["17% lower prices · 35% more traffic", "Standard prices and foot traffic", "32% higher prices · 27% less traffic"][s.price]}</p>`;
    for (let i = 0; i < Math.min(recipes.length, s.menu + 1); i++) {
      const [name, ingredients, unlock] = recipes[i];
      html += row(
        "sub" + i,
        name,
        ingredients,
        i < s.menu
          ? `<div class="number">${money(price(s, i))}<small>${money(price(s, i) - foodCost(s, i))} net</small></div>`
          : buy("menu", unlock, "Unlock " + name),
      );
    }
  }
  if (tab === "cities") {
    html += `<p class="tip">Rome is your flagship. New locations run independently and pay you every open second.</p>`;
    places.forEach(([name, fee, needed, rate], i) => {
      const open = i < s.cities,
        available = i === s.cities && s.sold >= needed;
      const note = open
        ? i
          ? "Earning " + money(rate) + "/sec"
          : "Flagship · " + s.sold + " served"
        : (s.sold < needed ? Math.min(s.sold, needed) + " / " + needed + " served · " : "") +
          "Earn " +
          money(rate) +
          "/sec";
      const action = open
        ? badge("Open")
        : available
          ? buy("city", fee, "Open in " + name)
          : `<span class="locked">${icon("lock")} ${money(fee)}</span>`;
      html += row(i ? "shop" : "map", name, note, action);
    });
  }
  $("#panel").innerHTML = html;
  document
    .querySelectorAll("nav button")
    .forEach((el) => el.setAttribute("aria-pressed", el.dataset.tab === tab));
}
function goal() {
  const g = objective(s);
  if (!g) {
    $("#goal").innerHTML =
      `${pic("trophy")}<div><small>Coast to coast</small><h3>All goals complete!</h3><p>${money(s.earnings)} lifetime profit</p></div>`;
    return;
  }
  $("#goal").innerHTML =
    `${pic("trophy")}<div><small>Goal ${s.goal + 1} of ${goals.length}</small><h3>${g.name}</h3>
   <div class="progress"><progress value="${g.value}" max="${g.required}"></progress><span>${g.value}/${g.required}</span></div></div>
   ${g.done ? `<button data-act="claim" class="gold">Claim ${money(g.reward)}</button>` : `<strong>+${money(g.reward)}</strong>`}`;
}
function ui() {
  write("#money", money(s.cash));
  write("#stars", s.rating.toFixed(1));
  write("#shops", s.cities + "/" + places.length);
  write("#day-number", "Day " + s.day);
  const mins = 480 + Math.floor((s.time * 600) / DAY),
    hr = Math.floor(mins / 60);
  write("#time", (hr % 12 || 12) + ":" + String(mins % 60).padStart(2, "0") + (hr >= 12 ? " PM" : " AM"));
  $("#track").style.transform = "scaleX(" + s.time / DAY + ")";
  $("#rush").hidden = !lunch(s);
  const waiting = s.customers.length,
    food = s.customers[0]?.choice;
  const src = image(waiting ? "sub" + food : "shop");
  if ($("#dish").src !== src) $("#dish").src = src;
  write("#queue", waiting ? "Next order · " + waiting + " in line" : "Counter clear");
  write("#order", waiting ? recipes[food][0] : "All caught up");
  const tip = waiting ? tipFor(s, s.customers[0]) : 0;
  write(
    "#value",
    waiting
      ? "+" +
          money(price(s, food) - foodCost(s, food)) +
          " profit" +
          (tip ? "  ·  +" + money(tip) + " tip" : "")
      : "Next customer in " + Math.max(1, Math.ceil(s.next)) + "s",
  );
  const blocked = !waiting || s.cool > 0;
  $("#serve").disabled = blocked;
  write("#serve span", !waiting ? "Waiting…" : s.cool > 0 ? "Prepping…" : "Serve order");
  $("#serve").style.setProperty("--filled", Math.max(0, 1 - s.cool / prepTime(s)) * 100 + "%");
  $("#catering").hidden = s.catered || s.time < 12;
  write("#catering", "Catering +" + money(bonus(s)));
  $("#auto").hidden = !s.level.cook;
  if (s.level.cook) write("#auto", "Crew  ·  " + cookTime(s).toFixed(1) + "s per order");
  const key = [
    tab,
    s.price,
    s.menu,
    s.cities,
    s.day,
    ...Object.values(s.level),
    tab === "cities" ? s.sold : 0,
  ].join(":");
  if (renderKey !== key) {
    renderKey = key;
    panel();
  }
  document.querySelectorAll("[data-cost]").forEach((el) => {
    const lock = s.cash < Number(el.dataset.cost);
    el.disabled = lock;
    el.title = lock
      ? "Need " + money(Number(el.dataset.cost) - s.cash) + " more"
      : el.getAttribute("aria-label");
  });
  const g = objective(s);
  const goalState = [s.goal, g?.value, !g ? s.earnings : 0].join("-");
  if (goalKey !== goalState) {
    goalKey = goalState;
    goal();
  }
}
const action = (key, text, cls = "") => `<button class="${cls}" data-act="${key}">${text}</button>`;
function show(kind, title, kicker, html, buttons, close = true) {
  dialog = kind;
  modal.innerHTML = `${close ? action("close", icon("close"), "close icon") : ""}<small>${kicker}</small><h2 id="modal-title">${title}</h2>${html}<div class="actions">${buttons}</div>`;
  if (close) modal.querySelector(".close").setAttribute("aria-label", "Close");
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  save();
}
function close() {
  dialog = "";
  modal.close();
  last = performance.now();
}
function pause() {
  show(
    "pause",
    "On break",
    "Day " + s.day,
    `<p>The clock is paused. Your customers will wait for you.</p>`,
    action("settings", "How to play") + action("close", "Resume", "green"),
  );
}
function settings() {
  show(
    "settings",
    "Run the deli",
    "How to play",
    `<p>Serve the first customer to start your 72-second day. Tap the counter or press Space. Quick service earns tips. Slow service costs stars.</p>
 <p>Hire a sandwich artist to serve automatically. Set menu prices, buy upgrades and claim rewards. Watch for the lunch rush at noon.</p>
 <p>Catering orders appear at 10 AM. Open all six shops to build a national chain. Your branches pay while the game is running.</p>
 <p>${saved ? "Progress saves in this browser. The clock pauses when you leave." : "Browser storage is unavailable. This game will reset when you leave."}</p>`,
    action("reset", "Reset save", "warning") +
      action("sound", sound ? "Mute" : "Unmute") +
      action("close", "Got it", "green"),
  );
}
const line = (name, n, cls = "") => `<div class="line ${cls}"><span>${name}</span><b>${n}</b></div>`;
function report(end = false) {
  const b = s.book,
    history = s.history.slice(0, 4);
  const [name, description] = today(s);
  const next = today({ ...s, day: s.day + 1 });
  show(
    end ? "end" : "report",
    end ? "Closed for today" : "Daily report",
    "Day " + s.day + " · " + name,
    `<p>${description}</p>
 ${line("Rating", s.rating.toFixed(1) + " / 5")}
 ${line("Customers", b.served + " served · " + b.lost + " left")}
 ${line("Sales", money(b.sales))}${line("Ingredients", money(-b.ingredients))}${line("Tips", money(b.tips))}
 ${line("Franchises", money(b.branches))}${line("Operating profit", money(profit(b)), "positive")}
 ${line("Expansion & upgrades", money(-b.spent))}${line("Rewards & catering", money(b.prizes))}${line("Available cash", money(s.cash), "sum")}
 ${end ? `<p><b>Tomorrow · ${next[0]}</b><br>${next[1]}</p>` : `<p>${s.sold} lifetime orders · ${money(s.earnings)} profit<br>${(traffic(s) * 60).toFixed(0)} potential arrivals per minute · ${patience(s)}s patience<br>${money(branchRate(s))}/sec from other shops</p>`}
 ${history.length ? `<details><summary>Previous days</summary>${history.map((d) => line("Day " + d.day + " · " + d.served + " orders", money(profit(d)))).join("")}</details>` : ""}`,
    end ? action("next", "Start day " + (s.day + 1), "green") : action("close", "Back to shop", "green"),
    !end,
  );
}
function sale(e) {
  if (!e) return;
  world.note(e);
  if (e.kind === "lost") chime(175, 122);
  else if (e.manual) chime(623, 932);
}
function buyItem(k) {
  if (!purchase(s, k)) return;
  chime(392, 494, 587, 784);
  if (k === "city") {
    if (s.cities === places.length && !s.won) {
      s.won = true;
      show(
        "win",
        "Coast to coast!",
        "National franchise",
        `<img class="cover" src="cover.webp" alt="Dilly Deli storefront"><p>Your first shop in Rome grew into a chain of six. You've served ${s.sold} customers in ${s.day} days. Your branches now earn ${money(branchRate(s))} per second.</p>`,
        action("close", "Keep playing", "green"),
      );
    } else toast(places[s.cities - 1][0] + " is open! +" + money(places[s.cities - 1][3]) + "/sec");
  } else if (k === "menu") toast(recipes[s.menu - 1][0] + " added to the menu");
  else {
    if (k === "cook") s.started = true;
    toast(store[k].name + " · " + (tab === "shop" ? "Level " : "Team size ") + s.level[k]);
  }
}
const special = catering({ show, close, game: () => s, save, chime, refresh });
const acts = {
  offer: special.offer,
  accept: special.begin,
  forfeit: special.forfeit,
  serve: () => sale(serve(s)),
  speed: () => {
    speed = speed === 3 ? 1 : speed + 1;
    write("#speed", speed + "×");
  },
  sound: () => {
    sound = !sound;
    updateSound();
    chime(660);
    if (dialog === "settings") settings();
  },
  pause,
  settings,
  close,
  report: () => report(false),
  next: () => {
    startDay(s);
    close();
    world.clear();
    chime(392, 587, 784);
    toast(today(s).join(" · "));
  },
  claim: () => {
    if (claim(s)) {
      chime(523, 659, 784, 1046);
      toast("Reward collected!");
    }
  },
  reset: () =>
    show(
      "reset",
      "Start over?",
      "Reset save",
      "<p>This erases every shop, sandwich, goal and dollar in this browser.</p>",
      action("settings", "Cancel") + action("erase", "Erase save", "warning"),
    ),
  erase: () => {
    s = fresh();
    speed = 1;
    write("#speed", "1×");
    saved = true;
    world.clear();
    close();
    $("#saved").innerHTML = icon("save") + "Saved on this device";
    toast("Welcome back to Rome!");
  },
};
function refresh() {
  world.draw(s, 0);
  ui();
  save();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.dataset.ingredient !== undefined) {
    special.pick(+b.dataset.ingredient);
    return;
  }
  if (b.dataset.tab) {
    tab = b.dataset.tab;
    $("#panel").scrollTop = 0;
    if (!b.closest("nav") && innerWidth <= 880) $("#manage").scrollIntoView({ block: "start" });
  } else if (b.dataset.buy) buyItem(b.dataset.buy);
  else if (b.dataset.price !== undefined) s.price = Number(b.dataset.price);
  else acts[b.dataset.act]?.();
  refresh();
});
$("#floor").addEventListener("click", () => {
  acts.serve();
  refresh();
});
modal.addEventListener("cancel", (e) => {
  e.preventDefault();
  if (dialog !== "end" && dialog !== "kitchen") close();
});
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || modal.open) return;
  if (e.code === "Space" && (!e.target.closest("button, a") || e.target.id === "serve")) {
    e.preventDefault();
    if (!e.repeat) {
      acts.serve();
      refresh();
    }
  }
  if (e.key.toLowerCase() === "p") pause();
});
let last = performance.now(),
  lastUi = 0,
  lastSave = 0,
  lastDraw = 0;
function loop(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (dialog === "kitchen") special.step(now);
  if (!dialog && !document.hidden) {
    const changes = tick(s, Math.max(0, dt) * speed);
    changes.forEach(sale);
    if (now - lastDraw > 32 || changes.length) {
      world.draw(s, Math.min(0.1, (now - lastDraw) / 1000) * speed);
      lastDraw = now;
    }
    if (now - lastUi > 90 || changes.length) {
      ui();
      lastUi = now;
    }
    if (now - lastSave > 1800) {
      save();
      lastSave = now;
    }
    if (s.time >= DAY) report(true);
  }
  requestAnimationFrame(loop);
}
document.addEventListener("visibilitychange", () => {
  last = performance.now();
  if (document.hidden) save();
});
window.addEventListener("pagehide", save);
updateSound();
ui();
world.draw(s, 0);
if (s.time >= DAY) report(true);
else if (s.started) pause();
requestAnimationFrame(loop);
