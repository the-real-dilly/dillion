"use strict";
// A fixed time step keeps the race and its ghost identical at any display rate.
const DillyCircuit = (() => {
  const hz = 20,
    total = hz * 20,
    alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_";
  const themes = [
    ["Neon Harbor", "#070927", "#452291", "#ff6590", "#9c7bff", "#54faff"],
    ["Polar Ridge", "#031333", "#12588b", "#bcf8ff", "#9affed", "#82dfff"],
    ["Ember Canyon", "#190f36", "#9a305b", "#ffab53", "#ff8046", "#ffcf63"],
  ];
  function random(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  function course({ seed, pace }) {
    const rand = random(seed);
    const events = [];
    for (let tick = 32; tick < total - 5; tick += pace ? 17 : 25) {
      events.push({ tick, x: (Math.floor(rand() * 3) - 1) * 0.64, gate: rand() < 0.32 });
    }
    return events;
  }
  const encode = (x) => alphabet[Math.round((1 + Math.max(-1, Math.min(1, x))) * 31.5)];
  const position = (path, t) =>
    path?.length ? alphabet.indexOf(path[Math.min(path.length - 1, Math.max(0, t | 0))]) / 31.5 - 1 : 0;
  const points = (e, path) =>
    Math.abs(position(path, e.tick) - e.x) < (e.gate ? 0.35 : 0.29) ? (e.gate ? -50 : 100) : 0;
  function score(events, path, t) {
    return events.reduce((v, e) => (e.tick <= t ? v + points(e, path) : v), 0);
  }
  function demo(events) {
    let path = "",
      x = 0;
    for (let t = 0; t <= total; t++) {
      const next = events.find((e) => e.tick >= t);
      const aim = next ? (next.gate ? (next.x >= 0 ? -0.62 : 0.62) : next.x) : 0;
      x += (aim - x) * 0.16;
      path += encode(x);
    }
    return path;
  }
  function gradient(c, y, to, colors) {
    const g = c.createLinearGradient(0, y, 0, to);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function poly(c, fill, ...points) {
    c.fillStyle = fill;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fill();
  }
  function circle(c, x, y, r, fill) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  }
  // Only the track, traffic and vehicles are redrawn during play.
  function sky({ theme, seed }) {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 480;
    const c = canvas.getContext("2d"),
      rand = random(seed);
    const [, night, dusk, horizon, glow, light] = themes[theme];
    c.fillStyle = gradient(c, 0, 220, [night, dusk, horizon]);
    c.fillRect(0, 0, 960, 480);
    for (let i = 0; i < 390; i++) circle(c, 960 * rand(), 205 * rand(), rand() ** 3 * 1.35, "#ffffffaa");
    const sunX = 550 + rand() * 48,
      sunY = 119;
    c.shadowColor = horizon;
    c.shadowBlur = 55;
    circle(
      c,
      sunX,
      sunY,
      79,
      gradient(
        c,
        40,
        198,
        theme === 1 ? ["#f0fcff", "#70eefb", "#2965a1"] : ["#fffbd1", "#ffc46a", "#ff2463"],
      ),
    );
    c.shadowBlur = 0;
    if (theme === 0) {
      for (let i = 0; i < 9; i++)
        ((c.fillStyle = dusk + "ab"), c.fillRect(sunX - 81, 108 + i * 10, 163, 1 + i * 0.65));
    } else {
      c.save();
      c.translate(sunX, sunY);
      c.rotate(-0.35);
      for (let i = 0; i < 6; i++) {
        c.beginPath();
        c.ellipse(0, 0, 151 + i * 4, 15 + i, 0, 0, Math.PI);
        c.strokeStyle = light + "ab";
        c.lineWidth = 1.5;
        c.stroke();
      }
      c.restore();
    }
    for (let j = 0; j < 3; j++) {
      const color = [dusk + "91", "#241742c4", "#100f2a"][j];
      let x = -80;
      while (x < 960) {
        const w = 60 + rand() * 155,
          mid = x + w * (0.2 + rand() * 0.6);
        const y = 190 + j * 12 - (30 + rand() * 120) * (0.19 + Math.abs(mid - 480) / 480);
        poly(c, color, [x - 50, 230], [mid, y], [x + w + 16, 230]);
        poly(
          c,
          theme === 1 ? "#9bdfff77" : glow + "52",
          [mid, y],
          [mid + 13, y + 58],
          [mid + 23, y + 50],
          [x + w + 16, 230],
        );
        if (theme === 1)
          poly(c, "#ebffffb0", [mid, y], [mid + 18, y + 28], [mid, y + 15], [mid - 24, y + 24]);
        x += w * 0.61;
      }
    }
    if (theme !== 1)
      for (let i = 0; i < 140; i++) {
        const x = 960 * rand(),
          w = 8 + rand() * 37,
          h = (18 + rand() * 149) * (0.14 + Math.abs(x - 480) / 440);
        const y = 229 - h;
        c.fillStyle = i % 2 ? night : "#171132";
        c.fillRect(x, y, w, h);
        c.fillRect(x + w * 0.6, y - 13, 1, 14);
        c.fillStyle = i % 3 ? glow : light;
        c.fillRect(x, y, w, 1);
        c.fillRect(x + w * 0.6, y - 14, 2, 2);
        for (let a = 3; a < w - 3; a += 6)
          for (let b = 6; b < h; b += 6) if (rand() < 0.42) c.fillRect(x + a, y + b, 2, 2);
      }
    c.fillStyle = gradient(c, 187, 251, [horizon + "00", horizon + "88", night]);
    c.fillRect(0, 187, 960, 64);
    c.fillStyle = gradient(c, 232, 480, [night, dusk, night]);
    c.fillRect(0, 232, 960, 248);
    for (let i = 0; i < 50; i++) {
      const y = 232 + i * i * 0.14;
      c.fillStyle = glow + "57";
      c.fillRect(0, y, 960, 1);
    }
    for (let i = -24; i < 25; i++)
      poly(c, glow + "70", [480, 225], [480 + i * 130, 480], [482 + i * 130, 480]);
    return canvas;
  }
  function ship(c, x, y, tilt, t, color, ghost) {
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    if (ghost) {
      c.globalAlpha = 0.48;
      c.scale(0.83, 0.83);
    }
    c.scale(0.91, 0.91);
    for (const direction of [-1, 1]) {
      c.save();
      c.scale(direction, 1);
      c.shadowBlur = 14;
      c.shadowColor = color;
      poly(
        c,
        gradient(c, 12, 88, ["#fff", color, color + "00"]),
        [22, 10],
        [42, 11],
        [33, 84 + 12 * Math.sin(t * 1.6)],
      );
      c.shadowBlur = 0;
      poly(c, "#0a0920", [0, -44], [40, -3], [70, 13], [27, 22], [0, 17]);
      poly(c, ghost ? color : "#a3adca", [0, -44], [38, -2], [65, 10], [10, 6]);
      poly(c, "#f0f5ff", [14, -12], [29, -4], [25, -32], [49, 4], [56, 7], [28, 5]);
      poly(c, "#322852", [23, -13], [41, 5], [29, 5]);
      poly(c, "#100c27", [0, -32], [14, -2], [12, 9], [0, 5]);
      poly(c, color, [0, -31], [9, -10], [0, -4]);
      poly(c, "#ff395e", [8, 6], [63, 10], [54, 13], [12, 10]);
      c.shadowColor = color;
      c.shadowBlur = 11;
      c.fillStyle = color;
      c.fillRect(22, 12, 22, 5);
      c.fillStyle = "white";
      c.fillRect(25, 13, 16, 2);
      c.restore();
    }
    c.restore();
  }
  function renderer(canvas, settings, events) {
    const c = canvas.getContext("2d"),
      background = sky(settings);
    const [, night, dusk, horizon, glow, light] = themes[settings.theme];
    return (time, path, ghost) => {
      c.drawImage(background, 0, 0);
      const phase = (settings.seed % 101) + time * 0.029;
      const bend = (d) => Math.sin(phase + d * 0.025) * 124 + Math.sin(phase * 0.61 + d * 0.062) * 65;
      const point = (d) => {
        const s = 7 / (7 + d);
        return { s, y: 217 + s * 171, x: 480 + (bend(d) - bend(0)) * (1 - s), w: 273 * s };
      };
      for (let i = 107; i >= -3; i--) {
        const d = i - (time % 1);
        const a = point(d),
          b = point(d + 1),
          k = i + Math.floor(time);
        const stripe = (l, r, color) =>
          poly(
            c,
            color,
            [a.x + a.w * l, a.y + 0.7],
            [b.x + b.w * l, b.y],
            [b.x + b.w * r, b.y],
            [a.x + a.w * r, a.y + 0.7],
          );
        stripe(-1.08, 1.08, k % 2 ? "#191632" : "#1c1838");
        stripe(-0.017, 0.017, glow + "32");
        for (const side of [-1, 1]) {
          stripe(side, side * 1.08, k % 6 < 3 ? glow : night);
          stripe(side * 0.97, side, light);
          stripe(side * 0.93, side * 0.97, light + "33");
          if (k % 5 < 3) stripe(side * 0.32, side * 0.34, "#cabaff98");
          if (k % 6 === 0) {
            const x = a.x + side * a.w * 1.15,
              h = a.s * 103;
            c.fillStyle = night;
            c.fillRect(x - h * 0.06, a.y - h, h * 0.12, h);
            c.fillStyle = light;
            c.fillRect(x - h * 0.024, a.y - h, h * 0.048, h * 0.74);
            c.shadowColor = light;
            c.shadowBlur = 10;
            circle(c, x, a.y - h, 3.3 * a.s, light);
            c.shadowBlur = 0;
          }
        }
      }
      c.fillStyle = gradient(c, 216, 282, [horizon + "55", horizon + "00"]);
      c.fillRect(0, 216, 960, 66);
      let flash;
      for (let i = events.length - 1; i >= 0; i--) {
        const e = events[i],
          d = e.tick - time;
        if (d > 95) continue;
        if (d <= 0) {
          if (d > -6) flash = points(e, path);
          continue;
        }
        const p = point(d),
          x = p.x + p.w * e.x,
          y = p.y - 18 * p.s;
        c.save();
        c.translate(x, y);
        c.scale(p.s, p.s);
        c.shadowBlur = 16;
        c.shadowColor = e.gate ? "#ff1835" : "#ffbd16";
        if (e.gate) {
          c.fillStyle = "#fe173d";
          c.fillRect(-65, -62, 130, 68);
          c.fillStyle = "#450d2c";
          c.fillRect(-61, -57, 122, 58);
          for (let j = -2; j < 3; j++) {
            poly(
              c,
              "#ff3d57",
              [j * 23 - 10, -44],
              [j * 23 + 3, -44],
              [j * 23 + 11, -12],
              [j * 23 - 2, -12],
            );
          }
        } else {
          c.beginPath();
          c.arc(0, -24, 42, 0, Math.PI * 2);
          c.lineWidth = 10;
          c.strokeStyle = "#ffab17";
          c.stroke();
          c.lineWidth = 4;
          c.strokeStyle = "#fff9bc";
          c.stroke();
        }
        c.restore();
      }
      if (ghost) ship(c, 480 + position(ghost, time) * 238, 339, 0, time, "#fff4a8", true);
      const x = position(path, time);
      ship(
        c,
        480 + x * 273,
        365 + 2 * Math.sin(time * 0.62),
        (x - position(path, time - 3)) * 0.42,
        time,
        light,
        false,
      );
      if (flash) {
        c.fillStyle = flash < 0 ? "#ff29442b" : "#ffcd3814";
        c.fillRect(0, 0, 960, 480);
        c.fillStyle = flash < 0 ? "#ff7791" : "#ffed82";
        c.font = "bold 34px system-ui";
        c.fillText(flash > 0 ? "+100" : "−50", 435 + x * 273, 299);
      }
    };
  }
  return { themes, total, hz, renderer, position, demo, encode, score, course };
})();
