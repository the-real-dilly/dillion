const saveKey = "dilly-saltbound-v1",
  keys = new Set(),
  map = $("map");
let mode = "title",
  t = 0,
  x,
  z,
  heading,
  speed,
  sails,
  shore,
  goal,
  mask,
  hull,
  coins,
  cool,
  notice,
  immune,
  action,
  saved,
  muted = false;
const dist = (a, b) => hypot(x - a, z - b);
const clamp = (a, l, h) => min(h, max(l, a));
function read() {
  try {
    return JSON.parse(localStorage.getItem(saveKey));
  } catch {
    return null;
  }
}
function checkpoint() {
  saved = {
    mask,
    coins,
    x: ship.position.x,
    z: ship.position.z,
    heading: ship.rotation.y,
    goal,
    hull,
  };
  try {
    localStorage.setItem(saveKey, JSON.stringify(saved));
  } catch {}
}
let audio, seaGain;
function listen() {
  if (!window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    const b = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
    let samples = b.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource(),
      filter = audio.createBiquadFilter();
    source.buffer = b;
    source.loop = true;
    filter.frequency.value = 510;
    seaGain = audio.createGain();
    seaGain.gain.value = 0;
    source.connect(filter).connect(seaGain).connect(audio.destination);
    source.start();
  }
  audio.resume();
}
function chime(base = 392) {
  if (!audio || muted) return;
  for (let i = 0; i < 4; i++) {
    const o = audio.createOscillator(),
      g = audio.createGain(),
      start = audio.currentTime + i * 0.105;
    o.frequency.value = base * [1, 1.5, 2, 2.5][i];
    g.gain.setValueAtTime(0.065, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);
    o.connect(g).connect(audio.destination);
    o.start(start);
    o.stop(start + 1.62);
  }
}
function say(msg) {
  $("toast").textContent = msg;
  notice = 3.25;
}
function display(next) {
  mode = next;
  keys.clear();
  const live = mode === "play";
  for (const id of ["hud", "chart", "pause"]) $(id).hidden = !live;
  $("panel").hidden = $("shade").hidden = live;
  $("fresh").hidden = !saved || live || mode === "won";
  $("play").textContent =
    mode === "won"
      ? "Sail again"
      : mode === "pause"
        ? "Resume"
        : saved
          ? "Continue"
          : "Set sail";
  $("subtitle").textContent =
    mode === "won"
      ? "Crown recovered"
      : mode === "pause"
        ? "At anchor"
        : "The Hollow Crown";
  $("story").textContent =
    mode === "won"
      ? "The curse is broken. You claimed the Hollow Crown and sailed home with " +
        coins +
        " gold."
      : mode === "pause"
        ? "Follow the gold light ashore. Ring your spirit bell to repel ghost ships. Use ▲ and ▼ to adjust sail or walk. ◀ and ▶ turn. Progress saves at landings."
        : "Three lost seals. One cursed crown. Captain the Red Finch across the Cinder Keys and outrun the ghosts that guard their shores.";
}
function start(save) {
  x = save?.x ?? 0;
  z = save?.z ?? 0;
  heading = save?.heading ?? 0;
  mask = save?.mask ?? 0;
  goal = save?.goal ?? 0;
  coins = save?.coins ?? 0;
  hull = save?.hull ?? 3;
  shore = null;
  sails = speed = notice = cool = immune = 0;
  action = null;
  ship.position.set(x, 0, z);
  ship.rotation.y = heading;
  ghosts.forEach((g, j) => {
    g.position.set(88 - j * 178, 0, -135 - j * 110);
    g.flee = 0;
  });
  islands.forEach((i, j) => {
    i.box.visible = i.beacon.visible = !(mask & (1 << j));
  });
  $("toast").textContent = "";
}
function play(resume) {
  listen();
  if (mode !== "pause") {
    start(resume ? saved : null);
    checkpoint();
    sails = 1;
    say("Follow the bearing to " + islands[goal].name);
    chime(196);
  }
  display("play");
}
function interact() {
  if (mode !== "play" || !action) return;
  const i = action.island,
    k = islands.indexOf(i);
  if (action.kind === "land") {
    shore = i;
    sails = speed = 0;
    heading = atan2(i.x - x, i.z - z) + PI;
    const a = atan2(x - i.x, z - i.z);
    x = i.x + sin(a) * (i.r - 5);
    z = i.z + cos(a) * (i.r - 5);
    checkpoint();
    say(mask & (1 << k) ? "Already searched" : "Find the golden beacon");
  } else if (action.kind === "board") {
    shore = null;
    x = ship.position.x;
    z = ship.position.z;
    heading = atan2(i.x - x, i.z - z);
    ship.rotation.y = heading;
    checkpoint();
    say("At the helm • Raise sails");
  } else if (k === 3 && mask !== 7) {
    say("The vault requires all three seals");
  } else {
    mask |= 1 << k;
    i.box.visible = i.beacon.visible = false;
    coins += k === 3 ? 1000 : 250;
    hull = 3;
    chime(440);
    if (k === 3) {
      saved = null;
      try {
        localStorage.removeItem(saveKey);
      } catch {}
      display("won");
    } else {
      goal = islands.findIndex((_, j) => !(mask & (1 << j)));
      checkpoint();
      say("Seal found • +250 gold • Hull restored");
    }
  }
  action = null;
}
function bell() {
  if (mode !== "play" || cool > 0 || shore) return;
  cool = 9;
  chime(261.63);
  let struck = 0;
  for (const g of ghosts)
    if (dist(g.position.x, g.position.z) < 51) {
      g.flee = 6;
      struck++;
    }
  say(struck ? "Spirits banished" : "Bell rings across the bay");
}
function pause() {
  if (mode === "play") display("pause");
  else if (mode === "pause") display("play");
}
function chart() {
  if (mode === "map") {
    map.close();
    display("play");
    return;
  }
  if (mode !== "play") return;
  mode = "map";
  keys.clear();
  map.showModal();
  const ctx = map.querySelector("canvas").getContext("2d");
  ctx.fillStyle = "#113c49";
  ctx.fillRect(0, 0, 640, 530);
  ctx.strokeStyle = "#91bbb533";
  for (let a = 0; a < 640; a += 40) {
    ctx.beginPath();
    ctx.moveTo(a, 0);
    ctx.lineTo(a, 530);
    ctx.moveTo(0, a);
    ctx.lineTo(640, a);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.font = "bold 19px Georgia";
  islands.forEach((i, k) => {
    const u = i.x + 320,
      v = i.z + 423;
    ctx.fillStyle =
      mask & (1 << k) ? "#7da089" : goal === k ? "#ffc853" : "#ebd49d";
    ctx.beginPath();
    ctx.arc(u, v, i.r, 0, 2 * PI);
    ctx.fill();
    ctx.fillStyle = "#fff5d8";
    ctx.fillText(i.name, u, v + i.r + 24);
    ctx.fillStyle = "#0c3342";
    ctx.fillText(mask & (1 << k) ? "✓" : k === 3 ? "♛" : "✦", u, v + 6);
  });
  ctx.fillStyle = "#ffd48a";
  ctx.fillText("↑ N", 587, 42);
  ctx.save();
  ctx.translate(x + 320, z + 423);
  ctx.rotate(-heading);
  ctx.fillStyle = "#ff6f52";
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(-10, 11);
  ctx.lineTo(10, 11);
  ctx.fill();
  ctx.restore();
}
map.querySelector("canvas").onclick = (e) => {
  const b = e.target.getBoundingClientRect(),
    a = ((e.clientX - b.left) * 640) / b.width - 320,
    d = ((e.clientY - b.top) * 530) / b.height - 423;
  let k = islands.findIndex((i) => hypot(i.x - a, i.z - d) < i.r + 20);
  if (k >= 0) {
    goal = k;
    chart();
    say("Course set for " + islands[k].name);
  }
};
map.oncancel = (e) => {
  e.preventDefault();
  chart();
};
$("chart").onclick = $("close").onclick = chart;
$("play").onclick = () => play(true);
$("fresh").onclick = () => {
  if (confirm("Replace the saved voyage?")) {
    display("title");
    play(false);
  }
};
$("pause").onclick = pause;
$("use").onclick = interact;
$("bell").onclick = bell;
$("sound").onclick = () => {
  muted = !muted;
  $("sound").textContent = muted ? "Sound off" : "Sound on";
  if (!muted) listen();
};
function press(k) {
  if (k === "m") {
    chart();
    return;
  }
  if (k === "p" || k === "escape") {
    pause();
    return;
  }
  if (mode !== "play") return;
  keys.add(k);
  if (k === "e") interact();
  if (k === " ") bell();
  if (!shore && (k === "w" || k === "s"))
    sails = clamp(sails + (k === "w" ? 1 : -1), 0, 2);
}
const key = (e) =>
  ({ ArrowLeft: "a", ArrowRight: "d", ArrowUp: "w", ArrowDown: "s" })[e.key] ||
  e.key.toLowerCase();
onkeydown = (e) => {
  if (e.target.tagName === "BUTTON" && e.key === "Enter") return;
  if (mode === "map" && e.key === "Escape") return;
  if (mode === "play" && e.key === " ") e.preventDefault();
  if (!e.repeat) press(key(e));
};
onkeyup = (e) => keys.delete(key(e));
onblur = () => {
  if (mode === "play") pause();
};
for (let b of document.querySelectorAll("[data-key]")) {
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    press(b.dataset.key);
  };
  b.onpointercancel =
    b.onlostpointercapture =
    b.onpointerup =
      () => keys.delete(b.dataset.key);
}
function move(dt) {
  notice -= dt;
  cool -= dt;
  immune -= dt;
  if (notice <= 0) $("toast").textContent = "";
  const turn = Number(keys.has("a")) - Number(keys.has("d"));
  heading += turn * dt * (shore ? 2.55 : 1.13);
  const forward = Number(keys.has("w")) - Number(keys.has("s"));
  speed +=
    ((shore ? forward * 7 : sails * 7.7) - speed) *
    min(1, dt * (shore ? 12 : 2.2));
  x -= sin(heading) * speed * dt;
  z -= cos(heading) * speed * dt;
  x = clamp(x, -290, 290);
  z = clamp(z, -408, 85);
  action = null;
  if (shore) {
    const i = shore,
      k = islands.indexOf(i),
      d = dist(i.x, i.z);
    if (d > i.r - 4 || d < 8.5) {
      let a = atan2(x - i.x, z - i.z),
        r = clamp(d, 8.5, i.r - 4);
      x = i.x + sin(a) * r;
      z = i.z + cos(a) * r;
    }
    if (i.box.visible && dist(i.tx, i.tz) < 4.8)
      action = {
        kind: "open",
        island: i,
        label: k === 3 ? "Open vault" : "Claim seal",
      };
    else if (!i.box.visible || dist(ship.position.x, ship.position.z) < 17)
      action = { kind: "board", island: i, label: "Board ship" };
  } else {
    for (const i of islands) {
      const d = dist(i.x, i.z);
      if (d < i.r + 6) {
        const a = atan2(x - i.x, z - i.z);
        x = i.x + sin(a) * (i.r + 6);
        z = i.z + cos(a) * (i.r + 6);
        sails = speed = 0;
      }
      if (d < i.r + 12)
        action = { kind: "land", island: i, label: "Go ashore" };
    }
    ship.position.x = x;
    ship.position.z = z;
    ship.rotation.y = heading;
  }
  let danger = false;
  for (let j = 0; j < ghosts.length; j++) {
    const g = ghosts[j],
      p = g.position,
      d = dist(p.x, p.z);
    g.flee -= dt;
    if (!shore) {
      let hunt = d < 107 && g.flee <= 0 && immune <= 0;
      const a = hunt
        ? atan2(p.x - x, p.z - z)
        : g.flee > 0
          ? atan2(x - p.x, z - p.z)
          : t * 0.12 + j * PI;
      g.rotation.y = a;
      const v = g.flee > 0 ? 12 : hunt ? 7 : 3;
      p.x -= sin(a) * dt * v;
      p.z -= cos(a) * dt * v;
      if (hunt && d < 45) danger = true;
      if (hunt && d < 8) {
        hull--;
        g.flee = 7;
        immune = 5;
        chime(80);
        say("Ghost strike • Hull damaged");
        if (hull <= 0) {
          start({ ...saved, hull: 3 });
          immune = 12;
          say("Rescued at the last anchorage");
          return;
        }
      }
    }
  }
  $("bell").hidden = !!shore;
  $("bell").textContent =
    cool > 0
      ? "Bell " + Math.ceil(cool) + "s"
      : danger
        ? "Ring bell!"
        : "Spirit bell";
  $("use").hidden = !action;
  if (action)
    $("use").textContent =
      action.label + (matchMedia("(pointer:coarse)").matches ? "" : " · E");
  const i = shore || islands[goal],
    aim = shore && i.box.visible;
  let u = aim ? i.tx : shore ? ship.position.x : i.x,
    v = aim ? i.tz : shore ? ship.position.z : i.z;
  let detour = false;
  if (aim) {
    const start = atan2(x - i.x, z - i.z),
      arc = atan2(sin(i.angle - start), cos(i.angle - start));
    if (abs(arc) > 1.4) {
      const via = start + Math.sign(arc) * 0.83;
      u = i.x + sin(via) * (i.r - 6);
      v = i.z + cos(via) * (i.r - 6);
      detour = true;
    }
  }
  let delta = heading - atan2(x - u, z - v);
  delta = atan2(sin(delta), cos(delta));
  $("objective").textContent = shore
    ? detour
      ? "Round the headland"
      : aim
        ? "Seek the beacon"
        : "Return to ship"
    : "Sail to " + i.name;
  $("target").textContent =
    (abs(delta) < 0.11
      ? "↑ Ahead"
      : (delta > 0 ? "Right ↷ " : "↶ Left ") +
        Math.round((abs(delta) * 180) / PI) +
        "°") +
    "  ·  " +
    Math.round(dist(u, v)) +
    " m";
  $("place").textContent = shore ? i.name : "Red Finch";
  $("speed").textContent = shore
    ? "On foot"
    : ["Furled", "Half sail", "Full sail"][sails] +
      " · " +
      Math.round(speed * 1.94) +
      " kn";
  $("hearts").textContent = "♥".repeat(hull) + "♡".repeat(3 - hull);
  $("loot").innerHTML =
    [1, 2, 4].filter((n) => mask & n).length +
    " / 3 seals<br>" +
    coins +
    " gold";
}
function render() {
  const p = ship.position;
  clock.value = t;
  p.y = swell(p.x, p.z, t);
  ship.rotation.x = 0.033 * sin(t * 1.27);
  ship.rotation.z = 0.054 * cos(t * 1.4);
  for (const g of ghosts)
    g.position.y = 0.7 + swell(g.position.x, g.position.z, t);
  ship.visible = !(shore && dist(p.x, p.z) < 15);
  shadow.visible = captain.visible = !!shore;
  if (shore)
    shadow.position.set(
      x,
      dist(shore.x, shore.z) < shore.r * 0.64 ? 2.14 : 2.016,
      z,
    );
  captain.position.set(x, 2.2, z);
  captain.rotation.y = heading;
  boots.forEach(
    (b, j) => (b.rotation.x = sin(t * 11 + j * PI) * speed * 0.075),
  );
  ring.visible = cool > 7.4 && !shore;
  if (ring.visible) {
    let a = (9 - cool) / 1.6;
    ring.scale.setScalar(1 + 51 * a);
    ring.position.set(x, 0.55, z);
    ring.material.opacity = 1 - a;
  }
  wake.visible = !shore && speed > 1;
  if (wake.visible) {
    for (let i = 0; i < 150; i++) {
      const f = (i / 150 + t * 0.63) % 1,
        r = (i % 2 ? 1 : -1) * (1.93 + f * 3 + sin(i) * 0.53),
        s = f * speed * 1.45;
      const u = x + r * cos(heading) + s * sin(heading),
        v = z - r * sin(heading) + s * cos(heading);
      foamPos.set([u, swell(u, v, t) + 0.16 + 0.25 * cos(i + t * 2), v], i * 3);
    }
    foamGeo.attributes.position.needsUpdate = true;
  }
  if (mode === "play") {
    let d = shore ? 6.6 : camera.aspect < 1 ? 29 : 23;
    camera.position.set(
      x + sin(heading) * d,
      shore ? 6.45 : 13.7,
      z + cos(heading) * d,
    );
    camera.lookAt(x - sin(heading) * 4, shore ? 2.6 : 5, z - cos(heading) * 4);
  } else if (mode === "title" || mode === "won") {
    const mobile = camera.aspect < 1;
    camera.position.set(
      15 + sin(t * 0.13) * 1.6,
      mobile ? 8 : 6.4,
      mobile ? 25 : 14,
    );
    camera.lookAt(mobile ? 0 : -7.7, mobile ? -0.8 : 5.4, mobile ? 0 : 4);
  } else if (mode === "pause") {
    camera.position.set(p.x + 15, 9, p.z + 17);
    camera.lookAt(p.x - 7, 5, p.z + 4);
  }
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
}
saved = read();
start(null);
display("title");
let last = performance.now();
function frame(now) {
  const dt = min(0.15, (now - last) / 1000);
  last = now;
  if (mode === "play" || mode === "title" || mode === "won") t += dt;
  if (mode === "play") {
    for (let n = 0; n < 3 && mode === "play"; n++) move(dt / 3);
  }
  if (seaGain)
    seaGain.gain.value =
      muted || mode !== "play"
        ? 0
        : 0.045 + 0.012 * sin(t * 1.4) + abs(speed) * 0.003;
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
