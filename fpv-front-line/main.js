import { council } from "./tasks.mjs?v=1";
import { createView } from "./render.js?v=1";
import { focus, kits, zero } from "./world.mjs?v=1";
import { read, write, saved, session } from "./link.js?v=1";
import { audio } from "./audio.js?v=1";
import { controls } from "./controls.js?v=1";
import { instruments, map } from "./instruments.js?v=1";
const $ = (id) => document.getElementById(id),
  panel = $("panel"),
  menu = $("home"),
  hud = $("hud");
const touch = matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;
document.body.classList.toggle("touch", touch);
const lens = instruments($("lens"), touch),
  sound = audio();
let phase = "home",
  mode = "run",
  camera = 0,
  high = read("high", false),
  kit = read("kit", 0),
  silent = read("mute", false);
let seenEvent = 0,
  game,
  view,
  state,
  id,
  online = false,
  modal = "",
  noticeTimer,
  last = performance.now(),
  liveChart = 0,
  connected = false;
const active = () => phase === "play" && !panel.open;
function notice(s) {
  $("message").textContent = s;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("message").textContent = ""), 2350);
}
function updateHome() {
  const run = mode === "run",
    save = saved();
  $("run").setAttribute("aria-pressed", String(run));
  $("campaign").setAttribute("aria-pressed", String(!run));
  $("desc").textContent = run
    ? "Fly through a frozen mountain pass. Stop all seven vehicles in a Russian military column before time runs out."
    : "Lead the Vale Union against the Orin Compact. Send your squads to three mountain posts and keep them supplied. Hold all three or reach 180 points.";
  $("career").textContent = run ? "Best  " + read("record", 0) + " / 7" : read("xp", 0) + " XP";
  $("sound").textContent = silent ? "Sound off" : "Sound on";
  $("quality").textContent = "Graphics · " + (high ? "High" : "Balanced");
  $("gear").hidden = run || !!save;
  $("gear").textContent = "Kit · " + kits[kit].name;
  $("fresh").hidden = run || !save;
  $("launch").textContent = run ? "Launch drone" : save ? "Resume campaign" : "Begin campaign";
  $("launch").disabled = false;
}
function close() {
  panel.close();
  modal = "";
}
function dialog(type, title, sub, content, options) {
  modal = type;
  $("heading").textContent = sub;
  $("title").textContent = title;
  $("body").innerHTML = content;
  $("choices").replaceChildren();
  options.forEach(([text, action], i) => {
    const el = document.createElement("button");
    el.textContent = text;
    el.onclick = () => {
      close();
      action();
    };
    if (!i) el.className = "primary";
    $("choices").append(el);
  });
  if (!panel.open) panel.showModal();
  $("choices").firstChild.focus();
}
function stop() {
  game?.end();
  game = null;
  sound.mute(true);
  keys.reset();
  close();
  state = null;
  phase = "home";
  hud.hidden = true;
  menu.hidden = false;
  $("message").textContent = "";
  updateHome();
  if (connected) $("launch").focus();
}
function fail(error) {
  stop();
  $("error").textContent = error;
}
function finish(w) {
  const p = w.players[id];
  phase = "done";
  sound.mute(true);
  const run = w.mode === "run";
  dialog(
    "done",
    w.result,
    "After action",
    "<p><b>" +
      p.hits +
      "</b> vehicles disabled · " +
      p.losses +
      " losses · " +
      Math.floor(w.t) +
      " seconds</p><p>" +
      p.xp +
      " XP" +
      (run
        ? " · Best run " + read("record", 0) + " / 7"
        : " · " + w.teams.map((t) => t.name + " " + Math.floor(t.score)).join(" / ")) +
      "</p>",
    online
      ? [["Main menu", stop]]
      : [
          [
            "Play again",
            () => {
              stop();
              start(false);
            },
          ],
          ["Main menu", stop],
        ],
  );
}
function received(w, who) {
  if (phase === "home") return;
  const initial = phase === "starting";
  state = w;
  id = who;
  const p = w.players[id];
  if (initial) seenEvent = w.serial;
  for (const ev of w.events)
    if (ev.id > seenEvent && ev.type === "completed") notice(ev.detail + " · +10 XP");
  seenEvent = w.serial;
  if (initial) {
    phase = "play";
    menu.hidden = true;
    hud.hidden = false;
    $("error").textContent = "";
    last = performance.now();
    view.resize();
    lens.resize();
    sound.mute(silent);
    if (touch) notice("Left stick moves · Right turns and lifts");
  }
  if (!online) {
    const best = read("record", 0);
    if (w.mode === "run" && p.hits > best) write("record", p.hits);
    if (p.xp > read("xp", 0)) write("xp", p.xp);
  }
  if (w.result && phase !== "done") finish(w);
}
async function start(resume = true, remote = false, key = "") {
  if (phase !== "home") return;
  phase = "starting";
  online = remote;
  camera = 0;
  keys.reset();
  $("error").textContent = "";
  $("launch").disabled = true;
  $("launch").textContent = "Preparing valley…";
  const keep = mode === "campaign" && resume && !online ? saved() : null;
  try {
    sound.start();
    sound.mute(true);
    if (!view) view = await createView($("world"), high, 2);
    game = session({ mode: online ? "online" : mode, kit, save: keep, key, notice, onState: received, fail });
  } catch (e) {
    console.error(e);
    fail("Unable to start graphics. Enable WebGL 2 and reload.");
  }
}
function resumeGame() {
  keys.reset();
  last = performance.now();
  game.pause(false);
  sound.mute(silent);
}
function pauseGame() {
  keys.reset();
  game.pause(true);
  sound.mute(true);
}
function pause(reason = "Paused") {
  if (phase !== "play") return;
  pauseGame();
  dialog(
    "pause",
    reason,
    online ? "Co-op · World continues" : state.mode === "run" ? "Column run" : "Vale campaign · Local save",
    "<p>" + state.mission + "</p><p>" + view.backend + " · " + (high ? "High" : "Balanced") + " graphics</p>",
    [
      ["Resume", resumeGame],
      ["Controls", help],
      [
        silent ? "Sound on" : "Mute",
        () => {
          toggleSound();
          pause();
        },
      ],
      ["Main menu", stop],
    ],
  );
}
function help() {
  const inGame = phase === "play";
  if (inGame) pauseGame();
  dialog(
    "help",
    "Controls",
    "Field manual",
    `
 <p><b>Controller</b> Connect a standard gamepad over Bluetooth or USB and press a button. Use the D-pad and A to select. Menu pauses and B goes back.</p>
 <p><b>Fly</b> Left stick moves, right stick turns and changes altitude. Hold LT to boost. On keyboard use W/S for speed, A/D to turn, Z/X to slide, Space/Q for height and Shift to boost. On phones use the two sticks.</p>
 <p><b>Column run</b> Touch each marked vehicle with the drone. A new drone launches after every impact. Follow the orange edge indicator when the column passes you.</p>
 <p><b>Campaign</b> Y or Tab switches drone and foot. LB or M opens orders. RB or V cycles cameras. Your pilot stays in the valley while flying. Replacement drones cost 2 stock.</p>
 <p><b>On foot</b> RT, click or Q fires a pulse. A or R reloads. Left stick click or H heals. X or E enters or leaves a nearby truck. Right stick click or F services it for 4 stock. The rover starts beside your pilot.</p>
 <p><b>Posts</b> Send squads or stand in a post to claim it. Stocked posts score faster. Look for the mint flags. Take all three or score 180 points. Bonus assignments earn XP and council support. At 60% trust, civilians share local reports.</p>`,
    [
      [
        "Got it",
        () => {
          if (inGame) pause();
        },
      ],
    ],
  );
  $("body").parentElement.scrollTop = 0;
}
function orders() {
  if (!state || state.mode === "run") return;
  pauseGame();
  const w = state;
  dialog(
    "map",
    "Command map",
    online ? "Co-op · Live" : "Vale Union · Orders",
    '<canvas id="chart" width="760" height="460" aria-label="Territory and visible units"></canvas><p id="report"></p><p id="job"></p><p id="brief"></p><p>Dispatch both squads for 45 seconds. White marks your position. Mint is friendly, orange is hostile and gray is civilian.</p>',
    [
      ...w.posts.map((p, i) => [
        p.name,
        () => {
          resumeGame();
          game.action({ order: i });
          notice("Squads assigned to " + p.name);
        },
      ]),
      ["Back", resumeGame],
    ],
  );
  chart();
  if (online && localRadio) {
    const brief = $("brief");
    fetch("/fpv-api/radio", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + sessionStorage.getItem("fpv-session"),
      },
      body: "{}",
      signal: AbortSignal.timeout(7000),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.line) brief.textContent = "Radio · " + data.line;
      })
      .catch(() => {});
  }
}
function chart() {
  if (modal !== "map" || !state) return;
  const w = state,
    t = w.teams[0];
  map($("chart"), w, id);
  $("job").textContent =
    (w.job ? "Bonus · " + w.job.title + " · " + Math.ceil(w.job.end - w.t) + "s · " : "") +
    "Council · " +
    council(w);
  const leaders = w.units.filter((a) => a.side === 1 && a.leader);
  $("report").textContent =
    w.teams.map((a) => a.name + " " + Math.floor(a.score)).join(" / ") +
    " · Depot " +
    t.stock +
    " · Trust " +
    Math.round(w.trust) +
    "% · " +
    leaders.map((a, i) => "Squad " + (i + 1) + " " + (!a.hp ? "regrouping" : a.state || "ready")).join(" · ");
}
function toggleSound() {
  silent = !silent;
  write("mute", silent);
  $("sound").textContent = silent ? "Sound off" : "Sound on";
}
function moveFocus(direction) {
  const items = Array.from((panel.open ? panel : menu).querySelectorAll("button:enabled,input")).filter(
    (el) => el.getClientRects().length,
  );
  const index = items.indexOf(document.activeElement);
  items[(index + direction + items.length) % items.length]?.focus();
}
function back() {
  if (modal === "done") return stop();
  const was = modal;
  close();
  if (phase === "play") {
    if (was === "help") pause();
    else resumeGame();
  }
}
function command(action) {
  if (panel.open) {
    if (action === "prev" || action === "next") {
      if (modal === "help") panel.scrollBy(0, action === "next" ? 145 : -145);
      else moveFocus(action === "next" ? 1 : -1);
    }
    if (action === "confirm") document.activeElement?.click();
    if (["back", "pause", "map", "help"].includes(action)) back();
    return;
  }
  if (phase === "home") {
    if (action === "confirm")
      (document.activeElement?.tagName === "BUTTON" ? document.activeElement : $("launch")).click();
    if (action === "next" || action === "prev") moveFocus(action === "next" ? 1 : -1);
    if (action === "help") help();
    return;
  }
  if (!active()) return;
  if (action === "pause" || action === "back" || action === "disconnect")
    pause(action === "disconnect" ? "Controller lost" : "Paused");
  else if (action === "map") orders();
  else if (action === "help") help();
  else if (action === "view") {
    camera = (camera + 1) % (state.mode === "run" ? 2 : 3);
    notice(["First person", "Chase camera", "Spectating squad"][camera]);
  } else if (camera !== 2) game.action({ action: action === "confirm" ? "reload" : action });
}
const keys = controls({
  command,
  active,
  status: (ok) => {
    connected = ok;
    $("device").textContent = ok ? "Controller linked" : "Press a controller button";
    $("padStatus").classList.toggle("ready", ok);
    if (phase === "home" && ok && !panel.open) $("launch").focus();
  },
});
$("help").onclick = help;
$("sound").onclick = toggleSound;
for (const m of ["run", "campaign"])
  $(m).onclick = () => {
    if (phase === "home") {
      mode = m;
      updateHome();
    }
  };
$("quality").onclick = () => {
  if (phase !== "home") return;
  high = !high;
  write("high", high);
  if (view) {
    view.dispose();
    view = null;
    const old = $("world");
    old.replaceWith(old.cloneNode());
  }
  updateHome();
};
$("gear").onclick = () => {
  kit = 1 - kit;
  write("kit", kit);
  updateHome();
};
$("launch").onclick = () => start();
$("fresh").onclick = () =>
  dialog(
    "reset",
    "New campaign",
    "Vale campaign",
    "<p>Replace your saved campaign on this device? Your XP stays with you.</p>",
    [
      ["Keep save", () => {}],
      [
        "Replace",
        () => {
          write("campaign", null);
          updateHome();
        },
      ],
    ],
  );
let localRadio = false;
if (new URLSearchParams(location.search).has("coop")) {
  fetch("/fpv-api/health")
    .then((r) => r.json())
    .then((data) => {
      if (data.online) {
        $("online").hidden = false;
        localRadio = !!data.radio;
      }
    })
    .catch(() => {
      $("error").textContent = "Co-op host unavailable. Solo modes are ready.";
    });
}
$("online").onclick = () => {
  if (sessionStorage.getItem("fpv-session")) return start(false, true);
  dialog(
    "join",
    "Join campaign",
    "Private co-op",
    '<p>Enter the host’s private join key.</p><input type="password" id="key" aria-label="Join key" autocomplete="off">',
    [
      [
        "Join",
        () => {
          const key = $("key").value;
          $("key").value = "";
          if (key) start(false, true, key);
          else $("error").textContent = "Enter the join key to connect.";
        },
      ],
      ["Cancel", () => {}],
    ],
  );
  $("key").focus();
};
for (const [button, action] of Object.entries({
  pause: "pause",
  orders: "map",
  change: "view",
  switch: "switch",
  use: "use",
  medic: "heal",
  service: "repair",
}))
  $(button).onclick = () => command(action);
panel.oncancel = (e) => {
  e.preventDefault();
  back();
};
addEventListener("resize", () => {
  view?.resize();
  lens.resize();
});
addEventListener("blur", () => {
  if (active()) pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && active()) pause();
});
function frame(now) {
  const pad = keys.poll();
  if (state && phase === "play" && active()) {
    const sim = game.frame(),
      p = sim.players[id],
      run = sim.mode === "run";
    const c = keys.sample(pad, focus(sim, p).kind);
    game.input(camera === 2 ? zero : c);
    $("orders").hidden = run;
    $("switch").hidden = run || !!p.car;
    $("switch").textContent = p.drone ? "Walk" : "Drone";
    $("use").hidden = $("service").hidden = !!p.drone;
    $("use").textContent = p.car ? "Exit" : "Ride";
    $("medic").hidden = $("pulse").hidden = !!(p.drone || p.car);
    const markers = view.draw(sim, id, camera, Math.min(0.12, (now - last) / 1000));
    lens.draw(sim, id, camera, markers);
    sound.update(sim, id);
  } else if (modal === "map" && now - liveChart > 250) {
    liveChart = now;
    chart();
  }
  last = now;
  requestAnimationFrame(frame);
}
updateHome();
requestAnimationFrame(frame);
