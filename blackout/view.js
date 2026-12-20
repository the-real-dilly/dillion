import * as T from "../vendor/three.module.js";
import {
  roads,
  blocks,
  walls,
  shelters,
  bunker,
  barricades,
  nodes,
  lift,
  core,
  weather,
  underground,
  clamp,
  blocked,
} from "./world.js?v=1";

const PI = Math.PI,
  twopi = PI * 2;
let seed = 104;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
function canvas(w, h, draw, rx = 1, ry = 1) {
  let el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  draw(el.getContext("2d"), w, h);
  let t = new T.CanvasTexture(el);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.encoding = T.sRGBEncoding;
  t.anisotropy = 4;
  return t;
}
function grain(c, w, h, amount) {
  const image = c.getImageData(0, 0, w, h),
    d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    let f = (random() - 0.5) * amount;
    for (let k = 0; k < 3; k++) d[i + k] += f;
  }
  c.putImageData(image, 0, 0);
}
function asphalt(c, w, h) {
  c.fillStyle = "#48505c";
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 12000; i++) {
    let x = random() * w,
      edge = Math.abs(x / w - 0.5) * 2;
    let a = Math.pow(edge, 8) + 0.035 + Math.pow(Math.abs(Math.cos(x * 0.03)), 8) * 0.09;
    c.fillStyle = "rgba(235,240,242," + a + ")";
    c.fillRect(x, random() * h, random() * 5 + 1, random() * 25);
  }
  for (let x of [w / 2 - 5, w / 2 + 1]) {
    c.fillStyle = "#c8ab6a";
    c.fillRect(x, 0, 4, h);
  }
  grain(c, w, h, 64);
}
function facade(lit) {
  return canvas(512, 512, (c, w, h) => {
    c.fillStyle = "#505154";
    c.fillRect(0, 0, w, h);
    for (let y = 0; y < 512; y += 8)
      for (let x = -(y % 16); x < 512; x += 18) {
        c.fillStyle = random() < 0.5 ? "#79716d" : "#716969";
        c.fillRect(x, y, 17, 7);
      }
    for (let y = 0; y < h; y += 128)
      for (let x = 0; x < w; x += 128) {
        c.fillStyle = "#33373d";
        c.fillRect(x + 27, y + 17, 74, 98);
        c.fillStyle = "#b9b8b1";
        c.fillRect(x + 25, y + 14, 78, 6);
        c.fillStyle = "#ced3ce";
        c.fillRect(x + 24, y + 107, 80, 8);
        c.fillStyle = lit && random() > 0.4 ? "#ffcf89" : "#17212a";
        for (let i of [0, 1]) for (let j of [0, 1]) c.fillRect(x + 30 + i * 36, y + 21 + j * 43, 32, 39);
        c.fillStyle = "#060e1c42";
        c.fillRect(x + 29, y + 21, 70, random() * 35);
        c.fillStyle = "#00000040";
        c.fillRect(x + 25, y + 115, 79, 8);
      }
    grain(c, w, h, 22);
  });
}
const box = new T.BoxGeometry(),
  pole = new T.CylinderGeometry(0.5, 0.5, 1, 10),
  cone = new T.ConeGeometry(0.5, 1, 9),
  plane = new T.PlaneGeometry(),
  rock = new T.DodecahedronGeometry(0.5, 0);
const basic = (options = {}) => new T.MeshBasicMaterial(options),
  matte = (options = {}) => new T.MeshLambertMaterial(options);
const solid = matte(),
  lit = basic();
const glowTex = canvas(128, 128, (c) => {
  let gr = c.createRadialGradient(64, 64, 0, 64, 64, 63);
  for (let [n, a] of [
    [0, 1],
    [0.08, 0.76],
    [0.28, 0.32],
    [0.6, 0.087],
    [1, 0],
  ])
    gr.addColorStop(n, "rgba(255,255,255," + a + ")");
  c.fillStyle = gr;
  c.fillRect(0, 0, 128, 128);
});
function shine(opacity) {
  return basic({
    map: glowTex,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    opacity,
    side: T.DoubleSide,
  });
}
const halo = shine(0.68),
  pool = shine(0.56),
  shadow = basic({ map: glowTex, transparent: true, depthWrite: false, color: 0x01050c, opacity: 0.95 });
const haze = basic({
  map: canvas(16, 64, (c, w, h) => {
    let grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#ffffff37");
    grad.addColorStop(0.32, "#ffffff0d");
    grad.addColorStop(1, "#ffffff00");
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
  }),
  transparent: true,
  blending: T.AdditiveBlending,
  side: T.DoubleSide,
  depthWrite: false,
});
// Group static geometry by material so the city costs a few dozen draw calls.
function batch(parent) {
  let bins = new Map(),
    tmp = new T.Object3D();
  function add(shape, x, y, z, w, h, d, color, mat = solid, rx = 0, ry = 0, rz = 0) {
    let key = shape.uuid + mat.uuid;
    if (!bins.has(key)) bins.set(key, { shape, mat, list: [] });
    tmp.position.set(x, y, z);
    tmp.rotation.set(rx, ry, rz);
    tmp.scale.set(w, h, d);
    tmp.updateMatrix();
    bins.get(key).list.push([tmp.matrix.clone(), new T.Color(color)]);
  }
  function cube(...args) {
    add(box, ...args);
  }
  function bar(a, b, w, color, mat = solid) {
    const v = new T.Vector3(...a),
      u = new T.Vector3(...b),
      center = v.clone().lerp(u, 0.5),
      d = v.distanceTo(u);
    tmp.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), u.sub(v).normalize());
    const { x, y, z } = tmp.rotation;
    add(pole, ...center.toArray(), w, d, w, color, mat, x, y, z);
  }
  function floor(x, y, z, w, d, color, m) {
    add(plane, x, y, z, w, d, 1, color, m, -PI / 2);
  }
  function glow(x, y, z, w, color) {
    add(plane, x, y, z, w, w, 1, color, halo);
    add(plane, x, y, z, w, w, 1, color, halo, 0, PI / 2);
  }
  function build() {
    for (let { shape, mat, list } of bins.values()) {
      let mesh = new T.InstancedMesh(shape, mat, list.length);
      list.forEach(([matrix, c], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, c);
      });
      mesh.frustumCulled = false;
      parent.add(mesh);
    }
    bins.clear();
  }
  return { add, cube, bar, glow, floor, build };
}
function sign(parent, text, x, y, z, w, h, angle = 0, color = "#f4d8a6") {
  const t = canvas(512, 128, (c, w, h) => {
    c.fillStyle = "#101d25";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = color;
    c.lineWidth = 3;
    c.strokeRect(6, 6, w - 12, h - 12);
    c.fillStyle = color;
    c.font = "bold 78px sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, w / 2, 70, 465);
  });
  const m = new T.Mesh(plane, basic({ map: t }));
  m.position.set(x, y, z);
  m.scale.set(w, h, 1);
  m.rotation.y = angle;
  parent.add(m);
}
function street(parent) {
  const b = batch(parent);
  let { cube, add, bar, floor, build, glow } = b;
  const ground = canvas(
    256,
    256,
    (c, w, h) => {
      c.fillStyle = "#c7cfda";
      c.fillRect(0, 0, w, h);
      grain(c, w, h, 36);
    },
    54,
    54,
  );
  floor(0, -0.05, 0, 430, 430, "white", matte({ map: ground }));
  let road = new T.MeshPhongMaterial({
    map: canvas(512, 512, asphalt, 1, 15),
    shininess: 15,
    specular: 0x374355,
  });
  for (let i of roads) {
    floor(i, 0, 0, 12, 229, "white", road);
    add(plane, 0, 0.01, i, 12, 229, 1, "white", road, -PI / 2, 0, PI / 2);
    for (let j of roads) {
      for (let k of [-1, 1])
        for (let m = -4; m <= 4; m += 1) {
          floor(i + m, 0.04, j + k * 6, 0.48, 1.3, 0xaaaaaa, solid);
        }
      for (let m of [-1, 1]) {
        let x = i + 6.6 * m,
          z = j + 10 * m;
        add(pole, x, 3.6, z, 0.23, 7.2, 0.23, 0x303740);
        bar([x, 6.4, z], [x - 1.65 * m, 7.35, z], 0.14, 0x293543);
        let lx = x - m * 2;
        cube(lx, 7.28, z, 1.14, 0.18, 0.44, 0x222c32);
        if (random() < 0.3 && i !== 0) continue;
        cube(lx, 7.18, z, 0.98, 0.08, 0.39, 0xffdfaf, lit);
        glow(lx, 7.12, z, 4.8, 0xff9c47);
        floor(lx, 0.055, z, 18, 19, 0xff7b20, pool);
        add(cone, lx, 3.5, z, 8.4, 7.25, 8.4, 0xff8538, haze);
        floor(lx, 0.061, z, 3, 15, 0xff9843, pool);
      }
    }
  }
  const darkMap = facade(false),
    lightMap = facade(true);
  const districts = nodes.map(() =>
    matte({ map: darkMap, emissiveMap: lightMap, emissive: 0xffcf8e, emissiveIntensity: 0 }),
  );
  for (let [i, o] of blocks.entries()) {
    const { x, z, w, d, h } = o;
    let district = x < 0 && z < 0 ? 1 : x > 0 && z < 45 ? 2 : 0;
    const m = districts[district];
    const tint = [0xb9b4b7, 0xeee1cd, 0xf1c8b6, 0xdedbe3][i % 4];
    cube(x, h / 2, z, w, h, d, tint, m);
    cube(x, h, z, w + 0.42, 0.48, d + 0.4, 0xe4eff7);
    cube(x, 1.62, z, w + 0.12, 3.24, d + 0.12, 0x343d47);
    for (let k of [-1, 1]) {
      for (let j of [-5.1, 0, 5.1]) {
        cube(x + j, 1.38, z + k * 15.59, 4.6, 2.55, 0.07, 0x151f2b);
        cube(x + j, 2.93, z + k * 15.94, 4.8, 0.22, 0.85, 0x8c9698);
      }
      cube(x, 3.31, z + k * 15.61, w, 0.32, 0.38, 0x7f8288);
    }
    let side = i % 2 ? 1 : -1;
    let xx = x + 8.05 * side;
    for (let j = -13; j < 14; j += 4.5) {
      cube(xx, 1.4, z + j, 0.12, 2.34, 3.85, 0x101d2b);
      cube(xx, 1.42, z + j, 0.16, 2.5, 0.09, 0x728089);
      cube(xx, 2.98, z + j, 0.82, 0.28, 4.43, 0x889199);
    }
    for (let j = -14; j < 15; j += 4) {
      cube(xx, 1.15, z + j, 0.32, 2.3, 0.14, 0x3f4750);
      cube(xx + side * 0.18, 0.35, z + j, 0.34, 0.7, 0.42, 0x252932);
    }
    // Icy cornices, rain pipes and external fire escapes.
    for (let y = 3.5; y < h; y += 3.3) cube(xx, y, z, 0.48, 0.15, d, 0x8994a1);
    for (let j of [-14.6, 14.6]) add(pole, xx + side * 0.28, h / 2, z + j, 0.24, h, 0.24, 0x292d30);
    if (i % 3 === 0) {
      let a = xx + side * 1.05;
      for (let y = 4; y < h - 1; y += 3.3) {
        cube(a, y, z - 4, 1.78, 0.13, 6, 0x242a32);
        for (let j = -7; j <= -1; j += 0.5)
          cube(a + 0.83 * side, y + 0.52, z + j, 0.06, 1.14, 0.06, 0x1b2027);
        cube(a + 0.83 * side, y + 1.06, z - 4, 0.1, 0.1, 6.1, 0x525b63);
        if (y + 3.3 < h) bar([a, y, z - 6], [a, y + 3.3, z - 2], 0.28, 0x272c32);
      }
    }
    cube(x + 2, h + 1.3, z + 4, 6, 2.6, 6, 0x474c56);
    cube(x + 2, h + 2.65, z + 4, 6.18, 0.27, 6.1, 0xdbe5f9);
    add(pole, x, h + 2, z - 9, 1.2, 4, 1.2, 0x3f3b3d);
    floor(x, 0.065, z, w * 2, d * 1.7, "white", shadow);
    if (i % 2 === 0 || z === 72)
      sign(
        parent,
        ["CAPITOL", "ROME • NY", "MOHAWK", "MOTEL", "DELI", "STRAND", "BANK", "DILLY LABS", "BAKERY"][
          i % 9
        ],
        x,
        3.1,
        z + 15.8,
        8,
        1.32,
        0,
        i % 3 ? "#ffad69" : "#a4dce7",
      );
  }
  sign(parent, "ROME   /   NY", -7.79, 4.3, 72, 7, 1.3, PI / 2);
  sign(parent, "COURT ST", 7.79, 4.4, 72, 6, 1.1, -PI / 2, "#bee7e2");
  for (const w of walls) if (!blocks.includes(w)) cube(w.x, 2, w.z, w.w, 4, w.d, 0x4c626b);
  for (let { x, z } of shelters) {
    cube(x, 4, z, 17.6, 0.48, 15.5, 0xe2edff);
    cube(x, 0.1, z, 16, 0.2, 14, 0x36414a);
    cube(x, 2.6, z - 6.4, 5, 0.21, 0.2, 0x7ff9d2, lit);
    cube(x, 3.73, z + 6.4, 9, 0.08, 0.25, 0x86ffdf, lit);
    floor(x, 0.21, z, 20, 17, 0x53ffc4, pool);
    glow(x, 3.6, z + 6.52, 6, 0x25dfa3);
    sign(parent, "+  SHELTER", x, 4, z + 7.82, 5, 1.05, 0, "#79ffd4");
    for (let j of [-1, 1]) cube(x + 6 * j, 1, z - 4, 2, 2, 3, 0x2b3d45);
  }
  // Steam stacks and a radio mast above the roofline.
  for (let j = 0; j < 3; j++) {
    let x = -21 - j * 8,
      h = 21 + 5 * j;
    add(pole, x, h / 2, -80, 3.1, h, 3.1, 0x443d41);
    for (let y = h - 6; y < h; y += 2.5) add(pole, x, y, -80, 3.2, 0.94, 3.2, 0x96483b);
    glow(x, h, -80, 3.7, 0xff370b);
  }
  for (let k of [-1, 1]) {
    bar([13 + 3 * k, 9, -24], [13, 33, -24], 0.26, 0x1c242c);
    for (let i = 0; i < 6; i++)
      bar(
        [13 + k * (3 - i * 0.5), 9 + 4 * i, -24],
        [13 - k * (2.5 - i * 0.5), 13 + 4 * i, -24],
        0.1,
        0x202b38,
      );
  }
  add(pole, 13, 33, -24, 0.14, 6, 0.14, 0x30343e);
  glow(13, 36, -24, 6, 0xff1202);
  // Water tower at the municipal park.
  const tx = 71,
    tz = -23;
  for (let k of [-1, 1])
    for (let j of [-1, 1]) {
      bar([tx + 5 * k, 0, tz + 5 * j], [tx + 3 * k, 17, tz + 3 * j], 0.42, 0x272f37);
      bar([tx + 5 * k, 0, tz + 5 * j], [tx - 3 * k, 16, tz + 3 * j], 0.14, 0x33414c);
      bar([tx + 5 * k, 0, tz + 5 * j], [tx + 3 * k, 16, tz - 3 * j], 0.14, 0x33414c);
    }
  add(pole, tx, 19, tz, 11, 7, 11, 0x969896);
  for (let y of [16, 22.36]) add(pole, tx, y, tz, 11.4, 0.34, 11.4, 0x32363e);
  add(cone, tx, 23.75, tz, 12, 2.7, 12, 0xe1edfb);
  glow(tx, 25.4, tz, 5, 0xff360c);
  sign(parent, "R O M E", tx, 19.6, tz + 5.59, 6, 2.2);
  for (let x of [-55, 7]) {
    for (let j = -106; j <= 100; j += 24) {
      add(pole, x, 5, j, 0.29, 10, 0.29, 0x383837);
      cube(x, 9.6, j, 2.5, 0.15, 0.15, 0x29313e);
      for (let d of [-1, 1])
        for (let k = 0; k < 6; k++) {
          let line = (i) => [x + d, 9.75 - 1.24 * Math.sin((PI * i) / 6), j + i * 4];
          bar(line(k), line(k + 1), 0.054, 0x111927);
        }
    }
  }
  function pine(x, z, h) {
    add(pole, x, h * 0.29, z, 0.34, h * 0.58, 0.34, 0x473c39);
    for (let k = 0; k < 4; k++) {
      let r = h * (0.49 - 0.076 * k),
        y = h * (0.36 + k * 0.152);
      add(cone, x, y, z, r, h * 0.46, r, 0x203740);
      add(cone, x, y + 0.46, z, r * 0.94, h * 0.44, r * 0.94, 0xbecddd);
    }
    floor(x, 0.066, z, h, h, 0xffffff, shadow);
  }
  for (let i = 0; i < 160; i++) {
    let a = random() * twopi,
      r = (114 + random() * 12) / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)));
    pine(Math.cos(a) * r, Math.sin(a) * r, 5 + random() * 18);
  }
  for (let [a, b] of [
    [-72, 72],
    [72, -24],
  ])
    for (let i = 0; i < 15; i++) pine(a + random() * 25 - 12, b + random() * 26 - 13, 3 + random() * 9);
  for (let i of roads)
    for (let j = 0; j < 70; j++) {
      let x = i + (random() < 0.5 ? -1 : 1) * (6 + random() * 1.8),
        z = random() * 212 - 106;
      if (roads.some((r) => Math.abs(r - z) < 6)) continue;
      let h = random() * 1.24;
      add(rock, x, 0, z, 2, h, random() * 4 + 1, 0xc8d8e7);
      add(rock, z, 0, x, random() * 4 + 1, h, 2, 0xc8d8e7);
    }
  build();
  return districts;
}

function model(parent, draw) {
  const root = new T.Group();
  parent.add(root);
  const b = batch(root);
  draw(b);
  b.build();
  return root;
}
function car(parent, i) {
  return model(parent, ({ add, cube, glow, floor, bar }) => {
    const body = [0xb6b8ac, 0x435a66, 0x9c472d][i % 3],
      trim = 0x1a2127;
    floor(0, 0.083, 0, 5, 8, "white", shadow);
    cube(0, 0.79, 0, 2, 0.83, 4.65, body);
    cube(0, 0.44, 0, 2.05, 0.25, 4.76, trim);
    cube(0, 1.55, 0.52, 1.9, 0.84, 3.42, 0x15212a);
    cube(0, 2, 0.53, 2, 0.17, 3.53, 0xbfc9d1);
    cube(0, 1.24, -1.76, 2.02, 0.1, 1.18, 0xa8b6bd);
    for (let k of [-1, 1]) {
      for (let l of [-1, 1]) {
        add(pole, k, 0.49, l * 1.52, 0.94, 0.35, 0.94, 0x11151c, solid, 0, 0, PI / 2);
        add(pole, k * 1.185, 0.49, l * 1.52, 0.56, 0.02, 0.56, 0x536271, solid, 0, 0, PI / 2);
      }
      for (let z of [-1.12, 0.2, 1.26, 2.16]) cube(k * 0.95, 1.57, z, 0.11, 0.9, 0.14, body);
      cube(k * 0.83, 2.14, 0.63, 0.09, 0.19, 2.7, trim);
      cube(k * 1.09, 1.42, -0.88, 0.27, 0.22, 0.24, trim);
      cube(k * 0.71, 0.91, -2.34, 0.47, 0.27, 0.05, 0xffe6b3, lit);
      glow(k * 0.71, 0.9, -2.39, 2.1, 0xffd38d);
      cube(k * 0.81, 0.91, 2.34, 0.25, 0.48, 0.08, 0xff321a, lit);
      glow(k * 0.81, 0.9, 2.42, 1.8, 0xff230d);
    }
    cube(0, 0.78, 2.35, 0.64, 0.21, 0.06, 0xffc851);
    for (let y = 0.63; y < 1.1; y += 0.12) cube(0, y, -2.337, 0.92, 0.08, 0.05, trim);
    floor(0, 0.08, 2.7, 5, 4, 0xff340d, pool);
    floor(0, 0.08, -4, 7, 9, 0xffcd7d, pool);
  });
}
function hunter(parent, ground) {
  let legs = [];
  let root = model(parent, ({ cube, add, glow, floor, bar }) => {
    const dark = 0x1d242f;
    if (ground) {
      cube(0, 0.92, 0, 0.79, 0.66, 1.54, dark);
      cube(0, 1.06, -0.89, 0.6, 0.39, 0.45, 0x34404f);
      cube(0, 1.05, -1.13, 0.41, 0.1, 0.04, 0xff1b02, lit);
      glow(0, 1.08, -1.16, 2, 0xff1903);
      floor(0, 0.075, 0, 3.7, 3.9, 0xff3821, pool);
    } else {
      add(rock, 0, 0, 0, 2.85, 1.36, 2.44, dark);
      cube(0, 0, 0, 3, 0.45, 1.36, 0x4c5256);
      cube(0, 0.04, -0.78, 1.86, 0.16, 0.3, 0xff3211, lit);
      glow(0, 0, -1.03, 4.9, 0xff3018);
      for (let k of [-1, 1])
        for (let j of [-1, 1]) {
          bar([0, 0, 0], [k * 2, 0.4, j * 1.22], 0.3, dark);
          add(pole, k * 2, 0.42, j * 1.22, 1.62, 0.25, 1.62, dark);
          add(pole, k * 2, 0.28, j * 1.22, 1.17, 0.058, 1.17, 0xcd4429, lit);
          add(pole, k * 2, 0.63, j * 1.22, 1.9, 0.064, 1.9, 0x36404a);
        }
      for (let side of [-1, 1]) {
        add(cone, side * 1.23, -3.24, 0, 3.4, 6.4, 3.4, 0xff2e0a, haze, 0, 0, 0.13 * side);
        glow(side * 0.77, -0.42, 0, 2, 0xff250c);
      }
      add(cone, 0, -3.24, 0, 7.4, 6.4, 7.4, 0xff1606, haze);
      floor(0, -6.18, 0, 14, 14, 0xff2f0d, pool);
    }
  });
  if (ground)
    for (let k of [-1, 1])
      for (let j of [-1, 1]) {
        const leg = model(root, ({ bar, cube }) => {
          bar([0, 0, 0], [k * 0.16, -0.45, -0.22], 0.19, 0x5a6368);
          bar([k * 0.16, -0.45, -0.22], [k * 0.14, -0.91, 0.09], 0.13, 0x242933);
          cube(k * 0.14, -0.91, 0.09, 0.18, 0.15, 0.31, 0x0f141b);
        });
        leg.position.set(k * 0.42, 1, j * 0.55);
        legs.push([leg, k * j]);
      }
  return { root, legs };
}
function facilities(city, base) {
  const stations = [...nodes, lift].map(({ x, z }, i) => {
    const active = basic({ color: 0xff9739 });
    const root = model(city, ({ add, cube, floor, glow }) => {
      cube(x, 1, z, 1.35, 2, 0.91, 0x162634);
      cube(x, 2.04, z, 1.5, 0.12, 1.06, 0xb2c4d4);
      for (let k of [-1, 1]) {
        cube(x + k * 0.58, 1, z, 0.089, 1.93, 0.98, "white", active);
        cube(x, 1.46, z + k * 0.47, 0.92, 0.68, 0.05, "white", active);
        cube(x, 1.46, z + k * 0.51, 0.78, 0.56, 0.04, 0x182634);
        for (let j = 0; j < 4; j++)
          cube(x - 0.21, 1.63 - j * 0.095, z + k * 0.535, 0.27 + j * 0.08, 0.034, 0.02, "white", active);
      }
      add(pole, x, 3.45, z, 0.1, 3, 0.1, 0x25313d);
      add(pole, x, 4.82, z, 0.21, 0.6, 0.21, "white", active);
      glow(x, 4.92, z, 4, 0xffae61);
      floor(x, 0.07, z, 9, 9, 0xffad5e, pool);
    });
    if (i === 3) {
      const { cube, build } = batch(root);
      for (let k of [-1, 1]) cube(x + k * 2.42, 2, z, 1, 4, 2, 0x444956);
      cube(x, 4.2, z, 6, 1, 2, 0x273041);
      build();
      sign(city, "GRIFFISS", x, 4.2, z + 1.1, 5, 0.88);
    }
    return active;
  });
  const roadblocks = model(city, ({ cube, glow }) => {
    for (let { x, z, w, d } of barricades) {
      cube(x, 0.58, z, w, 1.16, d, 0x383d45);
      for (let i = -4; i <= 4; i++) {
        let a = x + (w > d ? i : 0),
          b = z + (d > w ? i : 0);
        cube(a, 0.85, b, w > d ? 0.64 : 1.38, 0.34, w > d ? 1.38 : 0.64, 0xff8834, lit);
        if (i % 4 === 0) glow(a, 1.26, b, 2.3, 0xff3614);
      }
    }
  });
  model(base, ({ cube, glow, floor, add }) => {
    cube(0, -0.12, -251, 18, 0.24, 60, 0x424d59);
    cube(0, 5, -251, 18, 0.45, 60, 0x192333);
    for (let { x, z, w, h, d } of bunker) {
      cube(x, h / 2, z, w, h, d, 0x293345);
      if (h < 4)
        for (let i = 0; i < 13; i++) {
          cube(Math.sign(x) * 3.56, 0.32 + i * 0.255, z, 0.1, 0.17, 2.76, 0x101827);
          cube(
            Math.sign(x) * 3.49,
            0.32 + i * 0.255,
            z + 0.73,
            0.03,
            0.055,
            1.03,
            i % 3 ? 0x4cc5d1 : 0xff4627,
            lit,
          );
        }
    }
    for (let i = -278; i < -221; i += 5) {
      cube(0, 4.72, i, 4, 0.09, 0.35, 0x99eaff, lit);
      floor(0, 0.042, i, 11, 10, 0x5fc9ff, pool);
    }
    for (let d of [-1, 1]) {
      cube(d * 2.64, 0.023, -251, 0.12, 0.04, 58, 0xff4122, lit);
      for (let x of [3, 3.7, 4.4, 5.1])
        add(pole, x * d, 4.47, -251, 0.24, 60, 0.24, 0x48546a, solid, PI / 2);
      for (let i = -278; i < -222; i += 4) {
        cube(d * 8.25, 2.35, i, 0.64, 4.7, 0.64, 0x111722);
        cube(d * 7.9, 2.5, i, 0.07, 1.25, 0.24, 0x4bc7e2, lit);
        cube(d * 4.4, 4.17, i, 3.4, 0.2, 0.2, 0x1a2133);
        cube(d * 2.96, 0.04, i, 0.48, 0.05, 0.11, 0xd0dce9);
      }
    }
    add(pole, 0, 2.42, -277, 3, 4.84, 3, 0x101722);
    for (let i = 0; i < 12; i++) add(pole, 0, 0.18 + i * 0.39, -277, 3.1, 0.082, 3.1, 0xff3716, lit);
    glow(0, 2, -275, 9, 0xff210c);
    floor(0, 0.05, -275, 15, 16, 0xff260c, pool);
  });
  sign(base, "DILLY  /  2.0", 0, 2, -275.35, 3.6, 0.9, 0, "#fff0ce");
  return { roadblocks, stations };
}
function skyDome() {
  let mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    vertexShader:
      "varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "varying vec3 dir;void main(){vec3 d=normalize(dir);float h=max(0.,d.y);float m=length(d-normalize(vec3(.32,.45,-1.)));vec3 sky=mix(vec3(.16,.25,.345),vec3(.008,.022,.042),pow(h,.48));sky+=vec3(.6,.79,.98)*(.16*exp(-m*4.)+.24*exp(-m*15.)+.64*(1.-smoothstep(.036,.039,m)));gl_FragColor=vec4(sky,1.);}",
  });
  return new T.Mesh(new T.SphereGeometry(310, 32, 24), mat);
}
function snowfall() {
  const geo = new T.BufferGeometry(),
    arr = new Float32Array(3800 * 3);
  for (let i = 0; i < arr.length; i++) arr[i] = random() * 44 - 22;
  geo.setAttribute("position", new T.BufferAttribute(arr, 3));
  const mat = new T.PointsMaterial({
    transparent: true,
    opacity: 0.72,
    color: 0xe8f8ff,
    size: 0.15,
    depthWrite: false,
    map: glowTex,
    blending: T.AdditiveBlending,
  });
  return new T.Points(geo, mat);
}
export function createView(canvasEl, state) {
  const renderer = new T.WebGLRenderer({
    canvas: canvasEl,
    antialias: false,
    powerPreference: "high-performance",
  });
  renderer.outputEncoding = T.sRGBEncoding;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(70, 1, 0.075, 360);
  const city = new T.Group(),
    base = new T.Group(),
    sky = skyDome(),
    snow = snowfall();
  const moon = new T.DirectionalLight(0xb5d8ff, 0.69);
  moon.position.set(-0.4, 1, -0.6);
  const hemi = new T.HemisphereLight(0xa2c5ef, 0x282c3d, 0.78);
  const lamp = new T.SpotLight(0xfff0cd, 0, 30, 0.44, 0.7, 1.4);
  scene.add(city, base, sky, snow, moon, hemi, lamp, lamp.target, camera);
  scene.background = new T.Color(0x040914);
  scene.fog = new T.FogExp2(0x4b647d, 0.018);
  const districts = street(city),
    { roadblocks, stations } = facilities(city, base);
  const cars = state.cars.map((_, i) => car(city, i)),
    robots = state.enemies.map((e) => hunter(scene, e.ground));
  const people = Array.from({ length: 4 }, () =>
    model(scene, ({ cube, add, glow }) => {
      cube(0, 1.15, 0, 0.59, 0.8, 0.42, 0x9c6743);
      for (let k of [-1, 1]) {
        cube(k * 0.17, 0.43, 0, 0.25, 0.86, 0.26, 0x212835);
        cube(k * 0.37, 1.16, -0.1, 0.2, 0.71, 0.26, 0x654631);
      }
      add(rock, 0, 1.69, 0, 0.49, 0.53, 0.5, 0x252b38);
      cube(0, 1.37, 0.23, 0.43, 0.1, 0.03, 0x78ffc1, lit);
      glow(0, 2.05, 0, 1.22, 0x72ffd9);
    }),
  );
  let quality = 1,
    lastWidth,
    lastHeight,
    slow = 0;
  function resize() {
    const w = innerWidth,
      h = innerHeight;
    lastWidth = w;
    lastHeight = h;
    renderer.setPixelRatio(Math.min(1.7, devicePixelRatio, Math.sqrt(1760000 / w / h)) * quality);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 83 : 69;
    camera.updateProjectionMatrix();
  }
  resize();
  function draw(g, p, yaw, pitch, dt, shot) {
    if (dt > 0.051) slow++;
    else slow = Math.max(0, slow - 1);
    if (slow > 14 && quality > 0.62) {
      quality *= 0.81;
      slow = 0;
      resize();
    }
    if (lastWidth !== innerWidth || lastHeight !== innerHeight) resize();
    const inner = underground(p) && !shot,
      storm = weather(g);
    base.visible = inner;
    city.visible = sky.visible = snow.visible = !inner;
    scene.fog.color.setHex(inner ? 0x091529 : 0x284058);
    scene.fog.density = inner ? 0.031 : 0.013 + storm * 0.009;
    const win = shot?.ending === "cut";
    if (win) scene.fog.color.setHex(0x9a706b);
    else if (shot?.ending === "merge") scene.fog.color.setHex(0x71222a);
    hemi.intensity = inner ? 0.57 : win ? 1.3 : 0.26;
    moon.intensity = inner ? 0.27 : 0.34;
    roadblocks.visible = g.blocked;
    districts.forEach((m, i) => (m.emissiveIntensity = g.nodes[i] ? 0.96 : 0));
    stations.forEach((m, i) =>
      m.color.setHex((i === 3 ? g.nodes.every(Boolean) : g.nodes[i]) ? 0x65ffbd : 0xffac39),
    );
    cars.forEach((c, i) => {
      let a = g.cars[i];
      c.position.set(a.x, 0, a.z);
      c.rotation.y = -a.yaw;
    });
    robots.forEach(({ root, legs }, i) => {
      const e = g.enemies[i];
      root.visible = underground(e) === inner && !win;
      root.position.set(e.x, e.ground ? 0 : 6.3 + 0.054 * Math.sin(g.time * 3 + i), e.z);
      root.rotation.y = -e.yaw;
      root.rotation.z = e.stun ? 0.46 : 0;
      if (e.stun) root.position.y = e.ground ? -0.48 : 1.51;
      for (let [l, k] of legs) l.rotation.x = e.stun ? 1 : k * 0.38 * Math.sin(g.time * 13);
    });
    people.forEach((o, id) => {
      let q = g.players[id];
      o.visible = !!q && q.id !== p.id && q.car < 0 && q.hp > 0 && underground(q) === inner;
      if (o.visible) {
        o.position.set(q.x, 0, q.z);
        o.rotation.y = -q.yaw;
      }
    });
    let driving = p.car >= 0,
      sn = Math.sin(yaw),
      cs = Math.cos(yaw);
    let bob = p.speed < 0.1 ? 0 : Math.sin(g.time * (p.speed > 6 ? 13 : 9)) * 0.042;
    camera.position.set(p.x, 1.76 + bob, p.z);
    camera.rotation.set(pitch, -yaw, 0, "YXZ");
    if (driving) {
      let gap = 0;
      while (gap < 6 && !blocked(g, p.x - sn * (gap + 0.4), p.z + cs * (gap + 0.4), 0.2)) gap += 0.4;
      camera.position.set(p.x - gap * sn, 2.65 + gap * 0.23, p.z + cs * gap);
      camera.lookAt(p.x + sn * 4, 1.1, p.z - cs * 4);
    }
    if (shot) {
      let t = shot.t;
      if (shot.ending) {
        if (win) {
          camera.position.set(0, 7 + t * 3.45, 83 - t * 4.2);
          camera.lookAt(0, 4, -6);
        } else {
          camera.position.set(39 + t * 2, 18 + t, -39 + t * 2);
          camera.lookAt(13, 24, -24);
        }
      } else if (t < 4) {
        camera.position.set(44 + t * 3, 29 - t * 1.3, 20 - t * 2);
        camera.lookAt(66, 14, -28);
      } else {
        camera.position.set(0, 3.5 - (t - 4) * 0.37, 104 - (t - 4) * 4);
        camera.lookAt(0, 2, 50);
      }
    }
    lamp.intensity = shot ? 0 : driving ? 3 : p.light ? 4.6 : 0;
    lamp.position.set(
      p.x + sn * (driving ? 2.56 : 0.25),
      driving ? 1.12 : 1.6,
      p.z - cs * (driving ? 2.56 : 0.25),
    );
    lamp.target.position.set(p.x + sn * 10, driving ? 0.3 : 1.5 + 10 * Math.sin(pitch), p.z - cs * 10);
    sky.position.copy(camera.position);
    snow.position.copy(camera.position);
    // Storm gusts vary the angle, density and speed of the snow.
    const attr = snow.geometry.attributes.position;
    snow.geometry.setDrawRange(0, Math.round(1700 + storm * 2100));
    for (let i = 0; i < attr.array.length; i += 3) {
      let a = attr.array;
      a[i] += dt * (1.5 + storm * 6);
      a[i + 1] -= dt * (2.2 + (i % 5));
      if (a[i] > 22) a[i] -= 44;
      if (a[i + 1] < -22) a[i + 1] += 44;
    }
    attr.needsUpdate = true;
    renderer.render(scene, camera);
  }
  return { draw };
}
