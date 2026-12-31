import { create, tick, target, models, maps, bearing, clamp, distance, hold, limit } from "./battle.mjs?v=1";
import { viewport } from "./scene.js?v=1";
import { dashboard } from "./hud.js?v=1";

const $ = (id) => document.getElementById(id);
const panel = $("panel"),
  field = $("field"),
  hud = dashboard($("overlay"));
let world,
  state = "garage",
  f,
  player,
  selected = 0,
  stats = { wins: 0, kills: 0, battles: 0 },
  muted = false;
let sound, motor, level, noise;
let keys = new Set(),
  drag,
  pad,
  joyX = 0,
  joyY = 0,
  pressed = false,
  tapped = false,
  acc = 0,
  last = 0,
  msg = "",
  until = 0,
  shake = 0,
  frameId;
const c = { lock: null, fire: false, zoom: false, turn: 0, speed: 0, look: 0 };
try {
  const data = JSON.parse(localStorage.getItem("iron-ridge-v1"));
  if (data) {
    selected = models[data.selected] ? Number(data.selected) : 0;
    stats = data.stats || stats;
    muted = !!data.muted;
    $("map").value = String(Number(data.map) === 1 ? 1 : 0);
  }
} catch {}
function save() {
  try {
    localStorage.setItem("iron-ridge-v1", JSON.stringify({ selected, map: $("map").value, stats, muted }));
  } catch {}
}
function soundOn() {
  if (muted || !window.AudioContext) return;
  if (!sound) {
    sound = new AudioContext();
    noise = sound.createBuffer(1, sound.sampleRate, sound.sampleRate);
    const buf = noise.getChannelData(0);
    for (let i = 0; i < buf.length; i++) buf[i] = Math.random() * 2 - 1;
    motor = sound.createOscillator();
    motor.type = "triangle";
    level = sound.createGain();
    level.gain.value = 0;
    motor.connect(level).connect(sound.destination);
    motor.start();
  }
  sound.resume().catch(() => {});
}
function blast(amount, hit = false) {
  if (muted || !sound) return;
  const now = sound.currentTime,
    o = sound.createOscillator(),
    gain = sound.createGain();
  o.frequency.setValueAtTime(hit ? 180 : 96, now);
  o.frequency.exponentialRampToValueAtTime(32, now + 0.32);
  gain.gain.setValueAtTime(0.39 * amount, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
  o.connect(gain).connect(sound.destination);
  o.start();
  o.stop(now + 0.54);
  const source = sound.createBufferSource(),
    filter = sound.createBiquadFilter(),
    v = sound.createGain();
  source.buffer = noise;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(hit ? 4800 : 2100, now);
  filter.frequency.exponentialRampToValueAtTime(115, now + 0.45);
  v.gain.setValueAtTime(0.64 * amount, now);
  v.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
  source.connect(filter).connect(v).connect(sound.destination);
  source.start();
}
function select(i) {
  selected = i;
  const a = models[i];
  [...$("models").children].forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
  $("stats").innerHTML =
    "<span><b>" +
    a.hp +
    "</b> HP</span><span><b>" +
    Math.round(a.speed * 3.6) +
    "</b> km/h</span><span><b>" +
    a.power +
    "</b> damage</span><span><b>" +
    a.reload +
    "s</b> reload</span>";
  $("record").textContent = stats.wins + " wins  /  " + stats.kills + " KOs";
  $("audio").textContent = muted ? "Sound off" : "Sound on";
  save();
}
models.forEach((t, i) => {
  const b = document.createElement("button");
  b.innerHTML = "<small>" + t.role + "</small><strong>" + t.name + "</strong>";
  b.onclick = () => select(i);
  $("models").append(b);
});
select(selected);
$("audio").onclick = () => {
  muted = !muted;
  select(selected);
};
$("map").onchange = save;
function modal(sub, title, body, actions) {
  $("sub").textContent = sub;
  $("heading").textContent = title;
  $("content").innerHTML = body;
  $("actions").replaceChildren();
  actions.forEach(([label, act], i) => {
    const b = document.createElement("button");
    b.textContent = label;
    if (i === 0) b.className = "gold";
    b.onclick = () => {
      panel.close();
      act();
    };
    $("actions").append(b);
  });
  panel.showModal();
}
const help =
  "<p>Hold the gold ring uncontested for <b>22 seconds</b> or eliminate the enemy platoon. At three minutes, capture progress breaks the tie, then remaining armor.</p><p><b>Drive</b> with WASD or the left stick. Drag to rotate the turret, or use Q and E. <b>F / Lock</b> tracks a visible target. Drag to release. Hold Shift or tap Zoom for the scope.</p><p><b>Fire</b> with Space, click or Fire. Aim at side and rear armor. Structures block shots. Press R or Repair once per match to recover armor. Esc pauses.</p>";
$("manual").onclick = () => modal("Field manual", "How to play", help, [["Got it", () => {}]]);
function notice(s, d = 1.5) {
  msg = s;
  until = f.time + d;
}
function reset() {
  keys.clear();
  drag = null;
  pad = null;
  joyX = joyY = 0;
  pressed = tapped = false;
  $("pad").firstElementChild.style.transform = "";
  if (level) level.gain.value = 0;
}
function garage() {
  state = "garage";
  reset();
  $("hud").hidden = true;
  $("garage").hidden = false;
  select(selected);
}
function resume() {
  reset();
  last = performance.now();
  acc = 0;
  state = "playing";
  soundOn();
  frameId = requestAnimationFrame(frame);
}
function pause() {
  if (state !== "playing") return;
  state = "paused";
  cancelAnimationFrame(frameId);
  reset();
  modal(maps[f.map] + " / " + player.spec.name, "Paused", help, [
    ["Resume", resume],
    [
      muted ? "Sound on" : "Mute",
      () => {
        muted = !muted;
        save();
        resume();
      },
    ],
    ["Garage", garage],
  ]);
}
panel.oncancel = (e) => {
  e.preventDefault();
  panel.close();
  if (state === "paused") resume();
  else if (state === "done") garage();
};
$("pause").onclick = pause;
function deploy() {
  reset();
  soundOn();
  try {
    world ??= viewport(field);
    f = create(selected, Number($("map").value));
    world.start(f);
  } catch (error) {
    garage();
    $("warning").textContent = "The 3D renderer could not start. Enable WebGL and reload to play.";
    console.error(error);
    return;
  }
  player = f.units[0];
  c.lock = null;
  c.zoom = false;
  shake = 0;
  $("aim").classList.remove("on");
  $("scope").classList.remove("on");
  $("heal").disabled = false;
  $("garage").hidden = true;
  $("hud").hidden = false;
  notice("Hold A for 22 s or destroy all enemies", 3);
  resume();
}
$("deploy").onclick = deploy;
$("deploy").textContent = "Deploy  ›";
for (const id of ["manual", "audio", "map", "deploy"]) $(id).disabled = false;
function finish() {
  state = "done";
  reset();
  stats.battles++;
  stats.kills += f.kills;
  if (f.result === "Victory") stats.wins++;
  save();
  const reason =
    Math.abs(f.cap) >= hold ? "Ridge captured" : f.time >= limit ? "Time expired" : "Platoon eliminated";
  modal(
    maps[f.map] + " / " + reason,
    f.result,
    "<p><b>" +
      f.kills +
      " knockouts</b> &nbsp; · &nbsp; " +
      f.damage +
      " damage dealt</p><p>" +
      f.hits +
      " hits from " +
      f.shots +
      " shells &nbsp; · &nbsp; " +
      Math.floor(f.time) +
      " seconds</p><p>Career &nbsp; " +
      stats.wins +
      " wins in " +
      stats.battles +
      " battles</p>",
    [
      ["Battle again", deploy],
      ["Garage", garage],
    ],
  );
}
function lock() {
  if (!player?.hp) return;
  c.lock = c.lock ? null : target(f, player);
  notice(c.lock ? "Tracking " + c.lock.spec.name : target(f, player) ? "Free aim" : "No clear target", 1);
}
function repair() {
  if (!player.hp) return;
  if (!player.repair || player.hp === player.spec.hp) {
    notice(player.repair ? "Armor already full" : "Repair used");
    return;
  }
  const n = Math.min(player.spec.hp - player.hp, Math.ceil(player.spec.hp * 0.36));
  player.hp += n;
  player.repair = false;
  $("heal").disabled = true;
  notice("Repaired  +" + n + " HP");
}
$("aim").onclick = lock;
$("scope").onclick = () => (c.zoom = !c.zoom);
$("heal").onclick = repair;
addEventListener("keydown", (e) => {
  if (state !== "playing") return;
  if (e.code === "Escape" || e.code === "KeyP") {
    e.preventDefault();
    pause();
    return;
  }
  if (["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
  if (!e.repeat) {
    if (e.code === "KeyF") lock();
    if (e.code === "KeyR") repair();
    if (e.code === "Space") tapped = true;
    if (e.code.startsWith("Shift")) c.zoom = true;
  }
  keys.add(e.code);
});
addEventListener("keyup", (e) => {
  keys.delete(e.code);
  if (e.code.startsWith("Shift")) c.zoom = false;
});
addEventListener("blur", pause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});
addEventListener("resize", () => {
  world?.resize();
  hud.resize();
});
field.oncontextmenu = (e) => e.preventDefault();
field.onpointerdown = (e) => {
  if (state !== "playing" || drag) return;
  field.setPointerCapture(e.pointerId);
  if (e.button === 2) {
    c.zoom = true;
    return;
  }
  drag = { id: e.pointerId, x: e.clientX, start: e.clientX, moved: false };
};
field.onpointermove = (e) => {
  if (!drag || e.pointerId !== drag.id || !player.hp) return;
  if (Math.abs(e.clientX - drag.start) > 4) drag.moved = true;
  if (drag.moved) {
    c.lock = null;
    player.aim += (e.clientX - drag.x) * (c.zoom ? 0.0025 : 0.0065) * (innerWidth < 620 ? 1.35 : 1);
    drag.x = e.clientX;
  }
};
field.onpointerup = (e) => {
  if (e.button === 2) {
    c.zoom = false;
    return;
  }
  if (drag?.id !== e.pointerId) return;
  if (!drag.moved && e.pointerType !== "touch") tapped = true;
  drag = null;
};
field.onpointercancel = () => {
  drag = null;
  c.zoom = false;
};
const stick = $("pad");
function moveStick(e) {
  if (pad !== e.pointerId) return;
  const r = stick.getBoundingClientRect(),
    x = e.clientX - r.left - r.width / 2,
    y = e.clientY - r.top - r.height / 2;
  const d = Math.max(35, Math.hypot(x, y));
  joyX = x / d;
  joyY = -y / d;
  stick.firstElementChild.style.transform = "translate(" + joyX * 32 + "px," + -joyY * 32 + "px)";
}
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId);
  pad = e.pointerId;
  moveStick(e);
};
stick.onpointermove = moveStick;
stick.onlostpointercapture = () => {
  pad = null;
  joyX = joyY = 0;
  stick.firstElementChild.style.transform = "";
};
$("shoot").onpointerdown = (e) => {
  e.target.setPointerCapture(e.pointerId);
  pressed = tapped = true;
};
$("shoot").onlostpointercapture = () => (pressed = false);
function events() {
  for (const e of f.events) {
    world.effect(e);
    const ours = e.unit === player;
    blast(ours ? 1 : Math.max(0.03, 1 - distance(e, player) / 110) * 0.46, e.type !== "fire");
    if (ours) shake = e.type === "fire" ? 0.25 : 0.47;
    if (e.type === "wreck" && ours) notice("Tank lost  ·  Watching your platoon", 2.8);
    else if (e.owner === player)
      notice(
        e.type === "wreck" ? e.unit.spec.name + " destroyed" : e.side + " hit   −" + e.amount + " HP",
        1.35,
      );
    else if (e.type === "hit" && ours)
      notice("Hit from " + e.side.toLowerCase() + "   −" + e.amount + " HP", 1.1);
  }
  f.events.length = 0;
}
const down = (a, b) => Number(keys.has(a) || keys.has(b));
function frame(now) {
  if (state !== "playing") return;
  const dt = clamp((now - last) / 1000, 0, 0.18);
  last = now;
  acc += dt;
  const look = down("KeyE") - down("KeyQ");
  if (look || !c.lock?.hp || !player.hp) c.lock = null;
  c.speed = clamp(down("KeyW", "ArrowUp") - down("KeyS", "ArrowDown") + joyY, -1, 1);
  c.turn = clamp(down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft") + joyX, -1, 1);
  c.look = look * (c.zoom ? 0.72 : 1.92);
  if (!look && !drag && !c.lock && c.turn) c.look = c.turn * player.spec.turn * (player.v < -0.5 ? -1 : 1);
  while (acc >= 1 / 60) {
    c.fire = tapped || pressed || keys.has("Space");
    if (c.fire && !c.lock && !player.reload) {
      const near = target(f, player, 0.034);
      if (near) player.aim = bearing(player, near);
    }
    tick(f, c, 1 / 60);
    acc -= 1 / 60;
    tapped = false;
  }
  events();
  const watching = player.hp ? player : f.units.find((t) => t.team === 1 && t.hp) || player;
  shake = Math.max(0, shake - 2.9 * dt);
  world.draw(f, watching, player.hp && c.zoom, dt, shake);
  hud.draw(f, watching, c, world, until > f.time ? msg : "");
  $("aim").classList.toggle("on", !!c.lock);
  $("scope").classList.toggle("on", c.zoom);
  if (motor) {
    motor.frequency.value = 39 + Math.abs(watching.v) * 2.6;
    level.gain.value = muted ? 0 : 0.034 + Math.abs(watching.v) * 0.0017;
  }
  if (f.result) finish();
  else frameId = requestAnimationFrame(frame);
}
