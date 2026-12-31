import { height, bearing, delta, clear, distance, limit, hold, clamp } from "./battle.mjs?v=1";
const amber = "#ffc34f",
  blue = "#5ee6ee",
  red = "#ff846b",
  white = "#fffffa",
  ink = "rgba(8,16,20,.83)";
const tau = 2 * Math.PI;
export function dashboard(canvas) {
  const ctx = canvas.getContext("2d");
  let w, h, small, touch;
  function resize() {
    const r = Math.min(devicePixelRatio, 2);
    w = innerWidth;
    h = innerHeight;
    small = w < 600;
    touch = w <= 900 || matchMedia("(pointer:coarse)").matches;
    canvas.width = w * r;
    canvas.height = h * r;
    ctx.scale(r, r);
  }
  function rect(x, y, w, h, c = ink) {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  }
  function line(x, y, u, v, c, width = 1) {
    ctx.strokeStyle = c;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.stroke();
  }
  function text(msg, x, y, c = white, size = 13, align = "center") {
    ctx.save();
    ctx.font = "bold " + size + "px system-ui";
    ctx.textAlign = align;
    ctx.fillStyle = c;
    ctx.shadowColor = "#000";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.fillText(msg, x, y);
    ctx.restore();
  }
  function ring(x, y, r, c, n = 2, frac = 1) {
    ctx.strokeStyle = c;
    ctx.lineWidth = n;
    ctx.beginPath();
    ctx.arc(x, y, r, -tau / 4, (frac - 0.25) * tau);
    ctx.stroke();
  }
  function radar(f, t) {
    const size = touch ? (h < 500 ? 86 : 98) : 162;
    const x = touch ? 10 : w - size - 24,
      y = touch ? (small ? 83 : 14) : h - size - 25,
      s = size / 234;
    rect(x, y, size, size);
    ctx.save();
    ctx.translate(x + size * 0.5, y + size * 0.5);
    ctx.scale(s, s);
    for (let i = -2; i <= 2; i++) {
      line(i * 45, -110, i * 45, 110, "#ffffff26");
      line(-110, i * 45, 110, i * 45, "#ffffff26");
    }
    f.cover.forEach((b) => rect(b.x - b.w, b.z - b.d, b.w * 2, b.d * 2, "#8a9390"));
    ring(0, 0, 17, amber, 3);
    line(t.x, t.z, t.x + Math.sin(t.aim) * 36, t.z - Math.cos(t.aim) * 36, white, 3);
    for (const a of f.units) {
      if (!a.hp) continue;
      ctx.save();
      ctx.translate(a.x, a.z);
      ctx.rotate(a.yaw);
      ctx.fillStyle = a === t ? white : a.team > 0 ? blue : red;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(8, 7);
      ctx.lineTo(0, 4);
      ctx.lineTo(-8, 7);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  function draw(f, t, c, world, msg) {
    ctx.clearRect(0, 0, w, h);
    const p = f.units[0],
      middle = w / 2;
    if (t.flash > 0) {
      const fade = ctx.createRadialGradient(middle, h / 2, 0, middle, h / 2, Math.hypot(w, h) * 0.51);
      fade.addColorStop(0.36, "#c00a0000");
      fade.addColorStop(1, "rgba(235,47,15," + t.flash * 3 + ")");
      rect(0, 0, w, h, fade);
    }
    const center = world.project(0, 8.7, 0);
    if (center.visible && Math.hypot(t.x, t.z) > 20) {
      const y = Math.max(98, center.y - 36);
      rect(center.x - 36, y - 17, 72, 23);
      text("A  ·  " + Math.round(Math.hypot(t.x, t.z)) + " m", center.x, y, amber, 12);
    }
    for (const u of f.units) {
      if (!u.hp || u === t || !clear(f, t, u)) continue;
      const pt = world.project(u.x, height(u.x, u.z) + 4.4, u.z);
      if (!pt.visible) continue;
      const { x } = pt,
        y = Math.max(82, pt.y),
        enemy = u.team < 0;
      const color = enemy ? red : blue;
      const width = small ? 52 : 76;
      rect(x - width / 2 - 1, y - 20, width + 2, 23);
      rect(x - width / 2, y - 2, (width * u.hp) / u.spec.hp, 4, color);
      text((c.lock === u ? "◆ " : "") + (small ? u.hp : u.spec.name), x, y - 6, color, small ? 10 : 12);
      if (c.lock === u) {
        const { x: tx, y: ty } = world.project(u.x, height(u.x, u.z) + 2, u.z);
        ring(tx, ty, 19, amber, 2);
      }
    }
    const seconds = Math.max(0, Math.ceil(limit - f.time)),
      top = small ? 216 : 326;
    rect(middle - top / 2, 12, top, 57);
    const count = (sign) => f.units.filter((a) => a.team === sign && a.hp).length;
    text("◆ " + count(1), middle - top * 0.38, 35, blue, 17);
    text(count(-1) + " ◆", middle + top * 0.38, 35, red, 17);
    text(Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0"), middle, 34, white, 17);
    const val = Math.floor((Math.abs(f.cap) / hold) * 100);
    const label = f.contested
      ? "CONTESTED"
      : f.control === 1
        ? "CAPTURING"
        : f.control === -1
          ? "ENEMY CAPTURING"
          : "HOLD THE RIDGE";
    text(
      label + (val ? "  " + val + "%" : ""),
      middle,
      55,
      f.contested ? amber : f.control < 0 ? red : f.control ? blue : white,
      11,
    );
    rect(middle - top / 2, 65, top, 4, "#ffffff40");
    rect(middle, 65, top * 0.5 * clamp(f.cap / hold, -1, 1), 4, f.cap < 0 ? red : blue);
    const visible = c.lock?.hp && clear(f, t, c.lock);
    const d = visible ? distance(t, c.lock) : 42;
    const cross = world.project(
      t.x + Math.sin(t.aim) * d,
      height(t.x, t.z) + 2.12,
      t.z - Math.cos(t.aim) * d,
    );
    const cy = cross.y;
    if (c.zoom) {
      const shade = ctx.createRadialGradient(middle, cy, 0, middle, cy, Math.min(w, h) * 0.76);
      shade.addColorStop(0.48, "#0000");
      shade.addColorStop(1, "#000d");
      rect(0, 0, w, h, shade);
      line(middle - 105, cy, middle + 105, cy, "#2120199c");
      line(middle, cy - 105, middle, cy + 105, "#2120199c");
    }
    if (p.hp > 0) {
      ring(middle, cy, 24, "#031821b0", 4);
      ring(middle, cy, 24, p.reload ? amber : visible ? red : white, 2, 1 - p.reload / p.spec.reload);
      ring(middle, cy, 2, white, 3);
      for (const i of [-1, 1]) line(middle + 14 * i, cy, middle + 32 * i, cy, white, 2);
      const range = visible ? Math.round(d) + " m" : "READY";
      text(p.reload ? p.reload.toFixed(1) + " s" : range, middle, cy + 44, p.reload ? amber : white, 12);
      if (c.lock) text(visible ? "LOCKED" : "BLOCKED", middle + 64, cy + 4, amber, 11);
      else {
        const foe = f.units.find(
          (u) => u.team < 0 && u.hp && clear(f, t, u) && Math.abs(delta(bearing(t, u) - t.aim)) < 0.03,
        );
        if (foe) text("ON TARGET", middle + 74, cy + 4, red, 11);
      }
    }
    radar(f, t);
    const x = touch ? (small ? 12 : w < 760 ? 10 : 110) : 22,
      y = touch ? (small ? 190 : w < 760 ? 106 : 16) : h - 112;
    const hpWidth = touch ? 99 : 214;
    rect(x, y, hpWidth + 24, touch ? 46 : 82);
    text(t.hp + " / " + t.spec.hp + " HP", x + 12, y + 21, white, touch ? 11 : 15, "left");
    rect(x + 12, y + 29, hpWidth, 7, "#ffffff24");
    rect(x + 12, y + 29, (hpWidth * t.hp) / t.spec.hp, 7, t.hp / t.spec.hp < 0.3 ? red : blue);
    if (!touch)
      text(
        Math.abs(Math.round(t.v * 3.6)) + " km/h     •     " + (t.repair ? "Repair ready" : "Repair used"),
        x + 12,
        y + 62,
        white,
        13,
        "left",
      );
    if (msg) {
      const y = h < 500 ? h * 0.79 : h * 0.27;
      const width = Math.min(w - 30, 316);
      rect(middle - width / 2, y - 21, width, 32);
      text(msg, middle, y, amber, small ? 12 : 14);
    }
    if (!p.hp) text("SPECTATING   /   " + t.spec.name.toUpperCase(), middle, 100, amber);
  }
  resize();
  return { draw, resize };
}
