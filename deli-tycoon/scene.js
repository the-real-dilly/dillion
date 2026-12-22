import { person, sprite } from "./art.js?v=1";
import { patience, DAY } from "./business.js?v=1";

export function scene(canvas) {
  const c = canvas.getContext("2d"),
    reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  c.imageSmoothingEnabled = false;
  let actors = new Map(),
    clock = 0,
    flashes = [],
    working = 0,
    ready = false;
  function rect(x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), w, h);
  }
  function image(asset, x, y, scale) {
    c.drawImage(asset, Math.round(x), Math.round(y), asset.width * scale, asset.height * scale);
  }
  function note(change) {
    const actor = actors.get(change.id);
    if (actor) {
      actor.gone = true;
      actor.got = change.kind === "sale";
      flashes.push({ x: actor.x, y: actor.y - 134, start: clock, good: actor.got, amount: change.gain });
    }
    working = clock + 0.47;
  }
  function draw(s, dt) {
    clock += dt;
    c.clearRect(0, 0, 768, 512);
    const move = reduced ? 0 : Math.sin(clock * 2.9) * 1.8;
    const chef = (style, x, t) => {
      const bob = Math.round(move * (t ? 0.4 : 1));
      c.save();
      c.beginPath();
      c.rect(x - 55, 115, 110, 161);
      c.clip();
      image(
        person(
          style,
          true,
          0,
          (clock + t) % 4.9 < 0.12,
          clock < working || (!reduced && Math.sin(clock * 4 + t) > 0.75),
        ),
        x - 56,
        161 + bob,
        4,
      );
      c.restore();
    };
    chef(0, 422, 0);
    if (s.level.cook) chef(2, 299, 1);
    if (s.level.cook >= 2) chef(4, 622, 2);
    if (s.level.host) chef(3, 538, 3);
    if (s.level.oven) image(sprite("oven"), 331, 223, 2);
    if (s.level.press) image(sprite("press"), 447, 227, 2);
    if (s.level.seats) image(sprite("seat"), -14, 365, 4);
    if (s.level.sign) {
      c.save();
      c.shadowColor = "#ffac43";
      c.shadowBlur = reduced ? 12 : 15 + move * 3;
      image(sprite("sign"), 17, 123, 3);
      c.restore();
    }
    if (clock < working) image(sprite("sub0"), 384, 229 - (working - clock) * 14, 2);
    // Keep the head of the line close to the register, even when the queue grows.
    const slots = [226, 348, 466, 580, 688];
    s.customers.forEach((q, i) => {
      if (!actors.has(q.id))
        actors.set(q.id, {
          x: !ready || reduced ? slots[i] : 820 + i * 4,
          y: 435,
          style: q.style,
          choice: q.choice,
        });
      const a = actors.get(q.id);
      a.choice = q.choice;
      a.target = slots[i];
      a.order = i;
      a.wait = q.wait;
    });
    ready = true;
    for (const [id, a] of actors) {
      const target = a.gone ? -90 : a.target;
      const moving = Math.abs(a.x - target) > 1;
      const delta = (a.gone ? 590 : 565) * dt;
      a.x = reduced ? target : a.x + Math.max(-delta, Math.min(delta, target - a.x));
      if (a.gone && a.x < -66) {
        actors.delete(id);
        continue;
      }
      a.y = a.gone ? Math.min(502, a.y + dt * 230) : 435 + (a.order % 2) * 14;
      const stride = moving && !reduced ? Math.round(Math.sin(clock * 17) * 2) : 0;
      const blink = (clock + a.style * 0.77) % 4.6 < 0.13;
      const bounce = moving ? Math.abs(stride) * 2 : reduced ? 0 : Math.sin(clock * 3 + id) * 1.6;
      c.fillStyle = "#40152255";
      c.beginPath();
      c.ellipse(a.x, a.y - 1, 43, 10, 0, 0, Math.PI * 2);
      c.fill();
      image(
        person(a.style, false, stride, blink, a.gone || (!a.order && clock % 3 < 0.48)),
        a.x - 49,
        a.y - 143 - bounce,
        3.5,
      );
      if (a.gone && a.got) image(sprite("sub" + a.choice), a.x - 29, a.y - 78, 1.7);
      if (!a.gone && a.x < 745) {
        const x = Math.round(a.x),
          y = Math.round(a.y - 202 + bounce);
        const front = !a.order;
        const background = front ? "#fff3c6" : "#fffdf2";
        // Speech bubble with a patience strip that shrinks toward the center.
        rect(x - 35, y + 4, 70, 45, "#39202a");
        rect(x - 31, y, 62, 53, "#39202a");
        rect(x - 32, y + 6, 64, 40, background);
        rect(x - 29, y + 3, 58, 46, background);
        rect(x - 8, y + 49, 16, 7, "#39202a");
        rect(x - 4, y + 55, 8, 5, "#39202a");
        rect(x - 5, y + 48, 10, 6, background);
        rect(x - 2, y + 51, 4, 5, background);
        image(sprite("sub" + a.choice), x - 26, y - 4, 1.6);
        const frac = Math.max(0, 1 - a.wait / patience(s));
        rect(x - 25, y + 42, 50, 4, "#dfcaae");
        rect(
          x - 25,
          y + 42,
          Math.ceil(50 * frac),
          4,
          frac > 0.45 ? "#2c9165" : frac > 0.2 ? "#eb9028" : "#de3c25",
        );
        if (front) {
          const h = Math.round(460 + move * 2);
          rect(x - 4, h, 8, 15, "#753c1d");
          rect(x - 13, h + 9, 26, 8, "#753c1d");
          rect(x - 9, h + 16, 18, 5, "#753c1d");
          rect(x - 5, h + 21, 10, 4, "#753c1d");
          rect(x - 2, h + 1, 4, 12, "#ffea6c");
          rect(x - 10, h + 11, 20, 4, "#ffdc47");
          rect(x - 6, h + 15, 12, 4, "#ffce2c");
          rect(x - 2, h + 19, 4, 4, "#ffb329");
        }
      }
    }
    const sunset = Math.max(0, s.time / DAY - 0.58) * 0.65;
    if (sunset) rect(0, 0, 768, 512, `rgba(95,41,98,${sunset})`);
    if (!reduced) {
      for (let n = 0; n < 22; n++) {
        const x = 10 + ((clock * 7 + n * 89) % 250),
          y = (n * 31 - ((clock * 9) % 512) + 512) % 512;
        rect(x, y, 2, 2, "rgba(255,244,188," + (0.35 + 0.27 * Math.sin(clock + n)) + ")");
      }
    }
    flashes = flashes.filter((f) => clock - f.start < 1.1);
    for (const f of flashes) {
      const t = clock - f.start;
      c.save();
      c.globalAlpha = Math.min(1, (1.1 - t) * 3);
      c.font = "1000 30px DM, sans-serif";
      c.textAlign = "center";
      c.lineWidth = 6;
      c.lineJoin = "round";
      c.fillStyle = f.good ? "#ffe265" : "#ffb7a4";
      c.strokeStyle = "#391a16";
      const text = f.good ? "+$" + f.amount : "Left";
      const y = f.y - 68 - (reduced ? 0 : t * 74);
      c.strokeText(text, f.x, y);
      c.fillText(text, f.x, y);
      c.restore();
    }
  }
  return {
    draw,
    note,
    clear() {
      actors.clear();
      ready = false;
      flashes = [];
      working = 0;
    },
  };
}
