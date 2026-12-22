// Cache the skins and cut surfaces separately. A cutting plane reveals the
// interior of each half as it tumbles away from the player's stroke.
const TAU = Math.PI * 2;
const palette = {
  tomato: ["#ff6951", "#de1d18", "#700818", "#ff4c2d"],
  cucumber: ["#97e966", "#1c992e", "#054d24", "#c9fa85"],
  orange: ["#ffe44c", "#ff8a0b", "#b73b05", "#ffb81c"],
  kiwi: ["#d2b355", "#87532b", "#432719", "#a9e248"],
  berry: ["#ff789a", "#ef1b47", "#810c37", "#ff4c71"],
  onion: ["#eda3fc", "#a12a99", "#47053b", "#f0bcff"],
  pan: ["#8b94b3", "#222b44", "#060c1a", "#ff654c"],
};
export const names = {
  tomato: "Tomato",
  cucumber: "Cucumber",
  orange: "Orange",
  kiwi: "Kiwi",
  berry: "Strawberry",
  onion: "Red onion",
  pan: "Hot pan",
};
const canvas = () => {
  const el = document.createElement("canvas");
  el.width = el.height = 280;
  const c = el.getContext("2d");
  c.translate(140, 140);
  return c;
};
function dot(c, x, y, r, color, h = r, angle = 0) {
  c.beginPath();
  c.ellipse(x, y, r, h, angle, 0, TAU);
  c.fillStyle = color;
  c.fill();
}
function circle(c, r, color) {
  dot(c, 0, 0, r, color);
}
function line(c, x, y, u, v, color, w) {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.stroke();
}
function radial(c, x, y, r, ...colors) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
  return g;
}
function around(c, n, paint) {
  c.save();
  for (let i = 0; i < n; i++) {
    paint(i);
    c.rotate(TAU / n);
  }
  c.restore();
}
function grain(c, r, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU,
      d = Math.sqrt(Math.random()) * r;
    dot(c, Math.cos(a) * d, Math.sin(a) * d, Math.random() * 1.6 + 0.4, i % 2 ? "#20090926" : "#fffbc637");
  }
}
function leaves(c) {
  c.save();
  c.translate(-8, -76);
  dot(c, 0, 5, 43, "#350a1155", 14);
  around(c, 8, (i) => {
    c.beginPath();
    c.moveTo(0, -8);
    c.quadraticCurveTo(-19, 0, -6, 41 + (i % 2) * 13);
    c.quadraticCurveTo(14, 10, 0, -8);
    c.fillStyle = i % 2 ? "#45b827" : "#1d7421";
    c.fill();
    line(c, 0, 0, -5, 28, "#91de42", 2);
  });
  line(c, 2, 0, 10, -31, "#135a23", 9);
  line(c, 0, -3, 7, -31, "#b5de48", 3);
  c.restore();
}
function pan(c) {
  line(c, 0, 40, 0, 121, "#9aa0ae", 37);
  line(c, 0, 44, 0, 122, "#101824", 27);
  circle(c, 96, "#ff3b22");
  circle(c, 88, "#ff9951");
  circle(c, 83, "#272339");
  circle(c, 74, radial(c, 14, -10, 100, "#040818", "#22182a", "#c52f1d"));
  line(c, 0, -42, 0, 5, "#ffccb1", 19);
  dot(c, 0, 34, 11, "#ffccb1");
}
function skin(type) {
  const c = canvas(),
    [glint, mid, dark] = palette[type];
  if (type === "pan") {
    pan(c);
    return c.canvas;
  }
  circle(c, 100, radial(c, -37, -49, 151, glint, mid, mid, dark, mid));
  if (type === "onion" || type === "tomato" || type === "cucumber") {
    for (let i = -4; i <= 4; i++) {
      c.beginPath();
      c.moveTo(0, -98);
      c.quadraticCurveTo(48 * i, 1, 3, 98);
      c.strokeStyle = type === "tomato" ? "#8b0a101c" : "#fdfbd338";
      c.lineWidth = type === "onion" ? 4 : 9;
      c.stroke();
    }
  }
  if (type === "orange" || type === "kiwi") grain(c, 99, 1300);
  if (type === "berry") {
    for (let y = -65; y <= 78; y += 25)
      for (let x = -85; x < 90; x += 28) {
        const X = x + (y % 50 === -15 ? 14 : 0);
        if (Math.hypot(X, y) < 89) {
          dot(c, X, y, 5, "#980b32", 8);
          dot(c, X - 1, y - 1, 3, "#ffe299", 6);
        }
      }
  }
  if (type === "kiwi") dot(c, 0, -71, 22, "#643718", 13);
  // A tilted, glossy slice makes the cucumber and onion identifiable at a glance.
  if (["cucumber", "onion"].includes(type)) {
    c.drawImage(interior(type), -139, -130, 278, 241);
  } else {
    dot(c, -44, -60, 30, "#fff7d960", 10, -0.55);
    dot(c, -49, -61, 17, "#fffdfaa8", 4, -0.55);
  }
  if (["tomato", "berry"].includes(type)) leaves(c);
  if (type === "orange") {
    dot(c, 12, -80, 11, "#9b6a0d");
    dot(c, 43, -94, 39, "#55b62b", 14, -0.36);
    line(c, 10, -82, 66, -103, "#cae755", 2);
  }
  return c.canvas;
}
function interior(type) {
  const c = canvas(),
    [glint, mid, dark, flesh] = palette[type];
  circle(c, 100, mid);
  circle(c, 94, type === "orange" ? "#ffefb9" : glint);
  circle(c, 87, flesh);
  if (type === "orange") {
    around(c, 10, () => {
      line(c, 0, 0, 0, 88, "#fff7c9", 4);
      for (let j = 0; j < 8; j++) {
        line(c, 0, 12, 0, 66 + Math.random() * 18, "#fff4a144", 3);
        c.rotate(TAU / 80);
      }
      c.rotate(-TAU / 10);
    });
    circle(c, 13, "#fff1b9");
  } else if (type === "tomato" || type === "cucumber") {
    const red = type === "tomato";
    around(c, red ? 4 : 3, () => {
      dot(c, 0, -55, 36, red ? "#b40f0c" : "#82cb49", 21);
      dot(c, 0, -51, 30, red ? "#e22711" : "#beee69", 18);
      for (let i = -2; i <= 2; i++)
        dot(c, i * 11, -53 + i * i * 2, 3, red ? "#ffdb77" : "#ffffb8", 7, i * 0.32);
    });
    circle(c, 22, red ? "#ff9b62" : "#f7ffbe");
  } else if (type === "kiwi") {
    around(c, 40, (i) => {
      line(c, 0, 19, 0, 79, i % 2 ? "#d9fb7b" : "#82bd2a", 3);
      dot(c, 0, 35 + (i % 2) * 9, 2.7, "#302f19", 6);
    });
    circle(c, 26, "#ffffd2");
  } else if (type === "onion") {
    for (let i = 89; i > 6; i -= 15) {
      circle(c, i, "#a23898");
      circle(c, i - 4, "#f3bdf9");
      circle(c, i - 8, "#ffe8ff");
    }
  } else {
    around(c, 24, () => line(c, 0, 24, 0, 72, "#ff875d", 3));
    circle(c, 39, "#ffcdaf");
  }
  grain(c, 86, 450);
  circle(c, 99, radial(c, -35, -40, 146, "#fff4db55", "#fff4db00", "#4b03163d"));
  return c.canvas;
}
export const produce = {};
for (const [type, colors] of Object.entries(palette)) {
  const shell = skin(type);
  produce[type] = {
    shell,
    face: type === "pan" ? null : interior(type),
    color: colors[3],
    icon: shell.toDataURL(),
  };
}
export function drawFood(c, item) {
  const { type, x, y, r, angle, side, age } = item,
    art = produce[type];
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(r / 100, r / 100);
  if (!side) {
    c.shadowBlur = type === "pan" ? 22 : 9;
    c.shadowColor = type === "pan" ? "#ff3114" : "#02091799";
    c.shadowOffsetY = 5;
    c.drawImage(art.shell, -140, -140);
  } else {
    // Local x is along the cut. Expose the circular face in perspective.
    c.save();
    c.beginPath();
    c.rect(-150, side > 0 ? 0 : -150, 300, 150);
    c.clip();
    c.rotate(item.spinAtCut);
    c.drawImage(art.shell, -140, -140);
    c.restore();
    const extent = 100 * Math.sin(Math.min(1.4, age * 6));
    c.drawImage(art.face, -140, -extent * 1.4, 280, extent * 2.8);
  }
  c.restore();
}
