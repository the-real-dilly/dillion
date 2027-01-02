import { ground, road, wrap, angle, focus, dist, kits } from "./world.mjs?v=1";
const mint = "#8bffe9",
  orange = "#ffb459",
  red = "#ff6f42",
  color = (side) => (side > 0 ? mint : side < 0 ? red : orange);
const int = Math.round;
const pad = (n) => String(n).padStart(2, "0"),
  time = (s) => pad(Math.floor(s / 60)) + ":" + pad(Math.floor(s % 60));
export function map(canvas, w, id) {
  const g = canvas.getContext("2d"),
    width = canvas.width,
    h = canvas.height;
  const x = (n) => width / 2 + (n * width) / 430,
    y = (n) => h / 2 + (n * h) / 430;
  g.clearRect(0, 0, width, h);
  for (let i = -200; i <= 200; i += 40) {
    g.fillStyle = "#15333b";
    g.fillRect(x(i), 0, 1, h);
    g.fillRect(0, y(i), width, 1);
  }
  g.beginPath();
  g.strokeStyle = "#597379";
  g.lineWidth = 9;
  for (let z = -205; z <= 205; z += 5) g.lineTo(x(road(z)), y(z));
  g.stroke();
  for (const c of w.cover) {
    g.fillStyle = c.hp ? "#426169" : "#211b1b";
    g.fillRect(x(c.x - c.w), y(c.z - c.d), (c.w * width) / 215, (c.d * h) / 215);
  }
  for (const [i, p] of w.posts.entries()) {
    g.strokeStyle = g.fillStyle = color(p.side);
    g.lineWidth = w.teams[0].order === i ? 5 : 2;
    g.beginPath();
    g.arc(x(p.x), y(p.z), 24, 0, 7);
    g.stroke();
    g.font = "bold 20px monospace";
    g.fillText(p.name.toUpperCase() + "  " + int(p.control * 100) + "%", width * 0.63, y(p.z));
    g.font = "17px monospace";
    g.fillText("Stock " + p.stock, width * 0.63, y(p.z) + 24);
  }
  for (const u of w.units)
    if (u.hp) {
      g.fillStyle = u.side ? color(u.side) : "#bdc0cb";
      const d = u.kind === "truck" ? 13 : 7;
      g.fillRect(x(u.x) - d / 2, y(u.z) - d / 2, d, d);
    }
  const me = focus(w, w.players[id]);
  g.translate(x(me.x), y(me.z));
  g.rotate(me.yaw);
  g.fillStyle = "white";
  g.beginPath();
  g.moveTo(0, -16);
  g.lineTo(8, 9);
  g.lineTo(0, 5);
  g.lineTo(-8, 9);
  g.closePath();
  g.fill();
  g.resetTransform();
}
export function instruments(canvas, touch) {
  const g = canvas.getContext("2d");
  function resize() {
    const ratio = Math.min(1.5, devicePixelRatio);
    canvas.width = innerWidth * ratio;
    canvas.height = innerHeight * ratio;
    g.scale(ratio, ratio);
  }
  resize();
  function line(x, y, u, v, c = "#ffffffc9", thick = 1) {
    g.strokeStyle = c;
    g.lineWidth = thick;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.stroke();
  }
  function text(str, x, y, align = "left", color = "white", size = 13) {
    g.font = "bold " + size + "px monospace";
    g.fillStyle = color;
    g.textAlign = align;
    g.shadowBlur = 4;
    g.shadowColor = "#00121b";
    g.shadowOffsetY = 1;
    g.fillText(str, x, y);
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
  }
  function box(x, y, w, h) {
    g.fillStyle = "#03151ed9";
    g.fillRect(x, y, w, h);
  }
  function draw(w, id, mode, marks) {
    const width = innerWidth,
      h = innerHeight,
      cx = width / 2,
      cy = h / 2,
      small = width < 710,
      tight = h < 500,
      run = w.mode === "run";
    const p = w.players[id],
      a = focus(w, p),
      air = !!p.drone,
      car = !!p.car;
    g.clearRect(0, 0, width, h);
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(cx, cy));
    grad.addColorStop(0.52, "#00152500");
    grad.addColorStop(1, "#00102082");
    g.fillStyle = grad;
    g.fillRect(0, 0, width, h);
    if (mode !== 2) {
      for (const {
        xy: [x, y],
        d,
        side,
        role,
      } of marks.sort((a, b) => b.d - a.d)) {
        if (y < 95 || d < 2) continue;
        const col = color(side);
        g.strokeStyle = "#061b25cc";
        g.lineWidth = 3;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 6, y - 7);
        g.lineTo(x, y - 14);
        g.lineTo(x + 6, y - 7);
        g.closePath();
        g.stroke();
        g.fill();
        if (role && d < 80) text(int(d) + " m", x, y - 20, "center", "white", 11);
      }
      g.save();
      g.translate(cx, cy);
      g.rotate(a.roll * 0.92);
      for (const s of [-1, 1]) {
        line(11 * s, 0, 39 * s, 0, "#ffffff", 2);
        line(39 * s, 0, 39 * s, -5);
        line(55 * s, 0, 69 * s, 0);
      }
      g.restore();
      line(cx - 3, cy, cx + 3, cy, mint, 3);
      const mainY = small ? 98 : 42;
      if (!tight) {
        const heading = ((((a.yaw * 180) / Math.PI) % 360) + 360) % 360;
        for (let i = -6; i <= 6; i++) {
          const t = 5 * (Math.round(heading / 5) + i),
            x = cx + 3.2 * (t - heading);
          line(x, mainY, x, mainY - (t % 15 === 0 ? 11 : 5));
        }
        box(cx - 22, mainY + 4, 44, 19);
        text(String(int(heading) % 360).padStart(3, "0") + "°", cx, mainY + 18, "center", mint, 12);
      }
    }
    const mission = w.mission || "Connecting…";
    const offset = small ? 57 : 15;
    if (!small) {
      box(16, 16, Math.min(width * 0.29, 300), 61);
      text(
        (run ? "COLUMN RUN" : "VALE UNION") + "   " + time(run ? Math.ceil(120 - w.t) : w.t),
        28,
        38,
        "left",
        mint,
        12,
      );
      text(mission, 28, 62, "left", "white", width < 845 ? 12 : 15);
    } else {
      text(time(run ? Math.ceil(120 - w.t) : w.t), 16, 36, "left", mint, 16);
      box(10, offset, width - 20, 25);
      text(mission, cx, offset + 17, "center", "white", 13);
    }
    const camera = ["FPV", "CHASE", "SPECTATOR"][mode],
      level = air
        ? int(a.charge) + "% CELL"
        : car
          ? int(a.fuel) + "% FUEL"
          : a.ammo + " / " + kits[p.kit].mag + " PULSE";
    const y = touch ? (tight ? 94 : h - 209) : h - 97;
    const tag = mode === 2 ? "OBSERVING" : camera + " · " + (air ? "DRONE" : car ? "ROVER" : "FOOT");
    if (touch && tight) {
      text(tag, 17, h - 150, "left", mint, 11);
      text(level, 17, h - 134, "left", "white", 12);
      text(
        air ? int(a.y - ground(a.x, a.z)) + " m" : int(a.hp) + " HP",
        width - 17,
        h - 134,
        "right",
        mint,
        12,
      );
    } else {
      const wid = small ? 134 : 190;
      box(14, y, wid, 70);
      text(tag, 25, y + 19, "left", mint, 12);
      text(level, 25, y + 40, "left", "white", 14);
      text(int(Math.abs(a.speed) * 3.6) + " km/h", 25, y + 60, "left", "white", 13);
      box(width - wid - 14, y, wid, 70);
      const edge = width - 25;
      text(
        air
          ? "ALT  " + Math.max(0, a.y - ground(a.x, a.z)).toFixed(1) + " m"
          : car
            ? "DRIVE  " + int(a.drive) + "%"
            : "HP " + int(p.hp) + "  ST " + int(p.stamina),
        edge,
        y + 20,
        "right",
        mint,
      );
      text(
        air
          ? "WIND " + w.sky.wind.toFixed(1)
          : car
            ? "AXLE  " + int(a.axle) + "%"
            : p.bleed
              ? "BLEEDING"
              : "KITS  " + p.meds,
        edge,
        y + 41,
        "right",
        p.bleed ? orange : "white",
        12,
      );
      text(time(w.sky.hour * 60) + "  " + w.sky.temp + "°C", edge, y + 60, "right", "white", 12);
    }
    if (!touch && !small && width > 900) {
      const hints = air
        ? "W S fly   A D turn   Space ↑   Q ↓   Shift boost"
        : car
          ? "WASD drive   E exit   F service"
          : "WASD walk   Q fire   E ride   R reload   H heal";
      text(hints, cx, h - 48, "center", "white", 13);
      text((run ? "" : "Tab switch   M orders   ") + "V camera   Esc pause", cx, h - 26, "center", mint, 12);
    }
    if (mode !== 2) {
      const targets = run ? w.units.filter((u) => u.hp) : [w.posts[w.teams[0].order]];
      if (targets.length) {
        const t = targets.sort((x, y) => dist(a, x) - dist(a, y))[0],
          dir = wrap(angle(a, t) - a.yaw);
        if (Math.abs(dir) > 0.57 || !run) {
          const x = cx + Math.max(-1, Math.min(1, dir)) * (cx - 70);
          text(
            (dir < -0.57 ? "◀ " : "") +
              (run ? "Column" : t.name) +
              " " +
              int(dist(t, a)) +
              " m" +
              (dir > 0.57 ? " ▶" : ""),
            x,
            cy - 69,
            "center",
            orange,
            13,
          );
        }
      }
      if (a.reload > 0) text("RELOADING", cx, cy + 45, "center", mint);
    }
    if (p.wait) {
      g.fillStyle = "#07151d8a";
      g.fillRect(0, 0, width, h);
      text(
        p.hp
          ? w.events.some((e) => e.type === "hit" && w.t - e.t < 1.6)
            ? "VEHICLE DISABLED"
            : "SIGNAL LOST"
          : "REGROUPING",
        cx,
        cy + 5,
        "center",
        orange,
        21,
      );
      text("Reconnecting in " + p.wait.toFixed(1), cx, cy + 36, "center");
    }
  }
  return { draw, resize };
}
