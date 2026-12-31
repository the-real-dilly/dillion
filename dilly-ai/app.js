"use strict";
const $ = (s) => document.querySelector(s);
const stage = $("#stage"),
  worlds = [...document.querySelectorAll(".world")];
const thumbs = [...document.querySelectorAll(".thumb")];
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const canvas = $("canvas"),
  ctx = canvas.getContext("2d");
const sound = $("#sound"),
  ambient = $("#ambient"),
  score = $("#score");
const trailer = $("#theater"),
  lab = $("#lab"),
  film = $("video");
const head = $(".headline"),
  control = $(".transport"),
  seek = $("input"),
  pause = $("#pause");
const palette = ["255,59,22", "56,176,255", "186,78,255"];
let width,
  height,
  scale,
  dpr,
  scene = 0,
  home = 0,
  playing = false,
  paused = false,
  audible = false;
let seconds = 0,
  last = 0,
  clock = 0,
  mx = 0,
  my = 0,
  ax = 0,
  ay = 0,
  swipe;
let seed = 73456;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const TAU = 2 * Math.PI,
  sin = Math.sin,
  cos = Math.cos;
const clamp = (n) => Math.min(1, Math.max(0, n));
function smooth(a, b, n) {
  const t = clamp((n - a) / (b - a));
  return t * t * (3 - 2 * t);
}
function resize() {
  width = stage.clientWidth;
  height = stage.clientHeight;
  scale = Math.min(height, width * 1.35);
  dpr = Math.min(
    window.devicePixelRatio || 1,
    1.6,
    2048 / Math.max(width, height),
  );
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (playing && paused) render();
}
window.addEventListener("resize", resize);
resize();

function choose(n, manual = false) {
  scene = (n + worlds.length) % worlds.length;
  if (manual) home = scene;
  document.body.dataset.scene = scene;
  worlds.forEach((world, i) => {
    world.classList.toggle("active", scene === i);
    thumbs[i].setAttribute("aria-pressed", scene === i);
  });
  $(".number").textContent = "0" + (scene + 1);
  $("#scene-name").textContent = thumbs[scene].title;
}
thumbs.forEach((thumb, i) => (thumb.onclick = () => choose(i, true)));
$("#prev").onclick = () => choose(scene - 1, true);
$("#next").onclick = () => choose(scene + 1, true);
stage.addEventListener("pointermove", (e) => {
  mx = e.clientX / width - 0.5;
  my = e.clientY / height - 0.5;
});
stage.addEventListener("pointerleave", () => {
  mx = my = 0;
});
stage.addEventListener(
  "touchstart",
  (e) => {
    swipe = playing || e.target.closest("button") ? null : e.touches[0];
  },
  { passive: true },
);
stage.addEventListener(
  "touchend",
  (e) => {
    if (!swipe || playing) return;
    const t = e.changedTouches[0],
      dx = t.clientX - swipe.clientX;
    if (
      Math.abs(dx) > 55 &&
      Math.abs(dx) > Math.abs(t.clientY - swipe.clientY) * 1.6
    )
      choose(scene + (dx < 0 ? 1 : -1), true);
    swipe = null;
  },
  { passive: true },
);

const full = $("#screen");
if (!document.fullscreenEnabled) full.hidden = true;
full.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    full.hidden = true;
  }
};
document.addEventListener("fullscreenchange", () => {
  const active = !!document.fullscreenElement;
  full.setAttribute(
    "aria-label",
    active ? "Exit fullscreen" : "Enter fullscreen",
  );
  full
    .querySelector("path")
    .setAttribute(
      "d",
      active
        ? "M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3"
        : "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
    );
});
ambient.volume = 0.62;
score.volume = 0.86;
score.muted = true;
function syncAudio() {
  sound.setAttribute("aria-pressed", audible);
  $("#sound-state").textContent = audible ? "on" : "off";
  score.muted = !audible;
  if (audible && !playing && !trailer.open && !lab.open && !document.hidden)
    ambient.play().catch(() => {});
  else ambient.pause();
  if (playing && !paused && !document.hidden) {
    if (Math.abs(score.currentTime - seconds) > 0.12)
      score.currentTime = seconds;
    score.play().catch(() => {});
  } else score.pause();
}
sound.onclick = () => {
  audible = !audible;
  syncAudio();
};
function playDemo() {
  playFilm("Dilly AI 2.0 · Demo reel", "assets/demo.mp4", "assets/eclipse.webp");
}
$("#demoBtn").onclick = playDemo;
$("#trailerBtn").onclick = () => playFilm();
function playFilm(
  title = "Dilly: The AI Master",
  src = "assets/trailer.mp4",
  poster = "assets/still.webp",
  captions,
) {
  $("#film-title").textContent = title;
  film.setAttribute("aria-label", title);
  $("#close").setAttribute("aria-label", "Close player");
  film.poster = poster;
  film.preload = "metadata";
  film.querySelector("track")?.remove();
  if (captions) {
    const track = document.createElement("track");
    track.kind = "captions";
    track.label = "English";
    track.srclang = "en";
    track.src = captions;
    film.append(track);
  }
  film.src = src;
  trailer.showModal();
  syncAudio();
  film.currentTime = 0;
  film.play().catch(() => {});
}
$("#close").onclick = () => trailer.close();
trailer.onclick = (e) => {
  if (e.target === trailer) trailer.close();
};
trailer.onclose = () => {
  if (trailer.open) return;
  if (location.hash.startsWith("#movies="))
    history.replaceState(null, "", "#movies");
  film.pause();
  film.removeAttribute("src");
  film.load();
  syncAudio();
};
function freeze(stop) {
  paused = stop;
  document.body.classList.toggle("paused", stop);
  pause.setAttribute("aria-label", stop ? "Resume intro" : "Pause intro");
  pause.innerHTML = stop
    ? '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M6 4v16l14-8z"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke-width="4"/></svg>';
  syncAudio();
}
function to(t) {
  seconds = Math.max(0, Math.min(20, t));
  score.currentTime = seconds;
  render();
}
function start() {
  if (playing) return;
  playing = true;
  seconds = 0;
  document.body.classList.add("playing", "seen");
  control.hidden = false;
  score.currentTime = 0;
  freeze(false);
  pause.focus({ preventScroll: true });
  render();
}
function finish() {
  playing = false;
  paused = false;
  document.body.classList.remove("playing", "paused");
  control.hidden = true;
  $("#start b").textContent = "Replay intro";
  $("#start").setAttribute("aria-label", "Replay intro");
  choose(home);
  for (const el of [
    head,
    $(".date"),
    $("#worlds"),
    $(".burst"),
    $(".vignette"),
  ])
    el.removeAttribute("style");
  syncAudio();
  $("#start").focus({ preventScroll: true });
}
$("#start").onclick = start;
$("#skip").onclick = finish;
pause.onclick = () => freeze(!paused);
seek.oninput = () => to(Number(seek.value));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (playing) freeze(true);
    film.pause();
  }
  last = performance.now();
  syncAudio();
});
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || lab.open || trailer.open) return;
  const key = e.key.toLowerCase();
  if (key === "m") sound.click();
  if (key === "f" && !full.hidden) full.click();
  if (key === "escape" && playing) finish();
  if (key === " " && playing) {
    e.preventDefault();
    if (!e.repeat) freeze(!paused);
  } else if (key === " " && e.target === document.body) {
    e.preventDefault();
    start();
  }
  if (key === "arrowleft" || key === "arrowright") {
    e.preventDefault();
    const dir = key === "arrowleft" ? -1 : 1;
    if (playing) to(seconds + dir * 2);
    else choose(scene + dir, true);
  }
});

// Additive light sprites are generated once, independent of viewport resolution.
const sprites = palette.map((rgb) => {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d"),
    gradient = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [radius, color] of [
    [0, "#fff"],
    [0.038, "#fff4e9"],
    [0.09, "rgba(" + rgb + ",.94)"],
    [0.23, "rgba(" + rgb + ",.34)"],
    [0.54, "rgba(" + rgb + ",.073)"],
    [1, "rgba(" + rgb + ",0)"],
  ])
    gradient.addColorStop(radius, color);
  g.fillStyle = gradient;
  g.fillRect(0, 0, 96, 96);
  return c;
});
function glow(x, y, r, opacity, stretch = 1) {
  ctx.globalAlpha = clamp(opacity);
  ctx.drawImage(sprites[scene], x - r, y - r * stretch, 2 * r, 2 * r * stretch);
}
const grains = Array.from({ length: 1450 }, () => ({
  x: random(),
  y: random(),
  z: random(),
  a: TAU * random(),
  b: random(),
  f: random(),
}));
function dust(t, strength) {
  const rgb = palette[scene],
    count = Math.min(230, width * 0.17);
  ctx.fillStyle = "rgb(" + rgb + ")";
  for (let i = 0; i < count; i++) {
    const p = grains[i],
      z = 0.25 + p.z * 0.75,
      f = t * (0.16 + 0.24 * p.f);
    const x = p.x * width + z * (sin(f + p.a) * 30 + ax * 65),
      y =
        height * (1.06 - 1.12 * ((p.y + t * (0.012 + 0.025 * p.b) * z) % 1)) +
        z * (ay * 40 + cos(f * 1.6 + p.a) * 8);
    const alpha =
      (0.63 + 0.35 * sin(p.a + t * (0.6 + p.b))) *
      strength *
      (0.27 + 0.69 * z) *
      smooth(-20, 100, y) *
      smooth(height + 20, height - 60, y);
    if (p.b > 0.84) glow(x, y, 3 + z * z * 12, alpha, 1.2);
    else {
      ctx.globalAlpha = alpha;
      ctx.fillRect(x, y, z * 1.65, 2.5 * z);
    }
  }
}
function stars(t, velocity, strength) {
  const rgb = palette[scene],
    space = Math.hypot(width, height) * 0.56;
  ctx.strokeStyle = "rgb(" + rgb + ")";
  ctx.fillStyle = "#fff";
  for (const p of grains) {
    const z = 0.04 + ((((p.z - t * 0.25) % 1) + 1) % 1),
      r = ((0.04 + p.x * 0.27) * space) / z;
    const a = p.a + 0.18 * t + 0.6 * z;
    const x = r * cos(a),
      y = r * sin(a);
    if (Math.abs(x) > width * 0.62 || Math.abs(y) > height * 0.62) continue;
    const k = 0.002 + velocity * (0.12 + p.y * 0.33),
      alpha = strength * (1 - z) * (0.43 + p.f * 0.8);
    ctx.globalAlpha = clamp(alpha);
    ctx.lineWidth = 0.4 + p.b * 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x * (1 - k), y * (1 - k));
    ctx.stroke();
    ctx.fillRect(x, y, p.y * 1.8, p.y * 1.8);
  }
}
// A family of circulating, displaced great circles, projected from 3D.
function nucleus(t, radius, opacity) {
  const n = width < 700 ? 92 : 144,
    bands = 72;
  ctx.lineWidth = 0.67;
  for (let i = 0; i < bands; i++) {
    const b = (i * TAU) / bands,
      spin = b + t * 0.6;
    const c = cos(spin),
      s = sin(spin);
    ctx.strokeStyle = i % 8 ? "rgb(" + palette[scene] + ")" : "#ffdbaf";
    ctx.beginPath();
    for (let j = 0; j <= n; j++) {
      const a = (j * TAU) / n;
      const wave =
        sin(4 * a + 2 * b + t * 3) * 0.065 +
        sin(5 * a - b * 3 + t * 2) * 0.074 +
        cos(a * 9 + 4 * b - t * 3) * 0.032;
      const r = radius * (0.87 + wave);
      const X = r * cos(a),
        Y = r * sin(a) * s,
        Z = r * sin(a) * c;
      const X2 = X * 0.87 - Y * 0.493,
        Y2 = Y * 0.87 + X * 0.493;
      const q = 1 / (1 + (Z / scale) * 0.9);
      const px = X2 * q,
        py = Y2 * q;
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      if (j % 9 === 0 && i % 3 === 0)
        glow(px, py, 3 + 7 * (q - 0.72), opacity * 0.62);
    }
    ctx.globalAlpha = opacity * (i % 6 ? 0.29 : 0.68);
    ctx.stroke();
  }
  glow(0, 0, radius * 1.8, opacity * 0.64);
  glow(0, 0, radius * 2.7, opacity * 0.89, 0.028);
}
// Repeating triangular light gates, with a rolling camera and vanishing point.
function corridor(t, strength) {
  const rot = (1 - smooth(4.36, 7.92, t)) * 1.65;
  for (let k = 36; k >= 0; k--) {
    const z = (k + 1 - ((t * 6) % 1)) * 0.2,
      r = (scale * 0.68) / z;
    const a = rot * (0.4 + z * 0.7) - Math.PI * 0.5;
    const alpha = strength * Math.min(1, 0.67 / z);
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const x = cos(a + (i * TAU) / 3) * r,
        y = sin(a + (i * TAU) / 3) * r;
      if (!i) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      glow(x, y, Math.min(100, r * 0.13), alpha);
    }
    ctx.closePath();
    ctx.strokeStyle = "#188fff";
    ctx.globalAlpha = alpha * 0.34;
    ctx.lineWidth = Math.min(24, 6 / z);
    ctx.stroke();
    ctx.strokeStyle = "#9afaff";
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.min(4, 1.8 / z);
    ctx.stroke();
  }
}
function vortex(t, strength) {
  const c = cos(t * 0.32),
    s = sin(t * 0.32);
  for (const p of grains) {
    const r = (0.04 + Math.pow(p.x, 1.7) * 0.8) * scale;
    const a = t * 1.05 + p.a + (scale * 0.39) / r;
    const y = sin(a) * r * 0.42 + (p.y - 0.5) * scale * 0.045;
    const x = cos(a) * r;
    const x2 = x * c - y * s,
      y2 = x * s + y * c;
    glow(x2, y2, 3 + p.b * p.b * 12, strength * (0.27 + 0.68 * p.f));
  }
}
function render() {
  ctx.clearRect(0, 0, width, height);
  ctx.globalCompositeOperation = "lighter";
  const t = seconds;
  const timeout = motion.matches;
  const dimIn = smooth(0, 0.59, t),
    ignite = smooth(0.57, 0.91, t);
  const reveal = smooth(14.94, 15.72, t),
    hold = smooth(16.48, 17.52, t);
  const nextScene = t < 4.36 ? 0 : t < 8.36 ? 1 : t < 12.36 ? 2 : 0;
  if (scene !== nextScene) choose(nextScene);
  const visible =
    1 -
    dimIn +
    0.21 * ignite * (1 - smooth(3.8, 4.35, t)) +
    smooth(5.32, 7.93, t) * (1 - smooth(7.94, 8.36, t)) +
    smooth(8.35, 9.7, t) * (1 - smooth(11.41, 12.36, t)) +
    0.09 * smooth(12.36, 13, t) * (1 - reveal) +
    reveal;
  $("#worlds").style.opacity = clamp(visible);
  head.style.opacity = clamp(1 - dimIn + reveal);
  head.style.scale = timeout
    ? 1
    : t < 1
      ? 1 + 0.16 * dimIn
      : 1 + 0.75 * (1 - reveal) ** 3 + 0.028 * (1 - hold);
  $(".date").style.opacity = clamp(1 - dimIn + hold);
  const flash = [0.84, 4.36, 8.36, 12.36, 14.96].reduce(
    (sum, beat) => sum + Math.exp(-Math.abs(t - beat) * 6),
    0,
  );
  $(".burst").style.opacity = timeout ? 0 : flash * 0.78;
  seek.value = t;
  seek.style.setProperty("--played", (100 * t) / 20 + "%");
  $("#elapsed").textContent = "0:" + String(Math.floor(t)).padStart(2, "0");
  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  const phase = timeout ? Math.floor(t / 4) * 0.8 : t;
  const warp =
    smooth(2.85, 4.34, t) * (1 - smooth(4.36, 5.8, t)) +
    smooth(10.84, 13, t) * (1 - smooth(14.7, 15.94, t));
  const pulse = clamp(ignite * (1 - smooth(3.35, 4.36, t)));
  if (t < 4.36) {
    const r =
      scale *
      (0.03 +
        0.24 * ignite +
        0.04 * sin(phase * 2) ** 2 +
        0.7 * smooth(3.68, 4.36, t));
    nucleus(phase, r, pulse);
  }
  if (t >= 4.36 && t < 8.36) corridor(phase, 1 - smooth(5.52, 7.68, t));
  if (t >= 8.36 && t < 12.36)
    vortex(phase, smooth(8.33, 8.64, t) * (1 - smooth(11.8, 12.36, t)));
  if (t >= 12.36 && t < 14.96)
    nucleus(
      phase,
      scale * (0.19 - 0.17 * smooth(12.38, 14.64, t)),
      1 - smooth(14.6, 14.98, t),
    );
  stars(
    phase + 0.2 * warp,
    timeout ? 0 : warp,
    clamp((dimIn + 0.13) * (1 - smooth(15, 16, t))) * 0.84,
  );
  if (t >= 14.96 && t < 16.3) {
    const p = smooth(14.96, 16.3, t);
    glow(0, 0, width * 0.64, 1 - p, 0.034);
  }
  ctx.restore();
  dust(phase, 0.61);
}
function frame(now) {
  const dt = last ? Math.min(0.15, (now - last) / 1000) : 0;
  last = now;
  if (!document.hidden && !lab.open && !trailer.open) {
    const still = motion.matches;
    if (!still) clock += dt;
    if (!playing || !paused) {
      if (playing) {
        seconds =
          score.paused || score.readyState < 2
            ? seconds + dt
            : score.currentTime;
        if (seconds >= 20 || score.ended) finish();
        else render();
      } else {
        ctx.clearRect(0, 0, width, height);
        ctx.globalCompositeOperation = "lighter";
        if (!still) {
          ax += (mx - ax) * 0.06;
          ay += (my - ay) * 0.06;
        }
        dust(clock, 0.83);
      }
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
