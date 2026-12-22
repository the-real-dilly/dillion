// Tiny hand-drawn pixel sprites. Each is rendered once per pose, then reused.
const INK = "#371f25",
  LIGHT = "#fff4d4",
  YELLOW = "#ffca3f",
  RED = "#de4326",
  TEAL = "#087465";
function paint(w, h, draw) {
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const c = out.getContext("2d");
  const block = (x, y, width, height, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, width, height);
  };
  const box = (x, y, width, height, color, edge = INK) => {
    block(x + 1, y, width - 2, height, edge);
    block(x, y + 1, width, height - 2, edge);
    block(x + 1, y + 1, width - 2, height - 2, color);
  };
  draw(block, box);
  return out;
}
const baked = new Map();
export function sprite(name) {
  if (baked.has(name)) return baked.get(name);
  const canvas = paint(32, 32, (r, b) => {
    if (name.startsWith("sub")) {
      const k = Number(name.slice(3));
      const filling = ["#de6460", "#57a23f", "#a94a2a", "#be3830", "#8e4031"][k];
      // Long roll, cold cuts, cheese, salad and sesame.
      b(2, 17, 28, 10, "#a94a24");
      r(5, 26, 22, 2, INK);
      r(4, 22, 24, 2, "#f99b36");
      r(5, 24, 21, 1, "#d47123");
      b(1, 15, 30, 8, filling);
      r(4, 19, 25, 2, filling);
      for (let i = 0; i < 4; i++) {
        r(3 + 7 * i, 19, 4, 1, "#ffac72");
        r(4 + 7 * i, 21, 3, 1, INK);
      }
      r(2, 16, 27, 2, "#f99a1d");
      r(5, 17, 8, 2, YELLOW);
      r(7, 19, 4, 2, YELLOW);
      r(19, 17, 6, 2, "#ffe665");
      b(1, 11, 30, 6, "#63ac24");
      r(3, 13, 26, 2, "#bfdf32");
      for (let i = 0; i < 3; i++) {
        r(4 + 8 * i, 14, 4, 3, "#5ea331");
        r(6 + 8 * i, 14, 5, 2, "#e53a23");
      }
      b(2, 8, 28, 6, "#db7228");
      b(4, 6, 24, 5, "#ffc65e");
      r(4, 9, 24, 3, "#ffb64a");
      r(6, 5, 19, 1, INK);
      r(7, 6, 18, 1, "#ffdd79");
      r(3, 11, 25, 1, "#f59532");
      r(3, 12, 25, 1, "#bd571d");
      for (const [x, y] of [
        [6, 9],
        [9, 7],
        [14, 9],
        [18, 7],
        [22, 9],
        [25, 8],
      ])
        r(x, y, 2, 1, LIGHT);
    } else if (name === "coin" || name === "gold") {
      b(7, 2, 18, 28, "#b86713");
      b(4, 5, 24, 22, "#d28117");
      b(2, 9, 28, 14, "#cc710e");
      r(5, 6, 21, 18, YELLOW);
      r(8, 4, 15, 22, YELLOW);
      r(3, 10, 25, 11, YELLOW);
      b(7, 7, 18, 17, "#ec931d", "#b4621b");
      r(9, 7, 14, 2, "#bd6516");
      r(14, 9, 3, 13, "#fff19a");
      r(12, 11, 8, 2, "#fff19a");
      r(12, 11, 2, 5, "#fff19a");
      r(12, 15, 8, 2, "#fff19a");
      r(18, 15, 2, 5, "#fff19a");
      r(12, 19, 8, 2, "#fff19a");
      r(7, 4, 5, 2, LIGHT);
      r(5, 6, 2, 4, LIGHT);
      r(9, 25, 14, 2, "#ffdf48");
    } else if (name === "star") {
      const rows = [
        [14, 4],
        [13, 6],
        [12, 8],
        [11, 10],
        [2, 28],
        [1, 30],
        [3, 26],
        [5, 22],
        [7, 18],
        [8, 16],
        [7, 18],
        [7, 18],
        [6, 10],
        [6, 6],
      ];
      rows.forEach(([x, w], i) => {
        const y = 2 + i * 2;
        const part = (a, n) => {
          r(a - 1, y - 1, n + 2, 4, INK);
          r(a + 1, y, n - 2, 2, i >= 9 ? "#f59b19" : YELLOW);
        };
        part(x, w);
        if (i >= 12) part(32 - x - w, w);
      });
      for (let i = 0; i < 12; i++) {
        const [x, w] = rows[i];
        r(x + 1, 3 + 2 * i, w - 2, 2, i < 9 ? "#ffd536" : "#ffb21d");
      }
      r(7, 11, 7, 2, LIGHT);
      r(14, 7, 2, 3, LIGHT);
    } else if (name === "oven") {
      b(2, 7, 28, 21, "#a33c24");
      b(3, 5, 26, 19, "#df582d");
      r(5, 6, 21, 2, "#ffa357");
      b(6, 11, 20, 11, "#512522");
      r(7, 18, 18, 3, "#ef761a");
      for (let x = 8; x < 23; x += 6) {
        r(x, 16, 5, 4, "#ffbd42");
        r(x + 1, 15, 3, 3, "#ffe478");
      }
      r(9, 12, 13, 1, "#994226");
      r(6, 25, 20, 1, "#f57f34");
      r(4, 28, 4, 2, INK);
      r(24, 28, 4, 2, INK);
      for (let x = 18; x < 27; x += 4) r(x, 8, 2, 2, "#fff09e");
    } else if (name === "sign") {
      b(1, 6, 30, 19, "#064e49");
      b(3, 8, 26, 15, TEAL, "#ffc148");
      for (let x = 4; x < 29; x += 5) {
        r(x, 6, 2, 2, "#fff9a2");
        r(x, 23, 2, 2, "#ffd765");
      }
      const lines = [
        "111 110 111 100",
        "101 101 100 110",
        "101 110 111 101",
        "101 100 100 101",
        "111 100 111 101",
      ];
      lines.forEach((row, y) =>
        [...row].forEach((ch, x) => {
          if (ch === "1") r(x + 8, y * 2 + 11, 1, 2, "#ffec90");
        }),
      );
      r(6, 25, 2, 4, INK);
      r(24, 25, 2, 4, INK);
    } else if (name === "press") {
      b(3, 19, 26, 8, "#7e8384");
      r(5, 20, 22, 2, "#e0e7db");
      r(7, 23, 3, 2, "#9fe955");
      r(13, 23, 11, 2, "#334548");
      b(8, 13, 20, 7, "#f5b54b");
      r(10, 16, 16, 2, "#ca3921");
      r(11, 14, 10, 1, "#fff3a4");
      b(3, 9, 24, 5, "#7c8383");
      b(7, 7, 22, 5, "#ccd5c7");
      b(12, 5, 18, 5, "#ea6239");
      r(4, 13, 3, 7, "#433635");
      r(12, 9, 14, 1, "#fffcef");
    } else if (name === "seat") {
      b(2, 6, 10, 19, "#dc4130");
      r(4, 8, 5, 2, "#ff9670");
      r(6, 12, 4, 6, "#a32527");
      b(3, 18, 25, 8, "#aa2722");
      b(6, 17, 22, 6, "#f35032");
      r(8, 18, 17, 2, "#ff8663");
      b(6, 25, 20, 4, "#916941");
      b(12, 11, 19, 5, "#efb860");
      b(20, 15, 4, 14, "#ad8156");
      r(16, 28, 12, 2, INK);
    } else if (name === "trophy") {
      b(2, 6, 28, 11, "#d88821");
      r(4, 8, 24, 6, "#fff4cf");
      b(7, 3, 18, 16, YELLOW);
      b(10, 15, 12, 7, "#f9a22c");
      r(9, 8, 14, 9, YELLOW);
      r(11, 5, 2, 11, "#fff185");
      r(14, 20, 4, 5, "#b66314");
      b(8, 24, 16, 6, "#8d442c");
      r(12, 25, 8, 3, YELLOW);
    } else if (name === "map") {
      b(1, 6, 30, 21, "#93c8cb");
      r(3, 8, 8, 16, "#9fbd61");
      r(11, 8, 10, 16, "#559e69");
      r(21, 8, 8, 16, "#9ace81");
      r(3, 18, 26, 2, "#fff4be");
      r(16, 7, 2, 18, LIGHT);
      b(11, 4, 12, 12, RED);
      r(13, 14, 8, 2, RED);
      r(15, 16, 4, 3, RED);
      b(14, 7, 6, 6, LIGHT);
    } else {
      b(4, 11, 24, 18, "#f0b34d");
      r(6, 13, 20, 13, "#ffe3a4");
      b(8, 19, 7, 10, TEAL);
      b(16, 19, 9, 7, "#81d5e7");
      r(19, 20, 2, 5, LIGHT);
      b(4, 4, 24, 6, "#ae2723");
      r(6, 5, 20, 3, "#ed4933");
      for (let i = 0; i < 5; i++) {
        b(1 + i * 6, 8, 6, 8, i % 2 ? LIGHT : RED);
        r(2 + i * 6, 6, 4, 6, i % 2 ? LIGHT : "#f86336");
      }
      r(5, 28, 22, 2, INK);
    }
  });
  baked.set(name, canvas);
  return canvas;
}
export function art(name) {
  if (["cook", "host", "buyer"].includes(name)) {
    const i = ["cook", "host", "buyer"].indexOf(name);
    const key = "avatar" + i;
    if (!baked.has(key))
      baked.set(
        key,
        paint(32, 32, (_r, _b) => {}),
      );
    const canvas = baked.get(key);
    canvas.getContext("2d").drawImage(person(i + 1, i === 0, 0, false, false), 2, 0);
    return canvas.toDataURL();
  }
  return sprite(name).toDataURL();
}
const faces = ["#ffbf81", "#e79864", "#995535", "#ffd2a5", "#b96d43"];
const shade = ["#d6774c", "#ad542d", "#612f27", "#e7926f", "#7e3d28"];
const hair = ["#623520", "#281d24", "#ae4721", "#e89b37", "#5f3543", "#c5b6a7", "#372329"];
const outfits = [
  ["#e05339", "#9f2726"],
  ["#4e9cc9", "#205382"],
  ["#8d59bb", "#533879"],
  ["#36966d", "#166550"],
  ["#edac2c", "#b35322"],
  ["#e4829c", "#a7374f"],
];
export function person(i, chef, step, blink, reach) {
  const key = [i, chef, step, blink, reach].join("/");
  if (baked.has(key)) return baked.get(key);
  const result = paint(28, 42, (r, b) => {
    const skin = faces[i % 5],
      dark = shade[i % 5],
      h = hair[i % 7],
      [shirt, shirtD] = chef ? [LIGHT, "#ceab8d"] : outfits[i % 6];
    const long = !chef && i % 3 === 2;
    if (long) b(3, 9, 22, 20, h);
    // Feet, denim, collar, shoulders and hands.
    for (let leg = 0; leg < 2; leg++) {
      const x = leg ? 14 + step : 8 - step,
        y = leg ? Math.min(step, 0) : Math.min(-step, 0);
      b(x, 30, 6, 10 + y, "#314868");
      r(x + 1, 32, 3, 4, "#4e7192");
      b(x - 1, 37 + y, 8, 4, "#713f35");
      r(x, 38 + y, 4, 1, "#d08d64");
    }
    b(5, 20, 18, 10, shirtD);
    b(7, 19, 14, 14, shirt);
    r(8, 29, 12, 2, shirtD);
    for (let arm = 0; arm < 2; arm++) {
      const x = arm ? 20 : 3,
        up = arm && reach;
      b(x, up ? 20 : 23, 5, 7, shirt);
      b(up ? 22 : x, up ? 17 : 28, 5, 5, skin);
      r(up ? 23 : x + 1, up ? 20 : 31, 3, 1, dark);
    }
    r(11, 21, 6, 3, dark);
    r(12, 22, 4, 2, skin);
    if (chef) {
      r(9, 23, 2, 5, RED);
      r(17, 23, 2, 5, RED);
      r(9, 26, 10, 6, "#c9302a");
      r(12, 27, 4, 2, LIGHT);
    } else {
      r(9, 25, 2, 2, LIGHT);
      r(11, 26, 2, 2, LIGHT);
      r(13, 27, 2, 2, LIGHT);
      r(15, 26, 2, 2, LIGHT);
      r(17, 25, 2, 2, LIGHT);
    }
    // Head with stepped contour, ears, hair and a two-frame blink.
    b(4, 6, 20, 14, h);
    b(6, 9, 16, 13, dark);
    b(3, 14, 5, 5, skin);
    b(20, 14, 5, 5, skin);
    r(7, 10, 14, 10, skin);
    r(9, 20, 10, 1, dark);
    r(10, 20, 8, 1, skin);
    r(5, 8, 3, 8, h);
    r(20, 8, 3, 8, h);
    r(6, 8, 16, 3, h);
    r(8, 10, 3, 3, h);
    r(11, 10, 3, 2, h);
    r(18, 10, 2, 2, h);
    for (const x of [9, 16]) {
      r(x, blink ? 16 : 14, 2, blink ? 1 : 3, INK);
      if (!blink) r(x, 14, 1, 1, LIGHT);
      r(x - 1, 17, 3, 1, dark);
    }
    r(12, 18, 4, 1, "#8e392b");
    r(13, 19, 2, 1, "#ff997e");
    if (!chef && i % 4 === 0) {
      b(5, 13, 8, 5, "#394465");
      b(14, 13, 8, 5, "#394465");
      r(12, 14, 3, 1, INK);
      r(7, 14, 2, 1, "#c8f7ff");
      r(16, 14, 2, 1, "#c8f7ff");
    }
    b(6, 4, 16, 5, h);
    r(5, 8, 17, 2, h);
    r(8, 5, 9, 1, "#ffdbc449");
    if (chef) {
      b(6, 5, 16, 5, "#f6f5dc");
      b(3, 2, 9, 6, LIGHT);
      b(16, 2, 9, 6, LIGHT);
      b(8, 0, 12, 7, "#fffce3");
      r(6, 5, 16, 2, "#fffbe3");
      r(7, 8, 14, 1, RED);
    } else if (i % 3 === 1) {
      b(5, 4, 18, 6, shirtD);
      r(7, 5, 12, 3, shirt);
      r(10, 5, 4, 2, LIGHT);
      b(2, 8, 19, 3, shirt);
    } else if (long) {
      b(14, 2, 7, 4, h);
      r(15, 5, 5, 2, h);
      r(13, 6, 6, 1, shirt);
    } else if (i % 5 === 0) {
      r(6, 5, 4, 5, h);
      r(17, 5, 5, 5, h);
      r(8, 3, 5, 2, h);
    }
  });
  baked.set(key, result);
  return result;
}
