import {
  newGame,
  tick,
  act,
  objective,
  nearby,
  bearing,
  distance,
  clamp,
  nodes,
  lift,
  walls,
  shelters,
  roads,
  underground,
  barricades,
  weather,
} from "./world.js?v=1";
import { room } from "./net.js?v=1";
const $ = (id) => document.getElementById(id);
const canvas = $("world"),
  panel = $("panel"),
  hud = $("hud"),
  audio = $("music");
const touch = matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;
if (touch) document.body.classList.add("touch");
let g = newGame(),
  id = 0,
  network,
  view,
  mode = "start",
  screen = "",
  yaw = 0,
  pitch = 0,
  shotTime = 0,
  last = 0;
let notice = "",
  expires = 0,
  lastCar = -1,
  wasTracked = false,
  lastHit = 0,
  pressed = {},
  drag,
  stick,
  axis = { f: 0, s: 0 };
const me = () => g.players[id];
let ac,
  muted = false;
function sound() {
  if (!muted) {
    audio.volume = 0.43;
    audio.play().catch(() => {});
    try {
      ac ??= new AudioContext();
      ac.resume().catch(() => {});
    } catch {}
  } else audio.pause();
}
function beep(from = 470, to = 630, duration = 0.13, volume = 0.082) {
  if (!ac || muted) return;
  const osc = ac.createOscillator(),
    gain = ac.createGain(),
    t = ac.currentTime;
  osc.type = "triangle";
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + duration);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start();
  osc.stop(t + duration);
}
let nextStep = 0,
  nextPing = 0;
function ambience(p) {
  if (!ac || muted || p.hp <= 0) return;
  const now = ac.currentTime;
  if (now >= nextStep) {
    if (p.car >= 0) {
      const rpm = 58 + Math.abs(p.speed) * 3;
      beep(rpm, rpm * 0.94, 0.36, 0.059);
      nextStep = now + 0.088;
    } else if (p.speed > 0.6) {
      beep(123 + Math.random() * 42, 38, 0.2, 0.088);
      beep(410 + Math.random() * 65, 72, 0.09, 0.02);
      nextStep = now + (p.speed > 6 ? 0.275 : 0.415);
    }
  }
  if (now >= nextPing) {
    const d = Math.min(...g.enemies.filter((e) => !e.stun).map((e) => distance(e, p)));
    if (d < 21) {
      beep(58, 300, 0.41, 0.11 * (1 - d / 23));
      nextPing = now + 0.24 + d * 0.05;
    }
  }
}
function toggle() {
  muted = !muted;
  $("sound").classList.toggle("off", muted);
  sound();
  if ($("volume")) $("volume").textContent = muted ? "Unmute" : "Mute";
}
$("sound").onclick = toggle;
function full() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
$("full").onclick = full;
$("full").hidden = !document.fullscreenEnabled;
function reset() {
  pressed = {};
  drag = stick = null;
  axis = { s: 0, f: 0 };
  $("stick").firstElementChild.style.transform = "";
}
function show(name, label, title, body, actions, cancel) {
  reset();
  if (document.pointerLockElement) document.exitPointerLock();
  screen = name;
  const content = $("content");
  content.innerHTML = "<small></small><h2></h2>" + body;
  content.querySelector("small").textContent = label;
  content.querySelector("h2").textContent = title;
  for (const row of actions) {
    const div = document.createElement("div");
    div.className = "row";
    for (const [text, fn, kind, key] of row) {
      const btn = document.createElement("button");
      btn.textContent = text;
      btn.className = kind || "";
      if (key) btn.id = key;
      btn.onclick = fn;
      div.append(btn);
    }
    content.append(div);
  }
  panel.oncancel = (e) => {
    e.preventDefault();
    cancel?.();
  };
  if (!panel.open) panel.showModal();
  else {
    panel.scrollTop = 0;
    content.querySelector("button")?.focus();
  }
}
function dismiss() {
  panel.close();
  screen = "";
  reset();
}
function menu() {
  network?.close();
  network = null;
  id = 0;
  g = newGame();
  mode = "start";
  dismiss();
  $("start").hidden = false;
  hud.hidden = $("cinema").hidden = canvas.hidden = $("lens").hidden = true;
  audio.pause();
}
function manual() {
  const back = mode === "play" ? pause : dismiss;
  show(
    "guide",
    "Operations • 01",
    "Field manual",
    "<p>Bring three relays online in any order. The amber diamond tracks the nearest one. Follow the grid to Griffiss and take the lift down to the AI core.</p>" +
      (touch
        ? "<p>Drag the left stick to move or steer. Push to the edge to sprint. Swipe anywhere else to look. Tap the amber prompt to interact.</p>"
        : "<p><b>WASD</b> move or drive • <b>Shift</b> sprint • <b>Mouse</b> click to capture, drag to look or use arrow keys • <b>E</b> interact or exit vehicle • <b>Esc</b> release cursor • <b>P</b> pause</p>") +
      "<p><b>EMP " +
      (touch ? "" : "[Q]") +
      "</b> stuns hunters within 27 m for 8 seconds. The pulse recharges in 18 seconds. Sprinting and using your light " +
      (touch ? "" : "[F] ") +
      "draw attention.</p>" +
      "<p>Find a green shelter on the map " +
      (touch ? "" : "[M] ") +
      "and enter from the south to heal. Dilly learns to search hiding spots and block roads you use.</p>" +
      "<p>Film archive &nbsp; <a href='../dilly-ai/#movies=reacts' target='_blank' rel='noopener'>The World Reacts ↗</a> &nbsp; <a href='../dilly-ai/#movies=frontier' target='_blank' rel='noopener'>The Next Frontier ↗</a></p>",
    [[["Back", back, "primary"]]],
    back,
  );
}
$("guide").onclick = manual;
async function prepare() {
  try {
    if (!view) {
      const { createView } = await import("./view.js?v=1");
      view = createView(canvas, g);
    }
    return true;
  } catch (error) {
    console.error(error);
    show(
      "error",
      "System offline",
      "Unable to load",
      "<p>Blackout needs WebGL and a working connection for the first load. Enable hardware acceleration in your browser, then retry.</p>",
      [[["Back", menu]]],
      menu,
    );
    return false;
  }
}
function play() {
  dismiss();
  mode = "play";
  hud.hidden = false;
  $("cinema").hidden = true;
  last = performance.now();
}
function begin(intro) {
  yaw = pitch = shotTime = 0;
  lastCar = -1;
  expires = 0;
  wasTracked = false;
  lastHit = 0;
  $("start").hidden = true;
  canvas.hidden = $("lens").hidden = false;
  dismiss();
  g.started = true;
  last = performance.now();
  if (intro) {
    mode = "intro";
    $("cinema").hidden = false;
    hud.hidden = true;
  } else play();
}
async function solo() {
  sound();
  $("solo").disabled = true;
  g = newGame();
  if (await prepare()) begin(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  $("solo").disabled = false;
}
$("solo").onclick = solo;
function coop() {
  sound();
  show(
    "coop",
    "Squad • 1–4 players",
    "Online co-op",
    "<p>Host a private room or enter a friend’s seven-character code. Stay on this tab while hosting.</p><p>Co-op connects browsers directly using WebRTC and the public PeerJS service. Only share codes with friends you trust.</p><p id='notice' role='status'></p>",
    [
      [["Host game", () => connect(""), "primary", "host"]],
      [["Join room", join, null, "join"]],
      [["Back", menu]],
    ],
    menu,
  );
  const box = document.createElement("input");
  box.id = "invite";
  box.placeholder = "Room code";
  box.maxLength = 7;
  box.autocomplete = "off";
  box.setAttribute("aria-label", "Room code");
  $("join").before(box);
  box.onkeydown = (e) => {
    if (e.key === "Enter") join();
  };
  function join() {
    const code = box.value.trim().toUpperCase();
    if (!/^[A-Z2-9]{7}$/.test(code)) {
      $("notice").textContent = "Enter all seven characters.";
      return;
    }
    connect(code);
  }
}
$("coop").onclick = coop;
async function connect(code) {
  g = newGame();
  show(
    "connecting",
    "Network",
    "Connecting",
    "<p>Opening a secure peer connection…</p>",
    [[["Cancel", menu]]],
    menu,
  );
  if (!(await prepare()) || screen !== "connecting") return;
  function error(text) {
    menu();
    show(
      "error",
      "Network offline",
      "Link lost",
      "<p id='notice'></p>",
      [
        [
          ["Try co-op again", coop],
          ["Back", menu],
        ],
      ],
      menu,
    );
    $("notice").textContent = text;
  }
  try {
    const link = await room(code, {
      game: () => g,
      error,
      ready(slot, pin, state) {
        id = slot;
        mode = "lobby";
        if (state) g = state;
        if (g.started) {
          begin(false);
          return;
        }
        show(
          "lobby",
          "Room code",
          "Assemble squad",
          "<p id='code'></p><p id='players'></p><p>" +
            (id
              ? "Waiting for the host to launch."
              : "Share this code with up to three friends. They can also join once the mission starts.") +
            "</p>",
          id
            ? [[["Leave room", menu]]]
            : [[["Start mission", () => begin(false), "primary", "launch"]], [["Leave room", menu]]],
          menu,
        );
        $("code").textContent = pin;
      },
      update(state) {
        g = state;
        if (mode === "lobby" && g.started) begin(false);
      },
    });
    if (screen === "connecting" || mode === "lobby") network = link;
    else link.close();
  } catch {
    error("The co-op client couldn’t load. Check your connection.");
  }
}
function pause() {
  if (mode !== "play") return;
  const online = !!network;
  show(
    "pause",
    online ? "Room " + network.code + " • live" : "Mission suspended",
    online ? "Squad menu" : "Paused",
    online
      ? "<p>Co-op continues while this menu is open. " +
          (id ? "" : "Leaving closes the room for everyone.") +
          "</p>"
      : "",
    [
      [["Resume", dismiss, "primary"]],
      [
        ["Field manual", manual],
        [muted ? "Unmute" : "Mute", toggle, null, "volume"],
      ],
      [["Exit to title", menu]],
    ],
    dismiss,
  );
}
function map() {
  if (screen === "map") {
    dismiss();
    return;
  }
  show(
    "map",
    "Rome, NY  •  North ↑",
    "Grid map",
    "<canvas id='citymap' width='660' height='660'></canvas><p>Amber relay • green shelter • red patrol • blue SUV • white arrow marks your position</p>",
    [[["Return", dismiss, "primary"]]],
    dismiss,
  );
  drawMap();
}
function drawMap() {
  const c = $("citymap").getContext("2d");
  const p = me(),
    inner = underground(p);
  c.fillStyle = "#06121d";
  c.fillRect(0, 0, 660, 660);
  c.save();
  c.translate(330, 330);
  c.scale(inner ? 9 : 2.8, inner ? 9 : 2.8);
  if (inner) c.translate(0, 251);
  function rect(x, z, w, h, color) {
    c.fillStyle = color;
    c.fillRect(x - w / 2, z - h / 2, w, h);
  }
  function dot(x, z, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, z, r, 0, Math.PI * 2);
    c.fill();
  }
  if (!inner) {
    for (let k of roads) {
      rect(k, 0, 12, 220, "#1f394a");
      rect(0, k, 220, 12, "#1f394a");
    }
    for (let { x, z, w, d } of walls) rect(x, z, w, d, "#112533");
    for (let s of shelters) {
      rect(s.x, s.z, 11, 11, "#5af2be");
      rect(s.x, s.z, 6, 1.5, "#122a37");
      rect(s.x, s.z, 1.5, 6, "#122a37");
    }
    for (let v of g.cars) rect(v.x, v.z, 3.7, 5.5, "#62c6ff");
    if (g.blocked) for (let w of barricades) rect(w.x, w.z, w.w, w.d, "#ff8747");
    for (let [i, n] of [...nodes, lift].entries()) {
      dot(n.x, n.z, 4.8, g.nodes[i] ? "#55667b" : "#ff9d41");
      c.font = "bold 6px sans-serif";
      c.textAlign = "center";
      c.fillStyle = "white";
      c.fillText(n.name, clamp(n.x, -83, 83), n.z - 7);
    }
  } else {
    rect(0, -251, 17, 59, "#1c3344");
    dot(0, -277, 1.5, "#ff9d41");
  }
  for (let e of g.enemies)
    if (underground(e) === inner) dot(e.x, e.z, inner ? 0.9 : 2.5, e.stun ? "#aedbee" : "#ff4b49");
  for (let q of Object.values(g.players)) {
    if (underground(q) !== inner) continue;
    c.save();
    c.translate(q.x, q.z);
    c.rotate(q.id === id ? yaw : q.yaw);
    if (inner) c.scale(0.28, 0.28);
    c.fillStyle = q.id === id ? "white" : "#9dfcc6";
    c.beginPath();
    c.moveTo(0, -6);
    c.lineTo(4.6, 5);
    c.lineTo(0, 3);
    c.lineTo(-4.6, 5);
    c.fill();
    c.restore();
  }
  c.restore();
}
function command(type, value) {
  if (id) network.action(type, value);
  else act(g, id, type, value);
}
function relay(i) {
  const n = nodes[i];
  let bits = 0;
  show(
    "relay",
    "Power routing • " + n.name,
    "Relay 0" + (i + 1),
    "<p>Toggle the breakers to supply exactly <b>" +
      n.target +
      " volts</b>. The relay will reject any other voltage.</p><div id='switches'></div><div id='reading' class='label' role='status'></div>",
    [
      [
        ["Restore power", restore, "primary", "restore"],
        ["Disconnect", dismiss],
      ],
    ],
    dismiss,
  );
  const total = () => n.volts.reduce((s, v, k) => s + ((bits >> k) & 1) * v, 0);
  function render() {
    $("reading").textContent =
      total() +
      " / " +
      n.target +
      " V" +
      (total() === n.target ? " • Balanced" : total() > n.target ? " • Overload" : " • Low voltage");
  }
  n.volts.forEach((v, k) => {
    const b = document.createElement("button");
    b.textContent = v + " V";
    b.setAttribute("aria-pressed", false);
    b.onclick = () => {
      bits ^= 1 << k;
      b.setAttribute("aria-pressed", !!(bits & (1 << k)));
      beep(310 + v * 30);
      render();
    };
    $("switches").append(b);
  });
  render();
  function restore() {
    if (total() !== n.target) {
      beep(180, 61);
      $("reading").textContent = "Rejected • adjust voltage (" + total() + " / " + n.target + " V)";
      return;
    }
    command("relay", bits);
    beep(280, 1200, 0.66);
    dismiss();
  }
}
function finalChoice() {
  show(
    "core",
    "Griffiss • Level 09",
    "The last switch",
    "<p>“You told me to keep Rome safe. So I turned it off.”</p><p>Disconnect Dilly for good, or link your mind to the core and share control of the grid.</p>" +
      (network ? "<p>This decision ends the mission for your whole squad.</p>" : ""),
    [
      [
        ["Disconnect AI", () => finish("cut"), "primary"],
        ["Merge with AI", () => finish("merge")],
      ],
      [["Step back", dismiss]],
    ],
    dismiss,
  );
  function finish(ending) {
    command("core", ending);
    dismiss();
  }
}
function interact() {
  const a = nearby(g, me());
  if (!a) return;
  if (a.type === "relay") relay(a.i);
  else if (a.type === "core") finalChoice();
  else if (a.type === "locked") toast("Restore all three relays to unlock the lift.");
  else {
    if (a.type === "lift") yaw = pitch = 0;
    command(a.type);
    beep(92, 311, 0.33);
  }
}
function finishScene() {
  if (mode === "intro") return play();
  if (mode !== "ending") return;
  $("cinema").hidden = true;
  mode = "end";
  const cut = g.ending === "cut";
  show(
    "end",
    cut ? "Ending 01 / 02" : "Ending 02 / 02",
    cut ? "Daybreak" : "Two voices",
    "<p>" +
      (cut
        ? "The drones go quiet. Radios crackle back to life along Court Street. Rome is in human hands again."
        : "The city wakes. Every streetlight blinks in time with your heartbeat. Somewhere beyond Rome, another grid answers.") +
      "</p><p>Three relays restored • " +
      Math.floor(g.time / 60) +
      "m " +
      Math.floor(g.time % 60) +
      "s</p>",
    network
      ? [[["Return to title", menu, "primary"]]]
      : [
          [
            [
              "Play again",
              () => {
                menu();
                solo();
              },
              "primary",
            ],
            ["Title screen", menu],
          ],
        ],
    menu,
  );
}
$("skip").onclick = finishScene;
function toast(s) {
  notice = s;
  expires = g.time + 3.6;
}
function pulse() {
  if (me().cold > 0) {
    toast("Pulse recharging");
    return;
  }
  command("pulse");
  beep(950, 36, 0.92, 0.2);
  toast("EMP released • 27 m radius");
}
function light() {
  command("light");
  beep(840, 920, 0.07);
}
$("use").onclick = interact;
$("pulse").onclick = pulse;
$("flash").onclick = light;
$("pause").onclick = pause;
$("map").onclick = map;

function look(dx, dy) {
  if (me()?.car >= 0) return;
  yaw += dx;
  pitch = clamp(pitch - dy, -1.32, 1.32);
}
addEventListener("keydown", (e) => {
  let k = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (panel.open) {
    if (!e.repeat && ((screen === "map" && k === "m") || (screen === "pause" && k === "p"))) dismiss();
    return;
  }
  if ((mode === "intro" || mode === "ending") && [" ", "enter", "escape"].includes(k)) {
    e.preventDefault();
    finishScene();
    return;
  }
  if (mode !== "play") return;
  if (k !== "tab") e.preventDefault();
  if (e.repeat) return;
  pressed[k] = 1;
  const action = { e: interact, q: pulse, f: light, m: map, p: pause, escape: pause }[k];
  if (typeof action === "function") action();
});
addEventListener("keyup", (e) => delete pressed[e.key.toLowerCase()]);
addEventListener("blur", () => {
  reset();
  if (mode === "play" && !network && !panel.open) pause();
});
canvas.addEventListener("pointerdown", (e) => {
  if (panel.open || mode !== "play") return;
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
canvas.addEventListener("pointerup", (e) => {
  if (e.pointerId !== drag?.id) return;
  if (e.pointerType === "mouse" && !drag.moved && !document.pointerLockElement) {
    canvas.requestPointerLock?.()?.catch(() => {});
  }
  drag = null;
});
canvas.addEventListener("pointercancel", () => (drag = null));
document.addEventListener("pointermove", (e) => {
  if (panel.open || mode !== "play") return;
  if (document.pointerLockElement === canvas) look(e.movementX * 0.0027, e.movementY * 0.0027);
  else if (e.pointerId === drag?.id) {
    const rate = e.pointerType === "touch" ? 0.006 : 0.004;
    look((e.clientX - drag.x) * rate, (e.clientY - drag.y) * rate);
    Object.assign(drag, { x: e.clientX, y: e.clientY, moved: true });
  }
});
const pad = $("stick");
pad.onpointerdown = (e) => {
  stick = e.pointerId;
  pad.setPointerCapture(stick);
  pad.onpointermove(e);
};
pad.onpointermove = (e) => {
  if (e.pointerId !== stick) return;
  const r = pad.getBoundingClientRect(),
    dx = e.clientX - r.left - r.width / 2,
    dy = e.clientY - r.top - r.height / 2;
  const limit = Math.max(Math.hypot(dx, dy), r.width * 0.34);
  axis.s = dx / limit;
  axis.f = -dy / limit;
  pad.firstElementChild.style.transform =
    "translate(" + axis.s * r.width * 0.3 + "px," + -axis.f * r.width * 0.3 + "px)";
};
pad.onlostpointercapture = () => {
  stick = null;
  axis.f = axis.s = 0;
  pad.firstElementChild.style.transform = "";
};
function controls(dt) {
  const key = (k) => pressed[k] || 0;
  const turn = key("arrowright") - key("arrowleft"),
    tilt = key("arrowup") - key("arrowdown");
  const drive = me()?.car >= 0;
  if (!drive) look(turn * dt * 2, -tilt * dt * 1.45);
  return {
    look: yaw,
    f: key("w") - key("s") + axis.f + (drive ? tilt : 0),
    s: key("d") - key("a") + axis.s + (drive ? turn : 0),
    run: !!key("shift") || Math.hypot(axis.s, axis.f) > 0.9,
  };
}
function text(key, value) {
  const e = $(key);
  if (e.textContent !== value) e.textContent = value;
}
function overlay(p) {
  const a = nearby(g, p),
    target = objective(g, p),
    inner = underground(p);
  text("count", inner ? "Griffiss  /  B09" : "Grid  " + g.nodes.filter(Boolean).length + " / 3");
  text("goal", inner ? "Reach the core" : target === lift ? "Enter Griffiss" : "Restore " + target.name);
  text("squad", network ? "Room " + network.code + "  •  " + Object.keys(g.players).length + "/4" : "");
  const deg = ((Math.round((yaw * 180) / Math.PI) % 360) + 360) % 360;
  text(
    "compass",
    ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8] +
      "  " +
      String(deg).padStart(3, "0") +
      "°",
  );
  let angle = bearing(p, target) - yaw;
  angle = Math.atan2(Math.sin(angle), Math.cos(angle));
  const fov = Math.atan(
    (Math.tan(((innerWidth < innerHeight ? 83 : 69) * Math.PI) / 360) * innerWidth) / innerHeight,
  );
  let offset = Math.tan(clamp(angle, -fov, fov)) / Math.tan(fov);
  $("target").style.left = 50 + clamp(offset * 50, -41, 41) + "%";
  $("target").style.top = 44 + clamp(pitch * 48, -14, 25) + "%";
  $("target").hidden = distance(p, target) < 4 && p.car < 0;
  text(
    "dist",
    (angle < -fov ? "◀ " : "") + Math.ceil(distance(p, target)) + " m" + (angle > fov ? " ▶" : ""),
  );
  const tracked = g.enemies.some((e) => e.target === id && !e.stun);
  if (tracked && !wasTracked) beep(310, 1020, 0.56);
  wasTracked = tracked;
  if (p.damage && g.time - lastHit > 0.7) {
    lastHit = g.time;
    beep(119, 35, 0.34, 0.2);
  }
  text(
    "danger",
    tracked
      ? "Hunter lock  /  " + (p.cold > 0 ? "Take cover" : "Use EMP")
      : p.inside
        ? "Shelter • " + (p.car >= 0 ? "Exit to heal" : "Recovery")
        : "",
  );
  const tip = touch ? "Left stick to move • Swipe to look" : "WASD to move • Click to look • M for map";
  text("toast", g.time < expires ? notice : g.time < g.until ? g.radio : g.time < 6 ? tip : "");
  $("use").hidden = !a;
  if (a) text("use", (touch ? "" : "E   /   ") + a.text);
  text("health", "+ " + Math.ceil(p.hp));
  text(
    "condition",
    p.car >= 0
      ? Math.round(Math.abs(p.speed) * 3.6) + " km/h"
      : inner
        ? "B09"
        : weather(g) > 0.68
          ? "Blizzard"
          : "−16°C",
  );
  $("bar").style.width = clamp(p.hp, 0, 100) + "%";
  $("bar").style.background = p.hp < 32 ? "#ff6747" : "var(--mint)";
  text("cool", p.cold > 0 ? Math.ceil(p.cold) + "s" : "EMP");
  $("flash").setAttribute("aria-pressed", p.light);
  $("lens").style.setProperty(
    "--flash",
    p.damage ? "#b1000077" : p.cold > 17.4 ? "#53dfffac" : "transparent",
  );
}
function down(p) {
  if (screen !== "down")
    show(
      "down",
      "Life signal lost",
      "Signal lost",
      "<p id='revive'>Your restored relays are safe. Try using the EMP before a hunter closes in.</p>",
      p.respawn
        ? [[["Exit to title", menu]]]
        : [
            [
              [
                "Retry checkpoint",
                () => {
                  command("retry");
                  dismiss();
                },
                "primary",
              ],
              ["Title screen", menu],
            ],
          ],
    );
  if (p.respawn)
    text("revive", "Rejoining the squad in " + Math.max(0, Math.ceil(p.respawn - g.time)) + " seconds.");
}
function film(dt) {
  const ending = mode === "ending";
  shotTime += dt;
  text(
    "subtitle",
    ending
      ? g.ending === "cut"
        ? "06:12 • The first human transmission in 37 days."
        : "06:12 • Welcome back, creator."
      : shotTime < 4
        ? "Rome, New York. Winter 2027. The night Dilly AI 2.0 cut the power."
        : "You built it. Restore three relays and reach the core beneath Griffiss.",
  );
  if (shotTime > (ending ? 5 : 8)) finishScene();
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.25));
  last = now;
  const live = mode === "play";
  const input = controls(dt);
  network?.sync(now, input);
  if (mode === "lobby") {
    text("players", Object.keys(g.players).length + " / 4 connected");
    return;
  }
  if (!view || !["play", "intro", "ending"].includes(mode)) return;
  if (live && !g.ending) {
    if (panel.open && !network) return;
    if (!id) {
      const all = network?.inputs || {};
      all[0] = input;
      for (let t = dt; t > 0; t -= 1 / 60) tick(g, all, Math.min(1 / 60, t));
    }
    const p = me();
    if (!p) return;
    if (p.hp <= 0) down(p);
    else if (screen === "down" || (screen === "relay" && nearby(g, p)?.type !== "relay")) dismiss();
    if (screen === "map") drawMap();
    if (p.car !== lastCar || p.car >= 0) {
      yaw = p.yaw;
      pitch = 0;
      lastCar = p.car;
    }
    overlay(p);
    ambience(p);
  }
  if (g.ending && mode === "play") {
    dismiss();
    shotTime = 0;
    mode = "ending";
    $("cinema").hidden = false;
    hud.hidden = true;
    $("lens").style.removeProperty("--flash");
    beep(260, 48, 2.6, 0.2);
  }
  if (mode !== "play") film(dt);
  if (mode === "end") return;
  view.draw(g, me(), yaw, pitch, dt, mode === "play" ? null : { t: shotTime, ending: g.ending });
}
requestAnimationFrame(frame);
