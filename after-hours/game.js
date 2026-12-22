import { drawFood, produce, names } from "./produce.js?v=1";
const $ = (s) => document.querySelector(s);
const canvas = $("#counter"),
  c = canvas.getContext("2d");
const overlay = $("#overlay");
const minimal = matchMedia("(prefers-reduced-motion: reduce)").matches;
const menus = [
  ["Garden club", "tomato", "cucumber", "onion"],
  ["Sunrise cup", "orange", "berry", "kiwi"],
  ["Pink lemonade", "berry", "orange", "berry"],
  ["Green cooler", "kiwi", "cucumber", "kiwi"],
  ["Market salad", "orange", "tomato", "onion"],
  ["Brunch box", "tomato", "cucumber", "berry", "orange"],
  ["Night special", "berry", "kiwi", "orange", "cucumber"],
];
const all = Object.keys(names).filter((key) => key !== "pan");
const range = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
const read = (key, fallback) => {
  try {
    return localStorage.getItem("after-hours-" + key) ?? fallback;
  } catch {
    return fallback;
  }
};
const store = (key, value) => {
  try {
    localStorage.setItem("after-hours-" + key, value);
  } catch {}
};
const number = (n) => n.toLocaleString("en-US");
let state = "menu",
  width = 0,
  height = 0,
  radius,
  frame,
  then,
  sound = read("sound", "on") === "on";
let best = Number(read("best", 0)) || 0,
  context,
  noise;
let score,
  elapsed,
  penalty,
  orders,
  slices,
  streak,
  maxCombo,
  lastSlice,
  rushUntil,
  wave,
  next,
  ticket,
  recipe;
let food = [],
  bits = [],
  pips = [],
  trails = new Map(),
  labels = [],
  keyboard = false;
const remaining = () => Math.max(0, 60 - elapsed - penalty);
const stamp = () => performance.now() / 1000;
function audio() {
  if (!sound || !window.AudioContext) return;
  if (!context) {
    context = new AudioContext();
    noise = context.createBuffer(1, context.sampleRate * 0.12, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = range(-1, 1) * (1 - i / data.length) ** 2;
  }
  if (context.state === "suspended") context.resume().catch(() => {});
}
function tone(f, duration = 0.15, delay = 0, end = f) {
  if (!sound || !context) return;
  const t = context.currentTime + delay,
    g = context.createGain(),
    s = f ? context.createOscillator() : context.createBufferSource();
  if (f) {
    s.frequency.setValueAtTime(f, t);
    s.frequency.exponentialRampToValueAtTime(end, t + duration);
  } else s.buffer = noise;
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(f ? 0.105 : 0.21, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  s.connect(g);
  g.connect(context.destination);
  s.start(t);
  s.stop(t + duration);
}
function chord(notes) {
  notes.forEach((hz, i) => tone(hz, 0.28, i * 0.082));
}
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const pixel = Math.min(devicePixelRatio, 2);
  if (width && height) {
    for (const item of [...food, ...bits, ...pips, ...labels]) {
      item.x *= w / width;
      item.y *= h / height;
      item.vx *= w / width;
      item.vy *= h / height;
      if (item.g) item.g *= h / height;
    }
  }
  width = w;
  height = h;
  radius = clamp(Math.min(w, h) * 0.079, 22, 77);
  canvas.width = w * pixel;
  canvas.height = h * pixel;
  c.setTransform(pixel, 0, 0, pixel, 0, 0);
  trails.clear();
  for (const f of food) f.r = radius;
  if (state === "paused") draw();
}
function menu() {
  state = "menu";
  cancelAnimationFrame(frame);
  $("#title").hidden = $("#home").hidden = false;
  $("#hud").hidden = $("#pause").hidden = true;
  $("#best").textContent = number(best);
  c.clearRect(0, 0, width, height);
}
function show(title, kicker, html, ok, action, cancel, back) {
  $("#heading").textContent = title;
  $("#kicker").textContent = kicker;
  $("#details").innerHTML = html;
  $("#confirm").textContent = ok;
  $("#cancel").textContent = cancel;
  $("#confirm").onclick = () => {
    overlay.close();
    action();
  };
  $("#cancel").onclick = () => {
    overlay.close();
    back();
  };
  overlay.oncancel = (e) => {
    e.preventDefault();
    overlay.close();
    if (state === "paused") resume();
    else back();
  };
  overlay.showModal();
}
function guide() {
  const pic = (type) => `<img src="${produce[type].icon}" alt="${names[type]}">`;
  show(
    "How to play",
    "Dilly Deli · After Hours",
    `<p>${pic("tomato")}${pic("cucumber")}${pic("onion")} <b>Fill the ticket</b></p>
 <p>Swipe or drag across ingredients. Any slice scores. Match the pictures in any order for extra points. Identical pictures need separate cuts.</p>
 <p><b>Slice in quick succession</b> for up to 5× points. Every third order starts a six-second double-score rush.</p>
 <p>${pic("pan")} <b>Skip the hot pan.</b> It costs four seconds and breaks your streak.</p>
 <p>Press 1–6 to slice by number, or P to pause. Your best score stays on this device.</p>`,
    "Start shift",
    start,
    "Back",
    menu,
  );
}
function start() {
  audio();
  cancelAnimationFrame(frame);
  resize();
  score = elapsed = penalty = orders = slices = streak = maxCombo = wave = rushUntil = 0;
  recipe = null;
  lastSlice = -10;
  next = 0.05;
  food = [];
  bits = [];
  pips = [];
  labels = [];
  trails.clear();
  $("#title").hidden = $("#home").hidden = true;
  $("#hud").hidden = $("#pause").hidden = false;
  newTicket();
  hud();
  chord([440, 659, 880]);
  resume();
}
function resume() {
  audio();
  state = "playing";
  then = stamp();
  trails.clear();
  frame = requestAnimationFrame(loop);
}
function pause() {
  if (state !== "playing") return;
  cancelAnimationFrame(frame);
  state = "paused";
  trails.clear();
  show(
    "On break",
    "Kitchen paused",
    `<p>${number(score)} points · ${orders} orders · ${Math.ceil(remaining())} seconds left</p><p>Swipe across ingredients to fill the ticket. Avoid hot pans.</p>`,
    "Resume",
    resume,
    "End shift",
    finish,
  );
}
function finish() {
  state = "finished";
  cancelAnimationFrame(frame);
  trails.clear();
  const record = score > best;
  best = Math.max(score, best);
  store("best", best);
  chord([784, 659, 523, 392]);
  const lines = [
    ["Shift score", number(score)],
    ["Orders filled", orders],
    ["Ingredients sliced", slices],
    ["Best combo", maxCombo + "×"],
    ["Personal best", number(best)],
  ];
  show(
    "Shift report",
    record ? "New personal best" : "Dilly Deli · Closed",
    lines.map(([label, value]) => `<div class="line">${label}<b>${value}</b></div>`).join(""),
    "Play again",
    start,
    "Main menu",
    menu,
  );
}
function newTicket() {
  recipe =
    orders === 0 ? menus[1] : pick(menus.filter((m) => m !== recipe && (orders >= 2 || m.length === 4)));
  ticket = recipe.slice(1).map((type) => ({ type, done: false }));
  $("#recipe").textContent = recipe[0];
  $("#order-id").textContent = "Ticket " + String(orders + 1).padStart(2, "0");
  $("#items").innerHTML = ticket
    .map(({ type }) => `<span><img alt="${names[type]}" src="${produce[type].icon}"></span>`)
    .join("");
}
function setText(id, value) {
  const node = $(id);
  if (node.textContent !== String(value)) node.textContent = value;
}
function hud() {
  const left = remaining();
  setText("#score", number(score));
  setText("#timer", Math.ceil(left));
  $("#timer").classList.toggle("low", left <= 10);
  const rush = elapsed < rushUntil;
  $("#hud").classList.toggle("rush", rush);
  setText("#combo", streak > 1 ? Math.min(streak, 5) + "× combo" : "");
  $("#meter div").style.transform = `scaleX(${left / 60})`;
  $("#meter div").classList.toggle("low", left <= 10);
  setText(
    "#hint",
    rush
      ? "Double points · " + Math.ceil(rushUntil - elapsed) + "s"
      : elapsed < 4 && !slices
        ? "Swipe across the ingredients"
        : elapsed < 8 && wave >= 3
          ? "Avoid hot pans · −4 seconds"
          : left <= 5
            ? "Last call"
            : "",
  );
}
function toss() {
  const wanted = ticket.filter((t) => !t.done).map((t) => t.type);
  const count = wave === 0 ? 3 : Math.min(4, 2 + Number(wave % 3 !== 1) + Number(elapsed > 30));
  const batch = [];
  while (batch.length < count) {
    const type = wanted.length ? wanted.splice(Math.floor(Math.random() * wanted.length), 1)[0] : pick(all);
    batch.push(type);
  }
  if (wave >= 2 && wave % 3 === 2) batch[Math.floor(range(1, count))] = "pan";
  const slots = new Set(food.map((f) => f.slot));
  const low = $("#ticket").getBoundingClientRect().bottom + radius + 14;
  const duration = clamp(2.15 - elapsed * 0.009, 1.55, 2.2);
  for (let i = 0; i < count; i++) {
    const type = batch[i],
      x = (width * (i + 0.5)) / count;
    const drift = wave === 0 ? 0.05 : 0.114;
    const goal = clamp(x + range(-drift, drift) * width, radius + 6, width - radius - 6);
    const apex = range(Math.max(low, height * 0.25), Math.max(low + 10, height * 0.54));
    const y = height + radius * (1 + i * 0.54);
    const flight = duration * range(0.46, 0.56);
    const g = (2 * (y - apex)) / (flight * flight);
    const slot = [1, 2, 3, 4, 5, 6].find((n) => !slots.has(n));
    if (!slot) continue;
    slots.add(slot);
    food.push({
      type,
      x,
      y,
      vx: (goal - x) / flight,
      vy: -g * flight,
      g,
      r: radius,
      angle: type === "pan" ? 0 : range(-0.2, 0.2),
      spin: type === "pan" ? range(-0.3, 0.3) : range(-1.2, 1.2),
      slot,
    });
  }
  wave++;
  next = elapsed + duration * 0.87;
}
function label(x, y, text, color) {
  labels.push({ x: clamp(x, 55, width - 55), y, vx: 0, vy: -64, text, color, age: 0 });
}
function cut(item, angle) {
  const { x, y, type, r } = item;
  food.splice(food.indexOf(item), 1);
  if (type === "pan") {
    streak = 0;
    penalty += 4;
    label(x, y, "−4 sec", "#ff7056");
    tone(210, 0.35, 0, 48);
  } else {
    slices++;
    streak = elapsed - lastSlice < 1 ? streak + 1 : 1;
    lastSlice = elapsed;
    const multiplier = Math.min(streak, 5);
    maxCombo = Math.max(maxCombo, multiplier);
    const hit = ticket.find((i) => !i.done && i.type === type);
    const value = (hit ? 25 : 10) * multiplier * (elapsed < rushUntil ? 2 : 1);
    score += value;
    tone(0, 0.12);
    tone(330 + multiplier * 70, 0.13, 0, 490 + multiplier * 70);
    label(x, y - r * 0.6, "+" + value, hit ? "#ffe16d" : "#fff");
    if (hit) {
      hit.done = true;
      const node = $("#items").children[ticket.indexOf(hit)];
      node.classList.add("got");
      node.firstChild.alt = names[type] + " sliced";
      if (ticket.every((i) => i.done)) {
        orders++;
        score += 250;
        label(
          width / 2,
          Math.max(height * 0.32, $("#ticket").getBoundingClientRect().bottom + 35),
          "Order up! +250",
          "#67fff1",
        );
        if (orders % 3 === 0) rushUntil = elapsed + 6;
        chord([659, 880, 1175]);
        newTicket();
      }
    }
    for (const side of [-1, 1]) {
      const impulse = r * range(4.5, 6.6) * side;
      bits.push({
        ...item,
        side,
        age: 0,
        angle,
        spinAtCut: item.angle - angle,
        spin: range(1.1, 2.8) * side,
        vx: item.vx - impulse * Math.sin(angle),
        vy: item.vy * 0.24 + impulse * Math.cos(angle) - r * 2.4,
        g: height * 1.9,
      });
    }
  }
  for (let i = 0; i < (minimal ? 4 : 23); i++) {
    pips.push({
      x,
      y,
      vx: range(-8, 8) * r,
      vy: range(-9, 4) * r,
      g: height * 1.35,
      r: range(0.025, 0.106) * r,
      age: 0,
      color: i % 3 ? produce[type].color : "#fff5a3",
    });
  }
  hud();
  if (!remaining()) finish();
}
// Segment-circle collision also catches fast strokes with sparse pointer events.
function swipe(a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    d2 = dx * dx + dy * dy;
  if (d2 < 4) return;
  for (const item of [...food]) {
    const u = clamp(((item.x - a.x) * dx + (item.y - a.y) * dy) / d2, 0, 1);
    if (Math.hypot(item.x - a.x - dx * u, item.y - a.y - dy * u) <= item.r * 0.89)
      cut(item, Math.atan2(dy, dx));
    if (state !== "playing") break;
  }
}
function point(e) {
  return { x: e.clientX, y: e.clientY, t: stamp() };
}
canvas.onpointerdown = (e) => {
  if (state !== "playing") return;
  e.preventDefault();
  keyboard = false;
  canvas.setPointerCapture(e.pointerId);
  trails.set(e.pointerId, [point(e)]);
};
canvas.onpointermove = (e) => {
  const trail = trails.get(e.pointerId);
  if (!trail || !canvas.hasPointerCapture(e.pointerId) || state !== "playing") return;
  const b = point(e);
  swipe(trail.at(-1), b);
  trail.push(b);
};
canvas.onpointerup = (e) => {
  const trail = trails.get(e.pointerId);
  if (!trail || state !== "playing") return;
  const b = point(e);
  swipe(trail.at(-1), b);
  trail.push(b);
};
canvas.onpointercancel = (e) => trails.delete(e.pointerId);
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.key.toLowerCase() === "p" && state === "paused") {
    overlay.close();
    resume();
    return;
  }
  if (state !== "playing") return;
  if (e.key === "Escape" || e.key.toLowerCase() === "p") {
    e.preventDefault();
    pause();
    return;
  }
  if (!/^[1-6]$/.test(e.key)) return;
  keyboard = true;
  const item = food.find((f) => f.slot === +e.key && f.y < height);
  if (!item) return;
  const { x, y, r } = item,
    t = stamp();
  trails.set(-item.slot, [
    { x: x - r * 2, y: y + r, t },
    { x: x + r * 2, y: y - r, t },
  ]);
  cut(item, -0.46);
});
function update(dt) {
  elapsed += dt;
  if (remaining() <= 0) {
    hud();
    finish();
    return;
  }
  if (elapsed - lastSlice >= 1) streak = 0;
  if (elapsed >= next) toss();
  for (const group of [food, bits, pips, labels])
    for (const obj of group) {
      obj.x += obj.vx * dt;
      obj.y += obj.vy * dt;
      if (group === food && (obj.x < obj.r || obj.x > width - obj.r)) {
        obj.x = clamp(obj.x, obj.r, width - obj.r);
        obj.vx *= -0.7;
      }
      if (obj.g) obj.vy += obj.g * dt;
      if (obj.spin) obj.angle += obj.spin * dt;
      if ("age" in obj) obj.age += dt;
    }
  food = food.filter((i) => i.vy < 0 || i.y < height + i.r * 1.3);
  bits = bits.filter((i) => i.y < height + i.r * 1.4 && i.age < 1.6);
  labels = labels.filter((i) => i.age < 0.94);
  pips = pips.filter((i) => i.age < 0.64);
  if (Math.ceil(remaining()) !== Number($("#timer").textContent) && remaining() <= 5) tone(880, 0.08);
  hud();
}
const fine = matchMedia("(pointer:fine)");
function draw() {
  c.clearRect(0, 0, width, height);
  for (const obj of bits) drawFood(c, obj);
  for (const obj of pips) {
    c.globalAlpha = 1 - obj.age / 0.64;
    c.fillStyle = obj.color;
    c.beginPath();
    c.arc(obj.x, obj.y, obj.r, 0, 6.29);
    c.fill();
  }
  c.globalAlpha = 1;
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const obj of food) {
    drawFood(c, obj);
    if (keyboard || fine.matches) {
      const y = obj.y + obj.r * 1.09;
      c.fillStyle = "#020717cf";
      c.beginPath();
      c.arc(obj.x, y, 12, 0, 6.29);
      c.fill();
      c.fillStyle = "#fff";
      c.font = "700 15px Space,sans-serif";
      c.fillText(obj.slot, obj.x, y);
    }
  }
  const now = stamp();
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const [id, trail] of trails) {
    const held = id >= 0 && canvas.hasPointerCapture(id);
    while (trail.length > (held ? 1 : 0) && now - trail[0].t > 0.16) trail.shift();
    if (!trail.length) {
      trails.delete(id);
      continue;
    }
    c.shadowColor = "#05fdff";
    c.shadowBlur = 12;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1],
        b = trail[i];
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.lineWidth = 1 + (8 * i) / trail.length;
      c.strokeStyle = "#42faff95";
      c.stroke();
      c.lineWidth *= 0.42;
      c.strokeStyle = "#efffff";
      c.stroke();
    }
  }
  c.restore();
  c.font = "800 " + clamp(radius * 0.73, 22, 47) + "px Diner,sans-serif";
  c.lineWidth = 5;
  c.strokeStyle = "#040b19bd";
  for (const obj of labels) {
    c.globalAlpha = clamp(2 - obj.age * 2.1, 0, 1);
    c.fillStyle = obj.color;
    c.strokeText(obj.text, obj.x, obj.y);
    c.fillText(obj.text, obj.x, obj.y);
  }
  c.globalAlpha = 1;
}
function loop() {
  if (state !== "playing") return;
  const now = stamp();
  if (now - then > 0.65) {
    pause();
    return;
  }
  let dt = now - then;
  then = now;
  while (dt > 0 && state === "playing") {
    const step = Math.min(dt, 1 / 60);
    update(step);
    dt -= step;
  }
  draw();
  if (state === "playing") frame = requestAnimationFrame(loop);
}
$("#play").onclick = start;
$("#guide").onclick = guide;
$("#pause").onclick = pause;
$("#sound").setAttribute("aria-pressed", sound);
$("#sound").onclick = () => {
  sound = !sound;
  store("sound", sound ? "on" : "off");
  $("#sound").setAttribute("aria-pressed", sound);
  if (sound) {
    audio();
    tone(660);
  } else context?.suspend();
};
$("#full").hidden = !document.fullscreenEnabled;
$("#full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    $("#full").hidden = true;
  }
};
window.addEventListener("blur", pause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});
window.addEventListener("resize", resize);
resize();
menu();
if ($("#play span")) $("#play span").textContent = "Start shift";
for (const id of ["#play", "#guide", "#sound"]) $(id).disabled = false;
